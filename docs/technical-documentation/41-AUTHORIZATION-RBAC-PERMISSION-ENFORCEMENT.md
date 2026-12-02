# 41 — Arsitektur Otorisasi, RBAC & Penegakan Izin (*Authorization, RBAC & Permission Enforcement*)

> **Basis Bukti:** Inspeksi statis [`server/src/utils/canonicalIdentity.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/canonicalIdentity.ts), [`server/src/middleware/auth.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/auth.ts), [`server/src/validators/permissionValidator.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/validators/permissionValidator.ts), [`server/src/controllers/permissionController.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/controllers/permissionController.ts), [`server/src/repositories/dbPermissionRepository.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbPermissionRepository.ts), [`server/src/config/defaultPermissions.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/config/defaultPermissions.ts), `userService.ts`, `employeeService.ts`, `permanentErasureService.ts`, `dbUserRepository.ts`, `dbEmployeeRepository.ts`, serta [`src/app/data/permissionStore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/permissionStore.ts) dan [`src/app/App.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/App.tsx).

---

## 1. Arsitektur Peran, Alias & Normalisasi (*Role Architecture*)

### 1.1 Peran Kanonik vs Alias (`canonicalIdentity.ts`)
- **4 Peran Kanonik (`CANONICAL_ROLES`, `L15`):** `"administrator"`, `"admin"`, `"finance"`, `"messenger"`. *(Untuk API publik, terdapat peran terpisah `"customer"` di luar `CANONICAL_ROLES`).*
- **Pemetaan Jabatan -> Peran (`JABATAN_TO_CANONICAL_ROLE`, `L60–66`):** `SVP -> "administrator"`, `ADMIN -> "admin"`, `FINANCE -> "finance"`, `MESSENGER -> "messenger"`, `KURIR -> "messenger"`.
- **Aturan Normalisasi:**
  - `normalizeCanonicalRole(role)` (`L129–140`) menerima `"administrator"`, `"admin"`, `"finance"`, `"messenger"`, serta `"kurir"` (dipetakan ke `"messenger"`), dan **secara eksplisit mengembalikan `null`** untuk `"svp"`, `"spv"`, `"supervisor"`, atau nilai asing.
  - `resolveCanonicalRoleFromUser(jabatan, storedRole)` (`L163–188`) bersifat **fail-closed**: jika `jabatan` tidak dikenal di `JABATAN_TO_CANONICAL_ROLE` maka mengembalikan `null`. Jika `jabatan` dan `storedRole` sama-sama ada, keduanya wajib konsisten (kecuali transisi warisan `SVP` + `"svp"` dan `MESSENGER`/`KURIR` + `"kurir"`).
  - `isCanonicalAdministrator(user)` (`L194–197`) hanya menguji `normalizeCanonicalRole(user.role) === "administrator"`.

### 1.2 Desinkronisasi `role` & `jabatan` di Database (`schema.ts`, `dbEmployeeRepository.ts`, `dbUserRepository.ts`)
- Tabel `users` (`schema.ts:278–292`) dan `employees` (`L256–272`) **tidak** memiliki SQL `CHECK` constraint pada kolom `role` maupun `jabatan`.
- **Temuan Kritis — Desinkronisasi Saat Edit Karyawan (`dbEmployeeRepository.ts:227–242`):** Saat profil karyawan diubah via `PUT /api/employees/:id`, repositori menyalin `nama`, `jabatan`, dan `avatar_url` ke baris `users WHERE employee_id = ?`, **tetapi tidak memperbarui `users.role`**. Selain itu `employeeService.updateEmployee` tidak membatasi nilai `jabatan` ke daftar kanonik. Mengubah `jabatan` karyawan (mis. `ADMIN` -> `FINANCE`) membuat `users.jabatan` dan `users.role` bertentangan, sehingga akun langsung terkunci (`401 UNAUTHENTICATED` / `403 UNASSIGNED_ROLE`) saat diperiksa `resolveCanonicalRoleFromUser`.
- **Typo `"CLILEN"` & Mass-Assignment di Users (`validation.ts:690`, `dbUserRepository.ts:308–327`):** `validateUserMutationPayload` menetapkan `validJabatan = ["ADMIN", "FINANCE", "SVP", "MESSENGER", "CLILEN"]`. Nilai `"CLILEN"` tidak terdaftar di `JABATAN_TO_CANONICAL_ROLE`, memicu `500` saat `POST /api/users` atau penguncian akun saat `PUT /api/users/:id`. Selain itu `userService.updateUser` menyebarkan `...updates` langsung dari `req.body` dan `dbUserRepository.updateUser` menormalisasi `role` tanpa memverifikasi kesesuaiannya dengan `jabatan`.

