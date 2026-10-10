import React, { useEffect } from 'react';
import theme from './theme.json';

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useEffect(() => {
    const root = document.documentElement;
    
    // Inject Colors
    Object.values(theme.colors).forEach(category => {
      Object.entries(category).forEach(([key, value]) => {
        root.style.setProperty(`--${key}`, value as string);
      });
    });

    // Inject Typography
    Object.entries(theme.typography.fonts).forEach(([key, value]) => {
      root.style.setProperty(`--${key}`, value as string);
    });
    
    Object.entries(theme.typography.weights).forEach(([key, value]) => {
      root.style.setProperty(`--font-weight-${key}`, String(value));
    });
    
    Object.entries(theme.typography.sizes).forEach(([key, value]) => {
      root.style.setProperty(`--text-${key}`, value as string);
    });
  }, []);

  return <>{children}</>;
};
