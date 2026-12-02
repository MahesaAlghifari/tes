# PHASE 3.5 — ISOLATED STAGING ENVIRONMENT PREPARATION REPORT

**Tanggal Laporan**: 19 November 2026  
**Status Eksekusi**: **HALTED AT EXECUTION STEP (Stop Conditions Triggered — Zero Database / Code Mutation)**  
**Cakupan**: Analisis arsitektur *read-only*, evaluasi isolasi database operasional (`server/data/database.sqlite`), kesiapan data sintetis (`FIN-SCN-01` s.d. `FIN-SCN-10`), kesiapan **Light Mode (`NBC-11`)**, kesiapan status **Messenger Hybrid & Dashboard (`NBC-01`, `NBC-02`)**, serta matriks kesiapan **`SS-001` s.d. `SS-042`**.

---

## A. Environment Architecture Findings (Hasil Inspeksi Read-Only)

Seluruh temuan berikut diverifikasi langsung dari berkas konfigurasi dan source code repositori tanpa asumsi:

### 1. Frontend & Backend Startup Requirements
- **Frontend (`package.json`, `vite.config.ts`)**:
  - Perintah `npm run dev` menjalankan Vite pada `--host 0.0.0.0 --port 3000`.
  - `vite.config.ts` (`L35-45`) **menghardcode** `server.port: 3000` serta proxy `/api` menuju **`http://localhost:3001`** (tidak membaca variabel env proxy dinamis).
- **Backend (`server/src/server.ts`, `server/src/app.ts`)**:
  - `server/src/server.ts` (`L10-18`) menjalankan `CONFIG.validate()` → `initDatabase({ runSchema: true, allowOperationalWrite: true })` → `createApp({ skipSchemaInit: true })` → mendengar pada `CONFIG.PORT` (bawaan `3001`).
  - `server/src/app.ts` (`L47`) memanggil `seedDatabase()` secara otomatis saat `createApp()` berjalan.
- **Orchestrator Eksisting (`scripts/dev-orchestrator.cjs`)**:
  - `npm run dev:all` mewajibkan **port `3000` dan `3001` kosong (*preflight check*)** sebelum memulai backend lalu frontend (`VITE_APP_DATA_PROVIDER=api`, `VITE_API_BASE_URL=/api`).

### 2. Database Architecture & Path Selection Mechanisms
- **Engine & Guards (`server/src/database/db.ts`)**:
  - Menggunakan `node:sqlite` (`DatabaseSync`) dengan mode `WAL`, `PRAGMA foreign_keys = ON`, dan `busy_timeout = 5000`.
  - `getOperationalDbPath()` (`L25-27`) menunjuk kanonis ke `server/data/database.sqlite`.
  - **Safety Guard 2 (`L84-88`)**: Menolak akses baca-tulis langsung ke `server/data/database.sqlite` di luar startup server resmi kecuali `ALLOW_OPERATIONAL_WRITE=true` atau `SUN89_SERVER_RUNNING=true`.
- **Seleksi Path Konfigurasi (`server/src/config/env.ts`)**:
  - File `.env` (`ENV_FILE` → root `.env` → `server/.env`) dimuat otomatis bila ada (`L38-85`); terkonfirmasi saat ini tidak ada `.env` di root maupun `server/.env`.
  - Variabel jalur yang didukung penuh oleh backend (`L225-235`):
    - **`DB_PATH`**: default `server/data/database.sqlite`
    - **`UPLOAD_DIR`**: default `server/uploads`
    - **`BACKUP_DIR`**: default `server/backups`
    - **`PORT`**: default `3001`

### 3. Database Path Isolation Approach & Temuan Kritis pada Script Eksisting
- **Mekanisme Resmi Repo Saat Ini (`scripts/dev-orchestrator.cjs:178-181` & `scripts/run-sandbox-server.cjs:24-29`)**:
  - Kedua script sandbox tersebut menempatkan DB sementara di `os.tmpdir()` (`sun89_dev_sandbox` / `sun89_browser_sandbox`), **NAMUN** menginisialisasinya dengan **`fs.copyFileSync(operationalDbPath, sandboxDb)`** — yakni **menyalin `server/data/database.sqlite` ke direktori sandbox**!
  - Oleh karena itu, menjalankan `npm run dev:all` atau `run-sandbox-server.cjs` **melanggar larangan Phase 3.5 Bagian 5** (*"Do not copy operational customer, employee, transaction, financial or other personal data into staging"*).
