import os
import sys
import subprocess
import json
from modules.runners import ui

def has_chunk_meshes(node, target_chunk):
    if node.get("type") == "mesh" and node.get("chunk", "core") == target_chunk:
        return True
    for child in node.get("children", []):
        if has_chunk_meshes(child, target_chunk):
            return True
    return False


def run_extraction(blender_path, blend_file, json_dir, output_dir, selected_systems, selected_chunks=None):
    """
    Spins up a headless Blender instance to export the selected systems as Raw GLB files.
    """
    if selected_chunks is None:
        selected_chunks = ["core", "detail"]

    exporter_script = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "blender", "glb_exporter.py"))
    
    os.makedirs(output_dir, exist_ok=True)
    
    from modules.utils import sanitize_filename
        
    rules_file = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "..", "inputs", "chunk_rules.json"))
    rules_mtime = os.path.getmtime(rules_file) if os.path.exists(rules_file) else 0
    blend_mtime = os.path.getmtime(blend_file) if os.path.exists(blend_file) else 0
    exporter_mtime = os.path.getmtime(exporter_script) if os.path.exists(exporter_script) else 0
    
    systems_to_extract = []
    for sys_name in selected_systems:
        safe_name = sanitize_filename(sys_name)
        json_file = os.path.join(json_dir, f"{safe_name}.json")
        json_mtime = os.path.getmtime(json_file) if os.path.exists(json_file) else 0
        
        src_mtime = max(blend_mtime, rules_mtime, json_mtime, exporter_mtime)
        
        tree_data = None
        if os.path.exists(json_file):
            try:
                with open(json_file, "r") as jf:
                    tree_data = json.load(jf)
            except Exception:
                pass

        is_fresh = True
        for chunk in selected_chunks:
            if tree_data and not has_chunk_meshes(tree_data, chunk):
                continue
            chunk_file = os.path.join(output_dir, f"Raw_{safe_name}_{chunk}.glb")
            if not os.path.exists(chunk_file) or os.path.getmtime(chunk_file) <= src_mtime:
                is_fresh = False
                break
            
        if is_fresh:
            ui.print_step(f"Cached extraction: {sys_name}")
        else:
            systems_to_extract.append(sys_name)
            
    if not systems_to_extract:
        ui.print_step("All systems are already extracted and up to date.")
        return
        
    env = os.environ.copy()
    env["PIPELINE_OUTPUT_JSON_DIR"] = json_dir
    env["PIPELINE_STAGING_GLB_DIR"] = output_dir
    env["PIPELINE_SELECTED_SYSTEMS"] = json.dumps(systems_to_extract)
    env["PIPELINE_SELECTED_CHUNKS"] = json.dumps(selected_chunks)
    
    from rich.live import Live
    from rich.console import Group
    from rich.text import Text

    progress = ui.get_progress()
    task = progress.add_task("Extracting Raw GLB files...", total=len(systems_to_extract))
    
    node_log = Text("", style="text")
    layout_group = Group(progress, node_log)
    
    with Live(layout_group, console=ui.console, refresh_per_second=10) as live:
        command = [
            blender_path,
            "-b", 
            blend_file,
            "--python",
            exporter_script
        ]
        
        try:
            process = subprocess.Popen(
                command, 
                env=env, 
                stdout=subprocess.PIPE, 
                stderr=subprocess.STDOUT, 
                text=True,
                bufsize=1
            )
            
            with open(os.path.join(output_dir, "blender_debug.log"), "w") as logf:
                sys_task = None
                
                for line in process.stdout:
                    line = line.strip()
                    logf.write(line + "\n")
                    if "PIPELINE_LOG:" in line:
                        msg = line.split("PIPELINE_LOG:", 1)[1].strip()
                        
                        if msg.startswith("SYSTEM_DONE:"):
                            sys_name = msg.split("SYSTEM_DONE:", 1)[1].strip()
                            progress.advance(task)
                            
                            if sys_task is not None:
                                progress.remove_task(sys_task)
                                sys_task = None
                                
                            ui.print_step(f"Extracted: {sys_name}")
                            node_log.plain = ""
                            
                        elif msg.startswith("Parsing graph for "):
                            sys_name = msg.split("Parsing graph for ")[1].strip()
                            sys_task = progress.add_task(f"Extracting {sys_name}", total=None)
                            node_log.plain = msg
                            
                        else:
                            node_log.plain = msg
            
            process.wait()
            
            if process.returncode != 0:
                live.stop()
                ui.print_fatal(f"Blender extraction failed with code {process.returncode}!")
                sys.exit(1)
            else:
                progress.update(task, description="Extraction complete!", completed=len(selected_systems))
                progress.update(task, description="Extraction complete!", completed=len(selected_systems))
                
        except Exception as e:
            progress.stop()
            ui.print_fatal(f"Error calling Blender subprocess:", str(e))
            sys.exit(1)
            
    ui.print_divider()

