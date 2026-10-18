/**
 * Enforces the Core + Modules architecture (see modules.md).
 *
 *   src/main.tsx            composition root: may import anything
 *   src/modules/<name>/**   a module: may import core and its own folder, never another module
 *   everything else in src  core: may never import from src/modules
 *
 * Relative imports are resolved to real paths, so a file in modules/x/utils/
 * importing '../xStore' is correctly recognised as its own module.
 */
import path from 'node:path'

const SRC = path.resolve(import.meta.dirname, '..', 'src')
const COMPOSITION_ROOTS = new Set(['main.tsx', 'main.ts'])

/** 'root' | 'core' | 'module:<name>' | null (outside src) */
function ownerOf(absPath) {
  const rel = path.relative(SRC, absPath)
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null
  const parts = rel.split(path.sep)
  if (parts.length === 1 && COMPOSITION_ROOTS.has(parts[0])) return 'root'
  if (parts[0] === 'modules' && parts.length > 1) return `module:${parts[1]}`
  return 'core'
}

export default {
  meta: {
    type: 'problem',
    docs: { description: 'Core may not import modules; modules may not import each other.' },
    schema: [],
    messages: {
      coreImportsModule:
        "Core file imports module '{{target}}'. Core must stay module-agnostic: read shared state from the blackboard (src/store) or let the module contribute it through its AppModule manifest.",
      crossModule:
        "Module '{{from}}' imports module '{{target}}'. Modules communicate only through the blackboard (src/store)."
    }
  },
  create(context) {
    const filename = context.filename
    const from = ownerOf(filename)
    if (!from || from === 'root') return {}

    function check(node, source) {
      if (typeof source !== 'string' || !source.startsWith('.')) return
      const target = ownerOf(path.resolve(path.dirname(filename), source))
      if (!target || !target.startsWith('module:') || target === from) return
      const targetName = target.slice('module:'.length)
      if (from === 'core') {
        context.report({ node, messageId: 'coreImportsModule', data: { target: targetName } })
      } else {
        context.report({ node, messageId: 'crossModule', data: { from: from.slice('module:'.length), target: targetName } })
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
