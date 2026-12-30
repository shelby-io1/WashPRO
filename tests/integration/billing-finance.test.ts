import { AppError } from '../../src/utils/errors';
import { createTestContext } from '../helpers/test-db';

describe('Stage 3 — Billing, Invoices, Payments, Credit, Cashbook & P&L', () => {
  test('invoice numbering, idempotent issuance, and immutable historical snapshots', async () => {
    const ctx = await createTestContext();
    try {
      const cust = await ctx.services.customerService.createCustomer({
        fullName: 'Original Customer Name',
        phone: '03001112222',
      });
      const srv = await ctx.services.serviceRepo.createService({
        categoryId: 'scat_wash',
        name: 'Full Car Wash',
        description: null,
        defaultPricePaisa: 120000,
        isActive: true,
      });

      const { wash } = await ctx.services.washService.createWash({
        washDate: '2026-12-30',
        customerId: cust.id,
        vehicleTypeId: 'vt_sedan',
        registrationSnapshot: 'LEA-100',
        items: [{ serviceId: srv.id, quantity: 1, unitPricePaisa: 120000 }],
        amountReceivedPaisa: 50000,
      });

      const { invoice, items } = await ctx.services.invoiceService.issueInvoiceForWash(wash.id);
      expect(invoice.invoiceNumber).toBe('WPRO-2026-0001');
      expect(invoice.customerNameSnapshot).toBe('Original Customer Name');
      expect(invoice.customerPhoneSnapshot).toBe('03001112222');
      expect(items[0].unitPricePaisa).toBe(120000);

      // Re-issuing returns exact same invoice without incrementing sequence
      const secondCall = await ctx.services.invoiceService.issueInvoiceForWash(wash.id);
      expect(secondCall.invoice.id).toBe(invoice.id);
      expect(secondCall.invoice.invoiceNumber).toBe('WPRO-2026-0001');

      // Mutate customer name/phone AND service default price AFTER invoice issuance
      await ctx.services.customerService.updateCustomer(cust.id, {
        fullName: 'Changed Later Name',
        phone: '03999999999',
      });
      await ctx.services.serviceRepo.updateService(srv.id, {
        name: 'Renamed Premium Wash',
        defaultPricePaisa: 250000,
      });

      // Historical invoice snapshot MUST remain completely unchanged
      const reloaded = await ctx.services.invoiceService.getInvoiceDetail(invoice.id);
      expect(reloaded?.invoice.customerNameSnapshot).toBe('Original Customer Name');
      expect(reloaded?.invoice.customerPhoneSnapshot).toBe('03001112222');
      expect(reloaded?.items[0].descriptionSnapshot).toBe('Full Car Wash');
      expect(reloaded?.items[0].unitPricePaisa).toBe(120000);

      // HTML builder renders snapshot cleanly
      const html = ctx.services.invoiceService.buildInvoiceHtml(
        reloaded!.invoice,
        reloaded!.items,
        reloaded!.currentPaidPaisa,
        reloaded!.currentOutstandingPaisa
      );
      expect(html).toContain('WPRO-2026-0001');
      expect(html).toContain('Original Customer Name');
      expect(html).not.toContain('Changed Later Name');
    } finally {
      ctx.close();
    }
  });

  test('credit collection updates wash, invoice & cashbook without duplicating P&L revenue', async () => {
    const ctx = await createTestContext();
    try {
      const cust = await ctx.services.customerService.createCustomer({
        fullName: 'Credit Customer',
        phone: '03112223333',
      });
      const srv = await ctx.services.serviceRepo.createService({
        categoryId: 'scat_wash',
        name: 'SUV Wash',
        description: null,
        defaultPricePaisa: 200000,
        isActive: true,
      });

      // Unpaid wash Rs. 2,000
      const { wash } = await ctx.services.washService.createWash({
        washDate: '2026-12-30',
        customerId: cust.id,
        vehicleTypeId: 'vt_suv',
        items: [{ serviceId: srv.id, quantity: 1, unitPricePaisa: 200000 }],
        amountReceivedPaisa: 0,
      });
      const { invoice } = await ctx.services.invoiceService.issueInvoiceForWash(wash.id);
      expect(invoice.status).toBe('issued');

      // Over-allocation must be rejected
      await expect(
        ctx.services.paymentService.receiveCustomerPayment({
          customerId: cust.id,
          amountPaisa: 250000,
          paymentDate: '2026-12-30',
          paymentMethodId: 'pm_cash',
        })
      ).rejects.toThrow(AppError);

      // Partial collection Rs. 800
      await ctx.services.paymentService.receiveCustomerPayment({
        customerId: cust.id,
        amountPaisa: 80000,
        paymentDate: '2026-12-30',
        paymentMethodId: 'pm_cash',
      });

      let detail = await ctx.services.invoiceService.getInvoiceDetail(invoice.id);
      expect(detail?.invoice.status).toBe('partially_paid');
      expect(detail?.currentPaidPaisa).toBe(80000);
      expect(detail?.currentOutstandingPaisa).toBe(120000);

      // Final settlement Rs. 1,200 via Bank
      await ctx.services.paymentService.receiveCustomerPayment({
        customerId: cust.id,
        amountPaisa: 120000,
        paymentDate: '2026-12-30',
        paymentMethodId: 'pm_bank',
      });

      detail = await ctx.services.invoiceService.getInvoiceDetail(invoice.id);
      expect(detail?.invoice.status).toBe('paid');
      expect(detail?.currentPaidPaisa).toBe(200000);
      expect(detail?.currentOutstandingPaisa).toBe(0);

      const creditBalance = await ctx.services.creditRepo.getCustomerBalance(cust.id);
      expect(creditBalance).toBe(0);

      // P&L Revenue MUST remain Rs. 2,000 (credit collections did NOT add duplicate revenue)
      const pnl = await ctx.services.financialService.getProfitAndLoss({
        startDate: '2026-12-30',
        endDate: '2026-12-30',
      });
      expect(pnl.totalWashRevenuePaisa).toBe(200000);
      expect(pnl.totalRevenueEarnedPaisa).toBe(200000);
      expect(pnl.totalPaymentsReceivedPaisa).toBe(200000);
    } finally {
      ctx.close();
    }
  });

  test('income, expenses, reversals, account transfers & cash reconciliation maintain exact accounting', async () => {
    const ctx = await createTestContext();
    try {
      // Other income: Rs. 500 cash
      const inc = await ctx.services.financialService.recordIncome({
        incomeDate: '2026-12-30',
        categoryId: 'icat_product_sale',
        description: 'Air freshener sale',
        amountPaisa: 50000,
        paymentMethodId: 'pm_cash',
      });

      // Expense 1: Rs. 300 cash (will remain posted)
      await ctx.services.financialService.recordExpense({
        expenseDate: '2026-12-30',
        categoryId: 'ecat_water',
        description: 'Water tanker',
        amountPaisa: 30000,
        paymentMethodId: 'pm_cash',
      });

      // Expense 2: Rs. 150 cash (will be reversed)
      const exp2 = await ctx.services.financialService.recordExpense({
        expenseDate: '2026-12-30',
        categoryId: 'ecat_other',
        description: 'Mistaken entry',
        amountPaisa: 15000,
        paymentMethodId: 'pm_cash',
      });
      await ctx.services.financialService.reverseExpense(exp2.id, 'Entered by mistake');

      // Transfer Rs. 100 from Cash Drawer to Bank Account (must NOT affect P&L)
      await ctx.services.financialService.transferBetweenAccounts({
        transferDate: '2026-12-30',
        fromAccountId: 'acct_cash_drawer',
        toAccountId: 'acct_bank_main',
        amountPaisa: 10000,
      });

      const cashDrawerBal = await ctx.services.cashbookRepo.getAccountBalance('acct_cash_drawer');
      const bankBal = await ctx.services.cashbookRepo.getAccountBalance('acct_bank_main');
      // Cash drawer: +500 - 300 - 150 + 150 (reversal) - 100 (transfer out) = +100 (10000 paisa)
      expect(cashDrawerBal).toBe(10000);
      expect(bankBal).toBe(10000);

      // P&L: Other income 500 - Operating expense 300 = Net profit 200 (20000 paisa)
      const pnl = await ctx.services.financialService.getProfitAndLoss({
        startDate: '2026-12-30',
        endDate: '2026-12-30',
      });
      expect(pnl.otherIncomePaisa).toBe(50000);
      expect(pnl.operatingExpensesPaisa).toBe(30000);
      expect(pnl.netProfitPaisa).toBe(20000);

      // Physical cash reconciliation: Drawer expected 100, actual counted 95 -> variance -5 (-500 paisa)
      const rec = await ctx.services.financialService.reconcileCashAccount({
        cashAccountId: 'acct_cash_drawer',
        reconciliationDate: '2026-12-30',
        physicalCountPaisa: 9500,
        postAdjustment: true,
      });
      expect(rec.expectedBalancePaisa).toBe(10000);
      expect(rec.variancePaisa).toBe(-500);
      expect(await ctx.services.cashbookRepo.getAccountBalance('acct_cash_drawer')).toBe(9500);

      // Ensure income ID is valid and reversal works too
      await ctx.services.financialService.reverseIncome(inc.id, 'Refunded');
      const pnlAfterIncRev = await ctx.services.financialService.getProfitAndLoss({
        startDate: '2026-12-30',
        endDate: '2026-12-30',
      });
      expect(pnlAfterIncRev.otherIncomePaisa).toBe(0);
    } finally {
      ctx.close();
    }
  });
});
