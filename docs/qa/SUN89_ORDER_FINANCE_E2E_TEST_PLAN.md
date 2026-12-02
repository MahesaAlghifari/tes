# SUN89 — Comprehensive End-to-End Functional Test Plan (Order & Finance)

**Document ID:** `SUN89-QA-PLAN-2026-11-27`  
**Audit Date:** 2026-11-27  
**Repository:** `d:\Project Sun89Biro Jasa\Be\sun89-birojasa-be`  
**Git Branch:** `chore/repository-cleanup`  
**Baseline HEAD Commit:** `747fca170e7a2412205d27520dd2efb81f68fd7e`  

---

## 1. Objective & Scope

Execute a comprehensive end-to-end functional, data-integrity, and regression audit across five interconnected SUN89 Admin modules:

1. **Order → Buat Order** (`/order/buat`) — Client & vehicle validation, R2/R4 pricing engine (PKB, SWDKLLJ, OPSEN, automatic overdue duration without day units, collapsed optional *Biaya Lainnya*), payment scheme handling (*Bayar di Awal* vs *Bayar di Akhir*), auto-verified internal initial payment, and idempotency.
2. **Order → Order Tracking** (`/order/tracking`) — Full Stage 1–8 lifecycle governance (`verify`, courier tasks, `approve-documents`, `verify-cost`, Stage 5/6 cost alignment, Stage 6 supervisor approval, Stage 7 delivery save-only & *Total Tagihan Final* display, Stage 8 handover).
3. **Finance → Cashback Terpending** (`/finance/cashback-pending`) — Pending queue vs historical archive (`cashback_history`), overpayment (`KELEBIHAN`) and partner commission (`KOMISI`) settlement, atomic `kas_kantor` credit posting, duplicate payout prevention, and void/audit trails.
4. **Finance → Belum & Kurang Bayar** (`/finance/belum-bayar`) — Receivable classification (`UNPAID` / *Belum Bayar* vs `PARTIAL` / *Kurang Bayar*), exclusion of fully settled (`PAID` / `OVERPAID`) orders, awaiting-verification display for unverified payments, and subsequent payment Stage 5/6 eligibility guards.
5. **Finance → Data Penjualan** (`/finance/data-penjualan/...`) — Real-time synchronization from internal/web orders, direct internal creation (`POST /api/finance/penjualan`), RBAC enforcement, COGS & profit consistency, and zero duplicate ledger rows.

---

## 2. Out of Scope / Safety Guardrails

- **Zero OPDB Mutation:** Local live OPDB (`server/data/database.sqlite`, baseline SHA256 `7642abf4471261d28256a269f1984055fa05c9438493d51118683e17b0b58a6d`, 44 tables) is strictly read-only. Every database mutation ran inside ephemeral `os.tmpdir()` SQLite copies via `node scripts/run-test-isolated.cjs` or a temporary isolated production-bundle QA server on `http://127.0.0.1:4191`.
- **Zero Staging / Live PII Exposure:** All synthetic test records use fabricated placeholders (`@test.local`, `Pelanggan Synth ...`, `081234...`).
- **No Unapproved Business Rule Alterations:** Only safe, verified fixes aligned with existing canonical helpers are permitted.

---

## 3. Test Environment & Tooling

| Layer | Configuration | Isolation Mechanism |
|---|---|---|
| Live Local Runtime (Read-Only Reference) | Vite Dev `http://localhost:3000` + OPDB Backend `http://localhost:3001` | Checked via health check & SHA256 snapshot verification only |
| Automated Test Runner | `node scripts/run-test-isolated.cjs` (`node --test` + `tsx`) | Disposable `tempDb` copy per suite in `%TEMP%\sun89_test_run_*` |
| Isolated Browser QA Server | `launch-audit-browser-server.ts` (`http://127.0.0.1:4191`, `NODE_ENV=production`) | Disposable `tempDb` in `%TEMP%\sun89-e2e-browser-*`, `SUN89_TEST_ISOLATED=1` |
| Browser Engine | Built-in Chromium Webview Subagent (`1440x900`, `768x1024`, `390x844`) | Origin-locked to `http://127.0.0.1:4191` |
| Static Verification | `npx tsc --noEmit`, `npm run build` (`vite build` + `build-server.mjs`) | Workspace-local non-destructive compile |

