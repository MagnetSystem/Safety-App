import { Platform } from 'react-native';

// Single source of truth for colors, type scale, and spacing.
export const colors = {
  background: '#F6F8FA',
  surface: '#FFFFFF',
  border: '#DDE3E9',
  ink: '#20243D',
  subink: '#5B6078',
  mutedink: '#5B6078',
  primary: '#087F73',
  primaryTint: '#E6F4F1',
  primaryInk: '#115E59',
  success: '#15803D',
  successTint: '#EAF7EE',
  warning: '#92400E',
  warningTint: '#FFF3DD',
  error: '#B93836',
  responding: '#14614B',
  errorTint: '#FCEDEC',
  neutralTint: '#EEF1F4',
  neutralInk: '#5B6078',
  frame: '#DDE3E9',
};

export const gradients = {
  appBackground: [colors.background, colors.background] as const,
  appBackgroundLocations: [0, 1] as const,
  coral: [colors.error, colors.error] as const,
  coralLocations: [0, 1] as const,
  // Shown once someone has said they are responding, or the person is safe.
  responding: ['#14614B', '#14614B'] as const,
};

export const shadows = {
  phone: {
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 30 },
    shadowOpacity: 0.12,
    shadowRadius: 70,
    elevation: 20,
  },
  soft: {
    shadowColor: colors.ink,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.07,
    shadowRadius: 30,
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
  md: 12,
  lg: 16,
  input: 16,
  card: 24,
  tabBar: 28,
  phoneFrame: 38,
  pill: 999,
};

export const typography = {
  // Headings use Bricolage Grotesque: sturdy and warm at large sizes. Body text stays Inter.
  h1: { fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 32, letterSpacing: -0.6 },
  h2: { fontFamily: 'BricolageGrotesque_600SemiBold', fontSize: 20, letterSpacing: -0.1 },
  h3: { fontFamily: 'Inter_500Medium', fontSize: 17 },
  body: { fontFamily: 'Inter_400Regular', fontSize: 16, lineHeight: 25 },
  caption: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 20 },
  label: { fontFamily: 'Inter_500Medium', fontSize: 14, lineHeight: 21 },
};

// Solid white surfaces keep text readable against the neutral page background.
export const glassSurface = {
  ...Platform.select({ web: { backdropFilter: 'blur(22px) saturate(135%)' } }),
  backgroundColor: colors.surface,
  borderWidth: 1,
  borderColor: colors.border,
  overflow: 'hidden' as const,
};
