"""
Compile per-bundle external ID passports into one Core runtime crosswalk (`public/data/crosswalk/`),
plus a human-inspectable master SSSOM table and coverage report (`pipeline/reports/`).

Why:
    Per ADR 0020, every dataset bundle keeps its own native identifiers (`TNA:`, `TA2:`, `FMA:`,
    `UBERON:`, `wikidata:`, `yeo7:`, etc.) in its trees and `statements` without build-time
    translation. Each bundle publishes only the ID equivalences its own source knows; this central
    script stitches those passports together into exact identity clusters so Core can resolve any
    selected ID across all active extensions at runtime.

How:
    1. Discover and read available passports gracefully (skipping missing optional bundles):
       - FIPAT (`bundles/fipat/maps/crosswalk.tsv`, `public/data/fipat/tna_tree.json`)
       - Wikidata (`bundles/wikidata/maps/structures.sssom.tsv`)
       - FMA (`bundles/fma/maps/passports.sssom.tsv`, `public/data/fma/keys.json`)
       - Any future `bundles/*/maps/*.sssom.tsv` passport tables not already handled above.
    2. Merge ONLY `exact` matches in priority tiers using Union-Find with strict namespace
       guardrails (`TNA`, `TA2`, `FMA`, `UBERON`, `wikidata`):
       - Ambiguous N-to-1 claims within a tier are never guessed; they go into `related`.
       - A merge that would put two different IDs of the same strict namespace into one cluster
         is rejected and recorded in `related` as `conflict`.
       - Non-exact matches (`close`, `broader`, `narrower`) stay in `related` and never merge.
    3. Build first-class `.l` / `.r` sided exact clusters from FMA's explicit `Left`/`Right`
       subclasses (`isA` parent matching an unsided cluster + exact stripped label), linking
       e.g. `FMA:4062` (`Left internal carotid artery`) 1-to-1 with `TA2:4463.l` and recording its
       unsided fallback (`["FMA:3947", "l"]`).
    4. Emit `public/data/crosswalk/crosswalk.json`, `pipeline/reports/crosswalk.sssom.tsv`, and
       `pipeline/reports/crosswalk_report.json` (all CC0-1.0).

Usage: python pipeline/crosswalk.py
"""
import csv
import glob
import json
import os
import re
import sys
from collections import Counter, defaultdict
from datetime import date

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BUNDLES_DIR = os.path.join(ROOT_DIR, "bundles")
DATASETS_DIR = os.path.join(ROOT_DIR, "extensions", "datasets")
PUBLIC_DATA_DIR = os.path.join(ROOT_DIR, "public", "data")

OUT_DIR = os.path.join(PUBLIC_DATA_DIR, "crosswalk")
OUT_JSON_PATH = os.path.join(OUT_DIR, "crosswalk.json")
REPORTS_DIR = os.path.join(ROOT_DIR, "pipeline", "reports")
OUT_SSSOM_PATH = os.path.join(REPORTS_DIR, "crosswalk.sssom.tsv")
OUT_REPORT_PATH = os.path.join(REPORTS_DIR, "crosswalk_report.json")

# Namespaces where one exact identity cluster may hold at most ONE ID per namespace.
STRICT_NS = ("TNA", "TA2", "FMA", "UBERON", "wikidata")
STRICT_NS_SET = set(STRICT_NS)

# Suffix-capable schemes that represent left/right laterality via `.l` / `.r` (ADR 0020).
SIDED_SUFFIX_NS = {"TNA", "TA2", "UBERON"}

SSSOM_NON_EXACT_GRADES = {
    "skos:closeMatch": "close",
    "skos:broadMatch": "broader",
    "skos:narrowMatch": "narrower",
    "skos:relatedMatch": "related",
}

SIDE_WORD_RE = re.compile(r"\b(left|right)\b", re.I)
STRIP_SIDE_RE = re.compile(r"\b(?:left|right)\s+", re.I)

CURIE_MAP = {
    "TNA": "https://ifaa.unifr.ch/Public/EntryPage/TAH/",
    "TA2": "https://ta2viewer.openanatomy.org/?id=",
    "FMA": "http://purl.org/sig/ont/fma/fma",
    "UBERON": "http://purl.obolibrary.org/obo/UBERON_",
    "wikidata": "http://www.wikidata.org/entity/",
    "TA98": "https://ifaa.unifr.ch/Public/EntryPage/TA98%20Tree/Entity%20TA98%20EN/",
    "RADLEX": "http://radlex.org/RID/",
    "skos": "http://www.w3.org/2004/02/skos/core#",
    "semapv": "https://w3id.org/semapv/vocab/",
}


