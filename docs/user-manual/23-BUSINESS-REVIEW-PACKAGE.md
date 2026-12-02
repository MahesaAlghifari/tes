# BUSINESS REVIEW PACKAGE (`v1.0 RC`)
## SUN89 Biro Jasa Admin User Manual

---

## A. Cover & Review Status

| Atribut Paket Review | Keterangan |
|---|---|
| **Judul Dokumen Target** | SUN89 Admin User Manual |
| **Versi Dokumentasi** | `v1.0 RC` (*Release Candidate*) |
| **Status Paket Review** | `Ready for Business Review` |
| **Status Persetujuan Bisnis** | **`Pending Business Approval`** *(Belum disahkan secara bisnis untuk butir terbuka `NBC-03`–`NBC-10` & `NBC-11` Booklet Kurir)* |
| **Tanggal Penyusunan Paket** | 19 November 2026 |
| **Tujuan Review** | Memfasilitasi Manajemen, Supervisor (SVP), Tim Operasional, Tim Finance, dan koordinator lapangan untuk memeriksa kesesuaian alur kerja manual dengan praktik operasional aktual serta menetapkan keputusan bisnis formal atas butir kebijakan yang masih terbuka. |
| **Ruang Lingkup Review** | Seluruh isi **SUN89 Admin User Manual (`v1.0 RC`)**: `00-MASTER-USER-MANUAL.md`, Bab `7`–`22` (`01` s.d. `06`), serta daftar konfirmasi kebijakan pada `08-NEEDS-BUSINESS-CONFIRMATION.md`. |

> **Pemisahan Status Kesiapan vs Persetujuan Bisnis**:
> Secara **kelengkapan dokumentasi teknis dan visual (`v1.0 RC`)**, manual telah lengkap, terintegrasi dengan `42/42` ID screenshot aktual (`45` gambar Light Mode), dan telah lolos review kualitas serta penyelarasan lintas bab. Namun secara **pengesahan kebijakan bisnis**, dokumen ini berstatus **`Pending Business Approval`** sampai pemangku kepentingan terkait memberikan hasil review dan memutuskan butir kebijakan `NBC-03` s.d. `NBC-10` serta kebijakan penerbitan *Buku Saku Kurir* (`NBC-11`).

---

## B. Executive Summary

- **Apa yang Didokumentasikan:** Panduan operasional end-to-end bagi empat peran internal (**SVP**, **Admin Operasional**, **Finance**, dan **Messenger/Kurir**) dalam menggunakan sistem **Admin SUN89 Biro Jasa**, mulai dari penerimaan pesanan (loket maupun Website Pelanggan), pelacakan proses 8 tahap (`Stage 1`–`Stage 8`), aktivitas lapangan kurir, pengelolaan kas dan laporan keuangan, hingga pengaturan tarif master dan jejak audit keamanan.
- **Alur Kerja Utama yang Tercakup:**
  1. **Order Processing Lifecycle**: Buat Order (`Antar Jemput` vs `Datang Langsung`) → Verifikasi → Penjadwalan → Verifikasi Dokumen → Proses Samsat → Verifikasi Ulang Biaya → Supervisi SVP (`Stage 6`) → Pengantaran → Selesai & Arsip (**Rekap Order**).
  2. **Messenger Hybrid Workflow**: Penugasan langsung Admin & Kolam Tugas Terbuka (*Self-Claim Pool*), antar/jemput dokumen, update biaya komponen Samsat, serta pengajuan klaim biaya operasional (*Reimbursement*).
  3. **Finance & Reconciliation Workflow**: Pencatatan **Data Penjualan** (multi-draft), penagihan **Belum & Kurang Bayar**, penahanan **Profit Terpending** (`S > T` atau biaya belum final), pengelolaan **Cashback Terpending / Customer Refund**, **Kas Messenger**, **Kas Kantor**, laporan **Profit**, dan **Laba Rugi** berstandar akuntansi terisolasi.
  4. **Master Data & Security Governance**: Pengelolaan 8 layanan kanonis, 514 wilayah & kantor Samsat, metode bayar, harga dasar/jasa, akun staf/pelanggan web, matriks hak akses, dan **Audit Trail Imutabel**.
