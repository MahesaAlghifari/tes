# BAB 7 & BAB 8 — PANDUAN APLIKASI UMUM & DASHBOARD UTAMA

---

# BAB 7 — Panduan Aplikasi Umum (General Application Guide)

Bab ini menjelaskan fitur dasar yang berlaku di seluruh aplikasi **Admin SUN89 Biro Jasa**, mulai dari masuk ke sistem hingga pengaturan profil, keamanan kata sandi, notifikasi, tema layar, dan preferensi tabel.

---

## 7.1 Masuk & Keluar Sistem (Login & Logout)

### Tujuan
Melindungi akses sistem agar hanya pengguna terdaftar dengan akun aktif yang dapat membuka dan memproses data operasional maupun keuangan sesuai perannya.

### Akses Menu
- **Halaman Login**: Tampil otomatis saat aplikasi pertama kali dibuka tanpa sesi aktif (`/login`).
- **Tombol Logout**: Berada di bagian bawah **Sidebar** pada tampilan Desktop, atau di dalam halaman **Profil** pada **Messenger Workspace**.

### Role yang Dapat Mengakses
Semua pengguna terdaftar aktif: **SVP (`administrator`)**, **Admin Operasional (`admin`)**, **Finance (`finance`)**, dan **Messenger/Kurir (`messenger`)**.

### Overview Halaman Login
Halaman menampilkan identitas **Biro Jasa System — Sistem Administrasi Operasional SUN89** dengan formulir masuk di bagian tengah layar berisi kolom **Email**, kolom **Password**, tombol tampil/sembunyikan sandi, kotak centang **Ingat saya**, serta tombol utama **Masuk ke Sistem**.

### Fungsi Elemen
- **Kolom Email**: Tempat memasukkan alamat email akun yang terdaftar pada **Manajemen Pengguna**.
- **Kolom Password & Ikon Mata**: Tempat memasukkan kata sandi; klik ikon mata untuk beralih antara mode tersembunyi (`••••••`) dan teks terlihat guna memastikan ketepatan pengetikan.
- **Kotak Centang `Ingat saya`**: Opsi kenyamanan login pada perangkat pribadi *(catatan implementasi preferensi perangkat mengikuti kebijakan sesi yang dikonfirmasi manajemen — lihat Needs Business Confirmation)*.
- **Tombol `Masuk ke Sistem`**: Mengirim data login untuk verifikasi akun dan mengarahkan Anda ke halaman beranda sesuai peran.
- **Pesan Peringatan / Error Login**: Ditampilkan dalam kotak peringatan di form dan dialog konfirmasi apabila akun nonaktif, email/password tidak cocok, koneksi terputus, atau percobaan gagal terlalu sering.

### Cara Menggunakan
**A. Masuk ke Sistem (Login):**
1. Buka alamat web aplikasi **Admin SUN89** di browser.
2. Masukkan **Email** terdaftar pada kolom yang tersedia.
3. Masukkan **Password** akun Anda (gunakan ikon mata jika ingin memeriksa huruf besar/kecil).
4. Klik tombol **Masuk ke Sistem**.
5. Jika valid:
   - Akun **SVP**, **Admin Operasional**, dan **Finance** diarahkan ke **Dashboard** (`/dashboard`).
   - Akun **Messenger/Kurir** diarahkan ke **Messenger Workspace** (`/messenger/workspace`).

**B. Keluar dari Sistem (Logout):**
1. Pastikan seluruh perubahan formulir Anda telah disimpan.
2. Pada tampilan Desktop, klik tombol **Logout** di pojok kiri bawah menu samping; pada **Messenger Workspace**, ketuk **ikon/chip Profil (`KD` / nama kurir)** di pojok kanan atas bar aplikasi lalu pilih keluar sistem dan konfirmasi.
3. Sistem menghapus sesi aktif dan mengembalikan layar ke halaman **Login**.

### Input dan Data

| Nama Kolom | Wajib? | Aturan & Format Input | Keterangan |
|---|---|---|---|
| **Email** | Ya | Format alamat email valid (contoh: `nama@birojasa.com`) | Tidak boleh kosong |
| **Password** | Ya | Kata sandi akun terdaftar | Bersifat *case-sensitive* (membedakan huruf kapital dan kecil) |

