# BAB 19, BAB 20, BAB 21 & BAB 22 — WORKFLOW LINTAS MODUL, FAQ, GLOSARIUM & LAMPIRAN

---

# BAB 19 — Panduan Alur Kerja Lintas Modul (Workflow-Based Documentation)

Bagian ini menyatukan cara kerja antar-peran dan antar-modul sehingga pengguna memahami bagaimana sebuah tindakan di satu menu memicu pekerjaan di menu dan peran lainnya.

---

## 19.1 Workflow 1 — Order Processing Lifecycle (Siklus Hidup Order End-to-End)

### Gambaran Alur & Interaksi Peran

```mermaid
flowchart TD
    CREATE["Buat Order Baru<br/>(Admin / SVP)"] -->|"Metode: Antar Jemput"| S1["Stage 1: Verifikasi<br/>(Admin / SVP | DP: Finance view)"]
    CREATE -->|"Metode: Datang Langsung (Auto-Skip 1-2)"| S3["Stage 3: Verifikasi Dokumen<br/>(Admin / SVP)"]

    S1 -->|"Verifikasi Data & DP -> Lanjut"| S2["Stage 2: Penjadwalan Jemput<br/>(Admin / SVP)"]
    S2 -->|"Kurir Jemput Dokumen (Workspace)"| S3
    S3 -->|"Upload Berkas Syarat (BEFORE) -> Lanjut"| S4["Stage 4: Proses Samsat<br/>(Admin / SVP)"]

    S4 -->|"Kurir Samsat -> Jemput Hasil ke Kantor"| S5["Stage 5: Verifikasi Ulang<br/>(Admin / SVP)"]
    S5 -->|"Simpan Rekonsiliasi Biaya + Setujui Dokumen Hasil"| S6["Stage 6: Supervisi<br/>(KHUSUS SVP)"]

    S6 -->|"Setujui SVP -> Buka Kunci Finance"| S7["Stage 7: Pengantaran<br/>(Admin / SVP)"]
    S6 -.->|"Revisi Dokumen / Data Inti"| S5

    S7 -->|"Kurir Antar / Serah Terima Loket"| S8["Stage 8: Dokumen Telah Diterima<br/>(Admin / SVP)"]
    S8 -->|"Arsipkan"| ARCHIVE["Selesai (Arsip)<br/>-> Order History"]

    S1 -.->|"Order Dibatalkan"| CANCEL["Dibatalkan -> Jika Ada DP Masuk:<br/>Antrean Cashback Terpending (Refund)"]
```

### Rincian Tahapan, Pelaku & Dampak Lintas Modul

