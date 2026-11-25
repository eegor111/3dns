"""
Canonical FIPAT structure keys (TNA:<uid> / TA2:<id>) -> English Wikipedia: which article each
structure uses, and the article's lead section as plain text.

Why:
    Wikipedia provides readable summaries for students. Texts are CC BY-SA 4.0, so they live in
    their own bundle, never mixed with other sources. Keyed by article title, so structures that
    share an article share one text, while links.json points canonical FIPAT keys at titles.

How:
    1. Load all canonical FIPAT structures (kind="structure") from
       public/data/fipat/{tna_tree.json, ta2_tree.json}.
    2. Load canonical key -> Wikidata QID from bundles/wikidata/maps/structures.sssom.tsv.
    3. Find Wikipedia links:
       a) If the structure's Wikidata item has an English Wikipedia sitelink -> use that title
          (classifying redirects and section redirects cleanly).
       b) Otherwise try the structure's canonical English name as a Wikipedia title, keeping it
          only when the resolved page (or redirect target) is an anatomical Wikidata item (and
          for Wikidata-matched keys, only if it is the same QID or a redirect).
    4. Fetch plain-text lead extracts (TextExtracts API, 20 per request, cached in
       .temp/source_cache) with exact revision IDs for CC BY-SA 4.0 attribution.

Requires: fipat-build, wikidata-map-structures.

Sources:
    - public/data/fipat/{tna_tree.json, ta2_tree.json} (FIPAT/IFAA, CC BY-ND 4.0)
    - bundles/wikidata/maps/structures.sssom.tsv (CC0-1.0)
    - English Wikipedia API + Wikidata SPARQL via pipeline/lib/wiki_client.py, cached in
      .temp/source_cache.

Outputs:
    - bundles/wikipedia/maps/structures_links.tsv (key -> name, title, kind, section)
    - public/data/wikipedia/links.json (for the app: key -> title, kind, section)
    - public/data/wikipedia/texts.json (for the app: title -> lead text; CC BY-SA 4.0)
    - bundles/wikipedia/reports/build_report.json

Usage: python bundles/wikipedia/scripts/build.py
"""
import csv
import json
import os
import sys
from collections import Counter
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE, "..", ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from pipeline.lib.wiki_client import ENWIKI_API, action_api, chunks  # noqa: E402
from pipeline.lib.wiki_match import resolve_titles, wiki_link, wikidata_by_qid  # noqa: E402

FIPAT_DIR = os.path.join(ROOT_DIR, "public", "data", "fipat")