---

## 4. Eight Mandatory Cross-Module End-to-End Scenarios

| Scenario ID | Scenario Name | Key Validations |
|---|---|---|
| **SCN-01** | Internal Full Payment | Internal `Buat Order` full payment auto-verified -> invoice `PAID`, 1 `kas_kantor` Debit, visible in `Data Penjualan` (`Lunas`), excluded from `Belum & Kurang Bayar`, messenger denied `403`. |
| **SCN-02** | Internal DP -> Settlement | DP leaves invoice `PARTIAL` (*Kurang Bayar*); premature Stage 1 `/pay` blocked (`400`); after Stage 6 approval, partial + final `/pay` settles `PAID` (`sisa = 0`) + idempotency replay safe; Order synced to `Lunas`. |
| **SCN-03** | *Bayar di Akhir* Flow | Zero initial payment -> invoice `UNPAID` (`dibayar = 0`), zero payment/kas rows; messenger `/pay` blocked (`403`); post-Stage-6 Finance `/pay` settles `PAID`. |
| **SCN-04** | Customer Web Unverified Payment | Multipart proof + `Bayar di Awal` on `/api/v1/public/orders` stays `UNPAID` (`pendingPaid = 500000`, `dibayar = 0`, 0 `kas_kantor` Debit) until Finance verifies (`X-Idempotency-Key` UUID) -> `PARTIAL` + 1 Debit; *Bayar di Akhir* stays `UNPAID`. |
| **SCN-05** | Overpayment Tracking & Refund | `dibayar = 535000` on `totalTagihan = 435000` -> `OVERPAID`, `sisa = 0` (clamped), `overpayment = 100000`, `refundStatus = PENDING`, `profit = 200000` (uninflated); post-Stage-6 `KELEBIHAN` payout -> `refundStatus = PROCESSED`, `remainingRefund = 0`. |
| **SCN-06** | Order Tracking Lifecycle 1–8 | Canonical actor check (`employees.id`), courier pickup/samsat/samsat-pickup tasks, Stage 5 `/approve-documents` + `/verify-cost` reconciliation (`1.500.000` vs Stage 6 `costSnapshot.totalEstimasi = 1.443.000`, `sisa = 57.000`), Stage 6 approval, Stage 7 save-only `PUT` stays at Step 7. |
| **SCN-07** | Cashback Lifecycle | Pending `KOMISI` (`75000`) -> post-Stage-6 payout posts 1 `kas_kantor` Credit (`75000`), moves to `cashbackCompletionStatus = COMPLETED` + `cashback_history`, duplicate payout blocked (`400`/`409`). |
| **SCN-08** | *Tambah Data Penjualan* Internal & DB Integrity | Direct DP creation via `POST /api/finance/penjualan` auto-verifies DP (`PARTIAL`, `terbayar = 200000`, `sisa = 285000`), 1 `TERVERIFIKASI` payment, `PRAGMA foreign_key_check` = 0 violations. |

---

## 5. Exit Criteria

1. All 8 Cross-Module E2E Scenarios (`tests/e2e-order-finance-audit.test.ts`) pass inside an isolated SQLite sandbox with `0` FK violations.
2. Core Stage 5–7 regression suites pass after any safe fix applied.
3. Production build (`npm run build`) exits `0`.
4. Real browser flows across all 5 modules + Desktop/Tablet/Mobile viewports record `0` console errors and `0` unexpected `HTTP >= 400` failures, with screenshot evidence.
5. OPDB file size, MTIME, and SHA256 remain bit-identical before and after testing.
