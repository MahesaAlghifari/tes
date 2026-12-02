# 64 — Technical Documentation Coverage Map (`01`–`63` & `README.md`)

> **Fase Dokumentasi:** Phase I — Technical Consolidation & Cross-Document Audit  
> **Cakupan:** Pemetaan menyeluruh seluruh **64 berkas** dokumentasi teknis yang telah tersusun pada Phase A–H (`README.md` dan `01` s.d. `63`), mencakup subjek utama, tautan relasi, domain teknis, keberadaan temuan/*unknown*/*caveat*, potensi tumpang tindih (*overlap*), serta audit navigasi & kesenjangan referensi silang.

---

## 1. Statistik Cakupan Dokumentasi Phase A–H

| Fase | Rentang Berkas | Jumlah Dokumen | Diagram Mermaid | Fokus Utama |
| --- | --- | ---: | ---: | --- |
| **Index** | [`README.md`](./README.md) | 1 | 0 | Indeks induk, prinsip penyusunan, dan *roadmap* Phase A–I |
| **Phase A** | [`01`](./01-SYSTEM-ARCHITECTURE.md)–[`05`](./05-PHASE-A-SYSTEM-MAPPING-REPORT.md) | 5 | 3 | Pemetaan sistem, inventaris teknis, arsitektur Frontend & Backend |
| **Phase B** | [`06`](./06-DATABASE-OVERVIEW.md)–[`11`](./11-PHASE-B-DATABASE-REPORT.md) | 6 | 6 | Struktur SQLite (43 tabel), ERD (lengkap + 5 domain), 19 kolom JSON, migrasi |
| **Phase C** | [`12`](./12-USER-FLOW-OVERVIEW.md)–[`20`](./20-PHASE-C-WORKFLOW-REPORT.md) | 9 | 10 | Alur 4 peran + portal publik, Stage 1–8, kurir, keuangan, master data, *handoff* |
| **Phase D** | [`21`](./21-APPLICATION-DATA-FLOW-OVERVIEW.md)–[`30`](./30-PHASE-D-DATA-FLOW-REPORT.md) | 10 | 11 | Aliran data UI-API-DB, bypass layer, transaksi `BEGIN IMMEDIATE`, `LiveSyncManager` |
| **Phase E** | [`31`](./31-API-DOCUMENTATION-OVERVIEW.md)–[`38`](./38-PHASE-E-API-DOCUMENTATION-REPORT.md) | 8 | 5 | Kontrak 183 endpoint kanonik (+22 alias = 205), validator, `API-DISC-01..17`, diff `openapi.yaml` |
| **Phase F** | [`39`](./39-SECURITY-ARCHITECTURE-OVERVIEW.md)–[`45`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md) | 7 | 8 | PBKDF2 & JWT HS256, RBAC, IDOR/BOLA, *Public Boundary*, `SEC-01..24` |
| **Phase G** | [`46`](./46-BUSINESS-LOGIC-OVERVIEW.md)–[`54`](./54-PHASE-G-BUSINESS-LOGIC-REPORT.md) | 9 | 6 | Aturan bisnis Stage 1–8, 24 formula (`EST-*`, `COGS-*`, `FIN-*`), OCC/idempotensi, `BL-DISC-01..30` |
| **Phase H** | [`55`](./55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md)–[`63`](./63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md) | 9 | 13 | Topologi *single-host*, `.env` contract, build/`deploy.sh`, SQLite/storage, backup/DR, proxy, `DEP-DISC-01..24`, `INFRA-UNK-01..12` |
| **Total A–H** | **`README.md`, `01`–`63`** | **64** | **62** | **Cakupan *end-to-end* arsitektur, data, alur, API, keamanan, logika bisnis, & *deployment*** |

---

## 2. Peta Lengkap Dokumen `01`–`63`

> **Legenda Kolom Flag:** `F` = Berisi temuan/diskrepansi/celah (`Ya`/`Tidak`); `U` = Berisi *unknown*/keterbatasan/caveat eksplisit (`Ya`/`Tidak`); `Overlap` = Topik yang juga dibahas mendalam pada fase lain.

### 2.1 Phase A (`01`–`05`) & Phase B (`06`–`11`)

