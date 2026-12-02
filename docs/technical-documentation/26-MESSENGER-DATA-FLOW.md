# 26 — Aliran Data Messenger (*Messenger Data Flow*)

> **Basis Bukti:** Inspeksi statis pada Frontend (`src/app/data/messengerTaskAdapter.ts`, `src/data/api/apiOrderProvider.ts`, `src/data/api/apiMessengerProvider.ts`, `src/app/data/financeStore.ts`, `src/app/components/messenger/*`, `src/app/components/MessengerTask.tsx`, `MessengerHistory.tsx`) dan Backend (`server/src/routes/messengerRoutes.ts`, `orderRoutes.ts`, `server/src/controllers/messengerController.ts`, `orderController.ts`, `server/src/services/messengerService.ts`, `orderService.ts`, `dbMessengerRepository.ts`, `dbFinanceRepository.ts`).

---

## 1. Sumber Data & Pipeline Pengambilan Tugas (`getMyTasks` & Adapter)

1. **Rute Ambil Data Berbasis Peran (`apiOrderProvider.ts:232–265`):**
   - Ketika `getCurrentUserRole() === "messenger"`, `ApiOrderProvider` memanggil **`GET /api/messenger/my-tasks`** (bukan `GET /api/orders`).
   - Untuk riwayat & daftar kurir, `MessengerHistory.tsx` & adapter memanggil `ApiMessengerProvider` (`GET /api/messenger/history` & `GET /api/messenger/messengers`).
2. **Transformasi Backend pada `MessengerService.getMyTasks()` (`messengerService.ts:1180–1254`):**
   - Membaca seluruh order aktif dari `dbOrderRepository.getActiveOrders()` (yang mem-parse `orders.data_json` + kolom proyeksi SQL). *(Tabel `messenger_tasks` tidak dibaca maupun ditulis di runtime operasional).*
   - Menyaring order berdasarkan kepemilikan `user.employeeId` (`assignedMessengerId`, `samsatMessengerId`, `samsatPickupMessengerId`, `deliveryMessengerId`) atau kelayakan open pool (`isOrderEligibleForMessengerOpenPool`, Stage 2, 4, 7 tanpa kurir/lock).
   - Untuk Stage 4 (`samsatStatus !== "Selesai"`), menjalankan `syncOrderActiveSamsatComponents()` **di memori** untuk menghidrasi komponen aktif bila belum lengkap.
   - **Sanitasi Pendapatan Perusahaan (`L1241–1247`):** Memaksa `biayaJasa = 0` dan `finalBiayaJasa = 0` sebelum mengirim payload JSON ke klien kurir.
3. **Transformasi Klien (`messengerTaskAdapter.ts:124–481, 3296–3415`):**
   - `deriveSingleTaskFromOrder()` memetakan `OperationalOrder` → `MessengerTaskItem` (`keteranganTugas` berdasar `currentStep` & `samsatStatus`, `resolveStageMessengerIdentity()`, `statusCode`, `acceptanceStatus`, `lifecycleStatus`, `componentProgress`).
   - `calculateComponentSyncUpdates()` mengagregasi `messengerComponentProgress` ke `finalMutasiKeluar`, `finalMutasiMasuk`, dan `customCostItems`.

---

## 2. Aliran Mutasi Tugas Kurir pada `orders.data_json`

Aplikasi menerapkan **dua jalur API berbeda** tergantung jenis mutasi tugas kurir:

| Jenis Aksi | Jalur Frontend → Endpoint | Pola State Klien | Mutasi Data pada `orders` (`data_json` & Relasi) | Evidence |
|---|---|---|---|---|
| **Accept / Decline / Reassign / Status** | `messengerTaskAdapter.*Action` → `POST /api/orders/:orderNo/tasks/:taskType/{accept,decline,reassign,status}` | **Pesimistis** saat ada token → `applyServerSnapshot()` *(fallback lokal jika offline/tanpa auth)* | Memutasi `taskAcceptance[taskType]` (`PENDING` / `ACCEPTED` + `isLocked` / `DECLINED`), ID/nama kurir tahap terkait, & `messengerTimeline`. | `orderService.ts:3017–3499, 5232` |
| **Start / Release / Complete Pickup, Samsat, Jemput Hasil & Delivery** | `messengerTaskAdapter.*Action` → `POST /api/orders/:orderNo/{pickup,samsat,samsat-pickup,delivery}/{start,release,complete,kendala,recover,subprogress}` | **Pesimistis** → tunggu HTTP 200 → `applyServerSnapshot()` | Memutasi flag lapangan di `data_json` (`pickupCompleted`, `samsatStatus`, `samsatCompletedCycle`, auto-spawn `Jemput Hasil Samsat` di `taskAcceptance`, `samsatPickupStatus`, `deliveryStatus`, `isReceived`), `messengerTimeline`, & `audit_logs`. **Tidak memajukan `current_step` order.** | `orderService.ts:3544–4780, 5012` |
| **Ubah Harga / Tambah / Hapus / Selesai Komponen Samsat & Checklist** | `updateMessengerComponent`, `addSamsatComponentToOrder`, `updateMessengerComponentPrice`, `deleteSamsatComponentFromOrder` → `orderStore.updateOrder` → `PUT /api/orders/:orderNo` | **Optimistik tanpa rollback** (*background PUT*) | Server menjalankan whitelist `allowedMessengerFields`, memblokir catatan bebas (`400`/`403`), menulis `messengerComponentProgress` + `customCostItems` ke `data_json`, serta mencatat perubahan harga ke `order_cost_revisions` (`sourceLayer: "MESSENGER"`). | `messengerTaskAdapter.ts:3420–4209`, `orderService.ts:1376–1796` |

---

## 3. Aliran Data Pengajuan Biaya & Reimbursement (`messenger_reimbursements` → `kas_messenger`)

1. **Direct Fetch Store (`financeStore.ts:4032–4283`):** Seluruh operasi reimbursement (`refreshReimbursements`, `submitReimbursement`, `reviewReimbursement`, `payReimbursement`, `voidReimbursement`) memanggil raw `fetch()` langsung ke `/api/messenger/reimbursements*` (melewati `FinanceRepository` & `ApiFinanceProvider`).
2. **Submit (`POST /api/messenger/reimbursements`):** Lampiran foto struk dikodekan di browser melalui `FileReader.readAsDataURL` dan dikirim pada JSON body (`receiptUrl`). Server menolak kategori pajak/Samsat (`isSamsatOrTaxCategory`), men-serialize `items` ke kolom `items_json` pada `messenger_reimbursements` (`dbMessengerRepository.ts:80, 138, 180`), dan memberi ID `REIMB-NNN`.
3. **Review (`PATCH /api/messenger/reimbursements/:id/review`):** Memperbarui `status` (`Disetujui`/`Ditolak`/`Sedang Ditinjau`), `approved_amount`, `rejected_amount`, dan `approved_by_employee_id`.
4. **Pencairan Dana (`POST /api/messenger/reimbursements/:id/pay`) & Void (`POST .../void`):**
   - Inside `runInTransaction` (`messengerService.ts:752–891`): memeriksa idempotensi net `SUM(kredit) - SUM(debit) <= 0` di `kas_messenger`, lalu memanggil `dbFinanceRepository.addKasMessenger()` untuk menyisipkan baris **Kredit (`out = amountToPay`, `payment_method_id = NULL`, `reimbursement_id = id`)** ke `kas_messenger`, menghitung ulang kolom `total` (saldo berjalan per `messenger_id`), dan menyinkronkan `status = "Dibayar"` + `kas_messenger_id` pada `messenger_reimbursements`. **`kas_kantor` tidak disentuh.**
   - `voidReimbursement` (`administrator`-only) menulis baris **Debit pembalik** (`in = amountPaid`, kategori `Reimbursement Reversal`) ke `kas_messenger` dan mengembalikan status klaim ke `"Disetujui"`.

