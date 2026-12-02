# USER MANUAL — ADMIN SUN89 BIRO JASA

**Panduan Operasional Lengkap Sistem Administrasi & Layanan Biro Jasa SUN89**

---

## 1. Informasi Dokumen (Document Information)

| Atribut Dokumen | Keterangan |
|---|---|
| **Nama Dokumen** | Master User Manual — Admin SUN89 Biro Jasa |
| **Versi Dokumen** | `v1.0` (`v1.0 Final`) |
| **Status Rilis** | `Final` (`Released`) |
| **Hasil Business Review** | `Approved — No Feedback` *(Nama peninjau, tanda tangan formal, & tanggal review spesifik: `Not recorded`)* |
| **Tanggal Rilis Final** | 19 November 2026 |
| **Ruang Lingkup Sistem** | Aplikasi Web Operasional Internal Admin SUN89 (Desktop Shell & Dedicated Messenger Mobile Workspace) |
| **Target Pengguna** | SVP (`administrator`), Admin Operasional (`admin`), Finance (`finance`), Messenger/Kurir (`messenger`) |
| **Basis Sumber** | Audit Phase 1, Drafting Phase 2, Produksi & Audit Screenshot Phase 3 (`SS-001`–`SS-042`), Remediasi Editorial (`MIN-01`–`MIN-09`), Finalisasi `v1.0 RC` (Phase 4), & Review Pemangku Kepentingan (Phase 5–6) |
| **Status Kebijakan Bisnis** | **Manual Disetujui Rilis (`Released`) dengan Batasan Terdokumentasi:** `NBC-01`, `NBC-02`, & `NBC-11 (Tema Light Mode)` berstatus **Final Approved**; sedangkan butir **`NBC-03`–`NBC-10`**, **Buku Saku Kurir (`NBC-11`)**, penanda **`[TBD]`**, serta temuan tertunda (`MIN-10`, `MIN-11`, `APP-01`, `OBS-03`, `OBS-04`) tetap dicatat transparan pada register terkait (lihat `08-NEEDS-BUSINESS-CONFIRMATION.md` & `25-PHASE6-V1-FINAL-RELEASE-REPORT.md`). |

### Log Perubahan Dokumen

| Versi | Tanggal | Ringkasan Perubahan | Penyusun |
|---|---|---|---|
| `0.1` | 19 Nov 2026 | Penyusunan blueprint, inventaris modul, workflow, matriks RBAC, dan rencana screenshot (Phase 1). | Tim Dokumentasi Sistem |
| `0.9` | 19 Nov 2026 | Penyusunan draft substantif seluruh bab User Manual, pemetaan screenshot, dan daftar konfirmasi bisnis (Phase 2). | Tim Dokumentasi Sistem |
| `1.0-RC` | 19 Nov 2026 | Integrasi penuh 45 screenshot Phase 3 (`SS-001`–`SS-042`, Light Mode), audit kualitas Batch A & B, remediasi editorial `MIN-01`–`MIN-09`, serta penyelarasan metadata Release Candidate (`NBC-03`–`NBC-10` tetap pending konfirmasi bisnis). | Tim Dokumentasi Sistem |
| `1.0 Final` | 19 Nov 2026 | Finalisasi rilis `v1.0 Final` (`Released`) berdasarkan hasil Business Review (`Approved — No Feedback`), dengan tetap menjaga status pending pada `NBC-03`–`NBC-10`, Buku Saku Kurir, `[TBD]`, dan temuan tertunda (`MIN-10`, `MIN-11`, `APP-01`, `OBS-03`, `OBS-04`). | Tim Dokumentasi Sistem |

### Konvensi Penulisan Manual

Agar mudah diikuti di lapangan, seluruh dokumen dalam paket manual ini menggunakan konvensi berikut:

- **Teks Tebal (`**Nama Tombol**`)**: Menunjukkan nama menu, tab, tombol, status, atau kolom persis seperti yang tampil pada layar aplikasi.
- **Format Role Pengguna**: Konsisten menggunakan istilah **SVP (`administrator`)**, **Admin Operasional (`admin`)**, **Finance (`finance`)**, dan **Messenger/Kurir (`messenger`)**.
- **Kotak Penanda (Callout)**:
  - `> **Catatan / Tips**:` Informasi pembantu atau kiat percepatan kerja.
  - `> **Aturan Bisnis**:` Ketentuan operasional atau keuangan yang wajib dipenuhi agar proses berlanjut.
  - `> **Perhatian**:` Dampak permanen atau perubahan status lintas modul.
  - `> **Needs Business Confirmation**:` Penanda internal untuk kebijakan operasional (`NBC-03`–`NBC-10`, *Buku Saku Kurir*, `[TBD]`) yang dicatat tetap terbuka (`Pending`) meskipun paket manual `v1.0 Final` telah disetujui untuk dirilis.
