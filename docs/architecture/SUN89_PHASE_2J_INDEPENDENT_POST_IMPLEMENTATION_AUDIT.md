# SUN89 BIRO JASA — PHASE 2J
# INDEPENDENT POST-IMPLEMENTATION AUDIT (PHASE 2I AUDIT)

Tanggal Audit: 2026-12-01  
Mode Eksekusi: **Strict Read-Only Audit** *(nol perubahan kode produksi, skema DB, formula, nominal bisnis, maupun data OPDB/Staging)*  
Kesimpulan Independen: **CONDITIONAL / BELUM SEPENUHNYA SELESAI UNTUK PENUTUPAN SSOT PENUH** — Fondasi migrasi SSOT Phase 2I berjalan konsisten tanpa mutasi OPDB dan melindungi seluruh 7 Area Inti serta snapshot historis, **namun** audit independen menemukan beberapa *wiring gap* kebijakan, 3 kontrol UI yang hilang untuk `samsat_regional_tax_rules`, ketidaksesuaian preseden AST vs engine, serta 1 regresi kontrak UI prapengujian (`tests/buat-order-ui-redirect-regression.test.ts`).

---

## 1. Fresh Preflight

Pemeriksaan langsung kondisi repository dan database sebelum dan sesudah audit:

- **Branch & HEAD**: `main` @ `2e469d6 update`
- **Git Working Tree**: Seluruh pekerjaan lokal Phase 2A–2I berada di working tree tanpa commit dan dipertahankan utuh:
  - **145 file termodifikasi (`M`) / terhapus legacy (`D`: 5 file)**: `15.591+` / `14.734-` baris diff (`git diff --stat`: `145 files changed, 15591 insertions(+), 14734 deletions(-)`), mencakup penghapusan 5 komponen estimator/rules lama (`GeneralEstimationRulesDialog.tsx`, `EstimationMasterManager.tsx`, `EstimatorExtended.tsx`, `EstimatorR2Tahunan.tsx`, `EstimatorR4Tahunan.tsx`).
  - **File / direktori baru (`??`)**: `docs/architecture/`, `settings/`, `systemSettingsStore.ts`, `dbSystemSettingsRepository.ts`, `ssotDefaultsCatalog.ts`, `systemSettingsController.ts`, `systemSettingsRoutes.ts`, `2026-12-01-001-fase2d-opdb-ssot-cleanup.ts`, `estimation/*`, `formulaBuilder.ts`, `unifiedEstimator.ts`, `variableAuditInventory.ts`, `canonicalProfitEngine.ts`, `generalCostVariables.ts`, `messengerIdentity.ts`, `serviceRegistry.ts`, serta suite `tests/fase2*` termasuk `tests/fase2i-ssot-consumer-migration.test.ts`.
- **Database Files di Workspace**:
  - OPDB aktif: `server/data/database.sqlite` (`6,033,408` bytes), `server/data/database.sqlite-shm`, `server/data/database.sqlite-wal`.
  - Backup historis (non-aktif): `server/backups/pre-admin-provision-opdb_*` dan `server/backups/pre-handover-opdb_*`.
  - **Staging SQLite**: Tidak ada file `.sqlite` staging terpisah di workspace.
- **Kesesuaian Laporan Phase 2G, 2H, dan 2I dengan Implementasi Aktual**:
  - Klaim Phase 2G/2H tentang `system_settings`, `samsat_regional_tax_rules`, panel review 7 kelompok, isolasi legacy tables, dan proteksi snapshot historis **terbukti benar**.
  - Klaim Phase 2I terkonfirmasi pada item yang diimplementasikan (`App.tsx` refresh, `documentSvgGenerator.ts` SVG billing profile, wiring 10 field `samsat_regional_tax_rules` di engine/date/simulator, `default_samsat_wilayah` backend order fallback, `publicPricingEstimator.ts` metadata). **Namun**, laporan Phase 2I belum mengungkap beberapa gap lanjutan: 4 dari 5 flag `public_pricing_policy` dan seluruh `transaction_default_policy` belum ditegakkan di runtime, 3 kolom baru `samsat_regional_tax_rules` tidak memiliki input UI di `SystemSsotSettingsPanel.tsx`, serta 4 consumer di luar daftar 18 (`MasterDataContent.tsx`, `OrderTracking.tsx`, `pricingReference.ts`, `CalculationExplanationModal.tsx`) masih memegang literal lama.

---

## 2. Audit Perubahan Aktual Phase 2I (Verifikasi Implementasi vs Klaim)

