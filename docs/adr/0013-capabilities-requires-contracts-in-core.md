# 0013. Capabilities, `requires`, and contracts in core

Date: 2026-11-11

Takes up `requires` from ADR 0006. Refines ADR 0007 (Explorer and Inspector are panels; their contracts are core).

## Context

- Some extensions provide content (sources). Others provide abilities that content uses:
  the simulation engine, the 3D canvas, maybe the graph view.
- A kid on a weak laptop should be able to switch off everything dynamic with one switch.
- Explorer and Inspector are panels; someone might build a pure physiology tool without them.
- Measured by reading code (not profiled): an idle engine costs almost nothing (the clock only runs
  while playing). The cost comes from what extensions load and run.

## Decision

1. **Two kinds of extension:** sources (content, math) and capabilities (engine, 3D canvas, graph view).
2. **`requires`:** an extension declares which capabilities and extensions it needs. Turning one off
   turns off, or greys out, everything that requires it.
3. **Contracts stay in core, panels are extensions.** Core keeps selection, hover, the card shape,
   the tree shape, the time channel. Explorer, Inspector, transport bar are panels that render them.
   Turn the Explorer off: clicking the 3D body still selects.
4. **Math lives in source extensions** (e.g. a HumMod extension), never in the engine.
   No math loaded → engine idle, transport hidden.
5. **Lessons split in two files:** the static lesson (text, contents, structure links) and a separate
   lesson → dynamics link file. The second loads only when the engine and the math are on.
6. Explorer and Inspector stay on by default; turning them off is the power-user path.

## Consequences

- Easier: one "no dynamics" switch for weak laptops; graceful absence everywhere; the same mechanism
  covers nerves needing Z-Anatomy meshes.
- Harder: the dependency cascade needs a small resolver in core and clear UI for "off because X is off".
- Blocks point 3 today: core still loads the anatomy tree itself (`entityRegistry.ts`).
