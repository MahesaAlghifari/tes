# 22 — Aliran Data Frontend (*Frontend Data Flow*)

> **Basis Bukti:** Inspeksi statis pada `src/main.tsx`, `src/app/App.tsx`, `src/app/context/NavigationGuardContext.tsx`, `src/app/hooks/useActionFeedback.ts`, `src/app/data/*.ts`, `src/data/repositories/*.ts`, `src/data/api/*.ts`, `src/data/storage/*.ts`, serta `src/app/utils/{actionErrorClassifier,auditLog,fileCompressor,useLiveSync}.ts*`.

---

## 1. Siklus Inisialisasi State Frontend (*Boot & Hydration Flow*)

1. **Inisialisasi Sinkron (`src/app/App.tsx:107–157`):** Saat komponen `AppContent` di-mount, state awal (`isAuthenticated`, `userRole`, `userName`, `userId`, `employeeId`) dibaca langsung dari `localStorage.getItem("auth_token")` dan `localStorage.getItem("auth_user")` untuk mencegah pengalihan ke `/login` saat refresh halaman.
2. **Hidrasi Otoritatif & Pemuatan Store (`App.tsx:244–372`):**
   - `useEffect` memanggil `permissionStore.hydrateSession(userRole, { requireAuthoritativeSync: true })` (memasang status `"hydrating"` *fail-closed* untuk non-SVP) lalu `GET /api/auth/me`.
   - Jika valid, `initializeAuthorizedStores()` meningkatkan `initSessionGenerationRef.current` (mencegah *stale async race*), menunggu `permissionStore.initFromApi()`, lalu hanya memanggil `initFromApi()` / `initFromBackend()` / `refresh()` untuk store yang lolos `permissionStore.canAccessApiEndpoint(...)`.
3. **Pembersihan Sesi (`handleLogout`, `App.tsx:423–442` & `permissionStore.subscribe`):**
   - Saat logout atau `401` (`sun89_auth_unauthorized`), `auth_token` & `auth_user` dihapus; `orderStore`, `karyawanPenggunaAdapter`, `apiEmployeeProvider`, dan `permissionStore` dibersihkan.
   - `ApiOrderProvider`, `ApiFinanceProvider`, `ApiPricingProvider`, `serviceStore`, `estimationStore`, `paymentMethodStore`, dan `financeStore` (bagian reimbursement) berlangganan `permissionStore.subscribe(...)` untuk menunda *fetch* saat `"hydrating"` dan mengosongkan cache memori saat status berubah menjadi `"unauthenticated"` atau `"forbidden"`.
   - *(Pengecualian:* `ApiUserProvider`, `ApiEmployeeProvider`, `notificationSettingsStore`, dan `auditLog` tidak berlangganan `permissionStore.subscribe` secara reaktif pasca-konstruksi).*

---

## 2. Pola Penyimpanan Memori, Repository & Transport Klien

### 2.1 Storage Driver & Repository Wrappers (`src/data/`)
- **`InMemoryStorage<T>` (`src/data/storage/memoryStorage.ts`):** Kelas berdasar `Map` dengan *pub/sub* tersedia di repositori, **namun tidak digunakan** oleh kelas `Api*Provider` mana pun; seluruh `Api*Provider` mengelola array/map privat secara internal.
- **Perilaku Listener pada Repository:**
  - `OrderRepository` (`orderRepository.ts:55–65`) me-rewire `provider.subscribe()` ke `Set<() => void>` miliknya sendiri sehingga pergantian provider via `setProvider()` tetap mempertahankan subscriber UI.
  - `FinanceRepository`, `PricingRepository`, dan `UserRepository` meneruskan `subscribe()` langsung ke `this.provider.subscribe(...)` tanpa himpunan perantara; akibatnya pemanggilan `setProvider()` tidak otomatis memindahkan subscriber lama.

### 2.2 Perbandingan Pola Transport (`Repository + ApiProvider` vs. `Direct Fetch`)

