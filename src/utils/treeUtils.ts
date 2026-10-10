// Helper to find node and its ancestral path recursively
export const findNodeAndPath = (node: any, id: string, path: any[] = []): { node: any, path: any[] } | null => {
  if (node.id === id) return { node, path };
  if (node.children) {
    for (const child of node.children) {
      // Skip duplicate wrapper folders in the path
      const nextPath = (child.children?.length === 1 && child.children[0].name === child.name)
        ? path
        : [...path, node];
      const found = findNodeAndPath(child, id, nextPath);
      if (found) return found;
    }
  }
  return null;
};
