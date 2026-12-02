# BAB 9, BAB 10 & BAB 11 — MANAJEMEN ORDER

Dokumen ini memandu tim **Admin Operasional** dan **SVP** (serta **Finance** dalam kapasitas pemantauan) mengelola siklus hidup pesanan mulai dari pembuatan order baru, pengawalan **8 tahap operasional (`Order Tracking`)**, hingga penelusuran arsip **Rekap Order (`Order History`)**.

---

# BAB 9 — Buat Order Baru (`/order/buat`)

## 9.1 Buat Order Baru & Estimasi Biaya Otomatis

### Tujuan
Mencatat pesanan layanan pengurusan dokumen kendaraan baru (baik melalui loket datang langsung maupun layanan antar-jemput), menerbitkan **Nomor Order** dan **Nomor Invoice** secara otomatis, mengunci daftar persyaratan dokumen layanan saat order dibuat, serta menghitung estimasi biaya resmi untuk disampaikan kepada pelanggan.

### Akses Menu
**Sidebar → Order → Buat Order** (`/order/buat`).

### Role yang Dapat Mengakses
- **Membuat Order Baru**: **SVP (`administrator`)** dan **Admin Operasional (`admin`)**.
- **Finance (`finance`) & Messenger (`messenger`)**: Tidak memiliki akses membuat order baru melalui halaman ini.

### Overview Halaman
Halaman menggunakan alur pengisian **2 Langkah (*2-Step Wizard*)**:
1. **Step 01 — `Data Klien & Kendaraan`**: Berisi formulir identitas pelanggan & pemilik kendaraan, pilihan jenis layanan & metode layanan, data kendaraan & Nomor Polisi, pemilihan kantor Samsat Asal (dan Samsat Tujuan untuk layanan mutasi), informasi pajak terakhir, serta alamat penjemputan/pengantaran.
2. **Step 02 — `Dokumen, Pembayaran & Ringkasan`**: Menampilkan daftar persyaratan dokumen layanan, pemilihan skema & metode pembayaran awal, serta ringkasan estimasi rincian biaya secara *real-time*.

### Fungsi Elemen
- **Stepper Atas (`01 Data Klien & Kendaraan` / `02 Dokumen, Pembayaran & Ringkasan`)**: Menunjukkan tahap pengisian saat ini dan memungkinkan perpindahan langkah sebelum konfirmasi akhir.
- **Pemilih Layanan (`Jenis Layanan`)**: Menampilkan daftar layanan aktif dari **Master Layanan**. Untuk layanan mutasi, sistem otomatis memunculkan kolom **Samsat Tujuan**.
- **Opsi Metode Layanan (`Antar Jemput` / `Datang Langsung`)**: Menentukan apakah order melewati penjadwalan jemput kurir (Stage 1–2) atau langsung masuk verifikasi fisik loket (Stage 3).
- **Input Nomor Polisi**: Membantu pemformatan plat nomor kendaraan secara rapi (awalan kode daerah default `B`, angka utama, dan akhiran huruf).
- **Pemilih Samsat**: Kolom pencarian interaktif untuk memilih kantor **Samsat Asal** dan **Samsat Tujuan** dari daftar aktif.
- **Kotak Persyaratan Dokumen (Step 02)**: Menampilkan daftar berkas yang wajib atau opsional disiapkan pelanggan sesuai aturan layanan saat itu.
- **Opsi Skema Pembayaran (`Bayar di Awal` / `Bayar di Akhir`)**: Pada pilihan **Bayar di Awal**, muncul pilihan **Metode Pembayaran**, detail rekening tujuan (dengan tombol salin), dialog kode **QRIS**, serta tombol pengisian cepat **`Sesuai Total Estimasi`** dan indikator pratinjau status (**Lunas Pas**, **Kurang Bayar**, atau **Kelebihan Bayar**).
- **Ringkasan Biaya & Ikon Tanda Tanya (`?`)**: Menguraikan estimasi PKB, denda (jika ada), OPSEN PKB / SWDKLLJ, komponen mutasi, biaya jasa, serta biaya antar-jemput. Klik ikon **`?`** pada baris biaya untuk membuka **Modal Penjelasan Komponen** yang menjelaskan cara perhitungan komponen tersebut kepada pelanggan.
- **Peringatan `Estimasi Biaya Parsial` (`Estimasi Sementara`)**: Muncul otomatis jika layanan yang dipilih belum memiliki tarif standar tetap atau jika Samsat Tujuan mutasi belum dikonfigurasi lengkap.

### Cara Menggunakan
1. Buka menu **Order → Buat Order**.
2. Pada **Step 01 — Data Klien & Kendaraan**:
   - Isi **Nama Customer** dan **Nomor HP** aktif (minimal 9 digit angka).
   - Isi **Nama Pemilik (STNK/BPKB)** atau centang **Sama dengan nama customer**, lalu pilih **Kepemilikan** (`Pribadi` atau `Perusahaan`).
   - Pilih **Jenis Layanan** sesuai kebutuhan pelanggan dan pilih **Metode Layanan** (**Antar Jemput** atau **Datang Langsung**).
   - Pilih **Jenis Kendaraan** (`Mobil (Roda 4)` / `Motor (Roda 2)`), isi **Tahun Kendaraan**, ketik **Nomor Polisi**, lalu pilih **Wilayah Samsat Asal** (serta **Wilayah Samsat Tujuan** bila muncul untuk layanan mutasi).
   - Masukkan **PKB Berlaku s.d.** (tanggal jatuh tempo pajak), **Nominal PKB Terakhir**, dan periksa **Nominal OPSEN PKB** sesuai wilayah.
   - Jika memilih **Antar Jemput**, lengkapi detail **Alamat Penjemputan Dokumen**. Jika alamat pengantaran berbeda, hapus centang **Alamat Pengantaran Dokumen sama dengan Alamat Penjemputan** dan lengkapi alamat antarnya.
   - Klik tombol lanjut ke **Step 02**.
