import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getServices } from '../../src/services/container';
import type { NamedCategory } from '../../src/database/repositories/finance.repository';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { IncomeRecord, PaymentMethod } from '../../src/types/domain';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FormInput,
  LoadingState,
} from '../../src/components/ui';
import { formatDisplayDate, getDateRangeForPreset } from '../../src/utils/date';
import { formatPKR, rupeesToPaisa } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function IncomeScreen() {
  const { colors } = useTheme();
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [categories, setCategories] = useState<NamedCategory[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [records, setRecords] = useState<IncomeRecord[]>([]);
  const [categoryId, setCategoryId] = useState('icat_product_sale');
  const [paymentMethodId, setPaymentMethodId] = useState('pm_cash');
  const [description, setDescription] = useState('');
  const [amountRs, setAmountRs] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reverseTarget, setReverseTarget] = useState<IncomeRecord | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const { financeRepo, paymentRepo } = getServices();
      const range = getDateRangeForPreset('this_month');
      const [cats, pms, list] = await Promise.all([
        financeRepo.listIncomeCategories(),
        paymentRepo.listPaymentMethods(true),
        financeRepo.listIncome(range),
      ]);
      setCategories(cats);
      setPaymentMethods(pms);
      setRecords(list);
      if (cats.length > 0 && !cats.some((c) => c.id === categoryId)) {
        setCategoryId(cats[0].id);
      }
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [categoryId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    try {
      const amountPaisa = rupeesToPaisa(amountRs || '0');
      if (!description.trim() || amountPaisa <= 0) {
        setError('Description and positive amount are required.');
        return;
      }
      setSaving(true);
      setError(null);
      const pm = paymentMethods.find((p) => p.id === paymentMethodId);
      await getServices().financialService.recordIncome({
        categoryId,
        description,
        amountPaisa,
        paymentMethodId,
        cashAccountId: pm?.defaultCashAccountId ?? 'acct_cash_drawer',
      });
      setDescription('');
      setAmountRs('');
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleReverse = async () => {
    if (!reverseTarget) return;
    try {
      await getServices().financialService.reverseIncome(reverseTarget.id, 'Reversed by owner');
      setReverseTarget(null);
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    }
  };

  if (loading) return <LoadingState message="Loading income records..." />;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} onRetry={load} /> : null}

        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Record Additional Income
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12, marginBottom: SPACING.sm }}>
            Note: Do not re-enter car washes here. Wash revenue is tracked automatically.
          </Text>
          <View style={styles.chipRow}>
            {categories.map((cat) => {
              const active = categoryId === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => setCategoryId(cat.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                      borderColor: active ? colors.primaryBlue : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <FormInput
            label="Description *"
            value={description}
            onChangeText={setDescription}
            placeholder="e.g., Sold car air freshener"
          />
          <FormInput
            label="Amount (PKR) *"
            value={amountRs}
            onChangeText={setAmountRs}
            keyboardType="numeric"
            placeholder="0"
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
          <Button title="Save Income" onPress={handleSave} loading={saving} />
        </Card>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          This Month&apos;s Additional Income ({records.length})
        </Text>
        {records.length === 0 ? (
          <EmptyState title="No additional income recorded" description="Use this screen for non-wash income." />
        ) : (
          records.map((inc) => (
            <Card key={inc.id} style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{inc.description}</Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {formatDisplayDate(inc.incomeDate)}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text style={{ color: colors.success, fontWeight: '700' }}>
                  +{formatPKR(inc.amountPaisa)}
                </Text>
                {inc.status === 'posted' ? (
                  <Pressable onPress={() => setReverseTarget(inc)}>
                    <Text style={{ color: colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                      Reverse
                    </Text>
                  </Pressable>
                ) : (
                  <Badge label="Reversed" tone="neutral" />
                )}
              </View>
            </Card>
          ))
        )}

        <ConfirmDialog
          visible={Boolean(reverseTarget)}
          title="Reverse Posted Income?"
          message="The original income record will be marked Reversed and a counter outflow will be posted to the Cashbook."
          confirmLabel="Reverse Income"
          destructive
          onConfirm={handleReverse}
          onCancel={() => setReverseTarget(null)}
        />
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