def curie_ns(curie):
    """Return the prefix before `:` for a CURIE string, or empty string if absent."""
    return curie.split(":", 1)[0] if ":" in curie else ""


def norm_fma_curie(curie):
    """Normalize `FMA:0323583` -> `FMA:323583` while leaving other CURIEs intact."""
    if curie.startswith("FMA:"):
        raw = curie[4:].strip()
        if raw.isdigit():
            return f"FMA:{raw.lstrip('0') or '0'}"
    return curie.strip()


def read_tsv_rows(path):
    """Read a TSV file, skipping leading `#` comment/metadata lines."""
    if not os.path.exists(path):
        return []
    with open(path, "r", encoding="utf-8") as f:
        lines = [line for line in f if not line.startswith("#") and line.strip()]
    if not lines:
        return []
    return list(csv.DictReader(lines, delimiter="\t"))


class ClusterSet:
    """Disjoint-set structure enforcing at most one ID per strict namespace in each cluster."""

    def __init__(self):
        self.parent = {}
        self.members = {}  # root -> list of curies
        self.ns_map = {}   # root -> {strict_ns: curie}

    def add(self, curie):
        """Ensure `curie` exists as its own singleton cluster and return its root."""
        if curie not in self.parent:
            self.parent[curie] = curie
            self.members[curie] = [curie]
            ns = curie_ns(curie)
            self.ns_map[curie] = {ns: curie} if ns in STRICT_NS_SET else {}
        return self.find(curie)

    def find(self, curie):
        """Find cluster root with path compression."""
        if curie not in self.parent:
            return self.add(curie)
        root = curie
        while self.parent[root] != root:
            root = self.parent[root]
        while self.parent[curie] != root:
            nxt = self.parent[curie]
            self.parent[curie] = root
            curie = nxt
        return root

    def can_merge(self, a, b):
        """Return (ok, reason) checking whether merging clusters of `a` and `b` causes a strict-NS collision."""
        ra = self.find(a)
        rb = self.find(b)
        if ra == rb:
            return True, "already_same"
        na = self.ns_map[ra]
        nb = self.ns_map[rb]
        for ns, val in nb.items():
            if ns in na and na[ns] != val:
                return False, f"conflict:{ns}"
        return True, "ok"

    def merge(self, a, b):
        """Merge clusters of `a` and `b` if conflict-free; return (merged_bool, status_str)."""
        ok, reason = self.can_merge(a, b)
        if not ok:
            return False, reason
        ra = self.find(a)
        rb = self.find(b)
        if ra == rb:
            return False, "already_same"
        if len(self.members[ra]) < len(self.members[rb]):
            ra, rb = rb, ra
        self.parent[rb] = ra
        self.members[ra].extend(self.members[rb])
        self.ns_map[ra].update(self.ns_map[rb])
        del self.members[rb]
        del self.ns_map[rb]
        return True, "merged"


def collect_fipat_passports():
    """Load FIPAT TA2<->TNA crosswalk rows and IFAA TNA FMA/TA98 links."""
    exact_tna_ta2 = []
    non_exact = []
    tna_fma_links = []
    tna_ta98_links = []
    sources_used = []

    cw_path = os.path.join(BUNDLES_DIR, "fipat", "maps", "crosswalk.tsv")
    for row in read_tsv_rows(cw_path):
        a = row.get("alias_id", "").strip()
        b = row.get("canonical_id", "").strip()
        m = row.get("match", "").strip()
        if not a or not b:
            continue
        if m == "exact":
            exact_tna_ta2.append((a, b, "fipat:crosswalk"))
        else:
            non_exact.append((a, b, m or "close", "fipat:crosswalk"))
    if os.path.exists(cw_path):
        sources_used.append("bundles/fipat/maps/crosswalk.tsv")

    tna_path = os.path.join(DATASETS_DIR, "fipat", "data", "tna_tree.json")
    if os.path.exists(tna_path):
        sources_used.append("extensions/datasets/fipat/data/tna_tree.json")
        with open(tna_path, "r", encoding="utf-8") as f:
            tna_data = json.load(f)
        seen_tna_fma = set()
        seen_tna_ta98 = set()

        def walk(nodes):
            for n in nodes:
                key = n.get("key")
                if key and n.get("kind") == "structure":
                    fma = n.get("fma")
                    if fma:
                        f_curie = norm_fma_curie(f"FMA:{fma}")
                        pair = (key, f_curie)
                        if pair not in seen_tna_fma:
                            seen_tna_fma.add(pair)
                            tna_fma_links.append((key, f_curie, "fipat:tna_fma"))
                    ta98 = n.get("ta98")
                    if ta98:
                        t_curie = f"TA98:{str(ta98).strip().upper()}"
                        pair = (key, t_curie)
                        if pair not in seen_tna_ta98:
                            seen_tna_ta98.add(pair)
                            tna_ta98_links.append((key, t_curie, "fipat:tna_ta98"))
                walk(n.get("children", []))

        walk(tna_data.get("roots", []))

    return exact_tna_ta2, tna_fma_links, tna_ta98_links, non_exact, sources_used


