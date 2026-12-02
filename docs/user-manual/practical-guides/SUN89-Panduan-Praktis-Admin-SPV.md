# SUN89 ADMIN — PANDUAN PRAKTIS ADMIN / SPV

**Panduan Langkah demi Langkah untuk Mengelola Operasional**

---

# HALAMAN 2 — CARA MENGGUNAKAN PANDUAN

## 1. Untuk Siapa Panduan Ini?

Panduan praktis ini disusun untuk staf **Admin Operasional (`admin`)** dan **Supervisor (`SVP` / `administrator`)** agar dapat langsung menjalankan pekerjaan harian di aplikasi **Admin SUN89** tanpa pembahasan teknis.

| Peran Pengguna | Cakupan Pekerjaan Utama di Aplikasi |
|---|---|
| **Admin Operasional (`admin`)** | Membuat order baru, memproses **Order Tracking Stage 1–5 & Stage 7–8**, melihat **Rekap Order**, mengatur tugas kurir di **Messenger Task** & **Messenger History**, mengelola **Kas Messenger**, memperbarui **Master Data**, serta mengelola **Data Karyawan**. |
| **Supervisor (`SVP` / `administrator`)** | Memiliki akses ke seluruh menu operasional di atas, ditambah kewenangan khusus: menyetujui **Stage 6 (Supervisi)**, mengatur **Hak Akses**, mengubah **Pengaturan Notifikasi Sistem**, membatalkan transaksi keuangan (**Void**), menghapus baris kas, dan menjalankan **Hapus Permanen** akun pengguna. |

## 2. Cara Mengikuti Petunjuk di Buku Ini

1. **Cari pekerjaan** yang ingin Anda lakukan pada **Daftar Isi** di bawah ini.
2. **Lihat gambar layar** terlebih dahulu untuk mengenali letak menu, tab, dan tombol (perhatikan tanda nomor merah **`①`**, **`②`**, **`③`** pada gambar).
3. **Ikuti langkah bernomor (`1, 2, 3...`)** secara berurutan. Nama menu, tombol, kolom, dan status ditulis **tebal** persis seperti yang tampil di layar aplikasi.
4. **Periksa tanda berhasil** di akhir langkah untuk memastikan pekerjaan Anda sudah tersimpan.

> **Catatan Referensi:** Buku ini merupakan panduan kerja ringkas dari dokumen resmi *SUN89 Admin User Manual v1.0 Final*. Kebijakan operasional yang ditandai *(menunggu konfirmasi kebijakan perusahaan)* tetap mengikuti keputusan tertulis manajemen.

## 3. Daftar Isi Buku 1 (Admin / SPV)

| Halaman | Topik Panduan Praktis |
|---|---|
| **Halaman 1** | Sampul Buku — Panduan Praktis Admin / SPV |
| **Halaman 2** | Cara Menggunakan Panduan & Pembagian Peran Admin vs. SVP |
| **Halaman 3** | Login dan Mengenal Dashboard Utama |
| **Halaman 4** | Navigasi Menu, Penyegaran Data (`LIVE` / `Reload`), Profil & Pengaturan Akun |
| **Halaman 5** | Melihat dan Mencari Order (`Order Tracking` & `Rekap Order`) |
| **Halaman 6** | Membuat Order Baru (Langkah 1 & Langkah 2) |
| **Halaman 7** | Mengelola dan Memperbarui Order (Stage 1 s.d. Stage 4) |
| **Halaman 8** | Memantau Status Order, Rekonsiliasi Stage 5 & Supervisi Stage 6 (*Khusus SVP*) |
| **Halaman 9** | Aktivitas Administrasi Order (Stage 7 Pengantaran, Stage 8 Selesai & Cetak Arsip) |
| **Halaman 10** | Memantau Operasional Lapangan (`Messenger Task` & `Messenger History`) |
| **Halaman 11** | Master Data: Layanan dan Wilayah & Kantor Samsat |
| **Halaman 12** | Master Data: Metode Pembayaran, Biaya Layanan & Harga Dasar Samsat |
| **Halaman 13** | Manajemen Karyawan dan Manajemen Pengguna |
| **Halaman 14** | Manajemen Hak Akses (*Khusus SVP*) dan Riwayat Aktivitas |
| **Halaman 15** | Notifikasi Operasional dan Solusi Kendala Umum |

---

# HALAMAN 3 — LOGIN DAN MENGENAL DASHBOARD

## A. Cara Login ke Sistem

Masuk ke aplikasi **Admin SUN89** menggunakan akun kerja yang telah didaftarkan.

![Halaman Login Admin SUN89](../assets/screenshots/SS-001-login-page.png)
*Gambar 1.1 — Halaman Login Admin SUN89: isi Email dan Password lalu klik Masuk ke Sistem.*

1. Buka alamat aplikasi **Admin SUN89** pada browser komputer Anda.
2. Ketik alamat email kerja Anda pada kolom **Email**.
3. Ketik kata sandi pada kolom **Password** *(klik ikon mata di sisi kanan kolom jika ingin memeriksa ketikan)*.
4. *(Opsional)* Centang **Ingat saya** bila menggunakan komputer kerja pribadi *(durasi sesi menunggu konfirmasi kebijakan perusahaan)*.
5. Klik tombol **Masuk ke Sistem**.
6. **Tanda berhasil:** Layar langsung membuka halaman **Dashboard Utama (`/dashboard`)**.

## B. Mengenal Halaman Dashboard Utama (`/dashboard`)

Gunakan halaman **Dashboard Utama** untuk memeriksa beban kerja harian, tren order bulanan, dan jadwal pengingat hari ini.

![Halaman Dashboard Utama](../assets/screenshots/SS-006-dashboard-utama.png)
*Gambar 1.2 — Dashboard Utama: **①** Tiga kartu ringkasan, **②** Grafik Tren Profit & Order serta Distribusi Layanan, **③** Kalender Operasional & Jadwal Pengingat.*

1. Klik menu **Dashboard** di urutan paling atas **Sidebar kiri** (otomatis terbuka setelah login).
2. Periksa **3 kartu ringkasan atas (`①`)**:
   - **Berkas Aktif**: Jumlah order yang masuk sesuai filter periode (**Per Hari**, **Per Minggu**, **Per Bulan**, atau **Per Tahun**).
   - **Total Client**: Jumlah pelanggan tercatat beserta total berkas yang sudah tuntas.
   - **Task Pending**: Jumlah pekerjaan operasional yang masih berjalan/tertunda.
