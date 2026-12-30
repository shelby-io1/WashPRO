import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { FileDown, Printer, Share2 } from 'lucide-react-native';
import { getServices } from '../../src/services/container';
import {
  generateAndSavePdf,
  printHtmlDocument,
  sharePdfFile,
} from '../../src/services/pdf.service';
import { useAppStore } from '../../src/store/app.store';
import { useTheme } from '../../src/theme/ThemeProvider';
import { SPACING } from '../../src/theme/tokens';
import type { Invoice, InvoiceEvent, InvoiceItem, Paisa } from '../../src/types/domain';
import { Badge, Button, Card, ErrorBanner, LoadingState } from '../../src/components/ui';
import { formatDisplayDate } from '../../src/utils/date';
import { formatPKR } from '../../src/utils/money';
import { getUserFriendlyErrorMessage } from '../../src/utils/errors';

export default function InvoiceDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const refreshTick = useAppStore((s) => s.refreshTick);

  const [detail, setDetail] = useState<{
    invoice: Invoice;
    items: InvoiceItem[];
    events: InvoiceEvent[];
    currentPaidPaisa: Paisa;
    currentOutstandingPaisa: Paisa;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const data = await getServices().invoiceService.getInvoiceDetail(id);
      setDetail(data);
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load, refreshTick]);

  const ensurePdf = async (): Promise<string> => {
    if (!detail) throw new Error('Invoice not loaded');
    const { invoice, items, currentPaidPaisa, currentOutstandingPaisa } = detail;
    const html = getServices().invoiceService.buildInvoiceHtml(
      invoice,
      items,
      currentPaidPaisa,
      currentOutstandingPaisa
    );
    const isRegenerated = Boolean(invoice.pdfFileUri);
    const fileUri = await generateAndSavePdf(html, invoice.invoiceNumber);
    await getServices().invoiceService.recordPdfGenerated(invoice.id, fileUri, isRegenerated);
    return fileUri;
  };

  const handleGeneratePdf = async () => {
    try {
      setBusy(true);
      setError(null);
      setFeedback(null);
      await ensurePdf();
      setFeedback('Invoice PDF saved locally for offline viewing and sharing.');
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSharePdf = async () => {
    if (!detail) return;
    try {
      setBusy(true);
      setError(null);
      setFeedback(null);
      const fileUri = detail.invoice.pdfFileUri ?? (await ensurePdf());
      await sharePdfFile(fileUri, `Share Invoice ${detail.invoice.invoiceNumber}`);
      await getServices().invoiceService.recordInvoiceEvent(detail.invoice.id, 'shared');
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handlePrint = async () => {
    if (!detail) return;
    try {
      setBusy(true);
      setError(null);
      const html = getServices().invoiceService.buildInvoiceHtml(
        detail.invoice,
        detail.items,
        detail.currentPaidPaisa,
        detail.currentOutstandingPaisa
      );
      await printHtmlDocument(html);
      await getServices().invoiceService.recordInvoiceEvent(detail.invoice.id, 'printed');
      await load();
    } catch (err) {
      setError(getUserFriendlyErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <LoadingState message="Loading invoice snapshot..." />;
  if (!detail) {
    return (
      <View style={{ flex: 1, padding: SPACING.lg, backgroundColor: colors.background }}>
        <ErrorBanner message="Invoice not found." />
      </View>
    );
  }

  const { invoice, items, events, currentPaidPaisa, currentOutstandingPaisa } = detail;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      {error ? <ErrorBanner message={error} onRetry={load} /> : null}
      {feedback ? (
        <Card style={{ backgroundColor: colors.successSoft, borderColor: colors.success }}>
          <Text style={{ color: colors.success, fontWeight: '600', fontSize: 13 }}>{feedback}</Text>
        </Card>
      ) : null}

      {/* Immutable Invoice Snapshot Card */}
      <Card style={{ gap: 10 }}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={{ color: colors.primaryBlue, fontWeight: '700', fontSize: 18 }}>
              {invoice.invoiceNumber}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 12 }}>
              Issued: {formatDisplayDate(invoice.issueDate)}
            </Text>
          </View>
          <Badge
            label={invoice.status.replace('_', ' ').toUpperCase()}
            tone={
              invoice.status === 'paid'
                ? 'success'
                : invoice.status === 'partially_paid'
                  ? 'warning'
                  : invoice.status === 'cancelled'
                    ? 'neutral'
                    : 'danger'
            }
          />
        </View>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
          {invoice.businessNameSnapshot}
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
          Customer: {invoice.customerNameSnapshot}
          {invoice.customerPhoneSnapshot ? ` (${invoice.customerPhoneSnapshot})` : ''}
        </Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
          Vehicle: {invoice.vehicleRegistrationSnapshot ?? 'N/A'} ·{' '}
          {invoice.vehicleTypeSnapshot ?? ''}
        </Text>

        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        {items.map((item) => (
          <View key={item.id} style={styles.rowBetween}>
            <Text style={{ color: colors.textPrimary, flex: 1 }}>
              {item.descriptionSnapshot} × {item.quantity}
            </Text>
            <Text style={{ color: colors.textPrimary, fontWeight: '700' }}>
              {formatPKR(item.lineTotalPaisa)}
            </Text>
          </View>
        ))}

        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <View style={styles.rowBetween}>
          <Text style={{ color: colors.textSecondary }}>Subtotal</Text>
          <Text style={{ color: colors.textPrimary }}>{formatPKR(invoice.subtotalPaisa)}</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: colors.textSecondary }}>Discount</Text>
          <Text style={{ color: colors.textPrimary }}>-{formatPKR(invoice.discountPaisa)}</Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 16 }}>Grand Total</Text>
          <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 16 }}>
            {formatPKR(invoice.grandTotalPaisa)}
          </Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: colors.success, fontWeight: '600' }}>Paid to Date</Text>
          <Text style={{ color: colors.success, fontWeight: '700' }}>
            {formatPKR(currentPaidPaisa)}
          </Text>
        </View>
        <View style={styles.rowBetween}>
          <Text style={{ color: colors.danger, fontWeight: '600' }}>Remaining Balance</Text>
          <Text style={{ color: colors.danger, fontWeight: '700' }}>
            {formatPKR(currentOutstandingPaisa)}
          </Text>
        </View>
      </Card>

      {/* PDF & Native Share Actions */}
      <View style={{ gap: SPACING.sm }}>
        <Button
          title={invoice.pdfFileUri ? 'Regenerate Offline PDF' : 'Generate Offline PDF'}
          onPress={handleGeneratePdf}
          loading={busy}
          icon={<FileDown color="#FFF" size={18} />}
        />
        <Button
          title="Share PDF (WhatsApp / Android Share)"
          variant="secondary"
          onPress={handleSharePdf}
          loading={busy}
          icon={<Share2 color={colors.primaryBlue} size={18} />}
        />
        <Button
          title="Print Invoice"
          variant="secondary"
          onPress={handlePrint}
          loading={busy}
          icon={<Printer color={colors.primaryBlue} size={18} />}
        />
      </View>

      {/* Invoice Events Audit */}
      <Card style={{ gap: 8 }}>
        <Text style={{ color: colors.textPrimary, fontWeight: '700', fontSize: 14 }}>
          Invoice Activity ({events.length})
        </Text>
        {events.map((ev) => (
          <View key={ev.id} style={styles.rowBetween}>
            <Text style={{ color: colors.textPrimary, fontSize: 13 }}>
              {ev.eventType.replace(/_/g, ' ')}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 11 }}>
              {ev.createdAt.slice(0, 16).replace('T', ' ')}
            </Text>
          </View>
        ))}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 40 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  divider: { height: 1, marginVertical: 4 },
});
