# 03 — Arsitektur Frontend (*Frontend Architecture*)

> **Basis Bukti:** Disusun langsung dari inspeksi kode sumber pada `index.html`, `src/main.tsx`, `src/app/App.tsx`, `src/app/config/*`, `src/app/context/*`, `src/app/data/*`, `src/app/hooks/*`, `src/app/utils/*`, `src/data/*`, `src/domain/*`, dan `src/styles/*`.

---

## 1. Entry Point & Inisialisasi Aplikasi

1. **Host HTML & Bootstrapping DOM:**
   - [`index.html`](../../index.html) memuat titik masuk [`src/main.tsx`](../../src/main.tsx), yang mengimpor CSS global (`./styles/index.css`) dan me-mount pohon React di dalam `<BrowserRouter>` menuju komponen utama `App` (`src/app/App.tsx`).
2. **Pembungkus Tingkat Atas (`App`):**
   - `App` (`src/app/App.tsx:1185–1193`) membungkus `AppContent` di dalam `ErrorBoundary` dan `ThemeProvider` (`next-themes` / custom theme context di `src/app/components/ThemeProvider.tsx`).
3. **Inisialisasi Sesi & Verifikasi Token (`AppContent`):**
   - State awal autentikasi dibaca secara sinkron dari `localStorage` (`auth_token` dan `auth_user`) pada baris 107–157 agar *refresh* atau *deep-link* tidak menimbulkan kilasan pengalihan ke `/login`.
   - Pada *mount* terautentikasi, `useEffect` (baris 306–372) memanggil `fetch("${APP_CONFIG.apiBaseUrl}/auth/me", { headers: { Authorization: "Bearer ..." } })`.
   - Jika `401`, sesi dibersihkan dan pengguna diarahkan ke `/login` (juga mendengarkan event global `window` `'sun89_auth_unauthorized'`).
   - Jika valid, `initializeAuthorizedStores(resolvedRole)` dijalankan secara **fail-closed**: terlebih dahulu menunggu `permissionStore.initFromApi()` memuat matriks hak akses otoritatif dari server, baru kemudian menginisialisasi store sesuai hak akses masing-masing (`pricingStore`, `serviceStore`, `paymentMethodStore`, `estimationStore`, serta `orderStore`, `financeStore`, `auditLog`, dan `karyawanPenggunaAdapter` bila endpoint diizinkan).

---

## 2. Struktur Routing & Pemisahan Shell Berbasis Peran

*Routing* dikendalikan menggunakan `react-router` (`Routes`, `Route`, `Navigate`) pada `src/app/App.tsx:445–930` yang didukung konfigurasi pusat di [`src/app/config/routeConfig.ts`](../../src/app/config/routeConfig.ts) dan [`src/app/config/navigationConfig.ts`](../../src/app/config/navigationConfig.ts):

1. **Alur Belum Terautentikasi (`!isAuthenticated`):** Seluruh path selain `/login` diarahkan ke `/login` dengan menyimpan asal lokasi di `location.state.from`.
2. **Pemisahan Khusus Peran `messenger` (`userRole === 'messenger'`):**
   - Sebelum memasuki Desktop Shell, `AppContent` langsung mencegat peran `messenger` (`src/app/App.tsx:460–503`).
   - Rute `/settings` dirender dalam tampilan mandiri sederhana lengkap dengan tombol kembali ke `/messenger/workspace`.
   - Rute lainnya (termasuk `/messenger/dashboard` atau `/messenger/workspace`) merender komponen **`MessengerWorkspace`** dengan `initialTab` (`"dashboard"` atau `"daftar-tugas"`), tanpa sidebar admin desktop.
