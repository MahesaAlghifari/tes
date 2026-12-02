# PRE-PHASE 3 — BUSINESS DECISION ALIGNMENT REPORT & PHASE 3 READINESS ASSESSMENT

Dokumen ini berisi hasil penataan dan penyelarasan seluruh poin **`NBC-01` s.d. `NBC-11`** sebelum eksekusi **Phase 3 — Screenshot Production**, agar proses pengambilan tangkapan layar memiliki standar visual, konsistensi istilah, skenario data sintetis, dan kejelasan ketergantungan kebijakan bisnis.

---

## 1. NBC-01 — Alignment Dashboard Messenger

### Evaluasi Struktur Saat Ini
Pada Phase 1 & Phase 2 (`03-MESSENGER.md` Bab 12 dan `07-SCREENSHOT-MAPPING.md` `SS-038`), **Dashboard Messenger** telah dipisahkan ke bab tersendiri yang terpisah tegas dari **Dashboard Utama** (Bab 8), **Messenger Workspace** (Bab 13), **Messenger Task** (Bab 14), dan **Messenger History** (Bab 15).
- **Fungsi & KPI yang dijelaskan**: 3 indikator jumlah tugas real-time pada navigasi (`Daftar Tugas`, `Antar/Jemput`, `Proses Samsat`) serta 3 kartu KPI pribadi kurir (**Tugas Selesai**, **Tugas Aktif**, **Klaim Cair**), ditambah identitas (`EMP-...`), wilayah operasional, tombol **Reload**, **Pengaturan**, dan **Logout**.
- **Hubungan Modul**: Tersambung langsung dengan perubahan penugasan dari **Messenger Task** / **Order Tracking** serta pencairan klaim dari **Finance → Kas Messenger** dan **Messenger History**.

### Tabel Rekomendasi Keputusan (`NBC-01`)

| Item | Current Documentation | Proposed Decision | Impact to Manual | Screenshot Impact |
|---|---|---|---|---|
| **Keberadaan Bab Tersendiri** | **Bab 12 (`Dashboard Messenger`)** terpisah penuh dari Bab 8, Bab 13, Bab 14, dan Bab 15. | Pertahankan **Bab 12** sebagai bab tersendiri dalam Manual Utama *(dan menjadi bab pembuka pada rencana Buku Saku Kurir)*. | Tidak perlu perubahan struktur bab; tetap jelas bagi kurir & trainer. (`Can Proceed`) | `SS-038` tetap terpisah dari `SS-020`. |
| **Bentuk Tampilan Halaman** | Menjelaskan ringkasan beban tugas pada header/bar navigasi ditambah kartu KPI pribadi (**Tugas Selesai**, **Tugas Aktif**, **Klaim Cair**) saat masuk Workspace. | **Opsi A (Rekomendasi):** Gunakan tampilan ringkasan & kartu KPI kurir saat ini sebagai **Dashboard Messenger** tanpa menunggu pengembangan halaman baru.<br>**Opsi B:** Apabila manajemen menghendaki halaman pembuka khusus (*standalone landing dashboard* terpisah sebelum tab Daftar Tugas), perlu desain/pengembangan tambahan sebelum rilis final. **`Pending Business Approval`** | Pada Opsi A, Bab 12 tetap konsisten dengan sedikit penyesuaian narasi akses setelah konfirmasi; pada Opsi B, Bab 12 & `SS-038` perlu diperbarui mengikuti desain halaman baru. | **`SS-038` berstatus Conditional (`Pending Business Approval`)**: siap diambil segera bila Opsi A disetujui; ditunda bila Opsi B dipilih. |
| **Kelengkapan KPI Kurir** | Menampilkan `Tugas Selesai`, `Tugas Aktif`, `Klaim Cair`, serta counter `Daftar Tugas`, `Antar/Jemput`, `Proses Samsat`. | Pertahankan seluruh KPI & counter tersebut beserta cara membacanya per siklus shift (pagi, rute lapangan, akhir hari). | Sudah lengkap dan operasional. (`Can Proceed`) | `SS-038` harus menampilkan komposisi minimal 1 tugas aktif & 1 klaim cair sintetis agar KPI tidak bernilai nol. |