3. Arahkan kursor ke grafik **Tren Profit & Order** atau **Distribusi Layanan (`②`)** untuk melihat angka rincian per bulan dan porsi jenis layanan.
4. Klik tanggal bertanda titik pada **Kalender Operasional (`③`)** untuk melihat daftar pengingat **Tagihan**, jadwal **Jemput**, dan jadwal **Antar** di panel kanan.

---

# HALAMAN 4 — NAVIGASI DAN MENCARI INFORMASI

## A. Mengenal Menu Samping (`Sidebar`) dan Bar Atas (`Header`)

Gunakan menu samping kiri untuk berpindah modul dan tombol bar atas untuk menyegarkan data atau memeriksa notifikasi.

![Header dan Sidebar Admin SUN89](../assets/screenshots/SS-002-header-sidebar-livesync.png)
*Gambar 1.3 — Navigasi utama: **①** Sidebar modul, **②** Indikator `LIVE` & tombol `Reload`, **③** Tombol Tema, Lonceng Notifikasi & Gir Pengaturan, **④** Profil akun.*

1. **Berpindah Menu (`①`):** Klik kelompok menu di **Sidebar kiri** (**Dashboard**, **Order**, **Messenger**, **Finance**, **Master Data**, atau **Manajemen**) untuk membuka submenunya *(menu yang tampil menyesuaikan hak akses peran Anda)*.
2. **Menyegarkan Data Terbaru (`②`):** Pastikan indikator di kanan atas bertulis **LIVE**, lalu klik tombol **Reload** kapan saja untuk memuat pembaruan data terbaru tanpa menutup browser.
3. **Menggunakan Tombol Cepat Kanan Atas (`③` & `④`):**
   - Klik ikon **Matahari / Bulan** untuk mengganti tampilan terang (*Light Mode*) atau gelap (*Dark Mode*).
   - Klik ikon **Lonceng** untuk membuka daftar pengingat tagihan dan order.
   - Klik ikon **Gir** untuk membuka halaman **Pengaturan (`/settings`)**.
   - Klik **Nama Akun (`④`)** untuk membuka halaman **Profil Pengguna (`/profile`)**.
4. **Peringatan Saat Berpindah Halaman:** Jika muncul kotak **"Tinggalkan Halaman?"** ketika Anda sedang mengisi formulir, klik **Batal** agar data yang belum disimpan tidak hilang.

## B. Mengubah Profil, Mengganti Kata Sandi, Pengaturan & Logout

Perbarui informasi kontak akun Anda, ganti kata sandi secara berkala, atau atur sakelar notifikasi sistem (*khusus SVP*).

![Halaman Pengaturan Sistem dan Keamanan Akun](../assets/screenshots/SS-004-pengaturan-akun-notifikasi.png)
*Gambar 1.4 — Halaman Pengaturan (`/settings`): tab Notifikasi (dikelola SVP) dan tab Keamanan Akun (ganti kata sandi semua peran).*

1. **Mengubah Data Profil (`/profile`):** Klik nama akun Anda di kanan atas → klik **Edit Profil** → perbarui **Nama Lengkap**, **Email**, **Nomor Telepon**, atau **Alamat Lengkap** → klik **Simpan**.
2. **Mengatur Notifikasi Sistem (`/settings` → Tab `Notifikasi` — *Khusus SVP*):** Klik ikon **Gir** di kanan atas → pada tab **Notifikasi**, **SVP** dapat menyalakan/mematikan 4 sakelar notifikasi email sistem lalu menekan **Simpan Pengaturan Notifikasi** *(peran **Admin** hanya melihat dalam **Mode Lihat Saja**)*.
3. **Mengganti Kata Sandi (`/settings` → Tab `Keamanan Akun` — *Semua Peran*):** Klik ikon **Gir** → pilih tab **Keamanan Akun** → isi **Kata Sandi Saat Ini**, **Kata Sandi Baru** *(minimal 8 karakter kombinasi huruf & angka)*, dan **Konfirmasi Kata Sandi Baru** → klik **Perbarui Kata Sandi**.
4. **Keluar dari Aplikasi (`Logout`):** Klik tombol **Logout** di pojok kiri bawah **Sidebar**.

---

# HALAMAN 5 — MELIHAT DAN MENCARI ORDER

## A. Mencari Order Aktif pada `Order Tracking` (`/order/tracking`)

Gunakan halaman **Order Tracking** untuk menemukan order yang sedang diproses pada salah satu dari 8 tahapan kerja.

![Daftar Order pada Order Tracking](../assets/screenshots/SS-009-order-tracking-stage-1-verifikasi.png)
*Gambar 1.5 — Halaman Order Tracking: **①** Bar 8 tab tahapan order (Stage 1–8), **②** Kotak pencarian, tombol Pengaturan tabel, dan baris order aktif.*

1. Klik **Sidebar → Order → Order Tracking**.
2. Klik salah satu tab tahapan di bagian atas (**`1. Verifikasi`** s.d. **`8. Pengurusan Selesai`**) sesuai posisi berkas saat ini. Angka pada tiap tab menunjukkan jumlah order yang sedang berada di tahap tersebut.
3. Ketik **Nomor Order** (contoh: `ORD-1126-007`), **Nama Customer**, atau **Nomor Polisi** pada kotak **Cari order...** di sebelah kanan atas tabel untuk menemukan berkas secara cepat.
4. Klik tombol **Pengaturan tabel** jika Anda ingin menampilkan/menyembunyikan kolom atau mengubah jumlah baris per halaman (`10`, `25`, `50`, `100`).
5. Klik tombol aksi di kolom paling kanan (misalnya **Verifikasi**, **Jadwalkan**, **Verifikasi Dokumen**, **Verifikasi Ulang**, atau **Supervisi**) untuk membuka rincian order tersebut.

## B. Mencari Riwayat Order Selesai pada `Rekap Order` (`/order/rekap`)

Gunakan halaman **Rekap Order** untuk mencari order yang sudah tuntas diarsipkan dari Stage 8.

![Halaman Rekap Order](../assets/screenshots/SS-016-order-history-rekap.png)
*Gambar 1.6 — Halaman Rekap Order: **①** Filter periode & pencarian, **②** Empat kartu ringkasan, **③** Tombol Detail & Dokumen Riwayat.*

