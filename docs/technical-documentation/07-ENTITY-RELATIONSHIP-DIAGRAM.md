# 07 — Entity Relationship Diagram (ERD)

> **Basis Bukti:** Disusun murni dari definisi `FOREIGN KEY ... REFERENCES` pada `server/src/database/schema.ts` + skrip migrasi (`-- FK Enforced --`) serta pola query JOIN/lookup SQL pada `server/src/repositories/*.ts` dan `server/src/services/*.ts` (`-- Logical Relationship --`).

---

## 1. Legenda Jenis Relasi

| Gaya Garis Mermaid | Arti Teknis | Pembuktian |
|---|---|---|
| **`\|\|--o{` / `\|\|--o\|`** *(garis utuh)* | **FK Enforced** — Foreign Key didefinisikan eksplisit pada DDL SQLite (`PRAGMA foreign_keys = ON`). | `REFERENCES ...` di `schema.ts` / `migrations/` |
| **`\|\|..o{` / `\|\|..o\|`** *(garis putus-putus)* | **Logical Relationship** — Tidak ada constraint `FOREIGN KEY` di DDL, tetapi berelasi di level query/aplikasi (pencocokan ID, `order_no`, `invoice_no`, `reimbursement_id`). | Repository SQL `WHERE`/`JOIN` & *backfill logic* |

---

## 2. Full Database ERD (Ringkasan Keterhubungan Lintas Domain)

Diagram berikut meringkas seluruh relasi kunci antardomain tanpa mencantumkan semua kolom atribut non-key agar tetap terbaca:

```mermaid
erDiagram
    employees ||--o| users : "FK employee_id"
    employees ||--o| messengers : "FK employee_id"
    employees ||--o{ orders : "FK created_by_employee_id"
    employees ||--o{ order_status_history : "FK diubah_oleh_employee_id"
    employees ||--o{ samsat_operational_tariffs : "FK created_by / updated_by"
    employees ||--o{ kas_kantor : "FK penanggung_jawab_employee_id"
    employees ||--o{ pengeluaran : "FK penanggung_jawab_employee_id"
    employees ||--o{ invoice_payments : "FK verified_by_employee_id"
    employees ||--o{ messenger_reimbursements : "FK approved_by_employee_id"
    employees ||--o{ laba_rugi_snapshots : "FK locked_by_employee_id"
    employees ||--o{ document_tickets : "FK issued_by"

    customers ||--o{ customer_accounts : "FK customer_id"
    customers ||--o{ vehicles : "FK customer_id"
    customers ||--o{ orders : "FK customer_id"
    customers ||--o{ finance_invoices : "FK customer_id"
    customers ||--o{ laba_rugi_snapshots : "FK customer_id"

    vehicles ||--o{ orders : "FK vehicle_id"
    services ||--o{ orders : "FK service_id"
    services ||--o{ finance_invoices : "FK service_id"
    services ||--o{ laba_rugi_snapshots : "FK service_id"
    services ||--o{ biaya_layanan : "FK service_id"
    services ||--o{ aturan_estimasi : "FK service_id"
    services ||--o{ master_proses_samsat : "FK service_id"
    services ||..o{ service_pricing_configs : "Logical service_id"

    wilayah_administratif ||--o{ samsat_offices : "FK kode_kabupaten_kota"
    samsat_offices ||--o{ orders : "FK samsat_asal_id / samsat_tujuan_id"
    samsat_offices ||--o{ samsat_operational_tariffs : "FK samsat_id"
    samsat_offices ||..o{ service_pricing_configs : "Logical samsat_id"
    samsat_pricing ||--o{ samsat_operational_tariffs : "FK pricing_item_id"

    orders ||--o{ order_status_history : "FK order_no"
    orders ||--o{ order_timeline_processes : "FK order_no"
    orders ||--o{ order_cost_revisions : "FK order_no"
    orders ||--o{ order_corrections : "FK order_no"
    orders ||--o{ order_documents : "FK order_no"
    orders ||--o{ document_tickets : "FK order_no"
    orders ||--o{ messenger_tasks : "FK order_no"
    orders ||--o{ documents : "FK order_no"
    orders ||--o{ invoice_payments : "FK order_no"
    orders ||--o| laba_rugi_snapshots : "FK order_no"
    orders ||..o| finance_invoices : "Logical order_no (1:1 intent)"

    messengers ||--o{ messenger_tasks : "FK messenger_id"
    messengers ||--o{ messenger_reimbursements : "FK messenger_id"
    messengers ||--o{ kas_messenger : "FK messenger_id"
    messengers ||--o{ internal_transfers : "FK messenger_id"

    finance_invoices ||--o{ invoice_payments : "FK invoice_no"
    finance_invoices ||--o{ documents : "FK invoice_id"

    payment_methods ||--o{ invoice_payments : "FK metode_pembayaran_id"
    payment_methods ||--o{ kas_kantor : "FK payment_method_id"
    payment_methods ||--o{ kas_messenger : "FK payment_method_id"
    payment_methods ||--o{ pengeluaran : "FK payment_method_id"

    kas_kantor ||--o{ invoice_payments : "FK kas_kantor_id / reversal_kas_id"
    kas_kantor ||--o{ internal_transfers : "FK kas_kantor_id"
    kas_messenger ||--o{ internal_transfers : "FK kas_messenger_id"
    documents ||--o{ invoice_payments : "FK document_id"
    messenger_reimbursements ||--o{ pengeluaran : "FK reimbursement_id"
    messenger_reimbursements ||..o{ kas_messenger : "Logical reimbursement_id"
```

