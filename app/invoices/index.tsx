import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Search } from 'lucide-react-native';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { Invoice, InvoiceStatus } from '../../src/types/domain';
import { Badge, Card, EmptyState, ErrorBanner, LoadingState } from '../../src/components/ui';
import { formatDisplayDate } from '../../src/utils/date';
import { formatPKR } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

const STATUS_OPTS: Array<{ key: InvoiceStatus | 'all'; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'paid', label: 'Paid' },
  { key: 'partially_paid', label: 'Partial' },
  { key: 'issued', label: 'Unpaid' },
  { key: 'cancelled', label: 'Cancelled' },
];

export default function InvoicesScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const refreshTick = useAppStore((s) => s.refreshTick);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<InvoiceStatus | 'all'>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const list = await getServices().invoiceService.listInvoices({
        search: search.trim() || undefined,
        status: status === 'all' ? undefined : status,
      });
      setInvoices(list);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [search, status]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  const badgeTone = (s: InvoiceStatus) => {
    if (s === 'paid') return 'success';
    if (s === 'partially_paid') return 'warning';
    if (s === 'issued') return 'danger';
    return 'neutral';
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={styles.topBar}>
        <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Search color={colors.textSecondary} size={18} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search invoice #, customer, or reg #..."
            placeholderTextColor={colors.textSecondary}
            style={[styles.searchInput, { color: colors.textPrimary }]}
          />
        </View>
        <View style={styles.filterRow}>
          {STATUS_OPTS.map((opt) => {
            const active = status === opt.key;
            return (
              <Pressable
                key={opt.key}
                onPress={() => setStatus(opt.key)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: active ? colors.primaryBlue : colors.card,
                    borderColor: active ? colors.primaryBlue : colors.border,
                  },
                ]}
              >
                <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                  {opt.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {error ? (
        <View style={{ paddingHorizontal: SPACING.lg }}>
          <ErrorBanner message={error} onRetry={load} />
        </View>
      ) : null}

      {loading ? (
        <LoadingState message="Loading invoices..." />
      ) : (
        <FlatList
          data={invoices}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <EmptyState
              title="No invoices found"
              description="Open any wash record and tap Generate Invoice to issue an immutable PDF invoice."
            />
          }
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(`/invoices/${item.id}`)}>
              <Card style={{ gap: 6 }}>
                <View style={styles.rowBetween}>
                  <Text style={{ color: colors.primaryBlue, fontWeight: '700', fontSize: 15 }}>
                    {item.invoiceNumber}
                  </Text>
                  <Badge label={item.status.replace('_', ' ').toUpperCase()} tone={badgeTone(item.status)} />
                </View>
                <View style={styles.rowBetween}>
                  <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
                    {item.customerNameSnapshot}
                  </Text>
                  <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                    {formatPKR(item.grandTotalPaisa)}
                  </Text>
                </View>
                <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                  {formatDisplayDate(item.issueDate)}
                  {item.vehicleRegistrationSnapshot ? ` · ${item.vehicleRegistrationSnapshot}` : ''}
                  {item.pdfFileUri ? ' · PDF Saved' : ''}
                </Text>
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
  filterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: RADIUS.full, borderWidth: 1 },
  list: { padding: SPACING.lg, paddingTop: SPACING.sm, gap: SPACING.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