- **Pendekatan Aman secara Arsitektural**: Backend (`server/src/server.ts`) sebenarnya dapat diinisialisasi **dari nol (file SQLite baru kosong)** apabila `DB_PATH`, `UPLOAD_DIR`, dan `BACKUP_DIR` diarahkan ke folder `os.tmpdir()` bersih tanpa `copyFileSync`, sehingga `initializeSchema()` dan `seedDatabase()` membentuk database baru tanpa data operasional. *(Lihat Bagian B mengenai Stop Conditions yang menahan eksekusi ini sekarang).*

### 4. Existing Configuration & Seed Mechanisms (`server/src/database/seed.ts`)
- Ketika tabel kosong, `seedDatabase()` (`L47-666`) mengisi otomatis:
  - Pengguna awal (`svp@birojasa.com`, `admin@birojasa.com`, `finance@birojasa.com`, `budi.messenger@birojasa.com`, `andi.messenger@birojasa.com`, `messenger@birojasa.com`) beserta `employees` & `messengers` (`EMP-0004`, `EMP-0005`).
  - Master Data lengkap (`services` 8 layanan kanonis, 514 `wilayah_administratif` & `samsat_offices`, `payment_methods`, `samsat_pricing`, `estimation_templates`, `biaya_layanan`, `master_proses_samsat`, `role_permissions`, `notification_settings`).
  - 2 customer demo awal (`CUST-0001` *PT Mitra Graha Sentosa* & `CUST-0002` *Hendrawan Pratama*, `L448-506`).
- **Keterbatasan Seeder untuk Screenshot**:
  - `seed.ts` **sengaja memulai tanpa transaksi operasional (`0` orders, `0` finance_invoices, `0` kas_kantor, `0` pengeluaran, `0` reimbursements, `0` cashback)** (`L113, 254-255, 662-665`).
  - Tidak tersedia script fixture/seeding sintetis untuk skenario **`FIN-SCN-01` s.d. `FIN-SCN-10`** maupun berkas dummy ber-watermark `"CONTOH / SAMPLE"`.

### 5. Theme Activation Mechanism (`src/app/components/ThemeProvider.tsx` & `Auth.tsx`)
- `ThemeProvider.tsx` (`L13-35`) menginisialisasi state dengan default **`"dark"`**. Saat *mount*, ia memeriksa `localStorage.getItem("theme")`; bila kosong, memeriksa `window.matchMedia("(prefers-color-scheme: dark)")` (`prefersDark ? "dark" : "light"`), lalu menimpa `localStorage.setItem("theme", theme)`.
- `Auth.tsx` (`/login`) **tidak memiliki tombol `<ThemeToggle />`** sebelum login (`ThemeToggle` hanya muncul di shell desktop terautentikasi atau halaman Pengaturan kurir).
- Akibatnya, tanpa OS/browser yang disetel `prefers-color-scheme: light` sejak awal *clean profile* (atau sesi setelah login lalu klik toggle dan logout, ataupun modifikasi `ThemeProvider`), `/login` pada browser standar akan tampil dalam **Dark Mode**, bertentangan dengan keputusan final **`NBC-11` Option A (Light Mode)**.

### 6. Messenger State Preparation Capabilities (`server/src/services/messengerService.ts` & Workspace)
- **Direct Assignment vs Self-Claim Open Pool (`NBC-02` Option A Hybrid)**:
  - `messengerService.getMyTasks(user)` (`L1098-1171`) **hanya** mengembalikan order aktif yang field `assignedMessengerId`, `samsatMessengerId`, `samsatPickupMessengerId`, atau `deliveryMessengerId`-nya persis cocok dengan `user.employeeId` (`L1123-1137`).
  - Order baru yang belum ditugaskan ke kurir manapun **tidak dikembalikan** dalam mode server API—sehingga kondisi *Kolam Tugas Terbuka* (`openAvailableTasks`) pada **`SS-017`** tidak dapat dimunculkan di staging mode API tanpa memodifikasi kode backend `messengerService.ts`.
