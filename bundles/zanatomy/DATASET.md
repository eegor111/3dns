# Z-Anatomy 3D human anatomy model

STEP_ORDER: main, chunk_rules, map_nodes

<!--
This file describes the source as it is. What we did with it lives in METHODS.md.
The Docs page shows each `## ` section below as one tab: Technical, Scientific, UI/UX.
Counts that a script can produce belong in reports/, not here.
-->

## Monument

An open-source 3D atlas of the entire human body built in Blender by volunteers and anatomists on top
of the BodyParts3D project, freely shared so anyone can study and build on real three-dimensional
anatomy without paywalls. Its meshes give 3DNS a physical body that every terminology, textbook, and
brain-network dataset can light up.

- **Built from:** Z-Anatomy Blender scene (`Startup.blend`), derived from BodyParts3D (DBCLS, Japan) and extended by the Z-Anatomy community
- **People:** Gauthier Kervyn and the Z-Anatomy open-source contributors; BodyParts3D team at the Database Center for Life Science (DBCLS)
- **Years:** BodyParts3D since 2009; Z-Anatomy since 2021
- **Scale:** Seven whole-body anatomical systems spanning thousands of sculpted 3D meshes, folders, and tissue materials
- **Links:** [Z-Anatomy](https://www.z-anatomy.com) · [Z-Anatomy on GitHub](https://github.com/LluisV/Z-Anatomy) · [BodyParts3D](https://lifesciencedb.jp/bp3d/) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## Technical

### Format

- **One Blender scene:** `Startup.blend`, part of a Blender application template (the scene plus
  Z-Anatomy's own add-ons and UI).
- **Hierarchy by parenting, not collections.** Each system has one root object (e.g.
  `Skeletal system.g`); everything else is parented below it.
- **Folders are meshes.** Hidden meshes ending in `.g` (group) or `.j` (joint) act as folders. Some
  folder-like objects are meshes with vertices but no faces.
- **Sides:** bilateral meshes end in `.l` / `.r`. Some parents and unsplit meshes have no suffix.
- **Geometry:** meshes and curve objects (some nerves and ligaments), many built with modifiers
  (mirror, boolean, solidify, curve). Several objects can share one mesh data-block. Many surfaces
  are open by design (sheets, tubes). Some mirrored objects have negative scale.
- **Colour:** no vertex colours and no textures. All colour lives in 188 materials. Each material
  holds a *natural* colour and a *key* (teaching) colour, switched per object by a `key_color`
  property. Materials are built in at least six different ways.
- **Coordinates:** Z up, Y forward (Blender convention).

### Coverage

Nine numbered collections:

| # | Collection | Kind |
| :--- | :--- | :--- |
| 1 | Skeletal system | body system |
| 2 | Muscular insertions | attachment patches on bones |
| 3 | Joints | body system |
| 4 | Muscular system | body system |
| 5 | Cardiovascular system | body system |
| 6 | Lymphoid organs | body system |
| 7 | Nervous system & Sense organs | body system |
| 8 | Visceral systems | body system |
| 9 | Regions of human body | grouping, not anatomy |

The file also holds an alternate collection with other groupings (planes, reference lines).

### Version

Local copy of `Startup.blend`, path set in `bundles/zanatomy/.env` (`SOURCE_BLEND_FILE`, not
committed). **Not pinned:** no commit, release or retrieval date is recorded yet.

### Licences

- **Code (scripts):** same as the 3DNS repository (MIT).
- **3D model & hierarchy data:** [Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/)
  (derived from Z-Anatomy / BodyParts3D).

### Requires

- `fipat`: canonical FIPAT trees and crosswalk (`public/data/fipat/{tna_tree.json, ta2_tree.json, aliases.json}`)
  for `scripts/map_nodes.py`.

## Scientific

### What it covers

- **Gross anatomy of the whole adult body**, as static 3D shapes: bones, joints, muscles, vessels,
  lymphoid organs, viscera, and the nervous system with the sense organs.
- **Names** are mostly English Terminologia Anatomica terms. Most match FIPAT entries exactly (see
  Methods · Technical, Numbers).
- **Cerebral cortex** is split into gyrus/sulcus parcels that follow a FreeSurfer-style (Destrieux)
  parcellation, not the TA list of gyri.
- **Not covered:** function, connectivity, physiology, variation between people. The model is one
  body shape.

### Quirks and errors found

Each item has a card with the same name in Methods · Scientific (what we did about it, and why).

- **Folders are meshes:** `.g` / `.j` objects and faceless "stub" meshes hold the tree together.
- **Parents cross sides:** some right-side meshes are the parents of left-side ones (e.g.
  `Medulla oblongata.r` holds the left nucleus ambiguus).
- **Name noise:** Blender duplicate suffixes (`.001`), trailing dots instead of `.g`, and two
  corrupted names (`????????`, `?x`).
- **Wrong or shared materials:** the trapezius muscle material sits on several vessel meshes; both
  retinas share the iris material.
- **Eye mesh defects:** left and right zonular fibres differ (one is a red ring, the other a speck);
  a gap between iris and sclera exposes the inner eye; the two retinas differ in size; the anterior
  segment is an opaque collar.
- **Duplicate geometry:** "Muscular insertions" repeats patches of bone surface.
- **No matching official term:** some fine meshes (single phalanges, single costal cartilages,
  single joint capsules, some cortical parcels) have no entry of their own in TA2 / TNA.

### Open questions

- The 10 hand-made cortical matches (`inputs/fipat_overrides.tsv`) are graded `approximate` and are
  not reviewed by an anatomist.
- The meshes with no matching term are listed in `reports/unmatched_fipat.tsv`; none are reviewed.

## UI/UX

### What the source offers its users

Z-Anatomy is used inside Blender, as a desktop atlas:

- the full tree of structures, with show, hide and isolate;
- natural colours, or key colours that group structures by function or region (`Shift+Alt+Z`);
- a comic / toon shading variant;
- cross-section clipping per object;
- Blender's own camera and selection tools.

It needs a Blender install and a large file. It does not run in a browser.
