import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Minus, Plus } from 'lucide-react-native';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type {
  Customer,
  Paisa,
  PaymentMethod,
  Vehicle,
  VehicleType,
  WashService,
} from '../../src/types/domain';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FormInput,
  LoadingState,
} from '../../src/components/ui';
import { formatPKR, rupeesToPaisa } from '../../src/utils/money';
import { getKarachiTime, getKarachiToday } from '../../src/utils/date';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

interface SelectedLine {
  service: WashService;
  quantity: number;
  unitPricePaisa: Paisa;
}

export default function NewWashScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [customers, setCustomers] = useState<Customer[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [services, setServices] = useState<WashService[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form fields
  const [washDate, setWashDate] = useState(getKarachiToday());
  const [washTime, setWashTime] = useState(getKarachiTime());
  const [customerId, setCustomerId] = useState('cust_walkin');
  const [vehicleId, setVehicleId] = useState<string | null>(null);
  const [vehicleTypeId, setVehicleTypeId] = useState('vt_sedan');
  const [registration, setRegistration] = useState('');
  const [selectedLines, setSelectedLines] = useState<Record<string, SelectedLine>>({});
  const [discountRs, setDiscountRs] = useState('0');
  const [amountReceivedRs, setAmountReceivedRs] = useState('');
  const [paymentMethodId, setPaymentMethodId] = useState('pm_cash');
  const [notes, setNotes] = useState('');

  const loadInitial = useCallback(async () => {
    try {
      const { customerService, serviceRepo, paymentRepo } = getServices();
      const [custs, vts, srvs, pms] = await Promise.all([
        customerService.searchCustomers(''),
        serviceRepo.listVehicleTypes(true),
        serviceRepo.listServices({ activeOnly: true }),
        paymentRepo.listPaymentMethods(true),
      ]);
      setCustomers(custs);
      setVehicleTypes(vts);
      setServices(srvs);
      setPaymentMethods(pms);
      if (pms.length > 0) setPaymentMethodId(pms[0].id);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    let active = true;
    getServices()
      .customerService.listVehiclesForCustomer(customerId)
      .then((list) => {
        if (!active) return;
        setVehicles(list);
        if (list.length > 0) {
          setVehicleId(list[0].id);
          setVehicleTypeId(list[0].vehicleTypeId);
          setRegistration(list[0].registrationNumber);
        } else {
          setVehicleId(null);
        }
      });
    return () => {
      active = false;
    };
  }, [customerId]);

  const linesArray = useMemo(() => Object.values(selectedLines), [selectedLines]);
  const subtotalPaisa = useMemo(
    () => linesArray.reduce((sum, l) => sum + l.quantity * l.unitPricePaisa, 0),
    [linesArray]
  );

  const discountPaisa = useMemo(() => {
    try {
      return Math.max(0, rupeesToPaisa(discountRs || '0'));
    } catch {
      return 0;
    }
  }, [discountRs]);

  const grandTotalPaisa = Math.max(0, subtotalPaisa - discountPaisa);

  const amountReceivedPaisa = useMemo(() => {
    if (!amountReceivedRs.trim()) return 0;
    try {
      return Math.max(0, rupeesToPaisa(amountReceivedRs));
    } catch {
      return 0;
    }
  }, [amountReceivedRs]);

  const remainingPaisa = Math.max(0, grandTotalPaisa - amountReceivedPaisa);

  const toggleService = (srv: WashService) => {
    setSelectedLines((prev) => {
      const copy = { ...prev };
      if (copy[srv.id]) {
        delete copy[srv.id];
      } else {
        copy[srv.id] = {
          service: srv,
          quantity: 1,
          unitPricePaisa: srv.defaultPricePaisa,
        };
      }
      return copy;
    });
  };

  const adjustQty = (srvId: string, delta: number) => {
    setSelectedLines((prev) => {
      const existing = prev[srvId];
      if (!existing) return prev;
      const nextQty = existing.quantity + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[srvId];
        return copy;
      }
      return { ...prev, [srvId]: { ...existing, quantity: nextQty } };
    });
  };

  const handleSave = async () => {
    try {
      if (linesArray.length === 0) {
        setError('Please select at least one wash service.');
        return;
      }
      if (discountPaisa > subtotalPaisa) {
        setError('Discount cannot exceed subtotal.');
        return;
      }
      if (amountReceivedPaisa > grandTotalPaisa) {
        setError('Amount received cannot exceed the grand total.');
        return;
      }

      setSaving(true);
      setError(null);
      const selectedPm = paymentMethods.find((p) => p.id === paymentMethodId);
      const { wash } = await getServices().washService.createWash({
        washDate,
        washTime,
        customerId,
        vehicleId,
        vehicleTypeId,
        registrationSnapshot: registration || null,
        items: linesArray.map((l) => ({
          serviceId: l.service.id,
          serviceNameSnapshot: l.service.name,
          quantity: l.quantity,
          unitPricePaisa: l.unitPricePaisa,
        })),
        discountPaisa,
        amountReceivedPaisa,
        paymentMethodId,
        cashAccountId: selectedPm?.defaultCashAccountId ?? 'acct_cash_drawer',
        notes,
      });

      triggerRefresh();
      router.replace(`/wash/${wash.id}`);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState message="Preparing wash form..." />;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} /> : null}

        {/* Customer Selection */}
        <Card>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>1. Customer</Text>
            <Button
              title="+ New Customer"
              variant="ghost"
              onPress={() => router.push('/customers/new')}
              style={{ minHeight: 34, paddingHorizontal: 8 }}
            />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {customers.map((c) => {
              const active = customerId === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setCustomerId(c.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                      borderColor: active ? colors.primaryBlue : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                    {c.fullName}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </Card>

        {/* Vehicle Selection */}
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>2. Vehicle Details</Text>
          {vehicles.length > 0 ? (
            <View style={[styles.chipRow, { marginBottom: SPACING.md }]}>
              {vehicles.map((v) => {
                const active = vehicleId === v.id;
                return (
                  <Pressable
                    key={v.id}
                    onPress={() => {
                      setVehicleId(v.id);
                      setVehicleTypeId(v.vehicleTypeId);
                      setRegistration(v.registrationNumber);
                    }}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                        borderColor: active ? colors.primaryBlue : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                      {v.registrationNumber}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          <FormInput
            label="Registration Number (Optional)"
            value={registration}
            onChangeText={setRegistration}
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
        </Card>

        {/* Services Selection */}
        <Card>
          <View style={styles.rowBetween}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>3. Select Services</Text>
            <Button
              title="Manage"
              variant="ghost"
              onPress={() => router.push('/services')}
              style={{ minHeight: 34, paddingHorizontal: 8 }}
            />
          </View>

          {services.length === 0 ? (
            <EmptyState
              title="No active services"
              description="Add wash services first so you can select them here."
              actionLabel="Add Services"
              onAction={() => router.push('/services')}
            />
          ) : (
            <View style={{ gap: SPACING.sm }}>
              {services.map((srv) => {
                const selected = selectedLines[srv.id];
                return (
                  <Pressable
                    key={srv.id}
                    onPress={() => toggleService(srv)}
                    style={[
                      styles.serviceItem,
                      {
                        backgroundColor: selected ? colors.infoSoft : colors.inputBg,
                        borderColor: selected ? colors.primaryBlue : colors.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 14 }}>
                        {srv.name}
                      </Text>
                      <Text style={{ color: colors.primaryBlue, fontWeight: '600', fontSize: 13 }}>
                        {formatPKR(srv.defaultPricePaisa)}
                      </Text>
                    </View>
                    {selected ? (
                      <View style={styles.qtyControl}>
                        <Pressable
                          onPress={() => adjustQty(srv.id, -1)}
                          style={[styles.qtyBtn, { backgroundColor: colors.card }]}
                        >
                          <Minus color={colors.textPrimary} size={16} />
                        </Pressable>
                        <Text style={{ color: colors.textPrimary, fontWeight: '700', minWidth: 20, textAlign: 'center' }}>
                          {selected.quantity}
                        </Text>
                        <Pressable
                          onPress={() => adjustQty(srv.id, 1)}
                          style={[styles.qtyBtn, { backgroundColor: colors.card }]}
                        >
                          <Plus color={colors.textPrimary} size={16} />
                        </Pressable>
                      </View>
                    ) : (
                      <Badge label="Tap to add" tone="neutral" />
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>

        {/* Totals & Payment */}
        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>4. Billing & Payment</Text>
          <View style={styles.rowBetween}>
            <Text style={{ color: colors.textSecondary }}>Subtotal</Text>
            <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
              {formatPKR(subtotalPaisa)}
            </Text>
          </View>

          <FormInput
            label="Discount (PKR)"
            value={discountRs}
            onChangeText={setDiscountRs}
            keyboardType="numeric"
            placeholder="0"
          />

          <View style={[styles.totalBox, { backgroundColor: colors.primaryNavy }]}>
            <Text style={{ color: '#CBD5E1', fontSize: 13 }}>Grand Total</Text>
            <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '700' }}>
              {formatPKR(grandTotalPaisa)}
            </Text>
          </View>

          <View style={styles.quickPayRow}>
            <Button
              title="Paid in Full"
              variant="secondary"
              onPress={() => setAmountReceivedRs(String(grandTotalPaisa / 100))}
              style={{ flex: 1, minHeight: 40 }}
            />
            <Button
              title="Unpaid (Credit)"
              variant="secondary"
              onPress={() => setAmountReceivedRs('0')}
              style={{ flex: 1, minHeight: 40 }}
            />
          </View>

          <FormInput
            label="Amount Received Now (PKR)"
            value={amountReceivedRs}
            onChangeText={setAmountReceivedRs}
            keyboardType="numeric"
            placeholder="0"
          />

          <Text style={[styles.label, { color: colors.textPrimary }]}>Payment Method</Text>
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

          <View style={[styles.rowBetween, { marginBottom: SPACING.md }]}>
            <Text style={{ color: colors.textSecondary, fontWeight: '600' }}>Remaining Balance</Text>
            <Text
              style={{
                color: remainingPaisa > 0 ? colors.danger : colors.success,
                fontWeight: '700',
                fontSize: 16,
              }}
            >
              {formatPKR(remainingPaisa)}
            </Text>
          </View>

          <FormInput
            label="Wash Date (YYYY-MM-DD)"
            value={washDate}
            onChangeText={setWashDate}
          />
          <FormInput
            label="Notes (Optional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Special remarks"
          />

          <Button title="Save Wash Transaction" onPress={handleSave} loading={saving} />
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 48 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.sm },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: RADIUS.full, borderWidth: 1 },
  serviceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.md,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
  },
  qtyControl: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  qtyBtn: { width: 32, height: 32, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  totalBox: {
    borderRadius: RADIUS.md,
    padding: SPACING.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.md,
  },
  quickPayRow: { flexDirection: 'row', gap: SPACING.sm, marginBottom: SPACING.md },
});
