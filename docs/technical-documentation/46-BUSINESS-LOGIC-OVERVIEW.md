# 46 — Gambaran Umum Logika Bisnis (*Business Logic Overview*)

> **Basis Bukti:** Inspeksi statis lintas implementasi Backend (`server/src/services/*`, `server/src/repositories/*`, `server/src/utils/*`, `server/src/validators/*`, `server/src/database/db.ts`) dan Frontend (`src/domain/*`, `src/app/data/*`, `src/app/components/*`), merujuk konteks Phase A–F ([`01-SYSTEM-ARCHITECTURE.md`](./01-SYSTEM-ARCHITECTURE.md), [`06-DATABASE-OVERVIEW.md`](./06-DATABASE-OVERVIEW.md), [`12-USER-FLOW-OVERVIEW.md`](./12-USER-FLOW-OVERVIEW.md), [`21-APPLICATION-DATA-FLOW-OVERVIEW.md`](./21-APPLICATION-DATA-FLOW-OVERVIEW.md), [`31-API-DOCUMENTATION-OVERVIEW.md`](./31-API-DOCUMENTATION-OVERVIEW.md), [`39-SECURITY-ARCHITECTURE-OVERVIEW.md`](./39-SECURITY-ARCHITECTURE-OVERVIEW.md)).
>
> **Prinsip Dokumentasi:** Seluruh aturan, rumus, pengecualian, dan perbedaan antar-lapisan dicatat sesuai perilaku kode aktual tanpa merekayasa ulang atau mengasumsikan konsistensi yang tidak terbukti secara statis.

---

## 1. Arsitektur Logika Bisnis & Pemisahan Domain

Logika bisnis **Admin SUN89** tidak sepenuhnya terpusat di satu lapisan (*single-tier domain*), melainkan tersebar di antara:
1. **Shared Domain Modules (`src/domain/*`)** yang diimpor langsung oleh Backend maupun Frontend (`pricingResolver.ts`, `estimationEngine.ts`, `samsatCogs.ts`, `labaRugiCanonical.ts`, `payoutIntentManager.ts`, `costRevisions.ts`), namun sering dipanggil dengan parameter atau *fallback* yang berbeda.
2. **Backend Authoritative Services (`server/src/services/*` & `server/src/utils/*`)** yang menegakkan aturan siklus order 8 tahap (`orderService.ts`), kalkulasi publik (`publicPricingEstimator.ts`), invoice & jurnal kas (`financeService.ts`, `canonicalInvoiceCalculator.ts`, `invoicePaymentVerificationService.ts`), komisi/reimbursement kurir (`messengerService.ts`), transaksi SQLite (`db.ts`), serta penghapusan permanen teraudit (`permanentDeleteService.ts`).
3. **Frontend Stores & Adapters (`src/app/data/*`, `src/app/components/BuatOrder.tsx`, `src/app/components/FinanceContent.tsx`)** yang melakukan kalkulasi interaktif sisi klien, antrean tulis (`writeQueues`), sinkronisasi optimis, serta dalam beberapa kasus menjalankan rumus alternatif atau *fallback* offline yang menyimpang dari Backend.

---

## 2. Peta Interaksi Domain & Dependensi Utama (Mermaid)

