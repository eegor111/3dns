"""
Deterministic Pass A term linking (no AI) for OpenStax Anatomy and Physiology 2e (M3).

Strictly offline: reads only existing repo datasets:
- canonical FIPAT structure keys: public/data/fipat/{tna_tree.json, ta2_tree.json}
  (official English names, official synonyms, US/UK spellings, short-code stripped forms,
  hyphen/AE->E/plural variants, plus optional exact Wikidata/Wikipedia article titles)
- public/data/substances.json (names and synonyms for hormones, neurotransmitters, ions, metabolites)
- public/data/text/openstax/{toc.json,index.json,sections/*.json}

Why:
    Links OpenStax textbook prose directly onto canonical FIPAT keys (TNA:<uid> / TA2:<id>)
    so selecting any 3D mesh or FIPAT Explorer item surfaces its matching textbook sections.

How:
    1. Load canonical FIPAT structures (kind="structure") and their official English synonyms,
       skipping any phrase claimed by more than one structure key at the same rank.
    2. Build an offline trie over structure phrases, endogenous substances, and OpenStax index terms.
    3. Scan every textbook section (paragraphs, tables, callouts, glossary, exercises) and emit
       non-overlapping mentions to links.json plus coverage counts to openstax_links_report.json.

Requires: fipat-build (public/data/fipat/{tna_tree.json, ta2_tree.json}), openstax fetch.

Sources:
    - public/data/fipat/{tna_tree.json, ta2_tree.json} (FIPAT/IFAA, CC BY-ND 4.0)
    - bundles/wikidata/maps/structures.sssom.tsv (optional exact enwiki titles, CC0-1.0)
    - public/data/substances.json (CC0 / ODbL / CC BY-SA 4.0)
    - public/data/text/openstax/{toc.json, index.json, sections/*.json} (CC BY-NC-SA 4.0)

Outputs:
    - public/data/text/openstax/links.json (section -> sorted non-overlapping mentions)
    - bundles/openstax/reports/openstax_links_report.json (coverage + unmatched terms)

Usage:
    npm run openstax:link
    npm run openstax:link -- --section m46676
"""
import argparse
import csv
import json
import os
import re
import sys
from collections import Counter
from datetime import date

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))
for p in (ROOT_DIR, CURRENT_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from fetch_openstax import OUT_DIR, SECTIONS_DIR, write_utf8_json  # noqa: E402
from pipeline import ui  # noqa: E402

FIPAT_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "fipat", "data")
TNA_TREE_PATH = os.path.join(FIPAT_DIR, "tna_tree.json")
TA2_TREE_PATH = os.path.join(FIPAT_DIR, "ta2_tree.json")
WIKIDATA_MAP_PATH = os.path.join(ROOT_DIR, "bundles", "wikidata", "maps", "structures.sssom.tsv")
STRUCTURES_PATH = TA2_TREE_PATH  # retained export symbol for legacy imports


def load_json(path, default=None):
    """Read a UTF-8 JSON file, returning `default` when the file does not exist."""
    if not os.path.exists(path):
        return default
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


SUBSTANCES_PATH = os.path.join(ROOT_DIR, "public", "data", "substances.json")
INDEX_PATH = os.path.join(OUT_DIR, "index.json")
TOC_PATH = os.path.join(OUT_DIR, "toc.json")
LINKS_PATH = os.path.join(OUT_DIR, "links.json")
REPORT_PATH = os.path.join(BUNDLE_DIR, "reports", "openstax_links_report.json")

STEP = {
    "name": "openstax-link",
    "requires": ["fipat-build"],
    "sources": {
        "tna_tree": TNA_TREE_PATH,
        "ta2_tree": TA2_TREE_PATH,
        "wikidata_map": WIKIDATA_MAP_PATH,
        "substances": SUBSTANCES_PATH,
        "toc": TOC_PATH,
        "index": INDEX_PATH,
    },
    "outputs": {
        "links": LINKS_PATH,
        "report": REPORT_PATH,
    },
}

SHORT_CODE_RE = re.compile(r"\s*\([A-Za-z0-9+]{1,6}\)\s*$")
WIKI_DISAMBIG_RE = re.compile(r"\s*\([^)]+\)\s*$")
INNER_PARENS_RE = re.compile(r"\s*\(([^)]{1,24})\)\s*")
TOKEN_RE = re.compile(r"[A-Za-z0-9\u00C0-\u024F\u0370-\u03FF]+(?:[’'][A-Za-z0-9\u00C0-\u024F\u0370-\u03FF]+)?")
POSSESSIVE_RE = re.compile(r"[’']s$")
SYNTHETIC_CHEM_RE = re.compile(r"[\[\]{}|=;]")

# Qualifiers that indicate a wikipedia redirect is broader or loses anatomical specificity.
SPECIFICITY_QUALIFIERS = {
    "left", "right", "anterior", "posterior", "superior", "inferior",
    "medial", "lateral", "intermediate", "superficial", "deep", "accessory",
    "ascending", "descending", "transverse", "internal", "external",
    "branch", "part", "segment", "system", "lobe", "head",
}

# Two-letter uppercase English/abbreviation strings too ambiguous to link as a substance symbol.
SKIP_SUBSTANCE_CODES_2 = {
    "NO", "CO", "IN", "AT", "AS", "OR", "TO", "IS", "IT", "IF", "BE", "BY",
    "DO", "GO", "HE", "ME", "MY", "OF", "ON", "OX", "SO", "UP", "US", "WE",
    "AM", "AN", "PC", "CA", "CT", "LA", "PA", "PE", "PG", "PL", "PP", "PS",
    "CP", "EP", "HA", "HC", "KC", "ML", "NT", "OT", "PY", "RB", "SF", "SK",
    "SP", "VN", "AG", "BK", "AA", "CG", "DP", "E1", "F2", "FS", "GU", "GX",
}

