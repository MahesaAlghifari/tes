# 15 — Alur Kerja Messenger (*Messenger Workflow*)

> **Basis Bukti:** Inspeksi statis Frontend (`src/app/components/MessengerTask.tsx`, `src/app/components/MessengerHistory.tsx`, `src/app/components/messenger/*`, `src/app/data/messengerTaskAdapter.ts`, `src/data/api/apiOrderProvider.ts`, `src/data/api/apiMessengerProvider.ts`, `src/domain/messenger/types.ts`) dan Backend (`server/src/routes/messengerRoutes.ts`, `server/src/routes/orderRoutes.ts`, `server/src/controllers/messengerController.ts`, `server/src/controllers/orderController.ts`, `server/src/services/messengerService.ts`, `server/src/services/orderService.ts`, `server/src/repositories/dbMessengerRepository.ts`, `server/src/database/schema.ts`).

---

## 1. Arsitektur Sumber Data: `orders.data_json` vs. Tabel `messenger_tasks`

Hasil inspeksi membuktikan fakta arsitektural penting mengenai bagaimana tugas kurir bekerja di runtime aktual:

1. **Sumber Kebenaran Operasional Tugas (`orders.data_json` + `OrderService`):**
   - Seluruh tugas kurir (`Jemput Dokumen`, `Proses Samsat`, `Jemput Hasil Samsat`, `Pengantaran Dokumen`) **diturunkan secara dinamis dari baris tabel `orders` (`orders.data_json`)**, bukan dari tabel relasional `messenger_tasks`.
   - **Di Backend:** `MessengerService.getMyTasks()` (`server/src/services/messengerService.ts:1180–1254`) membaca `dbOrderRepository.getActiveOrders()`, menyaring tugas milik kurir + tugas *open pool* (`isOrderEligibleForMessengerOpenPool`, `L1122–1173`), dan men-strip nilai `biayaJasa`/`finalBiayaJasa` menjadi `0` sebelum dikirim ke kurir. Riwayat tugas kurir (`getAllCompletedTasksInternal`, `L897–1091`) juga ditarik dari `orders` aktif & arsip. Seluruh mutasi tugas dieksekusi di `OrderService` (`orderService.ts:2955–5495`).
   - **Di Frontend:** Saat peran adalah `"messenger"`, `apiOrderProvider` memanggil `GET /api/messenger/my-tasks` (`apiOrderProvider.ts:232–265`), lalu `messengerTaskAdapter.ts` (`deriveSingleTaskFromOrder`, `deriveMessengerTasksFromOrders`, `getMessengerTasksForEmployee`, `getAvailableUnassignedTasks`) membentuk daftar tugas.
2. **Tabel SQLite `messenger_tasks` & `order_messenger_tasks` (Tidak Dipakai Runtime Operasional):**
   - Tabel `messenger_tasks` terdefinisi di `schema.ts:776–791`, namun **tidak ada service/controller/repository operasional yang membaca atau menulisnya** (hanya dipakai saat synthetic seed, `transactionResetService.ts`, dan `permanentErasureService.ts`). `dbOrderRepository.hardDeleteOrder()` (`dbOrderRepository.ts:936`) juga melakukan cleanup `DELETE FROM order_messenger_tasks` dalam blok `try/catch` walau tabelnya tidak ada di `schema.ts`.
3. **Tabel Khusus Reimbursement & Kas Kurir (`Confirmed Active`):**
   - Klaim biaya operasional kurir menggunakan tabel SQLite `messenger_reimbursements` dan `kas_messenger` melalui `dbMessengerRepository.ts` dan `messengerService.ts`.

---

## 2. Permukaan UI & Pemisahan Workspace Kurir vs. Monitoring Admin

- **Workspace Khusus Kurir (`src/app/components/messenger/MessengerWorkspace.tsx`, `App.tsx:460–503`):**
  - Antarmuka *mobile-first* terisolasi tanpa sidebar admin.
  - Terdiri dari header atas (`HeaderReloadButton`, Dashboard `MessengerDashboardView`, Settings, Profile `MessengerProfileView`) dan **4 tab navigasi bawah** (disembunyikan otomatis saat membuka detail penuh Samsat atau Jemput Hasil, `L260`):
    1. **`daftar-tugas`** → `MessengerPoolTasksView.tsx` (tugas ditugaskan langsung & kolam terbuka).
    2. **`antar-jemput`** → `MessengerDeliveryPickupView.tsx` + `MessengerMobileTaskDetail.tsx` + `MessengerJemputHasilDetailView.tsx`.
    3. **`samsat`** → `MessengerSamsatView.tsx` (daftar & detail eksekusi proses Samsat).
    4. **`reimbursement`** → `MessengerReimbursementView.tsx` (pengajuan & riwayat klaim biaya kurir).
