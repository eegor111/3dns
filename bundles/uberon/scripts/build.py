"""
Parse UBERON (`v2026-11-05`, `human-view.obo` + `uberon.sssom.tsv`) into native `UBERON:<id>`
keys, human-scoped SSSOM passports, canonical 1-hop statements, and a FIPAT/FMA/Wikidata
coverage & machine cross-check report.

Why:
    UBERON is the cross-species OBO Foundry anatomy ontology whose human-filtered view includes
    curated definitions, `BFO:`/`RO:` partonomy and connectivity statements, and `FMA:`, `HBA:`,
    `DHBA:`, `MeSH`, and `NeuroNames` cross-references. Keeping native `UBERON:<id>` identifiers
    intact (ADR 0020) lets Core's crosswalk link UBERON to FIPAT, FMA, Wikidata, and 3D meshes
    without build-time translation, while enabling direct machine cross-checks against Wikidata's
    `P1554` links.

How:
    1. Parse `[Typedef]` and non-obsolete `UBERON:` `[Term]` stanzas from `human-view.obo`
       (ignoring imported `CL:`, `GO:`, `NCBITaxon:`, `COB:` terms per ADR 0012).
    2. Emit `public/data/uberon/keys.json` with English names, Latin/EXACT synonyms, definitions,
       direct `isA` parents, human-atlas subsets, and external IDs (`FMA`, `HBA`, `DHBA`, `MESH`,
       `NeuroNames`, `Wikipedia`).
    3. Emit canonical 1-hop `public/data/uberon/statements.tsv` between non-obsolete `UBERON:` terms,
       aligning inverse pairs (`has_part` -> flipped `part_of`, `innervated_by` -> flipped
       `innervates`, `surrounds` -> flipped `surrounded_by`) and symmetric pairs (`continuous_with`,
       `connected_to`, `adjacent_to`) with FMA's canonical verb directions.
    4. Filter `uberon.sssom.tsv` (plus `human-view.obo` extra `FMA:` xrefs) to non-obsolete human
       `UBERON:` terms and human-relevant vocabularies (`FMA`, `HBA`, `DHBA`, `SCTID`, `NCIT`) into
       `bundles/uberon/maps/passports.sssom.tsv`.
    5. Run a read-only coverage & cross-check diagnostic against `public/data/fipat/`, `fma/`, and
       `wikidata/` in `bundles/uberon/reports/build_report.json`.

Requires: fetch.py (pinned `human-view.obo` and `uberon.sssom.tsv` in `.temp/source_cache/uberon/`).

Sources:
    - .temp/source_cache/uberon/v2026-11-05/human-view.obo (CC BY 3.0)
    - .temp/source_cache/uberon/v2026-11-05/uberon.sssom.tsv (CC BY 3.0)
    - Read-only cross-check against `public/data/{fipat,fma,wikidata}/` (if present).

Outputs:
    - public/data/uberon/keys.json
    - public/data/uberon/statements.tsv
    - bundles/uberon/maps/passports.sssom.tsv
    - bundles/uberon/reports/build_report.json

Usage: python bundles/uberon/scripts/build.py
"""
import csv
import importlib.util
import json
import os
import re
import sys
from collections import Counter, defaultdict, deque
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))


def _load_local_fetch():
    """Load this bundle's fetch.py by file path to avoid cross-bundle module collisions."""
    spec = importlib.util.spec_from_file_location("_uberon_fetch", os.path.join(HERE, "fetch.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_fetch_mod = _load_local_fetch()
VERSION = _fetch_mod.VERSION
OBO_PATH = _fetch_mod.OBO_PATH
SSSOM_PATH = _fetch_mod.SSSOM_PATH

OUT_DATA_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "uberon", "data")
MAPS_DIR = os.path.join(BUNDLE_DIR, "maps")
REPORTS_DIR = os.path.join(BUNDLE_DIR, "reports")

KEYS_OUT_PATH = os.path.join(OUT_DATA_DIR, "keys.json")
STATEMENTS_OUT_PATH = os.path.join(OUT_DATA_DIR, "statements.tsv")
PASSPORTS_TSV_PATH = os.path.join(MAPS_DIR, "passports.sssom.tsv")
REPORT_JSON_PATH = os.path.join(REPORTS_DIR, "build_report.json")

FIPAT_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "fipat", "data")
WIKIDATA_PATH = os.path.join(ROOT_DIR, "extensions", "datasets", "wikidata", "data", "structures.json")

