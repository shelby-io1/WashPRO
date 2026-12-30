import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Slot, Tabs, usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import {
  BarChart3,
  Car,
  CreditCard,
  DatabaseBackup,
  FileText,
  LayoutDashboard,
  Moon,
  MoreHorizontal,
  Package,
  Plus,
  Settings,
  Sun,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react-native';
import { useIsDesktop } from '../../src/components/ui';
import { WashProLogo } from '../../src/components/ui/WashProLogo';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { RADIUS, SPACING } from '../../src/theme/tokens';

function DesktopSidebar() {
  const router = useRouter();
  const pathname = usePathname();
  const { colors, isDark } = useTheme();
  const businessName = useAppStore((s) => s.businessSettings?.businessName ?? 'WashPRO');
  const setThemeMode = useAppStore((s) => s.setThemeMode);

  const primaryNav = [
    { label: 'Dashboard', route: '/dashboard' as const, icon: LayoutDashboard },
    { label: 'Washes', route: '/washes' as const, icon: Car },
    { label: 'Finance', route: '/finance' as const, icon: Wallet },
    { label: 'Employees', route: '/employees' as const, icon: Users },
  ];

  const workspaceNav = [
    { label: 'Customers', route: '/customers' as const, icon: Users },
    { label: 'Services', route: '/services' as const, icon: Wrench },
    { label: 'Invoices', route: '/invoices' as const, icon: FileText },
    { label: 'Credit Ledger', route: '/finance/credit' as const, icon: CreditCard },
    { label: 'Inventory', route: '/inventory' as const, icon: Package },
    { label: 'Reports', route: '/reports' as const, icon: BarChart3 },
  ];

  const systemNav = [
    { label: 'Settings', route: '/settings' as const, icon: Settings },
    { label: 'Backup & Restore', route: '/backup' as const, icon: DatabaseBackup },
  ];

  const renderItem = (item: { label: string; route: string; icon: typeof Car }) => {
    const Icon = item.icon;
    const active = pathname === item.route || pathname.startsWith(`${item.route}/`);
    return (
      <Pressable
        key={item.route}
        onPress={() => router.push(item.route as never)}
        style={({ pressed }) => [
          styles.navItem,
          active && { backgroundColor: colors.sidebarActiveBg },
          !active && pressed && { opacity: 0.75 },
        ]}
      >
        <Icon
          size={17}
          strokeWidth={active ? 2.2 : 1.75}
          color={active ? '#FFFFFF' : colors.sidebarMuted}
        />
        <Text
          numberOfLines={1}
          style={[
            styles.navLabel,
            {
              color: active ? '#FFFFFF' : colors.sidebarMuted,
              fontWeight: active ? '600' : '500',
            },
          ]}
        >
          {item.label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={[styles.sidebar, { backgroundColor: colors.sidebarBg, borderRightColor: colors.border }]}>
      {/* Brand header */}
      <View style={styles.brandBlock}>
        <WashProLogo size={34} variant="lockup" onDark subtitle={businessName !== 'WashPRO Car Wash' ? businessName : 'Offline Operations · PKR'} />
      </View>

      {/* Primary Action */}
      <View style={styles.sidebarCtaWrap}>
        <Pressable
          onPress={() => router.push('/wash/new')}
          style={({ pressed }) => [
            styles.sidebarCta,
            { backgroundColor: colors.primaryBlue, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Plus color="#FFFFFF" size={16} strokeWidth={2.4} />
          <Text style={styles.sidebarCtaText}>New Wash</Text>
        </Pressable>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.navScroll}>
        <View style={styles.navGroup}>{primaryNav.map(renderItem)}</View>
        <View style={[styles.navDivider, { backgroundColor: 'rgba(255,255,255,0.08)' }]} />
        <View style={styles.navGroup}>{workspaceNav.map(renderItem)}</View>
        <View style={[styles.navDivider, { backgroundColor: 'rgba(255,255,255,0.08)' }]} />
        <View style={styles.navGroup}>{systemNav.map(renderItem)}</View>
      </ScrollView>

      {/* Theme quick toggle */}
      <View style={[styles.sidebarFooter, { borderTopColor: 'rgba(255,255,255,0.08)' }]}>
        <Pressable
          onPress={() => setThemeMode(isDark ? 'light' : 'dark')}
          style={({ pressed }) => [styles.themeToggle, { opacity: pressed ? 0.75 : 1 }]}
        >
          {isDark ? (
            <Sun size={16} color={colors.sidebarMuted} />
          ) : (
            <Moon size={16} color={colors.sidebarMuted} />
          )}
          <Text style={{ color: colors.sidebarMuted, fontSize: 13, fontWeight: '500' }}>
            {isDark ? 'Switch to Daylight' : 'Switch to Dark'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const MOBILE_TAB_META: Record<string, { label: string; icon: typeof LayoutDashboard }> = {
  dashboard: { label: 'Dashboard', icon: LayoutDashboard },
  washes: { label: 'Washes', icon: Car },
  finance: { label: 'Finance', icon: Wallet },
  employees: { label: 'Employees', icon: Users },
  more: { label: 'More', icon: MoreHorizontal },
};

function MobileTabBar({ state, navigation }: BottomTabBarProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View
      style={[
        styles.mobileTabBar,
        {
          backgroundColor: colors.tabBarBg,
          borderTopColor: colors.border,
          paddingBottom: Math.max(insets.bottom, 10),
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const meta = MOBILE_TAB_META[route.name];
        if (!meta) return null;
        const focused = state.index === index;
        const Icon = meta.icon;
        const color = focused ? colors.primaryBlue : colors.textMuted;

        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            onPress={() => {
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) {
                navigation.navigate(route.name);
              }
            }}
            style={({ pressed }) => [
              styles.mobileTabItem,
              pressed && { opacity: 0.7 },
            ]}
          >
            <Icon color={color} size={20} strokeWidth={focused ? 2.2 : 1.75} />
            <Text numberOfLines={1} style={[styles.mobileTabLabel, { color }]}>
              {meta.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const { colors } = useTheme();
  const isDesktop = useIsDesktop();

  if (isDesktop) {
    return (
      <View style={[styles.desktopShell, { backgroundColor: colors.background }]}>
        <DesktopSidebar />
        <View style={styles.desktopMain}>
          <Slot />
        </View>
      </View>
    );
  }

  return (
    <Tabs
      tabBar={(props) => <MobileTabBar {...props} />}
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.surface,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        } as Record<string, unknown>,
        headerTintColor: colors.textPrimary,
        headerTitleStyle: { fontWeight: '700', fontSize: 17 },
        headerShadowVisible: false,
      }}
    >
      <Tabs.Screen
        name="dashboard"
        options={{
          title: 'Dashboard',
          headerTitle: () => <WashProLogo size={26} variant="lockup" onDark={colors.background === '#000000'} />,
        }}
      />
      <Tabs.Screen name="washes" options={{ title: 'Washes' }} />
      <Tabs.Screen name="finance" options={{ title: 'Finance' }} />
      <Tabs.Screen name="employees" options={{ title: 'Employees' }} />
      <Tabs.Screen name="more" options={{ title: 'More' }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  desktopShell: {
    flex: 1,
    flexDirection: 'row',
  },
  desktopMain: {
    flex: 1,
  },
  sidebar: {
    width: 236,
    borderRightWidth: 1,
  },
  brandBlock: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.xl,
    paddingBottom: SPACING.md,
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  brandSub: {
    fontSize: 12,
    marginTop: 2,
  },
  sidebarCtaWrap: {
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.md,
  },
  sidebarCta: {
    minHeight: 38,
    borderRadius: RADIUS.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  sidebarCtaText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
  },
  navScroll: {
    paddingHorizontal: SPACING.sm,
    paddingBottom: SPACING.lg,
  },
  navGroup: {
    gap: 2,
  },
  navDivider: {
    height: 1,
    marginVertical: SPACING.md,
    marginHorizontal: SPACING.sm,
  },
  navItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: RADIUS.sm,
  },
  navLabel: {
    fontSize: 13.5,
  },
  sidebarFooter: {
    borderTopWidth: 1,
    padding: SPACING.md,
  },
  themeToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  mobileTabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 10,
  },
  mobileTabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  mobileTabLabel: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
  },
});
