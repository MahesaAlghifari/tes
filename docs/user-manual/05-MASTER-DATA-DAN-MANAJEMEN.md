# BAB 17 & BAB 18 — MASTER DATA & MANAJEMEN

Bab ini membahas pengelolaan seluruh data referensi sistem (**Master Data — Bab 17**) yang menentukan tarif dan syarat order, serta pengelolaan SDM, akun pengguna, keamanan hak akses, dan jejak audit (**Manajemen — Bab 18**).

---

# BAB 17 — Master Data

> **Dampak Lintas Sistem**: Perubahan pada **Master Data** langsung memengaruhi formulir **Buat Order**, formulir **Tambah / Edit Data Penjualan**, perhitungan estimasi biaya, daftar tugas **Messenger**, dan layanan **Website Pelanggan**. Lakukan perubahan tarif dengan teliti.

---

## 17.1 Master Layanan (`/master-data/layanan`)

### Tujuan
Mengelola deskripsi, daftar **Persyaratan Dokumen**, serta status keaktifan untuk **8 jenis layanan resmi (kanonis)** yang disediakan oleh SUN89 Biro Jasa.

### Akses Menu
**Sidebar → Master Data → Layanan** (`/master-data/layanan`).

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Admin Operasional (`admin`)**.

### Overview Halaman & Fungsi Elemen
Menampilkan **grid kartu 2-kolom** berisi **8 Layanan Kanonis** (`Perpanjangan 1 Tahun`, `Perpanjangan 5 Tahun`, `Mutasi Antar Samsat`, `Mutasi Luar Daerah`, `Balik Nama`, `Tarik Berkas`, `Duplikat STNK`, dan `Lainnya`) dengan penghitung **`8 Layanan`** dan tombol **`Segarkan`** di kanan atas. Setiap kartu memuat lencana kode (`Perp_1thn`, `Perp_5thn`, `Mut_asal`, `Mut_antar`, dst.), status **`Aktif`**, deskripsi singkat, daftar **`Dokumen yang Dibutuhkan`**, ID internal (`ID: svc-...`), dan tombol **`Edit Layanan`**.

### Cara Menggunakan
1. Buka **Master Data → Layanan**.
2. Klik tombol **`Edit Layanan`** pada kartu layanan yang ingin diperbarui (membuka modal **`Edit Layanan: [Kode]`**).
3. Perhatikan bahwa **Nama Layanan** dan **Kode Layanan** dikunci permanen oleh sistem (`Terkunci (Read-Only)`).
4. Ubah kolom berikut sesuai kebutuhan:
   - **Deskripsi**: Penjelasan singkat cakupan layanan.
   - **Persyaratan Dokumen**: Tambah, ubah, atau hapus item daftar dokumen persyaratan yang harus disiapkan pelanggan.
   - **Status Aktif**: Aktifkan atau nonaktifkan ketersediaan layanan pada form pembuatan order baru.
5. Simpan perubahan.

### Business Rules
- Kedelapan layanan kanonis tidak dapat dihapus maupun diganti nama/kodenya guna menjaga integritas pelaporan dan tarif historis.
- **Aturan Snapshot**: Pembaruan daftar **Persyaratan Dokumen** hanya berlaku untuk **order baru yang dibuat setelah perubahan disimpan**; order yang sudah berjalan tetap memakai salinan syarat saat order dibuat.
- **Padanan Istilah Lintas Modul (`NBC-03`)**: Layanan **`Mutasi Antar Samsat`** dan **`Mutasi Luar Daerah`** di Master Data tampil sebagai kategori **`Mutasi Asal Samsat`** dan **`Mutasi Antar Daerah`** pada menu **Finance → Data Penjualan**.

### Screenshot Placeholder
![SS-032 — Master Data: Master Layanan](./assets/screenshots/SS-032-master-data-layanan.png)
*Gambar 17.1 — Halaman Master Layanan (`SS-032`): Katalog layanan kanonis beserta daftar persyaratan dokumen dan tombol `Edit Layanan` (`Perpanjangan 1 Tahun`, `Perpanjangan 5 Tahun`, `Mutasi Antar Samsat`, `Mutasi Luar Daerah`, dst.).*

---

## 17.2 Wilayah & Kantor Pelayanan Samsat (`/master-data/samsat`)

