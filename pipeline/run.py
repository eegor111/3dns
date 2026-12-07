"""
Agnostic data-pipeline runner for 3DNS dataset bundles.

Discovers every bundle under bundles/<name>/, reads its DATASET.md STEP_ORDER (or runs scripts
alphabetically), executes each step in an isolated Python subprocess, and refreshes the bundle's
generated Docs/Methods page (pipeline/methods.py).

Usage:
    python pipeline/run.py                   # Interactive bundle picker
    python pipeline/run.py --list            # Show all discovered bundles and steps
    python pipeline/run.py fipat             # Run one bundle (all its steps + methods)
    python pipeline/run.py fipat yeo         # Run several bundles in order
    python pipeline/run.py --all             # Run every bundle that has scripts + crosswalk + methods --all
    python pipeline/run.py --crosswalk       # Compile Core crosswalk only (pipeline/crosswalk.py)
    python pipeline/run.py --relations       # Compile Core verb list only (pipeline/relations.py)
    python pipeline/run.py --methods         # Refresh Docs/Methods pages only (methods.py --all)
    python pipeline/run.py fipat --no-methods
"""
import argparse
import glob
import os
import re
import subprocess
import sys
import time

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
BUNDLES_DIR = os.path.join(ROOT_DIR, "bundles")
CROSSWALK_SCRIPT = os.path.join(ROOT_DIR, "pipeline", "crosswalk.py")
RELATIONS_SCRIPT = os.path.join(ROOT_DIR, "pipeline", "relations.py")
METHODS_SCRIPT = os.path.join(ROOT_DIR, "pipeline", "methods.py")

if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from rich.table import Table  # noqa: E402
from pipeline import ui  # noqa: E402


def parse_dataset_md(bundle_dir):
    """Read title and STEP_ORDER from bundles/<name>/DATASET.md if present."""
    path = os.path.join(bundle_dir, "DATASET.md")
    if not os.path.exists(path):
        return None, []
    with open(path, "r", encoding="utf-8") as f:
        text = f.read()
    title = next((line[2:].strip() for line in text.splitlines() if line.startswith("# ")), None)
    order = []
    m = re.search(r"STEP_ORDER:\s*([\w ,-]+)", text)
    if m:
        order = [s.strip() for s in m.group(1).split(",") if s.strip()]
    return title, order


def discover_bundles():
    """Scan bundles/ and return metadata + ordered scripts for each dataset bundle."""
    bundles = []
    if not os.path.isdir(BUNDLES_DIR):
        return bundles
    for name in sorted(os.listdir(BUNDLES_DIR)):
        bdir = os.path.join(BUNDLES_DIR, name)
        if not os.path.isdir(bdir) or name.startswith((".", "_")):
            continue
        title, step_order = parse_dataset_md(bdir)
        raw_scripts = sorted(glob.glob(os.path.join(bdir, "scripts", "*.py")))
        by_stem = {os.path.splitext(os.path.basename(p))[0]: p for p in raw_scripts}
        if step_order:
            ordered = [by_stem[s] for s in step_order if s in by_stem]
            ordered += [p for p in raw_scripts if os.path.splitext(os.path.basename(p))[0] not in step_order]
        else:
            ordered = raw_scripts
        bundles.append({
            "name": name,
            "title": title or name,
            "dir": bdir,
            "has_dataset_md": os.path.exists(os.path.join(bdir, "DATASET.md")),
            "scripts": ordered,
            "step_names": [os.path.splitext(os.path.basename(p))[0] for p in ordered],
        })
    return bundles


def print_bundle_table(bundles):
    """Render the discovered bundles table using the 3DNS Cyberpunk theme."""
    table = Table(show_header=True, header_style="info", border_style="grid")
    table.add_column("#", justify="right", style="spacer", width=3)
    table.add_column("Bundle", style="primary", width=14)
    table.add_column("Steps (in order)", style="text", width=26)
    table.add_column("DATASET.md", justify="center", width=10)
    table.add_column("Title", style="text")

    for idx, b in enumerate(bundles, 1):
        steps_str = " → ".join(b["step_names"]) if b["step_names"] else "[spacer](no scripts)[/spacer]"
        doc_str = "[info]✓[/info]" if b["has_dataset_md"] else "[spacer]—[/spacer]"
        table.add_row(str(idx), b["name"], steps_str, doc_str, b["title"])

    ui.console.print(table)


def run_subprocess(cmd, label):
    """Execute one script in a clean subprocess, streaming its output and timing it."""
    t0 = time.monotonic()
    ui.print_info(f"Running [primary]{label}[/primary]")
    result = subprocess.run(cmd, cwd=ROOT_DIR)
    elapsed = time.monotonic() - t0
    if result.returncode != 0:
        ui.print_fatal(f"Step failed ({label})", f"Exit code {result.returncode} after {elapsed:.1f}s")
        return False
    ui.print_step(f"Finished [primary]{label}[/primary] [spacer]({elapsed:.1f}s)[/spacer]")
    return True


