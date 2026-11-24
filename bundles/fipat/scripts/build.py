"""
Build the FIPAT anatomical terminology trees (TA2 v2.07 and TNA five chapters) and a deterministic
crosswalk linking overlapping TA2 and TNA identifiers to one canonical key.

Why:
    3DNS anchors every dataset onto official FIPAT identifiers instead of inventing custom IDs:
    TNA:<uid> (IFAA's persistent TAH UID) for the nervous system and sense organs, and TA2:<id>
    for the rest of the body (including brain vessels). Keeping TA2 and TNA in separate unaltered
    tree files respects their CC BY-ND 4.0 licence (format conversion only), while aliases.json
    maps overlapping IDs between the two lists at O(1) lookup cost.

How:
    1. Parse TA2 v2.07 terms and notes from the cached TA2Viewer JS bundle into ta2_tree.json,
       preserving all 6 roots (tagging the 95 vocabulary terms as kind="term" and body structures
       as kind="structure").
    2. Parse TNA's five chapters (CNS, PNS, Sensory organs from .txt + .htm; Cerebrospinal arteries
       and veins from .htm) into tna_tree.json, enriching entries with FMA and TA98 references and
       tagging cytology/cell-type rows as kind="cell" without removing them from the tree.
    3. Build a deterministic two-pass crosswalk (bundles/fipat/maps/crosswalk.tsv -> aliases.json):
       - TA2 Nervous System (5363) and Sense Organs (6729) -> canonical TNA:<uid>
       - TNA Cerebrospinal Arteries (10381) and Veins (10382) -> canonical TA2:<id> (Cardiovascular)
       Ambiguous ties are never guessed; they are logged in reports/unmatched_crosswalk.tsv.
    4. Bake the resolved canonical key onto every tree node so runtime hover and selection are O(1),
       and write counts to bundles/fipat/reports/build_report.json.

Requires: fetch.py (the 9 pinned source files in .temp/source_cache/fipat/2026-11-18/).

Sources:
    - TA2 v2.07 (ta2viewer.openanatomy.org, Open Anatomy Project / IFAA, CC BY-ND 4.0)
    - TNA partonomy tables (ifaa.unifr.ch, IFAA/FIPAT, CC BY-ND 4.0)
    - Optional hand-made overrides: bundles/fipat/inputs/crosswalk_overrides.tsv

Outputs:
    - public/data/fipat/ta2_tree.json
    - public/data/fipat/tna_tree.json
    - public/data/fipat/aliases.json
    - bundles/fipat/maps/crosswalk.tsv
    - bundles/fipat/reports/build_report.json
    - bundles/fipat/reports/unmatched_crosswalk.tsv

Usage: python bundles/fipat/scripts/build.py
"""
import csv
import functools
import html as html_lib
import importlib.util
import json
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))


