# SUN89 Admin — Technical Handbook (v1.0)

Publikasi terpadu satu berkas PDF A4 berbahasa Indonesia yang mengonsolidasikan arsitektur teknis, skema basis data, alur bisnis, integritas keuangan, audit keamanan statis, operasional *deployment*, kontrak domain API, serta registri lengkap temuan dan ketidakpastian sistem **Admin SUN89 — Biro Jasa Management System**.

---

## 1. Tujuan & Posisi Dokumen dalam Ekosistem Dokumentasi

| Artefak Dokumentasi | Lokasi | Peran & Audiens |
| --- | --- | --- |
| **Technical Handbook (`v1.0`, Phase K)** | `SUN89-Admin-Technical-Handbook-v1.0.pdf` *(kompilasi PDF dikeluarkan dari Git; bangun ulang lewat `scripts/build_handbook.py`)* | **Referensi kerja utama** (`108` halaman A4) untuk orientasi cepat dan panduan harian lintas tim (*Architects, Backend/Frontend Engineers, DevOps/SRE, Security Reviewers, & Engineering Leadership*). |
| **Publikasi Lengkap 4 Jilid (Phase J)** | `docs/technical-documentation/publication/source/` *(PDF kompilasi dikeluarkan dari Git)* | Edisi cetak penuh `524` halaman dari seluruh dokumen `01`–`70` beserta semua 66 diagram vektor dan lampiran penuh. |
| **Korpus Primer *Source of Truth* (`01`–`70`)** | [`../../README.md`](../../README.md) | Sumber kebenaran primer tingkat kode baris per baris (`555` kolom SQLite pada `08`, `183+22` spesifikasi API pada `32`–`36`, dan rincian penuh `65`–`70`). |

---

## 2. Struktur Isi Handbook (`108` Halaman)

| Bagian | Bab / Lampiran | Cakupan Utama |
| --- | --- | --- |
| **Front Matter** | Sampul, `Daftar Isi`, Kata Pengantar (`#ch-00`) | Tujuan buku, batasan inspeksi statis (`UNK-REG-28..32`), & panduan jalur baca per peran. |
| **Part I — System Overview** | Bab 1–2 | Konteks bisnis biro jasa, aktor internal/publik, batas eksternal, tumpukan teknologi aktual (`package.json`), & kopling lintas-pohon `server/src -> src/`. |
| **Part II — Technical Architecture** | Bab 3–6 | Dual-shell SPA, pola *Repository* vs *Direct Fetch*, *LiveSyncManager*, 18 router Express, 43 tabel SQLite (ringkasan 20 tabel inti, 19 kolom JSON, 4 jalur migrasi), 4 domain ERD (`D-07-02..05`), & siklus request 18 langkah (`D-23-01`). |
| **Part III — Business Workflows** | Bab 7–10 | Identitas kanonis, 34 modul + 8 stage RBAC, serah terima lintas-peran `H1–H7` (`D-19-01`), siklus Order Stage 1–8 & *Rollback* (`D-47-01/02`, `D-25-01`), tarif 4-gerbang, 13 rumus `EST-*` (`D-48-01`), 4 aturan `COGS-*` (`D-49-01`), & siklus kurir `BD-WF-01` (`D-15-01`). |
| **Part IV — Financial System** | Bab 11–12 | Model pembukuan empat-buku, *Read-Time Enrichment* (`D-27-01`), 7 kelompok rumus `FIN-*` beserta ilustrasi numerik, OCC + `PayoutIntentManager`, alur void/delete (`D-16-01`), & analisis `BL-DISC-15/18/27/17/06`. |
| **Part V — Security & Reliability** | Bab 13–15 | Arsitektur keamanan (`D-39-01`), siklus JWT (`D-40-01`), RBAC (`D-41-01`), 6 *Rate Limiter*, batas API publik (`D-43-01`), seluruh 24 temuan `SEC-01..24`, rantai risiko gabungan, `runInTransaction` (`D-51-01`), & spesifikasi hash `idempotency_keys`. |
| **Part VI — Deployment & Operating Boundaries** | Bab 16–17 | Topologi `/opt/admin-sun89` (`D-55-01`), alur build/rilis/rollback (`D-57-02`), kontrak lengkap `.env`, persistensi SQLite/upload (`D-58-01`), strategi backup/DR (`D-60-01`), proxy Nginx/Caddy vs `systemd` (`D-61-01`), seluruh 24 `DEP-DISC-01..24`, 12 `INFRA-UNK-01..12`, & daftar verifikasi pra/pasca-rilis. |
| **Part VII — Technical Reference & Governance** | Bab 18–21 | Peta cepat endpoint lintas 12 domain (`183 + 22`), 17 `API-DISC-01..17` + selisih `openapi.yaml`, konsolidasi penuh `PD-01..09`, `BL-DISC-01..30`, `XDOC-01..16`, `XREF-01..14`, seluruh 32 `UNK-REG-01..32`, peta 23 domain (`D-68-01`), & tata kelola pemeliharaan (`69`). |
| **Appendix — Compact Technical Reference** | Lampiran A–C | Terminologi & enum kanonis, lembar contekan tabel aktif vs non-aktif & konstanta kunci, serta katalog lengkap 71 berkas `README.md` + `01`–`70`. |

