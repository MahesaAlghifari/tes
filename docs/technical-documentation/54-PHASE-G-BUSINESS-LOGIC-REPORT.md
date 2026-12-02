# 54 — Laporan Penyelesaian Phase G: Dokumentasi Logika Bisnis (*Phase G Business Logic Report*)

> **Fase:** **Phase G — Business Logic Documentation**  
> **Metode:** Inspeksi statis *read-only* terhadap kode sumber Backend (`server/src/`) dan Frontend (`src/`), merujuk konteks Phase A–F ([`01`](./01-SYSTEM-ARCHITECTURE.md)–[`45`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md)) — tanpa modifikasi kode, tanpa uji runtime/test/build/lint/typecheck, dan tanpa akses database operasional maupun `.env`.  
> **Tanggal Penyelesaian:** 2026-11-20

---

## 1. Ruang Lingkup & Inventaris Dokumen yang Dihasilkan

Phase G mendokumentasikan aturan bisnis aktual, formula perhitungan, rekonsiliasi biaya, mekanisme transaksi/idempotensi/konkurensi, serta diskrepansi antar-lapisan pada **9 dokumen baru (`46`–`54`)** dan pembaruan indeks [`README.md`](./README.md):

| Dokumen | Fokus & Cakupan Utama |
|---|---|
| [`46-BUSINESS-LOGIC-OVERVIEW.md`](./46-BUSINESS-LOGIC-OVERVIEW.md) | Arsitektur logika bisnis 3 lapis (*Shared Domain*, *Backend Services*, *Frontend Stores/Adapters*), diagram ketergantungan domain, & peta kanonis vs alternatif. |
| [`47-ORDER-LIFECYCLE-BUSINESS-RULES.md`](./47-ORDER-LIFECYCLE-BUSINESS-RULES.md) | Aturan Stage 1–8, penomoran `ORD`/`INV`, `rejectDuplicateOrder`, jalur khusus `Datang Langsung`, `samsatCycle`, *rollback*, koreksi order, arsip (`is_archived=0\|1\|2`) & hapus, serta matriks transisi & pengecualian (`BL-DISC-01`–`06`). |
| [`48-PRICING-ESTIMATION-COST-CALCULATION.md`](./48-PRICING-ESTIMATION-COST-CALCULATION.md) | Resolusi tarif 4-gerbang (`resolveTariff`), `resolveServiceFee`, `batchReplicateServicePricing`, **katalog 13 entri formula estimasi (`EST-DUR-01` s.d. `EST-PRM-01`)**, `MIN_OFFICE_FEE` *non-blocking warning*, serta 8 diskrepansi rumus klien vs server (`BL-DISC-07`–`14`). |
| [`49-SAMSAT-COGS-COST-RECONCILIATION.md`](./49-SAMSAT-COGS-COST-RECONCILIATION.md) | Isolasi komponen COGS (`COGS-EXC-01` s.d. `COGS-CLS-01`), sinkronisasi Stage 4 vs `updateSamsatSubprogress`, verifikasi Stage 5 `verifyOrderCost`, imutabilitas `costSnapshot`, `order_cost_revisions` -> approval Stage 6, & matriks rekonsiliasi proyeksi (`BL-DISC-16`, `BL-DISC-18`). |
| [`50-FINANCE-BUSINESS-LOGIC.md`](./50-FINANCE-BUSINESS-LOGIC.md) | **Katalog 7 kelompok formula keuangan (`FIN-INV-01`–`03`, `FIN-CBK-01`, `FIN-KAS-01`, `FIN-PRF-01`, `FIN-PNL-01`)**, 2 jalur verifikasi bayar, Cashback/Refund OCC, saldo berjalan WIB, *Void*, *Permanent Delete* via `audit_logs` (tanpa tabel `deletion_ledger`), & Laba Rugi (`BL-DISC-15`, `BL-DISC-17`–`21`). |
| [`51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md`](./51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md) | `runInTransaction` (`BEGIN IMMEDIATE` / `SAVEPOINT` / karantina koneksi), `SQLITE_BUSY`, *outliers* transaksi mentah, tabel perbandingan lengkap idempotensi (`CREATE_ORDER::` vs modul lain), OCC, `payoutIntentManager` Web Locks + 7-atribut rekonsiliasi, & *fire-and-forget* (`BL-DISC-22`–`25`). |
| [`52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md`](./52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md) | Aturan bisnis Master Layanan, Metode Pembayaran (*Tunai singleton*, 4-table delete check), Wilayah/Samsat (`samsatNaming`, DKI exception, `mapsUrl`), Karyawan/Pengguna, serta penurunan tugas kurir, `biayaJasa=0`, `taskAcceptance`, `takeover`, `Mutasi`, `BD-WF-01`, 15 kata kunci terlarang reimbursement, & `kas_messenger` (`BL-DISC-26`–`30`). |
| [`53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md`](./53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md) | Katalog terstruktur **30 diskrepansi (`BL-DISC-01` s.d. `BL-DISC-30`)**, klasifikasi dampak & keyakinan, aturan kanonis, & daftar *Unknowns*. |
| [`54-PHASE-G-BUSINESS-LOGIC-REPORT.md`](./54-PHASE-G-BUSINESS-LOGIC-REPORT.md) | Laporan penyelesaian Phase G *(dokumen ini)*. |

