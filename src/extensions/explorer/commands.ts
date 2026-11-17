import { Crosshair, MousePointerClick, ChevronsUpDown, ChevronsDownUp, Focus } from 'lucide-react'
import type { ExtensionCommand } from '../../types/engine'
import { ViewIcon, ViewOffIcon } from '../../components/icons/ViewIcon'
import {
  selectEntity,
  frameEntity,
  toggleEntityVisibility,
  soloEntity,
  unsolo,
  expandBranch,
  collapseBranch,
  isEntityHidden,
  isSoloTarget,
  canToggleEntityVisibility,
  entityHasChildren,
  entityHasBounds
} from './explorerActions'

type Ctx = { entityId?: string | null } | undefined
const idOf = (ctx: Ctx) => ctx?.entityId ?? null

export const explorerCommands: ExtensionCommand[] = [
  {
    id: 'explorer.select',
    label: 'Select',
    icon: MousePointerClick,
    category: 'navigate',
    contexts: ['entity-context-menu'],
    execute: (ctx) => selectEntity(idOf(ctx))
  },
  {
    id: 'explorer.frame',
    label: 'Frame in view',
    icon: Crosshair,
    category: 'navigate',
    contexts: ['entity-context-menu'],
    isEnabled: (ctx) => entityHasBounds(idOf(ctx)),
    execute: (ctx) => frameEntity(idOf(ctx))
  },
  {
    id: 'explorer.hide',
    label: 'Hide',
    icon: ViewOffIcon,
    category: 'visibility',
    contexts: ['entity-context-menu'],
    isVisible: (ctx) => !isEntityHidden(idOf(ctx)),
    isEnabled: (ctx) => canToggleEntityVisibility(idOf(ctx)),
    execute: (ctx) => toggleEntityVisibility(idOf(ctx))
  },
  {
    id: 'explorer.show',
    label: 'Show',
    icon: ViewIcon,
    category: 'visibility',
    contexts: ['entity-context-menu'],
    isVisible: (ctx) => isEntityHidden(idOf(ctx)),
    isEnabled: (ctx) => canToggleEntityVisibility(idOf(ctx)),
    execute: (ctx) => toggleEntityVisibility(idOf(ctx))
  },
  {
    id: 'explorer.solo',
    label: 'Solo',
    icon: Focus,
    category: 'visibility',
    contexts: ['entity-context-menu'],
    isVisible: (ctx) => !isSoloTarget(idOf(ctx)),
    execute: (ctx) => soloEntity(idOf(ctx))
  },
  {
    id: 'explorer.unsolo',
    label: 'Unsolo',
    icon: Focus,
    category: 'visibility',
    contexts: ['entity-context-menu'],
    isVisible: (ctx) => isSoloTarget(idOf(ctx)),
    execute: () => unsolo()
  },
  {
    id: 'explorer.expand-branch',
    label: 'Expand branch',
    icon: ChevronsUpDown,
    category: 'tree',
    contexts: ['entity-context-menu'],
    isVisible: (ctx) => entityHasChildren(idOf(ctx)),
    execute: (ctx) => expandBranch(idOf(ctx))
  },
  {
    id: 'explorer.collapse-branch',
    label: 'Collapse branch',
    icon: ChevronsDownUp,
    category: 'tree',
    contexts: ['entity-context-menu'],
    isVisible: (ctx) => entityHasChildren(idOf(ctx)),
    execute: (ctx) => collapseBranch(idOf(ctx))
  }
]