---

## 2. NBC-02 — Alignment Messenger Task Assignment Policy

### 2.1 Ringkasan Workflow Saat Ini dalam Dokumentasi
Sesuai **Bab 13.1**, **Bab 14**, dan **Bab 19.2**:
1. **Task Pool & Self-Claim**: Order yang belum ditugaskan muncul pada **Kolam Tugas Terbuka** di tab **Daftar Tugas** kurir untuk diambil langsung (`Ambil Tugas Ini`, berlaku siapa cepat dia dapat).
2. **Direct Assignment**: Admin melalui **Order Tracking** atau **Messenger Task** menekan **`Tugaskan`** kepada kurir spesifik; tugas muncul dengan penanda kuning *"Ditugaskan khusus untuk Anda oleh Admin"* berstatus `Menunggu Diterima`.
3. **Acceptance / Rejection**: Kurir menekan **`Terima Tugas Ini`** (pindah ke `Antar/Jemput` atau `Proses Samsat`) atau **`Tolak Tugas`** (`Konfirmasi Tolak`) agar Admin menunjuk kurir lain.
4. **Reassignment (`Alihkan`)**: Admin/SVP di **Messenger Task** dapat memindahkan tugas aktif dari kurir awal ke kurir pengganti yang aktif (`Dialihkan dari ...`).
5. **Takeover (`Ambil Alih`)**: Admin/SVP dapat menyelesaikan langsung 4 jenis tugas lapangan dari kantor apabila kurir berhalangan atau mendesak.
6. **Task Status**: Berjalan berjenjang (`Menunggu Diterima` / `Belum Diambil` → `Dalam Proses` → `Pending / Kendala` → `Selesai Lapangan`).

### 2.2 Alternatif Kebijakan & Tabel Alignment (`NBC-02`)

| Decision | Option | Operational Implication | Manual Impact | Screenshot Impact | Recommendation |
|---|---|---|---|---|---|
| **Kebijakan Pengambilan Tugas Kurir (`Daftar Tugas`)** | **Opsi A — Hybrid (`Direct Assignment` + `Open Task Pool Self-Claim`)** | Admin dapat menugaskan kurir tertentu, sekaligus tugas yang belum dijadwalkan tetap dapat diklaim kurir terdekat dari kolam terbuka (*siapa cepat dia dapat*). | Sesuai dengan teks **Bab 13.1** dan **Bab 19.2** saat ini; cukup pertahankan dual-alur (`Terima Tugas Ini` & `Ambil Tugas Ini`). | **`SS-017` (`Daftar Tugas`)** perlu menampilkan contoh kartu *Penugasan Khusus* maupun *Kolam Tugas Terbuka*. | **Opsi B lebih direkomendasikan bila operasional butuh kontrol jadwal terpusat; Opsi A cocok bila kurir fleksibel di lapangan.** Status: **`Pending Business Approval`** *(dan **`Screenshot Blocker`** khusus untuk `SS-017` sebelum pilihan A/B dikonfirmasi)*. |
| **Kebijakan Pengambilan Tugas Kurir (`Daftar Tugas`)** | **Opsi B — `Direct Assignment Only` (Penugasan Terpusat Admin)** | Seluruh tugas kurir wajib ditugaskan oleh Admin lewat **Order Tracking** / **Messenger Task** (`Tugaskan`); kurir hanya menerima/menolak penugasan khusus ke dirinya dan tidak ada *self-claim pool* terbuka. | **Bab 12, Bab 13.1, Bab 19.2, & FAQ #8** harus disesuaikan untuk menghapus referensi *Kolam Tugas Terbuka* (`Ambil Tugas Ini`) agar kurir tidak mencari menu yang tidak dipakai. | **`SS-017`** hanya menangkap kartu *Penugasan Khusus* (`Terima Tugas Ini` / `Tolak Tugas`). | — |
| **Kewenangan `Alihkan` & `Ambil Alih` Admin/SVP** | **Tetap Aktif Sesuai Discovery** | Admin & SVP di **Messenger Task** selalu dapat mengalihkan kurir atau mengambil alih penyelesaian darurat (4 kasus). | Tidak ada perubahan; **Bab 14** sudah selaras (`Can Proceed`). | **`SS-021` (`Messenger Task`) `Can Proceed`** langsung untuk monitoring, `Tugaskan`, `Alihkan`, & `Ambil Alih`. | Pertahankan penuh tanpa perubahan. |

