# `26-PDF-PUBLICATION-REPORT.md`
## Laporan Publikasi PDF — SUN89 Admin User Manual `v1.0 Final`

**Tanggal Publikasi:** 19 November 2026  
**Versi Sumber Manual:** `v1.0 Final` (`Released` • *Business Review Outcome:* `Approved — No Feedback`)

---

## 1. Informasi Output PDF

| Atribut Publikasi | Keterangan |
|---|---|
| **Nama File PDF** | `SUN89-Admin-User-Manual-v1.0-Final.pdf` |
| **Lokasi Output** | `docs/user-manual/SUN89-Admin-User-Manual-v1.0-Final.pdf` |
| **Ukuran Kertas & Orientasi** | A4 Portrait (`210 mm × 297 mm`, margin `19 mm` atas/bawah & `15 mm` kiri/kanan; halaman sampul *full-bleed*) |
| **Jumlah Halaman** | **`99` halaman** (`0` halaman kosong) |
| **Ukuran File** | **`8.994.183` byte (`8.58 MB`)** |
| **Jumlah Gambar Tertanam** | **`45` screenshot PNG final** (`42/42` ID `SS-001` s.d. `SS-042`) |
| **Navigasi PDF** | **`73` Bookmark hirarkis** (*Outline Tree*) + **`111` tautan internal klik-langsung** (*Daftar Isi Interaktif & Tabel Induk*) |

---

## 2. Metode Generasi PDF

Generasi dilakukan menggunakan alur kerja publikasi terisolasi berbasis skrip sementara di direktori scratch luar repositori (`build_manual_pdf.py`), **tanpa menginstal dependensi tambahan maupun mengubah stack aplikasi**:

1. **Konversi Markdown → HTML Semantik Terpadu:** Membaca secara *read-only* dokumen sumber `00` s.d. `06`, memetakan kotak catatan (*Callout*), tabel multi-halaman (`thead { display: table-header-group; }`, `tr { break-inside: avoid; }`), tiga diagram alur *Workflow 1–3* sebagai **vektor `<svg>`** presisi tinggi (pengganti blok `mermaid` agar tajam saat dicetak), serta menyematkan ke-`45` gambar final dengan rasio aspek asli (`break-inside: avoid`).
2. **Rendering Dua-Lintas (*Two-Pass Chrome Headless Print-to-PDF*):** Merender HTML ke PDF A4 menggunakan **`Google Chrome --headless=new --print-to-pdf`** dengan flag `--no-pdf-header-footer` agar bebas teks header/footer default browser, lalu mengekstrak koordinat halaman aktual setiap tajuk untuk mengisi nomor halaman **Daftar Isi Interaktif** secara tepat pada render kedua.
3. **Post-Processing dengan `PyMuPDF` (`fitz`):** Menyematkan *running header* (`SUN89 Biro Jasa — Admin User Manual v1.0 Final` + konteks bab aktif), *running footer* (`Halaman X dari 99`), *metadata dokumen PDF*, serta **73 PDF Bookmark hirarkis**.

---

## 3. Dokumen Sumber yang Digunakan

PDF disusun murni dari tujuh file manual pengguna yang telah berstatus **Released (`v1.0 Final`)** di `docs/user-manual/`:

- `00-MASTER-USER-MANUAL.md` *(Informasi Dokumen, Log Perubahan, Konvensi, Daftar Isi, Pendahuluan, Gambaran Umum, Peran & Tanggung Jawab)*
- `01-GENERAL-APPLICATION-DAN-DASHBOARD.md` *(Bab 7–8)*
- `02-ORDER-MANAGEMENT.md` *(Bab 9–11)*
- `03-MESSENGER.md` *(Bab 12–15)*
- `04-FINANCE.md` *(Bab 16)*
- `05-MASTER-DATA-DAN-MANAJEMEN.md` *(Bab 17–18)*
- `06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md` *(Bab 19–22)*

*(Laporan historis Phase 1–6, pemetaan kerja `07`, register internal `08`, serta artefak Business Review `23`–`24` **tidak dimasukkan** sebagai isi manual pengguna agar PDF murni berfungsi sebagai panduan operasional pengguna).*

---

## 4. Penanganan Screenshot & Ilustrasi

- Seluruh **`45` file PNG final** dari `docs/user-manual/assets/screenshots/` disematkan langsung (`file:///...`) menggunakan **Light Mode** dan anotasi `#DC2626` yang sudah disetujui (**tidak menggunakan folder `raw/`**).
- Rasio aspek asli dijaga penuh (`object-fit: contain`) tanpa distorsi maupun pemotongan gambar:
  - Screenshot desktop (`1024×640` / `SS-001`): diskalakan proporsional maksimal lebar kontainer (`max-height: 106 mm`).
  - Screenshot mobile (`SS-017`–`020`, `SS-038`): dipusatkan dalam ukuran potret proporsional (`max-height: 132 mm`).
