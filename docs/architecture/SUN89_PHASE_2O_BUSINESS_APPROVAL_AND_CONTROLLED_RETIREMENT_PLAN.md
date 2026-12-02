# SUN89 PHASE 2O — BUSINESS CONFIGURATION APPROVAL & CONTROLLED RETIREMENT PLAN

**Tanggal:** 2026-12-01  
**Branch:** `main` (`2e469d6f3c0df0cb62ae20eddd48b967367e2abf`)  
**Sifat Phase:** Audit menyeluruh, resolusi kontrak lifecycle, perencanaan migrasi & rollback, serta validasi dry-run/up/down pada disposable database (`os.tmpdir()`). **Nol penghapusan, nol perubahan schema, dan nol penulisan pada OPDB maupun Staging.**

---

## 1. Fresh Preflight & Keutuhan Baseline

Seluruh perubahan lokal Phase 2A–2N dipertahankan utuh. Tidak ada perintah mutatif Git (`add`, `commit`, `push`, `reset`, `stash`, `checkout`, `clean`, `revert`).

| Parameter | Preflight Phase 2O | Post-Audit Phase 2O | Status |
| :--- | :--- | :--- | :--- |
| **Branch / HEAD** | `main` (`2e469d6f3c0df0cb62ae20eddd48b967367e2abf`) | `main` (`2e469d6f3c0df0cb62ae20eddd48b967367e2abf`) | IDENTIK |
| **Working Tree (`git status --porcelain`)** | `M=146`, `D=5`, `??=58` | `M=146`, `D=5`, `??=61` *(+laporan ini menjadi `??=62`)* | TERKENDALI (`0` file existing dimutasi; hanya `+2` migrasi siap-eksekusi, `+1` test, `+1` laporan) |
| **Staging DB (`server/data/staging_database.sqlite`)** | `False` (tidak ada) | `False` (tidak dibuat, tetap tidak ada) | UNTOUCHED |
| **OPDB `database.sqlite` SHA-256** | `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` | `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` | **IDENTIK 100%** |
| **OPDB `database.sqlite-shm` SHA-256** | `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1` | `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1` | **IDENTIK 100%** |
| **OPDB `database.sqlite-wal` SHA-256** | `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3` | `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3` | **IDENTIK 100%** |
| **Baseline Laporan Phase 2G–2N** | Tersedia (`9` file `docs/architecture/SUN89_PHASE_2F..2N*.md`) | Terbaca & dipatuhi penuh | VERIFIED |

---

## 2. Matriks Keputusan Bisnis `PENDING`