- **Dampak terhadap Messenger Workspace & Messenger Task**: Keputusan Opsi A vs Opsi B tidak mengubah **Messenger Task** (`SS-021` tetap relevan untuk semua opsi), tetapi secara langsung menentukan tampilan dan narasi **Tab `Daftar Tugas` di Messenger Workspace (`SS-017`)**.

---

## 3. NBC-03 — Standardisasi Nama Layanan Mutasi

### 3.1 Identifikasi Perbedaan Nomenklatur Lintas Modul
Pada aplikasi saat ini terdapat dua pasang penamaan untuk **2 layanan Mutasi kanonis**:
1. Di **Master Layanan**, **Buat Order Baru**, **Order Tracking**, **Biaya Layanan**, dan **Kalkulator Estimasi**:
   - **`Mutasi Antar Samsat`** (kode `MUT_ASAL`)
   - **`Mutasi Luar Daerah`** (kode `MUT_ANTAR`)
2. Di **Finance → Data Penjualan** (dropdown kategori & **Tambah/Edit Data Penjualan**):
   - **`Mutasi Asal Samsat`**
   - **`Mutasi Antar Daerah`**

### 3.2 Tabel Standardisasi Terminologi (`Proposed Terminology Table`)

| Existing Term | Context (Lokasi di Aplikasi & Manual) | Proposed Standard Term (Di Teks User Manual) | Notes |
|---|---|---|---|
| **`Mutasi Antar Samsat`** | Label UI pada **Master Layanan**, **Buat Order Baru**, **Order Tracking**, **Biaya Layanan**, & **Kalkulator Estimasi**. | **`Mutasi Antar Samsat`** *(Pertahankan label UI ini saat memandu Order & Master Data; jelaskan padanan: **"pada modul Data Penjualan tampil sebagai `Mutasi Asal Samsat`"**)* | Tetap menjaga pengguna menemukan pilihan persis di form Order & Master Data. (`Pending Business Approval` bila ingin diseragamkan di aplikasi nanti). |
| **`Mutasi Asal Samsat`** | Label UI pada **Dropdown Header Data Penjualan** & **Form 3-Tab Data Penjualan**. | **`Mutasi Asal Samsat`** *(Pertahankan sebagai label UI Finance; beri catatan padanan: **"merujuk layanan `Mutasi Antar Samsat` dari modul Order"**)* | Mencegah staf Finance tersesat saat membuka dropdown kategori Data Penjualan. |
| **`Mutasi Luar Daerah`** | Label UI pada **Master Layanan**, **Buat Order Baru**, **Order Tracking**, **Biaya Layanan**, & **Kalkulator Estimasi**. | **`Mutasi Luar Daerah`** *(Pertahankan label UI ini pada Order & Master Data; beri catatan padanan: **"pada modul Data Penjualan tampil sebagai `Mutasi Antar Daerah`"**)* | Tetap menjaga akurasi terhadap label yang tampil di layar Order/Biaya Layanan. |
| **`Mutasi Antar Daerah`** | Label UI pada **Dropdown Header Data Penjualan** & **Form 3-Tab Data Penjualan**. | **`Mutasi Antar Daerah`** *(Pertahankan sebagai label UI Finance; beri catatan padanan: **"merujuk layanan `Mutasi Luar Daerah` dari modul Order"**)* | Menjaga konsistensi lintas departemen sebelum perubahan label UI diputuskan manajemen. |