def _load_local_fetch():
    """Load this bundle's fetch.py by path so it never collides with other bundles' fetch modules."""
    spec = importlib.util.spec_from_file_location("_fipat_fetch", os.path.join(HERE, "fetch.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_fetch_mod = _load_local_fetch()
CACHE_DIR = _fetch_mod.CACHE_DIR
VERSION = _fetch_mod.VERSION

OUT_DATA_DIR = os.path.join(ROOT_DIR, "public", "data", "fipat")
MAPS_DIR = os.path.join(BUNDLE_DIR, "maps")
REPORTS_DIR = os.path.join(BUNDLE_DIR, "reports")
OVERRIDES_PATH = os.path.join(BUNDLE_DIR, "inputs", "crosswalk_overrides.tsv")

TA2_OUT_PATH = os.path.join(OUT_DATA_DIR, "ta2_tree.json")
TNA_OUT_PATH = os.path.join(OUT_DATA_DIR, "tna_tree.json")
ALIASES_OUT_PATH = os.path.join(OUT_DATA_DIR, "aliases.json")
CROSSWALK_TSV_PATH = os.path.join(MAPS_DIR, "crosswalk.tsv")
REPORT_JSON_PATH = os.path.join(REPORTS_DIR, "build_report.json")
UNMATCHED_TSV_PATH = os.path.join(REPORTS_DIR, "unmatched_crosswalk.tsv")

TA2_BODY_ROOT_ID = 96
TA2_CARDIO_ROOT_ID = 3891
TA2_NERVOUS_ROOT_ID = 5363
TA2_SENSE_ROOT_ID = 6729

STEP = {
    "name": "fipat-build",
    "requires": ["fipat-fetch"],
    "sources": {
        "cache_dir": CACHE_DIR,
        "overrides": OVERRIDES_PATH,
    },
    "outputs": {
        "ta2_tree": TA2_OUT_PATH,
        "tna_tree": TNA_OUT_PATH,
        "aliases": ALIASES_OUT_PATH,
        "crosswalk_tsv": CROSSWALK_TSV_PATH,
        "build_report": REPORT_JSON_PATH,
        "unmatched_tsv": UNMATCHED_TSV_PATH,
    },
}

# Cytology / cell-type detection for TNA rows (kept in tna_tree.json, tagged kind="cell").
# Tissue layers / strata / clusters / columns are places (kind="structure"), not individual cells.
CELL_WORD_RE = re.compile(
    r"\b("
    r"cell|cells|neuron|neurons|motoneuron|motoneurons|interneuron|interneurons|"
    r"neurocyte|neurocytes|gliocyte|gliocytes|astrocyte|astrocytes|"
    r"oligodendrocyte|oligodendrocytes|microglia|microgliocyte|microgliocytes|"
    r"ependymocyte|ependymocytes|epitheliocyte|epitheliocytes|"
    r"neurolemocyte|neurolemocytes|lemmocyte|lemmocytes|schwann|"
    r"tanycyte|tanycytes|pituicyte|pituicytes|pinealocyte|pinealocytes|"
    r"melanocyte|melanocytes|fibrocyte|fibrocytes|fibroblast|fibroblasts|"
    r"macrophage|macrophages|endotheliocyte|endotheliocytes|pericyte|pericytes|"
    r"myocyte|myocytes|chondrocyte|chondrocytes|osteocyte|osteocytes|"
    r"photoreceptor|photoreceptors|mechanoreceptor|mechanoreceptors|"
    r"chemoreceptor|chemoreceptors|thermoreceptor|thermoreceptors|"
    r"nociceptor|nociceptors|baroreceptor|baroreceptors|"
    r"rod|rods|cone|cones|"
    r"synapse|synapses|synaptic|axon|axons|dendrite|dendrites|"
    r"perikaryon|soma|bouton|boutons|neuropil|myelin|axolemma|axoplasm|"
    r"neurofilament|neurotubule|cilium|cilia|microvillus|microvilli|"
    r"stereocilium|stereocilia|kinocilium|kinocilia|disc|discs"
    r")\b|"
    r"cytus\b|cyti\b|cellula\b|cellulae\b|neuronum\b|neurona\b|"
    r"synapsis\b|synapses\b|axonum\b|dendritum\b",
    re.I,
)

# Head-noun patterns that indicate a macroscopic/histological place (layer, zone, cluster) rather than a cell.
PLACE_HEAD_RE = re.compile(
    r"\b("
    r"layer|layers|stratum|strata|zone|zones|zona|sheath|sheaths|"
    r"cluster|clusters|island|islands|column|columns|sheet|sheets|"
    r"band|bands|lamina|laminae|epithelium|membrane|membranes|"
    r"tract|tracts|fasciculus|fasciculi|bundle|bundles|pathway|pathways|"
    r"fibre|fibres|fiber|fibers|nerve|nerves|root|roots|plexus|ganglion|ganglia|"
    r"nucleus|nuclei|body|bodies|organ|organs|gland|glands|sinus|cavity|space|"
    r"canal|duct|ducts|sac|sacs|pouch|groove|sulcus|gyrus|lobe|lobule|cortex|"
    r"medulla|capsule|wall|floor|roof|margin|border|region|area|part|division|"
    r"vessel|artery|vein|capillary|barrier|junction|cleft|groove|fossa|foramen"
    r")\b",
    re.I,
)

STOP_WORDS = {
    "of", "the", "and", "or", "in", "to", "for", "with", "at", "by", "from", "on", "a", "an",
    "et", "in", "ad", "cum", "de", "ex", "per",
}

US_UK_WORDS = {
    "fibres": "fibers",
    "fibre": "fiber",
    "grey": "gray",
    "centres": "centers",
    "centre": "center",
    "epiphysial": "epiphyseal",
    "bony": "osseous",
    "subarachnoidal": "subarachnoid",
    "anorectal": "rectal",
    "neuroglial": "glial",
    "subdivision": "part",
    "division": "part",
    "disc": "disk",
    "discs": "disks",
    "foetal": "fetal",
    "colour": "color",
    "humour": "humor",
    "tumour": "tumor",
    "neurone": "neuron",
    "neurones": "neurons",
}

US_UK_PREFIXES = [
    (re.compile(r"\boesophag"), "esophag"),
    (re.compile(r"\bhaem"), "hem"),
    (re.compile(r"\bpaed"), "ped"),
    (re.compile(r"\bmamill"), "mammill"),
    (re.compile(r"\banaesthe"), "anesthe"),
    (re.compile(r"\bnervous plexus\b"), "plexus"),
]

PLURAL_WORDS = {
    "nerves": "nerve",
    "ganglia": "ganglion",
    "nuclei": "nucleus",
    "tracts": "tract",
    "fibers": "fiber",
    "branches": "branch",
    "glands": "gland",
    "ducts": "duct",
    "papillae": "papilla",
    "arteries": "artery",
    "veins": "vein",
    "sinuses": "sinus",
    "plexuses": "plexus",
    "gyri": "gyrus",
    "sulci": "sulcus",
    "laminae": "lamina",
    "strata": "stratum",
    "fasciculi": "fasciculus",
    "funiculi": "funiculus",
    "peduncles": "peduncle",
    "colliculi": "colliculus",
    "ventricles": "ventricle",
    "cisterns": "cistern",
    "roots": "root",
    "divisions": "division",
    "parts": "part",
    "rami": "ramus",
    "nervi": "nervus",
    "arteriae": "arteria",
    "venae": "vena",
    "fibrae": "fibra",
    "spaces": "space",
    "canals": "canal",
    "layers": "layer",
    "membranes": "membrane",
    "sheaths": "sheath",
    "muscles": "muscle",
    "bones": "bone",
    "cartilages": "cartilage",
    "ligaments": "ligament",
    "tendons": "tendon",
    "vessels": "vessel",
    "cells": "cell",
    "neurons": "neuron",
}

NORM_PARENS_RE = re.compile(r"\s*\((?:pair|par|inconstant|var\.?)\)\s*", re.I)
NORM_DASH_RE = re.compile(r"[-–—/]")
NORM_PUNCT_RE = re.compile(r"[.,:'\"!?]")
NORM_SPACE_RE = re.compile(r"\s+")
US_UK_WORD_RE = re.compile(r"\b(" + "|".join(US_UK_WORDS) + r")\b")
PLURAL_WORD_RE = re.compile(r"\b(" + "|".join(PLURAL_WORDS) + r")\b")


def decode_js_single_quoted(raw):
    """Decode a single-quoted JavaScript string literal into plain text."""
    out = []
    i = 0
    n = len(raw)
    while i < n:
        ch = raw[i]
        if ch == "\\" and i + 1 < n:
            nxt = raw[i + 1]
            if nxt == "u" and i + 5 < n:
                out.append(chr(int(raw[i + 2 : i + 6], 16)))
                i += 6
                continue
            if nxt == "x" and i + 3 < n:
                out.append(chr(int(raw[i + 2 : i + 4], 16)))
                i += 4
                continue
            if nxt in ("'", '"', "\\", "/"):
                out.append(nxt)
                i += 2
                continue
            if nxt == "n":
                out.append("\n")
                i += 2
                continue
            if nxt == "r":
                out.append("\r")
                i += 2
                continue
            if nxt == "t":
                out.append("\t")
                i += 2
                continue
        out.append(ch)
        i += 1
    return "".join(out)


def load_ta2_raw():
    """Extract the embedded TA2 v2.07 terms and notes JSON arrays from cached ta2viewer_main.js."""
    js_path = os.path.join(CACHE_DIR, "ta2viewer_main.js")
    if not os.path.exists(js_path):
        raise SystemExit(f"Missing {js_path}. Run python bundles/fipat/scripts/fetch.py first.")
    with open(js_path, "r", encoding="utf-8", errors="replace") as f:
        js = f.read()
    blocks = []
    for m in re.finditer(r"JSON\.parse\('((?:\\.|[^'\\])*)'\)", js):
        if len(m.group(1)) > 1000:
            blocks.append(json.loads(decode_js_single_quoted(m.group(1))))
    if len(blocks) < 2:
        raise SystemExit("Could not locate TA2 terms and notes blocks inside ta2viewer_main.js.")
    return blocks[0], blocks[1]


def split_semicolon_terms(raw):
    """Split IFAA semicolon-separated synonyms into (primary, extras, paired, exemplar, inconstant)."""
    s = raw.replace("\xa0", " ").strip()
    inconstant = False
    if s.startswith("(") and s.endswith(")") and s.count("(") == s.count(")"):
        # Outer parentheses in TNA mark optional/inconstant or alternative spaces
        inner = s[1:-1].strip()
        if inner:
            s = inner
            inconstant = True
    exemplar = False
    if s.startswith("#"):
        exemplar = True
        s = s[1:].strip()

    paired = False
    cleaned_parts = []
    for part in s.split(";"):
        p = part.strip()
        if not p:
            continue
        if re.search(r"\((?:pair|par)\)", p, re.I):
            paired = True
            p = re.sub(r"\s*\((?:pair|par)\)\s*", " ", p, flags=re.I)
        if re.search(r"\((?:inconstant|var\.?)\)", p, re.I):
            inconstant = True
            p = re.sub(r"\s*\((?:inconstant|var\.?)\)\s*", " ", p, flags=re.I)
        p = re.sub(r"\s+", " ", p).strip()
        if p and p not in cleaned_parts:
            cleaned_parts.append(p)

    primary = cleaned_parts[0] if cleaned_parts else ""
    extras = cleaned_parts[1:] if len(cleaned_parts) > 1 else []
    return primary, extras, paired, exemplar, inconstant


def parse_tna_htm_metadata(htm_path):
    """Extract per-UID FMA IDs and TA98 codes from an IFAA TNA .htm file."""
    with open(htm_path, "r", encoding="utf-8", errors="replace") as f:
        text = f.read()
    meta = {}
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", text, re.S | re.I):
        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)
        if len(tds) < 7 or "Unit EN.htm" not in tds[2]:
            continue
        uid_m = re.search(r"TAH(\d+)\s+Unit\s+EN\.htm", tds[2])
        if not uid_m:
            continue
        uid = uid_m.group(1)
        fma_m = re.search(r"fma(\d+)", tds[0], re.I)
        fma = fma_m.group(1) if fma_m else ""
        ta_m = re.search(r"title=[\"']([^\"']*)[\"']", tds[1], re.I)
        ta98 = ""
        if ta_m:
            code_m = re.search(r"([A-Za-z]?\d+\.\d+\.\d+\.\d+)", ta_m.group(1))
            if code_m:
                code = code_m.group(1)
                ta98 = ("A" + code) if code[0].isdigit() else code.upper()
        cur = meta.setdefault(uid, {})
        if fma and not cur.get("fma"):
            cur["fma"] = fma
        if ta98 and not cur.get("ta98"):
            cur["ta98"] = ta98
    return meta


def parse_tna_txt_rows(txt_path, htm_meta, chapter):
    """Parse an IFAA P1F plain-text TNA table (CNS, PNS, Sensory) into ordered flat rows."""
    with open(txt_path, "r", encoding="utf-8-sig", errors="replace") as f:
        lines = f.read().splitlines()
    rows = []
    for line in lines:
        if not line.strip():
            continue
        parts = line.split("¦")
        if len(parts) != 5:
            continue
        uid, flag, indent, la_raw, en_raw = parts
        uid = uid.strip()
        flag = flag.strip()
        depth = len(indent) // 2
        la, la_alt, la_paired, la_ex, la_inc = split_semicolon_terms(la_raw)
        en, en_alt, en_paired, en_ex, en_inc = split_semicolon_terms(en_raw)
        ref = htm_meta.get(uid, {})
        rows.append({
            "uid": uid,
            "flag": flag,
            "depth": depth,
            "chapter": chapter,
            "en": en or la,
            "en_alt": en_alt,
            "la": la,
            "la_alt": la_alt,
            "paired": en_paired or la_paired,
            "exemplar": en_ex or la_ex,
            "inconstant": en_inc or la_inc,
            "fma": ref.get("fma", ""),
            "ta98": ref.get("ta98", ""),
        })
    return rows


def clean_htm_cell_text(td_html):
    """Strip HTML tags, icons, and IFAA 'P3 10 children' nav suffixes from a TNA HTML cell."""
    # Remove IFAA sublist navigation suffixes like "P3 10 children" or "P4 5 children"
    cleaned = re.sub(r"<img[^>]*>", "", td_html, flags=re.I)
    cleaned = re.sub(r"<[^>]+>", " ", cleaned)
    cleaned = html_lib.unescape(cleaned).replace("\xa0", " ")
    cleaned = re.sub(r"\bP\d+\s+\d+\s+children\b", "", cleaned)
    cleaned = re.sub(r"\bP\d+\s+1\s+child\b", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def parse_tna_htm_rows(htm_path, chapter):
    """Parse an IFAA P2F HTML TNA table (Cerebrospinal arteries or veins) into ordered flat rows."""
    with open(htm_path, "r", encoding="utf-8", errors="replace") as f:
        text = f.read()
    rows = []
    seen_uids = set()
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", text, re.S | re.I):
        tds = re.findall(r"<td[^>]*>(.*?)</td>", tr, re.S | re.I)
        if len(tds) < 7 or "Unit EN.htm" not in tds[2]:
            continue
        uid_m = re.search(r"TAH(\d+)\s+Unit\s+EN\.htm", tds[2])
        if not uid_m:
            continue
        uid = uid_m.group(1)
        depth_m = re.search(r'class=["\'](?:LA|EN)([a-z])["\']', tds[5])
        depth = (ord(depth_m.group(1)) - ord("a")) if depth_m else 0

        fma_m = re.search(r"fma(\d+)", tds[0], re.I)
        fma = fma_m.group(1) if fma_m else ""
        ta98 = ""
        ta_m = re.search(r"title=[\"']([^\"']*)[\"']", tds[1], re.I)
        if ta_m:
            code_m = re.search(r"([A-Za-z]?\d+\.\d+\.\d+\.\d+)", ta_m.group(1))
            if code_m:
                code = code_m.group(1)
                ta98 = ("A" + code) if code[0].isdigit() else code.upper()

        la_raw = clean_htm_cell_text(tds[5])
        en_raw = clean_htm_cell_text(tds[6])
        la, la_alt, la_paired, la_ex, la_inc = split_semicolon_terms(la_raw)
        en, en_alt, en_paired, en_ex, en_inc = split_semicolon_terms(en_raw)
        flag = "T" if (uid in seen_uids and not (en_ex or la_ex)) else "F"
        seen_uids.add(uid)
        rows.append({
            "uid": uid,
            "flag": flag,
            "depth": depth,
            "chapter": chapter,
            "en": en or la,
            "en_alt": en_alt,
            "la": la,
            "la_alt": la_alt,
            "paired": en_paired or la_paired,
            "exemplar": en_ex or la_ex,
            "inconstant": en_inc or la_inc,
            "fma": fma,
            "ta98": ta98,
        })
    return rows


def is_cell_row(row, parent_is_cell):
    """Decide whether a TNA row represents a cell type or subcellular part (kind='cell')."""
    en = row["en"]
    la = row["la"]
    # Head noun before "of" in English (e.g. "Purkinje cell layer" -> head contains "layer")
    en_head = re.split(r"\bof\b", en, maxsplit=1, flags=re.I)[0].strip()
    # Explicit histological layers/strata/nuclei/tracts/fibres are places, even if named after a cell
    if PLACE_HEAD_RE.search(en_head):
        # Exception: actual "synaptic ..." or "cell" directly as head ("stellate cell", "rod cell")
        # Only treat as place if the head itself ends with or explicitly is a place noun
        if re.search(
            r"\b(layer|layers|stratum|strata|zone|zones|sheath|sheaths|cluster|clusters|"
            r"island|islands|column|columns|sheet|sheets|band|bands|lamina|laminae|"
            r"epithelium|membrane|membranes|tract|tracts|fasciculus|fasciculi|bundle|bundles|"
            r"pathway|pathways|nerve|nerves|root|roots|plexus|ganglion|ganglia|nucleus|nuclei|"
            r"organ|organs|gland|glands|sinus|cavity|space|canal|duct|ducts|cortex|medulla|"
            r"capsule|region|area|part|division|vessel|artery|vein|barrier)\b",
            en_head,
            re.I,
        ):
            return False

    if parent_is_cell:
        # Children of a cell/exemplar cell (dendrite, axon, nucleus, receptor segment, synapse) stay cell
        return True

    if CELL_WORD_RE.search(en_head) or CELL_WORD_RE.search(la):
        # Avoid matching "nerve fibre" / "mossy fibre" / "white matter" as cells unless inside a cell
        if re.search(r"\b(fibre|fibres|fiber|fibers)\b", en_head, re.I) and not re.search(
            r"\b(axon|dendrite|neuron|cell|synapse|myelin)\b", en_head, re.I
        ):
            return False
        return True

    return False


def build_tna_chapter_tree(rows, uid_occurrence_counter):
    """Turn flat depth-indented TNA rows for one chapter into a nested tree, tagging kind='cell'."""
    roots = []
    stack = []  # list of (depth, node_dict, is_cell)

    for row in rows:
        depth = row["depth"]
        while stack and stack[-1][0] >= depth:
            stack.pop()
        parent_node = stack[-1][1] if stack else None
        parent_is_cell = stack[-1][2] if stack else False

        cell = is_cell_row(row, parent_is_cell)
        uid_str = f"TNA:{row['uid']}"
        uid_occurrence_counter[uid_str] += 1
        occ = uid_occurrence_counter[uid_str]

        node = {
            "id": uid_str if occ == 1 else f"{uid_str}#{occ}",
            "uid": uid_str,
            "key": uid_str,
            "kind": "cell" if cell else "structure",
            "en": row["en"],
            "la": row["la"],
        }
        syns = {}
        if row["en_alt"]:
            syns["en"] = row["en_alt"]
        if row["la_alt"]:
            syns["la"] = row["la_alt"]
        if syns:
            node["synonyms"] = syns
        if row["flag"] == "T":
            node["crossRef"] = True
        if row["exemplar"]:
            node["exemplar"] = True
        if row["paired"]:
            node["paired"] = True
        if row["inconstant"]:
            node["inconstant"] = True
        if row["fma"]:
            node["fma"] = row["fma"]
        if row["ta98"]:
            node["ta98"] = row["ta98"]
        if not parent_node:
            node["chapter"] = row["chapter"]

        if parent_node is not None:
            parent_node.setdefault("children", []).append(node)
        else:
            roots.append(node)

        stack.append((depth, node, cell))

    return roots


def build_ta2_tree(terms, notes):
    """Build the nested TA2 v2.07 tree preserving all 6 roots, US/UK spellings, and note links."""
    by_id = {}
    children_map = defaultdict(list)
    root_ids = []

    for t in terms:
        tid = t["id"]
        by_id[tid] = t
        parent = t.get("parent")
        if parent is None:
            root_ids.append(tid)
        else:
            children_map[parent].append(tid)

    # Mark everything under TA2:96 (corpus humanum) as kind="structure"; roots 1..95 as kind="term"
    body_ids = set()
    stack = [TA2_BODY_ROOT_ID]
    while stack:
        cur = stack.pop()
        if cur in body_ids or cur not in by_id:
            continue
        body_ids.add(cur)
        stack.extend(children_map.get(cur, []))

    def make_node(tid):
        t = by_id[tid]
        term = t.get("term") or {}
        en = term.get("en") or term.get("en_US") or term.get("en_GB") or term.get("la") or f"TA2:{tid}"
        en_gb = term.get("en_GB")
        la = term.get("la") or ""
        ta2_id = f"TA2:{tid}"
        node = {
            "id": ta2_id,
            "key": ta2_id,
            "kind": "structure" if tid in body_ids else "term",
            "en": en,
            "la": la,
        }
        if en_gb and en_gb != en:
            node["enGb"] = en_gb
        if t.get("level"):
            node["level"] = t["level"]
        if t.get("synonyms"):
            syns = {}
            if t["synonyms"].get("en"):
                syns["en"] = t["synonyms"]["en"]
            if t["synonyms"].get("la"):
                syns["la"] = t["synonyms"]["la"]
            if syns:
                node["synonyms"] = syns
        if t.get("related_terms"):
            node["related"] = t["related_terms"]
        if t.get("note_references"):
            node["notes"] = t["note_references"]
        if t.get("sex"):
            node["sex"] = t["sex"]
        if t.get("inconstant"):
            node["inconstant"] = True
        if t.get("disambiguation_term"):
            node["disambiguation"] = t["disambiguation_term"]
        kids = [make_node(cid) for cid in children_map.get(tid, [])]
        if kids:
            node["children"] = kids
        return node

    roots = [make_node(rid) for rid in root_ids]
    notes_map = {str(n["note_number"]): n["note_text"] for n in notes}
    return roots, notes_map


@functools.lru_cache(maxsize=65536)
def normalize_name(text, loose=False):
    """Normalize an anatomical term for deterministic matching (strict or loose singular/US-UK)."""
    if not text:
        return ""
    s = unicodedata.normalize("NFC", text).lower()
    s = s.replace("\xa0", " ").replace("œ", "oe").replace("æ", "ae")
    s = s.replace("♂", "").replace("♀", "").replace("#", "")
    s = NORM_PARENS_RE.sub(" ", s)
    s = s.strip("()[] ")
    s = NORM_DASH_RE.sub(" ", s)
    s = NORM_PUNCT_RE.sub("", s)
    s = NORM_SPACE_RE.sub(" ", s).strip()
    if loose:
        s = US_UK_WORD_RE.sub(lambda m: US_UK_WORDS[m.group(0)], s)
        for rx, rep in US_UK_PREFIXES:
            s = rx.sub(rep, s)
        s = PLURAL_WORD_RE.sub(lambda m: PLURAL_WORDS[m.group(0)], s)
        if s.endswith("ies") and len(s) > 5:
            s = s[:-3] + "y"
        elif s.endswith("s") and not s.endswith(("ss", "us", "is", "as", "os")) and len(s) > 4:
            s = s[:-1]
        s = NORM_SPACE_RE.sub(" ", s).strip()
    return s


def ancestor_tokens(ancestors):
    """Significant normalized words from a node's ancestor chain for tie-breaking repeated names."""
    tokens = set()
    for anc in ancestors:
        for field in (anc.get("en", ""), anc.get("la", "")):
            norm = normalize_name(field, loose=True)
            for tok in norm.split():
                if len(tok) > 2 and tok not in STOP_WORDS:
                    tokens.add(tok)
    return tokens


def walk_tree_with_ancestors(roots, ancestors=None):
    """Yield (node, ancestor_list) in pre-order for a nested FIPAT tree."""
    ancestors = ancestors or []
    for node in roots:
        yield node, ancestors
        kids = node.get("children") or []
        if kids:
            yield from walk_tree_with_ancestors(kids, ancestors + [node])


def node_names(node):
    """Return (strict_en, strict_la, loose_en, loose_la) sets for a node including its synonyms."""
    en_raw = [node.get("en", "")]
    if node.get("enGb"):
        en_raw.append(node["enGb"])
    en_raw.extend((node.get("synonyms") or {}).get("en") or [])

    la_raw = [node.get("la", "")]
    la_raw.extend((node.get("synonyms") or {}).get("la") or [])

    s_en = {normalize_name(x, loose=False) for x in en_raw if normalize_name(x, loose=False)}
    s_la = {normalize_name(x, loose=False) for x in la_raw if normalize_name(x, loose=False)}
    l_en = {normalize_name(x, loose=True) for x in en_raw if normalize_name(x, loose=True)}
    l_la = {normalize_name(x, loose=True) for x in la_raw if normalize_name(x, loose=True)}
    return s_en, s_la, l_en, l_la


def build_target_index(target_entries):
    """Index target nodes by strict/loose English, Latin, and parent-qualified names."""
    idx = {
        "strict_la": defaultdict(list),
        "strict_en": defaultdict(list),
        "loose_la": defaultdict(list),
        "loose_en": defaultdict(list),
        "qualified_en": defaultdict(list),
    }
    for entry in target_entries:
        node, anc = entry["node"], entry["ancestors"]
        s_en, s_la, l_en, l_la = node_names(node)
        for v in s_la:
            idx["strict_la"][v].append(entry)
        for v in s_en:
            idx["strict_en"][v].append(entry)
        for v in l_la:
            idx["loose_la"][v].append(entry)
        for v in l_en:
            idx["loose_en"][v].append(entry)

        # Parent-qualified English names: e.g. "orbital part" under "inferior frontal gyrus"
        # -> "orbital part of inferior frontal gyrus"
        if anc:
            for parent_node in anc[-2:]:
                p_en = normalize_name(parent_node.get("en", ""), loose=True)
                if not p_en:
                    continue
                for v in l_en:
                    if p_en not in v:
                        idx["qualified_en"][f"{v} of {p_en}"].append(entry)
                        if not p_en.startswith("the "):
                            idx["qualified_en"][f"{v} of the {p_en}"].append(entry)
    return idx


def pick_best_candidate(src_entry, candidates):
    """Deduplicate by canonical target ID and disambiguate ties using ancestor token overlap."""
    by_uid = {}
    for c in candidates:
        uid = c["canonical_id"]
        # Prefer primary (non-crossRef) placements when same UID appears twice
        if uid not in by_uid or (by_uid[uid]["node"].get("crossRef") and not c["node"].get("crossRef")):
            by_uid[uid] = c
    unique = list(by_uid.values())
    if len(unique) == 1:
        return unique[0], None

    src_toks = src_entry["anc_tokens"]
    scored = []
    for c in unique:
        overlap = len(src_toks & c["anc_tokens"])
        # Bonus if immediate parent name matches closely
        src_p = normalize_name(src_entry["ancestors"][-1].get("en", ""), loose=True) if src_entry["ancestors"] else ""
        tgt_p = normalize_name(c["ancestors"][-1].get("en", ""), loose=True) if c["ancestors"] else ""
        parent_bonus = 3 if (src_p and tgt_p and (src_p == tgt_p or src_p in tgt_p or tgt_p in src_p)) else 0
        scored.append((overlap + parent_bonus, c))
    scored.sort(key=lambda x: x[0], reverse=True)
    if scored[0][0] > scored[1][0] and scored[0][0] > 0:
        return scored[0][1], None
    return None, [c["canonical_id"] for _, c in scored[:4]]


def match_one_entry(src_entry, target_idx):
    """Match a single source entry against the target index using strict then normalized passes."""
    s_en, s_la, l_en, l_la = node_names(src_entry["node"])

    # Pass 1: exact normalized Latin, then exact normalized English
    for bucket, vals, method in (
        ("strict_la", s_la, "exact_la"),
        ("strict_en", s_en, "exact_en"),
    ):
        cands = []
        for v in vals:
            cands.extend(target_idx[bucket].get(v, []))
        if cands:
            best, tied = pick_best_candidate(src_entry, cands)
            if best:
                return best, "exact", method, None
            return None, None, f"ambiguous_{method}", tied

    # Pass 2: loose (singular/plural + US/UK + synonyms), then parent-qualified English
    for bucket, vals, method in (
        ("loose_la", l_la, "norm_la"),
        ("loose_en", l_en, "norm_en"),
        ("qualified_en", l_en, "parent_qualified_en"),
    ):
        cands = []
        for v in vals:
            cands.extend(target_idx[bucket].get(v, []))
        if cands:
            best, tied = pick_best_candidate(src_entry, cands)
            if best:
                return best, "close", method, None
            return None, None, f"ambiguous_{method}", tied

    # Pass 2b: source itself is parent-qualified ("X" under "Y" matching target "X of Y")
    if src_entry["ancestors"]:
        p_en = normalize_name(src_entry["ancestors"][-1].get("en", ""), loose=True)
        if p_en:
            q_vals = {f"{v} of {p_en}" for v in l_en if p_en not in v}
            cands = []
            for v in q_vals:
                cands.extend(target_idx["loose_en"].get(v, []))
            if cands:
                best, tied = pick_best_candidate(src_entry, cands)
                if best:
                    return best, "close", "src_parent_qualified_en", None
                return None, None, "ambiguous_src_parent_qualified", tied

    return None, None, "unmatched", None


def load_overrides():
    """Load optional hand-reviewed crosswalk overrides from bundles/fipat/inputs/crosswalk_overrides.tsv."""
    overrides = {}
    if not os.path.exists(OVERRIDES_PATH):
        return overrides
    with open(OVERRIDES_PATH, "r", encoding="utf-8", newline="") as f:
        lines = [l for l in f if l.strip() and not l.lstrip().startswith("#")]
    for row in csv.DictReader(lines, delimiter="\t"):
        alias_id = (row.get("alias_id") or "").strip()
        canonical_id = (row.get("canonical_id") or "").strip()
        if alias_id and canonical_id:
            overrides[alias_id] = {
                "canonical_id": canonical_id,
                "match": (row.get("match") or "exact").strip(),
                "reason": (row.get("reason") or "manual override").strip(),
            }
    return overrides


def collect_ta2_subtree(roots, target_root_id):
    """Collect (node, ancestors) entries inside a specific TA2 subtree (e.g. Nervous, Sense, Cardio)."""
    target_key = f"TA2:{target_root_id}"
    found = []

    def walk(nodes, anc, inside):
        for n in nodes:
            now_in = inside or (n["id"] == target_key)
            if now_in:
                found.append({
                    "canonical_id": n["id"],
                    "node": n,
                    "ancestors": anc,
                    "anc_tokens": ancestor_tokens(anc),
                })
            kids = n.get("children") or []
            if kids:
                walk(kids, anc + [n], now_in)

    walk(roots, [], False)
    return found


def collect_tna_entries(tna_roots, chapters, include_cells=False):
    """Collect (node, ancestors) entries from selected TNA chapters."""
    found = []
    for root in tna_roots:
        if root.get("chapter") not in chapters:
            continue
        for node, anc in walk_tree_with_ancestors([root]):
            if not include_cells and node.get("kind") == "cell":
                continue
            found.append({
                "canonical_id": node["uid"],
                "node": node,
                "ancestors": anc,
                "anc_tokens": ancestor_tokens(anc),
            })
    return found


def build_crosswalk(ta2_roots, tna_roots):
    """Build the bidirectional FIPAT crosswalk (TA2 ch.14/15 -> TNA; TNA vessels -> TA2 Cardio)."""
    overrides = load_overrides()

    ta2_nervous = collect_ta2_subtree(ta2_roots, TA2_NERVOUS_ROOT_ID)
    ta2_sense = collect_ta2_subtree(ta2_roots, TA2_SENSE_ROOT_ID)
    ta2_cardio = collect_ta2_subtree(ta2_roots, TA2_CARDIO_ROOT_ID)

    tna_neuro_entries = collect_tna_entries(tna_roots, {"cns", "pns", "sensory"}, include_cells=False)
    tna_vessel_entries = collect_tna_entries(tna_roots, {"arteries", "veins"}, include_cells=False)

    tna_neuro_idx = build_target_index(tna_neuro_entries)
    ta2_cardio_idx = build_target_index(ta2_cardio)

    crosswalk_rows = []
    unmatched_rows = []
    aliases = {}

    # Direction 1: TA2 Nervous + Sense organs -> canonical TNA:<uid>
    for direction, entries in (
        ("ta2_nervous_to_tna", ta2_nervous),
        ("ta2_sense_to_tna", ta2_sense),
    ):
        for entry in entries:
            alias_id = entry["canonical_id"]
            if alias_id in overrides:
                ov = overrides[alias_id]
                aliases[alias_id] = {"canonical": ov["canonical_id"], "match": ov["match"]}
                crosswalk_rows.append({
                    "alias_id": alias_id,
                    "canonical_id": ov["canonical_id"],
                    "match": ov["match"],
                    "method": "override",
                    "direction": direction,
                    "alias_en": entry["node"]["en"],
                    "canonical_en": ov["reason"],
                })
                continue

            best, match_grade, method, tied = match_one_entry(entry, tna_neuro_idx)
            if best:
                aliases[alias_id] = {"canonical": best["canonical_id"], "match": match_grade}
                crosswalk_rows.append({
                    "alias_id": alias_id,
                    "canonical_id": best["canonical_id"],
                    "match": match_grade,
                    "method": method,
                    "direction": direction,
                    "alias_en": entry["node"]["en"],
                    "canonical_en": best["node"]["en"],
                })
            else:
                parent_en = entry["ancestors"][-1]["en"] if entry["ancestors"] else ""
                unmatched_rows.append({
                    "id": alias_id,
                    "direction": direction,
                    "reason": method,
                    "en": entry["node"]["en"],
                    "la": entry["node"]["la"],
                    "parent_en": parent_en,
                    "candidates": ",".join(tied) if tied else "",
                })

    # Direction 2: TNA Cerebrospinal vessels -> canonical TA2:<id> (deduplicated by TNA UID)
    seen_vessel_uids = set()
    for entry in tna_vessel_entries:
        alias_id = entry["canonical_id"]
        if alias_id in seen_vessel_uids:
            continue
        seen_vessel_uids.add(alias_id)
        direction = "tna_vessels_to_ta2"

        if alias_id in overrides:
            ov = overrides[alias_id]
            aliases[alias_id] = {"canonical": ov["canonical_id"], "match": ov["match"]}
            crosswalk_rows.append({
                "alias_id": alias_id,
                "canonical_id": ov["canonical_id"],
                "match": ov["match"],
                "method": "override",
                "direction": direction,
                "alias_en": entry["node"]["en"],
                "canonical_en": ov["reason"],
            })
            continue

        best, match_grade, method, tied = match_one_entry(entry, ta2_cardio_idx)
        if best:
            aliases[alias_id] = {"canonical": best["canonical_id"], "match": match_grade}
            crosswalk_rows.append({
                "alias_id": alias_id,
                "canonical_id": best["canonical_id"],
                "match": match_grade,
                "method": method,
                "direction": direction,
                "alias_en": entry["node"]["en"],
                "canonical_en": best["node"]["en"],
            })
        else:
            parent_en = entry["ancestors"][-1]["en"] if entry["ancestors"] else ""
            unmatched_rows.append({
                "id": alias_id,
                "direction": direction,
                "reason": method,
                "en": entry["node"]["en"],
                "la": entry["node"]["la"],
                "parent_en": parent_en,
                "candidates": ",".join(tied) if tied else "",
            })

    # Sanity check: ensure no canonical ID is itself aliased (no 2-hop chains or cycles)
    conflicts = [c["canonical_id"] for c in crosswalk_rows if c["canonical_id"] in aliases]
    if conflicts:
        raise SystemExit(f"Crosswalk invariant failed: canonical IDs also appear as aliases: {conflicts[:5]}")

    return aliases, crosswalk_rows, unmatched_rows


def bake_canonical_keys(roots, aliases, id_field):
    """Stamp each tree node's pre-resolved canonical `key` using the alias map."""
    for node, _ in walk_tree_with_ancestors(roots):
        raw_id = node[id_field]
        hit = aliases.get(raw_id)
        node["key"] = hit["canonical"] if hit else raw_id


def count_tree_nodes(roots):
    """Count total rows, unique IDs, and breakdown by `kind` for a FIPAT tree."""
    total = 0
    kinds = Counter()
    unique_ids = set()
    cross_refs = 0
    for node, _ in walk_tree_with_ancestors(roots):
        total += 1
        kinds[node.get("kind", "structure")] += 1
        unique_ids.add(node.get("uid") or node["id"])
        if node.get("crossRef"):
            cross_refs += 1
    return {
        "rows": total,
        "unique_ids": len(unique_ids),
        "cross_refs": cross_refs,
        "by_kind": dict(sorted(kinds.items())),
    }


def write_tsv(path, fieldnames, rows):
    """Write a UTF-8 tab-separated file with Unix newlines."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames, delimiter="\t", lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


def main():
    """Parse TA2 and TNA sources, build crosswalk and reports, and emit app JSON files."""
    # 1. TA2 v2.07
    ta2_terms, ta2_notes = load_ta2_raw()
    ta2_roots, ta2_notes_map = build_ta2_tree(ta2_terms, ta2_notes)

    # 2. TNA 5 chapters
    tna_roots = []
    uid_occ = Counter()
    for chapter, stem in (
        ("cns", "TAH5068 P1F EN"),
        ("pns", "TAH6322 P1F EN"),
        ("sensory", "TAH31761 P1F EN"),
    ):
        txt_path = os.path.join(CACHE_DIR, f"{stem}.txt")
        htm_path = os.path.join(CACHE_DIR, f"{stem}.htm")
        for p in (txt_path, htm_path):
            if not os.path.exists(p):
                raise SystemExit(f"Missing {p}. Run python bundles/fipat/scripts/fetch.py first.")
        meta = parse_tna_htm_metadata(htm_path)
        rows = parse_tna_txt_rows(txt_path, meta, chapter)
        tna_roots.extend(build_tna_chapter_tree(rows, uid_occ))

    for chapter, stem in (
        ("arteries", "TAH10381 P2F EN"),
        ("veins", "TAH10382 P2F EN"),
    ):
        htm_path = os.path.join(CACHE_DIR, f"{stem}.htm")
        if not os.path.exists(htm_path):
            raise SystemExit(f"Missing {htm_path}. Run python bundles/fipat/scripts/fetch.py first.")
        rows = parse_tna_htm_rows(htm_path, chapter)
        tna_roots.extend(build_tna_chapter_tree(rows, uid_occ))

    # 3. Deterministic crosswalk
    aliases, crosswalk_rows, unmatched_rows = build_crosswalk(ta2_roots, tna_roots)

    # 4. Bake canonical keys onto every tree node (O(1) runtime hover/select)
    bake_canonical_keys(ta2_roots, aliases, "id")
    bake_canonical_keys(tna_roots, aliases, "uid")

    # 5. Write generated app files (compact JSON, lazy-loaded in the app)
    os.makedirs(OUT_DATA_DIR, exist_ok=True)
    ta2_payload = {
        "source": "FIPAT Terminologia Anatomica (TA2, v2.07)",
        "licence": "CC BY-ND 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by-nd/4.0/",
        "attribution": (
            "Federative International Programme for Anatomical Terminology (FIPAT), IFAA. "
            "Format converted from TA2Viewer JSON without modification to content or hierarchy."
        ),
        "version": "2.07",
        "roots": ta2_roots,
        "notes": ta2_notes_map,
    }
    with open(TA2_OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(ta2_payload, f, ensure_ascii=False, separators=(",", ":"))

    tna_payload = {
        "source": "FIPAT Terminologia Neuroanatomica (TNA, IFAA partonomy tables)",
        "licence": "CC BY-ND 4.0",
        "licenceUrl": "https://creativecommons.org/licenses/by-nd/4.0/",
        "attribution": (
            "Federative International Programme for Anatomical Terminology (FIPAT), IFAA (ifaa.unifr.ch). "
            "Format converted from IFAA LAEN partonomy tables without modification to content or hierarchy."
        ),
        "version": VERSION,
        "uidNote": "Numeric IDs after TNA: are IFAA persistent TAH (Terminologia Anatomica Humana) entity UIDs.",
        "roots": tna_roots,
    }
    with open(TNA_OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(tna_payload, f, ensure_ascii=False, separators=(",", ":"))

    aliases_payload = {
        "about": (
            "Deterministic crosswalk mapping overlapping FIPAT IDs to one canonical key "
            "(TNA:<uid> for nervous system and sense organs; TA2:<id> for rest of body including brain vessels)."
        ),
        "generatedFrom": "bundles/fipat/maps/crosswalk.tsv",
        "aliases": aliases,
    }
    with open(ALIASES_OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(aliases_payload, f, ensure_ascii=False, separators=(",", ":"))

    # 6. Write human-inspectable TSVs and build report
    write_tsv(
        CROSSWALK_TSV_PATH,
        ["alias_id", "canonical_id", "match", "method", "direction", "alias_en", "canonical_en"],
        crosswalk_rows,
    )
    write_tsv(
        UNMATCHED_TSV_PATH,
        ["id", "direction", "reason", "en", "la", "parent_en", "candidates"],
        unmatched_rows,
    )

    ta2_stats = count_tree_nodes(ta2_roots)
    tna_stats = count_tree_nodes(tna_roots)
    tna_unique_cell_uids = {
        n["uid"] for n, _ in walk_tree_with_ancestors(tna_roots) if n.get("kind") == "cell"
    }
    by_dir_matched = Counter(r["direction"] for r in crosswalk_rows)
    by_dir_unmatched = Counter(r["direction"] for r in unmatched_rows)
    by_method = Counter(r["method"] for r in crosswalk_rows)
    by_unmatched_reason = Counter(r["reason"] for r in unmatched_rows)

    report = {
        "ta2_terms": ta2_stats["unique_ids"],
        "ta2_notes": len(ta2_notes_map),
        "ta2_by_kind": ta2_stats["by_kind"],
        "tna_rows": tna_stats["rows"],
        "tna_unique_uids": tna_stats["unique_ids"],
        "tna_cross_ref_rows": tna_stats["cross_refs"],
        "tna_rows_by_kind": tna_stats["by_kind"],
        "tna_unique_cell_uids": len(tna_unique_cell_uids),
        "crosswalk_matched_total": len(crosswalk_rows),
        "crosswalk_unmatched_total": len(unmatched_rows),
        "crosswalk_matched_by_direction": dict(sorted(by_dir_matched.items())),
        "crosswalk_unmatched_by_direction": dict(sorted(by_dir_unmatched.items())),
        "crosswalk_by_method": dict(sorted(by_method.items())),
        "crosswalk_unmatched_by_reason": dict(sorted(by_unmatched_reason.items())),
        "output_bytes": {
            "ta2_tree.json": os.path.getsize(TA2_OUT_PATH),
            "tna_tree.json": os.path.getsize(TNA_OUT_PATH),
            "aliases.json": os.path.getsize(ALIASES_OUT_PATH),
        },
    }
    os.makedirs(REPORTS_DIR, exist_ok=True)
    with open(REPORT_JSON_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print("FIPAT build complete:")
    print(f"  TA2: {report['ta2_terms']} terms ({report['ta2_by_kind']}), {report['ta2_notes']} notes")
    print(
        f"  TNA: {report['tna_rows']} rows, {report['tna_unique_uids']} unique UIDs "
        f"({report['tna_rows_by_kind']}, {report['tna_unique_cell_uids']} unique cell UIDs)"
    )
    print(f"  Crosswalk matched:   {report['crosswalk_matched_total']} {report['crosswalk_matched_by_direction']}")
    print(f"  Crosswalk unmatched: {report['crosswalk_unmatched_total']} {report['crosswalk_unmatched_by_direction']}")
    print(f"  By method:           {report['crosswalk_by_method']}")
    print(f"  Unmatched reasons:   {report['crosswalk_unmatched_by_reason']}")
    print(f"  Output sizes:        {report['output_bytes']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
