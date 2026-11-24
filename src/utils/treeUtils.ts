export const stripLaterality = (id: string): string => {
  return id
    .trim()
    .replace(/\*+/g, '')
    .replace(/\.\d+$/g, '')
    .replace(/\.[lr]$/i, '')
    .replace(/[\s_]+[lr]$/i, '');
};

export const cleanAnatomicalToken = (id: string | null | undefined): string => {
  if (!id) return '';
  return id
    .trim()
    .replace(/\*+/g, '')                  // Strip anatomical variant asterisks
    .replace(/\.\d+$/g, '')               // Strip Blender duplicate suffixes (.001)
    .replace(/&/g, 'and')                 // Normalize ampersands
    .replace(/[\s_]+/g, '_')              // Collapse all whitespace and underscores
    .toLowerCase();
};

export const getLaterality = (id: string | null | undefined): 'l' | 'r' | null => {
  if (!id) return null;
  // Strip Blender .001 suffixes first so "Structure.r.001" is properly recognized as 'r'
  const clean = id
    .trim()
    .replace(/\*+/g, '')
    .replace(/\.\d+$/g, '')
    .toLowerCase();
  const match = clean.match(/(?:\.|\s|_)+([lr])$/);
  return match ? (match[1] as 'l' | 'r') : null;
};

export const normalizeNodeId = (id: string | null | undefined): string => {
  return cleanAnatomicalToken(id);
};

export const matchesNode = (node: any, id: string): boolean => {
  if (!node || !id) return false;
  if (node.id === id || node.name === id) return true;

  const targetClean = cleanAnatomicalToken(id);
  const nodeCleanId = cleanAnatomicalToken(node.id);
  const nodeCleanName = cleanAnatomicalToken(node.name);

  return nodeCleanId === targetClean || nodeCleanName === targetClean;
};

interface NodeEntry {
  node: any;
  path: any[];
}

interface TreeIndex {
  byExactId: Map<string, NodeEntry>;
  byExactName: Map<string, NodeEntry>;
  byCleanId: Map<string, NodeEntry>;
  byCleanName: Map<string, NodeEntry>;
}

const treeIndexCache = new WeakMap<object, TreeIndex>();
const descendantMeshCache = new WeakMap<object, string[]>();

/** Clear cached tree lookup indexes after a dynamic hierarchy root mutates */
export const invalidateTreeIndex = (root: object): void => {
  treeIndexCache.delete(root);
};

const shouldReplaceEntry = (existing: NodeEntry | undefined, candidate: NodeEntry): boolean => {
  if (!existing) return true;
  // Physical mesh nodes always take priority over folder/collection containers sharing a name
  if (existing.node.type !== 'mesh' && candidate.node.type === 'mesh') return true;
  return false;
};

const buildTreeIndex = (root: any): TreeIndex => {
  const byExactId = new Map<string, NodeEntry>();
  const byExactName = new Map<string, NodeEntry>();
  const byCleanId = new Map<string, NodeEntry>();
  const byCleanName = new Map<string, NodeEntry>();

  const walk = (node: any, path: any[]) => {
    if (!node) return;
    const entry: NodeEntry = { node, path };

    if (node.id) {
      if (shouldReplaceEntry(byExactId.get(node.id), entry)) {
        byExactId.set(node.id, entry);
      }
      const cleanId = cleanAnatomicalToken(node.id);
      if (cleanId && shouldReplaceEntry(byCleanId.get(cleanId), entry)) {
        byCleanId.set(cleanId, entry);
      }
    }

    if (node.name) {
      if (shouldReplaceEntry(byExactName.get(node.name), entry)) {
        byExactName.set(node.name, entry);
      }
      const cleanName = cleanAnatomicalToken(node.name);
      if (cleanName && shouldReplaceEntry(byCleanName.get(cleanName), entry)) {
        byCleanName.set(cleanName, entry);
      }
    }

    if (node.children) {
      for (const child of node.children) {
        const nextPath = (child.children?.length === 1 && child.children[0].name === child.name)
          ? path
          : [...path, node];
        walk(child, nextPath);
      }
    }
  };

  walk(root, []);
  return { byExactId, byExactName, byCleanId, byCleanName };
};

// O(1) indexed lookup for node and its ancestral path
export const findNodeAndPath = (root: any, id: string): { node: any, path: any[] } | null => {
  if (!root || !id) return null;

  let index = treeIndexCache.get(root);
  if (!index) {
    index = buildTreeIndex(root);
    treeIndexCache.set(root, index);
  }

  // 1. Primary Standard: Exact canonicalId / node.id match
  const exact = index.byExactId.get(id) || index.byExactId.get(id.trim());
  if (exact) return exact;

  // 2. Exact display name match
  const exactName = index.byExactName.get(id) || index.byExactName.get(id.trim());
  if (exactName) return exactName;

  // 3. Legacy fallback: Cleaned token match (preserves .l and .r laterality strictly)
  const clean = cleanAnatomicalToken(id);
  if (!clean) return null;

  return index.byCleanId.get(clean) || index.byCleanName.get(clean) || null;
};

// O(1) cached helper to gather all descendant mesh IDs under a node
export const getDescendantMeshIds = (node: any): string[] => {
  if (!node || typeof node !== 'object') return [];
  const cached = descendantMeshCache.get(node);
  if (cached) return cached;

  const ids: string[] = [];
  const gather = (n: any) => {
    if (n.type === 'mesh') ids.push(n.id);
    n.children?.forEach(gather);
  };
  gather(node);
  descendantMeshCache.set(node, ids);
  return ids;
};
