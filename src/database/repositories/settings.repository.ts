import type { DatabaseExecutor } from '../migrations/types';
import type {
  IAuditLogRepository,
  ISequenceRepository,
  ISettingsRepository,
} from './interfaces';
import type { AppSettings, AuditLog, BusinessSettings, EntityId } from '../../types/domain';
import { getNowISO } from '../../utils/date';
import { generateId } from '../../utils/id';

interface BusinessSettingsRow {
  id: 1;
  business_name: string;
  owner_name: string;
  logo_uri: string | null;
  phone: string;
  whatsapp_number: string;
  address: string;
  currency_code: string;
  currency_symbol: string;
  timezone: string;
  invoice_prefix: string;
  invoice_footer: string;
  default_invoice_auto_generate: number;
  regular_customer_wash_threshold: number;
  created_at: string;
  updated_at: string;
}

interface AppSettingsRow {
  id: 1;
  theme_mode: 'light' | 'dark' | 'system';
  date_format: 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'DD MMM YYYY';
  currency_show_decimals: number;
  pin_enabled: number;
  pin_salt: string | null;
  pin_hash: string | null;
  last_backup_at: string | null;
  demo_data_seeded: number;
  created_at: string;
  updated_at: string;
}

interface AuditLogRow {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  summary: string | null;
  old_values_json: string | null;
  new_values_json: string | null;
  created_at: string;
}

