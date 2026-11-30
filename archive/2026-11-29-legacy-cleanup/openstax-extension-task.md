# Real OpenStax extension: the whole book, linked to the body

**Status (updated 2026-11-12):** M1–M7 done. M6 AI pass B (`Gemini 3.8 Flash (High)`, 2026-11-12) has been run across all 198 sections and applied via `--compare --apply` (`public/data/text/openstax/links.json` updated and `public/data/text/openstax/pass_b_flags.json` generated).

## Background

3DNS is a React/R3F anatomy atlas for poor, curious kids on old laptops. Read first:
`docs/VISION.md` (North Star at the top), `docs/ARCHITECTURE.md`, ADRs `0003`, `0011`, `0012`, `0013`.

- **Structure keys** (`public/data/structures.json`) are the hub: readable slugs (`heart`, `vagus-nerve`)
  with Wikidata / FMA / UBERON / TA2 IDs as columns. Anatomy nodes carry `structure` (+ `side`).
- **One extension = one source** (ADR 0012). This extension is OpenStax *Anatomy and Physiology 2e*
  only (licence: whatever the source repo's `LICENSE` says; it says CC BY-NC-SA 4.0). It gives: an Inspector card, the book's table of contents, and a reader panel.
- An earlier AI **invented** textbook content and labelled it as a model cross-check that never ran
  (removed by task `remove-fabricated-textbooks`). Everything here must come from the fetched book.
- The book's source is public on GitHub: `openstax/osbooks-anatomy-physiology`. The book also has
  its own index (term → section), made by its authors.
- Existing patterns to copy: `.zanatomy_import/match_sources.py` and `fetch_wikipedia.py`
  (caching in `.temp/source_cache`, polite requests, licence header in the output file),
  `src/extensions/knowledge/` (an extension that lazy-loads a source and shows an Inspector card).

**Why this matters:** lessons, not hand-picked scenarios, decide what 3DNS shows. The book decides
what's included and in what order; dynamics later follow what each section describes.

## Rules for this task

- **Milestone by milestone.** Before each one: read the relevant code, show a short plan in plain
  words, **wait for OK**. After each: a 3-line summary (what changed, numbers, what's next). Stop there.
- No invented text, links or numbers. Every output traceable to a fetched file and its source revision.
- Generated data and hand-made data never share a file (ADR 0003 rule 6).
- Cheap laptops: load the book per section on demand, never all at once in the browser.
- Processes and concepts ("baroreceptor reflex") are **topics** (Wikidata / MeSH IDs, see
  `src/store/topicRegistry.ts`), not structure keys. Only anatomy gets keys.
- Show the book's attribution and licence on every reader view.
- Don't run the app or browser tests (the maintainer tests by hand). Don't use git.
  `npx tsc --noEmit -p .` passes and `npm run lint` shows no new errors in touched files.

## Milestones

### M1 Fetch the book
- A pipeline script (next to the other source scripts, npm script `openstax`) fetches the book source
  from GitHub, records the commit it used, and writes: table of contents, one text file per section
  (headings, paragraphs, figure captions; figures later), and the book's own index (term → sections).
- Report: number of chapters, sections, index terms.

### M2 Reader panel
- Table of contents as a tree in the Explorer; section text and attribution in a right-side reader panel
  (decided: `openstax-toc-question.md`). Not in the main canvas (ADR 0012).
- A section can be opened from elsewhere at a given place (needed by M4).

### M3 Term linking, pass A (no AI)
- Match words in each section against structure names and synonyms (`structures.json`, plus Wikidata
  aliases if the match step has them) and the book's index terms.
- Output a generated links file: section → mentions (term, position, key or topic, how matched).
- Report coverage: sections with links, keys mentioned, terms that matched nothing.

### M4 Linked words do things
- In the reader, linked words hover-highlight in 3D (shared `hoverEntity`) and click to select.
  Resolve key → meshes the same way bindings do (task `bindings-on-structure-keys`); don't build a
  second lookup.
- Inspector card for the selected structure: the most relevant section snippet, "read more" opens the
  reader at that place (`opens`).

### M5 Search and index
- Index: key → sections, topic → sections. Search across terms and section titles; results open the
  reader. Reuse `TopicSearch` if it fits.

### M6 Term linking, pass B (AI) and comparison
- **Ask the maintainer first** which model / API to use and show a cost estimate before running.
- An AI reads each section and lists structures and processes it mentions, mapped to keys / topics.
- Compare with pass A: agreed → linked; disagreement → flagged (reuse `src/store/flagRegistry.ts`).
- Record the real model names and run date in the output. Never claim a pass that didn't run.

### M7 Lesson → dynamics list (report only)
- Per section: which body variables and processes it describes (pressure, heart rate, hormone levels…),
  with the sentence it came from.
- Output a generated file plus `.temp/lesson-dynamics-backlog.md`: the models 3DNS would need,
  ranked by how many sections need them. No models built.

**Next, not part of this task:** for the top backlog items, find published models (one publication each).
That becomes its own task once the backlog exists.

## Done when

The whole book is readable in the app, linked words light up the body and select structures, structures
show their best OpenStax snippet, search finds terms and sections, pass A and B are compared with
disagreements flagged, and the lesson → dynamics backlog exists.