| Area Klaim Phase 2I | Status Verifikasi Independen | Temuan Nyata di Kode |
|---|---|---|
| Bootstrap `App.tsx` memuat `systemSettingsStore.refresh()` | **TERVERIFIKASI** | `src/app/App.tsx:303-309` memanggil `systemSettingsStore.refresh()` dalam `initializeAuthorizedStores`. |
| Print/SVG memakai `resolveInvoiceBillingProfile()` & tandai `PENDING APPROVAL` | **TERVERIFIKASI (DENGAN CATATAN)** | `documentSvgGenerator.ts:24-32,110` menampilkan `PENDING APPROVAL`; `KwitansiA5Dialog.tsx:47-49` & `VoucherRefundDialog.tsx:51-53` sudah mengirim `paymentMethods`, tetapi tidak menampilkan badge peringatan `isPendingApproval` seperti `InvoiceDialog.tsx:65-69` & `InvoiceA5Dialog.tsx:697`. `DetailOrderPrintDialog.tsx:37` & `OrderHistoryDocumentDialog.tsx:41` memanggil tanpa argumen (aman setelah `systemSettingsStore.refresh()` karena `systemSettingsStore.ts:428` fallback ke `activePaymentMethods`, namun berisiko tertinggal bila `paymentMethodStore` baru diubah lokal sebelum refresh SSOT). |
| 10 field `samsat_regional_tax_rules` terhubung & strict `APPROVED` | **TERVERIFIKASI DENGAN BUG PARSIAL** | 1) `graceDays` & `roundUpPartialMonth` aktif di `excelDateUtils.ts:101-179` & `estimationEngine.ts:637-650`;<br>2) `swdklljBbnFeeSplit` aktif di `SWDKLLJ_TERTUNGGAK_BBN_MUTASI` & `DENDA_SWDKLLJ_BBN_MUTASI` (`estimationEngine.ts:380-421`) khusus untuk **Balik Nama**, belum Mutasi;<br>3) **Bug OPSEN_PKB Tahunan/5Th**: `estimationEngine.ts:474-476` me-return `0` untuk `Tahunan`/`5 Tahunan` sebelum mengecek `approvedRule.opsenPkbMultiplier`;<br>4) **Bug preseden AST `a1.statusBbnBerbayar`**: `formulaBuilder.ts:832-838` mengecek `rule.isBbn2ExemptDefault` **sebelum** `ctx.isFreeBbn` (terbalik dari `estimationEngine.ts:428-434` yang memprioritaskan `ctx.freeBbn !== undefined`);<br>5) **Bug pembulatan AST `a1.faktorWilayahPkbBaru`**: `formulaBuilder.ts:812` memakai `splitRatio * pkbBaruMultiplier` langsung tanpa `Math.ceil(..., 1000)` bertahap seperti `estimationEngine.ts:455-456`.<br>6) **Gap UI Editor**: `SystemSsotSettingsPanel.tsx:85-98, 251-277, 704-824` hanya memiliki **7 input** (`isBbn2ExemptDefault`, `roundUpPartialMonth`, `swdklljBbnFeeSplit` belum bisa diedit SPV lewat UI). |
| `publicPricingEstimator.ts` membaca `public_pricing_policy` & `transaction_default_policy` | **PARTIAL / INFRASTRUCTURE-ONLY** | `dbSystemSettingsRepository.getPolicySetting` (`:684-712`) terbaca baik dan aman saat `PENDING_APPROVAL`. Namun di `publicPricingEstimator.ts`, hanya `roundingPlacementPolicy` (`:552-555`) yang efektif dipakai saat `APPROVED`; **4 flag lain diabaikan**: `includeOpsenInPkb` (`:503`), `disableSwdklljWhenOpsenDisabled` (`:398`), `allowUnconfiguredFallback` (`:180-208`), `allowPartialCourierMethods` (`publicController.ts:220-223,452-455`), serta `freeBbnLocked` (`:432-438`). `publicController.ts:275-308` juga tidak menyertakan `baselineSource` & `policyStatus` ke JSON response publik. |
| Penghapusan fallback `"Jakarta Timur"` di Form/Store/Backend | **PARTIAL** | Berhasil dimigrasi ke `operationalDefaults` / `default_samsat_wilayah` di `BuatOrder.tsx`, `BiayaLayanan.tsx`, `orderService.ts`, `dbOrderRepository.ts`, `samsatComponentSync.ts`, `orderStore.ts`, `financeStore.ts`, `FinanceContent.tsx`, `FinanceAddPage.tsx`. **Gap**: `BiayaLayanan.tsx:3251,3451,3471` masih memiliki literal `"Jakarta Timur"`; `FinanceAddPage.tsx` tidak punya `useEffect` re-hydration pasca async `systemSettingsStore.refresh()` + fallback khusus `defaultWilayah === "Jakarta Timur" ? "DKI Jakarta" : ""` (`:380,595`); `BuatOrder.tsx:533-539` membandingkan string literal `"B"`/`"samsat-jakarta-timur"`/`"Jakarta Timur"`. |
| Migrasi `invoice_due_days` & `defaultProcessDurationMinutes` | **PARTIAL** | `orderService.ts:1644-1651` & `financeStore.ts:2179` membaca `invoice_due_days`; `publicController.ts:1779-1788` membaca `default_process_duration_minutes`. Namun `MessengerSamsatView.tsx:88-98,160,281,333,756` masih memakai preset hardcoded `15` menit dan label `"Segera (< 30 Menit)"`. |

---

## 3. Matriks Consumer SSOT (18 Modul Target + Consumer Pendukung)

