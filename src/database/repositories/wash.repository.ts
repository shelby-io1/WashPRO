import type { DatabaseExecutor, SQLParam } from '../migrations/types';
import type { IDailySummaryRepository, IWashRepository, WashFilter } from './interfaces';
import type {
  DailySummary,
  DailySummaryItem,
  DateRangeFilter,
  EntityId,
  ISODate,
  Paisa,
  PaymentStatus,
  WashBalanceView,
  WashRecord,
  WashRecordItem,
} from '../../types/domain';
import { getNowISO } from '../../utils/date';
import { generateId } from '../../utils/id';

interface WashRow {
  id: string;
  wash_number: string;
  wash_date: string;
  wash_time: string;
  customer_id: string;
  vehicle_id: string | null;
  vehicle_type_id: string;
  registration_snapshot: string | null;
  subtotal_paisa: number;
  discount_paisa: number;
  grand_total_paisa: number;
  payment_status: PaymentStatus;
  status: 'completed' | 'cancelled';
  cancelled_at: string | null;
  cancellation_reason: string | null;
  notes: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
  paid_paisa?: number;
  outstanding_paisa?: number;
}

interface WashItemRow {
  id: string;
  wash_record_id: string;
  service_id: string;
  service_name_snapshot: string;
  quantity: number;
  unit_price_paisa: number;
  line_total_paisa: number;
  created_at: string;
}