# Exact-case short symbols that collide with major anatomical/physiological concepts in A&P 2e:
# CSF (cerebrospinal fluid), SAM (sympatho-adreno-medullary axis), TCA (citric acid cycle),
# C4/C5/C8 (cervical/spinal levels), His/Met/Pro (English words), FST/RCS/GHIH (ambiguous/prepropeptide tags).
SKIP_SUBSTANCE_SYMBOLS = {
    "CSF", "SAM", "TCA", "FST", "RCS", "GHIH", "MLT",
    "C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8",
    "T1", "T2", "L1", "L2", "L3", "L4", "L5", "S1", "S2",
    "His", "Met", "Pro",
}

# Normal words (>= 4 chars) that are ambiguous English / clinical nouns when matched bare.
AMBIGUOUS_SUBSTANCE_WORDS = {
    "compound", "compounds", "pure", "lead", "gold", "light", "fast",
    "speed", "glass", "chalk", "proton", "protons",
}

# Following anatomy nouns indicate "retinal" is an adjective ("retinal ganglion"), not retinal chromophore.
RETINAL_ADJECTIVE_FOLLOWERS = {
    "artery", "arteries", "vein", "veins", "ganglion", "cell", "cells", "neuron",
    "neurons", "layer", "layers", "pigment", "epithelium", "detachment", "tear",
    "bipolar", "photoreceptor", "photoreceptors", "receptor", "receptors", "axon", "axons",
    "disparity", "image", "images", "vessel", "vessels", "nerve", "damage", "disease",
}

D_BIO_SUGAR_KEYS = {
    "d-fructose", "d-fucose", "d-galactose", "d-glucosamine", "d-glucose",
    "d-mannose", "d-xylose",
}

# Official FIPAT names that are also everyday or generic words. Never matched alone
# ("process" -> apophysis, "back", "base" -> metacarpal base); still matched inside longer
# phrases ("spinous process", "base of skull"). Measured on Wikipedia extracts, 2026-12-06.
GENERIC_STRUCTURE_WORDS = {
    "process", "processes", "back", "backs", "layer", "layers", "base", "bases",
    "head", "heads", "attachment", "attachments", "compartment", "compartments",
}

# Match ranks: smaller number wins when two rules nominate the same phrase or span.
RANK_STRUCTURE_NAME = 0
RANK_STRUCTURE_SHORT = 1
RANK_WIKI_ARTICLE = 2
RANK_WIKI_REDIRECT = 3
RANK_STRUCTURE_VARIANT = 4
RANK_SUBSTANCE_NAME = 5
RANK_SUBSTANCE_SYNONYM = 6
RANK_SUBSTANCE_VARIANT = 7


def tokenize_phrase(text):
    """Split text into normalized lowercase token tuple for dictionary lookup."""
    return tuple(POSSESSIVE_RE.sub("", m.group(0).lower()) for m in TOKEN_RE.finditer(text))


def strip_outer_parens(text):
    """Remove a single pair of outer parentheses wrapping an entire anatomical term."""
    t = text.strip()
    if t.startswith("(") and t.endswith(")") and t.count("(") == 1 and t.count(")") == 1:
        return t[1:-1].strip()
    return t


def spelling_variants(tokens):
    """Yield safe British->American ae/oe->e variants on anatomical tokens."""
    if not tokens:
        return
    if any("oe" in tok or "ae" in tok for tok in tokens):
        converted = tuple(tok.replace("oe", "e").replace("ae", "e") for tok in tokens)
        if converted != tokens:
            yield converted


def plural_variants(tokens):
    """Yield regular plural/singular variants on the final token (>= 4 chars)."""
    if not tokens:
        return
    last = tokens[-1]
    if len(last) < 4:
        return

    alts = []
    if last.endswith("y") and len(last) >= 5 and last[-2] not in "aeiou":
        alts.append(last[:-1] + "ies")
    elif last.endswith("ies") and len(last) >= 6:
        alts.append(last[:-3] + "y")
    elif last.endswith(("sses", "xes", "zes", "ches", "shes", "oes")) and len(last) >= 6:
        alts.append(last[:-2])
    elif last.endswith(("s", "x", "z", "ch", "sh")):
        if not last.endswith("s"):
            alts.append(last + "es")
    else:
        alts.append(last + "s")

    if last.endswith("s") and not last.endswith(("ss", "us", "is")) and len(last) >= 5:
        alts.append(last[:-1])

    if last.endswith("a") and len(last) >= 5:
        alts.append(last + "e")
    elif last.endswith("ae") and len(last) >= 6:
        alts.append(last[:-1])
    elif last.endswith("um") and len(last) >= 5:
        alts.append(last[:-2] + "a")

    for alt in alts:
        yield tokens[:-1] + (alt,)


def phrase_variants(text, tokens):
    """Yield safe orthographic / inflectional variants (dehyphenated, US spelling, plural)."""
    seen = set()
    candidates = [tokens]
    if "-" in text:
        dehyphen = tokenize_phrase(text.replace("-", ""))
        if dehyphen and dehyphen != tokens:
            candidates.append(dehyphen)
            seen.add(dehyphen)
    for base in list(candidates):
        for v in spelling_variants(base):
            seen.add(v)
        for v in plural_variants(base):
            seen.add(v)
    seen.discard(tokens)
    return seen