| Store / Adapter Klien | Jalur Transport Aktual | Header Auth Dibaca | Mekanisme Timeout / Abort | Evidence |
|---|---|---|---|---|
| **`orderStore` → `orderRepository` → `ApiOrderProvider`** | `Repository` + `ApiProvider`, **kecuali** `verifyOrderCostAsync` & `approveDocumentsAsync` memanggil `fetchWithTimeout` langsung di `orderStore.ts` (`L1376, L1429`) dan memanggil `provider.applyServerOrderSnapshot()`. | `apiOrderProvider` & `verifyOrderCostAsync`: `auth_token` \|\| `sun89_auth_token`; `approveDocumentsAsync`: **`auth_token` saja**. | `GET refresh`/`init`: `AbortController` tanpa timeout; Aksi async (`addOrderAsync`, `updateOrderAsync`, `advance`, dll.): `fetchWithTimeout(..., 15000)`; `updateOrder` & `deleteArchivedOrder`: raw `fetch` tanpa timeout. | `apiOrderProvider.ts:214–1482`, `orderStore.ts:1376–1538` |
| **`financeStore` → `financeRepository` → `ApiFinanceProvider`** | `Repository` + `ApiProvider` untuk invoice/kas/profit/void, **kecuali** modul *Reimbursement* (`L4032–4283`) yang melakukan `fetch` langsung di `financeStore.ts`. | **`auth_token` saja** (tidak membaca `sun89_auth_token`). | `recordPayment`, `payoutCashback`, `void*`, `updateKas*`, `*Async`: `fetchWithTimeout(..., 15000)`; refresh sekunder: `10000ms`; `initFromApi`, `addKasKantor`, `addPengeluaran`, `deleteKas*`, & seluruh reimbursement: raw `fetch` tanpa timeout. | `apiFinanceProvider.ts:256–1715`, `financeStore.ts:4032–4283` |
| **`pricingStore` → `pricingRepository` → `ApiPricingProvider`** | `Repository` + `ApiProvider` (+ `batchReplicate`, `samsat-offices`, `samsat-tariffs`). | **`auth_token` saja**. | **Tidak ada timeout/abort** (semua raw `fetch`). | `apiPricingProvider.ts:72–599` |
| **`documentRepository` → `ApiDocumentProvider`** | `Repository` + `ApiProvider`. | `auth_token` \|\| `sun89_auth_token`. | `uploadDocument`: `fetchWithTimeout(..., 25000)`; `delete`, `ticket`, `linkOrder`: `15000ms`; `GET` metadata: raw `fetch`. | `apiDocumentProvider.ts:21–210` |
| **`karyawanPenggunaAdapter` → `userRepository` / `ApiEmployeeProvider`** | Gabungan `UserRepository` (`ApiUserProvider`) + `ApiEmployeeProvider`. | **`auth_token` saja**. | `authenticateDetailed`: manual `AbortController` `15000ms`; seluruh metode lain: raw `fetch`. | `apiUserProvider.ts:36–366`, `apiEmployeeProvider.ts:43–229` |
| **`serviceStore`, `estimationStore`, `paymentMethodStore`, `notificationSettingsStore`, `permissionStore`, `auditLog`** | **Bypass Penuh (Direct Fetch):** Tanpa `Repository` maupun `ApiProvider`. | `serviceStore` & `permissionStore`: `auth_token` \|\| `sun89_auth_token`; lainnya **`auth_token` saja**. | **Tidak ada timeout** (semua raw `fetch`); `estimationStore` mengurutkan request mutasi lewat `writeQueues` per `templateId`. | `serviceStore.ts:259`, `estimationStore.ts:258`, `paymentMethodStore.ts:106`, `permissionStore.ts:560` |

---

## 3. Klasifikasi Pola Mutasi Klien (*Optimistic, Pessimistic & Fire-and-Forget*)

