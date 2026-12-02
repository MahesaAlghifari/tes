# Phase 3.6B — Synthetic Dataset Preparation Report

**Document ID:** `15-PHASE3-6B-SYNTHETIC-DATASET-PREPARATION-REPORT.md`  
**Phase:** `Phase 3.6B — Synthetic Dataset Preparation for SUN89 User Manual Screenshot Staging`  
**Prerequisites:** [15-PHASE3-6A-STAGING-INFRASTRUCTURE-REPORT.md](./15-PHASE3-6A-STAGING-INFRASTRUCTURE-REPORT.md), [14-PHASE3-5-STAGING-ENVIRONMENT-PREPARATION-REPORT.md](./14-PHASE3-5-STAGING-ENVIRONMENT-PREPARATION-REPORT.md), [11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md](./11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md), [07-SCREENSHOT-MAPPING.md](./07-SCREENSHOT-MAPPING.md)  
**Operational Safety Guarantee:** Zero read, copy, import, query, or modification of `server/data/database.sqlite`, `.env`, `server/uploads`, `server/backups`, or Git history. No tests, builds, lint, typecheck, or app runtime startup executed.

---

## 1. Phase Objective

Menyiapkan dataset **100% fiktif, sintetis, deterministik, dan konsisten lintas modul** di dalam lingkungan staging terisolasi yang telah dibangun pada Phase 3.6A, untuk mendukung produksi screenshot User Manual SUN89 (`SS-001` s.d. `SS-042` dan skenario `FIN-SCN-01` s.d. `FIN-SCN-10`) tanpa menyentuh database operasional.

---

## 2. Phase 3.6A Infrastructure Review Summary

Inspeksi statis dilakukan terhadap seluruh komponen Phase 3.6A sebelum penulisan dataset builder:
- **[env.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/config/env.ts):** Aktivasi mode staging via `SUN89_STAGING_MODE === "1"`. Ketika aktif, `loadEnvironmentFile()` melewati `.env` root dan `server/.env`, getter `CONFIG.DB_PATH` / `CONFIG.UPLOAD_DIR` / `CONFIG.BACKUP_DIR` tidak lagi melakukan fallback ke direktori operasional, dan `validateEnv()` blok 9 menolak path kosong, `:memory:`, `file:`, atau path di dalam `server/data`, `server/uploads`, atau `server/backups`.
- **[db.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts):** `getDb()` dan `getReadOnlyDb()` mengeksekusi **`Safety Guard 0` (`assertSafeStagingDbPath`)** yang memblokir target `server/data/database.sqlite` (beserta `-wal`, `-shm`, `-journal`) maupun path apa pun di dalam direktori operasional melalui resolusi ancestor realpath dan perbandingan case-insensitive di Windows.
- **[stagingInit.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/stagingInit.ts):** Menginisialisasi skema aplikasi (`initDatabase({ runSchema: true, allowOperationalWrite: false, targetPath: safeDbPath })`) dan menjalankan `seedDatabase()` pada SQLite staging terisolasi.
- **[staging-orchestrator.cjs](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/staging-orchestrator.cjs):** Menetapkan root default di `os.tmpdir()/sun89_manual_staging`, menolak seluruh path di dalam `projectRoot` maupun direktori operasional, mewajibkan port staging eksplisit (`3100` / `3101`, menolak `3000` / `3001`), serta menyediakan mode `--init-only` (`npm run staging:init`) dan `--reset` (`npm run staging:reset`).
- **[vite.config.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/vite.config.ts) & [package.json](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/package.json):** Mendukung port dinamis (`VITE_DEV_PORT`, `VITE_API_PROXY_TARGET`) dengan penolakan port `3000`/`3001` serta `strictPort: true` di staging mode.

Tidak ditemukan celah keamanan isolasi pada artefak Phase 3.6A.

---

## 3. Staging Isolation Safeguards Reviewed