def is_safe_redirect(struct_name, wiki_title):
    """Allow Wikipedia redirect synonyms while rejecting broader parent/unsided redirects."""
    s_toks = tokenize_phrase(struct_name)
    w_toks = tokenize_phrase(wiki_title)
    if not s_toks or not w_toks:
        return False

    s_set = set(s_toks)
    w_set = set(w_toks)

    # Reject redirects that drop sidedness or positional qualifiers ("Left X" -> "X").
    dropped = s_set - w_set
    if dropped & SPECIFICITY_QUALIFIERS:
        return False

    # Reject "Joints of foot" -> "Foot" or "Sulcus of insula" -> "Insular cortex".
    if "of" in s_toks and "of" not in w_toks:
        of_idx = s_toks.index("of")
        rhs = set(s_toks[of_idx + 1:])
        if w_set & rhs and not (w_set & set(s_toks[:of_idx])):
            return False

    # Reject tissue-type shifts like "Deltoid fascia" -> "Deltoid muscle" or "vein" -> "artery".
    tissue_pairs = (
        ("fascia", "muscle"), ("vein", "artery"), ("artery", "vein"),
        ("joint", "bone"), ("ligament", "symphysis"), ("sulcus", "cortex"),
    )
    for a, b in tissue_pairs:
        if a in s_set and b in w_set and b not in s_set:
            return False

    return True


def build_structure_candidates(structures):
    """Build disambiguated token-tuple -> structure candidate map from structures.json."""
    buckets = {}

    def nominate(tokens, key, term_label, how, rank):
        if not tokens:
            return
        if len(tokens) == 1 and (len(tokens[0]) < 3 or tokens[0] in GENERIC_STRUCTURE_WORDS):
            return
        entry = buckets.setdefault(tokens, {})
        existing = entry.get(key)
        if existing is None or rank < existing["rank"]:
            entry[key] = {
                "rank": rank,
                "key": key,
                "term": term_label,
                "how": how,
            }

    for key, row in structures.items():
        raw_name = (row.get("name") or "").strip()
        if not raw_name or "?" in raw_name or "_" in raw_name:
            continue

        clean_name = strip_outer_parens(raw_name)
        base_tokens = tokenize_phrase(clean_name)
        nominate(base_tokens, key, clean_name, "structure-name", RANK_STRUCTURE_NAME)

        short_name = SHORT_CODE_RE.sub("", clean_name).strip()
        if short_name and short_name != clean_name:
            short_tokens = tokenize_phrase(short_name)
            nominate(short_tokens, key, short_name, "structure-name-short", RANK_STRUCTURE_SHORT)
        else:
            short_tokens = base_tokens

        label_for_variants = short_name or clean_name
        for vtoks in phrase_variants(label_for_variants, short_tokens):
            nominate(vtoks, key, label_for_variants, "structure-variant", RANK_STRUCTURE_VARIANT)

        # Official FIPAT English synonyms, UK spellings, and crosswalked TA2/TNA names
        for syn in row.get("synonyms") or ():
            clean_syn = strip_outer_parens(syn.strip())
            if not clean_syn or "?" in clean_syn or "_" in clean_syn:
                continue
            stoks = tokenize_phrase(clean_syn)
            nominate(stoks, key, clean_syn, "structure-synonym", RANK_STRUCTURE_SHORT)
            for vtoks in phrase_variants(clean_syn, stoks):
                nominate(vtoks, key, clean_syn, "structure-variant", RANK_STRUCTURE_VARIANT)

        wiki = row.get("wikipedia") or {}
        w_kind = wiki.get("kind")
        w_title = (wiki.get("title") or "").strip()
        if row.get("review") == "rejected" or not w_title:
            continue

        if w_kind == "article":
            w_clean = WIKI_DISAMBIG_RE.sub("", w_title).strip() or w_title
            for form in (w_title, w_clean):
                wtoks = tokenize_phrase(form)
                nominate(wtoks, key, w_clean, "wikipedia-article", RANK_WIKI_ARTICLE)
                for vtoks in phrase_variants(form, wtoks):
                    nominate(vtoks, key, w_clean, "structure-variant", RANK_STRUCTURE_VARIANT)
        elif w_kind == "redirect":
            w_clean = WIKI_DISAMBIG_RE.sub("", w_title).strip() or w_title
            if is_safe_redirect(clean_name, w_clean):
                wtoks = tokenize_phrase(w_clean)
                nominate(wtoks, key, w_clean, "wikipedia-redirect", RANK_WIKI_REDIRECT)
                for vtoks in phrase_variants(w_clean, wtoks):
                    nominate(vtoks, key, w_clean, "structure-variant", RANK_STRUCTURE_VARIANT)

    resolved = {}
    ambiguous_phrases = []
    for tokens, by_key in buckets.items():
        min_rank = min(c["rank"] for c in by_key.values())
        winners = [c for c in by_key.values() if c["rank"] == min_rank]
        if len(winners) == 1:
            resolved[tokens] = winners[0]
        else:
            ambiguous_phrases.append((" ".join(tokens), [w["key"] for w in winners]))

    return resolved, ambiguous_phrases


def classify_substance_form(raw_text, tokens):
    """Return (allowed, exact_case) for a candidate substance name or synonym."""
    if not tokens or not raw_text or len(raw_text) > 64 or len(tokens) > 8:
        return False, False
    if SYNTHETIC_CHEM_RE.search(raw_text):
        return False, False
    if len(tokens) > 1:
        return True, False

    tok = tokens[0]
    cleaned = raw_text.strip()
    if len(tok) < 2 or tok.isdigit() or tok in AMBIGUOUS_SUBSTANCE_WORDS or cleaned in SKIP_SUBSTANCE_SYMBOLS:
        return False, False

    has_upper_or_digit = any(c.isupper() or c.isdigit() for c in cleaned)
    if len(cleaned) == 2:
        has_alpha = any(c.isalpha() for c in cleaned)
        has_digit = any(c.isdigit() for c in cleaned)
        if has_alpha and has_digit:
            return True, True
        if cleaned in {"Hb", "LH"}:
            return True, True
        return False, False

    if len(cleaned) <= 5 and has_upper_or_digit:
        if cleaned.upper() in SKIP_SUBSTANCE_CODES_2 or cleaned in SKIP_SUBSTANCE_SYMBOLS:
            return False, False
        if len(tok) == 3 and cleaned.istitle():
            return False, False
        return True, True

    if len(tok) < 4 and tok != "ion":
        return False, False
    return True, False