### Hasil dan Status
- **Berhasil**: Muncul pemberitahuan *"Login berhasil sebagai [Peran Anda]!"* dan layar berpindah ke beranda peran terkait.
- **Akun Nonaktif**: Muncul pesan **"Akses Akun Dinonaktifkan"** — hubungi **SVP** atau **Admin Operasional** untuk mengaktifkan kembali akun/status karyawan.
- **Percobaan Berlebihan**: Demi keamanan, setelah beberapa kali gagal beruntun sistem membatasi percobaan login sementara dengan pesan **"Batas Percobaan Terlampaui"** beserta waktu tunggu yang disarankan.

### Business Rules
- Pengguna tidak dapat mendaftarkan akun baru atau mereset sandi sendiri dari halaman Login. Pembuatan akun dan reset kata sandi (otomatis ke tanggal lahir format `DDMMYYYY`) dilakukan oleh **SVP** atau **Admin Operasional** melalui menu **Manajemen → Pengguna** (lihat **Bab 18.2**).
- Akun **Messenger/Kurir** wajib terhubung dengan data karyawan berstatus **Aktif** di **Data Karyawan** agar dapat masuk.

### Relasi dengan Modul Lain
Terhubung langsung dengan **Manajemen → Data Karyawan**, **Manajemen → Manajemen Pengguna**, dan **Manajemen → Hak Akses**.

### Screenshot Placeholder
![SS-001 — Halaman Login Mode Terang](./assets/screenshots/SS-001-login-page.png)
*Gambar 7.1 — Halaman Login Admin SUN89 dalam tampilan Light Mode (`SS-001`).*

---

## 7.2 Navigasi Aplikasi, LiveSync, Tema, Guard Halaman & Preferensi Tabel

### Tujuan
Membantu pengguna Desktop berpindah antar modul dengan cepat, memantau kesegaran data secara real-time, menyesuaikan kenyamanan tampilan layar (termasuk tabel berkolom banyak), serta mencegah kehilangan data yang belum disimpan.

### Akses Menu
Tersedia secara global di seluruh halaman tampilan Desktop (**Sidebar** di kiri & **Header Topbar** di atas).

### Role yang Dapat Mengakses
**SVP (`administrator`)**, **Admin Operasional (`admin`)**, dan **Finance (`finance`)** (menu yang muncul di Sidebar menyesuaikan izin masing-masing peran).

### Overview Elemen Global
- **Sidebar Navigasi**: Berisi grup menu **Dashboard**, **Order**, **Messenger**, **Finance**, **Master Data**, dan **Manajemen**, plus tombol **Logout** di bawah serta tombol **Kecilkan / Perluas Menu Samping** (`Collapse`) di tepi sidebar. Pada layar kecil/tablet, menu dapat dibuka melalui tombol ikon menu (`☰`).
- **Breadcrumb & Judul Kontekstual**: Menunjukkan posisi halaman Anda saat ini. Khusus halaman **Data Penjualan** dan **Biaya Layanan**, di sebelah judul terdapat *dropdown* untuk berpindah antar 8 kategori layanan secara langsung.
- **Tombol `Kembali` & Penjaga Halaman (`Navigation Guard`)**: Muncul pada halaman formulir detail/tambah/edit. Jika terdapat isian yang belum disimpan, mencoba berpindah halaman atau menekan **Kembali** akan memunculkan kotak konfirmasi **"Tinggalkan Halaman?"**.
- **Indikator `LiveSync` & Tombol `Reload`**: Menampilkan status sinkronisasi terkini (**LIVE** saat terhubung aktif, **SYNC** saat memuat pembaruan, **OFFLINE** saat jaringan terputus). Klik **Reload** kapan saja untuk menyegarkan data terbaru dari server tanpa memuat ulang seluruh tab browser.
- **Sakelar Tema (`Theme Toggle`)**: Ikon matahari/bulan di header atas untuk beralih antara **Dark Mode** dan **Light Mode**.
- **Pengaturan Tabel (`Pengaturan Tabel`)**: Fitur standar pada tabel-tabel operasional dan keuangan (seperti **Data Penjualan**, **Belum & Kurang Bayar**, **Kas Kantor**) untuk mengatur ukuran huruf (**1x**, **2x**, **3x**), mencentang kolom yang ingin ditampilkan atau disembunyikan, mengubah urutan kolom naik/turun, atau menekan **Reset** ke standar.

