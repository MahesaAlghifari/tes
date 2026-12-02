# SUN89 PHASE 2S-A — OPSEN & NJKB SSOT IMPLEMENTATION REPORT

**Tanggal:** 2026-12-02  
**Fase:** Phase 2S-A (Implementasi Addendum Phase 2S berdasarkan `docs/architecture/SUN89_PHASE_2S_OPSEN_NJKB_UI_AND_SSOT.md`)  
**Status OPDB:** UTUH & TIDAK TERSENTUH (`SHA-256: B489A274ABB0CDE818C9D3D23AA5B04321303909C93AE7D56A03AD534B9E281D`, `6,688,768` bytes, `WAL_LEN=0`, `STAGING_COUNT=0`)

---

## 1. Keputusan Pemilik Sistem yang Diimplementasikan

Keempat keputusan pemilik yang disetujui pada Phase 2S-A telah diimplementasikan secara penuh dengan prinsip **Single Source of Truth (SSOT)**:

1. **A1 (`BiayaLayanan` -> Parameter Rumus) & `samsat_regional_tax_rules`**:
   - Persentase Opsen PKB dan Persentase Opsen BBNKB disimpan terpusat di tabel `samsat_regional_tax_rules` (`opsen_pkb_multiplier` dan kolom aditif baru `opsen_bbnkb_multiplier`).
   - UI `A1. Parameter Rumus` pada [`WorkspaceCategoryAPanel`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/estimation/WorkspaceCategoryPanels.tsx) dan [`BiayaLayanan.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/BiayaLayanan.tsx) berfungsi sebagai antarmuka pengelolaan aturan wilayah tersebut (`PUT /api/settings/ssot/regional-rules/:id`) tanpa menduplikasi field persentase ke `estimation_templates`.
   - Aturan yang belum disetujui tetap `PENDING_APPROVAL` dan menampilkan status `Belum Dikonfigurasi` serta catatan konflik (`conflict_notes`), tanpa menetapkan nilai default persentase baru secara diam-diam.

2. **Aturan Kalkulasi Opsen BBNKB**:
   - **Total Opsen BBNKB = Rp0 jika transaksi tidak memiliki BBNKB Pokok** (berlaku pada `Tahunan`, `5 Tahunan`, transaksi dengan `freeBbn = true`, maupun BBN/Mutasi dengan `BBN_POKOK = 0`), meskipun pengguna mengisi nilai NJKB > 0.
   - Jika `BBNKB Pokok > 0` dan terdapat aturan regional berstatus `APPROVED` dengan `opsenBbnkbMultiplier != null` (atau konfigurasi persentase/rumus yang sah), `OPSEN_BBNKB` menghitung `ceil((bbnPokok * opsenBbnkbMultiplier) / 1000) * 1000` dengan nol double-counting.

3. **Tab B (`NJKB Kendaraan (Rp)`) sebagai Input Per Kendaraan / Per Order**:
   - `NJKB Kendaraan (Rp)` ditambahkan ke **Tab B (`Input Buat Order`)** melalui [`TAB_B_NJKB_INPUT_DEF`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/generalRulesHelpers.ts) dan `ServiceFeeInputVisibilityConfig.njkbShowInForm` (bukan A3 Master Nominal global).
   - [`BuatOrder.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/BuatOrder.tsx), [`WorkspaceSimulationPanel.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/estimation/WorkspaceSimulationPanel.tsx), [`orderStore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/orderStore.ts), dan [`orderService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/orderService.ts) membaca, mengisolasi, serta mempersistensikan `njkb` per order (`orders.data_json.njkb` & `costSnapshot.njkb`) dengan akurasi integer Rupiah penuh tanpa fallback global A3.

4. **Public Estimator Pemisahan Opsen PKB & Opsen BBNKB**:
   - [`publicPricingEstimator.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/publicPricingEstimator.ts) dan [`publicController.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/publicController.ts) memisahkan `estimasiOpsenPkb` dan `estimasiOpsenBbnkb` dari `estimasiPkbPokok` (default `effectiveIncludeOpsenInPkb = false`), menerima parameter opsional `njkb` pada `GET /api/v1/public/pricing` maupun `POST /api/v1/public/orders`, dan menjaga `totalBiayaSamsat` serta `totalEstimasiAwal` tetap konsisten dengan seluruh komponen yang ditampilkan.

---

## 2. Daftar File yang Diubah / Ditambahkan

### A. Schema, Migrasi & Backend SSOT
1. [`server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts) — Migrasi sekuensial idempoten (`plan`, `up`, `rollback`) untuk menambahkan kolom nullable `opsen_bbnkb_multiplier REAL DEFAULT NULL` pada `samsat_regional_tax_rules` tanpa mengubah nilai historis atau status persetujuan (diverifikasi **hanya pada disposable isolated test DB**, tidak dijalankan pada OPDB/Staging).
2. [`server/src/repositories/dbSystemSettingsRepository.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbSystemSettingsRepository.ts) — Pembaruan DDL, `hasColumn` alter aditif, seed nullable, row mapper, dan `upsertRegionalRule` untuk `opsen_bbnkb_multiplier` / `opsenBbnkbMultiplier`.
3. [`server/src/controllers/systemSettingsController.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/systemSettingsController.ts) — Dukungan `opsenBbnkbMultiplier` pada `updateRegionalTaxRule` serta validasi rentang `[0, 1]` (`0%..100%`) untuk `opsenPkbMultiplier` & `opsenBbnkbMultiplier`.
4. [`server/src/services/estimationService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/estimationService.ts) — Read-only hydration `opsen-pkb` dan `opsen-bbnkb` pada template `Tahunan` / `5 Tahunan` tanpa menulis ke OPDB.
5. [`server/src/services/orderService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/orderService.ts) — Propagasi top-level `njkb` dari payload create order / `costSnapshot.njkb` saat menyimpan `OperationalOrder`.
6. [`server/src/utils/publicPricingEstimator.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/publicPricingEstimator.ts) & [`server/src/controllers/publicController.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/publicController.ts) — Pemisahan `estimasiOpsenPkb` & `estimasiOpsenBbnkb`, input per-transaksi `njkb`, dan persistensi `opsenPkb`, `opsenBbnkb`, serta `njkb` pada `POST /api/v1/public/orders`.

