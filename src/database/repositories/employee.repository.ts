import type { DatabaseExecutor } from '../migrations/types';
import type { IEmployeeRepository } from './interfaces';
import type {
  AttendanceRecord,
  AttendanceStatus,
  Employee,
  EntityId,
  ISODate,
  Paisa,
  SalaryPayment,
  SalaryRecord,
  SalaryRecordStatus,
} from '../../types/domain';
import { getNowISO } from '../../utils/date';
import { generateId } from '../../utils/id';

interface EmployeeRow {
  id: string;
  full_name: string;
  phone: string | null;
  address: string | null;
  joining_date: string;
  job_title: string | null;
  salary_type: 'monthly' | 'daily';
  salary_amount_paisa: number;
  status: 'active' | 'inactive' | 'terminated';
  notes: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

interface AttendanceRow {
  id: string;
  employee_id: string;
  attendance_date: string;
  status: AttendanceStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SalaryRecordRow {
  id: string;
  employee_id: string;
  period_year: number;
  period_month: number;
  salary_type_snapshot: 'monthly' | 'daily';
  base_rate_paisa: number;
  days_present: number;
  days_half: number;
  days_leave: number;
  days_absent: number;
  earned_amount_paisa: number;
  advance_deducted_paisa: number;
  other_deductions_paisa: number;
  net_payable_paisa: number;
  status: SalaryRecordStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface SalaryPaymentRow {
  id: string;
  employee_id: string;
  salary_record_id: string | null;
  payment_id: string;
  payment_kind: 'salary' | 'advance';
  amount_paisa: number;
  reconciled_salary_record_id: string | null;
  notes: string | null;
  created_at: string;
}

function mapEmployee(r: EmployeeRow): Employee {
  return {
    id: r.id,
    fullName: r.full_name,
    phone: r.phone,
    address: r.address,
    joiningDate: r.joining_date,
    jobTitle: r.job_title,
    salaryType: r.salary_type,
    salaryAmountPaisa: r.salary_amount_paisa,
    status: r.status,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
    deletedAt: r.deleted_at,
  };
}

function mapAttendance(r: AttendanceRow): AttendanceRecord {
  return {
    id: r.id,
    employeeId: r.employee_id,
    attendanceDate: r.attendance_date,
    status: r.status,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapSalaryRecord(r: SalaryRecordRow): SalaryRecord {
  return {
    id: r.id,
    employeeId: r.employee_id,
    periodYear: r.period_year,
    periodMonth: r.period_month,
    salaryTypeSnapshot: r.salary_type_snapshot,
    baseRatePaisa: r.base_rate_paisa,
    daysPresent: r.days_present,
    daysHalf: r.days_half,
    daysLeave: r.days_leave,
    daysAbsent: r.days_absent,
    earnedAmountPaisa: r.earned_amount_paisa,
    advanceDeductedPaisa: r.advance_deducted_paisa,
    otherDeductionsPaisa: r.other_deductions_paisa,
    netPayablePaisa: r.net_payable_paisa,
    status: r.status,
    notes: r.notes,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

function mapSalaryPayment(r: SalaryPaymentRow): SalaryPayment {
  return {
    id: r.id,
    employeeId: r.employee_id,
    salaryRecordId: r.salary_record_id,
    paymentId: r.payment_id,
    paymentKind: r.payment_kind,
    amountPaisa: r.amount_paisa,
    reconciledSalaryRecordId: r.reconciled_salary_record_id,
    notes: r.notes,
    createdAt: r.created_at,
  };
}

export class EmployeeRepository implements IEmployeeRepository {
  constructor(private readonly db: DatabaseExecutor) {}

  async getById(id: EntityId, tx?: DatabaseExecutor): Promise<Employee | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<EmployeeRow>(
      'SELECT * FROM employees WHERE id = ? AND deleted_at IS NULL;',
      [id]
    );
    return row ? mapEmployee(row) : null;
  }

  async list(activeOnly = false): Promise<Employee[]> {
    const clause = activeOnly ? "AND status = 'active'" : '';
    const rows = await this.db.getAllAsync<EmployeeRow>(
      `SELECT * FROM employees WHERE deleted_at IS NULL ${clause} ORDER BY full_name ASC;`
    );
    return rows.map(mapEmployee);
  }

  async create(
    input: Omit<Employee, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<Employee> {
    const exec = tx ?? this.db;
    const id = generateId('emp');
    const now = getNowISO();
    await exec.runAsync(
      `INSERT INTO employees (
        id, full_name, phone, address, joining_date, job_title,
        salary_type, salary_amount_paisa, status, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        input.fullName.trim(),
        input.phone?.trim() || null,
        input.address?.trim() || null,
        input.joiningDate,
        input.jobTitle?.trim() || null,
        input.salaryType,
        input.salaryAmountPaisa,
        input.status,
        input.notes?.trim() || null,
        now,
        now,
      ]
    );
    const created = await this.getById(id, exec);
    if (!created) throw new Error('Failed to read created employee.');
    return created;
  }

  async update(
    id: EntityId,
    patch: Partial<Omit<Employee, 'id' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<Employee> {
    const exec = tx ?? this.db;
    const current = await this.getById(id, exec);
    if (!current) throw new Error(`Employee not found: ${id}`);
    const now = getNowISO();
    await exec.runAsync(
      `UPDATE employees SET
        full_name = ?, phone = ?, address = ?, joining_date = ?, job_title = ?,
        salary_type = ?, salary_amount_paisa = ?, status = ?, notes = ?, deleted_at = ?, updated_at = ?
      WHERE id = ?;`,
      [
        patch.fullName !== undefined ? patch.fullName.trim() : current.fullName,
        patch.phone !== undefined ? patch.phone?.trim() || null : current.phone,
        patch.address !== undefined ? patch.address?.trim() || null : current.address,
        patch.joiningDate ?? current.joiningDate,
        patch.jobTitle !== undefined ? patch.jobTitle?.trim() || null : current.jobTitle,
        patch.salaryType ?? current.salaryType,
        patch.salaryAmountPaisa ?? current.salaryAmountPaisa,
        patch.status ?? current.status,
        patch.notes !== undefined ? patch.notes?.trim() || null : current.notes,
        patch.deletedAt !== undefined ? patch.deletedAt : current.deletedAt,
        now,
        id,
      ]
    );
    const updated = await this.getById(id, exec);
    if (!updated) throw new Error('Failed to read updated employee.');
    return updated;
  }

  async upsertAttendance(
    employeeId: EntityId,
    attendanceDate: ISODate,
    status: AttendanceStatus,
    notes: string | null,
    tx?: DatabaseExecutor
  ): Promise<AttendanceRecord> {
    const exec = tx ?? this.db;
    const now = getNowISO();
    const existing = await exec.getFirstAsync<AttendanceRow>(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND attendance_date = ?;',
      [employeeId, attendanceDate]
    );
    if (existing) {
      await exec.runAsync(
        'UPDATE attendance_records SET status = ?, notes = ?, updated_at = ? WHERE id = ?;',
        [status, notes, now, existing.id]
      );
      return {
        ...mapAttendance(existing),
        status,
        notes,
        updatedAt: now,
      };
    }

    const id = generateId('att');
    await exec.runAsync(
      `INSERT INTO attendance_records (id, employee_id, attendance_date, status, notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [id, employeeId, attendanceDate, status, notes, now, now]
    );
    return {
      id,
      employeeId,
      attendanceDate,
      status,
      notes,
      createdAt: now,
      updatedAt: now,
    };
  }

  async listAttendanceByDate(date: ISODate): Promise<AttendanceRecord[]> {
    const rows = await this.db.getAllAsync<AttendanceRow>(
      'SELECT * FROM attendance_records WHERE attendance_date = ?;',
      [date]
    );
    return rows.map(mapAttendance);
  }

  async listAttendanceByMonth(
    employeeId: EntityId,
    year: number,
    month: number
  ): Promise<AttendanceRecord[]> {
    const prefix = `${year}-${String(month).padStart(2, '0')}-%`;
    const rows = await this.db.getAllAsync<AttendanceRow>(
      'SELECT * FROM attendance_records WHERE employee_id = ? AND attendance_date LIKE ? ORDER BY attendance_date ASC;',
      [employeeId, prefix]
    );
    return rows.map(mapAttendance);
  }

  async getSalaryRecordById(id: EntityId, tx?: DatabaseExecutor): Promise<SalaryRecord | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<SalaryRecordRow>(
      'SELECT * FROM salary_records WHERE id = ?;',
      [id]
    );
    return row ? mapSalaryRecord(row) : null;
  }

  async getSalaryRecord(
    employeeId: EntityId,
    year: number,
    month: number,
    tx?: DatabaseExecutor
  ): Promise<SalaryRecord | null> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<SalaryRecordRow>(
      'SELECT * FROM salary_records WHERE employee_id = ? AND period_year = ? AND period_month = ?;',
      [employeeId, year, month]
    );
    return row ? mapSalaryRecord(row) : null;
  }

  async listSalaryRecords(filters?: {
    employeeId?: EntityId;
    year?: number;
    month?: number;
  }): Promise<Array<SalaryRecord & { paidPaisa: Paisa; remainingPaisa: Paisa }>> {
    const conditions: string[] = ['1 = 1'];
    const params: Array<string | number> = [];
    if (filters?.employeeId) {
      conditions.push('sr.employee_id = ?');
      params.push(filters.employeeId);
    }
    if (filters?.year) {
      conditions.push('sr.period_year = ?');
      params.push(filters.year);
    }
    if (filters?.month) {
      conditions.push('sr.period_month = ?');
      params.push(filters.month);
    }

    const rows = await this.db.getAllAsync<
      SalaryRecordRow & { paid_paisa: number; remaining_paisa: number }
    >(
      `SELECT sr.*, vb.paid_paisa, vb.remaining_paisa
       FROM salary_records sr
       JOIN v_salary_balances vb ON vb.salary_record_id = sr.id
       WHERE ${conditions.join(' AND ')}
       ORDER BY sr.period_year DESC, sr.period_month DESC, sr.created_at DESC;`,
      params
    );

    return rows.map((r) => ({
      ...mapSalaryRecord(r),
      paidPaisa: r.paid_paisa,
      remainingPaisa: r.remaining_paisa,
    }));
  }

  async getSalaryRemainingBalance(
    salaryRecordId: EntityId,
    tx?: DatabaseExecutor
  ): Promise<{ paidPaisa: Paisa; remainingPaisa: Paisa }> {
    const exec = tx ?? this.db;
    const row = await exec.getFirstAsync<{ paid_paisa: number; remaining_paisa: number }>(
      'SELECT paid_paisa, remaining_paisa FROM v_salary_balances WHERE salary_record_id = ?;',
      [salaryRecordId]
    );
    return {
      paidPaisa: row?.paid_paisa ?? 0,
      remainingPaisa: row?.remaining_paisa ?? 0,
    };
  }

  async saveSalaryRecord(
    record: Omit<SalaryRecord, 'id' | 'createdAt' | 'updatedAt'>,
    tx: DatabaseExecutor
  ): Promise<SalaryRecord> {
    const id = generateId('sal');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO salary_records (
        id, employee_id, period_year, period_month, salary_type_snapshot, base_rate_paisa,
        days_present, days_half, days_leave, days_absent, earned_amount_paisa,
        advance_deducted_paisa, other_deductions_paisa, net_payable_paisa, status,
        notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        record.employeeId,
        record.periodYear,
        record.periodMonth,
        record.salaryTypeSnapshot,
        record.baseRatePaisa,
        record.daysPresent,
        record.daysHalf,
        record.daysLeave,
        record.daysAbsent,
        record.earnedAmountPaisa,
        record.advanceDeductedPaisa,
        record.otherDeductionsPaisa,
        record.netPayablePaisa,
        record.status,
        record.notes,
        now,
        now,
      ]
    );
    return { ...record, id, createdAt: now, updatedAt: now };
  }

  async updateSalaryStatus(
    id: EntityId,
    status: SalaryRecordStatus,
    tx: DatabaseExecutor
  ): Promise<void> {
    await tx.runAsync('UPDATE salary_records SET status = ?, updated_at = ? WHERE id = ?;', [
      status,
      getNowISO(),
      id,
    ]);
  }

  async listUnreconciledAdvances(
    employeeId: EntityId,
    tx?: DatabaseExecutor
  ): Promise<SalaryPayment[]> {
    const exec = tx ?? this.db;
    const rows = await exec.getAllAsync<SalaryPaymentRow>(
      `SELECT sp.* FROM salary_payments sp
       JOIN payments p ON p.id = sp.payment_id
       WHERE sp.employee_id = ? AND sp.payment_kind = 'advance'
         AND sp.reconciled_salary_record_id IS NULL AND p.status = 'posted'
       ORDER BY sp.created_at ASC;`,
      [employeeId]
    );
    return rows.map(mapSalaryPayment);
  }

  async markAdvancesReconciled(
    advanceIds: EntityId[],
    salaryRecordId: EntityId,
    tx: DatabaseExecutor
  ): Promise<void> {
    for (const advId of advanceIds) {
      await tx.runAsync(
        'UPDATE salary_payments SET reconciled_salary_record_id = ? WHERE id = ?;',
        [salaryRecordId, advId]
      );
    }
  }

  async recordSalaryPayment(
    entry: Omit<SalaryPayment, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<SalaryPayment> {
    const id = generateId('spay');
    const now = getNowISO();
    await tx.runAsync(
      `INSERT INTO salary_payments (
        id, employee_id, salary_record_id, payment_id, payment_kind,
        amount_paisa, reconciled_salary_record_id, notes, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        entry.employeeId,
        entry.salaryRecordId,
        entry.paymentId,
        entry.paymentKind,
        entry.amountPaisa,
        entry.reconciledSalaryRecordId,
        entry.notes,
        now,
      ]
    );
    return { ...entry, id, createdAt: now };
  }
}