| No | Berkas & Judul | Subjek Utama | Domain Teknis | Dokumen Terkait | F | U | Potensi Overlap |
| --- | --- | --- | --- | --- | :---: | :---: | --- |
| **01** | [`01-SYSTEM-ARCHITECTURE.md`](./01-SYSTEM-ARCHITECTURE.md) | Arsitektur tinggi, *tech stack*, komunikasi | Sistem, Stack, Integrasi | `02`–`05`, `21`, `39`, `46`, `55` | Tdk | Ya | Ringkasan awal atas `03`, `04`, `55` |
| **02** | [`02-TECHNICAL-INVENTORY.md`](./02-TECHNICAL-INVENTORY.md) | Struktur direktori, modul, pustaka, akses DB | Inventaris Teknis | `01`, `05`, `56`, `57` | Tdk | Ya | Klaim deployment vs Phase H (`57`, `62`) |
| **03** | [`03-FRONTEND-ARCHITECTURE.md`](./03-FRONTEND-ARCHITECTURE.md) | React SPA, *stores*, routing, akses API hibrida | Frontend SPA | `01`, `05`, `22`, `40`, `41` | Ya | Ya | Direct `fetch` & `localStorage` vs `22`, `40` |
| **04** | [`04-BACKEND-ARCHITECTURE.md`](./04-BACKEND-ARCHITECTURE.md) | Express 5, middleware, router, *layer bypass* | Backend API | `01`, `05`, `23`, `24`, `31` | Tdk | Ya | Pipeline & bypass vs `23`, `24`, `31` |
| **05** | [`05-PHASE-A-SYSTEM-MAPPING-REPORT.md`](./05-PHASE-A-SYSTEM-MAPPING-REPORT.md) | Laporan Phase A, celah dokumentasi awal | Governance A | `01`–`04`, `README.md` | Ya | Ya | Celah awal yang ditindaklanjuti di D–H |
| **06** | [`06-DATABASE-OVERVIEW.md`](./06-DATABASE-OVERVIEW.md) | SQLite `WAL`, transaksi, 9 domain, 43 tabel | Database | `07`–`11`, `24`, `51`, `58` | Tdk | Ya | Transaksi & `PRAGMA` vs `24`, `51`, `58` |
| **07** | [`07-ENTITY-RELATIONSHIP-DIAGRAM.md`](./07-ENTITY-RELATIONSHIP-DIAGRAM.md) | ERD lengkap + 5 ERD domain (*FK vs Logical*) | Database ERD | `06`, `08`, `11` | Tdk | Tdk | Anomali FK diringkas ulang di `11` |
| **08** | [`08-DATA-DICTIONARY.md`](./08-DATA-DICTIONARY.md) | Kamus data lengkap 43 tabel (555 kolom) | Database Schema | `06`, `07`, `09` | Tdk | Tdk | — (referensi kamus kanonik) |
| **09** | [`09-JSON-AND-SEMISTRUCTURED-DATA.md`](./09-JSON-AND-SEMISTRUCTURED-DATA.md) | 19 kolom JSON pada 19 tabel & sinkronisasi | Database JSON | `06`, `08`, `25`, `26` | Tdk | Tdk | `orders.data_json` & task vs `25`, `26` |
| **10** | [`10-DATABASE-MIGRATIONS.md`](./10-DATABASE-MIGRATIONS.md) | 4 mekanisme migrasi, `schema_migrations`, M1–M5 | Database Migrasi | `06`, `11`, `58` | Tdk | Ya | Evolusi & CLI migrasi vs Phase H `58` |
| **11** | [`11-PHASE-B-DATABASE-REPORT.md`](./11-PHASE-B-DATABASE-REPORT.md) | Laporan Phase B, temuan FK & tabel non-aktif | Governance B | `06`–`10`, `README.md` | Ya | Ya | Status *Partially confirmed* 4 tabel vs `20` |

### 2.2 Phase C (`12`–`20`) & Phase D (`21`–`30`)