- **Monitoring & Kendali Admin/SVP (`MessengerTask.tsx` & `MessengerHistory.tsx`):**
  - Admin/SVP melihat seluruh tugas lapangan dari `MessengerTask.tsx` (`/messenger/tasks`) untuk melakukan penugasan (*Assign*), penugasan ulang (*Reassign*), dan pengambilalihan (*Takeover*), serta meninjau riwayat per kurir di `MessengerHistory.tsx` (`/messenger/history`).

---

## 3. Jenis Tugas, Enum Status & Aturan Penerimaan

### 3.1 Empat Jenis Tugas Kurir (`MessengerTaskType`, `src/domain/messenger/types.ts:8`)

| Jenis Tugas | Tahap Order Terkait | Kondisi Kemunculan di Adapter / Pool |
|---|---|---|
| **`Jemput Dokumen`** | Step 2 (`Penjadwalan`) | Order `Antar Jemput` belum selesai penjemputan (`!pickupCompleted`). |
| **`Proses Samsat`** | Step 4 (`Proses Samsat`) | Order di Step 4 dengan `samsatStatus !== "Selesai"`. |
| **`Jemput Hasil Samsat`** | Step 4 (`Proses Samsat`) | Muncul otomatis segera setelah `samsatStatus === "Selesai"` untuk mengantar hasil dari Samsat kembali ke kantor. |
| **`Pengantaran Dokumen`** | Step 7 (`Pengantaran`) | Order di Step 7 menunggu/sedang diantar ke pelanggan. |

### 3.2 Status Acceptance, Siklus Tugas & Komponen Samsat

- **Acceptance Status (`order.taskAcceptance[taskType]`, `types.ts:11`):** `"PENDING" | "ACCEPTED" | "DECLINED" | "SUPERSEDED"` (plus `"COMPLETED"` saat tugas selesai).
  - Penugasan baru / release ke pool → `PENDING` (`isLocked: false`).
  - Kurir klik Terima/Ambil → `ACCEPTED` (`isLocked: true`; untuk `Jemput Hasil Samsat`, otomatis mengubah `samsatPickupStatus = "Sedang Jemput Dokumen Samsat"`).
  - Kurir klik Tolak → `DECLINED` (`isLocked: false`, menghapus ID/nama kurir dari order sehingga kembali ke pool).
  - Rollback Stage ke `<= Step 4` → menandai `Jemput Hasil Samsat` sebagai **`SUPERSEDED`** (`isLocked: true`) demi isolasi siklus (`orderService.ts:2479–2491`).
- **Task Lifecycle Status (`TaskLifecycleStatus`, `types.ts:14–21`):** `MENUNGGU_PENUGASAN` → `MENUNGGU_DITERIMA` → `DITERIMA` → `SEDANG_DIKERJAKAN` → `SELESAI` / `DIBATALKAN`. *(Catatan: nilai `MENUNGGU_TAHAPAN_BERIKUTNYA` didefinisikan di union type baris 19, namun tidak pernah dihasilkan oleh `deriveSingleTaskFromOrder`).*
- **Canonical Status Code (`MessengerTaskStatusCode`, `types.ts:24–29`):** `NOT_STARTED` / `READY` → `IN_PROGRESS` → `WAITING` (`"Pending"`, wajib `waitingReason`) → `COMPLETED`.
  - Endpoint generik `POST|PATCH /api/orders/:orderNo/tasks/:taskType/status` secara ketat **memblokir** loncat ke status terminal (`SELESAI`, `COMPLETED`, `DOKUMEN_SUDAH_TERSEDIA`, `DOKUMEN_DISERAHKAN`, `DOKUMEN_SAMSAT_DITERIMA_DI_KANTOR`, `DIBATALKAN`, `CANCELLED` → `400 INVALID_STATUS_TRANSITION`, `orderService.ts:5267–5305`). Penyelesaian wajib melalui endpoint `/pickup/complete`, `/samsat/complete`, `/samsat-pickup/complete`, atau `/delivery/complete`.
