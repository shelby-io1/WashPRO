import React, { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { SPACING } from '../../src/theme/tokens';
import { Button, Card, ErrorBanner, FormInput } from '../../src/components/ui';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function NewCustomerScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    try {
      if (!fullName.trim()) {
        setError('Customer full name is required.');
        return;
      }
      setSaving(true);
      setError(null);
      const created = await getServices().customerService.createCustomer({
        fullName,
        phone,
        whatsappNumber: whatsappNumber || phone,
        address,
        notes,
      });
      triggerRefresh();
      router.replace(`/customers/${created.id}`);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} /> : null}
        <Card>
          <FormInput
            label="Full Name *"
            value={fullName}
            onChangeText={setFullName}
            placeholder="e.g., Muhammad Usman"
          />
          <FormInput
            label="Primary Phone"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="03XX-XXXXXXX"
          />
          <FormInput
            label="WhatsApp Number (defaults to phone)"
            value={whatsappNumber}
            onChangeText={setWhatsappNumber}
            keyboardType="phone-pad"
            placeholder="03XX-XXXXXXX"
          />
          <FormInput
            label="Address (Optional)"
            value={address}
            onChangeText={setAddress}
            placeholder="Street / Area"
          />
          <FormInput
            label="Notes (Optional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Preferences or remarks"
            multiline
          />
          <Button title="Save Customer" onPress={handleSave} loading={saving} />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, paddingBottom: 40 },
});
