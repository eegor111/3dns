# 0010. Friction hints: local by default, reported only on purpose

Date: 2026-11-08

## Context

- **Where people struggle is the most useful design data there is**, and the app can notice it:
  rage clicks, rapid toggling, dead clicks (single-click on a row that needs a double-click),
  long hovering with no selection, searches with no results, wild camera spins after selecting.
- **Lag looks the same as confusion.** On a weak PC, frantic clicking often means the app is
  slow, not that the person is lost.
- **Many users are children.** Data protection rules for children's data are strict (COPPA in
  the US, GDPR in the EU); an open project that wants expert contributors can't quietly watch
  its users either.
- **VISION open question 8** asks for a friction log ("wanted X, did Y, hard because Z").
- **Controls and commands are registered with IDs** (ADR 0002), so "where" is precise for free.

## Decision

1. **A core friction detector** watches interaction patterns. Hints are data contributed by
   extensions: pattern, place (registry ID), message, help link (into the ADR 0005 docs).
2. **Hints help with the app, not comment on the person.** "This doesn't seem to be doing what
   you expect: double-click to select" rather than "you ok? slow down". Small, near the spot,
   never modal; each at most once per session; "don't show again"; can be switched off. No
   guessing at how someone feels.
3. **Lag check first:** if frame time is bad while clicks pile up, the hint offers light mode
   (hide instead of ghost, lower detail), not instructions.
4. **What is gathered, by audience:**

   | Audience | Gathered | Goes |
   | :--- | :--- | :--- |
   | Maintainer, testers, experts (dev build) | full friction log: pattern, place, context, optional note | local file, exported and sent by hand |
   | Everyone, default | hint counters: fired, followed, dismissed | stays on the device |
   | Everyone, opt-in | "send this snag": shows exactly what is sent first; no IDs, no free text from children | the project's server or issue tracker |
   | Never | silent remote telemetry | — |

5. **A public "what we collect" page** lists every field; the counters are visible in Settings.
6. **Reading the data:** hotspots ranked by place; a hint that is followed works; a hint that is
   dismissed again and again means the UI needs changing, not a better hint.

Rejected options:
- **Silent telemetry.** Breaks trust, and children's data rules make it a liability.
- **Local only, forever.** Loses the most useful design data; the opt-in path keeps consent explicit.
- **Wellbeing checks** ("you ok?" with a support link). Mouse patterns are a poor guess at how
  someone feels, and an anatomy app guessing can feel intrusive.

## Consequences

- Easier: friction found where it happens, including the maintainer's own (the friction log
  from VISION Q8); hints get measured, not guessed.
- Harder: a hint per pattern is hand-written work; the opt-in path needs somewhere to receive
  reports; the "what we collect" page must stay exact.
- Before anything leaves a device: check the legal requirements for children's data. Not done.
- Smallest version: rage-click detection + the lag check, two or three hand-written hints,
  counters local only.