3. Pada **Step 02 — Dokumen, Pembayaran & Ringkasan**:
   - Informasikan daftar dokumen persyaratan yang tertera di layar kepada pelanggan *(pengunggahan file fisik dilakukan setelah berkas diterima pada Stage 3)*.
   - Pilih **Skema Pembayaran**:
     - Pilih **Bayar di Akhir** jika pelanggan membayar setelah proses selesai, atau
     - Pilih **Bayar di Awal**, tentukan **Metode Pembayaran** (Transfer Bank/QRIS/Tunai), dan isi **Nominal Dibayar Awal** (atau klik **Sesuai Total Estimasi**).
   - Periksa seluruh rincian pada **Ringkasan Order & Rincian Biaya** (buka tombol **`?`** jika perlu menjelaskan komponen hitungan).
4. Klik tombol buat order lalu konfirmasi **Ya, Buat Order** pada kotak dialog konfirmasi.
5. Pada layar sukses **Order Berhasil Dibuat**, catat **Nomor Order** (`ORD-...`) yang terbit lalu pilih **Lihat Tracking Order** untuk langsung menuju **Order Tracking**, atau **Buat Order Baru** untuk input berikutnya.

### Input dan Data

| Bagian Form | Kolom | Wajib? | Aturan & Format Input |
|---|---|---|---|
| Data Klien | **Nama Customer**, **Nomor HP** | Ya | Nama lengkap pelanggan; HP hanya angka minimal 9 digit |
| Data Klien | **Nama Pemilik**, **Kepemilikan** | Tidak / Ya | Opsional (dapat disamakan dgn customer); `Pribadi` / `Perusahaan` |
| Layanan & Kendaraan | **Layanan**, **Metode Layanan**, **Jenis & Tahun Kendaraan**, **Nomor Polisi** | Ya | Layanan & metode dari Master Data; Nopol wajib terisi |
| Wilayah | **Wilayah Samsat Asal**, **Wilayah Samsat Tujuan** | Ya / Kondisional | Asal wajib; Tujuan wajib untuk layanan Mutasi |
| Pajak | **PKB Berlaku s.d.**, **Nominal PKB Terakhir**, **OPSEN PKB** | Ya / Opsional | Tanggal valid; nominal angka Rupiah non-negatif |
| Alamat *(Antar Jemput)* | **Detail Alamat Jemput** (+ Kota, Kec, Kel, RT/RW, No, Patokan, Maps URL) | Ya (Detail) | Otomatis terisi alamat loket bila memilih `Datang Langsung` |
| Pembayaran | **Skema Pembayaran**, **Metode**, **Nominal Dibayar Awal** | Ya / Kondisional | Metode & nominal (> Rp 0) wajib bila `Bayar di Awal` |

### Hasil dan Status
- Sistem menerbitkan **Nomor Order** (`ORD-MMYY-NNN`) dan **Nomor Invoice** (`INV-MMYY-NNN`) secara bersamaan.
- Order metode **Antar Jemput** otomatis masuk ke **Stage 1: `Verifikasi`**.
- Order metode **Datang Langsung** otomatis melewati tahap penjemputan (Stage 1 & 2) dan langsung masuk ke **Stage 3: `Verifikasi Dokumen`** dengan status penjemputan tercatat di loket kantor.

### Business Rules
- **Snapshot Persyaratan Dokumen**: Daftar persyaratan dari **Master Layanan** langsung dikunci pada order saat order dibuat. Jika di kemudian hari Admin mengubah daftar syarat di Master Data, order yang sudah berjalan tetap memakai daftar syarat lamanya.
- **Total Biaya Order Harus Positif**: Sistem mencegah pembuatan order jika total estimasi bernilai nol atau tidak valid.
- **Pemisahan Jasa Tambahan Khusus (ACC ID)**: Untuk kondisi berkas khusus (seperti tanpa KTP pemilik), biaya tambahan ACC ID ditampilkan terpisah dengan lencana **Tidak Masuk Total** sesuai aturan perhitungan perusahaan.
- **Keselarasan Istilah Layanan Mutasi (`NBC-03`)**: Pilihan **`Mutasi Antar Samsat`** dan **`Mutasi Luar Daerah`** pada formulir Order berpadanan langsung dengan kategori **`Mutasi Asal Samsat`** dan **`Mutasi Antar Daerah`** di modul **Finance → Data Penjualan**.
- **Target SLA Pengerjaan (`NBC-04` — *Pending Business Approval*)**: Acuan jumlah hari target penyelesaian resmi untuk masing-masing dari 8 layanan sedang menunggu penetapan SOP manajemen.

### Relasi dengan Modul Lain
- Mengambil katalog, syarat dokumen, kantor Samsat, metode bayar, dan tarif dari **Master Data (Bab 17)**.
- Otomatis membuat record transaksi pada **Order Tracking (Bab 10)**, **Data Penjualan**, serta **Belum & Kurang Bayar** atau **Profit Terpending** di modul **Finance (Bab 16)**.