### 3.1 *Optimistic WITH Rollback* (Ubah Memori → Request → Pulihkan bila Gagal)
- **`ApiOrderProvider.syncOrderToBackend` & `orderStore.addOrderAsync`:** Menyisipkan order sementara ke `activeOrders` dan invoice sementara ke `financeStore.addInvoice`; jika `POST /api/orders` gagal, entri sementara dihapus (*anti-ghost rollback*); jika sukses, nomor sementara (`tempOrderNo`) direkonsiliasi ke nomor server (`canonicalOrderNo`).
- **`ApiFinanceProvider.addKasKantor` & `addKasMessenger`:** Menyisipkan item ber-ID negatif sementara (`nextOptimisticId--`) ke `pendingKas*`, mengonfirmasi via `commitOptimisticAddition()`, atau mengembalikan via `rollbackOptimisticAddition()` saat error HTTP maupun `payload.success === false`.
- **`ApiPricingProvider.updateSamsatItem` & `updateServicePricing`, serta `ApiUserProvider.createUser/updateUser/deleteUser`:** Memutakhirkan array lokal terlebih dahulu dan mengembalikan snapshot lama di blok `catch` *(catatan: pada respons HTTP 200 dengan `payload.success === false` di `addPengeluaran` & `ApiUserProvider`, rollback `.catch` tidak terpicu)*.
- **`estimationStore` (wrapper sinkron seperti `toggleComponent`, `updateTemplateParams`):** Memutakhirkan cache lokal lalu menaruh tugas ke `enqueueTemplateWrite()`, melakukan rollback hanya bila `this.writeSeq.get(templateId) === expectedSeq` agar rollback permintaan usang tidak menimpa editan terbaru.

### 3.2 *Optimistic WITHOUT Rollback* & *Fire-and-Forget*
- **`ApiOrderProvider.updateOrder` (jalur non-async):** Memutakhirkan memori seketika, mengirim `PUT /api/orders/:orderNo` tanpa *rollback* bila gagal (hanya `toast.error`).
- **`ApiOrderProvider.deleteArchivedOrder` & `clearArchivedOrders`:** Menghapus data memori lalu menelan error (`.catch(() => {})`).
- **`financeStore.deleteContractData` & `updateContractData`:** Memutasi langsung `contractDatasets`, `invoices`, dan `provider.activeOrders`/`archivedOrders` sebelum menjalankan `orderRepository.deleteOrder` / `updateOrder` tanpa *rollback*.
- **`karyawanPenggunaAdapter.addKaryawan`/`updateKaryawan` & `ManajemenPengguna.tsx` (`activate`/`deactivate`) & `Profile.handleSave`:** Menjalankan mutasi API tanpa `await` dan langsung menampilkan `toast.success` di UI.
- **`auditLog.log()` (`auditLog.ts:148–159`):** Mengirim `POST /api/audit-logs` secara *fire-and-forget* dengan `.catch(() => {})`.

### 3.3 *Pessimistic* (Ubah State Klien Hanya Setelah Konfirmasi Server)
- Seluruh operasi `*Async` di `ApiOrderProvider` (`updateOrderAsync`, `verifyOrderAsync`, `advanceOrderAsync`, `rollbackOrderAsync`, `archiveOrderAsync`, `deleteOrder`, `cancelOrder`, `verifyPaymentAsync`), `orderStore.verifyOrderCostAsync`/`approveDocumentsAsync`, aksi keuangan di `ApiFinanceProvider` (`recordPayment`, `payoutCashback`, `completeCashback`, `voidInvoicePayment`, `voidCashbackPayout`, `addKas*Async`, `updateKas*`, `deleteKas*`, `deletePengeluaran`), seluruh mutasi `ApiEmployeeProvider`, `serviceStore`, `paymentMethodStore`, `permissionStore`, `notificationSettingsStore`, `financeStore` (*reimbursements*), serta `estimationStore.*Async`.

### 3.4 Operasi Lokal-Saja (*No Backend Persistence*)
- `financeStore.processRefund`, `addInvoice`, `updateInvoice`, `deleteInvoice`, dan `updatePengeluaran` (hanya mengubah array di memori frontend), serta toggle **2FA OTP** di `Settings.tsx` (`useState(false)` lokal).

