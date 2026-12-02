# Laporan Pembuatan 3 Buku Panduan Praktis Pengguna — Admin SUN89 Biro Jasa (`v1.0 Final`)

## 1. Ringkasan Tiga Buku Panduan yang Dibuat

Sebanyak **3 buku panduan operasional praktis (*screenshot-first*)** telah selesai disusun dalam format Markdown (`.md`) dan dipublikasikan ke dalam format PDF siap-bagikan (`.pdf`) di direktori `docs/user-manual/practical-guides/`:

| Buku | Judul Publikasi | Berkas Sumber Markdown | Berkas Publikasi PDF | Jumlah Halaman PDF | Jumlah Gambar Disematkan | Bookmark PDF |
|---|---|---|---|---|---|---|
| **BOOK 1** | **SUN89 ADMIN — PANDUAN PRAKTIS ADMIN / SPV**<br>*(Panduan Langkah demi Langkah untuk Mengelola Operasional)* | [`SUN89-Panduan-Praktis-Admin-SPV.md`](./SUN89-Panduan-Praktis-Admin-SPV.md) | `SUN89-Panduan-Praktis-Admin-SPV.pdf` *(output build)* | **`15` halaman A4** | `26` gambar (`24` file PNG unik) | `48` bookmark |
| **BOOK 2** | **SUN89 ADMIN — PANDUAN PRAKTIS FINANCE**<br>*(Panduan Langkah demi Langkah untuk Mengelola Keuangan)* | [`SUN89-Panduan-Praktis-Finance.md`](./SUN89-Panduan-Praktis-Finance.md) | `SUN89-Panduan-Praktis-Finance.pdf` *(output build)* | **`15` halaman A4** | `18` gambar (`18` file PNG unik) | `38` bookmark |
| **BOOK 3** | **SUN89 ADMIN — PANDUAN PRAKTIS MESSENGER**<br>*(Panduan Langkah demi Langkah Menjalankan Tugas)* | [`SUN89-Panduan-Praktis-Messenger.md`](./SUN89-Panduan-Praktis-Messenger.md) | `SUN89-Panduan-Praktis-Messenger.pdf` *(output build)* | **`15` halaman A4** | `13` gambar (`6` file PNG unik) | `34` bookmark |

### Daftar Lengkap Berkas Output (`docs/user-manual/practical-guides/`)
1. `docs/user-manual/practical-guides/SUN89-Panduan-Praktis-Admin-SPV.md`
2. `docs/user-manual/practical-guides/SUN89-Panduan-Praktis-Admin-SPV.pdf`
3. `docs/user-manual/practical-guides/SUN89-Panduan-Praktis-Finance.md`
4. `docs/user-manual/practical-guides/SUN89-Panduan-Praktis-Finance.pdf`
5. `docs/user-manual/practical-guides/SUN89-Panduan-Praktis-Messenger.md`
6. `docs/user-manual/practical-guides/SUN89-Panduan-Praktis-Messenger.pdf`
7. `docs/user-manual/practical-guides/README.md`
8. `docs/user-manual/practical-guides/CREATION-REPORT.md`

---

## 2. Sumber Kebenaran (*Source of Truth*) yang Digunakan

Ketiga buku panduan praktis ini disusun murni berdasarkan dokumentasi resmi **SUN89 Admin User Manual `v1.0 Final`** yang telah dirilis di `docs/user-manual/`:

- [`../00-MASTER-USER-MANUAL.md`](../00-MASTER-USER-MANUAL.md)
- [`../01-GENERAL-APPLICATION-DAN-DASHBOARD.md`](../01-GENERAL-APPLICATION-DAN-DASHBOARD.md)
- [`../02-ORDER-MANAGEMENT.md`](../02-ORDER-MANAGEMENT.md)
- [`../03-MESSENGER.md`](../03-MESSENGER.md)
- [`../04-FINANCE.md`](../04-FINANCE.md)
- [`../05-MASTER-DATA-DAN-MANAJEMEN.md`](../05-MASTER-DATA-DAN-MANAJEMEN.md)
- [`../06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md`](../06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md)
- [`../07-SCREENSHOT-MAPPING.md`](../07-SCREENSHOT-MAPPING.md)
- [`../08-NEEDS-BUSINESS-CONFIRMATION.md`](../08-NEEDS-BUSINESS-CONFIRMATION.md)
- `../SUN89-Admin-User-Manual-v1.0-Final.pdf` *(edisi PDF rilis, dikeluarkan dari Git)*

