'use client';

import { useEffect, useState } from "react";
import { BehaviorSubject } from "rxjs";

export type ThemeMode = "light" | "night";

const STORAGE_KEY = "ztrading-theme-mode";
const DEFAULT_THEME: ThemeMode = "night";
const themeStore = new BehaviorSubject<ThemeMode>(DEFAULT_THEME);

function isThemeMode(value: string | null): value is ThemeMode {
  return value === "light" || value === "night";
}

function applyTheme(theme: ThemeMode) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function useThemeListener(): void {
  useEffect(() => {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    const initialTheme = isThemeMode(stored) ? stored : DEFAULT_THEME;

    applyTheme(initialTheme);
    themeStore.next(initialTheme);

    const sub = themeStore.subscribe((theme) => {
      applyTheme(theme);
      window.localStorage.setItem(STORAGE_KEY, theme);
    });

    return () => sub.unsubscribe();
  }, []);
}

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(themeStore.getValue());

  useEffect(() => {
    const sub = themeStore.subscribe((nextTheme) => setThemeState(nextTheme));
    return () => sub.unsubscribe();
  }, []);

  const setTheme = (nextTheme: ThemeMode) => {
    themeStore.next(nextTheme);
  };

  return { theme, setTheme };
}
