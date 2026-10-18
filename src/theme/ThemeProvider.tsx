import React, { useEffect } from 'react';
import { useThemeStore, applyThemeToDOM } from './themeStore';

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const activeTheme = useThemeStore(state => state.activeTheme);

  useEffect(() => {
    applyThemeToDOM(activeTheme);
  }, [activeTheme]);

  return <>{children}</>;
};