def collect_wikidata_passports():
    """Load Wikidata SSSOM mappings split into high-confidence ID tiers, label tiers, and non-exact."""
    sssom_path = os.path.join(BUNDLES_DIR, "wikidata", "maps", "structures.sssom.tsv")
    if not os.path.exists(sssom_path):
        return [], [], [], []

    id_tier = []
    label_tier = []
    non_exact = []
    # Track subject -> Wikidata match_method so chained `via wikidata:Q...` rows inherit confidence
    subj_method = {}
    rows = read_tsv_rows(sssom_path)
    for row in rows:
        subj = row.get("subject_id", "").strip()
        obj = row.get("object_id", "").strip()
        method = row.get("match_method", "").strip()
        if subj and obj.startswith("wikidata:") and method:
            subj_method[subj] = method

    for row in rows:
        subj = norm_fma_curie(row.get("subject_id", "").strip())
        obj = norm_fma_curie(row.get("object_id", "").strip())
        pred = row.get("predicate_id", "").strip()
        method = row.get("match_method", "").strip()
        if not subj or not obj or subj == obj:
            continue
        if pred != "skos:exactMatch":
            grade = SSSOM_NON_EXACT_GRADES.get(pred, "related")
            non_exact.append((subj, obj, grade, f"wikidata:{method or 'sssom'}"))
            continue

        base_method = subj_method.get(subj, method)
        src_tag = f"wikidata:{method or 'sssom'}"
        if base_method in ("id-ta2", "id-fma"):
            id_tier.append((subj, obj, src_tag))
        else:
            label_tier.append((subj, obj, src_tag))

    return id_tier, label_tier, non_exact, ["bundles/wikidata/maps/structures.sssom.tsv"]


def collect_fma_passports():
    """Load FMA v5.1.0 TA98/RadLex SSSOM passports and `keys.json` class metadata."""
    sssom_path = os.path.join(BUNDLES_DIR, "fma", "maps", "passports.sssom.tsv")
    keys_path = os.path.join(DATASETS_DIR, "fma", "data", "keys.json")
    exact = []
    non_exact = []
    fma_keys = {}
    sources_used = []

    if os.path.exists(sssom_path):
        sources_used.append("bundles/fma/maps/passports.sssom.tsv")
        for row in read_tsv_rows(sssom_path):
            subj = norm_fma_curie(row.get("subject_id", "").strip())
            obj = row.get("object_id", "").strip()
            pred = row.get("predicate_id", "").strip()
            method = row.get("match_method", "").strip() or "fma:passport"
            if not subj or not obj:
                continue
            if pred == "skos:exactMatch":
                exact.append((subj, obj, method))
            else:
                non_exact.append((subj, obj, SSSOM_NON_EXACT_GRADES.get(pred, "related"), method))

    if os.path.exists(keys_path):
        sources_used.append("extensions/datasets/fma/data/keys.json")
        with open(keys_path, "r", encoding="utf-8") as f:
            fma_keys = json.load(f).get("keys", {})

    return exact, non_exact, fma_keys, sources_used


def collect_extra_bundle_sssom(known_paths):
    """Discover any additional `bundles/*/maps/*.sssom.tsv` files (e.g. future UBERON)."""
    exact = []
    non_exact = []
    sources_used = []
    pattern = os.path.join(BUNDLES_DIR, "*", "maps", "*.sssom.tsv")
    for path in sorted(glob.glob(pattern)):
        norm_p = os.path.abspath(path)
        if norm_p in known_paths:
            continue
        rel = os.path.relpath(path, ROOT_DIR).replace(os.sep, "/")
        bundle_name = rel.split("/")[1]
        sources_used.append(rel)
        for row in read_tsv_rows(path):
            subj = norm_fma_curie(row.get("subject_id", "").strip())
            obj = norm_fma_curie(row.get("object_id", "").strip())
            pred = row.get("predicate_id", "").strip()
            method = row.get("match_method", "").strip() or f"{bundle_name}:sssom"
            if not subj or not obj or subj == obj:
                continue
            if pred == "skos:exactMatch":
                exact.append((subj, obj, method))
            else:
                non_exact.append((subj, obj, SSSOM_NON_EXACT_GRADES.get(pred, "related"), method))
    return exact, non_exact, sources_used


