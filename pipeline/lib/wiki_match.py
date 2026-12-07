"""
Match structures to Wikidata / Wikipedia (ADR 0003, step 2). Fills structures.json rows with
Wikidata item, anatomy IDs (FMA, UBERON, TA98, TA2), the Wikidata description (CC0) and the
English Wikipedia article. Everything it writes is marked review: "unreviewed".

How a match is found, safest first:
1. Wikidata label or alias equals the structure name, and the item carries an anatomy ID
   (FMA / UBERON / TA98 / TA2). That filter is what keeps "Olive" from matching the fruit.
2. Otherwise (or when the Wikidata item has no article): a Wikipedia page with exactly that
   title whose Wikidata item is anatomical. A redirect stores only the link, never the
   target's IDs.

Wikipedia link kinds:
- article:  the page is about this structure.
- redirect: the name redirects to another title. Usually a synonym ("Telencephalon" ->
            "Cerebrum"), sometimes broader ("Accessory pancreatic duct" -> "Pancreatic duct").
- section:  the name redirects to a section of a broader article ("Grey columns#Anterior grey column").

Never touches reviewed rows. By default only new rows are matched; --redo recomputes every
unreviewed row (safe: unreviewed rows are machine output). Network calls are cached in
.temp/source_cache, so --redo after a code change costs few or no requests.

Usage: npm run match
       npm run match -- --redo
"""
import os
import re
import sys
import glob
import json
import urllib.parse
from collections import Counter, defaultdict

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT_DIR = os.path.abspath(os.path.join(CURRENT_DIR, "..", ".."))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from pipeline import ui  # noqa: E402
from pipeline.lib.wiki_client import sparql, action_api, chunks, ENWIKI_API  # noqa: E402

DEFAULT_ANATOMY_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "zanatomy", "data", "anatomy")
STRUCTURES_PATH = os.path.join(ROOT_DIR, "public", "data", "structures.json")
REPORT_PATH = os.path.join(ROOT_DIR, ".temp", "match_report.json")


