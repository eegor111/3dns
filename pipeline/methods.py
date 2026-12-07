"""
Generate a bundle's methods page (how its data was made) from its own scripts, inputs and reports.
Belongs to no bundle. Output: extensions/datasets/<bundle>/data/methods.json, read by the app.

Why:
    Every number and link in 3DNS should be traceable: which source, which version, which steps,
    which decisions people made. Writing that by hand drifts from the code; generating it doesn't.

What it collects (docs/BUNDLES.md §8):
    - Per script (bundles/<name>/scripts/*.py, in the order of the bundle's `STEP_ORDER` if the
      DATASET.md lists one, else alphabetical): the module docstring split into its sections
      (Why / How / Sources / Outputs / Usage / Caveats ...), the STEP block (requires, sources,
      outputs, as paths relative to the repo), and every function with the first line of its
      docstring and its line range.
    - Code links: https://github.com/<repo>/blob/<commit>/<file>#L<a>-L<b>, where <commit> is the
      commit checked out when this runs (read from .git, no git command). Caveat: if the working
      files differ from that commit, the line numbers can be off; generate after committing.
    - Judgment calls (choices the code can't make by itself): every entry in bundles/<name>/inputs/*.json that carries a
      `note` or `reason`, every row of bundles/<name>/inputs/*.tsv with a `reason` column, plus frozen files
      (an inputs file with `model` and `runDate` = AI output).
    - Numbers: top-level numbers and small tables from bundles/<name>/reports/*.json.

Caveats:
    - Scripts are imported to read STEP (their main() is guarded, nothing runs). A script with
      side effects at import time would run them: keep scripts import-safe.

Also ships the bundle's DATASET.md and METHODS.md (as Markdown text; the app splits each into its
Technical / Scientific / UI/UX sections) and its monument as fields, and with
--all writes public/data/docs/index.json: every bundle, its title, monument and what it has.

Usage: python pipeline/methods.py <bundle>      e.g. python pipeline/methods.py yeo
       python pipeline/methods.py --all         every bundle in bundles/, plus the docs index
"""
import ast
import glob
import importlib.util
import inspect
import json
import os
import re
import sys
from datetime import date

sys.dont_write_bytecode = True  # importing bundle scripts shouldn't leave __pycache__ folders behind
ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
REPO = "eegor111/3dns"
SECTION_RE = re.compile(r"^([A-Z][A-Za-z /()-]{1,40}):\s*(.*)$")


def rel(path):
    return os.path.relpath(path, ROOT_DIR).replace(os.sep, "/") if isinstance(path, str) and os.path.isabs(path) else path


def current_commit():
    """The checked-out commit, from .git files (HEAD → ref → loose ref or packed-refs)."""
    git = os.path.join(ROOT_DIR, ".git")
    try:
        with open(os.path.join(git, "HEAD"), encoding="utf-8") as f:
            head = f.read().strip()
        if not head.startswith("ref: "):
            return head
        ref = head[5:]
        loose = os.path.join(git, *ref.split("/"))
        if os.path.exists(loose):
            with open(loose, encoding="utf-8") as f:
                return f.read().strip()
        with open(os.path.join(git, "packed-refs"), encoding="utf-8") as f:
            for line in f:
                if line.strip().endswith(" " + ref):
                    return line.split()[0]
    except OSError:
        pass
    return None


def split_docstring(doc):
    """Module docstring → {"summary": first paragraph, "<Section>": text, ...}."""
    out, current, buf = {}, "summary", []
    in_summary = True  # the first paragraph is always the summary, even if a line ends in ':'
    for line in (doc or "").strip().splitlines():
        if in_summary and not line.strip():
            in_summary = False
        m = SECTION_RE.match(line) if not in_summary and not line.startswith((" ", "\t", "-")) else None
        if m:
            out[current] = "\n".join(buf).strip()
            current, buf = m.group(1), [m.group(2)] if m.group(2) else []
        else:
            buf.append(line[4:] if line.startswith("    ") else line)
    out[current] = "\n".join(buf).strip()
    return {k: v for k, v in out.items() if v}


