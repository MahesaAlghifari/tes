# 61 — Network, Proxy & Infrastructure Boundaries

> **Fase Dokumentasi:** Phase H — Deployment & Environment Architecture  
> **Cakupan:** Arsitektur batas jaringan & *trust boundary*, perbandingan konfigurasi Nginx ([`deploy/nginx/admin-sun89.conf`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/nginx/admin-sun89.conf)) vs Caddy ([`deploy/caddy/Caddyfile`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/caddy/Caddyfile)) vs Express (`server/src/app.ts`), *binding* interface jaringan, konfigurasi `TRUST_PROXY`, CORS, *rate limiting*, header keamanan hilang/duplikat, serta ketergantungan dengan temuan Phase F.

---

## 1. Batas Jaringan & Zona Kepercayaan (*Trust Boundaries*)

```mermaid
flowchart LR
    subgraph ZoneExt["Zona Eksternal (Untrusted Internet)"]
        AdminBrowser["Browser Admin / SPV / Finance / Messenger"]
        PublicWeb["Website Pelanggan (CORS_ORIGIN)"]
    end

    subgraph ZoneEdge["Zona Edge / Reverse Proxy (:80 / :443)"]
        Proxy["Nginx atau Caddy (TLS Termination, HSTS, Max Body 10M)"]
    end

    subgraph ZoneApp["Zona Aplikasi Lokal (:3001)"]
        ExpressApp["Express Server (server.ts: app.listen(PORT) pada 0.0.0.0/::)"]
        Middleware["SecurityHeaders -> CORS -> RateLimiter -> Auth JWT"]
    end

    subgraph ZoneData["Zona Persistensi Lokal (No Direct Network Exposure)"]
        LocalFS["SQLite WAL + UPLOAD_DIR (chmod 640/750) + .env (chmod 600)"]
    end

    AdminBrowser -->|"HTTPS :443"| Proxy
    PublicWeb -->|"HTTPS CORS :443"| Proxy
    Proxy -->|"/uploads* -> HTTP 404"| Proxy
    Proxy -->|"HTTP :3001 (/api/*)"| ExpressApp
    ExpressApp --> Middleware --> LocalFS
```