| Tahap | Pelaku Utama | Aktivitas Inti | Perubahan Status | Dampak ke Modul Messenger & Finance |
|---|---|---|---|---|
| **Buat Order** | **Admin / SVP** | Input data klien, nopol, layanan, Samsat, pajak, alamat, skema bayar via **Buat Order Baru** *(atau masuk otomatis dari Website Pelanggan)*. | Terbit `ORD-...` & `INV-...`. (`Antar Jemput` → Stage 1; `Datang Langsung` → langsung Stage 3). | Otomatis membentuk tagihan & entri penjualan di **Data Penjualan**, serta masuk antrean **Belum & Kurang Bayar** / **Profit Terpending** bila belum final. |
| **Stage 1: `Verifikasi`** | **Admin / SVP** | Periksa order; verifikasi & cocokkan nominal transfer jika `Bayar di Awal`. | `Menunggu Verifikasi` → `Sudah Diverifikasi` → maju Stage 2. | Memicu notifikasi DP bila pembayaran awal belum diverifikasi; angka uang masuk tercatat di **Profit Terpending** sampai biaya final ditetapkan. |
| **Stage 2: `Penjadwalan`** | **Admin** *(jadwal)* & **Messenger** *(jemput)* | Pilih tanggal & kurir penjemput; kurir menjemput fisik dokumen lama di klien. | `Belum Dijadwal` → `Terjadwal Jemput` → `Sedang Dijemput` → `Dokumen Sudah Tersedia`. | Muncul sebagai tugas **`Jemput Dokumen`** di **Messenger Task** & **Messenger Workspace** kurir. |
| **Stage 3: `Verifikasi Dokumen`** | **Admin / SVP** | Periksa fisik berkas, unggah pindaian **`BEFORE`** per syarat layanan (maks. 5MB), verifikasi. | `Perlu Verifikasi` → `Terverifikasi` → maju Stage 4. | Arsip dokumen awal tersimpan terpusat dan tampil pula di **Finance Detail** & **Order History**. |
| **Stage 4: `Proses Samsat`** | **Admin** *(jadwal)* & **Messenger** *(Samsat & jemput hasil)* | Jadwalkan kurir Samsat; kurir mengerjakan komponen, ubah biaya aktual jika ada, bawa/kirim hasil kembali ke kantor. | `Belum Terjadwal` → `Terjadwal Samsat` → `Sedang Proses Samsat` → `Selesai` (`Jemput Hasil`) → `Dokumen Samsat Diterima di Kantor`. | Muncul di tab **`Proses Samsat`** & **`Jemput Hasil`** kurir; setiap selesai komponen terpantau *live* pada **Detail Progres**. Bila kendala, Admin klik **`Pulihkan Kendala`**. |
| **Stage 5: `Verifikasi Ulang`** | **Admin / SVP** | Cocokkan biaya final aktual (`PKB`, `OPSEN`, `Jasa`, `Mutasi`, `Lainnya`), klik **`Simpan Rekonsiliasi`**, unggah & setujui dokumen hasil (`AFTER`). | `Menunggu Rekonsiliasi` → `Siap Lanjut` → maju Stage 6. | Angka biaya final otomatis menyinkronkan nilai tagihan di **Data Penjualan**, **Belum & Kurang Bayar**, dan menghitung selisih **Cashback** atau **Kurang Bayar**. |
| **Stage 6: `Supervisi`** | **SVP** *(Eksklusif)* | Review baca-saja atas biaya final, indikasi melebihi harga dasar, & dokumen hasil → klik **`Setujui Dokumen (Supervisor Stage 6)`**. | `Menunggu Approval` → `Dokumen Disetujui` → maju Stage 7. | **Membuka kunci Finance**: tombol **`Bayar / Lunasi`** di **Belum & Kurang Bayar** dan **`Cairkan`** di **Cashback Terpending** menjadi aktif. |
| **Stage 7: `Pengantaran`** | **Admin** & **Messenger** | Pilih **Diantar Kurir** (kurir selesaikan di workspace) atau **Serah Terima di Loket Langsung**. | `Terjadwal Antar` → `Sedang Diantar` → `Dokumen Diserahkan`. | Muncul sebagai tugas **`Pengantaran Dokumen`** di kurir jika diantar. |
| **Stage 8: `Dokumen Telah Diterima`** | **Admin / SVP** | Konfirmasi penyerahan selesai dan arsipkan order. | **`Selesai (Arsip)`** di **Order History**. | Saldo kurang/lebih bayar tetap aman tertagih atau dicairkan di Finance meski order sudah diarsipkan. |

> *Catatan untuk Order Dibatalkan / Revisi Tahap*: Jika order berstatus **`Dibatalkan`** dan memiliki DP masuk, tagihan otomatis ditutup dan dana masuk langsung dibuka pada **Cashback Terpending** agar dapat dikembalikan (*Customer Refund*) ke pelanggan. *(Kebijakan detail terkait prosedur pembatalan & peninjauan ulang tahap di lapangan tercantum pada Needs Business Confirmation)*.

---

## 19.2 Workflow 2 — Messenger Operational Lifecycle

```mermaid
flowchart LR
    M1["Admin Tugaskan di OrderTracking / Messenger Task<br/>(atau Tugas Masuk Kolam Terbuka)"] --> M2["Indikator Dashboard Messenger Bertambah"]
    M2 --> M3["Daftar Tugas:<br/>Terima Tugas Ini / Ambil Tugas Ini<br/>(atau Tolak Tugas)"]
    M3 -->|"Jemput Dokumen"| M4A["Tab Antar/Jemput:<br/>Mulai Jemput -> Selesaikan Jemput"]
    M3 -->|"Proses Samsat"| M4B["Tab Proses Samsat:<br/>Mulai Proses -> Kerjakan Komponen & ETA -> Proses Selesai"]
    M4B -->|"Pilih: Saya Bawa ke Kantor / Pool"| M4C["Tab Antar/Jemput -> Halaman Penuh Jemput Hasil:<br/>Kendala / Dokumen Diserahkan ke Kantor"]
    M3 -->|"Pengantaran Dokumen"| M4D["Tab Antar/Jemput:<br/>Mulai Antar -> Kendala / Selesaikan Pengantaran"]

    M4A & M4B & M4C & M4D --> KLAIM["Tab Pengajuan Biaya:<br/>Ajukan Klaim Bensin/Parkir/Tol + Foto Struk"]
    KLAIM --> FIN_KM["Finance -> Kas Messenger:<br/>Tinjau & Setujui -> Cairkan Kas"]
    FIN_KM --> HIST["Masuk Messenger History & Tambah KPI Klaim Cair"]
```