- **Aset Screenshot (`SS-001` – `SS-042`)**: Seluruh 45 tangkapan layar aktual (**Light Mode**, `#DC2626` anotasi) telah disematkan pada masing-masing subbab melalui `assets/screenshots/` sesuai [07-SCREENSHOT-MAPPING.md](./07-SCREENSHOT-MAPPING.md).

---

## 2. Daftar Isi Final (Finalized Table of Contents)

| Struktur | Judul Bab / Bagian | File Dokumen | Target Role Utama | Prioritas |
|---|---|---|---|---|
| **Bagian 1** | Cover | [00-MASTER-USER-MANUAL.md](./00-MASTER-USER-MANUAL.md) | Semua Role | P1 |
| **Bagian 2** | Informasi Dokumen (Document Information) | [00-MASTER-USER-MANUAL.md](./00-MASTER-USER-MANUAL.md) | Semua Role | P1 |
| **Bagian 3** | Daftar Isi Final (Finalized TOC) | [00-MASTER-USER-MANUAL.md](./00-MASTER-USER-MANUAL.md) | Semua Role | P1 |
| **Bagian 4** | Pendahuluan (Introduction) | [00-MASTER-USER-MANUAL.md](./00-MASTER-USER-MANUAL.md) | Semua Role | P1 |
| **Bagian 5** | Gambaran Umum Sistem (System Overview) | [00-MASTER-USER-MANUAL.md](./00-MASTER-USER-MANUAL.md) | Semua Role | P1 |
| **Bagian 6** | Peran & Tanggung Jawab (Roles & Responsibilities) | [00-MASTER-USER-MANUAL.md](./00-MASTER-USER-MANUAL.md) | Semua Role | P1 |
| **Bab 7** | Panduan Aplikasi Umum (General Application Guide) | [01-GENERAL-APPLICATION-DAN-DASHBOARD.md](./01-GENERAL-APPLICATION-DAN-DASHBOARD.md) | Semua Role | P1 |
| **Bab 8** | Dashboard Utama | [01-GENERAL-APPLICATION-DAN-DASHBOARD.md](./01-GENERAL-APPLICATION-DAN-DASHBOARD.md) | SVP, Admin, Finance | P1 |
| **Bab 9** | Manajemen Order: Buat Order (`Buat Order Baru`) & Estimasi Biaya | [02-ORDER-MANAGEMENT.md](./02-ORDER-MANAGEMENT.md) | SVP, Admin | P1 |
| **Bab 10** | Order Tracking Stage 1–8 | [02-ORDER-MANAGEMENT.md](./02-ORDER-MANAGEMENT.md) | SVP, Admin, Finance *(lihat)* | P1 |
| **Bab 11** | Rekap Order (`Order History`) | [02-ORDER-MANAGEMENT.md](./02-ORDER-MANAGEMENT.md) | SVP, Admin, Finance *(lihat)* | P2 |
| **Bab 12** | **Dashboard Messenger** *(Ringkasan & Indikator Kurir)* | [03-MESSENGER.md](./03-MESSENGER.md) | Messenger/Kurir | P2 |
| **Bab 13** | Messenger Workspace (Daftar Tugas, Antar/Jemput, Proses Samsat, Pengajuan Biaya) | [03-MESSENGER.md](./03-MESSENGER.md) | Messenger/Kurir | P2 |
| **Bab 14** | Messenger Task (Monitoring, Penugasan, Pengalihan & Ambil Alih) | [03-MESSENGER.md](./03-MESSENGER.md) | SVP, Admin | P2 |
| **Bab 15** | Messenger History (Direktori, Kinerja & Riwayat Klaim) | [03-MESSENGER.md](./03-MESSENGER.md) | SVP, Admin, Finance *(lihat)*, Messenger *(pribadi)* | P2 |
| **Bab 16** | Modul Finance (8 Submodul Individual: Profit, Kas Messenger, Kas Kantor, Data Penjualan, Belum & Kurang Bayar, Profit Terpending, Cashback Terpending, Laba Rugi) | [04-FINANCE.md](./04-FINANCE.md) | SVP, Finance, Admin *(terbatas)* | P2–P3 |
| **Bab 17** | Master Data (Layanan, Wilayah & Samsat, Metode Pembayaran, Biaya Layanan, Harga Dasar Samsat) | [05-MASTER-DATA-DAN-MANAJEMEN.md](./05-MASTER-DATA-DAN-MANAJEMEN.md) | SVP, Admin, Finance *(Metode Bayar)* | P1 |
| **Bab 18** | Manajemen (Data Karyawan, Manajemen Pengguna, Hak Akses, Riwayat Aktivitas) | [05-MASTER-DATA-DAN-MANAJEMEN.md](./05-MASTER-DATA-DAN-MANAJEMEN.md) | SVP, Admin *(terbatas)* | P3 |
| **Bab 19** | Panduan Alur Kerja Lintas Modul (Workflow 1–5) | [06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md](./06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md) | Semua Role | P1–P3 |
| **Bab 20** | Frequently Asked Questions (FAQ) & Troubleshooting | [06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md](./06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md) | Semua Role | P4 |
| **Bab 21** | Glossary (Kamus Istilah & Status) | [06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md](./06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md) | Semua Role | P4 |
| **Bab 22** | Appendix & Reference (Matriks Akses, Cetak A5/A4, Ekspor, Order Website) | [06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md](./06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md) | SVP, Admin, Finance | P4 |
| **Lampiran Kerja** | Pemetaan & Status Screenshot (`SS-001` s.d. `SS-042`) | [07-SCREENSHOT-MAPPING.md](./07-SCREENSHOT-MAPPING.md) | Tim Dokumentasi | — |
| **Lampiran Kerja** | Daftar *Needs Business Confirmation* | [08-NEEDS-BUSINESS-CONFIRMATION.md](./08-NEEDS-BUSINESS-CONFIRMATION.md) | Manajemen / Pemilik Proses | — |
| **Lampiran Kerja** | Phase 2 Drafting Summary & Rencana Phase 3 | [09-PHASE2-DRAFTING-SUMMARY.md](./09-PHASE2-DRAFTING-SUMMARY.md) | Tim Dokumentasi & Reviewer | — |