### Tujuan
Menyediakan referensi resmi wilayah administratif Indonesia (38 Provinsi dan 514 Kabupaten/Kota sesuai Kepmendagri 2025) serta mengelola direktori aktif **Kantor Pelayanan Samsat** beserta alamat dan tautan Google Maps.

### Akses Menu
**Sidebar → Master Data → Wilayah & Samsat** (`/master-data/samsat`).

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Admin Operasional (`admin`)**.

### Overview Halaman (2 Sub-Tab)
1. **Tab `Wilayah Administratif`**: Menampilkan rekapitulasi cakupan 38 Provinsi, 416 Kabupaten, dan 98 Kota (total 514 Kab/Kota) serta memantau wilayah mana yang sudah terhubung dengan kantor Samsat atau tarif khusus.
2. **Tab `Kantor Pelayanan Samsat`**: Tabel daftar kantor Samsat dengan fitur pencarian, filter provinsi/status, serta tombol **`+ Tambah Kantor Samsat`**, **Edit**, dan **Hapus**.

### Cara Menggunakan
1. Buka **Master Data → Wilayah & Samsat**.
2. Untuk memantau kesiapan cakupan daerah, buka tab **Wilayah Administratif**.
3. Untuk menambah kantor Samsat baru, buka tab **Kantor Pelayanan Samsat** lalu klik tombol tambah (`Tambah Kantor Samsat Baru`).
4. Lengkapi **Nama Kantor**, pilih **Provinsi** & **Kabupaten/Kota** (`Wilayah`), ketik **Alamat** kantor, dan tempel **Link Google Maps** (`maps_url`) agar kurir lapangan mudah menavigasi lokasi saat mengurus berkas.
5. Simpan kantor baru, atau klik **Edit** / **Hapus** pada baris yang tersedia untuk memperbarui data kantor existing *(sistem memunculkan konfirmasi **Perubahan Belum Disimpan** jika Anda keluar sebelum menyimpan)*.

### Relasi dengan Modul Lain
Mengisi pilihan daftar kantor Samsat pada **Buat Order**, **Tambah / Edit Data Penjualan**, **Biaya Layanan**, **Harga Dasar Samsat**, dan tautan **Peta Google Maps** kurir di **Messenger Workspace**.

### Screenshot Placeholder
![SS-042 — Master Data: Wilayah Administratif & Kantor Samsat](./assets/screenshots/SS-042-master-data-wilayah-samsat.png)
*Gambar 17.2 — Halaman Wilayah & Samsat (`SS-042`): Tab `Wilayah Administratif Indonesia` (`514` Kab/Kota Kemendagri 2025) & `Kantor Pelayanan Samsat`, 6 kartu ringkasan cakupan, filter wilayah, dan tabel pemetaan Samsat.*

---

## 17.3 Metode Pembayaran (`/master-data/metode-pembayaran`)

### Tujuan
Mengelola daftar rekening bank perusahaan, saluran pembayaran digital/QRIS, maupun kas tunai yang tampil sebagai pilihan uang masuk dan uang keluar di seluruh transaksi Order dan Finance.

### Akses Menu
**Sidebar → Master Data → Metode Pembayaran** (`/master-data/metode-pembayaran`).

### Role yang Dapat Mengakses
**SVP (`administrator`)**, **Admin Operasional (`admin`)**, dan **Finance (`finance`)**.

### Overview Halaman & Fungsi Elemen
- Pengelompokan kategori metode (**Tunai (Kas Kantor)** vs **Transfer Bank / Saluran Lainnya**).
- Kolom tabel: **Metode Pembayaran**, **Bank / Saluran**, **Nama Pemilik Rekening**, **Nomor Rekening**, dan **Status** (`Aktif` / `Nonaktif`).
- Tombol **Tambah Metode Pembayaran**, **Edit**, toggle **Aktif/Nonaktifkan**, serta **Hapus Permanen**.

### Cara Menggunakan
1. Buka **Master Data → Metode Pembayaran**.
2. Klik **Tambah Metode Pembayaran**, isi nama metode, bank/saluran, nama pemilik rekening, nomor rekening, dan status **Aktif**, lalu simpan.
3. Untuk memperbarui data rekening, klik **Edit** pada baris terkait.
4. Untuk menutup saluran pembayaran lama tanpa merusak rekap transaksi historis, pilih opsi ubah status menjadi **Nonaktif** (atau klik **`Nonaktifkan Saja`** apabila penghapusan permanen ditolak sistem karena metode sudah pernah dipakai di order/kas).