**Penekanan Pemisahan Peran di Siklus Kurir:**
1. **Dashboard Messenger (Bab 12)**: Berfungsi murni sebagai papan ringkasan kurir (indikator jumlah tugas baru/aktif per kategori serta 3 KPI kinerja pribadi: `Tugas Selesai`, `Tugas Aktif`, `Klaim Cair`).
2. **Messenger Workspace (Bab 13)**: Tempat kurir melakukan seluruh langkah eksekusi (menerima tugas, menandai perjalanan/durasi komponen, menyerahkan hasil Samsat ke kantor, dan mengirim klaim biaya operasional).
3. **Messenger Task (Bab 14)**: Alat pantau Admin di kantor untuk melihat antrean seluruh kurir, menugaskan, memindahkan penugasan (`Alihkan`), atau menyelesaikan dari kantor bila mendesak (`Ambil Alih`).
4. **Messenger History (Bab 15)**: Catatan historis tugas tuntas beserta rekap pengajuan biaya per kurir yang dapat diaudit oleh Admin, Finance, maupun SVP.

---

## 19.3 Workflow 3 — Finance Workflow (Alur Transaksi hingga Laba Rugi)

```mermaid
flowchart TD
    F_IN["Transaksi Order Masuk / Form Tambah Data Penjualan 3-Tab"] --> F_DP["Data Penjualan (8 Kategori Layanan)<br/>& Pembentukan Invoice Otomatis"]

    F_DP -->|"Sisa Tagihan > 0"| F_BB["Belum & Kurang Bayar<br/>(Terkunci s.d. Stage 5+6 / Order Selesai)"]
    F_DP -->|"Belum Final / Biaya S > Total"| F_PP["Profit Terpending<br/>(Pisahkan Dana Titipan Samsat)"]
    F_DP -->|"Uang Masuk > Tagihan atau Order Batal dgn DP"| F_CB["Cashback Terpending<br/>(Order Batal Langsung Lolos Refund)"]

    F_BB -->|"Bayar / Lunasi + Upload Bukti Wajib"| F_LUNAS["Invoice Lunas + Cetak Kwitansi A5"]
    F_CB -->|"Cairkan + Bukti -> Potong Kas Kantor"| F_CBS["Selesai (Arsip DB) + Cetak Voucher Refund A5"]

    F_KM["Kas Messenger<br/>(Top-Up IN & Klaim Biaya Kurir OUT)"] --> F_LR["Laporan Laba Rugi Kanonis<br/>& Profit per Layanan"]
    F_KK["Kas Kantor<br/>(Debit/Kredit 8 Kategori Beban Kantor)"] --> F_LR
    F_LUNAS --> F_LR
    F_CBS -->|"Non-Refund Cashback"| F_LR
```

**Prinsip Keuangan Terpadu:**
- **Sumber Pemasukan Penjualan**: Berasal dari pembayaran order yang diverifikasi di Stage 1, pelunasan di **Belum & Kurang Bayar**, maupun transaksi yang diinput langsung melalui formulir 3-tab **Data Penjualan**.
- **Pengendalian Pencairan**: Baik pelunasan piutang maupun pencairan kelebihan bayar (kecuali refund pembatalan order) dikawal oleh gembok **Stage 5 (Biaya Final)** dan **Stage 6 (Supervisi SVP)** serta mewajibkan lampiran bukti pembayaran/transfer.
- **Pemisahan Dua Buku Kas**: **Kas Kantor** menampung penerimaan/beban operasional kantor dan pencairan refund/cashback pelanggan; **Kas Messenger** khusus menampung uang jalan (`Top-Up IN`) serta pencairan pengajuan biaya kurir. Tidak ada transfer saldo otomatis langsung antar dua buku kas tersebut.
- **Akurasi Laba Rugi**: Laporan **Laba Rugi** hanya mengakui pendapatan & biaya pokok proporsional sesuai uang masuk nyata (menahan transaksi belum final di **Profit Terpending** dan menyingkirkan pos non-operasional agar laba bersih tidak semu).

---

## 19.4 Workflow 4 — Master Data Dependency