1. Klik **Sidebar → Order → Rekap Order**.
2. Pilih filter periode di bagian atas (`①`: **Hari Ini**, **Minggu Ini**, **Bulan Ini**, **Tahun Ini**, **Semua Data**, atau rentang tanggal **Mulai – Selesai**).
3. Ketik **Nomor Order**, **Nomor Polisi**, atau **Nama Customer** pada kotak pencarian.
4. Klik tombol **Detail** (`③`) pada baris order untuk membuka rincian lengkap transaksi, riwayat kurir, serta mengunduh berkas awal maupun hasil.

---

# HALAMAN 6 — MEMBUAT ORDER

## A. Langkah 1 — Mengisi Data Pelanggan & Kendaraan (`/order/buat`)

Catat pesanan baru dari pelanggan layanan antar-jemput maupun pelanggan yang datang langsung ke loket kantor.

![Buat Order Langkah 1](../assets/screenshots/SS-007-buat-order-step-1.png)
*Gambar 1.7 — Formulir Buat Order Langkah 1 (`01 Data Klien & Kendaraan`): **①** Indikator langkah, **②** Data Customer & Pemilik, **③** Layanan, Metode & Data Kendaraan.*

1. Klik **Sidebar → Order → Buat Order**.
2. Pada bagian **Data Customer & Pemilik (`②`)**, isi:
   - **Nama Customer** dan **Nomor HP / WhatsApp** pelanggan yang aktif.
   - **Nama Pemilik** sesuai STNK/BPKB *(centang **Sama dengan nama customer** bila pemiliknya sama)* serta pilih **Kepemilikan** (**Pribadi** atau **Perusahaan**).
3. Pada bagian **Layanan & Data Kendaraan (`③`)**, pilih dan lengkapi:
   - **Jenis Pengurusan**: pilih salah satu dari 8 layanan *(catatan: layanan **`Mutasi Antar Samsat`** dan **`Mutasi Luar Daerah`** di menu Order tercatat sebagai kategori **`Mutasi Asal Samsat`** dan **`Mutasi Antar Daerah`** di modul Finance)*.
   - **Metode Layanan**: pilih **Antar Jemput** *(kurir menjemput berkas ke alamat pelanggan)* atau **Datang Langsung** *(pelanggan menyerahkan berkas di loket kantor)*.
   - **Jenis Kendaraan** (**Mobil (R4)** / **Motor (R2)**), **Tahun Kendaraan**, **Nomor Polisi**, dan **Wilayah Samsat Asal** *(serta **Samsat Tujuan** khusus layanan Mutasi)*.
   - **PKB Berlaku s.d.**, **Nominal PKB Terakhir**, serta **Alamat Penjemputan & Pengantaran** *(wajib bila memilih `Antar Jemput`)*.
4. Periksa panel **Estimasi Biaya** di sisi kanan, lalu klik tombol lanjut ke **Langkah 2**.

## B. Langkah 2 — Memeriksa Syarat Berkas, Cara Bayar & Menyimpan Order

Pastikan pelanggan mengetahui syarat berkas dan pilih skema pembayaran sebelum menyimpan order.

![Buat Order Langkah 2](../assets/screenshots/SS-008-buat-order-step-2-ringkasan.png)
*Gambar 1.8 — Formulir Buat Order Langkah 2 (`02 Persyaratan & Ringkasan`): **①** Langkah 2 aktif, **②** Daftar Dokumen Persyaratan, **③** Pilihan Skema Pembayaran.*

1. Bacakan atau tunjukkan daftar berkas pada kotak **Daftar Dokumen Persyaratan Layanan (`②`)** kepada pelanggan.
2. Pada bagian **Skema Pembayaran (`③`)**, pilih salah satu:
   - **Bayar di Awal**: pilih **Metode Pembayaran** yang aktif dan masukkan nominal pembayaran awal (DP atau lunas).
   - **Bayar di Akhir**: tagihan dibayarkan setelah pengurusan selesai.
3. Klik tombol **Buat Order**, lalu pada kotak konfirmasi klik **Ya, Buat Order**.
4. **Tanda berhasil:** Muncul layar konfirmasi sukses berisi **Nomor Order (`ORD-...`)**.
   - Order metode **Antar Jemput** otomatis masuk ke **Order Tracking → Stage 1: Verifikasi**.
   - Order metode **Datang Langsung** otomatis melewati Stage 1 & 2 dan langsung masuk ke **Stage 3: Verifikasi Dokumen**.

---

# HALAMAN 7 — MENGELOLA DAN MEMPERBARUI ORDER

## A. Stage 1: Verifikasi Data & Pembayaran Awal

Periksa pesanan baru yang masuk (termasuk dari Website Pelanggan) serta validasi bukti pembayaran awal.

![Order Tracking Stage 1 dan Stage 2](../assets/screenshots/SS-010-order-tracking-stage-2-penjadwalan.png)
*Gambar 1.9 — Tampilan tabel Order Tracking pada tahap awal (Verifikasi & Penjadwalan kurir jemput dokumen).*

1. Buka **Sidebar → Order → Order Tracking** → pilih tab **`1. Verifikasi`**.
2. Klik tombol **Verifikasi** pada baris order.
3. Periksa kesesuaian data pelanggan, nomor polisi, jenis pengurusan, alamat, serta bukti transfer jika pelanggan memilih **Bayar di Awal**.
4. Klik tombol **Verifikasi** di dalam jendela pemeriksaan hingga status berubah menjadi **`Sudah Diverifikasi`**.
5. Klik tombol **Lanjut** pada baris tabel lalu konfirmasi agar order berpindah ke **Stage 2: Penjadwalan**.

## B. Stage 2: Penjadwalan Penjemputan Dokumen

Tugaskan kurir untuk menjemput fisik dokumen persyaratan dari alamat pelanggan.

1. Pilih tab **`2. Penjadwalan`**, lalu klik tombol **Jadwalkan** pada baris order.
2. Pilih **Tanggal Jemput** dan pilih nama kurir pada **Messenger**, lalu klik **Simpan**.
3. Tugas otomatis terkirim ke ponsel kurir. Setelah kurir menyelesaikan penjemputan di lapangan, status baris berubah menjadi **`Dokumen Sudah Tersedia`**.
4. Klik tombol **Lanjut ke Verifikasi Dokumen** untuk memajukan order ke **Stage 3**.

## C. Stage 3: Verifikasi Dokumen Masuk

Periksa kelengkapan fisik berkas yang tiba di kantor dan unggah foto/pindaiannya ke sistem.

