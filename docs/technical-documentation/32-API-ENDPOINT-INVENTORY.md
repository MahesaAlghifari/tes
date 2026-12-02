# 32 — Inventaris Lengkap Endpoint API (*API Endpoint Inventory*)

> **Basis Bukti:** Ekstraksi statis menyeluruh dari [`server/src/app.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts), seluruh 17 berkas di `server/src/routes/*.ts` (18 objek *router*), pemetaan pemanggil Frontend di `src/data/api/*`, `src/app/data/*`, `src/app/components/*`, dan `src/app/utils/*`.
>
> **Total Terverifikasi:** **183 *endpoint* kanonik** (3 *health probes* di `app.ts` + 180 definisi *route* di 18 *router*) + **22 *endpoint* pada *alias mount*** (`+5` di `/api/audit/*` dan `+17` di `/api/public/*`), menghasilkan total **205 *HTTP endpoint*** aktif di runtime Express.

---

## Ringkasan Status Penggunaan Endpoint (183 Kanonik)

| Status Klasifikasi | Jumlah | Makna Operasional |
|---|---:|---|
| **`Frontend-used`** | ~94 | Dipanggil aktif dari antarmuka pengguna atau inisialisasi store (`initFromApi`, `useLiveSync`, komponen UI). Termasuk **2 *hydration-only/dead-code UI*** di `pengeluaran`. |
| **`Provider/Store-only (UI Unused)`** | ~9 | Fungsi pemanggil sudah ditulis di `Api*Provider` atau `*Store`, namun belum dipanggil oleh komponen UI mana pun (`rollback`, `cancel`, `messengers`, `voidReimbursement`, `completeInvoice`, `next-id`, `createUser`, `deleteUser`, `deleteService`, `reset-all`, `samsat-tariffs/:id`). |
| **`Backend-only`** | ~48 | Ada di Backend, namun tidak pernah dipanggil oleh kode Frontend `src/` (mencakup beberapa utilitas lookup, laporan Finance server-side, `order-corrections`, `wilayah`, dan *path/method alias* internal). |
| **`Public (No Internal SPA Caller)`** | 17 | Endpoint portal pelanggan `/api/v1/public/*` yang tidak memiliki pemanggil di SPA Admin internal `src/`. |
| **`Immutable 405`** | 3 | `DELETE /api/audit-logs`, `POST /api/audit-logs/clear`, `DELETE /api/audit-logs/clear` (selalu membalas `405 AUDIT_LOG_IMMUTABLE`). |
| **`Disabled 410`** | 2 | `POST /api/finance/transfer/messenger-to-office`, `POST /api/finance/transfer/office-to-messenger` (selalu membalas `410 TRANSFERS_DISABLED`). |
| **`Alias Mounts (+22)`** | +22 | `/api/audit/*` (`5` route, alias `/api/audit-logs/*`) dan `/api/public/*` (`17` route, alias `/api/v1/public/*`) — dicatat terpisah di Bagian 19. |

*(Catatan: Untuk mempermudah keterlacakan, kolom **Pemanggil Frontend** selalu menyebutkan apakah jalur melewati `Repo -> ApiProvider` atau **Direct Fetch (Bypass)** dari Store/Komponen.)*

---

## 1. Health Probes (`server/src/app.ts` — 3 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller / Handler | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 1 | `GET` | `/api/health` | Tidak | — | *(Sebelum `apiRateLimiter`)* | — | Inline handler (`app.ts:85–95`) | **Backend-only / Infra** | `app.ts:85` |
| 2 | `GET` | `/api/health/live` | Tidak | — | *(Sebelum `apiRateLimiter`)* | `useLiveSync.tsx:204` *(Direct `fetch`)* | Inline handler (`app.ts:85–95`) | **Frontend-used** | `app.ts:85`, `useLiveSync.tsx:204` |
| 3 | `GET` | `/api/health/ready` | Tidak | — | *(Sebelum `apiRateLimiter`)* | — | Inline handler + DB/Storage check (`app.ts:98–139`) | **Backend-only / Infra** | `app.ts:98` |

---

## 2. Authentication (`server/src/routes/authRoutes.ts` — 3 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 4 | `POST` | `/api/auth/login` | Tidak | — | `apiRateLimiter`, `loginRateLimiter`, `validateLoginPayload` | `Auth.tsx` -> `userRepository` -> `ApiUserProvider.authenticateDetailed` | `authController.login` -> `authService.login` | **Frontend-used** | `authRoutes.ts:15` |
| 5 | `GET` | `/api/auth/me` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `App.tsx:325` *(Direct `fetch`)* | `authController.me` -> `authService.getMe` | **Frontend-used** | `authRoutes.ts:18` |
| 6 | `POST` | `/api/auth/change-password` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `Settings.tsx:78` *(Direct `fetch`)* | `authController.changePassword` -> `authService.changePassword` | **Frontend-used** | `authRoutes.ts:21` |

---

## 3. Orders (`server/src/routes/orderRoutes.ts` — 39 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 7 | `GET` | `/api/orders` | `requireAuth` | `administrator, admin, finance` / `order-menu \| finance-penjualan (view)` | `apiRateLimiter`, Auth, RBAC | `ApiOrderProvider.initFromApi` & `refresh` | `orderController.getOrders` -> `orderService.getOrdersPaginated/getAllFlat/getActiveOrders` | **Frontend-used** *(query paginasi Backend-only)* | `orderRoutes.ts:56` |
| 8 | `GET` | `/api/orders/archived` | `requireAuth` | `administrator, admin, finance` / `order-history \| finance-penjualan (view)` | `apiRateLimiter`, Auth, RBAC | `ApiOrderProvider.initFromApi` & `refresh` | `orderController.getArchivedOrders` -> `orderService.getArchivedOrders*` | **Frontend-used** | `orderRoutes.ts:64` |
| 9 | `GET` | `/api/orders/archive` | `requireAuth` | `administrator, admin, finance` / `order-history \| finance-penjualan (view)` | `apiRateLimiter`, Auth, RBAC | — | `orderController.getArchivedOrders` | **Alias (Backend-only)** | `orderRoutes.ts:72` |
| 10 | `GET` | `/api/orders/:orderNo` | `requireAuth` | `administrator, admin, finance` / `order-menu \| order-tracking (view)` | `apiRateLimiter`, Auth, RBAC | — *(Provider pakai cache lokal)* | `orderController.getOrderByNo` -> `orderService.getByOrderNo` | **Backend-only** | `orderRoutes.ts:80` |
| 11 | `GET` | `/api/orders/:orderNo/status-history` | `requireAuth` | `administrator, admin, finance` / `order-menu \| order-tracking (view)` | `apiRateLimiter`, Auth, RBAC | — | `orderController.getOrderStatusHistory` -> `orderService.getStatusHistory` | **Backend-only** | `orderRoutes.ts:88` |
| 12 | `GET` | `/api/orders/:orderNo/cost-revisions` | `requireAuth` | `administrator, admin, finance, messenger` / `order-menu \| order-tracking \| messenger-task (view)` | `apiRateLimiter`, Auth, RBAC | — *(Embedded via GET `/api/orders`)* | `orderController.getOrderCostRevisions` -> `orderService.getCostRevisions` | **Backend-only** | `orderRoutes.ts:96` |
| 13 | `POST` | `/api/orders` | `requireAuth` | `administrator, admin` / `buat-order (manage)` | `apiRateLimiter`, Auth, RBAC, `validateOrderCreatePayload` | `BuatOrder.tsx` -> `orderStore.addOrderAsync` -> `ApiOrderProvider.syncOrderToBackend` | `orderController.createOrder` -> `orderService.createOrderWithIdempotency` | **Frontend-used** | `orderRoutes.ts:105` |
| 14 | `PUT` | `/api/orders/:orderNo` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC, `validateOrderUpdatePayload` | `OrderTracking.tsx`, `MessengerTask.tsx`, `FinanceContent.tsx` -> `ApiOrderProvider.updateOrder*` | `orderController.updateOrder` -> `orderService.updateOrder` | **Frontend-used** | `orderRoutes.ts:114` |
| 15 | `POST` | `/api/orders/:orderNo/verify` | `requireAuth` | `administrator, admin` / `requireStageAuthority` | `apiRateLimiter`, `requireAuth`, `requireStageAuthority` | `OrderTracking.tsx` -> `orderStore.verifyOrderAsync` -> `ApiOrderProvider.verifyOrderAsync` | `orderController.verifyOrder` -> `orderService.verifyOrder` | **Frontend-used** | `orderRoutes.ts:123` |
| 16 | `POST` | `/api/orders/:orderNo/advance` | `requireAuth` | `administrator, admin, [messenger*]` / `requireStageAuthority` | `apiRateLimiter`, `requireAuth`, `requireStageAuthority`, `validateStageTransitionPayload` | `OrderTracking.tsx`, `MessengerTask.tsx` -> `ApiOrderProvider.advanceOrderAsync` | `orderController.advanceOrder` -> `orderService.advanceOrder` | **Frontend-used** | `orderRoutes.ts:130` |
| 17 | `POST` | `/api/orders/:orderNo/rollback` | `requireAuth` | `administrator, admin` / `requireStageAuthority` *(Stage 6 khusus SVP)* | `apiRateLimiter`, `requireAuth`, `requireStageAuthority`, `validateStageTransitionPayload` | `orderStore.rollbackOrderAsync` -> `ApiOrderProvider.rollbackOrderAsync` *(UI tdk memanggil)* | `orderController.rollbackOrder` -> `orderService.rollbackOrder` | **Store/Provider-only (UI Unused)** | `orderRoutes.ts:138` |
| 18 | `DELETE` | `/api/orders/archive/clear-all` | `requireAuth` | `administrator, admin` / `order-history (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderHistory.tsx` -> `orderStore` -> `ApiOrderProvider.clearArchivedOrders` *(fire-and-forget)* | `orderController.clearArchivedOrders` -> `orderService.clearArchivedOrders` | **Frontend-used** | `orderRoutes.ts:147` |
| 19 | `DELETE` | `/api/orders/archived/clear-all` | `requireAuth` | `administrator, admin` / `order-history (manage)` | `apiRateLimiter`, Auth, RBAC | — | `orderController.clearArchivedOrders` | **Alias (Backend-only)** | `orderRoutes.ts:156` |
| 20 | `POST` | `/api/orders/:orderNo/archive` | `requireAuth` | `administrator, admin` / `order-history (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderTracking.tsx` -> `orderStore` -> `ApiOrderProvider.archiveOrderAsync` | `orderController.archiveOrder` -> `orderService.archiveOrder` | **Frontend-used** | `orderRoutes.ts:164` |
| 21 | `DELETE` | `/api/orders/:orderNo/archive` | `requireAuth` | `administrator, admin` / `order-history (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderHistory.tsx` -> `orderStore` -> `ApiOrderProvider.deleteArchivedOrder` *(fire-and-forget)* | `orderController.deleteArchivedOrder` -> `orderService.deleteArchivedOrder` | **Frontend-used** | `orderRoutes.ts:172` |
| 22 | `DELETE` | `/api/orders/:orderNo` | `requireAuth` | `administrator, admin` / `order-menu (manage)` | `apiRateLimiter`, Auth, RBAC | `DataPenjualan.tsx` -> `financeStore` -> `orderRepository` -> `ApiOrderProvider.deleteOrder` | `orderController.hardDeleteOrder` -> `orderService.hardDeleteOrder` | **Frontend-used** | `orderRoutes.ts:180` |
| 23 | `POST` | `/api/orders/:orderNo/verify-payment` | `requireAuth` | `administrator, admin, finance` / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderTracking.tsx` -> `orderStore` -> `ApiOrderProvider.verifyPaymentAsync` | `orderController.verifyPayment` -> `orderService.verifyPayment` | **Frontend-used** | `orderRoutes.ts:188` |
| 24 | `POST` | `/api/orders/:orderNo/cancel` | `requireAuth` | `administrator, admin, finance` / `order-menu \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `financeStore.cancelSalesOrder` / `orderStore.cancelOrder` -> `ApiOrderProvider.cancelOrder` *(UI tidak memanggil)* | `orderController.cancelOrder` -> `orderService.cancelOrder` | **Store/Provider-only (UI Unused)** | `orderRoutes.ts:196` |
| 25 | `POST` | `/api/orders/:orderNo/request-correction` | `requireAuth` | `administrator, admin, finance` / `order-menu \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | — | `orderController.requestOrderCorrection` -> `orderCorrectionService.requestCorrection` | **Backend-only** | `orderRoutes.ts:204` |
| 26 | `POST` | `/api/orders/:orderNo/verify-cost` | `requireAuth` | `administrator, admin` / `order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC, `validateOrderCostVerificationPayload` | `OrderTracking.tsx:2194` -> `orderStore.verifyOrderCostAsync` *(Direct `fetch` bypass)* | `orderController.verifyOrderCost` -> `orderService.verifyOrderCost` | **Frontend-used** | `orderRoutes.ts:212` |
| 27 | `POST` | `/api/orders/:orderNo/approve-documents` | `requireAuth` | `administrator, admin` *(Stage 6 SVP only)* / `order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderTracking.tsx:1813,1880` -> `orderStore.approveDocumentsAsync` *(Direct `fetch` bypass)* | `orderController.approveOrderDocuments` -> `orderService.approveOrderDocuments` | **Frontend-used** | `orderRoutes.ts:221` |
| 28 | `POST` | `/api/orders/:orderNo/tasks/:taskType/accept` | `requireAuth` | `administrator, admin, messenger` / `messenger-task \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail`, `MessengerPoolTasksView`, `MessengerSamsatView` -> `messengerTaskAdapter` *(Direct `fetch`)* | `orderController.acceptMessengerTask` -> `orderService.acceptMessengerTask` | **Frontend-used** | `orderRoutes.ts:230` |
| 29 | `POST` | `/api/orders/:orderNo/tasks/:taskType/decline` | `requireAuth` | `administrator, admin, messenger` / `messenger-task \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail`, `MessengerPoolTasksView` -> `messengerTaskAdapter` *(Direct `fetch`)* | `orderController.declineMessengerTask` -> `orderService.declineMessengerTask` | **Frontend-used** | `orderRoutes.ts:238` |
| 30 | `POST` | `/api/orders/:orderNo/tasks/:taskType/reassign` | `requireAuth` | `administrator, admin` / `order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerTask.tsx:455` -> `messengerTaskAdapter.reassignMessengerTaskAction` *(Direct `fetch`)* | `orderController.reassignMessengerTask` -> `orderService.reassignMessengerTask` | **Frontend-used** | `orderRoutes.ts:246` |
| 31 | `POST` | `/api/orders/:orderNo/tasks/:taskType/status` | `requireAuth` | `administrator, admin, messenger` / `messenger-task \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail.tsx:254` -> `messengerTaskAdapter.updateMessengerTaskStatusAction` *(Direct `fetch`)* | `orderController.updateMessengerTaskStatus` -> `orderService.updateMessengerTaskStatus` | **Frontend-used** | `orderRoutes.ts:254` |
| 32 | `PATCH` | `/api/orders/:orderNo/tasks/:taskType/status` | `requireAuth` | `administrator, admin, messenger` / `messenger-task \| order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | — | `orderController.updateMessengerTaskStatus` | **Alias (Backend-only)** | `orderRoutes.ts:262` |
| 33 | `POST` | `/api/orders/:orderNo/samsat/start` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerSamsatView`, `MessengerMobileTaskDetail`, `MessengerDeliveryPickupView` -> `messengerTaskAdapter` | `orderController.startSamsatProcess` -> `orderService.startSamsatProcess` | **Frontend-used** | `orderRoutes.ts:271` |
| 34 | `POST` | `/api/orders/:orderNo/samsat/subprogress` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerSamsatView.tsx:270` -> `messengerTaskAdapter.updateSamsatSubprogressAction` | `orderController.updateSamsatSubprogress` -> `orderService.updateSamsatSubprogress` | **Frontend-used** | `orderRoutes.ts:279` |
| 35 | `POST` | `/api/orders/:orderNo/samsat/complete` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerSamsatView.tsx:598`, `MessengerTask.tsx:770` -> `messengerTaskAdapter` | `orderController.completeSamsatProcess` -> `orderService.completeSamsatProcess` | **Frontend-used** | `orderRoutes.ts:287` |
| 36 | `POST` | `/api/orders/:orderNo/samsat/release` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerSamsatView.tsx:540` -> `messengerTaskAdapter` | `orderController.releaseSamsatTask` -> `orderService.releaseSamsatTask` | **Frontend-used** | `orderRoutes.ts:295` |
| 37 | `POST` | `/api/orders/:orderNo/pickup/start` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail`, `MessengerDeliveryPickupView` -> `messengerTaskAdapter` | `orderController.startPickupTask` -> `orderService.startPickupTask` | **Frontend-used** | `orderRoutes.ts:304` |
| 38 | `POST` | `/api/orders/:orderNo/pickup/complete` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail`, `MessengerTask` -> `messengerTaskAdapter` | `orderController.completePickupTask` -> `orderService.completePickupTask` | **Frontend-used** | `orderRoutes.ts:312` |
| 39 | `POST` | `/api/orders/:orderNo/pickup/release` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail.tsx` -> `messengerTaskAdapter` | `orderController.releasePickupTask` -> `orderService.releasePickupTask` | **Frontend-used** | `orderRoutes.ts:320` |
| 40 | `POST` | `/api/orders/:orderNo/delivery/start` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail`, `MessengerDeliveryPickupView` -> `messengerTaskAdapter` | `orderController.startDeliveryTask` -> `orderService.startDeliveryTask` | **Frontend-used** | `orderRoutes.ts:329` |
| 41 | `POST` | `/api/orders/:orderNo/delivery/complete` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderTracking.tsx:2415` -> `ApiOrderProvider`; `MessengerMobileTaskDetail` -> `messengerTaskAdapter` | `orderController.completeDeliveryTask` -> `orderService.completeDeliveryTask` | **Frontend-used** | `orderRoutes.ts:337` |
| 42 | `POST` | `/api/orders/:orderNo/delivery/release` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerMobileTaskDetail.tsx:179` -> `messengerTaskAdapter` | `orderController.releaseDeliveryTask` -> `orderService.releaseDeliveryTask` | **Frontend-used** | `orderRoutes.ts:345` |
| 43 | `POST` | `/api/orders/:orderNo/samsat-pickup/kendala` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerJemputHasilDetailView.tsx:57` -> `messengerTaskAdapter` | `orderController.reportSamsatPickupKendala` -> `orderService.reportSamsatPickupKendala` | **Frontend-used** | `orderRoutes.ts:354` |
| 44 | `POST` | `/api/orders/:orderNo/samsat-pickup/recover` | `requireAuth` | `administrator, admin` / `order-tracking (manage)` | `apiRateLimiter`, Auth, RBAC | `OrderTracking.tsx:2717` -> `messengerTaskAdapter` | `orderController.recoverSamsatPickupKendala` -> `orderService.recoverSamsatPickupKendala` | **Frontend-used** | `orderRoutes.ts:362` |
| 45 | `POST` | `/api/orders/:orderNo/samsat-pickup/complete` | `requireAuth` | `administrator, admin, messenger` / `order-tracking \| messenger-task (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerJemputHasilDetailView.tsx:75` -> `messengerTaskAdapter` | `orderController.completeSamsatPickupTask` -> `orderService.completeSamsatPickupTask` | **Frontend-used** | `orderRoutes.ts:370` |

---

## 4. Pricing (`server/src/routes/pricingRoutes.ts` — 15 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service / Repo | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 46 | `GET` | `/api/pricing/effective` | `requireAuth` | Semua staf aktif *(tanpa `requireRoles`/`requirePermission`)* | `apiRateLimiter`, `requireAuth` | — *(Store menghitung di klien)* | `pricingController.getEffectivePricing` -> `pricingService.getEffectivePricing` | **Backend-only** | `pricingRoutes.ts:33` |
| 47 | `GET` | `/api/pricing/samsat` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `pricingStore` -> `ApiPricingProvider.initFromApi` | `pricingController.getSamsatItems` -> `pricingService.getAllSamsatItems` | **Frontend-used** | `pricingRoutes.ts:36` |
| 48 | `GET` | `/api/pricing/samsat/:id` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — | `pricingController.getSamsatItemById` -> `pricingService.getSamsatItemById` | **Backend-only** | `pricingRoutes.ts:39` |
| 49 | `POST` | `/api/pricing/samsat` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles`, `validatePricingCreatePayload` | `HargaDasarSamsat.tsx` -> `pricingStore` -> `ApiPricingProvider.addSamsatItem` | `pricingController.createSamsatItem` -> `pricingService.createSamsatItem` | **Frontend-used** | `pricingRoutes.ts:43` |
| 50 | `PUT` | `/api/pricing/samsat/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles`, `validatePricingUpdatePayload` | `HargaDasarSamsat.tsx` -> `pricingStore` -> `ApiPricingProvider.updateSamsatItem` | `pricingController.updateSamsatItem` -> `pricingService.updateSamsatItem` | **Frontend-used** | `pricingRoutes.ts:51` |
| 51 | `GET` | `/api/pricing/services` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `pricingStore` -> `ApiPricingProvider.initFromApi` | `pricingController.getAllServicePricing` -> `pricingService.getAllServicePricing` | **Frontend-used** | `pricingRoutes.ts:58` |
| 52 | `POST` | `/api/pricing/services/batch-replicate` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `BiayaLayanan.tsx` -> `pricingStore` -> `ApiPricingProvider.batchReplicateServicePricing` | `pricingController.batchReplicateServicePricing` -> `pricingService` | **Frontend-used** | `pricingRoutes.ts:62` |
| 53 | `POST` | `/api/pricing/services` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles`, `validateServicePricingPayload` | `BiayaLayanan.tsx` -> `pricingStore` -> `ApiPricingProvider.createServicePricing` | `pricingController.createServicePricing` -> `pricingService.createServicePricing` | **Frontend-used** | `pricingRoutes.ts:70` |
| 54 | `PUT` | `/api/pricing/services/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles`, `validateServicePricingPayload` | `BiayaLayanan.tsx` -> `pricingStore` -> `ApiPricingProvider.updateServicePricing` | `pricingController.updateServicePricing` -> `pricingService.updateServicePricing` | **Frontend-used** | `pricingRoutes.ts:78` |
| 55 | `DELETE` | `/api/pricing/services/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `BiayaLayanan.tsx` -> `pricingStore` -> `ApiPricingProvider.deleteServicePricing` | `pricingController.deleteServicePricing` -> `pricingService.deleteServicePricing` | **Frontend-used** | `pricingRoutes.ts:86` |
| 56 | `GET` | `/api/pricing/samsat-tariffs` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `pricingStore` -> `ApiPricingProvider.getSamsatOperationalTariffs` | `pricingController.getSamsatOperationalTariffs` -> `pricingService` | **Frontend-used** | `pricingRoutes.ts:95` |
| 57 | `PUT` | `/api/pricing/samsat-tariffs` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `HargaDasarSamsat.tsx` -> `pricingStore` -> `ApiPricingProvider.updateSamsatOperationalTariff*` | `pricingController.updateSamsatOperationalTariffs` -> `pricingService` | **Frontend-used** | `pricingRoutes.ts:99` |
| 58 | `POST` | `/api/pricing/samsat-tariffs` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | — | `pricingController.updateSamsatOperationalTariffs` | **Alias (Backend-only)** | `pricingRoutes.ts:107` |
| 59 | `DELETE` | `/api/pricing/samsat-tariffs` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `HargaDasarSamsat.tsx` -> `pricingStore` -> `ApiPricingProvider.deleteSamsatOperationalTariff(obj)` | `pricingController.deleteSamsatOperationalTariff` -> `pricingService` | **Frontend-used** | `pricingRoutes.ts:115` |
| 60 | `DELETE` | `/api/pricing/samsat-tariffs/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `ApiPricingProvider.deleteSamsatOperationalTariff(str)` *(Store selalu kirim objek)* | `pricingController.deleteSamsatOperationalTariff` -> `pricingService` | **Provider-only (UI Unused)** | `pricingRoutes.ts:123` |

---

## 5. Finance (`server/src/routes/financeRoutes.ts` — 32 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 61 | `GET` | `/api/finance/invoices` | `requireAuth` | `administrator, finance, admin` / `finance-tagihan \| finance-penjualan (view)` | `apiRateLimiter`, Auth, RBAC | `ApiFinanceProvider.initFromApi` | `financeController.getInvoices` -> `financeService.getAllInvoices` | **Frontend-used** | `financeRoutes.ts:44` |
| 62 | `GET` | `/api/finance/laba-rugi` | `requireAuth` | `administrator, finance` / `finance-laba-rugi (view)` | `apiRateLimiter`, Auth, RBAC | — *(UI hitung di `financeStore.getCanonicalLabaRugi`)* | `financeController.getLabaRugiSummary` -> `financeService.getCanonicalLabaRugiSummary` | **Backend-only** | `financeRoutes.ts:55` |
| 63 | `GET` | `/api/finance/pnl` | `requireAuth` | `administrator, finance` / `finance-laba-rugi (view)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.getLabaRugiSummary` | **Alias (Backend-only)** | `financeRoutes.ts:63` |
| 64 | `GET` | `/api/finance/profit` | `requireAuth` | `administrator, finance` / `finance-profit (view)` | `apiRateLimiter`, Auth, RBAC | `ApiFinanceProvider.initFromApi` & `fetchFilteredProfitList` (`ProfitReconciliationView.tsx`) | `financeController.getProfitList` -> `dbFinanceRepository.getProfitList` | **Frontend-used** | `financeRoutes.ts:71` |
| 65 | `GET` | `/api/finance/invoices/:id` | `requireAuth` | `administrator, finance, admin` / `finance-tagihan (view)` | `apiRateLimiter`, Auth, RBAC | — *(`getInvoiceById` baca cache array lokal)* | `financeController.getInvoiceById` -> `financeService.getInvoiceById` | **Backend-only** | `financeRoutes.ts:80` |
| 66 | `GET` | `/api/finance/invoices/:invoiceNo/payments` | `requireAuth` | `administrator, finance, admin` / `finance-tagihan (view)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:932,1362` *(Direct `fetchWithTimeout`)* | `financeController.getInvoicePayments` -> `dbFinanceRepository.getPaymentsByInvoiceNo` | **Frontend-used** | `financeRoutes.ts:88` |
| 67 | `POST` | `/api/finance/invoices/:id/pay` | `requireAuth` | `administrator, finance` / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC, `validateInvoicePaymentPayload` | `FinanceContent.tsx:1053` -> `ApiFinanceProvider.recordPayment` | `financeController.payInvoice` -> `financeService.recordPayment` | **Frontend-used** | `financeRoutes.ts:96` |
| 68 | `POST` | `/api/finance/invoices/:id/payments/:paymentId/verify` | `requireAuth` | `administrator, finance, admin` / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC | — *(UI memakai `POST /api/orders/:orderNo/verify-payment`)* | `financeController.verifyInvoicePayment` -> `verifyInvoicePaymentAtomic` | **Backend-only** | `financeRoutes.ts:106` |
| 69 | `POST` | `/api/finance/invoices/:id/verify-payment` | `requireAuth` | `administrator, finance, admin` / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.verifyInvoicePayment` -> `verifyInvoicePaymentAtomic` | **Alias (Backend-only)** | `financeRoutes.ts:115` |
| 70 | `GET` | `/api/finance/cashback-history` | `requireAuth` | `administrator, finance` / `finance-cashback-pending (view)` | `apiRateLimiter`, Auth, RBAC | — *(UI filter di `financeStore.getCashbackHistoryList`)* | `financeController.getCashbackHistory` -> `financeService.getCashbackHistory` | **Backend-only** | `financeRoutes.ts:124` |
| 71 | `POST` | `/api/finance/invoices/:id/cashback-payout` | `requireAuth` | `administrator, finance` / `finance-cashback-pending (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx` -> `financeStore` (`payoutIntentManager`) -> `ApiFinanceProvider.payoutCashback` | `financeController.payoutCashback` -> `financeService.payoutCashback` | **Frontend-used** | `financeRoutes.ts:132` |
| 72 | `POST` | `/api/finance/invoices/:id/cashback-complete` | `requireAuth` | `administrator, finance` / `finance-cashback-pending (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:5039` -> `financeStore` -> `ApiFinanceProvider.completeCashback` | `financeController.completeCashback` -> `financeService.completeCashback` | **Frontend-used** | `financeRoutes.ts:141` |
| 73 | `POST` | `/api/finance/invoices/:id/complete` | `requireAuth` | `administrator, finance` / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC | `financeStore.completeInvoice` -> `ApiFinanceProvider.completeInvoice` *(UI tidak memanggil)* | `financeController.completeInvoice` -> `financeService.completeInvoice` | **Store/Provider-only (UI Unused)** | `financeRoutes.ts:150` |
| 74 | `POST` | `/api/finance/invoices/:id/payments/:paymentId/void` | `requireAuth` | `administrator` *(SVP only)* / `finance-tagihan (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:1352` -> `ApiFinanceProvider.voidInvoicePayment` | `financeController.voidInvoicePayment` -> `financeService.voidInvoicePayment` | **Frontend-used** | `financeRoutes.ts:158` |
| 75 | `POST` | `/api/finance/invoices/:id/cashback-payout/void` | `requireAuth` | `administrator` *(SVP only)* / `finance-cashback-pending (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:1398` -> `ApiFinanceProvider.voidCashbackPayout` | `financeController.voidCashbackPayout` -> `financeService.voidCashbackPayout` | **Frontend-used** | `financeRoutes.ts:166` |
| 76 | `GET` | `/api/finance/audit/void-history` | `requireAuth` | `administrator` *(SVP only)* / `audit-log (view)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:1420` -> `ApiFinanceProvider.getVoidAuditHistory` | `financeController.getVoidAuditHistory` -> `financeService.getVoidAuditHistory` | **Frontend-used** | `financeRoutes.ts:174` |
| 77 | `GET` | `/api/finance/kas-kantor` | `requireAuth` | `administrator, finance` / `finance-kas-kantor (view)` | `apiRateLimiter`, Auth, RBAC | `ApiFinanceProvider.initFromApi` & `refreshKasKantor` | `financeController.getKasKantor` -> `financeService.getAllKasKantor` | **Frontend-used** | `financeRoutes.ts:183` |
| 78 | `POST` | `/api/finance/kas-kantor` | `requireAuth` | `administrator, finance` / `finance-kas-kantor (manage)` | `apiRateLimiter`, Auth, RBAC, `validateKasKantorPayload` | `FinanceContent.tsx:2781` -> `ApiFinanceProvider.addKasKantorAsync` | `financeController.addKasKantor` -> `financeService.addKasKantor` | **Frontend-used** | `financeRoutes.ts:191` |
| 79 | `PUT` | `/api/finance/kas-kantor/:id` | `requireAuth` | `administrator, finance` / `finance-kas-kantor (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2753` -> `ApiFinanceProvider.updateKasKantor` | `financeController.updateKasKantor` -> `financeService.updateKasKantor` | **Frontend-used** | `financeRoutes.ts:200` |
| 80 | `PATCH` | `/api/finance/kas-kantor/:id` | `requireAuth` | `administrator, finance` / `finance-kas-kantor (manage)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.updateKasKantor` | **Alias (Backend-only)** | `financeRoutes.ts:209` |
| 81 | `DELETE` | `/api/finance/kas-kantor/:id` | `requireAuth` | `administrator` *(SVP only)* / `finance-kas-kantor (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2765` -> `ApiFinanceProvider.deleteKasKantor` | `financeController.deleteKasKantor` -> `permanentDeleteService` | **Frontend-used** | `financeRoutes.ts:218` |
| 82 | `GET` | `/api/finance/pengeluaran` | `requireAuth` | `administrator, finance` / `finance-pengeluaran (view)` | `apiRateLimiter`, Auth, RBAC | `ApiFinanceProvider.initFromApi:536` *(Rute UI `/finance/pengeluaran` redirect ke kas-kantor)* | `financeController.getPengeluaran` -> `financeService.getAllPengeluaran` | **Frontend-used (Hydration-only)** | `financeRoutes.ts:227` |
| 83 | `POST` | `/api/finance/pengeluaran` | `requireAuth` | `administrator, finance` / `finance-pengeluaran (manage)` | `apiRateLimiter`, Auth, RBAC, `validatePengeluaranPayload` | `FinanceContent.tsx:2869` -> `ApiFinanceProvider.addPengeluaran` *(UI tidak terjangkau karena redirect)* | `financeController.addPengeluaran` -> `financeService.addPengeluaran` | **Frontend Dead-Code UI** | `financeRoutes.ts:235` |
| 84 | `DELETE` | `/api/finance/pengeluaran/:id` | `requireAuth` | `administrator` *(SVP only)* / `finance-pengeluaran (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2907` -> `ApiFinanceProvider.deletePengeluaran` *(UI tidak terjangkau)* | `financeController.deletePengeluaran` -> `permanentDeleteService` | **Frontend Dead-Code UI** | `financeRoutes.ts:244` |
| 85 | `GET` | `/api/finance/kas-messenger` | `requireAuth` | `administrator, admin, finance, messenger` / dinamis (`messenger-task` / `finance-kas-messenger`, `view`) | `apiRateLimiter`, Auth, RBAC | `ApiFinanceProvider.initFromApi` & `refreshKasMessenger` | `financeController.getKasMessenger` -> `financeService.getAllKasMessenger` | **Frontend-used** | `financeRoutes.ts:253` |
| 86 | `POST` | `/api/finance/kas-messenger` | `requireAuth` | `administrator, finance, admin` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2030` -> `ApiFinanceProvider.addKasMessengerAsync` | `financeController.addKasMessenger` -> `financeService.addKasMessenger` | **Frontend-used** | `financeRoutes.ts:265` |
| 87 | `PUT` | `/api/finance/kas-messenger/:id` | `requireAuth` | `administrator, finance, admin` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2004` -> `ApiFinanceProvider.updateKasMessenger` | `financeController.updateKasMessenger` -> `financeService.updateKasMessenger` | **Frontend-used** | `financeRoutes.ts:273` |
| 88 | `PATCH` | `/api/finance/kas-messenger/:id` | `requireAuth` | `administrator, finance, admin` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.updateKasMessenger` | **Alias (Backend-only)** | `financeRoutes.ts:281` |
| 89 | `GET` | `/api/finance/cash-reconciliation` | `requireAuth` | `administrator, finance` / `finance-kas-kantor (view)` | `apiRateLimiter`, Auth, RBAC | — *(UI hitung di `financeStore.getCashFlowReconciliation`)* | `financeController.getCashReconciliation` -> `financeService.getCashLedgerReconciliation` | **Backend-only** | `financeRoutes.ts:289` |
| 90 | `DELETE` | `/api/finance/kas-messenger/:id` | `requireAuth` | `administrator` *(SVP only)* / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:2015` -> `ApiFinanceProvider.deleteKasMessenger` | `financeController.deleteKasMessenger` -> `permanentDeleteService` | **Frontend-used** | `financeRoutes.ts:297` |
| 91 | `POST` | `/api/finance/transfer/messenger-to-office` | `requireAuth` | `administrator, finance, admin` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.transferMessengerToOffice` -> `financeService` | **Disabled `410`** | `financeRoutes.ts:306` |
| 92 | `POST` | `/api/finance/transfer/office-to-messenger` | `requireAuth` | `administrator, finance, admin` / `finance-kas-kantor (manage)` | `apiRateLimiter`, Auth, RBAC | — | `financeController.transferOfficeToMessenger` -> `financeService` | **Disabled `410`** | `financeRoutes.ts:314` |

---

## 6. Users & Customer Accounts (`server/src/routes/userRoutes.ts` — 11 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 93 | `GET` | `/api/users` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (view)` | `apiRateLimiter`, Auth, RBAC | `karyawanPenggunaAdapter`, `App.tsx` -> `ApiUserProvider.initFromApi` | `userController.getUsers` -> `userService.getAll` | **Frontend-used** | `userRoutes.ts:26` |
| 94 | `GET` | `/api/users/customers` | `requireAuth` | `administrator, admin, finance` / `manajemen-pengguna (view)` | `apiRateLimiter`, Auth, RBAC | `ManajemenPengguna.tsx:64` *(Direct `fetch`)* | `userController.getCustomerAccounts` *(SQL langsung — Service Bypass)* | **Frontend-used** | `userRoutes.ts:35` |
| 95 | `PATCH` | `/api/users/customers/:customerId/status` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | `ManajemenPengguna.tsx:91` *(Direct `fetch`)* | `userController.updateCustomerAccountStatus` *(SQL langsung)* | **Frontend-used** | `userRoutes.ts:44` |
| 96 | `GET` | `/api/users/:id` | `requireAuth` | Self (`userId === id`) atau SVP/Admin berizin `manajemen-pengguna` | `apiRateLimiter`, `requireAuth`, `requireUserSelfOrAdmin` | — *(Provider pakai array cache)* | `userController.getUserById` -> `userService.getById` | **Backend-only** | `userRoutes.ts:53` |
| 97 | `POST` | `/api/users` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC, `validateUserMutationPayload` | `userRepository` -> `ApiUserProvider.createUser` *(UI membuat akun via `POST /api/employees`)* | `userController.createUser` -> `userService.create` | **Provider-only (UI Unused)** | `userRoutes.ts:61` |
| 98 | `PUT` | `/api/users/:id` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC, `validateUserMutationPayload` | `Profile.tsx:92`, `karyawanPenggunaAdapter` -> `ApiUserProvider.updateUser` | `userController.updateUser` -> `userService.update` | **Frontend-used** | `userRoutes.ts:70` |
| 99 | `DELETE` | `/api/users/:id` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | `userRepository` -> `ApiUserProvider.deleteUser` *(UI pakai Permanent Erasure)* | `userController.deleteUser` -> `userService.delete` | **Provider-only (UI Unused)** | `userRoutes.ts:79` |
| 100 | `POST` | `/api/users/:id/reset-password` | `requireAuth` | `administrator, admin` / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | `ManajemenPengguna.tsx:239` -> `karyawanPenggunaAdapter` -> `ApiUserProvider.resetPassword` | `userController.resetUserPassword` -> `userService.resetPassword` | **Frontend-used** | `userRoutes.ts:88` |
| 101 | `GET` | `/api/users/:id/permanent-erasure-preflight` | `requireAuth` | `administrator` *(SVP only)* / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | `PermanentErasureDialog.tsx:82` -> `karyawanPenggunaAdapter` *(Direct `fetch`)* | `userController.preflightPermanentErasure` -> `permanentErasureService` | **Frontend-used** | `userRoutes.ts:97` |
| 102 | `POST` | `/api/users/:id/permanent-erasure` | `requireAuth` | `administrator` *(SVP only)* / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | `PermanentErasureDialog.tsx:104` -> `karyawanPenggunaAdapter` *(Direct `fetch`)* | `userController.permanentErasureUser` -> `permanentErasureService` | **Frontend-used** | `userRoutes.ts:106` |
| 103 | `POST` | `/api/users/file-deletion-jobs/:jobId/retry` | `requireAuth` | `administrator` *(SVP only)* / `manajemen-pengguna (manage)` | `apiRateLimiter`, Auth, RBAC | — | `userController.retryFileDeletionJob` -> `permanentErasureService` | **Backend-only** | `userRoutes.ts:115` |

---

## 7. Employees (`server/src/routes/employeeRoutes.ts` — 7 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 104 | `GET` | `/api/employees/operational-lookup` | `requireAuth` | `administrator, admin, finance` *(tanpa `requirePermission`)* | `apiRateLimiter`, Auth, `requireRoles` | `ApiEmployeeProvider.initFromApi:73` *(saat user punya Finance tapi tdk punya `employees`)* | `employeeController.getOperationalEmployeesLookup` -> `employeeService` | **Frontend-used** | `employeeRoutes.ts:22` |
| 105 | `GET` | `/api/employees` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (view)` | `apiRateLimiter`, Auth, RBAC | `App.tsx`, `karyawanPenggunaAdapter` -> `ApiEmployeeProvider.initFromApi:73` | `employeeController.getEmployees` -> `employeeService.getAll` | **Frontend-used** | `employeeRoutes.ts:30` |
| 106 | `GET` | `/api/employees/next-id` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (view)` | `apiRateLimiter`, Auth, RBAC | `ApiEmployeeProvider.getNextId` *(UI tidak memanggil)* | `employeeController.getNextEmployeeId` -> `employeeService.getNextId` | **Provider-only (UI Unused)** | `employeeRoutes.ts:39` |
| 107 | `GET` | `/api/employees/:id` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (view)` | `apiRateLimiter`, Auth, RBAC | — *(Provider pakai array cache)* | `employeeController.getEmployeeById` -> `employeeService.getById` | **Backend-only** | `employeeRoutes.ts:48` |
| 108 | `POST` | `/api/employees` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (manage)` | `apiRateLimiter`, Auth, RBAC | `karyawanPenggunaAdapter.addKaryawan` -> `ApiEmployeeProvider.createEmployee` | `employeeController.createEmployee` -> `employeeService.create` | **Frontend-used** | `employeeRoutes.ts:57` |
| 109 | `PUT` | `/api/employees/:id` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (manage)` | `apiRateLimiter`, Auth, RBAC | `karyawanPenggunaAdapter.updateKaryawan` -> `ApiEmployeeProvider.updateEmployee` | `employeeController.updateEmployee` -> `employeeService.update` | **Frontend-used** | `employeeRoutes.ts:66` |
| 110 | `DELETE` | `/api/employees/:id` | `requireAuth` | `administrator, admin` / `manajemen-karyawan (manage)` | `apiRateLimiter`, Auth, RBAC | `karyawanPenggunaAdapter.deleteKaryawan` -> `ApiEmployeeProvider.deleteEmployee` | `employeeController.deleteEmployee` -> `employeeService.delete` | **Frontend-used** | `employeeRoutes.ts:75` |

---

## 8. Audit Logs (`server/src/routes/auditRoutes.ts` — 5 Kanonik + 5 Alias)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 111 | `GET` | `/api/audit-logs` | `requireAuth` | `administrator, admin` *(tanpa `requirePermission`)* | `apiRateLimiter`, Auth, `requireRoles` | `App.tsx`, `AuditLog.tsx` -> `auditLog.initFromApi` *(Direct `fetch`)* | `auditController.getAuditLogs` -> `auditService.getLogs` | **Frontend-used** | `auditRoutes.ts:13` |
| 112 | `POST` | `/api/audit-logs` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `auditLog.log(...)` *(Direct `fetch`)* | `auditController.recordAuditLog` -> `auditService.recordLog` | **Frontend-used** | `auditRoutes.ts:21` |
| 113 | `DELETE` | `/api/audit-logs` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth`, `rejectAuditMutation` | *Dead fallback di `auditLog.ts:218`* | `rejectAuditMutation` *(status `405`)* | **Immutable 405** | `auditRoutes.ts:40` |
| 114 | `POST` | `/api/audit-logs/clear` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth`, `rejectAuditMutation` | *Dead fallback di `auditLog.ts:224`* | `rejectAuditMutation` *(status `405`)* | **Immutable 405** | `auditRoutes.ts:46` |
| 115 | `DELETE` | `/api/audit-logs/clear` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth`, `rejectAuditMutation` | — | `rejectAuditMutation` *(status `405`)* | **Immutable 405** | `auditRoutes.ts:52` |

*(Seluruh 5 route ini juga tersedia di *alias mount* `/api/audit/*` — lihat Bagian 19.)*

---

## 9. Documents (`server/src/routes/documentRoutes.ts` — 9 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 116 | `POST` | `/api/documents/upload` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth`, `uploadRateLimiter`, `upload.single("file")` | `FinanceContent`, `FinanceAddPage`, `OrderTracking` -> `documentRepository` -> `ApiDocumentProvider.uploadDocument` | `documentController.uploadDocument` -> `documentService.uploadDocument` | **Frontend-used** | `documentRoutes.ts:45` |
| 117 | `GET` | `/api/documents/order/:orderNo` | `requireAuth` | Semua staf *(kurir dibatasi ke order yg ditugaskan/kosong)* | `apiRateLimiter`, `requireAuth` | `OrderTracking`, `FinanceDetailPage` -> `documentRepository` -> `ApiDocumentProvider.getDocumentsByOrder` | `documentController.getDocumentsByOrder` -> `documentService` | **Frontend-used** | `documentRoutes.ts:58` |
| 118 | `GET` | `/api/documents/invoice/:invoiceId` | `requireAuth` | Semua staf selain `messenger` | `apiRateLimiter`, `requireAuth` | `ApiDocumentProvider.getDocumentsByInvoice` *(UI tidak memanggil)* | `documentController.getDocumentsByInvoice` -> `documentService` | **Provider-only (UI Unused)** | `documentRoutes.ts:61` |
| 119 | `POST` | `/api/documents/:id/ticket` | `requireAuth` | Semua staf *(akses sesuai matriks dokumen)* | `apiRateLimiter`, `requireAuth` | `DocumentPreviewModal`, `OrderHistoryDocumentDialog`, `FinanceContent`, `FinanceAddPage` -> `ApiDocumentProvider.createAccessTicket` | `documentController.createAccessTicket` -> `documentTicketService` | **Frontend-used** | `documentRoutes.ts:64` |
| 120 | `GET` | `/api/documents/:id/preview` | JWT **atau** `?ticket=` | Sesuai matriks dokumen | `apiRateLimiter` *(tanpa route-level `requireAuth`)* | `DocumentPreviewModal`, `OrderHistoryDocumentDialog`, `FinanceContent` | `documentController.previewDocument` -> `documentService` | **Frontend-used** | `documentRoutes.ts:67` |
| 121 | `GET` | `/api/documents/:id/download` | JWT **atau** `?ticket=` | Sesuai matriks dokumen | `apiRateLimiter` *(tanpa route-level `requireAuth`)* | `FinanceAddPage.tsx:1546` -> `documentRepository.getAuthenticatedDownloadUrl` | `documentController.downloadDocument` -> `documentService` | **Frontend-used** | `documentRoutes.ts:70` |
| 122 | `GET` | `/api/documents/:id` | `requireAuth` | Sesuai matriks dokumen | `apiRateLimiter`, `requireAuth` | `ApiDocumentProvider.getDocumentById` *(UI tidak memanggil)* | `documentController.getDocumentById` -> `documentService` | **Provider-only (UI Unused)** | `documentRoutes.ts:73` |
| 123 | `DELETE` | `/api/documents/:id` | `requireAuth` | `administrator, admin`, atau pengunggah asli | `apiRateLimiter`, `requireAuth` | `FinanceAddPage`, `OrderTracking` -> `documentRepository` -> `ApiDocumentProvider.deleteDocument` | `documentController.deleteDocument` -> `documentService` | **Frontend-used** | `documentRoutes.ts:76` |
| 124 | `PATCH` | `/api/documents/:id/link-order` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `financeStore.ts` -> `documentRepository` -> `ApiDocumentProvider.linkOrder` | `documentController.linkDocumentToOrder` -> `documentService` | **Frontend-used** | `documentRoutes.ts:79` |

---

## 10. Estimation Templates (`server/src/routes/estimationRoutes.ts` — 5 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 125 | `GET` | `/api/estimation/templates` | **Opsional** (`authenticateToken`) | Publik / Semua staf | `apiRateLimiter`, `authenticateToken` | `estimationStore.initFromBackend` *(Direct `fetch`)* | `estimationController.getTemplates` -> `estimationService` | **Frontend-used** | `estimationRoutes.ts:13` |
| 126 | `GET` | `/api/estimation/templates/:id` | **Opsional** (`authenticateToken`) | Publik / Semua staf | `apiRateLimiter`, `authenticateToken` | — *(Store pakai map lokal)* | `estimationController.getTemplateById` -> `estimationService` | **Backend-only** | `estimationRoutes.ts:14` |
| 127 | `PUT` | `/api/estimation/templates/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `EstimationMasterManager`, `Estimator*`, `BiayaLayanan` -> `estimationStore.performTemplatePut` | `estimationController.updateTemplate` -> `estimationService` | **Frontend-used** | `estimationRoutes.ts:17` |
| 128 | `POST` | `/api/estimation/templates/:id/reset` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `EstimationMasterManager`, `Estimator*` -> `estimationStore.resetToDefaultAsync(id)` | `estimationController.resetTemplate` -> `estimationService` | **Frontend-used** | `estimationRoutes.ts:18` |
| 129 | `POST` | `/api/estimation/reset-all` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `estimationStore.resetToDefaultAsync()` *(Cabang tanpa ID tidak pernah dipanggil UI)* | `estimationController.resetAllTemplates` -> `estimationService` | **Store-only (UI Unused)** | `estimationRoutes.ts:19` |

---

## 11. Wilayah Administratif (`server/src/routes/wilayahRoutes.ts` `wilayahRouter` — 3 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service / Repo | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 130 | `GET` | `/api/wilayah` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — *(UI baca file statis `wilayahIndonesiaData.ts`)* | `wilayahController.getWilayahList` -> `wilayahRepo` | **Backend-only** | `wilayahRoutes.ts:14` |
| 131 | `GET` | `/api/wilayah/provinces` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — | `wilayahController.getProvinces` -> `wilayahRepo` | **Backend-only** | `wilayahRoutes.ts:15` |
| 132 | `GET` | `/api/wilayah/:kode` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — | `wilayahController.getWilayahByKode` -> `wilayahRepo` | **Backend-only** | `wilayahRoutes.ts:16` |

---

## 12. Samsat Offices (`server/src/routes/wilayahRoutes.ts` `samsatOfficeRouter` — 4 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service / Repo | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 133 | `GET` | `/api/samsat/offices` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `pricingStore` -> `ApiPricingProvider.initFromApi` | `wilayahController.getSamsatOffices` -> `wilayahRepo` | **Frontend-used** | `wilayahRoutes.ts:22` |
| 134 | `POST` | `/api/samsat/offices` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `WilayahSamsatManager` -> `pricingStore.addSamsat` *(Direct `fetch` bypass)* | `wilayahController.createSamsatOffice` -> `wilayahRepo` | **Frontend-used** | `wilayahRoutes.ts:23` |
| 135 | `PUT` | `/api/samsat/offices/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `WilayahSamsatManager` -> `pricingStore.updateSamsat` / `linkSamsatToWilayah` *(Direct `fetch`)* | `wilayahController.updateSamsatOffice` -> `wilayahRepo` | **Frontend-used** | `wilayahRoutes.ts:24` |
| 136 | `DELETE` | `/api/samsat/offices/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `WilayahSamsatManager` -> `pricingStore.deleteSamsat` *(Direct `fetch`)* | `wilayahController.deleteSamsatOffice` -> `wilayahRepo` + DB SQL | **Frontend-used** | `wilayahRoutes.ts:25` |

---

## 13. Notifications (`server/src/routes/notificationRoutes.ts` — 4 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 137 | `GET` | `/api/notifications/settings` | `requireAuth` | `administrator, admin, finance, messenger` | `apiRateLimiter`, Auth, `requireRoles` | `notificationSettingsStore.fetchFromApi` *(Direct `fetch`)* | `notificationController.getNotificationSettings` -> `notificationConfigService` | **Frontend-used** | `notificationRoutes.ts:18` |
| 138 | `PUT` | `/api/notifications/settings` | `requireAuth` | `administrator` *(SVP only)* | `apiRateLimiter`, Auth, `requireRoles` | `Settings.tsx:58` -> `notificationSettingsStore.saveSettings` *(Direct `fetch`)* | `notificationController.updateNotificationSettings` -> `notificationConfigService` | **Frontend-used** | `notificationRoutes.ts:26` |
| 139 | `POST` | `/api/notifications/test-email` | `requireAuth` | `administrator` *(SVP only)* | `apiRateLimiter`, Auth, `requireRoles` | `Settings` -> `notificationSettingsStore.sendTestEmail` *(Direct `fetch`)* | `notificationController.sendTestEmail` -> `notificationConfigService` | **Frontend-used** | `notificationRoutes.ts:34` |
| 140 | `GET` | `/api/notifications/logs` | `requireAuth` | `administrator` *(SVP only)* | `apiRateLimiter`, Auth, `requireRoles` | `NotificationHistory.tsx:534`, `notificationSettingsStore.fetchLogs` | `notificationController.getNotificationLogs` -> `notificationConfigService` | **Frontend-used** | `notificationRoutes.ts:42` |

---

## 14. Permissions (`server/src/routes/permissionRoutes.ts` — 3 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Repo | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 141 | `GET` | `/api/permissions` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `App.tsx:251`, `permissionStore.initFromApi` *(Direct `fetch`)* | `permissionController.getPermissions` -> `dbPermissionRepository` | **Frontend-used** | `permissionRoutes.ts:17` |
| 142 | `PUT` | `/api/permissions/:role` | `requireAuth` | `administrator` *(SVP only)* | `apiRateLimiter`, Auth, `requireRoles` | `AccessManagement.tsx:250` -> `permissionStore.saveRolePermissions` | `permissionController.updateRolePermissions` -> `dbPermissionRepository` | **Frontend-used** | `permissionRoutes.ts:20` |
| 143 | `POST` | `/api/permissions/reset` | `requireAuth` | `administrator` *(SVP only)* | `apiRateLimiter`, Auth, `requireRoles` | `AccessManagement.tsx:278` -> `permissionStore.resetToDefaults` | `permissionController.resetPermissions` -> `dbPermissionRepository` | **Frontend-used** | `permissionRoutes.ts:23` |

---

## 15. Payment Methods (`server/src/routes/paymentMethodRoutes.ts` — 6 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 144 | `GET` | `/api/payment-methods` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `paymentMethodStore.initFromApi` *(Direct `fetch`)* | `paymentMethodController.getPaymentMethods` -> `paymentMethodService` | **Frontend-used** | `paymentMethodRoutes.ts:18` |
| 145 | `GET` | `/api/payment-methods/:id` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — | `paymentMethodController.getPaymentMethodById` -> `paymentMethodService` | **Backend-only** | `paymentMethodRoutes.ts:19` |
| 146 | `POST` | `/api/payment-methods` | `requireAuth` | `administrator, admin, finance` / `master-metode-pembayaran (manage)` | `apiRateLimiter`, Auth, RBAC | `MetodePembayaranMaster` -> `paymentMethodStore.addPaymentMethod` | `paymentMethodController.createPaymentMethod` -> `paymentMethodService` | **Frontend-used** | `paymentMethodRoutes.ts:22` |
| 147 | `PUT` | `/api/payment-methods/:id` | `requireAuth` | `administrator, admin, finance` / `master-metode-pembayaran (manage)` | `apiRateLimiter`, Auth, RBAC | `MetodePembayaranMaster` -> `paymentMethodStore.updatePaymentMethod` | `paymentMethodController.updatePaymentMethod` -> `paymentMethodService` | **Frontend-used** | `paymentMethodRoutes.ts:30` |
| 148 | `PATCH` | `/api/payment-methods/:id/status` | `requireAuth` | `administrator, admin, finance` / `master-metode-pembayaran (manage)` | `apiRateLimiter`, Auth, RBAC | — *(UI toggle via `PUT /:id`)* | `paymentMethodController.updatePaymentMethodStatus` -> `paymentMethodService` | **Backend-only** | `paymentMethodRoutes.ts:38` |
| 149 | `DELETE` | `/api/payment-methods/:id` | `requireAuth` | `administrator, admin, finance` / `master-metode-pembayaran (manage)` | `apiRateLimiter`, Auth, RBAC | `MetodePembayaranMaster` -> `paymentMethodStore.deletePaymentMethod` | `paymentMethodController.deletePaymentMethod` -> `paymentMethodService` | **Frontend-used** | `paymentMethodRoutes.ts:46` |

---

## 16. Messenger (`server/src/routes/messengerRoutes.ts` — 10 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 150 | `GET` | `/api/messenger/my-tasks` | `requireAuth` | `messenger, administrator, admin` / `messenger-task (view)` | `apiRateLimiter`, Auth, RBAC | `ApiOrderProvider.initFromApi` & `refresh` *(saat `role === "messenger"`)* | `messengerController.getMyTasks` -> `messengerService.getMyTasks` | **Frontend-used** | `messengerRoutes.ts:24` |
| 151 | `GET` | `/api/messenger/messengers` | `requireAuth` | `administrator, admin, finance, messenger` / dinamis (`view`) | `apiRateLimiter`, Auth, RBAC | `ApiMessengerProvider.getMessengers` *(UI tdk memanggil)* | `messengerController.getMessengersWithStats` -> `messengerService` | **Provider-only (UI Unused)** | `messengerRoutes.ts:33` |
| 152 | `GET` | `/api/messenger/history` | `requireAuth` | `administrator, admin, finance, messenger` / `messenger-history (view)` | `apiRateLimiter`, Auth, RBAC | `MessengerHistory.tsx:124` -> `apiMessengerProvider.getMessengerHistory` | `messengerController.getMessengerHistory` -> `messengerService` | **Frontend-used** | `messengerRoutes.ts:50` |
| 153 | `GET` | `/api/messenger/tasks/:orderNo` | `requireAuth` | `administrator, admin, finance, messenger` / dinamis (`view`) | `apiRateLimiter`, Auth, RBAC | — | `messengerController.getTaskDetail` -> `messengerService.getTaskDetail` | **Backend-only** | `messengerRoutes.ts:59` |
| 154 | `GET` | `/api/messenger/reimbursements` | `requireAuth` | `administrator, admin, finance, messenger` / dinamis (`view`) | `apiRateLimiter`, Auth, RBAC | `FinanceContent`, `MessengerReimbursementView` -> `financeStore.refreshReimbursements` *(Direct `fetch`)* | `messengerController.getReimbursements` -> `messengerService` | **Frontend-used** | `messengerRoutes.ts:74` |
| 155 | `POST` | `/api/messenger/reimbursements` | `requireAuth` | `administrator, admin, messenger` / `messenger-task \| finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `MessengerReimbursementView:170` -> `financeStore.submitReimbursement` | `messengerController.createReimbursement` -> `messengerService` | **Frontend-used** | `messengerRoutes.ts:89` |
| 156 | `PATCH` | `/api/messenger/reimbursements/:id/review` | `requireAuth` | `administrator, admin, finance` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:1877` -> `financeStore.reviewReimbursement` | `messengerController.reviewReimbursement` -> `messengerService` | **Frontend-used** | `messengerRoutes.ts:98` |
| 157 | `POST` | `/api/messenger/reimbursements/:id/pay` | `requireAuth` | `administrator, finance, admin` / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `FinanceContent.tsx:1914` -> `financeStore.payReimbursement` | `messengerController.payReimbursement` -> `messengerService` | **Frontend-used** | `messengerRoutes.ts:107` |
| 158 | `POST` | `/api/messenger/reimbursements/:id/void` | `requireAuth` | `administrator` *(SVP only)* / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | `financeStore.voidReimbursement` *(UI tidak memanggil)* | `messengerController.voidReimbursement` -> `messengerService` | **Store-only (UI Unused)** | `messengerRoutes.ts:116` |
| 159 | `DELETE` | `/api/messenger/reimbursements/:id` | `requireAuth` | `administrator` *(SVP only)* / `finance-kas-messenger (manage)` | `apiRateLimiter`, Auth, RBAC | — | `messengerController.deleteReimbursementPermanently` -> `permanentDeleteService` | **Backend-only** | `messengerRoutes.ts:125` |

---

## 17. Services (`server/src/routes/serviceRoutes.ts` — 4 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 160 | `GET` | `/api/services` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | `serviceStore.initFromApi:259` *(Direct `fetch`)* | `serviceController.getServices` -> `serviceService.getAll/getActive` | **Frontend-used** | `serviceRoutes.ts:16` |
| 161 | `GET` | `/api/services/:id` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — *(Store pakai array lokal)* | `serviceController.getServiceById` -> `serviceService.getById` | **Backend-only** | `serviceRoutes.ts:17` |
| 162 | `PUT` | `/api/services/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `MasterLayanan.tsx:97` -> `serviceStore.updateService` | `serviceController.updateService` -> `serviceService.update` | **Frontend-used** | `serviceRoutes.ts:20` |
| 163 | `DELETE` | `/api/services/:id` | `requireAuth` | `administrator, admin` | `apiRateLimiter`, Auth, `requireRoles` | `serviceStore.deleteService` *(UI tidak memanggil; 8 kanonik dilindungi)* | `serviceController.deleteService` -> `serviceService.delete` | **Store-only (UI Unused)** | `serviceRoutes.ts:27` |

---

## 18. Order Corrections (`server/src/routes/orderCorrectionRoutes.ts` — 3 Endpoints)

| # | Method | Path | Auth | Role / Permission | Middleware | Pemanggil Frontend & Layer | Controller -> Service | Status | Bukti |
|---:|---|---|---|---|---|---|---|---|---|
| 164 | `GET` | `/api/order-corrections` | `requireAuth` | Semua staf aktif *(tanpa `requireRoles`/`requirePermission`)* | `apiRateLimiter`, `requireAuth` | — | `orderCorrectionController.listOrderCorrections` -> `dbOrderCorrectionRepo` | **Backend-only** | `orderCorrectionRoutes.ts:16` |
| 165 | `GET` | `/api/order-corrections/:id` | `requireAuth` | Semua staf aktif | `apiRateLimiter`, `requireAuth` | — | `orderCorrectionController.getOrderCorrectionById` -> `dbOrderCorrectionRepo` | **Backend-only** | `orderCorrectionRoutes.ts:17` |
| 166 | `POST` | `/api/order-corrections/:id/review` | `requireAuth` | `administrator, admin` *(tanpa `requirePermission`)* | `apiRateLimiter`, Auth, `requireRoles` | — | `orderCorrectionController.reviewOrderCorrection` -> `orderCorrectionService` | **Backend-only** | `orderCorrectionRoutes.ts:18` |

---

## 19. Public API (`/api/v1/public/*` — 17 Kanonik + 17 Alias)

Seluruh *endpoint* di bawah menggunakan `apiRateLimiter` + `publicGeneralRateLimiter` (300 req / 15 mnt / IP) di tingkat *router*, tidak memiliki pemanggil di SPA Admin internal `src/`, dan dipublikasikan ganda pada *mount alias* `/api/public/*`.

| # | Method | Path (`/api/v1/public/...`) | Auth | Limiter Khusus / Middleware Tambahan | Controller (`publicController.ts`) | Status | Bukti |
|---:|---|---|---|---|---|---|---|
| 167 | `GET` | `/api/v1/public/services` | Tidak | — | `getPublicServices` *(SQLite via repo)* | **Public** | `publicRoutes.ts:68` |
| 168 | `GET` | `/api/v1/public/samsat` | Tidak | — | `getPublicSamsatOffices` | **Public** | `publicRoutes.ts:69` |
| 169 | `GET` | `/api/v1/public/wilayah` | Tidak | — | `getPublicWilayah` | **Public** | `publicRoutes.ts:70` |
| 170 | `GET` | `/api/v1/public/payment-methods` | Tidak | — | `getPublicPaymentMethods` | **Public** | `publicRoutes.ts:71` |
| 171 | `GET` | `/api/v1/public/pricing` | Tidak | — | `getPublicPricingEstimate` | **Public** | `publicRoutes.ts:72` |
| 172 | `POST` | `/api/v1/public/orders` | Opsional (`customer` JWT) | `publicOrderRateLimiter` (30/15m), `upload.array("files", 12)` | `createPublicOrder` | **Public** | `publicRoutes.ts:77` |
| 173 | `GET` | `/api/v1/public/orders/tracking` | Tidak | `publicTrackingRateLimiter` (60/1m) | `trackOrderByNopol` | **Public** | `publicRoutes.ts:87` |
| 174 | `GET` | `/api/v1/public/orders/:orderNo/tracking` | Tidak | `publicTrackingRateLimiter` (60/1m) | `getPublicOrderDetailTracking` | **Public** | `publicRoutes.ts:88` |
| 175 | `POST` | `/api/v1/public/auth/login` | Tidak | `loginRateLimiter` (10/1m) | `loginPublicCustomer` | **Public** | `publicRoutes.ts:93` |
| 176 | `POST` | `/api/v1/public/auth/register` | Tidak | `loginRateLimiter` (10/1m) | `registerPublicCustomer` | **Public** | `publicRoutes.ts:94` |
| 177 | `GET` | `/api/v1/public/customer/me` | `extractCustomerAuth` | — | `getPublicCustomerMe` | **Public** | `publicRoutes.ts:95` |
| 178 | `PUT` | `/api/v1/public/customer/me` | `extractCustomerAuth` | — | `updatePublicCustomerMe` | **Public** | `publicRoutes.ts:96` |
| 179 | `PUT` | `/api/v1/public/customer/password` | `extractCustomerAuth` | — | `changePublicCustomerPassword` | **Public** | `publicRoutes.ts:97` |
| 180 | `GET` | `/api/v1/public/customer/orders` | `extractCustomerAuth` | — | `getPublicCustomerOrders` | **Public** | `publicRoutes.ts:98` |
| 181 | `GET` | `/api/v1/public/customer/vehicles` | `extractCustomerAuth` | — | `getPublicCustomerVehicles` | **Public** | `publicRoutes.ts:99` |
| 182 | `POST` | `/api/v1/public/customer/vehicles` | `extractCustomerAuth` | — | `upsertPublicCustomerVehicle` | **Public** | `publicRoutes.ts:100` |
| 183 | `DELETE` | `/api/v1/public/customer/vehicles/:vehicleId` | `extractCustomerAuth` | — | `deletePublicCustomerVehicle` | **Public** | `publicRoutes.ts:101` |

---

## 20. Daftar *Alias Mounts* (`app.ts:152,166` — +22 Endpoints Terpasang)

Selain ke-183 *endpoint* kanonik di atas (termasuk 9 *path/method alias* internal di `orderRoutes`, `financeRoutes`, dan `pricingRoutes`), [`server/src/app.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts) memasang dua *router* ke dua prefiks sekaligus:

1. **Alias `/api/audit/*` (`app.ts:152` -> `auditRouter`, +5 routes):**
   - `GET /api/audit` *(alias `GET /api/audit-logs`)*
   - `POST /api/audit` *(alias `POST /api/audit-logs`)*
   - `DELETE /api/audit` *(Immutable `405`)*
   - `POST /api/audit/clear` *(Immutable `405`)*
   - `DELETE /api/audit/clear` *(Immutable `405`)*
2. **Alias `/api/public/*` (`app.ts:166` -> `publicRouter`, +17 routes):**
   - Seluruh ke-17 *endpoint* `/api/v1/public/*` (nomor `#167` s.d. `#183`) dapat dipanggil melalui prefiks `/api/public/*` tanpa perubahan perilaku maupun *rate limiter*.