### Temuan *Binding* Jaringan Backend (`DEP-DISC-11`)
- Pada komentar [`deploy/.env.production.template:15`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/.env.production.template#L15) tertulis *"Express Backend Port (Binds to loopback interface 127.0.0.1)"*, namun [`server/src/server.ts:18`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/server.ts#L18) memanggil `app.listen(CONFIG.PORT, ...)` **tanpa argumen host `"127.0.0.1"`**.
- Secara bawaan Node.js, proses mendengarkan pada seluruh antarmuka (`::` / `0.0.0.0:3001`). Isolasi port `3001` agar tidak terbuka langsung ke internet bergantung sepenuhnya pada *firewall* OS / *security group* cloud eksternal (`INFRA-UNK-07`).

---

## 2. Perbandingan Konfigurasi Reverse Proxy (Nginx vs Caddy vs Express)

| Aspek | Nginx ([`deploy/nginx/admin-sun89.conf`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/nginx/admin-sun89.conf)) | Caddy ([`deploy/caddy/Caddyfile`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/caddy/Caddyfile)) | Express ([`server/src/app.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/app.ts)) |
| --- | --- | --- | --- |
| **Domain / TLS** | `admin.birojasa.com`, Certbot `/etc/letsencrypt/live/admin.birojasa.com/`, TLS 1.2/1.3. Sintaks `listen 443 ssl http2;` (usang di Nginx >=1.25.1). | `admin.birojasa.com`, ACME otomatis (`tls admin@birojasa.com`). | HTTP polos di `:3001`; mendeteksi HTTPS via `req.secure \|\| x-forwarded-proto === "https"`. |
| **Penyajian Frontend SPA** | `root /opt/admin-sun89/current/dist`, `try_files $uri $uri/ /index.html;`, cache 1 tahun untuk `/assets/`. | `root * /opt/admin-sun89/current/dist`, `try_files {path} /index.html`, `file_server`. | Aktif sebagai fallback jika `NODE_ENV=production` & `SERVE_ADMIN_SPA !== "false"` & `dist/index.html` ada. |
| **Blokir `/uploads*`** | `location /uploads { deny all; return 404; }` | `@denied_uploads path /uploads*; respond @denied_uploads 404` | Tidak memaparkan folder upload statis; hanya endpoint terautentikasi/tiket `/api/documents/*`. |
| **Proxy `/api/*`** | `proxy_pass http://127.0.0.1:3001/api/;`, `proxy_buffering off;` (untuk *streaming* dokumen), timeout `60s`. | `reverse_proxy 127.0.0.1:3001` dengan `Host`, `X-Real-IP`, `X-Forwarded-For`, `X-Forwarded-Proto`. | Menerima request yang telah di-proxy. |
| **Batas Payload** | `client_max_body_size 10M;` | `request_body { max_size 10MB }` | `express.json({ limit: "10mb" })` + Multer `CONFIG.MAX_FILE_SIZE_BYTES` (default 5MB, maks env 50MB). |
| **Header Keamanan** | Blok `server {}` menetapkan HSTS `max-age=63072000`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`. **Hilang di `location /assets/`!** | Blok `header {}` menetapkan header keamanan yang sama + `-Server`. | [`securityHeaders.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/middleware/securityHeaders.ts) menyetel HSTS `max-age=31536000` saat HTTPS/`x-forwarded-proto=https`. |

---

## 3. Analisis Header Keamanan, `TRUST_PROXY`, CORS & *Rate Limiting*

### 3.1 Hilangnya Header Keamanan di Nginx `/assets/` & Duplikasi HSTS (`DEP-DISC-12`)
1. **Kehilangan Header Keamanan di Nginx `location /assets/` (`admin-sun89.conf:67-70`):**
   - Pada Nginx, penggunaan direktif `add_header` di dalam blok `location /assets/` (`add_header Cache-Control "public, no-transform, immutable";`) **secara otomatis menggugurkan seluruh pewarisan `add_header` dari level `server {}`**. Akibatnya, aset JS/CSS di `/assets/*` dikirim tanpa `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, dan `Permissions-Policy`.
2. **Duplikasi Header HSTS Bertolak Belakang:**
   - Pada permintaan `/api/*` melalui HTTPS, Nginx maupun Caddy menambahkan `Strict-Transport-Security "max-age=63072000; includeSubDomains; preload"`, **sementara** Express (`securityHeaders.ts:26-28`) juga menyisipkan `Strict-Transport-Security "max-age=31536000; includeSubDomains; preload"` karena menerima `x-forwarded-proto: https`. Hasilnya adalah dua header HSTS dengan nilai `max-age` berbeda (`63072000` vs `31536000`) pada respons API yang sama.

### 3.2 Ketergantungan `TRUST_PROXY` pada Rate Limiter & Pelacakan IP (`DEP-DISC-10`)
- [`server/src/config/env.ts:333`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/config/env.ts#L333) menyetel default `TRUST_PROXY` ke **`"false"`** pada mode `production`.
- Jika operator lupa mengisi `TRUST_PROXY=1` di `/opt/admin-sun89/shared/.env`, Express akan mengabaikan header `X-Forwarded-For` dari Nginx/Caddy. Seluruh pengguna internet akan terdeteksi berasal dari satu IP yang sama (`127.0.0.1`), menyebabkan `loginRateLimiter` (10 req/menit), `apiRateLimiter`, dan `publicOrderRateLimiter` memblokir semua pengguna secara kolektif serta membuat `audit_logs` mencatat IP loopback alih-alih IP klien asli.

### 3.3 Konfigurasi CORS & Header Klien (`DEP-DISC-11`)
- **Ketidaksesuaian Nama Domain:** `DEFAULT_DEV_CORS_ORIGINS` (`env.ts:312`) dan [`deploy/.env.production.template:24`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/.env.production.template#L24) memakai domain `admin.sun89birojasa.com` dan `sun89birojasa.com`, sedangkan konfigurasi proxy (`admin-sun89.conf`, `Caddyfile`) dan dokumentasi `docs/` memakai `admin.birojasa.com`.
- **Header `allowedHeaders` di `app.ts:75`:** Daftar header yang diizinkan hanya mencakup `Content-Type`, `Authorization`, `X-Requested-With`, `X-Idempotency-Key`, `x-idempotency-key`, `Accept`, `Cache-Control`, `cache-control`. Header `Idempotency-Key` (tanpa prefiks `X-`) dan `X-Expected-Version` belum tercantum dalam `allowedHeaders` untuk permintaan *cross-origin* (mis. jika Public API atau admin diakses lintas domain).

---

## 4. Keterkaitan dengan Temuan Keamanan Phase F

Beberapa batas infrastruktur pada Phase H berinteraksi langsung dengan temuan audit keamanan pada [`44-SECURITY-FINDINGS-DISCREPANCIES.md`](./44-SECURITY-FINDINGS-DISCREPANCIES.md):

| Temuan Infrastruktur Phase H | Kaitan Langsung dengan Phase F (`SEC-*`) | Implikasi Arsitektural |
| --- | --- | --- |
| `JWT_SECRET` dev fallback aktif bila `NODE_ENV` ter-coerce ke `development` (`DEP-DISC-07`) | **Terkait `SEC-01`–`SEC-05` (Auth/JWT Integrity)** | Salah ketik nilai `NODE_ENV` (mis. `NODE_ENV=prod`) tidak menghentikan server, melainkan diam-diam memakai `DEFAULT_DEV_JWT` yang statis di kode sumber. |
| `TRUST_PROXY="false"` default di produksi (`DEP-DISC-10`) & Rate limiter in-memory | **Terkait Rate Limiting & Public API Anti-Abuse (`SEC-18` / `SEC-19`)** | Salah konfigurasi `.env` menyebabkan seluruh *rate limiter* menganggap semua trafik berasal dari `127.0.0.1`; selain itu reset setiap *restart* proses. |
| Express bind ke `0.0.0.0:3001` tanpa host `127.0.0.1` (`DEP-DISC-11`) | **Bypass Proxy / Header Spoofing Boundary** | Jika firewall OS gagal memblokir port `3001`, klien eksternal bisa mengakses Express langsung dan berpotensi memalsukan header `X-Forwarded-Proto` / `X-Forwarded-For` apabila `TRUST_PROXY=1` diaktifkan. |
| `DocumentTicketService` & `RateLimiter` berbasis memori lokal (`DEP-DISC-19`) | **Session/Ticket Availability saat Restart & Skala Horizontal** | Restart layanan memutus tiket preview/download aktif dan mereset penghitung *brute-force login* (`loginRateLimiter`). |
| `CORS_ORIGIN` menerima request tanpa header `Origin` (`app.ts:67`) | **Terkait Public API & Origin Boundary (`SEC-17`)** | Permintaan server-to-server, CLI, atau `curl` tetap lolos pemeriksaan CORS sesuai desain standar HTTP, sehingga kontrol akses penuh harus tetap bertumpu pada autentikasi dan rate limiting. |