interface DailySummaryRow {
  id: string;
  summary_date: string;
  source_mode: 'aggregate_only' | 'supplemental_no_overlap';
  total_vehicles: number;
  total_revenue_paisa: number;
  cash_received_paisa: number;
  bank_received_paisa: number;
  other_received_paisa: number;
  outstanding_paisa: number;
  overlap_acknowledged: number;
  status: 'posted' | 'reversed';
  reversed_of_id: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface DailySummaryItemRow {
  id: string;
  daily_summary_id: string;
  vehicle_type_id: string;
  service_category_id: string | null;
  vehicle_count: number;
  revenue_paisa: number;
}

function mapWash(row: WashRow): WashRecord {
  return {
    id: row.id,
    washNumber: row.wash_number,
    washDate: row.wash_date,
    washTime: row.wash_time,
    customerId: row.customer_id,
    vehicleId: row.vehicle_id,
    vehicleTypeId: row.vehicle_type_id,
    registrationSnapshot: row.registration_snapshot,
    subtotalPaisa: row.subtotal_paisa,
    discountPaisa: row.discount_paisa,
    grandTotalPaisa: row.grand_total_paisa,
    paymentStatus: row.payment_status,
    status: row.status,
    cancelledAt: row.cancelled_at,
    cancellationReason: row.cancellation_reason,
    notes: row.notes,
    idempotencyKey: row.idempotency_key,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDailySummary(row: DailySummaryRow): DailySummary {
  return {
    id: row.id,
    summaryDate: row.summary_date,
    sourceMode: row.source_mode,
    totalVehicles: row.total_vehicles,
    totalRevenuePaisa: row.total_revenue_paisa,
    cashReceivedPaisa: row.cash_received_paisa,
    bankReceivedPaisa: row.bank_received_paisa,
    otherReceivedPaisa: row.other_received_paisa,
    outstandingPaisa: row.outstanding_paisa,
    overlapAcknowledged: row.overlap_acknowledged === 1,
    status: row.status,
    reversedOfId: row.reversed_of_id,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class WashRepository implements IWashRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async getById(id: EntityId, tx?: DatabaseExecutor): Promise<WashRecord | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<WashRow>('SELECT * FROM wash_records WHERE id = ?;', [id]);
    return row ? mapWash(row) : null;
  }

  async getByIdempotencyKey(key: string, tx?: DatabaseExecutor): Promise<WashRecord | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<WashRow>(
      'SELECT * FROM wash_records WHERE idempotency_key = ?;',
      [key]
    );
    return row ? mapWash(row) : null;
  }

  async getItems(washRecordId: EntityId, tx?: DatabaseExecutor): Promise<WashRecordItem[]> {
    const exec = tx ?? this.db;
    const rows = await exec.getAllAsync<WashItemRow>(
      'SELECT * FROM wash_record_items WHERE wash_record_id = ? ORDER BY created_at ASC;',
      [washRecordId]
    );
    return rows.map((r) => ({
      id: r.id,
      washRecordId: r.wash_record_id,
      serviceId: r.service_id,
      serviceNameSnapshot: r.service_name_snapshot,
      quantity: r.quantity,
      unitPricePaisa: r.unit_price_paisa,
      lineTotalPaisa: r.line_total_paisa,
      createdAt: r.created_at,
    }));
  }

  async getBalance(washRecordId: EntityId, tx?: DatabaseExecutor): Promise<WashBalanceView | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<{
      wash_record_id: string;
      wash_number: string;
      wash_date: string;
      customer_id: string;
      status: 'completed' | 'cancelled';
      grand_total_paisa: number;
      paid_paisa: number;
      outstanding_paisa: number;
    }>('SELECT * FROM v_wash_balances WHERE wash_record_id = ?;', [washRecordId]);

    if (!row) return null;
    return {
      washRecordId: row.wash_record_id,
      washNumber: row.wash_number,
      washDate: row.wash_date,
      customerId: row.customer_id,
      status: row.status,
      grandTotalPaisa: row.grand_total_paisa,
      paidPaisa: row.paid_paisa,
      outstandingPaisa: row.outstanding_paisa,
    };
  }

  async list(
    filters?: WashFilter
  ): Promise<Array<WashRecord & { paidPaisa: Paisa; outstandingPaisa: Paisa }>> {
    const conditions: string[] = ['1 = 1'];
    const params: SQLParam[] = [];

    if (filters?.startDate) {
      conditions.push('w.wash_date >= ?');
      params.push(filters.startDate);
    }
    if (filters?.endDate) {
      conditions.push('w.wash_date <= ?');
      params.push(filters.endDate);
    }
    if (filters?.customerId) {
      conditions.push('w.customer_id = ?');
      params.push(filters.customerId);
    }
    if (filters?.vehicleTypeId) {
      conditions.push('w.vehicle_type_id = ?');
      params.push(filters.vehicleTypeId);
    }
    if (filters?.paymentStatus) {
      conditions.push('w.payment_status = ?');
      params.push(filters.paymentStatus);
    }
    if (filters?.searchRegistration?.trim()) {
      conditions.push('w.registration_snapshot LIKE ?');
      params.push(`%${filters.searchRegistration.trim().toUpperCase()}%`);
    }
    if (filters?.serviceId) {
      conditions.push(
        'EXISTS (SELECT 1 FROM wash_record_items wi WHERE wi.wash_record_id = w.id AND wi.service_id = ?)'
      );
      params.push(filters.serviceId);
    }

    const rows = await this.db.getAllAsync<WashRow>(
      `SELECT w.*, vb.paid_paisa, vb.outstanding_paisa
       FROM wash_records w
       JOIN v_wash_balances vb ON vb.wash_record_id = w.id
       WHERE ${conditions.join(' AND ')}
       ORDER BY w.wash_date DESC, w.wash_time DESC, w.created_at DESC;`,
      params
    );

    return rows.map((r) => ({
      ...mapWash(r),
      paidPaisa: r.paid_paisa ?? 0,
      outstandingPaisa: r.outstanding_paisa ?? 0,
    }));
  }

  async countActiveByDate(date: ISODate, tx?: DatabaseExecutor): Promise<number> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<{ cnt: number }>(
      "SELECT COUNT(*) AS cnt FROM wash_records WHERE wash_date = ? AND status = 'completed';",
      [date]
    );
    return row?.cnt ?? 0;
  }

  async create(
    wash: Omit<WashRecord, 'id' | 'createdAt' | 'updatedAt'>,
    items: Array<Omit<WashRecordItem, 'id' | 'washRecordId' | 'createdAt'>>,
    tx: DatabaseExecutor
  ): Promise<{ wash: WashRecord; items: WashRecordItem[] }> {
    const id = generateId('wash');
    const now = getNowISO();

    await tx.runAsync(
      `INSERT INTO wash_records (
        id, wash_number, wash_date, wash_time, customer_id, vehicle_id, vehicle_type_id,
        registration_snapshot, subtotal_paisa, discount_paisa, grand_total_paisa,
        payment_status, status, cancelled_at, cancellation_reason, notes, idempotency_key,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        wash.washNumber,
        wash.washDate,
        wash.washTime,
        wash.customerId,
        wash.vehicleId,
        wash.vehicleTypeId,
        wash.registrationSnapshot,
        wash.subtotalPaisa,
        wash.discountPaisa,
        wash.grandTotalPaisa,
        wash.paymentStatus,
        wash.status,
        wash.cancelledAt,
        wash.cancellationReason,
        wash.notes,
        wash.idempotencyKey,
        now,
        now,
      ]
    );

    const createdItems: WashRecordItem[] = [];
    for (const item of items) {
      const itemId = generateId('wi');
      await tx.runAsync(
        `INSERT INTO wash_record_items (
          id, wash_record_id, service_id, service_name_snapshot, quantity,
          unit_price_paisa, line_total_paisa, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          itemId,
          id,
          item.serviceId,
          item.serviceNameSnapshot,
          item.quantity,
          item.unitPricePaisa,
          item.lineTotalPaisa,
          now,
        ]
      );
      createdItems.push({ ...item, id: itemId, washRecordId: id, createdAt: now });
    }

