export type ThemeMode = 'dark' | 'light';

const THEME_KEY = 'jpm_web_theme';

export function getTheme(): ThemeMode {
  const saved = localStorage.getItem(THEME_KEY);
  return saved === 'light' ? 'light' : 'dark';
}

export function applyTheme(theme: ThemeMode): void {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
}

export function initTheme(): ThemeMode {
  const theme = getTheme();
  document.documentElement.dataset.theme = theme;
  return theme;
}
