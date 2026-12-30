/**
 * WashPRO Core Domain Types
 *
 * Monetary values are strictly integer minor units (PKR paisa: Rs. 1,000.50 = 100050).
 * Inventory quantities are strictly integer milli-units (1.000 unit = 1000).
 */

export type Paisa = number;
export type MilliUnit = number;
export type ISODate = string;      // YYYY-MM-DD (Asia/Karachi)
export type ISOTimestamp = string; // YYYY-MM-DDTHH:MM:SS.SSSZ
export type EntityId = string;

export type ThemeMode = 'light' | 'dark' | 'system';
export type DateFormatOption = 'DD/MM/YYYY' | 'YYYY-MM-DD' | 'DD MMM YYYY';
export type RecordStatus = 'active' | 'inactive';
export type PostedStatus = 'posted' | 'reversed';
export type WashStatus = 'completed' | 'cancelled';
export type PaymentStatus = 'paid' | 'partially_paid' | 'unpaid' | 'cancelled';
export type InvoiceStatus = 'issued' | 'partially_paid' | 'paid' | 'cancelled' | 'adjusted';
export type PaymentDirection = 'inflow' | 'outflow';
export type PaymentPartyType = 'customer' | 'supplier' | 'employee' | 'other';
export type PaymentAllocationTargetType = 'wash_record' | 'purchase' | 'salary_record' | 'salary_advance';
export type PaymentMethodType = 'cash' | 'bank' | 'mobile_wallet' | 'other';
export type CashAccountType = 'cash' | 'bank' | 'mobile_wallet';
export type CashMovementType =
  | 'inflow'
  | 'outflow'
  | 'transfer_in'
  | 'transfer_out'
  | 'opening_adjustment'
  | 'reconciliation_adjustment';
export type CashMovementSourceType =
  | 'payment'
  | 'income_record'
  | 'expense_record'
  | 'daily_summary'
  | 'account_transfer'
  | 'cash_reconciliation'
  | 'reversal';
export type DailySummarySourceMode = 'aggregate_only' | 'supplemental_no_overlap';
export type CreditTransactionType =
  | 'charge'
  | 'payment'
  | 'adjustment_credit'
  | 'adjustment_debit'
  | 'reversal';
export type CreditSourceType =
  | 'wash_record'
  | 'payment'
  | 'manual_adjustment'
  | 'wash_cancellation';
export type SalaryType = 'monthly' | 'daily';
export type EmploymentStatus = 'active' | 'inactive' | 'terminated';
export type AttendanceStatus = 'present' | 'absent' | 'half_day' | 'leave';
export type SalaryRecordStatus = 'draft' | 'finalized' | 'partially_paid' | 'paid';
export type SalaryPaymentKind = 'salary' | 'advance';
export type StockMovementType =
  | 'purchase'
  | 'consumption'
  | 'return'
  | 'adjustment_in'
  | 'adjustment_out';
export type InvoiceEventType =
  | 'created'
  | 'pdf_generated'
  | 'pdf_regenerated'
  | 'shared'
  | 'printed'
  | 'payment_receipt_generated'
  | 'cancelled'
  | 'adjusted';

// =============================================================================
// Settings & System
// =============================================================================

