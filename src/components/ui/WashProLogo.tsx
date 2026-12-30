import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

export interface WashProLogoProps {
  size?: number;
  variant?: 'mark' | 'lockup';
  onDark?: boolean;
  subtitle?: string;
}

/**
 * Simple, geometric WashPRO brand mark:
 * A clean water droplet silhouette housing a minimal car roofline & wash wave.
 */
export function WashProLogo({
  size = 32,
  variant = 'lockup',
  onDark = false,
  subtitle,
}: WashProLogoProps) {
  const bgFill = onDark ? '#16253B' : '#14243A';
  const strokeAccent = '#3B82F6';
  const textColor = onDark ? '#FAFAFA' : '#0F172A';
  const subColor = onDark ? '#8A8A8A' : '#64748B';

  const mark = (
    <Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      {/* Rounded app badge base */}
      <Rect width="64" height="64" rx="16" fill={bgFill} />
      {/* Clean water droplet outline */}
      <Path
        d="M32 10C32 10 15 28.4 15 39.5C15 48.6127 22.6112 56 32 56C41.3888 56 49 48.6127 49 39.5C49 28.4 32 10 32 10Z"
        fill="#2563EB"
        fillOpacity={0.18}
        stroke={strokeAccent}
        strokeWidth={2.5}
        strokeLinejoin="round"
      />
      {/* Minimal car roofline silhouette inside droplet */}
      <Path
        d="M21.5 40.5L24.8 33.8C25.5 32.4 26.9 31.5 28.5 31.5H35.5C37.1 31.5 38.5 32.4 39.2 33.8L42.5 40.5"
        stroke="#FFFFFF"
        strokeWidth={2.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Clean horizontal wash wave beneath car */}
      <Path
        d="M20 45.2C23.5 43.2 27.5 43.2 32 45.2C36.5 47.2 40.5 47.2 44 45.2"
        stroke="#60A5FA"
        strokeWidth={2.6}
        strokeLinecap="round"
      />
    </Svg>
  );

  if (variant === 'mark') {
    return mark;
  }

  return (
    <View style={styles.lockup}>
      {mark}
      <View style={styles.textWrap}>
        <View style={styles.wordmarkRow}>
          <Text style={[styles.wordWash, { color: textColor }]}>Wash</Text>
          <Text style={styles.wordPro}>PRO</Text>
        </View>
        {subtitle ? (
          <Text style={[styles.subtitle, { color: subColor }]} numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/**
 * Inline SVG string of the exact same logo mark for offline PDF invoices & reports.
 */
export const WASHPRO_LOGO_SVG_STRING = `<svg width="42" height="42" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="64" height="64" rx="16" fill="#14243A"/>
  <path d="M32 10C32 10 15 28.4 15 39.5C15 48.6127 22.6112 56 32 56C41.3888 56 49 48.6127 49 39.5C49 28.4 32 10 32 10Z" fill="#2563EB" fill-opacity="0.22" stroke="#3B82F6" stroke-width="2.5" stroke-linejoin="round"/>
  <path d="M21.5 40.5L24.8 33.8C25.5 32.4 26.9 31.5 28.5 31.5H35.5C37.1 31.5 38.5 32.4 39.2 33.8L42.5 40.5" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M20 45.2C23.5 43.2 27.5 43.2 32 45.2C36.5 47.2 40.5 47.2 44 45.2" stroke="#60A5FA" stroke-width="2.6" stroke-linecap="round"/>
</svg>`;

const styles = StyleSheet.create({
  lockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  textWrap: {
    flexShrink: 1,
  },
  wordmarkRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  wordWash: {
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  wordPro: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
    color: '#2563EB',
  },
  subtitle: {
    fontSize: 11.5,
    marginTop: 1,
  },
});