### Screenshot Placeholder
![SS-007 — Buat Order Step 1: Data Klien, Kendaraan & Layanan](./assets/screenshots/SS-007-buat-order-step-1.png)
*Gambar 9.1 — Form Buat Order Step 1 (`SS-007`): **①** Stepper dua langkah, **②** Data Klien & Pemilik, serta **③** Data Kendaraan, Jenis Pengurusan & Nomor Polisi.*

![SS-008 — Buat Order Step 2: Dokumen, Skema Pembayaran & Ringkasan](./assets/screenshots/SS-008-buat-order-step-2-ringkasan.png)
*Gambar 9.2 — Form Buat Order Step 2 (`SS-008`): **①** Indikator Step 2 aktif, **②** Daftar Dokumen Persyaratan Layanan, dan **③** Pilihan Skema & Metode Pembayaran.*

---

# BAB 10 — Order Tracking Stage 1–8 (`/order/tracking`)

**Order Tracking** adalah pusat kendali operasional untuk memantau dan menggerakkan setiap pesanan melalui **8 tahapan berurutan**, mulai dari verifikasi awal hingga berkas diserahkan ke pelanggan dan diarsipkan.

> **Alur Umum Navigasi Order Tracking**: Buka **Sidebar → Order → Order Tracking**. Gunakan tab tahap 1 hingga 8 di bagian atas layar untuk melihat daftar order yang sedang berada pada masing-masing tahap, gunakan kolom pencarian untuk mencari Nomor Order, Nama Customer, atau Nomor Polisi, lalu klik tombol aksi di kolom kanan tabel.
> *Peran **Finance** dapat membuka halaman ini untuk melihat progres seluruh tahap, tetapi hanya **Admin Operasional** dan **SVP** yang dapat memproses dan memajukan tahapan.*

---

## 10.1 Stage 1: `Verifikasi`

### Tujuan
Memastikan kebenaran data pesanan yang masuk (baik dari loket, tim admin, maupun **Website Pelanggan**), serta memverifikasi pembayaran awal apabila pelanggan memilih skema **Bayar di Awal**.

### Role yang Dapat Mengakses
- **Mengelola & Memajukan Tahap**: **SVP (`administrator`)** dan **Admin Operasional (`admin`)**.
- **Melihat Saja**: **Finance (`finance`)** (untuk verifikasi pembayaran masuk di modul Finance).

### Overview Halaman & Tabel
Menampilkan kolom: **Nomor Order** *(disertai lencana jika berstatus `Dibatalkan`)*, **Nama Customer**, **Nomor Polisi**, **Jenis Pengurusan**, **Wilayah Samsat**, **Status Pengerjaan** (`Sudah Diverifikasi` atau `Menunggu Verifikasi`), dan **Aksi** (**`Verifikasi`** dan **`Lanjut`**).

### Cara Menggunakan
1. Pada tab **1. Verifikasi**, cari order berstatus **Menunggu Verifikasi** lalu klik tombol **Verifikasi** untuk membuka modal **Stage 1 — Verifikasi Order Baru**.
2. Periksa sumber order (lencana **Website Pelanggan** atau **Offline / Loket**), target batas waktu pengerjaan, data klien, data kendaraan, nilai pajak, dan alamat.
3. Periksa panel **Pembayaran** dan daftar berkas syarat yang terlampir:
   - Jika order berskema **Bayar di Awal**, unggah atau periksa bukti transfer pembayaran DP, dan sesuaikan nominal konfirmasi apabila jumlah transfer aktual berbeda dari estimasi awal (sertakan alasan koreksi jika ada).
4. Klik tombol **Verifikasi** di bagian bawah modal hingga status berubah menjadi **Sudah Diverifikasi**.
5. Klik tombol **Lanjut** pada baris tabel lalu konfirmasi untuk memindahkan order ke tahap berikutnya.

### Hasil dan Status
- Order berskema **Antar Jemput** berpindah ke **Stage 2: `Penjadwalan`**.
- *(Order metode **Datang Langsung** otomatis dimulai dari Stage 3 saat dibuat).*

### Business Rules
- Tombol **Lanjut** terkunci sampai order melewati klik **Verifikasi** di modal Stage 1.
- Order yang telah dibatalkan (`Dibatalkan`) tidak dapat diverifikasi atau dilanjutkan.

### Screenshot Placeholder
![SS-009 — Order Tracking Stage 1: Verifikasi](./assets/screenshots/SS-009-order-tracking-stage-1-verifikasi.png)
*Gambar 10.1 — Order Tracking Stage 1 (`SS-009`): **①** Stepper 8 tahap di Stage 1 `Verifikasi` dan **②** Antrean order menunggu verifikasi.*

---

## 10.2 Stage 2: `Penjadwalan`

### Tujuan
Menjadwalkan penjemputan dokumen lama dari alamat pelanggan dan menugaskan **Messenger/Kurir** aktif yang bertugas mengambil berkas.

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Admin Operasional (`admin`)** *(Kelola)*; **Finance (`finance`)** *(Lihat)*.

### Overview Halaman & Tabel
Menampilkan kolom: **Nomor Order**, **Nama Customer**, **Nomor Polisi**, **Jenis Pengurusan**, **Lokasi Jemput**, **Messenger**, **Jadwal**, **Status Pengerjaan** (`Belum Dijadwal`, `Terjadwal Jemput`, `Sedang Dijemput`, atau `Dokumen Sudah Tersedia`), dan **Aksi**.

