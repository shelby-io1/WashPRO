import * as SQLite from 'expo-sqlite';
import { applyConnectionPragmas, runMigrations } from './migrations';
import type { DatabaseExecutor, SQLParam, SQLRunResult, UnitOfWork } from './migrations/types';
import { DEFAULT_SEEDS_001_SQL, MIGRATIONS } from './schema/migrations';

const DB_NAME = 'washpro.db';

/**
 * Wraps an expo-sqlite SQLiteDatabase into our platform-agnostic DatabaseExecutor.
 */
export class ExpoSQLiteExecutor implements DatabaseExecutor {
  constructor(private readonly db: SQLite.SQLiteDatabase) {}

  async execAsync(sql: string): Promise<void> {
    await this.db.execAsync(sql);
  }

  async runAsync(sql: string, params: SQLParam[] = []): Promise<SQLRunResult> {
    const res = await this.db.runAsync(sql, params);
    return {
      changes: res.changes,
      lastInsertRowId: res.lastInsertRowId,
    };
  }

  async getFirstAsync<T>(sql: string, params: SQLParam[] = []): Promise<T | null> {
    const row = await this.db.getFirstAsync<T>(sql, params);
    return row ?? null;
  }

  async getAllAsync<T>(sql: string, params: SQLParam[] = []): Promise<T[]> {
    return this.db.getAllAsync<T>(sql, params);
  }
}

/**
 * Serialized atomic UnitOfWork for expo-sqlite.
 * Ensures nested or concurrent transactions never interleave BEGIN/COMMIT statements.
 */
export class SQLiteUnitOfWork implements UnitOfWork {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly executor: DatabaseExecutor) {}

  runInTransaction<T>(fn: (tx: DatabaseExecutor) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      await this.executor.execAsync('BEGIN IMMEDIATE;');
      try {
        const result = await fn(this.executor);
        await this.executor.execAsync('COMMIT;');
        return result;
      } catch (err) {
        try {
          await this.executor.execAsync('ROLLBACK;');
        } catch {
          // Ignore rollback error if transaction was already closed
        }
        throw err;
      }
    };

    const next = this.queue.then(run, run);
    this.queue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }
}

export interface DatabaseContext {
  executor: DatabaseExecutor;
  uow: UnitOfWork;
  rawDb?: SQLite.SQLiteDatabase;
}

let activeContext: DatabaseContext | null = null;
let initPromise: Promise<DatabaseContext> | null = null;

/**
 * Initializes the SQLite database, applies PRAGMAs, runs migrations & reference seeds.
 * Safe to call multiple times; returns the initialized singleton context.
 */
export async function initializeDatabase(): Promise<DatabaseContext> {
  if (activeContext) {
    return activeContext;
  }
  if (!initPromise) {
    initPromise = (async () => {
      const rawDb = await SQLite.openDatabaseAsync(DB_NAME);
      const executor = new ExpoSQLiteExecutor(rawDb);
      const uow = new SQLiteUnitOfWork(executor);
      await applyConnectionPragmas(executor);
      await runMigrations(executor, uow, MIGRATIONS, DEFAULT_SEEDS_001_SQL);
      activeContext = { executor, uow, rawDb };
      return activeContext;
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

export function getDatabaseContext(): DatabaseContext {
  if (!activeContext) {
    throw new Error('Database not initialized. Call initializeDatabase() before querying.');
  }
  return activeContext;
}

/**
 * Allows tests or backup/restore to swap the active database context cleanly.
 */
export function setDatabaseContext(ctx: DatabaseContext | null): void {
  activeContext = ctx;
  initPromise = ctx ? Promise.resolve(ctx) : null;
}

export async function closeDatabase(): Promise<void> {
  if (activeContext?.rawDb) {
    await activeContext.rawDb.closeAsync();
  }
  activeContext = null;
  initPromise = null;
}
