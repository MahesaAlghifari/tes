# `27-PDF-PUBLICATION-REVISION-REPORT.md`
## Laporan Revisi Publikasi PDF — SUN89 Admin User Manual `v1.0 Final`

**Tanggal Revisi:** 19 November 2026  
**Target File Publikasi:** `docs/user-manual/SUN89-Admin-User-Manual-v1.0-Final.pdf`

---

## 1. Ringkasan Perubahan (`Changes Made`)

Revisi publikasi PDF dilakukan **murni melalui proses transformasi publikasi di skrip pembangun PDF** (`build_manual_pdf.py` di direktori scratch luar repositori), sehingga **seluruh file Markdown bab rilis `00`–`08`, aset screenshot, dan kode aplikasi tetap utuh 100% tidak berubah**:

1. **Penghapusan Seksi Dokumentasi `Riwayat Pengiriman Email (SMTP)` (Change 1):** Menghilangkan seluruh materi operasional khusus Tab/Log **Riwayat Pengiriman Email (SMTP)** beserta referensi eksklusifnya dari hasil kompilasi PDF.
2. **Penataan Ulang Layout *Screenshot-First* (Change 2):** Memindahkan posisi screenshot dan caption (*Gambar X.Y*) ke bagian awal setiap seksi UI/workflow terkait mengikuti urutan **Judul Seksi → Tujuan (konteks singkat) → Screenshot + Caption → Penjelasan Rinci / Akses Menu / Role / Overview / Cara Menggunakan / Business Rules / Relasi**.

---

## 2. Cakupan Penghapusan Seksi SMTP (`SMTP Section Removal Scope`)

Transformasi publikasi menghapus bagian terkait **Riwayat Pengiriman Email (SMTP)** di tingkat render PDF dari sumber `00` dan `01`:
- **`00-MASTER-USER-MANUAL.md` (Bagian 5 — Peran SVP):** Menghapus frasa `, & pembaca log SMTP` pada deskripsi tugas peran **SVP** *(dengan tetap mempertahankan peran pengatur preferensi notifikasi email sistem pada `7.5`)*.
- **`01-GENERAL-APPLICATION-DAN-DASHBOARD.md` (Subbab `7.4 Pusat Notifikasi & Riwayat Notifikasi`):**
  - Menghapus anak kalimat tujuan pengawasan log email sistem (`SMTP`).
  - Menghapus butir peran khusus `Tab Riwayat Pengiriman Email (SMTP)`.
  - Menghapus butir penjelasan `Tab 2 — Riwayat Pengiriman Email (SMTP)` (filter pencarian/status `BERHASIL`/`GAGAL`, tombol `Segarkan`, serta tabel 6 kolomnya), serta menyesuaikan judul daftar utama menjadi `Daftar Notifikasi Operasional`.
  - Menghapus seluruh sub-langkah **`B. Memeriksa Log Email SMTP (Khusus SVP)`** beserta langkah `1`–`3`.
  - Mempertahankan screenshot **`SS-005`** *(karena `SS-005` menampilkan antarmuka utama `7.4 Pusat Notifikasi & Riwayat Notifikasi` Tab `Notifikasi Operasional`, bukan tangkapan layar eksklusif Tab 2 SMTP)* dengan menyelaraskan teks alt dan caption *Gambar 7.4* di PDF dari `Tab Notifikasi Operasional & Riwayat SMTP` menjadi `Bilah navigasi Pusat Riwayat Notifikasi`.
- **Verifikasi Kebersihan:** Pemindaian teks pada seluruh `98` halaman PDF dan `73` bookmark menghasilkan **`0` kemunculan kata `SMTP` (`SMTP_TEXT_PAGES: []`, `SMTP_BOOKMARKS: []`)**.

---

## 3. Penataan Ulang Layout *Screenshot-First* (`Screenshot-First Layout Changes`)

- **Pola Urutan Baru di PDF (`45` gambar lintas `41` seksi UI pada `01`–`06`):**
  1. Nomor dan judul seksi (`## X.Y ...`, `### 16.4.x`, `# BAB 12`, atau `## 19.5`).
  2. Pernyataan singkat **`Tujuan`** *(bila tersedia)*.
  3. **`Screenshot`** antarmuka aplikasi terkait + **`Caption` (*Gambar X.Y*)** yang saling terikat (`break-inside: avoid`).
  4. Penjelasan lengkap (*Akses Menu*, *Role yang Dapat Mengakses*, *Overview*, *Cara Menggunakan*, *Business Rules*, dan *Relasi*).
