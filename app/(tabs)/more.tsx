import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import {
  BarChart3,
  CalendarDays,
  ChevronRight,
  CreditCard,
  DatabaseBackup,
  FileText,
  Package,
  Settings,
  Truck,
  Users,
  Wrench,
} from 'lucide-react-native';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { SPACING } from '../../src/theme/tokens';
import type { ThemeMode } from '../../src/types/domain';
import { Card, PageHeader, ScreenContainer, SegmentedControl } from '../../src/components/ui';

export default function MoreScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const themeMode = useAppStore((s) => s.themeMode);
  const setThemeMode = useAppStore((s) => s.setThemeMode);

  const groups = [
    {
      heading: 'Operations & Billing',
      items: [
        { title: 'Customers & Vehicles', subtitle: 'Profiles, multi-vehicle records & wash history', icon: Users, route: '/customers' as const },
        { title: 'Wash Services & Vehicle Types', subtitle: 'Service catalog & configurable PKR pricing', icon: Wrench, route: '/services' as const },
        { title: 'Invoices & PDF Sharing', subtitle: 'Immutable invoices & WhatsApp share sheet', icon: FileText, route: '/invoices' as const },
        { title: 'Customer Credit Ledger', subtitle: 'Track balances & collect payments', icon: CreditCard, route: '/finance/credit' as const },
        { title: 'Daily Wash Summary', subtitle: 'Aggregate daily entry with overlap protection', icon: CalendarDays, route: '/wash/daily-summary' as const },
      ],
    },
    {
      heading: 'Inventory & Reports',
      items: [
        { title: 'Inventory & Supplies', subtitle: 'Stock balances, low-stock alerts & consumption', icon: Package, route: '/inventory' as const },
        { title: 'Suppliers', subtitle: 'Chemical & supply vendors', icon: Truck, route: '/inventory/suppliers' as const },
        { title: 'Reports & Analytics', subtitle: 'Daily, weekly, monthly & yearly PDF reports', icon: BarChart3, route: '/reports' as const },
      ],
    },
    {
      heading: 'System',
      items: [
        { title: 'Settings & Local PIN', subtitle: 'Business profile, invoice prefix & DB diagnostics', icon: Settings, route: '/settings' as const },
        { title: 'Backup & Restore', subtitle: 'Checksum-verified export & atomic restore', icon: DatabaseBackup, route: '/backup' as const },
      ],
    },
  ];

  const themeOptions: Array<{ key: ThemeMode; label: string }> = [
    { key: 'light', label: 'Daylight' },
    { key: 'dark', label: 'Dark' },
    { key: 'system', label: 'System' },
  ];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.scrollContent}
    >
      <ScreenContainer style={styles.container}>
        <PageHeader title="Workspace" subtitle="All modules, preferences & local data tools" />

        {groups.map((group) => (
          <View key={group.heading} style={styles.groupBlock}>
            <Text style={[styles.groupHeading, { color: colors.textSecondary }]}>
              {group.heading}
            </Text>
            <Card padded={false}>
              {group.items.map((item, idx) => {
                const Icon = item.icon;
                return (
                  <Pressable
                    key={item.title}
                    onPress={() => router.push(item.route)}
                    style={({ pressed }) => [
                      styles.menuRow,
                      idx > 0 && { borderTopWidth: 1, borderTopColor: colors.hairline },
                      pressed && { backgroundColor: colors.surfaceSubtle },
                    ]}
                  >
                    <Icon color={colors.textSecondary} size={17} strokeWidth={1.8} />
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.menuTitle, { color: colors.textPrimary }]}>
                        {item.title}
                      </Text>
                      <Text style={[styles.menuSub, { color: colors.textMuted }]}>
                        {item.subtitle}
                      </Text>
                    </View>
                    <ChevronRight color={colors.textMuted} size={16} />
                  </Pressable>
                );
              })}
            </Card>
          </View>
        ))}

        <Card style={styles.themeCard}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.menuTitle, { color: colors.textPrimary }]}>Appearance</Text>
            <Text style={[styles.menuSub, { color: colors.textMuted }]}>
              Daylight mode is optimized for bright outdoor wash bays.
            </Text>
          </View>
          <SegmentedControl options={themeOptions} value={themeMode} onChange={setThemeMode} />
        </Card>
      </ScreenContainer>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { padding: SPACING.lg, paddingBottom: 40 },
  container: { gap: SPACING.lg },
  groupBlock: { gap: SPACING.sm },
  groupHeading: { fontSize: 13, fontWeight: '600', paddingHorizontal: 2 },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 13,
    gap: 12,
  },
  menuTitle: { fontSize: 14, fontWeight: '600' },
  menuSub: { fontSize: 12, marginTop: 1 },
  themeCard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.md,
  },
});
