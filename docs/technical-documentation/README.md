# Dokumentasi Teknis Admin SUN89 — Indeks & Peta Jalan

> **Status Proyek Dokumentasi:** **Phase I — Technical Consolidation & Cross-Document Audit (Selesai — Seluruh Roadmap A–I Tuntas)** *(melanjutkan Phase A–H)*  
> **Lingkup:** Proyek dokumentasi teknis terpisah berbasis inspeksi langsung kode sumber dan konfigurasi repositori **Admin SUN89 — Biro Jasa Management System**.  
> **Pemisahan Proyek:** Dokumentasi ini terpisah dari paket *User Manual*, publikasi PDF pengguna, *Practical User Guides*, serta dokumen *Business Review* di `docs/user-manual/`.

---

## 1. Tujuan Dokumentasi Teknis

Dokumentasi teknis ini disusun untuk memberikan referensi arsitektural yang akurat, faktual, dan dapat ditelusuri ke kode sumber aktual bagi pengembang (*developer*), pemelihara sistem (*technical maintainer*), analis sistem, dan tim *DevOps/deployment* untuk memahami struktur teknis, ketergantungan antarkomponen, integrasi eksternal, serta kesenjangan dokumentasi yang ada di dalam repositori.

---

## 2. Prinsip & Batasan Penyusunan

1. **Berbasis Bukti Kode Sumber (*Source-Code Grounded*):** Seluruh komponen, dependensi, jalur masuk (*entry point*), skema database, relasi, dan integrasi didokumentasikan berdasarkan berkas kode (`src/`, `server/src/`, `scripts/`, `deploy/`) dan konfigurasi proyek (`package.json`, `tsconfig.json`, `vite.config.ts`).
2. **Pemisahan Fakta vs. Inferensi:** Temuan terverifikasi langsung dibedakan dari inferensi desain maupun kondisi belum terkonfirmasi (*Partially confirmed / Unknown*), termasuk mencatat secara jujur pola hibrida, *logical relationship*, maupun anomali yang benar-benar ada di kode.
3. **Tanpa Eksposur Rahasia & Data Operasional:** Tidak membaca berkas `.env`, kredensial, token, isi database operasional/staging, maupun menjalankan *build*, *test*, *lint*, atau *runtime server*.
4. **Cakupan Bertahap:** **Phase A** mencakup pemetaan arsitektur tingkat tinggi dan inventaris teknis; **Phase B** mencakup struktur database, 43 tabel kamus data, ERD (*FK Enforced* vs. *Logical*), struktur kolom JSON, dan migrasi database; **Phase C** mencakup alur pengguna, alur bisnis berbasis 4 peran + portal publik, siklus order 8 tahap, tugas kurir, transaksi keuangan, master data/RBAC, dokumen/notifikasi/audit, *cross-role handoff*, serta penanganan *exception*; **Phase D** memetakan pergerakan data aktual, transformasi & serialisasi, *layer bypass* (klien & server), transaksi SQLite, sinkronisasi `LiveSyncManager`, *trace tables*, dan propagasi/pemulihan *error*; **Phase E** memetakan kontrak HTTP aktual seluruh **183 *endpoint* kanonik** (+22 *alias mount* = **205 *endpoint* terpasang**), *middleware pipeline*, validator, *error catalog*, diskrepansi kode/Frontend, dan selisih terhadap `documentation/openapi.yaml`; **Phase F** mengaudit arsitektur keamanan statis, PBKDF2-SHA512 & siklus JWT HS256, RBAC & `role_permissions`, cakupan middleware 183+22 endpoint, pola IDOR/BOLA & eskalasi, *boundary* Public API, serta katalog **24 temuan keamanan (`SEC-01` s.d. `SEC-24`)**; **Phase G** mendokumentasikan aturan bisnis Stage 1–8 & `Datang Langsung`, **24 entri formula harga/estimasi/COGS/keuangan**, `runInTransaction`/idempotensi/OCC/Web Locks, logika kurir/master data, serta katalog **30 diskrepansi logika bisnis (`BL-DISC-01` s.d. `BL-DISC-30`)**; **Phase H** mendokumentasikan arsitektur *deployment* & topologi *runtime*, kontrak variabel lingkungan (`process.env.*` & `import.meta.env.*`), *build* & `deploy.sh`, persistensi SQLite & *storage*, *backup*/*DR*, batas *reverse proxy*, **24 diskrepansi deployment (`DEP-DISC-01` s.d. `DEP-DISC-24`)**, serta **12 ketidaktahuan infrastruktur (`INFRA-UNK-01` s.d. `INFRA-UNK-12`)**; sedangkan **Phase I** mengonsolidasikan peta cakupan `01`–`63`, audit konsistensi lintas-dokumen (**16 temuan `XDOC-01` s.d. `XDOC-16`**), registri induk **104 diskrepansi Phase D–H** (`14` klaster `XREF-01..14`), registri **44 item *unknown*/keterbatasan**, peta rujukan kanonik, & panduan pemeliharaan dokumentasi teknis.

