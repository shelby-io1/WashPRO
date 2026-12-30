import type { UnitOfWork } from '../database/migrations/types';
import type {
  IAuditLogRepository,
  ICustomerRepository,
  IInvoiceRepository,
  ISequenceRepository,
  IServiceRepository,
  ISettingsRepository,
  IWashRepository,
} from '../database/repositories/interfaces';
import type {
  BusinessSettings,
  EntityId,
  Invoice,
  InvoiceItem,
  InvoiceStatus,
  Paisa,
  Payment,
} from '../types/domain';
import { formatDisplayDate, getYearFromISODate } from '../utils/date';
import { AppError } from '../utils/errors';
import { formatPKR } from '../utils/money';

const INVOICE_LOGO_SVG = `<svg width="40" height="40" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" rx="16" fill="#14243A"/><path d="M32 10C32 10 15 28.4 15 39.5C15 48.6127 22.6112 56 32 56C41.3888 56 49 48.6127 49 39.5C49 28.4 32 10 32 10Z" fill="#2563EB" fill-opacity="0.22" stroke="#3B82F6" stroke-width="2.5" stroke-linejoin="round"/><path d="M21.5 40.5L24.8 33.8C25.5 32.4 26.9 31.5 28.5 31.5H35.5C37.1 31.5 38.5 32.4 39.2 33.8L42.5 40.5" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M20 45.2C23.5 43.2 27.5 43.2 32 45.2C36.5 47.2 40.5 47.2 44 45.2" stroke="#60A5FA" stroke-width="2.6" stroke-linecap="round"/></svg>`;