- **Cakupan Screenshot & Kelengkapan Dokumentasi:** Sebanyak **`42/42` ID screenshot (`45` file PNG Light Mode dengan anotasi `#DC2626`)** telah terpasang di seluruh bab terkait (`0` placeholder gambar tersisa) berdasarkan laporan Phase 3 & Phase 4.
- **Keputusan yang Sudah Final:** **`NBC-01`** (*Dashboard Messenger terpisah*), **`NBC-02`** (*Penugasan kurir Hybrid*), dan **`NBC-11` (Tema)** (*Light Mode untuk seluruh tangkapan layar*).
- **Keputusan yang Masih Memerlukan Konfirmasi Bisnis:** **`NBC-03` s.d. `NBC-10`** (penyeragaman istilah mutasi, target SLA hari per layanan, pengecualian berkas Stage 3, batas toleransi selisih biaya `S > T`, SOP batal/koreksi/rollback order, kebijakan serah terima dokumen untuk order belum lunas, kebijakan 2FA/sesi/reset sandi, jadwal tutup buku & SOP permohonan *Void*) serta rencana penerbitan **Buku Saku Kurir** (`NBC-11`).
- **Persetujuan yang Diharapkan:** Konfirmasi bahwa alur operasional dan batasan wewenang di manual sudah mencerminkan praktik yang diinginkan perusahaan, disertai keputusan tertulis atas butir `NBC-03`–`NBC-10` melalui formulir [24-BUSINESS-REVIEW-FEEDBACK-TEMPLATE.md](./24-BUSINESS-REVIEW-FEEDBACK-TEMPLATE.md).

---

## C. Manual Coverage Overview

| Area Fungsional | Cakupan Materi dalam Manual | Fokus Utama untuk Reviewer Bisnis | Referensi Dokumen & Bab |
|---|---|---|---|
| **1. General Application & Dashboard** | Login/logout Desktop & Mobile, navigasi sidebar, indikator *LiveSync*, profil pengguna, notifikasi + riwayat SMTP, pengaturan 2FA/ubah sandi, serta metrik & kalender Dashboard Utama. | Memastikan jalur masuk/keluar, kewenangan reset sandi oleh Admin/SVP, pengaturan notifikasi sistem, serta kejelasan KPI di Dashboard Utama. | [00-MASTER-USER-MANUAL.md](./00-MASTER-USER-MANUAL.md) *(Bagian 1–6)* & [01-GENERAL-APPLICATION-DAN-DASHBOARD.md](./01-GENERAL-APPLICATION-DAN-DASHBOARD.md) *(Bab 7–8, `SS-001`–`SS-006`)* |
| **2. Order Management** | Pembuatan order 2-langkah, estimasi otomatis, jalur `Antar Jemput` vs `Datang Langsung`, 8 tahap `Order Tracking` termasuk kunci `Stage 6 Supervisi` khusus SVP, serta `Rekap Order` (`Order History`) & cetak riwayat A4. | Memeriksa akurasi tahapan Stage 1–8, kecukupan bukti dokumen `BEFORE`/`AFTER`, aturan batal/revisi order (`NBC-07`), syarat SLA (`NBC-04`), dokumen wajib (`NBC-05`), & serah terima saat belum lunas (`NBC-08`). | [02-ORDER-MANAGEMENT.md](./02-ORDER-MANAGEMENT.md) *(Bab 9–11, `SS-007`–`SS-016`)* |
| **3. Messenger** | **Dashboard Messenger** (counter & KPI pribadi kurir), **Messenger Workspace** mobile (4 tab eksekusi & klaim), **Messenger Task** desktop (penugasan, `Alihkan`, `Ambil Alih`), serta **Messenger History** (direktori & audit kinerja/klaim kurir). | Mengonfirmasi kelancaran alur kurir di lapangan, mekanisme ambil/serah tugas ke kantor (*Right of First Refusal*), pengajuan klaim biaya, serta apakah diperlukan booklet terpisah untuk kurir (`NBC-11`). | [03-MESSENGER.md](./03-MESSENGER.md) *(Bab 12–15, `SS-017`–`SS-022`, `SS-038`)* |
| **4. Finance** | 8 submodul terpisah: Profit, Kas Messenger (+ persetujuan & cairkan klaim), Kas Kantor, Data Penjualan (+ form multi-draft & detail), Belum & Kurang Bayar (+ Invoice/Kwitansi A5 & gembok Stage 5+6), Profit Terpending, Cashback Terpending (+ Customer Refund & Void SVP), Laba Rugi (+ drill-down), serta ekspor CSV/PDF. | Memverifikasi kebijakan akuntansi titipan Samsat (*Pass-Through*), aturan gembok pelunasan & pencairan refund, batas otorisasi **SVP** untuk aksi *Void*, batas toleransi `S > T` (`NBC-06`), & SOP tutup buku/permohonan Void (`NBC-10`). | [04-FINANCE.md](./04-FINANCE.md) *(Bab 16, `SS-023`–`SS-031`, `SS-039`)* |
| **5. Master Data & Management** | **Master Data**: 8 layanan kanonis, 514 wilayah & kantor Samsat (Kepmendagri 2025), metode pembayaran aktif/nonaktif, biaya layanan/aturan estimasi, & harga dasar Samsat. **Manajemen**: karyawan, pengguna staf & pelanggan web, matriks hak akses per modul, serta audit trail imutabel. | Memastikan kesesuaian penamaan layanan mutasi (`NBC-03`), kelengkapan daftar syarat dokumen per layanan, aturan harga khusus daerah vs nasional, serta batas kewenangan antar peran (`RBAC` dan `Hapus Permanen` khusus SVP). | [05-MASTER-DATA-DAN-MANAJEMEN.md](./05-MASTER-DATA-DAN-MANAJEMEN.md) *(Bab 17–18, `SS-032`–`SS-036b`, `SS-040`–`SS-042`)* |
| **6. Workflow, FAQ, Glossary & Appendix** | Diagram & tabel alur lintas modul (**Workflow 1–5**), 14 Tanya-Jawab kendala operasional (`FAQ`), kamus istilah resmi (`Glossary`), matriks izin lintas modul, standar unggah/ekspor, & integrasi order Website Pelanggan. | Memeriksa apakah skenario lintas divisi, definisi istilah keuangan/operasional, serta matriks pembagian peran bawaan sudah selaras dengan tata kelola perusahaan. | [06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md](./06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md) *(Bab 19–22, `SS-037`)* |

