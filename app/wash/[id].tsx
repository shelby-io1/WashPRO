import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { getServices } from '../../src/services/container';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { SPACING } from '../../src/theme/tokens';
import type { Paisa, WashRecord, WashRecordItem } from '../../src/types/domain';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  ErrorBanner,
  FormInput,
  LoadingState,
} from '../../src/components/ui';
import { formatPKR, rupeesToPaisa } from '../../src/utils/money';
import { formatDisplayDate } from '../../src/utils/date';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function WashDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const triggerRefresh = useAppStore((s) => s.triggerRefresh);

  const [detail, setDetail] = useState<{
    wash: WashRecord;
    items: WashRecordItem[];
    paidPaisa: Paisa;
    outstandingPaisa: Paisa;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [issuingInvoice, setIssuingInvoice] = useState(false);
  const [payRs, setPayRs] = useState('');
  const [paying, setPaying] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const data = await getServices().washService.getWashDetail(id);
      setDetail(data);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const handleOpenInvoice = async () => {
    if (!id) return;
    try {
      setIssuingInvoice(true);
      setError(null);
      const { invoice } = await getServices().invoiceService.issueInvoiceForWash(id);
      triggerRefresh();
      router.push(`/invoices/${invoice.id}`);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setIssuingInvoice(false);
    }
  };

  const handleReceivePayment = async () => {
    if (!detail) return;
    try {
      const amountPaisa = rupeesToPaisa(payRs || '0');
      if (amountPaisa <= 0) {
        setError('Enter a positive payment amount.');
        return;
      }
      setPaying(true);
      setError(null);
      await getServices().paymentService.receiveCustomerPayment({
        customerId: detail.wash.customerId,
        amountPaisa,
        paymentMethodId: 'pm_cash',
        cashAccountId: 'acct_cash_drawer',
        allocations: [{ washRecordId: detail.wash.id, amountPaisa }],
        notes: `Follow-up payment for ${detail.wash.washNumber}`,
      });
      setPayRs('');
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setPaying(false);
    }
  };

  const handleCancelWash = async () => {
    if (!id) return;
    try {
      setCancelling(true);
      setError(null);
      await getServices().washService.cancelWash(id, cancelReason || 'Cancelled by owner');
      setShowCancelModal(false);
      triggerRefresh();
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  if (loading) return <LoadingState message="Loading wash details..." />;
  if (!detail) {
    return (
      <View style={{ flex: 1, padding: SPACING.lg, backgroundColor: colors.background }}>
        <ErrorBanner message="Wash record not found." />
      </View>
    );
  }

  const { wash, items, paidPaisa, outstandingPaisa } = detail;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}

      <Card style={{ gap: 8 }}>
        <View style={styles.rowBetween}>
          <Text style={[styles.title, { color: colors.textPrimary }]}>{wash.washNumber}</Text>
          <Badge
            label={wash.paymentStatus.replace('_', ' ').toUpperCase()}
            tone={
              wash.paymentStatus === 'paid'
                ? 'success'
                : wash.paymentStatus === 'partially_paid'
                  ? 'warning'
                  : wash.paymentStatus === 'unpaid'
                    ? 'danger'
                    : 'neutral'
            }
          />
        </View>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
          {formatDisplayDate(wash.washDate)} · {wash.washTime}
          {wash.registrationSnapshot ? ` · ${wash.registrationSnapshot}` : ''}
        </Text>
        {wash.cancellationReason ? (
          <Text style={{ color: colors.danger, fontSize: 13, fontWeight: '600' }}>
            Cancelled: {wash.cancellationReason}
          </Text>
        ) : null}
      </Card>

      <Card style={{ gap: 10 }}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Services</Text>
        {items.map((item) => (
          <View key={item.id} style={styles.rowBetween}>
            <Text style={{ color: colors.textPrimary }}>
              {item.serviceNameSnapshot} × {item.quantity}
            </Text>
            <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
              {formatPKR(item.lineTotalPaisa)}
            </Text>
          </View>
        ))}
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <View style={styles.rowBetween}>
          <Text style={{ color: colors.textSecondary }}>Subtotal</Text>
          <Text style={{ color: colors.textPrimary }}>{formatPKR(wash.subtotalPaisa)}</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: colors.textSecondary }}>Discount</Text>
          <Text style={{ color: colors.textPrimary }}>-{formatPKR(wash.discountPaisa)}</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 16 }}>Grand Total</Text>
          <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 16 }}>
            {formatPKR(wash.grandTotalPaisa)}
          </Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: colors.success, fontWeight: '600' }}>Amount Paid</Text>
          <Text style={{ color: colors.success, fontWeight: '700' }}>{formatPKR(paidPaisa)}</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: colors.danger, fontWeight: '600' }}>Remaining Balance</Text>
          <Text style={{ color: colors.danger, fontWeight: '700' }}>
            {formatPKR(outstandingPaisa)}
          </Text>
        </View>
      </Card>

      <Button
        title="View / Generate Invoice PDF"
        onPress={handleOpenInvoice}
        loading={issuingInvoice}
      />

      {wash.status === 'completed' && outstandingPaisa > 0 ? (
        <Card style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Receive Remaining Payment
          </Text>
          <FormInput
            label={`Amount Received (PKR) — Max ${formatPKR(outstandingPaisa)}`}
            value={payRs}
            onChangeText={setPayRs}
            keyboardType="numeric"
            placeholder={String(outstandingPaisa / 100)}
          />
          <Button title="Record Payment (Cash)" onPress={handleReceivePayment} loading={paying} />
        </Card>
      ) : null}

      {wash.status === 'completed' ? (
        <Card style={{ gap: 10 }}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Controlled Reversal
          </Text>
          <FormInput
            label="Cancellation Reason"
            value={cancelReason}
            onChangeText={setCancelReason}
            placeholder="e.g., Duplicate entry or customer cancelled"
          />
          <Button
            title="Cancel Wash & Reverse Ledger"
            variant="danger"
            onPress={() => setShowCancelModal(true)}
            loading={cancelling}
          />
        </Card>
      ) : null}

      <ConfirmDialog
        visible={showCancelModal}
        title="Cancel Wash Transaction?"
        message="This will mark the wash cancelled, reverse any allocated cash/bank payments in the Cashbook, and adjust the customer's credit ledger while preserving audit history."
        confirmLabel="Yes, Cancel Wash"
        destructive
        onConfirm={handleCancelWash}
        onCancel={() => setShowCancelModal(false)}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 18, fontWeight: '700' },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  divider: { height: 1, marginVertical: 4 },
});
