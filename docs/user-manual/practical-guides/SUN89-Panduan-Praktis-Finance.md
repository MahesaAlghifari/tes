# SUN89 ADMIN — PANDUAN PRAKTIS FINANCE

**Panduan Langkah demi Langkah untuk Mengelola Keuangan**

---

# HALAMAN 2 — CARA MENGGUNAKAN PANDUAN

## 1. Untuk Siapa Panduan Ini?

Panduan praktis ini disusun khusus untuk staf **Finance (`finance`)** agar dapat menjalankan pekerjaan keuangan harian di aplikasi **Admin SUN89** secara cepat, jelas, dan tanpa istilah teknis.

| Area Menu di Aplikasi | Hak Akses & Tugas Staf Finance (`finance`) |
|---|---|
| **Modul Finance (8 Menu Utama)** | Mengelola harian: **Profit**, **Kas Messenger** *(uang jalan & klaim kurir)*, **Kas Kantor**, **Data Penjualan** *(8 kategori layanan + formulir 3-tab)*, **Belum & Kurang Bayar** *(penagihan & pelunasan)*, **Profit Terpending**, **Cashback Terpending** *(pencairan kelebihan bayar/refund)*, serta **Laba Rugi**. |
| **Master Data: Metode Pembayaran** | Menambah, mengubah, atau menonaktifkan rekening bank, QRIS, dan kas tunai. |
| **Menu Pemantauan (Mode Lihat Saja)** | Melihat **Dashboard Utama**, **Order Tracking** *(Stage 1–5 & Stage 7–8)*, **Rekap Order**, dan **Messenger History** untuk pengecekan berkas maupun klaim kurir. |
| **Batas Kewenangan Khusus SVP** | Persetujuan **Stage 6 (Supervisi)**, pembatalan transaksi/pencairan yang sudah tercatat (**Void**), serta penghapusan baris mutasi kas **hanya dapat dilakukan oleh Supervisor (`SVP`)**. |

## 2. Cara Mengikuti Petunjuk di Buku Ini

1. **Cari tugas keuangan** yang ingin Anda kerjakan pada **Daftar Isi** di bawah ini.
2. **Perhatikan gambar layar** di awal setiap prosedur beserta tanda nomor merah **`①`**, **`②`**, **`③`** untuk menemukan letak tombol dan kolom.
3. **Ikuti langkah bernomor (`1, 2, 3...`)** secara berurutan. Nama menu, tombol, kolom, dan status ditulis **tebal** sesuai tampilan aplikasi.

> **Catatan Referensi:** Buku ini merupakan panduan kerja ringkas dari dokumen resmi *SUN89 Admin User Manual v1.0 Final*. Kebijakan keuangan yang ditandai *(menunggu konfirmasi kebijakan perusahaan)* tetap mengikuti ketetapan tertulis manajemen.

## 3. Daftar Isi Buku 2 (Finance)

| Halaman | Topik Panduan Praktis |
|---|---|
| **Halaman 1** | Sampul Buku — Panduan Praktis Finance |
| **Halaman 2** | Cara Menggunakan Panduan & Batas Akses Peran Finance |
| **Halaman 3** | Login dan Mengenal Dashboard Finance |
| **Halaman 4** | Mengenal Struktur Menu Finance dan Navigasi Harian |
| **Halaman 5** | Melihat Ringkasan Keuntungan pada Menu **Profit** (`/finance/profit`) |
| **Halaman 6** | Mengelola Uang Jalan & Klaim Kurir pada **Kas Messenger** (`/finance/kas-messenger`) |
| **Halaman 7** | Mencatat Pemasukan & Pengeluaran pada **Kas Kantor** (`/finance/kas-kantor`) |
| **Halaman 8** | Mencari, Memeriksa & Mencetak **Data Penjualan** (`/finance/data-penjualan/:category`) |
| **Halaman 9** | Menagih & Mencatat Pelunasan pada **Belum atau Kurang Bayar** (`/finance/belum-bayar`) |
| **Halaman 10** | Memantau Transaksi Tertahan pada **Profit Terpending** (`/finance/profit-pending`) |
| **Halaman 11** | Mencairkan Pengembalian Dana pada **Cashback Pending** (`/finance/cashback-pending`) |
| **Halaman 12** | Membaca Laporan & Rincian Transaksi pada **Laba Rugi** (`/finance/laba-rugi`) |
| **Halaman 13** | Pengelolaan Transaksi: Formulir 3-Tab Data Penjualan & Metode Pembayaran |
| **Halaman 14** | Monitoring dan Pengecekan Lintas Modul (`Order Tracking`, `Rekap Order`, `Messenger History`) |
| **Halaman 15** | Notifikasi Tagihan dan Solusi Kendala Umum Finance |

---

# HALAMAN 3 — LOGIN DAN MENGENAL DASHBOARD FINANCE

## A. Cara Login ke Sistem

Masuk ke aplikasi **Admin SUN89** menggunakan akun kerja **Finance**.

![Halaman Login Admin SUN89](../assets/screenshots/SS-001-login-page.png)
*Gambar 2.1 — Halaman Login Admin SUN89: masukkan Email dan Password akun Finance lalu klik Masuk ke Sistem.*

1. Buka alamat aplikasi **Admin SUN89** pada browser komputer Anda.
2. Masukkan alamat email kerja Anda pada kolom **Email**.
3. Masukkan kata sandi pada kolom **Password** *(klik ikon mata di kanan kolom bila ingin memeriksa ketikan)*.
4. *(Opsional)* Centang **Ingat saya** bila menggunakan perangkat kerja pribadi *(durasi sesi menunggu konfirmasi kebijakan perusahaan)*.
5. Klik tombol **Masuk ke Sistem**.
6. **Tanda berhasil:** Anda langsung masuk ke halaman **Dashboard Utama (`/dashboard`)**.

