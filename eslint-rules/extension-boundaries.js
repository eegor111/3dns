/**
 * Enforces the Core + Extensions architecture (see docs/ARCHITECTURE.md).
 *
 *   src/main.tsx               composition root: may import anything
 *   src/extensions/<name>/**   an extension: may import core and its own folder, never another extension
 *   everything else in src     core: may never import from src/extensions
 *
 * Relative imports are resolved to real paths, so a file in extensions/x/utils/
 * importing '../xStore' is correctly recognised as its own extension.
 */
import path from 'node:path'

const SRC = path.resolve(import.meta.dirname, '..', 'src')
const COMPOSITION_ROOTS = new Set(['main.tsx', 'main.ts'])

/** 'root' | 'core' | 'extension:<name>' | null (outside src) */
function ownerOf(absPath) {
  const rel = path.relative(SRC, absPath)
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null
  const parts = rel.split(path.sep)
  if (parts.length === 1 && COMPOSITION_ROOTS.has(parts[0])) return 'root'
  if (parts[0] === 'extensions' && parts.length > 1) return `extension:${parts[1]}`
  return 'core'
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Core may not import extensions; extensions may not import each other.' },
    schema: [],
    messages: {
      coreImportsExtension:
        "Core file imports extension '{{target}}'. Core must stay extension-agnostic: read shared state from the blackboard (src/store) or let the extension contribute it through its ExtensionManifest.",
      crossExtension:
        "Extension '{{from}}' imports extension '{{target}}'. Extensions communicate only through the blackboard (src/store)."
    }
  },
  create(context) {
    const filename = context.filename
    const from = ownerOf(filename)
    if (!from || from === 'root') return {}

    function check(node, source) {
      if (typeof source !== 'string' || !source.startsWith('.')) return
      const target = ownerOf(path.resolve(path.dirname(filename), source))
      if (!target || !target.startsWith('extension:') || target === from) return
      const targetName = target.slice('extension:'.length)
      if (from === 'core') {
        context.report({ node, messageId: 'coreImportsExtension', data: { target: targetName } })
      } else {
        context.report({ node, messageId: 'crossExtension', data: { from: from.slice('extension:'.length), target: targetName } })
      }
    }

    return {
      ImportDeclaration: (n) => check(n.source, n.source.value),
      ExportNamedDeclaration: (n) => n.source && check(n.source, n.source.value),
      ExportAllDeclaration: (n) => check(n.source, n.source.value),
      ImportExpression: (n) => n.source.type === 'Literal' && check(n.source, n.source.value)
    }
  }
}