- **Dashboard Messenger (`NBC-01` Option A)**:
  - Indikator counter real-time (`Daftar Tugas`, `Antar/Jemput`, `Proses Samsat`) berada pada bar navigasi `MessengerWorkspace`, sedangkan 3 kartu KPI kinerja pribadi (`Tugas Selesai`, `Tugas Aktif`, `Klaim Cair`) tampil pada `MessengerProfileView`. Tidak ada halaman terpisah tanpa modifikasi kode frontend.

---

## B. Isolation and Safety (Keamanan & Alasan Penghentian Tahap Eksekusi)

| Aspek Keselamatan | Fakta & Status |
|---|---|
| **Lokasi Database Operasional** | `d:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite` (+ `-shm`, `-wal`) — **TIDAK DISENTUH (0 mutasi, 0 pembacaan operasional)**. |
| **Lokasi Database Staging yang Direncanakan** | `<os.tmpdir()>\sun89_manual_staging\staging_database.sqlite` beserta `<os.tmpdir()>\sun89_manual_staging\uploads` dan `backups` (berada di luar direktori proyek & terpisah dari `server/data/`). **Belum dibuat pada tahap ini karena Stop Conditions.** |
| **Apakah Isolasi Aman Tercapai Saat Ini?** | **BELUM — EKSEKUSI STAGING DIHENTIKAN (*HALTED*)** sesuai **Section 12 Stop Conditions**. |

### Stop Conditions Spesifik yang Terpicu (Faktual dari Sistem)
1. **Konflik Port & Ketidakpastian Target Backend (`Port 3000 / 3001`)**:
   - Host saat ini sudah memiliki proses yang mengikat port `3001` (dikonfirmasi pada Phase 3 dan terlihat pada sesi tab aktif browser `http://localhost:3001/login`), sedangkan `vite.config.ts` menghardcode proxy `/api` ke `http://localhost:3001` dan port frontend `3000`.
   - Menjalankan frontend staging dengan proxy hardcoded ke `3001` saat proses `3001` bukan milik staging yang terverifikasi akan memicu Stop Condition: **"Staging may connect to the operational database"** / **"Isolation cannot be guaranteed"**. Mengubah port proxy membutuhkan modifikasi `vite.config.ts` (source code).
2. **Script Sandbox Eksisting Menyalin DB Operasional**:
   - `scripts/dev-orchestrator.cjs` dan `scripts/run-sandbox-server.cjs` sama-sama menjalankan `fs.copyFileSync(operationalDbPath, sandboxDb)`, sehingga dilarang dijalankan di Phase 3.5.
3. **Diperlukan Modifikasi Kode / Konfigurasi Sebelum Beberapa State Dapat Terwujud**:
   - **`SS-017` (Hybrid Open Pool)**: `messengerService.getMyTasks` memblokir kemunculan tugas *Kolam Tugas Terbuka* dalam mode API.
   - **Data Sintetis `FIN-SCN-01`..`10`**: `seed.ts` tidak men-seed order/finance, dan pembuatan script staging seed baru tergolong penambahan kode/script di repo yang dibatasi sebelum persetujuan terpisah.

---

## C. Synthetic Dataset Specification (Siap Diterapkan ke Staging Setelah Persetujuan)

> **Pernyataan Faktual**: Belum ada dataset staging yang ditulis ke disk/database pada Phase 3.5 karena proses staging dihentikan aman sesuai *Stop Conditions* (Bagian B). Tabel berikut merupakan **spesifikasi dataset sintetis bersih yang siap disiapkan** tanpa menyentuh `server/data/database.sqlite`.

