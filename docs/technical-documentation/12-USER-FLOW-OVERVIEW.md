# 12 — Gambaran Umum Alur Pengguna & Proses Bisnis (*User Flow & Workflow Overview*)

> **Basis Bukti:** Inspeksi statis kode sumber Frontend (`src/app/App.tsx`, `src/app/config/navigationConfig.ts`, `src/app/config/routeConfig.ts`, `src/app/data/permissionStore.ts`, `src/app/utils/useLiveSync.tsx`) dan Backend (`server/src/app.ts`, `server/src/config/defaultPermissions.ts`, `server/src/middleware/auth.ts`, `server/src/utils/canonicalIdentity.ts`, `server/src/routes/*.ts`).  
> **Prinsip Penyusunan:** Seluruh aktor, hak akses, dan keterhubungan alur di bawah ini mencerminkan implementasi kode aktual, bukan asumsi ideal atau ringkasan manual pengguna.

---

## 1. Ruang Lingkup (*Scope*)

Dokumentasi Phase C memetakan alur pengguna (*user flow*) dan alur bisnis (*business workflow*) aktual pada ekosistem **Admin SUN89 — Biro Jasa Management System**, mencakup:

1. **Panel Operasional Desktop (`administrator`, `admin`, `finance`):** Antarmuka React SPA di balik *Desktop Shell* (`src/app/App.tsx:510–936`).
2. **Workspace Khusus Kurir (`messenger`):** Antarmuka terpisah bebas *sidebar* admin (`MessengerWorkspace.tsx` di `src/app/App.tsx:460–503`).
3. **Portal & API Pelanggan Publik (`/api/v1/public`, `/api/public`):** Titik integrasi pembuatan order web pelanggan, pelacakan status tanpa login, dan manajemen akun/kendaraan pelanggan (`server/src/routes/publicRoutes.ts`, `server/src/controllers/publicController.ts`).

---

## 2. Identifikasi Aktor & Peran (*Actors & Roles*)

### 2.1 Peran Kanonikal Internal (4 Peran Resmi)

Backend menegakkan tepat **4 peran kanonikal** melalui `JABATAN_TO_CANONICAL_ROLE` dan `resolveCanonicalRoleFromUser()` (`server/src/utils/canonicalIdentity.ts:60–197`) serta `normalizeRole()` pada Frontend (`src/app/data/permissionStore.ts:63–71`):

| Peran (`role`) | Pemetaan `jabatan` | Identifikasi UI & Sistem | Mekanisme Gating di Kode | Status |
|---|---|---|---|---|
| **`administrator`** | `SVP` | Super User / Supervisor (pemegang otoritas penuh non-editable; tidak muncul sebagai kartu edit di `AccessManagement.tsx`). | `requireRoles("administrator")` dan bypass penuh pada `requirePermission` (`auth.ts:525`) serta `requireStageAuthority` (`auth.ts:255`). Di Frontend, `permissionStore` selalu memaksa seluruh modul & Stage 1–8 `true` (`permissionStore.ts:588`). | **Confirmed** |
| **`admin`** | `ADMIN` | Staf Administrasi Operasional (order, tugas kurir, master data, karyawan, kas messenger). | Dibatasi matriks `role_permissions` di SQLite. **Stage 6 (`stage6_supervisi`) dikunci permanen `false`** di backend (`auth.ts:373`, `defaultPermissions.ts:170`) dan validator (`permissionValidator.ts`), namun dapat memajukan Stage 5 → Stage 6 (`auth.ts:399–400`). | **Confirmed** |
| **`finance`** | `FINANCE` | Staf Keuangan & Kasir (invoice, verifikasi pembayaran, kas kantor, pengeluaran, kas messenger, penjualan, laba rugi, cashback). | Dibatasi matriks `role_permissions`. Diblokir total dari mutasi tahap operasional via `requireStageAuthority` (`auth.ts:270`), namun diizinkan memverifikasi pembayaran melalui `/api/orders/:orderNo/verify-payment` (`orderRoutes.ts:189`) dan modul `/api/finance/*`. | **Confirmed** |
| **`messenger`** | `MESSENGER` / `KURIR` | Kurir Lapangan (penjemputan berkas, proses Samsat, pengantaran hasil, pengajuan reimbursement). | Login mewajibkan relasi valid ke baris aktif di tabel `employees` (`authService.ts:17–69, 115–122`). UI langsung dialihkan ke `MessengerWorkspace` (`App.tsx:460`). Diblokir dari mutasi tahap via `requireStageAuthority` (`auth.ts:260`), namun diizinkan pada endpoint tugas kurir (`/tasks/:taskType/*`, `/pickup/*`, `/samsat/*`, `/delivery/*`, `PUT /api/orders/:orderNo`, `/api/messenger/*`). | **Confirmed** |

