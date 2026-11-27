/**
 * Public blackboard, registries, and store helpers exposed by Core (`@core/store`).
 * Pure TypeScript — safe for zero-React extensions to import.
 */
export { useStore, hoverEntity, subscribeToTick, subscribeToStep } from '../store/useStore'
export { useLayoutStore } from '../store/layoutStore'
export { useExtensionStore, useActiveExtensions } from '../store/extensionStore'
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
  systemUrls,
  isGroupVisible,
  getTagPalette,
  getEntitySurface,
  useEntityRegistry,
  registerEntitySource,
  unregisterEntitySource,
  updateEntitySourceState,
  updateEntitySourcePalette
} from '../store/entityRegistry'
export { getEntityIdsByStructure, getLinkedEntityIds, areLinked } from '../store/entityLinks'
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
