import { Platform } from 'react-native';

// Single source of truth for colors, type scale, and spacing.
export const colors = {
  background: '#FDEEE4',
  surface: '#FFF9F5',
  /** The lit edge every card has against the peach backdrop. */
  edge: '#FFFFFF',
  border: '#F0DDD1',
  ink: '#17141C',
  subink: '#5F5866',
  mutedink: '#6F6777',
  /** Main buttons, the selected tab and selected chips. */
  action: '#17141C',
  /** Links, icons, focus and progress. */
  primary: '#6347C9',
  primaryTint: '#EBE0FF',
  primaryInk: '#4A2F9E',
  success: '#1D7338',
  successTint: '#DDF4DE',
  warning: '#84480A',
  warningTint: '#FFEBC4',
  error: '#BC312B',
  errorDeep: '#8E1C1A',
  errorTint: '#FFE2DC',
  neutralTint: '#F7E5DA',
  neutralInk: '#5F5866',
  frame: '#F0DDD1',
  // Scenery only (clouds, ring, picture cards). Never behind small text.
  lavender: '#CDB2FB',
  peach: '#FFC9A8',
  rose: '#FFB4A6',
  sun: '#FFD978',
  leaf: '#C9DFA9',
};

export const gradients = {
  appBackground: ['#FEF2EA', '#FCE9DD'] as const,
  appBackgroundLocations: [0, 1] as const,
  alertBackground: ['#FFE6DE', '#FCE3D8'] as const,
};

export const fonts = {
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
};

export const shadows = {
  phone: {
    shadowColor: '#7A4A33',
    shadowOffset: { width: 0, height: 30 },
    shadowOpacity: 0.16,
    shadowRadius: 70,
    elevation: 20,
  },
  soft: {
    shadowColor: '#7A4A33',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 20,
    elevation: 2,
  },
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
};

export const radius = {
  sm: 8,
  md: 14,
  lg: 20,
  input: 18,
  card: 26,
  tabBar: 30,
  phoneFrame: 38,
  pill: 999,
};

export const typography = {
  h1: { fontFamily: fonts.bold, fontSize: 31, letterSpacing: -0.9 },
  h2: { fontFamily: fonts.bold, fontSize: 21, letterSpacing: -0.4 },
  h3: { fontFamily: fonts.semibold, fontSize: 17, letterSpacing: -0.2 },
  body: { fontFamily: fonts.regular, fontSize: 16, lineHeight: 24 },
  caption: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  label: { fontFamily: fonts.semibold, fontSize: 14, lineHeight: 20 },
};

/** Card surface: a shade lighter than the backdrop, with a white edge. */
export const glassSurface = {
  ...Platform.select({ web: { backdropFilter: 'blur(22px) saturate(135%)' } }),
  backgroundColor: colors.surface,
  borderWidth: 1.5,
  borderColor: colors.edge,
  overflow: 'hidden' as const,
};
