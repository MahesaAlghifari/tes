# BAB 16 — MODUL FINANCE

Modul **Finance** menangani seluruh siklus keuangan operasional dan pembukuan **Admin SUN89 Biro Jasa** melalui **8 submodul terpisah** pada menu **Sidebar → Finance**: **Profit**, **Kas Messenger**, **Kas Kantor**, **Data Penjualan**, **Belum & Kurang Bayar**, **Profit Terpending**, **Cashback Terpending**, dan **Laba Rugi**.

> **Catatan Navigasi**: Setiap submenu pada bagian ini dirancang menjalankan fungsi keuangan yang spesifik dan saling terhubung secara otomatis dengan tahapan **Order Tracking (Bab 10)** serta **Pengajuan Biaya Kurir (Bab 13.4)**.

---

## 16.1 Profit (`/finance/profit`)

### Tujuan
Menyajikan analisis margin keuntungan per jenis layanan pengurusan beserta rincian arus uang masuk dan uang keluar berdasarkan metode/kanal pembayaran yang digunakan.

### Akses Menu
**Sidebar → Finance → Profit** (`/finance/profit`).

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Finance (`finance`)**.

### Overview Halaman & Fungsi Elemen
- **Panel Filter Atas**: Pemilih preset periode, tanggal **Tanggal Mulai** & **Tanggal Selesai**, dropdown **Metode Pembayaran** (`Semua` atau per kanal aktif), serta dropdown **Jenis Pengurusan** (`Semua` atau 8 layanan kanonis).
- **Tabel Profit (7 Kolom dengan Baris Expandable)**: **No.**, **Jenis Pengurusan**, **Jumlah Berkas**, **Jumlah Uang Masuk**, **Jumlah Uang Keluar (Samsat/Ops)**, **Total Profit**, dan **Margin %**, plus baris grand total **`TOTAL KESELURUHAN (SESUAI FILTER)`**. Mengklik baris kategori layanan akan membentangkan rincian uang masuk/keluar per masing-masing bank/metode pembayaran.
- **3 Kartu KPI Bawah**: **Total Pemasukan**, **Total Pengeluaran**, dan **Total Profit Bersih**.
- **Tombol Ekspor**: Mengunduh laporan ke format **CSV** atau **PDF (A4 Landscape)**.

### Cara Menggunakan
1. Buka **Finance → Profit**.
2. Tentukan rentang tanggal atau preset periode, lalu pilih filter **Metode Pembayaran** maupun **Jenis Pengurusan** bila ingin meninjau segmen tertentu.
3. Klik pada salah satu baris layanan (misalnya `Balik Nama`) untuk melihat sebaran uang masuk dan uang keluar per saluran bank/kas.
4. Klik tombol ekspor **CSV** atau **PDF** untuk mengarsipkan atau membagikan laporan. *(File ekspor otomatis menyertakan rincian per metode pembayaran meskipun baris di layar sedang terlipat).*

### Relasi dengan Modul Lain
Menghimpun data realisasi transaksi dari **Data Penjualan**, **Belum & Kurang Bayar**, dan rincian **Metode Pembayaran**, serta menjadi pembanding langsung terhadap **Laba Rugi (Bab 16.8)**.

### Screenshot Placeholder
![SS-023 — Finance: Profit & Margin Layanan](./assets/screenshots/SS-023-finance-profit.png)
*Gambar 16.1 — Halaman Profit (`SS-023`): **①** Panel filter periode & metode bayar, **②** Baris layanan *expanded* (`Perpanjangan 1 Tahun`) dengan rincian per metode pembayaran, dan **③** Tiga kartu KPI ringkasan bawah.*

---

## 16.2 Kas Messenger (`/finance/kas-messenger`)

### Tujuan
Mengelola catatan mutasi uang jalan / petty cash operasional kurir (**Buku Kas Messenger**) sekaligus menjadi pusat peninjauan dan pencairan klaim biaya lapangan kurir (**Pengajuan Biaya Operasional**).

### Akses Menu
**Sidebar → Finance → Kas Messenger** (`/finance/kas-messenger`).

### Role yang Dapat Mengakses
- **Mengelola Buku Kas & Meninjau/Mencairkan Pengajuan Biaya**: **SVP (`administrator`)**, **Finance (`finance`)**, dan **Admin Operasional (`admin`)**.
- **Menghapus Baris Mutasi Kas Messenger & Void Reimbursement**: Hanya **SVP (`administrator`)**.

### Overview Halaman (2 Tampilan Sub-Menu)
Di bagian atas halaman tersedia **Toggle Pemilih Tampilan** lengkap dengan lencana jumlah klaim **Menunggu** dan **Siap Cair**:

#### Bagian A — Tampilan `Buku Kas Messenger`
- **3 Kartu Ringkasan**: **Total Kas Masuk**, **Total Kas Keluar**, dan **Sisa Saldo Kas Messenger**.
- **Tabel 9 Kolom**: **Tanggal**, **Jenis kas** (`Petty cash`, `Operasional`, `Biaya Samsat`), **Messenger**, **Keterangan** *(menampilkan lencana nomor referensi klaim & nomor order terkait)*, **Metode Pembayaran**, **Masuk**, **Keluar**, **Saldo akhir**, dan **Bukti Struk** (`Preview Foto`).
- **Aksi Toolbar & Baris**: Tombol **`+ Tambah`** membuka form pencatatan mutasi; klik baris untuk membuka rincian **Detail Mutasi Kas**, ubah catatan, atau hapus *(khusus SVP, wajib isi alasan ≥10 karakter)*.

#### Bagian B — Tampilan `Pengajuan Biaya Operasional`
- **4 Kartu KPI**: **Total Diajukan**, **Menunggu Review**, **Siap Cair / Disetujui**, dan **Sudah Dicairkan**.
- **Filter**: Pill status (**Semua**, **Diajukan**, **Disetujui**, **Dibayar**, **Ditolak**), dropdown **Messenger**, dan pencarian teks (`Cari ref, order, catatan...`).
- **Tabel 11 Kolom**: **No.**, **No. Ref & Tanggal**, **Messenger**, **Order Terkait**, **Kategori & Keterangan**, **Bukti Struk** (`Foto`), **Diajukan**, **Disetujui** *(berlencana `Parsial` bila disetujui lebih kecil dari pengajuan)*, **Sumber Bank / Kas Pencairan**, **Status**, dan **Aksi Tim Finance** (**`Tinjau & Setujui`** / **`Cairkan Kas`**).

