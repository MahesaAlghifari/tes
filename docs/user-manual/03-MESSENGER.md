# BAB 12, BAB 13, BAB 14 & BAB 15 — MODUL MESSENGER & KURIR LAPANGAN

Modul Messenger dalam sistem **Admin SUN89 Biro Jasa** memiliki **4 area antarmuka yang terpisah jelas** sesuai peran pengguna:
1. **Dashboard Messenger (Bab 12)**: Tampilan ringkasan beban tugas dan indikator kinerja pribadi kurir di lingkungan mobile.
2. **Messenger Workspace (Bab 13)**: Ruang kerja harian kurir untuk mengambil tugas, menjalankan antar/jemput, mengurus komponen di Samsat, dan mengajukan klaim biaya operasional.
3. **Messenger Task (Bab 14)**: Halaman pemantauan dan pengendalian penugasan kurir oleh Admin Operasional dan SVP di tampilan Desktop.
4. **Messenger History (Bab 15)**: Halaman arsip kinerja kurir, kronologi tugas selesai, dan audit realisasi biaya operasional kurir di tampilan Desktop.

---

# BAB 12 — Dashboard Messenger

> **Perbedaan Tegas Antar Modul**: **Dashboard Messenger** dikhususkan bagi peran **Messenger/Kurir (`messenger`)** sebagai papan kontrol ringkas kondisi beban tugas dan pencapaian kinerja pribadinya di lapangan. Halaman ini **berbeda** dengan:
> - **Dashboard Utama (Bab 8)**: Memuat metrik omzet, tren profit perusahaan, dan kalender kantor untuk SVP/Admin/Finance.
> - **Messenger Workspace (Bab 13)**: Area eksekusi operasional tempat kurir mengeklik tombol mulai, durasi komponen, dan formulir klaim.
> - **Messenger Task (Bab 14)**: Papan kontrol multi-kurir milik Admin/SVP di kantor.
> - **Messenger History (Bab 15)**: Arsip historis lengkap di Desktop.

### Tujuan Dashboard Messenger
Memberikan gambaran seketika kepada kurir lapangan mengenai:
- Jumlah tugas baru yang menanti konfirmasi maupun tugas aktif yang sedang menjadi tanggung jawabnya pada hari ini.
- Ringkasan pencapaian pekerjaan selesai, beban berjalan, dan total klaim biaya operasional yang sudah cair.
- Akses cepat menuju pembaruan data terkini (`Update`), profil petugas, serta pengaturan keamanan kata sandi akun kurir.

### Akses Menu
Diakses langsung pada rute `/messenger/dashboard` dengan mengetuk **ikon Grid Dashboard** di bar atas **Messenger Workspace**. Pada halaman ini tersedia juga tombol **`Buka Workspace Tugas`** dan **`Pengajuan Biaya`** untuk kembali ke area eksekusi lapangan. *(Sesuai keputusan bisnis final `NBC-01 — Option A`, **Dashboard Messenger** mengintegrasikan counter operasional dan ringkasan kinerja ini sebagai halaman tersendiri dan tidak digabung ke dalam **Messenger Workspace** maupun **Messenger Task**).*

### Role yang Dapat Mengakses
**Messenger/Kurir (`messenger`)** untuk data miliknya sendiri.

### Informasi yang Ditampilkan & KPI / Indikator

Pada lingkungan **Dashboard Messenger**, kurir melihat **2 kelompok indikator utama**:

#### A. Indikator Beban Tugas Real-Time (Header & Bar Indikator Tugas)
1. **Badge `Daftar Tugas`**: Menampilkan total hitungan tugas berstatus baru/penugasan khusus (**Menunggu Diterima**) serta tugas kolam terbuka yang menunggu diambil kurir.
2. **Badge `Antar/Jemput`**: Menampilkan jumlah seluruh tugas penjemputan berkas (**Jemput Dokumen**), pengambilan hasil (**Jemput Hasil Samsat**), dan pengiriman ke klien (**Pengantaran Dokumen**) yang sedang aktif dipegang oleh kurir tersebut.
3. **Badge `Proses Samsat`**: Menampilkan jumlah berkas order yang sedang aktif menjadi tanggung jawab kurir untuk diurus di kantor Samsat.

#### B. Kartu KPI Kinerja & Klaim Kurir (Ringkasan Kinerja Petugas)
1. **KPI `Tugas Selesai`**: Total keseluruhan pekerjaan lapangan (Jemput, Samsat, Jemput Hasil, Antar) yang telah berhasil dituntaskan oleh kurir bersangkutan.
2. **KPI `Tugas Aktif`**: Total tugas operasional yang saat ini masih aktif berjalan di tangan kurir tersebut dan perlu segera diselesaikan.
3. **KPI `Klaim Cair`**: Total nominal (dalam Rupiah) pengajuan biaya operasional lapangan kurir yang telah disetujui dan dicairkan ke kurir.
4. **Identitas & Wilayah Tugas**: Nama petugas, lencana **Petugas Lapangan**, **ID Karyawan** (`EMP-...`), dan **Wilayah Operasional** kurir.

