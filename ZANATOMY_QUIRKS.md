# Z-Anatomy Upstream Quirks & Data Contract

This document catalogs the known edge cases, topological oddities, and naming quirks of the upstream [Z-Anatomy](https://www.z-anatomy.net/) Blender model repository, along with the pipeline standards required to ingest it cleanly into 3DNS.

---

## 1. Structural & Hierarchy Quirks

### 1.1 Hidden Meshes as Structural Folders (`.g` and `.j`)
* **Upstream Quirk:** Z-Anatomy does not use Blender Empties for organizational folders. Instead, it uses hidden, zero-geometry or non-rendering meshes whose names end with `.g` (group) or `.j` (joint/subgroup), or objects with `hide_viewport = True`.
* **Standard:** Extraction scripts must classify these objects as `"type": "folder"` in the JSON hierarchy. Folders must never be exported as physical 3D meshes into GLBs.
* **Wrapper Folders:** Single-child folders where the child shares the parent's exact name must be flattened to avoid unnecessary tree nesting.

### 1.2 Skipped Collections
* **Collection `2: Muscular insertions`:** Contains redundant surface patch geometries on bone meshes depicting muscle attachment points. These are duplicate geometries and must be completely skipped.
* **`Regions of human body`:** A non-anatomical grouping collection that must be ignored.
* **Numbered Prefixes:** Root collections start with numbers (e.g., `7: Nervous system & Sense organs`). The pipeline must strip the numeric prefix and colon for human-readable display names.

---

## 2. Naming & Identity Quirks

### 2.1 The Canonical ID Contract (No Runtime Guessing)
* **The Problem:** Three.js `GLTFLoader` replaces spaces with underscores in `object.name`. Furthermore, Blender exports can strip or alter certain characters.
* **Standard:** The Blender exporter must bake `obj["canonicalId"] = obj.name` directly into the glTF node `extras`. The web app must exclusively use `child.userData.canonicalId` to bind 3D meshes to the JSON hierarchy. Never perform fuzzy string matching at runtime.

### 2.2 Laterality (`.l` and `.r`)
* **Upstream Quirk:** Bilateral structures (left/right) are named with `.l` and `.r` suffixes (e.g., `Optic nerve.l` and `Optic nerve.r`), but some parent structures or unsplit meshes omit them.
* **Standard:** 
  1. Never strip `.l` or `.r` in the app. Contralateral structures are distinct anatomical and graphical objects.
  2. If a parent folder in the tree represents both (e.g., `Cerebral hemispheres`), toggling that parent folder toggles both explicit child IDs (`.l` and `.r`).

### 2.3 Typographical Suffixes & Upstream Typos
* **Blender Duplicates:** Objects ending with `.001`, `.002`, etc., result from duplicated or unmerged data blocks in Blender.
* **Trailing Dots:** Certain upstream objects have typographical errors like trailing dots (e.g., `Grey matter of medulla oblongata.` ending with a dot instead of `.g`).

---

## 3. Geometry, Scene-Graph Parenting & Mesh Topology Quirks

### 3.1 Mesh-to-Mesh Parenting (Scene-Graph Coupling)
* **Upstream Quirk:** In Z-Anatomy, physical 3D meshes are frequently parented directly to other physical 3D meshes rather than folders. Worse, some right-side meshes parent bilateral folders (e.g., `Medulla oblongata.r` is the Blender parent of `Grey matter of medulla oblongata.`, which contains both `.l` and `.r` nuclei; `Pons.r`, `Sciatic nerve.l`, and `Anterior segment of eyeball.l` also parent child meshes).
* **The Problem in Three.js:** 
  1. When a glTF node has **both** a mesh and child nodes, Three.js `GLTFLoader` converts the node into a `THREE.Group` and places the `THREE.Mesh` inside it as a child, separating node `extras` from the mesh object.
  2. In Three.js, setting `mesh.visible = false` on a parent object hides **all** of its scene-graph descendants—even if they belong to the opposite hemisphere!
* **Standard:** `glb_exporter.py` must snapshot `matrix_world` for all objects and **unparent every object to world space (`obj.parent = None; obj.matrix_world = world_mat`)** before exporting. The GLB scene graph must be a 100% flat list of root-level `THREE.Mesh` leaves, while the anatomical tree hierarchy lives strictly in the JSON file.
* **Still open (JSON tree, observed 2026-10-18):** flattening fixes the GLB, but the JSON hierarchy still copies the upstream parent. `Nucleus ambiguus.l` and `Posterior nucleus of vagus nerve.l` sit under `Medulla oblongata.r > Grey matter of medulla oblongata.` in `nervous_system_and_sense_organs.json`. Since visibility is ancestor-based (`EntityRenderer`), hiding `Medulla oblongata.r` in the Explorer also hides these left nuclei. Not fixed yet.

### 3.2 Open Manifolds, Normals & Mirrored Scales
* **Upstream Quirk:** Many Z-Anatomy structures (meninges, fascia sheets, sulci, and open-ended nerve/vessel cylinders) are non-manifold open surfaces. Some mirrored structures also carry negative scale transforms in Blender.
* **Standard:** 
  1. **Do NOT run `bpy.ops.mesh.normals_make_consistent(inside=False)`:** Blender guesses inside/outside via closed-volume winding, which randomly flips faces on open sheets and tubes. Z-Anatomy's normals are hand-oriented, and the web viewer renders with `THREE.DoubleSide`.
  2. **Do NOT run `bpy.ops.object.transform_apply` on parented hierarchies:** Instead, unparent to world space first and let `bpy.ops.export_scene.gltf(..., export_apply=True)` bake modifiers and transforms cleanly.

### 3.3 Zero-Polygon Stub Meshes
* **Upstream Quirk:** Several objects in Z-Anatomy (e.g., `Equator of eyeball.r`, `External axis of eyeball`, `Nucleus of solitary tract.l`, `Median sacral nodes`) are `MESH` objects with vertices/edges but **0 polygons** (`len(obj.data.polygons) == 0`).
* **Standard:** `extractor.py` must treat 0-polygon `MESH` objects as `is_folder = True`. If they have child objects, they act as structural folders; if they have no children, they are pruned so faceless stubs at `[0, 0, 0]` never pollute the JSON or GLB.

### 3.4 Open-Ended Tubes & Decimation
* **Upstream Quirk:** Nerves and vascular structures are often extruded cylinders with open ends (non-manifold boundaries).
* **Standard:** Volume-based decimation (`COLLAPSE` by volume) causes open-ended tubes to collapse into spikes. These structures must use bounding-box diagonal loss checks (`TUBE` / `SHEET` routing) rather than volume checks.

### 3.5 Linked Duplicate Mesh Data & Curve Objects
* **Upstream Quirk:** Multiple Blender objects frequently share the same underlying mesh data-block (`obj.data.users > 1`), and some nerves/ligaments are Bezier/NURBS `CURVE` objects.
* **Standard:** Convert curves to meshes (`bpy.ops.object.convert(target='MESH')`), force single-user data copies (`obj.data = obj.data.copy()`), and stamp `canonicalId` on both `obj["canonicalId"]` and `obj.data["canonicalId"]`.

---

## 4. Materials & Color Baking (The "One Material" Rule)

* **Upstream Quirk:** Z-Anatomy relies on up to 188 native Blender materials, resulting in thousands of unnecessary WebGL draw calls if exported directly.
* **Standard:** 
  1. All native Blender materials are stripped.
  2. Any mesh relying on a solid material color must have that color baked into a `COLOR_0` vertex color attribute.
  3. Meshes without material colors must be assigned pure white `(1.0, 1.0, 1.0, 1.0)` vertex colors as a fallback.
  4. The final GLB is assigned a single unlit vertex-color material, rendering the entire system in minimal draw calls.

---

## 5. Chunking & Detail Propagation

* **The Rule of Recursive Detail:** If a folder matches a detail pattern (e.g. `.*lymph.*`, `.*fascia.*`, `.*ligament.*`, `.*sheath.*`), the folder and **all of its descendants without exception** must be marked `"chunk": "detail"`.
* **Single Source of Truth:** Chunk classification happens strictly at build-time in `extractor.py` and is written directly to the JSON hierarchy. The web application must never re-evaluate chunk rules on the client.

---

## 6. Coordinate System

* **Blender:** Z-axis is Up, Y-axis is Forward.
* **Three.js:** Y-axis is Up, -Z-axis is Forward (depth).
* **Pre-Calculated Bounding Spheres:** Node spatial centers in JSON must be pre-converted using:
  `[round(center.x, 5), round(center.z, 5), round(-center.y, 5)]`.
