import type { DatabaseExecutor } from '../database/migrations/types';
import type { FinancialService } from './financial.service';
import type {
  BusinessSettings,
  DateRangeFilter,
  Paisa,
  ProfitAndLossSummary,
} from '../types/domain';
import { formatDisplayDate, getNowISO } from '../utils/date';
import { formatPKR } from '../utils/money';

export interface BusinessReportData {
  generatedAt: string;
  range: DateRangeFilter;
  pnl: ProfitAndLossSummary;
  totalWashes: number;
  individualWashes: number;
  dailySummaryVehicles: number;
  outstandingCreditPaisa: Paisa;
  servicePerformance: Array<{ serviceName: string; count: number; revenuePaisa: Paisa }>;
  vehicleDistribution: Array<{ vehicleType: string; count: number; revenuePaisa: Paisa }>;
  inventoryPurchasesPaisa: Paisa;
  inventoryConsumedPaisa: Paisa;
  attendanceSummary: { present: number; halfDay: number; leave: number; absent: number };
}

export class ReportingService {
  constructor(
    private readonly db: DatabaseExecutor,
    private readonly financialService: FinancialService
  ) {}

  async generateReport(range: DateRangeFilter): Promise<BusinessReportData> {
    const [
      pnl,
      washCountRow,
      summaryCountRow,
      creditRow,
      serviceRows,
      vehicleRows,
      invPurchaseRow,
      attendanceRows,
    ] = await Promise.all([
      this.financialService.getProfitAndLoss(range),
      this.db.getFirstAsync<{ cnt: number }>(
        `SELECT COUNT(*) AS cnt FROM wash_records
         WHERE status = 'completed' AND wash_date >= ? AND wash_date <= ?;`,
        [range.startDate, range.endDate]
      ),
      this.db.getFirstAsync<{ cnt: number }>(
        `SELECT COALESCE(SUM(total_vehicles), 0) AS cnt FROM daily_summaries
         WHERE status = 'posted' AND summary_date >= ? AND summary_date <= ?;`,
        [range.startDate, range.endDate]
      ),
      this.db.getFirstAsync<{ total: number }>(
        'SELECT COALESCE(SUM(outstanding_credit_paisa), 0) AS total FROM v_customer_credit_balances WHERE outstanding_credit_paisa > 0;'
      ),
      this.db.getAllAsync<{ service_name: string; cnt: number; rev: number }>(
        `SELECT wi.service_name_snapshot AS service_name, SUM(wi.quantity) AS cnt, SUM(wi.line_total_paisa) AS rev
         FROM wash_record_items wi
         JOIN wash_records w ON w.id = wi.wash_record_id
         WHERE w.status = 'completed' AND w.wash_date >= ? AND w.wash_date <= ?
         GROUP BY wi.service_name_snapshot
         ORDER BY rev DESC;`,
        [range.startDate, range.endDate]
      ),
      this.db.getAllAsync<{ vt_name: string; cnt: number; rev: number }>(
        `SELECT vt.name AS vt_name, COUNT(*) AS cnt, COALESCE(SUM(w.grand_total_paisa), 0) AS rev
         FROM wash_records w
         JOIN vehicle_types vt ON vt.id = w.vehicle_type_id
         WHERE w.status = 'completed' AND w.wash_date >= ? AND w.wash_date <= ?
         GROUP BY vt.name
         ORDER BY cnt DESC;`,
        [range.startDate, range.endDate]
      ),
      this.db.getFirstAsync<{ total: number }>(
        `SELECT COALESCE(SUM(total_amount_paisa), 0) AS total
         FROM purchases
         WHERE status = 'posted' AND purchase_date >= ? AND purchase_date <= ?;`,
        [range.startDate, range.endDate]
      ),
      this.db.getAllAsync<{ status: string; cnt: number }>(
        `SELECT status, COUNT(*) AS cnt FROM attendance_records
         WHERE attendance_date >= ? AND attendance_date <= ?
         GROUP BY status;`,
        [range.startDate, range.endDate]
      ),
    ]);

    const attMap = new Map(attendanceRows.map((r) => [r.status, r.cnt]));
    const individualWashes = washCountRow?.cnt ?? 0;
    const dailySummaryVehicles = summaryCountRow?.cnt ?? 0;

    return {
      generatedAt: getNowISO(),
      range,
      pnl,
      totalWashes: individualWashes + dailySummaryVehicles,
      individualWashes,
      dailySummaryVehicles,
      outstandingCreditPaisa: creditRow?.total ?? 0,
      servicePerformance: serviceRows.map((r) => ({
        serviceName: r.service_name,
        count: r.cnt,
        revenuePaisa: r.rev,
      })),
      vehicleDistribution: vehicleRows.map((r) => ({
        vehicleType: r.vt_name,
        count: r.cnt,
        revenuePaisa: r.rev,
      })),
      inventoryPurchasesPaisa: invPurchaseRow?.total ?? 0,
      inventoryConsumedPaisa: pnl.costOfGoodsConsumedPaisa,
      attendanceSummary: {
        present: attMap.get('present') ?? 0,
        halfDay: attMap.get('half_day') ?? 0,
        leave: attMap.get('leave') ?? 0,
        absent: attMap.get('absent') ?? 0,
      },
    };
  }

