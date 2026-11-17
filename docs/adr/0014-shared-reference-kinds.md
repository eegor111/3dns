# 0014. Shared reference kinds: structures, substances, receptors, time, units

Date: 2026-11-11

Extends ADR 0008 (datasets point at shared references, never at each other) and ADR 0011 (own keys,
outside IDs as passports) beyond anatomy.

## Context

- The datasets worth having (SCKAN, EndoNet, HMDB, Guide to Pharmacology, HumMod, OpenStax) describe
  different things: nerves, hormones, concentrations, receptors, equations, text.
- They already share outside IDs: UBERON for anatomy, ChEBI / HMDB / Wikidata for substances,
  HGNC / UniProt for receptors and genes. Their numbers share time and units.
- OpenStax linking (2026-11-11): 2,702 of the book's 3,105 index terms have no key or topic; many are
  substances (hormones, transmitters, ions, nutrients).
- Wanted: combine datasets by programming, without scientific work by hand. Lists must be
  regenerable by anyone, and every correction must leave a record.

## Decision

1. **Five reference kinds**, each a shared hub that datasets map onto once:

   | Kind | Key | Passports | When |
   | :--- | :--- | :--- | :--- |
   | Structures | own readable key (`adrenal-cortex`) | UBERON, FMA, TA2, Wikidata | exists |
   | Substances | own readable key (`cortisol`) | ChEBI, HMDB, Guide to Pharmacology, Wikidata | now |
   | Receptors / genes | own readable key (`glucocorticoid-receptor`) | HGNC, UniProt, Guide to Pharmacology | when the first dataset needs it |
   | Time | seconds | — | exists (engine) |
   | Amounts | SI / UCUM units | — | exists (variables) |

2. Substance and receptor keys follow ADR 0003 / 0011: append-only lists, readable slugs that never
   change, any source can add a key, outside IDs are columns, never the key.
3. Topics (processes, concepts: "baroreceptor reflex") stay topic IDs (Wikidata / MeSH), not keys.
4. **Facts combine freely** through keys (who connects where, what binds what, normal levels).
5. **Models combine only labelled:** wiring one model's output into another's input is a modelling choice,
   so the result is marked "combined by 3DNS" and compared with data where possible (ADR 0009 rule 4).
6. **Every list is built by a script, and every correction is data with a reason.** Scripts follow ADR 0005
   (docstring + `STEP`). Hand corrections live in an overrides file, one entry per quirk:
   what, why, evidence, date. Whatever a script can't resolve goes to its report, never silently dropped.
   Rerunning the script from the sources plus overrides gives the same list.

## Consequences

- Easier: a fact like "cortisol: made in the adrenal cortex, binds the glucocorticoid receptor, expressed
  in the hippocampus, normal blood level X" assembles itself from four datasets; anyone can regenerate
  every list and see every quirk.
- Harder: more key lists to keep; matching each dataset to them (AI-drafted, machine-checked, flagged).
- Debt: `structure_overrides.json` has no reasons per entry yet (rule 6).
- Open: how the Explorer shows non-anatomy trees of substances.
