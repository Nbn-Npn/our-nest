/**
 * GuardianNet / OUR NEST Design System & Automatic Full-App Dark Mode Engine
 * Supports Warm Cream Light Mode and Deep Obsidian Dark Mode across every screen & modal.
 */
import React, { createContext, useContext, useMemo } from 'react';
import { StyleSheet } from 'react-native';

// Dedicated lightweight ThemeContext so useAppTheme / useThemedStyles NEVER re-render on GPS/member/chat ticks
export const ThemeDarkModeContext = createContext<boolean>(false);

export const LightPalette = {
  isDark: false,
  statusBarStyle: 'dark-content' as const,
  background: '#F3F7FF',
  creamBg: '#FFF9EF',
  surface: '#FFFFFF',
  surfaceAlt: '#F8FAFC',
  surfaceElevated: '#FFFFFF',
  card: '#FFFFFF',
  sheetBg: 'rgba(255, 252, 246, 0.97)',
  navBg: '#FFFFFF',
  inputBg: '#F1F5F9',
  border: '#E2E8F0',
  borderSoft: 'rgba(23, 32, 58, 0.08)',
  textPrimary: '#17203A',
  textSecondary: '#4A5372',
  textMuted: '#64748B',
  primary: '#2F5FD0',
  primarySoft: '#EFF6FF',
  accentPurple: '#7A4CC2',
  danger: '#EF4444',
  dangerMuted: '#FEE2E2',
  warning: '#F59E0B',
  success: '#10B981',
  chipBg: '#F1F5F9',
};

export const DarkPalette = {
  isDark: true,
  statusBarStyle: 'light-content' as const,
  background: '#0B1120',
  creamBg: '#0B1120',
  surface: '#131C31',
  surfaceAlt: '#1A2540',
  surfaceElevated: '#1A2540',
  card: '#131C31',
  sheetBg: 'rgba(15, 23, 42, 0.97)',
  navBg: '#131C31',
  inputBg: '#1E293B',
  border: '#253352',
  borderSoft: 'rgba(148, 163, 184, 0.16)',
  textPrimary: '#F1F5F9',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  primary: '#60A5FA',
  primarySoft: 'rgba(59, 130, 246, 0.18)',
  accentPurple: '#A78BFA',
  danger: '#F87171',
  dangerMuted: 'rgba(239, 68, 68, 0.18)',
  warning: '#FBBF24',
  success: '#34D399',
  chipBg: '#1E293B',
};

export type AppPalette = typeof LightPalette | typeof DarkPalette;

export function useAppTheme(): { isDark: boolean; colors: AppPalette } {
  const isDark = useContext(ThemeDarkModeContext);
  return {
    isDark,
    colors: isDark ? DarkPalette : LightPalette,
  };
}

// ============================================================================
// Perceptual Color Adaptation Engine for Zero-White Dark Mode
// ============================================================================

function parseColorRgb(raw: unknown): { r: number; g: number; b: number; a: number } | null {
  if (typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();
  if (s === 'white') return { r: 255, g: 255, b: 255, a: 1 };
  if (s === 'black') return { r: 0, g: 0, b: 0, a: 1 };
  if (s === 'transparent') return null;

  if (s.startsWith('#')) {
    const hex = s.slice(1);
    if (hex.length === 3) {
      return {
        r: parseInt(hex[0] + hex[0], 16),
        g: parseInt(hex[1] + hex[1], 16),
        b: parseInt(hex[2] + hex[2], 16),
        a: 1,
      };
    }
    if (hex.length === 6 || hex.length === 8) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
      if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
        return { r, g, b, a };
      }
    }
    return null;
  }

  const m = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/);
  if (m) {
    return {
      r: Math.min(255, Math.round(Number(m[1]))),
      g: Math.min(255, Math.round(Number(m[2]))),
      b: Math.min(255, Math.round(Number(m[3]))),
      a: m[4] !== undefined ? Number(m[4]) : 1,
    };
  }
  return null;
}

function getLuminance(r: number, g: number, b: number): number {
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}

function getSaturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return max === 0 ? 0 : (max - min) / max;
}

function toHexByte(n: number): string {
  return Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
}

