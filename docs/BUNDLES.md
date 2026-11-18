# Bundle contract (draft)

What every dataset bundle must have, so anyone (or their AI agent) can add, check, replace or remove a
dataset. Drafted 2026-11-17 from the first six bundles (Z-Anatomy, Wikidata, Wikipedia, OpenStax,
ENIGMA, Yeo). **Draft:** amend it when a real bundle doesn't fit; don't bend the bundle.

Background: ADR 0006 (datasets are bundles), 0011 (keys), 0012 (one extension per source).

## 1. One bundle = one source

A bundle holds everything that turns one public source into app data: the scripts, the hand-made
inputs, the docs, and (optionally) its app extension. It never mixes sources. Sources meet only
through shared keys, on screen.

## 2. Layout

| Path | Required | What |
| :--- | :--- | :--- |
| `bundles/<name>/DATASET.md` | yes | the bundle's passport (§3) |
| `bundles/<name>/scripts/` | yes | rebuild everything from the sources (§4) |
| `bundles/<name>/inputs/` | if any | hand-made inputs: maps, overrides, frozen reviews; each entry has a reason |
| `bundles/<name>/sources/` | if allowed | small pinned raw sources, only when their licence allows redistribution; their licence notices travel with them (`LICENSE-<source>`). Otherwise the fetch script caches them in `.temp/source_cache/<name>/<version>/` (not committed) |
| `bundles/<name>/maps/` | if any | links to keys, as TSV for people (SSSOM style for outside IDs) |
| `bundles/<name>/reports/` | yes | generated counts; the only place numbers in docs come from |
| `public/data/<name>/` | if the app uses it | generated app data; never edited by hand |
| `src/extensions/<name>/` | optional | the app part (§6); some bundles only feed others |

`<name>` is the dataset's name (`enigma`, `wikipedia`), the same everywhere.

## 3. DATASET.md

Sections, in this order. Keep each short. First line after the title: `STEP_ORDER: fetch, build`
(the scripts in run order; the methods generator and the runner read it).

1. **Monument** — a short story (at most 3 sentences), then fixed fields as a list, not a table:
   `- **Built from:** …`, `- **People:** …`, `- **Years:** …`, `- **Scale:** …`, `- **Links:** …`.
   Every fact linked. Shown in Overview and Credits (the Dataset page leaves it out).
2. **What the source contains** — by category, a few lines.
3. **What we took, and why** — and **what we left out**.
4. **Outputs** — the files. No counts here: counts live in the generated methods page and `reports/`
   (typed numbers go stale).