- **Samsat Component Status (`MessengerComponentStatus`, `types.ts:41–46`):** `NOT_STARTED` | `IN_PROGRESS` | `WAITING` *(wajib memilih `SAMSAT_WAITING_REASONS` lewat `MessengerWaitingReasonDialog.tsx`)* | `COMPLETED` | `NOT_REQUIRED`.

---

## 4. Alur Kerja Terpisah per Sub-Domain Messenger

### 4.1 Daftar Tugas (*Pool & Direct Assignment* — `MessengerPoolTasksView.tsx`)

1. Menggabungkan tugas langsung yang menunggu penerimaan (`directPendingTasks`) dan tugas tanpa kurir di kolam terbuka (`openAvailableTasks`), dengan filter chip (`ALL`, `Jemput Dokumen` [termasuk `Jemput Hasil Samsat`], `Proses Samsat`, `Pengantaran Dokumen`).
2. Membuka detail tugas menampilkan info klien, tautan Google Maps (`resolveTaskMapsLocation`), daftar syarat dokumen layanan (*read-only*), serta jadwal/tenggat.
3. **Aksi Kurir:**
   - **`Tolak Tugas`** (jika status `PENDING` langsung ditugaskan kepadanya) → `POST /api/orders/:orderNo/tasks/:taskType/decline`.
   - **`Terima Tugas Ini` / `Ambil Tugas Ini`** → `POST /api/orders/:orderNo/tasks/:taskType/accept` (`409 TASK_ALREADY_ACCEPTED` jika diambil kurir lain lebih dulu). Setelah diterima, UI otomatis berpindah ke tab **`samsat`** atau **`antar-jemput`** (`MessengerPoolTasksView.tsx:128–135`).

### 4.2 Antar / Jemput Berkas (`MessengerDeliveryPickupView`, `MessengerMobileTaskDetail`, `MessengerJemputHasilDetailView`)

#### A. Jemput Dokumen (Stage 2)
1. **Mulai Jemput (`POST /api/orders/:orderNo/pickup/start`):** Mengubah `messengerTaskStatus = "Sedang Dijemput"` dan mencatat `startedAt`.
2. **Release / Batal (`POST /api/orders/:orderNo/pickup/release`):** Mengembalikan tugas ke pool (`messenger = "Belum Ditugaskan"`, `acceptance = PENDING`).
3. **Selesai Jemput (`POST /api/orders/:orderNo/pickup/complete`):** Mengubah `pickupCompleted = true` dan `messengerTaskStatus = "Dokumen Sudah Tersedia"`. *(Catatan: UI kurir di `MessengerMobileTaskDetail.tsx` tidak merender checklist verifikasi maupun input foto, dan mengirim payload kosong `{}` sesuai kebijakan anti-catatan bebas).*

#### B. Jemput Hasil Samsat (Stage 4 Pasca-Samsat — `MessengerJemputHasilDetailView.tsx`)
Tampilan layar penuh terdedikasi dengan tepat **2 tombol aksi footer** tanpa kolom catatan teks:
1. **`Kendala` (`POST /api/orders/:orderNo/samsat-pickup/kendala`):** Mengubah `samsatPickupStatus = "Terkendala"` dan mengunci tombol penyelesaian hingga Admin/SVP memulihkannya.
2. **`Dokumen Diserahkan ke Kantor` (`POST /api/orders/:orderNo/samsat-pickup/complete`):** Mengubah `samsatPickupStatus = "Dokumen Samsat Diterima di Kantor"`, mencatat `samsatPickupCompletedAt`, dan menandai `taskAcceptance["Jemput Hasil Samsat"] = "COMPLETED"`. **Tidak otomatis memajukan order ke Stage 5** (`orderService.ts:4651`).

#### C. Pengantaran Dokumen (Stage 7)
1. **Mulai Antar (`POST /api/orders/:orderNo/delivery/start`):** Mengubah `deliveryStatus = "Sedang Diantar"` dan `messengerTaskStatus = "Dalam Proses"`.
2. **Release (`POST /api/orders/:orderNo/delivery/release`):** Mengembalikan tugas ke pool.
3. **Selesai Antar (`POST /api/orders/:orderNo/delivery/complete`):** Mengubah `deliveryStatus = "Dokumen Diserahkan"`, `isReceived = true`, `messengerTaskStatus = "Selesai"`, dan mengisi `tanggalDiterima`. Di `orderService.ts:4185`, karena UI kurir mengirim `{}`, `receiverName` otomatis jatuh ke `existing.receiverName || existing.customer`.