### Cara Menggunakan

**A. Menambah Saldo atau Catatan Kas Messenger (`Buku Kas Messenger`):**
1. Pastikan tampilan aktif pada **Buku Kas Messenger**, lalu klik **`+ Tambah`**.
2. Isi **Tanggal *** , pilih **Jenis Kas *** (`Petty cash` / `Operasional` / `Biaya Samsat`), pilih **Nama Messenger *** , dan kaitkan **Order Terkait (Opsional)** bila ada.
3. Pilih **Tipe Transaksi ***:
   - **`Kas Masuk (Top-Up)`**: Untuk mengisi atau menyetor uang jalan ke kurir — **wajib memilih Metode Pembayaran** asal dana.
   - **`Kas Keluar (Operasional)`**: Untuk mencatat pengeluaran kas kurir langsung.
4. Masukkan **Nominal Transaksi (Rp) *** dan **Keterangan *** , lalu simpan.

**B. Meninjau & Menyetujui Pengajuan Biaya Kurir (`Pengajuan Biaya Operasional`):**
1. Beralih ke tampilan **Pengajuan Biaya Operasional** dan filter status **Diajukan**.
2. Klik ikon **Foto** bila perlu memeriksa struk asli yang diunggah kurir.
3. Klik **`Tinjau & Setujui`** pada baris klaim.
4. Masukkan **Nominal Disetujui Admin (Rp) *** *(dapat penuh sesuai pengajuan atau lebih kecil secara parsial)* dan isi **Catatan / Alasan Tim Finance** *(wajib diisi apabila menyetujui sebagian/parsial atau menolak pengajuan)*.
5. Pilih **`Setujui Pengajuan`** (status menjadi **`Disetujui`**) atau **`Tolak Pengajuan`** (status menjadi **`Ditolak`**).

**C. Mencairkan Klaim yang Disetujui (`Cairkan Kas`):**
1. Cari klaim berstatus **`Disetujui`**, lalu klik **`Cairkan Kas`**.
2. Sistem mengunci sumber pencairan pada **Kas Messenger**; pilih **Metode Pembayaran** pencairan sesuai kanal yang dipakai.
3. Klik **`Cairkan & Catat ke Kas`**. Status klaim berubah menjadi **`Dibayar`**, nominal di KPI **Klaim Cair** kurir bertambah, dan sistem otomatis membukukan pengeluaran (`Keluar`) ke **Buku Kas Messenger**.

### Business Rules
- **Pencairan Tidak Memotong Kas Kantor**: Pencairan reimbursement kurir secara ketat hanya memotong **Buku Kas Messenger**, tidak memotong saldo **Kas Kantor**.
- **Tanpa Transfer Antar Kas Langsung**: Pengisian dana operasional kurir dilakukan melalui transaksi **Kas Masuk (Top-Up)** pada buku ini atau melalui alur pencairan reimbursement, bukan transfer langsung antar buku kas.
- Pengajuan berstatus **`Ditolak`** atau **`Dibayar`** tidak dapat disetujui ulang. Pembatalan pencairan reimbursement (*Void*) mengikuti otorisasi **SVP** *(lihat Needs Business Confirmation)*.

### Relasi dengan Modul Lain
Menerima input klaim dari **Messenger Workspace → Pengajuan Biaya (Bab 13.4)**, memperbarui statistik **Dashboard Messenger** & **Messenger History**, serta menyuplai pos beban kurir ke **Laba Rugi (Bab 16.8)**.

### Screenshot Placeholder
![SS-024a — Finance: Kas Messenger (Buku Kas Messenger)](./assets/screenshots/SS-024a-finance-kas-messenger-buku.png)
*Gambar 16.2a — Kas Messenger Tampilan `Buku Kas Messenger` (`SS-024a`): Mutasi kas masuk (`Top-Up`) dan kas keluar pencairan klaim kurir.*

![SS-024b — Finance: Kas Messenger (Pengajuan Biaya Operasional)](./assets/screenshots/SS-024b-finance-kas-messenger-pengajuan.png)
*Gambar 16.2b — Kas Messenger Tampilan `Pengajuan Biaya Operasional` (`SS-024b`): **①** Toggle sub-menu dengan lencana antrean, **②** Pill filter status & pencarian, serta **③** Aksi `Tinjau & Setujui` dan `Cairkan Kas`.*

---

## 16.3 Kas Kantor (`/finance/kas-kantor`)

### Tujuan
Mencatat seluruh arus kas masuk (Debit/Penerimaan/Modal Awal) dan kas keluar (Kredit/Beban Pengeluaran Kantor) di kas besar perusahaan secara terstruktur dalam **8 kategori standar beban kantor**.

### Akses Menu
**Sidebar → Finance → Kas Kantor** (`/finance/kas-kantor`). *(Rute pengeluaran kantor kini terpusat langsung pada halaman ini).*

### Role yang Dapat Mengakses
- **Mengelola Transaksi Kas Kantor**: **SVP (`administrator`)** dan **Finance (`finance`)**.
- **Menghapus Baris Mutasi Kas Kantor**: Hanya **SVP (`administrator`)**.
- **Admin Operasional (`admin`)**: Bawaan terkunci (kecuali diaktifkan khusus oleh SVP melalui **Hak Akses**).

### Overview Halaman & Fungsi Elemen
- **3 Kartu Ringkasan Atas**: **Total Penerimaan (Debit)**, **Total Pengeluaran (Kredit)**, dan **Saldo Kas Kantor**.
- **Filter**: Filter status arus (**Debit** / **Kredit**), dropdown **Kategori**, **Penanggung jawab**, filter tanggal, dan kolom pencarian.
- **Tabel 9 Kolom**: **Tanggal**, **Status** (`Debit`/`Kredit`), **Kategori**, **Keterangan**, **Metode Pembayaran**, **Penanggung jawab**, **Debit (masuk)**, **Kredit (keluar)**, dan **Saldo**.
- **8 Kategori Beban & Kas Standar**:
  1. `Operasional Kantor & Utilitas`
  2. `Sewa & Pemeliharaan Gedung`
  3. `Gaji & Tunjangan Karyawan`
  4. `Perlengkapan & ATK Kantor`
  5. `Dana Talangan Samsat`
  6. `Bahan Bakar & Transportasi Kurir`
  7. `Konsumsi & Keperluan Harian`
  8. `Lain-lain / Biaya Tak Terduga`
  *(Ditambah kategori khusus modal/pemasukan seperti `MODAL_AWAL` sesuai daftar pilihan modal).*

