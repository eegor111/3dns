# Bake chunk rules at build; the chunk editor edits rules

## Background

3DNS is a React/R3F anatomy atlas built on Z-Anatomy data, with a Python pipeline in
`.zanatomy_import/`. The design splits the system into tiers (ADR 0006):
- **Pre-production:** sources, build scripts and hand-made inputs.
- **Dev build:** the live app plus editors, which write **only hand-made inputs**.
- **Live builds** (web, desktop): read-only; they consume only the final "contract" files in
  `public/data/`.

ADR 0003 rule: never mix generated and hand-made data in one file.

## Goal

Move chunk rules (core vs detail) entirely to pre-production, so the live app only reads results.

## Today

- `src/store/entityRegistry.ts` imports `.zanatomy_import/chunk_rules.json` and runs
  `applyChunkRules` in the browser on every load — a build step at runtime.
- The Explorer's chunk edit mode (`handleToggleCore` in `src/modules/explorer/ExplorerPanel.tsx`)
  saves the whole generated anatomy JSON through the Vite dev endpoint `/api/save-anatomy-json`
  (`vite.config.ts`). The next Z-Anatomy import overwrites those edits.

## Target

1. The pipeline applies `chunk_rules.json` when it writes `public/data/anatomy/*.json`, so each
   node carries its final `chunk` and `lock`. Find where `main.py` and its runners
   (`.zanatomy_import/modules/runners/`) write the anatomy JSON. Re-applying must also work
   standalone (e.g. as part of `npm run structures` or a small new script), without a Blender
   re-import.
2. `entityRegistry.ts` no longer imports anything from `.zanatomy_import/`. Keep runtime-only
   fix-ups that aren't chunk rules (like `poly_count === 0` → folder), or move them into the
   pipeline too if that's clean.
3. The chunk editor (dev build only) writes `chunk_rules.json`, the hand-made input, instead of
   the generated anatomy JSON, then re-applies the rules in memory so the UI updates. Keep the
   revert-on-failed-save behaviour.
4. Read `chunk_rules.json` first to learn its shape (whitelist, blacklist, folders) and keep it
   backward compatible.

## Done when

- `npx tsc --noEmit -p .` passes.
- Lint shows no new errors in touched files (compare against `git show HEAD:<file>`).
- Regenerating the anatomy JSON gives the same chunk assignment as today's runtime logic (diff
  before/after).
- `docs/PIPELINE.md` and `docs/ARCHITECTURE.md` say where chunk rules are applied now.

Don't run the app or browser tests; the maintainer tests by hand. Don't commit.