### 3.3 Dampak Penyesuaian Bab & Screenshot
- **Pendekatan Dokumentasi**: Karena manual **tidak mengubah source code aplikasi**, pendekatan terbaik adalah **Dual-Label Cross-Reference** (`Pending Documentation Decision` / **`Pending Business Approval`** hanya jika manajemen menginginkan penyeragaman UI di aplikasi sebelum rilis manual).
- **Bab yang Diselaraskan**:
  - `02-ORDER-MANAGEMENT.md` (**Bab 9.1**) — catatan singkat padanan di Data Penjualan.
  - `04-FINANCE.md` (**Bab 16.4.1**) — catatan padanan ke layanan Order.
  - `05-MASTER-DATA-DAN-MANAJEMEN.md` (**Bab 17.1 & 17.4**) — keterangan padanan kategori Finance.
  - `06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md` (**Bab 21 Glossary**) — entri khusus kamus untuk kedua pasangan istilah.
- **Screenshot & Caption Terdampak**: `SS-007` (Buat Order Step 1), `SS-026` (Data Penjualan), `SS-027` (Form 3-Tab Data Penjualan), `SS-032` (Master Layanan), `SS-034` (Biaya Layanan & Kalkulator). Seluruh screenshot tersebut **`Can Proceed`** tanpa menunggu perubahan aplikasi, cukup memakai caption yang menyebut konteks masing-masing modul.

---

## 4. NBC-04 sampai NBC-08 — Order Business Policy Alignment

| NBC | Policy | Existing Draft | Proposed Documentation Approach | Must Decide Before Screenshot? | Screenshot Impact |
|---|---|---|---|---|---|
| **`NBC-04`** | **Target SLA hari pengerjaan per 8 layanan** | Menyebut adanya target estimasi penyelesaian yang dipantau di Stage 1 (`Order Tracking`) tanpa angka hari baku. | Pertahankan penjelasan cara membaca target tanggal selesai order, serta tambahkan tabel referensi *"Standar SLA per Layanan"* sebagai kolom siap-isi setelah manajemen menyetujui durasi hari resmi (`Business Approval Required`). | **Tidak** — **`Can Proceed`** | **Tidak terdampak**. `SS-007`..`SS-015` tidak bergantung pada tabel hari SLA. |
| **`NBC-05`** | **Dokumen wajib vs menyusul di Stage 3 (`Verifikasi Dokumen`)** | Menginstruksikan pemeriksaan dokumen wajib (`Wajib`/`Opsional`) sebelum lanjut ke Stage 4, serta catatan bahwa kebijakan dokumen menyusul dikonfirmasi manajemen. | Jelaskan alur unggah slot dokumen di Stage 3 sesuai tampilan layar; pisahkan kalimat aturan pengecualian (*boleh menyusul atau wajib 100% lengkap*) sebagai callout berstatus `Business Approval Required` yang dapat difinalisasi tanpa mengubah prosedur UI. | **Tidak** — **`Can Proceed`** | **Tidak terdampak**. `SS-011` cukup memakai 1–2 file dummy terunggah `"CONTOH DOKUMEN"`. |
| **`NBC-06`** | **Toleransi selisih kenaikan biaya Stage 5 & kondisi `S > T`** | Mendokumentasikan peringatan visual merah **`Melebihi Harga Dasar`** pada Stage 5/6 serta penahanan transaksi **`Anomali Biaya (S > T)`** di **Profit Terpending**. | Tetap dokumentasikan makna indikator visual `Melebihi` & `Anomali S > T` dan proses koordinasi Admin → SVP; tambahkan aturan persentase/batas nominal konfirmasi ke klien begitu manajemen menetapkan angkanya (`Business Approval Required`). | **Tidak** — **`Can Proceed`** | **Tidak terdampak**. Skenario `FIN-SCN-06` sudah menyiapkan data sintetis untuk `SS-013` & `SS-030`. |
| **`NBC-07`** | **SOP pembatalan order, koreksi order & peninjauan ulang tahap (*rollback*)** | **Bab 10.1, 16.7 & 19.1** mendokumentasikan efek order berstatus **`Dibatalkan`** (omzet `Rp 0` dan refund DP otomatis ke **Cashback Terpending**), serta mencatat perlu konfirmasi SOP pembatalan/koreksi/rollback. | Pisahkan dua cakupan: **(1)** Penanganan order **`Dibatalkan`** di Data Penjualan & Cashback Refund sudah jelas dan **`Can Proceed`**; **(2)** Tata cara/otorisasi teknis pengajuan pembatalan dari Order Tracking, koreksi order, & rollback antar tahap ditandai **`Business Approval Required` / `Documentation Blocker` *hanya untuk sub-bagian SOP revisi order*** *(tidak memblokir screenshot Stage 1–8 utama)*. | **Tidak untuk Stage 1–8 (`Can Proceed`)**; **Ya hanya jika ingin menambah screenshot UI khusus rollback/pembatalan** | `SS-009`..`SS-015`, `SS-026`, `SS-039` **`Can Proceed`**. |
| **`NBC-08`** | **Penyerahan dokumen asli di Stage 7 bagi order belum lunas** | **Bab 10.7 & 10.8** menjelaskan bahwa secara sistem Stage 7 & 8 tetap dapat diselesaikan sambil mempertahankan penagihan piutang di Finance (**Belum & Kurang Bayar**). | Pertahankan panduan langkah Stage 7 & 8 apa adanya, dan tambahkan satu kotak **Aturan Bisnis** setelah manajemen memutuskan apakah kurir/loket boleh menyerahkan STNK/BPKB sebelum lunas atau khusus klien korporat saja (`Business Approval Required`). | **Tidak** — **`Can Proceed`** | **Tidak terdampak**. `SS-015` tetap menampilkan modal Stage 7 & Stage 8 (dengan contoh `FIN-SCN-01`/`FIN-SCN-02`). |

