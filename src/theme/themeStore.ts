import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import palettes from './palettes.json';
import vscodeDarkModernTheme from './themes/vscode-dark-modern.json';
import { resolveTheme } from './themeResolver';
import type { ResolvedTheme, RawThemeDefinition } from './themeResolver';

// cyberpunk.json and clinical-*.json in ./themes are kept as a record of earlier palettes, not registered
const BUILTIN_THEMES: Record<string, RawThemeDefinition> = {
  'vscode-dark-modern': vscodeDarkModernTheme as unknown as RawThemeDefinition,
};

/** Used on first launch and whenever a saved theme id no longer exists */
const DEFAULT_THEME_ID = 'vscode-dark-modern';

interface ThemeState {
  activeThemeId: string;
  themes: Record<string, RawThemeDefinition>;
  activeTheme: ResolvedTheme;
  
  // Actions
  setTheme: (themeId: string) => void;
  registerTheme: (themeDef: RawThemeDefinition) => void;
  getColor: (role: string) => string;
}

export const useThemeStore = create<ThemeState>()(
  persist(
    (set, get) => ({
      activeThemeId: DEFAULT_THEME_ID,
      themes: BUILTIN_THEMES,
      activeTheme: resolveTheme(BUILTIN_THEMES[DEFAULT_THEME_ID], palettes),

      setTheme: (themeId: string) => {
        const themeDef = get().themes[themeId];
        if (!themeDef) {
          console.warn(`[ThemeStore] Theme "${themeId}" not found. Keeping the current theme.`);
          return;
        }

        const resolved = resolveTheme(themeDef, palettes);
        set({
          activeThemeId: themeId,
          activeTheme: resolved,
        });

        // Automatically sync to DOM CSS variables
        applyThemeToDOM(resolved);
      },

      registerTheme: (themeDef: RawThemeDefinition) => {
        set(state => ({
          themes: {
            ...state.themes,
            [themeDef.id]: themeDef
          }
        }));
      },

      getColor: (role: string) => {
        return get().activeTheme.getColor(role);
      }
    }),
    {
      name: '3dns-theme-storage',
      partialize: (state) => ({ activeThemeId: state.activeThemeId }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          // A saved id can point at a theme that is no longer registered (e.g. cyberpunk)
          if (!state.themes[state.activeThemeId]) state.activeThemeId = DEFAULT_THEME_ID;
          const themeDef = state.themes[state.activeThemeId];
          const resolved = resolveTheme(themeDef, palettes);
          state.activeTheme = resolved;
          applyThemeToDOM(resolved);
        }
      }
    }
  )
);

/**
 * Syncs the resolved theme variables directly into the document root.
 */
/** CSS variables set by the previously applied theme, so tokens a new theme doesn't define get cleared */
let appliedVariables = new Set<string>();

export function applyThemeToDOM(theme: ResolvedTheme) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const nextVariables = new Set<string>();
  const setVar = (name: string, value: string) => {
    root.style.setProperty(name, value);
    nextVariables.add(name);
  };

  // Native widgets (select popups, scrollbars, autofill) follow the theme's light/dark type
  root.style.colorScheme = theme.type;

  // Set color CSS variables
  Object.entries(theme.colors).forEach(([key, value]) => {
    setVar(`--${key}`, value);
  });

  // Set typography CSS variables
  Object.entries(theme.typography.fonts).forEach(([key, value]) => {
    setVar(`--${key}`, value);
  });

  Object.entries(theme.typography.weights).forEach(([key, value]) => {
    setVar(`--font-weight-${key}`, String(value));
  });

  Object.entries(theme.typography.sizes).forEach(([key, value]) => {
    setVar(`--text-${key}`, value);
  });

  // A token the new theme doesn't define must fall back to CSS defaults, not keep the old theme's value
  appliedVariables.forEach(name => {
    if (!nextVariables.has(name)) root.style.removeProperty(name);
  });
  appliedVariables = nextVariables;
}
