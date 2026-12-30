import { DatabaseSync } from 'node:sqlite';
import { runMigrations } from '../../src/database/migrations';
import type { DatabaseExecutor, SQLParam, SQLRunResult, UnitOfWork } from '../../src/database/migrations/types';
import { DEFAULT_SEEDS_001_SQL, MIGRATIONS } from '../../src/database/schema/migrations';
import { createAppServices, type AppServices } from '../../src/services/factory';

class NodeSQLiteExecutor implements DatabaseExecutor {
  constructor(private readonly db: DatabaseSync) {}

  async execAsync(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async runAsync(sql: string, params: SQLParam[] = []): Promise<SQLRunResult> {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...params);
    return {
      changes: Number(res.changes),
      lastInsertRowId: Number(res.lastInsertRowid),
    };
  }

  async getFirstAsync<T>(sql: string, params: SQLParam[] = []): Promise<T | null> {
    const stmt = this.db.prepare(sql);
    const row = stmt.get(...params);
    return (row as T | undefined) ?? null;
  }

  async getAllAsync<T>(sql: string, params: SQLParam[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    return stmt.all(...params) as T[];
  }
}

class TestUnitOfWork implements UnitOfWork {
  constructor(private readonly executor: DatabaseExecutor) {}

  async runInTransaction<T>(fn: (tx: DatabaseExecutor) => Promise<T>): Promise<T> {
    await this.executor.execAsync('BEGIN IMMEDIATE;');
    try {
      const result = await fn(this.executor);
      await this.executor.execAsync('COMMIT;');
      return result;
    } catch (err) {
      try {
        await this.executor.execAsync('ROLLBACK;');
      } catch {
        // ignore
      }
      throw err;
    }
  }
}

export async function createTestContext(): Promise<{
  db: DatabaseSync;
  executor: DatabaseExecutor;
  uow: UnitOfWork;
  services: AppServices;
  close: () => void;
}> {
  const db = new DatabaseSync(':memory:');
  const executor = new NodeSQLiteExecutor(db);
  const uow = new TestUnitOfWork(executor);
  await runMigrations(executor, uow, MIGRATIONS, DEFAULT_SEEDS_001_SQL);
  const services = createAppServices(executor, uow);
  return {
    db,
    executor,
    uow,
    services,
    close: () => db.close(),
  };
}
