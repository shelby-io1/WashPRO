import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { initializeDatabase } from '../src/database/connection';
import { useAppStore } from '../src/store/app.store';
import { ThemeProvider, useTheme } from '../src/theme/ThemeProvider';
import { Button, Card, ErrorBanner, FormInput } from '../src/components/ui';
import { WashProLogo } from '../src/components/ui/WashProLogo';
import { getUserFriendlyErrorMessage } from '../src/utils/errors';
import { verifyPin } from '../src/utils/pin';

const MIN_SPLASH_MS = 2200;

function BrandSplashOverlay({
  onDark,
  exiting,
  onExited,
}: {
  onDark: boolean;
  exiting: boolean;
  onExited: () => void;
}) {
  const containerOpacity = useRef(new Animated.Value(1)).current;
  const contentOpacity = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.92)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(contentOpacity, {
        toValue: 1,
        duration: 450,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1,
        duration: 500,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [contentOpacity, scale]);

  useEffect(() => {
    if (!exiting) return;
    Animated.parallel([
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 420,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(scale, {
        toValue: 1.04,
        duration: 420,
        easing: Easing.inOut(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start(({ finished }) => {
      if (finished) onExited();
    });
  }, [exiting, containerOpacity, scale, onExited]);

  const bg = onDark ? '#000000' : '#FFFFFF';
  const titleColor = onDark ? '#FAFAFA' : '#14243A';
  const subColor = onDark ? '#737373' : '#64748B';

  return (
    <Animated.View
      pointerEvents={exiting ? 'none' : 'auto'}
      style={[
        StyleSheet.absoluteFillObject,
        styles.splashRoot,
        { backgroundColor: bg, opacity: containerOpacity, zIndex: 999 },
      ]}
    >
      <StatusBar style={onDark ? 'light' : 'dark'} />
      <Animated.View style={[styles.splashCenter, { opacity: contentOpacity, transform: [{ scale }] }]}>
        <WashProLogo size={84} variant="mark" onDark={onDark} />
        <View style={styles.brandRow}>
          <Text style={[styles.brandWash, { color: titleColor }]}>Wash</Text>
          <Text style={styles.brandPro}>PRO</Text>
        </View>
        <Text style={[styles.brandTagline, { color: subColor }]}>
          Car Wash Business Management
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

function RootNavigator() {
  const { colors, isDark } = useTheme();
  const dbReady = useAppStore((s) => s.dbReady);
  const dbError = useAppStore((s) => s.dbError);
  const appSettings = useAppStore((s) => s.appSettings);
  const setDbReady = useAppStore((s) => s.setDbReady);
  const setDbError = useAppStore((s) => s.setDbError);
  const hydrateSettings = useAppStore((s) => s.hydrateSettings);

  const [splashExiting, setSplashExiting] = useState(false);
  const [showSplash, setShowSplash] = useState(true);
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const boot = async () => {
    try {
      setDbError(null);
      const minDelay = new Promise((resolve) => setTimeout(resolve, MIN_SPLASH_MS));
      await initializeDatabase();
      await hydrateSettings();
      setDbReady(true);
      await minDelay;
      setSplashExiting(true);
    } catch (err) {
      setDbError(getUserFriendlyErrorMessage(err));
      setShowSplash(false);
    }
  };

  useEffect(() => {
    boot();
  }, []);

  if (dbError) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          justifyContent: 'center',
          padding: 20,
        }}
      >
        <ErrorBanner message={dbError} onRetry={boot} />
      </View>
    );
  }

  const renderMainContent = () => {
    if (!dbReady) {
      return <View style={{ flex: 1, backgroundColor: colors.background }} />;
    }

    if (appSettings?.pinEnabled && appSettings.pinSalt && appSettings.pinHash && !pinUnlocked) {
      const handleUnlock = () => {
        if (verifyPin(pinInput, appSettings.pinSalt!, appSettings.pinHash!)) {
          setPinUnlocked(true);
          setPinInput('');
          setPinError(null);
        } else {
          setPinError('Incorrect PIN. Please try again.');
        }
      };
      return (
        <View
          style={{
            flex: 1,
            backgroundColor: colors.background,
            justifyContent: 'center',
            alignItems: 'center',
            padding: 24,
          }}
        >
          <Card style={{ gap: 12, width: '100%', maxWidth: 380 }}>
            <WashProLogo size={38} variant="lockup" onDark={isDark} subtitle="Owner PIN Required" />
            <Text style={{ fontSize: 13, color: colors.textSecondary }}>
              Enter your local owner PIN to access business records.
            </Text>
            <FormInput
              label="Owner PIN"
              value={pinInput}
              onChangeText={setPinInput}
              keyboardType="numeric"
              secureTextEntry
              maxLength={6}
              error={pinError ?? undefined}
              placeholder="••••"
            />
            <Button title="Unlock WashPRO" onPress={handleUnlock} />
          </Card>
        </View>
      );
    }

    return (
      <>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: colors.surface },
            headerTintColor: colors.textPrimary,
            headerTitleStyle: { fontWeight: '700', fontSize: 17 },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.background },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="wash/new" options={{ title: 'New Wash' }} />
          <Stack.Screen name="wash/[id]" options={{ title: 'Wash Details' }} />
          <Stack.Screen name="wash/daily-summary" options={{ title: 'Daily Wash Summary' }} />
          <Stack.Screen name="customers/index" options={{ title: 'Customers' }} />
          <Stack.Screen name="customers/new" options={{ title: 'New Customer' }} />
          <Stack.Screen name="customers/[id]" options={{ title: 'Customer Profile' }} />
          <Stack.Screen name="services/index" options={{ title: 'Wash Services' }} />
          <Stack.Screen name="invoices/index" options={{ title: 'Invoices' }} />
          <Stack.Screen name="invoices/[id]" options={{ title: 'Invoice Details' }} />
          <Stack.Screen name="finance/credit" options={{ title: 'Customer Credit' }} />
          <Stack.Screen name="finance/expenses" options={{ title: 'Expenses' }} />
          <Stack.Screen name="finance/income" options={{ title: 'Additional Income' }} />
          <Stack.Screen name="finance/cashbook" options={{ title: 'Cashbook & Transfers' }} />
          <Stack.Screen name="employees/salary" options={{ title: 'Salaries & Advances' }} />
          <Stack.Screen name="inventory/index" options={{ title: 'Inventory' }} />
          <Stack.Screen name="inventory/suppliers" options={{ title: 'Suppliers' }} />
          <Stack.Screen name="inventory/purchase" options={{ title: 'Record Purchase' }} />
          <Stack.Screen name="inventory/consume" options={{ title: 'Stock Consumption' }} />
          <Stack.Screen name="reports/index" options={{ title: 'Reports & Analytics' }} />
          <Stack.Screen name="settings/index" options={{ title: 'Settings' }} />
          <Stack.Screen name="backup/index" options={{ title: 'Backup & Restore' }} />
        </Stack>
      </>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      {renderMainContent()}
      {showSplash ? (
        <BrandSplashOverlay
          onDark={isDark}
          exiting={splashExiting}
          onExited={() => setShowSplash(false)}
        />
      ) : null}
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <RootNavigator />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  splashRoot: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  splashCenter: {
    alignItems: 'center',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 18,
  },
  brandWash: {
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -0.8,
  },
  brandPro: {
    fontSize: 32,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: '#2563EB',
  },
  brandTagline: {
    fontSize: 13.5,
    marginTop: 6,
    letterSpacing: 0.1,
  },
});