---

## 3. Pendahuluan (Introduction)

### 3.1 Tujuan User Manual
User Manual **Admin SUN89 Biro Jasa** disusun sebagai panduan operasional resmi bagi seluruh tim internal SUN89 dalam mengelola pemesanan pengurusan dokumen kendaraan bermotor (STNK, BPKB, Pajak Tahunan, Pajak 5 Tahunan, Mutasi, Balik Nama, Tarik Berkas, Duplikat STNK, dan pengurusan lainnya), mulai dari pencatatan pesanan hingga laporan laba rugi bersih.

Dokumen ini bertujuan untuk:
1. Memberikan langkah kerja yang seragam, praktis, dan jelas untuk setiap peran pengguna.
2. Menjelaskan aturan operasional dan keuangan yang diterapkan sistem, termasuk persetujuan berjenjang dan gembok keamanan transaksi.
3. Mencegah kesalahan pencatatan biaya pokok Samsat, dana titipan pelanggan, penagihan piutang, maupun klaim operasional kurir.
4. Menjadi acuan pelatihan bagi staf baru di lingkungan operasional SUN89 Biro Jasa.

### 3.2 Cara Menggunakan Manual Ini
- **Jika Anda Staf Baru**: Mulailah dari **Bagian 4–5** untuk memahami alur besar sistem, lalu ikuti **Bab 7** untuk pengoperasian dasar.
- **Jika Anda Admin Operasional**: Fokus utama Anda adalah **Bab 17 (Master Data)**, **Bab 9–11 (Order & Tracking)**, **Bab 14–15 (Messenger Task & History)**, dan **Bab 19 (Workflow 1)**.
- **Jika Anda Tim Finance**: Fokus utama Anda adalah **Bab 16 (Seluruh Submodul Finance)**, **Bab 17.3 (Metode Pembayaran)**, dan **Bab 19 (Workflow 3)**.
- **Jika Anda Messenger/Kurir**: Anda dapat langsung membaca **Bab 7 (Login & Pengaturan)** lalu fokus pada **Bab 12 (Dashboard Messenger)** dan **Bab 13 (Messenger Workspace)**.
- **Jika Anda Supervisor (SVP)**: Selain memahami keseluruhan alur operasional dan keuangan, perhatikan kewenangan khusus Anda pada **Stage 6 Supervisi (Bab 10.6)**, **Log Void & Penghapusan Kritikal (Bab 16)**, serta **Manajemen Pengguna & Hak Akses (Bab 18)**.

