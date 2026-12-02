# PHASE 3 — SCREENSHOT PRODUCTION & TECHNICAL LIMITATION REPORT

**Tanggal Laporan**: 19 November 2026  
**Ruang Lingkup**: Eksekusi Phase 3 Screenshot Production (`SS-001` s.d. `SS-042`) berdasarkan keputusan bisnis final (`NBC-11` Light Mode, `NBC-02` Hybrid, `NBC-01` Dashboard Messenger Option A) dan batasan ketat Phase 3.

---

## 1. Ringkasan Eksekutif Status Phase 3

| Metrik Produksi Screenshot | Jumlah | Keterangan |
|---|---|---|
| **Total Screenshot ID Direncanakan** | **42** (`SS-001` s.d. `SS-042`) | 37 baseline Phase 1 + 5 suplemen Phase 2. |
| **Screenshot Berhasil Diproduksi (*Captured*)** | **0** | Seluruh screenshot tertunda karena keterbatasan teknis & isolasi lingkungan data sintetis (rincian pada Bagian 3 & 4). |
| **Screenshot Disisipkan ke Manual (*Inserted*)** | **0** | Placeholder `[SCREENSHOT SS-XXX — ...]` di Bab 7–19 dipertahankan agar tidak menyisipkan gambar tidak valid / gelap / data nyata. |
| **Screenshot Masih Tertunda (*Pending*)** | **42** (`SS-001` s.d. `SS-042`) | Siap secara dokumentasi dan keputusan bisnis; menunggu penyediaan lingkungan staging sintetis terisolasi + akses aktivasi Light Mode pra-login. |

---

## 2. Keputusan Bisnis Final yang Telah Diintegrasikan ke Dokumentasi

Walaupun produksi gambar tertunda karena batasan lingkungan, ketiga keputusan bisnis yang disetujui pada Phase 3 telah diselaraskan ke seluruh dokumen manual:
1. **`NBC-11` (Option A — Light Mode Official)**: Diterapkan pada [10-SCREENSHOT-PRODUCTION-STANDARD.md](./10-SCREENSHOT-PRODUCTION-STANDARD.md), [07-SCREENSHOT-MAPPING.md](./07-SCREENSHOT-MAPPING.md), [08-NEEDS-BUSINESS-CONFIRMATION.md](./08-NEEDS-BUSINESS-CONFIRMATION.md), dan [12-PRE-PHASE3-ALIGNMENT-AND-READINESS.md](./12-PRE-PHASE3-ALIGNMENT-AND-READINESS.md).
2. **`NBC-02` (Option A — Hybrid Task Assignment Official)**: **Bab 13.1** pada [03-MESSENGER.md](./03-MESSENGER.md) diperbarui untuk menetapkan alur resmi Hybrid (*Direct Assignment* + *Self-Claim Task Pool*) sekaligus mempertahankan **`Alihkan`** dan **`Ambil Alih`** pada **Messenger Task**.
3. **`NBC-01` (Option A — Dashboard Messenger Official)**: **Bab 12** pada [03-MESSENGER.md](./03-MESSENGER.md) ditetapkan final sebagai bagian tersendiri yang mengintegrasikan counter operasional dan ringkasan kinerja kurir tanpa digabung ke **Messenger Workspace** maupun **Messenger Task**.

---

## 3. Percobaan Capture Aktual & Temuan Lingkungan Nyata

Selama Phase 3, dilakukan percobaan pengambilan screenshot awal untuk **`SS-001` (`Login Page`)** tanpa menyentuh database operasional:
- Server frontend Vite dijalankan terpisah (`npm run dev`), mendeteksi port `3000` telah terpakai di host dan membuka listener di port `3001`.
- Saat subagent browser mengakses `http://localhost:3001/login`, sistem menerima respons `HTTP 404` JSON dari proses server backend yang sudah terikat pada alamat loopback tersebut (`Endpoint 'GET /login' tidak ditemukan`).
- Selain itu, subagent browser melaporkan secara faktual bahwa eksekusi JavaScript kustom / akses langsung `localStorage.setItem('theme', 'light')` **dinonaktifkan oleh pembatasan sandbox tool browser**, sementara halaman `/login` bawaan aplikasi tidak menyediakan tombol UI pengubah tema ke **Light Mode** sebelum login.
- Sesuai aturan Phase 3, proses Vite tersebut langsung dihentikan bersih tanpa mengubah source code, `.env`, maupun database.

---

## 4. Rincian Limitasi Teknis Spesifik per Kelompok Screenshot ID

Sesuai ketentuan *"If a screenshot cannot be produced because of a genuine technical limitation, record its ID, the specific limitation and the reason. Do not attempt to fix application bugs as part of this phase"*, berikut daftar lengkap limitasi faktual:

