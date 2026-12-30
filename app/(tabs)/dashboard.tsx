import React, { useCallback, useEffect, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  CreditCard,
  Plus,
  UserPlus,
  Wrench,
} from 'lucide-react-native';
import { getServices } from '../../src/services/container';
import type { DashboardMetrics } from '../../src/services/dashboard.service';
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
  LedgerStrip,
  LoadingState,
  PageHeader,
  ScreenContainer,
  SegmentedControl,
  useIsDesktop,
} from '../../src/components/ui';
import { type DatePreset, formatDisplayDate, getDateRangeForPreset } from '../../src/utils/date';
import { formatPKR } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

type RecentWashRow = WashRecord & { paidPaisa: Paisa; outstandingPaisa: Paisa };

const PRESETS: Array<{ key: DatePreset; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'this_week', label: 'Week' },
  { key: 'this_month', label: 'Month' },
  { key: 'this_year', label: 'Year' },
];

export default function DashboardScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  const refreshTick = useAppStore((s) => s.refreshTick);
  const businessName = useAppStore((s) => s.businessSettings?.businessName ?? 'WashPRO');

  const [preset, setPreset] = useState<DatePreset>('today');
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [recentWashes, setRecentWashes] = useState<RecentWashRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (selectedPreset: DatePreset) => {
    try {
      setError(null);
      const range = getDateRangeForPreset(selectedPreset);
      const { dashboardService, washService } = getServices();
      const [m, washes] = await Promise.all([
        dashboardService.getMetrics(range),
        washService.listWashes({ startDate: range.startDate, endDate: range.endDate }),
      ]);
      setMetrics(m);
      setRecentWashes(washes.slice(0, 6));
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData(preset);
  }, [preset, refreshTick, loadData]);

  const badgeTone = (status: PaymentStatus) => {
    if (status === 'paid') return 'success';
    if (status === 'partially_paid') return 'warning';
    if (status === 'unpaid') return 'danger';
    return 'neutral';
  };

  const quickLinks = [
    { label: 'Record Daily Summary', route: '/wash/daily-summary' as const, icon: CalendarDays },
    { label: 'Collect Customer Credit', route: '/finance/credit' as const, icon: CreditCard },
    { label: 'Record Operating Expense', route: '/finance/expenses' as const, icon: ArrowUpRight },
    { label: 'Add Customer & Vehicle', route: '/customers/new' as const, icon: UserPlus },
    { label: 'Manage Services & Prices', route: '/services' as const, icon: Wrench },
  ];

  if (loading && !metrics) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <LoadingState message="Loading live operations..." />
      </View>
    );
  }

  const collectionRatio =
    metrics && metrics.totalRevenueEarnedPaisa > 0
      ? Math.min(100, Math.round((metrics.paymentsReceivedPaisa / metrics.totalRevenueEarnedPaisa) * 100))
      : 0;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.scrollContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            loadData(preset);
          }}
        />
      }
    >
      <ScreenContainer style={styles.container}>
        <PageHeader
          title={businessName}
          subtitle={
            metrics
              ? `${formatDisplayDate(metrics.startDate)} – ${formatDisplayDate(metrics.endDate)} · ${metrics.totalWashes} wash${metrics.totalWashes === 1 ? '' : 'es'}`
              : 'Daily operations'
          }
          action={
            <Button
              title="New Wash"
              size="sm"
              onPress={() => router.push('/wash/new')}
              icon={<Plus color="#FFFFFF" size={16} />}
            />
          }
        />

        <SegmentedControl options={PRESETS} value={preset} onChange={setPreset} />

        {error ? <ErrorBanner message={error} onRetry={() => loadData(preset)} /> : null}

        {metrics ? (
          <>
            {/* Unified Financial Ledger Strip */}
            <LedgerStrip
              items={[
                {
                  label: 'Revenue Earned',
                  value: formatPKR(metrics.totalRevenueEarnedPaisa),
                  hint: `${metrics.individualWashCount} indiv · ${metrics.dailySummaryVehicleCount} summary`,
                },
                {
                  label: 'Cash Received',
                  value: formatPKR(metrics.paymentsReceivedPaisa),
                  hint:
                    metrics.totalRevenueEarnedPaisa > 0
                      ? `${collectionRatio}% collected`
                      : 'Actual inflow',
                  tone: 'success',
                },
                {
                  label: 'Expenses',
                  value: formatPKR(metrics.totalExpensesPaisa),
                  hint: 'Operating + COGS + Salary',
                  tone: metrics.totalExpensesPaisa > 0 ? 'danger' : 'default',
                },
                {
                  label: 'Estimated Profit',
                  value: formatPKR(metrics.estimatedProfitPaisa),
                  hint: `Net cash ${formatPKR(metrics.netCashMovementPaisa, { signed: true })}`,
                  tone: metrics.estimatedProfitPaisa >= 0 ? 'primary' : 'danger',
                },
              ]}
            />

            {/* Main 2-Column Operations Workspace */}
            <View style={[styles.splitLayout, isDesktop && styles.splitLayoutDesktop]}>
              {/* Primary Column: Recent Washes & Collection Bar */}
              <View style={[styles.mainCol, isDesktop && { flex: 1.65 }]}>
                <Card padded={false}>
                  <View style={[styles.panelHeader, { borderBottomColor: colors.hairline }]}>
                    <View>
                      <Text style={[styles.panelTitle, { color: colors.textPrimary }]}>
                        Recent Washes
                      </Text>
                      <Text style={[styles.panelSub, { color: colors.textMuted }]}>
                        Showing latest entries for the selected period
                      </Text>
                    </View>
                    <Button
                      title="View All"
                      variant="ghost"
                      size="sm"
                      onPress={() => router.push('/(tabs)/washes')}
                    />
                  </View>

                  {recentWashes.length === 0 ? (
                    <View style={{ padding: SPACING.lg }}>
                      <EmptyState
                        title="No washes in this period"
                        description="Record a wash to populate live revenue, cashbook entries, and customer history."
                        actionLabel="Record Wash"
                        onAction={() => router.push('/wash/new')}
                      />
                    </View>
                  ) : (
                    recentWashes.map((w, idx) => (
                      <Pressable
                        key={w.id}
                        onPress={() => router.push(`/wash/${w.id}`)}
                        style={({ pressed }) => [
                          styles.ledgerRow,
                          idx > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                          pressed && { backgroundColor: colors.surfaceSubtle },
                        ]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.rowPrimary, { color: colors.textPrimary }]}>
                            {w.washNumber}
                            {w.registrationSnapshot ? ` · ${w.registrationSnapshot}` : ''}
                          </Text>
                          <Text style={[styles.rowSecondary, { color: colors.textMuted }]}>
                            {formatDisplayDate(w.washDate)} at {w.washTime}
                          </Text>
                        </View>
                        <View style={styles.rowRight}>
                          <Text style={[styles.rowAmount, TABULAR_NUMS, { color: colors.textPrimary }]}>
                            {formatPKR(w.grandTotalPaisa)}
                          </Text>
                          <Badge
                            label={w.paymentStatus.replace('_', ' ')}
                            tone={badgeTone(w.paymentStatus)}
                          />
                        </View>
                      </Pressable>
                    ))
                  )}
                </Card>

                {/* Revenue vs Cash Collection Progress */}
                {metrics.totalRevenueEarnedPaisa > 0 ? (
                  <Card style={{ gap: 10 }}>
                    <View style={styles.rowBetween}>
                      <Text style={[styles.panelTitle, { color: colors.textPrimary }]}>
                        Collection Progress
                      </Text>
                      <Text style={[TABULAR_NUMS, { color: colors.textSecondary, fontSize: 13, fontWeight: '600' }]}>
                        {collectionRatio}% received
                      </Text>
                    </View>
                    <View style={[styles.barTrack, { backgroundColor: colors.surfaceSubtle }]}>
                      <View
                        style={[
                          styles.barFill,
                          { width: `${collectionRatio}%`, backgroundColor: colors.success },
                        ]}
                      />
                    </View>
                    <View style={styles.rowBetween}>
                      <Text style={[TABULAR_NUMS, { color: colors.textMuted, fontSize: 12 }]}>
                        Received: {formatPKR(metrics.paymentsReceivedPaisa)}
                      </Text>
                      <Text style={[TABULAR_NUMS, { color: colors.textMuted, fontSize: 12 }]}>
                        Earned: {formatPKR(metrics.totalRevenueEarnedPaisa)}
                      </Text>
                    </View>
                  </Card>
                ) : null}
              </View>

              {/* Secondary Utility Column: Business Health & Quick Actions */}
              <View style={[styles.sideCol, isDesktop && { flex: 1 }]}>
                <Card padded={false}>
                  <View style={[styles.panelHeader, { borderBottomColor: colors.hairline }]}>
                    <Text style={[styles.panelTitle, { color: colors.textPrimary }]}>
                      Standing Balances
                    </Text>
                  </View>
                  <View style={styles.statList}>
                    <Pressable
                      onPress={() => router.push('/finance/credit')}
                      style={[styles.statRow, { borderBottomColor: colors.hairline }]}
                    >
                      <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                        Outstanding Credit
                      </Text>
                      <Text
                        style={[
                          styles.statValue,
                          TABULAR_NUMS,
                          { color: metrics.outstandingCreditPaisa > 0 ? colors.warning : colors.textPrimary },
                        ]}
                      >
                        {formatPKR(metrics.outstandingCreditPaisa)}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => router.push('/customers')}
                      style={[styles.statRow, { borderBottomColor: colors.hairline }]}
                    >
                      <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                        Registered Customers
                      </Text>
                      <Text style={[styles.statValue, TABULAR_NUMS, { color: colors.textPrimary }]}>
                        {metrics.totalCustomers}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => router.push('/(tabs)/employees')}
                      style={[styles.statRow, { borderBottomColor: colors.hairline }]}
                    >
                      <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                        Active Staff
                      </Text>
                      <Text style={[styles.statValue, TABULAR_NUMS, { color: colors.textPrimary }]}>
                        {metrics.totalActiveEmployees}
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => router.push('/inventory')}
                      style={styles.statRowLast}
                    >
                      <Text style={[styles.statLabel, { color: colors.textSecondary }]}>
                        Low-Stock Items
                      </Text>
                      <Badge
                        label={metrics.lowStockItemsCount === 0 ? 'All healthy' : `${metrics.lowStockItemsCount} low`}
                        tone={metrics.lowStockItemsCount > 0 ? 'danger' : 'success'}
                      />
                    </Pressable>
                  </View>
                </Card>

                <Card padded={false}>
                  <View style={[styles.panelHeader, { borderBottomColor: colors.hairline }]}>
                    <Text style={[styles.panelTitle, { color: colors.textPrimary }]}>
                      Common Tasks
                    </Text>
                  </View>
                  {quickLinks.map((item, idx) => {
                    const Icon = item.icon;
                    return (
                      <Pressable
                        key={item.label}
                        onPress={() => router.push(item.route)}
                        style={({ pressed }) => [
                          styles.shortcutRow,
                          idx > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                          pressed && { backgroundColor: colors.surfaceSubtle },
                        ]}
                      >
                        <Icon size={16} strokeWidth={1.8} color={colors.textSecondary} />
                        <Text style={[styles.shortcutLabel, { color: colors.textPrimary }]}>
                          {item.label}
                        </Text>
                        <ChevronRight size={15} color={colors.textMuted} />
                      </Pressable>
                    );
                  })}
                </Card>
              </View>
            </View>
          </>
        ) : null}
      </ScreenContainer>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: SPACING.lg,
    paddingBottom: 40,
  },
  container: {
    gap: SPACING.lg,
  },
  splitLayout: {
    gap: SPACING.lg,
  },
  splitLayoutDesktop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  mainCol: {
    gap: SPACING.lg,
  },
  sideCol: {
    gap: SPACING.lg,
  },
  panelHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  panelTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  panelSub: {
    fontSize: 12,
    marginTop: 1,
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
    gap: SPACING.md,
  },
  rowPrimary: {
    fontSize: 14,
    fontWeight: '600',
  },
  rowSecondary: {
    fontSize: 12,
    marginTop: 2,
  },
  rowRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  rowAmount: {
    fontSize: 14,
    fontWeight: '700',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  barTrack: {
    height: 8,
    borderRadius: RADIUS.full,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: RADIUS.full,
  },
  statList: {
    paddingHorizontal: SPACING.lg,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  statRowLast: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
  },
  statLabel: {
    fontSize: 13.5,
  },
  statValue: {
    fontSize: 14,
    fontWeight: '700',
  },
  shortcutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
  },
  shortcutLabel: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
  },
});