STEP = {
    "name": "uberon-build",
    "requires": ["uberon-fetch"],
    "sources": {
        "human_view_obo": OBO_PATH,
        "uberon_sssom": SSSOM_PATH,
    },
    "outputs": {
        "keys": KEYS_OUT_PATH,
        "statements": STATEMENTS_OUT_PATH,
        "passports_sssom": PASSPORTS_TSV_PATH,
        "build_report": REPORT_JSON_PATH,
    },
}

SKIP_RELATIONS = {
    "mutually_spatially_disjoint_with",
    "has_no_connections_with",
    "seeAlso",
}

# Inverse pairs aligned to canonical direction (matching FMA where shared):
# raw_rel -> (canonical_source_predicate, override_obo_predicate_or_None, mode)
RELATION_OVERRIDES = {
    "has_part": ("part_of", "BFO:0000050", "flip"),
    "innervated_by": ("innervates", "RO:0002134", "flip"),
    "surrounds": ("surrounded_by", "RO:0002219", "flip"),
    "develops_into": ("develops_from", "RO:0002202", "flip"),
    "has_boundary": ("bounding_layer_of", "RO:0002000", "flip"),
    "continuous_with": ("continuous_with", "RO:0002150", "sym"),
    "connected_to": ("connected_to", "RO:0002170", "sym"),
    "adjacent_to": ("adjacent_to", "RO:0002220", "sym"),
    "overlaps": ("overlaps", "RO:0002131", "sym"),
    "anastomoses_with": ("anastomoses_with", "UBERON_REL:anastomoses_with", "sym"),
    "serially_homologous_to": ("serially_homologous_to", "RO:0002159", "sym"),
    "sexually_homologous_to": ("sexually_homologous_to", "UBERON_REL:sexually_homologous_to", "sym"),
}

# Target namespaces kept in bundles/uberon/maps/passports.sssom.tsv (human-scoped only)
EXACT_PASSPORT_NS = {"FMA", "HBA", "DHBA"}
RELATED_PASSPORT_NS = {"FMA", "HBA", "DHBA", "SCTID", "NCIT"}

PASSPORT_CURIE_MAP = {
    "UBERON": "http://purl.obolibrary.org/obo/UBERON_",
    "FMA": "http://purl.org/sig/ont/fma/fma",
    "HBA": "https://purl.brain-bican.org/ontology/hbao/HBA_",
    "DHBA": "https://purl.brain-bican.org/ontology/dhbao/DHBA_",
    "SCTID": "http://purl.obolibrary.org/obo/SCTID_",
    "NCIT": "http://purl.obolibrary.org/obo/NCIT_",
    "skos": "http://www.w3.org/2004/02/skos/core#",
    "semapv": "https://w3id.org/semapv/vocab/",
}

QUOTED_RE = re.compile(r'^"((?:[^"\\]|\\.)*)"(.*)$')
SPACE_RE = re.compile(r"\s+")
QUAL_PRED_RE = re.compile(r'sssom:predicate_id="([^"]+)"')


def norm_space(text):
    """Collapse internal whitespace and strip outer whitespace."""
    return SPACE_RE.sub(" ", text).strip()


def unescape_obo(text):
    """Unescape standard OBO quoted string escapes (`\\\"`, `\\\\`, `\\n`)."""
    return (
        text.replace('\\"', '"')
        .replace("\\\\", "\\")
        .replace("\\n", " ")
        .replace("\\t", " ")
    )


def norm_fma(curie):
    """Normalize `FMA:0323583` -> `FMA:323583`."""
    if curie.startswith("FMA:"):
        raw = curie[4:].strip()
        if raw.isdigit():
            return f"FMA:{raw.lstrip('0') or '0'}"
    return curie.strip()


def uberon_sort_key(curie):
    """Numeric sort key for `UBERON:0000955`."""
    tail = curie.split(":", 1)[-1]
    return (0, int(tail)) if tail.isdigit() else (1, curie)


def iter_obo_stanzas(path):
    """Yield `(stanza_type, lines)` blocks from an OBO text file."""
    kind = None
    lines = []
    with open(path, "r", encoding="utf-8") as f:
        for raw in f:
            line = raw.rstrip("\r\n")
            if line in ("[Term]", "[Typedef]", "[Instance]"):
                if kind:
                    yield kind, lines
                kind = line
                lines = []
            elif kind and line:
                lines.append(line)
        if kind:
            yield kind, lines


