import * as THREE from 'three'
// @ts-ignore - Direct json import via Vite
import paletteSourceRaw from '../../../public/data/anatomy/palette.source.json'
// @ts-ignore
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
  material_overrides: Record<string, any>
}

// Pre-create parsed THREE.Color instances for maximum runtime efficiency
const naturalColors: THREE.Color[] = []
const functionalColors: THREE.Color[] = []
const contrastColors: THREE.Color[] = []
const simplifiedColors: THREE.Color[] = []

const materialsList = Object.values(paletteSource.materials || {})
const maxTag = Math.max(0, ...materialsList.map(m => m.id))

for (let i = 0; i <= maxTag; i++) {
  naturalColors.push(new THREE.Color(0.8, 0.8, 0.8))
  functionalColors.push(new THREE.Color(0.8, 0.8, 0.8))
  contrastColors.push(new THREE.Color(0.8, 0.8, 0.8))
  simplifiedColors.push(new THREE.Color(0.8, 0.8, 0.8))
}

for (const entry of materialsList) {
  const id = entry.id
  if (id <= 0) continue

  // 1. Natural
  const natRgb = entry.natural.slice(0, 3) as [number, number, number]
  const natCol = new THREE.Color(...natRgb)
  naturalColors[id] = natCol

  // 2. Functional: Category key colors on muscles & lobes, natural on everything else
  if (entry.key_kind === 'category' && entry.key) {
    functionalColors[id] = new THREE.Color(...entry.key.slice(0, 3) as [number, number, number])
  } else {
    functionalColors[id] = natCol
  }

  // 3. Contrast: Educational key colors across all structures (including numbered variants)
  if (entry.key) {
    contrastColors[id] = new THREE.Color(...entry.key.slice(0, 3) as [number, number, number])
  } else {
    contrastColors[id] = natCol
  }

  // 4. Simplified: Coarse tissue categories
  const simp = paletteOverrides.simplified_tissues?.[entry.tissue_group]
  if (simp && simp.rgb) {
    simplifiedColors[id] = new THREE.Color(...simp.rgb)
  } else {
    simplifiedColors[id] = natCol
  }
}

/**
 * Returns a direct array mapping tag ID -> THREE.Color for the requested mode.
 */
export function resolveColorArray(
  mode: ColorMode,
  customOverrides?: Record<number, string>
): THREE.Color[] {
  let baseArray: THREE.Color[]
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

  // Clone and apply custom overrides
  const result = [...baseArray]
  for (const [tagStr, hex] of Object.entries(customOverrides)) {
    const tag = Number(tagStr)
    if (tag > 0 && tag <= maxTag) {
      result[tag] = new THREE.Color(hex)
    }
  }
  return result
}

/**
 * Applies the resolved palette color array to a mesh geometry using its _tissue_id attribute.
 * Executes on the CPU in microseconds without draw-call or material rebuilding.
 */
export function applyPaletteToMesh(mesh: THREE.Mesh, colorArray: THREE.Color[]): boolean {
  if (!mesh.geometry) return false

  const tags = (mesh.geometry.attributes._tissue_id || mesh.geometry.attributes._TISSUE_ID) as THREE.BufferAttribute
  const colors = mesh.geometry.attributes.color as THREE.BufferAttribute

  if (!tags || !colors) return false

  let modified = false
  const count = tags.count

  for (let i = 0; i < count; i++) {
    const tag = tags.getX(i)
    const c = colorArray[tag]
    if (c) {
      colors.setXYZ(i, c.r, c.g, c.b)
      modified = true
    }
  }

  if (modified) {
    colors.needsUpdate = true
  }

  return modified
}

export function getPaletteEntryByTag(tagId: number): PaletteEntry | undefined {
  const name = paletteSource.tag_to_name?.[String(tagId)]
  return name ? paletteSource.materials?.[name] : undefined
}

export function getPaletteEntryByName(name: string): PaletteEntry | undefined {
  return paletteSource.materials?.[name]
}

export function getAllPaletteEntries(): PaletteEntry[] {
  return materialsList
}

export function getSimplifiedTissues(): Record<string, SimplifiedTissue> {
  return paletteOverrides.simplified_tissues || {}
}
