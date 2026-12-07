"""
Canonical FIPAT structure keys (TNA:<uid> / TA2:<id>) -> Wikidata items and cross-referenced
anatomy IDs (FMA, UBERON, TA98, TA2). Writes an SSSOM mapping table and app JSON.

Why:
    Wikidata is the open identity bridge connecting FIPAT's canonical structures to FMA, UBERON,
    TA98, English Wikipedia articles, and short CC0 descriptions. Keeping this bundle anchored
    directly to FIPAT (and never Z-Anatomy) means every structure in the TNA and TA2 trees can
    carry Wikidata links whether or not a 3D mesh exists yet.

How:
    1. Load all canonical FIPAT structures (kind="structure") from
       public/data/fipat/{ta2_tree.json, tna_tree.json, aliases.json}, collecting each canonical
       key's official English/Latin names, synonyms, TA2 IDs (including crosswalked TA2 IDs on
       TNA keys), and IFAA-supplied FMA / TA98 IDs.
    2. Match safest-first (all network responses cached in .temp/source_cache):
       a) Direct TA2 ID match on Wikidata (property P7173).
       b) Direct FMA ID match on Wikidata (property P1402) for remaining TNA structures.
       c) Exact Wikidata English label or alias on items carrying an anatomy ID (P1402/P1554/P1323/P7173),
          preventing non-anatomical collisions like "Olive" -> fruit.
       d) Exact non-redirect English Wikipedia page title whose Wikidata item carries an anatomy ID.
    3. Write SSSOM rows (bundles/wikidata/maps/structures.sssom.tsv), counts and gaps
       (bundles/wikidata/reports/map_structures_report.json), and app data
       (public/data/wikidata/structures.json).

Requires: fipat (public/data/fipat/{ta2_tree.json, tna_tree.json, aliases.json}).

Sources:
    - public/data/fipat/{ta2_tree.json, tna_tree.json, aliases.json} (FIPAT/IFAA, CC BY-ND 4.0)
    - Wikidata SPARQL & English Wikipedia API (CC0 / CC BY-SA 4.0) via pipeline/lib/wiki_client.py,
      cached in .temp/source_cache.

Outputs:
    - bundles/wikidata/maps/structures.sssom.tsv
    - bundles/wikidata/reports/map_structures_report.json
    - public/data/wikidata/structures.json

Usage: python bundles/wikidata/scripts/map_structures.py
"""
import csv
import json
import os
import sys
from collections import Counter, defaultdict
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from pipeline.lib.wiki_client import sparql, chunks  # noqa: E402
from pipeline.lib.wiki_match import (  # noqa: E402
    ID_PROPS,
    ITEM_FIELDS,
    collect_items,
    name_variants,
    pick,
    resolve_titles,
    wikidata_by_label,
    wikidata_by_qid,
)

FIPAT_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "fipat", "data")

STEP = {
    "name": "wikidata-map-structures",
    "requires": ["fipat-build"],
    "sources": {
        "tna_tree": os.path.join(FIPAT_DIR, "tna_tree.json"),
        "ta2_tree": os.path.join(FIPAT_DIR, "ta2_tree.json"),
        "aliases": os.path.join(FIPAT_DIR, "aliases.json"),
        "wikidata": "https://query.wikidata.org/sparql",
    },
    "outputs": {
        "map": os.path.join(BUNDLE_DIR, "maps", "structures.sssom.tsv"),
        "report": os.path.join(BUNDLE_DIR, "reports", "map_structures_report.json"),
        "app": os.path.join(ROOT_DIR, "extensions", "datasets", "wikidata", "data", "structures.json"),
    },
}