| # | Modul / Consumer | Konfigurasi SSOT yang Dibaca | Fallback / Sumber Lama yang Masih Ada | Penanganan Status Config & Anomali |
|---|---|---|---|---|
| 1 | `src/app/data/systemSettingsStore.ts` | `/api/settings/ssot` (`settings`, `regionalRules`, `diagnostics`, `activePaymentMethods`) | `DEFAULT_FALLBACK_OPERATIONAL` (`:103-114`), `LEGACY_PENDING_BILLING_PROFILE` (`:117-127` `"Bank BCA 7175095764 a/n ANISA SUSANTI"`, `"Jl. Muara Beres No.06..."`) | Strict gate `approvalStatus === "APPROVED"`. Gap: `getApprovedRegionalRule` (`:333-369`) belum mencocokkan `kodeProvinsi` spesifik (hanya `namaProvinsi` / `"*"`). |
| 2 | `server/src/repositories/dbSystemSettingsRepository.ts` | Tabel `system_settings` & `samsat_regional_tax_rules`; helper `getNumericSetting`, `getStringSetting`, `getPolicySetting`, `resolveApprovedRegionalRule` | Seed default di `CANONICAL_SYSTEM_SETTINGS_SEED` (`:75-274`) & `CANONICAL_REGIONAL_TAX_RULES_SEED` (`:276-345`) | Strict. Semua konflik bisnis dimulai sebagai `PENDING_APPROVAL` (`configured: false`) kecuali operasional dasar (`APPROVED`). |
| 3 | `src/app/data/pricingStore.ts` | `systemSettingsStore.getOperationalDefaults().defaultSamsatId` (`:131,202,2433,3590,3600`) | `"samsat-jakarta-timur"` fallback + shortcut Jabodetabek (`:172-177`); `defaultMap` `50000` (`:978`); baseline map `250000`..`1500000` (`:983-991`); `getServiceStandard` fallback `250000/200000/50000` (`:2050-2053`); `applyConfigToAllSamsats` (`:2863`) | Membaca API `service_standard_pricing` saat tersync; fallback lama masih aktif saat store belum terisi/unconfigured (`PENDING`). |
| 4 | `server/src/repositories/dbPricingRepository.ts` | Tabel DB `service_standard_pricing`, `service_pricing_configs`, `samsat_pricing`, `samsat_operational_tariffs`; `findStoredServiceStandardByServiceId` (`:515-528`) | `buildDefaultServiceStandard` (`:425-446`: `250000/200000/50000`); literal `50000` pada `:463-465,662-664,760-762,905-907,925,1377,1471,1581`; baseline `{ jasa: 250000, kurir: 50000 }` (`:1170`) | Membedakan `fromDb: true` vs `false`; belum terintegrasi langsung ke `dbSystemSettingsRepository` dan masih memiliki literal `50000` tersebar di batch/row helpers. |
| 5 | `server/src/services/pricingService.ts` | `dbPricingRepository.getServiceStandardByServiceId(serviceId)` untuk default `biayaAntarJemput` (`:340-342`) | `:319` menggunakan `slugify(serviceName)` fallback (bukan `resolveCanonicalPricingSlug`) bila `payload.serviceId` kosong | Bergantung pada `dbPricingRepository` untuk standard kurir saat create config baru. |
| 6 | `src/domain/estimation/estimationEngine.ts` + `excelDateUtils.ts` | `approvedRegionalRule` (`approvalStatus === "APPROVED"`) untuk 10 field regional + `graceDays` & `roundUpPartialMonth` | Konstanta fallback internal (`0.48`, `12`, `0.6*1.2`, `0.4*1.2`, `0.01`, `2/3`, `143000/35000`, `100000/32000`, `200000/100000`, `100000/60000`, `1000000/1500000/750000/500000`, `+5/+1/+2/+1`) saat rule belum `APPROVED` | Strict `APPROVED` gate. **Bug**: `OPSEN_PKB` (`:474`) return `0` untuk Tahunan/5Th sebelum mengecek `approvedRule.opsenPkbMultiplier`; `PKB_TERTUNGGAK_BBN_MUTASI` Mutasi Motor (`:312-322`) belum membaca `approvedRule`. |
| 7 | `src/domain/estimation/formulaBuilder.ts` | `ctx.approvedRegionalRule` (`approvalStatus === "APPROVED"`) pada `a1.faktorWilayahPkbBaru`, `a1.faktorWilayahOpsenPkb`, `a1.tarifBbn2Njkb`, `a1.statusBbnBerbayar` (`:808-838`) | `isJabar ? 0.72 : 1`, `isJabar ? 0.48 : 0`, `0.01`, serta fallback nominal PNBP/proses (`:867-885,984-992`) | Strict `APPROVED` gate. **Bug preseden**: `a1.statusBbnBerbayar` mendahulukan `rule.isBbn2ExemptDefault` di atas `ctx.isFreeBbn`; **divergensi pembulatan** di `a1.faktorWilayahPkbBaru` (`toFixed(4)` vs stepped `ceil 1000`). |
| 8 | `server/src/utils/publicPricingEstimator.ts` | `resolveApprovedRegionalRule` (termasuk `kodeProvinsi`), `findStoredServiceStandardByServiceId`, `getPolicySetting("public_pricing_policy")`, `getPolicySetting("transaction_default_policy")` | Fallback `SERVICE_CANONICAL_BASELINES` / `{ jasa: 250000, kurir: 50000 }` (`:180-208`); `disableSwdklljWhenOpsenDisabled: true` (`:398`); `freeBbn: true` / `NORMAL` (`:432-438`); `SINGLE_GRAND_TOTAL_INTO_SAMSAT` (`:552-555`) | Strict `PENDING_APPROVAL` protection. **Gap**: 4 flag `public_pricing_policy` + `freeBbnLocked` tidak dievaluasi, dan `publicController.ts:275-308` memotong `baselineSource` & `policyStatus` dari output API. |
| 9 | `src/domain/order/generalCostVariables.ts` | Menerima & meneruskan `provinsiAsal`, `provinsiTujuan`, `approvedRegionalRule` di `computeGeneralRulesEstimationDerivedAmounts` (`:1859-1935`) | `extractGeneralRuleEstimatesFromTemplate` (`:404,408`) hardcode `100000/200000` & `60000/100000` | Konsisten dengan `calculateEstimation` ketika `njkb` diteruskan; inkonsistensi di caller (`BuatOrder.tsx:1072-1081` tidak pass `njkbInput` ke `resolveGeneralCostRulesForVehicle`). |
| 10 | `src/app/components/BuatOrder.tsx` | `systemSettingsStore.refresh()` (`:519`), `hasSettingsSynced` hydration (`:529-557`), `operationalDefaults`, `getApprovedRegionalRule` (`:740,839,1174,1340,1518`) | State awal `platePrefix` (`"B"`), `samsatAsalId` (`"samsat-jakarta-timur"`), `jemputKota`/`antarKota` (`"Jakarta Timur"`); lock `programSamsat: "NORMAL"` & `freeBbn: true` (`:755,758,853,856,1186,1352,1530,1534`) | **Gap**: `transaction_default_policy` belum dibaca; `getApprovedRegionalRule` belum pass `kodeProvinsi`; `generalCostPersistence` init sinkron sebelum async settings selesai; guard hydration (`:533-539`) membandingkan string literal `"B"` / `"Jakarta Timur"`. |
| 11 | `src/app/components/BiayaLayanan.tsx` | `operationalDefaults` & `getApprovedRegionalRule` (`:401,950,1412,1840,1884,1936,1941,2062,2098,3543,3596,3611`) | Draft kosong (`:383-439`: `1500000`, `500000`, `30000`, `50000`, `143000`); default simulasi `"1200000"` (`:1139,2990`), `"150000000"` (`:1143,2994,3747`); fallback `"Jakarta Timur"` tersisa di `:3251,3451,3471` | **Gap**: `FormulaEditorModal` `simInput` (`:3737-3758`) tidak meneruskan `approvedRegionalRule`, `provinsiAsal`, `provinsiTujuan`, `graceDays`, `roundUpPartialMonth`; `simSandboxSamsatDraft` (`:1944-1976`) melewati `biayaKhusus` & `biayaLainnya`. |
| 12 | `src/app/components/estimation/WorkspaceSimulationPanel.tsx` | `getApprovedRegionalRule`, `nama_provinsi` pada `SimSamsatOption`, meneruskan `provinsiAsal`, `provinsiTujuan`, `approvedRegionalRule` ke `simulationInput` (`:196-208,330-332`) | Mengandalkan fallback default `estimationEngine` & `BiayaLayanan` draft | **Minor**: `getApprovedRegionalRule` tidak kirim `kodeProvinsi`; banner tampilan `formatSimulationDateStatus` (`:583-608`) tidak memakai `graceDays`/`roundUpPartialMonth` (kalkulasi engine tetap memakainya). |
| 13 | `src/app/components/FinanceAddPage.tsx` | `useSystemSettings().operationalDefaults` (`defaultSamsatWilayah`, `defaultSamsatId`, `defaultPlatePrefix`), `systemSettingsStore.refresh()` (`:210`), `pricingStore.getServiceStandard(initialService)?.biayaJasaR4 ?? 0` | `"Jakarta Timur"` (`:337,569`), `"B"` (`:375,936,971,1003,1914`), `"DKI Jakarta"` khusus (`:380,595`) | **Bug race condition**: `createEmptyRow` dijalankan sinkron sebelum `systemSettingsStore.refresh()` selesai dan belum memiliki `useEffect` untuk memperbarui baris draft yang belum diedit. |
| 14 | `src/app/components/FinanceContent.tsx` | `resolveInvoiceBillingProfile(activeMethods)` & `operationalDefaults.defaultSamsatWilayah` (`:278-279,1090,3058-3074,4310`) | Label generik `"Kasir SUN89"` (`:1099`), `"Pengurusan Dokumen Kendaraan"` (`:817,1086,1267,3526,4448`), `"Layanan Samsat"` (`:3424,4213`) | Bebas dari literal rekening BCA lama & alamat Cibinong hardcoded. |
| 15 | `src/app/data/orderStore.ts` | `systemSettingsStore.getOperationalDefaults().defaultSamsatWilayah` (`:236,503,513,522`) | `"081200000000"` (`:234`), `"Antar Jemput"` (`:407`), `"Januari"` (`:498`), `"Offline / Loket"` (`:590`), `"Admin Loket"` (`:591`) | Membaca default wilayah dari DB SSOT secara konsisten. |
| 16 | `server/src/services/orderService.ts` | `dbSystemSettingsRepository.getStringSetting("default_samsat_wilayah")` (`:972-973`), `invoice_due_days` (`:1644-1651`) | `"Jakarta Timur"` (`:973`) jika DB setting kosong/tak terhubung, `"Layanan Standar"` (`:969`), `7` hari (`:1651`) | Berfungsi dinamis mengikuti mutasi DB SSOT (`POST /api/orders`). |
| 17 | `server/src/repositories/dbOrderRepository.ts` | `getSsotDefaultSamsatWilayah()` (`:14-20`, digunakan pada `:119,422,569`) | `"Jakarta Timur"` bila DB error/kosong | **Inkonsistensi kolom**: `saveOrder` (`:380,479`) menulis kolom SQL `samsat_asal` sebagai `null` saat kosong, namun `data_json` (`:422`) diisi `getSsotDefaultSamsatWilayah()`. |
| 18 | `server/src/utils/samsatComponentSync.ts` | `dbSystemSettingsRepository.getStringSetting("default_samsat_wilayah")` (`:149-150,323-324`) | `"Jakarta Timur"` bila setting kosong; fallback `"svc-perp-1th"` / `"LAINNYA"` (`:84-90`) | Konsisten sinkronisasi komponen saat order belum terkunci. |

