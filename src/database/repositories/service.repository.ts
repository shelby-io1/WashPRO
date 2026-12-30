import type { DatabaseExecutor, SQLParam } from '../migrations/types';
import type { IServiceRepository } from './interfaces';
import type { EntityId, ServiceCategory, VehicleType, WashService } from '../../types/domain';
import { getNowISO } from '../../utils/date';
import { generateId } from '../../utils/id';

interface ServiceCategoryRow {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

interface VehicleTypeRow {
  id: string;
  name: string;
  sort_order: number;
  is_active: number;
  created_at: string;
  updated_at: string;
}

interface ServiceRow {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  default_price_paisa: number;
  is_active: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

function mapService(row: ServiceRow, applicableVehicleTypeIds?: EntityId[]): WashService {
  return {
    id: row.id,
    categoryId: row.category_id,
    name: row.name,
    description: row.description,
    defaultPricePaisa: row.default_price_paisa,
    isActive: row.is_active === 1,
    applicableVehicleTypeIds,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  };
}

export class ServiceRepository implements IServiceRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async listCategories(activeOnly = false): Promise<ServiceCategory[]> {
    const sql = activeOnly
      ? 'SELECT * FROM service_categories WHERE is_active = 1 ORDER BY sort_order ASC, name ASC;'
      : 'SELECT * FROM service_categories ORDER BY sort_order ASC, name ASC;';
    const rows = await this.db.getAllAsync<ServiceCategoryRow>(sql);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      sortOrder: r.sort_order,
      isActive: r.is_active === 1,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async listVehicleTypes(activeOnly = false): Promise<VehicleType[]> {
    const sql = activeOnly
      ? 'SELECT * FROM vehicle_types WHERE is_active = 1 ORDER BY sort_order ASC, name ASC;'
      : 'SELECT * FROM vehicle_types ORDER BY sort_order ASC, name ASC;';
    const rows = await this.db.getAllAsync<VehicleTypeRow>(sql);
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      sortOrder: r.sort_order,
      isActive: r.is_active === 1,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  }

  async createVehicleType(name: string, sortOrder = 99, tx?: DatabaseExecutor): Promise<VehicleType> {
    const exec = tx ?? this.db;
    const id = generateId('vt');
    const now = getNowISO();
    await exec.runAsync(
      `INSERT INTO vehicle_types (id, name, sort_order, is_active, created_at, updated_at)
       VALUES (?, ?, ?, 1, ?, ?);`,
      [id, name.trim(), sortOrder, now, now]
    );
    return {
      id,
      name: name.trim(),
      sortOrder,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
  }

  async listServices(filters?: {
    categoryId?: EntityId;
    vehicleTypeId?: EntityId;
    activeOnly?: boolean;
  }): Promise<WashService[]> {
    const conditions: string[] = ['s.deleted_at IS NULL'];
    const params: SQLParam[] = [];

    if (filters?.activeOnly) {
      conditions.push('s.is_active = 1');
    }
    if (filters?.categoryId) {
      conditions.push('s.category_id = ?');
      params.push(filters.categoryId);
    }
    if (filters?.vehicleTypeId) {
      conditions.push(
        `(NOT EXISTS (SELECT 1 FROM service_vehicle_types svt WHERE svt.service_id = s.id)
          OR EXISTS (SELECT 1 FROM service_vehicle_types svt WHERE svt.service_id = s.id AND svt.vehicle_type_id = ?))`
      );
      params.push(filters.vehicleTypeId);
    }

    const rows = await this.db.getAllAsync<ServiceRow>(
      `SELECT s.* FROM services s WHERE ${conditions.join(' AND ')} ORDER BY s.name ASC;`,
      params
    );

    const mappings = await this.db.getAllAsync<{ service_id: string; vehicle_type_id: string }>(
      'SELECT service_id, vehicle_type_id FROM service_vehicle_types;'
    );
    const mapByService = new Map<string, string[]>();
    for (const m of mappings) {
      const list = mapByService.get(m.service_id) ?? [];
      list.push(m.vehicle_type_id);
      mapByService.set(m.service_id, list);
    }

    return rows.map((r) => mapService(r, mapByService.get(r.id) ?? []));
  }

  async getServiceById(id: EntityId, tx?: DatabaseExecutor): Promise<WashService | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<ServiceRow>(
      'SELECT * FROM services WHERE id = ? AND deleted_at IS NULL;',
      [id]
    );
    if (!row) return null;
    const mappings = await exec.getAllAsync<{ vehicle_type_id: string }>(
      'SELECT vehicle_type_id FROM service_vehicle_types WHERE service_id = ?;',
      [id]
    );
    return mapService(
      row,
      mappings.map((m) => m.vehicle_type_id)
    );
  }

  async createService(
    input: Omit<WashService, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<WashService> {
    const exec = tx ?? this.db;
    const id = generateId('srv');
    const now = getNowISO();
    await exec.runAsync(
      `INSERT INTO services
       (id, category_id, name, description, default_price_paisa, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        input.categoryId,
        input.name.trim(),
        input.description ?? null,
        input.defaultPricePaisa,
        input.isActive ? 1 : 0,
        now,
        now,
      ]
    );

    if (input.applicableVehicleTypeIds && input.applicableVehicleTypeIds.length > 0) {
      for (const vtId of input.applicableVehicleTypeIds) {
        await exec.runAsync(
          'INSERT OR IGNORE INTO service_vehicle_types (service_id, vehicle_type_id) VALUES (?, ?);',
          [id, vtId]
        );
      }
    }

    const created = await this.getServiceById(id, exec);
    if (!created) throw new Error('Failed to read created service.');
    return created;
  }

  async updateService(
    id: EntityId,
    patch: Partial<Omit<WashService, 'id' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<WashService> {
    const exec = tx ?? this.db;
    const current = await this.getServiceById(id, exec);
    if (!current) {
      throw new Error(`Service not found: ${id}`);
    }
    const now = getNowISO();
    await exec.runAsync(
      `UPDATE services SET
        category_id = ?,
        name = ?,
        description = ?,
        default_price_paisa = ?,
        is_active = ?,
        deleted_at = ?,
        updated_at = ?
      WHERE id = ?;`,
      [
        patch.categoryId ?? current.categoryId,
        patch.name !== undefined ? patch.name.trim() : current.name,
        patch.description !== undefined ? patch.description : current.description,
        patch.defaultPricePaisa ?? current.defaultPricePaisa,
        (patch.isActive ?? current.isActive) ? 1 : 0,
        patch.deletedAt !== undefined ? patch.deletedAt : current.deletedAt,
        now,
        id,
      ]
    );

    if (patch.applicableVehicleTypeIds !== undefined) {
      await exec.runAsync('DELETE FROM service_vehicle_types WHERE service_id = ?;', [id]);
      for (const vtId of patch.applicableVehicleTypeIds) {
        await exec.runAsync(
          'INSERT OR IGNORE INTO service_vehicle_types (service_id, vehicle_type_id) VALUES (?, ?);',
          [id, vtId]
        );
      }
    }

    const updated = await this.getServiceById(id, exec);
    if (!updated) throw new Error('Failed to read updated service.');
    return updated;
  }
}
