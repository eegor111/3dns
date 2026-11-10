# Architecture Decision Records

An ADR records **why** I made a structural decision, as I saw it at the time.
The **what** lives in the code: types (`src/types/`) are the contract, lint rules
(`eslint-rules/`) enforce it.

## Conventions

- One decision per file: `NNNN-short-title.md`, numbered in order, never renumbered.
- **Never edited.** A record of my thinking at the time, so I can trace back why I decided something.
- **Ignored freely.** Not a commandment. When my thinking changes, I write a new record; the newer one wins.
- No status field. Older records may still have one, and may use older words (module = extension).
- Keep it short. If it needs more than a page, it is probably two decisions.

## Template

```md
# NNNN. Title

Date: YYYY-MM-DD

## Context
What forces are at play; what problem needs a decision.

## Decision
What I do.

## Consequences
What becomes easier, what becomes harder, what is now enforced and where.
```

## Index

| # | Title | Date |
| :--- | :--- | :--- |
| [0001](0001-microkernel-and-blackboard.md) | Microkernel modules communicating through a blackboard | 2026-10-14 |
| [0002](0002-properties-and-commands.md) | Modules expose properties and commands; placement is metadata | 2026-10-15 |
| [0003](0003-structures-as-hub.md) | Structures are the hub; data files split by who writes them | 2026-11-07 |
| [0004](0004-licences-for-pooled-contributions.md) | Licences chosen for pooled expert contributions | 2026-11-07 |
| [0005](0005-self-documenting-pipeline-steps.md) | Pipeline steps document themselves | 2026-11-07 |
| [0006](0006-datasets-are-bundles.md) | Datasets are bundles; pre-production is split from the live app | 2026-11-07 |
| [0007](0007-modular-parts-core-layers-and-canvases.md) | Modular parts: core layers, extension roles, shared canvases | 2026-11-07 |
| [0008](0008-superimposing-through-shared-references.md) | Superimposing data goes through shared references | 2026-11-07 |
| [0009](0009-seed-with-best-established-items-in-absolute-units.md) | Seed each dataset with its best-established items, in absolute units | 2026-11-08 |
| [0010](0010-friction-hints-and-opt-in-reporting.md) | Friction hints: local by default, reported only on purpose | 2026-11-08 |
