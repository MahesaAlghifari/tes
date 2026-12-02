# Admin SUN89 — Biro Jasa Management System

Aplikasi manajemen operasional, order, kurir lapangan (messenger), keuangan (kas, invoice, pelunasan, profit, laba rugi), master data tarif Samsat, serta endpoint publik layanan untuk **SUN89 Biro Jasa**.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), Radix UI, Lucide React, Recharts
- **Backend:** Node.js (`>=22.0.0`, native `node:sqlite`), Express 5, TypeScript (dijalankan via `tsx` atau dibundel ke `dist-server/server.mjs` dengan `esbuild`)
- **Database & Storage:** SQLite (WAL mode) dan penyimpanan dokumen lokal terproteksi (akses via short-lived ticket)
- **Testing & QA:** `node --test` melalui runner database terisolasi (`scripts/run-test-isolated.cjs`), ESLint, TypeScript `tsc`, dan Playwright E2E

---

## Prasyarat Runtime

- **Node.js:** `>=22.0.0` *(disarankan `>=22.22.0` LTS sesuai engine `react-router@8.4.0`)*
- **npm:** `>=10.x`

---

## Instalasi Dependency

Gunakan `npm ci` (atau `npm install`) dari akar repository:

```bash
npm ci
```

---

## Menjalankan Aplikasi (Local Development)

### 1. Mode Development Terisolasi — Dev Sandbox (`Disarankan`)

Menjalankan backend (`:3001`) dan frontend Vite (`:3000`) menggunakan database sandbox terisolasi di `%TEMP%\sun89_dev_sandbox` tanpa menyentuh database operasional:

```bash
npm run dev:all
```

- **Frontend Web UI:** `http://localhost:3000`
- **Backend REST API:** `http://localhost:3001/api`
- **Readiness Probe:** `http://localhost:3001/api/health/ready`

### 2. Mode Staging Lokal Terisolasi

Untuk pengujian/preview pada database staging sintetis terpisah (port `:3100` / `:3101`):

```bash
npm run staging:start
```

Utilitas terkait: `npm run staging:init` dan `npm run staging:reset`.

### 3. Provisioning Akun Administrator Pertama

Aplikasi tidak membuat user/password default secara otomatis. Untuk membuat akun administrator pertama pada database target:

```bash
npm run provision:admin -- --email admin@contoh.id --nama "Nama Administrator"
```

---

## Perintah Build & Verifikasi yang Aman

```bash
# 1. Production build (Frontend dist/ + Backend dist-server/server.mjs)
npm run build

# 2. Typecheck (client & server)
npm run typecheck

# 3. Linting
npm run lint

# 4. Automated unit & isolated integration tests (tanpa database operasional)
npm run test:unit
npm run test:integration
# atau jalankan seluruh suite non-operasional: npm test

# 5. Browser E2E (hanya terhadap sandbox lokal terisolasi; non-localhost & port 3010/3011 diblokir)
npm run test:e2e

# 6. Suite verifikasi operasional khusus (membaca snapshot OPDB — jangan dijalankan saat review/CI standar)
npm run test:operational
```

> **Catatan:** Jangan menjalankan script atau test langsung terhadap database operasional. Runner `scripts/run-test-isolated.cjs` otomatis mengarahkan setiap suite `test:unit` / `test:integration` / `test` ke database sementara terisolasi di folder temp OS dengan `SUN89_SKIP_DOTENV=1` dan mengecualikan suite operasional.

---

## Struktur Direktori Utama

```text
sun89-birojasa-be/
├── src/                        # Aplikasi Frontend React + modul domain shared (pricing, estimation, finance)
├── server/src/                 # Express API, controllers, services, repositories, middleware, schema & migrations
├── scripts/                    # Orchestrator dev/staging, build, release packaging, CLI provisioning, backup & DR
├── deploy/                     # Template systemd (admin-sun89.service), deploy.sh, backup-offsite.sh, Nginx, Caddy, .env
├── tests/                      # Automated unit & integration tests (isolated SQLite per file)
├── e2e/                        # Browser end-to-end tests (Playwright)
├── docs/                       # Dokumentasi teknis, panduan pengguna, QA, deployment & runbook
├── .env.example                # Template konfigurasi environment lokal/production
└── package.json
```

---

## Dokumentasi Teknis, QA & Operasional

- **Dokumentasi Teknis Kanonikal:** [docs/technical-documentation/README.md](docs/technical-documentation/README.md) dan [docs/technical-documentation/68-CANONICAL-TECHNICAL-REFERENCE-MAP.md](docs/technical-documentation/68-CANONICAL-TECHNICAL-REFERENCE-MAP.md)
- **Panduan Pengguna (User Manual):** [docs/user-manual/README.md](docs/user-manual/README.md)
- **Dokumentasi QA & Audit Data:** `docs/qa/`
- **Panduan Deployment & Rilis:** [docs/deployment.md](docs/deployment.md)
- **Production Operations & DR Runbook:** [docs/production-runbook.md](docs/production-runbook.md)
- **Konfigurasi Environment:** [.env.example](.env.example) dan [deploy/.env.production.template](deploy/.env.production.template)

---

## Peringatan Keamanan Operasional

- **Database & Environment Operasional:** Jangan menggunakan `server/data/database.sqlite`, folder `server/uploads/`, `server/backups/`, maupun `.env` production untuk eksperimen, pengujian, atau cleanup ad-hoc.
- **Kredensial & Rahasia:** Jangan pernah melakukan commit file `.env*`, file SQLite/WAL/SHM, cache autentikasi (`e2e/.auth-cache.json`), maupun secret/JWT production ke Git.
- **Mode Production:** `NODE_ENV=production` mewajibkan `JWT_SECRET` acak minimal 32 karakter (tanpa fallback dev) dan `CORS_ORIGIN` eksplisit tanpa wildcard `*`.