Selain mengandalkan pengaman Phase 3.6A, builder dataset sintetis (`stagingSyntheticDataset.ts`) menerapkan validasi mandiri fail-closed sebelum menulis satu pun file atau baris SQL:
1. Memastikan `process.env.SUN89_STAGING_MODE === "1"`.
2. Memanggil `assertSafeStagingDbPath(dbPath)` untuk memastikan `DB_PATH` bukan kosong/`:memory:`/`file:` dan berada di luar `server/data|uploads|backups`.
3. Memverifikasi ketiga target (`DB_PATH`, `UPLOAD_DIR`, `BACKUP_DIR`) melalui ancestor `fs.realpathSync` berada di luar `CONFIG.PROJECT_ROOT` maupun direktori operasional.
4. Membungkus penulisan SQLite di dalam `runInTransaction(...)` serta melakukan penghitungan ulang saldo berjalan via `recalculateKasKantorRunningBalances` dan `recalculateKasMessengerRunningBalances`.

**Catatan Konfirmasi Pra-Eksekusi Penulisan Database (Wajib Bagian 12):**
- **Resolved Staging DB Path:** `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\staging.sqlite`
- **Resolved Staging Upload Dir:** `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\uploads`
- **Resolved Staging Backup Dir:** `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\backups`
- **Staging Mode Confirmation:** Dijalankan eksklusif lewat `npm run staging:init` (`scripts/staging-orchestrator.cjs --init-only`), yang menyuntikkan `SUN89_STAGING_MODE="1"`, `SUN89_SKIP_DOTENV="1"`, dan `ALLOW_OPERATIONAL_WRITE="false"`.
- **Path Safety Determination:** **AMAN (TERISOLASI)** — Berada pada drive `C:` di luar `PROJECT_ROOT` (`D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be`) dan terpisah total dari `server/data`, `server/uploads`, serta `server/backups`.
- **Initialization & Builder Method:** `stagingInit.ts` -> `initDatabase(runSchema: true, allowOperationalWrite: false)` -> `seedDatabase()` -> `populateStagingSyntheticDataset()` -> `closeDb()`.

---

## 4. Dataset Architecture

Dataset dipisahkan jelas menjadi tiga lapisan dalam [stagingSyntheticDataset.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/stagingSyntheticDataset.ts) tanpa mengubah `server/src/database/seed.ts` maupun repositori produksi:

1. **Layer A — Baseline Staging Dataset:** Menggantikan entitas default yang berpotensi spesifik (`CUST-0001`/`0002`, nomor rekening & nama bank spesifik di `payment_methods`) di dalam database staging saja dengan identitas, metode pembayaran, pelanggan, akun pelanggan web, kendaraan, dan konfigurasi tarif layanan/Samsat yang 100% fiktif.
2. **Layer B — Finance Scenario Dataset (`FIN-SCN-01`..`FIN-SCN-10`):** Menyediakan transaksi terkontrol yang saling terhubung antara `orders`, `finance_invoices`, `invoice_payments`, `kas_kantor`, `pengeluaran`, `kas_messenger`, `internal_transfers`, `messenger_reimbursements`, `laba_rugi_snapshots`, `order_cost_revisions`, dan `audit_logs`.
3. **Layer C — Screenshot State Preparation (`SS-001`..`SS-042`):** Menyediakan cakupan simultan seluruh Stage 1–8 (`Verifikasi`, `Penjadwalan`, `Verifikasi Dokumen`, `Proses Samsat`, `Verifikasi Ulang`, `Supervisi`, `Pengantaran`, `Dokumen Telah Diterima`), arsip, batal, penugasan kurir, kendala lapangan, dan berkas biner PNG/PDF ber-watermark `"CONTOH DOKUMEN"` / `"CONTOH STRUK"`.

---

## 5. Synthetic Dataset Inventory

