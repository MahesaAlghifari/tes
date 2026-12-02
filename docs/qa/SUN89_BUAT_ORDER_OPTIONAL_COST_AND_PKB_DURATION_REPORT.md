# SUN89 — Buat Order: Optional Biaya Lainnya & Automatic PKB Overdue Duration Report

## 1. Objective & Scope

Implemented two UX and form-safety improvements in **Order → Buat Order → 3. Informasi Pajak Kendaraan**:

1. **Biaya Lainnya — Optional & Collapsible (`+ Tambah Biaya Lainnya`)**:
   - Hid both `Biaya Lainnya (Rp)` and `Keterangan Biaya Lainnya` initially.
   - Rendered a compact `+ Tambah Biaya Lainnya` button (`#btn-add-biaya-lainnya`), preserving any Master Data regional fee badge (`+ Wilayah Rp ...`) when applicable.
   - Revealing the section displays both `Biaya Lainnya (Rp)` (`#input-biayaLainnya`) and `Keterangan Biaya Lainnya (Opsional)` (`#input-keteranganBiayaLainnya`) inside a single grouped container (`#section-optional-biaya-lainnya`) with a clear `Hapus` close/remove action (`#btn-remove-biaya-lainnya`).
   - Removing the section resets both values (`""`), clears any validation error on `biayaLainnya`, collapses the container, and guarantees `0` ad-hoc cost and omitted `keteranganBiayaLainnya` in order estimates and submission payloads.
2. **Automatic PKB Overdue Duration (Informational Only)**:
   - Displays a subtle, live calendar-accurate note (`#pkb-validity-note`) directly below `Masa Berlaku PKB S/D (Tanggal)` (`#input-pkbBerlakuSd`) compared against the current Asia/Jakarta (WIB) calendar date:
     - Past date: `Terlambat ...` (`text-amber-600 dark:text-amber-400 font-medium`)
     - Today: `Masa berlaku PKB berakhir hari ini` (`text-amber-600 dark:text-amber-400 font-medium`)
     - Future date: `Sisa masa berlaku ...` (`text-muted-foreground`)
     - Empty or invalid calendar date: renders nothing (`null`)
   - Purely informational; does not modify `pkbBerlakuSd` or any existing PKB/SWDKLLJ/penalty estimation formulas.

---

## 2. Files Changed & Created

| File | Purpose |
| :--- | :--- |
| [src/domain/order/buatOrderFormHelpers.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/order/buatOrderFormHelpers.ts) | Pure calendar-accurate `formatPkbValidityStatus` and fail-closed `resolveOptionalOtherCost` helpers |
| [src/app/components/BuatOrder.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/BuatOrder.tsx) | Wired `showOptionalBiayaLainnya`, `handleRemoveOptionalBiayaLainnya`, `pkbValidityStatus`, grouped collapsible JSX, Step 1 validation, `resetOrderForm`, `calculateCost`, and `handleConfirmCreateOrder` payload guard |
| [tests/buat-order-optional-cost-and-pkb-duration.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/buat-order-optional-cost-and-pkb-duration.test.ts) | Isolated unit & contract verification covering all 6 optional cost cases and all 6 PKB duration cases |

---

## 3. Verification Results

### 3.1 Isolated Test Suites (`node scripts/run-test-isolated.cjs`)

Executed against disposable per-file temp copies of the database:

- `tests/buat-order-optional-cost-and-pkb-duration.test.ts` — **PASS** (`14/14` subtests across 2 suites)
- `tests/biaya-layanan-general-rules-estimation.test.ts` — **PASS** (`6/6` subtests)
- `tests/app-hooks-consistency.test.ts` — **PASS** (`3/3` subtests)
- **Summary**: `3/3` suites passed, `0` failed.

### 3.2 TypeScript & Production Build

- `npx tsc --noEmit` filtered for `buatOrderFormHelpers|BuatOrder`: `0` errors on `buatOrderFormHelpers.ts` and all edited lines in `BuatOrder.tsx` (14 pre-existing `TS18048` matches remain on untouched `cost.r4Result`/`cost.r2Result`/`cost.extTemplate`/`cost.extResult` lines in `BuatOrder.tsx`).
- `npm run build`: **PASS** (`vite v6.3.5` built in `17.32s`, `dist-server/server.mjs` `1.8mb`).

### 3.3 Real Browser Verification (Isolated Runtime `http://localhost:4191`)

Verified via Chromium browser subagent against freshly built `dist/` on an isolated disposable database (`os.tmpdir()` copy; temporary server stopped afterward):