### Business Rules
- **Proteksi Integritas Referensi**: Metode pembayaran yang sudah pernah tercatat pada order, invoice, atau mutasi kas **tidak dapat dihapus permanen**; gunakan status **`Nonaktif`** agar tidak muncul pada pilihan transaksi baru sementara data lampau tetap terbaca.

### Screenshot Placeholder
![SS-033 — Master Data: Metode Pembayaran](./assets/screenshots/SS-033-master-data-metode-pembayaran.png)
*Gambar 17.3 — Halaman Metode Pembayaran (`SS-033`): Daftar saluran kas tunai, transfer bank sintetis (`0000-1111-0001`), QRIS sintetis, status `Aktif`/`Nonaktif`, serta tombol `+ Tambah Metode Pembayaran`.*

---

## 17.4 Biaya Layanan & Kalkulator Estimasi (`/master-data/biaya-layanan/:service`)

### Tujuan
Mengatur besaran **Biaya Jasa Standar**, **Biaya Jasa Khusus** *(seperti pengurusan tanpa KTP pemilik)*, **Biaya Kurir Antar-Jemput**, **OPSEN PKB**, biaya tambahan kustom per Samsat, menerapkan tarif secara massal ke seluruh Indonesia (**Batch Replication**), mengatur **Aturan Estimasi & Komponen General**, sekaligus melakukan simulasi biaya lewat **Kalkulator Estimasi**.

### Akses Menu
**Sidebar → Master Data → Biaya Layanan** (`/master-data/biaya-layanan/:service`). Gunakan **Dropdown `Biaya Layanan - [Nama Layanan]`** di header atas untuk berpindah antar **8 layanan kanonis**.

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Admin Operasional (`admin`)**.

### Overview Halaman & Fungsi Elemen
- **Toolbar Atas & Filter**:
  - Tombol **`Aturan Estimasi & Komponen General`**: Mengatur 4 seksi global per layanan (`Parameter Estimasi` rumus keterlambatan & pembulatan, komponen `Mutasi Masuk` aktif, `Mutasi Keluar` aktif, dan `Ringkasan`).
  - Pemilih kendaraan **`Mobil (R4)`** / **`Motor (R2)`** *(otomatis tersembunyi untuk `Tarik Berkas`, `Duplikat STNK`, dan `Lainnya`)*.
  - Filter **`Semua Provinsi`**, kotak pencarian **`Cari wilayah...`**, dan tombol filter **`Hanya Tarif Khusus / Berbeda`** untuk menyaring Samsat yang memiliki pengecualian dari standar nasional *(tampak juga sebagai lencana **`Tarif Khusus`** pada kolom `WILAYAH SAMSAT`)*.
- **Tabel Tarif Wilayah (`NO`, `WILAYAH SAMSAT`, `BIAYA JASA`, `BIAYA KURIR`, `TOTAL BIRO (JASA + KURIR)`, `AKSI`)**: Pada kolom **`AKSI`** tiap baris tersedia tombol ikon **Edit** untuk membuka pengaturan tarif spesifik kantor Samsat tersebut (`Biaya Layanan` Jasa R4/R2 & Jasa Khusus, `Biaya Tambahan` Kurir Antar-Jemput & OPSEN PKB, `Biaya Lainnya`, serta `Ringkasan Tarif`).
- **Catatan Tampilan Toolbar**: Pada antarmuka halaman **Biaya Layanan** (`SS-034`), hanya tombol **`Aturan Estimasi & Komponen General`** yang tampil langsung pada toolbar atas bersama pemilih kendaraan dan filter, sedangkan penyuntingan tarif per Samsat dilakukan lewat ikon **Edit** pada masing-masing baris *(fungsi **Batch Replication / Terapkan ke Seluruh Samsat** dan **Kalkulator Estimasi Biaya Layanan Samsat** tidak ditampilkan sebagai tombol toolbar terpisah pada layar ini)*.