### Cara Menggunakan

**A. Menyegarkan Data Operasional (`Reload`):**
1. Perhatikan lencana status di kanan atas layar.
2. Klik tombol **Reload** di sebelah lencana **LIVE** untuk menarik pembaruan order, status kurir, atau pembayaran terkini.

**B. Mengubah Tema Layar (Dark / Light Mode):**
1. Klik ikon **Tema** di header kanan atas (antara tombol Reload dan ikon Lonceng).
2. Tampilan langsung berubah dan preferensi Anda tersimpan otomatis di browser perangkat tersebut.

**C. Mengamankan Draft saat Meninggalkan Halaman:**
1. Apabila dialog **"Tinggalkan Halaman?"** muncul saat Anda berpindah menu, klik **Batal** jika Anda ingin kembali menyelesaikan dan menyimpan isian.
2. Klik **Tinggalkan Halaman** hanya jika Anda memang ingin membatalkan perubahan yang belum disimpan.

**D. Menyesuaikan Tampilan Kolom Tabel:**
1. Pada halaman bertabel besar (misalnya **Data Penjualan**), klik tombol **Pengaturan Tabel** di toolbar kiri atas tabel.
2. Pilih ukuran teks yang nyaman (**1x**, **2x**, atau **3x**).
3. Centang atau hapus centang nama kolom untuk menampilkan/menyembunyikannya, gunakan panah naik/turun untuk mengatur prioritas urutan kolom, lalu klik **Simpan Pengaturan** (atau **Reset** untuk kembali ke tata letak awal).

### Business Rules
- Setiap tabel dengan banyak kolom dilengkapi area *scrollbar* horizontal dan vertikal berukuran ergonomis agar mudah digeser dengan *mouse* maupun *trackpad*.
- Preferensi tema dan tata letak **Pengaturan Tabel** disimpan per browser/perangkat pengguna.

### Screenshot Placeholder
![SS-002 — Header, Sidebar Terbuka, dan Indikator Live Sync](./assets/screenshots/SS-002-header-sidebar-livesync.png)
*Gambar 7.2 — Tata letak kerangka utama (`SS-002`): **①** Sidebar menu melebar, **②** Indikator `LIVE` & tombol `Reload`, **③** Pengaturan tema, lonceng notifikasi & Pengaturan, serta **④** Chip profil pengguna aktif.*

---

## 7.3 Profil Pengguna (`/profile`)

### Tujuan
Menampilkan informasi akun yang sedang masuk dan memungkinkan pengguna memperbarui data kontak pribadinya secara mandiri.

### Akses Menu
Klik chip nama/role Anda di pojok kanan atas **Header** (`Buka profil admin`), atau buka rute `/profile`.

### Role yang Dapat Mengakses
**SVP (`administrator`)**, **Admin Operasional (`admin`)**, dan **Finance (`finance`)**. *(Untuk profil khusus kurir di antarmuka mobile, lihat **Bab 12** & **Bab 13**).*

### Overview Halaman & Fungsi Elemen
- **Kartu Profil Kiri**: Menampilkan avatar pengguna, nama lengkap, jabatan/lencana peran, dan 3 kartu ringkasan cepat (**Member Sejak**, **Total Order**, **Rating**).
- **Kartu Rincian Profil (Kanan Atas)**: Menampilkan bidang **Nama Lengkap**, **Email**, **Nomor Telepon**, **Perusahaan**, **Alamat Lengkap**, dan **Bio**, dilengkapi tombol **Edit Profil** (atau **Batal** dan **Simpan** saat mode edit aktif).
- **Kartu Aktivitas Terakhir (Kanan Bawah)**: Menampilkan ringkasan 4 aktivitas terakhir peran terkait.

