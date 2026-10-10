import os
import sys
from dotenv import load_dotenv
from modules import ui
from modules.scan_runner import run_initial_scan
from modules.menu import prompt_system_selection

# Load environment variables from .env
load_dotenv()

BLENDER_EXECUTABLE_PATH = os.getenv("BLENDER_EXECUTABLE_PATH")
SOURCE_BLEND_FILE = os.getenv("SOURCE_BLEND_FILE")
OUTPUT_JSON_DIR = os.getenv("OUTPUT_JSON_DIR")

# Resolve absolute paths to ensure subprocesses don't get lost
ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUTPUT_JSON_DIR_ABS = os.path.abspath(os.path.join(ROOT_DIR, OUTPUT_JSON_DIR))

def main():
    # The Orchestrator CLI: This script manages the pipeline from standard Python,
    # keeping the messy Blender environment completely isolated.
    
    ui.print_header("Z Anatomy 3d Model Extraction and Optimization")

    # Verify prerequisites before starting heavy operations
    if not BLENDER_EXECUTABLE_PATH or not os.path.exists(BLENDER_EXECUTABLE_PATH):
        ui.print_fatal("Blender executable not found at:", f"'{BLENDER_EXECUTABLE_PATH}'. Please update .env")
        sys.exit(1)
        
    if not SOURCE_BLEND_FILE or not os.path.exists(SOURCE_BLEND_FILE):
        ui.print_fatal("Source blend file not found at:", f"'{SOURCE_BLEND_FILE}'. Please update .env")
        sys.exit(1)

    # --- PHASE 1: RECONNAISSANCE ---
    # Spin up headless Blender to parse the .blend file and export the hierarchy JSONs
    run_initial_scan(
        blender_path=BLENDER_EXECUTABLE_PATH,
        blend_file=SOURCE_BLEND_FILE,
        output_dir=OUTPUT_JSON_DIR_ABS
    )
    
    # --- PHASE 2: INTERACTIVE SELECTION ---
    # Parse the generated JSONs to present a UI menu to the user
    selected_systems = prompt_system_selection(OUTPUT_JSON_DIR_ABS)
    
    if selected_systems:
        ui.console.print()  # Spacer
        ui.print_step(f"Selected for extraction: {', '.join(selected_systems)}")
        ui.print_info("Extraction code not connected yet. Exiting cleanly.")
    else:
        # Reached if the user quits ('q') or selects nothing
        ui.console.print()  # Spacer
        ui.print_info("No systems selected. Exiting gracefully.")

if __name__ == "__main__":
    # Wrap the entire execution in a try-except block.
    # This ensures that if the user presses Ctrl+C at any point, 
    # it exits cleanly instead of dumping a massive Python error trace.
    try:
        main()
    except KeyboardInterrupt:
        ui.print_warning("Pipeline aborted by user. Exiting gracefully.")
        sys.exit(0)