| Entitas | Jumlah / Cakupan | Contoh Identitas Fiktif (Non-PII) |
|---|---|---|
| **Employees (`employees`)** | 6 karyawan (`EMP-0001`..`EMP-0006`) | `SVP Demo`, `Admin Demo`, `Finance Demo`, `Kurir Demo 01`, `Kurir Demo 02`, `Kurir Demo Cadangan` (NIK `0000000000000001`..`06`, Tgl Lahir `1990-01-01`) |
| **Users (`users`)** | 6 akun login internal (`administrator`, `admin`, `finance`, `messenger`) | `svp.demo@contoh.local`, `admin.demo@contoh.local`, `finance.demo@contoh.local`, `kurir1.demo@contoh.local`, `kurir2.demo@contoh.local`, `messenger.demo@contoh.local` |
| **Messenger Profiles (`messengers`)** | 3 profil kurir (`MSG-0001`..`MSG-0003`) | Plat operasional `B 9001 DEM`, `B 9002 DEM`, `B 9003 DEM` |
| **Customers & Web Accounts** | 6 pelanggan + 2 `customer_accounts` | `Budi Santoso`, `Siti Aminah`, `Andi Wijaya`, `PT Contoh Sejahtera`, `Dewi Lestari`, `Rudi Hartono` (`*@contoh.local`) |
| **Vehicles (`vehicles`)** | 14 kendaraan R4 & R2 | `B 1234 XYZ` s.d. `B 9900 ZEE` (rangka `MHKDEMO...`, mesin `1NRDEMO...`) |
| **Payment Methods (`payment_methods`)** | 5 metode (4 Aktif, 1 Nonaktif) | `Tunai (Kas Kantor)`, `Transfer Bank Contoh A` (`0000-1111-0001`), `Transfer Bank Contoh B` (`0000-2222-0002`), `QRIS Contoh SUN89`, `Transfer Bank Contoh Lama` (Nonaktif) |
| **Master Services, Wilayah & Samsat** | 8 layanan kanonis + 514 Kab/Kota + 514 kantor Samsat + override tarif | Tarif custom `service_pricing_configs` (Jaktim & Jaksel) + 4 `samsat_operational_tariffs` di Jaktim |
| **Orders & Invoices** | 14 order (`ORD-1126-001`..`014`) & 14 invoice (`INV-1126-001`..`014`) | Periode November 2026, mencakup ke-8 kategori Data Penjualan |
| **Watermarked Sample Documents** | 7 berkas fisik di `UPLOAD_DIR` + metadata `documents` & `order_documents` | 6 PNG (`validatePngStructure`-valid) + 1 PDF (`validatePdfStructure`-valid) bertanda **`CONTOH DOKUMEN`** / **`CONTOH STRUK`** |

---

## 6. `FIN-SCN-01` Through `FIN-SCN-10` Preparation Summary

