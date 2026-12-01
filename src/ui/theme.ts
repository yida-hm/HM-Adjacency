/**
 * Light or dark interface. Each person's choice is kept in this browser, not in the project file. "system" follows
 * the computer's own setting and changes with it.
 *
 * The drawings (bubbles, block plan, axon) stay on a white sheet in both, as they download.
 */
export type ThemeChoice = 'system' | 'light' | 'dark';
export type Theme = 'light' | 'dark';

/** The same key is read by index.html and the trial sign-in page, so the page opens in the right theme. */
export const THEME_KEY = 'hm-adjacency-theme';

/** Browser colour for the address bar on phones and tablets: the top bar in each theme. */
const BAR = { light: '#1D3C5E', dark: '#192028' } as const;

export function parseChoice(stored: string | null | undefined): ThemeChoice {
  return stored === 'light' || stored === 'dark' ? stored : 'system';
}

export function resolveTheme(choice: ThemeChoice, systemDark: boolean): Theme {
  return choice === 'system' ? (systemDark ? 'dark' : 'light') : choice;
}

const darkQuery = () => window.matchMedia?.('(prefers-color-scheme: dark)');

export function readChoice(): ThemeChoice {
  try { return parseChoice(localStorage.getItem(THEME_KEY)); } catch { return 'system'; }
}

export function saveChoice(choice: ThemeChoice) {
  try {
    if (choice === 'system') localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, choice);
  } catch { /* private browsing: the choice lasts until the page is closed */ }
}

export function applyTheme(choice: ThemeChoice) {
  const theme = resolveTheme(choice, darkQuery()?.matches ?? false);
  document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[theme]);
}

/** Calls back when the computer switches between light and dark. Returns the unsubscribe. */
export function onSystemChange(callback: () => void): () => void {
  const q = darkQuery();
  if (!q) return () => {};
  q.addEventListener('change', callback);
  return () => q.removeEventListener('change', callback);
}
