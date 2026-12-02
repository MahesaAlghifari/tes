# 13 — Alur Autentikasi, Sesi, Inisialisasi & Navigasi Aplikasi (*Authentication & Application Flow*)

> **Basis Bukti:** Inspeksi statis kode sumber Frontend (`src/app/App.tsx`, `src/app/components/Auth.tsx`, `src/app/components/Dashboard.tsx`, `src/app/components/NotFoundPage.tsx`, `src/app/data/permissionStore.ts`, `src/app/data/dashboardAdapter.ts`, `src/app/context/NavigationGuardContext.tsx`, `src/app/config/navigationConfig.ts`, `src/app/config/routeConfig.ts`, `src/app/utils/useLiveSync.tsx`, `src/data/api/apiUserProvider.ts`) dan Backend (`server/src/app.ts`, `server/src/server.ts`, `server/src/routes/authRoutes.ts`, `server/src/routes/publicRoutes.ts`, `server/src/controllers/authController.ts`, `server/src/controllers/publicController.ts`, `server/src/services/authService.ts`, `server/src/middleware/auth.ts`, `server/src/utils/crypto.ts`, `server/src/utils/canonicalIdentity.ts`, `server/src/middleware/rateLimiter.ts`).

---

## 1. Alur Autentikasi & Manajemen Sesi Internal (*Staff / Admin*)

### 1.1 Alur Login (`Auth.tsx` → `POST /api/auth/login`)

- **Trigger:** Pengguna mengunjungi aplikasi saat `!isAuthenticated` (seluruh rute diarahkan ke `/login`, `App.tsx:445–452`) lalu mengisi email dan kata sandi pada `Auth.tsx`.
- **Langkah Aktual:**
  1. `handleLogin(e)` di `Auth.tsx:45–175` mencegah *double submit* lewat guard `isLoading`, melakukan trim `email`, serta memvalidasi tidak kosong dan cocok regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`. *(Catatan: checkbox `#remember-me` di `Auth.tsx:338` bersifat visual/UI-only dan tidak terikat state atau handler).*
  2. Memanggil `userRepository.authenticateDetailed(cleanEmail, password)` → `ApiUserProvider.authenticateDetailed()` (`apiUserProvider.ts:245–360`) ke `POST ${baseUrl}/auth/login` dengan `AbortController` timeout **15.000 ms**.
  3. Di Backend (`authRoutes.ts:15`): melewati `loginRateLimiter` dan `validateLoginPayload` (`middleware/validation.ts:20–42`) menuju `authController.login` → `AuthService.login()` (`authService.ts:72–163`):
     - Mencari akun via `dbUserRepository.getByEmailWithCredentials(email.trim().toLowerCase())` (`401 INVALID_CREDENTIALS` jika tidak ada).
     - Memeriksa `userEntity.status === "Aktif"` (`403 ACCOUNT_INACTIVE` jika tidak aktif).
     - Memverifikasi kata sandi via `verifyPassword()` (`crypto.ts:34–71`, PBKDF2-SHA512 600k/100k atau legacy 1k iterasi + `timingSafeEqual`), dan melakukan *transparent rehash upgrade* jika `needsRehash === true` (`authService.ts:99–106`).
     - Menetapkan peran kanonikal *fail-closed* lewat `resolveCanonicalRoleFromUser(jabatan, role)` (`403 UNASSIGNED_ROLE` bila gagal).
     - **Khusus peran `messenger`:** Menjalankan `resolveAndVerifyMessengerEmployee(userEntity)` (`authService.ts:17–69, 115–122`) untuk memastikan terdapat `employee_id` valid (dengan fallback pencarian `employees.nama_lengkap` case-insensitive), baris ada di tabel `employees`, dan `status_karyawan` tidak bernilai `"NONAKTIF"`/`"Nonaktif"` (`403 MESSENGER_NO_EMPLOYEE_ID` | `EMPLOYEE_NOT_FOUND` | `EMPLOYEE_INACTIVE`).
     - Memperbarui `users.last_login_at`, membuat JWT HS256 berdurasi **24 jam** (`exp = iat + 86400`, `crypto.ts:104–117`), mencatat audit log `LOGIN` (`authService.ts:139–148`), dan me-reset counter `loginRateLimiter` pada IP pemanggil (`authController.ts:17–18`).
  4. Frontend `ApiUserProvider` menyimpan `auth_token` dan `auth_user` ke `localStorage`, lalu `AppContent.handleLogin()` (`App.tsx:383–421`):
     - Meningkatkan `initSessionGenerationRef.current` dan menyetel `skipBootAuthMeRef.current = true` agar `useEffect` mount tidak langsung memanggil `/api/auth/me` ulang.
     - Memanggil `permissionStore.hydrateSession(role, { notify: false, requireAuthoritativeSync: true })`.
     - Menjalankan `initializeAuthorizedStores(role)` secara asinkron.
     - Menavigasikan pengguna ke `(location.state as any)?.from?.pathname || (role === 'messenger' ? '/messenger/workspace' : '/dashboard')`.