| Skenario | Order / Referensi Utama | Status & Implementasi Data Staging |
|---|---|---|
| **`FIN-SCN-01`** *(Fully Paid)* | `ORD-1126-001` / `INV-1126-001` (`Budi Santoso`, `B 1234 XYZ`, R4) | Tagihan `Rp 2.750.000` (Pokok `2.450.000`, Jasa `250.000`, Antar `50.000`), dibayar `2.750.000` (`Transfer Bank Contoh A`), Stage 5–6 disetujui, `Stage 8 (Arsip)`, profit terealisasi `250.000`, tercatat di `laba_rugi_snapshots`. |
| **`FIN-SCN-02`** *(Underpayment)* | `ORD-1126-002` / `INV-1126-002` (`Siti Aminah`, `B 2345 ABC`, R4) | Total `Rp 4.500.000`, DP terverifikasi `2.000.000`, Sisa `2.500.000` (`PARTIAL` / `Kurang Bayar`), Stage 5 & 6 disetujui (`Stage 7`), tombol `Bayar / Lunasi` aktif + struk dummy. |
| **`FIN-SCN-03`** *(Unpaid / Final Cost Pending)* | `ORD-1126-003` / `INV-1126-003` (`Andi Wijaya`, `B 3456 DEF`, R2) | Skema `Bayar di Akhir`, Estimasi `Rp 850.000`, Dibayar `Rp 0`, `is_draft_estimate = 1`, `PENDING_VERIFICATION`, masih di `Stage 4 (Proses Samsat)` sehingga tombol terkunci `Menunggu Biaya Final`. |
| **`FIN-SCN-04`** *(Overpayment & Cashback)* | `ORD-1126-004` *(Pending)* & `ORD-1126-011` *(Completed History)* | `ORD-1126-004`: Final `Rp 4.650.000`, DP `Rp 5.000.000`, `overpayment = Rp 350.000`, `refundStatus = PENDING`, Stage 5–6 lolos (`Siap Cairkan`). `ORD-1126-011`: Overpayment `Rp 200.000` berstatus `PROCESSED` & `cashback_completion_status = COMPLETED` untuk tab **Riwayat Cashback** & **Voucher Refund A5**. |
| **`FIN-SCN-05`** *(Cancelled & Refund)* | `ORD-1126-005` / `INV-1126-005` (`Dewi Lestari`, `B 5678 JKL`, R2) | Order `Dibatalkan`, invoice `CANCELLED`, DP diterima `Rp 500.000` di `kas_kantor`, muncul di antrean refund `Cashback Terpending` (`remainingRefund = 500.000`) & omzet `0` di `Data Penjualan`. |
| **`FIN-SCN-06`** *(Cost Anomaly `S > T`)* | `ORD-1126-006` / `INV-1126-006` (`Rudi Hartono`, `B 6789 MNO`, R4) | DP Lunas `Rp 3.000.000` dengan biaya aktual Samsat `Rp 3.200.000` (`S > T`) pada Stage 5 `Verifikasi Ulang`, `profit_status = HOLD_ANOMALY`, plus entri `order_cost_revisions` `REV-DEMO-006`. Tampil di `Profit Terpending` & Stage 5 warning `Melebihi`. |
| **`FIN-SCN-07`** *(Kas Kantor)* | `kas_kantor` & `pengeluaran` | `MODAL_AWAL` `Debit` `Rp 25.000.000` + arus masuk pembayaran terverifikasi + 3 beban operasional (`Listrik & Internet` `750.000`, `Kertas & Tinta` `300.000`, `Konsumsi Loket` `150.000`) dengan saldo berjalan terhitung ulang (`0` drift). |
| **`FIN-SCN-08`** *(Kas Messenger & Claims)* | `MSG-0001` (`Kurir Demo 01`) & `REIMB-DEMO-001`..`003` | `internal_transfers` Top-Up `Rp 500.000` (`Kas Kantor` -> `Kas Messenger`) + 3 klaim kurir: `Diajukan` (`75.000` BBM + struk), `Disetujui` (`45.000` Parkir & Tol), dan `Dibayar` (`60.000` Fotokopi/Materai terhubung ke baris `Kredit` `kas_messenger`). |
| **`FIN-SCN-09`** *(Cashback Void by SVP)* | `ORD-1126-009` / `INV-1126-009` + `audit_logs` | Payout `payout-demo-void-009` (`250.000`) bertanda `VOIDED` oleh `SVP Demo`, dilengkapi jurnal pembalik `Debit` `250.000` di `kas_kantor` serta baris `audit_logs` `VOID_CASHBACK_PAYOUT` (untuk modal `Log Audit Void` & `Riwayat Aktivitas`). |
| **`FIN-SCN-10`** *(Multi-Draft 3-Tab Data Penjualan)* | Referensi master & order (`FINANCE_ADD_PAGE`) | Seluruh data pendukung backend (`payment_methods`, `samsat_offices`, `services`, `service_pricing_configs`, penomoran order, berkas contoh) siap; catatan: state multi-draft aktif pada `FinanceAddPage.tsx` bersifat *transient in-memory React state* (tidak ada tabel draft di DB). |

---

## 7. Order Stage 1–8 Dataset Summary

| Stage | Nama Stage | Order Contoh | Kondisi Visual yang Didukung |
|---|---|---|---|
| **1** | `Verifikasi` | `ORD-1126-007` | Menunggu verifikasi DP `Rp 500.000` (`MENUNGGU_VERIFIKASI` + `"CONTOH STRUK"`) |
| **2** | `Penjadwalan` | `ORD-1126-008`, `ORD-1126-012` | `008` belum ditugaskan (`Tugaskan` / Open Pool candidate); `012` terjadwal ke `Kurir Demo 01` |
| **3** | `Verifikasi Dokumen` | `ORD-1126-010` | Dokumen awal `BEFORE` `"CONTOH DOKUMEN"` siap verifikasi |
| **4** | `Proses Samsat` | `ORD-1126-003`, `ORD-1126-013` | `003` komponen berjalan; `013` berstatus `Terkendala` untuk `Pulihkan Kendala` |
| **5** | `Verifikasi Ulang` | `ORD-1126-006` | Anomali `S > T` (`Melebihi Harga Dasar`) + `order_cost_revisions` |
| **6** | `Supervisi` | `ORD-1126-009` | Lulus Stage 5, menunggu otorisasi `SVP Demo` (`Read-Only Supervisi` / `Setujui`) |
| **7** | `Pengantaran` | `ORD-1126-002`, `ORD-1126-004` | Penugasan pengantaran kurir (`Kurir Demo 01` & `02`) & kesiapan pelunasan/cashback |
| **8 (Aktif)** | `Dokumen Telah Diterima` | `ORD-1126-014` | Siap tombol & modal `Arsipkan` (`SS-015`) |
| **8 (Arsip)** | `Selesai (Arsip)` | `ORD-1126-001`, `ORD-1126-011` | Tampil penuh di `Order History` dengan rekap `BEFORE` vs `AFTER` |
| **Batal** | `Dibatalkan` | `ORD-1126-005` | Status batal + antrean refund DP `Rp 500.000` |