1. **Setup Awal (Fondasi)**: Admin/SVP memeriksa **Master Layanan** (syarat dokumen tiap dari 8 layanan), **Wilayah & Kantor Samsat** (514 Kab/Kota & alamat/Google Maps kantor Samsat), **Metode Pembayaran** (rekening & kas aktif), **Harga Dasar Samsat** (Standar Nasional + tarif komponen khusus daerah), serta **Biaya Layanan** (jasa R4/R2, jasa khusus, kurir, replikasi nasional & uji di Kalkulator Estimasi).
2. **Saat Membuat Order / Input Penjualan**: Sistem membaca seluruh konfigurasi aktif di atas untuk menampilkan dropdown layanan, Samsat asal/tujuan, metode pembayaran aktif, menghitung estimasi biaya otomatis, sekaligus **merekam snapshot syarat dokumen & komponen awal** ke dalam order.
3. **Saat Eksekusi Lapangan & Penagihan**:
   - **Messenger** melihat alamat Google Maps dari Master Kantor Samsat dan dapat menambahkan komponen Samsat dari katalog aktif **Harga Dasar Samsat**.
   - **Stage 5 & Stage 6** membandingkan harga aktual yang dibawa kurir melawan **Harga Dasar Samsat** untuk memberi peringatan merah bila terjadi kenaikan biaya.
   - **Finance** hanya menampilkan metode pembayaran berstatus **Aktif** saat menerima pelunasan atau mencairkan dana (metode **Nonaktif** tetap terbaca aman pada data lama).

---

## 19.5 Workflow 5 — User and Access Management

1. **Pencatatan Pegawai**: Admin/SVP mendaftarkan pegawai baru di **Manajemen → Data Karyawan** lengkap dengan jabatan (`SVP`, `ADMIN`, `FINANCE`, `MESSENGER`), kontak, dan **Tanggal Lahir**.
2. **Aktivasi Akun Sistem**: SVP (atau Admin berwenang) membuka **Manajemen → Pengguna** tab **Pengguna Internal** untuk menautkan akun login dengan data karyawan terkait dan menetapkan status **Aktif**.
3. **Pengaturan Matriks Hak Akses (Khusus SVP)**: Melalui **Manajemen → Hak Akses**, SVP masuk mode **Edit Hak Akses**, memilih tab `admin` atau `finance`, mengatur sakelar **Lihat** dan **Kelola**, lalu menyimpan konfigurasi *(dengan tetap menjaga batasan keamanan tetap seperti Stage 6 & Void eksklusif SVP)*.
4. **Pemeliharaan Siklus Hidup Akun**:
   - Lupa kata sandi → **Reset Kata Sandi** di **Manajemen Pengguna** (sandi kembali ke format `DDMMYYYY` tanggal lahir karyawan, lalu pegawai wajib menggantinya di **Pengaturan → Keamanan Akun**).
   - Pegawai keluar / selesai tugas → Nonaktifkan status di **Karyawan/Pengguna**, atau jalankan **Hapus Permanen** oleh **SVP** setelah seluruh blocker order/kas dinyatakan bersih pada *Preflight Check*.
   - Seluruh perubahan akun dan hak akses terekam permanen di **Riwayat Aktivitas (Audit Log)**.

![SS-037 — Workflow 5: Inspeksi Detail Jejak Audit Aktivitas](./assets/screenshots/SS-037-manajemen-hak-akses-audit-workflow.png)
*Gambar 19.1 — Modal `Detail Aktivitas` dari alur pengawasan & audit imutabel (`SS-037`): Memperlihatkan detail pencatatan aksi sensitif (`VOID_CASHBACK_PAYOUT` oleh `SVP Demo`) beserta metadata JSON pembentuknya.*

---

# BAB 20 — Frequently Asked Questions (FAQ) & Troubleshooting