### 4.3 Proses Samsat (`MessengerSamsatView.tsx`)

1. **Mulai Proses Samsat (`POST /api/orders/:orderNo/samsat/start`):** Sebelum dimulai, komponen berstatus `"Menunggu Mulai Samsat"`. Memulai proses mengubah `samsatStatus = "Sedang Proses Samsat"` dan menyinkronkan daftar komponen aktif (`syncOrderActiveSamsatComponents`).
2. **Eksekusi Per Komponen:**
   - **Mulai Komponen + Estimasi Durasi (`POST /api/orders/:orderNo/samsat/subprogress`):** Kurir memilih preset (`< 30 Menit` s.d. `3 Hari` atau kustom `1–365` hari), memperbarui `messengerComponentProgress[id]` (`IN_PROGRESS`, `estimatedCompletedAt`).
   - **Kendala/Menunggu (`MessengerWaitingReasonDialog.tsx`):** Wajib memilih alasan terstruktur dari `SAMSAT_WAITING_REASONS` untuk menandai komponen `WAITING`.
   - **Tambah / Ubah Harga / Hapus Komponen (`PUT /api/orders/:orderNo`):** Perubahan harga oleh kurir memicu pencatatan ke `order_cost_revisions` dengan `sourceLayer: "MESSENGER"` dan `approvalStatus: "MENUNGGU_PERSETUJUAN"`.
   - **Selesai Komponen:** Mengubah komponen ke `COMPLETED` melalui `updateMessengerComponent` → `orderStore.updateOrder`.
3. **Simpan Progres atau Serahkan ke Tim (`POST /api/orders/:orderNo/samsat/release`):** Dapat mempertahankan penugasan (checkpoint timeline) atau melepaskan kembali ke pool tanpa menghilangkan progres komponen yang telah selesai.
4. **Selesaikan Proses Samsat & *Right of First Refusal* (`POST /api/orders/:orderNo/samsat/complete`):**
   - Backend memvalidasi via `validateSamsatCompletion()` (`orderService.ts:149–228`): seluruh komponen yang ada harus `COMPLETED` (`400 SAMSAT_COMPONENTS_INCOMPLETE` jika ada yang belum selesai).
   - Menetapkan `samsatStatus = "Selesai"`, `samsatCompletedCycle = currentCycle`, dan **secara atomik melahirkan tugas baru `"Jemput Hasil Samsat"` (`PENDING`)**.
   - Dialog konfirmasi di `MessengerSamsatView.tsx:585–636` memberi kurir **2 pilihan (*Right of First Refusal*)**:
     - **`"Saya Bawa ke Kantor"`:** Langsung memanggil `acceptMessengerTaskAction(orderNo, "Jemput Hasil Samsat")` lalu membuka tab `antar-jemput`.
     - **`"Biarkan di Kolam Tugas (Kurir Lain)"`:** Membiarkan tugas `Jemput Hasil Samsat` terbuka di pool untuk kurir lain.

### 4.4 Pengajuan Biaya / Reimbursement (`MessengerReimbursementView.tsx` + `messengerService.ts`)

1. **Pengajuan Kurir (`POST /api/messenger/reimbursements`):**
   - Kategori yang diizinkan (`types.ts:152–157`): `Bensin`, `Parkir`, `Tol`, `Transportasi`, `Biaya Operasional Lainnya`.
   - **Pemblokiran Kategori Pajak/Samsat (`isSamsatOrTaxCategory`, `messengerService.ts:112–133`):** Sistem menolak kategori terkait pajak/resmi Samsat (`samsat`, `pajak`, `pkb`, `swdkllj`, `pnbp`, `stnk`, `bpkb`, `tnkb`, `plat`, `mutasi`, `baliknama`, `bbn`, `denda pajak`) di tahap submit, review, dan payout (`400 FORBIDDEN_REIMBURSEMENT_CATEGORY`).
   - Bukti struk diunggah dari perangkat sebagai data URL base64 lewat `FileReader.readAsDataURL` ke `receipt_url`. Status awal = **`"Diajukan"`**.
2. **Review oleh Non-Kurir (`PATCH /api/messenger/reimbursements/:id/review`):**
   - Peran `administrator`, `admin`, `finance` dapat mengubah status menjadi `"Sedang Ditinjau"`, `"Disetujui"` (penuh atau parsial `approvedAmount <= amount`), atau `"Ditolak"`. Pengajuan yang sudah `"Dibayar"` atau `"Ditolak"` terkunci.