5. **Version** — pinned commit, release, retrieval date or revision IDs.
6. **Licences** — code (MIT) and data (the source's licence, verbatim `LICENSE` file if it requires one).
7. **Requires** — other bundles it needs (e.g. Yeo requires ENIGMA's region map).
8. **Rebuild** — the commands, in order.
9. **Known gaps** — hand-typed values, unchecked licences, unreviewed matches.

## 4. Scripts

- Each script starts with a docstring. **Its first paragraph is for people:** what the script
  makes and from what, in plain words (the Methods page leads with it). Then the sections
  **Why / How / Requires / Sources / Outputs / Usage** (+ Caveats).
- Each has a `STEP` dict: `name`, `requires`, `sources`, `outputs`. The runner reads it.
- Every function has a docstring whose first line says what it does, in plain words (the methods page shows it).
- Writes `reports/build_report.json` with the numbers worth showing (counts, matches, gaps).
- Sources are fetched by a script at a pinned version, checked with checksums (e.g. `fetch.py`).
- Import-safe: nothing runs at import time except definitions (the methods generator imports scripts).
- Rerun with the same inputs → the same outputs (no randomness; pinned or cached sources).
- Runs without prompts (a default for every choice).
- Writes only its own outputs. Never writes another bundle's files or the key lists by hand
  (keys go through `pipeline/keys.py`). May read another bundle's inputs or outputs if that bundle
  is in `requires`.

## 5. Keys and links

- Point at keys (`data/keys/*.tsv`, e.g. `S000620`); never at names or old slugs.
- Every link to a key says how well it matches: `exact` / `close` / `broader` / `narrower` /
  `approximate` / `none`.
- New things are proposed to the key list by the bundle; the key list mints numbers.

## 6. App extension (optional)

- `id` = bundle name. One source only.
- **Inspector card** (required if the extension shows anything):
  title names the source; hidden when it has nothing for the selection; a source line at the end;
  hover lights, click selects; things with no mesh say so and don't select.
- **Browse view** (required): every dataset can be explored on its own in the Explorer.
  Its own tree if the source has its own organisation (a book's chapters, networks → regions,
  circuits); otherwise a flat **alphabetical list** of its items (alphabetical is neutral, so
  nothing is invented), optionally split by fields the source itself gives (ENIGMA: cortex vs deep). Big lists need the Explorer's filter. Tree items point at meshes through
  `key` (a whole structure) or `entityIds` (exact meshes, e.g. one side only).
- **Reader panel** (optional): for full text.
- Data loads on first use or on activate, not at boot.
- Store selectors return stable values (no `.filter()` or new objects inside a selector: it loops React).

## 7. Content rules

- No content without a script that fetched it from the source.
- Hand-made inputs carry a reason (and evidence where there is one).
- AI output is a frozen input file, labelled with model and date, never regenerated silently.
- Hand-typed numbers are listed under Known gaps until replaced or cited.

## 8. Generated methods (how we got this data)

The scripts document themselves; a generator turns that into a **methods page per bundle**,
shipped as `public/data/<name>/methods.json` and shown in the app.

- One entry per processing step, in order: plain-language text from the docstrings, inputs and
  outputs from `STEP`, numbers from `reports/`.
- Each step links to the code that does it: file and line, on GitHub at the pinned commit the data
  was built from (lines move between commits; the commit keeps them true).
- Each judgment call (hand-made map entry or note, frozen AI review, threshold) is listed with its
  reason: the choices the code can't make by itself.
- Generated by `pipeline/methods.py <bundle>`, never written by hand. Run it after committing:
  the links use the checked-out commit, so uncommitted changes make line numbers drift.
- Shown in the app: not built yet (a "How we got this data" view per bundle).

## 9. Check (to automate later)

A checker would report, per bundle, **missing** (required) and **not provided** (optional):

- required: `DATASET.md` with all sections, monument fields, `scripts/` with docstrings and `STEP`,
  `reports/`, licences stated, outputs present;
- required: a browse view (tree or alphabetical list) when there is an app part; a generated `methods.json`;
- optional: inputs, sources, maps, app extension, tree (else a list), reader.

Agent instruction: run the check, fix until it shows nothing missing.

## 10. Where the bundles stand (2026-11-17)

Yeo was the first bundle brought up to this contract, ENIGMA the second; the amendments they
caused are folded in above. Yeo: no counts in DATASET.md, STEP_ORDER, function docstrings, pinned
fetch with checksums, licence notices with sources, reading other bundles' outputs, `entityIds` on
tree items. ENIGMA: sources with redistribution limits are cached, not committed; the first
docstring paragraph is written for people; every bundle writes a report; lists may be split by the
source's own fields.


| Bundle | Scripts in bundle | DATASET.md | App part | Gaps |
| :--- | :--- | :--- | :--- | :--- |
| zanatomy | key map only; import (Blender), chunk rules, palettes still in `.zanatomy_import/` | no | core (`entityRegistry`) + Explorer | core loads anatomy (old debt) |
| wikidata | yes | no | shares the `knowledge` card | no own card |
| wikipedia | yes | no | `knowledge` card | `knowledge` mixes Wikipedia + Wikidata |
| openstax | no (in `.zanatomy_import/`); frozen Pass B in `inputs/` | `BUNDLE.md` in extension | yes (card, tree, reader) | move scripts and docs into the bundle |
| enigma | yes: `fetch.py` (pinned, cached, not committed) + `build.py` (no prompts, report) | **yes** | yes (card + list) | HCP data terms for the published graph unchecked; hand-typed fallback centres; region map unreviewed |
| yeo | yes: `fetch.py` (pinned, checksums) + `build.py` | **yes** | yes (card + tree) | methods page not shown in the app yet; Schaefer MIT notice not copied |
