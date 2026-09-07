/**
 * Light Bronze & Warm Terracotta Theme Tokens
 * Centralized color tokens - modify here to update the entire application theme globally.
 */

export interface BronzeTheme {
  50: string;
  100: string;
  200: string;
  300: string;
  400: string;
  500: string;
  600: string;
  700: string;
  800: string;
  900: string;
  950: string;
}

export const LIGHT_BRONZE_TOKENS: BronzeTheme = {
  50: '#faf1eb',
  100: '#f4e2d7',
  200: '#eac5ae',
  300: '#dfa886',
  400: '#d48b5e',
  500: '#c96e36',
  600: '#a1582b',
  700: '#794220',
  800: '#512c15',
  900: '#28160b',
  950: '#1c0f07',
};

// Legacy semantic mapping to seamlessly preserve components while shifting to the Light Bronze theme
export const THEME_SEMANTICS = {
  bgPrimary: LIGHT_BRONZE_TOKENS[50],    // #faf1eb (Cream canvas)
  bgSecondary: LIGHT_BRONZE_TOKENS[100], // #f4e2d7 (Soft warm surface)
  surface: LIGHT_BRONZE_TOKENS[100],     // #f4e2d7
  surfaceCard: 'rgba(244, 226, 215, 0.75)',
  border: LIGHT_BRONZE_TOKENS[200],      // #eac5ae
  borderSubtle: 'rgba(212, 139, 94, 0.25)',
  accent: LIGHT_BRONZE_TOKENS[300],      // #dfa886
  primary: LIGHT_BRONZE_TOKENS[500],     // #c96e36 (Terracotta Bronze)
  primaryHover: LIGHT_BRONZE_TOKENS[600],// #a1582b
  textPrimary: LIGHT_BRONZE_TOKENS[900], // #28160b (Deep contrast text)
  textSecondary: LIGHT_BRONZE_TOKENS[800],// #512c15
  textMuted: LIGHT_BRONZE_TOKENS[700],   // #794220
};

/**
 * Injects light bronze tokens into document CSS variables.
 */
export function applyThemeTokens(tokens: BronzeTheme = LIGHT_BRONZE_TOKENS): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  // Set individual bronze tokens
  Object.entries(tokens).forEach(([shade, hex]) => {
    root.style.setProperty(`--color-light-bronze-${shade}`, hex);
  });

  // Map aliases for backwards compatibility
  root.style.setProperty('--color-nature-forest', tokens[900]);
  root.style.setProperty('--color-nature-canopy', tokens[500]);
  root.style.setProperty('--color-nature-sage', tokens[300]);
  root.style.setProperty('--color-nature-flora', tokens[400]);
  root.style.setProperty('--color-nature-darkest', tokens[50]);
  root.style.setProperty('--color-nature-surface', 'rgba(244, 226, 215, 0.75)');
  root.style.setProperty('--color-nature-border', 'rgba(212, 139, 94, 0.25)');
}
