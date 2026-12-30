import type { UnitOfWork } from '../database/migrations/types';
import type { EmployeeRepository } from '../database/repositories/employee.repository';
import type {
  IAuditLogRepository,
  ICashbookRepository,
  IPaymentRepository,
  ISequenceRepository,
} from '../database/repositories/interfaces';
import type {
  AttendanceStatus,
  Employee,
  EntityId,
  ISODate,
  Paisa,
  SalaryPayment,
  SalaryRecord,
  SalaryType,
} from '../types/domain';
import { getKarachiToday, getYearFromISODate } from '../utils/date';
import { AppError } from '../utils/errors';

export interface CreateEmployeeInput {
  fullName: string;
  phone?: string | null;
  address?: string | null;
  joiningDate?: ISODate;
  jobTitle?: string | null;
  salaryType: SalaryType;
  salaryAmountPaisa: Paisa;
  notes?: string | null;
}

export interface RecordAdvanceInput {
  employeeId: EntityId;
  amountPaisa: Paisa;
  paymentDate?: ISODate;
  paymentMethodId: EntityId;
  cashAccountId?: EntityId;
  notes?: string | null;
}

export interface PaySalaryInput {
  salaryRecordId: EntityId;
  amountPaisa: Paisa;
  paymentDate?: ISODate;
  paymentMethodId: EntityId;
  cashAccountId?: EntityId;
  notes?: string | null;
}

