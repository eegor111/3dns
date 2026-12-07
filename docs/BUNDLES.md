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
| `bundles/<name>/DATASET.md` | yes | the bundle's passport: what the source is (§3) |
| `bundles/<name>/METHODS.md` | yes (new) | what we did with the source, and why (§3b) |
| `bundles/<name>/scripts/` | yes | rebuild everything from the sources (§4) |
| `bundles/<name>/inputs/` | if any | hand-made inputs: maps, overrides, frozen reviews; each entry has a reason |
| `bundles/<name>/sources/` | if allowed | small pinned raw sources, only when their licence allows redistribution; their licence notices travel with them (`LICENSE-<source>`). Otherwise the fetch script caches them in `.temp/source_cache/<name>/<version>/` (not committed) |
| `bundles/<name>/maps/` | if any | links to keys, as TSV for people (SSSOM style for outside IDs) |
| `bundles/<name>/reports/` | yes | generated counts; the only place numbers in docs come from |
| `public/data/<name>/` | if the app uses it | generated app data; never edited by hand |
| `extensions/datasets/<name>/` | optional | the app part (§6); some bundles only feed others |

`<name>` is the dataset's name (`enigma`, `wikipedia`), the same everywhere.

## 3. DATASET.md

**Current format (since 2026-12-05, first used by `zanatomy`).** Each bundle's docs form a 2 × 3 grid:
two files (rows) × three `## ` sections (lenses). The Docs page shows one tab per cell.

| | Technical | Scientific | UI/UX |
| :--- | :--- | :--- | :--- |
| **DATASET.md** (the source as it is) | format, coverage, version, licences, requires | what it covers scientifically, quirks and errors found, open questions | what the source offers its own users |
| **METHODS.md** (what we did) | pipeline overview, outputs, rebuild, gaps in code docs (+ generated script reference and numbers) | one card per decision on content (+ generated judgment calls) | one card per feature added, changed or dropped |

DATASET.md: first line after the title `STEP_ORDER: fetch, build` (the scripts in run order; the
methods generator and the runner read it). Then `## Monument` (below), then `## Technical`,
`## Scientific`, `## UI/UX`, with `### ` subsections inside.

### 3b. METHODS.md

`## Technical`, `## Scientific`, `## UI/UX`. In Scientific and UI/UX, one `### ` card per decision,
fields in this order: **Found** (the problem in the source), **Did**, **Why**, **Evidence** (docs,
ADRs, files), **Status** (done / partly / open / not decided, with a date when checked). A quirk is
named the same in DATASET.md (found) and METHODS.md (handled). A card with no reason says so
("not recorded yet") rather than invent one.

### 3c. Older DATASET.md files

Sections below are the format before 2026-12-05. The Docs page still reads them, sorting each
heading into a lens (see `LEGACY_LENS` in `DocsPage.tsx`). Move them to the grid when touching a bundle.

1. **Monument** — a short story (at most 3 sentences), then fixed fields as a list, not a table:
   `- **Built from:** …`, `- **People:** …`, `- **Years:** …`, `- **Scale:** …`, `- **Links:** …`.
   Every fact linked. Shown in Overview and Credits (the lens tabs leave it out). Same in both formats.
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

## 5. Keys and relations

- **Today:** all seven bundles point at canonical FIPAT structure keys (`TNA:<uid>` for nervous system & sense organs, `TA2:<id>` for the rest of the body including brain vessels, with optional `.l`/`.r` side suffixes; see `bundles/fipat/`). Never point at raw 3D mesh IDs, legacy `S000…` keys, or old slugs.
- Every link to a key says how well it matches: `exact` / `close` / `broader` / `narrower` /
  `approximate` / `none`.
- 3D meshes are resolved dynamically at runtime through Core's structure-key index (`getEntityIdsByStructure`), never baked into non-model dataset outputs.
- **Planned (ADR 0015–0020, not built yet):**
  - **Native IDs & Core crosswalk (0015, 0020):** bundles keep whatever standard IDs their source uses (`TA2:`, `TNA:`, `FMA:`, `UBERON:`, `wikidata:`, or own prefix like `yeo7:`), with `.l`/`.r` as first-class sided keys (`TNA:….l` = `UBERON:….l` = left `FMA:…`). Each bundle publishes only the passports its own source knows; `pipeline/` compiles them into one Core crosswalk (`public/data/crosswalk/`, chaining `exact` matches only) so datasets meet at runtime without translating IDs. `pipeline/run.py` orders builds from `DATASET.md` `Requires`.
  - **Statements & qualifiers (0016, 0018):** bundles with relationships (`enigma`, `yeo`, FIPAT trees, ontologies) publish an optional tabular `statements` file in their native IDs (`subject · predicate · object` + qualifiers + source + unscaled measurements; 1-hop claims only) using Core's shared OBO Relation Ontology IDs (`relations`).

### `statements.tsv` columns (agreed 2026-12-06)

Tab-separated, one 1-hop claim per row, native IDs. New readers parse **by header name**; empty cell = not applicable.