### 1.2 Inisialisasi Sesi, Verifikasi Token & Penanganan Refresh (`App.tsx`)

- **Pembacaan Sinkron Saat Boot (`App.tsx:107–157`):**
  - State `isAuthenticated`, `userRole`, `userName`, `userId`, dan `employeeId` diinisialisasi langsung secara sinkron dari `localStorage.getItem("auth_token")` dan `"auth_user"` agar halaman terlindungi tidak berkedip ke `/login` saat browser di-refresh.
- **Validasi Mount `/api/auth/me` (`App.tsx:306–372`):**
  - Saat `isAuthenticated === true` (dan bukan tepat setelah login interaktif):
    1. Jika `auth_token` hilang → panggil `handleLogout()`.
    2. Menyetel `permissionStore.hydrateSession(userRole, { notify: false, requireAuthoritativeSync: true })` (non-SVP masuk ke status `"hydrating"` *fail-closed*).
    3. Memanggil `GET /api/auth/me` dengan header `Authorization: Bearer <token>`.
    4. Jika respons `401` → memanggil `handleLogout()`.
    5. Jika `res.ok` → menyinkronkan jika ada perubahan `role` dari server ke state & `localStorage.auth_user`, lalu memanggil `initializeAuthorizedStores(resolvedRole)`.
    6. Jika gagal secara jaringan (`.catch`), `orderStore.initFromApi()` hanya dipanggil apabila matriks otoritatif sudah pernah termuat (`hasInitializedFromApi() && !hasHydrationFailed()`).
- **Inisialisasi Store Bertahap & Fail-Closed (`initializeAuthorizedStores`, `App.tsx:244–303`):**
  1. Wajib menunggu `permissionStore.initFromApi()` (`GET /api/permissions`) terlebih dahulu.
  2. Memverifikasi `sessionGen` masih sama, token masih ada, dan `permissionStore` tidak gagal (`!hasHydrationFailed() && hasInitializedFromApi()`). Jika gagal, fungsi langsung berhenti (tidak memakai default permissions untuk non-SVP).
  3. Memuat katalog referensi (`pricingStore`, `serviceStore`, `paymentMethodStore`, `estimationStore`) dan memuat `orderStore`, `financeStore`, `auditLog`, serta `karyawanPenggunaAdapter` secara selektif hanya jika `permissionStore.canAccessApiEndpoint(...)` mengizinkan.

### 1.3 Validasi Token Real-Time di Backend & Ketiadaan Token Blacklist

- **Setiap Request API Terproteksi (`validateTokenAndUser` di `server/src/middleware/auth.ts:38–103`):**
  1. Memverifikasi tanda tangan HMAC-SHA256 (`HS256`) dan masa berlaku `exp` / `iat` via `verifyToken()` (`crypto.ts:119–157`).
  2. Mem-parsing `userId` (`usr-<id>`) dan **membaca ulang tabel `users` secara real-time (`dbUserRepository.getByIdWithCredentials`)**:
     - Jika baris akun tidak ada / terhapus → `401 REVOKED_IDENTITY`.
     - Jika `dbUser.status !== "Aktif"` → `401 ACCOUNT_INACTIVE`.
     - Peran kanonikal (`role`), `jabatan`, `nama`, dan `employeeId` di-override dari nilai terkini SQLite untuk mencegah JWT *role staleness*.
- **Logout & Kedaluwarsa Sesi (`App.tsx:375–381, 423–442`):**
  - Tidak ada endpoint `/api/auth/logout` maupun tabel token blacklist di backend; JWT tetap sah hingga `exp` (24 jam) kecuali akun dihapus atau dinonaktifkan di tabel `users`.
  - Di Frontend, `handleLogout()` menghapus `auth_token` & `auth_user`, membersihkan cache `permissionStore`, `orderStore`, `karyawanPenggunaAdapter`, dan `apiEmployeeProvider`, mereset state React, lalu mengarahkan ke `/login`.
  - `handleLogout()` juga terpanggil otomatis ketika mana saja API provider menerima HTTP `401` dan memicu event global `window` `'sun89_auth_unauthorized'`.

