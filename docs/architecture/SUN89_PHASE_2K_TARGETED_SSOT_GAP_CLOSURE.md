# SUN89 BIRO JASA — PHASE 2K: TARGETED SSOT GAP CLOSURE & CANONICAL PROFIT/COGS CONSOLIDATION

**Tanggal Laporan:** 2026-12-01  
**Branch / Baseline Commit:** `main` @ `2e469d6 update`  
**Audit Acuan:** [SUN89_PHASE_2J_INDEPENDENT_POST_IMPLEMENTATION_AUDIT.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/architecture/SUN89_PHASE_2J_INDEPENDENT_POST_IMPLEMENTATION_AUDIT.md)  
**Test Suite Phase 2K:** [fase2k-ssot-gap-closure-and-profit-consolidation.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/fase2k-ssot-gap-closure-and-profit-consolidation.test.ts)

---

## 1. Executive Summary

Phase 2K menutup seluruh temuan P0 dan P1 dari audit independen Phase 2J tanpa mengubah OPDB (`server/data/database.sqlite`), tanpa menyentuh atau membuat database Staging, tanpa menghapus tabel SQL legacy, dan tanpa membuat hardcode aturan bisnis atau jalur kalkulasi/write duplikat.

Ringkasan perubahan yang telah terverifikasi:
1. **P0 Regional Rule & Formula AST (`estimationEngine.ts`, `formulaBuilder.ts`)**:
   - `BUILTIN_RULE_HANDLERS.OPSEN_PKB` kini mengevaluasi `approvedRule.opsenPkbMultiplier` (`APPROVED`) terlebih dahulu sebelum mengembalikan `0` untuk `"Tahunan"` dan `"5 Tahunan"`.
   - `a1.statusBbnBerbayar` memprioritaskan pilihan eksplisit transaksi (`ctx.isFreeBbnExplicit === true`) sebelum default regional `approvedRule.isBbn2ExemptDefault`.
   - `a1.faktorWilayahPkbBaru` pada pass evaluasi AST menerapkan pembulatan bertahap `Math.ceil((lhs * splitRatio) / 1000) * 1000 * pkbBaruMultiplier` yang identik hingga rupiah tepat dengan `PKB_BARU_BBN_MUTASI` di `estimationEngine.ts`.
2. **P0 Consumer Wiring `public_pricing_policy` & `transaction_default_policy`**:
   - Seluruh 5 flag `public_pricing_policy` dan 2 flag `transaction_default_policy` terpasang pada `systemSettingsStore.ts`, `publicPricingEstimator.ts`, `publicController.ts`, `BuatOrder.tsx`, dan `src/domain/pricing/types.ts` / `src/domain/order/types.ts`, dengan gate ketat `approvalStatus === "APPROVED"`.
   - Public API `GET /api/v1/public/pricing` mengekspos `isUnconfigured`, `baselineSource`, `policyStatus`, serta `estimasiOpsenPkb` saat opsen dipisah; `POST /api/v1/public/orders` mengembalikan `HTTP 422 UNCONFIGURED_TARIFF` ketika `isUnconfigured === true` (saat policy `allowUnconfiguredFallback === false` bertatus `APPROVED`).
3. **P1 Settings SSOT UI & Residual SSOT Consumers**:
   - `SystemSsotSettingsPanel.tsx` kini menyediakan editor lengkap tervalidasi untuk `isBbn2ExemptDefault`, `roundUpPartialMonth`, `swdklljBbnFeeSplit`, serta panel Draft vs Approve untuk `public_pricing_policy` dan `transaction_default_policy`.
   - `FormulaEditorModal.tsx`, `BiayaLayanan.tsx`, `CalculationExplanationModal.tsx`, `BuatOrder.tsx`, `MasterDataContent.tsx`, `OrderTracking.tsx`, `pricingReference.ts`, `FinanceAddPage.tsx`, `KwitansiA5Dialog.tsx`, dan `VoucherRefundDialog.tsx` telah diselaraskan dengan helper SSOT dan label `PENDING APPROVAL SSOT`.
