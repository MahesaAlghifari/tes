# SUN89 — Test Execution Report (Order & Finance E2E Audit)

**Document ID:** `SUN89-QA-EXEC-2026-11-27`  
**Audit Date:** 2026-11-27  
**Branch / HEAD:** `chore/repository-cleanup` (`747fca170e7a2412205d27520dd2efb81f68fd7e`)

---

## 1. Execution Matrix & Build Verification

### 1.1 Static & Production Build Checks

| Check | Command | Outcome | Observations |
|---|---|---|---|
| TypeScript Check (Pre-Audit Baseline) | `npx tsc --noEmit` | **18 Pre-Existing Errors** | `BuatOrder.tsx` (14 `TS18048` on `cost.r4Result`/`r2Result`/`extTemplate`/`extResult`), `DetailOrderPrintDialog.tsx` (3 `TS2339` on `'phone'`/`'catatan'`), `messengerTaskAdapter.ts` (1 `TS2322` `'Terjadwal Antar'`) |
| Production Bundle Build (Baseline & Post-Fix) | `npm run build` | **PASS (Exit 0)** | Post-fix build completed cleanly in `16.10s` (`vite build` + `dist-server/server.mjs` `1.8mb`) |

### 1.2 Baseline Regression Suites (Pre-Edit Isolated Run)

Executed across 14 existing regression test suites via `node scripts/run-test-isolated.cjs`:

- **Passed (11/14):**
  - `tests/buat-order-r4-estimation.test.ts` (7/7)
  - `tests/buat-order-r2-estimation.test.ts` (3/3)
  - `tests/batch1-stage56-financial-alignment.test.ts` (9/9)
  - `tests/batch2-stage7-delivery-handover.test.ts` (4/4)
  - `tests/payment-auto-verification-business-rule.test.ts` (15/15)
  - `tests/penjualan-contract-semantics.test.ts`
  - `tests/bug-fin-01-02-auto-verification.test.ts` (10/10)
  - `tests/bug-fin-b-profit-penjualan-rekap-sync.test.ts` (5/5)
  - `tests/belum-bayar-messenger-stage4-refinements.test.ts` (3/3)
  - `tests/public-api.test.ts` (31/31)
  - `tests/app-hooks-consistency.test.ts` (3/3)
- **Pre-Existing Baseline Failures (3/14 — Outdated Test Expectations vs Current Server Rules):**
  1. `tests/order-tracking-workflow-transitions.test.ts:441` (`adminToken` `/advance` Stage 5->6 sent protected fields `finalCost`/`documentApproval` -> `403`, instead of separate `/approve-documents` + `/verify-cost`).
  2. `tests/batch4-cashback-profit-laba-rugi-integrity.test.ts:296,458` (`payoutCashback` with `KOMISI` settles directly to `cashbackCompletionStatus = "COMPLETED"` + inserts `cashback_history` instead of remaining `"PAID"`).
  3. `tests/phase4b-a-payment-profit-integrity.test.ts:346` (direct `orderService.advanceOrder("Supervisi")` failed `DOCUMENTS_NOT_VERIFIED` because Stage 5 `approveOrderDocuments` is now enforced separately).

### 1.3 Post-Fix Cross-Module E2E & Stage 5–7 Regression Execution