![Modal Verifikasi Dokumen Stage 3](../assets/screenshots/SS-011-order-tracking-stage-3-verifikasi-dokumen.png)
*Gambar 1.10 — Modal Stage 3 Verifikasi Dokumen: **①** Slot unggah berkas persyaratan (`BEFORE`), **②** Tombol `Verifikasi & Lanjut ke Samsat`.*

1. Pilih tab **`3. Verifikasi Dokumen`**, lalu klik tombol **Verifikasi Dokumen** pada baris order.
2. Unggah file foto atau pindaian untuk setiap dokumen persyaratan (`①`, format **PDF, JPG, JPEG, PNG, atau HEIC**, ukuran maksimal **5 MB per berkas**). *(Kebijakan pengecualian untuk dokumen wajib yang menyusul masih menunggu konfirmasi manajemen)*.
3. Setelah berkas lengkap terunggah, klik tombol **Verifikasi & Lanjut ke Samsat (`②`)** lalu konfirmasi agar order berpindah ke **Stage 4: Proses Samsat**.

## D. Stage 4: Menugaskan & Memantau Proses Samsat

Jadwalkan kurir ke kantor Samsat dan pantau hingga berkas hasil Samsat tiba kembali di kantor.

1. Pilih tab **`4. Proses Samsat`**, klik **Jadwalkan Samsat**, pilih **Tanggal Samsat** dan nama **Messenger Samsat**, lalu simpan.
2. Klik **Detail Progres** kapan saja untuk memantau komponen mana saja yang sedang dikerjakan atau sudah diselesaikan kurir di Samsat.
3. Setelah seluruh komponen Samsat selesai, pastikan kurir pengambil hasil sudah ditugaskan (klik **Tugaskan Jemput Hasil** bila kurir belum mengklaim sendiri).
4. Setelah fisik hasil Samsat diserahkan ke kantor (status **`Dokumen Samsat di Kantor`**), klik **Lanjut ke Verifikasi Biaya** untuk masuk ke **Stage 5**.

---

# HALAMAN 8 — MEMANTAU STATUS ORDER

## A. Cara Mengenali Order yang Membutuhkan Tindak Lanjut

Pantau lencana warna dan status pada tabel **Order Tracking** agar tidak ada berkas yang terhenti.

| Lencana / Status di Layar | Artinya | Tindakan Admin / SVP |
|---|---|---|
| **`Terkendala Jemput Hasil`** *(Stage 4)* | Kurir melaporkan kendala saat mengambil hasil di Samsat. | Koordinasikan penyelesaian dengan kurir, lalu klik **Pulihkan Kendala** pada baris order. |
| **`Anomali Biaya (S > T)`** *(Stage 5 / 6)* | Total biaya pokok Samsat (`S`) lebih besar daripada total tagihan konsumen (`T`). | Periksa rincian komponen pada modal **Verifikasi Ulang** / **Supervisi** *(batas toleransi selisih menunggu konfirmasi manajemen)*. |
| **`Melebihi Harga Dasar`** *(Stage 5 / 6)* | Nominal aktual suatu komponen Samsat lebih tinggi dari standar **Master Harga Dasar Samsat**. | Periksa bukti biaya dari kurir sebelum menyetujui rekonsiliasi. |
| **`Perlu Simpan Ulang`** *(Stage 5)* | Ada perubahan angka biaya setelah rekonsiliasi sebelumnya disimpan. | Buka **Verifikasi Ulang** lalu klik kembali **Simpan Rekonsiliasi** dan **Setujui Dokumen (Stage 5)**. |

## B. Stage 5: Verifikasi Ulang Biaya & Dokumen Hasil (Admin / SVP)

Cocokkan biaya aktual dari Samsat, sinkronkan nilai final ke modul Finance, dan unggah dokumen hasil jadi.

![Order Tracking Stage 5 Verifikasi Ulang](../assets/screenshots/SS-013-order-tracking-stage-5-verifikasi-ulang.png)
*Gambar 1.11 — Stage 5 Verifikasi Ulang: **①** Tab Stage 5 aktif, **②** Lencana peringatan `Anomali Biaya (s > T)` pada baris order.*

1. Pilih tab **`5. Verifikasi Ulang`**, lalu klik tombol **Verifikasi Ulang** pada baris order.
2. Nyalakan sakelar **Edit / Sesuaikan Biaya**, lalu periksa dan sesuaikan angka biaya aktual (**Pokok & Denda PKB**, **OPSEN PKB / SWDKLLJ**, **Jasa Layanan Biro & Operasional**, serta rincian komponen **Mutasi Keluar / Masuk**).
3. Klik tombol **Simpan Rekonsiliasi** untuk mengunci biaya aktual final dan menyinkronkannya ke tagihan Finance.
4. Pada seksi **2. Dokumen Baru / Hasil Samsat (`AFTER`)**, unggah foto/pindaian dokumen hasil baru (STNK/SKPD/BPKB), klik **Simpan Dokumen**, lalu klik **Setujui Dokumen (Stage 5)**.
5. Tutup jendela modal, lalu klik **Lanjut Proses** pada tabel untuk meneruskan order ke **Stage 6: Supervisi**.

## C. Stage 6: Supervisi & Persetujuan Final (*Khusus SVP*)

**Hanya Supervisor (`SVP`)** yang dapat menyetujui dan memajukan order pada Stage 6. **Admin Operasional** dan **Finance** hanya dapat melihat daftar antrean ini dalam mode baca-saja.

![Order Tracking Stage 6 Supervisi SVP](../assets/screenshots/SS-014-order-tracking-stage-6-supervisi.png)
*Gambar 1.12 — Stage 6 Supervisi: antrean pemeriksaan independen oleh SVP sebelum dokumen diantar dan kunci Finance dibuka.*

1. Login sebagai **SVP**, buka tab **`6. Supervisi`**, lalu klik tombol **Supervisi** pada baris order berstatus **`Menunggu Approval`**.
2. Periksa rincian biaya final terhadap harga dasar dan bandingkan dokumen awal (`BEFORE`) dengan dokumen hasil (`AFTER`).
3. Klik tombol **Setujui Dokumen (Supervisor Stage 6)** di dalam modal, lalu tutup modal.
4. Klik tombol **Lanjut Proses** pada baris order untuk memindahkan order ke **Stage 7: Pengantaran**.
5. **Tanda berhasil:** Order berpindah ke Stage 7, dan kunci pelunasan piutang (**Belum & Kurang Bayar**) maupun pencairan kelebihan bayar (**Cashback Terpending**) di modul Finance otomatis terbuka.