---

## 2. Ringkasan Cakupan Domain, Formula & Diskrepansi Teridentifikasi

- **Domain Sumber yang Diinspeksi:** Order Lifecycle & Corrections (`orderService`, `orderCorrectionService`, `dbOrderRepository`, `orderStore`, `penjualanContractData`), Pricing & Estimation (`pricingResolver`, `estimationEngine`, `excelDateUtils`, `defaultTemplates`, `publicPricingEstimator`, `pricingSanityCheck`, `dbPricingRepository`, `BuatOrder`, `pricingStore`), Finance & Cost Reconciliation (`samsatCogs`, `samsatComponentSync`, `costRevisionTracker`, `canonicalInvoiceCalculator`, `financeService`, `invoicePaymentVerificationService`, `cashLedgerCalculationService`, `permanentDeleteService`, `labaRugiCanonical`, `datePeriod`, `financeStore`, `ProfitReconciliationView`, `LabaRugiStatementView`), Transaction & Concurrency (`db.ts`, `canonicalHasher`, `payoutIntentManager`, `estimationStore`, `apiOrderProvider`, `apiFinanceProvider`, `useLiveSync`), dan Master Data & Messenger (`serviceService`, `serviceSnapshot`, `paymentMethodService`, `dbWilayahRepository`, `samsatNaming`, `mapsUrl`, `employeeService`, `userService`, `messengerService`, `messengerTaskAdapter`, `serviceStore`, `paymentMethodStore`).
- **Katalog Formula Terdokumentasi:** **24 entri formula eksplisit** (`13` di `48` Estimation/Pricing, `4` di `49` COGS Samsat, dan `7` kelompok di `50` Finance Invoice/Cashback/Ledger/Profit/P&L).
- **Katalog Diskrepansi Terverifikasi:** **30 temuan (`BL-DISC-01` s.d. `BL-DISC-30`)** — seluruhnya berstatus `Confirmed from static inspection` (sebaran dampak statis: **3 *High*** [`BL-DISC-15`, `BL-DISC-18`, `BL-DISC-27`], **19 *Medium***, dan **8 *Low***).