### Cara Menggunakan
1. Buka tab **2. Penjadwalan**, lalu klik **Jadwalkan** (atau **Ubah Jadwal** jika perlu mengganti kurir/tanggal) pada order yang belum selesai dijemput.
2. Pilih **Tanggal Jemput** dan pilih nama **Messenger** aktif pada dropdown kurir.
3. Simpan jadwal. Tugas **`Jemput Dokumen`** langsung terkirim ke aplikasi kurir (**Messenger Workspace**) dan tercatat pada **Messenger Task**.
4. Setelah kurir menyelesaikan penjemputan (atau Admin menuntaskannya melalui **Ambil Alih** di **Messenger Task**), status di tabel berubah menjadi **Dokumen Sudah Tersedia**.
5. Klik **Lanjut ke Verifikasi Dokumen** untuk memindahkan order ke Stage 3.

### Hasil dan Status
Order berpindah ke **Stage 3: `Verifikasi Dokumen`** dengan catatan hasil penjemputan tersimpan di histori order.

### Business Rules
- Order tidak dapat dipindahkan ke Stage 3 sebelum penugasan jemput berstatus selesai (`Dokumen Sudah Tersedia`).

### Screenshot Placeholder
![SS-010 — Order Tracking Stage 2: Penjadwalan](./assets/screenshots/SS-010-order-tracking-stage-2-penjadwalan.png)
*Gambar 10.2 — Order Tracking Stage 2 (`SS-010`): Daftar order untuk penjadwalan penjemputan dokumen dan penugasan Messenger.*

---

## 10.3 Stage 3: `Verifikasi Dokumen`

### Tujuan
Memeriksa kelengkapan fisik dokumen persyaratan yang telah tiba di kantor (dari penjemputan kurir maupun loket datang langsung) serta mengunggah hasil pindai/foto berkas awal (**Dokumen Masuk / `BEFORE`**) ke sistem.

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Admin Operasional (`admin`)** *(Kelola)*; **Finance (`finance`)** *(Lihat)*.

### Overview Halaman & Tabel
Menampilkan kolom: **No Order**, **Nama Customer**, **Nomor Polisi**, **Jenis Pengurusan**, **Messenger**, **Kelengkapan** *(termasuk catatan kurir saat penjemputan)*, **Status** (`Perlu Verifikasi` atau `Terverifikasi`), dan **Aksi** (**`Verifikasi Dokumen`**).

### Cara Menggunakan
1. Buka tab **3. Verifikasi Dokumen**, lalu klik **Verifikasi Dokumen** pada order terkait.
2. Tinjau catatan lapangan kurir dan bukti foto penjemputan (jika ada).
3. Pada bagian **Dokumen Persyaratan**, unggah file dokumen awal (`PDF`, `JPG`, `JPEG`, `PNG`, atau `HEIC`, maksimal **5 MB per berkas**) pada masing-masing slot syarat yang sesuai (misalnya STNK, BPKB, KTP).
4. Tambahkan catatan dokumen apabila diperlukan (misalnya keterangan kelengkapan fisik BPKB).
5. Klik **Verifikasi & Lanjut ke Samsat**, lalu konfirmasi pemindahan tahap.

### Input dan Data
- File dokumen **maksimal 5 MB per berkas**; format yang diterima: **PDF, JPG, JPEG, PNG, dan HEIC**.

### Hasil dan Status
Dokumen awal tersimpan dalam repositori arsip order (`BEFORE`), tanda verifikasi dokumen aktif, dan order berpindah ke **Stage 4: `Proses Samsat`**.

### Business Rules
- Pastikan seluruh dokumen berlabel **Wajib** telah diperiksa fisik maupun salinan digitalnya sesuai kebijakan operasional sebelum melanjutkan ke Samsat *(aturan pengecualian berkas menyusul — `NBC-05`: Pending Business Approval)*.

### Screenshot Placeholder
![SS-011 — Order Tracking Stage 3: Verifikasi & Upload Dokumen](./assets/screenshots/SS-011-order-tracking-stage-3-verifikasi-dokumen.png)
*Gambar 10.3 — Modal Verifikasi & Upload Dokumen Stage 3 (`SS-011`): **①** Daftar berkas persyaratan dengan berkas contoh bertanda `CONTOH_DOKUMEN` terunggah dan **②** Tombol `Verifikasi & Lanjut ke Samsat`.*

---

## 10.4 Stage 4: `Proses Samsat`

### Tujuan
Menugaskan kurir lapangan untuk mengurus berkas ke kantor Samsat, memantau progres komponen Samsat dan estimasi waktu secara langsung, menjadwalkan penjemputan hasil Samsat ke kantor, serta memulihkan tugas bila kurir melaporkan kendala.

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Admin Operasional (`admin`)** memiliki kewenangan penuh yang setara pada Stage 4; **Finance (`finance`)** hanya dapat melihat (**Detail Progres**).

### Overview Halaman & Tabel
Menampilkan kolom: **No Order**, **Nama Customer**, **Nomor Polisi**, **Jenis Pengurusan**, **Messenger Samsat**, **Wilayah Samsat**, **Status Operasional**, dan **Aksi**.