> **Catatan Legacy Role (`svp`, `spv`, `supervisor`):** `normalizeCanonicalRole` menolak string `"svp"`, `"spv"`, `"supervisor"`, kecuali jalur kompatibilitas historis `jabatan = "SVP"` + `storedRole = "svp"` pada `resolveCanonicalRoleFromUser()` yang dipetakan menjadi `"administrator"` sampai migrasi manual `2026-11-15-001` dijalankan.

### 2.2 Aktor Eksternal (Portal Pelanggan Publik)

| Aktor | Sumber Bukti | Ruang Lingkup Akses | Status |
|---|---|---|---|
| **Pelanggan Publik Terautentikasi (`role: "customer"`)** | `publicRoutes.ts:93–101`, `publicController.ts:1598–2383` | Login/register akun portal (`customer_accounts`), kelola profil & daftar kendaraan (`vehicles`), lihat riwayat order sendiri, dan buat order web terikat `customer_id`. | **Confirmed** |
| **Pengunjung Anonim Publik** | `publicRoutes.ts:68–88`, `publicController.ts:44–1314` | Baca katalog layanan, Samsat, wilayah, metode pembayaran, estimasi tarif (`GET /pricing`), buat order publik (`POST /orders`), dan lacak order dengan `nopol` (`GET /orders/tracking`). | **Confirmed** |

### 2.3 Matriks Ringkas Peran vs. Kemampuan Default (`CANONICAL_PERMISSIONS` + Middleware)

Penting untuk membedakan **konfigurasi default di database (`server/src/config/defaultPermissions.ts:75–275`)** dengan **kebijakan keras di kode backend (`middleware/auth.ts` & `routes/*.ts`)** dan **visibilitas UI (`App.tsx` & `permissionStore.ts`)**:

| Domain / Kemampuan | `administrator` (SVP) | `admin` (Default) | `finance` (Default) | `messenger` (Default) |
|---|---|---|---|---|
| **Dashboard** | `view` + `manage` | `view` + `manage` | `view` | `view` *(via `MessengerDashboardView`)* |
| **Order — Buat Order** | `view` + `manage` | `view` + `manage` | Tidak | Tidak |
| **Order — Tracking Stage 1–5 & 7–8** | Penuh | Penuh *(dinamis)* | `view` + `verify-payment` | Tidak lewat `/advance`; lewat aksi task lapangan |
| **Order — Stage 6 (`Supervisi`)** | **Eksklusif Penuh** | **Terkunci (`false` permanen)** | Tidak | Tidak |
| **Order — Rekap / Arsip** | Penuh + Hard Delete + Erasure | Penuh + Hard Delete *(tanpa Erasure user)* | `view` | Tidak |
| **Messenger Task & History** | Penuh | Penuh | `messenger-history` `view` | Penuh (tugas kurir & klaim) |
| **Finance — Kas Messenger** | Penuh + Void + Delete | `view` + `manage` + Transfer kas | `view` + `manage` + Transfer kas | `GET /kas-messenger` (`view` via `messenger-task`) |
| **Finance — Invoice, Profit, Kas Kantor, Laba Rugi, Cashback** | Penuh + **Void (`administrator`-only)** + Delete | Tidak *(dapat diubah via `AccessManagement`, kecuali Void & Delete ledger tetap SVP-only)* | `view` + `manage` *(tanpa Void & Delete ledger)* | Tidak |
| **Master Data (Layanan, Samsat, Harga, Estimasi)** | Penuh | Penuh *(route hanya cek `requireRoles`)* | Tidak *(kecuali `master-metode-pembayaran`)* | Tidak |
| **Manajemen Karyawan** | Penuh | Penuh | Operational Lookup saja (`/employees/operational-lookup`) | Tidak |
| **Manajemen Pengguna, Hak Akses, Audit Log, Notifikasi SMTP** | Penuh (+ Immutable `audit_logs` = HTTP `405` saat clear) | Tidak default *(pengguna & audit dapat diaktifkan; Hak Akses, Permanent Erasure, & ubah Pengaturan SMTP tetap SVP-only)* | Hanya `GET /users/customers` jika `manajemen-pengguna` diaktifkan; read-only `/settings` | Read-only `/settings` & `/profile` |

