import os
import json
from rich.table import Table
from rich.prompt import Prompt
from modules.runners import ui

def count_nodes(node):
    """
    Recursively walks a JSON hierarchy tree to count the total number of objects 
    and the total number of raw vertices.
    """
    objects = 0
    vertices = 0
    
    # If the node is a 3D mesh (not a structural .g/.j folder), count its data
    if node.get("type") == "mesh":
        objects += 1
        vertices += node.get("vert_count", 0)
        
    for child in node.get("children", []):
        c_obj, c_vert = count_nodes(child)
        objects += c_obj
        vertices += c_vert
        
    return objects, vertices

def prompt_system_selection(output_dir):
    """
    Parses the JSON outputs from the scan phase, builds an interactive CLI table,
    and prompts the user to select which anatomical systems to extract.
    """
    systems_data = []
    
    # 1. Read and analyze the generated JSON files
    if os.path.exists(output_dir):
        for file in os.listdir(output_dir):
            if file.endswith(".json") and not file.startswith("palette."):
                filepath = os.path.join(output_dir, file)
                try:
                    with open(filepath, 'r', encoding="utf-8") as f:
                        data = json.load(f)
                        if not isinstance(data, dict):
                            continue
                        sys_name = data.get("name")
                        if not sys_name:
                            continue
                        objs, verts = count_nodes(data)
                        systems_data.append({
                            "name": sys_name,
                            "objects": objs,
                            "vertices": verts
                        })
                except Exception:
                    pass
                    
    # Sort alphabetically by system name for consistent UI
    systems_data.sort(key=lambda x: x["name"])
    
    if not systems_data:
        ui.print_warning("No systems found. Ensure the scan completed successfully.")
        return []

    ui.console.print()
    ui.print_step("Available Systems for Extraction:")
    
    # 2. Build the Rich Table UI
    table = Table(show_header=True, header_style="info", border_style="grid")
    table.add_column("ID", justify="right", style="info", width=4)
    table.add_column("System Name", style="text", width=30)
    table.add_column("Total Objects", justify="right", style="text")
    table.add_column("Raw Vertices", justify="right", style="text")
    
    total_objects = 0
    total_vertices = 0
    
    # Add explicit option for selecting 'All'
    table.add_row("0", "All Systems", "", "")
    table.add_section()
    
    # Populate the table with numbered systems
    for i, sys_data in enumerate(systems_data, start=1):
        table.add_row(
            str(i), 
            sys_data["name"], 
            f"{sys_data['objects']:,}", 
            f"{sys_data['vertices']:,}"
        )
        total_objects += sys_data['objects']
        total_vertices += sys_data['vertices']
        
    # Draw a horizontal line and add the totals row
    table.add_section()
    table.add_row(
        "", 
        "Total", 
        f"{total_objects:,}", 
        f"{total_vertices:,}",
        style="info"
    )
    
    ui.console.print(table)
    
    # 3. Interactive Input Loop
    while True:
        choice = Prompt.ask("\n[info]Select systems by ID[/info] (e.g., 0 for all, 1,3,4, or 'q' to quit)", console=ui.console)
        
        # Handle graceful quit
        choice_clean = choice.strip().lower()
        if choice_clean in ['q', 'quit', 'exit']:
            return []
            
        selected = []
        # Parse comma-separated inputs
        parts = [p.strip() for p in choice.split(",") if p.strip()]
        
        if not parts:
            continue
            
        # Handle 'All' selection shortcut
        if "0" in parts:
            return [s["name"] for s in systems_data]
            
        # Validate individual inputs
        invalid = False
        for p in parts:
            if not p.isdigit():
                ui.print_warning(f"Invalid input: '{p}' is not a number.")
                invalid = True
                break
            idx = int(p)
            if idx < 1 or idx > len(systems_data):
                ui.print_warning(f"Invalid input: '{idx}' is out of range.")
                invalid = True
                break
            selected.append(systems_data[idx-1]["name"])
            
        # Return only if all inputs were valid
        if not invalid and selected:
            return selected


def prompt_chunk_selection():
    """
    Prompts the user to choose whether to process only the 'core' chunk
    (for fast black/whitelist iteration) or both 'core' and 'detail' chunks.
    """
    ui.console.print()
    while True:
        choice = Prompt.ask(
            "[info]Do you want core only, or both chunks?[/info] ([info]1[/info]=Core only, [info]2[/info]=Both chunks, or 'q' to quit)",
            default="2",
            console=ui.console
        )
        choice_clean = choice.strip().lower()
        if choice_clean in ["q", "quit", "exit"]:
            return []
        if choice_clean in ["1", "c", "core", "core only"]:
            return ["core"]
        if choice_clean in ["2", "b", "both", "all", "both chunks"]:
            return ["core", "detail"]
        ui.print_warning("Invalid input. Enter '1' for Core only, '2' for Both chunks, or 'q' to quit.")


