import type { UnitOfWork } from '../database/migrations/types';
import type { InventoryRepository } from '../database/repositories/inventory.repository';
import type {
  IAuditLogRepository,
  ICashbookRepository,
  IPaymentRepository,
  ISequenceRepository,
} from '../database/repositories/interfaces';
import type {
  EntityId,
  InventoryItem,
  ISODate,
  MilliUnit,
  Paisa,
  PaymentStatus,
  Purchase,
  StockMovement,
  Supplier,
} from '../types/domain';
import { getKarachiToday, getYearFromISODate } from '../utils/date';
import { AppError } from '../utils/errors';
import { calculateMilliCostPaisa, calculateWeightedAvgCostPaisa } from '../utils/money';

export interface CreateInventoryItemInput {
  categoryId: EntityId;
  name: string;
  unitOfMeasure: string;
  minStockMilli: MilliUnit;
  defaultSupplierId?: EntityId | null;
  notes?: string | null;
}

export interface RecordPurchaseInput {
  supplierId: EntityId;
  purchaseDate?: ISODate;
  items: Array<{
    inventoryItemId: EntityId;
    quantityMilli: MilliUnit;
    unitPricePaisa: Paisa;
  }>;
  amountPaidPaisa?: Paisa;
  paymentMethodId?: EntityId;
  cashAccountId?: EntityId;
  notes?: string | null;
}

export interface RecordConsumptionInput {
  inventoryItemId: EntityId;
  quantityMilli: MilliUnit;
  movementDate?: ISODate;
  reason?: string | null;
  notes?: string | null;
}