3. **Pencairan Dana (`POST /api/messenger/reimbursements/:id/pay`):**
   - Hanya dari status `"Disetujui"`. Mencatat mutasi **Kredit (`out`)** di tabel **`kas_messenger`** (`payment_method_id = NULL`, **tidak pernah memotong `kas_kantor`**), lalu mengubah status menjadi **`"Dibayar"`** dan menautkan `kas_messenger_id`.
4. **Void Reimbursement (`POST /api/messenger/reimbursements/:id/void`):**
   - **Khusus `administrator` (SVP)**. Mencatat jurnal balik **Debit (`in`)** pada `kas_messenger` dan mengembalikan status klaim menjadi `"Disetujui"`. *(Juga tersedia `DELETE /api/messenger/reimbursements/:id` khusus `administrator`)*.

---

## 5. Bukti Lapangan & Serah Terima Kembali ke Admin (*Handoff*)

### 5.1 Bukti Dokumen (*Evidence Upload*)
- Data domain mendukung `pickupProof.photoProofUrl`, `deliveryHandover.photoProofUrl`, `samsatPickupProof`, serta `MessengerComponentProgress.evidence`, dan seluruhnya dirender jika tersedia di detail riwayat `MessengerHistory.tsx` (`607–662`).
- **Realitas Implementasi UI Kurir Saat Ini:** Di tampilan mobile `MessengerMobileTaskDetail.tsx`, `MessengerSamsatView.tsx`, dan `MessengerJemputHasilDetailView.tsx`, **tidak ada input unggah berkas/foto** saat penyelesaian tugas kurir (hanya `MessengerReimbursementView.tsx` yang menyediakan input file gambar base64 untuk struk). Unggahan dokumen resmi `POST /api/documents/upload` saat ini dipicu dari antarmuka desktop (`OrderTracking.tsx`, `FinanceAddPage.tsx`, `FinanceContent.tsx`).

### 5.2 Handoff Kembali ke Admin & Takeover (`MessengerTask.tsx`)
- **Penyelesaian kurir tidak otomatis memajukan Stage order:**
  - `completePickupTask` → tetap di Stage 2 hingga Admin menekan *Lanjut* (`POST /advance` ke Stage 3 `Verifikasi Dokumen`).
  - `completeSamsatPickupTask` → tetap di Stage 4 hingga Admin menekan *Lanjut* (`POST /advance` ke Stage 5 `Verifikasi Ulang`).
  - `completeDeliveryTask` → menandai `deliveryStatus = "Dokumen Diserahkan"`, Admin menekan *Lanjut* (`POST /advance` ke Stage 8).
- **Pengecualian Admin Takeover (`MessengerTask.tsx:480–836`):** Admin/SVP yang mengambil alih dan menyelesaikan tugas jemput (Stage 2) atau antar (Stage 7, wajib isi `recipientName`) langsung memanggil `advanceOrderAsync()` untuk memajukan stage. Untuk tugas `Jemput Hasil Samsat` yang `Terkendala`, hanya Admin/SVP yang berwenang memulihkannya melalui `POST /api/orders/:orderNo/samsat-pickup/recover`.

---

## 6. Kebijakan & Exception Flows Khusus Messenger

