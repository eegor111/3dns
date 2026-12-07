"""
Parse the Foundational Model of Anatomy (FMA v5.1.0) OWL release into native-ID keys, external ID
passports, canonical 1-hop statements, and a FIPAT coverage & supply report.

Why:
    FIPAT (TA2 and TNA) is an official dictionary of anatomical names, not a relational ontology:
    its trees mix parts, kinds, and landmarks under a single "under" relationship. FMA supplies
    explicit mereological (`part of`), vascular/neural branching (`branch of`, `tributary of`),
    innervation, blood supply, drainage, muscle attachment, and neural projection relationships.
    Keeping FMA's native `FMA:<id>` keys intact (ADR 0020) lets Core's crosswalk link FMA to
    FIPAT, UBERON, Wikidata, and 3D meshes at runtime without build-time ID translation.

How:
    1. Stream `fma.owl` inside the cached `fma.zip` to extract all `FMA:<id>` classes (English
       preferred name, synonyms, definition, `rdfs:subClassOf` `is_a` parents, explicit `laterality`
       restrictions, external ID annotations, and `<owl:Restriction>` object property triples) plus
       `<owl:Axiom>` Latin names and `TA98` (`fma:TA_ID`) cross-references.
    2. Stream `puns/pun_fma.owl` for `NamedIndividual` object property assertions and take the union
       with `fma.owl` restrictions, dropping self-loops.
    3. Fold exact inverse property pairs (`regional_part` -> flipped `regional_part_of`,
       `nerve_supply` -> flipped `nerve_supply_of`, etc.) and symmetric pairs (`continuous_with`,
       `articulates_with`, `connected_to`) into deduplicated 1-hop canonical statements mapped to
       verified OBO Relation Ontology (`BFO:` / `RO:`) predicates (or `FMA_REL:` where RO lacks an
       exact equivalent).
    4. Run a read-only coverage & supply diagnostic against existing FIPAT and Wikidata outputs so
       the real reach and tree confirmation rate of FMA v5.1.0 are measured in `build_report.json`.

Requires: fetch.py (the pinned `.temp/source_cache/fma/5.1.0/fma.zip`).

Sources:
    - .temp/source_cache/fma/5.1.0/fma.zip (`fma.owl` and `puns/pun_fma.owl`, UW-SIG FMA v5.1.0, CC BY 4.0)
    - Read-only coverage check against `public/data/fipat/{ta2_tree,tna_tree,aliases}.json` and
      `public/data/wikidata/structures.json` (if present).

Outputs:
    - public/data/fma/keys.json
    - public/data/fma/statements.tsv
    - bundles/fma/maps/passports.sssom.tsv
    - bundles/fma/reports/build_report.json

Usage: python bundles/fma/scripts/build.py
"""
import csv
import importlib.util
import json
import os
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict, deque
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))


def _load_local_fetch():
    """Load this bundle's fetch.py by file path to avoid cross-bundle module name collisions."""
    spec = importlib.util.spec_from_file_location("_fma_fetch", os.path.join(HERE, "fetch.py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_fetch_mod = _load_local_fetch()
VERSION = _fetch_mod.VERSION
ZIP_PATH = _fetch_mod.ZIP_PATH

OUT_DATA_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "fma", "data")
MAPS_DIR = os.path.join(BUNDLE_DIR, "maps")
REPORTS_DIR = os.path.join(BUNDLE_DIR, "reports")

KEYS_OUT_PATH = os.path.join(OUT_DATA_DIR, "keys.json")
STATEMENTS_OUT_PATH = os.path.join(OUT_DATA_DIR, "statements.tsv")
PASSPORTS_TSV_PATH = os.path.join(MAPS_DIR, "passports.sssom.tsv")
REPORT_JSON_PATH = os.path.join(REPORTS_DIR, "build_report.json")

FIPAT_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "fipat", "data")
WIKIDATA_PATH = os.path.join(ROOT_DIR, "extensions", "datasets", "wikidata", "data", "structures.json")

STEP = {
    "name": "fma-build",
    "requires": ["fma-fetch"],
    "sources": {
        "fma_zip": ZIP_PATH,
    },
    "outputs": {
        "keys": KEYS_OUT_PATH,
        "statements": STATEMENTS_OUT_PATH,
        "passports_sssom": PASSPORTS_TSV_PATH,
        "build_report": REPORT_JSON_PATH,
    },
}

OWL_NS = "http://www.w3.org/2002/07/owl#"
RDF_NS = "http://www.w3.org/1999/02/22-rdf-syntax-ns#"
RDFS_NS = "http://www.w3.org/2000/01/rdf-schema#"
FMA_NS = "http://purl.org/sig/ont/fma/"
FMA_CLASS_PREFIX = FMA_NS + "fma"

