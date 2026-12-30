import type { UnitOfWork } from '../database/migrations/types';
import type {
  IAuditLogRepository,
  ICashbookRepository,
  ICreditRepository,
  IInvoiceRepository,
  IPaymentRepository,
  ISequenceRepository,
  IWashRepository,
} from '../database/repositories/interfaces';
import type { EntityId, ISODate, Paisa, Payment } from '../types/domain';
import { getKarachiToday, getYearFromISODate } from '../utils/date';
import { AppError } from '../utils/errors';

export interface ReceiveCustomerPaymentInput {
  customerId: EntityId;
  amountPaisa: Paisa;
  paymentDate?: ISODate;
  paymentMethodId: EntityId;
  cashAccountId?: EntityId;
  referenceNumber?: string | null;
  notes?: string | null;
  /**
   * Optional explicit allocations to specific wash records.
   * If omitted, allocates oldest-unpaid-wash-first (FIFO) across the customer's unpaid washes.
   */
  allocations?: Array<{ washRecordId: EntityId; amountPaisa: Paisa }>;
  idempotencyKey?: string | null;
}

export class PaymentService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly paymentRepo: IPaymentRepository,
    private readonly washRepo: IWashRepository,
    private readonly invoiceRepo: IInvoiceRepository,
    private readonly cashbookRepo: ICashbookRepository,
    private readonly creditRepo: ICreditRepository,
    private readonly sequenceRepo: ISequenceRepository,
    private readonly auditRepo: IAuditLogRepository
  ) {}

  /**
   * Collects a customer payment (for a single wash or customer credit balance).
   * - Enforces zero over-allocation and zero overpayment.
   * - Posts ONE payment, ONE cash_movement, allocation rows, and ONE credit payment entry.
   * - Updates wash payment_status and linked invoice status.
   * - NEVER creates duplicate wash revenue.
   */
  async receiveCustomerPayment(input: ReceiveCustomerPaymentInput): Promise<Payment> {
    if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
      throw new AppError('VALIDATION_ERROR', 'Payment amount must be greater than zero.');
    }

    const paymentDate = input.paymentDate ?? getKarachiToday();
    const year = getYearFromISODate(paymentDate);

    return this.uow.runInTransaction(async (tx) => {
      if (input.idempotencyKey) {
        const existing = await this.paymentRepo.getByIdempotencyKey(input.idempotencyKey, tx);
        if (existing) return existing;
      }

      // Resolve target allocations
      let targetAllocations: Array<{ washRecordId: EntityId; amountPaisa: Paisa }> = [];

      if (input.allocations && input.allocations.length > 0) {
        const sumRequested = input.allocations.reduce((s, a) => s + a.amountPaisa, 0);
        if (sumRequested > input.amountPaisa) {
          throw new AppError(
            'OVERPAYMENT_ERROR',
            'Total allocated amount cannot exceed the payment amount.'
          );
        }
        targetAllocations = input.allocations;
      } else {
        // Auto-allocate FIFO across customer's unpaid/partially_paid washes
        const openWashes = await tx.getAllAsync<{
          wash_record_id: string;
          outstanding_paisa: number;
        }>(
          `SELECT wash_record_id, outstanding_paisa
           FROM v_wash_balances
           WHERE customer_id = ? AND status = 'completed' AND outstanding_paisa > 0
           ORDER BY wash_date ASC, wash_record_id ASC;`,
          [input.customerId]
        );

        let remainingToAllocate = input.amountPaisa;
        for (const ow of openWashes) {
          if (remainingToAllocate <= 0) break;
          const alloc = Math.min(remainingToAllocate, ow.outstanding_paisa);
          targetAllocations.push({ washRecordId: ow.wash_record_id, amountPaisa: alloc });
          remainingToAllocate -= alloc;
        }

        if (remainingToAllocate > 0) {
          throw new AppError(
            'OVERPAYMENT_ERROR',
            'Payment exceeds the customer’s total outstanding balance on open washes.'
          );
        }
      }

      // Validate every target wash has enough outstanding balance
      for (const alloc of targetAllocations) {
        if (alloc.amountPaisa <= 0) {
          throw new AppError('VALIDATION_ERROR', 'Allocation amount must be positive.');
        }
        const bal = await this.washRepo.getBalance(alloc.washRecordId, tx);
        if (!bal || bal.status !== 'completed') {
          throw new AppError('NOT_FOUND', 'Target wash record is not open for payment.');
        }
        if (alloc.amountPaisa > bal.outstandingPaisa) {
          throw new AppError(
            'OVERPAYMENT_ERROR',
            `Allocation for ${bal.washNumber} exceeds its remaining balance.`
          );
        }
      }

      const cashAccountId =
        input.cashAccountId ??
        (input.paymentMethodId === 'pm_cash' ? 'acct_cash_drawer' : 'acct_bank_main');

      const receiptNumber = await this.sequenceRepo.nextFormattedNumber('receipt', 'RCPT', year, tx);

      const payment = await this.paymentRepo.createPayment(
        {
          receiptNumber,
          paymentDate,
          direction: 'inflow',
          partyType: 'customer',
          partyId: input.customerId,
          amountPaisa: input.amountPaisa,
          paymentMethodId: input.paymentMethodId,
          cashAccountId,
          referenceNumber: input.referenceNumber?.trim() || null,
          status: 'posted',
          reversedOfId: null,
          notes: input.notes?.trim() || null,
          idempotencyKey: input.idempotencyKey ?? null,
        },
        tx
      );

      // Create allocations & update wash + invoice statuses
      for (const alloc of targetAllocations) {
        await this.paymentRepo.createAllocation(
          {
            paymentId: payment.id,
            targetType: 'wash_record',
            targetId: alloc.washRecordId,
            allocatedAmountPaisa: alloc.amountPaisa,
          },
          tx
        );

        const updatedBal = await this.washRepo.getBalance(alloc.washRecordId, tx);
        if (updatedBal) {
          const nextWashStatus =
            updatedBal.outstandingPaisa === 0
              ? 'paid'
              : updatedBal.paidPaisa > 0
                ? 'partially_paid'
                : 'unpaid';
          await this.washRepo.updatePaymentStatus(alloc.washRecordId, nextWashStatus, tx);

          const linkedInvoice = await this.invoiceRepo.getByWashId(alloc.washRecordId, tx);
          if (linkedInvoice && linkedInvoice.status !== 'cancelled') {
            const nextInvStatus =
              updatedBal.outstandingPaisa === 0
                ? 'paid'
                : updatedBal.paidPaisa > 0
                  ? 'partially_paid'
                  : 'issued';
            await this.invoiceRepo.updateStatus(linkedInvoice.id, nextInvStatus, tx);
            await this.invoiceRepo.appendEvent(
              {
                invoiceId: linkedInvoice.id,
                eventType: 'payment_receipt_generated',
                paymentId: payment.id,
                detailsJson: JSON.stringify({
                  receiptNumber,
                  allocatedPaisa: alloc.amountPaisa,
                  remainingAfterPaisa: updatedBal.outstandingPaisa,
                }),
              },
              tx
            );
          }
        }
      }

      // Cashbook inflow (single source of truth)
      await this.cashbookRepo.recordMovement(
        {
          movementDate: paymentDate,
          cashAccountId,
          movementType: 'inflow',
          amountPaisa: input.amountPaisa,
          signedPaisa: input.amountPaisa,
          sourceType: 'payment',
          sourceId: payment.id,
          description: `Customer payment ${receiptNumber}`,
        },
        tx
      );

      // Customer credit ledger reduction (NOT new revenue!)
      const creditAccountId = await this.creditRepo.ensureCreditAccount(input.customerId, tx);
      await this.creditRepo.appendTransaction(
        {
          creditAccountId,
          customerId: input.customerId,
          transactionDate: paymentDate,
          transactionType: 'payment',
          amountPaisa: input.amountPaisa,
          signedAmountPaisa: -input.amountPaisa,
          sourceType: 'payment',
          sourceId: payment.id,
          notes: `Payment ${receiptNumber}`,
        },
        tx
      );

      await this.auditRepo.append(
        {
          entityType: 'payment',
          entityId: payment.id,
          action: 'created',
          summary: `Collected customer payment ${receiptNumber} (${input.amountPaisa} paisa)`,
          oldValuesJson: null,
          newValuesJson: JSON.stringify({
            receiptNumber,
            customerId: input.customerId,
            amountPaisa: input.amountPaisa,
            allocations: targetAllocations,
          }),
        },
        tx
      );

      return payment;
    });
  }
}