---

## 3. Daftar Dokumen Phase A (`docs/technical-documentation/`)

| Dokumen | Judul & Deskripsi Singkat | Status |
|---|---|---|
| **[`README.md`](./README.md)** | Indeks utama, tujuan, status fase saat ini, tautan dokumen, dan peta jalan Phase A–I. | Selesai (Phase A) |
| **[`01-SYSTEM-ARCHITECTURE.md`](./01-SYSTEM-ARCHITECTURE.md)** | Gambaran sistem menyeluruh, *technology stack* aktual, diagram arsitektur sistem (Mermaid), relasi komunikasi, serta keterbatasan yang teridentifikasi. | Selesai (Phase A) |
| **[`02-TECHNICAL-INVENTORY.md`](./02-TECHNICAL-INVENTORY.md)** | Peta struktur direktori repositori, inventaris *tech stack* (berstatus *Confirmed* / *Partially confirmed* / *Unknown*), inventaris modul bisnis/teknis, akses database tingkat tinggi, dan integrasi eksternal. | Selesai (Phase A) |
| **[`03-FRONTEND-ARCHITECTURE.md`](./03-FRONTEND-ARCHITECTURE.md)** | Arsitektur Frontend React SPA: *entry point*, inisialisasi sesi & store, *routing*, *desktop shell* vs. *messenger workspace*, *state/context*, akses API hibrida, diagram Frontend (Mermaid), serta keterbatasan. | Selesai (Phase A) |
| **[`04-BACKEND-ARCHITECTURE.md`](./04-BACKEND-ARCHITECTURE.md)** | Arsitektur Backend Express.js & SQLite: *entry point*, middleware keamanan/rate-limit/error, registrasi *route*, pola *controller/service/repository/storage*, akses database & migrasi tingkat tinggi, diagram Backend (Mermaid), serta keterbatasan. | Selesai (Phase A) |
| **[`05-PHASE-A-SYSTEM-MAPPING-REPORT.md`](./05-PHASE-A-SYSTEM-MAPPING-REPORT.md)** | Laporan penyelesaian Phase A: ringkasan cakupan, temuan arsitektur utama, daftar *documentation gaps*, ketidakpastian, kepatuhan batasan ruang lingkup, dan rekomendasi fase berikutnya. | Selesai (Phase A) |

---

## 3B. Daftar Dokumen Phase B (`docs/technical-documentation/`)

| Dokumen | Judul & Deskripsi Singkat | Status |
|---|---|---|
| **[`06-DATABASE-OVERVIEW.md`](./06-DATABASE-OVERVIEW.md)** | Gambaran umum SQLite (`node:sqlite`), `PRAGMA`, manajemen transaksi `BEGIN IMMEDIATE`/`SAVEPOINT`, 9 domain database, dan inventaris 43 tabel. | Selesai (Phase B) |
| **[`07-ENTITY-RELATIONSHIP-DIAGRAM.md`](./07-ENTITY-RELATIONSHIP-DIAGRAM.md)** | Diagram ERD Lengkap & 5 ERD per Domain (Mermaid) dengan pemisahan *FK Enforced* vs. *Logical Relationship* serta ringkasan ketidakkonsistenan FK. | Selesai (Phase B) |
| **[`08-DATA-DICTIONARY.md`](./08-DATA-DICTIONARY.md)** | Kamus data lengkap seluruh 43 tabel (kolom, tipe, nullable, PK/FK/UQ/CHK, default, indeks sekunder, dan observasi tabel terhapus/non-schema). | Selesai (Phase B) |
| **[`09-JSON-AND-SEMISTRUCTURED-DATA.md`](./09-JSON-AND-SEMISTRUCTURED-DATA.md)** | Inventaris 19 kolom JSON/serialized pada 19 tabel, pola sinkronisasi kolom SQL vs `data_json`, aturan validasi, dan contoh struktur hasil rekonstruksi kode. | Selesai (Phase B) |
| **[`10-DATABASE-MIGRATIONS.md`](./10-DATABASE-MIGRATIONS.md)** | Dokumentasi 4 mekanisme migrasi hibrida, struktur `schema_migrations`, kontrak Phase 3B (`M1–M5`), dan status eksekusi seluruh skrip migrasi. | Selesai (Phase B) |
| **[`11-PHASE-B-DATABASE-REPORT.md`](./11-PHASE-B-DATABASE-REPORT.md)** | Laporan penyelesaian Phase B: ringkasan cakupan, berkas sumber terinspeksi, temuan database utama, keterbatasan, kepatuhan batasan, dan rekomendasi Phase C. | Selesai (Phase B) |