### Cara Menggunakan
1. Buka **Finance → Kas Kantor**.
2. Klik **`+ Tambah`** untuk mencatat transaksi kas baru.
3. Lengkapi data pada form:
   - Pilih **Tanggal *** dan **Penanggung Jawab** dari daftar pegawai.
   - Pilih **Tipe Arus Kas *** (**`Debit (Masuk)`** atau **`Kredit (Keluar)`**).
   - Pilih **Kategori Kas *** sesuai kebutuhan.
   - Masukkan **Nominal Transaksi (Rp) *** (> Rp 0) dan **Keterangan ***.
   - Kaitkan **Order Terkait (Opsional)** bila relevan.
   - Pilih **Metode Pembayaran** asal/tujuan transaksi *(wajib dipilih kecuali kategori `MODAL_AWAL`)*.
4. Simpan transaksi. Klik ikon **Lihat Detail** pada baris kapan saja untuk melihat halaman **Detail Mutasi Kas**, atau gunakan ekspor **CSV / PDF**.

### Business Rules
- Penghapusan baris mutasi kas bersifat kritikal sehingga hanya dapat dilakukan oleh **SVP (`administrator`)** dengan menyertakan alasan minimal 10 karakter.
- Kategori non-operasional (seperti setoran modal atau dana titipan pass-through/refund pelanggan) dipisahkan secara otomatis oleh sistem akuntansi pada saat menghitung **Laba Rugi Bersih** agar beban operasional tidak tercampur.

### Relasi dengan Modul Lain
Terhubung dengan **Metode Pembayaran (Bab 17.3)**, **Data Karyawan (Bab 18.1)**, otomatis menerima entri **Kredit** saat **Cashback/Refund** dicairkan (Bab 16.7), serta menjadi salah satu sumber utama laporan **Laba Rugi (Bab 16.8)**.

### Screenshot Placeholder
![SS-025 — Finance: Kas Kantor](./assets/screenshots/SS-025-finance-kas-kantor.png)
*Gambar 16.3 — Halaman Kas Kantor (`SS-025`): Tabel mutasi kas operasional 8 kategori & pencatatan debit/kredit dengan metode pembayaran sintetis.*

---

## 16.4 Data Penjualan (`/finance/data-penjualan/:category`)

Submodul **Data Penjualan** merupakan buku induk transaksi penjualan per **8 kategori layanan**, terdiri dari **Tabel Rekap Penjualan**, **Formulir Tambah/Edit 3-Tab**, dan **Halaman Detail Transaksi**.

### 16.4.1 Tabel Utama Data Penjualan

#### Tujuan
Menampilkan, menyaring, mencetak, mengedit, mengekspor, serta mengelola seluruh catatan penjualan biro jasa secara rapi menurut kategori pengurusannya.

#### Akses Menu
**Sidebar → Finance → Data Penjualan** (`/finance/data-penjualan/:category`). Pada bagian header atas terdapat **Dropdown Kategori Layanan** untuk berpindah antar 8 kategori: *Perpanjangan 1 Tahun*, *Perpanjangan 5 Tahun*, *Mutasi Asal Samsat*, *Mutasi Antar Daerah*, *Balik Nama*, *Tarik Berkas*, *Duplikat STNK*, dan *Lainnya*. *(Catatan padanan istilah `NBC-03`: kategori **`Mutasi Asal Samsat`** di layar ini merujuk layanan **`Mutasi Antar Samsat`** pada modul Order, sedangkan **`Mutasi Antar Daerah`** merujuk **`Mutasi Luar Daerah`**).*

#### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Finance (`finance`)** *(Admin Operasional bila diberi akses oleh SVP)*.

#### Overview Halaman & Struktur 31 Kolom
- **4 Kartu KPI Bawah**: **Total Uang Masuk**, **Total Uang Keluar**, **Total Tagihan**, dan **Cashback Terpending**.
- **Tabel 31 Kolom Terstruktur** *(dilengkapi area scrollbar horizontal & vertikal besar serta **Pengaturan Tabel** untuk memilih/mengurutkan kolom & ukuran font **1x–3x**)*:
  1. *Identitas Transaksi*: `Nomor Order`, `No Invoice`, `Tanggal Masuk Berkas`.
  2. *Customer & Kendaraan*: `Nama Customer`, `Nama Pemilik (STNK/BPKB)`, `Plat No` (`Nomor Polisi`), `R4 / R2`.
  3. *Pengurusan & Wilayah*: `Jenis Pengurusan`, `Samsat Asal`, `Samsat Tujuan`.
  4. *Status*: `Status Pengerjaan`, `Status Pembayaran`.
  5. *Informasi Finansial*: `Skema Pembayaran`, `Total Tagihan Konsumen`, `Uang Masuk dari Konsumen`, `Sisa Tagihan`, `Metode Pembayaran Masuk`, `Tanggal Uang Masuk`, `Biaya Pokok Samsat`, `Metode Pembayaran Keluar`, `Tanggal Uang Keluar`, `Biaya Jasa`, `Biaya Antar Jemput`, `Biaya Lainnya`, `Profit`.
  6. *Dokumentasi & Catatan*: `Tanda Terima`, `Nomor Tanda Terima`, `Dokumen BPKB`, `Keterangan Dokumen BPKB`, `TTB BPKB`, `Keterangan`.
- **Aksi Baris**: **Detail (`Eye`)**, **Cetak Detail Order A4 (`Printer`)**, **Edit (`Pencil`)**, dan **Hapus (`Trash2`)**.

