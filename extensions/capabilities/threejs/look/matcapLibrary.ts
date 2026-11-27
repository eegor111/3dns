/**
 * MatCap library helpers (drei-assets / emmelleppi matcaps).
 * Note: upstream matcaps.json maps numeric string IDs ("0".."640") to 4-color hex hashes
 * rather than human names; we provide friendly labels for curated anatomy presets and
 * render real 64px sphere thumbnails in the browser window.
 */

export const MATCAP_LIST_URL = 'https://cdn.jsdelivr.net/gh/pmndrs/drei-assets@master/matcaps.json'
const MATCAP_COMMIT = 'https://rawcdn.githack.com/emmelleppi/matcaps/9b36ccaaf0a24881a39062d05566c9e92be4aa0d'

export interface CuratedMatcapMeta {
  id: number
  label: string
}

/** Starter curated matcaps tuned for anatomical readability (neutral + classic) */
export const DEFAULT_CURATED_MATCAPS: readonly CuratedMatcapMeta[] = [
  { id: 79, label: 'Studio Contrast (#79)' },
  { id: 615, label: 'Neutral Clay (#615)' },
  { id: 334, label: 'Soft Satin (#334)' },
  { id: 48, label: 'Glossy Studio (#48)' },
  { id: 119, label: 'Matte Graphite (#119)' },
  { id: 64, label: 'Classic Cool (#64)' }
]

export const DEFAULT_CURATED_MATCAP_IDS: number[] = DEFAULT_CURATED_MATCAPS.map(m => m.id)

const CURATED_LABELS = new Map<number, string>(DEFAULT_CURATED_MATCAPS.map(m => [m.id, m.label]))

export function getMatcapLabel(id: number): string {
  return CURATED_LABELS.get(id) ?? `MatCap #${id}`
}

export function getMatcapFullUrl(hash: string): string {
  return `${MATCAP_COMMIT}/1024/${hash}.png`
}

export function getMatcapThumbUrl(hash: string): string {
  return `${MATCAP_COMMIT}/64/${hash}-64px.png`
}

/** True when all 4 dominant hex swatches in a matcap hash are near-greyscale (won't tint tissue colors) */
export function isNeutralMatcapHash(hash: string): boolean {
  const parts = hash.split('_')
  if (parts.length === 0) return false
  for (const hex of parts) {
    if (hex.length < 6) continue
    const r = parseInt(hex.slice(0, 2), 16)
    const g = parseInt(hex.slice(2, 4), 16)
    const b = parseInt(hex.slice(4, 6), 16)
    if (Math.max(r, g, b) - Math.min(r, g, b) > 22) return false
  }
  return true
}

let matcapListPromise: Promise<Record<string, string>> | null = null

export function loadMatcapList(): Promise<Record<string, string>> {
  if (!matcapListPromise) {
    matcapListPromise = fetch(MATCAP_LIST_URL)
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.json() as Promise<Record<string, string>>
      })
      .catch(() => {
        matcapListPromise = null
        return {}
      })
  }
  return matcapListPromise
}