---

## 3C. Daftar Dokumen Phase C (`docs/technical-documentation/`)

> **Cakupan Workflow Phase C:** Autentikasi & Sesi, Navigasi & Dashboard, Siklus Order 1–8 + Revisi/Koreksi, Workspace Kurir & Reimbursement, Keuangan/Invoice/Kas/Void/Laba Rugi, Master Data/HR/RBAC/Permanent Erasure, Dokumen/Notifikasi/Audit, serta *Cross-Role Handoff* & *Exception Flows*.

| Dokumen | Judul & Deskripsi Singkat | Status |
|---|---|---|
| **[`12-USER-FLOW-OVERVIEW.md`](./12-USER-FLOW-OVERVIEW.md)** | Ruang lingkup Phase C, identifikasi 4 peran kanonikal & portal publik, perbandingan UI vs. backend, entry routing, dan peta keterhubungan lintas modul. | Selesai (Phase C) |
| **[`13-AUTHENTICATION-AND-APPLICATION-FLOW.md`](./13-AUTHENTICATION-AND-APPLICATION-FLOW.md)** | Alur login, verifikasi user SQLite per-request, boot *fail-closed* RBAC, navigasi, Dashboard, `LiveSyncManager`, dan API portal pelanggan publik. | Selesai (Phase C) |
| **[`14-ORDER-WORKFLOW.md`](./14-ORDER-WORKFLOW.md)** | Siklus Order 8 tahap (termasuk jalur `Datang Langsung` → Stage 3), idempotensi pembuatan order, aturan maju/rollback, Stage 6 SVP-only, revisi biaya Stage 4–6, koreksi, arsip & hapus. | Selesai (Phase C) |
| **[`15-MESSENGER-WORKFLOW.md`](./15-MESSENGER-WORKFLOW.md)** | Alur kerja kurir berbasis `orders.data_json`: `Daftar Tugas` (pool/assign), `Jemput Dokumen`, `Proses Samsat`, *Right of First Refusal*, `Jemput Hasil Samsat`, `Pengantaran`, reimbursement via `kas_messenger`, & handoff ke Admin/SVP. | Selesai (Phase C) |
| **[`16-FINANCE-WORKFLOW.md`](./16-FINANCE-WORKFLOW.md)** | Alur tagihan & kalkulasi kanonikal, pencatatan & 2 jalur verifikasi bayar, Data Penjualan 3-tab, Cashback/Refund OCC + `payoutIntentManager`, Void SVP-only, Kas Kantor, Pengeluaran, Kas Messenger, Permanent Delete Ledger, & Laba Rugi. | Selesai (Phase C) |
| **[`17-MASTER-DATA-AND-ADMIN-WORKFLOW.md`](./17-MASTER-DATA-AND-ADMIN-WORKFLOW.md)** | Alur CRUD Master Layanan, Harga Dasar R4/R2 & Tarif Samsat, Biaya Layanan, Wilayah/Samsat, Metode Pembayaran, Estimation Master, Karyawan, Pengguna, Akun Web Pelanggan, RBAC `AccessManagement`, & Permanent Erasure. | Selesai (Phase C) |
| **[`18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md`](./18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md)** | Alur upload & validasi *magic-bytes*, disk storage + cleanup yatim, tiket akses *in-memory* 60s, notifikasi UI vs. log SMTP, serta audit trail imutabel (`405`). | Selesai (Phase C) |
| **[`19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md`](./19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md)** | Peta terpadu 7 *cross-role handoff* (`H1–H7`), klasifikasi *exception* validasi/otorisasi/konkurensi/keuangan, dan diagram recovery *payout intent*. | Selesai (Phase C) |
| **[`20-PHASE-C-WORKFLOW-REPORT.md`](./20-PHASE-C-WORKFLOW-REPORT.md)** | Laporan penyelesaian Phase C: berkas terinspeksi, cakupan workflow, ringkasan temuan, diskrepansi UI/backend/manual, item `Unknown`, kepatuhan batasan, dan rekomendasi Phase D. | Selesai (Phase C) |