def build_substance_candidates(substances):
    """Build disambiguated token-tuple -> substance candidate map from substances.json."""
    buckets = {}

    def nominate(tokens, key, term_label, how, rank, exact_surface=None):
        entry = buckets.setdefault(tokens, {})
        existing = entry.get(key)
        if existing is None or rank < existing["rank"]:
            surfaces = set(existing["exact_surfaces"]) if (existing and existing.get("exact_surfaces")) else set()
            if exact_surface is not None:
                surfaces.add(exact_surface)
            entry[key] = {
                "rank": rank,
                "substance": key,
                "term": term_label,
                "how": how,
                "exact_surfaces": frozenset(surfaces) if surfaces else None,
            }
        elif exact_surface is not None and existing is not None:
            if existing.get("exact_surfaces") is not None:
                existing["exact_surfaces"] = existing["exact_surfaces"] | {exact_surface}

    for key, row in substances.items():
        raw_name = (row.get("name") or "").strip()
        if not raw_name:
            continue

        clean_name = strip_outer_parens(raw_name)
        base_tokens = tokenize_phrase(clean_name)
        ok, exact = classify_substance_form(clean_name, base_tokens)
        if ok:
            nominate(base_tokens, key, clean_name, "substance-name", RANK_SUBSTANCE_NAME, clean_name if exact else None)
            if not exact:
                for vtoks in phrase_variants(clean_name, base_tokens):
                    v_ok, _ = classify_substance_form(" ".join(vtoks), vtoks)
                    if v_ok:
                        nominate(vtoks, key, clean_name, "substance-variant", RANK_SUBSTANCE_VARIANT)

        # Canonical physiological stereoisomers: (-)/(+)/(±)-, endogenous D-sugars, L-amino acids/lactate/ascorbate
        if clean_name.startswith(("(-)-", "(+)-", "(±)-")):
            unpref = clean_name.split(")-", 1)[1].strip()
            utoks = tokenize_phrase(unpref)
            u_ok, u_exact = classify_substance_form(unpref, utoks)
            if u_ok:
                nominate(utoks, key, unpref, "substance-variant", RANK_SUBSTANCE_VARIANT, unpref if u_exact else None)

        if key in D_BIO_SUGAR_KEYS and clean_name.startswith("D-"):
            bare = clean_name[2:].strip()
            btoks = tokenize_phrase(bare)
            b_ok, b_exact = classify_substance_form(bare, btoks)
            if b_ok:
                nominate(btoks, key, bare, "substance-variant", RANK_SUBSTANCE_VARIANT, bare if b_exact else None)

        if key.startswith("l-") and clean_name.startswith("L-"):
            bare = clean_name[2:].strip()
            btoks = tokenize_phrase(bare)
            b_ok, b_exact = classify_substance_form(bare, btoks)
            if b_ok:
                nominate(btoks, key, bare, "substance-variant", RANK_SUBSTANCE_VARIANT, bare if b_exact else None)

        for raw_syn in row.get("synonyms") or []:
            syn = strip_outer_parens(str(raw_syn or "").strip())
            if not syn:
                continue
            stoks = tokenize_phrase(syn)
            s_ok, s_exact = classify_substance_form(syn, stoks)
            if not s_ok:
                continue
            nominate(stoks, key, clean_name, "substance-synonym", RANK_SUBSTANCE_SYNONYM, syn if s_exact else None)
            if key.startswith("l-") and syn.startswith("L-"):
                sbare = syn[2:].strip()
                sbtoks = tokenize_phrase(sbare)
                sb_ok, sb_exact = classify_substance_form(sbare, sbtoks)
                if sb_ok:
                    nominate(sbtoks, key, clean_name, "substance-variant", RANK_SUBSTANCE_VARIANT, sbare if sb_exact else None)
            if not s_exact:
                for vtoks in phrase_variants(syn, stoks):
                    v_ok, _ = classify_substance_form(" ".join(vtoks), vtoks)
                    if v_ok:
                        nominate(vtoks, key, clean_name, "substance-variant", RANK_SUBSTANCE_VARIANT)

    resolved = {}
    ambiguous = []
    for tokens, by_key in buckets.items():
        min_rank = min(c["rank"] for c in by_key.values())
        winners = [c for c in by_key.values() if c["rank"] == min_rank]
        if len(winners) == 1:
            resolved[tokens] = winners[0]
        else:
            ambiguous.append((" ".join(tokens), [w["substance"] for w in winners]))

    return resolved, ambiguous


def index_term_token_forms(term):
    """Return raw and parenthetical-stripped token tuples for an OpenStax index term."""
    forms = []
    full = tokenize_phrase(term)
    if full:
        forms.append(full)
    stripped = re.sub(r"\s+", " ", INNER_PARENS_RE.sub(" ", term)).strip()
    if stripped and stripped != term:
        stoks = tokenize_phrase(stripped)
        if stoks and stoks not in forms:
            forms.append(stoks)
    return forms