3. **Desktop / Admin Shell (`administrator`, `admin`, `finance`):**
   - Memiliki *Responsive Sidebar* (bisa diperluas/diciutkan di desktop; *drawer* modal animasi `motion/react` di layar kecil), *Header Bar* (`HeaderReloadButton`/`LiveSyncBadge`, `ThemeToggle`, `NotificationPopover`, tombol profil), bilah *Breadcrumb* dari `getRouteMeta(location.pathname)`, serta `<main>` yang dilindungi `ErrorBoundary` per path dan `Suspense` (`PageLoadingFallback`) untuk *lazy-loaded page chunks*.
   - **Otorisasi Rute Sisi Klien:** Sebelum merender `<Routes>`, `AppContent` mengecek `permissionStore.canViewPage(userRole, routeMeta.id)` dan menampilkan layar **Akses Ditolak** bila tidak diizinkan.
   - **Rute Dinamis & Redirect Kompatibilitas:**
     - `/finance/data-penjualan/:category` dan `/master-data/biaya-layanan/:service` memetakan *slug* kategori/layanan beserta alias lama melalui `DATA_PENJUALAN_CATEGORIES` dan `BIAYA_LAYANAN_SERVICES_MAP` (`routeConfig.ts`).
     - Rute lama `/finance/pengeluaran` dialihkan langsung ke `/finance/kas-kantor`, dan `/finance/tagihan` ke `/finance/belum-bayar`.

---

## 3. Organisasi Komponen UI (`src/app/components/`)

| Kelompok Komponen | Lokasi | Fungsi Utama |
|---|---|---|
| **UI Primitives** | `src/app/components/ui/` | Komponen dasar bergaya shadcn/Radix (`button`, `card`, `dialog`, `alert-dialog`, `table`, `select`, `tabs`, dll.). |
| **Shell, Auth & Utilitas** | `Auth.tsx`, `ThemeProvider.tsx`, `ErrorBoundary.tsx`, `NotFoundPage.tsx`, `Profile.tsx`, `Settings.tsx`, `NotificationPopover.tsx`, `NotificationHistory.tsx` | Autentikasi, tema, error boundary, profil, pengaturan notifikasi/sandi, dan log notifikasi. |
| **Order & Tracking** | `Dashboard.tsx`, `BuatOrder.tsx`, `OrderTracking.tsx`, `OrderHistory.tsx`, `OrderDocumentListSection.tsx`, `OrderHistoryDocumentDialog.tsx`, `MutasiCostFields.tsx`, `CostItemRevisionInfo.tsx`, `PlateNumberInput.tsx`, `DocumentPreviewModal.tsx` | Form buat order, tracking 8 tahap, manajemen dokumen order, kalkulator selisih/revisi biaya, dan arsip cetak. |
| **Messenger (Admin & Mobile)** | `MessengerTask.tsx`, `MessengerHistory.tsx`, `components/messenger/*` (`MessengerWorkspace.tsx`, `MessengerDashboardView.tsx`, `MessengerPoolTasksView.tsx`, `MessengerDeliveryPickupView.tsx`, `MessengerSamsatView.tsx`, `MessengerJemputHasilDetailView.tsx`, `MessengerReimbursementView.tsx`, dll.) | Monitoring/penugasan kurir dari admin serta 4 tab + dashboard workspace khusus ponsel kurir. |
| **Finance & Cetak Dokumen** | `Finance.tsx`, `FinanceContent.tsx`, `FinanceAddPage.tsx`, `FinanceDetailPage.tsx`, `DataPenjualan.tsx`, `FinanceDateFilter.tsx`, `FinancePaymentMethodSummary.tsx`, `InvoiceDialog.tsx`, `InvoiceA5Dialog.tsx`, `KwitansiA5Dialog.tsx`, `VoucherRefundDialog.tsx`, `DetailOrderPrintDialog.tsx`, serta `components/finance/*` (`AddKasKantorModal.tsx`, `AddKasMessengerModal.tsx`, `CashLedgerDetailPage.tsx`, `LabaRugiStatementView.tsx`, `ProfitReconciliationView.tsx`, dll.) | Seluruh 8 modul Finance, form 3-tab multi-draft Data Penjualan, drill-down kas/Laba Rugi, serta dialog pratinjau/cetak dokumen A4/A5. |
| **Master Data, Estimasi & Manajemen** | `MasterData.tsx`, `MasterDataContent.tsx`, `MasterLayanan.tsx`, `WilayahSamsatManager.tsx`, `MetodePembayaranMaster.tsx`, `BiayaLayanan.tsx`, `HargaDasarSamsat.tsx`, `ManajemenPengguna.tsx`, `AccessManagement.tsx`, `AuditLog.tsx`, `PermanentErasureDialog.tsx`, `components/estimation/*` | Pengelolaan layanan, 514+ wilayah & Samsat, metode pembayaran, tarif, kalkulator estimasi, karyawan/pengguna, RBAC, dan audit log. |
| **Tabel Generik** | `EnhancedTable.tsx`, `EnhancedTableWithDialogs.tsx` | Abstraksi tabel pencarian, filter, paginasi, dan dialog standar. |

