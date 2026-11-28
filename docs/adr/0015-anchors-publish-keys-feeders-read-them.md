# 0015. Anchors publish keys; feeders read them

Date: 2026-11-28

Replaces ADR 0011 point 1 (one key list of my own). Narrows ADR 0014 point 3 (concepts stay topics).
The rest of 0011 and 0014 stands.

## Context

- The code no longer follows 0011 point 1: since 2026-11-25 every bundle keys onto FIPAT IDs
  (`TNA:<uid>`, `TA2:<id>`). That works, and I'm keeping it.
- New datasets bring things FIPAT doesn't have. Yeo's seven networks are one example. Others will
  want articles (Wikipedia) and linked words in lessons (OpenStax) for them.
- A dataset's concept is often its own version: Yeo's "limbic" is orbitofrontal cortex plus temporal
  pole, not the textbook limbic system. A shared topic ID (Wikidata) would claim more than it means.
- Today the Wikipedia bundle loops over FIPAT keys only, and `pipeline/run.py --all` orders bundles
  from a hard-coded list. Nothing new gets covered without editing those scripts.
- Wanted: a contributor adds a dataset without touching anyone else's bundle; one bundle can still
  be removed (licence, replacement by a university) without breaking the others.

## Decision

1. **Anchors and feeders are roles of outputs, not kinds of dataset.**
   An output that others point at is an anchor (FIPAT's key list, Yeo's network list).
   An output that points at others is a feeder (Wikipedia articles, OpenStax mentions, Yeo's
   region shares). One bundle can be both. Neither role is labelled in the UI.
2. **An anchor publishes one key file:** key, label, kind, and passports (outside IDs such as
   Wikidata, each with a match grade: exact / close / broader / approximate). Its trees, names and
   cards are separate outputs (0011 point 5: key list ≠ tree).
3. **Each anchor owns its prefix.** Keys are readable, append-only, never change once published:
   `TNA:`, `TA2:`, `yeo7:default-mode`. A different version of a dataset gets a different prefix
   (`yeo17:`).
4. **Feeders read every published key file.** No files per pair of datasets. Adding an anchor
   needs no change in any feeder; the feeder's next run covers more.
5. **Corrections about a pair live with the feeder** ("for `yeo7:limbic` use this article"), in its
   overrides file, one entry per quirk with a reason (0014 point 6).
6. **Build order comes from each bundle's `DATASET.md` Requires section,** not a list in the runner.
   Scripts stay runnable on their own from the repo root; the runner is a convenience.
7. **The live app is unchanged:** no imports between extensions; they meet through keys on the
   blackboard (0001, 0008).

Rejected options:
- **One key list of my own** (0011 point 1). One owner for every concept; FIPAT already is a
  public, curated list for anatomy.
- **Concepts as topic IDs** (0014 point 3) where a dataset defines its own version. Topics stay for
  concepts nobody defines more precisely (processes, "baroreceptor reflex").
- **Append files per pair** (yeo → wikipedia, yeo → openstax). Grow N × M, and make one dataset's
  contributor responsible for another's matching.

## Consequences

- Easier: a new dataset appears in every feeder at its next run; removing a bundle removes its keys
  and the rows that point at them, nothing else.
- Harder: feeders must loop over many key files and their kinds; build order matters more.
- To do: Wikipedia and OpenStax read published key files instead of FIPAT trees only; `run.py`
  reads Requires; Yeo publishes `yeo7:` keys.
- Open, decided when Yeo publishes the first file and Wikipedia reads it: the key file's exact shape,
  name and location; whether the topic registry merges into this.