def build_dictionary(structures, substances, index_terms):
    """Build trie for structure + substance keys and cross-reference OpenStax index.json."""
    struct_map, ambiguous_struct = build_structure_candidates(structures)
    sub_map, ambiguous_sub = build_substance_candidates(substances)
    dict_entries = dict(struct_map)
    for toks, entry in sub_map.items():
        if toks not in dict_entries:
            dict_entries[toks] = entry

    index_to_target = {}
    unmapped_index_trie = {}

    def insert_trie(root, toks, entry):
        node = root
        for tok in toks:
            node = node.setdefault(tok, {})
        node["$"] = entry

    def insert_unmapped(toks, idx_key):
        node = unmapped_index_trie
        for tok in toks:
            node = node.setdefault(tok, {})
        bucket = node.setdefault("$", [])
        if idx_key not in bucket:
            bucket.append(idx_key)

    for idx_key, idx_row in sorted(index_terms.items()):
        display = (idx_row.get("term") or idx_key).strip()
        forms = index_term_token_forms(display)

        matched_struct = None
        for ftoks in forms:
            if ftoks in struct_map:
                matched_struct = struct_map[ftoks]
                break
            for vtoks in phrase_variants(display, ftoks):
                if vtoks in struct_map:
                    matched_struct = struct_map[vtoks]
                    break
            if matched_struct:
                break

        if matched_struct:
            index_to_target[idx_key] = {"key": matched_struct["key"]}
            for ftoks in forms:
                if ftoks in dict_entries and dict_entries[ftoks].get("key") == matched_struct["key"]:
                    how = dict_entries[ftoks]["how"]
                    if "+index" not in how:
                        dict_entries[ftoks] = {**dict_entries[ftoks], "how": f"{how}+index"}
                elif ftoks not in dict_entries:
                    dict_entries[ftoks] = {
                        "rank": matched_struct["rank"],
                        "key": matched_struct["key"],
                        "term": matched_struct["term"],
                        "how": f"{matched_struct['how']}+index",
                    }
            continue

        matched_sub = None
        for ftoks in forms:
            if ftoks in sub_map:
                matched_sub = sub_map[ftoks]
                break
            if not (sub_map.get(ftoks) or {}).get("exact_surfaces"):
                for vtoks in phrase_variants(display, ftoks):
                    if vtoks in sub_map:
                        matched_sub = sub_map[vtoks]
                        break
            if matched_sub:
                break

        if matched_sub:
            index_to_target[idx_key] = {"substance": matched_sub["substance"]}
            for ftoks in forms:
                if ftoks in dict_entries and dict_entries[ftoks].get("substance") == matched_sub["substance"]:
                    how = dict_entries[ftoks]["how"]
                    if "+index" not in how:
                        dict_entries[ftoks] = {**dict_entries[ftoks], "how": f"{how}+index"}
                elif ftoks not in dict_entries:
                    f_ok, f_exact = classify_substance_form(display, ftoks)
                    if f_ok:
                        dict_entries[ftoks] = {
                            "rank": matched_sub["rank"],
                            "substance": matched_sub["substance"],
                            "term": matched_sub["term"],
                            "how": f"{matched_sub['how']}+index",
                            "exact_surfaces": frozenset({display}) if f_exact else None,
                        }
        else:
            for ftoks in forms:
                insert_unmapped(ftoks, idx_key)
                for vtoks in phrase_variants(display, ftoks):
                    insert_unmapped(vtoks, idx_key)

    trie = {}
    for toks, entry in dict_entries.items():
        insert_trie(trie, toks, entry)

    return trie, unmapped_index_trie, index_to_target, ambiguous_struct, ambiguous_sub


def iter_section_texts(section_doc):
    """Yield (path, main_block_index_or_none, text) matching OpenStaxPanel.tsx layout."""
    title = section_doc.get("title")
    if isinstance(title, str) and title:
        yield "title", None, title

    def walk_blocks(blocks, prefix, top_idx=None, is_main=False):
        for i, block in enumerate(blocks or []):
            cur_path = f"{prefix}[{i}]"
            cur_top = (i if top_idx is None else top_idx) if is_main else None
            btype = block.get("type")
            if btype in ("heading", "paragraph", "equation"):
                txt = block.get("text")
                if isinstance(txt, str) and txt:
                    yield f"{cur_path}.text", cur_top, txt
            elif btype == "figure":
                for field in ("title", "caption"):
                    txt = block.get(field)
                    if isinstance(txt, str) and txt:
                        yield f"{cur_path}.{field}", cur_top, txt
            elif btype == "list":
                t = block.get("title")
                if isinstance(t, str) and t:
                    yield f"{cur_path}.title", cur_top, t
                for k, item in enumerate(block.get("items") or []):
                    if isinstance(item, str) and item:
                        yield f"{cur_path}.items[{k}]", cur_top, item
            elif btype == "table":
                cap = block.get("caption")
                if isinstance(cap, str) and cap:
                    yield f"{cur_path}.caption", cur_top, cap
                for r_i, row in enumerate(block.get("rows") or []):
                    for c_i, cell in enumerate(row or []):
                        if isinstance(cell, str) and cell:
                            yield f"{cur_path}.rows[{r_i}][{c_i}]", cur_top, cell
            elif btype == "note":
                t = block.get("title")
                if isinstance(t, str) and t:
                    yield f"{cur_path}.title", cur_top, t
                yield from walk_blocks(block.get("blocks"), f"{cur_path}.blocks", cur_top, is_main=is_main)
            elif btype == "exercise":
                yield from walk_blocks(block.get("problem"), f"{cur_path}.problem", cur_top, is_main=is_main)
                yield from walk_blocks(block.get("solution"), f"{cur_path}.solution", cur_top, is_main=is_main)

    yield from walk_blocks(section_doc.get("objectives"), "objectives", None, is_main=False)
    yield from walk_blocks(section_doc.get("blocks"), "blocks", None, is_main=True)

    for g_i, entry in enumerate(section_doc.get("glossary") or []):
        term = entry.get("term")
        if isinstance(term, str) and term:
            yield f"glossary[{g_i}].term", None, term
        meaning = entry.get("meaning")
        if isinstance(meaning, str) and meaning:
            yield f"glossary[{g_i}].meaning", None, meaning