| No | Pertanyaan / Masalah yang Sering Terjadi | Penyebab & Solusi Operasional |
|---|---|---|
| **1** | **Mengapa tombol `Bayar / Lunasi` di menu Belum & Kurang Bayar terkunci (`Menunggu Biaya Final`)?** | Sistem melindungi penagihan agar tidak menagih nominal perkiraan. Order harus melewati **Stage 5: Verifikasi Ulang** (Admin menyimpan rekonsiliasi biaya aktual) **dan disetujui SVP di Stage 6: Supervisi**, atau berstatus order selesai. Hubungi Admin/SVP untuk menyelesaikan Stage 5 dan Stage 6 terlebih dahulu. |
| **2** | **Mengapa saya tidak bisa mengklik tombol `Lanjut Proses` di Stage 5: Verifikasi Ulang padahal sudah mengisi angka biaya?** | Di Stage 5 terdapat **dua kunci terpisah**: (1) klik **`Simpan Rekonsiliasi`** setelah mengubah biaya, dan (2) unggah serta klik **`Setujui Dokumen (Stage 5)`**. Bila keduanya sudah selesai (atau bila dokumen baru diunggah yang otomatis mereset approval), pastikan sudah klik ulang **`Setujui Dokumen (Stage 5)`**. |
| **3** | **Mengapa saya login dengan akun Admin Operasional, tetapi tombol persetujuan di Stage 6 (`Supervisi`) tidak aktif?** | Sesuai kebijakan kontrol internal perusahaan, **Stage 6: Supervisi** hanya dapat disetujui dan dilanjutkan oleh **SVP (`administrator`)**. Minta SVP memeriksa dan menyetujui order pada tab **6. Supervisi**. |
| **4** | **Order baru saja dibuat, mengapa tidak muncul di Stage 1 (`Verifikasi`) atau Stage 2 (`Penjadwalan`)?** | Kemungkinan metode layanan yang dipilih saat pembuatan order adalah **`Datang Langsung`**. Order datang langsung secara otomatis melewati tahap penjemputan (Stage 1 & 2) dan langsung masuk ke **Stage 3 (`Verifikasi Dokumen`)**. |
| **5** | **File KTP/STNK/Bukti Transfer gagal diunggah. Apa penyebabnya?** | Periksa ukuran dan format berkas: ukuran maksimal adalah **5 MB per berkas**, dan format yang didukung adalah **PDF, JPG, JPEG, PNG, atau HEIC**. Kompres/perkecil foto terlebih dahulu bila melebihi 5 MB. |
| **6** | **Kurir sudah selesai mengurus di Samsat, mengapa Admin belum bisa memajukan Stage 4 ke Stage 5?** | Pastikan seluruh komponen pada order tersebut berstatus selesai **DAN** kurir (atau Admin lewat Ambil Alih) sudah menuntaskan tahap **`Jemput Hasil Samsat`** dengan menekan **`Dokumen Diserahkan ke Kantor`** sehingga status berubah menjadi `Dokumen Samsat Diterima di Kantor`. |
| **7** | **Tugas `Proses Samsat` kurir tombol komponennya terkunci dan tombol `Proses Selesai` tidak bisa diklik.** | Pertama, pastikan kurir sudah menekan tombol **`Mulai Proses Samsat`** di bagian atas halaman order tersebut. Kedua, tombol **`Proses Selesai`** baru aktif apabila **seluruh komponen** dalam daftar sudah ditandai **`Selesai`**. |
| **8** | **Kurir gagal mengambil tugas dari Daftar Tugas dengan pesan bentrok/sudah tidak tersedia.** | Tugas tersebut pada kolam tugas atau penugasan baru telah diklaim oleh kurir lain atau dialihkan oleh Admin. Ketuk tombol **`Update`** pada bar atas antarmuka mobile untuk menyegarkan daftar tugas Anda. |
| **9** | **Mengapa kurir tidak dapat mengajukan klaim biaya PKB / STNK / BPKB di tab `Pengajuan Biaya`?** | Menu **Pengajuan Biaya** khusus untuk biaya operasional kurir (Bensin, Parkir, Tol, Transportasi, Operasional Lainnya). Biaya resmi pajak/Samsat dicatat pada rincian komponen order (**Proses Samsat** / **Verifikasi Ulang**) agar masuk perhitungan harga jual order. |
| **10** | **Mengapa total uang masuk di rekening tidak sama persis dengan `Laba Rugi Bersih` di laporan Laba Rugi?** | Sebagian uang masuk adalah **dana titipan pokok Samsat (Pass-Through)**, serta transaksi yang biayanya belum final atau berstatus anomali ditahan terlebih dahulu di **Profit Terpending**. Aktifkan toggle opsional pada **Laba Rugi** hanya jika ingin melihat simulasi dengan dana tertahan. |
| **11** | **Saya tidak bisa menghapus Metode Pembayaran lama di Master Data. Bagaimana solusinya?** | Metode pembayaran yang pernah dipakai dalam order atau mutasi kas tidak boleh dihapus demi menjaga catatan historis. Pilih opsi **`Nonaktifkan Saja`** (status `Nonaktif`) agar rekening lama tersebut tidak lagi muncul pada transaksi baru. |
| **12** | **Bagaimana jika salah seorang staf lupa kata sandi loginnya?** | Minta **SVP** atau **Admin Operasional** membuka **Manajemen → Pengguna**, lalu mengklik **Reset Kata Sandi** pada baris akun staf tersebut. Kata sandi akan kembali menjadi **8 digit tanggal lahir (`DDMMYYYY`)** staf bersangkutan di **Data Karyawan**. |
| **13** | **Mengapa muncul order dengan lencana `Website Pelanggan` di Stage 1?** | Order tersebut dikirim secara mandiri oleh pelanggan melalui portal **Website Pelanggan eksternal**. Lakukan verifikasi data dan bukti DP (jika ada) seperti biasa pada **Stage 1: Verifikasi**. |
| **14** | **Apakah menghapus data di `Rekap Order` (`Order History`) akan menghapus omzet di `Data Penjualan`?** | Tidak. Penghapusan rekap sementara pada **Rekap Order** (`Order History`) hanya membersihkan tampilan arsip riwayat order; seluruh pencatatan keuangan pada **Data Penjualan** dan **Laba Rugi** tetap terjaga aman. |