### B. Domain Engine & Helpers
7. [`src/domain/estimation/types.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/types.ts) — Tambahan `opsenBbnkbMultiplier` pada `RegionalTaxRuleConfig` dan `njkbShowInForm` pada `ServiceFeeInputVisibilityConfig`.
8. [`src/domain/pricing/types.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/pricing/types.ts) — Tambahan `njkb?: number` pada `OrderCostSnapshot`.
9. [`src/domain/estimation/estimationEngine.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/estimationEngine.ts) — Implementasi aturan `BBN_POKOK == 0 => OPSEN_BBNKB = 0`, evaluasi `opsenBbnkbMultiplier` regional `APPROVED`, dan helper `resolveTransactionBbnPokok`.
10. [`src/domain/estimation/formulaBuilder.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/formulaBuilder.ts) — Operand baru `a1.faktorWilayahOpsenBbnkb` pada Section `A1` dan pemeliharaan `b2.njkbInput`.
11. [`src/domain/order/generalCostVariables.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/order/generalCostVariables.ts) — Ekstraksi `opsenBbnkbAmount` terpisah pada `extractEnginePkbAndOpsenFromEstimation`.
12. [`src/domain/estimation/unifiedEstimator.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/unifiedEstimator.ts) — Output `opsenBbnkbOnly` terpisah dari `pkbOnly` dan `opsenOnly`.
13. [`src/domain/estimation/defaultTemplates.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/defaultTemplates.ts) — Komponen kanonik `opsen-bbnkb` (default `isActive: false`) pada template `Tahunan` & `5 Tahunan` R2/R4.
14. [`src/domain/estimation/generalRulesHelpers.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/generalRulesHelpers.ts) — `TAB_B_NJKB_INPUT_DEF` (`njkb` manual per order) dalam `resolveTabBFieldDefinitions` (total 16 field) dan penegakan `engineBbnPokokTotal <= 0 => opsenBbnkb = 0` di `buildVehicleSimulationResult`.

