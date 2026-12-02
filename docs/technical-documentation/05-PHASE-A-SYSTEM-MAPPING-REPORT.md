# 05 — Laporan Phase A: System Mapping & Technical Inventory

> **Proyek:** Dokumentasi Teknis Admin SUN89 (`docs/technical-documentation/`)  
> **Fase:** Phase A — System Mapping & Technical Inventory  
> **Status:** **Selesai (Sesuai Kriteria Penyelesaian Phase A)**

---

## 1. Cakupan yang Diselesaikan

Phase A berhasil memetakan arsitektur teknis aktual **Admin SUN89 — Biro Jasa Management System** secara menyeluruh di tingkat sistem, frontend, backend, database *(high-level)*, modul, serta integrasi eksternal berdasarkan bukti langsung dari kode sumber dan konfigurasi repositori, tanpa menjalankan aplikasi maupun pengujian dan tanpa memodifikasi kode sumber aplikasi.

---

## 2. Area Repositori yang Diinspeksi

- **Konfigurasi Root & Tooling:** `package.json`, `tsconfig.json`, `vite.config.ts`, `eslint.config.js`, `scripts/build-server.mjs`.
- **Frontend (`src/`):** `src/main.tsx`, `src/app/App.tsx`, `src/app/config/*`, `src/app/context/*`, `src/app/data/*`, `src/app/utils/useLiveSync.tsx`, `src/app/components/*`, `src/data/api/*`, `src/data/repositories/*`, `src/data/storage/*`, dan `src/domain/*`.
- **Backend (`server/src/`):** `server.ts`, `app.ts`, `config/env.ts`, `middleware/*`, daftar 17 file `routes/*`, daftar 17 `controllers/*`, daftar 21 `services/*`, daftar 17 `repositories/*`, `storage/*`, `database/db.ts`, `database/schema.ts`, `database/seed.ts`, `database/stagingInit.ts`, `database/migrations/migrationFramework.ts` & `README.md`, serta `utils/crypto.ts`.
- **Konfigurasi Deployment:** `deploy/nginx/admin-sun89.conf`, `deploy/caddy/Caddyfile`, dan `deploy/backup-offsite.sh`.

*(Berkas `.env`, kredensial operasional, isi file database SQLite operasional/staging, serta direktori `uploads/`/`backups/` sengaja **tidak diakses** sesuai batasan ruang lingkup).*

---

## 3. Dokumen yang Dihasilkan (`docs/technical-documentation/`)

1. [`README.md`](./README.md) — Indeks dokumentasi teknis, prinsip penyusunan, daftar dokumen Phase A, dan peta jalan Phase A–I.
2. [`01-SYSTEM-ARCHITECTURE.md`](./01-SYSTEM-ARCHITECTURE.md) — Gambaran umum sistem, tech stack terverifikasi, diagram arsitektur sistem (Mermaid), komponen & pola komunikasi, serta keterbatasan.
3. [`02-TECHNICAL-INVENTORY.md`](./02-TECHNICAL-INVENTORY.md) — Peta direktori, tabel tech stack (*Confirmed* / *Partially confirmed* / *Unknown*), *entry point*, inventaris 10 modul utama, akses database tingkat tinggi, dan inventaris integrasi eksternal.
4. [`03-FRONTEND-ARCHITECTURE.md`](./03-FRONTEND-ARCHITECTURE.md) — Arsitektur Frontend React SPA, bootstrap autentikasi, pemisahan shell *Admin/Desktop* vs. *MessengerWorkspace*, organisasi komponen, state & akses API hibrida, serta diagram Frontend (Mermaid).
5. [`04-BACKEND-ARCHITECTURE.md`](./04-BACKEND-ARCHITECTURE.md) — Arsitektur Backend Express 5 & `node:sqlite`, *middleware stack*, 17 router + Public API, variasi pola Controller/Service/Repository, *safety guards* DB, serta diagram Backend (Mermaid).
6. [`05-PHASE-A-SYSTEM-MAPPING-REPORT.md`](./05-PHASE-A-SYSTEM-MAPPING-REPORT.md) — Laporan penutupan Phase A ini.