ABOUT_ATTR = f"{{{RDF_NS}}}about"
RES_ATTR = f"{{{RDF_NS}}}resource"
CLASS_TAG = f"{{{OWL_NS}}}Class"
IND_TAG = f"{{{OWL_NS}}}NamedIndividual"
AXIOM_TAG = f"{{{OWL_NS}}}Axiom"
RESTR_TAG = f"{{{OWL_NS}}}Restriction"
ONPROP_TAG = f"{{{OWL_NS}}}onProperty"
SOMEVAL_TAG = f"{{{OWL_NS}}}someValuesFrom"
HASVAL_TAG = f"{{{OWL_NS}}}hasValue"
SUBCLASS_TAG = f"{{{RDFS_NS}}}subClassOf"
LABEL_TAG = f"{{{RDFS_NS}}}label"
ANNOT_SRC_TAG = f"{{{OWL_NS}}}annotatedSource"
ANNOT_PROP_TAG = f"{{{OWL_NS}}}annotatedProperty"
ANNOT_TGT_TAG = f"{{{OWL_NS}}}annotatedTarget"

PREF_NAME_TAG = f"{{{FMA_NS}}}preferred_name"
SYNONYM_TAG = f"{{{FMA_NS}}}synonym"
DEF_TAG = f"{{{FMA_NS}}}definition"
TA_ID_TAG = f"{{{FMA_NS}}}TA_ID"
LANG_TAG = f"{{{FMA_NS}}}language"
RADLEX_TAG = f"{{{FMA_NS}}}RadLex_ID"
NEUROLEX_TAG = f"{{{FMA_NS}}}Neurolex"
TALAIRACH_TAG = f"{{{FMA_NS}}}Talairach"
FREESURFER_TAG = f"{{{FMA_NS}}}DK__Freesurfer_"
AAL_TAG = f"{{{FMA_NS}}}AAL"
JHU_DTI_TAG = f"{{{FMA_NS}}}JHU_DTI-81"

SPACE_RE = re.compile(r"\s+")
TA98_CODE_RE = re.compile(r"^[A-Za-z]\d+\.\d+\.\d+\.\d+$")

