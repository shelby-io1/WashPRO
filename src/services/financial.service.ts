import type { DatabaseExecutor, UnitOfWork } from '../database/migrations/types';
import type { FinanceRecordsRepository } from '../database/repositories/finance.repository';
import type {
  IAuditLogRepository,
  ICashbookRepository,
} from '../database/repositories/interfaces';
import type {
  CashReconciliation,
  DateRangeFilter,
  EntityId,
  ExpenseRecord,
  IncomeRecord,
  ISODate,
  Paisa,
  ProfitAndLossSummary,
} from '../types/domain';
import { getKarachiToday } from '../utils/date';
import { AppError } from '../utils/errors';
import { generateId } from '../utils/id';

export interface RecordIncomeInput {
  incomeDate?: ISODate;
  categoryId: EntityId;
  description: string;
  amountPaisa: Paisa;
  paymentMethodId: EntityId;
  cashAccountId?: EntityId;
  notes?: string | null;
  idempotencyKey?: string | null;
}

export interface RecordExpenseInput {
  expenseDate?: ISODate;
  categoryId: EntityId;
  supplierId?: EntityId | null;
  description: string;
  amountPaisa: Paisa;
  paymentMethodId: EntityId;
  cashAccountId?: EntityId;
  notes?: string | null;
  idempotencyKey?: string | null;
}

export interface AccountTransferInput {
  transferDate?: ISODate;
  fromAccountId: EntityId;
  toAccountId: EntityId;
  amountPaisa: Paisa;
  notes?: string | null;
}

export interface CashReconciliationInput {
  cashAccountId: EntityId;
  reconciliationDate?: ISODate;
  physicalCountPaisa: Paisa;
  postAdjustment?: boolean;
  notes?: string | null;
}

export class FinancialService {
  constructor(
    private readonly db: DatabaseExecutor,
    private readonly uow: UnitOfWork,
    private readonly financeRepo: FinanceRecordsRepository,
    private readonly cashbookRepo: ICashbookRepository,
    private readonly auditRepo: IAuditLogRepository
  ) {}

  async recordIncome(input: RecordIncomeInput): Promise<IncomeRecord> {
    if (!input.description.trim()) {
      throw new AppError('VALIDATION_ERROR', 'Income description is required.');
    }
    if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
      throw new AppError('VALIDATION_ERROR', 'Income amount must be greater than zero.');
    }

    const incomeDate = input.incomeDate ?? getKarachiToday();
    const cashAccountId =
      input.cashAccountId ??
      (input.paymentMethodId === 'pm_cash' ? 'acct_cash_drawer' : 'acct_bank_main');

