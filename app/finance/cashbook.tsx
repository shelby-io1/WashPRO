import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { SPACING } from '../../src/theme/tokens';
import type { CashAccount, CashMovement, Paisa } from '../../src/types/domain';
import {
  Button,
  Card,
  ErrorBanner,
  FormInput,
  LoadingState,
  MetricCard,
} from '../../src/components/ui';
import { formatDisplayDate, getDateRangeForPreset } from '../../src/utils/date';
import { formatPKR, rupeesToPaisa } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function CashbookScreen() {
  const { colors } = useTheme();
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [accounts, setAccounts] = useState<Array<CashAccount & { currentBalancePaisa: Paisa }>>([]);
  const [movements, setMovements] = useState<CashMovement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Transfer state (Cash Drawer -> Bank or Bank -> Cash Drawer)
  const [transferAmountRs, setTransferAmountRs] = useState('');
  const [cashToBank, setCashToBank] = useState(true);
  const [transferring, setTransferring] = useState(false);

  // Physical Cash Reconciliation state
  const [physicalCashRs, setPhysicalCashRs] = useState('');
  const [postAdjustment, setPostAdjustment] = useState(false);
  const [reconciling, setReconciling] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const { cashbookRepo } = getServices();
      const range = getDateRangeForPreset('this_month');
      const [accts, movs] = await Promise.all([
        cashbookRepo.listAccounts(),
        cashbookRepo.listMovements(range),
      ]);
      setAccounts(accts);
      setMovements(movs);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleTransfer = async () => {
    try {
      const amountPaisa = rupeesToPaisa(transferAmountRs || '0');
      if (amountPaisa <= 0) {
        setError('Enter a valid transfer amount.');
        return;
      }
      setTransferring(true);
      setError(null);
      setFeedback(null);
      await getServices().financialService.transferBetweenAccounts({
        fromAccountId: cashToBank ? 'acct_cash_drawer' : 'acct_bank_main',
        toAccountId: cashToBank ? 'acct_bank_main' : 'acct_cash_drawer',
        amountPaisa,
        notes: cashToBank ? 'Cash deposited to Bank' : 'Cash withdrawn from Bank',
      });
      setTransferAmountRs('');
      setFeedback('Transfer recorded (excluded from P&L revenue/expense).');
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setTransferring(false);
    }
  };

  const handleReconcile = async () => {
    try {
      const physicalPaisa = rupeesToPaisa(physicalCashRs || '0');
      setReconciling(true);
      setError(null);
      setFeedback(null);
      const rec = await getServices().financialService.reconcileCashAccount({
        cashAccountId: 'acct_cash_drawer',
        physicalCountPaisa: physicalPaisa,
        postAdjustment,
        notes: 'Owner physical drawer count',
      });
      setPhysicalCashRs('');
      setFeedback(
        `Cash count recorded. Expected: ${formatPKR(rec.expectedBalancePaisa)}, Actual: ${formatPKR(
          rec.physicalCountPaisa
        )}, Variance: ${formatPKR(rec.variancePaisa, { signed: true })}.`
      );
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setReconciling(false);
    }
  };

  if (loading) return <LoadingState message="Loading cashbook..." />;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} onRetry={load} /> : null}
        {feedback ? (
          <Card style={{ backgroundColor: colors.successSoft, borderColor: colors.success }}>
            <Text style={{ color: colors.success, fontWeight: '600', fontSize: 13 }}>{feedback}</Text>
          </Card>
        ) : null}

        <View style={styles.row}>
          {accounts.map((a) => (
            <MetricCard
              key={a.id}
              label={a.name}
              value={formatPKR(a.currentBalancePaisa)}
              tone="primary"
            />
          ))}
        </View>

        {/* Account Transfer */}
        <Card style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Transfer Between Cash & Bank
          </Text>
          <View style={styles.rowBetween}>
            <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
              Direction: {cashToBank ? 'Cash Drawer → Bank' : 'Bank → Cash Drawer'}
            </Text>
            <Switch value={cashToBank} onValueChange={setCashToBank} />
          </View>
          <FormInput
            label="Transfer Amount (PKR)"
            value={transferAmountRs}
            onChangeText={setTransferAmountRs}
            keyboardType="numeric"
            placeholder="0"
          />
          <Button title="Record Transfer" onPress={handleTransfer} loading={transferring} />
        </Card>

        {/* Physical Cash Count */}
        <Card style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Physical Cash Drawer Reconciliation
          </Text>
          <FormInput
            label="Actual Cash Counted in Drawer (PKR)"
            value={physicalCashRs}
            onChangeText={setPhysicalCashRs}
            keyboardType="numeric"
            placeholder="0"
          />
          <View style={styles.rowBetween}>
            <Text style={{ color: colors.textSecondary, fontSize: 13, flex: 1 }}>
              Post reconciliation adjustment to match physical cash
            </Text>
            <Switch value={postAdjustment} onValueChange={setPostAdjustment} />
          </View>
          <Button
            title="Record Cash Count"
            variant="secondary"
            onPress={handleReconcile}
            loading={reconciling}
          />
        </Card>

        {/* Recent Movements */}
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Recent Cashbook Movements ({movements.length})
        </Text>
        {movements.map((m) => (
          <Card key={m.id} style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: colors.textPrimary, fontWeight: '600', fontSize: 14 }}>
                {m.description || m.movementType.replace('_', ' ')}
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                {formatDisplayDate(m.movementDate)} · {m.movementType.replace('_', ' ')}
              </Text>
            </View>
            <Text
              style={{
                color: m.signedPaisa >= 0 ? colors.success : colors.danger,
                fontWeight: '700',
              }}
            >
              {formatPKR(m.signedPaisa, { signed: true })}
            </Text>
          </Card>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
});
