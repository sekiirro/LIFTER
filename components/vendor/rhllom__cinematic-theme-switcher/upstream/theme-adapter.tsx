'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';

type ThemeState = {
  theme: string;
  resolvedTheme: string;
  setTheme: (theme: string) => void;
};

const ThemeContext = createContext<ThemeState | null>(null);

export function UpstreamThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState('light');
  const setTheme = (next: string) => {
    setThemeState(next);
    document.documentElement.dataset.theme = next;
  };
  return (
    <ThemeContext.Provider value={{ theme, resolvedTheme: theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('UpstreamThemeProvider is required');
  return value;
}
