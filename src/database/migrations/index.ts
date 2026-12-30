import type { AppliedMigration, DatabaseExecutor, MigrationDefinition, UnitOfWork } from './types';

export const CURRENT_SCHEMA_VERSION = 1;

/**
 * Enforces mandatory SQLite safety PRAGMAs on every connection open.
 */
export async function applyConnectionPragmas(db: DatabaseExecutor): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await db.execAsync('PRAGMA journal_mode = WAL;');
  await db.execAsync('PRAGMA busy_timeout = 5000;');
}

/**
 * Runs all pending schema migrations in version order inside atomic transactions,
 * verifying checksums of already-applied migrations to detect drift or corruption.
 */
export async function runMigrations(
  db: DatabaseExecutor,
  uow: UnitOfWork,
  migrations: readonly MigrationDefinition[],
  seedSql?: string
): Promise<{ appliedVersions: number[]; currentVersion: number }> {
  await applyConnectionPragmas(db);

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    INTEGER PRIMARY KEY,
      name       TEXT    NOT NULL,
      checksum   TEXT    NOT NULL,
      applied_at TEXT    NOT NULL
    );
  `);

  const applied = await db.getAllAsync<AppliedMigration>(
    'SELECT version, name, checksum, applied_at FROM schema_migrations ORDER BY version ASC;'
  );

  const appliedMap = new Map<number, AppliedMigration>();
  for (const row of applied) {
    appliedMap.set(row.version, row);
  }

  const sorted = [...migrations].sort((a, b) => a.version - b.version);
  const newlyApplied: number[] = [];

  for (const migration of sorted) {
    const existing = appliedMap.get(migration.version);
    if (existing) {
      if (existing.checksum !== migration.checksum) {
        throw new Error(
          `Migration checksum mismatch for v${migration.version} (${migration.name}): ` +
            `expected ${migration.checksum}, found ${existing.checksum}`
        );
      }
      continue;
    }

    await uow.runInTransaction(async (tx) => {
      await tx.execAsync(migration.upSql);
      await tx.runAsync(
        `INSERT INTO schema_migrations (version, name, checksum, applied_at)
         VALUES (?, ?, ?, ?);`,
        [migration.version, migration.name, migration.checksum, new Date().toISOString()]
      );
    });

    newlyApplied.push(migration.version);
  }

  // Apply idempotent reference seed data after migrations succeed
  if (seedSql) {
    await uow.runInTransaction(async (tx) => {
      await tx.execAsync(seedSql);
    });
  }

  const latest = sorted.length > 0 ? sorted[sorted.length - 1].version : 0;
  return { appliedVersions: newlyApplied, currentVersion: latest };
}

/**
 * Verifies SQLite database integrity and foreign key consistency.
 * Used during startup health checks and before/after backup restores.
 */
export async function verifyDatabaseIntegrity(db: DatabaseExecutor): Promise<{
  ok: boolean;
  integrityErrors: string[];
  foreignKeyViolations: number;
}> {
  const integrityRows = await db.getAllAsync<{ integrity_check: string }>(
    'PRAGMA integrity_check;'
  );
  const integrityErrors = integrityRows
    .map((r) => r.integrity_check)
    .filter((msg) => msg.toLowerCase() !== 'ok');

  const fkViolations = await db.getAllAsync<Record<string, unknown>>('PRAGMA foreign_key_check;');

  return {
    ok: integrityErrors.length === 0 && fkViolations.length === 0,
    integrityErrors,
    foreignKeyViolations: fkViolations.length,
  };
}