```mermaid
flowchart TB
    subgraph MASTER["Domain Master Data & Konfigurasi (52)"]
        SVC["Services (8 kanonik, requirements_version)"]
        SAMSAT["Wilayah & Samsat Offices (samsatNaming, FK kode_kabupaten_kota)"]
        PM["Payment Methods (Tunai singleton, Transfer Bank unik)"]
        PRICEM["Pricing & Estimation Master (samsat_pricing, operational_tariffs, estimation_templates)"]
    end

    subgraph PRICING["Domain Harga, Estimasi & Penagihan (48, 49)"]
        RES["pricingResolver & estimationEngine (4-gate tariff, Excel DATEDIF, Opsen Jabar)"]
        PUBEST["publicPricingEstimator (authoritative publik + roundingDelta ke Samsat)"]
        BUAT["BuatOrder UI & pricingSanityCheck (non-blocking warning MIN_OFFICE_FEE)"]
        COGS["samsatCogs & costRevisionTracker (COGS aktual Stage 4-6 & Stage 5 verify-cost)"]
    end

    subgraph ORDER["Domain Siklus Order & Kurir (47, 52)"]
        ORD["orderService (Stage 1-8, Datang Langsung 1->3, samsatCycle, Stage 6 SVP, Cancel/Archive)"]
        CORR["orderCorrectionService (Diajukan -> Approve + Void -> Dibatalkan)"]
        MSG["messengerService & taskAcceptance (Open Pool, ROFR, Takeover, Reimbursement kas_messenger)"]
    end

    subgraph FIN["Domain Keuangan & Akuntansi (50, 51)"]
        INV["canonicalInvoiceCalculator (partitionInvoicePayments, matchedCOGS, HOLD_ANOMALY)"]
        PAY["Payment & Cashback (recordPayment, verifyPayment vs verifyInvoicePaymentAtomic, OCC payoutCashback)"]
        LEDGER["Kas Kantor, Kas Messenger & Void (running balance chronological, MODAL_AWAL, permanentDeleteService)"]
        PNL["Laba Rugi (labaRugiCanonical WIB period, ProfitReconciliationView)"]
    end

    TX["Transaction Integrity & Mutation Protection (51): runInTransaction BEGIN IMMEDIATE / SAVEPOINT, idempotency_keys, OCC, payoutIntentManager Web Locks"]

    SVC --> ORD
    SAMSAT --> RES
    PRICEM --> RES
    RES --> PUBEST
    RES --> BUAT
    BUAT --> ORD
    PUBEST --> ORD
    PM --> PAY
    ORD --> COGS
    ORD --> MSG
    COGS --> INV
    INV --> PAY
    PAY --> LEDGER
    LEDGER --> PNL
    COGS --> PNL
    TX -. melapisi .-> ORD
    TX -. melapisi .-> PAY
    TX -. melapisi .-> LEDGER
```

---

## 3. Peta Logika Kanonis vs Alternatif Antar-Lapisan

