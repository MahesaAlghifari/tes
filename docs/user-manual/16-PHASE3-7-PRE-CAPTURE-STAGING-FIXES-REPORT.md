# Phase 3.7 — Pre-Capture UI/API Staging Fixes Report

**Document ID:** `16-PHASE3-7-PRE-CAPTURE-STAGING-FIXES-REPORT.md`  
**Phase:** `Phase 3.7 — Pre-Capture UI/API Staging Fixes — SUN89 User Manual`  
**Target States Covered:** `SS-001` (Login Light Mode), `SS-017` (Messenger Self-Claim Pool), `SS-038` (Dashboard Messenger), `SS-027` (Multi-Draft Data Penjualan)  
**Approved Decisions Enforced:** `NBC-01` (Option A — Integrated Dashboard Messenger), `NBC-02` (Option A — Hybrid Assignment), `NBC-11` (Option A — Light Mode)

> [!IMPORTANT]
> **Kebijakan Tanpa Uji & Tanpa Capture:** Sesuai ketentuan Phase 3.7, tidak ada unit test, integration test, E2E/Playwright, build, lint, typecheck, skrip verifikasi, peluncuran aplikasi (`staging:start`), maupun pengambilan screenshot yang dijalankan pada fase ini. Seluruh implementasi diverifikasi melalui **inspeksi kode statis** dan inisialisasi database staging terisolasi (`--init-only`). Status siap screenshot tidak berarti UI telah terverifikasi secara visual.

---

## 1. Phase Objective

Menyelesaikan secara sempit dan terisolasi empat hambatan kesiapan screenshot yang tersisa dari Phase 3.6B (`SS-001`, `SS-017`, `SS-038`, `SS-027`) tanpa mengubah aturan bisnis inti produksi, tanpa melemahkan isolasi database staging, dan tanpa menyentuh modul di luar ruang lingkup.

---

## 2. Reference Documents Reviewed

Seluruh dokumen manual terkait telah ditinjau sebelum implementasi:
- [03-MESSENGER.md](./03-MESSENGER.md) (Bab 12–15 — spesifikasi `Dashboard Messenger` & `Messenger Workspace`)
- [07-SCREENSHOT-MAPPING.md](./07-SCREENSHOT-MAPPING.md)
- [10-SCREENSHOT-PRODUCTION-STANDARD.md](./10-SCREENSHOT-PRODUCTION-STANDARD.md)
- [11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md](./11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md) (`FIN-SCN-01`..`FIN-SCN-10`)
- [12-PRE-PHASE3-ALIGNMENT-AND-READINESS.md](./12-PRE-PHASE3-ALIGNMENT-AND-READINESS.md)
- [13-PHASE3-SCREENSHOT-PRODUCTION-REPORT.md](./13-PHASE3-SCREENSHOT-PRODUCTION-REPORT.md)
- [14-PHASE3-5-STAGING-ENVIRONMENT-PREPARATION-REPORT.md](./14-PHASE3-5-STAGING-ENVIRONMENT-PREPARATION-REPORT.md)
- [15-PHASE3-6B-SYNTHETIC-DATASET-PREPARATION-REPORT.md](./15-PHASE3-6B-SYNTHETIC-DATASET-PREPARATION-REPORT.md)

---

## 3. Safety Constraints Applied

1. **Isolasi Database & Environment Phase 3.6A/3.6B Dipertahankan Penuh:** `SUN89_STAGING_MODE`, `SUN89_SKIP_DOTENV`, `assertSafeStagingDbPath()`, validasi port non-operasional (`3100`/`3101`, menolak `3000`/`3001`), dan larangan fallback ke `server/data/database.sqlite` tidak diubah maupun dilemahkan.
2. **Proteksi Aset Operasional:** Zero akses baca/salin/tulis terhadap `server/data/database.sqlite`, `.env`, `server/uploads`, `server/backups`, kredensial operasional, dan riwayat Git.
3. **Narrow Scope Isolation:** Fitur pra-konfigurasi tema & multi-draft dipagar di balik env staging (`VITE_STAGING_MODE=1`, `VITE_STAGING_DEFAULT_THEME=light`, dan `?demoDrafts=1`) sehingga perilaku normal aplikasi produksi tetap utuh.

