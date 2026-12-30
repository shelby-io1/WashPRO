import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  CreditCard,
  FileText,
} from 'lucide-react-native';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { SPACING, TABULAR_NUMS } from '../../src/theme/tokens';
import type { CashAccount, Paisa, ProfitAndLossSummary } from '../../src/types/domain';
import {
  Card,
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

const PRESETS: Array<{ key: DatePreset; label: string }> = [
  { key: 'today', label: 'Today' },
  { key: 'this_week', label: 'Week' },
  { key: 'this_month', label: 'Month' },
  { key: 'this_year', label: 'Year' },
];

export default function FinanceScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();
  const refreshTick = useAppStore((s) => s.refreshTick);

  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [accounts, setAccounts] = useState<Array<CashAccount & { currentBalancePaisa: Paisa }>>([]);
  const [pnl, setPnl] = useState<ProfitAndLossSummary | null>(null);
  const [outstandingTotal, setOutstandingTotal] = useState<Paisa>(0);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (selectedPreset: DatePreset) => {
    try {
      setError(null);
      const { cashbookRepo, creditRepo, financialService } = getServices();
      const range = getDateRangeForPreset(selectedPreset);
      const [accts, debtors, pnlSummary] = await Promise.all([
        cashbookRepo.listAccounts(),
        creditRepo.listOutstandingCustomers(),
        financialService.getProfitAndLoss(range),
      ]);
      setAccounts(accts);
      setOutstandingTotal(debtors.reduce((sum, d) => sum + d.outstandingPaisa, 0));
      setPnl(pnlSummary);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load(preset);
  }, [load, preset, refreshTick]);

  const financeLinks = [
    {
      title: 'Invoices & PDF Sharing',
      subtitle: 'Immutable snapshots, offline PDFs & WhatsApp share',
      icon: FileText,
      route: '/invoices' as const,
    },
    {
      title: 'Customer Credit Ledger',
      subtitle: `Receivable: ${formatPKR(outstandingTotal)}`,
      icon: CreditCard,
      route: '/finance/credit' as const,
    },
    {
      title: 'Operating Expenses',
      subtitle: 'Utilities, rent, repairs & reversal corrections',
      icon: ArrowUpRight,
      route: '/finance/expenses' as const,
    },
    {
      title: 'Additional Income',
      subtitle: 'Non-wash product sales & other income',
      icon: ArrowDownLeft,
      route: '/finance/income' as const,
    },
    {
      title: 'Cashbook, Transfers & Cash Count',
      subtitle: 'Account movements, Cash ↔ Bank & drawer count',
      icon: BookOpen,
      route: '/finance/cashbook' as const,
    },
  ];

  if (loading && !pnl) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <LoadingState message="Loading financial statements..." />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.scrollContent}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            load(preset);
          }}
        />
      }
    >
      <ScreenContainer style={styles.container}>
        <PageHeader
          title="Finance"
          subtitle={
            pnl
              ? `Statement for ${formatDisplayDate(pnl.startDate)} – ${formatDisplayDate(pnl.endDate)}`
              : 'Cashbook, credit & P&L'
          }
        />

        <SegmentedControl options={PRESETS} value={preset} onChange={setPreset} />

        {error ? <ErrorBanner message={error} onRetry={() => load(preset)} /> : null}

        <LedgerStrip
          items={[
            ...accounts.map((a) => ({
              label: a.name,
              value: formatPKR(a.currentBalancePaisa),
              hint: a.accountType.replace('_', ' '),
            })),
            {
              label: 'Customer Credit',
              value: formatPKR(outstandingTotal),
              hint: 'Unpaid receivable',
              tone: outstandingTotal > 0 ? ('warning' as const) : ('default' as const),
            },
            {
              label: 'Net Profit',
              value: formatPKR(pnl?.netProfitPaisa ?? 0),
              hint: 'Earned basis',
              tone: (pnl?.netProfitPaisa ?? 0) >= 0 ? ('success' as const) : ('danger' as const),
            },
          ]}
        />

        <View style={[styles.split, isDesktop && styles.splitDesktop]}>
          {/* Profit & Loss Statement */}
          {pnl ? (
            <Card padded={false} style={{ flex: 1.3 }}>
              <View style={[styles.panelHeader, { borderBottomColor: colors.hairline }]}>
                <Text style={[styles.panelTitle, { color: colors.textPrimary }]}>
                  Profit & Loss Statement
                </Text>
              </View>
              <View style={styles.statementBody}>
                <View style={[styles.lineRow, { borderBottomColor: colors.hairline }]}>
                  <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>Wash Revenue Earned</Text>
                  <Text style={[styles.lineVal, TABULAR_NUMS, { color: colors.textPrimary }]}>
                    {formatPKR(pnl.totalWashRevenuePaisa)}
                  </Text>
                </View>
                <View style={[styles.lineRow, { borderBottomColor: colors.hairline }]}>
                  <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>Other Income</Text>
                  <Text style={[styles.lineVal, TABULAR_NUMS, { color: colors.textPrimary }]}>
                    {formatPKR(pnl.otherIncomePaisa)}
                  </Text>
                </View>
                <View style={[styles.lineRow, { borderBottomColor: colors.hairline }]}>
                  <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>Cost of Goods Consumed</Text>
                  <Text style={[styles.lineVal, TABULAR_NUMS, { color: colors.danger }]}>
                    -{formatPKR(pnl.costOfGoodsConsumedPaisa)}
                  </Text>
                </View>
                <View style={[styles.lineRow, { borderBottomColor: colors.hairline }]}>
                  <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>Operating Expenses</Text>
                  <Text style={[styles.lineVal, TABULAR_NUMS, { color: colors.danger }]}>
                    -{formatPKR(pnl.operatingExpensesPaisa)}
                  </Text>
                </View>
                <View style={[styles.lineRow, { borderBottomColor: colors.border }]}>
                  <Text style={{ color: colors.textSecondary, fontSize: 13.5 }}>Salary Expense Earned</Text>
                  <Text style={[styles.lineVal, TABULAR_NUMS, { color: colors.danger }]}>
                    -{formatPKR(pnl.salaryExpenseEarnedPaisa)}
                  </Text>
                </View>
                <View style={[styles.lineRow, { borderBottomColor: colors.hairline }]}>
                  <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>Net Profit</Text>
                  <Text
                    style={[
                      TABULAR_NUMS,
                      {
                        color: pnl.netProfitPaisa >= 0 ? colors.success : colors.danger,
                        fontWeight: '700',
                        fontSize: 16,
                      },
                    ]}
                  >
                    {formatPKR(pnl.netProfitPaisa)}
                  </Text>
                </View>
                <View style={styles.cashNoteRow}>
                  <Text style={[TABULAR_NUMS, { color: colors.textMuted, fontSize: 12 }]}>
                    Cash Inflow: {formatPKR(pnl.totalPaymentsReceivedPaisa)}
                  </Text>
                  <Text style={[TABULAR_NUMS, { color: colors.textMuted, fontSize: 12 }]}>
                    Cash Outflow: {formatPKR(pnl.totalCashPaidOutPaisa)}
                  </Text>
                </View>
              </View>
            </Card>
          ) : null}

          {/* Finance Modules Directory */}
          <Card padded={false} style={{ flex: 1 }}>
            <View style={[styles.panelHeader, { borderBottomColor: colors.hairline }]}>
              <Text style={[styles.panelTitle, { color: colors.textPrimary }]}>
                Ledgers & Billing
              </Text>
            </View>
            {financeLinks.map((item, idx) => {
              const Icon = item.icon;
              return (
                <Pressable
                  key={item.title}
                  onPress={() => router.push(item.route)}
                  style={({ pressed }) => [
                    styles.menuRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                    pressed && { backgroundColor: colors.surfaceSubtle },
                  ]}
                >
                  <Icon color={colors.textSecondary} size={17} strokeWidth={1.8} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: colors.textPrimary, fontWeight: '600', fontSize: 14 }}>
                      {item.title}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 1 }}>
                      {item.subtitle}
                    </Text>
                  </View>
                  <ChevronRight color={colors.textMuted} size={16} />
                </Pressable>
              );
            })}
          </Card>
        </View>
      </ScreenContainer>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: SPACING.lg, paddingBottom: 40 },
  container: { gap: SPACING.lg },
  split: { gap: SPACING.lg },
  splitDesktop: { flexDirection: 'row', alignItems: 'flex-start' },
  panelHeader: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  panelTitle: { fontSize: 15, fontWeight: '600' },
  statementBody: { paddingHorizontal: SPACING.lg },
  lineRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  lineVal: { fontSize: 14, fontWeight: '600' },
  cashNoteRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 13,
    gap: 12,
  },
});
