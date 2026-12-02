# Paket Dokumentasi User Manual — Admin SUN89 Biro Jasa (`v1.0 Final`)

Direktori ini memuat rilis resmi **SUN89 Admin User Manual (`v1.0 Final — Released`)** berikut dokumen referensi inti, artefak *Business Review*, dan arsip historis laporan Phase 1–6.

| Atribut Rilis | Keterangan |
|---|---|
| **Documentation Version** | `v1.0` (`v1.0 Final`) |
| **Release Status** | `Final` |
| **Documentation Status** | `Released` |
| **Business Review Outcome** | `Approved — No Feedback` *(identitas peninjau, tanda tangan formal, & tanggal review spesifik: `Not recorded`)* |
| **Transparansi Limitasi** | `NBC-01`, `NBC-02`, & `NBC-11 (Tema Light Mode)` berstatus **Final Approved**; butir `NBC-03`–`NBC-10`, **Buku Saku Kurir (`NBC-11`)**, `[TBD]`, serta temuan teknis/editorial tertunda (`MIN-10`, `MIN-11`, `APP-01`, `OBS-03`, `OBS-04`) tetap dicatat terbuka secara transparan pada register terkait. |

## Paket Utama User Manual yang Dirilis (`v1.0 Final — Released`)

- **`SUN89-Admin-User-Manual-v1.0-Final.pdf`** *(berkas PDF hasil kompilasi tidak disimpan di Git; gunakan bab sumber Markdown `00`–`06` berikut aset `assets/screenshots/`)* — **Versi Publikasi PDF Resmi (`v1.0 Final`, `98` halaman A4, `8.55 MB`)**: kompilasi seluruh isi manual (`Bagian 1–5` & `Bab 7–22`) dengan tata letak *screenshot-first* dan tanpa seksi log `Riwayat Pengiriman Email (SMTP)`.
- **`SUN89-Admin-User-Manual-v1.0-Final-30-Page.pdf`** *(berkas PDF hasil kompilasi tidak disimpan di Git)* — **Edisi PDF Padat Tepat 30 Halaman (`v1.0 Final`, `30` halaman A4 dua kolom, `8.45 MB`)**: hasil *layout optimization* dari sumber manual yang sama *(laporan: [`28-30-PAGE-CONDENSATION-REPORT.md`](./28-30-PAGE-CONDENSATION-REPORT.md))*.

1. **[00-MASTER-USER-MANUAL.md](./00-MASTER-USER-MANUAL.md)** — Cover, Informasi Dokumen, **Finalized Table of Contents**, Pendahuluan, Gambaran Umum Sistem, serta Peran & Tanggung Jawab (4 Role).
2. **[01-GENERAL-APPLICATION-DAN-DASHBOARD.md](./01-GENERAL-APPLICATION-DAN-DASHBOARD.md)** — **Bab 7** (Login/Logout, Navigasi, LiveSync, Tema, Penjaga Halaman, Preferensi Tabel, Profil, Notifikasi, Pengaturan) & **Bab 8** (Dashboard Utama).
3. **[02-ORDER-MANAGEMENT.md](./02-ORDER-MANAGEMENT.md)** — **Bab 9** (Buat Order Baru & Estimasi), **Bab 10** (Order Tracking Stage 1–8 lengkap per tahap), **Bab 11** (Rekap Order / Order History).
4. **[03-MESSENGER.md](./03-MESSENGER.md)** — **Bab 12** (Dashboard Messenger — bab tersendiri), **Bab 13** (Messenger Workspace: Daftar Tugas, Antar/Jemput, Proses Samsat, Pengajuan Biaya), **Bab 14** (Messenger Task), **Bab 15** (Messenger History).
5. **[04-FINANCE.md](./04-FINANCE.md)** — **Bab 16** (Pembahasan individual 8 submodul Finance: Profit, Kas Messenger, Kas Kantor, Data Penjualan + Form 3-Tab & Detail, Belum & Kurang Bayar, Profit Terpending, Cashback Terpending, Laba Rugi, serta Referensi Cetak & Ekspor).
6. **[05-MASTER-DATA-DAN-MANAJEMEN.md](./05-MASTER-DATA-DAN-MANAJEMEN.md)** — **Bab 17** (Master Data: Layanan, Wilayah & Samsat, Metode Pembayaran, Biaya Layanan & Kalkulator, Harga Dasar Samsat) & **Bab 18** (Manajemen: Karyawan, Pengguna Internal & Pelanggan Web, Hak Akses, Riwayat Aktivitas / Audit Log).
7. **[06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md](./06-WORKFLOW-FAQ-GLOSSARY-APPENDIX.md)** — **Bab 19** (Workflow 1–5 Lintas Modul), **Bab 20** (FAQ & Troubleshooting), **Bab 21** (Glossary), **Bab 22** (Appendix & Reference).