---

## D. Confirmed Decisions *(Keputusan Bisnis Final Pra-Phase 5)*

Keputusan di bawah ini **telah dikonfirmasi final sebelum penyusunan paket review ini** *(berdasarkan `08-NEEDS-BUSINESS-CONFIRMATION.md` & `12-PRE-PHASE3-ALIGNMENT-AND-READINESS.md`)* dan menjadi dasar penulisan manual saat ini (bukan keputusan baru pada Phase 5):

| ID | Topik Keputusan | Keputusan Final yang Telah Disetujui | Dampak yang Sudah Diterapkan di Manual |
|---|---|---|---|
| **`NBC-01`** | **Dashboard Messenger** *(Bab 12)* | **`Option A — Approved (Final)`**: **Dashboard Messenger** ditetapkan sebagai bagian/halaman tersendiri yang mengintegrasikan counter beban tugas *real-time* dan ringkasan KPI kinerja pribadi kurir tanpa digabung ke **Messenger Workspace** atau **Messenger Task**. | Didokumentasikan pada bab tersendiri (**Bab 12 — Dashboard Messenger**) lengkap dengan screenshot mobile `/messenger/dashboard` (`SS-038`). |
| **`NBC-02`** | **Mekanisme Pengambilan Tugas Kurir** *(Bab 13.1 & Bab 14)* | **`Option A (Hybrid) — Approved (Final)`**: Sistem mendukung **Direct Assignment** (*Penugasan Khusus* Admin) sekaligus **Self-Claim Pool** (*Kolam Tugas Terbuka*), dengan tetap mempertahankan kewenangan Admin untuk melakukan **`Alihkan`** dan **`Ambil Alih`** pada **Messenger Task**. | Tercermin penuh pada narasi Bab 13.1 & Bab 14 serta tampilan hybrid aktual pada `SS-017` dan `SS-021`. |
| **`NBC-11`** *(Tema)* | **Standar Tema Visual Manual** *(Bab 7.2 & seluruh gambar)* | **`Option A — Light Mode (Approved Final)`**: Seluruh tangkapan layar panduan resmi wajib menggunakan **Light Mode** secara konsisten agar bersih dibaca maupun dicetak. *(Catatan: bagian kedua `NBC-11` mengenai penerbitan **Buku Saku Kurir PDF Terpisah** masih berstatus `Pending Business Approval` dan tercantum pada bagian peninjauan).* | Seluruh `45` file screenshot (`SS-001`–`SS-042`) telah diproduksi konsisten dalam **Light Mode**. |