---

## 3. Struktur Berkas & Cara Regenerasi PDF

Seluruh sumber daya Phase K terisolasi di dalam `docs/technical-documentation/publication/handbook/`:

- [`source/SUN89-Admin-Technical-Handbook.md`](source/SUN89-Admin-Technical-Handbook.md) — Manuskrip Markdown konsolidasi tunggal.
- [`templates/handbook.css`](templates/handbook.css) — Lembar gaya A4 portrait & selective A4 landscape (`Inter` & `JetBrains Mono` tertanam).
- [`assets/diagrams/`](../assets/diagrams/manifest.json) — 66 diagram vektor SVG bersama pada `publication/assets/diagrams/` (mencakup seluruh 29 diagram Handbook).
- [`assets/supporting-assets/fonts/`](../assets/supporting-assets/fonts/) — Berkas font `.woff2` lokal bersama pada `publication/assets/supporting-assets/fonts/` (render sepenuhnya *offline*).
- [`scripts/build_handbook.py`](scripts/build_handbook.py) & [`scripts/render_pdf.mjs`](scripts/render_pdf.mjs) — Skrip pembangunan PDF dua lintasan (*two-pass Chromium + PyMuPDF*).
- [`HANDBOOK-QA-REPORT.md`](HANDBOOK-QA-REPORT.md) — Laporan verifikasi programatik dan visual resmi.

**Perintah Regenerasi PDF (`PowerShell` dari akar repositori):**

```powershell
python docs/technical-documentation/publication/handbook/scripts/build_handbook.py
```

*Prasyarat lingkungan:* Python 3 dengan `PyMuPDF` (`fitz`), Node.js `>= 22`, paket npm `playwright`, serta biner browser Chrome/Chromium di lokasi yang dikonfigurasi pada `render_pdf.mjs`.

---

## 4. Batasan & Tata Kelola Versi

- **Ketepatan Epistemik (*As-Is*):** Handbook ini menurunkan fakta secara statis dari `01`–`70` tanpa eksekusi runtime, pengujian E2E, penetrasi keamanan, pembacaan `.env*`, ataupun inspeksi server produksi nyata.
- **Konvensi Versi:**
  - `v1.0` (`2026-11-20`): Edisi konsolidasi perdana berbasis korpus Phase A–I (`01`–`70`).
  - `v1.x`: Pembaruan editorial ringan atau sinkronisasi terbatas terhadap perubahan dokumen `01`–`70`.
  - `v2.0`: Revisi mayor pasca-remediasi temuan arsitektural atau verifikasi runtime/infrastruktur produksi aktual.