Seluruh nama menu, tab, tombol, kolom formulir, tahapan alur kerja, label status, serta batas hak akses per peran mengikuti dokumentasi sumber secara akurat tanpa penambahan fitur spekulatif dan tanpa menyertakan seksi riwayat pengiriman email (SMTP).

---

## 3. Rincian Prosedur & Aset Screenshot per Buku

### 3.1 BOOK 1 — SUN89 ADMIN: PANDUAN PRAKTIS ADMIN / SPV (`15` Halaman)

| Halaman | Topik & Prosedur yang Dicakup | Aset Screenshot (`../assets/screenshots/`) |
|---|---|---|
| **Halaman 1** | Sampul Buku 1 (`SUN89 ADMIN — PANDUAN PRAKTIS ADMIN / SPV`) | — |
| **Halaman 2** | Cara Menggunakan Panduan, Pembagian Wewenang Admin vs. SVP, & Daftar Isi Interaktif | — |
| **Halaman 3** | Login ke Sistem & Mengenal Halaman Dashboard Utama (`/dashboard`) | `SS-001-login-page.png`, `SS-006-dashboard-utama.png` |
| **Halaman 4** | Navigasi Sidebar & Header (`LIVE` / `Reload`), Profil, Ganti Sandi, & Pengaturan Notifikasi (*Khusus SVP*) | `SS-002-header-sidebar-livesync.png`, `SS-004-pengaturan-akun-notifikasi.png` |
| **Halaman 5** | Melihat dan Mencari Order Aktif (`Order Tracking`) & Riwayat Order Selesai (`Rekap Order`) | `SS-009-order-tracking-stage-1-verifikasi.png`, `SS-016-order-history-rekap.png` |
| **Halaman 6** | Membuat Order Baru: Langkah 1 (Data Pelanggan & Kendaraan) & Langkah 2 (Syarat Berkas & Cara Bayar) | `SS-007-buat-order-step-1.png`, `SS-008-buat-order-step-2-ringkasan.png` |
| **Halaman 7** | Mengelola & Memperbarui Order: Stage 1 Verifikasi, Stage 2 Penjadwalan, Stage 3 Verifikasi Dokumen, & Stage 4 Proses Samsat | `SS-010-order-tracking-stage-2-penjadwalan.png`, `SS-011-order-tracking-stage-3-verifikasi-dokumen.png` |
| **Halaman 8** | Memantau Status Order, Rekonsiliasi Biaya Stage 5 (`Verifikasi Ulang`), & Persetujuan Stage 6 (`Supervisi` — *Khusus SVP*) | `SS-013-order-tracking-stage-5-verifikasi-ulang.png`, `SS-014-order-tracking-stage-6-supervisi.png` |
| **Halaman 9** | Aktivitas Administrasi Order: Stage 7 Pengantaran/Serah Terima Loket, Stage 8 Pengurusan Selesai, & Cetak Arsip A4 | `SS-015a-order-tracking-stage-7-pengantaran.png`, `SS-015b-order-tracking-stage-8-pengurusan-selesai.png` |
| **Halaman 10** | Memantau Operasional Lapangan: `Messenger Task` (`Tugaskan`, `Alihkan`, `Ambil Alih`) & `Messenger History` | `SS-021-messenger-task-admin.png`, `SS-022-messenger-history.png` |
| **Halaman 11** | Master Data: Mengelola Master Layanan (`8` Layanan) & Wilayah / Kantor Pelayanan Samsat | `SS-032-master-data-layanan.png`, `SS-042-master-data-wilayah-samsat.png` |
| **Halaman 12** | Master Data: Metode Pembayaran, Biaya Layanan (`Tarif Khusus`), & Harga Dasar Samsat (`STANDAR NASIONAL`) | `SS-033-master-data-metode-pembayaran.png`, `SS-034-master-data-biaya-layanan-kalkulator.png`, `SS-035-master-data-harga-dasar-samsat.png` |
| **Halaman 13** | Manajemen Data Karyawan (`DDMMYYYY`) & Manajemen Pengguna (`Pengguna Internal`, `Pelanggan Web`, `Reset Kata Sandi`, `Hapus Permanen` *Khusus SVP*) | `SS-036a-manajemen-karyawan.png`, `SS-036b-manajemen-pengguna.png` |
| **Halaman 14** | Manajemen Hak Akses (`LIHAT` / `KELOLA` — *Khusus SVP*) & Pemeriksaan Riwayat Aktivitas (`/manajemen/riwayat-aktivitas`) | `SS-040-manajemen-hak-akses.png`, `SS-041-manajemen-riwayat-aktivitas.png` |
| **Halaman 15** | Menindaklanjuti Notifikasi Operasional (`/notifikasi`) & Tabel Solusi Kendala Umum Admin / SPV | `SS-005-notifikasi-dan-riwayat.png` |