---

# BAB 21 — Glossary (Kamus Istilah & Status Operasional)

| Istilah / Status | Definisi dalam Sistem Admin SUN89 |
|---|---|
| **ACC ID** | Biaya jasa/pengurusan khusus untuk berkas dengan kondisi tertentu (misalnya *Tidak Ada KTP* pemilik kendaraan); ditampilkan dengan catatan terpisah (`Tidak Masuk Total`) sesuai kebijakan tarif estimasi. |
| **Anomali Biaya (`S > T`)** | Kondisi peringatan keuangan ketika total **Biaya Pokok Samsat (`S`) lebih besar dari Total Tagihan Konsumen (`T`)**. Transaksi dalam kondisi ini ditahan pada **Profit Terpending** dan tidak diakui sebagai profit bersih sampai direkonsiliasi. |
| **Antar Jemput** | Metode layanan di mana kurir SUN89 menjemput berkas awal dari alamat pelanggan (Stage 2) dan/atau mengantar dokumen selesai (Stage 7). |
| **Approval Invalidation** | Mekanisme keamanan yang otomatis membatalkan status persetujuan dokumen (Stage 5 & Stage 6) apabila terdapat unggahan/penghapusan dokumen baru atau perubahan data kunci order setelah disetujui. |
| **Audit Trail Imutabel** | Catatan kronologis seluruh aktivitas di sistem (`Riwayat Aktivitas`) yang tidak dapat diubah maupun dihapus oleh peran apa pun termasuk SVP. |
| **Batch Replication** | Fitur pada **Master Data → Biaya Layanan** untuk menerapkan konfigurasi tarif ke seluruh kantor Samsat di Indonesia sekaligus, dengan pilihan menjaga tarif khusus (`Pertahankan Tarif Khusus Kantor`) atau menimpa semuanya. |
| **Bayar di Awal / Bayar di Akhir** | **Skema Pembayaran** pelanggan: dibayar di muka saat pembuatan order (`Bayar di Awal` / DP) atau dilunasi setelah pengurusan selesai (`Bayar di Akhir`). |
| **Biaya Jasa Khusus** | Tarif jasa layanan alternatif yang aktif otomatis apabila order memerlukan pengurusan khusus (misalnya tanpa KTP asli pemilik). |
| **Cashback Terpending / Customer Refund** | Antrean pengembalian uang kelebihan bayar pelanggan (*overpayment*), refund DP untuk **order yang dibatalkan**, atau komisi yang siap dicairkan Finance setelah lolos validasi. |
| **Datang Langsung** | Metode layanan di mana pelanggan menyerahkan sendiri berkasnya ke loket kantor SUN89; sistem otomatis melewati Stage 1 & 2 dan langsung memulai order di **Stage 3 (`Verifikasi Dokumen`)**. |
| **Dokumen `BEFORE` & `AFTER`** | **`BEFORE`** (`Dokumen Masuk`): berkas syarat awal milik pelanggan (KTP, STNK lama, BPKB) yang diunggah hingga Stage 3. **`AFTER`** (`Dokumen Baru / Hasil Samsat`): STNK/SKPD/BPKB baru hasil pengurusan yang diunggah di Stage 5. |
| **Drill-Down Transaksi** | Fitur interaktif pada laporan **Laba Rugi** untuk mengklik angka pada sel tabel dan membuka rincian transaksi pembentuk angka tersebut. |
| **Estimasi Sementara** | Lencana pada order atau Invoice A5 ketika layanan/wilayah tujuan belum memiliki tarif tetap lengkap sehingga nilai tagihan masih bersifat perkiraan awal. |
| **Hapus Permanen (`HAPUS PERMANEN`)** | Penghapusan akun pengguna secara permanen oleh SVP setelah lolos *Preflight Check* (bebas tanggungan order/kas aktif), dengan tetap mempertahankan integritas riwayat keuangan. |
| **`Jemput Hasil Samsat`** | Tugas khusus bagi kurir setelah komponen Samsat selesai untuk mengambil fisik berkas hasil dari kantor Samsat dan menyerahkannya kepada Admin di kantor (`Dokumen Samsat Diterima di Kantor`). |
| **Karantina Data (`Laba Rugi`)** | Penyaringan otomatis oleh sistem laporan Laba Rugi untuk mengeluarkan order batal, transaksi void, maupun transaksi uji/anomali ekstrem agar laporan keuangan perusahaan tetap akurat. |
| **Laba Rugi Bersih** | Selisih antara **Pendapatan Jasa Bersih** (uang masuk dikurangi porsi biaya Samsat secara proporsional) dengan **Total Beban Operasional** (beban Kas Kantor, Kas Messenger, dan Cashback terealisasi). |
| **`LiveSync`** | Indikator penyegaran data real-time pada header atas (**LIVE**, **SYNC**, **OFFLINE**) beserta tombol **Reload**. |
| **Melebihi Harga Dasar** | Peringatan visual berwarna merah pada Stage 5/6 jika nominal aktual yang diajukan untuk suatu komponen Samsat lebih tinggi daripada standar di **Master Harga Dasar Samsat**. |
| **Mutasi Antar Samsat / Mutasi Asal Samsat** | Layanan mutasi kendaraan antar kantor Samsat dalam lingkup kewenangan/asal terkait. Di **Master Layanan**, **Buat Order**, & **Biaya Layanan** berlabel **`Mutasi Antar Samsat`**, sedangkan di **Finance → Data Penjualan** berlabel **`Mutasi Asal Samsat`**. |
| **Mutasi Luar Daerah / Mutasi Antar Daerah** | Layanan mutasi kendaraan lintas daerah/provinsi tujuan berbeda. Di **Master Layanan**, **Buat Order**, & **Biaya Layanan** berlabel **`Mutasi Luar Daerah`**, sedangkan di **Finance → Data Penjualan** berlabel **`Mutasi Antar Daerah`**. |
| **OPSEN PKB / SWDKLLJ** | Komponen pungutan pajak daerah/sumbangan wajib kecelakaan lalu lintas jalan dalam rincian estimasi pajak kendaraan. |
| **Pass-Through (Dana Titipan Samsat)** | Porsi uang pelanggan yang dibayarkan semata-mata untuk disetorkan kembali ke kas negara/Samsat sebagai pajak resmi kendaraan—bukan merupakan pendapatan jasa murni biro jasa. |
| **Profit Terpending** | Antrean transaksi yang sudah menerima pembayaran namun biayanya belum final direkonsiliasi/disupervisi atau masih mengalami selisih `S > T`. |
| **Right of First Refusal (Kurir Samsat)** | Dialog pilihan bagi kurir setelah menekan **`Proses Selesai`** di Samsat untuk memilih langsung mengklaim pengantaran hasil ke kantor (**`Saya Bawa ke Kantor`**) atau melepaskannya ke antrean kurir lain. |
| **Snapshot Persyaratan Dokumen** | Salinan daftar syarat dokumen yang direkam permanen pada order saat order dibuat, sehingga revisi Master Layanan di masa depan tidak mengubah aturan order yang sedang berjalan. |
| **Supervisi (Stage 6)** | Tahap verifikasi independen eksklusif oleh **SVP** sebelum dokumen diantar dan sebelum Finance membuka pelunasan piutang/pencairan cashback. |
| **`Void` Transaksi** | Pembatalan resmi atas pembayaran atau pencairan cashback yang sudah tercatat (eksklusif oleh **SVP**) dengan alasan wajib yang tercatat selamanya pada **Log Audit Void**. |
| **Website Pelanggan** | Aplikasi portal pelanggan eksternal yang mengirim pesanan langsung ke antrean Stage 1 Admin SUN89 dan memiliki manajemen akun di tab **Pelanggan Web**. |

