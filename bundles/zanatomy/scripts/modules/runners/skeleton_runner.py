import os
import sys
import subprocess
from modules.runners import ui

def run_mesh_skeletonization(blender_path, blend_file, output_skeleton_file, log_dir):
    """
    Spins up headless Blender to slice nerve meshes in Startup.blend and extract 100% true medial-axis lumen centroids.
    """
    script_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "blender", "skeletonize_mesh.py"))
    
    os.makedirs(os.path.dirname(output_skeleton_file), exist_ok=True)
    os.makedirs(log_dir, exist_ok=True)

    env = os.environ.copy()
    env["PIPELINE_OUTPUT_SKELETON_FILE"] = output_skeleton_file

    with ui.get_progress() as progress:
        task = progress.add_task("Extracting true 3D mesh lumen skeletons with Blender...", total=None)

        command = [
            blender_path,
            "-b",
            blend_file,
            "--python",
            script_path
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

            log_file = os.path.join(log_dir, "blender_skeleton_debug.log")
            with open(log_file, "w", encoding="utf-8") as logf:
                for line in process.stdout:
                    line = line.strip()
                    logf.write(line + "\n")
                    if "PIPELINE_LOG:" in line:
                        msg = line.split("PIPELINE_LOG:", 1)[1].strip()
                        progress.update(task, description=msg)

            process.wait()

            if process.returncode != 0:
                progress.stop()
                ui.print_fatal(f"Blender skeletonizer process failed with code {process.returncode}!")
                sys.exit(1)

        except Exception as e:
            progress.stop()
            ui.print_fatal("Failed to launch Blender skeletonizer:", str(e))
            sys.exit(1)

    ui.print_step(f"Skeleton extraction complete! Saved cache to [info]{output_skeleton_file}[/info]")