  buildReportHtml(report: BusinessReportData, settings: BusinessSettings): string {
    const serviceRows = report.servicePerformance
      .map(
        (s) =>
          `<tr><td>${s.serviceName}</td><td class="num">${s.count}</td><td class="num">${formatPKR(
            s.revenuePaisa
          )}</td></tr>`
      )
      .join('');

    const vehicleRows = report.vehicleDistribution
      .map(
        (v) =>
          `<tr><td>${v.vehicleType}</td><td class="num">${v.count}</td><td class="num">${formatPKR(
            v.revenuePaisa
          )}</td></tr>`
      )
      .join('');

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; color: #172033; padding: 28px; }
    h1 { margin: 0; color: #14243A; font-size: 22px; }
    .meta { font-size: 12px; color: #64748B; margin: 4px 0 20px; }
    h2 { font-size: 15px; color: #14243A; border-bottom: 1px solid #E2E8F0; padding-bottom: 6px; margin-top: 22px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th { background: #14243A; color: #fff; text-align: left; padding: 8px 10px; font-size: 12px; }
    td { padding: 8px 10px; border-bottom: 1px solid #E2E8F0; font-size: 13px; }
    th.num, td.num { text-align: right; }
    .bold { font-weight: 700; }
  </style>
</head>
<body>
  <h1>${settings.businessName} — Business Report</h1>
  <div class="meta">
    Period: ${formatDisplayDate(report.range.startDate)} to ${formatDisplayDate(report.range.endDate)} ·
    Generated: ${report.generatedAt.slice(0, 19).replace('T', ' ')} UTC
  </div>

  <h2>Profit & Loss & Cash Summary</h2>
  <table>
    <tr><td>Total Washes (${report.individualWashes} individual + ${report.dailySummaryVehicles} summary)</td><td class="num bold">${report.totalWashes}</td></tr>
    <tr><td>Wash Revenue Earned</td><td class="num">${formatPKR(report.pnl.totalWashRevenuePaisa)}</td></tr>
    <tr><td>Other Income</td><td class="num">${formatPKR(report.pnl.otherIncomePaisa)}</td></tr>
    <tr><td>Cost of Goods Consumed (Inventory)</td><td class="num">-${formatPKR(report.pnl.costOfGoodsConsumedPaisa)}</td></tr>
    <tr><td>Operating Expenses</td><td class="num">-${formatPKR(report.pnl.operatingExpensesPaisa)}</td></tr>
    <tr><td>Salary Expense Earned</td><td class="num">-${formatPKR(report.pnl.salaryExpenseEarnedPaisa)}</td></tr>
    <tr><td class="bold">Net Profit</td><td class="num bold">${formatPKR(report.pnl.netProfitPaisa)}</td></tr>
    <tr><td>Payments Received (Actual Cash/Bank Inflow)</td><td class="num">${formatPKR(report.pnl.totalPaymentsReceivedPaisa)}</td></tr>
    <tr><td>Total Cash Paid Out</td><td class="num">${formatPKR(report.pnl.totalCashPaidOutPaisa)}</td></tr>
    <tr><td>Outstanding Customer Credit (Current)</td><td class="num">${formatPKR(report.outstandingCreditPaisa)}</td></tr>
  </table>

  <h2>Service Performance</h2>
  <table>
    <thead><tr><th>Service</th><th class="num">Qty</th><th class="num">Revenue</th></tr></thead>
    <tbody>${serviceRows || '<tr><td colspan="3">No individual wash services in period.</td></tr>'}</tbody>
  </table>

  <h2>Vehicle-Type Distribution</h2>
  <table>
    <thead><tr><th>Vehicle Type</th><th class="num">Washes</th><th class="num">Revenue</th></tr></thead>
    <tbody>${vehicleRows || '<tr><td colspan="3">No vehicle data in period.</td></tr>'}</tbody>
  </table>

  <h2>Inventory & Attendance</h2>
  <table>
    <tr><td>Inventory Purchases</td><td class="num">${formatPKR(report.inventoryPurchasesPaisa)}</td></tr>
    <tr><td>Inventory Consumed (COGS)</td><td class="num">${formatPKR(report.inventoryConsumedPaisa)}</td></tr>
    <tr><td>Employee Attendance</td><td class="num">Present: ${report.attendanceSummary.present} · Half: ${report.attendanceSummary.halfDay} · Leave: ${report.attendanceSummary.leave} · Absent: ${report.attendanceSummary.absent}</td></tr>
  </table>
</body>
</html>`;
  }
}
