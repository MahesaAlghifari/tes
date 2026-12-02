# SUN89 — Test Data Specification (Isolated Audit Sandboxes)

**Document ID:** `SUN89-QA-DATA-2026-11-27`  
**Audit Date:** 2026-11-27  
**Data Policy:** Synthetic-Only, Zero OPDB Mutation, Disposable SQLite Cloning

---

## 1. Safety & OPDB Fingerprinting

Every automated and browser audit execution operated on a temporary clone of `server/data/database.sqlite` inside the OS temporary directory (`%TEMP%`). OPDB remained immutable throughout the audit:

- **Path:** `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite`
- **Size:** `5,959,680` bytes (44 tables, 0 pre-existing operational orders/invoices)
- **Baseline MTIME:** `2026-11-27T04:18:19.162Z`
- **Baseline SHA256:** `7642abf4471261d28256a269f1984055fa05c9438493d51118683e17b0b58a6d`

---

## 2. Synthetic Actors & Role Credentials (Disposable DBs Only)

| Role | Email | Employees ID (`employees.id`) | Purpose |
|---|---|---|---|
| Administrator / SVP | `svp.audit@test.local` | `EMP-AUDIT-SVP` | `Buat Order`, Stage 1 `verify` (enforces `resolveCanonicalActorEmployeeId`), Stage 5 `approve-documents` + `verify-cost`, Stage 6 `Supervisi` -> `Pengantaran` |
| Finance | `fin.audit@test.local` | `EMP-AUDIT-FIN` | Payment verification (`/verify`), subsequent invoice payments (`/pay`), cashback/overpayment payout (`/cashback-payout`), internal sales creation (`/penjualan`) |
| Messenger | `msg.audit@test.local` | `EMP-AUDIT-MSG` | Courier task acceptance (`pickup`, `samsat`, `samsat_pickup`) and task lifecycle completion (`/pickup/*`, `/samsat/*`, `/samsat-pickup/complete`) |

---

## 3. Master Reference Dependencies Used

| Master Entity | Canonical Identifier / Value | Notes |
|---|---|---|
| Service (`Perpanjangan 1 Tahun`) | `serviceId: "svc-perp-1th"` | Active in baseline master DB |
| Samsat Asal (`Jakarta Timur`) | `samsatAsalId: "samsat-jakarta-timur"` | Note: `POST /api/v1/public/orders` requires `samsatAsalId` / `wilayahSamsatAsal` (`GET /public/pricing` accepts `samsatId`) |
| Active Cash Payment Method | `Tunai` (`pm-tunai` or queried active cash PM) | Auto-verifies for authorized `Buat Order` / `Data Penjualan` actors |
| Active Bank Transfer Payment Method | Queried active non-cash PM (fallback `pm-audit-bca`) | Used in DP, web transfer proof, and refund scenarios |

---

## 4. Synthetic Dataset Matrix (API Suite `tests/e2e-order-finance-audit.test.ts`)

| Scenario | Customer Name | Plate (`nopol`) | Vehicle | PKB / SWDKLLJ / Jasa / Delivery | Initial Paid | Expected Invoice Lifecycle |
|---|---|---|---|---|---|---|
| SCN-01 | `Pelanggan Synth S1` | `B 1001 AUD` | Mobil | `1.500.000` / `143.000` / `250.000` / `50.000` | `1.943.000` (Full, Tunai) | `PAID` -> excluded from `Belum Bayar` -> visible in `Data Penjualan` |
| SCN-02 | `Pelanggan Synth S2` | `B 1002 AUD` | Mobil | `1.000.000` / `143.000` / `250.000` / `50.000` | `443.000` (DP, Bank) | `PARTIAL` -> post-Stage-6 `+500.000` + `+500.000` -> `PAID` |
| SCN-03 | `Pelanggan Synth S3` | `B 1003 AUD` | Motor | `250.000` / `35.000` / `200.000` / `50.000` | `0` (*Bayar di Akhir*) | `UNPAID` -> post-Stage-6 `+535.000` -> `PAID` |
| SCN-04A | `Web Customer Synth S4` | `B 1004 WEB` | Mobil | `nominalPkbTerakhir=1500000`, Web `Antar Jemput` | `500.000` pending proof (1x1 valid JPEG) | `UNPAID` (`pendingPaid: 500000`) -> Finance verify -> `PARTIAL` |
| SCN-04B | `Web NoProof S4B` | `B 1044 WEB` | Motor | `nominalPkbTerakhir=250000`, `Datang Langsung` | `0` (*Bayar di Akhir*) | `UNPAID`, `dibayar: 0`, 0 payments |
| SCN-05 | `Pelanggan Synth S5` | `B 1005 AUD` | Motor | `200.000` / `35.000` / `200.000` / `0` | `535.000` (`+100.000` excess) | `OVERPAID`, `sisa: 0`, `overpayment: 100000`, `profit: 200000` -> `KELEBIHAN` payout -> `PROCESSED` |
| SCN-06 | `Pelanggan Lifecycle S6` | `B 1006 AUD` | Mobil | Est `1.443.000` -> Actual `1.500.000` (`+57k` Samsat) | `1.443.000` (Tunai) | Stages 1->7; `costSnapshot.totalEstimasi = 1443000`; `finalCost = 1500000`; `sisa = 57000` |
| SCN-07 | `Rekanan Cashback S7` | `B 1007 AUD` | Mobil | `1.500.000` / `143.000` / `350.000` / `0` (`cashback: 75000`) | `1.993.000` (Tunai) | `cashbackStatus: PENDING` -> Stage 7 `KOMISI` payout -> `REALIZED`/`COMPLETED`, 1 `kas_kantor` Credit, 1 `cashback_history` |
| SCN-08 | `Penjualan Internal S8` | `B 1008 PEN` | Motor | `0` PKB / `285.000` Samsat / `200.000` Jasa | `200.000` (DP, Bank) | `PARTIAL`, `terbayar: 200000`, `sisa: 285000`, 1 `TERVERIFIKASI` payment |

---

## 5. Browser QA Synthetic Seeds (`launch-audit-browser-server.ts`)

1. `ORD-1126-001` (`Pelanggan UI Kurang Bayar`, `B 2001 UIQ`): DP `Rp 443.000` Bank (`totalBiaya: Rp 1.443.000`), Stage 1.
2. `ORD-1126-002` (`Pelanggan UI Stage Lima`, `B 2002 UIQ`): *Bayar di Akhir* (`totalBiaya: Rp 535.000`), placed at Stage 5 (`Verifikasi Ulang`) to test Biaya Aktual & Stage 5 modal controls.
3. `ORD-1126-003` (`Rekanan UI Cashback Pending`, `B 2003 UIQ`): `totalBiaya: Rp 1.993.000`, `finalCost: Rp 1.993.000`, `cashback: Rp 75.000` (`PENDING`), Stage 7 (`Pengantaran`) to verify Stage 7 modal & *Cashback Terpending* UI.
4. Browser UI Created Orders during Test Run:
   - `ORD-1126-004` (`Pelanggan UI Audit`, `B 8901 AUD`) via `/order/buat` (`Rp 3.250.000`, DP `Rp 500.000` Tunai -> `Kurang Bayar`).
   - `ORD-1126-005` (`Pelanggan Sales UI`, `B 8902 SLS`) via Finance `+ Tambah Data Penjualan` (`Rp 300.000` Tunai -> `Lunas`, Profit `Rp 157.000`).