### Spot-Check Consumer Penting Lainnya
- **`InvoiceA5Dialog.tsx` (`:380,385,397,697`) & `InvoiceDialog.tsx` (`:18,20,65-69`)**: Terhubung penuh ke `resolveInvoiceBillingProfile(paymentMethods)` dan menampilkan indikator `PENDING APPROVAL`.
- **`DetailOrderPrintDialog.tsx` (`:36-37`) & `OrderHistoryDocumentDialog.tsx` (`:40-41`)**: Memanggil `resolveInvoiceBillingProfile()` tanpa mengirim `paymentMethods` (bergantung pada `activePaymentMethods` cache di `systemSettingsStore`).
- **`financeStore.ts`**: Memakai `invoiceDueDays` (`:2179`) dan `defaultSamsatWilayah` (`:3354,3959`), namun masih menyimpan literal `"BCA"` (`:1480,1510,3388,4049`), `1500000` (`:3363,3988`), `"081200000000"` (`:3321`), `"B 0000 XXX"` (`:2165`).
- **`pricingSanityCheck.ts` (`:52-87`)**, **`messengerTaskAdapter.ts` (`:103-106`)**, **`notificationAdapter.ts` (`:117-129`)**: Sudah membaca SSOT (`min_office_fee`, `tax_floor_tolerance_ratio`, `taskSlaWarningHours`, `financeHighBillThresholdRp`, `financeHighBillAgingDays`) dan menghasilkan `UNCONFIGURED` bila pending.
- **4 Consumer di Luar Daftar 18 yang Masih Memakai Sumber Lama**:
  1. `src/app/components/MasterDataContent.tsx:61,111,231` — masih hardcode `wilayah: "Jakarta Timur"` tanpa `systemSettingsStore`.
  2. `src/app/components/OrderTracking.tsx:1436` — fallback `"Jakarta Timur"` tanpa `systemSettingsStore`.
  3. `src/app/data/pricingReference.ts:98` — fallback `"samsat-jakarta-timur"`.
  4. `src/app/components/estimation/CalculationExplanationModal.tsx:185` — string penjelasan hardcoded `"PKB Pokok = PKB Dasar (100% DKI Jakarta)"`.

---

## 4. Daftar Fallback Bisnis Tersisa & Status Konfigurasi

