/**
 * WashPRO Repository Interfaces
 *
 * Every repository accepts an optional DatabaseExecutor (`tx`) so business services
 * can compose multi-repository writes inside a single atomic SQLite transaction.
 */

import type { DatabaseExecutor } from '../migrations/types';
import type {
  AppSettings,
  AttendanceRecord,
  AttendanceStatus,
  AuditLog,
  BackupHistoryRecord,
  BusinessSettings,
  CashAccount,
  CashMovement,
  CashReconciliation,
  CreditTransaction,
  Customer,
  DailySummary,
  DailySummaryItem,
  DateRangeFilter,
  Employee,
  EntityId,
  ExpenseRecord,
  IncomeRecord,
  InventoryItem,
  Invoice,
  InvoiceEvent,
  InvoiceItem,
  InvoiceStatus,
  ISODate,
  MilliUnit,
  Paisa,
  Payment,
  PaymentAllocation,
  PaymentAllocationTargetType,
  PaymentMethod,
  PaymentStatus,
  ProfitAndLossSummary,
  Purchase,
  PurchaseItem,
  SalaryPayment,
  SalaryRecord,
  ServiceCategory,
  StockMovement,
  Supplier,
  Vehicle,
  VehicleType,
  WashBalanceView,
  WashRecord,
  WashRecordItem,
  WashService,
} from '../../types/domain';

// =============================================================================
// 1. Settings, Sequences & Audit
// =============================================================================

