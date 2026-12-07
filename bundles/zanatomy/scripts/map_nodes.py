"""
Map Z-Anatomy 3D model nodes onto canonical FIPAT structure keys (TNA:<uid> for nervous system
and sense organs, TA2:<id> for the rest of the body including brain vessels), with .l/.r sides.

Why:
    3DNS anchors every dataset onto official FIPAT identifiers rather than Z-Anatomy's own node
    names or custom S000001... keys. Mapping Z-Anatomy deterministically onto FIPAT keys lets the
    TNA/TA2 Explorer trees light up 3D meshes and lets clicking any 3D mesh open its FIPAT card.
    Ambiguous ties and unmatched names are never guessed; they are logged for inspection.

How:
    1. Load all Z-Anatomy system trees from public/data/anatomy/*.json (ignoring palette files)
       and infer missing sides for single-missing-suffix left/right pairs.
    2. Load public/data/fipat/{tna_tree.json, ta2_tree.json, aliases.json}, excluding TA2 general
       vocabulary terms (kind="term") and TNA cytology rows (kind="cell").
    3. Match each Z-Anatomy node deterministically in strict -> close tiers, routing
       nervous_system_and_sense_organs to TNA first and the other 6 systems to TA2 first, and
       resolving every matched ID to its canonical FIPAT key via aliases.json:
       - exact: normalized English/Latin name or official synonym (incl. US/UK & hyphenation)
       - close: singular/plural, standard class suffixes ("muscle", "bone", "nodes" <-> "lymph nodes"),
         "A (B)" -> "B of A" reordering, parent-qualified names, TA2 related terms, and
         "Left/Right X" -> X + side (only when the full sided name has no FIPAT entry).
       - Tie-breaking uses body-system alignment and ancestor-path overlap; ties without a clear
         winner are left unmatched (status="ambiguous") with candidates listed in the report.
    4. Write bundles/zanatomy/maps/nodes_to_fipat.tsv, bundles/zanatomy/reports/unmatched_fipat.tsv,
       and bundles/zanatomy/reports/map_fipat_report.json. Unless --dry-run is passed, also write
       the canonical `structure` key (and inferred `side`) back onto public/data/anatomy/*.json.

Requires: fipat (public/data/fipat/{tna_tree.json, ta2_tree.json, aliases.json}).

Sources:
    - public/data/anatomy/*.json (Z-Anatomy, CC BY-SA 4.0)
    - public/data/fipat/{tna_tree.json, ta2_tree.json, aliases.json} (FIPAT/IFAA, CC BY-ND 4.0)
    - bundles/zanatomy/inputs/structure_overrides.json (name typo/merge overrides)
    - Optional: bundles/zanatomy/inputs/fipat_overrides.tsv (hand-made key overrides with reasons)

Outputs:
    - bundles/zanatomy/maps/nodes_to_fipat.tsv
    - bundles/zanatomy/reports/unmatched_fipat.tsv
    - bundles/zanatomy/reports/map_fipat_report.json
    - public/data/anatomy/*.json (updated `structure` keys when run without --dry-run)

Usage:
    python bundles/zanatomy/scripts/map_nodes.py --dry-run   # inspect map & report only
    python bundles/zanatomy/scripts/map_nodes.py             # write map, report, and anatomy JSONs
"""
import argparse
import csv
import functools
import glob
import json
import os
import re
import sys
import unicodedata
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE, "..", ".."))
for p in (ROOT_DIR, HERE):
    if p not in sys.path:
        sys.path.insert(0, p)

SUFFIX_RE = re.compile(r"\.(l|r|g)$", re.IGNORECASE)
SIDE_RE = re.compile(r"\.(l|r)$", re.IGNORECASE)
SIDES = {"l": "left", "r": "right"}


def base_name(node):
    """Return display name without Z-Anatomy's .l / .r / .g suffix."""
    return SUFFIX_RE.sub("", (node.get("name") or node["id"]).strip()).strip()


def own_side(node_id):
    """Extract 'left' or 'right' from a Z-Anatomy .l / .r node ID suffix."""
    match = SIDE_RE.search(node_id)
    return SIDES[match.group(1).lower()] if match else None


def load_json(path, default=None):
    """Load a UTF-8 JSON file, returning `default` if the path does not exist."""
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(path, data, like_path=None):
    """Write JSON with indent=2, keeping the line endings of the existing file."""
    newline = "\n"
    probe = like_path or path
    if os.path.exists(probe):
        with open(probe, "rb") as f:
            if b"\r\n" in f.read(4096):
                newline = "\r\n"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline=newline) as f:
        json.dump(data, f, indent=2)


def set_tags(node, key, side):
    """Place `structure` and `side` right after `name` for clean diffs, dropping stale values."""
    tagged = {}
    for k, v in node.items():
        if k in ("structure", "side"):
            continue
        tagged[k] = v
        if k == "name":
            if key:
                tagged["structure"] = key
            if side:
                tagged["side"] = side
    node.clear()
    node.update(tagged)


def infer_missing_sides(seen, report):
    """Infer the missing side when a pair has one sided mesh and one bare mesh."""
    opposite = {"left": "right", "right": "left"}
    for key, info in seen.items():
        meshes = [n for n in info["refs"] if n.get("type") == "mesh"]
        sided = [n["side"] for n in meshes if n.get("side")]
        bare = [n for n in meshes if not n.get("side")]
        if len(sided) == 1 and len(bare) == 1:
            side = opposite[sided[0]]
            set_tags(bare[0], key, side)
            report["side_inferred"].append({"id": bare[0]["id"], "side": side, "partner_side": sided[0]})