```mermaid
sequenceDiagram
    actor Staff
    participant UI as Auth.tsx / App.tsx
    participant Perm as permissionStore
    participant API as Express (/api/auth, /api/permissions)
    participant DB as SQLite (users, employees, role_permissions)

    Staff->>UI: Submit email & password
    UI->>API: POST /api/auth/login (rate-limited + validation)
    API->>DB: Cek user status='Aktif', verify PBKDF2-SHA512
    alt role === 'messenger'
        API->>DB: Wajib employee aktif di tabel employees
    end
    DB-->>API: Valid user + canonical role
    API-->>UI: JWT (24h) + user metadata
    UI->>Perm: hydrateSession(role, requireAuthoritativeSync=true)
    UI->>API: GET /api/permissions (Bearer JWT)
    Note over API,DB: validateTokenAndUser cek live users.status & role tiap request
    API->>DB: Query role_permissions
    API-->>Perm: Matrix RBAC otoritatif
    Perm-->>UI: Unlock authorized stores & routes
    alt role === 'messenger'
        UI-->>Staff: Redirect -> /messenger/workspace (MessengerWorkspace)
    else administrator / admin / finance
        UI-->>Staff: Redirect -> /dashboard (Desktop Shell)
    end
```

---

## 2. Alur Navigasi, Pemisahan Shell & Penjaga Formulir (*Navigation Flow*)

1. **Percabangan Utama pada `AppContent` (`App.tsx:444–936`):**
   - **Belum Login (`!isAuthenticated`):** Semua path selain `/login` redirect ke `/login` dengan menyimpan `state: { from: location }`.
   - **Sudah Login di `/login`:** Redirect ke `/messenger/workspace` (untuk `messenger`) atau `/dashboard` (untuk peran lain).
   - **Peran `messenger` (`userRole === "messenger"`):**
     - Tidak pernah memuat Desktop Shell maupun sidebar admin.
     - Path `/settings` membuka tampilan `SettingsPage` mandiri dengan tombol *"Kembali ke Workspace"*.
     - Path `/messenger/dashboard` membuka tab `"dashboard"`; path lain membuka `<MessengerWorkspace initialTab="daftar-tugas" />`.
   - **Peran Desktop (`administrator`, `admin`, `finance`):**
     - Redirect kompatibilitas: `/finance/pengeluaran` → `/finance/kas-kantor`, `/finance/tagihan` → `/finance/belum-bayar`.
     - Menu sidebar disaring oleh `permissionStore.getFilteredMenuItems(userRole, menuItems)`.
     - Halaman dicek dengan `permissionStore.canViewPage(userRole, routeMeta.id)`. Jika `false` dan bukan rute `unknown`, halaman menampilkan layar *"Akses Ditolak"* beserta tombol *"Kembali ke Dashboard"*.
     - Rute tidak terdaftar menampilkan `<NotFoundPage />` (404).
2. **Global Navigation Guard (`NavigationGuardContext.tsx`, `App.tsx:530–570, 939–969`):**
   - Halaman formulir (seperti `BuatOrder`, edit `DataPenjualan`) mendaftarkan `setNavigationGuard({ isDirty: true, onDiscard })`.
   - Saat user mengklik menu sidebar atau tombol kembali header (`__BACK__`) sementara `isDirty === true`, navigasi ditahan dan `AlertDialog` *"Tinggalkan Halaman?"* muncul. Hanya setelah user memilih *"Tinggalkan Halaman"*, `onDiscard()` dipanggil lalu rute berpindah.

---

## 3. Alur Dashboard & Pembaruan Data (*Dashboard & LiveSync*)

### 3.1 Dashboard Operasional (`Dashboard.tsx` & `dashboardAdapter.ts`)