def scan_tokens(text):
    """Extract normalized lowercase token spans, trimming trailing 's possessives."""
    out = []
    for m in TOKEN_RE.finditer(text):
        word = m.group(0)
        trimmed = POSSESSIVE_RE.sub("", word)
        out.append((trimmed.lower(), m.start(), m.start() + len(trimmed)))
    return out


def match_text(text, raw_tokens, trie):
    """Find longest non-overlapping resolved matches inside one text field."""
    if not raw_tokens:
        return []

    candidates = []
    n_tok = len(raw_tokens)
    for i in range(n_tok):
        node = trie
        j = i
        while j < n_tok and raw_tokens[j][0] in node:
            node = node[raw_tokens[j][0]]
            entry = node.get("$")
            if entry is not None:
                start = raw_tokens[i][1]
                end = raw_tokens[j][2]
                # Reject hyphen-bound substrings like "axis" inside "x-axis".
                left_ok = start == 0 or text[start - 1] != "-"
                right_ok = end == len(text) or text[end] != "-"
                exact_surfaces = entry.get("exact_surfaces")
                case_ok = exact_surfaces is None or text[start:end] in exact_surfaces
                retinal_adj = (
                    entry.get("substance") == "retinal"
                    and j + 1 < n_tok
                    and raw_tokens[j + 1][0] in RETINAL_ADJECTIVE_FOLLOWERS
                )
                if left_ok and right_ok and case_ok and not retinal_adj:
                    candidates.append((
                        -(end - start),
                        -(j - i + 1),
                        entry["rank"],
                        start,
                        i,
                        j,
                        start,
                        end,
                        entry,
                    ))
            j += 1

    if not candidates:
        return []

    candidates.sort(key=lambda c: c[:5])
    occupied = [False] * n_tok
    chosen = []
    for _, _, _, _, ti, tj, start, end, entry in candidates:
        if any(occupied[k] for k in range(ti, tj + 1)):
            continue
        for k in range(ti, tj + 1):
            occupied[k] = True
        chosen.append((start, end, entry))

    chosen.sort(key=lambda c: c[0])
    return chosen


def find_unmapped_index_hits(text, raw_tokens, unmapped_trie, hits_set):
    """Record which unmapped index.json terms occur cleanly in section text (for coverage reporting)."""
    if not raw_tokens or not unmapped_trie:
        return
    n_tok = len(raw_tokens)
    for i in range(n_tok):
        node = unmapped_trie
        j = i
        while j < n_tok and raw_tokens[j][0] in node:
            node = node[raw_tokens[j][0]]
            entries = node.get("$")
            if entries is not None:
                start = raw_tokens[i][1]
                end = raw_tokens[j][2]
                if (start == 0 or text[start - 1] != "-") and (end == len(text) or text[end] != "-"):
                    for idx_key in entries:
                        hits_set.add(idx_key)
            j += 1


def link_section(section_doc, trie, unmapped_trie=None):
    """Scan every renderable string in a section document and return sorted resolved mentions."""
    mentions = []
    unmapped_hits = set()
    for path, block_idx, text in iter_section_texts(section_doc):
        raw_tokens = scan_tokens(text)
        for start, end, entry in match_text(text, raw_tokens, trie):
            pos = {"path": path, "start": start, "end": end}
            if block_idx is not None:
                pos["blockIndex"] = block_idx
            mention = {
                "term": entry["term"],
                "surface": text[start:end],
                "position": pos,
            }
            if "key" in entry:
                mention["key"] = entry["key"]
            elif "substance" in entry:
                mention["substance"] = entry["substance"]
            elif "topic" in entry:
                mention["topic"] = entry["topic"]
            mention["how"] = entry["how"]
            mentions.append(mention)

        if unmapped_trie is not None:
            find_unmapped_index_hits(text, raw_tokens, unmapped_trie, unmapped_hits)

    return mentions, unmapped_hits


def iter_toc_sections(toc_doc):
    """Yield sections in reading order from toc.json."""
    for s in toc_doc.get("preface", []):
        yield s
    for u in toc_doc.get("units", []):
        for ch in u.get("chapters", []):
            for s in ch.get("sections", []):
                yield s