---

## E. Pending Business Decisions (`NBC-03` – `NBC-10` & Terkait)

Butir berikut diekstraksi langsung dari [08-NEEDS-BUSINESS-CONFIRMATION.md](./08-NEEDS-BUSINESS-CONFIRMATION.md) dan memerlukan konfirmasi tertulis dari peninjau bisnis terkait *(kolom pemilik & keputusan akhir sengaja dibiarkan **`Pending`**)*:

| Decision ID | Decision Topic | Current Documented Context | Question Requiring Business Confirmation | Impact on Manual or Operational Workflow | Proposed Reviewer / Department | Decision Status | Decision Owner | Final Decision | Date of Decision | Notes |
|---|---|---|---|---|---|---|---|---|---|---|
| **`NBC-03`** | **Penyeragaman Istilah Layanan Mutasi** *(Bab 9, 16.4, 17.1)* | Master Layanan, Buat Order, & Biaya Layanan memakai **`Mutasi Antar Samsat`** & **`Mutasi Luar Daerah`**, sedangkan Finance Data Penjualan memakai **`Mutasi Asal Samsat`** & **`Mutasi Antar Daerah`**. Saat ini manual memakai pendekatan *Dual-Label Cross-Reference*. | Apakah di aplikasi/SOP mendatang kedua pasangan nama tersebut diseragamkan, atau pendekatan **Dual-Label Cross-Reference** sesuai label layar masing-masing modul tetap dipertahankan di manual final? | Berdampak pada konsistensi istilah lintas modul di Bab 9, 16.4, 17.1, 17.4, & Glossary. | `Product Owner / Lead Finance` *(Suggested reviewer — confirmation required)* | `Pending Business Approval` | `Pending` | `Pending` | `Pending` | Non-blocker screenshot; manual sudah menjelaskan padanan dua label tersebut. |
| **`NBC-04`** | **Target SLA Pengerjaan per Jenis Layanan** *(Bab 9 & 10)* | Order mendukung target penyelesaian (*target completion*), namun jumlah hari SLA resmi untuk masing-masing dari 8 layanan kanonis belum ditetapkan dalam manual. | Berapa hari standar komitmen layanan (*SLA*) resmi untuk tiap jenis pengurusan sebagai acuan penjadwalan tim Admin kepada pelanggan? | Mengisi tabel acuan SLA/target jadwal pada Bab 9–10 *(menggantikan catatan pending SLA)*. | `Lead Operasional / SVP` *(Suggested reviewer — confirmation required)* | `Pending Business Approval` | `Pending` | `Pending` | `Pending` | Perlu ketetapan hari per 8 layanan (`Perpanjangan 1/5 Tahun`, `Mutasi`, `Balik Nama`, dll.). |
| **`NBC-05`** | **Kebijakan Dokumen Menyusul di Stage 3** *(Bab 10.3)* | Pada **Stage 3 (`Verifikasi Dokumen`)**, sistem menampilkan daftar syarat **Wajib** dan **Opsional** sesuai snapshot **Master Layanan**. | Apakah seluruh dokumen berlabel **Wajib** dilarang keras menyusul sebelum berkas dikirim ke Samsat, atau ada pengecualian khusus dengan persetujuan Admin/SVP? | Menegaskan aturan boleh-tidaknya Admin meloloskan Stage 3 ketika berkas wajib fisik belum lengkap. | `Lead Operasional` *(Suggested reviewer — confirmation required)* | `Pending Business Approval` | `Pending` | `Pending` | `Pending` | Menentukan narasi kotak aturan (*Business Rules*) Stage 3. |
| **`NBC-06`** | **Batas Toleransi Selisih Biaya & Anomali `S > T`** *(Bab 10.5, 10.6, 16.6)* | Sistem menampilkan peringatan merah **`Melebihi Harga Dasar`** pada Stage 5/6 serta menahan transaksi **`Anomali Biaya (S > T)`** di **Profit Terpending**. | Berapa batas selisih (nominal Rupiah atau persentase) antara estimasi awal dan biaya aktual Samsat yang mewajibkan Admin menghubungi pelanggan terlebih dahulu sebelum lanjut ke Stage 6 Supervisi? | Menjadi pedoman eskalasi biaya antara Admin, Pelanggan, dan SVP sebelum persetujuan Stage 6. | `SVP / Lead Finance` *(Suggested reviewer — confirmation required)* | `Pending Business Approval` | `Pending` | `Pending` | `Pending` | Terkait aturan eskalasi revisi tagihan konsumen. |
| **`NBC-07`** | **Kebijakan Pembatalan Order, Koreksi & Peninjauan Ulang Tahap** *(Bab 10 & 19.1)* | Sistem mengenal status **`Dibatalkan`** (yang langsung membuka antrean *Customer Refund* di Cashback Terpending jika ada DP) serta aturan peninjauan ulang tahap (*Approval Invalidation*). | Bagaimana SOP resmi saat pelanggan membatalkan order di tengah proses Samsat (ketika biaya sebagian sudah keluar), mengoreksi data order berjalan, atau mengembalikan order ke tahap sebelumnya (*rollback*)? | Menentukan prosedur koordinasi Admin–SVP–Finance terkait biaya hangus/potongan refund dan koreksi data. | `SVP / Lead Operasional / Finance` *(Suggested reviewer — confirmation required)* | `Pending Business Approval` | `Pending` | `Pending` | `Pending` | Alur refund sistem sudah tergambar di `SS-039`, namun SOP potongan/kondisi lapangan perlu disahkan. |
| **`NBC-08`** | **Kebijakan Penyerahan Dokumen Hasil untuk Order Belum Lunas** *(Bab 10.7, 10.8, 16.5)* | Alur sistem memungkinkan penyelesaian **Stage 7 (`Pengantaran`)** dan **Stage 8 (`Pengurusan Selesai`)** meskipun status pembayaran masih **Belum Bayar** atau **Kurang Bayar** (tagihan tetap aktif di **Belum & Kurang Bayar**). | Apakah kebijakan perusahaan mengizinkan dokumen hasil (STNK/BPKB asli) diserahkan sebelum pelunasan (*tempo*), atau mewajibkan pelunasan terlebih dahulu kecuali klien korporat/pengecualian tertentu? | Menentukan peringatan wajib pada Stage 7 sebelum Admin menjadwalkan pengantaran kurir atau serah terima loket. | `SVP / Lead Finance` *(Suggested reviewer — confirmation required)* | `Pending Business Approval` | `Pending` | `Pending` | `Pending` | Penting untuk mitigasi risiko piutang tak tertagih. |
| **`NBC-09`** | **Kebijakan Sesi, 2FA OTP & Distribusi Kata Sandi Reset** *(Bab 7.1, 7.5, 18.2)* | Login menyediakan opsi **Ingat saya**, Pengaturan menyediakan **2FA OTP**, dan Reset Kata Sandi mengembalikan sandi menjadi 8 digit tanggal lahir (`DDMMYYYY`). | (1) Role mana saja yang diwajibkan mengaktifkan 2FA? (2) Berapa lama durasi kebijakan sesi **Ingat saya**? (3) Saluran aman apa yang ditetapkan untuk menyampaikan hasil reset kata sandi `DDMMYYYY` dan kebijakan foto profil/bio? | Melengkapi standar keamanan akun staf internal & tata kelola perubahan profil pada Bab 7 dan Bab 18.2. | `SVP / Manajemen Keamanan` *(Suggested reviewer — confirmation required)* | `Pending Business Approval` | `Pending` | `Pending` | `Pending` | Berkaitan langsung dengan keamanan akses operasional harian. |
| **`NBC-10`** | **Jadwal Tutup Buku, Limit Kas & Prosedur Pengajuan `Void`** *(Bab 16.2, 16.5, 16.7, 16.8)* | **Laba Rugi** memisahkan dana tertahan (toggle OFF); **SVP** memegang wewenang eksekusi pembatalan (**Void**). Penanda `[TBD]` juga masih ada terkait jadwal/limit operasional kas. | (1) Kapan jadwal resmi rekonsiliasi harian dan tutup buku (*closing*) bulanan? (2) Bagaimana prosedur baku pengajuan permohonan dari Finance kepada SVP untuk mengeksekusi **Void** pembayaran, reimbursement, atau cashback? (3) Adakah batas limit nominal Kas Kantor/Kas Messenger? | Mengisi SOP jadwal closing bulanan, batas limit kas (bila ditetapkan), serta alur eskalasi permohonan Void Finance → SVP. | `Lead Finance / SVP` *(Suggested reviewer — confirmation required)* | `Pending Business Approval` | `Pending` | `Pending` | `Pending` | Skenario transaksi pada manual sudah lengkap menggunakan data sintetis (`FIN-SCN-01`–`10`). |