---

## 3D. Daftar Dokumen Phase D (`docs/technical-documentation/`)

> **Cakupan Data Flow & Observasi Arsitektur Phase D:** Peta pergerakan data lintas lapisan aktual, identifikasi *direct fetch* pada store & *service bypass* pada controller, pemisahan kalkulasi server vs. klien, mekanisme transaksi `BEGIN IMMEDIATE`/`SAVEPOINT`, OCC + Web Locks (`UNKNOWN_OUTCOME`), streaming tiket *in-memory* → Blob URL, serta sinkronisasi `LiveSyncManager` + *trace tables*.

| Dokumen | Judul & Deskripsi Singkat | Status |
|---|---|---|
| **[`21-APPLICATION-DATA-FLOW-OVERVIEW.md`](./21-APPLICATION-DATA-FLOW-OVERVIEW.md)** | Ruang lingkup Phase D, model 3 jalur arsitektur aktual (*Repository*, *Direct Fetch*, *Controller Bypass*), *persistence boundaries*, & peta keseluruhan sistem. | Selesai (Phase D) |
| **[`22-FRONTEND-DATA-FLOW.md`](./22-FRONTEND-DATA-FLOW.md)** | Alur hidrasi *fail-closed*, transport Provider vs. *Direct Fetch*, drift `auth_token` & timeout, mutasi *Optimistic/Pessimistic/Fire-and-Forget*, & sinkronisasi antar-store. | Selesai (Phase D) |
| **[`23-API-REQUEST-LIFECYCLE.md`](./23-API-REQUEST-LIFECYCLE.md)** | Siklus 18 langkah request–response API, mutasi header struktural, variasi *response envelope* (termasuk non-standar `wilayahController`), & propagasi error. | Selesai (Phase D) |
| **[`24-BACKEND-DATA-FLOW.md`](./24-BACKEND-DATA-FLOW.md)** | Pipeline backend, peta lengkap *bypass* controller/raw SQL, manajemen transaksi `BEGIN IMMEDIATE` / `SAVEPOINT` + karantina koneksi, dan transformasi WIB/UTC. | Selesai (Phase D) |
| **[`25-ORDER-DATA-FLOW.md`](./25-ORDER-DATA-FLOW.md)** | Aliran data pembuatan order (`CREATE_ORDER::`), penulisan ganda 28/26 kolom proyeksi SQL vs. `orders.data_json`, `order_cost_revisions`, koreksi, arsip, & 2 *trace tables*. | Selesai (Phase D) |
| **[`26-MESSENGER-DATA-FLOW.md`](./26-MESSENGER-DATA-FLOW.md)** | Penurunan tugas dinamis dari `orders.data_json`, sanitasi `biayaJasa = 0`, 2 jalur API tugas kurir, alur reimbursement ke `kas_messenger`, & *trace table*. | Selesai (Phase D) |
| **[`27-FINANCE-DATA-FLOW.md`](./27-FINANCE-DATA-FLOW.md)** | Pemisahan komputasi server vs. klien (`canonicalInvoiceCalculator` vs. `computeCanonicalLabaRugi`), 2 jalur verifikasi bayar, OCC + `payoutIntentManager`, kas berjalan, Void, & 2 *trace tables*. | Selesai (Phase D) |
| **[`28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md`](./28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md)** | Resolusi tarif 4-gerbang, antrean templat estimasi, auth real-time & `role_permissions` OCC, erasure `file_deletion_jobs`, biner *magic-bytes* → Disk → Ticket `Map` → Blob URL, & 2 *trace tables*. | Selesai (Phase D) |
| **[`29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md`](./29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md)** | Detail `LiveSyncManager` (45s poll, *focus*, `BroadcastChannel`, *dead listener* `sun89_order_mutated`), propagasi & sanitasi error, `UNKNOWN_OUTCOME`, & rollback. | Selesai (Phase D) |
| **[`30-PHASE-D-DATA-FLOW-REPORT.md`](./30-PHASE-D-DATA-FLOW-REPORT.md)** | Laporan penyelesaian Phase D: ringkasan cakupan, temuan bypass/sinkronisasi/persistensi, tabel diskrepansi, *unknowns*, kepatuhan batasan, & rekomendasi Phase E. | Selesai (Phase D) |

### 3E. Dokumen Phase E — *API Documentation*