---

# HALAMAN 9 — AKTIVITAS ADMINISTRASI ORDER

## A. Stage 7: Mengatur Pengantaran atau Serah Terima di Loket

Serahkan dokumen hasil pengurusan kepada pelanggan melalui kurir pengantar atau serah terima langsung di kantor.

![Order Tracking Stage 7 Pengantaran](../assets/screenshots/SS-015a-order-tracking-stage-7-pengantaran.png)
*Gambar 1.13 — Stage 7 Pengantaran: daftar order yang siap diatur jadwal pengantaran kurir atau serah terima loket.*

1. Buka **Order → Order Tracking** → pilih tab **`7. Pengantaran`**, lalu klik tombol **Atur Pengantaran** pada baris order.
2. **Pilihan A — Diantar oleh Kurir (`Penugasan Messenger Pengantar`):**
   - Pilih tab **Penugasan Messenger Pengantar**, tentukan **Tanggal Pengantaran** dan nama **Messenger**, lalu klik **Simpan Jadwal Pengantaran**.
   - Setelah kurir menyerahkan berkas di lokasi pelanggan (status berubah menjadi **`Dokumen Diserahkan`**), klik tombol **Selesaikan Order** pada baris tabel untuk masuk ke Stage 8.
3. **Pilihan B — Diambil Pelanggan di Kantor (`Serah Terima di Loket / Kantor Langsung`):**
   - Pilih tab **Serah Terima di Loket / Kantor Langsung**.
   - Isi **Nama Penerima** (wajib) dan pilih **Hubungan dengan Pemilik**, lalu klik **Simpan & Selesaikan Serah Terima (Ke Tahap 8)**.

*(Catatan: Kebijakan penyerahan dokumen asli untuk order yang belum lunas serta SOP pembatalan/pengembalian tahap order masih menunggu konfirmasi tertulis manajemen).*

## B. Stage 8: Menyelesaikan Pengurusan & Mencetak Arsip Order

Tutup siklus order yang dokumennya telah diterima pelanggan agar tersimpan di arsip **Rekap Order**.

![Order Tracking Stage 8 Pengurusan Selesai](../assets/screenshots/SS-015b-order-tracking-stage-8-pengurusan-selesai.png)
*Gambar 1.14 — Stage 8 Pengurusan Selesai: konfirmasi akhir sebelum order dipindahkan ke arsip Rekap Order.*

1. Pilih tab **`8. Pengurusan Selesai`**, klik tombol **Selesai** pada baris order, lalu klik **Selesaikan Alur & Arsipkan Order**.
2. **Tanda berhasil:** Order berpindah dari **Order Tracking** ke halaman **Order → Rekap Order (`/order/rekap`)**.
3. **Mencetak Lembar Arsip & Mengunduh Dokumen:**
   - Buka **Sidebar → Order → Rekap Order**.
   - Klik tombol **Dokumen Riwayat** pada baris order untuk mencetak ringkasan riwayat order ukuran **A4**.
   - Klik tombol **Detail** jika Anda perlu mengunduh ulang lampiran berkas persyaratan awal maupun dokumen hasil Samsat.

---

# HALAMAN 10 — MEMANTAU OPERASIONAL

## A. Memantau & Mengatur Tugas Kurir pada `Messenger Task` (`/messenger/tasks`)

Halaman ini digunakan oleh **Admin Operasional** dan **SVP** untuk memantau seluruh antrean tugas lapangan, menunjuk kurir, memindahkan tugas, atau mengambil alih penyelesaian tugas dari kantor.

![Halaman Messenger Task Admin](../assets/screenshots/SS-021-messenger-task-admin.png)
*Gambar 1.15 — Halaman Messenger Task: **①** Empat kartu ringkasan tugas & tombol Portal Messenger History, **②** Panel filter & pencarian, **③** Tabel tugas lapangan beserta tombol aksi.*

1. Klik **Sidebar → Messenger → Messenger Task**.
2. Periksa 4 kartu ringkasan atas (`①`: **Belum Diambil**, **Dalam Proses**, **Selesai Lapangan**, **Pending / Menunggu**) dan gunakan panel filter (`②`) untuk menyaring berdasarkan status penugasan, nama kurir, jenis tugas, atau kata kunci.
3. **Menugaskan Kurir Baru (`Tugaskan`):**
   - Pilih filter **Belum Ditugaskan**, lalu klik tombol **Tugaskan** pada baris tugas.
   - Pilih nama **Messenger** yang aktif dan **Tanggal Tugas Operasional**, lalu simpan *(tugas terkirim ke ponsel kurir dengan status `Menunggu Diterima`)*.
4. **Memindahkan Tugas ke Kurir Lain (`Alihkan`):**
   - Pada tugas aktif yang kurirnya berhalangan, klik tombol **Alihkan**.
   - Pilih kurir pengganti yang berstatus **Aktif**, lalu konfirmasi.
5. **Menyelesaikan Tugas dari Kantor (`Ambil Alih`):**
   - Klik tombol **Ambil Alih** pada tugas aktif yang mendesak untuk diselesaikan dari kantor.
   - Lengkapi konfirmasi sesuai jenis tugas (penerimaan berkas jemput, penyelesaian komponen Samsat, penyerahan hasil ke kantor, atau **Nama Penerima** & **Hubungan dengan Pemilik** untuk pengantaran), lalu simpan.

## B. Memeriksa Riwayat Tugas & Klaim Kurir pada `Messenger History` (`/messenger/history`)

Gunakan halaman **Messenger History** untuk memeriksa produktivitas setiap kurir beserta riwayat pengajuan biaya operasionalnya.

![Halaman Messenger History](../assets/screenshots/SS-022-messenger-history.png)
*Gambar 1.16 — Halaman Messenger History: direktori kartu kurir dengan ringkasan tugas selesai, biaya disetujui/dibayar, dan tombol Buka Riwayat Tugas.*

