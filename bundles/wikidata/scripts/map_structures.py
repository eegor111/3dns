"""
Structure keys → Wikidata, plus the anatomy IDs Wikidata holds (FMA, UBERON, TA98, TA2).
Writes an SSSOM-style mapping table: one row per link, with how it was found.

Why:
    Wikidata is the identity bridge: most anatomy vocabularies reach 3DNS through it.
    The key list stays free of outside IDs; this bundle owns its links, so removing it
    removes them, and licences never mix (Wikidata is CC0).

How a match is found (rules reused from .zanatomy_import/match_sources.py, safest first):
    1. A Wikidata label or alias equals the structure name (or the name without a short code
       like "(BIII)"), and the item carries an anatomy ID (FMA / UBERON / TA98 / TA2).
       That filter keeps "Olive" from matching the fruit.
    2. Otherwise a Wikipedia page titled exactly like the name, not a redirect, whose
       Wikidata item is anatomical. (Redirect-only links belong to the Wikipedia bundle.)
    Predicates: label / alias / wikipedia-title -> skos:exactMatch; name without its short
    code -> skos:closeMatch. Every row is review "unreviewed". Toss-ups are kept in `comment`.
    Anatomy IDs come from the matched item, justification "via wikidata:Q…".

Sources:
    - data/keys/structures.tsv (active keys)
    - Wikidata SPARQL + English Wikipedia API (CC0 / CC BY-SA), through
      .zanatomy_import/modules/wiki_client.py; cached in .temp/source_cache, so reruns are
      offline unless names change.

Outputs:
    - bundles/wikidata/maps/structures.sssom.tsv
    - bundles/wikidata/reports/map_structures_report.json
    - public/data/wikidata/structures.json (for the app: key -> item, IDs, description, method)

Usage: python bundles/wikidata/scripts/map_structures.py
"""
import json
import os
import sys
from collections import Counter
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(HERE, "..", "..", ".."))
sys.path.insert(0, os.path.join(ROOT_DIR, ".zanatomy_import"))
sys.path.insert(0, ROOT_DIR)

from match_sources import (  # noqa: E402
    ID_PROPS, name_variants, wikidata_by_label, wikidata_by_qid, resolve_titles, pick,
)
from pipeline import keys  # noqa: E402

STEP = {
    "name": "wikidata-map-structures",
    "sources": {"keys": keys.path_for("structures"), "wikidata": "https://query.wikidata.org/sparql"},
    "outputs": {
        "map": os.path.join(ROOT_DIR, "bundles", "wikidata", "maps", "structures.sssom.tsv"),
        "report": os.path.join(ROOT_DIR, "bundles", "wikidata", "reports", "map_structures_report.json"),
        "app": os.path.join(ROOT_DIR, "public", "data", "wikidata", "structures.json"),
    },
}
FIELDS = ("subject_id", "subject_label", "predicate_id", "object_id", "object_label",
          "mapping_justification", "match_method", "review", "comment")
ID_PREFIX = {"fma": "FMA", "uberon": "UBERON", "ta98": "TA98", "ta2": "TA2"}
CURIE_MAP = {
    "3dns": "https://github.com/eegor111/3dns/data/keys/structures.tsv#",
    "wikidata": "http://www.wikidata.org/entity/",
    "FMA": "http://purl.org/sig/ont/fma/fma",
    "UBERON": "http://purl.obolibrary.org/obo/UBERON_",
    "TA98": "https://ifaa.unifr.ch/Public/EntryPage/TA98%20Tree/Entity%20TA98%20EN/",
    "TA2": "https://ta2viewer.openanatomy.org/?id=",
    "skos": "http://www.w3.org/2004/02/skos/core#",
    "semapv": "https://w3id.org/semapv/vocab/",
}