---

### 3.2 BOOK 2 — SUN89 ADMIN: PANDUAN PRAKTIS FINANCE (`15` Halaman)

| Halaman | Topik & Prosedur yang Dicakup | Aset Screenshot (`../assets/screenshots/`) |
|---|---|---|
| **Halaman 1** | Sampul Buku 2 (`SUN89 ADMIN — PANDUAN PRAKTIS FINANCE`) | — |
| **Halaman 2** | Cara Menggunakan Panduan, Batas Akses Peran Finance vs. SVP, & Daftar Isi Interaktif | — |
| **Halaman 3** | Login ke Sistem & Membaca Informasi Keuangan pada Dashboard Utama (`/dashboard`) | `SS-001-login-page.png`, `SS-006-dashboard-utama.png` |
| **Halaman 4** | Mengenal Navigasi Sidebar Finance & Peta 8 Submenu Keuangan Harian | `SS-002-header-sidebar-livesync.png` |
| **Halaman 5** | Melihat & Mengekspor Ringkasan Keuntungan per Layanan/Saluran Kas pada Menu **Profit** (`/finance/profit`) | `SS-023-finance-profit.png` |
| **Halaman 6** | Mengelola **Kas Messenger**: Tab `Buku Kas Messenger` (*Top-Up*) & Tab `Pengajuan Biaya Operasional` (`Tinjau & Setujui`, `Cairkan Kas`) | `SS-024a-finance-kas-messenger-buku.png`, `SS-024b-finance-kas-messenger-pengajuan.png` |
| **Halaman 7** | Mencatat Pemasukan (*Debit*) & Pengeluaran (*Kredit*) Operasional pada **Kas Kantor** (`/finance/kas-kantor`) | `SS-025-finance-kas-kantor.png` |
| **Halaman 8** | Mencari, Memeriksa Halaman Detail Transaksi, & Mencetak Ringkasan A4 pada **Data Penjualan** (`8` Kategori Layanan) | `SS-026-finance-data-penjualan.png`, `SS-028-finance-detail-penjualan.png` |
| **Halaman 9** | Menagih via WhatsApp, Mencetak **Invoice A5**, Mencatat Pelunasan (`Bayar / Lunasi`), & Mencetak **Kwitansi A5** pada **Belum & Kurang Bayar** | `SS-029-finance-belum-kurang-bayar-a5.png` |
| **Halaman 10** | Memantau Transaksi Tertahan & Melacak Posisi Order (`Lacak`) pada **Profit Terpending** (`/finance/profit-pending`) | `SS-030-finance-profit-terpending.png` |
| **Halaman 11** | Mencairkan Kelebihan Bayar / Refund Order Batal (`Cairkan`), Mencetak **Voucher Refund A5**, & Arsip pada **Cashback Terpending** | `SS-039-finance-cashback-terpending.png` |
| **Halaman 12** | Membaca Laporan **Laba Rugi Bersih**, 3 Sakelar Simulasi Komponen Pending, & Rincian *Drill-Down* Transaksi (`/finance/laba-rugi`) | `SS-031-finance-laba-rugi-drilldown.png` |
| **Halaman 13** | Pengelolaan Transaksi: Formulir 3-Tab Multi-Draft Data Penjualan & Pengelolaan **Metode Pembayaran** (`/master-data/metode-pembayaran`) | `SS-027-finance-form-tambah-edit-3tab.png`, `SS-033-master-data-metode-pembayaran.png` |
| **Halaman 14** | Monitoring & Pengecekan Lintas Modul dalam Mode Lihat: `Order Tracking`, `Rekap Order`, & `Messenger History` | `SS-016-order-history-rekap.png`, `SS-022-messenger-history.png` |
| **Halaman 15** | Memantau Notifikasi Tagihan (`/notifikasi`) & Tabel Solusi Kendala Umum Finance | `SS-005-notifikasi-dan-riwayat.png` |

