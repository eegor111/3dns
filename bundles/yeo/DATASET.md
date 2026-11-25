# Yeo 2011 brain networks

STEP_ORDER: fetch, build

## Monument

A thousand people rested in an MRI scanner, and the slow co-fluctuations of their brain activity
revealed seven large networks that divide up the cortex. Later work split the same map into 400
parcels from 1,489 people, so it can be laid over other atlases like ours.

- **Built from:** Resting-state brain scans of 1,000 young, healthy adults (Brain Genomics Superstruct Project); refined into 400 parcels with data from 1,489 participants
- **People:** 13 researchers on the 2011 paper (Yeo, Krienen, Sepulcre, Sabuncu, Lashkari, Hollinshead, Roffman, Smoller, Zöllei, Polimeni, Fischl, Liu, Buckner)
- **Years:** 2011 networks; 2018 parcels; 2021 ENIGMA Toolbox
- **Scale:** 1,000 resting brains, clustered into 7 networks that tile the whole cortex
- **Links:** [Yeo et al. 2011](https://doi.org/10.1152/jn.00338.2011) · [Schaefer et al. 2018](https://doi.org/10.1093/cercor/bhx179) · [ENIGMA Toolbox](https://doi.org/10.1038/s41592-021-01186-4)

## What the source contains

- **Yeo 2011:** the cortex divided into 7 (and 17) resting-state networks: visual, somatomotor,
  dorsal attention, salience / ventral attention, limbic, frontoparietal control, default mode.
- **Schaefer 2018:** 100–1,000 parcels, each labelled with its Yeo network.
- **ENIGMA Toolbox:** both of the above, plus the Desikan-Killiany atlas, on one shared brain
  surface (fsaverage5, 20,484 points).

## What we took, and why

- The 400-parcel Schaefer map with Yeo 7-network labels, and the Desikan-Killiany map, both on the
  shared surface. Overlaying them gives, for each of the 68 Desikan regions (the regions our
  meshes and the ENIGMA graph use), the share of its surface in each network.
- **Left out:** the 17-network version (finer, harder to explain), other parcel counts, the
  confidence maps, everything subcortical (Yeo is cortex only).

## Outputs

- `public/data/yeo/networks.json`: per region: network shares, main network, canonical FIPAT keys (`TNA:` / `TA2:`); per network: its regions. 3D meshes are resolved at runtime through Core's structure-key index.
- Counts: see the generated methods page (`public/data/yeo/methods.json`) and `reports/`.

## Version

ENIGMA Toolbox repository, commit `b08974b55243060cbc1fad12c87048037446e8f7` (2026-01-15),
pinned with SHA-256 checksums in `scripts/fetch.py`.

## Licences

- **Code (scripts):** same as the 3DNS repository (licence not chosen yet; see tasks).
- **ENIGMA Toolbox files:** BSD 3-Clause; notice kept in `sources/LICENSE-ENIGMA-Toolbox`.
- **Schaefer 2018 parcellation:** MIT (CBIG repository, `ThomasYeoLab/CBIG`).
- **Output (`networks.json`):** derived numbers; carries the notices above.

## Requires

- None (self-contained; uses its own `bundles/yeo/inputs/regions.json` pointing at canonical FIPAT keys `TNA:` / `TA2:` and meets ENIGMA and 3D models only through shared keys at runtime).

## Rebuild

```
python bundles/yeo/scripts/fetch.py
python bundles/yeo/scripts/build.py
python pipeline/methods.py yeo
```

## Known gaps

- Cortex only: no amygdala, hippocampus, thalamus. Yeo's "limbic" is orbitofrontal cortex and
  temporal pole, not the textbook limbic system.
- Region → FIPAT key matches in `inputs/regions.json` are hand-made and unreviewed; rostral anterior
  cingulate is currently unmapped (`match: "none"`).
- Desikan regions are coarse: many span several networks (the shares show how much).
- The MIT notice text for the Schaefer labels is not copied into `sources/` yet (CBIG licence file).
