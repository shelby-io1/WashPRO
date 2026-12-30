import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { DailySummary } from '../../src/types/domain';
import { Badge, Button, Card, ErrorBanner, FormInput, LoadingState } from '../../src/components/ui';
import { formatPKR, rupeesToPaisa } from '../../src/utils/money';
import { formatDisplayDate, getDateRangeForPreset, getKarachiToday } from '../../src/utils/date';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function DailySummaryScreen() {
  const { colors } = useTheme();
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [summaryDate, setSummaryDate] = useState(getKarachiToday());
  const [existingIndividualCount, setExistingIndividualCount] = useState(0);
  const [overlapAcknowledged, setOverlapAcknowledged] = useState(false);

  const [totalVehicles, setTotalVehicles] = useState('');
  const [cashRs, setCashRs] = useState('');
  const [bankRs, setBankRs] = useState('0');
  const [otherRs, setOtherRs] = useState('0');
  const [outstandingRs, setOutstandingRs] = useState('0');
  const [notes, setNotes] = useState('');

  const [summaries, setSummaries] = useState<DailySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const range = getDateRangeForPreset('this_month');
      const [list, overlap] = await Promise.all([
        getServices().washService.listDailySummaries(range),
        getServices().washService.checkDailySummaryOverlap(summaryDate),
      ]);
      setSummaries(list);
      setExistingIndividualCount(overlap.existingIndividualWashCount);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [summaryDate]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    try {
      const vehiclesNum = Number(totalVehicles || '0');
      if (!Number.isInteger(vehiclesNum) || vehiclesNum <= 0) {
        setError('Please enter a valid number of vehicles.');
        return;
      }
      const cashPaisa = rupeesToPaisa(cashRs || '0');
      const bankPaisa = rupeesToPaisa(bankRs || '0');
      const otherPaisa = rupeesToPaisa(otherRs || '0');
      const outPaisa = rupeesToPaisa(outstandingRs || '0');
      const totalRevenuePaisa = cashPaisa + bankPaisa + otherPaisa + outPaisa;

      if (totalRevenuePaisa <= 0) {
        setError('Total revenue must be greater than zero.');
        return;
      }

      setSaving(true);
      setError(null);
      await getServices().washService.createDailySummary({
        summaryDate,
        totalVehicles: vehiclesNum,
        totalRevenuePaisa,
        cashReceivedPaisa: cashPaisa,
        bankReceivedPaisa: bankPaisa,
        otherReceivedPaisa: otherPaisa,
        outstandingPaisa: outPaisa,
        overlapAcknowledged,
        notes,
      });

      setTotalVehicles('');
      setCashRs('');
      setBankRs('0');
      setOtherRs('0');
      setOutstandingRs('0');
      setNotes('');
      setOverlapAcknowledged(false);
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState message="Loading daily summaries..." />;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} /> : null}

        <Card>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Record Daily Wash Summary
          </Text>
          <FormInput
            label="Summary Date (YYYY-MM-DD)"
            value={summaryDate}
            onChangeText={(val) => {
              setSummaryDate(val);
              setOverlapAcknowledged(false);
            }}
          />

          {existingIndividualCount > 0 ? (
            <View
              style={[
                styles.warningBox,
                { backgroundColor: colors.warningSoft, borderColor: colors.warning },
              ]}
            >
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 13 }}>
                Overlap Warning ({existingIndividualCount} Individual Wash
                {existingIndividualCount > 1 ? 'es' : ''} Recorded)
              </Text>
              <Text style={{ color: colors.textSecondary, fontSize: 12, marginTop: 4 }}>
                Do not include washes already entered individually. Confirm below that this summary
                only covers additional unrecorded washes.
              </Text>
              <View style={styles.switchRow}>
                <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600', flex: 1 }}>
                  Confirm no overlap with individual washes
                </Text>
                <Switch value={overlapAcknowledged} onValueChange={setOverlapAcknowledged} />
              </View>
            </View>
          ) : null}

          <FormInput
            label="Total Vehicles Washed *"
            value={totalVehicles}
            onChangeText={setTotalVehicles}
            keyboardType="numeric"
            placeholder="e.g., 18"
          />
          <FormInput
            label="Cash Received (PKR)"
            value={cashRs}
            onChangeText={setCashRs}
            keyboardType="numeric"
            placeholder="0"
          />
          <FormInput
            label="Bank Transfer Received (PKR)"
            value={bankRs}
            onChangeText={setBankRs}
            keyboardType="numeric"
            placeholder="0"
          />
          <FormInput
            label="Other Payments Received (PKR)"
            value={otherRs}
            onChangeText={setOtherRs}
            keyboardType="numeric"
            placeholder="0"
          />
          <FormInput
            label="Outstanding / Unpaid Amount (PKR)"
            value={outstandingRs}
            onChangeText={setOutstandingRs}
            keyboardType="numeric"
            placeholder="0"
          />
          <FormInput
            label="Notes (Optional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Daily shift notes"
          />
          <Button title="Save Daily Summary" onPress={handleSave} loading={saving} />
        </Card>

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          This Month&apos;s Summaries ({summaries.length})
        </Text>
        {summaries.map((s) => (
          <Card key={s.id} style={{ gap: 6 }}>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>
                {formatDisplayDate(s.summaryDate)} · {s.totalVehicles} vehicles
              </Text>
              <Badge
                label={s.sourceMode === 'aggregate_only' ? 'Aggregate Only' : 'Supplemental'}
                tone={s.sourceMode === 'aggregate_only' ? 'info' : 'warning'}
              />
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                Cash: {formatPKR(s.cashReceivedPaisa)} · Bank: {formatPKR(s.bankReceivedPaisa)}
              </Text>
              <Text style={{ color: colors.primaryBlue, fontWeight: '700', fontSize: 15 }}>
                {formatPKR(s.totalRevenuePaisa)}
              </Text>
            </View>
          </Card>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  warningBox: {
    borderWidth: 1,
    borderRadius: RADIUS.sm,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 8,
  },
});
