import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Plus, Search } from 'lucide-react-native';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { Customer } from '../../src/types/domain';
import { Badge, Button, Card, EmptyState, ErrorBanner, LoadingState } from '../../src/components/ui';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function CustomersScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const refreshTick = useAppStore((s) => s.refreshTick);
  const [query, setQuery] = useState('');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const list = await getServices().customerService.searchCustomers(query);
      setCustomers(list);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [query]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={styles.topBar}>
        <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Search color={colors.textSecondary} size={18} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search name, phone, WhatsApp, or reg #..."
            placeholderTextColor={colors.textSecondary}
            style={[styles.searchInput, { color: colors.textPrimary }]}
          />
        </View>
        <Button
          title="Add Customer"
          onPress={() => router.push('/customers/new')}
          icon={<Plus color="#FFF" size={18} />}
        />
      </View>

      {error ? (
        <View style={{ paddingHorizontal: SPACING.lg }}>
          <ErrorBanner message={error} onRetry={load} />
        </View>
      ) : null}

      {loading ? (
        <LoadingState message="Loading customers..." />
      ) : (
        <FlatList
          data={customers}
          keyExtractor={(c) => c.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <EmptyState
              title="No matching customers"
              description="Add a customer profile to track their vehicles, wash history, and credit balance."
              actionLabel="Add Customer"
              onAction={() => router.push('/customers/new')}
            />
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(`/customers/${item.id}`)}>
              <Card style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.name, { color: colors.textPrimary }]}>{item.fullName}</Text>
                  <Text style={[styles.meta, { color: colors.textSecondary }]}>
                    {item.customerNumber}
                    {item.phone ? ` · ${item.phone}` : ''}
                  </Text>
                </View>
                {item.isWalkIn ? <Badge label="Walk-In" tone="info" /> : null}
              </Card>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  topBar: { padding: SPACING.lg, paddingBottom: SPACING.sm, gap: SPACING.sm },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    paddingHorizontal: SPACING.md,
    minHeight: 44,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 15 },
  list: { padding: SPACING.lg, paddingTop: SPACING.sm, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  name: { fontSize: 15, fontWeight: '700' },
  meta: { fontSize: 12, marginTop: 2 },
});