def parse_human_view_obo(path):
    """Parse `[Typedef]` mappings and non-obsolete `UBERON:` `[Term]` entries from `human-view.obo`."""
    typedefs = {}  # rel_id -> obo_curie (e.g. BFO:0000050, RO:0002134)
    terms = {}
    raw_rels = []
    obo_fma_xrefs = {}  # (uberon_id, fma_curie) -> predicate_id
    skipped_terms = Counter()

    for kind, lines in iter_obo_stanzas(path):
        if kind == "[Typedef]":
            tid = None
            xref = None
            for line in lines:
                if line.startswith("id: "):
                    tid = line[4:].split(" ! ", 1)[0].strip()
                elif line.startswith("xref: "):
                    cand = line[6:].split(" ! ", 1)[0].split(" {")[0].strip()
                    if cand.startswith(("BFO:", "RO:", "BSPO:", "NCIT:")):
                        xref = cand
            if tid:
                typedefs[tid] = xref or f"UBERON_REL:{tid}"
            continue

        if kind != "[Term]":
            continue

        tid = None
        is_obsolete = False
        name = ""
        definition = ""
        synonyms = []
        latin = ""
        is_a = []
        subsets = []
        xrefs_by_ns = defaultdict(list)
        has_human_xref = False
        non_human_provenance = False
        term_rels = []

        for line in lines:
            if line.startswith("id: "):
                tid = line[4:].split(" ! ", 1)[0].strip()
            elif line == "is_obsolete: true":
                is_obsolete = True
            elif line.startswith("name: "):
                name = norm_space(line[6:])
            elif line.startswith("def: "):
                m = QUOTED_RE.match(line[5:].strip())
                if m:
                    definition = norm_space(unescape_obo(m.group(1)))
            elif line.startswith("synonym: "):
                m = QUOTED_RE.match(line[9:].strip())
                if m:
                    syn_text = norm_space(unescape_obo(m.group(1)))
                    rest = m.group(2)
                    if syn_text:
                        if " LATIN " in rest and not latin:
                            latin = syn_text
                        elif " EXACT " in rest and syn_text not in synonyms:
                            synonyms.append(syn_text)
            elif line.startswith("is_a: "):
                parent = line[6:].split(" ! ", 1)[0].split(" {")[0].strip()
                if parent.startswith("UBERON:") and parent not in is_a:
                    is_a.append(parent)
            elif line.startswith("subset: "):
                sub = line[8:].split(" ! ", 1)[0].strip()
                if sub in ("human_reference_atlas", "added_by_HRA", "added_for_HCA") and sub not in subsets:
                    subsets.append(sub)
            elif line.startswith("xref: "):
                raw_x = line[6:].split(" ! ", 1)[0].strip()
                qual = ""
                if " {" in raw_x:
                    xr, qual = raw_x.split(" {", 1)
                    xr = xr.strip()
                else:
                    xr = raw_x.strip()
                if ":" not in xr:
                    continue
                ns, val = xr.split(":", 1)
                if ns == "FMA":
                    fma_c = norm_fma(xr)
                    if fma_c not in xrefs_by_ns["fma"]:
                        xrefs_by_ns["fma"].append(fma_c)
                    pm = QUAL_PRED_RE.search(qual)
                    pred = pm.group(1) if pm else "skos:exactMatch"
                    obo_fma_xrefs[(tid, fma_c)] = pred
                elif ns in ("MESH", "HBA", "DHBA", "Wikipedia"):
                    key_ns = ns.lower()
                    if val not in xrefs_by_ns[key_ns]:
                        xrefs_by_ns[key_ns].append(val)
                elif ns == "neuronames":
                    if val not in xrefs_by_ns["neuronames"]:
                        xrefs_by_ns["neuronames"].append(val)
                if ns in ("FMA", "MESH", "HBA", "DHBA", "SCTID", "UMLS", "NCIT", "neuronames"):
                    has_human_xref = True
            elif line.startswith("property_value: provenance_notes ") and (
                "(teleost_anatomy)" in line or "(amphibian_anatomy)" in line
            ):
                non_human_provenance = True
            elif line.startswith("property_value: external_ontology_notes ") and "invert structure" in line:
                non_human_provenance = True
            elif line.startswith("relationship: "):
                parts = line[14:].split(" ! ", 1)[0].split(" {")[0].strip().split()
                if len(parts) >= 2:
                    term_rels.append((parts[0], parts[1]))

        if not tid:
            continue
        ns = tid.split(":", 1)[0]
        if is_obsolete:
            skipped_terms[f"obsolete:{ns}"] += 1
            continue
        if ns != "UBERON":
            skipped_terms[f"non_uberon:{ns}"] += 1
            continue
        if non_human_provenance and not has_human_xref and not subsets:
            skipped_terms["non_human_provenance"] += 1
            continue

        rec = {"en": name}
        if latin:
            rec["la"] = latin
        clean_syns = [s for s in synonyms if s != name]
        if clean_syns:
            rec["synonyms"] = clean_syns
        if definition:
            rec["def"] = definition
        if is_a:
            rec["isA"] = is_a
        if subsets:
            rec["subsets"] = subsets
        for k in ("fma", "mesh", "neuronames", "hba", "dhba", "wiki"):
            vals = xrefs_by_ns.get("wikipedia" if k == "wiki" else k)
            if vals:
                rec[k] = vals
        terms[tid] = rec

        for rel_id, tgt_id in term_rels:
            raw_rels.append((tid, rel_id, tgt_id))

    for rec in terms.values():
        if "isA" in rec:
            kept_isa = [p for p in rec["isA"] if p in terms]
            if kept_isa:
                rec["isA"] = kept_isa
            else:
                del rec["isA"]

    return typedefs, terms, raw_rels, obo_fma_xrefs, skipped_terms