export function adaptColorForDark(
  raw: string | undefined,
  isDark: boolean,
  kind: 'bg' | 'page' | 'input' | 'border' | 'text' = 'bg'
): string {
  if (!raw || !isDark) return raw || '';
  const rgb = parseColorRgb(raw);
  if (!rgb) return raw;

  const { r, g, b, a } = rgb;
  const lum = getLuminance(r, g, b);
  const sat = getSaturation(r, g, b);

  if (kind === 'text') {
    // Keep white / bright text untouched (e.g. text on colored CTA buttons)
    if (lum >= 0.62) return raw;
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    // Remap dark navy / charcoal primary inks (#17203A, #0F172A, #1E293B, #111827, #334155) to crisp white/light slate
    if (lum <= 0.24 && chroma < 68) return '#F1F5F9';
    if (sat < 0.38 || chroma < 55) {
      if (lum <= 0.32) return '#E2E8F0';
      if (lum <= 0.48) return '#CBD5E1';
      return '#94A3B8';
    }
    // Brighten dark saturated accent text (e.g. #047857, #B45309, #1D4ED8, #991B1B) so it reads clearly on dark surfaces
    if (lum < 0.5) {
      const boost = (c: number) => Math.min(255, Math.round(c + (255 - c) * 0.48));
      return `#${toHexByte(boost(r))}${toHexByte(boost(g))}${toHexByte(boost(b))}`;
    }
    return raw;
  }

  if (kind === 'border') {
    if (lum >= 0.68 || (lum <= 0.25 && a < 0.25)) {
      return a < 1 ? `rgba(148, 163, 184, ${Math.max(0.16, Math.min(0.35, a + 0.1))})` : '#253352';
    }
    return raw;
  }

  // Backgrounds ('bg' | 'page' | 'input')
  // Preserve already-dark colors and strong saturated brand CTA colors (like #2F5FD0, #DC2626, #10B981)
  if (lum < 0.64) return raw;

  // Neutral white / cream / light-gray surfaces -> deep slate dark surfaces (ZERO white backgrounds!)
  if (sat < 0.14) {
    if (kind === 'page') {
      return a < 1 ? `rgba(11, 17, 32, ${a})` : '#0B1120';
    }
    if (kind === 'input') {
      return a < 1 ? `rgba(30, 41, 59, ${a})` : '#1E293B';
    }
    // Pure white (#FFFFFF) -> #131C31 card; slightly off-white (#F1F5F9 / #F8FAFC) -> #1A2540 elevated alt
    const isPureWhite = lum >= 0.975;
    if (a < 1) {
      return isPureWhite ? `rgba(19, 28, 49, ${a})` : `rgba(26, 37, 64, ${a})`;
    }
    return isPureWhite ? '#131C31' : '#1A2540';
  }

  // Light colored pastels (e.g. #EFF6FF, #ECFDF5, #FEF3C7, #FEE2E2, #F5F3FF, #FFF7ED) -> rich dark tinted surface
  const minC = Math.min(r, g, b);
  const dr = 17 + (r - minC) * 0.34;
  const dg = 24 + (g - minC) * 0.34;
  const db = 42 + (b - minC) * 0.34;
  if (a < 1) {
    return `rgba(${Math.round(dr)}, ${Math.round(dg)}, ${Math.round(db)}, ${a})`;
  }
  return `#${toHexByte(dr)}${toHexByte(dg)}${toHexByte(db)}`;
}

const darkStyleCache = new WeakMap<object, any>();