def load_structure_keys():
    """Load canonical FIPAT structures (TNA:<uid> / TA2:<id>) with official names, synonyms, and exact Wikidata article titles."""
    tna_doc = load_json(TNA_TREE_PATH, {}) or {}
    ta2_doc = load_json(TA2_TREE_PATH, {}) or {}
    rows = {}

    def ensure_row(ckey):
        return rows.setdefault(ckey, {"name": "", "synonyms": []})

    def add_syn(rec, text):
        t = (text or "").strip()
        if t and t.lower() != rec["name"].lower() and t not in rec["synonyms"]:
            rec["synonyms"].append(t)

    def walk_tna(nodes):
        for n in nodes:
            if n.get("kind") != "cell":
                ckey = n["key"]
                rec = ensure_row(ckey)
                en = (n.get("en") or "").strip()
                if en and (not rec["name"] or (ckey.startswith("TNA:") and not n.get("crossRef"))):
                    if rec["name"] and rec["name"].lower() != en.lower():
                        add_syn(rec, rec["name"])
                    rec["name"] = en
                else:
                    add_syn(rec, en)
                for syn in (n.get("synonyms") or {}).get("en") or ():
                    add_syn(rec, syn)
            for child in n.get("children") or ():
                walk_tna([child])

    def walk_ta2(nodes):
        for n in nodes:
            if n.get("kind") != "term":
                ckey = n["key"]
                rec = ensure_row(ckey)
                en = (n.get("en") or "").strip()
                if en and (not rec["name"] or ckey.startswith("TA2:")):
                    if rec["name"] and rec["name"].lower() != en.lower():
                        add_syn(rec, rec["name"])
                    rec["name"] = en
                else:
                    add_syn(rec, en)
                if n.get("enGb"):
                    add_syn(rec, n["enGb"])
                for syn in (n.get("synonyms") or {}).get("en") or ():
                    add_syn(rec, syn)
            for child in n.get("children") or ():
                walk_ta2([child])

    walk_tna(tna_doc.get("roots") or [])
    walk_ta2(ta2_doc.get("roots") or [])

    # Optionally add exact Wikipedia article titles from bundles/wikidata SSSOM map (no redirects)
    if os.path.exists(WIKIDATA_MAP_PATH):
        with open(WIKIDATA_MAP_PATH, encoding="utf-8", newline="") as f:
            reader = csv.DictReader((ln for ln in f if not ln.startswith("#")), delimiter="\t")
            for r in reader:
                ckey = (r.get("subject_id") or "").strip()
                if ckey not in rows or not (r.get("object_id") or "").startswith("wikidata:"):
                    continue
                if r.get("predicate_id") != "skos:exactMatch":
                    continue
                title = (r.get("object_label") or "").strip()
                if title and title.lower() != rows[ckey]["name"].lower():
                    rows[ckey]["wikipedia"] = {"title": title, "kind": "article"}

    return rows


