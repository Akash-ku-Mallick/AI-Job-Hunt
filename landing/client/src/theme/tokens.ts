export interface DarkTheme {
  950: string;
  900: string;
  800: string;
  700: string;
  600: string;
  500: string;
  400: string;
  300: string;
  200: string;
  100: string;
  50: string;
}

export const DARK_TOKENS: DarkTheme = {
  950: '#050506',
  900: '#09090b',
  800: '#18181b',
  700: '#1f1f23',
  600: '#27272a',
  500: '#3f3f46',
  400: '#52525b',
  300: '#71717a',
  200: '#a1a1aa',
  100: '#d4d4d8',
  50: '#fafafa',
};

export const ACCENT = {
  primary: '#f97316',
  hover: '#ea580c',
  light: '#fb923c',
  subtle: 'rgba(249, 115, 22, 0.08)',
  glow: 'rgba(249, 115, 22, 0.25)',
};

export const CYAN = {
  primary: '#00c1ce',
  glow: 'rgba(0, 193, 206, 0.2)',
};

export const THEME_SEMANTICS = {
  bgPrimary: DARK_TOKENS[900],
  bgSecondary: DARK_TOKENS[800],
  surface: DARK_TOKENS[700],
  surfaceCard: 'rgba(255, 255, 255, 0.04)',
  border: 'rgba(255, 255, 255, 0.06)',
  borderSubtle: 'rgba(255, 255, 255, 0.04)',
  accent: ACCENT.primary,
  primary: ACCENT.primary,
  primaryHover: ACCENT.hover,
  textPrimary: DARK_TOKENS[50],
  textSecondary: DARK_TOKENS[200],
  textMuted: DARK_TOKENS[300],
};
