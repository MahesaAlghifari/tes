# 69 — Technical Documentation Quality Review & Maintenance Guideline

> **Fase Dokumentasi:** Phase I — Technical Consolidation & Cross-Document Audit  
> **Tujuan:** Mengevaluasi kualitas & keterpeliharaan (*maintainability*) dokumentasi teknis `01`–`68` secara jujur dan menetapkan panduan praktis ringan bagi pengembang saat melakukan perubahan pada kode atau infrastruktur.

---

## 1. Evaluasi Kualitas Dokumentasi Teknis (Phase A–H)

| Dimensi Evaluasi | Kondisi Saat Ini | Kekuatan & Kelemahan Teramati |
| --- | --- | --- |
| **Penomoran & Konvensi Berkas** | **Sangat Baik** | Pola `NN-UPPER-KEBAB-CASE.md` berurutan rapi `01`–`70` + `README.md`; setiap fase ditutup dengan dokumen laporan penyelesaian (`05`, `11`, `20`, `30`, `38`, `45`, `54`, `63`, `70`). |
| **Konsistensi Terminologi** | **Baik (dengan catatan)** | Peran kanonik (`administrator`, `admin`, `finance`, `messenger`), 8 nama stage (`Stage 1–8`), serta 43 nama tabel SQL sudah seragam. Namun istilah `"administrator"` vs `"SVP"`/`"SPV"` dan `"Verifikasi Dokumen"` vs `"Verifikasi Fisik"` mewarisi dualitas dari kode sumber (`XDOC-10`). |
| **Kualitas Tautan Silang (*Cross-Reference*)** | **Perlu Perbaikan Navigasi** | Sebanyak **44 sub-dokumen** di Phase A–H berbentuk *leaf node* tanpa tautan keluar ke dokumen lintas-fase terkait (`XDOC-13`). [`68`](./68-CANONICAL-TECHNICAL-REFERENCE-MAP.md) kini menambal celah navigasi tersebut. |
| **Kualitas Diagram Mermaid** | **Baik** | Seluruh **62 blok Mermaid** di `01`–`63` bebas dari *unclosed fence* dan bebas tag HTML pada Phase H. Sebagian diagram lama tetap perlu dijaga agar label mengandung `()`/`[]` selalu diapit tanda kutip `"..."`. |
| **Konvensi ID Diskrepansi & Aturan** | **Baik (Hibrida di D)** | Phase E (`API-DISC-01..17`), F (`SEC-01..24`), G (`BL-DISC-01..30`), dan H (`DEP-DISC-01..24` + `INFRA-UNK-01..12`) memakai ID formal konsisten, sedangkan Phase D memakai judul tabel tanpa ID numerik (dinormalkan via indeks rujukan `PD-01..09` di [`66`](./66-MASTER-DISCREPANCY-REGISTRY.md)). |
| **Ketergantungan Pembaruan Dokumen** | **Tinggi antar Fase** | Satu perubahan fitur (mis. penambahan endpoint + kolom tabel + aturan bisnis) menyentuh hingga 4–5 dokumen lintas fase sekaligus. |

---

## 2. Panduan Pemeliharaan Dokumentasi Praktis (*Living Documentation*)

Panduan ini dirancang ringan agar mudah diikuti saat *pull request* atau perubahan arsitektur tanpa menambah birokrasi berlebihan.

### 2.1 Matriks Ketergantungan Perubahan (*When X Changes, Update Y*)

| Jenis Perubahan pada Repositori | Dokumen Teknis yang Wajib Ditinjau & Diperbarui | Dokumen Ringkasan yang Ikut Terdampak |
| --- | --- | --- |
| **Perubahan skema SQLite, tabel, FK, JSON, atau skrip migrasi** (`schema.ts`, `migrations/*`) | [`08`](./08-DATA-DICTIONARY.md), [`07`](./07-ENTITY-RELATIONSHIP-DIAGRAM.md), [`09`](./09-JSON-AND-SEMISTRUCTURED-DATA.md), [`10`](./10-DATABASE-MIGRATIONS.md), [`58`](./58-DATABASE-DEPLOYMENT-PERSISTENCE.md) | [`06`](./06-DATABASE-OVERVIEW.md) |
| **Penambahan / perubahan / penghapusan endpoint HTTP atau validator** (`routes/*`, `controllers/*`, `validation.ts`) | [`32`](./32-API-ENDPOINT-INVENTORY.md), dokumen kontrak terkait ([`33`](./33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md) / [`34`](./34-ORDER-MESSENGER-API.md) / [`35`](./35-FINANCE-API.md) / [`36`](./36-MASTER-DATA-DOCUMENT-PUBLIC-API.md)), [`42`](./42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md) | [`31`](./31-API-DOCUMENTATION-OVERVIEW.md), [`37`](./37-API-ERRORS-CONTRACTS-DISCREPANCIES.md) |
| **Perubahan autentikasi, JWT, RBAC, `defaultPermissions`, atau boundary publik** (`auth.ts`, `crypto.ts`, `publicController.ts`) | [`40`](./40-AUTHENTICATION-JWT-ARCHITECTURE.md), [`41`](./41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md), [`43`](./43-PUBLIC-API-SECURITY-BOUNDARY.md), [`44`](./44-SECURITY-FINDINGS-DISCREPANCIES.md) | [`66`](./66-MASTER-DISCREPANCY-REGISTRY.md) *(status `SEC-*`)* |
| **Perubahan aturan bisnis Stage 1–8, rumus estimasi, COGS, atau keuangan/kas** (`orderService`, `financeService`, `domain/*`) | [`47`](./47-ORDER-LIFECYCLE-BUSINESS-RULES.md) / [`48`](./48-PRICING-ESTIMATION-COST-CALCULATION.md) / [`49`](./49-SAMSAT-COGS-COST-RECONCILIATION.md) / [`50`](./50-FINANCE-BUSINESS-LOGIC.md) / [`52`](./52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md) | [`53`](./53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md), [`66`](./66-MASTER-DISCREPANCY-REGISTRY.md) |
| **Perubahan `runInTransaction`, idempotensi, OCC, atau `useLiveSync`** | [`51`](./51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md), [`29`](./29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md) | [`66`](./66-MASTER-DISCREPANCY-REGISTRY.md) |
| **Perubahan `env.ts`, `deploy/*`, `scripts/*`, storage, atau backup/DR** | [`56`](./56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md), [`57`](./57-BUILD-DEPLOYMENT-WORKFLOW.md), [`59`](./59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md), [`60`](./60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md), [`61`](./61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md) | [`62`](./62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md), [`66`](./66-MASTER-DISCREPANCY-REGISTRY.md) |
| **Temuan baru atau perbaikan diskrepansi (`API-DISC-*`, `SEC-*`, `BL-DISC-*`, `DEP-DISC-*`)** | Katalog fase asal (`37`, `44`, `53`, `62`) | [`66`](./66-MASTER-DISCREPANCY-REGISTRY.md) & [`68`](./68-CANONICAL-TECHNICAL-REFERENCE-MAP.md) *(jika menambah file baru)* |