function mapBusinessSettings(row: BusinessSettingsRow): BusinessSettings {
  return {
    id: 1,
    businessName: row.business_name,
    ownerName: row.owner_name,
    logoUri: row.logo_uri,
    phone: row.phone,
    whatsappNumber: row.whatsapp_number,
    address: row.address,
    currencyCode: row.currency_code,
    currencySymbol: row.currency_symbol,
    timezone: row.timezone,
    invoicePrefix: row.invoice_prefix,
    invoiceFooter: row.invoice_footer,
    defaultInvoiceAutoGenerate: row.default_invoice_auto_generate === 1,
    regularCustomerWashThreshold: row.regular_customer_wash_threshold,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapAppSettings(row: AppSettingsRow): AppSettings {
  return {
    id: 1,
    themeMode: row.theme_mode,
    dateFormat: row.date_format,
    currencyShowDecimals: row.currency_show_decimals === 1,
    pinEnabled: row.pin_enabled === 1,
    pinSalt: row.pin_salt,
    pinHash: row.pin_hash,
    lastBackupAt: row.last_backup_at,
    demoDataSeeded: row.demo_data_seeded === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SettingsRepository implements ISettingsRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async getBusinessSettings(tx?: DatabaseExecutor): Promise<BusinessSettings> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<BusinessSettingsRow>(
      'SELECT * FROM business_settings WHERE id = 1;'
    );
    if (!row) {
      throw new Error('business_settings singleton row is missing.');
    }
    return mapBusinessSettings(row);
  }

  async updateBusinessSettings(
    patch: Partial<Omit<BusinessSettings, 'id' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<BusinessSettings> {
    const exec = tx ?? this.db;
    const current = await this.getBusinessSettings(exec);
    const now = getNowISO();
    await exec.runAsync(
      `UPDATE business_settings SET
        business_name = ?,
        owner_name = ?,
        logo_uri = ?,
        phone = ?,
        whatsapp_number = ?,
        address = ?,
        currency_code = ?,
        currency_symbol = ?,
        timezone = ?,
        invoice_prefix = ?,
        invoice_footer = ?,
        default_invoice_auto_generate = ?,
        regular_customer_wash_threshold = ?,
        updated_at = ?
      WHERE id = 1;`,
      [
        patch.businessName ?? current.businessName,
        patch.ownerName ?? current.ownerName,
        patch.logoUri !== undefined ? patch.logoUri : current.logoUri,
        patch.phone ?? current.phone,
        patch.whatsappNumber ?? current.whatsappNumber,
        patch.address ?? current.address,
        patch.currencyCode ?? current.currencyCode,
        patch.currencySymbol ?? current.currencySymbol,
        patch.timezone ?? current.timezone,
        patch.invoicePrefix ?? current.invoicePrefix,
        patch.invoiceFooter ?? current.invoiceFooter,
        (patch.defaultInvoiceAutoGenerate ?? current.defaultInvoiceAutoGenerate) ? 1 : 0,
        patch.regularCustomerWashThreshold ?? current.regularCustomerWashThreshold,
        now,
      ]
    );
    return this.getBusinessSettings(exec);
  }

  async getAppSettings(tx?: DatabaseExecutor): Promise<AppSettings> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<AppSettingsRow>(
      'SELECT * FROM app_settings WHERE id = 1;'
    );
    if (!row) {
      throw new Error('app_settings singleton row is missing.');
    }
    return mapAppSettings(row);
  }

  async updateAppSettings(
    patch: Partial<Omit<AppSettings, 'id' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<AppSettings> {
    const exec = tx ?? this.db;
    const current = await this.getAppSettings(exec);
    const now = getNowISO();
    await exec.runAsync(
      `UPDATE app_settings SET
        theme_mode = ?,
        date_format = ?,
        currency_show_decimals = ?,
        pin_enabled = ?,
        pin_salt = ?,
        pin_hash = ?,
        last_backup_at = ?,
        demo_data_seeded = ?,
        updated_at = ?
      WHERE id = 1;`,
      [
        patch.themeMode ?? current.themeMode,
        patch.dateFormat ?? current.dateFormat,
        (patch.currencyShowDecimals ?? current.currencyShowDecimals) ? 1 : 0,
        (patch.pinEnabled ?? current.pinEnabled) ? 1 : 0,
        patch.pinSalt !== undefined ? patch.pinSalt : current.pinSalt,
        patch.pinHash !== undefined ? patch.pinHash : current.pinHash,
        patch.lastBackupAt !== undefined ? patch.lastBackupAt : current.lastBackupAt,
        (patch.demoDataSeeded ?? current.demoDataSeeded) ? 1 : 0,
        now,
      ]
    );
    return this.getAppSettings(exec);
  }
}

export class SequenceRepository implements ISequenceRepository {
  async nextFormattedNumber(
    seqKey: 'invoice' | 'wash' | 'receipt' | 'purchase' | 'customer',
    prefixOverride: string | undefined,
    year: number,
    tx: DatabaseExecutor
  ): Promise<string> {
    const now = getNowISO();
    const row = await tx.getFirstAsync<{
      prefix: string;
      current_year: number;
      last_number: number;
    }>('SELECT prefix, current_year, last_number FROM document_sequences WHERE seq_key = ?;', [
      seqKey,
    ]);

    const prefix = prefixOverride?.trim() || row?.prefix || seqKey.toUpperCase();
    let nextNumber = 1;

    if (!row) {
      await tx.runAsync(
        `INSERT INTO document_sequences (seq_key, prefix, current_year, last_number, updated_at)
         VALUES (?, ?, ?, ?, ?);`,
        [seqKey, prefix, year, nextNumber, now]
      );
    } else {
      // Customer numbers don't reset yearly; dated documents reset on new year
      const resetForYear = seqKey !== 'customer' && row.current_year !== year;
      nextNumber = resetForYear ? 1 : row.last_number + 1;
      await tx.runAsync(
        `UPDATE document_sequences
         SET prefix = ?, current_year = ?, last_number = ?, updated_at = ?
         WHERE seq_key = ?;`,
        [prefix, year, nextNumber, now, seqKey]
      );
    }

    const padded = String(nextNumber).padStart(4, '0');
    if (seqKey === 'customer') {
      return `${prefix}-${padded}`;
    }
    return `${prefix}-${year}-${padded}`;
  }
}

export class AuditLogRepository implements IAuditLogRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async append(entry: Omit<AuditLog, 'id' | 'createdAt'>, tx?: DatabaseExecutor): Promise<AuditLog> {
    const exec = tx ?? this.db;
    const id = generateId('aud');
    const createdAt = getNowISO();
    await exec.runAsync(
      `INSERT INTO audit_logs
       (id, entity_type, entity_id, action, summary, old_values_json, new_values_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        entry.entityType,
        entry.entityId,
        entry.action,
        entry.summary,
        entry.oldValuesJson,
        entry.newValuesJson,
        createdAt,
      ]
    );
    return { ...entry, id, createdAt };
  }

  async listByEntity(entityType: string, entityId: EntityId, limit = 50): Promise<AuditLog[]> {
    const rows = await this.db.getAllAsync<AuditLogRow>(
      `SELECT * FROM audit_logs
       WHERE entity_type = ? AND entity_id = ?
       ORDER BY created_at DESC LIMIT ?;`,
      [entityType, entityId, limit]
    );
    return rows.map((r) => ({
      id: r.id,
      entityType: r.entity_type,
      entityId: r.entity_id,
      action: r.action,
      summary: r.summary,
      oldValuesJson: r.old_values_json,
      newValuesJson: r.new_values_json,
      createdAt: r.created_at,
    }));
  }
}