- **Penanganan Seksi Multi-Screenshot (`9.1` & `16.2`) dan Seksi Tanpa Subjudul `Tujuan` (`19.5`):**
  - Pada `9.1` (`SS-007` + `SS-008`) dan `16.2` (`SS-024a` + `SS-024b`), kedua gambar beserta caption masing-masing ditempatkan berurutan tepat setelah `Tujuan` sebelum penjelasan rinci.
  - Pada `19.5 Workflow 5` (`SS-037`), gambar & caption ditempatkan tepat di bawah judul `19.5` mendahului langkah `1.`–`4.`.
- **Pembersihan Subjudul Kosong:** Subjudul `### Screenshot Placeholder` / `#### Screenshot Placeholder` tidak lagi dicetak pada PDF karena seluruh gambar kini tampil di awal seksi (`PLACEHOLDER_HEADINGS: []`).

---

## 4. Metode Regenerasi, Ukuran & Sinkronisasi TOC/Bookmark

- **Metode:** Konversi Markdown → HTML terstruktur dengan *publication transform* (`apply_pdf_publication_revisions`) → **Two-Pass Chrome Headless Print-to-PDF** → **Post-Processing `PyMuPDF` (`fitz`)**.
- **Jumlah Halaman Final:** **`98` halaman** A4 Portrait (`0` halaman kosong).
- **Ukuran File Final:** **`8.970.478` byte (`8.55 MB`)**.
- **Gambar Tertanam:** **`45` screenshot PNG final** (`100%` rasio aspek terjaga).
- **Sinkronisasi TOC & Bookmark:** **`111` tautan internal** dan **`73` PDF Bookmark hirarkis** dihitung ulang otomatis setelah revisi (contoh penyesuaian halaman: `Bab 8` bergeser dari hal. `20` → hal. `19`; `Bab 16` hal. `56` → hal. `55`; `Bab 22` + akhir dokumen hal. `99` → hal. `98`).

---

## 5. Hasil Inspeksi Kualitas Publikasi

Inspeksi terarah dilakukan via `PyMuPDF` (`fitz`) dan peninjauan visual halaman hasil render (`4`, `16`, `17`, `19`, `22`, `23`, `40`, `56`, `92`, `98`):
- **Penghapusan SMTP:** Terkonfirmasi bersih (`SMTP_TEXT_PAGES: []`, `SMTP_BOOKMARKS: []`).
- **Urutan Screenshot-First:** Terkonfirmasi di `7.4` (`hal. 16`), `7.5` (`hal. 17`), `8.1` (`hal. 19`), `9.1` (`hal. 22–23`), `12` (`hal. 40`), `16.2` (`hal. 56`), dan `19.5` (`hal. 92`) — setiap screenshot tampil tepat setelah judul/tujuan sebelum instruksi rinci.
- **Keterbacaan & Tata Letak:** Gambar, anotasi `#DC2626`, caption, tabel, *running header*, dan footer `Halaman X dari 98` bersih tanpa overlap, pemotongan gambar, maupun halaman kosong tak terduga.

---

## 6. Limitasi yang Diketahui (`Known Limitations`)

- Pada tangkapan layar aktual `SS-005` (`Gambar 7.4`), tab *`Riwayat Pengiriman Email (SMTP)`* masih tampak secara visual di dalam gambar UI aplikasi karena file sumber screenshot tidak boleh dimodifikasi/di-crop; deskripsi dan prosedur tab tersebut telah dihapus seluruhnya dari teks manual PDF sesuai batasan scope.
- Seluruh limitasi dokumen rilis `v1.0 Final` sebelumnya (`NBC-03`–`NBC-10`, *Buku Saku Kurir*, `[TBD]`, `MIN-10`, `MIN-11`, `APP-01`, `OBS-03`, `OBS-04`) tetap dipertahankan apa adanya.

---

## 7. Konfirmasi Integritas Scope & Kebijakan Non-Testing

- **Kode Aplikasi & Dokumen Sumber:** **Tidak ada** kode sumber aplikasi (`src/`, `server/`), fungsi email/SMTP aplikasi, file Markdown bab rilis (`00`–`08`), aset screenshot (`raw/` maupun final PNG), database, `.env`, kredensial, backup/uploads, infrastruktur staging, maupun riwayat Git yang dimodifikasi.
- **Strict No-Testing Policy:** **Tidak ada** unit test, integration test, E2E/Playwright test, browser automation, build, lint, typecheck, automated verification harness, maupun startup/runtime aplikasi yang dijalankan.