---

## 2. Arsitektur Izin Granular (`role_permissions`, Modul & Stage)

### 2.1 Sumber & Struktur Matriks Izin
- Tabel SQLite **`role_permissions`** (`schema.ts:757–762`) menyimpan JSON izin per peran untuk `"admin"`, `"finance"`, `"messenger"` (`seed.ts:329–342`), serta melacak `version`, `updated_at`, dan `updated_by`.
- Terdapat **34 kunci modul kanonik** (`CANONICAL_MODULE_KEYS`, `permissionValidator.ts:16–57`) dan **8 kunci Stage** (`CANONICAL_STAGE_KEYS`, `L59–68`: `stage1_verifikasi` s.d. `stage8_selesai`).
- **SVP (`administrator`) Selalu Statis/Bypass:** `dbPermissionRepository.getAll()` (`L156–178`) dan `getByRole()` (`L215–233`) selalu mengembalikan `CANONICAL_PERMISSIONS.administrator` yang *immutable* di kode, bukan dari tabel `role_permissions`.

### 2.2 Alur Resolusi & Penegakan Otorisasi (*Authorization Resolution Flow*)

```mermaid
flowchart TB
    REQ["Request API Terautentikasi (req.user terisi dari DB)"] --> ADMB{"req.user.role === administrator?"}
    ADMB -- Ya --> ALLOW["LOLOS BYPASS (requireRoles, requirePermission, requireStageAuthority)"]
    ADMB -- "Tidak (admin/finance/messenger)" --> CHK_MW{"Jenis Middleware Route?"}
    CHK_MW -- "requireRoles" --> RCHK{"allowedRoles includes role?"}
    RCHK -- Tidak --> D403["403 FORBIDDEN"]
    RCHK -- Ya --> NEXT["Lanjut ke Layer Berikutnya"]
    CHK_MW -- "requirePermission" --> PLOAD["dbPermissionRepository.getByRole(role)"]
    PLOAD -- Null --> D403
    PLOAD -- Ada --> FALL["Cek modules[mod] (fallback cashback-pending/belum-bayar -> tagihan; profit-pending -> profit hanya jika undefined)"]
    FALL --> ACT{"action === manage?"}
    ACT -- Ya --> MFLAG{"modPerm.manage === true?"}
    ACT -- Tidak --> VFLAG{"modPerm.view === true || manage === true?"}
    MFLAG -- Tidak --> D403
    VFLAG -- Tidak --> D403
    MFLAG -- Ya --> NEXT
    VFLAG -- Ya --> NEXT
    CHK_MW -- "requireStageAuthority" --> STG["Cek blokir messenger/finance -> order-tracking|order-menu manage -> Stage 6 barrier & targetStep"]
```

### 2.3 Alur Penegakan RBAC & Pembaruan Matriks (`PUT /api/permissions/:role`)

```mermaid
flowchart LR
    SVP["SVP di AccessManagement.tsx"] --> PUT["PUT /api/permissions/:role (admin | finance)"]
    PUT --> MW["requireAuth -> requireRoles('administrator')"]
    MW --> VAL["validatePermissionPayload: Allowlist 34 modul & 8 stage; Blokir access-management.manage=true; Blokir stage6_supervisi=true; Tolak messenger (400) & svp/administrator (403)"]
    VAL --> OCC{"expectedVersion & lastUpdatedAt cocok?"}
    OCC -- Tidak --> C409["409 CONCURRENCY_CONFLICT"]
    OCC -- Ya --> TX["runInTransaction: Simpan role_permissions + version + 1 + audit log"]
    TX --> SYNC["permissionStore.initFromApi() menyinkronkan semua UI lewat LiveSync / refresh"]
```

