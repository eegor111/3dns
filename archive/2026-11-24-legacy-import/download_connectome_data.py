import os
import sys
import json
import urllib.request
import urllib.error
from datetime import datetime, timezone
from email.utils import formatdate, parsedate_to_datetime

# Ensure local modules can be loaded regardless of invocation directory
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)

from modules.runners import ui
from rich.table import Table
from rich.prompt import Prompt

# Remote repository endpoints
REPO_API_TREE_URL = "https://api.github.com/repos/MICA-MNI/ENIGMA/git/trees/master?recursive=1"
RAW_BASE_URL = "https://raw.githubusercontent.com/MICA-MNI/ENIGMA/master/"

# Output locations
OUTPUT_ROOT_DIR = os.path.join(CURRENT_DIR, "sources", "enigma")
MANIFEST_FILE = os.path.join(OUTPUT_ROOT_DIR, ".cache_manifest.json")

# Fallback catalog in case GitHub API rate limits or network issues occur
FALLBACK_RECOMMENDED_FILES = [
    {
        "path": "enigmatoolbox/datasets/matrices/hcp_connectivity/strucLabels_sctx.csv",
        "description": "14 Subcortical Nuclei Labels (SC)",
        "category": "core",
        "recommended": True
    },
    {
        "path": "enigmatoolbox/datasets/matrices/hcp_connectivity/strucMatrix_sctx.csv",
        "description": "Subcortico-Cortical Structural Matrix (14x68)",
        "category": "core",
        "recommended": True
    },
    {
        "path": "enigmatoolbox/datasets/matrices/hcp_connectivity/strucMatrix_with_sctx.csv",
        "description": "Integrated Structural Connectivity Matrix (82x82)",
        "category": "core",
        "recommended": True
    },
    {
        "path": "enigmatoolbox/datasets/matrices/hcp_connectivity/funcLabels_sctx.csv",
        "description": "14 Subcortical Functional Labels (FC)",
        "category": "core",
        "recommended": True
    },
    {
        "path": "enigmatoolbox/datasets/matrices/hcp_connectivity/funcMatrix_sctx.csv",
        "description": "Subcortico-Cortical Functional Matrix (14x68)",
        "category": "core",
        "recommended": True
    },
    {
        "path": "enigmatoolbox/datasets/matrices/hcp_connectivity/funcMatrix_with_sctx.csv",
        "description": "Integrated Functional Connectivity Matrix (82x82)",
        "category": "core",
        "recommended": True
    },
    {
        "path": "enigmatoolbox/datasets/matrices/hcp_connectivity/strucLabels_ctx.csv",
        "description": "68 Cortical Desikan-Killiany Labels (SC)",
        "category": "core",
        "recommended": True
    },
    {
        "path": "enigmatoolbox/datasets/matrices/hcp_connectivity/strucMatrix_ctx.csv",
        "description": "Cortico-Cortical Structural Matrix (68x68)",
        "category": "core",
        "recommended": True
    },
    {
        "path": "enigmatoolbox/datasets/matrices/hcp_connectivity/funcLabels_ctx.csv",
        "description": "68 Cortical Functional Labels (FC)",
        "category": "core",
        "recommended": True
    },
    {
        "path": "enigmatoolbox/datasets/matrices/hcp_connectivity/funcMatrix_ctx.csv",
        "description": "Cortico-Cortical Functional Matrix (68x68)",
        "category": "core",
        "recommended": True
    }
]

def load_manifest():
    if os.path.exists(MANIFEST_FILE):
        try:
            with open(MANIFEST_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}
    return {}

def save_manifest(manifest):
    try:
        with open(MANIFEST_FILE, "w", encoding="utf-8") as f:
            json.dump(manifest, f, indent=2)
    except Exception as e:
        ui.print_warning(f"Could not save cache manifest: {e}")

def format_size(bytes_num):
    if bytes_num < 1024:
        return f"{bytes_num} B"
    elif bytes_num < 1024 * 1024:
        return f"{bytes_num / 1024:.1f} KB"
    return f"{bytes_num / (1024 * 1024):.1f} MB"

def scan_remote_repository():
    """
    Scans the ENIGMA repository tree via GitHub API and groups datasets into categories.
    """
    req = urllib.request.Request(
        REPO_API_TREE_URL,
        headers={"User-Agent": "3DNS-Connectome-Updater/1.0", "Accept": "application/vnd.github.v3+json"}
    )
    
    try:
        with urllib.request.urlopen(req, timeout=12) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            tree = data.get("tree", [])
            
            # Filter files under enigmatoolbox/datasets/
            dataset_blobs = [
                item for item in tree 
                if item.get("type") == "blob" and item.get("path", "").startswith("enigmatoolbox/datasets/")
            ]
            return dataset_blobs, False
    except Exception as e:
        return None, str(e)

