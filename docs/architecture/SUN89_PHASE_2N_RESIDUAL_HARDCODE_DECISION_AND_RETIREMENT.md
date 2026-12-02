# SUN89 PHASE 2N — RESIDUAL HARDCODE DECISION & SAFE RETIREMENT REPORT

**Tanggal:** 2026-12-01  
**Branch:** `main` (`2e469d6f3c0df0cb62ae20eddd48b967367e2abf`)  
**Cakupan:** Penyelesaian matriks keputusan (`REMOVE` / `MIGRATE` / `KEEP` / `PENDING`) seluruh residual hardcode di luar tujuh area inti (A–G), hardening provisioning/credential production fail-closed, penandaan eksplisit UI fallback keuangan, verifikasi quarantine guard & billing profile pending gate, serta analisis FK/dependency retirement dummy data dan tabel SQL legacy secara read-only terhadap OPDB.

---

## 1. Fresh Preflight, Stabilitas Workspace & Keutuhan Database

Seluruh inspeksi dan perubahan Phase 2N menjaga pekerjaan lokal Phase 2A–2M tetap utuh tanpa satu pun perintah mutatif Git (`add`, `commit`, `push`, `reset`, `stash`, `checkout`, `clean`, `revert`) maupun penulisan ke OPDB atau Staging.

| Parameter | Preflight Phase 2N | Post-Audit Phase 2N | Status |
| :--- | :--- | :--- | :--- |
| **Branch / HEAD** | `main` (`2e469d6f3c0df0cb62ae20eddd48b967367e2abf`) | `main` (`2e469d6f3c0df0cb62ae20eddd48b967367e2abf`) | IDENTIK |
| **Working Tree (`git status --porcelain`)** | `M=143`, `D=5`, `??=57` (`205` baris) | `M=146`, `D=5`, `??=58` (sebelum laporan ini) | TERKENDALI (`+3 M` backend auth/provisioning, `financeStore.ts` sudah `M`, `+1 ??` file uji Phase 2N, `+1 ??` dokumen ini) |
| **Staging DB (`server/data/staging_database.sqlite`)** | Tidak ada (`False`) | Tidak ada (`False`) | UNTOUCHED |
| **OPDB (`server/data/database.sqlite`) SHA-256** | `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` | `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` | **IDENTIK 100%** |
| **OPDB SHM (`server/data/database.sqlite-shm`) SHA-256** | `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1` | `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1` | **IDENTIK 100%** |
| **OPDB WAL (`server/data/database.sqlite-wal`) SHA-256** | `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3` | `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3` | **IDENTIK 100%** |

---

## 2. Proteksi Tujuh Area Inti (A–G) & Invarian Keuangan

Zero perubahan pada logika kalkulasi, nominal, koefisien, AST, snapshot historis, maupun struktur field pada tujuh area inti berikut:

- **A. Master Parameter** — utuh (terverifikasi lewat `tarif-standar-and-settings-integrity.test.ts` & `fase2k`).
- **B. Input Buat Order — 15/15 field** — utuh (`buat-order-ui-redirect-regression.test.ts`).
- **C. Detail Komponen Estimasi — 19 komponen** — utuh (`estimation-*.test.ts`, `formula-builder-and-calculation-integrity.test.ts`, `fase2c`).
- **D. Mutasi Masuk — 11 komponen** — utuh (`general-estimation-unified-r2-r4.test.ts`, `fase2k`).
- **E. Mutasi Keluar — 18 komponen bisnis kanonik** — utuh (`general-estimation-unified-r2-r4.test.ts`).
- **F. Tarif & Biaya Operasional** — utuh (`tarif-standar-and-settings-integrity.test.ts`).
- **G. Simulasi Real-Time** — utuh (`public-api.test.ts`, `fase2i`, `fase2k`).

---

## 3. Matriks Keputusan Residual Hardcode Phase 2N (10 Kolom Lengkap)