## Dokumen Referensi Inti & Pengesahan Rilis (`07`–`08`, `25`)

8. **[07-SCREENSHOT-MAPPING.md](./07-SCREENSHOT-MAPPING.md)** — Pemetaan final `SS-001` s.d. `SS-042`, penamaan file baku, viewport/tema, & status capture Phase 3.
9. **[08-NEEDS-BUSINESS-CONFIRMATION.md](./08-NEEDS-BUSINESS-CONFIRMATION.md)** — Register `NBC-01` s.d. `NBC-11` *(keputusan final pada `NBC-01`, `NBC-02`, `NBC-11 Tema`; status tetap **Pending Business Approval** pada `NBC-03`–`NBC-10` & `Buku Saku Kurir`)*.
10. **[25-PHASE6-V1-FINAL-RELEASE-REPORT.md](./25-PHASE6-V1-FINAL-RELEASE-REPORT.md)** — **Laporan Rilis Final `v1.0 Final` (Phase 6)**: penutupan hasil *Business Review* (`Approved — No Feedback`), inventaris paket manual rilis, cakupan screenshot (`42/42` ID / `45` PNG), daftar limitasi terbuka (`NBC-03`–`NBC-10`, `MIN-10`, `MIN-11`, `APP-01`, `OBS-03`, `OBS-04`), serta konfirmasi batas scope.
11. **[26-PDF-PUBLICATION-REPORT.md](./26-PDF-PUBLICATION-REPORT.md)** — **Laporan Publikasi PDF (`SUN89-Admin-User-Manual-v1.0-Final.pdf`)**: metode generasi Chrome + PyMuPDF, hasil inspeksi awal `99` halaman / `45` gambar / `73` bookmark, penanganan tabel & diagram, serta konfirmasi integritas sumber.
12. **[27-PDF-PUBLICATION-REVISION-REPORT.md](./27-PDF-PUBLICATION-REVISION-REPORT.md)** — **Laporan Revisi Publikasi PDF (`98` halaman, `8.55 MB`)**: penghapusan seksi `Riwayat Pengiriman Email (SMTP)` di level render PDF (`0` kemunculan SMTP), penataan ulang *screenshot-first* (`Judul → Tujuan → Screenshot → Penjelasan`), serta kalkulasi ulang TOC & bookmark tanpa mengubah dokumen sumber `.md`.
13. **[28-30-PAGE-CONDENSATION-REPORT.md](./28-30-PAGE-CONDENSATION-REPORT.md)** — **Laporan Pemadatan PDF 30 Halaman (`30` halaman, `8.45 MB`)**: spesifikasi tata letak dua kolom A4, ukuran huruf & margin, skala `45` screenshot & `3` diagram vektor, hasil audit keutuhan konten `100%`, inspeksi keterbacaan visual, serta batasan teknis edisi padat.

## Dokumentasi Historis Proses & Laporan Teknis (Phase 1–4)