---

## 4. Trace Table: Penyelesaian Tugas Kurir (*Messenger Task Complete*)

| Step | Layer | Source | Action | Data | Destination | Persistence | Evidence |
|---|---|---|---|---|---|---|---|
| 1 | UI Component | `MessengerMobileTaskDetail` / `MessengerSamsatView` / `MessengerJemputHasilDetailView` | Klik tombol selesai tugas | `orderNo`, `(tak ada note bebas untuk messenger)` | Fungsi adapter terkait | Transient UI State | `MessengerSamsatView.tsx`, `MessengerJemputHasilDetailView.tsx` |
| 2 | Adapter | `messengerTaskAdapter.ts` | Cek ownership, komponen Samsat / status kendala, kirim `POST` | `{}` *(kurir)* atau `{ note, takeover, receiverName }` *(Admin)* | `/api/orders/:orderNo/{pickup,samsat,samsat-pickup,delivery}/complete` | HTTP POST | `messengerTaskAdapter.ts:1438, 1763, 2963, 4434` |
| 3 | Route & Controller | `orderRoutes.ts`, `orderController.ts` | Auth + `requireRoles` + `requirePermission` + tolak catatan bebas kurir (`400`) | Verified `req.user` | `orderService.complete*` | — | `orderRoutes.ts:312–376`, `orderController.ts:558–739` |
| 4 | Service + DB TX | `orderService.ts`, `dbOrderRepository.ts` | `BEGIN IMMEDIATE`, cek idempoten & `samsatCycle`, update `data_json` | `pickupCompleted` / `samsatStatus='Selesai'` + spawn `Jemput Hasil` / `samsatPickupStatus` / `deliveryStatus='Dokumen Diserahkan'` + `messengerTimeline` + `audit_logs` | SQLite (`orders.data_json`, `audit_logs`) *(bukan `messenger_tasks`)* | Persisten SQLite WAL | `orderService.ts:3656–4278, 4654–4780` |
| 5 | Client Sync | `messengerTaskAdapter.ts`, `apiOrderProvider.ts` | Terima `data.data` (`OperationalOrder`) & timpa snapshot order | `applyServerSnapshot(orderNo, serverOrder)` → `notify()` | Cache `ApiOrderProvider` & UI | Memori Klien | `apiOrderProvider.ts` |

---

## 5. Diagram Aliran Data Messenger (Mermaid)

```mermaid
flowchart TB
    ORD_DB[("SQLite: orders (data_json)")] -->|"getActiveOrders() + strip biayaJasa=0"| MSG_SVC["MessengerService.getMyTasks()"]
    MSG_SVC -->|"GET /api/messenger/my-tasks"| ADPT["messengerTaskAdapter.ts (deriveSingleTaskFromOrder)"]
    ADPT --> WS["MessengerWorkspace UI"]

    WS -->|"Start/Complete/Release/Accept/Kendala"| POST_T["POST /api/orders/:orderNo/..."]
    WS -->|"Edit Harga/Komponen Samsat"| PUT_T["PUT /api/orders/:orderNo (Whitelist Messenger)"]
    POST_T & PUT_T --> OS_SVC["OrderService -> BEGIN IMMEDIATE -> Update orders.data_json (+ order_cost_revisions)"]
    OS_SVC -->|"Server Order Snapshot"| ADPT

    WS -->|"Direct fetch POST /reimbursements (base64 receipt)"| REIMB_SVC["MessengerService (dbMessengerRepository)"]
    REIMB_SVC -->|"Write items_json"| REIMB_DB[("SQLite: messenger_reimbursements")]
    REIMB_SVC -->|"pay / void -> Kredit/Debit & recalc total"| KM_DB[("SQLite: kas_messenger (Bukan kas_kantor)")]
```