- Gambar dan caption (`*Gambar X.Y — ...*`) dibungkus dalam elemen `<figure>` beraturan `break-inside: avoid` agar keterangan gambar tidak pernah terpisah ke halaman lain.
- Tiga diagram alur kerja pada `Bab 19` (`Workflow 1`, `Workflow 2`, `Workflow 3`) dirender sebagai diagram SVG vektor bersih sehingga teks di setiap simpul alur tetap tajam pada zoom berapa pun.

---

## 5. Fitur Navigasi yang Diimplementasikan

- **Halaman Sampul Profesional (`Hal 1`):** Menampilkan identitas `SUN89 Admin User Manual v1.0 Final (Released)`, status review bisnis `Approved — No Feedback`, cakupan bab, target peran, dan catatan transparansi keterbatasan rilis.
- **Daftar Isi Interaktif (`Hal 4–5`):** Memuat tautan klik-langsung (`<a href="#...">`) lengkap dengan *dot leaders* dan nomor halaman aktual bagi `Bagian 1–5`, `Bab 7–22`, dan seluruh subbab `7.1`–`22.3`.
- **PDF Bookmarks / Outline (`73` entri):** Tersusun hirarkis mulai dari `Sampul`, `Bagian 1–5`, `Bab 7–22`, hingga subbab untuk navigasi panel samping di pembaca PDF mana pun.
- **Header & Footer Konsisten (`Hal 2–99`):** Menunjukkan judul manual, nama bab aktif pada kanan atas, status `v1.0 Final (Released)`, dan nomor halaman `Halaman X dari 99`.

---

## 6. Hasil Inspeksi Kualitas Publikasi

Pemeriksaan ringan dilakukan pasca-generasi menggunakan ekstraksi metadata `PyMuPDF` dan inspeksi visual halaman representatif hasil render PNG (halaman `1`, `2`, `3`, `4`, `5`, `11`, `27`, `44`, `46`, `56`, `64`, `83`, `89`, `96`, `98`, `99`):

| Aspek Pemeriksaan | Hasil Inspeksi |
|---|---|
| **Keberadaan & Ukuran PDF** | Ada di `docs/user-manual/SUN89-Admin-User-Manual-v1.0-Final.pdf` (`8.58 MB` / `99` halaman). |
| **Kelengkapan Gambar (`SS-001`–`SS-042`)** | `45/45` gambar tertanam penuh; `0` gambar hilang, `0` tautan path rusak, teks & anotasi `#DC2626` terbaca jelas. |
| **Daftar Isi & Bookmark** | `73` bookmark Level 1–3 mengarah tepat secara monoton (`Bagian 1` hal. `2` → `Bab 7` hal. `11` → `Bab 16` hal. `56` → `Bab 22` hal. `98`). |
| **Tabel & Diagram** | Header tabel panjang terulang rapi pada halaman lanjutan; pemecahan kata pada tabel dan kontras badge kode pada header gelap `22.1` sudah dirapikan (`page 89` & `98`); `Workflow 1–3` SVG tajam. |
| **Halaman Kosong & Overflow** | `BLANK_PAGES: []` (`0` halaman kosong); seluruh halaman akhir (`99`) bersih tanpa pemotongan tepi. *(Catatan ringan: 4 baris terakhir konvensi `Bagian 1` berada di awal halaman 3 sebelum halaman Daftar Isi)*. |

---

## 7. Limitasi yang Tetap Dipertahankan

Sesuai ketentuan rilis **`v1.0 Final`**, PDF mempertahankan apa adanya tanpa menyembunyikan atau mengubah informasi berikut:
- Keputusan bisnis terbuka **`NBC-03` s.d. `NBC-10`**, rencana **Buku Saku Kurir (`NBC-11`)**, serta penanda **`[TBD]`** di dalam teks manual.
- Karakteristik visual screenshot tertunda yang terdokumentasi di laporan kualitas (`MIN-10`, `MIN-11`, `APP-01`, `OBS-03`, `OBS-04`).
- Judul subbab `Screenshot Placeholder` pada teks Markdown sumber dipertahankan apa adanya agar isi dokumen PDF identik dengan versi Markdown yang telah dirilis *(sedangkan gambar aktual sudah tampil tepat di bawahnya)*.

---

## 8. Konfirmasi Integritas Scope & Kebijakan Non-Testing

- **Integritas Konten & Kode:** Tidak ada satu pun file bab manual (`00`–`08`), file screenshot (`raw/` maupun final PNG), kode sumber aplikasi, database (`server/data/database.sqlite` maupun staging DB), `.env`, kredensial, backup/uploads, infrastruktur staging, maupun riwayat Git yang dimodifikasi. Skrip sementara dan preview PNG disimpan di direktori scratch luar repositori (`0` artefak sementara tertinggal di `docs/user-manual/`).
- **Strict No-Testing Policy:** Tidak ada unit test, integration test, E2E test, Playwright, browser automation testing, build, lint, typecheck, automated verification harness, maupun startup/runtime aplikasi yang dijalankan dalam tugas publikasi PDF ini.
