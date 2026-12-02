# SUN89 BIRO JASA — PHASE 2L: FINAL ARCHITECTURE & SSOT INTEGRITY AUDIT

**Tanggal Audit:** 2026-12-01  
**Mode Audit:** **Strict Read-Only Independent Audit** *(0 perubahan kode, schema DB, data OPDB, maupun Staging)*  
**Branch / Baseline:** `main` @ `2e469d6 update`  
**Kesimpulan Utama:** **SESUAI ARSITEKTUR KANONIK** *(dengan catatan kesiapan operasional: OPDB perlu bootstrap `initializeSchema` saat startup resmi atau migrasi terjadwal untuk mematerialisasi tabel baru SSOT, dan 3 test finansial lama merupakan pre-existing behavior/test contract usang dari `HEAD`, bukan regresi Phase 2K).*

---

## 1. Fresh Preflight

### 1.1 Kondisi Git & Workspace
- **Branch & Commit HEAD:** `main` @ `2e469d6 update`
- **Status Working Tree (dipertahankan utuh tanpa Git mutasi):**
  - Modified (`M`): **143 file**
  - Deleted legacy (`D`): **5 file** (`GeneralEstimationRulesDialog.tsx`, `EstimationMasterManager.tsx`, `EstimatorExtended.tsx`, `EstimatorR2Tahunan.tsx`, `EstimatorR4Tahunan.tsx`)
  - Untracked (`??`): **56 entri** (file baru SSOT Phase 2C–2K, test, dan `docs/architecture/`)
  - Diff tracked (`git diff --stat`): `148 files changed, 15978 insertions(+), 14813 deletions(-)`
- **Laporan Phase 2G–2K yang Diaudit Silang:**
  - [SUN89_PHASE_2G_SSOT_CLASSIFICATION_MATRIX.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/architecture/SUN89_PHASE_2G_SSOT_CLASSIFICATION_MATRIX.md)
  - [SUN89_PHASE_2H_UNRELATED_HARDCODE_CLEANUP.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/architecture/SUN89_PHASE_2H_UNRELATED_HARDCODE_CLEANUP.md)
  - [SUN89_PHASE_2I_FINAL_SSOT_CONSUMER_MIGRATION.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/architecture/SUN89_PHASE_2I_FINAL_SSOT_CONSUMER_MIGRATION.md)
  - [SUN89_PHASE_2J_INDEPENDENT_POST_IMPLEMENTATION_AUDIT.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/architecture/SUN89_PHASE_2J_INDEPENDENT_POST_IMPLEMENTATION_AUDIT.md)
  - [SUN89_PHASE_2K_TARGETED_SSOT_GAP_CLOSURE.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/architecture/SUN89_PHASE_2K_TARGETED_SSOT_GAP_CLOSURE.md)

### 1.2 Investigasi Forensik: Exit Code `1` pada Perintah Preflight Pertama Phase 2K
Pemeriksaan [transcript_full.jsonl](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/.system_generated/logs/transcript_full.jsonl) (`step_index: 38185` / `38188`) dan reproduksi langsung di PowerShell membuktikan:
- **Perintah yang dijalankan pada Phase 2K step 38185:**
  `git log -1 --oneline; git status --short | Select-Object -First 10; Get-FileHash "server\data\database.sqlite",...; git diff HEAD -- src/app/components/BuatOrder.tsx | Select-String -Pattern "Program Samsat|Penjelasan Rumus|programSamsat" -Context 2,2 | Select-Object -First 20`
- **Akar Penyebab (`PIPE_EARLY_CLOSE_LASTEXITCODE=-1`):**
  Pipeline PowerShell `Select-Object -First 20` menghentikan pembacaan stream (`PipelineStoppedException` / broken pipe) tepat setelah 20 baris cocok ditemukan, memutus stdout proses native `git diff` pada diff besar `BuatOrder.tsx` sebelum `git diff` selesai. Hal ini mengeset `$LASTEXITCODE = -1` di Windows/PowerShell sehingga runner mengembalikan `Command exited with code 1`, **meskipun seluruh output Git dan SHA-256 tercetak lengkap dan valid** (bukan kegagalan repository atau korup data).

---

## 2. Status Tujuh Area Inti

Audit silang kode sumber (`src/`, `server/src/`) dan inspeksi read-only salinan sementara OPDB (`server/data/database.sqlite` via temp copy):

