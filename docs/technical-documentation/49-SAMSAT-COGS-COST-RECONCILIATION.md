# 49 — Logika Samsat, COGS & Rekonsiliasi Biaya (*Samsat, COGS & Cost Reconciliation*)

> **Basis Bukti:** Inspeksi statis [`src/domain/finance/samsatCogs.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/finance/samsatCogs.ts), [`server/src/utils/samsatComponentSync.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/samsatComponentSync.ts), [`server/src/services/costRevisionTracker.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/costRevisionTracker.ts), [`server/src/repositories/dbOrderCostRevisionRepository.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbOrderCostRevisionRepository.ts), [`src/domain/order/costRevisions.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/order/costRevisions.ts), [`server/src/services/orderService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/orderService.ts), [`server/src/repositories/dbOrderRepository.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbOrderRepository.ts), dan [`server/src/repositories/dbFinanceRepository.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbFinanceRepository.ts).

---

## 1. Alur Perubahan & Rekonsiliasi Biaya Lintas Tahap (*Cost Reconciliation Diagram*)

```mermaid
flowchart TB
    S0["Order Creation: Simpan costSnapshot (baseline) + biayaSamsat awal; evaluateOrderCostCompleteness tandai PARTIAL_ESTIMATE vs COMPLETE/VERIFIED"] --> S4_IN["Masuk Stage 4 Proses Samsat: syncOrderActiveSamsatComponents sinkronkan komponen aktif master tanpa timpa item sudah berjalan"]
    S4_IN --> S4_UPD{"Cara Mutasi Biaya di Stage 4?"}
    S4_UPD -- "POST /samsat/subprogress" --> NO_COST["HANYA ubah status/startedAt/completedAt/waitingReason; TIDAK menyalin nominal/actualOrderPrice ke item eksisting (BL-DISC-16)"]
    S4_UPD -- "PUT /orders/:orderNo" --> REV4["recordUpdateOrderCostRevisions -> INSERT order_cost_revisions (sourceLayer MESSENGER/ADMIN, status MENUNGGU_PERSETUJUAN)"]
    REV4 --> S5["Stage 5: POST /verify-cost (Admin/SVP)"]
    S5 --> CHK5["finalBiayaSamsat >= 0; expectedTotal === resolvedJasa + resolvedKurir + resolvedLainnya + finalBiayaSamsat"]
    CHK5 --> OUT5["costSnapshot TETAP UTUH (immutabel); update final* fields, finance_invoices (costVerificationStatus=VERIFIED, isDraftEstimate=false), & recordStage5VerificationRevisions"]
    OUT5 --> S6{"Stage 6: Supervisi (SVP only)"}
    S6 -- "POST /approve-documents stage 6 atau /advance -> Stage 7" --> APP6["dbOrderCostRevisionRepository.approvePendingRevisions -> semua MENUNGGU_PERSETUJUAN jadi DISETUJUI"]
    S6 -- "POST /rollback <= 5 atau edit customer/nopol/layanan" --> INV["Cabut isVerified/stage5CostVerified/stage6Approved -> pembayaran invoice tetap dipertahankan"]
```

---

## 2. Isolasi Komponen & Resolusi COGS Samsat (`samsatCogs.ts`)

Fungsi kanonis `resolveCanonicalSamsatCogs` (`src/domain/finance/samsatCogs.ts:102–256`) dipakai bersama oleh `pricingSanityCheck.ts`, `dbFinanceRepository.ts`, `canonicalInvoiceCalculator.ts`, dan `labaRugiCanonical.ts` untuk memisahkan beban pajak/Samsat murni (COGS) dari fee biro jasa:

| Langkah / Formula ID | Aturan / Formula Aktual | Source | Kondisi & Efek |
|---|---|---|---|
| **`COGS-EXC-01`** | `isNonSamsatFeeItem`: Mengecualikan item dengan token `biaya-jasa`, `biaya-antar-jemput`, `jasa`, `antar jemput`, `operasional biro`, `fee biro`, `margin`, `cashback`, `komisi`, `diskon` | `samsatCogs.ts:72–95, 133–140` | Mencegah biaya jasa / kurir / margin terhitung ganda sebagai COGS Samsat. |
| **`COGS-TAX-01`** | Memisahkan item Samsat ke `breakdownTaxSum` (`pajak`, `pkb`, `swdkllj`, `opsen`, `denda`) vs `breakdownAdminSum` (komponen administrasi Samsat lainnya).<br>`isLegacyStuffedAdminInDenda = breakdownTaxSum > 0 && breakdownAdminSum > 0 && explicitTaxSum === (breakdownTaxSum + breakdownAdminSum)`.<br>`taxComponentTotal = isLegacyStuffedAdminInDenda ? breakdownTaxSum : max(breakdownTaxSum, explicitTaxSum)`.<br>`itemizedSamsatTotal = taxComponentTotal + breakdownAdminSum`. | `samsatCogs.ts:97–100, 142–167` | Guard anti *double-counting* bila order lama menggabungkan admin Samsat ke dalam field `denda` eksplisit. |
| **`COGS-RES-01`** | Jika `isVerifiedFinalCost && inputBiayaSamsat !== null`: gunakan `inputBiayaSamsat` *(kecuali `inputBiayaSamsat === 0 && taxComponentTotal > 0`)* -> `source: "VERIFIED_ACTUAL"`.<br>Selain itu: `max(inputBiayaSamsat ?? 0, snapBiayaSamsat ?? 0, itemizedSamsatTotal)`. | `samsatCogs.ts:203–213` | Menghormati angka aktual Stage 5 walau lebih rendah dari estimasi awal, kecuali jika nol padahal ada komponen pajak. |
| **`COGS-CLS-01`** | `costClassification`: `"UNCONFIGURED"` / `"PARTIAL_ESTIMATE"` (`isCostPending = true`) jika `isDraftEstimate`, `hasUnconfiguredTariff`, atau (`resolvedBiayaSamsat === 0 && !isExplicitZero && !isVerifiedFinalCost`); `"EXPLICIT_ZERO"` jika nol dengan flag eksplisit; selain itu `"DEFINITIVE"`. | `samsatCogs.ts:225–245` | Menentukan apakah profit pada invoice & laba rugi ditahan sebagai `HOLD_COST_PENDING`. |