---

## 4. State Management, Context & Pola Interaksi API (Temuan Faktual Hibrida)

Aplikasi **tidak menggunakan** pustaka state eksternal seperti Redux atau Zustand, melainkan kombinasi berikut:

1. **React Context (`NavigationGuardContext`):**
   - Berada di `src/app/context/NavigationGuardContext.tsx`, menyediakan pengaturan `customHeader` dan `navigationGuard` (`isDirty` + `onDiscard`) sehingga halaman formulir dapat memblokir perpindahan menu tanpa simpan lewat dialog konfirmasi global di `App.tsx`.
2. **Singleton Pub/Sub Stores & Hooks (`src/app/data/`):**
   - Setiap modul memiliki store singleton (*observer pattern* dengan `Set<() => void>` + hook React seperti `usePermissionStore`, `useServiceStore`, `useLiveSync`).
   - Terdapat pula adapter UI khusus (`dashboardAdapter.ts`, `karyawanPenggunaAdapter.ts`, `messengerTaskAdapter.ts`, `notificationAdapter.ts`) untuk mentransformasi dan menggabungkan data antar-store.
   - `orderStore.ts` mendaftarkan sinkronisasi dua arah dengan `financeStore.ts` (`onPaymentSync`, baris 118–120).
3. **Lapisan Akses API Hibrida (Ketidakseragaman Terverifikasi):**
   - **Pola Berlapis (`Store -> Repository -> ApiProvider -> fetch`):** Digunakan oleh domain utama seperti Order (`orderStore` → `orderRepository` → `apiOrderProvider`), Finance (`financeStore` → `financeRepository` → `apiFinanceProvider`), Pricing (`pricingStore` → `pricingRepository` → `apiPricingProvider`), Document (`documentRepository` → `apiDocumentProvider`), dan User (`userRepository` → `apiUserProvider`). `InMemoryStorage` (`src/data/storage/memoryStorage.ts`) disediakan sebagai driver penyimpanan memori terisolasi untuk pengujian atau mode tanpa jaringan.
   - **Akses `fetch()` Langsung di Store / Adapter / Komponen:** Inspeksi kode menunjukkan `estimationStore.ts`, `serviceStore.ts`, `paymentMethodStore.ts`, `notificationSettingsStore.ts`, `permissionStore.ts`, serta sebagian metode dalam `financeStore.ts`, `orderStore.ts`, `pricingStore.ts`, `karyawanPenggunaAdapter.ts`, `messengerTaskAdapter.ts`, dan `App.tsx` melakukan panggilan `fetch` / `fetchWithTimeout` langsung ke endpoint `/api/*` dengan header `Bearer` dari `localStorage`.
4. **LiveSync & Cross-Tab Synchronization (`src/app/utils/useLiveSync.tsx`):**
   - `LiveSyncManager` melakukan polling periodik (`HEARTBEAT_INTERVAL_MS = 45000ms`), penyegaran saat tab kembali fokus/terlihat (`MIN_FOCUS_SYNC_DELAY_MS = 10000ms`), refresh katalog master setiap `300000ms`, serta penyiaran sinyal mutasi antartab melalui `BroadcastChannel("sun89_order_sync")` dan fallback event `storage` (`"sun89_sync_pulse"`).