| Dokumen | Deskripsi Singkat | Status |
|---|---|---|
| **[`31-API-DOCUMENTATION-OVERVIEW.md`](./31-API-DOCUMENTATION-OVERVIEW.md)** | Gambaran umum API: *namespace* router, *pipeline* middleware (`app.ts`), autentikasi JWT ganda, konvensi header/CORS, & struktur *envelope*. | Selesai (Phase E) |
| **[`32-API-ENDPOINT-INVENTORY.md`](./32-API-ENDPOINT-INVENTORY.md)** | Katalog induk seluruh **183 *endpoint* kanonik** + **22 mount alias** (total 205 *endpoint* terpasang), pemanggil Frontend, handler, & klasifikasi status. | Selesai (Phase E) |
| **[`33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md`](./33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md)** | Kontrak detail *middleware* keamanan, `validation.ts` (12 validator), Health (`/api/health*`), Auth, Users, Employees, Permissions, Audit Logs (`405`), & Notifications + *Trace Table*. | Selesai (Phase E) |
| **[`34-ORDER-MESSENGER-API.md`](./34-ORDER-MESSENGER-API.md)** | Kontrak lengkap 39 *endpoint* Orders, 3 Order Corrections, & 10 Messenger (termasuk kebijakan *zero free-text notes*, kunci Stage 6 SVP, & *Trace Table*). | Selesai (Phase E) |
| **[`35-FINANCE-API.md`](./35-FINANCE-API.md)** | Kontrak lengkap 32 *endpoint* Finance (OCC + Idempotency + Web Locks `payoutCashback`, verifikasi pembayaran, void SVP, laporan *Backend-only*, & `410 TRANSFERS_DISABLED`) + *Trace Table*. | Selesai (Phase E) |
| **[`36-MASTER-DATA-DOCUMENT-PUBLIC-API.md`](./36-MASTER-DATA-DOCUMENT-PUBLIC-API.md)** | Kontrak 46 *endpoint* Master Data & Dokumen (*multipart* + *ticket streaming*) serta 17 *endpoint* Public API (`/api/v1/public/*`) + *Trace Table*. | Selesai (Phase E) |
| **[`37-API-ERRORS-CONTRACTS-DISCREPANCIES.md`](./37-API-ERRORS-CONTRACTS-DISCREPANCIES.md)** | Katalog kode status/error HTTP (`400`–`503`), sanitasi error, **17 diskrepansi kode Backend/Frontend**, & audit selisih penuh terhadap `documentation/openapi.yaml`. | Selesai (Phase E) |
| **[`38-PHASE-E-API-DOCUMENTATION-REPORT.md`](./38-PHASE-E-API-DOCUMENTATION-REPORT.md)** | Laporan penyelesaian Phase E: metrik inventaris *endpoint*, temuan terverifikasi, *unknowns*, kepatuhan batasan, & rekomendasi Phase F. | Selesai (Phase E) |

### 3F. Dokumen Phase F — *Security Architecture & Authentication/Authorization Audit*

| Dokumen | Deskripsi Singkat | Status |
|---|---|---|
| **[`39-SECURITY-ARCHITECTURE-OVERVIEW.md`](./39-SECURITY-ARCHITECTURE-OVERVIEW.md)** | Arsitektur keamanan menyeluruh, model 6 aktor, 5 *Trust Boundaries*, & pola kontrol vs keterbatasan. | Selesai (Phase F) |
| **[`40-AUTHENTICATION-JWT-ARCHITECTURE.md`](./40-AUTHENTICATION-JWT-ARCHITECTURE.md)** | PBKDF2-SHA512 (`600k`), struktur & verifikasi JWT HS256, siklus sesi internal vs publik, penyimpanan `localStorage`, konfigurasi `env.ts`, & *Trace Tables A–B*. | Selesai (Phase F) |
| **[`41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md`](./41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md)** | Normalisasi peran/jabatan, `role_permissions`, *fail-closed vs fail-open*, `requireStageAuthority`, perbandingan guard UI vs Backend, & *Trace Tables C–D*. | Selesai (Phase F) |
| **[`42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md`](./42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md)** | Audit cakupan middleware 166 internal (+5 alias) & tinjauan IDOR/BOLA per sumber daya (`Document`, `Order`, `Task`, `Finance`, `User`), & *Trace Tables F–G*. | Selesai (Phase F) |
| **[`43-PUBLIC-API-SECURITY-BOUNDARY.md`](./43-PUBLIC-API-SECURITY-BOUNDARY.md)** | Audit *boundary* `/api/v1/public/*` & `/api/public/*`, *account hijacking*, IDOR nama/HP, *file upload* (`MulterError`), *rate limiter* IP, & *Trace Table E*. | Selesai (Phase F) |
| **[`44-SECURITY-FINDINGS-DISCREPANCIES.md`](./44-SECURITY-FINDINGS-DISCREPANCIES.md)** | Katalog resmi **24 temuan keamanan (`SEC-01` s.d. `SEC-24`)** lengkap dengan bukti baris kode, tingkat risiko statis, *confidence*, & arah investigasi. | Selesai (Phase F) |
| **[`45-PHASE-F-SECURITY-AUDIT-REPORT.md`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md)** | Laporan penyelesaian Phase F: statistik distribusi risiko & keyakinan, cakupan endpoint, *unknowns*, kepatuhan batasan, & rekomendasi Phase G. | Selesai (Phase F) |

