# Architecture Decision Records

An ADR records **why** a structural decision was made. The **what** lives in the code:
types (`src/types/`) are the contract, lint rules (`eslint-rules/`) enforce it.

## Conventions

- One decision per file: `NNNN-short-title.md`, numbered in order, never renumbered.
- An accepted ADR is never edited except to change its status. To change a decision,
  write a new ADR and mark the old one `Superseded by NNNN`.
- Keep it short. If it needs more than a page, it is probably two decisions.

## Template

```md
# NNNN. Title

- Status: Proposed | Accepted | Superseded by NNNN
- Date: YYYY-MM-DD

## Context
What forces are at play; what problem needs a decision.

## Decision
What we do.

## Consequences
What becomes easier, what becomes harder, what is now enforced and where.
```

## Index

| # | Title | Status |
| :--- | :--- | :--- |
| [0001](0001-microkernel-and-blackboard.md) | Microkernel modules communicating through a blackboard | Accepted |
| [0002](0002-properties-and-commands.md) | Modules expose properties and commands; placement is metadata | Proposed |
