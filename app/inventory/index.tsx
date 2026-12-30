import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { getServices } from '../../src/services/container';
import type { InventoryCategory } from '../../src/database/repositories/inventory.repository';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { InventoryItem } from '../../src/types/domain';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FormInput,
  LoadingState,
} from '../../src/components/ui';
import { formatPKR, formatQuantity, unitsToMilli } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function InventoryScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const refreshTick = useAppStore((s) => s.refreshTick);
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [categories, setCategories] = useState<InventoryCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('L');
  const [minStock, setMinStock] = useState('2');
  const [categoryId, setCategoryId] = useState('invcat_shampoo');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const { inventoryService } = getServices();
      const [list, cats] = await Promise.all([
        inventoryService.listItems({ activeOnly: true }),
        inventoryService.listCategories(),
      ]);
      setItems(list);
      setCategories(cats);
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
  }, [load, refreshTick]);

  const handleAddItem = async () => {
    try {
      if (!name.trim() || !unit.trim()) {
        setError('Item name and unit of measure are required.');
        return;
      }
      setSaving(true);
      setError(null);
      await getServices().inventoryService.createItem({
        categoryId,
        name,
        unitOfMeasure: unit,
        minStockMilli: unitsToMilli(minStock || '0'),
      });
      setName('');
      setShowAdd(false);
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState message="Loading inventory..." />;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} onRetry={load} /> : null}

        <View style={styles.btnGrid}>
          <Button title="Record Purchase" onPress={() => router.push('/inventory/purchase')} style={styles.halfBtn} />
          <Button title="Consume Stock" variant="secondary" onPress={() => router.push('/inventory/consume')} style={styles.halfBtn} />
          <Button title="Suppliers" variant="secondary" onPress={() => router.push('/inventory/suppliers')} style={styles.halfBtn} />
          <Button title={showAdd ? 'Close' : '+ New Item'} variant="secondary" onPress={() => setShowAdd((v) => !v)} style={styles.halfBtn} />
        </View>

        {showAdd ? (
          <Card>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>New Inventory Item</Text>
            <View style={styles.chipRow}>
              {categories.map((c) => {
                const active = categoryId === c.id;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => setCategoryId(c.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                        borderColor: active ? colors.primaryBlue : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                      {c.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <FormInput label="Item Name *" value={name} onChangeText={setName} placeholder="e.g., Snow Foam Shampoo" />
            <FormInput label="Unit of Measure *" value={unit} onChangeText={setUnit} placeholder="L, kg, pcs" />
            <FormInput label="Minimum Stock Alert Level" value={minStock} onChangeText={setMinStock} keyboardType="numeric" />
            <Button title="Save Item" onPress={handleAddItem} loading={saving} />
          </Card>
        ) : null}

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Supplies Stock ({items.length})
        </Text>
        {items.length === 0 ? (
          <EmptyState
            title="No inventory items yet"
            description="Add car shampoo, wax, polish, and cloths to track stock, low-stock alerts, and weighted-average cost."
            actionLabel="Add Item"
            onAction={() => setShowAdd(true)}
          />
        ) : (
          items.map((item) => {
            const isLow = item.currentStockMilli <= item.minStockMilli;
            return (
              <Card key={item.id} style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>
                    {item.name}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                    WAC: {formatPKR(item.weightedAvgCostPaisa)} / {item.unitOfMeasure} · Min:{' '}
                    {formatQuantity(item.minStockMilli, item.unitOfMeasure)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={{ color: isLow ? colors.danger : colors.textPrimary, fontWeight: '700', fontSize: 15 }}>
                    {formatQuantity(item.currentStockMilli, item.unitOfMeasure)}
                  </Text>
                  <Badge label={isLow ? 'LOW STOCK' : 'OK'} tone={isLow ? 'danger' : 'success'} />
                </View>
              </Card>
            );
          })
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  btnGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  halfBtn: { width: '48.5%' },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: SPACING.md },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADIUS.full, borderWidth: 1 },
});