---

## 3. Titik Masuk Aplikasi & Ringkasan Navigasi (*Entry & Navigation Overview*)

1. **Titik Masuk Auth (`/` atau rute mana saja saat `!isAuthenticated`):**
   - `App.tsx:445–452` mengarahkan seluruh rute ke `/login` (`Auth.tsx`) sambil menyimpan asal rute di `location.state.from`.
2. **Pemisahan Setelah Login (`App.tsx:419–420, 460–514`):**
   - Jika `role === "messenger"`: diarahkan ke `/messenger/workspace` (`MessengerWorkspace.tsx`), kecuali rute `/settings` (`App.tsx:461–486`) dan `/messenger/dashboard`. Sidebar desktop admin tidak pernah dirender untuk kurir.
   - Jika `role` adalah `administrator`, `admin`, atau `finance`: masuk ke *Desktop Shell* dan secara default menuju `/dashboard` (atau rute tujuan awal di `location.state.from`).
3. **Konfigurasi Navigasi & Rute (`navigationConfig.ts` & `routeConfig.ts`):**
   - Sidebar desktop merender **6 kelompok menu**: `Dashboard`, `Finance` (8 sub-menu), `Master Data` (5 sub-menu), `Manajemen` (4 sub-menu), `Messenger` (2 sub-menu), dan `Order` (3 sub-menu), yang disaring secara dinamis oleh `permissionStore.getFilteredMenuItems(userRole, menuItems)` (`App.tsx:511`).
   - Pengalihan kompatibilitas rute: `/finance/pengeluaran` → `/finance/kas-kantor` (`App.tsx:506, 883`) dan `/finance/tagihan` → `/finance/belum-bayar` (`App.tsx:889`).
   - **Navigation Guard (`NavigationGuardContext.tsx`):** Formulir yang menandai `isDirty: true` menahan perpindahan rute sidebar atau tombol kembali header lewat dialog konfirmasi *"Tinggalkan Halaman?"* (`App.tsx:530–570, 939–969`).
4. **Sinkronisasi Otomatis (`LiveSyncManager` di `useLiveSync.tsx`):**
   - Berjalan di latar dengan polling 45 detik saat tab aktif, sinkronisasi saat fokus tab (>10 detik), pengecekan online/offline (`/api/health/live`), dan penyiaran mutasi lintas tab (`BroadcastChannel("sun89_order_sync")` + `localStorage` event `"sun89_sync_pulse"`). Detail lengkap ada di [`13-AUTHENTICATION-AND-APPLICATION-FLOW.md`](./13-AUTHENTICATION-AND-APPLICATION-FLOW.md).

---

## 4. Inventaris Workflow & Peta Hubungan Antarmodul

| Kode Alur | Domain Workflow | Aktor Utama | Dokumen Detail |
|---|---|---|---|
| **WF-01** | Autentikasi, Verifikasi DB Real-Time, Inisialisasi Store, Navigasi, Dashboard & LiveSync | Semua Staff (4 Role) + Pelanggan Portal | [`13-AUTHENTICATION-AND-APPLICATION-FLOW.md`](./13-AUTHENTICATION-AND-APPLICATION-FLOW.md) |
| **WF-02** | Siklus Order 8 Tahap, Buat Order, Validasi Biaya, Revisi Stage 4–6, Koreksi, Arsip & Erasure | `admin`, `administrator` (SVP), `finance` (payment) | [`14-ORDER-WORKFLOW.md`](./14-ORDER-WORKFLOW.md) |
| **WF-03** | Daftar Tugas Pool/Terassign, Jemput/Antar Berkas, Proses Samsat & Kendala, Reimbursement | `messenger`, `admin`, `administrator`, `finance` | [`15-MESSENGER-WORKFLOW.md`](./15-MESSENGER-WORKFLOW.md) |
| **WF-04** | Billing Invoice, Pembayaran & Verifikasi, Data Penjualan 3-Tab, Kas Kantor & Kas Messenger, Transfer Internal, Void, Cashback, Laba Rugi | `finance`, `administrator`, `admin` | [`16-FINANCE-WORKFLOW.md`](./16-FINANCE-WORKFLOW.md) |
| **WF-05** | Master Layanan, Wilayah & Samsat, Harga Dasar & Tarif Operasional, Biaya Layanan, Metode Pembayaran, Estimator, Karyawan, Pengguna & RBAC | `administrator`, `admin`, `finance` *(metode bayar)* | [`17-MASTER-DATA-AND-ADMIN-WORKFLOW.md`](./17-MASTER-DATA-AND-ADMIN-WORKFLOW.md) |
| **WF-06** | Upload/Validasi Magic-Bytes Dokumen, Tiket In-Memory Preview/Download, Notifikasi UI & SMTP, Audit Log Imutabel | Semua Staff + Pelanggan Web | [`18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md`](./18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md) |
| **WF-07** | Handoff Lintas Role (Admin ↔ Messenger ↔ SVP ↔ Finance ↔ Public Web) & Peta Exception Global | Lintas Peran | [`19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md`](./19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md) |