---

## 4. Gambaran Umum Sistem (System Overview)

**Admin SUN89 Biro Jasa** adalah sistem terpadu yang menghubungkan tim loket/admin, kurir lapangan, tim keuangan, dan supervisor dalam satu alur data real-time.

### 4.1 Dua Lingkungan Kerja Aplikasi
Sistem secara otomatis menyesuaikan tampilan begitu pengguna masuk berdasarkan perannya:

1. **Lingkungan Kerja Desktop (Admin, Finance & SVP)**:
   - Menampilkan menu navigasi di sisi kiri (*Sidebar*) untuk berpindah antar modul: **Dashboard**, **Order**, **Messenger**, **Finance**, **Master Data**, dan **Manajemen**.
   - Dirancang untuk pekerjaan administrasi menyeluruh, verifikasi berkas, rekonsiliasi biaya, pencatatan kas, manajemen tarif master, dan pengawasan laporan keuangan.
2. **Lingkungan Kerja Mobile-First Kurir (Messenger Workspace)**:
   - Pengguna dengan peran **Messenger/Kurir (`messenger`)** otomatis diarahkan ke tampilan ringkas **Messenger Workspace** yang nyaman diakses dari ponsel di lapangan.
   - Kurir hanya melihat tugas operasional lapangan, detail lokasi & persyaratan dokumen, pengurusan komponen Samsat, serta pengajuan klaim biaya operasional—tanpa menu keuangan kantor atau pengaturan tarif jasa.

### 4.2 Keterhubungan dengan Website Pelanggan
Selain order yang dicatat langsung oleh Admin melalui loket atau pemesanan antar-jemput internal, sistem SUN89 juga menerima pesanan yang dikirim pelanggan melalui **Website Pelanggan eksternal (`Website Pelanggan`)**. Order yang masuk dari website pelanggan otomatis muncul pada antrean verifikasi **Order Tracking** beserta informasi pemilik, kendaraan, dan dokumen yang telah diunggah pelanggan. Pengelolaan akun login pelanggan website tersebut juga dapat dipantau melalui menu **Manajemen → Pengguna** tab **Pelanggan Web**.

### 4.3 Pilar Modul Utama Sistem

| Pilar Modul | Fungsi Inti dalam Operasional SUN89 |
|---|---|
| **Dashboard** | Ringkasan jumlah berkas aktif, total klien, tugas pending, tren profit 6 bulan, distribusi layanan, kalender pengingat tagihan/jemput/antar, dan aktivitas terbaru. |
| **Order** | Pembuatan order baru dengan estimasi biaya otomatis, pemantauan **8 tahap pemrosesan berkas (Stage 1–8)**, serta arsip **Rekap Order**. |
| **Messenger** | Koordinasi tugas kurir lapangan: penugasan admin (**Messenger Task**), eksekusi lapangan (**Dashboard Messenger** & **Messenger Workspace**), dan audit kinerja/klaim (**Messenger History**). |
| **Finance** | Pusat transaksi dan akuntansi: **Profit**, **Kas Messenger**, **Kas Kantor**, **Data Penjualan**, **Belum & Kurang Bayar**, **Profit Terpending**, **Cashback Terpending**, dan **Laba Rugi**. |
| **Master Data** | Fondasi tarif & referensi: 8 katalog **Layanan**, 514 **Wilayah & Kantor Samsat**, **Metode Pembayaran**, **Biaya Layanan & Kalkulator Estimasi**, serta **Harga Dasar Samsat**. |
| **Manajemen** | Tata kelola SDM & keamanan: **Data Karyawan**, **Manajemen Pengguna** (staf internal & pelanggan web), pengaturan **Hak Akses** dinamis oleh SVP, dan **Riwayat Aktivitas (Audit Log)** yang tidak dapat dihapus. |

---

## 5. Peran & Tanggung Jawab (Roles & Responsibilities)

Sistem SUN89 menggunakan empat peran utama dengan pembagian tugas dan batasan kewenangan yang jelas.

