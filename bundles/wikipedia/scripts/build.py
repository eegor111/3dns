"""
Structure keys → English Wikipedia: which article each structure uses, and the article's
lead section as plain text (for the Inspector card).

Why:
    Wikipedia is the readable summary for students. Texts are CC BY-SA 4.0, so they live in
    their own bundle, never mixed with other sources. Keyed by article title, so left/right
    or synonym structures that share an article share one text.

How a link is found (rules reused from .zanatomy_import/match_sources.py):
    1. The structure's Wikidata item (bundles/wikidata map) has an English article → that
       title. If the title redirects, the link becomes a redirect or a section link.
    2. Otherwise the structure name itself as a title: kept if the page (or its redirect
       target) is an anatomical Wikidata item; for a matched structure only if it is the
       same item or a redirect.
    Link kinds:
    - article:  the page is about this structure.
    - redirect: the name redirects to another title, usually a synonym, sometimes broader.
    - section:  the name redirects to a section of a broader article (link only, no text:
                a broader article's lead is not about this structure).

How texts are fetched (rules reused from .zanatomy_import/fetch_wikipedia.py):
    Lead section only, plain text, TextExtracts API, 20 per request, revision ID stored so
    every text points at the exact version it was copied from.

Requires: bundles/wikidata (its structures map).

Sources:
    - data/keys/structures.tsv, bundles/wikidata/maps/structures.sssom.tsv
    - English Wikipedia API + Wikidata SPARQL via .zanatomy_import/modules/wiki_client.py,
      cached in .temp/source_cache.

Outputs:
    - bundles/wikipedia/maps/structures_links.tsv (key → title, kind, section)
    - public/data/wikipedia/links.json (for the app: key → title, kind, section)
    - public/data/wikipedia/texts.json (for the app: title → lead text; CC BY-SA 4.0)
    - bundles/wikipedia/reports/build_report.json

Usage: python bundles/wikipedia/scripts/build.py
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

from match_sources import wikidata_by_qid, resolve_titles, wiki_link  # noqa: E402
from modules.wiki_client import action_api, chunks, ENWIKI_API  # noqa: E402
from pipeline import keys  # noqa: E402

BUNDLE = os.path.join(ROOT_DIR, "bundles", "wikipedia")
STEP = {
    "name": "wikipedia-build",
    "requires": ["wikidata"],
    "sources": {
        "keys": keys.path_for("structures"),
        "wikidata_map": os.path.join(ROOT_DIR, "bundles", "wikidata", "maps", "structures.sssom.tsv"),
        "wikipedia": ENWIKI_API,
    },
    "outputs": {
        "links": os.path.join(BUNDLE, "maps", "structures_links.tsv"),
        "texts": os.path.join(ROOT_DIR, "public", "data", "wikipedia", "texts.json"),
        "app_links": os.path.join(ROOT_DIR, "public", "data", "wikipedia", "links.json"),
        "report": os.path.join(BUNDLE, "reports", "build_report.json"),
    },
}
LINK_FIELDS = ("key", "name", "title", "kind", "section")
FETCH_KINDS = ("article", "redirect")


def wikidata_qids():
    """key -> Q-number, from the Wikidata bundle's map."""
    out = {}
    for r in keys.read_tsv(STEP["sources"]["wikidata_map"]):
        if r["object_id"].startswith("wikidata:"):
            out[r["subject_id"].split(":", 1)[1]] = r["object_id"].split(":", 1)[1]
    return out


def find_links(name_of, qid_of):
    items = wikidata_by_qid(set(qid_of.values()))
    matched = {k: q for k, q in qid_of.items() if q in items}
    with_article = {k for k, q in matched.items() if items[q]["enwiki"]}
    try_name = [k for k in name_of if k not in with_article]

    titles = [items[matched[k]]["enwiki"] for k in with_article] + [name_of[k] for k in try_name]
    resolved = resolve_titles(titles)
    title_qids = {r["qid"] for r in resolved.values() if r["qid"] and not r["disambiguation"]}
    anatomical = {**items, **wikidata_by_qid(title_qids - set(items))}

    def usable(r):
        return r and not r["missing"] and not r["disambiguation"] and r["qid"] in anatomical

    links = {}
    for k in with_article:
        title = items[matched[k]]["enwiki"]
        r = resolved.get(title)
        links[k] = wiki_link(r) if r and not r["missing"] else {"title": title, "kind": "article"}
    for k in try_name:
        r = resolved.get(name_of[k])
        if not usable(r):
            continue
        if k in matched and not (r["redirected"] or r["qid"] == matched[k]):
            continue  # a same-titled page about a different item is a different topic
        links[k] = wiki_link(r)
    return links


