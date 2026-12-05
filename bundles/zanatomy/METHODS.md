# Z-Anatomy · Methods

<!--
What we did with the source, and why. What the source is lives in DATASET.md.
The Docs page shows each `## ` section below as one tab: Technical, Scientific, UI/UX.
Technical also shows what pipeline/methods.py generates from the scripts; Scientific also shows the
generated judgment calls.

Card format (one `### ` per decision, fields in this order, leave a field out only if it is empty):
- **Found:** what the source has or lacks (the problem)
- **Did:** what we did
- **Why:** the reason, in plain words
- **Evidence:** sources, docs, ADRs, files
- **Status:** done / partly / open / not decided, with a date when checked
-->

## Technical

### Pipeline at a glance

`npm run zanatomy` runs `main.py`. It keeps Blender separate: each heavy stage runs in its own
headless Blender process.

1. **Palette harvest** (`modules/blender/palette_harvester.py`): reads the natural and key colour of
   every material → `palette.source.json`.
2. **Scan and extract** (`modules/blender/extractor.py`): walks the parenting tree, writes one
   hierarchy JSON per system with bounding spheres, and tags each mesh `core` or `detail`.
3. **Chunk rules** (`chunk_rules.py`): bakes the final `chunk` and `lock` from
   `inputs/chunk_rules.json` into the JSONs.
4. **Map to FIPAT** (`map_nodes.py`): writes a canonical `structure` key and `side` onto every node.
5. **Choose systems** (interactive prompt): which systems and chunks to export.
6. **Export** (`modules/blender/glb_exporter.py`): one GLB per system and chunk; tissue tag per face,
   natural colour baked as vertex colour.
7. **Optimize** (`modules/blender/optimizer.py`): shape-aware decimation (see Scientific).
8. **Compress** (`modules/runners/post_processor.py`, `process_gltf.js`): one material, quantized,
   meshopt-compressed → `public/models/anatomy/`.

### Outputs

- `public/data/anatomy/*.json`: per-system hierarchies with canonical FIPAT `structure` keys, sides,
  chunks, and bounding spheres, plus `palette.source.json` and `palette.overrides.json`.
- `public/models/anatomy/*.glb`: meshopt-compressed `core` and `detail` 3D chunks.
- `bundles/zanatomy/maps/nodes_to_fipat.tsv`: full node → canonical FIPAT key map.
- `bundles/zanatomy/reports/map_fipat_report.json` and `unmatched_fipat.tsv`: counts and unmatched list.

### Rebuild

```
npm run zanatomy
python bundles/zanatomy/scripts/map_nodes.py
python pipeline/methods.py zanatomy
```

### Gaps in the code docs

- **Blender modules are not in the generated list below.** The generator reads only
  `scripts/*.py`; the work of steps 1, 2, 6 and 7 happens in `scripts/modules/`, and none of those
  files has a module docstring.
- **`compile_pns.py` has no docstring** and is not in `STEP_ORDER`. It writes
  `public/data/connectome/body_nerve_bundles.json` (nerve centre lines). As of 2026-12-05 that folder
  does not exist and no app code reads the file: probably left over from before bundles.
- **`main.py` asks questions** (step 5). The bundle contract says scripts run without prompts.
- **The committed `map_fipat_report.json` comes from a `--dry-run`.**

## Scientific

### Core and Detail: what loads first

- **Found:** the full model is too heavy for a student laptop browser, and much of it hides what
  3DNS is about (meninges cover the spinal cord, ligaments web over joints, 158 lymph nodes clutter
  the tree).
- **Did:** every mesh is tagged `core` (loads by default) or `detail` (loads on request). A structure
  is Core if at least one reason applies: part of a loop the app shows; measured tension under
  stress; needed for the body to look complete; a well-known anatomical curiosity. The whole nervous
  system is Core except the meninges. Nothing is deleted.
- **Why:** 60 FPS on a student laptop, a tree that reads at a glance, and the nervous system in plain
  view.
- **Evidence:** `Core Chunk Reasoning.md` (vault, rewritten 2026-10-24); `inputs/chunk_rules.json`.
  Tension evidence cited there: upper trapezius EMG under mental stress (Lundberg et al. 1994;
  Luijcks et al. 2014); jaw clenching and stress (Chemelo et al. 2020, low certainty).
