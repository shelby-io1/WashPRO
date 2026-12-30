import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';
import type { Employee, Paisa, SalaryRecord } from '../../src/types/domain';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FormInput,
  LoadingState,
} from '../../src/components/ui';
import { getKarachiToday } from '../../src/utils/date';
import { formatPKR, rupeesToPaisa } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

type SalaryRow = SalaryRecord & { paidPaisa: Paisa; remainingPaisa: Paisa };

export default function SalaryManagementScreen() {
  const { colors } = useTheme();
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const today = getKarachiToday();
  const currentYear = Number(today.slice(0, 4));
  const currentMonth = Number(today.slice(5, 7));

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [salaries, setSalaries] = useState<SalaryRow[]>([]);
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [advanceRs, setAdvanceRs] = useState('');
  const [deductionRs, setDeductionRs] = useState('0');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const { salaryService } = getServices();
      const [emps, sals] = await Promise.all([
        salaryService.listEmployees(true),
        salaryService.listSalaryRecords(),
      ]);
      setEmployees(emps);
      setSalaries(sals);
      if (emps.length > 0 && !emps.some((e) => e.id === selectedEmpId)) {
        setSelectedEmpId(emps[0].id);
      }
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [selectedEmpId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdvance = async () => {
    if (!selectedEmpId) return;
    try {
      const amountPaisa = rupeesToPaisa(advanceRs || '0');
      if (amountPaisa <= 0) {
        setError('Enter a positive advance amount.');
        return;
      }
      setBusy(true);
      setError(null);
      setSuccess(null);
      await getServices().salaryService.recordSalaryAdvance({
        employeeId: selectedEmpId,
        amountPaisa,
        paymentMethodId: 'pm_cash',
      });
      setAdvanceRs('');
      setSuccess('Salary advance recorded in Cashbook (reconciled automatically on salary generation).');
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    if (!selectedEmpId) return;
    try {
      const otherDeductionsPaisa = rupeesToPaisa(deductionRs || '0');
      setBusy(true);
      setError(null);
      setSuccess(null);
      await getServices().salaryService.generateMonthlySalary(
        selectedEmpId,
        currentYear,
        currentMonth,
        otherDeductionsPaisa
      );
      setDeductionRs('0');
      setSuccess(`Generated ${currentYear}-${String(currentMonth).padStart(2, '0')} salary.`);
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePayFull = async (sal: SalaryRow) => {
    try {
      setBusy(true);
      setError(null);
      setSuccess(null);
      await getServices().salaryService.paySalary({
        salaryRecordId: sal.id,
        amountPaisa: sal.remainingPaisa,
        paymentMethodId: 'pm_cash',
      });
      setSuccess(`Paid remaining ${formatPKR(sal.remainingPaisa)} salary.`);
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState message="Loading payroll records..." />;

  const empMap = new Map(employees.map((e) => [e.id, e.fullName]));

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <ErrorBanner message={error} onRetry={load} /> : null}
        {success ? (
          <Card style={{ backgroundColor: colors.successSoft, borderColor: colors.success }}>
            <Text style={{ color: colors.success, fontWeight: '600', fontSize: 13 }}>{success}</Text>
          </Card>
        ) : null}

        {employees.length === 0 ? (
          <EmptyState
            title="No active employees"
            description="Add an employee first before recording advances or generating salaries."
          />
        ) : (
          <Card>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Select Employee</Text>
            <View style={styles.chipRow}>
              {employees.map((emp) => {
                const active = selectedEmpId === emp.id;
                return (
                  <Pressable
                    key={emp.id}
                    onPress={() => setSelectedEmpId(emp.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primaryBlue : colors.inputBg,
                        borderColor: active ? colors.primaryBlue : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ color: active ? '#FFF' : colors.textPrimary, fontSize: 12, fontWeight: '600' }}>
                      {emp.fullName}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <FormInput
              label="Record Salary Advance (PKR)"
              value={advanceRs}
              onChangeText={setAdvanceRs}
              keyboardType="numeric"
              placeholder="e.g., 5000"
            />
            <Button
              title="Give Cash Advance"
              variant="secondary"
              onPress={handleAdvance}
              loading={busy}
              style={{ marginBottom: SPACING.md }}
            />

            <FormInput
              label={`Other Deductions for ${currentYear}-${String(currentMonth).padStart(2, '0')} (PKR)`}
              value={deductionRs}
              onChangeText={setDeductionRs}
              keyboardType="numeric"
              placeholder="0"
            />
            <Button
              title={`Generate ${currentYear}-${String(currentMonth).padStart(2, '0')} Salary`}
              onPress={handleGenerate}
              loading={busy}
            />
          </Card>
        )}

        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Salary History ({salaries.length})
        </Text>
        {salaries.map((s) => (
          <Card key={s.id} style={{ gap: 6 }}>
            <View style={styles.rowBetween}>
              <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 15 }}>
                {empMap.get(s.employeeId) ?? 'Employee'} · {s.periodYear}-{String(s.periodMonth).padStart(2, '0')}
              </Text>
              <Badge
                label={s.status.replace('_', ' ').toUpperCase()}
                tone={s.status === 'paid' ? 'success' : s.status === 'partially_paid' ? 'warning' : 'info'}
              />
            </View>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Earned: {formatPKR(s.earnedAmountPaisa)} · Advances Deducted: {formatPKR(s.advanceDeductedPaisa)} · Net Payable: {formatPKR(s.netPayablePaisa)}
            </Text>
            <View style={styles.rowBetween}>
              <Text style={{ color: s.remainingPaisa > 0 ? colors.danger : colors.success, fontWeight: '700' }}>
                Remaining: {formatPKR(s.remainingPaisa)}
              </Text>
              {s.remainingPaisa > 0 ? (
                <Button
                  title="Pay Remaining"
                  onPress={() => handlePayFull(s)}
                  loading={busy}
                  style={{ minHeight: 36, paddingHorizontal: 14 }}
                />
              ) : null}
            </View>
          </Card>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  sectionTitle: { fontSize: 15, fontWeight: '700', marginBottom: 6 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SPACING.md },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: RADIUS.full, borderWidth: 1 },
});