---

## 3. Domain ERD

### 3.1 User, Employees, Customers & RBAC ERD

```mermaid
erDiagram
    employees {
        TEXT id PK
        TEXT nik_ktp UK
        TEXT nama_lengkap
        TEXT no_hp
        TEXT tgl_lahir
        TEXT jabatan
        TEXT wilayah
    }
    users {
        INTEGER id PK
        TEXT employee_id FK
        TEXT email UK
        TEXT password_hash
        TEXT jabatan
        TEXT role
        TEXT status
    }
    role_permissions {
        TEXT role PK
        TEXT permissions_json
        TEXT updated_by
    }
    customers {
        TEXT id PK
        TEXT tipe_pelanggan
        TEXT nama_lengkap
        TEXT nomor_wa
        TEXT email
    }
    customer_accounts {
        TEXT id PK
        TEXT customer_id FK
        TEXT email UK
        TEXT status_akun
    }
    vehicles {
        TEXT id PK
        TEXT customer_id FK
        TEXT nopol UK
        TEXT r4_r2
        TEXT nama_pemilik_stnk
    }

    employees ||--o| users : "ON DELETE SET NULL"
    customers ||--o{ customer_accounts : "ON DELETE CASCADE"
    customers ||--o{ vehicles : "FK customer_id"
    users }o..|| role_permissions : "Logical role"
```

### 3.2 Core Order & Operational ERD

```mermaid
erDiagram
    orders {
        TEXT order_no PK
        TEXT service_id FK
        TEXT customer_id FK
        TEXT vehicle_id FK
        TEXT samsat_asal_id FK
        TEXT samsat_tujuan_id FK
        TEXT created_by_employee_id FK
        INTEGER current_step
        TEXT current_stage_name
        TEXT payment_status
        INTEGER is_archived
        TEXT data_json
    }
    order_status_history {
        INTEGER id PK
        TEXT order_no FK
        INTEGER step_sebelumnya
        INTEGER step_baru
        TEXT stage_name
        TEXT diubah_oleh_employee_id FK
    }
    order_timeline_processes {
        INTEGER id PK
        TEXT order_no FK
        TEXT nama_proses
        INTEGER urutan
        TEXT status
    }
    order_cost_revisions {
        TEXT id PK
        TEXT order_no FK
        TEXT item_key
        TEXT source_layer
        REAL proposed_price
        TEXT approval_status
        TEXT actor_employee_id
    }
    order_corrections {
        TEXT id PK
        TEXT order_no FK
        TEXT category
        TEXT linked_duplicate_order_no
        TEXT status
    }

    orders ||--o{ order_status_history : "ON DELETE CASCADE"
    orders ||--o{ order_timeline_processes : "ON DELETE CASCADE"
    orders ||--o{ order_cost_revisions : "ON DELETE CASCADE"
    orders ||--o{ order_corrections : "ON DELETE CASCADE"
    orders ||..o{ order_corrections : "Logical linked_duplicate_order_no"
```

### 3.3 Finance & Cash Ledger ERD