### Fungsi Setiap Elemen pada Dashboard Messenger
- **Chip Identitas Petugas (Kanan Atas)**: Menampilkan nama panggilan kurir (`Kurir`) dan ID karyawan (`EMP-...`) serta akses menu profil/keluar sistem.
- **Ikon Grid Dashboard & Ikon Gir (Bar Atas)**: Ikon **Grid** membuka halaman `/messenger/dashboard`, sedangkan ikon **Gir** membuka menu pengaturan dan penggantian kata sandi akun kurir secara mandiri.
- **Tombol `Update`**: Menyegarkan seluruh tugas terbaru yang baru ditugaskan Admin tanpa perlu login ulang.
- **Kartu `BEBAN TUGAS REAL-TIME` (`Daftar Tugas`, `Antar/Jemput`, `Proses Samsat`)**: Menampilkan jumlah antrean aktif dan dapat diketuk langsung untuk membuka antrean terkait di Workspace.
- **Kartu KPI (`TUGAS SELESAI`, `TUGAS AKTIF`, `KLAIM CAIR`) & Tombol Aksi**: Indikator pencapaian pribadi dan realisasi penggantian uang jalan, dilengkapi pintasan **`Buka Workspace Tugas`** serta **`Pengajuan Biaya`**.
- **Indikator Angka pada 4 Menu Bawah (`Daftar Tugas`, `Antar/Jemput`, `Proses Samsat`, `Pengajuan Biaya`)**: Pintasan navigasi sekaligus penanda antrean aktif masing-masing jenis kerja.

### Cara Membaca Informasi pada Dashboard Messenger
1. **Saat Memulai Shift Pagi**: Ketuk tombol **`Update`**, lalu perhatikan angka pada indikator **`Daftar Tugas`** (baik melalui kartu **Beban Tugas Real-Time** maupun tab bawah). Jika angka `> 0`, segera buka untuk menerima penugasan dari Admin sebelum berangkat.
2. **Saat Menjalankan Rute**: Pantau keseimbangan angka pada **`Antar/Jemput`** dan **`Proses Samsat`** untuk memastikan tidak ada jadwal penjemputan atau pengurusan Samsat yang terlewat di hari yang sama.
3. **Di Akhir Hari / Minggu**: Ketuk **ikon Grid Dashboard** di bar atas (`/messenger/dashboard`) untuk mengecek kesesuaian jumlah **`TUGAS SELESAI`**, memastikan **`TUGAS AKTIF`** sudah kosong (atau progres tersimpan), serta memantau total **`KLAIM CAIR`** dari tim Finance.

### Hubungan Dashboard dengan Aktivitas Messenger Lainnya
- Setiap kali **Admin** menugaskan atau mengalihkan order lewat **Messenger Task (Bab 14)** atau **Order Tracking**, angka indikator **Daftar Tugas** di kurir langsung bertambah setelah sinkronisasi.
- Begitu kurir menyelesaikan tugas di **Antar/Jemput** atau **Proses Samsat**, angka **Tugas Aktif** berkurang dan **Tugas Selesai** bertambah.
- Ketika Finance mencairkan pengajuan biaya pada **Kas Messenger (Bab 16.2)**, angka **Klaim Cair** otomatis bertambah.

### Screenshot Placeholder
![SS-038 — Dashboard Messenger Mobile](./assets/screenshots/SS-038-dashboard-messenger.png)
*Gambar 12.1 — Dashboard Messenger pada tampilan mobile (`SS-038`): **①** Tombol `Update`, Grid Dashboard & Profil Kurir, **②** 3 Counter `BEBAN TUGAS REAL-TIME` (`Daftar Tugas`, `Antar/Jemput`, `Proses Samsat`), dan **③** 3 KPI `RINGKASAN KINERJA & KLAIM PRIBADI` (`Tugas Selesai`, `Tugas Aktif`, `Klaim Cair`) serta akses ke Workspace.*

---

# BAB 13 — Messenger Workspace (`/messenger/workspace`)

**Messenger Workspace** adalah ruang kerja mobile-first (*360px–430px*) bagi **Messenger/Kurir (`messenger`)** untuk mengeksekusi seluruh aktivitas lapangan sehari-hari. Workspace ini terbagi ke dalam **4 tab utama di navigasi bawah (*Sticky Bottom Navigation*)**: **Daftar Tugas**, **Antar/Jemput**, **Proses Samsat**, dan **Pengajuan Biaya**. *(Navigasi bawah otomatis tersembunyi saat kurir membuka halaman detail penuh agar layar kerja lebih lega).*

---