def main():
    active = [r for r in keys.load("structures") if r["status"] == "active"]
    name_of = {r["key"]: r["name"] for r in active}

    # 1. Wikidata labels / aliases
    strings = {v for n in name_of.values() for v, _ in name_variants(n)}
    items = wikidata_by_label(strings)
    results = {}
    for k, name in name_of.items():
        qid, method, tied = pick(name, items)
        if qid:
            results[k] = {"qid": qid, "method": method, "tied": tied, "label": name}

    # 2. Exact Wikipedia titles for the rest (not redirects)
    unmatched = [k for k in name_of if k not in results]
    resolved = resolve_titles([name_of[k] for k in unmatched])
    title_qids = {r["qid"] for r in resolved.values() if r["qid"] and not r["disambiguation"]}
    items.update(wikidata_by_qid(title_qids - set(items)))
    for k in unmatched:
        r = resolved.get(name_of[k])
        if r and not r["missing"] and not r["disambiguation"] and not r["redirected"] and r["qid"] in items:
            results[k] = {"qid": r["qid"], "method": "wikipedia-title", "tied": [], "label": r["final"]}

    # 3. Rows
    rows = []
    for k in sorted(results):
        res = results[k]
        item = items[res["qid"]]
        predicate = "skos:closeMatch" if res["method"].endswith("-short") else "skos:exactMatch"
        rows.append({
            "subject_id": f"3dns:{k}", "subject_label": name_of[k],
            "predicate_id": predicate,
            "object_id": f"wikidata:{res['qid']}", "object_label": res["label"],
            "mapping_justification": "semapv:LexicalMatching", "match_method": res["method"],
            "review": "unreviewed",
            "comment": ("toss-up with " + " ".join("wikidata:" + q for q in res["tied"])) if res["tied"] else "",
        })
        for idk, value in sorted(item["ids"].items()):
            rows.append({
                "subject_id": f"3dns:{k}", "subject_label": name_of[k],
                "predicate_id": predicate,  # a chained link is never stronger than the Wikidata one
                "object_id": f"{ID_PREFIX[idk]}:{value}", "object_label": "",
                "mapping_justification": "semapv:MappingChaining", "match_method": f"via wikidata:{res['qid']}",
                "review": "unreviewed", "comment": "",
            })

    header = ["mapping_set_id: 3dns/bundles/wikidata/structures",
              "license: https://creativecommons.org/publicdomain/zero/1.0/",
              f"mapping_date: {date.today().isoformat()}",
              "mapping_tool: bundles/wikidata/scripts/map_structures.py",
              "note: the 3dns, TA98 and TA2 prefix URLs are placeholders, not checked.",
              "curie_map:"] + [f"  {p}: {u}" for p, u in CURIE_MAP.items()]
    keys.write_tsv(STEP["outputs"]["map"], FIELDS, rows, header_lines=header)

    app = {}
    for k in sorted(results):
        res, item = results[k], items[results[k]["qid"]]
        entry = {"wikidata": res["qid"], "match": res["method"], "review": "unreviewed"}
        if item["ids"]:
            entry["ids"] = dict(sorted(item["ids"].items()))
        if item["desc"]:
            entry["description"] = item["desc"]
        app[k] = entry
    os.makedirs(os.path.dirname(STEP["outputs"]["app"]), exist_ok=True)
    with open(STEP["outputs"]["app"], "w", encoding="utf-8", newline="\n") as f:
        json.dump({"about": "Structure key -> Wikidata item, anatomy IDs it holds, short description. "
                            "Generated by bundles/wikidata/scripts/map_structures.py.",
                   "source": "Wikidata (https://www.wikidata.org)", "licence": "CC0-1.0",
                   "structures": app}, f, indent=2, ensure_ascii=False)

    report = {
        "keys": len(name_of),
        "matched": len(results),
        "methods": dict(Counter(r["method"] for r in results.values())),
        "ids": dict(Counter(idk for r in results.values() for idk in items[r["qid"]]["ids"])),
        "toss_ups": sum(1 for r in results.values() if r["tied"]),
        "unmatched": sorted(name_of[k] for k in name_of if k not in results),
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["report"]), exist_ok=True)
    with open(STEP["outputs"]["report"], "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(json.dumps({k: v for k, v in report.items() if k != "unmatched"}, indent=2))
    print(f"unmatched: {len(report['unmatched'])}")


if __name__ == "__main__":
    main()