```mermaid
erDiagram
    finance_invoices {
        INTEGER id PK
        TEXT invoice_no UK
        TEXT order_no
        TEXT service_id FK
        TEXT customer_id FK
        TEXT status
        REAL total_tagihan
        REAL dibayar
        REAL sisa
        REAL profit_final
        TEXT data_json
    }
    invoice_payments {
        INTEGER id PK
        TEXT payment_id UK
        TEXT invoice_no FK
        TEXT order_no FK
        TEXT metode_pembayaran_id FK
        TEXT document_id FK
        INTEGER kas_kantor_id FK
        INTEGER reversal_kas_id FK
        TEXT verified_by_employee_id FK
        REAL nominal
        INTEGER is_void
        TEXT idempotency_key UK
    }
    payment_methods {
        TEXT id PK
        TEXT nama_metode
        TEXT bank
        TEXT nomor_rekening
        TEXT status
    }
    kas_kantor {
        INTEGER id PK
        TEXT tanggal
        REAL debit
        REAL kredit
        REAL saldo
        TEXT order_no
        TEXT invoice_no
        TEXT penanggung_jawab_employee_id FK
        TEXT payment_method_id FK
    }
    kas_messenger {
        INTEGER id PK
        TEXT tanggal
        TEXT messenger_id FK
        TEXT payment_method_id FK
        REAL debit
        REAL kredit
        REAL total
        TEXT order_no
        TEXT reimbursement_id
    }
    pengeluaran {
        INTEGER id PK
        TEXT tanggal
        REAL nominal
        TEXT reimbursement_id FK
        TEXT penanggung_jawab_employee_id FK
        TEXT payment_method_id FK
        TEXT order_no
        TEXT invoice_no
    }
    internal_transfers {
        TEXT id PK
        TEXT messenger_id FK
        INTEGER kas_messenger_id FK
        INTEGER kas_kantor_id FK
        INTEGER amount
        TEXT status
        TEXT idempotency_key UK
    }
    laba_rugi_snapshots {
        INTEGER id PK
        TEXT order_no UK
        TEXT customer_id FK
        TEXT service_id FK
        TEXT locked_by_employee_id FK
        REAL laba_bersih
    }

    finance_invoices ||--o{ invoice_payments : "ON DELETE CASCADE"
    payment_methods ||--o{ invoice_payments : "FK metode_pembayaran_id"
    payment_methods ||--o{ kas_kantor : "FK payment_method_id"
    payment_methods ||--o{ kas_messenger : "FK payment_method_id"
    payment_methods ||--o{ pengeluaran : "FK payment_method_id"
    kas_kantor ||--o{ invoice_payments : "FK kas_kantor_id / reversal_kas_id"
    kas_kantor ||--o{ internal_transfers : "FK kas_kantor_id"
    kas_messenger ||--o{ internal_transfers : "FK kas_messenger_id"
    finance_invoices ||..o{ kas_kantor : "Logical invoice_no"
    finance_invoices ||..o{ pengeluaran : "Logical invoice_no"
```

### 3.4 Master Data & Pricing ERD

```mermaid
erDiagram
    services {
        TEXT id PK
        TEXT kode_layanan UK
        TEXT nama_layanan UK
        TEXT kategori
        TEXT requirements
    }
    wilayah_administratif {
        TEXT kode_kabupaten_kota PK
        TEXT kode_provinsi
        TEXT nama_provinsi
        TEXT nama_kabupaten_kota
        TEXT jenis_wilayah
    }
    samsat_offices {
        TEXT id PK
        TEXT name
        TEXT kode_kabupaten_kota FK
        TEXT maps_url
    }
    samsat_pricing {
        TEXT id PK
        TEXT nama_item
        TEXT kategori
        TEXT tipe_kendaraan
        INTEGER biaya_dasar
        INTEGER biaya_dasar_r2
        TEXT data_json
    }
    samsat_operational_tariffs {
        TEXT id PK
        TEXT samsat_id FK
        TEXT pricing_item_id FK
        TEXT tipe_kendaraan
        INTEGER nominal
        TEXT created_by_employee_id FK
        TEXT updated_by_employee_id FK
    }
    service_pricing_configs {
        TEXT id PK
        TEXT service_id
        TEXT samsat_id
        REAL biaya_jasa
        REAL biaya_antar_jemput
        TEXT data_json
    }
    estimation_templates {
        TEXT id PK
        TEXT service_type
        TEXT tipe_kendaraan
        REAL koefisien_denda
        TEXT data_json
    }

    wilayah_administratif ||--o{ samsat_offices : "FK kode_kabupaten_kota"
    samsat_offices ||--o{ samsat_operational_tariffs : "ON DELETE RESTRICT"
    samsat_pricing ||--o{ samsat_operational_tariffs : "ON DELETE RESTRICT"
    services ||..o{ service_pricing_configs : "Logical service_id"
    samsat_offices ||..o{ service_pricing_configs : "Logical samsat_id"
```

