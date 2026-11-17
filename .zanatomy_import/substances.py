"""
Substance keys (ADR 0014): regenerable list of the body's hormones, transmitters, metabolites, and ions.

Why:
    Structure keys in structures.json anchor anatomical parts; substance keys anchor
    chemicals, hormones, neurotransmitters, metabolites, and ions so text (OpenStax),
    receptors, concentrations, and models can meet in one append-only hub (public/data/substances.json).

Caveats:
    - Append-only: existing keys in public/data/substances.json are never deleted or renamed;
      rows marked review "approved" or "rejected" are never modified.
    - Key collisions stop the run before writing substances.json; resolve quirks in
      .zanatomy_import/substance_overrides.json with {name/key, action, reason, evidence, date}.
    - ChEBI filter on Wikidata lookups prevents homonyms ("Olive" fruit vs olivary body)
      and avoids matching synthetic non-biochemical terms from OpenStax index words.

Sources:
    - Guide to PHARMACOLOGY (IUPHAR/BPS, guidetopharmacology.org): ligands.tsv,
      ligand_id_mapping.tsv, peptides.tsv, interactions.tsv. Licence: ODbL (database), CC BY-SA 4.0 (contents).
    - OpenStax Anatomy and Physiology 2e index terms via .zanatomy_import/reports/openstax_links_report.json
      and public/data/text/openstax/index.json (CC BY-NC-SA 4.0).
    - Wikidata SPARQL (https://query.wikidata.org/sparql) via modules/wiki_client.py (CC0).

Usage:
    npm run substances
    npm run substances -- --redo
"""
import argparse
import csv
import html
import json
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.request
from collections import Counter
from datetime import date

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)

from modules.runners import ui
from modules.wiki_client import CACHE_DIR, USER_AGENT, chunks, sparql
from structures import ROOT_DIR, load_json, write_json

STEP = {
    "name": "substances",
    "sources": {
        "gtopdb_base": "https://www.guidetopharmacology.org/DATA/",
        "gtopdb_files": (
            "ligands.tsv",
            "ligand_id_mapping.tsv",
            "peptides.tsv",
            "interactions.tsv",
        ),
        "openstax_index": os.path.join(ROOT_DIR, "public", "data", "text", "openstax", "index.json"),
        "openstax_links_report": os.path.join(CURRENT_DIR, "reports", "openstax_links_report.json"),
    },
    "overrides": os.path.join(CURRENT_DIR, "substance_overrides.json"),
    "output": os.path.join(ROOT_DIR, "public", "data", "substances.json"),
    "report": os.path.join(CURRENT_DIR, "reports", "substances_report.json"),
    "cache": os.path.join(CACHE_DIR, "gtopdb"),
}

GREEK_TRANSLIT = {
    "α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta", "ε": "epsilon",
    "ζ": "zeta", "η": "eta", "θ": "theta", "ι": "iota", "κ": "kappa",
    "λ": "lambda", "μ": "mu", "ν": "nu", "ξ": "xi", "ο": "omicron",
    "π": "pi", "ρ": "rho", "σ": "sigma", "τ": "tau", "υ": "upsilon",
    "φ": "phi", "χ": "chi", "ψ": "psi", "ω": "omega",
    "Α": "alpha", "Β": "beta", "Γ": "gamma", "Δ": "delta", "Ε": "epsilon",
    "Ζ": "zeta", "Η": "eta", "Θ": "theta", "Ι": "iota", "Κ": "kappa",
    "Λ": "lambda", "Μ": "mu", "Ν": "nu", "Ξ": "xi", "Ο": "omicron",
    "Π": "pi", "Ρ": "rho", "Σ": "sigma", "Τ": "tau", "Υ": "upsilon",
    "Φ": "phi", "Χ": "chi", "Ψ": "psi", "Ω": "omega",
}
HTML_TAG_RE = re.compile(r"</?(?:sup|sub|i|b|em|strong|span)[^>]*>", re.IGNORECASE)
SHORT_CODE_RE = re.compile(r"\s*\(([A-Za-z0-9+\-]{1,10})\)\s*$")
REVIEWED = ("approved", "rejected")
PASSPORT_ORDER = ("wikidata", "chebi", "hmdb", "gtopdb", "pubchem", "uniprot")


def clean_text(raw):
    if not raw:
        return ""
    s = html.unescape(raw)
    s = HTML_TAG_RE.sub("", s)
    return " ".join(s.split()).strip()


