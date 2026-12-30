import type { UnitOfWork } from '../database/migrations/types';
import type {
  IAuditLogRepository,
  ICashbookRepository,
  ICreditRepository,
  IDailySummaryRepository,
  IPaymentRepository,
  ISequenceRepository,
  IServiceRepository,
  IWashRepository,
  WashFilter,
} from '../database/repositories/interfaces';
import type {
  DailySummary,
  DailySummarySourceMode,
  DateRangeFilter,
  EntityId,
  ISODate,
  Paisa,
  PaymentStatus,
  WashRecord,
  WashRecordItem,
} from '../types/domain';
import { getKarachiTime, getKarachiToday, getYearFromISODate } from '../utils/date';
import { AppError } from '../utils/errors';

export interface CreateWashItemInput {
  serviceId: EntityId;
  serviceNameSnapshot?: string;
  quantity: number;
  unitPricePaisa: Paisa;
}

export interface CreateWashInput {
  washDate?: ISODate;
  washTime?: string;
  customerId: EntityId;
  vehicleId?: EntityId | null;
  vehicleTypeId: EntityId;
  registrationSnapshot?: string | null;
  items: CreateWashItemInput[];
  discountPaisa?: Paisa;
  amountReceivedPaisa?: Paisa;
  paymentMethodId?: EntityId;
  cashAccountId?: EntityId;
  notes?: string | null;
  idempotencyKey?: string | null;
}

export interface CreateDailySummaryInput {
  summaryDate: ISODate;
  totalVehicles: number;
  totalRevenuePaisa: Paisa;
  cashReceivedPaisa: Paisa;
  bankReceivedPaisa: Paisa;
  otherReceivedPaisa: Paisa;
  outstandingPaisa: Paisa;
  overlapAcknowledged?: boolean;
  notes?: string | null;
  items?: Array<{
    vehicleTypeId: EntityId;
    serviceCategoryId?: EntityId | null;
    vehicleCount: number;
    revenuePaisa: Paisa;
  }>;
}