4. **P1 Konsolidasi Profit & COGS Kanonik**:
   - `dbFinanceRepository.updateInvoice` dan `financeStore.addInvoice` / `financeStore.updateInvoice` kini memanggil `resolveCanonicalInvoiceProfitAndHold(...)`, sementara `calculateInvoiceProfitMetrics` di `src/domain/finance/types.ts` dipertahankan utuh untuk badge defisit UI (`phase-b2-4`).
5. **P1 Audit & Penyelesaian `tests/buat-order-ui-redirect-regression.test.ts`**:
   - Diverifikasi bahwa tombol `"Detail Penjelasan Hitungan"`, dropdown `ProgramSamsat`, dan tombol level-section `"Penjelasan Rumus"` telah dipensiunkan dengan pengganti aktif `effectiveOrderProgramSamsat`, banner `"Durasi Keterlambatan:"`, badge `"Template R4 Tahunan"` / `"Template R2 Tahunan"`, dan trigger per-item `handleOpenExplanation(...)` yang membuka `<CalculationExplanationModal>`. Kontrak uji pada `tests/buat-order-ui-redirect-regression.test.ts` diselaraskan ke komponen pengganti aktual.

---

## 2. Verifikasi Integritas OPDB & Lingkungan

Pengukuran hash SHA-256 sebelum dan sesudah seluruh edit, `npm run build`, serta seluruh batch eksekusi `node scripts/run-test-isolated.cjs` menunjukkan nilai identik byte-for-byte:

| Berkas | SHA-256 (Preflight & Post-Verification) | Status |
| :--- | :--- | :--- |
| `server/data/database.sqlite` | `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` | Identik (Read-Only) |
| `server/data/database.sqlite-shm` | `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1` | Identik (Read-Only) |
| `server/data/database.sqlite-wal` | `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3` | Identik (Read-Only) |
| `server/data/staging_database.sqlite` | *(Tidak ada)* | Tidak dibuat / tidak diubah |

Seluruh perubahan tetap berada di working tree tanpa eksekusi `git add`, `commit`, `push`, `reset`, `stash`, `checkout`, `clean`, atau `revert`.

---

## 3. P0 — Perbaikan Regional Rule & Parity Formula AST

### 3.1 `OPSEN_PKB` Tahunan / 5 Tahunan (`src/domain/estimation/estimationEngine.ts`)
- Pada `BUILTIN_RULE_HANDLERS.OPSEN_PKB`, pengecekan `approvedRule.opsenPkbMultiplier` (`approvalStatus === "APPROVED"`) ditempatkan sebelum guard `serviceType === "Tahunan" || serviceType === "5 Tahunan"`.
- Saat aturan regional masih `PENDING_APPROVAL` atau tidak tersedia, layanan `"Tahunan"` dan `"5 Tahunan"` tetap mengevaluasi `OPSEN_PKB = 0`. Saat `APPROVED` (mis. `opsenPkbMultiplier = 0.66` pada `pkbDasar = 1.000.000`), komponen `opsen-pkb` mengevaluasi `Rp 660.000`.
- Catatan arsitektural: bila template di DB memiliki konfigurasi eksplisit `generalCostComponents` (`opsenPkb` mode `percentage_pkb`/`percentage_njkb`/`fixed` atau `isActive: false`) maupun `customFormula`, jalur konfigurasi eksplisit template tetap dihormati sebelum fallback ke `BUILTIN_RULE_HANDLERS.OPSEN_PKB`.

### 3.2 Precedence `a1.statusBbnBerbayar` (`estimationEngine.ts` & `formulaBuilder.ts`)
- `FormulaEvalRuntimeContext` menambah properti `isFreeBbnExplicit?: boolean`.
- Baik `estimationEngine.ts` (`OPSEN_BBNKB` & `buildBaseFormulaCtx`) maupun `formulaBuilder.ts` (`a1.statusBbnBerbayar`) mengevaluasi pilihan transaksi eksplisit (`ctx.isFreeBbnExplicit === true` -> `!ctx.isFreeBbn`) sebelum membaca default wilayah `approvedRule.isBbn2ExemptDefault` saat status `APPROVED`.

