# SUN89 BIRO JASA — PHASE 2I
# FINAL SSOT CONSUMER MIGRATION & HARDCODE RETIREMENT

Tanggal: 2026-12-01  
Baseline Repo: Branch `main` (`2e469d6 update`), melanjuti Phase 2A–2H tanpa menimpa perubahan lokal atau menyentuh OPDB.

---

## 1. Executive Summary

Phase 2I menyelesaikan migrasi seluruh consumer SSOT lintas frontend, Zustand/store layer, domain kalkulasi, backend repository/service, cetak/SVG, serta public pricing estimator agar membaca konfigurasi kanonis dari database (`system_settings`, `samsat_regional_tax_rules`, `service_standard_pricing`, `samsat_operational_tariffs`, `payment_methods`), sekaligus menjaga ketat agar seluruh aturan yang masih berstatus `PENDING_APPROVAL` tidak dijalankan secara diam-diam dan snapshot historis order/invoice tetap 100% immutable.

Capaian utama Phase 2I:
- **Bootstrap & Print Billing Parity**: `App.tsx` melakukan `systemSettingsStore.refresh()` pada saat otorisasi bootstrap; `documentSvgGenerator.ts`, `KwitansiA5Dialog.tsx`, `VoucherRefundDialog.tsx`, dan `FinanceContent.tsx` memakai `resolveInvoiceBillingProfile(...)` / `operationalDefaults` serta secara eksplisit menandai status `PENDING APPROVAL` bila belum disetujui SPV.
- **Full 10-Field `samsat_regional_tax_rules` Wiring (Gated Strict `APPROVED`)**: Seluruh 10 field aturan pajak wilayah (`pkbSplitRatio`, `pkbBaruMultiplier`, `opsenPkbMultiplier`, `bbn2NjkbRate`, `bbn2PkbFallbackRatio`, `isBbn2ExemptDefault`, `overdueMonthOffset`, `graceDays`, `roundUpPartialMonth`, `swdklljBbnFeeSplit`) telah terhubung ke `excelDateUtils.ts`, `estimationEngine.ts`, `formulaBuilder.ts`, `generalCostVariables.ts`, `WorkspaceSimulationPanel.tsx`, dan `BuatOrder.tsx`.
- **Operational Defaults & Policy Exposure**: `BuatOrder.tsx`, `BiayaLayanan.tsx`, `FinanceAddPage.tsx`, `orderStore.ts`, `financeStore.ts`, `pricingStore.ts`, `orderService.ts`, `samsatComponentSync.ts`, `dbOrderRepository.ts`, `dbPricingRepository.ts`, `pricingService.ts`, `dbSystemSettingsRepository.ts`, dan `publicPricingEstimator.ts` membaca nilai DB SSOT dan mengekspos status kebijakan `PENDING_APPROVAL` serta `baselineSource` tanpa mengubah perilaku kalkulasi yang belum disetujui.
- **Legacy Table Safety**: Tabel SQL legacy (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`) tetap dipertahankan (tidak di-`DROP`) dan terverifikasi tidak memiliki jalur tulis operasional aktif.
- **Verifikasi**: `npm run typecheck` PASS, `npm run build` PASS, `tests/fase2i-ssot-consumer-migration.test.ts` 5/5 PASS, batch terisolasi 53/56 PASS (3 suite gagal merupakan ketidaksesuaian fixture/UI praevolusi Phase 2B/4B), dan SHA-256 OPDB identik 100% byte-for-byte dengan preflight.

---

## 2. Preflight & Integrity OPDB / Staging

- **Git Baseline**: Branch `main` (`2e469d6 update`), seluruh perubahan Fase 2A–2H utuh dan dipertahankan.
- **Staging Database**: Tidak terdapat file SQLite staging terpisah di workspace.
- **OPDB SHA-256 Baseline vs Post-Phase 2I (Verified Identik Byte-for-Byte)**:
  - `server/data/database.sqlite`: `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2`
  - `server/data/database.sqlite-shm`: `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1`
  - `server/data/database.sqlite-wal`: `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3`

---

## 3. Arsitektur Migrasi Consumer SSOT Lintas Layer

1. **Bootstrap & Global Cache Sync**:
   - `src/app/App.tsx`: `initializeAuthorizedStores` kini memanggil `systemSettingsStore.refresh()` bersamaan dengan store master lain agar cache `operationalDefaults`, `company_profile`, `primary_invoice_payment_method_id`, dan `samsat_regional_tax_rules` siap sebelum komponen form dan dialog cetak dibuka.
   - `src/app/components/BuatOrder.tsx`: Memanggil `systemSettingsStore.refresh()` pada mount dan menyinkronkan field default form yang belum disentuh user (`platePrefix`, `wilayahSamsatAsal`, `samsatAsalId`, `jemputKota`, `antarKota`) begitu `hasSynced` berubah menjadi `true` (menghindari race condition async fetch).
2. **Billing Profile & Payment Method Print/SVG Consumers**:
   - `src/app/utils/documentSvgGenerator.ts`: Membaca `systemSettingsStore.resolveInvoiceBillingProfile()` dengan `escapeSvgText` untuk watermark, header perusahaan, alamat/telepon, penandatangan, serta footer pengungkapan `PENDING APPROVAL` jika belum disahkan SPV.
   - `src/app/components/KwitansiA5Dialog.tsx` dan `src/app/components/VoucherRefundDialog.tsx`: Mengambil `usePaymentMethods()` dan mengirimkannya ke `resolveInvoiceBillingProfile(paymentMethods)`.

---

## 4. Wiring 10 Field `samsat_regional_tax_rules` (Strict `APPROVED` Gate)

| Field DB (`samsat_regional_tax_rules`) | Consumer Utama | Mekanisme Gating (`approvalStatus === "APPROVED"`) | Perilaku Saat `PENDING_APPROVAL` |
|---|---|---|---|
| `pkbSplitRatio` | `estimationEngine.ts`, `formulaBuilder.ts` (`a1.faktorWilayahPkbBaru`) | Dipakai pada `PKB_BARU_BBN_MUTASI`, `DENDA_PKB_BBN_MUTASI`, dan AST | Menggunakan aturan warisan Jabar `0.6` / non-Jabar `1` |
| `pkbBaruMultiplier` | `estimationEngine.ts`, `formulaBuilder.ts` (`a1.faktorWilayahPkbBaru`) | Dikalikan dengan `pkbSplitRatio` pada PKB Baru & denda bulanan | Menggunakan faktor `1.2` Jabar / `1` |
| `opsenPkbMultiplier` | `estimationEngine.ts`, `formulaBuilder.ts` (`a1.faktorWilayahOpsenPkb`) | Mengganti pengali Opsen PKB di engine & Formula AST | Menggunakan `0.48` Jabar / `0` non-Jabar |
| `bbn2NjkbRate` | `estimationEngine.ts`, `formulaBuilder.ts` (`a1.tarifBbn2Njkb`) | Mengatur persentase NJKB untuk `BBN_POKOK` & AST | Default `0.01` (1% NJKB) |
| `bbn2PkbFallbackRatio` | `estimationEngine.ts` (`BBN_POKOK`) | Mengatur rasio PKB dasar saat NJKB = 0 | Default `2 / 3` PKB |
| `isBbn2ExemptDefault` | `estimationEngine.ts`, `formulaBuilder.ts` (`a1.statusBbnBerbayar`), `publicPricingEstimator.ts` | Menentukan apakah `BBN_POKOK` bebas biaya atau berbayar saat `freeBbn` mengikuti rule wilayah | Default `freeBbn = true` (0) |
| `overdueMonthOffset` | `estimationEngine.ts` (`calculateEstimation`) | Menggantikan offset bulan keterlambatan per layanan/wilayah | Offset bawaan (Motor +5, AS +1, LD +2, BBN Jabar +1) |
| `graceDays` | `excelDateUtils.ts` (`addDaysToIso`, `calculateOverdueDuration`), `estimationEngine.ts` | Menambahkan toleransi hari (`graceDays`) setelah bulan penuh sebelum membulatkan ke +1 bulan | Grace days `0` (DATEDIF `MD > 0` langsung +1 bulan) |
| `roundUpPartialMonth` | `excelDateUtils.ts` (`calculateOverdueDuration`), `estimationEngine.ts` | Jika `false`, sisa hari parsial tidak memicu pembulatan +1 bulan | Pembulatan `true` (sesuai Excel `DATEDIF`) |
| `swdklljBbnFeeSplit` | `estimationEngine.ts` (`SWDKLLJ_TERTUNGGAK_BBN_MUTASI`, `DENDA_SWDKLLJ_BBN_MUTASI`) | Offset integer pada `rawSwd` (`Math.max(0, rawSwd + swdklljBbnFeeSplit)`) untuk Balik Nama | Jabar R4 `rawSwd`, Motor/DKI `Math.max(0, rawSwd - 1)` |

Propagasi konteks wilayah dan rule di seluruh jalur estimasi:
- `src/domain/order/generalCostVariables.ts`: `computeGeneralRulesEstimationDerivedAmounts` kini menerima dan meneruskan `provinsiAsal`, `provinsiTujuan`, dan `approvedRegionalRule`.
- `src/app/components/estimation/WorkspaceSimulationPanel.tsx`: `SimSamsatOption` menyertakan `nama_provinsi` dan `kode_kabupaten_kota`; simulator menyuplai `provinsiAsal`, `provinsiTujuan`, dan `approvedRegionalRule` ke `buildVehicleSimulationResult`.
- `src/app/components/BuatOrder.tsx`: Mengirimkan `provinsiAsal`, `provinsiTujuan`, dan `approvedRuleForGeneral` ke kedua pemanggilan `computeGeneralRulesEstimationDerivedAmounts` (live memo dan reset handler).
- `server/src/utils/publicPricingEstimator.ts`: Turut menurunkan `kodeProvinsi` dari `kode_kabupaten_kota` saat memanggil `dbSystemSettingsRepository.resolveApprovedRegionalRule(...)`.

---

## 5. Daftar Perubahan File Phase 2I

### Frontend, Store & UI
- `src/app/App.tsx`: Menambahkan `systemSettingsStore.refresh()` di `initializeAuthorizedStores`.
- `src/app/utils/documentSvgGenerator.ts`: Integrasi `systemSettingsStore.resolveInvoiceBillingProfile()` dengan `escapeSvgText` dan catatan `PENDING APPROVAL`.
- `src/app/components/KwitansiA5Dialog.tsx`: Wiring `usePaymentMethods()` ke `resolveInvoiceBillingProfile(paymentMethods)`.
- `src/app/components/VoucherRefundDialog.tsx`: Wiring `usePaymentMethods()` ke `resolveInvoiceBillingProfile(paymentMethods)`.
- `src/app/components/FinanceContent.tsx`: Memakai `operationalDefaults.defaultSamsatWilayah` pada fallback label Samsat.
- `src/app/components/FinanceAddPage.tsx`: Memakai `useSystemSettings()` (`operationalDefaults.defaultSamsatWilayah`, `defaultSamsatId`, `defaultPlatePrefix`) serta `pricingStore.getServiceStandard(initialService).biayaJasaR4` menggantikan literal `"Jakarta Timur"`, `"B"`, dan fallback `150000`.
- `src/app/components/BiayaLayanan.tsx`: Menggunakan `operationalDefaults.defaultSamsatWilayah` dan `operationalDefaults.defaultSamsatId` sebagai fallback label/draft dan ID Samsat aktif.
- `src/app/components/BuatOrder.tsx`: Sync `systemSettingsStore.refresh()` pada mount, hidrasi aman field default yang belum disentuh user melalui `hasSettingsSynced`, propagasi `approvedRegionalRule` & provinsi ke `computeGeneralRulesEstimationDerivedAmounts`, dan placeholder dinamis `operationalDefaults.defaultSamsatWilayah`.
- `src/app/components/estimation/WorkspaceSimulationPanel.tsx`: Menambahkan `nama_provinsi`/`kode_kabupaten_kota` pada `SimSamsatOption`, lookup `getApprovedRegionalRule`, serta passing `provinsiAsal`, `provinsiTujuan`, dan `approvedRegionalRule` ke `simulationInput`.
- `src/app/data/pricingStore.ts`: `resolveSamsatId` dan helper kompatibilitas membaca `systemSettingsStore.getOperationalDefaults().defaultSamsatId`.
- `src/app/data/orderStore.ts`: Fallback `wilayahSamsatAsal` dan alamat awal membaca `systemSettingsStore.getOperationalDefaults().defaultSamsatWilayah`.
- `src/app/data/financeStore.ts`: Fallback `jatuhTempo` membaca `operationalDefaults.invoiceDueDays` dan fallback Samsat membaca `operationalDefaults.defaultSamsatWilayah`.

### Domain Kalkulasi
- `src/domain/estimation/excelDateUtils.ts`: Menambahkan `addDaysToIso` serta parameter opsional `{ graceDays, roundUpPartialMonth }` pada `calculateOverdueDuration`.
- `src/domain/estimation/estimationEngine.ts`: Mengangkat evaluasi `approvedRule` sebelum `calculateOverdueDuration`, mengalirkan `graceDays` & `roundUpPartialMonth`, menghubungkan `swdklljBbnFeeSplit` pada `SWDKLLJ_TERTUNGGAK_BBN_MUTASI` dan `DENDA_SWDKLLJ_BBN_MUTASI`, serta meneruskan `approvedRegionalRule` ke evaluator `OPSEN_BBNKB`.
- `src/domain/estimation/formulaBuilder.ts`: Menambahkan variabel AST `a1.tarifBbn2Njkb` (`bbn2NjkbRate`) dan menyelaraskan `a1.statusBbnBerbayar` dengan `approvedRegionalRule.isBbn2ExemptDefault` saat status `APPROVED`.
- `src/domain/estimation/generalRulesHelpers.ts`: Menghapus asumsi string literal `"DKI Jakarta"` pada fallback `wilayahTujuan` sehingga mengikuti `wilayahAsal` atau kosong saat tidak terkonfigurasi.
- `src/domain/order/generalCostVariables.ts`: Menambahkan `provinsiAsal`, `provinsiTujuan`, dan `approvedRegionalRule` pada `computeGeneralRulesEstimationDerivedAmounts`.

### Backend Repository, Service & Public Estimator
- `server/src/repositories/dbSystemSettingsRepository.ts`: Menambahkan `getPolicySetting<T>(key)` untuk mengevaluasi status `APPROVED` vs `PENDING_APPROVAL` kebijakan `public_pricing_policy` dan `transaction_default_policy` secara transparan.
- `server/src/repositories/dbPricingRepository.ts`: Menambahkan `findStoredServiceStandardByServiceId` untuk membedakan row `service_standard_pricing` dari DB vs fallback standar, serta mengganti fallback kurir `50000` di `upsertServicePricing` dengan `std.biayaAntarJemput`.
- `server/src/services/pricingService.ts`: Fallback `biayaAntarJemput` pada `createServicePricing` membaca `dbPricingRepository.getServiceStandardByServiceId(serviceId).biayaAntarJemput`.
- `server/src/utils/publicPricingEstimator.ts`: Membaca `getPolicySetting("public_pricing_policy")` dan `getPolicySetting("transaction_default_policy")`, menghormati override hanya setelah `APPROVED`, meneruskan `kodeProvinsi`, dan mengekspos `baselineSource` (`"DB_STANDARD" | "UNCONFIGURED_FALLBACK"`) serta `policyStatus` (`publicPricingPolicy`, `transactionDefaultPolicy`, `pendingPolicies`).
- `server/src/services/orderService.ts`, `server/src/utils/samsatComponentSync.ts`, `server/src/repositories/dbOrderRepository.ts`: Fallback `wilayahSamsatAsal` & alamat awal membaca `dbSystemSettingsRepository.getStringSetting("default_samsat_wilayah")`.

### Test
- `tests/fase2i-ssot-consumer-migration.test.ts`: Suite verifikasi menyeluruh Phase 2I (isolated DB).

---

## 6. Kebijakan `PENDING_APPROVAL` & Item yang Sengaja Dipertahankan (`PENDING`)

Sesuai aturan SSOT Phase 2G–2I, item berikut tetap berstatus **`PENDING_APPROVAL`** dan perilaku bisnis lamanya tidak diubah secara sepihak hingga disahkan SPV melalui Settings → Konfigurasi SSOT:
1. `company_profile` & `primary_invoice_payment_method_id` — Konflik 3 versi alamat/telepon cetak dan 2 nomor rekening (penggunaan fallback ditandai jelas sebagai `PENDING APPROVAL`).
2. `public_pricing_policy` — Perbedaan rounding placement (`SINGLE_GRAND_TOTAL_INTO_SAMSAT` vs `SEPARATE_SAMSAT_AND_GRAND`), penggabungan Opsen PKB, perilaku layanan belum terkonfigurasi, dan dukungan metode kurir parsial publik.
3. `transaction_default_policy` — Penguncian `freeBbn = true` dan `programSamsat = "NORMAL"` pada Buat Order / API Publik.
4. `service_baseline_conflict_registry` — Perbedaan baseline nominal 8 layanan & kurir pada fallback `serviceRegistry.ts` / `defaultTemplates.ts` / `SERVICE_CANONICAL_BASELINES`.
5. `samsat_regional_tax_rules` — Faktor koefisien Jabar/DKI/Nasional, `grace_days`, `round_up_partial_month`, `overdue_month_offset`, `swdkllj_bbn_fee_split`, `bbn2_njkb_rate`, `is_bbn2_exempt_default` pada row rule yang belum di-approve SPV.
6. Kontrak UI/legacy spesifik yang tetap dijaga untuk integritas historis/test contract: preset UI `"⚡ Segera (< 30 Menit)"` (`15` menit) pada `MessengerSamsatView.tsx`, fallback import baris Excel `"BCA"` / `1500000` di `financeStore.ts`, serta proteksi row `is_quarantined` / `is_legacy_exempt`.

---

## 7. Status Tabel SQL Legacy

Pemeriksaan seluruh layanan dan controller (`server/src/services`, `server/src/controllers`) memastikan:
- Tabel `biaya_layanan`, `harga_dasar_samsat`, dan `aturan_estimasi` **tetap ada** (tidak pernah di-`DROP`).
- Tidak ada operasi `INSERT`, `UPDATE`, atau `DELETE` operasional aktif yang menulis ke ketiga tabel legacy tersebut selain inisialisasi schema/seed, migrasi terjadwal `2026-12-01-001`, penghitungan jumlah reset (`transactionResetService.ts`), dan diagnostik read-only (`dbSystemSettingsRepository.ts`).

---

## 8. Hasil Verifikasi Build, Typecheck, & Test Terisolasi

Seluruh pengecekan dijalankan setelah edit terakhir (`node scripts/run-test-isolated.cjs` pada salinan temporary DB per file):

| Jenis Pengecekan | Perintah / Target | Hasil Teramati | Catatan |
|---|---|---|---|
| Typecheck Frontend & Backend | `npm run typecheck` | **PASS** (exit 0) | `tsc --noEmit && tsc -p server/tsconfig.json --noEmit` bersih |
| Build Frontend & Backend | `npm run build` | **PASS** (exit 0) | Vite production bundle + `dist-server/server.mjs` sukses |
| Test Suite Baru Phase 2I | `tests/fase2i-ssot-consumer-migration.test.ts` | **PASS** (5/5 subtest, exit 0) | Verifikasi 10 regional fields, AST `a1.tarifBbn2Njkb`, DB order fallback, `policyStatus`/`baselineSource`, SVG `PENDING APPROVAL`, legacy tables |
| Batch Regresi Terisolasi (56 Suite) | `node scripts/run-test-isolated.cjs @files` | **53/56 PASS** (durasi 305.40s) | Seluruh `fase2c`–`fase2i`, `estimation-*`, `biaya-layanan-*`, `buat-order-*` (kecuali 1 kontrak UI lama), `formula-builder-*`, `public-api`, `public-pricing-sync`, `tarif-standar-and-settings-integrity`, `canonical-pnl-reconciliation`, `ux-estimate-invoice-customer-communication`, `phase-d-*`, `phase-e-*`, `audit-logs-rbac` PASS |
| Kegagalan Pre-Existing (3 dari 56) | 1) `buat-order-ui-redirect-regression.test.ts`<br>2) `phase4b-batch2b-payment-methods-e2e.test.ts`<br>3) `phase4b-batch2b-stepB-payment-identity.test.ts` | **FAIL** (3 suite praevolusi) | 1) Baris 87 menuntut literal `"Durasi Keterlambatan:"` & `"Program Samsat:"` yang memang dihapus/diubah sebelum Phase 2I (3 subtest API lain di file yang sama PASS);<br>2) Fixture `'Tunai'` vs `'Cash'` & `INVALID_PAYMENT_METHOD` di seed OPDB;<br>3) `FOREIGN KEY constraint failed` di fixture test Phase 4B lama |
| Integritas OPDB | `Get-FileHash ... -Algorithm SHA256` | **IDENTIK** (exit 0) | SHA-256 `database.sqlite`, `-shm`, `-wal` sama persis dengan preflight |