def slugify_substance(name):
    text = "".join(GREEK_TRANSLIT.get(ch, ch) for ch in clean_text(name))
    text = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode("ascii")
    text = text.lower().replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def normalize_chebi(raw):
    if not raw:
        return None
    s = str(raw).strip().upper()
    if s.startswith("CHEBI:"):
        s = s[6:]
    return s if s.isdigit() else None


def sparql_literal(text):
    escaped = text.replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ")
    return f'"{escaped}"@en'


def sparql_str_literal(text):
    escaped = text.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def fetch_gtopdb_cached():
    os.makedirs(STEP["cache"], exist_ok=True)
    paths = {}
    for fname in STEP["sources"]["gtopdb_files"]:
        path = os.path.join(STEP["cache"], fname)
        if not os.path.exists(path):
            url = STEP["sources"]["gtopdb_base"] + fname
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=60) as resp:
                with open(path, "wb") as f:
                    f.write(resp.read())
        paths[fname] = path
    return paths


def read_gtopdb_tsv(path):
    with open(path, encoding="utf-8", errors="replace") as f:
        lines = f.read().splitlines()
    if lines and lines[0].lstrip("\"").startswith("#"):
        lines = lines[1:]
    return list(csv.DictReader(lines, delimiter="\t"))


def _new_item(qid):
    return {
        "qid": qid,
        "label": None,
        "alts": set(),
        "desc": None,
        "chebi": set(),
        "hmdb": set(),
        "gtopdb": set(),
        "pubchem": set(),
        "uniprot": set(),
        "enwiki": None,
    }


def _split_pipe(val):
    if not val:
        return []
    return [v for v in val.split("|") if v]


def wikidata_by_external_id(prop_code, values, extra_where="", chunk_size=150):
    by_val = {}
    clean_vals = sorted({str(v).strip() for v in values if v and str(v).strip()})
    for batch in chunks(clean_vals, chunk_size):
        vals_clause = " ".join(sparql_str_literal(v) for v in batch)
        query = (
            "SELECT DISTINCT ?item ?lookup WHERE {\n"
            f"VALUES ?lookup {{ {vals_clause} }}\n"
            f"?item wdt:{prop_code} ?lookup .\n"
            f"{extra_where}"
            "}"
        )
        for b in sparql(query):
            qid = b["item"]["value"].rsplit("/", 1)[1]
            val = b["lookup"]["value"]
            by_val.setdefault(val, set()).add(qid)
    return by_val


def wikidata_by_qids(qids, chunk_size=40):
    items = {}
    clean = sorted({q for q in qids if q and q.startswith("Q")})
    batches = list(chunks(clean, chunk_size))
    for i, batch in enumerate(batches, 1):
        vals = " ".join("wd:" + q for q in batch)
        meta_query = (
            "SELECT ?item "
            "(SAMPLE(?enLabel) AS ?enLabel1) "
            "(SAMPLE(?desc) AS ?desc1) "
            "(SAMPLE(?enwiki) AS ?enwiki1) "
            "(GROUP_CONCAT(DISTINCT ?chebi; separator=\"|\") AS ?chebis) "
            "(GROUP_CONCAT(DISTINCT ?hmdb; separator=\"|\") AS ?hmdbs) "
            "(GROUP_CONCAT(DISTINCT ?gtopdb; separator=\"|\") AS ?gtopdbs) "
            "(GROUP_CONCAT(DISTINCT ?pubchem; separator=\"|\") AS ?pubchems) "
            "(GROUP_CONCAT(DISTINCT ?uniprot; separator=\"|\") AS ?uniprots) "
            "WHERE {\n"
            f"VALUES ?item {{ {vals} }}\n"
            "OPTIONAL { ?item rdfs:label ?enLabel FILTER(LANG(?enLabel) = \"en\") }\n"
            "OPTIONAL { ?item schema:description ?desc FILTER(LANG(?desc) = \"en\") }\n"
            "OPTIONAL { ?item wdt:P683 ?chebi }\n"
            "OPTIONAL { ?item wdt:P2057 ?hmdb }\n"
            "OPTIONAL { ?item wdt:P595 ?gtopdb }\n"
            "OPTIONAL { ?item wdt:P662 ?pubchem }\n"
            "OPTIONAL { ?item wdt:P352 ?uniprot }\n"
            "OPTIONAL { ?enwiki schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }\n"
            "} GROUP BY ?item"
        )
        for b in sparql(meta_query):
            qid = b["item"]["value"].rsplit("/", 1)[1]
            it = items.setdefault(qid, _new_item(qid))
            if "enLabel1" in b and b["enLabel1"].get("value"):
                it["label"] = b["enLabel1"]["value"]
            if "desc1" in b and b["desc1"].get("value"):
                it["desc"] = b["desc1"]["value"]
            if "enwiki1" in b and b["enwiki1"].get("value"):
                it["enwiki"] = b["enwiki1"]["value"].rsplit("/wiki/", 1)[-1].replace("_", " ")
            for field, prop in (
                ("chebis", "chebi"),
                ("hmdbs", "hmdb"),
                ("gtopdbs", "gtopdb"),
                ("pubchems", "pubchem"),
                ("uniprots", "uniprot"),
            ):
                if field in b and b[field].get("value"):
                    it[prop].update(_split_pipe(b[field]["value"]))

        alts_query = (
            "SELECT ?item ?alt WHERE {\n"
            f"VALUES ?item {{ {vals} }}\n"
            "?item skos:altLabel ?alt .\n"
            "FILTER(LANG(?alt) = \"en\")\n"
            "}"
        )
        for b in sparql(alts_query):
            qid = b["item"]["value"].rsplit("/", 1)[1]
            if qid in items and "alt" in b and b["alt"].get("value"):
                items[qid]["alts"].add(b["alt"]["value"])
        if len(batches) > 5 and (i % 5 == 0 or i == len(batches)):
            print(f"    [wikidata] fetched metadata for {i}/{len(batches)} QID batches", flush=True)
    return items