---

## 8. Messenger Dataset Summary

- **Direct Assignment:** `Kurir Demo 01` (`EMP-0004`, `MSG-0001`) memiliki 3 tugas aktif (`ORD-1126-012` Jemput, `ORD-1126-003` Proses Samsat, `ORD-1126-002` Antar Hasil) dan 1 riwayat selesai (`ORD-1126-001`). `Kurir Demo 02` (`EMP-0005`, `MSG-0002`) memiliki tugas `ORD-1126-013` (`Terkendala`), `ORD-1126-004` Pengantaran, serta riwayat `ORD-1126-010`.
- **Self-Claim Pool Candidate (`NBC-02`):** `ORD-1126-008` (`Stage 2`, `Antar Jemput`, belum di-assign) siap di DB, namun endpoint API `messengerService.getMyTasks()` saat ini hanya mengembalikan tugas yang sudah di-assign ke `employeeId` (didokumentasikan sebagai blocker `SS-017`).
- **Klaim Biaya & Kas Messenger (`FIN-SCN-08`):** 3 klaim pada status berbeda (`Diajukan`, `Disetujui`, `Dibayar`) serta top-up saldo `Rp 500.000` mendukung KPI `Klaim Cair`, `Messenger Task`, `Messenger History`, dan `Kas Messenger`.

---

## 9. Dashboard Dataset Summary

- **Main Dashboard (`SS-006`):** Order aktif & selesai pada bulan November 2026 mengisi 3 kartu KPI (`Berkas Aktif`, `Total Client`, `Task Pending`), grafik tren & distribusi 8 layanan, reminder kalender dari `jatuhTempo` & `tanggalJemput`/`tanggalProsesSamsat`, serta 5 aktivitas terbaru dari `audit_logs`.
- **Dashboard Messenger (`SS-038`):** KPI `Tugas Selesai`, `Tugas Aktif`, dan `Klaim Cair` memiliki dukungan data lengkap pada `Kurir Demo 01`; namun secara UI belum tersedia halaman terpisah (`BLOCKED` di level UI layout untuk fase berikutnya).

---

## 10. Master Data & Management Dataset Summary

- **Master Data (`SS-032`..`SS-035`, `SS-042`):** 8 layanan kanonis (`services`), 514 `wilayah_administratif`, 514 `samsat_offices`, 5 metode pembayaran sintetis (`payment_methods`), `estimation_templates`, `samsat_pricing`, `service_pricing_configs` (Jakarta Timur & Selatan), dan `samsat_operational_tariffs` (override Jakarta Timur).
- **Management (`SS-036`, `SS-037`, `SS-040`, `SS-041`):** 6 karyawan fiktif (`NIK 0000...`), 6 akun pengguna internal demo, 2 akun pelanggan web fiktif, konfigurasi hak akses `role_permissions` (`admin`, `finance`, `messenger`), `notification_logs`, dan 5 jejak audit sintetis lintas role.

---

## 11. Dataset Builder Files Created or Modified

| Status | File | Fungsi |
|---|---|---|
| **Created** | [server/src/database/stagingSyntheticDataset.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/stagingSyntheticDataset.ts) | Builder dataset sintetis terisolasi (Layer A/B/C), validasi guard fail-closed, generator PNG/PDF watermark `CONTOH DOKUMEN / SAMPLE`, & rekalkulasi saldo kas. |
| **Modified** | [server/src/database/stagingInit.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/stagingInit.ts) | Memanggil `populateStagingSyntheticDataset()` setelah `seedDatabase()` pada DB staging terisolasi (dapat dilewati dengan `--baseline-only`). |
| **Created** | [docs/user-manual/15-PHASE3-6B-SYNTHETIC-DATASET-PREPARATION-REPORT.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/user-manual/15-PHASE3-6B-SYNTHETIC-DATASET-PREPARATION-REPORT.md) | Laporan resmi persiapan dataset sintetis Phase 3.6B. |
| **Modified** | [docs/user-manual/README.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/user-manual/README.md) | Menambahkan entri laporan Phase 3.6B. |

