import { runMigrations } from './migrations';
import type { DatabaseExecutor, SQLParam, SQLRunResult, UnitOfWork } from './migrations/types';
import { DEFAULT_SEEDS_001_SQL, MIGRATIONS } from './schema/migrations';

const STORAGE_KEY = 'washpro_web_sqlite_v1';

// Minimal typings for sql.js (asm.js build — zero external WASM fetch required)
interface SqlJsStatement {
  bind(params?: unknown[]): boolean;
  step(): boolean;
  getAsObject(): Record<string, unknown>;
  free(): void;
}

interface SqlJsDatabase {
  run(sql: string, params?: unknown[]): void;
  exec(sql: string): unknown[];
  prepare(sql: string): SqlJsStatement;
  getRowsModified(): number;
  export(): Uint8Array;
  close(): void;
}

interface SqlJsStatic {
  Database: new (data?: Uint8Array) => SqlJsDatabase;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function persistDbToLocalStorage(db: SqlJsDatabase): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const exported = db.export();
      window.localStorage.setItem(STORAGE_KEY, uint8ToBase64(exported));
    }
  } catch {
    // Ignore quota errors in private browsing mode
  }
}

class WebSqlJsExecutor implements DatabaseExecutor {
  constructor(private readonly db: SqlJsDatabase) {}

  async execAsync(sql: string): Promise<void> {
    // WAL pragma is ignored in memory sql.js; skip cleanly
    if (sql.trim().toUpperCase().startsWith('PRAGMA JOURNAL_MODE')) {
      return;
    }
    this.db.run(sql);
  }

  async runAsync(sql: string, params: SQLParam[] = []): Promise<SQLRunResult> {
    this.db.run(sql, params as unknown[]);
    const changes = this.db.getRowsModified();
    if (changes > 0) {
      persistDbToLocalStorage(this.db);
    }
    return { changes };
  }

  async getFirstAsync<T>(sql: string, params: SQLParam[] = []): Promise<T | null> {
    const stmt = this.db.prepare(sql);
    try {
      if (params.length > 0) stmt.bind(params as unknown[]);
      if (stmt.step()) {
        return stmt.getAsObject() as T;
      }
      return null;
    } finally {
      stmt.free();
    }
  }

  async getAllAsync<T>(sql: string, params: SQLParam[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    const results: T[] = [];
    try {
      if (params.length > 0) stmt.bind(params as unknown[]);
      while (stmt.step()) {
        results.push(stmt.getAsObject() as T);
      }
      return results;
    } finally {
      stmt.free();
    }
  }
}

class WebSQLiteUnitOfWork implements UnitOfWork {
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly executor: DatabaseExecutor,
    private readonly rawDb: SqlJsDatabase
  ) {}

  runInTransaction<T>(fn: (tx: DatabaseExecutor) => Promise<T>): Promise<T> {
    const run = async (): Promise<T> => {
      await this.executor.execAsync('BEGIN TRANSACTION;');
      try {
        const result = await fn(this.executor);
        await this.executor.execAsync('COMMIT;');
        persistDbToLocalStorage(this.rawDb);
        return result;
      } catch (err) {
        try {
          await this.executor.execAsync('ROLLBACK;');
        } catch {
          // ignore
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
  rawDb?: SqlJsDatabase;
}

let activeContext: DatabaseContext | null = null;
let initPromise: Promise<DatabaseContext> | null = null;

export async function initializeDatabase(): Promise<DatabaseContext> {
  if (activeContext) return activeContext;
  if (!initPromise) {
    initPromise = (async () => {
      // Use asm.js build of sql.js so Metro bundles it directly with zero external .wasm fetch
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const initSqlJs = require('sql.js/dist/sql-asm.js') as () => Promise<SqlJsStatic>;
      const SQL = await initSqlJs();

      let initialBytes: Uint8Array | undefined;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const saved = window.localStorage.getItem(STORAGE_KEY);
          if (saved) initialBytes = base64ToUint8(saved);
        }
      } catch {
        // ignore
      }

      const rawDb = initialBytes ? new SQL.Database(initialBytes) : new SQL.Database();
      const executor = new WebSqlJsExecutor(rawDb);
      const uow = new WebSQLiteUnitOfWork(executor, rawDb);

      await runMigrations(executor, uow, MIGRATIONS, DEFAULT_SEEDS_001_SQL);
      persistDbToLocalStorage(rawDb);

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

export function setDatabaseContext(ctx: DatabaseContext | null): void {
  activeContext = ctx;
  initPromise = ctx ? Promise.resolve(ctx) : null;
}

export async function closeDatabase(): Promise<void> {
  if (activeContext?.rawDb) {
    activeContext.rawDb.close();
  }
  activeContext = null;
  initPromise = null;
}