> **Catatan Tambahan Pending Non-`NBC-03..10` dari Register Dokumen 08 & 22:**
> - **`NBC-11` *(Bagian 2 — Buku Saku Kurir)*:** Keputusan apakah manajemen menyetujui penerbitan **Buku Saku Kurir** dalam bentuk panduan ringkas PDF terpisah untuk tim kurir lapangan setelah `v1.0` disahkan *(Suggested reviewer: `Manajemen / Koordinator Operasional — confirmation required` | Status: `Pending Business Approval`)*.
> - **Penanda `[TBD]` Terkait:** Placeholder `[TBD]` di teks bab merujuk pada ketetapan jam/jadwal atau angka kebijakan di atas (`NBC-04`, `NBC-10`) yang menunggu pengisian setelah keputusan bisnis ditandatangani.

---

## F. Other Open Items *(Temuan Teknis / Editorial Tertunda — Non-Bisnis)*

Item berikut berasal dari laporan audit kualitas Phase 3 & Phase 4 (`18`, `20`, `22`). **Seluruhnya terpisah dari keputusan bisnis `NBC`** dan sengaja ditunda tanpa modifikasi screenshot maupun kode aplikasi pada rilis kandidat ini:

| Item ID | Penjelasan Temuan | Apakah Memblokir Business Review? | Perlu Tindakan Saat Ini? | Disposisi Saat Ini |
|---|---|---|---|---|
| **`MIN-10`** | Pemotongan teks minor pada tampilan UI aplikasi aktual: label judul header mobile `W..` (`SS-017`, `018`, `020`, `038`), chip filter tepi kanan di viewport `390×844`, dan dropdown `Semua Jabatar` di `SS-041`. | **Tidak** | **Tidak** | **`DEFERRED`** — Dicatat sebagai *Application UI Polish Backlog*; seluruh informasi fungsional tetap terbaca. |
| **`MIN-11`** | Horizontal table overflow pada viewport `1440×900` untuk tabel lebar 11–31 kolom (`SS-009`–`016`, `021`, `024a/b`, `025`, `026`, `029`, `030`, `035`, `039`, `041`) serta posisi kartu KPI Finance yang berada di bawah container tabel. | **Tidak** | **Tidak** | **`DEFERRED`** — Posisi scroll paling representatif telah dipilih; kolom tambahan dijelaskan pada teks prosedur manual. |
| **`APP-01`** | Thumbnail pratinjau struk pada satu kartu klaim (`REIMB-DEMO-001` di `SS-020`) menampilkan ikon gambar pecah karena bug request `<img>` aplikasi mengembalikan `401 Unauthorized`. | **Tidak** | **Tidak** | **`DEFERRED`** — Bug aplikasi minor (*Application Issue*), tidak mengganggu pemahaman alur pengajuan biaya kurir. |
| **`OBS-03`** | Lingkaran anotasi `#DC2626` pada 25 gambar memakai angka digit standar (`1`, `2`, `3`, `4`), sedangkan teks caption di bawah gambar memakai simbol Unicode (`①`, `②`, `③`, `④`). | **Tidak** | **Tidak** | **`DEFERRED (Accepted Convention)`** — Dipakai konsisten pada seluruh gambar beranotasi agar angka tetap tajam di semua penampil PDF/Markdown. |
| **`OBS-04`** *(+ Opsional Batch A)* | Beberapa dialog/sub-tab lanjutan tidak dibuatkan screenshot terpisah (`SS-004b` Tab Keamanan Akun, `SS-005b` Tab SMTP, `SS-022b` View 2 detail kurir, `SS-029` Modal Pelunasan/Cetak A5, `SS-031` Modal Drill-Down Laba Rugi). | **Tidak** | **Tidak** | **`DEFERRED (Optional)`** — Prosedur & fungsi dialog sudah dijelaskan lengkap dalam narasi bab; sub-capture dapat ditambah hanya bila diminta secara khusus pasca-RC. |

