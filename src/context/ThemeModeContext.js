import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { createAppTheme } from '../theme/theme';

export const THEME_MODE_STORAGE_KEY = 'roomtalk_theme_mode';

const ThemeModeContext = createContext(null);

function readInitialMode() {
  try {
    const stored = localStorage.getItem(THEME_MODE_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark') {
      return stored;
    }
  } catch {
    // Ignore storage access errors and fall back to dark mode.
  }
  return 'dark';
}

export function ThemeModeProvider({ children }) {
  const [mode, setModeState] = useState(readInitialMode);

  const setMode = useCallback((nextMode) => {
    const safeMode = nextMode === 'light' ? 'light' : 'dark';
    setModeState(safeMode);
    try {
      localStorage.setItem(THEME_MODE_STORAGE_KEY, safeMode);
    } catch {
      // Ignore storage write errors.
    }
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_MODE_STORAGE_KEY, next);
      } catch {
        // Ignore storage write errors.
      }
      return next;
    });
  }, []);

  const theme = useMemo(() => createAppTheme(mode), [mode]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = mode;
    root.style.colorScheme = mode;
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme.chat.metaColor);
    }
  }, [mode, theme]);

  const value = useMemo(
    () => ({
      mode,
      isDark: mode === 'dark',
      isLight: mode === 'light',
      setMode,
      toggleMode,
      theme,
    }),
    [mode, setMode, toggleMode, theme]
  );

  return (
    <ThemeModeContext.Provider value={value}>
      {children}
    </ThemeModeContext.Provider>
  );
}

export function useThemeMode() {
  const ctx = useContext(ThemeModeContext);
  if (!ctx) {
    throw new Error('useThemeMode must be used within a ThemeModeProvider.');
  }
  return ctx;
}