## 13.1 Tab 1: Daftar Tugas

### Tujuan
Menampilkan penugasan baru yang dikirimkan khusus oleh Admin kepada kurir maupun tugas yang tersedia di kolam tugas (*task pool*), agar kurir dapat memeriksa lokasi serta syarat berkas sebelum menerima atau menolak tugas tersebut.

### Akses Menu
**Messenger Workspace → Tab Bawah `Daftar Tugas`**.

### Role yang Dapat Mengakses
**Messenger/Kurir (`messenger`)** *(Admin & SVP juga dapat mengakses rute workspace bila dibutuhkan untuk peninjauan)*.

### Overview Halaman & Fungsi Elemen
- **Chip Filter Jenis Tugas**: **Semua (N)**, **Jemput (N)** *(mencakup Jemput Dokumen & Jemput Hasil Samsat)*, **Samsat (N)**, dan **Antar (N)**.
- **Bagian Penugasan Khusus**: Kartu beraksen kuning/amber bertuliskan **"Ditugaskan khusus untuk Anda oleh Admin"** untuk tugas yang menunjuk langsung ID karyawan Anda.
- **Bagian Kolam Tugas Terbuka (*Task Pool*)**: Daftar tugas yang belum ditugaskan ke kurir manapun dan siap diklaim oleh kurir yang berada di rute terdekat.
- **Tombol Kartu `Lihat Tugas & Persyaratan`**: Membuka modal detail tugas berisi data pelanggan, tombol **Hubungi** (telepon langsung), **Lokasi Tugas** & tautan **Buka Google Maps**, daftar **Berkas / Dokumen Persyaratan** (berlencana `Wajib` / `Opsional`), **Catatan Order**, **Tanggal Jadwal**, dan **Batas Waktu**.
- **Tombol Aksi Modal**:
  - **`Terima Tugas Ini`** (untuk penugasan khusus) atau **`Ambil Tugas Ini`** (untuk kolam terbuka).
  - **`Tolak Tugas`** (khusus penugasan bertanda *Menunggu Diterima*): Membuka modal **Tolak Tugas Khusus** dan mengembalikan tugas ke Admin agar dapat dialihkan.

### Cara Menggunakan
1. Ketuk tab **Daftar Tugas**, lalu saring menggunakan chip **Jemput**, **Samsat**, atau **Antar** bila daftar cukup panjang.
2. Ketuk **Lihat Tugas & Persyaratan** pada kartu tugas untuk memeriksa lokasi melalui **Buka Google Maps** serta dokumen apa saja yang harus diminta dari pelanggan.
3. Jika siap menjalankan tugas:
   - Ketuk **Terima Tugas Ini** (atau **Ambil Tugas Ini**).
   - Sistem langsung memindahkan tugas tersebut ke tab **Proses Samsat** (jika jenisnya *Proses Samsat*) atau ke tab **Antar/Jemput** (jika *Jemput/Antar*).
4. Jika berhalangan pada tugas penugasan khusus:
   - Ketuk **Tolak Tugas** lalu klik **Konfirmasi Tolak** agar Admin segera menunjuk kurir lain.

### Business Rules
- **Model Penugasan Hybrid (`NBC-02 — Approved Final`)**: Sistem mendukung **Direct Assignment** (*Penugasan Khusus* dari Admin melalui **Order Tracking** / **Messenger Task**) sekaligus **Self-Claim Task Pool** (*Kolam Tugas Terbuka*).
- Tugas pada **Kolam Tugas Terbuka** bersifat siapa cepat dia dapat; bila kurir lain sudah terlebih dahulu mengklaimnya, sistem menolak pengambilan ganda dan tugas hilang dari daftar tersedia. Admin tetap berwenang mengalihkan (**`Alihkan`**) atau mengambil alih (**`Ambil Alih`**) tugas melalui **Messenger Task**.

### Screenshot Placeholder
![SS-017 — Messenger Workspace Mobile: Daftar Tugas (Hybrid)](./assets/screenshots/SS-017-messenger-workspace-daftar-tugas.png)
*Gambar 13.1 — Messenger Workspace Tab `Daftar Tugas` dalam mode mobile (`SS-017`): **①** Tugas penugasan langsung (`Direct Assignment`), **②** Kolam tugas terbuka (`Open Pool`), dan **③** Bar navigasi 4 tab di bagian bawah layar.*

---

## 13.2 Tab 2: Antar/Jemput

### Tujuan
Mengelola seluruh pekerjaan kurir terkait perpindahan fisik dokumen: **Jemput Dokumen** (dari klien ke kantor), **Jemput Hasil Samsat** (dari loket Samsat kembali ke kantor), dan **Pengantaran Dokumen** (dari kantor ke klien).

### Akses Menu
**Messenger Workspace → Tab Bawah `Antar/Jemput`**.