---

## G. Reviewer Instructions *(Panduan Peninjau Bisnis)*

Mohon para peninjau menelaah manual (`Bab 7`–`22`) menggunakan sudut pandang operasional dan tata kelola perusahaan dengan fokus pada 7 pertanyaan utama berikut:

1. **Kesesuaian Alur Kerja dengan Praktik Bisnis Nyata:** Apakah langkah dari pembuatan order (`Bab 9`) hingga serah terima dan arsip (`Bab 10–11`) sudah sesuai dengan alur kerja aktual SUN89 Biro Jasa?
2. **Ketepatan Batas Peran & Kewenangan (`Authorization`):** Apakah pembagian wewenang antara **SVP**, **Admin Operasional**, **Finance**, dan **Messenger/Kurir**—termasuk kunci eksklusif **SVP** pada *Stage 6 Supervisi*, aksi *Void*, dan penghapusan permanen akun—sudah tepat?
3. **Kelengkapan Prosedur Operasional:** Apakah ada langkah penting di loket, di Samsat, atau saat serah terima berkas kepada pelanggan yang belum tertulis?
4. **Kesesuaian Kebijakan Keuangan:** Apakah perlakuan *Pass-Through* pajak Samsat, penahanan **Profit Terpending**, pencairan **Cashback / Customer Refund**, serta pencatatan **Kas Messenger** & **Kas Kantor** (`Bab 16`) mencerminkan kesepakatan kebijakan keuangan perusahaan?
5. **Kesesuaian Alur Kerja Messenger & Kurir:** Apakah alur tugas lapangan (*Jemput*, *Proses Samsat*, *Jemput Hasil*, *Antar*) serta klaim operasional di aplikasi mobile (`Bab 12–15`) sudah realistis untuk dijalankan kurir sehari-hari?
6. **Penetapan Aturan Bisnis yang Masih Pending (`NBC-03`–`NBC-10` & `NBC-11` Booklet):** Mohon berikan keputusan resmi atas setiap pertanyaan terbuka pada Bagian E.
7. **Deteksi Celah Kritis:** Apakah terdapat proses bisnis kritikal atau pengecualian layanan penting yang terlewat dari seluruh 22 bab manual?

