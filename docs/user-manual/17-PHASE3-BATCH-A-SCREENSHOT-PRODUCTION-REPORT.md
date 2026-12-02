# PHASE 3 SCREENSHOT PRODUCTION REPORT — BATCH A (`SS-001` – `SS-022`)
## SUN89 Biro Jasa Admin User Manual

**Tanggal Eksekusi:** 19 November 2026  
**Scope Batch:** **`SS-001` sampai dengan `SS-022`** *(Batch B `SS-023`–`SS-042` belum dijalankan / dihentikan sesuai Stop Condition)*  
**Lingkungan Sumber Capture:** Isolated Staging Application (`http://localhost:3100` → API `http://localhost:3101`)  

---

## A. Recovery Checkpoint

Proses resume dimulai dengan verifikasi filesystem aktual pada `docs/user-manual/assets/screenshots/raw/` dan kesiapan lingkungan staging terisolasi sebelum melanjutkan capture dari `SS-009`:

1. **File Screenshot Raw yang Ditemukan & Valid saat Recovery (`9` file):**
   - `SS-001-login-page.png` (`62.989` byte, `1024×879`) — **Valid** (Light Mode `/login`, tanpa kredensial terbuka).
   - `SS-002-header-sidebar-livesync.png` (`128.613` byte, `1024×640`) — **Valid** (Header + sidebar expanded `SVP Demo`).
   - `SS-003-profil-pengguna.png` (`112.815` byte, `1024×640`) — **Valid** (`/profile`, `Admin Demo`).
   - `SS-004-pengaturan-akun-notifikasi.png` (`123.333` byte, `1024×640`) — **Valid** (`/settings`, Tab `Notifikasi`, `SVP Demo`).
   - `SS-005-notifikasi-dan-riwayat.png` (`99.553` byte, `1024×640`) — **Valid** (`/notifikasi`, `ORD-1126-007`).
   - `SS-006-dashboard-utama.png` (`130.182` byte, `1024×640`) — **Valid** (`/dashboard`, 3 KPI + grafik selesai animasi + kalender + jadwal).
   - `SS-007-buat-order-step-1.png` (`103.000` byte, `1024×640`) — **Valid** (`/order/buat`, Step 1 `Mutasi Antar Samsat`, data sintetis).
   - `SS-008-buat-order-step-2-ringkasan.png` (`125.414` byte, `1024×640`) — **Valid** (`/order/buat`, Step 2 `QRIS Contoh SUN89`, tanpa submit DB).
   - `SS-014-order-tracking-stage-6-supervisi.png` (`103.520` byte, `1024×640`) — **Valid** (`/order/tracking` Stage 6 Supervisi `SVP Demo`, `ORD-1126-009`).
2. **File Tidak Valid saat Recovery:** `0` file. Kesembilan file di atas lolos inspeksi visual dan dipertahankan tanpa pengambilan ulang.
3. **Checkpoint Resume:** Dilanjutkan langsung dari **`SS-009`** (`Order Tracking — Stage 1: Verifikasi`), dilanjutkan berurutan hingga **`SS-022`** (mengecualikan `SS-014` yang sudah valid).

---

## B. Capture Summary (Batch A)

| Metrik | Jumlah | Keterangan |
|---|---:|---|
| **Total Target ID Batch A** | **22 ID** | `SS-001` s.d. `SS-022` (`SS-015` dibagi `SS-015a` Stage 7 & `SS-015b` Stage 8) |
| **Total Raw Screenshot Captured** | **23 file** | Tersimpan utuh non-destruktif di `docs/user-manual/assets/screenshots/raw/` |
| **Total Final Screenshot Assets** | **23 file** | Tersimpan di `docs/user-manual/assets/screenshots/` (`12` beranotasi + `11` clean) |
| **Total `CAPTURED + ANNOTATED`** | **12 ID (`12` file)** | `SS-002`, `SS-005`, `SS-006`, `SS-007`, `SS-008`, `SS-009`, `SS-011`, `SS-013`, `SS-016`, `SS-017`, `SS-019`, `SS-021` (anotasi `#DC2626`, `2px`, penanda `1`–`4` tanpa menutupi teks/tombol) |
| **Total `CAPTURED` (Clean Tanpa Anotasi)** | **10 ID (`11` file)** | `SS-001`, `SS-003`, `SS-004`, `SS-010`, `SS-012`, `SS-014`, `SS-015` (`SS-015a` + `SS-015b`), `SS-018`, `SS-020`, `SS-022` |
| **Total `BLOCKED`** | **0 ID** | Tidak ada ID Batch A yang terblokir |
| **Total `NOT CAPTURED` (dalam Batch A)** | **0 ID** | Seluruh `SS-001`–`SS-022` selesai dicapture & diinspeksi |