### Cara Menggunakan
1. Pilih layanan melalui dropdown pada header **Biaya Layanan - [Nama Layanan]**, lalu pilih tipe **`Mobil (R4)`** atau **`Motor (R2)`**.
2. **Mengatur Aturan Umum & Komponen General**: Klik **`Aturan Estimasi & Komponen General`**, sesuaikan parameter perhitungan dan centang komponen Samsat mana saja yang aktif untuk layanan tersebut, lalu simpan.
3. **Mengubah Tarif Khusus Satu Kantor Samsat**: Cari kantor Samsat di tabel (atau aktifkan filter **`Hanya Tarif Khusus / Berbeda`**), klik ikon **Edit** di kolom **`AKSI`**, sesuaikan Jasa Standar/Khusus, Kurir, OPSEN, atau Biaya Lainnya, lalu simpan. *(Lencana **`Tarif Khusus`** otomatis menandai wilayah dengan tarif berbeda).*

### Business Rules
- **Aturan Prioritas Jasa**: Jika suatu order memiliki kondisi khusus (seperti tanpa KTP) dan tarif Jasa Khusus R4/R2 diaktifkan (> Rp 0), sistem otomatis memakai **Tarif Jasa Khusus**; jika tidak, sistem memakai **Tarif Khusus Kantor Samsat**, atau jatuh kembali ke **Tarif Standar Nasional** layanan tersebut.
- **Pemisahan Biaya ACC ID**: Pada simulasi & kalkulator, komponen **ACC ID** (`TIDAK ADA KTP`) ditampilkan dengan penanda **Tidak Masuk Total** sesuai kebijakan perhitungan biro jasa.

### Screenshot Placeholder
![SS-034 — Master Data: Biaya Layanan & Aturan Estimasi](./assets/screenshots/SS-034-master-data-biaya-layanan-kalkulator.png)
*Gambar 17.4 — Halaman Biaya Layanan (`SS-034`): **①** Tombol `Aturan Estimasi & Komponen General` serta pemilih `Mobil (R4)`/`Motor (R2)`, **②** Filter `Hanya Tarif Khusus / Berbeda`, dan **③** Lencana `Tarif Khusus` per wilayah Samsat.*

---

## 17.5 Harga Dasar Samsat (`/master-data/harga-dasar`)

### Tujuan
Mengelola daftar dan besaran **Harga Dasar Resmi Komponen Samsat** (meliputi 18 komponen **Mutasi Keluar** dan 11 komponen **Mutasi Masuk** bawaan plus komponen tambahan) pada tingkat **Standar Nasional** maupun pengecualian per **Kantor Samsat** untuk kendaraan **Mobil (R4)** dan **Motor (R2)**.

### Akses Menu
**Sidebar → Master Data → Harga Dasar Samsat** (`/master-data/harga-dasar`).

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Admin Operasional (`admin`)**.

### Overview Halaman & Fungsi Elemen
- **Header & Tombol Toolbar**: Ringkasan jumlah Samsat, komponen, dan tarif khusus (`Total: ... Samsat • ... Komponen • ... Tarif Khusus`), disertai 2 tombol aksi utama di kanan atas: **`+ Tambah Komponen`** dan **`Atur Harga Standar`**.
- **Tab Kendaraan & Bar Filter**: Pemilih tab **`Mobil (R4)`** dan **`Motor (R2)`**, dropdown **`Semua Provinsi`**, toggle **`Hanya Tarif Khusus`**, dan pencarian **`Cari nama Samsat atau wilayah...`**.
- **Baris Tersemat `STANDAR NASIONAL` & Aksi Baris**: Selalu tampil di bagian atas tabel sebagai acuan harga standar seluruh komponen yang berlaku di kantor Samsat tanpa pengecualian khusus, dengan tombol **`Atur`** di kolom sticky kanan **`AKSI`**; sedangkan tiap baris kantor Samsat memiliki tombol **`Edit`**.
- **3 Dialog Konfigurasi**:
  1. **`Atur Harga Standar`**: Mengedit nominal standar nasional per komponen di tab **Mutasi Keluar** dan **Mutasi Masuk** sesuai kendaraan yang dipilih.
  2. **`+ Tambah Komponen`**: Formulir ringkas untuk menambahkan komponen baru ke katalog master dengan input **Nama Komponen *** (2–80 karakter), **Jenis Mutasi** (`Mutasi Keluar` / `Mutasi Masuk`), **Status Komponen** (`Aktif`/`Nonaktif`), **Harga Standar Mobil (R4)**, dan **Harga Standar Motor (R2)**. *(Sistem otomatis menghasilkan kode komponen & mengaktifkan cakupan untuk R4 maupun R2)*.
  3. **Edit Tarif Samsat (`Edit` pada baris Samsat)**: Mengedit nominal pengecualian khusus kantor Samsat tertentu untuk Mobil & Motor sekaligus (tab Keluar/Masuk), serta opsi mengembalikan tarif kantor ke **Standar Nasional**.