- **Status:** applied. Several facts in the reasoning doc are marked "(verify)" and are not checked yet.

### Names to official keys (FIPAT)

- **Found:** Z-Anatomy uses its own object names. Other datasets need a shared ID to light up the
  same structure.
- **Did:** each node is matched to a FIPAT key (`TNA:` for the nervous system, `TA2:` for the rest) in
  strict tiers: exact name or official synonym first, then close forms (plural, word order,
  parent-qualified names). Ties are left unmatched, never guessed. 10 cortical parcels are matched
  by hand, graded `approximate`, each with a reason.
- **Why:** one dictionary for every dataset (FIPAT is the dictionary; ontologies give structure).
- **Evidence:** `scripts/map_nodes.py`; `inputs/fipat_overrides.tsv`; ADR 0011, ADR 0017.
- **Status:** done. Hand-made matches not reviewed by an anatomist. Unmatched names listed in
  `reports/unmatched_fipat.tsv`.

### Folders that are meshes

- **Found:** `.g` / `.j` meshes and faceless stub meshes act as folders.
- **Did:** they become `folder` nodes in the JSON and are never exported as 3D shapes. Stubs with no
  children are dropped. A folder whose only child has the same name is merged with it.
- **Why:** without them the tree collapses into a flat list; with them as shapes, empty objects sit
  at the origin.
- **Evidence:** `ZANATOMY_QUIRKS.md` §1.1, §3.3; `modules/blender/extractor.py`.
- **Status:** done.

### Parents that cross sides

- **Found:** some right-side meshes are Blender parents of left-side ones.
- **Did:** the GLB is flattened (every mesh at world level), so hiding one mesh never hides another
  in 3D. The JSON tree still copies the source parenting.
- **Why:** in the 3D engine, hiding a parent hides all its children.
- **Evidence:** `ZANATOMY_QUIRKS.md` §3.1.
- **Status:** partly. Open in the tree: `Nucleus ambiguus.l` still sits under
  `Medulla oblongata.r` (checked 2026-12-05), so hiding the right medulla in the Explorer also
  hides left nuclei.

### Left and right

- **Found:** bilateral meshes use `.l` / `.r`, but not consistently.
- **Did:** left and right stay separate structures everywhere. Where only one of a pair lacks its
  suffix, the side is inferred. Each node stores its side next to its key.
- **Why:** left and right are distinct anatomical and graphical objects.
- **Evidence:** `ZANATOMY_QUIRKS.md` §2.2; `map_nodes.py`.
- **Status:** done.

### Name noise

- **Found:** `.001` duplicates, trailing dots, two corrupted names.
- **Did:** `map_nodes.py` is written to apply typo merges from `inputs/structure_overrides.json`.
- **Why:** a typo should not break a match.
- **Evidence:** `map_nodes.py` docstring and code.
- **Status:** open. `inputs/structure_overrides.json` does not exist (checked 2026-12-05), so no typo
  merges are applied. The two corrupted names are unresolved.

### Colours: label the tissue, do not paint it

- **Found:** no vertex colours; 188 materials, each built differently. Guessing one colour per
  material broke a different system on every fix.
- **Did:** the harvester reads both colours from the one switch every keyed material has. Each face
  gets a tissue tag. The app colours meshes from a palette file at load time.
- **Why:** colours stay the same between exports, and palettes can change without a re-export.
- **Evidence:** `Color & Palette System.md` (vault, audit 2026-10-13); `palette_harvester.py`,
  `glb_exporter.py`.
- **Status:** done.

### Material corrections

- **Found:** wrong or shared materials in the source.
- **Did:** hand-made corrections in `public/data/anatomy/palette.overrides.json`, each with a note:
  the trapezius material on vessels is read as vessel tone; the iris is lightened; eye optics are
  drawn see-through. The last two are display choices, not anatomy.
- **Why:** colour must not suggest the wrong tissue.
- **Evidence:** `palette.overrides.json` notes.
- **Status:** partly. Retinas still share the iris tag. These notes are not in the generated
  judgment calls (the file is outside `inputs/`).