> Dokumen `09` s.d. `22` di bawah ini dipertahankan utuh sebagai jejak historis proses penyusunan, persiapan staging, produksi screenshot, audit kualitas, remediasi editorial, dan kesiapan rilis RC.

12. **[09-PHASE2-DRAFTING-SUMMARY.md](./09-PHASE2-DRAFTING-SUMMARY.md)** — Ringkasan hasil drafting Phase 2.
13. **[10-SCREENSHOT-PRODUCTION-STANDARD.md](./10-SCREENSHOT-PRODUCTION-STANDARD.md)** — Standar visual screenshot (**Light Mode — Approved Final**, `1440×900` / `390×844`, anotasi, penamaan file), **Security & Data Masking Standard**, & evaluasi **Buku Saku Kurir**.
14. **[11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md](./11-FINANCE-SYNTHETIC-SCREENSHOT-SCENARIOS.md)** — 10 Skenario Data Sintetis Finance (`FIN-SCN-01` s.d. `FIN-SCN-10`) & pemisahan kebijakan bisnis (`NBC-10`).
15. **[12-PRE-PHASE3-ALIGNMENT-AND-READINESS.md](./12-PRE-PHASE3-ALIGNMENT-AND-READINESS.md)** — Laporan **NBC Decision Alignment (`NBC-01`..`NBC-11`)** & **Phase 3 Readiness Assessment**.
16. **[13-PHASE3-SCREENSHOT-PRODUCTION-REPORT.md](./13-PHASE3-SCREENSHOT-PRODUCTION-REPORT.md)** — Laporan eksekusi **Phase 3**, keputusan bisnis final yang telah diintegrasikan, hasil percobaan capture, & rincian limitasi teknis per ID (`SS-001`..`SS-042`).
17. **[14-PHASE3-5-STAGING-ENVIRONMENT-PREPARATION-REPORT.md](./14-PHASE3-5-STAGING-ENVIRONMENT-PREPARATION-REPORT.md)** — Laporan **Phase 3.5**: analisis arsitektur *read-only*, isolasi database, evaluasi *Stop Conditions*, spesifikasi dataset sintetis, & matriks kesiapan 42 ID screenshot.
18. **[15-PHASE3-6A-STAGING-INFRASTRUCTURE-REPORT.md](./15-PHASE3-6A-STAGING-INFRASTRUCTURE-REPORT.md)** — Laporan **Phase 3.6A**: implementasi infrastruktur staging terisolasi (`stagingInit.ts`, `staging-orchestrator.cjs`, fail-closed safeguards `env.ts`/`db.ts`/`vite.config.ts`, dan port `3100`/`3101`).
19. **[15-PHASE3-6B-SYNTHETIC-DATASET-PREPARATION-REPORT.md](./15-PHASE3-6B-SYNTHETIC-DATASET-PREPARATION-REPORT.md)** — Laporan **Phase 3.6B**: persiapan dataset sintetis Layer A/B/C (`FIN-SCN-01`..`10`, Stage `1`–`8`, Messenger Hybrid, dokumen ber-watermark, & kesiapan `SS-001`..`SS-042`).
20. **[16-PHASE3-7-PRE-CAPTURE-STAGING-FIXES-REPORT.md](./16-PHASE3-7-PRE-CAPTURE-STAGING-FIXES-REPORT.md)** — Laporan **Phase 3.7**: perbaikan UI/API terisolasi pra-capture untuk `SS-001` (Light Mode staging), `SS-017` (Open Pool API), `SS-038` (`MessengerDashboardView`), & `SS-027` (`?demoDrafts=1`).
21. **[17-PHASE3-BATCH-A-SCREENSHOT-PRODUCTION-REPORT.md](./17-PHASE3-BATCH-A-SCREENSHOT-PRODUCTION-REPORT.md)** — Laporan **Phase 3 Screenshot Production — Batch A (`SS-001`–`SS-022`)**: checkpoint recovery, inventaris `23` aset PNG aktual (`raw/` + `screenshots/`), anotasi `#DC2626`, integrasi ke Bab `01`–`03`, serta verifikasi isolasi staging.
22. **[18-PHASE3-BATCH-A-QUALITY-REVIEW.md](./18-PHASE3-BATCH-A-QUALITY-REVIEW.md)** — **Quality Review Audit Batch A (`SS-001`–`SS-022`)**: rekonsiliasi inventaris, evaluasi visual & anotasi `#DC2626`, kecocokan instruksi chapter `01`–`03`, pemeriksaan privasi/masking, dan kategorisasi temuan UI tertunda.
23. **[19-PHASE3-BATCH-B-SCREENSHOT-PRODUCTION-REPORT.md](./19-PHASE3-BATCH-B-SCREENSHOT-PRODUCTION-REPORT.md)** — Laporan **Phase 3 Screenshot Production — Batch B (`SS-023`–`SS-042`)**: inventaris lengkap `20` ID (`22` file PNG aktual), integrasi ke Bab `03`–`06`, temuan visual aktual, verifikasi privasi/staging, serta rekap keseluruhan **Phase 3 (`42/42` ID / `45` file PNG)**.
24. **[20-PHASE3-BATCH-B-QUALITY-REVIEW.md](./20-PHASE3-BATCH-B-QUALITY-REVIEW.md)** — **Quality Review Audit Batch B (`SS-023`–`SS-042`)**: rekonsiliasi `22` aset PNG Batch B (`45/45` total Phase 3), audit visual & anotasi `#DC2626`, pemeriksaan integrasi Bab `03`–`06`, verifikasi privasi (`CLEAR`), register temuan (`0 CRITICAL`, `0 MAJOR`, `11 MINOR`), dan keputusan kesiapan **`READY WITH MINOR FINDINGS`**.
25. **[21-PHASE3-EDITORIAL-REMEDIATION-REPORT.md](./21-PHASE3-EDITORIAL-REMEDIATION-REPORT.md)** — **Editorial Remediation Pass (`MIN-01`–`MIN-09`)**: penyelarasan caption (`SS-028`, `SS-035`) dan redaksi narasi UI aktual (`03-MESSENGER.md`, `04-FINANCE.md`, `05-MASTER-DATA-DAN-MANAJEMEN.md`) (`9/9 RESOLVED`).
26. **[22-PHASE4-MANUAL-FINALIZATION-AND-RELEASE-READINESS.md](./22-PHASE4-MANUAL-FINALIZATION-AND-RELEASE-READINESS.md)** — **Laporan Finalisasi & Kesiapan Rilis (`v1.0 RC`)**: hasil *cross-document consistency review* (`Bab 7`–`22`, `07`, `08`, `README`), daftar koreksi Phase 4, register *deferred findings*, dan penetapan status Release Candidate sebelumnya.

## Artefak Business Review Stakeholder (Phase 5 — Historis Review)

> Dokumen `23` dan `24` di bawah ini adalah **artefak proses Business Review** sebelum penetapan `v1.0 Final`, disimpan sebagai catatan pendukung dan **bukan bagian isi operasional manual yang dirilis**.

27. **[23-BUSINESS-REVIEW-PACKAGE.md](./23-BUSINESS-REVIEW-PACKAGE.md)** — **Business Review Package (`v1.0 RC`)**: paket pengantar eksekutif bagi manajemen, SVP, Operasional, & Finance saat fase review pemangku kepentingan.
28. **[24-BUSINESS-REVIEW-FEEDBACK-TEMPLATE.md](./24-BUSINESS-REVIEW-FEEDBACK-TEMPLATE.md)** — **Templat Umpan Balik Business Review**: templat formulir review stakeholder *(review ditutup dengan hasil `Approved — No Feedback`)*.