---

## 4. `SS-001` Implementation Status — Login Light Mode (`READY IN CODE / STAGING`)

- **Akar Masalah:** `ThemeProvider.tsx` sebelumnya melakukan `useState<Theme>("dark")` dan memeriksa `localStorage`/`prefers-color-scheme` saja, sehingga `/login` selalu mulai dalam Dark Mode di browser standar tanpa tombol toggle pra-login.
- **Perubahan Minimal:**
  - [staging-orchestrator.cjs](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/staging-orchestrator.cjs): Menambahkan `VITE_STAGING_MODE: "1"` dan `VITE_STAGING_DEFAULT_THEME: "light"` ke `stagingFrontendEnv`.
  - [ThemeProvider.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/ThemeProvider.tsx): Menambahkan `resolveInitialTheme()` yang secara sinkron menginisialisasi tema (urutan: `?theme=light|dark` hanya saat `VITE_STAGING_MODE === "1"` → `localStorage.getItem("theme")` → `VITE_STAGING_DEFAULT_THEME` → `matchMedia` → fallback `"dark"`).
- **Dampak Operasional:** Nihil. Ketika env staging tidak diset, perilaku non-staging 100% identik seperti sebelumnya, tanpa memodifikasi alur autentikasi atau `Auth.tsx`.

---

## 5. `SS-017` Implementation Status — Messenger Self-Claim Pool (`READY IN CODE / STAGING`)

- **Akar Masalah:** `messengerService.getMyTasks()` sebelumnya hanya mengembalikan order yang field assignee-nya cocok dengan `user.employeeId`, sehingga order unassigned untuk *Kolam Tugas Terbuka* (`MessengerPoolTasksView.tsx` → `getAvailableUnassignedTasks()`) tidak pernah diterima oleh UI di mode API (padahal `orderService.acceptMessengerTask()` sudah mengizinkan self-claim order unassigned).
- **Perubahan Minimal:**
  - [messengerService.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/messengerService.ts): Menambahkan helper `hasRealCourierIdentity()`, `isTaskSlotClaimedOrDirectlyPending()`, dan `isOrderEligibleForMessengerOpenPool()` serta mengembalikan item Open Pool yang memenuhi syarat di `getMyTasks()` (`isAssigned || isOpenPool`) sambil tetap mensanitasi `biayaJasa: 0` dan `finalBiayaJasa: 0`. Hanya Stage aksi lapangan yang belum dimiliki/dikunci kurir lain (`Step 2` non-Datang Langsung, `Step 4` Proses Samsat/Jemput Hasil, `Step 7` non-Ambil di Kantor) yang masuk ke kolam terbuka.
  - [stagingSyntheticDataset.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/stagingSyntheticDataset.ts): Memastikan kombinasi **Hybrid** nyata hadir di staging DB: `ORD-1126-015` (Direct Assignment `PENDING` ke `EMP-0004` / banner kuning) berdampingan dengan `ORD-1126-008` (Unassigned Open Pool).

---

## 6. `SS-038` Implementation Status — Dashboard Messenger (`READY IN CODE / STAGING`)

