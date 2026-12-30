import { verifyDatabaseIntegrity } from '../../src/database/migrations';
import { AppError } from '../../src/utils/errors';
import { derivePinHash, generatePinSalt, verifyPin } from '../../src/utils/pin';
import { createTestContext } from '../helpers/test-db';

describe('Stage 5 — Backup, Atomic Restore & Local PIN Security', () => {
  test('salted PIN derivation verifies matching PIN and rejects wrong PIN without storing plaintext', () => {
    const salt = generatePinSalt();
    const hash = derivePinHash('4829', salt);

    expect(hash).not.toContain('4829');
    expect(hash.length).toBe(64);
    expect(verifyPin('4829', salt, hash)).toBe(true);
    expect(verifyPin('1234', salt, hash)).toBe(false);
  });

  test('backup export, tamper detection, and atomic full-database restore', async () => {
    const ctx = await createTestContext();
    try {
      // Seed real business activity across modules
      const cust = await ctx.services.customerService.createCustomer({
        fullName: 'Backup Test Customer',
        phone: '03007778888',
      });
      const srv = await ctx.services.serviceRepo.createService({
        categoryId: 'scat_wash',
        name: 'Full Wash',
        description: null,
        defaultPricePaisa: 100000,
        isActive: true,
      });
      const { wash } = await ctx.services.washService.createWash({
        washDate: '2026-12-30',
        customerId: cust.id,
        vehicleTypeId: 'vt_sedan',
        items: [{ serviceId: srv.id, quantity: 1, unitPricePaisa: 100000 }],
        amountReceivedPaisa: 40000,
      });
      await ctx.services.invoiceService.issueInvoiceForWash(wash.id);

      // Export versioned backup package
      const pkg = await ctx.services.backupService.createBackupPackage();
      const rawJson = JSON.stringify(pkg);
      expect(pkg.app).toBe('WashPRO');
      expect(pkg.backupVersion).toBe(1);
      expect(pkg.checksum).toHaveLength(64);

      // Tampering with JSON must fail checksum verification without altering DB
      const tampered = rawJson.replace('Backup Test Customer', 'Tampered Hacker Name');
      await expect(
        ctx.services.backupService.restoreFromJson(tampered, 'tampered.json')
      ).rejects.toThrow(AppError);

      // Add extra data after backup, then restore to prove atomic replacement
      await ctx.services.customerService.createCustomer({
        fullName: 'Post-Backup Customer That Should Disappear',
      });
      const beforeRestoreCustomers = await ctx.services.customerService.searchCustomers('');
      expect(beforeRestoreCustomers.some((c) => c.fullName.includes('Post-Backup'))).toBe(true);

      // Restore original verified backup
      await ctx.services.backupService.restoreFromJson(rawJson, 'WashPRO_Backup.json');

      // Verify restored state matches original snapshot exactly
      const afterRestoreCustomers = await ctx.services.customerService.searchCustomers('');
      expect(afterRestoreCustomers.some((c) => c.fullName === 'Backup Test Customer')).toBe(true);
      expect(afterRestoreCustomers.some((c) => c.fullName.includes('Post-Backup'))).toBe(false);

      const credit = await ctx.services.creditRepo.getCustomerBalance(cust.id);
      expect(credit).toBe(60000);

      const integrity = await verifyDatabaseIntegrity(ctx.executor);
      expect(integrity.ok).toBe(true);
      expect(integrity.foreignKeyViolations).toBe(0);

      const history = await ctx.services.backupService.listBackupHistory();
      expect(history.some((h) => h.direction === 'import' && h.status === 'restored')).toBe(true);
    } finally {
      ctx.close();
    }
  });
});
