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
       c) Every other Wikidata item in bundles/wikidata/maps/*.sssom.tsv (e.g. FMA-only structures
          from fma.sssom.tsv) with an English Wikipedia sitelink -> link keyed `wikidata:<QID>`.
          The app reaches it from any ID in the same crosswalk cluster. Skipped when it is the
          same article a FIPAT key already links.
    4. Fetch plain-text lead extracts (TextExtracts API, 20 per request, cached in
       .temp/source_cache) with exact revision IDs for CC BY-SA 4.0 attribution.
    5. Sections: fetch each article's full plain text (1 per request, cached), cut it at headings
       (a heading keeps its sub-headings), and keep only headings on the priority list
       (function / wiring / innervation, >= MIN_SECTION_WORDS words). Order them per article
       group: "neuro" (linked from a TNA key, or a TA2 key under nervous system / sense organs)
       puts function first; "body" puts innervation first. Full articles are read live in the app.

Requires: fipat-build, wikidata-map-structures.

Sources:
    - public/data/fipat/{tna_tree.json, ta2_tree.json} (FIPAT/IFAA, CC BY-ND 4.0)
    - bundles/wikidata/maps/*.sssom.tsv (CC0-1.0)
    - English Wikipedia API + Wikidata SPARQL via pipeline/lib/wiki_client.py, cached in
      .temp/source_cache.

Outputs:
    - bundles/wikipedia/maps/structures_links.tsv (key -> name, title, kind, section)
    - public/data/wikipedia/links.json (for the app: key -> title, kind, section)
    - bundles/wikipedia/extracts/texts.json (title -> lead text; CC BY-SA 4.0; packed per article by link_terms.py)
    - bundles/wikipedia/extracts/sections.json (title -> priority sections; CC BY-SA 4.0; packed by link_terms.py)
    - bundles/wikipedia/reports/build_report.json

Usage: python bundles/wikipedia/scripts/build.py
"""
import csv
import glob
import json
import os
import re
import sys
from collections import Counter
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE, "..", ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from pipeline.lib.wiki_client import ENWIKI_API, action_api, chunks, sparql  # noqa: E402
from pipeline.lib.wiki_match import ID_PROPS, enwiki_title, resolve_titles, wiki_link, wikidata_by_qid  # noqa: E402

FIPAT_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "fipat", "data")

STEP = {
    "name": "wikipedia-build",
    "requires": ["fipat-build", "wikidata-map-structures", "wikidata-map-fma"],
    "sources": {
        "tna_tree": os.path.join(FIPAT_DIR, "tna_tree.json"),
        "ta2_tree": os.path.join(FIPAT_DIR, "ta2_tree.json"),
        "wikidata_map": os.path.join(ROOT_DIR, "bundles", "wikidata", "maps", "structures.sssom.tsv"),
        "wikidata_maps": os.path.join(ROOT_DIR, "bundles", "wikidata", "maps", "*.sssom.tsv"),
        "wikipedia": ENWIKI_API,
    },
    "outputs": {
        "links": os.path.join(BUNDLE, "maps", "structures_links.tsv"),
        "texts": os.path.join(BUNDLE, "extracts", "texts.json"),
        "sections": os.path.join(BUNDLE, "extracts", "sections.json"),
        "app_links": os.path.join(ROOT_DIR, "extensions", "datasets", "wikipedia", "data", "links.json"),
        "report": os.path.join(BUNDLE, "reports", "build_report.json"),
    },
}

LINK_FIELDS = ("key", "name", "title", "kind", "section")
FETCH_KINDS = ("article", "redirect")

# TA2 branches whose structures count as nervous system even without a TNA key.
NEURO_TA2_ROOTS = ("TA2:5363", "TA2:6729")  # nervous system, sense organs
# Section headings worth showing in the Inspector, grouped; matched case-insensitively.
SECTION_GROUPS = {
    "function": ("function", "functions", "physiology"),
    "wiring": ("connections", "connection", "afferents", "efferents", "projections"),
    "innervation": ("innervation", "nerve supply", "sensory innervation"),
}
GROUP_ORDER = {
    "neuro": ("function", "wiring", "innervation"),
    "body": ("innervation", "function", "wiring"),
}
MIN_SECTION_WORDS = 25
HEADING_RE = re.compile(r"^(={2,6})\s*(.*?)\s*\1\s*$", re.M)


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


def all_wikidata_qids():
    """Every Wikidata QID named as an object in the wikidata bundle's SSSOM maps."""
    qids = set()
    for path in sorted(glob.glob(STEP["sources"]["wikidata_maps"])):
        with open(path, encoding="utf-8", newline="") as f:
            reader = csv.DictReader((ln for ln in f if not ln.startswith("#")), delimiter="\t")
            for r in reader:
                obj = (r.get("object_id") or "").strip()
                if obj.startswith("wikidata:"):
                    qids.add(obj.split(":", 1)[1])
    return qids


def enwiki_sitelinks(qids):
    """
    QID -> English Wikipedia title for the given items. One SPARQL query per anatomy ID property
    (FMA / UBERON / TA98 / TA2): every item carrying it that has an English article, filtered to
    `qids`. Far fewer calls than looking up ~80k items in batches; items with none of these
    properties are missed.
    """
    out = {}
    for prop in ID_PROPS.values():
        query = (
            "SELECT DISTINCT ?item ?enwiki WHERE {\n"
            f"?item wdt:{prop} [] .\n"
            "?enwiki schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> .\n}"
        )
        for b in sparql(query):
            qid = b["item"]["value"].rsplit("/", 1)[1]
            if qid in qids:
                out[qid] = enwiki_title(b["enwiki"]["value"])
    return out


def find_wikidata_links(fipat_links):
    """Link Wikidata items no FIPAT key covers (keyed `wikidata:<QID>`) to their English article."""
    fipat_articles = {link["title"] for link in fipat_links.values() if link["kind"] == "article"}
    qids = all_wikidata_qids()
    print(f"Looking up English Wikipedia sitelinks for {len(qids)} Wikidata items...", flush=True)
    titles = enwiki_sitelinks(qids)
    resolved = resolve_titles(titles.values())
    links = {}
    for qid, title in sorted(titles.items()):
        r = resolved.get(title)
        if not r or r["missing"] or r["disambiguation"]:
            continue
        link = wiki_link(r)
        if link["kind"] == "article" and link["title"] in fipat_articles:
            continue  # same article a FIPAT key already links
        links[f"wikidata:{qid}"] = link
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


def neuro_keys():
    """All TNA keys, plus TA2 keys under the nervous system and sense organs branches."""
    with open(STEP["sources"]["tna_tree"], encoding="utf-8") as f:
        tna_roots = json.load(f).get("roots", [])
    with open(STEP["sources"]["ta2_tree"], encoding="utf-8") as f:
        ta2_roots = json.load(f).get("roots", [])
    keys = set()

    def walk(nodes, inside):
        for n in nodes:
            here = inside or n["key"] in NEURO_TA2_ROOTS
            if here:
                keys.add(n["key"])
            walk(n.get("children") or (), here)

    walk(tna_roots, True)
    walk(ta2_roots, False)
    return keys


def split_sections(text):
    """
    Cut a plain-text extract (exsectionformat=wiki) at headings. Each section keeps its sub-sections,
    their headings left as wiki-style marker lines (`=== Heading ===`) for the app to render.
    """
    flat, pos, level, heading = [], 0, 1, ""
    for m in HEADING_RE.finditer(text):
        flat.append((level, heading, text[pos:m.start()].strip()))
        level, heading, pos = len(m.group(1)), m.group(2), m.end()
    flat.append((level, heading, text[pos:].strip()))
    out = []
    for i, (lvl, head, body) in enumerate(flat[1:], start=1):
        parts = [body] if body else []
        for sub_lvl, sub_head, sub_body in flat[i + 1:]:
            if sub_lvl <= lvl:
                break
            marker = "=" * sub_lvl
            parts.append(f"{marker} {sub_head} {marker}" + (f"\n{sub_body}" if sub_body else ""))
        out.append({"heading": head, "text": "\n".join(p for p in parts if p).strip()})
    return out


def fetch_sections(titles, neuro_titles):
    """Fetch full plain text per article (1 title per call) and keep priority sections in group order."""
    group_of = {h: g for g, heads in SECTION_GROUPS.items() for h in heads}
    out = {}
    today = date.today().isoformat()
    sorted_titles = sorted(titles)
    print(f"Fetching full text for {len(sorted_titles)} articles (sections)...", flush=True)
    for i, t in enumerate(sorted_titles):
        q = action_api(ENWIKI_API, action="query", titles=t, redirects="1", prop="extracts|revisions",
                       explaintext="1", exsectionformat="wiki", rvprop="ids")["query"]
        page = (q.get("pages") or [{}])[0]
        if page.get("missing") or not page.get("extract"):
            continue
        article_group = "neuro" if t in neuro_titles else "body"
        rank = {g: n for n, g in enumerate(GROUP_ORDER[article_group])}
        found, seen = [], set()
        for sec in split_sections(page["extract"]):
            head = sec["heading"].strip().lower()
            group = group_of.get(head)
            if not group or head in seen or len(sec["text"].split()) < MIN_SECTION_WORDS:
                continue
            seen.add(head)
            found.append({"heading": sec["heading"].strip(), "group": group, "text": sec["text"]})
        if not found:
            continue
        found.sort(key=lambda s: rank[s["group"]])  # stable: article order within a group
        out[t] = {
            "group": article_group,
            "pageid": page["pageid"],
            "revid": page["revisions"][0]["revid"] if page.get("revisions") else None,
            "retrieved": today,
            "sections": found,
        }
        if i % 500 == 0:
            print(f"  {i}/{len(sorted_titles)}", flush=True)
    return out


def main():
    """Build FIPAT -> English Wikipedia links, fetch lead extracts, and write report."""
    name_of = load_fipat_names()
    print(f"Loaded {len(name_of)} canonical FIPAT structures.", flush=True)
    links = find_links(name_of, wikidata_qids())
    wd_links = find_wikidata_links(links)
    print(f"Wikidata-only links: {len(wd_links)}", flush=True)
    links.update(wd_links)

    rows = [
        {
            "key": k,
            "name": name_of.get(k, ""),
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
            "Canonical FIPAT structure key (TNA:<uid> / TA2:<id>) or Wikidata item -> English Wikipedia article.",
            "Generated by bundles/wikipedia/scripts/build.py; do not edit.",
            "Licence: CC0-1.0 (titles are facts; article texts are in bundles/wikipedia/extracts/texts.json, CC BY-SA 4.0).",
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
                    "Canonical FIPAT structure key or `wikidata:<QID>` -> English Wikipedia article "
                    "(kind: article / redirect / section). "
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

    nkeys = neuro_keys()
    neuro_titles = {link["title"] for k, link in links.items() if k in nkeys and link["kind"] in FETCH_KINDS}
    sections = fetch_sections(set(texts), neuro_titles)
    with open(STEP["outputs"]["sections"], "w", encoding="utf-8", newline="\n") as f:
        json.dump(
            {
                "about": (
                    "Priority sections of English Wikipedia articles (function / wiring / innervation), "
                    "keyed by article title, ordered per article group (neuro: function first; body: "
                    "innervation first). Generated by bundles/wikipedia/scripts/build.py."
                ),
                "source": "English Wikipedia (https://en.wikipedia.org)",
                "licence": "CC-BY-SA-4.0",
                "licence_url": "https://creativecommons.org/licenses/by-sa/4.0/",
                "changes": (
                    "Plain-text extract of selected sections; formatting, links, references and "
                    "citations removed; sub-headings kept as `=== Heading ===` lines. Wording unchanged."
                ),
                "sections": dict(sorted(sections.items())),
            },
            f,
            ensure_ascii=False,
            separators=(",", ":"),
        )

    covered = sum(1 for link in links.values() if link["kind"] in FETCH_KINDS and link["title"] in texts)
    tna_total = sum(1 for k in name_of if k.startswith("TNA:"))
    ta2_total = sum(1 for k in name_of if k.startswith("TA2:"))
    tna_linked = sum(1 for k in links if k.startswith("TNA:"))
    ta2_linked = sum(1 for k in links if k.startswith("TA2:"))

    report = {
        "keys": len(name_of),
        "linked": sum(1 for k in links if k in name_of),
        "no_link_count": sum(1 for k in name_of if k not in links),
        "wikidata_links": sum(1 for k in links if k.startswith("wikidata:")),
        "by_namespace": {
            "TNA": {"total": tna_total, "linked": tna_linked},
            "TA2": {"total": ta2_total, "linked": ta2_linked},
        },
        "kinds": dict(Counter(link["kind"] for link in links.values())),
        "texts": len(texts),
        "structures_with_text": covered,
        "sections": {
            "articles": len(sections),
            "by_group": dict(Counter(a["group"] for a in sections.values())),
            "top_group": dict(Counter(a["sections"][0]["group"] for a in sections.values())),
        },
        "missing_text": sorted(missing),
        "output_bytes": {
            "links.json": os.path.getsize(STEP["outputs"]["app_links"]),
            "texts.json": os.path.getsize(STEP["outputs"]["texts"]),
            "structures_links.tsv": os.path.getsize(STEP["outputs"]["links"]),
            "sections.json": os.path.getsize(STEP["outputs"]["sections"]),
        },
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["report"]), exist_ok=True)
    with open(STEP["outputs"]["report"], "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2)
    print(json.dumps({k: v for k, v in report.items() if k != "missing_text"}, indent=2), flush=True)
    print(f"missing text: {len(missing)}", flush=True)


if __name__ == "__main__":
    main()
