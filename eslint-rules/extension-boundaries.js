/**
 * Enforces the Core + Extensions architecture (see docs/ARCHITECTURE.md).
 *
 *   src/main.tsx                          composition root: may discover extensions
 *   src/**                                core: may never import from extensions/
 *   extensions/<name>/**                  an extension: may import its own folder, npm packages,
 *   extensions/<group>/<name>/**          or the public @core API — never another extension and
 *                                         never private src/ internals via relative paths.
 *                                         Recognised groups: capabilities/, datasets/.
 */
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SRC = path.join(ROOT, 'src')
const EXTENSIONS = path.join(ROOT, 'extensions')
const COMPOSITION_ROOTS = new Set(['main.tsx', 'main.ts'])
const EXTENSION_GROUPS = new Set(['capabilities', 'datasets'])

/** 'root' | 'core' | 'extension:<name>' | null (outside src & extensions) */
function ownerOf(absPath) {
  const relSrc = path.relative(SRC, absPath)
  if (!relSrc.startsWith('..') && !path.isAbsolute(relSrc)) {
    const parts = relSrc.split(path.sep)
    if (parts.length === 1 && COMPOSITION_ROOTS.has(parts[0])) return 'root'
    return 'core'
  }

  const relExt = path.relative(EXTENSIONS, absPath)
  if (!relExt.startsWith('..') && !path.isAbsolute(relExt)) {
    const parts = relExt.split(path.sep)
    if (EXTENSION_GROUPS.has(parts[0]) && parts.length > 2) {
      return `extension:${parts[0]}/${parts[1]}`
    }
    if (parts.length > 1) return `extension:${parts[0]}`
  }

  return null
}

export default {
  meta: {
    type: 'problem',
    docs: {
      description: 'Core may not import extensions; extensions may not import each other or private src/ internals.'
    },
    schema: [],
    messages: {
      coreImportsExtension:
        "Core file imports extension '{{target}}'. Core must stay extension-agnostic: read shared state from the blackboard (src/store) or let the extension contribute it through its ExtensionManifest.",
      crossExtension:
        "Extension '{{from}}' imports extension '{{target}}'. Extensions communicate only through the blackboard (@core/store).",
      extensionPrivateCore:
        "Extension '{{from}}' imports private core path '{{source}}'. Import from '@core/types', '@core/store', or '@core/ui' instead."
    }
  },
  create(context) {
    const filename = context.filename
    const from = ownerOf(filename)
    if (!from || from === 'root') return {}

    function check(node, source) {
      if (typeof source !== 'string' || !source.startsWith('.')) return
      const target = ownerOf(path.resolve(path.dirname(filename), source))
      if (!target || target === from) return

      if (from === 'core' && target.startsWith('extension:')) {
        context.report({
          node,
          messageId: 'coreImportsExtension',
          data: { target: target.slice('extension:'.length) }
        })
      } else if (from.startsWith('extension:') && target.startsWith('extension:')) {
        context.report({
          node,
          messageId: 'crossExtension',
          data: {
            from: from.slice('extension:'.length),
            target: target.slice('extension:'.length)
          }
        })
      } else if (from.startsWith('extension:') && (target === 'core' || target === 'root')) {
        context.report({
          node,
          messageId: 'extensionPrivateCore',
          data: {
            from: from.slice('extension:'.length),
            source
          }
        })
      }
    }

    return {
      ImportDeclaration: (n) => check(n.source, n.source.value),
      ExportNamedDeclaration: (n) => n.source && check(n.source, n.source.value),
      ExportAllDeclaration: (n) => n.source && check(n.source, n.source.value),
      ImportExpression: (n) => n.source.type === 'Literal' && check(n.source, n.source.value)
    }
  }
}
