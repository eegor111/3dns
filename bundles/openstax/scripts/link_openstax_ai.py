"""
M6 Pass B (AI) packet exporter and Pass A vs Pass B comparison tool (ADR 0005, M6).

Why:
    Pass A (bundles/openstax/scripts/link_openstax.py) uses deterministic dictionary matching.
    M6 cross-checks Pass A by having an LLM read each section for structures,
    substances, and processes (Pass B), then flagging disagreements for review
    (compatible with src/store/flagRegistry.ts and src/types/flag.ts).

Caveats:
    - Does NOT call any LLM API itself until the maintainer picks a model/API key.
    - Never fabricates Pass B output: `--compare` rejects inputs missing a real
      `model` name, `runDate`, or `sections` map.

Sources:
    - public/data/text/openstax/{toc.json,links.json,sections/*.json} (CC BY-NC-SA 4.0)
    - public/data/fipat/{tna_tree.json, ta2_tree.json} (CC BY-ND 4.0)
    - public/data/substances.json (CC0 / ODbL / CC BY-SA 4.0, when present)

Usage:
    python bundles/openstax/scripts/link_openstax_ai.py --export-packets
    python bundles/openstax/scripts/link_openstax_ai.py --compare path/to/pass_b.json --apply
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
from link_openstax import (  # noqa: E402
    TA2_TREE_PATH,
    TNA_TREE_PATH,
    iter_section_texts,
    iter_toc_sections,
    load_json,
    load_structure_keys,
)
from pipeline import ui  # noqa: E402

ZANATOMY_FIPAT_MAP_PATH = os.path.join(ROOT_DIR, "bundles", "zanatomy", "maps", "nodes_to_fipat.tsv")
LEGACY_KEY_RE = re.compile(r"^S\d+$")

STEP = {
    "name": "openstax_link_ai",
    "requires": ["openstax-link", "fipat-build"],
    "sources": {
        "toc": os.path.join(OUT_DIR, "toc.json"),
        "links_a": os.path.join(OUT_DIR, "links.json"),
        "sections_dir": SECTIONS_DIR,
        "tna_tree": TNA_TREE_PATH,
        "ta2_tree": TA2_TREE_PATH,
        "legacy_map": ZANATOMY_FIPAT_MAP_PATH,
        "substances": os.path.join(ROOT_DIR, "public", "data", "substances.json"),
    },
    "outputs": {
        "packets": os.path.join(ROOT_DIR, ".temp", "openstax_pass_b", "packets.jsonl"),
        "vocabulary": os.path.join(ROOT_DIR, ".temp", "openstax_pass_b", "vocabulary.json"),
        "prompt_schema": os.path.join(ROOT_DIR, ".temp", "openstax_pass_b", "prompt_schema.json"),
        "report": os.path.join(BUNDLE_DIR, "reports", "openstax_pass_b_comparison.json"),
        "flags": os.path.join(BUNDLE_DIR, "reports", "openstax_pass_b_flags.json"),
        "verified_links": os.path.join(OUT_DIR, "links.json"),
        "published_flags": os.path.join(OUT_DIR, "pass_b_flags.json"),
    },
}

TARGET_KINDS = ("key", "substance", "topic")
PLACEHOLDER_MODELS = {"", "todo", "none", "mock", "stub", "tbd", "placeholder", "fake"}

PASS_B_SYSTEM_PROMPT = (
    "You read one section from OpenStax Anatomy and Physiology 2e and list every "
    "anatomical structure, endogenous substance, or physiological topic discussed in that section. "
    "Map structures only to keys in vocabulary.structures, substances only to keys in vocabulary.substances, "
    "and physiological processes/topics to canonical authority:id topic IDs (e.g. wikidata:Q... or mesh:D...). "
    "Never invent keys or medical claims outside the supplied section text."
)

PASS_B_OUTPUT_SCHEMA = {
    "type": "object",
    "required": ["model", "runDate", "sections"],
    "properties": {
        "model": {"type": "string", "description": "Exact LLM model identifier used for Pass B"},
        "runDate": {"type": "string", "format": "date", "description": "ISO YYYY-MM-DD run date"},
        "sections": {
            "type": "object",
            "additionalProperties": {
                "type": "array",
                "items": {
                    "type": "object",
                    "required": ["surface"],
                    "properties": {
                        "key": {"type": "string"},
                        "substance": {"type": "string"},
                        "topic": {"type": "string"},
                        "surface": {"type": "string"},
                        "path": {"type": "string"},
                        "reason": {"type": "string"},
                    },
                },
            },
        },
    },
}


def load_legacy_key_map():
    """Load legacy S000... -> canonical FIPAT key translation from bundles/zanatomy/maps/nodes_to_fipat.tsv."""
    out = {}
    if not os.path.exists(ZANATOMY_FIPAT_MAP_PATH):
        return out
    with open(ZANATOMY_FIPAT_MAP_PATH, "r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader((ln for ln in f if not ln.startswith("#")), delimiter="\t")
        for row in reader:
            old_k = (row.get("legacy_key") or "").strip()
            new_k = (row.get("key") or "").strip()
            if old_k and new_k:
                out.setdefault(old_k, new_k)
    return out


def target_of(mention):
    """Extract the (kind, target_id) pair from a Pass A or Pass B mention record."""
    for kind in TARGET_KINDS:
        val = mention.get(kind)
        if isinstance(val, str) and val.strip():
            return kind, val.strip()
    return None, None


def export_packets():
    """Write one compact JSONL reading packet per section and estimate corpus size."""
    toc_doc = load_json(STEP["sources"]["toc"], None)
    if not toc_doc:
        ui.print_fatal("OpenStax toc.json not found.", "Run `npm run openstax` first.")
        return False

    structures = load_structure_keys()
    substances = (load_json(STEP["sources"]["substances"], {}) or {}).get("substances", {})
    toc_sections = list(iter_toc_sections(toc_doc))

    out_path = STEP["outputs"]["packets"]
    os.makedirs(os.path.dirname(out_path), exist_ok=True)

    total_chars = 0
    written = 0
    with open(out_path, "w", encoding="utf-8", newline="\n") as out_f:
        for sec_meta in toc_sections:
            sid = sec_meta["id"]
            sec_doc = load_json(os.path.join(STEP["sources"]["sections_dir"], f"{sid}.json"), None)
            if not sec_doc:
                continue
            fields = [
                {"path": path, **({"blockIndex": bi} if bi is not None else {}), "text": text}
                for path, bi, text in iter_section_texts(sec_doc)
            ]
            sec_chars = sum(len(f["text"]) for f in fields)
            total_chars += sec_chars
            packet = {
                "sectionId": sid,
                "number": sec_doc.get("number"),
                "title": sec_doc.get("title"),
                "commit": sec_doc.get("source", {}).get("commit"),
                "unit": sec_doc.get("unit"),
                "chapter": sec_doc.get("chapter"),
                "chars": sec_chars,
                "fields": fields,
            }
            out_f.write(json.dumps(packet, ensure_ascii=False) + "\n")
            written += 1

    vocabulary = {
        "structures": {k: (v.get("name") or k) for k, v in sorted(structures.items()) if isinstance(v, dict)},
        "substances": {k: (v.get("name") or k) for k, v in sorted(substances.items()) if isinstance(v, dict)},
    }
    write_utf8_json(STEP["outputs"]["vocabulary"], vocabulary)
    write_utf8_json(STEP["outputs"]["prompt_schema"], {
        "systemPrompt": PASS_B_SYSTEM_PROMPT,
        "outputSchema": PASS_B_OUTPUT_SCHEMA,
        "notes": "Read each line of packets.jsonl independently; never emit placeholder models or unverified claims.",
    })

    approx_text_tokens = total_chars // 4
    ui.print_summary("OpenStax Pass B Packets", {
        "Packets written": written,
        "Known structure keys": len(vocabulary["structures"]),
        "Known substance keys": len(vocabulary["substances"]),
        "Corpus text chars": total_chars,
        "Approx text tokens": approx_text_tokens,
        "Packets": os.path.relpath(out_path, ROOT_DIR),
        "Vocabulary": os.path.relpath(STEP["outputs"]["vocabulary"], ROOT_DIR),
        "Prompt/schema": os.path.relpath(STEP["outputs"]["prompt_schema"], ROOT_DIR),
    })
    return True


def write_compact_json(path, data):
    """Write deterministic single-line UTF-8 JSON for compact runtime browser assets."""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, separators=(",", ":"), ensure_ascii=False)
        f.write("\n")


def build_verified_links_doc(links_a, verified_sections, pass_b_meta):
    """Assemble links.json after Pass A+B pruning with updated counts and clean key order."""
    by_how = Counter()
    keys_seen = set()
    subs_seen = set()
    topics_seen = set()
    struct_mentions = 0
    sub_mentions = 0
    total_mentions = 0

    for mentions in verified_sections.values():
        for m in mentions:
            total_mentions += 1
            if m.get("how"):
                by_how[m["how"]] += 1
            if m.get("key"):
                struct_mentions += 1
                keys_seen.add(m["key"])
            if m.get("substance"):
                sub_mentions += 1
                subs_seen.add(m["substance"])
            if m.get("topic"):
                topics_seen.add(m["topic"])

    stats = dict(links_a.get("stats") or {})
    stats["sectionsWithLinks"] = len(verified_sections)
    stats["mentionsTotal"] = total_mentions
    stats["structureMentions"] = struct_mentions
    stats["substanceMentions"] = sub_mentions
    stats["uniqueKeysMentioned"] = len(keys_seen)
    if isinstance(stats.get("totalStructureKeys"), int):
        stats["unmatchedStructureKeys"] = max(0, stats["totalStructureKeys"] - len(keys_seen))
    stats["uniqueSubstancesMentioned"] = len(subs_seen)
    stats["uniqueTopicsMentioned"] = len(topics_seen)
    stats["byHow"] = dict(sorted(by_how.items()))

    doc = {}
    for k, v in links_a.items():
        if k == "sections":
            continue
        doc[k] = v
        if k == "pass":
            doc["passB"] = pass_b_meta
    doc["about"] = (
        "Verified OpenStax Anatomy and Physiology 2e term links (Pass A deterministic + Pass B AI cross-check) "
        "keyed by canonical FIPAT IDs (TNA:/TA2:). Generated by bundles/openstax/scripts/link_openstax.py "
        "and bundles/openstax/scripts/link_openstax_ai.py."
    )
    doc["pass"] = "A+B"
    if "passB" not in doc:
        doc["passB"] = pass_b_meta
    doc["stats"] = stats
    doc["sections"] = verified_sections
    return doc


def compare_passes(pass_b_path, apply_verified=False):
    """Compare Pass A links.json against a verified Pass B output (translating legacy S000... keys if present) and emit ReviewFlag payloads."""
    links_a = load_json(STEP["sources"]["links_a"], None)
    pass_b = load_json(pass_b_path, None)
    if not links_a:
        ui.print_fatal("Pass A links.json not found.", "Run `npm run openstax:link` first.")
        return False
    if links_a.get("pass") != "A":
        ui.print_fatal(
            f"links.json already has pass={links_a.get('pass')!r} (expected 'A').",
            "Run `npm run openstax:link` first to rebuild unpruned Pass A before comparing.",
        )
        return False
    if not isinstance(pass_b, dict):
        ui.print_fatal(f"Invalid Pass B file: {pass_b_path}")
        return False

    model = str(pass_b.get("model") or "").strip()
    run_date = str(pass_b.get("runDate") or "").strip()
    sections_b = pass_b.get("sections")
    if model.lower() in PLACEHOLDER_MODELS or not run_date or not isinstance(sections_b, dict):
        ui.print_fatal(
            "Pass B output must record a real `model`, `runDate`, and `sections` dictionary.",
            "Refusing to generate comparison from incomplete/placeholder data.",
        )
        return False

    legacy_to_fipat = load_legacy_key_map()
    translated_legacy = 0
    unmapped_legacy = Counter()

    sections_a = links_a.get("sections", {})
    all_section_ids = sorted(set(sections_a.keys()) | set(sections_b.keys()))
    counts = Counter()
    flags = []
    per_section = []
    verified_sections = {}
    book_url = links_a.get("bookUrl") or "https://openstax.org/details/books/anatomy-and-physiology-2e"
    created_at = f"{run_date}T00:00:00.000Z" if len(run_date) == 10 else date.today().isoformat() + "T00:00:00.000Z"

    for sid in all_section_ids:
        mentions_a = sections_a.get(sid) or []
        mentions_b = sections_b.get(sid) or []

        targets_a = {}
        for m in mentions_a:
            kind, val = target_of(m)
            if kind:
                targets_a.setdefault((kind, val), m)

        targets_b = {}
        for m in mentions_b:
            kind, val = target_of(m)
            if not kind:
                continue
            if kind == "key" and LEGACY_KEY_RE.match(val):
                mapped = legacy_to_fipat.get(val)
                if not mapped:
                    unmapped_legacy[val] += 1
                    continue
                translated_legacy += 1
                val = mapped
            targets_b.setdefault((kind, val), m)

        agreed_set = set(targets_a) & set(targets_b)
        agreed = sorted(agreed_set)
        only_a = sorted(set(targets_a) - set(targets_b))
        only_b = sorted(set(targets_b) - set(targets_a))
        counts["agreed"] += len(agreed)
        counts["passAOnly"] += len(only_a)
        counts["passBOnly"] += len(only_b)

        kept_mentions = [m for m in mentions_a if target_of(m) in agreed_set]
        if kept_mentions:
            verified_sections[sid] = kept_mentions

        for kind, val in only_a:
            m = targets_a[(kind, val)]
            target_id = f"openstax:{sid}:{kind}:{val}"
            flags.append({
                "id": f"flag_m6_{sid}_{kind}_{val}",
                "targetType": "structure_mention" if kind == "key" else "source_comparison",
                "targetId": target_id,
                "targetLabel": f"{val} in OpenStax {sid}",
                "fieldPath": (m.get("position") or {}).get("path"),
                "sourceId": "openstax",
                "sourceTitle": f"OpenStax A&P 2e ({sid})",
                "sourceUrl": book_url,
                "currentValue": f"{kind}={val} ({m.get('surface', '')})",
                "flagType": "machine_discrepancy",
                "issueCategory": "source_disagreement",
                "comment": f"Pass A matched '{m.get('surface', '')}' to {kind}:{val} ({m.get('how', '')}), but Pass B ({model}, {run_date}) did not confirm it.",
                "author": f"pass-compare ({model})",
                "status": "open",
                "createdAt": created_at,
                "metadata": {"sectionId": sid, "targetKind": kind, "targetId": val, "pass": "A-only", "model": model, "runDate": run_date},
            })

        for kind, val in only_b:
            m = targets_b[(kind, val)]
            target_id = f"openstax:{sid}:{kind}:{val}"
            flags.append({
                "id": f"flag_m6_{sid}_{kind}_{val}",
                "targetType": "structure_mention" if kind == "key" else "source_comparison",
                "targetId": target_id,
                "targetLabel": f"{val} in OpenStax {sid}",
                "fieldPath": (m.get("position") or {}).get("path") or m.get("path"),
                "sourceId": "openstax",
                "sourceTitle": f"OpenStax A&P 2e ({sid})",
                "sourceUrl": book_url,
                "flagType": "machine_discrepancy",
                "issueCategory": "missing_detail",
                "proposedCorrection": f"Link '{m.get('surface') or m.get('term') or val}' -> {kind}:{val}",
                "comment": m.get("reason") or f"Pass B ({model}, {run_date}) identified {kind}:{val} in section {sid}, missed by Pass A.",
                "author": f"pass-compare ({model})",
                "status": "open",
                "createdAt": created_at,
                "metadata": {"sectionId": sid, "targetKind": kind, "targetId": val, "pass": "B-only", "model": model, "runDate": run_date},
            })

        per_section.append({
            "sectionId": sid,
            "agreed": len(agreed),
            "passAOnly": len(only_a),
            "passBOnly": len(only_b),
        })

    report_doc = {
        "generated": date.today().isoformat(),
        "passA": {"date": links_a.get("generated"), "commit": links_a.get("commit")},
        "passB": {"model": model, "runDate": run_date},
        "legacyTranslation": {
            "translatedMentions": translated_legacy,
            "unmappedLegacyKeys": len(unmapped_legacy),
            "unmappedLegacyMentions": sum(unmapped_legacy.values()),
        },
        "counts": dict(counts),
        "sectionsCompared": len(all_section_ids),
        "flagsGenerated": len(flags),
        "perSection": per_section,
    }
    write_utf8_json(STEP["outputs"]["report"], report_doc)
    write_utf8_json(STEP["outputs"]["flags"], {"model": model, "runDate": run_date, "flags": flags})

    if apply_verified:
        pass_b_meta = {
            "model": model,
            "runDate": run_date,
            "agreed": counts["agreed"],
            "passAOnly": counts["passAOnly"],
            "passBOnly": counts["passBOnly"],
            "flagsFile": "pass_b_flags.json",
        }
        verified_doc = build_verified_links_doc(links_a, verified_sections, pass_b_meta)
        write_compact_json(STEP["outputs"]["verified_links"], verified_doc)
        write_compact_json(STEP["outputs"]["published_flags"], {"model": model, "runDate": run_date, "flags": flags})

    ui.print_summary("OpenStax Pass A vs B", {
        "Pass B model": model,
        "Run date": run_date,
        "Agreed targets": counts["agreed"],
        "Pass A only": counts["passAOnly"],
        "Pass B only": counts["passBOnly"],
        "Flags emitted": len(flags),
        "Applied to links.json": apply_verified,
    })
    return True


def main():
    """CLI entrypoint for OpenStax Pass B packet export and Pass A vs Pass B comparison."""
    parser = argparse.ArgumentParser(description="OpenStax M6 Pass B packet exporter and Pass A vs B comparator.")
    parser.add_argument("--export-packets", action="store_true", help="Export section reading packets and corpus size estimate.")
    parser.add_argument("--compare", metavar="PASS_B_JSON", help="Compare Pass A links.json against a completed Pass B JSON.")
    parser.add_argument("--apply", action="store_true", help="With --compare, publish agreed links to links.json and flags to pass_b_flags.json.")
    args = parser.parse_args()
    if args.export_packets:
        return 0 if export_packets() else 1
    if args.compare:
        return 0 if compare_passes(args.compare, apply_verified=args.apply) else 1
    parser.print_help()
    return 0


if __name__ == "__main__":
    sys.exit(main())