Variasi **Status Operasional** yang dapat tampil di tabel:
- `Belum Terjadwal` → belum ada kurir Samsat ditugaskan.
- `Terjadwal Samsat` → menunggu kurir memulai.
- `Menuju Samsat` / `Sedang Proses Samsat` / nama komponen aktif → kurir sedang bekerja di Samsat.
- Alasan menunggu & estimasi waktu (ETA) → jika ada komponen dalam status menunggu.
- `Jemput Dokumen dari Samsat` / `Terjadwal Jemput Hasil` / `Sedang Jemput Hasil` → proses Samsat selesai, dokumen hasil sedang diambil ke kantor.
- `Terkendala Jemput Hasil` → kurir melaporkan kendala saat mengambil hasil Samsat.
- `Dokumen Samsat di Kantor` (`Dokumen Samsat Diterima di Kantor`) → hasil Samsat sudah tiba di kantor dan siap lanjut ke Stage 5.

### Cara Menggunakan
1. **Menjadwalkan Pengurusan Samsat**:
   - Pada order berstatus `Belum Terjadwal`, klik **Jadwalkan Samsat**.
   - Pilih **Tanggal Samsat** dan **Messenger Samsat** (sistem otomatis memberi saran kurir penjemput sebelumnya jika aktif, atau kurir dengan beban paling ringan). Simpan jadwal.
2. **Memantau Progres Komponen**:
   - Klik **Detail Progres** pada baris yang sedang berjalan untuk melihat daftar komponen (`Mutasi Keluar`, `Mutasi Masuk`, `Komponen Pokok`, `Komponen Tambahan`) beserta status (*Sedang Dikerjakan*, *Menunggu*, *Selesai*) dan estimasi durasinya.
3. **Menugaskan Pengambilan Hasil Samsat**:
   - Saat status proses Samsat sudah selesai oleh kurir dan belum ada kurir pengambil hasil yang mengklaim langsung, klik **Tugaskan Jemput Hasil**, pilih kurir & tanggal pengambilan hasil, lalu simpan.
   - *(Jika kurir memilih opsi **"Saya Bawa ke Kantor"** saat menyelesaikan proses Samsat, penugasan jemput hasil otomatis terisi atas nama kurir tersebut).*
4. **Memulihkan Kendala Jemput Hasil**:
   - Jika muncul status **`Terkendala Jemput Hasil`**, koordinasikan penyelesaian masalahnya dengan kurir, lalu klik **Pulihkan Kendala** agar kurir dapat melanjutkan penyerahan dokumen hasil ke kantor.
5. **Melanjutkan ke Tahap Berikutnya**:
   - Setelah kurir menyerahkan berkas hasil ke kantor (status **`Dokumen Samsat di Kantor`**), klik **Lanjut ke Verifikasi Biaya** untuk berpindah ke Stage 5.

### Business Rules
- Sistem mewajibkan **seluruh komponen proses Samsat berstatus selesai** dan **hasil Samsat sudah berstatus diterima di kantor** sebelum order dapat maju ke **Stage 5: `Verifikasi Ulang`**.

### Screenshot Placeholder
![SS-012 — Order Tracking Stage 4: Proses Samsat](./assets/screenshots/SS-012-order-tracking-stage-4-proses-samsat.png)
*Gambar 10.4 — Order Tracking Stage 4 (`SS-012`): Daftar order yang dijadwalkan dan sedang diproses kurir di kantor Samsat.*

---

## 10.5 Stage 5: `Verifikasi Ulang`

### Tujuan
Melakukan rekonsiliasi antara estimasi biaya awal dengan biaya aktual yang dikeluarkan di Samsat, mengunggah berkas hasil akhir (**Dokumen Baru / Hasil Samsat `AFTER`** seperti STNK/SKPD/BPKB baru), serta memberikan persetujuan awal sebelum diperiksa oleh Supervisor (SVP).

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Admin Operasional (`admin`)** *(Kelola)*; **Finance (`finance`)** *(Lihat)*.

### Overview Halaman & Tabel
Menampilkan kolom: **No Order** *(memunculkan lencana **`Anomali Biaya (S > T)`** — tertampil pada lencana UI sebagai `Anomali Biaya (s > T)` — bila biaya pokok Samsat melebihi total tagihan)*, **Nama Customer**, **Nomor Polisi**, **Jenis Pengurusan**, **Estimasi Awal**, **Biaya Aktual**, **Status Biaya** (`Belum Verifikasi`, `Menunggu Rekonsiliasi`, `Perlu Simpan Ulang`, `Menunggu Persetujuan`, `Siap Lanjut`), **Status Pembayaran** (`Belum Bayar`, `Kurang Bayar`, `Lunas`, `Kelebihan Bayar`), dan **Aksi** (**`Verifikasi Ulang`** dan **`Lanjut Proses`**).