def wikidata_chemical_by_labels(terms, chunk_size=60):
    by_term = {}
    matched_qids = set()
    clean = sorted({t.strip() for t in terms if t and len(t.strip()) >= 3})
    batches = list(chunks(clean, chunk_size))
    for i, batch in enumerate(batches, 1):
        vals = " ".join(sparql_literal(t) for t in batch)
        query = (
            "SELECT DISTINCT ?item ?lookup ?viaLabel WHERE {\n"
            f"VALUES ?lookup {{ {vals} }}\n"
            "{ ?item rdfs:label ?lookup . BIND(true AS ?viaLabel) }\n"
            "UNION\n"
            "{ ?item skos:altLabel ?lookup . BIND(false AS ?viaLabel) }\n"
            "FILTER EXISTS { ?item wdt:P683 [] }\n"
            "}"
        )
        for b in sparql(query):
            qid = b["item"]["value"].rsplit("/", 1)[1]
            via = b.get("viaLabel", {}).get("value") == "true"
            by_term.setdefault(b["lookup"]["value"], set()).add((qid, via))
            matched_qids.add(qid)
        if i % 15 == 0 or i == len(batches):
            print(f"    [wikidata] scanned {i}/{len(batches)} OpenStax label batches ({len(matched_qids)} QIDs)", flush=True)
    items = wikidata_by_qids(matched_qids) if matched_qids else {}
    return by_term, items


def item_passport_score(item):
    return (
        (1 if item.get("hmdb") else 0)
        + (1 if item.get("gtopdb") else 0)
        + (1 if item.get("pubchem") else 0)
        + (1 if item.get("chebi") else 0)
        + (1 if item.get("enwiki") else 0)
    )


def pick_best_qid(qids, items, preferred_name=None, label_via_map=None):
    """Pick the best Wikidata item deterministically; return (chosen_qid, alternatives_list)."""
    candidates = [q for q in sorted(set(qids)) if q in items]
    if not candidates:
        return None, []
    if len(candidates) == 1:
        return candidates[0], []

    pref_lower = preferred_name.lower() if preferred_name else ""

    def score(qid):
        it = items[qid]
        via_label = 1 if (label_via_map and label_via_map.get(qid)) else 0
        exact_lbl = 1 if (pref_lower and (it.get("label") or "").lower() == pref_lower) else 0
        return (via_label, exact_lbl, item_passport_score(it), -int(qid[1:]) if qid[1:].isdigit() else 0)

    ranked = sorted(candidates, key=score, reverse=True)
    best = ranked[0]
    best_sig = score(best)[:3]
    tied = [q for q in ranked[1:] if score(q)[:3] == best_sig]
    return best, tied


