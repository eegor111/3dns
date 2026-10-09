import os
import sys
import subprocess
from dotenv import load_dotenv
from rich.console import Console
from rich.progress import Progress, SpinnerColumn, TextColumn

load_dotenv()

BLENDER_EXECUTABLE_PATH = os.getenv("BLENDER_EXECUTABLE_PATH")
SOURCE_BLEND_FILE = os.getenv("SOURCE_BLEND_FILE")
OUTPUT_JSON_DIR = os.getenv("OUTPUT_JSON_DIR")
OUTPUT_GLB_DIR = os.getenv("OUTPUT_GLB_DIR")

# Get absolute paths because we are calling subprocess
ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUTPUT_JSON_DIR_ABS = os.path.abspath(os.path.join(ROOT_DIR, OUTPUT_JSON_DIR))
OUTPUT_GLB_DIR_ABS = os.path.abspath(os.path.join(ROOT_DIR, OUTPUT_GLB_DIR))

def main():
    console = Console()
    console.print("[bold blue]Starting 3DNS Data Pipeline Orchestrator...[/bold blue]")

    if not BLENDER_EXECUTABLE_PATH or not os.path.exists(BLENDER_EXECUTABLE_PATH):
        console.print(f"[bold red]Error:[/bold red] Blender executable not found at '{BLENDER_EXECUTABLE_PATH}'. Please update .env")
        sys.exit(1)
        
    if not SOURCE_BLEND_FILE or not os.path.exists(SOURCE_BLEND_FILE):
        console.print(f"[bold red]Error:[/bold red] Source blend file not found at '{SOURCE_BLEND_FILE}'. Please update .env")
        sys.exit(1)

    extractor_script = os.path.abspath(os.path.join(os.path.dirname(__file__), "modules", "extractor.py"))

    # Pass configuration to Blender process via environment variables
    env = os.environ.copy()
    env["PIPELINE_SOURCE_BLEND_FILE"] = SOURCE_BLEND_FILE
    env["PIPELINE_OUTPUT_JSON_DIR"] = OUTPUT_JSON_DIR_ABS
    env["PIPELINE_OUTPUT_GLB_DIR"] = OUTPUT_GLB_DIR_ABS

    console.print(f"Target Source: [cyan]{SOURCE_BLEND_FILE}[/cyan]")
    console.print(f"JSON Output:   [cyan]{OUTPUT_JSON_DIR_ABS}[/cyan]")
    console.print(f"GLB Output:    [cyan]{OUTPUT_GLB_DIR_ABS}[/cyan]")
    
    with Progress(
        SpinnerColumn(),
        TextColumn("[progress.description]{task.description}"),
        console=console
    ) as progress:
        task = progress.add_task("[green]Extracting and Processing Z-Anatomy Hierarchy...[/green]", total=None)
        
        command = [
            BLENDER_EXECUTABLE_PATH,
            "-b",  # Headless mode
            SOURCE_BLEND_FILE,
            "--python",
            extractor_script
        ]
        
        try:
            # We capture stdout/stderr to silence Blender spam
            result = subprocess.run(command, env=env, capture_output=True, text=True)
            
            if result.returncode != 0:
                progress.stop()
                console.print("[bold red]Blender process failed![/bold red]")
                console.print(result.stdout)
                console.print(result.stderr)
                sys.exit(1)
            else:
                progress.update(task, completed=100)
                console.print("[bold green]Extraction complete![/bold green]")
                for line in result.stdout.split('\n'):
                    if "PIPELINE_LOG" in line:
                        console.print(f"  {line.replace('PIPELINE_LOG:', '').strip()}")
        except Exception as e:
            progress.stop()
            console.print(f"[bold red]Error calling Blender subprocess: {str(e)}[/bold red]")
            sys.exit(1)

if __name__ == "__main__":
    main()
