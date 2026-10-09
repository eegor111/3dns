import os
import sys
import subprocess
import json
from dotenv import load_dotenv
from rich.console import Console
from rich.progress import Progress, SpinnerColumn, TextColumn
from rich.table import Table

load_dotenv()

BLENDER_EXECUTABLE_PATH = os.getenv("BLENDER_EXECUTABLE_PATH")
SOURCE_BLEND_FILE = os.getenv("SOURCE_BLEND_FILE")
OUTPUT_JSON_DIR = os.getenv("OUTPUT_JSON_DIR")

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUTPUT_JSON_DIR_ABS = os.path.abspath(os.path.join(ROOT_DIR, OUTPUT_JSON_DIR))

def count_nodes(node):
    objects = 0
    vertices = 0
    
    if node.get("type") == "mesh":
        objects += 1
        vertices += node.get("vert_count", 0)
        
    for child in node.get("children", []):
        c_obj, c_vert = count_nodes(child)
        objects += c_obj
        vertices += c_vert
        
    return objects, vertices

def main():
    console = Console()
    console.print("[bold blue]Starting 3DNS Data Pipeline (Diagnostic Mode)...[/bold blue]")

    if not BLENDER_EXECUTABLE_PATH or not os.path.exists(BLENDER_EXECUTABLE_PATH):
        console.print(f"[bold red]Error:[/bold red] Blender executable not found at '{BLENDER_EXECUTABLE_PATH}'. Please update .env")
        sys.exit(1)
        
    if not SOURCE_BLEND_FILE or not os.path.exists(SOURCE_BLEND_FILE):
        console.print(f"[bold red]Error:[/bold red] Source blend file not found at '{SOURCE_BLEND_FILE}'. Please update .env")
        sys.exit(1)

    extractor_script = os.path.abspath(os.path.join(os.path.dirname(__file__), "modules", "extractor.py"))

    env = os.environ.copy()
    env["PIPELINE_OUTPUT_JSON_DIR"] = OUTPUT_JSON_DIR_ABS
    
    with Progress(
        TextColumn("[progress.description]{task.description}"),
        console=console
    ) as progress:
        task = progress.add_task("[green]Booting Headless Blender...[/green]", total=None)
        
        command = [
            BLENDER_EXECUTABLE_PATH,
            "-b", 
            SOURCE_BLEND_FILE,
            "--python",
            extractor_script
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
            
            for line in process.stdout:
                line = line.strip()
                if "PIPELINE_LOG" in line:
                    msg = line.split("PIPELINE_LOG:", 1)[1].strip()
                    progress.update(task, description=f"[green]{msg}[/green]")
            
            process.wait()
            
            if process.returncode != 0:
                progress.stop()
                console.print(f"[bold red]Blender process failed with code {process.returncode}![/bold red]")
                sys.exit(1)
            else:
                progress.update(task, description="[bold green]Scan complete![/bold green]", completed=100)
                
        except Exception as e:
            progress.stop()
            console.print(f"[bold red]Error calling Blender subprocess: {str(e)}[/bold red]")
            sys.exit(1)

    # Generate Status Report
    console.print("\n[bold cyan]Diagnostic Status Report:[/bold cyan]")
    
    table = Table(show_header=True, header_style="bold magenta")
    table.add_column("System Name", style="dim", width=30)
    table.add_column("Total Objects", justify="right")
    table.add_column("Raw Vertices", justify="right")
    
    if os.path.exists(OUTPUT_JSON_DIR_ABS):
        for file in os.listdir(OUTPUT_JSON_DIR_ABS):
            if file.endswith(".json"):
                with open(os.path.join(OUTPUT_JSON_DIR_ABS, file), 'r') as f:
                    data = json.load(f)
                    sys_name = data.get("name", "Unknown")
                    objs, verts = count_nodes(data)
                    table.add_row(sys_name, f"{objs:,}", f"{verts:,}")
                    
    console.print(table)

if __name__ == "__main__":
    main()