def build_statements(typedefs, terms, raw_rels):
    """Filter UBERON->UBERON relationships and align inverse/symmetric predicates into 1-hop statements."""
    canon_set = set()
    skipped_rel = Counter()
    self_loops = 0
    non_uberon_targets = 0

    for subj, rel_id, obj in raw_rels:
        if obj not in terms:
            non_uberon_targets += 1
            continue
        if subj == obj:
            self_loops += 1
            continue
        if rel_id in SKIP_RELATIONS:
            skipped_rel[rel_id] += 1
            continue

        if rel_id in RELATION_OVERRIDES:
            src_pred, pred, mode = RELATION_OVERRIDES[rel_id]
        else:
            src_pred = rel_id
            pred = typedefs.get(rel_id, f"UBERON_REL:{rel_id}")
            mode = "direct"

        if mode == "flip":
            a, b = obj, subj
        elif mode == "sym":
            a, b = (subj, obj) if uberon_sort_key(subj) <= uberon_sort_key(obj) else (obj, subj)
        else:
            a, b = subj, obj

        canon_set.add((a, pred, b, src_pred))

    statements = sorted(
        canon_set,
        key=lambda r: (uberon_sort_key(r[0]), r[3], uberon_sort_key(r[2]), r[1]),
    )
    stats = {
        "raw_uberon_relationships": len(raw_rels),
        "non_uberon_or_obsolete_targets_dropped": non_uberon_targets,
        "self_loops_dropped": self_loops,
        "skipped_by_relation": dict(skipped_rel.most_common()),
        "canonical_statements": len(statements),
        "canonical_by_source_predicate": dict(Counter(r[3] for r in statements).most_common()),
        "canonical_by_predicate": dict(Counter(r[1] for r in statements).most_common()),
    }
    return statements, stats