### 3G. Dokumen Phase G — *Business Logic Documentation*

| Dokumen | Deskripsi Singkat | Status |
|---|---|---|
| **[`46-BUSINESS-LOGIC-OVERVIEW.md`](./46-BUSINESS-LOGIC-OVERVIEW.md)** | Arsitektur *business logic* 3 lapis, diagram ketergantungan lintas domain, & matriks aturan kanonis vs alternatif. | Selesai (Phase G) |
| **[`47-ORDER-LIFECYCLE-BUSINESS-RULES.md`](./47-ORDER-LIFECYCLE-BUSINESS-RULES.md)** | Aturan Stage 1–8, penomoran `ORD`/`INV`, `Datang Langsung`, `samsatCycle`, *rollback*, koreksi order, arsip/hapus, & matriks keputusan (`BL-DISC-01`–`06`). | Selesai (Phase G) |
| **[`48-PRICING-ESTIMATION-COST-CALCULATION.md`](./48-PRICING-ESTIMATION-COST-CALCULATION.md)** | Precedence 4-gerbang, replikasi massal, **13 entri formula estimasi/pajak (`EST-*`)**, `MIN_OFFICE_FEE` *non-blocking*, & perbedaan rumus (`BL-DISC-07`–`14`). | Selesai (Phase G) |
| **[`49-SAMSAT-COGS-COST-RECONCILIATION.md`](./49-SAMSAT-COGS-COST-RECONCILIATION.md)** | Isolasi COGS (`COGS-*`), Stage 4 subprogress vs `PUT`, `verifyOrderCost`, imutabilitas `costSnapshot`, `order_cost_revisions` -> Stage 6, & matriks rekonsiliasi (`BL-DISC-16`, `18`). | Selesai (Phase G) |
| **[`50-FINANCE-BUSINESS-LOGIC.md`](./50-FINANCE-BUSINESS-LOGIC.md)** | **7 kelompok formula keuangan (`FIN-*`)**, 2 jalur verifikasi bayar, Cashback/Refund OCC, saldo berjalan WIB, *Void*, *Permanent Delete* (`audit_logs`), & Laba Rugi (`BL-DISC-15`, `17`–`21`). | Selesai (Phase G) |
| **[`51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md`](./51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md)** | `runInTransaction` (`BEGIN IMMEDIATE`/`SAVEPOINT`), `SQLITE_BUSY`, arsitektur `idempotency_keys`, OCC, Web Locks `payoutIntentManager`, `writeQueues`, & *fire-and-forget* (`BL-DISC-22`–`25`). | Selesai (Phase G) |
| **[`52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md`](./52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md)** | Aturan Master Layanan, Metode Pembayaran, Wilayah/Samsat, Karyawan/Pengguna, tugas kurir `orders.data_json`, `biayaJasa=0`, `takeover`, `BD-WF-01`, reimbursement `kas_messenger`, & adapter (`BL-DISC-26`–`30`). | Selesai (Phase G) |
| **[`53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md`](./53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md)** | Katalog resmi **30 diskrepansi logika bisnis (`BL-DISC-01` s.d. `BL-DISC-30`)**, aturan kanonis, implikasi bisnis, & *Unknowns*. | Selesai (Phase G) |
| **[`54-PHASE-G-BUSINESS-LOGIC-REPORT.md`](./54-PHASE-G-BUSINESS-LOGIC-REPORT.md)** | Laporan penyelesaian Phase G: cakupan domain, formula, diskrepansi, kepatuhan batasan, & rekomendasi Phase H. | Selesai (Phase G) |

### 3H. Phase H — Deployment & Environment Architecture (`55`–`63`)