- **Kontradiksi Ruang Lingkup Validator vs Repository:** `permissionValidator.ts` (`L70, 113–124`) membatasi `EDITABLE_ROLES = ["admin", "finance"]` dan menolak `"messenger"` (`400`), padahal `dbPermissionRepository.ts` (`L306, 418`) masih mencantumkan `"messenger"` dan `defaultPermissions` memiliki profil messenger.

---

## 3. Penegakan per Lapisan & Mekanisme Khusus

### 3.1 *Fail-Closed* vs *Fail-Open* Behavior
| Komponen / Kondisi | Perilaku | Klasifikasi & Sumber |
|---|---|---|
| `requireAuth`, `requirePermission`, `requireStageAuthority` saat DB `role_permissions` tidak ada atau flag non-boolean | Menolak dengan `401`/`403` dan mengubah flag non-boolean menjadi `false` | **Confirmed Fail-Closed** (`auth.ts:530–562`, `dbPermissionRepository.ts:48–149`) |
| `permissionStore.initFromApi()` gagal saat boot browser (non-SVP) | Menghapus matriks `admin`, `finance`, `messenger` ke `modules: {}`, `stages: false` (`applyFailClosedNonSvpMatrix`) | **Confirmed Fail-Closed** (`permissionStore.ts:600–603, 670–674`) |
| `permissionStore` ketika `role === "administrator"` dan `/api/permissions` gagal | `getSessionAuthStatus()` menjadi `"forbidden"`, **tetapi** `canViewPage`/`canManageModule` mengembalikan `true` | **Mixed / Inconsistent** (`permissionStore.ts:397, 769`) |
| `ManajemenPengguna.tsx` (`isAdministrator`), `FinanceContent.tsx`, `MessengerTask.tsx`, `OrderHistory.tsx` saat `localStorage.auth_user` hilang/rusak | Melakukan *fallback* ke `"admin"` atau `return true` | **Confirmed Fail-Open di UI** (`ManajemenPengguna.tsx:146–155`, `FinanceContent.tsx:1178–1191`) |
| `permissionStore` di Node/SSR (`typeof window === "undefined"`) | `getSessionAuthStatus()` return `"authenticated"`, `canAccessApiEndpoint()` return `true` | **Fail-Open di Non-Browser** (`permissionStore.ts:780–800`) |

### 3.2 *Stage Authority*, *Self-Access*, & Proteksi Eskalasi
- **`requireStageAuthority` (`auth.ts:237–428`):**
  - Menolak keras peran `messenger` (`L260`) dan `finance` (`L270`) — kontradiksi dengan `stage1_verifikasi: true` milik `finance` di `defaultPermissions.ts:215`.
  - Mewajibkan `(modules["order-tracking"] || modules["order-menu"])?.manage === true` (`L290`). Karena operator `||` pada objek `{ view: false, manage: false }` tetap bernilai *truthy* di JS jika objeknya ada... *(koreksi tepat sesuai kode `auth.ts:290`: `const mod = perms.modules?.["order-tracking"] || perms.modules?.["order-menu"];`, yang artinya bila `"order-tracking"` ada meskipun `manage: false`, `mod` merujuk ke `"order-tracking"` sehingga gagal — namun di `OrderTracking` & store beberapa izin memakai key ganda; selain itu apabila `currentKey` bernilai `null` pada `L386`, pemeriksaan izin tahap saat ini dilewati)*.
  - **Celah Bypass Stage 6 pada Rollback (`auth.ts:322–339` vs `orderService.ts:2358–2425`):** `requireStageAuthority` membaca `typeof req.body?.targetStep === "number" ? req.body.targetStep : stepMap[targetStage]`. Seorang `admin` yang mengirim `{ "targetStage": "Verifikasi Ulang", "targetStep": 7 }` lolos dari `if (targetStep <= 6)` dan `orderService.rollbackOrder` langsung mencabut persetujuan Stage 6 SVP!
- **`requireUserSelfOrAdmin` (`auth.ts:430–488`):** Hanya mengecek `modules["manajemen-pengguna"]` (tidak mengecek `"master-pengguna"`), mengizinkan diri sendiri (`isSelf`) dan `administrator`.
- **`PermanentErasureService` (`permanentErasureService.ts:181, 198–203`):** Check *self-deletion* memakai `Number(executorUser.userId)` atas string `"usr-<id>"` sehingga menghasilkan `NaN` (blocker tidak pernah aktif), sedangkan penghitungan `LAST_ADMINISTRATOR_PROTECTION` ikut menghitung `ADMIN` biasa.
- **Proteksi SVP di `employeeService.ts` (`L47, 172`):** Berbeda dari `userService.ts` (`L55, 111`), pemeriksaan pembatasan peran di `employeeService` hanya menolak `role === "administrator"`, belum memblokir literal `"svp"` secara eksplisit (walau `normalizeCanonicalRole("svp")` mengembalikan `null`).

