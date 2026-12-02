# SCREENSHOT PRODUCTION STANDARD — USER MANUAL ADMIN SUN89 BIRO JASA

Dokumen ini menjadi acuan wajib tim produksi dokumentasi pada **Phase 3 — Screenshot Production** agar seluruh tangkapan layar (`SS-001` s.d. `SS-042`) seragam secara visual, terbaca tajam pada dokumen cetak maupun PDF, dan **100% aman dari kebocoran data sensitif / PII**.

---

## 1. Standar Tema Visual (UI Theme) — `Approved (Final — Light Mode)`

| Aspek | Ketentuan Standar Resmi | Status Keputusan |
|---|---|---|
| **Tema Pilihan** | **Light Mode** *(Option A — Approved Final)* | **`Approved (Final)`** |
| **Alasan Pemilihan** | 1. **Keterbacaan & Cetak A4**: Teks gelap di atas latar terang jauh lebih tajam pada dokumen PDF/Word dan tidak mengalami *bleeding* tinta maupun penurunan kontras saat dicetak ke kertas HVS A4.<br>2. **Kejelasan Tabel Lebar & Badge**: Pada tabel 19–31 kolom (`Data Penjualan`, `Profit Terpending`, `Harga Dasar Samsat`) serta dokumen pratinjau cetak **A5 Invoice / Kwitansi / Voucher Refund** (yang berlatar putih), **Light Mode** menghasilkan transisi visual yang seragam dan nyaman dilihat mata.<br>3. **Kontras Anotasi**: Kotak sorot merah (`#DC2626`) dan nomor langkah berlatar merah kontras maksimal di atas antarmuka terang. | *(Catatan Capture: Dark Mode adalah tema bawaan aplikasi saat dibuka tanpa sesi/preferensi tersimpan; pada sesi staging capture, **Light Mode** harus diaktifkan konsisten sebelum setiap pengambilan gambar tanpa mengubah source code aplikasi).* |

---

## 2. Standar Resolusi, Framing & Browser Environment

### A. Standar Desktop (`SS-001` s.d. `SS-016`, `SS-021` s.d. `SS-037`, `SS-039` s.d. `SS-042`)
- **Viewport Wajib**: **`1440 × 900 px`** (rasio 16:10 standar kerja kantor, menampilkan sidebar navigasi, header lengkap, serta cukup kolom tabel tanpa terpotong sempit).
- **Zoom Browser**: Tetapkan tepat **`100%`** (jangan mengecilkan atau memperbesar zoom browser yang mengubah skala font/ikon).
- **Status Sidebar**:
  - Gunakan **Sidebar Terbuka (*Expanded*)** pada layar umum (`Dashboard`, `Order Tracking`, `Master Data`, `Manajemen`) agar konteks posisi menu terlihat jelas.
  - Untuk tabel sangat lebar (`Data Penjualan`, `Harga Dasar Samsat`) atau halaman modal fokus, sidebar boleh dalam posisi terbuka standar atau sesuai framing terbersih asalkan **judul halaman & tombol aksi utama terlihat penuh**.
- **Framing & Browser Chrome**:
  - Tangkap **area viewport aplikasi saja** (hilangkan tab bar bookmark, ekstensi browser, taskbar OS, atau DevTools).
  - Tutup notifikasi toast yang tidak relevan sebelum mengambil gambar, kecuali memang sedang mendokumentasikan umpan balik notifikasi/error.

### B. Standar Mobile (`SS-017` s.d. `SS-020`, `SS-038` — Khusus Messenger)
- **Viewport Wajib**: **`390 × 844 px`** (simulasi ukuran ponsel modern di rentang *Mobile-First Workspace* `360px–430px`).
- **Konteks Navigasi**:
  - Pada tampilan tab utama (**Dashboard Messenger**, **Daftar Tugas**, **Antar/Jemput**, **Proses Samsat**, **Pengajuan Biaya**), pastikan **Header atas** dan **Sticky Bottom Navigation (4 tab)** terlihat utuh di dalam frame.
  - Pada tampilan layar penuh (**Detail `Jemput Hasil Samsat`**, **Detail `Proses Samsat`**), navigasi bawah otomatis tersembunyi sesuai rancangan aplikasi — tangkap utuh termasuk *sticky bottom action bar*.