| Identifier | Lokasi Kode | Nilai / Aturan Saat Ini | Consumer | Kategori | Alasan Teknis / Bisnis | Target SSOT / Tujuan | Dependency / Consumer Impact | Status Implementasi Phase 2N | Risiko Perubahan |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `PRESET_DURATIONS` | `src/app/components/messenger/MessengerSamsatView.tsx` | Chip popup durasi proses kurir (`15` mnt s.d. `3` hari); berbeda dari `default_process_duration_minutes` (`30`) di tracker publik | Kurir Samsat Dialog 1 UX chip selector | **PENDING** | Fitur UX pemilihan cepat popup Dialog 1 (UI Req #4); tidak memengaruhi SLA/kalkulasi harga atau tracker publik | `system_settings` (opsional jika bisnis butuh custom chips) | Hanya UI Messenger Dialog 1; `default_process_duration_minutes` sudah SSOT di DB | Dipertahankan apa adanya sambil menunggu keputusan UX | Rendah |
| `finance_pending_bank_fallback` | `src/app/data/financeStore.ts:1480, 1511` | String `"BCA"` jika `!inv.bank` pada proyeksi UI `profit-terpending` & `cashback-terpending` | Drawer/tabel UI `DataPenjualan` pending | **PENDING** *(Safe Metadata Applied)* | Menjaga tampilan baris pending historis yang kolom `bank`-nya kosong sambil mencegah nilai fallback disangka data terverifikasi | `finance_invoices.bank` / `payment_method_snapshot` | Konsumen UI menerima flag `isSyntheticBankFallback: true` tanpa mengubah angka/saldo | **Implemented (`financeStore.ts:1481, 1512`)** — flag eksplisit ditambahkan | Rendah |
| `finance_pending_cashback_pct_fallback` | `src/app/data/financeStore.ts:1523` | String `"3.5%"` jika `!inv.cashbackPersen` pada `cashback-terpending` | Drawer/tabel UI `cashback-terpending` | **PENDING** *(Safe Metadata Applied)* | Nominal cashback persis dibekukan di `inv.cashback`; label persen fallback tidak memengaruhi nominal namun harus ditandai non-otoritatif | Kolom/atribut persentase cashback terverifikasi atau nullable (`-`) | Konsumen UI menerima `isSyntheticCashbackPercentFallback: true` | **Implemented (`financeStore.ts:1524`)** — flag eksplisit ditambahkan | Rendah |
| `addContractData_default_bill_1500000` | `src/app/data/financeStore.ts:3402, 4027` & `bankUangMasuk` (`:3427, :4088`) | Fallback nominal `1500000` & `"BCA"` saat import row tanpa biaya/tagihan/uang masuk | Import Excel / `addContractData` & `addContractDataAsync` | **PENDING** | Perubahan langsung ke `0` atau hard-reject dapat mematahkan workflow import sheet legacy yang mengandalkan default sementara sebelum edit manual | Kebijakan validasi import Excel Finance (reject vs `0` vs explicit draft flag) | Membutuhkan keputusan bisnis Finance sebelum mengubah angka import | **No code behavior change** — didokumentasikan untuk persetujuan Finance | Sedang |
| `userService.createUser` default password fallback | `server/src/services/userService.ts` | Sebelumnya menggunakan `<dev-default-password>` saat `payload.password` kosong di semua environment | Admin pembuatan user (`POST /api/users`) | **REMOVE** *(di Production)* / **KEEP** *(Dev/Test Guarded)* | Fallback password default di `production` melanggar baseline keamanan; test terisolasi non-prod masih mengandalkan provisioning fixture | Env `production` fail-closed (`PASSWORD_REQUIRED` / `DISALLOWED_DEFAULT_PASSWORD` / `>= 8` char, `DISALLOWED_WEAK_PASSWORDS`) | Breaking hanya jika `NODE_ENV=production` mengirim password kosong atau lemah | **Implemented (`userService.ts`)** | Rendah di dev/test; tinggi jika prod belum mengirim password eksplisit (sesuai desain keamanan) |
| `userService.resetPassword` fallback code | `server/src/services/userService.ts` | Sebelumnya jatuh ke `<fallback-dob-code>` bila `tgl_lahir` user null atau gagal parse | Admin reset password (`POST /api/users/:id/reset-password`) | **REMOVE** *(di Production)* / **KEEP** *(Dev/Test Guarded)* | Reset password ke nilai statis di `production` merupakan celah akun standar; validasi tanggal lahir dibagikan melalui `parseDobPasswordStrict` | Fail-closed di `production` (`DOB_REQUIRED_FOR_PASSWORD_RESET` status `400`) | Memerlukan `tgl_lahir` valid pada user saat reset di `production` | **Implemented (`userService.ts`)** & bug duplikat blok `formatDobToPassword` diperbaiki | Rendah |
| `employeeService.createEmployee` DOB derivation | `server/src/services/employeeService.ts` | Duplikasi regex parsing DOB lokal dengan fallback `<fallback-dob-code>` saat `createAccount: true` | Tambah karyawan + buat akun (`POST /api/employees`) | **MIGRATE + HARDEN** | Menghilangkan duplikasi parser DOB & mencegah akun karyawan di `production` tercipta dengan kode statis saat DOB kosong/tidak valid | Shared helper `parseDobPasswordStrict` (`userService.ts`) + fail-closed `DOB_REQUIRED_FOR_ACCOUNT_PROVISIONING` di `production` | NIK KTP & Nama Lengkap divalidasi lebih dulu; di `production`, `tgl_lahir` valid wajib bila `createAccount: true` | **Implemented (`employeeService.ts`)** | Rendah |
| `DISALLOWED_WEAK_PASSWORDS` & admin guard | `server/src/services/adminProvisioningService.ts:39` | Daftar nilai lemah terlarang & batas panjang minimal saat provisioning first admin | `provisionFirstAdmin` & kini `userService.createUser` | **KEEP** *(Shared Policy Exported)* | Konstanta keamanan terpusat; ekspor mencegah duplikasi daftar password terlarang antar service | SSOT Security Policy modul backend | Dipakai bersama `adminProvisioningService` dan `userService` | **Implemented (`adminProvisioningService.ts:39` exported)** | Sangat Rendah |
| `seedDemoData` prod/staging fatal guard | `server/src/database/seed.ts:456-462` | Menolak seeding akun demo ketika `NODE_ENV === "production"` atau `isStagingMode()` aktif; menerima env override di dev | CLI / bootstrap seed | **KEEP** | Proteksi keras agar kredensial dev tidak pernah masuk ke OPDB maupun Staging | `process.env` & `server/src/config/env.ts` | Zero impact ke OPDB/Staging | Sudah terimplementasi & dipertahankan | Sangat Rendah |
| `LEGACY_PENDING_BILLING_PROFILE` | `src/app/data/systemSettingsStore.ts` | Profil perusahaan & rekening placeholder ter-flag `isPendingApproval: true` | 6 dialog cetak PDF/Invoice/Tanda Terima & `documentSvgGenerator.ts` | **PENDING** | Seluruh konsumen sudah mengecek `isPendingApproval` dan menolak menganggap profil fallback sebagai `APPROVED` | `system_settings` (`company_profile`, `primary_invoice_payment_method_id`) status `APPROVED` | Tetap menampilkan peringatan `PENDING APPROVAL SSOT` sampai SPV approve | **No code change needed** — invariant teruji di Phase 2N Suite #4 | Rendah |
| Quarantine guard (`INV-1026-080`, `ORD-1026-080`, `is_quarantined`, `is_legacy_exempt`) | `server/src/repositories/dbFinanceRepository.ts`, `src/domain/finance/labaRugiCanonical.ts`, `server/src/services/financeService.ts` | DB flag `is_quarantined` / `is_legacy_exempt` diprioritaskan pertama; konstanta nomor invoice/order dipertahankan untuk snapshot/test historis yang belum termigrasi | Laba Rugi kanonik, Cash Flow Reconciliation, Payment Audit | **KEEP** *(Historical Safety Guard)* | Menjaga integritas laporan keuangan historis & kompatibilitas fixture uji meskipun OPDB copy saat ini memiliki `0` row `INV-1026-080` & `0` `invoice_payments.id <= 7` | Kolom SQLite `finance_invoices.is_quarantined` & `orders.is_quarantined` | Tanpa risiko regresi kalkulasi historis | Pertahankan; terverifikasi Phase 2N Suite #4 | Rendah |
| 3 item uji `mutasi-tes*` (`samsat_pricing`) | OPDB `samsat_pricing` + `samsat_operational_tariffs` | 3 baris layanan dummy (`mutasi-tes*`), `0` order terkait, namun memiliki `1.028` baris anak FK (`ON DELETE RESTRICT`) di `samsat_operational_tariffs` | Katalog layanan & matriks tarif operasional per-Samsat | **PENDING -> DELETE CANDIDATE** *(Prasyarat Cleanup Child FK)* | Penghapusan langsung `samsat_pricing` akan ditolak `SQLITE_CONSTRAINT_FOREIGNKEY` karena `1.028` baris anak di `samsat_operational_tariffs` | Backup -> Nonaktifkan `mutasi-tes*` -> Hapus `1.028` child rows `%tes%` -> Hapus 3 parent rows | OPDB saat ini tidak disentuh | Audit FK read-only selesai; siap eksekusi setelah SPV approve | Rendah bila lewat migrasi terurut; Gagal bila langsung `DELETE` |
| Tabel legacy (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`) | OPDB SQLite schema & `server/src/database/schema.ts` | Tabel berstatus read/seed historis dengan `0` inbound Foreign Key di seluruh skema SQLite (`7`, `12`, `7` rows) | Guard schema & test kompatibilitas lama (`fase2k` subtest #4 masih memeriksa keberadaan) | **PENDING -> ARCHIVE -> DROP CANDIDATE** | Aman secara relasional karena `0` inbound FK, namun test & migrator kompatibilitas masih merujuk tabel ini hingga fase retirement formal disetujui | Snapshot arsip CSV/JSON -> Update test guard -> `DROP TABLE` terkontrol di fase pasca-approval | Dilarang drop pada Phase 2N demi menjaga parity test Phase 2K | Audit `PRAGMA foreign_key_list` read-only selesai & teruji di Phase 2N Suite #4 | Menengah jika didrop sebelum penyesuaian test/schema |
| Fixture QA scripts (`scripts/smoke-test.ts`, `scripts/post-reset-operational-verification.ts`) | `scripts/smoke-test.ts:77`, `scripts/post-reset-operational-verification.ts:83,99` | Literal nopol/nama/token uji di script CLI manual | Skrip QA / verifikasi operasional manual | **KEEP** *(QA Script Fixture)* | Tidak pernah masuk bundle runtime aplikasi/backend utama | CLI QA only | Zero runtime impact | Dipertahankan | Sangat Rendah |

---

## 4. Ringkasan Detail Per Audit (4A – 4F)

### 4A. Preset Durasi Kurir (`MessengerSamsatView.tsx`)
- `PRESET_DURATIONS` hanya bertindak sebagai chip pilihan cepat interaktif di Dialog 1 input estimasi selesai di aplikasi kurir.
- Durasi default timeline tracker publik sudah sepenuhnya ditarik dari database SSOT (`default_process_duration_minutes` = `30` menit di `system_settings`). Keputusan: **`PENDING`** sampai tim produk/operasional memutuskan apakah chip preset juga perlu dikelola di Settings.

### 4B. Finance Pending & Import Fallbacks (`financeStore.ts`)
- Pada proyeksi UI `profit-terpending` (`financeStore.ts:1480-1481`) dan `cashback-terpending` (`financeStore.ts:1511-1512, 1523-1524`), fallback display string `"BCA"` dan `"3.5%"` kini selalu memancarkan metadata eksplisit `isSyntheticBankFallback: true` dan `isSyntheticCashbackPercentFallback: true` agar konsisten dengan `isSyntheticBiayaSamsatFallback: true`.
- Nominal fallback import `1500000` (`financeStore.ts:3402, 4027`) dan `"BCA"` (`:3427, :4088`) pada `addContractData` / `addContractDataAsync` tetap dipertahankan (**`PENDING`**) tanpa mengubah angka historis atau alur import Excel sampai keputusan bisnis Finance ditetapkan.

### 4C. Credential, Account Provisioning & Seed Guards *(Tanpa Literal Password)*
- **Gap Keamanan Ditutup di Phase 2N:**
  - Sebelumnya, `userService.createUser`, `userService.resetPassword`, dan `employeeService.createEmployee` tetap jatuh ke kredensial default/fallback dev meskipun `NODE_ENV === "production"`, serta terdapat duplikasi logika parsing tanggal lahir dengan sisa tail blok rusak pada `formatDobToPassword` di `userService.ts`.
  - **Perbaikan:**
    1. Mengekspor `DISALLOWED_WEAK_PASSWORDS` dari `adminProvisioningService.ts:39`.
    2. Menambahkan `isProductionEnv()`, validasi fail-closed `PASSWORD_REQUIRED` / `DISALLOWED_DEFAULT_PASSWORD` (minimal 8 karakter dan tidak masuk `DISALLOWED_WEAK_PASSWORDS`) pada `userService.createUser`, serta `DOB_REQUIRED_FOR_PASSWORD_RESET` pada `userService.resetPassword` khusus di environment `production`.
    3. Mengekspor `parseDobPasswordStrict` dari `userService.ts` untuk dipakai bersama oleh `employeeService.createEmployee` (menghapus duplikasi regex parser) dan menegakkan `DOB_REQUIRED_FOR_ACCOUNT_PROVISIONING` (`400`) di `production` jika akun diminta dibuat tanpa `tgl_lahir` valid.
    4. Tetap mempertahankan kompatibilitas penuh environment `development` / `test` terisolasi serta menjaga proteksi fatal `seedDemoData` terhadap `production` dan `SUN89_STAGING_MODE === "1"`.

### 4D & 4E. Legacy Billing Profile & Quarantine Finance Guards
- `systemSettingsStore.resolveInvoiceBillingProfile()` menegakkan gate ketat `isPendingApproval = !companyApproved || !bankApproved`, memastikan profil perusahaan dan rekening fallback `LEGACY_PENDING_BILLING_PROFILE` tidak pernah dianggap `APPROVED` oleh 6 dialog cetak PDF maupun generator SVG invoice.
- Logika karantina (`isQuarantinedInvoice`, `dbFinanceRepository.ts`, `financeService.ts`) sudah memprioritaskan kolom database `is_quarantined` dan `is_legacy_exempt`, sementara guard string nomor faktur/order historis tetap **`KEEP`** untuk proteksi snapshot unmigrated dan kompatibilitas skrip rekonsiliasi.

### 4F. Audit Read-Only Dummy Data & Tabel Legacy SQLite
- Hasil inspeksi skema SQLite (melalui salinan temp terisolasi tanpa menyentuh OPDB):
  - **Tabel legacy (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`):** **0 inbound foreign key** dari tabel mana pun di skema SQLite (terverifikasi juga secara otomatis lewat `PRAGMA foreign_key_list` pada `fase2n-residual-hardcode-security-and-retirement.test.ts`). Status: **ARCHIVE -> DROP CANDIDATE** pasca-approval bisnis & penyesuaian test `fase2k` subtest #4.
  - **Item dummy `mutasi-tes*` (`samsat_pricing`):** Terdapat **3 baris** pada `samsat_pricing` dengan **0 referensi pada `orders`**, tetapi berelasi **`ON DELETE RESTRICT`** dari tabel anak `samsat_operational_tariffs` (`pricing_item_id`) sebanyak **1.028 baris** (`%tes%`). Penghapusan tidak boleh dilakukan langsung; wajib melalui urutan migrasi: arsipkan -> nonaktifkan layanan -> hapus 1.028 child rows -> hapus 3 parent rows `mutasi-tes*`.

---

## 5. Daftar File yang Diubah / Ditambahkan pada Phase 2N

1. `server/src/services/adminProvisioningService.ts` — Ekspor `DISALLOWED_WEAK_PASSWORDS` (`L39`) untuk Single Policy Reuse.
2. `server/src/services/userService.ts` — Penegakan fail-closed `production` pada `createUser` dan `resetPassword`, ekspor `parseDobPasswordStrict`, serta pembersihan sisa blok duplikat `formatDobToPassword`.
3. `server/src/services/employeeService.ts` — Konsolidasi `parseDobPasswordStrict` bersama `userService` dan penegakan `DOB_REQUIRED_FOR_ACCOUNT_PROVISIONING` pada `production`.
4. `src/app/data/financeStore.ts` — Penambahan flag eksplisit `isSyntheticBankFallback` dan `isSyntheticCashbackPercentFallback` pada proyeksi drawer `profit-terpending` (`L1481`) & `cashback-terpending` (`L1512`, `L1524`).
5. `tests/fase2n-residual-hardcode-security-and-retirement.test.ts` — Suite verifikasi terisolasi baru (4 subtest, 5 assertions PASS) untuk Phase 2N.
6. `docs/architecture/SUN89_PHASE_2N_RESIDUAL_HARDCODE_DECISION_AND_RETIREMENT.md` — Laporan resmi Phase 2N (dokumen ini).

---

## 6. Hasil Verifikasi Teknis (Exact Execution Record)

Seluruh pemeriksaan di bawah ini dieksekusi setelah perubahan kode final Phase 2N selesai dan menggunakan sandbox database terisolasi (`node scripts/run-test-isolated.cjs`), dengan OPDB tetap **100% read-only / tidak tersentuh**:

| Pemeriksaan | Hasil | Detail Hasil |
| :--- | :--- | :--- |
| **`npm run typecheck`** | **PASS (`exit 0`)** | `tsc --noEmit` & `tsc -p server/tsconfig.json --noEmit` bersih tanpa error pasca edit terakhir (`task-38932`). |
| **`npm run build`** | **PASS (`exit 0`)** | Vite frontend (`4175 modules transformed`) + esbuild backend bundle (`dist-server/server.mjs 2.0mb`) bersih tanpa error pasca seluruh edit produksi Phase 2N (`task-38871`). |
| **Total File Uji di `tests/*.test.ts`** | `241` file | **28 suite unik dieksekusi**, **27 PASS**, **1 PRE-EXISTING FAIL**, **213 NOT EXECUTED** *(batch audit terarah Phase 2N + Security/Finance + Core Areas A–G)*. |

### Rincian 28 Suite Unik Terisolasi yang Dieksekusi

- **PASS (`27` suite):**
  1. `tests/fase2n-residual-hardcode-security-and-retirement.test.ts` *(PASS — 5/5 assertions setelah perbaikan fixture uji)*
  2. `tests/fase2m-unrelated-hardcode-removal.test.ts`
  3. `tests/auth.test.ts`
  4. `tests/karyawan-pengguna-account-sync.test.ts`
  5. `tests/startup-and-admin-provisioning-hardening.test.ts`
  6. `tests/phase1-rbac-security-hardening.test.ts`
  7. `tests/canonical-pnl-reconciliation.test.ts`
  8. `tests/batch2-bug09-bug14-sync.test.ts`
  9. `tests/data-penjualan-feedback.test.ts`
  10. `tests/e2e-order-finance-audit.test.ts`
  11. `tests/phase4b-a-payment-profit-integrity.test.ts`
  12. `tests/phase4b-batch2b-stepC-payment-lifecycle.test.ts`
  13. `tests/phase4b-b-biaya-lainnya-integrity.test.ts`
  14. `tests/fase2k-ssot-gap-closure-and-profit-consolidation.test.ts`
  15. `tests/fase2i-ssot-consumer-migration.test.ts`
  16. `tests/fase2h-pending-review-and-ssot-completion.test.ts`
  17. `tests/fase2g-ssot-implementation-and-parity.test.ts`
  18. `tests/fase2c-estimation-consolidation-parity.test.ts`
  19. `tests/buat-order-ui-redirect-regression.test.ts`
  20. `tests/estimation-extended.test.ts`
  21. `tests/estimation-r2-annual.test.ts`
  22. `tests/estimation-r4-annual.test.ts`
  23. `tests/general-estimation-unified-r2-r4.test.ts`
  24. `tests/formula-builder-and-calculation-integrity.test.ts`
  25. `tests/public-api.test.ts` *(31/31 subtest PASS)*
  26. `tests/tarif-standar-and-settings-integrity.test.ts` *(11/11 subtest PASS)*
  27. `tests/order-sales-projection.test.ts` *(30/30 subtest PASS)*
- **PRE-EXISTING FAIL (`1` suite):**
  1. `tests/phase-c-financial-reconciliation.test.ts` — Subtest `Workstream 1` (`L98`) mengharapkan `status_verifikasi === "MENUNGGU_BUKTI"`, sedangkan implementasi lifecycle pembayaran terbaru mengembalikan `"MENUNGGU_VERIFIKASI"` (terverifikasi konsisten lulus di `batch2-bug09-bug14-sync.test.ts` dan `phase4b-batch2b-stepC-payment-lifecycle.test.ts`). Tidak terkait perubahan Phase 2N.
- **NOT EXECUTED (`213` suite):** Termasuk suite operasional `OPERATIONAL_SUITES` (`tests/post-phase-c-financial-reconciliation.test.ts`, `tests/dev-orchestration.test.ts`, `tests/phase8-1-blocker-resolution.test.ts`) yang sengaja dikecualikan agar OPDB tetap zero-mutation, serta suite fitur lain di luar cakupan regresi Phase 2N & Core A–G.

---

## 7. Rekomendasi Phase Berikutnya (Controlled Retirement & Governance Sign-Off)

1. **Approval Bisnis pada UI Konfigurasi SSOT (`Settings → Konfigurasi SSOT`):**
   - Putuskan dan `APPROVE` `company_profile` + `primary_invoice_payment_method_id` untuk memensiunkan `LEGACY_PENDING_BILLING_PROFILE`.
   - Putuskan perlakuan import fallback Excel (`1500000` / `"BCA"` pada `addContractData`), chip durasi kurir `PRESET_DURATIONS`, serta tujuh kelompok `PENDING_APPROVAL` yang tersisa.
2. **Eksekusi Retirement Terkendali OPDB/Staging (Pasca Sign-Off SPV):**
   - Backup penuh OPDB -> bersihkan 1.028 child rows `%tes%` di `samsat_operational_tariffs` -> hapus 3 parent rows `mutasi-tes*` di `samsat_pricing`.
   - Arsipkan & drop tabel SQL legacy (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`) bersamaan dengan pembaruan test guard terkait.
3. **Pembaruan Ekspektasi Uji Pre-Existing:**
   - Perbarui assertion lama `"MENUNGGU_BUKTI"` di `tests/phase-c-financial-reconciliation.test.ts:98` jika masih dipelihara sebagai suite aktif.