| Exception / Aturan | Kode Error / Mekanisme | Efek pada Alur | Evidence |
|---|---|---|---|
| **Kebijakan Nol Catatan Bebas (`BD-WF-01`)** | `400 MESSENGER_NOTES_NOT_ALLOWED` / `403 FORBIDDEN` | Controller & `orderService` menolak setiap `note`/`notes`/`reason`/`catatanKendala` dari peran `messenger`. | `orderController.ts:361,500,563`, `orderService.ts:1410,3204,3671` |
| **Status `WAITING`/`Pending` tanpa Alasan Terstruktur** | `400 VALIDATION_ERROR` | Kurir wajib memilih alasan terstruktur (`waitingReason`) sebelum status `WAITING`/`Pending` diterima. | `MessengerWaitingReasonDialog.tsx`, `orderService.ts:5107,5328` |
| **Kendala `Jemput Hasil Samsat`** | `samsatPickupStatus = "Terkendala"`, `400 TASK_TERKENDALA` | Penyelesaian diblokir sampai Admin/SVP menjalankan `/samsat-pickup/recover`. | `orderService.ts:4464–4645, 4697` |
| **Rollback Order ke Stage `<= 4` (Isolasi Siklus)** | `taskAcceptance["Jemput Hasil Samsat"] = "SUPERSEDED"`, `400 TASK_SUPERSEDED` | `samsatCycle` bertambah +1; tugas siklus lama dikunci permanen agar kurir tidak menyelesaikan tugas usang. | `orderService.ts:2479–2491` |
| **Rebutan Pool / Klaim Ganda** | `409 TASK_ALREADY_ACCEPTED`, `403 FORBIDDEN` | Mencegah dua kurir mengklaim tugas sama atau memutasi tugas yang belum di-accept. | `orderService.ts:3055–3061` |
| **Komponen Samsat Belum Lengkap** | `400 SAMSAT_COMPONENTS_INCOMPLETE` | Memblokir `completeSamsatProcess` & `advance` Stage 4→5. | `orderService.ts:214, 3728` |
| **Klaim Kategori Pajak/Samsat di Reimbursement** | `400 FORBIDDEN_REIMBURSEMENT_CATEGORY` | Memblokir klaim uang jalan apabila berisi item/kategori biaya resmi Samsat atau pajak. | `messengerService.ts:426, 552, 790` |

---

## 7. Diagram Alur Siklus Tugas Kurir & Reimbursement (Mermaid)

```mermaid
flowchart TD
    POOL["Pool / Tugas Terassign (acceptance: PENDING)"] -->|"Kurir: Accept"| ACC["ACCEPTED (isLocked=true)"]
    POOL -->|"Kurir: Decline"| DEC["DECLINED -> Kembali ke Pool"]
    ACC -->|"Jemput / Antar: Release"| POOL

    ACC -->|"Stage 2: pickup/start -> pickup/complete"| P_DONE["pickupCompleted=true (Menunggu Admin Advance Stage 3)"]
    ACC -->|"Stage 4: samsat/start -> komponen selesai -> samsat/complete"| S_DONE["samsatStatus=Selesai + Spawn 'Jemput Hasil Samsat'"]

    S_DONE -->|"Pilih: Saya Bawa ke Kantor"| JH_ACC["Jemput Hasil Samsat (ACCEPTED -> Sedang Jemput)"]
    S_DONE -->|"Pilih: Biarkan di Pool"| JH_POOL["Jemput Hasil Samsat (Pool PENDING)"]
    JH_POOL -->|"Kurir Lain Accept"| JH_ACC

    JH_ACC -->|Kendala| JH_ERR["Terkendala (Diblokir -> Wajib Admin /recover)"]
    JH_ERR -->|"Admin/SVP /recover"| JH_ACC
    JH_ACC -->|"Dokumen Diserahkan ke Kantor"| JH_DONE["Dokumen Samsat Diterima di Kantor (Menunggu Admin Advance Stage 5)"]

    ACC -->|"Stage 7: delivery/start -> delivery/complete"| D_DONE["deliveryStatus=Dokumen Diserahkan (Menunggu Admin Advance Stage 8)"]

    REIMB["Kurir Ajukan Reimbursement ('Diajukan')"] -->|"Admin/Finance/SVP Review"| REV{"Keputusan Review?"}
    REV -->|Ditolak| REJ["Ditolak (Terminal)"]
    REV -->|Disetujui| APP["Disetujui"]
    APP -->|"Bayar via kas_messenger Kredit (Admin/Finance/SVP)"| PAID["Dibayar"]
    PAID -->|"Void (SVP Only) + Kredit/Debit Pembalik kas_messenger"| APP
```

---

## 8. Ringkasan Evidence & Kepercayaan

- **Status Keseluruhan:** **Confirmed** — seluruh alur tugas kurir, aturan isolasi siklus, pelarangan catatan bebas, proses Samsat, dan reimbursement terverifikasi langsung pada source code.
- **Diskrepansi Kunci:**
  1. Tabel SQLite `messenger_tasks` dan `order_messenger_tasks` tidak digunakan oleh alur runtime operasional; seluruh tugas kurir berasal dari `orders.data_json`.
  2. UI kurir mobile saat ini tidak merender input unggah foto bukti jemput/Samsat/antar (`{} ` dikirim), kecuali foto struk base64 pada reimbursement.
  3. Nilai enum `MENUNGGU_TAHAPAN_BERIKUTNYA` didefinisikan di `src/domain/messenger/types.ts:19` namun tidak pernah dihasilkan di `messengerTaskAdapter.ts`.
