# ENIGMA brain connections

STEP_ORDER: fetch, build

## Monument

About two hundred people lay in scanners for hours so the white-matter cables of their brains could be traced
and its quiet background activity recorded. Thousands of scientists in ENIGMA then made such maps
comparable worldwide, and packaged an averaged one anyone can use.

- **Built from:** Diffusion and resting-state MRI of 207 unrelated healthy adults from the Human Connectome Project, averaged into one map of the brain's wiring
- **People:** The Human Connectome Project (WU-Minn consortium); the ENIGMA consortium, over 2,000 scientists in 45 countries; the ENIGMA Toolbox team (Larivière and colleagues)
- **Years:** ENIGMA since 2009; Toolbox 2021
- **Scale:** About 4 hours of brain scans per person, turned into one 82 × 82 table of who is wired to whom
- **Links:** [ENIGMA Toolbox](https://doi.org/10.1038/s41592-021-01186-4) · [ENIGMA, a decade](https://doi.org/10.1002/hbm.25672) · [Human Connectome Project](https://www.humanconnectome.org)

## What the source contains

- **The ENIGMA Toolbox:** open code and data from the ENIGMA consortium. Among other things:
  - **Connection maps** of the healthy adult brain, averaged over 207 people from the Human Connectome
    Project: *structural* (how many white-matter fibres join two regions, traced in diffusion MRI) and
    *functional* (how strongly two regions rise and fall together at rest).
  - The same maps for several brain atlases (Desikan-Killiany with 68 cortical regions, Schaefer,
    Glasser), with or without 14 deep (subcortical) regions.
  - Over 100 maps of brain differences in disorders, from ENIGMA's working groups.

## What we took, and why

- The **Desikan-Killiany + subcortical** version: 82 regions (68 cortex, 14 deep), because these
  regions roughly match the parts of our 3D model, and the Yeo bundle uses the same atlas.
- **Structural** strength decides which connections are kept; **functional** strength is stored
  next to each connection.
- Each region is linked to the meshes that show it (a hand-made map, `inputs/regions.json`), with
  how well they fit: exact, approximate, broader, or none.
- Weak connections are cut. Rather than choosing one cutoff, the app gets 100 versions (strongest
  100 % down to 1 %) and starts at the most efficient one.
- **Left out:** the other atlases, the disorder maps, and anything per person (only the average is
  published).

## Outputs

- `public/data/enigma/graph.json`: the default graph (regions with canonical FIPAT keys `TNA:` / `TA2:` and connections). 3D meshes are resolved at runtime through Core's structure-key index.
- `public/data/enigma/variants/graph_p*.json`: the 100 cutoff versions; `manifest.json` lists them.
- Counts and every hand-made decision: the generated Methods page.

## Version

ENIGMA Toolbox repository, commit `b08974b55243060cbc1fad12c87048037446e8f7` (2026-01-15), files
pinned with SHA-256 fingerprints in `scripts/fetch.py`.

## Licences

- **Code (scripts):** same as the 3DNS repository (licence not chosen yet).
- **ENIGMA Toolbox:** BSD 3-Clause (notice fetched with the sources).
- **Human Connectome Project data:** the matrices are derived from HCP data. The
  [WU-Minn HCP Open Access Data Use Terms](https://www.humanconnectome.org/study/hcp-young-adult/document/wu-minn-hcp-consortium-open-access-data-use-terms)
  allow passing on derived data only under the same terms, and ask for this acknowledgment:

  > Data were provided [in part] by the Human Connectome Project, WU-Minn Consortium (Principal
  > Investigators: David Van Essen and Kamil Ugurbil; 1U54MH091657) funded by the 16 NIH Institutes
  > and Centers that support the NIH Blueprint for Neuroscience Research; and by the McDonnell Center
  > for Systems Neuroscience at Washington University.

  The raw files are therefore cached locally (`.temp/`), not committed.

## Requires

- None (self-contained; maps regions to canonical FIPAT keys `TNA:` / `TA2:` in `inputs/regions.json` and resolves 3D meshes dynamically at runtime).

## Rebuild

```
python bundles/enigma/scripts/fetch.py
python bundles/enigma/scripts/build.py
python pipeline/methods.py enigma
```

## Known gaps

- **HCP terms and the published graph:** `graph.json` is derived data and ships with the app. What
  "under the same terms" means for a public app is unchecked; ask someone who knows data licences.
  The acknowledgment wording above should be checked against the HCP site and shown in the app.
- **Hand-typed fallback positions:** regions with no mesh get a centre from `CANONICAL_MNI_FALLBACK`
  in `build.py`, typed by hand with no source. Replace with atlas coordinates (tasks: nuclei item).
- **Region → mesh map is unreviewed**, made by reading region names, not by comparing surfaces.
  Our 3D model divides the cortex differently, so many matches are approximate.
- **No mesh** for the nucleus accumbens (shown on caudate and putamen, "broader") and the rostral
  anterior cingulate (no mesh).