## B. Membaca Informasi Keuangan pada Dashboard Utama (`/dashboard`)

Gunakan halaman pembuka **Dashboard Utama** untuk melihat tren profit bulanan dan daftar pengingat tagihan jatuh tempo hari ini.

![Halaman Dashboard Utama](../assets/screenshots/SS-006-dashboard-utama.png)
*Gambar 2.2 — Dashboard Utama: **①** Tiga kartu ringkasan berkas & tugas, **②** Grafik Tren Profit & Order (6 bulan) serta Distribusi Layanan, **③** Kalender Operasional & Jadwal Tagihan.*

1. Klik **Dashboard** di paling atas **Sidebar kiri** (otomatis tampil setelah login).
2. Periksa **3 kartu ringkasan atas (`①`)** untuk mengetahui jumlah **Berkas Aktif**, **Total Client**, dan **Task Pending**.
3. Arahkan kursor ke titik bulan pada grafik **Tren Profit & Order (`②`)** untuk melihat nominal profit bulanan dalam Rupiah selama 6 bulan terakhir.
4. Klik tanggal yang memiliki titik penanda pada **Kalender Operasional (`③`)**, lalu periksa daftar berlabel **Tagihan** pada panel **Jadwal & Reminder** di sebelah kanan untuk mengetahui piutang/invoice yang perlu ditindaklanjuti hari itu.

---

# HALAMAN 4 — MENGENAL MENU FINANCE

## A. Navigasi Menu Samping (`Sidebar`) & Tombol Bar Atas

Kenali letak kelompok menu **Finance** di sisi kiri layar serta tombol penyegaran data di bagian kanan atas.

![Menu Samping dan Bar Atas Admin SUN89](../assets/screenshots/SS-002-header-sidebar-livesync.png)
*Gambar 2.3 — Navigasi utama aplikasi: **①** Kelompok menu di Sidebar kiri, **②** Indikator `LIVE` & tombol `Reload`, **③** Tema, Lonceng Notifikasi & Gir Pengaturan, **④** Profil akun.*

1. **Membuka Menu Finance (`①`):** Pada **Sidebar kiri**, klik kelompok menu **Finance** untuk menampilkan 8 submenu keuangan harian.
2. **Menyegarkan Data Terbaru (`②`):** Klik tombol **Reload** di kanan atas kapan saja untuk memuat pembaruan pembayaran atau persetujuan order terbaru dari Admin/SVP *(pastikan indikator di sebelahnya bertulis **LIVE**)*.
3. **Pengaturan Akun & Logout (`③` & `④`):**
   - Klik ikon **Lonceng** untuk mengecek pengingat tagihan jatuh tempo.
   - Klik ikon **Gir (`Pengaturan`) → Tab `Keamanan Akun`** untuk mengganti kata sandi akun Anda.
   - Klik **Nama Akun (`④`)** untuk memperbarui kontak profil Anda, atau klik **Logout** di kiri bawah Sidebar saat selesai bekerja.

## B. Peta 8 Submenu Finance untuk Pekerjaan Harian

| Nama Submenu Finance | Kapan Anda Membuka Menu Ini? |
|---|---|
| **1. Profit** (`/finance/profit`) | Saat ingin melihat rekap uang masuk, uang keluar, dan keuntungan per jenis layanan atau per rekening bank. |
| **2. Kas Messenger** (`/finance/kas-messenger`) | Saat ingin mencatat pemberian uang jalan (*Top-Up*) ke kurir atau menyetujui dan mencairkan klaim biaya bensin/parkir/tol kurir. |
| **3. Kas Kantor** (`/finance/kas-kantor`) | Saat ingin mencatat pemasukan kas kantor atau pengeluaran biaya operasional kantor sehari-hari. |
| **4. Data Penjualan** (`/finance/data-penjualan/:category`) | Saat ingin memeriksa buku besar penjualan per kategori layanan, menambah/mengubah data transaksi, atau mencetak detail order A4. |
| **5. Belum & Kurang Bayar** (`/finance/belum-bayar`) | Saat ingin menagih sisa pembayaran pelanggan via WhatsApp, mencetak **Invoice A5**, mencatat pelunasan, atau mencetak **Kwitansi A5**. |
| **6. Profit Terpending** (`/finance/profit-pending`) | Saat ingin memeriksa order yang uangnya sudah masuk tetapi profitnya masih ditahan karena biaya Samsat belum final atau melebihi tagihan. |
| **7. Cashback Terpending** (`/finance/cashback-pending`) | Saat ingin mencairkan kelebihan bayar pelanggan atau mengembalikan DP order batal, serta mencetak **Voucher Refund A5**. |
| **8. Laba Rugi** (`/finance/laba-rugi`) | Saat ingin melihat laporan **Laba Rugi Bersih** perusahaan dan memeriksa rincian transaksi pembentuk setiap angka laporan. |

---

# HALAMAN 5 — PROFIT

## Cara Membuka dan Membaca Halaman Profit (`/finance/profit`)

Gunakan halaman **Profit** untuk melihat ringkasan uang masuk, uang keluar, dan margin keuntungan dari setiap jenis layanan pengurusan beserta rincian per rekening/saluran pembayaran.

![Halaman Profit Finance](../assets/screenshots/SS-023-finance-profit.png)
*Gambar 2.4 — Halaman Profit: **①** Filter tanggal, metode pembayaran & layanan, **②** Rincian per rekening bank saat baris layanan diklik, **③** Tiga kartu ringkasan total.*

