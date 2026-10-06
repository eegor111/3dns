import bpy
import json
import os
import sys
import logging
import contextlib
import tkinter as tk
from tkinter import ttk, messagebox
import threading

# --- CONFIGURATION ---
SOURCE_BLEND_FILE = r"C:\repos\Models-of-human-anatomy\Z-Anatomy-extracted\Z-Anatomy\Startup.blend"
OUTPUT_JSON_DIR = r"C:\repos\3dns\.engine-data\data\systems"
OUTPUT_GLB_DIR = r"C:\repos\3dns\public\models"
LOG_FILE = r"C:\repos\3dns\data_pipeline\logs\monolithic_exporter.log"

os.makedirs(OUTPUT_JSON_DIR, exist_ok=True)
os.makedirs(OUTPUT_GLB_DIR, exist_ok=True)
os.makedirs(os.path.dirname(LOG_FILE), exist_ok=True)
logging.basicConfig(filename=LOG_FILE, filemode='w', level=logging.INFO, format='%(message)s')

def sanitize_filename(name):
    return "".join(c if c.isalnum() or c in " _-" else "_" for c in name).strip()

def build_hierarchy(collection):
    clean_coll_name = collection.name.split(":", 1)[-1].strip() if ":" in collection.name else collection.name
    
    node = {
        "id": collection.name,
        "name": clean_coll_name,
        "type": "collection",
        "children": []
    }
    
    for child_coll in collection.children:
        if child_coll.hide_viewport or child_coll.name.endswith('.j') or child_coll.name.endswith('.g'):
            continue
        child_node = build_hierarchy(child_coll)
        if child_node and child_node["children"]:
            node["children"].append(child_node)
            
    for obj in collection.objects:
        if obj.type == 'MESH':
            clean_obj_name = obj.name.split(":", 1)[-1].strip() if ":" in obj.name else obj.name
            node["children"].append({
                "id": obj.name,
                "name": clean_obj_name,
                "type": "mesh"
            })
            
    return node

def decimate_and_export(collection_name, progress_var, status_var, root):
    status_var.set(f"Extracting {collection_name}...")
    root.update()
    
    # 1. Clear selection
    bpy.ops.object.select_all(action='DESELECT')
    
    target_coll = bpy.data.collections.get(collection_name)
    if not target_coll:
        logging.error(f"Collection not found: {collection_name}")
        return

    # 2. Build JSON Hierarchy
    system_graph = build_hierarchy(target_coll)
    clean_name = collection_name.split(":", 1)[-1].strip() if ":" in collection_name else collection_name
    safe_name = sanitize_filename(clean_name)
    
    json_path = os.path.join(OUTPUT_JSON_DIR, f"{safe_name}.json")
    with open(json_path, 'w') as f:
        json.dump(system_graph, f, indent=2)

    # 3. Select all objects in the collection and apply Decimation safely
    objects_to_export = []
    
    def traverse_select(coll):
        for obj in coll.objects:
            if obj.type == 'MESH':
                obj.select_set(True)
                objects_to_export.append(obj)
                bpy.context.view_layer.objects.active = obj
                
                # Dynamic decimation based on size (rough vertex estimation)
                verts = len(obj.data.vertices)
                safe_ratio = 1.0
                if verts > 50000: safe_ratio = 0.05
                elif verts > 10000: safe_ratio = 0.15
                elif verts > 3000: safe_ratio = 0.40
                elif verts > 1000: safe_ratio = 0.80
                
                if safe_ratio < 1.0:
                    dec = obj.modifiers.new(name="AutoDecimate", type='DECIMATE')
                    dec.ratio = safe_ratio

        for child in coll.children:
            if not (child.hide_viewport or child.name.endswith('.j') or child.name.endswith('.g')):
                traverse_select(child)

    traverse_select(target_coll)
    
    if not objects_to_export:
        return

    # 4. Export as a single Monolithic GLB
    glb_path = os.path.join(OUTPUT_GLB_DIR, f"{safe_name}.glb")
    status_var.set(f"Compressing {collection_name} (Draco)...")
    root.update()
    
    with open(os.devnull, 'w') as fnull, contextlib.redirect_stdout(fnull), contextlib.redirect_stderr(fnull):
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            export_format='GLB',
            use_selection=True,
            export_apply=True,  # Applies the decimation modifiers!
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6
        )
        
    # Clean up modifiers so we don't permanently ruin the loaded blender state
    for obj in objects_to_export:
        for mod in obj.modifiers:
            if mod.name == "AutoDecimate":
                obj.modifiers.remove(mod)