FIPAT_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "fipat", "data")
ANATOMY_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "zanatomy", "data", "anatomy")
LEGACY_MAP_PATH = os.path.join(BUNDLE, "maps", "nodes_to_structures.tsv")
FIPAT_OVERRIDES_PATH = os.path.join(BUNDLE, "inputs", "fipat_overrides.tsv")

STEP = {
    "name": "zanatomy-map-nodes",
    "requires": ["fipat-build"],
    "sources": {
        "anatomy": ANATOMY_DIR,
        "tna_tree": os.path.join(FIPAT_DIR, "tna_tree.json"),
        "ta2_tree": os.path.join(FIPAT_DIR, "ta2_tree.json"),
        "aliases": os.path.join(FIPAT_DIR, "aliases.json"),
        "overrides": os.path.join(BUNDLE, "inputs", "structure_overrides.json"),
        "fipat_overrides": FIPAT_OVERRIDES_PATH,
    },
    "outputs": {
        "map": os.path.join(BUNDLE, "maps", "nodes_to_fipat.tsv"),
        "unmatched": os.path.join(BUNDLE, "reports", "unmatched_fipat.tsv"),
        "report": os.path.join(BUNDLE, "reports", "map_fipat_report.json"),
    },
}

MAP_FIELDS = (
    "system",
    "node_id",
    "node_type",
    "base_name",
    "side",
    "key",
    "sided_key",
    "fipat_en",
    "match",
    "method",
    "legacy_key",
)

UNMATCHED_FIELDS = (
    "system",
    "base_name",
    "node_types",
    "node_count",
    "parent_path",
    "reason",
    "candidates",
    "legacy_key",
)

# Map Z-Anatomy system filenames to compatible TA2 top-level branch IDs for tie-breaking.
ZA_TO_TA2_CHAPTERS = {
    "skeletal_system": {"TA2:352", "TA2:351"},          # skeletal system / musculoskeletal
    "joints": {"TA2:1532", "TA2:351"},                  # articular system / musculoskeletal
    "muscular_system": {"TA2:2012", "TA2:351"},         # muscular system / musculoskeletal
    "visceral_systems": {"TA2:2772"},                   # visceral systems
    "cardiovascular_system": {"TA2:3891"},              # cardiovascular system
    "lymphoid_organs": {"TA2:5159", "TA2:3891"},        # lymphoid system (+ vascular)
    "nervous_system_and_sense_organs": {"TA2:5363", "TA2:6729"},
}

STOP_WORDS = {
    "of", "the", "and", "or", "in", "to", "for", "with", "at", "by", "from", "on", "a", "an",
    "system", "part", "parts", "region", "regions", "proper", "free", "et", "de", "ad", "cum",
}

US_UK_WORDS = {
    "fibres": "fibers",
    "fibre": "fiber",
    "grey": "gray",
    "centres": "centers",
    "centre": "center",
    "epiphysial": "epiphyseal",
    "hypophysial": "hypophyseal",
    "bony": "osseous",
    "subarachnoidal": "subarachnoid",
    "disc": "disk",
    "discs": "disks",
    "foetal": "fetal",
    "colour": "color",
    "humour": "humor",
    "tumour": "tumor",
    "neurone": "neuron",
    "neurones": "neurons",
    "taenia": "tenia",
    "taeniae": "teniae",
    "caecal": "cecal",
    "caecum": "cecum",
    "coeliac": "celiac",
    "oedema": "edema",
    "oesophagus": "esophagus",
    "oesophageal": "esophageal",
    "haemorrhoidal": "hemorrhoidal",
    "fossa": "fossa",
}

US_UK_PREFIXES = [
    (re.compile(r"\boesophag"), "esophag"),
    (re.compile(r"\bhaem"), "hem"),
    (re.compile(r"\bpaed"), "ped"),
    (re.compile(r"\bmamill"), "mammill"),
    (re.compile(r"\banaesthe"), "anesthe"),
    (re.compile(r"\bmeso appendix\b"), "mesoappendix"),
    (re.compile(r"\bpre aortic\b"), "preaortic"),
    (re.compile(r"\bretro aortic\b"), "retroaortic"),
    (re.compile(r"\bpara aortic\b"), "paraaortic"),
    (re.compile(r"\bpost central\b"), "postcentral"),
    (re.compile(r"\bpre central\b"), "precentral"),
    (re.compile(r"\binfra orbital\b"), "infraorbital"),
    (re.compile(r"\bsupra orbital\b"), "supraorbital"),
    (re.compile(r"\bsacro iliac\b"), "sacroiliac"),
    (re.compile(r"\bparieto occipital\b"), "parietooccipital"),
    (re.compile(r"\boccipito temporal\b"), "occipitotemporal"),
    (re.compile(r"\btemporo occipital\b"), "temporooccipital"),
    (re.compile(r"\bfronto orbital\b"), "frontoorbital"),
    (re.compile(r"\bsub lingual\b"), "sublingual"),
    (re.compile(r"\bsub mandibular\b"), "submandibular"),
    (re.compile(r"\binter ventricular\b"), "interventricular"),
    (re.compile(r"\binter costal\b"), "intercostal"),
    (re.compile(r"\binter osseus\b"), "interosseous"),
    (re.compile(r"\binter osseous\b"), "interosseous"),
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
    "nodes": "node",
    "joints": "joint",
    "ossicles": "ossicle",
    "organs": "organ",
    "systems": "system",
    "vertebrae": "vertebra",
    "ribs": "rib",
    "phalanges": "phalanx",
    "metatarsals": "metatarsal",
    "metacarpals": "metacarpal",
    "bursae": "bursa",
    "retinacula": "retinaculum",
    "tendon sheaths": "tendon sheath",
    "digits": "digit",
    "lobes": "lobe",
    "lobules": "lobule",
    "follicles": "follicle",
    "valves": "valve",
    "cusps": "cusp",
    "rings": "ring",
    "foramina": "foramen",
    "fossae": "fossa",
    "grooves": "groove",
    "fissures": "fissure",
    "margins": "margin",
    "borders": "border",
    "surfaces": "surface",
    "processes": "process",
    "tubercles": "tubercle",
    "spines": "spine",
    "crests": "crest",
    "lines": "line",
    "heads": "head",
    "necks": "neck",
    "bodies": "body",
    "horns": "horn",
    "columns": "column",
    "areas": "area",
    "regions": "region",
    "segments": "segment",
    "zones": "zone",
}

