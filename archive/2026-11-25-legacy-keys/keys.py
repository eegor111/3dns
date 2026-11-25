"""
Key lists: the one stored thing in the pipeline. Belongs to no bundle.

Why:
    Every source (mesh model, wiki, book, model) points at the same keys, so any two sources
    can be cross-referenced through them. Keys are opaque ("S000123") because names change;
    a key never does. Notes, flags, lessons and links store keys, so keys are minted once
    and never re-minted or deleted.

Rules:
    - One TSV per kind in data/keys/ (structures.tsv: prefix "S").
    - Append-only. New names get the next number. Existing rows are never renumbered.
    - Identity (for now): same name = same key. Bundles clean their names before proposing
      (typos, renames), so this module only compares names.
    - `sources` lists which bundles propose a key. A key no bundle proposes becomes
      status "retired" (never deleted); proposed again, it becomes "active" again.
    - `replaced_by` is for merges (duplicates found later); filled by hand, with a reason.
    - The TSV is for people; public/data/keys/<kind>.json is the same list for the app.

Caveats:
    - Untested idea (session dump 2026-11-16). Expect the rules to change once a second
      source proposes keys.

Usage: imported by bundle scripts (e.g. bundles/zanatomy/scripts/map_nodes.py).
"""
import csv
import json
import os
from datetime import date

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
KEYS_DIR = os.path.join(ROOT_DIR, "data", "keys")
APP_DIR = os.path.join(ROOT_DIR, "public", "data", "keys")  # what the app reads
FIELDS = ("key", "name", "status", "replaced_by", "sources", "added")
KINDS = {"structures": "S"}
DIGITS = 6


def path_for(kind):
    return os.path.join(KEYS_DIR, f"{kind}.tsv")


def read_tsv(path):
    if not os.path.exists(path):
        return []
    with open(path, encoding="utf-8", newline="") as f:
        return [row for row in csv.DictReader((l for l in f if not l.startswith("#")), delimiter="\t")]


def write_tsv(path, fields, rows, header_lines=()):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        for line in header_lines:
            f.write(f"# {line}\n")
        w = csv.DictWriter(f, fieldnames=fields, delimiter="\t", lineterminator="\n", extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)


def write_app_json(kind, rows):
    """{key: {name, status[, replaced_by]}} for the app. Retired keys stay, so old notes resolve."""
    out = {}
    for r in rows:
        entry = {"name": r["name"], "status": r["status"]}
        if r["replaced_by"]:
            entry["replaced_by"] = r["replaced_by"]
        out[r["key"]] = entry
    os.makedirs(APP_DIR, exist_ok=True)
    with open(os.path.join(APP_DIR, f"{kind}.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump({"about": f"{kind} key list (generated from data/keys/{kind}.tsv by pipeline/keys.py).",
                   "licence": "CC0-1.0", "keys": out}, f, indent=2, ensure_ascii=False)


def load(kind):
    return read_tsv(path_for(kind))


def sync(kind, source, names):
    """Record that `source` proposes exactly these names. Returns {name: key}.

    Mints keys for new names (sorted, so a rerun with the same inputs gives the same list),
    marks keys no source proposes any more as retired. Never renumbers or deletes.
    """
    prefix = KINDS[kind]
    rows = load(kind)
    by_name = {r["name"]: r for r in rows}
    proposed = set(names)
    today = date.today().isoformat()

    for r in rows:
        srcs = set(filter(None, r["sources"].split(",")))
        srcs.discard(source)
        if r["name"] in proposed:
            srcs.add(source)
        r["sources"] = ",".join(sorted(srcs))

    next_n = max((int(r["key"][len(prefix):]) for r in rows), default=0) + 1
    for name in sorted(proposed - set(by_name)):
        row = {"key": f"{prefix}{next_n:0{DIGITS}d}", "name": name, "status": "active",
               "replaced_by": "", "sources": source, "added": today}
        rows.append(row)
        by_name[name] = row
        next_n += 1

    for r in rows:
        if not r["replaced_by"]:
            r["status"] = "active" if r["sources"] else "retired"

    write_tsv(path_for(kind), FIELDS, rows, header_lines=(
        f"{kind} key list. Append-only: keys are never renumbered or deleted. See pipeline/keys.py.",
        "Licence: CC0-1.0 (names of anatomical structures; keys are original).",
    ))
    write_app_json(kind, rows)
    return {name: by_name[name]["key"] for name in proposed}