### Fungsi Elemen pada Modal Verifikasi Ulang
- **Sakelar/Mode `Edit / Sesuaikan Biaya`**: Membuka kolom biaya aktual: **1. Pokok & Denda PKB**, **2. OPSEN PKB / SWDKLLJ**, **3. Jasa Layanan Biro & Operasional** (termasuk Biaya Lainnya dan Keterangannya), rincian dapat-buka **Item Mutasi Keluar** & **Item Mutasi Masuk** *(otomatis menandai warna merah + label **`Melebihi Rp ...`** jika nominal aktual melampaui harga dasar standar)*, serta rincian item tambahan dari lapangan.
- **Ringkasan Rekonsiliasi Finansial**: Menampilkan perbandingan **Estimasi Awal**, **Total Terbayar**, **Total Biaya Final**, **Selisih**, serta pratinjau tujuan antrean keuangan (**Profit Terpending**, **Cashback Terpending**, atau **Belum & Kurang Bayar**).
- **Tombol `Simpan Rekonsiliasi`**: Menyimpan angka biaya final terverifikasi ke order dan langsung menyinkronkan invoice pelanggan di modul Finance. *(Mengubah angka lagi akan menandai status biaya menjadi `Perlu Simpan Ulang` sampai disimpan kembali).*
- **Seksi Dokumen**:
  - **1. Dokumen Lama (`BEFORE`)**: Baca-saja untuk perbandingan.
  - **2. Dokumen Baru / Hasil Samsat (`AFTER`)**: Tempat mengunggah hasil akhir, menghapus file yang keliru, menekan **`Simpan Dokumen`**, lalu menekan **`Setujui Dokumen (Stage 5)`**.

### Cara Menggunakan
1. Buka tab **5. Verifikasi Ulang** dan klik **Verifikasi Ulang** pada baris order.
2. Periksa rincian biaya masuk dari lapangan vs estimasi awal. Aktifkan mode **Edit / Sesuaikan Biaya**, cocokkan angka **Pokok & Denda PKB**, **OPSEN/SWDKLLJ**, **Jasa Biro**, serta rincian **Mutasi Keluar/Masuk** *(perhatikan peringatan bila ada item melebihi harga standar)*.
3. Klik **Simpan Rekonsiliasi** untuk mengunci biaya aktual final ke sistem dan invoice Finance.
4. Pada seksi **2. Dokumen Baru / Hasil Samsat**, unggah seluruh pindai/foto hasil pengurusan Samsat, lalu klik **Setujui Dokumen (Stage 5)**.
5. Tutup modal dan klik **Lanjut Proses** pada tabel untuk mendorong order masuk ke antrean **Stage 6: `Supervisi`**.

### Business Rules
- **Dua Syarat Wajib Maju ke Stage 6**: Order harus sudah **Simpan Rekonsiliasi** (tidak berstatus *Perlu Simpan Ulang*) **DAN** berstatus **Setujui Dokumen (Stage 5)**.
- **Pembatalan Otomatis Approval**: Mengunggah dokumen baru, menghapus dokumen hasil, atau mengubah data inti pelanggan/nopol/layanan secara otomatis membatalkan status persetujuan dokumen sebelumnya sehingga harus disetujui ulang.

### Screenshot Placeholder
![SS-013 — Order Tracking Stage 5: Verifikasi Ulang Biaya](./assets/screenshots/SS-013-order-tracking-stage-5-verifikasi-ulang.png)
*Gambar 10.5 — Order Tracking Stage 5 (`SS-013`): **①** Tahap `Verifikasi Ulang` aktif dan **②** Indikator `Anomali Biaya (s > T)` beserta status verifikasi biaya dan pembayaran.*

---

## 10.6 Stage 6: `Supervisi` *(Khusus SVP)*

### Tujuan
Menyediakan lapisan audit independen oleh Supervisor (**SVP**) guna memeriksa keabsahan rincian biaya final dan kelengkapan dokumen hasil sebelum dokumen diantar ke pelanggan serta sebelum kunci pelunasan/pencairan cashback dibuka di Finance.

### Role yang Dapat Mengakses
- **Menyetujui & Memajukan Tahap 6**: **HANYA SVP (`administrator`)**.
- **Admin Operasional (`admin`) & Finance (`finance`)**: Hanya dapat melihat daftar antrean dalam mode baca-saja; seluruh tombol persetujuan dan lanjut tahap dinonaktifkan oleh sistem.

### Overview Halaman & Tabel
Menampilkan kolom: **No Order**, **Nama Customer**, **Nomor Polisi**, **Jenis Pengurusan**, **Total Biaya / Estimasi**, **Status Harga** (`Sesuai Standar` atau `Melebihi Harga Dasar`), **Status** (`Menunggu Approval`, `Dokumen Tersimpan`, atau `Dokumen Disetujui`), dan **Aksi**.

### Cara Menggunakan (Khusus SVP)
1. Buka tab **6. Supervisi** dan klik **Supervisi** pada baris order berstatus `Menunggu Approval` (atau `Melebihi Harga Dasar`).
2. Di dalam modal mode **`Read-Only Supervisi (SPV)`**, periksa kesesuaian selisih biaya estimasi awal vs biaya aktual final, catatan revisi komponen yang melebihi harga dasar, serta kecocokan **Dokumen Lama (`BEFORE`)** dan **Dokumen Baru (`AFTER`)**.
3. Jika ada berkas yang perlu ditinjau ulang sebelum disetujui, koordinasikan revisi dengan Admin di Stage 5.
4. Bila seluruh biaya dan dokumen dinyatakan sah, klik **Setujui Dokumen (Supervisor Stage 6)**.
5. Klik **Lanjut Proses** pada tabel untuk meneruskan order ke **Stage 7: `Pengantaran`**.

### Hasil dan Status
- Persetujuan resmi SVP (`approvedBySpv`) tercatat di sistem, revisi komponen biaya berstatus `APPROVED`, order berpindah ke **Stage 7: `Pengantaran`**, dan **kunci pelunasan piutang / pencairan cashback pada modul Finance langsung terbuka** bagi tim Finance.