### A. Verifikasi Aturan Status (`APPROVED`, `PENDING_APPROVAL`, `UNCONFIGURED`, `LEGACY_READ_ONLY`)
- **`APPROVED`**: `min_office_fee` (`20000`), `tax_floor_tolerance_ratio` (`0.9`), `invoice_due_days` (`7`), `finance_high_bill_threshold_rp` (`3000000`), `finance_high_bill_aging_days` (`3`), `default_process_duration_minutes` (`30`), `task_sla_warning_hours` (`6`), `default_samsat_id`, `default_samsat_wilayah`, `default_plate_prefix` aktif terbaca dari DB.
- **`PENDING_APPROVAL`**: `company_profile`, `primary_invoice_payment_method_id`, `public_pricing_policy`, `transaction_default_policy`, `service_baseline_conflict_registry`, dan 3 baris `samsat_regional_tax_rules` (`RULE-JABAR-ALL-DEFAULT`, `RULE-DKI-ALL-DEFAULT`, `RULE-NASIONAL-LUAR-JABAR`) tidak pernah dipromosikan otomatis menjadi aturan resmi. Saat pending, sistem memakai kompatibilitas legacy sambil menandainya secara eksplisit (kecuali `KwitansiA5Dialog` & `VoucherRefundDialog` yang belum merender peringatan UI dan `publicController` yang tidak meneruskan `policyStatus` ke klien).
- **`UNCONFIGURED`**: `pricingSanityCheck.ts` memancarkan kode eksplisit `UNCONFIGURED`; `publicPricingEstimator.ts` memancarkan `baselineSource: "UNCONFIGURED_FALLBACK"`; `publicController.ts` menandai SLA layanan kosong sebagai `"Belum Dikonfigurasi"`. **Catatan**: Saat `pricingConfig === null`, `publicPricingEstimator.ts:180-208` masih melakukan fallback tarif (`250000`/`50000`) alih-alih memblokir karena flag `allowUnconfiguredFallback` masih `PENDING_APPROVAL` dan belum dihubungkan ke logika blokir.
- **`LEGACY_READ_ONLY`**: Tabel SQL legacy (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`) serta pembacaan snapshot historis (`orders.data_json`, `readHistoricalAccIdSnapshot`) terisolasi read-only dan tidak dapat menjadi sumber write baru.

### B. Ringkasan Fallback Bisnis Tersisa (Kompatibilitas vs Gap Migrasi)

| Lokasi | Fallback / Nilai Tersisa | Status Bisnis | Keterangan |
|---|---|---|---|
| `systemSettingsStore.ts:117-127` | `LEGACY_PENDING_BILLING_PROFILE` (`BCA 7175095764 a/n ANISA SUSANTI`, `Jl. Muara Beres No.06...`) | `PENDING_APPROVAL` (Kompatibilitas Cetak) | Hanya dipakai selama `company_profile` & `primary_invoice_payment_method_id` belum disetujui SPV. |
| `publicPricingEstimator.ts:180-208` & `pricingStore.ts:983-991,2050-2053` & `dbPricingRepository.ts:425-446` | `{ jasa: 250000, jasaR4: 250000, jasaR2: 200000, kurir: 50000 }` & `SERVICE_STANDARD_BASELINES` | `PENDING_APPROVAL` (`service_baseline_conflict_registry` + `public_pricing_policy`) | Menunggu rekonsiliasi 5 baseline layanan & persetujuan blokir `allowUnconfiguredFallback`. |
| `estimationEngine.ts:176-487,661-677` & `formulaBuilder.ts:814-992` | `0.48`, `12`, Jabar `0.6*1.2`/`0.72`, Opsen `0.4*1.2`/`0.48`, BBN2 `1%`/`2/3`, PNBP `200k/100k`/`100k/60k`, `+5/+1/+2/+1` | `PENDING_APPROVAL` (`samsat_regional_tax_rules`) | Aktif hanya bila belum ada regional rule `APPROVED` di DB; ditandai conflict notes di UI Settings. |
| `BuatOrder.tsx:755-1534` & `publicPricingEstimator.ts:432-438` | `programSamsat: "NORMAL"`, `freeBbn: true` | `PENDING_APPROVAL` (`transaction_default_policy`) | Tetap mengunci behavior lama sampai SPV menyetujui policy; belum membaca toggle policy jika nanti di-approve di `BuatOrder.tsx`. |
| `BiayaLayanan.tsx:383-439,1139-1143,1230-1326,3251,3451,3471` | Draft parameter/komponen default & literal `"Jakarta Timur"` pada `:3251,3451,3471` | Campuran (`PENDING` template default vs Gap Migrasi pada 3 literal) | 3 literal `"Jakarta Timur"` & `FormulaEditorModal` `simInput` perlu diselaraskan ke `operationalDefaults` + `approvedRegionalRule`. |
| `financeStore.ts:1480,1510,3363,3388,3988,4049` | `"BCA"`, `1500000`, `"081200000000"`, `"B 0000 XXX"` | `PENDING_APPROVAL` (Legacy import contract) | Dipertahankan untuk kompatibilitas kontrak import Excel/Finance lama. |
| `FinanceAddPage.tsx:380,595,936-1003,1914`, `MasterDataContent.tsx:61,111,231`, `OrderTracking.tsx:1436`, `pricingReference.ts:98`, `MessengerSamsatView.tsx:88-98` | `"DKI Jakarta"`, `"B"`, `"Jakarta Timur"`, `"samsat-jakarta-timur"`, preset `"15 menit"` | **Gap Migrasi / Belum Selesai** | Belum dihubungkan ke `systemSettingsStore` / `wilayah_administratif` / `defaultProcessDurationMinutes`. |

---

## 5. Status Tujuh Area Inti

Audit memverifikasi kesesuaian kode di frontend, domain, backend, dan DB SQLite untuk ketujuh area inti:

| Area Inti | Status | Temuan Kuantitatif & Referensi Aktual |
|---|---|---|
| **A. Master Parameter** | **UTUH** | 7 parameter `GENERAL_PARAMETER_FIELDS` (`generalRulesHelpers.ts:50-89`), A1 (2 field × R2/R4), A2 (5 field × R2/R4), A3 (7 komponen general `GENERAL_COMPONENT_ORDER`), A4 (`ALLOWED_ROUNDING_MULTIPLES` & `FIXED_ROUNDING_INCREMENT = 1000` di `estimationEngine.ts:34-40`), R2/R4 defaults utuh. |
| **B. Input Buat Order — 15/15** | **UTUH** | `resolveTabBFieldDefinitions` (`generalRulesHelpers.ts:1207-1289`) memproduksi tepat **15 field** (2 lokasi + 7 general + 2 tanggal + 4 service_fee). Semua 15 dikonsumsi identik di `WorkspaceCategoryBPanel` (`WorkspaceCategoryPanels.tsx:501-827`), `BiayaLayanan.tsx:3231-3258`, `BuatOrder.tsx`, dan `WorkspaceSimulationPanel.tsx`. |
| **C. Detail Komponen Estimasi — 19** | **UTUH (Dengan Catatan DB)** | Katalog unified `buildUnifiedCatCRows` menghasilkan 19 baris pada Tahunan (R2=17, R4=18), 20 pada 5 Tahunan, 18 pada Balik Nama, 19 pada Mutasi AS, 20 pada Mutasi LD. Di SQLite OPDB, `hydrateCanonicalMutasiComponentsReadOnly` (`estimationService.ts:55-85`) melengkapi komponen BBN/Mutasi saat read, sedangkan `opsen-pkb` Tahunan/5Th yang absen dari array DB tetap dievaluasi lewat `opsenPkbNominal`/`generalCostComponents`. |
| **D. Mutasi Masuk — 11** | **UTUH (11/11)** | `MASTER_PRICING_CATALOG` (`masterCatalog.ts:32-43`) memiliki **11 item** (`MM-01`..`MM-11`), tabel DB `samsat_pricing` (`kategori='Mutasi Masuk'`) memiliki **11 baris aktif** R2 & R4, dan `BiayaLayanan.tsx:1585-1594` merender tepat **11 baris**. |
| **E. Mutasi Keluar — 19** | **UTUH (18 Kanonik / 19 Aktif DB)** | `MASTER_PRICING_CATALOG` (`masterCatalog.ts:12-30`) berisi **18 item** kanonik (`MK-01`..`MK-18`). Tabel `samsat_pricing` DB memuat 21 baris = 18 kanonik aktif + 3 baris uji sisa (`mutasi-tes` aktif, `mutasi-tes-2` & `mutasi-tes2` nonaktif), sehingga filter aktif di `BiayaLayanan.tsx:1583,1596-1605` menampilkan **19 baris aktif**. Nol order memakai `mutasi-tes`. |
| **F. Tarif & Biaya Operasional** | **UTUH** | `service_standard_pricing` (5 field), tabel regional 7 kolom, modal edit tunggal, Edit Massal, & `resolveEffectiveTariff` utuh di `BiayaLayanan.tsx`, `WorkspaceRegionalTariffPanels.tsx`, `pricingStore.ts`, `dbPricingRepository.ts`, `pricingService.ts`. |
| **G. Simulasi Real-Time** | **UTUH (Ditingkatkan Phase 2I)** | `buildVehicleSimulationResult` (`generalRulesHelpers.ts:1339-1858`), `WorkspaceSimulationPanel.tsx`, dan `BiayaLayanan.tsx:2049-2119` (`livePreviewR2`/`R4`) terhubung ke `getApprovedRegionalRule`. Catatan: `FormulaEditorModal` preview (`BiayaLayanan.tsx:3737-3758`) masih memanggil tanpa `approvedRegionalRule`/`provinsi`/`graceDays`. |

---

## 6. Investigasi Forensik Tiga Test Gagal Phase 2I

### 1. `tests/buat-order-ui-redirect-regression.test.ts` (3 PASS, 1 FAIL di baris `86-89`)
- **Bukti Pemeriksaan**:
  - Baris `86-89` menuntut literal `buatOrderSrc.includes("Durasi Keterlambatan:") && buatOrderSrc.includes("Program Samsat:")` dan baris `94-97` menuntut `buatOrderSrc.includes("Penjelasan Rumus")`.
  - Di `BuatOrder.tsx` saat ini: `"Durasi Keterlambatan:"` masih ada (`:3999, 4275, 4545`), namun **`"Program Samsat:"` dan `"Penjelasan Rumus"` tidak ada** (`0` kecocokan).
  - Pembandingan dengan **`HEAD` (`2e469d6`)**: Pada `git show HEAD:src/app/components/BuatOrder.tsx`, ketiga literal tersebut **memang ada**: `"Penjelasan Rumus"` di `:2436, 2627, 2806`, `"Durasi Keterlambatan:"` di `:3756, 4083, 4374`, dan `"Program Samsat:"` di `:3759, 4086` (`r4ProgramSamsat`/`r2ProgramSamsat`). Seluruh perubahan Phase 2A–2I masih uncommitted terhadap `HEAD`; pensiun kontrol `ProgramSamsat` dimulai pada refaktor estimasi Fase 2C (`src/domain/estimation/types.ts:8-19`), namun file test `tests/buat-order-ui-redirect-regression.test.ts` tidak ikut disesuaikan.
- **Klasifikasi**: **Regression akibat Phase 2I** *(secara teknis terjadi dalam diff uncommitted Phase 2A–2I terhadap `HEAD`, yakni penghapusan UI `"Program Samsat:"` & tombol `"Penjelasan Rumus"` dari `BuatOrder.tsx` tanpa memperbarui kontrak test regresinya — bukan pre-existing pada commit `HEAD` `2e469d6`)*.

### 2. `tests/phase4b-batch2b-payment-methods-e2e.test.ts` (4 PASS, 7 FAIL di subtest 1, 2, 5, 6, 7, 8, 9)
- **Bukti Pemeriksaan**:
  - Subtest `1, 5, 9` gagal dengan `'Cash' !== 'Tunai'`: `server/src/database/seed.ts:283, 539` mengisi `pm-cash` dengan `nama_metode = 'Cash'`, `bank = 'Tunai'`. Kueri read-only terhadap OPDB `server/data/database.sqlite` juga mengonfirmasi row tunggal `pm-cash` ber-`nama_metode = 'Cash'`, `bank = 'Tunai'`. `financeService.ts:3659-3670, 1782-1793` menyalin `pm.nama_metode` (`'Cash'`), sedangkan test mengklaim `snap.nama_metode === "Tunai"`.
  - Subtest `2, 6, 7, 8` gagal `INVALID_PAYMENT_METHOD` / `FOREIGN KEY constraint failed` (`dbFinanceRepository.ts:1753`): test melakukan hardcode ID bank lama `pm-1793943329508-s6ykx`, `pm-1793943310357-9gmfz`, `pm-1793943359922-z6f4i` yang **tidak ada** baik di OPDB maupun di isolated test DB (`scripts/run-test-isolated.cjs:227-261` → `scripts/seed-demo.ts` yang hanya men-seed `pm-bca`, `pm-bri`, `pm-mandiri`, `pm-cash` sejak commit `HEAD`/`f6d0bbc`).
  - `git diff HEAD -- server/src/database/seed.ts` dan `git diff HEAD -- server/src/services/financeService.ts` menunjukkan tidak ada perubahan Phase 2I pada mekanisme snapshot maupun `payment_methods`.
- **Klasifikasi**: **Pre-existing yang terbukti** + **Fixture/test infrastructure issue** (sudah rusak pada `HEAD` / commit `f6d0bbc`).

### 3. `tests/phase4b-batch2b-stepB-payment-identity.test.ts` (12 PASS, 3 FAIL pada TEST-B2-04 `:283`, TEST-B2-10 `:546`, TEST-B2-12 `:623`)
- **Bukti Pemeriksaan**:
  - Ketiga subtest gagal karena `ERR_SQLITE_ERROR: FOREIGN KEY constraint failed` saat `PRAGMA foreign_keys = 1` aktif.
  - TEST-B2-04 & TEST-B2-12 memanggil `dbFinanceRepository.recordInvoicePayment({ invoiceNo: "INV-1126-001", orderNo: "ORD-1126-003", ... })`, dan TEST-B2-10 menjalankan `INSERT INTO documents (..., order_no, invoice_id, ...) VALUES (..., 'ORD-1126-003', 'INV-1126-001', ...)` tanpa membuat parent row di `orders` dan `finance_invoices`. Skema `schema.ts:728-729, 951-952, 1204-1205` menegakkan FK ke `orders(order_no)` dan `finance_invoices(invoice_no)`.
  - Baik isolated seed DB (`0` rows di `orders`/`finance_invoices`) maupun OPDB (hanya memiliki `ORD-1126-001`/`INV-1126-001`, tidak memiliki `ORD-1126-003`) gagal memenuhi FK ini. `git diff HEAD -- server/src/repositories/dbFinanceRepository.ts` membuktikan `recordInvoicePayment` (`:1710-1783`) tidak diubah setelah `HEAD`.
- **Klasifikasi**: **Pre-existing yang terbukti** + **Fixture/test infrastructure issue** (hilangnya setup fixture parent `orders`/`finance_invoices` sejak isolated DB commit `f6d0bbc` di `HEAD`).

---

## 7. Audit Historical Integrity

1. **Immutability Snapshot Order & Invoice**: **TERJAGA** — `orderService.ts:1903-1907` memblokir mutasi snapshot layanan pada `updateOrder`; `dbOrderRepository.ts:631-633` menjaga `existing.serviceRequirementsSnapshot` & `existing.costSnapshot`; `samsatComponentSync.ts:259-268,430-437` mengunci sinkronisasi pada order final/verified/cancelled; `dbFinanceRepository.ts:863-901` mempertahankan invoice cancelled/verified.
2. **Pemisahan `cetak-skp` vs `mutasi-cetak-skp`**: **TERJAGA** — `cetak-skp` (`ADM-04`/`ADM-05`, rule `CETAK_SKP`, `estimationEngine.ts:285-293`, `formulaBuilder.ts:465,650-654`) terpisah penuh dari `mutasi-cetak-skp` (`MK-12`, `masterCatalog.ts:24`) dan difilter oleh `isAdminAccIdOrSkpComponent` (`samsatTemplateSync.ts:28-57`).
3. **Pemisahan R2 vs R4**: **TERJAGA** — Terpisah menyeluruh pada 10 estimation template (`5 layanan × Mobil/Motor`), `service_standard_pricing` (`biaya_jasa_r2` vs `biaya_jasa_r4`), `samsat_pricing` (`biaya_dasar_r2`/`is_active_r2` vs `biaya_dasar`/`is_active`), `samsat_operational_tariffs` (`tipe_kendaraan`), `BiayaLayanan.tsx`, dan `publicPricingEstimator.ts`.
4. **Pemisahan Mutasi Masuk (`TUJUAN`) vs Mutasi Keluar (`ASAL`)**: **TERJAGA** — Diverifikasi lewat `getComponentJurisdiction` (`pricingResolver.ts:85-106`), `pricingStore.ts:3414-3456`, `samsatComponentSync.ts:193-217`, dan `generalRulesHelpers.ts:1723-1727`.
5. **Single Canonical Estimation vs Profit/COGS Engine**:
   - **Estimation Engine**: **TUNGGAL** — Satu `calculateEstimation` (`estimationEngine.ts:629-1017`) / `runUnifiedTemplateEstimation` (`unifiedEstimator.ts:227-254`) dipakai bersama seluruh kanal. *(Catatan minor: `formulaBuilder.ts` AST berbeda pembulatan bertahap & preseden `statusBbnBerbayar` seperti dilaporkan di Bagian 2).*
   - **Profit/COGS Engine**: **DUPLIKASI MINOR MASIH DITEMUKAN** — `resolveCanonicalInvoiceProfitAndHold` (`canonicalProfitEngine.ts:102-172`) & `resolveCanonicalSamsatCogs` (`samsatCogs.ts:102-259`) adalah jalur kanonik, tetapi 3 titik masih melakukan perhitungan inline/warisan:
     1. `server/src/repositories/dbFinanceRepository.ts:1294-1349` (`updateInvoice` menghitung ulang `recognizedRevenue`/`alpha`/`matchedCOGS` secara inline alih-alih memanggil `resolveCanonicalInvoiceProfitAndHold`).
     2. `src/app/data/financeStore.ts:2154-2159` (`addInvoice` menghitung `canonicalProfit` inline tanpa `biayaLainnya` & guard `HOLD_COST_PENDING`).
     3. `src/domain/finance/types.ts:565-634` (`calculateInvoiceProfitMetrics` fungsi legacy yang masih dipanggil `FinanceDetailPage.tsx:524` dan `financeStore.ts:485,2263`).

---

## 8. Audit Legacy Dependencies (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`)