---

# BAB 22 — Appendix & Reference

## 22.1 Matriks Akses Ringkas Lintas Modul (Bawaan Sistem)

Legenda: **`V/M`** = Lihat & Kelola, **`V`** = Lihat Saja, **`—`** = Tidak Ada Akses.

| Modul / Area Utama | SVP (`administrator`) | Admin (`admin`) | Finance (`finance`) | Messenger (`messenger`) | Catatan Kendali Tetap |
|---|---|---|---|---|---|
| **Dashboard Utama** | `V/M` | `V/M` | `V` | — *(Ke Workspace)* | Messenger dialihkan ke Workspace & Dashboard Messenger |
| **Dashboard & Workspace Kurir** | `V/M` *(opsional URL)* | `V/M` *(opsional URL)* | — | **`V/M` (Utama)** | Isolasi data kurir hanya untuk tugas miliknya |
| **Messenger Task** | `V/M` | `V/M` | — | — | Penugasan, Alih & Ambil Alih lapangan oleh kantor |
| **Messenger History** | `V/M` | `V/M` | `V` | `V/M` *(pribadi)* | Audit riwayat tugas & klaim |
| **Buat Order Baru** | `V/M` | `V/M` | — | — | Jalur `Datang Langsung` langsung masuk Stage 3 |
| **Order Tracking (Stage 1–5 & 7–8)** | `V/M` | `V/M` | `V` *(Lihat)* | — | Tahap maju berurutan sesuai syarat |
| **Order Tracking Stage 6 (`Supervisi`)** | **`V/M`** | **`V` (Terkunci)** | **`V` (Terkunci)** | — | **Eksklusif SVP (tidak dapat dibuka lewat Hak Akses)** |
| **Rekap Order (`Order History`)** | `V/M` | `V/M` | `V` | — | Hapus rekap tidak menghapus data Finance |
| **Finance: Kas Messenger & Klaim** | `V/M` *(+ Void/Hapus)* | `V/M` *(Review/Cair)* | `V/M` *(Review/Cair)* | Ajukan Klaim *(Workspace)* | Hapus kas & Void klaim eksklusif SVP |
| **Finance: Penjualan, Tagihan, Cashback, Profit, Kas Kantor, Laba Rugi** | `V/M` *(+ Void/Hapus)* | — *(Dapat diatur SVP)* | `V/M` | — | Pelunasan & Cashback (normal) terkunci s.d. Stage 5+6; Void & Hapus Kas khusus SVP |
| **Master Data (Layanan, Samsat, Biaya, Harga Dasar)** | `V/M` | `V/M` | — | — | Mengubah harga & syarat order baru |
| **Master Metode Pembayaran** | `V/M` | `V/M` | `V/M` | — | Metode terpakai hanya bisa di-`Nonaktif`-kan |
| **Manajemen Karyawan** | `V/M` | `V/M` | — | — | Sumber daftar kurir & tanggal lahir reset sandi |
| **Manajemen Pengguna** | `V/M` *(+ Hapus Permanen)* | — *(Dapat diatur SVP)* | — | — | Eksekusi **Hapus Permanen** eksklusif SVP |
| **Manajemen Hak Akses** | **`V/M`** | — | — | — | **Eksklusif SVP** (mengatur `admin` & `finance`) |
| **Riwayat Aktivitas (Audit Log)** | `V` *(Imutabel)* | — *(Dapat diatur SVP)* | — | — | Tidak dapat dihapus oleh peran mana pun |
| **Pengaturan: Notifikasi vs Keamanan** | Notif `V/M`; Sandi `V/M` | Notif `V`; Sandi `V/M` | Notif `V`; Sandi `V/M` | Notif `V`; Sandi `V/M` | Semua peran dapat mengganti kata sandi sendiri |

