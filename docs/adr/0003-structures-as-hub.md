# 0003. Structures are the hub; data files split by who writes them

Date: 2026-11-07

## Context

v1 needs per-node summaries, links out and notes (VISION §0). Today the only IDs are
mesh IDs: Z-Anatomy object names (`Olive.l`, `Brain.g`). Problems:

- **Pairs.** ~1,200 structures exist as `.l`/`.r` meshes: 3,266 nodes, ~2,044 structures.
  A summary or note on one mesh misses the other. Circuits already list both sides by hand
  (`baroreflex.json`).
- **Groups have no mesh** (`Telencephalon.g`), but need summaries too.
- **Meshes are unstable.** Re-imports can rename them; desktop has extra detail meshes.
- **More than one tree is wanted:** a full one, and a simple one for wider audiences.
- **Sources carry different licences** (see table below).

## Decision

1. **Structure key.** A readable slug generated once from the name (`Medulla oblongata.l` →
   `medulla-oblongata`), and it never changes afterwards. Display names may change. A group and
   its own meshes may share one key (`Midbrain.g` + `Midbrain.l/.r`). First run: 2,041 structures
   from 3,265 nodes. 2 name typos merged by override, and 15 keys are not a single node or a clean pair
   (reported). One mesh named `????????` (under the coronary sinus) has no key.
2. **One orientation file** (`public/data/structures.json`), one row per structure: key, name,
   date added. **Append only**: the script adds new keys, never rewrites or deletes rows, and
   reports orphans. Meshes point at it via a generated `structure` field on each anatomy node
   (not a mesh list in the row, which would mix generated with reviewed data). Renames and typos
   are handled in `structure_overrides.json`. External IDs (Wikidata as the hub, UBERON, FMA, TA2),
   links and review status go in the same rows, filled by matching and then reviewed (decided
   2026-11-07). Matching only fills empty fields and never overwrites reviewed ones. No licensed text
   goes in this file; summary texts are one file per source (decision 5).
   Built 2026-11-07 (`npm run structures`, docs/PIPELINE.md).
3. **Trees point at keys only.** `full`: Z-Anatomy's hierarchy (mostly TA, plus its own
   filing folders; described as such, not as strict TA2). `simple`: written by hand, few levels,
   plain names. Pairs merge for free. The explorer picks a tree.
4. **Mesh data stays generated, per build.** Web: core only. Desktop: core + detail.
   Detail nodes stay visible but greyed out in the explorer, so their summaries and links still work.
5. **Text: one file per source licence**, keyed by structure.
6. **Rule of thumb:** never mix generated data and hand-made data in one file, so that
   regenerating never overwrites review work.
7. **Other datasets link through structure keys, never through mesh names.** Each dataset that
   uses its own regions (a brain parcellation, a circuit, another model) gets a hand-made map:
   its region → one or more structure keys, plus a match grade (`exact`, `approximate`, `broader`,
   `none`). The app resolves keys to whatever meshes the loaded model has, and shows the grade
   when it isn't exact. Different atlases cut the body differently, so a match is often
   approximate; saying so is the point. First use: the connectome (`connectome_regions.json`,
   2026-11-07). Name matching had put the insula on an artery and three regions on one gyrus.

| Source | Role | Licence |
| :--- | :--- | :--- |
| Wikidata | IDs, links between sources, short descriptions | CC0 |
| Wikipedia | main summary text, verbatim excerpt | CC BY-SA 4.0 (one-way compatible with GPLv3) |
| UBERON | one-line definition where no article exists | CC BY (check) |
| OpenStax A&P 2e | hand-picked text for big groups | CC BY 4.0 |
| Radiopaedia | link only: CC BY-NC-SA 3.0, copying whole articles forbidden | n/a |

Links to many free sources are a feature in their own right: they show students what exists.

Rejected options:
- **One row per mesh.** Duplicates every fact across pairs, has no place for groups, and
  ties reviewed work to unstable names.
- **Random keys.** Unreadable in review files and diffs.
- **External IDs as keys.** Not every structure has one.

## Consequences

- Easier: left/right selection and hover, notes shared by both sides, adding a new tree
  (one small file), re-imports, dropping a source (delete one file).
- Harder: one extra step from mesh to structure. Circuits still point at mesh IDs and need
  migrating (the connectome was migrated 2026-11-07, decision 7). The simple tree is manual work.
- Not yet enforced: nothing checks that trees only reference existing keys.
- Open: licence of `structures.json` itself (CC0 proposed); GPL scope if desktop differs;
  strict TA2 tree later or never; detail nodes greyed out vs hidden, as a user setting.