class PipelineGUI:
    def __init__(self, master):
        self.master = master
        master.title("3DNS Pipeline - Monolithic Exporter")
        master.geometry("400x500")
        
        self.status_var = tk.StringVar(value="Loading Z-Anatomy file... (This takes a few seconds)")
        
        ttk.Label(master, text="Z-Anatomy Monolithic Exporter", font=("Helvetica", 14, "bold")).pack(pady=10)
        
        self.status_label = ttk.Label(master, textvariable=self.status_var, foreground="blue")
        self.status_label.pack(pady=5)
        
        self.frame = ttk.Frame(master)
        self.frame.pack(fill=tk.BOTH, expand=True, padx=20, pady=10)
        
        self.progress_var = tk.DoubleVar()
        self.progress = ttk.Progressbar(master, variable=self.progress_var, maximum=100)
        self.progress.pack(fill=tk.X, padx=20, pady=10)
        
        self.export_btn = ttk.Button(master, text="Export Selected Systems", state=tk.DISABLED, command=self.start_export)
        self.export_btn.pack(pady=10)
        
        self.checkboxes = {}
        
        # Load blender file in a thread so the UI doesn't completely freeze without rendering
        threading.Thread(target=self.load_blender, daemon=True).start()
        
    def load_blender(self):
        try:
            with open(os.devnull, 'w') as fnull, contextlib.redirect_stdout(fnull):
                bpy.ops.wm.open_mainfile(filepath=SOURCE_BLEND_FILE)
            
            # Find main systems
            systems = []
            for coll in bpy.data.collections:
                if coll.name[0].isdigit() and ":" in coll.name:
                    systems.append(coll.name)
            
            systems.sort()
            self.master.after(0, self.populate_ui, systems)
        except Exception as e:
            self.master.after(0, lambda: self.status_var.set(f"Error: {str(e)}"))

    def populate_ui(self, systems):
        self.status_var.set("Select systems to export as monolithic .glb files:")
        for sys_name in systems:
            var = tk.BooleanVar(value=False)
            chk = ttk.Checkbutton(self.frame, text=sys_name, variable=var)
            chk.pack(anchor=tk.W, pady=2)
            self.checkboxes[sys_name] = var
            
        self.export_btn.config(state=tk.NORMAL)
        
    def start_export(self):
        selected = [name for name, var in self.checkboxes.items() if var.get()]
        if not selected:
            messagebox.showwarning("No Selection", "Please select at least one system.")
            return
            
        self.export_btn.config(state=tk.DISABLED)
        threading.Thread(target=self.run_export, args=(selected,), daemon=True).start()
        
    def run_export(self, selected):
        total = len(selected)
        for i, sys_name in enumerate(selected):
            try:
                decimate_and_export(sys_name, self.progress_var, self.status_var, self.master)
                self.progress_var.set(((i + 1) / total) * 100)
            except Exception as e:
                logging.error(f"Error exporting {sys_name}: {str(e)}")
                
        self.status_var.set("Export Complete! Check public/models folder.")
        self.progress_var.set(100)
        self.export_btn.config(state=tk.NORMAL)
        messagebox.showinfo("Done", "Monolithic export complete!\nYou can now close this window and refresh your React app.")

if __name__ == "__main__":
    root = tk.Tk()
    app = PipelineGUI(root)
    root.mainloop()
