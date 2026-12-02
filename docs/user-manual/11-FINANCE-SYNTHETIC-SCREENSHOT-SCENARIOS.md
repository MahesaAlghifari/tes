# DELIVERABLE C — FINANCE SYNTHETIC SCREENSHOT SCENARIO PLAN (`NBC-10`)

Dokumen ini menyiapkan **skenario data sintetis terintegrasi** khusus untuk kebutuhan produksi screenshot modul **Finance** (serta keterkaitannya dengan **Order** dan **Messenger**), bersama pemisahan jelas terhadap kebijakan bisnis Finance yang masih memerlukan persetujuan manajemen.

> **Larangan Kritis Data Produksi**: Seluruh data di bawah ini bersifat **100% fiktif / sintetis** untuk disiapkan di lingkungan staging/demo bersih pada saat Phase 3. **Dilarang menggunakan data pelanggan, nomor polisi, nomor rekening, atau nominal transaksi nyata dari database operasional**, dan tahap ini tidak mengubah database operasional mana pun.

---

## 1. Kebijakan Bisnis Finance yang Memerlukan Persetujuan (`Business Policy — Pending Business Approval`)

| Topik Kebijakan | Kondisi yang Terlihat di Dokumentasi Saat Ini | Keputusan Bisnis yang Dibutuhkan | Dampak ke Manual & Screenshot |
|---|---|---|---|
| **1. Jadwal Rekonsiliasi & Tutup Buku (`Closing`)** | Laporan **Laba Rugi** dan **Profit Terpending** sudah memisahkan pendapatan terealisasi vs tertahan dengan basis periode (`Hari Ini`, `Bulan Ini`, `Bulan Lalu`, dst.). | Konfirmasi SOP jadwal resmi **rekonsiliasi kas harian** (Kas Kantor & Kas Messenger) dan **tanggal tutup buku bulanan** (mis. setiap tanggal 1–3 bulan berikutnya). | Hanya memengaruhi narasi SOP **Bab 16.3, 16.6, 16.8** *(tidak memblokir screenshot `SS-025`, `SS-030`, `SS-031`)*. |
| **2. Prosedur Pengajuan & Persetujuan `Void` (Pembayaran / Cashback / Reimbursement)** | Wewenang **Void** secara sistem terkunci eksklusif pada **SVP (`administrator`)** dengan pencatatan ke **Log Audit Void** (untuk Void Pembayaran & Void Cashback). | Konfirmasi SOP internal alur permohonan *Void* dari staf **Finance** kepada **SVP** (mis. lewat form internal/chat resmi sebelum SVP mengeksekusi Void, serta apakah Void Pembayaran Invoice dan Void Reimbursement akan diaktifkan pemicu layarnya sebelum Phase 3). | Memengaruhi kelengkapan contoh tampilan *Void Pembayaran* vs *Void Cashback* pada `SS-029` & `SS-039` (`Pending Business Approval`). |
| **3. Batas Otorisasi Pengeluaran Kas Kantor & Top-Up Kas Messenger** | **Kas Kantor** mencatat 8 kategori beban standar; **Kas Messenger** mencatat Top-Up `IN` dan pencairan klaim biaya kurir (tanpa transfer langsung antar buku kas). | Konfirmasi apakah ada batas maksimal nominal klaim kurir atau pengeluaran **Kas Kantor** yang memerlukan persetujuan **SVP** sebelum dicairkan Finance. | Tambahan callout aturan di **Bab 16.2 & 16.3** *(tidak memblokir `SS-024`, `SS-025`)*. |

---

## 2. Profil Data Sintetis Dasar (Master Konsisten untuk Seluruh Skenario)

Agar seluruh angka dan nama tampak konsisten menyilang antar layar **Order Tracking**, **Messenger**, **Data Penjualan**, **Tagihan**, **Cashback**, **Profit**, **Kas**, dan **Laba Rugi**, gunakan entitas sintetis berikut saat menyiapkan data staging di Phase 3:

- **Pelanggan Contoh**: `Budi Santoso` (`0812-0000-0001`), `Siti Aminah` (`0812-0000-0002`), `Andi Wijaya` (`0812-0000-0003`), `PT Contoh Sejahtera` (`0812-0000-0004`), `Dewi Lestari` (`0812-0000-0005`), `Rudi Hartono` (`0812-0000-0006`).
- **Nomor Polisi Contoh**: `B 1234 XYZ`, `B 2345 ABC`, `B 3456 DEF`, `B 4567 GHI`, `B 5678 JKL`, `B 6789 MNO`.
- **Metode Pembayaran Sintetis**:
  - `Tunai (Kas Kantor)`
  - `Transfer Bank Contoh A` — Rekening `0000-1111-0001` a.n. `PT SUN89 Contoh`
  - `QRIS Contoh SUN89` — Merchant `Contoh Merchant SUN89`