1. Klik **Sidebar → Messenger → Messenger History** *(atau klik tombol **Portal Messenger History & Biaya** di kanan atas halaman Messenger Task)*.
2. Gunakan kotak pencarian atau filter tanggal **Dari** dan **Sampai** untuk menyaring daftar kurir.
3. Klik tombol **Buka Riwayat Tugas** pada kartu kurir yang ingin diperiksa.
4. Periksa 6 kartu ringkasan kinerja kurir di bagian atas, lalu klik tombol **Detail** pada baris order untuk membuka 4 tab pemeriksaan (**Informasi Pekerjaan**, **Timeline Proses**, **Bukti & Lampiran**, dan **Pengajuan Biaya**).
5. *(Tindak Lanjut Uang Jalan Kurir)*: **Admin Operasional** dan **SVP** juga dapat membuka **Sidebar → Finance → Kas Messenger** untuk mencatat uang jalan (*Top-Up*) atau menyetujui dan mencairkan klaim biaya operasional kurir.

---

# HALAMAN 11 — MASTER DATA: LAYANAN DAN SAMSAT

> **Hak Akses Master Data:** Seluruh menu pada **Master Data** dapat dilihat dan dikelola oleh **SVP (`administrator`)** dan **Admin Operasional (`admin`)**.

## A. Mengelola Master Layanan (`/master-data/layanan`)

Atur deskripsi layanan, daftar dokumen persyaratan pelanggan, dan status keaktifan untuk 8 jenis layanan pengurusan.

![Halaman Master Layanan](../assets/screenshots/SS-032-master-data-layanan.png)
*Gambar 1.17 — Halaman Master Layanan: katalog 8 kartu layanan beserta daftar persyaratan dokumen dan tombol Edit Layanan.*

1. Klik **Sidebar → Master Data → Layanan**.
2. Cari kartu layanan yang ingin diperbarui, lalu klik tombol **Edit Layanan**.
3. Ubah **Deskripsi Layanan**, tambahkan atau hapus butir **Persyaratan Dokumen** (tentukan apakah syarat tersebut **Wajib** atau **Opsional**), atau atur sakelar **Status Aktif**.
4. Klik **Simpan**.
5. **Tanda berhasil:** Perubahan langsung tampil pada kartu layanan dan berlaku otomatis untuk setiap pembuatan order baru berikutnya *(tanpa mengubah syarat pada order lama yang sudah berjalan)*.

## B. Mengelola Wilayah & Kantor Pelayanan Samsat (`/master-data/samsat`)

Periksa data wilayah administratif Indonesia serta kelola daftar alamat dan titik Google Maps kantor Samsat.

![Halaman Wilayah dan Kantor Samsat](../assets/screenshots/SS-042-master-data-wilayah-samsat.png)
*Gambar 1.18 — Halaman Wilayah & Samsat: tab Wilayah Administratif Indonesia dan tab Kantor Pelayanan Samsat.*

1. Klik **Sidebar → Master Data → Wilayah & Samsat**.
2. **Melihat Referensi Wilayah:** Buka tab **Wilayah Administratif Indonesia** untuk melihat atau mencari daftar provinsi serta kabupaten/kota terdaftar.
3. **Menambah atau Mengubah Kantor Samsat:**
   - Buka tab **Kantor Pelayanan Samsat**.
   - Klik tombol **+ Tambah Kantor Samsat** di kanan atas *(atau klik **Edit** pada baris kantor Samsat yang sudah ada)*.
   - Isi **Nama Kantor Samsat**, pilih **Provinsi** dan **Kabupaten/Kota**, lengkapi **Alamat**, serta tempelkan **Link Google Maps** agar kurir dapat membuka navigasi peta langsung dari ponsel.
   - Klik **Simpan**.

---

# HALAMAN 12 — MASTER DATA: PEMBAYARAN DAN BIAYA

## A. Mengelola Metode Pembayaran (`/master-data/metode-pembayaran`)

Kelola daftar rekening bank, QRIS, dan kas tunai yang digunakan pada pembuatan order serta pencatatan Finance. *(Menu ini dapat dikelola oleh **SVP**, **Admin Operasional**, dan **Finance**)*.

![Halaman Metode Pembayaran](../assets/screenshots/SS-033-master-data-metode-pembayaran.png)
*Gambar 1.19 — Halaman Metode Pembayaran: daftar saluran Tunai, Rekening Bank, dan QRIS beserta status Aktif/Nonaktif.*

1. Klik **Sidebar → Master Data → Metode Pembayaran**.
2. Klik **+ Tambah Metode Pembayaran** *(atau klik **Edit** pada baris yang ingin diubah)*.
3. Isi **Nama Metode**, **Jenis / Saluran** (Tunai, Transfer Bank, atau QRIS), **Nama Pemilik Rekening**, **Nomor Rekening**, dan atur status **Aktif**, lalu klik **Simpan**.
4. **Penting:** Jika suatu rekening bank atau metode pembayaran sudah pernah dipakai pada transaksi lama dan tidak digunakan lagi, ubah statusnya menjadi **Nonaktif** (`Nonaktifkan Saja`) agar riwayat laporan lama tetap utuh.

## B. Mengatur Biaya Layanan & Kalkulator Estimasi (`/master-data/biaya-layanan`)

Atur tarif jasa biro, ongkos kurir, serta pengecualian tarif khusus per kantor Samsat.

![Halaman Biaya Layanan](../assets/screenshots/SS-034-master-data-biaya-layanan-kalkulator.png)
*Gambar 1.20 — Halaman Biaya Layanan: **①** Tombol Aturan Estimasi & pilihan R4/R2, **②** Filter wilayah & tarif khusus, **③** Baris Samsat dengan lencana `Tarif Khusus`.*

1. Klik **Sidebar → Master Data → Biaya Layanan**, lalu pilih jenis layanan pada dropdown di samping judul halaman.
2. Pilih tab kendaraan **Mobil (R4)** atau **Motor (R2)**.
3. Klik **Aturan Estimasi & Komponen General (`①`)** untuk menyesuaikan tarif jasa umum dan ongkos kurir standar, lalu simpan.
4. Untuk menetapkan tarif berbeda pada satu kantor Samsat tertentu, cari kantor Samsat tersebut di tabel *(atau centang **Hanya Tarif Khusus / Berbeda** `②`)*, klik tombol **Edit** di kolom kanan, isi nominal khusus daerah tersebut, lalu klik **Simpan**.

## C. Mengatur Harga Dasar Samsat (`/master-data/harga-dasar`)

Tetapkan patokan harga dasar komponen Samsat secara nasional maupun khusus per kantor Samsat sebagai acuan pemeriksaan Stage 5 dan Stage 6.

