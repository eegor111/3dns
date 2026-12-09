# Seidel-Herzel baroreflex model

## Monument

A PhD thesis turned the reflex that keeps blood pressure steady into equations: pressure
sensors in the neck, the brainstem, fight-or-flight and vagus nerves, their chemical messengers at the
heart and vessels, and breathing. Eighteen years later a team rebuilt it in Modelica and showed it
reproduces the original results exactly.

- **Built from:** Published physiology of the human baroreflex, combined into one beat-by-beat model
- **People:** Heiko Seidel and Hanspeter Herzel (model, 1997); Christopher Schölzel, Alexander Goesmann, Gernot Ernst, Andreas Dominik (Modelica version, 2015)
- **Years:** 1997 thesis; 2015 Modelica implementation; v1.7.0 used here
- **Scale:** one heart, beat by beat, with ~500 model variables
- **Links:** [Schölzel et al. 2015](https://doi.org/10.3384/ecp15118367) · [Code (MIT)](https://github.com/CSchoel/shm)

## What the source contains

- Several versions of the model (Seidel's thesis, Kotani 2005, later theses), each as Modelica components
  (heart, sinus node, baroreceptors, sympathetic and parasympathetic systems, transmitter release, lung) with examples.

## What we took, and why

- `SHM.SeidelThesis.Examples.FullModel.SeidelThesisFullExample`, the complete model as published, with its
  noise terms switched on (`use_noise = true`) so heartbeat and breathing vary naturally. The app can switch them off.
- **Left out:** the other versions and the component tests.

## Checks

- Against native OpenModelica, 200 s: noise off, beat periods match within 0.3 ms (median, max 1.2 ms);
  noise on, heart-rate variability matches (SD 3.2 vs 3.1 beats/min; exact beats differ, as random runs do).
- Against Seidel's original C program (`refData/DeepThought1000.out_per` in the source repository): beat periods
  differ by about 1 % (median 10 ms, max 41 ms) and beat times drift apart slowly; the same for native OpenModelica,
  so it comes from the Modelica version, not from this build.

## Outputs

- `extensions/datasets/shm/data/SHM_SeidelThesisFull.js` + `.xml`: the compiled model and its variable list.
- `sources/`: the FMU (full C sources), the OpenModelica build script, the probe script used for the checks, and the
  compiler fix (FMU → WebAssembly with the Bodylight.js FMU compiler, see `compile_patched.sh`).

## Version

`CSchoel/shm` v1.7.0 (main branch, cloned 2026-12-08), Modelica Standard Library 3.2.3, OpenModelica 1.28.
