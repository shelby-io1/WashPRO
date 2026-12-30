import type { DatabaseExecutor, UnitOfWork } from '../database/migrations/types';
import { CustomerRepository, VehicleRepository } from '../database/repositories/customer.repository';
import { EmployeeRepository } from '../database/repositories/employee.repository';
import { FinanceRecordsRepository } from '../database/repositories/finance.repository';
import { InventoryRepository } from '../database/repositories/inventory.repository';
import { InvoiceRepository } from '../database/repositories/invoice.repository';
import {
  CashbookRepository,
  CreditRepository,
  PaymentRepository,
} from '../database/repositories/payment.repository';
import { ServiceRepository } from '../database/repositories/service.repository';
import {
  AuditLogRepository,
  SequenceRepository,
  SettingsRepository,
} from '../database/repositories/settings.repository';
import { DailySummaryRepository, WashRepository } from '../database/repositories/wash.repository';
import { BackupService } from './backup.service';
import { CustomerService } from './customer.service';
import { DashboardService } from './dashboard.service';
import { FinancialService } from './financial.service';
import { InventoryService } from './inventory.service';
import { InvoiceService } from './invoice.service';
import { PaymentService } from './payment.service';
import { ReportingService } from './reporting.service';
import { SalaryService } from './salary.service';
import { WashService } from './wash.service';

export interface AppServices {
  settingsRepo: SettingsRepository;
  serviceRepo: ServiceRepository;
  customerRepo: CustomerRepository;
  vehicleRepo: VehicleRepository;
  washRepo: WashRepository;
  dailySummaryRepo: DailySummaryRepository;
  invoiceRepo: InvoiceRepository;
  financeRepo: FinanceRecordsRepository;
  paymentRepo: PaymentRepository;
  cashbookRepo: CashbookRepository;
  creditRepo: CreditRepository;
  employeeRepo: EmployeeRepository;
  inventoryRepo: InventoryRepository;
  washService: WashService;
  customerService: CustomerService;
  dashboardService: DashboardService;
  invoiceService: InvoiceService;
  paymentService: PaymentService;
  financialService: FinancialService;
  salaryService: SalaryService;
  inventoryService: InventoryService;
  reportingService: ReportingService;
  backupService: BackupService;
}

export function createAppServices(executor: DatabaseExecutor, uow: UnitOfWork): AppServices {
  const settingsRepo = new SettingsRepository(executor);
  const sequenceRepo = new SequenceRepository();
  const auditRepo = new AuditLogRepository(executor);
  const serviceRepo = new ServiceRepository(executor);
  const customerRepo = new CustomerRepository(executor);
  const vehicleRepo = new VehicleRepository(executor);
  const washRepo = new WashRepository(executor);
  const dailySummaryRepo = new DailySummaryRepository(executor);
  const invoiceRepo = new InvoiceRepository(executor);
  const financeRepo = new FinanceRecordsRepository(executor);
  const paymentRepo = new PaymentRepository(executor);
  const cashbookRepo = new CashbookRepository(executor);
  const creditRepo = new CreditRepository(executor);
  const employeeRepo = new EmployeeRepository(executor);
  const inventoryRepo = new InventoryRepository(executor);

  const washService = new WashService(
    uow,
    washRepo,
    dailySummaryRepo,
    serviceRepo,
    sequenceRepo,
    paymentRepo,
    cashbookRepo,
    creditRepo,
    auditRepo
  );

  const customerService = new CustomerService(
    uow,
    customerRepo,
    vehicleRepo,
    creditRepo,
    sequenceRepo,
    settingsRepo,
    auditRepo
  );

  const dashboardService = new DashboardService(executor);

  const invoiceService = new InvoiceService(
    uow,
    invoiceRepo,
    washRepo,
    customerRepo,
    serviceRepo,
    settingsRepo,
    sequenceRepo,
    auditRepo
  );

  const paymentService = new PaymentService(
    uow,
    paymentRepo,
    washRepo,
    invoiceRepo,
    cashbookRepo,
    creditRepo,
    sequenceRepo,
    auditRepo
  );

  const financialService = new FinancialService(
    executor,
    uow,
    financeRepo,
    cashbookRepo,
    auditRepo
  );

  const salaryService = new SalaryService(
    uow,
    employeeRepo,
    paymentRepo,
    cashbookRepo,
    sequenceRepo,
    auditRepo
  );

  const inventoryService = new InventoryService(
    uow,
    inventoryRepo,
    paymentRepo,
    cashbookRepo,
    sequenceRepo,
    auditRepo
  );

  const reportingService = new ReportingService(executor, financialService);
  const backupService = new BackupService(executor, uow);

  return {
    settingsRepo,
    serviceRepo,
    customerRepo,
    vehicleRepo,
    washRepo,
    dailySummaryRepo,
    invoiceRepo,
    financeRepo,
    paymentRepo,
    cashbookRepo,
    creditRepo,
    employeeRepo,
    inventoryRepo,
    washService,
    customerService,
    dashboardService,
    invoiceService,
    paymentService,
    financialService,
    salaryService,
    inventoryService,
    reportingService,
    backupService,
  };
}
