import React, { useCallback, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Plus, Wallet } from 'lucide-react-native';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING, TABULAR_NUMS } from '../../src/theme/tokens';
import type { AttendanceStatus, Employee, SalaryType } from '../../src/types/domain';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  FormInput,
  LoadingState,
  PageHeader,
  ScreenContainer,
  SegmentedControl,
} from '../../src/components/ui';
import { formatDisplayDate, getKarachiToday } from '../../src/utils/date';
import { formatPKR, rupeesToPaisa } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

const ATT_OPTIONS: Array<{ key: AttendanceStatus; label: string }> = [
  { key: 'present', label: 'P' },
  { key: 'half_day', label: 'Half' },
  { key: 'leave', label: 'Leave' },
  { key: 'absent', label: 'A' },
];

export default function EmployeesScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const refreshTick = useAppStore((s) => s.refreshTick);
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const today = getKarachiToday();
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, AttendanceStatus>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [showAdd, setShowAdd] = useState(false);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [jobTitle, setJobTitle] = useState('Washer');
  const [salaryType, setSalaryType] = useState<SalaryType>('monthly');
  const [salaryRs, setSalaryRs] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const { salaryService } = getServices();
      const [emps, attList] = await Promise.all([
        salaryService.listEmployees(false),
        salaryService.listAttendanceByDate(today),
      ]);
      setEmployees(emps);
      const map: Record<string, AttendanceStatus> = {};
      for (const a of attList) map[a.employeeId] = a.status;
      setAttendanceMap(map);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [today]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  const handleAdd = async () => {
    try {
      if (!fullName.trim()) {
        setError('Employee name is required.');
        return;
      }
      const salaryPaisa = rupeesToPaisa(salaryRs || '0');
      setSaving(true);
      setError(null);
      await getServices().salaryService.createEmployee({
        fullName,
        phone,
        jobTitle,
        salaryType,
        salaryAmountPaisa: salaryPaisa,
      });
      setFullName('');
      setPhone('');
      setSalaryRs('');
      setShowAdd(false);
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleMarkAttendance = async (employeeId: string, status: AttendanceStatus) => {
    try {
      await getServices().salaryService.markAttendance(employeeId, today, status);
      setAttendanceMap((prev) => ({ ...prev, [employeeId]: status }));
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    }
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        <LoadingState message="Loading staff roster..." />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <ScreenContainer style={styles.container}>
          <PageHeader
            title="Employees & Attendance"
            subtitle={`Roster for ${formatDisplayDate(today)} · ${employees.length} staff`}
            action={
              <>
                <Button
                  title="Payroll"
                  variant="secondary"
                  size="sm"
                  onPress={() => router.push('/employees/salary')}
                  icon={<Wallet color={colors.textPrimary} size={15} />}
                />
                <Button
                  title={showAdd ? 'Close' : 'Add Staff'}
                  size="sm"
                  onPress={() => setShowAdd((v) => !v)}
                  icon={!showAdd ? <Plus color="#FFF" size={16} /> : undefined}
                />
              </>
            }
          />

          {error ? <ErrorBanner message={error} onRetry={load} /> : null}

          {showAdd ? (
            <Card>
              <Text style={[styles.panelTitle, { color: colors.textPrimary, marginBottom: SPACING.md }]}>
                New Employee
              </Text>
              <FormInput label="Full Name *" value={fullName} onChangeText={setFullName} placeholder="e.g., Imran Ali" />
              <FormInput label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="03XX-XXXXXXX" />
              <FormInput label="Job Title" value={jobTitle} onChangeText={setJobTitle} placeholder="Washer / Detailer" />
              <View style={{ marginBottom: SPACING.md }}>
                <Text style={{ color: colors.textPrimary, fontSize: 13, fontWeight: '600', marginBottom: 6 }}>
                  Salary Type
                </Text>
                <SegmentedControl
                  options={[
                    { key: 'monthly', label: 'Monthly Salary' },
                    { key: 'daily', label: 'Daily Wage' },
                  ]}
                  value={salaryType}
                  onChange={setSalaryType}
                />
              </View>
              <FormInput
                label={salaryType === 'monthly' ? 'Monthly Salary (PKR) *' : 'Daily Rate (PKR) *'}
                value={salaryRs}
                onChangeText={setSalaryRs}
                keyboardType="numeric"
                placeholder="e.g., 30000"
              />
              <Button title="Save Employee" onPress={handleAdd} loading={saving} />
            </Card>
          ) : null}

          {employees.length === 0 ? (
            <EmptyState
              title="No employees added yet"
              description="Add your car wash staff to record daily attendance, cash advances, and monthly salaries."
              actionLabel="Add Staff"
              onAction={() => setShowAdd(true)}
            />
          ) : (
            <Card padded={false}>
              {employees.map((emp, idx) => {
                const currentAtt = attendanceMap[emp.id];
                return (
                  <View
                    key={emp.id}
                    style={[
                      styles.empRow,
                      idx > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                    ]}
                  >
                    <View style={styles.empTop}>
                      <View style={{ flex: 1 }}>
                        <Text style={{ color: colors.textPrimary, fontWeight: '600', fontSize: 14.5 }}>
                          {emp.fullName}
                        </Text>
                        <Text style={[TABULAR_NUMS, { color: colors.textMuted, fontSize: 12, marginTop: 2 }]}>
                          {emp.jobTitle ?? 'Staff'} · {formatPKR(emp.salaryAmountPaisa)} / {emp.salaryType}
                        </Text>
                      </View>
                      <Badge
                        label={currentAtt ? currentAtt.replace('_', ' ') : 'unmarked'}
                        tone={
                          currentAtt === 'present'
                            ? 'success'
                            : currentAtt === 'half_day' || currentAtt === 'leave'
                              ? 'warning'
                              : currentAtt === 'absent'
                                ? 'danger'
                                : 'neutral'
                        }
                      />
                    </View>

                    <View style={styles.attTrack}>
                      {ATT_OPTIONS.map((opt) => {
                        const active = currentAtt === opt.key;
                        return (
                          <Pressable
                            key={opt.key}
                            onPress={() => handleMarkAttendance(emp.id, opt.key)}
                            style={[
                              styles.attBtn,
                              {
                                backgroundColor: active ? colors.primaryBlue : colors.surfaceSubtle,
                                borderColor: active ? colors.primaryBlue : colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color: active ? '#FFFFFF' : colors.textSecondary,
                                fontSize: 12,
                                fontWeight: '600',
                              }}
                            >
                              {opt.label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </View>
                );
              })}
            </Card>
          )}
        </ScreenContainer>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: SPACING.lg, paddingBottom: 40 },
  container: { gap: SPACING.lg },
  panelTitle: { fontSize: 15, fontWeight: '600' },
  empRow: { paddingHorizontal: SPACING.lg, paddingVertical: 14, gap: 10 },
  empTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  attTrack: { flexDirection: 'row', gap: 6 },
  attBtn: {
    flex: 1,
    maxWidth: 96,
    minHeight: 34,
    borderRadius: RADIUS.xs,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});
