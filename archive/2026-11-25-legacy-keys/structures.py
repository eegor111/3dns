"""
Structure keys (ADR 0003).

Tags every node in the anatomy JSONs with the anatomical structure it belongs to,
and keeps public/data/structures.json (one row per structure) up to date.

- Mesh/group JSONs are generated data: `structure` (and `side` for left/right meshes)
  are recomputed on every run.
- structures.json is reviewed data: new keys are appended, existing rows are never
  rewritten or deleted. Keys that no longer match any node are reported as orphans.

Key = slug of the node name without its .l / .r / .g suffix
("Medulla oblongata.l" -> "medulla-oblongata"). Once a key exists it never changes.
If Z-Anatomy renames a structure, map the new name to the old key in
structure_overrides.json ({"New name": "old-key"}) instead of letting a new key appear.

Usage: npm run structures   (also runs automatically after the scan in `npm run import`)
"""
import os
import re
import sys
import json
import unicodedata
from datetime import date

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))
for p in (ROOT_DIR, CURRENT_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from pipeline import ui  # noqa: E402

DEFAULT_ANATOMY_DIR = os.path.join(ROOT_DIR, "public", "data", "anatomy")
STRUCTURES_PATH = os.path.join(ROOT_DIR, "public", "data", "structures.json")
OVERRIDES_PATH = os.path.join(BUNDLE_DIR, "inputs", "structure_overrides.json")
REPORT_PATH = os.path.join(BUNDLE_DIR, "reports", "structures_report.json")

SUFFIX_RE = re.compile(r"\.(l|r|g)$", re.IGNORECASE)
SIDE_RE = re.compile(r"\.(l|r)$", re.IGNORECASE)
SIDES = {"l": "left", "r": "right"}


def base_name(node):
    """Display name without Z-Anatomy's .l / .r / .g suffix."""
    return SUFFIX_RE.sub("", (node.get("name") or node["id"]).strip()).strip()


def slugify(name):
    text = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode("ascii")
    text = text.lower().replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", "-", text).strip("-")


def own_side(node_id):
    match = SIDE_RE.search(node_id)
    return SIDES[match.group(1).lower()] if match else None


def load_json(path, default):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(path, data, like_path=None):
    """Write with indent=2, keeping the line endings of the existing file."""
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
    """Put `structure`/`side` right after `name` (readable diffs); drop stale values."""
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


def tag_tree(root, system, overrides, seen, report):
    """Walk one system tree; add `structure` (+ explicit `side`) to every node, in place."""

    def visit(node):
        name = base_name(node)
        key = overrides.get(name) or slugify(name)
        if not key:
            report["unkeyable"].append({"system": system, "id": node["id"], "name": node.get("name")})
            key = None
        side = own_side(node["id"]) if node.get("type") == "mesh" else None
        set_tags(node, key, side)

        if key:
            seen.setdefault(key, {"names": set(), "nodes": [], "refs": []})
            seen[key]["names"].add(name)
            seen[key]["nodes"].append({"system": system, "id": node["id"], "type": node.get("type")})
            seen[key]["refs"].append(node)

        for child in node.get("children", []):
            visit(child)

    visit(root)


def infer_missing_sides(seen, report):
    """A pair where one mesh lost its suffix (`Cochlear nerve.l` + `Cochlear nerve`):
    the bare one is the opposite side. Parents are not used: Z-Anatomy files midline
    structures (basilar artery, corpus callosum) under sided parents."""
    opposite = {"left": "right", "right": "left"}
    for key, info in seen.items():
        meshes = [n for n in info["refs"] if n.get("type") == "mesh"]
        sided = [n["side"] for n in meshes if n.get("side")]
        bare = [n for n in meshes if not n.get("side")]
        if len(sided) == 1 and len(bare) == 1:
            side = opposite[sided[0]]
            set_tags(bare[0], key, side)
            report["side_inferred"].append({"id": bare[0]["id"], "side": side, "partner_side": sided[0]})


def is_clean(nodes):
    """One node, or exactly one .l and one .r mesh."""
    if len(nodes) == 1:
        return True
    ids = sorted(n["id"][-2:].lower() for n in nodes)
    return len(nodes) == 2 and ids == [".l", ".r"]


def run_structures(anatomy_dir=DEFAULT_ANATOMY_DIR, quiet=False):
    overrides = load_json(OVERRIDES_PATH, {})
    files = sorted(f for f in os.listdir(anatomy_dir) if f.endswith(".json") and not f.startswith("palette."))
    if not files:
        ui.print_warning(f"No anatomy JSONs in {anatomy_dir}; skipping structure keys.")
        return False

    report = {"unkeyable": [], "side_inferred": [], "collisions": [], "multi_node": [],
              "new_keys": [], "orphans": [], "name_differs": []}
    seen = {}
    trees = {}
    for filename in files:
        path = os.path.join(anatomy_dir, filename)
        tree = load_json(path, None)
        tag_tree(tree, filename[:-5], overrides, seen, report)
        trees[path] = tree

    # Two different names producing one slug = a real clash; stop before writing anything.
    for key, info in seen.items():
        if len(info["names"]) > 1 and not any(overrides.get(n) == key for n in info["names"]):
            report["collisions"].append({"key": key, "names": sorted(info["names"])})
    if report["collisions"]:
        write_json(REPORT_PATH, report)
        ui.print_fatal(f"{len(report['collisions'])} key collision(s); nothing written.",
                       f"Resolve them in {OVERRIDES_PATH}. Details: {REPORT_PATH}")
        return False

    infer_missing_sides(seen, report)
    for key, info in sorted(seen.items()):
        if not is_clean(info["nodes"]):
            report["multi_node"].append({"key": key, "nodes": info["nodes"]})

    # structures.json: append only.
    doc = load_json(STRUCTURES_PATH, None) or {
        "about": "One row per anatomical structure. Keys never change. Rows are reviewed data: "
                 "scripts append, never rewrite. See docs/adr/0003.",
        "licence": "CC0-1.0",
        "structures": {},
    }
    rows = doc["structures"]
    today = date.today().isoformat()
    for key, info in sorted(seen.items()):
        name = sorted(info["names"])[0]
        if key not in rows:
            rows[key] = {"name": name, "added": today}
            report["new_keys"].append(key)
        elif rows[key].get("name") not in info["names"]:
            report["name_differs"].append({"key": key, "row": rows[key].get("name"), "data": sorted(info["names"])})
    report["orphans"] = sorted(k for k in rows if k not in seen)
    doc["structures"] = dict(sorted(rows.items()))

    for path, tree in trees.items():
        write_json(path, tree)
    write_json(STRUCTURES_PATH, doc, like_path=os.path.join(anatomy_dir, files[0]))
    write_json(REPORT_PATH, report)

    # Ensure chunk rules are re-applied and baked into anatomy JSONs (ADR 0003, ADR 0006)
    from chunk_rules import run_chunk_rules
    run_chunk_rules(anatomy_dir, quiet=quiet)

    node_count = sum(len(i["nodes"]) for i in seen.values())
    summary = {
        "Nodes tagged": node_count,
        "Structures": len(seen),
        "New keys": len(report["new_keys"]),
        "Orphaned keys": len(report["orphans"]),
        "Not a single/pair": len(report["multi_node"]),
        "Side inferred": len(report["side_inferred"]),
        "Name differs": len(report["name_differs"]),
        "Unkeyable": len(report["unkeyable"]),
    }
    if quiet:
        ui.print_step(f"Structure keys: {len(seen)} structures, {len(report['new_keys'])} new, "
                      f"{len(report['orphans'])} orphaned (report: reports/structures_report.json)")
    else:
        ui.print_summary("Structure keys", summary)
        ui.print_info("Report:", os.path.relpath(REPORT_PATH, ROOT_DIR))
    if report["orphans"]:
        ui.print_warning(f"{len(report['orphans'])} key(s) in structures.json match no node. "
                         "Renamed? Map the new name to the old key in structure_overrides.json.")
    return True


if __name__ == "__main__":
    ok = run_structures()
    sys.exit(0 if ok else 1)
