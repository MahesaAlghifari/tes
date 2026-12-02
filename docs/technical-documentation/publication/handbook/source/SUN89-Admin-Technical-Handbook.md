<!-- PUB_META:
title: SUN89 Admin — Technical Handbook
subtitle: Buku Pegangan Teknis Terpadu: Arsitektur, Basis Data, Alur Bisnis, Keuangan, Keamanan, & Operasional Deployment
volume: Technical Handbook v1.0
version: 1.0
date: 2026-11-20
audience: Software Architects, Backend & Frontend Engineers, DevOps/SRE, Security Reviewers, & Engineering Leadership
baseline: Korpus Dokumentasi Teknis Admin SUN89 (01–70 & README.md, Phases A–I)
scope: Referensi teknis utama terkonsolidasi untuk memahami arsitektur aktual, struktur data inti, aturan bisnis, risiko keamanan/keuangan, batas deployment, dan peta ketidakpastian Admin SUN89 berbasis inspeksi statis as-is.
-->

# Kata Pengantar, Cakupan & Panduan Penggunaan Buku Ini {#ch-00}

<div class="source-trace">Basis Kebenaran Teknis: docs/technical-documentation/README.md & 01–70 (Phases A–I)</div>

## 1. Tujuan Buku Pegangan (*Document Purpose*)

**SUN89 Admin — Technical Handbook (v1.0)** disusun sebagai **referensi teknis utama yang terpadu, sistematis, dan siap pakai** bagi arsitek perangkat lunak, pengembang *full-stack*, peninjau keamanan, pengelola rilis (*DevOps/SRE*), serta pimpinan teknik yang membangun, memelihara, atau mengaudit **Admin SUN89 — Biro Jasa Management System**.

Korpus dokumentasi di repositori `sun89-birojasa-be` berkembang bertahap melalui Phase A hingga Phase I (71 berkas Markdown: `README.md` + `01`–`70`) dan telah diterbitkan menjadi empat jilid referensi lengkap pada Phase J (`524` halaman). Buku pegangan ini memadatkan seluruh pengetahuan rekayasa paling krusial — mulai dari peta topologi sistem, skema inti SQLite 43 tabel, alur data lintas lapisan, aturan siklus order 8 tahap, rumus kalkulasi harga/COGS/keuangan, daftar risiko keamanan & integritas transaksi, kontrak lingkungan *deployment*, ringkasan domain API, hingga katalog terpadu 104 ketidaksesuaian dan 44 ketidakpastian (*unknowns*) — ke dalam satu buku A4 terstruktur dengan keterlacakan penuh ke dokumen sumbernya.

## 2. Cakupan & Batasan Verifikasi (*Scope & Limitations*)

> [!IMPORTANT]
> **Baseline Inspeksi Statis (*Static Code-Grounded Baseline*, `UNK-REG-28` s.d. `UNK-REG-32`):** Seluruh pernyataan teknis dalam buku ini diturunkan dari inspeksi statis *source code* Frontend (`src/`), Backend (`server/src/`), skrip operasional (`scripts/`), artefak `deploy/`, dan skema SQLite pada repositori `sun89-birojasa-be` (Phases A–I). **Tidak ada eksekusi runtime server, unit/E2E test (`npm test` / Playwright), build produksi, pemindaian penetrasi, pembacaan berkas `.env*`, maupun inspeksi basis data/VPS produksi langsung yang dilakukan.**

Empat prinsip kejujuran epistemik berikut berlaku mutlak pada seluruh bab buku pegangan ini:

1. **Pelestarian Implementasi *As-Is*:** Buku ini mendeskripsikan cara kerja sistem **aktual** di kode sumber saat baseline disusun, bukan rancangan ideal ataupun asumsi perbaikan. Seluruh cacat dan inkonsistensi terkonfirmasi (`PD-01..09`, `API-DISC-01..17`, `SEC-01..24`, `BL-DISC-01..30`, `DEP-DISC-01..24`, `XDOC-01..16`) disajikan secara terbuka beserta dampaknya.
2. **Pemisahan Fakta Statis vs Inferensi vs Ketidaktahuan (*Unknown*):** Perilaku yang terverifikasi di berkas kode dibedakan secara eksplisit dari perilaku terdokumentasi yang belum diuji pada runtime (`Documented Not Runtime-Verified`), inferensi arsitektur, dan parameter produksi di luar repositori (`INFRA-UNK-01` s.d. `12`).
3. **Sifat Estimasi Risiko Keamanan:** Klasifikasi `SEC-01` s.d. `SEC-24` (`0 Critical, 7 High, 11 Medium, 5 Low, 1 Informational`) adalah **estimasi risiko arsitektural statis**, bukan hasil eksploitasi *penetration testing*.
4. **Rujukan Lapisan Detail:** Rincian kolom penuh seluruh 43 tabel (`555` kolom di `08-DATA-DICTIONARY.md`), skema request/response lengkap ke-183 endpoint kanonik (`32`–`36`), serta seluruh 66 diagram Mermaid vektor tetap tersedia di korpus `01`–`70` dan 4 jilid Phase J.

## 3. Cara Menggunakan Buku Pegangan Ini (*How to Use This Handbook*)

| Kebutuhan Pembaca / Peran | Jalur Baca Disarankan di Handbook Ini | Dokumen Pendalam (`01`–`70`) |
| --- | --- | --- |
| **Orientasi Cepat & Arsitektur** | **Bagian I** (Bab 1–2), **Bab 6**, & **Lampiran C** | `01`, `02`, `21`, `68` |
| **Pengembang Frontend / Full-Stack** | **Bagian II** (Bab 3, 5, 6), **Bab 8–10**, **Bab 18** | `03`, `22`, `25`, `29`, `32`, `37` |
| **Pengembang Backend & Database** | **Bagian II** (Bab 4–6), **Bab 15**, **Bab 18** | `04`, `06`–`11`, `24`, `31`–`36`, `51` |
| **Auditor Bisnis & Domain Keuangan** | **Bagian III** (Bab 7–10), **Bagian IV** (Bab 11–12), **Bab 19** | `14`–`16`, `27`, `47`–`50`, `53` |
| **Peninjau Keamanan (*Security Audit*)** | **Bagian V** (Bab 13–15), **Bab 16–17** (*Proxy & Env*) | `39`–`45`, `56`, `61` |
| **DevOps, Release & SRE** | **Bagian VI** (Bab 16–17), **Bab 20–21**, **Lampiran B** | `55`–`63`, `67`, `69` |

<!-- PART_OPENER: PART I — SYSTEM OVERVIEW | Gambaran tingkat tinggi mengenai tujuan bisnis Admin SUN89, aktor sistem, batas integrasi eksternal, inventaris tumpukan teknologi, dan kompromi arsitektur aktual. -->

# Bab 1: SUN89 Admin at a Glance {#ch-01}

<div class="source-trace">Sumber Primer: 01-SYSTEM-ARCHITECTURE.md, 02-TECHNICAL-INVENTORY.md, 55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md, 67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md</div>

## 1.1 Tujuan Sistem & Konteks Operasional

**Admin SUN89 (*Biro Jasa Management System*)** adalah platform terintegrasi untuk mengelola siklus penuh layanan biro jasa dokumen kendaraan bermotor — mencakup perpanjangan STNK tahunan dan 5 tahunan, Bea Balik Nama (`BBN`), tarik berkas, mutasi asal maupun mutasi antar-Samsat, duplikat STNK, dan layanan khusus lainnya (*8 layanan kanonik*). Sistem menyatukan loket penerimaan pesanan (*Back Office Admin*), penugasan kurir lapangan dan pelacakan Samsat (*Messenger Mobile Workspace*), penagihan dan buku kas (*Finance & Akuntansi*), kontrol supervisi berjenjang (`SVP` / `administrator`), serta API Portal Pelanggan Publik (*Public Customer API*).

Berdasarkan kode sumber pada repositori `sun89-birojasa-be`, sistem dirancang sebagai **monolit modular berarsitektur server tunggal (*single-host stateful monolith*)** yang terdiri atas tiga subsistem inti:

1. **Frontend React Single Page Application (`src/`):** Dibangun menggunakan Vite + Tailwind CSS + Radix UI, menyediakan dua *shell* antarmuka adaptif dari satu bundel: *Desktop Operational Shell* untuk peran `administrator`, `admin`, dan `finance`, serta *Mobile-First Messenger Shell* untuk kurir (`messenger`).
2. **Backend Express.js REST API (`server/src/`):** Menyajikan **183 endpoint kanonik** (**3** *health probes* + **180** endpoint router lintas **18 router** di **17 berkas route**) serta **22 alias mount** = **205 mount HTTP aktif**, ditambah penyiapan aset statis SPA `dist/` pada mode produksi bila proxy tidak menanganinya secara terpisah.
3. **Lapisan Persistensi Lokal Tertanam (`node:sqlite` + Disk):** Memanfaatkan mesin SQLite dalam mode *Write-Ahead Logging (`WAL`)* (**43 tabel**, **555 kolom**) sebagai sumber data terstruktur/semi-terstruktur, serta sistem berkas lokal (`UPLOAD_DIR`) untuk menyimpan unggahan dokumen kendaraan dan bukti transaksi.

## 1.2 Aktor Sistem, Modul Inti & Batas Eksternal

| Dimensi | Komponen / Identitas | Peran & Batasan yang Terbukti di Kode Sumber |
| --- | --- | --- |
| **Aktor Internal (4 Peran)** | `administrator` (`SVP`), `admin` (`ADMIN`), `finance` (`FINANCE`), `messenger` (`KURIR`) | Autentikasi via `POST /api/auth/login` (JWT HS256 masa berlaku 24 jam). Penegakan akses bergantung pada `role_permissions` (untuk `admin`/`finance`) dan `requireStageAuthority`. `administrator` memegang otoritas mutlak & mengunci Stage 6. |
| **Aktor Publik** | `customer` (`CUSTOMER_WEB`) & pengunjung anonim | Akses melalui `/api/v1/public/*` (dan alias `/api/public/*`). **Kode frontend portal pelanggan tidak ada di repositori ini (`UNK-REG-11`)**; hanya API backend, pembatas laju, dan unggahan multi-berkas yang terverifikasi. |
| **Modul Fungsional Utama** | Order Management (Stage 1–8), Messenger Tasks, Finance (`invoices`, `kas_kantor`, `kas_messenger`, `pengeluaran`), Pricing & Samsat, Documents, RBAC & Audit Logs | Tersedia penuh di UI dan API. Fitur backend yang **belum terhubung ke UI** meliputi `/api/order-corrections/*`, `/api/finance/laba-rugi` (`/pnl`), `/api/finance/cash-reconciliation`, `/api/wilayah/*`, dan jalur `/finance/invoices/:id/payments/:pid/verify`. |
| **Batas Eksternal & Stub** | WhatsApp (`wa.me`), Google Maps URL, Avatar CDN (`api.dicebear.com`), SMTP Stub, Cloud Offsite `rclone` | Integrasi WA & Maps murni berbentuk *deep link* browser. Tidak terdapat modul pengirim email (`nodemailer` absen; `NotificationConfigService` hanya mencatat ke `notification_logs`). Eksekusi nyata `rclone` dan konfigurasi DNS/TLS berada di luar repo (`INFRA-UNK-01`–`12`). |

<!-- DIAGRAM: D-01-01 | Arsitektur sistem tingkat tinggi Admin SUN89: hubungan Frontend SPA, Reverse Proxy, Backend Express API, SQLite WAL, Disk Storage, dan batas eksternal (Sumber: 01-SYSTEM-ARCHITECTURE.md). -->

## 1.3 Ringkasan Struktur Buku Pegangan

Buku pegangan ini terbagi ke dalam **tujuh bagian utama (21 Bab)** dan **tiga lampiran**: **Bagian I–II (Bab 1–6)** membedah fondasi arsitektur, frontend SPA, backend Express, skema database SQLite, serta aliran data; **Bagian III (Bab 7–10)** mengupas matriks peran, siklus order 8 tahap, logika estimasi/tarif, COGS Samsat, dan kurir; **Bagian IV (Bab 11–12)** membahas arsitektur pembukuan keuangan 4-buku serta ketidaksesuaian finansial kritis; **Bagian V (Bab 13–15)** mengaudit arsitektur keamanan, seluruh 24 temuan `SEC-*`, dan keandalan transaksi; **Bagian VI (Bab 16–17)** mendokumentasikan arsitektur *deployment*, `.env`, *backup/DR*, 24 temuan `DEP-DISC-*`, dan 12 *unknowns* infrastruktur; serta **Bagian VII & Lampiran (Bab 18–21, A–C)** menyajikan peta ringkas 12 domain API, konsolidasi 104 diskrepansi & 44 *unknowns*, panduan navigasi, dan daftar 71 berkas korpus sumber.

---

# Bab 2: Architecture Overview {#ch-02}

<div class="source-trace">Sumber Primer: 01-SYSTEM-ARCHITECTURE.md, 02-TECHNICAL-INVENTORY.md, 03-FRONTEND-ARCHITECTURE.md, 04-BACKEND-ARCHITECTURE.md, 21-APPLICATION-DATA-FLOW-OVERVIEW.md</div>

## 2.1 Inventaris Tumpukan Teknologi Aktual (`package.json`)

| Lapisan | Teknologi & Versi Terverifikasi (`02`) | Peran Teknis & Catatan Implementasi |
| --- | --- | --- |
| **Runtime & Bahasa** | **Node.js `>=22.0.0`** (`"type": "module"`), **TypeScript `~5.7.3`** | Memakai API bawaan Node 22: `node:sqlite` (`DatabaseSync`) dan `process.loadEnvFile()`. *Catatan kontradiksi:* `docs/deployment.md` lama menyebut Node `>=20.18.0` (`DEP-DISC-17`). |
| **Frontend Core** | **React `^18.3.1 \|\| ^19.0.0`**, `react-dom`, **Vite `6.3.5`**, **Tailwind CSS `4.1.12`** (`@tailwindcss/vite`) | Bundling produksi via `node -r ./scripts/patch-realpath.cjs ./node_modules/vite/bin/vite.js build` menghasilkan `dist/` (`vendor-react`, `vendor-charts`, `vendor-motion`). Resolusi API memakai relative path `"/api"` (`appConfig.ts`). |
| **Pustaka UI & Utilitas Klien** | Radix UI, `lucide-react`, `recharts`, `motion`, `sonner`, `next-themes`, `vaul`, `cmdk`, `input-otp`, `react-day-picker`, **`heic2any ^0.0.4`** | Catatan: `OrderDocumentListSection.tsx` mengizinkan pemilihan `.heic/.HEIC` di dialog berkas meski validator backend `fileValidation.ts` menolak HEIC dengan `400 INVALID_FILE_SIGNATURE` (`API-DISC-13`). |
| **Backend HTTP & Upload** | **Express `^5.2.1`**, **`cors ^2.8.6`**, **`multer ^2.4.0`** (`memoryStorage`), `tsx` (`node_modules`, absen di `package.json`) | 17 berkas route (**18 router**, **20 `app.use()` mounts**), **17 controller**, **21 service**, **17 `db*Repository.ts`**. Menggunakan pipeline keamanan custom (`securityHeaders.ts`, `rateLimiter.ts`). |
| **Database & Build Server** | **`node:sqlite`** (`DatabaseSync`), `esbuild` (`scripts/build-server.mjs`) | SQLite WAL single-writer. `vite`, `tailwindcss`, dan `@vitejs/plugin-react` terpasang pada `dependencies` (bukan `devDependencies`, `DEP-DISC-05`). |
| **Pengujian & Linting** | **`@playwright/test ^1.63.0`**, **`eslint ^10.11.0`**, Node test runner (`tests/`) | Tersedia skrip isolasi `scripts/run-test-isolated.cjs` (`SUN89_TEST_ISOLATED=1`). Tidak dijalankan selama fase inspeksi statis (`UNK-REG-28`). |

## 2.2 Topologi Modul Sistem & Kopling Lintas-Pohon (*Cross-Tree Coupling*)

Meskipun Frontend (`src/`) dan Backend (`server/src/`) terpisah secara direktori dan siklus eksekusi HTTP, repositori **tidak memisahkan batas paket secara penuh**:

- **Ketergantungan Backend → Frontend (`01`, `04`, `05`):** Berkas backend (`dbOrderRepository.ts`, `orderService.ts`, `publicController.ts`, `seed.ts`, `canonicalInvoiceCalculator.ts`, `labaRugiCanonical.ts`, `samsatCogs.ts`) **mengimpor langsung** tipe domain, definisi tahap, kalkulator estimasi, dan templat dari `src/domain/*` serta `src/app/data/pricingStore.ts`. Konsekuensinya, eksekusi `server/src/server.ts` via `tsx` maupun kompilasi `esbuild` (`dist-server/server.mjs`) mutlak memerlukan ketersediaan pohon sumber `src/`.
- **Ketidakseragaman Pola Berlapis:** Arsitektur ideal `UI → Store → Repository → ApiProvider → HTTP → Router → Controller → Service → Repository → SQLite` hanya dipenuhi oleh modul utama (`Order`, `Finance`, `Document`, `User` internal, `Pricing` baca). Modul administratif lain memotong jalur lewat *direct fetch* di frontend dan *service bypass* di backend (`wilayahController`, `permissionController`, sebagian `userController` & `publicController`).

<!-- DIAGRAM: D-04-01 | Arsitektur backend Express.js: pipeline middleware global, mounting 18 router, lapisan controller/service/repository, dan jalur bypass langsung ke SQLite & storage (Sumber: 04-BACKEND-ARCHITECTURE.md). -->

## 2.3 Ringkasan Pola Komunikasi & Persistensi

1. **Sisi Browser:** Komunikasi dilakukan secara sinkron via REST JSON + multipart upload. Tidak ada WebSocket atau Server-Sent Events; konsistensi antar-pengguna bertumpu pada *visibility polling* (`LiveSyncManager`, interval `45.000 ms`) serta propagasi antar-tab lokal via `BroadcastChannel("sun89_order_sync")` dan `localStorage`.
2. **Sisi Server:** Seluruh operasi penulisan SQLite berjalan **sinkron** pada thread event loop tunggal Node.js (`node:sqlite`), dilindungi oleh pembungkus transaksi `runInTransaction` (`BEGIN IMMEDIATE` / `SAVEPOINT`) serta pembatasan kunci idempotensi dan OCC pada entitas sensitif keuangan dan RBAC.
3. **Batas Skalabilitas Proses Tunggal (`UNK-REG-03`, `DEP-DISC-19`):** Pembatas laju (`rateLimiter` `Map`), daftar blokir internal sementara, serta tiket akses dokumen `DocumentTicketService` (`Map` dengan TTL 60 detik) seluruhnya hidup di **memori proses tunggal Express**, sehingga topologi *multi-worker / horizontal cluster* tidak didukung tanpa refaktor penyimpan terdistribusi.

<!-- PART_OPENER: PART II — TECHNICAL ARCHITECTURE | Bedah mendalam arsitektur teknis Frontend SPA, 18 router Backend Express, skema basis data SQLite 43 tabel beserta 19 kolom JSON, serta aliran data, transaksi, dan sinkronisasi klien-server. -->

# Bab 3: Frontend Architecture {#ch-03}

<div class="source-trace">Sumber Primer: 03-FRONTEND-ARCHITECTURE.md, 22-FRONTEND-DATA-FLOW.md, 29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md</div>

## 3.1 Dual-Shell SPA, Inisialisasi *Fail-Closed* & Organisasi Modul

Aplikasi Frontend (`src/main.tsx` → `src/app/App.tsx`) mengemas seluruh tampilan internal ke dalam satu bundel SPA terpusat tanpa *server-side rendering*:
- **Pemilihan *Shell* Berdasarkan Peran:** Setelah `Auth.tsx` mengautentikasi pengguna melalui `POST /api/auth/login`, peran `administrator`, `admin`, dan `finance` diarahkan ke **Desktop Operational Shell** (navigasi sidebar lengkap), sedangkan peran `messenger` diarahkan khusus ke antarmuka seluler **Mobile-First Messenger Workspace** (`components/messenger/*`).
- **Hidrasi Boot *Fail-Closed*:** Saat aplikasi dimuat dengan token tersimpan (`auth_token`), `App.tsx` memverifikasi sesi melalui `GET /api/auth/me`, memuat izin peran melalui `permissionStore.initFromApi()`, lalu menghidrasi store inti (`orderStore`, `financeStore`, `pricingStore`, `serviceStore`, `estimationStore`, `paymentMethodStore`) secara paralel sebelum merender workspace. **Celah Boot & Logout (`22`, `40`, `SEC-17`, `SEC-21`):** kegagalan jaringan atau status non-`401` saat boot membiarkan state sesi lokal tetap bertahan; saat logout, `ApiUserProvider`, `ApiEmployeeProvider`, `notificationSettingsStore`, dan `auditLog` tidak berlangganan `permissionStore.subscribe()` serta kunci fallback `sun89_auth_token` tidak dibersihkan tuntas.

| Kelompok Modul Frontend (`03` §3–4) | Komponen / Modul Representatif (`src/app/`) | Pola Akses Backend & State |
| --- | --- | --- |
| **1. Shell, Auth & Utilitas** | `Auth.tsx`, `ThemeProvider.tsx`, `ErrorBoundary.tsx`, `NotFoundPage.tsx`, `Profile.tsx`, `Settings.tsx`, `NotificationPopover.tsx`, `NotificationHistory.tsx` | `fetch` langsung + fallback lokal (`notificationSettingsStore`, `Settings.tsx` 2FA kosmetik). |
| **2. Order & Tracking** | `Dashboard.tsx`, `BuatOrder.tsx`, `OrderTracking.tsx`, `OrderHistory.tsx`, `OrderDocumentListSection.tsx`, `MutasiCostFields.tsx`, `CostItemRevisionInfo.tsx`, `PlateNumberInput.tsx`, `DocumentPreviewModal.tsx` | `orderStore` + `orderRepository` (`ApiOrderProvider`) + `documentRepository`; aksi arsip & *Stage 5/6* bercampur `fetch`. |
| **3. Messenger (Admin & Mobile)** | `MessengerTask.tsx`, `MessengerHistory.tsx`, `components/messenger/*`, `messengerTaskAdapter.ts` | `messengerTaskAdapter` langsung memanggil `fetch` (`parseApiErrorResponse` punya bug `.message` di 10 aksi — `API-DISC-03`). |
| **4. Finance & Cetak Dokumen** | `Finance.tsx`, `FinanceContent.tsx`, `FinanceAddPage.tsx`, `FinanceDetailPage.tsx`, `DataPenjualan.tsx`, `InvoiceA5Dialog.tsx`, `KwitansiA5Dialog.tsx`, `VoucherRefundDialog.tsx`, `components/finance/*` | `financeStore` + `financeRepository` (`ApiFinanceProvider`); kalkulator klien `labaRugiCanonical.ts` & `payoutIntentManager.ts`. |
| **5. Master, Estimasi & RBAC** | `MasterDataContent.tsx`, `MasterLayanan.tsx`, `WilayahSamsatManager.tsx`, `MetodePembayaranMaster.tsx`, `BiayaLayanan.tsx`, `HargaDasarSamsat.tsx`, `ManajemenPengguna.tsx`, `AccessManagement.tsx`, `AuditLog.tsx`, `PermanentErasureDialog.tsx`, `components/estimation/*` | `pricingStore` (campur `ApiPricingProvider` & `fetch`), `serviceStore`, `estimationStore`, `paymentMethodStore`, `permissionStore` (*direct fetch*). |
| **6. UI Primitives & Tabel Generik** | `src/app/components/ui/*`, `EnhancedTable.tsx`, `EnhancedTableWithDialogs.tsx`, `NavigationGuardContext.tsx` | Komponen presentasional murni & pengaman navigasi unsaved changes (`useNavigationGuard`). |
| **7. Store (8) & Adapter (4)** | **Stores:** `permissionStore`, `orderStore`, `financeStore`, `pricingStore`, `serviceStore`, `paymentMethodStore`, `estimationStore`, `notificationSettingsStore`. **Adapters:** `dashboardAdapter`, `karyawanPenggunaAdapter`, `messengerTaskAdapter`, `notificationAdapter`. | Pola singleton Pub/Sub (`subscribe()`). `InMemoryStorage` (`memoryStorage.ts`) tidak dipakai oleh `Api*Provider` manapun (`PD-01`). |

<!-- DIAGRAM: D-03-01 | Arsitektur modul Frontend SPA: App Shell vs Messenger Shell, store/adapter, repository/ApiProvider vs direct fetch, serta penyimpanan lokal (Sumber: 03-FRONTEND-ARCHITECTURE.md). -->

## 3.2 Persistensi Klien, *Direct Fetch* & Mekanisme *LiveSyncManager*

Seluruh koordinasi lokal di peramban mengandalkan empat mekanisme Web Storage/API (`03`, `21`, `22`, `27`, `29`):
- **`localStorage` Keys:** `"auth_token"` (kunci token primer), `"sun89_auth_token"` (kunci sekunder yang hanya dibaca oleh `apiOrderProvider`, `apiDocumentProvider`, `serviceStore`, `permissionStore`, dan `verifyOrderCostAsync` — `PD-01`), `"auth_user"` (profil pengguna tercache), `"sun89_sync_pulse"` (fallback pemicu sinkronisasi antar-tab), `"sun89_read_notification_ids"`, `"payout_intents"`, dan `"sun89_cashback_intent_${invoiceId}"` (state niat pencairan cashback `payoutIntentManager.ts`, bertingkat fallback `localStorage → sessionStorage → Map`).
- **Sinkronisasi & Penguncian Browser:** `BroadcastChannel("sun89_order_sync")` mengirimkan pesan `MUTATION_PULSE` ber-throttle `300 ms` (disaring via `CLIENT_TAB_ID`), sedangkan `navigator.locks.request("sun89_payout_lock_${invoiceId}", { mode: "exclusive" })` mencegah eksekusi pencairan paralel pada tab yang sama maupun lintas tab di satu peramban.
- **Window Events:** `"sun89_auth_unauthorized"` aktif dipancarkan saat HTTP `401`, sedangkan listener `window.addEventListener("sun89_order_mutated", ...)` pada `useLiveSync.tsx` adalah *dead code* yang tidak pernah di-*dispatch* di `src/` (`PD-02`).

| Dimensi Klien | Jalur Terstruktur (`Repository → Api*Provider`) | Jalur *Direct Fetch* (`Store / Adapter`) | Dampak Teknis & Ketidakkonsistenan |
| --- | --- | --- | --- |
| **Pengguna** | `orderRepository`, `financeRepository`, `pricingRepository` (read), `documentRepository`, `userRepository`. | `serviceStore`, `estimationStore`, `paymentMethodStore`, `notificationSettingsStore`, `permissionStore`, aksi kurir/order, mutasi Samsat di `pricingStore`. | Perubahan pola tidak terpusat menyulitkan standardisasi header idempotensi, token fallback, dan penanganan error (`XREF-01`, `XREF-04`). |
| **Batas Timeout** | Metode `*Async` memakai `fetchWithTimeout` (`15.000 ms`, `25.000 ms` upload); metode legacy (`updateOrder`, `deleteArchivedOrder`, `User`, `Pricing`) tanpa timeout. | Mayoritas pemanggil tidak memasang `AbortController` timeout (kecuali sebagian store dengan wrapper `10s`–`15s`). | Koneksi macet di jaringan lapangan kurir dapat menahan modal loading tanpa batas waktu yang jelas. |
| **Polling *LiveSyncManager*** | Mem-poll `GET /api/health/live` & menyegarkan store aktif saat tab terlihat setiap **`45.000 ms`** (`HEARTBEAT_INTERVAL_MS = 45000`), focus debounce `10s`, katalog master tiap `5 menit`. | Tooltip UI dan komentar JSDoc `useLiveSync.tsx:6, 512` mengklaim `"Auto-sync setiap 8 dtk"` (`PD-03`). | Ekspektasi kesegaran data real-time meleset hingga 45 detik bila tidak ada fokus ulang tab. |
| **Rollback & Error** | `orderStore` *create/advance* menunggu respons server (*pessimistic*). `deleteArchivedOrder` & `clearArchivedOrders` menelan error (`.catch(() => {})`, `API-DISC-10`). | `addKaryawan`/`updateKaryawan`/`Profile` menampilkan *toast* sukses *fire-and-forget*; `updatePengeluaran` hanya mutasi memori; `2FA OTP` di `Settings.tsx` kosmetik. | State UI dapat menyimpang dari SQLite jika permintaan backend ditolak (`401`/`403`/`500`). |

---

# Bab 4: Backend Architecture {#ch-04}

<div class="source-trace">Sumber Primer: 04-BACKEND-ARCHITECTURE.md, 24-BACKEND-DATA-FLOW.md, 31-API-DOCUMENTATION-OVERVIEW.md, 32-API-ENDPOINT-INVENTORY.md</div>

## 4.1 Siklus Boot Server & Pipeline Request Express 5