---

## 12. Staging Database Initialization & Population Status

- **Command Executed (Dataset Initialization Only):** `npm run staging:init` (`node scripts/staging-orchestrator.cjs --init-only`) — keluar dengan **exit code `0`**.
- **Resolved Target Paths Verified Before & During Write:**
  - `Staging Root`: `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging`
  - `Staging DB`: `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\staging.sqlite`
  - `Staging Uploads`: `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\uploads`
  - `Staging Backups`: `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\backups`
- **Observed Population Output:**
  - `14` orders (`ORD-1126-001`..`014`)
  - `14` invoices (`INV-1126-001`..`014`)
  - `11` `invoice_payments` (`10` terverifikasi + `1` menunggu verifikasi Stage 1)
  - `18` `kas_kantor` rows (`MODAL_AWAL`, arus masuk pembayaran, 3 beban kantor, refund, top-up, reversal void)
  - `2` `kas_messenger` rows (top-up + pencairan klaim)
  - `3` `messenger_reimbursements` (`Diajukan`, `Disetujui`, `Dibayar`)
  - `7` watermarked sample files (`6` PNG + `1` PDF) tersimpan pada direktori `uploads` terisolasi.
- **No-Testing & No-Launch Compliance:** Aplikasi staging (`npm run staging:start`) **tidak dijalankan**, serta tidak ada unit test, integration test, E2E/Playwright, build, lint, typecheck, maupun skrip verifikasi yang dieksekusi.

---

## 13. Screenshot ID Readiness Matrix (`SS-001` – `SS-042`)