| Area Inti | Status | Temuan Aktual Kode & Salinan OPDB |
|---|---|---|
| **A. Master Parameter** | **UTUH** | `GENERAL_PARAMETER_FIELDS` (`generalRulesHelpers.ts:50-89`, 7 parameter), `GENERAL_COMPONENT_ORDER` (7 komponen general A3), A1 (`pkbSplitRatio`/`pkbBaruMultiplier`/`opsenPkbMultiplier`/`bbn2NjkbRate`/`isBbn2ExemptDefault`), A2 (5 komponen), A4 (`FIXED_ROUNDING_INCREMENT = 1000`, `ALLOWED_ROUNDING_MULTIPLES` di `estimationEngine.ts:34-40`), 10 template R2/R4 (`estimation_templates` OPDB berisi 10 baris kanonik). |
| **B. Input Buat Order — 15/15** | **UTUH** | `resolveTabBFieldDefinitions` (`generalRulesHelpers.ts:1207-1289`) menghasilkan tepat **15 field** (2 lokasi + 7 general + 2 tanggal + 4 service fee), tersinkron penuh ke `BuatOrder.tsx`, `WorkspaceCategoryPanels.tsx`, `BiayaLayanan.tsx`, dan `WorkspaceSimulationPanel.tsx`. |
| **C. Detail Komponen Estimasi — 19** | **UTUH** | Matriks unified Tab C kanonik (`buildUnifiedCatCRows` / `defaultTemplates.ts` + `hydrateCanonicalMutasiComponentsReadOnly` di `estimationService.ts:55-85`) menjaga pemisahan layanan & R2/R4 serta evaluasi `opsen-pkb`, `cetak-skp`, insidental, dan jasa tanpa jalur ganda. |
| **D. Mutasi Masuk — 11** | **UTUH (11/11)** | `MASTER_PRICING_CATALOG` (`masterCatalog.ts:32-43`) memiliki **11 item kanonik** (`MM-01`..`MM-11`). Di OPDB (`samsat_pricing` kategori `'Mutasi Masuk'`), terdapat **11 baris aktif** (R4 & R2, catatan: seluruh 11 baris masih memiliki `biaya_dasar_r2 = NULL` — berstatus `PENDING` menunggu keputusan bisnis). |
| **E. Mutasi Keluar — 18 Kanonik + 1 Dummy Aktif** | **UTUH (Dengan Isolasi Data Test)** | `MASTER_PRICING_CATALOG` (`masterCatalog.ts:12-30`) berisi tepat **18 komponen bisnis kanonik** (`MK-01`..`MK-18`, terpisah dari `cetak-skp`). Tabel OPDB `samsat_pricing` kategori `'Mutasi Keluar'` menyimpan **21 baris** = **18 komponen bisnis kanonik aktif** + **3 baris uji dummy** (`mutasi-tes` masih `is_active = 1, is_active_r2 = 1`, sedangkan `mutasi-tes2` & `mutasi-tes-2` `is_active = 0`). Jadi **19 baris aktif DB = 18 bisnis + 1 dummy `mutasi-tes`** (bukan komponen bisnis ke-19; 17 baris bernilai `biaya_dasar_r2 = NULL`). |
| **F. Tarif & Biaya Operasional** | **UTUH** | `service_pricing_configs`, `samsat_operational_tariffs`, `BiayaLayanan.tsx`, `WorkspaceRegionalTariffPanels.tsx`, `pricingStore.ts`, `dbPricingRepository.ts`, dan `pricingService.ts` utuh. *(Catatan OPDB dingin: `service_standard_pricing` belum termaterialisasi pada file OPDB fisik karena belum menjalankan `initializeSchema`, aktif otomatis saat server start).* |
| **G. Simulasi Real-Time** | **UTUH** | `buildVehicleSimulationResult`, `WorkspaceSimulationPanel.tsx`, `FormulaEditorModal.tsx`, dan `BiayaLayanan.tsx` terhubung ke `getApprovedRegionalRule`, `graceDays`, `roundUpPartialMonth`, `isFreeBbnExplicit: true`, dan `operationalDefaults`. |

*(Catatan definisi bisnis Phase 2L §2: dokumen prompt menyebut `E. Mutasi Keluar — 19 komponen bisnis kanonik`, namun verifikasi DB + `MASTER_PRICING_CATALOG` membuktikan hanya ada **18 komponen bisnis resmi (`MK-01..MK-18`)** plus 1 data test aktif `mutasi-tes` — total 19 row aktif DB; sesuai instruksi §2, `mutasi-tes` tidak dihitung sebagai komponen bisnis resmi).*

---

## 3. Matriks Consumer SSOT (10 Domain Konfigurasi)