Executed **after** the safe fix in [OrderTracking.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/OrderTracking.tsx#L7747-L7752) via `node scripts/run-test-isolated.cjs`:

| Suite | Tests Passed / Total | Duration | Status | Scope Verified |
|---|---|---|---|---|
| `tests/e2e-order-finance-audit.test.ts` | **9 / 9** (1 parent + 8 subtests) | `6.69s` | **PASS** | SCN-01..SCN-08 + `PRAGMA foreign_key_check` (`0` violations) |
| `tests/batch1-stage56-financial-alignment.test.ts` | **9 / 9** | `5.21s` | **PASS** | Stage 5/6 projection parity, `BUG-003` button gating, estimasi snapshot immutability |
| `tests/batch2-stage7-delivery-handover.test.ts` | **4 / 4** | `4.24s` | **PASS** | Stage 7 address formatting, save-only direct handover, UI wiring contracts |
| **Post-Fix Aggregate** | **22 / 22 (3 / 3 suites)** | **`23.53s`** | **PASS** | **Zero failures** |

---

## 2. Browser Verification Telemetry (Isolated Chromium Webview)

Target origin: `http://127.0.0.1:4191` (`launch-audit-browser-server.ts`, disposable SQLite DB).

### 2.1 Full 5-Module & Responsive Audit Run (`fe04120e-e1af-491b-885f-87a931d9fe1e`)

- **Console Errors / Uncaught Pageerrors:** `0` across all 67 steps.
- **Failed Network Requests (`HTTP >= 400`):** `0` across all requests (`ORD-1126-004` returned `201 Created`).
- **Modules Verified:**
  1. **Login (`/login` -> `/dashboard`):** Authenticated as `SVP Audit Synth (ADMINISTRATOR)`.
  2. **Order -> Buat Order (`/order/buat`):** Collapsed `+ Tambah Biaya Lainnya` expand/remove works; `1500000` formats as `1.500.000`; overdue `2025-10-01` shows `Terlambat 1 tahun 2 bulan` (`1 Tahun 2 Bulan`, no days); DP `500000` Tunai created `ORD-1126-004` (`Rp 3.250.000`).
  3. **Order -> Order Tracking (`/order/tracking`):** Inspected Stage 5 (`ORD-1126-002`) showing `Est. Awal: Rp 535.000`, line items, and expected unverified `Simpan Rekonsiliasi` button; inspected Stage 7 (`ORD-1126-003`) which exposed **DEF-001** (`Total Tagihan Final: Rp 0` prior to fix).
  4. **Finance -> Belum & Kurang Bayar (`/finance/belum-bayar`):** Displayed `Total Sisa Piutang Belum Lunas: Rp 6.721.000` across `4 tagihan`; filter tests (`Kurang Bayar` = 1, `Belum Bayar` = 3, `Reset` = 4) matched exact DB state.
  5. **Finance -> Data Penjualan (`/finance/data-penjualan/perpanjangan-1-tahun`):** Synced `ORD-1126-001` & `ORD-1126-004`; submitted `+ Tambah` internal sales form (`Pelanggan Sales UI`, `B 8902 SLS`, `Tunai 300000`) creating `ORD-1126-005` / `INV-1126-005` (`Lunas`, Profit `Rp 157.000`).
  6. **Finance -> Cashback Terpending (`/finance/cashback-pending`):** Verified `Antrean Aktif (1)` showing `ORD-1126-003`, switched cleanly to `Riwayat Cashback (Arsip DB) (0)` and back.
  7. **Responsive Check:**
     - **Tablet (`768x1024`):** `768px` layout within `768px` viewport (`0` overflow), drawer menu & `overflow-x-auto` tables intact.
     - **Mobile (`390x844`):** `390.4px` vs `390px` viewport (0.4px subpixel border; cards stack cleanly; minor header title truncation `"Belum & Kurang Baya"`).

### 2.2 Post-Fix Browser Re-Verification (`bdfa2ae9-90db-40d6-b720-1174c034d5bc`)

- Rebuilt production bundle (`npm run build`), launched isolated server on `http://127.0.0.1:4191`, opened `Atur Pengantaran Dokumen — ORD-1126-003` (Stage 7 — Pengantaran Dokumen).
- **Verified Fixed Output:** `Total Tagihan Final` displays **`Rp 1.993.000`** (`0` console errors, `0` HTTP `>= 400` responses out of 42 network requests).
- **Visual Evidence:** `C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/bdfa2ae9-90db-40d6-b720-1174c034d5bc/final_step_6.png`.

---

## 3. Confirmed Architectural Guards Observed (Not Defects)

- `POST /api/orders` ignores client-supplied `orderNo` and generates canonical sequential `ORD-*`.
- `POST /api/orders/:orderNo/verify` rejects users without a valid linked `employees.id` (`403` via `resolveCanonicalActorEmployeeId`).
- `POST /api/finance/invoices/:id/pay` and `/cashback-payout` reject operational orders prior to Stage 5 cost verification & Stage 6 Supervisi approval (`400 FINAL_COST_NOT_SET` / `SUPERVISI_NOT_APPROVED`).
- `POST /api/v1/public/orders` requires real JPEG/PNG headers (`CORRUPTED_PNG` check on tiny dummy PNG), uses `nominalPkbTerakhir` and `samsatAsalId`/`wilayahSamsatAsal`, and isolates Customer Web payments as unverified until Finance verifies with UUID `X-Idempotency-Key`.
- `POST /api/orders/:orderNo/advance` rejects client writes to protected supervisor fields (`spvName`, `approvedBySpv`, `403 PROTECTED_FIELD_VIOLATION`).
