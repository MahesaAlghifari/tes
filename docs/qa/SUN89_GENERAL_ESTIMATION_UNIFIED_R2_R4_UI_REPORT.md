# SUN89 — Redesign General Estimation Rules into a Unified R2/R4 Configuration Page Report

## 1. Existing R2/R4 Data Model and Persistence Behavior

Inspection of `BiayaLayanan.tsx`, `src/app/data/estimationStore.ts`, `src/app/data/pricingStore.ts`, `src/domain/estimation/types.ts`, and `server/src/repositories/dbPricingRepository.ts` confirmed that canonical persistence already separates Motor (R2) and Mobil (R4) across two complementary stores:

1. **Formula Parameters & Calculator Component Rules (`estimation_templates`)**:
   - Stored per `(serviceType, vehicleType)` template (`template-pajak-tahunan-r2` vs `template-pajak-tahunan-r4`, 5 Tahunan, Balik Nama, Mutasi Antar Samsat, Mutasi Luar Daerah) via `EstimationTemplateConfig`.
   - Loaded into isolated `vehicleDrafts.Motor` and `vehicleDrafts.Mobil` drafts (`koefDenda`, `pembagiBulan`, `kelipatanPembulatan`, `swdklljPokok`, `dendaSwdkllj`, `biayaCetakSkp`, `adminStnk`, `adminTnkb`, plus independent `components: EstimationComponentRule[]`).
   - Saved atomically per vehicle template (`PUT /api/estimation/templates/:id`) via `executeGeneralRulesSave`.
2. **Mutasi Masuk & Mutasi Keluar Component Selection (`service_pricing_configs`)**:
   - Stored per service-Samsat row in `components: Array<{ pricingItemId, enabled, enabledR2 }>`.
   - Loaded into `samsatDraft.selectedComponentsR2` (`Motor`) and `samsatDraft.selectedComponents` (`Mobil`) using `isServiceComponentEnabledForVehicle`, and replicated uniformly across all Samsat offices via `pricingStore.applyConfigToAllSamsats(..., "PRESERVE_EXISTING_CUSTOM")`.

Because the existing canonical data model already supports full independent R2 and R4 configuration, **no schema changes or migrations were needed**. Note that in the default estimation catalog, a small number of vehicle-specific rules exist in only one vehicle template (e.g., `JR` in R4 Annual vs `Req Nopol` in R2 Annual); the unified table displays an active switch for the applicable vehicle and `—` for the non-applicable vehicle.

---

## 2. Files Changed

| File | Change Summary |
| :--- | :--- |
| [src/domain/estimation/generalRulesHelpers.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/generalRulesHelpers.ts) | Added pure parameter table metadata (`GENERAL_PARAMETER_FIELDS`), `formatCategoryDisplayLabel`, `mergeVehicleGeneralComponentRows`, `buildUnifiedMutasiRows`, and independent `buildVehicleEstimationSummary` |
| [src/app/components/GeneralEstimationRulesDialog.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/GeneralEstimationRulesDialog.tsx) | Created the unified single-page R2/R4 configuration popup replacing the old R2/R4 vehicle switcher UI |
| [src/app/components/BiayaLayanan.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/BiayaLayanan.tsx) | Replaced Modal 1 single-vehicle UI with `<GeneralEstimationRulesDialog />`, synced `getNationalActiveForVehicle` across R2/R4 on load, added `handleUpdateGeneralVehicleParam`, preserved `GENERAL_SECTIONS` exports & Modal 2 (`Edit Tarif`) untouched |
| [tests/general-estimation-unified-r2-r4.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/general-estimation-unified-r2-r4.test.ts) | Added unit, UI-contract, and isolated SQLite persistence tests covering independent R2/R4 parameters, general components, Mutasi Masuk/Keluar, and Ringkasan |

---

## 3. Unified Layout, Interaction & Technical ID Removal

