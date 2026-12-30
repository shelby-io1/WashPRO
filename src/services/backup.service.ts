import { CURRENT_SCHEMA_VERSION, verifyDatabaseIntegrity } from '../database/migrations';
import type { DatabaseExecutor, SQLParam, UnitOfWork } from '../database/migrations/types';
import type { BackupHistoryRecord } from '../types/domain';
import { getNowISO } from '../utils/date';
import { AppError } from '../utils/errors';
import { generateId } from '../utils/id';
import { computeChecksum } from '../utils/pin';

export const BACKUP_FORMAT_VERSION = 1;

/**
 * All tables backed up in FK-safe parent-to-child order.
 */
export const BACKUP_TABLES = [
  'business_settings',
  'app_settings',
  'document_sequences',
  'service_categories',
  'vehicle_types',
  'services',
  'service_vehicle_types',
  'customers',
  'vehicles',
  'cash_accounts',
  'payment_methods',
  'suppliers',
  'wash_records',
  'wash_record_items',
  'daily_summaries',
  'daily_summary_items',
  'payments',
  'payment_allocations',
  'cash_movements',
  'cash_reconciliations',
  'invoices',
  'invoice_items',
  'invoice_events',
  'income_categories',
  'income_records',
  'expense_categories',
  'expense_records',
  'credit_accounts',
  'credit_transactions',
  'employees',
  'attendance_records',
  'salary_records',
  'salary_payments',
  'inventory_categories',
  'inventory_items',
  'purchases',
  'purchase_items',
  'stock_movements',
  'audit_logs',
] as const;

export interface WashProBackupPackage {
  app: 'WashPRO';
  backupVersion: number;
  schemaVersion: number;
  createdAt: string;
  checksum: string;
  tables: Record<string, Array<Record<string, unknown>>>;
}

export class BackupService {
  constructor(
    private readonly db: DatabaseExecutor,
    private readonly uow: UnitOfWork
  ) {}

  async createBackupPackage(): Promise<WashProBackupPackage> {
    const integrity = await verifyDatabaseIntegrity(this.db);
    if (!integrity.ok) {
      throw new AppError(
        'BACKUP_ERROR',
        'Database integrity check failed before backup. Resolve issues before exporting.'
      );
    }

    const tables: Record<string, Array<Record<string, unknown>>> = {};
    for (const table of BACKUP_TABLES) {
      tables[table] = await this.db.getAllAsync<Record<string, unknown>>(`SELECT * FROM ${table};`);
    }

    const createdAt = getNowISO();
    const payloadStr = JSON.stringify(tables);
    const checksum = computeChecksum(payloadStr);

    return {
      app: 'WashPRO',
      backupVersion: BACKUP_FORMAT_VERSION,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      createdAt,
      checksum,
      tables,
    };
  }

  /**
   * Validates structure, version compatibility, required tables, and SHA-256 checksum.
   */
  validateBackupJson(rawJson: string): WashProBackupPackage {
    let parsed: unknown;
    try {
      parsed = JSON.parse(rawJson);
    } catch {
      throw new AppError('BACKUP_ERROR', 'Selected file is not a valid JSON backup.');
    }

    if (!parsed || typeof parsed !== 'object') {
      throw new AppError('BACKUP_ERROR', 'Invalid backup file format.');
    }

    const pkg = parsed as Partial<WashProBackupPackage>;
    if (pkg.app !== 'WashPRO') {
      throw new AppError('BACKUP_ERROR', 'This file is not a WashPRO backup.');
    }
    if (pkg.backupVersion !== BACKUP_FORMAT_VERSION) {
      throw new AppError(
        'BACKUP_ERROR',
        `Unsupported backup version (${String(pkg.backupVersion)}).`
      );
    }
    if (
      typeof pkg.schemaVersion !== 'number' ||
      pkg.schemaVersion > CURRENT_SCHEMA_VERSION
    ) {
      throw new AppError(
        'BACKUP_ERROR',
        'Backup was created by a newer version of WashPRO. Update the app before restoring.'
      );
    }
    if (!pkg.tables || typeof pkg.tables !== 'object') {
      throw new AppError('BACKUP_ERROR', 'Backup file is missing table data.');
    }

    for (const requiredTable of BACKUP_TABLES) {
      if (!Array.isArray(pkg.tables[requiredTable])) {
        throw new AppError('BACKUP_ERROR', `Backup is missing required table: ${requiredTable}.`);
      }
    }

    const expectedChecksum = computeChecksum(JSON.stringify(pkg.tables));
    if (pkg.checksum !== expectedChecksum) {
      throw new AppError(
        'BACKUP_ERROR',
        'Backup file checksum verification failed. File may be corrupted or modified.'
      );
    }

    return pkg as WashProBackupPackage;
  }

