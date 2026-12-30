import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { CARD_SHADOW, RADIUS, SPACING, TABULAR_NUMS } from '../../theme/tokens';

export const DESKTOP_BREAKPOINT = 900;

export function useIsDesktop(): boolean {
  const { width } = useWindowDimensions();
  return width >= DESKTOP_BREAKPOINT;
}

// =============================================================================
// ScreenContainer — Responsive max-width workspace on desktop, full on mobile
// =============================================================================
export function ScreenContainer({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  const isDesktop = useIsDesktop();
  return (
    <View
      style={[
        styles.screenContainer,
        isDesktop && styles.screenContainerDesktop,
        style,
      ]}
    >
      {children}
    </View>
  );
}

// =============================================================================
// PageHeader — Clean title, concise context, and primary action (no eyebrows)
// =============================================================================
export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.pageHeader}>
      <View style={{ flex: 1, minWidth: 180 }}>
        <Text style={[styles.pageTitle, { color: colors.textPrimary }]}>{title}</Text>
        {subtitle ? (
          <Text style={[styles.pageSubtitle, { color: colors.textSecondary }]}>{subtitle}</Text>
        ) : null}
      </View>
      {action ? <View style={styles.pageAction}>{action}</View> : null}
    </View>
  );
}

// =============================================================================
// Card — Crisp hairline container with restrained elevation
// =============================================================================
export function Card({
  children,
  style,
  padded = true,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  padded?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.card,
        padded && styles.cardPadded,
        { backgroundColor: colors.surface, borderColor: colors.border },
        CARD_SHADOW,
        style,
      ]}
    >
      {children}
    </View>
  );
}

// =============================================================================
// SegmentedControl — Tactile track for period/status switching
// =============================================================================
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ key: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.segmentedTrack,
        { backgroundColor: colors.surfaceSubtle, borderColor: colors.border },
      ]}
    >
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <Pressable
            key={opt.key}
            onPress={() => onChange(opt.key)}
            style={({ pressed }) => [
              styles.segmentedItem,
              active && {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: 1,
              },
              !active && pressed && { opacity: 0.7 },
            ]}
          >
            <Text
              numberOfLines={1}
              style={[
                styles.segmentedText,
                {
                  color: active ? colors.textPrimary : colors.textSecondary,
                  fontWeight: active ? '600' : '500',
                },
              ]}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// =============================================================================
// LedgerStrip — Unified horizontal financial bar with hairline dividers
// =============================================================================
export interface LedgerItem {
  label: string;
  value: string;
  hint?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'primary';
}

