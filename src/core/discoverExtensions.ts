import type { ExtensionManifest } from '../types/engine'

export interface ExtensionModule {
  default?: ExtensionManifest
}

/**
 * Extracts valid ExtensionManifests from a Vite `import.meta.glob` record and orders
 * them deterministically so any extension listed in `requires` is registered first.
 * Folders whose name starts with `_` (e.g. `_draft`) are ignored.
 */
export function resolveDiscoveredExtensions(
  modules: Record<string, ExtensionModule>
): ExtensionManifest[] {
  const byId = new Map<string, ExtensionManifest>()

  for (const [modulePath, mod] of Object.entries(modules)) {
    const segments = modulePath.replace(/\\/g, '/').split('/')
    // Ignore any folder segment starting with `_` (e.g. `_draft`, `datasets/_wip`)
    if (segments.some(seg => seg.startsWith('_'))) continue

    const manifest = mod.default
    if (!manifest || !manifest.id) continue
    byId.set(manifest.id, manifest)
  }

  // Sort alphabetically first for deterministic registration across OSes/filesystems
  const sortedIds = Array.from(byId.keys()).sort((a, b) => a.localeCompare(b))
  const ordered: ExtensionManifest[] = []
  const visited = new Set<string>()
  const visiting = new Set<string>()

  const visit = (id: string) => {
    if (visited.has(id) || visiting.has(id)) return
    const manifest = byId.get(id)
    if (!manifest) return

    visiting.add(id)
    if (manifest.requires) {
      for (const depId of manifest.requires) {
        if (byId.has(depId)) visit(depId)
      }
    }
    visiting.delete(id)
    visited.add(id)
    ordered.push(manifest)
  }

  for (const id of sortedIds) {
    visit(id)
  }

  return ordered
}