> **Catatan Fokus Review:** Peninjau **tidak perlu** memfokuskan komentar pada aspek teknis pemrograman, ukuran piksel gambar, atau tata letak UI aplikasi *(seperti yang sudah dicatat pada Bagian F)*, kecuali apabila detail tampilan tertentu langsung menghambat atau mengacaukan prosedur operasional tim di lapangan.

---

## H. Business Review Checklist

Peninjau dapat mengirimkan umpan balik **secara menyeluruh maupun parsial per bidang/departemen** *(misalnya Finance meninjau area Finance & `NBC-03/06/08/10`; Operasional meninjau Order, Messenger, Master Data & `NBC-04/05/07/11`)*. Gunakan daftar periksa berikut saat mereview:

- [ ] **General Application & Dashboard (`Bab 7–8`)** sudah ditinjau
- [ ] **Order Management (`Bab 9–11`)** sudah ditinjau
- [ ] **Messenger Workflow (`Bab 12–15`)** sudah ditinjau
- [ ] **Finance Workflow (`Bab 16`)** sudah ditinjau
- [ ] **Master Data & Manajemen (`Bab 17–18`)** sudah ditinjau
- [ ] **Batas Peran, Wewenang (`RBAC`) & Workflow Lintas Modul (`Bab 5 & Bab 19–22`)** sudah ditinjau
- [ ] **Keputusan Bisnis `NBC-03` s.d. `NBC-10` (serta `NBC-11` Buku Saku Kurir)** telah dibahas/diputuskan
- [ ] **Item `[TBD]` terkait SLA & SOP/limit operasional** telah ditindaklanjuti
- [ ] **Koreksi redaksi & umpan balik** telah ditulis di [24-BUSINESS-REVIEW-FEEDBACK-TEMPLATE.md](./24-BUSINESS-REVIEW-FEEDBACK-TEMPLATE.md)
- [ ] **Hasil Review (`Approval Outcome`)** telah dicatat