#### Cara Menggunakan
1. Pilih kategori pengurusan melalui **Dropdown `Data Penjualan - [Kategori]`** di header atas.
2. Gunakan tombol **Filter**, pencarian teks, atau **Pengaturan Tabel** untuk menyesuaikan kolom yang ingin fokus diperiksa.
3. Klik **`+ Tambah`** atau ikon **Edit** untuk membuka formulir 3-tab (`Bagian 16.4.2`).
4. Klik ikon **Detail** untuk memeriksa riwayat lengkap transaksi (`Bagian 16.4.3`), atau klik ikon **Print** untuk mencetak **Detail Order (A4 Portrait)**.
5. Jika perlu menghapus data transaksi secara permanen (untuk pembersihan data tidak valid), klik **Hapus**, tinjau rincian order, lalu ketik persis teks **`HAPUS DATA`** untuk mengaktifkan tombol **Hapus Permanen**.

#### Business Rules
- Transaksi yang dibatalkan kontribusinya otomatis bernilai `Rp 0` pada ringkasan `Total Uang Masuk`, `Total Uang Keluar`, dan `Total Tagihan` tabel.
- Rumus perhitungan footer **Uang Keluar** mencakup `Biaya Pokok Samsat + Biaya Lainnya` (tidak memasukkan Biaya Jasa dan Biaya Antar Jemput sebagai uang keluar).

#### Screenshot Placeholder
![SS-026 — Finance: Data Penjualan](./assets/screenshots/SS-026-finance-data-penjualan.png)
*Gambar 16.4 — Halaman Data Penjualan (`SS-026`): **①** Pemilih kategori 8 layanan pada header (`Perpanjangan 1 Tahun`, `Mutasi Asal Samsat`, `Mutasi Antar Daerah`, dll.) dan **②** Toolbar `+ Tambah`, `Filter`, `Pengaturan tabel`, serta kolom data penjualan.*

---

### 16.4.2 Formulir Tambah & Edit Data Penjualan

#### Tujuan
Mencatat transaksi penjualan baru secara langsung ke pembukuan (mendukung pengisian **banyak draft sekaligus** dalam satu sesi) atau memperbarui data transaksi yang sudah ada.

#### Akses Menu
Dari **Data Penjualan** (`/finance/data-penjualan/:kategori`), klik **`+ Tambah`** (membuka formulir *in-place* pada rute kategori terkait) atau ikon **Edit** pada salah satu baris (mode ubah). *(Pada lingkungan staging/demo, parameter query `?demoDrafts=1` pada rute kategori dapat digunakan untuk memuat pratinjau multi-draft secara otomatis).*

#### Overview 3-Tab Form
Formulir disusun ringkas ke dalam **3 Tab** tanpa pengisian manual Nomor Order (**Nomor Order dikelola otomatis secara internal oleh sistem**):

1. **Tab `1. Order, Kendaraan & Wilayah`**:
   - **A. Informasi Order**: `Tanggal Masuk Berkas *`, `Jenis Pengurusan *` *(terisi sesuai kategori atau dapat diketik khusus pada kategori `Lainnya`)*, `Status Pengerjaan *` (`Dalam Proses`, `Pending`, `Menunggu Arsip`, `Selesai`).
   - **B. Customer & Kendaraan**: `Nama Customer *`, `Pemilik STNK/BPKB` *(dengan centang `Sama dg Customer`)*, `No. HP / WhatsApp *`, `R4 / R2 *`, `Nomor Polisi *`, `Kepemilikan *`, `Metode Layanan` (`Antar Jemput` / `Datang Langsung`) beserta detail alamat 9 bagian bila antar-jemput.
   - **C. Wilayah Samsat**: `Samsat Asal *` dan `Samsat Tujuan` *(muncul otomatis untuk layanan Mutasi)*.
2. **Tab `2. Keuangan & Pembayaran`**:
   - **Penerimaan (Kas Masuk)**: `Tanggal Masuk *`, `Uang Masuk *` (Rp), `Skema Pembayaran` (`Bayar di Awal` / `Bayar di Akhir`), `Metode Penerimaan` (daftar metode aktif).
   - **Pengeluaran Samsat (Kas Keluar)**: `Tanggal Keluar *`, `Biaya Pokok Samsat *` (Rp), `Metode Pengeluaran`.
   - **Rincian Biaya Layanan**: `Biaya Jasa *`, `Biaya Antar Jemput`, `Biaya Lainnya`.
   - **Bar Ringkasan Horizontal (Real-Time)**: Memperlihatkan 6 angka langsung: **Total Tagihan**, **Uang Masuk**, **Sisa Tagihan**, **Kelebihan Bayar**, **Estimasi Profit**, dan **Status**.
3. **Tab `3. Dokumen & Catatan`**:
   - **Referensi Berkas & Catatan**: `No. Invoice`, `Status BPKB` (`Ada`, `Tidak Ada`, `Di Konsumen`, `Di Samsat`, `Di Leasing`), `No. TTB BPKB`, `Tanda Terima Berkas`, `Keterangan`.
   - **Lampiran Dokumen**: Area seret & unggah (*drag-and-drop*) terpisah untuk **Dokumen Masuk (`dokumenAwal`)** dan **Dokumen Akhir (`dokumenAkhir`)** dengan pratinjau, ubah nama label, dan hapus.

#### Cara Menggunakan
1. Pada mode Tambah, gunakan tombol **`+ Tambah Data`** di panel **Daftar Draft** bagian atas apabila ingin menyiapkan lebih dari satu transaksi sebelum menyimpan sekaligus; klik pil draft (misalnya `#1` atau `#2`) untuk berpindah antar draft. *(Indikator titik oranye pada pil draft menandakan draft tersebut masih memiliki kolom yang perlu dilengkapi, sedangkan titik biru menandakan siap).*
2. Lengkapi **Tab `1. Order, Kendaraan & Wilayah`**, lalu pindah ke **Tab `2. Keuangan & Pembayaran`** dan **Tab `3. Dokumen & Catatan`** (atau gunakan tombol **`← Sebelumnya`** / **`Berikutnya →`**).
3. Perhatikan bar ringkasan di bawah Tab 2 untuk memastikan **Total Tagihan**, **Sisa Tagihan**, dan **Status** sesuai.
4. Klik tombol **`Simpan Draft Aktif`** (untuk menyimpan draft yang sedang dibuka) atau **`Simpan Semua (N)`** pada mode multi-draft, periksa dialog **Konfirmasi Penyimpanan**, lalu konfirmasi. *(Jika ada kolom wajib kurang, dialog **Data Belum Lengkap** otomatis merinci kolom yang perlu diperbaiki).*