export class SalaryService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly employeeRepo: EmployeeRepository,
    private readonly paymentRepo: IPaymentRepository,
    private readonly cashbookRepo: ICashbookRepository,
    private readonly sequenceRepo: ISequenceRepository,
    private readonly auditRepo: IAuditLogRepository
  ) {}

  async createEmployee(input: CreateEmployeeInput): Promise<Employee> {
    if (!input.fullName.trim()) {
      throw new AppError('VALIDATION_ERROR', 'Employee full name is required.');
    }
    if (!Number.isInteger(input.salaryAmountPaisa) || input.salaryAmountPaisa < 0) {
      throw new AppError('VALIDATION_ERROR', 'Salary amount cannot be negative.');
    }
    return this.employeeRepo.create({
      fullName: input.fullName.trim(),
      phone: input.phone?.trim() || null,
      address: input.address?.trim() || null,
      joiningDate: input.joiningDate ?? getKarachiToday(),
      jobTitle: input.jobTitle?.trim() || null,
      salaryType: input.salaryType,
      salaryAmountPaisa: input.salaryAmountPaisa,
      status: 'active',
      notes: input.notes?.trim() || null,
    });
  }

  async listEmployees(activeOnly = false) {
    return this.employeeRepo.list(activeOnly);
  }

  async markAttendance(
    employeeId: EntityId,
    attendanceDate: ISODate,
    status: AttendanceStatus,
    notes: string | null = null
  ) {
    const emp = await this.employeeRepo.getById(employeeId);
    if (!emp) throw new AppError('NOT_FOUND', 'Employee not found.');
    return this.employeeRepo.upsertAttendance(employeeId, attendanceDate, status, notes);
  }

  async listAttendanceByDate(date: ISODate) {
    return this.employeeRepo.listAttendanceByDate(date);
  }

  /**
   * Records a salary advance.
   * Reduces Cash immediately in Cashbook, does NOT count as P&L expense.
   * Will be reconciled against net payable when monthly salary is generated.
   */
  async recordSalaryAdvance(input: RecordAdvanceInput): Promise<SalaryPayment> {
    if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
      throw new AppError('VALIDATION_ERROR', 'Advance amount must be greater than zero.');
    }
    const paymentDate = input.paymentDate ?? getKarachiToday();
    const year = getYearFromISODate(paymentDate);
    const cashAccountId =
      input.cashAccountId ??
      (input.paymentMethodId === 'pm_cash' ? 'acct_cash_drawer' : 'acct_bank_main');

    return this.uow.runInTransaction(async (tx) => {
      const emp = await this.employeeRepo.getById(input.employeeId, tx);
      if (!emp) throw new AppError('NOT_FOUND', 'Employee not found.');

      const receiptNumber = await this.sequenceRepo.nextFormattedNumber('receipt', 'RCPT', year, tx);
      const payment = await this.paymentRepo.createPayment(
        {
          receiptNumber,
          paymentDate,
          direction: 'outflow',
          partyType: 'employee',
          partyId: emp.id,
          amountPaisa: input.amountPaisa,
          paymentMethodId: input.paymentMethodId,
          cashAccountId,
          referenceNumber: null,
          status: 'posted',
          reversedOfId: null,
          notes: input.notes?.trim() || `Salary advance to ${emp.fullName}`,
          idempotencyKey: null,
        },
        tx
      );

      await this.paymentRepo.createAllocation(
        {
          paymentId: payment.id,
          targetType: 'salary_advance',
          targetId: emp.id,
          allocatedAmountPaisa: input.amountPaisa,
        },
        tx
      );

      await this.cashbookRepo.recordMovement(
        {
          movementDate: paymentDate,
          cashAccountId,
          movementType: 'outflow',
          amountPaisa: input.amountPaisa,
          signedPaisa: -input.amountPaisa,
          sourceType: 'payment',
          sourceId: payment.id,
          description: `Salary advance: ${emp.fullName}`,
        },
        tx
      );

      const sp = await this.employeeRepo.recordSalaryPayment(
        {
          employeeId: emp.id,
          salaryRecordId: null,
          paymentId: payment.id,
          paymentKind: 'advance',
          amountPaisa: input.amountPaisa,
          reconciledSalaryRecordId: null,
          notes: input.notes?.trim() || null,
        },
        tx
      );

      await this.auditRepo.append(
        {
          entityType: 'salary_advance',
          entityId: sp.id,
          action: 'created',
          summary: `Recorded advance of ${input.amountPaisa} paisa for ${emp.fullName}`,
          oldValuesJson: null,
          newValuesJson: JSON.stringify({ employeeId: emp.id, amountPaisa: input.amountPaisa }),
        },
        tx
      );

      return sp;
    });
  }

  /**
   * Generates & finalizes a monthly salary record for an employee, automatically reconciling
   * any unreconciled advances without double-counting them in P&L.
   */
  async generateMonthlySalary(
    employeeId: EntityId,
    year: number,
    month: number,
    otherDeductionsPaisa: Paisa = 0,
    notes: string | null = null
  ): Promise<SalaryRecord> {
    if (otherDeductionsPaisa < 0) {
      throw new AppError('VALIDATION_ERROR', 'Deductions cannot be negative.');
    }

    return this.uow.runInTransaction(async (tx) => {
      const emp = await this.employeeRepo.getById(employeeId, tx);
      if (!emp) throw new AppError('NOT_FOUND', 'Employee not found.');

      const existing = await this.employeeRepo.getSalaryRecord(employeeId, year, month, tx);
      if (existing) {
        throw new AppError(
          'CONFLICT',
          `Salary for ${emp.fullName} (${year}-${String(month).padStart(2, '0')}) is already generated.`
        );
      }

      const attendance = await this.employeeRepo.listAttendanceByMonth(employeeId, year, month);
      let daysPresent = 0;
      let daysHalf = 0;
      let daysLeave = 0;
      let daysAbsent = 0;
      for (const a of attendance) {
        if (a.status === 'present') daysPresent++;
        else if (a.status === 'half_day') daysHalf++;
        else if (a.status === 'leave') daysLeave++;
        else if (a.status === 'absent') daysAbsent++;
      }

      let earnedAmountPaisa: Paisa;
      if (emp.salaryType === 'daily') {
        earnedAmountPaisa = Math.round((daysPresent + daysHalf * 0.5) * emp.salaryAmountPaisa);
      } else {
        const absentDeduction = Math.round(((daysAbsent + daysHalf * 0.5) * emp.salaryAmountPaisa) / 30);
        earnedAmountPaisa = Math.max(0, emp.salaryAmountPaisa - absentDeduction);
      }

      const unreconciledAdvances = await this.employeeRepo.listUnreconciledAdvances(employeeId, tx);
      const maxDeductible = Math.max(0, earnedAmountPaisa - otherDeductionsPaisa);

      let advanceDeductedPaisa = 0;
      const reconciledIds: EntityId[] = [];
      for (const adv of unreconciledAdvances) {
        if (advanceDeductedPaisa + adv.amountPaisa <= maxDeductible) {
          advanceDeductedPaisa += adv.amountPaisa;
          reconciledIds.push(adv.id);
        }
      }

      const netPayablePaisa = Math.max(
        0,
        earnedAmountPaisa - advanceDeductedPaisa - otherDeductionsPaisa
      );

      const saved = await this.employeeRepo.saveSalaryRecord(
        {
          employeeId: emp.id,
          periodYear: year,
          periodMonth: month,
          salaryTypeSnapshot: emp.salaryType,
          baseRatePaisa: emp.salaryAmountPaisa,
          daysPresent,
          daysHalf,
          daysLeave,
          daysAbsent,
          earnedAmountPaisa,
          advanceDeductedPaisa,
          otherDeductionsPaisa,
          netPayablePaisa,
          status: netPayablePaisa === 0 ? 'paid' : 'finalized',
          notes,
        },
        tx
      );

      if (reconciledIds.length > 0) {
        await this.employeeRepo.markAdvancesReconciled(reconciledIds, saved.id, tx);
      }

      await this.auditRepo.append(
        {
          entityType: 'salary_record',
          entityId: saved.id,
          action: 'created',
          summary: `Generated ${year}-${String(month).padStart(2, '0')} salary for ${emp.fullName} (earned: ${earnedAmountPaisa}, advance deducted: ${advanceDeductedPaisa})`,
          oldValuesJson: null,
          newValuesJson: JSON.stringify({
            earnedAmountPaisa,
            advanceDeductedPaisa,
            netPayablePaisa,
          }),
        },
        tx
      );

      return saved;
    });
  }

  /**
   * Pays partial or full remaining net salary against a finalized salary record.
   */
  async paySalary(input: PaySalaryInput): Promise<SalaryPayment> {
    if (!Number.isInteger(input.amountPaisa) || input.amountPaisa <= 0) {
      throw new AppError('VALIDATION_ERROR', 'Salary payment amount must be greater than zero.');
    }

    const paymentDate = input.paymentDate ?? getKarachiToday();
    const year = getYearFromISODate(paymentDate);
    const cashAccountId =
      input.cashAccountId ??
      (input.paymentMethodId === 'pm_cash' ? 'acct_cash_drawer' : 'acct_bank_main');

    return this.uow.runInTransaction(async (tx) => {
      const sal = await this.employeeRepo.getSalaryRecordById(input.salaryRecordId, tx);
      if (!sal) throw new AppError('NOT_FOUND', 'Salary record not found.');

      const bal = await this.employeeRepo.getSalaryRemainingBalance(sal.id, tx);
      if (input.amountPaisa > bal.remainingPaisa) {
        throw new AppError(
          'OVERPAYMENT_ERROR',
          'Payment exceeds the remaining payable salary balance.'
        );
      }

      const emp = await this.employeeRepo.getById(sal.employeeId, tx);
      const receiptNumber = await this.sequenceRepo.nextFormattedNumber('receipt', 'RCPT', year, tx);

      const payment = await this.paymentRepo.createPayment(
        {
          receiptNumber,
          paymentDate,
          direction: 'outflow',
          partyType: 'employee',
          partyId: sal.employeeId,
          amountPaisa: input.amountPaisa,
          paymentMethodId: input.paymentMethodId,
          cashAccountId,
          referenceNumber: `${sal.periodYear}-${String(sal.periodMonth).padStart(2, '0')}`,
          status: 'posted',
          reversedOfId: null,
          notes: input.notes?.trim() || `Salary payment to ${emp?.fullName ?? 'Employee'}`,
          idempotencyKey: null,
        },
        tx
      );

      await this.paymentRepo.createAllocation(
        {
          paymentId: payment.id,
          targetType: 'salary_record',
          targetId: sal.id,
          allocatedAmountPaisa: input.amountPaisa,
        },
        tx
      );

      await this.cashbookRepo.recordMovement(
        {
          movementDate: paymentDate,
          cashAccountId,
          movementType: 'outflow',
          amountPaisa: input.amountPaisa,
          signedPaisa: -input.amountPaisa,
          sourceType: 'payment',
          sourceId: payment.id,
          description: `Salary payout: ${emp?.fullName ?? 'Employee'}`,
        },
        tx
      );

      const sp = await this.employeeRepo.recordSalaryPayment(
        {
          employeeId: sal.employeeId,
          salaryRecordId: sal.id,
          paymentId: payment.id,
          paymentKind: 'salary',
          amountPaisa: input.amountPaisa,
          reconciledSalaryRecordId: null,
          notes: input.notes?.trim() || null,
        },
        tx
      );

      const newRemaining = bal.remainingPaisa - input.amountPaisa;
      await this.employeeRepo.updateSalaryStatus(
        sal.id,
        newRemaining === 0 ? 'paid' : 'partially_paid',
        tx
      );

      return sp;
    });
  }

  async listSalaryRecords(filters?: { employeeId?: EntityId; year?: number; month?: number }) {
    return this.employeeRepo.listSalaryRecords(filters);
  }
}