def load_overrides():
    raw = load_json(STEP["overrides"], [])
    if not isinstance(raw, list):
        raise ValueError(f"{STEP['overrides']} must be a JSON array")
    by_gtopdb = {}
    by_name = {}
    by_key = {}
    for entry in raw:
        if not isinstance(entry, dict):
            continue
        if entry.get("gtopdb"):
            by_gtopdb[str(entry["gtopdb"]).strip()] = entry
        if entry.get("name"):
            by_name[clean_text(entry["name"]).lower()] = entry
        if entry.get("key"):
            by_key[str(entry["key"]).strip()] = entry
    return {"raw": raw, "by_gtopdb": by_gtopdb, "by_name": by_name, "by_key": by_key}


def find_override(overrides, *, gtopdb_id=None, name=None, key=None):
    if gtopdb_id and str(gtopdb_id) in overrides["by_gtopdb"]:
        return overrides["by_gtopdb"][str(gtopdb_id)]
    if name:
        ov = overrides["by_name"].get(clean_text(name).lower())
        if ov:
            return ov
    if key and key in overrides["by_key"]:
        return overrides["by_key"][key]
    return None


def filter_clean_synonyms(raw_syns, own_name):
    own_lower = clean_text(own_name).lower()
    seen = set()
    out = []
    for raw in raw_syns:
        s = clean_text(raw)
        if not s or "®" in s or "™" in s or len(s) > 100:
            continue
        low = s.lower()
        if low == own_lower or low in seen:
            continue
        seen.add(low)
        out.append(s)
    return out


def collect_gtopdb_seed(paths, overrides, report):
    ligs = {r["Ligand ID"]: r for r in read_gtopdb_tsv(paths["ligands.tsv"]) if r.get("Ligand ID")}
    maps = {r["Ligand id"]: r for r in read_gtopdb_tsv(paths["ligand_id_mapping.tsv"]) if r.get("Ligand id")}
    peps = {r["Ligand id"]: r for r in read_gtopdb_tsv(paths["peptides.tsv"]) if r.get("Ligand id")}
    inter = read_gtopdb_tsv(paths["interactions.tsv"])

    endo_human_ids = {
        r["Ligand ID"]
        for r in inter
        if (r.get("Endogenous") or "").lower() == "true" and "Human" in (r.get("Target Species") or "")
    }
    pep_human_ids = {
        lid
        for lid, r in peps.items()
        if "Endogenous" in (r.get("Type") or "") and "Human" in (r.get("Species") or "")
    }
    metab_ids = {lid for lid, r in ligs.items() if r.get("Type") == "Metabolite"}

    seed_ids = sorted(endo_human_ids | pep_human_ids | metab_ids, key=lambda x: int(x))
    candidates = {}
    alias_merges = []

    for lid in seed_ids:
        row = ligs.get(lid)
        if not row:
            continue
        raw_name = clean_text(row.get("Name"))
        ov = find_override(overrides, gtopdb_id=lid, name=raw_name)
        if ov and ov.get("action") == "skip":
            report["overrides_applied"].append({"source": "gtopdb", "gtopdb": lid, "name": raw_name, "action": "skip", "reason": ov.get("reason")})
            continue
        if ov and ov.get("action") == "alias_of":
            alias_merges.append((ov["target"], lid, row, ov))
            report["overrides_applied"].append({"source": "gtopdb", "gtopdb": lid, "name": raw_name, "action": "alias_of", "target": ov["target"], "reason": ov.get("reason")})
            continue

        if ov and ov.get("action") == "rename_key" and ov.get("target"):
            key = ov["target"]
            report["overrides_applied"].append({"source": "gtopdb", "gtopdb": lid, "name": raw_name, "action": "rename_key", "target": key, "reason": ov.get("reason")})
        else:
            key = slugify_substance(raw_name)

        if not key:
            report["collisions"].append({"key": "", "source": "gtopdb", "gtopdb": lid, "name": raw_name})
            continue

        if key in candidates:
            report["collisions"].append({
                "key": key,
                "existing": {"gtopdb": candidates[key]["ids"]["gtopdb"], "name": candidates[key]["name"]},
                "incoming": {"gtopdb": lid, "name": raw_name},
            })
            continue

        m = maps.get(lid, {})
        ids = {"gtopdb": lid}
        chebi = normalize_chebi(m.get("Chebi ID"))
        if chebi:
            ids["chebi"] = chebi
        pubchem = (m.get("PubChem CID") or row.get("PubChem CID") or "").strip()
        if pubchem:
            ids["pubchem"] = pubchem
        uniprot_raw = (row.get("UniProt ID") or m.get("UniProt id") or "").strip()
        if not uniprot_raw and row.get("Ligand Subunit UniProt IDs"):
            # Format: (SubunitID:P12345)|...
            uniprot_raw = "|".join(re.findall(r":([A-Z0-9]{6,10})", row["Ligand Subunit UniProt IDs"]))
        if uniprot_raw:
            first_up = [u.strip() for u in uniprot_raw.split("|") if u.strip()]
            if first_up:
                ids["uniprot"] = first_up[0]

        syns = []
        if row.get("Synonyms"):
            syns.extend(row["Synonyms"].split("|"))
        if row.get("INN"):
            syns.extend(row["INN"].split("|"))
        # Keep unprefixed form e.g. "adrenaline" for "(-)-adrenaline"
        if raw_name.startswith(("(-)-", "(+)-", "(±)-")):
            syns.append(raw_name.split(")-", 1)[1])

        candidates[key] = {
            "key": key,
            "name": raw_name,
            "added_by": "gtopdb",
            "ligand_type": row.get("Type") or None,
            "ids": ids,
            "synonyms": filter_clean_synonyms(syns, raw_name),
            "match": "gtopdb-seed",
        }

    # Merge alias_of rows (synonyms + missing IDs) onto their canonical key
    for target_key, lid, row, _ in alias_merges:
        target = candidates.get(target_key)
        if not target:
            report["collisions"].append({"key": target_key, "missing_alias_target_for": lid, "name": clean_text(row.get("Name"))})
            continue
        extra_syns = [clean_text(row.get("Name"))]
        if row.get("Synonyms"):
            extra_syns.extend(row["Synonyms"].split("|"))
        target["synonyms"] = filter_clean_synonyms(target["synonyms"] + extra_syns, target["name"])

    return candidates