- **Removed R2/R4 Switcher (`editVehicle` filter eliminated inside Modal 1):** Both `Motor (R2)` and `Mobil (R4)` are displayed simultaneously across all sections in one scrollable popup (`Aturan Estimasi & Komponen General — <Layanan>`), while keeping desktop left quick-jump section links (`Parameter Rumus`, `Mutasi Masuk`, `Mutasi Keluar`, `Ringkasan`) with separate `R2: X · R4: Y` counts and mobile quick-jump selector.
- **Parameter Rumus & Aturan Estimasi (`#general-sec-parameter`):** Structured `Parameter | Motor (R2) | Mobil (R4)` comparison table with independent inputs, `%` suffix for Koefisien Denda PKB, integer input for Pembagi Bulan Denda, and Indonesian dot-formatted Rupiah inputs (`143.000`, `35.000`, `1.000`) via `formatNominalThousands` / `parseNominalDigits`.
- **Aturan Komponen Biaya Estimasi (`#general-sec-komponen`):** Single unified vertical list showing total component count + explicit `R2: X Aktif · R4: Y Aktif` badge, with independent Motor (R2) and Mobil (R4) switches per row.
- **Mutasi Masuk & Mutasi Keluar (`#general-sec-mutasi-masuk`, `#general-sec-mutasi-keluar`):** Unified vertical lists showing only components eligible under active Harga Dasar Samsat rules (`getNationalActiveForVehicle(item, "Motor") || getNationalActiveForVehicle(item, "Mobil")`). Inactive master items are excluded; items without a configured national price (`null`) remain eligible (`Tarif belum diatur`). Each row displays human-readable component name alongside per-vehicle national tariffs and independent switches.
- **Ringkasan Estimasi (`#general-sec-ringkasan`):** Separated into **Section A — Ringkasan Motor (R2)** and **Section B — Ringkasan Mobil (R4)** rendered simultaneously with independent KPIs (`Komponen Aktif`, `Masuk Grand Total`, `Komponen Dipisah`, `Grand Total Layanan`) and itemized active breakdowns.
- **Technical IDs Hidden in UI Only:** Codes such as `PKB-01`, `DPKB-01`, `JASA-01`, `MM-01`, `MK-01`, `ADM-04`, and `SWD-01` are no longer rendered in `GeneralEstimationRulesDialog.tsx`, while all `id`, `code`, and `ruleId` fields remain intact internally for persistence, estimation calculations, and audit logs. Category badges map cleanly via `formatCategoryDisplayLabel`.

---

## 4. Verification Results

### 4.1 Automated Tests (`node scripts/run-test-isolated.cjs`)

Executed on isolated per-test-file database sandboxes after fixing `estimationStore.setBaseUrl(\`${baseUrl}/api\`)`:

- `tests/general-estimation-unified-r2-r4.test.ts` — **PASS** (`6/6`: component row merge, Mutasi master eligibility & unconfigured price retention, independent R2/R4 summary math, UI contract / zero technical IDs / zero vehicle filter, isolated SQLite save & reload persistence for R2/R4 parameters + General & Mutasi `enabled`/`enabledR2`).
- `tests/biaya-layanan-general-rules-estimation.test.ts` — **PASS** (`6/6`).
- `tests/active-samsat-component-sync.test.ts` — **PASS** (`4/4`).
- `tests/app-hooks-consistency.test.ts` — **PASS** (`3/3`).

### 4.2 TypeScript & Production Build

- `npx tsc --noEmit` filtered for `generalRulesHelpers|GeneralEstimationRulesDialog|BiayaLayanan`: **0 errors**.
- `npm run build`: **PASS** (`vite v6.3.5` built `4159` modules in `46.77s`; `dist-server/server.mjs` `1.8mb`).

### 4.3 Real Browser E2E & Responsive Verification (Isolated Server `http://localhost:4191`)