Pemeriksaan seluruh codebase SQL/TypeScript (`server/src/`, `src/`, `tests/`):
- **Keberadaan di OPDB Live**: Ketiga tabel **tetap dipertahankan utuh** (`biaya_layanan`: 7 baris, `harga_dasar_samsat`: 12 baris, `aturan_estimasi`: 7 baris). Tidak ada `DROP TABLE`.
- **Active Operational Consumers**: **0 (NOL)** query `SELECT`/`INSERT`/`UPDATE`/`DELETE` di controller, service, atau repository operasional.
- **Inventaris Referensi Lengkap (Non-Operasional)**:
  - **DDL Schema**: `server/src/database/schema.ts:500-556` (`CREATE TABLE IF NOT EXISTS` kompatibilitas).
  - **Seed Awal Kosong**: `server/src/database/seed.ts:321-411` (`INSERT OR IGNORE` hanya bila `COUNT(*) === 0`).
  - **Migrasi Opsional (Non-Aktif Default)**: `server/src/database/migrations/2026-12-01-001-fase2d-opdb-ssot-cleanup.ts:43-47,124-126,235-240` (hanya me-drop jika flag eksplisit `dropLegacyTables: true && allowOperationalWrite: true`).
  - **Daftar Pengecualian Reset**: `server/src/utils/transactionResetService.ts:64-65,69`.
  - **Diagnostik Read-Only**: `server/src/repositories/dbSystemSettingsRepository.ts:987-1002` (melaporkan status & jumlah baris ke UI SSOT Settings).
  - **Tests & Teks Dokumentasi UI**: `tests/startup-and-admin-provisioning-hardening.test.ts:495-523`, `tests/fase2i-ssot-consumer-migration.test.ts:415-434`, `Phase2hPendingReviewPanel.tsx`, `variableAuditInventory.ts`.