| ID Screenshot | Kode Limitasi | Penjelasan Spesifik & Alasan Teknis / Kepatuhan Batasan Phase 3 |
|---|---|---|
| **`SS-001`** *(1 ID)* | `Lim-LightLogin` | **Ketidakmungkinan mengaktifkan Light Mode pada `/login` tanpa melanggar batasan**: Tema bawaan aplikasi adalah Dark Mode; halaman `/login` tidak memiliki tombol pengubah tema di UI; eksekusi `localStorage` via browser tool dinonaktifkan; sedangkan cara satu-satunya mengubah tema melalui tombol UI (login → klik Theme Toggle → logout) akan menulis catatan login/sesi ke database operasional (`server/data/database.sqlite`), yang dilarang keras (*DO NOT modify operational database or database records*). |
| **`SS-002` s.d. `SS-016`, `SS-018` s.d. `SS-037`, `SS-039` s.d. `SS-042`** *(39 ID)* | `Lim-NoStagingDB` | **Tidak tersedianya Database Staging Terisolasi untuk Data Sintetis (`FIN-SCN-01` s.d. `FIN-SCN-10`)**: Di workspace hanya terdapat satu SQLite database lokal (`server/data/database.sqlite`). Aturan Phase 3 secara tegas melarang: (a) memodifikasi database operasional atau record di dalamnya untuk menyuntikkan skenario `FIN-SCN-01`..`10` / akun demo (`Budi Santoso`, `Kurir Demo 01`, dsb.), (b) mengubah `.env` untuk mengalihkan koneksi ke DB staging baru, serta (c) memakai data operasional/nyata untuk screenshot manual. Oleh karena itu, halaman terautentikasi tidak dapat dicapture secara patuh. |
| **`SS-017`** *(1 ID — `Daftar Tugas` Hybrid)* | `Lim-NoStagingDB` + `Lim-HybridPoolAPI` | Selain kendala `Lim-NoStagingDB`, penemuan Phase 1 mencatat bahwa dalam mode API aktif, endpoint tugas kurir (`/api/messenger/my-tasks`) hanya mengembalikan tugas yang sudah ditugaskan ke `employeeId` kurir. Akibatnya, bagian **Kolam Tugas Terbuka (*Self-Claim Pool*)** pada skenario Hybrid yang disetujui (`NBC-02`) tidak tampil dalam mode server nyata tanpa penyesuaian kode backend (yang dilarang dilakukan pada Phase 3). |
| **`SS-038`** *(1 ID — `Dashboard Messenger` Option A)* | `Lim-NoStagingDB` + `Lim-DashMsgLayout` | Selain kendala `Lim-NoStagingDB`, counter navigasi (`Daftar Tugas`, `Antar/Jemput`, `Proses Samsat`) tampil pada tab Workspace sementara 3 KPI pribadi (`Tugas Selesai`, `Tugas Aktif`, `Klaim Cair`) tampil saat membuka tampilan Profil petugas—sehingga pengambilan `SS-038` memerlukan tangkapan multi-state / komposit di staging yang bersih. |

**Catatan Tambahan untuk Aksesibilitas & Anotasi:**
- Seluruh 42 screenshot manual membutuhkan pipeline penyimpanan aset PNG beranotasi (kotak merah `#DC2626` dan nomor ① ② ③) ke `docs/user-manual/assets/screenshots/SS-XXX-*.png` setelah tangkapan mentah bersih diambil di viewport `1440×900` dan mobile `390×844`.

---

## 5. Prasyarat untuk Membuka Blokir Eksekusi Capture Berikutnya

Agar seluruh 42 screenshot (`SS-001` s.d. `SS-042`) dapat diproduksi 100% sesuai standar di sesi lanjutan:
1. **Lingkungan Staging Terpisah (Out-of-Band dari DB Operasional)**: Sediakan instance server + database staging khusus yang sudah ter-*seed* penuh dengan akun demo dan 10 skenario sintetis **`FIN-SCN-01` s.d. `FIN-SCN-10`** tanpa menyentuh `server/data/database.sqlite`.
2. **Aktivasi Light Mode Awal & Resolusi Mobile**: Sediakan profil browser bersih ber-`theme=light` (atau toggle UI setelah login di DB staging tersebut lalu logout untuk capture `SS-001`) serta dukungan capture viewport `1440×900` & `390×844`.
3. **Penanganan Khusus `SS-017` (Hybrid Pool) & `SS-038`**: Pastikan mekanisme staging/perbaikan API mengizinkan tampilan *Kolam Tugas Terbuka* pada `Daftar Tugas` sebelum capture `SS-017`, sehingga gambar sepenuhnya mencerminkan workflow Hybrid yang telah disetujui.