# Verified OBO Relation Ontology (`BFO:` / `RO:`) and `FMA_REL:` mappings.
# Each entry: raw_fma_prop -> (canonical_source_predicate, target_predicate, direction_mode)
# direction_mode:
#   "direct": keep (subj, predicate, obj)
#   "flip":   emit (obj, predicate, subj) so inverse pairs share one canonical direction
#   "sym":    emit once with endpoints ordered numerically (int(subj) <= int(obj))
RELATION_RULES = {
    # Mereology (Part -> Whole)
    "regional_part_of": ("regional_part_of", "BFO:0000050", "direct"),
    "regional_part": ("regional_part_of", "BFO:0000050", "flip"),
    "constitutional_part_of": ("constitutional_part_of", "BFO:0000050", "direct"),
    "constitutional_part": ("constitutional_part_of", "BFO:0000050", "flip"),
    "systemic_part_of": ("systemic_part_of", "BFO:0000050", "direct"),
    "systemic_part": ("systemic_part_of", "BFO:0000050", "flip"),
    "part_of": ("part_of", "BFO:0000050", "direct"),
    "part": ("part_of", "BFO:0000050", "flip"),
    # "related part" is not a real part-of (2026-12-06): own verb, so roll-ups don't follow it.
    "related_part": ("related_part_of", "FMA_REL:related_part_of", "flip"),
    # Branching & membership (Child -> Trunk / Collection)
    "branch_of": ("branch_of", "RO:0002380", "direct"),
    "branch": ("branch_of", "RO:0002380", "flip"),
    "branch__continuity_": ("branch__continuity_", "RO:0002380", "direct"),
    "tributary_of": ("tributary_of", "RO:0002376", "direct"),
    "tributary": ("tributary_of", "RO:0002376", "flip"),
    "member_of": ("member_of", "RO:0002350", "direct"),
    "member": ("member_of", "RO:0002350", "flip"),
    # Innervation, vascular supply, drainage (Nerve/Vessel/Segment -> Target)
    "nerve_supply_of": ("nerve_supply_of", "RO:0002134", "direct"),
    "nerve_supply": ("nerve_supply_of", "RO:0002134", "flip"),
    "arterial_supply_of": ("arterial_supply_of", "RO:0020101", "direct"),
    "arterial_supply": ("arterial_supply_of", "RO:0020101", "flip"),
    "venous_drainage_of": ("venous_drainage_of", "RO:0020102", "direct"),
    "venous_drainage": ("venous_drainage_of", "RO:0020102", "flip"),
    "lymphatic_drainage_of": ("lymphatic_drainage_of", "RO:0002179", "direct"),
    "lymphatic_drainage": ("lymphatic_drainage_of", "RO:0002179", "flip"),
    "drains_into": ("drains_into", "FMA_REL:drains_into", "direct"),
    "receives_drainage_from": ("drains_into", "FMA_REL:drains_into", "flip"),
    "segmental_supply_of": ("segmental_supply_of", "FMA_REL:segmental_supply_of", "direct"),
    "segmental_supply": ("segmental_supply_of", "FMA_REL:segmental_supply_of", "flip"),
    "primary_segmental_supply_of": ("primary_segmental_supply_of", "FMA_REL:primary_segmental_supply_of", "direct"),
    "primary_segmental_supply": ("primary_segmental_supply_of", "FMA_REL:primary_segmental_supply_of", "flip"),
    "secondary_segmental_supply_of": ("secondary_segmental_supply_of", "FMA_REL:secondary_segmental_supply_of", "direct"),
    "secondary_segmental_supply": ("secondary_segmental_supply_of", "FMA_REL:secondary_segmental_supply_of", "flip"),
    "segmental_composition_of": ("segmental_composition_of", "FMA_REL:segmental_composition_of", "direct"),
    "segmental_composition": ("segmental_composition_of", "FMA_REL:segmental_composition_of", "flip"),
    # Neural & lymphatic pathways
    "afferent_to": ("afferent_to", "FMA_REL:afferent_to", "direct"),
    "efferent_to": ("afferent_to", "FMA_REL:afferent_to", "flip"),
    "sends_output_to": ("sends_output_to", "FMA_REL:sends_output_to", "direct"),
    "receives_input_from": ("sends_output_to", "FMA_REL:sends_output_to", "flip"),
    "input_from": ("sends_output_to", "FMA_REL:sends_output_to", "flip"),
    "projects_to": ("projects_to", "FMA_REL:projects_to", "direct"),
    "receives_projection": ("projects_to", "FMA_REL:projects_to", "flip"),
    "projects_from": ("projects_from", "FMA_REL:projects_from", "direct"),
    "has_projection": ("projects_from", "FMA_REL:projects_from", "flip"),
    # Musculoskeletal attachments & joints
    "attaches_to": ("attaches_to", "RO:0002371", "direct"),
    "receives_attachment_from": ("attaches_to", "RO:0002371", "flip"),
    "has_origin": ("has_origin", "RO:0002372", "direct"),
    "origin_of": ("has_origin", "RO:0002372", "flip"),
    "has_insertion": ("has_insertion", "RO:0002373", "direct"),
    "insertion_of": ("has_insertion", "RO:0002373", "flip"),
    "articulates_with": ("articulates_with", "FMA_REL:articulates_with", "sym"),
    # Spatial, containment & topological relations
    "contained_in": ("contained_in", "RO:0001025", "direct"),
    "contains": ("contained_in", "RO:0001025", "flip"),
    "has_location": ("has_location", "RO:0001025", "direct"),
    "location_of": ("has_location", "RO:0001025", "flip"),
    "continuous_with": ("continuous_with", "RO:0002150", "sym"),
    # Directed (2026-12-06): RO:0002150 is symmetric and would lose which end is proximal.
    "continuous_proximally_with": ("continuous_proximally_with", "FMA_REL:continuous_proximally_with", "direct"),
    "continuous_distally_with": ("continuous_proximally_with", "FMA_REL:continuous_proximally_with", "flip"),
    "connected_to": ("connected_to", "RO:0002170", "sym"),
    "bounds": ("bounds", "RO:0002000", "direct"),
    "bounded_by": ("bounds", "RO:0002000", "flip"),
    "surrounded_by": ("surrounded_by", "RO:0002219", "direct"),
    "surrounds": ("surrounded_by", "RO:0002219", "flip"),
    "adjacent_to": ("adjacent_to", "RO:0002220", "direct"),
    "anterior_to": ("anterior_to", "FMA_REL:anterior_to", "direct"),
    "posterior_to": ("posterior_to", "FMA_REL:posterior_to", "direct"),
    "superior_to": ("superior_to", "FMA_REL:superior_to", "direct"),
    "inferior_to": ("inferior_to", "FMA_REL:inferior_to", "direct"),
    "medial_to": ("medial_to", "FMA_REL:medial_to", "direct"),
    "lateral_to": ("lateral_to", "FMA_REL:lateral_to", "direct"),
    "proximal_to": ("proximal_to", "FMA_REL:proximal_to", "direct"),
    "distal_to": ("distal_to", "FMA_REL:distal_to", "direct"),
    "direct_left_of": ("direct_left_of", "FMA_REL:direct_left_of", "direct"),
    "direct_right_of": ("direct_right_of", "FMA_REL:direct_right_of", "direct"),
    "left_lateral_to": ("left_lateral_to", "FMA_REL:left_lateral_to", "direct"),
    "right_lateral_to": ("right_lateral_to", "FMA_REL:right_lateral_to", "direct"),
    "left_medial_to": ("left_medial_to", "FMA_REL:left_medial_to", "direct"),
    "right_medial_to": ("right_medial_to", "FMA_REL:right_medial_to", "direct"),
    "anteromedial_to": ("anteromedial_to", "FMA_REL:anteromedial_to", "direct"),
    "anterolateral_to": ("anterolateral_to", "FMA_REL:anterolateral_to", "direct"),
    "anteroinferior_to": ("anteroinferior_to", "FMA_REL:anteroinferior_to", "direct"),
    "anterosuperior_to": ("anterosuperior_to", "FMA_REL:anterosuperior_to", "direct"),
    "posteromedial_to": ("posteromedial_to", "FMA_REL:posteromedial_to", "direct"),
    "posterolateral_to": ("posterolateral_to", "FMA_REL:posterolateral_to", "direct"),
    "posteroinferior_to": ("posteroinferior_to", "FMA_REL:posteroinferior_to", "direct"),
    "posterosuperior_to": ("posterosuperior_to", "FMA_REL:posterosuperior_to", "direct"),
    "inferomedial_to": ("inferomedial_to", "FMA_REL:inferomedial_to", "direct"),
    "inferolateral_to": ("inferolateral_to", "FMA_REL:inferolateral_to", "direct"),
    "superomedial_to": ("superomedial_to", "FMA_REL:superomedial_to", "direct"),
    "superolateral_to": ("superolateral_to", "FMA_REL:superolateral_to", "direct"),
    "external_to": ("external_to", "FMA_REL:external_to", "direct"),
    # Developmental & fusion relations
    "develops_from": ("develops_from", "RO:0002202", "direct"),
    "develops_into": ("develops_from", "RO:0002202", "flip"),
    "derives_from": ("derives_from", "RO:0001000", "direct"),
    "derives": ("derives_from", "RO:0001000", "flip"),
    "matures_from": ("matures_from", "FMA_REL:matures_from", "direct"),
    "matures_into": ("matures_from", "FMA_REL:matures_from", "flip"),
    "transforms_from": ("transforms_from", "FMA_REL:transforms_from", "direct"),
    "transforms_into": ("transforms_from", "FMA_REL:transforms_from", "flip"),
    "fuses_with": ("fuses_with", "FMA_REL:fuses_with", "direct"),
    "fusion_of": ("fusion_of", "FMA_REL:fusion_of", "direct"),
    "merges_with": ("merges_with", "FMA_REL:merges_with", "direct"),
    "adheres_to": ("adheres_to", "FMA_REL:adheres_to", "direct"),
    "germ_origin": ("germ_origin", "FMA_REL:germ_origin", "direct"),
    "corresponds_to": ("corresponds_to", "FMA_REL:corresponds_to", "direct"),
}