---

## 3. Aturan Komposisi & Anotasi Visual

1. **Fokus Jelas Tanpa Potong Konteks**: Jangan memotong (*crop*) terlalu rapat hingga menghilangkan judul halaman/modal atau konteks tab aktif.
2. **Anotasi Fungsional Minimalis**:
   - Gunakan **hanya** untuk gambar prosedur langkah demi langkah atau peta komponen layar.
   - Warna sorot standar: **Merah Tegas (`#DC2626`)**, garis solid ketebalan **`2px`**, sudut ringan (`rounded 4px`).
   - Penomoran langkah: Lingkaran merah `#DC2626` bertuliskan angka putih tebal (**①, ②, ③, ...**) yang urutannya persis sama dengan urutan teks penjelasan di bawah gambar.
3. **Larangan Menutupi Konten**: Tempatkan lingkaran nomor di tepi luar kotak sorot atau sudut kosong dekat elemen; **dilarang menutupi label tombol, teks kolom, maupun angka nominal**.
4. **Keterbacaan Cetak**: Pastikan gambar disimpan pada resolusi penuh (`PNG` lossless minimal `1×` atau `2× DPR`) sehingga tetap tajam ketika diskalakan ke lebar konten halaman A4 (`±170 mm` untuk desktop; tinggi proporsional atau 2 frame berdampingan untuk mobile).

---

## 4. Konvensi Penamaan File Screenshot

Seluruh file screenshot disimpan di dalam direktori aset manual (misalnya `docs/user-manual/assets/screenshots/`) dengan format wajib:

`SS-[3 Digit ID]-[slug-kebab-case].png`

- Menggunakan huruf kecil (`lowercase`), pemisah tanda hubung (`-`), tanpa spasi dan tanpa karakter khusus.
- ID `SS-XXX` **harus 100% cocok** dengan tabel pada `07-SCREENSHOT-MAPPING.md`.
- Contoh:
  - `SS-001-login-page.png`
  - `SS-017-messenger-workspace-daftar-tugas.png`
  - `SS-038-dashboard-messenger.png`
  - `SS-039-finance-cashback-terpending.png`

*(Jika satu ID memuat lebih dari 1 state penting yang tidak muat dalam 1 frame/kolase, gunakan akhiran huruf kecil opsional seperti `SS-018a-...png` dan `SS-018b-...png` sambil tetap merujuk ID induk yang sama di teks manual).*

---

## 5. Screenshot Security & Data Masking Standard (`NBC-09`)

Untuk melindungi privasi pelanggan, pegawai, dan keamanan akses perusahaan, **dilarang keras** mengambil screenshot dari database operasional produksi yang memuat data pelanggan/staf asli. Gunakan lingkungan uji (*staging*) atau akun sintetis dengan mematuhi aturan masking berikut:

| Data Category | Screenshot Rule | Example |
|---|---|---|
| Password | Masked / synthetic only | •••••••• |
| OTP | Synthetic only | 123456 |
| Customer Identity | Synthetic / masked | Example customer (`Budi Santoso`, `PT Contoh Sejahtera`) |
| NIK | Synthetic / masked | 0000000000000000 |
| Bank Information | Synthetic / masked | Example account (`Bank Contoh / 0000-0000-00 / Rekening Contoh SUN89`) |
| Session/Credential | Never expose | Excluded *(tidak ada token, cookie, header auth, URL secret, atau kredensial login nyata)* |
| Phone / WhatsApp | Synthetic only | `0812-0000-0001`, `0813-0000-0002` |
| Vehicle Plate (Nopol) | Synthetic only | `B 1234 XYZ`, `B 5678 ABC` |
| Employee Identity | Synthetic role accounts | `Admin Demo`, `Finance Demo`, `Kurir Demo 01` (`EMP-DEMO-01`), Tgl Lahir contoh `01/01/1990` |
| Uploaded Docs / Receipts | Sample watermarked files only | Gambar/PDF dummy bertuliskan jelas `"CONTOH DOKUMEN / SAMPLE"` — dilarang foto KTP/STNK/BPKB atau struk transfer asli |