def fetch_texts(titles):
    texts, missing = {}, []
    today = date.today().isoformat()
    for batch in chunks(sorted(titles), 20):
        q = action_api(ENWIKI_API, action="query", titles="|".join(batch), redirects="1",
                       prop="extracts|revisions", exintro="1", explaintext="1",
                       exsectionformat="plain", exlimit="20", rvprop="ids")["query"]
        normalized = {n["from"]: n["to"] for n in q.get("normalized", [])}
        redirects = {r["from"]: r["to"] for r in q.get("redirects", [])}
        pages = {p["title"]: p for p in q.get("pages", [])}
        for t in batch:
            final = redirects.get(normalized.get(t, t), normalized.get(t, t))
            page = pages.get(final, {})
            extract = (page.get("extract") or "").strip()
            if page.get("missing") or not extract:
                missing.append(t)
                continue
            texts[t] = {"text": extract, "pageid": page["pageid"],
                        "revid": page["revisions"][0]["revid"] if page.get("revisions") else None,
                        "retrieved": today}
    return texts, missing


def main():
    name_of = {r["key"]: r["name"] for r in keys.load("structures") if r["status"] == "active"}
    links = find_links(name_of, wikidata_qids())

    rows = [{"key": k, "name": name_of[k], "title": l["title"], "kind": l["kind"], "section": l.get("section", "")}
            for k, l in sorted(links.items())]
    keys.write_tsv(STEP["outputs"]["links"], LINK_FIELDS, rows, header_lines=(
        "Structure key -> English Wikipedia article. Generated by bundles/wikipedia/scripts/build.py; do not edit.",
        "Licence: CC0-1.0 (titles are facts; the article texts are in public/data/wikipedia/texts.json, CC BY-SA 4.0).",
    ))

    app_links = {k: {kk: vv for kk, vv in l.items() if vv} for k, l in sorted(links.items())}
    os.makedirs(os.path.dirname(STEP["outputs"]["app_links"]), exist_ok=True)
    with open(STEP["outputs"]["app_links"], "w", encoding="utf-8", newline="\n") as f:
        json.dump({"about": "Structure key -> English Wikipedia article (kind: article / redirect / section). "
                            "Generated by bundles/wikipedia/scripts/build.py.",
                   "licence": "CC0-1.0", "links": app_links}, f, indent=2, ensure_ascii=False)

    texts, missing = fetch_texts({l["title"] for l in links.values() if l["kind"] in FETCH_KINDS})
    doc = {
        "about": "Lead sections of English Wikipedia articles, keyed by article title. "
                 "links.json maps each structure key to its title. Generated by bundles/wikipedia/scripts/build.py.",
        "source": "English Wikipedia (https://en.wikipedia.org)",
        "licence": "CC-BY-SA-4.0",
        "licence_url": "https://creativecommons.org/licenses/by-sa/4.0/",
        "changes": "Plain-text extract of the lead section; formatting, links, references and "
                   "citations removed. Wording unchanged.",
        "attribution": "From the Wikipedia article “{title}”, CC BY-SA 4.0. "
                       "https://en.wikipedia.org/w/index.php?oldid={revid}",
        "texts": dict(sorted(texts.items())),
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["texts"]), exist_ok=True)
    with open(STEP["outputs"]["texts"], "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, indent=2, ensure_ascii=False)

    covered = sum(1 for l in links.values() if l["kind"] in FETCH_KINDS and l["title"] in texts)
    report = {
        "keys": len(name_of),
        "linked": len(links),
        "kinds": dict(Counter(l["kind"] for l in links.values())),
        "texts": len(texts),
        "structures_with_text": covered,
        "missing_text": sorted(missing),
        "no_link": sorted(name_of[k] for k in name_of if k not in links),
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["report"]), exist_ok=True)
    with open(STEP["outputs"]["report"], "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(json.dumps({k: v for k, v in report.items() if k not in ("no_link", "missing_text")}, indent=2))
    print(f"no link: {len(report['no_link'])}, missing text: {len(missing)}")


if __name__ == "__main__":
    main()