Eksekusi dimulai dari [`server/src/server.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/server.ts) yang melakukan tiga tahap inisialisasi berurutan sebelum mendengarkan koneksi TCP pada `CONFIG.PORT` (`3001`, mengikat semua antarmuka `0.0.0.0`/`::`):
1. **`CONFIG.validate()` (`server/src/config/env.ts`):** Memuat berkas lingkungan via Node 22 `process.loadEnvFile()` dan memvalidasi variabel wajib produksi (`JWT_SECRET`, `CORS_ORIGIN`) serta isolasi path staging/test.
2. **`initDatabase({ runSchema: true, allowOperationalWrite: true })` (`db.ts`):** Membuka koneksi tunggal `DatabaseSync`, mengaktifkan `WAL`, `foreign_keys = ON`, dan `busy_timeout = 5000`, menjalankan DDL/migrasi *startup* `initializeSchema()`, lalu `createApp()` mengeksekusi `seedDatabase()` (di setiap mode, termasuk produksi — `DEP-DISC-15`).
3. **Pipeline Middleware Global (`server/src/app.ts`):**
   `trust proxy` (`false` default prod) → `securityHeaders` → `cors()` (`allowedHeaders` melewatkan `Idempotency-Key` & `X-Expected-Version` — `API-DISC-01`) → `express.json({ limit: "10mb" })` → `requestLogger` → **Health Probes** (`/api/health`, `/api/health/live`, `/api/health/ready`, *pra-rate limiter*) → `apiRateLimiter` (`3000` prod / `5000` dev per 15 mnt) → **20 `app.use()` mounts (`18` router)** → penyajian statis Admin SPA `dist/` *(jika `NODE_ENV=production && SERVE_ADMIN_SPA !== "false"`)* → 404 JSON → `errorHandler.ts` global.

> [!NOTE]
> **Rujukan Hitungan Berkas Backend Kanonik (`XDOC-01`):** Repositori memiliki tepat **17 berkas route** (mengekspor **18 objek `Router`** karena `wilayahRoutes.ts` mengekspor `wilayahRouter` dan `samsatOfficeRouter`), dipasang via **20 pemanggilan `app.use()`** (akibat mount ganda `/api/audit*` dan `/api/public*`), dengan **17 berkas controller**, **21 berkas service**, dan **17 berkas `db*Repository.ts`**.

## 4.2 Katalog Lengkap 18 Express Router & Pola Lapisan Aktual

| # | Berkas Route (`server/src/routes/`) | Prefix `app.use()` | Middleware Utama | Controller / Service / Repository (`04`, `32`) |
| --- | --- | --- | --- | --- |
| 1 | `authRoutes.ts` (`authRouter`) | `/api/auth` | `loginRateLimiter`, `validateLoginPayload`, `requireAuth` | `authController` → `authService` → `dbUserRepository` |
| 2 | `orderRoutes.ts` (`orderRouter`) | `/api/orders` | `requireAuth`, `requireRoles`, `requirePermission`, `requireStageAuthority`, payload validators | `orderController` → `orderService` & `orderCorrectionService` → `dbOrderRepository`, `dbOrderCostRevisionRepository` *(+ `dbPermissionRepository`)* |
| 3 | `orderCorrectionRoutes.ts` (`orderCorrectionRouter`) | `/api/order-corrections` | `requireAuth`, `requireRoles` (`POST /review` saja; tanpa `requirePermission`) | `orderCorrectionController` → `orderCorrectionService` → `dbOrderCorrectionRepo` |
| 4 | `messengerRoutes.ts` (`messengerRouter`) | `/api/messenger` | `requireAuth`, `requireRoles`, `requirePermission` | `messengerController` → `messengerService` & `permanentDeleteService` → `dbMessengerRepository` |
| 5 | `financeRoutes.ts` (`financeRouter`) | `/api/finance` | `requireAuth`, `requireRoles`, `requirePermission`, payload validators | `financeController` → `financeService`, `invoicePaymentVerificationService`, `permanentDeleteService`, `canonicalInvoiceCalculator`, `cashLedgerCalculationService` → `dbFinanceRepository` |
| 6 | `pricingRoutes.ts` (`pricingRouter`) | `/api/pricing` | `requireAuth`, `requireRoles` (tulis; tanpa `requirePermission`) | `pricingController` → `pricingService` → `dbPricingRepository`, `dbSamsatTariffRepository` |
| 7 | `estimationRoutes.ts` (`estimationRouter`) | `/api/estimation` | GET: optional `authenticateToken`; Tulis: `requireAuth`, `requireRoles` (tanpa `requirePermission`) | `estimationController` → `estimationService` → `dbEstimationRepository` |
| 8 | `serviceRoutes.ts` (`serviceRouter`) | `/api/services` | `requireAuth`, `requireRoles` (tanpa `requirePermission`) | `serviceController` → `serviceService` → `dbServiceRepository` |
| 9 | `paymentMethodRoutes.ts` (`paymentMethodRouter`) | `/api/payment-methods` | `requireAuth`, `requireRoles`, `requirePermission` | `paymentMethodController` → `paymentMethodService` → repository SQLite metode pembayaran |
| 10 | `wilayahRoutes.ts` (`wilayahRouter`) | `/api/wilayah` | `requireAuth` saja | `wilayahController` → **Service bypass** → `dbWilayahRepository` |
| 11 | `wilayahRoutes.ts` (`samsatOfficeRouter`) | `/api/samsat/offices` | `requireAuth`, `requireRoles` (tulis; tanpa `requirePermission`) | `wilayahController` *(tangkap error sendiri di luar `errorHandler.ts`)* → **Service bypass** → `dbWilayahRepository` + SQL mentah |
| 12 | `documentRoutes.ts` (`documentRouter`) | `/api/documents` | `requireAuth` (kecuali `/preview` & `/download` via `?ticket=`), `uploadRateLimiter`, `multer` | `documentController` *(cek anti-IDOR tiket langsung ke repo)* → `documentService`, `documentTicketService` → `dbDocumentRepository`, `dbOrderRepository`, `LocalDiskDocumentStorage` |
| 13 | `userRoutes.ts` (`userRouter`) | `/api/users` | `requireAuth`, `requireRoles`, `requirePermission`, `requireUserSelfOrAdmin` | `userController` → `userService`, `permanentErasureService` *(bypass pada akun pelanggan via SQL mentah + `dbAuditRepository`)* → `dbUserRepository` |
| 14 | `employeeRoutes.ts` (`employeeRouter`) | `/api/employees` | `requireAuth`, `requireRoles`, `requirePermission` *(kecuali `/operational-lookup`)* | `employeeController` → `employeeService` → `dbEmployeeRepository` |
| 15 | `permissionRoutes.ts` (`permissionRouter`) | `/api/permissions` | `requireAuth`, `requireRoles` (SVP untuk tulis), `permissionValidator` | `permissionController` *(bocor `error.details` di prod)* → **Service bypass** → `dbPermissionRepository`, `dbAuditRepository` |
| 16 | `notificationRoutes.ts` (`notificationRouter`) | `/api/notifications` | `requireAuth`, `requireRoles` (SVP untuk tulis & `/logs`) | `notificationController` → `notificationConfigService` *(SMTP stub)* → `dbNotificationSettingsRepository` |
| 17 | `auditRoutes.ts` (`auditRouter`) | `/api/audit-logs` & `/api/audit` | `requireAuth`, `requireRoles`, `rejectAuditMutation` (`405`) | `auditController` → `auditService` → `dbAuditRepository` |
| 18 | `publicRoutes.ts` (`publicRouter`) | `/api/v1/public` & `/api/public` | `publicGeneralRateLimiter`, `publicOrderRateLimiter`, `publicTrackingRateLimiter`, `loginRateLimiter`, `multer.array("files", 12)`, `extractCustomerAuth` | `publicController` → sebagian `orderService` / `documentService` + **Service bypass** (SQL langsung & `runInTransaction` di controller) |

## 4.3 Penyimpangan Struktural Lintas Lapisan Backend

1. **Full & Hybrid Service Bypass (`04`, `24`):** `wilayahController` dan `permissionController` tidak mempunyai berkas Service sama sekali; `wilayahController` bahkan membungkus `try/catch` lokal yang mengembalikan `{ success: false, message }` datar di luar `errorHandler.ts` (`API-DISC-08`). Sementara itu, `publicController` menulis logika bisnis registrasi, IDOR profil pelanggan, dan penautan kendaraan secara langsung memakai `db.prepare()` & `runInTransaction()`.
2. **Penanganan Error Upload Publik & CORS (`API-DISC-14`, `SEC-18`):** Penolakan origin pada fungsi callback `cors()` (`app.ts:71`) dan `MulterError` pada `publicRoutes.ts:77-82` (tidak dibungkus handler error seperti `documentRoutes.ts:28-43`) menghasilkan objek Error tanpa `statusCode` sehingga dikonversi oleh `errorHandler.ts` menjadi **HTTP `500`**.

---

# Bab 5: Database Architecture {#ch-05}

<div class="source-trace">Sumber Primer: 06-DATABASE-OVERVIEW.md, 07-ENTITY-RELATIONSHIP-DIAGRAM.md, 08-DATA-DICTIONARY.md, 09-JSON-AND-SEMISTRUCTURED-DATA.md, 10-DATABASE-MIGRATIONS.md, 58-DATABASE-DEPLOYMENT-PERSISTENCE.md</div>

## 5.1 Mesin SQLite WAL, Pengaturan *PRAGMA* & Batas Koneksi

Seluruh data relasional sistem disimpan pada satu berkas SQLite (`CONFIG.DB_PATH`, default `server/data/database.sqlite`) yang diakses secara sinkron lewat driver bawaan Node 22 `node:sqlite` (`DatabaseSync`, koneksi singleton `_db` di `db.ts`). Saat inisialisasi koneksi tulis, sistem mengaktifkan tiga PRAGMA wajib:
- `PRAGMA journal_mode = WAL;` — memisahkan berkas log `-wal` dan indeks memori bersama `-shm` agar pembacaan paralel tidak terblokir oleh satu transaksi penulis.
- `PRAGMA foreign_keys = ON;` — mengaktifkan penegakan Foreign Key pada tingkat mesin SQLite *(kecuali saat table-rebuild migration sementara mematikannya)*.
- `PRAGMA busy_timeout = 5000;` — memberi waktu tunggu antrean kunci tulis selama 5.000 ms sebelum melempar `SQLITE_BUSY`.

**Kesenjangan Konfigurasi Persisten (`DEP-DISC-13`):** `PRAGMA synchronous` tidak pernah diatur secara eksplisit di `db.ts`, dan `closeDb()` saat *graceful shutdown* hanya mengeksekusi `_db.close()` tanpa menjalankan `PRAGMA wal_checkpoint(TRUNCATE)` meskipun `docs/production-runbook.md` mengeklaim hal tersebut (`XDOC-14`).

## 5.2 Inventaris 9 Domain & 43 Tabel Skema

Korpus skema aktual (`schema.ts` + migrasi aktif) terdiri dari tepat **43 tabel**, **555 kolom**, dan **55 DDL Foreign Key (`XDOC-02`)**, ditambah **1 tabel historis terhapus** (`employee_accounts`) dan **2 nama tabel referensi SQL yang tidak memiliki DDL** (`payroll_history` di `dbEmployeeRepository`, `order_messenger_tasks` di `dbOrderRepository`):

| Domain Basis Data (`06`, `08`, `65`) | Jml Tabel | Daftar Tabel & Status Keterpakaian di Runtime Aktual |
| --- | ---: | --- |
| **1. Auth, Users & RBAC** | 3 | `users`, `employees`, `role_permissions` *(semua aktif; relasi `users.role ↔ role_permissions.role` bersifat logis)*. |
| **2. Customers & Portal** | 3 | `customers`, `customer_accounts`, `vehicles` *(catatan: nama DDL fisik adalah `vehicles`, bukan `customer_vehicles`; aktif via `/api/v1/public/*` & `/api/users/customers`)*. |
| **3. Core Orders & Lifecycle** | 5 | `orders`, `order_status_history`, `order_cost_revisions`, `order_corrections` *(nama DDL fisik)*, `order_documents` *(legacy/sekunder)*. |
| **4. Documents, Audit & Notifications** | 3 | `documents`, `audit_logs`, `notification_logs` / `notification_settings` / `security_audit_logs` *(pembagian fisik di Domain 4 & 8–9 menghasilkan total tetap 43 tabel sesuai `XDOC-02`: `3+3+5+3+8+11+3+4+3 = 43`)*. |
| **5. Finance & Cash Ledgers** | 8 | `finance_invoices`, `invoice_payments`, `payment_methods`, `kas_kantor`, `kas_messenger`, `pengeluaran`, `messenger_reimbursements`, **`internal_transfers`** *(`410 TRANSFERS_DISABLED` — tidak dipakai runtime)*. |
| **6. Master Data & Pricing** | 11 | **7 Aktif:** `services`, `samsat_offices`, `samsat_pricing`, `service_pricing_configs`, `estimation_templates`, `samsat_tariff_records`, `wilayah_administratif`, **`document_tickets`** *(DDL ada, runtime memakai `Map` memori)*; **4 Legacy:** `biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`, `master_proses_samsat` *(perhitungan tepat 11 tabel sesuai `XDOC-02`)*. |
| **7. Messenger & Analytics** | 3 | **`messenger_tasks`** *(DDL/seed saja; tugas kurir runtime diturunkan dari `orders.data_json`)*, **`laba_rugi_snapshots`** *(tidak dipakai runtime)*, `idempotency_keys` *(aktif)*. |
| **8–9. Timeline, Cleanup & Migrations** | 7 | `order_timeline_processes`, `document_deletion_jobs` / `file_deletion_jobs` *(khusus `PERSONAL_AVATAR`)*, `schema_migrations`, serta tabel pendukung sistem (`08-DATA-DICTIONARY.md`). |

## 5.3 Referensi Ringkas Skema 20 Tabel Inti (`08-DATA-DICTIONARY.md`)

Tabel di bawah merangkum struktur kunci Primary Key, jumlah kolom, Foreign Key DDL aktif, dan indeks pada 20 entitas paling sentral di Admin SUN89:

| Tabel (`08`) | PK | Kolom Kunci & Jml | DDL Foreign Keys (`REFERENCES`) | Constraint & Indeks Utama |
| --- | --- | --- | --- | --- |
| `users` | `id` (INT AI) | `employee_id`, `email`, `password_hash`, `password_salt`, `nama`, `jabatan`, `role`, `status`, `avatar_url`, `last_login_at` *(13)* | `employee_id -> employees(id) ON DELETE SET NULL` | `UQ(employee_id)`, `UQ(email)`; `idx_users_role`, `idx_users_status` |
| `employees` | `id` (TEXT) | `nik_ktp`, `nama_lengkap`, `no_hp`, `wilayah`, `jabatan`, `status_karyawan`, `gaji_pokok`, `tanggal_bergabung` *(15)* | *Tidak ada* | `UQ(nik_ktp)`; `idx_employees_nik`, `_wilayah`, `_jabatan` |
| `role_permissions` | `role` (TEXT) | `role`, `permissions_json`, `updated_at`, `updated_by` *(4)* | *Tidak ada* | PK pada `role`; tanpa indeks sekunder |
| `customers` | `id` (TEXT) | `tipe_pelanggan`, `nama_lengkap`, `nomor_wa`, `email`, `provinsi`, `kota_kabupaten`, `kecamatan`, `detail_alamat`, `link_google_maps` *(16)* | *Tidak ada* | `idx_customers_wa`, `_nama`, `_tipe` |
| `customer_accounts` | `id` (TEXT) | `customer_id`, `email`, `password_hash`, `password_salt`, `status_akun`, `last_login_at` *(9)* | `customer_id -> customers(id) ON DELETE CASCADE` | `UQ(email)` *(tidak ada `UQ(customer_id)` — `SEC-02`)*; `idx_cust_accounts_email`, `_cust` |
| `vehicles` | `id` (TEXT) | `customer_id`, `nopol`, `r4_r2`, `merk`, `model`, `tahun_pembuatan`, `nomor_rangka`, `nomor_mesin`, `nama_pemilik_stnk` *(12)* | `customer_id -> customers(id)` | `UQ(nopol)`, `CHECK(r4_r2 IN ('R4','R2'))`; `idx_vehicles_customer`, `_nopol` |
| `orders` | `order_no` (TEXT) | `customer`, `nomor_hp`, `layanan`, `nopol`, `current_step`, `current_stage_name`, `payment_status`, `total_biaya`, `is_archived`, `data_json`, `service_id`, `customer_id`, `vehicle_id`, `samsat_asal_id`, `samsat_tujuan_id`, `biaya_jasa`, `biaya_antar_jemput`, `is_cost_verified`, `cost_completeness_status` *(34)* | `service_id`, `customer_id`, `vehicle_id`, `samsat_asal_id`, `samsat_tujuan_id`, `created_by_employee_id` | 9 indeks aktif (`_stage`, `_archived`, `_customer`, `_customer_id`, `_vehicle_id`, `_service_id`, `_samsat_*`, `_created_by`); proposal `idx_orders_nopol_clean` belum diterapkan |
| `order_status_history` | `id` (INT AI) | `order_no`, `step_sebelumnya`, `step_baru`, `stage_name`, `catatan`, `diubah_oleh_employee_id`, `waktu_transisi` *(8)* | `order_no -> orders(order_no) ON DELETE CASCADE`, `diubah_oleh_employee_id -> employees(id)` | `idx_order_status_history_order`, `_employee` |
| `order_cost_revisions` | `id` (TEXT) | `order_no`, `item_key`, `item_name`, `source_layer`, `samsat_base_price`, `service_fee_price`, `previous_price`, `proposed_price`, `approved_price`, `approval_status`, `stage`, `approved_by_employee_id` *(21)* | `order_no -> orders(order_no) ON DELETE CASCADE` | `CHECK(source_layer IN ('MESSENGER','ADMIN','SUPERVISOR'))`, `CHECK(approval_status IN ('MENUNGGU_PERSETUJUAN','DISETUJUI'))`; `idx_order_cost_rev_order`, `_item` |
| `order_corrections` | `id` (TEXT) | `order_no`, `category`, `linked_duplicate_order_no`, `reason`, `status`, `requested_by`, `reviewed_by`, `review_notes` *(13)* | `order_no -> orders(order_no) ON DELETE CASCADE` | `CHECK(status IN ('Diajukan','Disetujui','Ditolak'))`; `idx_order_corrections_order`, `_status` |
| `finance_invoices` | `id` (INT AI) | `invoice_no`, `order_no`, `customer`, `status`, `total_tagihan`, `dibayar`, `sisa`, `biaya_samsat`, `overpayment`, `settlement_condition`, `refund_status`, `cashback_nominal`, `cashback_status`, `profit_final`, `profit_status`, `cost_verification_status`, `data_json` *(34)* | `service_id -> services(id)`, `customer_id -> customers(id)` *(tidak ada FK ke `orders`)* | `UQ(invoice_no)`, `CHECK(is_explicit_zero IN (0,1))`; `idx_invoices_order` *(menjadi UQ hanya bila CLI `2026-11-12-001` dijalankan)* + 7 indeks status/komposit |
| `invoice_payments` | `id` (INT AI) | `payment_id`, `invoice_no`, `order_no`, `nominal`, `metode_pembayaran`, `tanggal_bayar`, `document_id`, `kas_kantor_id`, `status_verifikasi`, `idempotency_key`, `is_void`, `reversal_kas_id`, `payment_method_snapshot` *(25)* | `invoice_no (CASCADE)`, `order_no (RESTRICT)`, `document_id (SET NULL)`, `kas_kantor_id (SET NULL)`, `metode_pembayaran_id`, `verified_by_employee_id`, `reversal_kas_id` | `UQ(idempotency_key)`, `CHECK(nominal > 0)`, `idx_inv_payments_payment_id` (UQ) + 7 indeks |
| `payment_methods` | `id` (TEXT) | `nama_metode`, `bank`, `nama_rekening`, `nomor_rekening`, `status` *(8)* | *Tidak ada* | Partial UQ: `idx_payment_methods_account` (Transfer Bank bernorek) & `idx_payment_methods_tunai_active` |
| `kas_kantor` | `id` (INT AI) | `tanggal`, `keterangan`, `status`, `debit`, `kredit`, `saldo`, `penanggung_jawab`, `kategori`, `order_no`, `invoice_no`, `payment_method_id`, `payment_method_snapshot` *(15)* | `penanggung_jawab_employee_id -> employees(id)`, `payment_method_id -> payment_methods(id)` | `idx_kas_kantor_order`, `_penanggung_jawab`, `_payment_method` |
| `kas_messenger` | `id` (INT AI) | `tanggal`, `jenis`, `messenger`, `keterangan`, `debit`, `kredit`, `total`, `order_no`, `reimbursement_id`, `messenger_id`, `payment_method_id`, `payment_method_snapshot` *(17)* | `messenger_id -> messengers(id)`, `payment_method_id -> payment_methods(id)` | `idx_kas_messenger_messenger`, `_tanggal`, `_reimb`, `_messenger_id`, `_payment_method` |
| `pengeluaran` | `id` (INT AI) | `tanggal`, `keterangan`, `nominal`, `penanggung_jawab`, `kategori`, `order_no`, `invoice_no`, `reimbursement_id`, `payment_method_id` *(12)* | `reimbursement_id -> messenger_reimbursements(id)`, `penanggung_jawab_employee_id`, `payment_method_id` | `idx_pengeluaran_order`, `_reimbursement`, `_penanggung_jawab`, `_payment_method` |
| `messenger_reimbursements` | `id` (TEXT) | `employee_id`, `messenger_name`, `order_no`, `category`, `amount`, `approved_amount`, `rejected_amount`, `status`, `items_json`, `pengeluaran_id`, `kas_messenger_id`, `channel` *(29)* | `messenger_id -> messengers(id)`, `approved_by_employee_id -> employees(id)` | `idx_reimb_employee`, `_order`, `_status`, `_kas_msg`, `_messenger_id`, `_approved_by` |
| `documents` | `id` (TEXT) | `order_no`, `invoice_id`, `document_type`, `original_name`, `storage_name`, `mime_type`, `size_bytes`, `sha256`, `uploaded_by_id`, `metadata_json`, `is_active` *(16)* | `order_no -> orders(order_no) ON DELETE SET NULL`, `invoice_id -> finance_invoices(invoice_no) ON DELETE SET NULL` | `UQ(storage_name)`; `idx_documents_order`, `_invoice`, `_storage_name`, `_active` |
| `idempotency_keys` | `key` (TEXT) | `key`, `scope`, `user_id`, `request_hash`, `resource_id`, `response_json`, `created_at` *(7)* | *Tidak ada (tanpa `expires_at` / TTL — `BL-DISC-23`)* | `idx_idempotency_scope` `(scope, key)`, `idx_idempotency_scope_resource` |
| `audit_logs` | `id` (TEXT) | `user_id`, `user_name`, `user_role`, `action`, `module`, `details`, `metadata_json`, `created_at` *(9)* | *Tidak ada* | `idx_audit_created` `(created_at)` |

## 5.4 Relasi Inti & Diagram ERD Terkurasi

Empat diagram vektor di bawah memetakan hubungan paling vital pada basis data lintas domain identitas/RBAC, order operasional, keuangan, dan master data/tarif:

<!-- DIAGRAM: D-07-02 | Domain ERD Identitas, Karyawan, Pelanggan & RBAC — memperlihatkan DDL FK aktif versus relasi logis role_permissions (Sumber: 07-ENTITY-RELATIONSHIP-DIAGRAM.md). -->

<!-- DIAGRAM: D-07-03 | Domain ERD Inti Order & Operasional — mencakup orders, riwayat status, proses timeline, revisi biaya Stage 4–6, dan permintaan koreksi (Sumber: 07-ENTITY-RELATIONSHIP-DIAGRAM.md). -->

<!-- DIAGRAM: D-07-04 | Domain ERD Keuangan & Buku Kas — memetakan finance_invoices, invoice_payments, kas_kantor, kas_messenger, pengeluaran, dan messenger_reimbursements (Sumber: 07-ENTITY-RELATIONSHIP-DIAGRAM.md). -->

<!-- DIAGRAM: D-07-05 | Domain ERD Master Data & Pricing — memetakan services, samsat_offices, samsat_pricing, service_pricing_configs, estimation_templates, dan wilayah_administratif (Sumber: 07-ENTITY-RELATIONSHIP-DIAGRAM.md). -->

### Proyeksi Kolom SQL `dbOrderRepository` vs `orders.data_json` (`25`, `dbOrderRepository.ts`)

- **`saveOrder` (`dbOrderRepository.ts:421–428`, `28` nilai parameter + `updated_at` = `29` kolom):** `order_no`, `customer`, `nomor_hp`, `layanan`, `nopol`, `current_step`, `current_stage_name`, `payment_status`, `total_biaya`, `is_archived`, `biaya_jasa`, `biaya_antar_jemput`, `nama_penerima_keluar`, `bank_uang_keluar`, `metode_pembayaran_keluar`, `alasan_pending`, `data_json`, `created_at`, `updated_at`, `service_id`, `tanggal_masuk_berkas`, `samsat_asal`, `samsat_tujuan`, `samsat_asal_id`, `samsat_tujuan_id`, `is_cost_verified`, `cost_completeness_status`, `cost_verified_at`, dan `cost_verified_by`.
- **`updateOrder` (`dbOrderRepository.ts:639–666`, `26` kolom):** Memperbarui daftar identik tanpa `order_no`, `is_archived`, dan `created_at` (sambil mengunci `serviceRequirementsSnapshot` dan membuang `costChangeRevisions` dari `data_json`). Lima kolom tambahan pada skema `orders` (`customer_id`, `vehicle_id`, `cashback_mitra`, `channel_order`, `created_by_employee_id`) hanya diisi oleh jalur portal pelanggan `publicController`.

## 5.5 Pola 19 Kolom JSON, Relasi Logis & Evolusi Skema 4-Jalur

1. **Penulisan Ganda SQL + JSON & *Read-Time Overwrite* (`09`, `25`):** Seluruh **19 kolom JSON** tersebar di 19 tabel tanpa satupun constraint `CHECK(json_valid(...))`. Saat menulis ke `orders`, `dbOrderRepository` menyinkronkan **28 kolom SQL saat *insert*** (**26 saat *update***) sekaligus menyimpan objek penuh ke `orders.data_json` (setelah me-strip `costChangeRevisions`). Saat membaca (`mapRowToOrder`), kolom SQL terindeks **selalu menimpa** properti identik di `data_json`.

| # | Tabel (`09`) | Kolom JSON | Struktur & Muatan Utama |
| --- | --- | --- | --- |
| 1 | `orders` | `data_json` | Objek `OperationalOrder` lengkap (`clientDocuments`, `samsatProcesses`, `payment`, `taskAcceptance`, `costSnapshot`; tanpa `costChangeRevisions`). |
| 2 | `finance_invoices` | `data_json` | Objek `InvoiceBillingRecord` (`phone`/`email`/`alamat`, `nopol`, `r4r2`, `costClassification`, `payoutVersion`, `payoutHistory[]`, `isExplicitZero`). |
| 3 | `services` | `requirements` | Array JSON `string[]` daftar syarat dokumen (`DEFAULT '[]'`). |
| 4 | `samsat_pricing` | `data_json` | Objek `SamsatCostItem` + flag mirror (`basePrice`, `basePriceR2`, `active`, `isActiveR2`, `isConfigured`). |
| 5 | `service_pricing_configs` | `data_json` | Objek aturan tarif per `(service, samsat/wilayah)`: `biayaJasa`, `biayaAntarJemput`, tarif `R2`/`R4`, `components`. |
| 6 | `estimation_templates` | `data_json` | Objek `EstimationTemplateConfig` (`pembagiBulan`, `kelipatanPembulatan`, tarif pokok, `accIdRates`, `components`). |
| 7 | `role_permissions` | `permissions_json` | Objek matriks izin (`version`, `modules[key].{view,manage}`, `stages` dengan invarian `stage6_supervisi === false` non-SVP). |
| 8–10 | `documents`, `audit_logs`, `security_audit_logs` | `metadata_json` | Objek metadata kontekstual / `null` (slot dokumen, fase upload, muatan audit, `updatedUserIds` penghapusan). |
| 11 | `notification_settings` | `recipient_emails` | Array JSON `string[]` penerima email tervalidasi (`DEFAULT '[]'`). |
| 12 | `messenger_reimbursements` | `items_json` | Array JSON rincian item klaim kurir / `null`. |
| 13 | `idempotency_keys` | `response_json` | Objek respons sukses HTTP yang di-cache untuk pemutaran ulang (*replay*). |
| 14–16 | `kas_kantor`, `kas_messenger`, `invoice_payments` | `payment_method_snapshot` | Snapshot beku metode pembayaran saat transaksi (`id`, `nama_metode`, `bank`, `nomor_rekening`, `nama_rekening`). |
| 17–18 | `biaya_layanan`, `aturan_estimasi` *(Legacy)* | `biaya_lainnya_json`, `aturan_pemutihan_json` | Objek JSON legacy (`DEFAULT '{}'`), tidak dibaca jalur tarif kanonik aktif. |
| 19 | `schema_migrations` | `contract_json` | Ringkasan kontrak migrasi Phase 3B / `null`. |

2. **Empat Jalur Migrasi Terfragmentasi (`10`, `58`, `DEP-DISC-14`):**
   - **Jalur 1 — Fungsi Inline di `schema.ts:initializeSchema()`:** Dijalankan tiap boot server; memuat **10 helper `addColumnIfNotExists`/`ALTER`**, **6 table-rebuild dengan `PRAGMA foreign_keys = OFF`** (`migrateDocumentsTable`, `consolidateEmployeesAndUsersMigration`, `migrateFileDeletionJobsTable`, `migratePaymentMethodsTable`, `migratePricingTables`, `migrateSamsatVehicleSplitColumns`), serta **5 migrasi data/backfill idempoten** (`migrateEstimationSkpRenameAndRemoveOldAccId`, `cleanupLegacyStandardPricingItems`, `seedCanonicalServices`, `reconcileLegacyDocuments`, `backfillHistoricalFinanceData`), ditambah `ALTER` defensif di `dbFinanceRepository.ts` & `dbWilayahRepository.ts`.
   - **Jalur 2 — Lima Skrip Bertanggal (`server/src/database/migrations/`):** `2026-11-11-001` (*kas domain separation*, auto-startup tanpa catat ke `schema_migrations`), `2026-11-12-001` (*invoice `order_no` UNIQUE*, **tidak dipanggil saat startup**, `UNK-REG-06`), `2026-11-14-001` (*admin Stage 4 RBAC parity*, auto-run di `seedDatabase()`), `2026-11-15-001` (*normalisasi `'svp'` -> `'administrator'`*, **hanya CLI manual** `--db --execute --approve --confirm-operational-db`), dan `2026-11-19-001` (`order_cost_revisions`, auto-startup).
   - **Jalur 3 — Proposal SQL Statis:** `001_add_nopol_clean_functional_index.sql` (`PROPOSAL READY`, belum dieksekusi).
   - **Jalur 4 — Kerangka Terstruktur Belum Terpasang (`DEFERRED`):** `migrationFramework.ts` (SHA-256 checksum & differential FK check) + kontrak `phase3bContracts.ts` (`M1`–`M5`) belum dihubungkan ke siklus startup aplikasi.

---

# Bab 6: Application & Data Flow {#ch-06}

<div class="source-trace">Sumber Primer: 21-APPLICATION-DATA-FLOW-OVERVIEW.md, 23-API-REQUEST-LIFECYCLE.md, 25-ORDER-DATA-FLOW.md, 27-FINANCE-DATA-FLOW.md, 28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md, 29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md, 30-PHASE-D-DATA-FLOW-REPORT.md</div>

<!-- DIAGRAM: D-21-01 | Peta menyeluruh aliran data aplikasi: tiga jalur transport klien-server, lapisan bypass backend, serta empat batas persistensi utama (Sumber: 21-APPLICATION-DATA-FLOW-OVERVIEW.md). -->

## 6.1 Siklus Request–Response API (18 Langkah) & Penelusuran 4 Alur Kritis

<!-- DIAGRAM: D-23-01 | Siklus hidup 18 langkah Request-Response API melintasi guard browser, middleware Express, transaksi SQLite, sanitasi errorHandler, hingga pembaruan store UI (Sumber: 23-API-REQUEST-LIFECYCLE.md). -->

Setiap panggilan REST menempuh **18 langkah deterministik** (`23-API-REQUEST-LIFECYCLE.md:11–33`) dari aksi pengguna hingga pembaruan state store:

| Tahap | Langkah Eksekusi Klien → Server → Klien (`23`) | Mekanisme & Titik Kendali Aktual |
| --- | --- | --- |
| **Klien (1–3)** | **1.** *Trigger UI & Lock* → **2.** *Payload DTO & Auth Header* → **3.** *HTTP Transport* | `useActionFeedback.ts:131` mencegah klik ganda (`409 CONCURRENT_GUARD`); `sanitizeUpdatesForPut` & `localStorage` (`auth_token` / `sun89_auth_token`) menyiapkan request; `fetchWithTimeout` (`15s` umum / `25s` upload) atau `fetch` mentah mengirim ke `"/api"`. |
| **Middleware (4–11)** | **4.** `trust proxy` & `securityHeaders` → **5.** `cors` → **6.** Body Parser (`10mb`/Multer) → **7.** `requestLogger` → **8.** Health Probes → **9.** Rate Limiter → **10.** `requireAuth` → **11.** RBAC (`requireRoles` / `requirePermission` / `requireStageAuthority`) | Memasang `X-Request-Id`, menyensor param sensitif (`token`, `password`, `secret`, `key`, `ticket`, `authorization`), melewati limit pada `/api/health*`, menegakkan 6 `Map` limiter (`429`), meng-query ulang `users.status === 'Aktif'`, lalu mengevaluasi izin modul/tahap. *(Anomali `CORS`: origin ditolak melempar Error tanpa `statusCode` → `500`.)* |
| **Eksekusi (12–16)** | **12.** Normalisasi Alias & Validasi (`403 PROTECTED_FIELD_VIOLATION`) → **13.** Controller → Service / Bypass → **14.** `runInTransaction` + Storage → **15.** Envelope JSON / Binary → **16.** `errorHandler.ts` | `aliasNormalizer.ts` menolak `400 CONFLICTING_ALIASES`; SQLite menulis sinkron di `BEGIN IMMEDIATE`; di produksi `errorHandler` menyensor pesan SQL/path OS & `details` (kecuali bypass `wilayahController` & `permissionController`). |
| **Klien Akhir (17–18)** | **17.** Parsing Error (`parseApiErrorResponse` & `actionErrorClassifier`) → **18.** Pembaruan Store & Re-render React | HTTP `401` memancarkan window event `"sun89_auth_unauthorized"` untuk auto-logout; store melakukan pembaruan cache (pessimistic, optimistic + sync, atau fire-and-forget). |

Tabel berikut meringkas **empat alur bisnis paling kritis** melintasi 18 langkah tersebut:

| Alur Data Kritis | Titik Masuk → Middleware → Service / Repo → Persistensi | Efek Samping, Transformasi & Celah Teramati |
| --- | --- | --- |
| **1. Pembuatan & Progres Order (`25`)** | `BuatOrder.tsx` / `OrderTracking.tsx` → `POST /api/orders` → `requirePermission(manage)` → `orderService.createOrderWithIdempotency()` → `dbOrderRepository.createOrder()` | Server memaksa generasi `ORD-YYMM-*` & `INV-MMYY-*` (`BD-FIN-03`), membekukan `ServiceRequirementsSnapshot` & `costSnapshot`, serta menulis ganda ke 28+1 kolom `orders`, `orders.data_json`, dan `finance_invoices`. **Celah (`PD-07`):** pra-tx menulis `idempotency_keys` tanpa prefiks + hash 6-field (vs `canonicalHasher` 11-field), dan `addContractDataAsync` selalu jatuh ke cabang fallback karena `orderStore` tak mendaftarkan `setOrderAsyncCreator` (`PD-09`). |
| **2. Bayar, Kas Kantor & Profit (`27`)** | `FinanceContent.tsx` (`POST /invoices/:id/pay` autoVerify) atau Order (`POST /orders/:orderNo/verify-payment`) → `financeService.verifyPayment()` → `runInTransaction()` | Mengupdate `invoice_payments` (`TERVERIFIKASI`), `kas_kantor` (`PEMBAYARAN_INVOICE`), `finance_invoices`, & `orders.data_json.payment`. Saat baca (`GET`), `applyCanonicalCalculation()` menghitung ulang `terbayar`, `sisa`, `matchedCOGS`, dan `grossProfit` secara proporsional. **Celah (`PD-05`, `PD-06`):** jalur ketiga `/invoices/:id/payments/:pid/verify` melewatkan sync `finance_invoices` & `orders.data_json`, sementara `recordPayment` mengirim `"Idempotency-Key"` tanpa `X-`. |
| **3. Unggah, Tiket & Stream Dokumen (`28`)** | `OrderDocumentListSection.tsx` → `POST /api/documents/upload` (`multer memoryStorage`, `fileValidation.ts`) → `LocalDiskDocumentStorage` (`0o640`) + `documents` → `POST /documents/:id/ticket` → `GET /documents/:id/preview?ticket=...` | Berkas ditulis langsung via `writeFile` dengan UUID; pratinjau memakai tiket `tkt_<64 hex>` di `Map` memori (`TTL 60s`, maks `30` request `preview`, `1` kali `download`) plus CSP `frame-ancestors`. **Celah (`SEC-05`, `SEC-13`, `DEP-DISC-18`):** upload/link-order tidak cek kepemilikan order; streaming tiket tidak mengecek ulang `users.status`. |
| **4. Portal Publik & Tracking (`28`)** | Portal Eksternal → `publicRoutes.ts` (`300/15m` & `30/15m` / `60/1m`) → `publicController.ts` (`upload.array("files", 12)` + `orderService` + SQL langsung) | Menggunakan `publicPricingEstimator.ts` (tanpa fallback lintas-Samsat), mengaitkan dokumen unggahan ke `usr-public-web`, dan mengombinasi masking PII pada `tracking?nopol=`. **Celah (`API-DISC-14`, `SEC-02..04`, `SEC-16`):** `MulterError` melempar `HTTP 500`; registrasi & profil membuka IDOR pelanggan serta `customerId` spoofing. |

### Enkapsulasi Error & Katalog Kode Status HTTP (`33`, `37`)

| Kode HTTP | Kode Error Representatif (`33`, `37:28–41`) | Contoh Kondisi Pemicu |
| :---: | --- | --- |
| **`400`** | `VALIDATION_ERROR`, `CONFLICTING_ALIASES`, `INVALID_PRICING`, `MISSING_IDEMPOTENCY_KEY`, `EXPECTED_VERSION_REQUIRED`, `INVALID_STAGE_TRANSITION`, `INVALID_ROLLBACK`, `MESSENGER_NOTES_NOT_ALLOWED`, `INVALID_FILE_SIGNATURE`, `MIME_MISMATCH`, `AMBIGUOUS_PAYOUT_TYPE` | Pelanggaran skema input, alias bertentangan, catatan bebas kurir (`BD-WF-01`), tipe file ilegal, atau void cashback tanpa `payoutId`. *(Anomali: `userService.deleteUser` self-delete melempar HTTP `400` berkode `"FORBIDDEN"`.)* |
| **`401`** | `UNAUTHENTICATED`, `UNAUTHORIZED`, `REVOKED_IDENTITY`, `ACCOUNT_INACTIVE`, `INVALID_CREDENTIALS` | Token absen/kedaluwarsa, pengguna terhapus/nonaktif di SQLite, atau sandi login salah (`401` memicu auto-logout di browser). |
| **`403`** | `FORBIDDEN`, `PROTECTED_FIELD_VIOLATION`, `FORBIDDEN_NOT_SVP`, `FORBIDDEN_DOCUMENT_ACCESS`, `FORBIDDEN_TASK_ACCESS`, `IDEMPOTENCY_USER_MISMATCH`, `MESSENGER_NO_EMPLOYEE_ID` | Akses non-SVP ke Stage 6 / `void*` / `DELETE /finance/*`, pelanggaran `43` field terlarang, `role_permissions` menolak, atau akun `ACCOUNT_INACTIVE` sebelum cek password (`SEC-20`). |
| **`405` / `410`** | `AUDIT_LOG_IMMUTABLE` (`405`), `TRANSFERS_DISABLED` (`410`) | `DELETE/clear` pada `/api/audit-logs*` & mutasi `/api/finance/transfer/*` yang sengaja dinonaktifkan untuk semua peran termasuk SVP. |
| **`409`** | `DUPLICATE_RECORD`, `EMAIL_EXISTS`, `NIK_ALREADY_EXISTS`, `VEHICLE_EXISTS`, `ALREADY_VERIFIED`, `TASK_ALREADY_ACCEPTED`, `CONCURRENT_MODIFICATION`, `CONCURRENCY_CONFLICT`, `IDEMPOTENCY_CONFLICT`, `NEGATIVE_BALANCE_VIOLATION` | Konflik data unik, klaim kurir paralel, ketidakcocokan OCC `payout_version`/`role_permissions`, saldo kas menjadi `< 0`, atau reuse kunci idempotensi berbeda payload/aktor. |
| **`422` / `503`** | `IDEMPOTENCY_CONFLICT` (`422` `POST /orders`), `AMBIGUOUS_PAYMENT_TARGET` (`422`), `ERASURE_BLOCKED` (`422`), `SERVICE_UNAVAILABLE` (`503`) | Konflik payload pembuatan order, multi-pembayaran pending tanpa `paymentId`, kegagalan prasyarat *Permanent Erasure*, atau antrean `SQLITE_BUSY` / readiness `/health/ready` gagal. |

## 6.2 Normalisasi Zona Waktu, Pembaruan State Klien & Pemulihan Kegagalan

- **UTC di Penyimpanan vs WIB di Pembukuan (`24`, `50`):** Timestamp event operasional dan audit disimpan sebagai string UTC ISO-8601 (`timestampSerializer.ts`), namun seluruh laporan berperiode (`computeCanonicalLabaRugi`, `kas_kantor`, filter tanggal penjualan) memotong hari menggunakan jendela **Asia/Jakarta (`WIB`, UTC+7)** `[startMs, endMs)` (`dateNormalizer.ts`, `datePeriod.ts`).
- **Tiga Pola Mutasi State & Pemulihan di Frontend (`22`, `29`):**
  1. ***Pessimistic + Web Lock + Intent Journal* (Cashback/Refund):** `payoutIntentManager.ts` mencatat niat ke `localStorage["sun89_cashback_intent_${invoiceId}"]` di bawah kunci `navigator.locks`. Bila jaringan putus di tengah POST sehingga terjadi `UNKNOWN_OUTCOME`, halaman memuat ulang dapat mendeteksi intent menggantung dan memanggil `reconcileWithInvoice()` (mencocokkan **7 atribut** transaksi terhadap respons server) sebelum mengizinkan percobaan ulang.
  2. ***Optimistic Cache + Refresh* (Order, Invoice, Payment):** `orderStore` memelihara urutan via `inFlightMutationCount` / `latestAppliedGetId`, sedangkan `apiFinanceProvider` menggabungkan snapshot kas (`mergeLedgerSnapshot`). Namun `recordPayment` di provider tidak segera menarik ulang `/kas-kantor` (`PD-04`) dan `lunasIdempotencyKey` pembayaran hanya hidup di state React sementara sehingga hilang pada *page refresh* (`29`).
  3. ***Fire-and-Forget tanpa Rollback* (Arsip & Master Admin):** `deleteArchivedOrder`, `clearArchivedOrders`, beberapa form HR/Master, dan `updatePengeluaran` tidak membatalkan perubahan UI lokal apabila API gagal atau belum tersedia (`PD-02`, `PD-09`, `BL-DISC-25`).
- **Inkonsistensi Enkapsulasi Error API (`23`, `37`):** `errorHandler.ts` menyamarkan detail SQLite, path Windows/Unix, dan stack trace saat `NODE_ENV=production`. Sebaliknya, `wilayahController` bypassing `errorHandler` dengan format `{ success: false, message }`, `permissionController` meloloskan `error.details` di produksi (`API-DISC-16`), dan penolakan CORS (`app.ts:71`) maupun `MulterError` publik (`publicRoutes.ts:80`) jatuh ke **HTTP `500`** (`PD-08`, `SEC-18`).

<!-- PART_OPENER: PART III — BUSINESS WORKFLOWS | Aturan otorisasi identitas dan peran, serah terima lintas-peran H1–H7, siklus order 8 tahap, logika penentuan tarif dan rumus estimasi, isolasi COGS Samsat, serta alur tugas kurir dan reimbursement. -->

# Bab 7: User Roles & Permissions {#ch-07}

<div class="source-trace">Sumber Primer: 12-USER-FLOW-OVERVIEW.md, 17-MASTER-DATA-AND-ADMIN-WORKFLOW.md, 19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md, 41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md</div>

## 7.1 Identitas Kanonis (`canonicalIdentity.ts`) & Profil Peran

Backend menormalisasi identitas internal secara *fail-closed* melalui `server/src/utils/canonicalIdentity.ts` sebelum mengevaluasi RBAC:
- **`CANONICAL_ROLES` (`L15`):** `"administrator"`, `"admin"`, `"finance"`, dan `"messenger"` (sedangkan `"customer"` dikelola terpisah pada `/api/v1/public/*`).
- **`JABATAN_TO_CANONICAL_ROLE` (`L60–66`):** `SVP -> "administrator"`, `ADMIN -> "admin"`, `FINANCE -> "finance"`, `MESSENGER -> "messenger"`, `KURIR -> "messenger"`.
- **`normalizeCanonicalRole` & `resolveCanonicalRoleFromUser` (`L129–188`):** Memetakan `"kurir"` ke `"messenger"`, **menolak `"svp"`, `"spv"`, atau `"supervisor"` menjadi `null`**, serta mewajibkan konsistensi antara `jabatan` dan `users.role` *(kecuali transisi legacy `SVP + "svp"` dan `MESSENGER/KURIR + "kurir"` yang masih menunggu CLI migrasi `2026-11-15-001` — `XDOC-10`)*.

| Peran Kanonis (`users.role`) | Jabatan UI | Ruang Lingkup Operasional, Izin & Pembatasan |
| --- | --- | --- |
| **`administrator`** | `SVP` | Otoritas puncak mutlak (*selalu bypass* `requireRoles`, `requirePermission`, dan `requireStageAuthority`). Memakai profil statis `CANONICAL_PERMISSIONS.administrator` di kode (tidak dibaca dari `role_permissions`). Pemegang eksklusif **Stage 6 (`Supervisi`)**, `void*` pembayaran/cashback/reimbursement, penghapusan permanen buku kas (`DELETE /finance/*`), *Permanent Erasure*, pengeditan RBAC (`PUT /permissions/:role`), dan konfigurasi SMTP. |
| **`admin`** | `ADMIN` | Mengelola order Stages 1–5 & 7–8, `BuatOrder`, verifikasi dokumen Stage 3 & 5, revisi/penugasan kurir, akun pengguna/pelanggan, serta master tarif/layanan/estimasi. Dilarang masuk Stage 6, mengeksekusi void, atau mengakses penghapusan permanen. Profil RBAC-nya dapat disunting oleh SVP (`EDITABLE_ROLES`). |
| **`finance`** | `FINANCE` | Mengelola verifikasi pembayaran tagihan, pencairan cashback & refund (`KELEBIHAN`/`KOMISI`), `kas_kantor`, `pengeluaran`, `kas_messenger`, rekonsiliasi profit, `payment-methods`, dan pencairan reimbursement kurir. Dilarang keras memajukan/memundurkan tahap order (`auth.ts:270`) serta void/delete permanen kas. |
| **`messenger`** | `MESSENGER` / `KURIR` | Mengakses antrean tugas (`/my-tasks`), klaim pool terbuka (`/accept`), penolakan (`/decline`), eksekusi lapangan (Stage 2, 4, 7), riwayat, dan pengajuan reimbursement ke `kas_messenger`. Ditolak dari perubahan matriks RBAC (`400` oleh `permissionValidator.ts`), verifikasi pembayaran, & penulisan catatan bebas (`BD-WF-01`). |
| **`customer`** *(Portal Eksternal)* | `Customer` | Aktor publik melalui `/api/v1/public/*` (`extractCustomerAuth`). Mengelola profil pribadi, daftar kendaraan, dan pemantauan order terkait *(terkena celah `SEC-02`, `SEC-03`, `SEC-04`, `SEC-08`)*. |

## 7.2 Mesin Otorisasi RBAC (`role_permissions` & `requireStageAuthority`)

1. **Matriks Modular Lengkap (`34` `CANONICAL_MODULE_KEYS` + `8` `CANONICAL_STAGE_KEYS`, `permissionValidator.ts:16–68`):**
   - **34 Kunci Modul:** `dashboard`, `finance`, `finance-profit`, `finance-kas-messenger`, `finance-kas-kantor`, `finance-pengeluaran`, `finance-penjualan`, `finance-tagihan`, `finance-laba-rugi`, `finance-belum-bayar`, `finance-profit-pending`, `finance-cashback-pending`, `master-data`, `master-layanan`, `master-samsat`, `master-biaya-layanan`, `master-harga-dasar-samsat`, `master-metode-pembayaran`, `manajemen`, `manajemen-karyawan`, `master-karyawan`, `manajemen-pengguna`, `master-pengguna`, `access-management`, `audit-log`, `messenger-menu`, `messenger-task`, `messenger-history`, `order-menu`, `buat-order`, `order-tracking`, `order-history`, `settings`, dan `profile`.
   - **8 Kunci Tahap:** `stage1_verifikasi`, `stage2_penjadwalan`, `stage3_verifikasiFisik`, `stage4_prosesSamsat`, `stage5_verifikasiUlang`, `stage6_supervisi`, `stage7_pengantaran`, dan `stage8_diterima`.
2. **Evaluasi `requirePermission` (`auth.ts:502–580`) & Distribusi Guard (`42`):** Dari seluruh endpoint internal, **98 route** menegakkan `requireAuth + requireRoles + requirePermission`, **27 route** hanya memeriksa `requireRoles` tanpa `requirePermission` (`Pricing`, `Estimation` tulis, `Services`, `Samsat Offices`, `Permissions` tulis, `Notifications`, `Audit GET`, `OrderCorrection review`, `operational-lookup`), dan **29 route** hanya memeriksa `requireAuth` (`POST /documents/upload`, `PATCH /link-order`, `GET /order-corrections*`, `POST /audit-logs`). Flag non-boolean dipaksa `false` (*fail-closed*), dan `role_permissions` mengunci invarian `access-management.manage === false` serta `stage6_supervisi === false` bagi `admin` dan `finance`.
3. **Evaluasi `requireStageAuthority` (`auth.ts:237–428`) & Kontradiksi Default (`defaultPermissions.ts`):** Memblokir keras `messenger` (`L260`) & `finance` (`L270`), lalu mewajibkan `manage === true` pada `order-tracking`/`order-menu` dan izin tahap berjalan. **Kontradiksi (`SEC-01`, `SEC-22`):** `defaultPermissions.ts:215` menyetel `finance.stages.stage1_verifikasi = true` walau diblokir keras oleh `auth.ts:270`; `verify-cost` tidak mengecek `stage5_verifikasiUlang`; `permissionValidator.ts` menolak `"messenger"` di `PUT /permissions/:role` (`400`) berbeda dari `dbPermissionRepository.ts`; dan `/rollback` mengevaluasi `req.body.targetStep` mentah (`SEC-01`).

| Peran (`defaultPermissions.ts`) | Modul `view & manage` (*Default*) | Modul `view` Saja | Tahap Diizinkan | Catatan Penegakan Aktual |
| --- | --- | --- | --- | --- |
| **`administrator` (`SVP`)** | Seluruh **34** modul (`manage: true`) | — | Tahap `1–8` (`true`) | Statis di kode (`CANONICAL_PERMISSIONS`); *selalu bypass* middleware. |
| **`admin` (`ADMIN`)** | `dashboard`, `finance`, `finance-kas-messenger`, semua `master-*` (6), `manajemen`, `*-karyawan` (2), `messenger-*` (3), `order-*` (4), `profile` | `settings` | `1–5, 7–8` *(Tahap 6 `false`)* | Dapat menulis `master-*` via `requireRoles` meski izin modul dimatikan (`SEC-09`). |
| **`finance` (`FINANCE`)** | Seluruh `finance*` (11), `master-metode-pembayaran` | `dashboard`, `messenger-menu`/`history`, `order-menu`/`tracking`/`history`, `settings`, `profile` | Konfig Stage 1 `true` *(diblokir `auth.ts`)* | Terblokir total pada `/verify`, `/advance`, & `/rollback` (`auth.ts:270`). |
| **`messenger` (`KURIR`)** | `messenger-menu`, `messenger-task`, `messenger-history` | `dashboard`, `settings`, `profile` | Semua `false` | Drift FE/BE pada `master-metode-pembayaran`; ditolak ubah di `/permissions` (`400`). |

## 7.3 Matriks Serah Terima Lintas-Peran (`H1` s.d. `H7`)

<!-- DIAGRAM: D-19-01 | Diagram serah terima operasional dan eskalasi lintas-peran H1 sampai H7 di Admin SUN89 (Sumber: 19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md). -->

| Handoff (`19`) | Pihak Asal → Tujuan | Titik API / Mekanisme Transfer | Aturan Sinkronisasi & Pengecualian |
| --- | --- | --- | --- |
| **`H1`** | `CUSTOMER_WEB` → `admin` / `SVP` | `POST /api/v1/public/orders` (`publicController.ts`) | Membuat `orders` (Stage 1, atau Stage 3 jika `Datang Langsung`), `finance_invoices`, & dokumen terkait. Kegagalan transaksi DB memicu kompensasi `softDelete` berkas terunggah. |
| **`H2`** | `admin` / `SVP` → `messenger` | Pembuatan order, `OrderTracking.tsx`, `POST /orders/:orderNo/tasks/:taskType/reassign` → `GET /api/messenger/my-tasks` | Tugas diturunkan dinamis dari `orders.data_json`; `biayaJasa` & `finalBiayaJasa` disanitasi menjadi `0`. Klaim konkuren di open pool melempar `409 TASK_ALREADY_ACCEPTED`. |
| **`H3`** | `messenger` → `admin` / `SVP` | `pickup/*`, `samsat/*`, `samsat-pickup/*`, `delivery/*`, `*/release`, & `PUT /orders/:orderNo` | Penyelesaian tugas lapangan **tidak memajukan stage secara otomatis** (`admin` harus memanggil `/advance`). `samsat-pickup/kendala` mengunci status `"Terkendala"` sampai `admin`/`SVP` memanggil `/recover`. Perubahan nominal oleh kurir membuat baris `MESSENGER` berstatus `MENUNGGU_PERSETUJUAN` di `order_cost_revisions`. |
| **`H4`** | `admin` → `SVP` → `admin` | `approve-documents(5)` + `verify-cost` → Stage 6 `approve-documents(6)` + `advance` / `rollback` | Stage 6 mengunci `admin` (`403`). SVP menyetujui `order_cost_revisions` secara atomik dan membuka syarat kelayakan pembayaran, atau melakukan *rollback* ke Stage `<= 4` (menaikkan `samsatCycle + 1` dan menandai tugas hasil lama `SUPERSEDED`). |
| **`H5`** | `Order` ↔ `Finance` | `POST /api/orders`, `verify-cost`, `cancel`, `verify-payment`, `invoices/:id/pay`, `cashback-payout`, `void` | `verifyPayment`, `pay`, `cashback-payout`, & `voidInvoicePayment` menyinkronkan balik `orders.data_json.payment`. *(Anomali `BL-DISC-15`: `verifyInvoicePaymentAtomic` tidak memperbarui `orders.data_json`.)* |
| **`H6`** | `messenger` → `admin`/`finance` → `SVP` | `POST /reimbursements` → `PATCH /review` → `POST /pay` → `POST /void` (SVP) | Pembayaran klaim kurir menulis `Kredit` khusus ke `kas_messenger` (`payment_method_id = NULL`). Pembatalan (`void`) dikunci eksklusif bagi `administrator`. |
| **`H7`** | `admin`/`finance` → `SVP` | `void*`, `DELETE /finance/*`, `permanent-erasure`, `PUT /permissions`, `/notifications/*` | Semua aksi penghapusan permanen buku kas/pengguna/pembayaran & konfigurasi keamanan/SMTP terpusat pada `administrator (SVP)`. |

---

# Bab 8: Order Lifecycle {#ch-08}

<div class="source-trace">Sumber Primer: 14-ORDER-WORKFLOW.md, 25-ORDER-DATA-FLOW.md, 47-ORDER-LIFECYCLE-BUSINESS-RULES.md, 53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md</div>

## 8.1 Pembuatan Order (`BD-FIN-03`), Stage 1–8 & Jalur *Datang Langsung*

Pada `POST /api/orders` (`orderService.ts:646–907`), backend menerapkan kontrol otoritatif terhadap identitas tagihan dan komponen order:
- **Nomor Order & Invoice Server-Only (`BD-FIN-03`):** Nomor urut `ORD-YYMM-XXX` dan `INV-MMYY-XXX` wajib digenerasikan oleh server setelah memindai `orders` dan `finance_invoices`; `noInvoice` ataupun `payment.invoiceNo` dari klien selalu diabaikan. Bila `orderNo` eksplisit cocok pola dan `rejectDuplicateOrder` bernilai true, server menolak dengan `409 DUPLICATE_RECORD`. Nilai `totalBiaya` wajib `> 0`.
- **Jalur Pintas `Datang Langsung`:** Bila order dibuat dengan mode `Datang Langsung`, order langsung mendarat di **Stage 3 (`Verifikasi Dokumen`)** sambil mencatat riwayat transisi `1 -> 3`, mengisi `pickupCompleted = true`, `isScheduled = true`, `messenger = "Datang Langsung (Loket)"`, serta `messengerTaskStatus = "Dokumen Sudah Tersedia"`.
- **Proteksi Field & Snapshot:** `ServiceRequirementsSnapshot` dan `costSnapshot` dibentuk di server saat pembuatan order dan tidak dapat ditimpa oleh klien atau `verifyOrderCost`; pada endpoint `PUT /orders/:orderNo` dan `POST /advance`, `sanitizeUpdatesForPut` dan `safeAdvanceUpdates` (`orderService.ts:2240`) memblokir/melucuti field siklus hidup dan seluruh field Stage 6 dari aktor non-SVP (`BL-DISC-03`).

<!-- DIAGRAM: D-47-01 | Siklus hidup Order Stage 1–8 dan jalur pintas Datang Langsung (Sumber: 47-ORDER-LIFECYCLE-BUSINESS-RULES.md). -->

<!-- DIAGRAM: D-25-01 | Aliran data Order dari pembuatan di BuatOrder.tsx, pembekuan snapshot, penulisan ganda 28+1 kolom & data_json SQLite, hingga transisi tahap (Sumber: 25-ORDER-DATA-FLOW.md). -->

| Stage | Nama Kanonis | Prasyarat Masuk & Lanjut (`/advance`) | Otoritas Transisi | Efek Samping & Aturan Khusus |
| :---: | --- | --- | --- | --- |
| **1** | `Verifikasi` | `POST /verify` mensyaratkan aktif di Step 1 (`409 ALREADY_VERIFIED` jika sudah). Lanjut (`/advance`): `stage1Verified \|\| isVerified` (`400 ORDER_NOT_VERIFIED`). | `administrator`, `admin` (`stage1_verifikasi`). `finance`/`messenger` `403`. | `POST /verify` mengisi `stage1Verified: true`. Jalur `advanceOrder` mengizinkan loncatan `1 -> 3` untuk `Datang Langsung`. |
| **2** | `Penjadwalan` | Lanjut ke Step 3: di DB `pickupCompleted \|\| messengerTaskStatus === "Dokumen Sudah Tersedia"` **dan** kurir jemput telah ditugaskan (`400 PREREQUISITE_NOT_MET`). | `administrator`, `admin` (`stage2_penjadwalan`). | Menurunkan tugas `"Jemput Dokumen"` ke workspace kurir; prasyarat lanjut dibaca murni dari state DB (bukan body `/advance`). |
| **3** | `Verifikasi Dokumen` | Lanjut ke Step 4: `updates.documentsVerified \|\| existing.documentsVerified` (`400 PREREQUISITE_NOT_MET`). | `administrator`, `admin` (`stage3_verifikasiDokumen`). | Transisi masuk Step 4 memicu `syncOrderActiveSamsatComponents` berdasarkan konfigurasi layanan. |
| **4** | `Proses Samsat` | Lanjut ke Step 5: **(1)** seluruh komponen pada `samsatProcesses` + `messengerComponentProgress` berstatus `"COMPLETED"` (*`"NOT_REQUIRED"` dinormalisasi menjadi `"NOT_STARTED"` — `BL-DISC-05`*, kecuali daftar kosong) **dan (2)** di DB `samsatPickupStatus === "Dokumen Samsat Diterima di Kantor"`. | Transisi: `admin`/`SVP` (`stage4_prosesSamsat`); lapangan: kurir pemilik slot. | `completeSamsatProcess` otomatis memicu tugas `"Jemput Hasil Samsat"` untuk `currentCycle`. Revisi biaya di Stage 4 melalui `PUT /orders/:orderNo` dicatat ke `order_cost_revisions`. |
| **5** | `Verifikasi Ulang` | Lanjut ke Step 6: `documentApproval.stage5Verified` (`POST /approve-documents`, `stage: 5`, error `DOCUMENTS_NOT_VERIFIED`) **dan** biaya terverifikasi (`POST /verify-cost`, `finalBiayaSamsat >= 0`, jumlah komponen cocok `finalTotalBiaya`, error `COST_NOT_VERIFIED`). | `advance`: `admin`/`SVP`; `/verify-cost` & stage 5 approval: `order-tracking: manage`. | `/verify-cost` membekukan `costVerificationStatus = "VERIFIED"`, `isDraftEstimate = false`, menandai anomali `S > T`, dan menyinkronkan invoice secara atomik. |
| **6** | `Supervisi` | Persetujuan via `approve-documents` (`stage: 6`) dan lanjut ke Step 7 menuntut `documentApproval.stage6Approved \|\| approvedBySpv` (`400 DOCUMENTS_NOT_APPROVED`). | **Eksklusif `administrator (SVP)`** (`403` untuk `admin`). | Secara atomik mengeksekusi `approvePendingRevisions` terhadap seluruh baris pending di `order_cost_revisions`. |
| **7** | `Pengantaran` | Lanjut ke Step 8: di DB `deliveryStatus === "Dokumen Diserahkan" \|\| isReceived` (`400 PREREQUISITE_NOT_MET`). | Transisi: `admin`/`SVP`; lapangan: kurir (`delivery/complete`). | Di Frontend, `orderStore` memperbarui `collectionStatus` pada `financeStore` (`BL-DISC-02`), sedangkan backend Stage 8 tidak menyentuh `finance_invoices`. |
| **8** | `Dokumen Telah Diterima` | Tahap terminal operasional. Arsipkan lewat `POST /archive`: wajib `currentStep === 8 && currentStageName === "Dokumen Telah Diterima"` (`400 INVALID_ARCHIVE_STAGE`). | `administrator`, `admin` (`order-history: manage`). | `archiveOrder` mengisi `is_archived = 1`, `currentStageName = "Selesai (Arsip)"`. *(Tidak tersedia endpoint unarchive — `BL-DISC-05`.)* |

## 8.2 Invalidasi Persetujuan, Rollback, Pembatalan, Koreksi & Status Arsip

<!-- DIAGRAM: D-47-02 | Alur rollback berjenjang, inkrementasi samsatCycle, pembatalan ber-refund, dan koreksi order (Sumber: 47-ORDER-LIFECYCLE-BUSINESS-RULES.md). -->

- **Invalidasi Persetujuan Dokumen (`PUT /orders/:orderNo` & `documentService`):** Jika `existing.approvedBySpv === true` dan pembaruan mengubah `customer`, `nopol`, atau `layanan` — ataupun terjadi unggah/penautan ulang dokumen (`PATCH /documents/:id/link-order` — `SEC-05`) — `invalidateDocumentApproval` mereset `stage5Verified`, `stage6Approved`, `documentsVerified`, `approvedBySpv` ke `false` dan mengosongkan `approvedDocsSnapshot`.
- **Rollback Berjenjang (`POST /rollback`, `47`):** Memerlukan `targetStep < currentStep`. Non-SVP diblokir (`403`) bila `(currentStep >= 6 || stage6Approved) && targetStep <= 6` *(terpengaruh celah `req.body.targetStep` — `SEC-01`)*. Rollback ke `<= 6` mencabut Stage 6 & status antar; `<= 5` mencabut Stage 5 & verifikasi biaya; `= 1` mereset verifikasi awal; `<= 4` saat `samsatStatus === "Selesai"` menaikkan `samsatCycle + 1` dan menandai tugas hasil Samsat lama `SUPERSEDED`. Pembayaran invoice yang sudah masuk tidak otomatis di-void oleh rollback.
- **Pembatalan (`POST /cancel`) & Koreksi (`order_corrections`):** Pembatalan memerlukan `reason` & `actorEmployeeId`, menyimpan `stageBeforeCancel`, menandai `finance_invoices.status = "CANCELLED"`, dan jika ada pembayaran masuk (`paid > 0`) menetapkan `overpayment = paid, refundStatus = "PENDING"`. Alur **Koreksi Order** (`/request-correction` → `/order-corrections/:id/review`) mencegah pengajuan duplikat (`DUPLICATE_CORRECTION_REQUEST`), dan saat `Disetujui` akan membatalkan order serta memanggil `voidInvoicePayment` terhadap pembayaran aktif — menyebabkan `admin` selalu gagal **`403`** pada order berpembayaran aktif karena `voidInvoicePayment` terkunci SVP (`BL-DISC-06`, `SEC-15`), ditambah seluruh UI `order-corrections` belum terpasang di `src/` (`BL-DISC-05`).
- **Tiga Status `is_archived` vs Hard Delete:** `is_archived = 0` (kolam aktif), `1` (arsip `"Selesai (Arsip)"`), dan `2` (terhapus lunak dari daftar arsip via `DELETE /archive` atau `/clear-all`, tetap tersimpan di SQLite). `DELETE /api/orders/:orderNo` mengeksekusi penghapusan fisik lintas 7 tabel + `UPDATE kas_kantor SET order_no = NULL`.

---

# Bab 9: Pricing & Operational Business Rules {#ch-09}

<div class="source-trace">Sumber Primer: 17-MASTER-DATA-AND-ADMIN-WORKFLOW.md, 48-PRICING-ESTIMATION-COST-CALCULATION.md, 52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md, 53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md</div>

## 9.1 Preseden Tarif 4-Gerbang & 8 Layanan Kanonik

Sistem mengunci daftar tetap **8 layanan kanonik (`CANONICAL_SERVICE_IDS`, `serviceService.ts:11–20`)**: `svc-perp-1th`, `svc-perp-5th`, `svc-mut-asal`, `svc-mut-antar`, `svc-balik-nama`, `svc-tarik-berkas`, `svc-duplikat-stnk`, dan `svc-lainnya` *(Frontend `serviceStore` masih membawa ID legacy mati `svc-blokir-stnk` — `BL-DISC-30`)*. Saat order tercipta, `serviceSnapshot.ts` membekukan daftar syarat dokumen ke `serviceRequirementsSnapshot`.

Penentuan nominal jasa dan komponen pajak memakai `pricingResolver.ts` dalam **empat tingkat preseden**:
1. **Gerbang 1 — `service_pricing_configs`:** Pengaturan khusus kombinasi `(service_id, samsat_office_id)` jika terkonfigurasi aktif.
2. **Gerbang 2 — `samsat_tariff_records` / `samsat_pricing`:** Tarif referensi pajak, SWDKLLJ, dan proses spesifik per kantor Samsat.
3. **Gerbang 3 — `SERVICE_STANDARD_BASELINES`:** Nilai baseline R4 dan R2 per layanan *(Frontend `SERVICE_CANONICAL_BASELINES` hanya memiliki R4, dan `seed.ts` tetap mengisi tabel legacy tidak aktif `biaya_layanan` — `BL-DISC-12`)*.
4. **Gerbang 4 — Fallback Lintas-Samsat:** Aktif pada UI Admin (`pricingStore` / `BuatOrder` jatuh ke kantor Samsat cocok pertama jika kantor tujuan belum dikonfigurasi), tetapi **dimatikan** oleh `publicPricingEstimator.ts` (sekaligus menetapkan `allowExplicitZero: false` dan mendepublikasi nama item `rincianResmi` — `BL-DISC-09`).

## 9.2 Katalog Lengkap 13 Aturan Rumus Estimasi (`EST-*`, `48`)

<!-- DIAGRAM: D-48-01 | Alur resolusi tarif 4-gerbang, kalkulasi komponen estimasi EST-*, serta titik pembulatan yang membedakan simulator, BuatOrder, dan portal publik (Sumber: 48-PRICING-ESTIMATION-COST-CALCULATION.md). -->

| Kode Aturan | Rumus & Kondisi Eksak di Kode Sumber (`48`) | Sumber & Implikasi Teknis |
| --- | --- | --- |
| **`EST-DUR-01`** | Hitung kalender `DATEDIF` (`years = Y`, `months = M`); jika ada sisa hari (`MD > 0`) → `M += 1` (`12` -> `Y += 1, M = 0`). `bulanTunggakan = (Y > 0 \|\| M > 0) ? M + monthOffset : 0`, dengan `monthOffset`: `5` (Tahunan/5Th Motor), `1` (Mutasi AS Motor / BBN Mobil Jabar), `2` (Mutasi LD Motor), lainnya `0`. | `excelDateUtils.ts:90–153`, `estimationEngine.ts:341–364`. |
| **`EST-PKB-01`** | `PKB_TERTUNGGAK = pkbDasar * tahunTunggakan`; `PAJAK_BARU = pkbDasar`. | `estimationEngine.ts:69–76` (Tahunan & 5Th). |
| **`EST-PKB-02`** | `PKB_TERTUNGGAK_BBN_MUTASI`: bila `pkbDasar === 0` atau `Y===0 && M===0` → `0`. Mutasi & Motor: `ceil((pkbDasar*Y + pkbDasar*k*Y + (pkbDasar/12)*M + (pkbDasar*k/12)*M) / 1000) * 1000`; lainnya: `ceil((pkbDasar*Y + (pkbDasar/12)*M) / 1000) * 1000`. | `estimationEngine.ts:152–168`. |
| **`EST-PKB-03`** | Jika `isJabar === true`: `pkbBaru = ceil(ceil(pkbDasar*0.6 / 1000)*1000 * 1.2 / 1000) * 1000` dan `opsenPkb = ceil(ceil(pkbDasar*0.4 / 1000)*1000 * 1.2 / 1000) * 1000` (pemisahan Opsen 60/40). Non-Jabar: `pkbBaru = pkbDasar, opsenPkb = 0`. | `estimationEngine.ts:246–263`. `DEFAULT_R2_MUTASI_AS_TEMPLATE` belum memiliki komponen `opsen-pkb` (`BL-DISC-11`). |
| **`EST-DND-01`** | Denda PKB Tahunan: `DENDA_PKB_TERTUNGGAK = ceil(((pkbDasar * Y) * k) / P) * P`; `DENDA_PKB_PAJAK_BARU = ceil(((pkbDasar * k / pembagiBulan) * M) / P) * P`. BBN/Mutasi: `ceil(((pkbDasar*k)*Y + (monthBase*k/pembagiBulan)*M) / P) * P` (`k=0.48`, `pembagiBulan=12`, `P=1000`, `monthBase = isJabar ? pkbBaru_60_12 : pkbDasar`). Menjadi **`0`** bila `"FREE Biaya Denda"` aktif atau pada handler Mutasi & Motor BBN/Mutasi. | `estimationEngine.ts:79–96, 171–194`. |
| **`EST-SWD-01`** | `SWDKLLJ_TERTUNGGAK = swdklljPokok * Y` (`143k` R4 / `35k` R2); `SWDKLLJ_PAJAK_BARU = swdklljPokok` (`143k/35k`, atau `205k/97k` BBN/Mutasi). BBN/Mutasi tertunggak: `telatSwd * (Mobil ? 143000 : 35000)`, di mana untuk Balik Nama `telatSwd = Mobil && isJabar ? Y+(M>0?1:0) : max(0, Y+(M>0?1:0)-1)`. | `estimationEngine.ts:99–106, 197–215`. |
| **`EST-SWD-02`** | `DENDA_SWDKLLJ_TERTUNGGAK = Y > 0 ? dendaSwdPokok * Y : 0`; `PAJAK_BARU = M > 0 ? dendaSwdPokok : 0`; BBN/Mutasi = `telatSwd * (Mobil ? 100000 : 32000)`. **Tidak dihapus** oleh promo `"FREE Biaya Denda"`. | `estimationEngine.ts:109–116, 218–235`. |
| **`EST-ADM-01`** | `ADMIN_STNK`: `0` Tahunan else `200k/100k`; `ADMIN_TNKB`: `0` Tahunan else `100k/60k`; `CETAK_SKP`: `(Y+M)>0 ? biayaCetakSkp : 0` (`100k/50k`, `0` BBN/Mutasi); `BBN_POKOK`: `freeBbn !== false ? 0 : (njkb > 0 ? ceil(njkb*0.01) : ceil((pkbDasar*2/3)/1000)*1000)`; biaya proses mutasi/BBN (`1000k`/`1500k`); `ACC_ID` terpisah. | `estimationEngine.ts:119–139, 238–243`. |
| **`EST-TOT-TMPL`** | `totalEstimasi = Math.ceil(sum(item aktif & includesInTotal) / P) * P` dengan `P = template.kelipatanPembulatan \|\| 1000`. | `estimationEngine.ts:459–460`. |
| **`EST-PUB-TOT`** | `publicPricingEstimator.ts` menjumlahkan `rawTotal = biayaJasa + antarJemput + biayaLainnya + rawBiayaSamsat`, membulatkan `roundedTotal = ceil(rawTotal / P) * P`, lalu menyuntikkan selisih **`roundingDelta` ke `totalBiayaSamsat`**. | `publicPricingEstimator.ts:588–605` (`BL-DISC-07`). |
| **`EST-ADM-TOT`** | `BuatOrder.tsx` menghitung `grandTotal = totalEstimasi + courierFee + totalKustomFees + totalSamsatComponents` tanpa membulatkan komponen tambahan, dan di tahunan hanya memasukkan `cetak-skp` (melewatkan item `ADMIN` lain & `nominalSwdkllj` — `BL-DISC-08`); `pricingStore.calculateOrderCost` tidak membulatkan dan mengabaikan `includesInTotal === false` (`BL-DISC-10`). | `BuatOrder.tsx:654–900`, `pricingStore.ts:3576–3830`. |
| **`EST-SAN-01`** | `validateOrderPricingSanity` memblokir hanya `totalBiaya <= 0` atau komponen `< 0`. Pelanggaran `MIN_OFFICE_FEE = 20_000` atau `totalBiaya < pkb * 0.9` hanya mengembalikan `{ isValid: true, warningMessage }` yang **diabaikan `orderService`** (`BL-DISC-13`). | `pricingSanityCheck.ts:41–212`, `orderService.ts:601–609`. |
| **`EST-PRM-01`** | `kodePromo` dan `antarJemputMode` (`Antar Saja`/`Jemput Saja`) hanya disimpan sebagai teks metadata **tanpa pemotongan nominal matematis** (`BL-DISC-14`). | `orderService.ts:903`, `orderStore.ts:489`. |

## 9.3 Perbandingan Nyata Kalkulator: Publik vs `BuatOrder` vs `pricingStore`

Untuk mengilustrasikan dampak praktis `BL-DISC-07`, `BL-DISC-08`, dan `BL-DISC-11` saat menentukan harga jual vs modal COGS Samsat:

| Dimensi Perhitungan (`48`, `53`) | `publicPricingEstimator.ts` *(API Publik)* | `BuatOrder.tsx` *(UI Loket Admin)* | `pricingStore.calculateOrderCost` |
| --- | --- | --- | --- |
| **Biaya Jasa Dasar** | Memakai `SERVICE_STANDARD_BASELINES` (override templat). | Memakai `SERVICE_STANDARD_BASELINES` (override templat). | Mengikuti aturan gerbang tarif; berbeda dari Simulator (`template.biayaJasa`). |
| **Item `ADMIN` Tahunan** | Memasukkan seluruh item berkategori `ADMIN` (`jr`, `stnk-hilang`, `cetak-skp`) & manual `nominalSwdkllj`. | Pada layanan Tahunan hanya menyertakan `cetak-skp` dan menghilangkan `nominalSwdkllj` dari `manualValues`. | Memasukkan komponen mentah termasuk item `includesInTotal === false`. |
| **Pembulatan & Atribusi Selisih** | Pembulatan total akhir (`EST-PUB-TOT`); **`roundingDelta` ditambahkan ke `totalBiayaSamsat`** (menggeser basis HPP). | Hanya membulatkan hasil templat lalu menjumlahkan kurir & komponen lain secara mentah. | **Tanpa pembulatan** ke kelipatan `kelipatanPembulatan` (`1000`). |

---

# Bab 10: Samsat & Messenger Workflow {#ch-10}

<div class="source-trace">Sumber Primer: 15-MESSENGER-WORKFLOW.md, 26-MESSENGER-DATA-FLOW.md, 49-SAMSAT-COGS-COST-RECONCILIATION.md, 52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md</div>

## 10.1 Mesin Isolasi HPP/COGS (`samsatCogs.ts`) & Revisi Biaya Stage 4–6

<!-- DIAGRAM: D-49-01 | Alur perubahan, isolasi COGS, snapshot biaya, dan rekonsiliasi revisi biaya Samsat lintas Stage 4–6 (Sumber: 49-SAMSAT-COGS-COST-RECONCILIATION.md). -->

Agar margin jasa kantor tidak pernah tercampur ke biaya modal negara/pajak saat perhitungan profit, modul `server/src/utils/samsatCogs.ts` menerapkan **empat aturan `COGS-*`**:
1. **`COGS-EXC-01` (Eksklusi Token Non-Samsat):** Membuang setiap komponen berlabel/token `biaya-jasa`, `biaya-antar-jemput`, `jasa`, `antar jemput`, `operasional biro`, `fee biro`, `margin`, `cashback`, `komisi`, dan `diskon`.
2. **`COGS-TAX-01` (Anti-Double-Count Pajak vs Admin):** Memisahkan item Samsat menjadi `breakdownTaxSum` (`pajak`, `pkb`, `swdkllj`, `opsen`, `denda`) vs `breakdownAdminSum`, lalu memeriksa pola lama (`isLegacyStuffedAdminInDenda = breakdownTaxSum > 0 && breakdownAdminSum > 0 && explicitTaxSum === (breakdownTaxSum + breakdownAdminSum)`) agar biaya admin yang pernah disisipkan ke kolom denda tidak dihitung dua kali (`itemizedSamsatTotal = taxComponentTotal + breakdownAdminSum`).
3. **`COGS-RES-01` (Resolusi Nominal Efektif):** Bila biaya final sudah terverifikasi (`isVerifiedFinalCost && inputBiayaSamsat !== null`, kecuali `0` saat `taxComponentTotal > 0`), sistem memilih `inputBiayaSamsat` (`"VERIFIED_ACTUAL"`); jika belum, mengambil **`max(inputBiayaSamsat ?? 0, snapBiayaSamsat ?? 0, itemizedSamsatTotal)`**.
4. **`COGS-CLS-01` (Klasifikasi Status Biaya):** Melabeli invoice/order sebagai `"UNCONFIGURED"` / `"PARTIAL_ESTIMATE"` (`isCostPending = true` jika masih `isDraftEstimate`, ada `hasUnconfiguredTariff`, atau `0` tanpa flag eksplisit), `"EXPLICIT_ZERO"`, atau `"DEFINITIVE"`.

**Kontrol Revisi Lintas Stage 4–6 (`49`, `BL-DISC-16`):**
- Memperbarui progres komponen melalui `POST /orders/:orderNo/samsat/subprogress` hanya menyimpan status, waktu, dan kendala terstruktur sambil **mengabaikan perubahan nominal `actualOrderPrice`/`nominal`** (`BL-DISC-16`). Pembaruan nominal biaya komponen di Stage 4 wajib menggunakan `PUT /orders/:orderNo`, yang menuliskan jejak revisi (`source_layer = MESSENGER / ADMIN / SUPERVISOR`, status `MENUNGGU_PERSETUJUAN`) ke `order_cost_revisions`.
- Pada Stage 5, `POST /verify-cost` menyetujui/merekam komponen final secara atomik ke `finance_invoices` dan merubah `costVerificationStatus = "VERIFIED"`. Pada Stage 6, `administrator (SVP)` menuntaskan seluruh baris pending di `order_cost_revisions` menjadi `DISETUJUI` saat memajukan order ke Stage 7.

## 10.2 Tugas Kurir Dinamis, Kebijakan `BD-WF-01` & *Kas Messenger*

<!-- DIAGRAM: D-15-01 | Siklus kerja Messenger: penurunan tugas dari orders.data_json, pool terbuka (Right of First Refusal), alur jemput/proses/antar, dan reimbursement ke kas_messenger (Sumber: 15-MESSENGER-WORKFLOW.md). -->

- **Turunan Dinamis dari `orders.data_json` (`26`, `52`):** Tabel SQL `messenger_tasks` tidak pernah dibaca di runtime operasional. Keempat tugas kurir (**`Jemput Dokumen`**, **`Proses Samsat`**, **`Jemput Hasil Samsat`**, **`Pengantaran Dokumen`**) disintesis oleh `messengerService` dari `orders.data_json` dengan **`biayaJasa` & `finalBiayaJasa` selalu di-nol-kan (`0`)**.
- ***Open Pool* & *Right of First Refusal* (`52`):** Tugas Stage 2, 4, dan 7 masuk ke *open pool* jika belum diklaim kurir nyata (`hasRealCourierIdentity` mengabaikan `"-"`, `"emp-msg"`, `"emp-samsat"`, `"belum ditugaskan"`, `"datang langsung (loket)"`) dan `taskAcceptance[taskType]` tidak `ACCEPTED`/`SUPERSEDED`/`PENDING` milik kurir lain. Klaim oleh kurir berbeda saat terkunci melempar `409 TASK_ALREADY_ACCEPTED`. Penolakan (`/decline`) melepaskan tugas kembali ke pool terbuka. `reassign` di backend mereset `taskAcceptance[taskType]` menjadi `PENDING`, sementara di adapter Frontend menimpa seluruh slot kurir tanpa reset status penerimaan (`BL-DISC-28`).
- **Kebijakan Nol Catatan Bebas (`BD-WF-01`, `API-DISC-04`):** Semua endpoint mutasi tugas dan `PUT /orders/:orderNo` menolak `note`/`notes`/`reason`/`catatanKendala` dari `role === "messenger"` (`400 MESSENGER_NOTES_NOT_ALLOWED` / `403`), **kecuali** pilihan terstruktur `waitingReason` saat mengubah sub-status menjadi `"Pending"`/`"WAITING"`. Kurir yang bertugas pada slot `"SAMSAT"` hanya boleh menulis `mutasiKeluar*` & `mutasiMasuk*` setelah proses Samsat dimulai (`400 SAMSAT_NOT_STARTED`). Sebanyak 3–7 aksi di `messengerTaskAdapter.ts` (`releasePickupTaskAction`, `releaseDeliveryTaskAction`, `updateMessengerTaskStatusAction`, dll.) masih meneruskan catatan sehingga memicu `400`/`403` (`BL-DISC-29`).
- **Discrepansi Adapter Kurir (`BL-DISC-26`, `BL-DISC-27`, `API-DISC-03`):**
  1. Adapter Frontend meng-*hardcode* 6 nama kurir (`"budi" -> "EMP-0004"`, `"andi" -> "EMP-0005"`, dll.) alih-alih query `employees` (`BL-DISC-26`).
  2. Dalam riwayat tugas kurir, ekspresi `order.payment?.totalBayar || tagihan` pada adapter klien membaca properti keliru dan langsung *fallback* ke total tagihan (`BL-DISC-27`), sehingga pesanan belum bayar tampak seolah **`Lunas`**.
  3. Sepuluh fungsi di `messengerTaskAdapter.ts` meneruskan objek `ActionApiError` utuh ke `{ error: errorMsg }` tanpa `.message` (`API-DISC-03`).
- **Siklus *Reimbursement* & `kas_messenger` (`H6`):** Pengajuan `POST /api/messenger/reimbursements` (status `"Diajukan"`, tanpa verifikasi ketat kepemilikan `orderNo` — `SEC-14`) di-review via `PATCH /review` dan dicairkan via `POST /pay` (`"Dibayar"`), membukukan `Kredit` ke `kas_messenger` (`payment_method_id = NULL`). Hanya `administrator (SVP)` yang dapat men-void klaim melalui `POST /reimbursements/:id/void`.

<!-- PART_OPENER: PART IV — FINANCIAL SYSTEM | Arsitektur pembukuan empat-buku (invoice, pembayaran, kas kantor, kas messenger & pengeluaran), rumus rekonsiliasi proporsional FIN-*, cashback OCC, serta diskrepansi keuangan kritis. -->

# Bab 11: Finance Architecture {#ch-11}

<div class="source-trace">Sumber Primer: 16-FINANCE-WORKFLOW.md, 27-FINANCE-DATA-FLOW.md, 35-FINANCE-API.md, 50-FINANCE-BUSINESS-LOGIC.md, 51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md</div>

## 11.1 Arsitektur Pembukuan Empat-Buku & *Read-Time Enrichment*

Domain keuangan Admin SUN89 mengelola tagihan pesanan, pengakuan margin, dan saldo tunai/bank aktual melalui pembukuan terpisah tanpa modul transfer antar-kas otomatis (*rute `/api/finance/transfer/*` mengembalikan `410 TRANSFERS_DISABLED`*):

| Komponen Pembukuan | Tabel SQLite Utama | Hubungan Relasional & Fungsi Akuntansi |
| --- | --- | --- |
| **1. Buku Tagihan & Pembayaran** | `finance_invoices`, `invoice_payments`, `payment_methods` | `finance_invoices` terikat secara logis via `order_no` ke `orders` *(tidak ada DDL FK maupun `UNIQUE(order_no)` di `schema.ts` — hanya tersedia jika CLI `2026-11-12-001` dijalankan)*. `invoice_payments` mencatat angsuran/lunas (`MENUNGGU_VERIFIKASI` → `TERVERIFIKASI` / `is_void = 1`) lengkap dengan snapshot metode bayar. |
| **2. Buku Kas Kantor** | `kas_kantor` | Mencatat arus masuk pembayaran terverifikasi (`PEMBAYARAN_INVOICE` atau `Invoice Payment`), modal awal (`id === 1` / `MODAL_AWAL`), pencairan cashback/refund, serta pengeluaran operasional kantor. |
| **3. Buku Kas Messenger** | `kas_messenger`, `messenger_reimbursements` | Buku kas terpartisi per `messenger_id`; `debit` dan `kredit` melacak uang jalan maupun pencairan klaim reimbursement (`payment_method_id = NULL` saat bayar klaim). |
| **4. Buku Beban & Audit** | `pengeluaran`, `audit_logs`, `idempotency_keys` | `pengeluaran` mencatat biaya operasional & ekspor reimbursement. Tidak terdapat tabel `deletion_ledger` fisik; jejak penghapusan permanen ditulis ke `audit_logs` + kunci `PERMANENT_DELETE::` di `idempotency_keys` (`BL-DISC-21`). |

<!-- DIAGRAM: D-27-01 | Aliran data Keuangan: dua jalur verifikasi pembayaran, enrichment baca kanonikal DbFinanceRepository, pencairan cashback OCC, serta mutasi kas berjalan (Sumber: 27-FINANCE-DATA-FLOW.md). -->

## 11.2 Katalog Rumus Keuangan Kanonis (`FIN-*`, `50`) & Karantina Anomali

Setiap kali `DbFinanceRepository.applyCanonicalCalculation()` membaca invoice (selama tidak berstatus `CANCELLED`), server menyaring pembayaran `TERVERIFIKASI` & non-void, melakukan deduplikasi berdasarkan `kas_kantor_id` dan `idempotency_key`, lalu mengeksekusi **7 kelompok aturan `FIN-*`**:

| Kode | Rumus Kanonis Terverifikasi (`50`) | Sumber Kode & Kondisi Batas |
| --- | --- | --- |
| **`FIN-INV-01`** | `T = max(0, round(totalTagihan))`, `S = max(0, round(biayaSamsat))`, `basePaid = max(0, round(basePaid))`. Setelah isolasi `order_no`/`invoice_no` & dedup `kas_kantor_id`/`idempotency_key`: `verifiedPaid = verified.length > 0 ? sum(round(p.nominal)) : basePaid`. | `canonicalInvoiceCalculator.ts:73–204`. |
| **`FIN-INV-02`** | `sisaTagihan = max(0, T - verifiedPaid)`, `overpayment = max(0, verifiedPaid - T)`. Status: `overpayment > 0` → `"OVERPAID"`; `sisaTagihan === 0 && (T > 0 \|\| isExplicitZero)` → `"PAID"`; `verifiedPaid > 0` → `"PARTIAL"`; lainnya `"UNPAID"`. | `canonicalInvoiceCalculator.ts:207–226`. |
| **`FIN-INV-03`** | `recognizedRevenue = min(verifiedPaid, T)`; `isCostAnomaly = T > 0 && S > T`; `alpha = T > 0 ? S / T : 0`; `matchedCOGS = min(S, round(alpha * recognizedRevenue))`; `grossProfit = isCostAnomaly ? 0 : max(0, recognizedRevenue - matchedCOGS)`. | `canonicalInvoiceCalculator.ts:232–245` *(menahan profit = `0` pada anomali `S > T`)*. |
| **`FIN-CBK-01`** | **`KELEBIHAN`:** `remainingRefund = max(0, totalLiability - effectivePriorRefunded)`; `uangMasuk = max(0, grossPaid - newRefundedAmount)`; `refundStatus = newRemainingRefund === 0 ? "PROCESSED" : "PARTIALLY_REFUNDED"`. **`KOMISI`:** `remainingCashback = max(0, totalCashback - effectivePriorCashback)`, `cashbackStatus = "REALIZED"`. | `financeService.ts:1512–1649`. `completeCashback` mewajibkan `REALIZED` & `PROCESSED` + `remainingRefund <= 0`. |
| **`FIN-KAS-01`** | Urutan kronologis ketat `substr(tanggal,1,10) ASC, created_at ASC, id ASC`. `kas_kantor`: `runningSaldo += debit - kredit`. `kas_messenger`: dipartisi per `messenger_id`, `runningTotal += debit - kredit`. Menolak `409 NEGATIVE_BALANCE_VIOLATION` bila baris mana pun jatuh `< -0.001` (`< 0`). | `cashLedgerCalculationService.ts:10–48`. |
| **`FIN-PRF-01`** | Bila difilter `paymentMethodId`, faktur multi-metode diskalakan oleh `ratio = matchedNominal / totalBreakdownNominal`. **Filter Karantina Data Uji:** mengecualikan `INV-1026-080`, `ORD-1026-080`, `totalTagihan >= 5_000_000_000`, serta status `CANCELLED`. | `dbFinanceRepository.ts:571–592`. |
| **`FIN-PNL-01`** | Jendela waktu **`Asia/Jakarta` (UTC+7)** `[startMs, endMs)`: `grossRevenue = sum(recognizedRevenue)` (lolos Guard 5 & 6), `totalBiayaSamsat = sum(matchedCOGS)`, `totalPendapatanJasa = max(0, totalPemasukan - totalBiayaSamsat)`, `totalBebanOperasional = pengeluaranKantor + pengeluaranMessenger + realizedCashback`, `labaRugiBersih = totalPendapatanJasa - totalBebanOperasional`. | `labaRugiCanonical.ts:250–992`, `datePeriod.ts:242–422`. |

### Ilustrasi Numerik Rekonsiliasi Proporsional (`FIN-INV-01..03`)

Misalkan tagihan faktur memiliki `T = 2.000.000` dan biaya Samsat terverifikasi `S = 1.500.000` (`alpha = 1.500.000 / 2.000.000 = 0,75`):
- **Pembayaran Parsial (`verifiedPaid = 1.000.000`):** `recognizedRevenue = 1.000.000`, `matchedCOGS = min(1.500.000, round(0,75 * 1.000.000)) = 750.000`, sehingga `grossProfit = 250.000` (berbeda dari `updateInvoice()` SQL sementara — `PD-05`).
- **Overpayment (`verifiedPaid = 2.200.000`):** `recognizedRevenue = min(2.200.000, 2.000.000) = 2.000.000`, `overpayment = 200.000` (`status = "OVERPAID"`), `matchedCOGS = 1.500.000`, `grossProfit = 500.000`.
- **Anomali Biaya (`T = 1.000.000, S = 1.200.000`, kondisi `S > T`):** `isCostAnomaly = true`, sehingga server wajib menahan **`grossProfit = 0`** alih-alih menampilkan `-200.000` (`BL-DISC-18` mencatat UI kadang menampilkan angka negatif).

## 11.3 OCC Cashback (`payout_version`), Web Locks & Rekonsiliasi Intent

- **Kontrol Konkurensi Server (`payoutCashback` & `completeCashback`):** `payoutCashback` mewajibkan kecocokan `payout_version` (kolom versi dibaca dari `body.expectedVersion` atau header `X-Expected-Version`, melempar `409 CONCURRENT_MODIFICATION` bila tidak cocok) dan menginkrementasi `payoutVersion + 1` di dalam transaksi atomik + `idempotency_keys`. `completeCashback` menerima `body.expectedVersion` opsional *(controller mengabaikan header `X-Expected-Version` — `API-DISC-02`)*, sedangkan `voidCashbackPayout` tidak mengecek ataupun menaikkan `payoutVersion` (`BL-DISC-23`).
- **Koordinasi Browser (`payoutIntentManager.ts`, `27`, `29`):** Mengunci eksekusi per invoice dengan `navigator.locks.request("sun89_payout_lock_${invoiceId}", { mode: "exclusive" })` dan menulis jurnal niat ke `localStorage["sun89_cashback_intent_${invoiceId}"]`. Bila koneksi terputus saat mutasi berjalan (*state* `UNKNOWN_OUTCOME`), muat ulang UI memicu **`reconcileWithInvoice()`** yang memverifikasi **7 atribut** respons server sebelum memutuskan transaksi sukses, gagal, atau aman diulang dengan `Idempotency-Key` baru.

---

# Bab 12: Financial Operations, Integrity & Critical Discrepancies {#ch-12}

<div class="source-trace">Sumber Primer: 16-FINANCE-WORKFLOW.md, 35-FINANCE-API.md, 50-FINANCE-BUSINESS-LOGIC.md, 53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md</div>

## 12.1 Ringkasan Alur Operasi Harian Keuangan

<!-- DIAGRAM: D-16-01 | Alur operasional keuangan harian, dua jalur pencatatan/verifikasi bayar, pencairan cashback OCC, serta kontrol eksklusif void & delete SVP (Sumber: 16-FINANCE-WORKFLOW.md). -->

| Operasi Keuangan | Mekanisme Aktual di Backend & UI | Batas & Celah Operasional (`16`, `35`, `53`) |
| --- | --- | --- |
| **Catat & Verifikasi Bayar** | UI *FinanceContent* memakai `POST /invoices/:id/pay` (selalu mengirim `autoVerify: true` tanpa `paymentMethodId` — `API-DISC-07`), atau dari Order via `POST /orders/:orderNo/verify-payment` (`verifyPaymentAsync` tanpa `paymentId` — `API-DISC-05`). | Ada jalur ketiga `verifyInvoicePaymentAtomic` (`POST /invoices/:id/payments/:pid/verify`) yang tidak dipanggil UI dan tidak memperbarui kolom `finance_invoices` / `orders.data_json.payment`. |
| **Pencairan Cashback & Refund** | Mengakomodasi pengembalian kelebihan bayar (`KELEBIHAN`) dan komisi mitra (`KOMISI`), mendebet saldo keluar lewat `kas_kantor` di bawah Web Lock + OCC. | UI `FinanceContent.tsx:1398` hanya mengirim `{ reason }` tanpa `payoutId`/`payoutType` saat void, memicu `400 AMBIGUOUS_PAYOUT_TYPE` pada invoice bercabang (`API-DISC-06`). Replay idempotensi cashback tidak memeriksa `user_id` (`BL-DISC-23`). |
| **Buku Kas Harian (`kas_kantor` & `kas_messenger`)** | Menghitung saldo berjalan kronologis WIB via `recalculateKasKantorRunningBalances` / `KasMessenger`. `delete*` mewajibkan `DELETE` SVP + UUID idempotensi. | `updateKasKantor` belum memblokir `finance` mengedit `MODAL_AWAL` (`id === 1`, `SEC-15`, `BL-DISC-21`). `dbFinanceRepository.deleteKasKantor` melewatkan hitung ulang saldo (jalur HTTP memakai `permanentDeleteService`). |
| **Pengeluaran** | `GET/POST /api/finance/pengeluaran` dan `DELETE` (SVP) tersedia di backend; di UI navigasi `/finance/pengeluaran` dialihkan ke `/finance/kas-kantor` (`32`). | Tidak ada `PUT /pengeluaran/:id` di backend (`openapi.yaml` keliru mencantumkannya); `financeStore.updatePengeluaran` hanya mengubah memori klien (`BL-DISC-25`). |
| **Void Pembayaran & Hapus Permanen** | Eksklusif `administrator (SVP)`. Mencatat `is_void = 1`, membuat entri pembalik kas, dan menyimpan snapshot ke `audit_logs` + `idempotency_keys`. | `voidInvoicePayment` mencocokkan record di `orders.data_json.paymentRecords` memakai *fallback nominal* saat ID tidak cocok (`BL-DISC-20`), berisiko menandai record salah jika ada 2 pembayaran bernominal kembar. |
| **Laba Rugi & Rekonsiliasi Profit** | Endpoint backend `/api/finance/laba-rugi` (`/pnl`) dan `/cash-reconciliation` **tidak dipanggil UI**. Frontend menghitung PnL melalui `computeCanonicalLabaRugi` (`labaRugiCanonical.ts`). | `LabaRugiStatementView` menerapkan `Math.max` terhadap penjualan periodik mentah, dan `getProfitList` di `financeStore` menyimpang saat biaya belum final (`BL-DISC-17`, `18`, `19`). |

## 12.2 Profil Teknis Diskrepansi Keuangan Prioritas (*Confirmed Static Findings*)

> [!WARNING]
> **Status Kebenaran Diskrepansi Keuangan:** Seluruh temuan berikut berstatus **`Confirmed`** pada inspeksi statis (`53`). Tiga di antaranya (`BL-DISC-15`, `BL-DISC-18`, `BL-DISC-27`) diklasifikasikan **High** di Phase G karena berpotensi menghasilkan ketidakcocokan status pelunasan, margin profit menyesatkan, atau pencatatan status lunas semu.

1. **`BL-DISC-15` [High · Klaster `XREF-03`, `PD-06`] — Dua Jalur Verifikasi Pembayaran Tidak Sinkron:**
   - **Mekanisme:** Jalur utama `/api/orders/:orderNo/verify-payment` (`financeService.verifyPayment`) menulis secara konsisten ke `invoice_payments`, `kas_kantor` (`kategori: "PEMBAYARAN_INVOICE"`), `finance_invoices`, dan `orders.data_json.payment`. Sebaliknya, jalur kedua `/api/finance/invoices/:id/payments/:pid/verify` (`invoicePaymentVerificationService.verifyInvoicePaymentAtomic`) hanya menyisipkan baris `kas_kantor` (`kategori: "Invoice Payment"`) dan mengubah `invoice_payments`, sambil **meninggalkan kolom ringkasan SQL `finance_invoices` dan objek `orders.data_json.payment` dalam keadaan usang**.
   - **Dampak:** Bila ada skrip/klien memanggil jalur kedua, status invoice pada layar `orders` tampak belum terbayar sebelum mekanisme *read-time enrichment* berjalan (dan proyeksi di `orders.data_json` tetap tertinggal permanen).

2. **`BL-DISC-18` [High · Klaster `XREF-06`] — Divergensi Profit pada `HOLD_ANOMALY` (`S > T`) & `HOLD_COST_PENDING`:**
   - **Mekanisme:** Sesuai `FIN-INV-03`, `dbFinanceRepository.getProfitList` menahan `grossProfit = 0` bila biaya Samsat melebihi tagihan (`S > T` → `HOLD_ANOMALY`) atau biaya belum definitif (`HOLD_COST_PENDING`). Namun di sisi klien, `ApiFinanceProvider.deriveProfitFromInvoices` tidak memeriksa kondisi `S > T`, `financeStore.getProfitList` menimpa nilai `0` dengan selisih negatif mentah, dan tampilan `ProfitReconciliationView`/`DataPenjualan` melakukan pengurangan sederhana saat cache lokal digunakan.
   - **Dampak:** Layar Keuangan klien dapat menampilkan profit negatif atau margin prematur sebelum penyegaran data penuh dari server selesai.

3. **`BL-DISC-27` [High · Klaster `XREF-10`] — Salah Baca Properti `totalBayar || tagihan` pada Adapter Kurir:**
   - **Mekanisme:** Berbeda dari backend `messengerService` (yang men-default `terbayar = 0` kecuali berstatus `Lunas`, serta memakai fallback tagihan `1.500.000`), fungsi `messengerTaskAdapter.ts` membaca ekspresi **`order.payment?.totalBayar || tagihan`**. Karena struktur data sebenarnya menyimpan nominal terbayar di properti `terbayar`/`dibayar` (bukan `totalBayar`), nilai kiri selalu `undefined` sehingga ekspresi langsung mengambil nilai penuh `tagihan`.
   - **Dampak:** Pada riwayat tugas kurir yang dibentuk oleh adapter Frontend, pesanan yang belum dibayar sama sekali tampak seolah telah **`Lunas`** penuh.

4. **`BL-DISC-17` [Medium · Klaster `XREF-06`, `PD-04`] — Bug `payoutHistory` pada `computeCanonicalLabaRugi`:**
   - **Mekanisme:** `labaRugiCanonical.ts:328–338` menyaring `statusVerifikasi === "TERVERIFIKASI"` di dalam array `inv.payoutHistory` padahal rincian penerimaan bayar berada pada `inv.riwayatPembayaran`, memaksa logika selalu jatuh ke agregat `inv.terbayar ?? inv.dibayar`. Di sisi lain, `financeStore.recomputeLabaRugi` melewatkan `this.kasKantor` dalam kalkulasinya.

5. **`BL-DISC-06` / `SEC-15` [Medium · Klaster `XREF-11`] — Jebakan `403` Koreksi Order & Edit `MODAL_AWAL`:**
   - **Mekanisme:** `orderCorrectionService` mengizinkan `admin` menyetujui koreksi order, tetapi saat order memiliki pembayaran aktif fungsi tersebut memanggil `voidInvoicePayment` yang terkunci eksklusif `administrator (SVP)` (`403 FORBIDDEN`). Sementara pada `financeService.updateKasKantor`, peran `finance` tidak diblokir untuk menyunting entri `MODAL_AWAL` (`id === 1`).

### Mekanisme Void & Penghapusan Ledger Permanen (`audit_logs` tanpa `deletion_ledger`)

Walaupun dokumentasi alur lama sempat menyebut `deletion_ledger` (`XDOC-16`), skema SQLite tidak memiliki tabel tersebut (`BL-DISC-21`). Pada penghapusan permanen entri `kas_kantor`, `kas_messenger`, `pengeluaran`, atau `messenger_reimbursements` (khusus `administrator`), `permanentDeleteService` mewajibkan header UUID `X-Idempotency-Key`, memverifikasi hash SHA-256 `(table, id, reason, actorId)`, mengeksekusi `DELETE` di dalam `runInTransaction`, menyimpan JSON snapshot penuh baris yang dihapus ke **`audit_logs`**, lalu memanggil penghitungan ulang saldo kronologis WIB (`recalculateKasKantorRunningBalances`). Sebaliknya, pada jalur `voidInvoicePayment`, backend mempertahankan baris `invoice_payments` (`is_void = 1`), menyisipkan baris pembalik `kas_kantor`, dan menyinkronkan `orders.data_json.paymentRecords` *(dengan risiko mismatch fallback nominal bila ID bayar berbeda — `BL-DISC-20`)*.

<!-- PART_OPENER: PART V — SECURITY & SYSTEM RELIABILITY | Arsitektur keamanan, batas kepercayaan, siklus JWT, daftar lengkap 24 temuan keamanan statis SEC-01 s.d. SEC-24, serta mekanisme keandalan transaksi SQLite dan pemulihan mutasi. -->

# Bab 13: Security Architecture {#ch-13}

<div class="source-trace">Sumber Primer: 39-SECURITY-ARCHITECTURE-OVERVIEW.md, 40-AUTHENTICATION-JWT-ARCHITECTURE.md, 41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md, 42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md, 43-PUBLIC-API-SECURITY-BOUNDARY.md, 59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md</div>

<!-- DIAGRAM: D-39-01 | Arsitektur keamanan menyeluruh Admin SUN89: enam aktor, lima Trust Boundaries, autentikasi ganda, penegakan RBAC, dan kontrol boundary dokumen/publik (Sumber: 39-SECURITY-ARCHITECTURE-OVERVIEW.md). -->

## 13.1 Kriptografi Kata Sandi & Perbandingan Siklus JWT (Internal vs Publik)

<!-- DIAGRAM: D-40-01 | Alur autentikasi end-to-end PBKDF2-SHA512, penerbitan JWT HS256 24 jam, dan validasi real-time requireAuth (Sumber: 40-AUTHENTICATION-JWT-ARCHITECTURE.md). -->

Seluruh kata sandi internal maupun pelanggan diproses menggunakan `PBKDF2-SHA512` **`600.000` iterasi** (`server/src/utils/crypto.ts`). Token akses menggunakan JWT simetris **HS256** bertanda tangan `CONFIG.JWT_SECRET` tunggal dengan masa berlaku **24 jam (`86400s`)**:

| Aspek Autentikasi | JWT Staf Internal (`authService.ts:129–136`) | JWT Pelanggan Publik (`publicController.ts:1732–1739`) |
| --- | --- | --- |
| **Klaim Payload** | `userId` (`"usr-<id>"`), `email`, `nama`, `jabatan`, `role` (`administrator\|admin\|finance\|messenger`), `employeeId` *(wajib bagi `messenger`)*, `iat`, `exp`. | `userId` (`"CA-xxxx"` di `customer_accounts`), `id` (`"CUST-xxxx"`), `email`, `nama`, `jabatan: "Customer"`, `role: "customer"`, `iat`, `exp`. |
| **Klaim Standar Absen (`SEC-20`)** | Tidak memakai `sub`, `jti`, `iss`, `aud`, `nbf`, ataupun `token_version`. | Identik — berbagi `JWT_SECRET` & fungsi `verifyToken` (`crypto.ts:119–157`). |
| **Cek DB Per Request (`SEC-08`)** | `requireAuth` (`validateTokenAndUser`) **selalu** mengecek `users.status === "Aktif"` dan menyinkronkan `role`/`employeeId` dari SQLite (*kecuali endpoint streaming dokumen via tiket*). | `extractCustomerAuth` (`L1598–1609`) **hanya memverifikasi tanda tangan JWT & `role === "customer"` tanpa query ke `customer_accounts.status_akun`** (`API-DISC-16`). |
| **Revokasi & Upgrade Hash (`SEC-08`, `SEC-23`)** | Tidak ada blacklist/pencabutan server pasca logout/ganti sandi (bertolak belakang dengan klaim `openapi.yaml`). Login memicu `needsRehash` dari `1000` iterasi ke `600k`; min sandi `8` karakter (`.trim()` dicek, teks mentah di-hash). | Tanpa revokasi server; login pelanggan **tidak menjalankan `needsRehash`**; mengizinkan sandi min `6` karakter pada register & ganti sandi. |
| **Penyimpanan Klien (`SEC-17`)** | Disimpan di `localStorage` (`auth_token` / `sun89_auth_token`) **tanpa global CSP** pada Express, Nginx, maupun Caddy (hanya `/preview` membawa `frame-ancestors`). | Dikelola oleh portal pelanggan eksternal di luar repositori (`UNK-REG-11`). |

## 13.2 Enam *Rate Limiter*, Penegakan RBAC, Dokumen & Boundary Publik (`PUB-02`)

<!-- DIAGRAM: D-41-01 | Alur resolusi dan penegakan otorisasi RBAC: requireRoles, role_permissions, dan requireStageAuthority (Sumber: 41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md). -->

1. **Enam *In-Memory* Rate Limiter (`rateLimiter.ts`, `app.ts`, `publicRoutes.ts`):** Semua pembatas memakai `Map<string, RateLimitRecord>` tanpa batas maksimum ukuran/LRU eviction (`SEC-18`) dan dibersihkan tiap `max(60000, windowMs)`. Keakuratan IP bergantung pada `TRUST_PROXY` (`"false"` secara default di produksi — `DEP-DISC-10`):
   - `apiRateLimiter`: **`3000 req / 15 menit`** global di `/api/*` *(setelah health probes)*.
   - `publicGeneralRateLimiter`: **`300 req / 15 menit / IP`** di seluruh `/api/v1/public/*` & `/api/public/*`.
   - `publicOrderRateLimiter`: **`30 req / 15 menit`** di `POST /api/v1/public/orders`.
   - `publicTrackingRateLimiter`: **`60 req / 1 menit`** di `/orders/tracking` & `/:orderNo/tracking`.
   - `loginRateLimiter`: **`10 req / 1 menit / IP`** di `POST /api/auth/login`, `/public/auth/login`, & `/public/auth/register` *(hanya di-reset saat login staf sukses; **tidak** dipasang pada `PUT /customer/password`)*.
   - `uploadRateLimiter`: dipasang pada `POST /api/documents/upload` *(batas per menit tidak dicantumkan eksplisit pada `32`/`43`)*.
2. **Validasi Berkas & Tiket Streaming (`fileValidation.ts`, `documentTicketService.ts`, `59`):** Mengizinkan PDF/JPEG/PNG/WEBP lewat *magic bytes*, memblokir 39 ekstensi ganda dan signature eksekusi/arsip (`MZ`, `ELF`, `Mach-O`, `PK`, `Rar!`, `#!`), dan menyimpan file di `UPLOAD_DIR` dengan nama UUID + permisi `0o640`. *Keterbatasan (`SEC-19`, `API-DISC-13`):* pemindaian skrip PDF hanya memeriksa **1024 byte awal** terhadap `<script`/`<?php`/`<html`/`<svg` (tidak mendeteksi `/JavaScript`, `/OpenAction`, `/AA`), sedangkan UI mengizinkan `.heic` yang ditolak backend. Pratinjau/unduh menghindari JWT di URL memakai tiket `tkt_<64 hex>` di `Map` memori (`TTL 60s`, maks `5.000` entri, `preview` maks `30` kali, `download` maks `1` kali).
3. **Kontrol Anti-Enumerasi & Eksposur Publik (`43`):** Kontrol eksplisit **`PUB-02`** pada `GET /api/v1/public/orders/:orderNo/tracking?nopol=...` mengembalikan **`404 ORDER_NOT_FOUND` seragam** jika `orderNo` tidak ada atau `nopol` tidak cocok, sekaligus menutupi PII & dokumen (`includeDocuments: false`). Namun, pencarian `GET /orders/tracking?nopol=` mengungkap `orderNo`, yang selanjutnya memungkinkan `/:orderNo/tracking?nopol=` membaca `noInvoice`, rincian `biayaJasa`/`totalBiaya`/`dibayar`/`sisa`, `kendalaCatatan`, dan `currentStep` (`SEC-16`).

<!-- DIAGRAM: D-43-01 | Boundary keamanan Public API: rate limiting berlapis, upload multi-berkas, jalur pelanggan customer_accounts, dan risiko IDOR SEC-02/03/04/16 (Sumber: 43-PUBLIC-API-SECURITY-BOUNDARY.md). -->

---

# Bab 14: Security Findings & Integrity Risks {#ch-14}

<div class="source-trace">Sumber Primer: 44-SECURITY-FINDINGS-DISCREPANCIES.md, 45-PHASE-F-SECURITY-AUDIT-REPORT.md</div>

> [!CAUTION]
> **Batasan Klasifikasi Risiko Statis:** Seluruh **24 temuan (`SEC-01` s.d. `SEC-24`)** dari Phase F berstatus **`Confirmed`** pada inspeksi statis kode sumber, dengan rincian keparahan arsitektural: **0 Critical, 7 High, 11 Medium, 5 Low, dan 1 Informational**. Tingkat keparahan ini **bukan hasil *penetration testing*** maupun pembuktian eksploitasi runtime (`UNK-REG-15`, `UNK-REG-31`).

## 14.1 Tujuh Temuan Berisiko *High* (`SEC-01` s.d. `SEC-07`)

| ID & Kategori | Lokasi Sumber Terkonfirmasi | Mekanisme Celah & Dampak Potensial (`44`) |
| --- | --- | --- |
| **`SEC-01`** <span class="badge badge-high">High</span> *Rollback Bypass* | `auth.ts:322–339`, `validation.ts:215–292`, `orderService.ts:2358–2425` | `requireStageAuthority` membaca `req.body.targetStep` mentah alih-alih tahap target efektif. Akun `admin` yang mengirim `{ "targetStage": "Verifikasi Ulang", "targetStep": 7 }` lolos cek `targetStep <= 6` dan mencabut `stage6Approved` (kunci eksklusif SVP) di `orderService.rollbackOrder`. |
| **`SEC-02`** <span class="badge badge-high">High</span> *Account Hijack* | `publicController.ts:1759–1923`, `schema.ts:321–335` | `POST /public/auth/register` mencocokkan nomor WA pelanggan tanpa verifikasi OTP dan tabel `customer_accounts` tidak memiliki constraint `UNIQUE(customer_id)`. Pendaftar anonim bermodal nomor WA korban dapat menimpa profil `customers`, membuat akun kedua, dan mengakses histori order/kendaraan korban. |
| **`SEC-03`** <span class="badge badge-high">High</span> *Horizontal IDOR* | `publicController.ts:1953–2085, 2293–2303` | `GET /public/customer/orders` memfilter pesanan memakai `LOWER(customer)` & `nomor_hp`, sedangkan `PUT /public/customer/me` membolehkan perubahan bebas `fullName`/`phone`. Pelanggan mana pun dapat mengubah nama/HP profilnya untuk membaca order, invoice, dan metadata dokumen milik pelanggan lain. |
| **`SEC-04`** <span class="badge badge-high">High</span> *Unauth Spoofing* | `publicController.ts:727–772, 1508–1562` | Ketika `POST /public/orders` dipanggil tanpa JWT pelanggan, backend tetap mempercayai `rawBody.customerId` dan mengizinkan pembaruan baris `vehicles`. Klien anonim dapat mengaitkan order baru ke akun pelanggan korban serta menimpa data kendaraannya. |
| **`SEC-05`** <span class="badge badge-high">High</span> *Missing AuthZ* | `documentRoutes.ts:46–66, 81`, `documentService.ts:42–160, 409–521` | `PATCH /documents/:id/link-order` dan `POST /documents/upload` hanya mewajibkan login tanpa mengecek peran atau kepemilikan order, sementara penautan ulang langsung mereset `documentApproval`. Staf mana pun (termasuk `messenger`/`finance`) dapat mengaitkan berkas ke sembarang `orderNo` & membatalkan persetujuan Stage 5/6. |
| **`SEC-06`** <span class="badge badge-high">High</span> *Privilege Escalation* | `userController.ts:148`, `userService.ts:99–118`, `dbUserRepository.ts:308–327`, `validation.ts:666–714` | `userService.updateUser` menyebarkan (`...updates`) payload tervalidasi termasuk `role` dan `employee_id`. Akun `admin` berisiko mengubah `role` menjadi `"admin"` atau mengikat `employee_id` milik kurir lain pada suatu akun staf. |
| **`SEC-07`** <span class="badge badge-high">High</span> *Fail-Open Config* | `env.ts:210–217, 308–316, 351` (`DEP-DISC-07`) | Coercion `NODE_ENV` memetakan setiap nilai tak dikenal (mis. salah ketik `"staging"` atau `"prod"`) menjadi `"development"` sebelum `validateEnv()` dijalankan via `CONFIG.validate()`. Guard `JWT_SECRET` dan `CORS_ORIGIN` produksi diam-diam dilewati dan jatuh ke secret default pengembangan. |

## 14.2 Sebelas Temuan *Medium* (`SEC-08` s.d. `SEC-18`) & Enam *Low/Info* (`SEC-19` s.d. `SEC-24`)

| ID | Keparahan | Ringkasan Celah & Lokasi Utama (`44`) | Dampak Integritas & Keamanan |
| --- | :---: | --- | --- |
| **`SEC-08`** | <span class="badge badge-medium">Medium</span> | Ketiadaan revokasi JWT (`token_version`/`jti`) & `extractCustomerAuth` tanpa cek DB `status_akun` (`crypto.ts`, `publicController.ts:1598`). | Token pasca-logout/ganti sandi atau milik akun pelanggan nonaktif tetap sah hingga masa 24 jam selesai (`API-DISC-16`). |
| **`SEC-09`** | <span class="badge badge-medium">Medium</span> | Rute tulis Master Data & Estimation tanpa `requirePermission`; `GET /estimation/templates*` terbuka anonim (`pricingRoutes.ts`, `estimationRoutes.ts`). | Pembatasan izin `role_permissions` tidak menghentikan `admin`; templat estimasi dapat dibaca tanpa autentikasi (`API-DISC-15`). |
| **`SEC-10`** | <span class="badge badge-medium">Medium</span> | Penjaga hapus diri sendiri memakai `Number("usr-<id>")` (`NaN`) dan `LAST_ADMINISTRATOR_PROTECTION` ikut menghitung `ADMIN` (`permanentErasureService.ts:181, 843`). | SVP dapat menghapus akunnya sendiri atau menghapus SVP terakhir selama masih ada akun `ADMIN` biasa. |
| **`SEC-11`** | <span class="badge badge-medium">Medium</span> | Update `employees.jabatan` tidak menyinkronkan `users.role` (`dbEmployeeRepository.ts:227`); validator user meloloskan typo `"CLILEN"` (`validation.ts:690`). | Desinkronisasi `jabatan` vs `role` mengunci pengguna dari sistem (`resolveCanonicalRoleFromUser` -> `null`). |
| **`SEC-12`** | <span class="badge badge-medium">Medium</span> | `GET /order-corrections*`, kurir `GET /cost-revisions`, `POST /audit-logs`, & `GET /permissions` tidak membatasi peran/kepemilikan (`41`, `42`). | Kurir atau staf tak berhak dapat melihat permintaan koreksi/riwayat biaya order lain, matriks RBAC, atau menyuntikkan log audit. |
| **`SEC-13`** | <span class="badge badge-medium">Medium</span> | `GET /documents/order/:orderNo` bocor ke kurir lain; `createAccessTicket` abaikan Samsat courier; stream tiket skip re-check `users.status` (`documentService.ts:218, 348`). | Kebocoran daftar dokumen antar-kurir; staf yang baru dinonaktifkan tetap dapat streaming berkas memakai tiket 60 detik aktif. |
| **`SEC-14`** | <span class="badge badge-medium">Medium</span> | Pencarian riwayat kurir memakai substring `.includes()`; `createReimbursement` abaikan kepemilikan `orderNo`; aksi kurir menerima status `PENDING` (`messengerService.ts:290`). | Kebocoran riwayat kurir bernama mirip dan klaim reimbursement lintas-order yang bukan tugasnya. |
| **`SEC-15`** | <span class="badge badge-medium">Medium</span> | `updateKasKantor` tidak memblokir `finance` menyunting `MODAL_AWAL` (`id===1`); cashback replay skip `user_id`; koreksi `admin` gagal `403` pada void SVP (`financeService.ts:1029`). | Integritas saldo awal kas berisiko diubah non-SVP, replay idempotensi longgar, dan koreksi order lunas buntu tanpa SVP (`BL-DISC-06`, `21`, `23`). |
| **`SEC-16`** | <span class="badge badge-medium">Medium</span> | Pelacakan publik `nopol` mengembalikan `orderNo` yang kemudian membuka `noInvoice`, tagihan/dibayar/sisa, kendala, dan `currentStep` (`publicController.ts:1144`). | Siapa pun dengan bermodal nomor polisi kendaraan dapat mengetahui status tagihan dan catatan kendala order. |
| **`SEC-17`** | <span class="badge badge-medium">Medium</span> | JWT disimpan di `localStorage` tanpa CSP global; kunci ganda `sun89_auth_token`; logout parsial tanpa sinkronisasi antar-tab (`App.tsx:423`, `permissionStore.ts:646`). | Permukaan dampak XSS meningkat dan sisa token/audit lokal tertinggal setelah logout. |
| **`SEC-18`** | <span class="badge badge-medium">Medium</span> | `TRUST_PROXY` default `"false"` di produksi; `rateLimiter` `Map` tanpa batas LRU; `MulterError` publik & penolakan CORS melempar `500` (`app.ts:52–77`, `publicRoutes.ts:80`). | IP rate limiter gagal membedakan pengguna di balik proxy, potensi pertumbuhan memori `Map`, dan kebocoran `500` (`API-DISC-14`). |
| **`SEC-19`** | <span class="badge badge-low">Low</span> | Scan skrip PDF terbatas **1024 byte** awal (`fileValidation.ts:89`); redaksi query log *case-sensitive* (`logger.ts:11`); raw `x-request-id` digemakan. | Payload skrip PDF pasca-1KB tidak terpindai dan parameter query berhuruf kapital (mis. `Token=...`) tercatat di log HTTP. |
| **`SEC-20`** | <span class="badge badge-low">Low</span> | `JWT_SECRET` tanpa `iss`/`aud`; `403 ACCOUNT_INACTIVE` muncul sebelum cek kata sandi; `getMe` menimpa klaim; `.trim()` dicek sebelum hash mentah (`authService.ts:78`). | Enumerasi status akun aktif vs nonaktif pada login dan potensi mismatch spasi kata sandi. |
| **`SEC-21`** | <span class="badge badge-low">Low</span> | Guard UI vs Backend tidak sinkron; parse `auth_user` *fail-open* ke `"admin"`/`true`; error non-`401` saat boot membiarkan sesi tetap aktif (`App.tsx:335`, `FinanceContent.tsx`). | Tombol UI muncul lalu ditolak `403` oleh backend; sesi stale bertahan saat kegagalan boot sementara. |
| **`SEC-22`** | <span class="badge badge-low">Low</span> | Kontradiksi RBAC (`finance.stage1_verifikasi: true` di `defaultPermissions.ts:215` vs blokir keras `auth.ts:270`, FE/BE drift, `reassign` key `messenger-task` vs `order-tracking`). | Penegakan UI vs API dan matriks default membingungkan administrator RBAC. |
| **`SEC-23`** | <span class="badge badge-low">Low</span> | Kata sandi provisioning default (`"admin123"` / `DDMMYYYY`) tanpa paksa ubah pertama kali; login pelanggan skip `needsRehash` & `loginRateLimiter.reset`. | Kredensial awal lemah bila tak segera diubah dan kuota login pelanggan tak tereset setelah sukses. |
| **`SEC-24`** | <span class="badge badge-info">Informational</span> | Kontrol kosmetik UI tanpa implementasi backend (`"Ingat saya"` di `Auth.tsx`, switch 2FA di `Settings.tsx`); rute sengaja dimatikan (`405` audit, `410` transfer). | Ekspektasi fitur keamanan UI keliru (*misleading toggles*) di luar rute `405`/`410` yang disengaja. |

## 14.3 Rantai Risiko Gabungan Lintas-Komponen (*Compound Risk Chains*, `44`, `66`)

Audit statis menunjukkan beberapa kelemahan yang berdiri di modul terpisah dapat saling memperkuat bila dilihat sebagai satu rantai interaksi utuh:
1. **Rantai Portal Pelanggan (`SEC-16` + `SEC-02` + `SEC-03` + `SEC-04`):** Pencarian publik berbekal `nopol` menyingkap `orderNo` & data order dasar (`SEC-16`); nomor WA tanpa OTP membolehkan duplikasi akun `customer_accounts` (`SEC-02`); sementara pengubahan profil bebas di `PUT /customer/me` membuka pembacaan lintas-pelanggan lewat pencocokan `LOWER(customer)` & `nomor_hp` (`SEC-03`) atau penautan `customerId` anonim (`SEC-04`).
2. **Rantai Konfigurasi & Perimeter (`SEC-07` + `SEC-18` + `DEP-DISC-10/11`):** Salah ketik `NODE_ENV` terkoersi menjadi `"development"` (`SEC-07`), membiarkan default dev `JWT_SECRET` dan `CORS_ORIGIN` aktif, sedangkan `TRUST_PROXY = "false"` di produksi (`SEC-18`) membuat seluruh pengguna di balik Nginx/Caddy berbagi satu bucket rate limit `127.0.0.1` (`loginRateLimiter` `10/1m`).
3. **Rantai Integritas Otorisasi Stage & Dokumen (`SEC-01` + `SEC-05` + `SEC-06` + `SEC-08`):** `userService.updateUser` memungkinkan modifikasi properti `role`/`employee_id` (`SEC-06`), `PATCH /documents/:id/link-order` oleh staf mana pun dapat membatalkan persetujuan Stage 5/6 (`SEC-05`), `rollback` via `req.body.targetStep` berpotensi melewati kunci Stage 6 SVP (`SEC-01`), dan JWT pasca-nonaktif pelanggan tetap berlaku sampai 24 jam karena absennya revokasi maupun pengecekan DB per request pada `extractCustomerAuth` (`SEC-08`).

---

# Bab 15: Transaction Integrity & Failure Handling {#ch-15}

<div class="source-trace">Sumber Primer: 24-BACKEND-DATA-FLOW.md, 29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md, 51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md, 53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md</div>

<!-- DIAGRAM: D-51-01 | Siklus hidup perlindungan mutasi: Web Locks & payoutIntentManager di klien, OCC, idempotency_keys, dan runInTransaction (BEGIN IMMEDIATE / SAVEPOINT) di server (Sumber: 51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md). -->

## 15.1 Pembungkus Transaksi `runInTransaction` & Karantina Koneksi Korup

Karena `node:sqlite` (`DatabaseSync`) beroperasi sinkron pada satu thread tunggal, fungsi [`runInTransaction(fn)`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/database/db.ts#L186-L370) menegakkan empat pengamanan:
1. **Akuisisi Kunci Segera (`BEGIN IMMEDIATE;`):** Transaksi luar (kedalaman `0` di `_txDepthMap`) segera mengambil kunci tulis agar konflik terdeteksi di awal, bukan gagal di tengah *commit*.
2. **Transaksi Bersarang (`SAVEPOINT`):** Pemanggilan berulang pada koneksi yang sama membuat `SAVEPOINT sp_<depth>_<rand>;` sehingga *rollback* blok dalam tidak menggugurkan transaksi induk.
3. **Penjaga Anti-Asinkron:** Memeriksa `fn instanceof AsyncFunction` maupun objek balik ber-`.then()` (`[TRANSACTION_ASYNC_NOT_SUPPORTED]`) karena *await* di dalam transaksi sinkron akan membiarkan request lain menyusup ke koneksi SQLite yang sedang membuka transaksi.
4. **Karantina Koneksi (`_corruptedConnections`):** Bila `ROLLBACK` atau `RELEASE SAVEPOINT` gagal secara fatal, koneksi ditandai di `WeakSet` karantina dan diblokir permanen (`[FATAL_TRANSACTION_CORRUPTION]`).

**Celah Transaksi & Pemetaan `SQLITE_BUSY` (`BL-DISC-24`):** Hanya `createOrderWithIdempotency` yang mengonversi `SQLITE_BUSY` menjadi **HTTP `503`** (endpoint lain melempar `500`). `permanentErasureService` (`L578, 866`) mengeksekusi `BEGIN IMMEDIATE` mentah di luar `runInTransaction`, `transactionResetService` (`L535, 629`) memakai `BEGIN TRANSACTION` *deferred*, sedangkan `estimationService` (`L76–178`), `financeService.deleteKasMessenger` (`L3096–3110`), dan `orderService.clearArchivedOrders` (`L2866–2882`) menulis bertingkat **tanpa transaksi atomik sama sekali**.

## 15.2 Matriks Cakupan Perlindungan Mutasi (Idempotensi, OCC & Atomisitas)

| Operasi / Entitas Mutasi | Idempotensi (`idempotency_keys`) | OCC / Versioning | Transaksi & Client Sync (`51`) | Celah Teridentifikasi (`BL-DISC-22`, `23`, `PD-07`) |
| --- | --- | --- | --- | --- |
| **Buat Order (`POST /api/orders`)** | Opsional (`CREATE_ORDER::`, `422` konflik) | *Last-write-wins* | `runInTransaction` + `503` retry (`Atomics.wait` maks 3s) | Pra-tx menulis kunci tanpa prefiks `IN_PROGRESS`; hash 6-field lokal vs `canonicalHasher` 11-field (`PD-07`); loop polling `Atomics.wait` gagal cocok prefiks & melewati cek `user_id` (`BL-DISC-22`). |
| **Catat Bayar (`POST .../pay`)** | Opsional (`PAYMENT_SUBMISSION::`, `409`) | *Tidak ada* | `runInTransaction` | Klien menyimpan `lunasIdempotencyKey` hanya di state memori React (hilang saat tab refresh); mengirim `"Idempotency-Key"` tanpa `X-` (`PD-06`). |
| **Verifikasi Bayar (`.../verify`)** | Wajib UUID (`PAYMENT_VERIFICATION::`, `409`) pada `/finance/.../verify`; opsional di `/orders/.../verify-payment` | *Tidak ada* | `runInTransaction` | Jalur `/finance/invoices/:id/payments/:pid/verify` tidak sinkron ke `finance_invoices` & `orders.data_json` (`BL-DISC-15`); `/orders/.../verify-payment` tidak menolak `user_id` NULL. |
| **Pencairan & Lunas Cashback** | Wajib (`cashback-payout`), opsional (`complete`), `409` *(tanpa prefiks)* | `payout_version` wajib pada `payout` (`409 CONCURRENT_MODIFICATION`), opsional di `complete` | `runInTransaction` + `navigator.locks` + `localStorage` Intent | Hash payload menggunakan penggabungan string titik dua mentah, melewati cek `user_id` saat replay (`SEC-15`), `complete` abaikan header `X-Expected-Version`, dan `voidCashbackPayout` tidak menyentuh `payoutVersion` (`BL-DISC-23`). |
| **Hapus Permanen Kas/Beban (`DELETE`)** | Wajib UUID (`PERMANENT_DELETE::${TABLE}::`, `409`) | *Tidak ada* | `runInTransaction` + snapshot `audit_logs` | `idempotency_keys` **tidak memiliki `expires_at` / mekanisme kedaluwarsa** di skema (`BL-DISC-23`). |
| **Matriks RBAC (`PUT /permissions/:role`)** | *Tidak ada* | `expectedVersion` & `lastUpdatedAt` (`409 CONCURRENCY_CONFLICT`) | `dbPermissionRepository.upsert` | `AccessManagement.tsx` di Frontend tidak mengirim `expectedVersion` sehingga melewati deteksi konflik server (`28`, `29`). |
| **Update Order (`PUT`), Pricing, & Estimasi** | *Tidak ada* | *Tidak ada (`last-write-wins`)* | Order via `runInTransaction`; `estimationService` tanpa tx | Tab yang menyunting order/tarif bersamaan menimpa perubahan satu sama lain; di klien `estimationStore` hanya mengamankan per-tab lewat `writeQueues` + `writeSeq`. |

### Spesifikasi Hashing & Kunci `idempotency_keys` per Scope (`51`)

- **`CREATE_ORDER` (`orderService.ts:401–410` vs `canonicalHasher.ts:162–184`):** Jalur aktif memakai `buildCanonicalOrderPayload` **6 field** (`customer`, `nomorHP`, `layanan`, `nopol`, `wilayahSamsatAsal`, `totalEstimasi`), sedangkan helper `hashCreateOrderPayload` **11 field** (`customer`, `nomorHP`, `layanan`, `nopol`, `wilayahSamsatAsal`, `wilayahSamsatTujuan`, `totalBiaya`, `nominalAwal`, `metode`, `bank`, `documentId`) di `canonicalHasher.ts` tidak dipanggil (`PD-07`).
- **`PAYMENT_VERIFICATION`:** Jalur `/finance/.../verify` (`invoicePaymentVerificationService.ts:273`) mengenkripsi SHA-256 **7 field** (`scope`, `invoiceId`, `invoiceNo`, `paymentId`, `paymentUuid`, `nominal`, `actorId`) dengan kunci `PAYMENT_VERIFICATION::${cleanKey}`; jalur `/orders/:orderNo/verify-payment` (`canonicalHasher.ts:218`) mem-hash **6 field** (`orderNo`, `paymentId`, `confirmedAmount`, `verifierId`, `notes`, `documentId`).
- **`CASHBACK_PAYOUT` & `COMPLETE` (`financeService.ts:1462, 1751`):** Memakai string mentah berpemisah titik dua (`${id}:${nominal}:${pType}:${penerima}:${bank}:${noRekening}`), disimpan tanpa prefiks, dan tidak memvalidasi `user_id` saat replay.
- **`PERMANENT_DELETE` (`permanentDeleteService.ts:103`):** Memakai kunci `PERMANENT_DELETE::${TABLE}::${cleanKey}` serta SHA-256 atas **4 field** JSON (`table`, `id`, `reason`, `actorId`), dan melempar `409 IDEMPOTENCY_KEY_ACTOR_MISMATCH` bila dipakai ulang oleh aktor lain.

<!-- PART_OPENER: PART VI — DEPLOYMENT & OPERATING BOUNDARIES | Topologi deployment tunggal, pipeline build & rilis, kontrak lengkap variabel lingkungan, persistensi SQLite/disk, backup/DR, konfigurasi reverse proxy, 24 diskrepansi DEP-DISC-*, dan 12 unknowns infrastruktur. -->

# Bab 16: Deployment Architecture {#ch-16}

<div class="source-trace">Sumber Primer: 55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md, 56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md, 57-BUILD-DEPLOYMENT-WORKFLOW.md, 58-DATABASE-DEPLOYMENT-PERSISTENCE.md, 59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md, 60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md, 61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md</div>

## 16.1 Klasifikasi Bukti, Topologi Produksi & Pipeline Build–Release

Seluruh fakta operasional Phase H dibedakan secara ketat ke dalam lima kelas pembuktian: *(1) Repository-Defined Configuration*, *(2) Documented Deployment Intent*, *(3) Source-Inferred Configuration*, *(4) Unknown Deployment Configuration*, dan *(5) Unverifiable Actual Deployed Infrastructure*. Tidak terdapat berkas `Dockerfile`, `docker-compose*`, workflow CI/CD (`.github/workflows/*`), ataupun unit timer `cron`/`systemd .timer` di dalam repositori (`DEP-DISC-24`).

<!-- DIAGRAM: D-55-01 | Arsitektur deployment yang didefinisikan repositori: Reverse Proxy (:80/:443), /opt/admin-sun89/current, systemd admin-sun89.service, shared state, dan backup-offsite.sh (Sumber: 55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md). -->

- **Build Klien & Server (`package.json`, `vite.config.ts`, `build-server.mjs`, `start-production.cjs`):**
  - Frontend dikompilasi (`npm run build:client`) lewat `node -r ./scripts/patch-realpath.cjs ./node_modules/vite/bin/vite.js build` menghasilkan bundel `dist/` (`vendor-react`, `vendor-charts`, `vendor-motion`). Keempat paket build Vite/Tailwind terpasang di `dependencies`, bukan `devDependencies` (`DEP-DISC-05`).
  - Backend dibundel (`npm run build:server`) lewat `esbuild` menjadi `dist-server/server.mjs` (`target: "node22"`, `format: "esm"`, `packages: "external"`, dengan sourcemap). Skrip `start-production.cjs` memakai `dist-server/server.mjs` jika tersedia, lalu fallback ke `tsx server/src/server.ts`.
- **Pengemasan Rilis vs Eksekusi *systemd* & `deploy.sh` (`DEP-DISC-01`–`04`):**
  - `scripts/package-release.ts` (`npm run release:package`) membentuk folder `releases/<version>/` (`"0.0.1"`) berisi `dist/`, `server/` *(kecuali `data`, `uploads`, `backups`, `testing`)*, `package.json`, `package-lock.json`, dan `release-manifest.json` (hanya mencatat hash `dist/index.html` & `server/src/server.ts`) — **tanpa menyalin `dist-server/`, `scripts/`, `deploy/`, `docs/`, maupun `node_modules/`**.
  - `deploy/deploy.sh` menyalin rilis ke `/opt/admin-sun89/releases/{version}`, mengeksekusi `npm ci --omit=dev`, menyetel `chmod -R 750` `root:sun89`, mengarahkan symlink `/opt/admin-sun89/current`, me-restart `systemd` `admin-sun89`, mem-poll `/api/health/ready` hingga 30 detik (`15 × 2s`), dan me-rollback symlink bila gagal (*tanpa rollback skema/data DB*). Unit `deploy/admin-sun89.service` mengeksekusi `/usr/bin/node /opt/admin-sun89/current/node_modules/tsx/dist/cli.mjs .../server.ts` (`ProtectSystem=full`, `TimeoutStopSec=10`), yang berbenturan dengan absennya `tsx` di `package.json`.
- **Mode Non-Produksi Terisolasi (`scripts/`):** `dev-orchestrator.cjs` menjalankan Vite `:3000` + API `:3001`; `staging-orchestrator.cjs` (`SUN89_STAGING_MODE=1`, `:3100`/`:3101`) dan `run-test-isolated.cjs` (`SUN89_TEST_ISOLATED=1`) menegakkan isolasi *fail-closed* agar path DB/upload/backup berada di `os.tmpdir()` dan terlarang menyentuh `server/{data,uploads,backups}`.

<!-- DIAGRAM: D-57-02 | Alur deployment produksi deploy/deploy.sh, pengecekan health/ready, dan mekanisme rollback symlink current (Sumber: 57-BUILD-DEPLOYMENT-WORKFLOW.md). -->

## 16.2 Kontrak Lengkap Variabel Lingkungan (`env.ts`, Direct Env & `deploy/`)

Backend memuat konfigurasi via Node 22 `process.loadEnvFile()` (`env.ts:99–159`) dengan urutan prioritas: `ENV_FILE` *(wajib ada bila disetel)* → skip jika `SUN89_STAGING_MODE=1` atau `SUN89_SKIP_DOTENV=1` → `<PROJECT_ROOT>/.env` → `<PROJECT_ROOT>/server/.env`:

| Kelompok & Variabel | Default & Tipe | Aturan Validasi, Konsumen & Risiko Produksi (`56`, `62`) |
| --- | --- | --- |
| **`NODE_ENV`** *(Core `env.ts`)* | `"development"` *(koersi silent)* | Nilai selain prod/test/dev terkoersi ke `"development"` sebelum `validateEnv()` — **guard produksi dilewati (`SEC-07`, `DEP-DISC-07`)**. Juga dibaca langsung oleh `db.ts`, `seed.ts`, `logger.ts`, `rateLimiter.ts`, `financeService.ts`. |
| **`PORT`** *(Core)* | `"3001"` (`3000` Vite) | Integer `1..65535`; `parseInt` menerima karakter sisa (*trailing garbage*, `DEP-DISC-08`). |
| **`JWT_SECRET`** *(Core, Sensitif)* | Dev fallback (`""` prod) | Produksi wajib: terisi, bukan fallback dev, `len >= 32`, tanpa kata placeholder lemah, `>= 8` karakter unik. |
| **`CORS_ORIGIN`** *(Core)* | Dev origins (`""` prod) | Produksi wajib daftar origin terpisah koma; wildcard `*` ditolak. |
| **`DB_PATH`, `UPLOAD_DIR`, `BACKUP_DIR`** *(Core)* | `server/{data/database.sqlite,uploads,backups}` | Wajib non-kosong; staging menolak `:memory:`/`file:` dan melarang path di dalam direktori operasional. |
| **`MAX_FILE_SIZE_BYTES`, `TICKET_TTL_SECONDS`** *(Core)* | `5242880` (5 MB), `60` dtk | Upload valid `1..52.428.800` byte (`50 MB`); tiket valid `10..300` detik. |
| **`TRUST_PROXY`** *(Core)* | `"false"` (prod) / `"1"` (dev) | **Tidak divalidasi** `validateEnv()`. Harus diset `"1"` di produksi di balik proxy (`DEP-DISC-10`). |
| **`RATE_LIMIT_{LOGIN,API,UPLOAD}_MAX`** *(Core)* | `10`, `3000`/`5000`, `30` | **Tidak divalidasi** `validateEnv()`. `rateLimiter.ts` punya JSDoc usang `600` vs `3000` (`XDOC-15`). |
| **`APP_ROOT`, `ENV_FILE`, `SUN89_STAGING_MODE`, `SUN89_SKIP_DOTENV`, `HOME`** | Default root / unset / `os.homedir()` | `ENV_FILE` gagal fatal jika path tidak ditemukan. Flag staging & dotenv dicek bernilai `=== "1"`. |
| **`SERVE_ADMIN_SPA`, `LOG_FORMAT`** *(Direct `process.env`)* | Aktif (kecuali `"false"`), Plain (`"json"`) | `app.ts:173` menyajikan `dist/` di produksi kecuali `"false"`; `logger.ts:48` mendukung format log HTTP JSON. |
| **`ALLOW_OPERATIONAL_WRITE`, `SUN89_SERVER_RUNNING`, `SUN89_TEST_ISOLATED`** | Guard CLI DB (`db.ts`) | Mengontrol penulisan CLI ke DB operasional (`scripts/backup.ts` tidak menyetel `ALLOW_OPERATIONAL_WRITE=true` — `DEP-DISC-16`). |
| **`SMTP_{HOST,PORT,USER,PASS,FROM}`, `EMAIL_FROM`** *(Sensitif)* | `null` (`587` jika diset) | Hanya menentukan status diagnostic `"ONLINE"/"OFFLINE"` di `notificationConfigService.ts` tanpa pengirim SMTP aktif (`DEP-DISC-09`). |
| **`INITIAL_{SVP,ADMIN,FINANCE,MESSENGER*}_EMAIL` & `*_PASSWORD`** *(Sensitif)* | Seed `seed.ts:16–99` | Pada produksi bila `users` kosong, password dibuat acak 16 byte `base64url` lalu dicetak ke **`console.warn`** (`DEP-DISC-15`). |
| **`VITE_*`, `API_BASE_URL`, `AUTH_TOKEN`** *(Frontend/Vite)* | `"/api"`, `http://localhost:3001/api` | `VITE_STAGING_MODE`, `VITE_STAGING_DEFAULT_THEME`, `VITE_DEV_PORT`, `VITE_API_PROXY_TARGET`. *(Variabel mati: `VITE_APP_DATA_PROVIDER`, `SUN89_DEV_ORCHESTRATED`, dan 4 variabel `RATE_LIMIT_*` pada `.env.production.template`.)* |
| **`OFFSITE_RCLONE_REMOTE`, `BACKUP_ENCRYPTION_KEY`** *(Backup `deploy/`)* | `sun89-cloud-backup:...`, `""` *(Sensitif)* | Bila kunci enkripsi kosong, `backup-offsite.sh` melewatkan enkripsi OpenSSL AES-256-CBC secara diam-diam (`DEP-DISC-21`). |

## 16.3 Persistensi Disk, Strategi Backup/DR & Batas Reverse Proxy

1. **Database Startup/Shutdown & Storage (`58`, `59`):** `seedDatabase()` berjalan otomatis tiap startup (termasuk produksi), dan akan me-`INSERT OR REPLACE` `samsat_offices` bila baris `< 514` (`DEP-DISC-15`, `XDOC-06`). Graceful shutdown memakai timeout `10.000 ms` (nol detik margin terhadap `TimeoutStopSec=10` systemd) tanpa `wal_checkpoint` (`DEP-DISC-13`). Berkas upload ditulis langsung dengan `fs.promises.writeFile(..., { mode: 0o640 })` (bukan temp-file + rename atomik), dan tabel `file_deletion_jobs` hanya membersihkan `PERSONAL_AVATAR` secara retry manual (`DEP-DISC-18`).

<!-- DIAGRAM: D-58-01 | Siklus inisialisasi SQLite WAL, auto-DDL startup, dan urutan graceful shutdown tanpa wal_checkpoint di server/src/database/db.ts (Sumber: 58-DATABASE-DEPLOYMENT-PERSISTENCE.md). -->
2. **Backup, Offsite & Disaster Recovery (`60`):** `scripts/backup.ts` memakai SQLite `VACUUM INTO` (`backupDatabase()`) dan menyalin berkas tingkat atas `UPLOAD_DIR` secara non-rekursif tanpa manifest SHA-256 (`backupUploads()`). `deploy/backup-offsite.sh` mengarsipkan ke `.tar.gz`, opsional mengenkripsi via `openssl -pass` (kunci tampak di argumen proses `ps`), mengunggah lewat `rclone` (tetap exit `0` bila `rclone` absen), serta hanya menghapus bundel `sun89_bundle_*` > 14 hari *(snapshot mentah menumpuk)*. Tidak ada skrip restore CLI; `restoreDatabase()` menimpa `.sqlite` tanpa menghapus `-wal`/`-shm` usang, `verify-dr.ts` hanya mengecek file *live*, dan `monitor-health.ts` tetap exit `0` pada status `DEGRADED` (`DEP-DISC-21`–`23`).

<!-- DIAGRAM: D-60-01 | Arsitektur backup lokal SQLite VACUUM INTO, penyalinan uploads non-rekursif, bundel offsite backup-offsite.sh, dan kesenjangan DR restore (Sumber: 60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md). -->

<!-- DIAGRAM: D-61-01 | Zona kepercayaan jaringan antara Internet, Nginx/Caddy Reverse Proxy (:80/:443), Express (:3001), dan zona disk lokal (Sumber: 61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md). -->

3. **Reverse Proxy Nginx / Caddy vs Express & Direktif `systemd` (`55`, `61`):** Kedua templat proxy menerminasi TLS di `:443`, menyajikan `current/dist/`, memblokir `/uploads*` (`404`), dan meneruskan `/api/*` ke `http://127.0.0.1:3001`. Namun terdapat konflik pada batas payload (`10M`/`10MB` vs `env.ts` `50MB`), hilangnya header keamanan di Nginx `location /assets/`, HSTS ganda (`63072000` vs Express `31536000`), dan socket `0.0.0.0:3001` (`DEP-DISC-11`, `12`, `20`).

| Artefak Infrastruktur (`deploy/`) | Direktif Kunci Terverifikasi | Implikasi Operasional (`55`, `61`, `62`) |
| --- | --- | --- |
| **`admin-sun89.service`** *(systemd)* | `User=sun89`, `Group=sun89`, `WorkingDirectory=/opt/admin-sun89/current`, `EnvironmentFile=/opt/admin-sun89/shared/.env`, `ExecStart=/usr/bin/node .../tsx/dist/cli.mjs .../server/src/server.ts`, `Restart=always`, `RestartSec=5`, `TimeoutStopSec=10`, `ProtectSystem=full`, `ProtectHome=true`, `NoNewPrivileges=true`, `PrivateTmp=true`, `LimitNOFILE=65536`. | Membutuhkan biner `tsx` yang belum terdaftar di `package.json` (`DEP-DISC-01`), memberi waktu tulis hanya ke path luar sistem kecuali izin `shared/` disetel (`DEP-DISC-06`), serta tidak menyisakan margin terhadap `10s` force timer Node (`DEP-DISC-13`). |
| **`nginx/admin-sun89.conf`** | `server_name admin.birojasa.com`, `listen 443 ssl http2`, TLS `1.2/1.3`, HSTS `63072000`, `client_max_body_size 10M`, `try_files $uri /index.html`, `/assets/` cache `1y` (`add_header Cache-Control`), `/uploads { deny all; return 404; }`, `/api/` `proxy_buffering off` & timeout `60s`. | Blok `location /assets/` meniadakan semua `add_header` keamanan dari `server {}` (`DEP-DISC-12`); batas `10M` memutus unggahan batch publik 12 file di error `413`; `http2` syntax deprecated di Nginx `>=1.25.1`. |
| **`caddy/Caddyfile`** | `admin.birojasa.com`, ACME otomatis (`tls admin@birojasa.com`), HSTS `63072000`, `-Server`, `request_body { max_size 10MB }`, `@denied_uploads path /uploads* -> 404`, `reverse_proxy 127.0.0.1:3001` (`Host`/`X-Real-IP`/`X-Forwarded-*`), `file_server`, log rotasi `50mb × 5`. | Header keamanan tetap konsisten termasuk aset statis; tetap mewarisi konflik domain vs `.env.production.template` (`sun89birojasa.com`) & batas `10MB`. |

---

# Bab 17: Deployment Risks & Operational Unknowns {#ch-17}

<div class="source-trace">Sumber Primer: 62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md, 63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md, 67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md</div>

## 17.1 Katalog Lengkap 24 Diskrepansi Operasional (`DEP-DISC-01` s.d. `DEP-DISC-24`)

| ID | Kelompok | Lokasi Sumber Terkonfirmasi | Deskripsi Ketidaksesuaian & Risiko Operasional (`62`) |
| --- | --- | --- | --- |
| **`DEP-DISC-01`** | Build & Runtime | `package.json`, `admin-sun89.service:12`, `deploy.sh:71` | `tsx` absen dari `package.json`; `npm ci --omit=dev` tidak memasang `tsx` yang dipanggil `ExecStart` layanan `systemd`. |
| **`DEP-DISC-02`** | Build & Packaging | `build-server.mjs`, `package-release.ts`, `start-production.cjs` | `package-release.ts` tidak menyalin `dist-server/server.mjs` dan `systemd` tetap menjalankan kode sumber `.ts` via `tsx` *(dua jalur masuk produksi tidak sinkron)*. |
| **`DEP-DISC-03`** | Packaging & Hooks | `package-release.ts`, `deploy.sh:47,117`, `backup-offsite.sh:22` | Paket rilis membuang `scripts/` & `docs/`, sehingga hook `backup.ts`, `smoke-test.ts`, dan `backup-offsite.sh` gagal menemukannya secara otomatis. |
| **`DEP-DISC-04`** | Smoke Test | `deploy/deploy.sh:119` | `deploy.sh` mengarahkan uji frontend `smoke-test.ts` ke port pengembangan Vite `http://127.0.0.1:3000`. |
| **`DEP-DISC-05`** | Dependencies | `package.json:73–74,85,88` | `vite`, `@vitejs/plugin-react`, `tailwindcss`, dan `@tailwindcss/vite` ditempatkan di `dependencies` alih-alih `devDependencies`. |
| **`DEP-DISC-06`** | Permissions & Version | `deploy.sh:75–76`, `admin-sun89.service:19–20`, `server.ts:20` | `deploy.sh` tidak membuat `shared/{data,uploads,backups}` dengan `chmod 750` `root:sun89` (`ProtectSystem=full`); `server.ts` meng-hardcode `"1.0.0 (Phase 7.7 Baseline)"` vs `"0.0.1"`. |
| **`DEP-DISC-07`** | Config (`SEC-07`) | `env.ts:210–216,308–310,351`, `db.ts`, `seed.ts`, `logger.ts` | Validasi `NODE_ENV` dalam `validateEnv()` tidak pernah terjangkau (`L309` mengoersi nilai tak dikenal ke `"development"`), sementara 5 modul membaca `process.env.NODE_ENV` langsung. |
| **`DEP-DISC-08`** | Env Parsing | `env.ts:265–337`, `rateLimiter.ts:125` | `TRUST_PROXY` dan `RATE_LIMIT_*_MAX` tidak divalidasi; `parseInt` meloloskan karakter ekor; 20+ variabel dibaca di luar `env.ts`; JSDoc `rateLimiter.ts` menyebut `600` vs `3000` (`XDOC-15`). |
| **`DEP-DISC-09`** | Env Mati & SMTP | `.env.production.template:40–43`, `dev-orchestrator.cjs`, `notificationConfigService.ts` | 4 variabel `RATE_LIMIT_*` template serta 2 flag orchestrator adalah *dead config*; variabel `SMTP_*` hanya mengecek status tanpa pengiriman email. |
| **`DEP-DISC-10`** | Proxy Trust & Backup | `env.ts:333`, `backup-offsite.sh:22` | `TRUST_PROXY` default `"false"` di produksi (merusak atribusi IP rate limit); `backup-offsite.sh` memanggil `scripts/backup.ts` tanpa memuat `shared/.env`. |
| **`DEP-DISC-11`** | CORS, Domain & Bind | `env.ts:312`, `app.ts:75`, `server.ts:18`, `admin-sun89.conf`, `Caddyfile` | Domain templat `.env` (`sun89birojasa.com`) bentrok proxy (`admin.birojasa.com`); `allowedHeaders` lupa `Idempotency-Key` & `X-Expected-Version`; Express listen di `0.0.0.0`/`::`. |
| **`DEP-DISC-12`** | Proxy Headers | `admin-sun89.conf:24–25,41,67–70`, `Caddyfile:11`, `securityHeaders.ts:27` | Nginx `location /assets/` menghapus header keamanan `server {}`; HSTS proxy (`63072000`) bertumpuk dengan Express (`31536000`); direktif `listen 443 ssl http2;` deprecated. |
| **`DEP-DISC-13`** | SQLite & Shutdown | `db.ts:189–191,380–390`, `server.ts:37`, `admin-sun89.service:15` | `PRAGMA synchronous` tak diatur; `closeDb()` melewatkan `PRAGMA wal_checkpoint`; timeout paksa Node (`10000ms`) sama persis dengan `TimeoutStopSec=10` (nol margin `SIGKILL`). |
| **`DEP-DISC-14`** | Schema & Migrations | `schema.ts`, `migrations/*`, `apply-operational-migrations.ts` | `initializeSchema()` mengulang fungsi migrasi tiap boot tanpa versi; `migrationFramework.ts` belum terpasang; CLI manual (`11-12-001`, `11-15-001`) tanpa `busy_timeout`; `001_*.sql` statis saja. |
| **`DEP-DISC-15`** | Startup Seeding | `app.ts:47`, `seed.ts:20–25`, `scripts/run_seed_phase1.ts` | `seedDatabase()` berjalan di produksi (mengganti `samsat_offices` jika `< 514`, mencetak password acak ke `console.warn`); `run_seed_phase1.ts` terblokir guard & merujuk tabel usang `employee_accounts`. |
| **`DEP-DISC-16`** | Backup DB Guard | `scripts/backup.ts`, `db.ts:120–128,175` | `scripts/backup.ts` membuka `db` untuk `VACUUM INTO` tanpa `ALLOW_OPERATIONAL_WRITE=true` atau argumen write, sehingga ditolak guard pada `DB_PATH` default. |
| **`DEP-DISC-17`** | Rollback & Legacy Docs | `deploy.sh:106–128`, `docs/deployment.md`, `docs/production-runbook.md` | Rollback `deploy.sh` hanya memutar symlink tanpa memulihkan DB pra-migrasi; `docs/` lama tidak sinkron (`/var/www/...`, `sun89.service`, Node `>=20.18.0`, `TimeoutStopSec=15`). |
| **`DEP-DISC-18`** | Disk Storage & GC | `localDiskDocumentStorage.ts:79–80`, `permanentErasureService.ts:483` | `saveFile()` langsung memanggil `writeFile` non-atomik; gagal transaksi unggah publik tak dibersihkan worker GC; `file_deletion_jobs` terbatas `PERSONAL_AVATAR` & abaikan `max_retries`. |
| **`DEP-DISC-19`** | Clusterability | `documentTicketService.ts:30–100` | Tiket unduh/pratinjau (`tkt_*`) dan daftar pakai tersimpan murni di `Map` memori proses tunggal (hilang saat restart, menolak multi-worker). |
| **`DEP-DISC-20`** | Batas Ukuran Upload | `admin-sun89.conf:48`, `Caddyfile:21`, `env.ts:266`, `publicRoutes.ts:46` | Proxy memotong request di `10M`/`10MB`, berbenturan dengan `MAX_FILE_SIZE_BYTES` hingga `50MB` & batch 12 berkas publik (`413`). |
| **`DEP-DISC-21`** | Backup Offsite & Keys | `backupRestore.ts:122`, `backup-offsite.sh:44–63` | `backupUploads()` non-rekursif tanpa SHA-256; OpenSSL `-pass` memaparkan kunci di CLI `ps`; kunci kosong atau ketiadaan `rclone` dilewati senyap (`exit 0`); snapshot mentah tak ikut terotasi. |
| **`DEP-DISC-22`** | Restore & Schedule | `backupRestore.ts:72–103`, `production-runbook.md:249` | Tidak ada skrip CLI restore atau berkas jadwal `.timer`/`cron` di repo; prosedur restore menimpa `.sqlite` tanpa menghapus berkas `-wal`/`-shm` sisa. |
| **`DEP-DISC-23`** | DR & Health Monitoring | `scripts/verify-dr.ts:16`, `scripts/monitor-health.ts:141–178` | `verify-dr.ts` hanya mengecek file live (tidak menguji dekripsi `.tar.gz.enc` / restore); `monitor-health.ts` tetap mengembalikan `exit 0` ketika status backup `DEGRADED`. |
| **`DEP-DISC-24`** | Retensi, Smoke & IaC | `production-runbook.md:226`, `scripts/smoke-test.ts`, Root Repo | Retensi 24h/30d/12m di runbook tidak terimplementasi; `smoke-test.ts` meng-hardcode `svp@birojasa.com`/`admin123`; tanpa `Dockerfile`, `compose`, atau CI/CD. |

## 17.2 Ketidaktahuan Infrastruktur Produksi Aktual (`INFRA-UNK-01` s.d. `INFRA-UNK-12`)

> [!IMPORTANT]
> **Batas Epistemik Fase H:** Keduabelas aspek infrastruktur di bawah berstatus *Unknown* karena berada di luar repositori atau dilarang untuk diakses pada inspeksi statis (`63`, `67`).

| ID | Domain Infrastruktur | Status Epistemik | Parameter Aktual yang Tidak Dapat Diverifikasi dari Repo (`67`) |
| --- | --- | --- | --- |
| **`INFRA-UNK-01`** | Topologi Host / VPS | *Unknown — Scope Prohibited* | Distribusi OS Linux, alokasi CPU/RAM/disk, jumlah server, & ko-lokasi proxy vs aplikasi Node. |
| **`INFRA-UNK-02`** | Reverse Proxy Terpasang | *Unknown — Scope Prohibited* | Pemilihan Nginx vs Caddy vs proxy eksternal serta konfigurasi blok server aktif di produksi. |
| **`INFRA-UNK-03`** | Isi `.env` Produksi | *Unknown — Scope Prohibited* | Nilai riil `/opt/admin-sun89/shared/.env` (`PORT`, `DB_PATH`, `CORS_ORIGIN`, `TRUST_PROXY`, `JWT_SECRET`). |
| **`INFRA-UNK-04`** | Toolchain & Binari Host | *Unknown — Scope Prohibited* | Versi eksak Node (`>=22`), npm, OpenSSL, SQLite host, dan ketersediaan biner `tsx` / `rclone`. |
| **`INFRA-UNK-05`** | Supervisi `systemd` | *Unknown — Scope Prohibited* | Nama unit aktif nyata (`admin-sun89` vs `sun89`), kebijakan restart, & log `journald`. |
| **`INFRA-UNK-06`** | Penjadwal Backup & Cloud | *Unknown — Scope Prohibited* | Keberadaan cron/`.timer` aktif, remote `OFFSITE_RCLONE_REMOTE`, & keterisian `BACKUP_ENCRYPTION_KEY`. |
| **`INFRA-UNK-07`** | TLS, DNS & Firewall | *Unknown — Scope Prohibited* | Nama domain aktif, keabsahan sertifikat Certbot/ACME, & aturan firewall host (port `:3001`). |
| **`INFRA-UNK-08`** | Observabilitas Eksternal | *Unknown — Scope Prohibited* | Ketersediaan uptime monitor eksternal, jadwal eksekusi `monitor-health.ts`, rotasi log, & alert. |
| **`INFRA-UNK-09`** | Volume & Beban SQLite | *Unknown — Scope Prohibited* | Ukuran berkas `database.sqlite`/`-wal`/`-shm`, IOPS disk, & frekuensi penulisan konkuren aktual. |
| **`INFRA-UNK-10`** | Kapasitas Disk & Upload | *Unknown — Scope Prohibited* | Kapasitas partisi `UPLOAD_DIR`, jumlah dokumen aktual, & riwayat keberhasilan backup harian. |
| **`INFRA-UNK-11`** | Pipeline Rilis / CI-CD | *Unknown — Repo Lacks Evidence* | Apakah `deploy.sh` dieksekusi manual oleh operator atau melalui CI/CD runner eksternal. |
| **`INFRA-UNK-12`** | Infrastruktur SMTP Relay | *Unknown — Repo Lacks Evidence* | Ketersediaan penyedia/host relay SMTP nyata untuk aktivasi fitur notifikasi email di masa depan. |

## 17.3 Daftar Verifikasi Operasional (*Read-Only Pre/Post-Deployment Verification*, `62`, `67`)

Sebagai pegangan praktis bagi tim *DevOps/SRE* saat meninjau lingkungan rilis tanpa mengubah kontrak dokumentasi statis, butir berikut merangkum parameter wajib diverifikasi pada host produksi nyata:
1. **Runtime & Layanan (`DEP-DISC-01`–`06`):** Pastikan ketersediaan biner `tsx` di `/opt/admin-sun89/current/node_modules/` (atau ubah jalur eksekusi ke `dist-server/server.mjs`), pastikan direktori `/opt/admin-sun89/shared/{data,uploads,backups}` dimiliki `sun89:sun89` (`chmod 750`), dan konfirmasi nama unit `systemd` aktif (`admin-sun89.service`).
2. **Konfigurasi Lingkungan & Proxy (`DEP-DISC-07`–`12`):** Verifikasi di `/opt/admin-sun89/shared/.env` bahwa `NODE_ENV=production` tepat huruf kecil, `TRUST_PROXY=1`, `JWT_SECRET` berentropi tinggi (`>=32` karakter), domain `CORS_ORIGIN` cocok dengan proxy (`admin.birojasa.com` vs `sun89birojasa.com`), serta firewall OS memblokir akses eksternal langsung ke `:3001`.
3. **Database, Storage & Backup/DR (`DEP-DISC-13`–`24`):** Pastikan skrip backup menyertakan `ENV_FILE` dan `ALLOW_OPERATIONAL_WRITE=true` saat memanggil `scripts/backup.ts`, jadwalkan backup otomatis dengan verifikasi exit code, pastikan batas upload proxy (`10M`/`10MB`) selaras dengan konfigurasi `MAX_FILE_SIZE_BYTES`, serta **selalu bersihkan `-wal` / `-shm` usang sebelum menyalakan server pasca-restore `.sqlite`**.

<!-- PART_OPENER: PART VII — TECHNICAL REFERENCE & GOVERNANCE | Referensi ringkas seluruh 12 domain endpoint API dan 17 diskrepansi kontrak, konsolidasi 104 diskrepansi sistem dan 16 temuan XDOC lewat klaster XREF-01..14, registri lengkap 44 unknowns, serta peta navigasi korpus 01–70. -->

# Bab 18: API Reference Overview {#ch-18}

<div class="source-trace">Sumber Primer: 31-API-DOCUMENTATION-OVERVIEW.md, 32-API-ENDPOINT-INVENTORY.md, 33–36 (Module API Docs), 37-API-ERRORS-CONTRACTS-DISCREPANCIES.md, 38-PHASE-E-API-DOCUMENTATION-REPORT.md</div>

## 18.1 Referensi Cepat Endpoint Lintas 12 Domain (183 Kanonik + 22 Alias = 205 Mount)

Sesuai resolusi kanonik `XDOC-03`, backend memasang **3 *health probe*** (`/api/health*`) pra-*rate limiter* ditambah **180 endpoint router** (`183` kanonik) serta **22 alias mount** (`+5 /api/audit/*` dan `+17 /api/public/*`) = **205 endpoint aktif**. Rincian lengkap seluruh skema request/response tersedia di `32`–`36`; daftar terstruktur berikut merangkum jalur utama, metode HTTP, otoritas RBAC, dan catatan perilakunya per domain:

### A. Health, Auth, Users, Employees, RBAC, Notifications & Audit

| Domain (`Mount`) | Method & Path Kanonik | Auth & RBAC Guard (`32`, `42`) | Tujuan & Catatan Kunci |
| --- | --- | --- | --- |
| **Health** *(3)* `/api/health*` | `GET /`, `/live`, `/ready` | Publik *(pra-`apiRateLimiter`)* | Probe kesehatan umum, liveness (`LiveSyncManager`), dan readiness (`SELECT 1` + cek tulis `UPLOAD_DIR` → `503`). |
| **Auth** *(3)* `/api/auth` | `POST /login` (`loginRateLimiter`), `GET /me`, `POST /change-password` | Publik (`/login`), `requireAuth` (`/me`, `/change-password`) | JWT HS256 24 jam tanpa blacklist server (`SEC-08`); ganti sandi memblokir token kosong tetapi tidak mencabut JWT lama. |
| **Users & Erasure** *(11)* `/api/users` | `GET /`, `/customers`, `/:id`; `POST /`, `/:id/reset-password`, `/:id/permanent-erasure`, `/file-deletion-jobs/:jobId/retry`; `PUT /:id`; `PATCH /customers/:cid/status`; `DELETE /:id`; `GET /:id/permanent-erasure-preflight` | `requireRoles` + `requirePermission(manajemen-pengguna)`; `GET /:id` (`requireUserSelfOrAdmin`); Erasure khusus **`administrator`** | `updateUser` menyebarkan payload (`SEC-06`); preflight & permanent erasure dijalankan eksklusif SVP. |
| **Employees** *(7)* `/api/employees` | `GET /operational-lookup`, `/`, `/next-id`, `/:id`; `POST /`; `PUT /:id`; `DELETE /:id` | `operational-lookup` (`requireRoles` saja); lainnya `requirePermission(manajemen-karyawan)` | Sinkronisasi karyawan → `users.jabatan` tanpa menyinkronkan `users.role` (`SEC-11`). |
| **RBAC Permissions** *(3)* `/api/permissions` | `GET /`, `PUT /:role`, `POST /reset` | `GET`: `requireAuth`; `PUT`/`reset`: **`administrator` (`SVP`)** | `PUT` menerapkan OCC `expectedVersion` (`409`); menolak `"messenger"` (`400`); memaparkan `error.details` di produksi (`API-DISC-16`). |
| **Notifications** *(4)* `/api/notifications` | `GET /settings`, `PUT /settings`, `POST /test-email`, `GET /logs` | `GET /settings` (semua peran); tulis & `/logs` (**SVP** saja) | SMTP masih *log stub* (`notification_logs`); `test-email` membalas `200 { success: false }` jika SMTP belum diset (`API-DISC-08`). |
| **Audit Logs** *(5 + 5 alias)* `/api/audit-logs` | `GET /`, `POST /`, `DELETE /`, `POST /clear`, `DELETE /clear` *(+ `/api/audit/*`)* | `GET`: `requireRoles(SVP, admin)`; `POST`: semua staf aktif; mutasi: **`405`** | Endpoint penghapusan secara keras mengembalikan **`405 AUDIT_LOG_IMMUTABLE`** bagi seluruh peran termasuk SVP (`SEC-24`). |

### B. Orders, Order Corrections & Messenger

| Domain (`Mount`) | Method & Path Kanonik | Auth & RBAC Guard (`32`, `42`) | Tujuan & Catatan Kunci |
| --- | --- | --- | --- |
| **Orders — Baca & Kelola** *(15)* `/api/orders` | `GET /`, `/archived` *(alias `/archive`)*, `/:orderNo`, `/:orderNo/status-history`, `/:orderNo/cost-revisions`; `POST /`, `/archive`, `/:orderNo/cancel`, `/:orderNo/request-correction`; `PUT /:orderNo`; `DELETE /:orderNo`, `/:orderNo/archive`, `/archive/clear-all` *(alias `archived/clear-all`)* | `requirePermission` (`order-menu`, `buat-order`, `order-tracking`, `order-history`), kecuali `/cost-revisions` juga terbuka ke `messenger` (`SEC-12`) | `POST /` memaksa nomor server (`BD-FIN-03`); `DELETE /archive*` di UI bersifat *fire-and-forget* (`API-DISC-10`). |
| **Orders — Tahap & Biaya** *(6)* `/api/orders/:orderNo` | `POST /verify`, `/advance`, `/rollback`, `/verify-payment`, `/verify-cost`, `/approve-documents` | `requireStageAuthority` (`/verify`, `/advance`, `/rollback`); `finance-tagihan` (`/verify-payment`); `order-tracking` (`/verify-cost`, `/approve-documents`; Stage 6 wajib SVP) | `/rollback` terkena celah `req.body.targetStep` (`SEC-01`); `/verify-payment` UI tidak mengirim `paymentId` (`API-DISC-05`). |
| **Orders — Sub-Aksi Kurir** *(18)* `/api/orders/:orderNo` | `POST /tasks/:taskType/(accept\|decline\|reassign\|status)` *(+ `PATCH /status`)*; `POST /samsat/(start\|subprogress\|complete\|release)`; `POST /pickup/(start\|complete\|release)`; `POST /delivery/(start\|complete\|release)`; `POST /samsat-pickup/(kendala\|recover\|complete)` | `messenger-task \| order-tracking` (`/reassign` & `/recover` admin+SVP saja) | Terikat kebijakan nol catatan bebas (`BD-WF-01`) kecuali `waitingReason` terstruktur; `subprogress` abaikan nominal biaya (`BL-DISC-16`). |
| **Order Corrections** *(3)* `/api/order-corrections` | `GET /`, `GET /:id`, `POST /:id/review` | `GET`: `requireAuth` saja (`SEC-12`); `/review`: `requireRoles(SVP, admin)` | **Backend-only** (belum terhubung UI); `admin` terkena `403` saat menyetujui order berpembayaran aktif (`BL-DISC-06`). |
| **Messenger** *(10)* `/api/messenger` | `GET /my-tasks`, `/messengers`, `/tasks/:orderNo`, `/history`, `/reimbursements`; `POST /reimbursements`; `PATCH /reimbursements/:id/review`; `POST .../pay`, `.../void` *(SVP)*, `DELETE .../:id` *(SVP)* | `messenger-task`, `messenger-history`, `finance-kas-messenger` (`void` & `DELETE` eksklusif **SVP**) | `/my-tasks` mensintesis tugas dari `orders.data_json` & men-nol-kan `biayaJasa`; `/history` memakai `.includes()` (`SEC-14`). |

### C. Finance, Master Data, Pricing, Documents & Public Customer Portal

| Domain (`Mount`) | Method & Path Kanonik | Auth & RBAC Guard (`32`, `42`) | Tujuan & Catatan Kunci |
| --- | --- | --- | --- |
| **Finance — Invoices, Profit & Void** *(16)* `/api/finance` | `GET /invoices`, `/invoices/:id`, `/invoices/:invoiceNo/payments`, `/laba-rugi` *(alias `/pnl`)*, `/profit`, `/cashback-history`, `/audit/void-history`; `POST /invoices/:id/pay`, `/complete`, `/payments/:pid/verify` *(alias `/:id/verify-payment`)*, `/cashback-payout`, `/cashback-complete`, `.../payments/:pid/void` *(SVP)*, `.../cashback-payout/void` *(SVP)* | `requirePermission` (`finance-tagihan`, `finance-penjualan`, `finance-profit`, `finance-laba-rugi`, `finance-cashback-pending`, `audit-log`); seluruh `void*` eksklusif **SVP** | Jalur `/:pid/verify` tidak sinkron ke `orders` (`BL-DISC-15`); `GET /invoices/:id` memaksa `parseInt` (`API-DISC-12`); `/laba-rugi` backend-only. |
| **Finance — Buku Kas & Transfer** *(16)* `/api/finance` | `GET/POST/PUT/PATCH /kas-kantor(/:id)`, `/kas-messenger(/:id)`; `GET /cash-reconciliation`; `GET/POST /pengeluaran`; `DELETE /kas-kantor/:id`, `/kas-messenger/:id`, `/pengeluaran/:id` *(SVP)*; `POST /transfer/(messenger-to-office\|office-to-messenger)` | `requirePermission` per buku kas; seluruh `DELETE` khusus **SVP**; `/transfer/*` mengembalikan **`410`** | `updateKasKantor` tidak memblokir `finance` menyunting `MODAL_AWAL` (`SEC-15`); `/transfer/*` diblokir `410 TRANSFERS_DISABLED`. |
| **Pricing & Estimation** *(20)* `/api/pricing`, `/api/estimation` | `GET /pricing/(effective\|samsat\|samsat/:id\|services\|samsat-tariffs)` + mutasi `POST/PUT/DELETE` *(15)*; `GET /estimation/templates(/:id)` *(anonim)* + `PUT/POST /reset(-all)` *(5)* | Baca: `requireAuth` (estimation GET opsional/anonim); tulis: `requireRoles(SVP, admin)` **tanpa `requirePermission`** | Mengelola konfigurasi tarif 4-gerbang & templat estimator (`SEC-09`). |
| **Services, Payment Methods, Wilayah & Samsat** *(17)* | `GET/PUT/DELETE /services(/:id)` *(4)*; `GET/POST/PUT/PATCH/DELETE /payment-methods(/:id)` *(6)*; `GET /wilayah(/provinces\|/:kode)` *(3)*; `GET/POST/PUT/DELETE /samsat/offices(/:id)` *(4)* | `payment-methods` memakai `requirePermission`; lainnya hanya `requireRoles`/`requireAuth` | `services` melindungi 8 layanan kanonik; `wilayahController` mengembalikan error datar di luar `errorHandler.ts` (`PD-08`). |
| **Documents** *(9)* `/api/documents` | `POST /upload` (`uploadRateLimiter`), `GET /order/:orderNo`, `/invoice/:invoiceId`, `/:id`, `POST /:id/ticket`, `GET /:id/preview`, `/download`, `DELETE /:id`, `PATCH /:id/link-order` | Upload & `link-order` terbuka untuk semua staf aktif (`SEC-05`); `/preview` & `/download` memakai JWT atau `?ticket=` | Tiket 60s hidup di memori proses (`DEP-DISC-19`); streaming tiket tanpa cek ulang DB `users.status` (`SEC-13`). |
| **Public Portal** *(17 + 17 alias)* `/api/v1/public` | `GET /services\|samsat\|wilayah\|payment-methods\|pricing`; `POST /orders` (`upload.array(12)`); `GET /orders/tracking` & `/:orderNo/tracking`; `POST /auth/(login\|register)`; `GET/PUT /customer/me`, `PUT /customer/password`, `GET /customer/orders`, `GET/POST/DELETE /customer/vehicles(/:vid)` | `publicGeneralRateLimiter` (`300/15m`) + `publicOrder` (`30/15m`), `publicTracking` (`60/1m`), `login` (`10/1m`), & `extractCustomerAuth` | Klien eksternal di luar repo (`UNK-REG-11`); memiliki celah kritis `SEC-02..04`, `SEC-08`, `SEC-16`, dan `API-DISC-14` (`MulterError` `500`). |

## 18.2 Katalog Lengkap `API-DISC-01` s.d. `API-DISC-17` & Keusangan `openapi.yaml`

| ID (`37`) | Lokasi Sumber | Ringkasan Ketidaksesuaian Kontrak API & Dampaknya |
| --- | --- | --- |
| **`API-DISC-01`** | `app.ts:75`, `orderController.ts:304`, `apiFinanceProvider.ts` | `cors` `allowedHeaders` menghilangkan `Idempotency-Key` & `X-Expected-Version`; `orderController.verifyPayment` hanya membaca `Idempotency-Key` tanpa `X-Idempotency-Key` (preflight lintas-origin berpotensi gagal). |
| **`API-DISC-02`** | `financeController.ts`, `apiFinanceProvider.ts` | `completeCashback` mengirim `X-Expected-Version` (header) + `expectedVersion` (body), tetapi controller hanya membaca `body.expectedVersion`. |
| **`API-DISC-03`** | `messengerTaskAdapter.ts` *(10 fungsi)*, `actionErrorClassifier.ts:223` | `parseApiErrorResponse()` mengembalikan objek `Promise<ActionApiError>`, namun 10 aksi kurir meneruskan `errorMsg` langsung ke UI tanpa `.message` (`[object Object]`). |
| **`API-DISC-04`** | `messengerTaskAdapter.ts:1643,1972,3207`, `orderService.ts` | `releasePickupTaskAction`, `releaseDeliveryTaskAction`, dan `updateMessengerTaskStatusAction` masih meneruskan `notes`/`note` saat kurir login → memicu `400 MESSENGER_NOTES_NOT_ALLOWED` (`BD-WF-01`). |
| **`API-DISC-05`** | `apiOrderProvider.ts:1431`, `orderController.ts:296` | `verifyPaymentAsync` pada `POST /orders/:orderNo/verify-payment` tidak mengirim `paymentId` ataupun `idempotencyKey` → gagal `422 AMBIGUOUS_PAYMENT_TARGET` saat ada `>= 2` pembayaran pending. |
| **`API-DISC-06`** | `FinanceContent.tsx:1398`, `financeService.ts` | Void cashback hanya mengirim `{ reason }` tanpa `payoutId`/`payoutType` → gagal `400 AMBIGUOUS_PAYOUT_TYPE` pada faktur yang punya `KELEBIHAN` sekaligus `KOMISI`. |
| **`API-DISC-07`** | `FinanceContent.tsx:1053` | `POST /finance/invoices/:id/pay` dari UI selalu menyetel `autoVerify: true` tanpa mengirim `paymentMethodId` (hanya nama teks metode), melewati fase `MENUNGGU_VERIFIKASI`. |
| **`API-DISC-08`** | `wilayahController.ts`, `paymentMethodController.ts:26`, `notificationController.ts:77` | `wilayahController` mengembalikan `{ success: false, message }` di luar `errorHandler.ts`; `getPaymentMethodById` `404` & `sendTestEmail` `400` menghilangkan objek `error`; `sendTestEmail` tanpa SMTP membalas HTTP `200` + `success: false`. |
| **`API-DISC-09`** | `paymentMethodStore.ts:186,207`, `apiFinanceProvider.ts:1679` | Membaca `payload.message` bukan `payload.error?.message`, menyembunyikan detail pesan `ApiError` sebenarnya. |
| **`API-DISC-10`** | `apiOrderProvider.ts:1211,1265` | `deleteArchivedOrder` dan `clearArchivedOrders` memakai `fetch(...).catch(() => {})` tanpa mengecek `res.ok`, menyapu state UI walau server menolak (`401`/`403`/`404`). |
| **`API-DISC-11`** | `messengerService.ts:1182`, `src/domain/order/types.ts:457` | `getMyTasks` menginisialisasi kunci bucket `"Verifikasi Fisik"` dan melewatkan `"Verifikasi Ulang"`, berbeda dari `STAGES` (`"Verifikasi Dokumen"` & `"Verifikasi Ulang"`). |
| **`API-DISC-12`** | `financeController.ts:67`, `financeService.ts` | Controller memaksa `parseInt(req.params.id, 10)` pada `GET /finance/invoices/:id` walau service mendukung `INV-...` & `ORD-...`, menjadikan pencarian string berujung `404`. |
| **`API-DISC-13`** | `OrderDocumentListSection.tsx:178`, `fileValidation.ts` | Atribut UI `accept` menerima `.heic/.HEIC`, sementara validator backend hanya mengizinkan PDF/JPEG/PNG/WEBP (`400 INVALID_FILE_SIGNATURE`). |
| **`API-DISC-14`** | `publicRoutes.ts:77–82`, `documentRoutes.ts:28–43` | `publicRoutes.ts` tidak membungkus `upload.array("files", 12)` dengan penangan `MulterError` → melebihi 12 berkas atau ukuran maks menghasilkan **HTTP `500`**. |
| **`API-DISC-15`** | `employeeRoutes.ts:22`, `auditRoutes.ts:13`, `orderCorrectionRoutes.ts:16` | Route hanya memakai `requireRoles` atau `requireAuth` tanpa `requirePermission`, sehingga pembatasan izin modular di `role_permissions` tidak menghentikannya (`SEC-09`, `SEC-12`). |
| **`API-DISC-16`** | `publicController.ts:1598`, `permissionController.ts:81` | `extractCustomerAuth` tidak mengecek ulang `customer_accounts.status_akun` di DB; `permissionController` memaparkan `error.details` di produksi di luar `errorHandler.ts`. |
| **`API-DISC-17`** | `messengerTaskAdapter.ts:791,2275`, `orderService.ts:3316` | `resolveMessengerEmployeeId` meng-hardcode nama kurir statis (`"budi"->"EMP-0004"`, `"andi"->"EMP-0005"`) sebelum `/reassign`, berisiko gagal untuk kurir baru di tabel `employees`. |

**Selisih Spesifikasi Historis `documentation/openapi.yaml` (`37 §3.2`):** Berkas OpenAPI historis tersebut usang (*stale*) — mengklaim `148` operasi, mendefinisikan `155`, namun hanya **126** yang cocok terhadap kode aktual; terdapat **29 endpoint *phantom*** (mis. `PUT /pengeluaran/:id`, *webhook*, *two-factor*), **57 endpoint kanonik tidak terdokumentasi**, **22 alias mount tak tercatat**, serta **8 selisih kontrak skema** (termasuk header fiktif `X-Public-Api-Key`, klaim pencabutan `token_version` yang tidak eksis, serta angka rate limit keliru).

# Bab 19: Technical Findings & Known Limitations {#ch-19}

<div class="source-trace">Sumber Primer: 30-PHASE-D-DATA-FLOW-REPORT.md, 53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md, 65-CROSS-DOCUMENT-CONSISTENCY-AUDIT.md, 66-MASTER-DISCREPANCY-REGISTRY.md</div>

## 19.1 Konsolidasi Lintas-Fase (`104` Diskrepansi Sistem & `16` `XDOC`)

Seluruh korpus Phase D hingga Phase H membuktikan **104 entri ketidaksesuaian sistem (`PD-01..09`, `API-DISC-01..17`, `SEC-01..24`, `BL-DISC-01..30`, `DEP-DISC-01..24`)** plus **16 ketidaksesuaian konsistensi antar-dokumen (`XDOC-01..16`)**:
- `API-DISC-01` s.d. `17` telah dijabarkan di **Bab 18 (§18.2)**; `SEC-01` s.d. `24` di **Bab 14 (§14.1–§14.2)**; dan `DEP-DISC-01` s.d. `24` di **Bab 17 (§17.1)**.
- Tabel di bawah melengkapi katalog penuh **Phase D (`PD-01..09`)**, **Phase G (`BL-DISC-01..30`)**, **Phase I (`XDOC-01..16`)**, dan **14 Klaster Keterlacakan (`XREF-01..14`)**.

## 19.2 Katalog Phase D (`PD-01`–`09`) & Phase G (`BL-DISC-01`–`30`)

| ID (`30`, `66`) | Masalah Data Flow Phase D (`PD-01..09`, Status: *Confirmed*) | Sumber & Kaitan `XREF` |
| --- | --- | --- |
| **`PD-01`** | `InMemoryStorage` (`memoryStorage.ts`) tidak pernah dipakai `Api*Provider`; kunci `sun89_auth_token` hanya dibaca sebagian modul (`apiOrderProvider`, `apiDocumentProvider`, `serviceStore`, `permissionStore`), sedangkan `apiFinanceProvider`/`useLiveSync` memakai `auth_token` saja. | `XREF-01` |
| **`PD-02`** | `LiveSyncManager` (`useLiveSync.tsx:97,266`) mendengarkan window event `"sun89_order_mutated"`, namun tidak satu pun file di `src/` yang memancarkannya. | `XREF-02` |
| **`PD-03`** | Komentar & tooltip `useLiveSync.tsx:6,512` menulis `8 dtk`, sedangkan `HEARTBEAT_INTERVAL_MS` bernilai **`45.000 ms` (45 detik)**. | `XREF-02` |
| **`PD-04`** | `computeCanonicalLabaRugi` (`labaRugiCanonical.ts:328`) menyaring `inv.payoutHistory` alih-alih `inv.riwayatPembayaran` (jatuh ke `inv.terbayar`); `recordPayment` tidak menyegarkan `/kas-kantor` langsung setelah pembayaran. | `XREF-06` |
| **`PD-05`** | `dbFinanceRepository.updateInvoice` (`L1095`) menulis `profit_final` non-proporsional (`recognizedRevenue - biayaSamsat`), sementara pembacaan menimpanya lewat `applyCanonicalCalculation()` proporsional. | `XREF-06` |
| **`PD-06`** | `/finance/invoices/:id/payments/:pid/verify` melewatkan pembaruan `orders.data_json`; `recordPayment` mengirim `"Idempotency-Key"` (tanpa `X-`). | `XREF-03`, `XREF-04` |
| **`PD-07`** | `orderService.ts:401` memakai `buildCanonicalOrderPayload` **6-field** alih-alih `hashCreateOrderPayload` **11-field** (`canonicalHasher.ts:162`), dan `reserveStmt` menyimpan kunci tanpa prefiks `CREATE_ORDER::` lebih dulu. | `XREF-05` |
| **`PD-08`** | `wilayahController` bypass `errorHandler.ts` dengan format datar `{ success: false, message }`; penolakan origin CORS melempar Error tanpa `statusCode` (`HTTP 500`). | `XREF-04`, `XREF-07` |
| **`PD-09`** | `orderStore` tidak mendaftarkan `setOrderAsyncCreator` sehingga `addContractDataAsync` selalu jatuh ke fallback; `FinanceRepository.subscribe` tidak memindah listener saat `setProvider`. | `30 §4` |

| ID (`53`) | Prioritas | Domain | Ringkasan Ketidaksesuaian Business Logic (`BL-DISC-01` s.d. `BL-DISC-30`) |
| --- | :---: | --- | --- |
| **`BL-DISC-01`** | <span class="badge badge-low">Low</span> | Order Approval | Backend hanya mengambil `{ stage, snapshotDocs }`; `notes`/`approvedBy`/`approvedByRole` klien dibuang. |
| **`BL-DISC-02`** | <span class="badge badge-low">Low</span> | Stage 8 → Finance | `advanceOrder` Stage 8 backend mengabaikan `finance_invoices`; `orderStore` menyetel `collectionStatus` secara lokal di UI. |
| **`BL-DISC-03`** | <span class="badge badge-low">Low</span> | Stage 5 Sync | `/verify-cost` menyinkronkan invoice atomik; `OrderTracking` `PUT` susulan dilucuti oleh `sanitizeUpdatesForPut`. |
| **`BL-DISC-04`** | <span class="badge badge-medium">Medium</span> | Buat Order | Backend abaikan `noInvoice`/snapshot klien; `BuatOrder` melewatkan `biayaLainnya` root (`0` DB vs custom breakdown); UI membuat state optimistik `ORD-`/`INV-`/`totalEstimasi=0`/`swdkllj=143k`. |
| **`BL-DISC-05`** | <span class="badge badge-medium">Medium</span> | Arsip & Koreksi | Repo `"Selesai (Arsip)"` vs `"Dokumen Telah Diterima"`; `"NOT_REQUIRED"` menjadi `"NOT_STARTED"` menahan Stage 4; `rollback`/`cancel`/`order-corrections` tanpa UI. |
| **`BL-DISC-06`** | <span class="badge badge-medium">Medium</span> | Koreksi Order | `reviewCorrection` mengizinkan `admin`, tetapi memanggil `voidInvoicePayment` (SVP-only) → selalu **`403`** pada order berpembayaran aktif (`SEC-15`). |
| **`BL-DISC-07`** | <span class="badge badge-medium">Medium</span> | Pembulatan Harga | `publicPricingEstimator` membulatkan total gabungan dan menaruh `roundingDelta` ke `totalBiayaSamsat`; `BuatOrder` hanya membulatkan templat; `calculateOrderCost` tidak membulatkan. |
| **`BL-DISC-08`** | <span class="badge badge-medium">Medium</span> | Item Tahunan | `publicPricingEstimator` memasukkan semua item `ADMIN` (`jr`, `stnk-hilang`, `cetak-skp`) & manual `nominalSwdkllj`; `BuatOrder` tahunan hanya `cetak-skp` & abaikan manual SWDKLLJ. |
| **`BL-DISC-09`** | <span class="badge badge-low">Low</span> | Fallback Tarif | `publicPricingEstimator` mematikan fallback lintas-Samsat, membuang item `Rp 0`, & dedup `rincianResmi`; UI memakai fallback kantor pertama & tanpa dedup. |
| **`BL-DISC-10`** | <span class="badge badge-low">Low</span> | Replikasi Tarif | DB `isCustomOffice` mengabaikan `biayaJasaR2`/`khusus*Enabled` & melewatkan `biayaLainnya` di `PRESERVE_EXISTING_CUSTOM`; `calculateOrderCost` abaikan `includesInTotal===false`. |
| **`BL-DISC-11`** | <span class="badge badge-medium">Medium</span> | Templat Estimasi | `DEFAULT_R2_MUTASI_AS_TEMPLATE` tidak mempunyai komponen `opsen-pkb`; Simulator memakai `template.biayaJasa` sedangkan `BuatOrder`/Publik menimpanya dengan `SERVICE_STANDARD_BASELINES`. |
| **`BL-DISC-12`** | <span class="badge badge-low">Low</span> | Dual Baseline | `SERVICE_STANDARD_BASELINES` (R4+R2) vs `SERVICE_CANONICAL_BASELINES` (R4 saja); `seed.ts` masih mengisi tabel legacy `biaya_layanan` (`0.66`). |
| **`BL-DISC-13`** | <span class="badge badge-medium">Medium</span> | Sanity Check Harga | `validateOrderPricingSanity` hanya memberi peringatan non-blocking untuk `MIN_OFFICE_FEE = 20_000` dan `totalBiaya < pkb * 0.9`; hanya `<= 0`/negatif yang diblokir. |
| **`BL-DISC-14`** | <span class="badge badge-low">Low</span> | Promo & Mode | `kodePromo` dan `antarJemputMode` murni metadata teks tanpa pengurangan/perhitungan nominal. |
| **`BL-DISC-15`** | <span class="badge badge-high">High</span> | Verifikasi Bayar | `/orders/:orderNo/verify-payment` memperbarui 4 tabel; `/finance/invoices/:id/payments/:pid/verify` melewatkan kolom SQL `finance_invoices` & `orders.data_json.payment`. |
| **`BL-DISC-16`** | <span class="badge badge-medium">Medium</span> | Stage 4 Samsat | `POST /samsat/subprogress` hanya menyimpan status/kendala dan membuang perubahan `actualOrderPrice`/`nominal` (wajib lewat `PUT /orders/:orderNo`). |
| **`BL-DISC-17`** | <span class="badge badge-medium">Medium</span> | Laba Rugi UI | `labaRugiCanonical.ts` membaca `inv.payoutHistory` bukannya `riwayatPembayaran`; `financeStore.recomputeLabaRugi` menghilangkan `this.kasKantor`. |
| **`BL-DISC-18`** | <span class="badge badge-high">High</span> | Profit Divergence | Server menahan profit `0` pada `HOLD_ANOMALY` (`S > T`) & `HOLD_COST_PENDING`; `deriveProfitFromInvoices` / `financeStore` / UI menampilkan selisih negatif atau profit prematur. |
| **`BL-DISC-19`** | <span class="badge badge-medium">Medium</span> | Pernyataan PnL | `LabaRugiStatementView` memakai `Math.max` terhadap faktur periodik mentah pada baris Penjualan; `getBelumBayarList` memakai fallback penjumlahan manual. |
| **`BL-DISC-20`** | <span class="badge badge-medium">Medium</span> | Void & Kas Repo | `voidInvoicePayment` memakai *fallback nominal* di `orders.data_json.paymentRecords`; `dbFinanceRepository.deleteKasKantor` tidak mengulang hitung saldo. |
| **`BL-DISC-21`** | <span class="badge badge-medium">Medium</span> | Audit & Modal Awal | Tidak ada tabel `deletion_ledger` (memakai `audit_logs` + `idempotency_keys`); `updateKasKantor` membiarkan `finance` menyunting baris `MODAL_AWAL` (`id === 1`). |
| **`BL-DISC-22`** | <span class="badge badge-medium">Medium</span> | Idempotensi Order | Pra-tx menulis kunci tanpa prefiks `IN_PROGRESS`, konflik melempar `422` (vs `409`), hash 6 vs 11 field, & polling `Atomics.wait` gagal cocok prefiks/skip `user_id`. |
| **`BL-DISC-23`** | <span class="badge badge-medium">Medium</span> | Idempotensi & OCC | `idempotency_keys` tanpa `expires_at`/TTL; cashback skip `user_id` saat replay & pakai string hash mentah; `voidCashbackPayout` tidak mengecek/menaikkan `payoutVersion`. |
| **`BL-DISC-24`** | <span class="badge badge-medium">Medium</span> | Transaksi & Busy | Raw tx di `permanentErasureService` & `transactionResetService`; non-tx di `estimationService`, `deleteKasMessenger`, `clearArchivedOrders`; hanya `createOrder` memetakan `SQLITE_BUSY` -> `503`. |
| **`BL-DISC-25`** | <span class="badge badge-medium">Medium</span> | Sync & Wrapper | Dead listener `sun89_order_mutated`, tooltip `8 dtk` vs `45s`, fire-and-forget pada arsip/`resolveInvoice`/`updatePengeluaran` (memori lokal saja)/`pricingStore`. |
| **`BL-DISC-26`** | <span class="badge badge-medium">Medium</span> | Peta Kurir | Adapter kurir UI meng-hardcode 6 nama (`"budi"->"EMP-0004"`) + `emp-msg-001` & memblokir reassign nama lain, sedangkan backend query tabel `employees` dinamis. |
| **`BL-DISC-27`** | <span class="badge badge-high">High</span> | Status Bayar Kurir | Ekspresi `order.payment?.totalBayar \|\| tagihan` di adapter Frontend salah nama properti & fallback ke `tagihan`, membuat order belum bayar terlihat `Lunas` (vs backend `terbayar=0`). |
| **`BL-DISC-28`** | <span class="badge badge-medium">Medium</span> | Riwayat & Pool | Adapter UI berbeda jangkauan Step riwayat/pool (Step 8 vs 3–8, Step 1–7 vs 2/4/7) dan menimpa seluruh slot saat `reassign` tanpa mereset `taskAcceptance`. |
| **`BL-DISC-29`** | <span class="badge badge-medium">Medium</span> | Adapter & Takeover | 7 aksi adapter memanggil `orderStore.updateOrder` membawa `note` (`403` backend); `completeSamsatProcess` menimpa `samsatMessenger` untuk admin meski `takeover: false`. |
| **`BL-DISC-30`** | <span class="badge badge-low">Low</span> | Master & Reset PW | `serviceStore` menyimpan ID mati `svc-blokir-stnk`, custom `svc-lainnya`, tanpa `requirements_version`; `paymentMethodStore` tanpa `sun89_auth_token`; fallback sandi reset `"01011990"` vs `"admin123"`. |

## 19.3 Inkonsistensi Antar-Dokumen (`XDOC-01`–`16`) & Klaster Silang (`XREF-01`–`14`)

1. **Enam Belas Temuan Konsistensi Dokumen (`XDOC-01`–`16`, `65`):** Phase I menyelaraskan konflik penulisan di korpus `01`–`62`, terutama: **`XDOC-01`** (hitungan otoritatif backend: `17` file route / `18` router / `20` mounts / `17` controller / `21` service / `17` repo), **`XDOC-02`** (Domain 6 berisi `11` tabel → total tetap `43` tabel), **`XDOC-03`** (hitungan kanonik API `183 + 22 = 205`), **`XDOC-04`** (4 tabel dikonfirmasi tidak aktif runtime), **`XDOC-05`**–**`XDOC-06`** (rute `samsat-offices` terbelah & seed `SAMSAT_OFFICES_514`), **`XDOC-07` [High]** (konflik `docs/deployment.md` lama `/var/www/` & Node `>=20.18` vs `deploy/` aktual `/opt/admin-sun89` & Node `>=22`), **`XDOC-08` [High]** (bentrok domain `sun89birojasa.com` vs `admin.birojasa.com` & CORS `allowedHeaders`), **`XDOC-09`**–**`XDOC-16`** (batas upload `5M`/`10M`/`50M`, standar label peran `"administrator (SVP)"`, indeks aturan internal, duplikasi ID lintas-fase, *zero-outlink* 44 dokumen leaf, klaim keliru runbook WAL flush, JSDoc rate limiter `600` vs `3000`, & rujukan `deletion_ledger`/`PUT pengeluaran`).
2. **Empat Belas Klaster Akar Masalah (`XREF-01`–`14`, `66`):** Setiap cacat berulang lintas fase disatukan oleh indeks keterlacakan: **`XREF-01`** (kunci token `auth_token` vs `sun89_auth_token`), **`XREF-02`** (`LiveSyncManager` 45s vs 8s + dead event), **`XREF-03`** (verifikasi bayar ganda `BL-DISC-15` + `API-DISC-05` + `PD-06`), **`XREF-04`** (CORS `Idempotency-Key`/`X-Expected-Version` + HTTP 500), **`XREF-05`** (`CREATE_ORDER` hash 6 vs 11 field & TTL `idempotency_keys`), **`XREF-06`** (Laba Rugi & `HOLD_ANOMALY` `BL-DISC-17..19`), **`XREF-07`** (`wilayahController` bypass error), **`XREF-08`** (`MulterError` `500` & batas 5/10/50 MB), **`XREF-09`** (`NODE_ENV` coercion & `TRUST_PROXY`), **`XREF-10`** (adapter kurir hardcoded & `totalBayar || tagihan`), **`XREF-11`** (RBAC `requirePermission`, rollback `SEC-01`, `admin` `403` koreksi, mass-assignment `SEC-06`), **`XREF-12`** (`extractCustomerAuth` & revokasi JWT), **`XREF-13`** (tiket dokumen memori + `file_deletion_jobs`), dan **`XREF-14`** (SMTP stub & UI kosmetik).

---

# Bab 20: Unknowns & Verification Boundaries {#ch-20}

<div class="source-trace">Sumber Primer: 67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md</div>

Korpus dokumentasi secara disiplin memelihara **`44` entri ketidakpastian** (**`UNK-REG-01` s.d. `UNK-REG-32`** ditambah **`INFRA-UNK-01` s.d. `INFRA-UNK-12`** pada §17.2) agar keterbatasan inspeksi statis tidak pernah disamarkan sebagai asumsi fakta:

| Kelas Epistemik (`67`) | ID & Ringkasan Hal yang Belum Dapat Diverifikasi Secara Statis |
| --- | --- |
| ***Unknown — Repo Lacks Evidence*** *(Bukti di luar repositori)* | **`UNK-REG-01`:** Apakah ada skrip eksternal pemancar event `"sun89_order_mutated"`. **`UNK-REG-11`:** Implementasi aktual *Customer Web Portal* konsumen `/api/v1/public/*`. **`UNK-REG-12`:** Keberadaan klien eksternal pemakai `openapi.yaml` usang. **`UNK-REG-20`:** Apakah endpoint backend-only (`/order-corrections/*`, `/laba-rugi`, `/wilayah/*`, `/payments/:pid/verify`) dipanggil alat/CLI eksternal. *(Lihat pula `INFRA-UNK-11` & `INFRA-UNK-12`.)* |
| ***Unknown — Scope Prohibited*** *(Data DB live, `.env`, atau host produksi terlarang)* | **`UNK-REG-05`:** Isi aktual tabel legacy/non-aktif (`internal_transfers`, `laba_rugi_snapshots`, `messenger_tasks`, `document_tickets`, `biaya_layanan`). **`UNK-REG-06`:** Status eksekusi CLI migrasi `11-12-001`, `11-15-001`, & `001_*.sql` di DB live. **`UNK-REG-07`:** Jumlah order historis tanpa snapshot, bayar `payment_method_id NULL`, & `HOLD_ANOMALY`. **`UNK-REG-08`:** Latensi nyata `SQLITE_BUSY` & `Atomics.wait` di bawah beban konkuren. **`UNK-REG-09`:** Keberadaan hash PBKDF2 legacy, role `"svp"`, duplikat `customer_id`, & isi `role_permissions` produksi. **`UNK-REG-14`:** Topologi *same-origin* vs *cross-origin* (penentu dampak CORS `API-DISC-01`). **`UNK-REG-16`:** Panjang/entropi `JWT_SECRET` & nilai `NODE_ENV` riil. **`UNK-REG-17`:** Header global CSP di proxy produksi. **`UNK-REG-19`:** Pengaruh flag staging & migrasi historis. **`UNK-REG-21`:** Riwayat eksekusi skrip rekonsiliasi ad-hoc di `scripts/`. **`UNK-REG-22`:** Apakah operator mengikuti `docs/` lama (`/var/www/`) atau `deploy/` (`/opt/admin-sun89`). **`UNK-REG-24`:** Prosedur pembersihan file yatim `UPLOAD_DIR` di produksi. **`UNK-REG-26`:** Provider remote `rclone` & biner host. *(Ditambah `INFRA-UNK-01` s.d. `10`.)* |
| ***Documented Not Runtime-Verified*** *(Tertulis di kode, belum diuji jalan)* | **`UNK-REG-02`:** Perilaku runtime `documentTicketService` (TTL `60s`, batas `30` *range request*, `5000` entri). **`UNK-REG-04`:** Resolusi fallback aset Vite `figma:asset/`. **`UNK-REG-15`:** Eksploitabilitas nyata 24 temuan `SEC-01`–`24`. **`UNK-REG-18`:** Hasil runtime 24 formula `EST`/`COGS`/`FIN` pada dataset nyata. **`UNK-REG-27`:** Perilaku runtime `heic2any`, `multer`, dan driver `node:sqlite`. |
| ***Confirmed Discrepancy / Inferred*** | **`UNK-REG-13`:** Ketiadaan mailer SMTP aktif (`DEP-DISC-09`) & avatar DiceBear. **`UNK-REG-23`:** Tidak adanya skrip restore CLI & pengujian dekripsi `verify-dr.ts` (`DEP-DISC-22`, `23`). **`UNK-REG-25`:** Ketergantungan internet keluar browser klien ke `api.dicebear.com` (inferred). |
| ***Known Limitation*** *(Batas metodologi & arsitektur)* | **`UNK-REG-03`:** Skalabilitas tunggal *in-memory `Map`* (`LiveSyncManager`, tiket, rate limiter). **`UNK-REG-10`:** Referensi tabel non-skema (`payroll_history`, `order_messenger_tasks`), absennya `CHECK(json_valid)` & kontrak `M1–M5` `DEFERRED`. **`UNK-REG-28` s.d. `UNK-REG-32`:** Batas inspeksi statis total tanpa tes runtime/E2E/build (`28`), larangan baca `.env`/DB/uploads (`29`), dokumen historis (`docs/`, `openapi.yaml`) tidak dipakai sebagai kebenaran primer (`30`), non-pentest/non-DAST (`31`), & potensi perubahan kode pasca-dokumentasi (`32`). |

---

# Bab 21: Technical Documentation Navigation & Governance {#ch-21}

<div class="source-trace">Sumber Primer: README.md, 64-TECHNICAL-DOCUMENTATION-COVERAGE-MAP.md, 68-CANONICAL-TECHNICAL-REFERENCE-MAP.md, 69-TECHNICAL-DOCUMENTATION-MAINTENANCE-GUIDELINE.md, 70-PHASE-I-TECHNICAL-CONSOLIDATION-REPORT.md</div>

## 21.1 Hierarki Dokumen & Peta Rujukan Kanonik 23 Domain (`68`)

| Tingkat Publikasi | Lokasi Artefak | Kapan Dokumen Ini Digunakan |
| --- | --- | --- |
| **1. Korpus Primer (*Source of Truth*)** | `docs/technical-documentation/01`–`70` & `README.md` | Kebutuhan kamus kolom lengkap (`555` kolom di `08`), spesifikasi payload 183 endpoint (`32`–`36`), kutipan baris kode eksak, & katalog audit per fase. |
| **2. Publikasi Lengkap 4 Jilid (Phase J)** | `docs/technical-documentation/publication/pdf/` *(524 hal.)* | Distribusi lengkap *printable* dari `01`–`70` termasuk seluruh 66 diagram Mermaid vektor. |
| **3. Technical Handbook (Buku Ini, Phase K)** | `docs/technical-documentation/publication/handbook/pdf/SUN89-Admin-Technical-Handbook-v1.0.pdf` | **Pegangan kerja utama** untuk orientasi arsitektur, alur bisnis, rumus, inventaris temuan/API/env ringkas, dan batas verifikasi dalam satu buku A4 terpadu. |

**Peta Navigasi Lengkap 23 Domain Teknis ke Dokumen Sumber (`68-CANONICAL-TECHNICAL-REFERENCE-MAP.md`):**

<!-- DIAGRAM: D-68-01 | Peta hubungan 23 domain teknis Admin SUN89 lintas dokumen sumber 01–70 untuk navigasi cepat lintas fase (Sumber: 68-CANONICAL-TECHNICAL-REFERENCE-MAP.md). -->

| Domain Teknis (`68`) | Dokumen Awal Direkomendasikan | Dokumen Pendukung Lintas-Fase (`01`–`70`) |
| --- | --- | --- |
| **1–4. Arsitektur & Basis Data** | `01`, `03`, `04`, `06` | `02`, `05`, `07`, `08`, `09`, `10`, `22`, `23`, `24`, `31`, `55`, `58` |
| **5–6. Order & Cross-Role Flow** | `47`, `12` | `13`–`18`, `19`, `25`, `34` |
| **7–9. API, Auth/RBAC & Security** | `31`, `40`, `41`, `39` | `13`, `28`, `32`–`37`, `42`, `43`, `44`, `45` |
| **10–14. Business Logic & Finance** | `46`, `48`, `49`, `50`, `52` | `14`–`17`, `25`–`28`, `34`–`36`, `53`, `54` |
| **15–17. Master Data, Dokumen & Tx** | `17`, `59`, `51` | `06`, `18`, `24`, `28`, `29`, `36`, `42`, `52`, `58` |
| **18–22. Deployment, DR & Proxy** | `55`, `56`, `58`, `59`, `60`, `61` | `06`, `10`, `39`, `40`, `43`, `51`, `57`, `62`, `63` |
| **23. Master Discrepancies & Unknowns** | `66`, `67` | `65`, `30`, `37`, `44`, `53`, `62` |

**Rute Baca Berbasis Peran (`68` §3):** Developer Backend/Full-Stack Baru (`01 → 06 → 24 → 32 → 46 → 51`); Security Auditor (`39 → 40 → 41 → 42 → 43 → 44 → 61`); DevOps/SRE (`55 → 56 → 57 → 58 → 60 → 62`); Engineering Lead Triage (`65 → 66 [klaster XREF] → 67`).

## 21.2 Protokol Pemeliharaan Dokumentasi (`69`)

Setiap perubahan *pull request* atau rilis di repositori `sun89-birojasa-be` wajib menyelaraskan dokumentasi terdampak:
1. **Skema SQLite / Migrasi baru:** Perbarui `08`, `07`, `09`, `10`, `58`, serta Bab 5 Handbook jika mengubah entitas inti.
2. **Endpoint / Validasi / Kontrak API:** Perbarui `32`, dokumen modul terkait (`33`–`36`), `37`, `42`, serta Bab 18 Handbook *(dan jangan mengandalkan `documentation/openapi.yaml` kecuali disinkronkan menyeluruh)*.
3. **Auth / RBAC / Remediasi `SEC-*` / `BL-DISC-*` / `DEP-DISC-*`:** Perbarui dokumen domainnya dan **tambahkan status resolusi + bukti commit/tes pada `66-MASTER-DISCREPANCY-REGISTRY.md` — jangan pernah menghapus ID asli agar keterlacakan audit historis tetap utuh**.
4. **Standar Diagram & Epistemik:** Pisahkan fakta statis berbaris-kode dari `[Inferred]` dan `Unknown`; semua label node Mermaid dengan karakter tanda baca khusus wajib dibungkus tanda kutip ganda `"..."` tanpa tag HTML.

<!-- PART_OPENER: APPENDIX — COMPACT TECHNICAL REFERENCE | Kamus ringkas terminologi kanonis dan status sistem, lembar contekan entitas/konstanta/formula kunci, serta daftar lengkap 71 dokumen korpus 01–70 dan kontrol versi handbook. -->

# Lampiran A: Terminologi Kanonis, Status Enum & Klasifikasi Pengenal {#app-a}

<div class="source-trace">Sumber Primer: 08-DATA-DICTIONARY.md, 14-ORDER-WORKFLOW.md, 41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md, 47–50, 66–67</div>

| Kelompok | Istilah / Nilai Kanonis Sistem | Makna Teknis & Padanan di Kode |
| --- | --- | --- |
| **Peran Internal (`4`)** | `administrator`, `admin`, `finance`, `messenger` | Dipetakan dari `jabatan` (`SVP`, `ADMIN`, `FINANCE`, `MESSENGER`/`KURIR`). Label `"svp"`/`"spv"` ditolak `normalizeCanonicalRole` (`canonicalIdentity.ts`). Standar penulisan dokumentasi: `"administrator (SVP)"`. |
| **Tahap Order (`1`–`8`)** | `1 Verifikasi`, `2 Penjadwalan`, `3 Verifikasi Dokumen`, `4 Proses Samsat`, `5 Verifikasi Ulang`, `6 Supervisi` *(SVP)*, `7 Pengantaran`, `8 Dokumen Telah Diterima` | `Datang Langsung` melompat langsung ke Stage 3. Status `is_archived`: `0` (aktif), `1` (`"Selesai (Arsip)"`), `2` (*purged* dari arsip). |
| **Status Pembayaran & Invoice** | `UNPAID`, `PARTIAL`, `PAID`, `OVERPAID`, `CANCELLED` | Di level baris `invoice_payments`: `MENUNGGU_VERIFIKASI`, `TERVERIFIKASI`, atau ditandai `is_void = 1`. |
| **Klasifikasi Biaya & Profit** | `UNCONFIGURED`, `PARTIAL_ESTIMATE`, `EXPLICIT_ZERO`, `DEFINITIVE`; kondisi `HOLD_ANOMALY` (`S > T`), `HOLD_COST_PENDING` | Ditentukan oleh `samsatCogs.ts` (`COGS-CLS-01`) dan `canonicalInvoiceCalculator.ts` (`FIN-INV-03`). |
| **Status Kurir & Revisi** | `taskAcceptance`: `PENDING`, `ACCEPTED`, `DECLINED`, `SUPERSEDED`; `order_cost_revisions`: `MENUNGGU_PERSETUJUAN`, `DISETUJUI`; `order_corrections`: `Diajukan`, `Disetujui`, `Ditolak` | Kebijakan **`BD-WF-01`** melarang kurir mengirim catatan teks bebas; kendala lapangan hanya via pilihan terstruktur `waitingReason` pada status `Pending` / `WAITING`. |
| **Prefiks Katalog (`66`, `67`)** | `PD-01..09` (Phase D, 9), `API-DISC-01..17` (E, 17), `SEC-01..24` (F, 24), `BL-DISC-01..30` (G, 30), `DEP-DISC-01..24` (H, 24), `XDOC-01..16` (I, 16), `XREF-01..14`, `UNK-REG-01..32`, `INFRA-UNK-01..12` | Total: **104** diskrepansi kode/sistem + **16** temuan konsistensi dokumen + **14** klaster lintas-fase + **44** entri *unknown/limitation*. |

---

# Lampiran B: Lembar Contekan Entitas, Tabel Non-Aktif & Konstanta Kunci {#app-b}

<div class="source-trace">Sumber Primer: 06-DATABASE-OVERVIEW.md, 20-PHASE-C-WORKFLOW-REPORT.md, 48–50, 56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md</div>

| Kategori Ringkas | Daftar Terverifikasi di Kode Sumber |
| --- | --- |
| **8 Layanan Kanonik (`CANONICAL_SERVICE_IDS`)** | `svc-perp-1th`, `svc-perp-5th`, `svc-mut-asal`, `svc-mut-antar`, `svc-balik-nama`, `svc-tarik-berkas`, `svc-duplikat-stnk`, `svc-lainnya` *(Frontend `serviceStore` masih menyimpan dead ID `svc-blokir-stnk`)*. |
| **Tabel Aktif Terpenting (`19`)** | `users`, `employees`, `role_permissions`, `customers`, `customer_accounts`, `vehicles`, `orders`, `order_status_history`, `order_cost_revisions`, `order_corrections`, `finance_invoices`, `invoice_payments`, `payment_methods`, `kas_kantor`, `kas_messenger`, `pengeluaran`, `messenger_reimbursements`, `documents`, `idempotency_keys`, `audit_logs`. |
| **Tabel DDL Non-Aktif di Runtime Utama (`8` + `3` non-DDL)** | `messenger_tasks`, `document_tickets` *(memori `Map`)*, `laba_rugi_snapshots`, `internal_transfers` *(`410 TRANSFERS_DISABLED`)*, plus 4 tabel tarif legacy (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`, `master_proses_samsat`). Referensi non-DDL/terhapus: `employee_accounts`, `payroll_history`, `order_messenger_tasks`. |
| **Konstanta Estimasi & Keuangan Utama** | `SWDKLLJ`: `143.000` (R4) / `35.000` (R2); `BBN/Mutasi` `205k/97k`; Denda `SWDKLLJ`: `100k/32k`; `Admin STNK`: `200k/100k`; `Admin TNKB`: `100k/60k`; `Cetak SKP`: `100k/50k`; Pembagi bulan denda: `12`, kelipatan `1.000`; `MIN_OFFICE_FEE = 20.000` *(warning saja)*; Karantina `FIN-PRF-01`: `INV-1026-080`, `ORD-1026-080`, `>= 5.000.000.000`. |
| **Kunci Penyimpanan Browser** | `localStorage`: `auth_token`, `sun89_auth_token`, `auth_user`, `sun89_sync_pulse`, `sun89_read_notification_ids`, `payout_intents`, `sun89_cashback_intent_${id}`; `BroadcastChannel`: `"sun89_order_sync"`; `navigator.locks`: `"sun89_payout_lock_${id}"`; Window events: `"sun89_auth_unauthorized"`, `"sun89_order_mutated"` *(mati)*. |

---

# Lampiran C: Daftar Lengkap 71 Berkas Korpus (`01`–`70`) & Kontrol Versi {#app-c}

<div class="source-trace">Sumber Primer: docs/technical-documentation/README.md, 64-TECHNICAL-DOCUMENTATION-COVERAGE-MAP.md, 68-CANONICAL-TECHNICAL-REFERENCE-MAP.md</div>

| Fase | Judul & Berkas Induk (`docs/technical-documentation/`) | Volume Phase J |
| --- | --- | --- |
| **Indeks** | `README.md` (Indeks utama, peta fase, & navigasi cepat) | Rujukan Umum |
| **Phase A** | `01-SYSTEM-ARCHITECTURE.md`, `02-TECHNICAL-INVENTORY.md`, `03-FRONTEND-ARCHITECTURE.md`, `04-BACKEND-ARCHITECTURE.md`, `05-PHASE-A-SYSTEM-MAPPING-REPORT.md` | Volume I (`Part I`) |
| **Phase B** | `06-DATABASE-OVERVIEW.md`, `07-ENTITY-RELATIONSHIP-DIAGRAM.md`, `08-DATA-DICTIONARY.md`, `09-JSON-AND-SEMISTRUCTURED-DATA.md`, `10-DATABASE-MIGRATIONS.md`, `11-PHASE-B-DATABASE-REPORT.md` | Volume I (`Part II`) |
| **Phase C** | `12-USER-FLOW-OVERVIEW.md`, `13-AUTHENTICATION-AND-APPLICATION-FLOW.md`, `14-ORDER-WORKFLOW.md`, `15-MESSENGER-WORKFLOW.md`, `16-FINANCE-WORKFLOW.md`, `17-MASTER-DATA-AND-ADMIN-WORKFLOW.md`, `18-DOCUMENT-NOTIFICATION-AND-AUDIT-WORKFLOW.md`, `19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md`, `20-PHASE-C-WORKFLOW-REPORT.md` | Volume I (`Part III`) |
| **Phase D** | `21-APPLICATION-DATA-FLOW-OVERVIEW.md`, `22-FRONTEND-DATA-FLOW.md`, `23-API-REQUEST-LIFECYCLE.md`, `24-BACKEND-DATA-FLOW.md`, `25-ORDER-DATA-FLOW.md`, `26-MESSENGER-DATA-FLOW.md`, `27-FINANCE-DATA-FLOW.md`, `28-MASTER-DATA-AUTH-DOCUMENT-DATA-FLOW.md`, `29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md`, `30-PHASE-D-DATA-FLOW-REPORT.md` | Volume I (`Part IV`) |
| **Phase E** | `31-API-DOCUMENTATION-OVERVIEW.md`, `32-API-ENDPOINT-INVENTORY.md`, `33-AUTH-AUTHORIZATION-MIDDLEWARE-API.md`, `34-ORDER-MESSENGER-API.md`, `35-FINANCE-API.md`, `36-MASTER-DATA-DOCUMENT-PUBLIC-API.md`, `37-API-ERRORS-CONTRACTS-DISCREPANCIES.md`, `38-PHASE-E-API-DOCUMENTATION-REPORT.md` | Volume I (`Part V`) |
| **Phase F** | `39-SECURITY-ARCHITECTURE-OVERVIEW.md`, `40-AUTHENTICATION-JWT-ARCHITECTURE.md`, `41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md`, `42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md`, `43-PUBLIC-API-SECURITY-BOUNDARY.md`, `44-SECURITY-FINDINGS-DISCREPANCIES.md`, `45-PHASE-F-SECURITY-AUDIT-REPORT.md` | Volume II (`Part I`) |
| **Phase G** | `46-BUSINESS-LOGIC-OVERVIEW.md`, `47-ORDER-LIFECYCLE-BUSINESS-RULES.md`, `48-PRICING-ESTIMATION-COST-CALCULATION.md`, `49-SAMSAT-COGS-COST-RECONCILIATION.md`, `50-FINANCE-BUSINESS-LOGIC.md`, `51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md`, `52-MASTER-DATA-MESSENGER-BUSINESS-RULES.md`, `53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md`, `54-PHASE-G-BUSINESS-LOGIC-REPORT.md` | Volume II (`Part II–III`) |
| **Phase H** | `55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md`, `56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md`, `57-BUILD-DEPLOYMENT-WORKFLOW.md`, `58-DATABASE-DEPLOYMENT-PERSISTENCE.md`, `59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md`, `60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md`, `61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md`, `62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md`, `63-PHASE-H-DEPLOYMENT-ENVIRONMENT-REPORT.md` | Volume III (`Part I–II`) |
| **Phase I** | `64-TECHNICAL-DOCUMENTATION-COVERAGE-MAP.md`, `65-CROSS-DOCUMENT-CONSISTENCY-AUDIT.md`, `66-MASTER-DISCREPANCY-REGISTRY.md`, `67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md`, `68-CANONICAL-TECHNICAL-REFERENCE-MAP.md`, `69-TECHNICAL-DOCUMENTATION-MAINTENANCE-GUIDELINE.md`, `70-PHASE-I-TECHNICAL-CONSOLIDATION-REPORT.md` | Volume III (`Part III–App. B`) |

**Tata Kelola & Versi Handbook:** Edisi perdana **`v1.0` (`2026-11-20`)** diturunkan langsung dari baseline statis Phase A–I (`01`–`70`). Perubahan klarifikasi terbatas pada korpus sumber atau penambahan indeks diarahkan ke revisi minor **`v1.x`**, sedangkan perubahan besar pasca-remediasi temuan `SEC-*`/`BL-DISC-*`/`DEP-DISC-*` atau pasca-verifikasi infrastruktur/runtime nyata mengharuskan penyusunan revisi mayor **`v2.0`**.
