import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { Customer, Paisa, PaymentMethod } from '../../src/types/domain';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FormInput,
  LoadingState,
} from '../../src/components/ui';
import { formatPKR, rupeesToPaisa } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function CreditManagementScreen() {
  const { colors } = useTheme();
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [debtors, setDebtors] = useState<Array<{ customer: Customer; outstandingPaisa: Paisa }>>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<{
    customer: Customer;
    outstandingPaisa: Paisa;
  } | null>(null);
  const [amountRs, setAmountRs] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('pm_cash');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const { creditRepo, paymentRepo } = getServices();
      const [list, pms] = await Promise.all([
        creditRepo.listOutstandingCustomers(),
        paymentRepo.listPaymentMethods(true),
      ]);
      setDebtors(list);
      setPaymentMethods(pms);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCollect = async () => {
    if (!selectedCustomer) return;
    try {
      const amountPaisa = rupeesToPaisa(amountRs || '0');
      if (amountPaisa <= 0) {
        setError('Enter a valid payment amount.');
        return;
      }
      setSaving(true);
      setError(null);
      setSuccess(null);
      const pm = paymentMethods.find((p) => p.id === paymentMethodId);
      const payment = await getServices().paymentService.receiveCustomerPayment({
        customerId: selectedCustomer.customer.id,
        amountPaisa,
        paymentMethodId,
        cashAccountId: pm?.defaultCashAccountId ?? 'acct_cash_drawer',
        notes,
      });
      setSuccess(`Collected ${formatPKR(amountPaisa)} (Receipt ${payment.receiptNumber}).`);
      setSelectedCustomer(null);
      setAmountRs('');
      setNotes('');
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState message="Loading customer credit balances..." />;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} onRetry={load} /> : null}
        {success ? (
          <Card style={{ backgroundColor: colors.successSoft, borderColor: colors.success }}>
            <Text style={{ color: colors.success, fontWeight: '600', fontSize: 13 }}>{success}</Text>
          </Card>
        ) : null}

        {selectedCustomer ? (
          <Card>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Collect Credit — {selectedCustomer.customer.fullName}
            </Text>
            <Text style={{ color: colors.danger, fontWeight: '700', marginBottom: SPACING.md }}>
              Outstanding: {formatPKR(selectedCustomer.outstandingPaisa)}
            </Text>
            <FormInput
              label="Amount Received (PKR)"
              value={amountRs}
              onChangeText={setAmountRs}
              keyboardType="numeric"
              placeholder={String(selectedCustomer.outstandingPaisa / 100)}
            />
            <View style={styles.chipRow}>
              {paymentMethods.map((pm) => {
                const active = paymentMethodId === pm.id;
                return (
                  <Pressable
                    key={pm.id}
                    onPress={() => setPaymentMethodId(pm.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                        borderColor: active ? colors.primaryBlue : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                      {pm.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <FormInput label="Notes (Optional)" value={notes} onChangeText={setNotes} />
            <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
              <Button
                title="Cancel"
                variant="secondary"
                onPress={() => setSelectedCustomer(null)}
                style={{ flex: 1 }}
              />
              <Button title="Record Payment" onPress={handleCollect} loading={saving} style={{ flex: 1 }} />
            </View>
          </Card>
        ) : null}

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Customers with Outstanding Credit ({debtors.length})
        </Text>
        {debtors.length === 0 ? (
          <EmptyState
            title="No outstanding customer credit"
            description="All completed washes have been settled in full."
          />
        ) : (
          debtors.map((d) => (
            <Card key={d.customer.id} style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>
                  {d.customer.fullName}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {d.customer.phone ?? d.customer.customerNumber}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text style={{ color: colors.danger, fontWeight: '700', fontSize: 15 }}>
                  {formatPKR(d.outstandingPaisa)}
                </Text>
                <Button
                  title="Collect"
                  onPress={() => {
                    setSelectedCustomer(d);
                    setAmountRs(String(d.outstandingPaisa / 100));
                  }}
                  style={{ minHeight: 34, paddingHorizontal: 14 }}
                />
              </View>
            </Card>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: RADIUS.full, borderWidth: 1 },
});