- **Akar Masalah:** Counter tugas real-time (`Daftar Tugas`, `Antar/Jemput`, `Proses Samsat`) terpisah di navigasi `MessengerWorkspace`, sementara 3 kartu KPI pribadi (`Tugas Selesai`, `Tugas Aktif`, `Klaim Cair`) hanya berada di `MessengerProfileView`.
- **Perubahan Minimal:**
  - [MessengerDashboardView.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/messenger/MessengerDashboardView.tsx) *(New)*: Membuat komponen terpisah `MessengerDashboardView` dan hook `useMessengerKpis()` yang memakai ulang selector `OrderStore` & `FinanceStore` tanpa mengarang kalkulasi baru, mengintegrasikan konteks kurir (`EMP-...`), **3 Indikator Beban Tugas Real-Time**, dan **3 Kartu KPI Kinerja (`Tugas Selesai`, `Tugas Aktif`, `Klaim Cair`)**.
  - [MessengerWorkspace.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/messenger/MessengerWorkspace.tsx) & [App.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/App.tsx): Menambahkan mode tab `"dashboard"`, props `initialTab` untuk mendukung rute `/messenger/dashboard`, serta tombol ikon `Dashboard Messenger` pada header tanpa mengubah 4 tab navigasi bawah Workspace maupun menggabungkannya dengan `Messenger Task` / `Messenger History`.
  - [MessengerProfileView.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/messenger/MessengerProfileView.tsx): Memakai `useMessengerKpis` agar logika KPI tidak terduplikasi.
  - [stagingSyntheticDataset.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/stagingSyntheticDataset.ts): Menambahkan `ORD-1126-016` (Stage 7 `Dokumen Diserahkan` pada `EMP-0004`) sehingga KPI `Tugas Selesai` bernilai `>= 1` secara alami dari selector eksisting.

---

## 7. `SS-027` Implementation Status — Multi-Draft Data Penjualan (`READY IN CODE / STAGING`)

- **Akar Masalah:** `FinanceAddPage.tsx` menyimpan daftar draft pada state React in-memory (`useState`), sehingga pembukaan ulang form selalu memulai dengan 1 draft kosong dan memerlukan pengisian manual saat capture.
- **Perubahan Minimal (Staging-Only Query Preset):**
  - [DataPenjualan.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/DataPenjualan.tsx) & [FinanceAddPage.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/FinanceAddPage.tsx): Menambahkan dukungan khusus mode staging (`VITE_STAGING_MODE === "1"` **dan** parameter URL `?demoDrafts=1`) melalui `createStagingDemoDraftRows()`. Bila kedua kondisi tersebut terpenuhi pada mode Tambah, form terbuka otomatis berisi 2 draft sintetis sesuai `FIN-SCN-10`:
    - **Draft #1:** Lengkap (`Budi Santoso`, `B 1234 XYZ`, `Perpanjangan 1 Tahun`, nominal `Rp 2.750.000` Lunas).
    - **Draft #2:** Tidak lengkap (`Siti Aminah`, `Plat No = "B"` memicu titik peringatan tab & pill draft amber, `Rp 2.150.000` Kurang Bayar) untuk memperlihatkan indikator peringatan + bilah ringkasan 6 metrik.
  - Tidak ada skema DB baru, tabel draft, maupun logika kalkulasi finansial baru yang ditambahkan.

---

## 8. Files Created

- [src/app/components/messenger/MessengerDashboardView.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/messenger/MessengerDashboardView.tsx)
- [docs/user-manual/16-PHASE3-7-PRE-CAPTURE-STAGING-FIXES-REPORT.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/user-manual/16-PHASE3-7-PRE-CAPTURE-STAGING-FIXES-REPORT.md)

---

## 9. Files Modified

- [scripts/staging-orchestrator.cjs](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/staging-orchestrator.cjs)
- [src/app/components/ThemeProvider.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/ThemeProvider.tsx)
- [server/src/services/messengerService.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/messengerService.ts)
- [server/src/database/stagingSyntheticDataset.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/stagingSyntheticDataset.ts)
- [src/app/components/messenger/MessengerWorkspace.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/messenger/MessengerWorkspace.tsx)
- [src/app/components/messenger/MessengerProfileView.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/messenger/MessengerProfileView.tsx)
- [src/app/App.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/App.tsx)
- [src/app/components/DataPenjualan.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/DataPenjualan.tsx)
- [src/app/components/FinanceAddPage.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/FinanceAddPage.tsx)
- [docs/user-manual/07-SCREENSHOT-MAPPING.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/user-manual/07-SCREENSHOT-MAPPING.md)
- [docs/user-manual/README.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/user-manual/README.md)

*(Catatan: `npm run staging:init` dijalankan sekali terhadap `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\staging.sqlite` untuk memopulasi `ORD-1126-015` dan `ORD-1126-016`, menghasilkan `16 orders, 16 invoices, 12 payments, 19 kas_kantor, 2 kas_messenger, 3 reimbursements, 7 sample files`.)*