- **BEFORE state** (host-verified screenshot [final_step_8.png](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/11be2b7c-68cc-428d-af31-48223c6d0da7/final_step_8.png)):
  - `Biaya Lainnya (Rp)` and `Keterangan Biaya Lainnya` rendered immediately by default; no validity/overdue note below `Masa Berlaku PKB S/D (Tanggal)`.
- **AFTER state — Collapsed default & PKB duration transitions** (host-verified screenshot [final_step_14.png](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/aafff632-ac94-4efa-a1ef-c106c9212624/final_step_14.png)):
  - Initially `#input-biayaLainnya` (`0`) and `#input-keteranganBiayaLainnya` (`0`) are hidden; `#btn-add-biaya-lainnya` (`Tambah Biaya Lainnya`) is displayed.
  - Empty `#input-pkbBerlakuSd` renders `0` `#pkb-validity-note`.
  - Setting `#input-pkbBerlakuSd` updated `#pkb-validity-note` immediately:
    - `2025-08-27`: `Terlambat 1 tahun 3 bulan`
    - `2026-11-27`: `Masa berlaku PKB berakhir hari ini`
    - `2027-02-27`: `Sisa masa berlaku 3 bulan`
- **AFTER state — Expanded optional section, estimate impact, Hapus reset & re-expand** (host-verified screenshot [final_step_38.png](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/aafff632-ac94-4efa-a1ef-c106c9212624/final_step_38.png)):
  - Clicking `#btn-add-biaya-lainnya` revealed the grouped container `#section-optional-biaya-lainnya` with `#input-biayaLainnya`, `#input-keteranganBiayaLainnya` (`Keterangan Biaya Lainnya (Opsional)`), and `#btn-remove-biaya-lainnya` (`Hapus`).
  - Entering `75000` and `Materai & Parkir` under `Perpanjangan 1 Tahun` updated Step 2 `Ringkasan Order & Rincian Biaya` total from `Rp 600.000` to `Rp 675.000`.
  - Clicking `#btn-remove-biaya-lainnya` removed the section from the DOM, returned the estimate total to `Rp 600.000`, and re-expanding showed empty (`""`) values while preserving `Terlambat 1 tahun 3 bulan`.

---

## 4. OPDB Safety Verification

Verified live OPDB runtime (`http://localhost:3000` and `http://localhost:3001`):

- `/api/health/live` & `/api/health/ready`: `200 OK`
- `server/data/database.sqlite` MTIME: `2026-11-27T03:00:25.328Z`, SHA256: `8b03e5047c23f71d633d6b39953b69ac8be3d90bfdb1349dac767b55a0659db` (untouched throughout this task)
- Schema hash: `3855c06444ab29fac109bb27707e66e71c882bd819103bd6ece854893beb7808` (`44` tables)

---

## 5. Follow-Up Polish: Labels & Rupiah Thousand-Separator Formatting

- **Removed Duplicate Plate Format Caption**: Deleted `Format standar: [Plat Awal] [Nomor Plat] [Plat Akhir] • Hasil: ...` under `Nomor Polisi *` in [BuatOrder.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/BuatOrder.tsx).
- **Updated Step 2 Stepper Tab**: Changed Step 2 tab label/subtitle to `02 Pembayaran & Ringkasan` / `Pembayaran & Estimasi` (mobile: `02 Pembayaran`), removing `Upload Berkas` and `Dokumen` from the tab heading.
- **Thousand-Separator Dot Formatting (`.`) on Currency Inputs**: Added `parseNominalDigits` and `formatNominalThousands` in [buatOrderFormHelpers.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/order/buatOrderFormHelpers.ts) and wired them to `Nominal PKB Terakhir (Rp)`, `Nominal OPSEN PKB (Rp)`, `Biaya Lainnya (Rp)`, and `Nominal Dibayar di Awal`.
- **Re-verified**:
  - `tests/buat-order-optional-cost-and-pkb-duration.test.ts` (`19/19` passed) + `tests/app-hooks-consistency.test.ts` (`3/3` passed)
  - `npx tsc --noEmit` (`0` errors on modified files/lines) & `npm run build` (`vite v6.3.5` built in `19.71s`, `dist-server/server.mjs` `1.8mb`)
  - Chromium isolated browser screenshots: [final_step_26.png](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/31bfaf16-7896-4fdb-98df-8d346162b363/final_step_26.png) and [final_step_34.png](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/31bfaf16-7896-4fdb-98df-8d346162b363/final_step_34.png)
  - OPDB untouched (`SHA256: 8b03e5047c23f71d633d6b39953b69ac8be3d90bfdb1349dac767b55a0659db`)