### Sorotan Temuan Logika Bisnis Utama
1. **Perhitungan Laba/Profit & Verifikasi Pembayaran Tidak Tunggal (`BL-DISC-15`, `BL-DISC-18`, `BL-DISC-17`):** Jalur `verifyInvoicePaymentAtomic` tidak memperbarui `finance_invoices` & `orders.data_json.payment`, sedangkan `financeStore.getProfitList` mengubah `profit = 0` (`HOLD_ANOMALY`) dari server menjadi angka negatif dan `ProfitReconciliationView` melakukan fallback pengurangan mentah tanpa *hold*.
2. **Ketidakseragaman Harga Admin vs Publik (`BL-DISC-07`, `BL-DISC-08`, `BL-DISC-13`):** `publicPricingEstimator.ts` membulatkan total akhir ke 1000 dan menyertakan selisih ke `totalBiayaSamsat`, sedangkan `BuatOrder.tsx` mengecualikan item `ADMIN` tertentu (`jr`/`stnk-hilang`) pada pajak tahunan dan tidak meneruskan root `biayaLainnya`. Di sisi backend, `MIN_OFFICE_FEE` dan batas pajak PKB pada `pricingSanityCheck.ts` hanya mengeluarkan peringatan (*non-blocking*).
3. **Asimetri Idempotensi & Transaksi (`BL-DISC-22`–`BL-DISC-25`):** `CREATE_ORDER::` memakai kunci tanpa prefiks di pra-transaksi, melempar `422` (alih-alih `409`), dan memiliki jalur polling balap yang tidak memeriksa `user_id`. Di Frontend, event `"sun89_order_mutated"` di `useLiveSync` tidak pernah dipicu dan sejumlah *wrapper* lama berjalan *fire-and-forget*.
4. **Adapter Kurir (`BL-DISC-26`–`BL-DISC-29`):** Bug `order.payment?.totalBayar || tagihan` membuat tagihan belum bayar di riwayat adapter terbaca lunas, peta kurir `EMP-0004` di-*hardcode*, dan 7 aksi mutasi komponen menulis langsung ke `orderStore.updateOrder` secara lokal.

---

## 3. Daftar *Unknowns* & Kepatuhan Batasan

- **Unknowns (Tidak dapat dibuktikan secara statis):** Perilaku konkurensi nyata di bawah beban tinggi (`SQLITE_BUSY` vs `busy_timeout=5000ms` dan `Atomics.wait`), komposisi baris warisan di database operasional/staging (order tanpa `serviceRequirementsSnapshot`, baris `invoice_payments` lama, atau tabel `biaya_layanan`), serta perilaku klien portal pelanggan eksternal.
- **Pemeriksaan Dokumentasi Statis (`Section 6`):** Terverifikasi 55 berkas Markdown (`README.md` + `01`–`54`), penomoran `BL-DISC-01` s.d. `BL-DISC-30` utuh dan konsisten, nol tautan rusak (`BROKEN_LINKS: []`), seluruh blok Mermaid tertutup (`UNCLOSED_MERMAID: []`), nol tag HTML di blok Mermaid Phase G (`46`–`54`), dan nol perubahan pada kode aplikasi.
- **Konfirmasi Eksplisit Kebersihan Kode:** **Tidak ada satu pun berkas kode aplikasi (`src/`, `server/`, skema, migrasi, konfigurasi, maupun `documentation/` / `docs/user-manual/`) yang diubah.** Tidak ada *test*, *build*, *lint*, *typecheck*, *runtime server*, maupun kueri DB operasional yang dijalankan.

---

## 4. Rekomendasi Fase Berikutnya (**Phase H — Deployment & Environment Architecture**)

1. Melanjutkan ke **Phase H — Deployment & Environment Architecture** untuk mendokumentasikan topologi produksi (`deploy/`, skrip rilis, konfigurasi `nginx`/reverse proxy dalam kode/deploy files bila ada), mekanisme backup & disaster recovery (`backup.ts`, `backup-offsite.sh`, `verify-dr.ts`), isolasi mode *staging* (`SUN89_STAGING_MODE`), serta kontrak variabel lingkungan tanpa membaca `.env` maupun mengekspos nilai rahasia.
2. Memanfaatkan katalog `BL-DISC-01` s.d. `BL-DISC-30` pada [`53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md`](./53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md) sebagai rujukan ketika tim pengembangan kelak melakukan penyelarasan logika Frontend–Backend.