---

### 3.3 BOOK 3 — SUN89 ADMIN: PANDUAN PRAKTIS MESSENGER (`15` Halaman — Terbagi atas 4 Area Kerja Utama)

| Halaman | Bagian / Area Kerja & Prosedur yang Dicakup | Aset Screenshot (`../assets/screenshots/`) |
|---|---|---|
| **Halaman 1** | Sampul Buku 3 (`SUN89 ADMIN — PANDUAN PRAKTIS MESSENGER`) | — |
| **Halaman 2** | Cara Menggunakan Panduan, Peta 4 Area Kerja Utama Messenger di Ponsel, & Daftar Isi Interaktif | — |
| **Halaman 3** | Login di Ponsel & Mengenal **Dashboard Messenger** (`/messenger/dashboard`) serta Bar Navigasi **Messenger Workspace** | `SS-001-login-page.png`, `SS-038-dashboard-messenger.png` |
| **Halaman 4** | **BAGIAN A — DAFTAR TUGAS:** Mengenal Tab `Daftar Tugas` (*Tugas Ditugaskan kepada Anda* vs. *Tugas Tersedia — Ambil Sendiri*) | `SS-017-messenger-workspace-daftar-tugas.png` |
| **Halaman 5** | **BAGIAN A — DAFTAR TUGAS:** Memeriksa `Lihat Tugas & Persyaratan`, Menerima/Menolak Tugas Khusus, & Mengambil Tugas Kolam Terbuka | `SS-017-messenger-workspace-daftar-tugas.png` |
| **Halaman 6** | **BAGIAN B — ANTAR/JEMPUT:** Mengenal Tab `Antar/Jemput` & 3 Jenis Kartu Tugas Perjalanan Kurir | `SS-018-messenger-workspace-antar-jemput.png` |
| **Halaman 7** | **BAGIAN B — ANTAR/JEMPUT:** Menjalankan `Jemput Dokumen`, `Jemput Hasil Samsat` (`Dokumen Diserahkan ke Kantor`), & `Pengantaran Dokumen` | `SS-018-messenger-workspace-antar-jemput.png` |
| **Halaman 8** | **BAGIAN C — PROSES SAMSAT:** Mengenal Layar Rincian `Proses Samsat` (Bilah Progres, Kartu Komponen, & Bilah Aksi Bawah) | `SS-019-messenger-workspace-proses-samsat.png` |
| **Halaman 9** | **BAGIAN C — PROSES SAMSAT:** Menjalankan Komponen di Kantor Samsat (`Mulai Proses`, `Ubah Biaya`, & `Selesai` per Komponen) | `SS-019-messenger-workspace-proses-samsat.png` |
| **Halaman 10** | **BAGIAN C — PROSES SAMSAT:** Menyimpan Progres Harian (`Simpan Progres`) & Menyelesaikan Seluruh Proses Samsat (`Proses Selesai` → `Saya Bawa ke Kantor`) | `SS-019-messenger-workspace-proses-samsat.png` |
| **Halaman 11** | **BAGIAN D — PENGAJUAN BIAYA:** Mengenal Tab `Pengajuan Biaya` & Aturan Pemisahan Biaya Operasional Kurir vs. Biaya Pajak Samsat | `SS-020-messenger-workspace-pengajuan-biaya.png` |
| **Halaman 12** | **BAGIAN D — PENGAJUAN BIAYA:** Langkah demi Langkah Mengirim Klaim Biaya Operasional (`+ Ajukan Biaya` + Foto Struk) | `SS-020-messenger-workspace-pengajuan-biaya.png` |
| **Halaman 13** | **BAGIAN D — PENGAJUAN BIAYA:** Memantau Arti Status Klaim (`Diajukan`, `Disetujui`, `Ditolak`, `Dibayar`) | `SS-020-messenger-workspace-pengajuan-biaya.png` |
| **Halaman 14** | **BAGIAN E — PENUTUP OPERASIONAL:** Hubungan Pencatatan `Kas Messenger` dengan Rekap `KLAIM CAIR` pada Dashboard Pribadi Kurir | `SS-038-dashboard-messenger.png` |
| **Halaman 15** | **BAGIAN E — PENUTUP OPERASIONAL:** Solusi Kendala Umum Lapangan & Checklist Kerja Harian Messenger | — |

