/**
 * Public blackboard, registries, and store helpers exposed by Core (`@core/store`).
 * Pure TypeScript — safe for zero-React extensions to import.
 */
export { useStore, hoverEntity, subscribeToTick, subscribeToStep } from '../store/useStore'
export { useLayoutStore } from '../store/layoutStore'
export { useUIStateStore, usePersistedState } from '../store/uiStateStore'
export { useExtensionStore, useActiveExtensions, useMissingRequirements } from '../store/extensionStore'
export { useThemeStore } from '../theme/themeStore'
export { bind, read } from '../store/bind'

export {
  useTopicRegistry,
  normalizeTopicId,
  parseTopicId,
  topicsMatch,
  extractTopicIds,
  sourcesShareTopic,
  getSharedTopicIds,
  getSourcesForTopic,
  findRelatedSources,
  getAllTopicSources,
  useSourcesForTopic
} from '../store/topicRegistry'

export { useFlagRegistry } from '../store/flagRegistry'

export {
  registerVariable,
  unregisterVariablesForExtension,
  getVariable,
  hasVariable,
  getAllVariables,
  getSimValue,
  setSimValue,
  getSimSnapshot,
  useSimValue,
  useSimSnapshot
} from '../store/variableRegistry'

export {
  registerBinding,
  unregisterBinding,
  unregisterBindingsForExtension,
  getBinding,
  getAllBindings,
  getBindingsForStructure,
  getBindingsForVariable,
  subscribeToBindings
} from '../store/bindingRegistry'

export {
  registerModel,
  unregisterModel,
  unregisterModelsForExtension,
  setScenario,
  getScenario
} from '../store/simulationEngine'

// Generic entity hierarchy, 3D model source registration, and link helpers
export {
  hierarchyData,
  useEntityRegistry,
  registerEntitySource,
  unregisterEntitySource,
  updateEntitySource,
  getActiveEntityFiles,
  getEntitySourceId,
  isEntityInactive,
  isInactiveTogglable,
  getSourceVertexColors,
  getEntitySurface
} from '../store/entityRegistry'
export { getEntityIdsByStructure, getLinkedEntityIds, areLinked } from '../store/entityLinks'
export {
  useCrosswalkStore,
  getEquivalentIds,
  getIdsWithPrefix,
  getBaseId,
  getSideOfId,
  getRelatedIds,
  type CrosswalkSide,
  type RelatedIdEntry
} from '../store/crosswalkRegistry'
export { resolveEntityKey } from '../store/entityMeta'
export {
  setEntityRotation,
  clearEntityRotation,
  clearEntityRotations,
  getEntityRotations,
  hasEntityRotations,
  type EntityPivotRotation
} from '../store/entityTransforms'
export {
  findNodeAndPath,
  getDescendantMeshIds,
  cleanAnatomicalToken,
  getLaterality,
  stripLaterality,
  normalizeNodeId,
  matchesNode
} from '../utils/treeUtils'