---

## 4. Temuan Arsitektur Utama & Tech Stack Terkonfirmasi

### Tech Stack Terkonfirmasi
- **Frontend:** React (`^18.3.1 || ^19.0.0`), TypeScript (`~5.7.3`), `react-router`, Tailwind CSS `4.1.12`, Radix UI, `lucide-react`, `recharts`, `motion`, `sonner`, `next-themes`, `heic2any`, dibundel oleh **Vite `6.3.5`**.
- **Backend:** Node.js `>=22.0.0` (ESM), **Express `^5.2.1`**, `cors`, `multer`, dikompilasi menjadi `dist-server/server.mjs` menggunakan `esbuild` (`scripts/build-server.mjs`).
- **Database:** SQLite tertanam menggunakan modul bawaan **`node:sqlite` (`DatabaseSync`)** dalam mode WAL (`PRAGMA foreign_keys = ON`), dengan manajemen transaksi sinkron (`BEGIN IMMEDIATE` & `SAVEPOINT`).
- **Keamanan:** JWT HMAC-SHA256 kustom + PBKDF2-SHA512 (`600.000` iterasi) via `node:crypto`, validasi pengguna aktif SQLite pada setiap request, RBAC dinamis berbasis DB (`role_permissions`), *rate limiting in-memory*, dan penyimpanan dokumen disk lokal via UUID + SHA-256.

### Modul Utama Teridentifikasi (10 Kelompok)
1. **Auth & Session**
2. **Dashboard & LiveSync** *(agregasi sisi klien)*
3. **Order Management (Stage 1–8, Koreksi, Rekap)**
4. **Messenger (Monitoring Admin & Mobile Workspace)**
5. **Finance & Accounting (8 Submodul, Kas Terpisah, Laba Rugi, Void)**
6. **Master Data & Estimation (Layanan, Wilayah/Samsat, Metode Bayar, Tarif, Kalkulator)**
7. **Manajemen Karyawan, Pengguna & RBAC (`role_permissions`)**
8. **Document Storage & Short-Lived Ticket Streaming**
9. **Audit Log & Notifications (Konfigurasi/Log SMTP & Notifikasi Klien)**
10. **Public Customer API (`/api/v1/public` & `/api/public`)**

---

## 5. Kesenjangan Dokumentasi & Ketidakpastian (*Documentation Gaps & Uncertainties*)

Berikut adalah observasi kesenjangan teknis dan ketidakjelasan batas tanggung jawab yang ditemukan selama Phase A *(sekadar pencatatan faktual—tanpa modifikasi maupun rekomendasi refactor kode)*:

1. **Lapisan Akses Data Frontend Tidak Seragam:** Sebagian store menggunakan `Repository -> ApiProvider` (`orderStore`, `financeStore`, `pricingStore`), sedangkan `serviceStore.ts`, `paymentMethodStore.ts`, `estimationStore.ts`, `notificationSettingsStore.ts`, dan `permissionStore.ts` memanggil `fetch()` langsung ke API tanpa lapisan repository/provider.
2. **Bypass Lapisan Service pada Controller Backend:** `wilayahController.ts` dan `permissionController.ts` tidak memiliki Service dan langsung mengakses Repository/`db`; sementara `userController.ts`, `publicController.ts`, `orderController.ts`, `documentController.ts`, dan `pricingController.ts` mencampur pemanggilan Service dengan akses langsung Repository atau `db`.
3. **Coupling Direktori Backend (`server/`) ke Frontend (`src/`):** File backend seperti `dbOrderRepository.ts`, `publicController.ts`, dan `seed.ts` mengimpor modul langsung dari `src/domain/*` dan bahkan `src/app/data/pricingStore.ts`, sehingga batas kepemilikan modul *shared* vs. *frontend-only* belum dipisahkan secara fisik ke direktori bersama.
4. **Status Implementasi Email SMTP:** `notificationConfigService.ts` membaca konfigurasi lingkungan SMTP dan mencatat tabel `notification_logs`, tetapi tidak ada pustaka *mail transport* (seperti `nodemailer`) di `package.json`, sehingga pengiriman email aktual masih berstatus *stub/diagnostic*.
5. **Mekanisme Ganda Migrasi Database & Proposal Pending:** Perubahan skema terbagi antara `applySchemaMigrations` di `schema.ts` dan skrip di `server/src/database/migrations/` (`migrationFramework.ts`), disertai file proposal SQL (`001_add_nopol_clean_functional_index.sql`) yang belum dimigrasikan ke DB operasional.
6. **Batas Kepemilikan Data Notifikasi Operasional vs. Log SMTP:** Lonceng notifikasi operasional di UI diderivasi di sisi klien (`notificationAdapter.ts`) dari order/invoice di memori, sedangkan tabel backend `notification_settings` / `notification_logs` khusus untuk pengaturan dan diagnostik email.
7. **Topologi Deployment Produksi Aktual (`Unknown`):** Repositori memiliki templat VPS (`deploy/nginx`, `deploy/caddy`, `deploy/admin-sun89.service`, `backup-offsite.sh`) sekaligus catatan *shared hosting* (`scripts/build-server.mjs`), namun topologi produksi aktual yang berjalan di lingkungan nyata tidak dapat dipastikan hanya dari kode repositori.
8. **Konfigurasi Lingkungan & Aset Lama:** `vite.config.ts` memuat resolver `figma:asset/` ke `src/assets` meski folder tersebut tidak ditemukan di pohon `src/`; `Profile.tsx` masih menyertakan referensi URL `api.dicebear.com`.
9. **Keberadaan Artefak Audit & Dokumentasi Terdahulu:** Repositori sudah memiliki folder historis `docs/audit_arsitektur_data/` dan `documentation/`; konsistensi antara artefak terdahulu tersebut dengan kondisi kode terbaru belum diaudit penuh dan akan diverifikasi bertahap pada Phase B–E menggunakan kode sumber tetap sebagai *primary source of truth*.

---

## 6. Konfirmasi Pembatasan Ruang Lingkup & Kebijakan *No-Testing*

- **Integritas Kode & Data:** Tidak ada file aplikasi frontend/backend, file database, berkas `.env`, kredensial, aset upload/backup, infrastruktur staging, maupun riwayat Git yang dibaca (untuk `.env`/DB/rahasia) ataupun diubah. Seluruh berkas pada proyek manual pengguna (`docs/user-manual/`) tetap utuh 100%.
- **Kepatuhan *Strict No-Testing Policy*:** Tidak ada eksekusi *unit test*, *integration test*, *E2E test*, *Playwright*, *browser automation*, `vite build`, `build-server`, `eslint`, `tsc`, maupun startup server/runtime selama Phase A ini. Seluruh temuan berasal murni dari pembacaan statis kode sumber dan konfigurasi.

---

## 7. Rekomendasi Fase Dokumentasi Berikutnya

Melanjutkan ke **Phase B — Database Structure & ERD** dengan cakupan:
- Inspeksi mendalam seluruh definisi tabel pada `server/src/database/schema.ts`, skrip `server/src/database/migrations/*`, serta kolom SQL vs. kolom JSON terstruktur (`data_json`) yang ditemukan pada `dbOrderRepository.ts`.
- Pembuatan inventaris tabel lengkap, *primary key*, *foreign key*, relasi kardinalitas, ERD terverifikasi kode sumber, serta pemetaan kepemilikan data antar-modul *(tetap tanpa mengakses berkas DB operasional/staging secara langsung)*.