### Cara Menggunakan
1. Buka **Master Data → Harga Dasar Samsat** dan pilih tab **`Mobil (R4)`** atau **`Motor (R2)`**.
2. **Memperbarui Standar Nasional**: Klik **`Atur Harga Standar`** di kanan atas (atau tombol **`Atur`** pada baris `STANDAR NASIONAL`), perbarui nominal di tab **Mutasi Keluar** dan **Mutasi Masuk**, lalu simpan.
3. **Menambah Komponen Baru**: Klik **`+ Tambah Komponen`**, ketik **Nama Komponen**, pilih **Jenis Mutasi**, isi harga standar **Mobil (R4)** dan **Motor (R2)**, pastikan status **Aktif**, lalu simpan. Komponen baru otomatis seragam tersedia pada daftar komponen order, Stage 5, dan aplikasi kurir.
4. **Memberi Tarif Khusus Suatu Daerah**: Klik tombol **`Edit`** di kolom **`AKSI`** pada baris kantor Samsat terkait, ketik nominal khusus pada komponen yang berbeda, lalu simpan. *(Jika ingin kantor kembali mengikuti harga nasional, isi nominal sama dengan standar atau gunakan opsi pengembalian ke **Standar Nasional**)*.

### Business Rules
- **Prioritas Resolusi Tarif**: Sistem mengecek dulu apakah komponen aktif di katalog nasional; jika aktif, sistem memakai **Tarif Khusus Samsat** (bila disetel berbeda), dan bila kosong otomatis memakai **Tarif Standar Nasional**.
- **Deteksi Overrun pada Verifikasi Ulang**: Harga pada tabel ini menjadi ambang batas peringatan merah **`Melebihi Harga Dasar`** pada **Order Tracking Stage 5** dan **Stage 6**.

### Screenshot Placeholder
![SS-035 — Master Data: Harga Dasar Samsat](./assets/screenshots/SS-035-master-data-harga-dasar-samsat.png)
*Gambar 17.5 — Halaman Harga Dasar Samsat (`SS-035`): **①** Tombol `+ Tambah Komponen` & `Atur Harga Standar`, **②** Tab kendaraan `Mobil (R4)`/`Motor (R2)`, filter `Semua Provinsi`, & toggle `Hanya Tarif Khusus (1)`, serta **③** Kolom aksi `Atur` / `Edit` (baris acuan `STANDAR NASIONAL` tersemat di baris teratas tabel).*

---

# BAB 18 — Manajemen

Modul **Manajemen** digunakan untuk mengatur data kepegawaian, akun akses sistem dan pelanggan website, konfigurasi hak akses peran (*RBAC*), serta penelusuran catatan audit sistem.

---

## 18.1 Data Karyawan (`/manajemen/karyawan`)

### Tujuan
Mencatat dan memelihara identitas lengkap seluruh pegawai internal SUN89 (SVP, Admin, Finance, dan Kurir/Messenger) yang menjadi acuan untuk penugasan lapangan, penanggung jawab kas, dan tautan pembuatan akun pengguna.

### Akses Menu
**Sidebar → Manajemen → Karyawan** (`/manajemen/karyawan`).

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Admin Operasional (`admin`)**.