def categorize_datasets(blobs):
    """
    Categorizes the repository files into coherent groups with recommendations.
    """
    categories = {
        "1": {
            "name": "Core Connectome (HCP)",
            "description": "Subcortical nuclei (14) + Desikan-Killiany cortical (68) structural & functional matrices",
            "recommended": True,
            "badge": "★ RECOMMENDED",
            "subfolder": "hcp_core",
            "items": []
        },
        "2": {
            "name": "High-Res Connectomes",
            "description": "Glasser 360 & Schaefer 100-400 structural/functional connectivity matrices",
            "recommended": False,
            "badge": "",
            "subfolder": "hcp_highres",
            "items": []
        },
        "3": {
            "name": "Parcellations & Cytoarchitecture",
            "description": "Von Economo-Koskinas cytoarchitectural classes and standard cortical atlases",
            "recommended": False,
            "badge": "",
            "subfolder": "parcellations",
            "items": []
        },
        "4": {
            "name": "Clinical Pathology Maps",
            "description": "Meta-analytic atrophy maps for Parkinson's, Schizophrenia, Epilepsy, Depression, ASD, etc.",
            "recommended": False,
            "badge": "",
            "subfolder": "clinical_disorders",
            "items": []
        },
        "5": {
            "name": "3D Surface Templates",
            "description": "Conte69 and FreeSurfer fsa5/fsa6 surface geometry files (.gii)",
            "recommended": False,
            "badge": "",
            "subfolder": "surfaces",
            "items": []
        }
    }

    core_filenames = {
        "strucLabels_sctx.csv", "strucMatrix_sctx.csv", "strucMatrix_with_sctx.csv",
        "funcLabels_sctx.csv", "funcMatrix_sctx.csv", "funcMatrix_with_sctx.csv",
        "strucLabels_ctx.csv", "strucMatrix_ctx.csv",
        "funcLabels_ctx.csv", "funcMatrix_ctx.csv"
    }

    if not blobs:
        # Fallback population
        for item in FALLBACK_RECOMMENDED_FILES:
            categories["1"]["items"].append({
                "path": item["path"],
                "filename": os.path.basename(item["path"]),
                "size": 25000,
                "description": item["description"]
            })
        return categories

    for blob in blobs:
        path = blob["path"]
        filename = os.path.basename(path)
        size = blob.get("size", 0)
        
        item_data = {
            "path": path,
            "filename": filename,
            "size": size,
            "description": filename
        }

        if "matrices/hcp_connectivity" in path:
            if filename in core_filenames:
                categories["1"]["items"].append(item_data)
            else:
                categories["2"]["items"].append(item_data)
        elif "parcellations" in path:
            categories["3"]["items"].append(item_data)
        elif "summary_statistics" in path:
            categories["4"]["items"].append(item_data)
        elif "surfaces" in path:
            categories["5"]["items"].append(item_data)

    return categories

def sync_single_file(item, subfolder, manifest):
    """
    Downloads or updates a single file checking HTTP 304 Not Modified.
    """
    dest_dir = os.path.join(OUTPUT_ROOT_DIR, subfolder)
    os.makedirs(dest_dir, exist_ok=True)
    
    filename = item["filename"]
    dest_path = os.path.join(dest_dir, filename)
    url = RAW_BASE_URL + item["path"]
    
    file_key = f"{subfolder}/{filename}"
    file_record = manifest.get(file_key, {})
    etag = file_record.get("etag")
    last_mod = file_record.get("last_modified")
    
    headers = {"User-Agent": "3DNS-Connectome-Updater/1.0"}
    file_exists = os.path.exists(dest_path)
    
    if file_exists:
        if etag:
            headers["If-None-Match"] = etag
        if last_mod:
            headers["If-Modified-Since"] = last_mod
        else:
            mtime = os.path.getmtime(dest_path)
            headers["If-Modified-Since"] = formatdate(mtime, usegmt=True)
            
    req = urllib.request.Request(url, headers=headers)
    
    try:
        with urllib.request.urlopen(req, timeout=15) as response:
            content = response.read()
            with open(dest_path, "wb") as f:
                f.write(content)
                
            server_last_mod = response.headers.get("Last-Modified")
            server_etag = response.headers.get("ETag")
            
            if server_last_mod:
                try:
                    dt = parsedate_to_datetime(server_last_mod)
                    mtime_ts = dt.timestamp()
                    os.utime(dest_path, (mtime_ts, mtime_ts))
                except Exception:
                    pass

            manifest[file_key] = {
                "etag": server_etag,
                "last_modified": server_last_mod,
                "size": len(content),
                "checked_at": datetime.now(timezone.utc).isoformat()
            }
            status = "Updated" if file_exists else "Downloaded"
            return status, len(content)
            
    except urllib.error.HTTPError as e:
        if e.code == 304:
            manifest.setdefault(file_key, {})["checked_at"] = datetime.now(timezone.utc).isoformat()
            file_size = os.path.getsize(dest_path) if file_exists else 0
            return "Up to date", file_size
        return f"Error ({e.code})", 0
    except Exception as e:
        return f"Failed: {str(e)[:25]}", 0

