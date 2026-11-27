# Z-Anatomy 3D human anatomy model

STEP_ORDER: main, chunk_rules, map_nodes

## Monument

An open-source 3D atlas of the entire human body built in Blender by volunteers and anatomists on top
of the BodyParts3D project, freely shared so anyone can study and build on real three-dimensional
anatomy without paywalls. Its meshes give 3DNS a physical body that every terminology, textbook, and
brain-network dataset can light up.

- **Built from:** Z-Anatomy Blender scene (`Z-Anatomy.blend`), derived from BodyParts3D (DBCLS, Japan) and extended by the Z-Anatomy community
- **People:** Gauthier Kervyn and the Z-Anatomy open-source contributors; BodyParts3D team at the Database Center for Life Science (DBCLS)
- **Years:** BodyParts3D since 2009; Z-Anatomy since 2021
- **Scale:** Seven whole-body anatomical systems spanning thousands of sculpted 3D meshes, folders, and tissue materials
- **Links:** [Z-Anatomy](https://www.z-anatomy.com) · [Z-Anatomy on GitHub](https://github.com/LluisV/Z-Anatomy) · [BodyParts3D](https://lifesciencedb.jp/bp3d/) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)

## What the source contains

- A full Blender hierarchy of seven human body systems: nervous system & sense organs, cardiovascular,
  muscular, skeletal, joints, lymphoid organs, and visceral systems.
- Hidden `.g` / `.j` meshes acting as structural folders, left/right `.l`/`.r` mesh pairs, and 188
  tissue materials.

## What we took, and why

- All seven systems exported as modular `core` and `detail` meshopt-compressed GLB chunks (`public/models/anatomy/`)
  plus per-system hierarchy JSONs (`public/data/anatomy/*.json`) with pre-calculated bounding spheres,
  harvested tissue palettes (`palette.source.json`), and baked `_tissue_id` vertex attributes.
- Every node mapped deterministically onto canonical FIPAT keys (`TNA:<uid>` / `TA2:<id>` + `side`) via
  `scripts/map_nodes.py` and documented overrides in `inputs/fipat_overrides.tsv`.
- **Left out:** Collection `2: Muscular insertions` and unmodeled micro-structures.

## Outputs

- `public/data/anatomy/*.json`: per-system hierarchies with canonical FIPAT `structure` keys, sides,
  chunks, and bounding spheres, plus `palette.source.json` and `palette.overrides.json`.
- `public/models/anatomy/*.glb`: meshopt-compressed `core` and `detail` 3D chunks.
- `bundles/zanatomy/maps/nodes_to_fipat.tsv`: full node → canonical FIPAT key map.
- `bundles/zanatomy/reports/map_fipat_report.json` and `unmatched_fipat.tsv`: counts and unmatched list.

## Version

Local `Z-Anatomy.blend` configured via `bundles/zanatomy/.env` (`SOURCE_BLEND_FILE`, not committed).

## Licences

- **Code (scripts):** same as the 3DNS repository (MIT intended).
- **3D model & hierarchy data:** [Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)](https://creativecommons.org/licenses/by-sa/4.0/)
  (derived from Z-Anatomy / BodyParts3D).

## Requires

- `fipat`: canonical FIPAT trees and crosswalk (`public/data/fipat/{tna_tree.json, ta2_tree.json, aliases.json}`)
  for `scripts/map_nodes.py`.

## Rebuild

```
npm run zanatomy
python bundles/zanatomy/scripts/map_nodes.py
python pipeline/methods.py zanatomy
```

## Known gaps

- Some Z-Anatomy meshes (individual finger/toe phalanges, per-rib costal cartilages, per-joint capsules,
  and a small set of FreeSurfer cortical labels) remain unmatched in `reports/unmatched_fipat.tsv`
  because TA2/TNA only list generic parent concepts or use different subdivisions.
- Two raw source mesh names (`????????`, `?x`) have corrupted labels in the upstream `.blend`.
- The 10 cortical overrides in `inputs/fipat_overrides.tsv` are hand-made (`approximate`) and unreviewed.
- **Eyeball mesh defects in upstream `Startup.blend` (fix in export pipeline on next re-export, not at runtime):**
  - **`Zonular fibres.l` vs `.r`:** `Zonular fibres.r` arrays a 2-poly fibre along `Zonular fibers-curve.r` into a 34,144-poly ring (`25,418` tris in GLB, radius `5.47–7.49 mm`, `Z = 71.5–74.1 mm`) with red muscle material `Orbicularis/Constrictor`. `Zonular fibres.l` has no `Zonular fibers-curve.l` (`Array.curve = None`, `Curve.object = None`), collapsing to a `0.17 mm` speck (`20` tris) behind the pupil. Anatomically, zonular fibres are translucent collagen fibres positioned behind the iris from the ciliary ring to the lens equator (`r ≤ 5.3 mm`) — rebuild symmetrically on both sides, place behind the iris, assign a ligament/translucent tissue tag, and decimate/simplify the ~25k-tri ring.
  - **Iris–sclera limbus gap:** `Iris.l/.r` outer radius (`6.46 mm`) leaves a `~0.47 mm` gap inside `Sclera.l/.r`'s corneal opening (`6.93 mm`), exposing interior eye meshes around the iris rim (making `Zonular fibres.r` visible as a red comb from the front). Expand the iris root to meet the corneoscleral limbus cleanly.
  - **`Retina.l` vs `.r`:** Mismatched size in `Startup.blend` (`21.6 mm` vs `23.8 mm`) and both share the `Iris` material tag (`#52`), so recoloring the iris also recolors both retinas. Match `.l`/`.r` scale and give `Retina` its own tissue tag.
  - **`Anterior segment of eyeball.l/.r`:** Modeled as an opaque gray outer collar (`r = 6.88–11.45 mm`), not clear fluid; keep only `Anterior chamber of eyeball` and `Vitreous body` transparent, and `Cornea` glassy.
