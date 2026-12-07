"""
Pack saved Wikipedia extracts into one small file per article, with hoverable term mentions.

Why:
    The app used to load every lead and section at once (~5 MB). One file per article loads only
    what is opened, and keeps each text next to the positions of its structure/substance mentions.

How:
    1. Build the OpenStax Pass A dictionary (FIPAT names/synonyms + substances; no book index).
    2. For every article in bundles/wikipedia/extracts/{texts.json, sections.json}: match the lead
       and each priority section; write public/data/wikipedia/articles/<pageid>.json.
    3. Write public/data/wikipedia/articles.json: title -> {id, excerpt} for lookups and search.
    No network. Mentions are unchecked (no second pass yet).

Requires: wikipedia-build, fipat-build. Reuses bundles/openstax/scripts/link_openstax.py code.

Outputs:
    - public/data/wikipedia/articles.json (index; CC BY-SA 4.0 excerpts)
    - public/data/wikipedia/articles/<pageid>.json (text + mentions; CC BY-SA 4.0 texts)
    - bundles/wikipedia/reports/mentions_report.json (counts)

Usage:
    python bundles/wikipedia/scripts/link_terms.py
"""
import json
import os
import sys
from collections import Counter
from datetime import date

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))
OPENSTAX_SCRIPTS = os.path.join(ROOT_DIR, "bundles", "openstax", "scripts")
for p in (ROOT_DIR, OPENSTAX_SCRIPTS):
    if p not in sys.path:
        sys.path.insert(0, p)

from link_openstax import (  # noqa: E402
    SUBSTANCES_PATH, TA2_TREE_PATH, TNA_TREE_PATH, WIKIDATA_MAP_PATH,
    build_dictionary, load_json, load_structure_keys, match_text, scan_tokens,
)

WIKI_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "wikipedia", "data")
TEXTS_PATH = os.path.join(BUNDLE_DIR, "extracts", "texts.json")
SECTIONS_PATH = os.path.join(BUNDLE_DIR, "extracts", "sections.json")
INDEX_PATH = os.path.join(WIKI_DIR, "articles.json")
ARTICLES_DIR = os.path.join(WIKI_DIR, "articles")
REPORT_PATH = os.path.join(BUNDLE_DIR, "reports", "mentions_report.json")
EXCERPT_CHARS = 200

STEP = {
    "name": "wikipedia-link-terms",
    "requires": ["fipat-build", "wikipedia-build"],
    "sources": {
        "tna_tree": TNA_TREE_PATH,
        "ta2_tree": TA2_TREE_PATH,
        "wikidata_map": WIKIDATA_MAP_PATH,
        "substances": SUBSTANCES_PATH,
        "texts": TEXTS_PATH,
        "sections": SECTIONS_PATH,
    },
    "outputs": {"index": INDEX_PATH, "articles": ARTICLES_DIR, "report": REPORT_PATH},
}


def link_text(text, trie):
    """Return mentions in one text field: {start, end, key | substance, how}."""
    out = []
    for start, end, entry in match_text(text, scan_tokens(text), trie):
        m = {"start": start, "end": end}
        if "key" in entry:
            m["key"] = entry["key"]
        elif "substance" in entry:
            m["substance"] = entry["substance"]
        else:
            continue
        m["how"] = entry["how"]
        out.append(m)
    return out


def write_json(path, doc):
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))


def main():
    structures = load_structure_keys()
    substances = (load_json(SUBSTANCES_PATH, {}) or {}).get("substances", {})
    trie, *_ = build_dictionary(structures, substances, {})

    texts_doc = load_json(TEXTS_PATH, {}) or {}
    texts = texts_doc.get("texts", {})
    sections = (load_json(SECTIONS_PATH, {}) or {}).get("sections", {})

    os.makedirs(ARTICLES_DIR, exist_ok=True)
    index = {}
    by_how, keys, subs = Counter(), Counter(), Counter()
    total = 0
    for title in sorted(set(texts) | set(sections)):
        lead = texts.get(title) or {}
        secs = sections.get(title) or {}
        pageid = lead.get("pageid") or secs.get("pageid")
        art = {"title": title, "pageid": pageid}
        all_ms = []
        if lead.get("text"):
            art.update(revid=lead.get("revid"), retrieved=lead.get("retrieved"), text=lead["text"])
            art["mentions"] = link_text(lead["text"], trie)
            all_ms += art["mentions"]
        if secs.get("sections"):
            art.update(group=secs.get("group"), sectionsRevid=secs.get("revid"))
            art["sections"] = []
            for sec in secs["sections"]:
                ms = link_text(sec.get("text") or "", trie)
                all_ms += ms
                art["sections"].append({**sec, "mentions": ms})
        write_json(os.path.join(ARTICLES_DIR, f"{pageid}.json"), art)
        entry = {"id": pageid}
        if lead.get("text"):
            entry["excerpt"] = lead["text"][:EXCERPT_CHARS]
        index[title] = entry
        total += len(all_ms)
        for m in all_ms:
            by_how[m["how"]] += 1
            if "key" in m:
                keys[m["key"]] += 1
            else:
                subs[m["substance"]] += 1

    write_json(INDEX_PATH, {
        "about": "English Wikipedia articles packed one file per article (articles/<id>.json): lead, "
                 "priority sections, and term mentions (same matcher as OpenStax Pass A; unchecked). "
                 "Generated by bundles/wikipedia/scripts/link_terms.py.",
        "source": texts_doc.get("source"),
        "licence": "CC-BY-SA-4.0",
        "licence_url": texts_doc.get("licence_url"),
        "changes": texts_doc.get("changes"),
        "attribution": texts_doc.get("attribution"),
        "generated": date.today().isoformat(),
        "mentionsChecked": False,
        "articles": index,
    })
    report = {
        "generated": date.today().isoformat(),
        "articles": len(index),
        "mentions": total,
        "uniqueKeys": len(keys),
        "uniqueSubstances": len(subs),
        "byHow": dict(by_how),
        "topKeys": keys.most_common(30),
        "topSubstances": subs.most_common(30),
    }
    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(json.dumps({k: v for k, v in report.items() if not k.startswith("top")}, indent=2))


if __name__ == "__main__":
    main()