#### Business Rules
- Jika **Uang Masuk > 0**, wajib memilih **Metode Penerimaan** yang aktif. Jika **Biaya Pokok Samsat > 0**, wajib memilih **Metode Pengeluaran** yang aktif.
- Draft yang belum tersimpan dijaga oleh konfirmasi **Tinggalkan Halaman?** agar tidak hilang tidak sengaja saat berpindah menu.

#### Screenshot Placeholder
![SS-027 — Form Tambah/Edit Data Penjualan 3-Tab Multi-Draft](./assets/screenshots/SS-027-finance-form-tambah-edit-3tab.png)
*Gambar 16.5 — Formulir Tambah Data Penjualan Multi-Draft 3-Tab (`SS-027`): **①** Pill daftar draft (`#1` lengkap & `#2` penanda belum lengkap) beserta 3 tab pengisian, **②** Bilah ringkasan 6 metrik *real-time*, dan **③** Tombol `Simpan Draft Aktif` serta `Simpan Semua (2)`.*

---

### 16.4.3 Halaman Detail Penjualan

#### Tujuan
Memberikan tampilan satu halaman terpadu untuk memeriksa rincian order, saluran bank uang masuk dan keluar, faktur pembayaran, serta dokumen lampiran transaksi.

#### Akses Menu
Klik ikon **Detail (`Eye`)** pada baris di **Data Penjualan**.

#### Overview & Cara Menggunakan
1. **Seksi 1 — Informasi Order & Alamat**: Tinjau identitas order, alamat lengkap, lalu gunakan tombol **`Lacak Order`** (menuju posisi order di **Order Tracking**) atau tombol **`Ubah`** (membuka form edit).
2. **Seksi 2 — Saluran Kas & Tabel Faktur**: Periksa kartu **Saluran Uang Masuk** dan **Saluran Uang Keluar**, **Tabel Faktur Transaksi** (8 kolom), serta 6 kartu ringkasan angka finansial. Tombol **`Riwayat Audit`** tampil sesuai hak akses peran (tidak ditampilkan pada tampilan peran **Finance**, yang pada bar atas menampilkan tombol **`← Kembali`**).
3. **Seksi 3 — Dokumen Transaksi (`Masuk & Keluar`)**: Tinjau daftar berkas masuk (`INBOUND`), hasil (`OUTBOUND`), maupun bukti refund/cashback, dan klik pratinjau untuk melihat berkas ukuran penuh di layar.

#### Screenshot Placeholder
![SS-028 — Detail Data Penjualan](./assets/screenshots/SS-028-finance-detail-penjualan.png)
*Gambar 16.6 — Halaman Detail Data Penjualan (`SS-028`): **①** Saluran Uang Masuk & Keluar, **②** Tabel Rincian Keuangan 8 kolom, dan **③** Bilah 6 Kartu Ringkasan Keuangan (`TOTAL UANG MASUK` s.d. `STATUS PEMBAYARAN`, mendahului bagian `3. Dokumen Transaksi`).*

---

## 16.5 Belum & Kurang Bayar (`/finance/belum-bayar`)

### Tujuan
Memantau seluruh tagihan pelanggan yang berstatus **`Belum Bayar`** atau **`Kurang Bayar`**, mengirimkan penagihan cepat via WhatsApp, menerima pencatatan pelunasan resmi beserta bukti transfer, mencetak **Invoice A5** dan **Kwitansi A5**, serta melihat **Log Audit Void**.

### Akses Menu
**Sidebar → Finance → Belum & Kurang Bayar** (`/finance/belum-bayar`).

### Role yang Dapat Mengakses
- **Mengelola Penagihan & Memproses Pelunasan**: **SVP (`administrator`)** dan **Finance (`finance`)**.
- **Admin Operasional (`admin`)**: Melihat sesuai izin akses; proses pelunasan final dijalankan oleh Finance/SVP.
- **Melihat `Log Audit Void`**: Tersedia di toolbar halaman untuk **SVP (`administrator`)** dan **Finance (`finance`)** *(eksekusi pembatalan/`Void` tetap mengikuti kebijakan otorisasi masing-masing fitur)*.

### Overview Halaman & Fungsi Elemen
- **Toolbar Extra**: Tombol **`Filter`**, **`Pengaturan tabel`**, dan **`Log Audit Void`** (membuka modal catatan riwayat pembatalan dengan 2 tab: *Void Pembayaran Invoice* dan *Void Pencairan Cashback*).
- **2 Kartu Ringkasan** *(berada di bawah area container tabel)*: **Total Sisa Piutang Belum Lunas** dan **Jumlah Tagihan Aktif**.
- **Tabel 12 Kolom**: **Masuk Berkas**, **Nomor Order**, **Nomor Polisi**, **Nama Customer**, **Nomor Telepon** *(tautan `wa.me` dengan template pesan otomatis menyesuaikan estimasi sementara vs tagihan final)*, **Jenis Pengurusan**, **Total Tagihan**, **Uang Masuk dari Konsumen**, **Sisa Tagihan**, **Status Pembayaran** (filter: `Belum Bayar` / `Kurang Bayar`), **Status Pengerjaan**, **Alasan / Sumber**, dan **Aksi** (**`Bayar / Lunasi`** atau gembok **`Menunggu Biaya Final`**, **`Cetak`** Invoice A5, **`Detail`**).