### 2.2 Aturan Praktis Penulisan & Pemutakhiran

1. **Standar Terminologi Lintas Dokumen:**
   - **Peran:** Gunakan `"administrator (SVP)"`, `"admin"`, `"finance"`, `"messenger"`, dan `"customer"` (Portal Publik).
   - **Tahap Order:** Sebut `Stage 1`–`Stage 8` dengan nama kanonis `src/domain/order/types.ts` (`Verifikasi`, `Penjadwalan`, `Verifikasi Dokumen`, `Proses Samsat`, `Verifikasi Ulang`, `Supervisi`, `Pengantaran`, `Dokumen Telah Diterima`).
   - **Tabel & Endpoint:** Selalu cocokkan nama tabel dengan [`08-DATA-DICTIONARY.md`](./08-DATA-DICTIONARY.md) dan path HTTP dengan [`32-API-ENDPOINT-INVENTORY.md`](./32-API-ENDPOINT-INVENTORY.md).
2. **Pemeliharaan Tautan Silang:**
   - Gunakan tautan relatif `./NN-NAMA-FILE.md` untuk dokumen di dalam `docs/technical-documentation/`, dan `file:///.../path#Lxx` untuk merujuk baris kode spesifik bila dibutuhkan.
   - Setiap dokumen baru wajib didaftarkan ke [`README.md`](./README.md) dan [`68-CANONICAL-TECHNICAL-REFERENCE-MAP.md`](./68-CANONICAL-TECHNICAL-REFERENCE-MAP.md).
3. **Mencatat Diskrepansi Baru vs Mengubah Status Diskrepansi Lama:**
   - **Jangan menghapus atau mengganti nomor ID yang sudah terbit** (`API-DISC-*`, `SEC-*`, `BL-DISC-*`, `DEP-DISC-*`). Jika satu isu selesai diperbaiki di kode, tambahkan kolom/catatan status perbaikan (*Verified Fixed* beserta referensi commit/PR atau hasil uji) sambil mempertahankan catatan historisnya.
   - Tambahkan ID baru secara berurutan di akhir katalog fase yang relevan (`API-DISC-18`, `SEC-25`, `BL-DISC-31`, `DEP-DISC-25`) lalu sinkronkan ke [`66`](./66-MASTER-DISCREPANCY-REGISTRY.md).
4. **Standar Diagram Mermaid:**
   - Gunakan hanya tipe diagram terdukung (`flowchart`, `sequenceDiagram`, `stateDiagram-v2`, `classDiagram`, `erDiagram`).
   - Selalu apit teks label yang memakai tanda kurung `()` / `[]` / titik dua dengan kutip ganda (`node["Label (Info)"]`), dan **jangan pernah** menaruh tag HTML (`<br>`, `<b>`) atau placeholder `<...>` di dalam blok Mermaid.
5. **Memisahkan Fakta Terverifikasi, Inferensi, Perilaku Belum Diuji Runtime, dan *Unknown*:**
   - **Fakta terverifikasi statis:** Cantumkan berkas dan rentang baris kode sumber (*evidence*).
   - **Perilaku tidak teruji runtime:** Nyatakan eksplisit *"terverifikasi secara statis; belum diverifikasi saat runtime"*.
   - **Asumsi / Inferensi:** Tandai dengan label `[Inferred]` beserta dasar inferensinya.
   - **Unknown / Di luar jangkauan:** Masukkan ke [`67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md`](./67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md); **jangan menebak** isi `.env`, konfigurasi host produksi, atau klien eksternal yang berada di luar repositori.
