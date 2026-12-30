import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { InventoryItem, StockMovement } from '../../src/types/domain';
import { Badge, Button, Card, EmptyState, ErrorBanner, FormInput, LoadingState } from '../../src/components/ui';
import { formatDisplayDate } from '../../src/utils/date';
import { formatPKR, formatQuantity, unitsToMilli } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function InventoryConsumeScreen() {
  const { colors } = useTheme();
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('Daily wash consumption');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { inventoryService } = getServices();
      const [invs, movs] = await Promise.all([
        inventoryService.listItems({ activeOnly: true }),
        inventoryService.listStockMovements(),
      ]);
      setItems(invs);
      setMovements(movs);
      if (invs.length > 0 && !itemId) setItemId(invs[0].id);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleConsume = async () => {
    try {
      if (!itemId) {
        setError('Select an inventory item.');
        return;
      }
      const quantityMilli = unitsToMilli(qty || '0');
      setSaving(true);
      setError(null);
      setSuccess(null);
      const mov = await getServices().inventoryService.recordConsumption({
        inventoryItemId: itemId,
        quantityMilli,
        reason,
      });
      setQty('');
      setSuccess(`Consumption recorded (COGS: ${formatPKR(mov.totalCostPaisa)}).`);
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState message="Loading stock movements..." />;

  const itemMap = new Map(items.map((i) => [i.id, i]));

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

        {items.length === 0 ? (
          <EmptyState title="No inventory items" description="Add inventory items first." />
        ) : (
          <Card>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Record Stock Consumption
            </Text>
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
                      {it.name} ({formatQuantity(it.currentStockMilli, it.unitOfMeasure)})
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <FormInput label="Quantity Consumed *" value={qty} onChangeText={setQty} keyboardType="numeric" placeholder="e.g., 0.5" />
            <FormInput label="Reason" value={reason} onChangeText={setReason} />
            <Button title="Record Consumption" onPress={handleConsume} loading={saving} />
          </Card>
        )}

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Stock Movement History ({movements.length})
        </Text>
        {movements.map((m) => {
          const item = itemMap.get(m.inventoryItemId);
          const isIn = m.signedQuantityMilli > 0;
          return (
            <Card key={m.id} style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                  {item?.name ?? 'Item'} · {m.movementType.toUpperCase()}
                </Text>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {formatDisplayDate(m.movementDate)} · {m.reason ?? ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Badge
                  label={`${isIn ? '+' : '-'}${formatQuantity(m.quantityMilli, item?.unitOfMeasure ?? '')}`}
                  tone={isIn ? 'success' : 'warning'}
                />
                <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
                  Cost: {formatPKR(m.totalCostPaisa)}
                </Text>
              </View>
            </Card>
          );
        })}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: RADIUS.full, borderWidth: 1 },
});