### Cara Menggunakan
1. Buka **Finance → Belum & Kurang Bayar**.
2. Untuk mengingatkan pelanggan sebelum jatuh tempo, klik nomor telepon pada kolom **Nomor Telepon** untuk langsung membuka chat **WhatsApp** dengan pesan ringkasan sisa tagihan otomatis.
3. Untuk mencetak tagihan resmi sebelum pelunasan, klik **`Cetak`** (ikon printer) untuk membuka pratinjau **Invoice A5**, lalu pilih **`Cetak Faktur (A5)`** atau **`Kirim ke WhatsApp`**. *(Jika biaya order masih perkiraan awal, muncul watermark **`ESTIMASI SEMENTARA`** dan tombol cetak **`Cetak Estimasi (A5)`**)*.
4. Untuk mencatat pembayaran/pelunasan:
   - Pastikan tombol **`Bayar / Lunasi`** sudah terbuka *(tidak lagi berlabel `Menunggu Biaya Final`)*. Klik tombol tersebut.
   - Di sebelah kiri modal, periksa ringkasan tagihan dan riwayat pembayaran sebelumnya *(Anda juga dapat menekan tombol **Kwitansi** di samping riwayat pembayaran untuk mencetak **`Kwitansi A5`** resmi)*.
   - Di sebelah kanan modal, isi **Nominal Pembayaran *** (atau klik tautan cepat **`Lunasi Sisa`** untuk otomatis mengisi sisa tagihan pas), pilih **Tanggal Pembayaran ***, pilih **Metode / Kas Masuk *** dari metode aktif, dan unggah **Bukti Pembayaran / Struk Transfer *** (wajib, PDF/JPG/PNG/HEIC maks. **5 MB**).
   - Simpan pelunasan. Jika sisa menjadi `Rp 0`, status invoice berubah menjadi **`Lunas`** dan keluar dari daftar Belum & Kurang Bayar.

### Business Rules
- **Gembok Pelunasan (`Stage 5 + Stage 6`)**: Demi mencegah kesalahan tagih sebelum biaya riil Samsat ditetapkan, pelunasan di menu ini **terkunci hingga Order lolos Stage 5 (`Verifikasi Ulang` biaya final) dan disetujui SVP pada Stage 6 (`Supervisi`)** *(atau apabila order sudah berstatus Selesai/Arsip)*.
- **Bukti Pembayaran Wajib**: Setiap pencatatan pelunasan wajib melampirkan file bukti pembayaran atau struk transfer.
- Order yang sudah dibatalkan (`Dibatalkan`) ditolak dari penagihan.

### Relasi dengan Modul Lain
Menarik piutang dari **Buat Order** & **Data Penjualan**, menunggu konfirmasi dari **Order Tracking Stage 5 & 6**, memicu pembaruan ke **Profit**, **Laba Rugi**, dan **Notifikasi Tagihan**.

### Screenshot Placeholder
![SS-029 — Finance: Belum & Kurang Bayar](./assets/screenshots/SS-029-finance-belum-kurang-bayar-a5.png)
*Gambar 16.7 — Halaman Belum & Kurang Bayar (`SS-029`): **①** Toolbar `Filter`, `Pengaturan tabel`, dan `Log Audit Void`, serta **②** Kontras baris terkunci (`Menunggu Biaya Final`) vs siap pelunasan (`Bayar / Lunasi`) lengkap dengan aksi `Cetak` dan `Detail`.*

---

## 16.6 Profit Terpending (`/finance/profit-pending`)

### Tujuan
Menjaga ketelitian keuangan dengan memisahkan transaksi yang sudah menerima uang masuk dari konsumen, tetapi biayanya belum final atau berada dalam kondisi anomali (`Biaya Samsat > Total Tagihan`), sehingga dana titipan Samsat tidak keliru dianggap sebagai profit bersih yang siap dibagi.

### Akses Menu
**Sidebar → Finance → Profit Terpending** (`/finance/profit-pending`).

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Finance (`finance`)**.

### Overview Halaman & Fungsi Elemen
- **4 Kartu KPI Atas**: **Total Uang Masuk Terverifikasi**, **Dana Titipan Samsat (Pass-Through)**, **Selisih Kas Sementara**, dan **Total Estimasi Profit**.
- **Tabel 19 Kolom**: Menampilkan identitas order (`Tanggal Order`, `Nomor Order`, `Tanggal Uang Masuk`, `Nomor Polisi`, `Nama Customer`, `Jenis Pengurusan`), informasi saluran kas pencairan (`Metode Pencairan`, `Nama Bank`, `Nomor Rekening`, `Nama Pemilik Rekening`), komposisi dana (`Total Tagihan`, `Total Terbayar`, `Biaya Pokok Samsat`, `Uang Keluar Aktual`, `Selisih Kas Sementara`, `Estimasi Profit (Est.)`), serta `Status Pengerjaan`, `Invoice`, dan tombol **Aksi** (**`Lacak`** dan **`Detail`**).

### Cara Menggunakan
1. Buka **Finance → Profit Terpending** secara berkala (harian atau sebelum tutup buku).
2. Perhatikan perbedaan angka antara **Total Uang Masuk Terverifikasi** dan **Dana Titipan Samsat** agar tim tidak salah membaca saldo rekening.
3. Bila sebuah transaksi tertahan terlalu lama di antrean ini, klik tombol **`Lacak`** untuk langsung membuka order tersebut di **Order Tracking** dan memeriksa apakah masih tertahan di Stage 4 (Samsat), Stage 5 (Verifikasi Ulang), atau Stage 6 (Supervisi).
4. Setelah proses rekonsiliasi biaya dan penyelesaian order tuntas, transaksi otomatis keluar dari antrean tertahan ini dan diakui penuh pada **Profit** serta **Laba Rugi**.

### Relasi dengan Modul Lain
Memantau status antara **Order Tracking Stage 1–6** dan laporan **Laba Rugi (Bab 16.8)** (menjadi sumber angka opsi toggle *Profit Terpending*).

### Screenshot Placeholder
![SS-030 — Finance: Profit Terpending](./assets/screenshots/SS-030-finance-profit-terpending.png)
*Gambar 16.8 — Halaman Profit Terpending (`SS-030`): Daftar transaksi yang dananya ditahan hingga proses verifikasi biaya Samsat selesai (`ORD-1126-006`).*

---

## 16.7 Cashback Terpending (`/finance/cashback-pending`)

### Tujuan
Mengelola antrean pengembalian kelebihan bayar pelanggan (*overpayment*), pengembalian DP akibat **order dibatalkan (*customer refund*)**, maupun cashback transaksi, lengkap dengan pencairan bukti transfer, pencetakan **Voucher Refund A5**, pengarsipan riwayat, serta pembatalan (*Void*) khusus oleh SVP.

### Akses Menu
**Sidebar → Finance → Cashback Terpending** (`/finance/cashback-pending`).