export interface BusinessSettings {
  id: 1;
  businessName: string;
  ownerName: string;
  logoUri: string | null;
  phone: string;
  whatsappNumber: string;
  address: string;
  currencyCode: string;
  currencySymbol: string;
  timezone: string;
  invoicePrefix: string;
  invoiceFooter: string;
  defaultInvoiceAutoGenerate: boolean;
  regularCustomerWashThreshold: number;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface AppSettings {
  id: 1;
  themeMode: ThemeMode;
  dateFormat: DateFormatOption;
  currencyShowDecimals: boolean;
  pinEnabled: boolean;
  pinSalt: string | null;
  pinHash: string | null;
  lastBackupAt: ISOTimestamp | null;
  demoDataSeeded: boolean;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface AuditLog {
  id: EntityId;
  entityType: string;
  entityId: EntityId;
  action: string;
  summary: string | null;
  oldValuesJson: string | null;
  newValuesJson: string | null;
  createdAt: ISOTimestamp;
}

export interface BackupHistoryRecord {
  id: EntityId;
  fileName: string;
  fileUri: string | null;
  fileSizeBytes: number | null;
  backupVersion: number;
  schemaVersion: number;
  direction: 'export' | 'import';
  status: 'completed' | 'failed' | 'restored';
  checksum: string | null;
  notes: string | null;
  createdAt: ISOTimestamp;
}

// =============================================================================
// Services & Vehicle Types
// =============================================================================

export interface ServiceCategory {
  id: EntityId;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface VehicleType {
  id: EntityId;
  name: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface WashService {
  id: EntityId;
  categoryId: EntityId;
  name: string;
  description: string | null;
  defaultPricePaisa: Paisa;
  isActive: boolean;
  applicableVehicleTypeIds?: EntityId[];
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
  deletedAt: ISOTimestamp | null;
}

// =============================================================================
// Customers & Vehicles
// =============================================================================

export interface Customer {
  id: EntityId;
  customerNumber: string;
  fullName: string;
  phone: string | null;
  whatsappNumber: string | null;
  alternatePhone: string | null;
  address: string | null;
  notes: string | null;
  isWalkIn: boolean;
  status: RecordStatus;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
  deletedAt: ISOTimestamp | null;
}

export interface Vehicle {
  id: EntityId;
  customerId: EntityId;
  registrationNumber: string;
  normalizedRegNumber: string;
  vehicleTypeId: EntityId;
  make: string | null;
  model: string | null;
  color: string | null;
  notes: string | null;
  isActive: boolean;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
  deletedAt: ISOTimestamp | null;
}

// =============================================================================
// Wash Management & Daily Summaries
// =============================================================================

export interface WashRecord {
  id: EntityId;
  washNumber: string;
  washDate: ISODate;
  washTime: string;
  customerId: EntityId;
  vehicleId: EntityId | null;
  vehicleTypeId: EntityId;
  registrationSnapshot: string | null;
  subtotalPaisa: Paisa;
  discountPaisa: Paisa;
  grandTotalPaisa: Paisa;
  paymentStatus: PaymentStatus;
  status: WashStatus;
  cancelledAt: ISOTimestamp | null;
  cancellationReason: string | null;
  notes: string | null;
  idempotencyKey: string | null;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface WashRecordItem {
  id: EntityId;
  washRecordId: EntityId;
  serviceId: EntityId;
  serviceNameSnapshot: string;
  quantity: number;
  unitPricePaisa: Paisa;
  lineTotalPaisa: Paisa;
  createdAt: ISOTimestamp;
}

export interface WashBalanceView {
  washRecordId: EntityId;
  washNumber: string;
  washDate: ISODate;
  customerId: EntityId;
  status: WashStatus;
  grandTotalPaisa: Paisa;
  paidPaisa: Paisa;
  outstandingPaisa: Paisa;
}

export interface DailySummary {
  id: EntityId;
  summaryDate: ISODate;
  sourceMode: DailySummarySourceMode;
  totalVehicles: number;
  totalRevenuePaisa: Paisa;
  cashReceivedPaisa: Paisa;
  bankReceivedPaisa: Paisa;
  otherReceivedPaisa: Paisa;
  outstandingPaisa: Paisa;
  overlapAcknowledged: boolean;
  status: PostedStatus;
  reversedOfId: EntityId | null;
  notes: string | null;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface DailySummaryItem {
  id: EntityId;
  dailySummaryId: EntityId;
  vehicleTypeId: EntityId;
  serviceCategoryId: EntityId | null;
  vehicleCount: number;
  revenuePaisa: Paisa;
}

// =============================================================================
// Billing & Invoices
// =============================================================================

export interface Invoice {
  id: EntityId;
  invoiceNumber: string;
  washRecordId: EntityId;
  issueDate: ISODate;
  status: InvoiceStatus;
  businessNameSnapshot: string;
  businessPhoneSnapshot: string | null;
  businessAddressSnapshot: string | null;
  businessLogoSnapshot: string | null;
  invoiceFooterSnapshot: string | null;
  customerId: EntityId;
  customerNameSnapshot: string;
  customerPhoneSnapshot: string | null;
  vehicleRegistrationSnapshot: string | null;
  vehicleTypeSnapshot: string | null;
  subtotalPaisa: Paisa;
  discountPaisa: Paisa;
  grandTotalPaisa: Paisa;
  initialPaidPaisa: Paisa;
  initialBalancePaisa: Paisa;
  initialPaymentMethodSnapshot: string | null;
  pdfFileUri: string | null;
  pdfGeneratedAt: ISOTimestamp | null;
  cancelledAt: ISOTimestamp | null;
  cancellationReason: string | null;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface InvoiceItem {
  id: EntityId;
  invoiceId: EntityId;
  serviceId: EntityId | null;
  descriptionSnapshot: string;
  quantity: number;
  unitPricePaisa: Paisa;
  lineTotalPaisa: Paisa;
  sortOrder: number;
}

export interface InvoiceEvent {
  id: EntityId;
  invoiceId: EntityId;
  eventType: InvoiceEventType;
  paymentId: EntityId | null;
  detailsJson: string | null;
  createdAt: ISOTimestamp;
}

// =============================================================================
// Financial Management
// =============================================================================

export interface CashAccount {
  id: EntityId;
  name: string;
  accountType: CashAccountType;
  openingBalancePaisa: Paisa;
  openingBalanceDate: ISODate;
  isDefault: boolean;
  isActive: boolean;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface PaymentMethod {
  id: EntityId;
  name: string;
  methodType: PaymentMethodType;
  defaultCashAccountId: EntityId | null;
  isActive: boolean;
  sortOrder: number;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface Payment {
  id: EntityId;
  receiptNumber: string;
  paymentDate: ISODate;
  direction: PaymentDirection;
  partyType: PaymentPartyType;
  partyId: EntityId | null;
  amountPaisa: Paisa;
  paymentMethodId: EntityId;
  cashAccountId: EntityId;
  referenceNumber: string | null;
  status: PostedStatus;
  reversedOfId: EntityId | null;
  notes: string | null;
  idempotencyKey: string | null;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface PaymentAllocation {
  id: EntityId;
  paymentId: EntityId;
  targetType: PaymentAllocationTargetType;
  targetId: EntityId;
  allocatedAmountPaisa: Paisa;
  createdAt: ISOTimestamp;
}

export interface CashMovement {
  id: EntityId;
  movementDate: ISODate;
  cashAccountId: EntityId;
  movementType: CashMovementType;
  amountPaisa: Paisa;
  signedPaisa: Paisa;
  sourceType: CashMovementSourceType;
  sourceId: EntityId;
  description: string | null;
  createdAt: ISOTimestamp;
}

export interface CashReconciliation {
  id: EntityId;
  cashAccountId: EntityId;
  reconciliationDate: ISODate;
  expectedBalancePaisa: Paisa;
  physicalCountPaisa: Paisa;
  variancePaisa: Paisa;
  adjustmentPosted: boolean;
  notes: string | null;
  createdAt: ISOTimestamp;
}

export interface IncomeRecord {
  id: EntityId;
  incomeDate: ISODate;
  categoryId: EntityId;
  description: string;
  amountPaisa: Paisa;
  paymentMethodId: EntityId;
  cashAccountId: EntityId;
  status: PostedStatus;
  reversedOfId: EntityId | null;
  notes: string | null;
  idempotencyKey: string | null;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface ExpenseRecord {
  id: EntityId;
  expenseDate: ISODate;
  categoryId: EntityId;
  supplierId: EntityId | null;
  description: string;
  amountPaisa: Paisa;
  paymentMethodId: EntityId;
  cashAccountId: EntityId;
  status: PostedStatus;
  reversedOfId: EntityId | null;
  notes: string | null;
  idempotencyKey: string | null;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface CreditTransaction {
  id: EntityId;
  creditAccountId: EntityId;
  customerId: EntityId;
  transactionDate: ISODate;
  transactionType: CreditTransactionType;
  amountPaisa: Paisa;
  signedAmountPaisa: Paisa;
  sourceType: CreditSourceType;
  sourceId: EntityId;
  notes: string | null;
  createdAt: ISOTimestamp;
}

// =============================================================================
// Employees, Attendance & Salaries
// =============================================================================

export interface Employee {
  id: EntityId;
  fullName: string;
  phone: string | null;
  address: string | null;
  joiningDate: ISODate;
  jobTitle: string | null;
  salaryType: SalaryType;
  salaryAmountPaisa: Paisa;
  status: EmploymentStatus;
  notes: string | null;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
  deletedAt: ISOTimestamp | null;
}

export interface AttendanceRecord {
  id: EntityId;
  employeeId: EntityId;
  attendanceDate: ISODate;
  status: AttendanceStatus;
  notes: string | null;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface SalaryRecord {
  id: EntityId;
  employeeId: EntityId;
  periodYear: number;
  periodMonth: number;
  salaryTypeSnapshot: SalaryType;
  baseRatePaisa: Paisa;
  daysPresent: number;
  daysHalf: number;
  daysLeave: number;
  daysAbsent: number;
  earnedAmountPaisa: Paisa;
  advanceDeductedPaisa: Paisa;
  otherDeductionsPaisa: Paisa;
  netPayablePaisa: Paisa;
  status: SalaryRecordStatus;
  notes: string | null;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface SalaryPayment {
  id: EntityId;
  employeeId: EntityId;
  salaryRecordId: EntityId | null;
  paymentId: EntityId;
  paymentKind: SalaryPaymentKind;
  amountPaisa: Paisa;
  reconciledSalaryRecordId: EntityId | null;
  notes: string | null;
  createdAt: ISOTimestamp;
}

// =============================================================================
// Inventory & Suppliers
// =============================================================================

export interface Supplier {
  id: EntityId;
  name: string;
  contactNumber: string | null;
  address: string | null;
  notes: string | null;
  status: RecordStatus;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
  deletedAt: ISOTimestamp | null;
}

export interface InventoryItem {
  id: EntityId;
  categoryId: EntityId;
  name: string;
  unitOfMeasure: string;
  currentStockMilli: MilliUnit;
  minStockMilli: MilliUnit;
  weightedAvgCostPaisa: Paisa;
  defaultSupplierId: EntityId | null;
  status: RecordStatus;
  notes: string | null;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
  deletedAt: ISOTimestamp | null;
}

export interface Purchase {
  id: EntityId;
  purchaseNumber: string;
  supplierId: EntityId;
  purchaseDate: ISODate;
  totalAmountPaisa: Paisa;
  paymentStatus: PaymentStatus;
  status: 'posted' | 'cancelled';
  notes: string | null;
  idempotencyKey: string | null;
  createdAt: ISOTimestamp;
  updatedAt: ISOTimestamp;
}

export interface PurchaseItem {
  id: EntityId;
  purchaseId: EntityId;
  inventoryItemId: EntityId;
  quantityMilli: MilliUnit;
  unitPricePaisa: Paisa;
  lineTotalPaisa: Paisa;
}

export interface StockMovement {
  id: EntityId;
  inventoryItemId: EntityId;
  movementDate: ISODate;
  movementType: StockMovementType;
  quantityMilli: MilliUnit;
  signedQuantityMilli: MilliUnit;
  unitCostPaisa: Paisa;
  totalCostPaisa: Paisa;
  balanceAfterMilli: MilliUnit;
  referenceType: string | null;
  referenceId: EntityId | null;
  reason: string | null;
  notes: string | null;
  createdAt: ISOTimestamp;
}

// =============================================================================
// Reporting & Profit/Loss DTOs
// =============================================================================

export interface DateRangeFilter {
  startDate: ISODate;
  endDate: ISODate;
}

export interface ProfitAndLossSummary {
  startDate: ISODate;
  endDate: ISODate;
  individualWashRevenuePaisa: Paisa;
  dailySummaryRevenuePaisa: Paisa;
  totalWashRevenuePaisa: Paisa;
  otherIncomePaisa: Paisa;
  totalRevenueEarnedPaisa: Paisa;
  costOfGoodsConsumedPaisa: Paisa;
  operatingExpensesPaisa: Paisa;
  salaryExpenseEarnedPaisa: Paisa;
  totalExpensesIncurredPaisa: Paisa;
  netProfitPaisa: Paisa;
  // Cash flow figures kept strictly separate from earned profit:
  totalPaymentsReceivedPaisa: Paisa;
  totalCashPaidOutPaisa: Paisa;
  netCashMovementPaisa: Paisa;
}