| No | Berkas & Judul | Subjek Utama | Domain Teknis | Dokumen Terkait | F | U | Potensi Overlap |
| --- | --- | --- | --- | --- | :---: | :---: | --- |
| **12** | [`12-USER-FLOW-OVERVIEW.md`](./12-USER-FLOW-OVERVIEW.md) | 4 peran + publik, menu UI, peta modul | User Flow | `13`–`20`, `41`, `46` | Ya | Ya | Peran & izin UI vs `41` |
| **13** | [`13-AUTHENTICATION-AND-APPLICATION-FLOW.md`](./13-AUTHENTICATION-AND-APPLICATION-FLOW.md) | Login, RBAC boot, `LiveSyncManager`, portal publik | Auth & Portal Publik | `12`, `22`, `29`, `40`, `43` | Tdk | Ya | Auth flow & publik vs `40`, `43` |
| **14** | [`14-ORDER-WORKFLOW.md`](./14-ORDER-WORKFLOW.md) | Siklus Order 8 tahap, `Datang Langsung`, Stage 6 | Order Workflow | `15`, `25`, `34`, `47` | Ya | Ya | Stage rules & koreksi vs `34`, `47` |
| **15** | [`15-MESSENGER-WORKFLOW.md`](./15-MESSENGER-WORKFLOW.md) | Tugas kurir `data_json`, `BD-WF-01`, reimbursement | Messenger Workflow | `14`, `26`, `34`, `52` | Ya | Tdk | Tugas kurir & reimbursement vs `26`, `52` |
| **16** | [`16-FINANCE-WORKFLOW.md`](./16-FINANCE-WORKFLOW.md) | Tagihan, 2 jalur bayar, cashback, Void, kas, PnL | Finance Workflow | `27`, `35`, `50` | Ya | Ya | 2 jalur verifikasi & PnL vs `27`, `50` |
| **17** | [`17-MASTER-DATA-AND-ADMIN-WORKFLOW.md`](./17-MASTER-DATA-AND-ADMIN-WORKFLOW.md) | Master layanan/tarif, HR/Users, RBAC, erasure | Master Data & RBAC | `28`, `36`, `41`, `52` | Ya | Tdk | HR sync & RBAC UI vs `41`, `52` |
| **18** | [`18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md`](./18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md) | Upload, tiket `60s`, SMTP stub, audit `405` | Dokumen, Notif, Audit | `28`, `33`, `36`, `42`, `59` | Ya | Tdk | Tiket & SMTP stub vs `28`, `36`, `59` |
| **19** | [`19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md`](./19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md) | 7 *handoff* `H1–H7`, *exception*, `payoutIntentManager` | Cross-Role & Error | `14`–`18`, `29`, `51` | Ya | Ya | Exception & recovery vs `29`, `51` |
| **20** | [`20-PHASE-C-WORKFLOW-REPORT.md`](./20-PHASE-C-WORKFLOW-REPORT.md) | Laporan Phase C, selisih UI vs backend/manual | Governance C | `12`–`19`, `README.md` | Ya | Ya | Hitungan file route (`18` vs `17`) vs `02`, `31` |
| **21** | [`21-APPLICATION-DATA-FLOW-OVERVIEW.md`](./21-APPLICATION-DATA-FLOW-OVERVIEW.md) | 3 jalur data, batas persistensi, peta bypass | Data Flow | `22`–`30`, `03`, `04` | Ya | Ya | `"17 Router Mounts"` vs `31` (`20 app.use`) |
| **22** | [`22-FRONTEND-DATA-FLOW.md`](./22-FRONTEND-DATA-FLOW.md) | Hidrasi *fail-closed*, direct fetch, token/timeout drift | Frontend Data | `03`, `21`, `29`, `40` | Tdk | Tdk | Token drift vs `40` (`SEC-17`) |
| **23** | [`23-API-REQUEST-LIFECYCLE.md`](./23-API-REQUEST-LIFECYCLE.md) | Siklus 18 langkah API, header, variasi *envelope* | API Lifecycle | `04`, `24`, `31`, `37` | Ya | Tdk | Header & envelope vs `31`, `37` |
| **24** | [`24-BACKEND-DATA-FLOW.md`](./24-BACKEND-DATA-FLOW.md) | Pipeline backend, bypass controller, `runInTransaction` | Backend Data | `04`, `06`, `23`, `51` | Tdk | Tdk | `runInTransaction` & WIB/UTC vs `51` |
| **25** | [`25-ORDER-DATA-FLOW.md`](./25-ORDER-DATA-FLOW.md) | `CREATE_ORDER::`, 28/26 kolom SQL vs `data_json`, *Trace* | Order Data | `14`, `24`, `47`, `51` | Tdk | Tdk | Idempotensi 6 vs 11 field vs `51` (`BL-DISC-22`) |
| **26** | [`26-MESSENGER-DATA-FLOW.md`](./26-MESSENGER-DATA-FLOW.md) | Penurunan tugas, `biayaJasa=0`, reimbursement, *Trace* | Messenger Data | `15`, `25`, `52` | Tdk | Tdk | — |
| **27** | [`27-FINANCE-DATA-FLOW.md`](./27-FINANCE-DATA-FLOW.md) | `canonicalInvoiceCalculator`, OCC, epoch kas, *Trace* | Finance Data | `16`, `35`, `49`, `50` | Ya | Ya | Dual path & PnL client vs `50` (`BL-DISC-15..21`) |
| **28** | [`28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md`](./28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md) | Tarif 4-gerbang, RBAC OCC, erasure, stream Blob, *Trace* | Master/Auth/Doc | `17`, `18`, `40`, `48`, `59` | Tdk | Tdk | Tarif & storage vs `48`, `59` |
| **29** | [`29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md`](./29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md) | `LiveSyncManager` 45s vs `8 dtk`, `UNKNOWN_OUTCOME` | Sync & Recovery | `19`, `22`, `51` | Ya | Ya | `sun89_order_mutated` & error vs `37`, `51` |
| **30** | [`30-PHASE-D-DATA-FLOW-REPORT.md`](./30-PHASE-D-DATA-FLOW-REPORT.md) | Laporan Phase D, 9 diskrepansi lintas kode/dok | Governance D | `21`–`29`, `README.md` | Ya | Ya | 9 temuan dirinci ulang di E–G |

