# WashPRO — System & Financial Architecture

## 1. Architectural Overview

WashPRO is a **fully offline, local-first, single-owner Android application** built with React Native (Expo), TypeScript, Expo Router, and `expo-sqlite`.

The application enforces strict **layered separation** so UI screens never execute raw SQL or embed financial math directly:

```
┌─────────────────────────────────────────────────────────────────────┐
│  1. Presentation Layer (app/, src/components/, src/features/*/ui)   │
│     - Expo Router screens, theme-aware components, React Hook Form  │
│     - Zod input validation, Zustand lightweight UI/session state    │
├─────────────────────────────────────────────────────────────────────┤
│  2. Application / Business Service Layer (src/services/)            │
│     - Atomic SQLite transactions (UnitOfWork)                       │
│     - Accounting invariants, idempotency, sequence generation       │
│     - PDF generation (expo-print), backup/restore, reporting engine │
├─────────────────────────────────────────────────────────────────────┤
│  3. Data Access / Repository Layer (src/database/repositories/)     │
│     - Strictly typed parameterized SQL queries                      │
│     - Zero business rules; pure CRUD & aggregate queries            │
├─────────────────────────────────────────────────────────────────────┤
│  4. SQLite Persistence Layer (src/database/)                        │
│     - WAL mode, Foreign Keys ON, CHECK constraints, UNIQUE indexes  │
│     - Versioned schema migrations + integrity verification          │
└─────────────────────────────────────────────────────────────────────┘
```

---

## 2. Core Data Representation Standards

| Domain | Storage Type | Convention | Example |
|---|---|---|---|
| **Money (PKR)** | `INTEGER` | Suffix `_paisa` (1 PKR = 100 paisa) | `Rs. 1,250.50` → `125050` |
| **Inventory Qty** | `INTEGER` | Suffix `_milli` (1 unit = 1,000 milli-units) | `1.500 L` → `1500` |
| **Wash Service Qty** | `INTEGER` | Whole positive integers | `2` |
| **IDs** | `TEXT` | UUIDv4 / prefixed ULID strings | `wash_01J...` |
| **Dates** | `TEXT` | ISO-8601 `YYYY-MM-DD` (Asia/Karachi local) | `2026-12-30` |
| **Timestamps** | `TEXT` | ISO-8601 UTC `YYYY-MM-DDTHH:MM:SS.SSSZ` | `2026-12-30T10:30:00.000Z` |
| **Booleans** | `INTEGER` | `0` (false) or `1` (true) with `CHECK (col IN (0, 1))` | `1` |

**Zero Floating-Point Money Rule:** Floating-point arithmetic is strictly forbidden for stored financial amounts. Rounding (e.g., weighted average unit cost or consumption cost) uses explicit integer half-up rounding (`Math.round`) inside pure utility functions with unit test coverage.

---

## 3. Mandatory Financial & Accounting Invariants

All business services must enforce these 12 invariants inside atomic SQLite transactions:

### 3.1 Revenue Earned vs. Cash Received
- **Revenue Earned** = `SUM(wash_records.grand_total_paisa WHERE status = 'completed')` + `SUM(daily_summaries.total_revenue_paisa WHERE status = 'posted')` + `SUM(income_records.amount_paisa WHERE status = 'posted')`.
- **Cash/Payments Received** = `SUM(cash_movements.amount_paisa WHERE movement_type = 'inflow')` (or `payments` with `direction = 'inflow'`).
- An unpaid wash increases **Revenue Earned** and **Outstanding Customer Credit**, and creates **zero** `payments` and **zero** `cash_movements`.

### 3.2 Unified Payment & Allocation Model
- Every real-world money movement linked to an obligation (wash payment, credit collection, supplier purchase payment, salary payout, salary advance) creates:
  1. Exactly **one** `payments` row (`idempotency_key` enforced).
  2. Exactly **one** `cash_movements` row (`UNIQUE(source_type, source_id, cash_account_id, movement_type)` prevents duplicate cashbook entries).
  3. One or more `payment_allocations` rows linking the payment to target obligations (`wash_record`, `purchase`, `salary_record`, `salary_advance`).
- **Over-allocation Guard:**
  - `SUM(allocations for payment) <= payment.amount_paisa`
  - `SUM(non-reversed allocations for target) <= target.total_due_paisa`

