-- =============================================================================
-- WashPRO — Migration 001: Initial Relational Schema
-- Engine: SQLite 3 (expo-sqlite)
-- Currency: Integer minor units (PKR paisa: Rs. 1,000.50 = 100050)
-- Inventory Quantities: Integer milli-units (1.000 unit = 1000)
-- =============================================================================

PRAGMA foreign_keys = ON;

-- =============================================================================
-- 1. APPLICATION & SETTINGS (Tables 1-5 + document_sequences)
-- =============================================================================

CREATE TABLE IF NOT EXISTS schema_migrations (
  version     INTEGER PRIMARY KEY,
  name        TEXT    NOT NULL,
  checksum    TEXT    NOT NULL,
  applied_at  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS business_settings (
  id                              INTEGER PRIMARY KEY CHECK (id = 1),
  business_name                   TEXT    NOT NULL DEFAULT 'WashPRO Car Wash',
  owner_name                      TEXT    NOT NULL DEFAULT '',
  logo_uri                        TEXT,
  phone                           TEXT    NOT NULL DEFAULT '',
  whatsapp_number                 TEXT    NOT NULL DEFAULT '',
  address                         TEXT    NOT NULL DEFAULT '',
  currency_code                   TEXT    NOT NULL DEFAULT 'PKR',
  currency_symbol                 TEXT    NOT NULL DEFAULT 'Rs.',
  timezone                        TEXT    NOT NULL DEFAULT 'Asia/Karachi',
  invoice_prefix                  TEXT    NOT NULL DEFAULT 'WPRO',
  invoice_footer                  TEXT    NOT NULL DEFAULT 'Thank you for your business!',
  default_invoice_auto_generate   INTEGER NOT NULL DEFAULT 1 CHECK (default_invoice_auto_generate IN (0, 1)),
  regular_customer_wash_threshold INTEGER NOT NULL DEFAULT 5 CHECK (regular_customer_wash_threshold >= 1),
  created_at                      TEXT    NOT NULL,
  updated_at                      TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  id                    INTEGER PRIMARY KEY CHECK (id = 1),
  theme_mode            TEXT    NOT NULL DEFAULT 'system' CHECK (theme_mode IN ('light', 'dark', 'system')),
  date_format           TEXT    NOT NULL DEFAULT 'DD/MM/YYYY' CHECK (date_format IN ('DD/MM/YYYY', 'YYYY-MM-DD', 'DD MMM YYYY')),
  currency_show_decimals INTEGER NOT NULL DEFAULT 0 CHECK (currency_show_decimals IN (0, 1)),
  pin_enabled           INTEGER NOT NULL DEFAULT 0 CHECK (pin_enabled IN (0, 1)),
  pin_salt              TEXT,
  pin_hash              TEXT,
  last_backup_at        TEXT,
  demo_data_seeded      INTEGER NOT NULL DEFAULT 0 CHECK (demo_data_seeded IN (0, 1)),
  created_at            TEXT    NOT NULL,
  updated_at            TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id              TEXT PRIMARY KEY,
  entity_type     TEXT NOT NULL,
  entity_id       TEXT NOT NULL,
  action          TEXT NOT NULL,
  summary         TEXT,
  old_values_json TEXT,
  new_values_json TEXT,
  created_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS backup_history (
  id              TEXT    PRIMARY KEY,
  file_name       TEXT    NOT NULL,
  file_uri        TEXT,
  file_size_bytes INTEGER CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0),
  backup_version  INTEGER NOT NULL,
  schema_version  INTEGER NOT NULL,
  direction       TEXT    NOT NULL CHECK (direction IN ('export', 'import')),
  status          TEXT    NOT NULL CHECK (status IN ('completed', 'failed', 'restored')),
  checksum        TEXT,
  notes           TEXT,
  created_at      TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS document_sequences (
  seq_key      TEXT    PRIMARY KEY,
  prefix       TEXT    NOT NULL,
  current_year INTEGER NOT NULL,
  last_number  INTEGER NOT NULL DEFAULT 0 CHECK (last_number >= 0),
  updated_at   TEXT    NOT NULL
);

-- =============================================================================
-- 2. SERVICES & VEHICLE TYPES (Tables 6-8 + service_vehicle_types)
-- =============================================================================

CREATE TABLE IF NOT EXISTS service_categories (
  id          TEXT    PRIMARY KEY,
  name        TEXT    NOT NULL UNIQUE,
  description TEXT,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS vehicle_types (
  id          TEXT    PRIMARY KEY,
  name        TEXT    NOT NULL UNIQUE,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS services (
  id                  TEXT    PRIMARY KEY,
  category_id         TEXT    NOT NULL REFERENCES service_categories(id) ON DELETE RESTRICT,
  name                TEXT    NOT NULL,
  description         TEXT,
  default_price_paisa INTEGER NOT NULL CHECK (default_price_paisa >= 0),
  is_active           INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  deleted_at          TEXT
);

CREATE TABLE IF NOT EXISTS service_vehicle_types (
  service_id         TEXT    NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  vehicle_type_id    TEXT    NOT NULL REFERENCES vehicle_types(id) ON DELETE RESTRICT,
  custom_price_paisa INTEGER CHECK (custom_price_paisa IS NULL OR custom_price_paisa >= 0),
  PRIMARY KEY (service_id, vehicle_type_id)
);

-- =============================================================================
-- 3. CUSTOMERS & VEHICLES (Tables 9-10)
-- =============================================================================

CREATE TABLE IF NOT EXISTS customers (
  id              TEXT    PRIMARY KEY,
  customer_number TEXT    NOT NULL UNIQUE,
  full_name       TEXT    NOT NULL,
  phone           TEXT,
  whatsapp_number TEXT,
  alternate_phone TEXT,
  address         TEXT,
  notes           TEXT,
  is_walk_in      INTEGER NOT NULL DEFAULT 0 CHECK (is_walk_in IN (0, 1)),
  status          TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at      TEXT    NOT NULL,
  updated_at      TEXT    NOT NULL,
  deleted_at      TEXT
);

CREATE TABLE IF NOT EXISTS vehicles (
  id                    TEXT    PRIMARY KEY,
  customer_id           TEXT    NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  registration_number   TEXT    NOT NULL,
  normalized_reg_number TEXT    NOT NULL,
  vehicle_type_id       TEXT    NOT NULL REFERENCES vehicle_types(id) ON DELETE RESTRICT,
  make                  TEXT,
  model                 TEXT,
  color                 TEXT,
  notes                 TEXT,
  is_active             INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at            TEXT    NOT NULL,
  updated_at            TEXT    NOT NULL,
  deleted_at            TEXT
);

-- =============================================================================
-- 4. CASH ACCOUNTS, PAYMENT METHODS & SUPPLIERS (Tables 22, 25, 26, 33 + reconciliations)
-- =============================================================================

CREATE TABLE IF NOT EXISTS cash_accounts (
  id                    TEXT    PRIMARY KEY,
  name                  TEXT    NOT NULL UNIQUE,
  account_type          TEXT    NOT NULL CHECK (account_type IN ('cash', 'bank', 'mobile_wallet')),
  opening_balance_paisa INTEGER NOT NULL DEFAULT 0,
  opening_balance_date  TEXT    NOT NULL,
  is_default            INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  is_active             INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at            TEXT    NOT NULL,
  updated_at            TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_methods (
  id                      TEXT    PRIMARY KEY,
  name                    TEXT    NOT NULL UNIQUE,
  method_type             TEXT    NOT NULL CHECK (method_type IN ('cash', 'bank', 'mobile_wallet', 'other')),
  default_cash_account_id TEXT    REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  is_active               INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  sort_order              INTEGER NOT NULL DEFAULT 0,
  created_at              TEXT    NOT NULL,
  updated_at              TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS cash_movements (
  id              TEXT    PRIMARY KEY,
  movement_date   TEXT    NOT NULL,
  cash_account_id TEXT    NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  movement_type   TEXT    NOT NULL CHECK (
    movement_type IN ('inflow', 'outflow', 'transfer_in', 'transfer_out', 'opening_adjustment', 'reconciliation_adjustment')
  ),
  amount_paisa    INTEGER NOT NULL CHECK (amount_paisa > 0),
  signed_paisa    INTEGER NOT NULL CHECK (
    (movement_type IN ('inflow', 'transfer_in') AND signed_paisa = amount_paisa) OR
    (movement_type IN ('outflow', 'transfer_out') AND signed_paisa = -amount_paisa) OR
    (movement_type IN ('opening_adjustment', 'reconciliation_adjustment') AND (signed_paisa = amount_paisa OR signed_paisa = -amount_paisa))
  ),
  source_type     TEXT    NOT NULL CHECK (
    source_type IN ('payment', 'income_record', 'expense_record', 'daily_summary', 'account_transfer', 'cash_reconciliation', 'reversal')
  ),
  source_id       TEXT    NOT NULL,
  description     TEXT,
  created_at      TEXT    NOT NULL,
  UNIQUE (source_type, source_id, cash_account_id, movement_type)
);

CREATE TABLE IF NOT EXISTS cash_reconciliations (
  id                     TEXT    PRIMARY KEY,
  cash_account_id        TEXT    NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  reconciliation_date    TEXT    NOT NULL,
  expected_balance_paisa INTEGER NOT NULL,
  physical_count_paisa   INTEGER NOT NULL,
  variance_paisa         INTEGER NOT NULL CHECK (variance_paisa = physical_count_paisa - expected_balance_paisa),
  adjustment_posted      INTEGER NOT NULL DEFAULT 0 CHECK (adjustment_posted IN (0, 1)),
  notes                  TEXT,
  created_at             TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS suppliers (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  contact_number TEXT,
  address        TEXT,
  notes          TEXT,
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL,
  deleted_at     TEXT
);

-- =============================================================================
-- 5. WASH MANAGEMENT & DAILY SUMMARIES (Tables 11-14)
-- =============================================================================

CREATE TABLE IF NOT EXISTS wash_records (
  id                    TEXT    PRIMARY KEY,
  wash_number           TEXT    NOT NULL UNIQUE,
  wash_date             TEXT    NOT NULL,
  wash_time             TEXT    NOT NULL,
  customer_id           TEXT    NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  vehicle_id            TEXT    REFERENCES vehicles(id) ON DELETE RESTRICT,
  vehicle_type_id       TEXT    NOT NULL REFERENCES vehicle_types(id) ON DELETE RESTRICT,
  registration_snapshot TEXT,
  subtotal_paisa        INTEGER NOT NULL CHECK (subtotal_paisa >= 0),
  discount_paisa        INTEGER NOT NULL DEFAULT 0 CHECK (discount_paisa >= 0 AND discount_paisa <= subtotal_paisa),
  grand_total_paisa     INTEGER NOT NULL CHECK (grand_total_paisa = subtotal_paisa - discount_paisa),
  payment_status        TEXT    NOT NULL CHECK (payment_status IN ('paid', 'partially_paid', 'unpaid', 'cancelled')),
  status                TEXT    NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'cancelled')),
  cancelled_at          TEXT,
  cancellation_reason   TEXT,
  notes                 TEXT,
  idempotency_key       TEXT    UNIQUE,
  created_at            TEXT    NOT NULL,
  updated_at            TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS wash_record_items (
  id                    TEXT    PRIMARY KEY,
  wash_record_id        TEXT    NOT NULL REFERENCES wash_records(id) ON DELETE CASCADE,
  service_id            TEXT    NOT NULL REFERENCES services(id) ON DELETE RESTRICT,
  service_name_snapshot TEXT    NOT NULL,
  quantity              INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_paisa      INTEGER NOT NULL CHECK (unit_price_paisa >= 0),
  line_total_paisa      INTEGER NOT NULL CHECK (line_total_paisa = quantity * unit_price_paisa),
  created_at            TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS daily_summaries (
  id                   TEXT    PRIMARY KEY,
  summary_date         TEXT    NOT NULL,
  source_mode          TEXT    NOT NULL CHECK (source_mode IN ('aggregate_only', 'supplemental_no_overlap')),
  total_vehicles       INTEGER NOT NULL CHECK (total_vehicles >= 0),
  total_revenue_paisa  INTEGER NOT NULL CHECK (total_revenue_paisa >= 0),
  cash_received_paisa  INTEGER NOT NULL DEFAULT 0 CHECK (cash_received_paisa >= 0),
  bank_received_paisa  INTEGER NOT NULL DEFAULT 0 CHECK (bank_received_paisa >= 0),
  other_received_paisa INTEGER NOT NULL DEFAULT 0 CHECK (other_received_paisa >= 0),
  outstanding_paisa    INTEGER NOT NULL DEFAULT 0 CHECK (outstanding_paisa >= 0),
  overlap_acknowledged INTEGER NOT NULL DEFAULT 0 CHECK (overlap_acknowledged IN (0, 1)),
  status               TEXT    NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  reversed_of_id       TEXT    REFERENCES daily_summaries(id) ON DELETE RESTRICT,
  notes                TEXT,
  created_at           TEXT    NOT NULL,
  updated_at           TEXT    NOT NULL,
  CHECK (cash_received_paisa + bank_received_paisa + other_received_paisa + outstanding_paisa = total_revenue_paisa)
);

CREATE TABLE IF NOT EXISTS daily_summary_items (
  id                  TEXT    PRIMARY KEY,
  daily_summary_id    TEXT    NOT NULL REFERENCES daily_summaries(id) ON DELETE CASCADE,
  vehicle_type_id     TEXT    NOT NULL REFERENCES vehicle_types(id) ON DELETE RESTRICT,
  service_category_id TEXT    REFERENCES service_categories(id) ON DELETE RESTRICT,
  vehicle_count       INTEGER NOT NULL CHECK (vehicle_count >= 0),
  revenue_paisa       INTEGER NOT NULL CHECK (revenue_paisa >= 0)
);

-- =============================================================================
-- 6. UNIFIED PAYMENTS & ALLOCATIONS (Tables 23-24)
-- =============================================================================

CREATE TABLE IF NOT EXISTS payments (
  id                TEXT    PRIMARY KEY,
  receipt_number    TEXT    NOT NULL UNIQUE,
  payment_date      TEXT    NOT NULL,
  direction         TEXT    NOT NULL CHECK (direction IN ('inflow', 'outflow')),
  party_type        TEXT    NOT NULL CHECK (party_type IN ('customer', 'supplier', 'employee', 'other')),
  party_id          TEXT,
  amount_paisa      INTEGER NOT NULL CHECK (amount_paisa > 0),
  payment_method_id TEXT    NOT NULL REFERENCES payment_methods(id) ON DELETE RESTRICT,
  cash_account_id   TEXT    NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  reference_number  TEXT,
  status            TEXT    NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  reversed_of_id    TEXT    REFERENCES payments(id) ON DELETE RESTRICT,
  notes             TEXT,
  idempotency_key   TEXT    UNIQUE,
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS payment_allocations (
  id                     TEXT    PRIMARY KEY,
  payment_id             TEXT    NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  target_type            TEXT    NOT NULL CHECK (target_type IN ('wash_record', 'purchase', 'salary_record', 'salary_advance')),
  target_id              TEXT    NOT NULL,
  allocated_amount_paisa INTEGER NOT NULL CHECK (allocated_amount_paisa > 0),
  created_at             TEXT    NOT NULL,
  UNIQUE (payment_id, target_type, target_id)
);

-- =============================================================================
-- 7. BILLING & IMMUTABLE INVOICE SNAPSHOTS (Tables 15-17)
-- =============================================================================

CREATE TABLE IF NOT EXISTS invoices (
  id                              TEXT    PRIMARY KEY,
  invoice_number                  TEXT    NOT NULL UNIQUE,
  wash_record_id                  TEXT    NOT NULL REFERENCES wash_records(id) ON DELETE RESTRICT,
  issue_date                      TEXT    NOT NULL,
  status                          TEXT    NOT NULL CHECK (status IN ('issued', 'partially_paid', 'paid', 'cancelled', 'adjusted')),
  -- Business snapshot at issue time
  business_name_snapshot          TEXT    NOT NULL,
  business_phone_snapshot         TEXT,
  business_address_snapshot       TEXT,
  business_logo_snapshot          TEXT,
  invoice_footer_snapshot         TEXT,
  -- Customer & vehicle snapshot at issue time
  customer_id                     TEXT    NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  customer_name_snapshot          TEXT    NOT NULL,
  customer_phone_snapshot         TEXT,
  vehicle_registration_snapshot   TEXT,
  vehicle_type_snapshot           TEXT,
  -- Financial snapshot at issue time
  subtotal_paisa                  INTEGER NOT NULL CHECK (subtotal_paisa >= 0),
  discount_paisa                  INTEGER NOT NULL DEFAULT 0 CHECK (discount_paisa >= 0 AND discount_paisa <= subtotal_paisa),
  grand_total_paisa               INTEGER NOT NULL CHECK (grand_total_paisa = subtotal_paisa - discount_paisa),
  initial_paid_paisa              INTEGER NOT NULL DEFAULT 0 CHECK (initial_paid_paisa >= 0 AND initial_paid_paisa <= grand_total_paisa),
  initial_balance_paisa           INTEGER NOT NULL CHECK (initial_balance_paisa = grand_total_paisa - initial_paid_paisa),
  initial_payment_method_snapshot TEXT,
  -- Local PDF metadata
  pdf_file_uri                    TEXT,
  pdf_generated_at                TEXT,
  cancelled_at                    TEXT,
  cancellation_reason             TEXT,
  created_at                      TEXT    NOT NULL,
  updated_at                      TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id                   TEXT    PRIMARY KEY,
  invoice_id           TEXT    NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  service_id           TEXT    REFERENCES services(id) ON DELETE SET NULL,
  description_snapshot TEXT    NOT NULL,
  quantity             INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_paisa     INTEGER NOT NULL CHECK (unit_price_paisa >= 0),
  line_total_paisa     INTEGER NOT NULL CHECK (line_total_paisa = quantity * unit_price_paisa),
  sort_order           INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS invoice_events (
  id           TEXT PRIMARY KEY,
  invoice_id   TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  event_type   TEXT NOT NULL CHECK (
    event_type IN ('created', 'pdf_generated', 'pdf_regenerated', 'shared', 'printed', 'payment_receipt_generated', 'cancelled', 'adjusted')
  ),
  payment_id   TEXT REFERENCES payments(id) ON DELETE RESTRICT,
  details_json TEXT,
  created_at   TEXT NOT NULL
);

-- =============================================================================
-- 8. INCOME & EXPENSE MANAGEMENT (Tables 18-21)
-- =============================================================================

CREATE TABLE IF NOT EXISTS income_categories (
  id          TEXT    PRIMARY KEY,
  name        TEXT    NOT NULL UNIQUE,
  description TEXT,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS income_records (
  id                TEXT    PRIMARY KEY,
  income_date       TEXT    NOT NULL,
  category_id       TEXT    NOT NULL REFERENCES income_categories(id) ON DELETE RESTRICT,
  description       TEXT    NOT NULL,
  amount_paisa      INTEGER NOT NULL CHECK (amount_paisa > 0),
  payment_method_id TEXT    NOT NULL REFERENCES payment_methods(id) ON DELETE RESTRICT,
  cash_account_id   TEXT    NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  status            TEXT    NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  reversed_of_id    TEXT    REFERENCES income_records(id) ON DELETE RESTRICT,
  notes             TEXT,
  idempotency_key   TEXT    UNIQUE,
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS expense_categories (
  id          TEXT    PRIMARY KEY,
  name        TEXT    NOT NULL UNIQUE,
  description TEXT,
  is_cogs     INTEGER NOT NULL DEFAULT 0 CHECK (is_cogs IN (0, 1)),
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS expense_records (
  id                TEXT    PRIMARY KEY,
  expense_date      TEXT    NOT NULL,
  category_id       TEXT    NOT NULL REFERENCES expense_categories(id) ON DELETE RESTRICT,
  supplier_id       TEXT    REFERENCES suppliers(id) ON DELETE RESTRICT,
  description       TEXT    NOT NULL,
  amount_paisa      INTEGER NOT NULL CHECK (amount_paisa > 0),
  payment_method_id TEXT    NOT NULL REFERENCES payment_methods(id) ON DELETE RESTRICT,
  cash_account_id   TEXT    NOT NULL REFERENCES cash_accounts(id) ON DELETE RESTRICT,
  status            TEXT    NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'reversed')),
  reversed_of_id    TEXT    REFERENCES expense_records(id) ON DELETE RESTRICT,
  notes             TEXT,
  idempotency_key   TEXT    UNIQUE,
  created_at        TEXT    NOT NULL,
  updated_at        TEXT    NOT NULL
);

-- =============================================================================
-- 9. CUSTOMER CREDIT LEDGER (Tables 37-38)
-- =============================================================================

CREATE TABLE IF NOT EXISTS credit_accounts (
  id          TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL UNIQUE REFERENCES customers(id) ON DELETE RESTRICT,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS credit_transactions (
  id                  TEXT    PRIMARY KEY,
  credit_account_id   TEXT    NOT NULL REFERENCES credit_accounts(id) ON DELETE RESTRICT,
  customer_id         TEXT    NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,
  transaction_date    TEXT    NOT NULL,
  transaction_type    TEXT    NOT NULL CHECK (
    transaction_type IN ('charge', 'payment', 'adjustment_credit', 'adjustment_debit', 'reversal')
  ),
  amount_paisa        INTEGER NOT NULL CHECK (amount_paisa > 0),
  signed_amount_paisa INTEGER NOT NULL CHECK (
    (transaction_type IN ('charge', 'adjustment_debit') AND signed_amount_paisa = amount_paisa) OR
    (transaction_type IN ('payment', 'adjustment_credit') AND signed_amount_paisa = -amount_paisa) OR
    (transaction_type = 'reversal' AND (signed_amount_paisa = amount_paisa OR signed_amount_paisa = -amount_paisa))
  ),
  source_type         TEXT    NOT NULL CHECK (
    source_type IN ('wash_record', 'payment', 'manual_adjustment', 'wash_cancellation')
  ),
  source_id           TEXT    NOT NULL,
  notes               TEXT,
  created_at          TEXT    NOT NULL
);

-- =============================================================================
-- 10. EMPLOYEES, ATTENDANCE & SALARIES (Tables 27-30)
-- =============================================================================

CREATE TABLE IF NOT EXISTS employees (
  id                  TEXT    PRIMARY KEY,
  full_name           TEXT    NOT NULL,
  phone               TEXT,
  address             TEXT,
  joining_date        TEXT    NOT NULL,
  job_title           TEXT,
  salary_type         TEXT    NOT NULL CHECK (salary_type IN ('monthly', 'daily')),
  salary_amount_paisa INTEGER NOT NULL CHECK (salary_amount_paisa >= 0),
  status              TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive', 'terminated')),
  notes               TEXT,
  created_at          TEXT    NOT NULL,
  updated_at          TEXT    NOT NULL,
  deleted_at          TEXT
);

CREATE TABLE IF NOT EXISTS attendance_records (
  id              TEXT PRIMARY KEY,
  employee_id     TEXT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  attendance_date TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('present', 'absent', 'half_day', 'leave')),
  notes           TEXT,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL,
  UNIQUE (employee_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS salary_records (
  id                     TEXT    PRIMARY KEY,
  employee_id            TEXT    NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  period_year            INTEGER NOT NULL CHECK (period_year >= 2000 AND period_year <= 2100),
  period_month           INTEGER NOT NULL CHECK (period_month BETWEEN 1 AND 12),
  salary_type_snapshot   TEXT    NOT NULL CHECK (salary_type_snapshot IN ('monthly', 'daily')),
  base_rate_paisa        INTEGER NOT NULL CHECK (base_rate_paisa >= 0),
  days_present           INTEGER NOT NULL DEFAULT 0 CHECK (days_present >= 0),
  days_half              INTEGER NOT NULL DEFAULT 0 CHECK (days_half >= 0),
  days_leave             INTEGER NOT NULL DEFAULT 0 CHECK (days_leave >= 0),
  days_absent            INTEGER NOT NULL DEFAULT 0 CHECK (days_absent >= 0),
  earned_amount_paisa    INTEGER NOT NULL CHECK (earned_amount_paisa >= 0),
  advance_deducted_paisa INTEGER NOT NULL DEFAULT 0 CHECK (advance_deducted_paisa >= 0),
  other_deductions_paisa INTEGER NOT NULL DEFAULT 0 CHECK (other_deductions_paisa >= 0),
  net_payable_paisa      INTEGER NOT NULL CHECK (
    net_payable_paisa = earned_amount_paisa - advance_deducted_paisa - other_deductions_paisa
    AND net_payable_paisa >= 0
  ),
  status                 TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'finalized', 'partially_paid', 'paid')),
  notes                  TEXT,
  created_at             TEXT    NOT NULL,
  updated_at             TEXT    NOT NULL,
  UNIQUE (employee_id, period_year, period_month)
);

CREATE TABLE IF NOT EXISTS salary_payments (
  id                          TEXT    PRIMARY KEY,
  employee_id                 TEXT    NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
  salary_record_id            TEXT    REFERENCES salary_records(id) ON DELETE RESTRICT,
  payment_id                  TEXT    NOT NULL REFERENCES payments(id) ON DELETE RESTRICT,
  payment_kind                TEXT    NOT NULL CHECK (payment_kind IN ('salary', 'advance')),
  amount_paisa                INTEGER NOT NULL CHECK (amount_paisa > 0),
  reconciled_salary_record_id TEXT    REFERENCES salary_records(id) ON DELETE RESTRICT,
  notes                       TEXT,
  created_at                  TEXT    NOT NULL,
  CHECK (
    (payment_kind = 'salary' AND salary_record_id IS NOT NULL) OR
    (payment_kind = 'advance' AND salary_record_id IS NULL)
  )
);

-- =============================================================================
-- 11. INVENTORY & PURCHASES (Tables 31-36)
-- =============================================================================

CREATE TABLE IF NOT EXISTS inventory_categories (
  id          TEXT    PRIMARY KEY,
  name        TEXT    NOT NULL UNIQUE,
  description TEXT,
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at  TEXT    NOT NULL,
  updated_at  TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id                      TEXT    PRIMARY KEY,
  category_id             TEXT    NOT NULL REFERENCES inventory_categories(id) ON DELETE RESTRICT,
  name                    TEXT    NOT NULL,
  unit_of_measure         TEXT    NOT NULL,
  current_stock_milli     INTEGER NOT NULL DEFAULT 0 CHECK (current_stock_milli >= 0),
  min_stock_milli         INTEGER NOT NULL DEFAULT 0 CHECK (min_stock_milli >= 0),
  weighted_avg_cost_paisa INTEGER NOT NULL DEFAULT 0 CHECK (weighted_avg_cost_paisa >= 0),
  default_supplier_id     TEXT    REFERENCES suppliers(id) ON DELETE SET NULL,
  status                  TEXT    NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  notes                   TEXT,
  created_at              TEXT    NOT NULL,
  updated_at              TEXT    NOT NULL,
  deleted_at              TEXT
);

CREATE TABLE IF NOT EXISTS purchases (
  id                 TEXT    PRIMARY KEY,
  purchase_number    TEXT    NOT NULL UNIQUE,
  supplier_id        TEXT    NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
  purchase_date      TEXT    NOT NULL,
  total_amount_paisa INTEGER NOT NULL CHECK (total_amount_paisa >= 0),
  payment_status     TEXT    NOT NULL CHECK (payment_status IN ('paid', 'partially_paid', 'unpaid', 'cancelled')),
  status             TEXT    NOT NULL DEFAULT 'posted' CHECK (status IN ('posted', 'cancelled')),
  notes              TEXT,
  idempotency_key    TEXT    UNIQUE,
  created_at         TEXT    NOT NULL,
  updated_at         TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS purchase_items (
  id                TEXT    PRIMARY KEY,
  purchase_id       TEXT    NOT NULL REFERENCES purchases(id) ON DELETE CASCADE,
  inventory_item_id TEXT    NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  quantity_milli    INTEGER NOT NULL CHECK (quantity_milli > 0),
  unit_price_paisa  INTEGER NOT NULL CHECK (unit_price_paisa >= 0),
  line_total_paisa  INTEGER NOT NULL CHECK (line_total_paisa >= 0)
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id                    TEXT    PRIMARY KEY,
  inventory_item_id     TEXT    NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  movement_date         TEXT    NOT NULL,
  movement_type         TEXT    NOT NULL CHECK (
    movement_type IN ('purchase', 'consumption', 'return', 'adjustment_in', 'adjustment_out')
  ),
  quantity_milli        INTEGER NOT NULL CHECK (quantity_milli > 0),
  signed_quantity_milli INTEGER NOT NULL CHECK (
    (movement_type IN ('purchase', 'return', 'adjustment_in') AND signed_quantity_milli = quantity_milli) OR
    (movement_type IN ('consumption', 'adjustment_out') AND signed_quantity_milli = -quantity_milli)
  ),
  unit_cost_paisa       INTEGER NOT NULL CHECK (unit_cost_paisa >= 0),
  total_cost_paisa      INTEGER NOT NULL CHECK (total_cost_paisa >= 0),
  balance_after_milli   INTEGER NOT NULL CHECK (balance_after_milli >= 0),
  reference_type        TEXT,
  reference_id          TEXT,
  reason                TEXT,
  notes                 TEXT,
  created_at            TEXT    NOT NULL
);

-- =============================================================================
-- 12. PERFORMANCE INDEXES
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_whatsapp ON customers(whatsapp_number);
CREATE INDEX IF NOT EXISTS idx_customers_name ON customers(full_name);

CREATE INDEX IF NOT EXISTS idx_vehicles_customer ON vehicles(customer_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_norm_reg ON vehicles(normalized_reg_number);

CREATE INDEX IF NOT EXISTS idx_wash_records_date ON wash_records(wash_date);
CREATE INDEX IF NOT EXISTS idx_wash_records_customer ON wash_records(customer_id);
CREATE INDEX IF NOT EXISTS idx_wash_records_vehicle ON wash_records(vehicle_id);
CREATE INDEX IF NOT EXISTS idx_wash_records_status ON wash_records(status, payment_status);
CREATE INDEX IF NOT EXISTS idx_wash_items_wash ON wash_record_items(wash_record_id);

CREATE INDEX IF NOT EXISTS idx_daily_summaries_date ON daily_summaries(summary_date, status);

CREATE INDEX IF NOT EXISTS idx_invoices_wash ON invoices(wash_record_id);
CREATE INDEX IF NOT EXISTS idx_invoices_customer ON invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_date_status ON invoices(issue_date, status);

CREATE INDEX IF NOT EXISTS idx_payments_date ON payments(payment_date, status);
CREATE INDEX IF NOT EXISTS idx_payments_party ON payments(party_type, party_id);
CREATE INDEX IF NOT EXISTS idx_payment_alloc_target ON payment_allocations(target_type, target_id);
CREATE INDEX IF NOT EXISTS idx_payment_alloc_payment ON payment_allocations(payment_id);

CREATE INDEX IF NOT EXISTS idx_cash_movements_account_date ON cash_movements(cash_account_id, movement_date);
CREATE INDEX IF NOT EXISTS idx_cash_movements_source ON cash_movements(source_type, source_id);

CREATE INDEX IF NOT EXISTS idx_income_date ON income_records(income_date, status);
CREATE INDEX IF NOT EXISTS idx_expense_date ON expense_records(expense_date, status);
CREATE INDEX IF NOT EXISTS idx_expense_category ON expense_records(category_id);

CREATE INDEX IF NOT EXISTS idx_credit_tx_customer ON credit_transactions(customer_id, transaction_date);
CREATE INDEX IF NOT EXISTS idx_credit_tx_account ON credit_transactions(credit_account_id);

CREATE INDEX IF NOT EXISTS idx_attendance_date ON attendance_records(attendance_date);
CREATE INDEX IF NOT EXISTS idx_salary_records_period ON salary_records(period_year, period_month);
CREATE INDEX IF NOT EXISTS idx_salary_payments_emp ON salary_payments(employee_id, payment_kind);

CREATE INDEX IF NOT EXISTS idx_inventory_low_stock ON inventory_items(status, current_stock_milli, min_stock_milli);
CREATE INDEX IF NOT EXISTS idx_purchases_date ON purchases(purchase_date, status);
CREATE INDEX IF NOT EXISTS idx_stock_movements_item_date ON stock_movements(inventory_item_id, movement_date);
CREATE INDEX IF NOT EXISTS idx_stock_movements_type_date ON stock_movements(movement_type, movement_date);

-- =============================================================================
-- 13. SINGLE-SOURCE-OF-TRUTH REPORTING VIEWS
-- =============================================================================

-- Wash payment & outstanding balance view derived strictly from posted payment_allocations
CREATE VIEW IF NOT EXISTS v_wash_balances AS
SELECT
  w.id AS wash_record_id,
  w.wash_number,
  w.wash_date,
  w.customer_id,
  w.status,
  w.grand_total_paisa,
  COALESCE(SUM(CASE WHEN p.status = 'posted' THEN pa.allocated_amount_paisa ELSE 0 END), 0) AS paid_paisa,
  CASE
    WHEN w.status = 'cancelled' THEN 0
    ELSE w.grand_total_paisa - COALESCE(SUM(CASE WHEN p.status = 'posted' THEN pa.allocated_amount_paisa ELSE 0 END), 0)
  END AS outstanding_paisa
FROM wash_records w
LEFT JOIN payment_allocations pa
  ON pa.target_type = 'wash_record' AND pa.target_id = w.id
LEFT JOIN payments p
  ON p.id = pa.payment_id
GROUP BY w.id;

-- Customer credit balance derived strictly from credit_transactions
CREATE VIEW IF NOT EXISTS v_customer_credit_balances AS
SELECT
  ca.id AS credit_account_id,
  ca.customer_id,
  COALESCE(SUM(ct.signed_amount_paisa), 0) AS outstanding_credit_paisa
FROM credit_accounts ca
LEFT JOIN credit_transactions ct
  ON ct.credit_account_id = ca.id
GROUP BY ca.id, ca.customer_id;

-- Cash account running balance derived from opening balance + cash_movements
CREATE VIEW IF NOT EXISTS v_cash_account_balances AS
SELECT
  ca.id AS cash_account_id,
  ca.name,
  ca.account_type,
  ca.opening_balance_paisa,
  COALESCE(SUM(cm.signed_paisa), 0) AS net_movement_paisa,
  ca.opening_balance_paisa + COALESCE(SUM(cm.signed_paisa), 0) AS current_balance_paisa
FROM cash_accounts ca
LEFT JOIN cash_movements cm
  ON cm.cash_account_id = ca.id
GROUP BY ca.id;

-- Salary record payment balance view
CREATE VIEW IF NOT EXISTS v_salary_balances AS
SELECT
  sr.id AS salary_record_id,
  sr.employee_id,
  sr.period_year,
  sr.period_month,
  sr.earned_amount_paisa,
  sr.advance_deducted_paisa,
  sr.other_deductions_paisa,
  sr.net_payable_paisa,
  COALESCE(SUM(CASE WHEN p.status = 'posted' THEN sp.amount_paisa ELSE 0 END), 0) AS paid_paisa,
  sr.net_payable_paisa - COALESCE(SUM(CASE WHEN p.status = 'posted' THEN sp.amount_paisa ELSE 0 END), 0) AS remaining_paisa
FROM salary_records sr
LEFT JOIN salary_payments sp
  ON sp.salary_record_id = sr.id AND sp.payment_kind = 'salary'
LEFT JOIN payments p
  ON p.id = sp.payment_id
GROUP BY sr.id;

-- Purchase payment balance view
CREATE VIEW IF NOT EXISTS v_purchase_balances AS
SELECT
  pur.id AS purchase_id,
  pur.purchase_number,
  pur.supplier_id,
  pur.total_amount_paisa,
  COALESCE(SUM(CASE WHEN p.status = 'posted' THEN pa.allocated_amount_paisa ELSE 0 END), 0) AS paid_paisa,
  CASE
    WHEN pur.status = 'cancelled' THEN 0
    ELSE pur.total_amount_paisa - COALESCE(SUM(CASE WHEN p.status = 'posted' THEN pa.allocated_amount_paisa ELSE 0 END), 0)
  END AS remaining_paisa
FROM purchases pur
LEFT JOIN payment_allocations pa
  ON pa.target_type = 'purchase' AND pa.target_id = pur.id
LEFT JOIN payments p
  ON p.id = pa.payment_id
GROUP BY pur.id;