def run_link(section_filter=None):
    """Run Pass A linking across all OpenStax sections (or inspect one section with --section)."""
    structures = load_structure_keys()
    if not structures:
        ui.print_fatal("Structure keys not found.",
                       "Run bundles/zanatomy/scripts/map_nodes.py and bundles/wikipedia/scripts/build.py first.")
        return False
    toc_doc = load_json(TOC_PATH, None)
    index_doc = load_json(INDEX_PATH, None)
    if not toc_doc or not index_doc:
        ui.print_fatal("OpenStax TOC/index not found.", "Run `npm run openstax` first.")
        return False

    substances_doc = load_json(SUBSTANCES_PATH, {}) or {}
    substances = substances_doc.get("substances", {})
    index_terms = index_doc.get("terms", {})

    trie, unmapped_trie, index_to_target, ambiguous_struct, ambiguous_sub = build_dictionary(
        structures, substances, index_terms
    )
    toc_sections = list(iter_toc_sections(toc_doc))

    if section_filter:
        sec_path = os.path.join(SECTIONS_DIR, f"{section_filter}.json")
        if not os.path.exists(sec_path):
            ui.print_fatal(f"Section file not found: {sec_path}")
            return False
        sec_doc = load_json(sec_path, {})
        mentions, unmapped_hits = link_section(sec_doc, trie, unmapped_trie)
        by_how = Counter(m["how"] for m in mentions)
        unique_keys = sorted({m["key"] for m in mentions if "key" in m})
        unique_substances = sorted({m["substance"] for m in mentions if "substance" in m})
        unique_topics = sorted({m["topic"] for m in mentions if "topic" in m})
        print(json.dumps({
            "id": sec_doc["id"],
            "number": sec_doc["number"],
            "title": sec_doc["title"],
            "mentionsTotal": len(mentions),
            "uniqueKeys": len(unique_keys),
            "uniqueSubstances": len(unique_substances),
            "uniqueTopics": len(unique_topics),
            "unmappedIndexTermsInText": len(unmapped_hits),
            "byHow": dict(by_how),
            "sampleKeys": unique_keys[:25],
            "sampleSubstances": unique_substances[:25],
            "sampleTopics": unique_topics,
            "sampleMentions": mentions[:12],
        }, indent=2, ensure_ascii=False))
        return True

    ui.print_step(f"Linking {len(toc_sections)} OpenStax sections (strictly offline Pass A)...")

    sections_links = {}
    section_coverage = []
    by_how = Counter()
    key_counts = Counter()
    sub_counts = Counter()
    topic_counts = Counter()
    all_unmapped_hits = set()
    total_mentions = 0

    with ui.get_status("Matching structure names, substances, and book index terms..."):
        for sec_meta in toc_sections:
            sid = sec_meta["id"]
            sec_doc = load_json(os.path.join(SECTIONS_DIR, f"{sid}.json"), None)
            if not sec_doc:
                continue
            mentions, sec_unmapped_hits = link_section(sec_doc, trie, unmapped_trie)
            all_unmapped_hits.update(sec_unmapped_hits)
            if mentions:
                sections_links[sid] = mentions

            sec_keys = set()
            sec_subs = set()
            sec_topics = set()
            for m in mentions:
                total_mentions += 1
                by_how[m["how"]] += 1
                if "key" in m:
                    key_counts[m["key"]] += 1
                    sec_keys.add(m["key"])
                elif "substance" in m:
                    sub_counts[m["substance"]] += 1
                    sec_subs.add(m["substance"])
                elif "topic" in m:
                    topic_counts[m["topic"]] += 1
                    sec_topics.add(m["topic"])

            section_coverage.append({
                "id": sid,
                "number": sec_meta["number"],
                "title": sec_meta["title"],
                "mentions": len(mentions),
                "uniqueKeys": len(sec_keys),
                "uniqueSubstances": len(sec_subs),
                "uniqueTopics": len(sec_topics),
            })

    unmatched_struct = [
        {"key": k, "name": r["name"]}
        for k, r in sorted(structures.items())
        if k not in key_counts
    ]

    # Map index terms -> keys/substances/topics mentioned in text vs unmatched anywhere
    index_no_key_or_topic = []
    index_no_target = []
    index_matched_nothing = []
    index_mapped_key_or_topic = 0
    index_mapped_substance = 0
    index_mapped_and_seen = 0
    for ikey in sorted(index_terms):
        targ = index_to_target.get(ikey)
        if not targ or ("key" not in targ and "topic" not in targ):
            index_no_key_or_topic.append(ikey)
        else:
            index_mapped_key_or_topic += 1

        if not targ:
            index_no_target.append(ikey)
            if ikey not in all_unmapped_hits:
                index_matched_nothing.append(ikey)
        else:
            if "substance" in targ:
                index_mapped_substance += 1
            seen = (
                ("key" in targ and targ["key"] in key_counts)
                or ("substance" in targ and targ["substance"] in sub_counts)
                or ("topic" in targ and targ["topic"] in topic_counts)
            )
            if seen:
                index_mapped_and_seen += 1
            else:
                index_matched_nothing.append(ikey)

    today = date.today().isoformat()
    stats = {
        "sectionsTotal": len(toc_sections),
        "sectionsWithLinks": len(sections_links),
        "mentionsTotal": total_mentions,
        "structureMentions": sum(key_counts.values()),
        "substanceMentions": sum(sub_counts.values()),
        "uniqueKeysMentioned": len(key_counts),
        "totalStructureKeys": len(structures),
        "unmatchedStructureKeys": len(unmatched_struct),
        "uniqueSubstancesMentioned": len(sub_counts),
        "totalSubstances": len(substances),
        "uniqueTopicsMentioned": len(topic_counts),
        "indexTermsTotal": len(index_terms),
        "indexTermsMappedToKeyOrTopic": index_mapped_key_or_topic,
        "indexTermsMappedToSubstance": index_mapped_substance,
        "indexTermsMappedToAnyTarget": len(index_to_target),
        "indexTermsLinkedInText": index_mapped_and_seen,
        "indexTermsWithoutKeyOrTopic": len(index_no_key_or_topic),
        "indexTermsWithoutTarget": len(index_no_target),
        "indexTermsMatchedNothing": len(index_matched_nothing),
        "byHow": dict(sorted(by_how.items())),
    }

    links_doc = {
        "about": (
            "Deterministic term links (Pass A, no AI) matching OpenStax Anatomy and Physiology 2e "
            "sections against canonical FIPAT keys (TNA:/TA2:), substances.json, and OpenStax index.json. "
            "Generated by bundles/openstax/scripts/link_openstax.py."
        ),
        "title": toc_doc.get("title"),
        "repo": toc_doc.get("repo"),
        "repoUrl": toc_doc.get("repoUrl"),
        "bookUrl": toc_doc.get("bookUrl"),
        "commit": toc_doc.get("commit"),
        "commitDate": toc_doc.get("commitDate"),
        "collectionUuid": toc_doc.get("collectionUuid"),
        "retrieved": toc_doc.get("retrieved"),
        "generated": today,
        "pass": "A",
        "licence": toc_doc.get("licence"),
        "licenceName": toc_doc.get("licenceName"),
        "licenceUrl": toc_doc.get("licenceUrl"),
        "licenceFile": toc_doc.get("licenceFile"),
        "attribution": toc_doc.get("attribution"),
        "stats": stats,
        "sections": sections_links,
    }
    os.makedirs(os.path.dirname(LINKS_PATH), exist_ok=True)
    with open(LINKS_PATH, "w", encoding="utf-8", newline="\n") as f:
        json.dump(links_doc, f, separators=(",", ":"), ensure_ascii=False)
        f.write("\n")

    size_bytes = os.path.getsize(LINKS_PATH)
    stats["linksFileBytes"] = size_bytes

    report_doc = {
        "generated": today,
        "commit": toc_doc.get("commit"),
        "stats": stats,
        "ambiguousAliasesSkipped": ambiguous_struct,
        "ambiguousSubstanceAliasesSkipped": ambiguous_sub,
        "topMentionedKeys": [
            {"key": k, "name": structures[k]["name"], "count": c}
            for k, c in key_counts.most_common(40)
        ],
        "topMentionedSubstances": [
            {"substance": k, "name": substances[k]["name"], "count": c}
            for k, c in sub_counts.most_common(40)
        ],
        "topicCounts": dict(topic_counts),
        "sectionCoverage": section_coverage,
        "unmatchedStructureKeys": unmatched_struct,
        "indexTermsWithoutKeyOrTopic": index_no_key_or_topic,
        "indexTermsWithoutTarget": index_no_target,
        "indexTermsMatchedNothing": index_matched_nothing,
    }
    write_utf8_json(REPORT_PATH, report_doc)

    ui.print_summary("OpenStax Pass A Links", {
        "Sections with links": f"{len(sections_links)} / {len(toc_sections)}",
        "Total mentions": total_mentions,
        "Structure keys mentioned": f"{len(key_counts)} / {len(structures)}",
        "Substances mentioned": f"{len(sub_counts)} / {len(substances)} ({sum(sub_counts.values())} mentions)",
        "Local topics mentioned": len(topic_counts),
        "Index terms (key/topic + subst)": f"{index_mapped_key_or_topic} + {index_mapped_substance} = {len(index_to_target)} / {len(index_terms)}",
        "Index terms matched nothing": len(index_matched_nothing),
        "links.json size": f"{size_bytes / 1024:.1f} KB",
    })
    return True


def main():
    """CLI entrypoint for deterministic Pass A linking of OpenStax A&P 2e sections."""
    parser = argparse.ArgumentParser(description="Pass A (no AI) term linker for OpenStax A&P 2e.")
    parser.add_argument("--section", help="Inspect Pass A output for a single section module ID (e.g. m46676).")
    args = parser.parse_args()
    return 0 if run_link(section_filter=args.section) else 1


if __name__ == "__main__":
    sys.exit(main())