---

## 3. Siklus Biaya Stage 4–6: *Snapshot*, *Revisions*, & Verifikasi

### 3.1 Sinkronisasi Komponen Stage 4 (`samsatComponentSync.ts`) vs `updateSamsatSubprogress`
- **`buildInitialSamsatProcessesForOrder` & `syncOrderActiveSamsatComponents` (`L171–446`):**
  - Membeku (*freeze*) dan mengabaikan sinkronisasi apabila `samsatStatus === "Selesai"`, `currentStep > 4`, `isVerified`, `approvedBySpv`, `isArchived`, atau `isCancelled`.
  - Ketika order belum masuk Stage 4 (`allowAddNewComponents`), hanya menambah komponen master aktif yang hilang sambil menjaga item berjalan, item kustom (`isCustom`), dan *tombstone* (`deletedMasterComponentIds`).
- **Kesenjangan `updateSamsatSubprogress` (`orderService.ts:5123–5171`, `BL-DISC-16`):**
  - Saat memperbarui progres sub-item yang sudah ada di `messengerComponentProgress[componentId]`, handler hanya memperbarui `status`, `startedAt`, `completedAt`, `estimatedCompletedAt`, dan `waitingReason` — **tidak menyalin `componentUpdate.actualOrderPrice` atau `nominal`**. Perubahan harga komponen lapangan hanya tersimpan dan tercatat ke `order_cost_revisions` melalui `PUT /api/orders/:orderNo` (`orderService.updateOrder:1790`).

### 3.2 Imutabilitas `costSnapshot`, Verifikasi Stage 5 (`verifyOrderCost`), & Anomali `S > T`
- **`costSnapshot` sebagai Nilai Historis:** Dibentuk satu kali saat pembuatan order (`orderService.ts:1008`). `verifyOrderCost` (`L4790–5005`) **tidak pernah menimpa `costSnapshot`** — nilai verifikasi akhir ditulis ke field akar order (`finalCost`, `totalEstimasi`, `biayaSamsat`, `finalBiayaJasa`, `finalPkb`, `finalSwdkllj`, `finalDendaSwdkllj`, `finalMutasiKeluar`, `finalMutasiMasuk`, `finalBiayaLainnya`, `costBreakdown`, `customCostItems`, `messengerComponentProgress`).
- **Validasi Aritmetika & Anomali Stage 5 (`orderService.ts:4848–4989`):**
  - `expectedTotal = resolvedBiayaJasa + resolvedBiayaAntarJemput + resolvedBiayaLainnya + payload.finalBiayaSamsat`. Bila `payload.finalTotalBiaya !== undefined && payload.finalTotalBiaya !== expectedTotal` -> ditolak `400 INCONSISTENT_COST_PAYLOAD`.
  - Menyetel `isVerified: true`, `isCostVerified: true`, `stage5CostVerified: true`, `costCompletenessStatus: "VERIFIED"`.
  - Memperbarui `finance_invoices` (`totalTagihan`, `biayaSamsat`, `biayaJasa`, `pendapatanJasa = resolvedBiayaJasa`, `costVerificationStatus = "VERIFIED"`, `isDraftEstimate = false`).
  - **Deteksi Anomali `S > T`:** Bila `updatedTotalBiaya > 0 && payload.finalBiayaSamsat > updatedTotalBiaya`, menandai `isFinancialAnomaly = true` (`"BIAYA_SAMSAT_MELEBIHI_TAGIHAN"`).