STEP = {
    "name": "wikipedia-build",
    "requires": ["fipat-build", "wikidata-map-structures"],
    "sources": {
        "tna_tree": os.path.join(FIPAT_DIR, "tna_tree.json"),
        "ta2_tree": os.path.join(FIPAT_DIR, "ta2_tree.json"),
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


def write_tsv(path, fields, rows, header_lines=()):
    """Write a UTF-8 tab-separated file with optional `# ` comment header lines."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        for line in header_lines:
            f.write(f"# {line}\n")
        writer = csv.DictWriter(f, fieldnames=fields, delimiter="\t", lineterminator="\n", extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def load_fipat_names():
    """Return {canonical_key: english_name} for all canonical FIPAT structures (excluding terms/cells)."""
    with open(STEP["sources"]["tna_tree"], encoding="utf-8") as f:
        tna_roots = json.load(f).get("roots", [])
    with open(STEP["sources"]["ta2_tree"], encoding="utf-8") as f:
        ta2_roots = json.load(f).get("roots", [])

    name_of = {}

    def walk_tna(nodes):
        for n in nodes:
            if n.get("kind") != "cell":
                ckey = n["key"]
                en = (n.get("en") or "").strip()
                if en and (ckey not in name_of or (ckey.startswith("TNA:") and not n.get("crossRef"))):
                    name_of[ckey] = en
            for child in n.get("children") or ():
                walk_tna([child])

    def walk_ta2(nodes):
        for n in nodes:
            if n.get("kind") != "term":
                ckey = n["key"]
                en = (n.get("en") or "").strip()
                if en and (ckey not in name_of or ckey.startswith("TA2:")):
                    name_of[ckey] = en
            for child in n.get("children") or ():
                walk_ta2([child])

    walk_tna(tna_roots)
    walk_ta2(ta2_roots)
    return name_of


def wikidata_qids():
    """Read canonical FIPAT key -> Wikidata QID from bundles/wikidata/maps/structures.sssom.tsv."""
    out = {}
    with open(STEP["sources"]["wikidata_map"], encoding="utf-8", newline="") as f:
        reader = csv.DictReader((ln for ln in f if not ln.startswith("#")), delimiter="\t")
        for r in reader:
            obj = (r.get("object_id") or "").strip()
            subj = (r.get("subject_id") or "").strip()
            if subj and obj.startswith("wikidata:"):
                out[subj] = obj.split(":", 1)[1]
    return out


def find_links(name_of, qid_of):
    """Resolve each FIPAT structure key to its English Wikipedia article, redirect, or section link."""
    items = wikidata_by_qid(set(qid_of.values()))
    matched = {k: q for k, q in qid_of.items() if k in name_of and q in items}
    with_article = {k for k, q in matched.items() if items[q]["enwiki"]}
    try_name = [k for k in name_of if k not in with_article]

    print(
        f"Resolving titles: {len(with_article)} via Wikidata sitelinks + {len(try_name)} name lookups...",
        flush=True,
    )
    titles = [items[matched[k]]["enwiki"] for k in with_article] + [name_of[k] for k in try_name]
    resolved = resolve_titles(titles)
    title_qids = {
        r["qid"] for r in resolved.values() if r["qid"] and not r["disambiguation"] and not r["missing"]
    }
    extra_qids = title_qids - set(items)
    anatomical = {**items, **(wikidata_by_qid(extra_qids) if extra_qids else {})}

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
    """Fetch plain-text lead sections and revision IDs from English Wikipedia (20 titles per call)."""
    texts, missing = {}, []
    today = date.today().isoformat()
    sorted_titles = sorted(titles)
    print(f"Fetching lead extracts for {len(sorted_titles)} unique Wikipedia articles...", flush=True)
    for batch in chunks(sorted_titles, 20):
        q = action_api(
            ENWIKI_API,
            action="query",
            titles="|".join(batch),
            redirects="1",
            prop="extracts|revisions",
            exintro="1",
            explaintext="1",
            exsectionformat="plain",
            exlimit="20",
            rvprop="ids",
        )["query"]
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
            texts[t] = {
                "text": extract,
                "pageid": page["pageid"],
                "revid": page["revisions"][0]["revid"] if page.get("revisions") else None,
                "retrieved": today,
            }
    return texts, missing


def main():
    """Build FIPAT -> English Wikipedia links, fetch lead extracts, and write report."""
    name_of = load_fipat_names()
    print(f"Loaded {len(name_of)} canonical FIPAT structures.", flush=True)
    links = find_links(name_of, wikidata_qids())

    rows = [
        {
            "key": k,
            "name": name_of[k],
            "title": link["title"],
            "kind": link["kind"],
            "section": link.get("section", ""),
        }
        for k, link in sorted(links.items())
    ]
    write_tsv(
        STEP["outputs"]["links"],
        LINK_FIELDS,
        rows,
        header_lines=(
            "Canonical FIPAT structure key (TNA:<uid> / TA2:<id>) -> English Wikipedia article.",
            "Generated by bundles/wikipedia/scripts/build.py; do not edit.",
            "Licence: CC0-1.0 (titles are facts; article texts are in public/data/wikipedia/texts.json, CC BY-SA 4.0).",
        ),
    )

    app_links = {
        k: {kk: vv for kk, vv in link.items() if vv}
        for k, link in sorted(links.items())
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["app_links"]), exist_ok=True)
    with open(STEP["outputs"]["app_links"], "w", encoding="utf-8", newline="\n") as f:
        json.dump(
            {
                "about": (
                    "Canonical FIPAT structure key -> English Wikipedia article (kind: article / redirect / section). "
                    "Generated by bundles/wikipedia/scripts/build.py."
                ),
                "licence": "CC0-1.0",
                "links": app_links,
            },
            f,
            ensure_ascii=False,
            separators=(",", ":"),
        )

    texts, missing = fetch_texts({link["title"] for link in links.values() if link["kind"] in FETCH_KINDS})
    doc = {
        "about": (
            "Lead sections of English Wikipedia articles, keyed by article title. "
            "links.json maps each canonical FIPAT structure key to its title. "
            "Generated by bundles/wikipedia/scripts/build.py."
        ),
        "source": "English Wikipedia (https://en.wikipedia.org)",
        "licence": "CC-BY-SA-4.0",
        "licence_url": "https://creativecommons.org/licenses/by-sa/4.0/",
        "changes": (
            "Plain-text extract of the lead section; formatting, links, references and "
            "citations removed. Wording unchanged."
        ),
        "attribution": (
            "From the Wikipedia article “{title}”, CC BY-SA 4.0. "
            "https://en.wikipedia.org/w/index.php?oldid={revid}"
        ),
        "texts": dict(sorted(texts.items())),
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["texts"]), exist_ok=True)
    with open(STEP["outputs"]["texts"], "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, ensure_ascii=False, separators=(",", ":"))

    covered = sum(1 for link in links.values() if link["kind"] in FETCH_KINDS and link["title"] in texts)
    tna_total = sum(1 for k in name_of if k.startswith("TNA:"))
    ta2_total = sum(1 for k in name_of if k.startswith("TA2:"))
    tna_linked = sum(1 for k in links if k.startswith("TNA:"))
    ta2_linked = sum(1 for k in links if k.startswith("TA2:"))

    report = {
        "keys": len(name_of),
        "linked": len(links),
        "no_link_count": len(name_of) - len(links),
        "by_namespace": {
            "TNA": {"total": tna_total, "linked": tna_linked},
            "TA2": {"total": ta2_total, "linked": ta2_linked},
        },
        "kinds": dict(Counter(link["kind"] for link in links.values())),
        "texts": len(texts),
        "structures_with_text": covered,
        "missing_text": sorted(missing),
        "output_bytes": {
            "links.json": os.path.getsize(STEP["outputs"]["app_links"]),
            "texts.json": os.path.getsize(STEP["outputs"]["texts"]),
            "structures_links.tsv": os.path.getsize(STEP["outputs"]["links"]),
        },
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["report"]), exist_ok=True)
    with open(STEP["outputs"]["report"], "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2)
    print(json.dumps({k: v for k, v in report.items() if k != "missing_text"}, indent=2), flush=True)
    print(f"missing text: {len(missing)}", flush=True)


if __name__ == "__main__":
    main()
