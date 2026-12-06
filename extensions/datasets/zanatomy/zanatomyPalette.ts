import type { EntitySurfaceKind, RgbTuple } from '@core/types'
import paletteSourceRaw from '../../../public/data/anatomy/palette.source.json'
// Hand-made corrections are a pipeline input of the Z-Anatomy bundle; Vite bundles them into the JS
import paletteOverridesRaw from '../../../bundles/zanatomy/inputs/palette.overrides.json'

export type ColorMode = 'natural' | 'functional' | 'contrast' | 'simplified' | 'custom'

export interface PaletteEntry {
  id: number
  name: string
  base_class: string
  tissue_group: string
  natural: [number, number, number, number]
  natural_hex: string
  key: [number, number, number, number] | null
  key_hex: string | null
  key_kind: 'category' | 'contrast' | null
  alpha: number
  notes?: string[]
}

export interface SimplifiedTissue {
  label: string
  color: string
  rgb: [number, number, number]
}

const paletteSource = paletteSourceRaw as unknown as {
  materials: Record<string, PaletteEntry>
  tag_to_name: Record<string, string>
  name_to_tag: Record<string, number>
}

/** One hand-made correction of a source material, with the reason in `note` */
interface MaterialOverride {
  note: string
  /** Replaces the material's natural colour */
  natural_hex_override?: string | null
  /** Replaces the material's key colour (functional / contrast palettes) */
  key_hex_override?: string | null
  /** Not applied yet: needs a per-system palette */
  context_tissue_override?: Record<string, string>
}

export const paletteOverrides = paletteOverridesRaw as unknown as {
  simplified_tissues: Record<string, SimplifiedTissue>
  material_overrides: Record<string, MaterialOverride>
  entity_surfaces?: { note: string; surfaces: Record<string, EntitySurfaceKind> }
}

const overrideFor = (name: string): MaterialOverride | undefined => paletteOverrides.material_overrides?.[name]

const DEFAULT_RGB: RgbTuple = [0.8, 0.8, 0.8]

const naturalColors: RgbTuple[] = []
const functionalColors: RgbTuple[] = []
const contrastColors: RgbTuple[] = []
const simplifiedColors: RgbTuple[] = []

const materialsList = Object.values(paletteSource.materials || {})
const maxTag = Math.max(0, ...materialsList.map(m => m.id))

for (let i = 0; i <= maxTag; i++) {
  naturalColors.push(DEFAULT_RGB)
  functionalColors.push(DEFAULT_RGB)
  contrastColors.push(DEFAULT_RGB)
  simplifiedColors.push(DEFAULT_RGB)
}

for (const entry of materialsList) {
  const id = entry.id
  if (id <= 0) continue

  // Hand-made corrections (with reasons) live in palette.overrides.json, never in code
  const override = overrideFor(entry.name)
  const natCol: RgbTuple =
    (override?.natural_hex_override && hexToLinearRgb(override.natural_hex_override)) ||
    [entry.natural[0], entry.natural[1], entry.natural[2]]
  naturalColors[id] = natCol

  const keyCol: RgbTuple | null =
    (override?.key_hex_override && hexToLinearRgb(override.key_hex_override)) ||
    (entry.key ? [entry.key[0], entry.key[1], entry.key[2]] : null)

  functionalColors[id] = entry.key_kind === 'category' && keyCol ? keyCol : natCol
  contrastColors[id] = keyCol ?? natCol

  const simp = paletteOverrides.simplified_tissues?.[entry.tissue_group]
  if (simp && simp.rgb) {
    simplifiedColors[id] = [simp.rgb[0], simp.rgb[1], simp.rgb[2]]
  } else {
    simplifiedColors[id] = natCol
  }
}

function srgbChannelToLinear(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
}

function hexToLinearRgb(hex: string): RgbTuple | null {
  const clean = hex.replace(/^#/, '')
  if (clean.length !== 6) return null
  const num = Number.parseInt(clean, 16)
  if (Number.isNaN(num)) return null
  return [
    srgbChannelToLinear(((num >> 16) & 255) / 255),
    srgbChannelToLinear(((num >> 8) & 255) / 255),
    srgbChannelToLinear((num & 255) / 255)
  ]
}

/**
 * Returns a tag-indexed RGB array (0..1 linear values) for the requested Z-Anatomy color mode.
 * Pure data — zero Three.js dependency.
 */
export function resolveZAnatomyPalette(
  mode: ColorMode,
  customOverrides?: Record<number, string>
): ReadonlyArray<RgbTuple> {
  let baseArray: ReadonlyArray<RgbTuple>
  switch (mode) {
    case 'functional':
      baseArray = functionalColors
      break
    case 'contrast':
      baseArray = contrastColors
      break
    case 'simplified':
      baseArray = simplifiedColors
      break
    case 'natural':
    default:
      baseArray = naturalColors
      break
  }

  if (!customOverrides || Object.keys(customOverrides).length === 0) {
    return baseArray
  }

  const result = [...baseArray]
  for (const [tagStr, hex] of Object.entries(customOverrides)) {
    const tag = Number(tagStr)
    const rgb = hexToLinearRgb(hex)
    if (rgb && tag > 0 && tag <= maxTag) {
      result[tag] = rgb
    }
  }
  return result
}

/** Per-entity surface hints (see `entity_surfaces` in palette.overrides.json) */
export const zanatomyEntitySurfaces: Record<string, EntitySurfaceKind> =
  paletteOverrides.entity_surfaces?.surfaces ?? {}