---

## 5. Deliverable A — NBC Decision Alignment Report (`NBC-01` – `NBC-11`)

| NBC | Status | Decision / Recommendation | Screenshot Impact | Next Action |
|---|---|---|---|---|
| **`NBC-01`** | **`Approved (Final — Option A)`** | **Final**: **Bab 12 (`Dashboard Messenger`)** dipertahankan sebagai bab tersendiri yang mengintegrasikan counter operasional dan ringkasan kinerja kurir tanpa digabung ke **Messenger Workspace** atau **Messenger Task**. | **`SS-038`** terbebas dari blocker keputusan bisnis *(status teknis capture dicatat di `13-PHASE3-SCREENSHOT-PRODUCTION-REPORT.md`)*. | Siap dimasukkan ke capture Phase 3 saat environment staging tersedia. |
| **`NBC-02`** | **`Approved (Final — Option A Hybrid)`** | **Final**: Workflow mendukung **Direct Assignment** & **Self-Claim Pool**, sekaligus mempertahankan aksi **`Alihkan`** & **`Ambil Alih`** di **Messenger Task**. | **`SS-017`** & **`SS-021`** selaras dengan model Hybrid *(lihat catatan limitasi live API untuk Open Pool pada laporan Phase 3)*. | Dokumentasi Bab 13.1 diperbarui ke Hybrid Final. |
| **`NBC-03`** | `Pending Documentation Decision` / `Pending Business Approval` *(Non-Blocker)* | **Keputusan Dokumentasi**: Terapkan **Dual-Label Cross-Reference** (`Mutasi Antar Samsat` ↔ `Mutasi Asal Samsat` dan `Mutasi Luar Daerah` ↔ `Mutasi Antar Daerah`) pada Bab 9, 16.4, 17.1, 17.4, & Glossary. | **`Can Proceed`** (`SS-007`, `SS-026`, `SS-027`, `SS-032`, `SS-034` menangkap label UI apa adanya; penyesuaian di teks & caption). | Terapkan update silang pada chapter terdampak; ajukan konfirmasi apakah di masa depan UI akan disatukan. |
| **`NBC-04`** | `Business Approval Required` → **`Can Proceed`** | Pertahankan alur target penyelesaian order di manual; susun tabel SLA hari resmi belakangan saat disetujui. | Tidak ada (`Can Proceed`). | Minta matriks SLA 8 layanan dari Lead Operasional untuk ditambahkan saat finalisasi teks Phase 3. |
| **`NBC-05`** | `Business Approval Required` → **`Can Proceed`** | Pertahankan panduan unggah syarat di Stage 3; tambahkan aturan pengecualian berkas menyusul setelah disetujui. | Tidak ada (`SS-011` `Can Proceed` dengan berkas dummy `"CONTOH DOKUMEN"`). | Konfirmasi kebijakan toleransi berkas menyusul di Stage 3 ke Lead Operasional. |
| **`NBC-06`** | `Business Approval Required` → **`Can Proceed`** | Dokumentasikan peringatan `Melebihi Harga Dasar` & penahanan `S > T`; cantumkan ambang batas konfirmasi pelanggan setelah diputuskan. | Tidak ada (`SS-013`, `SS-030` `Can Proceed` dgn skenario `FIN-SCN-06`). | Minta batas nominal/persentase toleransi selisih biaya dari SVP & Finance. |
| **`NBC-07`** | `Business Approval Required` *(SOP Revisi Order)* | Penjelasan order `Dibatalkan` → Cashback Refund tetap jalan; SOP detail pembatalan tengah jalan, koreksi order, & rollback menunggu arahan manajemen. | Stage 1–8 (`SS-009`..`SS-015`) **`Can Proceed`**; skenario refund `SS-039` **`Can Proceed`**. | Konfirmasi SOP pembatalan di tengah proses & rollback bersama SVP/Admin/Finance. |
| **`NBC-08`** | `Business Approval Required` → **`Can Proceed`** | Pertahankan prosedur Stage 7 & 8 sesuai sistem saat ini; tambahkan syarat khusus serah terima belum lunas setelah dikonfirmasi. | Tidak ada (`SS-015` `Can Proceed`). | Konfirmasi kebijakan serah terima berkas asli bagi order belum lunas ke SVP/Finance. |
| **`NBC-09`** | **Aligned (Visual Standard)**; `Pending Business Approval` (SOP 2FA/Sesi) | **Standar Keamanan & Masking Visual Ditetapkan** pada `10-SCREENSHOT-PRODUCTION-STANDARD.md` (100% data sintetis/masked, tanpa password/OTP/token/NIK/rekening nyata). Aturan lama sesi & kewajiban 2FA ditandai menunggu kebijakan keamanan. | **`Can Proceed`** untuk `SS-001`, `SS-003`, `SS-004`, `SS-036` dengan akun demo & data sintetis. | Terapkan masking checklist pada semua 42 capture Phase 3; konfirmasi SOP 2FA/sesi ke SVP. |
| **`NBC-10`** | **Aligned (Scenario Plan)**; `Pending Business Approval` (SOP Closing/Void) | **10 Skenario Sintetis Finance (`FIN-SCN-01`..`FIN-SCN-10`) Disiapkan** di `11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md` tanpa menyentuh DB produksi. Jadwal tutup buku & prosedur pengajuan Void ditandai menunggu persetujuan. | **`Can Proceed`** untuk seluruh `SS-023`..`SS-031` & `SS-039` menggunakan skenario sintetis terpadu. | Gunakan daftar `FIN-SCN-01`..`FIN-SCN-10` saat menyiapkan staging Phase 3; konfirmasi jadwal closing & SOP Void ke Lead Finance/SVP. |
| **`NBC-11`** | **Tema: `Approved (Final — Light Mode)`**; Booklet Kurir: `Pending Business Approval` | **Final (Tema)**: **Light Mode** ditetapkan sebagai standar resmi seluruh screenshot manual, dengan Desktop `1440×900`, Mobile `390×844`, dan format `SS-XXX-slug.png`. **Buku Saku Kurir (PDF Terpisah)** direkomendasikan terbit pasca-Phase 3. | **Pre-Capture Gate Tema Selesai**: Seluruh screenshot harus diambil dalam **Light Mode** secara konsisten. | Gunakan Light Mode pada seluruh eksekusi capture; konfirmasi terbitnya Buku Saku Kurir pasca-Phase 3. |