| Domain SSOT | Sumber DB SSOT Kanonik | Consumer Aktif Terverifikasi | Temuan Gap / Pending / Anomali |
|---|---|---|---|
| **1. Master Parameter** | `estimation_templates` + `system_settings` | `estimationService.ts`, `estimationStore.ts`, `BiayaLayanan.tsx`, `FormulaEditorModal.tsx` | **Bersih**. |
| **2. Tarif Layanan** | `service_standard_pricing` + `service_pricing_configs` + `services` | `dbPricingRepository.ts`, `pricingService.ts`, `publicPricingEstimator.ts`, `pricingStore.ts`, `BiayaLayanan.tsx` | **Pending Conflict** pada `service_baseline_conflict_registry` & fallback `UNCONFIGURED_FALLBACK` (`250k/200k/50k`) ketika `service_standard_pricing` kosong / `allowUnconfiguredFallback` masih `PENDING_APPROVAL`. |
| **3. Tarif Samsat** | `samsat_pricing` + `samsat_operational_tariffs` + `master_proses_samsat` | `dbPricingRepository.ts`, `pricingService.ts`, `samsatComponentSync.ts`, `BuatOrder.tsx`, `BiayaLayanan.tsx` | **Pending Approval**: 28 baris `biaya_dasar_r2 = NULL` (17 MK + 11 MM) + 3 baris `mutasi-tes*` tidak ditebak nilainya secara diam-diam. |
| **4. Regional Tax Rules** | `samsat_regional_tax_rules` (10 field, strict `approvalStatus === "APPROVED"`) | `dbSystemSettingsRepository.ts`, `systemSettingsStore.ts`, `estimationEngine.ts`, `formulaBuilder.ts`, `excelDateUtils.ts`, `generalCostVariables.ts`, `WorkspaceSimulationPanel.tsx`, `FormulaEditorModal.tsx`, `BuatOrder.tsx`, `publicPricingEstimator.ts`, `SystemSsotSettingsPanel.tsx` | **Bersih (P0 & P1 tertutup Phase 2K)**. Seluruh 10 field editable di Settings UI dan hanya aktif bila `APPROVED`. |
| **5. Public Pricing Policy** | `system_settings` (`key = 'public_pricing_policy'`) | `dbSystemSettingsRepository.getPolicySetting()`, `publicPricingEstimator.ts`, `publicController.ts`, `systemSettingsStore.getPublicPricingPolicy()`, `SystemSsotSettingsPanel.tsx` | **Bersih (P0 tertutup Phase 2K)**. Status default `PENDING_APPROVAL` melindungi kompatibilitas publik; seluruh 5 flag & `HTTP 422 UNCONFIGURED_TARIFF` berjalan bila `APPROVED`. |
| **6. Transaction Default Policy** | `system_settings` (`key = 'transaction_default_policy'`) | `publicPricingEstimator.ts`, `BuatOrder.tsx` (`effectiveOrderProgramSamsat`, `resolveOrderDefaultFreeBbn`), `systemSettingsStore.getTransactionDefaultPolicy()`, `SystemSsotSettingsPanel.tsx` | **Bersih (P0 tertutup Phase 2K)**. Menghormati lock/unlock `freeBbnLocked` & `defaultProgramSamsat` hanya saat `APPROVED`. |
| **7. Company Profile** | `system_settings` (`key = 'company_profile'`) | `systemSettingsStore.resolveInvoiceBillingProfile()`, `documentSvgGenerator.ts`, `InvoiceDialog.tsx`, `InvoiceA5Dialog.tsx`, `KwitansiA5Dialog.tsx`, `VoucherRefundDialog.tsx`, `DetailOrderPrintDialog.tsx`, `OrderHistoryDocumentDialog.tsx`, `FinanceContent.tsx` | **Pending Approval**: Menggunakan `LEGACY_PENDING_BILLING_PROFILE` selama `PENDING_APPROVAL` dan menampilkan warning `PENDING APPROVAL SSOT` di `InvoiceDialog`, `InvoiceA5Dialog`, `KwitansiA5Dialog`, `VoucherRefundDialog`, & SVG. *Minor*: `DetailOrderPrintDialog.tsx:37` & `OrderHistoryDocumentDialog.tsx:41` memanggil `resolveInvoiceBillingProfile()` tanpa argumen `paymentMethods` (bergantung cache `activePaymentMethods`). |
| **8. Payment Method** | `payment_methods` + `system_settings` (`primary_invoice_payment_method_id`) | `dbSystemSettingsRepository.ts`, `paymentMethodStore.ts`, `InvoiceDialog`, `InvoiceA5Dialog`, `KwitansiA5Dialog`, `VoucherRefundDialog`, `financeService.ts` | **Bersih**. Antara 2 rekening lama (`BCA 7175095764` vs `BCA 772-019-2831`) berstatus `PENDING_APPROVAL` sampai SPV memilih di Settings. |
| **9. Operational Defaults** | `system_settings` (`min_office_fee`, `tax_floor_tolerance_ratio`, `invoice_due_days`, `default_samsat_id`, `default_samsat_wilayah`, `default_plate_prefix`, `finance_high_bill_*`) | `systemSettingsStore.ts`, `pricingSanityCheck.ts`, `BuatOrder.tsx`, `BiayaLayanan.tsx`, `FinanceAddPage.tsx`, `FinanceContent.tsx`, `MasterDataContent.tsx`, `OrderTracking.tsx`, `pricingReference.ts`, `orderStore.ts`, `financeStore.ts`, `orderService.ts`, `dbOrderRepository.ts`, `samsatComponentSync.ts`, `notificationAdapter.ts`, `messengerTaskAdapter.ts` | **Bersih (dengan catatan minor)**: `dbOrderRepository.ts:380,422-423` menulis SQL kolom `samsat_asal = NULL` saat input kosong meski `data_json.wilayahSamsatAsal` memakai `getSsotDefaultSamsatWilayah()`. `MasterDataContent.tsx:425-428` masih menyimpan array statis `wilayahOpts` kota untuk alamat karyawan (UI form helper). |
| **10. Durasi & SLA** | `services` (`estimasi_hari_min/max`, `estimasi_durasi_label`) + `system_settings` (`default_process_duration_minutes`, `task_sla_warning_hours`, `invoice_due_days`) | `publicController.ts` (`Step 4`), `orderService.ts`, `financeStore.ts`, `notificationAdapter.ts`, `messengerTaskAdapter.ts` | **Pending UI Preset**: `MessengerSamsatView.tsx:89,334,756` masih memakai preset hardcoded UI `15` menit (`"⚡ Segera (< 30 Menit)"`) pada dialog pilih durasi kurir. |

