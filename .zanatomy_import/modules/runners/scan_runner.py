import os
import sys
import subprocess
from modules.runners import ui

def run_initial_scan(blender_path, blend_file, output_dir, log_dir):
    """
    Spins up a headless Blender instance to parse the repository and export the semantic graph.
    """
    # Locate the internal Blender python script
    extractor_script = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "blender", "extractor.py"))

    if os.path.exists(output_dir):
        json_files = [os.path.join(output_dir, f) for f in os.listdir(output_dir) if f.endswith(".json") and not f.startswith("palette.")]
        if len(json_files) >= 7:
            ui.print_step("Hierarchy JSONs already exist (skipping scan).")
            ui.print_divider()
            return

    # Pass configuration to Blender via environment variables so we don't 
    # have to mess with sys.argv parsing inside the Blender environment
    env = os.environ.copy()
    env["PIPELINE_OUTPUT_JSON_DIR"] = output_dir
    
    # Set up the UI progress context
    with ui.get_progress() as progress:
        task = progress.add_task("Scanning with headless Blender...", total=None)
        
        # Build the command: Run Blender invisibly (-b) and execute our script (--python)
        command = [
            blender_path,
            "-b", 
            blend_file,
            "--python",
            extractor_script
        ]
        
        try:
            # bufsize=1 and text=True forces Python to stream stdout line-by-line in real time
            process = subprocess.Popen(
                command, 
                env=env, 
                stdout=subprocess.PIPE, 
                stderr=subprocess.STDOUT, 
                text=True,
                bufsize=1
            )
            
            # --- IPC (Inter-Process Communication) ---
            # Blender is extremely noisy. We parse stdout in real time, ignoring everything 
            # except lines explicitly prefixed with 'PIPELINE_LOG:'. This allows the Blender 
            # script to update our terminal UI progress bar seamlessly.
            os.makedirs(log_dir, exist_ok=True)
            with open(os.path.join(log_dir, "blender_scan_debug.log"), "w") as logf:
                for line in process.stdout:
                    line = line.strip()
                    logf.write(line + "\n")
                    if "PIPELINE_LOG" in line:
                        msg = line.split("PIPELINE_LOG:", 1)[1].strip()
                        progress.update(task, description=msg)
            
            process.wait()
            
            if process.returncode != 0:
                progress.stop()
                ui.print_fatal(f"Blender process failed with code {process.returncode}!")
                sys.exit(1)
            else:
                progress.update(task, description="Scan complete!", completed=100)
                
        except Exception as e:
            progress.stop()
            ui.print_fatal(f"Error calling Blender subprocess:", str(e))
            sys.exit(1)
            
    # Add a visual separator after the scanning is finished (outside the with context)
    ui.print_divider()