def run_bundle(bundle, refresh_methods=True):
    """Run all scripts of one bundle in STEP_ORDER, then optionally regenerate its methods.json."""
    if not bundle["scripts"]:
        ui.print_warning(f"Bundle '{bundle['name']}' has no scripts in bundles/{bundle['name']}/scripts/.")
        return True

    ui.console.print()
    ui.print_header(f"Bundle: {bundle['name']} — {bundle['title']}")
    for script_path in bundle["scripts"]:
        rel = os.path.relpath(script_path, ROOT_DIR).replace(os.sep, "/")
        if not run_subprocess([sys.executable, script_path], rel):
            return False

    if refresh_methods:
        if not run_subprocess([sys.executable, METHODS_SCRIPT, bundle["name"]], f"pipeline/methods.py {bundle['name']}"):
            return False
    return True


def run_crosswalk():
    """Compile per-bundle passports into public/data/crosswalk/crosswalk.json."""
    ui.console.print()
    ui.print_header("Core Crosswalk Compiler")
    return run_subprocess([sys.executable, CROSSWALK_SCRIPT], "pipeline/crosswalk.py")


def run_relations():
    """Compile the shared verb list into public/data/relations/relations.json."""
    ui.console.print()
    ui.print_header("Core Relations Compiler")
    return run_subprocess([sys.executable, RELATIONS_SCRIPT], "pipeline/relations.py")


def run_methods_all():
    """Regenerate methods.json for all bundles and public/data/docs/index.json."""
    ui.console.print()
    ui.print_header("Docs & Methods Generator")
    return run_subprocess([sys.executable, METHODS_SCRIPT, "--all"], "pipeline/methods.py --all")


def interactive_menu(bundles, refresh_methods=True):
    """Show the discovered bundles and let the user pick what to run."""
    ui.print_header("3DNS Data Pipeline Runner")
    print_bundle_table(bundles)
    ui.console.print()
    ui.console.print(
        "  [info]Enter bundle number(s) or name(s)[/info] (space-separated), "
        "[primary]all[/primary], [primary]crosswalk[/primary], [primary]methods[/primary], or [spacer]q[/spacer] to quit."
    )
    try:
        choice = input("  > ").strip()
    except (EOFError, KeyboardInterrupt):
        ui.console.print()
        return 0

    if not choice or choice.lower() in ("q", "quit", "exit"):
        return 0
    if choice.lower() == "crosswalk":
        return 0 if run_crosswalk() else 1
    if choice.lower() == "methods":
        return 0 if run_methods_all() else 1
    if choice.lower() == "all":
        return run_all_bundles(bundles, refresh_methods=refresh_methods)

    by_name = {b["name"]: b for b in bundles}
    selected = []
    for token in choice.split():
        if token.isdigit():
            idx = int(token) - 1
            if 0 <= idx < len(bundles):
                selected.append(bundles[idx])
                continue
        if token in by_name:
            selected.append(by_name[token])
        else:
            ui.print_warning(f"Unknown bundle: '{token}'")
            return 1

    for b in selected:
        if not run_bundle(b, refresh_methods=refresh_methods):
            return 1
    return 0


def run_all_bundles(bundles, refresh_methods=True):
    """Run every bundle with scripts (anchor bundles first), compile crosswalk, then refresh docs index."""
    # Prefer fipat first when running everything so anchor data is always fresh
    priority = {"fipat": 0, "zanatomy": 1, "enigma": 2, "yeo": 3}
    ordered = sorted(bundles, key=lambda b: (priority.get(b["name"], 50), b["name"]))
    for b in ordered:
        if not b["scripts"]:
            continue
        if not run_bundle(b, refresh_methods=False):
            return 1
    if not run_crosswalk():
        return 1
    if not run_relations():
        return 1
    if refresh_methods:
        if not run_methods_all():
            return 1
    return 0


def main():
    """Parse CLI arguments and dispatch to list, interactive picker, crosswalk, methods, or bundle runs."""
    parser = argparse.ArgumentParser(description="3DNS agnostic dataset bundle runner")
    parser.add_argument("bundles", nargs="*", help="Bundle name(s) to run (omit for interactive menu)")
    parser.add_argument("--list", action="store_true", help="List discovered bundles and exit")
    parser.add_argument("--all", action="store_true", help="Run all bundles that have scripts")
    parser.add_argument("--crosswalk", action="store_true", help="Run pipeline/crosswalk.py only")
    parser.add_argument("--relations", action="store_true", help="Run pipeline/relations.py only")
    parser.add_argument("--methods", action="store_true", help="Run pipeline/methods.py --all only")
    parser.add_argument("--no-methods", action="store_true", help="Skip regenerating methods.json after building")
    args = parser.parse_args()

    bundles = discover_bundles()
    if args.list:
        ui.print_header("3DNS Discovered Bundles")
        print_bundle_table(bundles)
        return 0

    if args.crosswalk:
        return 0 if run_crosswalk() else 1
    if args.relations:
        return 0 if run_relations() else 1

    if args.methods:
        return 0 if run_methods_all() else 1

    refresh_methods = not args.no_methods
    if args.all:
        return run_all_bundles(bundles, refresh_methods=refresh_methods)

    if args.bundles:
        by_name = {b["name"]: b for b in bundles}
        for name in args.bundles:
            if name not in by_name:
                ui.print_fatal(f"Unknown bundle '{name}'.", f"Available: {', '.join(by_name)}")
                return 1
            if not run_bundle(by_name[name], refresh_methods=refresh_methods):
                return 1
        return 0

    return interactive_menu(bundles, refresh_methods=refresh_methods)


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        ui.console.print()
        ui.print_info("Interrupted by user.")
        sys.exit(0)