> **Catatan Status OPDB Fisik (`server/data/database.sqlite`):** Karena OPDB dijaga **100% read-only** dan tidak pernah di-restart terhadap kode Phase 2G–2L, tabel baru `system_settings`, `samsat_regional_tax_rules`, dan `service_standard_pricing` belum ada di file fisik `server/data/database.sqlite` saat ini; seluruhnya dibuat otomatis & di-seed aman oleh `initializeSchema()` saat server dijalankan / pada isolated DB tests (`systemSettingsRepository` secara aman mengembalikan default fail-closed bila tabel belum di-init).

---

## 4. Matriks Calculation Path (Single Calculation Path)

Hasil pelacakan AST & call-site seluruh repository (`src/` & `server/src/`):

| Jalur Kanonik | Titik Definisi Tunggal | Seluruh Pemanggil Terverifikasi | Evidensi Ketunggalan Jalur |
|---|---|---|---|
| **1. Estimasi Order & Simulasi** | `calculateEstimation()` (`src/domain/estimation/estimationEngine.ts:635`) & wrapper `runUnifiedTemplateEstimation()` (`unifiedEstimator.ts:227`) | `BuatOrder.tsx` (`:1242, 1413, 1597`), `estimationStore.ts` (`:834`), `generalRulesHelpers.ts` (`:1414`), `generalCostVariables.ts` (`:1910, 1920`), `publicPricingEstimator.ts` (`:470`) | **1 engine tunggal**. Public API (`publicPricingEstimator.ts:470`) & Internal (`BuatOrder` + Simulator) memakai `runUnifiedTemplateEstimation` / `calculateEstimation` yang sama, dengan non-template fallback terstruktur hanya untuk layanan tanpa template (`buildNonTemplateTaxBreakdown`). |
| **2. Formula AST** | `evaluateFormulaSpec()` (`src/domain/estimation/formulaBuilder.ts:1034`) | `estimationEngine.ts` (`:540, 782, 853, 856, 879`), `formulaBuilder.ts` (`:919`), `generalRulesHelpers.ts` (`:630`), `samsatTemplateSync.ts` (`:360`), `FormulaEditorModal.tsx` (`:175, 232, 241`) | **0 evaluator kedua**. Seluruh formula komponen/general & preview editor memanggil `evaluateFormulaSpec()`. Stepped rounding `a1.faktorWilayahPkbBaru` & preseden `a1.statusBbnBerbayar` sudah paritas dengan `estimationEngine.ts`. |
| **3. Profit & COGS Transaksi** | `resolveCanonicalInvoiceProfitAndHold()` (`src/domain/finance/canonicalProfitEngine.ts:102`) | `dbFinanceRepository.ts` (`:527, 994, 1318`), `canonicalInvoiceCalculator.ts` (`:375`), `orderService.ts` (`:1607, 2636, 5805`), `financeStore.ts` (`:2016, 2156, 2284, 3013, 3400, 4027`), `FinanceAddPage.tsx` (`:609, 1351`), `FinanceDetailPage.tsx` (`:584`), `EnhancedTableWithDialogs.tsx` (`:1086`), `penjualanContractData.ts` (`:1348`), `apiFinanceProvider.ts` (`:792`), `labaRugiCanonical.ts` (`:406`), `profitReconciliationCanonical.ts` (`:121, 281`) | **0 inline Profit/COGS math untuk write transaksi**. Semua write `saveInvoice`, `updateInvoice`, `financeStore.addInvoice`, `financeStore.updateInvoice`, dan `reconcile` memakai `resolveCanonicalInvoiceProfitAndHold`. |
| **4. Samsat COGS Resolution** | `resolveCanonicalSamsatCogs()` (`src/domain/finance/samsatCogs.ts:102`) | `dbFinanceRepository.ts` (`:2370`), `orderService.ts` (`:2581`), `pricingSanityCheck.ts` (`:181`) | **1 resolver tunggal**. |
| **5. Presentasi Margin UI (Non-Transactional)** | `calculateInvoiceProfitMetrics()` (`src/domain/finance/types.ts:565`) | **Hanya 2 caller presentasi**: `FinanceDetailPage.tsx:524` (badge margin & `isGrossDeficit`), `financeStore.ts:485` (mapping UI `getProfitList` non-persist) | **Tidak pernah menulis hasil transaksi ke DB maupun `profit` invoice/store**; sengaja dipertahankan terpisah agar indikator defisit UI (`grossServiceMargin < 0`) tetap akurat sesuai spesifikasi UI. |