### Cara Menggunakan
1. Klik profil Anda di kanan atas layar untuk membuka halaman **Profil**.
2. Klik tombol **Edit Profil**.
3. Perbarui informasi yang diperlukan (utamanya **Nama Lengkap**, **Email**, **Nomor Telepon**, dan **Alamat Lengkap**).
4. Klik tombol **Simpan** untuk menyimpan perubahan, atau klik **Batal** untuk membatalkan pengeditan.

### Hasil dan Status
Data nama, email, nomor telepon, dan alamat yang diperbarui akan langsung tersimpan ke akun pengguna serta tercermin di pojok kanan atas header.

> **Catatan**: Perubahan foto profil maupun kebijakan penambahan informasi perusahaan/bio mengikuti kebijakan pengisian profil internal (*lihat Needs Business Confirmation*).

### Screenshot Placeholder
![SS-003 — Halaman Profil Pengguna](./assets/screenshots/SS-003-profil-pengguna.png)
*Gambar 7.3 — Halaman Profil Pengguna & ringkasan aktivitas akun (`SS-003`).*

---

## 7.4 Pusat Notifikasi & Riwayat Notifikasi (`/notifikasi`)

### Tujuan
Memberikan peringatan cepat kepada tim operasional dan keuangan mengenai tagihan pelanggan yang belum lunas maupun order skema **Bayar di Awal** yang menunggu verifikasi pembayaran di Stage 1, serta menyediakan log pengiriman email sistem (**SMTP**) untuk pengawasan SVP.

### Akses Menu
- **Ringkasan Cepat (`Popover`)**: Klik ikon **Lonceng** di Header kanan atas.
- **Halaman Lengkap**: Klik **Lihat Semua Notifikasi** pada bagian bawah Popover, atau akses `/notifikasi`.

### Role yang Dapat Mengakses
- **Notifikasi Operasional (In-App)**: **SVP**, **Admin Operasional**, dan **Finance** (menyesuaikan data modul yang boleh diakses oleh peran terkait).
- **Tab Riwayat Pengiriman Email (SMTP)**: Khusus **SVP (`administrator`)**.

### Overview Halaman & Fungsi Elemen
- **Pada Popover Lonceng**:
  - Menampilkan badge jumlah **Baru** (merah) atau **Semua Terbaca** (hijau), serta tombol **Tandai Dibaca** untuk menandai seluruh notifikasi terbaca sekaligus.
  - Setiap item notifikasi memiliki badge prioritas (**Urgent**, **Penting**, atau **Info**) dan badge tipe (**Tagihan** atau **Operasional**), detail order/nopol, serta tombol cepat **Dibaca** dan **WA** (membuka chat WhatsApp ke nomor pelanggan).
- **Pada Halaman `/notifikasi`**:
  - Tombol **Kembali** dan **Tandai Semua Dibaca** di bar atas.
  - **Tab 1 — `Notifikasi Operasional`**: Filter pencarian teks (customer, nopol, nomor order), dropdown kategori (**Semua**, **Tagihan**, **Operasional**), status baca (**Belum Dibaca** / **Sudah Dibaca**), tabel 7 kolom (**Status**, **Prioritas & Tipe**, **Pemberitahuan**, **Customer & Nopol**, **Sisa / Nominal**, **Jatuh Tempo**, **Aksi** `Dibaca` / `WA` / `Order`), serta kontrol paginasi (`10`/`25`/`50`).
  - **Tab 2 — `Riwayat Pengiriman Email (SMTP)` (Khusus SVP)**: Filter pencarian penerima/referensi, filter status (**BERHASIL** / **GAGAL**), tombol **Segarkan**, dan tabel 6 kolom (**Waktu Kirim**, **Penerima Email**, **Referensi / Order**, **Judul Notifikasi**, **Status Pengiriman**, **Keterangan / Pesan**).

