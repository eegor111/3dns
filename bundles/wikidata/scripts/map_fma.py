"""
FMA IDs -> Wikidata items, read from Wikidata's own FMA ID property (P1402). Writes an SSSOM table
the Core crosswalk picks up on its own (any `bundles/*/maps/*.sssom.tsv`).

Why:
    map_structures.py only starts from FIPAT keys (TNA / TA2), so FMA structures that FIPAT does not
    list never got a Wikidata item, and through it no Wikipedia article. Wikidata itself records which
    FMA ID each item stands for, so this is a plain lookup, not a guess.

How:
    1. Load all FMA IDs we ship (public/data/fma/keys.json).
    2. SPARQL (10 queries, split by last digit of the FMA ID): every Wikidata item with an FMA ID (P1402), plus its English Wikipedia title
       (used as the label; a label lookup over ~79k items times out) (cached in .temp/source_cache).
    3. Keep rows whose FMA ID is ours; write one exactMatch row per (FMA ID, item) pair. An FMA ID
       with several items (or an item with several FMA IDs) is written as-is: the crosswalk's
       guardrails refuse ambiguous merges and record them under `related`.

Requires: fma-build (public/data/fma/keys.json).

Sources:
    - public/data/fma/keys.json (FMA v5.1.0)
    - Wikidata SPARQL (CC0) via pipeline/lib/wiki_client.py

Outputs:
    - bundles/wikidata/maps/fma.sssom.tsv
    - bundles/wikidata/reports/map_fma_report.json

Usage: python bundles/wikidata/scripts/map_fma.py
"""
import csv
import json
import os
import sys
import urllib.parse
from collections import Counter
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from pipeline.lib.wiki_client import sparql  # noqa: E402

STEP = {
    "name": "wikidata-map-fma",
    "requires": ["fma-build"],
    "sources": {
        "fma_keys": os.path.join(ROOT_DIR, "extensions", "datasets", "fma", "data", "keys.json"),
        "wikidata": "https://query.wikidata.org/sparql",
    },
    "outputs": {
        "map": os.path.join(BUNDLE_DIR, "maps", "fma.sssom.tsv"),
        "report": os.path.join(BUNDLE_DIR, "reports", "map_fma_report.json"),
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
CURIE_MAP = {
    "FMA": "http://purl.org/sig/ont/fma/fma",
    "wikidata": "http://www.wikidata.org/entity/",
    "skos": "http://www.w3.org/2004/02/skos/core#",
    "semapv": "https://w3id.org/semapv/vocab/",
}
QUERY = """
SELECT ?item ?fma ?art WHERE {
  ?item wdt:P1402 ?fma .
  FILTER(STRENDS(?fma, "{digit}"))
  OPTIONAL { ?art schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }
}
"""


def load_fma_names():
    """Return {FMA:<id>: english name} for every FMA ID we ship."""
    with open(STEP["sources"]["fma_keys"], encoding="utf-8") as f:
        keys = json.load(f).get("keys", {})
    return {k: (v.get("en") or "") for k, v in keys.items()}


def main():
    """Write FMA -> Wikidata exactMatch rows from Wikidata's P1402 statements."""
    fma_names = load_fma_names()
    print(f"Loaded {len(fma_names)} FMA IDs.", flush=True)

    pairs = {}
    # Split by the FMA ID's last digit: the single ~12 MB response gets cut off in transit.
    bindings = [b for digit in "0123456789" for b in sparql(QUERY.replace("{digit}", digit))]
    for b in bindings:
        fma = "FMA:" + b["fma"]["value"].strip()
        if fma not in fma_names:
            continue
        qid = b["item"]["value"].rsplit("/", 1)[1]
        art = b.get("art", {}).get("value", "")
        title = urllib.parse.unquote(art.rsplit("/", 1)[1]).replace("_", " ") if art else ""
        label = title
        pairs.setdefault((fma, qid), {"label": label, "title": title})

    per_fma = Counter(f for f, _ in pairs)
    per_qid = Counter(q for _, q in pairs)
    rows = []
    for (fma, qid), info in sorted(pairs.items()):
        notes = []
        if per_fma[fma] > 1:
            notes.append(f"FMA ID on {per_fma[fma]} items")
        if per_qid[qid] > 1:
            notes.append(f"item has {per_qid[qid]} FMA IDs")
        if info["title"]:
            notes.append(f"enwiki: {info['title']}")
        rows.append({
            "subject_id": fma,
            "subject_label": fma_names[fma],
            "predicate_id": "skos:exactMatch",
            "object_id": f"wikidata:{qid}",
            "object_label": info["label"],
            "mapping_justification": "semapv:MappingChaining",
            "match_method": "id-fma-p1402",
            "review": "unreviewed",
            "comment": "; ".join(notes),
        })

    header = [
        "mapping_set_id: 3dns/bundles/wikidata/fma",
        "license: https://creativecommons.org/publicdomain/zero/1.0/",
        f"mapping_date: {date.today().isoformat()}",
        "mapping_tool: bundles/wikidata/scripts/map_fma.py",
        "subject_vocabulary: FMA v5.1.0 (FMA:<id>), matched by Wikidata property P1402",
        "curie_map:",
    ] + [f"  {p}: {u}" for p, u in CURIE_MAP.items()]
    os.makedirs(os.path.dirname(STEP["outputs"]["map"]), exist_ok=True)
    with open(STEP["outputs"]["map"], "w", encoding="utf-8", newline="") as f:
        for line in header:
            f.write(f"# {line}\n")
        writer = csv.DictWriter(f, fieldnames=FIELDS, delimiter="\t", lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)

    report = {
        "fma_ids": len(fma_names),
        "rows": len(rows),
        "fma_matched": len(per_fma),
        "items": len(per_qid),
        "items_with_enwiki": len({q for (_, q), i in pairs.items() if i["title"]}),
        "fma_on_several_items": sum(1 for n in per_fma.values() if n > 1),
        "items_with_several_fma": sum(1 for n in per_qid.values() if n > 1),
        "output_bytes": {"fma.sssom.tsv": os.path.getsize(STEP["outputs"]["map"])},
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["report"]), exist_ok=True)
    with open(STEP["outputs"]["report"], "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2)
    print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    main()