---

## 5. Audit Finance & Historical Integrity

Pemeriksaan seluruh siklus finansial:
1. **Invoice Baru & Update (`dbFinanceRepository.saveInvoice`/`updateInvoice`, `financeStore.addInvoice`/`updateInvoice`)**: Semua menggunakan `resolveCanonicalInvoiceProfitAndHold` (`matchedCOGS = min(totalDirectCost, round(alpha * recognizedRevenue))`, `recognizedRevenue = min(verifiedPaid, totalTagihan)`).
2. **Partial Payment & Pelunasan**: Proporsionalitas `alpha = totalDirectCost / totalTagihan` berlaku konsisten pada DP/parsial hingga pelunasan. Overpayment diisolasi dari pendapatan dan profit.
3. **Biaya Operasional (`biayaLainnya`) & COGS**: `totalDirectCost = max(0, biayaSamsat) + max(0, biayaLainnya)`; perubahan Stage 5 (`verifyOrderCost`) memicu sinkronisasi ulang via `resolveCanonicalSamsatCogs` + `resolveCanonicalInvoiceProfitAndHold`.
4. **Profit Hold & Deficit Display**: `HOLD_ANOMALY` (`biayaSamsat > totalTagihan`) dan `HOLD_COST_PENDING` (estimasi draft/unverified) mengamankan `grossProfit = 0` & `matchedCOGS = 0` pada akuntansi kanonik, sementara `FinanceDetailPage.tsx:524` menampilkan defisit riil lewat `calculateInvoiceProfitMetrics`.
5. **Cashback & Refund**: Cashback rekanan dan refund overpayment pelanggan terpisah kolom & histori (`payoutHistory`, `cashback_history`, `refundStatus`, `cashbackStatus`). Status cashback `'PAID'` vs `'COMPLETED'` dibiarkan sesuai aturan backend `HEAD` tanpa disamakan paksa; status pembayaran `'Kelebihan Bayar'` vs `'Lunas'` pada `derivePaymentStatus` tetap sesuai `HEAD`.
6. **Historical Order/Invoice Snapshots**:
   - Inspeksi salinan OPDB membuktikan order historis **`ORD-1126-001`** (`totalEstimasi = 878.000`, `biayaSamsat = 678.000`, `costSnapshot.totalEstimasi = 878.000`, `costBreakdown = 17` item) dan invoice **`INV-1126-001`** (`total_tagihan = 878.000`, `biaya_samsat = 678.000`, `profit_final = 0`, `status = 'UNPAID'`) utuh tanpa dihitung ulang.
   - `dbOrderRepository.saveOrder` & `orderService.updateOrder` mempertahankan immutability `serviceRequirementsSnapshot`, `costSnapshot`, `biayaCetakSkp`/`accIdAmount` historis (`readHistoricalAccIdSnapshot`), dan invoice `CANCELLED`.
   - Komponen `cetak-skp` (`ADM-04`/`ADM-05`, Tahunan/5 Tahunan) tetap terpisah dari `mutasi-cetak-skp` (`MK-12`, Mutasi Keluar).

---

## 6. Investigasi Tiga Test Finansial

Bukti langsung dari perbandingan kode aktif vs `git show HEAD` (`2e469d6`):