def apply_tier(clusters, pairs, tier_name, related_list, stats, sssom_edges):
    """
    Apply a tier of `(subj, obj, source)` exact candidate pairs onto `clusters`:
    - Any target `obj` claimed by >1 distinct existing cluster in this tier is ambiguous -> `related`.
    - Any source cluster claiming >1 distinct target ID in the same strict namespace in this tier -> `related`.
    - Remaining 1-to-1 pairs merge if conflict-free across `STRICT_NS`.
    """
    # Deduplicate exact (subj_cluster_or_id, obj) while preserving deterministic order
    by_target = defaultdict(list)  # obj -> list of (subj, obj, src)
    by_subj_ns = defaultdict(set)  # (subj_root, obj_ns) -> set of obj

    for subj, obj, src in pairs:
        if subj == obj:
            continue
        ra = clusters.find(subj)
        rb = clusters.find(obj)
        if ra == rb:
            continue
        by_target[obj].append((subj, obj, src))
        ons = curie_ns(obj)
        if ons in STRICT_NS_SET:
            by_subj_ns[(ra, ons)].add(obj)

    ambiguous_targets = {
        obj for obj, plist in by_target.items()
        if len({clusters.find(s) for s, _, _ in plist}) > 1
    }
    ambiguous_subj_ns = {
        k for k, objs in by_subj_ns.items()
        if len(objs) > 1
    }

    tier_counts = Counter()
    for subj, obj, src in pairs:
        if subj == obj:
            continue
        ra = clusters.find(subj)
        ons = curie_ns(obj)
        if obj in ambiguous_targets or (ra, ons) in ambiguous_subj_ns:
            related_list.append((subj, obj, "ambiguous", src))
            tier_counts["ambiguous"] += 1
            continue
        merged, reason = clusters.merge(subj, obj)
        if merged:
            tier_counts["merged"] += 1
            sssom_edges.append((subj, obj, "skos:exactMatch", src))
        elif reason == "already_same":
            tier_counts["already_same"] += 1
            sssom_edges.append((subj, obj, "skos:exactMatch", src))
        else:
            related_list.append((subj, obj, "conflict", src))
            tier_counts[reason] += 1

    stats[tier_name] = dict(sorted(tier_counts.items()))


def build_sided_clusters(clusters, fma_keys):
    """
    Build first-class `.l`/`.r` exact clusters for FMA left/right subclasses whose `isA` parent
    belongs to an unsided exact cluster and whose stripped label matches that parent's label.

    A sided FMA child whose own cluster holds only Wikidata items besides itself (e.g. from
    Wikidata's FMA ID property) is still eligible: those items move into the sided cluster, and the
    child's old cluster root is returned in `absorbed_roots` so the caller drops it.
    """
    if not fma_keys:
        return [], {}, set(), {"candidates": 0, "clusters_added": 0, "skipped_already_clustered": 0, "skipped_ambiguous": 0}

    def only_wikidata_besides_one_fma(mems):
        fmas = [m for m in mems if m.startswith("FMA:")]
        return len(fmas) == 1 and all(curie_ns(m) == "wikidata" for m in mems if m not in fmas)

    # FMA IDs already in a multi-member exact cluster with something other than Wikidata items
    clustered_fids = {
        m
        for mems in clusters.members.values()
        if len(mems) > 1 and not only_wikidata_besides_one_fma(mems)
        for m in mems
        if m.startswith("FMA:")
    }

    candidates = defaultdict(list)  # (parent_fma_id, "l"|"r") -> [(child_fma_id, child_en)]
    skipped_already = 0
    for fid, rec in fma_keys.items():
        en = rec.get("en", "")
        tokens = SIDE_WORD_RE.findall(en)
        if len(tokens) != 1:
            continue
        side_word = tokens[0].lower()
        side_code = "l" if side_word == "left" else "r"
        stripped = STRIP_SIDE_RE.sub("", en, count=1).strip().lower()
        for pid in rec.get("isA", []):
            p_rec = fma_keys.get(pid)
            if not p_rec:
                continue
            if p_rec.get("en", "").strip().lower() != stripped:
                continue
            p_root = clusters.find(pid)
            if len(clusters.members[p_root]) < 2:
                continue
            if fid in clustered_fids:
                skipped_already += 1
                break
            candidates[(pid, side_code)].append((fid, en))
            break

    sided_clusters = []
    sided_base = {}
    absorbed_roots = set()
    skipped_ambiguous = 0
    for (pid, side_code), items in sorted(candidates.items()):
        if len(items) != 1:
            skipped_ambiguous += len(items)
            continue
        child_fid, _ = items[0]
        p_root = clusters.find(pid)
        c_root = clusters.find(child_fid)
        cluster_ids = [child_fid] + [m for m in clusters.members[c_root] if m != child_fid]
        if len(clusters.members[c_root]) > 1:
            absorbed_roots.add(c_root)
        for member in clusters.members[p_root]:
            if curie_ns(member) in SIDED_SUFFIX_NS:
                cluster_ids.append(f"{member}.{side_code}")
        if len(cluster_ids) >= 2:
            sided_clusters.append(sort_cluster(cluster_ids))
            sided_base[child_fid] = [pid, side_code]

    stats = {
        "candidates": len(candidates),
        "clusters_added": len(sided_clusters),
        "skipped_already_clustered": skipped_already,
        "skipped_ambiguous": skipped_ambiguous,
        "absorbed_wikidata_clusters": len(absorbed_roots),
    }
    return sided_clusters, sided_base, absorbed_roots, stats