| Domain Bisnis | Sumber / Lokasi Kanonis yang Teridentifikasi | Lokasi Alternatif / Duplikat / Divergen | Dampak Utama |
|---|---|---|---|
| **Kalkulasi Harga Publik vs Order Admin** | [`publicPricingEstimator.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/publicPricingEstimator.ts) (server menghitung ulang penuh) | [`BuatOrder.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/BuatOrder.tsx), `Estimator*`, [`pricingStore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/pricingStore.ts) (`POST /api/orders` menerima angka klien) | Selisih pembulatan (`roundingDelta`), item `ADMIN` (`jr`/`stnk-hilang`), dan *fallback* lintas Samsat (`BL-DISC-07`–`BL-DISC-11`). |
| **Status & Saldo Tagihan (*Invoice*)** | [`canonicalInvoiceCalculator.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/canonicalInvoiceCalculator.ts) & [`dbFinanceRepository.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbFinanceRepository.ts) | Kolom statis `finance_invoices`, `orders.data_json.payment`, [`penjualanContractData.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/penjualanContractData.ts), [`financeStore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/financeStore.ts) | `verifyInvoicePaymentAtomic` tidak memperbarui kolom `finance_invoices`/`orders.data_json` (`BL-DISC-15`). |
| **COGS Samsat & Profit** | [`samsatCogs.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/finance/samsatCogs.ts) + `dbFinanceRepository.getProfitList` | [`ProfitReconciliationView.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/finance/ProfitReconciliationView.tsx), `ApiFinanceProvider.deriveProfitFromInvoices`, `financeStore.getProfitList` | Server menahan `S > T` (`profit = 0`), sedangkan UI mengubahnya menjadi profit negatif atau jatuh ke pengurangan mentah (`BL-DISC-18`). |
| **Laba Rugi (*P&L*)** | [`labaRugiCanonical.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/finance/labaRugiCanonical.ts) (`computeCanonicalLabaRugi` WIB) | [`financeStore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/financeStore.ts) `recomputeLabaRugi` (tanpa `kasKantor`) & [`LabaRugiStatementView.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/finance/LabaRugiStatementView.tsx) | UI *Data Penjualan* memakai `Math.max` terhadap invoice mentah sementara `baseLabaBersih` memakai ringkasan kanonis (`BL-DISC-17`, `BL-DISC-19`). |
| **Riwayat & Kelayakan Tugas Kurir** | [`messengerService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/messengerService.ts) & [`orderService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/orderService.ts) | [`messengerTaskAdapter.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/messengerTaskAdapter.ts) | Bug properti `totalBayar \|\| tagihan` pada adapter, *hardcode* 6 ID kurir, & mutasi lokal tanpa API (`BL-DISC-26`–`BL-DISC-29`). |

---

## 4. Indeks Dokumen Phase G (`46`–`54`)

| Dokumen | Ruang Lingkup Pembahasan |
|---|---|
| **[`46-BUSINESS-LOGIC-OVERVIEW.md`](./46-BUSINESS-LOGIC-OVERVIEW.md)** *(dokumen ini)* | Peta arsitektur *business logic*, dependensi lintas domain, dan matriks sumber kanonis vs alternatif. |
| **[`47-ORDER-LIFECYCLE-BUSINESS-RULES.md`](./47-ORDER-LIFECYCLE-BUSINESS-RULES.md)** | Aturan Stage 1–8, prasyarat transisi, `Datang Langsung`, *rollback* & `samsatCycle`, *order correction*, arsip/hapus, & perbedaan FE vs BE (`BL-DISC-01`–`06`). |
| **[`48-PRICING-ESTIMATION-COST-CALCULATION.md`](./48-PRICING-ESTIMATION-COST-CALCULATION.md)** | Precedence tarif 4-gerbang, `batchReplicateServicePricing`, **katalog formula lengkap** (PKB, Denda, Opsen Jabar, SWDKLLJ, BBN, PNBP, Rounding), `MIN_OFFICE_FEE`, & perbedaan rumus (`BL-DISC-07`–`14`). |
| **[`49-SAMSAT-COGS-COST-RECONCILIATION.md`](./49-SAMSAT-COGS-COST-RECONCILIATION.md)** | Isolasi komponen Samsat (`samsatCogs`), Stage 4 subprogress vs `PUT /orders`, Stage 5 `verifyOrderCost`, imutabilitas `costSnapshot`, `costChangeRevisions` & approval Stage 6 (`BL-DISC-16`, `BL-DISC-18`). |
| **[`50-FINANCE-BUSINESS-LOGIC.md`](./50-FINANCE-BUSINESS-LOGIC.md)** | Katalog formula Invoice, 2 jalur verifikasi bayar, Cashback/Refund OCC, saldo berjalan Kas Kantor & Kas Messenger, Void, Permanent Delete via `audit_logs`, & Laba Rugi WIB (`BL-DISC-15`, `BL-DISC-17`–`21`). |
| **[`51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md`](./51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md)** | `BEGIN IMMEDIATE`/`SAVEPOINT`/karantina koneksi, arsitektur `idempotency_keys` & asimetri `CREATE_ORDER::`, OCC, `payoutIntentManager` Web Locks + `UNKNOWN_OUTCOME`, antrean `writeQueues`, & celah *fire-and-forget* (`BL-DISC-22`–`25`). |
| **[`52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md`](./52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md)** | Aturan Services, Payment Methods, Wilayah/Samsat, Employee/User, serta penugasan/biaya kurir, `biayaJasa=0`, `takeover`, `Mutasi`, 15 kata kunci terlarang reimbursement, & diskrepansi adapter (`BL-DISC-26`–`30`). |
| **[`53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md`](./53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md)** | Katalog terpadu **30 diskrepansi (`BL-DISC-01` s.d. `BL-DISC-30`)**, perilaku kanonis vs alternatif, dampak bisnis, & *Unknowns*. |
| **[`54-PHASE-G-BUSINESS-LOGIC-REPORT.md`](./54-PHASE-G-BUSINESS-LOGIC-REPORT.md)** | Laporan penyelesaian Phase G, cakupan formula & aturan, hasil pemeriksaan statis, & rekomendasi menuju Phase H. |
