"""
Chunk rules pre-production baker (ADR 0003, ADR 0006).

Applies bundles/zanatomy/inputs/chunk_rules.json to public/data/anatomy/*.json at build time,
ensuring each node carries its final `chunk` ('core' | 'detail'), `lock`, and `locked` status.

Live builds (web, desktop) consume only the pre-baked JSON, avoiding runtime build steps.
The chunk editor in dev mode modifies chunk_rules.json and re-runs this logic.

Usage:
  npm run chunk-rules
  (also runs automatically in `npm run import`)
"""
import os
import re
import sys
import json

CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))
for p in (ROOT_DIR, CURRENT_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from pipeline import ui  # noqa: E402

DEFAULT_ANATOMY_DIR = os.path.join(ROOT_DIR, "extensions", "datasets", "zanatomy", "data", "anatomy")
RULES_PATH = os.path.join(BUNDLE_DIR, "inputs", "chunk_rules.json")


def load_json(path, default=None):
    """Load a UTF-8 JSON file, returning `default` if the path does not exist."""
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def write_json(path, data, like_path=None):
    """Write with indent=2, preserving line endings of the probe/original file."""
    newline = "\n"
    probe = like_path or path
    if os.path.exists(probe):
        with open(probe, "rb") as f:
            if b"\r\n" in f.read(4096):
                newline = "\r\n"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8", newline=newline) as f:
        json.dump(data, f, indent=2)


def apply_chunk_rules_to_node(node, system_name, rules, parent_lock=None):
    """
    Applies chunk rules recursively to a node and its children.
    Matches the logic previously in entityRegistry.ts:
    1. Poly count == 0 mesh -> folder
    2. Parent lock == 'detail' -> detail
    3. Blacklist folders
    4. Blacklist patterns
    5. Whole-system whitelist
    6. Parent core lock inheritance (if not blacklisted)
    7. Whitelist keywords
    8. Mesh lock/chunk assignment + system_defaults fallback
    9. Empty folder cleanup
    """
    if node.get("type") == "mesh" and node.get("poly_count") == 0:
        node["type"] = "folder"

    is_mesh = node.get("type") == "mesh"
    lock = None

    # 1. Hard detail propagation from parent folder
    if parent_lock == "detail":
        lock = "detail"

    # 2. Blacklist folders
    if not lock and not is_mesh:
        blacklist_folders = rules.get("blacklist_folders") or rules.get("hard_detail_folders") or []
        node_id = node.get("id", "")
        node_name = node.get("name", "")
        clean_name = re.sub(r"\.[gj]$", "", node_name)
        if any(f in (node_id, node_name, clean_name) for f in blacklist_folders):
            lock = "detail"

    # 3. Blacklist patterns (evaluated on all nodes before core inheritance)
    if not lock:
        blacklist_patterns = rules.get("blacklist_patterns") or rules.get("hard_detail_patterns") or []
        node_id = node.get("id", "")
        node_name = node.get("name", "")
        for pat in blacklist_patterns:
            try:
                if re.search(pat, node_id) or re.search(pat, node_name):
                    lock = "detail"
                    break
            except Exception:
                pass

    # 4. Whole-system whitelist
    if not lock:
        whitelist_systems = rules.get("whitelist_systems") or []
        if any(s == system_name or s in system_name for s in whitelist_systems):
            lock = "core"

    # 5. Inherit parent's core lock if not blacklisted
    if not lock and parent_lock == "core":
        lock = "core"

    # 6. Whitelist keywords (major muscles, vital viscera, key bones, core joints)
    if not lock and is_mesh:
        whitelist_map = rules.get("whitelist_keywords") or rules.get("core_whitelist") or {}
        keywords = whitelist_map.get(system_name, [])
        lower_name = (node.get("name") or "").lower()
        for kw in keywords:
            if kw.lower() in lower_name:
                lock = "core"
                break

    # Assign lock and chunk
    if is_mesh:
        node["lock"] = lock
        node["locked"] = bool(lock)
        if lock:
            node["chunk"] = lock
        elif not node.get("chunk"):
            sys_defaults = rules.get("system_defaults", {})
            node["chunk"] = sys_defaults.get(system_name, "core")
    else:
        node["lock"] = lock
        node["locked"] = bool(lock)

    # Process children and filter out empty folders
    children = node.get("children", [])
    if children:
        for child in children:
            apply_chunk_rules_to_node(child, system_name, rules, lock)
        node["children"] = [
            c for c in children
            if not (c.get("type") == "folder" and not c.get("children"))
        ]


def run_chunk_rules(anatomy_dir=DEFAULT_ANATOMY_DIR, rules_path=RULES_PATH, quiet=False):
    """Bake core/detail chunk rules into every anatomy JSON in `anatomy_dir`."""
    rules = load_json(rules_path)
    if not rules:
        ui.print_warning(f"Could not load chunk rules from {rules_path}")
        return False

    if not os.path.exists(anatomy_dir):
        ui.print_warning(f"Anatomy directory not found: {anatomy_dir}")
        return False

    files = sorted(f for f in os.listdir(anatomy_dir) if f.endswith(".json") and not f.startswith("palette."))
    if not files:
        ui.print_warning(f"No anatomy JSONs in {anatomy_dir}; skipping chunk rules.")
        return False

    core_count = 0
    detail_count = 0
    folder_count = 0

    for filename in files:
        path = os.path.join(anatomy_dir, filename)
        tree = load_json(path)
        if not tree:
            continue

        system_name = tree.get("name") or filename[:-5].replace("_", " ").title()
        apply_chunk_rules_to_node(tree, system_name, rules)

        def count_nodes(n):
            nonlocal core_count, detail_count, folder_count
            if n.get("type") == "mesh":
                if n.get("chunk") == "core":
                    core_count += 1
                else:
                    detail_count += 1
            elif n.get("type") == "folder":
                folder_count += 1
            for c in n.get("children", []):
                count_nodes(c)

        count_nodes(tree)
        write_json(path, tree)

    summary = {
        "Systems processed": len(files),
        "Core meshes": core_count,
        "Detail meshes": detail_count,
        "Total meshes": core_count + detail_count,
        "Folders": folder_count,
    }

    if quiet:
        ui.print_step(f"Chunk rules: {core_count} core / {detail_count} detail meshes across {len(files)} systems")
    else:
        ui.print_summary("Chunk Rules Baked", summary)

    return True


if __name__ == "__main__":
    ok = run_chunk_rules()
    sys.exit(0 if ok else 1)