*(Catatan: `SS-023` sampai dengan `SS-042` merupakan scope Batch B dan sengaja tidak dikerjakan pada batch ini.)*

---

## C. Screenshot Inventory (`SS-001` – `SS-022`)

| ID | File Final (`docs/user-manual/assets/screenshots/`) | Viewport / Role / Tema | Status Aktual | Ringkasan Visual Terverifikasi |
|---|---|---|---|---|
| `SS-001` | `SS-001-login-page.png` | `1440×900` (1024×879 file) • Unauth • Light | **`CAPTURED`** | Halaman `/login` Mode Terang, field Email kosong & Password masked (`••••••••`). |
| `SS-002` | `SS-002-header-sidebar-livesync.png` | `1440×900` (1024×640) • `SVP` • Light | **`CAPTURED + ANNOTATED`** | **①** Sidebar expanded, **②** Pill `LIVE` & `Reload`, **③** Tema/Notifikasi/Settings, **④** Chip `SVP Demo`. |
| `SS-003` | `SS-003-profil-pengguna.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED`** | `/profile` akun `Admin Demo`, 3 KPI profil, informasi sintetis, aktivitas terakhir. |
| `SS-004` | `SS-004-pengaturan-akun-notifikasi.png` | `1440×900` (1024×640) • `SVP` • Light | **`CAPTURED`** | `/settings` Tab `Notifikasi` (`SVP Demo`, 4 switch notifikasi aktif). |
| `SS-005` | `SS-005-notifikasi-dan-riwayat.png` | `1440×900` (1024×640) • `SVP` • Light | **`CAPTURED + ANNOTATED`** | **①** Tab Notifikasi & SMTP, **②** `Tandai Semua Dibaca`, **③** Filter & baris `ORD-1126-007`. |
| `SS-006` | `SS-006-dashboard-utama.png` | `1440×900` (1024×640) • `SVP` • Light | **`CAPTURED + ANNOTATED`** | **①** 3 KPI (`14` Berkas, `6` Client, `3` Task), **②** Grafik Tren & Distribusi, **③** Kalender & Jadwal. |
| `SS-007` | `SS-007-buat-order-step-1.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED + ANNOTATED`** | **①** Stepper 2-step, **②** Data `Budi Santoso`, **③** `Mutasi Antar Samsat`, `B 1234 XYZ`. |
| `SS-008` | `SS-008-buat-order-step-2-ringkasan.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED + ANNOTATED`** | **①** Step 2 aktif, **②** 6 dokumen persyaratan, **③** `Bayar di Awal`, `QRIS Contoh SUN89`, `Rp 6.040.000`. |
| `SS-009` | `SS-009-order-tracking-stage-1-verifikasi.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED + ANNOTATED`** | **①** Stepper Stage 1 aktif, **②** `ORD-1126-007` (`Budi Santoso`, `Tarik Berkas`, `Menunggu Verifikasi`). |
| `SS-010` | `SS-010-order-tracking-stage-2-penjadwalan.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED`** | Tab Stage 2 `Penjadwalan` (`ORD-1126-015`, `008`, `012`, `005 Dibatalkan`). |
| `SS-011` | `SS-011-order-tracking-stage-3-verifikasi-dokumen.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED + ANNOTATED`** | Modal `ORD-1126-010`: **①** `CONTOH_DOKUMEN_KTP.png` & `STNK.png`, **②** `Verifikasi & Lanjut ke Samsat`. |
| `SS-012` | `SS-012-order-tracking-stage-4-proses-samsat.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED`** | Tab Stage 4 `Proses Samsat` (`ORD-1126-013` & `ORD-1126-003`). |
| `SS-013` | `SS-013-order-tracking-stage-5-verifikasi-ulang.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED + ANNOTATED`** | **①** Tab Stage 5, **②** `ORD-1126-006` dengan badge merah `Anomali Biaya (s > T)`. |
| `SS-014` | `SS-014-order-tracking-stage-6-supervisi.png` | `1440×900` (1024×640) • `SVP` • Light | **`CAPTURED`** | Tab Stage 6 `Supervisi` (`SVP Demo`, `ORD-1126-009` status `Menunggu Approval`). |
| `SS-015a` | `SS-015a-order-tracking-stage-7-pengantaran.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED`** | Tab Stage 7 `Pengantaran` (`ORD-1126-004`, `002`, `016`). |
| `SS-015b` | `SS-015b-order-tracking-stage-8-pengurusan-selesai.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED`** | Tab Stage 8 `Pengurusan Selesai` (`ORD-1126-014`, tombol `Selesai`). |
| `SS-016` | `SS-016-order-history-rekap.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED + ANNOTATED`** | **①** Bar filter/reset, **②** 4 KPI (`Rp 6.550.000`), **③** `ORD-1126-001` & `011` (`Selesai & Lunas`). |
| `SS-017` | `SS-017-messenger-workspace-daftar-tugas.png` | `390×844` (474×1024) • `Messenger` • Light | **`CAPTURED + ANNOTATED`** | **①** Direct `ORD-1126-015`, **②** Open Pool `ORD-1126-008`, **③** 4-tab bottom navigation. |
| `SS-018` | `SS-018-messenger-workspace-antar-jemput.png` | `390×844` (474×1024) • `Messenger` • Light | **`CAPTURED`** | Tab `Antar/Jemput` (`ORD-1126-012` Jemput & `ORD-1126-002` Pengantaran). |
| `SS-019` | `SS-019-messenger-workspace-proses-samsat.png` | `390×844` (474×1024) • `Messenger` • Light | **`CAPTURED + ANNOTATED`** | Detail `ORD-1126-003`: **①** Progress 25%, **②** `Ubah Biaya` & `Mulai Proses`, **③** Sticky bar bawah. |
| `SS-020` | `SS-020-messenger-workspace-pengajuan-biaya.png` | `390×844` (474×1024) • `Messenger` • Light | **`CAPTURED`** | Tab `Pengajuan Biaya` (4 KPI, `+ Ajukan Biaya`, filter status, `REIMB-DEMO-001`). |
| `SS-021` | `SS-021-messenger-task-admin.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED + ANNOTATED`** | **①** 4 KPI & Portal History, **②** Filter multi-kriteria, **③** Tabel 8 tugas aktif. |
| `SS-022` | `SS-022-messenger-history.png` | `1440×900` (1024×640) • `Admin` • Light | **`CAPTURED`** | `/messenger/history` direktori 3 kurir demo dengan KPI & tombol `Buka Riwayat Tugas`. |