### 3.3 Stepped Rounding `a1.faktorWilayahPkbBaru` (`src/domain/estimation/formulaBuilder.ts`)
- Saat operator perkalian `evaluateFormulaSpec` Pass 1 mengalikan operand kiri dengan variable `a1.faktorWilayahPkbBaru`, handler menerapkan dua tahap pembulatan ke atas kelipatan `Rp 1.000` (`Math.ceil((lhs * pkbSplitRatio) / 1000) * 1000` kemudian dikalikan `pkbBaruMultiplier` dan dibulatkan kelipatan `Rp 1.000`), menyamai `BUILTIN_RULE_HANDLERS.PKB_BARU_BBN_MUTASI` (`pkbDasar = 2.001.000`, `pkbSplitRatio = 0.6`, `pkbBaruMultiplier = 1.2` menghasilkan `Rp 1.442.000` pada kedua jalur).

---

## 4. P0 — Consumer Wiring `public_pricing_policy` & `transaction_default_policy`

| Komponen | Perubahan yang Diimplementasikan | Gating & Perilaku |
| :--- | :--- | :--- |
| `src/app/data/systemSettingsStore.ts` | Export `DEFAULT_FALLBACK_OPERATIONAL`; dukung pencocokan `kodeProvinsi` di `getApprovedRegionalRule`; tambah `getPolicySetting<T>()`, `getPublicPricingPolicy()`, `getTransactionDefaultPolicy()` | Mengembalikan nilai policy hanya jika `approvalStatus === "APPROVED"` & `configured !== false` |
| `server/src/utils/publicPricingEstimator.ts` | Wiring penuh 5 flag `public_pricing_policy` (`roundingPlacementPolicy`, `includeOpsenInPkb`, `disableSwdklljWhenOpsenDisabled`, `allowUnconfiguredFallback`, support `"Antar Saja"` / `"Jemput Saja"`) dan 2 flag `transaction_default_policy` (`freeBbnLocked`, `defaultProgramSamsat`) | Saat `PENDING_APPROVAL`, mempertahankan kompatibilitas legacy publik sepenuhnya |
| `server/src/controllers/publicController.ts` | Tambah `resolvePublicDeliveryMethod()`, ekspos `isUnconfigured`, `baselineSource`, `policyStatus`, `estimasiOpsenPkb` pada `GET /api/v1/public/pricing`; tolak order `422 UNCONFIGURED_TARIFF` di `POST /api/v1/public/orders` saat `publicPricing.isUnconfigured === true` | Hanya aktif sesuai `approvalStatus === "APPROVED"` |
| `src/domain/pricing/types.ts` & `src/domain/order/types.ts` | Tambah `"Antar Saja" \| "Jemput Saja"` ke tipe `metodeLayanan` pada `OrderCostSnapshot` dan `OperationalOrder` | Menghilangkan ketidakcocokan tipe TypeScript antara estimasi publik & domain order |
| `src/app/components/BuatOrder.tsx` | Wiring `DEFAULT_FALLBACK_OPERATIONAL`, `getTransactionDefaultPolicy()` (`effectiveOrderProgramSamsat`, `resolveOrderDefaultFreeBbn`), `kodeProvinsi` pada keempat `getApprovedRegionalRule`, `njkbInput` di `applyGeneralVariablesToBranch`, serta passing `wilayahName` & `approvedRegionalRule` ke `<CalculationExplanationModal>` | Konsisten antara tab R4/R2/Ext, general cost rules, dan penjelasan rumus |

---

## 5. P1 — Settings SSOT UI & Consumer Tersisa

