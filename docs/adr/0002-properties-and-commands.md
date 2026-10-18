- Status: Proposed
- Date: 2026-10-15

## Context

Modules are driven by three callers: the user through the UI, the AI agent, and (later)
scripts, presets and shortcuts. Today each surface talks to a module differently:
settings use `SettingSpec` data, right-click actions use `ModuleCommand`, and most panel
controls (camera views, density presets, display toggles) are hand-written JSX that
calls Zustand stores directly. The agent cannot reach any of it without importing
module stores, which ADR 0001 forbids.

A design pass sorted every adjustable thing into "controls / view options / preferences".
Those words describe **where** a thing is shown and **how long** it lasts, not **what** it
is, so turning them into three APIs would tie the contract to today's layout.

## Decision

1. **Two kinds of thing.** A module exposes only:
   - **Properties**: named, typed values (`camera.fov`). Some are read-only (readouts).
   - **Commands**: named actions with typed parameters (`camera.viewFrom`).
     Precedents: Blender properties + operators, VS Code configuration + commands,
     MCP resources + tools.
2. **Described by schema.** Every property value and command parameter carries a
   schema (type, range, options, unit) that maps 1:1 onto JSON Schema, the format
   LLM tool-calling and MCP use. The UI picks a control from the schema; the agent
   reads the same schema as a tool definition.
3. **Placement is metadata, not API.** The former buckets become tags:
   - `lifetime`: `session` (resets on reload) or `saved`, plus an optional
     user-saveable default (Blender's "save as default").
   - `surfaces`: where the UI offers it (settings window, module panel, toolbar,
     menus, palette). Empty means callable but not shown.
   - `audience`: `user` or `developer` (diagnostics, chunk editing).
4. **One door.** Core keeps a registry of all active modules' properties and commands.
   UI and agent both go through it (`list`, `get`, `set`, `run`); it validates values
   against the schema. Zustand stays each module's private storage behind a `Binding`.
5. **Layout is optional and separate.** A module may describe how its panel and its
   settings page group things, by referring to property and command ids. Without a
   layout, core generates one from the tags.

Draft types and a worked example: vault `3dns_docs/tech/Module API.md`.

## Consequences

- User and agent have the same reach by construction: if the UI can do it, a command
  or property exists, so the agent can do it.
- Moving a value between panel and settings window, or changing whether it is saved,
  is a one-word edit that breaks no caller.
- Logging, validation, undo and agent permissions get one place to live.
- Cost: hand-written panel controls have to be rewritten as properties/commands plus
  layout, module by module. `SettingSpec` and `ModuleCommand` are replaced, so both
  shapes coexist during migration.
- Not yet enforced. A lint rule could later flag panels that call a module store's
  setters directly instead of going through a binding or command.