  /**
   * Restores a validated backup atomically inside a single SQLite transaction.
   * Verifies PRAGMA foreign_key_check before committing; rolls back completely on any error.
   */
  async restoreFromJson(rawJson: string, fileName: string): Promise<void> {
    const pkg = this.validateBackupJson(rawJson);

    // Disable FK checks outside transaction, re-enable & check before commit
    await this.db.execAsync('PRAGMA foreign_keys = OFF;');
    try {
      await this.uow.runInTransaction(async (tx) => {
        // Clear tables in reverse dependency order
        for (let i = BACKUP_TABLES.length - 1; i >= 0; i--) {
          await tx.execAsync(`DELETE FROM ${BACKUP_TABLES[i]};`);
        }

        // Insert rows in parent-to-child order using parameterized SQL
        for (const table of BACKUP_TABLES) {
          const rows = pkg.tables[table];
          if (!rows || rows.length === 0) continue;

          for (const row of rows) {
            const cols = Object.keys(row);
            if (cols.length === 0) continue;
            const placeholders = cols.map(() => '?').join(', ');
            const values = cols.map((c) => (row[c] === undefined ? null : (row[c] as SQLParam)));
            await tx.runAsync(
              `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders});`,
              values
            );
          }
        }

        const fkViolations = await tx.getAllAsync<Record<string, unknown>>(
          'PRAGMA foreign_key_check;'
        );
        if (fkViolations.length > 0) {
          throw new AppError(
            'BACKUP_ERROR',
            'Restored data failed foreign-key consistency check. Restore was aborted safely.'
          );
        }

        const now = getNowISO();
        await tx.runAsync(
          `INSERT INTO backup_history
           (id, file_name, file_uri, file_size_bytes, backup_version, schema_version, direction, status, checksum, notes, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'import', 'restored', ?, ?, ?);`,
          [
            generateId('bkp'),
            fileName,
            null,
            rawJson.length,
            pkg.backupVersion,
            pkg.schemaVersion,
            pkg.checksum,
            `Restored from backup created at ${pkg.createdAt}`,
            now,
          ]
        );
      });
    } finally {
      await this.db.execAsync('PRAGMA foreign_keys = ON;');
    }
  }

  async recordExportHistory(entry: {
    fileName: string;
    fileUri: string | null;
    fileSizeBytes: number;
    checksum: string;
    status: 'completed' | 'failed';
    notes?: string | null;
  }): Promise<BackupHistoryRecord> {
    const id = generateId('bkp');
    const createdAt = getNowISO();
    await this.db.runAsync(
      `INSERT INTO backup_history
       (id, file_name, file_uri, file_size_bytes, backup_version, schema_version, direction, status, checksum, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'export', ?, ?, ?, ?);`,
      [
        id,
        entry.fileName,
        entry.fileUri,
        entry.fileSizeBytes,
        BACKUP_FORMAT_VERSION,
        CURRENT_SCHEMA_VERSION,
        entry.status,
        entry.checksum,
        entry.notes ?? null,
        createdAt,
      ]
    );
    if (entry.status === 'completed') {
      await this.db.runAsync('UPDATE app_settings SET last_backup_at = ?, updated_at = ? WHERE id = 1;', [
        createdAt,
        createdAt,
      ]);
    }
    return {
      id,
      fileName: entry.fileName,
      fileUri: entry.fileUri,
      fileSizeBytes: entry.fileSizeBytes,
      backupVersion: BACKUP_FORMAT_VERSION,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      direction: 'export',
      status: entry.status,
      checksum: entry.checksum,
      notes: entry.notes ?? null,
      createdAt,
    };
  }

  async listBackupHistory(limit = 20): Promise<BackupHistoryRecord[]> {
    const rows = await this.db.getAllAsync<{
      id: string;
      file_name: string;
      file_uri: string | null;
      file_size_bytes: number | null;
      backup_version: number;
      schema_version: number;
      direction: 'export' | 'import';
      status: 'completed' | 'failed' | 'restored';
      checksum: string | null;
      notes: string | null;
      created_at: string;
    }>('SELECT * FROM backup_history ORDER BY created_at DESC LIMIT ?;', [limit]);

    return rows.map((r) => ({
      id: r.id,
      fileName: r.file_name,
      fileUri: r.file_uri,
      fileSizeBytes: r.file_size_bytes,
      backupVersion: r.backup_version,
      schemaVersion: r.schema_version,
      direction: r.direction,
      status: r.status,
      checksum: r.checksum,
      notes: r.notes,
      createdAt: r.created_at,
    }));
  }
}
