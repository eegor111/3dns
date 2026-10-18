import palettesData from './palettes.json';

export type PaletteBook = typeof palettesData;

export interface RawThemeDefinition {
  id: string;
  name: string;
  type: 'dark' | 'light';
  mappings: Record<string, string>;
  typography: {
    fonts: Record<string, string>;
    weights: Record<string, number>;
    sizes: Record<string, string>;
  };
}

export interface ResolvedTheme {
  id: string;
  name: string;
  type: 'dark' | 'light';
  colors: Record<string, string>;
  typography: {
    fonts: Record<string, string>;
    weights: Record<string, number>;
    sizes: Record<string, string>;
  };
  getColor: (role: string) => string;
}

/**
 * Resolves dot-notation palette references (e.g. "cyberpunk.flame-red") to hex values.
 * If value is already a hex or rgba string, returns it directly.
 */
export function resolveColorValue(value: string, palettes: any = palettesData): string {
  if (value.startsWith('#') || value.startsWith('rgb')) {
    return value;
  }
  
  const [paletteName, colorKey] = value.split('.');
  if (paletteName && colorKey && palettes[paletteName] && palettes[paletteName][colorKey]) {
    return palettes[paletteName][colorKey];
  }
  
  return value;
}

/**
 * Resolves a RawThemeDefinition by expanding its palette references into raw hex/rgba values.
 */
export function resolveTheme(themeDef: RawThemeDefinition, palettes: any = palettesData): ResolvedTheme {
  const resolvedColors: Record<string, string> = {};

  Object.entries(themeDef.mappings).forEach(([role, colorRef]) => {
    resolvedColors[role] = resolveColorValue(colorRef, palettes);
  });

  return {
    id: themeDef.id,
    name: themeDef.name,
    type: themeDef.type,
    colors: resolvedColors,
    typography: themeDef.typography,
    getColor: (role: string) => resolvedColors[role] || '#FFFFFF'
  };
}
