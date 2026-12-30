import type { DatabaseExecutor, SQLParam } from '../migrations/types';
import type {
  CustomerFinancialSummary,
  ICustomerRepository,
  IVehicleRepository,
} from './interfaces';
import type { Customer, EntityId, Vehicle } from '../../types/domain';
import { getNowISO } from '../../utils/date';
import { generateId, normalizeRegistrationNumber } from '../../utils/id';

interface CustomerRow {
  id: string;
  customer_number: string;
  full_name: string;
  phone: string | null;
  whatsapp_number: string | null;
  alternate_phone: string | null;
  address: string | null;
  notes: string | null;
  is_walk_in: number;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface VehicleRow {
  id: string;
  customer_id: string;
  registration_number: string;
  normalized_reg_number: string;
  vehicle_type_id: string;
  make: string | null;
  model: string | null;
  color: string | null;
  notes: string | null;
  is_active: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function mapCustomer(row: CustomerRow): Customer {
  return {
    id: row.id,
    customerNumber: row.customer_number,
    fullName: row.full_name,
    phone: row.phone,
    whatsappNumber: row.whatsapp_number,
    alternatePhone: row.alternate_phone,
    address: row.address,
    notes: row.notes,
    isWalkIn: row.is_walk_in === 1,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

function mapVehicle(row: VehicleRow): Vehicle {
  return {
    id: row.id,
    customerId: row.customer_id,
    registrationNumber: row.registration_number,
    normalizedRegNumber: row.normalized_reg_number,
    vehicleTypeId: row.vehicle_type_id,
    make: row.make,
    model: row.model,
    color: row.color,
    notes: row.notes,
    isActive: row.is_active === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export class CustomerRepository implements ICustomerRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async getById(id: EntityId, tx?: DatabaseExecutor): Promise<Customer | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<CustomerRow>(
      'SELECT * FROM customers WHERE id = ? AND deleted_at IS NULL;',
      [id]
    );
    return row ? mapCustomer(row) : null;
  }

  async getWalkInCustomer(tx?: DatabaseExecutor): Promise<Customer> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<CustomerRow>(
      'SELECT * FROM customers WHERE is_walk_in = 1 LIMIT 1;'
    );
    if (!row) {
      throw new Error('Default Walk-In customer is missing from database.');
    }
    return mapCustomer(row);
  }

  async search(query: string, includeInactive = false): Promise<Customer[]> {
    const trimmed = query.trim();
    const statusClause = includeInactive ? '' : "AND c.status = 'active'";

    if (!trimmed) {
      const rows = await this.db.getAllAsync<CustomerRow>(
        `SELECT c.* FROM customers c
         WHERE c.deleted_at IS NULL ${statusClause}
         ORDER BY c.is_walk_in DESC, c.full_name ASC;`
      );
      return rows.map(mapCustomer);
    }

    const like = `%${trimmed}%`;
    const normRegLike = `%${normalizeRegistrationNumber(trimmed)}%`;
    const params: SQLParam[] = [like, like, like, like, normRegLike];

    const rows = await this.db.getAllAsync<CustomerRow>(
      `SELECT DISTINCT c.* FROM customers c
       LEFT JOIN vehicles v ON v.customer_id = c.id AND v.deleted_at IS NULL
       WHERE c.deleted_at IS NULL ${statusClause}
         AND (
           c.full_name LIKE ?
           OR c.phone LIKE ?
           OR c.whatsapp_number LIKE ?
           OR c.customer_number LIKE ?
           OR v.normalized_reg_number LIKE ?
         )
       ORDER BY c.is_walk_in DESC, c.full_name ASC;`,
      params
    );
    return rows.map(mapCustomer);
  }

  async create(
    input: Omit<Customer, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<Customer> {
    const exec = tx ?? this.db;
    const id = generateId('cust');
    const now = getNowISO();
    await exec.runAsync(
      `INSERT INTO customers
       (id, customer_number, full_name, phone, whatsapp_number, alternate_phone, address, notes, is_walk_in, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        input.customerNumber,
        input.fullName.trim(),
        input.phone?.trim() || null,
        input.whatsappNumber?.trim() || null,
        input.alternatePhone?.trim() || null,
        input.address?.trim() || null,
        input.notes?.trim() || null,
        input.isWalkIn ? 1 : 0,
        input.status,
        now,
        now,
      ]
    );
    const created = await this.getById(id, exec);
    if (!created) throw new Error('Failed to read created customer.');
    return created;
  }

  async update(
    id: EntityId,
    patch: Partial<Omit<Customer, 'id' | 'customerNumber' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<Customer> {
    const exec = tx ?? this.db;
    const current = await this.getById(id, exec);
    if (!current) throw new Error(`Customer not found: ${id}`);
    const now = getNowISO();
    await exec.runAsync(
      `UPDATE customers SET
        full_name = ?,
        phone = ?,
        whatsapp_number = ?,
        alternate_phone = ?,
        address = ?,
        notes = ?,
        status = ?,
        deleted_at = ?,
        updated_at = ?
      WHERE id = ?;`,
      [
        patch.fullName !== undefined ? patch.fullName.trim() : current.fullName,
        patch.phone !== undefined ? patch.phone?.trim() || null : current.phone,
        patch.whatsappNumber !== undefined
          ? patch.whatsappNumber?.trim() || null
          : current.whatsappNumber,
        patch.alternatePhone !== undefined
          ? patch.alternatePhone?.trim() || null
          : current.alternatePhone,
        patch.address !== undefined ? patch.address?.trim() || null : current.address,
        patch.notes !== undefined ? patch.notes?.trim() || null : current.notes,
        patch.status ?? current.status,
        patch.deletedAt !== undefined ? patch.deletedAt : current.deletedAt,
        now,
        id,
      ]
    );
    const updated = await this.getById(id, exec);
    if (!updated) throw new Error('Failed to read updated customer.');
    return updated;
  }

  async getFinancialSummary(
    customerId: EntityId,
    regularThreshold: number
  ): Promise<CustomerFinancialSummary> {
    const washStats = await this.db.getFirstAsync<{
      total_washes: number;
      total_earned: number;
      total_paid: number;
    }>(
      `SELECT
        COUNT(*) AS total_washes,
        COALESCE(SUM(grand_total_paisa), 0) AS total_earned,
        COALESCE(SUM(paid_paisa), 0) AS total_paid
       FROM v_wash_balances
       WHERE customer_id = ? AND status = 'completed';`,
      [customerId]
    );

    const creditRow = await this.db.getFirstAsync<{ outstanding_credit_paisa: number }>(
      'SELECT outstanding_credit_paisa FROM v_customer_credit_balances WHERE customer_id = ?;',
      [customerId]
    );

    const totalWashes = washStats?.total_washes ?? 0;
    return {
      customerId,
      totalWashes,
      totalEarnedPaisa: washStats?.total_earned ?? 0,
      totalPaidPaisa: washStats?.total_paid ?? 0,
      outstandingCreditPaisa: creditRow?.outstanding_credit_paisa ?? 0,
      isRegularCustomer: totalWashes >= regularThreshold,
    };
  }
}

export class VehicleRepository implements IVehicleRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async getById(id: EntityId, tx?: DatabaseExecutor): Promise<Vehicle | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<VehicleRow>(
      'SELECT * FROM vehicles WHERE id = ? AND deleted_at IS NULL;',
      [id]
    );
    return row ? mapVehicle(row) : null;
  }

  async listByCustomer(customerId: EntityId, activeOnly = true): Promise<Vehicle[]> {
    const activeClause = activeOnly ? 'AND is_active = 1' : '';
    const rows = await this.db.getAllAsync<VehicleRow>(
      `SELECT * FROM vehicles
       WHERE customer_id = ? AND deleted_at IS NULL ${activeClause}
       ORDER BY created_at DESC;`,
      [customerId]
    );
    return rows.map(mapVehicle);
  }

  async findByRegistration(registrationNumber: string): Promise<Vehicle[]> {
    const norm = `%${normalizeRegistrationNumber(registrationNumber)}%`;
    const rows = await this.db.getAllAsync<VehicleRow>(
      `SELECT * FROM vehicles
       WHERE deleted_at IS NULL AND normalized_reg_number LIKE ?
       ORDER BY registration_number ASC;`,
      [norm]
    );
    return rows.map(mapVehicle);
  }

  async create(
    input: Omit<Vehicle, 'id' | 'normalizedRegNumber' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<Vehicle> {
    const exec = tx ?? this.db;
    const id = generateId('veh');
    const now = getNowISO();
    const reg = input.registrationNumber.trim().toUpperCase();
    const norm = normalizeRegistrationNumber(reg);
    await exec.runAsync(
      `INSERT INTO vehicles
       (id, customer_id, registration_number, normalized_reg_number, vehicle_type_id, make, model, color, notes, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        input.customerId,
        reg,
        norm,
        input.vehicleTypeId,
        input.make?.trim() || null,
        input.model?.trim() || null,
        input.color?.trim() || null,
        input.notes?.trim() || null,
        input.isActive ? 1 : 0,
        now,
        now,
      ]
    );
    const created = await this.getById(id, exec);
    if (!created) throw new Error('Failed to read created vehicle.');
    return created;
  }

  async update(
    id: EntityId,
    patch: Partial<Omit<Vehicle, 'id' | 'customerId' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<Vehicle> {
    const exec = tx ?? this.db;
    const current = await this.getById(id, exec);
    if (!current) throw new Error(`Vehicle not found: ${id}`);
    const now = getNowISO();
    const reg =
      patch.registrationNumber !== undefined
        ? patch.registrationNumber.trim().toUpperCase()
        : current.registrationNumber;
    const norm = normalizeRegistrationNumber(reg);
    await exec.runAsync(
      `UPDATE vehicles SET
        registration_number = ?,
        normalized_reg_number = ?,
        vehicle_type_id = ?,
        make = ?,
        model = ?,
        color = ?,
        notes = ?,
        is_active = ?,
        deleted_at = ?,
        updated_at = ?
      WHERE id = ?;`,
      [
        reg,
        norm,
        patch.vehicleTypeId ?? current.vehicleTypeId,
        patch.make !== undefined ? patch.make?.trim() || null : current.make,
        patch.model !== undefined ? patch.model?.trim() || null : current.model,
        patch.color !== undefined ? patch.color?.trim() || null : current.color,
        patch.notes !== undefined ? patch.notes?.trim() || null : current.notes,
        (patch.isActive ?? current.isActive) ? 1 : 0,
        patch.deletedAt !== undefined ? patch.deletedAt : current.deletedAt,
        now,
        id,
      ]
    );
    const updated = await this.getById(id, exec);
    if (!updated) throw new Error('Failed to read updated vehicle.');
    return updated;
  }
}
