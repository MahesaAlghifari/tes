# 42 — Audit Kontrol Akses Endpoint & Pola IDOR / BOLA (*Endpoint Access Control & Object-Level Security Review*)

> **Basis Bukti:** Inspeksi statis lintas seluruh *router* dan *controller/service* Backend (`server/src/routes/*.ts`, `documentController.ts`, `documentService.ts`, `documentTicketService.ts`, `localDiskDocumentStorage.ts`, `orderService.ts`, `messengerController.ts`, `messengerService.ts`, `financeService.ts`, `invoicePaymentVerificationService.ts`, `permanentDeleteService.ts`, `userService.ts`, `orderCorrectionService.ts`, `auditService.ts`), menggunakan inventaris [`32-API-ENDPOINT-INVENTORY.md`](./32-API-ENDPOINT-INVENTORY.md) (**183 *endpoint* kanonik + 22 mount alias**) sebagai garis dasar.

---

## 1. Batas Keamanan API Internal & Alur Akses Dokumen (Mermaid)

### 1.1 Internal API Security Boundary
```mermaid
flowchart TB
    CALLER["Staf Terautentikasi (JWT usr-id)"] --> PIPE["app.ts (cors + json 10mb + apiRateLimiter)"]
    PIPE --> MW{"Lapisan Middleware Route"}
    MW -- "Full Guard (requireAuth + requireRoles + requirePermission / requireStageAuthority)" --> FULL_R["Order (38 route), Finance (32), Users (10), Employees (6), Messenger (10), PaymentMethod write (4)"]
    MW -- "Self-Access Guard (requireAuth + requireUserSelfOrAdmin)" --> SELF_R["GET /api/users/:id"]
    MW -- "Role Only Guard (requireAuth + requireRoles)" --> ROLE_R["Pricing write (10), Services write (2), Samsat write (3), Estimation write (3), Notifications (4), Permissions PUT/reset (2), Audit GET (1), OrderCorrection review (1), Employees operational-lookup (1)"]
    MW -- "Auth Only (requireAuth)" --> AUTH_R["Pricing/Service/PaymentMethod/Wilayah/Samsat GET (13), Documents (7), Permissions GET (1), Auth me/change-password (2), Audit POST/405 (4), OrderCorrections GET (2)"]
    MW -- "No Route Auth / Optional" --> SPEC_R["Health probes (3), Auth Login (1), Document preview/download via ?ticket= (2), Estimation GET via authenticateToken (2)"]
```

### 1.2 Document Access Security Flow
```mermaid
sequenceDiagram
    participant U as "Klien UI (DocumentPreviewModal / Finance / OrderTracking)"
    participant DR as "documentRoutes & documentController"
    participant DS as "documentService.authorizeAccess"
    participant TKT as "DocumentTicketService (Map In-Memory)"
    participant FS as "localDiskDocumentStorage (UPLOAD_DIR)"

    U->>DR: POST /api/documents/:id/ticket { operation: "preview"|"download" }
    DR->>DS: Cek role & matriks dokumen (administrator/finance full; admin order/uploader; messenger assigned)
    DS-->>TKT: Terbitkan tkt_64hex (TTL 60s; preview maxUses=30, download maxUses=1)
    TKT-->>U: 201 Created { ticket, expiresInSeconds: 60 }
    U->>DR: GET /api/documents/:id/preview?ticket=tkt_...
    DR->>TKT: validateTicket(ticket, docId, operation) [Tanpa re-query status DB user!]
    TKT-->>DR: Payload user dari tiket memori
    DR->>FS: getFilePath (Anti .. / \0 traversal + startsWith uploadDir) -> Stream + CSP + Cache-Control no-store
```

---

## 2. Audit Cakupan Middleware & Klasifikasi Jalur Tanpa `requirePermission`

Sebanyak **163 *route* internal kanonik** (+ **5** mount alias `/api/audit/*`) beroperasi di luar namespace publik:

| Kelompok Cakupan Middleware | Jumlah Kanonik | Endpoint yang Termasuk | Evaluasi Penegakan Aktual |
|---|---:|---|---|
| **Tanpa Auth Route *(Memang Publik/Infra/Tiket)*** | **8** | `/api/health`, `/health/live`, `/health/ready` (`3`); `POST /api/auth/login` (`1`); `GET /api/documents/:id/preview` & `/download` (`2`); `GET /api/estimation/templates` & `/:id` (`2`). | **Health & Login:** *Public by design* (health sengaja bebas `apiRateLimiter`).<br>**Document preview/download:** Dijaga alternatif via `resolveDocumentUser` (JWT atau `?ticket=`) + `authorizeAccess`.<br>**Estimation GET (`authenticateToken`):** **Potential authorization gap** — *endpoint* dapat dibaca secara anonim tanpa login. |
| **Hanya `requireAuth` *(Tanpa `requireRoles` & `requirePermission`)*** | **29** | `auth/me`, `auth/change-password` (`2`); `GET /permissions` (`1`); `audit-logs POST` + `3` *route `405`* (`4`); `GET /order-corrections` & `/:id` (`2`); `GET` *read-only* `pricing` (`5`), `services` (`2`), `payment-methods` (`2`), `wilayah` (`3`), `samsat/offices` (`1`); `POST /documents/upload`, `GET /order/:no`, `GET /invoice/:id`, `POST /:id/ticket`, `GET /:id`, `PATCH /:id/link-order`, `DELETE /:id` (`7`). | **Self-service / Lookup / Immutable:** `auth/*`, `DELETE/clear audit-logs` (`405`), & `GET` master data merupakan bacaan/aksi internal yang disengaja (`GET /permissions` membuka matriks ke seluruh staf).<br>**Gap Teridentifikasi:**<br>1. `PATCH /api/documents/:id/link-order` & `POST /api/documents/upload`: **Tidak ada cek peran maupun kepemilikan order**.<br>2. `GET /api/order-corrections*`: **Terbuka ke seluruh peran** (termasuk `messenger`).<br>3. `POST /api/audit-logs`: Identitas aktor dikunci ke `req.user`, tetapi **semua peran bebas menulis entri log**. |
| **`requireAuth` + `requireUserSelfOrAdmin`** | **1** | `GET /api/users/:id` | **Confirmed authorization control** (`self`, `administrator`, atau `admin` berizin `manajemen-pengguna`). |
| **`requireAuth` + `requireStageAuthority`** | **3** | `POST /api/orders/:orderNo/verify`, `/advance`, `/rollback` | **Confirmed authorization control** *(kecuali celah bypass `req.body.targetStep` pada `/rollback` dan fallback `currentKey === null`)*. |
| **`requireAuth` + `requireRoles` *(Tanpa `requirePermission`)*** | **27** | Write `pricing` (`10`), `services` (`2`), `samsat/offices` (`3`), `estimation` (`3`); `notifications` (`4`); `permissions PUT/reset` (`2`); `GET /audit-logs` (`1`); `POST /order-corrections/:id/review` (`1`); `GET /employees/operational-lookup` (`1`). *(Catatan tambahan: di Order, `verify-cost` & `approve-documents` memakai `order-tracking: manage` bukan `stage5_verifikasiUlang`.)* | **Privilege/RBAC Bypass terhadap Matriks Dinamis:** Jika SVP menonaktifkan izin modul `master-*` atau `audit-log` untuk `admin` di `AccessManagement`, API tulis Master Data, Estimasi, dan baca Audit Log **tetap mengizinkan `admin`** selama rolenya memenuhi `requireRoles`. |
| **Penuh (`requireAuth` + `requireRoles` + `requirePermission`)** | **98** | Order (`36` route selain `verify`/`advance`/`rollback`), Finance (`32`, termasuk `2` route `410`), Users (`10` selain `GET /:id`), Employees (`6` selain `operational-lookup`), Payment Methods write (`4`), Messenger (`10`). | **Confirmed authorization control** *(total 166 internal/health kanonik: `8 + 29 + 1 + 3 + 27 + 98 = 166`; ditambah `17` Public = **183** kanonik)*. |