### Business Rules
- **Kewenangan Mutlak SVP**: Admin Operasional tidak dapat menyetujui Stage 6 dalam kondisi apa pun.
- Menambahkan atau menghapus dokumen baru setelah tahap ini akan otomatis membatalkan persetujuan SVP dan mengembalikan kebutuhan approval ulang.

### Screenshot Placeholder
![SS-014 — Order Tracking Stage 6: Supervisi & Review SPV](./assets/screenshots/SS-014-order-tracking-stage-6-supervisi.png)
*Gambar 10.6 — Order Tracking Stage 6 (`SS-014`): Tampilan Supervisi & Review SPV untuk meninjau rincian biaya final dan menyetujui ke tahap pengantaran.*

---

## 10.7 Stage 7: `Pengantaran`

### Tujuan
Menyerahkan dokumen hasil pengurusan resmi kepada pelanggan—baik melalui pengiriman oleh **Messenger/Kurir** ke alamat tujuan maupun serah terima langsung di loket kantor SUN89.

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Admin Operasional (`admin`)** *(Kelola)*; **Finance (`finance`)** *(Lihat)*.

### Overview Halaman & Tabel
Menampilkan kolom: **No Order**, **Nama Customer**, **Nomor Polisi**, **Alamat Antar**, **Messenger**, **Tanggal Antar**, **Status** (`Belum Dijadwal`, `Terjadwal Antar`, `Sedang Diantar`, atau `Dokumen Diserahkan`), dan **Aksi** (**`Atur Pengantaran`**, **`Ubah Jadwal Antar`**, atau **`Selesaikan Order`**).

### Cara Menggunakan
1. Buka tab **7. Pengantaran** dan klik **Atur Pengantaran** pada baris order yang siap diserahkan.
2. Pilih salah satu dari **2 tab metode serah terima** di dalam modal:
   - **Cara A — Tab `Penugasan Messenger Pengantar` (Diantar Kurir)**:
     1. Tentukan **Tanggal Pengantaran** dan pilih **Messenger** aktif.
     2. Klik **Simpan Jadwal Pengantaran**.
     3. Setelah kurir menyelesaikan pengantaran dari **Messenger Workspace** hingga status tabel menjadi **`Dokumen Diserahkan`**, klik tombol **Selesaikan Order** pada tabel untuk memindahkan order ke Stage 8.
   - **Cara B — Tab `Serah Terima di Loket / Kantor Langsung` (Pelanggan Ambil di Kantor)**:
     1. Isi **Nama Penerima** (jika dikosongkan otomatis memakai nama pelanggan) dan pilih **Hubungan dengan Pemilik** (`Pemilik Langsung`, `Keluarga Serumah`, `Staff / Karyawan Kantor`, `Supir / Perwakilan`, atau `Lainnya`).
     2. Klik **Simpan & Selesaikan Serah Terima (Ke Tahap 8)** — sistem otomatis menandai serah terima selesai dan langsung memajukan order ke Stage 8.

### Business Rules
- Status belum lunas atau adanya kelebihan bayar **tidak menghambat** proses serah terima dokumen pada Stage 7 sesuai instruksi operasional yang berlaku; penagihan/refund tetap dikelola di Finance. *(Lihat Needs Business Confirmation apabila terdapat kebijakan penahanan berkas untuk piutang tertentu).*

### Screenshot Placeholder
![SS-015a — Order Tracking Stage 7: Pengantaran Dokumen](./assets/screenshots/SS-015a-order-tracking-stage-7-pengantaran.png)
*Gambar 10.7 — Order Tracking Stage 7 (`SS-015a`): Daftar pengantaran dokumen kepada customer beserta status penugasan kurir dan aksi penyelesaian.*

---

## 10.8 Stage 8: `Dokumen Telah Diterima` (`Pengurusan Selesai`)

### Tujuan
Menuntaskan siklus operasional order secara resmi dan mengarsipkan berkas ke **Order History** setelah dokumen dipastikan diterima pelanggan.

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Admin Operasional (`admin`)** *(Kelola)*; **Finance (`finance`)** *(Lihat)*.

### Overview Halaman & Tabel
Menampilkan kolom: **No Order**, **Nama Customer**, **Nomor Polisi**, **Jenis Pengurusan**, **Messenger**, **Tanggal Selesai**, **Total Biaya**, **Status** pembayaran (`Lunas`, `Kurang Bayar` beserta nilai sisa, `Kelebihan Bayar` beserta nilai lebih, atau `Belum Bayar`), dan **Aksi** (**`Selesai`**).

### Cara Menggunakan
1. Buka tab **8. `Pengurusan Selesai`** *(Stage 8 — Dokumen Telah Diterima)*, lalu klik **Selesai** pada order terkait untuk membuka dialog **Stage 8 — Penyelesaian Serah Terima Dokumen**.
2. Tinjau kesesuaian status operasional (**SELESAI**) dan status finansialnya (**LUNAS** / **KURANG BAYAR** / **REFUND PENDING**).
3. Klik **Selesaikan Alur & Arsipkan Order**.

### Hasil dan Status
- Order memperoleh status akhir **`Selesai (Arsip)`**, keluar dari daftar antrean aktif **Order Tracking**, dan tersimpan permanen di **Order History (`/order/rekap`)**.
- Apabila pada saat diarsipkan status tagihan belum lunas atau terdapat kelebihan bayar, invoice tetap aktif di menu **Finance → Belum & Kurang Bayar** atau **Cashback Terpending** sampai kewajiban keuangannya diselesaikan.