---

## 4. Metode Pembuatan PDF & Hasil Inspeksi Kualitas

### 4.1 Metode Generasi PDF
Ketiga PDF dihasilkan menggunakan skrip generator terkendali yang:
1. Mengompilasi sumber Markdown masing-masing buku ke dalam struktur HTML/CSS A4 Portrait (`@page { size: A4 portrait; margin: 13.5mm 13mm 13.5mm 13mm; }`) dengan pemisahan halaman eksplisit per `# HALAMAN N` (`page-break-before: always`) dan tata letak **screenshot-first** (`Judul → Kalimat Pengantar Singkat → Screenshot + Caption → Langkah Bernomor`).
2. Merender HTML menjadi PDF vektor beresolusi penuh menggunakan **Google Chrome Headless** (`--headless=new --print-to-pdf --no-pdf-header-footer`).
3. Menyuntikkan *running header*, *running footer* (`Halaman X dari 15`), metadata dokumen, serta *outline bookmarks* PDF berjenjang melalui **PyMuPDF (`fitz`)**.

### 4.2 Hasil Inspeksi Dokumen & Visual
Pemeriksaan otomatis dan inspeksi visual langsung pada halaman pratinjau `140 DPI` (`Halaman 1, 2, 6, 7, 12, 15` pada Buku 1; `Halaman 1, 6, 9, 12, 15` pada Buku 2; `Halaman 1, 2, 4, 7, 9, 12, 15` pada Buku 3) mengonfirmasi:
- **Ketepatan Jumlah Halaman:** Ketiga buku memiliki jumlah halaman **tepat `15` halaman** (`HAL_MAP: {2: 2, 3: 3, ..., 15: 15}`), tanpa halaman kosong (`BLANKS: []`) dan tanpa halaman yang meluber (*overflow*).
- **Keterbacaan & Desain Screenshot-First:** Seluruh prosedur menampilkan gambar layar sebelum langkah instruksi bernomor. Rasio aspek gambar terjaga (`object-fit: contain`), lingkaran anotasi merah (`①`, `②`, `③`) terbaca jelas, dan caption selalu menyatu dengan gambar (`break-inside: avoid`).
- **Pemisahan Empat Area Kerja Messenger (Buku 3):** Keempat area kerja utama kurir (**BAGIAN A: Daftar Tugas**, **BAGIAN B: Antar/Jemput**, **BAGIAN C: Proses Samsat**, dan **BAGIAN D: Pengajuan Biaya**) terpisah secara visual dan editorial dengan lencana bagian (`bagian-pill`), kotak pengantar area kerja, serta halaman khusus masing-masing.
- **Keakuratan Tautan & Bookmark:** Seluruh baris Daftar Isi pada Halaman 2 di ketiga buku dapat diklik menuju halaman tujuan (`32` tautan internal di Buku 1, `28` tautan di Buku 2, `40` tautan di Buku 3), seluruh tautan Markdown valid (`0` broken links), dan `0` kemunculan seksi SMTP (`SMTP: []`).

