import type { UnitOfWork } from '../database/migrations/types';
import type {
  IAuditLogRepository,
  ICreditRepository,
  ICustomerRepository,
  ISequenceRepository,
  ISettingsRepository,
  IVehicleRepository,
} from '../database/repositories/interfaces';
import type { Customer, EntityId, Vehicle } from '../types/domain';
import { getKarachiToday, getYearFromISODate } from '../utils/date';
import { AppError } from '../utils/errors';

export interface CreateCustomerInput {
  fullName: string;
  phone?: string | null;
  whatsappNumber?: string | null;
  alternatePhone?: string | null;
  address?: string | null;
  notes?: string | null;
}

export interface CreateVehicleInput {
  customerId: EntityId;
  registrationNumber: string;
  vehicleTypeId: EntityId;
  make?: string | null;
  model?: string | null;
  color?: string | null;
  notes?: string | null;
}

export class CustomerService {
  constructor(
    private readonly uow: UnitOfWork,
    private readonly customerRepo: ICustomerRepository,
    private readonly vehicleRepo: IVehicleRepository,
    private readonly creditRepo: ICreditRepository,
    private readonly sequenceRepo: ISequenceRepository,
    private readonly settingsRepo: ISettingsRepository,
    private readonly auditRepo: IAuditLogRepository
  ) {}

  async createCustomer(input: CreateCustomerInput): Promise<Customer> {
    if (!input.fullName.trim()) {
      throw new AppError('VALIDATION_ERROR', 'Customer full name is required.');
    }

    const year = getYearFromISODate(getKarachiToday());
    return this.uow.runInTransaction(async (tx) => {
      const customerNumber = await this.sequenceRepo.nextFormattedNumber('customer', 'CUST', year, tx);
      const customer = await this.customerRepo.create(
        {
          customerNumber,
          fullName: input.fullName.trim(),
          phone: input.phone?.trim() || null,
          whatsappNumber: input.whatsappNumber?.trim() || input.phone?.trim() || null,
          alternatePhone: input.alternatePhone?.trim() || null,
          address: input.address?.trim() || null,
          notes: input.notes?.trim() || null,
          isWalkIn: false,
          status: 'active',
        },
        tx
      );
      await this.creditRepo.ensureCreditAccount(customer.id, tx);
      await this.auditRepo.append(
        {
          entityType: 'customer',
          entityId: customer.id,
          action: 'created',
          summary: `Created customer ${customer.fullName} (${customerNumber})`,
          oldValuesJson: null,
          newValuesJson: JSON.stringify({ fullName: customer.fullName, phone: customer.phone }),
        },
        tx
      );
      return customer;
    });
  }

  async updateCustomer(id: EntityId, patch: Partial<CreateCustomerInput>): Promise<Customer> {
    if (patch.fullName !== undefined && !patch.fullName.trim()) {
      throw new AppError('VALIDATION_ERROR', 'Customer full name cannot be empty.');
    }
    return this.customerRepo.update(id, patch);
  }

  async addVehicle(input: CreateVehicleInput): Promise<Vehicle> {
    if (!input.registrationNumber.trim()) {
      throw new AppError('VALIDATION_ERROR', 'Vehicle registration number is required.');
    }
    const customer = await this.customerRepo.getById(input.customerId);
    if (!customer) {
      throw new AppError('NOT_FOUND', 'Customer not found.');
    }
    return this.vehicleRepo.create({
      customerId: input.customerId,
      registrationNumber: input.registrationNumber.trim().toUpperCase(),
      vehicleTypeId: input.vehicleTypeId,
      make: input.make?.trim() || null,
      model: input.model?.trim() || null,
      color: input.color?.trim() || null,
      notes: input.notes?.trim() || null,
      isActive: true,
    });
  }

  async searchCustomers(query: string) {
    return this.customerRepo.search(query);
  }

  async getWalkInCustomer() {
    return this.customerRepo.getWalkInCustomer();
  }

  async getCustomerProfile(customerId: EntityId) {
    const customer = await this.customerRepo.getById(customerId);
    if (!customer) return null;
    const settings = await this.settingsRepo.getBusinessSettings();
    const [vehicles, summary] = await Promise.all([
      this.vehicleRepo.listByCustomer(customerId),
      this.customerRepo.getFinancialSummary(customerId, settings.regularCustomerWashThreshold),
    ]);
    return { customer, vehicles, summary };
  }

  async listVehiclesForCustomer(customerId: EntityId) {
    return this.vehicleRepo.listByCustomer(customerId);
  }
}