| Peran Resmi | Tampilan Antarmuka | Tanggung Jawab Operasional Utama | Batasan Kewenangan Penting |
|---|---|---|---|
| **SVP** (`administrator`) | Desktop Shell Penuh | • Pengambil keputusan & persetujuan akhir pada **Stage 6: Supervisi**.<br>• Pengatur matriks izin **Hak Akses** untuk Admin Operasional & Finance.<br>• Pelaksana aksi sensitif: penghapusan akun permanen, pembatalan (*Void*) transaksi cashback/pembayaran/reimbursement, penghapusan catatan kas, pengatur notifikasi email sistem, & pembaca log SMTP. | Hak akses **SVP** bersifat tetap sebagai pemegang kendali tertinggi dan tidak dapat dikurangi melalui menu Hak Akses. |
| **Admin Operasional** (`admin`) | Desktop Shell | • Menyiapkan **Master Data** (Layanan, Samsat, Biaya Layanan, Harga Dasar) dan **Data Karyawan**.<br>• Membuat order baru (**Buat Order**) dan mengawal **Order Tracking Stage 1–5** serta **Stage 7–8**.<br>• Menjadwalkan, mengalihkan, atau mengambil alih tugas kurir melalui **Messenger Task** dan meninjau **Messenger History**.<br>• Mengelola buku **Kas Messenger** dan meninjau klaim kurir bila diberi kewenangan. | • **Tidak dapat** menyetujui atau melangkahi **Stage 6: Supervisi** (wajib persetujuan **SVP**).<br>• Secara bawaan tidak mengelola submodul keuangan kantor selain **Kas Messenger**, tidak mengedit **Hak Akses**, serta tidak dapat mem-*Void* pencairan/pembayaran maupun menghapus log audit. |
| **Finance** (`finance`) | Desktop Shell | • Mencatat dan mengedit transaksi pada **Data Penjualan**.<br>• Menagih & memproses pelunasan piutang pada **Belum & Kurang Bayar** serta menerbitkan **Invoice/Kwitansi A5**.<br>• Memproses pencairan & penyelesaian pengembalian dana pada **Cashback Terpending** serta memantau **Profit Terpending**.<br>• Mengelola **Kas Kantor**, **Kas Messenger**, meninjau & mencairkan **Pengajuan Biaya Operasional** kurir, serta mengelola **Metode Pembayaran**.<br>• Menganalisis **Profit** dan laporan **Laba Rugi**.<br>• Melihat progres order (**Order Tracking** & **Rekap Order** / `Order History`) dan **Messenger History** secara baca-saja. | • **Tidak dapat** mengubah tahapan operasional order pada **Order Tracking** maupun menugaskan kurir.<br>• **Tidak dapat** mem-*Void* pencairan/pembayaran atau menghapus mutasi kas (kewenangan khusus **SVP**).<br>• **Tidak dapat** mengubah Master Tarif Layanan/Samsat ataupun Hak Akses. |
| **Messenger/Kurir** (`messenger`) | **Messenger Workspace** (Mobile-First) | • Memantau beban tugas & ringkasan kinerjanya di **Dashboard Messenger**.<br>• Menerima/menolak tugas penugasan atau mengambil tugas dari **Daftar Tugas**.<br>• Menjalankan penjemputan dokumen lama, penyerahan hasil Samsat ke kantor, dan pengantaran dokumen akhir di **Antar/Jemput**.<br>• Memperbarui progres, estimasi durasi, dan penyesuaian biaya komponen di loket Samsat pada **Proses Samsat**.<br>• Mengajukan klaim pengeluaran operasional lapangan (bensin, parkir, tol, transportasi) melalui **Pengajuan Biaya**.<br>• Memperbarui kata sandi akun pribadi di **Pengaturan Akun**. | • **Tidak memiliki akses** ke modul Desktop (Dashboard kantor, Order admin, Finance, Master Data, Manajemen).<br>• **Tidak dapat** melihat komponen biaya jasa perusahaan maupun mencairkan sendiri pengajuan biayanya.<br>• Hanya melihat tugas dan riwayat milik dirinya sendiri. |

> **Catatan tentang Hak Akses Dinamis**: Selain pembagian standar di atas, **SVP (`administrator`)** dapat menyesuaikan izin **Lihat** maupun **Kelola** per modul bagi peran **Admin Operasional (`admin`)** dan **Finance (`finance`)** melalui menu **Manajemen → Hak Akses**. Namun, batasan inti keamanan—seperti **Stage 6 Supervisi khusus SVP** dan larangan modifikasi hak akses selain oleh SVP—selalu terkunci secara permanen oleh sistem.
