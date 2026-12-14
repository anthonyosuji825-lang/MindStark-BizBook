export type Theme = 'system' | 'light' | 'dark';

export function getPref(key: string, fallback: string): string {
  try { return localStorage.getItem(`bizbook:${key}`) ?? fallback; } catch { return fallback; }
}

export function setPref(key: string, value: string): void {
  try { localStorage.setItem(`bizbook:${key}`, value); } catch { /* storage blocked */ }
}

const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

export function applyLook(theme = getPref('theme', 'system'), size = getPref('textSize', 'normal')): void {
  const dark = theme === 'dark' || (theme === 'system' && darkQuery.matches);
  const root = document.documentElement;
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
  root.style.fontSize = size === 'large' ? '18px' : '';
}

/** Follows the phone's own light/dark switch while the theme is "system". */
export function watchSystemTheme(): void {
  darkQuery.addEventListener('change', () => applyLook());
}
