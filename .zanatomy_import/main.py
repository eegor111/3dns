import os
import sys
from dotenv import load_dotenv
from modules.runners import ui
from modules.runners.scan_runner import run_initial_scan
from modules.runners.menu import prompt_system_selection
from modules.runners.export_runner import run_extraction
from modules.runners.optimize_runner import run_optimization
from modules.runners.post_processor import run_post_processing



# Load environment variables from .env
load_dotenv()

BLENDER_EXECUTABLE_PATH = os.getenv("BLENDER_EXECUTABLE_PATH")
SOURCE_BLEND_FILE = os.getenv("SOURCE_BLEND_FILE")
OUTPUT_JSON_DIR = os.getenv("OUTPUT_JSON_DIR")
OUTPUT_GLB_DIR = os.getenv("OUTPUT_GLB_DIR")
TEMP_DIR = os.getenv("TEMP_DIR", ".temp")

# Resolve absolute paths to ensure subprocesses don't get lost
ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUTPUT_JSON_DIR_ABS = os.path.abspath(os.path.join(ROOT_DIR, OUTPUT_JSON_DIR))
TEMP_DIR_ABS = os.path.abspath(os.path.join(ROOT_DIR, TEMP_DIR))
RAW_GLB_DIR_ABS = os.path.join(TEMP_DIR_ABS, "raw")
OPTIMIZED_GLB_DIR_ABS = os.path.join(TEMP_DIR_ABS, "optimized")

OUTPUT_GLB_DIR_ABS = os.path.abspath(os.path.join(ROOT_DIR, OUTPUT_GLB_DIR)) if OUTPUT_GLB_DIR else os.path.join(TEMP_DIR_ABS, "final")

def main():
    # The Orchestrator CLI: This script manages the pipeline from standard Python,
    # keeping the messy Blender environment completely isolated.
    
    ui.clear_screen()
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
        output_dir=OUTPUT_JSON_DIR_ABS,
        log_dir=TEMP_DIR_ABS
    )
    
    # --- PHASE 2: INTERACTIVE SELECTION ---
    # Parse the generated JSONs to present a UI menu to the user
    selected_systems = prompt_system_selection(OUTPUT_JSON_DIR_ABS)
    
    if selected_systems:
        ui.clear_screen()
        ui.print_header("Z Anatomy 3d Model Extraction and Optimization")
        ui.print_step(f"Selected for extraction: {', '.join(selected_systems)}")
        
        # Ensure directories exist
        os.makedirs(RAW_GLB_DIR_ABS, exist_ok=True)
        os.makedirs(OPTIMIZED_GLB_DIR_ABS, exist_ok=True)
        
        # --- PHASE 3: RAW GLB EXTRACTION ---
        run_extraction(
            blender_path=BLENDER_EXECUTABLE_PATH,
            blend_file=SOURCE_BLEND_FILE,
            json_dir=OUTPUT_JSON_DIR_ABS,
            output_dir=RAW_GLB_DIR_ABS,
            selected_systems=selected_systems
        )
        
        # --- PHASE 4: OPTIMIZATION ---
        run_optimization(
            blender_path=BLENDER_EXECUTABLE_PATH,
            input_dir=RAW_GLB_DIR_ABS,
            output_dir=OPTIMIZED_GLB_DIR_ABS,
            selected_systems=selected_systems
        )
        
        # --- PHASE 5: POST-PROCESSING & COMPRESSION ---
        # Put final GLBs directly in public/models/anatomy (OUTPUT_GLB_DIR_ABS)
        run_post_processing(
            raw_dir=RAW_GLB_DIR_ABS,
            input_dir=OPTIMIZED_GLB_DIR_ABS,
            output_dir=OUTPUT_GLB_DIR_ABS,
            selected_systems=selected_systems
        )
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