def match_seed_to_wikidata(candidates, report):
    # 1. Exact GtoPdb ligand ID (P595)
    gtop_ids = [c["ids"]["gtopdb"] for c in candidates.values() if c["ids"].get("gtopdb")]
    by_gtop = wikidata_by_external_id("P595", gtop_ids)

    # 2. Exact ChEBI ID (P683) for remaining
    need_chebi = [c["ids"]["chebi"] for c in candidates.values() if c["ids"].get("gtopdb") not in by_gtop and c["ids"].get("chebi")]
    by_chebi = wikidata_by_external_id("P683", need_chebi)

    # 3. Exact PubChem CID (P662) for remaining
    need_pub = [
        c["ids"]["pubchem"]
        for c in candidates.values()
        if c["ids"].get("gtopdb") not in by_gtop and c["ids"].get("chebi") not in by_chebi and c["ids"].get("pubchem")
    ]
    by_pub = wikidata_by_external_id("P662", need_pub)

    # 4. Exact UniProt ID (P352) for peptides still unmatched
    need_up = [
        c["ids"]["uniprot"]
        for c in candidates.values()
        if (
            c["ids"].get("gtopdb") not in by_gtop
            and c["ids"].get("chebi") not in by_chebi
            and c["ids"].get("pubchem") not in by_pub
            and c["ids"].get("uniprot")
        )
    ]
    by_up = wikidata_by_external_id("P352", need_up)

    all_qids = set()
    for mapping in (by_gtop, by_chebi, by_pub, by_up):
        for qids in mapping.values():
            all_qids.update(qids)
    all_items = wikidata_by_qids(all_qids) if all_qids else {}

    for key, cand in candidates.items():
        ids = cand["ids"]
        qids = None
        method = "gtopdb-seed"
        if ids.get("gtopdb") in by_gtop:
            qids = by_gtop[ids["gtopdb"]]
            method = "wikidata-gtopdb"
        elif ids.get("chebi") in by_chebi:
            qids = by_chebi[ids["chebi"]]
            method = "wikidata-chebi"
        elif ids.get("pubchem") in by_pub:
            qids = by_pub[ids["pubchem"]]
            method = "wikidata-pubchem"
        elif ids.get("uniprot") in by_up:
            qids = by_up[ids["uniprot"]]
            method = "wikidata-uniprot"

        if qids:
            chosen, tied = pick_best_qid(qids, all_items, preferred_name=cand["name"])
            if chosen:
                cand["wikidata"] = chosen
                cand["match"] = method
                apply_wikidata_item_fields(cand, all_items[chosen])
                if tied:
                    cand["alternatives"] = tied
                    report["tied"].append({"key": key, "name": cand["name"], "chosen": chosen, "alternatives": tied})

    return all_items