export class WashService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly washRepo: IWashRepository,
    private readonly dailySummaryRepo: IDailySummaryRepository,
    private readonly serviceRepo: IServiceRepository,
    private readonly sequenceRepo: ISequenceRepository,
    private readonly paymentRepo: IPaymentRepository,
    private readonly cashbookRepo: ICashbookRepository,
    private readonly creditRepo: ICreditRepository,
    private readonly auditRepo: IAuditLogRepository
  ) {}

  async createWash(input: CreateWashInput): Promise<{ wash: WashRecord; items: WashRecordItem[] }> {
    if (!input.items || input.items.length === 0) {
      throw new AppError('VALIDATION_ERROR', 'Please select at least one wash service.');
    }

    const discountPaisa = input.discountPaisa ?? 0;
    const amountReceivedPaisa = input.amountReceivedPaisa ?? 0;

    if (discountPaisa < 0) {
      throw new AppError('VALIDATION_ERROR', 'Discount cannot be negative.');
    }
    if (amountReceivedPaisa < 0) {
      throw new AppError('VALIDATION_ERROR', 'Amount received cannot be negative.');
    }

    const washDate = input.washDate ?? getKarachiToday();
    const washTime = input.washTime ?? getKarachiTime();
    const year = getYearFromISODate(washDate);

    return this.uow.runInTransaction(async (tx) => {
      if (input.idempotencyKey) {
        const existing = await this.washRepo.getByIdempotencyKey(input.idempotencyKey, tx);
        if (existing) {
          const existingItems = await this.washRepo.getItems(existing.id, tx);
          return { wash: existing, items: existingItems };
        }
      }

      const preparedItems: Array<Omit<WashRecordItem, 'id' | 'washRecordId' | 'createdAt'>> = [];
      let subtotalPaisa = 0;

      for (const item of input.items) {
        if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
          throw new AppError('VALIDATION_ERROR', 'Service quantity must be at least 1.');
        }
        if (!Number.isInteger(item.unitPricePaisa) || item.unitPricePaisa < 0) {
          throw new AppError('VALIDATION_ERROR', 'Service price cannot be negative.');
        }
        let serviceName = item.serviceNameSnapshot;
        if (!serviceName) {
          const srv = await this.serviceRepo.getServiceById(item.serviceId, tx);
          if (!srv) {
            throw new AppError('NOT_FOUND', 'One of the selected services no longer exists.');
          }
          serviceName = srv.name;
        }
        const lineTotalPaisa = item.quantity * item.unitPricePaisa;
        subtotalPaisa += lineTotalPaisa;
        preparedItems.push({
          serviceId: item.serviceId,
          serviceNameSnapshot: serviceName,
          quantity: item.quantity,
          unitPricePaisa: item.unitPricePaisa,
          lineTotalPaisa,
        });
      }

      if (discountPaisa > subtotalPaisa) {
        throw new AppError('VALIDATION_ERROR', 'Discount cannot exceed the subtotal.');
      }

      const grandTotalPaisa = subtotalPaisa - discountPaisa;
      if (amountReceivedPaisa > grandTotalPaisa) {
        throw new AppError(
          'OVERPAYMENT_ERROR',
          'Amount received cannot exceed the grand total due.'
        );
      }

      const paymentStatus: PaymentStatus =
        amountReceivedPaisa === 0
          ? grandTotalPaisa === 0
            ? 'paid'
            : 'unpaid'
          : amountReceivedPaisa === grandTotalPaisa
            ? 'paid'
            : 'partially_paid';

      const washNumber = await this.sequenceRepo.nextFormattedNumber('wash', 'WSH', year, tx);

      const created = await this.washRepo.create(
        {
          washNumber,
          washDate,
          washTime,
          customerId: input.customerId,
          vehicleId: input.vehicleId ?? null,
          vehicleTypeId: input.vehicleTypeId,
          registrationSnapshot: input.registrationSnapshot?.trim().toUpperCase() || null,
          subtotalPaisa,
          discountPaisa,
          grandTotalPaisa,
          paymentStatus,
          status: 'completed',
          cancelledAt: null,
          cancellationReason: null,
          notes: input.notes?.trim() || null,
          idempotencyKey: input.idempotencyKey ?? null,
        },
        preparedItems,
        tx
      );

      // Post wash charge to customer credit ledger (if grandTotal > 0)
      const creditAccountId = await this.creditRepo.ensureCreditAccount(input.customerId, tx);
      if (grandTotalPaisa > 0) {
        await this.creditRepo.appendTransaction(
          {
            creditAccountId,
            customerId: input.customerId,
            transactionDate: washDate,
            transactionType: 'charge',
            amountPaisa: grandTotalPaisa,
            signedAmountPaisa: grandTotalPaisa,
            sourceType: 'wash_record',
            sourceId: created.wash.id,
            notes: `Wash ${washNumber}`,
          },
          tx
        );
      }

      // If immediate payment received, record unified payment + allocation + cash movement + credit payment
      if (amountReceivedPaisa > 0) {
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
            paymentDate: washDate,
            direction: 'inflow',
            partyType: 'customer',
            partyId: input.customerId,
            amountPaisa: amountReceivedPaisa,
            paymentMethodId,
            cashAccountId,
            referenceNumber: washNumber,
            status: 'posted',
            reversedOfId: null,
            notes: `Payment for ${washNumber}`,
            idempotencyKey: input.idempotencyKey ? `${input.idempotencyKey}_pay` : null,
          },
          tx
        );

        await this.paymentRepo.createAllocation(
          {
            paymentId: payment.id,
            targetType: 'wash_record',
            targetId: created.wash.id,
            allocatedAmountPaisa: amountReceivedPaisa,
          },
          tx
        );

        await this.cashbookRepo.recordMovement(
          {
            movementDate: washDate,
            cashAccountId,
            movementType: 'inflow',
            amountPaisa: amountReceivedPaisa,
            signedPaisa: amountReceivedPaisa,
            sourceType: 'payment',
            sourceId: payment.id,
            description: `Wash payment ${washNumber}`,
          },
          tx
        );

        await this.creditRepo.appendTransaction(
          {
            creditAccountId,
            customerId: input.customerId,
            transactionDate: washDate,
            transactionType: 'payment',
            amountPaisa: amountReceivedPaisa,
            signedAmountPaisa: -amountReceivedPaisa,
            sourceType: 'payment',
            sourceId: payment.id,
            notes: `Payment ${receiptNumber} for ${washNumber}`,
          },
          tx
        );
      }

      await this.auditRepo.append(
        {
          entityType: 'wash_record',
          entityId: created.wash.id,
          action: 'created',
          summary: `Recorded wash ${washNumber} (total: ${grandTotalPaisa}, paid: ${amountReceivedPaisa})`,
          oldValuesJson: null,
          newValuesJson: JSON.stringify({
            washNumber,
            grandTotalPaisa,
            amountReceivedPaisa,
            paymentStatus,
          }),
        },
        tx
      );

      return created;
    });
  }

  async cancelWash(washId: EntityId, reason: string): Promise<void> {
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      throw new AppError('VALIDATION_ERROR', 'Please provide a reason for cancelling this wash.');
    }

    await this.uow.runInTransaction(async (tx) => {
      const wash = await this.washRepo.getById(washId, tx);
      if (!wash) {
        throw new AppError('NOT_FOUND', 'Wash record not found.');
      }
      if (wash.status === 'cancelled') {
        throw new AppError('CONFLICT', 'This wash has already been cancelled.');
      }

      const today = getKarachiToday();
      const creditAccountId = await this.creditRepo.ensureCreditAccount(wash.customerId, tx);

      // Reverse any posted payment allocations on this wash
      const allocations = await this.paymentRepo.getAllocationsByTarget('wash_record', washId, tx);
      for (const alloc of allocations) {
        const payment = await this.paymentRepo.getById(alloc.paymentId, tx);
        if (payment && payment.status === 'posted') {
          await this.paymentRepo.markReversed(payment.id, tx);
          await this.cashbookRepo.recordMovement(
            {
              movementDate: today,
              cashAccountId: payment.cashAccountId,
              movementType: 'outflow',
              amountPaisa: alloc.allocatedAmountPaisa,
              signedPaisa: -alloc.allocatedAmountPaisa,
              sourceType: 'reversal',
              sourceId: payment.id,
              description: `Reversal of payment ${payment.receiptNumber} (wash ${wash.washNumber} cancelled)`,
            },
            tx
          );
          await this.creditRepo.appendTransaction(
            {
              creditAccountId,
              customerId: wash.customerId,
              transactionDate: today,
              transactionType: 'reversal',
              amountPaisa: alloc.allocatedAmountPaisa,
              signedAmountPaisa: alloc.allocatedAmountPaisa,
              sourceType: 'wash_cancellation',
              sourceId: wash.id,
              notes: `Payment ${payment.receiptNumber} reversed due to wash cancellation`,
            },
            tx
          );
        }
      }

      // Reverse the original wash charge in customer credit ledger
      if (wash.grandTotalPaisa > 0) {
        await this.creditRepo.appendTransaction(
          {
            creditAccountId,
            customerId: wash.customerId,
            transactionDate: today,
            transactionType: 'reversal',
            amountPaisa: wash.grandTotalPaisa,
            signedAmountPaisa: -wash.grandTotalPaisa,
            sourceType: 'wash_cancellation',
            sourceId: wash.id,
            notes: `Cancelled wash ${wash.washNumber}: ${trimmedReason}`,
          },
          tx
        );
      }

      await this.washRepo.markCancelled(washId, trimmedReason, tx);

      await this.auditRepo.append(
        {
          entityType: 'wash_record',
          entityId: washId,
          action: 'cancelled',
          summary: `Cancelled wash ${wash.washNumber}: ${trimmedReason}`,
          oldValuesJson: JSON.stringify({ status: wash.status, paymentStatus: wash.paymentStatus }),
          newValuesJson: JSON.stringify({ status: 'cancelled', reason: trimmedReason }),
        },
        tx
      );
    });
  }

  async listWashes(filters?: WashFilter) {
    return this.washRepo.list(filters);
  }

  async getWashDetail(washId: EntityId) {
    const wash = await this.washRepo.getById(washId);
    if (!wash) return null;
    const [items, balance] = await Promise.all([
      this.washRepo.getItems(washId),
      this.washRepo.getBalance(washId),
    ]);
    return {
      wash,
      items,
      paidPaisa: balance?.paidPaisa ?? 0,
      outstandingPaisa: balance?.outstandingPaisa ?? 0,
    };
  }

  async checkDailySummaryOverlap(date: ISODate): Promise<{ existingIndividualWashCount: number }> {
    const count = await this.washRepo.countActiveByDate(date);
    return { existingIndividualWashCount: count };
  }

  async createDailySummary(input: CreateDailySummaryInput): Promise<DailySummary> {
    const sumBreakdown =
      input.cashReceivedPaisa +
      input.bankReceivedPaisa +
      input.otherReceivedPaisa +
      input.outstandingPaisa;

    if (sumBreakdown !== input.totalRevenuePaisa) {
      throw new AppError(
        'VALIDATION_ERROR',
        'Cash + Bank + Other + Outstanding must equal Total Revenue.'
      );
    }

    return this.uow.runInTransaction(async (tx) => {
      const individualCount = await this.washRepo.countActiveByDate(input.summaryDate, tx);
      if (individualCount > 0 && !input.overlapAcknowledged) {
        throw new AppError(
          'OVERLAP_REQUIRED',
          `There are already ${individualCount} individual wash record(s) on ${input.summaryDate}. Confirm that this summary only covers unrecorded washes to avoid double-counting.`
        );
      }

      const sourceMode: DailySummarySourceMode =
        individualCount > 0 ? 'supplemental_no_overlap' : 'aggregate_only';

      const created = await this.dailySummaryRepo.create(
        {
          summaryDate: input.summaryDate,
          sourceMode,
          totalVehicles: input.totalVehicles,
          totalRevenuePaisa: input.totalRevenuePaisa,
          cashReceivedPaisa: input.cashReceivedPaisa,
          bankReceivedPaisa: input.bankReceivedPaisa,
          otherReceivedPaisa: input.otherReceivedPaisa,
          outstandingPaisa: input.outstandingPaisa,
          overlapAcknowledged: individualCount > 0,
          status: 'posted',
          reversedOfId: null,
          notes: input.notes?.trim() || null,
        },
        (input.items ?? []).map((i) => ({
          vehicleTypeId: i.vehicleTypeId,
          serviceCategoryId: i.serviceCategoryId ?? null,
          vehicleCount: i.vehicleCount,
          revenuePaisa: i.revenuePaisa,
        })),
        tx
      );

      // Post received cash & bank amounts from aggregate summary to Cashbook
      if (input.cashReceivedPaisa > 0) {
        await this.cashbookRepo.recordMovement(
          {
            movementDate: input.summaryDate,
            cashAccountId: 'acct_cash_drawer',
            movementType: 'inflow',
            amountPaisa: input.cashReceivedPaisa,
            signedPaisa: input.cashReceivedPaisa,
            sourceType: 'daily_summary',
            sourceId: created.id,
            description: `Daily summary cash (${input.summaryDate})`,
          },
          tx
        );
      }

      const nonCash = input.bankReceivedPaisa + input.otherReceivedPaisa;
      if (nonCash > 0) {
        await this.cashbookRepo.recordMovement(
          {
            movementDate: input.summaryDate,
            cashAccountId: 'acct_bank_main',
            movementType: 'inflow',
            amountPaisa: nonCash,
            signedPaisa: nonCash,
            sourceType: 'daily_summary',
            sourceId: created.id,
            description: `Daily summary bank/other (${input.summaryDate})`,
          },
          tx
        );
      }

      await this.auditRepo.append(
        {
          entityType: 'daily_summary',
          entityId: created.id,
          action: 'created',
          summary: `Posted daily summary for ${input.summaryDate} (${sourceMode}, revenue: ${input.totalRevenuePaisa})`,
          oldValuesJson: null,
          newValuesJson: JSON.stringify({
            summaryDate: input.summaryDate,
            sourceMode,
            totalRevenuePaisa: input.totalRevenuePaisa,
          }),
        },
        tx
      );

      return created;
    });
  }

  async listDailySummaries(range: DateRangeFilter): Promise<DailySummary[]> {
    return this.dailySummaryRepo.listByDateRange(range);
  }
}
