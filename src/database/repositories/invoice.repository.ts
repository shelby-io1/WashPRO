import type { DatabaseExecutor, SQLParam } from '../migrations/types';
import type { IInvoiceRepository } from './interfaces';
import type {
  EntityId,
  Invoice,
  InvoiceEvent,
  InvoiceItem,
  InvoiceStatus,
  ISODate,
} from '../../types/domain';
import { getNowISO } from '../../utils/date';
import { generateId } from '../../utils/id';

interface InvoiceRow {
  id: string;
  invoice_number: string;
  wash_record_id: string;
  issue_date: string;
  status: InvoiceStatus;
  business_name_snapshot: string;
  business_phone_snapshot: string | null;
  business_address_snapshot: string | null;
  business_logo_snapshot: string | null;
  invoice_footer_snapshot: string | null;
  customer_id: string;
  customer_name_snapshot: string;
  customer_phone_snapshot: string | null;
  vehicle_registration_snapshot: string | null;
  vehicle_type_snapshot: string | null;
  subtotal_paisa: number;
  discount_paisa: number;
  grand_total_paisa: number;
  initial_paid_paisa: number;
  initial_balance_paisa: number;
  initial_payment_method_snapshot: string | null;
  pdf_file_uri: string | null;
  pdf_generated_at: string | null;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  created_at: string;
  updated_at: string;
}

interface InvoiceItemRow {
  id: string;
  invoice_id: string;
  service_id: string | null;
  description_snapshot: string;
  quantity: number;
  unit_price_paisa: number;
  line_total_paisa: number;
  sort_order: number;
}

interface InvoiceEventRow {
  id: string;
  invoice_id: string;
  event_type: InvoiceEvent['eventType'];
  payment_id: string | null;
  details_json: string | null;
  created_at: string;
}

