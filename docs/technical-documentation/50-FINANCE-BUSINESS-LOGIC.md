# 50 — Logika Bisnis Keuangan (*Finance Business Logic*)

> **Basis Bukti:** Inspeksi statis [`server/src/services/canonicalInvoiceCalculator.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/canonicalInvoiceCalculator.ts), [`server/src/services/financeService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/financeService.ts), [`server/src/services/invoicePaymentVerificationService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/invoicePaymentVerificationService.ts), [`server/src/services/cashLedgerCalculationService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/cashLedgerCalculationService.ts), [`server/src/services/permanentDeleteService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/permanentDeleteService.ts), [`server/src/repositories/dbFinanceRepository.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbFinanceRepository.ts), [`src/domain/finance/labaRugiCanonical.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/finance/labaRugiCanonical.ts), [`src/domain/finance/datePeriod.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/finance/datePeriod.ts), [`src/domain/finance/types.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/finance/types.ts), [`src/app/data/financeStore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/financeStore.ts), dan [`src/app/components/finance/LabaRugiStatementView.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/finance/LabaRugiStatementView.tsx).

---

## 1. Peta Dependensi Keuangan (*Finance Dependency Diagram*)

```mermaid
flowchart LR
    INV_PAY["invoice_payments (MENUNGGU_VERIFIKASI / TERVERIFIKASI / VOID)"] --> CALC["canonicalInvoiceCalculator (Partisi, Dedup kas_kantor_id & idempotency_key)"]
    CALC --> FIN_INV["finance_invoices & orders.data_json.payment (dibayar, sisa, overpayment, status, profitStatus)"]
    VER["2 Jalur Verifikasi: order verifyPayment (update semua 4 tabel) VS finance verifyInvoicePaymentAtomic (hanya kas_kantor & invoice_payments!)"] --> INV_PAY
    VER --> KK["kas_kantor (Debit INVOICE, Kredit KELEBIHAN/CASHBACK/VOID; saldo berjalan kronologis WIB)"]
    CB["payoutCashback & completeCashback (OCC expectedVersion + idempotency + payoutIntentManager Web Locks)"] --> KK
    MSG_R["Reimbursement Kurir (Diajukan -> Disetujui -> Dibayar)"] --> KM["kas_messenger (terisolasi dari kas_kantor; total berjalan per messenger_id)"]
    FIN_INV --> PNL["computeCanonicalLabaRugi (Filter WIB Asia/Jakarta; exclude Karantina, Batal, Transfer Internal, VOID)"]
    KK --> PNL
    KM --> PNL
    PENG["pengeluaran (standalone / legacy fallback)"] --> PNL
    DEL["permanentDeleteService (SVP + UUID + alasan >= 10 char)"] --> AUDIT["audit_logs (PERMANENT_DELETE snapshot) & idempotency_keys (TIDAK ada tabel deletion_ledger)"]
```

---

## 2. Katalog Lengkap Formula Keuangan (*Finance Formula Catalog*)

| Formula ID | Rumus / Ekspresi Aktual | Input | Source Evidence | Kondisi & Aturan |
|---|---|---|---|---|
| **`FIN-INV-01`** | Pembulatan rupiah per input: `T = max(0, round(totalTagihan))`, `S = max(0, round(biayaSamsat))`, `basePaid = max(0, round(basePaid))`. Hanya baris `verified` (`status_verifikasi === "TERVERIFIKASI"`, tidak `is_void`, lolos isolasi `order_no`/`invoice_no` & dedup `kas_kantor_id` + `idempotency_key`) yang dijumlah: `verifiedPaid = verified.length > 0 ? sum(round(p.nominal)) : basePaid`. | `totalTagihan`, `biayaSamsat`, `basePaid`, `invoice_payments[]` | `canonicalInvoiceCalculator.ts:73–204` | Baris duplikat `kas_kantor_id` / `idempotency_key` atau beda `order_no`/`invoice_no` dikarantina (`CROSS_ORDER_MISMATCH`, `DUPLICATE_KAS_LEDGER_EVENT`, dll.). |
| **`FIN-INV-02`** | `sisaTagihan = max(0, T - verifiedPaid)`<br>`overpayment = max(0, verifiedPaid - T)`<br>Status: `overpayment > 0` -> `"OVERPAID"`; `sisaTagihan === 0 && (T > 0 \|\| isExplicitZero)` -> `"PAID"`; `verifiedPaid > 0` -> `"PARTIAL"`; else `"UNPAID"`. | `T`, `verifiedPaid`, `isExplicitZero` | `canonicalInvoiceCalculator.ts:207–226` | Invoice `CANCELLED` dilewati oleh `applyCanonicalCalculation` agar nilai `overpayment` pembatalan tetap utuh. |
| **`FIN-INV-03`** | `recognizedRevenue = min(verifiedPaid, T)`<br>`isCostAnomaly = T > 0 && S > T`<br>`alpha = T > 0 ? S / T : 0`<br>`matchedCOGS = min(S, round(alpha * recognizedRevenue))`<br>`grossProfit = isCostAnomaly ? 0 : max(0, recognizedRevenue - matchedCOGS)` | `T`, `S`, `verifiedPaid` | `canonicalInvoiceCalculator.ts:232–245` | `overpayment` dikecualikan dari `recognizedRevenue` karena bersifat kewajiban pengembalian (*custodial liability*). |
| **`FIN-CBK-01`** | **Pencairan `KELEBIHAN`:** `remainingRefund = max(0, totalLiability - effectivePriorRefunded)`; setelah bayar `nominalToPay <= remainingRefund`: `uangMasuk = max(0, grossPaid - newRefundedAmount)`, `refundStatus = newRemainingRefund === 0 ? "PROCESSED" : "PARTIALLY_REFUNDED"`.<br>**Pencairan `KOMISI`:** `remainingCashback = max(0, totalCashback - effectivePriorCashback)`, set `cashbackStatus = "REALIZED"`. | `overpayment`, `cashback`, `payoutHistory[]`, `nominalToPay` | `financeService.ts:1512–1649` | Mewajibkan OCC `expectedVersion === payoutVersion` & `idempotencyKey`. `completeCashback` menuntut `cashbackStatus === "REALIZED"` & `refundStatus === "PROCESSED"` + `remainingRefund <= 0`. |
| **`FIN-KAS-01`** | **Kas Kantor:** Urut `substr(tanggal,1,10) ASC, created_at ASC, id ASC`; `runningSaldo += debit - kredit`.<br>**Kas Messenger:** Dipartisi per `messenger_id`, urut kronologis sama; `runningTotal += debit - kredit`. | Baris `kas_kantor` / `kas_messenger` | `cashLedgerCalculationService.ts:10–48` | Penambahan `kredit > 0` wajib cukup saldo (`INSUFFICIENT_OFFICE_BALANCE` / `INSUFFICIENT_MESSENGER_BALANCE`); `update`/`delete` melempar `409 NEGATIVE_BALANCE_VIOLATION` bila ada baris berikutnya jatuh `< -0.001` (`< 0`). |
| **`FIN-PRF-01`** | Pada filter `paymentMethodId`, invoice dengan multiple metode pembayaran diskalakan proporsional:<br>`ratio = matchedNominal / totalBreakdownNominal`<br>Skala diterapkan ke `uangMasuk`, `eligiblePayment`, `matchedCOGS`, dan `profit`. | `paymentBreakdown[]`, `filterMethodId` | `dbFinanceRepository.ts:571–592` | Invoice karantina (`INV-1026-080`, `ORD-1026-080`, `totalTagihan >= 5_000_000_000`) & batal dikeluarkan. |
| **`FIN-PNL-01`** | **Laba Rugi Kanonis (`computeCanonicalLabaRugi`):**<br>`grossRevenue = sum(recognizedRevenue lolos Guard 5 & 6)`<br>`totalBiayaSamsat = sum(matchedCOGS)`<br>`totalPendapatanJasa (grossProfit) = max(0, totalPemasukan - totalBiayaSamsat)`<br>`totalBebanOperasional = pengeluaranKantor + pengeluaranMessenger + realizedCashback`<br>`totalPengeluaran = totalBebanOperasional + totalBiayaSamsat`<br>`labaRugiBersih (netProfit) = totalPendapatanJasa - totalBebanOperasional` | Invoice valid, `kas_kantor`, `kas_messenger`, `pengeluaran`, rentang periode WIB | `labaRugiCanonical.ts:250–992`, `datePeriod.ts:242–422` | Periode disaring setengah terbuka `[startMs, endMs)` pada zona waktu **Asia/Jakarta (UTC+7)**. Timestamp SQLite `YYYY-MM-DD HH:MM:SS` digeser `+7h`; tanggal kalender dianggap `00:00:00 WIB`. |

---

## 3. Aturan Pembayaran, Verifikasi, Cashback, Kas, Void & Permanent Delete

### 3.1 Pembayaran & Dua Jalur Verifikasi (`BL-DISC-15`)
- **Syarat Kelayakan (`assertOrderPaymentEligible`, `financeService.ts:102–166`):** Dilewati hanya bila order berstatus selesai/arsip (`currentStep >= 8`, dll.). Selain itu, pembayaran menolak `PARTIAL_ESTIMATE` tanpa `isCostVerified` (`400 COST_VERIFICATION_REQUIRED`), serta baik pembayaran maupun cashback mewajibkan `hasFinalCost` (`400 FINAL_COST_NOT_SET`) dan persetujuan Stage 6 SVP (`400 SUPERVISI_NOT_APPROVED`).
- **Pencatatan (`recordPayment`, `financeService.ts:168–504`):**
  - Membekukan `payment_method_snapshot` dari tabel aktif `payment_methods`.
  - Jika invoice warisan memiliki `lockedPaid > 0` namun nol baris `TERVERIFIKASI` di `invoice_payments`, menyisipkan baris sintetis `legacy-base-${invoiceNum}` terlebih dahulu agar `calculateCanonicalInvoiceTotals` tidak kehilangan angka terbayar lama.
  - Mode `autoVerify: true` (yang dikirim oleh UI `FinanceContent.tsx:1053`) langsung berstatus `TERVERIFIKASI` dan membukukan `kas_kantor` Debit (`PEMBAYARAN_INVOICE`). Jika false, berstatus `MENUNGGU_VERIFIKASI` / `MENUNGGU_BUKTI` tanpa memengaruhi kas maupun `sisa`.
- **Dua Implementasi Verifikasi Pembayaran (`BL-DISC-15`):**
  1. `verifyInvoicePaymentAtomic` (`invoicePaymentVerificationService.ts:117–441`, rute `/api/finance/invoices/:id/payments/:paymentId/verify` & `/verify-payment`): memposting `kas_kantor` (`kategori: 'Invoice Payment'`), mengupdate `invoice_payments`, **tetapi TIDAK mengupdate kolom SQL `finance_invoices` maupun `orders.data_json.payment`**. Akibatnya bacaan dari `orders.data_json` tetap tertinggal sampai pembacaan ulang invoice via `applyCanonicalCalculation`.
  2. `financeService.verifyPayment` (`financeService.ts:512–976`, rute `/api/orders/:orderNo/verify-payment` yang dipakai UI): memposting `kas_kantor` (`kategori: 'PEMBAYARAN_INVOICE'`), mengupdate `invoice_payments`, **sekaligus memperbarui `finance_invoices` dan `orders.data_json.payment`**.

### 3.2 Cashback, Refund, `completeInvoice`, & *Void Reversal*
- **Cashback / Refund:** `payoutCashback` mewajibkan `expectedVersion` (OCC) dan memposting `kas_kantor` Kredit (`Pengembalian Kelebihan Bayar` / `Cashback`), mengurangi `uangMasuk` untuk `KELEBIHAN`, dan menginkremen `payoutVersion`. `completeInvoice` (`financeService.ts:1907–2046`) memeriksa kecocokan antara `payoutHistory` bertipe `KELEBIHAN` dengan baris fisik `kas_kantor` Kredit yang tidak dibatalkan/`[VOID]` sebelum mengarsipkan tagihan `OVERPAID` menjadi `billingStatus = "COMPLETED"`.
- **Aturan *Void* (SVP `administrator` only, `reason >= 10` char):**
  - `voidInvoicePayment` (`financeService.ts:2055–2238`): memposting baris **Kredit** pembalik `[BATAL/VOID]` di `kas_kantor`, menandai `invoice_payments.is_void = 1, status_verifikasi = "VOID"`, lalu menghitung ulang `finance_invoices` dan `orders.data_json.payment`. *(Catatan `BL-DISC-20`: sinkronisasi `orders.data_json.payment.paymentRecords` memakai fallback pencocokan nominal saat `r.id` tidak sama dengan `idempotency_key`, sehingga berisiko menandai record salah bila ada dua pembayaran bernominal kembar.)*
  - `voidCashbackPayout` (`financeService.ts:2246–2445`): terblokir jika `cashbackCompletionStatus === "COMPLETED"` (`409 CASHBACK_ALREADY_COMPLETED`); memposting **Debit** pembalik di `kas_kantor`, menandai record payout `"VOIDED"`, dan menghitung ulang saldo sisa cashback/refund tanpa menyentuh `payoutVersion`.

### 3.3 Proteksi Buku Kas (`MODAL_AWAL`, `SYSTEM_ENTRY_PROTECTED`) & *Permanent Delete*
- **`MODAL_AWAL` (`financeService.ts:1029–1058, 1208–1257`):** Pembuatan entri `MODAL_AWAL` dibatasi ke `administrator`/`admin` (di route hanya `administrator`/`finance`, efektif khusus SVP) dan bebas kewajiban `payment_method_id`. Namun `updateKasKantor` **belum mencegah `finance` menyunting baris `MODAL_AWAL` (`id === 1`) atau mengubah `kategori` entri menjadi `MODAL_AWAL`**.
- **Proteksi Jurnal Sistem (`SYSTEM_ENTRY_PROTECTED`):** `updateKasKantor`, `deleteKasKantor`, `deletePengeluaran`, `updateKasMessenger`, dan `deleteKasMessenger` menolak sunting/hapus pada baris yang direferensikan `invoice_payments.kas_kantor_id` atau `messenger_reimbursements.(kas_messenger_id|pengeluaran_id)`, atau berawalan keterangan sistem (`"Pembayaran: INV-"`, `"[VOID"`, `"[BATAL"`, dll.).
- **Permanent Delete (`permanentDeleteService.ts:42–270`, `BL-DISC-21`):**
  - Tidak menggunakan tabel `deletion_ledger` (tabel tersebut **tidak ada di skema**). Snapshot `SELECT *` penuh sebelum dihapus disimpan di **`audit_logs`** (`action = 'PERMANENT_DELETE'`), dan kunci UUID disimpan di **`idempotency_keys`** (`PERMANENT_DELETE::<TABLE>::<uuid>`).
  - Menolak hapus `MODAL_AWAL`/`id == 1` (`400 CANNOT_DELETE_INITIAL_CAPITAL`), menolak pembayaran terverifikasi (`409 CANNOT_DELETE_VERIFIED_PAYMENT`), menolak reimbursement aktif selain `draft`/`rejected`/`Ditolak` atau tertaut kas/pengeluaran (`409`), serta memverifikasi `assertNoSubsequentNegativeBalance` (`409 NEGATIVE_BALANCE_VIOLATION`).

---

## 4. Matriks Rekonsiliasi & Pengecualian Keuangan

| Mekanisme / Area | Kondisi Pemicu / Pengecualian | Perilaku Aktual Server vs Klien (`BL-DISC-*`) |
|---|---|---|
| **Quarantine & Anomali Laba Rugi** | `INV-1026-080`, `ORD-1026-080`, `totalTagihan >= 5_000_000_000`, atau `biayaSamsat > totalTagihan` (`S > T`), atau `PARTIAL_ESTIMATE` | Server & `computeCanonicalLabaRugi` mengeluarkan dari `grossProfit`/`normalizedInflows` (`profit = 0`). Namun `financeStore.recomputeLabaRugi` memanggil `computeCanonicalLabaRugi` tanpa `kasKantor` (`BL-DISC-17`), `financeStore.getProfitList` mengubah `S > T` `0` menjadi minus, dan `LabaRugiStatementView` memakai `Math.max` terhadap invoice mentah di tabel Penjualan (`BL-DISC-18`, `BL-DISC-19`). |
| **Deteksi Receipt vs Payout pada `computeCanonicalLabaRugi`** | Ada entri di `inv.payoutHistory` vs tidak ada | Baris `labaRugiCanonical.ts:328–335` memfilter `inv.payoutHistory` berdasarkan `statusVerifikasi === "TERVERIFIKASI"`, padahal `payoutHistory` menyimpan pencairan cashback (`PROCESSED`/`VOIDED`) sedangkan bukti bayar pelanggan ada di `riwayatPembayaran` (`BL-DISC-17`). |
| **Transfer Antar Kas Langsung** | `POST /api/finance/transfer/messenger-to-office` atau `/office-to-messenger` | Permanen dimatikan dengan HTTP `410 TRANSFERS_DISABLED` (`financeService.ts:3117–3128`). |
| **Soft-Reversal Repository Delete vs Permanent Delete** | `dbFinanceRepository.deleteKasKantor` vs HTTP `DELETE /finance/kas-kantor/:id` | HTTP controller memanggil `permanentDeleteService` (hapus fisik + `audit_logs` + recalculate kronologis). Jalur repository lama `deleteKasKantor` menyisipkan baris `[VOID] Reversal` tanpa `recalculateKasKantorRunningBalances` (`BL-DISC-20`). |