### C. Frontend UI & Store
15. [`src/app/components/estimation/WorkspaceCategoryPanels.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/estimation/WorkspaceCategoryPanels.tsx) — Kontrol UI Regional SSOT Opsen PKB (%) & Opsen BBNKB (%) di **A1** (mendukung pemisahan R2/R4 saat tersedia serta tampilan `PENDING_APPROVAL` / `Belum Dikonfigurasi`), plus baris toggle `NJKB Kendaraan (Rp)` di **Tab B**.
16. [`src/app/components/BiayaLayanan.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/BiayaLayanan.tsx) — Sinkronisasi draft, dirty state, validasi 0–100%, reset, dan penyimpanan aturan Opsen A1 ke `systemSettingsStore.updateRegionalRule`.
17. [`src/app/components/estimation/WorkspaceSimulationPanel.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/estimation/WorkspaceSimulationPanel.tsx) — Menampilkan input `NJKB Kendaraan (Rp)` (`sim-njkb`) mengikuti visibilitas Tab B untuk semua layanan termasuk Perpanjangan 1 Tahun.
18. [`src/app/components/BuatOrder.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/BuatOrder.tsx) & [`src/app/data/orderStore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/orderStore.ts) — Input `input-order-njkb` per order, penghilangan fallback NJKB global template di Buat Order, dan persistensi `njkb` per order serta `costSnapshot`.

### D. Pengujian & Penyesuaian Kontrak Test
19. [`tests/fase2s-a-opsen-njkb-ssot.test.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/fase2s-a-opsen-njkb-ssot.test.ts) — Suite verifikasi khusus Phase 2S-A (7 subtest).
20. [`tests/fase2e-biaya-layanan-alignment.test.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/fase2e-biaya-layanan-alignment.test.ts) — Pembaruan hitungan default Tab B dari `15` ke `16` karena penambahan field `NJKB Kendaraan (Rp)`.
21. [`tests/fase2g-ssot-implementation-and-parity.test.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/fase2g-ssot-implementation-and-parity.test.ts) & [`tests/opsen-general-rules-and-fixed-rounding.test.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/opsen-general-rules-and-fixed-rounding.test.ts) — Penyelarasan assertion Public Pricing agar memverifikasi pemisahan `estimasiOpsenPkb` dari `estimasiPkbPokok`.
22. [`tests/general-rules-opsen-components-njkb.test.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/general-rules-opsen-components-njkb.test.ts) — Penyelarasan kontrak AST/source BuatOrder untuk `orderNjkbNumeric` & `resolveCanonicalNjkb`.

---

## 3. Hasil Verifikasi & Regresi Pasca Edit Terakhir

### A. Typecheck & Production Build
- `npm run typecheck` (`tsc --noEmit && tsc -p server/tsconfig.json --noEmit`): **PASS (exit 0, 0 error)**.
- `npm run build` (`vite build && node scripts/build-server.mjs`): **PASS (exit 0)**, menghasilkan bundle frontend `dist/` serta `dist-server/server.mjs` (`2.0mb`).

### B. Proteksi OPDB & Staging
- `OPDB_HASH`: `B489A274ABB0CDE818C9D3D23AA5B04321303909C93AE7D56A03AD534B9E281D` (`6,688,768` bytes — identik dengan baseline sebelum Phase 2S-A)
- `WAL_LEN`: `0`
- `STAGING_COUNT`: `0`

### C. Hasil Eksekusi 30 Test Suite Terisolasi (`node scripts/run-test-isolated.cjs ...`)
Total: **30 suite dijalankan — 29 PASS, 1 FAIL (PRE-EXISTING)** (`186.54s`):