![Halaman Harga Dasar Samsat](../assets/screenshots/SS-035-master-data-harga-dasar-samsat.png)
*Gambar 1.21 — Halaman Harga Dasar Samsat: **①** Tombol `+ Tambah Komponen` & `Atur Harga Standar`, **②** Tab R4/R2 & filter, **③** Baris `STANDAR NASIONAL` & tombol `Edit` per Samsat.*

1. Klik **Sidebar → Master Data → Harga Dasar Samsat**, lalu pilih tab **Mobil (R4)** atau **Motor (R2)**.
2. **Mengubah Patokan Nasional:** Klik **Atur Harga Standar (`①`)** atau tombol **Atur (`③`)** pada baris paling atas **`STANDAR NASIONAL`**, sesuaikan nominal komponen, lalu simpan.
3. **Menambah Komponen Samsat Baru:** Klik **+ Tambah Komponen (`①`)**, isi **Nama Komponen**, kelompok (**Mutasi Keluar** / **Mutasi Masuk**), nominal R4 & R2, pastikan **Aktif**, lalu simpan.
4. **Mengatur Harga Dasar Khusus Daerah:** Klik tombol **Edit (`③`)** pada baris kantor Samsat terkait, isi nominal khusus untuk daerah tersebut, lalu simpan.

---

# HALAMAN 13 — MANAJEMEN KARYAWAN DAN PENGGUNA

## A. Mengelola Data Karyawan (`/manajemen/karyawan` — *Admin & SVP*)

Catat data pegawai internal sebelum membuatkan akun login atau menugaskan kurir di lapangan.

![Halaman Data Karyawan](../assets/screenshots/SS-036a-manajemen-karyawan.png)
*Gambar 1.22 — Halaman Data Karyawan: daftar pegawai internal beserta tombol `+ Tambah`, pencarian, dan ekspor CSV/PDF.*

1. Klik **Sidebar → Manajemen → Karyawan**.
2. Klik tombol **+ Tambah** di kanan atas untuk mendaftarkan pegawai baru *(atau klik ikon **Edit** pada baris pegawai yang ada)*.
3. Lengkapi **Nama Lengkap**, **Jabatan** (`SVP`, `ADMIN`, `FINANCE`, atau `MESSENGER`), **Nomor Telepon**, **Email**, **Tanggal Lahir**, dan status **Aktif**, lalu klik **Simpan**.
4. **Penting:** Pastikan **Tanggal Lahir** diisi dengan benar karena format 8 digit **`DDMMYYYY`** digunakan sistem sebagai kata sandi awal/reset akun staf, dan pastikan kurir lapangan memiliki jabatan **`MESSENGER`** agar namanya muncul pada pilihan penugasan kurir.

## B. Mengelola Akun Pengguna (`/manajemen/pengguna` — *SVP, atau Admin bila Diizinkan SVP*)

Kelola akun login staf internal, reset kata sandi yang terlupa, atau pantau akun pelanggan website.

![Halaman Manajemen Pengguna](../assets/screenshots/SS-036b-manajemen-pengguna.png)
*Gambar 1.23 — Halaman Manajemen Pengguna: **①** Sub-tab `Pengguna Internal` & `Pelanggan Web`, **②** Tombol aksi baris (Edit, Reset Kata Sandi, Nonaktifkan, & Hapus Permanen khusus SVP).*

1. Klik **Sidebar → Manajemen → Pengguna**.
2. **Menambah / Mengubah Akun Staf (Tab `Pengguna Internal` `①`):**
   - Klik **+ Tambah Pengguna** (atau **Edit** pada baris akun), hubungkan dengan nama karyawan, pilih **Role** (`administrator`, `admin`, `finance`, atau `messenger`), dan atur status **Aktif** / **Nonaktif**, lalu simpan.
3. **Mereset Kata Sandi Staf (`Reset Kata Sandi` `②`):**
   - Klik tombol **Reset Kata Sandi** pada baris staf yang lupa kata sandi, lalu konfirmasi.
   - Kata sandi akun tersebut otomatis kembali menjadi **8 digit tanggal lahir karyawan (`DDMMYYYY`)**. Sampaikan kepada staf terkait *(saluran distribusi resmi menunggu konfirmasi kebijakan perusahaan)* dan minta staf segera menggantinya melalui **Pengaturan → Keamanan Akun**.
4. **Menghapus Akun Secara Permanen (`Hapus Permanen` — *Khusus SVP*):**
   - **Hanya SVP** yang dapat menekan **Hapus Permanen** (ketik `HAPUS PERMANEN` untuk konfirmasi) setelah sistem memastikan akun tersebut tidak memiliki tanggungan tugas atau kas aktif.
5. **Mengelola Akun Pelanggan Portal (Tab `Pelanggan Web` `①`):**
   - Klik tab **Pelanggan Web** untuk memeriksa daftar pelanggan website dan mengatur status **Aktif** / **Nonaktif** akunnya.

---

# HALAMAN 14 — HAK AKSES DAN RIWAYAT AKTIVITAS

## A. Mengatur Hak Akses Menu (`/manajemen/hak-akses` — *Khusus SVP*)

Halaman **Hak Akses** hanya dapat dibuka dan diubah oleh **Supervisor (`SVP`)** untuk mengatur izin menu bagi peran **Admin Operasional (`ADMIN`)** dan **Finance (`FINANCE`)**.

![Halaman Manajemen Hak Akses](../assets/screenshots/SS-040-manajemen-hak-akses.png)
*Gambar 1.24 — Halaman Hak Akses (Khusus SVP): **①** Pilihan tab role `ADMIN` / `FINANCE` & tombol `Edit Hak Akses`, **②** Matriks sakelar `LIHAT` dan `KELOLA` per modul.*

1. Login menggunakan akun **SVP (`administrator`)**, lalu klik **Sidebar → Manajemen → Hak Akses**.
2. Pilih tab peran yang ingin diatur (`①`): **`ADMIN`** atau **`FINANCE`**.
3. Klik tombol **Edit Hak Akses** di pojok kanan atas untuk membuka kunci perubahan.
4. Pada tabel modul (`②`), nyalakan atau matikan sakelar:
   - **LIHAT**: mengizinkan peran tersebut membuka halaman dalam mode baca-saja.
   - **KELOLA**: mengizinkan peran tersebut menambah, mengubah, atau memproses data pada modul tersebut.
