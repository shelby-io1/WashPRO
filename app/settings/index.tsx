import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getDatabaseContext } from '../../src/database/connection';
import { CURRENT_SCHEMA_VERSION, verifyDatabaseIntegrity } from '../../src/database/migrations';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { DateFormatOption, ThemeMode } from '../../src/types/domain';
import { Badge, Button, Card, ErrorBanner, FormInput } from '../../src/components/ui';
import { derivePinHash, generatePinSalt } from '../../src/utils/pin';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function SettingsScreen() {
  const { colors } = useTheme();
  const businessSettings = useAppStore((s) => s.businessSettings);
  const appSettings = useAppStore((s) => s.appSettings);
  const hydrateSettings = useAppStore((s) => s.hydrateSettings);
  const setThemeMode = useAppStore((s) => s.setThemeMode);

  const [businessName, setBusinessName] = useState(businessSettings?.businessName ?? '');
  const [ownerName, setOwnerName] = useState(businessSettings?.ownerName ?? '');
  const [phone, setPhone] = useState(businessSettings?.phone ?? '');
  const [whatsappNumber, setWhatsappNumber] = useState(businessSettings?.whatsappNumber ?? '');
  const [address, setAddress] = useState(businessSettings?.address ?? '');
  const [invoicePrefix, setInvoicePrefix] = useState(businessSettings?.invoicePrefix ?? 'WPRO');
  const [invoiceFooter, setInvoiceFooter] = useState(businessSettings?.invoiceFooter ?? '');
  const [regularThreshold, setRegularThreshold] = useState(
    String(businessSettings?.regularCustomerWashThreshold ?? 5)
  );
  const [dateFormat, setDateFormat] = useState<DateFormatOption>(
    appSettings?.dateFormat ?? 'DD/MM/YYYY'
  );

  // PIN management
  const [newPin, setNewPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [integrityStatus, setIntegrityStatus] = useState<string | null>(null);

  useEffect(() => {
    if (businessSettings) {
      setBusinessName(businessSettings.businessName);
      setOwnerName(businessSettings.ownerName);
      setPhone(businessSettings.phone);
      setWhatsappNumber(businessSettings.whatsappNumber);
      setAddress(businessSettings.address);
      setInvoicePrefix(businessSettings.invoicePrefix);
      setInvoiceFooter(businessSettings.invoiceFooter);
      setRegularThreshold(String(businessSettings.regularCustomerWashThreshold));
    }
  }, [businessSettings]);

  const handleSaveBusiness = async () => {
    try {
      if (!businessName.trim()) {
        setError('Business name is required.');
        return;
      }
      const threshold = Math.max(1, Number(regularThreshold || '5'));
      setSaving(true);
      setError(null);
      setFeedback(null);
      await getServices().settingsRepo.updateBusinessSettings({
        businessName: businessName.trim(),
        ownerName: ownerName.trim(),
        phone: phone.trim(),
        whatsappNumber: whatsappNumber.trim(),
        address: address.trim(),
        invoicePrefix: invoicePrefix.trim().toUpperCase() || 'WPRO',
        invoiceFooter: invoiceFooter.trim(),
        regularCustomerWashThreshold: threshold,
      });
      await getServices().settingsRepo.updateAppSettings({ dateFormat });
      await hydrateSettings();
      setFeedback('Settings saved locally.');
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSetPin = async () => {
    try {
      if (!/^\d{4,6}$/.test(newPin)) {
        setError('PIN must be 4 to 6 numeric digits.');
        return;
      }
      setSaving(true);
      setError(null);
      setFeedback(null);
      const salt = generatePinSalt();
      const hash = derivePinHash(newPin, salt);
      await getServices().settingsRepo.updateAppSettings({
        pinEnabled: true,
        pinSalt: salt,
        pinHash: hash,
      });
      await hydrateSettings();
      setNewPin('');
      setFeedback('Local PIN lock enabled. Remember your PIN — local-only PINs cannot be reset remotely.');
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDisablePin = async () => {
    try {
      setSaving(true);
      setError(null);
      await getServices().settingsRepo.updateAppSettings({
        pinEnabled: false,
        pinSalt: null,
        pinHash: null,
      });
      await hydrateSettings();
      setFeedback('Local PIN lock disabled.');
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleIntegrityCheck = async () => {
    try {
      setError(null);
      const result = await verifyDatabaseIntegrity(getDatabaseContext().executor);
      setIntegrityStatus(
        result.ok
          ? `OK — Schema v${CURRENT_SCHEMA_VERSION}, 0 integrity errors, 0 FK violations.`
          : `Issues found: ${result.integrityErrors.join(', ')} (FK violations: ${result.foreignKeyViolations})`
      );
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    }
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} /> : null}
        {feedback ? (
          <Card style={{ backgroundColor: colors.successSoft, borderColor: colors.success }}>
            <Text style={{ color: colors.success, fontWeight: '600', fontSize: 13 }}>{feedback}</Text>
          </Card>
        ) : null}

        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Business Profile</Text>
          <FormInput label="Business Name *" value={businessName} onChangeText={setBusinessName} />
          <FormInput label="Owner Name" value={ownerName} onChangeText={setOwnerName} />
          <FormInput label="Phone Number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
          <FormInput label="WhatsApp Number" value={whatsappNumber} onChangeText={setWhatsappNumber} keyboardType="phone-pad" />
          <FormInput label="Business Address" value={address} onChangeText={setAddress} />
          <FormInput label="Invoice Prefix" value={invoicePrefix} onChangeText={setInvoicePrefix} autoCapitalize="characters" />
          <FormInput label="Invoice Footer Message" value={invoiceFooter} onChangeText={setInvoiceFooter} />
          <FormInput
            label="Regular Customer Threshold (Washes)"
            value={regularThreshold}
            onChangeText={setRegularThreshold}
            keyboardType="numeric"
          />

          <Text style={[styles.label, { color: colors.textPrimary }]}>Date Format</Text>
          <View style={styles.chipRow}>
            {(['DD/MM/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY'] as DateFormatOption[]).map((fmt) => {
              const active = dateFormat === fmt;
              return (
                <Pressable
                  key={fmt}
                  onPress={() => setDateFormat(fmt)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                      borderColor: active ? colors.primaryBlue : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                    {fmt}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Button title="Save Business Settings" onPress={handleSaveBusiness} loading={saving} />
        </Card>

        <Card style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Theme</Text>
          <View style={styles.chipRow}>
            {(['light', 'dark', 'system'] as ThemeMode[]).map((mode) => {
              const active = (appSettings?.themeMode ?? 'system') === mode;
              return (
                <Pressable
                  key={mode}
                  onPress={() => setThemeMode(mode)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                      borderColor: active ? colors.primaryBlue : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                    {mode.toUpperCase()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <Card style={{ gap: 10 }}>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Local PIN Lock</Text>
            <Badge
              label={appSettings?.pinEnabled ? 'ENABLED' : 'OFF'}
              tone={appSettings?.pinEnabled ? 'success' : 'neutral'}
            />
          </View>
          <Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 18 }}>
            PINs are stored only as a salted cryptographic hash (never plain text). Because WashPRO
            is 100% offline with no cloud server, a forgotten PIN cannot be recovered remotely —
            always keep regular backups.
          </Text>
          <FormInput
            label="Set New 4–6 Digit PIN"
            value={newPin}
            onChangeText={setNewPin}
            keyboardType="numeric"
            secureTextEntry
            maxLength={6}
            placeholder="••••"
          />
          <View style={{ flexDirection: 'row', gap: SPACING.sm }}>
            <Button title="Enable / Update PIN" onPress={handleSetPin} loading={saving} style={{ flex: 1 }} />
            {appSettings?.pinEnabled ? (
              <Button title="Disable PIN" variant="danger" onPress={handleDisablePin} loading={saving} style={{ flex: 1 }} />
            ) : null}
          </View>
        </Card>

        <Card style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Database Health</Text>
          <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
            SQLite WAL · Schema v{CURRENT_SCHEMA_VERSION} · Foreign Keys ON
          </Text>
          {integrityStatus ? (
            <Text style={{ color: colors.primaryBlue, fontSize: 13, fontWeight: '600' }}>
              {integrityStatus}
            </Text>
          ) : null}
          <Button
            title="Run Integrity & Foreign-Key Check"
            variant="secondary"
            onPress={handleIntegrityCheck}
          />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1 },
});
