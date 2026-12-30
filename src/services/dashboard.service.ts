import type { DatabaseExecutor } from '../database/migrations/types';
import type { DateRangeFilter, Paisa } from '../types/domain';

export interface DashboardMetrics {
  startDate: string;
  endDate: string;
  individualWashCount: number;
  dailySummaryVehicleCount: number;
  totalWashes: number;
  individualRevenuePaisa: Paisa;
  dailySummaryRevenuePaisa: Paisa;
  otherIncomePaisa: Paisa;
  totalRevenueEarnedPaisa: Paisa;
  paymentsReceivedPaisa: Paisa;
  operatingExpensesPaisa: Paisa;
  cogsConsumedPaisa: Paisa;
  salaryExpenseEarnedPaisa: Paisa;
  totalExpensesPaisa: Paisa;
  netCashMovementPaisa: Paisa;
  estimatedProfitPaisa: Paisa;
  outstandingCreditPaisa: Paisa;
  totalCustomers: number;
  totalActiveEmployees: number;
  lowStockItemsCount: number;
}

export class DashboardService {
  constructor(private readonly db: DatabaseExecutor) {}

  async getMetrics(range: DateRangeFilter): Promise<DashboardMetrics> {
    const startYM = Number(range.startDate.slice(0, 4)) * 100 + Number(range.startDate.slice(5, 7));
    const endYM = Number(range.endDate.slice(0, 4)) * 100 + Number(range.endDate.slice(5, 7));

    const [
      washRow,
      summaryRow,
      incomeRow,
      expenseRow,
      cogsRow,
      salaryRow,
      cashInRow,
      cashNetRow,
      creditRow,
      countsRow,
      lowStockRow,
    ] = await Promise.all([
      this.db.getFirstAsync<{ cnt: number; rev: number }>(
        `SELECT COUNT(*) AS cnt, COALESCE(SUM(grand_total_paisa), 0) AS rev
         FROM wash_records
         WHERE status = 'completed' AND wash_date >= ? AND wash_date <= ?;`,
        [range.startDate, range.endDate]
      ),
      this.db.getFirstAsync<{ cnt: number; rev: number }>(
        `SELECT COALESCE(SUM(total_vehicles), 0) AS cnt, COALESCE(SUM(total_revenue_paisa), 0) AS rev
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
        `SELECT COALESCE(SUM(signed_paisa), 0) AS total
         FROM cash_movements
         WHERE movement_type NOT IN ('transfer_in', 'transfer_out')
           AND movement_date >= ? AND movement_date <= ?;`,
        [range.startDate, range.endDate]
      ),
      this.db.getFirstAsync<{ total: number }>(
        `SELECT COALESCE(SUM(outstanding_credit_paisa), 0) AS total
         FROM v_customer_credit_balances
         WHERE outstanding_credit_paisa > 0;`
      ),
      this.db.getFirstAsync<{ customers: number; employees: number }>(
        `SELECT
          (SELECT COUNT(*) FROM customers WHERE deleted_at IS NULL AND is_walk_in = 0 AND status = 'active') AS customers,
          (SELECT COUNT(*) FROM employees WHERE deleted_at IS NULL AND status = 'active') AS employees;`
      ),
      this.db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt
         FROM inventory_items
         WHERE deleted_at IS NULL AND status = 'active' AND current_stock_milli <= min_stock_milli;`
      ),
    ]);

    const individualWashCount = washRow?.cnt ?? 0;
    const dailySummaryVehicleCount = summaryRow?.cnt ?? 0;
    const individualRevenuePaisa = washRow?.rev ?? 0;
    const dailySummaryRevenuePaisa = summaryRow?.rev ?? 0;
    const otherIncomePaisa = incomeRow?.total ?? 0;
    const totalRevenueEarnedPaisa =
      individualRevenuePaisa + dailySummaryRevenuePaisa + otherIncomePaisa;

    const operatingExpensesPaisa = expenseRow?.total ?? 0;
    const cogsConsumedPaisa = cogsRow?.total ?? 0;
    const salaryExpenseEarnedPaisa = salaryRow?.total ?? 0;
    const totalExpensesPaisa =
      operatingExpensesPaisa + cogsConsumedPaisa + salaryExpenseEarnedPaisa;

    return {
      startDate: range.startDate,
      endDate: range.endDate,
      individualWashCount,
      dailySummaryVehicleCount,
      totalWashes: individualWashCount + dailySummaryVehicleCount,
      individualRevenuePaisa,
      dailySummaryRevenuePaisa,
      otherIncomePaisa,
      totalRevenueEarnedPaisa,
      paymentsReceivedPaisa: cashInRow?.total ?? 0,
      operatingExpensesPaisa,
      cogsConsumedPaisa,
      salaryExpenseEarnedPaisa,
      totalExpensesPaisa,
      netCashMovementPaisa: cashNetRow?.total ?? 0,
      estimatedProfitPaisa: totalRevenueEarnedPaisa - totalExpensesPaisa,
      outstandingCreditPaisa: creditRow?.total ?? 0,
      totalCustomers: countsRow?.customers ?? 0,
      totalActiveEmployees: countsRow?.employees ?? 0,
      lowStockItemsCount: lowStockRow?.cnt ?? 0,
    };
  }
}