### 2.3 Phase E (`31`–`38`) & Phase F (`39`–`45`)

| No | Berkas & Judul | Subjek Utama | Domain Teknis | Dokumen Terkait | F | U | Potensi Overlap |
| --- | --- | --- | --- | --- | :---: | :---: | --- |
| **31** | [`31-API-DOCUMENTATION-OVERVIEW.md`](./31-API-DOCUMENTATION-OVERVIEW.md) | Namespace router, middleware `app.ts`, auth ganda | API Overview | `32`–`38`, `23`, `39`, `61` | Ya | Ya | Hitungan alias internal `7` vs `9` (`32`, `38`) |
| **32** | [`32-API-ENDPOINT-INVENTORY.md`](./32-API-ENDPOINT-INVENTORY.md) | Katalog induk **183** kanonik + **22** alias (**205**) | API Inventory | `31`, `33`–`38`, `42` | Tdk | Tdk | Aritmetika ringkasan `~173` vs `183` |
| **33** | [`33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md`](./33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md) | Middleware, 12 validator, Health, Auth, Users, Audit | API Auth/Admin | `32`, `37`, `40`, `41` | Tdk | Ya | Rate limits & auth vs `40`, `41` |
| **34** | [`34-ORDER-MESSENGER-API.md`](./34-ORDER-MESSENGER-API.md) | 39 Orders, 3 Corrections, 10 Messenger + *Trace* | API Order/Kurir | `32`, `14`, `15`, `47`, `52` | Tdk | Ya | Sub-judul `2.4`/`2.5B` selisih hitungan (`5`/`13`) |
| **35** | [`35-FINANCE-API.md`](./35-FINANCE-API.md) | 32 endpoint Finance, OCC, `410` transfers + *Trace* | API Finance | `32`, `16`, `27`, `50` | Ya | Ya | Verifikasi ganda & `410` vs `50` |
| **36** | [`36-MASTER-DATA-DOCUMENT-PUBLIC-API.md`](./36-MASTER-DATA-DOCUMENT-PUBLIC-API.md) | 46 Master/Dokumen & 17 Public API + *Trace* | API Master/Public | `32`, `17`, `18`, `43`, `59` | Ya | Tdk | `5 MB` vs `10 MB` public vs `43`, `59` |
| **37** | [`37-API-ERRORS-CONTRACTS-DISCREPANCIES.md`](./37-API-ERRORS-CONTRACTS-DISCREPANCIES.md) | Katalog error, **`API-DISC-01`–`17`**, diff `openapi.yaml` | API Discrepancies | `31`–`36`, `38`, `44`, `66` | Ya | Ya | Overlap langsung dengan `SEC-*` & `BL-DISC-*` |
| **38** | [`38-PHASE-E-API-DOCUMENTATION-REPORT.md`](./38-PHASE-E-API-DOCUMENTATION-REPORT.md) | Laporan Phase E, metrik & batas cakupan | Governance E | `31`–`37`, `README.md` | Ya | Ya | Alias count `9` vs `31` (`7`) |
| **39** | [`39-SECURITY-ARCHITECTURE-OVERVIEW.md`](./39-SECURITY-ARCHITECTURE-OVERVIEW.md) | 6 aktor, 5 *Trust Boundaries*, model kontrol | Security Overview | `40`–`45`, `31`, `61` | Ya | Ya | Boundary & env vs `61` |
| **40** | [`40-AUTHENTICATION-JWT-ARCHITECTURE.md`](./40-AUTHENTICATION-JWT-ARCHITECTURE.md) | PBKDF2-SHA512 (`600k`), JWT HS256, *Trace A–B* | Security Auth/JWT | `13`, `33`, `44`, `56` | Ya | Tdk | `NODE_ENV` coercion (`SEC-07`) vs `56` (`DEP-DISC-07`) |
| **41** | [`41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md`](./41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md) | RBAC `role_permissions`, Stage 6 lock, *Trace C–D* | Security RBAC | `12`, `17`, `33`, `44` | Ya | Tdk | Guard UI vs Backend (`SEC-21`, `SEC-22`) |
| **42** | [`42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md`](./42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md) | Cakupan middleware & IDOR/BOLA, *Trace F–G* | Security Endpoint | `32`, `39`, `44` | Ya | Tdk | Internal count `163` vs `166`; `Order 38` vs `36` |
| **43** | [`43-PUBLIC-API-SECURITY-BOUNDARY.md`](./43-PUBLIC-API-SECURITY-BOUNDARY.md) | Audit `/api/v1/public/*`, upload, rate limit, *Trace E* | Security Public API | `36`, `39`, `44`, `61` | Ya | Ya | Upload & rate limit vs `36`, `59`, `61` |
| **44** | [`44-SECURITY-FINDINGS-DISCREPANCIES.md`](./44-SECURITY-FINDINGS-DISCREPANCIES.md) | Katalog **`SEC-01` s.d. `SEC-24`** (7 High, 11 Med, 5 Low, 1 Info) | Security Findings | `39`–`43`, `45`, `61`, `66` | Ya | Tdk | Overlap dengan `API-DISC-*`, `BL-DISC-*`, `DEP-DISC-*` |
| **45** | [`45-PHASE-F-SECURITY-AUDIT-REPORT.md`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md) | Laporan Phase F, distribusi risiko, prioritas `SEC-01..07` | Governance F | `39`–`44`, `README.md` | Ya | Ya | — |