## 22.2 Standar Unggah Berkas & Ekspor Data

- **Upload Berkas Order & Bukti Transfer**:
  - Format diterima: **PDF, JPG, JPEG, PNG, dan HEIC** *(file HEIC dari perangkat seluler otomatis dikonversi agar tampil konsisten)*.
  - Ukuran maksimal: **5 MB per berkas**.
- **Upload Struk Pengajuan Biaya Kurir**: Mendukung file gambar standar (`image/*`).
- **Ekspor CSV**: Menggunakan format standar **UTF-8 BOM** agar langsung terbuka rapi di Microsoft Excel dengan perlindungan karakter khusus, serta mengekspor **seluruh baris yang sesuai filter aktif** (bukan hanya 1 halaman paginasi).
- **Ekspor PDF**: Otomatis mengatur orientasi **A4 Portrait** atau **A4 Landscape** (bila jumlah kolom `>= 7` atau tabel melebar) lengkap dengan ringkasan filter dan periode laporan.

## 22.3 Catatan Integrasi Order dari Website Pelanggan
1. Pelanggan dapat memesan layanan, memperkirakan harga awal, melampirkan syarat dokumen awal, memantau status berjenjang secara ringkas melalui nomor order & nomor polisi, serta mengelola profil dan kendaraan mereka pada aplikasi Website Pelanggan eksternal.
2. Order yang berhasil masuk dari kanal tersebut otomatis tercatat di **Order Tracking Stage 1** dengan penanda **`Website Pelanggan`** dan dapat dipantau akun pelanggannya pada **Manajemen → Pengguna → Tab `Pelanggan Web`**.