CURIE_MAP = {
    "FMA": "http://purl.org/sig/ont/fma/fma",
    "TA98": "https://ifaa.unifr.ch/Public/EntryPage/TA98%20Tree/Entity%20TA98%20EN/",
    "RADLEX": "http://radlex.org/RID/",
    "skos": "http://www.w3.org/2004/02/skos/core#",
    "semapv": "https://w3id.org/semapv/vocab/",
}


def norm_text(text):
    """Collapse internal whitespace and strip outer spaces."""
    return SPACE_RE.sub(" ", text).strip()


def iri_to_fma_id(iri):
    """Convert an FMA class IRI (`.../fma0323583`) into canonical numeric string `323583`."""
    if not iri or not iri.startswith(FMA_CLASS_PREFIX):
        return None
    suffix = iri[len(FMA_CLASS_PREFIX):]
    if not suffix.isdigit():
        return None
    return suffix.lstrip("0") or "0"


def fma_curie(num_id):
    """Format a normalized numeric FMA ID string as `FMA:<id>`."""
    return f"FMA:{num_id}"


def parse_fma_owl(zf):
    """Stream `fma.owl` from the cached zip for class records, restrictions, TA98, and Latin terms."""
    classes = {}
    ta98_by_id = defaultdict(list)
    latin_by_id = defaultdict(list)
    ext_counts = Counter()
    raw_restrictions = []
    skipped_restrictions = Counter()

    with zf.open("fma.owl", "r") as f:
        ctx = ET.iterparse(f, events=("start", "end"))
        _, root = next(ctx)
        for ev, el in ctx:
            if ev != "end":
                continue
            tag = el.tag
            if tag == CLASS_TAG:
                fid = iri_to_fma_id(el.attrib.get(ABOUT_ATTR, ""))
                if fid is not None:
                    pref_name = ""
                    rdfs_label = ""
                    synonyms = []
                    definition = ""
                    is_a = []
                    laterality = None
                    radlex = []
                    neurolex = []
                    talairach = []
                    freesurfer = []
                    aal = []
                    jhu_dti = []

                    for ch in el:
                        ct = ch.tag
                        if ct == PREF_NAME_TAG and ch.text and not pref_name:
                            pref_name = norm_text(ch.text)
                        elif ct == LABEL_TAG and ch.text and not rdfs_label:
                            rdfs_label = norm_text(ch.text)
                        elif ct == SYNONYM_TAG and ch.text:
                            syn = norm_text(ch.text)
                            if syn and syn not in synonyms:
                                synonyms.append(syn)
                        elif ct == DEF_TAG and ch.text and not definition:
                            definition = norm_text(ch.text)
                        elif ct == RADLEX_TAG and ch.text:
                            val = norm_text(ch.text)
                            if val:
                                radlex.append(val)
                                ext_counts["radlex"] += 1
                        elif ct == NEUROLEX_TAG and ch.text:
                            val = norm_text(ch.text)
                            if val:
                                neurolex.append(val)
                                ext_counts["neurolex"] += 1
                        elif ct == TALAIRACH_TAG and ch.text:
                            ext_counts["talairach"] += 1
                            talairach.append(norm_text(ch.text))
                        elif ct == FREESURFER_TAG and ch.text:
                            ext_counts["freesurfer"] += 1
                            freesurfer.append(norm_text(ch.text))
                        elif ct == AAL_TAG and ch.text:
                            ext_counts["aal"] += 1
                            aal.append(norm_text(ch.text))
                        elif ct == JHU_DTI_TAG and ch.text:
                            ext_counts["jhu_dti81"] += 1
                            jhu_dti.append(norm_text(ch.text))
                        elif ct == SUBCLASS_TAG:
                            parent_res = ch.attrib.get(RES_ATTR, "")
                            if parent_res:
                                pid = iri_to_fma_id(parent_res)
                                if pid and pid not in is_a:
                                    is_a.append(pid)
                            else:
                                for r in ch.iter(RESTR_TAG):
                                    op = r.find(ONPROP_TAG)
                                    if op is None:
                                        continue
                                    pname = op.attrib.get(RES_ATTR, "").rsplit("/", 1)[-1]
                                    if pname == "laterality":
                                        hv = r.find(HASVAL_TAG)
                                        if hv is not None and hv.text:
                                            v = hv.text.strip().lower()
                                            if v in ("left", "right"):
                                                laterality = v
                                        continue
                                    sv = r.find(SOMEVAL_TAG)
                                    if sv is not None:
                                        oid = iri_to_fma_id(sv.attrib.get(RES_ATTR, ""))
                                        if oid is not None:
                                            if pname in RELATION_RULES:
                                                raw_restrictions.append((fid, pname, oid))
                                            else:
                                                skipped_restrictions[pname] += 1
                                        else:
                                            skipped_restrictions[pname + " (non-fma)"] += 1

                    en = pref_name or rdfs_label
                    rec = {"en": en}
                    if synonyms:
                        clean_syns = [s for s in synonyms if s != en]
                        if clean_syns:
                            rec["synonyms"] = clean_syns
                    if definition:
                        rec["def"] = definition
                    if is_a:
                        rec["isA"] = [fma_curie(p) for p in is_a]
                    if laterality:
                        rec["lat"] = laterality
                    if radlex:
                        rec["radlex"] = radlex
                    if neurolex:
                        rec["neurolex"] = neurolex
                    classes[fid] = rec

                el.clear()
                root.clear()

            elif tag == AXIOM_TAG:
                src_el = el.find(ANNOT_SRC_TAG)
                fid = iri_to_fma_id(src_el.attrib.get(RES_ATTR, "")) if src_el is not None else None
                if fid is not None:
                    ta_vals = []
                    lang = None
                    tgt = None
                    for ch in el:
                        if ch.tag == TA_ID_TAG and ch.text:
                            code = norm_text(ch.text).upper()
                            if TA98_CODE_RE.match(code):
                                ta_vals.append(code)
                        elif ch.tag == LANG_TAG and ch.text:
                            lang = norm_text(ch.text)
                        elif ch.tag == ANNOT_TGT_TAG and ch.text:
                            tgt = norm_text(ch.text)
                    for code in ta_vals:
                        if code not in ta98_by_id[fid]:
                            ta98_by_id[fid].append(code)
                    if lang == "Latin" and tgt:
                        if tgt not in latin_by_id[fid]:
                            latin_by_id[fid].append(tgt)
                el.clear()
                root.clear()

            elif el in root:
                el.clear()
                root.clear()

    for fid, codes in ta98_by_id.items():
        if fid in classes:
            classes[fid]["ta98"] = codes
    for fid, lats in latin_by_id.items():
        if fid in classes:
            classes[fid]["la"] = lats[0]
            if len(lats) > 1:
                classes[fid]["laAlt"] = lats[1:]

    return classes, raw_restrictions, skipped_restrictions, ext_counts


