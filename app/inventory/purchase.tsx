import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { InventoryItem, Supplier } from '../../src/types/domain';
import { Button, Card, EmptyState, ErrorBanner, FormInput, LoadingState } from '../../src/components/ui';
import { calculateMilliCostPaisa, formatPKR, rupeesToPaisa, unitsToMilli } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function InventoryPurchaseScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('');
  const [unitPriceRs, setUnitPriceRs] = useState('');
  const [paidRs, setPaidRs] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { inventoryService } = getServices();
      const [sups, invs] = await Promise.all([
        inventoryService.listSuppliers(true),
        inventoryService.listItems({ activeOnly: true }),
      ]);
      setSuppliers(sups);
      setItems(invs);
      if (sups.length > 0 && !supplierId) setSupplierId(sups[0].id);
      if (invs.length > 0 && !itemId) setItemId(invs[0].id);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [supplierId, itemId]);

  useEffect(() => {
    load();
  }, [load]);

  const estimatedTotal = (() => {
    try {
      const qm = unitsToMilli(qty || '0');
      const up = rupeesToPaisa(unitPriceRs || '0');
      return calculateMilliCostPaisa(qm, up);
    } catch {
      return 0;
    }
  })();

  const handleSave = async () => {
    try {
      if (!supplierId || !itemId) {
        setError('Please select a supplier and an inventory item.');
        return;
      }
      const quantityMilli = unitsToMilli(qty || '0');
      const unitPricePaisa = rupeesToPaisa(unitPriceRs || '0');
      const amountPaidPaisa = rupeesToPaisa(paidRs || '0');
      setSaving(true);
      setError(null);
      await getServices().inventoryService.recordPurchase({
        supplierId,
        items: [{ inventoryItemId: itemId, quantityMilli, unitPricePaisa }],
        amountPaidPaisa,
        paymentMethodId: 'pm_cash',
        notes,
      });
      triggerRefresh();
      router.back();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState message="Preparing purchase form..." />;

  if (suppliers.length === 0 || items.length === 0) {
    return (
      <View style={{ flex: 1, padding: SPACING.lg, backgroundColor: colors.background }}>
        <EmptyState
          title="Setup needed first"
          description="Add at least one Supplier and one Inventory Item before recording a stock purchase."
          actionLabel="Manage Suppliers"
          onAction={() => router.push('/inventory/suppliers')}
        />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} /> : null}
        <Card>
          <Text style={[styles.label, { color: colors.textPrimary }]}>Supplier</Text>
          <View style={styles.chipRow}>
            {suppliers.map((s) => {
              const active = supplierId === s.id;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => setSupplierId(s.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                      borderColor: active ? colors.primaryBlue : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                    {s.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, { color: colors.textPrimary }]}>Inventory Item</Text>
          <View style={styles.chipRow}>
            {items.map((it) => {
              const active = itemId === it.id;
              return (
                <Pressable
                  key={it.id}
                  onPress={() => setItemId(it.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                      borderColor: active ? colors.primaryBlue : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                    {it.name} ({it.unitOfMeasure})
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <FormInput label="Quantity *" value={qty} onChangeText={setQty} keyboardType="numeric" placeholder="e.g., 10" />
          <FormInput label="Unit Price (PKR) *" value={unitPriceRs} onChangeText={setUnitPriceRs} keyboardType="numeric" placeholder="e.g., 450" />
          <Text style={{ color: colors.primaryBlue, fontWeight: '700', marginBottom: SPACING.md }}>
            Total Purchase Cost: {formatPKR(estimatedTotal)}
          </Text>
          <FormInput
            label="Amount Paid Now (PKR)"
            value={paidRs}
            onChangeText={setPaidRs}
            keyboardType="numeric"
            placeholder={String(estimatedTotal / 100)}
          />
          <FormInput label="Notes (Optional)" value={notes} onChangeText={setNotes} />
          <Button title="Save Stock Purchase" onPress={handleSave} loading={saving} />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, paddingBottom: 40 },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: RADIUS.full, borderWidth: 1 },
});
