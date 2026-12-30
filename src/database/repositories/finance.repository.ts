import type { DatabaseExecutor, SQLParam } from '../migrations/types';
import type { IFinanceRecordsRepository } from './interfaces';
import type {
  DateRangeFilter,
  EntityId,
  ExpenseRecord,
  IncomeRecord,
} from '../../types/domain';
import { getNowISO } from '../../utils/date';
import { generateId } from '../../utils/id';

export interface NamedCategory {
  id: EntityId;
  name: string;
  description: string | null;
  isActive: boolean;
}

interface IncomeRow {
  id: string;
  income_date: string;
  category_id: string;
  description: string;
  amount_paisa: number;
  payment_method_id: string;
  cash_account_id: string;
  status: 'posted' | 'reversed';
  reversed_of_id: string | null;
  notes: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

interface ExpenseRow {
  id: string;
  expense_date: string;
  category_id: string;
  supplier_id: string | null;
  description: string;
  amount_paisa: number;
  payment_method_id: string;
  cash_account_id: string;
  status: 'posted' | 'reversed';
  reversed_of_id: string | null;
  notes: string | null;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
}

function mapIncome(r: IncomeRow): IncomeRecord {
  return {
    id: r.id,
    incomeDate: r.income_date,
    categoryId: r.category_id,
    description: r.description,
    amountPaisa: r.amount_paisa,
    paymentMethodId: r.payment_method_id,
    cashAccountId: r.cash_account_id,
    status: r.status,
    reversedOfId: r.reversed_of_id,
    notes: r.notes,
    idempotencyKey: r.idempotency_key,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapExpense(r: ExpenseRow): ExpenseRecord {
  return {
    id: r.id,
    expenseDate: r.expense_date,
    categoryId: r.category_id,
    supplierId: r.supplier_id,
    description: r.description,
    amountPaisa: r.amount_paisa,
    paymentMethodId: r.payment_method_id,
    cashAccountId: r.cash_account_id,
    status: r.status,
    reversedOfId: r.reversed_of_id,
    notes: r.notes,
    idempotencyKey: r.idempotency_key,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class FinanceRecordsRepository implements IFinanceRecordsRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async listIncomeCategories(): Promise<NamedCategory[]> {
    const rows = await this.db.getAllAsync<{
      id: string;
      name: string;
      description: string | null;
      is_active: number;
    }>('SELECT * FROM income_categories WHERE is_active = 1 ORDER BY name ASC;');
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isActive: r.is_active === 1,
    }));
  }

  async listExpenseCategories(): Promise<NamedCategory[]> {
    const rows = await this.db.getAllAsync<{
      id: string;
      name: string;
      description: string | null;
      is_active: number;
    }>('SELECT * FROM expense_categories WHERE is_active = 1 ORDER BY name ASC;');
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isActive: r.is_active === 1,
    }));
  }

  async getIncomeById(id: EntityId, tx?: DatabaseExecutor): Promise<IncomeRecord | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<IncomeRow>('SELECT * FROM income_records WHERE id = ?;', [
      id,
    ]);
    return row ? mapIncome(row) : null;
  }

  async createIncome(
    input: Omit<IncomeRecord, 'id' | 'createdAt' | 'updatedAt'>,
    tx: DatabaseExecutor
  ): Promise<IncomeRecord> {
    const id = generateId('inc');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO income_records (
        id, income_date, category_id, description, amount_paisa,
        payment_method_id, cash_account_id, status, reversed_of_id, notes,
        idempotency_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        input.incomeDate,
        input.categoryId,
        input.description.trim(),
        input.amountPaisa,
        input.paymentMethodId,
        input.cashAccountId,
        input.status,
        input.reversedOfId,
        input.notes,
        input.idempotencyKey,
        now,
        now,
      ]
    );
    return { ...input, id, createdAt: now, updatedAt: now };
  }

  async listIncome(range: DateRangeFilter): Promise<IncomeRecord[]> {
    const rows = await this.db.getAllAsync<IncomeRow>(
      `SELECT * FROM income_records
       WHERE income_date >= ? AND income_date <= ?
       ORDER BY income_date DESC, created_at DESC;`,
      [range.startDate, range.endDate]
    );
    return rows.map(mapIncome);
  }

  async markIncomeReversed(id: EntityId, tx: DatabaseExecutor): Promise<void> {
    await tx.runAsync("UPDATE income_records SET status = 'reversed', updated_at = ? WHERE id = ?;", [
      getNowISO(),
      id,
    ]);
  }

  async getExpenseById(id: EntityId, tx?: DatabaseExecutor): Promise<ExpenseRecord | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<ExpenseRow>(
      'SELECT * FROM expense_records WHERE id = ?;',
      [id]
    );
    return row ? mapExpense(row) : null;
  }

  async createExpense(
    input: Omit<ExpenseRecord, 'id' | 'createdAt' | 'updatedAt'>,
    tx: DatabaseExecutor
  ): Promise<ExpenseRecord> {
    const id = generateId('exp');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO expense_records (
        id, expense_date, category_id, supplier_id, description, amount_paisa,
        payment_method_id, cash_account_id, status, reversed_of_id, notes,
        idempotency_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        input.expenseDate,
        input.categoryId,
        input.supplierId,
        input.description.trim(),
        input.amountPaisa,
        input.paymentMethodId,
        input.cashAccountId,
        input.status,
        input.reversedOfId,
        input.notes,
        input.idempotencyKey,
        now,
        now,
      ]
    );
    return { ...input, id, createdAt: now, updatedAt: now };
  }

  async listExpenses(
    filters?: DateRangeFilter & { categoryId?: EntityId }
  ): Promise<ExpenseRecord[]> {
    const conditions: string[] = ['1 = 1'];
    const params: SQLParam[] = [];
    if (filters?.startDate) {
      conditions.push('expense_date >= ?');
      params.push(filters.startDate);
    }
    if (filters?.endDate) {
      conditions.push('expense_date <= ?');
      params.push(filters.endDate);
    }
    if (filters?.categoryId) {
      conditions.push('category_id = ?');
      params.push(filters.categoryId);
    }
    const rows = await this.db.getAllAsync<ExpenseRow>(
      `SELECT * FROM expense_records WHERE ${conditions.join(' AND ')} ORDER BY expense_date DESC, created_at DESC;`,
      params
    );
    return rows.map(mapExpense);
  }

  async markExpenseReversed(id: EntityId, tx: DatabaseExecutor): Promise<void> {
    await tx.runAsync(
      "UPDATE expense_records SET status = 'reversed', updated_at = ? WHERE id = ?;",
      [getNowISO(), id]
    );
  }
}
