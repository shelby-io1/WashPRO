import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FileDown } from 'lucide-react-native';
import { getServices } from '../../src/services/container';
import type { BusinessReportData } from '../../src/services/reporting.service';
import { generateAndSavePdf, sharePdfFile } from '../../src/services/pdf.service';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import { Button, Card, ErrorBanner, LoadingState } from '../../src/components/ui';
import { type DatePreset, getDateRangeForPreset } from '../../src/utils/date';
import { formatPKR } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

const PRESETS: Array<{ key: DatePreset; label: string }> = [
  { key: 'today', label: 'Daily' },
  { key: 'this_week', label: 'Weekly' },
  { key: 'this_month', label: 'Monthly' },
  { key: 'this_year', label: 'Yearly' },
];

export default function ReportsScreen() {
  const { colors } = useTheme();
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [report, setReport] = useState<BusinessReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (p: DatePreset) => {
    try {
      setError(null);
      const range = getDateRangeForPreset(p);
      setReport(await getServices().reportingService.generateReport(range));
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(preset);
  }, [load, preset]);

  const handleExportPdf = async () => {
    if (!report) return;
    try {
      setExporting(true);
      setError(null);
      const settings = await getServices().settingsRepo.getBusinessSettings();
      const html = getServices().reportingService.buildReportHtml(report, settings);
      const fileUri = await generateAndSavePdf(
        html,
        `WashPRO_Report_${report.range.startDate}_to_${report.range.endDate}`
      );
      await sharePdfFile(fileUri, 'Share Business Report PDF');
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setExporting(false);
    }
  };

  if (loading && !report) return <LoadingState message="Generating live business report..." />;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      {error ? <ErrorBanner message={error} onRetry={() => load(preset)} /> : null}

      <View style={styles.chipRow}>
        {PRESETS.map((p) => {
          const active = preset === p.key;
          return (
            <Pressable
              key={p.key}
              onPress={() => setPreset(p.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.primaryBlue : colors.card,
                  borderColor: active ? colors.primaryBlue : colors.border,
                },
              ]}
            >
              <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 13, fontWeight: '600' }}>
                {p.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {report ? (
        <>
          <Button
            title="Export & Share PDF Report"
            onPress={handleExportPdf}
            loading={exporting}
            icon={<FileDown color="#FFF" size={18} />}
          />

          <Card style={{ gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Financial Summary ({report.range.startDate} to {report.range.endDate})
            </Text>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textSecondary }}>Total Washes</Text>
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                {report.totalWashes} ({report.individualWashes} indiv + {report.dailySummaryVehicles} sum)
              </Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textSecondary }}>Revenue Earned</Text>
              <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
                {formatPKR(report.pnl.totalRevenueEarnedPaisa)}
              </Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textSecondary }}>Payments Received</Text>
              <Text style={{ color: colors.success, fontWeight: '700' }}>
                {formatPKR(report.pnl.totalPaymentsReceivedPaisa)}
              </Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textSecondary }}>Expenses + COGS + Salaries</Text>
              <Text style={{ color: colors.danger, fontWeight: '700' }}>
                -{formatPKR(report.pnl.totalExpensesIncurredPaisa)}
              </Text>
            </View>
            <View style={[styles.divider, { backgroundColor: colors.border }]} />
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 16 }}>Net Profit</Text>
              <Text
                style={{
                  color: report.pnl.netProfitPaisa >= 0 ? colors.success : colors.danger,
                  fontWeight: '700',
                  fontSize: 16,
                }}
              >
                {formatPKR(report.pnl.netProfitPaisa)}
              </Text>
            </View>
          </Card>

          <Card style={{ gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Service Performance</Text>
            {report.servicePerformance.length === 0 ? (
              <Text style={{ color: colors.textSecondary, fontSize: 13 }}>No service data in this range.</Text>
            ) : (
              report.servicePerformance.map((s) => (
                <View key={s.serviceName} style={styles.rowBetween}>
                  <Text style={{ color: colors.textPrimary }}>
                    {s.serviceName} ({s.count})
                  </Text>
                  <Text style={{ color: colors.primaryBlue, fontWeight: '700' }}>
                    {formatPKR(s.revenuePaisa)}
                  </Text>
                </View>
              ))
            )}
          </Card>

          <Card style={{ gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Inventory & Attendance</Text>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textSecondary }}>Inventory Purchases</Text>
              <Text style={{ color: colors.textPrimary, fontWeight: '600' }}>
                {formatPKR(report.inventoryPurchasesPaisa)}
              </Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textSecondary }}>Inventory Consumed (COGS)</Text>
              <Text style={{ color: colors.danger, fontWeight: '600' }}>
                {formatPKR(report.inventoryConsumedPaisa)}
              </Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textSecondary }}>Attendance</Text>
              <Text style={{ color: colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                P:{report.attendanceSummary.present} · H:{report.attendanceSummary.halfDay} · L:
                {report.attendanceSummary.leave} · A:{report.attendanceSummary.absent}
              </Text>
            </View>
          </Card>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  chipRow: { flexDirection: 'row', gap: 8 },
  chip: { flex: 1, paddingVertical: 9, borderRadius: RADIUS.full, borderWidth: 1, alignItems: 'center' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  divider: { height: 1, marginVertical: 4 },
});