export function LedgerStrip({ items }: { items: LedgerItem[] }) {
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();

  const resolveColor = (tone?: LedgerItem['tone']) => {
    if (tone === 'success') return colors.success;
    if (tone === 'warning') return colors.warning;
    if (tone === 'danger') return colors.danger;
    if (tone === 'primary') return colors.primaryBlue;
    return colors.textPrimary;
  };

  return (
    <Card padded={false} style={styles.ledgerCard}>
      <View style={[styles.ledgerGrid, isDesktop && styles.ledgerGridDesktop]}>
        {items.map((item, idx) => (
          <View
            key={item.label}
            style={[
              styles.ledgerCell,
              isDesktop
                ? idx > 0 && { borderLeftWidth: 1, borderLeftColor: colors.hairline }
                : [
                    styles.ledgerCellMobile,
                    idx % 2 === 1 && { borderLeftWidth: 1, borderLeftColor: colors.hairline },
                    idx >= 2 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                  ],
            ]}
          >
            <Text style={[styles.ledgerLabel, { color: colors.textSecondary }]} numberOfLines={1}>
              {item.label}
            </Text>
            <Text
              style={[styles.ledgerValue, TABULAR_NUMS, { color: resolveColor(item.tone) }]}
              numberOfLines={1}
            >
              {item.value}
            </Text>
            {item.hint ? (
              <Text style={[styles.ledgerHint, { color: colors.textMuted }]} numberOfLines={1}>
                {item.hint}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </Card>
  );
}

// =============================================================================
// Button — Consistent shape, size, and tactile states
// =============================================================================
export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  disabled = false,
  loading = false,
  style,
  icon,
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
  icon?: React.ReactNode;
}) {
  const { colors } = useTheme();

  const bgColor =
    variant === 'primary'
      ? colors.primaryBlue
      : variant === 'danger'
        ? colors.danger
        : variant === 'secondary'
          ? colors.surface
          : 'transparent';

  const borderColor = variant === 'secondary' ? colors.border : 'transparent';

  const textColor =
    variant === 'primary' || variant === 'danger'
      ? colors.textOnPrimary
      : variant === 'ghost'
        ? colors.primaryBlue
        : colors.textPrimary;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        size === 'sm' && styles.buttonSm,
        {
          backgroundColor: bgColor,
          borderColor,
          borderWidth: variant === 'secondary' ? 1 : 0,
          opacity: disabled || loading ? 0.5 : pressed ? 0.82 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={textColor} />
      ) : (
        <View style={styles.buttonContent}>
          {icon}
          <Text style={[styles.buttonText, size === 'sm' && { fontSize: 13 }, { color: textColor }]}>
            {title}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

// =============================================================================
// FormInput
// =============================================================================
export function FormInput({
  label,
  error,
  ...props
}: TextInputProps & { label: string; error?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.inputGroup}>
      <Text style={[styles.label, { color: colors.textPrimary }]}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.textMuted}
        {...props}
        style={[
          styles.input,
          {
            backgroundColor: colors.inputBg,
            borderColor: error ? colors.danger : colors.border,
            color: colors.textPrimary,
          },
          props.style,
        ]}
      />
      {error ? (
        <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
      ) : null}
    </View>
  );
}

// =============================================================================
// Badge — Quiet semantic status pill
// =============================================================================
export function Badge({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'success' | 'warning' | 'danger' | 'info' | 'neutral';
}) {
  const { colors } = useTheme();
  const map = {
    success: { bg: colors.successSoft, fg: colors.success },
    warning: { bg: colors.warningSoft, fg: colors.warning },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
    info: { bg: colors.infoSoft, fg: colors.primaryBlue },
    neutral: { bg: colors.surfaceSubtle, fg: colors.textSecondary },
  };
  const { bg, fg } = map[tone];
  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <Text style={[styles.badgeText, { color: fg }]}>{label}</Text>
    </View>
  );
}

// =============================================================================
// MetricCard — Retained for focused sub-screen KPIs with tabular numerals
// =============================================================================
export function MetricCard({
  label,
  value,
  subtitle,
  tone = 'default',
  style,
}: {
  label: string;
  value: string;
  subtitle?: string;
  tone?: 'default' | 'success' | 'warning' | 'danger' | 'primary';
  style?: ViewStyle;
}) {
  const { colors } = useTheme();
  const accentColor =
    tone === 'success'
      ? colors.success
      : tone === 'warning'
        ? colors.warning
        : tone === 'danger'
          ? colors.danger
          : tone === 'primary'
            ? colors.primaryBlue
            : colors.textPrimary;

  return (
    <Card style={{ ...styles.metricCard, ...style }}>
      <Text style={[styles.metricLabel, { color: colors.textSecondary }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.metricValue, TABULAR_NUMS, { color: accentColor }]} numberOfLines={1}>
        {value}
      </Text>
      {subtitle ? (
        <Text style={[styles.metricSub, { color: colors.textMuted }]} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </Card>
  );
}

// =============================================================================
// Skeleton Loading State (replaces bare spinners in content areas)
// =============================================================================
export function LoadingState({ message }: { message?: string }) {
  const { colors } = useTheme();
  return (
    <ScreenContainer style={{ padding: SPACING.lg, gap: SPACING.md }}>
      <View style={[styles.skeletonBlock, { height: 28, width: '35%', backgroundColor: colors.skeleton }]} />
      <View style={[styles.skeletonBlock, { height: 92, width: '100%', backgroundColor: colors.skeleton }]} />
      <View style={[styles.skeletonBlock, { height: 180, width: '100%', backgroundColor: colors.skeleton }]} />
      {message ? (
        <Text style={{ color: colors.textMuted, fontSize: 12, textAlign: 'center', marginTop: 4 }}>
          {message}
        </Text>
      ) : null}
    </ScreenContainer>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.emptyBox, { borderColor: colors.border, backgroundColor: colors.surfaceSubtle }]}>
      <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>{title}</Text>
      <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>{description}</Text>
      {actionLabel && onAction ? (
        <Button title={actionLabel} size="sm" onPress={onAction} style={{ marginTop: SPACING.md }} />
      ) : null}
    </View>
  );
}

export function ErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  const { colors } = useTheme();
  return (
    <View
      style={[
        styles.errorBanner,
        { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
      ]}
    >
      <Text style={[styles.errorBannerText, { color: colors.danger }]}>{message}</Text>
      {onRetry ? (
        <Pressable onPress={onRetry} style={{ marginTop: SPACING.xs }}>
          <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 13 }}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// =============================================================================
// ConfirmDialog
// =============================================================================
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.modalOverlay}>
        <View
          style={[
            styles.modalCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>{title}</Text>
          <Text style={[styles.modalMessage, { color: colors.textSecondary }]}>{message}</Text>
          <View style={styles.modalActions}>
            <Button title="Cancel" variant="secondary" onPress={onCancel} style={{ flex: 1 }} />
            <Button
              title={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              onPress={onConfirm}
              style={{ flex: 1 }}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  screenContainer: {
    width: '100%',
    alignSelf: 'center',
  },
  screenContainerDesktop: {
    maxWidth: 1080,
  },
  pageHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.xs,
  },
  pageTitle: {
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  pageSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  pageAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  card: {
    borderRadius: RADIUS.md,
    borderWidth: 1,
  },
  cardPadded: {
    padding: SPACING.lg,
  },
  segmentedTrack: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  segmentedItem: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADIUS.xs,
    borderColor: 'transparent',
    borderWidth: 1,
  },
  segmentedText: {
    fontSize: 13,
  },
  ledgerCard: {
    overflow: 'hidden',
  },
  ledgerGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  ledgerGridDesktop: {
    flexWrap: 'nowrap',
  },
  ledgerCell: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: SPACING.lg,
  },
  ledgerCellMobile: {
    flexBasis: '50%',
    flexGrow: 0,
  },
  ledgerLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  ledgerValue: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.4,
    marginTop: 4,
  },
  ledgerHint: {
    fontSize: 11,
    marginTop: 3,
  },
  button: {
    minHeight: 42,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonSm: {
    minHeight: 36,
    paddingHorizontal: SPACING.md,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  buttonText: {
    fontSize: 14,
    fontWeight: '600',
  },
  inputGroup: {
    marginBottom: SPACING.md,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    minHeight: 42,
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    fontSize: 14,
  },
  errorText: {
    fontSize: 12,
    marginTop: 4,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADIUS.xs,
    alignSelf: 'flex-start',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },
  metricCard: {
    flex: 1,
    minWidth: '46%',
    padding: SPACING.md,
  },
  metricLabel: {
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 4,
  },
  metricValue: {
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  metricSub: {
    fontSize: 11,
    marginTop: 3,
  },
  skeletonBlock: {
    borderRadius: RADIUS.sm,
    opacity: 0.7,
  },
  emptyBox: {
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: RADIUS.md,
    paddingVertical: SPACING.xxl,
    paddingHorizontal: SPACING.xl,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 4,
  },
  emptyDesc: {
    fontSize: 13,
    textAlign: 'center',
    maxWidth: 360,
    lineHeight: 19,
  },
  errorBanner: {
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
  },
  errorBannerText: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xl,
  },
  modalCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: RADIUS.lg,
    borderWidth: 1,
    padding: SPACING.xl,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: SPACING.sm,
  },
  modalMessage: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: SPACING.xl,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
});
