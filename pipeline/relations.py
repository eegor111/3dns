"""
Compile Core's shared verb list (`relations`) from every bundle's statements and the Relation Ontology.

Why:
    Statements (ADR 0018) say `subject · verb · object`. Verbs are keys too (ADR 0016 point 2): the
    same verb ID from two datasets means the same verb, so FMA's "nerve supply of" and UBERON's
    "innervates" (both RO:0002134) can sit under one heading. Verbs only one source uses keep that
    source's prefix and get a passport to the nearest shared verb, like nouns in the crosswalk
    (ADR 0020). The app needs plain two-way wording ("supplies nerves to" / "gets nerves from") so a
    card can read a statement from either end without storing it twice.

How:
    1. Download the pinned Relation Ontology release (`ro.obo`, CC0) into `.temp/source_cache/ro/`,
       check its SHA-256, and read official labels, definitions, inverses and symmetry.
    2. Collect every predicate used in `public/data/*/statements.tsv`, with counts per bundle and the
       source's own verb names.
    3. Join the hand-drafted plain wording, group and passports from `pipeline/inputs/relations.tsv`.
    4. Write `public/data/relations/relations.json` and a report listing verbs with no wording,
       wording rows no bundle uses, and passports pointing at unknown verbs.

Sources:
    - github.com/oborel/obo-relations, release v2026-09-04, ro.obo (CC0 1.0)
    - pipeline/inputs/relations.tsv (CC0 1.0; hand-drafted, unreviewed)
    - public/data/*/statements.tsv (verbs in use)

Outputs:
    - public/data/relations/relations.json
    - pipeline/reports/relations_report.json

Usage: python pipeline/relations.py
"""
import csv
import glob
import hashlib
import json
import os
import re
import sys
import urllib.request
from collections import Counter, defaultdict
from datetime import date

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
RO_VERSION = "v2026-09-04"
RO_URL = f"https://raw.githubusercontent.com/oborel/obo-relations/{RO_VERSION}/ro.obo"
RO_SHA = "f2145eaecd649b395f5a908906f429fd6ac6dca2bc6816045b5c8a80da9a6b10"
RO_PATH = os.path.join(ROOT_DIR, ".temp", "source_cache", "ro", RO_VERSION, "ro.obo")
INPUT_PATH = os.path.join(ROOT_DIR, "pipeline", "inputs", "relations.tsv")
STATEMENTS_GLOB = os.path.join(ROOT_DIR, "extensions", "datasets", "*", "data", "statements.tsv")
OUT_PATH = os.path.join(ROOT_DIR, "public", "data", "relations", "relations.json")
REPORT_PATH = os.path.join(ROOT_DIR, "pipeline", "reports", "relations_report.json")
MATCHES = {"exact", "close", "narrower", "broader"}


def sha256_file(path):
    """SHA-256 of a file on disk."""
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def fetch_ro():
    """Keep the cached ro.obo if its fingerprint matches, else download and check it."""
    if os.path.exists(RO_PATH) and sha256_file(RO_PATH) == RO_SHA:
        return
    os.makedirs(os.path.dirname(RO_PATH), exist_ok=True)
    request = urllib.request.Request(RO_URL, headers={"User-Agent": "3DNS-data-pipeline"})
    with urllib.request.urlopen(request, timeout=60) as resp, open(RO_PATH + ".part", "wb") as f:
        f.write(resp.read())
    if sha256_file(RO_PATH + ".part") != RO_SHA:
        raise SystemExit("Fingerprint mismatch for ro.obo: upstream changed or download broken.")
    os.replace(RO_PATH + ".part", RO_PATH)


def parse_ro():
    """Typedef stanzas of ro.obo -> {id: {label, def, inverse, symmetric}}."""
    with open(RO_PATH, encoding="utf-8") as f:
        text = f.read()
    out = {}
    for stanza in text.split("\n[")[1:]:
        if not stanza.startswith("Typedef]"):
            continue
        get = lambda key: (re.search(rf"^{key}: (.+)$", stanza, re.M) or [None, None])[1]
        rid = get("id")
        if not rid or re.search(r"^is_obsolete: true", stanza, re.M):
            continue
        definition = get("def")
        out[rid] = {
            "label": get("name"),
            "def": re.sub(r'^"(.*)" \[.*\]$', r"\1", definition).split("\\n")[0] if definition else None,
            "inverse": (get("inverse_of") or "").split(" ")[0] or None,
            "symmetric": bool(re.search(r"^is_symmetric: true", stanza, re.M)),
        }
    return out