def parse_pun_fma_owl(zf):
    """Stream `puns/pun_fma.owl` for `NamedIndividual` object property assertions between FMA classes."""
    raw_pun = []
    skipped_pun = Counter()
    with zf.open("puns/pun_fma.owl", "r") as f:
        ctx = ET.iterparse(f, events=("start", "end"))
        _, root = next(ctx)
        for ev, el in ctx:
            if ev != "end":
                continue
            if el.tag == IND_TAG:
                fid = iri_to_fma_id(el.attrib.get(ABOUT_ATTR, ""))
                if fid is not None:
                    for ch in el:
                        if ch.tag.startswith(f"{{{FMA_NS}}}"):
                            pname = ch.tag[len(FMA_NS) + 2:]
                            oid = iri_to_fma_id(ch.attrib.get(RES_ATTR, ""))
                            if oid is not None:
                                if pname in RELATION_RULES:
                                    raw_pun.append((fid, pname, oid))
                                else:
                                    skipped_pun[pname] += 1
                            else:
                                skipped_pun[pname + " (non-fma)"] += 1
                el.clear()
                root.clear()
            elif el in root:
                el.clear()
                root.clear()
    return raw_pun, skipped_pun


def build_statements(classes, raw_restrictions, raw_pun):
    """Merge owl:Restriction and pun triples into deduplicated 1-hop canonical statements."""
    restr_set = set(raw_restrictions)
    pun_set = set(raw_pun)
    combined = restr_set | pun_set

    self_loops = 0
    unknown_endpoints = 0
    canon_set = set()
    raw_by_prop = Counter()

    for sid, pname, oid in combined:
        raw_by_prop[pname] += 1
        if sid == oid:
            self_loops += 1
            continue
        if sid not in classes or oid not in classes:
            unknown_endpoints += 1
            continue

        src_pred, obo_pred, mode = RELATION_RULES[pname]
        if mode == "direct":
            a, b = sid, oid
        elif mode == "flip":
            a, b = oid, sid
        else:  # "sym"
            a, b = (sid, oid) if int(sid) <= int(oid) else (oid, sid)
        canon_set.add((a, obo_pred, b, src_pred))

    statements = sorted(canon_set, key=lambda row: (int(row[0]), row[3], int(row[2]), row[1]))
    stats = {
        "raw_restrictions": len(restr_set),
        "raw_pun_triples": len(pun_set),
        "raw_union_triples": len(combined),
        "only_in_restrictions": len(restr_set - pun_set),
        "only_in_pun": len(pun_set - restr_set),
        "self_loops_dropped": self_loops,
        "unknown_endpoints_dropped": unknown_endpoints,
        "canonical_statements": len(statements),
        "raw_by_property": dict(raw_by_prop.most_common()),
        "canonical_by_source_predicate": dict(Counter(r[3] for r in statements).most_common()),
        "canonical_by_predicate": dict(Counter(r[1] for r in statements).most_common()),
    }
    return statements, stats