def main():
    ui.clear_screen()
    ui.print_header("3DNS Connectome Data Synchronizer")
    ui.print_info("Scanning MICA-MNI/ENIGMA repository datasets...")

    blobs, err = scan_remote_repository()
    if err:
        ui.print_warning(f"Could not fetch live GitHub tree ({err}). Using built-in catalog.")
    else:
        ui.print_info(f"Discovered {len(blobs)} dataset files in remote repository.")

    categories = categorize_datasets(blobs)

    # 1. Display styled selection menu
    ui.console.print()
    table = Table(show_header=True, header_style="info", border_style="grid")
    table.add_column("ID", justify="right", style="info", width=4)
    table.add_column("Category", style="primary", width=30)
    table.add_column("Files", justify="right", style="text", width=8)
    table.add_column("Est. Size", justify="right", style="text", width=12)
    table.add_column("Description", style="spacer")
    table.add_column("Recommendation", justify="center", width=18)

    for cat_id, cat_info in categories.items():
        total_size = sum(item.get("size", 0) for item in cat_info["items"])
        badge_str = f"[bold bright_yellow]{cat_info['badge']}[/]" if cat_info["recommended"] else ""
        table.add_row(
            cat_id,
            cat_info["name"],
            str(len(cat_info["items"])),
            format_size(total_size) if total_size > 0 else "-",
            cat_info["description"],
            badge_str
        )

    table.add_section()
    table.add_row("0", "All Datasets (Full Sync)", "150+", "~40 MB", "Synchronize entire ENIGMA Toolbox dataset repository", "")

    ui.console.print(table)
    ui.console.print()

    # 2. User selection prompt
    ui.print_info("Select categories to synchronize (e.g., [bold bright_yellow]1[/] for Recommended, [bold bright_yellow]1,3[/], [bold bright_yellow]0[/] for all, [bold bright_yellow]q[/] to quit).")
    choice = Prompt.ask("\n[info]Enter selection[/info]", console=ui.console, default="1")
    
    choice_clean = choice.strip().lower()
    if choice_clean in ["q", "quit", "exit"]:
        ui.console.print()
        ui.print_info("Sync aborted by user.")
        sys.exit(0)

    # Resolve items to download
    selected_items = []
    
    if choice_clean in ["0", "all"]:
        for cat_info in categories.values():
            for it in cat_info["items"]:
                selected_items.append((it, cat_info["subfolder"], cat_info["name"]))
    else:
        selected_ids = [s.strip() for s in choice.split(",") if s.strip()]
        for s_id in selected_ids:
            if s_id in categories:
                cat_info = categories[s_id]
                for it in cat_info["items"]:
                    selected_items.append((it, cat_info["subfolder"], cat_info["name"]))

    if not selected_items:
        ui.print_warning("No valid categories selected. Exiting.")
        sys.exit(0)

    ui.console.print()
    ui.print_step(f"Synchronizing {len(selected_items)} dataset files into: {OUTPUT_ROOT_DIR}")
    ui.console.print()

    manifest = load_manifest()
    results = []

    # 3. Synchronize with Progress bar
    with ui.get_progress() as progress:
        task = progress.add_task("Checking versions and downloading...", total=len(selected_items))
        
        for item, subfolder, cat_name in selected_items:
            status, size = sync_single_file(item, subfolder, manifest)
            results.append({
                "filename": item["filename"],
                "category": cat_name,
                "status": status,
                "size": size
            })
            progress.advance(task)

    save_manifest(manifest)

    # 4. Stylized Result Summary Grid
    ui.console.print()
    res_table = Table(show_header=True, header_style="info", border_style="grid")
    res_table.add_column("File Name", style="text", justify="left")
    res_table.add_column("Category", style="spacer", justify="left")
    res_table.add_column("Status", justify="center")
    res_table.add_column("Size", justify="right", style="text")

    downloaded = 0
    uptodate = 0
    errors = 0

    for r in results:
        st = r["status"]
        if st == "Up to date":
            colored_st = "[#00FFFF]✓ UP TO DATE[/]"
            uptodate += 1
        elif st in ["Downloaded", "Updated"]:
            colored_st = f"[bold bright_yellow]↓ {st.upper()}[/]"
            downloaded += 1
        else:
            colored_st = f"[bold bright_red]✖ {st}[/]"
            errors += 1

        size_str = format_size(r["size"]) if r["size"] > 0 else "-"
        res_table.add_row(r["filename"], r["category"], colored_st, size_str)

    ui.console.print(res_table)
    ui.console.print()

    if errors > 0:
        ui.print_warning(f"Completed with {errors} issue(s). {uptodate} up to date, {downloaded} downloaded/updated.")
    else:
        ui.print_step(f"Sync complete! {uptodate} up to date, {downloaded} downloaded/updated.")

if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        ui.console.print()
        ui.print_info("Sync interrupted by user.")
        sys.exit(0)
    except Exception as e:
        ui.print_fatal("Unexpected error occurred during download:", str(e))
        sys.exit(1)