---

## 5. Batasan yang Diketahui & Item Menunggu Konfirmasi Bisnis (`[TBD]`)

### 5.1 Batasan Dokumentasi
- Ketiga buku panduan praktis ini berfokus pada langkah operasional sehari-hari (*how to do the work*) untuk pengguna non-teknis. Pembahasan mendalam mengenai matriks lintas-modul lengkap, glosarium sistem penuh, dan skenario rekonsiliasi kompleks tetap mengacu pada dokumen induk [`../00-MASTER-USER-MANUAL.md`](../00-MASTER-USER-MANUAL.md)–[`../06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md`](../06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md).
- Sesuai pedoman publikasi yang berlaku, seksi khusus `Riwayat Pengiriman Email (SMTP)` tidak disertakan di dalam ketiga buku panduan praktis ini.

### 5.2 Daftar Kebijakan yang Masih Menunggu Konfirmasi Tertulis Manajemen (`[TBD]`)
Seluruh kebijakan bisnis yang masih berstatus *Pending Business Approval* pada register [`../08-NEEDS-BUSINESS-CONFIRMATION.md`](../08-NEEDS-BUSINESS-CONFIRMATION.md) tidak diasumsikan secara sepihak, melainkan ditandai secara jujur sebagai *(menunggu konfirmasi kebijakan perusahaan / manajemen)* pada halaman terkait:
- **`NBC-03`**: Penyeragaman istilah layanan mutasi antara modul Order/Master Data (`Mutasi Antar Samsat` & `Mutasi Luar Daerah`) dan modul Finance (`Mutasi Asal Samsat` & `Mutasi Antar Daerah`).
- **`NBC-04`**: Target jumlah hari komitmen penyelesaian (SLA) baku per jenis layanan.
- **`NBC-05`**: Kebijakan pengecualian dokumen persyaratan berlabel **Wajib** yang menyusul pada Stage 3.
- **`NBC-06`**: Batas toleransi nominal/persentase selisih biaya **`Anomali Biaya (S > T)`** pada Stage 5, Stage 6, dan Profit Terpending.
- **`NBC-07`**: SOP resmi pembatalan order saat proses Samsat berjalan serta prosedur pengembalian tahap (*rollback*).
- **`NBC-08`**: Kebijakan penyerahan dokumen hasil asli di Stage 7/8 untuk order yang masih berstatus *Belum Bayar* atau *Kurang Bayar*.
- **`NBC-09`**: Kebijakan durasi sesi *Ingat saya*, kewajiban 2FA OTP per peran, dan saluran resmi penyampaian kata sandi hasil reset (`DDMMYYYY`).
- **`NBC-10`**: Jadwal resmi tutup buku bulanan Finance dan alur permohonan persetujuan `Void` dari staf Finance kepada SVP.

---

## 6. Konfirmasi Integritas Ruang Lingkup & Kepatuhan Kebijakan

- **Tidak Ada Perubahan Kode Aplikasi & Aset Sumber:** Kode sumber aplikasi (backend/frontend), database, berkas `.env`, kredensial operasional, infrastruktur staging, aset screenshot sumber (`assets/screenshots/` & `raw/`), dokumen manual utama (`00`–`08`), PDF utama (`SUN89-Admin-User-Manual-v1.0-Final.pdf` & edisi 30 halaman), serta direktori `quick-guide/` **100% tidak diubah**.
- **Kepatuhan Penuh terhadap *Strict No-Testing Policy*:** Tidak ada eksekusi *unit test*, *integration test*, *E2E test*, *Playwright*, *browser automation*, *build*, *lint*, *typecheck*, maupun *application runtime startup* selama pengerjaan tugas ini. Pemeriksaan dilakukan murni melalui inspeksi dokumen dan pratinjau PDF statis.