def load_json(path):
    """Read a UTF-8 JSON file."""
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def write_json(path, data):
    """Write a UTF-8 JSON file."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")
ID_PROPS = {"fma": "P1402", "uberon": "P1554", "ta98": "P1323", "ta2": "P7173"}
REVIEWED = ("approved", "rejected")
# "(X)", "(VIII)", "(BIV)", "(M2)": codes Wikidata labels usually leave out. "(M3 segment)" stays.
SHORT_CODE_RE = re.compile(r"\s*\([A-Za-z0-9]{1,6}\)\s*$")

ANATOMICAL_FILTER = "FILTER EXISTS { " + " UNION ".join(f"{{ ?item wdt:{p} [] }}" for p in ID_PROPS.values()) + " }"
ITEM_FIELDS = (
    "OPTIONAL { ?enwiki schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }\n"
    + "".join(f"OPTIONAL {{ ?item wdt:{p} ?{k} }}\n" for k, p in ID_PROPS.items())
    + 'OPTIONAL { ?item schema:description ?desc FILTER(LANG(?desc) = "en") }\n'
)


def sparql_literal(text):
    return '"' + text.replace("\\", "\\\\").replace('"', '\\"') + '"@en'


def name_variants(name):
    """(string, rank): rank 0 = the name itself (any case), 1 = with a short code removed."""
    out = []
    forms = [(name, 0)]
    short = SHORT_CODE_RE.sub("", name)
    if short and short != name:
        forms.append((short, 1))
    for form, rank in forms:
        for v in (form, form[:1].lower() + form[1:], form.lower()):
            if (v, rank) not in out:
                out.append((v, rank))
    return out


def enwiki_title(url):
    return urllib.parse.unquote(url.rsplit("/wiki/", 1)[1]).replace("_", " ") if url else None


def collect_items(bindings, items):
    """Merge SPARQL rows (one per ID combination) into one dict per item."""
    for b in bindings:
        qid = b["item"]["value"].rsplit("/", 1)[1]
        item = items.setdefault(qid, {"ids": {}, "enwiki": None, "desc": None, "labels": set()})
        if "enwiki" in b:
            item["enwiki"] = enwiki_title(b["enwiki"]["value"])
        if "desc" in b:
            item["desc"] = b["desc"]["value"]
        for k in ID_PROPS:
            if k in b:
                item["ids"].setdefault(k, b[k]["value"])
        if "label" in b:
            item["labels"].add((b["label"]["value"], b["viaLabel"]["value"] == "true"))


def wikidata_by_label(strings):
    items = {}
    for batch in chunks(sorted(strings), 250):
        query = (
            "SELECT ?item ?label ?viaLabel ?enwiki " + " ".join("?" + k for k in ID_PROPS) + " ?desc WHERE {\n"
            "VALUES ?label { " + " ".join(sparql_literal(s) for s in batch) + " }\n"
            "{ ?item rdfs:label ?label . BIND(true AS ?viaLabel) } UNION { ?item skos:altLabel ?label . BIND(false AS ?viaLabel) }\n"
            + ANATOMICAL_FILTER + "\n" + ITEM_FIELDS + "}"
        )
        collect_items(sparql(query), items)
    return items


def wikidata_by_qid(qids):
    items = {}
    for batch in chunks(sorted(qids), 250):
        query = (
            "SELECT ?item ?enwiki " + " ".join("?" + k for k in ID_PROPS) + " ?desc WHERE {\n"
            "VALUES ?item { " + " ".join("wd:" + q for q in batch) + " }\n"
            + ANATOMICAL_FILTER + "\n" + ITEM_FIELDS + "}"
        )
        collect_items(sparql(query), items)
    return items


def resolve_titles(titles):
    """title -> {final, fragment, redirected, qid, missing} via the Wikipedia API (50 per call)."""
    out = {}
    for batch in chunks(sorted(set(titles)), 50):
        q = action_api(ENWIKI_API, action="query", titles="|".join(batch), redirects="1",
                       prop="pageprops", ppprop="wikibase_item|disambiguation")["query"]
        normalized = {n["from"]: n["to"] for n in q.get("normalized", [])}
        redirects = {r["from"]: r for r in q.get("redirects", [])}
        pages = {p["title"]: p for p in q.get("pages", [])}
        for t in batch:
            current = normalized.get(t, t)
            redirect = redirects.get(current)
            final = redirect["to"] if redirect else current
            page = pages.get(final, {})
            props = page.get("pageprops", {})
            out[t] = {
                "final": final,
                "fragment": redirect.get("tofragment") if redirect else None,
                "redirected": bool(redirect),
                "qid": props.get("wikibase_item"),
                "missing": page.get("missing", False) or not page,
                "disambiguation": "disambiguation" in props,
            }
    return out


def wiki_link(r):
    """Link record from a resolved title."""
    if not r["redirected"]:
        return {"title": r["final"], "kind": "article"}
    if r["fragment"]:
        return {"title": r["final"], "kind": "section", "section": r["fragment"]}
    return {"title": r["final"], "kind": "redirect"}


def pick(name, items):
    """Best item for a name, plus whether the choice was a toss-up."""
    variants = name_variants(name)
    scored = []
    for qid, item in items.items():
        best = None
        for label, via_label in item["labels"]:
            for v, rank in variants:
                if label == v:
                    s = (rank, 0 if via_label else 1)
                    best = s if best is None or s < best else best
        if best:
            scored.append((best + (0 if item["enwiki"] else 1, -len(item["ids"])), qid))
    if not scored:
        return None, None, []
    scored.sort()
    top = scored[0]
    tied = [q for s, q in scored[1:] if s[:2] == top[0][:2] and q != top[1]]
    method = ["label", "alias"][top[0][1]] + ("-short" if top[0][0] else "")
    return top[1], method, tied


def systems_by_key():
    out = defaultdict(set)
    for path in glob.glob(os.path.join(DEFAULT_ANATOMY_DIR, "*.json")):
        if os.path.basename(path).startswith("palette."):
            continue
        system = os.path.basename(path)[:-5]

        def walk(n):
            if n.get("structure"):
                out[n["structure"]].add(system)
            for c in n.get("children", []):
                walk(c)
        walk(load_json(path, {}))
    return out


def run_match(redo=False):
    doc = load_json(STRUCTURES_PATH, None)
    if not doc:
        ui.print_fatal("structures.json not found.", "Run `npm run structures` first.")
        return False
    rows = doc["structures"]
    todo = [k for k, r in rows.items() if r.get("review") not in REVIEWED and (redo or "match" not in r)]
    if not todo:
        ui.print_step("Nothing new to match (use --redo to recompute unreviewed rows).")
        return True
    ui.print_step(f"Matching {len(todo)} of {len(rows)} structures (Wikidata, then Wikipedia titles)...")

    # 1. Wikidata labels / aliases
    strings = {v for k in todo for v, _ in name_variants(rows[k]["name"])}
    with ui.get_status("Querying Wikidata labels and aliases..."):
        items = wikidata_by_label(strings)

    results = {}
    for k in todo:
        qid, method, tied = pick(rows[k]["name"], items)
        if qid:
            results[k] = {"qid": qid, "method": method, "tied": tied}

    # 2. Wikipedia titles: check matched articles for redirects; try the name itself as a
    #    title for unmatched structures and for Wikidata items without an article.
    unmatched = [k for k in todo if k not in results]
    no_article = [k for k, r in results.items() if not items[r["qid"]]["enwiki"]]
    titles = [items[r["qid"]]["enwiki"] for r in results.values() if items[r["qid"]]["enwiki"]]
    titles += [rows[k]["name"] for k in unmatched + no_article]
    with ui.get_status("Resolving Wikipedia titles..."):
        resolved = resolve_titles(titles)
        title_qids = {r["qid"] for t, r in resolved.items() if r["qid"] and not r["disambiguation"]}
        title_items = wikidata_by_qid(title_qids - set(items))
    anatomical = {**items, **title_items}

    def usable(r):
        return r and not r["missing"] and not r["disambiguation"] and r["qid"] in anatomical

    for k in unmatched:
        r = resolved.get(rows[k]["name"])
        if not usable(r):
            continue
        if r["redirected"]:
            results[k] = {"method": "wikipedia-redirect", "link": wiki_link(r)}
        else:
            results[k] = {"qid": r["qid"], "method": "wikipedia-title", "tied": []}

    for k in no_article:
        r = resolved.get(rows[k]["name"])
        # A same-titled page about a different item is a different topic: skip it.
        if usable(r) and (r["redirected"] or r["qid"] == results[k]["qid"]):
            results[k]["link"] = wiki_link(r)

    # 3. Write rows (fields only; review stays "unreviewed")
    report = {"methods": Counter(), "wikipedia": Counter(), "tied": [], "no_match": [], "by_system": {}}
    for k in todo:
        row = rows[k]
        for field in ("match", "wikidata", "ids", "description", "wikipedia", "alternatives"):
            row.pop(field, None)
        res = results.get(k)
        if not res:
            row["match"] = "none"
            report["no_match"].append(row["name"])
        elif res["method"] == "wikipedia-redirect":
            row["match"] = res["method"]
            row["wikipedia"] = res["link"]
        else:
            item = anatomical[res["qid"]]
            row["match"] = res["method"]
            row["wikidata"] = res["qid"]
            if item["ids"]:
                row["ids"] = dict(sorted(item["ids"].items()))
            if item["desc"]:
                row["description"] = item["desc"]
            if item["enwiki"]:
                r = resolved.get(item["enwiki"])
                row["wikipedia"] = wiki_link(r) if r and not r["missing"] else {"title": item["enwiki"], "kind": "article"}
            elif res.get("link"):
                row["wikipedia"] = res["link"]
            if res["tied"]:
                row["alternatives"] = res["tied"]
                report["tied"].append({"name": row["name"], "chosen": res["qid"], "alternatives": res["tied"]})
        row["review"] = "unreviewed"
        report["methods"][row["match"]] += 1
        report["wikipedia"][row.get("wikipedia", {}).get("kind", "none")] += 1

    systems = systems_by_key()
    per_system = defaultdict(Counter)
    for k, row in rows.items():
        for s in systems.get(k, ["(no node)"]):
            per_system[s]["structures"] += 1
            per_system[s]["wikidata"] += 1 if row.get("wikidata") else 0
            per_system[s]["article"] += 1 if row.get("wikipedia", {}).get("kind") == "article" else 0
            per_system[s]["redirect"] += 1 if row.get("wikipedia", {}).get("kind") == "redirect" else 0
            per_system[s]["section"] += 1 if row.get("wikipedia", {}).get("kind") == "section" else 0
    report["by_system"] = {s: dict(c) for s, c in sorted(per_system.items())}
    report["methods"] = dict(report["methods"])
    report["wikipedia"] = dict(report["wikipedia"])

    write_json(STRUCTURES_PATH, doc)
    write_json(REPORT_PATH, report)

    total = len(todo) or 1
    ui.print_summary("Matching", {
        "Matched": f"{len(todo) - len(report['no_match'])} / {len(todo)} ({100 * (len(todo) - len(report['no_match'])) // total}%)",
        "Wikipedia article": report["wikipedia"].get("article", 0),
        "Redirect (synonym)": report["wikipedia"].get("redirect", 0),
        "Section of article": report["wikipedia"].get("section", 0),
        "No Wikipedia": report["wikipedia"].get("none", 0),
        "Toss-ups": len(report["tied"]),
    })
    ui.print_info("Report:", os.path.relpath(REPORT_PATH, os.path.dirname(CURRENT_DIR)))
    return True


if __name__ == "__main__":
    sys.exit(0 if run_match(redo="--redo" in sys.argv) else 1)
