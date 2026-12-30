import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { getServices } from '../../src/services/container';
import { useTheme } from '../../src/theme/ThemeProvider';
import { SPACING } from '../../src/theme/tokens';
import type { Supplier } from '../../src/types/domain';
import { Button, Card, EmptyState, ErrorBanner, FormInput, LoadingState } from '../../src/components/ui';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function SuppliersScreen() {
  const { colors } = useTheme();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [name, setName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [address, setAddress] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      setSuppliers(await getServices().inventoryService.listSuppliers(false));
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    try {
      if (!name.trim()) {
        setError('Supplier name is required.');
        return;
      }
      setSaving(true);
      setError(null);
      await getServices().inventoryService.createSupplier({ name, contactNumber, address });
      setName('');
      setContactNumber('');
      setAddress('');
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState message="Loading suppliers..." />;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} onRetry={load} /> : null}
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Add Supplier</Text>
          <FormInput label="Supplier Name *" value={name} onChangeText={setName} placeholder="e.g., Lahore Auto Care Supplies" />
          <FormInput label="Contact Number" value={contactNumber} onChangeText={setContactNumber} keyboardType="phone-pad" />
          <FormInput label="Address" value={address} onChangeText={setAddress} />
          <Button title="Save Supplier" onPress={handleSave} loading={saving} />
        </Card>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Suppliers ({suppliers.length})
        </Text>
        {suppliers.length === 0 ? (
          <EmptyState title="No suppliers added" description="Add suppliers to record inventory purchases." />
        ) : (
          suppliers.map((s) => (
            <Card key={s.id}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>{s.name}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                {[s.contactNumber, s.address].filter(Boolean).join(' · ') || 'No contact info'}
              </Text>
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
});
