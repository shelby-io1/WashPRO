import { verifyDatabaseIntegrity } from '../../src/database/migrations';
import { AppError } from '../../src/utils/errors';
import { createTestContext } from '../helpers/test-db';

describe('Stage 2 — Core Wash, Customer, Daily Summary & Dashboard Integration', () => {
  test('database migrations, seeds, and integrity checks pass cleanly', async () => {
    const ctx = await createTestContext();
    try {
      const integrity = await verifyDatabaseIntegrity(ctx.executor);
      expect(integrity.ok).toBe(true);
      expect(integrity.integrityErrors).toEqual([]);
      expect(integrity.foreignKeyViolations).toBe(0);

      const walkIn = await ctx.services.customerService.getWalkInCustomer();
      expect(walkIn.customerNumber).toBe('WALK-IN');
      expect(walkIn.isWalkIn).toBe(true);

      const vts = await ctx.services.serviceRepo.listVehicleTypes(true);
      expect(vts.length).toBeGreaterThanOrEqual(9);
    } finally {
      ctx.close();
    }
  });

  test('customer creation, multi-vehicle support, and search by name/phone/registration', async () => {
    const ctx = await createTestContext();
    try {
      const cust = await ctx.services.customerService.createCustomer({
        fullName: 'Tariq Mehmood',
        phone: '0300-5551234',
        address: 'Gulberg, Lahore',
      });
      expect(cust.customerNumber).toBe('CUST-0001');

      const v1 = await ctx.services.customerService.addVehicle({
        customerId: cust.id,
        registrationNumber: 'lea-2024-8899',
        vehicleTypeId: 'vt_sedan',
        make: 'Toyota',
        model: 'Corolla',
      });
      const v2 = await ctx.services.customerService.addVehicle({
        customerId: cust.id,
        registrationNumber: 'LEB-9900',
        vehicleTypeId: 'vt_suv',
        make: 'Toyota',
        model: 'Fortuner',
      });

      expect(v1.registrationNumber).toBe('LEA-2024-8899');
      expect(v2.registrationNumber).toBe('LEB-9900');

      const byName = await ctx.services.customerService.searchCustomers('Tariq');
      const byPhone = await ctx.services.customerService.searchCustomers('5551234');
      const byReg = await ctx.services.customerService.searchCustomers('lea20248899');

      expect(byName.some((c) => c.id === cust.id)).toBe(true);
      expect(byPhone.some((c) => c.id === cust.id)).toBe(true);
      expect(byReg.some((c) => c.id === cust.id)).toBe(true);

      const profile = await ctx.services.customerService.getCustomerProfile(cust.id);
      expect(profile?.vehicles).toHaveLength(2);
    } finally {
      ctx.close();
    }
  });

  test('wash recording: multi-service, discount, partial/unpaid/full payment, and revenue vs cash separation', async () => {
    const ctx = await createTestContext();
    try {
      const srvFull = await ctx.services.serviceRepo.createService({
        categoryId: 'scat_wash',
        name: 'Full Car Wash',
        description: null,
        defaultPricePaisa: 100000, // Rs. 1,000
        isActive: true,
      });
      const srvPolish = await ctx.services.serviceRepo.createService({
        categoryId: 'scat_polish',
        name: 'Body Polish',
        description: null,
        defaultPricePaisa: 50000, // Rs. 500
        isActive: true,
      });

      const cust = await ctx.services.customerService.createCustomer({
        fullName: 'Bilal Raza',
        phone: '03211112222',
      });

      // Wash 1: Subtotal 1,500, Discount 100, Grand Total 1,400, Paid 600 (Partial)
      const w1 = await ctx.services.washService.createWash({
        washDate: '2026-12-30',
        washTime: '10:30',
        customerId: cust.id,
        vehicleTypeId: 'vt_sedan',
        items: [
          { serviceId: srvFull.id, quantity: 1, unitPricePaisa: 100000 },
          { serviceId: srvPolish.id, quantity: 1, unitPricePaisa: 50000 },
        ],
        discountPaisa: 10000,
        amountReceivedPaisa: 60000,
        paymentMethodId: 'pm_cash',
        idempotencyKey: 'idem_w1',
      });

      expect(w1.wash.subtotalPaisa).toBe(150000);
      expect(w1.wash.grandTotalPaisa).toBe(140000);
      expect(w1.wash.paymentStatus).toBe('partially_paid');

      // Idempotency replay returns same wash without duplicating
      const w1Replay = await ctx.services.washService.createWash({
        washDate: '2026-12-30',
        washTime: '10:30',
        customerId: cust.id,
        vehicleTypeId: 'vt_sedan',
        items: [{ serviceId: srvFull.id, quantity: 1, unitPricePaisa: 100000 }],
        idempotencyKey: 'idem_w1',
      });
      expect(w1Replay.wash.id).toBe(w1.wash.id);

      // Wash 2: Unpaid wash Rs. 1,000
      const w2 = await ctx.services.washService.createWash({
        washDate: '2026-12-30',
        washTime: '11:00',
        customerId: cust.id,
        vehicleTypeId: 'vt_sedan',
        items: [{ serviceId: srvFull.id, quantity: 1, unitPricePaisa: 100000 }],
        amountReceivedPaisa: 0,
      });
      expect(w2.wash.paymentStatus).toBe('unpaid');

      // Overpayment must fail
      await expect(
        ctx.services.washService.createWash({
          washDate: '2026-12-30',
          customerId: cust.id,
          vehicleTypeId: 'vt_sedan',
          items: [{ serviceId: srvFull.id, quantity: 1, unitPricePaisa: 100000 }],
          amountReceivedPaisa: 150000,
        })
      ).rejects.toThrow(AppError);

      // Verify Dashboard metrics: Revenue = 2,400, Cash Received = 600, Outstanding Credit = 1,800
      const metrics = await ctx.services.dashboardService.getMetrics({
        startDate: '2026-12-30',
        endDate: '2026-12-30',
      });
      expect(metrics.totalWashes).toBe(2);
      expect(metrics.totalRevenueEarnedPaisa).toBe(240000);
      expect(metrics.paymentsReceivedPaisa).toBe(60000);
      expect(metrics.outstandingCreditPaisa).toBe(180000);

      // Cancel Wash 1: reverses 1,400 charge and 600 cash receipt
      await ctx.services.washService.cancelWash(w1.wash.id, 'Customer left before wash');
      const metricsAfterCancel = await ctx.services.dashboardService.getMetrics({
        startDate: '2026-12-30',
        endDate: '2026-12-30',
      });
      expect(metricsAfterCancel.totalWashes).toBe(1);
      expect(metricsAfterCancel.totalRevenueEarnedPaisa).toBe(100000);
      expect(metricsAfterCancel.netCashMovementPaisa).toBe(0);
      expect(metricsAfterCancel.outstandingCreditPaisa).toBe(100000);
    } finally {
      ctx.close();
    }
  });

  test('daily summary overlap protection prevents accidental double-counting', async () => {
    const ctx = await createTestContext();
    try {
      const srv = await ctx.services.serviceRepo.createService({
        categoryId: 'scat_wash',
        name: 'Bike Wash',
        description: null,
        defaultPricePaisa: 30000,
        isActive: true,
      });

      await ctx.services.washService.createWash({
        washDate: '2026-12-30',
        customerId: 'cust_walkin',
        vehicleTypeId: 'vt_motorcycle',
        items: [{ serviceId: srv.id, quantity: 1, unitPricePaisa: 30000 }],
        amountReceivedPaisa: 30000,
      });

      // Attempting daily summary on same date WITHOUT overlap acknowledgment must fail
      await expect(
        ctx.services.washService.createDailySummary({
          summaryDate: '2026-12-30',
          totalVehicles: 5,
          totalRevenuePaisa: 150000,
          cashReceivedPaisa: 150000,
          bankReceivedPaisa: 0,
          otherReceivedPaisa: 0,
          outstandingPaisa: 0,
          overlapAcknowledged: false,
        })
      ).rejects.toThrow(AppError);

      // With explicit acknowledgment, succeeds as supplemental_no_overlap
      const summary = await ctx.services.washService.createDailySummary({
        summaryDate: '2026-12-30',
        totalVehicles: 5,
        totalRevenuePaisa: 150000,
        cashReceivedPaisa: 150000,
        bankReceivedPaisa: 0,
        otherReceivedPaisa: 0,
        outstandingPaisa: 0,
        overlapAcknowledged: true,
      });
      expect(summary.sourceMode).toBe('supplemental_no_overlap');

      const metrics = await ctx.services.dashboardService.getMetrics({
        startDate: '2026-12-30',
        endDate: '2026-12-30',
      });
      expect(metrics.individualWashCount).toBe(1);
      expect(metrics.dailySummaryVehicleCount).toBe(5);
      expect(metrics.totalWashes).toBe(6);
      expect(metrics.individualRevenuePaisa).toBe(30000);
      expect(metrics.dailySummaryRevenuePaisa).toBe(150000);
      expect(metrics.totalRevenueEarnedPaisa).toBe(180000);
    } finally {
      ctx.close();
    }
  });
});