function transformStyleSheetForDark<T extends Record<string, any>>(baseStyles: T): T {
  const cached = darkStyleCache.get(baseStyles);
  if (cached) return cached;

  const out: Record<string, any> = {};
  for (const key of Object.keys(baseStyles)) {
    const rawRule = StyleSheet.flatten(baseStyles[key]);
    if (!rawRule || typeof rawRule !== 'object') {
      out[key] = baseStyles[key];
      continue;
    }

    const lk = key.toLowerCase();
    const isPageKey =
      lk === 'container' ||
      lk === 'root' ||
      lk === 'screen' ||
      lk === 'page' ||
      lk.includes('scroll') ||
      lk.includes('feed') ||
      lk.includes('listcontainer') ||
      lk.includes('safearea');
    const isInputKey =
      lk.includes('input') ||
      lk.includes('search') ||
      lk.includes('chip') ||
      lk.includes('pill') ||
      lk.includes('badge') ||
      lk.includes('bubble') ||
      lk.includes('composer') ||
      lk.includes('tab');

    const next: Record<string, any> = { ...rawRule };

    if (typeof rawRule.backgroundColor === 'string') {
      const bgKind = isPageKey ? 'page' : isInputKey ? 'input' : 'bg';
      next.backgroundColor = adaptColorForDark(rawRule.backgroundColor, true, bgKind);
    }
    if (typeof rawRule.color === 'string') {
      next.color = adaptColorForDark(rawRule.color, true, 'text');
    }
    if (typeof rawRule.borderColor === 'string') {
      next.borderColor = adaptColorForDark(rawRule.borderColor, true, 'border');
    }
    if (typeof rawRule.borderTopColor === 'string') {
      next.borderTopColor = adaptColorForDark(rawRule.borderTopColor, true, 'border');
    }
    if (typeof rawRule.borderBottomColor === 'string') {
      next.borderBottomColor = adaptColorForDark(rawRule.borderBottomColor, true, 'border');
    }
    if (typeof rawRule.borderLeftColor === 'string') {
      next.borderLeftColor = adaptColorForDark(rawRule.borderLeftColor, true, 'border');
    }
    if (typeof rawRule.borderRightColor === 'string') {
      next.borderRightColor = adaptColorForDark(rawRule.borderRightColor, true, 'border');
    }

    out[key] = next;
  }

  const created = StyleSheet.create(out) as T;
  darkStyleCache.set(baseStyles, created);
  return created;
}

/**
 * Drop-in hook that returns `baseStyles` untouched in Light Mode and a cached,
 * zero-white Dark Mode StyleSheet in Dark Mode.
 */
export function useThemedStyles<T extends Record<string, any>>(baseStyles: T): T {
  const { isDark } = useAppTheme();
  return useMemo(() => (isDark ? transformStyleSheetForDark(baseStyles) : baseStyles), [isDark, baseStyles]);
}

export const Theme = {
  colors: {
    background: '#F3F7FF',
    surface: '#FFFFFF',
    surfaceElevated: '#FFFFFF',
    border: '#E2E8F0',
    textPrimary: '#17203A',
    textSecondary: '#64748B',
    textMuted: '#94A3B8',
    primary: '#2F5FD0',
    primaryHover: '#2550B5',
    accentPurple: '#7A4CC2',
    accentGreen: '#CDE6C5',
    danger: '#EF4444',
    dangerMuted: '#FEE2E2',
    warning: '#F59E0B',
    success: '#10B981',
    accentH3: '#2F5FD0',
    map: {
      land: '#E9F0E4',
      water: '#BFDDF5',
      park: '#CDE6C5',
      highway: '#FFE7A0',
      road: '#FFFFFF',
      routeBlue: '#2F5FD0',
      zonePurple: '#7A4CC2',
    },
  },
  typography: {
    hero: { fontFamily: 'Fredoka-Bold', fontSize: 30, color: '#17203A' },
    title: { fontFamily: 'Fredoka-SemiBold', fontSize: 24, color: '#17203A' },
    heading: { fontFamily: 'Fredoka-SemiBold', fontSize: 18, color: '#17203A' },
    subheading: { fontFamily: 'Fredoka-Medium', fontSize: 16, color: '#4A5372' },
    body: { fontFamily: 'Nunito-Bold', fontSize: 14, color: '#64748B' },
    bodyRegular: { fontFamily: 'Nunito-Regular', fontSize: 14, color: '#64748B' },
    caption: { fontFamily: 'Nunito-Bold', fontSize: 12, color: '#94A3B8' },
    pill: { fontFamily: 'Nunito-ExtraBold', fontSize: 11, textTransform: 'uppercase' as const },
    button: { fontFamily: 'Nunito-ExtraBold', fontSize: 15, color: '#FFFFFF' },
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
  },
  borderRadius: {
    sm: 8,
    md: 16,
    lg: 24,
    full: 9999,
  },
  shadows: {
    card: {
      shadowColor: '#17203A',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.1,
      shadowRadius: 14,
      elevation: 6,
    },
    float: {
      shadowColor: '#17203A',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.15,
      shadowRadius: 18,
      elevation: 10,
    },
  },
};