### Cara Menggunakan
**A. Menindaklanjuti Notifikasi dari Header:**
1. Klik ikon **Lonceng** di topbar kanan atas ketika ada lencana angka merah.
2. Periksa pemberitahuan berlabel **Urgent** atau **Penting** terlebih dahulu:
   - Klik tombol **WA** untuk langsung menghubungi pelanggan melalui WhatsApp mengenai tagihan/konfirmasi.
   - Klik langsung pada baris notifikasi untuk menandainya terbaca dan melompat otomatis ke halaman **Order Tracking** (`/order/tracking`).
   - Klik **Lihat Semua Notifikasi** di bawah popover jika daftar notifikasi cukup banyak.

**B. Memeriksa Log Email SMTP (Khusus SVP):**
1. Buka halaman `/notifikasi` lalu klik tab **Riwayat Pengiriman Email (SMTP)**.
2. Gunakan pencarian atau filter **GAGAL** jika ingin memeriksa kendala pengiriman notifikasi email.
3. Klik **Segarkan** untuk memuat catatan pengiriman terbaru.

### Business Rules
- Notifikasi berprioritas **Urgent** muncul otomatis untuk tagihan belum lunas dengan sisa piutang besar atau melewati batas jatuh tempo lebih dari 3 hari, serta order **Bayar di Awal** di Stage 1 yang pembayarannya belum terverifikasi.
- Status "Sudah Dibaca" pada daftar notifikasi in-app bersifat lokal per pengguna di browser yang dipakai.

### Relasi dengan Modul Lain
Mengambil data dari **Order Tracking (Stage 1: Verifikasi)** dan **Finance (Belum & Kurang Bayar)**, serta terhubung ke pengaturan pemicu notifikasi pada **Pengaturan (`/settings`)**.

### Screenshot Placeholder
![SS-005 — Riwayat Notifikasi & Pengiriman Email SMTP](./assets/screenshots/SS-005-notifikasi-dan-riwayat.png)
*Gambar 7.4 — Pusat Riwayat Notifikasi (`SS-005`): **①** Tab Notifikasi Operasional & Riwayat SMTP, **②** Tombol Tandai Semua Dibaca, dan **③** Filter & daftar log notifikasi.*

---

## 7.5 Pengaturan Sistem & Keamanan Akun (`/settings`)

### Tujuan
Mengatur preferensi notifikasi email sistem (oleh SVP) dan menjaga keamanan kata sandi seluruh akun pengguna secara berkala.

### Akses Menu
- **Desktop Shell (SVP, Admin, Finance)**: Klik ikon **Gir (`Pengaturan sistem`)** di Header kanan atas (`/settings`).
- **Messenger Workspace (`messenger`)**: Klik ikon **Gir (`Pengaturan & Keamanan Akun`)** di pojok kanan atas **Messenger Workspace** (halaman akan menampilkan tombol **Kembali ke Workspace**).

### Role yang Dapat Mengakses
- **Tab `Notifikasi`**: Dapat **dikelola/disimpan hanya oleh SVP (`administrator`)**. Peran lain hanya dapat melihat status pengaturan aktif dalam **Mode Lihat Saja**.
- **Tab `Keamanan Akun`**: Dapat digunakan oleh **seluruh 4 peran** termasuk **Messenger/Kurir**.

### Overview Halaman & Fungsi Elemen
- **Tab 1 — `Notifikasi`**:
  - Lencana info & banner **Mode Lihat Saja** (bila login selain SVP).
  - 4 sakelar notifikasi email sistem:
    1. **Reminder & Pengingat Tagihan** (*Modul Finance*)
    2. **Tagihan Baru & Perubahan Status Pembayaran** (*Modul Invoice*)
    3. **Update Status Dokumen & Order** (*Modul Order*)
    4. **Peringatan Proses Penting yang Gagal** (*Sistem & Diagnostik*)
  - Keterangan waktu simpan terakhir beserta tombol **Simpan Pengaturan Notifikasi** (khusus SVP).