5. **Domain Logic di Frontend (`src/domain/`):**
   - Berisi kontrak tipe dan fungsi kalkulasi/resolusi murni (seperti `estimationEngine.ts`, `labaRugiCanonical.ts`, `dataPenjualanTotals.ts`, `pricingResolver.ts`, `mapsUrl.ts`, `costRevisions.ts`), yang sebagian juga diimpor langsung oleh backend Node.js.

---

## 5. Diagram Arsitektur Frontend

```mermaid
flowchart TB
    MAIN["src/main.tsx (BrowserRouter)"] --> ERR["ErrorBoundary & ThemeProvider"]
    ERR --> APP["src/app/App.tsx (AppContent + Auth Bootstrap)"]

    APP -->|"!isAuthenticated"| LOGIN["Auth.tsx (/login)"]
    APP -->|"role === messenger"| MSG_WS["MessengerWorkspace.tsx (/messenger/workspace, /dashboard, /settings)"]
    APP -->|"role in [administrator, admin, finance] + permissionStore.canViewPage"| SHELL["Desktop Shell (Sidebar, Header, LiveSyncBadge, Breadcrumb, NavigationGuardContext)"]

    SHELL -->|"React.lazy + Suspense"| PAGES["Lazy Page Modules (Dashboard, Order*, Finance*, MasterData*, Messenger*, Manajemen*, Settings, Profile, AuditLog, Notifikasi)"]

    PAGES --> ADAPTERS["UI Adapters & Hooks (dashboardAdapter, notificationAdapter, karyawanPenggunaAdapter, useActionFeedback)"]
    PAGES --> STORES["Singleton Pub/Sub Stores (permissionStore, orderStore, financeStore, pricingStore, serviceStore, paymentMethodStore, estimationStore, notificationSettingsStore)"]
    MSG_WS --> ADAPTERS
    MSG_WS --> STORES

    STORES <-->|"Polling 45s + Focus + BroadcastChannel"| SYNC["LiveSyncManager (useLiveSync.tsx)"]

    STORES -->|"Repository Pattern"| REPOS["src/data/repositories/* (order, finance, pricing, document, user)"]
    REPOS --> PROVIDERS["src/data/api/*Provider.ts"]
    PROVIDERS -->|"HTTP fetch + Bearer JWT"| API["/api/* (APP_CONFIG.apiBaseUrl)"]
    STORES -->|"Direct fetch() pada sebagian store"| API

    PAGES -.->|"Shared Pure Logic"| DOMAIN["src/domain/* (order, finance, estimation, pricing, document, messenger)"]
```

---

## 6. Keterbatasan & Observasi Arsitektur Frontend

1. **Ketidakkonsistenan Jalur Data (*Repository Bypass*):** Tidak semua store melewati `src/data/repositories/` dan `src/data/api/`; store seperti `serviceStore.ts`, `paymentMethodStore.ts`, `estimationStore.ts`, dan `notificationSettingsStore.ts` tidak memiliki file provider/repository dan memanggil `fetch()` langsung, sementara `orderStore`/`financeStore` menggabungkan keduanya.
2. **State Cache di Memori + `localStorage` Token:** Token JWT disimpan di `localStorage` (`auth_token`) beserta snapshot `auth_user`, sehingga keamanan terhadap XSS bergantung penuh pada sanitasi React dan header keamanan HTTP.
3. **Derivasi Notifikasi Operasional di Klien:** Lonceng notifikasi (`/notifikasi` dan `NotificationPopover.tsx`) disusun oleh `notificationAdapter.ts` dari order/invoice di memori klien daripada endpoint antrean notifikasi tersendiri di backend, berbeda dari halaman tab SMTP di backend `/api/notifications/*`.
4. **Ketergantungan Vite Asset Resolver Kustom:** `vite.config.ts` masih menyertakan plugin `figmaAssetResolver()` (`figma:asset/` → `src/assets`), namun direktori `src/assets` tidak terlihat pada struktur `src/` saat ini (aset logo tersimpan di `src/app/assets/logoSun89Base64.ts`).
