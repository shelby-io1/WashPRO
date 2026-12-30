import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { getServices } from '../../src/services/container';
import type { CustomerFinancialSummary } from '../../src/database/repositories/interfaces';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { Customer, Paisa, Vehicle, VehicleType, WashRecord } from '../../src/types/domain';
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  FormInput,
  LoadingState,
  MetricCard,
} from '../../src/components/ui';
import { formatPKR } from '../../src/utils/money';
import { formatDisplayDate } from '../../src/utils/date';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function CustomerProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [summary, setSummary] = useState<CustomerFinancialSummary | null>(null);
  const [washes, setWashes] = useState<Array<WashRecord & { paidPaisa: Paisa; outstandingPaisa: Paisa }>>([]);
  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add vehicle inline form
  const [showAddVehicle, setShowAddVehicle] = useState(false);
  const [regNo, setRegNo] = useState('');
  const [vehicleTypeId, setVehicleTypeId] = useState('vt_sedan');
  const [make, setMake] = useState('');
  const [model, setModel] = useState('');
  const [savingVeh, setSavingVeh] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const { customerService, washService, serviceRepo } = getServices();
      const [profile, washList, vts] = await Promise.all([
        customerService.getCustomerProfile(id),
        washService.listWashes({ customerId: id }),
        serviceRepo.listVehicleTypes(true),
      ]);
      if (profile) {
        setCustomer(profile.customer);
        setVehicles(profile.vehicles);
        setSummary(profile.summary);
      }
      setWashes(washList);
      setVehicleTypes(vts);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAddVehicle = async () => {
    if (!id) return;
    try {
      if (!regNo.trim()) {
        setError('Registration number is required.');
        return;
      }
      setSavingVeh(true);
      setError(null);
      await getServices().customerService.addVehicle({
        customerId: id,
        registrationNumber: regNo,
        vehicleTypeId,
        make,
        model,
      });
      setRegNo('');
      setMake('');
      setModel('');
      setShowAddVehicle(false);
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSavingVeh(false);
    }
  };

  if (loading) return <LoadingState message="Loading customer profile..." />;
  if (!customer) {
    return (
      <View style={{ flex: 1, padding: SPACING.lg, backgroundColor: colors.background }}>
        <ErrorBanner message="Customer not found." />
      </View>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <Card style={{ gap: 6 }}>
        <View style={styles.rowBetween}>
          <Text style={[styles.name, { color: colors.textPrimary }]}>{customer.fullName}</Text>
          {summary?.isRegularCustomer ? <Badge label="Regular Customer" tone="success" /> : null}
        </View>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
          {customer.customerNumber}
          {customer.phone ? ` · ${customer.phone}` : ''}
        </Text>
        {customer.address ? (
          <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{customer.address}</Text>
        ) : null}
      </Card>

      {summary ? (
        <View style={styles.metricsGrid}>
          <MetricCard label="Total Washes" value={String(summary.totalWashes)} tone="primary" />
          <MetricCard label="Total Business" value={formatPKR(summary.totalEarnedPaisa)} />
          <MetricCard label="Payments Received" value={formatPKR(summary.totalPaidPaisa)} tone="success" />
          <MetricCard
            label="Outstanding Credit"
            value={formatPKR(summary.outstandingCreditPaisa)}
            tone={summary.outstandingCreditPaisa > 0 ? 'danger' : 'success'}
          />
        </View>
      ) : null}

      {/* Vehicles */}
      <View style={styles.rowBetween}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Registered Vehicles ({vehicles.length})
        </Text>
        <Button
          title={showAddVehicle ? 'Close' : '+ Add Vehicle'}
          variant="ghost"
          onPress={() => setShowAddVehicle((v) => !v)}
          style={{ minHeight: 36, paddingHorizontal: 10 }}
        />
      </View>

      {showAddVehicle ? (
        <Card>
          <FormInput
            label="Registration Number *"
            value={regNo}
            onChangeText={setRegNo}
            placeholder="e.g., LEA-2024-1234"
            autoCapitalize="characters"
          />
          <Text style={[styles.label, { color: colors.textPrimary }]}>Vehicle Type</Text>
          <View style={styles.chipRow}>
            {vehicleTypes.map((vt) => {
              const active = vehicleTypeId === vt.id;
              return (
                <Pressable
                  key={vt.id}
                  onPress={() => setVehicleTypeId(vt.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                      borderColor: active ? colors.primaryBlue : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                    {vt.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <FormInput label="Make (Optional)" value={make} onChangeText={setMake} placeholder="Toyota, Honda..." />
          <FormInput label="Model (Optional)" value={model} onChangeText={setModel} placeholder="Corolla, Civic..." />
          <Button title="Save Vehicle" onPress={handleAddVehicle} loading={savingVeh} />
        </Card>
      ) : null}

      {vehicles.map((v) => (
        <Card key={v.id} style={styles.rowBetween}>
          <View>
            <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>
              {v.registrationNumber}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              {[v.make, v.model, v.color].filter(Boolean).join(' · ') || 'No extra details'}
            </Text>
          </View>
          <Badge
            label={vehicleTypes.find((vt) => vt.id === v.vehicleTypeId)?.name ?? 'Vehicle'}
            tone="info"
          />
        </Card>
      ))}

      {/* Wash History */}
      <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
        Wash History ({washes.length})
      </Text>
      {washes.map((w) => (
        <Pressable key={w.id} onPress={() => router.push(`/wash/${w.id}`)}>
          <Card style={styles.rowBetween}>
            <View>
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>{w.washNumber}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
                {formatDisplayDate(w.washDate)} · {w.registrationSnapshot ?? 'No reg'}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                {formatPKR(w.grandTotalPaisa)}
              </Text>
              <Text style={{ color: w.outstandingPaisa > 0 ? colors.danger : colors.success, fontSize: 12 }}>
                {w.outstandingPaisa > 0 ? `Due: ${formatPKR(w.outstandingPaisa)}` : 'Paid'}
              </Text>
            </View>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 18, fontWeight: '700' },
  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginTop: 4 },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: SPACING.md },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: RADIUS.full, borderWidth: 1 },
});