| Kategori Data | Spesifikasi Sintetis yang Diperlukan (*Fiktif & Non-PII*) | Keterangan |
|---|---|---|
| **Akun Role Uji & Karyawan** | `svp.demo@contoh.local` (`SVP Demo`, `EMP-DEMO-01`), `admin.demo@contoh.local` (`Admin Demo`, `EMP-DEMO-02`), `finance.demo@contoh.local` (`Finance Demo`, `EMP-DEMO-03`), `kurir1.demo@contoh.local` (`Kurir Demo 01`, `EMP-DEMO-04`, Jabatan `MESSENGER`), `kurir2.demo@contoh.local` (`Kurir Demo 02`, `EMP-DEMO-05`, Jabatan `MESSENGER`). NIK seluruhnya fiktif (`0000000000000001`–`5`), Tgl Lahir contoh `1990-01-01`. | *Belum dibuat* — menggantikan seluruh nama/email nyata atau operasional saat staging disiapkan. |
| **Pelanggan & Kendaraan Sintetis** | `Budi Santoso` (`0812-0000-0001`, `B 1234 XYZ`), `Siti Aminah` (`0812-0000-0002`, `B 2345 ABC`), `Andi Wijaya` (`0812-0000-0003`, `B 3456 DEF`), `PT Contoh Sejahtera` (`0812-0000-0004`, `B 4567 GHI`), `Dewi Lestari` (`0812-0000-0005`, `B 5678 JKL`), `Rudi Hartono` (`0812-0000-0006`, `B 6789 MNO`). | *Belum dibuat* — menghindari pemakaian data default `CUST-0001`/`CUST-0002` di `seed.ts` bila tampak terlalu spesifik atau diselaraskan sepenuhnya ke entitas contoh manual. |
| **Metode Pembayaran Sintetis** | `Tunai (Kas Kantor)`, `Transfer Bank Contoh A` (`0000-1111-0001` a.n. `PT SUN89 Contoh`), `QRIS Contoh SUN89`. | *Belum dibuat* — menggantikan rekening nyata pada tampilan modal & `Data Penjualan`. |
| **Order Stage 1–8 & Skenario Finance (`FIN-SCN-01`..`10`)** | 1. Order per Stage `1` s.d. `8` + Arsip `Order History` (`FIN-SCN-01` s.d. `FIN-SCN-06`).<br>2. Multi-draft form `Data Penjualan` (`FIN-SCN-10`).<br>3. `Kas Kantor` `MODAL_AWAL` `Rp 25.000.000` + beban operasional (`FIN-SCN-07`).<br>4. `Kas Messenger` Top-Up `Rp 500.000` + 3 klaim (`Diajukan`, `Disetujui`, `Dibayar`) (`FIN-SCN-08`).<br>5. 1 aksi `Void` cashback oleh `SVP Demo` (`FIN-SCN-09`). | *Belum dibuat* — seluruh rincian nominal konsisten mengacu ke [11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/user-manual/11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md). |
| **Berkas Lampiran Uji** | Gambar PNG/PDF sintetis ber-watermark besar `"CONTOH DOKUMEN / SAMPLE"` untuk bukti DP, syarat `BEFORE` Stage 3, hasil `AFTER` Stage 5, bukti pelunasan, bukti refund, dan struk bensin kurir. | *Belum dibuat* — nol dokumen KTP/STNK/BPKB asli. |

---

## D. Screenshot Readiness Matrix (`SS-001` s.d. `SS-042`)

Status berikut menggunakan klasifikasi ketat sesuai hasil analisis arsitektur faktual (tidak ada satu pun screenshot yang ditandai siap capture saat ini karena lingkungan staging terisolasi belum dibangun):