ORDINAL_WORDS = {
    "1st": "first",
    "2nd": "second",
    "3rd": "third",
    "4th": "fourth",
    "5th": "fifth",
    "6th": "sixth",
    "7th": "seventh",
    "8th": "eighth",
    "9th": "ninth",
    "10th": "tenth",
    "11th": "eleventh",
    "12th": "twelfth",
}

NORM_DASH_RE = re.compile(r"[-–—/]")
NORM_PUNCT_RE = re.compile(r"[.,:'\"!?*]")
NORM_SPACE_RE = re.compile(r"\s+")
US_UK_WORD_RE = re.compile(r"\b(" + "|".join(US_UK_WORDS) + r")\b")
PLURAL_WORD_RE = re.compile(r"\b(" + "|".join(sorted(PLURAL_WORDS, key=len, reverse=True)) + r")\b")
ORDINAL_RE = re.compile(r"\b(" + "|".join(ORDINAL_WORDS) + r")\b")
OUTER_PARENS_RE = re.compile(r"^\(([^()]+)\)$")
INNER_PARENS_RE = re.compile(r"^(.+?)\s*\(([^()]+)\)\s*$")
TRAILING_CODE_RE = re.compile(
    r"\s*\((?:[IVX]{1,4}|[CTLS]\d+|B[IVX]{1,4}(?:\s*\+\s*B[IVX]{1,4})?)\)\s*$"
)
SIDE_PREFIX_RE = re.compile(r"^(left|right)\s+(.+)$", re.I)
LEGACY_KEY_RE = re.compile(r"^S\d+$")


@functools.lru_cache(maxsize=65536)
def normalize_name(text, loose=False):
    """Normalize an anatomical term for deterministic matching (strict or loose)."""
    if not text:
        return ""
    s = unicodedata.normalize("NFC", text).strip()
    m = OUTER_PARENS_RE.match(s)
    if m:
        s = m.group(1).strip()
    s = s.lower()
    s = s.replace("\xa0", " ").replace("œ", "oe").replace("æ", "ae")
    s = s.replace("&", " and ")
    s = s.replace("♂", "").replace("♀", "").replace("#", "")
    s = NORM_DASH_RE.sub(" ", s)
    s = NORM_PUNCT_RE.sub("", s)
    s = NORM_SPACE_RE.sub(" ", s).strip()
    # Always harmonize US/UK spellings and common compound hyphenations
    s = US_UK_WORD_RE.sub(lambda m: US_UK_WORDS[m.group(0)], s)
    for rx, rep in US_UK_PREFIXES:
        s = rx.sub(rep, s)
    s = NORM_SPACE_RE.sub(" ", s).strip()
    if loose:
        s = ORDINAL_RE.sub(lambda m: ORDINAL_WORDS[m.group(0)], s)
        s = PLURAL_WORD_RE.sub(lambda m: PLURAL_WORDS[m.group(0)], s)
        s = re.sub(r"\bof the\b", "of", s)
        s = NORM_SPACE_RE.sub(" ", s).strip()
    return s


def strip_hyphens_compact(text):
    """Remove spaces inside common anatomical compound words (e.g. 'meso appendix' -> 'mesoappendix')."""
    return text.replace(" ", "")