---

## 6. Deliverable E — Phase 3 Readiness Assessment

### 6.1 Ringkasan Kesiapan Produksi Screenshot (`42 Total ID`)

| Kategori Kesiapan | Jumlah | Daftar Screenshot ID | Keterangan |
|---|---|---|---|
| **Siap Diproduksi Begitu Tema Dikonfirmasi (`Can Proceed` setelah Gate `NBC-11` Light Mode)** | **40 ID** | `SS-001` s.d. `SS-016`, `SS-018` s.d. `SS-037`, `SS-039` s.d. `SS-042` | Seluruh skenario, halaman, viewport (`1440×900` / `390×844`), aturan masking, dan 10 skenario Finance sintetis telah lengkap siap dieksekusi di staging bersih. |
| **Tertunda / Menunggu Keputusan Spesifik (`Screenshot Blocker` / `Conditional`)** | **2 ID** | **`SS-017`** (*Daftar Tugas*) dan **`SS-038`** (*Dashboard Messenger*) | **`SS-017`** menunggu keputusan `NBC-02` (Pool + Direct vs Direct Only); **`SS-038`** menunggu konfirmasi `NBC-01` (apakah ringkasan terpadu saat ini menjadi tampilan final). |

### 6.2 Klasifikasi NBC: Blocker vs Pasca-Screenshot
- **Blocker Sebelum Menekan Tombol Capture di Phase 3 (Harus Dikonfirmasi Paling Awal)**:
  1. **`NBC-11` (Konfirmasi Tema Light Mode vs Dark Mode)** — menyangkut konsistensi visual seluruh 42 screenshot.
  2. **`NBC-02` (Kebijakan Task Pool Kurir)** — menentukan apakah `Kolam Tugas Terbuka` tampil di `SS-017`.
  3. **`NBC-01` (Desain Layar Dashboard Messenger)** — menentukan apakah `SS-038` diambil dari tampilan ringkasan saat ini.
