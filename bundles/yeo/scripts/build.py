"""
Yeo 2011 seven brain networks → the 68 cortical ENIGMA (Desikan-Killiany) regions → structure keys.

Why:
    The seven resting-state networks (visual, somatomotor, dorsal attention, salience / ventral
    attention, limbic, frontoparietal control, default mode) are how brain function is often
    explained. Showing which network a region mostly belongs to links anatomy to function.

How:
    - Both parcellations come on the same fsaverage5 surface (20,484 points) in the ENIGMA Toolbox:
      Desikan-Killiany (aparc_fsa5.csv) and Schaefer 2018, 400 parcels with Yeo 7-network labels
      (schaefer_400_fsa5.csv + strucLabels_ctx_schaefer_400.csv).
    - For each Desikan region: the share of its surface points in each network (points outside any
      Schaefer parcel, e.g. the medial wall, are left out). Dominant network = largest share.
    - Desikan label order in aparc_fsa5.csv: 0 = unknown, 4 / 39 = corpus callosum (left / right),
      the 68 regions are the rest in strucLabels_ctx.csv order. Taken from the ENIGMA Toolbox's own
      code (enigmatoolbox/utils/parcellation.py, parcel_to_surface: a_idx).
    - Regions → meshes through the ENIGMA bundle's region map (bundles/enigma/inputs/regions.json),
      resolved to mesh ids here (`entity_ids`), with the same folder rule as the ENIGMA build.
    Caveats: Yeo networks are cortical only (no amygdala, hippocampus, thalamus: Yeo's "limbic" is
    orbitofrontal cortex and temporal pole). A Desikan region often spans several networks: the
    shares say how much.

Requires: bundles/enigma (inputs/regions.json for meshes, public/data/enigma/graph.json for readable
region names), bundles/yeo/scripts/fetch.py (the pinned sources).

Sources:
    - bundles/yeo/sources/ (pinned by scripts/fetch.py, ENIGMA Toolbox commit b08974b5):
      aparc_fsa5.csv, schaefer_400_fsa5.csv, strucLabels_ctx.csv, strucLabels_ctx_schaefer_400.csv
    - ENIGMA Toolbox code and files: BSD 3-Clause. Schaefer 2018 parcellation: MIT (CBIG).
      Yeo et al. 2011, J Neurophysiol 106:1125; Schaefer et al. 2018, Cereb Cortex 28:3095.

Outputs: public/data/yeo/networks.json, bundles/yeo/reports/build_report.json

Usage: python bundles/yeo/scripts/build.py
"""
import glob
import json
import os
from collections import Counter, defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
BUNDLE = os.path.abspath(os.path.join(HERE, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE, "..", ".."))
SRC = os.path.join(BUNDLE, "sources")

STEP = {
    "name": "yeo-build",
    "requires": ["enigma"],
    "sources": {
        "aparc": os.path.join(SRC, "aparc_fsa5.csv"),
        "schaefer": os.path.join(SRC, "schaefer_400_fsa5.csv"),
        "aparc_names": os.path.join(SRC, "strucLabels_ctx.csv"),
        "schaefer_names": os.path.join(SRC, "strucLabels_ctx_schaefer_400.csv"),
        "regions": os.path.join(ROOT_DIR, "bundles", "enigma", "inputs", "regions.json"),
        "enigma_graph": os.path.join(ROOT_DIR, "public", "data", "enigma", "graph.json"),
    },
    "outputs": {
        "app": os.path.join(ROOT_DIR, "public", "data", "yeo", "networks.json"),
        "report": os.path.join(BUNDLE, "reports", "build_report.json"),
    },
}

# Yeo 2011 network codes as used in Schaefer label names → readable names (order as in Yeo 2011)
NETWORKS = [
    ("Vis", "Visual"),
    ("SomMot", "Somatomotor"),
    ("DorsAttn", "Dorsal attention"),
    ("SalVentAttn", "Salience / ventral attention"),
    ("Limbic", "Limbic"),
    ("Cont", "Frontoparietal control (executive)"),
    ("Default", "Default mode"),
]
# aparc_fsa5 labels of the 68 regions, in strucLabels_ctx.csv order (skip 0, 4, 39)
APARC_LABELS = list(range(1, 4)) + list(range(5, 39)) + list(range(40, 71))


def index_anatomy():
    """structure key -> anatomy nodes carrying it (meshes and folders)."""
    index = defaultdict(list)

    def walk(n):
        if n.get("structure"):
            index[n["structure"]].append(n)
        for c in n.get("children", []):
            walk(c)
    for path in glob.glob(os.path.join(ROOT_DIR, "public", "data", "anatomy", "*.json")):
        if not os.path.basename(path).startswith("palette."):
            with open(path, encoding="utf-8") as f:
                walk(json.load(f))
    return index