def write_tsv(path, fields, rows, header_lines=()):
    """Write a UTF-8 TSV file with optional `# ` comment header lines."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="") as f:
        for line in header_lines:
            f.write(f"# {line}\n")
        w = csv.DictWriter(f, fieldnames=fields, delimiter="\t", lineterminator="\n", extrasaction="ignore")
        w.writeheader()
        for r in rows:
            w.writerow(r)


def load_legacy_keys():
    """Read node_id -> legacy S000... key from existing nodes_to_fipat.tsv or legacy nodes_to_structures.tsv."""
    out = {}
    for candidate, col in ((STEP["outputs"]["map"], "legacy_key"), (LEGACY_MAP_PATH, "key")):
        if not os.path.exists(candidate):
            continue
        with open(candidate, "r", encoding="utf-8") as f:
            lines = [ln for ln in f if not ln.startswith("#")]
        for row in csv.DictReader(lines, delimiter="\t"):
            nid = row.get("node_id", "").strip()
            key = row.get(col, "").strip()
            if nid and LEGACY_KEY_RE.match(key):
                out.setdefault(nid, key)
    return out


def load_fipat_overrides():
    """Read optional hand-made Z-Anatomy -> FIPAT overrides from inputs/fipat_overrides.tsv."""
    out = {}
    if not os.path.exists(FIPAT_OVERRIDES_PATH):
        return out
    with open(FIPAT_OVERRIDES_PATH, "r", encoding="utf-8") as f:
        lines = [ln for ln in f if not ln.startswith("#") and ln.strip()]
    for row in csv.DictReader(lines, delimiter="\t"):
        sys_name = row.get("system", "").strip()
        name = row.get("base_name", "").strip()
        key = row.get("key", "").strip()
        match = row.get("match", "exact").strip() or "exact"
        side = row.get("side", "").strip()
        if name and key:
            out[(sys_name, name.lower())] = {"key": key, "match": match, "side": side}
            if not sys_name:
                out[("*", name.lower())] = {"key": key, "match": match, "side": side}
    return out


def tokens_from_texts(texts):
    """Extract significant normalized tokens for ancestor overlap tie-breaking."""
    toks = set()
    for t in texts:
        if not t:
            continue
        for tok in normalize_name(t, loose=True).split():
            if len(tok) > 2 and tok not in STOP_WORDS:
                toks.add(tok)
    return toks


def load_fipat_index():
    """Load TNA and TA2 trees + aliases.json and build deterministic lookup indexes."""
    with open(STEP["sources"]["aliases"], encoding="utf-8") as f:
        aliases_data = json.load(f).get("aliases", {})
    with open(STEP["sources"]["tna_tree"], encoding="utf-8") as f:
        tna_roots = json.load(f).get("roots", [])
    with open(STEP["sources"]["ta2_tree"], encoding="utf-8") as f:
        ta2_roots = json.load(f).get("roots", [])

    def resolve_canonical(raw_id, node_key):
        if node_key:
            return node_key
        hit = aliases_data.get(raw_id)
        return hit["canonical"] if hit else raw_id

    entries_by_source = {"TNA": [], "TA2": []}
    canonical_label = {}

    def walk_tna(nodes, ancestors, chapter):
        for n in nodes:
            ch = n.get("chapter") or chapter
            if n.get("kind") != "cell":
                uid = n.get("uid") or n["id"]
                ckey = resolve_canonical(uid, n.get("key"))
                if ckey not in canonical_label or (n.get("key") == uid and not n.get("crossRef")):
                    canonical_label[ckey] = n.get("en", "")
                anc_texts = [a.get("en", "") for a in ancestors] + [a.get("la", "") for a in ancestors]
                entries_by_source["TNA"].append({
                    "source": "TNA",
                    "uid": uid,
                    "canonical_key": ckey,
                    "en": n.get("en", ""),
                    "en_gb": "",
                    "la": n.get("la", ""),
                    "syn_en": (n.get("synonyms") or {}).get("en") or [],
                    "syn_la": (n.get("synonyms") or {}).get("la") or [],
                    "related": [],
                    "disambiguation": "",
                    "cross_ref": bool(n.get("crossRef")),
                    "chapter": ch,
                    "ta2_chapters": set(),
                    "ancestors": [a.get("en", "") for a in ancestors],
                    "anc_tokens": tokens_from_texts(anc_texts),
                })
            kids = n.get("children") or []
            if kids:
                walk_tna(kids, ancestors + [n], ch)

    def walk_ta2(nodes, ancestors, branch_ids):
        for n in nodes:
            nid = n["id"]
            next_branches = branch_ids | {nid}
            if n.get("kind") != "term":
                ckey = resolve_canonical(nid, n.get("key"))
                if ckey not in canonical_label or ckey == nid:
                    canonical_label[ckey] = n.get("en", "")
                anc_texts = [a.get("en", "") for a in ancestors] + [a.get("la", "") for a in ancestors]
                if n.get("disambiguation"):
                    anc_texts.append(str(n["disambiguation"]))
                entries_by_source["TA2"].append({
                    "source": "TA2",
                    "uid": nid,
                    "canonical_key": ckey,
                    "en": n.get("en", ""),
                    "en_gb": n.get("enGb", ""),
                    "la": n.get("la", ""),
                    "syn_en": (n.get("synonyms") or {}).get("en") or [],
                    "syn_la": (n.get("synonyms") or {}).get("la") or [],
                    "related": n.get("related") or [],
                    "disambiguation": str(n.get("disambiguation") or ""),
                    "cross_ref": False,
                    "chapter": "",
                    "ta2_chapters": next_branches,
                    "ancestors": [a.get("en", "") for a in ancestors],
                    "anc_tokens": tokens_from_texts(anc_texts),
                })
            kids = n.get("children") or []
            if kids:
                walk_ta2(kids, ancestors + [n], next_branches)

    walk_tna(tna_roots, [], "")
    walk_ta2(ta2_roots, [], set())

    def build_index(entries):
        idx = {
            "strict_en": defaultdict(list),
            "strict_la": defaultdict(list),
            "loose_en": defaultdict(list),
            "loose_la": defaultdict(list),
            "compact_en": defaultdict(list),
            "related": defaultdict(list),
            "qualified_en": defaultdict(list),
        }
        for e in entries:
            en_names = [e["en"]] + ([e["en_gb"]] if e["en_gb"] else []) + list(e["syn_en"])
            la_names = [e["la"]] + list(e["syn_la"])

            s_en = {normalize_name(x, loose=False) for x in en_names if normalize_name(x, loose=False)}
            s_la = {normalize_name(x, loose=False) for x in la_names if normalize_name(x, loose=False)}
            l_en = {normalize_name(x, loose=True) for x in en_names if normalize_name(x, loose=True)}
            l_la = {normalize_name(x, loose=True) for x in la_names if normalize_name(x, loose=True)}

            for v in s_en:
                idx["strict_en"][v].append(e)
            for v in s_la:
                idx["strict_la"][v].append(e)
            for v in l_en:
                idx["loose_en"][v].append(e)
                idx["compact_en"][strip_hyphens_compact(v)].append(e)
            for v in l_la:
                idx["loose_la"][v].append(e)
            for rel in e["related"]:
                rv = normalize_name(rel, loose=True)
                if rv:
                    idx["related"][rv].append(e)

            # Parent-qualified names: e.g. FIPAT "orbital part" under "inferior frontal gyrus"
            # -> "orbital part of inferior frontal gyrus"
            if e["ancestors"]:
                for p_raw in e["ancestors"][-2:]:
                    p_en = normalize_name(p_raw, loose=True)
                    if not p_en:
                        continue
                    for v in l_en:
                        if p_en not in v:
                            idx["qualified_en"][f"{v} of {p_en}"].append(e)
        return idx

    return (
        {"TNA": build_index(entries_by_source["TNA"]), "TA2": build_index(entries_by_source["TA2"])},
        canonical_label,
    )


def suffix_variants(loose_en):
    """Generate deterministic anatomical class-word variants (muscle, bone, lymph node, etc.)."""
    variants = []
    # 1. Z-Anatomy appends "muscle" / "bone" where TA2 often omits it (e.g. "biceps brachii muscle" -> "biceps brachii")
    for tail in (" muscle", " bone"):
        if loose_en.endswith(tail) and len(loose_en) > len(tail) + 2:
            variants.append(loose_en[: -len(tail)].strip())
    # 2. Z-Anatomy says "X node" where TA2 says "X lymph node"
    if loose_en.endswith(" node") and not loose_en.endswith(" lymph node"):
        variants.append(loose_en[:-5] + " lymph node")
    # 3. Z-Anatomy says "X lymph node" where TA2 says "X node"
    if loose_en.endswith(" lymph node"):
        variants.append(loose_en[:-11] + " node")
    # 4. Z-Anatomy says "X joint" vs "X articulation", or "X nerve" without/with "proper"
    if loose_en.endswith(" muscle") is False and not any(
        w in loose_en.split() for w in ("artery", "vein", "nerve", "ligament", "bone", "joint", "node", "gland", "plexus", "ganglion", "nucleus", "tract", "gyrus", "sulcus")
    ):
        variants.append(loose_en + " muscle")
    return variants


def pick_best_candidate(za_system, za_ancestors, candidates):
    """Deduplicate by canonical_key and disambiguate ties using system + ancestor overlap."""
    by_key = {}
    for c in candidates:
        ck = c["canonical_key"]
        if ck not in by_key or (by_key[ck]["cross_ref"] and not c["cross_ref"]):
            by_key[ck] = c
    unique = list(by_key.values())
    if len(unique) == 1:
        return unique[0], None

    # 1. Prefer candidates from the compatible TA2 body-system chapter when applicable
    target_chapters = ZA_TO_TA2_CHAPTERS.get(za_system, set())
    if target_chapters:
        in_sys = [c for c in unique if c["source"] == "TA2" and (c["ta2_chapters"] & target_chapters)]
        if len(in_sys) == 1:
            return in_sys[0], None
        if in_sys:
            unique = in_sys

    # 2. Ancestor token overlap + immediate parent match
    za_tokens = tokens_from_texts(za_ancestors)
    za_parent = normalize_name(za_ancestors[-1], loose=True) if za_ancestors else ""

    scored = []
    for c in unique:
        overlap = len(za_tokens & c["anc_tokens"])
        c_parent = normalize_name(c["ancestors"][-1], loose=True) if c["ancestors"] else ""
        parent_bonus = 3 if (za_parent and c_parent and (za_parent == c_parent or za_parent in c_parent or c_parent in za_parent)) else 0
        sys_bonus = 1 if (target_chapters and c["source"] == "TA2" and (c["ta2_chapters"] & target_chapters)) else 0
        scored.append((overlap + parent_bonus + sys_bonus, overlap + parent_bonus, c))

    scored.sort(key=lambda x: (x[0], x[1]), reverse=True)
    if scored[0][0] > scored[1][0] and scored[0][1] > 0:
        return scored[0][2], None

    tied = [f"{c['canonical_key']} ({c['en']})" for _, _, c in scored[:4]]
    return None, tied


def match_against_index(name, za_system, za_ancestors, idx):
    """Run deterministic strict -> close passes for one name against a single FIPAT source index."""
    s_name = normalize_name(name, loose=False)
    l_name = normalize_name(name, loose=True)
    if not s_name:
        return None, None, "empty", None

    # Pass 1: exact normalized English or Latin (official name or official synonym)
    for bucket, val, method in (
        ("strict_en", s_name, "exact_en"),
        ("strict_la", s_name, "exact_la"),
    ):
        cands = idx[bucket].get(val, [])
        if cands:
            best, tied = pick_best_candidate(za_system, za_ancestors, cands)
            if best:
                return best, "exact", method, None
            return None, None, f"ambiguous_{method}", tied

    # Pass 2: singular/plural & ordinal normalization
    for bucket, val, method in (
        ("loose_en", l_name, "norm_en"),
        ("loose_la", l_name, "norm_la"),
    ):
        cands = idx[bucket].get(val, [])
        if cands:
            best, tied = pick_best_candidate(za_system, za_ancestors, cands)
            if best:
                return best, "close", method, None
            return None, None, f"ambiguous_{method}", tied

    # Pass 3: compact compound hyphenation ("meso appendix" == "mesoappendix")
    compact = strip_hyphens_compact(l_name)
    if len(compact) >= 6:
        cands = idx["compact_en"].get(compact, [])
        if cands:
            best, tied = pick_best_candidate(za_system, za_ancestors, cands)
            if best:
                return best, "close", "compact_en", None
            return None, None, "ambiguous_compact_en", tied

    # Pass 4: standard anatomical class suffixes ("muscle", "bone", "nodes" <-> "lymph nodes")
    for var in suffix_variants(l_name):
        cands = idx["loose_en"].get(var, [])
        if cands:
            best, tied = pick_best_candidate(za_system, za_ancestors, cands)
            if best:
                return best, "close", "suffix_en", None
            return None, None, "ambiguous_suffix_en", tied

    # Pass 5: parenthetical handling on "A (B)":
    # 5a) Strip standard trailing clinical codes: (I)-(XII), (C1)-(S5), (BI)-(BX), (BI+BII)
    code_stripped = TRAILING_CODE_RE.sub("", name.strip()).strip()
    if code_stripped and code_stripped != name.strip():
        cs_strict = normalize_name(code_stripped, loose=False)
        cs_loose = normalize_name(code_stripped, loose=True)
        for bucket, val, grade, method in (
            ("strict_en", cs_strict, "exact", "strip_code_en"),
            ("loose_en", cs_loose, "close", "strip_code_norm_en"),
        ):
            cands = idx[bucket].get(val, [])
            if cands:
                best, tied = pick_best_candidate(za_system, za_ancestors, cands)
                if best:
                    return best, grade, method, None
                return None, None, f"ambiguous_{method}", tied

    m_inner = INNER_PARENS_RE.match(name.strip())
    if m_inner:
        outer_raw = m_inner.group(1).strip()
        inner_raw = m_inner.group(2).strip()
        outer_part = normalize_name(outer_raw, loose=True)
        inner_part = normalize_name(inner_raw, loose=True)
        # 5b) Verified synonym in parens: e.g. "Straight gyrus (Gyrus rectus)" where BOTH A and B
        # resolve to the exact same canonical FIPAT key.
        if outer_part and inner_part:
            a_cands = idx["loose_en"].get(outer_part, []) or idx["loose_la"].get(outer_part, [])
            b_cands = idx["loose_la"].get(inner_part, []) or idx["loose_en"].get(inner_part, [])
            if a_cands and b_cands:
                b_keys = {c["canonical_key"] for c in b_cands}
                shared = [c for c in a_cands if c["canonical_key"] in b_keys]
                if shared:
                    best, tied = pick_best_candidate(za_system, za_ancestors, shared)
                    if best:
                        return best, "exact", "paren_synonym", None
                    return None, None, "ambiguous_paren_synonym", tied

            # 5c) Parenthetical reorder "A (B)" -> "B of A" (e.g. "Inferior vena cava (thoracic part)")
            for cand_str in (f"{inner_part} of {outer_part}", f"{outer_part} {inner_part}"):
                cands = idx["loose_en"].get(cand_str, []) or idx["qualified_en"].get(cand_str, [])
                if cands:
                    best, tied = pick_best_candidate(za_system, za_ancestors, cands)
                    if best:
                        return best, "close", "paren_reorder_en", None
                    return None, None, "ambiguous_paren_reorder", tied

    # Pass 6: parent-qualified match (FIPAT child "X" under "Y" matching Z-Anatomy "X of Y", or vice versa)
    cands = idx["qualified_en"].get(l_name, [])
    if cands:
        best, tied = pick_best_candidate(za_system, za_ancestors, cands)
        if best:
            return best, "close", "fipat_parent_qualified", None
        return None, None, "ambiguous_fipat_parent_qualified", tied

    if za_ancestors:
        for anc_raw in za_ancestors[-2:]:
            p_en = normalize_name(anc_raw, loose=True)
            if p_en and p_en not in l_name:
                q = f"{l_name} of {p_en}"
                cands = idx["loose_en"].get(q, [])
                if cands:
                    best, tied = pick_best_candidate(za_system, za_ancestors, cands)
                    if best:
                        return best, "close", "za_parent_qualified", None
                    return None, None, "ambiguous_za_parent_qualified", tied

    # Pass 7: TA2 official `related` terms
    cands = idx["related"].get(l_name, [])
    if cands:
        best, tied = pick_best_candidate(za_system, za_ancestors, cands)
        if best:
            return best, "close", "related_en", None
        return None, None, "ambiguous_related_en", tied

    return None, None, "unmatched", None


def match_structure(name, za_system, za_ancestors, indexes, fipat_overrides):
    """Match one Z-Anatomy structure name onto a canonical FIPAT key, routing by body system."""
    ov = fipat_overrides.get((za_system, name.lower())) or fipat_overrides.get(("*", name.lower()))
    if ov:
        return ov["key"], ov["match"], "override", ov.get("side") or None, None

    source_order = (
        ("TNA", "TA2")
        if za_system == "nervous_system_and_sense_organs"
        else ("TA2", "TNA")
    )

    first_ambiguous = None
    for src in source_order:
        best, grade, method, tied = match_against_index(name, za_system, za_ancestors, indexes[src])
        if best:
            return best["canonical_key"], grade, f"{src.lower()}:{method}", None, None
        if tied and first_ambiguous is None:
            first_ambiguous = (f"{src.lower()}:{method}", tied)

    # Side-prefix fallback: ONLY when the full "Left X" / "Right X" had no FIPAT match
    # (so genuinely asymmetric TA2 structures like "Left coronary artery" matched above).
    m_side = SIDE_PREFIX_RE.match(name.strip())
    if m_side:
        inferred_side = m_side.group(1).lower()
        stripped = m_side.group(2).strip()
        for src in source_order:
            best, grade, method, tied = match_against_index(stripped, za_system, za_ancestors, indexes[src])
            if best:
                return best["canonical_key"], "close", f"{src.lower()}:side_prefix+{method}", inferred_side, None
            if tied and first_ambiguous is None:
                first_ambiguous = (f"{src.lower()}:side_prefix+{method}", tied)

    if first_ambiguous:
        return "", "none", first_ambiguous[0], None, first_ambiguous[1]
    return "", "none", "unmatched", None, None


def load_systems():
    """{path: tree} for every anatomy JSON except palettes, in sorted order."""
    paths = sorted(glob.glob(os.path.join(ANATOMY_DIR, "*.json")))
    return {p: load_json(p, {}) for p in paths if not os.path.basename(p).startswith("palette.")}


def walk_nodes_with_ancestors(systems):
    """Yield (system, node, ancestor_names) in deterministic pre-order."""
    def visit(n, ancestors):
        yield n, ancestors
        nm = base_name(n)
        for c in n.get("children", []):
            yield from visit(c, ancestors + [nm])

    for path, tree in systems.items():
        sys_name = os.path.basename(path)[:-5]
        for node, ancestors in visit(tree, []):
            yield sys_name, node, ancestors


def main(argv=None):
    """Run deterministic Z-Anatomy -> FIPAT mapping and optionally apply keys to anatomy JSONs."""
    parser = argparse.ArgumentParser(description="Map Z-Anatomy nodes onto canonical FIPAT keys.")
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Write TSV map and unmatched/build reports without modifying public/data/anatomy/*.json.",
    )
    args = parser.parse_args(argv)

    overrides = {
        k: v
        for k, v in load_json(STEP["sources"]["overrides"], {}).items()
        if not k.startswith("_")
    }
    fipat_overrides = load_fipat_overrides()
    legacy_keys = load_legacy_keys()
    indexes, canonical_label = load_fipat_index()

    systems = load_systems()
    node_records = []
    originals = []

    for sys_name, node, ancestors in walk_nodes_with_ancestors(systems):
        raw_name = base_name(node)
        # Apply known typo merges from structure_overrides.json (e.g. trailing apostrophe)
        clean_name = raw_name.rstrip(".'").strip() if raw_name in overrides else raw_name
        side = own_side(node["id"]) if node.get("type") == "mesh" else None
        existing_struct = node.get("structure") or ""
        legacy_key = legacy_keys.get(node["id"]) or (existing_struct if LEGACY_KEY_RE.match(existing_struct) else "")
        rec = {
            "system": sys_name,
            "id": node["id"],
            "name": clean_name,
            "type": node.get("type") or "",
            "base_name": clean_name,
            "ancestors": ancestors,
            "side": side,
            "legacy_key": legacy_key,
        }
        node_records.append(rec)
        originals.append((node, rec))

    # Infer missing sides on single-missing-suffix left/right mesh pairs (same rule as structures.py)
    seen = defaultdict(lambda: {"refs": []})
    for rec in node_records:
        seen[(rec["system"], rec["base_name"].lower())]["refs"].append(rec)
    side_report = {"side_inferred": []}
    infer_missing_sides(seen, side_report)

    # Match each node deterministically (caching by (system, base_name, immediate_parent))
    match_cache = {}
    map_rows = []
    unmatched_groups = {}

    for rec in node_records:
        anc_key = tuple(rec["ancestors"])
        cache_key = (rec["system"], rec["base_name"], anc_key)
        if cache_key not in match_cache:
            match_cache[cache_key] = match_structure(
                rec["base_name"], rec["system"], rec["ancestors"], indexes, fipat_overrides
            )
        ckey, grade, method, prefix_side, tied = match_cache[cache_key]

        effective_side = rec.get("side") or (prefix_side if rec["type"] == "mesh" else None)
        rec["matched_key"] = ckey
        rec["effective_side"] = effective_side
        sided_key = ""
        if ckey:
            suffix = ".l" if effective_side == "left" else (".r" if effective_side == "right" else "")
            sided_key = ckey + suffix

        map_rows.append({
            "system": rec["system"],
            "node_id": rec["id"],
            "node_type": rec["type"],
            "base_name": rec["base_name"],
            "side": effective_side or "",
            "key": ckey,
            "sided_key": sided_key,
            "fipat_en": canonical_label.get(ckey, "") if ckey else "",
            "match": grade,
            "method": method,
            "legacy_key": rec["legacy_key"],
        })

        if not ckey:
            uk = (rec["system"], rec["base_name"])
            grp = unmatched_groups.get(uk)
            if not grp:
                unmatched_groups[uk] = {
                    "system": rec["system"],
                    "base_name": rec["base_name"],
                    "node_types": {rec["type"]},
                    "node_count": 1,
                    "parent_path": " / ".join(rec["ancestors"][-3:]),
                    "reason": method,
                    "candidates": " | ".join(tied) if tied else "",
                    "legacy_key": rec["legacy_key"],
                }
            else:
                grp["node_types"].add(rec["type"])
                grp["node_count"] += 1

    write_tsv(
        STEP["outputs"]["map"],
        MAP_FIELDS,
        map_rows,
        header_lines=(
            "Z-Anatomy node -> canonical FIPAT key (TNA:<uid> / TA2:<id> + optional .l/.r side).",
            "Generated by bundles/zanatomy/scripts/map_nodes.py; do not edit by hand.",
            "Z-Anatomy names: CC BY-SA 4.0. FIPAT IDs & terms: CC BY-ND 4.0 (IFAA/FIPAT).",
        ),
    )

    unmatched_rows = []
    for uk in sorted(unmatched_groups):
        g = unmatched_groups[uk]
        unmatched_rows.append({
            **g,
            "node_types": ",".join(sorted(g["node_types"])),
        })
    write_tsv(
        STEP["outputs"]["unmatched"],
        UNMATCHED_FIELDS,
        unmatched_rows,
        header_lines=(
            "Unmatched and ambiguous Z-Anatomy structures from deterministic FIPAT matching.",
            "Generated by bundles/zanatomy/scripts/map_nodes.py for review.",
        ),
    )

    if not args.dry_run:
        for node, rec in originals:
            # Write canonical FIPAT key when matched; leave unmatched structures without a key
            # (clean cut: no legacy S000... keys left behind).
            new_key = rec["matched_key"] or None
            new_side = rec["effective_side"] if node.get("type") == "mesh" else None
            set_tags(node, new_key, new_side)
        for path, tree in systems.items():
            write_json(path, tree)

    # Build summary report
    total_nodes = len(map_rows)
    matched_nodes = sum(1 for r in map_rows if r["key"])
    mesh_rows = [r for r in map_rows if r["node_type"] == "mesh"]
    matched_meshes = sum(1 for r in mesh_rows if r["key"])

    unique_structs = {(r["system"], r["base_name"]): r for r in map_rows}
    matched_structs = sum(1 for r in unique_structs.values() if r["key"])
    ambiguous_structs = sum(1 for r in unmatched_rows if "ambiguous" in r["reason"])

    by_system = {}
    for sys_name in sorted({r["system"] for r in map_rows}):
        s_rows = [r for r in map_rows if r["system"] == sys_name]
        s_meshes = [r for r in s_rows if r["node_type"] == "mesh"]
        s_uniq = {r["base_name"]: r for r in s_rows}
        by_system[sys_name] = {
            "nodes": len(s_rows),
            "nodes_matched": sum(1 for r in s_rows if r["key"]),
            "meshes": len(s_meshes),
            "meshes_matched": sum(1 for r in s_meshes if r["key"]),
            "unique_names": len(s_uniq),
            "unique_matched": sum(1 for r in s_uniq.values() if r["key"]),
            "tna_keys": sum(1 for r in s_uniq.values() if r["key"].startswith("TNA:")),
            "ta2_keys": sum(1 for r in s_uniq.values() if r["key"].startswith("TA2:")),
        }

    report = {
        "dry_run": args.dry_run,
        "nodes_total": total_nodes,
        "nodes_matched": matched_nodes,
        "nodes_unmatched": total_nodes - matched_nodes,
        "meshes_total": len(mesh_rows),
        "meshes_matched": matched_meshes,
        "meshes_unmatched": len(mesh_rows) - matched_meshes,
        "unique_structures": len(unique_structs),
        "unique_matched": matched_structs,
        "unique_unmatched": len(unique_structs) - matched_structs,
        "unique_ambiguous": ambiguous_structs,
        "unique_canonical_keys": len({r["key"] for r in map_rows if r["key"]}),
        "by_match_grade": dict(Counter(r["match"] for r in map_rows)),
        "by_method": dict(Counter(r["method"] for r in map_rows).most_common()),
        "by_key_namespace": {
            "TNA": sum(1 for r in map_rows if r["key"].startswith("TNA:")),
            "TA2": sum(1 for r in map_rows if r["key"].startswith("TA2:")),
            "unmatched": sum(1 for r in map_rows if not r["key"]),
        },
        "sides_on_meshes": dict(Counter(r["side"] or "none" for r in mesh_rows)),
        "side_inferred_pairs": len(side_report["side_inferred"]),
        "by_system": by_system,
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["report"]), exist_ok=True)
    with open(STEP["outputs"]["report"], "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)

    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