---

## D. Integration Summary

1. **Chapter yang Diperbarui (`3` dokumen):**
   - `docs/user-manual/01-GENERAL-APPLICATION-DAN-DASHBOARD.md` — Terintegrasi `6` screenshot: `SS-001`, `SS-002`, `SS-003`, `SS-005`, `SS-004`, `SS-006`.
   - `docs/user-manual/02-ORDER-MANAGEMENT.md` — Terintegrasi `11` file (`10` ID): `SS-007`, `SS-008`, `SS-009`, `SS-010`, `SS-011`, `SS-012`, `SS-013`, `SS-014`, `SS-015a` (Stage 7), `SS-015b` (Stage 8), `SS-016`.
   - `docs/user-manual/03-MESSENGER.md` — Terintegrasi `6` screenshot: `SS-017`, `SS-018`, `SS-019`, `SS-020`, `SS-021`, `SS-022`.
2. **Placeholder yang Tetap Dipertahankan (Out of Scope Batch A):**
   - `docs/user-manual/03-MESSENGER.md` baris 64: `[SCREENSHOT SS-038 — Dashboard / Ringkasan Kinerja Messenger]` *(Scope Batch B)*.
   - Seluruh placeholder `SS-023` s.d. `SS-037` dan `SS-039` s.d. `SS-042` pada Chapter `04`, `05`, `06`.
