"""
Yeo 2011 seven brain networks -> 68 cortical Desikan-Killiany regions -> canonical FIPAT keys
(TNA:<uid> / TA2:<id>). Self-contained: never reads ENIGMA or Z-Anatomy files.

Why:
    The seven resting-state networks (visual, somatomotor, dorsal attention, salience / ventral
    attention, limbic, frontoparietal control, default mode) link brain anatomy to large-scale
    function. Anchoring Yeo directly to canonical FIPAT keys lets it meet ENIGMA, FIPAT, and any
    3D model purely through shared keys at runtime.

How:
    - Both parcellations live on the same fsaverage5 surface (20,484 points) in bundles/yeo/sources/:
      Desikan-Killiany (aparc_fsa5.csv) and Schaefer 2018 400 parcels with Yeo 7-network labels
      (schaefer_400_fsa5.csv + strucLabels_ctx_schaefer_400.csv).
    - For each Desikan region: compute the share of its surface points in each Yeo network
      (excluding points outside any Schaefer parcel, e.g. the medial wall). Dominant network =
      largest share.
    - Desikan label order in aparc_fsa5.csv: 0 = unknown, 4 / 39 = corpus callosum (left / right);
      the 68 regions are the rest in strucLabels_ctx.csv order.
    - Attach each region's readable label and canonical FIPAT structure keys from this bundle's
      own bundles/yeo/inputs/regions.json. 3D meshes are resolved at runtime in the app via Core's
      structure-key index (no Z-Anatomy mesh IDs baked into networks.json).

Requires: bundles/yeo/scripts/fetch.py (the pinned CSVs in bundles/yeo/sources/).

Sources:
    - bundles/yeo/sources/ (pinned by scripts/fetch.py, ENIGMA Toolbox commit b08974b5):
      aparc_fsa5.csv, schaefer_400_fsa5.csv, strucLabels_ctx.csv, strucLabels_ctx_schaefer_400.csv
    - bundles/yeo/inputs/regions.json (cortical Desikan-Killiany -> canonical FIPAT keys)
    - ENIGMA Toolbox code and files: BSD 3-Clause. Schaefer 2018 parcellation: MIT (CBIG).
      Yeo et al. 2011, J Neurophysiol 106:1125; Schaefer et al. 2018, Cereb Cortex 28:3095.

Outputs:
    - public/data/yeo/networks.json
    - bundles/yeo/reports/build_report.json

Usage: python bundles/yeo/scripts/build.py
"""
import csv
import json
import os
from collections import Counter, defaultdict
from datetime import date

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE, "..", ".."))
SRC = os.path.join(BUNDLE, "sources")

STEP = {
    "name": "yeo-build",
    "requires": ["yeo-fetch"],
    "sources": {
        "aparc": os.path.join(SRC, "aparc_fsa5.csv"),
        "schaefer": os.path.join(SRC, "schaefer_400_fsa5.csv"),
        "aparc_names": os.path.join(SRC, "strucLabels_ctx.csv"),
        "schaefer_names": os.path.join(SRC, "strucLabels_ctx_schaefer_400.csv"),
        "regions": os.path.join(BUNDLE, "inputs", "regions.json"),
    },
    "outputs": {
        "app": os.path.join(ROOT_DIR, "extensions", "datasets", "yeo", "data", "networks.json"),
        "passports": os.path.join(BUNDLE, "maps", "networks.sssom.tsv"),
        "report": os.path.join(BUNDLE, "reports", "build_report.json"),
    },
}

# Yeo 2011 network codes -> (code, readable name, canonical yeo7: key, wikidata QID, SSSOM predicate, object label, note)
# Per ADR 0015 & 0020: Yeo owns the `yeo7:` prefix; `visual` and `limbic` are closeMatch (not exactMatch)
# because Yeo's cortex-only parcels differ from the textbook anatomical visual cortex / limbic system.
NETWORKS = [
    ("Vis", "Visual", "yeo7:visual", "wikidata:Q75785", "skos:closeMatch", "Visual cortex", "Cortex-only resting-state visual network; close to anatomical visual cortex"),
    ("SomMot", "Somatomotor", "yeo7:somatomotor", "wikidata:Q55632863", "skos:exactMatch", "Sensorimotor network", ""),
    ("DorsAttn", "Dorsal attention", "yeo7:dorsal-attention", "wikidata:Q5298764", "skos:exactMatch", "Dorsal attention network", ""),
    ("SalVentAttn", "Salience / ventral attention", "yeo7:salience-ventral-attention", "wikidata:Q48997354", "skos:exactMatch", "Salience network", ""),
    ("Limbic", "Limbic", "yeo7:limbic", "wikidata:Q192560", "skos:closeMatch", "Limbic system", "Yeo limbic is orbitofrontal cortex + temporal pole (cortex only), not the textbook limbic system"),
    ("Cont", "Frontoparietal control (executive)", "yeo7:frontoparietal-control", "wikidata:Q97193794", "skos:exactMatch", "Frontoparietal network", ""),
    ("Default", "Default mode", "yeo7:default-mode", "wikidata:Q1182555", "skos:exactMatch", "Default mode network", ""),
]
# aparc_fsa5 labels of the 68 regions, in strucLabels_ctx.csv order (skip 0, 4, 39)
APARC_LABELS = list(range(1, 4)) + list(range(5, 39)) + list(range(40, 71))


def read_ints(path):
    """Read a whitespace-separated list of integer parcellation labels (one per surface point)."""
    with open(path, encoding="utf-8") as f:
        return [int(float(x)) for x in f.read().split()]