- **Tab 2 — `Keamanan Akun`**:
  - Formulir **Ganti Kata Sandi Akun** (lencana **Wajib Minimal 8 Karakter**): kolom **Kata Sandi Saat Ini**, **Kata Sandi Baru**, **Konfirmasi Kata Sandi Baru**, 4 indikator syarat visual (*Minimal 8 karakter*, *Konfirmasi cocok*, *Berbeda dari kata sandi lama*, *Kombinasi huruf & angka*), dan tombol **Perbarui Kata Sandi**.
  - Kartu **Autentikasi Dua Faktor (2FA)**: sakelar **Aktifkan Verifikasi OTP** untuk lapisan pengamanan tambahan *(penerapan verifikasi OTP tingkat sistem menunggu konfirmasi kebijakan keamanan — lihat Needs Business Confirmation)*.
  - Kartu **Kebijakan Keamanan Akun**: panduan ringkas menjaga kerahasiaan kata sandi.

### Cara Menggunakan
**A. Mengubah Pengaturan Notifikasi Sistem (Khusus SVP):**
1. Buka menu **Pengaturan** (`/settings`) dan pilih tab **Notifikasi**.
2. Aktifkan atau nonaktifkan sakelar pada 4 kategori notifikasi sesuai kebutuhan operasional.
3. Klik **Simpan Pengaturan Notifikasi**.

**B. Mengganti Kata Sandi Akun (Semua Role):**
1. Buka menu **Pengaturan** dan pilih tab **Keamanan Akun**.
2. Masukkan kata sandi Anda yang sekarang pada kolom **Kata Sandi Saat Ini**.
3. Ketik kata sandi baru minimal **8 karakter** (dianjurkan kombinasi huruf dan angka, berbeda dari kata sandi lama) pada kolom **Kata Sandi Baru**.
4. Ketik ulang kata sandi baru yang persis sama pada kolom **Konfirmasi Kata Sandi Baru**.
5. Klik **Perbarui Kata Sandi**.
6. Jika berhasil, kata sandi Anda langsung berubah dan sesi tetap terjaga dengan aman.

### Business Rules
- Kata sandi baru wajib minimal 8 karakter dan tidak boleh sama dengan kata sandi sebelumnya.
- Role selain **SVP** tidak dapat mengubah konfigurasi pengiriman notifikasi email sistem.

### Screenshot Placeholder
![SS-004 — Pengaturan Notifikasi Sistem](./assets/screenshots/SS-004-pengaturan-akun-notifikasi.png)
*Gambar 7.5 — Halaman Pengaturan Sistem & preferensi notifikasi operasional (`SS-004`).*

---

# BAB 8 — Dashboard Utama (`/dashboard`)

## 8.1 Dashboard Utama

### Tujuan
Menyajikan ringkasan visual eksekutif mengenai volume berkas aktif, jumlah klien, pekerjaan lapangan/dokumen yang tertunda, tren kinerja bulanan, distribusi jenis layanan, jadwal operasional harian, serta aktivitas pengguna terkini dalam satu layar pembuka.

> **Catatan Pemisahan Modul**: Halaman ini adalah **Dashboard Utama** untuk lingkungan Desktop (**SVP**, **Admin Operasional**, dan **Finance**). Untuk ringkasan tugas khusus kurir lapangan pada tampilan mobile, lihat **Bab 12 — Dashboard Messenger**.

### Akses Menu
Klik menu **Dashboard** di urutan paling atas **Sidebar**, atau buka rute `/dashboard` (halaman otomatis terbuka setelah login bagi pengguna Desktop).

### Role yang Dapat Mengakses
**SVP (`administrator`)**, **Admin Operasional (`admin`)**, dan **Finance (`finance`)**. *(Pada peran Finance, daftar Aktivitas Terbaru hanya tampil apabila izin audit log diaktifkan oleh SVP; untuk tampilan KPI & grafik tetap tersedia).*

### Overview Halaman
Halaman terdiri atas **4 baris/bagian utama**:
1. **Baris 1 — Tiga Kartu KPI Utama**: **Berkas Aktif** (dengan filter rentang waktu), **Total Client**, dan **Task Pending**.
2. **Baris 2 — Dua Grafik Analitik**: Grafik area **Tren Profit & Order** (6 bulan terakhir) di sebelah kiri dan diagram donat **Distribusi Layanan** di sebelah kanan.
3. **Baris 3 — Kalender & Pengingat Harian**: **Kalender Operasional** di kiri dan panel **Jadwal & Reminder** untuk tanggal terpilih di kanan.
4. **Baris 4 — Log Ringkas**: Daftar 5 **Aktivitas Terbaru** yang baru terjadi dalam sistem.

