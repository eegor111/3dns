"""Orchestrate the Z-Anatomy extraction, FIPAT tagging, and GLB optimization pipeline.

Runs outside Blender and launches isolated headless Blender subprocesses for
each extraction phase so Blender's memory and console noise stay contained.
"""

import os
import sys

# Ensure local modules and core pipeline can be loaded regardless of invocation directory
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
BUNDLE_DIR = os.path.abspath(os.path.join(CURRENT_DIR, ".."))
ROOT_DIR = os.path.abspath(os.path.join(BUNDLE_DIR, "..", ".."))
for p in (ROOT_DIR, CURRENT_DIR):
    if p not in sys.path:
        sys.path.insert(0, p)

from dotenv import load_dotenv
from pipeline import ui
from modules.runners.scan_runner import run_initial_scan
from modules.runners.palette_runner import run_palette_harvest, validate_palette
from modules.runners.menu import prompt_system_selection, prompt_chunk_selection
from modules.runners.export_runner import run_extraction
from modules.runners.optimize_runner import run_optimization
from modules.runners.post_processor import run_post_processing
from chunk_rules import run_chunk_rules
from map_nodes import main as run_map_nodes

# Load environment variables from bundle .env or repo root .env
for env_candidate in (
    os.path.join(BUNDLE_DIR, ".env"),
    os.path.join(ROOT_DIR, ".env"),
):
    if os.path.exists(env_candidate):
        load_dotenv(env_candidate)
        break
else:
    load_dotenv()

BLENDER_EXECUTABLE_PATH = os.getenv("BLENDER_EXECUTABLE_PATH")
SOURCE_BLEND_FILE = os.getenv("SOURCE_BLEND_FILE")
OUTPUT_JSON_DIR = os.getenv("OUTPUT_JSON_DIR")
OUTPUT_GLB_DIR = os.getenv("OUTPUT_GLB_DIR")
TEMP_DIR = os.getenv("TEMP_DIR", ".temp")

# Resolve absolute paths to ensure subprocesses don't get lost
OUTPUT_JSON_DIR_ABS = os.path.abspath(os.path.join(ROOT_DIR, OUTPUT_JSON_DIR)) if OUTPUT_JSON_DIR else os.path.join(ROOT_DIR, "extensions", "datasets", "zanatomy", "data", "anatomy")
TEMP_DIR_ABS = os.path.abspath(os.path.join(ROOT_DIR, TEMP_DIR))
RAW_GLB_DIR_ABS = os.path.join(TEMP_DIR_ABS, "raw")
OPTIMIZED_GLB_DIR_ABS = os.path.join(TEMP_DIR_ABS, "optimized")

OUTPUT_GLB_DIR_ABS = os.path.abspath(os.path.join(ROOT_DIR, OUTPUT_GLB_DIR)) if OUTPUT_GLB_DIR else os.path.join(TEMP_DIR_ABS, "final")

def main():
    """Run the interactive Z-Anatomy extraction, tagging, and GLB build pipeline."""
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

    # --- PHASE 1: RECONNAISSANCE & PALETTE HARVEST ---
    # 1. Extract master natural & key palette from Blender and validate bidirectional mappings
    run_palette_harvest(
        blender_path=BLENDER_EXECUTABLE_PATH,
        blend_file=SOURCE_BLEND_FILE,
        output_dir=OUTPUT_JSON_DIR_ABS,
        log_dir=TEMP_DIR_ABS
    )
    validate_palette(OUTPUT_JSON_DIR_ABS)

    # 2. Spin up headless Blender to parse the .blend file and export the hierarchy JSONs
    run_initial_scan(
        blender_path=BLENDER_EXECUTABLE_PATH,
        blend_file=SOURCE_BLEND_FILE,
        output_dir=OUTPUT_JSON_DIR_ABS,
        log_dir=TEMP_DIR_ABS
    )

    # 3. Bake chunk rules (core vs detail) into anatomy JSONs (ADR 0003, ADR 0006)
    run_chunk_rules(OUTPUT_JSON_DIR_ABS, quiet=True)

    # 4. Tag every node with its canonical FIPAT structure key (TNA:/TA2:) and side
    run_map_nodes([])

    # --- PHASE 2: INTERACTIVE SELECTION ---
    # Parse the generated JSONs to present a UI menu to the user
    selected_systems = prompt_system_selection(OUTPUT_JSON_DIR_ABS)
    
    if selected_systems:
        selected_chunks = prompt_chunk_selection()
        if not selected_chunks:
            ui.console.print()
            ui.print_info("No chunks selected. Exiting gracefully.")
            return

        chunk_label = "Core only" if selected_chunks == ["core"] else "Core + Detail"
        ui.clear_screen()
        ui.print_header("Z Anatomy 3d Model Extraction and Optimization")
        ui.print_step(f"Selected for extraction: {', '.join(selected_systems)} [{chunk_label}]")
        
        # Ensure directories exist
        os.makedirs(RAW_GLB_DIR_ABS, exist_ok=True)
        os.makedirs(OPTIMIZED_GLB_DIR_ABS, exist_ok=True)
        
        # --- PHASE 3: RAW GLB EXTRACTION ---
        run_extraction(
            blender_path=BLENDER_EXECUTABLE_PATH,
            blend_file=SOURCE_BLEND_FILE,
            json_dir=OUTPUT_JSON_DIR_ABS,
            output_dir=RAW_GLB_DIR_ABS,
            selected_systems=selected_systems,
            selected_chunks=selected_chunks
        )
        
        # --- PHASE 4: OPTIMIZATION ---
        run_optimization(
            blender_path=BLENDER_EXECUTABLE_PATH,
            input_dir=RAW_GLB_DIR_ABS,
            output_dir=OPTIMIZED_GLB_DIR_ABS,
            selected_systems=selected_systems,
            selected_chunks=selected_chunks
        )
        
        # --- PHASE 5: POST-PROCESSING & COMPRESSION ---
        # Put final GLBs directly in public/models/anatomy (OUTPUT_GLB_DIR_ABS)
        run_post_processing(
            raw_dir=RAW_GLB_DIR_ABS,
            input_dir=OPTIMIZED_GLB_DIR_ABS,
            output_dir=OUTPUT_GLB_DIR_ABS,
            selected_systems=selected_systems,
            selected_chunks=selected_chunks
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