### 3.3 Customer Credit Ledger (Zero Duplicate Revenue)
- Recording a completed wash for a customer posts a `charge` (`+grand_total_paisa`) to `credit_transactions`.
- Any payment allocated to that wash (whether at wash creation time or days later) posts a `payment` (`-allocated_amount_paisa`) to `credit_transactions`.
- `Customer Outstanding Credit = SUM(credit_transactions.signed_amount_paisa)`.
- Collecting credit **never** creates a new wash or income record; it only reduces the credit balance and increases the Cashbook.

### 3.4 Daily Summary Overlap Prevention
- `daily_summaries` and `wash_records` are strictly separate sources.
- Before posting a `daily_summaries` record for date `D`, the service queries whether any non-cancelled `wash_records` exist on `D`.
- If individual washes exist, the owner is warned and must explicitly acknowledge `source_mode = 'supplemental_no_overlap'` (`overlap_acknowledged = 1`), certifying the summary only covers unrecorded washes.
- Dashboard & Reports always expose three explicit figures: **Individual Washes**, **Daily Aggregate Summaries**, and **Combined Total**.

### 3.5 Immutable Invoice Snapshots
- When an invoice is generated for a wash, all customer, vehicle, business, and service line details are copied into `invoices.*_snapshot` and `invoice_items.*_snapshot`.
- Subsequent edits to `customers`, `vehicles`, `services`, or `business_settings` **never** alter historical invoices.
- Subsequent payments on a partially paid wash update `invoices.status` and generate a **Payment Receipt** logged in `invoice_events`, leaving the original invoice snapshot intact.

### 3.6 Reversal-Based Financial Corrections
- Posted financial records (`wash_records`, `income_records`, `expense_records`, `payments`, `daily_summaries`, `purchases`) are never hard-deleted.
- Corrections use explicit cancellation/reversal records (`status = 'reversed'` / `'cancelled'`, `reversed_of_id`) that emit counter-entries in `cash_movements` and `credit_transactions`, preserving a complete audit trail in `audit_logs`.

### 3.7 Employee Salary & Advance Reconciliation (Zero Double Counting)
- **Salary Advance:** Records a `payments` (`outflow`) + `cash_movements` (`outflow`) + `salary_payments` (`payment_kind = 'advance'`). Reduces Cash, **not** a P&L expense.
- **Salary Earned (Period Finalization):** Creates `salary_records` with `earned_amount_paisa` (this IS the P&L Salary Expense). Unreconciled advances for that employee are deducted into `advance_deducted_paisa` and marked `reconciled_salary_record_id = salary_record.id`.
- **Salary Payout:** Pays up to `net_payable_paisa` via `payments` (`outflow`) + `cash_movements` (`outflow`) + `salary_payments` (`payment_kind = 'salary'`). Reduces Cash, **not** a second P&L expense.

### 3.8 Inventory Purchases vs. Consumption & Weighted-Average Costing
- Every stock quantity change MUST insert a `stock_movements` row and update `inventory_items.current_stock_milli` atomically.
- **Purchase:** Increases stock and recalculates weighted-average cost:
  $$\text{New WAC} = \text{round}\left(\frac{\text{Old Stock} \times \text{Old WAC} + \text{Purchase Qty} \times \text{Purchase Unit Price}}{\text{Old Stock} + \text{Purchase Qty}}\right)$$
  Purchases are asset acquisitions, **not** immediate P&L operating expenses.
- **Consumption:** Decreases stock (blocked if resulting stock `< 0`), valued at current `weighted_avg_cost_paisa`. `SUM(consumption total_cost_paisa)` is reported as **Cost of Goods Consumed** in P&L.

### 3.9 Account Transfers
- Moving money between `Cash Drawer` and `Bank Account` creates paired `cash_movements` (`transfer_out` and `transfer_in`). Transfers are excluded from Revenue, Income, and Expenses.

### 3.10 Profit & Loss Formula
$$\text{Net Profit} = (\text{Wash Revenue} + \text{Daily Summary Revenue} + \text{Other Income}) - (\text{Cost of Goods Consumed} + \text{Operating Expenses} + \text{Salary Expense Earned})$$

---

## 4. Database Safety & Offline Guarantees

- **PRAGMAs on every connection open:**
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA journal_mode = WAL;`
  - `PRAGMA busy_timeout = 5000;`
- **Atomic Transactions:** All multi-table writes run inside `BEGIN IMMEDIATE ... COMMIT` (with automatic `ROLLBACK` on error).
- **Backup & Restore:**
  - Backups export a versioned JSON/SQLite package with `schema_version`, `backup_version`, timestamp, and SHA-256 checksum.
  - Restore validates structure, version, `PRAGMA integrity_check`, and required tables before creating a local safety backup and performing an atomic staged swap.
