# Viewport Visibility Rules

How hover, selection, ghosting and the cutaway decide what each mesh looks like.
Status (2026-11-29): **hover isolate split, dome replaced by ghost fade, pivot/keep-on cutaway anchors** (done). Cut depth and cut test: not yet. Code today: `extensions/capabilities/threejs/EntityRenderer.tsx`.
Builds on the state ladder in the vault's Visual Encoding Spec (Hidden ← Resting → Active → Highlighted).

## Two mechanisms, kept apart

| Mechanism | Trigger | Uses the cut plane? |
| :--- | :--- | :--- |
| **Hover isolate** | Hovering a row in the Explorer (`previewNodeId`), only if some of that entity is drawn (not hidden, not unloaded) | No. Whole meshes ghost |
| **Selection cutaway** | A selection (`selectedNodeId`), or always when "Keep on without a selection" is on | Yes. The only user of the plane |

Hovering in the 3D viewport only highlights (red). It never isolates or cuts.

## Mesh states

| Situation | Selected | Hovered | Everything else |
| :--- | :--- | :--- | :--- |
| Nothing selected, nothing hovered | — | — | Solid, hoverable |
| Nothing selected, Explorer hover | — | Red, solid | Ghosted (whole mesh) |
| Selection | Cyan, solid | — | See "Selection cutaway" |
| Selection + Explorer hover | Cyan, solid | Red | Ghosted (whole mesh) |
| Selection + hover on a cut mesh | Cyan, solid | Red, see-through | Unchanged |

## Selection is immutable

Cyan, solid, never cut, never ghosted, never recolored by hover.
Only deselecting changes it. One priority rule in the renderer enforces this, so it is easy to change later.

## Selection cutaway

Every non-selected mesh is classified against a plane facing the camera:

| Where the mesh is | Result | Hoverable? |
| :--- | :--- | :--- |
| Behind the plane | Solid | Yes |
| In front of the plane | Ghost, fading out as the camera approaches | No (picking passes through) |
| Camera inside its bounds | Hidden | No |

### Settings (all on `extensions/capabilities/threejs/renderStore.ts`, all experimental)

| Setting | Values | What it does |
| :--- | :--- | :--- |
| Plane through | `selection` / `pivot` | Anchor of the plane: the selected object (its bounds, else its centre), or the orbit pivot, so panning moves the cut. With nothing selected it is always the pivot. Rules in `extensions/capabilities/threejs/cutawayAnchor.ts` (built 2026-11-29) |
| Keep on without a selection | on / off | Runs the plane with nothing selected, at the orbit pivot. Ghost fade and the sight cone then have no selection size: ghosts stay fully visible (built 2026-11-29) |
| Cut depth | slider | Where the plane sits on the selection's bounding sphere: near surface → center → far side. Anchored to the selection (`targetBounds`), not the orbit pivot |
| Cut test | `clip` / `centroid` / `edge` | **clip**: per-pixel, the mesh is sliced (today's behavior). **centroid**: whole mesh ghosts when its center is in front. **edge**: whole mesh ghosts as soon as any part reaches the plane |
| X-ray fully visible from / gone at | two sliders (×) | Zoom = camera distance ÷ the distance that frames the selection, so a tonsil and the whole brain behave alike. Ghost opacity ramps to 0 between the two. Equal values = a hard switch. Replaced the old "dome", which hid everything outside a radius sized to the selection |

## Known limits

- `centroid` and `edge` use bounding spheres. Long thin meshes (nerves, vessels) have loose spheres, so `edge` may ghost them early.
- Ghosting the whole body during hover isolate means many transparent meshes at once. Watch frame rate and muddy overlaps.
- Picking on a sliced mesh (`clip`) may miss its visible back half (`<Bvh firstHitOnly>`). Unverified.