- **BEFORE reference** ([final_step_6.png](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/46c4165c-6ddf-4fb6-9ec7-c9b9e190f20b/final_step_6.png)): Old `Mobil (R4)` / `Motor (R2)` header toggle, single-vehicle inputs, and visible technical codes (`PKB-01`, `PKB-02`, `DPKB-01`, `Denda_pkb`).
- **AFTER Desktop (`1280x900`) Save, Reload & Independent Calculation** ([final_step_18.png](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/74147985-b592-4e87-9457-f6b37fe81c96/final_step_18.png)):
  - Confirmed zero `Mobil (R4)` / `Motor (R2)` toggle inside modal and zero technical IDs (`PKB-01`, `DPKB-01`, `JASA-01`, `MM-01`, `MK-01`, `ADM-04`, `SWD-01`) in `dialog.innerText`.
  - Confirmed side-by-side `Motor (R2)` and `Mobil (R4)` inputs (`35.000` vs `143.000`, `1.000` vs `1.000`), independent active counts (`R2: 16 Aktif · R4: 17 Aktif`), and exclusion of inactive master items (`Legalisir` and `Legalisir Mutmas`).
  - Applied divergent edits (`#param-r2-swdklljPokok` = `38000` -> `38.000` while R4 remained `143.000`; `Daftar Mutmas Normal` R2=ON/R4=OFF; `Cek Fisik` R2=OFF/R4=ON), verified simultaneous Section A (R2 Grand Total `Rp 808.000`) & Section B (R4 Grand Total `Rp 618.000`), saved (`Simpan Aturan General`), reloaded the page, reopened the modal, and confirmed all R2/R4 settings persisted.
  - Tested `Batal` discard behavior: editing `#param-r4-pembagiBulan` to `24` and clicking `Batal` reverted to `12` upon reopen.
  - Zero console errors and zero failed network requests (`>= 400`).
- **AFTER Mobile (`390x844`) Responsive** ([final_step_26.png](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/74147985-b592-4e87-9457-f6b37fe81c96/final_step_26.png)):
  - Dialog fit within `390px` viewport (`dialogBox.width = 389.29px`), `Motor (R2)` and `Mobil (R4)` controls stacked cleanly vertically with readable labels, and `Batal` + `Simpan Aturan General` footer buttons remained visible and clickable.

---

## 5. OPDB Integrity Incident Note & Limitations

- **Live Runtime Status:** OPDB backend (`http://localhost:3001`) and frontend (`http://localhost:3000`) remain healthy (`200 OK` on `/api/health/live` & `/api/health/ready`); all 44 tables and all `515` `service_pricing_configs` rows match cleanly (`0` logical diffs).
- **Transparent Incident Disclosure (Isolated Test Leak Before Fix):** During the initial run of `tests/general-estimation-unified-r2-r4.test.ts` (before adding `estimationStore.setBaseUrl(\`${baseUrl}/api\`)`), `estimationStore.updateTemplateAsync` defaulted to `http://localhost:3001/api`, writing test values to `template-pajak-tahunan-r2` (`pembagiBulan: 10`, `kelipatanPembulatan: 500`, `swdklljPokok: 37500`, `dendaSwdklljPokok: 35000`, `pkb-tertunggak.isActive: false`) and `template-pajak-tahunan-r4` (`swdklljPokok: 145000`, `dendaSwdklljPokok: 105000`, `biayaCetakSkp: 110000`, `pajak-baru.isActive: false`) in OPDB (subsequent live-UI saves at `04:17:17Z`/`04:18:18Z` restored `koefisienDenda: 0.48` & `biayaCetakSkp: 350000` on R2). That test leak was fixed in `tests/general-estimation-unified-r2-r4.test.ts`, re-verified (`6/6` pass, zero `PUT /api/estimation/templates` hits to port `3001` in `task-19296.log`), and an exact pre-test backup copy remains available in `sun89-browser-qa-rMlwFU`.
- **Action for Operator on OPDB UI:** In `Master Data → Biaya Layanan → Aturan Estimasi & Komponen General` for `Perpanjangan 1 Tahun`, confirm/restore the two annual template parameter sets (`Motor R2`: Pembagi Bulan `12`, Pembulatan `1.000`, SWDKLLJ Pokok `35.000`, Denda SWDKLLJ `32.000`, `PKB Tertunggak` ON; `Mobil R4`: SWDKLLJ Pokok `143.000`, Denda SWDKLLJ `100.000`, Proses & ACC ID `100.000`, `Pajak Baru` ON).
- **Remaining UI Limitation:** Quick-jump sidebar label `Parameter Rumus` slightly ellipsizes (`Parameter Ru...`) on `w-64` desktop width when paired with the two-vehicle count pill (`R2: 16 · R4: 17`); functionality and readability in the main pane are unaffected.