| ID | Modul / Fokus | Status Kesiapan Data | Catatan Dataset & Prasyarat |
|---|---|---|---|
| **`SS-001`** | Login Page (Light Mode) | **`BLOCKED`** | Akun demo tersedia di staging DB, namun `/login` default ke Dark Mode (`ThemeProvider.tsx`) tanpa toggle UI pra-login (kendala kode/browser Phase 3.7). |
| **`SS-002`** | Header, Sidebar & Live Sync | **`DATA READY`** | 4 role akun demo, notifikasi aktif, & konfigurasi shell siap. |
| **`SS-003`** | Profil Pengguna | **`DATA READY`** | `Admin Demo`, statistik dari 14 order sintetis siap. |
| **`SS-004`** | Pengaturan Akun & Notifikasi | **`DATA READY`** | `notification_settings` sintetis (`@contoh.local`) & kredensial staging siap. |
| **`SS-005`** | Notifikasi & Riwayat Email | **`DATA READY`** | Invoice belum lunas (`FIN-SCN-03`) + 2 `notification_logs` siap. |
| **`SS-006`** | Dashboard Utama | **`DATA READY`** | KPI, grafik 8 layanan, kalender reminder Nov 2026, & 5 `audit_logs` siap. |
| **`SS-007`** | Buat Order Step 1 | **`DATA READY`** | 8 layanan kanonis, 514 wilayah/Samsat, & 6 pelanggan fiktif siap. |
| **`SS-008`** | Buat Order Step 2 Ringkasan | **`DATA READY`** | `QRIS Contoh SUN89`, `service_pricing_configs`, & `samsat_pricing` siap. |
| **`SS-009`** | Order Tracking Stage 1 | **`DATA READY`** | `ORD-1126-007` + pembayaran pending `500.000` + `"CONTOH STRUK"`. |
| **`SS-010`** | Order Tracking Stage 2 | **`DATA READY`** | `ORD-1126-008` (belum ditugaskan) & `ORD-1126-012` (`Kurir Demo 01`). |
| **`SS-011`** | Order Tracking Stage 3 | **`DATA READY`** | `ORD-1126-010` + `order_documents` `"CONTOH DOKUMEN"` `BEFORE`. |
| **`SS-012`** | Order Tracking Stage 4 | **`DATA READY`** | `ORD-1126-003` (proses aktif) & `ORD-1126-013` (`Terkendala`). |
| **`SS-013`** | Order Tracking Stage 5 | **`DATA READY`** | `ORD-1126-006` (`FIN-SCN-06` anomali `S > T`) + `REV-DEMO-006`. |
| **`SS-014`** | Order Tracking Stage 6 | **`DATA READY`** | `ORD-1126-009` menunggu approval `SVP Demo`. |
| **`SS-015`** | Order Tracking Stage 7 & 8 | **`DATA READY`** | `ORD-1126-002`/`004` (Stage 7), `ORD-1126-014` (Stage 8 aktif), `ORD-1126-001` (Arsip). |
| **`SS-016`** | Order History & Rekap Docs | **`DATA READY`** | `ORD-1126-001` & `011` (Arsip) dengan lampiran `BEFORE` + `AFTER` sample. |
| **`SS-017`** | Messenger Daftar Tugas (Hybrid) | **`BLOCKED`** | Kandidat Open Pool (`ORD-1126-008`) ada di DB, tetapi `messengerService.getMyTasks()` memfilter hanya order yang di-assign (butuh perbaikan API di fase lanjutan). |
| **`SS-018`** | Messenger Antar / Jemput | **`DATA READY`** | `ORD-1126-012` (Jemput) & `ORD-1126-002` (Antar Hasil) pada `EMP-0004`. |
| **`SS-019`** | Messenger Proses Samsat | **`DATA READY`** | `ORD-1126-003` komponen Samsat aktif pada `EMP-0004`. |
| **`SS-020`** | Messenger Pengajuan Biaya | **`DATA READY`** | `FIN-SCN-08` 3 klaim + struk BBM `"CONTOH STRUK"`. |
| **`SS-021`** | Messenger Task (Admin) | **`DATA READY`** | Kombinasi `Tugaskan` (`008`), `Alihkan`/`Ambil Alih` (`012`/`003`/`002`), & `Terkendala` (`013`). |
| **`SS-022`** | Messenger History | **`DATA READY`** | `MSG-0001`..`0003`, `MTASK-004`/`005` selesai, klaim & buku kas kurir. |
| **`SS-023`** | Finance Profit | **`DATA READY`** | `FIN-SCN-01` (`ORD-1126-001`), `004`, `011`, `014` breakdown metode bayar contoh. |
| **`SS-024`** | Finance Kas Messenger & Reimb | **`DATA READY`** | `FIN-SCN-08` top-up `500.000`, `TRF-DEMO-001`, & 3 klaim pada tabel + aksi review/bayar. |
| **`SS-025`** | Finance Kas Kantor | **`DATA READY`** | `FIN-SCN-07` `MODAL_AWAL` `25.000.000`, 3 kategori pengeluaran, arus masuk/refund/reversal. |
| **`SS-026`** | Finance Data Penjualan | **`DATA READY`** | Seluruh 8 kategori layanan kanonis terisi (`ORD-1126-001`..`014`), termasuk batal (`005`). |
| **`SS-027`** | Finance Form 3-Tab (`+ Tambah`) | **`PARTIAL`** | Referensi DB (`FIN-SCN-10`) lengkap, namun multi-draft UI tersimpan di state memori React (`FinanceAddPage.tsx`), tidak ada tabel draft DB. |
| **`SS-028`** | Finance Detail Penjualan | **`DATA READY`** | `ORD-1126-002` & `001` lengkap faktur, rekening contoh, berkas dummy, & audit log. |
| **`SS-029`** | Belum & Kurang Bayar + A5 + Void | **`DATA READY`** | Kontras `ORD-1126-003` terkunci vs `002` aktif + `FIN-SCN-09` `VOID_CASHBACK_PAYOUT` log. |
| **`SS-030`** | Finance Profit Terpending | **`DATA READY`** | `FIN-SCN-06` `ORD-1126-006` lunas tagihan awal dengan biaya Samsat overrun `3.200.000`. |
| **`SS-031`** | Finance Laba Rugi & Drill-Down | **`DATA READY`** | Rekonsiliasi Nov 2026 antara `FIN-SCN-01`, `06`, `07`, dan `08`. |
| **`SS-032`** | Master Data Layanan | **`DATA READY`** | 8 layanan kanonis beserta persyaratan dari baseline seed. |
| **`SS-033`** | Master Data Metode Pembayaran | **`DATA READY`** | 5 metode pembayaran sintetis (4 Aktif, 1 Nonaktif, rekening `0000-...`). |
| **`SS-034`** | Master Data Biaya Layanan | **`DATA READY`** | `service_pricing_configs` (Jakarta Timur & Selatan) + `estimation_templates`. |
| **`SS-035`** | Master Data Harga Dasar Samsat | **`DATA READY`** | `samsat_pricing` + 4 override `samsat_operational_tariffs` (Jakarta Timur). |
| **`SS-036`** | Manajemen Karyawan & Pengguna | **`DATA READY`** | 6 karyawan (`NIK 0000...`), 6 pengguna internal, 2 `customer_accounts`. |
| **`SS-037`** | Manajemen Hak Akses & Audit | **`DATA READY`** | `role_permissions` & `audit_logs` siap. |
| **`SS-038`** | Dashboard Messenger (`Option A`) | **`BLOCKED`** | Counter/KPI `Kurir Demo 01` siap di DB, namun tampilan halaman terpadu Dashboard Messenger belum tersedia di UI tanpa perubahan kode frontend. |
| **`SS-039`** | Finance Cashback Terpending | **`DATA READY`** | `ORD-1126-004` (`Pending`), `005` (`Refund Batal`), `011` (`Riwayat Cashback` + Voucher A5), `009` (`Void SVP`). |
| **`SS-040`** | Manajemen Hak Akses | **`DATA READY`** | Matriks `role_permissions` untuk `admin`, `finance`, `messenger`. |
| **`SS-041`** | Manajemen Riwayat Aktivitas | **`DATA READY`** | 5 entri `audit_logs` lintas 4 role termasuk `VOID_CASHBACK_PAYOUT`. |
| **`SS-042`** | Master Data Wilayah & Samsat | **`DATA READY`** | 514 `wilayah_administratif` & 514 `samsat_offices` dari baseline seed. |