### Fungsi Elemen
- **Kartu `Berkas Aktif`**: Menampilkan jumlah berkas/order yang masuk sesuai rentang waktu pilihan pada dropdown di pojok kartu (**Per Hari**, **Per Minggu**, **Per Bulan** [bawaan], atau **Per Tahun**), lengkap dengan total keseluruhan berkas.
- **Kartu `Total Client`**: Menampilkan jumlah pelanggan tercatat beserta total berkas yang sudah tuntas.
- **Kartu `Task Pending`**: Menampilkan jumlah pekerjaan operasional tertunda dan total proses aktif saat ini.
- **Grafik `Tren Profit & Order`**: Menggambarkan pergerakan profit bulanan selama 6 bulan berjalan berdasarkan data transaksi nyata. Arahkan kursor (*hover*) ke titik bulan pada grafik untuk melihat rincian nominal dalam format Rupiah lengkap.
- **Grafik `Distribusi Layanan`**: Mengelompokkan proporsi order ke dalam 4 kelompok utama (**Perpanjang STNK**, **Balik Nama**, **Mutasi**, dan **Lainnya**) beserta persentase dan jumlah berkas masing-masing.
- **Kalender Operasional**: Tanggal yang memiliki titik penanda khusus menunjukkan adanya jadwal penagihan, penjemputan, atau pengantaran pada tanggal tersebut.
- **Panel `Jadwal & Reminder`**: Menampilkan daftar pengingat untuk tanggal yang dipilih pada kalender, lengkap dengan lencana jenis kegiatan:
  - **Tagihan**: Pembayaran/invoice jatuh tempo yang perlu ditindaklanjuti.
  - **Jemput**: Order pada tahap penjadwalan/penjemputan dokumen.
  - **Antar**: Order pada tahap pengantaran/serah terima dokumen ke pelanggan.
- **Kartu `Aktivitas Terbaru`**: Menampilkan maksimal 5 catatan audit terbaru lengkap dengan ikon status (hijau untuk penambahan/persetujuan/arsip, kuning/pending untuk pembaruan, dan peringatan untuk aksi penghapusan/pembatalan).

### Cara Menggunakan
1. Setelah masuk ke sistem, perhatikan tiga kartu **KPI** di bagian atas untuk mengukur beban berkas harian atau bulanan; ubah dropdown **Per Bulan** pada kartu **Berkas Aktif** menjadi **Per Hari** atau **Per Minggu** sesuai kebutuhan pantauan.
2. Arahkan kursor ke grafik **Tren Profit & Order** dan **Distribusi Layanan** untuk meninjau tren performa 6 bulan terakhir dan komposisi jenis pengurusan terlaris.
3. Klik salah satu tanggal bertanda pada **Kalender Operasional** untuk melihat daftar **Tagihan**, **Jemput**, dan **Antar** yang harus diselesaikan tim pada hari tersebut.
4. Tinjau kotak **Aktivitas Terbaru** di bagian bawah untuk memantau perubahan penting terakhir yang dilakukan oleh tim.
5. Gunakan menu di **Sidebar** (seperti **Order → Order Tracking** atau **Finance → Belum & Kurang Bayar**) untuk langsung menindaklanjuti item yang muncul pada jadwal pengingat.

### Relasi dengan Modul Lain
Menghimpun data ringkas secara otomatis dari **Buat Order**, **Order Tracking**, **Finance (Invoice, Kas Kantor & Profit)**, serta **Manajemen → Riwayat Aktivitas (Audit Log)**.

### Screenshot Placeholder
![SS-006 — Dashboard Utama SUN89](./assets/screenshots/SS-006-dashboard-utama.png)
*Gambar 8.1 — Dashboard Utama Admin SUN89 (`SS-006`): **①** Tiga kartu KPI operasional, **②** Grafik Tren Profit & Order serta Distribusi Layanan, dan **③** Kalender Operasional & Jadwal Reminder.*