| Suite & Lokasi Gagal | Perilaku Test vs Realitas Kode | Klasifikasi Forensik Independen |
|---|---|---|
| `tests/batch4-cashback-profit-laba-rugi-integrity.test.ts` (`L296`: `expected 'PAID', actual 'COMPLETED'`; `L458`: `'Paid cashback must stay in active pending list'`) | `server/src/services/financeService.ts:2455,2481-2485` (`payoutCashback`) mengeset `updates.cashbackCompletionStatus = "COMPLETED"` (+ `cashbackCompletedAt`, `isSettledForHistory = true`) langsung ketika `pType === "KOMISI"` atau `newRemainingRefund === 0`. Pembuktian `git show HEAD:server/src/services/financeService.ts` mengonfirmasi logika ini **sudah identik di `HEAD` `2e469d6`**. | **Pre-existing behavior + Test contract usang** *(bukan regresi Phase 2K)*. |
| `tests/phase-b2-4-output-safety-profit-adoption.test.ts` (15/16 PASS; gagal `Profit-8` di `L393`: `ApiError 409 CASHBACK_ALREADY_COMPLETED`) | Subtest `Profit-8` melakukan `payoutCashback(..., "KOMISI")` lalu langsung memanggil `voidCashbackPayout`. Karena `payoutCashback` sejak `HEAD` menandai status `"COMPLETED"`, guard `voidCashbackPayout` (`financeService.ts:3196-3201`) menolak void dengan `409 CASHBACK_ALREADY_COMPLETED`. | **Pre-existing behavior + Test contract usang** *(penyebab akar identik dengan `batch4`, bukan regresi Phase 2K)*. |
| `tests/phase-b2-financial-logic.test.ts` (14/15 PASS; gagal `Scenario 3` di `L192`: `expected 'Lunas', actual 'Kelebihan Bayar'`) | `derivePaymentStatus()` (`src/domain/finance/types.ts:311-316`) mengembalikan `"Kelebihan Bayar"` bila `terbayar > totalTagihan`. Pembuktian `git show HEAD:src/domain/finance/types.ts` mengonfirmasi fungsi ini **sudah identik di `HEAD` `2e469d6`**. | **Pre-existing behavior + Test contract usang** *(bukan regresi Phase 2K)*. |

*(Seluruh assertion ketiga test tersebut dipertahankan tanpa perubahan sesuai aturan read-only Phase 2L dan larangan menyamakan `'PAID'`/`'COMPLETED'` maupun `'Kelebihan Bayar'`/`'Lunas'` tanpa keputusan bisnis).*

---

## 7. Status Tabel SQL Legacy

Audit `Select-String` di seluruh `server/src/`, `src/`, `scripts/`:

| Tabel Legacy | Jumlah Baris OPDB | Referensi Tersisa di Codebase | Active Operational Read/Write? | Rekomendasi |
|---|---|---|---|---|
| `biaya_layanan` | `7` | `schema.ts:505` (DDL `CREATE TABLE IF NOT EXISTS`), `seed.ts:384-410` (empty-DB compatibility seed), `transactionResetService.ts:64`, `dbSystemSettingsRepository.ts:989` (read-only count diagnostics), test & migrasi opsional | **0 (Tidak ada)** | **ARCHIVE / DROP CANDIDATE (Fase Terpisah + Approval Eksplisit)**. |
| `harga_dasar_samsat` | `12` | `schema.ts:530` (DDL), `seed.ts:321-350` (empty-DB compatibility seed), `transactionResetService.ts:69`, `dbSystemSettingsRepository.ts:989` (read-only diagnostics), test & migrasi opsional | **0 (Tidak ada)** | **ARCHIVE / DROP CANDIDATE (Fase Terpisah + Approval Eksplisit)**. |
| `aturan_estimasi` | `7` | `schema.ts:544` (DDL), `seed.ts:355-379` (empty-DB compatibility seed), `transactionResetService.ts:65`, `dbSystemSettingsRepository.ts:989` (read-only diagnostics), test & migrasi opsional | **0 (Tidak ada)** | **ARCHIVE / DROP CANDIDATE (Fase Terpisah + Approval Eksplisit)**. |

*Catatan DDL terkait*: `schema.ts:2029-2046` masih membuat kolom opsional `samsat_offices.id_biaya_layanan` untuk kompatibilitas skema lama -> **RETAIN sementara** sampai tabel `biaya_layanan` di-archive/drop resmi.

---

## 8. Audit Hardcode Residual

Hasil scan lintas `src/` dan `server/src/` tanpa menghapus apa pun:

