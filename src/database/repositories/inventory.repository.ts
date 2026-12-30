import type { DatabaseExecutor, SQLParam } from '../migrations/types';
import type { IInventoryRepository } from './interfaces';
import type {
  EntityId,
  InventoryItem,
  ISODate,
  MilliUnit,
  Paisa,
  Purchase,
  PurchaseItem,
  StockMovement,
  Supplier,
} from '../../types/domain';
import { getNowISO } from '../../utils/date';
import { generateId } from '../../utils/id';

export interface InventoryCategory {
  id: EntityId;
  name: string;
  description: string | null;
}

interface SupplierRow {
  id: string;
  name: string;
  contact_number: string | null;
  address: string | null;
  notes: string | null;
  status: 'active' | 'inactive';
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface InventoryItemRow {
  id: string;
  category_id: string;
  name: string;
  unit_of_measure: string;
  current_stock_milli: number;
  min_stock_milli: number;
  weighted_avg_cost_paisa: number;
  default_supplier_id: string | null;
  status: 'active' | 'inactive';
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface StockMovementRow {
  id: string;
  inventory_item_id: string;
  movement_date: string;
  movement_type: StockMovement['movementType'];
  quantity_milli: number;
  signed_quantity_milli: number;
  unit_cost_paisa: number;
  total_cost_paisa: number;
  balance_after_milli: number;
  reference_type: string | null;
  reference_id: string | null;
  reason: string | null;
  notes: string | null;
  created_at: string;
}

function mapSupplier(r: SupplierRow): Supplier {
  return {
    id: r.id,
    name: r.name,
    contactNumber: r.contact_number,
    address: r.address,
    notes: r.notes,
    status: r.status,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
  };
}

function mapItem(r: InventoryItemRow): InventoryItem {
  return {
    id: r.id,
    categoryId: r.category_id,
    name: r.name,
    unitOfMeasure: r.unit_of_measure,
    currentStockMilli: r.current_stock_milli,
    minStockMilli: r.min_stock_milli,
    weightedAvgCostPaisa: r.weighted_avg_cost_paisa,
    defaultSupplierId: r.default_supplier_id,
    status: r.status,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
  };
}

export class InventoryRepository implements IInventoryRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async listCategories(): Promise<InventoryCategory[]> {
    const rows = await this.db.getAllAsync<{
      id: string;
      name: string;
      description: string | null;
    }>('SELECT id, name, description FROM inventory_categories WHERE is_active = 1 ORDER BY name ASC;');
    return rows;
  }

  async listSuppliers(activeOnly = true): Promise<Supplier[]> {
    const clause = activeOnly ? "AND status = 'active'" : '';
    const rows = await this.db.getAllAsync<SupplierRow>(
      `SELECT * FROM suppliers WHERE deleted_at IS NULL ${clause} ORDER BY name ASC;`
    );
    return rows.map(mapSupplier);
  }

  async createSupplier(
    input: Omit<Supplier, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<Supplier> {
    const exec = tx ?? this.db;
    const id = generateId('sup');
    const now = getNowISO();
    await exec.runAsync(
      `INSERT INTO suppliers (id, name, contact_number, address, notes, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        input.name.trim(),
        input.contactNumber?.trim() || null,
        input.address?.trim() || null,
        input.notes?.trim() || null,
        input.status,
        now,
        now,
      ]
    );
    return {
      ...input,
      id,
      name: input.name.trim(),
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
  }

  async getItemById(id: EntityId, tx?: DatabaseExecutor): Promise<InventoryItem | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<InventoryItemRow>(
      'SELECT * FROM inventory_items WHERE id = ? AND deleted_at IS NULL;',
      [id]
    );
    return row ? mapItem(row) : null;
  }

  async listItems(filters?: {
    categoryId?: EntityId;
    lowStockOnly?: boolean;
    activeOnly?: boolean;
  }): Promise<InventoryItem[]> {
    const conditions: string[] = ['deleted_at IS NULL'];
    const params: SQLParam[] = [];
    if (filters?.activeOnly) {
      conditions.push("status = 'active'");
    }
    if (filters?.categoryId) {
      conditions.push('category_id = ?');
      params.push(filters.categoryId);
    }
    if (filters?.lowStockOnly) {
      conditions.push('current_stock_milli <= min_stock_milli');
    }
    const rows = await this.db.getAllAsync<InventoryItemRow>(
      `SELECT * FROM inventory_items WHERE ${conditions.join(' AND ')} ORDER BY name ASC;`,
      params
    );
    return rows.map(mapItem);
  }

  async createItem(
    input: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<InventoryItem> {
    const exec = tx ?? this.db;
    const id = generateId('inv');
    const now = getNowISO();
    await exec.runAsync(
      `INSERT INTO inventory_items (
        id, category_id, name, unit_of_measure, current_stock_milli, min_stock_milli,
        weighted_avg_cost_paisa, default_supplier_id, status, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        input.categoryId,
        input.name.trim(),
        input.unitOfMeasure.trim(),
        input.currentStockMilli,
        input.minStockMilli,
        input.weightedAvgCostPaisa,
        input.defaultSupplierId,
        input.status,
        input.notes?.trim() || null,
        now,
        now,
      ]
    );
    const created = await this.getItemById(id, exec);
    if (!created) throw new Error('Failed to read created inventory item.');
    return created;
  }

  async updateItemStockAndCost(
    itemId: EntityId,
    newStockMilli: MilliUnit,
    newWeightedAvgCostPaisa: Paisa,
    tx: DatabaseExecutor
  ): Promise<void> {
    await tx.runAsync(
      `UPDATE inventory_items
       SET current_stock_milli = ?, weighted_avg_cost_paisa = ?, updated_at = ?
       WHERE id = ?;`,
      [newStockMilli, newWeightedAvgCostPaisa, getNowISO(), itemId]
    );
  }

  async createPurchase(
    purchase: Omit<Purchase, 'id' | 'createdAt' | 'updatedAt'>,
    items: Array<Omit<PurchaseItem, 'id' | 'purchaseId'>>,
    tx: DatabaseExecutor
  ): Promise<Purchase> {
    const id = generateId('pur');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO purchases (
        id, purchase_number, supplier_id, purchase_date, total_amount_paisa,
        payment_status, status, notes, idempotency_key, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        purchase.purchaseNumber,
        purchase.supplierId,
        purchase.purchaseDate,
        purchase.totalAmountPaisa,
        purchase.paymentStatus,
        purchase.status,
        purchase.notes,
        purchase.idempotencyKey,
        now,
        now,
      ]
    );

    for (const item of items) {
      await tx.runAsync(
        `INSERT INTO purchase_items (
          id, purchase_id, inventory_item_id, quantity_milli, unit_price_paisa, line_total_paisa
        ) VALUES (?, ?, ?, ?, ?, ?);`,
        [
          generateId('pi'),
          id,
          item.inventoryItemId,
          item.quantityMilli,
          item.unitPricePaisa,
          item.lineTotalPaisa,
        ]
      );
    }

    return { ...purchase, id, createdAt: now, updatedAt: now };
  }

  async recordStockMovement(
    movement: Omit<StockMovement, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<StockMovement> {
    const id = generateId('sm');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO stock_movements (
        id, inventory_item_id, movement_date, movement_type, quantity_milli,
        signed_quantity_milli, unit_cost_paisa, total_cost_paisa, balance_after_milli,
        reference_type, reference_id, reason, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        movement.inventoryItemId,
        movement.movementDate,
        movement.movementType,
        movement.quantityMilli,
        movement.signedQuantityMilli,
        movement.unitCostPaisa,
        movement.totalCostPaisa,
        movement.balanceAfterMilli,
        movement.referenceType,
        movement.referenceId,
        movement.reason,
        movement.notes,
        now,
      ]
    );
    return { ...movement, id, createdAt: now };
  }

  async listStockMovements(filters?: {
    inventoryItemId?: EntityId;
    startDate?: ISODate;
    endDate?: ISODate;
  }): Promise<StockMovement[]> {
    const conditions: string[] = ['1 = 1'];
    const params: SQLParam[] = [];
    if (filters?.inventoryItemId) {
      conditions.push('inventory_item_id = ?');
      params.push(filters.inventoryItemId);
    }
    if (filters?.startDate) {
      conditions.push('movement_date >= ?');
      params.push(filters.startDate);
    }
    if (filters?.endDate) {
      conditions.push('movement_date <= ?');
      params.push(filters.endDate);
    }
    const rows = await this.db.getAllAsync<StockMovementRow>(
      `SELECT * FROM stock_movements WHERE ${conditions.join(' AND ')} ORDER BY movement_date DESC, created_at DESC;`,
      params
    );
    return rows.map((r) => ({
      id: r.id,
      inventoryItemId: r.inventory_item_id,
      movementDate: r.movement_date,
      movementType: r.movement_type,
      quantityMilli: r.quantity_milli,
      signedQuantityMilli: r.signed_quantity_milli,
      unitCostPaisa: r.unit_cost_paisa,
      totalCostPaisa: r.total_cost_paisa,
      balanceAfterMilli: r.balance_after_milli,
      referenceType: r.reference_type,
      referenceId: r.reference_id,
      reason: r.reason,
      notes: r.notes,
      createdAt: r.created_at,
    }));
  }
}