- **Akun Role Uji**: `SVP Demo`, `Admin Demo`, `Finance Demo`, `Kurir Demo 01` (`EMP-DEMO-01`).

---

## 3. Finance Synthetic Screenshot Scenario Plan

| Scenario ID | Synthetic Scenario | Related Modules | Screenshot ID | Data Needed (Contoh Angka & Status Konsisten) |
|---|---|---|---|---|
| **`FIN-SCN-01`** | **Order Lunas Penuh (`Lunas`) — Terealisasi di Profit & Laba Rugi** | Buat Order, Order Tracking (Stage 8 / Arsip), Data Penjualan, Profit, Laba Rugi, Order History | `SS-015`, `SS-016`, `SS-023`, `SS-026`, `SS-031` | Order `ORD-DEMO-001` (`Budi Santoso`, `B 1234 XYZ`, R4, *Perpanjangan 1 Tahun*, Samsat Jakarta Timur). Tagihan `Rp 2.750.000` (PKB/Pokok `Rp 2.450.000`, Jasa `Rp 250.000`, Antar Jemput `Rp 50.000`). Dibayar lunas `Rp 2.750.000` via `Transfer Bank Contoh A`. Stage 5 & Stage 6 disetujui, status `Selesai (Arsip)`. |
| **`FIN-SCN-02`** | **Order Bayar Sebagian (`Kurang Bayar`) — Siap Dilunasi (Lolos Stage 5 & 6)** | Order Tracking (Stage 6 → 7), Belum & Kurang Bayar, Pelunasan, Kwitansi A5, Invoice A5, FinanceDetailPage | `SS-026`, `SS-028`, `SS-029` | Order `ORD-DEMO-002` (`Siti Aminah`, `B 2345 ABC`, R4, *Balik Nama*). Total Tagihan `Rp 4.500.000` (Pokok `Rp 3.250.000`, Jasa `Rp 1.200.000`, Antar `Rp 50.000`). DP awal terverifikasi `Rp 2.000.000`, Sisa Tagihan `Rp 2.500.000`. Lolos Stage 5 & 6 agar tombol **`Bayar / Lunasi`** aktif, lengkap dengan 1 bukti bayar dummy `"CONTOH STRUK"`. |
| **`FIN-SCN-03`** | **Order Belum Bayar (`Menunggu Biaya Final`) — Terkunci di Tagihan** | Order Tracking (Stage 4), Belum & Kurang Bayar, Invoice Estimasi Sementara, Notifikasi | `SS-005`, `SS-029` | Order `ORD-DEMO-003` (`Andi Wijaya`, `B 3456 DEF`, R2, *Perpanjangan 5 Tahun*, Skema `Bayar di Akhir`). Estimasi `Rp 850.000`, Uang Masuk `Rp 0`. Masih di Stage 4 sehingga di Belum & Kurang Bayar tombol terkunci **`Menunggu Biaya Final`** dan cetak A5 menampilkan watermark **`ESTIMASI SEMENTARA`**. |
| **`FIN-SCN-04`** | **Order Kelebihan Bayar (`Kelebihan Bayar` / Cashback) — Pencairan & Arsip** | Order Tracking (Stage 6 → 7), Cashback Terpending (`Antrean Aktif` & `Riwayat`), Voucher Refund A5, Kas Kantor | `SS-025`, `SS-039` | Order `ORD-DEMO-004` (`PT Contoh Sejahtera`, `B 4567 GHI`, R4, *Mutasi Antar Samsat* / *Mutasi Asal Samsat*). DP awal `Rp 5.000.000`, setelah rekonsiliasi Stage 5 & 6 Total Final `Rp 4.650.000` → Kelebihan Bayar `Rp 350.000` berstatus `Pending` siap **`Cairkan`**; plus 1 transaksi contoh sejenis berstatus `Dibayar` / `Selesai` untuk menampilkan tab **Riwayat Cashback** & pratinjau **Voucher Refund A5**. |
| **`FIN-SCN-05`** | **Order Dibatalkan dengan DP (`Customer Refund`) — Bypass Gate Stage 5/6** | Data Penjualan, Cashback Terpending, Kas Kantor | `SS-026`, `SS-039` | Order `ORD-DEMO-005` (`Dewi Lestari`, `B 5678 JKL`, R2) dibatalkan setelah menyetor DP `Rp 500.000`. Di Data Penjualan tercatat status batal (kontribusi omzet `Rp 0`), dan di Cashback Terpending otomatis terbuka sebagai antrean refund `Rp 500.000` siap cair. |
| **`FIN-SCN-06`** | **Anomali Biaya (`S > T`) & Dana Titipan — Tertahan di Profit Terpending** | Order Tracking (Stage 5), Profit Terpending, Laba Rugi (Toggle OFF vs ON) | `SS-013`, `SS-030`, `SS-031` | Order `ORD-DEMO-006` (`Rudi Hartono`, `B 6789 MNO`, R4, *Mutasi Luar Daerah*). DP masuk `Rp 3.000.000`, biaya aktual Samsat lapangan `Rp 3.200.000` (ada item overrun `Melebihi Harga Dasar`). Tertahan di **Profit Terpending** sebagai pengingat rekonsiliasi agar tidak salah terbaca sebagai profit di **Laba Rugi**. |
| **`FIN-SCN-07`** | **Mutasi Kas Kantor (Modal Awal & Beban Operasional 8 Kategori)** | Kas Kantor, Laba Rugi (`Drill-Down`) | `SS-025`, `SS-031` | 1 entri `Debit` kategori `MODAL_AWAL` (`Rp 25.000.000`), serta 2–3 entri `Kredit` contoh (mis. `Operasional Kantor & Utilitas` — Listrik/Internet Kantor `Rp 750.000`, `Perlengkapan & ATK Kantor` — Kertas A5 & Tinta `Rp 300.000`). |
| **`FIN-SCN-08`** | **Top-Up Kas Messenger & Siklus Klaim Reimbursement Kurir** | Messenger Workspace (Tab 4), Kas Messenger (`Buku Kas` & `Pengajuan Biaya`), Messenger History, Laba Rugi | `SS-020`, `SS-022`, `SS-024`, `SS-031` | 1 mutasi `Kas Masuk (Top-Up)` ke `Kurir Demo 01` sebesar `Rp 500.000` via `Tunai (Kas Kantor)`; 1 klaim `Diajukan` (`Bensin`, `Rp 75.000` + struk dummy), 1 klaim `Disetujui` (`Parkir & Tol`, `Rp 45.000`), dan 1 klaim `Dibayar` (`Rp 60.000`) yang otomatis tercatat `Keluar` di **Buku Kas Messenger**. |
| **`FIN-SCN-09`** | **Aksi Void Cashback oleh SVP & Log Audit Void** | Cashback Terpending (`Void`), Belum & Kurang Bayar (`Log Audit Void`), Audit Log | `SS-029`, `SS-039`, `SS-041` | 1 entri pencairan cashback/refund yang di-`Void` oleh akun `SVP Demo` dengan alasan contoh *"Koreksi nominal tujuan transfer pengembalian dana"* agar modal **`Log Audit Void`** terisi contoh riwayat sah & audit log mencatat aktor SVP. |
| **`FIN-SCN-10`** | **Input Transaksi Penjualan Manual 3-Tab (`FinanceAddPage`)** | Data Penjualan (`+ Tambah` 3-Tab) | `SS-027` | 2 draft aktif: Draft 1 lengkap (`Budi Santoso`, `Perpanjangan 1 Tahun`, Tab 1–3 terisi), Draft 2 masih ada 1 kolom wajib kosong untuk memperlihatkan indikator titik peringatan tab dan bilah ringkasan 6 metrik. |

---

## 4. Hubungan Keterkaitan Skenario Antar-Screenshot

- **`FIN-SCN-01` + `FIN-SCN-07` + `FIN-SCN-08`** memastikan angka pada **`SS-023` (Profit)**, **`SS-025` (Kas Kantor)**, **`SS-024` (Kas Messenger)**, dan **`SS-031` (Laba Rugi)** saling cocok apabila pembaca menelusuri *Drill-Down* angka di manual.
- **`FIN-SCN-02` + `FIN-SCN-03`** pada **`SS-029` (Belum & Kurang Bayar)** dalam satu tangkapan layar langsung memperlihatkan kontras nyata antara baris yang **terkunci (`Menunggu Biaya Final`)** dan baris yang **siap dibayar (`Bayar / Lunasi`)**.
- **`FIN-SCN-04` + `FIN-SCN-05` + `FIN-SCN-09`** pada **`SS-039` (Cashback Terpending)** memperlihatkan skenario lengkap mulai dari antrean normal, refund pembatalan, pencairan, Voucher Refund A5, arsip selesai, hingga opsi `Void` khusus SVP.