3. **Dokumen Tracking & Indeks yang Diperbarui:**
   - `docs/user-manual/07-SCREENSHOT-MAPPING.md` (`SS-001`–`SS-022` diperbarui menjadi `CAPTURED` / `CAPTURED + ANNOTATED`).
   - `docs/user-manual/README.md` (menambahkan referensi laporan `17-PHASE3-BATCH-A-SCREENSHOT-PRODUCTION-REPORT.md`).

---

## E. Staging Safety Verification

Berdasarkan pemeriksaan langsung selama eksekusi Batch A:

1. **Konfigurasi Orchestrator Aktif (`task-5277` — `scripts/staging-orchestrator.cjs`):**
   - Frontend: `http://localhost:3100`
   - Backend API: `http://localhost:3101`
   - Staging Root: `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging`
   - Staging SQLite DB: `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\staging.sqlite` (`1.302.528` byte)
   - Staging Uploads: `C:\Users\mahes\AppData\Local\Temp\sun89_manual_staging\uploads`
2. **Kebersihan Origin Browser (`BROWSER_HOST_FACTS`):** Seluruh sesi capture tercatat hanya mengunjungi origin `http://localhost:3100` (`blocked_origins: none`). Tidak pernah menyentuh `localhost:3000`.
3. **Proteksi Aset Operasional:**
   - `git status --short server/data .env` bersih tanpa perubahan.
   - `server/data/database.sqlite`, `.env`, kredensial operasional, folder uploads/backups produksi, dan riwayat Git tidak dibaca/disalin/dimodifikasi untuk keperluan capture.
   - Daemon orchestrator staging `task-5277` telah dihentikan cleanly setelah `SS-022` selesai diinspeksi.

---

## F. Issues & Observasi Aktual UI/Capture (Tanpa Modifikasi Kode Aplikasi)

1. **UI Issue Minor — Preview Thumbnail Reimbursement (`SS-020`):** Pada tab `Pengajuan Biaya`, elemen `<img src="/api/documents/DOC-STG-STRUK-REIMB/preview">` pada `REIMB-DEMO-001` menampilkan ikon gambar rusak karena permintaan HTTP `<img>` langsung tidak menyertakan token otorisasi (`401 Unauthorized`). Layar tetap informatif sebagai panduan UI workspace mobile; perbaikan teknis di luar scope Batch A.
2. **UI Layout Note — Horizontal Overflow Tabel pada `1440×900` Expanded Sidebar (`SS-009`, `SS-010`, `SS-012`, `SS-013`, `SS-014`, `SS-015a`, `SS-016`, `SS-021`):** Saat sidebar kiri dalam kondisi expanded pada viewport `1440×900`, tabel di `/order/tracking`, `/order/rekap`, dan `/messenger/tasks` melebihi lebar container (`24px` s.d. `463px`), sehingga kolom `Aksi` paling kanan berada pada area scroll horizontal ketika `scrollLeft=0` dipertahankan agar `Nomor Order` & `Nama Customer` terbaca penuh.
3. **UI Mobile Narrow Viewport Truncation (`SS-017`, `SS-018`, `SS-020` pada `390×844`):** Judul header mobile terpotong `W..` dan chip filter paling kanan sedikit terpotong di tepi kanan scroll horizontal (`Ar...`, `Jemput H...`, `Dibay...`), konsisten dengan tata letak mobile aktual.
4. **Pembagian File `SS-015`:** Untuk menampilkan UI aktual tanpa kolase buatan, `SS-015` disimpan sebagai `SS-015a-order-tracking-stage-7-pengantaran.png` dan `SS-015b-order-tracking-stage-8-pengurusan-selesai.png`.
5. **Business Confirmation Pending:** Status `NBC-03` s.d. `NBC-10` mengikuti dokumen `08-NEEDS-BUSINESS-CONFIRMATION.md` dan `12-PRE-PHASE3-ALIGNMENT-AND-READINESS.md` *(tidak ada perubahan keputusan bisnis pada fase ini)*.

---

## G. Resume Checkpoint Berikutnya

- **Batch A Status:** **SELESAI (`SS-001` – `SS-022`, `22/22` ID / `23/23` file).**
- **Checkpoint Berikutnya (Hanya untuk Batch B bila disetujui):** Mulai dari **`SS-023`** (`Finance → Profit`) hingga **`SS-042`** (termasuk `SS-038 — Dashboard Messenger` pada `03-MESSENGER.md` baris 64).