function mapInvoice(r: InvoiceRow): Invoice {
  return {
    id: r.id,
    invoiceNumber: r.invoice_number,
    washRecordId: r.wash_record_id,
    issueDate: r.issue_date,
    status: r.status,
    businessNameSnapshot: r.business_name_snapshot,
    businessPhoneSnapshot: r.business_phone_snapshot,
    businessAddressSnapshot: r.business_address_snapshot,
    businessLogoSnapshot: r.business_logo_snapshot,
    invoiceFooterSnapshot: r.invoice_footer_snapshot,
    customerId: r.customer_id,
    customerNameSnapshot: r.customer_name_snapshot,
    customerPhoneSnapshot: r.customer_phone_snapshot,
    vehicleRegistrationSnapshot: r.vehicle_registration_snapshot,
    vehicleTypeSnapshot: r.vehicle_type_snapshot,
    subtotalPaisa: r.subtotal_paisa,
    discountPaisa: r.discount_paisa,
    grandTotalPaisa: r.grand_total_paisa,
    initialPaidPaisa: r.initial_paid_paisa,
    initialBalancePaisa: r.initial_balance_paisa,
    initialPaymentMethodSnapshot: r.initial_payment_method_snapshot,
    pdfFileUri: r.pdf_file_uri,
    pdfGeneratedAt: r.pdf_generated_at,
    cancelledAt: r.cancelled_at,
    cancellationReason: r.cancellation_reason,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class InvoiceRepository implements IInvoiceRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async getById(id: EntityId, tx?: DatabaseExecutor): Promise<Invoice | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<InvoiceRow>('SELECT * FROM invoices WHERE id = ?;', [id]);
    return row ? mapInvoice(row) : null;
  }

  async getByWashId(washRecordId: EntityId, tx?: DatabaseExecutor): Promise<Invoice | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<InvoiceRow>(
      'SELECT * FROM invoices WHERE wash_record_id = ? ORDER BY created_at DESC LIMIT 1;',
      [washRecordId]
    );
    return row ? mapInvoice(row) : null;
  }

  async getItems(invoiceId: EntityId, tx?: DatabaseExecutor): Promise<InvoiceItem[]> {
    const exec = tx ?? this.db;
    const rows = await exec.getAllAsync<InvoiceItemRow>(
      'SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order ASC;',
      [invoiceId]
    );
    return rows.map((r) => ({
      id: r.id,
      invoiceId: r.invoice_id,
      serviceId: r.service_id,
      descriptionSnapshot: r.description_snapshot,
      quantity: r.quantity,
      unitPricePaisa: r.unit_price_paisa,
      lineTotalPaisa: r.line_total_paisa,
      sortOrder: r.sort_order,
    }));
  }

  async listEvents(invoiceId: EntityId): Promise<InvoiceEvent[]> {
    const rows = await this.db.getAllAsync<InvoiceEventRow>(
      'SELECT * FROM invoice_events WHERE invoice_id = ? ORDER BY created_at DESC;',
      [invoiceId]
    );
    return rows.map((r) => ({
      id: r.id,
      invoiceId: r.invoice_id,
      eventType: r.event_type,
      paymentId: r.payment_id,
      detailsJson: r.details_json,
      createdAt: r.created_at,
    }));
  }

  async list(filters?: {
    startDate?: ISODate;
    endDate?: ISODate;
    status?: InvoiceStatus;
    search?: string;
  }): Promise<Invoice[]> {
    const conditions: string[] = ['1 = 1'];
    const params: SQLParam[] = [];

    if (filters?.startDate) {
      conditions.push('issue_date >= ?');
      params.push(filters.startDate);
    }
    if (filters?.endDate) {
      conditions.push('issue_date <= ?');
      params.push(filters.endDate);
    }
    if (filters?.status) {
      conditions.push('status = ?');
      params.push(filters.status);
    }
    if (filters?.search?.trim()) {
      const like = `%${filters.search.trim()}%`;
      conditions.push(
        '(invoice_number LIKE ? OR customer_name_snapshot LIKE ? OR vehicle_registration_snapshot LIKE ?)'
      );
      params.push(like, like, like);
    }

    const rows = await this.db.getAllAsync<InvoiceRow>(
      `SELECT * FROM invoices WHERE ${conditions.join(' AND ')} ORDER BY issue_date DESC, created_at DESC;`,
      params
    );
    return rows.map(mapInvoice);
  }

  async createSnapshot(
    invoice: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'>,
    items: Array<Omit<InvoiceItem, 'id' | 'invoiceId'>>,
    tx: DatabaseExecutor
  ): Promise<Invoice> {
    const id = generateId('inv');
    const now = getNowISO();

    await tx.runAsync(
      `INSERT INTO invoices (
        id, invoice_number, wash_record_id, issue_date, status,
        business_name_snapshot, business_phone_snapshot, business_address_snapshot,
        business_logo_snapshot, invoice_footer_snapshot,
        customer_id, customer_name_snapshot, customer_phone_snapshot,
        vehicle_registration_snapshot, vehicle_type_snapshot,
        subtotal_paisa, discount_paisa, grand_total_paisa,
        initial_paid_paisa, initial_balance_paisa, initial_payment_method_snapshot,
        pdf_file_uri, pdf_generated_at, cancelled_at, cancellation_reason,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        invoice.invoiceNumber,
        invoice.washRecordId,
        invoice.issueDate,
        invoice.status,
        invoice.businessNameSnapshot,
        invoice.businessPhoneSnapshot,
        invoice.businessAddressSnapshot,
        invoice.businessLogoSnapshot,
        invoice.invoiceFooterSnapshot,
        invoice.customerId,
        invoice.customerNameSnapshot,
        invoice.customerPhoneSnapshot,
        invoice.vehicleRegistrationSnapshot,
        invoice.vehicleTypeSnapshot,
        invoice.subtotalPaisa,
        invoice.discountPaisa,
        invoice.grandTotalPaisa,
        invoice.initialPaidPaisa,
        invoice.initialBalancePaisa,
        invoice.initialPaymentMethodSnapshot,
        invoice.pdfFileUri,
        invoice.pdfGeneratedAt,
        invoice.cancelledAt,
        invoice.cancellationReason,
        now,
        now,
      ]
    );

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      await tx.runAsync(
        `INSERT INTO invoice_items (
          id, invoice_id, service_id, description_snapshot, quantity,
          unit_price_paisa, line_total_paisa, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          generateId('invi'),
          id,
          item.serviceId,
          item.descriptionSnapshot,
          item.quantity,
          item.unitPricePaisa,
          item.lineTotalPaisa,
          item.sortOrder ?? i,
        ]
      );
    }

    return { ...invoice, id, createdAt: now, updatedAt: now };
  }

  async updateStatus(id: EntityId, status: InvoiceStatus, tx: DatabaseExecutor): Promise<void> {
    const now = getNowISO();
    await tx.runAsync('UPDATE invoices SET status = ?, updated_at = ? WHERE id = ?;', [
      status,
      now,
      id,
    ]);
  }

  async markCancelled(id: EntityId, reason: string, tx: DatabaseExecutor): Promise<void> {
    const now = getNowISO();
    await tx.runAsync(
      `UPDATE invoices SET status = 'cancelled', cancelled_at = ?, cancellation_reason = ?, updated_at = ? WHERE id = ?;`,
      [now, reason, now, id]
    );
  }

  async updatePdfMetadata(id: EntityId, pdfFileUri: string, tx?: DatabaseExecutor): Promise<void> {
    const exec = tx ?? this.db;
    const now = getNowISO();
    await exec.runAsync(
      'UPDATE invoices SET pdf_file_uri = ?, pdf_generated_at = ?, updated_at = ? WHERE id = ?;',
      [pdfFileUri, now, now, id]
    );
  }

  async appendEvent(
    event: Omit<InvoiceEvent, 'id' | 'createdAt'>,
    tx?: DatabaseExecutor
  ): Promise<InvoiceEvent> {
    const exec = tx ?? this.db;
    const id = generateId('invev');
    const now = getNowISO();
    await exec.runAsync(
      `INSERT INTO invoice_events (id, invoice_id, event_type, payment_id, details_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?);`,
      [id, event.invoiceId, event.eventType, event.paymentId, event.detailsJson, now]
    );
    return { ...event, id, createdAt: now };
  }
}