### Role yang Dapat Mengakses
- **Mengelola Pencairan & Penyelesaian Cashback/Refund**: **SVP (`administrator`)** dan **Finance (`finance`)**.
- **Melakukan `Void` Pencairan Cashback**: **HANYA SVP (`administrator`)**.

### Overview Halaman & Fungsi Elemen
Terdapat **Toggle Mode Tampilan** di atas tabel untuk beralih antara:
1. **`Antrean Aktif`** (11 Kolom): `Masuk Berkas`, `Nomor Order`, `Nomor Polisi`, `Nama Customer`, `Nomor Telepon` *(link WA)*, `Jenis Pengurusan`, `Uang Masuk dari Konsumen`, `Total Tagihan`, `Kelebihan Bayar`, `Status` (`Pending`, `Dibayar`, `Menunggu Supervisi`), dan `Aksi` per status:
   - Jika **`Menunggu Supervisi`**: **`Cairkan`** *(nonaktif/terkunci dengan ikon gembok hingga Stage 5 + Stage 6 selesai)*, **`Detail`**, **`Edit`**.
   - Jika **`Pending`**: **`Cairkan`** *(aktif)*, **`Detail`**, **`Edit`**. *(Tombol `Selesai`, `Cetak` Voucher Refund A5, dan `Void` belum tampil pada status `Pending` maupun `Menunggu Supervisi`).*
   - Jika **`Dibayar`**: **`Selesai`** (arsipkan), **`Cetak`** (Voucher Refund A5), **`Void`** *(khusus SVP)*, **`Detail`**, **`Edit`**.
2. **`Riwayat Cashback (Arsip DB)`** (11 Kolom): Menyimpan seluruh riwayat pencairan yang telah diselesaikan (`No. Order / Invoice`, `Masuk Berkas`, `Tgl Dicairkan`, `Tgl Selesai`, `Nama Customer`, `Plat No.`, `Nominal`, `Petugas Selesai`, `Catatan`, `Status`, `Aksi`: **`Detail`**, **`Cetak`**).
- **3 Kartu Ringkasan** *(terletak di bawah area container tabel pada tampilan 1440×900)*: Menyesuaikan total antrean aktif vs total arsip riwayat sesuai tampilan yang dipilih.

### Cara Menggunakan
1. **Mencairkan Pengembalian Dana / Cashback (`Cairkan`)**:
   - Pastikan status tidak lagi terkunci (`Menunggu Supervisi`). Klik **`Cairkan`**.
   - Masukkan **Nominal yang Dicairkan *** (tidak boleh melebihi kelebihan bayar), pilih **Tanggal Kas Keluar *** *(tersedia centang `Hari Ini`)*, pilih **Metode Pembayaran Keluar *** , dan unggah **Bukti Transfer / Pencairan Dana *** (wajib, PDF/JPG/PNG/HEIC maks. **5 MB**).
   - Simpan pencairan. Status berubah menjadi **`Dibayar`** dan sistem otomatis mencatat **Kredit (Keluar)** pada **Kas Kantor**.
2. **Mencetak Voucher & Menyelesaikan Arsip (`Cetak` & `Selesai`)**:
   - Pada item berstatus **`Dibayar`**, klik **`Cetak`** untuk membuka **Voucher Refund A5** lengkap dengan 3 kolom tanda tangan (*Disetujui Oleh*, *Kasir Kas*, *Penerima Dana*).
   - Setelah bukti lengkap dan dana dikonfirmasi diterima penerima, klik **`Selesai`**, tambahkan **Catatan Penyelesaian (Opsional)**, lalu konfirmasi agar catatan dipindahkan ke **`Riwayat Cashback (Arsip DB)`**.
3. **Membatalkan Pencairan yang Salah (`Void` — Khusus SVP)**:
   - Jika transaksi berstatus **`Dibayar`** ternyata keliru, SVP mengklik **`Void`**, membaca ringkasan konsekuensi akuntansi, mengisi **Alasan Pembatalan / Void *** (minimal 10 karakter), dan mengonfirmasi. Sistem mengembalikan status item serta mencatat jejaknya di **Log Audit Void**.

### Business Rules
- **Aturan Gembok Order Normal vs Order Batal**:
  - Untuk order berjalan normal dengan kelebihan bayar/cashback, pencairan **`Cairkan`** menunggu persetujuan **Stage 5 + Stage 6** selesai.
  - Untuk **Order Dibatalkan** yang memiliki uang masuk (`DP > 0`), sistem **langsung membuka antrean pengembalian dana (*Customer Refund*)** tanpa menunggu Stage 5/6 agar hak uang pelanggan cepat dikembalikan.
- Setelah berstatus **`Dibayar`**, nominal kelebihan bayar dan status pada modal **Edit** dikunci agar tidak dimanipulasi.

### Relasi dengan Modul Lain
Terhubung dengan **Order Tracking (Stage 5/6 & Order Batal)**, **Kas Kantor** (mencatat pengeluaran kredit), **Laba Rugi**, serta **Log Audit Void**.

### Screenshot Placeholder
![SS-039 — Finance: Cashback Terpending](./assets/screenshots/SS-039-finance-cashback-terpending.png)
*Gambar 16.9 — Halaman Cashback Terpending (`SS-039`): **①** Toggle `Antrean Aktif` vs `Riwayat Cashback (Arsip DB)` dan **②** Status `Pending` (`Cairkan` aktif, termasuk refund order batal) vs `Menunggu Supervisi`.*

---

## 16.8 Laba Rugi (`/finance/laba-rugi`)

### Tujuan
Menyajikan laporan **Laba Rugi Bersih** perusahaan berdasarkan standar akuntansi internal SUN89 yang ketat—memisahkan pendapatan jasa murni, biaya pokok Samsat secara proporsional, dan beban operasional kantor maupun kurir, serta menyediakan **Drill-Down** interaktif untuk memeriksa transaksi di balik setiap angka.

### Akses Menu
**Sidebar → Finance → Laba Rugi** (`/finance/laba-rugi`).

### Role yang Dapat Mengakses
**SVP (`administrator`)** dan **Finance (`finance`)**.