- **Kebutuhan Pembacaan Historis**: **Tidak diperlukan** untuk membaca order/invoice historis karena seluruh transaksi menyimpan snapshot mandiri (`orders.data_json`, `finance_invoices`). Tabel masih dijaga sementara hanya untuk memenuhi test startup compatibility dan menunggu otorisasi penghapusan eksplisit pasca-persetujuan SPV.

---

## 9. Risiko dan Rekomendasi

### Temuan Kritis & Prioritas Perbaikan Sebelum Penutupan Final SSOT

1. **Lengkapi Kontrol UI Settings & Konsolidasi Penegakan Policy Flags *(Prioritas Tinggi)***
   - Tambahkan 3 input yang hilang di `SystemSsotSettingsPanel.tsx` (`isBbn2ExemptDefault`, `roundUpPartialMonth`, `swdklljBbnFeeSplit`) serta editor konfigurasi `public_pricing_policy` dan `transaction_default_policy` agar status `PENDING_APPROVAL` benar-benar dapat diputuskan SPV lewat UI.
   - Hubungkan seluruh 4 flag `public_pricing_policy` yang masih mati (`includeOpsenInPkb`, `disableSwdklljWhenOpsenDisabled`, `allowUnconfiguredFallback`, `allowPartialCourierMethods`), `freeBbnLocked` di `transaction_default_policy` (termasuk di `BuatOrder.tsx`), dan teruskan `baselineSource`/`policyStatus` pada respons `publicController.ts`.