def used_verbs():
    """Every predicate in any statements.tsv -> counts per bundle and the source's verb names."""
    counts = defaultdict(Counter)
    names = defaultdict(set)
    for path in sorted(glob.glob(STATEMENTS_GLOB)):
        bundle = os.path.basename(os.path.dirname(os.path.dirname(path)))
        with open(path, encoding="utf-8") as f:
            for row in csv.DictReader(f, delimiter="\t"):
                pred = row.get("predicate")
                if not pred:
                    continue
                counts[pred][bundle] += 1
                if row.get("source_predicate"):
                    names[pred].add(row["source_predicate"])
    return counts, names


def read_inputs():
    """pipeline/inputs/relations.tsv -> {id: row}."""
    rows = {}
    with open(INPUT_PATH, encoding="utf-8") as f:
        lines = [line for line in f if not line.startswith("#")]
    for row in csv.DictReader(lines, delimiter="\t"):
        rows[row["id"]] = {k: (v or "").strip() for k, v in row.items()}
    return rows


def main():
    """Fetch RO, join verbs in use with wording, write relations.json and a report."""
    fetch_ro()
    ro = parse_ro()
    counts, names = used_verbs()
    inputs = read_inputs()

    relations = {}
    for rid in sorted(counts):
        src = inputs.get(rid, {})
        official = ro.get(rid, {})
        entry = {
            "label": official.get("label") or sorted(names[rid])[0].replace("_", " "),
            "forward": src.get("forward") or None,
            "backward": src.get("backward") or None,
            "symmetric": src.get("symmetric") == "y" or official.get("symmetric", False),
            "group": src.get("group") or None,
            "used_by": dict(counts[rid].most_common()),
            "source_names": sorted(names[rid]),
        }
        if official.get("def"):
            entry["def"] = official["def"]
        if official.get("inverse"):
            entry["inverse"] = official["inverse"]
        if src.get("nearest"):
            entry["nearest"] = {"id": src["nearest"], "match": src.get("match") or "close"}
        if src.get("note"):
            entry["note"] = src["note"]
        relations[rid] = entry

    known = set(counts) | set(ro)
    report = {
        "generated": date.today().isoformat(),
        "ro_version": RO_VERSION,
        "verbs_in_use": len(counts),
        "statements_by_bundle": dict(sum((c for c in counts.values()), Counter()).most_common()),
        "missing_wording": sorted(r for r in counts if not inputs.get(r, {}).get("forward")),
        "wording_unused": sorted(r for r in inputs if r not in counts),
        "unknown_nearest": sorted(r for r, v in inputs.items() if v.get("nearest") and v["nearest"] not in known),
        "bad_match": sorted(r for r, v in inputs.items() if v.get("nearest") and v.get("match") not in MATCHES),
        "ro_ids_not_in_ro": sorted(r for r in counts if r.startswith(("RO:", "BFO:")) and r not in ro),
        "shared_across_bundles": sorted(r for r in counts if len(counts[r]) > 1),
        "with_passport": sum(1 for v in relations.values() if "nearest" in v),
        "by_group": dict(Counter(v["group"] or "(none)" for v in relations.values()).most_common()),
    }

    payload = {
        "about": (
            "Core shared verb list (ADR 0016, 0018): every verb some bundle's statements use, with the "
            "Relation Ontology label, plain two-way wording, a group heading, and a passport to the "
            "nearest shared verb for source-only verbs. Wording is hand-drafted and unreviewed."
        ),
        "licence": "CC0-1.0 (Relation Ontology CC0; wording CC0)",
        "sources": {"relation_ontology": f"https://github.com/oborel/obo-relations/releases/tag/{RO_VERSION}",
                    "wording": "pipeline/inputs/relations.tsv"},
        "generated": report["generated"],
        "relations": relations,
    }
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
    os.makedirs(os.path.dirname(REPORT_PATH), exist_ok=True)
    with open(REPORT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    print(json.dumps({k: report[k] for k in (
        "verbs_in_use", "missing_wording", "wording_unused", "unknown_nearest", "bad_match",
        "ro_ids_not_in_ro", "with_passport")}, indent=2))
    print(f"shared across bundles: {len(report['shared_across_bundles'])}; "
          f"relations.json {os.path.getsize(OUT_PATH)} bytes")
    return 1 if report["missing_wording"] or report["unknown_nearest"] or report["bad_match"] else 0


if __name__ == "__main__":
    sys.exit(main())