| Klasifikasi | Lokasi & Nilai Residual | Penjelasan Audit |
|---|---|---|
| **KEEP** | `crypto.ts`, `rateLimiter.ts`, `securityHeaders.ts`, `canonicalProfitEngine.ts`, `ALLOWED_ROUNDING_MULTIPLES`, `FIXED_ROUNDING_INCREMENT = 1000`, `ESTIMATION_NUMERIC_BOUNDS`, `HargaDasarSamsat.tsx:1961`, `WilayahSamsatManager.tsx:1004`, `MetodePembayaranMaster.tsx:623,766` (hint UI `placeholder`), `financeFormatters.tsx:350` (JSDoc) | Konstanta keamanan, validasi, invarian akuntansi/formula, atau sekadar placeholder/komentar non-eksekusi. |
| **SSOT** | - `FinanceAddPage.tsx:337,569` (fallback sinkron sebelum sync; sudah ditangani `useEffect` saat `hasSettingsSynced`)<br>- `dbOrderRepository.ts:380,423` (kolom SQL `samsat_asal` nullable saat kosong meski JSON memakai `default_samsat_wilayah`)<br>- `DetailOrderPrintDialog.tsx:37` & `OrderHistoryDocumentDialog.tsx:41` (`resolveInvoiceBillingProfile()` tanpa mengirim `paymentMethods` dari `usePaymentMethods()`)<br>- `MasterDataContent.tsx:425-428` (`wilayahOpts` pilihan kota alamat karyawan) | Consumer sudah/hampir SSOT sepenuhnya; bagian minor di atas aman diselaraskan penuh ke `wilayah_administratif` / `usePaymentMethods` / `getSsotDefaultSamsatWilayah()` pada fase polish ringan tanpa risiko 7 area inti. |
| **PENDING** | - `LEGACY_PENDING_BILLING_PROFILE` (`systemSettingsStore.ts:117-127`, `BCA 7175095764 a/n ANISA SUSANTI` vs `BCA 772-019-2831`)<br>- `SERVICE_STANDARD_BASELINES` / `UNCONFIGURED_FALLBACK` (`250k/200k/50k`, `publicPricingEstimator.ts`, `pricingStore.ts`, `dbPricingRepository.ts`, `serviceRegistry.ts`)<br>- Default `estimationEngine.ts` & `formulaBuilder.ts` (`0.48`, `12`, `0.6*1.2`, `0.4*1.2`, `+5/+1/+2/+1`) ketika regional rule belum `APPROVED`<br>- `public_pricing_policy`, `transaction_default_policy`, 28 item `biaya_dasar_r2 = NULL`, 3 item `mutasi-tes*`<br>- `MessengerSamsatView.tsx:89,334,756` (preset `"⚡ Segera (< 30 Menit)"` = `15` menit)<br>- `dbFinanceRepository` / `labaRugiCanonical` fallback karantina `INV-1026-080` & `employeeService`/`userService`/`adminProvisioningService` dev password fallback `"admin123"`<br>- Legacy import Excel fallbacks di `financeStore.ts` (`"BCA"`, `1500000`, `"081200000000"`) | Sengaja ditahan sebagai `PENDING_APPROVAL` atau jaring pengaman kompatibilitas sampai SPV mengesahkan konfigurasi via `Settings → Konfigurasi SSOT` atau test/import contract dimigrasikan. |
| **REMOVE (Kandidat Fase Pasca-Approval)** | - `mutasi-tes`, `mutasi-tes2`, `mutasi-tes-2` di OPDB `samsat_pricing` (menunggu izin penghapusan bisnis)<br>- Guard fallback ID lama `INV-1026-080` setelah OPDB terbackfill kolom `is_quarantined`<br>- Fallback `"250k/50k"` di `publicPricingEstimator.ts` & `LEGACY_PENDING_BILLING_PROFILE` **setelah** seluruh kebijakan terkait berstatus `APPROVED` + data lengkap. | Tidak dihapus sebelum prasyarat approval SPV terpenuhi. |

---

## 9. Hasil Verifikasi (`typecheck`, `build`, & Isolated Tests)

Seluruh pengecekan dijalankan bersih pada kondisi kode final saat ini:

| Pemeriksaan | Perintah & Scope | Hasil | Rincian Akurat |
|---|---|---|---|
| **Typecheck** | `npm run typecheck` (`tsc --noEmit && tsc -p server/tsconfig.json --noEmit`) | **PASS** (exit `0`) | **0 error** frontend & backend. |
| **Production Build** | `npm run build` (`vite build && node scripts/build-server.mjs`) | **PASS** (exit `0`) | Vite build `4175 modules` (15.15s) + `dist-server/server.mjs` `2.0mb` (142ms). |
| **Batch L1 (17 Suite)** | `node scripts/run-test-isolated.cjs` mencakup `fase2k`, `fase2i`, `fase2h`, `fase2g`, `fase2c`, `buat-order-ui-redirect-regression`, `estimation-extended`, `estimation-r2-annual`, `estimation-r4-annual`, `general-estimation-unified-r2-r4`, `formula-builder-and-calculation-integrity`, `public-api`, `public-pricing-sync`, `tarif-standar-and-settings-integrity`, `biaya-layanan-general-rules-estimation`, `buat-order-unified-pkb-opsen`, `startup-and-admin-provisioning-hardening` | **17/17 PASS** (exit `0`, 127.58s) | **100% lulus**: 7 Area Inti, Formula AST, Public API, Settings SSOT, Startup Hardening, UI Redirect Contract. |
| **Batch L2 (15 Suite)** | `node scripts/run-test-isolated.cjs` mencakup `canonical-pnl-reconciliation`, `batch2-order-invoice-cogs-profit-integrity`, `phase4b-a-payment-profit-integrity`, `phase4b-b-biaya-lainnya-integrity`, `phase4b-batch1-financial-integrity`, `phase4b-batch2b-kas-messenger-kantor`, `phase4b-batch2b-stepC-payment-lifecycle`, `phase4b-batch2b-stepD-startup-backfill-safety`, `phase4b-batch2c-invoice-ssot-rbac`, `phase-d-downstream-integration`, `phase-d-fix-messenger-and-cost-integrity`, `order-workflow`, serta 3 suite investigasi (`batch4-cashback-profit-laba-rugi-integrity`, `phase-b2-4-output-safety-profit-adoption`, `phase-b2-financial-logic`) | **12/15 PASS** (exit `1`, 72.19s) | **12 suite inti lulus 100%** (Profit/COGS, Finance lifecycle, Historical snapshot, Operational flow, Phase 4B); **3 gagal pre-existing** sesuai Investigasi §6 (`batch4`, `phase-b2-4` 1/16 subtest `Profit-8`, `phase-b2-financial-logic` 1/15 subtest `Scenario 3`). |
| **Suite Tidak Dijalankan** | **207 file `*.test.ts` lain** dari total **239 file** di `tests/` (antara lain `master-data-hardening`, `phase2-security-hardening`, `phase4b-batch2b-payment-methods-e2e`, `phase4b-batch2b-stepB-payment-identity`, serta suite modul UI/auth/RBAC non-SSOT lain) | **Not Executed in Phase 2L** | Sebagian sudah diverifikasi pada fase 2I/2K sebelumnya (`fase2d`, `fase2e`, `fase2f`, `pricing-samsat-architecture`, `backend-erd-consolidation`, `messenger-samsat-estimation-component-sync`, `ux-estimate-invoice-customer-communication`, `buat-order-r4-estimation`, `buat-order-r2-estimation`). |