export interface ISettingsRepository {
  getBusinessSettings(tx?: DatabaseExecutor): Promise<BusinessSettings>;
  updateBusinessSettings(
    patch: Partial<Omit<BusinessSettings, 'id' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<BusinessSettings>;
  getAppSettings(tx?: DatabaseExecutor): Promise<AppSettings>;
  updateAppSettings(
    patch: Partial<Omit<AppSettings, 'id' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<AppSettings>;
}

export interface ISequenceRepository {
  /**
   * Atomically increments and returns the next formatted document number, e.g. WPRO-2026-0001.
   * Must be called inside an active transaction.
   */
  nextFormattedNumber(
    seqKey: 'invoice' | 'wash' | 'receipt' | 'purchase' | 'customer',
    prefixOverride: string | undefined,
    year: number,
    tx: DatabaseExecutor
  ): Promise<string>;
}

export interface IAuditLogRepository {
  append(
    entry: Omit<AuditLog, 'id' | 'createdAt'>,
    tx?: DatabaseExecutor
  ): Promise<AuditLog>;
  listByEntity(entityType: string, entityId: EntityId, limit?: number): Promise<AuditLog[]>;
}

export interface IBackupHistoryRepository {
  record(
    entry: Omit<BackupHistoryRecord, 'id' | 'createdAt'>,
    tx?: DatabaseExecutor
  ): Promise<BackupHistoryRecord>;
  listRecent(limit?: number): Promise<BackupHistoryRecord[]>;
}

// =============================================================================
// 2. Services & Vehicle Types
// =============================================================================

export interface IServiceRepository {
  listCategories(activeOnly?: boolean): Promise<ServiceCategory[]>;
  listVehicleTypes(activeOnly?: boolean): Promise<VehicleType[]>;
  createVehicleType(name: string, sortOrder?: number, tx?: DatabaseExecutor): Promise<VehicleType>;
  listServices(filters?: { categoryId?: EntityId; vehicleTypeId?: EntityId; activeOnly?: boolean }): Promise<WashService[]>;
  getServiceById(id: EntityId, tx?: DatabaseExecutor): Promise<WashService | null>;
  createService(
    input: Omit<WashService, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<WashService>;
  updateService(
    id: EntityId,
    patch: Partial<Omit<WashService, 'id' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<WashService>;
}

// =============================================================================
// 3. Customers & Vehicles
// =============================================================================

export interface CustomerFinancialSummary {
  customerId: EntityId;
  totalWashes: number;
  totalEarnedPaisa: Paisa;
  totalPaidPaisa: Paisa;
  outstandingCreditPaisa: Paisa;
  isRegularCustomer: boolean;
}

export interface ICustomerRepository {
  getById(id: EntityId, tx?: DatabaseExecutor): Promise<Customer | null>;
  getWalkInCustomer(tx?: DatabaseExecutor): Promise<Customer>;
  search(query: string, includeInactive?: boolean): Promise<Customer[]>;
  create(
    input: Omit<Customer, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<Customer>;
  update(
    id: EntityId,
    patch: Partial<Omit<Customer, 'id' | 'customerNumber' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<Customer>;
  getFinancialSummary(customerId: EntityId, regularThreshold: number): Promise<CustomerFinancialSummary>;
}

export interface IVehicleRepository {
  getById(id: EntityId, tx?: DatabaseExecutor): Promise<Vehicle | null>;
  listByCustomer(customerId: EntityId, activeOnly?: boolean): Promise<Vehicle[]>;
  findByRegistration(registrationNumber: string): Promise<Vehicle[]>;
  create(
    input: Omit<Vehicle, 'id' | 'normalizedRegNumber' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<Vehicle>;
  update(
    id: EntityId,
    patch: Partial<Omit<Vehicle, 'id' | 'customerId' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<Vehicle>;
}

// =============================================================================
// 4. Wash Records & Daily Summaries
// =============================================================================

export interface WashFilter {
  startDate?: ISODate;
  endDate?: ISODate;
  customerId?: EntityId;
  vehicleTypeId?: EntityId;
  serviceId?: EntityId;
  paymentStatus?: PaymentStatus;
  searchRegistration?: string;
}

export interface IWashRepository {
  getById(id: EntityId, tx?: DatabaseExecutor): Promise<WashRecord | null>;
  getByIdempotencyKey(key: string, tx?: DatabaseExecutor): Promise<WashRecord | null>;
  getItems(washRecordId: EntityId, tx?: DatabaseExecutor): Promise<WashRecordItem[]>;
  getBalance(washRecordId: EntityId, tx?: DatabaseExecutor): Promise<WashBalanceView | null>;
  list(filters?: WashFilter): Promise<Array<WashRecord & { paidPaisa: Paisa; outstandingPaisa: Paisa }>>;
  countActiveByDate(date: ISODate, tx?: DatabaseExecutor): Promise<number>;
  create(
    wash: Omit<WashRecord, 'id' | 'createdAt' | 'updatedAt'>,
    items: Array<Omit<WashRecordItem, 'id' | 'washRecordId' | 'createdAt'>>,
    tx: DatabaseExecutor
  ): Promise<{ wash: WashRecord; items: WashRecordItem[] }>;
  updatePaymentStatus(id: EntityId, status: PaymentStatus, tx: DatabaseExecutor): Promise<void>;
  markCancelled(id: EntityId, reason: string, tx: DatabaseExecutor): Promise<void>;
}

export interface IDailySummaryRepository {
  getById(id: EntityId, tx?: DatabaseExecutor): Promise<DailySummary | null>;
  listByDateRange(range: DateRangeFilter): Promise<DailySummary[]>;
  getItems(summaryId: EntityId): Promise<DailySummaryItem[]>;
  create(
    summary: Omit<DailySummary, 'id' | 'createdAt' | 'updatedAt'>,
    items: Array<Omit<DailySummaryItem, 'id' | 'dailySummaryId'>>,
    tx: DatabaseExecutor
  ): Promise<DailySummary>;
  markReversed(id: EntityId, tx: DatabaseExecutor): Promise<void>;
}

// =============================================================================
// 5. Invoices & Billing
// =============================================================================

export interface IInvoiceRepository {
  getById(id: EntityId, tx?: DatabaseExecutor): Promise<Invoice | null>;
  getByWashId(washRecordId: EntityId, tx?: DatabaseExecutor): Promise<Invoice | null>;
  getItems(invoiceId: EntityId, tx?: DatabaseExecutor): Promise<InvoiceItem[]>;
  listEvents(invoiceId: EntityId): Promise<InvoiceEvent[]>;
  list(filters?: {
    startDate?: ISODate;
    endDate?: ISODate;
    status?: InvoiceStatus;
    search?: string;
  }): Promise<Invoice[]>;
  createSnapshot(
    invoice: Omit<Invoice, 'id' | 'createdAt' | 'updatedAt'>,
    items: Array<Omit<InvoiceItem, 'id' | 'invoiceId'>>,
    tx: DatabaseExecutor
  ): Promise<Invoice>;
  updateStatus(id: EntityId, status: InvoiceStatus, tx: DatabaseExecutor): Promise<void>;
  updatePdfMetadata(id: EntityId, pdfFileUri: string, tx?: DatabaseExecutor): Promise<void>;
  appendEvent(
    event: Omit<InvoiceEvent, 'id' | 'createdAt'>,
    tx?: DatabaseExecutor
  ): Promise<InvoiceEvent>;
}

// =============================================================================
// 6. Payments, Allocations, Cashbook, Income, Expenses & Credit
// =============================================================================

export interface IPaymentRepository {
  listPaymentMethods(activeOnly?: boolean): Promise<PaymentMethod[]>;
  getById(id: EntityId, tx?: DatabaseExecutor): Promise<Payment | null>;
  getByIdempotencyKey(key: string, tx?: DatabaseExecutor): Promise<Payment | null>;
  createPayment(
    payment: Omit<Payment, 'id' | 'createdAt' | 'updatedAt'>,
    tx: DatabaseExecutor
  ): Promise<Payment>;
  createAllocation(
    allocation: Omit<PaymentAllocation, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<PaymentAllocation>;
  getAllocationsByTarget(
    targetType: PaymentAllocationTargetType,
    targetId: EntityId,
    tx?: DatabaseExecutor
  ): Promise<PaymentAllocation[]>;
  getTotalAllocatedForPayment(paymentId: EntityId, tx: DatabaseExecutor): Promise<Paisa>;
  markReversed(id: EntityId, tx: DatabaseExecutor): Promise<void>;
}

export interface ICashbookRepository {
  listAccounts(activeOnly?: boolean): Promise<Array<CashAccount & { currentBalancePaisa: Paisa }>>;
  getAccountBalance(accountId: EntityId, tx?: DatabaseExecutor): Promise<Paisa>;
  recordMovement(
    movement: Omit<CashMovement, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<CashMovement>;
  listMovements(filters?: {
    cashAccountId?: EntityId;
    startDate?: ISODate;
    endDate?: ISODate;
  }): Promise<CashMovement[]>;
  recordReconciliation(
    rec: Omit<CashReconciliation, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<CashReconciliation>;
}

export interface IFinanceRecordsRepository {
  createIncome(
    input: Omit<IncomeRecord, 'id' | 'createdAt' | 'updatedAt'>,
    tx: DatabaseExecutor
  ): Promise<IncomeRecord>;
  listIncome(range: DateRangeFilter): Promise<IncomeRecord[]>;
  markIncomeReversed(id: EntityId, tx: DatabaseExecutor): Promise<void>;

  createExpense(
    input: Omit<ExpenseRecord, 'id' | 'createdAt' | 'updatedAt'>,
    tx: DatabaseExecutor
  ): Promise<ExpenseRecord>;
  listExpenses(filters?: DateRangeFilter & { categoryId?: EntityId }): Promise<ExpenseRecord[]>;
  markExpenseReversed(id: EntityId, tx: DatabaseExecutor): Promise<void>;
}

export interface ICreditRepository {
  ensureCreditAccount(customerId: EntityId, tx: DatabaseExecutor): Promise<EntityId>;
  getCustomerBalance(customerId: EntityId, tx?: DatabaseExecutor): Promise<Paisa>;
  appendTransaction(
    entry: Omit<CreditTransaction, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<CreditTransaction>;
  listCustomerTransactions(
    customerId: EntityId,
    range?: DateRangeFilter
  ): Promise<CreditTransaction[]>;
  listOutstandingCustomers(): Promise<Array<{ customer: Customer; outstandingPaisa: Paisa }>>;
}

// =============================================================================
// 7. Employees, Attendance & Salaries
// =============================================================================

export interface IEmployeeRepository {
  getById(id: EntityId, tx?: DatabaseExecutor): Promise<Employee | null>;
  list(activeOnly?: boolean): Promise<Employee[]>;
  create(
    input: Omit<Employee, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<Employee>;
  update(
    id: EntityId,
    patch: Partial<Omit<Employee, 'id' | 'createdAt' | 'updatedAt'>>,
    tx?: DatabaseExecutor
  ): Promise<Employee>;

  upsertAttendance(
    employeeId: EntityId,
    attendanceDate: ISODate,
    status: AttendanceStatus,
    notes: string | null,
    tx?: DatabaseExecutor
  ): Promise<AttendanceRecord>;
  listAttendanceByDate(date: ISODate): Promise<AttendanceRecord[]>;
  listAttendanceByMonth(employeeId: EntityId, year: number, month: number): Promise<AttendanceRecord[]>;

  getSalaryRecord(
    employeeId: EntityId,
    year: number,
    month: number,
    tx?: DatabaseExecutor
  ): Promise<SalaryRecord | null>;
  saveSalaryRecord(
    record: Omit<SalaryRecord, 'id' | 'createdAt' | 'updatedAt'>,
    tx: DatabaseExecutor
  ): Promise<SalaryRecord>;
  listUnreconciledAdvances(employeeId: EntityId, tx: DatabaseExecutor): Promise<SalaryPayment[]>;
  markAdvancesReconciled(
    advanceIds: EntityId[],
    salaryRecordId: EntityId,
    tx: DatabaseExecutor
  ): Promise<void>;
  recordSalaryPayment(
    entry: Omit<SalaryPayment, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<SalaryPayment>;
}

// =============================================================================
// 8. Inventory & Suppliers
// =============================================================================

export interface IInventoryRepository {
  listSuppliers(activeOnly?: boolean): Promise<Supplier[]>;
  createSupplier(
    input: Omit<Supplier, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<Supplier>;

  getItemById(id: EntityId, tx?: DatabaseExecutor): Promise<InventoryItem | null>;
  listItems(filters?: { categoryId?: EntityId; lowStockOnly?: boolean; activeOnly?: boolean }): Promise<InventoryItem[]>;
  createItem(
    input: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>,
    tx?: DatabaseExecutor
  ): Promise<InventoryItem>;
  updateItemStockAndCost(
    itemId: EntityId,
    newStockMilli: MilliUnit,
    newWeightedAvgCostPaisa: Paisa,
    tx: DatabaseExecutor
  ): Promise<void>;

  createPurchase(
    purchase: Omit<Purchase, 'id' | 'createdAt' | 'updatedAt'>,
    items: Array<Omit<PurchaseItem, 'id' | 'purchaseId'>>,
    tx: DatabaseExecutor
  ): Promise<Purchase>;
  recordStockMovement(
    movement: Omit<StockMovement, 'id' | 'createdAt'>,
    tx: DatabaseExecutor
  ): Promise<StockMovement>;
  listStockMovements(filters?: {
    inventoryItemId?: EntityId;
    startDate?: ISODate;
    endDate?: ISODate;
  }): Promise<StockMovement[]>;
}

// =============================================================================
// 9. Reporting Engine
// =============================================================================

export interface IReportingRepository {
  getProfitAndLoss(range: DateRangeFilter): Promise<ProfitAndLossSummary>;
  getTotalOutstandingCredit(): Promise<Paisa>;
  getLowStockCount(): Promise<number>;
  getActiveCounts(): Promise<{ customers: number; employees: number }>;
}