### 2.4 Phase G (`46`–`54`) & Phase H (`55`–`63`)

| No | Berkas & Judul | Subjek Utama | Domain Teknis | Dokumen Terkait | F | U | Potensi Overlap |
| --- | --- | --- | --- | --- | :---: | :---: | --- |
| **46** | [`46-BUSINESS-LOGIC-OVERVIEW.md`](./46-BUSINESS-LOGIC-OVERVIEW.md) | Arsitektur logika 3 lapis, ketergantungan domain | Business Logic | `47`–`54`, `01`, `06`, `12`, `21`, `31`, `39` | Ya | Ya | Peta ikhtisar `BL-DISC-*` |
| **47** | [`47-ORDER-LIFECYCLE-BUSINESS-RULES.md`](./47-ORDER-LIFECYCLE-BUSINESS-RULES.md) | Aturan Stage 1–8, `ORD`/`INV`, `Datang Langsung`, arsip | Order Logic | `14`, `25`, `34`, `53` | Ya | Ya | Koreksi `admin` `403` (`SEC-15`/`BL-DISC-06`) |
| **48** | [`48-PRICING-ESTIMATION-COST-CALCULATION.md`](./48-PRICING-ESTIMATION-COST-CALCULATION.md) | 4-gerbang tarif, **13 formula `EST-*`**, *sanity check* | Pricing & Estimation | `17`, `28`, `36`, `53` | Ya | Tdk | `biaya_layanan` legacy vs `11`, `53` |
| **49** | [`49-SAMSAT-COGS-COST-RECONCILIATION.md`](./49-SAMSAT-COGS-COST-RECONCILIATION.md) | Isolasi COGS, **4 aturan `COGS-*`**, `order_cost_revisions` | Samsat & COGS | `14`, `25`, `27`, `50`, `53` | Ya | Tdk | Rekonsiliasi biaya vs `50` (`BL-DISC-16`, `18`) |
| **50** | [`50-FINANCE-BUSINESS-LOGIC.md`](./50-FINANCE-BUSINESS-LOGIC.md) | **7 kelompok formula `FIN-*`**, verifikasi, kas, Laba Rugi | Finance Logic | `16`, `27`, `35`, `49`, `53` | Ya | Tdk | `BL-DISC-15,17..21` vs `27`, `35`, `37` |
| **51** | [`51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md`](./51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md) | `runInTransaction`, `idempotency_keys`, OCC, Web Locks | Transaction Integrity | `06`, `24`, `29`, `53`, `58` | Ya | Ya | SQLite `WAL`/`busy_timeout` vs `58` |
| **52** | [`52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md`](./52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md) | Master layanan/metode, `employees`, kurir `data_json` | Master & Messenger | `15`, `17`, `26`, `41`, `53` | Ya | Tdk | `BL-DISC-26..30` vs `API-DISC-04,17`, `SEC-11,14` |
| **53** | [`53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md`](./53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md) | Katalog **`BL-DISC-01` s.d. `BL-DISC-30`** + aturan kanonis | BL Discrepancies | `46`–`52`, `54`, `66` | Ya | Ya | Beririsan dengan Phase D, `API-DISC-*`, `SEC-*` |
| **54** | [`54-PHASE-G-BUSINESS-LOGIC-REPORT.md`](./54-PHASE-G-BUSINESS-LOGIC-REPORT.md) | Laporan Phase G, 24 formula, 30 diskrepansi | Governance G | `46`–`53`, `README.md` | Ya | Ya | — |
| **55** | [`55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md`](./55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md) | 5-level evidensi, *single-host*, mode prod/dev/staging | Deployment | `01`, `02`, `56`–`63` | Ya | Ya | Koreksi atas klaim `02`/`docs/deployment.md` |
| **56** | [`56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md`](./56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md) | `loadEnvironmentFile()`, matriks 4 mode, katalog `.env` var | Environment | `39`, `40`, `55`, `62` | Ya | Tdk | `SEC-07` (`40`) -> `DEP-DISC-07` |
| **57** | [`57-BUILD-DEPLOYMENT-WORKFLOW.md`](./57-BUILD-DEPLOYMENT-WORKFLOW.md) | Vite + esbuild, `package-release`, `deploy.sh`, orkestrator | Build & Deploy | `02`, `55`, `62` | Ya | Ya | `DEP-DISC-01..06, 17, 23, 24` |
| **58** | [`58-DATABASE-DEPLOYMENT-PERSISTENCE.md`](./58-DATABASE-DEPLOYMENT-PERSISTENCE.md) | SQLite `WAL`/PRAGMA, 3 guards, schema/seed, migrasi | DB Persistence | `06`, `10`, `51`, `60`, `62` | Ya | Tdk | Mengonfirmasi migrasi & WAL dari `10`, `30`, `51` |
| **59** | [`59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md`](./59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md) | `LocalDiskDocumentStorage`, non-atomik, tiket, batas 10M | File Storage | `18`, `28`, `36`, `43`, `62` | Ya | Tdk | Tiket `Map` & upload cap vs `18`, `36`, `43` |
| **60** | [`60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md`](./60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md) | `VACUUM INTO`, `backup-offsite.sh`, `verify-dr`, restore | Backup & DR | `55`, `58`, `59`, `62` | Ya | Ya | — |
| **61** | [`61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md`](./61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md) | Nginx vs Caddy vs Express, HSTS, `TRUST_PROXY`, CORS | Network & Proxy | `31`, `39`, `43`, `44`, `62` | Ya | Tdk | Relasi langsung dengan `SEC-*` & `API-DISC-01` |
| **62** | [`62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md`](./62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md) | Katalog **`DEP-DISC-01..24`** & **`INFRA-UNK-01..12`** | Deploy Discrepancies | `55`–`61`, `63`, `66`, `67` | Ya | Ya | — |
| **63** | [`63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md`](./63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md) | Laporan Phase H, statistik & batas infrastruktur | Governance H | `55`–`62`, `README.md` | Ya | Ya | — |