    return {
      wash: { ...wash, id, createdAt: now, updatedAt: now },
      items: createdItems,
    };
  }

  async updatePaymentStatus(
    id: EntityId,
    status: PaymentStatus,
    tx: DatabaseExecutor
  ): Promise<void> {
    await tx.runAsync(
      'UPDATE wash_records SET payment_status = ?, updated_at = ? WHERE id = ?;',
      [status, getNowISO(), id]
    );
  }

  async markCancelled(id: EntityId, reason: string, tx: DatabaseExecutor): Promise<void> {
    const now = getNowISO();
    await tx.runAsync(
      `UPDATE wash_records
       SET status = 'cancelled', payment_status = 'cancelled', cancelled_at = ?, cancellation_reason = ?, updated_at = ?
       WHERE id = ?;`,
      [now, reason, now, id]
    );
  }
}

export class DailySummaryRepository implements IDailySummaryRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async getById(id: EntityId, tx?: DatabaseExecutor): Promise<DailySummary | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<DailySummaryRow>(
      'SELECT * FROM daily_summaries WHERE id = ?;',
      [id]
    );
    return row ? mapDailySummary(row) : null;
  }

  async listByDateRange(range: DateRangeFilter): Promise<DailySummary[]> {
    const rows = await this.db.getAllAsync<DailySummaryRow>(
      `SELECT * FROM daily_summaries
       WHERE summary_date >= ? AND summary_date <= ?
       ORDER BY summary_date DESC, created_at DESC;`,
      [range.startDate, range.endDate]
    );
    return rows.map(mapDailySummary);
  }

  async getItems(summaryId: EntityId): Promise<DailySummaryItem[]> {
    const rows = await this.db.getAllAsync<DailySummaryItemRow>(
      'SELECT * FROM daily_summary_items WHERE daily_summary_id = ?;',
      [summaryId]
    );
    return rows.map((r) => ({
      id: r.id,
      dailySummaryId: r.daily_summary_id,
      vehicleTypeId: r.vehicle_type_id,
      serviceCategoryId: r.service_category_id,
      vehicleCount: r.vehicle_count,
      revenuePaisa: r.revenue_paisa,
    }));
  }

  async create(
    summary: Omit<DailySummary, 'id' | 'createdAt' | 'updatedAt'>,
    items: Array<Omit<DailySummaryItem, 'id' | 'dailySummaryId'>>,
    tx: DatabaseExecutor
  ): Promise<DailySummary> {
    const id = generateId('dsum');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO daily_summaries (
        id, summary_date, source_mode, total_vehicles, total_revenue_paisa,
        cash_received_paisa, bank_received_paisa, other_received_paisa, outstanding_paisa,
        overlap_acknowledged, status, reversed_of_id, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        summary.summaryDate,
        summary.sourceMode,
        summary.totalVehicles,
        summary.totalRevenuePaisa,
        summary.cashReceivedPaisa,
        summary.bankReceivedPaisa,
        summary.otherReceivedPaisa,
        summary.outstandingPaisa,
        summary.overlapAcknowledged ? 1 : 0,
        summary.status,
        summary.reversedOfId,
        summary.notes,
        now,
        now,
      ]
    );

    for (const item of items) {
      await tx.runAsync(
        `INSERT INTO daily_summary_items (
          id, daily_summary_id, vehicle_type_id, service_category_id, vehicle_count, revenue_paisa
        ) VALUES (?, ?, ?, ?, ?, ?);`,
        [
          generateId('dsi'),
          id,
          item.vehicleTypeId,
          item.serviceCategoryId,
          item.vehicleCount,
          item.revenuePaisa,
        ]
      );
    }

    return { ...summary, id, createdAt: now, updatedAt: now };
  }

  async markReversed(id: EntityId, tx: DatabaseExecutor): Promise<void> {
    await tx.runAsync(
      "UPDATE daily_summaries SET status = 'reversed', updated_at = ? WHERE id = ?;",
      [getNowISO(), id]
    );
  }
}