| Kelompok / Identifier | Sumber & Lokasi | Status Saat Ini | Dampak Saat Ini | Keputusan Teknis Phase 2O | Kebutuhan Keputusan Pemilik Sistem |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`company_profile`** | `dbSystemSettingsRepository.ts:190-208`, `SystemSsotSettingsPanel.tsx:276-290` | `PENDING_APPROVAL` (`configured: false`, seluruh field `null` di seed) | Seluruh dialog cetak & SVG jatuh ke `LEGACY_PENDING_BILLING_PROFILE` dengan label `PENDING APPROVAL SSOT` | **PERTAHANKAN `PENDING_APPROVAL`**; dilarang mengarang identitas perusahaan | Isi & approve data resmi: `namaBiro`, `tagline`, `alamat`, `telepon`, `kotaCetak`, `penandatangan` |
| **`primary_invoice_payment_method_id`** | `dbSystemSettingsRepository.ts:210-223`, OPDB `payment_methods` | `PENDING_APPROVAL`; OPDB on-disk hanya memiliki 1 metode aktif: `pm-cash` (`Cash` / `Tunai`, tanpa no rekening) | Invoice & WA penagihan menampilkan bank fallback `LEGACY_PENDING_BILLING_PROFILE` | **PERTAHANKAN `PENDING_APPROVAL`** | Daftarkan rekening bank resmi di Master Metode Pembayaran & pilih sebagai `primary_invoice_payment_method_id` |
| **Finance Import Fallback (`1500000`, `"BCA"`)** | `financeStore.ts:3402, 3427, 4027, 4088`, `financeStore.ts:1480-1524` | Runtime `||` fallback pada `addContractData` / `addContractDataAsync` & UI pending drawers (`isSyntheticBankFallback: true`) | Belum ada UI upload Excel di codebase; tetapi jika `addContractDataAsync` dipanggil tanpa total biaya, Rp `1.500.000` lolos ke SQLite sebagai piutang `UNPAID` | Dokumentasikan bahaya AR/piutang & susun skema validasi tolak-baris | Tentukan kebijakan import batch: tolak baris incomplete (**direkomendasikan**) vs quarantine draft |
| **Courier Preset `PRESET_DURATIONS` (`15` mnt .. `3` hari)** | `MessengerSamsatView.tsx:88-98` vs `default_process_duration_minutes` (`30`) | `PRESET_DURATIONS` UI shortcut + default `15` mnt per komponen; `30` mnt fallback tracker publik | `15` mnt saat diklik "Mulai Proses" disimpan ke komponen order; BUKAN angka SLA | Bedakan jelas UX preset vs fallback proses vs SLA | Putuskan tetap UX shortcut (disarankan) atau dipindah ke DB SSOT |
| **Lifecycle Test (`phase-c-financial-reconciliation.test.ts:98`)** | `tests/phase-c-financial-reconciliation.test.ts:98` | Stale test (`"MENUNGGU_BUKTI"` vs `"MENUNGGU_VERIFIKASI"`) + 3 subtest Phase C lain usang | Tidak memengaruhi transaksi produksi; lifecycle pembayaran aktif konsisten lulus | Siapkan patch koreksi assertion berbasis bukti tanpa ubah perilaku transaksi | Setujui pembaruan/retirement suite `phase-c` lama |
| **Legacy Tables (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`)** | OPDB SQLite & `schema.ts:499-556` | `7`, `12`, `7` rows; `0` inbound FK; `0` views/triggers; `0` runtime pricing consumers; dirujuk oleh 5 file test & seed | Aman secara relasional, namun drop langsung tanpa penyesuaian mematahkan 5 file test kompatibilitas | Siapkan migrasi `2026-12-02-001-legacy-tables-retirement.ts` (archive -> drop -> rollback); **belum dieksekusi ke OPDB** | Sign-off eksekusi migrasi + izin update `seed.ts`, `schema.ts`, & 5 file test |
| **Dummy Mutasi (`mutasi-tes`, `mutasi-tes2`, `mutasi-tes-2`)** | `samsat_pricing` (3 rows), `samsat_operational_tariffs` (1.028 rows), `service_pricing_configs` (515 rows) | `0` order, `0` invoice, `0` template; 1.028 child rows milik `mutasi-tes-2` (514 Mobil `@15000` + 514 Motor `@1200`) dengan FK `ON DELETE RESTRICT`; `mutasi-tes` tertanam di 515 JSON `components` | Bukan data operasional (artefak test Nov 26-27); hapus langsung parent gagal FK constraint | Siapkan migrasi `2026-12-02-002-dummy-mutasi-retirement.ts` (archive -> strip 515 JSON -> delete 1.028 children -> delete 3 parents -> rollback); **belum dieksekusi ke OPDB** | Sign-off eksekusi migrasi penghapusan data uji di OPDB pasca-backup |

---

## 3. Audit Company Profile & Payment Configuration (Section 3A)

### A. Keadaan Aktual di OPDB & Schema
- Saat OPDB salinan sementara diperiksa:
  - Tabel `system_settings` belum terbentuk pada snapshot disk lama OPDB (`schema_migrations` baru mencatat `2026-11-19-001-order-cost-revisions` dan `2026-11-14-001-admin-stage4-parity-rbac`); tabel ini dibuat saat `initializeSchema` + `dbSystemSettingsRepository` melakukan seed SSOT dengan `company_profile` (`approval_status = 'PENDING_APPROVAL'`) dan `primary_invoice_payment_method_id` (`approval_status = 'PENDING_APPROVAL'`).
  - Tabel `payment_methods` di OPDB saat ini **hanya berisi 1 baris**: `id = "pm-cash"`, `nama_metode = "Cash"`, `bank = "Tunai"`, `nama_rekening = ""`, `nomor_rekening = ""`, `status = "Aktif"`. Belum ada satupun rekening bank transfer terdaftar di OPDB on-disk!

### B. Field Wajib `company_profile` & Relasi Rekening Utama
- **Field JSON (`company_profile`)** (`dbSystemSettingsRepository.ts:190-208`, `SystemSsotSettingsPanel.tsx:79-87, 278-281`):
  - `configured`: boolean (harus `true` saat approved).
  - Wajib non-kosong di validasi UI (`SystemSsotSettingsPanel.tsx:278-281`): `alamat`, `telepon`, `kotaCetak`.
  - Memiliki nilai awal state UI: `namaBiro`, `penandatangan`, dan `tagline` (catatan: `tagline` belum memiliki input field terpisah di form `SystemSsotSettingsPanel.tsx:712-761`; backend `systemSettingsController.ts:65-121` belum memvalidasi sub-field wajib JSON).
- **Relasi `primary_invoice_payment_method_id` → `payment_methods`** (`systemSettingsStore.ts:455-528`):
  - Menyimpan `{ configured: true, paymentMethodId }`.
  - Gating persetujuan: `bankApproved = Boolean(selectedPmId && matchedPm)` dengan syarat `bankSetting.approvalStatus === "APPROVED"`, `isConfigured`, `value.configured === true`, **dan** `paymentMethodId` ditemukan pada `paymentMethods` / `activePaymentMethods`.
  - **Celah Edge Case Ditemukan:** Jika `primary_invoice_payment_method_id` sudah `APPROVED`, lalu baris `payment_methods` terkait dinonaktifkan/tidak dimuat di `activePaymentMethods`, `!matchedPm` memicu fallback diam-diam ke `LEGACY_PENDING_BILLING_PROFILE`. Diperlukan validasi/blokir penonaktifan metode pembayaran yang sedang tertaut sebagai rekening invoice utama (atau fallback alert eksplisit).

### C. Seluruh Consumer Cetak, SVG, WA & Kompatibilitas Historis
- Semua consumer aktif membaca `resolveInvoiceBillingProfile(...)` secara dinamis saat render/cetak:
  1. `InvoiceA5Dialog.tsx:380-799` (menampilkan `" (PENDING APPROVAL SSOT)"` bila unapproved; catatan: baris `566, 640, 806` masih memuat teks statis nama biro pada alt logo / keterangan jasa).
  2. `InvoiceDialog.tsx:18-178` (notice `print:hidden` saat `isPendingApproval`).
  3. `KwitansiA5Dialog.tsx:47-326` (badge `"Profil Bisnis: PENDING APPROVAL SSOT"`).
  4. `VoucherRefundDialog.tsx:51-216` (badge `"Profil Bisnis: PENDING APPROVAL SSOT"`).
  5. `DetailOrderPrintDialog.tsx:37-694` (badge `print:hidden` pending; juga merender nomor `Tanda Terima` di `:191-194, 444-448` — tidak ada dialog terpisah bernama Tanda Terima).
  6. `OrderHistoryDocumentDialog.tsx:41-495` (badge `print:hidden` pending).
  7. `documentSvgGenerator.ts:24-110` (mencetak catatan `[Profil perusahaan berstatus PENDING APPROVAL di Settings SSOT]`).
  8. `FinanceContent.tsx:278-4310` (template WhatsApp penagihan memakai `billingProfile.companyName` & rekening utama).
- **Kompatibilitas Historis:**
  - `orders`, `finance_invoices`, `invoice_payments`, dan `kas_kantor` **tidak menyimpan snapshot `company_profile`** (dinamis mengikuti profil aktif saat cetak ulang).
  - Sebaliknya, setiap transaksi pembayaran membekukan `payment_method_snapshot` JSON pada `orders.data_json`, `kas_kantor.payment_method_snapshot`, dan `invoice_payments.payment_method_snapshot` (`orderService.ts:1441-1450, 1719, 1743`; `financeService.ts:490, 513`), serta `dbPaymentMethodRepository.delete` (`:147-167`) memblokir penghapusan metode yang masih direferensikan.

---

## 4. Audit Finance Import Fallback (`"BCA"` & `1500000` — Section 3B)

### A. Penelusuran Alur End-to-End
1. **Tidak Ada Upload Excel/CSV:** `package.json` tidak memiliki library spreadsheet (`xlsx`/`exceljs`/`papaparse`), `EnhancedTableWithDialogs.tsx` hanya mendukung ekspor CSV/PDF, dan `DataPenjualan.tsx` memakai formulir manual multi-draft `FinanceAddPage.tsx` -> `addContractDataAsync` -> `POST /api/finance/penjualan`.
2. **Validasi Layer UI vs Layer Store:**
   - UI `FinanceAddPage.tsx:1047-1136` (`validateSingleDraft`) **sudah memblokir** submit jika `totalKomponenBiaya <= 0`, atau jika `uangMasuk > 0` namun metode/bank masuk kosong.
   - Sebaliknya, `financeStore.ts:3311, 3852` (`addContractData` & `addContractDataAsync`) **hanya memvalidasi `customer`, `nopol`, `layanan`, `phone`** (`:3354-3363, 3928-3979`).
3. **Sifat Nilai Fallback `"BCA"` dan `1500000`:**
   - Kedua nilai **bukan sekadar contoh/template UI**, melainkan **runtime fallback default** pada kode:
     - `financeStore.ts:3402` & `:4027`:
       `const totalTagihan = Number(row["Total Tagihan Konsumen"] ?? row.totalTagihan) || (biaya* > 0 ? sum : (uangMasuk > 0 ? uangMasuk : 1500000))`
     - `financeStore.ts:3427` & `:4088`: `const bankUangMasuk = row["Bank Uang Masuk"] || "BCA"` (diteruskan ke `orderStore.ts:254, 293`).
     - `financeStore.ts:1480, 1511`: proyeksi display `"BCA"` saat `!inv.bank` (sudah ditandai eksplisit di Phase 2N dengan `isSyntheticBankFallback: true`).

### B. Dampak Transaksi, Rekonsiliasi & Koreksi
- **Apakah baris tidak lengkap ditandai saat write?** Tidak pada `addContractData` / `addContractDataAsync` — baris tidak mendapat flag peringatan/karantina.
- **Dampak Finansial jika terpicu (mis. panggilan batch/programatik tanpa nominal):**
  - `pricingSanityCheck.ts:121-150` di backend sebenarnya menolak `totalBiaya <= 0` (`INVALID_PRICING`), **tetapi substitusi `1500000` di client (`financeStore.ts:4027`) menembus proteksi tersebut**, menciptakan order & `finance_invoices` nyata senilai Rp `1.500.000` (`UNPAID`), sehingga **menggelembungkan piutang (`pendingUnpaidBalance` / `Belum Bayar`)**! (Tidak memengaruhi kas masuk/`CashFlowReconciliation` atau omzet terealisasi di `LabaRugi` sepanjang `uangMasuk === 0`, kecuali jika terjadi pembayaran terverifikasi menggunakan tagihan palsu tersebut sebagai basis proporsi COGS).
  - Substitusi `"BCA"` mengisi `bankUangMasuk: "BCA"` di `orders.data_json`; jika `uangMasuk > 0` tanpa `paymentMethodId`, backend menolaknya (`PAYMENT_METHOD_INACTIVE`) jika tidak ada metode BCA aktif (seperti di OPDB saat ini yang hanya punya `pm-cash`).
- **Rekomendasi Arsitektur Import Finance:**
  1. **Reject/Error untuk data tidak lengkap:** Jadikan `addContractData` / `addContractDataAsync` fail-closed jika seluruh komponen biaya dan `totalTagihan` bernilai `<= 0` (selaraskan dengan backend `pricingSanityCheck`).
  2. **Explicit import mapping & required input:** Wajibkan `paymentMethodId` / pilihan bank eksplisit saat `uangMasuk > 0`, dan biarkan `bankUangMasuk = ""` saat `Bayar di Akhir` (`uangMasuk === 0`) — jangan paksa `"BCA"`.
  3. **DB configuration:** Hanya jika bisnis kelak membuat fitur Upload Excel batch dan memang menginginkan nominal fallback/rekening default sementara, baru buat setting eksplisit di `system_settings` berstatus `PENDING_APPROVAL` + wajib tandai baris sebagai draft karantina sebelum diakui ke AR/invoice.

---

## 5. Audit Courier Duration Preset (`PRESET_DURATIONS` — Section 3C)

| Dimensi | `PRESET_DURATIONS` (`MessengerSamsatView.tsx:88-98`) | `default_process_duration_minutes` (`system_settings`) | SLA Operasional / Pelanggan |
| :--- | :--- | :--- | :--- |
| **Nilai** | `15` mnt (`"⚡ Segera (< 30 Menit)"`), `60`, `120`, `240`, `480`, `720`, `1440`, `2880`, `4320` mnt (state awal: `15`) | `30` mnt (`APPROVED` di `system_settings`) | `services.estimasi_hari_min/max` (hari layanan); `task_sla_warning_hours` (default `6` jam di `system_settings`) |
| **Fungsi Sebenarnya** | **UX shortcut/picker per-komponen** di Dialog 1 kurir; begitu kurir klik *Mulai Proses*, angka (termasuk `15` bila tidak diubah) **disimpan per-komponen** pada `orders.data_json.messengerComponentProgress[id]` (`estimatedDurationMinutes`, `estimatedCompletedAt`) -> `OrderTracking.tsx:3604` | **Fallback tampilan saat read** pada `publicController.ts:1800-1924` bila komponen tidak punya durasi dari `order_timeline_processes` maupun kurir | **SLA deadline & alert keterlambatan** (`calculateDeadlineStatus` di `messengerTaskAdapter.ts:97-108` & `resolvePublicSamsatDurationInfo` di `publicController.ts:1163-1248`) |
| **Keterlibatan Lintas** | Tidak membaca `system_settings` (`30` mnt) & tidak dipakai rumus SLA | Tidak dipakai kurir maupun formula deadline SLA | Sub-day minutes (`< 1440`) hanya menyetel flag `hasSubDayMinutes` -> dibulatkan jadi `"Estimasi pengerjaan: 1 Hari"` pada SLA pelanggan |

- **Kesimpulan & Rekomendasi:** Ketiganya memiliki makna operasional yang berbeda. **`PRESET_DURATIONS` direkomendasikan tetap sebagai UX shortcut/chip pilihan cepat** (opsional menaikkan/menyelaraskan nilai inisial input dengan `default_process_duration_minutes` atau menjadikannya config DB hanya bila tim operasional kurir menyetujui — tidak ada perubahan kebijakan sepihak pada Phase 2O).

---

## 6. Analisis Lifecycle Test Contract (`phase-c-financial-reconciliation.test.ts` — Section 4)

### A. Kesimpulan Forensik Berbasis Bukti: **Test Contract Stale (Bukan Bug Implementasi, Juga Bukan Satu Status yang Sama)**
1. **Perbandingan Implementasi vs Test:**
   - `tests/phase-c-financial-reconciliation.test.ts:98` (ditulis pada commit awal `442e41f`) memanggil `orderService.createOrder(...)` dengan `payment.dibayar = 300000` **tanpa** `paymentRecords`, lalu meng-assert `paymentsDPPending[0].status_verifikasi === "MENUNGGU_BUKTI"`.
   - Implementasi aktif `server/src/services/orderService.ts:1464-1466` menyusun `consolidatedRecord` dengan aturan:
     `statusVerifikasi: newOrder.payment?.isPaymentVerified ? "TERVERIFIKASI" : (existingRecord0.statusVerifikasi || "MENUNGGU_VERIFIKASI")`.
   - Baris `orderService.ts:1780` memang menulis `initialPendingRecord.statusVerifikasi || "MENUNGGU_BUKTI"`, tetapi karena `consolidatedRecord` selalu mengisi `statusVerifikasi = "MENUNGGU_VERIFIKASI"`, fallback kanan di baris `1780` tidak pernah terpakai kecuali caller menyuplai `paymentRecords[0].statusVerifikasi = "MENUNGGU_BUKTI"`.
   - Suite lebih baru yang lulus penuh (**PASS**) sudah mengonfirmasi kontrak `"MENUNGGU_VERIFIKASI"` pada jalur yang sama:
     - `tests/batch2-bug09-bug14-sync.test.ts:215-256` (`BUG-09B`): assert `pays[0].status_verifikasi === "MENUNGGU_VERIFIKASI"`.
     - `tests/e2e-business-financial-reconciliation.test.ts:406-410`: assert `pendingRecordsC[0].statusVerifikasi === "MENUNGGU_VERIFIKASI"`.
2. **Makna Dua Status yang Memang Berbeda di Sistem:**
   - `"MENUNGGU_VERIFIKASI"` dan `"MENUNGGU_BUKTI"` adalah dua nilai enum valid (`src/domain/order/types.ts:143`) yang **berbeda semantik pada saat pembuatan**:
     - `publicController.ts:927` (`POST /api/v1/public/orders`): memakai `"MENUNGGU_VERIFIKASI"` jika ada dokumen bukti (`optionalProofDocId`), dan `"MENUNGGU_BUKTI"` jika tidak ada bukti (lulus di `bug-fin-e` & `payment-auto-verification-business-rule`).
     - `financeService.ts:442-444` (`financeService.recordPayment`): memakai `"MENUNGGU_VERIFIKASI"` jika ada bukti (`proof?.fileUrl || verifiedDocId`), dan `"MENUNGGU_BUKTI"` jika belum ada bukti.
     - `orderService.createOrder`: menstandarkan default pending internal ke `"MENUNGGU_VERIFIKASI"`.
   - **Di hilir (`PENDING_VERIFICATION_STATUSES`), keduanya diperlakukan identik**: masuk `pendingPaid`, `kas_kantor_id = null`, `dibayar = 0`, tidak memicu profit terealisasi / cashback / overpayment hingga melewati verifikasi menuju `"TERVERIFIKASI"`, di mana `kas_kantor` ter-posting 1 kali `Debit`, invoice berubah ke `PARTIAL`/`PAID`/`OVERPAID`, dan COGS proporsional/cashback ter-sinkron.
   - Keduanya dibuktikan berjalan benar tanpa mutasi perilaku transaksi pada Subtest #4 `tests/fase2o-controlled-retirement-dryrun.test.ts` (**PASS**).
3. **Temuan Tambahan Stale Subtests di `phase-c-financial-reconciliation.test.ts`:**
   - Inspeksi eksekusi menunjukkan selain baris `98`, 3 subtest lain di file legacy Phase C yang sama juga usang terhadap arsitektur terkini: Subtest #3 (`L166` `payReimbursement` gagal `INVALID_APPROVED_AMOUNT` karena kini mewajibkan `approved_amount > 0`), Subtest #4 (`L205` mengharapkan validasi angka dari `transferMessengerToOffice`, padahal method tersebut sengaja dinonaktifkan di `financeService.ts:3951`), dan Subtest #5 (`L291` `voidReimbursement` pasca pemisahan ledger kas).

### B. Patch Assertion yang Disiapkan untuk Workstream 1 (`L98`)
```diff
--- a/tests/phase-c-financial-reconciliation.test.ts
+++ b/tests/phase-c-financial-reconciliation.test.ts
@@ -95,7 +95,7 @@
   const paymentsDPPending = db.prepare("SELECT * FROM invoice_payments WHERE order_no = ?").all(orderWithDP.orderNo) as any[];
   assert.strictEqual(paymentsDPPending.length, 1, "invoice_payments must contain exactly 1 row");
   assert.strictEqual(paymentsDPPending[0].nominal, 300000);
-  assert.strictEqual(paymentsDPPending[0].status_verifikasi, "MENUNGGU_BUKTI");
+  assert.strictEqual(paymentsDPPending[0].status_verifikasi, "MENUNGGU_VERIFIKASI");
   assert.strictEqual(paymentsDPPending[0].kas_kantor_id, null, "Unverified payment must not post Kas Kantor");
```
*(Seluruh coverage baris 89–127 dipertahankan utuh; perilaku transaksi tidak diubah; subtest 3–5 perlu triase pembaruan kontrak terpisah apabila file Phase C ini tetap dipelihara).*

---

## 7. Audit Dependensi Tabel Legacy (Section 5 — Read-Only OPDB & Codebase)

### A. Inventaris SQLite OPDB
| Tabel | Baris OPDB | Outbound FK | Inbound FK | Index (`sqlite_master`) | Views / Triggers | Nilai Historis |
| :--- | :---: | :--- | :---: | :--- | :---: | :--- |
| **`biaya_layanan`** | `7` | `service_id -> services(id)` | **`0`** | `idx_biaya_layanan_svc` | `0` views, `0` triggers | `BL-PERP-1TH`..`BL-DUPLIKAT-STNK` (tarif baseline seed `2026-11-18`) |
| **`harga_dasar_samsat`** | `12` | Tidak ada | **`0`** | `idx_harga_dasar_kat`, `idx_harga_dasar_tipe` | `0` views, `0` triggers | `PNBP-STNK/TNKB/BPKB`, `SWDKLLJ`, `CEK-FISIK` R2/R4 (ref PP 76/2020 & PMK 16/2017) |
| **`aturan_estimasi`** | `7` | `service_id -> services(id)` | **`0`** | `idx_aturan_estimasi_svc` | `0` views, `0` triggers | `EST-PERP-1TH`..`EST-DUPLIKAT-STNK` (`koefisien_denda=0.48`, teks deskripsi) |

*(Catatan: `samsat_offices.id_biaya_layanan` adalah kolom teks tanpa constraint FK; pada OPDB, **0 dari 515** kantor Samsat memiliki nilai non-null pada kolom ini).*

### B. Peta Seluruh Consumer Codebase, Seed, Script & Test
- **Pricing & Order Runtime Consumers:** **0** (seluruh kalkulasi menggunakan `service_pricing_configs`, `samsat_pricing`, `samsat_operational_tariffs`, dan SSOT rules). *(Catatan: simbol frontend `BiayaLayanan.tsx`, `BIAYA_LAYANAN_SERVICES_MAP` merujuk pada `service_pricing_configs`, bukan tabel SQL `biaya_layanan`).*
- **Diagnostics & Reset References (Harus Diperbarui Saat Retirement):**
  - `server/src/database/schema.ts:499-556, 2029-2046` (DDL create tables & kolom `samsat_offices.id_biaya_layanan`).
  - `server/src/database/seed.ts:319-411` (`seedMasterData` mengisi 12 + 7 + 7 baris).
  - `server/src/repositories/dbSystemSettingsRepository.ts:987-1002, 1049-1050` (`getSsotDiagnosticsSummary` menghitung baris jika tabel ada) + `Phase2hPendingReviewPanel.tsx:410-413`, `SystemSsotSettingsPanel.tsx:538-541`.
  - `server/src/utils/transactionResetService.ts:64-69` (`MASTER_DATA_TABLES` — tetap aman jika `tableExists` dicek, namun perlu dirapikan saat tabel didrop).
  - `server/src/database/migrations/2026-12-01-001-fase2d-opdb-ssot-cleanup.ts:43-47, 124-126, 234-240`.
- **5 Suite Test yang Akan Gagal Jika Tabel Didrop Sebelum Pembaruan:**
  1. `tests/startup-and-admin-provisioning-hardening.test.ts:113-114, 495-524` (membaca & melakukan `UPDATE biaya_layanan`).
  2. `tests/fase2i-ssot-consumer-migration.test.ts:411-435` (assert 3 tabel masih ada di `sqlite_master`).
  3. `tests/fase2k-ssot-gap-closure-and-profit-consolidation.test.ts:536-546` (assert 3 tabel masih ada).
  4. `tests/fase2m-unrelated-hardcode-removal.test.ts:112-118` (assert `legacyTables.length === 3`).
  5. `tests/fase2n-residual-hardcode-security-and-retirement.test.ts:154-166` (scanning FK; tetap aman namun lebih bersih diselaraskan setelah drop).

---

## 8. Analisis 1.028 Child Rows & Dummy Mutasi (Section 6 — Read-Only OPDB)

### A. Rincian Parent Items (`samsat_pricing`)
| `id` | `nama_item` | `kategori` | `biaya_dasar` (R4) | `biaya_dasar_r2` | `is_active` | Child FK (`samsat_operational_tariffs`) | Ref di `service_pricing_configs` | Order / Invoice / Template | Klasifikasi |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| **`mutasi-tes`** | `"Tes"` (`MK-19`) | Mutasi Keluar | `2000` | `1000` | `1` | **`0`** | **`515` rows** (`enabled:false, enabledR2:false, required:false`) | `0` / `0` / `0` | **Dummy Test Fixture** *(aktif flag; tertanam di 515 JSON komponen)* |
| **`mutasi-tes2`** | `"tes2"` (`MK-20`) | Mutasi Keluar | `1000` | `1000` | `0` | **`0`** | **`0`** | `0` / `0` / `0` | **Dummy Test Fixture** *(nonaktif)* |
| **`mutasi-tes-2`** | `"Tes 2"` (`MK-21`) | Mutasi Keluar | `15000` | `1200` | `0` | **`1.028`** | **`0`** | `0` / `0` / `0` | **Dummy Test Fixture** *(memiliki 1.028 child FK `ON DELETE RESTRICT`)* |

### B. Klasifikasi Penuh 1.028 Child Rows di `samsat_operational_tariffs`
Seluruh `1.028` baris anak berasal 100% dari **1 parent** (`mutasi-tes-2`), tercipta seragam dalam 1 batch pada `2026-11-27 01:01:40` (3 detik setelah parent `mutasi-tes-2` dibuat `2026-11-27 01:01:37` oleh `EMP-0001`), terdistribusi merata pada `514` dari `515` `samsat_offices` (seluruh kantor aktif kecuali kantor sentinel `'-'`):

| Parent ID | `tipe_kendaraan` | `nominal` | `is_active` | `created_by` / `updated_by` | Jumlah Baris | Kantor Samsat Unik | Klasifikasi & Risiko Kehilangan |
| :--- | :--- | :---: | :---: | :--- | :---: | :---: | :--- |
| `mutasi-tes-2` | `Mobil` | `15000` | `1` | `EMP-0001` / `EMP-0001` | **`514`** | `514` | Dummy test auto-backfill (`2026-11-27 01:01:40`); `0` nilai operasional |
| `mutasi-tes-2` | `Motor` | `1200` | `1` | `EMP-0001` / `EMP-0001` | **`514`** | `514` | Dummy test auto-backfill (`2026-11-27 01:01:40`); `0` nilai operasional |
| **TOTAL** | — | — | — | — | **`1.028`** | `514` | **0 order/invoice terkait; 0 risiko hilangnya data operasional** |

- **Temuan Kritis dari Audit OPDB:** Migrasi Phase 2D terdahulu (`2026-12-01-001-fase2d-opdb-ssot-cleanup.ts`) hanya menghapus child rows di `samsat_operational_tariffs` dan parent di `samsat_pricing`, tetapi **belum membersihkan 515 baris `service_pricing_configs.data_json.components` yang masih menyematkan `"pricingItemId": "mutasi-tes"`**. Migrasi baru Phase 2O (`2026-12-02-002-dummy-mutasi-retirement.ts`) menangani pembersihan array JSON tersebut sekaligus mengarsipkannya.

---

## 9. Migration Sequence (Prepared-Not-Executed)

Dua modul migrasi terpisah disiapkan di `server/src/database/migrations/`, keduanya **fail-closed terhadap OPDB** (`assertOpenDatabaseIsNotOperational` kecuali operator eksplisit memberi `{ allowOperationalWrite: true }` setelah persetujuan & backup), mendukung `{ dryRun: true }` secara default, dan **tidak dijalankan saat server startup**:

1. **Langkah Persiapan Codebase (Pasca Sign-Off SPV, Sebelum Migrasi OPDB):**
   - Pastikan backup penuh OPDB (`database.sqlite`, `-wal`, `-shm`) tersimpan dengan hash SHA-256 terverifikasi.
   - Pastikan `mutasi-tes*` tidak dipakai pada transaksi aktif mana pun.
2. **Migrasi 1 — Dummy Mutasi Retirement (`server/src/database/migrations/2026-12-02-002-dummy-mutasi-retirement.ts`):**
   - `checkPreconditions`: Memeriksa `0` order, `0` invoice, `0` `estimation_templates` mereferensikan `mutasi-tes`, `mutasi-tes2`, `mutasi-tes-2` (fail-closed `MUTASI_TEST_REFERENCED_BY_ORDERS` bila > 0).
   - `BEGIN IMMEDIATE` (dengan `PRAGMA foreign_keys = ON` aktif):
     1. Arsipkan state awal ke `_archive_phase2o_dummy_mutasi` (`samsat_pricing`, `samsat_operational_tariffs`, `spc_component_ref`).
     2. Bersihkan objek komponen `mutasi-tes*` dari `service_pricing_configs.data_json.components` (`515` baris).
     3. Hapus **anak lebih dulu**: `DELETE FROM samsat_operational_tariffs WHERE pricing_item_id = ?` (`1.028` baris) agar `ON DELETE RESTRICT` terpenuhi tanpa mematikan FK.
     4. Hapus **parent**: `DELETE FROM samsat_pricing WHERE id = ?` (`3` baris).
     5. Catat `2026-12-02-002-dummy-mutasi-retirement` ke `schema_migrations`.
   - `Postconditions`: Pastikan parent = `0`, child = `0`, spc refs = `0`, `PRAGMA foreign_key_check` = `0`, `PRAGMA integrity_check` = `'ok'`, baru `COMMIT`.
3. **Migrasi 2 — Legacy Tables Retirement (`server/src/database/migrations/2026-12-02-001-legacy-tables-retirement.ts`):**
   - Precondition setelah penyesuaian codebase/5 test file: Pastikan `0` inbound FK, `0` view, `0` trigger mereferensikan `biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`.
   - `BEGIN IMMEDIATE`:
     1. Arsipkan `ddl_sql`, `indexes_sql_json`, dan seluruh baris (`7`, `12`, `7`) ke `_archive_phase2o_legacy_tables`.
     2. Jalankan `DROP TABLE IF EXISTS` untuk ketiga tabel.
     3. Catat `2026-12-02-001-legacy-tables-retirement` ke `schema_migrations`.
   - `Postconditions`: `0` sisa tabel legacy, `PRAGMA foreign_key_check` = `0`, `PRAGMA integrity_check` = `'ok'`, baru `COMMIT`.
4. **Cleanup Codebase Pasca-Drop Legacy (Saat Eksekusi Phase Berikutnya):**
   - Hapus `CREATE TABLE` legacy di `schema.ts:499-556`, stop seeder legacy di `seed.ts:319-411`, perbarui 5 file test (`startup-and-admin-provisioning-hardening`, `fase2i`, `fase2k`, `fase2m`, `fase2n`), dan verifikasi ulang diagnostik `dbSystemSettingsRepository`.

---

## 10. Archive & Rollback Plan

- **Level 1 — File Snapshot Backup Eksternal (Pre-Flight Operator):**
  - Salin dingin `server/data/database.sqlite` (+ `-wal` / `-shm` atau hasil `VACUUM INTO` konsisten) sebelum mengeksekusi migrasi apa pun di OPDB/Staging. Pemulihan darurat: hentikan service lalu restore file snapshot asli.
- **Level 2 — Deterministic In-DB Archive & Rollback Functions (`down`):**
  - `_archive_phase2o_legacy_tables`: menyimpan DDL tabel, seluruh index DDL, dan JSON semua baris (`7 + 12 + 7`). Fungsi `rollbackLegacyTablesRetirementMigration(db)` mengeksekusi DDL asli + index + seluruh baris dalam `BEGIN IMMEDIATE`, memverifikasi kesamaan jumlah baris dan `PRAGMA foreign_key_check = 0`, serta menghapus entri `schema_migrations`.
  - `_archive_phase2o_dummy_mutasi`: menyimpan JSON seluruh 3 parent `samsat_pricing`, 1.028 child `samsat_operational_tariffs`, dan potongan komponen yang dihapus dari `515` baris `service_pricing_configs`. Fungsi `rollbackDummyMutasiRetirementMigration(db)` memulihkan **parent lebih dulu -> child rows -> `service_pricing_configs` components** secara atomik dengan FK ON dan verifikasi paritas jumlah baris.

---

## 11. Disposable Database Validation Results

Divalidasi oleh `tests/fase2o-controlled-retirement-dryrun.test.ts` melalui `node scripts/run-test-isolated.cjs` (`task-39066` — **4/4 subtest / 5/5 assertions PASS**, tanpa menyentuh OPDB):

| Skenario Uji Disposable DB | Cakupan Validasi | Hasil |
| :--- | :--- | :---: |
| **Subtest 1 (Isolated Baseline DB)** | `planLegacyTablesRetirement` (3 tabel, 0 inbound FK), `dryRun: true` (`0` dropped), `up` (3 diarsip + 3 didrop, `FK=0`, `integrity=ok`), idempoten re-run (`alreadyApplied: true`), `rollback` (3 tabel & index & row parity pulih utuh). | **PASS** |
| **Subtest 2 (Blocking Order Guard)** | Menyisipkan order dengan komponen `mutasi-tes-ref` ke DB terisolasi -> memastikan `runDummyMutasiRetirementMigration` gagal tertutup dengan `[DUMMY_MUTASI_RETIREMENT_BLOCKED] ... [MUTASI_TEST_REFERENCED_BY_ORDERS]`. | **PASS** |
| **Subtest 3 (Salinan Disposable OPDB Aktual di `os.tmpdir()`)** | Membuktikan terhadap skema & data nyata OPDB (di salinan temp terisolasi): Legacy `7/12/7` (0 inbound FK) & Dummy Mutasi (`3` parents + `1.028` children + `515` `service_pricing_configs` refs, `0` orders/invoices) sukses `up` dengan `PRAGMA foreign_keys = ON`, mempertahankan seluruh `orders` & non-dummy `samsat_pricing`/`samsat_operational_tariffs`, idempoten re-run, lalu `rollback` mengembalikan angka tepat ke semula (`totalPricingBefore`, `totalTariffsBefore`, `515` SPC, `7/12/7` legacy) dengan `0` FK violation! | **PASS** |
| **Subtest 4 (Lifecycle Status Contract)** | Memverifikasi `orderService.createOrder` tanpa `paymentRecords` menghasilkan `MENUNGGU_VERIFIKASI` (`kas_kantor_id = null`), bertransisi menjadi `TERVERIFIKASI` + 1 baris `kas_kantor` lewat `orderService.verifyPayment`, sementara `financeService.recordPayment` tanpa bukti menghasilkan `MENUNGGU_BUKTI`. | **PASS** |

---

## 12. Files Changed (Phase 2O)

**Nol file produksi existing dimutasi.** File baru yang ditambahkan:
1. `server/src/database/migrations/2026-12-02-001-legacy-tables-retirement.ts` *(Prepared-Not-Executed migration + deterministic rollback untuk `biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`)*
2. `server/src/database/migrations/2026-12-02-002-dummy-mutasi-retirement.ts` *(Prepared-Not-Executed migration + deterministic rollback untuk `mutasi-tes*`, `1.028` child rows, & `515` `service_pricing_configs` JSON components)*
3. `tests/fase2o-controlled-retirement-dryrun.test.ts` *(Suite validasi disposable DB + OPDB temp-copy parity + lifecycle contract)*
4. `docs/architecture/SUN89_PHASE_2O_BUSINESS_APPROVAL_AND_CONTROLLED_RETIREMENT_PLAN.md` *(Dokumen rencana ini)*

*(Catatan: skrip audit sementara hanya ditaruh di direktori scratch percakapan dan tidak ditambahkan ke repositori).*

---

## 13. Typecheck, Build & Test Verification Results

| Pemeriksaan | Scope & Timing | Hasil Exact |
| :--- | :--- | :--- |
| **`npm run typecheck`** | `tsc --noEmit && tsc -p server/tsconfig.json --noEmit` dijalankan **setelah edit final** `tests/fase2o-controlled-retirement-dryrun.test.ts` (`task-39066`) | **PASS (`exit 0`)** |
| **`npm run build`** | Vite frontend (`4175 modules`) + esbuild backend (`dist-server/server.mjs 2.0mb`) dijalankan **setelah seluruh kode migrasi & produksi (`task-39023`)**; tidak ada edit produksi setelahnya | **PASS (`exit 0`)** |
| **`tests/fase2o-controlled-retirement-dryrun.test.ts`** | Dijalankan **setelah edit final** via `node scripts/run-test-isolated.cjs` (`task-39066`) | **PASS (`5/5` tests/subtests, `0` fail, `exit 0`)** |
| **Suite Regresi Terisolasi Tambahan (Phase 2O)** | Total file uji di disk: `242` `tests/*.test.ts`. Dijalankan terisolasi pada `task-39028` & `task-39061` (kode migrasi tidak berubah sejak `task-39028`): `fase2n`, `fase2m`, `fase2k`, `fase2i`, `fase2h`, `fase2d`, `batch2-bug09-bug14-sync`, `phase4b-batch2b-stepC-payment-lifecycle`, `pricing-samsat-architecture`, `tarif-standar-and-settings-integrity`, `order-sales-projection` (**11/11 PASS** — semuanya bersama `fase2o` membentuk **12/12 PASS**, sedangkan `230` suite lain tidak dieksekusi di putaran Phase 2O; OPDB `OPERATIONAL_SUITES` sengaja tidak disentuh) | **12/12 Executed Suites PASS (`0` Fail); 230 NOT EXECUTED** |

---

## 14. OPDB Hash & Staging Status Verification

Verifikasi akhir dijalankan sesudah seluruh pengujian disposable DB Phase 2O (`task-39066` selesai):
- `server/data/staging_database.sqlite`: **`False` (tidak pernah dibuat/diubah)**
- `server/data/database.sqlite` SHA-256: `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` (**IDENTIK**)
- `server/data/database.sqlite-shm` SHA-256: `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1` (**IDENTIK**)
- `server/data/database.sqlite-wal` SHA-256: `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3` (**IDENTIK**)

---

## 15. Daftar Keputusan yang Membutuhkan Persetujuan Pemilik Sistem (SPV / Owner)

1. **Identitas Resmi `company_profile`:** Mengisi & menyetujui nama biro resmi, tagline, alamat lengkap, nomor telepon, kota cetak, dan penandatangan pada `Settings → Konfigurasi SSOT` (menggantikan `LEGACY_PENDING_BILLING_PROFILE`).
2. **Rekening Utama Invoice (`primary_invoice_payment_method_id`):** Mendaftarkan rekening bank resmi di Master Metode Pembayaran (saat ini OPDB on-disk hanya memiliki `pm-cash`) lalu menautkan & menyetujuinya sebagai rekening utama tagihan/WA, plus menyetujui proteksi agar rekening utama tidak bisa dinonaktifkan sebelum diganti.
3. **Kebijakan Ketat Input/Import Finance (`1500000` & `"BCA"`):** Menyetujui pengetatan `addContractData` / `addContractDataAsync` agar menolak baris dengan nominal `<= 0` dan membiarkan bank kosong saat `Bayar di Akhir` (bukan fallback diam-diam ke `1500000` / `"BCA"`), atau menentukan mekanisme draft eksplisit jika kelak ada import Excel.
4. **Kebijakan Chip Preset Durasi Kurir (`PRESET_DURATIONS`):** Mengonfirmasi apakah chip `15` mnt – `3` hari tetap dipertahankan sebagai UX shortcut di aplikasi kurir atau ingin dikelola via Settings.
5. **Sign-Off Pembaruan Test Contract Phase C:** Menyetujui pembaruan assertion stale `"MENUNGGU_BUKTI"` → `"MENUNGGU_VERIFIKASI"` di `tests/phase-c-financial-reconciliation.test.ts:98` serta triase 3 subtest usang lain (`payReimbursement`, `transferMessengerToOffice`, `voidReimbursement`).
6. **Sign-Off Eksekusi Terkendali Dummy Mutasi (`mutasi-tes*`):** Memberikan persetujuan akhir setelah backup penuh OPDB untuk mengeksekusi `2026-12-02-002-dummy-mutasi-retirement.ts` (`3` parents + `1.028` child tariffs + `515` `service_pricing_configs` refs).
7. **Sign-Off Eksekusi Terkendali Legacy Tables Retirement:** Memberikan persetujuan akhir untuk memperbarui `schema.ts`, `seed.ts`, dan 5 file test kompatibilitas, lalu mengeksekusi `2026-12-02-001-legacy-tables-retirement.ts` (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`).
