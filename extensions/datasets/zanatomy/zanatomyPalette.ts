import type { RgbTuple } from '@core/types'
import paletteSourceRaw from '../../../public/data/anatomy/palette.source.json'
import paletteOverridesRaw from '../../../public/data/anatomy/palette.overrides.json'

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

const paletteOverrides = paletteOverridesRaw as unknown as {
  simplified_tissues: Record<string, SimplifiedTissue>
  material_overrides: Record<string, unknown>
}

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

  // Iris in Z-Anatomy's source palette is near-black (#231111); lift to light blue so it reads clearly behind the clear cornea
  const natCol: RgbTuple = entry.name === 'Iris'
    ? (hexToLinearRgb('#74b4dc') ?? [entry.natural[0], entry.natural[1], entry.natural[2]])
    : [entry.natural[0], entry.natural[1], entry.natural[2]]
  naturalColors[id] = natCol

  if (entry.key_kind === 'category' && entry.key) {
    functionalColors[id] = [entry.key[0], entry.key[1], entry.key[2]]
  } else {
    functionalColors[id] = natCol
  }

  if (entry.key) {
    contrastColors[id] = [entry.key[0], entry.key[1], entry.key[2]]
  } else {
    contrastColors[id] = natCol
  }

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