def meshes_for(keys, side, index):
    """Mesh ids showing these keys on one side; a folder without a side gives its meshes on that side
    (same rule as bundles/enigma/scripts/build.py, resolve_region)."""
    out = []
    for key in keys:
        nodes = index.get(key, [])
        on_side = [n for n in nodes if n.get("type") == "mesh" and n.get("side") == side]
        if not on_side:
            stack = [n for n in nodes if not n.get("side")]
            while stack:
                n = stack.pop()
                if n.get("type") == "mesh" and n.get("side") == side:
                    on_side.append(n)
                stack.extend(n.get("children", []))
        out.extend(n["id"] for n in on_side)
    return sorted(set(out))


def read_ints(path):
    """A whitespace-separated list of numbers (one label per surface point)."""
    with open(path, encoding="utf-8") as f:
        return [int(float(x)) for x in f.read().split()]


def read_names(path):
    """A comma-separated list of names (one per region or parcel, in label order)."""
    with open(path, encoding="utf-8") as f:
        return [x.strip() for x in f.read().strip().split(",")]


def main():
    """Count, per Desikan region, its surface points in each Yeo network; attach meshes; write the
    app file (regions with shares and main network, networks with their regions) and a report."""
    aparc = read_ints(STEP["sources"]["aparc"])
    schaefer = read_ints(STEP["sources"]["schaefer"])
    dk_names = read_names(STEP["sources"]["aparc_names"])
    sch_names = read_names(STEP["sources"]["schaefer_names"])
    assert len(aparc) == len(schaefer) == 20484, "expected fsaverage5 (20,484 points)"
    assert len(dk_names) == 68 and len(sch_names) == 400

    # Schaefer parcel (1..400) → network code, from "7Networks_LH_Default_PFC_1"
    parcel_net = {i + 1: n.split("_")[2] for i, n in enumerate(sch_names)}
    label_to_dk = dict(zip(APARC_LABELS, dk_names))

    counts = defaultdict(Counter)
    for a, s in zip(aparc, schaefer):
        if a in label_to_dk and s:
            counts[label_to_dk[a]][parcel_net[s]] += 1

    with open(STEP["sources"]["regions"], encoding="utf-8") as f:
        region_map = json.load(f)["regions"]

    with open(STEP["sources"]["enigma_graph"], encoding="utf-8") as f:
        # "Banks of superior temporal sulcus.l" -> "Banks of superior temporal sulcus"
        dk_label = {n["enigma_id"]: n["label"].rsplit(".", 1)[0] if n["label"][-2:] in (".l", ".r") else n["label"]
                    for n in json.load(f)["nodes"]}

    anatomy = index_anatomy()
    regions = {}
    for dk in dk_names:
        side, token = ("left" if dk.startswith("L_") else "right"), dk[2:]
        c = counts[dk]
        total = sum(c.values())
        shares = {code: round(c[code] / total, 3) for code, _ in NETWORKS if c[code]} if total else {}
        entry = region_map.get(token, {})
        regions[dk] = {
            "region": token,
            "label": dk_label.get(dk, token),
            "side": side,
            "network": max(shares, key=shares.get) if shares else None,
            "shares": dict(sorted(shares.items(), key=lambda kv: -kv[1])),
            "points": total,
            "structures": entry.get("structures", []),
            "names": entry.get("names", []),
            "entity_ids": meshes_for(entry.get("structures", []), side, anatomy),
            "match": entry.get("match", "none"),
        }

    networks = []
    for code, name in NETWORKS:
        members = sorted((dk for dk, r in regions.items() if r["network"] == code),
                         key=lambda dk: -regions[dk]["shares"].get(code, 0))
        networks.append({"id": code, "name": name, "regions": members})

    os.makedirs(os.path.dirname(STEP["outputs"]["app"]), exist_ok=True)
    with open(STEP["outputs"]["app"], "w", encoding="utf-8", newline="\n") as f:
        json.dump({
            "about": "Yeo 2011 seven networks per ENIGMA (Desikan-Killiany) cortical region: share of the region's "
                     "surface in each network, dominant network, and the region's structure keys. "
                     "Generated by bundles/yeo/scripts/build.py.",
            "sources": "Yeo et al. 2011 networks via the Schaefer 2018 400-parcel atlas (MIT); "
                       "fsaverage5 parcellations from the ENIGMA Toolbox (BSD 3-Clause).",
            "networks": networks,
            "regions": regions,
        }, f, indent=2, ensure_ascii=False)

    report = {
        "regions": len(regions),
        "by_network": {n["name"]: len(n["regions"]) for n in networks},
        "mixed_regions": sorted(dk for dk, r in regions.items() if r["shares"] and max(r["shares"].values()) < 0.6),
        "regions_without_mesh": sorted(dk for dk, r in regions.items() if not r["entity_ids"]),
    }
    os.makedirs(os.path.dirname(STEP["outputs"]["report"]), exist_ok=True)
    with open(STEP["outputs"]["report"], "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