5. Klik tombol **Simpan** untuk menerapkan perubahan *(atau klik **Reset ke Default** bila ingin mengembalikan pengaturan bawaan sistem)*.
6. **Batasan Tetap:** Kewenangan khusus **SVP** (persetujuan **Stage 6 Supervisi**, **Hak Akses**, **Void** transaksi/kas, dan **Hapus Permanen** akun) bersifat terkunci untuk SVP dan tidak dapat dibuka untuk peran lain.

## B. Memeriksa Riwayat Aktivitas (`/manajemen/riwayat-aktivitas` — *SVP, atau Admin bila Diizinkan SVP*)

Gunakan halaman **Riwayat Aktivitas** untuk menelusuri jejak tindakan pengguna di dalam sistem secara kronologis.

![Halaman Riwayat Aktivitas](../assets/screenshots/SS-041-manajemen-riwayat-aktivitas.png)
*Gambar 1.25 — Halaman Riwayat Aktivitas: filter jabatan/aksi, lencana Audit Trail Imutabel, tombol Export CSV/PDF, dan tabel log aktivitas.*

1. Klik **Sidebar → Manajemen → Riwayat Aktivitas**.
2. Saring catatan menggunakan filter **Semua Jabatan**, **Semua Aksi** (`CREATE`, `UPDATE`, `DELETE`, `EXPORT`, `VIEW`), rentang tanggal, atau ketik kata kunci (nama pengguna / nomor order) pada kotak pencarian.
3. Klik ikon **Mata (`Detail`)** di kolom paling kanan untuk melihat rincian aktivitas (waktu, nama pengguna, jabatan, modul, dan detail perubahan).
4. Klik tombol **Export CSV** atau **Export PDF** untuk mengunduh laporan audit. *(Catatan pada Riwayat Aktivitas bersifat permanen dan tidak dapat dihapus oleh peran mana pun)*.

---

# HALAMAN 15 — NOTIFIKASI DAN KENDALA UMUM

## A. Melihat & Menindaklanjuti Notifikasi Operasional (`/notifikasi`)

Pantau pemberitahuan order baru, pengingat tagihan jatuh tempo, dan pembaruan status dokumen melalui lonceng notifikasi.

![Halaman Pusat Riwayat Notifikasi](../assets/screenshots/SS-005-notifikasi-dan-riwayat.png)
*Gambar 1.26 — Halaman Notifikasi (`/notifikasi`): **①** Navigasi halaman notifikasi, **②** Tombol `Tandai Semua Dibaca`, **③** Pencarian, filter, dan daftar notifikasi operasional.*

1. Klik ikon **Lonceng** di pojok kanan atas layar saat muncul angka pemberitahuan merah.
2. Pada daftar singkat yang terbuka:
   - Klik tombol **WA** untuk langsung menghubungi pelanggan melalui WhatsApp.
   - Klik baris notifikasi untuk langsung membuka order terkait di halaman **Order Tracking**.
3. Klik **Lihat Semua Notifikasi** di bagian bawah panel lonceng untuk membuka halaman penuh **Pusat Notifikasi (`/notifikasi`)**.
4. Gunakan kotak pencarian atau filter kategori/status baca (`③`), lalu klik **Dibaca** pada baris yang sudah ditindaklanjuti atau klik **Tandai Semua Dibaca (`②`)**.

## B. Solusi Kendala Umum Operasional (Admin / SPV)

| No. | Kendala yang Sering Ditemui | Langkah Penyelesaian Praktis |
|---|---|---|
| **1** | **Order baru yang dibuat dengan metode `Datang Langsung` tidak ada di Stage 1 atau Stage 2.** | Hal tersebut normal. Order **Datang Langsung** otomatis melewati Stage 1 & 2 dan langsung masuk ke **Order Tracking → Tab `3. Verifikasi Dokumen`**. |
| **2** | **Data perubahan terbaru dari kurir atau Finance belum tampil di tabel.** | Pastikan indikator di kanan atas bertulis **LIVE**, lalu klik tombol **Reload** di sebelah indikator tersebut dan periksa kembali filter/tab Stage yang aktif. |
| **3** | **Order di Stage 4 tidak bisa maju ke Stage 5 padahal kurir sudah selesai di Samsat.** | Pastikan tugas **Jemput Hasil Samsat** sudah ditugaskan dan kurir sudah menekan **Dokumen Diserahkan ke Kantor** (atau gunakan **Ambil Alih** di **Messenger Task** bila berkas fisik sudah diterima di kantor) hingga status menjadi **`Dokumen Samsat di Kantor`**. |
| **4** | **Order di Stage 5 tidak bisa klik `Lanjut Proses` menuju Stage 6.** | Buka modal **Verifikasi Ulang**, pastikan Anda sudah menekan **Simpan Rekonsiliasi** (tidak berstatus `Perlu Simpan Ulang`) **dan** sudah menekan **Setujui Dokumen (Stage 5)**. |
| **5** | **Tim Finance melapor tombol `Bayar / Lunasi` atau `Cairkan` masih terkunci.** | **Admin** harus menyelesaikan rekonsiliasi **Stage 5 (`Verifikasi Ulang`)**, lalu **SVP** harus menyetujui dan memajukan **Stage 6 (`Supervisi`)** ke Stage 7 agar gembok pembayaran di Finance terbuka. |
| **6** | **Nama kurir tidak muncul saat ingin menjadwalkan tugas di Stage 2 / 4 / 7.** | Buka **Manajemen → Karyawan** dan **Manajemen → Pengguna**; pastikan pegawai tersebut memiliki jabatan **`MESSENGER`** dan berstatus **`Aktif`**. |
| **7** | **Staf lupa kata sandi login aplikasi.** | **SVP** (atau Admin yang diberi akses) membuka **Manajemen → Pengguna**, lalu menekan **Reset Kata Sandi** pada akun staf tersebut. Kata sandi kembali ke **8 digit tanggal lahir (`DDMMYYYY`)**. |

> **Daftar Kebijakan yang Menunggu Konfirmasi Tertulis Manajemen (`[TBD]`):** Target hari penyelesaian (SLA) per layanan (`NBC-04`), aturan dokumen wajib menyusul di Stage 3 (`NBC-05`), batas toleransi selisih biaya `S > T` (`NBC-06`), SOP pembatalan/revisi tahap order (`NBC-07`), kebijakan serah terima dokumen untuk order belum lunas (`NBC-08`), serta kebijakan durasi sesi/2FA/distribusi sandi reset (`NBC-09`).
