import { Platform, type TextStyle } from 'react-native';

export interface ThemeColors {
  primaryNavy: string;
  primaryBlue: string;
  primaryBlueHover: string;
  background: string;
  surface: string;
  surfaceSubtle: string;
  sidebarBg: string;
  sidebarText: string;
  sidebarMuted: string;
  sidebarActiveBg: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  infoSoft: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  textOnPrimary: string;
  border: string;
  hairline: string;
  inputBg: string;
  tabBarBg: string;
  card: string;
  cardElevated: string;
  skeleton: string;
}

export const LIGHT_COLORS: ThemeColors = {
  primaryNavy: '#14243A',
  primaryBlue: '#2563EB',
  primaryBlueHover: '#1D4ED8',
  background: '#F4F6F9',
  surface: '#FFFFFF',
  surfaceSubtle: '#F8FAFC',
  sidebarBg: '#14243A',
  sidebarText: '#F8FAFC',
  sidebarMuted: '#94A3B8',
  sidebarActiveBg: 'rgba(255, 255, 255, 0.12)',
  success: '#15803D',
  successSoft: '#ECFDF5',
  warning: '#B45309',
  warningSoft: '#FFFBEB',
  danger: '#B91C1C',
  dangerSoft: '#FEF2F2',
  infoSoft: '#EFF6FF',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  textOnPrimary: '#FFFFFF',
  border: '#E2E8F0',
  hairline: '#EDF2F7',
  inputBg: '#FFFFFF',
  tabBarBg: '#FFFFFF',
  card: '#FFFFFF',
  cardElevated: '#FFFFFF',
  skeleton: '#E2E8F0',
};

export const DARK_COLORS: ThemeColors = {
  primaryNavy: '#000000',
  primaryBlue: '#3B82F6',
  primaryBlueHover: '#60A5FA',
  background: '#000000',
  surface: '#0A0A0A',
  surfaceSubtle: '#141414',
  sidebarBg: '#050505',
  sidebarText: '#FAFAFA',
  sidebarMuted: '#8A8A8A',
  sidebarActiveBg: '#1C1C1C',
  success: '#22C55E',
  successSoft: 'rgba(34, 197, 94, 0.14)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.14)',
  danger: '#EF4444',
  dangerSoft: 'rgba(239, 68, 68, 0.14)',
  infoSoft: 'rgba(59, 130, 246, 0.15)',
  textPrimary: '#FAFAFA',
  textSecondary: '#A3A3A3',
  textMuted: '#737373',
  textOnPrimary: '#FFFFFF',
  border: '#222222',
  hairline: '#1A1A1A',
  inputBg: '#0D0D0D',
  tabBarBg: '#000000',
  card: '#0A0A0A',
  cardElevated: '#141414',
  skeleton: '#1A1A1A',
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADIUS = {
  xs: 6,
  sm: 8,
  md: 10,
  lg: 14,
  full: 999,
} as const;

export const TABULAR_NUMS: TextStyle = {
  fontVariant: ['tabular-nums'],
};

export const FONT_FAMILY = Platform.select({
  web: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  default: undefined,
});

export const CARD_SHADOW = Platform.select({
  web: {
    boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
  } as Record<string, unknown>,
  android: {
    elevation: 1,
  },
  default: {
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
  },
});