def sort_cluster(ids):
    """Order IDs inside a cluster deterministically by namespace priority then ID string."""
    ns_order = {"TNA": 0, "TA2": 1, "FMA": 2, "UBERON": 3, "wikidata": 4, "TA98": 5, "RADLEX": 6}
    return sorted(set(ids), key=lambda x: (ns_order.get(curie_ns(x), 99), x))


def build_related_index(related_list):
    """Deduplicate non-exact/ambiguous/conflict links symmetrically into `{ id: [[other, grade, src], ...] }`."""
    by_id = defaultdict(dict)  # id -> { (other, grade): src }
    for a, b, grade, src in related_list:
        if a == b:
            continue
        by_id[a].setdefault((b, grade), src)
        by_id[b].setdefault((a, grade), src)
    out = {}
    for k in sorted(by_id):
        entries = [[other, grade, src] for (other, grade), src in sorted(by_id[k].items())]
        out[k] = entries
    return out


def main():
    """Compile all available bundle passports into the Core crosswalk JSON, SSSOM TSV, and report."""
    fipat_cw, tna_fma, tna_ta98, fipat_non_exact, fipat_sources = collect_fipat_passports()
    wd_id_tier, wd_label_tier, wd_non_exact, wd_sources = collect_wikidata_passports()
    fma_passports, fma_non_exact, fma_keys, fma_sources = collect_fma_passports()

    known_sssom = {
        os.path.abspath(os.path.join(BUNDLES_DIR, "wikidata", "maps", "structures.sssom.tsv")),
        os.path.abspath(os.path.join(BUNDLES_DIR, "fma", "maps", "passports.sssom.tsv")),
    }
    extra_exact, extra_non_exact, extra_sources = collect_extra_bundle_sssom(known_sssom)

    clusters = ClusterSet()
    related_list = list(fipat_non_exact) + list(wd_non_exact) + list(fma_non_exact) + list(extra_non_exact)
    tier_stats = {}
    sssom_edges = []

    # Merge exact pairs strictest-first
    apply_tier(clusters, fipat_cw, "1_fipat_ta2_tna", related_list, tier_stats, sssom_edges)
    apply_tier(clusters, tna_fma, "2_fipat_tna_fma", related_list, tier_stats, sssom_edges)
    apply_tier(clusters, wd_id_tier, "3a_wikidata_id_matches", related_list, tier_stats, sssom_edges)
    apply_tier(clusters, wd_label_tier, "3b_wikidata_label_matches", related_list, tier_stats, sssom_edges)
    apply_tier(clusters, tna_ta98, "4a_fipat_tna_ta98", related_list, tier_stats, sssom_edges)
    apply_tier(clusters, fma_passports, "4b_fma_passports", related_list, tier_stats, sssom_edges)
    if extra_exact:
        apply_tier(clusters, extra_exact, "5_extra_bundles", related_list, tier_stats, sssom_edges)

    sided_clusters, sided_base, absorbed_roots, sided_stats = build_sided_clusters(clusters, fma_keys)
    unsided_clusters = [
        sort_cluster(mems)
        for root, mems in clusters.members.items()
        if len(mems) >= 2 and root not in absorbed_roots
    ]
    unsided_clusters.sort(key=lambda c: c[0])
    all_clusters = unsided_clusters + sided_clusters
    related_index = build_related_index(related_list)

    all_sources = fipat_sources + wd_sources + fma_sources + extra_sources

    os.makedirs(OUT_DIR, exist_ok=True)
    os.makedirs(REPORTS_DIR, exist_ok=True)

    payload = {
        "about": (
            "Core exact-equivalence identity crosswalk across anatomical vocabularies and ontologies "
            "(ADR 0020). Generated by pipeline/crosswalk.py; do not edit by hand."
        ),
        "licence": "CC0-1.0",
        "generated": date.today().isoformat(),
        "sources": all_sources,
        "clusters": all_clusters,
        "sidedBase": dict(sorted(sided_base.items())),
        "related": related_index,
    }
    with open(OUT_JSON_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    # Write master SSSOM table (CC0-1.0)
    sssom_fields = (
        "subject_id",
        "predicate_id",
        "object_id",
        "mapping_justification",
        "match_method",
    )
    sssom_header = [
        "mapping_set_id: 3dns/core/crosswalk",
        "license: https://creativecommons.org/publicdomain/zero/1.0/",
        f"mapping_date: {date.today().isoformat()}",
        "mapping_tool: pipeline/crosswalk.py",
        "curie_map:",
    ] + [f"  {p}: {u}" for p, u in CURIE_MAP.items()]

    with open(OUT_SSSOM_PATH, "w", encoding="utf-8", newline="\n") as f:
        for line in sssom_header:
            f.write(f"# {line}\n")
        writer = csv.writer(f, delimiter="\t", lineterminator="\n")
        writer.writerow(sssom_fields)
        for s, o, pred, src in sssom_edges:
            writer.writerow((s, pred, o, "semapv:MappingChaining", src))
        for fma_child, (fma_parent, side_code) in sorted(sided_base.items()):
            writer.writerow((
                fma_child,
                "skos:exactMatch",
                f"{fma_parent}.{side_code}",
                "semapv:LexicalMatching",
                "fma:isA_sided_label",
            ))
        for s, o, grade, src in sorted(set(related_list)):
            pred = {
                "close": "skos:closeMatch",
                "broader": "skos:broadMatch",
                "narrower": "skos:narrowMatch",
            }.get(grade, "skos:relatedMatch")
            writer.writerow((s, pred, o, "semapv:MappingChaining", f"{src}:{grade}"))

    # Verify invariant: zero strict-namespace collisions inside any cluster
    collisions = 0
    ns_counts = Counter()
    for cl in all_clusters:
        seen_ns = set()
        for cid in cl:
            ns = curie_ns(cid)
            ns_counts[ns] += 1
            if ns in STRICT_NS_SET:
                if ns in seen_ns:
                    collisions += 1
                seen_ns.add(ns)

    report = {
        "generated": date.today().isoformat(),
        "sources_used": all_sources,
        "clusters_total": len(all_clusters),
        "unsided_clusters": len(unsided_clusters),
        "sided_clusters": len(sided_clusters),
        "sided_stats": sided_stats,
        "ids_indexed_by_namespace": dict(ns_counts.most_common()),
        "strict_namespace_collisions": collisions,
        "related_entries_keys": len(related_index),
        "related_pairs_by_grade": dict(Counter(g for _, _, g, _ in set(related_list)).most_common()),
        "tier_stats": tier_stats,
        "output_bytes": {
            "crosswalk.json": os.path.getsize(OUT_JSON_PATH),
            "crosswalk.sssom.tsv": os.path.getsize(OUT_SSSOM_PATH),
        },
    }
    with open(OUT_REPORT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print("Core crosswalk build complete:")
    print(f"  Clusters: {report['clusters_total']} (unsided={report['unsided_clusters']}, sided={report['sided_clusters']})")
    print(f"  Strict NS collisions: {collisions}")
    print(f"  IDs indexed: {report['ids_indexed_by_namespace']}")
    print(f"  Related keys: {report['related_entries_keys']} {report['related_pairs_by_grade']}")
    print(f"  Output bytes: {report['output_bytes']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