---

## 3. Audit Navigasi, Kesenjangan & Duplikasi

### 3.1 Struktur Navigasi *Hub-and-Spoke* Satu Arah
Audit tautan internal terhadap seluruh 64 berkas menunjukkan pola navigasi **satu arah** (*hub-and-spoke*):
- **Dokumen hub dengan tautan keluar lengkap:** [`README.md`](./README.md) serta dokumen *Overview* (`06`, `12`, `21`, `31`, `39`, `46`, `55`) dan dokumen *Report*/*Catalog* (`05`, `11`, `20`, `30`, `38`, `44`, `45`, `54`, `62`, `63`).
- **Dokumen daun (*leaf docs*) tanpa tautan keluar:** **44 dokumen** sub-topik (`01`–`04`, `07`, `09`–`10`, `13`–`19`, `22`–`29`, `32`–`37`, `40`–`41`, `43`, `47`–`53`, `56`–`60`) memiliki **0 tautan keluar `./`** di isinya (kecuali beberapa tautan ke `32` di `42` atau `44` di `61`). Akibatnya, pembaca yang membuka langsung `16`, `27`, `35`, atau `50` (sama-sama membahas Finance) tidak otomatis diarahkan ke dokumen pasangannya di fase lain tanpa kembali ke `README.md`. Masalah navigasi ini diselesaikan di [`68-CANONICAL-TECHNICAL-REFERENCE-MAP.md`](./68-CANONICAL-TECHNICAL-REFERENCE-MAP.md).

### 3.2 Pemetaan Tumpang Tindih (*Overlapping Coverage*) yang Sah vs Berlebihan
Pembahasan berlapis antar-fase memang disengaja karena setiap fase memakai perspektif berbeda (*Workflow* C -> *Data Flow* D -> *API Contract* E -> *Security* F -> *Business Logic* G -> *Deployment* H). Meski demikian, ditemukan **5 area *overlap* padat** yang memerlukan titik rujukan kanonis tunggal:
1. **Transport Klien (*Direct Fetch* vs *ApiProvider*):** Dijelaskan berulang di `03`, `05`, `21`, `22`, `30`, `32`, `36`, dan `37`.
2. **Tiket Akses Dokumen *In-Memory* (`60s` TTL) & `document_tickets`:** Dijelaskan berulang di `06`, `11`, `18`, `20`, `28`, `36`, `42`, `59`, dan `61`.
3. **Dua Jalur Verifikasi Pembayaran (`verifyPayment` vs `verifyInvoicePaymentAtomic`):** Dibahas di `16`, `20`, `27`, `30`, `35`, `50`, dan `53`.
4. **SMTP Stub (`notificationConfigService` + `notification_logs`):** Dibahas di `01`, `02`, `05`, `18`, `20`, `28`, `33`, `37`, `41`, `42`, `56`, dan `62`.
5. **Konfigurasi Lingkungan & Reverse Proxy (`NODE_ENV`, `TRUST_PROXY`, `CORS_ORIGIN`, `MulterError`):** Dibahas di `31`, `37`, `39`, `40`, `43`, `44`, `56`, `59`, `61`, dan `62`.

### 3.3 Kesenjangan Dokumentasi yang Teridentifikasi (*Documentation Gaps*)
1. **Skrip Pemeliharaan DB Ad-Hoc di `scripts/`:** Skrip rekonsiliasi historis (`scripts/reconcile-historical-inv-1126.ts`, `scripts/reconcile-invoices.ts`, `scripts/verify_p0_stability.ts`, `scripts/verify_uploads_manifest.cjs`) sempat disentuh sekilas di Phase H, namun tidak dibahas mendetail karena di luar jalur runtime server utama.
2. **Frontend *Customer Portal* Eksternal:** Seluruh komponen UI publik yang mengonsumsi `/api/v1/public/*` tidak berada di repositori `sun89-birojasa-be` (status tetap **Unknown**).
3. **Ketiadaan Indeks Terpusat Aturan Internal (`BD-*`, `PF-*`, `M1–M5`):** Beberapa dokumen (`10`, `15`, `18`, `20`, `43`, `47`, `52`) mengutip kode aturan internal dari komentar kode/fase audit terdahulu tanpa kamus terpadu sebelum Phase I.