2. **Perbaiki Inkonsistensi Engine/AST Regional Rules *(Prioritas Tinggi)***
   - `estimationEngine.ts:474-476`: Periksa `approvedRule.opsenPkbMultiplier` sebelum me-return `0` pada `Tahunan`/`5 Tahunan` (saat rule `APPROVED` mengatur Opsen wilayah tersebut), serta dukung `swdklljBbnFeeSplit` untuk Mutasi bila disepakati.
   - `formulaBuilder.ts:832-838`: Selaraskan preseden `a1.statusBbnBerbayar` (`ctx.isFreeBbn` eksplisit harus mengungguli `isBbn2ExemptDefault` sebagaimana `estimationEngine.ts:428-434`), dan samakan pembulatan bertahap `a1.faktorWilayahPkbBaru` dengan `PKB_BARU_BBN_MUTASI`.
   - `BiayaLayanan.tsx:3737-3758`: Teruskan `approvedRegionalRule`, `provinsiAsal`, dan `provinsiTujuan` ke `FormulaEditorModal` `simInput`.
3. **Selesaikan Gap Consumer Print, Form, & Cache Async *(Prioritas Sedang)***
   - `FinanceAddPage.tsx`: Tambahkan `useEffect` sinkronisasi pasca-`systemSettingsStore.refresh()` agar baris draft baru terhidrasi otomatis dari DB tanpa race condition, serta hapus kondisi khusus `defaultWilayah === "Jakarta Timur" ? "DKI Jakarta" : ""`.
   - `BiayaLayanan.tsx:3251,3451,3471`, `MasterDataContent.tsx:61,111,231`, `OrderTracking.tsx:1436`, `pricingReference.ts:98`, `CalculationExplanationModal.tsx:185`: Migrasikan sisa literal `"Jakarta Timur"` / `"samsat-jakarta-timur"` / `"100% DKI Jakarta"` ke SSOT.
   - `DetailOrderPrintDialog.tsx:37`, `OrderHistoryDocumentDialog.tsx:41`, `KwitansiA5Dialog.tsx`, `VoucherRefundDialog.tsx`: Kirimkan `paymentMethods` dari `usePaymentMethods()` dan tampilkan indikator `isPendingApproval` secara seragam di 5 dialog cetak.
   - `dbOrderRepository.ts:380,479`: Samakan fallback `default_samsat_wilayah` di kolom SQL `samsat_asal` dengan `data_json`.
   - `dbFinanceRepository.ts:1294-1349` & `financeStore.ts:2154-2159`: Arahkan perhitungan `updateInvoice` & `addInvoice` ke `resolveCanonicalInvoiceProfitAndHold` tunggal.
4. **Pemulihan 3 Test Suite Gagal *(Prioritas Sedang)***
   - Putuskan secara eksplisit apakah penghapusan teks banner `"Program Samsat:"` & tombol `"Penjelasan Rumus"` di `BuatOrder.tsx` merupakan spesifikasi final Phase 2C–2E; jika ya, perbarui `tests/buat-order-ui-redirect-regression.test.ts:86-97` (jangan melemahkan assertion sebelum keputusan produk resmi).
   - Perbaiki fixture terisolasi pada `tests/phase4b-batch2b-payment-methods-e2e.test.ts` (gunakan ID metode dari `seedDemoData` dan `nama_metode = 'Cash'`) serta `tests/phase4b-batch2b-stepB-payment-identity.test.ts` (buat parent `orders` & `finance_invoices` sebelum menyisipkan `documents`/`invoice_payments`) pada batch perbaikan test terpisah.

---

## 10. Bukti OPDB & Staging Tidak Berubah

Verifikasi akhir SHA-256 pada seluruh file OPDB setelah seluruh investigasi & penulisan laporan audit selesai:

| File Database | Ukuran / Catatan | Hash SHA-256 (Identik Preflight → Pasca-2I → Pasca-2J) |
|---|---|---|
| `server/data/database.sqlite` | OPDB utama (`6,033,408` bytes) | `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` |
| `server/data/database.sqlite-shm` | Shared memory WAL | `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1` |
| `server/data/database.sqlite-wal` | Write-ahead log | `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3` |
| Staging SQLite | Tidak ada file terpisah di repo | N/A *(terisolasi di memory/temp sandbox pada runtime pengujian)* |