- **Dapat Diselesaikan Paralel atau Setelah Screenshot Diambil (`Non-Screenshot Blocker`)**:
  - **`NBC-03`** *(penamaan Mutasi — sudah tertangani lewat pendekatan Dual-Label di teks manual; tidak menghalangi capture UI saat ini)*, **`NBC-04`** *(SLA hari)*, **`NBC-05`** *(toleransi dokumen Stage 3)*, **`NBC-06`** *(persentase batas selisih biaya)*, **`NBC-07`** *(SOP pembatalan/koreksi/rollback)*, **`NBC-08`** *(serah terima belum lunas Stage 7)*, **`NBC-09` SOP** *(lama sesi/2FA)*, **`NBC-10` SOP** *(jadwal closing/prosedur minta Void)*, serta **`NBC-11` Buku Saku Kurir** *(keputusan ekstraksi PDF pasca-capture)*.

### 6.3 Rekomendasi Langkah Eksekusi Menuju Phase 3
1. **Rapat Keputusan Cepat (30 Menit) untuk 3 Gate Awal**: Mintakan persetujuan manajemen atas **`NBC-11` (Light Mode sebagai standar capture)**, **`NBC-02` (Opsi A vs Opsi B untuk Daftar Tugas kurir)**, dan **`NBC-01` (Opsi A Dashboard Messenger saat ini)**.
2. **Eksekusi Capture Gelombang 1 (`40 ID` atau `42 ID` jika 3 gate disetujui)**: Siapkan dataset staging 100% sintetis sesuai `10-SCREENSHOT-PRODUCTION-STANDARD.md` dan `11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md` (`FIN-SCN-01`..`FIN-SCN-10`), lalu ambil gambar sesuai urutan modul dengan penamaan `SS-XXX-slug.png`.
3. **Finalisasi Keputusan SOP (`NBC-04` s.d. `NBC-10` & Buku Saku `NBC-11`)**: Sisipkan angka SLA, ambang toleransi, jadwal closing, dan aturan SOP yang sudah disahkan manajemen ke dalam placeholder callout masing-masing bab tanpa perlu mengambil ulang screenshot utama.
4. **Kompilasi & Review Akhir**: Ganti seluruh `[SCREENSHOT SS-XXX — ...]` di `01`..`06` dengan gambar beranotasi, lakukan UAT lintas 4 peran, dan rilis **`User Manual Admin SUN89 v1.0`** *(beserta **Buku Saku Kurir PDF** jika disetujui)*.