---

## 4. Perbandingan Frontend vs Backend Guard & Matriks Penegakan Izin

### 4.1 Diagram Alur Perbandingan Guard (*Frontend vs Backend Guard Flow*)

```mermaid
flowchart TB
    USR["Aksi Pengguna di React SPA"] --> FE_RT["App.tsx Route & Sidebar Guard (canViewPage berbasis auth_user + permissionStore)"]
    FE_RT --> FE_CMP["UI Action Guard (OrderTracking & MessengerTask cek manage; Finance, Master Data, Wilayah, Settings Logs sebagian besar TIDAK cek manage/SVP)"]
    FE_CMP --> HTTP["Fetch ke Express API"]
    HTTP --> BE_AUTH["Backend requireAuth (Abai auth_user; cek JWT & SQLite users.status)"]
    BE_AUTH --> BE_GUARD{"Middleware Route?"}
    BE_GUARD -- "Finance, Order, Users, Employees, PaymentMethods" --> FULL["requireRoles + requirePermission + Ownership"]
    BE_GUARD -- "Pricing, Services, Samsat Offices, Estimation (write)" --> ROLES_ONLY["requireRoles (admin|administrator) SAJA (Bypass mod permissions)"]
    BE_GUARD -- "Estimation GET & Order Corrections GET" --> WEAK["authenticateToken (Anonim) / requireAuth SAJA"]
```

### 4.2 Matriks Penegakan Izin (*Permission Enforcement Matrix*)

