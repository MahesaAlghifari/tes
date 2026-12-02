# 59 — File Storage & Document Persistence

> **Fase Dokumentasi:** Phase H — Deployment & Environment Architecture  
> **Cakupan:** Arsitektur penyimpanan berkas lokal (`LocalDiskDocumentStorage`), batas ukuran upload lintas lapisan, keatomikan penulisan disk, pembersihan berkas yatim (*orphan files*) & `file_deletion_jobs`, mekanisme tiket akses dokumen *in-memory*, serta batasan penyimpanan pada produksi aktual.

---

## 1. Arsitektur Penyimpanan Berkas Lokal (`LocalDiskDocumentStorage`)

Seluruh dokumen operasional (KTP, STNK, BPKB, bukti transfer, foto avatar) disimpan pada sistem berkas lokal melalui [`server/src/storage/localDiskDocumentStorage.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/storage/localDiskDocumentStorage.ts) di direktori `CONFIG.UPLOAD_DIR` (default dev: `server/uploads`; target produksi: `/opt/admin-sun89/shared/uploads`).

```mermaid
flowchart LR
    Client["Admin / Public Client"] -->|"Multipart Upload"| ProxyLim["Nginx (10M) / Caddy (10MB)"]
    ProxyLim -->|"Forward ke :3001"| Multer["Multer + FileValidation (MAX_FILE_SIZE_BYTES, default 5MB)"]
    Multer -->|"Whitelist ext (.pdf .jpg .jpeg .png .webp)"| SaveFile["LocalDiskDocumentStorage.saveFile()"]
    SaveFile -->|"crypto.randomUUID() + SHA-256"| DiskWrite["fs.promises.writeFile (mode 0o640)"]
    SaveFile -->|"Metadata & SHA-256"| SQLiteMeta["Tabel documents di SQLite"]

    Client -->|"1. Request Preview/Download Ticket (JWT)"| TicketSvc["DocumentTicketService (In-Memory Map, TTL 60s)"]
    TicketSvc -->|"2. Stream via GET /api/documents/:id/stream?ticket=..."| GetStream["getReadStream() + Path Traversal Check"]
    GetStream --> DiskWrite
```

### 1.1 Mekanisme Keamanan Berkas & Isolasi Direktori (`localDiskDocumentStorage.ts:19-88`)
- **Nama Berkas Acak:** Nama berkas fisik dihasilkan dengan `crypto.randomUUID()` diikuti ekstensi hasil *whitelist* ketat (`Set([".pdf", ".jpg", ".jpeg", ".png", ".webp"])`), terpisah dari nama file asli pengguna yang hanya disimpan di metadata SQLite.
- **Pencegahan *Path Traversal* (`getFilePath`, `L33-56`):** Menolak string kosong, token `..`, `/`, `\`, dan null byte `\0`, serta memverifikasi `resolvedPath.startsWith(this.uploadDir + path.sep)`.
- **Permisi File & Direktori:** Direktori dibuat dengan mode `0o750` (`L26`), sedangkan berkas ditulis dengan mode `0o640` non-eksekutabel (`L80`). Reverse proxy Nginx (`location /uploads { deny all; return 404; }`) dan Caddy (`@denied_uploads path /uploads*; respond @denied_uploads 404`) memblokir akses HTTP langsung ke path `/uploads*`.

---

## 2. Alur Siklus Hidup Dokumen, Keatomikan & *Orphan Files*

```mermaid
stateDiagram-v2
    [*] --> ValidasiBuffer: Upload diterima (Multer Memory/Buffer)
    ValidasiBuffer --> DisimpanKeDisk: saveFile() writeFile langsung (mode 0o640)
    DisimpanKeDisk --> CommitDB: INSERT metadata + SHA-256 ke SQLite
    CommitDB --> Aktif: Siap diakses via DocumentTicketService
    DisimpanKeDisk --> FileYatim: Crash sebelum INSERT atau Public Order rollback (softDelete DB)
    Aktif --> SoftDeleted: Soft delete di DB
    SoftDeleted --> AntreanHapus: Permanent Erasure (hanya PERSONAL_AVATAR -> file_deletion_jobs)
    AntreanHapus --> TerhapusDariDisk: deleteFile() sinkron pasca-erasure atau retry endpoint manual
```

### Temuan Operasional & Celah Persistensi Penyimpanan
1. **Penulisan Non-Atomik Meskipun Berkomentar Atomik (`DEP-DISC-18`):**
   - Komentar pada [`localDiskDocumentStorage.ts:79`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/storage/localDiskDocumentStorage.ts#L79) menyebut *"Write file atomically to disk"*, namun baris `80` mengeksekusi `fs.promises.writeFile(destinationPath, buffer, { mode: 0o640 })` secara langsung ke path tujuan akhir (tanpa pola tulis ke berkas sementara lalu `rename()`). Jika proses *crash* di tengah penulisan, berkas terpotong dapat berada di `UPLOAD_DIR`.
2. **Ketidakseimbangan *Cleanup* Berkas Yatim (`DEP-DISC-18`):**
   - Pada skenario kegagalan/rollback transaksi publik atau re-upload, mekanisme hanya menandai `softDelete` di database tanpa menghapus file fisik maupun menyediakan *worker garbage collection* berkas yatim di disk.
   - Antrean `file_deletion_jobs` di [`permanentErasureService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/permanentErasureService.ts#L483) hanya mencakup kategori dokumen `PERSONAL_AVATAR`, dijalankan secara sinkron setelah *erasure*, hanya memiliki endpoint retry manual, dan tidak menerapkan batas `max_retries` secara otomatis di background worker.

---

## 3. Mekanisme Tiket Akses In-Memory (`DocumentTicketService`)

[`server/src/services/documentTicketService.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/services/documentTicketService.ts#L30-L100) menerbitkan tiket akses sementara (`tkt_<64 hex chars>`) agar token JWT tidak pernah dikirim pada URL query string *preview* (`<iframe>`) maupun *download*:
- **TTL & Batas Penggunaan:** Default TTL `CONFIG.TICKET_TTL_SECONDS` (60 detik; rentang validasi 10–300 detik). Operasi `"preview"` diberi `maxUses = 30` (untuk PDF/range request), sedangkan `"download"` diberi `maxUses = 1` (`L58`).
- **Pembersihan Memori:** Interval `setInterval(..., 30 * 1000)` dengan `timer.unref()` membersihkan tiket kedaluwarsa.
- **Implikasi Deployment (`DEP-DISC-19`):** Tiket dan riwayat konsumsi (`tickets` & `usedTickets`) disimpan sepenuhnya di **`Map` memori per proses Node.js**. Setiap kali layanan *restart* (`deploy.sh` atau *systemd restart*), seluruh tiket aktif yang baru diterbitkan dalam 60 detik terakhir langsung hangus (*invalid*), dan arsitektur ini membatasi sistem pada **satu proses pekerja tunggal** (tidak kompatibel dengan *load balancer* multi-instance atau PM2 cluster mode tanpa *shared store* seperti Redis/SQLite).

---

## 4. Batas Ukuran Payload Lintas Lapisan (`DEP-DISC-20`)

Terdapat ketidakselarasan batas ukuran *payload* upload di antara konfigurasi backend, proxy, dan endpoint multi-berkas:

| Lapisan | Batas Ukuran | Lokasi Definisi | Dampak Operasional |
| --- | --- | --- | --- |
| **Nginx Reverse Proxy** | `client_max_body_size 10M;` | [`deploy/nginx/admin-sun89.conf:48`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/nginx/admin-sun89.conf#L48) | Request multipart total > 10 MB langsung ditolak oleh Nginx dengan HTTP `413` sebelum menyentuh Express. |
| **Caddy Reverse Proxy** | `request_body { max_size 10MB }` | [`deploy/caddy/Caddyfile:20-22`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/caddy/Caddyfile#L20-L22) | Request multipart total > 10 MB langsung ditolak oleh Caddy sebelum menyentuh Express. |
| **Express JSON Parser** | `limit: "10mb"` | [`server/src/app.ts:80`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L80) | Hanya berlaku untuk body JSON (bukan multipart Multer). |
| **Backend Config (`MAX_FILE_SIZE_BYTES`)** | Default `5242880` (5 MB), divalidasi hingga **`52428800` (50 MB)** | [`server/src/config/env.ts:265-268,331`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/config/env.ts#L265-L268) | Apabila operator menyetel `MAX_FILE_SIZE_BYTES` di atas 10 MB (mis. 20–50 MB), upload tetap akan gagal di layer Nginx/Caddy (`10M`/`10MB`). |
| **Public Batch Upload Endpoint** | `upload.array("files", 12)` | `server/src/routes/publicRoutes.ts:46` | Unggahan publik hingga 12 berkas x 5 MB (maks 60 MB teoretis) atau 12 x 50 MB dapat menembus batas 10 MB proxy jika pengguna mengunggah beberapa dokumen sekaligus dalam 1 request. |

---

## 5. Ketidakpastian Infrastruktur Storage Aktual (`INFRA-UNK-10`)

Dari inspeksi statis repositori, kapasitas partisi disk target (`/opt/admin-sun89/shared/uploads`), jumlah total file pelanggan yang tersimpan, hak akses sistem berkas aktual, serta kecepatan pertumbuhan volume penyimpanan tidak dapat diverifikasi. Kesiapan direktori tulis hanya diuji saat runtime melalui `/api/health/ready` (`fs.accessSync(CONFIG.UPLOAD_DIR, fs.constants.W_OK)` di [`server/src/app.ts:125`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts#L125)).
