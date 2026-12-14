/**
 * GuardianNet Design System & Theme Tokens
 * Updated to match the custom Nunito / Soft Map aesthetic from user design
 */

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