    return this.uow.runInTransaction(async (tx) => {
      const created = await this.financeRepo.createIncome(
        {
          incomeDate,
          categoryId: input.categoryId,
          description: input.description.trim(),
          amountPaisa: input.amountPaisa,
          paymentMethodId: input.paymentMethodId,
          cashAccountId,
          status: 'posted',
          reversedOfId: null,
          notes: input.notes?.trim() || null,
          idempotencyKey: input.idempotencyKey ?? null,
        },
        tx
      );

      await this.cashbookRepo.recordMovement(
        {
          movementDate: incomeDate,
          cashAccountId,
          movementType: 'inflow',
          amountPaisa: input.amountPaisa,
          signedPaisa: input.amountPaisa,
          sourceType: 'income_record',
          sourceId: created.id,
          description: `Income: ${created.description}`,
        },
        tx
      );

      await this.auditRepo.append(
        {
          entityType: 'income_record',
          entityId: created.id,
          action: 'created',
          summary: `Recorded income "${created.description}" (${input.amountPaisa} paisa)`,
          oldValuesJson: null,
          newValuesJson: JSON.stringify({ amountPaisa: input.amountPaisa, categoryId: input.categoryId }),
        },
        tx
      );

      return created;
    });
  }

  async reverseIncome(id: EntityId, reason: string): Promise<void> {
    if (!reason.trim()) {
      throw new AppError('VALIDATION_ERROR', 'Please provide a reason for reversing this income.');
    }
    await this.uow.runInTransaction(async (tx) => {
      const rec = await this.financeRepo.getIncomeById(id, tx);
      if (!rec) throw new AppError('NOT_FOUND', 'Income record not found.');
      if (rec.status === 'reversed') throw new AppError('CONFLICT', 'Income record is already reversed.');

      await this.financeRepo.markIncomeReversed(id, tx);
      await this.cashbookRepo.recordMovement(
        {
          movementDate: getKarachiToday(),
          cashAccountId: rec.cashAccountId,
          movementType: 'outflow',
          amountPaisa: rec.amountPaisa,
          signedPaisa: -rec.amountPaisa,
          sourceType: 'reversal',
          sourceId: rec.id,
          description: `Reversal of income: ${rec.description} (${reason.trim()})`,
        },
        tx
      );
      await this.auditRepo.append(
        {
          entityType: 'income_record',
          entityId: id,
          action: 'reversed',
          summary: `Reversed income "${rec.description}": ${reason.trim()}`,
          oldValuesJson: JSON.stringify({ status: 'posted' }),
          newValuesJson: JSON.stringify({ status: 'reversed', reason: reason.trim() }),
        },
        tx
      );
    });
  }

  async recordExpense(input: RecordExpenseInput): Promise<ExpenseRecord> {
    if (!input.description.trim()) {
      throw new AppError('VALIDATION_ERROR', 'Expense description is required.');
    }
    if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
      throw new AppError('VALIDATION_ERROR', 'Expense amount must be greater than zero.');
    }

    const expenseDate = input.expenseDate ?? getKarachiToday();
    const cashAccountId =
      input.cashAccountId ??
      (input.paymentMethodId === 'pm_cash' ? 'acct_cash_drawer' : 'acct_bank_main');

    return this.uow.runInTransaction(async (tx) => {
      const created = await this.financeRepo.createExpense(
        {
          expenseDate,
          categoryId: input.categoryId,
          supplierId: input.supplierId ?? null,
          description: input.description.trim(),
          amountPaisa: input.amountPaisa,
          paymentMethodId: input.paymentMethodId,
          cashAccountId,
          status: 'posted',
          reversedOfId: null,
          notes: input.notes?.trim() || null,
          idempotencyKey: input.idempotencyKey ?? null,
        },
        tx
      );

      await this.cashbookRepo.recordMovement(
        {
          movementDate: expenseDate,
          cashAccountId,
          movementType: 'outflow',
          amountPaisa: input.amountPaisa,
          signedPaisa: -input.amountPaisa,
          sourceType: 'expense_record',
          sourceId: created.id,
          description: `Expense: ${created.description}`,
        },
        tx
      );

      await this.auditRepo.append(
        {
          entityType: 'expense_record',
          entityId: created.id,
          action: 'created',
          summary: `Recorded expense "${created.description}" (${input.amountPaisa} paisa)`,
          oldValuesJson: null,
          newValuesJson: JSON.stringify({ amountPaisa: input.amountPaisa, categoryId: input.categoryId }),
        },
        tx
      );

      return created;
    });
  }

  async reverseExpense(id: EntityId, reason: string): Promise<void> {
    if (!reason.trim()) {
      throw new AppError('VALIDATION_ERROR', 'Please provide a reason for reversing this expense.');
    }
    await this.uow.runInTransaction(async (tx) => {
      const rec = await this.financeRepo.getExpenseById(id, tx);
      if (!rec) throw new AppError('NOT_FOUND', 'Expense record not found.');
      if (rec.status === 'reversed') throw new AppError('CONFLICT', 'Expense is already reversed.');

      await this.financeRepo.markExpenseReversed(id, tx);
      await this.cashbookRepo.recordMovement(
        {
          movementDate: getKarachiToday(),
          cashAccountId: rec.cashAccountId,
          movementType: 'inflow',
          amountPaisa: rec.amountPaisa,
          signedPaisa: rec.amountPaisa,
          sourceType: 'reversal',
          sourceId: rec.id,
          description: `Reversal of expense: ${rec.description} (${reason.trim()})`,
        },
        tx
      );
      await this.auditRepo.append(
        {
          entityType: 'expense_record',
          entityId: id,
          action: 'reversed',
          summary: `Reversed expense "${rec.description}": ${reason.trim()}`,
          oldValuesJson: JSON.stringify({ status: 'posted' }),
          newValuesJson: JSON.stringify({ status: 'reversed', reason: reason.trim() }),
        },
        tx
      );
    });
  }

  /**
   * Transfers money between Cash and Bank accounts.
   * Uses paired transfer_out / transfer_in so it NEVER affects P&L Revenue or Expenses.
   */
  async transferBetweenAccounts(input: AccountTransferInput): Promise<void> {
    if (input.fromAccountId === input.toAccountId) {
      throw new AppError('VALIDATION_ERROR', 'Source and destination accounts must be different.');
    }
    if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
      throw new AppError('VALIDATION_ERROR', 'Transfer amount must be greater than zero.');
    }

    const transferDate = input.transferDate ?? getKarachiToday();
    const transferId = generateId('xfr');

    await this.uow.runInTransaction(async (tx) => {
      await this.cashbookRepo.recordMovement(
        {
          movementDate: transferDate,
          cashAccountId: input.fromAccountId,
          movementType: 'transfer_out',
          amountPaisa: input.amountPaisa,
          signedPaisa: -input.amountPaisa,
          sourceType: 'account_transfer',
          sourceId: transferId,
          description: input.notes?.trim() || 'Account transfer out',
        },
        tx
      );

      await this.cashbookRepo.recordMovement(
        {
          movementDate: transferDate,
          cashAccountId: input.toAccountId,
          movementType: 'transfer_in',
          amountPaisa: input.amountPaisa,
          signedPaisa: input.amountPaisa,
          sourceType: 'account_transfer',
          sourceId: transferId,
          description: input.notes?.trim() || 'Account transfer in',
        },
        tx
      );

      await this.auditRepo.append(
        {
          entityType: 'account_transfer',
          entityId: transferId,
          action: 'created',
          summary: `Transferred ${input.amountPaisa} paisa from ${input.fromAccountId} to ${input.toAccountId}`,
          oldValuesJson: null,
          newValuesJson: JSON.stringify(input),
        },
        tx
      );
    });
  }

  /**
   * Records physical cash count vs expected cashbook balance and optionally posts an adjustment.
   */
  async reconcileCashAccount(input: CashReconciliationInput): Promise<CashReconciliation> {
    if (!Number.isInteger(input.physicalCountPaisa) || input.physicalCountPaisa < 0) {
      throw new AppError('VALIDATION_ERROR', 'Physical cash count cannot be negative.');
    }

    const reconciliationDate = input.reconciliationDate ?? getKarachiToday();

    return this.uow.runInTransaction(async (tx) => {
      const expectedBalancePaisa = await this.cashbookRepo.getAccountBalance(input.cashAccountId, tx);
      const variancePaisa = input.physicalCountPaisa - expectedBalancePaisa;
      const shouldAdjust = Boolean(input.postAdjustment && variancePaisa !== 0);

      const rec = await this.cashbookRepo.recordReconciliation(
        {
          cashAccountId: input.cashAccountId,
          reconciliationDate,
          expectedBalancePaisa,
          physicalCountPaisa: input.physicalCountPaisa,
          variancePaisa,
          adjustmentPosted: shouldAdjust,
          notes: input.notes?.trim() || null,
        },
        tx
      );

      if (shouldAdjust) {
        await this.cashbookRepo.recordMovement(
          {
            movementDate: reconciliationDate,
            cashAccountId: input.cashAccountId,
            movementType: 'reconciliation_adjustment',
            amountPaisa: Math.abs(variancePaisa),
            signedPaisa: variancePaisa,
            sourceType: 'cash_reconciliation',
            sourceId: rec.id,
            description: `Cash count adjustment (${variancePaisa > 0 ? 'overage' : 'shortage'})`,
          },
          tx
        );
      }

      return rec;
    });
  }

  /**
   * Computes Profit & Loss strictly separating earned revenue/expenses from cash flows.
   */
  async getProfitAndLoss(range: DateRangeFilter): Promise<ProfitAndLossSummary> {
    const startYear = Number(range.startDate.slice(0, 4));
    const startMonth = Number(range.startDate.slice(5, 7));
    const endYear = Number(range.endDate.slice(0, 4));
    const endMonth = Number(range.endDate.slice(5, 7));
    const startYM = startYear * 100 + startMonth;
    const endYM = endYear * 100 + endMonth;

    const [washRev, summaryRev, otherInc, opExp, cogsRow, salaryRow, cashIn, cashOut] =
      await Promise.all([
        this.db.getFirstAsync<{ total: number }>(
          `SELECT COALESCE(SUM(grand_total_paisa), 0) AS total
           FROM wash_records
           WHERE status = 'completed' AND wash_date >= ? AND wash_date <= ?;`,
          [range.startDate, range.endDate]
        ),
        this.db.getFirstAsync<{ total: number }>(
          `SELECT COALESCE(SUM(total_revenue_paisa), 0) AS total
           FROM daily_summaries
           WHERE status = 'posted' AND summary_date >= ? AND summary_date <= ?;`,
          [range.startDate, range.endDate]
        ),
        this.db.getFirstAsync<{ total: number }>(
          `SELECT COALESCE(SUM(amount_paisa), 0) AS total
           FROM income_records
           WHERE status = 'posted' AND income_date >= ? AND income_date <= ?;`,
          [range.startDate, range.endDate]
        ),
        this.db.getFirstAsync<{ total: number }>(
          `SELECT COALESCE(SUM(amount_paisa), 0) AS total
           FROM expense_records
           WHERE status = 'posted' AND expense_date >= ? AND expense_date <= ?;`,
          [range.startDate, range.endDate]
        ),
        this.db.getFirstAsync<{ total: number }>(
          `SELECT COALESCE(SUM(total_cost_paisa), 0) AS total
           FROM stock_movements
           WHERE movement_type = 'consumption' AND movement_date >= ? AND movement_date <= ?;`,
          [range.startDate, range.endDate]
        ),
        this.db.getFirstAsync<{ total: number }>(
          `SELECT COALESCE(SUM(earned_amount_paisa), 0) AS total
           FROM salary_records
           WHERE status IN ('finalized', 'partially_paid', 'paid')
             AND (period_year * 100 + period_month) >= ?
             AND (period_year * 100 + period_month) <= ?;`,
          [startYM, endYM]
        ),
        this.db.getFirstAsync<{ total: number }>(
          `SELECT COALESCE(SUM(amount_paisa), 0) AS total
           FROM cash_movements
           WHERE movement_type = 'inflow' AND movement_date >= ? AND movement_date <= ?;`,
          [range.startDate, range.endDate]
        ),
        this.db.getFirstAsync<{ total: number }>(
          `SELECT COALESCE(SUM(amount_paisa), 0) AS total
           FROM cash_movements
           WHERE movement_type = 'outflow' AND movement_date >= ? AND movement_date <= ?;`,
          [range.startDate, range.endDate]
        ),
      ]);

    const individualWashRevenuePaisa = washRev?.total ?? 0;
    const dailySummaryRevenuePaisa = summaryRev?.total ?? 0;
    const totalWashRevenuePaisa = individualWashRevenuePaisa + dailySummaryRevenuePaisa;
    const otherIncomePaisa = otherInc?.total ?? 0;
    const totalRevenueEarnedPaisa = totalWashRevenuePaisa + otherIncomePaisa;

    const costOfGoodsConsumedPaisa = cogsRow?.total ?? 0;
    const operatingExpensesPaisa = opExp?.total ?? 0;
    const salaryExpenseEarnedPaisa = salaryRow?.total ?? 0;
    const totalExpensesIncurredPaisa =
      costOfGoodsConsumedPaisa + operatingExpensesPaisa + salaryExpenseEarnedPaisa;

    const totalPaymentsReceivedPaisa = cashIn?.total ?? 0;
    const totalCashPaidOutPaisa = cashOut?.total ?? 0;

    return {
      startDate: range.startDate,
      endDate: range.endDate,
      individualWashRevenuePaisa,
      dailySummaryRevenuePaisa,
      totalWashRevenuePaisa,
      otherIncomePaisa,
      totalRevenueEarnedPaisa,
      costOfGoodsConsumedPaisa,
      operatingExpensesPaisa,
      salaryExpenseEarnedPaisa,
      totalExpensesIncurredPaisa,
      netProfitPaisa: totalRevenueEarnedPaisa - totalExpensesIncurredPaisa,
      totalPaymentsReceivedPaisa,
      totalCashPaidOutPaisa,
      netCashMovementPaisa: totalPaymentsReceivedPaisa - totalCashPaidOutPaisa,
    };
  }
}
