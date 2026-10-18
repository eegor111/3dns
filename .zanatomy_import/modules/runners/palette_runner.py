import os
import sys
import json
import subprocess
from modules.runners import ui

def run_palette_harvest(blender_path, blend_file, output_dir, log_dir, force=False):
    """
    Spins up headless Blender to extract the master natural and key color palette from Startup.blend.
    Writes palette.source.json to output_dir.
    """
    palette_file = os.path.join(output_dir, "palette.source.json")
    if os.path.exists(palette_file) and not force:
        ui.print_step("Palette source JSON already exists (skipping harvest).")
        ui.print_divider()
        return palette_file

    harvester_script = os.path.abspath(os.path.join(
        os.path.dirname(__file__), "..", "blender", "palette_harvester.py"
    ))

    env = os.environ.copy()
    env["PIPELINE_OUTPUT_JSON_DIR"] = output_dir

    with ui.get_progress() as progress:
        task = progress.add_task("Harvesting master palette from Blender...", total=None)
        command = [
            blender_path,
            "-b",
            blend_file,
            "--python",
            harvester_script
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

            os.makedirs(log_dir, exist_ok=True)
            log_path = os.path.join(log_dir, "blender_palette_debug.log")
            with open(log_path, "w", encoding="utf-8") as logf:
                for line in process.stdout:
                    line = line.strip()
                    logf.write(line + "\n")
                    if "PIPELINE_LOG:" in line:
                        msg = line.split("PIPELINE_LOG:", 1)[1].strip()
                        progress.update(task, description=msg)

            process.wait()

            if process.returncode != 0:
                progress.stop()
                ui.print_fatal(f"Palette harvest failed with code {process.returncode}! See {log_path}")
                sys.exit(1)
            else:
                progress.update(task, description="Palette harvest complete!", completed=100)

        except Exception as e:
            progress.stop()
            ui.print_fatal("Error executing palette harvest subprocess:", str(e))
            sys.exit(1)

    ui.print_divider()
    return palette_file


def validate_palette(output_dir):
    """
    Validates that palette.source.json exists, is valid JSON,
    and has complete mappings for all materials.
    """
    palette_file = os.path.join(output_dir, "palette.source.json")
    if not os.path.exists(palette_file):
        raise FileNotFoundError(f"Missing palette file at {palette_file}")

    with open(palette_file, "r", encoding="utf-8") as f:
        data = json.load(f)

    materials = data.get("materials", {})
    name_to_tag = data.get("name_to_tag", {})
    tag_to_name = data.get("tag_to_name", {})

    total = len(materials)
    if total == 0:
        raise ValueError("Palette is empty! 0 materials harvested.")

    # Check that bidirectional mappings match
    for name, entry in materials.items():
        tag = entry["id"]
        if name_to_tag.get(name) != tag:
            raise ValueError(f"Inconsistent tag mapping for {name}: {name_to_tag.get(name)} vs {tag}")
        if tag_to_name.get(str(tag)) != name:
            raise ValueError(f"Inconsistent reverse tag mapping for tag {tag}: {tag_to_name.get(str(tag))} vs {name}")
        if entry.get("natural") is None:
            raise ValueError(f"Material {name} has null natural color!")

    ui.print_step(f"Validated palette: {total} materials with consistent bidirectional tags.")
    return True