---

## 10. Verifikasi Hash OPDB & Staging (Pre-Audit vs Post-Audit)

Pengukuran SHA-256 pada awal preflight dan tepat sebelum penyusunan laporan akhir identik 100% byte-for-byte:

| File | SHA-256 Pre-Audit & Post-Audit | Status |
|---|---|---|
| `server/data/database.sqlite` | `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` | **IDENTIK (0 mutasi)** |
| `server/data/database.sqlite-shm` | `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1` | **IDENTIK (0 mutasi)** |
| `server/data/database.sqlite-wal` | `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3` | **IDENTIK (0 mutasi)** |
| `server/data/staging_database.sqlite` | *(Tidak ada di workspace — `Test-Path = False`)* | **Tidak berubah / tidak dibuat** |

---

## 11. Audit Checklist (Definition of Done Phase 2L)

- [x] Tidak ada duplikasi sumber konfigurasi aktif (`system_settings` + `samsat_regional_tax_rules` + `service_standard_pricing` + `samsat_pricing` menjadi SSOT tunggal).
- [x] Tidak ada duplikasi calculation path transaksi (`calculateEstimation` / `evaluateFormulaSpec` / `resolveCanonicalInvoiceProfitAndHold` / `resolveCanonicalSamsatCogs`).
- [x] Seluruh consumer aktif menggunakan sumber canonical (3 catatan polish minor teridentifikasi non-blocking di §3 & §8).
- [x] Status konfigurasi `PENDING_APPROVAL` dan `UNCONFIGURED` dihormati tanpa mengubah nominal bisnis sepihak.
- [x] Historical snapshots (`ORD-1126-001`, `INV-1126-001`, `biayaCetakSkp`, invoice `CANCELLED`) tetap utuh dan tidak dihitung ulang.
- [x] Tujuh area inti tetap utuh dan terverifikasi penuh (`mutasi-tes` dipisahkan tegas dari 18 item kanonik Mutasi Keluar).
- [x] OPDB dan Staging tidak berubah (SHA-256 terverifikasi identik).

---

## 12. Rekomendasi Fase Berikutnya

1. **Bootstrap & Governance Approval SPV (`Settings → Konfigurasi SSOT`)**: Jalankan startup server resmi (`npm run start` atau mekanisme bootstrap berotorisasi OPDB) agar tabel `system_settings`, `samsat_regional_tax_rules`, dan `service_standard_pricing` termaterialisasi di OPDB, lalu SPV meninjau serta meng-`APPROVED`-kan seluruh konfigurasi bisnis tertunda (rekening & profil perusahaan, baseline 8 layanan, 28 tarif R2 NULL, hapus/arsip 3 `mutasi-tes*`, kebijakan `public_pricing_policy`, `transaction_default_policy`, dan aturan wilayah provinsi).
2. **Batch Pembersihan Legacy Terotorisasi (Pasca-Approval)**: Setelah approval bisnis selesai dan diverifikasi di Staging, jadwalkan fase terpisah untuk:
   - Sinkronisasi keputusan produk pada 3 test finansial lama (`batch4`, `phase-b2-4` `Profit-8`, `phase-b2-financial-logic` `Scenario 3`),
   - Pengarsipan/DROP terencana 3 tabel legacy (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`) + penghapusan fallback pending (`LEGACY_PENDING_BILLING_PROFILE`, fallback `250k/50k`, guard ID `INV-1026-080` setelah backfill `is_quarantined`), serta
   - Polish minor (`DetailOrderPrintDialog` & `OrderHistoryDocumentDialog` mengirim `paymentMethods`, `dbOrderRepository.saveOrder` `samsat_asal` fallback).