- **`src/app/components/settings/SystemSsotSettingsPanel.tsx`**: Menambahkan input `isBbn2ExemptDefault`, checkbox `roundUpPartialMonth`, dan input integer tervalidasi `swdklljBbnFeeSplit` (`-10` s.d. `10`), plus editor Draft & Approve untuk `public_pricing_policy` (ke-5 flag) dan `transaction_default_policy` (`freeBbnLocked`, `defaultProgramSamsat`).
- **`src/app/components/estimation/FormulaEditorModal.tsx` & `BiayaLayanan.tsx`**: Menyertakan `approvedRegionalRule`, `approvedRegionalRuleByVehicle`, `isFreeBbnExplicit: true`, `graceDays`, `roundUpPartialMonth`, dan `operationalDefaults.defaultSamsatWilayah` pada simulasi live dan formula editor.
- **`src/app/components/MasterDataContent.tsx`, `OrderTracking.tsx`, `src/app/data/pricingReference.ts`**: Mengganti fallback hardcoded `"Jakarta Timur"` / `"samsat-jakarta-timur"` menjadi pembacaan SSOT `useSystemSettings()` / `systemSettingsStore.getOperationalDefaults()`.
- **`src/app/components/estimation/CalculationExplanationModal.tsx`**: Menambah props opsional `wilayahName` & `approvedRegionalRule` serta menghilangkan label statis `"DKI Jakarta"` (`"Tarif Pokok Wilayah 100%"`).
- **`src/app/components/KwitansiA5Dialog.tsx` & `VoucherRefundDialog.tsx`**: Menampilkan peringatan `Profil Bisnis: PENDING APPROVAL SSOT` saat `billingProfile.isPendingApproval === true`.
- **`src/app/components/FinanceAddPage.tsx`**: Menambahkan hidrasi asinkron draft baru saat `hasSettingsSynced`, menghapus cabang khusus `"Jakarta Timur" ? "DKI Jakarta" : ""`, dan mengganti cek literal prefix plat `"B"` dengan `operationalDefaults.defaultPlatePrefix`.

---

## 6. P1 — Konsolidasi Canonical Profit & COGS

- **`server/src/repositories/dbFinanceRepository.ts` (`updateInvoice`)**: Logika duplikat inline (`alpha`, `matchedCOGS`, `isAnomaly`, `isUpdateCostHoldPending`, `maxProfit`) diganti panggilan tunggal `resolveCanonicalInvoiceProfitAndHold(...)`.
- **`src/app/data/financeStore.ts` (`addInvoice` & `updateInvoice`)**: Perhitungan profit inline dan penyetelan `grossServiceMargin` ke `profit` disatukan melalui `resolveCanonicalInvoiceProfitAndHold(...)` sambil mempertahankan `HOLD_COST_PENDING`, `HOLD_ANOMALY`, status `CANCELLED`, dan pembatasan profit historis.
- **`src/domain/finance/types.ts` (`calculateInvoiceProfitMetrics`)**: Sengaja dipertahankan tetap utuh karena menghitung gross service margin tak-terproporsi dengan preservasi nilai defisit negatif untuk indikator UI dan diuji langsung oleh `tests/phase-b2-4-output-safety-profit-adoption.test.ts` (`Profit-1` s.d. `Profit-5`).

---

## 7. P1 — Penyelesaian `tests/buat-order-ui-redirect-regression.test.ts`

Audit kode pada `src/app/components/BuatOrder.tsx` memastikan:
1. Tombol `"Detail Penjelasan Hitungan"`, select `ProgramSamsat` pada UI order, dan tombol `"Penjelasan Rumus"` di level section telah sengaja dipensiunkan sejak Fase 2C–2E.
2. Mekanisme aktif yang menggantikannya tetap utuh: resolver `effectiveOrderProgramSamsat`, banner `"Durasi Keterlambatan:"`, badge `"Template R4 Tahunan"` dan `"Template R2 Tahunan"`, serta 16 titik pemicu `handleOpenExplanation(...)` yang membuka `<CalculationExplanationModal>`.
3. Test 1 pada `tests/buat-order-ui-redirect-regression.test.ts` diperbarui untuk memverifikasi ketiadaan tombol `"Detail Penjelasan Hitungan"` sekaligus memverifikasi keberadaan elemen pengganti resminya (`effectiveOrderProgramSamsat`, `handleOpenExplanation(`, `<CalculationExplanationModal`, `"Durasi Keterlambatan:"`, `"Template R4 Tahunan"`, `"Template R2 Tahunan"`).

---

## 8. Tabel Legacy SQL Non-Destructive Status

