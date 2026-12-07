# SCKAN · Methods

<!--
What we did with the source. The source as it is lives in DATASET.md.
Counts live in reports/build_report.json.
-->

## Technical

### Pipeline at a glance

1. `fetch.py`: downloads the pinned release zip into `.temp/source_cache/sckan/<tag>/` (not
   committed), keeps `npo-merged.ttl` and `sparc-community-terms.ttl`, checks SHA-256 fingerprints,
   copies the licence into `sources/`.
2. `build.py`: parses both files with `rdflib`, keeps SCKAN's own populations, writes keys,
   statements and InterLex passports, and a coverage report.

### Outputs

- `public/data/sckan/keys.json`: one key per population (`en`, `set`, `species`, `route`, `refs`)
  and per InterLex place SCKAN uses (`en`, `def`). `curie_map` says how short IDs expand.
- `public/data/sckan/statements.tsv`: one fact per row, columns as in `docs/BUNDLES.md` §5;
  `knowledge_level = assertion` for population facts, `definition` for "is part of".
- `bundles/sckan/maps/passports.sssom.tsv`: `ILX · skos:broadMatch · UBERON` (CC0).
- `bundles/sckan/reports/build_report.json`: counts, species, mesh reach, skipped OWL shapes.

### Rebuild

```
pip install -r pipeline/requirements.txt
python bundles/sckan/scripts/fetch.py
python bundles/sckan/scripts/build.py
python pipeline/crosswalk.py        # picks up the new passports
python pipeline/methods.py sckan
```

## Scientific

### Populations are keys, not links

A population is not one A → B link. It gets its own key, and every fact about it is one 1-hop
statement (ADR 0018). Nothing is flattened into "region connects to region".

### Route order lives on the key

The route tree (`neuronPartialOrder`) is the population's shape, not a separate claim, so it is
stored on the population's key as nested `[places, [children]]`. An empty `places` list is a start
in several places at once.

### Verbs

The predicate keeps SCKAN's own verb (`ilxtr:hasSomaLocatedIn`, …). Mapping them to Relation
Ontology verbs is Core's shared relations list, not this bundle's job.

### "Part of X" places

Where SCKAN says "soma in (part of X)", the statement points at X. The wording "part of" is kept in
SCKAN's original definition, not in our row.

### InterLex places

- `subClassOf UBERON:x` → passport `skos:broadMatch` (the ILX place is a narrower kind). Never merged
  into a crosswalk cluster (ADR 0020); 3D falls back to the broader structure, labelled as such.
- `is part of UBERON:x` → statement `BFO:0000050`, so roll-ups follow real part-of links.
- No link → the place is shown as text only.

### Species

All species are kept; each population says which ones (`hasInstanceInTaxon`). The app decides what to
show. Populations without a species tag are kept and reported.

## UI/UX

### Added: Inspector card "SCKAN" (2026-12-06, first cut)

- For the selected structure: groups of nerve cells whose fibres end, sense, start (cell bodies),
  receive input or pass through there. Also finds SCKAN's finer places inside it: InterLex places that
  are a kind of it, and parts of it from other running sources' "part of" statements (UBERON, FMA).
- Each group gets a plain title that follows the signal ("From X to Y", "Senses X, reports to Y"),
  its system (sympathetic / parasympathetic, before / after the relay) and species. Human first.
- Hover lights the whole route; click keeps it lit and lists its stops (hover / click each).
- ApiNATOMY "simple" types are hidden in favour of the detailed model of the same name (`summaryOf`).
- Not yet: order of the "via" stops (the route tree is on the key), Explorer browse view, side panel.