- **Trigger Masuk:** Pengguna `administrator`, `admin`, atau `finance` membuka `/` atau `/dashboard`. *(Kurir memakai `MessengerDashboardView` tersendiri di `/messenger/dashboard`).*
- **Data yang Digabungkan Secara Reaktif:** `useOrderStore()` (`activeOrders`, `archivedOrders`), `useFinanceStore()` (`invoices`, `kasKantorList`, `profitList`), serta listener `auditLog`.
- **Komponen Alur Informasi di Dashboard:**
  1. **3 Kartu KPI Operasional (`Dashboard.tsx:109–134`):** *Berkas Aktif* (dengan filter `"hari" | "minggu" | "bulan" | "tahun"`), *Total Client* (nama pelanggan unik dari order aktif + arsip), dan *Task Pending* (`currentStep <= 2` tanpa kurir atau `messengerTaskStatus === "Pending"`). *(Catatan: `financialKPIs` dihitung di baris 58–61 namun tidak dirender dalam 3 kartu statistik ini).*
  2. **Grafik Tren Profit & Order 6 Bulan (`AreaChart`) & Distribusi Layanan (`PieChart`)**: dihitung dari `getMonthlyTrend()` dan `getServiceDistribution()`.
  3. **Kalender Pengingat Operasional (`getCalendarReminders`):** Mengagregasi item pengingat tagihan belum lunas, penjemputan (Stage 2/3), dan pengantaran (Stage 7/8). Memilih tanggal pada kalender menyaring daftar pengingat hari tersebut.
  4. **Aktivitas Terbaru (`getRecentActivities`):** Mengambil 5 entri teratas `auditLog`.

### 3.2 Sinkronisasi Realtime & Lintas-Tab (`LiveSyncManager` di `src/app/utils/useLiveSync.tsx`)

- **Mekanisme Pemicu (`LiveSyncManager`):**
  - **Heartbeat Periodik:** Interval **45.000 ms** (`HEARTBEAT_INTERVAL_MS`, `useLiveSync.tsx:42`) saat `document.visibilityState === "visible"`. *(Catatan ketidaksesuaian teks UI: tooltip `LiveSyncBadge` di baris 512 masih tertulis `"Auto-sync setiap 8 dtk"`).*
  - **Tab Focus / Visibility Change:** Memicu `sync({ silent: true })` bila jarak sinkronisasi terakhir > **10.000 ms** (`MIN_FOCUS_SYNC_DELAY_MS`).
  - **Online / Offline Browser Event:** Event `offline`/`online` memanggil `GET /api/health/live`; jika hidup, memulihkan status `"connected"` dan menyinkronkan data.
  - **Cross-Tab Sync:** Event lokal `window` `'sun89_order_mutated'` mengirim payload ke tab lain lewat `BroadcastChannel("sun89_order_sync")` dan fallback `localStorage` (`"sun89_sync_pulse"`) dengan throttle 300 ms.
- **Eksekusi `sync()`:**
  - Membatalkan sinkronisasi bila `auth_token` tidak ada atau `getSessionAuthStatus()` berada di status `"unauthenticated"`, `"hydrating"`, atau `"forbidden"`.
  - Mencegah tumpang tindih request via `inFlightSync`.
  - Mengecek `/api/health/live`; bila gagal, mengubah status ke `"offline"` dan mempertahankan cache lokal.
  - Menyegarkan hanya store yang diizinkan (`orderStore`, `financeRepository`, serta master `pricingStore`/`estimationStore`/`serviceStore` yang dibatasi minimal 5 menit sekali kecuali saat manual reload atau remote pulse).

---

## 4. Alur Autentikasi & Portal Pelanggan Publik (`/api/v1/public`)

Berbeda dari staf internal, pelanggan memakai namespace `/api/v1/public` (atau `/api/public`) yang dilindungi `publicGeneralRateLimiter` (`300 req / 15 menit / IP`):

1. **Akses Tanpa Login (Guest / Anonim):**
   - Membaca katalog aktif (`GET /services`, `/samsat`, `/wilayah`, `/payment-methods`, `/pricing`).
   - Membuat order baru via `POST /orders` (`publicOrderRateLimiter`, maksimal 12 berkas via `multer.memoryStorage()`).
   - Melacak order via `GET /orders/tracking?nopol=...` dan `GET /orders/:orderNo/tracking?nopol=...` (`publicTrackingRateLimiter` + `mapInternalStageToPublicWorkflow` yang memetakan 8 tahap internal menjadi **6 milestone publik** dan menyembunyikan langkah internal seperti Stage 5 *Verifikasi Ulang* serta Stage 6 *Supervisi* sampai siap pengantaran).