def jsonable(value):
    if isinstance(value, dict):
        return {k: jsonable(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [jsonable(v) for v in value]
    return rel(value) if isinstance(value, str) else value


def describe_script(path, commit):
    sys.modules.pop("fetch", None)  # avoid cross-bundle collision when multiple bundles have a fetch.py
    spec = importlib.util.spec_from_file_location(f"_methods_{os.path.basename(path)[:-3]}", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    file_rel = rel(path)
    base = f"https://github.com/{REPO}/blob/{commit}/{file_rel}" if commit else None

    functions = []
    with open(path, encoding="utf-8") as f:
        tree = ast.parse(f.read())
    for node in tree.body:
        if isinstance(node, ast.FunctionDef):
            doc = ast.get_docstring(node) or ""
            functions.append({
                "name": node.name,
                "does": doc.strip().splitlines()[0] if doc else "",
                "lines": [node.lineno, node.end_lineno],
                "url": f"{base}#L{node.lineno}-L{node.end_lineno}" if base else None,
            })
    return {
        "script": file_rel,
        "url": base,
        "doc": split_docstring(inspect.getdoc(module)),
        "step": jsonable(getattr(module, "STEP", {})),
        "functions": functions,
    }


def decisions(bundle_dir):
    """Hand-made inputs: entries with a note/reason, and frozen AI files."""
    out = []
    for path in sorted(glob.glob(os.path.join(bundle_dir, "inputs", "*.json"))):
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict) and data.get("model") and data.get("runDate"):
            out.append({"file": rel(path), "kind": "frozen AI output",
                        "what": f"{data['model']}, {data['runDate']}", "note": data.get("note", "")})
            continue

        def walk(obj, where):
            if isinstance(obj, dict):
                why = obj.get("reason") or obj.get("note")
                if why and isinstance(why, str):
                    out.append({"file": rel(path), "kind": "hand-made", "what": where, "note": why})
                for k, v in obj.items():
                    if isinstance(v, (dict, list)):
                        walk(v, f"{where}.{k}" if where else k)
            elif isinstance(obj, list):
                for i, v in enumerate(obj):
                    walk(v, f"{where}[{i}]")
        walk(data, "")

    for path in sorted(glob.glob(os.path.join(bundle_dir, "inputs", "*.tsv"))):
        with open(path, encoding="utf-8") as f:
            rows = [line.rstrip("\n").split("\t") for line in f if line.strip() and not line.startswith("#")]
        if not rows or "reason" not in rows[0]:
            continue
        reason_col = rows[0].index("reason")
        for row in rows[1:]:
            if len(row) > reason_col and row[reason_col].strip():
                what = " · ".join(v.strip() for v in row[:reason_col] if v.strip())
                out.append({"file": rel(path), "kind": "hand-made", "what": what, "note": row[reason_col].strip()})
    return out


def numbers(bundle_dir):
    """Top-level numbers and small number tables from the bundle's reports."""
    out = {}
    for path in sorted(glob.glob(os.path.join(bundle_dir, "reports", "*.json"))):
        with open(path, encoding="utf-8") as f:
            data = json.load(f)
        picked = {}
        for k, v in data.items():
            if isinstance(v, (int, float)):
                picked[k] = v
            elif isinstance(v, dict) and v and all(isinstance(x, (int, float)) for x in v.values()):
                picked[k] = v
            elif isinstance(v, list):
                picked[k + " (count)"] = len(v)
        out[rel(path)] = picked
    return out


def script_order(bundle_dir, scripts):
    """Order given in DATASET.md as a line `STEP_ORDER: fetch, build`, else alphabetical."""
    doc = os.path.join(bundle_dir, "DATASET.md")
    if os.path.exists(doc):
        with open(doc, encoding="utf-8") as f:
            m = re.search(r"STEP_ORDER:\s*([\w ,-]+)", f.read())
        if m:
            wanted = [s.strip() for s in m.group(1).split(",")]
            by_name = {os.path.basename(p)[:-3]: p for p in scripts}
            return [by_name[w] for w in wanted if w in by_name] + [p for p in scripts if os.path.basename(p)[:-3] not in wanted]
    return sorted(scripts)


def dataset_doc(bundle_dir):
    """DATASET.md as text, its title (first '# ' line) and its monument as fields."""
    path = os.path.join(bundle_dir, "DATASET.md")
    if not os.path.exists(path):
        return None, None, None
    with open(path, encoding="utf-8") as f:
        text = f.read()
    title = next((l[2:].strip() for l in text.splitlines() if l.startswith("# ")), None)
    monument = None
    m = re.search(r"^## Monument\s*\n(.*?)(?=^## |\Z)", text, re.S | re.M)
    if m:
        # "- **Field:** value" lines are the fields; the paragraph(s) around them are the story
        monument, story = {}, []
        for line in m.group(1).splitlines():
            f = re.match(r"^- \*\*(.+?):\*\*\s*(.*)$", line.strip())
            if f:
                monument[f.group(1)] = f.group(2)
            elif line.strip() and not line.strip().startswith("-"):
                story.append(line.strip())
        if story:
            monument = {"Story": " ".join(story), **monument}
    return text, title, monument


def main(bundle):
    bundle_dir = os.path.join(ROOT_DIR, "bundles", bundle)
    if not os.path.isdir(bundle_dir):
        raise SystemExit(f"No bundle '{bundle}' in bundles/.")
    commit = current_commit()
    scripts = script_order(bundle_dir, glob.glob(os.path.join(bundle_dir, "scripts", "*.py")))
    text, title, monument = dataset_doc(bundle_dir)
    methods_path = os.path.join(bundle_dir, "METHODS.md")
    methods_doc = None
    if os.path.exists(methods_path):
        with open(methods_path, encoding="utf-8") as f:
            methods_doc = f.read()
    page = {
        "title": title or bundle,
        "dataset": text,
        "methods_doc": methods_doc,
        "monument": monument,
        "about": f"How the {bundle} data was made. Generated by pipeline/methods.py from the bundle's "
                 "scripts, inputs and reports; do not edit.",
        "bundle": bundle,
        "generated": date.today().isoformat(),
        "commit": commit,
        "repo": f"https://github.com/{REPO}",
        "steps": [describe_script(p, commit) for p in scripts],
        "decisions": decisions(bundle_dir),
        "numbers": numbers(bundle_dir),
    }
    out = os.path.join(ROOT_DIR, "extensions", "datasets", bundle, "data", "methods.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump(page, f, indent=2, ensure_ascii=False)
    print(f"{rel(out)}: {len(page['steps'])} steps, "
          f"{sum(len(s['functions']) for s in page['steps'])} functions, {len(page['decisions'])} decisions")
    return {
        "bundle": bundle,
        "title": page["title"],
        "monument": monument,
        "has": {
            "dataset": text is not None,
            "methods_doc": methods_doc is not None,
            "scripts": bool(page["steps"]),
            "fetch_script": any(s["script"].endswith("/fetch.py") for s in page["steps"]),
            "reports": bool(page["numbers"]),
            "decisions": len(page["decisions"]),
        },
    }


def main_all():
    """Methods for every bundle, then the docs index the app's Docs page starts from."""
    entries = [main(name) for name in sorted(os.listdir(os.path.join(ROOT_DIR, "bundles")))
               if os.path.isdir(os.path.join(ROOT_DIR, "bundles", name)) and not name.startswith((".", "_"))]
    out = os.path.join(ROOT_DIR, "public", "data", "docs", "index.json")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8", newline="\n") as f:
        json.dump({"about": "Every data bundle and what documentation it has. Generated by "
                            "pipeline/methods.py --all; do not edit.",
                   "generated": date.today().isoformat(), "bundles": entries}, f, indent=2, ensure_ascii=False)
    print(f"{rel(out)}: {len(entries)} bundles")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python pipeline/methods.py <bundle> | --all")
    main_all() if sys.argv[1] == "--all" else main(sys.argv[1])