| Domain / Kelompok Endpoint | Syarat Role | Syarat Permission | Lapisan Penegakan | Backend-Enforced | Frontend Guard | Catatan & Diskrepansi |
|---|---|---|---|---|---|---|
| **Auth & Profil Diri** (`/api/auth/me`, `/change-password`, `GET /users/:id`) | Semua staf aktif (`/:id` self/admin/SVP) | `manajemen-pengguna` (untuk `admin` akses user lain) | Middleware (`requireAuth`, `requireUserSelfOrAdmin`) | **Ya** | Route Settings/Profile terbuka | Token lama tidak dicabut saat ganti sandi. |
| **Users & Permanent Erasure** (`/api/users/*`) | `administrator, admin` (`finance` baca `/customers`; Erasure: `administrator` only) | `manajemen-pengguna` (`view`/`manage`) | Middleware + Service (`userService`, `permanentErasureService`) | **Ya** *(kecuali mass-assignment `PUT` & bug `NaN` self-erasure)* | `ManajemenPengguna.tsx` *fail-open* ke `true`; menu hapus karyawan tidak cek SVP | UI menampilkan tombol hapus permanen untuk `admin` yang kemudian ditolak `403` oleh backend. |
| **Employees** (`/api/employees/*`) | `administrator, admin` (`/operational-lookup` +`finance`) | `manajemen-karyawan` (`/operational-lookup` **tanpa** `requirePermission`) | Middleware + Service (`employeeService`) | **Sebagian** *(`/operational-lookup` bypass modul; edit karyawan desinkronkan `users.role`)* | Sidebar & `MasterDataContent` | `GET /employees/:id` backend-only; UI tidak membatasi tombol delete non-SVP ke dialog erasure. |
| **Permissions RBAC** (`/api/permissions/*`) | `GET`: semua staf; `PUT`/`reset`: `administrator` | Tidak pakai `requirePermission` | Middleware + Controller + Validator + Repo OCC | **Ya** untuk mutasi (`PUT`/`reset`); `GET` terbuka untuk semua staf | `AccessManagement.tsx` dijaga `canViewPage` di `App.tsx` | UI membungkam tombol tidak valid; default FE & BE berbeda pada izin `messenger` `master-metode-pembayaran`. |
| **Orders & Stage** (`/api/orders/*`) | `administrator, admin` (`GET` +`finance`; `PUT` & task +`messenger`; `cost-revisions` +`messenger`) | `order-menu`, `order-tracking`, `buat-order`, `order-history`, `finance-penjualan`, `finance-tagihan`, atau `stages.*` | Middleware + `requireStageAuthority` + `validation.ts` + Service | **Ya** *(kecuali celah `targetStep` rollback Stage 6, `verify-cost`/Stage 5 tidak cek `stage5_verifikasiUlang`, & `cost-revisions` kurir tanpa ownership)* | `OrderTracking.tsx` cek `canManageStage` (default prop `"administrator"`) | `reassign` di UI cek `messenger-task: manage`, sedangkan Backend mewajibkan `order-tracking: manage`. `finance` punya `stage1_verifikasi: true` di config tapi ditolak keras di `auth.ts:270`. |
| **Order Corrections** (`/api/order-corrections/*`) | `GET`: semua staf; `POST /review`: `administrator, admin` | **Tidak ada** `requirePermission` | `requireAuth` / `requireRoles` + `orderCorrectionService` | **Lemah** (`GET` terbuka ke `messenger`/`finance`; `review` panggil `voidInvoicePayment` khusus SVP) | Tidak ada UI *(Backend-only)* | Konflik privilege separation ketika `admin` menyetujui koreksi order berbayar (`403` saat void). |
| **Messenger & Reimbursements** (`/api/messenger/*`) | `messenger, admin, administrator` (+`finance` untuk rekap/reimbursement; `void`/`delete`: SVP only) | `messenger-task`, `messenger-history`, `finance-kas-messenger` (`view`/`manage`) | Middleware + Controller + Service ownership | **Ya** *(kecuali substring `getMessengerTaskHistory` & `createReimbursement` `orderNo`)* | `MessengerTask.tsx`, `MessengerHistory`, `MessengerReimbursementView` | 10 fungsi adapter error memakai objek `ActionApiError` tanpa `.message`. |
| **Finance** (`/api/finance/*`) | `administrator, finance` (+`admin` pada `invoices GET`, `kas-messenger`, `verify`; `void`/`delete`: SVP only) | `finance-tagihan`, `finance-penjualan`, `finance-profit`, `finance-laba-rugi`, `finance-kas-kantor`, `finance-pengeluaran`, `finance-kas-messenger`, `audit-log` | Middleware + Service + `permanentDeleteService` | **Ya** *(kecuali `updateKasKantor` pada `MODAL_AWAL` & idempotency cashback tanpa cek `user_id`)* | `FinanceContent.tsx` hanya guard tombol Void Cashback; tombol Delete Kas/Pengeluaran & Log Audit Void **terbuka di UI** | `finance` & `admin` melihat tombol delete/audit void di UI lalu mendapat `403` dari server; mutasi `view=true, manage=false` tidak menyembunyikan tombol edit di Finance. |
| **Documents** (`/api/documents/*`) | `requireAuth` (atau `?ticket=` pada `preview`/`download`) | **Tidak ada** `requirePermission` | Controller + Service `authorizeAccess` + `DocumentTicketService` | **Sebagian** (`upload` & `link-order` tanpa cek otoritas order; `GET /order/:no` bocorkan order unassigned ke kurir) | `DocumentPreviewModal`, `OrderTracking`, `Finance*` | Tiket 60s tidak mengecek status aktif DB saat streaming; `getAccessTicket` abaikan `samsatMessengerId`. |
| **Master Data & Estimation** (`/api/pricing/*`, `/services/*`, `/samsat/offices/*`, `/estimation/*`) | Baca: semua staf (`estimation GET` **anonim**!); Tulis: `administrator, admin` (`payment-methods`: +`finance`) | **Hanya** `payment-methods` mutasi yg memakai `requirePermission("master-metode-pembayaran", "manage")` | Middleware `requireRoles` + Validator (`estimationValidator`, `validation.ts`) | **Sebagian** *(pencabutan izin `master-*` di RBAC tidak memblokir API tulis)* | `MasterDataContent`, `WilayahSamsatManager`, `BiayaLayanan` hanya bergantung guard rute `App.tsx` | `wilayah` dan `payment-methods` punya penyimpangan format error envelope. |
| **Notifications & Audit Logs** (`/api/notifications/*`, `/api/audit-logs*`) | Notif `PUT`/`test`/`logs`: `administrator`; Audit `GET`: `administrator, admin`; `POST`: semua staf; `DELETE/clear`: `405` | **Tidak ada** `requirePermission` | `requireRoles` / `rejectAuditMutation` / `auditService` (paksa identitas dari `req.user`) | **Ya** *(kecuali `POST /audit-logs` izinkan payload sembarang dari peran apa pun)* | `NotificationHistory.tsx` tampilkan tab & tombol Refresh Log Email ke semua role; `Settings.tsx` cek `isSvp` | Non-SVP memicu `403` saat klik Segarkan di Log Email Notifikasi. |
| **Public API** (`/api/v1/public/*`, `/api/public/*`) | Publik (tanpa login) vs Pelanggan (`role: "customer"`) | Tidak ada (berbasis `extractCustomerAuth`) | `publicRoutes` rate limit + `publicController` | **Lemah pada beberapa titik** *(hijacking `register`, IDOR nama/HP di `/customer/orders`, spoof `customerId` di `POST /orders`)* | Tidak ada di SPA internal `src/` | Berbagi `JWT_SECRET` dengan internal; tidak ada *re-check* `status_akun`. |

