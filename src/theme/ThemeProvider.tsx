import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { useAppStore } from '../store/app.store';
import { DARK_COLORS, LIGHT_COLORS, type ThemeColors } from './tokens';

interface ThemeContextValue {
  colors: ThemeColors;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  colors: LIGHT_COLORS,
  isDark: false,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const themeMode = useAppStore((s) => s.themeMode);

  const value = useMemo<ThemeContextValue>(() => {
    // Daylight-first for car wash bay visibility; respects explicit user dark mode
    const isDark =
      themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');
    return {
      colors: isDark ? DARK_COLORS : LIGHT_COLORS,
      isDark,
    };
  }, [themeMode, systemScheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
