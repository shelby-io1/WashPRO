import React, { useCallback, useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { getServices } from '../../src/services/container';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { ServiceCategory, VehicleType, WashService } from '../../src/types/domain';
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
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function ServicesScreen() {
  const { colors } = useTheme();
  const [services, setServices] = useState<WashService[]>([]);
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [vehicleTypes, setVehicleTypes] = useState<VehicleType[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Add service form state
  const [name, setName] = useState('');
  const [priceRs, setPriceRs] = useState('');
  const [categoryId, setCategoryId] = useState('scat_wash');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const repo = getServices().serviceRepo;
      const [srvs, cats, vts] = await Promise.all([
        repo.listServices(),
        repo.listCategories(true),
        repo.listVehicleTypes(true),
      ]);
      setServices(srvs);
      setCategories(cats);
      setVehicleTypes(vts);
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
  }, [load]);

  const handleAddService = async () => {
    try {
      if (!name.trim()) {
        setError('Service name is required.');
        return;
      }
      const pricePaisa = rupeesToPaisa(priceRs || '0');
      if (pricePaisa < 0) {
        setError('Default price cannot be negative.');
        return;
      }
      setSaving(true);
      setError(null);
      await getServices().serviceRepo.createService({
        categoryId,
        name: name.trim(),
        description: description.trim() || null,
        defaultPricePaisa: pricePaisa,
        isActive: true,
      });
      setName('');
      setPriceRs('');
      setDescription('');
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (srv: WashService) => {
    try {
      await getServices().serviceRepo.updateService(srv.id, { isActive: !srv.isActive });
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    }
  };

  if (loading) return <LoadingState message="Loading services..." />;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} onRetry={load} /> : null}

        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Add Wash Service
          </Text>
          <FormInput
            label="Service Name"
            value={name}
            onChangeText={setName}
            placeholder="e.g., Full Car Wash, Engine Cleaning"
          />
          <FormInput
            label="Default Price (PKR)"
            value={priceRs}
            onChangeText={setPriceRs}
            keyboardType="numeric"
            placeholder="e.g., 1000"
          />
          <Text style={[styles.label, { color: colors.textPrimary }]}>Category</Text>
          <View style={styles.chipRow}>
            {categories.map((cat) => {
              const active = categoryId === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => setCategoryId(cat.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                      borderColor: active ? colors.primaryBlue : colors.border,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <FormInput
            label="Description (Optional)"
            value={description}
            onChangeText={setDescription}
            placeholder="Short details"
          />
          <Button title="Add Service" onPress={handleAddService} loading={saving} />
        </Card>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Configured Services ({services.length})
        </Text>
        {services.length === 0 ? (
          <EmptyState
            title="No wash services yet"
            description="Add your wash services and configurable PKR prices above before recording washes."
          />
        ) : (
          services.map((srv) => (
            <Card key={srv.id} style={styles.srvRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.srvName, { color: colors.textPrimary }]}>{srv.name}</Text>
                <Text style={[styles.srvPrice, { color: colors.primaryBlue }]}>
                  {formatPKR(srv.defaultPricePaisa)}
                </Text>
                {srv.description ? (
                  <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 2 }}>
                    {srv.description}
                  </Text>
                ) : null}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Badge label={srv.isActive ? 'Active' : 'Inactive'} tone={srv.isActive ? 'success' : 'neutral'} />
                <Switch value={srv.isActive} onValueChange={() => toggleActive(srv)} />
              </View>
            </Card>
          ))
        )}

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Supported Vehicle Types ({vehicleTypes.length})
        </Text>
        <Card>
          <View style={styles.chipRow}>
            {vehicleTypes.map((vt) => (
              <Badge key={vt.id} label={vt.name} tone="info" />
            ))}
          </View>
        </Card>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 4 },
  label: { fontSize: 13, fontWeight: '600', marginBottom: 6 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADIUS.full,
    borderWidth: 1,
  },
  srvRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  srvName: { fontSize: 15, fontWeight: '700' },
  srvPrice: { fontSize: 14, fontWeight: '700', marginTop: 2 },
});
