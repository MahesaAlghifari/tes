# SUN89 — Defect & Observation Report (Order & Finance Audit)

**Document ID:** `SUN89-QA-DEFECT-2026-11-27`  
**Audit Date:** 2026-11-27  
**Repository:** `d:\Project Sun89Biro Jasa\Be\sun89-birojasa-be`

---

## 1. Newly Confirmed & Remediated Defect

### DEF-001 — Stage 7 Delivery Modal Displayed `Total Tagihan Final: Rp 0` & Omitted `finalBiayaAntarJemput`

- **Severity / Priority:** High / P1 (Financial visibility mismatch in customer delivery scheduling)
- **Module:** `Order -> Order Tracking` (`Atur Pengantaran Dokumen` — Stage 7 modal)
- **Location:** [OrderTracking.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/OrderTracking.tsx#L7747-L7752)
- **Root Cause:**
  Stage 7 modal manually summed itemized optional fields `((selectedOrder.finalBiayaJasa || 0) + (selectedOrder.finalPkb || 0) + (selectedOrder.finalSwdkllj || 0) + (selectedOrder.finalDendaSwdkllj || 0) + (selectedOrder.finalMutasiKeluar || 0) + (selectedOrder.finalMutasiMasuk || 0) + (selectedOrder.finalBiayaLainnya || 0))`, omitting `finalBiayaAntarJemput` and completely ignoring canonical `finalCost` / `payment.totalBiaya` via `resolveOrderStageCostDisplay(...)` (already imported and used on Stage 5 & Stage 6 in the same file). Any Stage 7 order whose itemized `final*` breakdown properties were absent evaluated to `Rp 0`.
- **Evidence Before Fix:**
  Real browser capture on `ORD-1126-003` (`finalCost = 1.993.000`) displayed `Total Tagihan Final: Rp 0` (`step_34_shot_1_02b_order_tracking_stage7.png`).
- **Safe Remediation Applied:**
  Replaced the manual ad-hoc addition at [OrderTracking.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/OrderTracking.tsx#L7747-L7752) with the canonical SSoT helper:
  ```tsx
  Rp {(resolveOrderStageCostDisplay(selectedOrder, buildStageMutasiBaseMaps(selectedOrder)).displayTotal || 0).toLocaleString('id-ID')}
  ```
- **Verification After Fix:**
  - `npm run build` exited `0` (`16.10s`).
  - `tests/e2e-order-finance-audit.test.ts` (9/9), `tests/batch1-stage56-financial-alignment.test.ts` (9/9), and `tests/batch2-stage7-delivery-handover.test.ts` (4/4) all passed (`22/22` tests, `0` failures).
  - Re-verified in Chromium (`http://127.0.0.1:4191`): `Atur Pengantaran Dokumen — ORD-1126-003` now displays `Total Tagihan Final: Rp 1.993.000` (`final_step_6.png`, `0` console/HTTP errors).
- **Status:** **RESOLVED & VERIFIED**

---

## 2. Pre-Existing Baseline Issues & Observations (Not Introduced by Audit)

| ID | Category | Location / File | Observation | Impact & Recommendation |
|---|---|---|---|---|
| **BASE-001** | Pre-Existing `tsc` Errors | [BuatOrder.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/BuatOrder.tsx), `DetailOrderPrintDialog.tsx`, `messengerTaskAdapter.ts` | `npx tsc --noEmit` reported **18 pre-existing errors**: `BuatOrder.tsx` (14 `TS18048`), `DetailOrderPrintDialog.tsx` (3 `TS2339`), `messengerTaskAdapter.ts` (1 `TS2322`). Vite build succeeds because Vite strips types. | Untouched by this audit; schedule separate TS cleanup backlog item. |
| **BASE-002** | Stale Test Assertion | [order-tracking-workflow-transitions.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/order-tracking-workflow-transitions.test.ts#L441) | Fails `403` when `/advance` sends protected fields `finalCost`/`documentApproval` instead of `/approve-documents` + `/verify-cost`. | Server protected-field guard works as designed; legacy test payload needs alignment. |
| **BASE-003** | Stale Test Assertion | [batch4-cashback-profit-laba-rugi-integrity.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/batch4-cashback-profit-laba-rugi-integrity.test.ts#L296) | Expects `KOMISI` cashback payout to remain `cashbackCompletionStatus === "PAID"`, whereas current `financeService.ts:2145-2155` auto-completes directly to `"COMPLETED"` + `cashback_history`. | Legacy test expectation predates automatic cashback history archival; verify product preference before updating test. |
| **BASE-004** | Stale Test Assertion | [phase4b-a-payment-profit-integrity.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/phase4b-a-payment-profit-integrity.test.ts#L346) | Calls `orderService.advanceOrder("Supervisi")` without prior Stage 5 `approveOrderDocuments` (`DOCUMENTS_NOT_VERIFIED`). | Server Stage 5 approval prerequisite works correctly; update legacy test fixture. |
| **OBS-001** | Minor UI Note (Low) | `OrderTracking` Stage 7 / `Finance` mobile header | On `390px` mobile viewport (`/finance/belum-bayar`), top navbar page title truncates slightly (`"Belum & Kurang Baya"`); in `Finance -> Cashback Terpending`, active KPI subtitle says `"Kelebihan Pembayaran Pelanggan"` even when counting commission cashback obligations; Stage 7 modal does not duplicate Stage 6 *Estimasi Awal* comparison (table/Stage 6 modal holds it). | Non-blocking UX notes; no functional or financial inaccuracy. |