def build_passports(terms, obo_fma_xrefs):
    """Build human-scoped SSSOM passports from `uberon.sssom.tsv` and extra OBO `FMA:` xrefs."""
    rows_out = []
    seen_pairs = set()
    counts = Counter()

    with open(SSSOM_PATH, "r", encoding="utf-8") as f:
        lines = [line for line in f if not line.startswith("#") and line.strip()]
    for row in csv.DictReader(lines, delimiter="\t"):
        subj = row.get("subject_id", "").strip()
        if subj not in terms:
            continue
        obj = norm_fma(row.get("object_id", "").strip())
        if ":" not in obj:
            continue
        ons = obj.split(":", 1)[0]
        if ons not in RELATED_PASSPORT_NS:
            continue

        raw_pred = row.get("predicate_id", "").strip()
        if raw_pred in ("skos:exactMatch", "semapv:crossSpeciesExactMatch") and ons in EXACT_PASSPORT_NS:
            pred = "skos:exactMatch"
            method = (
                "uberon:sssom_cross_species_exact"
                if raw_pred == "semapv:crossSpeciesExactMatch"
                else "uberon:sssom_exact"
            )
        elif raw_pred in ("skos:closeMatch", "skos:broadMatch", "skos:narrowMatch"):
            pred = raw_pred
            method = "uberon:sssom"
        else:
            continue

        pair_key = (subj, pred, obj)
        if pair_key in seen_pairs:
            continue
        seen_pairs.add(pair_key)
        counts[(ons, pred)] += 1
        rows_out.append((
            subj,
            terms[subj]["en"],
            pred,
            obj,
            "",
            row.get("mapping_justification", "").strip() or "semapv:UnspecifiedMatching",
            method,
            "unreviewed",
            "",
        ))

    extra_obo_fma = 0
    for (subj, fma_c), pred in sorted(obo_fma_xrefs.items()):
        if subj not in terms:
            continue
        if pred not in ("skos:exactMatch", "skos:closeMatch", "skos:broadMatch", "skos:narrowMatch"):
            pred = "skos:exactMatch"
        if any((subj, p, fma_c) in seen_pairs for p in ("skos:exactMatch", "skos:closeMatch", "skos:broadMatch", "skos:narrowMatch")):
            continue
        seen_pairs.add((subj, pred, fma_c))
        extra_obo_fma += 1
        counts[("FMA", pred)] += 1
        rows_out.append((
            subj,
            terms[subj]["en"],
            pred,
            fma_c,
            "",
            "semapv:ManualMappingCuration",
            "uberon:obo_xref",
            "unreviewed",
            "",
        ))

    rows_out.sort(key=lambda r: (uberon_sort_key(r[0]), r[3], r[2]))
    return rows_out, counts, extra_obo_fma


