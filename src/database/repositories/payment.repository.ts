import type { DatabaseExecutor, SQLParam } from '../migrations/types';
import type { ICashbookRepository, ICreditRepository, IPaymentRepository } from './interfaces';
import type {
  CashAccount,
  CashMovement,
  CashReconciliation,
  CreditTransaction,
  Customer,
  DateRangeFilter,
  EntityId,
  ISODate,
  Paisa,
  Payment,
  PaymentAllocation,
  PaymentAllocationTargetType,
  PaymentMethod,
} from '../../types/domain';
import { getNowISO } from '../../utils/date';
import { generateId } from '../../utils/id';

interface PaymentMethodRow {
  id: string;
  name: string;
  method_type: 'cash' | 'bank' | 'mobile_wallet' | 'other';
  default_cash_account_id: string | null;
  is_active: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface PaymentRow {
  id: string;
  receipt_number: string;
  payment_date: string;
  direction: 'inflow' | 'outflow';
  party_type: 'customer' | 'supplier' | 'employee' | 'other';
  party_id: string | null;
  amount_paisa: number;
  payment_method_id: string;
  cash_account_id: string;
  reference_number: string | null;
  status: 'posted' | 'reversed';
  reversed_of_id: string | null;
  notes: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

interface AllocationRow {
  id: string;
  payment_id: string;
  target_type: PaymentAllocationTargetType;
  target_id: string;
  allocated_amount_paisa: number;
  created_at: string;
}

interface CashAccountBalanceRow {
  id: string;
  name: string;
  account_type: 'cash' | 'bank' | 'mobile_wallet';
  opening_balance_paisa: number;
  opening_balance_date: string;
  is_default: number;
  is_active: number;
  created_at: string;
  updated_at: string;
  current_balance_paisa: number;
}

interface CashMovementRow {
  id: string;
  movement_date: string;
  cash_account_id: string;
  movement_type: CashMovement['movementType'];
  amount_paisa: number;
  signed_paisa: number;
  source_type: CashMovement['sourceType'];
  source_id: string;
  description: string | null;
  created_at: string;
}

interface CreditTransactionRow {
  id: string;
  credit_account_id: string;
  customer_id: string;
  transaction_date: string;
  transaction_type: CreditTransaction['transactionType'];
  amount_paisa: number;
  signed_amount_paisa: number;
  source_type: CreditTransaction['sourceType'];
  source_id: string;
  notes: string | null;
  created_at: string;
}

function mapPayment(r: PaymentRow): Payment {
  return {
    id: r.id,
    receiptNumber: r.receipt_number,
    paymentDate: r.payment_date,
    direction: r.direction,
    partyType: r.party_type,
    partyId: r.party_id,
    amountPaisa: r.amount_paisa,
    paymentMethodId: r.payment_method_id,
    cashAccountId: r.cash_account_id,
    referenceNumber: r.reference_number,
    status: r.status,
    reversedOfId: r.reversed_of_id,
    notes: r.notes,
    idempotencyKey: r.idempotency_key,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class PaymentRepository implements IPaymentRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async listPaymentMethods(activeOnly = true): Promise<PaymentMethod[]> {
    const sql = activeOnly
      ? 'SELECT * FROM payment_methods WHERE is_active = 1 ORDER BY sort_order ASC, name ASC;'
      : 'SELECT * FROM payment_methods ORDER BY sort_order ASC, name ASC;';
    const rows = await this.db.getAllAsync<PaymentMethodRow>(sql);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      methodType: r.method_type,
      defaultCashAccountId: r.default_cash_account_id,
      isActive: r.is_active === 1,
      sortOrder: r.sort_order,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async getById(id: EntityId, tx?: DatabaseExecutor): Promise<Payment | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<PaymentRow>('SELECT * FROM payments WHERE id = ?;', [id]);
    return row ? mapPayment(row) : null;
  }

  async getByIdempotencyKey(key: string, tx?: DatabaseExecutor): Promise<Payment | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<PaymentRow>(
      'SELECT * FROM payments WHERE idempotency_key = ?;',
      [key]
    );
    return row ? mapPayment(row) : null;
  }

  async createPayment(
    payment: Omit<Payment, 'id' | 'createdAt' | 'updatedAt'>,
    tx: DatabaseExecutor
  ): Promise<Payment> {
    const id = generateId('pay');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO payments (
        id, receipt_number, payment_date, direction, party_type, party_id, amount_paisa,
        payment_method_id, cash_account_id, reference_number, status, reversed_of_id,
        notes, idempotency_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        payment.receiptNumber,
        payment.paymentDate,
        payment.direction,
        payment.partyType,
        payment.partyId,
        payment.amountPaisa,
        payment.paymentMethodId,
        payment.cashAccountId,
        payment.referenceNumber,
        payment.status,
        payment.reversedOfId,
        payment.notes,
        payment.idempotencyKey,
        now,
        now,
      ]
    );
    return { ...payment, id, createdAt: now, updatedAt: now };
  }

  async createAllocation(
    allocation: Omit<PaymentAllocation, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<PaymentAllocation> {
    const id = generateId('pa');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO payment_allocations (id, payment_id, target_type, target_id, allocated_amount_paisa, created_at)
       VALUES (?, ?, ?, ?, ?, ?);`,
      [
        id,
        allocation.paymentId,
        allocation.targetType,
        allocation.targetId,
        allocation.allocatedAmountPaisa,
        now,
      ]
    );
    return { ...allocation, id, createdAt: now };
  }

  async getAllocationsByTarget(
    targetType: PaymentAllocationTargetType,
    targetId: EntityId,
    tx?: DatabaseExecutor
  ): Promise<PaymentAllocation[]> {
    const exec = tx ?? this.db;
    const rows = await exec.getAllAsync<AllocationRow>(
      `SELECT pa.* FROM payment_allocations pa
       JOIN payments p ON p.id = pa.payment_id
       WHERE pa.target_type = ? AND pa.target_id = ? AND p.status = 'posted'
       ORDER BY pa.created_at ASC;`,
      [targetType, targetId]
    );
    return rows.map((r) => ({
      id: r.id,
      paymentId: r.payment_id,
      targetType: r.target_type,
      targetId: r.target_id,
      allocatedAmountPaisa: r.allocated_amount_paisa,
      createdAt: r.created_at,
    }));
  }

  async getTotalAllocatedForPayment(paymentId: EntityId, tx: DatabaseExecutor): Promise<Paisa> {
    const row = await tx.getFirstAsync<{ total: number }>(
      'SELECT COALESCE(SUM(allocated_amount_paisa), 0) AS total FROM payment_allocations WHERE payment_id = ?;',
      [paymentId]
    );
    return row?.total ?? 0;
  }

  async markReversed(id: EntityId, tx: DatabaseExecutor): Promise<void> {
    await tx.runAsync("UPDATE payments SET status = 'reversed', updated_at = ? WHERE id = ?;", [
      getNowISO(),
      id,
    ]);
  }
}

export class CashbookRepository implements ICashbookRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async listAccounts(activeOnly = true): Promise<Array<CashAccount & { currentBalancePaisa: Paisa }>> {
    const activeClause = activeOnly ? 'WHERE ca.is_active = 1' : '';
    const rows = await this.db.getAllAsync<CashAccountBalanceRow>(
      `SELECT ca.*, v.current_balance_paisa
       FROM cash_accounts ca
       JOIN v_cash_account_balances v ON v.cash_account_id = ca.id
       ${activeClause}
       ORDER BY ca.is_default DESC, ca.name ASC;`
    );
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      accountType: r.account_type,
      openingBalancePaisa: r.opening_balance_paisa,
      openingBalanceDate: r.opening_balance_date,
      isDefault: r.is_default === 1,
      isActive: r.is_active === 1,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      currentBalancePaisa: r.current_balance_paisa,
    }));
  }

  async getAccountBalance(accountId: EntityId, tx?: DatabaseExecutor): Promise<Paisa> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<{ current_balance_paisa: number }>(
      'SELECT current_balance_paisa FROM v_cash_account_balances WHERE cash_account_id = ?;',
      [accountId]
    );
    return row?.current_balance_paisa ?? 0;
  }

  async recordMovement(
    movement: Omit<CashMovement, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<CashMovement> {
    const id = generateId('cm');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO cash_movements (
        id, movement_date, cash_account_id, movement_type, amount_paisa, signed_paisa,
        source_type, source_id, description, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        movement.movementDate,
        movement.cashAccountId,
        movement.movementType,
        movement.amountPaisa,
        movement.signedPaisa,
        movement.sourceType,
        movement.sourceId,
        movement.description,
        now,
      ]
    );
    return { ...movement, id, createdAt: now };
  }

  async listMovements(filters?: {
    cashAccountId?: EntityId;
    startDate?: ISODate;
    endDate?: ISODate;
  }): Promise<CashMovement[]> {
    const conditions: string[] = ['1 = 1'];
    const params: SQLParam[] = [];
    if (filters?.cashAccountId) {
      conditions.push('cash_account_id = ?');
      params.push(filters.cashAccountId);
    }
    if (filters?.startDate) {
      conditions.push('movement_date >= ?');
      params.push(filters.startDate);
    }
    if (filters?.endDate) {
      conditions.push('movement_date <= ?');
      params.push(filters.endDate);
    }
    const rows = await this.db.getAllAsync<CashMovementRow>(
      `SELECT * FROM cash_movements WHERE ${conditions.join(' AND ')} ORDER BY movement_date DESC, created_at DESC;`,
      params
    );
    return rows.map((r) => ({
      id: r.id,
      movementDate: r.movement_date,
      cashAccountId: r.cash_account_id,
      movementType: r.movement_type,
      amountPaisa: r.amount_paisa,
      signedPaisa: r.signed_paisa,
      sourceType: r.source_type,
      sourceId: r.source_id,
      description: r.description,
      createdAt: r.created_at,
    }));
  }

  async recordReconciliation(
    rec: Omit<CashReconciliation, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<CashReconciliation> {
    const id = generateId('crec');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO cash_reconciliations (
        id, cash_account_id, reconciliation_date, expected_balance_paisa,
        physical_count_paisa, variance_paisa, adjustment_posted, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        rec.cashAccountId,
        rec.reconciliationDate,
        rec.expectedBalancePaisa,
        rec.physicalCountPaisa,
        rec.variancePaisa,
        rec.adjustmentPosted ? 1 : 0,
        rec.notes,
        now,
      ]
    );
    return { ...rec, id, createdAt: now };
  }
}

export class CreditRepository implements ICreditRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async ensureCreditAccount(customerId: EntityId, tx: DatabaseExecutor): Promise<EntityId> {
    const existing = await tx.getFirstAsync<{ id: string }>(
      'SELECT id FROM credit_accounts WHERE customer_id = ?;',
      [customerId]
    );
    if (existing) return existing.id;
    const id = generateId('cred');
    const now = getNowISO();
    await tx.runAsync(
      'INSERT INTO credit_accounts (id, customer_id, created_at, updated_at) VALUES (?, ?, ?, ?);',
      [id, customerId, now, now]
    );
    return id;
  }

  async getCustomerBalance(customerId: EntityId, tx?: DatabaseExecutor): Promise<Paisa> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<{ outstanding_credit_paisa: number }>(
      'SELECT outstanding_credit_paisa FROM v_customer_credit_balances WHERE customer_id = ?;',
      [customerId]
    );
    return row?.outstanding_credit_paisa ?? 0;
  }

  async appendTransaction(
    entry: Omit<CreditTransaction, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<CreditTransaction> {
    const id = generateId('ct');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO credit_transactions (
        id, credit_account_id, customer_id, transaction_date, transaction_type,
        amount_paisa, signed_amount_paisa, source_type, source_id, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        entry.creditAccountId,
        entry.customerId,
        entry.transactionDate,
        entry.transactionType,
        entry.amountPaisa,
        entry.signedAmountPaisa,
        entry.sourceType,
        entry.sourceId,
        entry.notes,
        now,
      ]
    );
    return { ...entry, id, createdAt: now };
  }

  async listCustomerTransactions(
    customerId: EntityId,
    range?: DateRangeFilter
  ): Promise<CreditTransaction[]> {
    const conditions = ['customer_id = ?'];
    const params: SQLParam[] = [customerId];
    if (range?.startDate) {
      conditions.push('transaction_date >= ?');
      params.push(range.startDate);
    }
    if (range?.endDate) {
      conditions.push('transaction_date <= ?');
      params.push(range.endDate);
    }
    const rows = await this.db.getAllAsync<CreditTransactionRow>(
      `SELECT * FROM credit_transactions WHERE ${conditions.join(' AND ')} ORDER BY transaction_date DESC, created_at DESC;`,
      params
    );
    return rows.map((r) => ({
      id: r.id,
      creditAccountId: r.credit_account_id,
      customerId: r.customer_id,
      transactionDate: r.transaction_date,
      transactionType: r.transaction_type,
      amountPaisa: r.amount_paisa,
      signedAmountPaisa: r.signed_amount_paisa,
      sourceType: r.source_type,
      sourceId: r.source_id,
      notes: r.notes,
      createdAt: r.created_at,
    }));
  }

  async listOutstandingCustomers(): Promise<Array<{ customer: Customer; outstandingPaisa: Paisa }>> {
    const rows = await this.db.getAllAsync<{
      id: string;
      customer_number: string;
      full_name: string;
      phone: string | null;
      whatsapp_number: string | null;
      alternate_phone: string | null;
      address: string | null;
      notes: string | null;
      is_walk_in: number;
      status: 'active' | 'inactive';
      created_at: string;
      updated_at: string;
      deleted_at: string | null;
      outstanding_credit_paisa: number;
    }>(
      `SELECT c.*, v.outstanding_credit_paisa
       FROM v_customer_credit_balances v
       JOIN customers c ON c.id = v.customer_id
       WHERE v.outstanding_credit_paisa > 0 AND c.deleted_at IS NULL
       ORDER BY v.outstanding_credit_paisa DESC;`
    );
    return rows.map((r) => ({
      customer: {
        id: r.id,
        customerNumber: r.customer_number,
        fullName: r.full_name,
        phone: r.phone,
        whatsappNumber: r.whatsapp_number,
        alternatePhone: r.alternate_phone,
        address: r.address,
        notes: r.notes,
        isWalkIn: r.is_walk_in === 1,
        status: r.status,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        deletedAt: r.deleted_at,
      },
      outstandingPaisa: r.outstanding_credit_paisa,
    }));
  }
}