| ID Screenshot | Modul / Area | Kategori Kesiapan | Penjelasan Prasyarat Lingkungan, Data Sintetis & Kendala |
|---|---|---|---|
| **`SS-001`** *(Login Page — Light Mode)* | Auth | **Blocked** *(Environment & Theme prerequisite identified)* | Membutuhkan: (1) frontend/staging bebas konflik port, serta (2) mekanisme aktivasi **Light Mode** pada `/login` (OS *prefers-color-scheme: light* atau perbaikan UI/konfigurasi karena `Auth.tsx` belum punya toggle tema dan tool browser memblokir injeksi `localStorage`). |
| **`SS-002` – `SS-006`** *(Header/Shell, Profil, Settings, Notifikasi, Dashboard)* | Shell & Dashboard | **Not yet prepared** *(Environment & synthetic data prerequisites identified)* | Memerlukan staging DB bersih berisikan akun demo, `FIN-SCN-03` (notifikasi DP/tagihan), riwayat audit log sintetis, serta sesi aktif dalam **Light Mode** pada `1440×900`. |
| **`SS-007` – `SS-016`** *(Buat Order Step 1–2, Tracking Stage 1–8, Order History)* | Order Management | **Not yet prepared** *(Environment & synthetic data prerequisites identified)* | Memerlukan staging DB terisolasi berisi minimal 1 order sintetis di tiap Stage `1` s.d. `8` + 1 order arsip (`FIN-SCN-01`..`06`), data kendaraan/pelanggan fiktif, dan berkas dummy `"CONTOH DOKUMEN"`. |
| **`SS-017`** *(Messenger Workspace — Daftar Tugas Hybrid)* | Messenger (Mobile) | **Blocked** *(Code limitation + environment & synthetic data prerequisites identified)* | Selain staging DB & viewport `390×844` Light Mode, `server/src/services/messengerService.ts` (`getMyTasks`) tidak mengembalikan tugas *Open Pool* dalam mode API. Memerlukan penyesuaian backend yang disetujui terpisah agar *Kolam Tugas Terbuka* tampil bersama *Penugasan Khusus*. |
| **`SS-018` – `SS-020`** *(Antar/Jemput, Proses Samsat, Pengajuan Biaya)* | Messenger (Mobile) | **Not yet prepared** *(Environment & synthetic data prerequisites identified)* | Memerlukan staging DB dengan tugas kurir aktif/pending/kendala milik `Kurir Demo 01` + `FIN-SCN-08` (klaim & struk dummy) di viewport `390×844` Light Mode. |
| **`SS-021`, `SS-022`** *(Messenger Task & Messenger History)* | Messenger (Admin) | **Not yet prepared** *(Environment & synthetic data prerequisites identified)* | Memerlukan staging DB berisi kombinasi tugas belum ditugaskan, berjalan, `Terkendala`, serta riwayat selesai & klaim kurir sintetis (`FIN-SCN-08`). |
| **`SS-023` – `SS-031`, `SS-039`** *(Seluruh 8 Modul Finance, Form 3-Tab, Detail, A5, Void)* | Finance | **Not yet prepared** *(Environment & synthetic data prerequisites identified)* | Memerlukan staging DB bersih terisi lengkap 10 skenario sintetis **`FIN-SCN-01` s.d. `FIN-SCN-10`** plus rekening contoh non-PII dalam **Light Mode** `1440×900`. |
| **`SS-032` – `SS-035`, `SS-042`** *(Master Layanan, Wilayah & Samsat, Metode Bayar, Biaya Layanan, Harga Dasar)* | Master Data | **Not yet prepared** *(Environment & synthetic data prerequisites identified)* | Memerlukan staging DB terisolasi berisi rekening bank sintetis (menggantikan rekening nyata bila ada) + minimal 1 kantor contoh bertarif khusus agar filter/override terlihat. |
| **`SS-036`, `SS-037`, `SS-040`, `SS-041`** *(Karyawan, Pengguna Internal & Pelanggan Web, Hak Akses, Audit Log)* | Manajemen | **Not yet prepared** *(Environment & synthetic data prerequisites identified)* | Memerlukan staging DB berisi akun & karyawan sintetis (NIK `000000000000000X`), 1 akun Pelanggan Web demo, serta log audit `FIN-SCN-09` untuk **SVP** di **Light Mode** `1440×900`. |
| **`SS-038`** *(Dashboard Messenger — Option A)* | Messenger (Mobile) | **Blocked** *(Environment/layout prerequisite & synthetic data prerequisites identified)* | Memerlukan staging DB dengan `Tugas Selesai`, `Tugas Aktif`, & `Klaim Cair` (`FIN-SCN-08`) terisi pada `Kurir Demo 01`, plus keputusan penangkapan (mengomposisikan counter header Workspace + 3 KPI di tampilan Profil, atau penambahan komponen UI terpadu di fase perbaikan). |

---

## E. Outstanding Prerequisites (Perubahan Minimal yang Diusulkan untuk Fase Terpisah yang Disetujui)

Agar staging aman 100%, *reproducible*, dan mampu menghasilkan seluruh **`SS-001` s.d. `SS-042`** tanpa menyentuh `server/data/database.sqlite`, berikut rincian komponen/berkas yang perlu disentuh pada fase persiapan kode/infrastruktur terpisah:

1. **Konfigurasi Port & Proxy Dinamis pada `vite.config.ts`**:
   - *Limitasi saat ini*: Port `3000` dan target proxy `http://localhost:3001` di-hardcode (`vite.config.ts:36-44`), sehingga bentrok dengan proses eksisting yang memakai port `3001`.
   - *Usulan perubahan minimal*: Baca `process.env.VITE_DEV_PORT` (default `3000`) dan `process.env.VITE_API_PROXY_TARGET` (default `http://localhost:3001`) agar staging screenshot dapat berjalan terisolasi di pasangan port khusus (mis. `3010` → `3011`).
2. **Script Bootstrap & Seeder Staging Sintetis Terisolasi (Tanpa `copyFileSync` DB Operasional)**:
   - *Limitasi saat ini*: `scripts/dev-orchestrator.cjs` & `scripts/run-sandbox-server.cjs` menyalin `server/data/database.sqlite`, dan `seed.ts` tidak mengisi transaksi `FIN-SCN-01`..`10`.
   - *Usulan perubahan minimal*: Buat script staging terpisah (mis. `scripts/start-manual-staging.cjs` + seeder sintetis `FIN-SCN-01`..`10`) yang menginisialisasi `DB_PATH`, `UPLOAD_DIR`, dan `BACKUP_DIR` pada direktori baru bersih di `os.tmpdir()` dengan **nol salinan dari `server/data/database.sqlite`**, memvalidasi hash DB operasional sebelum & sesudah sesi, dan mengisi akun/order/kas/dokumen `"CONTOH / SAMPLE"`.
3. **Dukungan *Open Pool* pada `server/src/services/messengerService.ts` (Untuk `SS-017` Hybrid)**:
   - *Limitasi saat ini*: `getMyTasks()` (`L1098-1171`) memfilter ketat hanya tugas yang sudah di-assign ke `user.employeeId`, menyembunyikan *Kolam Tugas Terbuka* yang disetujui pada `NBC-02`.
   - *Usulan perubahan minimal*: Tambahkan pengembalian daftar order unassigned yang siap diklaim (*Stage 2 Penjadwalan*, *Stage 4 Proses Samsat* / *Jemput Hasil*, *Stage 7 Pengantaran* yang belum memiliki assignee dan belum `Datang Langsung` / dibatalkan) dengan sanitasi biaya jasa `0`, sesuai kontrak tampilan Hybrid di `MessengerPoolTasksView.tsx`.
4. **Dukungan Light Mode Deterministik untuk `/login` (`src/app/components/ThemeProvider.tsx` atau Lingkungan Browser)**:
   - *Limitasi saat ini*: `ThemeProvider.tsx` (`L13-31`) default ke `"dark"` dan `/login` tidak punya toggle tema UI.
   - *Usulan perubahan minimal*: Menjalankan sesi capture pada profil browser yang mengeset OS `prefers-color-scheme: light` tanpa state tersimpan sebelumnya (memanfaatkan baris 21–22 `ThemeProvider.tsx` apabila benar-benar bekerja saat *first load* tanpa mengubah kode), **atau** menambahkan flag URL/env opsional `?theme=light` / `VITE_DEFAULT_THEME` di fase perbaikan UI terpisah.

---

## F. Next Recommended Phase

Jangan melanjutkan ke **Phase 3 Screenshot Production** sebelum prasyarat di Bagian E diselesaikan. Urutan fase berikutnya yang direkomendasikan adalah:

1. **Approval & Pelaksanaan *Pre-Capture Staging Setup Phase* (Terpisah & Disetujui)**: Terapkan 4 prasyarat minimal pada Bagian E (`vite.config.ts` port dinamis, script staging murni tanpa salinan DB operasional + seeder `FIN-SCN-01`..`10`, dukungan Open Pool di `messengerService.ts` untuk `SS-017`, dan kepastian Light Mode pada `/login` untuk `SS-001`).
2. **Verifikasi Kesiapan Staging**: Pastikan server staging berjalan pada port terisolasi (mis. `3010`/`3011`), tersambung ke DB sintetis di `os.tmpdir()`, dalam **Light Mode**, serta `server/data/database.sqlite` tetap 100% utuh.
3. **Eksekusi Ulang Phase 3 — Screenshot Production & Integrasi Manual**: Tangkap seluruh `SS-001` s.d. `SS-042`, beri anotasi merah standar, simpan ke `docs/user-manual/assets/screenshots/`, dan gantikan seluruh placeholder pada Bab 7–19 menuju rilis final **`User Manual Admin SUN89 v1.0`**.