| Dokumen | Deskripsi Isi | Status |
|---|---|---|
| **[`55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md`](./55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md)** | Klasifikasi evidensi 5-tingkat, profil *single-server*, topologi produksi vs dev/staging/test, & hubungan Frontend–Backend. | Selesai (Phase H) |
| **[`56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md`](./56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md)** | Pemuatan `.env` (`process.loadEnvFile`), matriks 4 mode, katalog lengkap variabel lingkungan, & *dead validation*. | Selesai (Phase H) |
| **[`57-BUILD-DEPLOYMENT-WORKFLOW.md`](./57-BUILD-DEPLOYMENT-WORKFLOW.md)** | Vite + `build-server.mjs`, `package-release.ts`, alur `deploy.sh`, orkestrator non-produksi, & skrip health/smoke. | Selesai (Phase H) |
| **[`58-DATABASE-DEPLOYMENT-PERSISTENCE.md`](./58-DATABASE-DEPLOYMENT-PERSISTENCE.md)** | SQLite `node:sqlite`, *PRAGMA*, 3 *safety guards*, startup DDL + `seedDatabase()`, & migrasi manual vs *unwired*. | Selesai (Phase H) |
| **[`59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md`](./59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md)** | `LocalDiskDocumentStorage`, tulis non-atomik, *orphan files*, `file_deletion_jobs`, tiket *in-memory*, & batas upload. | Selesai (Phase H) |
| **[`60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md`](./60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md)** | `VACUUM INTO`, `backup-offsite.sh`, celah enkripsi/rotasi/rclone, `verify-dr.ts`, & absennya skrip restore CLI/cron. | Selesai (Phase H) |
| **[`61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md`](./61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md)** | Nginx vs Caddy vs Express, hilangnya header `/assets/`, duplikasi HSTS, `TRUST_PROXY`, CORS, & kaitannya dengan Phase F. | Selesai (Phase H) |
| **[`62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md`](./62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md)** | Katalog resmi **24 diskrepansi (`DEP-DISC-01` s.d. `DEP-DISC-24`)** & **12 *infrastructure unknowns* (`INFRA-UNK-01` s.d. `12`)**. | Selesai (Phase H) |
| **[`63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md`](./63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md)** | Laporan penyelesaian Phase H: cakupan infrastruktur, statistik, kepatuhan batasan, & rekomendasi Phase I. | Selesai (Phase H) |

### 3I. Phase I — Technical Consolidation & Cross-Document Audit (`64`–`70`)