def write_outputs(terms, statements, passport_rows):
    """Write `keys.json`, `statements.tsv`, and `passports.sssom.tsv`."""
    os.makedirs(OUT_DATA_DIR, exist_ok=True)
    os.makedirs(MAPS_DIR, exist_ok=True)

    sorted_keys = {
        uid: terms[uid]
        for uid in sorted(terms, key=uberon_sort_key)
    }
    keys_payload = {
        "about": (
            "Native UBERON human-view class dictionary keyed by UBERON:<id> (English label, "
            "optional Latin/EXACT synonyms, definition, direct isA parents, human-atlas subsets, "
            "and external IDs)."
        ),
        "source": "Uber-anatomy ontology (UBERON) human-view, v2026-11-05",
        "licence": "CC-BY-3.0",
        "version": VERSION,
        "keys": sorted_keys,
    }
    with open(KEYS_OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(keys_payload, f, ensure_ascii=False, separators=(",", ":"))

    stmt_fields = ("subject", "predicate", "object", "source_predicate", "knowledge_level", "source")
    with open(STATEMENTS_OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        writer = csv.writer(f, delimiter="\t", lineterminator="\n")
        writer.writerow(stmt_fields)
        src_tag = f"uberon:{VERSION}"
        for subj, pred, obj, src_pred in statements:
            writer.writerow((subj, pred, obj, src_pred, "definition", src_tag))

    sssom_fields = (
        "subject_id",
        "subject_label",
        "predicate_id",
        "object_id",
        "object_label",
        "mapping_justification",
        "match_method",
        "review",
        "comment",
    )
    header = [
        "mapping_set_id: 3dns/bundles/uberon/passports",
        "license: https://creativecommons.org/publicdomain/zero/1.0/",
        f"mapping_date: {date.today().isoformat()}",
        "mapping_tool: bundles/uberon/scripts/build.py",
        f"subject_vocabulary: UBERON {VERSION} human-view (UBERON:<id>)",
        "curie_map:",
    ] + [f"  {p}: {u}" for p, u in PASSPORT_CURIE_MAP.items()]

    with open(PASSPORTS_TSV_PATH, "w", encoding="utf-8", newline="\n") as f:
        for line in header:
            f.write(f"# {line}\n")
        writer = csv.writer(f, delimiter="\t", lineterminator="\n")
        writer.writerow(sssom_fields)
        writer.writerows(passport_rows)


def compute_fipat_coverage(terms, statements, passport_rows):
    """Measure read-only FIPAT reach, Wikidata cross-check agreement, and tree edge confirmation."""
    ta2_path = os.path.join(FIPAT_DIR, "ta2_tree.json")
    tna_path = os.path.join(FIPAT_DIR, "tna_tree.json")
    if not (os.path.exists(ta2_path) and os.path.exists(tna_path)):
        return {"status": "skipped (public/data/fipat not built)"}

    with open(ta2_path, "r", encoding="utf-8") as f:
        ta2 = json.load(f)
    with open(tna_path, "r", encoding="utf-8") as f:
        tna = json.load(f)

    wd_structures = {}
    if os.path.exists(WIKIDATA_PATH):
        with open(WIKIDATA_PATH, "r", encoding="utf-8") as f:
            wd_structures = json.load(f).get("structures", {})

    # 1-to-1 FMA -> UBERON map from UBERON's own exact FMA passports
    fma_to_uberons = defaultdict(set)
    for subj, _, pred, obj, *_ in passport_rows:
        if pred == "skos:exactMatch" and obj.startswith("FMA:"):
            fma_to_uberons[obj].add(subj)
    unique_fma_to_uberon = {
        fid: next(iter(uids))
        for fid, uids in fma_to_uberons.items()
        if len(uids) == 1
    }

    fipat_structures = {}
    ta2_edges = set()
    tna_edges = set()

    def walk(nodes, parent_key, edge_set):
        for n in nodes:
            key = n.get("key")
            kind = n.get("kind", "structure")
            if key and kind == "structure":
                info = fipat_structures.setdefault(key, {"tna_fma": None})
                if n.get("fma") and not info["tna_fma"]:
                    info["tna_fma"] = norm_fma(f"FMA:{n['fma']}")
                if parent_key and parent_key != key:
                    edge_set.add((parent_key, key))
            walk(n.get("children", []), key if (key and kind == "structure") else None, edge_set)

    walk(tna.get("roots", []), None, tna_edges)
    walk(ta2.get("roots", []), None, ta2_edges)

    key_to_uberon = {}
    match_source = Counter()
    cross_check = Counter()

    for key, info in fipat_structures.items():
        wd_entry = wd_structures.get(key, {})
        wd_ids = wd_entry.get("ids", {})
        wd_ub = f"UBERON:{wd_ids['uberon']}" if wd_ids.get("uberon") else None
        if wd_ub and wd_ub not in terms:
            wd_ub = None

        fma_id = info["tna_fma"] or (norm_fma(f"FMA:{wd_ids['fma']}") if wd_ids.get("fma") else None)
        fma_ub = unique_fma_to_uberon.get(fma_id) if fma_id else None

        if wd_ub and fma_ub:
            cross_check["agree" if wd_ub == fma_ub else "disagree"] += 1
        elif wd_ub:
            cross_check["wikidata_only"] += 1
        elif fma_ub:
            cross_check["uberon_fma_only"] += 1

        if fma_ub:
            key_to_uberon[key] = fma_ub
            match_source["via_fma_exact"] += 1
        elif wd_ub:
            key_to_uberon[key] = wd_ub
            match_source["via_wikidata_only"] += 1

    part_parents = defaultdict(set)
    loc_parents = defaultdict(set)
    isa_parents = defaultdict(set)
    for uid, rec in terms.items():
        for p in rec.get("isA", []):
            isa_parents[uid].add(p)
    for subj, pred, obj, _ in statements:
        if pred == "BFO:0000050":
            part_parents[subj].add(obj)
        elif pred == "RO:0001025":
            loc_parents[subj].add(obj)

    def reachable(start, adj, max_hops=12):
        seen = set()
        q = deque([(start, 0)])
        while q:
            cur, d = q.popleft()
            if d >= max_hops:
                continue
            for nxt in adj.get(cur, ()):
                if nxt not in seen:
                    seen.add(nxt)
                    q.append((nxt, d + 1))
        return seen

    def confirm_edges(edges):
        counts = Counter()
        for pkey, ckey in edges:
            pu = key_to_uberon.get(pkey)
            cu = key_to_uberon.get(ckey)
            if not pu or not cu:
                counts["unmapped_endpoint"] += 1
                continue
            counts["both_mapped"] += 1
            if pu == cu:
                counts["same_uberon_class"] += 1
            elif pu in part_parents.get(cu, ()):
                counts["part_of_1hop"] += 1
            elif pu in loc_parents.get(cu, ()):
                counts["located_in_1hop"] += 1
            elif pu in isa_parents.get(cu, ()):
                counts["is_a_1hop"] += 1
            elif pu in reachable(cu, part_parents):
                counts["part_of_ancestor"] += 1
            elif pu in reachable(cu, isa_parents):
                counts["is_a_ancestor"] += 1
            else:
                counts["unconfirmed_by_uberon"] += 1
        return dict(sorted(counts.items()))

    tna_total = sum(1 for k in fipat_structures if k.startswith("TNA:"))
    ta2_total = sum(1 for k in fipat_structures if k.startswith("TA2:"))
    tna_matched = sum(1 for k in key_to_uberon if k.startswith("TNA:"))
    ta2_matched = sum(1 for k in key_to_uberon if k.startswith("TA2:"))

    return {
        "fipat_structures_total": len(fipat_structures),
        "fipat_structures_matched_to_uberon": len(key_to_uberon),
        "by_namespace": {
            "TNA": {"total": tna_total, "matched": tna_matched},
            "TA2": {"total": ta2_total, "matched": ta2_matched},
        },
        "match_sources": dict(match_source.most_common()),
        "wikidata_vs_uberon_fma_crosscheck": dict(cross_check.most_common()),
        "fipat_tree_edges": {
            "TNA": confirm_edges(tna_edges),
            "TA2": confirm_edges(ta2_edges),
        },
    }


def main():
    """Build native UBERON keys, statements, SSSOM passports, and coverage report."""
    if not (os.path.exists(OBO_PATH) and os.path.exists(SSSOM_PATH)):
        raise SystemExit("Missing cached UBERON files. Run python bundles/uberon/scripts/fetch.py first.")

    typedefs, terms, raw_rels, obo_fma_xrefs, skipped_terms = parse_human_view_obo(OBO_PATH)
    statements, stmt_stats = build_statements(typedefs, terms, raw_rels)
    passport_rows, passport_counts, extra_obo_fma = build_passports(terms, obo_fma_xrefs)
    write_outputs(terms, statements, passport_rows)
    coverage = compute_fipat_coverage(terms, statements, passport_rows)

    report = {
        "version": VERSION,
        "classes_total": len(terms),
        "classes_with_latin": sum(1 for r in terms.values() if "la" in r),
        "classes_with_synonyms": sum(1 for r in terms.values() if "synonyms" in r),
        "classes_with_definition": sum(1 for r in terms.values() if "def" in r),
        "classes_with_fma_xref": sum(1 for r in terms.values() if "fma" in r),
        "classes_with_mesh": sum(1 for r in terms.values() if "mesh" in r),
        "classes_with_neuronames": sum(1 for r in terms.values() if "neuronames" in r),
        "classes_with_hba": sum(1 for r in terms.values() if "hba" in r),
        "classes_with_dhba": sum(1 for r in terms.values() if "dhba" in r),
        "classes_with_wikipedia": sum(1 for r in terms.values() if "wiki" in r),
        "skipped_obo_terms": dict(skipped_terms.most_common()),
        "sssom_passport_rows": len(passport_rows),
        "extra_obo_fma_xrefs_added": extra_obo_fma,
        "passports_by_target": {f"{ns}:{pred}": cnt for (ns, pred), cnt in passport_counts.most_common()},
        "statements": stmt_stats,
        "fipat_coverage": coverage,
        "output_bytes": {
            "keys.json": os.path.getsize(KEYS_OUT_PATH),
            "statements.tsv": os.path.getsize(STATEMENTS_OUT_PATH),
            "passports.sssom.tsv": os.path.getsize(PASSPORTS_TSV_PATH),
        },
    }

    os.makedirs(REPORTS_DIR, exist_ok=True)
    with open(REPORT_JSON_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print("UBERON build complete:")
    print(
        f"  Classes: {report['classes_total']} "
        f"(defs: {report['classes_with_definition']}, FMA xref: {report['classes_with_fma_xref']}, "
        f"NeuroNames: {report['classes_with_neuronames']}, HBA: {report['classes_with_hba']}, "
        f"Wikipedia: {report['classes_with_wikipedia']})"
    )
    print(f"  Statements: {stmt_stats['canonical_statements']} canonical 1-hop")
    print(f"  SSSOM passports: {report['sssom_passport_rows']} rows (extra OBO FMA: {extra_obo_fma})")
    print(f"  Output bytes: {report['output_bytes']}")
    print(
        f"  FIPAT reach: {coverage.get('by_namespace')} | matched={coverage.get('fipat_structures_matched_to_uberon')} | "
        f"cross-check={coverage.get('wikidata_vs_uberon_fma_crosscheck')}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
