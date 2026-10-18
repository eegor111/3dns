import os
import sys
import subprocess
import json
from modules.runners import ui

def run_optimization(blender_path, input_dir, output_dir, selected_systems, selected_chunks=None):
    """
    Spins up a headless Blender instance to optimize the extracted Raw GLB files.
    """
    if selected_chunks is None:
        selected_chunks = ["core", "detail"]

    optimizer_script = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "blender", "optimizer.py"))
    
    env = os.environ.copy()
    env["PIPELINE_STAGING_GLB_DIR"] = input_dir
    env["PIPELINE_OPTIMIZED_GLB_DIR"] = output_dir
    env["PIPELINE_SELECTED_SYSTEMS"] = json.dumps(selected_systems)
    env["PIPELINE_SELECTED_CHUNKS"] = json.dumps(selected_chunks)
    
    os.makedirs(output_dir, exist_ok=True)
    
    from rich.live import Live
    from rich.console import Group
    from rich.text import Text
    
    total_chunk_tasks = len(selected_systems) * len(selected_chunks)
    progress = ui.get_progress()
    task = progress.add_task("Optimizing geometries...", total=total_chunk_tasks)
    
    node_log = Text("", style="text")
    divider = Text("-" * 60, style="grid")
    
    # Only show divider/node_log if we have node logs
    layout_group = Group(progress, divider, node_log)
    
    with Live(layout_group, console=ui.console, refresh_per_second=10) as live:
        # We don't need a heavy .blend file here, just an empty scene
        command = [
            blender_path,
            "-b", 
            "--python",
            optimizer_script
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
            
            with open(os.path.join(output_dir, "blender_optimize_debug.log"), "w") as logf:
                sys_task = None
                current_sys = "Unknown"
                completed_systems = 0
                
                for line in process.stdout:
                    line = line.strip()
                    logf.write(line + "\n")
                    if "PIPELINE_LOG:" in line:
                        msg = line.split("PIPELINE_LOG:", 1)[1].strip()
                        
                        if msg.startswith("SYSTEM_DONE:"):
                            raw_sys_data = msg.split("SYSTEM_DONE:", 1)[1].strip()
                            sys_parts = raw_sys_data.split("|")
                            sys_name = sys_parts[0]
                            failed_count = int(sys_parts[1]) if len(sys_parts) > 1 else 0
                            
                            completed_systems += 1
                            progress.update(task, completed=completed_systems)
                            
                            if sys_task is not None:
                                progress.remove_task(sys_task)
                                sys_task = None
                                
                            ui.print_step(f"Optimized: {sys_name}")
                            if failed_count > 0:
                                ui.print_warning(f"  └─ {failed_count} meshes resisted decimation (kept at 100% quality)")
                            node_log.plain = ""
                            
                        elif msg.startswith("SYSTEM_START:"):
                            parts = msg.split("SYSTEM_START:", 1)[1].strip().split("|")
                            if len(parts) == 2:
                                current_sys = parts[0]
                                count = int(parts[1])
                                
                                if count > 0:
                                    sys_task = progress.add_task(f"Optimizing {current_sys} (0/{count})", total=count)
                                    node_log.plain = "Initializing..."
                                
                        elif msg.startswith("Optimized ") or msg.startswith("Fallback ") or msg.startswith("Fast-Tracked "):
                            if sys_task is not None:
                                progress.advance(sys_task)
                                sys_obj = next((t for t in progress.tasks if t.id == sys_task), None)
                                if sys_obj:
                                    progress.update(sys_task, description=f"Optimizing {current_sys} ({int(sys_obj.completed)}/{int(sys_obj.total)})")
                                    fraction = sys_obj.completed / sys_obj.total
                                    progress.update(task, completed=completed_systems + fraction)
                                    
                            node_log.plain = msg
                                
                        else:
                            node_log.plain = msg
            
            process.wait()
            
            if process.returncode != 0:
                live.stop()
                ui.print_fatal(f"Blender optimization failed with code {process.returncode}!")
                sys.exit(1)
            else:
                progress.update(task, description="Optimization complete!", completed=total_chunk_tasks)
                node_log.plain = ""
                
        except Exception as e:
            live.stop()
            ui.print_fatal(f"Error calling Blender subprocess:", str(e))
            sys.exit(1)
            
    ui.print_divider()
