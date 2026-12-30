/**
 * Database Executor & Migration Contracts
 *
 * Abstracts expo-sqlite so repositories and migrations can run identically
 * against expo-sqlite on Android AND in-memory SQLite in Jest unit/integration tests.
 */

export type SQLParam = string | number | null | Uint8Array;

export interface SQLRunResult {
  changes: number;
  lastInsertRowId?: number;
}

export interface DatabaseExecutor {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, params?: SQLParam[]): Promise<SQLRunResult>;
  getFirstAsync<T>(sql: string, params?: SQLParam[]): Promise<T | null>;
  getAllAsync<T>(sql: string, params?: SQLParam[]): Promise<T[]>;
}

export interface UnitOfWork {
  /**
   * Executes callback inside an atomic BEGIN IMMEDIATE ... COMMIT transaction.
   * Automatically issues ROLLBACK on any thrown error.
   */
  runInTransaction<T>(fn: (tx: DatabaseExecutor) => Promise<T>): Promise<T>;
}

export interface MigrationDefinition {
  version: number;
  name: string;
  checksum: string;
  upSql: string;
}

export interface AppliedMigration {
  version: number;
  name: string;
  checksum: string;
  applied_at: string;
}