### Eye mesh defects

- **Found:** asymmetric zonular fibres, an iris–sclera gap, retinas of different size, an opaque
  anterior segment.
- **Did:** nothing yet, apart from the see-through optics. Plan: fix in the export pipeline at the
  next re-export, not at runtime.
- **Why:** fixes at the source travel with the data; runtime patches hide the problem.
- **Evidence:** `DATASET.md` (earlier Known gaps) with measurements.
- **Status:** open.

### How much the shapes are simplified

- **Found:** the raw meshes are too dense for the web.
- **Did:** each mesh is classed as solid, tube (nerves, vessels) or sheet (fascia). A binary search
  finds the strongest reduction whose loss stays under a limit: volume for solids, overall length
  for tubes and sheets. Limits: 2% by default, 8% skeleton, 10% muscles and joints. Normals are not
  recalculated (the source's hand-set normals are kept).
- **Why:** volume checks make thin tubes collapse into spikes; recalculated normals flip faces on open
  sheets.
- **Evidence:** `Optimization Decision Tree.md` (vault); `optimizer.py`, `mesh_math.py`;
  `scripts/pipeline_config.json`; `ZANATOMY_QUIRKS.md` §3.2, §3.4.
- **Status:** done. The vault doc says a mesh must stay watertight; the code instead allows at most
  10 new open edges. The code is the current truth.

### Left out of the source

- **Did:** skipped `2: Muscular insertions`, `9: Regions of human body` and the alternate collection.
- **Why:** the first duplicates bone surfaces; the others are groupings, not anatomy.
- **Evidence:** `ZANATOMY_QUIRKS.md` §1.2; `Source Repo Analysis.md` (vault).
- **Status:** done.

## UI/UX

### Added: Fidelity switch (Core / Anatomical)

- **Did:** a panel choice. Core shows only Core meshes; Anatomical also loads Detail.
- **Why:** fast and readable by default; full anatomy one click away.
- **Status:** done.

### Added: Nervous system first, other systems on demand

- **Did:** only the nervous system loads at first. Each body system has its own toggle
  ("Off saves RAM").
- **Why:** 3DNS is about the nervous system; the other systems give context and cost memory.
- **Status:** done.

### Changed: Tissue palettes

- **Found:** in Blender, one toggle switches between natural and key colours. Key colours mix two
  ideas: colours that mean something (muscle function, brain lobe) and colours that only make
  neighbours look different.
- **Did:** four palettes. **Natural**; **Functional** (key colours with a meaning); **Contrast**
  (neighbour colours); **Simplified** (our own broad tissue groups).
- **Why:** a colour that carries a meaning should not be confused with one that does not.
- **Evidence:** `Color & Palette System.md` §1.3; `zanatomyPalette.ts`.
- **Status:** done.

### Added: Body region shortcuts

- **Did:** buttons that frame the whole body, head/brain, torso/organs, or lower body.
- **Status:** done.

### Added: Shared Explorer tree and keys

- **Did:** the source tree shows in the Explorer. Every mesh carries its FIPAT key, so other datasets
  (terms, textbook, brain networks) can light it up, and clicking a mesh opens its FIPAT card.
- **Why:** one body that every dataset points at.
- **Evidence:** ADR 0011, ADR 0012.
- **Status:** done.

### Added: Eyes follow the pointer

- **Did:** the eyeballs follow the pointer with saccades and look at the viewer when the pointer
  rests.
- **Why:** not recorded yet.
- **Status:** done; reason to be written.

### Added: Developer tools (dev builds only)

- **Did:** a chunk editor that moves structures between Core and Detail and saves to
  `inputs/chunk_rules.json`; an option to hide tree rows that are not loaded; raw polygon counts and
  structure keys in the inspector.
- **Why:** the Core list is a judgment call that needs quick tuning.
- **Status:** done.

### Dropped from the source

- **Did:** left out Z-Anatomy's Blender add-ons and UI, the comic shading, ambient-occlusion tints,
  and per-object cross-section clipping.
- **Why:** they belong to Blender's renderer; the web app uses one material per system to keep draw
  calls low. The 3D viewport has its own selection cutaway instead of clipping.
- **Status:** done.