### Role yang Dapat Mengakses
**Messenger/Kurir (`messenger`)**.

### Overview Halaman & Fungsi Elemen
- **Chip Filter**: **Semua**, **Jemput Dokumen**, **Jemput Hasil**, dan **Pengantaran Dokumen**.
- **Kartu Tugas**: Menampilkan nama pelanggan, nomor polisi, alamat tujuan, lencana prioritas (**URGENT**, **PENTING**), pemberitahuan bila tugas dialihkan dari kurir lain (`Dialihkan dari ...`), tautan cepat **Hubungi** (`Telp`) dan **Peta** (Google Maps eksternal), serta tombol aksi utama sesuai status:
  - **`Mulai Jemput`** / **`Mulai Jemput Hasil`** / **`Mulai Antar`**: Mengubah status menjadi sedang dikerjakan saat kurir mulai berangkat.
  - **`Lanjutkan`**: Membuka halaman atau modal kerja untuk tugas yang sedang berlangsung.
  - **`Lihat`**: Meninjau rincian tugas yang berstatus selesai atau menunggu.

### Cara Menggunakan (Sesuai 3 Jenis Tugas Antar/Jemput)

#### A. Tugas `Jemput Dokumen` (Order Stage 2)
1. Pada kartu tugas, ketuk **Mulai Jemput** saat berangkat menuju lokasi pelanggan *(gunakan ikon **Peta** atau **Telepon**/**WhatsApp** di detail jika perlu menghubungi pelanggan)*.
2. Setibanya di lokasi, ketuk **Lanjutkan** untuk melihat modal detail:
   - Periksa instruksi **Catatan Penjemputan** dari Admin dan daftar syarat berkas (**Wajib** / **Opsional**) yang harus diterima dari pelanggan.
   - Jika berkas fisik berhasil diterima lengkap, ketuk **Selesaikan Jemput Dokumen**.
   - Jika tidak jadi mengambil dan ingin melepas penugasan kembali ke pool, ketuk **Batalkan** → **Ya, Batalkan Penugasan**.

#### B. Tugas `Jemput Hasil Samsat` (Order Stage 4 Lanjutan — Halaman Penuh)
1. Saat hasil dari Samsat siap dibawa ke kantor, ketuk kartu **`Jemput Hasil Samsat`** untuk membuka tampilan layar penuh (navigasi bawah otomatis tersembunyi).
2. Periksa **Informasi Klien & Kendaraan**, **Lokasi Samsat**, dan **Waktu Pelaksanaan Tugas**.
3. Pilih salah satu dari 2 tombol utama di bar bawah layar:
   - Ketuk **Dokumen Diserahkan ke Kantor** → **Ya, Dokumen Sudah Diserahkan** begitu berkas hasil Samsat Anda serahkan langsung ke Admin di kantor.
   - Ketuk **Kendala** → **Ya, Laporkan Kendala** apabila penyerahan hasil terhambat di lapangan. *(Selama status `Terkendala`, tombol selesai terkunci hingga Admin memulihkannya di **Order Tracking**).*

#### C. Tugas `Pengantaran Dokumen` (Order Stage 7)
1. Ketuk **Mulai Antar** pada kartu pengantaran saat berangkat mengantar dokumen selesai ke pelanggan.
2. Buka Google Maps lewat tautan **Buka Google Maps Pengantaran** pada detail alamat pengembalian.
3. Setelah dokumen diserahkan ke penerima di alamat tujuan, ketuk **Selesaikan Pengantaran (Stage 8)**.
4. Jika pengiriman tertunda (misalnya penerima tidak di tempat atau alamat perlu konfirmasi), ketuk **Kendala**, pilih alasan menunggu terstruktur pada kotak **Alasan Menunggu**, lalu ketuk **Simpan Status Menunggu**.

### Business Rules
- Alamat **Google Maps** pada workspace bekerja sebagai tautan arah navigasi eksternal; aplikasi tidak melakukan pelacakan koordinat GPS langsung.
- Setelah kurir menyelesaikan **Jemput Dokumen** maupun **Pengantaran Dokumen**, Admin di kantor tetap menindaklanjuti perpindahan tahap di **Order Tracking** (Stage 2→3 dan Stage 7→8).

### Screenshot Placeholder
![SS-018 — Messenger Workspace Mobile: Antar/Jemput Dokumen](./assets/screenshots/SS-018-messenger-workspace-antar-jemput.png)
*Gambar 13.2 — Messenger Workspace Tab `Antar/Jemput` (`SS-018`): Daftar tugas penjemputan dan pengantaran dokumen beserta tombol aksi kontak, peta navigasi, dan lanjutan proses.*

---

## 13.3 Tab 3: Proses Samsat

### Tujuan
Memandu kurir selama mengurus dokumen kendaraan di kantor Samsat—mulai dari membuka gerbang pekerjaan, mencatat estimasi durasi tiap komponen (seperti Mutasi Keluar, Mutasi Masuk, PKB, Pengesahan), menyesuaikan biaya aktual lapangan jika terjadi selisih, hingga menyelesaikan proses Samsat.

### Akses Menu
**Messenger Workspace → Tab Bawah `Proses Samsat`**.

### Role yang Dapat Mengakses
**Messenger/Kurir (`messenger`)**.

### Overview Halaman
Terdiri dari **Daftar Order Samsat** (memperlihatkan progress bar jumlah komponen selesai, lokasi Samsat, dan tombol **Kelola Proses Samsat**) serta **Halaman Detail Proses Samsat** dengan bagian:
- **Gerbang Awal (`Mulai Proses Samsat`)**: Sebelum tombol ini ditekan, komponen tampil terkunci berlabel `Menunggu Mulai Samsat`.
- **Kelompok Komponen**: Terbagi menjadi `Tahap Mutasi Keluar`, `Tahap Mutasi Masuk`, `Komponen Pokok Samsat`, dan `Komponen Tambahan`.
- **Tombol `Tambah Komponen Baru`**: Modal bertab `Mutasi Masuk`, `Mutasi Keluar`, dan `+ Kustom` untuk menambahkan item biaya/komponen yang memang muncul di loket Samsat.
- **Sticky Bottom Bar**: Tombol **`Simpan Progres`** (dengan pilihan tetap pegang tugas atau kembalikan ke tim) dan **`Proses Selesai`**.

### Cara Menggunakan
1. Ketuk tab **Proses Samsat**, lalu ketuk **Kelola Proses Samsat** pada order yang telah Anda terima di **Daftar Tugas**.
2. Saat sudah siap menangani loket, ketuk tombol utama **`Mulai Proses Samsat`** agar seluruh kontrol komponen aktif terbuka.
3. Untuk setiap komponen pengurusan:
   - Ketuk **Mulai Proses**, lalu pilih **Estimasi Durasi Pengerjaan** (`Segera < 30 Menit`, `1 Jam`, `2 Jam`, `4 Jam`, `8 Jam`, `12 Jam`, `24 Jam`, `2 Hari`, `3 Hari`, atau `+ Kustom (Hari)` 1–365 hari).
   - Jika harga resmi di loket Samsat berbeda dengan estimasi, ketuk **Ubah Biaya** untuk memasukkan nominal biaya aktual yang sebenarnya.
   - Jika terdapat biaya/komponen tambahan di loket Samsat yang belum ada di daftar, ketuk **Tambah Komponen Baru** dan pilih dari tab `Mutasi Masuk`, `Mutasi Keluar`, atau buat di `+ Kustom`.
   - Jika suatu komponen sudah berstatus menunggu dengan kendala, ketuk **Ubah** untuk memperbarui alasan terstruktur (`Samsat tutup`, `Menunggu dokumen`, `Menunggu approval`, `Proses tertunda`, `Lainnya`).
   - Ketuk **Selesai** setelah komponen tersebut beres di loket Samsat.
4. **Menyimpan Progres atau Mengembalikan Tugas**:
   - Ketuk **`Simpan Progres`** di bawah layar lalu pilih **Tetap Pegang Tugas Ini** bila proses dilanjutkan besok, atau **Serahkan ke Tim (Kembalikan ke Daftar Tugas)** → **Simpan & Kembalikan ke Pool** bila harus diteruskan oleh rekan kurir lain (progres komponen yang sudah dikerjakan tetap aman tersimpan).
5. **Menyelesaikan Seluruh Proses Samsat**:
   - Setelah seluruh komponen berstatus selesai, tombol **`Proses Selesai`** menjadi aktif. Ketuk tombol tersebut, lalu pada dialog konfirmasi pilih siapa yang akan membawa dokumen hasil kembali ke kantor:
     - **`Saya Bawa ke Kantor`**: Otomatis mengklaim tugas **`Jemput Hasil Samsat`** untuk Anda selesaikan penyerahannya ke kantor.
     - **`Biarkan di Kolam Tugas (Kurir Lain)`**: Melepaskan tugas pengambilan hasil agar dapat ditugaskan Admin kepada kurir lain.

### Business Rules
- Kurir **tidak dapat menekan `Proses Selesai`** sebelum seluruh komponen dalam daftar order tersebut ditandai `Selesai`.
- Untuk menjaga konsistensi pencatatan operasional, keterangan penundaan/status komponen kurir dipilih dari alasan standar terstruktur.

### Screenshot Placeholder
![SS-019 — Messenger Workspace Mobile: Detail Proses Samsat](./assets/screenshots/SS-019-messenger-workspace-proses-samsat.png)
*Gambar 13.3 — Messenger Workspace Tab `Proses Samsat` (`SS-019`): **①** Progress bar penyelesaian komponen loket, **②** Kontrol `Ubah Biaya` & `Mulai Proses` per komponen, dan **③** Sticky bar `Simpan Progres` serta `Proses Selesai`.*

---

## 13.4 Tab 4: Pengajuan Biaya (Reimbursement Operasional)

### Tujuan
Menyediakan sarana pengajuan klaim penggantian uang pengeluaran operasional lapangan (seperti bensin, parkir, tol, transportasi) oleh kurir kepada tim Finance beserta bukti foto struk.

### Akses Menu
**Messenger Workspace → Tab Bawah `Pengajuan Biaya`**.

### Role yang Dapat Mengakses
- **Mengajukan Klaim & Memantau Status**: **Messenger/Kurir (`messenger`)**. *(Persetujuan & pencairan klaim dilakukan oleh Admin/Finance/SVP pada menu **Finance → Kas Messenger**).*

### Overview Halaman & Fungsi Elemen
- **4 Kartu KPI Atas**: **Total Diajukan**, **Menunggu Review**, **Disetujui**, dan **Telah Dibayar**.
- **Pill Filter Status**: **Semua**, **Diajukan**, **Disetujui**, **Dibayar**, dan **Ditolak**.
- **Tombol `+ Ajukan Biaya Operasional`**: Membuka formulir pengajuan baru.
- **Daftar Riwayat Klaim Kurir**: Menampilkan kartu/baris setiap klaim milik kurir bersangkutan, lengkap dengan nominal yang disetujui, catatan Finance (jika ada penyesuaian atau penolakan), serta ikon pratinjau **Foto Struk**.

### Cara Menggunakan
1. Buka tab **Pengajuan Biaya** pada navigasi bawah.
2. Ketuk tombol **Ajukan Biaya Operasional**.
3. Isi formulir pengajuan dengan lengkap:
   - Pilih **Kategori Biaya**: **Bensin**, **Parkir**, **Tol**, **Transportasi**, atau **Biaya Operasional Lainnya**.
   - Masukkan **Nominal (Rupiah)** yang dikeluarkan.
   - Tentukan **Tanggal Pengeluaran**.
   - Pilih **Order Terkait (Opsional)** jika pengeluaran berkaitan dengan pengurusan berkas tertentu.
   - Tulis **Catatan / Keterangan** rincian pemakaian.
   - Unggah **Foto Struk / Kuitansi (Opsional)** melalui pemilih gambar atau kamera ponsel.
4. Kirim pengajuan dan pantau perubahan statusnya melalui pill filter hingga berstatus **Disetujui** dan **Dibayar**.

### Input dan Data

| Kolom Input | Wajib? | Aturan & Format Input |
|---|---|---|
| **Kategori Biaya** | Ya | `Bensin`, `Parkir`, `Tol`, `Transportasi`, `Biaya Operasional Lainnya` |
| **Nominal (Rupiah)** | Ya | Angka Rupiah lebih besar dari `Rp 0` |
| **Tanggal Pengeluaran** | Ya | Format tanggal kalender |
| **Order Terkait** | Tidak | Daftar order yang ditugaskan kepada kurir |
| **Catatan / Keterangan** | Tidak | Penjelasan singkat rute atau keperluan |
| **Foto Struk / Kuitansi** | Tidak *(Sangat Dianjurkan)* | File gambar struk/kuitansi (`image/*`) |

### Hasil & Business Rules
- Pengajuan berstatus awal **`Diajukan`** → ditinjau Finance/Admin (**`Disetujui`** penuh/parsial atau **`Ditolak`**) → dicairkan oleh Finance/Admin (**`Dibayar`**).
- **Pemisahan Akuntansi Ketat**: Menu ini **hanya** untuk biaya operasional harian kurir. Segala bentuk pembayaran pajak kendaraan, PNBP, PKB, SWDKLLJ, STNK, BPKB, atau biaya resmi mutasi Samsat **dilarang** diajukan melalui reimbursement (harus dicatat pada komponen Samsat order agar masuk ke **Stage 5** dan **Data Penjualan**).

### Screenshot Placeholder
![SS-020 — Messenger Workspace Mobile: Pengajuan Biaya Operasional](./assets/screenshots/SS-020-messenger-workspace-pengajuan-biaya.png)
*Gambar 13.4 — Messenger Workspace Tab `Pengajuan Biaya` (`SS-020`): Tombol `+ Ajukan Biaya`, 4 kartu ringkasan status reimbursement, filter status, dan kartu riwayat klaim kurir.*

---

# BAB 14 — Messenger Task (`/messenger/tasks`)

## 14.1 Monitoring, Penugasan, Pengalihan & Ambil Alih Tugas Lapangan

### Tujuan
Menjadi pusat komando bagi **Admin Operasional** dan **SVP** di kantor untuk memantau seluruh tugas lapangan yang sedang aktif pada setiap order, menugaskan kurir baru, mengalihkan tugas antar kurir bila terjadi kendala jadwal, serta mengambil alih penyelesaian tugas dalam situasi darurat.

### Akses Menu
**Sidebar → Messenger → Messenger Task** (`/messenger/tasks`).

### Role yang Dapat Mengakses
- **Mengelola Penugasan, Alih & Ambil Alih**: **SVP (`administrator`)** dan **Admin Operasional (`admin`)**.
- **Finance (`finance`) & Messenger (`messenger`)**: Tidak mengakses halaman monitoring ini di Desktop.

### Overview Halaman & Fungsi Elemen
- **4 Kartu KPI Atas**: **Belum Diambil**, **Dalam Proses**, **Selesai Lapangan**, dan **Pending / Menunggu**.
- **Panel Filter & Pencarian**: Kotak cari (order, nopol, customer), **Filter Penugasan** (*Semua Penugasan*, *Belum Ditugaskan*, *Sudah Ditugaskan*), **Filter Messenger** (berdasarkan kurir), **Filter Jenis Tugas** (*Jemput Dokumen*, *Proses Samsat*, *Pengantaran Dokumen*), dan **Filter Status** (*Belum Diambil*, *Dalam Proses*, *Selesai*, *Pending*, *Dibatalkan*).
- **Tautan Cepat**: Tombol **`Portal Messenger History & Biaya`** di kanan atas untuk berpindah ke halaman riwayat dan audit kurir (`/messenger/history`).
- **4 Tombol Aksi per Baris Tugas**:
  1. **Lihat Detail** (ikon mata): Membuka rincian tugas lengkap dan catatan lapangan.
  2. **`Tugaskan`** (tampil bila tugas belum memiliki kurir): Memilih kurir aktif (`MESSENGER`) dan tanggal tugas operasional.
  3. **`Alihkan`** (tampil bila tugas aktif sedang dipegang kurir tertentu): Membuka modal **Alihkan Tugas Kurir Resmi (Reassign)** untuk memindahkan tugas kepada kurir pengganti yang aktif.
  4. **`Ambil Alih`**: Membuka modal **Ambil Alih Tugas Messenger** guna menuntaskan langsung tugas lapangan oleh Admin/SVP dari kantor apabila kurir berhalangan atau kondisi mendesak.

### Cara Menggunakan
**A. Menugaskan Kurir Baru (`Tugaskan`):**
1. Buka **Messenger → Messenger Task**, filter **Belum Ditugaskan**.
2. Klik **Tugaskan** pada baris tugas terkait.
3. Pilih **Messenger** yang tersedia dan **Tanggal Tugas Operasional**, lalu simpan. Tugas langsung dikirim ke **Daftar Tugas** di **Messenger Workspace** kurir terpilih berstatus `Menunggu Diterima`.

**B. Mengalihkan Tugas (`Alihkan`):**
1. Klik **Alihkan** pada baris tugas yang perlu dipindahkan kurirnya.
2. Pilih kurir pengganti yang berstatus **Aktif**, lalu konfirmasi. Tugas otomatis berpindah ke kurir baru dan mencatat riwayat pengalihan (`Dialihkan dari ...`).

**C. Mengambil Alih Penyelesaian Tugas (`Ambil Alih`):**
1. Klik **Ambil Alih** pada tugas aktif yang mendesak untuk diselesaikan dari kantor.
2. Lengkapi form sesuai jenis tugas pada modal yang muncul:
   - **Kasus 1 (`Jemput Dokumen`)**: Konfirmasi berkas diterima — tugas selesai dan order langsung maju dari **Stage 2 → Stage 3**.
   - **Kasus 2 (`Proses Samsat`)**: Centang komponen **Mutasi Keluar** & **Mutasi Masuk** yang dikerjakan, sesuaikan nominal biaya aktual masing-masing, tambah biaya lainnya bila ada melalui **`+ Tambah Biaya Lainnya`**, isi **Catatan Pelaksanaan di Kantor Samsat**, lalu konfirmasi selesaikan.
   - **Kasus 3 (`Jemput Hasil Samsat`)**: Konfirmasi hasil Samsat diterima di kantor.
   - **Kasus 4 (`Pengantaran Dokumen`)**: Isi **Nama Penerima * ** dan **Hubungan dengan Pemilik** (`Pemilik Langsung`, `Pasangan (Suami/Istri)`, `Keluarga Serumah`, `Karyawan / Rekan Kerja`, `Security / Penerima Titipan`, `Lainnya`), lalu konfirmasi — order langsung maju dari **Stage 7 → Stage 8**.

### Relasi dengan Modul Lain
Terintegrasi dua arah secara langsung dengan **Order Tracking (Stage 2, 4, 7)**, **Messenger Workspace**, **Messenger History**, serta **Data Karyawan** (daftar kurir aktif).

### Screenshot Placeholder
![SS-021 — Messenger Task Monitoring & Penugasan Admin](./assets/screenshots/SS-021-messenger-task-admin.png)
*Gambar 14.1 — Halaman Messenger Task (`SS-021`): **①** Kartu KPI status tugas lapangan & tautan `Portal Messenger History & Biaya`, **②** Panel pencarian dan filter multi-kriteria, serta **③** Tabel monitoring seluruh tugas lapangan.*

---

# BAB 15 — Messenger History (`/messenger/history`)

## 15.1 Direktori Kurir, Kinerja Tugas & Audit Pengajuan Biaya

### Tujuan
Menyediakan laporan lengkap mengenai seluruh tugas yang telah diselesaikan oleh setiap kurir lapangan maupun aktor pengambil alih (*takeover*), beserta rincian kronologi proses, bukti lampiran, dan status pencairan pengajuan biaya operasional kurir.

### Akses Menu
**Sidebar → Messenger → Messenger History** (`/messenger/history`).

### Role yang Dapat Mengakses
- **SVP (`administrator`)** dan **Admin Operasional (`admin`)**: Melihat direktori dan riwayat seluruh kurir.
- **Finance (`finance`)**: Dapat membuka dan meninjau riwayat seluruh kurir secara baca-saja untuk kebutuhan rekonsiliasi biaya.
- *(Data riwayat kurir pada akun `messenger` bersifat terisolasi hanya untuk catatan miliknya sendiri melalui Dashboard/Workspace).*

### Overview Halaman & Fungsi Elemen
Halaman memiliki **2 tingkat tampilan**:
1. **Tampilan 1 — Direktori Messenger**:
   - Filter pencarian (nama, ID karyawan, nomor HP), filter status (*Semua Messenger*, *Hanya yang Memiliki Tugas Selesai*, *Status Karyawan Aktif*), serta filter rentang tanggal **Dari** dan **Sampai**.
   - Kartu per kurir (termasuk aktor non-messenger yang pernah melakukan *Ambil Alih*) menampilkan KPI ringkas: **Tugas Selesai**, **Biaya Disetujui/Dibayar**, **Terakhir Selesai**, dan tombol **`Buka Riwayat Tugas`**.
2. **Tampilan 2 — Riwayat Detail Satu Kurir**:
   - **6 Kartu KPI Atas**: **Tugas Selesai (All-Time)**, **Tugas Terfilter**, **Total Diajukan**, **Total Disetujui**, **Total Direalisasikan**, dan **Menunggu Approval**.
   - **Catatan Pemisahan Akuntansi (*Disclaimer*)**: Menegaskan bahwa nilai biaya di halaman ini murni pengajuan operasional kurir (*reimbursement*), terpisah dari biaya pajak/Samsat order.
   - **Tabel Tugas Selesai**: Klik tombol **`Detail`** pada baris order untuk membuka modal **`Detail Tugas: [Nomor Order]`** dengan **4 Sub-Tab**:
     1. **Informasi Pekerjaan**: Rincian order, nopol, lokasi, dan kurir pelaksana.
     2. **Timeline Proses**: Rekam waktu mulai hingga selesai di lapangan.
     3. **Bukti & Lampiran**: Pratinjau dokumen atau bukti foto lapangan.
     4. **Pengajuan Biaya**: 6 kartu ringkasan dan tabel klaim operasional terkait tugas tersebut yang dapat diklik untuk memeriksa detail klaim serta foto struknya.

### Cara Menggunakan
1. Buka **Messenger → Messenger History**.
2. Gunakan kolom pencarian atau tentukan periode tanggal **Dari** dan **Sampai** untuk menyaring direktori kurir.
3. Klik **Buka Riwayat Tugas** pada kartu kurir yang ingin diaudit kinerjanya.
4. Periksa 6 angka KPI di bagian atas untuk membandingkan produktivitas jumlah berkas vs total klaim yang diajukan dan sudah dibayar.
5. Klik **Detail** pada salah satu baris order lalu buka tab **Informasi Pekerjaan**, **Timeline Proses**, **Bukti & Lampiran**, dan **Pengajuan Biaya** untuk pemeriksaan menyeluruh.

### Relasi dengan Modul Lain
Menghimpun data penyelesaian dari **Messenger Workspace**, **Messenger Task**, **Order Tracking**, dan realisasi pencairan dari **Finance → Kas Messenger (Bab 16.2)**.

### Screenshot Placeholder
![SS-022 — Messenger History & Direktori Kinerja Kurir](./assets/screenshots/SS-022-messenger-history.png)
*Gambar 15.1 — Halaman Messenger History (`SS-022`): Direktori kurir dengan ringkasan tugas selesai, biaya disetujui/dibayar, filter tanggal, dan tombol `Buka Riwayat Tugas`.*
