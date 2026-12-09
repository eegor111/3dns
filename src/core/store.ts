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

// Sourced 1-hop statements across extensions + Core's shared verb list (ADR 0016, 0018)
export {
  useStatementsStore,
  loadStatements,
  loadStatementRows,
  getStatementsAbout,
  getRelation,
  describeVerb,
  getStatementsStats
} from '../store/statementsRegistry'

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
  getBindingsForEntity,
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
  getEntityAvailability,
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
export { resolveEntityKey, invalidateEntityMetadata } from '../store/entityMeta'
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

// Dev-only timing probe (temporary diagnostics; no-ops in production)
export { perfRecord, perfSync, perfMark } from '../utils/perfLog'

// Background loading tasks (shown in Core's LoadingTasks card) and main-thread yielding
export { useTaskRegistry, startTask, updateTask, endTask, trackTask } from '../store/taskRegistry'
export type { LoadingTask } from '../store/taskRegistry'
export { yieldToMain, createYielder } from '../utils/yieldToMain'