function escapeHtml(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export class InvoiceService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly invoiceRepo: IInvoiceRepository,
    private readonly washRepo: IWashRepository,
    private readonly customerRepo: ICustomerRepository,
    private readonly serviceRepo: IServiceRepository,
    private readonly settingsRepo: ISettingsRepository,
    private readonly sequenceRepo: ISequenceRepository,
    private readonly auditRepo: IAuditLogRepository
  ) {}

  /**
   * Issues an immutable invoice snapshot for a wash transaction.
   * If an invoice already exists for this wash, returns the existing immutable snapshot.
   */
  async issueInvoiceForWash(washId: EntityId): Promise<{ invoice: Invoice; items: InvoiceItem[] }> {
    return this.uow.runInTransaction(async (tx) => {
      const existing = await this.invoiceRepo.getByWashId(washId, tx);
      if (existing) {
        const existingItems = await this.invoiceRepo.getItems(existing.id, tx);
        return { invoice: existing, items: existingItems };
      }

      const wash = await this.washRepo.getById(washId, tx);
      if (!wash) {
        throw new AppError('NOT_FOUND', 'Wash record not found.');
      }

      const [washItems, balance, customer, settings, vehicleTypes] = await Promise.all([
        this.washRepo.getItems(washId, tx),
        this.washRepo.getBalance(washId, tx),
        this.customerRepo.getById(wash.customerId, tx),
        this.settingsRepo.getBusinessSettings(tx),
        this.serviceRepo.listVehicleTypes(false),
      ]);

      if (!customer) {
        throw new AppError('NOT_FOUND', 'Customer record for this wash could not be found.');
      }

      const vehicleTypeName =
        vehicleTypes.find((v) => v.id === wash.vehicleTypeId)?.name ?? 'Vehicle';

      const paidPaisa = balance?.paidPaisa ?? 0;
      const outstandingPaisa = Math.max(0, wash.grandTotalPaisa - paidPaisa);
      const status: InvoiceStatus =
        wash.status === 'cancelled'
          ? 'cancelled'
          : outstandingPaisa === 0
            ? 'paid'
            : paidPaisa > 0
              ? 'partially_paid'
              : 'issued';

      const year = getYearFromISODate(wash.washDate);
      const invoiceNumber = await this.sequenceRepo.nextFormattedNumber(
        'invoice',
        settings.invoicePrefix || 'WPRO',
        year,
        tx
      );

      const snapshotItems: Array<Omit<InvoiceItem, 'id' | 'invoiceId'>> = washItems.map(
        (wi, idx) => ({
          serviceId: wi.serviceId,
          descriptionSnapshot: wi.serviceNameSnapshot,
          quantity: wi.quantity,
          unitPricePaisa: wi.unitPricePaisa,
          lineTotalPaisa: wi.lineTotalPaisa,
          sortOrder: idx,
        })
      );

      const invoice = await this.invoiceRepo.createSnapshot(
        {
          invoiceNumber,
          washRecordId: wash.id,
          issueDate: wash.washDate,
          status,
          businessNameSnapshot: settings.businessName,
          businessPhoneSnapshot: settings.phone || null,
          businessAddressSnapshot: settings.address || null,
          businessLogoSnapshot: settings.logoUri,
          invoiceFooterSnapshot: settings.invoiceFooter || null,
          customerId: customer.id,
          customerNameSnapshot: customer.fullName,
          customerPhoneSnapshot: customer.phone,
          vehicleRegistrationSnapshot: wash.registrationSnapshot,
          vehicleTypeSnapshot: vehicleTypeName,
          subtotalPaisa: wash.subtotalPaisa,
          discountPaisa: wash.discountPaisa,
          grandTotalPaisa: wash.grandTotalPaisa,
          initialPaidPaisa: paidPaisa,
          initialBalancePaisa: outstandingPaisa,
          initialPaymentMethodSnapshot: null,
          pdfFileUri: null,
          pdfGeneratedAt: null,
          cancelledAt: wash.cancelledAt,
          cancellationReason: wash.cancellationReason,
        },
        snapshotItems,
        tx
      );

      await this.invoiceRepo.appendEvent(
        {
          invoiceId: invoice.id,
          eventType: 'created',
          paymentId: null,
          detailsJson: JSON.stringify({ invoiceNumber, grandTotalPaisa: wash.grandTotalPaisa }),
        },
        tx
      );

      await this.auditRepo.append(
        {
          entityType: 'invoice',
          entityId: invoice.id,
          action: 'created',
          summary: `Issued invoice ${invoiceNumber} for wash ${wash.washNumber}`,
          oldValuesJson: null,
          newValuesJson: JSON.stringify({ invoiceNumber, washId: wash.id }),
        },
        tx
      );

      const createdItems = await this.invoiceRepo.getItems(invoice.id, tx);
      return { invoice, items: createdItems };
    });
  }

  async getInvoiceDetail(invoiceId: EntityId) {
    const invoice = await this.invoiceRepo.getById(invoiceId);
    if (!invoice) return null;
    const [items, events, balance] = await Promise.all([
      this.invoiceRepo.getItems(invoiceId),
      this.invoiceRepo.listEvents(invoiceId),
      this.washRepo.getBalance(invoice.washRecordId),
    ]);
    return {
      invoice,
      items,
      events,
      currentPaidPaisa: balance?.paidPaisa ?? invoice.initialPaidPaisa,
      currentOutstandingPaisa: balance?.outstandingPaisa ?? invoice.initialBalancePaisa,
    };
  }

  async listInvoices(filters?: { search?: string; status?: InvoiceStatus }) {
    return this.invoiceRepo.list(filters);
  }

  async recordPdfGenerated(invoiceId: EntityId, fileUri: string, isRegenerated = false) {
    await this.invoiceRepo.updatePdfMetadata(invoiceId, fileUri);
    await this.invoiceRepo.appendEvent({
      invoiceId,
      eventType: isRegenerated ? 'pdf_regenerated' : 'pdf_generated',
      paymentId: null,
      detailsJson: JSON.stringify({ fileUri }),
    });
  }

  async recordInvoiceEvent(
    invoiceId: EntityId,
    eventType: 'shared' | 'printed' | 'payment_receipt_generated',
    paymentId: EntityId | null = null,
    details?: Record<string, unknown>
  ) {
    await this.invoiceRepo.appendEvent({
      invoiceId,
      eventType,
      paymentId,
      detailsJson: details ? JSON.stringify(details) : null,
    });
  }

  /**
   * Builds clean, printable HTML for an immutable invoice snapshot.
   */
  buildInvoiceHtml(
    invoice: Invoice,
    items: InvoiceItem[],
    currentPaidPaisa: Paisa,
    currentOutstandingPaisa: Paisa
  ): string {
    const rowsHtml = items
      .map(
        (item) => `
        <tr>
          <td>${escapeHtml(item.descriptionSnapshot)}</td>
          <td class="num">${item.quantity}</td>
          <td class="num">${escapeHtml(formatPKR(item.unitPricePaisa))}</td>
          <td class="num">${escapeHtml(formatPKR(item.lineTotalPaisa))}</td>
        </tr>`
      )
      .join('');

    const statusLabel = invoice.status.replace('_', ' ').toUpperCase();
    const statusColor =
      invoice.status === 'paid'
        ? '#16A34A'
        : invoice.status === 'partially_paid'
          ? '#F59E0B'
          : invoice.status === 'cancelled'
            ? '#64748B'
            : '#DC2626';

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #172033; margin: 0; padding: 28px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #14243A; padding-bottom: 16px; margin-bottom: 20px; }
    .brand h1 { margin: 0; font-size: 24px; color: #14243A; }
    .brand p { margin: 3px 0; font-size: 12px; color: #64748B; }
    .inv-meta { text-align: right; }
    .inv-meta .num { font-size: 18px; font-weight: 700; color: #2563EB; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 700; color: #fff; background: ${statusColor}; margin-top: 6px; }
    .grid { display: flex; justify-content: space-between; margin-bottom: 20px; background: #F4F6F9; padding: 14px; border-radius: 8px; }
    .grid div { width: 48%; }
    .grid h3 { margin: 0 0 6px 0; font-size: 11px; text-transform: uppercase; color: #64748B; letter-spacing: 0.5px; }
    .grid p { margin: 2px 0; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 20px; }
    th { background: #14243A; color: #fff; text-align: left; padding: 10px 12px; font-size: 12px; }
    td { padding: 10px 12px; border-bottom: 1px solid #E2E8F0; font-size: 13px; }
    th.num, td.num { text-align: right; }
    .totals { width: 280px; margin-left: auto; }
    .totals-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13px; }
    .totals-row.grand { border-top: 2px solid #14243A; border-bottom: 2px solid #14243A; font-size: 16px; font-weight: 700; padding: 10px 0; margin: 6px 0; }
    .footer { margin-top: 32px; padding-top: 12px; border-top: 1px solid #E2E8F0; text-align: center; font-size: 12px; color: #64748B; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand" style="display:flex;align-items:center;gap:12px;">
      ${INVOICE_LOGO_SVG}
      <div>
        <h1>${escapeHtml(invoice.businessNameSnapshot)}</h1>
        ${invoice.businessPhoneSnapshot ? `<p>Phone: ${escapeHtml(invoice.businessPhoneSnapshot)}</p>` : ''}
        ${invoice.businessAddressSnapshot ? `<p>${escapeHtml(invoice.businessAddressSnapshot)}</p>` : ''}
      </div>
    </div>
    <div class="inv-meta">
      <div class="num">${escapeHtml(invoice.invoiceNumber)}</div>
      <div style="font-size:12px;color:#64748B;margin-top:4px;">Date: ${escapeHtml(formatDisplayDate(invoice.issueDate))}</div>
      <div class="badge">${statusLabel}</div>
    </div>
  </div>

  <div class="grid">
    <div>
      <h3>Customer</h3>
      <p><strong>${escapeHtml(invoice.customerNameSnapshot)}</strong></p>
      ${invoice.customerPhoneSnapshot ? `<p>${escapeHtml(invoice.customerPhoneSnapshot)}</p>` : ''}
    </div>
    <div>
      <h3>Vehicle</h3>
      <p><strong>${escapeHtml(invoice.vehicleRegistrationSnapshot || 'N/A')}</strong></p>
      <p>${escapeHtml(invoice.vehicleTypeSnapshot || '')}</p>
    </div>
  </div>

  <table>
    <thead>
      <tr>
        <th>Service</th>
        <th class="num">Qty</th>
        <th class="num">Unit Price</th>
        <th class="num">Total</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
    </tbody>
  </table>

  <div class="totals">
    <div class="totals-row"><span>Subtotal</span><span>${escapeHtml(formatPKR(invoice.subtotalPaisa))}</span></div>
    <div class="totals-row"><span>Discount</span><span>-${escapeHtml(formatPKR(invoice.discountPaisa))}</span></div>
    <div class="totals-row grand"><span>Grand Total</span><span>${escapeHtml(formatPKR(invoice.grandTotalPaisa))}</span></div>
    <div class="totals-row" style="color:#16A34A;font-weight:600;"><span>Amount Paid</span><span>${escapeHtml(formatPKR(currentPaidPaisa))}</span></div>
    <div class="totals-row" style="color:${currentOutstandingPaisa > 0 ? '#DC2626' : '#16A34A'};font-weight:700;"><span>Remaining Balance</span><span>${escapeHtml(formatPKR(currentOutstandingPaisa))}</span></div>
  </div>

  <div class="footer">
    ${escapeHtml(invoice.invoiceFooterSnapshot || 'Thank you for your business!')}
  </div>
</body>
</html>`;
  }

  /**
   * Builds a clean printable Payment Receipt HTML for subsequent credit/partial payments.
   */
  buildPaymentReceiptHtml(
    payment: Payment,
    invoice: Invoice | null,
    settings: BusinessSettings,
    remainingAfterPaisa: Paisa
  ): string {
    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #172033; padding: 28px; }
    .box { border: 1px solid #E2E8F0; border-radius: 10px; padding: 20px; max-width: 520px; margin: 0 auto; }
    h1 { margin: 0; font-size: 20px; color: #14243A; }
    .sub { font-size: 12px; color: #64748B; margin-bottom: 16px; }
    .row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #F1F5F9; font-size: 14px; }
    .amt { font-size: 22px; font-weight: 700; color: #16A34A; text-align: center; padding: 14px 0; background: #DCFCE7; border-radius: 8px; margin: 14px 0; }
  </style>
</head>
<body>
  <div class="box">
    <h1>${escapeHtml(settings.businessName)}</h1>
    <div class="sub">Payment Receipt · ${escapeHtml(payment.receiptNumber)}</div>
    <div class="amt">${escapeHtml(formatPKR(payment.amountPaisa))}</div>
    <div class="row"><span>Date</span><strong>${escapeHtml(formatDisplayDate(payment.paymentDate))}</strong></div>
    ${invoice ? `<div class="row"><span>Invoice</span><strong>${escapeHtml(invoice.invoiceNumber)}</strong></div>` : ''}
    ${invoice ? `<div class="row"><span>Customer</span><strong>${escapeHtml(invoice.customerNameSnapshot)}</strong></div>` : ''}
    <div class="row"><span>Remaining Balance</span><strong>${escapeHtml(formatPKR(remainingAfterPaisa))}</strong></div>
  </div>
</body>
</html>`;
  }
}
