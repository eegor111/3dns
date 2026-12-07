"""
Fetch OpenStax Anatomy and Physiology 2e (ADR 0012) into public/data/text/openstax/.

- Fetches the pinned GitHub repository archive from openstax/osbooks-anatomy-physiology,
  caching both the resolved commit metadata and zipball under .temp/source_cache.
- Records exact commit SHA, commit date, source URL, and the dataset's CC BY-NC-SA 4.0
  licence (writing the upstream LICENSE verbatim into the bundle output folder).
- Outputs table of contents (toc.json), book author index (index.json), and one lazy-loadable
  JSON per section (sections/<module_id>.json) containing headings, paragraphs, notes, lists,
  tables, equations, exercises, figure titles/captions (no images yet), and section glossary.

Usage: npm run openstax
       npm run openstax -- --refresh   (re-check GitHub main branch HEAD)
"""
import argparse
import json
import os
import re
import sys
import urllib.request
import zipfile
import xml.etree.ElementTree as ET
from datetime import date

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))
for p in (ROOT_DIR, CURRENT_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from pipeline import ui  # noqa: E402
from pipeline.lib.wiki_client import CACHE_DIR, USER_AGENT  # noqa: E402

REPO_SLUG = "openstax/osbooks-anatomy-physiology"
REPO_URL = f"https://github.com/{REPO_SLUG}"
BOOK_PAGE_URL = "https://openstax.org/details/books/anatomy-and-physiology-2e"
COMMITS_API_URL = f"https://api.github.com/repos/{REPO_SLUG}/commits/main"
COLLECTION_REL = "collections/anatomy-and-physiology-2e.collection.xml"
LICENSE_REL = "LICENSE"

OUT_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "openstax", "data")
SECTIONS_DIR = os.path.join(OUT_DIR, "sections")
HEAD_CACHE_PATH = os.path.join(CACHE_DIR, "openstax-head.json")

CNXML_NS = "http://cnx.rice.edu/cnxml"
COL_NS = "http://cnx.rice.edu/collxml"
MD_NS = "http://cnx.rice.edu/mdml"
MML_NS = "http://www.w3.org/1998/Math/MathML"
NS_MAP = {"c": CNXML_NS, "col": COL_NS, "md": MD_NS, "m": MML_NS}

DEFAULT_LICENCE = "CC-BY-NC-SA-4.0"
DEFAULT_LICENCE_NAME = "Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International"
DEFAULT_LICENCE_URL = "https://creativecommons.org/licenses/by-nc-sa/4.0/"


def local_name(elem):
    """Return local XML tag name without namespace URI."""
    return elem.tag.split("}", 1)[-1]