*(Catatan: Tabel legacy `biaya_layanan`, `aturan_estimasi`, `master_proses_samsat` ber-FK ke `services(id)`, sedangkan `harga_dasar_samsat` berdiri sendiri tanpa FK).*

### 3.5 Messenger, Documents & Notifications/Audit ERD

```mermaid
erDiagram
    messengers {
        TEXT id PK
        TEXT employee_id FK
        TEXT status_tugas
    }
    messenger_tasks {
        TEXT id PK
        TEXT order_no FK
        TEXT messenger_id FK
        TEXT tipe_tugas
        TEXT status
    }
    messenger_reimbursements {
        TEXT id PK
        TEXT employee_id
        TEXT order_no
        TEXT messenger_id FK
        TEXT approved_by_employee_id FK
        INTEGER pengeluaran_id
        INTEGER kas_messenger_id
        TEXT status
    }
    documents {
        TEXT id PK
        TEXT order_no FK
        TEXT invoice_id FK
        TEXT storage_name UK
        TEXT sha256
    }
    order_documents {
        TEXT id PK
        TEXT order_no FK
        TEXT arah_dokumen
        TEXT status_verifikasi
    }
    document_tickets {
        TEXT ticket_code PK
        TEXT order_no FK
        TEXT issued_by FK
        INTEGER is_redeemed
    }

    messengers ||--o{ messenger_tasks : "FK messenger_id"
    messengers ||--o{ messenger_reimbursements : "FK messenger_id"
    messenger_reimbursements ||..o| pengeluaran : "Logical pengeluaran_id"
    messenger_reimbursements ||..o| kas_messenger : "Logical kas_messenger_id"
```

*(Tabel mandiri tanpa FK: `audit_logs`, `security_audit_logs`, `notification_settings`, `notification_logs`, `idempotency_keys`, `file_deletion_jobs`, `schema_migrations`, dan `harga_dasar_samsat` — terhubung hanya secara logis lewat ID aktor/entitas string).*

---

## 4. Ringkasan Perbedaan FK-Enforced vs. Logical Relationship & Batasan

| Pasangan Entitas | Jenis Relasi | Status Penegakan & Observasi Sumber |
|---|---|---|
| `orders` ↔ `finance_invoices` (`order_no`) | **Logical** | Tidak ada `FOREIGN KEY` maupun `UNIQUE` constraint default pada `finance_invoices.order_no` di `schema.ts:582–598` (`UNIQUE idx_invoices_order_unique` didefinisikan di migrasi `2026-11-12-001` terpisah). |
| `service_pricing_configs` ↔ `services` / `samsat_offices` | **Logical** | Tidak ada `FOREIGN KEY` di `schema.ts:850–860`; integritas diperiksa di kode `wilayahController.ts:260` & `dbServiceRepository.ts:212`. |
| `kas_kantor` / `pengeluaran` / `kas_messenger` ↔ `orders` / `finance_invoices` | **Logical** | Kolom `order_no` & `invoice_no` ditambahkan sebagai teks tanpa `FOREIGN KEY` (`schema.ts:1416–1442`). |
| `messenger_reimbursements` ↔ `pengeluaran` / `kas_messenger` | **Logical & Partial FK** | `pengeluaran.reimbursement_id` memiliki **FK ke `messenger_reimbursements(id)`** (`schema.ts:1226`), sedangkan `messenger_reimbursements.pengeluaran_id` & `kas_messenger_id` dan `kas_messenger.reimbursement_id` tidak memiliki FK eksplisit. |
| `order_cost_revisions.actor_employee_id` / `approved_by_employee_id` | **Logical** | Hanya `order_no` yang ber-FK (`ON DELETE CASCADE`), kolom employee ID berupa string bebas. |
| `audit_logs`, `security_audit_logs`, `documents.uploaded_by_id` | **Logical** | Menyimpan `user_id`/`uploaded_by_id` dalam string (mis. `"usr-1"` atau `"SYSTEM_MIGRATION"`), bukan integer FK. |