> **Aturan Tambahan Keamanan Sesi & Password Reset (`NBC-09`)**:
> - Jangan pernah mencantumkan alamat URL produksi rahasia maupun password default akun sistem di dalam tangkapan layar maupun teks manual.
> - Saat mendokumentasikan fitur **Reset Kata Sandi (`DDMMYYYY`)** pada Bab 18.2, gunakan ilustrasi tanggal lahir sintetis (mis. `01 Januari 1990` → `01011990`) dan wajib sertakan imbauan langsung mengganti sandi melalui **Pengaturan → Keamanan Akun**.
> - Saat mengilustrasikan modal **Autentikasi Dua Faktor (2FA)** bila diaktifkan kebijakan, tampilkan hanya contoh kode OTP sintetis (`123456`) dan jangan pernah memotret kode OTP asli yang terkirim.

---

## 6. Evaluasi & Rekomendasi Keputusan **Buku Saku Kurir** (`NBC-11`)

### Evaluasi Pilihan Format
| Pilihan Format | Kelebihan | Kekurangan | Kesesuaian untuk SUN89 |
|---|---|---|---|
| **A. Tetap menyatu saja di User Manual Utama** | Tidak ada dokumen tambahan untuk dirawat. | Terlalu tebal (22 bab); kurir di ponsel sulit mencari panduan 4 tab lapangan di antara ratusan halaman aturan Finance/Master Data. | Kurang optimal bagi kurir lapangan. |
| **B. Dijadikan Appendix di akhir Manual** | Tetap dalam satu file utama. | Masih tercampur dalam dokumen besar A4; menyulitkan kurir baru saat onboarding singkat via WhatsApp/HP. | Tidak praktis untuk pemakaian di jalan. |
| **C. Dokumen PDF Terpisah (*Companion Pocket Guide*) + Bab 12–13 tetap ada di Manual Utama** | Ringan (fokus hanya Login/Ganti Sandi, **Dashboard Messenger**, dan 4 Tab **Messenger Workspace** dalam format mobile-friendly), zero materi administrasi kantor yang tidak relevan bagi kurir, mudah dibagikan ke kurir baru. | Memerlukan penyelarasan versi dengan Bab 12–13 pada Manual Utama tiap ada update fitur kurir. | **Paling Sesuai (Direkomendasikan)**. |

### Rekomendasi Resmi (`Pending Business Approval`)
- **Rekomendasi**: Terbitkan **Buku Saku Kurir (PDF Terpisah)** setelah teks Bab 7 (Login/Ganti Sandi), **Bab 12 (Dashboard Messenger)**, **Bab 13 (Messenger Workspace)**, dan screenshot mobile (`SS-001`, `SS-017`..`SS-020`, `SS-038`) selesai dan disetujui pada Phase 3.
- **Ruang Lingkup Buku Saku Kurir**: Hanya mencakup Login/Logout & Ganti Kata Sandi pribadi, **Dashboard Messenger**, **Messenger Workspace** (`Daftar Tugas`, `Antar/Jemput`, `Proses Samsat`, `Pengajuan Biaya`), serta FAQ ringkas kurir — **tidak** mengulang modul Admin, Finance, Master Data, maupun Manajemen.
- **Catatan**: Penyusunan file Buku Saku Kurir **tidak dimulai pada Pre-Phase 3** sesuai batasan tahap ini, dan status keputusannya ditandai **`Pending Business Approval`**.