def write_utf8_json(path, data):
    """Write deterministic readable UTF-8 JSON with Unix line endings."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")


def collapse_ws(text):
    """Collapse XML formatting newlines/tabs/spaces while preserving explicit line breaks."""
    lines = [re.sub(r"[ \t\r\f\v]+", " ", ln).strip() for ln in text.split("\n")]
    return "\n".join(ln for ln in lines if ln).strip()


def http_get_bytes(url):
    """Fetch raw bytes using the shared pipeline User-Agent."""
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.read()


def resolve_head(refresh=False):
    """Resolve and cache the upstream main branch commit SHA and commit date."""
    if not refresh and os.path.exists(HEAD_CACHE_PATH):
        with open(HEAD_CACHE_PATH, encoding="utf-8") as f:
            return json.load(f)

    payload = json.loads(http_get_bytes(COMMITS_API_URL).decode("utf-8"))
    info = {
        "repo": REPO_SLUG,
        "branch": "main",
        "sha": payload["sha"],
        "date": payload["commit"]["committer"]["date"],
    }
    os.makedirs(CACHE_DIR, exist_ok=True)
    write_utf8_json(HEAD_CACHE_PATH, info)
    return info


def ensure_archive(sha):
    """Return local path to the cached GitHub archive zipball for commit SHA."""
    os.makedirs(CACHE_DIR, exist_ok=True)
    zip_path = os.path.join(CACHE_DIR, f"openstax-{sha}.zip")
    if os.path.exists(zip_path):
        return zip_path

    url = f"{REPO_URL}/archive/{sha}.zip"
    tmp_path = zip_path + ".part"
    data = http_get_bytes(url)
    with open(tmp_path, "wb") as f:
        f.write(data)
    os.replace(tmp_path, zip_path)
    return zip_path


def extract_math_text(elem):
    """Render minimal readable text from a MathML element."""
    tag = local_name(elem)
    if tag == "mfrac" and len(elem) >= 2:
        return f"({extract_math_text(elem[0])})/({extract_math_text(elem[1])})"
    if tag == "msup" and len(elem) >= 2:
        return f"{extract_math_text(elem[0])}^{extract_math_text(elem[1])}"
    if tag == "msub" and len(elem) >= 2:
        return f"{extract_math_text(elem[0])}{extract_math_text(elem[1])}"

    parts = [re.sub(r"\s+", " ", elem.text)] if elem.text else []
    for child in elem:
        parts.append(extract_math_text(child))
        if child.tail:
            parts.append(re.sub(r"\s+", " ", child.tail))
    return "".join(parts).strip()


def extract_inline_text(elem, target_labels=None):
    """Extract clean inline text from a CNXML element, resolving empty figure/table cross-links."""
    parts = []
    if elem.text:
        parts.append(re.sub(r"\s+", " ", elem.text))

    for child in elem:
        tag = local_name(child)
        if tag == "newline":
            parts.append("\n")
        elif tag == "math":
            parts.append(extract_math_text(child))
        elif tag == "link":
            inner = extract_inline_text(child, target_labels)
            if not inner and target_labels:
                inner = target_labels.get(child.attrib.get("target-id", ""), "")
            parts.append(inner)
        elif tag == "media":
            pass
        else:
            parts.append(extract_inline_text(child, target_labels))

        if child.tail:
            parts.append(re.sub(r"\s+", " ", child.tail))

    return collapse_ws("".join(parts))


def parse_collection(col_bytes):
    """Parse collection.xml metadata and unit/chapter/module spine order."""
    root = ET.fromstring(col_bytes)
    title = (root.findtext("./col:metadata/md:title", "", NS_MAP) or "Anatomy and Physiology 2e").strip()
    uuid = (root.findtext("./col:metadata/md:uuid", "", NS_MAP) or "").strip()
    lic_el = root.find("./col:metadata/md:license", NS_MAP)
    licence_name = (lic_el.text or DEFAULT_LICENCE_NAME).strip() if lic_el is not None else DEFAULT_LICENCE_NAME
    licence_url = (lic_el.attrib.get("url") or DEFAULT_LICENCE_URL).strip() if lic_el is not None else DEFAULT_LICENCE_URL

    front_modules = [m.attrib["document"] for m in root.findall("./col:content/col:module", NS_MAP)]
    units = []
    chapter_num = 0
    for unit_idx, unit_el in enumerate(root.findall("./col:content/col:subcollection", NS_MAP), 1):
        unit_title = (unit_el.findtext("./md:title", "", NS_MAP) or "").strip()
        chapters = []
        for ch_el in unit_el.findall("./col:content/col:subcollection", NS_MAP):
            chapter_num += 1
            ch_title = (ch_el.findtext("./md:title", "", NS_MAP) or "").strip()
            mod_ids = [m.attrib["document"] for m in ch_el.findall("./col:content/col:module", NS_MAP)]
            chapters.append({
                "number": chapter_num,
                "title": ch_title,
                "moduleIds": mod_ids,
            })
        units.append({
            "number": unit_idx,
            "title": unit_title,
            "chapters": chapters,
        })

    return {
        "title": title,
        "uuid": uuid,
        "licenceName": licence_name,
        "licenceUrl": licence_url,
        "frontModuleIds": front_modules,
        "units": units,
    }


def collect_target_labels(chapter_modules, roots_by_id):
    """Assign OpenStax chapter-wide Figure/Table labels (`Figure C.N`, `Table C.N`) in reading order."""
    labels = {}
    for ch in chapter_modules:
        ch_num = ch["number"]
        fig_n = 0
        tbl_n = 0
        for mod_id in ch["moduleIds"]:
            doc = roots_by_id[mod_id]
            for fig in doc.findall(".//c:figure", NS_MAP):
                cls = (fig.attrib.get("class") or "").split()
                fid = fig.attrib.get("id")
                if "splash" in cls or "unnumbered" in cls or not fid:
                    continue
                fig_n += 1
                labels[fid] = f"Figure {ch_num}.{fig_n}"
            for tbl in doc.findall(".//c:table", NS_MAP):
                cls = (tbl.attrib.get("class") or "").split()
                tid = tbl.attrib.get("id")
                if "unnumbered" in cls or not tid:
                    continue
                tbl_n += 1
                labels[tid] = f"Table {ch_num}.{tbl_n}"
            for sec in doc.findall(".//c:section", NS_MAP):
                sid = sec.attrib.get("id")
                stitle = sec.find("c:title", NS_MAP)
                if sid and stitle is not None:
                    labels.setdefault(sid, extract_inline_text(stitle))
    return labels


def parse_figure(elem, target_labels):
    """Extract figure metadata/title/caption without binary media."""
    fid = elem.attrib.get("id")
    fig_title_el = elem.find("c:title", NS_MAP)
    cap_el = elem.find("c:caption", NS_MAP)
    media_el = elem.find("c:media", NS_MAP)

    title = extract_inline_text(fig_title_el, target_labels) if fig_title_el is not None else ""
    caption = extract_inline_text(cap_el, target_labels) if cap_el is not None else ""
    alt = collapse_ws(media_el.attrib.get("alt", "")) if media_el is not None else ""
    label = target_labels.get(fid, "") if fid else ""

    block = {"type": "figure"}
    if fid:
        block["id"] = fid
    if label:
        block["label"] = label
    if title:
        block["title"] = title
    if caption:
        block["caption"] = caption
    if alt and alt != caption:
        block["alt"] = alt
    return block


def parse_list(elem, target_labels, section_class=None):
    """Extract ordered/bulleted list block."""
    title_el = elem.find("c:title", NS_MAP)
    items = [
        extract_inline_text(it, target_labels)
        for it in elem.findall("c:item", NS_MAP)
    ]
    items = [it for it in items if it]
    if not items:
        return None
    block = {
        "type": "list",
        "listType": elem.attrib.get("list-type", "bulleted"),
        "items": items,
    }
    if title_el is not None:
        t = extract_inline_text(title_el, target_labels)
        if t:
            block["title"] = t
    if section_class:
        block["sectionClass"] = section_class
    return block


def parse_table(elem, target_labels, section_class=None):
    """Extract rows and header count from a CNXML CALS table."""
    cap_el = elem.find("c:caption", NS_MAP)
    tgroup = elem.find("c:tgroup", NS_MAP)
    rows = []
    header_rows = 0
    if tgroup is not None:
        thead = tgroup.find("c:thead", NS_MAP)
        if thead is not None:
            for r in thead.findall("c:row", NS_MAP):
                rows.append([extract_inline_text(e, target_labels) for e in r.findall("c:entry", NS_MAP)])
            header_rows = len(rows)
        tbody = tgroup.find("c:tbody", NS_MAP)
        if tbody is not None:
            for r in tbody.findall("c:row", NS_MAP):
                rows.append([extract_inline_text(e, target_labels) for e in r.findall("c:entry", NS_MAP)])

    if not rows:
        return None
    block = {"type": "table", "rows": rows}
    if elem.attrib.get("id"):
        block["id"] = elem.attrib["id"]
    if elem.attrib.get("id") in target_labels:
        block["label"] = target_labels[elem.attrib["id"]]
    if header_rows:
        block["headerRowCount"] = header_rows
    if cap_el is not None:
        c = extract_inline_text(cap_el, target_labels)
        if c:
            block["caption"] = c
    if section_class:
        block["sectionClass"] = section_class
    return block


def parse_exercise(elem, target_labels, section_class=None):
    """Extract problem and optional solution from an exercise element."""
    prob_el = elem.find("c:problem", NS_MAP)
    sol_el = elem.find("c:solution", NS_MAP)
    problem_blocks = []
    if prob_el is not None:
        parse_container(prob_el, heading_level=1, section_class=None, target_labels=target_labels, out_blocks=problem_blocks)

    solution_blocks = []
    if sol_el is not None:
        parse_container(sol_el, heading_level=1, section_class=None, target_labels=target_labels, out_blocks=solution_blocks)

    if not problem_blocks and not solution_blocks:
        return None
    block = {"type": "exercise", "problem": problem_blocks}
    if elem.attrib.get("id"):
        block["id"] = elem.attrib["id"]
    if solution_blocks:
        block["solution"] = solution_blocks
    if section_class:
        block["sectionClass"] = section_class
    return block


def parse_note(elem, heading_level, target_labels, section_class=None):
    """Extract a pedagogical callout note with optional title and inner blocks."""
    title_el = elem.find("c:title", NS_MAP)
    inner = []
    parse_container(elem, heading_level, section_class=None, target_labels=target_labels, out_blocks=inner)
    if not inner and title_el is None:
        return None
    block = {"type": "note", "blocks": inner}
    if elem.attrib.get("class"):
        block["noteClass"] = elem.attrib["class"]
    if title_el is not None:
        t = extract_inline_text(title_el, target_labels)
        if t:
            block["title"] = t
    if section_class:
        block["sectionClass"] = section_class
    return block


def parse_container(container, heading_level, section_class, target_labels, out_blocks):
    """Recursively convert CNXML section/note/content children into ordered blocks."""
    for child in container:
        tag = local_name(child)
        if tag in ("title", "label"):
            continue
        if tag == "section":
            sec_cls = child.attrib.get("class") or section_class
            title_el = child.find("c:title", NS_MAP)
            if title_el is not None:
                heading = extract_inline_text(title_el, target_labels)
                if heading:
                    b = {"type": "heading", "level": heading_level, "text": heading}
                    if sec_cls:
                        b["sectionClass"] = sec_cls
                    out_blocks.append(b)
            parse_container(child, heading_level + 1, sec_cls, target_labels, out_blocks)
        elif tag == "para":
            text = extract_inline_text(child, target_labels)
            if text:
                b = {"type": "paragraph", "text": text}
                if section_class:
                    b["sectionClass"] = section_class
                out_blocks.append(b)
        elif tag == "figure":
            out_blocks.append(parse_figure(child, target_labels))
        elif tag == "note":
            b = parse_note(child, heading_level, target_labels, section_class)
            if b:
                out_blocks.append(b)
        elif tag == "list":
            b = parse_list(child, target_labels, section_class)
            if b:
                out_blocks.append(b)
        elif tag == "table":
            b = parse_table(child, target_labels, section_class)
            if b:
                out_blocks.append(b)
        elif tag == "equation":
            text = extract_inline_text(child, target_labels)
            if text:
                b = {"type": "equation", "text": text}
                if section_class:
                    b["sectionClass"] = section_class
                out_blocks.append(b)
        elif tag == "exercise":
            b = parse_exercise(child, target_labels, section_class)
            if b:
                out_blocks.append(b)


def parse_module(doc_root, mod_meta, head_info, collection_meta, target_labels, retrieved_date):
    """Build structured section payload plus extracted inline terms and glossary entries."""
    doc_title_el = doc_root.find("c:title", NS_MAP)
    title = extract_inline_text(doc_title_el, target_labels) if doc_title_el is not None else mod_meta["id"]
    uuid = (doc_root.findtext("./c:metadata/md:uuid", "", NS_MAP) or "").strip()

    abstract_el = doc_root.find("./c:metadata/md:abstract", NS_MAP)
    objectives = []
    if abstract_el is not None:
        parse_container(abstract_el, 1, None, target_labels, objectives)

    content_el = doc_root.find("c:content", NS_MAP)
    blocks = []
    if content_el is not None:
        parse_container(content_el, 1, None, target_labels, blocks)

    inline_terms = []
    if content_el is not None:
        for t in content_el.findall(".//c:term", NS_MAP):
            term_str = extract_inline_text(t, target_labels)
            if term_str:
                inline_terms.append(term_str)

    glossary = []
    glossary_el = doc_root.find("c:glossary", NS_MAP)
    if glossary_el is not None:
        for def_el in glossary_el.findall("c:definition", NS_MAP):
            term_el = def_el.find("c:term", NS_MAP)
            meaning_el = def_el.find("c:meaning", NS_MAP)
            term_str = extract_inline_text(term_el, target_labels) if term_el is not None else ""
            meaning_str = extract_inline_text(meaning_el, target_labels) if meaning_el is not None else ""
            if term_str:
                glossary.append({"term": term_str, "meaning": meaning_str})

    section_doc = {
        "id": mod_meta["id"],
        "number": mod_meta["number"],
        "kind": mod_meta["kind"],
        "title": title,
        "unit": mod_meta["unit"],
        "chapter": mod_meta["chapter"],
        "source": {
            "repo": REPO_SLUG,
            "repoUrl": REPO_URL,
            "bookUrl": BOOK_PAGE_URL,
            "file": f"modules/{mod_meta['id']}/index.cnxml",
            "commit": head_info["sha"],
            "commitDate": head_info["date"],
            "uuid": uuid,
            "retrieved": retrieved_date,
        },
        "licence": DEFAULT_LICENCE,
        "licenceName": collection_meta["licenceName"],
        "licenceUrl": collection_meta["licenceUrl"],
        "attribution": (
            f"Access for free at {BOOK_PAGE_URL} — "
            f"OpenStax {collection_meta['title']} (Rice University), {DEFAULT_LICENCE}."
        ),
        "objectives": objectives,
        "blocks": blocks,
        "glossary": glossary,
    }
    return section_doc, inline_terms


def add_index_term(index_map, raw_term, mod_id, meaning=None, prefer_display=False):
    """Accumulate an author-tagged term occurrence or glossary meaning into the index map."""
    clean = collapse_ws(raw_term)
    if not clean:
        return
    key = clean.lower()
    entry = index_map.get(key)
    if entry is None:
        entry = {"term": clean, "sections": [], "meanings": []}
        index_map[key] = entry
    elif prefer_display:
        entry["term"] = clean

    if mod_id not in entry["sections"]:
        entry["sections"].append(mod_id)
    if meaning:
        pair = {"section": mod_id, "text": meaning}
        if pair not in entry["meanings"]:
            entry["meanings"].append(pair)


def run_fetch(refresh=False):
    """Fetch OpenStax A&P 2e from GitHub, extract TOC/sections/index, and write bundle outputs."""
    with ui.get_status("Resolving openstax/osbooks-anatomy-physiology commit..."):
        head_info = resolve_head(refresh=refresh)

    ui.print_step(f"Fetching {REPO_SLUG} @ {head_info['sha'][:12]}...")
    with ui.get_status("Downloading / loading cached archive from .temp/source_cache..."):
        zip_path = ensure_archive(head_info["sha"])

    today = date.today().isoformat()
    with zipfile.ZipFile(zip_path) as zf:
        prefix = zf.namelist()[0].split("/")[0] + "/"
        col_meta = parse_collection(zf.read(prefix + COLLECTION_REL))
        license_text = zf.read(prefix + LICENSE_REL).decode("utf-8")

        all_mod_ids = list(col_meta["frontModuleIds"])
        for unit in col_meta["units"]:
            for ch in unit["chapters"]:
                all_mod_ids.extend(ch["moduleIds"])

        roots_by_id = {
            mod_id: ET.fromstring(zf.read(prefix + f"modules/{mod_id}/index.cnxml"))
            for mod_id in all_mod_ids
        }

    all_chapters = [ch for unit in col_meta["units"] for ch in unit["chapters"]]
    target_labels = collect_target_labels(all_chapters, roots_by_id)

    section_metas = []
    for mod_id in col_meta["frontModuleIds"]:
        section_metas.append({
            "id": mod_id,
            "number": "0",
            "kind": "preface",
            "unit": None,
            "chapter": None,
        })

    for unit in col_meta["units"]:
        for ch in unit["chapters"]:
            sec_num = 0
            for mod_id in ch["moduleIds"]:
                doc_cls = roots_by_id[mod_id].attrib.get("class")
                if doc_cls == "introduction":
                    number = f"{ch['number']}.0"
                    kind = "intro"
                else:
                    sec_num += 1
                    number = f"{ch['number']}.{sec_num}"
                    kind = "section"
                section_metas.append({
                    "id": mod_id,
                    "number": number,
                    "kind": kind,
                    "unit": {"number": unit["number"], "title": unit["title"]},
                    "chapter": {"number": ch["number"], "title": ch["title"]},
                })

    os.makedirs(SECTIONS_DIR, exist_ok=True)
    for stale in os.listdir(SECTIONS_DIR):
        if stale.endswith(".json"):
            os.remove(os.path.join(SECTIONS_DIR, stale))

    sections_by_id = {}
    index_map = {}

    with ui.get_status(f"Parsing {len(section_metas)} OpenStax modules..."):
        for meta in section_metas:
            mod_id = meta["id"]
            section_doc, inline_terms = parse_module(
                roots_by_id[mod_id], meta, head_info, col_meta, target_labels, today
            )
            write_utf8_json(os.path.join(SECTIONS_DIR, f"{mod_id}.json"), section_doc)

            sections_by_id[mod_id] = {
                "id": mod_id,
                "number": meta["number"],
                "kind": meta["kind"],
                "title": section_doc["title"],
                "file": f"sections/{mod_id}.json",
                "uuid": section_doc["source"]["uuid"],
            }
            for item in section_doc["glossary"]:
                add_index_term(index_map, item["term"], mod_id, meaning=item["meaning"], prefer_display=True)
            for term_str in inline_terms:
                add_index_term(index_map, term_str, mod_id, prefer_display=False)

    toc_units = []
    for unit in col_meta["units"]:
        toc_chapters = []
        for ch in unit["chapters"]:
            toc_chapters.append({
                "number": ch["number"],
                "title": ch["title"],
                "sections": [sections_by_id[mid] for mid in ch["moduleIds"]],
            })
        toc_units.append({
            "number": unit["number"],
            "title": unit["title"],
            "chapters": toc_chapters,
        })

    bundle_provenance = {
        "about": (
            "Adapted OpenStax Anatomy and Physiology 2e data bundle extracted from GitHub CNXML sources "
            "by .zanatomy_import/fetch_openstax.py. Follows the dataset's CC BY-NC-SA 4.0 licence."
        ),
        "title": col_meta["title"],
        "repo": REPO_SLUG,
        "repoUrl": REPO_URL,
        "bookUrl": BOOK_PAGE_URL,
        "commit": head_info["sha"],
        "commitDate": head_info["date"],
        "collectionUuid": col_meta["uuid"],
        "retrieved": today,
        "licence": DEFAULT_LICENCE,
        "licenceName": col_meta["licenceName"],
        "licenceUrl": col_meta["licenceUrl"],
        "licenceFile": "LICENSE",
        "attribution": (
            f"Access for free at {BOOK_PAGE_URL} — "
            f"OpenStax {col_meta['title']} (Rice University), {DEFAULT_LICENCE}."
        ),
    }

    with open(os.path.join(OUT_DIR, "LICENSE"), "w", encoding="utf-8", newline="\n") as f:
        f.write(license_text.replace("\r\n", "\n"))

    toc_doc = {
        **bundle_provenance,
        "preface": [sections_by_id[mid] for mid in col_meta["frontModuleIds"]],
        "units": toc_units,
    }
    write_utf8_json(os.path.join(OUT_DIR, "toc.json"), toc_doc)

    index_entries = {}
    for key in sorted(index_map):
        rec = index_map[key]
        out_entry = {"term": rec["term"], "sections": rec["sections"]}
        if rec["meanings"]:
            out_entry["meanings"] = rec["meanings"]
        index_entries[key] = out_entry

    index_doc = {
        **bundle_provenance,
        "about": (
            "Author-tagged term index (from <glossary> and inline <term> tags) for OpenStax "
            "Anatomy and Physiology 2e. Generated by .zanatomy_import/fetch_openstax.py."
        ),
        "terms": index_entries,
    }
    write_utf8_json(os.path.join(OUT_DIR, "index.json"), index_doc)

    ui.print_summary("OpenStax A&P 2e", {
        "Commit": f"{head_info['sha'][:12]} ({head_info['date'][:10]})",
        "Units": len(toc_units),
        "Chapters": len(all_chapters),
        "Sections / modules": len(section_metas),
        "Index terms": len(index_entries),
        "Output": os.path.relpath(OUT_DIR, ROOT_DIR),
    })
    return True


def main():
    parser = argparse.ArgumentParser(description="Fetch OpenStax Anatomy and Physiology 2e from GitHub.")
    parser.add_argument("--refresh", action="store_true", help="Re-query GitHub for latest main commit.")
    args = parser.parse_args()
    return 0 if run_fetch(refresh=args.refresh) else 1


if __name__ == "__main__":
    sys.exit(main())