**Ringkasan Kesiapan (`SS-001`..`SS-042`):** **38 `DATA READY`**, **1 `PARTIAL`** (`SS-027`), **3 `BLOCKED`** (`SS-001`, `SS-017`, `SS-038` — akibat keterbatasan UI/API yang teridentifikasi sebelum capture, bukan karena data).

---

## 14. Blockers

1. **`SS-001` (`Lim-LightLogin`):** `ThemeProvider.tsx` default ke `"dark"` tanpa kontrol toggle di halaman `/login` pra-autentikasi.
2. **`SS-017` (`Lim-HybridPoolAPI`):** `server/src/services/messengerService.ts` (`getMyTasks()`) hanya mengembalikan order ter-assign, menyembunyikan Open Pool dalam mode API.
3. **`SS-038` (`Lim-DashMsgLayout`):** KPI/counter Dashboard Messenger terpisah di header Workspace dan `MessengerProfileView`, membutuhkan keputusan atau komponen UI terpadu di fase perbaikan.
4. **`SS-027` (`State Memori Multi-Draft`):** `FinanceAddPage.tsx` menyimpan tab draft aktif di state React lokal tanpa persistensi DB, sehingga penangkapan state multi-draft memerlukan pembukaan form dan penambahan tab draft saat sesi capture nanti.

---

## 15. Remaining Business-Confirmation Items

Seluruh item kebijakan Finance yang tercatat pada `NBC-10` ([11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md](./11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md)) tetap dipertahankan sebagaimana dokumen tanpa mengarang resolusi kebijakan baru:
- Jadwal resmi rekonsiliasi kas harian & tutup buku bulanan (`Closing`).
- SOP internal pengajuan & eksekusi `Void Pembayaran Invoice` / `Void Reimbursement` vs `Void Cashback`.
- Batas otorisasi nominal pengeluaran Kas Kantor & Top-Up Kas Messenger yang memerlukan persetujuan SVP.

---

## 16. Recommended Next Phase

Jangan memulai capture screenshot sebelum prasyarat non-dataset diselesaikan pada fase terpisah yang disetujui (**Phase 3.7 — Pre-Capture UI/API Staging Fixes**):
1. Penambahan dukungan **Open Pool** pada `messengerService.getMyTasks()` (`SS-017`).
2. Mekanisme **Light Mode** deterministik pada `/login` (`SS-001`).
3. Konfirmasi/penyesuaian tampilan **Dashboard Messenger** (`SS-038`).
4. Setelah disetujui, jalankan `npm run staging:start` (`3100`/`3101`) terhadap `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\staging.sqlite` untuk memproduksi `SS-001`..`SS-042`.