### Langkah-langkah

1. Klik **Sidebar → Finance → Profit**.
2. Pada bar filter di bagian atas (`①`), pilih:
   - Rentang tanggal transaksi (**Dari** dan **Sampai**) atau tombol periode cepat.
   - **Metode Pembayaran** tertentu (misalnya rekening bank, QRIS, atau Tunai) bila ingin menyaring satu saluran kas.
   - **Jenis Pengurusan** tertentu bila ingin fokus pada satu layanan.
3. Periksa **3 kartu ringkasan (`③`)** untuk membaca total keseluruhan pada periode terpilih:
   - Total berkas dan **Uang Masuk**.
   - Total **Uang Keluar** (biaya pengurusan).
   - Total **Profit** yang diperoleh.
4. **Melihat Rincian Rekening per Layanan (`②`):**
   - Klik langsung pada salah satu baris layanan di tabel (contoh: **`Perpanjangan 1 Tahun`**).
   - Baris tersebut akan terbuka ke bawah menampilkan daftar saluran pembayaran (misalnya *Transfer Bank Contoh A*, *Tunai*, atau *QRIS*) lengkap dengan jumlah berkas, uang masuk, uang keluar, dan profit pada masing-masing saluran.
5. **Mengunduh Laporan:** Klik tombol **CSV** atau **PDF** di kanan atas tabel untuk menyimpan rekap Profit sesuai filter yang sedang aktif.

---

# HALAMAN 6 — KAS MESSENGER

## A. Mencatat Uang Jalan Kurir pada Tab `Buku Kas Messenger` (`/finance/kas-messenger`)

Gunakan tab **Buku Kas Messenger** untuk mencatat pemberian uang jalan (*Top-Up*) kepada kurir maupun pengeluaran kas operasional kurir.

![Halaman Kas Messenger Tab Buku Kas](../assets/screenshots/SS-024a-finance-kas-messenger-buku.png)
*Gambar 2.5 — Tab Buku Kas Messenger: kartu ringkasan saldo kas kurir, filter, tombol `+ Tambah`, dan tabel mutasi kas kurir.*

1. Klik **Sidebar → Finance → Kas Messenger**, lalu pastikan Anda berada pada tab **Buku Kas Messenger**.
2. Klik tombol **+ Tambah** di kanan atas tabel.
3. Isi formulir pencatatan kas kurir:
   - **Tanggal**: tanggal transaksi kas.
   - **Jenis Kas** & **Nama Messenger**: pilih nama kurir terkait.
   - **Tipe Transaksi**: pilih **`Kas Masuk (Top-Up)`** untuk penambahan saldo uang jalan kurir, atau **`Kas Keluar (Operasional)`** untuk pengeluaran kas kurir.
   - **Nominal (Rupiah)**, **Metode Pembayaran**, dan **Keterangan**.
4. Klik **Simpan**.
5. **Tanda berhasil:** Baris transaksi baru muncul di tabel **Buku Kas Messenger** dan kartu saldo kas kurir di bagian atas otomatis diperbarui.

## B. Menyetujui & Mencairkan Klaim Kurir pada Tab `Pengajuan Biaya Operasional`

Gunakan tab **Pengajuan Biaya Operasional** untuk memeriksa klaim bensin, parkir, tol, dan transportasi yang dikirim kurir dari ponsel.

![Halaman Kas Messenger Tab Pengajuan Biaya Operasional](../assets/screenshots/SS-024b-finance-kas-messenger-pengajuan.png)
*Gambar 2.6 — Tab Pengajuan Biaya Operasional: **①** Tombol pindah tab, **②** Filter status klaim, **③** Tombol `Tinjau & Setujui` serta `Cairkan Kas`.*

1. Klik tombol tab **Pengajuan Biaya Operasional (`①`)** di atas halaman **Kas Messenger**.
2. Pilih filter status **`Diajukan` (`②`)** untuk menampilkan klaim baru dari kurir yang menunggu pemeriksaan.
3. **Meninjau & Menyetujui Klaim (`Tinjau & Setujui` `③`):**
   - Klik tombol **Tinjau & Setujui** pada baris klaim (`REIMB-...`).
   - Periksa rincian kategori biaya, tanggal, nominal yang diajukan, dan foto struk/kuitansi.
   - Masukkan **Nominal Disetujui** *(jika disetujui sebagian atau ditolak, isi alasan/catatan pemeriksaan)*, lalu klik **Setujui Pengajuan** (atau **Tolak Pengajuan**).
4. **Mencairkan Dana Klaim (`Cairkan Kas` `③`):**
   - Pada klaim yang sudah berstatus **`Disetujui`**, klik tombol **Cairkan Kas**.
   - Pilih **Metode Pembayaran** pencairan, lalu klik **Cairkan & Catat ke Kas**.