| Column | Required | Meaning |
| :--- | :--- | :--- |
| `subject` · `predicate` · `object` | yes | the claim; `predicate` is a Core relation ID (RO, or own prefix with a passport) |
| `source_predicate` | yes | the verb as the source wrote it |
| `knowledge_level` | yes | `definition` (ontology) · `assertion` (curated from literature) · `observation` (measured) · `association` (statistical). Last three follow Biolink's `knowledge_level` terms |
| `source` | yes | dataset and version (`fma:5.1.0`) |
| `value` · `unit` · `n` | no | measurement exactly as the source gives it; never rescaled |
| `reference` | no | evidence for this row (DOI, PMID, record ID) |

- New columns are only appended at the end (`fma` / `uberon` readers parse by position 0–5).
- One measurement per row: two measured things (e.g. ENIGMA structural vs functional) = two rows, two predicates.
- Properties of a thing are statements about it, not repeated columns (SCKAN: `population · has characteristic · sympathetic`).
- A new verb needs a row in `pipeline/inputs/relations.tsv` (plain two-way wording, group, passport to the nearest shared verb); `pipeline/relations.py` fails while any verb in use has no wording.
- Not yet: `direction`, `via`, `context`, `timescale` (ADR 0018). Added when the app renders them; a via is usually its own statement. Possible later: `rank` for ordered routes.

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

## 8. Generated methods & in-app Docs (how we got this data)

The scripts document themselves; `pipeline/methods.py` turns that into `public/data/<name>/methods.json`
plus `public/data/docs/index.json` (including structured Monument fields), read lazily by `DocsPage` (`src/components/docs/`).

- One entry per processing step, in order: plain-language text from the docstrings, inputs and
  outputs from `STEP`, numbers from `reports/`.
- Each step links to the code that does it: file and line, on GitHub at the pinned commit the data
  was built from (lines move between commits; the commit keeps them true).
- Each judgment call (hand-made map entry or note, frozen AI review, threshold) is listed with its
  reason: the choices the code can't make by itself.
- Generated by `pipeline/methods.py <bundle>` (or `npm run docs:methods` for `--all`), never written by hand. Run it **after** committing:
  the links use the checked-out commit, so uncommitted changes make line numbers drift.
- Also reads every row of `inputs/*.tsv` that has a `reason` column as a judgment call, and ships
  METHODS.md as text next to DATASET.md.
- **Shown in the app today (2026-12-05):** `DocsPage` renders `Credits` (all Monuments) and, per bundle,
  **Overview** plus the 2 × 3 grid of §3: *Dataset* and *Methods*, each with *Technical / Scientific / UI/UX*.
  An empty cell says which file and section to write. This replaces the Overview / Science / Technical
  plan of 2026-11-29.
- **Still planned:**
  - Generated output file schemas and sample rows under Methods · Technical.
  - Import each dataset's Monument overview object from `public/data/docs/index.json` into Inspector cards, Docs, and Settings so lesser-known datasets explain themselves in plain words everywhere.
  - Counterpart for capabilities: `extensions/capabilities/<name>/DOCS.md`, surfaced under a new **Capabilities** group in `DocsPage`.

## 9. Check (to automate later)

A checker would report, per bundle, **missing** (required) and **not provided** (optional):

- required: `DATASET.md` with all sections, monument fields, `scripts/` with docstrings and `STEP`,
  `reports/`, licences stated, outputs present;
- required: a browse view (tree or alphabetical list) when there is an app part; a generated `methods.json`;
- optional: inputs, sources, maps, app extension, tree (else a list), reader.

Agent instruction: run the check, fix until it shows nothing missing.

## 10. Where the bundles stand (2026-11-25)

All seven dataset bundles are anchored onto canonical FIPAT keys (`TNA:` / `TA2:` + `.l`/`.r`), each has its own `DATASET.md` and standalone extension under `extensions/datasets/`, and none couple to Z-Anatomy or ENIGMA at build time.

| Bundle | Scripts in bundle | DATASET.md | App part | Remaining gaps |
| :--- | :--- | :--- | :--- | :--- |
| fipat | `fetch.py` + `build.py` (HTML depth parser, crosswalk) | **yes** | yes (TNA & TA2 trees + card) | live TNA table licence confirmation with FIPAT; crosswalk tail |
| zanatomy | `main.py`, `chunk_rules.py`, `map_nodes.py` | **yes** | yes (3D meshes + Explorer tree) | ~193 unmatched fine/FreeSurfer meshes; 10 cortical overrides unreviewed |
| wikidata | `map_structures.py` (TA2/FMA IDs + label/title) | **yes** | yes (card + alphabetical list) | automated matches unreviewed; 69 toss-up ties logged in SSSOM |
| wikipedia | `build.py` (FIPAT + Wikidata sitelinks) | **yes** | yes (card + alphabetical list) | lead-only extracts; planned redesign for relevant body sections + reader view |
| openstax | `fetch_openstax.py`, `link_openstax.py`, `link_openstax_ai.py` | **yes** | yes (card, TOC tree, reader) | Pass B frozen on 2026-11-12 set; needs re-run for full FIPAT vocabulary |
| enigma | `fetch.py` + `build.py` (decoupled from Z-Anatomy) | **yes** | yes (card + cortex/deep list) | HCP data terms unchecked; hand-typed MNI fallback centres; region map unreviewed |
| yeo | `fetch.py` + `build.py` (decoupled from ENIGMA & Z-Anatomy) | **yes** | yes (card + 7-network tree) | Schaefer MIT notice not copied into `sources/` yet; region map unreviewed |