---

## 5. Trace Tables Otorisasi & Mutasi RBAC (C & D)

### C. Permission Resolution (`requirePermission` & `permissionStore`)
| Step | Component | Role / Permission State | Resolution | Enforcement | Source |
|---:|---|---|---|---|---|
| 1 | `App.tsx` + `permissionStore.initFromApi` | Non-SVP mulai dalam mode *fail-closed* (`hydrating`) | `GET /api/permissions` mengambil matriks DB dan menghapus kunci `svp` / memaksa `stage6_supervisi: false` | Sidebar & `canViewPage` menyembunyikan rute tanpa izin `view` | `permissionStore.ts:554–609`, `App.tsx:251–263` |
| 2 | `auth.ts:validateTokenAndUser` | JWT membawa peran lama atau baru | `resolveCanonicalRoleFromUser(dbUser.jabatan, dbUser.role)` menimpa peran dari SQLite | Tolak `401` bila peran/jabatan tidak sinkron atau akun nonaktif | `auth.ts:73–100` |
| 3 | `auth.ts:requirePermission` | `req.user.role` tervalidasi | Jika `"administrator"`, bypass. Selain itu baca `dbPermissionRepository.getByRole(role)` | Cek `modules[mod].manage` atau `view\|manage`; gagal -> `403 FORBIDDEN` | `auth.ts:502–580` |

### D. User / Role / Permission Mutation (`PUT /api/permissions/:role`, `PUT /api/users/:id`, `POST /api/employees`)
| Step | Component | Mutation | Restriction | Enforcement | Source |
|---:|---|---|---|---|---|
| 1 | `permissionRoutes` -> `permissionValidator` -> `dbPermissionRepository` | Ubah modul / stage `admin` atau `finance` (`PUT /api/permissions/:role`) | Hanya `"administrator"`; `"svp"`/`"administrator"` -> `403`, `"messenger"` -> `400`, `access-management.manage` & `stage6_supervisi` dilarang, OCC `expectedVersion` | Ditegakkan penuh di middleware, validator, controller, & transaksi SQLite | `permissionRoutes.ts:20`, `permissionValidator.ts:100–298`, `dbPermissionRepository.ts:288–402` |
| 2 | `userController.updateUser` -> `userService` -> `dbUserRepository` | Ubah profil, status, jabatan, atau `role` user (`PUT /api/users/:id`) | Non-SVP dilarang menyentuh/membuat akun SVP (`403`) | **Gap:** `req.body` di-spread bebas; `role` vs `jabatan` tidak divalidasi berpasangan pada update | `userService.ts:99–118`, `dbUserRepository.ts:308–327` |
| 3 | `employeeController.updateEmployee` -> `dbEmployeeRepository.update` | Ubah data & `jabatan` karyawan (`PUT /api/employees/:id`) | Non-SVP dilarang edit/promosi ke SVP | **Gap:** `users.jabatan` diperbarui di DB tanpa ikut mengubah `users.role` (mengunci akun terkait) | `employeeService.ts:160–209`, `dbEmployeeRepository.ts:227–242` |