---

## 3. Tinjauan Akses Tingkat Objek (*Static IDOR / BOLA Pattern Review*)

### 3.1 `Document` (`documentController.ts`, `documentService.ts`, `documentTicketService.ts`, `localDiskDocumentStorage.ts`)
- **Kontrol Terkonfirmasi (`Confirmed security control`):**
  - *Path traversal* diblokir ketat di `localDiskDocumentStorage.ts:33–56` (tolak `..`, `/`, `\`, `\0`, cek `resolvedPath.startsWith(uploadDir + path.sep)`), nama simpanan pakai UUID, ekstensi terbatas `.pdf/.jpg/.jpeg/.png/.webp`.
  - `DocumentTicketService.validateTicket` (`L82–133`) memvalidasi entropi `tkt_<64 hex>`, `expiresAt`, `maxUses` (`30` preview, `1` download), `entry.documentId === documentId`, dan `operation`.
  - `DELETE /api/documents/:id` (`documentService.ts:272–278`) membatasi hapus ke `administrator`, `admin`, atau `doc.uploadedById === uid`.
- **Celah Akses Objek (`Potential access-control gap`):**
  1. **`PATCH /api/documents/:id/link-order` (`documentRoutes.ts:81`, `documentService.ts:409–521`):** Tidak memeriksa peran atau kepemilikan sama sekali (`user` hanya dicatat ke audit log `L494`). Siapa pun yang login (termasuk `messenger` / `finance`) dapat memindahkan dokumen ke order lain dan mereset status `documentApproval` (Stage 5 & Stage 6) pada kedua order (`L455–491`).
  2. **`POST /api/documents/upload` (`documentRoutes.ts:46–66`, `documentService.ts:42–160`):** Tidak memeriksa otorisasi terhadap `orderNo` atau `invoiceId` tujuan; unggahan yang menautkan `orderNo` otomatis mereset flag `documentApproval` pada order tersebut (`L101–111`).
  3. **`GET /api/documents/order/:orderNo` (`documentService.ts:218–244`):** Untuk `messenger`, `if (!isUnassigned && !matches) throw 403` — karena `!isUnassigned` lolos bila kurir *pickup/delivery* belum terisi, seorang `messenger` dapat membaca daftar dokumen milik order yang belum ditugaskan sekalipun bukan di *open pool*, dan pengecekan ini tidak memeriksa `samsatMessengerId` / `samsatPickupMessengerId` serta lolos bila `!order`.
  4. **`createAccessTicket` (`documentController.ts:113–132`) vs `authorizeAccess` (`documentService.ts:324–407`):** `createAccessTicket` mengabaikan `samsatMessengerId` & `samsatPickupMessengerId` dan jatuh ke pencocokan nama string persis (`ordMessenger === uName`); selain itu `resolveDocumentUser` (`documentController.ts:37–51`) memercayai data pengguna di tiket memori tanpa mengecek ulang `users.status === "Aktif"` di DB saat `preview`/`download`, sedangkan `GET /documents/invoice/:invoiceId` mengizinkan `admin` membaca metadata meski `authorizeAccess` menolak dokumen *invoice-only* bagi `admin`.

### 3.2 `Order` & `Task` (`orderService.ts`, `messengerController.ts`, `messengerService.ts`)
- **Kontrol Terkonfirmasi (`Confirmed security control`):**
  - `assertMessengerOwnership` (`orderService.ts:263–357`) menegakkan isolasi kurir secara ketat berdasarkan ID kanonik (`samsatMessengerId`, `assignedMessengerId`, `deliveryMessengerId`, `samsatPickupMessengerId`, dan `taskAcceptance`) pada seluruh aksi mutasi `PUT /orders/:orderNo`, `decline`, `updateMessengerTaskStatus`, `samsat/*`, `pickup/*`, `delivery/*`, dan `samsat-pickup/*` (tolak tugas milik kurir lain maupun pool yang belum diklaim).
  - `GET /api/messenger/my-tasks` (`messengerService.ts:1180–1254`) & `GET /api/messenger/tasks/:orderNo` (`messengerController.ts:107–160`) menyaring tegas kurir memakai `employeeId` dan menyembunyikan `biayaJasa`.
- **Celah Akses Objek (`Potential access-control gap`):**
  1. **`GET /api/orders/:orderNo/cost-revisions` (`orderRoutes.ts:96–102`, `orderService.ts:2052–2058`):** Route membuka akses bagi `messenger`, namun tidak memanggil `assertMessengerOwnership`. Kurir mana pun dapat membaca riwayat revisi biaya pada sembarang `orderNo`.
  2. **`GET /api/messenger/history` (`messengerService.ts:290–297`):** Controller menetapkan filter `employeeId` dan `messenger` sekaligus, lalu `getMessengerTaskHistory` menguji `OR` dengan `t.messenger.toLowerCase().includes(target)`. Jika nama kurir merupakan *substring* dari nama kurir lain, riwayat tugas dan ringkasan reimbursement kurir lain ikut terbuka.
  3. **Inkonsistensi `assertMessengerTaskAcceptanceValid`:** Aksi `samsat/*` dan `updateMessengerTaskStatus` wajib melalui verifikasi penerimaan tugas (`ACCEPTED`), sementara `PUT /orders/:orderNo`, `pickup/*`, `delivery/*`, dan `samsat-pickup/*` mengizinkan kurir tertugaskan yang berstatus `PENDING` langsung memutasi progres tanpa `/accept`.

### 3.3 `Reimbursement`, `Invoice`, `Payment`, `KasMessenger`, `KasKantor` & `User`
- **`Reimbursement` (`messengerService.ts:443–449`):** Identitas pengaju dikunci paksa ke `authMessenger` (**Confirmed**), namun saat menyertakan `orderNo`, backend hanya mengecek keberadaan order tersebut dan **tidak** memverifikasi bahwa kurir memang ditugaskan pada order tersebut (**Potential gap**).
- **`Invoice` & `Payment` (`invoicePaymentVerificationService.ts:254–323`, `financeService.ts:231–260, 584–622, 1464–1477, 1753–1765`):** Relasi `payment.invoice_no` & `order_no` divalidasi ketat dan `recordPayment` + `verifyInvoicePaymentAtomic` menegakkan `IDEMPOTENCY_USER_MISMATCH`. Namun `payoutCashback` dan `completeCashback` **tidak** memeriksa kepemilikan `user_id` atas `idempotency_keys` saat *replay* (**Potential gap**).
- **`KasMessenger` (`financeService.ts:2583–2621`):** Kurir dibatasi ketat ke `ownMessengerId` lewat `resolveAuthenticatedMessenger`, dan kueri ID kurir lain menghasilkan `403 FORBIDDEN_COURIER_ACCESS` (**Confirmed**).
- **`KasKantor` (`financeService.ts:1029–1034, 1113–1208`):** `addKasKantor` membatasi `MODAL_AWAL` agar hanya dibuat oleh `administrator` (karena `admin` terblokir di route), tetapi **`updateKasKantor` tidak melindungi baris `MODAL_AWAL` (`id === 1`) maupun melarang perubahan `kategori` menjadi `MODAL_AWAL` oleh `finance`** (**Potential gap**).
- **`User` (`auth.ts:requireUserSelfOrAdmin`, `userService.ts`):** Kontrol akses diri sendiri, isolasi akun SVP, dan anti-hapus akun sendiri di `deleteUser` bekerja dengan baik (**Confirmed**), kecuali pada `PermanentErasureService` (`L181` gagal karena `Number("usr-id") === NaN`) dan *mass-assignment* `updateUser` (`SEC-06`).

---

## 4. Trace Tables: Object-Level Access Control & Document Access (F & G)

### F. Object-Level Access Control
| Resource | Endpoint / Handler | Resource Identifier | Ownership / Access Check | Enforcement | Confidence |
|---|---|---|---|---|---|
| `Order Task` | `POST /orders/:orderNo/(samsat\|pickup\|delivery)/*` (`orderService.ts`) | `:orderNo` + peran `messenger` | `assertMessengerOwnership` memeriksa `employeeId` pada 4 field tugas + `taskAcceptance` | **Confirmed security control** *(minor: pickup/delivery tanpa cek `PENDING` accept)* | **Confirmed** |
| `Order History` | `GET /messenger/history` (`messengerService.ts:290`) | `employeeId` & `messenger` query | Kondisi `employeeId === id OR name.includes(target)` | **Potential access-control gap** (*substring name match*) | **Confirmed** |
| `Order Cost Revisions` | `GET /orders/:orderNo/cost-revisions` | `:orderNo` | Hanya `requireRoles(... "messenger")` + `requirePermission("messenger-task", "view")`, tanpa cek penugasan | **Potential access-control gap** | **Confirmed** |
| `Document` | `PATCH /documents/:id/link-order` & `POST /upload` | `:id` & `orderNo` / `invoiceId` | Hanya `requireAuth` + cek eksistensi order/invoice (tanpa cek peran atau kepemilikan order) | **Potential access-control gap** *(bisa reset `documentApproval`)* | **Confirmed** |
| `KasMessenger` | `GET /finance/kas-messenger` (`financeService.ts:2598`) | Query `messengerId` | Role `messenger` dikunci ke `ownMessengerId`; akses ID lain -> `403 FORBIDDEN_COURIER_ACCESS` | **Confirmed security control** | **Confirmed** |
| `KasKantor` | `PUT /finance/kas-kantor/:id` (`financeService.ts:1113`) | `:id` | Memeriksa `SYSTEM_ENTRY_PROTECTED` untuk jurnal sistem, **tanpa** proteksi `MODAL_AWAL`/`id === 1` dari editan `finance` | **Potential access-control gap** | **Confirmed** |
| `User` | `GET /api/users/:id` (`requireUserSelfOrAdmin`) | `:id` (`usr-<n>` / angka) | `self` (`authNumericId === targetNumericId`), `administrator`, atau `admin` berizin `manajemen-pengguna` | **Confirmed security control** | **Confirmed** |

### G. Document Access (`POST /ticket` -> `GET /preview` & `/download`)
| Step | Component | Access Boundary | Validation | Storage / Ticket | Source |
|---:|---|---|---|---|---|
| 1 | `POST /api/documents/upload` | `requireAuth` + `uploadRateLimiter` (30/m) | `validateUploadedDocument` (*magic bytes* PDF/JPG/PNG/WEBP, anti *double-ext* & XSS header 1KB) | Disimpan dengan nama UUID di `CONFIG.UPLOAD_DIR`; order approval ter-reset | `documentRoutes.ts:46`, `fileValidation.ts:419` |
| 2 | `POST /api/documents/:id/ticket` | `requireAuth` + cek peran (`createAccessTicket`) | `administrator`/`finance` penuh; `admin` jika ber-`orderNo` atau pengunggah; `messenger` jika pickup/delivery cocok | Terbit `tkt_<64 hex>` in-memory (`TTL 60s`, preview 30x, download 1x) | `documentController.ts:56–160`, `documentTicketService.ts:49` |
| 3 | `GET /api/documents/:id/preview` / `/download` | Tanpa middleware; cek `JWT` **atau** `?ticket=` | `validateTicket` (`docId` + `operation`) -> `authorizeAccess` *(tanpa re-check status DB `users` untuk jalur tiket)* | `localDiskDocumentStorage.getFilePath` (`startsWith uploadDir`) -> stream + `CSP` ketat | `documentController.ts:27–51`, `localDiskDocumentStorage.ts:33` |
