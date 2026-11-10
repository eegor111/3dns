# 0005. Pipeline steps document themselves

Date: 2026-11-07

Written to be reconsidered: it may be over-engineering, or a solid foundation. See the last section.

## Context

- **About 15 steps:** 10 npm scripts, plus 5 stages inside `import` (palette harvest, scan,
  extract, optimize, post-process). More will come with model packages and new datasets.
- **The hand-written docs drift.** Found on 2026-11-07: PIPELINE.md and the data files said the
  tract curves came from the HCP842 atlas, but `parse_hcp.py` draws them by rules.
  `neuromodulation_systems.json` is "not made by any script found".
- **The maintainer changes their mind often** (user zero). Docs that need a separate edit after
  every change get skipped.
- **AI agents edit the code.** They read the comments next to what they change, not a doc
  three folders away.
- **The app already works this way.** Settings are data with labels and descriptions, and the
  Settings window draws itself from them (ADR 0002). The pipeline has no equivalent.

## Decision

1. **Each step carries two blocks, next to its code:**
   - **Docstring = prose, ADR-like but about the current state:** title, one-line summary, then
     `Why:`, `Caveats:`, `Sources:` (with licence), `See:` (ADRs, docs).
   - **`STEP` dict = facts:** `id`, `after` (steps it needs), `inputs`, `outputs`, `config`,
     `hand_made` (files a person edits), `network`. **The script reads its own paths from `STEP`**,
     so the facts cannot drift from what the code does.
2. **A generator assembles the docs** (`npm run docs`). It reads docstrings and `STEP` with
   Python's `ast`, without running anything (no Blender, no venv, no side effects). It writes:
   - generated sections in PIPELINE.md, between `<!-- generated:… -->` markers: run order
     (from `after`), commands, inputs/outputs, one section per step, all caveats, all sources
     and licences;
   - a JSON file a docs viewer can render.
   Text outside the markers is hand-written and never touched.
3. **`npm run docs -- --check` fails** when a step is missing a title, summary or sources, or
   when a generated section is stale.
4. **Three places, three jobs:**
   - step docstrings: why a step works the way it does *now* (rewritten as it changes);
   - ADRs: dated, cross-cutting decisions and the options rejected (never rewritten);
   - hand-written PIPELINE.md text: the overview a newcomer reads first.
5. **App side, same principle, later:** extensions and settings already carry descriptions.
   A page in the dev build lists every control live from the registry: nothing generated,
   always current.

Rejected options:
- **Hand-written docs only.** Already drifted, see Context.
- **A documentation framework** (Sphinx, MkDocs plugins). Heavy for ~15 steps; the output is
  two tables and some sections.
- **A separate manifest file per step** (YAML next to the script). Drifts from the code just
  like docs do. The facts have to be the ones the code uses.

## Consequences

- Easier: run order, inputs/outputs and licences stay correct; caveats are visible in one list;
  agents and people see the "why" where they edit; the docs viewer gets data, not prose to parse.
- Harder: every new step needs a docstring and a `STEP` block; one more script (the generator,
  ~150 lines) to maintain.
- Enforced by: `docs --check` (manual until there is CI).
- Open: where the docs viewer lives (vault or in-app); whether TypeScript code gets the same
  treatment beyond settings and extension descriptions.

## Over-engineering check

**Smallest useful version:** docstring + `STEP` for 3 scripts (`structures`, `connectome`,
`match`), generate only the commands table. Extend only if that pays off.

**Signs it is over-engineering — stop or shrink:**
- Keeping docstrings current feels like a chore that gets skipped anyway.
- Nobody reads the generated pages; PIPELINE.md's hand-written part is enough.
- `STEP` keeps growing fields that nothing reads.

**Signs it is a foundation — keep going:**
- A second model package or dataset arrives and its steps document themselves on day one.
- Contributors or agents fix a step without asking how the pipeline fits together.
- The "all sources and licences" list becomes the input for ADR 0004's attribution work.