### 3.3 Pelacakan Histori Revisi Biaya (`costRevisionTracker.ts` & `dbOrderCostRevisionRepository.ts`)
- **Penyimpanan:** Disimpan di tabel relasional `order_cost_revisions`, **dihapus dari `orders.data_json`** saat `saveOrder`/`updateOrder` (`dbOrderRepository.ts:449, 685`), lalu dihidrasi ulang ke `order.costChangeRevisions` saat dibaca (`L214`).
- **Dua Pemicu Pencatatan:**
  1. `recordUpdateOrderCostRevisions` (`costRevisionTracker.ts:75–201`, lewat `PUT /orders/:orderNo`): melacak perubahan `messengerComponentProgress` & `customCostItems`, menyetel `sourceLayer = "MESSENGER" | "ADMIN"` dan `approvalStatus = "MENUNGGU_PERSETUJUAN"`. Melewati `newPrice === 0` bila `oldPrice <= 0` serta melewati usulan berurutan bernilai sama dari `sourceLayer` sama.
  2. `recordStage5VerificationRevisions` (`L203–407`, lewat `POST /verify-cost`): mencatat revisi `ADMIN` (`stage = 5`) untuk `pkb-pokok`, `swdkllj`, `denda-swdkllj`, `biaya-jasa`, `biaya-antar-jemput`, `biaya-lainnya`, dan `itemReconciliations` bila nilai berbeda dari referensi sebelumnya (mengabaikan Rp 0).
- **Persetujuan Stage 6:** `approvePendingRevisions` mengubah semua baris `MENUNGGU_PERSETUJUAN` menjadi `DISETUJUI` saat Stage 6 menyetujui dokumen (`approveOrderDocuments` stage 6) atau meloloskan order ke Stage 7 (`advanceOrder`).

---

## 4. Matriks Rekonsiliasi Biaya & Kesenjangan Lapisan (*Cost Reconciliation Matrix*)

| Lapisan / Sumber Data | Definisi Biaya Samsat (`COGS`) & Profit | Perilaku Saat `PARTIAL_ESTIMATE` | Perilaku Saat Anomali `S > T` | Perbedaan / Dampak (`BL-DISC-*`) |
|---|---|---|---|---|
| **Server: `canonicalInvoiceCalculator.ts`** | Proporsional: `alpha = S / T`, `matchedCOGS = min(S, round(alpha * eligiblePayment))` | Jika *unconfigured*, dikendalikan di layer pemanggil (`getProfitList`) | `isCostAnomaly = T > 0 && S > T` -> `grossProfit = 0`, `profitStatus = "HOLD_ANOMALY"` | Basis SSoT perhitungan invoice (`50-FINANCE-BUSINESS-LOGIC.md`). |
| **Server: `dbFinanceRepository.getProfitList`** | Sama seperti `canonicalInvoiceCalculator`, plus pembagian proporsional per `paymentMethodId` | `holdStatus = "HOLD_COST_PENDING"`, `profit = 0`, `matchedCOGS = 0` | `holdStatus = "HOLD_ANOMALY"`, `profit = 0`, `matchedCOGS = 0` | Mengecualikan invoice karantina (`INV-1026-080`, `>= 5M`) & order batal. |
| **Shared/Server/Client: `labaRugiCanonical.ts`** | Memakai `eligiblePayment - matchedCOGS` hanya pada invoice lolos Guard 5 (`S <= T`) & Guard 6 (`!pending`) | Masuk ke `pendingProfit = max(0, T - S)`, bukan `grossProfit` | Masuk ke `anomalyInvoices` & ditahan (`recognizedRevenue = 0`) | Mengecek `inv.payoutHistory` untuk `statusVerifikasi` padahal histori bayar ada di `riwayatPembayaran` (`BL-DISC-17`). |
| **Client: `ApiFinanceProvider.deriveProfitFromInvoices`** *(fallback offline)* | Proporsional dasar pada invoice lokal | Menandai `S === 0 && !isExplicitZero` sebagai `HOLD_COST_PENDING` | **TIDAK mendeteksi `S > T` (`HOLD_ANOMALY`)** | Profit fallback dapat menyimpang dari `/finance/profit` (`BL-DISC-18`). |
| **Client: `financeStore.getProfitList()`** | Memanggil `calculateInvoiceProfitMetrics` (`recognizedRevenue - full S`, bukan proporsional!) | Mengikuti status item | Jika `grossServiceMargin < 0` dan `item.profit === 0`, **menimpa `item.profit` menjadi angka negatif** | Berlawanan langsung dengan `HOLD_ANOMALY = 0` di server (`BL-DISC-18`). |
| **Client: `ProfitReconciliationView.tsx` & `penjualanContractData.ts`** | Jatuh ke `salesUangMasuk - salesBiayaSamsat - salesBiayaLainnya` | Jika `matchedProfit` berstatus `HOLD_COST_PENDING` atau belum diverifikasi, tampilkan `salesProfitRaw` tanpa ditahan | Tidak menahan `S > T` pada fallback | Menampilkan angka laba mentah sebelum verifikasi biaya & memotong `biayaLainnya` terpisah (`BL-DISC-18`). |
| **Proyeksi `orders.data_json` vs `finance_invoices`** | `orders` menyimpan `costSnapshot` + `final*` + `cost_completeness_status` SQL | `verifyInvoicePaymentAtomic` (`financeRoutes` `/verify`) **tidak** menyinkronkan `orders.data_json.payment` maupun kolom SQL `finance_invoices` | — | `DataPenjualan` yang membaca `orders.data_json` tetap basi setelah verifikasi via `/finance/invoices/:id/.../verify` (`BL-DISC-15`). |