- **PASS (29 suites):**
  - `fase2s-a-opsen-njkb-ssot.test.ts` (7 subtest: migrasi 2026-12-02-004 dryRun/up/idempotensi/rollback, validasi SSOT & R2/R4 regional rules, engine `BBN_POKOK==0 => OPSEN_BBNKB==0`, Tab B & simulasi NJKB, persistensi/isolasi NJKB per-order & snapshot historis, Public Estimator & API GET/POST separation, static source guards)
  - `formula-builder-and-calculation-integrity.test.ts`
  - `general-rules-opsen-components-njkb.test.ts`
  - `opsen-general-rules-and-fixed-rounding.test.ts`
  - `stage1-general-estimation-integrity.test.ts`
  - `buat-order-general-cost-integration.test.ts`
  - `buat-order-unified-pkb-opsen.test.ts`
  - `estimation-r4-annual.test.ts`
  - `estimation-r2-annual.test.ts`
  - `estimation-extended.test.ts`
  - `tarif-standar-and-settings-integrity.test.ts`
  - `biaya-layanan-general-rules-estimation.test.ts`
  - `fase2c-estimation-consolidation-parity.test.ts`
  - `fase2d-architecture-consolidation.test.ts`
  - `fase2e-biaya-layanan-alignment.test.ts`
  - `fase2f-ssot-hardcode-audit-and-safe-cleanup.test.ts`
  - `fase2g-ssot-implementation-and-parity.test.ts`
  - `fase2h-pending-review-and-ssot-completion.test.ts`
  - `fase2i-ssot-consumer-migration.test.ts`
  - `fase2k-ssot-gap-closure-and-profit-consolidation.test.ts`
  - `fase2m-unrelated-hardcode-removal.test.ts`
  - `fase2n-residual-hardcode-security-and-retirement.test.ts`
  - `fase2o-controlled-retirement-dryrun.test.ts`
  - `fase2q-fallback-cleanup-and-ssot-completion.test.ts`
  - `fase2r-payment-method-and-billing-regression.test.ts`
  - `fase2s-payment-method-canonicalization.test.ts`
  - `public-pricing-sync.test.ts`
  - `public-api.test.ts`
  - `phase4b-batch2b-payment-methods-e2e.test.ts`
- **FAIL / PRE-EXISTING (1 suite):**
  - `finance-sync.test.ts` (3/4 subtest PASS, 1/4 subtest FAIL pada baris 106 `NO_PENDING_PAYMENT`: kontrak test lama yang memanggil `POST /finance/invoices/:id/pay` lalu memanggil `verifyPaymentAsync`, padahal `/pay` langsung memverifikasi pembayaran — defect pre-existing sejak sebelum Phase 2S-A).
- **NOT EXECUTED:** Suite di luar daftar 30 suite di atas (mis. suite E2E Playwright atau unit UI/auth non-estimasi lainnya) tidak dijalankan pada batch verifikasi ini.

---

## 4. Status Item `PENDING_APPROVAL` yang Dipertahankan

Seluruh konfigurasi yang belum memiliki otorisasi nilai bisnis resmi tetap berstatus **`PENDING_APPROVAL`** dan tidak diisi default sepihak:
1. Nilai tarif persentase regional pada `RULE-JABAR-ALL-DEFAULT`, `RULE-DKI-ALL-DEFAULT`, dan `RULE-NASIONAL-LUAR-JABAR` di `samsat_regional_tax_rules` (kolom `opsen_pkb_multiplier` & `opsen_bbnkb_multiplier` tetap `NULL` hingga disetujui pemilik).
2. `company_profile` & `primary_invoice_payment_method_id` di `system_settings`.
3. `public_pricing_policy` (flag lainnya di luar pemisahan tampilan Opsen pada Public Estimator), `transaction_default_policy`, dan `service_baseline_conflict_registry`.
4. Eksekusi aktual migrasi [`2026-12-02-004-opsen-bbnkb-multiplier.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier.ts) terhadap OPDB produksi tetap menunggu jadwal pemeliharaan/izin eksekusi DB operasional terpisah apabila diperlukan (pada runtime normal `ensurePhase2gSsotSchemaAndSeed` di DB sandbox juga menambah kolom aditif dengan aman).