### Overview Halaman & Fungsi Elemen
- **Pemilih Periode**: Preset cepat (**Hari Ini**, **Minggu Ini**, **Bulan Ini** [bawaan], **Bulan Lalu**, **Tahun Ini**, **Semua Data**) dan pemilih rentang kustom **Mulai** – **Selesai**.
- **Kartu Hero `LABA RUGI BERSIH`**: Menampilkan nilai laba/rugi akhir beserta lencana status (**Surplus Usaha** vs **Defisit Operasional**), periode aktif, basis akuntansi, komponen yang sedang diaktifkan, dan indikator bila ada tanggal transaksi yang dikecualikan.
- **3 Sakelar Komponen Tambahan (Bawaan: `OFF`)**:
  1. **`Profit Terpending`**: Menyimulasikan penambahan estimasi profit dari transaksi yang masih tertahan.
  2. **`Cashback Terpending`**: Menyimulasikan pengurangan potensi pengeluaran cashback/refund yang masih dalam antrean bayar.
  3. **`Tagihan Customer`**: Menyimulasikan penambahan porsi estimasi keuntungan dari sisa piutang tagihan pelanggan yang belum tertagih.
- **Tabel Rekapitulasi Finansial (Dengan Sel Klik Drill-Down)**:
  - Baris sumber: **Data Penjualan**, **Kas Kantor**, **Kas Messenger**, dan **TOTAL**.
  - Kolom metrik: **Uang Masuk**, **Uang Keluar**, **Profit Terpending**, **Cashback Terpending**, dan **Tagihan Customer** *(sel bertanda `—` menandakan metrik tidak berlaku untuk buku kas)*.
  - Setiap sel bernilai dapat diklik untuk membuka **Modal Drill-Down Transaksi**.
- **Tombol Ekspor**: **CSV** dan **PDF (A4 Landscape)**.

### Cara Menggunakan
1. Buka **Finance → Laba Rugi**.
2. Pilih preset periode laporan (misalnya **Bulan Ini** atau **Bulan Lalu**).
3. Baca **Laba Rugi Bersih** standar (dengan ke-3 sakelar dalam posisi **OFF** sebagai laporan realisasi konservatif).
4. Jika manajemen ingin melihat proyeksi termasuk dana tertahan/piutang, aktifkan salah satu atau seluruh dari **3 sakelar komponen tambahan** untuk melihat perubahan angka secara langsung.
5. Untuk memeriksa asal sebuah angka di tabel (misalnya pos **Uang Keluar Kas Kantor**), **klik langsung pada sel nominal tersebut** untuk membuka **Modal Drill-Down Transaksi** berisi daftar rincian transaksinya.
6. Klik ekspor **CSV** atau **PDF**; dokumen hasil ekspor akan otomatis mencantumkan status ke-3 sakelar (ON/OFF) pada periode laporan tersebut.

### Business Rules (Standar Perhitungan Akuntansi Laba Rugi)
- **Rumus Inti Realisasi**: `Pendapatan Jasa Bersih` (`Pemasukan Terakui - Biaya Pokok Samsat Terakui`) dikurangi `Total Beban Operasional` (`Pengeluaran Kas Kantor + Pengeluaran Kas Messenger + Cashback Terealisasi`).
- **Pembebanan Pokok Proporsional**: Jika pelanggan baru membayar sebagian (belum lunas), biaya pokok Samsat diakui secara proporsional sesuai persentase dana yang sudah masuk sehingga laba tidak terdistorsi.
- **Pengecualian Pos Non-Laba Rugi**: Setoran modal awal, mutasi titipan Samsat *pass-through*, pengembalian dana pembatalan pelanggan (*refund*), dan komisi yang sudah tercatat di cashback otomatis tidak dihitung ganda sebagai beban operasional.
- **Karantina Data Uji/Anomali**: Transaksi yang dibatalkan, di-void, atau memiliki anomali nilai tidak wajar otomatis dikeluarkan dari laporan resmi.

### Relasi dengan Modul Lain
Merangkum **Data Penjualan**, **Kas Kantor**, **Kas Messenger**, **Profit Terpending**, **Cashback Terpending**, dan **Belum & Kurang Bayar**.

### Screenshot Placeholder
![SS-031 — Finance: Laporan Laba Rugi & Drill-Down](./assets/screenshots/SS-031-finance-laba-rugi-drilldown.png)
*Gambar 16.10 — Halaman Laporan Laba Rugi (`SS-031`): **①** Kartu Hero `LABA RUGI BERSIH`, **②** Tabel Rekapitulasi Finansial dengan sel *drill-down* transaksi, dan **③** Tiga sakelar komponen pending (`OFF / Diabaikan`).*

---

## 16.9 Referensi Cepat Dokumen Cetak & Ekspor Finance

| Dokumen / Format | Sumber Menu Pemanggil | Ukuran Kertas & Orientasi | Ketentuan Khusus |
|---|---|---|---|
| **Invoice / Faktur (A5)** | Belum & Kurang Bayar (ikon Cetak) | **A5 Portrait** (`148 × 195 mm`) | Menampilkan watermark **`ESTIMASI SEMENTARA`** bila biaya final belum dikunci; dilengkapi tombol **`Kirim ke WhatsApp`**. |
| **Kwitansi Pembayaran (A5)** | Modal Pelunasan di Belum & Kurang Bayar | **A5** (`210 × 148 mm` fisik) | Menampilkan nilai *terbilang*, pratinjau bukti bayar, dan stempel **`LUNAS RESMI`** / **`DITERIMA SEBAGIAN`**. |
| **Voucher Refund (A5)** | Cashback Terpending (ikon Cetak pada `Dibayar`/`Selesai`) | **A5** (`210 × 148 mm` fisik) | Menampilkan pratinjau bukti transfer & 3 kolom tanda tangan (*Disetujui Oleh*, *Kasir Kas*, *Penerima Dana*). |
| **Detail Order (A4)** | Data Penjualan (ikon Cetak pada baris) | **A4 Portrait** | Mencetak profil lengkap order, biaya, dan status transaksi. |
| **Ekspor Tabel & Laporan (`CSV` / `PDF`)** | Seluruh tabel Finance (Data Penjualan, Profit, Kas, Laba Rugi, dll.) | **PDF**: Otomatis **A4 Landscape** jika kolom `>= 7`; **CSV**: UTF-8 BOM | Mengikuti filter, pencarian, urutan, dan kolom yang sedang ditampilkan pada layar (seluruh baris terfilter, bukan hanya halaman saat ini). |