def apply_wikidata_item_fields(row, item):
    if item.get("desc") and not row.get("description"):
        row["description"] = item["desc"]
    ids = row.setdefault("ids", {})
    for prop in ("chebi", "hmdb", "gtopdb", "pubchem", "uniprot"):
        if not ids.get(prop) and item.get(prop):
            ids[prop] = sorted(item[prop])[0]
    wd_syns = []
    if item.get("label"):
        wd_syns.append(item["label"])
    if item.get("alts"):
        wd_syns.extend(sorted(item["alts"]))
    row["synonyms"] = filter_clean_synonyms(row.get("synonyms", []) + wd_syns, row["name"])


def expand_openstax_lookup_forms(term):
    forms = [term.strip()]
    stripped = SHORT_CODE_RE.sub("", term).strip()
    if stripped and stripped != term and len(stripped) >= 3:
        forms.append(stripped)
    out = []
    seen = set()
    for f in forms:
        for v in (f, f.lower(), f[:1].upper() + f[1:] if len(f) > 1 else f):
            if len(v) >= 3 and v not in seen:
                seen.add(v)
                out.append(v)
    return out


def collect_openstax_substances(candidates, overrides, report):
    links_rep = load_json(STEP["sources"]["openstax_links_report"], {})
    unmapped_terms = links_rep.get("indexTermsWithoutKeyOrTopic") or []
    if not unmapped_terms:
        idx_doc = load_json(STEP["sources"]["openstax_index"], {})
        unmapped_terms = sorted((idx_doc.get("terms") or {}).keys())

    # Index existing seed names/synonyms/QIDs/ChEBIs to avoid duplicate rows
    known_names = {}
    known_qids = {}
    known_chebis = {}
    for key, row in candidates.items():
        known_names[row["name"].lower()] = key
        known_names[key] = key
        for s in row.get("synonyms", []):
            known_names.setdefault(s.lower(), key)
        if row.get("wikidata"):
            known_qids.setdefault(row["wikidata"], key)
        if row.get("ids", {}).get("chebi"):
            known_chebis.setdefault(row["ids"]["chebi"], key)

    to_query = []
    term_variants = {}
    for raw_term in unmapped_terms:
        clean = clean_text(raw_term)
        low = clean.lower()
        stripped = SHORT_CODE_RE.sub("", clean).strip().lower()
        if low in known_names or (stripped and stripped in known_names):
            report["openstax_already_in_seed"].append({"term": raw_term, "key": known_names.get(low) or known_names.get(stripped)})
            continue
        ov = find_override(overrides, name=raw_term)
        if ov and ov.get("action") == "skip":
            report["overrides_applied"].append({"source": "openstax-index", "name": raw_term, "action": "skip", "reason": ov.get("reason")})
            continue
        if ov and ov.get("action") == "alias_of":
            target_key = ov.get("target")
            if target_key in candidates:
                target = candidates[target_key]
                target["synonyms"] = filter_clean_synonyms(target["synonyms"] + [clean, SHORT_CODE_RE.sub("", clean).strip()], target["name"])
                report["overrides_applied"].append({"source": "openstax-index", "name": raw_term, "action": "alias_of", "target": target_key, "reason": ov.get("reason")})
                continue
        forms = expand_openstax_lookup_forms(clean)
        if forms:
            term_variants[raw_term] = forms
            to_query.extend(forms)

    with ui.get_status(f"Querying Wikidata (ChEBI-filtered) for {len(term_variants)} OpenStax terms..."):
        by_term, wd_items = wikidata_chemical_by_labels(set(to_query))

    # Map each matched OpenStax term -> best QID
    new_qid_terms = {}
    unresolved = []
    for raw_term, forms in term_variants.items():
        qids = set()
        via_map = {}
        for f in forms:
            for qid, via in by_term.get(f, set()):
                qids.add(qid)
                via_map[qid] = via_map.get(qid, False) or via
        if not qids:
            unresolved.append(raw_term)
            continue

        chosen, tied = pick_best_qid(qids, wd_items, preferred_name=SHORT_CODE_RE.sub("", clean_text(raw_term)).strip(), label_via_map=via_map)
        if not chosen:
            unresolved.append(raw_term)
            continue

        item = wd_items[chosen]
        chebi = sorted(item["chebi"])[0] if item.get("chebi") else None
        existing_key = known_qids.get(chosen) or (chebi and known_chebis.get(chebi))
        if existing_key:
            target = candidates[existing_key]
            target["synonyms"] = filter_clean_synonyms(target["synonyms"] + [raw_term, SHORT_CODE_RE.sub("", clean_text(raw_term)).strip()], target["name"])
            report["openstax_merged_into_seed"].append({"term": raw_term, "key": existing_key, "wikidata": chosen})
            continue

        bucket = new_qid_terms.setdefault(chosen, {"terms": [], "tied": set()})
        bucket["terms"].append(raw_term)
        bucket["tied"].update(tied)

    for qid, info in sorted(new_qid_terms.items()):
        item = wd_items[qid]
        preferred = clean_text(item.get("label") or SHORT_CODE_RE.sub("", clean_text(info["terms"][0])).strip())
        ov = find_override(overrides, name=preferred) or find_override(overrides, name=info["terms"][0])
        if ov and ov.get("action") == "skip":
            report["overrides_applied"].append({"source": "openstax-index", "name": preferred, "wikidata": qid, "action": "skip", "reason": ov.get("reason")})
            continue
        if ov and ov.get("action") == "alias_of" and ov.get("target") in candidates:
            target_key = ov["target"]
            target = candidates[target_key]
            target["synonyms"] = filter_clean_synonyms(
                target["synonyms"] + info["terms"] + [SHORT_CODE_RE.sub("", clean_text(t)).strip() for t in info["terms"]],
                target["name"],
            )
            report["overrides_applied"].append({"source": "openstax-index", "name": preferred, "wikidata": qid, "action": "alias_of", "target": target_key, "reason": ov.get("reason")})
            continue

        if ov and ov.get("action") == "rename_key" and ov.get("target"):
            key = ov["target"]
            report["overrides_applied"].append({"source": "openstax-index", "name": preferred, "action": "rename_key", "target": key, "reason": ov.get("reason")})
        else:
            key = slugify_substance(preferred)

        if not key:
            report["collisions"].append({"key": "", "source": "openstax-index", "wikidata": qid, "name": preferred, "terms": info["terms"]})
            continue

        if key in candidates:
            report["collisions"].append({
                "key": key,
                "existing": {"name": candidates[key]["name"], "wikidata": candidates[key].get("wikidata"), "added_by": candidates[key].get("added_by")},
                "incoming": {"name": preferred, "wikidata": qid, "added_by": "openstax-index", "terms": info["terms"]},
            })
            continue

        row = {
            "key": key,
            "name": preferred,
            "added_by": "openstax-index",
            "wikidata": qid,
            "ids": {},
            "synonyms": filter_clean_synonyms(
                info["terms"] + [SHORT_CODE_RE.sub("", clean_text(t)).strip() for t in info["terms"]],
                preferred,
            ),
            "match": "wikidata-openstax-chebi",
        }
        apply_wikidata_item_fields(row, item)
        tied = sorted(t for t in info["tied"] if t != qid)
        if tied:
            row["alternatives"] = tied
            report["tied"].append({"key": key, "name": preferred, "chosen": qid, "alternatives": tied})

        candidates[key] = row
        known_qids[qid] = key
        if row["ids"].get("chebi"):
            known_chebis[row["ids"]["chebi"]] = key

    report["unresolved_openstax_terms"] = sorted(unresolved)