---

## I. Approval Outcome *(Formulir Hasil Peninjauan)*

Pilihan Status Hasil Review:
- `[ ] Approved` *(Disetujui penuh tanpa perubahan substantif)*
- `[ ] Approved with Minor Revisions` *(Disetujui dengan syarat perbaikan redaksional ringan)*
- `[ ] Needs Major Revision` *(Memerlukan revisi alur/kebijakan besar sebelum disahkan)*
- `[ ] Pending Business Decision` *(Review berjalan, menunggu ketetapan akhir satu/lebih butir `NBC`)*

| Field Pengesahan | Isian Peninjau *(Diisi oleh Stakeholder)* |
|---|---|
| **Nama Peninjau (`Reviewer Name`)** | *(Belum diisi)* |
| **Departemen / Jabatan (`Department / Role`)** | *(Belum diisi)* |
| **Tanggal Review (`Review Date`)** | *(Belum diisi)* |
| **Hasil Review (`Review Outcome`)** | *(Pilih salah satu dari 4 status di atas)* |
| **Syarat atau Catatan (`Conditions / Comments`)** | *(Belum diisi)* |
| **ID Keputusan Masih Terbuka (`Outstanding Decision IDs`)** | *(Mis. jika masih ada `NBC-03`–`NBC-10` belum final)* |
| **Tanda Tangan / Konfirmasi (`Approval / Sign-Off Record`)** | *(Belum diisi)* |

---

## J. Next Steps *(Alur Menuju Publikasi `v1.0 Final`)*

1. **Distribusi Paket Review:** Bagikan [00-MASTER-USER-MANUAL.md](./00-MASTER-USER-MANUAL.md) (`v1.0 RC`) bersama paket ini (`23`) dan templat umpan balik (`24`) kepada Manajemen/SVP, Lead Operasional, dan Lead Finance.
2. **Pengumpulan Umpan Balik:** Setiap peninjau mencatat temuan operasional dan posisi keputusan melalui [24-BUSINESS-REVIEW-FEEDBACK-TEMPLATE.md](./24-BUSINESS-REVIEW-FEEDBACK-TEMPLATE.md) *(mendukung pengumpulan bertahap per departemen)*.
3. **Perekaman Keputusan `NBC`:** Dokumentasikan ketetapan formal manajemen atas `NBC-03` s.d. `NBC-10` (serta keputusan *Buku Saku Kurir* pada `NBC-11`) ke [08-NEEDS-BUSINESS-CONFIRMATION.md](./08-NEEDS-BUSINESS-CONFIRMATION.md).
4. **Konsolidasi Permintaan Revisi:** Himpun seluruh perubahan redaksional, perbaikan langkah SOP, serta pengisian angka SLA/limit `[TBD]` yang telah disetujui.
5. **Penerapan Perubahan Dokumentasi yang Disetujui:** Terapkan revisi terarah ke bab manual terkait (`00`–`06`) dengan menjaga konsistensi screenshot baseline Phase 3.
6. **Targeted Documentation Review:** Lakukan pengecekan ulang terfokus pada bagian yang direvisi, kelengkapan ketetapan `NBC`, serta kebersihan penomoran/tautan.
7. **Pengesahan Bisnis Final:** Peroleh status **`Approved`** dan sign-off resmi dari pemilik proses/manajemen.
8. **Publikasi `v1.0 Final`:** Naikkan metadata versi manual dari `v1.0 RC` menjadi **`v1.0 Final`** untuk distribusi resmi dan pelatihan staf SUN89 Biro Jasa.