def read_names(path):
    """Read a comma-separated list of region or parcel names in label order."""
    with open(path, encoding="utf-8") as f:
        return [x.strip() for x in f.read().strip().split(",")]


def main():
    """Compute Yeo 7-network shares per cortical region, attach canonical FIPAT keys, and write app JSON and report."""
    aparc = read_ints(STEP["sources"]["aparc"])
    schaefer = read_ints(STEP["sources"]["schaefer"])
    dk_names = read_names(STEP["sources"]["aparc_names"])
    sch_names = read_names(STEP["sources"]["schaefer_names"])
    assert len(aparc) == len(schaefer) == 20484, "expected fsaverage5 (20,484 points)"
    assert len(dk_names) == 68 and len(sch_names) == 400

    # Schaefer parcel (1..400) -> network code, from "7Networks_LH_Default_PFC_1"
    parcel_net = {i + 1: n.split("_")[2] for i, n in enumerate(sch_names)}
    label_to_dk = dict(zip(APARC_LABELS, dk_names))

    counts = defaultdict(Counter)
    for a, s in zip(aparc, schaefer):
        if a in label_to_dk and s:
            counts[label_to_dk[a]][parcel_net[s]] += 1

    with open(STEP["sources"]["regions"], encoding="utf-8") as f:
        region_map = json.load(f)["regions"]

    regions = {}
    for dk in dk_names:
        side, token = ("left" if dk.startswith("L_") else "right"), dk[2:]
        c = counts[dk]
        total = sum(c.values())
        shares = {code: round(c[code] / total, 3) for code, *_ in NETWORKS if c[code]} if total else {}
        entry = region_map.get(token, {})
        regions[dk] = {
            "region": token,
            "label": entry.get("label", token),
            "side": side,
            "network": max(shares, key=shares.get) if shares else None,
            "shares": dict(sorted(shares.items(), key=lambda kv: -kv[1])),
            "points": total,
            "structures": entry.get("structures", []),
            "names": entry.get("names", []),
            "match": entry.get("match", "none"),
        }

    networks = []
    sssom_rows = []
    for code, name, key, qid, predicate, obj_label, comment in NETWORKS:
        members = sorted(
            (dk for dk, r in regions.items() if r["network"] == code),
            key=lambda dk: -regions[dk]["shares"].get(code, 0),
        )
        networks.append({
            "id": code,
            "key": key,
            "name": name,
            "wikidata": qid,
            "regions": members,
        })
        sssom_rows.append({
            "subject_id": key,
            "subject_label": f"{name} network (Yeo 7)",
            "predicate_id": predicate,
            "object_id": qid,
            "object_label": obj_label,
            "mapping_justification": "semapv:ManualMappingCuration",
            "match_method": "yeo:passport",
            "review": "unreviewed",
            "comment": comment,
        })

    os.makedirs(os.path.dirname(STEP["outputs"]["passports"]), exist_ok=True)
    with open(STEP["outputs"]["passports"], "w", encoding="utf-8", newline="") as f:
        f.write("# mapping_set_id: 3dns/bundles/yeo/networks\n")
        f.write("# license: https://creativecommons.org/publicdomain/zero/1.0/\n")
        f.write(f"# mapping_date: {date.today().isoformat()}\n")
        f.write("# mapping_tool: bundles/yeo/scripts/build.py\n")
        f.write("# subject_vocabulary: Yeo et al. 2011 7-network parcellation (yeo7:<slug>)\n")
        f.write("# curie_map:\n")
        f.write("#   yeo7: https://3dns.local/yeo7/\n")
        f.write("#   wikidata: http://www.wikidata.org/entity/\n")
        f.write("#   skos: http://www.w3.org/2004/02/skos/core#\n")
        f.write("#   semapv: https://w3id.org/semapv/vocab/\n")
        writer = csv.DictWriter(
            f,
            fieldnames=[
                "subject_id", "subject_label", "predicate_id", "object_id",
                "object_label", "mapping_justification", "match_method", "review", "comment",
            ],
            delimiter="\t",
            lineterminator="\n",
        )
        writer.writeheader()
        writer.writerows(sssom_rows)

    os.makedirs(os.path.dirname(STEP["outputs"]["app"]), exist_ok=True)
    with open(STEP["outputs"]["app"], "w", encoding="utf-8", newline="\n") as f:
        json.dump(
            {
                "about": (
                    "Yeo 2011 seven networks per Desikan-Killiany cortical region: share of the region's "
                    "surface in each network, dominant network, and canonical FIPAT structure keys. "
                    "Generated by bundles/yeo/scripts/build.py."
                ),
                "sources": (
                    "Yeo et al. 2011 networks via the Schaefer 2018 400-parcel atlas (MIT); "
                    "fsaverage5 parcellations from the ENIGMA Toolbox (BSD 3-Clause)."
                ),
                "networks": networks,
                "regions": regions,
            },
            f,
            indent=2,
            ensure_ascii=False,
        )

    report = {
        "regions": len(regions),
        "mapped_to_fipat": sum(1 for r in regions.values() if r["structures"]),
        "by_network": {n["name"]: len(n["regions"]) for n in networks},
        "mixed_regions": sorted(dk for dk, r in regions.items() if r["shares"] and max(r["shares"].values()) < 0.6),
        "unmapped_regions": sorted(dk for dk, r in regions.items() if not r["structures"]),
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["report"]), exist_ok=True)
    with open(STEP["outputs"]["report"], "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, indent=2)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