2. **Registrasi & Login Akun Portal (`customer_accounts`):**
   - `POST /auth/register` (`loginRateLimiter`): memvalidasi nama, email, no. HP (`08...`), sandi >= 6 karakter, mencegah email ganda (`409`), menghubungkan/membuat data di `customers`, menautkan order lama berdasarkan nomor HP, dan menerbitkan JWT (`role: "customer"`).
   - `POST /auth/login` (`loginRateLimiter`): memverifikasi `status_akun === "AKTIF"` dan sandi di `customer_accounts`, memperbarui `last_login_at`, dan mengembalikan JWT `role: "customer"`. *(Catatan: berbeda dengan staf internal, `loginPublicCustomer` tidak memanggil reset rate limiter setelah login berhasil).*
   - Endpoint terproteksi pelanggan (`/customer/me`, `/customer/password`, `/customer/vehicles`, `/customer/orders`) divalidasi oleh `extractCustomerAuth()` yang memeriksa JWT dan `payload.role === "customer"`. *(Catatan: `extractCustomerAuth` tidak melakukan query ulang `status_akun` pada middleware, meskipun kueri profil membaca tabel `customer_accounts`).*

---

## 5. Exception Flows & Ketidaksesuaian Autentikasi / Sesi

| Kondisi Exception / Error | Kode & Sumber | Penanganan Sistem | Confidence |
|---|---|---|---|
| Password salah / email tidak terdaftar | `401 INVALID_CREDENTIALS` (`authService.ts:84`) | UI `Auth.tsx` menampilkan pesan error & dialog modal; IP tercatat pada `loginRateLimiter`. | **Confirmed** |
| Akun nonaktif / terhapus saat sesi aktif | `401 ACCOUNT_INACTIVE` / `REVOKED_IDENTITY` (`auth.ts:54–70`) | Request ditolak; API provider memicu event `'sun89_auth_unauthorized'` → `handleLogout()` otomatis. | **Confirmed** |
| Kurir login tanpa `employee_id` valid / karyawan nonaktif | `403 MESSENGER_NO_EMPLOYEE_ID` / `EMPLOYEE_INACTIVE` (`authService.ts:17–69`) | Login ditolak di backend sebelum token diterbitkan. | **Confirmed** |
| Terlalu banyak percobaan login | `429 TOO_MANY_REQUESTS` (`rateLimiter.ts`) | Mengembalikan header `Retry-After`; `loginRateLimiter` tetap aktif bahkan pada mode test. | **Confirmed** |
| Gagal memuat `/api/permissions` saat inisialisasi non-SVP | `hasHydrationFailedState = true` (`permissionStore.ts:598–608`) | Non-SVP dikunci *fail-closed* (tidak memakai matrix default lokal); `App.tsx:261` menghentikan boot store dan menampilkan layar akses ditolak / banner retry. | **Confirmed** |
| Role `admin` / `finance` membuka halaman tanpa hak `view` | `isAllowed === false` (`App.tsx:853–870`) | Halaman diblokir di UI (*Akses Ditolak*) sambil tetap memblokir API via `requirePermission` / `requireRoles` di backend. | **Confirmed** |
| Perpindahan rute saat formulir `isDirty` | `navigationGuard.isDirty === true` (`App.tsx:531, 664`) | Dialog konfirmasi *"Tinggalkan Halaman?"* menahan perpindahan hingga pengguna konfirmasi buang perubahan. | **Confirmed** |
| Drift Default Permission vs Backend (`permissionStore.ts` vs `defaultPermissions.ts`) | Frontend `admin.settings.manage: true`, `messenger.master-metode-pembayaran: view/manage true` vs Backend `false` | Setelah `initFromApi()` sukses, nilai server menimpa matriks non-SVP; namun drift memengaruhi perilaku sebelum sinkronisasi atau pembacaan fallback `DEFAULT_PERMISSIONS`. | **Confirmed** |

---

## 6. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh titik masuk, validasi token per-request, mekanisme RBAC *fail-closed*, *navigation guard*, `LiveSyncManager`, Dashboard, dan API portal pelanggan publik dapat ditelusuri baris per baris di kode sumber.
- **Keterbatasan Teridentifikasi:** Halaman UI Portal Pelanggan Eksternal (frontend publik terpisah, bila ada di repositori lain) tidak berada di folder `src/` repositori ini; yang terkonfirmasi di repositori ini adalah **API Backend Portal Pelanggan** (`publicRoutes.ts` & `publicController.ts`).