def run_substances(redo=False):
    ui.print_step("Preparing human endogenous substance seed (Guide to PHARMACOLOGY)...")
    overrides = load_overrides()
    report = {
        "generated": date.today().isoformat(),
        "sources": {},
        "new_keys": [],
        "orphans": [],
        "collisions": [],
        "overrides_applied": [],
        "tied": [],
        "openstax_already_in_seed": [],
        "openstax_merged_into_seed": [],
        "unresolved_openstax_terms": [],
    }

    paths = fetch_gtopdb_cached()
    candidates = collect_gtopdb_seed(paths, overrides, report)

    with ui.get_status(f"Matching {len(candidates)} GtoPdb seed substances on Wikidata..."):
        match_seed_to_wikidata(candidates, report)

    collect_openstax_substances(candidates, overrides, report)

    if report["collisions"]:
        write_json(STEP["report"], report)
        ui.print_fatal(
            f"{len(report['collisions'])} substance key collision(s); nothing written to substances.json.",
            f"Resolve in {STEP['overrides']}. Report: {STEP['report']}",
        )
        return False

    # Fill passports for any pre-existing manual/unreviewed Wikidata rows in substances.json
    existing_doc = load_json(STEP["output"], None) or {
        "about": (
            "One row per substance (hormones, transmitters, metabolites, ions). Keys never change. "
            "Rows are reviewed data: scripts append, fill empty passports, and never delete. See docs/adr/0014."
        ),
        "licence": "CC0-1.0 / ODbL / CC BY-SA 4.0 (passports Wikidata CC0; GtoPdb ODbL + CC BY-SA 4.0)",
        "substances": {},
    }
    rows = existing_doc.setdefault("substances", {})
    extra_qids = [
        r["wikidata"]
        for k, r in rows.items()
        if r.get("wikidata") and k not in candidates and r.get("review") not in REVIEWED
    ]
    extra_items = wikidata_by_qids(extra_qids) if extra_qids else {}

    today = date.today().isoformat()
    for key, cand in sorted(candidates.items()):
        existing = rows.get(key)
        if not existing:
            row = {
                "name": cand["name"],
                "added": today,
                "added_by": cand["added_by"],
                "match": cand["match"],
            }
            if cand.get("wikidata"):
                row["wikidata"] = cand["wikidata"]
            ordered_ids = {k: cand["ids"][k] for k in PASSPORT_ORDER if cand["ids"].get(k)}
            if ordered_ids:
                row["ids"] = ordered_ids
            if cand.get("description"):
                row["description"] = cand["description"]
            if cand.get("synonyms"):
                row["synonyms"] = cand["synonyms"]
            if cand.get("alternatives"):
                row["alternatives"] = cand["alternatives"]
            row["review"] = "unreviewed"
            rows[key] = row
            report["new_keys"].append(key)
        else:
            if existing.get("review") in REVIEWED:
                continue
            if redo or not existing.get("wikidata"):
                if cand.get("wikidata"):
                    existing["wikidata"] = cand["wikidata"]
                    existing["match"] = cand["match"]
            if redo or not existing.get("description"):
                if cand.get("description"):
                    existing["description"] = cand["description"]
            ex_ids = existing.setdefault("ids", {})
            for p in PASSPORT_ORDER:
                if (redo or not ex_ids.get(p)) and cand["ids"].get(p):
                    ex_ids[p] = cand["ids"][p]
            if ex_ids:
                existing["ids"] = {k: ex_ids[k] for k in PASSPORT_ORDER if ex_ids.get(k)}
            if cand.get("synonyms"):
                existing["synonyms"] = filter_clean_synonyms(
                    list(existing.get("synonyms") or []) + cand["synonyms"],
                    existing.get("name") or cand["name"],
                )
            if cand.get("alternatives") and (redo or not existing.get("alternatives")):
                existing["alternatives"] = cand["alternatives"]
            existing.setdefault("review", "unreviewed")

    for key, row in rows.items():
        if key not in candidates:
            report["orphans"].append(key)
            qid = row.get("wikidata")
            if row.get("review") not in REVIEWED and qid in extra_items:
                apply_wikidata_item_fields(row, extra_items[qid])

    existing_doc["substances"] = dict(sorted(rows.items()))

    by_source = Counter(r.get("added_by", "unknown") for r in existing_doc["substances"].values())
    passports = {
        p: sum(
            1
            for r in existing_doc["substances"].values()
            if (r.get("wikidata") if p == "wikidata" else r.get("ids", {}).get(p))
        )
        for p in PASSPORT_ORDER
    }
    report["sources"] = dict(by_source)
    report["total_substances"] = len(existing_doc["substances"])
    report["passports"] = passports

    write_json(STEP["output"], existing_doc)
    write_json(STEP["report"], report)

    ui.print_summary("Substance keys", {
        "Total substances": len(existing_doc["substances"]),
        "From GtoPdb": by_source.get("gtopdb", 0),
        "From OpenStax index": by_source.get("openstax-index", 0),
        "New keys added": len(report["new_keys"]),
        "Orphans": len(report["orphans"]),
        "With Wikidata": passports["wikidata"],
        "With ChEBI": passports["chebi"],
        "With HMDB": passports["hmdb"],
        "With GtoPdb ID": passports["gtopdb"],
        "Toss-ups": len(report["tied"]),
        "OpenStax unresolved": len(report["unresolved_openstax_terms"]),
    })
    ui.print_info("Report:", os.path.relpath(STEP["report"], ROOT_DIR))
    return True


def main():
    parser = argparse.ArgumentParser(description="Build append-only substance keys list (public/data/substances.json).")
    parser.add_argument("--redo", action="store_true", help="Recompute passport/match fields on unreviewed rows.")
    args = parser.parse_args()
    return 0 if run_substances(redo=args.redo) else 1


if __name__ == "__main__":
    sys.exit(main())