---

## 10. Implementation Scope & Technical Approach

Pendekatan fase ini menargetkan titik integrasi paling minimum:
- Aktivasi tema Light Mode (`SS-001`) dan preset multi-draft (`SS-027`) dikunci menggunakan `VITE_STAGING_MODE` / query staging sehingga build maupun mode normal tidak terdampak.
- *Open Pool* (`SS-017`) diaktifkan secara sah melalui layer `messengerService.getMyTasks()` memanfaatkan kontrak `acceptMessengerTask()` dan komponen `MessengerPoolTasksView` yang memang sudah disiapkan sebelumnya.
- *Dashboard Messenger* (`SS-038`) menyatukan counter Workspace + 3 KPI `useMessengerKpis` ke dalam komponen `MessengerDashboardView` terpisah (`/messenger/dashboard`).

---

## 11. Unresolved Business or Technical Blockers

- **Visual Runtime Belum Diuji:** Karena Phase 3.7 melarang keras eksekusi aplikasi, build, TypeScript check, dan browser testing, seluruh perubahan saat ini hanya terverifikasi secara **statis**. Verifikasi render visual aktual seluruh `SS-001`..`SS-042` terjadi pada saat startup staging & capture di fase berikutnya.
- **Item Kebijakan Bisnis Non-Blocker:** `NBC-03` s.d. `NBC-10` serta penerbitan terpisah *Buku Saku Kurir* (`NBC-11`) tetap mengikuti status kebijakan pada Phase 3 & Phase 3.5 dan tidak memblokir capture 42 screenshot.

---

## 12. Staging Compatibility Considerations

- Pada saat menjalankan `npm run staging:start`, browser harus mengakses origin staging **`http://localhost:3100`** (terisolasi `localStorage`-nya dari `http://localhost:3000`/`3001`), sehingga `ThemeProvider` memuat default **Light Mode**.
- Untuk **`SS-027` (`FIN-SCN-10`)**, navigator capture membuka `/finance/data-penjualan/perpanjangan-1-tahun?demoDrafts=1`.
- Untuk **`SS-038`**, navigator capture membuka `/messenger/dashboard` (atau menekan tombol Dashboard di header `MessengerWorkspace`) pada viewport `390×844`.

---

## 13. Screenshot Readiness Changes

| Screenshot ID | Status Sebelum Phase 3.7 (Phase 3.6B) | Status Setelah Phase 3.7 *(Pre-Capture Code & Data Ready — Belum Dicapture)* |
|---|---|---|
| **`SS-001`** *(Login Light Mode)* | `BLOCKED` | **`Ready for Capture (Phase 3.7 Staging Light Default)`** |
| **`SS-017`** *(Messenger Daftar Tugas Hybrid)* | `BLOCKED` | **`Ready for Capture (Phase 3.7 Hybrid Pool API)`** |
| **`SS-038`** *(Dashboard Messenger Option A)* | `BLOCKED` | **`Ready for Capture (Phase 3.7 MessengerDashboardView)`** |
| **`SS-027`** *(Multi-Draft 3-Tab Data Penjualan)* | `PARTIAL` | **`Ready for Capture (Phase 3.7 Staging ?demoDrafts=1)`** |

Dengan selesainya perbaikan terfokus ini, **42 dari 42 ID screenshot (`SS-001` s.d. `SS-042`)** kini berstatus siap data & siap prasyarat kode/staging untuk masuk ke **Phase 3 Screenshot Production** setelah otorisasi resmi pengguna.

---

## 14. Recommended Next Phase

Lanjutkan (hanya setelah persetujuan eksplisit pengguna) ke **Phase 3 — Resumed Screenshot Production (`SS-001` s.d. `SS-042`)** pada environment staging terisolasi (`npm run staging:start`, port `3100` -> `3101`, `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\staging.sqlite`) untuk melakukan verifikasi visual langsung, pengambilan screenshot beranotasi standar, dan penyisipan gambar ke Bab 7–19 manual.