| Dokumen | Deskripsi Isi | Status |
|---|---|---|
| **[`64-TECHNICAL-DOCUMENTATION-COVERAGE-MAP.md`](./64-TECHNICAL-DOCUMENTATION-COVERAGE-MAP.md)** | Peta cakupan **64 dokumen (`README.md`, `01`–`63`)**, domain teknis, flag temuan/*unknown*, audit navigasi (*44 leaf docs*), & celah. | Selesai (Phase I) |
| **[`65-CROSS-DOCUMENT-CONSISTENCY-AUDIT.md`](./65-CROSS-DOCUMENT-CONSISTENCY-AUDIT.md)** | Audit konsistensi 13 dimensi lintas-fase serta katalog **16 temuan inkonsistensi (`XDOC-01` s.d. `XDOC-16`)**. | Selesai (Phase I) |
| **[`66-MASTER-DISCREPANCY-REGISTRY.md`](./66-MASTER-DISCREPANCY-REGISTRY.md)** | Registri induk **104 diskrepansi Phase D–H** (`PD-01..09`, `API-DISC-01..17`, `SEC-01..24`, `BL-DISC-01..30`, `DEP-DISC-01..24`) & **14 klaster `XREF-01..14`**. | Selesai (Phase I) |
| **[`67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md`](./67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md)** | Registri induk **44 item *unknown* & keterbatasan** (`UNK-REG-01..32` & `INFRA-UNK-01..12`) dalam 9 kategori & 6 kelas epistemik. | Selesai (Phase I) |
| **[`68-CANONICAL-TECHNICAL-REFERENCE-MAP.md`](./68-CANONICAL-TECHNICAL-REFERENCE-MAP.md)** | Peta rujukan teknis kanonik untuk **23 domain utama** beserta dokumen awal, dokumen pendukung, & jalur baca per peran. | Selesai (Phase I) |
| **[`69-TECHNICAL-DOCUMENTATION-MAINTENANCE-GUIDELINE.md`](./69-TECHNICAL-DOCUMENTATION-MAINTENANCE-GUIDELINE.md)** | Evaluasi kualitas dokumentasi & panduan praktis pemeliharaan (*changelog dependency*, tautan, Mermaid, diskrepansi, & *unknowns*). | Selesai (Phase I) |
| **[`70-PHASE-I-TECHNICAL-CONSOLIDATION-REPORT.md`](./70-PHASE-I-TECHNICAL-CONSOLIDATION-REPORT.md)** | Laporan penyelesaian Phase I: cakupan, ringkasan konsolidasi, isu tak terselesaikan, verifikasi statis, & langkah selanjutnya. | Selesai (Phase I) |

---

## 4. Peta Jalan Dokumentasi Teknis (*Roadmap* Phase A–I)

> Catatan: Seluruh fase pada peta jalan dokumentasi teknis (**Phase A** hingga **Phase I**) telah **selesai** dilaksanakan berbasis inspeksi statis repositori.

| Fase | Nama Fase | Status | Cakupan Rencana Mendatang |
|---|---|---|---|
| **Phase A** | **System Mapping & Technical Inventory** | **Selesai** | Peta repositori, *tech stack*, *entry point*, arsitektur Frontend & Backend *high-level*, inventaris modul, pola akses DB tingkat tinggi, integrasi eksternal, dan identifikasi *documentation gaps*. |
| **Phase B** | **Database Structure & ERD** | **Selesai** | Inventaris skema SQLite (`server/src/database/schema.ts` & migrasi), 43 tabel dalam 9 domain, kamus data lengkap, ERD Lengkap & per Domain (*FK Enforced* vs. *Logical*), data JSON/semi-terstruktur, serta migrasi database. |
| **Phase C** | **User Flow & Business Workflow** | **Selesai** | Alur pengguna berbasis 4 peran (*administrator/SVP*, *admin*, *finance*, *messenger*) & portal publik, alur order 8 tahap, siklus tugas kurir, siklus keuangan, master data/RBAC, dokumen/notifikasi/audit, *cross-role handoff*, dan *exception flows*. |
| **Phase D** | **Application Flow & Data Flow** | **Selesai** | Alur interaksi UI-ke-API, API-ke-Backend, *layer bypass*, transformasi & serialisasi SQL/JSON/WIB/UTC, komputasi klien vs. server, transaksi `BEGIN IMMEDIATE`/`SAVEPOINT`, idempotensi/OCC/Web Locks, sinkronisasi `LiveSyncManager`, *trace tables*, dan pemulihan *error*. |
| **Phase E** | **API Documentation** | **Selesai** | Inventaris lengkap **183 *endpoint* kanonik** (+22 *alias mount* = 205), parameter/header/body/skema respons, *middleware pipeline*, *error catalog*, diskrepansi Backend/Frontend, serta perbandingan menyeluruh terhadap `documentation/openapi.yaml`. |
| **Phase F** | **Authentication & Authorization** | **Selesai** | Audit arsitektur keamanan statis, PBKDF2-SHA512 & siklus JWT HS256, `role_permissions` & *stage authority*, perbandingan guard Frontend vs Backend, cakupan middleware 183+22 endpoint, tinjauan IDOR/BOLA & eskalasi, *boundary* Public API, serta katalog **24 temuan keamanan (`SEC-01` s.d. `SEC-24`)**. |
| **Phase G** | **Business Logic Documentation** | **Selesai** | Dokumentasi aturan Stage 1–8 & `Datang Langsung`, **24 entri formula estimasi/pajak/COGS/keuangan**, rekonsiliasi Laba Rugi, `runInTransaction`/idempotensi/OCC/Web Locks, aturan Master Data & kurir, serta **30 diskrepansi (`BL-DISC-01` s.d. `BL-DISC-30`)**. |
| **Phase H** | **Deployment & Environment Architecture** | **Selesai** | Topologi *single-server* (`nginx`/`Caddy`, `systemd`, `deploy.sh`), katalog variabel lingkungan, *build*/paket rilis, persistensi SQLite & *storage*, *backup*/*DR*, batas proxy/jaringan, **24 diskrepansi (`DEP-DISC-01` s.d. `24`)**, & **12 *unknowns* (`INFRA-UNK-01` s.d. `12`)**. |
| **Phase I** | **Technical Consolidation** | **Selesai (Saat Ini)** | Peta cakupan `01`–`63`, audit konsistensi lintas-dokumen (**16 `XDOC-01..16`**), registri induk **104 diskrepansi D–H**, registri **44 *unknown*/keterbatasan**, peta rujukan kanonik 23 domain, dan panduan pemeliharaan dokumentasi teknis. |
