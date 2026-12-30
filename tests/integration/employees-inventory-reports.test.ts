import { AppError } from '../../src/utils/errors';
import { createTestContext } from '../helpers/test-db';

describe('Stage 4 — Employees, Salaries, Inventory & Reporting Integration', () => {
  test('attendance uniqueness, salary advances reconciliation, and zero double-counting in P&L', async () => {
    const ctx = await createTestContext();
    try {
      const emp = await ctx.services.salaryService.createEmployee({
        fullName: 'Kamran Shah',
        phone: '03001234567',
        jobTitle: 'Senior Washer',
        salaryType: 'monthly',
        salaryAmountPaisa: 3000000, // Rs. 30,000
      });

      // Mark attendance & update same day (unique per employee/date, no duplicate row)
      await ctx.services.salaryService.markAttendance(emp.id, '2026-12-01', 'absent');
      await ctx.services.salaryService.markAttendance(emp.id, '2026-12-01', 'present');
      const att = await ctx.services.salaryService.listAttendanceByDate('2026-12-01');
      expect(att).toHaveLength(1);
      expect(att[0].status).toBe('present');

      // Record Rs. 5,000 salary advance (reduces Cash immediately, NOT a P&L expense!)
      await ctx.services.salaryService.recordSalaryAdvance({
        employeeId: emp.id,
        amountPaisa: 500000,
        paymentDate: '2026-12-10',
        paymentMethodId: 'pm_cash',
      });

      const pnlBeforeSalary = await ctx.services.financialService.getProfitAndLoss({
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      });
      expect(pnlBeforeSalary.salaryExpenseEarnedPaisa).toBe(0);
      expect(pnlBeforeSalary.totalCashPaidOutPaisa).toBe(500000);

      // Generate Dec 2026 salary: earned Rs. 30,000, auto-deducts Rs. 5,000 advance -> net Rs. 25,000
      const sal = await ctx.services.salaryService.generateMonthlySalary(emp.id, 2026, 12, 0);
      expect(sal.earnedAmountPaisa).toBe(3000000);
      expect(sal.advanceDeductedPaisa).toBe(500000);
      expect(sal.netPayablePaisa).toBe(2500000);

      // Partial salary payout Rs. 10,000, then remaining Rs. 15,000
      await ctx.services.salaryService.paySalary({
        salaryRecordId: sal.id,
        amountPaisa: 1000000,
        paymentDate: '2026-12-30',
        paymentMethodId: 'pm_cash',
      });

      // Overpaying remaining Rs. 15,000 must fail
      await expect(
        ctx.services.salaryService.paySalary({
          salaryRecordId: sal.id,
          amountPaisa: 2000000,
          paymentDate: '2026-12-31',
          paymentMethodId: 'pm_cash',
        })
      ).rejects.toThrow(AppError);

      await ctx.services.salaryService.paySalary({
        salaryRecordId: sal.id,
        amountPaisa: 1500000,
        paymentDate: '2026-12-31',
        paymentMethodId: 'pm_cash',
      });

      // P&L salary expense MUST be exactly Rs. 30,000 (NOT 35,000 or 60,000!)
      const pnlFinal = await ctx.services.financialService.getProfitAndLoss({
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      });
      expect(pnlFinal.salaryExpenseEarnedPaisa).toBe(3000000);
      // Total cash paid out = 5,000 advance + 10,000 + 15,000 = Rs. 30,000
      expect(pnlFinal.totalCashPaidOutPaisa).toBe(3000000);
    } finally {
      ctx.close();
    }
  });

  test('inventory weighted-average costing, consumption COGS, negative stock guard, and unified reporting', async () => {
    const ctx = await createTestContext();
    try {
      const sup = await ctx.services.inventoryService.createSupplier({
        name: 'Lahore Chemical Mart',
        contactNumber: '03219998888',
      });
      const shampoo = await ctx.services.inventoryService.createItem({
        categoryId: 'invcat_shampoo',
        name: 'Snow Foam Shampoo',
        unitOfMeasure: 'L',
        minStockMilli: 5000, // 5 L
      });

      // Purchase 1: 10 L @ Rs. 400/L = Rs. 4,000 (paid cash)
      await ctx.services.inventoryService.recordPurchase({
        supplierId: sup.id,
        purchaseDate: '2026-12-05',
        items: [{ inventoryItemId: shampoo.id, quantityMilli: 10000, unitPricePaisa: 40000 }],
        amountPaidPaisa: 400000,
        paymentMethodId: 'pm_cash',
      });

      // Purchase 2: 10 L @ Rs. 600/L = Rs. 6,000 (paid cash) -> WAC should be Rs. 500/L (50000 paisa)
      await ctx.services.inventoryService.recordPurchase({
        supplierId: sup.id,
        purchaseDate: '2026-12-10',
        items: [{ inventoryItemId: shampoo.id, quantityMilli: 10000, unitPricePaisa: 60000 }],
        amountPaidPaisa: 600000,
        paymentMethodId: 'pm_cash',
      });

      let updated = await ctx.services.inventoryRepo.getItemById(shampoo.id);
      expect(updated?.currentStockMilli).toBe(20000); // 20 L
      expect(updated?.weightedAvgCostPaisa).toBe(50000); // Rs. 500/L

      // Purchases alone MUST NOT appear as operating expense or COGS in P&L
      const pnlBeforeConsume = await ctx.services.financialService.getProfitAndLoss({
        startDate: '2026-12-01',
        endDate: '2026-12-31',
      });
      expect(pnlBeforeConsume.operatingExpensesPaisa).toBe(0);
      expect(pnlBeforeConsume.costOfGoodsConsumedPaisa).toBe(0);

      // Consume 16 L -> stock drops to 4 L (<= 5 L min -> low stock!), COGS = 16 * 500 = Rs. 8,000
      const consumption = await ctx.services.inventoryService.recordConsumption({
        inventoryItemId: shampoo.id,
        quantityMilli: 16000,
        movementDate: '2026-12-20',
        reason: 'Wash bay usage',
      });
      expect(consumption.totalCostPaisa).toBe(800000);
      expect(consumption.balanceAfterMilli).toBe(4000);

      // Negative stock MUST be blocked (trying to consume 5 L when 4 L left)
      await expect(
        ctx.services.inventoryService.recordConsumption({
          inventoryItemId: shampoo.id,
          quantityMilli: 5000,
          movementDate: '2026-12-21',
        })
      ).rejects.toThrow(AppError);

      // Low-stock query finds the item
      const lowStock = await ctx.services.inventoryService.listItems({ lowStockOnly: true });
      expect(lowStock.some((i) => i.id === shampoo.id)).toBe(true);

      // Unified report & Dashboard must agree 100% on COGS & low-stock counts
      const [report, dash, settings] = await Promise.all([
        ctx.services.reportingService.generateReport({
          startDate: '2026-12-01',
          endDate: '2026-12-31',
        }),
        ctx.services.dashboardService.getMetrics({
          startDate: '2026-12-01',
          endDate: '2026-12-31',
        }),
        ctx.services.settingsRepo.getBusinessSettings(),
      ]);

      expect(report.inventoryPurchasesPaisa).toBe(1000000); // Rs. 10,000
      expect(report.inventoryConsumedPaisa).toBe(800000); // Rs. 8,000
      expect(dash.cogsConsumedPaisa).toBe(800000);
      expect(dash.lowStockItemsCount).toBe(1);

      const reportHtml = ctx.services.reportingService.buildReportHtml(report, settings);
      expect(reportHtml).toContain('Business Report');
      expect(reportHtml).toContain('Rs. 8,000');
    } finally {
      ctx.close();
    }
  });
});
