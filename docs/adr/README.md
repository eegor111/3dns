# Architecture Decision Records

An ADR records **why** I made a structural decision, as I saw it at the time.
The **what** lives in the code: types (`src/types/`) are the contract, lint rules
(`eslint-rules/`) enforce it.

## Conventions

- One decision per file: `NNNN-short-title.md`, numbered in order, never renumbered.
- **Never edited.** A record of my thinking at the time, so I can trace back why I decided something.
- **Ignored freely.** Not a commandment. When my thinking changes, I write a new record; the newer one wins.
- No status field. Older records may still have one, and may use older words (module = extension).
- **Where to read the current state:** `docs/ARCHITECTURE.md` (edited freely, always current). ADRs are only for "why".
- The index below is not an ADR and may be edited: its last column says which later records narrow or replace an earlier one.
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

| # | Title | Date | Narrowed / replaced by |
| :--- | :--- | :--- | :--- |
| [0001](0001-microkernel-and-blackboard.md) | Microkernel modules communicating through a blackboard | 2026-10-14 | |
| [0002](0002-properties-and-commands.md) | Modules expose properties and commands; placement is metadata | 2026-10-15 | |
| [0003](0003-structures-as-hub.md) | Structures are the hub; data files split by who writes them | 2026-11-07 | 0011 (where keys come from) |
| [0004](0004-licences-for-pooled-contributions.md) | Licences chosen for pooled expert contributions | 2026-11-07 | 0019 (MIT picked; per-bundle dataset licences) |
| [0005](0005-self-documenting-pipeline-steps.md) | Pipeline steps document themselves | 2026-11-07 | |
| [0006](0006-datasets-are-bundles.md) | Datasets are bundles; pre-production is split from the live app | 2026-11-07 | 0013 (`requires`) |
| [0007](0007-modular-parts-core-layers-and-canvases.md) | Modular parts: core layers, extension roles, shared canvases | 2026-11-07 | 0012 (roles), 0013 (panels vs contracts), 0016 (point 7: loops come from datasets) |
| [0008](0008-superimposing-through-shared-references.md) | Superimposing data goes through shared references | 2026-11-07 | 0014 (more reference kinds) |
| [0009](0009-seed-with-best-established-items-in-absolute-units.md) | Seed each dataset with its best-established items, in absolute units | 2026-11-08 | |
| [0010](0010-friction-hints-and-opt-in-reporting.md) | Friction hints: local by default, reported only on purpose | 2026-11-08 | |
| [0011](0011-keys-belong-to-no-model.md) | Keys belong to no model; trees and meshes attach to them | 2026-11-11 | 0015 (point 1: anchors own their keys), 0017 (point 5: which trees) |
| [0012](0012-extensions-per-source.md) | Extensions are per source, not per topic | 2026-11-11 | |
| [0013](0013-capabilities-requires-contracts-in-core.md) | Capabilities, `requires`, and contracts in core | 2026-11-11 | |
| [0014](0014-shared-reference-kinds.md) | Shared reference kinds: structures, substances, receptors, time, units | 2026-11-11 | 0015 (point 3: own versions of concepts get keys) |
| [0015](0015-anchors-publish-keys-feeders-read-them.md) | Anchors publish keys; feeders read them | 2026-11-28 | 0020 (Core crosswalk joins native IDs) |
| [0016](0016-links-between-keys.md) | Links between keys | 2026-11-29 | 0018 (named `statements`, qualifiers, 1-hop rule) |
| [0017](0017-fipat-is-the-dictionary-ontologies-give-structure.md) | FIPAT is the dictionary; ontologies give structure | 2026-11-29 | 0020 (point 2: native IDs kept, resolved at runtime) |
| [0018](0018-statements-and-qualifiers.md) | Statements and qualifiers | 2026-11-30 | |
| [0019](0019-mit-core-and-per-bundle-licences.md) | MIT code and per-bundle dataset licences | 2026-11-30 | |
| [0020](0020-core-crosswalk-and-native-ids.md) | Core crosswalk and native IDs | 2026-12-02 | |
