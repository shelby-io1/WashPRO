import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { CalendarDays, Plus, Search } from 'lucide-react-native';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING, TABULAR_NUMS } from '../../src/theme/tokens';
import type { Paisa, PaymentStatus, WashRecord } from '../../src/types/domain';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  ScreenContainer,
  SegmentedControl,
} from '../../src/components/ui';
import { formatPKR } from '../../src/utils/money';
import { formatDisplayDate } from '../../src/utils/date';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

type WashListItem = WashRecord & { paidPaisa: Paisa; outstandingPaisa: Paisa };

const STATUS_FILTERS: Array<{ key: PaymentStatus | 'all'; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'paid', label: 'Paid' },
  { key: 'partially_paid', label: 'Partial' },
  { key: 'unpaid', label: 'Unpaid' },
  { key: 'cancelled', label: 'Cancelled' },
];

export default function WashesScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const refreshTick = useAppStore((s) => s.refreshTick);

  const [washes, setWashes] = useState<WashListItem[]>([]);
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | 'all'>('all');
  const [searchReg, setSearchReg] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWashes = useCallback(async () => {
    try {
      setError(null);
      const data = await getServices().washService.listWashes({
        paymentStatus: statusFilter === 'all' ? undefined : statusFilter,
        searchRegistration: searchReg.trim() || undefined,
      });
      setWashes(data);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [statusFilter, searchReg]);

  useEffect(() => {
    loadWashes();
  }, [loadWashes, refreshTick]);

  const badgeTone = (status: PaymentStatus) => {
    if (status === 'paid') return 'success';
    if (status === 'partially_paid') return 'warning';
    if (status === 'unpaid') return 'danger';
    return 'neutral';
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.scrollContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadWashes();
          }}
        />
      }
    >
      <ScreenContainer style={styles.container}>
        <PageHeader
          title="Wash Register"
          subtitle={`${washes.length} record${washes.length === 1 ? '' : 's'} shown`}
          action={
            <>
              <Button
                title="Daily Summary"
                variant="secondary"
                size="sm"
                onPress={() => router.push('/wash/daily-summary')}
                icon={<CalendarDays color={colors.textPrimary} size={15} />}
              />
              <Button
                title="New Wash"
                size="sm"
                onPress={() => router.push('/wash/new')}
                icon={<Plus color="#FFFFFF" size={16} />}
              />
            </>
          }
        />

        {/* Toolbar */}
        <View style={styles.toolbar}>
          <View style={[styles.searchBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Search color={colors.textMuted} size={16} />
            <TextInput
              value={searchReg}
              onChangeText={setSearchReg}
              placeholder="Filter by vehicle registration..."
              placeholderTextColor={colors.textMuted}
              style={[styles.searchInput, { color: colors.textPrimary }]}
            />
          </View>
          <SegmentedControl options={STATUS_FILTERS} value={statusFilter} onChange={setStatusFilter} />
        </View>

        {error ? <ErrorBanner message={error} onRetry={loadWashes} /> : null}

        {loading ? (
          <LoadingState message="Loading wash register..." />
        ) : washes.length === 0 ? (
          <EmptyState
            title="No wash records found"
            description="Record a car wash to track multi-service billing, payments, and customer credit."
            actionLabel="New Wash"
            onAction={() => router.push('/wash/new')}
          />
        ) : (
          <Card padded={false}>
            {washes.map((item, idx) => (
              <Pressable
                key={item.id}
                onPress={() => router.push(`/wash/${item.id}`)}
                style={({ pressed }) => [
                  styles.row,
                  idx > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                  pressed && { backgroundColor: colors.surfaceSubtle },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <View style={styles.rowTitleLine}>
                    <Text style={[styles.washNum, { color: colors.textPrimary }]}>
                      {item.washNumber}
                    </Text>
                    {item.registrationSnapshot ? (
                      <Text style={[styles.regText, { color: colors.textSecondary }]}>
                        · {item.registrationSnapshot}
                      </Text>
                    ) : null}
                  </View>
                  <Text style={[styles.meta, { color: colors.textMuted }]}>
                    {formatDisplayDate(item.washDate)} · {item.washTime}
                  </Text>
                </View>

                <View style={styles.amountCol}>
                  <Text style={[styles.totalText, TABULAR_NUMS, { color: colors.textPrimary }]}>
                    {formatPKR(item.grandTotalPaisa)}
                  </Text>
                  <Text
                    style={[
                      styles.subAmt,
                      TABULAR_NUMS,
                      { color: item.outstandingPaisa > 0 ? colors.danger : colors.success },
                    ]}
                  >
                    {item.outstandingPaisa > 0
                      ? `Due ${formatPKR(item.outstandingPaisa)}`
                      : `Paid ${formatPKR(item.paidPaisa)}`}
                  </Text>
                </View>

                <Badge
                  label={item.paymentStatus.replace('_', ' ')}
                  tone={badgeTone(item.paymentStatus)}
                />
              </Pressable>
            ))}
          </Card>
        )}
      </ScreenContainer>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: SPACING.lg, paddingBottom: 40 },
  container: { gap: SPACING.lg },
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm, alignItems: 'center' },
  searchBox: {
    flex: 1,
    minWidth: 220,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    minHeight: 38,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 13,
    gap: SPACING.md,
  },
  rowTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  washNum: { fontSize: 14, fontWeight: '600' },
  regText: { fontSize: 13, fontWeight: '500' },
  meta: { fontSize: 12, marginTop: 2 },
  amountCol: { alignItems: 'flex-end' },
  totalText: { fontSize: 14, fontWeight: '700' },
  subAmt: { fontSize: 11.5, marginTop: 2 },
});