---

## 5. Diagram Gambaran Umum Lintas Sistem (Mermaid)

```mermaid
flowchart LR
    PUB["Pelanggan Web / Publik (/api/v1/public)"] -->|"POST /orders + Upload Berkas"| ORD["Order Stage 1: Verifikasi"]
    ADM["Admin / SVP (Buat Order & Tracking)"] -->|"Buat / Kelola Order (Stage 1-5, 7-8)"| ORD
    FIN["Finance (Data Penjualan / Invoice)"] -->|"Tambah / Tagih / Verifikasi Bayar"| INV["Finance Invoice & Pembayaran"]
    ORD <-->|"Sinkron 2-Arah (orderStore <-> financeStore)"| INV

    ORD -->|"Stage 2/4/7 Penugasan Kurir"| MSG["Messenger Workspace (Jemput, Samsat, Antar, Reimbursement)"]
    MSG -->|"Kirim Hasil / Pengajuan Biaya"| ORD
    MSG -->|"Klaim Uang Jalan"| REIMB["Reimbursement & Kas Messenger"]
    REIMB -->|"Review & Bayar (Admin/Finance/SVP)"| INV

    ORD -->|"Selesai Stage 5 -> Masuk Antrean"| SVP["SVP / Administrator (Stage 6: Supervisi, Void, RBAC, Erasure)"]
    SVP -->|"Approve Stage 6 -> Stage 7"| ORD
    INV -->|"Void / Audit / Cashback / Laba Rugi"| SVP
```

---

## 6. Navigasi Dokumen Phase C

1. [`13-AUTHENTICATION-AND-APPLICATION-FLOW.md`](./13-AUTHENTICATION-AND-APPLICATION-FLOW.md) — Alur Autentikasi, Sesi, Inisialisasi, Navigasi, Dashboard, LiveSync, & Portal Publik.
2. [`14-ORDER-WORKFLOW.md`](./14-ORDER-WORKFLOW.md) — Siklus Order Lengkap (Stage 1–8), Revisi Biaya, Koreksi, & Penghapusan.
3. [`15-MESSENGER-WORKFLOW.md`](./15-MESSENGER-WORKFLOW.md) — Workflow Messenger Workspace, Pool Tasks, Antar/Jemput, Samsat, & Reimbursement.
4. [`16-FINANCE-WORKFLOW.md`](./16-FINANCE-WORKFLOW.md) — Invoice, Pembayaran, Void, Data Penjualan, Kas Kantor, Kas Messenger, Cashback, & Laba Rugi.
5. [`17-MASTER-DATA-AND-ADMIN-WORKFLOW.md`](./17-MASTER-DATA-AND-ADMIN-WORKFLOW.md) — Master Data, Estimator/Pricing, Karyawan, Pengguna, & RBAC.
6. [`18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md`](./18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md) — Dokumen, Tiket Streaming, Notifikasi SMTP/UI, & Audit Trail.
7. [`19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md`](./19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md) — Matriks Handoff Lintas Peran & Alur Exception Menyeluruh.
8. [`20-PHASE-C-WORKFLOW-REPORT.md`](./20-PHASE-C-WORKFLOW-REPORT.md) — Laporan Penyelesaian Phase C, Diskrepansi, & Item Unknown.