FIELDS = (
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
ID_PREFIX = {"fma": "FMA", "uberon": "UBERON", "ta98": "TA98", "ta2": "TA2"}
CURIE_MAP = {
    "TNA": "https://ifaa.unifr.ch/Public/EntryPage/TAH/",
    "TA2": "https://ta2viewer.openanatomy.org/?id=",
    "wikidata": "http://www.wikidata.org/entity/",
    "FMA": "http://purl.org/sig/ont/fma/fma",
    "UBERON": "http://purl.obolibrary.org/obo/UBERON_",
    "TA98": "https://ifaa.unifr.ch/Public/EntryPage/TA98%20Tree/Entity%20TA98%20EN/",
    "skos": "http://www.w3.org/2004/02/skos/core#",
    "semapv": "https://w3id.org/semapv/vocab/",
}


def write_tsv(path, fields, rows, header_lines=()):
    """Write a UTF-8 tab-separated file with `# ` metadata comment lines."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        for line in header_lines:
            f.write(f"# {line}\n")
        writer = csv.DictWriter(f, fieldnames=fields, delimiter="\t", lineterminator="\n", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def load_fipat_structures():
    """Load all canonical FIPAT structures (TNA + TA2, excluding terms/cells) with names and official IDs."""
    with open(STEP["sources"]["tna_tree"], encoding="utf-8") as f:
        tna_roots = json.load(f).get("roots", [])
    with open(STEP["sources"]["ta2_tree"], encoding="utf-8") as f:
        ta2_roots = json.load(f).get("roots", [])

    structures = {}

    def ensure_entry(ckey):
        return structures.setdefault(
            ckey,
            {
                "key": ckey,
                "name": "",
                "en_names": [],
                "ta2_ids": [],
                "fma_ids": [],
                "ta98_ids": [],
            },
        )

    def add_unique(lst, val):
        if val and val not in lst:
            lst.append(val)

    def walk_tna(nodes):
        for n in nodes:
            if n.get("kind") != "cell":
                ckey = n["key"]
                rec = ensure_entry(ckey)
                en = (n.get("en") or "").strip()
                if en and (not rec["name"] or (ckey.startswith("TNA:") and not n.get("crossRef"))):
                    rec["name"] = en
                add_unique(rec["en_names"], en)
                for syn in (n.get("synonyms") or {}).get("en") or []:
                    add_unique(rec["en_names"], syn.strip())
                if n.get("fma"):
                    add_unique(rec["fma_ids"], str(n["fma"]).strip())
                if n.get("ta98"):
                    add_unique(rec["ta98_ids"], str(n["ta98"]).strip())
            for child in n.get("children") or []:
                walk_tna([child])

    def walk_ta2(nodes):
        for n in nodes:
            if n.get("kind") != "term":
                ckey = n["key"]
                rec = ensure_entry(ckey)
                en = (n.get("en") or "").strip()
                if en and (not rec["name"] or ckey.startswith("TA2:")):
                    rec["name"] = en
                add_unique(rec["en_names"], en)
                if n.get("enGb"):
                    add_unique(rec["en_names"], n["enGb"].strip())
                for syn in (n.get("synonyms") or {}).get("en") or []:
                    add_unique(rec["en_names"], syn.strip())
                raw_id = n["id"]
                if raw_id.startswith("TA2:"):
                    add_unique(rec["ta2_ids"], raw_id.split(":", 1)[1])
            for child in n.get("children") or []:
                walk_ta2([child])

    walk_tna(tna_roots)
    walk_ta2(ta2_roots)
    return structures


def wikidata_by_property(prop_key, values, batch_size=350):
    """Query Wikidata SPARQL for items carrying any value of an anatomy property (e.g. ta2, fma)."""
    prop_pid = ID_PROPS[prop_key]
    items = {}
    val_to_qids = defaultdict(set)

    sorted_vals = sorted(set(values))
    for batch in chunks(sorted_vals, batch_size):
        vals_clause = " ".join(f'"{v}"' for v in batch)
        query = (
            f"SELECT ?item ?matchVal ?enwiki "
            + " ".join("?" + k for k in ID_PROPS)
            + " ?desc WHERE {\n"
            f"VALUES ?matchVal {{ {vals_clause} }}\n"
            f"?item wdt:{prop_pid} ?matchVal .\n"
            + ITEM_FIELDS
            + "}"
        )
        bindings = sparql(query)
        collect_items(bindings, items)
        for b in bindings:
            qid = b["item"]["value"].rsplit("/", 1)[1]
            mval = b["matchVal"]["value"]
            val_to_qids[mval].add(qid)
            items[qid]["ids"].setdefault(prop_key, mval)

    return items, val_to_qids


def pick_best_qid(qids, items):
    """Rank candidate Wikidata QIDs preferring English Wikipedia presence and richest anatomy IDs."""
    unique = [q for q in sorted(set(qids)) if q in items]
    if not unique:
        return None, []
    if len(unique) == 1:
        return unique[0], []
    scored = sorted(
        unique,
        key=lambda q: (0 if items[q]["enwiki"] else 1, -len(items[q]["ids"]), q),
    )
    return scored[0], scored[1:]


def match_by_ids(structures, items, prop_key, field_name, method_name, results):
    """Match still-unmatched FIPAT structures via an exact external anatomy property on Wikidata."""
    needed_vals = [
        val
        for k, rec in structures.items()
        if k not in results
        for val in rec[field_name]
    ]
    if not needed_vals:
        return 0

    prop_items, val_to_qids = wikidata_by_property(prop_key, needed_vals)
    items.update(prop_items)

    matched_now = 0
    for k, rec in structures.items():
        if k in results:
            continue
        cands = []
        for val in rec[field_name]:
            cands.extend(val_to_qids.get(val, ()))
        if not cands:
            continue
        qid, tied = pick_best_qid(cands, items)
        if qid:
            results[k] = {
                "qid": qid,
                "method": method_name,
                "tied": tied,
                "label": items[qid]["enwiki"] or rec["name"],
            }
            matched_now += 1
    return matched_now


def match_by_labels_and_titles(structures, items, results):
    """Match remaining FIPAT structures by Wikidata English label/alias, then exact Wikipedia title."""
    unmatched_keys = [k for k in structures if k not in results]
    if not unmatched_keys:
        return 0, 0

    # Pass 3: Wikidata label / alias matching (primary English name + official FIPAT synonyms)
    strings = {
        v
        for k in unmatched_keys
        for nm in structures[k]["en_names"]
        for v, _ in name_variants(nm)
    }
    label_items = wikidata_by_label(strings)
    items.update(label_items)

    label_matched = 0
    for k in unmatched_keys:
        rec = structures[k]
        for nm in rec["en_names"]:
            qid, method, tied = pick(nm, label_items)
            if qid:
                results[k] = {
                    "qid": qid,
                    "method": method,
                    "tied": tied,
                    "label": items[qid]["enwiki"] or nm,
                }
                label_matched += 1
                break

    # Pass 4: Exact non-redirect English Wikipedia page title for remaining structures
    still_unmatched = [k for k in structures if k not in results]
    titles = [structures[k]["name"] for k in still_unmatched if structures[k]["name"]]
    resolved = resolve_titles(titles)
    title_qids = {
        r["qid"]
        for r in resolved.values()
        if r["qid"] and not r["disambiguation"] and not r["missing"] and not r["redirected"]
    }
    if title_qids - set(items):
        items.update(wikidata_by_qid(title_qids - set(items)))

    wiki_matched = 0
    for k in still_unmatched:
        nm = structures[k]["name"]
        r = resolved.get(nm)
        if r and not r["missing"] and not r["disambiguation"] and not r["redirected"] and r["qid"] in items:
            results[k] = {
                "qid": r["qid"],
                "method": "wikipedia-title",
                "tied": [],
                "label": r["final"],
            }
            wiki_matched += 1

    return label_matched, wiki_matched


def write_outputs(structures, items, results):
    """Write SSSOM TSV map, app JSON, and build report for Wikidata mappings."""
    sssom_rows = []
    for k in sorted(results):
        res = results[k]
        item = items[res["qid"]]
        rec = structures[k]
        method = res["method"]
        predicate = "skos:closeMatch" if method.endswith("-short") else "skos:exactMatch"
        justification = (
            "semapv:MappingChaining" if method.startswith("id-") else "semapv:LexicalMatching"
        )
        sssom_rows.append({
            "subject_id": k,
            "subject_label": rec["name"],
            "predicate_id": predicate,
            "object_id": f"wikidata:{res['qid']}",
            "object_label": res["label"],
            "mapping_justification": justification,
            "match_method": method,
            "review": "unreviewed",
            "comment": ("toss-up with " + " ".join("wikidata:" + q for q in res["tied"])) if res["tied"] else "",
        })
        for idk, value in sorted(item["ids"].items()):
            sssom_rows.append({
                "subject_id": k,
                "subject_label": rec["name"],
                "predicate_id": predicate,
                "object_id": f"{ID_PREFIX[idk]}:{value}",
                "object_label": "",
                "mapping_justification": "semapv:MappingChaining",
                "match_method": f"via wikidata:{res['qid']}",
                "review": "unreviewed",
                "comment": "",
            })

    header = [
        "mapping_set_id: 3dns/bundles/wikidata/structures",
        "license: https://creativecommons.org/publicdomain/zero/1.0/",
        f"mapping_date: {date.today().isoformat()}",
        "mapping_tool: bundles/wikidata/scripts/map_structures.py",
        "subject_vocabulary: FIPAT canonical keys (TNA:<uid> + TA2:<id>)",
        "curie_map:",
    ] + [f"  {p}: {u}" for p, u in CURIE_MAP.items()]
    write_tsv(STEP["outputs"]["map"], FIELDS, sssom_rows, header_lines=header)

    app_structures = {}
    for k in sorted(results):
        res = results[k]
        item = items[res["qid"]]
        entry = {
            "name": structures[k]["name"],
            "wikidata": res["qid"],
            "match": res["method"],
            "review": "unreviewed",
        }
        if item["ids"]:
            entry["ids"] = dict(sorted(item["ids"].items()))
        if item["desc"]:
            entry["description"] = item["desc"]
        app_structures[k] = entry

    os.makedirs(os.path.dirname(STEP["outputs"]["app"]), exist_ok=True)
    with open(STEP["outputs"]["app"], "w", encoding="utf-8", newline="\n") as f:
        json.dump(
            {
                "about": (
                    "Canonical FIPAT structure key (TNA:<uid> / TA2:<id>) -> Wikidata item, "
                    "anatomy IDs, and short description. Generated by bundles/wikidata/scripts/map_structures.py."
                ),
                "source": "Wikidata (https://www.wikidata.org)",
                "licence": "CC0-1.0",
                "structures": app_structures,
            },
            f,
            ensure_ascii=False,
            separators=(",", ":"),
        )

    tna_total = sum(1 for k in structures if k.startswith("TNA:"))
    ta2_total = sum(1 for k in structures if k.startswith("TA2:"))
    tna_matched = sum(1 for k in results if k.startswith("TNA:"))
    ta2_matched = sum(1 for k in results if k.startswith("TA2:"))

    report = {
        "keys": len(structures),
        "matched": len(results),
        "unmatched_count": len(structures) - len(results),
        "by_namespace": {
            "TNA": {"total": tna_total, "matched": tna_matched},
            "TA2": {"total": ta2_total, "matched": ta2_matched},
        },
        "methods": dict(Counter(r["method"] for r in results.values()).most_common()),
        "ids": dict(Counter(idk for r in results.values() for idk in items[r["qid"]]["ids"])),
        "with_enwiki": sum(1 for r in results.values() if items[r["qid"]]["enwiki"]),
        "toss_ups": sum(1 for r in results.values() if r["tied"]),
        "output_bytes": {
            "structures.json": os.path.getsize(STEP["outputs"]["app"]),
            "structures.sssom.tsv": os.path.getsize(STEP["outputs"]["map"]),
        },
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["report"]), exist_ok=True)
    with open(STEP["outputs"]["report"], "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2)
    return report


def main():
    """Run deterministic FIPAT -> Wikidata mapping across all canonical TNA and TA2 structures."""
    structures = load_fipat_structures()
    print(f"Loaded {len(structures)} canonical FIPAT structures.", flush=True)

    items = {}
    results = {}

    n_ta2 = match_by_ids(structures, items, "ta2", "ta2_ids", "id-ta2", results)
    print(f"Pass 1 (TA2 P7173): +{n_ta2} matched (total {len(results)})", flush=True)

    n_fma = match_by_ids(structures, items, "fma", "fma_ids", "id-fma", results)
    print(f"Pass 2 (FMA P1402): +{n_fma} matched (total {len(results)})", flush=True)

    n_lbl, n_wiki = match_by_labels_and_titles(structures, items, results)
    print(f"Pass 3 (Wikidata label/alias): +{n_lbl} matched", flush=True)
    print(f"Pass 4 (Wikipedia exact title): +{n_wiki} matched", flush=True)

    report = write_outputs(structures, items, results)
    print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    main()