---

## 4. Sinkronisasi Antar-Store, Transformasi & Penyimpanan Browser

1. **Sinkronisasi Dua Arah `orderStore` ↔ `financeStore`:**
   - `OrderStore` mendaftar pada `financeStore.onPaymentSync()` (`orderStore.ts:118–134`) untuk meneruskan pembaruan pembayaran ke order lokal.
   - `OrderStore.syncFinalCostToFinance()` memperbarui invoice di `financeStore.updateInvoiceFromOrder()` secara langsung tanpa memicu ulang `notifyPaymentSync` agar tidak terjadi *echo-back PUT* (`financeStore.ts:1654–1655`).
   - `FinanceStore` berlangganan `orderRepository.subscribe()` (`financeStore.ts:176–178`) agar halaman *Data Penjualan* memproyeksikan perubahan order via `projectOrderToContractRow()` secara reaktif. *(Catatan:* `financeStore.addContractDataAsync` mengecek `orderAsyncCreator`, namun `orderStore` hanya mendaftarkan `setOrderCreator` sinkron sehingga jalur async selalu jatuh ke cabang fallback `orderRepository.saveOrderAsync` + `this.addInvoice`).
2. **State `localStorage`, `BroadcastChannel` & `CustomEvent`:**
   - **`localStorage`:** `"auth_token"`, `"sun89_auth_token"` *(hanya dibaca sebagian modul)*, `"auth_user"`, `"sun89_sync_pulse"`, `"sun89_read_notification_ids"`, dan `"payout_intents"`.
   - **`BroadcastChannel("sun89_order_sync")`:** Menyiarkan `MUTATION_PULSE` (throttle `300ms`, proteksi `CLIENT_TAB_ID` & `isReceivingRemotePulse`).
   - **`CustomEvent`:** `"sun89_auth_unauthorized"` (dipicu pada HTTP `401` oleh API provider & `parseApiErrorResponse`, didengarkan oleh `App.tsx:379`); sementara `"sun89_order_mutated"` didengarkan oleh `LiveSyncManager` (`useLiveSync.tsx:97, 266`), namun inspeksi statis tidak menemukan pemanggil `dispatchEvent(new CustomEvent("sun89_order_mutated"))` di folder `src/` (*dead listener*).

---

## 5. Diagram Aliran Data Frontend (Mermaid)

```mermaid
flowchart LR
    COMP["UI Components + useActionFeedback (inFlightKeysRef)"]
    BOOT["App.tsx (localStorage -> GET /auth/me -> permissionStore.initFromApi)"]

    subgraph STORES["Singleton Stores & Adapters"]
        ORD_S["orderStore"]
        FIN_S["financeStore (subscribe orderRepo + payoutIntentManager)"]
        DIR_S["serviceStore / estimationStore / paymentMethodStore / permissionStore / notificationSettingsStore"]
    end

    subgraph TRANS["Jalur Transport & Timeout"]
        ORD_P["OrderRepo -> ApiOrderProvider (15s timeout pada *Async; raw fetch pada refresh/sync updateOrder)"]
        FIN_P["FinanceRepo -> ApiFinanceProvider (15s timeout pada pay/payout/void/Async; raw fetch pada addKas/Pengeluaran)"]
        RAW["Direct fetch() / fetchWithTimeout() dari Store"]
    end

    API["Express API (/api/*)"]

    BOOT -->|"Fail-closed unlock"| STORES
    COMP -->|"Submit + Hook Guard"| STORES
    ORD_S <-->|"onPaymentSync & updateInvoiceFromOrder"| FIN_S
    ORD_S --> ORD_P --> API
    ORD_S -.->|"verify-cost & approve-docs bypass"| RAW
    FIN_S --> FIN_P --> API
    FIN_S -.->|"reimbursements bypass"| RAW
    DIR_S -.->|"Direct fetch bypass"| RAW --> API
    API -->|"HTTP 401 -> CustomEvent sun89_auth_unauthorized"| BOOT
```
