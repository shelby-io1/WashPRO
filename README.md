# WashPRO — Offline-First Car Wash Business Management App

**WashPRO** is a production-ready, single-owner, fully offline Android business management application built with **React Native (Expo)**, **TypeScript**, **Expo Router**, and **SQLite (`expo-sqlite`)**.

All core operations—wash recording, daily summaries, customers & multi-vehicle tracking, immutable PDF invoices, payments, customer credit, cashbook, expenses, employees, attendance, salaries & advances, weighted-average inventory costing, reports, and checksum-verified backups—work **100% offline** with default currency **PKR** (stored as integer paisa) and timezone **Asia/Karachi**.

---

## 1. Prerequisites & Installation

- **Node.js LTS** (v20+ / v24+ recommended)
- **npm** (v10+)
- **Android Studio / Android SDK** (for local emulator or USB device debugging)
- **EAS CLI** (for Android APK & AAB builds): `npm install -g eas-cli`

### Install Dependencies

```bash
npm install
```

---

## 2. Running the Development App

Start the Metro bundler:

```bash
npm start
```

Run directly on a connected Android device or emulator:

```bash
npm run android
```

> **Note:** For full production verification (native SQLite persistence, PDF generation, Android share sheet / WhatsApp sharing, document picker backup/restore, and airplane-mode testing), always test using a **Development Build** or **Preview APK** on a real Android device rather than Expo Go alone.

---

## 3. Running Automated Tests & TypeScript Checks

WashPRO includes an automated SQLite integration test suite covering migrations, foreign-key integrity, wash math, daily summary overlap protection, immutable invoice snapshots, FIFO credit settlement, income/expense reversals, cashbook transfers, salary advance reconciliation, weighted-average inventory costing, PIN verification, and atomic backup/restore.

```bash
# Strict TypeScript check
npm run typecheck

# Full automated integration test suite (runs against real SQLite)
npm test
```

---

## 4. Android Builds with EAS Build

Log in to your Expo account and link the project once:

```bash
eas login
eas build:configure
```

### 4.1 Development APK (with Dev Client)

```bash
eas build --platform android --profile development
```

### 4.2 Preview APK (Direct Side-Load Testing on Real Android Devices)

```bash
eas build --platform android --profile preview
```

Download the generated `.apk` from EAS and install it on your Android phone for real-device testing.

### 4.3 Production Android App Bundle (`.aab` for Google Play)

```bash
eas build --platform android --profile production
```

---

## 5. Offline & Real-Device Verification Checklist

Before deploying to daily business use, verify on a physical Android device:

1. **Airplane Mode Test:** Enable Airplane Mode and verify Dashboard, New Wash, Customers/Vehicles, Daily Summary, PDF Invoice generation, Expenses, Cashbook, Attendance, Salaries, Inventory, Reports, and Local Backup export all work without internet.
2. **Persistence Test:** Force-close WashPRO and reopen it; confirm all saved records, theme preference, and PIN lock persist cleanly.
3. **WhatsApp Sharing Test:** Turn internet back on, open any issued invoice, tap **Generate Offline PDF**, then tap **Share PDF (WhatsApp / Android Share)**, pick WhatsApp, choose a recipient, and confirm manual sending.
4. **Backup & Restore Test:** Export a backup from **More → Backup & Restore**, verify the JSON file is saved/shared, then test restoring it on a test device.

---

## 6. Backup & Restore Guide

- **Export Backup:** Go to **More → Backup & Restore → Export Verified Backup**. WashPRO runs `PRAGMA integrity_check` and `PRAGMA foreign_key_check`, exports all 39 business tables with a SHA-256 checksum, validates the written file on disk, logs it in `backup_history`, and opens Android's native share sheet so you can copy it to Google Drive, email, or a PC.
- **Restore Backup:** Go to **More → Backup & Restore → Restore from Backup File**. WashPRO validates the JSON format, backup version, schema version, required tables, and SHA-256 checksum before asking for confirmation. It saves a local pre-restore safety backup and executes an **atomic** transaction with `PRAGMA foreign_key_check`—rolling back completely if any consistency check fails.

---

## 7. Architecture & Database Overview

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the complete architectural specification, including:

- **4-Layer Separation:** Presentation (`app/`, `src/components/`) → Business Services (`src/services/`) → Repositories (`src/database/repositories/`) → SQLite (`src/database/`).
- **SQLite Schema:** 41 relational tables + 34 indexes + 5 single-source-of-truth reporting views (`src/database/schema/001_initial_schema.sql`), running with `PRAGMA foreign_keys = ON`, `PRAGMA journal_mode = WAL`, and `PRAGMA busy_timeout = 5000`.
- **Zero Floating-Point Money:** All monetary amounts are stored as integer paisa (`Rs. 1,000.50 = 100050`), and inventory quantities as integer milli-units (`1.000 L = 1000`).
- **Mandatory Financial Invariants:** Strict separation of Revenue Earned vs. Cash Received, zero double-counting of credit collections, salary advances, daily summaries, or inventory purchases, immutable invoice snapshots, and reversal-based financial corrections.

---

## 8. Known Limitations

- **Local-Only Storage:** WashPRO intentionally uses no cloud backend or remote database. If the Android device is lost, damaged, or factory-reset without an exported backup, business data cannot be recovered.
- **SQLite Encryption at Rest:** Standard `expo-sqlite` is used without SQLCipher encryption at rest; device-level Android disk encryption + WashPRO's optional salted Local PIN lock protect access on the device.
- **Local PIN Recovery:** Because WashPRO is 100% offline and stores only a salted iterated SHA-256 verifier (never plaintext), a forgotten PIN cannot be reset remotely. Keep regular off-device backups.
- **WhatsApp Sharing:** Uses Android's native share sheet (`expo-sharing`). The owner manually selects WhatsApp and confirms sending; WashPRO never claims automatic background delivery.
