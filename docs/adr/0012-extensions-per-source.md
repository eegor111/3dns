# 0012. Extensions are per source, not per topic

Date: 2026-11-11

Narrows ADR 0007 (extension roles). Canvases and the core layers of 0007 stand.

## Context

- The prototype grouped extensions by topic: knowledge, circuits, connectome, textbook, body-base.
  Topic bundles mix sources and licences, and invite made-up content to fill the topic
  (the textbook "extractions" were hand-written by an AI, labelled as a model cross-check that never ran).
- The textbook reader sat in the main canvas, a place meant for looking, not reading.
- Students need every piece of content traceable to one public source.

## Decision

1. **One extension = one source** (a book, a wiki, a dataset, a published model). Never mixes sources.
   Combinations happen only on screen, through shared keys (structure, topic, variable, time).
2. **What a source can give:**
   - **Inspector card** (required): the most relevant snippet for the selection, hoverable, links out.
   - **Explorer tree** (optional): when its content doesn't map neatly onto structures
     (a textbook's table of contents, lessons wider than anatomy).
   - **Reader panel** (optional, new slot): the full article or lesson, in a side panel.
     The card's "read more" opens it.
3. "Knowledge", "circuits", "connectome" stop being extensions. They are things sources feed into.
4. The main canvas is for looking: 3D, graphs, traces. Reading lives in side panels.
5. Custom bundles across sources are allowed, not made easy. Working for students wins over
   convenience for bundlers.

## Consequences

- Easier: honesty (every snippet has one source), licences per extension, removing a source cleanly.
- Harder: today's topic extensions must be split by source; the reader panel slot needs a host.
- First fix: remove the hand-written textbook data; real content only from a script that fetched the source.
