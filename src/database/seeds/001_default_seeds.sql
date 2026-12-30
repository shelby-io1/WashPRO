-- =============================================================================
-- WashPRO — Default Production Seed Data
-- Contains ONLY required reference/system records (NO fake transactions).
-- Idempotent via INSERT OR IGNORE.
-- =============================================================================

-- 1. Business & App Settings Singletons
INSERT OR IGNORE INTO business_settings (
  id, business_name, owner_name, phone, whatsapp_number, address,
  currency_code, currency_symbol, timezone, invoice_prefix, invoice_footer,
  default_invoice_auto_generate, regular_customer_wash_threshold, created_at, updated_at
) VALUES (
  1, 'WashPRO Car Wash', '', '', '', '',
  'PKR', 'Rs.', 'Asia/Karachi', 'WPRO', 'Thank you for choosing us!',
  1, 5, datetime('now'), datetime('now')
);

INSERT OR IGNORE INTO app_settings (
  id, theme_mode, date_format, currency_show_decimals, pin_enabled,
  demo_data_seeded, created_at, updated_at
) VALUES (
  1, 'light', 'DD/MM/YYYY', 0, 0, 0, datetime('now'), datetime('now')
);

-- 2. Default Cash Accounts
INSERT OR IGNORE INTO cash_accounts (
  id, name, account_type, opening_balance_paisa, opening_balance_date,
  is_default, is_active, created_at, updated_at
) VALUES
  ('acct_cash_drawer', 'Cash Drawer', 'cash', 0, date('now'), 1, 1, datetime('now'), datetime('now')),
  ('acct_bank_main',   'Bank Account', 'bank', 0, date('now'), 0, 1, datetime('now'), datetime('now'));

-- 3. Default Payment Methods
INSERT OR IGNORE INTO payment_methods (
  id, name, method_type, default_cash_account_id, is_active, sort_order, created_at, updated_at
) VALUES
  ('pm_cash',     'Cash',          'cash',          'acct_cash_drawer', 1, 1, datetime('now'), datetime('now')),
  ('pm_bank',     'Bank Transfer', 'bank',          'acct_bank_main',   1, 2, datetime('now'), datetime('now')),
  ('pm_jazzcash', 'JazzCash',      'mobile_wallet', 'acct_bank_main',   1, 3, datetime('now'), datetime('now')),
  ('pm_easypaisa','EasyPaisa',     'mobile_wallet', 'acct_bank_main',   1, 4, datetime('now'), datetime('now'));

-- 4. Default Vehicle Types
INSERT OR IGNORE INTO vehicle_types (id, name, sort_order, is_active, created_at, updated_at) VALUES
  ('vt_motorcycle', 'Motorcycle', 1, 1, datetime('now'), datetime('now')),
  ('vt_rickshaw',   'Rickshaw',   2, 1, datetime('now'), datetime('now')),
  ('vt_small_car',  'Small Car',  3, 1, datetime('now'), datetime('now')),
  ('vt_sedan',      'Sedan',      4, 1, datetime('now'), datetime('now')),
  ('vt_suv',        'SUV',        5, 1, datetime('now'), datetime('now')),
  ('vt_jeep',       'Jeep',       6, 1, datetime('now'), datetime('now')),
  ('vt_pickup',     'Pickup',     7, 1, datetime('now'), datetime('now')),
  ('vt_van',        'Van',        8, 1, datetime('now'), datetime('now')),
  ('vt_other',      'Other',      9, 1, datetime('now'), datetime('now'));

-- 5. Default Service Categories
INSERT OR IGNORE INTO service_categories (id, name, description, sort_order, is_active, created_at, updated_at) VALUES
  ('scat_wash',      'Wash',            'Exterior, interior, and full wash services', 1, 1, datetime('now'), datetime('now')),
  ('scat_detailing', 'Detailing',       'Deep interior detailing and restoration',    2, 1, datetime('now'), datetime('now')),
  ('scat_polish',    'Polish & Wax',    'Body polish, waxing, and protection',        3, 1, datetime('now'), datetime('now')),
  ('scat_engine',    'Engine & Under',  'Engine bay and underbody cleaning',          4, 1, datetime('now'), datetime('now')),
  ('scat_other',     'Other Services',  'Miscellaneous car care services',            5, 1, datetime('now'), datetime('now'));