def write_outputs(classes, statements):
    """Write `keys.json`, `statements.tsv`, and `passports.sssom.tsv`."""
    os.makedirs(OUT_DATA_DIR, exist_ok=True)
    os.makedirs(MAPS_DIR, exist_ok=True)

    sorted_keys = {
        fma_curie(fid): classes[fid]
        for fid in sorted(classes, key=int)
    }
    keys_payload = {
        "about": (
            "Native FMA v5.1.0 class dictionary keyed by FMA:<id> (English preferred name, optional "
            "Latin name, synonyms, definition, direct isA parents, explicit laterality, TA98/RadLex/Neurolex IDs)."
        ),
        "source": "Foundational Model of Anatomy (FMA) v5.1.0, Structural Informatics Group, University of Washington",
        "licence": "CC-BY-4.0",
        "version": VERSION,
        "keys": sorted_keys,
    }
    with open(KEYS_OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(keys_payload, f, ensure_ascii=False, separators=(",", ":"))

    stmt_fields = ("subject", "predicate", "object", "source_predicate", "knowledge_level", "source")
    with open(STATEMENTS_OUT_PATH, "w", encoding="utf-8", newline="\n") as f:
        writer = csv.writer(f, delimiter="\t", lineterminator="\n")
        writer.writerow(stmt_fields)
        src_tag = f"fma:{VERSION}"
        for sid, obo_pred, oid, src_pred in statements:
            writer.writerow((fma_curie(sid), obo_pred, fma_curie(oid), src_pred, "definition", src_tag))

    sssom_fields = (
        "subject_id",
        "subject_label",
        "predicate_id",
        "object_id",
        "object_label",
        "mapping_justification",
        "match_method",
        "review",
        "comment",
    )
    header = [
        "mapping_set_id: 3dns/bundles/fma/passports",
        "license: https://creativecommons.org/publicdomain/zero/1.0/",
        f"mapping_date: {date.today().isoformat()}",
        "mapping_tool: bundles/fma/scripts/build.py",
        f"subject_vocabulary: FMA v{VERSION} (FMA:<id>)",
        "curie_map:",
    ] + [f"  {p}: {u}" for p, u in CURIE_MAP.items()]

    sssom_rows = []
    for fid in sorted(classes, key=int):
        rec = classes[fid]
        curie = fma_curie(fid)
        lbl = rec["en"]
        for code in rec.get("ta98", []):
            sssom_rows.append((
                curie, lbl, "skos:exactMatch", f"TA98:{code}", "",
                "semapv:ManualMappingCuration", "fma:TA_ID", "unreviewed", "",
            ))
        for rid in rec.get("radlex", []):
            sssom_rows.append((
                curie, lbl, "skos:exactMatch", f"RADLEX:{rid}", "",
                "semapv:ManualMappingCuration", "fma:RadLex_ID", "unreviewed", "",
            ))

    with open(PASSPORTS_TSV_PATH, "w", encoding="utf-8", newline="\n") as f:
        for line in header:
            f.write(f"# {line}\n")
        writer = csv.writer(f, delimiter="\t", lineterminator="\n")
        writer.writerow(sssom_fields)
        writer.writerows(sssom_rows)

    return len(sssom_rows)


def compute_fipat_coverage(classes, statements):
    """Measure read-only FIPAT reach, supply completeness, and FIPAT tree edge confirmation."""
    ta2_path = os.path.join(FIPAT_DIR, "ta2_tree.json")
    tna_path = os.path.join(FIPAT_DIR, "tna_tree.json")
    if not (os.path.exists(ta2_path) and os.path.exists(tna_path)):
        return {"status": "skipped (public/data/fipat not built)"}

    with open(ta2_path, encoding="utf-8") as f:
        ta2 = json.load(f)
    with open(tna_path, encoding="utf-8") as f:
        tna = json.load(f)

    wd_structures = {}
    if os.path.exists(WIKIDATA_PATH):
        with open(WIKIDATA_PATH, encoding="utf-8") as f:
            wd_structures = json.load(f).get("structures", {})

    # Unique TA98 -> FMA map from FMA's own TA_ID annotations
    ta98_to_fmas = defaultdict(set)
    for fid, rec in classes.items():
        for code in rec.get("ta98", []):
            ta98_to_fmas[code].add(fid)
    unique_ta98 = {code: next(iter(fids)) for code, fids in ta98_to_fmas.items() if len(fids) == 1}

    fipat_structures = {}  # key -> {"ns": "TA2"|"TNA", "tna_fma": str|None}
    ta2_edges = set()
    tna_edges = set()

    def walk(nodes, ns, parent_key, edge_set):
        for n in nodes:
            key = n.get("key")
            kind = n.get("kind", "structure")
            if key and kind == "structure":
                info = fipat_structures.setdefault(key, {"ns": key.split(":", 1)[0], "tna_fma": None})
                if n.get("fma") and not info["tna_fma"]:
                    info["tna_fma"] = str(n["fma"]).lstrip("0") or "0"
                if parent_key and parent_key != key:
                    edge_set.add((parent_key, key))
            walk(n.get("children", []), ns, key if (key and kind == "structure") else None, edge_set)

    walk(tna.get("roots", []), "TNA", None, tna_edges)
    walk(ta2.get("roots", []), "TA2", None, ta2_edges)

    key_to_fma = {}
    match_source = Counter()
    missing_from_fma51 = 0
    for key, info in fipat_structures.items():
        fid = None
        src = None
        if info["tna_fma"]:
            if info["tna_fma"] in classes:
                fid = info["tna_fma"]
                src = "tna_direct_fma"
            else:
                missing_from_fma51 += 1
        if fid is None and key in wd_structures:
            ids = wd_structures[key].get("ids", {})
            wd_fma = ids.get("fma")
            if wd_fma:
                norm_fma = str(wd_fma).lstrip("0") or "0"
                if norm_fma in classes:
                    fid = norm_fma
                    src = "wikidata_fma"
                else:
                    missing_from_fma51 += 1
            elif ids.get("ta98"):
                code = str(ids["ta98"]).upper()
                if code in unique_ta98:
                    fid = unique_ta98[code]
                    src = "wikidata_ta98_to_fma"
        if fid is not None:
            key_to_fma[key] = fid
            match_source[src] += 1

    # Index FMA graph for richness + tree confirmation checks
    part_parents = defaultdict(set)
    branch_parents = defaultdict(set)
    loc_parents = defaultdict(set)
    isa_parents = defaultdict(set)
    touched_by_src_pred = defaultdict(set)

    for fid, rec in classes.items():
        for p_curie in rec.get("isA", []):
            isa_parents[fid].add(p_curie[4:])

    for sid, obo_pred, oid, src_pred in statements:
        touched_by_src_pred[src_pred].add(sid)
        touched_by_src_pred[src_pred].add(oid)
        if obo_pred == "BFO:0000050":
            part_parents[sid].add(oid)
        elif obo_pred in ("RO:0002380", "RO:0002376"):
            branch_parents[sid].add(oid)
        elif obo_pred == "RO:0001025":
            loc_parents[sid].add(oid)

    matched_fids = set(key_to_fma.values())
    richness_groups = {
        "any_part_of": ("regional_part_of", "constitutional_part_of", "systemic_part_of", "part_of", "related_part_of"),
        "branch_of": ("branch_of", "branch__continuity_"),
        "tributary_of": ("tributary_of",),
        "nerve_supply_of": ("nerve_supply_of",),
        "arterial_supply_of": ("arterial_supply_of",),
        "venous_drainage_of": ("venous_drainage_of",),
        "lymphatic_drainage_of": ("lymphatic_drainage_of",),
        "segmental_supply_of": ("segmental_supply_of", "primary_segmental_supply_of", "secondary_segmental_supply_of"),
        "musculoskeletal_attach_origin_insert": ("attaches_to", "has_origin", "has_insertion"),
        "neural_or_lymph_projections": ("afferent_to", "sends_output_to", "projects_to", "projects_from"),
        "continuous_with": ("continuous_with", "continuous_proximally_with"),
    }
    matched_richness = {}
    for gname, props in richness_groups.items():
        u = set()
        for p in props:
            u |= touched_by_src_pred[p]
        matched_richness[gname] = len(matched_fids & u)

    def reachable(start, adj, max_hops=12):
        seen = set()
        q = deque([(start, 0)])
        while q:
            cur, d = q.popleft()
            if d >= max_hops:
                continue
            for nxt in adj.get(cur, ()):
                if nxt not in seen:
                    seen.add(nxt)
                    q.append((nxt, d + 1))
        return seen

    def confirm_edges(edges):
        counts = Counter()
        for pkey, ckey in edges:
            pf = key_to_fma.get(pkey)
            cf = key_to_fma.get(ckey)
            if not pf or not cf:
                counts["unmapped_endpoint"] += 1
                continue
            counts["both_mapped"] += 1
            if pf == cf:
                counts["same_fma_class"] += 1
            elif pf in part_parents.get(cf, ()):
                counts["part_of_1hop"] += 1
            elif pf in branch_parents.get(cf, ()):
                counts["branch_or_tributary_1hop"] += 1
            elif pf in loc_parents.get(cf, ()):
                counts["located_in_1hop"] += 1
            elif pf in isa_parents.get(cf, ()):
                counts["is_a_1hop"] += 1
            elif pf in reachable(cf, part_parents):
                counts["part_of_ancestor"] += 1
            elif pf in reachable(cf, isa_parents):
                counts["is_a_ancestor"] += 1
            else:
                counts["unconfirmed_by_fma"] += 1
        return dict(sorted(counts.items()))

    tna_total = sum(1 for k in fipat_structures if k.startswith("TNA:"))
    ta2_total = sum(1 for k in fipat_structures if k.startswith("TA2:"))
    tna_matched = sum(1 for k in key_to_fma if k.startswith("TNA:"))
    ta2_matched = sum(1 for k in key_to_fma if k.startswith("TA2:"))

    return {
        "fipat_structures_total": len(fipat_structures),
        "fipat_structures_matched_to_fma": len(key_to_fma),
        "by_namespace": {
            "TNA": {"total": tna_total, "matched": tna_matched},
            "TA2": {"total": ta2_total, "matched": ta2_matched},
        },
        "match_sources": dict(match_source.most_common()),
        "referenced_fma_missing_from_5_1_0": missing_from_fma51,
        "unique_matched_fma_classes": len(matched_fids),
        "matched_fma_classes_with_relation": matched_richness,
        "fipat_tree_edges": {
            "TNA": confirm_edges(tna_edges),
            "TA2": confirm_edges(ta2_edges),
        },
    }


def main():
    """Build native FMA v5.1.0 keys, statements, SSSOM passports, and FIPAT coverage report."""
    if not os.path.exists(ZIP_PATH):
        raise SystemExit(f"Missing {ZIP_PATH}. Run python bundles/fma/scripts/fetch.py first.")

    with zipfile.ZipFile(ZIP_PATH, "r") as zf:
        classes, raw_restrictions, skipped_restr, ext_counts = parse_fma_owl(zf)
        raw_pun, skipped_pun = parse_pun_fma_owl(zf)

    statements, stmt_stats = build_statements(classes, raw_restrictions, raw_pun)
    sssom_rows = write_outputs(classes, statements)
    coverage = compute_fipat_coverage(classes, statements)

    report = {
        "version": VERSION,
        "classes_total": len(classes),
        "classes_with_latin": sum(1 for r in classes.values() if "la" in r),
        "classes_with_synonyms": sum(1 for r in classes.values() if "synonyms" in r),
        "classes_with_definition": sum(1 for r in classes.values() if "def" in r),
        "classes_with_laterality": dict(Counter(r["lat"] for r in classes.values() if "lat" in r)),
        "classes_with_ta98": sum(1 for r in classes.values() if "ta98" in r),
        "sssom_passport_rows": sssom_rows,
        "external_annotations_seen": dict(ext_counts.most_common()),
        "statements": stmt_stats,
        "skipped_properties_fma_owl": dict(skipped_restr.most_common()),
        "skipped_properties_pun_fma": dict(skipped_pun.most_common()),
        "fipat_coverage": coverage,
        "output_bytes": {
            "keys.json": os.path.getsize(KEYS_OUT_PATH),
            "statements.tsv": os.path.getsize(STATEMENTS_OUT_PATH),
            "passports.sssom.tsv": os.path.getsize(PASSPORTS_TSV_PATH),
        },
    }

    os.makedirs(REPORTS_DIR, exist_ok=True)
    with open(REPORT_JSON_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print("FMA build complete:")
    print(
        f"  Classes: {report['classes_total']} "
        f"(Latin: {report['classes_with_latin']}, TA98: {report['classes_with_ta98']}, "
        f"defs: {report['classes_with_definition']}, laterality: {report['classes_with_laterality']})"
    )
    print(
        f"  Statements: {stmt_stats['canonical_statements']} canonical 1-hop "
        f"(union {stmt_stats['raw_union_triples']}, self-loops dropped: {stmt_stats['self_loops_dropped']})"
    )
    print(f"  SSSOM passports: {sssom_rows} rows")
    print(f"  Output bytes: {report['output_bytes']}")
    print(f"  FIPAT reach: {coverage.get('by_namespace')} | matched={coverage.get('fipat_structures_matched_to_fma')}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
