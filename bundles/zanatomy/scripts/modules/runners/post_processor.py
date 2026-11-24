import os
import sys
import subprocess
import json
from datetime import datetime, timezone
from rich.table import Table
from modules.runners import ui

def format_size(size_in_bytes):
    for unit in ['B', 'KB', 'MB', 'GB']:
        if size_in_bytes < 1024.0:
            return f"{size_in_bytes:.2f} {unit}"
        size_in_bytes /= 1024.0
    return f"{size_in_bytes:.2f} TB"

def run_post_processing(raw_dir, input_dir, output_dir, selected_systems, selected_chunks=None):
    """
    Runs gltf-transform locally via node_modules to optimize materials, apply quantization,
    and compress geometry with EXT_meshopt_compression.
    """
    if selected_chunks is None:
        selected_chunks = ["core", "detail"]

    # Path to custom node script
    process_script = os.path.abspath(os.path.join(
        os.path.dirname(__file__), "..", "..", "process_gltf.js"
    ))
    
    if not os.path.exists(process_script):
        ui.print_fatal(f"Node script not found at {process_script}.")
        sys.exit(1)
        
    os.makedirs(output_dir, exist_ok=True)
    
    total_raw_size = 0
    total_final_size = 0
    
    # Load thresholds from pipeline_config.json to display in the report
    script_dir = os.path.dirname(os.path.abspath(__file__))
    config_path = os.path.join(script_dir, "..", "..", "pipeline_config.json")
    thresholds = {}
    default_threshold = 0.02
    
    if os.path.exists(config_path):
        try:
            with open(config_path, 'r') as f:
                config = json.load(f)
                thresholds = config.get("decimation_loss_thresholds", {})
                default_threshold = thresholds.get("default", 0.02)
        except Exception:
            pass
            
    system_stats = []
    
    from modules.utils import sanitize_filename

    with ui.get_progress() as progress:
        task = progress.add_task("Post-processing and compressing...", total=len(selected_systems))
        
        failed_count = 0
        
        for sys_name in selected_systems:
            safe_name = sanitize_filename(sys_name)
            sys_threshold = thresholds.get(sys_name, default_threshold)
            pct_val = round(sys_threshold * 100, 4)
            pct_str = str(int(pct_val)) if pct_val == int(pct_val) else str(pct_val).replace(".", "-")
            threshold_tag = f"{pct_str}pct"
            
            for chunk in selected_chunks:
                raw_file = os.path.join(raw_dir, f"Raw_{safe_name}_{chunk}.glb")
                input_file = os.path.join(input_dir, f"Optimized_{safe_name}_{chunk}.glb")
                output_file = os.path.join(output_dir, f"{safe_name}_{chunk}@{threshold_tag}.glb")
                
                if not os.path.exists(input_file):
                    continue
                    
                progress.update(task, description=f"Processing {sys_name} ({chunk})...")
                
                try:
                    # Call node process_gltf.js <input> <output>
                    subprocess.run(["node", process_script, input_file, output_file], check=True, capture_output=True)
                    
                    # Calculate sizes
                    if os.path.exists(raw_file):
                        raw_size = os.path.getsize(raw_file)
                        final_size = os.path.getsize(output_file)
                        total_raw_size += raw_size
                        total_final_size += final_size
                        
                        saved = raw_size - final_size
                        saved_pct = (saved / raw_size * 100) if raw_size > 0 else 0
                        
                        sys_threshold = thresholds.get(sys_name, default_threshold)
                        
                        system_stats.append({
                            "name": f"{sys_name} ({chunk})",
                            "system": sys_name,
                            "chunk": chunk,
                            "file": os.path.basename(output_file),
                            "raw_bytes": raw_size,
                            "final_bytes": final_size,
                            "saved_bytes": saved,
                            "raw": raw_size,
                            "final": final_size,
                            "saved": saved,
                            "saved_pct": saved_pct,
                            "threshold": sys_threshold
                        })
                        
                        ui.print_step(f"Compressed {sys_name} ({chunk}): saved {format_size(saved)} ({saved_pct:.1f}%)")
                    else:
                        ui.print_step(f"Compressed: {sys_name} ({chunk})")
                        
                except subprocess.CalledProcessError as e:
                    ui.print_warning(f"Post-processing failed for {sys_name} ({chunk}): {e.stderr.decode('utf-8', errors='ignore')}")
                    failed_count += 1
                    continue
                    
            progress.advance(task)
                
        if failed_count > 0:
            progress.update(task, description=f"Post-processing finished with {failed_count} errors/skipped.")
        else:
            progress.update(task, description="Post-processing complete!")
        ui.print_divider()

    # Print Size Summary Table
    if total_raw_size > 0 and system_stats:
        ui.console.print()
        ui.print_step("Detailed Compression Report:")
        
        table = Table(show_header=True, header_style="info", border_style="grid")
        table.add_column("System Name", style="text", width=30)
        table.add_column("Raw Size", justify="right", style="text")
        table.add_column("Compressed", justify="right", style="text")
        table.add_column("Memory Saved", justify="right", style="primary")
        table.add_column("Loss Threshold", justify="right", style="info")
        
        for stat in system_stats:
            table.add_row(
                stat["name"],
                format_size(stat["raw"]),
                format_size(stat["final"]),
                f"{format_size(stat['saved'])} ({stat['saved_pct']:.1f}%)",
                f"{stat['threshold']*100:.0f}%"
            )
            
        table.add_section()
        
        total_saved = total_raw_size - total_final_size
        total_saved_pct = (total_saved / total_raw_size) * 100
        
        table.add_row(
            "Total",
            format_size(total_raw_size),
            format_size(total_final_size),
            f"{format_size(total_saved)} ({total_saved_pct:.1f}%)",
            "",
            style="info"
        )
        
        ui.console.print(table)
        
        # Export comprehensive benchmark data report
        reports_dir = os.path.abspath(os.path.join(script_dir, "..", "..", "..", "reports"))
        os.makedirs(reports_dir, exist_ok=True)
        report_file = os.path.join(reports_dir, "benchmark_report.json")
        
        report_payload = {
            "generated_at": datetime.now(timezone.utc).isoformat(),
            "summary": {
                "total_raw_bytes": total_raw_size,
                "total_compressed_bytes": total_final_size,
                "total_saved_bytes": total_saved,
                "total_saved_pct": round(total_saved_pct, 2)
            },
            "systems": system_stats
        }
        
        try:
            with open(report_file, 'w', encoding='utf-8') as f:
                json.dump(report_payload, f, indent=2)
            ui.console.print()
            ui.print_step(f"Detailed benchmark metrics exported to: [info]{report_file}[/info]")
        except Exception as e:
            ui.print_warning(f"Failed to write benchmark report: {e}")