5. **Tanda berhasil:** Status klaim berubah menjadi **`Dibayar`** dan pengeluaran tersebut otomatis tercatat di **Buku Kas Messenger**. *(Catatan: Penghapusan mutasi kas atau pembatalan/**Void** klaim yang sudah dicairkan hanya dapat dilakukan oleh **SVP**)*.

---

# HALAMAN 7 — KAS KANTOR

## Cara Mencatat dan Memantau Mutasi `Kas Kantor` (`/finance/kas-kantor`)

Gunakan halaman **Kas Kantor** untuk mencatat pemasukan kas kantor (*Debit*) serta pengeluaran operasional kantor sehari-hari (*Kredit*). *(Catatan: Kas Kantor dan Kas Messenger adalah dua buku kas yang terpisah; tidak ada perpindahan saldo otomatis di antara keduanya)*.

![Halaman Kas Kantor Finance](../assets/screenshots/SS-025-finance-kas-kantor.png)
*Gambar 2.7 — Halaman Kas Kantor: kartu ringkasan Debit/Kredit/Saldo, filter periode & kategori, tombol `+ Tambah`, serta daftar mutasi kas kantor.*

### Langkah-langkah

1. Klik **Sidebar → Finance → Kas Kantor**.
2. Periksa kartu ringkasan di bagian atas halaman untuk melihat **Total Debit (Uang Masuk)**, **Total Kredit (Uang Keluar)**, dan **Saldo Kas Kantor** pada periode terpilih.
3. **Menambah Catatan Kas Baru:**
   - Klik tombol **+ Tambah** di kanan atas tabel.
   - Isi kolom formulir yang tersedia:
     - **Tanggal**: tanggal transaksi kas kantor.
     - **Penanggung Jawab**: nama staf yang bertanggung jawab atas transaksi tersebut.
     - **Tipe Mutasi**: pilih **`Debit (Masuk)`** untuk pemasukan kas kantor, atau **`Kredit (Keluar)`** untuk pengeluaran biaya kantor.
     - **Kategori Kas**: pilih kategori operasional yang sesuai (misalnya biaya operasional kantor, perlengkapan, utilitas, atau kategori yang tersedia).
     - **Nominal (Rupiah)**, **Metode Pembayaran** *(hanya metode berstatus **Aktif** yang dapat dipilih)*, serta **Keterangan** transaksi.
   - Klik **Simpan**.
4. **Mencari & Menyaring Mutasi Kas:**
   - Gunakan filter rentang tanggal, pilihan **Kategori Kas**, **Metode Pembayaran**, atau kotak pencarian untuk menemukan transaksi tertentu.
   - *(Catatan Otomatis)*: Pencairan pengembalian dana pelanggan dari menu **Cashback Terpending** juga otomatis tercatat sebagai pengeluaran (**Kredit**) pada **Kas Kantor**.
5. **Mengunduh Laporan Kas Kantor:** Klik tombol **CSV** atau **PDF** di kanan atas untuk mengekspor seluruh baris mutasi yang sesuai dengan filter aktif. *(Menghapus baris transaksi Kas Kantor hanya dapat dilakukan oleh **SVP**)*.

---

# HALAMAN 8 — DATA PENJUALAN

## A. Mencari dan Memeriksa `Data Penjualan` per Kategori Layanan (`/finance/data-penjualan/:category`)

Halaman **Data Penjualan** merupakan buku besar transaksi penjualan yang dikelompokkan ke dalam **8 kategori layanan**.

![Tabel Utama Data Penjualan](../assets/screenshots/SS-026-finance-data-penjualan.png)
*Gambar 2.8 — Tabel Utama Data Penjualan: **①** Pemilih 8 kategori layanan di samping judul, **②** Tombol `+ Tambah`, Filter, Pengaturan tabel, ekspor CSV/PDF, dan baris transaksi.*

1. Klik **Sidebar → Finance → Data Penjualan**.
2. Klik dropdown pemilih kategori di samping judul atas (`①`, contoh: **`Data Penjualan - Perpanjangan 1 Tahun`**) untuk berpindah di antara 8 kategori layanan.
   - *Catatan Istilah Layanan Mutasi:* Kategori **`Mutasi Asal Samsat`** dan **`Mutasi Antar Daerah`** pada halaman ini bersesuaian dengan nama layanan **`Mutasi Antar Samsat`** dan **`Mutasi Luar Daerah`** pada menu pembuatan Order.
3. Gunakan kotak pencarian (**Nomor Order / Nama Customer / Nomor Polisi**) atau tombol **Filter (`②`)** untuk menyaring daftar penjualan.
4. Klik tombol **Pengaturan tabel (`②`)** jika Anda ingin mengatur kolom keuangan mana saja yang ditampilkan di layar.
5. Klik tombol **CSV** atau **PDF** untuk mengunduh tabel penjualan pada kategori dan filter yang sedang dibuka.

## B. Membuka Halaman Detail Penjualan & Mencetak Ringkasan A4

Periksa rincian saluran uang masuk/keluar, komponen biaya, dan dokumen lampiran untuk satu transaksi penjualan.

![Halaman Detail Data Penjualan](../assets/screenshots/SS-028-finance-detail-penjualan.png)
*Gambar 2.9 — Halaman Detail Penjualan: **①** Kartu Saluran Uang Masuk & Uang Keluar, **②** Tabel 8 kolom rincian keuangan, **③** Enam kartu ringkasan saldo & seksi dokumen transaksi.*

1. Pada tabel **Data Penjualan**, klik ikon **Mata (`Detail`)** di kolom aksi baris transaksi yang ingin diperiksa.
2. Pada halaman **Detail Penjualan**:
   - Periksa kartu **Saluran Uang Masuk** dan **Saluran Uang Keluar (`①`)** untuk melihat rekening/metode pembayaran yang digunakan.
   - Periksa **Tabel Rincian Keuangan (`②`)** dan **6 Kartu Ringkasan (`③`)** (total tagihan, uang masuk, biaya Samsat, profit, maupun sisa tagihan/kelebihan bayar).
   - Gulir ke bagian bawah untuk memeriksa atau mengunduh **Dokumen Transaksi** yang terlampir.
3. Untuk mencetak lembar ringkasan transaksi ukuran **A4**, klik ikon **Printer (`Cetak`)** pada baris transaksi di tabel Data Penjualan atau di dalam halaman detail.

---

# HALAMAN 9 — BELUM ATAU KURANG BAYAR

## Cara Menagih, Mencetak Invoice A5 & Mencatat Pelunasan (`/finance/belum-bayar`)

Gunakan halaman **Belum & Kurang Bayar** untuk memantau piutang pelanggan, mengirim pengingat tagihan via WhatsApp, mencetak **Invoice A5**, mencatat pembayaran/pelunasan, dan mencetak **Kwitansi A5**.

![Halaman Belum dan Kurang Bayar](../assets/screenshots/SS-029-finance-belum-kurang-bayar-a5.png)
*Gambar 2.10 — Halaman Belum & Kurang Bayar: **①** Toolbar Filter, Pengaturan tabel & tombol `Log Audit Void`, **②** Perbedaan baris terkunci (`Menunggu Biaya Final`) vs siap dilunasi (`Bayar / Lunasi`).*

### Langkah-langkah

1. Klik **Sidebar → Finance → Belum & Kurang Bayar**.
2. **Mencari Tagihan Pelanggan:**
   - Ketik **Nomor Order**, **Nama Customer**, atau **Nomor Polisi** pada kotak pencarian, atau gunakan tombol **Filter (`①`)** untuk menyaring status (**Belum Bayar** atau **Kurang Bayar**).
3. **Mengirim Pengingat WhatsApp & Mencetak Invoice A5:**
   - Klik langsung nomor pada kolom **Nomor Telepon** untuk membuka chat pengingat tagihan ke WhatsApp pelanggan.
   - Klik tombol **Cetak** pada baris order untuk melihat pratinjau dan mencetak **Invoice A5** *(jika tarif wilayah belum lengkap, invoice akan menampilkan lencana `Estimasi Sementara`)*.
4. **Memeriksa Status Kunci Pembayaran (`②`):**
   - Jika tombol aksi masih bertulis **`Menunggu Biaya Final`** (ikon gembok), pelunasan belum bisa diinput karena order belum selesai direkonsiliasi oleh Admin di **Stage 5** dan disetujui SVP di **Stage 6**.
   - Jika tombol aksi sudah berwarna biru bertulis **`Bayar / Lunasi`**, klik tombol tersebut untuk mencatat pembayaran.
5. **Mencatat Pembayaran / Pelunasan (`Bayar / Lunasi`):**
   - Masukkan **Nominal Pembayaran** *(atau klik tombol cepat **`Lunasi Sisa`** agar terisi tepat sesuai sisa tagihan)*.
   - Pilih **Tanggal Pembayaran** dan pilih **Metode / Kas Masuk** yang aktif.
   - Unggah **Bukti Pembayaran / Struk Transfer (Wajib)** (format **PDF/JPG/JPEG/PNG/HEIC**, maks. **5 MB**), lalu klik **Simpan**.
6. **Tanda Berhasil & Cetak Kwitansi A5:**
   - Sisa tagihan berkurang (atau lunas dan berpindah dari daftar tunggakan).
   - Klik ikon cetak di samping catatan pembayaran pada modal untuk mencetak **Kwitansi Pembayaran A5**.
   - *(Khusus SVP)*: Jika terjadi kesalahan input pembayaran yang sudah tercatat, hanya **SVP** yang dapat menjalankan pembatalan (**Void**) dengan alasan wajib minimal 10 karakter, dan riwayatnya dapat dilihat semua staf Finance melalui tombol **Log Audit Void (`①`)**.

---

# HALAMAN 10 — PROFIT TRENDING (`PROFIT TERPENDING`)

## Cara Memantau dan Menindaklanjuti `Profit Terpending` (`/finance/profit-pending`)

Pada aplikasi **Admin SUN89**, menu pemantauan profit yang masih tertahan bernama **Profit Terpending** (`/finance/profit-pending`). Halaman ini menampilkan transaksi yang sudah menerima pembayaran dari pelanggan, tetapi keuntungannya belum diakui ke dalam **Laba Rugi Bersih** karena biaya Samsat belum final atau mengalami selisih **`Anomali Biaya (S > T)`**.

![Halaman Profit Terpending](../assets/screenshots/SS-030-finance-profit-terpending.png)
*Gambar 2.11 — Halaman Profit Terpending: kartu ringkasan dana tertahan, filter pencarian, dan tabel transaksi yang profitnya masih ditahan sementara.*

### Langkah-langkah

1. Klik **Sidebar → Finance → Profit Terpending**.
2. **Membaca Kartu Ringkasan & Tabel Transaksi Tertahan:**
   - Periksa kartu ringkasan di bagian atas untuk melihat jumlah transaksi yang tertahan, total uang masuk dari pelanggan, dan total biaya/selisih yang sedang ditahan.
   - Pada tabel, periksa kolom-kolom utama untuk setiap baris order:
     - **Nomor Order**, **Nama Customer**, **Nomor Polisi**, dan **Jenis Pengurusan**.
     - **Saluran Kas Masuk**: rekening/metode pembayaran tempat uang pelanggan diterima.
     - **Total Tagihan vs Biaya Samsat**: melihat apakah transaksi tertahan karena proses rekonsiliasi belum selesai atau karena biaya pokok Samsat melebihi tagihan (**`Anomali Biaya (S > T)`**).
3. **Mencari Transaksi Tertentu:**
   - Gunakan kotak pencarian atau filter periode/layanan di atas tabel untuk menemukan order tertentu.
4. **Melacak Posisi Order di Operasional (`Lacak`):**
   - Klik tombol **Lacak** di kolom aksi kanan pada baris transaksi yang tertahan.
   - Layar akan langsung mengarahkan Anda ke halaman **Order Tracking** pada tahap tempat order tersebut berada (misalnya masih di **Stage 4 Proses Samsat**, **Stage 5 Verifikasi Ulang**, atau **Stage 6 Supervisi**).
   - Koordinasikan dengan **Admin Operasional** (untuk menyelesaikan rekonsiliasi Stage 5) atau **SVP** (untuk persetujuan Stage 6) agar biaya final segera terkunci.

---

# HALAMAN 11 — CASHBACK PENDING (`CASHBACK TERPENDING`)

## Cara Mencairkan Kelebihan Bayar & Refund Pelanggan (`/finance/cashback-pending`)

Gunakan halaman **Cashback Terpending** untuk memproses pengembalian kelebihan bayar pelanggan (*overpayment*), pengembalian uang muka (DP) untuk order yang dibatalkan (*Customer Refund*), atau pencairan cashback yang telah disetujui.

![Halaman Cashback Terpending](../assets/screenshots/SS-039-finance-cashback-terpending.png)
*Gambar 2.12 — Halaman Cashback Terpending: **①** Tombol pindah tampilan `Antrean Aktif` vs `Riwayat Cashback (Arsip DB)`, **②** Kontras baris siap cair (`Pending` / tombol `Cairkan`) vs terkunci (`Menunggu Supervisi`).*

### Langkah-langkah

1. Klik **Sidebar → Finance → Cashback Terpending**.
2. **Memilih Tampilan Antrean (`①`):**
   - Klik **Antrean Aktif** untuk melihat daftar pengembalian dana yang belum selesai dicairkan.
   - Klik **Riwayat Cashback (Arsip DB)** untuk memeriksa arsip pengembalian dana yang sudah tuntas.
3. **Memeriksa Status Baris sebelum Pencairan (`②`):**
   - **`Menunggu Supervisi`** (tombol **Cairkan** terkunci ikon gembok): berlaku untuk order berjalan normal yang belum melewati persetujuan **Stage 5** dan **Stage 6**.
   - **`Pending`** (tombol **Cairkan** aktif): siap dicairkan oleh Finance. *(Catatan: Untuk order berstatus **Dibatalkan** yang sudah memiliki uang masuk/DP, tombol **Cairkan** langsung terbuka tanpa menunggu Stage 5/6)*.
4. **Mencairkan Dana (`Cairkan`):**
   - Pada baris berstatus **`Pending`**, klik tombol **Cairkan**.
   - Masukkan **Nominal yang Dicairkan** *(tidak boleh melebihi nilai kelebihan bayar/refund)*.
   - Pilih **Tanggal Kas Keluar** *(tersedia tombol cepat `Hari Ini`)* dan pilih **Metode Pembayaran Keluar** yang aktif.
   - Unggah **Bukti Transfer / Pencairan Dana (Wajib)** (format **PDF/JPG/JPEG/PNG/HEIC**, maks. **5 MB**), lalu klik **Simpan**.
   - **Tanda berhasil:** Status baris berubah menjadi **`Dibayar`** dan sistem otomatis mencatat pengeluaran (**Kredit**) pada **Kas Kantor**.
5. **Mencetak Voucher Refund A5 & Menyelesaikan Arsip (`Cetak` & `Selesai`):**
   - Pada baris berstatus **`Dibayar`**, klik tombol **Cetak** untuk mencetak **Voucher Refund A5** (dilengkapi 3 kolom tanda tangan: *Disetujui Oleh*, *Kasir Kas*, *Penerima Dana*).
   - Setelah dana dikonfirmasi diterima pelanggan, klik tombol **Selesai**, isi catatan penyelesaian bila perlu, lalu konfirmasi agar data dipindahkan ke **Riwayat Cashback (Arsip DB)**. *(Pembatalan/**Void** pencairan hanya dapat dilakukan oleh **SVP**)*.

---

# HALAMAN 12 — LABA RUGI

## Cara Membaca Laporan `Laba Rugi` & Rincian Transaksi (`/finance/laba-rugi`)

Gunakan halaman **Laba Rugi** untuk melihat perhitungan laba/rugi bersih perusahaan serta menelusuri daftar transaksi pembentuk setiap angka laporan (*Drill-Down*).

![Halaman Laporan Laba Rugi](../assets/screenshots/SS-031-finance-laba-rugi-drilldown.png)
*Gambar 2.13 — Halaman Laba Rugi: **①** Kartu utama `LABA RUGI BERSIH`, **②** Tabel Rekapitulasi Finansial dengan angka yang dapat diklik, **③** Tiga sakelar simulasi komponen pending (bawaan `OFF`).*

### Langkah-langkah

1. Klik **Sidebar → Finance → Laba Rugi**.
2. **Memilih Periode Laporan:**
   - Klik salah satu tombol periode di bagian atas (**Hari Ini**, **Minggu Ini**, **Bulan Ini**, **Bulan Lalu**, **Tahun Ini**, **Semua Data**) atau tentukan tanggal **Mulai** dan **Selesai**.
3. **Membaca Kartu `LABA RUGI BERSIH` (`①`):**
   - Periksa nominal hasil akhir beserta lencana status (**Surplus Usaha** atau **Defisit Operasional**).
4. **Menggunakan 3 Sakelar `Komponen yang Diperhitungkan` (`③`):**
   - Secara bawaan, ketiga sakelar (**Profit Terpending**, **Cashback Terpending**, dan **Tagihan Customer**) berada pada posisi **`OFF / Diabaikan`** agar laporan hanya menghitung uang yang benar-benar sudah terealisasi dan terverifikasi.
   - Nyalakan salah satu atau ketiga sakelar hanya jika Anda ingin melihat simulasi proyeksi apabila dana tertahan dan sisa tagihan pelanggan ikut dihitung.
5. **Membuka Rincian Transaksi di Balik Angka Tabel (`Drill-Down` `②`):**
   - Pada **Tabel Rekapitulasi Finansial**, klik langsung pada angka nominal berwarna di salah satu sel tabel (misalnya pada baris **Data Penjualan**, **Kas Kantor**, atau **Kas Messenger**).
   - Jendela **Detail Transaksi** akan terbuka menampilkan daftar transaksi pembentuk angka tersebut.
6. **Mengekspor Laporan:** Klik tombol **Export CSV** atau **Export PDF** di kanan atas halaman untuk mengunduh laporan Laba Rugi lengkap dengan keterangan periode dan status ketiga sakelar.

---

# HALAMAN 13 — PENGELOLAAN TRANSAKSI

## A. Menambah atau Mengubah Data Penjualan melalui Formulir 3-Tab

Selain menerima order otomatis dari modul Order, staf **Finance** dapat menginput atau memperbarui rincian penjualan langsung melalui formulir 3-tab pada **Data Penjualan** (mendukung pengisian beberapa draft sekaligus).

![Formulir Tambah dan Edit Data Penjualan 3-Tab](../assets/screenshots/SS-027-finance-form-tambah-edit-3tab.png)
*Gambar 2.14 — Formulir Tambah/Edit Data Penjualan: **①** Bar multi-draft (`#1`, `#2`) & 3 tab pengisian, **②** Enam kartu ringkasan hitungan otomatis, **③** Tombol `Simpan Draft Aktif` & `Simpan Semua`.*

1. Buka **Sidebar → Finance → Data Penjualan**, pilih kategori layanan, lalu klik tombol **+ Tambah** di kanan atas *(atau klik ikon **Edit** pada baris transaksi yang ingin diperbarui)*.
2. *(Opsional — Multi-Draft `①`)*: Jika ingin menginput lebih dari satu transaksi sekaligus, klik tombol **+ Tambah Data** di bar atas formulir untuk menambah tab draft baru (`#1`, `#2`, dst.).
3. Lengkapi ketiga tab formulir secara berurutan (`①`):
   - **Tab 1 — `Order, Kendaraan & Wilayah`**: isi nama pelanggan, nomor telepon, nomor polisi, jenis kendaraan, tahun, wilayah Samsat, serta jenis/metode layanan.
   - **Tab 2 — `Keuangan & Pembayaran`**: masukkan rincian tagihan konsumen, pembayaran yang diterima, metode pembayaran masuk/keluar, serta rincian komponen biaya pengurusan.
   - **Tab 3 — `Dokumen & Catatan`**: lampirkan dokumen pendukung atau catatan transaksi bila ada.
4. Periksa **6 angka ringkasan otomatis (`②`)** di bagian bawah formulir untuk memastikan total tagihan, total biaya, profit, dan sisa bayar sudah sesuai.
5. Klik **Simpan Draft Aktif** untuk menyimpan satu draft yang sedang dibuka, atau klik **Simpan Semua (`③`)** untuk menyimpan seluruh draft sekaligus.

## B. Mengelola Metode Pembayaran (`/master-data/metode-pembayaran`)

Staf **Finance** memiliki akses penuh untuk mengelola daftar rekening bank, QRIS, dan kas tunai perusahaan.

![Halaman Metode Pembayaran](../assets/screenshots/SS-033-master-data-metode-pembayaran.png)
*Gambar 2.15 — Halaman Metode Pembayaran: daftar saluran pembayaran Tunai, Rekening Bank, dan QRIS.*

1. Klik **Sidebar → Master Data → Metode Pembayaran**.
2. Klik **+ Tambah Metode Pembayaran** untuk mendaftarkan rekening/QRIS baru, atau klik **Edit** pada baris yang sudah ada.
3. Isi **Nama Metode**, **Saluran/Bank**, **Nama Pemilik Rekening**, **Nomor Rekening**, dan status **Aktif**, lalu klik **Simpan**.
4. **Aturan Keamanan Data Lama:** Jika suatu metode pembayaran sudah pernah dipakai dalam transaksi penjualan atau kas, jangan dihapus—cukup ubah statusnya menjadi **Nonaktif** (`Nonaktifkan Saja`) agar metode tersebut tidak muncul lagi pada pilihan input baru namun tetap terbaca aman pada laporan historis.

---

# HALAMAN 14 — MONITORING DAN PENGECEKAN

## A. Mengecek Status Order & Berkas pada `Order Tracking` dan `Rekap Order` (Mode Lihat)

Staf **Finance** dapat membuka menu **Order Tracking** dan **Rekap Order** dalam mode baca-saja untuk memeriksa perkembangan berkas sebelum menagih atau mencairkan dana.

![Halaman Rekap Order untuk Pengecekan Finance](../assets/screenshots/SS-016-order-history-rekap.png)
*Gambar 2.16 — Halaman Rekap Order: Finance dapat mencari order selesai dan membuka `Detail` untuk memeriksa riwayat biaya serta dokumen.*

1. **Mengecek Mengapa Tagihan Masih Terkunci (`Order → Order Tracking`):**
   - Klik **Sidebar → Order → Order Tracking** *(atau klik tombol **Lacak** dari halaman **Profit Terpending**)*.
   - Ketik **Nomor Order** atau **Nomor Polisi** pada kotak pencarian untuk melihat order tersebut sedang berada di Stage berapa (Stage 1–5 atau Stage 7–8; tab Stage 6 khusus SVP).
   - Jika order masih di Stage 5 atau Stage 6, koordinasikan dengan Admin/SVP agar rekonsiliasi biaya final dan supervisi diselesaikan.
2. **Memeriksa Arsip Order Selesai (`Order → Rekap Order`):**
   - Klik **Sidebar → Order → Rekap Order**, cari nomor order atau nama pelanggan, lalu klik tombol **Detail** untuk melihat ringkasan pembayaran, kronologi pengurusan, dan berkas terlampir.

## B. Mengecek Riwayat Tugas & Klaim Kurir pada `Messenger History` (Mode Lihat)

Sebelum menyetujui atau mencairkan klaim uang jalan di **Kas Messenger**, staf **Finance** dapat mencocokkan riwayat perjalanan kurir pada halaman **Messenger History**.

![Halaman Messenger History untuk Audit Klaim Kurir](../assets/screenshots/SS-022-messenger-history.png)
*Gambar 2.17 — Halaman Messenger History: Finance dapat membuka kartu kurir untuk mencocokkan riwayat tugas selesai dengan klaim biaya operasional.*

1. Klik **Sidebar → Messenger → Messenger History**.
2. Pilih rentang tanggal **Dari** dan **Sampai**, lalu klik tombol **Buka Riwayat Tugas** pada kartu kurir yang ingin diperiksa.
3. Periksa 6 angka ringkasan di bagian atas (**Tugas Selesai**, **Total Diajukan**, **Total Disetujui**, **Total Direalisasikan**, **Menunggu Approval**).
4. Klik tombol **Detail** pada baris tugas order, lalu buka tab **Bukti & Lampiran** serta tab **Pengajuan Biaya** untuk memastikan klaim bensin/parkir/tol kurir sesuai dengan penugasan lapangannya.

---

# HALAMAN 15 — NOTIFIKASI DAN KENDALA UMUM

## A. Memantau Notifikasi Tagihan & Pembayaran (`/notifikasi`)

Gunakan lonceng notifikasi untuk memantau pengingat tagihan jatuh tempo dan pemberitahuan pembayaran baru.

![Halaman Pusat Riwayat Notifikasi](../assets/screenshots/SS-005-notifikasi-dan-riwayat.png)
*Gambar 2.18 — Halaman Pusat Notifikasi (`/notifikasi`): **①** Navigasi halaman notifikasi, **②** Tombol `Tandai Semua Dibaca`, **③** Pencarian, filter, dan daftar notifikasi.*

1. Klik ikon **Lonceng** di pojok kanan atas layar saat muncul angka pemberitahuan merah.
2. Klik tombol **WA** pada item notifikasi tagihan untuk langsung membuka pesan pengingat WhatsApp ke pelanggan, atau klik baris notifikasi untuk meninjau order terkait.
3. Klik **Lihat Semua Notifikasi** untuk membuka halaman **`/notifikasi`**, saring menurut kategori/status baca (`③`), lalu klik **Dibaca** atau **Tandai Semua Dibaca (`②`)** setelah selesai ditindaklanjuti.

## B. Solusi Kendala Umum Keuangan (Finance)

| No. | Kendala yang Sering Ditemui | Langkah Penyelesaian Praktis |
|---|---|---|
| **1** | **Tombol `Bayar / Lunasi` di Belum & Kurang Bayar terkunci (`Menunggu Biaya Final`).** | Biaya akhir order belum dikunci di operasional. Minta **Admin Operasional** menyimpan rekonsiliasi pada **Order Tracking → Stage 5 (`Verifikasi Ulang`)** dan minta **SVP** menyetujui **Stage 6 (`Supervisi`)**. |
| **2** | **Tombol `Cairkan` di Cashback Terpending masih terkunci (`Menunggu Supervisi`).** | Untuk order berjalan normal, pencairan kelebihan bayar baru terbuka setelah **Stage 5** dan **Stage 6** disetujui. *(Hanya order berstatus **Dibatalkan** yang memiliki uang masuk/DP yang langsung terbuka tombol **Cairkan**)* |
| **3** | **Mengapa pembayaran pelanggan sudah masuk tetapi belum menambah angka `Laba Rugi Bersih`?** | Buka **Finance → Profit Terpending**. Jika biaya Samsat order tersebut belum final atau mengalami **`Anomali Biaya (S > T)`**, profitnya ditahan sementara sampai rekonsiliasi Stage 5 & supervisi Stage 6 tuntas. |
| **4** | **Nama layanan Mutasi di `Data Penjualan` berbeda dengan yang disebut Admin di menu Order.** | Keduanya merujuk pada layanan yang sama: **`Mutasi Asal Samsat`** di Finance = **`Mutasi Antar Samsat`** di Order; sedangkan **`Mutasi Antar Daerah`** di Finance = **`Mutasi Luar Daerah`** di Order. |
| **5** | **Terjadi salah input nominal saat mencatat pelunasan, klaim kurir, atau pencairan cashback.** | Staf Finance tidak memiliki tombol hapus/Void demi keamanan buku kas. Hubungi **Supervisor (`SVP`)** untuk menjalankan **Void** (pembatalan resmi dengan alasan wajib minimal 10 karakter) atau menghapus baris kas yang keliru. |
| **6** | **Metode pembayaran / rekening lama tidak ingin ditampilkan lagi pada pilihan input baru.** | Buka **Master Data → Metode Pembayaran**, klik **Edit** pada rekening tersebut, lalu ubah statusnya menjadi **Nonaktif** (`Nonaktifkan Saja`). |

> **Daftar Kebijakan Keuangan yang Menunggu Konfirmasi Tertulis Manajemen (`[TBD]`):** Penyeragaman istilah layanan mutasi lintas modul (`NBC-03`), batas toleransi selisih biaya `S > T` (`NBC-06`), aturan penyerahan dokumen untuk order belum lunas (`NBC-08`), serta jadwal resmi tutup buku bulanan dan prosedur pengajuan `Void` dari Finance ke SVP (`NBC-10`).