-- 6. Default Income Categories
INSERT OR IGNORE INTO income_categories (id, name, description, is_active, created_at, updated_at) VALUES
  ('icat_extra_service', 'Additional Service Income', 'Non-wash miscellaneous services', 1, datetime('now'), datetime('now')),
  ('icat_product_sale',  'Product Sales',             'Retail sale of car care products', 1, datetime('now'), datetime('now')),
  ('icat_other',         'Other Income',              'Other business income',            1, datetime('now'), datetime('now'));

-- 7. Default Expense Categories
INSERT OR IGNORE INTO expense_categories (id, name, description, is_cogs, is_active, created_at, updated_at) VALUES
  ('ecat_electricity', 'Electricity',        'Utility electricity bills',           0, 1, datetime('now'), datetime('now')),
  ('ecat_water',       'Water',              'Water supply and tanker charges',     0, 1, datetime('now'), datetime('now')),
  ('ecat_rent',        'Rent',               'Shop and premises rent',              0, 1, datetime('now'), datetime('now')),
  ('ecat_maintenance', 'Maintenance',        'General facility maintenance',        0, 1, datetime('now'), datetime('now')),
  ('ecat_equipment',   'Equipment Repairs',  'Pressure washer and pump repairs',    0, 1, datetime('now'), datetime('now')),
  ('ecat_transport',   'Transportation',     'Fuel and delivery transport costs',   0, 1, datetime('now'), datetime('now')),
  ('ecat_other',       'Other Expenses',     'Miscellaneous operating expenses',    0, 1, datetime('now'), datetime('now'));

-- 8. Default Inventory Categories
INSERT OR IGNORE INTO inventory_categories (id, name, description, is_active, created_at, updated_at) VALUES
  ('invcat_shampoo',   'Shampoos & Detergents', 'Car wash shampoos and foam liquids', 1, datetime('now'), datetime('now')),
  ('invcat_polish',    'Wax & Polish',          'Body wax, compound, and tire shine', 1, datetime('now'), datetime('now')),
  ('invcat_interior',  'Interior Care',         'Dashboard and upholstery cleaners',  1, datetime('now'), datetime('now')),
  ('invcat_cloths',    'Cloths & Brushes',      'Microfiber towels, sponges, brushes',1, datetime('now'), datetime('now')),
  ('invcat_other',     'Other Supplies',        'Other consumables and materials',    1, datetime('now'), datetime('now'));

-- 9. Reusable Walk-In Customer & Credit Account
INSERT OR IGNORE INTO customers (
  id, customer_number, full_name, is_walk_in, status, created_at, updated_at
) VALUES (
  'cust_walkin', 'WALK-IN', 'Walk-In Customer', 1, 'active', datetime('now'), datetime('now')
);

INSERT OR IGNORE INTO credit_accounts (id, customer_id, created_at, updated_at) VALUES
  ('cred_walkin', 'cust_walkin', datetime('now'), datetime('now'));

-- 10. Document Sequences
INSERT OR IGNORE INTO document_sequences (seq_key, prefix, current_year, last_number, updated_at) VALUES
  ('invoice',  'WPRO', CAST(strftime('%Y', 'now') AS INTEGER), 0, datetime('now')),
  ('wash',     'WSH',  CAST(strftime('%Y', 'now') AS INTEGER), 0, datetime('now')),
  ('receipt',  'RCPT', CAST(strftime('%Y', 'now') AS INTEGER), 0, datetime('now')),
  ('purchase', 'PUR',  CAST(strftime('%Y', 'now') AS INTEGER), 0, datetime('now')),
  ('customer', 'CUST', CAST(strftime('%Y', 'now') AS INTEGER), 0, datetime('now'));