### Overview Halaman & Fungsi Elemen
- **Tabel Data Karyawan**: Menampilkan ID karyawan, nama, jenis kelamin, jabatan, wilayah, kontak, status **Aktif**/**Nonaktif**, disertai fitur cari, filter, **`+ Tambah`**, **Edit**, **Hapus Permanen**, serta ekspor **CSV** dan **PDF**.
- **Formulir Tambah / Edit Karyawan**: Input `Nama Lengkap *`, `Jenis Kelamin`, `Jabatan *` (`SVP`, `ADMIN`, `FINANCE`, `MESSENGER`), `Wilayah`, `Email *`, `No. HP`, `NIK KTP` (maks. 16 digit), `Alamat`, `Gaji Pokok`, `Tanggal Lahir *`, `Tanggal Bergabung`, dan `Status` (`Aktif`/`Nonaktif`).

### Cara Menggunakan
1. Buka **Manajemen → Karyawan**, lalu klik **`+ Tambah`**.
2. Isi seluruh data wajib, pastikan **Jabatan** dipilih tepat (`MESSENGER` untuk kurir lapangan) serta **Tanggal Lahir** diisi benar *(karena format `DDMMYYYY` dari tanggal lahir akan menjadi kata sandi bawaan saat akun direset oleh admin)*.
3. Simpan data karyawan, kemudian lanjutkan ke **Manajemen → Pengguna** untuk mengaktifkan akses login pegawai tersebut.
4. Jika seorang kurir atau staf sudah berhenti bekerja, ubah statusnya menjadi **Nonaktif** melalui tombol **Edit** agar tidak lagi muncul pada dropdown penugasan kurir maupun dapat masuk ke sistem *(atau gunakan prosedur penghapusan permanen oleh SVP bila akun benar-benar bersih dari tanggungan aktif)*.

### Relasi dengan Modul Lain
Menyuplai daftar kurir aktif ke **Order Tracking (Stage 2, 4, 7)** dan **Messenger Task**, daftar penanggung jawab ke **Kas Kantor / Kas Messenger**, serta data identitas ke **Manajemen Pengguna**.

### Screenshot Placeholder
![SS-036a — Manajemen: Data Karyawan](./assets/screenshots/SS-036a-manajemen-karyawan.png)
*Gambar 18.1 — Halaman Data Karyawan (`SS-036a`): Tabel kepegawaian internal sintetis (`EMP-0001`–`EMP-0006`) lengkap dengan jabatan, kontak, tanggal lahir contoh, status aktif, serta tombol tambah/ubah/hapus dan ekspor.*

---

## 18.2 Manajemen Pengguna (`/manajemen/pengguna`)

### Tujuan
Mengelola akun login staf internal SUN89 (mengaktifkan/menonaktifkan akses, mereset kata sandi ke tanggal lahir karyawan `DDMMYYYY`, dan melakukan penghapusan akun permanen dengan prasyarat aman) serta memantau dan mengontrol status akses akun **Pelanggan Website**.

### Akses Menu
**Sidebar → Manajemen → Pengguna** (`/manajemen/pengguna`).

### Role yang Dapat Mengakses
- **Mengelola Akun Staf & Pelanggan Web**: **SVP (`administrator`)** *(Admin Operasional bila diizinkan oleh SVP pada Hak Akses)*.
- **Menjalankan `Hapus Permanen`**: **HANYA SVP (`administrator`)**.

### Overview Halaman (2 Sub-Tab)
1. **Tab `Pengguna Internal`**:
   - Filter status akun (`Aktif`, `Nonaktif`, `Belum Aktif`), filter jabatan/role, pencarian teks.
   - Kolom tabel: `No`, `Nama` *(dengan ID karyawan atau keterangan Non-Pegawai)*, `Jabatan`, `Username / Email`, `Role`, `Status Akun`, `Terakhir Login`, dan `Aksi`: **Aktif/Nonaktifkan**, **Reset Kata Sandi**, **Detail (`Rincian Akun Pengguna`)**, serta **Hapus Permanen** *(khusus SVP)*.
2. **Tab `Pelanggan Web`**:
   - Memantau akun pelanggan yang mendaftar pada portal **Website Pelanggan**.
   - Filter tipe pelanggan (`PERORANGAN`, `PERUSAHAAN_PT`) dan status (`AKTIF`, `NONAKTIF`, `BELUM_ADA_AKUN`), serta aksi **Detail** dan sakelar **Aktif/Nonaktifkan** login website pelanggan.

### Cara Menggunakan
1. **Membuat / Mengaktifkan Akun Staf Baru**:
   - Buka tab **Pengguna Internal**, tambahkan atau edit pengguna, tautkan ke **Data Karyawan** dan tetapkan **Role** serta **Status Aktif**.
2. **Mereset Kata Sandi Staf Lupa Sandi (`Reset Kata Sandi`)**:
   - Cari akun staf pada tabel, klik tombol **Reset Kata Sandi**.
   - Sistem otomatis mereset kata sandi pengguna tersebut ke pola **8 digit tanggal lahir karyawan (`DDMMYYYY`)** dan memunculkan dialog konfirmasi **`Kata Sandi Berhasil Direset`**. Informasikan kata sandi reset tersebut kepada pegawai bersangkutan secara aman dan minta ia segera menggantinya lewat menu **Pengaturan → Keamanan Akun**.
3. **Menghapus Akun Secara Permanen (Khusus SVP — Dialog Penghapusan Permanen)**:
   - Klik ikon **Hapus Permanen** pada akun yang ingin dihapus.
   - Sistem terlebih dahulu menjalankan **Pemeriksaan Kesiapan (*Preflight Check*)**: apabila akun/karyawan masih terikat dengan order berjalan, tugas messenger aktif, saldo kas, atau pengajuan klaim yang belum beres, penghapusan otomatis diblokir dan daftar penghalang ditampilkan agar diselesaikan lebih dulu.
   - Jika seluruh penghalang sudah bersih, ketik persis **`HAPUS PERMANEN`** pada kolom verifikasi dan konfirmasi. Penghapusan akun tetap mempertahankan jejak transaksi keuangan dan dokumen pelanggan yang pernah diproses (identitas karyawan dianonimkan aman).
4. **Mengelola Akun Pelanggan Website**:
   - Pindah ke tab **Pelanggan Web**, saring berdasarkan status atau nama pelanggan, lalu klik tombol status bila perlu menonaktifkan sementara akses login seorang pelanggan di website.

### Screenshot Placeholder
![SS-036b — Manajemen: Pengguna Internal & Pelanggan Web](./assets/screenshots/SS-036b-manajemen-pengguna.png)
*Gambar 18.2 — Halaman Manajemen Pengguna (`SS-036b`): **①** Sub-tab `Pengguna Internal` & `Pelanggan Web` dan **②** Aksi baris `Nonaktifkan`, `Reset password`, `Lihat rincian`, serta `Hapus permanen` (SVP).*

---

## 18.3 Hak Akses (`/manajemen/hak-akses`)

### Tujuan
Memberikan kendali terpusat kepada **SVP (`administrator`)** untuk menyesuaikan hak **Lihat (`view`)** dan **Kelola (`manage`)** pada berbagai modul aplikasi bagi peran **Admin Operasional (`admin`)** dan **Finance (`finance`)** sesuai kebutuhan organisasi.

### Akses Menu
**Sidebar → Manajemen → Hak Akses** (`/manajemen/hak-akses`).

### Role yang Dapat Mengakses
**HANYA SVP (`administrator`)**. Peran selain SVP tidak memiliki akses untuk melihat maupun mengubah matriks izin ini.

### Overview Halaman & Fungsi Elemen
- **Pemilih Role (`admin` vs `finance`)**: Dua tab untuk berpindah antara konfigurasi peran **Admin Operasional** dan **Finance**. *(Role **SVP** dan **Messenger** dikunci permanen oleh arsitektur keamanan sistem sehingga tidak diubah dari layar ini)*.
- **Tombol Mode Edit & Reset**: Halaman terbuka dalam kondisi baca-saja untuk mencegah salah sentuh; klik **`Edit Hak Akses`** untuk mengaktifkan sakelar, **`Simpan`** untuk menyimpan perubahan, atau **`Reset Standar`** untuk mengembalikan matriks izin ke pengaturan awal sistem (**`Reset Hak Akses ke Standar Pabrik?`**).
- **Grup Modul & Sakelar `Lihat` / `Kelola`**: Menampilkan daftar modul terkelompok (*Dashboard*, *Finance*, *Master Data*, *Manajemen*, *Messenger Operasional*, *Order Workflow*).

### Cara Menggunakan
1. Buka **Manajemen → Hak Akses** menggunakan akun **SVP**.
2. Pilih role target yang ingin diatur (**`admin`** atau **`finance`**).
3. Klik tombol **`Edit Hak Akses`** di kanan atas.
4. Atur sakelar **`Lihat`** dan **`Kelola`** pada modul-modul yang diperlukan:
   - Mengaktifkan **`Kelola`** otomatis mengaktifkan **`Lihat`**.
   - Menonaktifkan **`Lihat`** otomatis menonaktifkan **`Kelola`**.
5. Jika Anda ingin berpindah role saat belum menyimpan, dialog **`Perubahan Belum Disimpan`** akan mengingatkan Anda terlebih dahulu.
6. Klik **`Simpan`** untuk menerapkan perubahan hak akses seketika kepada pengguna role terkait *(atau klik **`Reset Standar`** bila ingin memulihkan seluruh setelan awal)*.

### Business Rules & Batasan Keamanan Mutlak (*Security Invariants*)
- **Hak Akses SVP Absolut**: Kewenangan SVP tidak dapat dikurangi ataupun diubah oleh siapapun.
- **Kunci Anti-Eskalasi**: Sakelar **`Kelola`** pada modul **Hak Akses** sendiri selalu terkunci mati untuk role non-SVP sehingga peran lain tidak akan pernah bisa menaikkan hak aksesnya sendiri.
- **Invarian Tahap Order & Aksi Kritikal**: Meskipun izin modul **Order Tracking** diaktifkan, batasan inti sistem tetap berlaku permanen—antara lain **Stage 6: Supervisi** dan aksi **Void / Penghapusan Mutasi Kas / Hapus Akun Permanen** tetap eksklusif milik **SVP**.

### Screenshot Placeholder
![SS-040 — Manajemen: Pengaturan Matriks Hak Akses Role](./assets/screenshots/SS-040-manajemen-hak-akses.png)
*Gambar 18.3 — Halaman Hak Akses (`SS-040`): **①** Pemilihan target peran (`ADMIN` / `FINANCE`), lencana `Mode Baca (Terkunci)`, dan tombol `Edit Hak Akses`, serta **②** Matriks sakelar `LIHAT` dan `KELOLA` per modul.*

---

## 18.4 Riwayat Aktivitas / Audit Log (`/manajemen/riwayat-aktivitas`)

### Tujuan
Menyediakan catatan jejak audit yang **imutabel (tidak dapat diubah atau dihapus oleh siapa pun)** mengenai seluruh aktivitas penting yang terjadi di sistem—mencakup pembuatan data, pembaruan status, penghapusan, ekspor laporan, maupun perubahan hak akses—untuk kepentingan pengawasan dan kepatuhan.

### Akses Menu
**Sidebar → Manajemen → Riwayat Aktivitas** (`/manajemen/riwayat-aktivitas`).

### Role yang Dapat Mengakses
**SVP (`administrator`)** *(serta **Admin Operasional (`admin`)** hanya apabila diaktifkan oleh SVP pada menu Hak Akses)*.

### Overview Halaman & Fungsi Elemen
- **Lencana Keamanan**: **`Audit Trail Imutabel`** (menandakan data catatan tidak dapat dihapus).
- **Bar Filter & Pencarian**: Pencarian teks (nama aktor, modul, detail), filter **Role** (`administrator`, `finance`, `admin`, `messenger`), dan filter **Aksi** (`CREATE`, `UPDATE`, `DELETE`, `EXPORT`, `VIEW`).
- **Tabel Log & Paginasi**: Menampilkan waktu kejadian, nama aktor & lencana role, modul terdampak, jenis aksi, dan ringkasan perubahan, dengan paginasi `10` / `25` / `50` baris.
- **Tombol Aksi**: **`Detail`** (membuka modal informasi rinci perubahan log) serta **`Export CSV`** dan **`Export PDF`**.

### Cara Menggunakan
1. Buka **Manajemen → Riwayat Aktivitas**.
2. Gunakan filter **Role** dan **Aksi** (misalnya pilih `DELETE` atau `UPDATE`) atau ketik nomor order/nama petugas pada kotak pencarian untuk mempersempit hasil.
3. Klik ikon **`Detail`** pada baris yang ingin diperiksa untuk membaca uraian lengkap perubahan yang tercatat.
4. Klik tombol **Export CSV** atau **Export PDF** untuk mengunduh rekaman audit sesuai hasil penyaringan saat ini sebagai dokumen arsip pemeriksaan internal.

### Business Rules
- **Imutabilitas Penuh**: Tidak ada fitur untuk menghapus atau membersihkan baris Riwayat Aktivitas—termasuk oleh SVP—sehingga integritas bukti audit selalu terjaga.
- **Identitas Aktor Terverifikasi**: Setiap baris log secara otomatis mencatat identitas akun yang benar-benar login saat aksi dijalankan.

### Screenshot Placeholder
![SS-041 — Manajemen: Riwayat Aktivitas / Audit Log](./assets/screenshots/SS-041-manajemen-riwayat-aktivitas.png)
*Gambar 18.4 — Halaman Riwayat Aktivitas (`SS-041`): Filter Jabatan/Aksi, ekspor `CSV` & `PDF`, lencana keamanan `Audit Trail Imutabel`, dan log aktivitas sintetis terverifikasi.*
