/**
 * MatCaps shipped with the app (public/matcaps/, licences in public/matcaps/LICENSE.md).
 * All local and neutral grey: they work offline and never tint tissue colours.
 * No online library: its images had no licence and its host was unreliable.
 */

export interface MatcapMeta {
  id: number
  label: string
  url: string
}

const base = `${import.meta.env.BASE_URL}matcaps/`

/** 3DNS's own matcap, drawn by code. The default. */
export const BUILTIN_MATCAP_ID = -1
export const BUILTIN_MATCAP_URL = `${base}3dns-studio.png`

export const MATCAPS: readonly MatcapMeta[] = [
  { id: BUILTIN_MATCAP_ID, label: '3DNS Studio', url: BUILTIN_MATCAP_URL },
  { id: -2, label: 'Blender Basic', url: `${base}blender-basic.jpg` },
  { id: -3, label: 'Blender Side', url: `${base}blender-side.jpg` },
  { id: -4, label: 'Blender Dark', url: `${base}blender-dark.jpg` }
]

const BY_ID = new Map(MATCAPS.map(m => [m.id, m]))

/** The matcap for an id; unknown ids (e.g. old saved settings) fall back to the built-in one */
export function getMatcap(id: number): MatcapMeta {
  return BY_ID.get(id) ?? MATCAPS[0]
}

export function isKnownMatcap(id: number): boolean {
  return BY_ID.has(id)
}