export class InventoryService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly inventoryRepo: InventoryRepository,
    private readonly paymentRepo: IPaymentRepository,
    private readonly cashbookRepo: ICashbookRepository,
    private readonly sequenceRepo: ISequenceRepository,
    private readonly auditRepo: IAuditLogRepository
  ) {}

  async createSupplier(input: {
    name: string;
    contactNumber?: string | null;
    address?: string | null;
    notes?: string | null;
  }): Promise<Supplier> {
    if (!input.name.trim()) {
      throw new AppError('VALIDATION_ERROR', 'Supplier name is required.');
    }
    return this.inventoryRepo.createSupplier({
      name: input.name.trim(),
      contactNumber: input.contactNumber?.trim() || null,
      address: input.address?.trim() || null,
      notes: input.notes?.trim() || null,
      status: 'active',
    });
  }

  async listSuppliers(activeOnly = true) {
    return this.inventoryRepo.listSuppliers(activeOnly);
  }

  async listCategories() {
    return this.inventoryRepo.listCategories();
  }

  async createItem(input: CreateInventoryItemInput): Promise<InventoryItem> {
    if (!input.name.trim() || !input.unitOfMeasure.trim()) {
      throw new AppError('VALIDATION_ERROR', 'Item name and unit of measure are required.');
    }
    return this.inventoryRepo.createItem({
      categoryId: input.categoryId,
      name: input.name.trim(),
      unitOfMeasure: input.unitOfMeasure.trim(),
      currentStockMilli: 0,
      minStockMilli: Math.max(0, input.minStockMilli),
      weightedAvgCostPaisa: 0,
      defaultSupplierId: input.defaultSupplierId ?? null,
      status: 'active',
      notes: input.notes?.trim() || null,
    });
  }

  async listItems(filters?: { lowStockOnly?: boolean; activeOnly?: boolean }) {
    return this.inventoryRepo.listItems(filters);
  }

  async listStockMovements(filters?: { inventoryItemId?: EntityId }) {
    return this.inventoryRepo.listStockMovements(filters);
  }

  /**
   * Records a stock purchase:
   * - Increases item stock and recalculates Weighted Average Cost (WAC).
   * - Creates stock_movements(purchase) for every line item.
   * - Records cashbook outflow if paid (does NOT create an immediate P&L operating expense).
   */
  async recordPurchase(input: RecordPurchaseInput): Promise<Purchase> {
    if (!input.items || input.items.length === 0) {
      throw new AppError('VALIDATION_ERROR', 'Add at least one inventory item to the purchase.');
    }
    const purchaseDate = input.purchaseDate ?? getKarachiToday();
    const year = getYearFromISODate(purchaseDate);
    const amountPaidPaisa = input.amountPaidPaisa ?? 0;
    if (amountPaidPaisa < 0) {
      throw new AppError('VALIDATION_ERROR', 'Amount paid cannot be negative.');
    }

    return this.uow.runInTransaction(async (tx) => {
      let totalAmountPaisa = 0;
      const preparedItems: Array<{
        inventoryItemId: EntityId;
        quantityMilli: MilliUnit;
        unitPricePaisa: Paisa;
        lineTotalPaisa: Paisa;
      }> = [];

      for (const line of input.items) {
        if (!Number.isInteger(line.quantityMilli) || line.quantityMilli <= 0) {
          throw new AppError('VALIDATION_ERROR', 'Purchase quantity must be greater than zero.');
        }
        if (!Number.isInteger(line.unitPricePaisa) || line.unitPricePaisa < 0) {
          throw new AppError('VALIDATION_ERROR', 'Unit price cannot be negative.');
        }
        const lineTotalPaisa = calculateMilliCostPaisa(line.quantityMilli, line.unitPricePaisa);
        totalAmountPaisa += lineTotalPaisa;
        preparedItems.push({ ...line, lineTotalPaisa });
      }

      if (amountPaidPaisa > totalAmountPaisa) {
        throw new AppError('OVERPAYMENT_ERROR', 'Amount paid cannot exceed total purchase amount.');
      }

      const paymentStatus: PaymentStatus =
        amountPaidPaisa === 0
          ? totalAmountPaisa === 0
            ? 'paid'
            : 'unpaid'
          : amountPaidPaisa === totalAmountPaisa
            ? 'paid'
            : 'partially_paid';

      const purchaseNumber = await this.sequenceRepo.nextFormattedNumber('purchase', 'PUR', year, tx);

      const purchase = await this.inventoryRepo.createPurchase(
        {
          purchaseNumber,
          supplierId: input.supplierId,
          purchaseDate,
          totalAmountPaisa,
          paymentStatus,
          status: 'posted',
          notes: input.notes?.trim() || null,
          idempotencyKey: null,
        },
        preparedItems,
        tx
      );

      // Update each item's stock + weighted average cost + stock movement log
      for (const line of preparedItems) {
        const item = await this.inventoryRepo.getItemById(line.inventoryItemId, tx);
        if (!item) throw new AppError('NOT_FOUND', 'Inventory item not found.');

        const newWac = calculateWeightedAvgCostPaisa(
          item.currentStockMilli,
          item.weightedAvgCostPaisa,
          line.quantityMilli,
          line.unitPricePaisa
        );
        const newStock = item.currentStockMilli + line.quantityMilli;

        await this.inventoryRepo.updateItemStockAndCost(item.id, newStock, newWac, tx);
        await this.inventoryRepo.recordStockMovement(
          {
            inventoryItemId: item.id,
            movementDate: purchaseDate,
            movementType: 'purchase',
            quantityMilli: line.quantityMilli,
            signedQuantityMilli: line.quantityMilli,
            unitCostPaisa: line.unitPricePaisa,
            totalCostPaisa: line.lineTotalPaisa,
            balanceAfterMilli: newStock,
            referenceType: 'purchase',
            referenceId: purchase.id,
            reason: `Purchase ${purchaseNumber}`,
            notes: input.notes?.trim() || null,
          },
          tx
        );
      }

      // Record cash/bank payment if paid now
      if (amountPaidPaisa > 0) {
        const paymentMethodId = input.paymentMethodId ?? 'pm_cash';
        const cashAccountId =
          input.cashAccountId ??
          (paymentMethodId === 'pm_cash' ? 'acct_cash_drawer' : 'acct_bank_main');
        const receiptNumber = await this.sequenceRepo.nextFormattedNumber(
          'receipt',
          'RCPT',
          year,
          tx
        );

        const payment = await this.paymentRepo.createPayment(
          {
            receiptNumber,
            paymentDate: purchaseDate,
            direction: 'outflow',
            partyType: 'supplier',
            partyId: input.supplierId,
            amountPaisa: amountPaidPaisa,
            paymentMethodId,
            cashAccountId,
            referenceNumber: purchaseNumber,
            status: 'posted',
            reversedOfId: null,
            notes: `Purchase payment ${purchaseNumber}`,
            idempotencyKey: null,
          },
          tx
        );

        await this.paymentRepo.createAllocation(
          {
            paymentId: payment.id,
            targetType: 'purchase',
            targetId: purchase.id,
            allocatedAmountPaisa: amountPaidPaisa,
          },
          tx
        );

        await this.cashbookRepo.recordMovement(
          {
            movementDate: purchaseDate,
            cashAccountId,
            movementType: 'outflow',
            amountPaisa: amountPaidPaisa,
            signedPaisa: -amountPaidPaisa,
            sourceType: 'payment',
            sourceId: payment.id,
            description: `Inventory purchase ${purchaseNumber}`,
          },
          tx
        );
      }

      await this.auditRepo.append(
        {
          entityType: 'purchase',
          entityId: purchase.id,
          action: 'created',
          summary: `Recorded purchase ${purchaseNumber} (total: ${totalAmountPaisa}, paid: ${amountPaidPaisa})`,
          oldValuesJson: null,
          newValuesJson: JSON.stringify({ purchaseNumber, totalAmountPaisa, amountPaidPaisa }),
        },
        tx
      );

      return purchase;
    });
  }

  /**
   * Records manual stock consumption valued at Weighted Average Cost.
   * Blocks negative stock and contributes to Cost of Goods Consumed in P&L.
   */
  async recordConsumption(input: RecordConsumptionInput): Promise<StockMovement> {
    if (!Number.isInteger(input.quantityMilli) || input.quantityMilli <= 0) {
      throw new AppError('VALIDATION_ERROR', 'Consumed quantity must be greater than zero.');
    }
    const movementDate = input.movementDate ?? getKarachiToday();

    return this.uow.runInTransaction(async (tx) => {
      const item = await this.inventoryRepo.getItemById(input.inventoryItemId, tx);
      if (!item) throw new AppError('NOT_FOUND', 'Inventory item not found.');

      if (input.quantityMilli > item.currentStockMilli) {
        throw new AppError(
          'INSUFFICIENT_STOCK',
          `Insufficient stock for ${item.name}. Available stock cannot go negative.`
        );
      }

      const newStock = item.currentStockMilli - input.quantityMilli;
      const unitCostPaisa = item.weightedAvgCostPaisa;
      const totalCostPaisa = calculateMilliCostPaisa(input.quantityMilli, unitCostPaisa);

      await this.inventoryRepo.updateItemStockAndCost(item.id, newStock, item.weightedAvgCostPaisa, tx);

      const movement = await this.inventoryRepo.recordStockMovement(
        {
          inventoryItemId: item.id,
          movementDate,
          movementType: 'consumption',
          quantityMilli: input.quantityMilli,
          signedQuantityMilli: -input.quantityMilli,
          unitCostPaisa,
          totalCostPaisa,
          balanceAfterMilli: newStock,
          referenceType: 'manual_consumption',
          referenceId: null,
          reason: input.reason?.trim() || 'Daily wash consumption',
          notes: input.notes?.trim() || null,
        },
        tx
      );

      return movement;
    });
  }
}