### Business Rules
- Order berstatus **Dibatalkan** tidak dapat diarsipkan sebagai selesai.
- Pembatalan order atau pengembalian tahap (*rollback* / koreksi order setelah berjalan) harus mengikuti otorisasi Admin/SVP dan kebijakan operasional *(`NBC-07`: Pending Business Approval mengenai SOP baku pembatalan tengah jalan/koreksi/rollback)*.
- Aturan serah terima dokumen asli di Stage 7 untuk order dengan status pembayaran **Belum Bayar / Kurang Bayar** mengikuti kebijakan kredit/tempo perusahaan *(`NBC-08`: Pending Business Approval)*.

### Screenshot Placeholder
![SS-015b — Order Tracking Stage 8: Pengurusan Selesai & Arsip](./assets/screenshots/SS-015b-order-tracking-stage-8-pengurusan-selesai.png)
*Gambar 10.8 — Order Tracking Stage 8 (`SS-015b`): Konfirmasi akhir pengurusan selesai sebelum order diarsipkan ke Rekap Order.*

---

# BAB 11 — Rekap Order / Order History (`/order/rekap`)

## 11.1 Penelusuran Arsip, Inspeksi Detail & Cetak Dokumen Riwayat

### Tujuan
Menyediakan pusat arsip seluruh order yang telah selesai dan diarsipkan dari Stage 8, lengkap dengan riwayat kronologis lintas tahap, rincian kurir, perbandingan biaya awal vs final, lampiran berkas awal & hasil, serta pencetakan lembar riwayat resmi A4.

### Akses Menu
**Sidebar → Order → Rekap Order** *(atau `Order History`)* (`/order/rekap`).

### Role yang Dapat Mengakses
- **Melihat, Menyaring & Mencetak**: **SVP (`administrator`)**, **Admin Operasional (`admin`)**, dan **Finance (`finance`)**.
- **Menghapus Rekap Order**: Hanya **SVP (`administrator`)** dan **Admin Operasional (`admin`)**.

### Overview Halaman & Fungsi Elemen
- **4 Kartu Ringkasan Atas**: **Total Order Selesai**, **Total Biaya Final**, **Total Estimasi Awal**, dan **Status Penyelesaian**.
- **Bar Pencarian & Filter**: Input pencarian teks (nomor order, nama customer, nopol), dropdown filter periode (**Per Hari**, **Per Minggu**, **Per Bulan**, **Per Tahun**), dan pemilih **Tanggal** spesifik.
- **Tabel Rekap Order & Aksi Baris**: Menampilkan daftar seluruh order berstatus `Selesai (Arsip)` beserta tombol **Detail**, cetak **Dokumen Riwayat**, dan hapus rekap sementara (khusus pengelola arsip).
- **Modal Detail Order (4 Seksi)**:
  1. **Ringkasan Order**: Identitas order, klien, kendaraan, layanan, dan wilayah Samsat.
  2. **Rekonsiliasi Finansial**: Estimasi awal vs biaya final aktual beserta catatan penyesuaian.
  3. **Timeline Stage 1–8 & Seksi 3B Kurir**: Jejak kronologis setiap perpindahan tahap beserta nama petugas dan detail kurir **Jemput / Samsat / Antar** termasuk preview foto bukti jika ada.
  4. **Dokumen (`BEFORE` vs `AFTER`)**: Menampilkan berdampingan berkas syarat awal dengan dokumen hasil akhir yang dapat dipratinjau/diunduh.
- **Dialog `Dokumen Riwayat`**: Menghasilkan pratinjau cetak formal berformat **A4 Portrait** berisi ringkasan order, referensi invoice, perincian biaya, bukti pembayaran, dan linimasa kurir.

### Cara Menggunakan
1. Buka **Order → Rekap Order**.
2. Saring daftar arsip menggunakan **Filter Periode** atau cari langsung berdasarkan **Nomor Order / Nopol / Nama Customer**.
3. Klik ikon **Lihat Detail** pada baris order untuk memeriksa seluruh jejak proses dari Stage 1 sampai Stage 8 serta mengunduh kembali dokumen **BEFORE** atau **AFTER** jika pelanggan membutuhkan salinan.
4. Klik **Dokumen Riwayat** untuk membuka pratinjau cetak **A4 Portrait**, lalu klik tombol cetak untuk mencetak ke printer atau menyimpannya sebagai PDF.
5. Jika diperlukan pembersihan daftar tampil arsip oleh Admin/SVP, gunakan tombol **Hapus Rekap Order Sementara** pada baris tertentu atau **Clear Rekap Order** di atas tabel.

### Business Rules & Relasi dengan Modul Lain
- **Keamanan Data Keuangan Saat Menghapus Rekap**: Menghapus baris atau membersihkan daftar **Rekap Order** **hanya membersihkan tampilan riwayat pada modul Order** dan **tidak menghapus** catatan transaksi, tagihan, maupun nilai omzet pada **Finance → Data Penjualan** maupun laporan **Laba Rugi**.

### Screenshot Placeholder
![SS-016 — Rekap Order / Order History](./assets/screenshots/SS-016-order-history-rekap.png)
*Gambar 11.1 — Halaman Rekap Order (`SS-016`): **①** Filter pencarian & periode, **②** Empat kartu KPI rekapitulasi, dan **③** Daftar order selesai & lunas.*