Sesuai keputusan non-destructive Phase 2G–2K, ketiga tabel legacy SQLite (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`) tetap dipertahankan di schema tanpa `DROP TABLE` dan diverifikasi keberadaannya pada Subtest 4 `fase2k-ssot-gap-closure-and-profit-consolidation.test.ts`.

---

## 9. Hasil Verifikasi (`typecheck`, `build`, & Isolated Test Suites)

Semua verifikasi di bawah ini dijalankan **setelah edit kode terakhir**:

| Check / Batch | Perintah | Hasil | Keterangan |
| :--- | :--- | :--- | :--- |
| Typecheck | `npm run typecheck` | **PASS** (exit `0`) | `tsc --noEmit` + `tsc -p server/tsconfig.json --noEmit` nol error |
| Production Build | `npm run build` | **PASS** (exit `0`) | Vite build (`4175 modules`, 19.53s) + `dist-server/server.mjs` (`2.0mb`, 200ms) |
| Batch A (10 suite Fase 2 & BuatOrder) | `node scripts/run-test-isolated.cjs tests/fase2k-... tests/fase2i-... tests/fase2h-... tests/fase2g-... tests/fase2f-... tests/fase2e-... (x2) tests/fase2d-... tests/fase2c-... tests/buat-order-ui-redirect-regression.test.ts` | **10/10 PASS** | `fase2k` 5/5 pass, `fase2i` 5/5 pass, `buat-order-ui-redirect-regression` 4/4 pass, seluruh suite Fase 2C–2I pass |
| Batch B1 (16 suite Estimasi, Public API, Profit/P&L, Settings, ERD) | `node scripts/run-test-isolated.cjs tests/estimation-* ... tests/batch4-cashback-profit-laba-rugi-integrity.test.ts ...` | **15/16 PASS** | **15 suite PASS 100%** (termasuk `estimation-*`, `general-estimation-*`, `formula-builder-*`, `public-api`, `public-pricing-sync`, `canonical-pnl-reconciliation`, `tarif-standar-and-settings-integrity`, `pricing-samsat-architecture`, `backend-erd-consolidation`, `batch2-order-invoice-cogs-profit-integrity`, `phase4b-a-payment-profit-integrity`). 1 gagal pra-existing: `batch4-cashback-profit-laba-rugi-integrity.test.ts` (`'COMPLETED'` vs `'PAID'` pada alur `cashback-payout`, bukan disentuh Phase 2K) |
| Batch B2 (15 suite Phase 4B, Phase B2/D/E, Biaya Layanan, BuatOrder) | `node scripts/run-test-isolated.cjs tests/phase4b-* ... tests/phase-b2-* ... tests/buat-order-*` | **13/15 PASS** | **13 suite PASS 100%** (`phase4b-b`, `phase4b-batch1`, `phase4b-batch2b-*`, `phase4b-batch2c`, `phase-d-*`, `phase-e-*`, `biaya-layanan-general-rules`, `buat-order-*`). 2 gagal pra-existing: `phase-b2-4-output-safety-profit-adoption.test.ts` (15/16 subtest pass; hanya `Profit-8` gagal karena `CASHBACK_ALREADY_COMPLETED` saat void cashback) dan `phase-b2-financial-logic.test.ts` (14/15 subtest pass; hanya `Scenario 3` status `'Kelebihan Bayar'` vs `'Lunas'`) |

---

## 10. Status Akhir & Open Items

1. **Siap Approval Operasional**: Seluruh mekanisme gating `PENDING_APPROVAL` vs `APPROVED` untuk `public_pricing_policy`, `transaction_default_policy`, dan 10 field `samsat_regional_tax_rules` siap dikelola administrator melalui `Settings → Konfigurasi SSOT` tanpa modifikasi kode lanjutan.
2. **Pre-existing Test Failures di Luar Scope Phase 2K**: 3 suite finansial lama (`batch4-cashback-profit-laba-rugi-integrity`, `phase-b2-4` subtest `Profit-8`, dan `phase-b2-financial-logic` subtest `Scenario 3`) memperlihatkan inkonsistensi ekspektasi test lama terhadap perubahan status cashback `'COMPLETED'` dan status pembayaran `'Kelebihan Bayar'` dari fase sebelum Phase 2K, dan direkomendasikan ditangani terpisah bila tim QA menyinkronkan test-test historis tersebut.
