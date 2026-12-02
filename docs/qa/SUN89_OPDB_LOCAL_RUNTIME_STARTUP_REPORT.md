# SUN89 — OPDB Local Runtime Startup Report

**Verdict:** `PASS`  
**Mode:** Original Operational Server Database (`OPDB`) — Local Runtime Inspection  

---

## 1. Repository Path, Branch & HEAD

- **Repository Path:** `D:/Project Sun89Biro Jasa/Be/sun89-birojasa-be`
- **Active Branch:** `chore/repository-cleanup`
- **HEAD Commit:** `747fca170e7a2412205d27520dd2efb81f68fd7e`
- **Git Safety:** No commit, push, merge, reset, or stash executed.

---

## 2. Actual Resolved OPDB Path

- **Configured & Resolved Path:** `D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite`
- **Dry-Run Pre-Flight Result:** Executed `initializeSchema` + `seedMasterData` against a disposable copy of OPDB (`database.sqlite`, `-wal`, `-shm`) inside `os.tmpdir()` prior to startup -> `schemaSqlHash unchanged: true`, `changedTables: []` (`0` schema changes, `0` row inserts/updates/deletes).
- **Account State:** Existing active administrator account (`id: 1`, `mahesaalghifari@sunbirojasa.id`, `role: administrator`, `status: Aktif`) already present; zero provisioning performed.

---

## 3. Database Hashes Before & After Startup

| Artifact | Pre-Startup Size / Mtime / SHA-256 | Post-Startup Size / Mtime / SHA-256 | Status |
| :--- | :--- | :--- | :--- |
| `server/data/database.sqlite` | `1191936` bytes / `2026-11-26T05:58:33.239Z` / `8750de6bd1ad889e5fa3d6a44abbb57f64b84c791109d73cc3415bbe07219048` | `1191936` bytes / `2026-11-26T05:58:33.239Z` / `8750de6bd1ad889e5fa3d6a44abbb57f64b84c791109d73cc3415bbe07219048` | Identical |
| `server/data/database.sqlite-wal` | `2546192` bytes / `2026-11-26T15:48:21.177Z` / `ff10572f5555d74bb31ef63b152e07e090906d864083851ddc09c72725097684` | `2546192` bytes / `2026-11-26T15:48:21.177Z` / `ff10572f5555d74bb31ef63b152e07e090906d864083851ddc09c72725097684` | Identical |
| `server/data/database.sqlite-shm` | `32768` bytes / `2026-11-26T06:03:17.379Z` / `c4198c6fdd83a8af93ba4946d1ed8adb9ec0b7dfa3c4df4d04d5f8b511c4d52a` | `32768` bytes / `2026-11-27T00:46:09.616Z` / `db68a5f0fd2d36204ebf42a611d9be27e4f5f0f761025b477123aaf15a6c852a` | Normal SQLite WAL SHM index attach |
| **Logical Schema (`44` tables) & Row Hashes** | Schema SHA-256 `3855c06444ab29fac109bb27707e66e71c882bd819103bd6ece854893beb7808`, `user_version: 0` | Schema SHA-256 `3855c06444ab29fac109bb27707e66e71c882bd819103bd6ece854893beb7808`, `user_version: 0`, all `44` table hashes identical | **0 rows changed** |

Key operational/master counts verified unchanged before and after startup:
- `users: 1`, `employees: 1`, `customers: 0`, `orders: 0`, `finance_invoices: 0`, `services: 8`, `samsat_pricing: 31`, `samsat_offices: 515`, `wilayah_administratif: 514`, `payment_methods: 1` (`pm-cash`), `role_permissions: 3`, `estimation_templates: 10`, `notification_settings: 1`, `audit_logs: 13`, `schema_migrations: 2`.

---

## 4. Database Integrity & Foreign-Key Check Results

Read-only SQLite inspection (`{ readOnly: true }`):
- `PRAGMA integrity_check` -> `[{"integrity_check":"ok"}]`
- `PRAGMA foreign_key_check` -> `[]` (`0` violations)
- `PRAGMA journal_mode` -> `wal`
- Recorded `schema_migrations`: `2026-11-19-001-order-cost-revisions`, `2026-11-14-001-admin-stage4-parity-rbac`

---

## 5. Runtime Environment & Database Configuration

- Tracked `.env` files were **not** modified (`.env` does not exist; only `server/data/.env.example` exists).
- Explicit process environment variables passed at startup:
  - **Backend (`task-19296`):** `PORT=3001`, `NODE_ENV=development`, `DB_PATH=D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\data\database.sqlite`, `UPLOAD_DIR=D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\uploads`, `BACKUP_DIR=D:\Project Sun89Biro Jasa\Be\sun89-birojasa-be\server\backups` (`SUN89_STAGING_MODE`, `SUN89_ALLOW_DEMO_SEED`, `SUN89_TEST_ISOLATED` cleared).
  - **Frontend (`task-19299`):** `PORT=3000`, `VITE_DEV_PORT=3000`, `VITE_API_PROXY_TARGET=http://localhost:3001`, `VITE_APP_DATA_PROVIDER=api`, `VITE_API_BASE_URL=/api`.

---

## 6. Running Process IDs

- **Backend API Server (`npx --prefer-offline tsx server/src/server.ts`):** `PID 17524` listening on `[::]:3001` (`task-19296`, running).
- **Frontend Vite Server (`vite.js --host 0.0.0.0 --port 3000`):** `PID 27516` listening on `0.0.0.0:3000` (`task-19299`, running).
- Ports `3100` and `3101` remain unused.

---

## 7. Local URLs

- **Frontend:** `http://localhost:3000/`
- **Backend API:** `http://localhost:3001/api` (also proxied seamlessly from `http://localhost:3000/api`)

---

## 8. Health-Check Results

- `GET http://localhost:3001/api/health/live` -> `200 OK` (`{"status":"ok","service":"admin-sun89-api","database":"sqlite-connected"}`)
- `GET http://localhost:3001/api/health/ready` -> `200 OK` (`{"status":"ready","checks":{"database":"healthy","storage":"healthy","config":"healthy"}}`)
- `GET http://localhost:3000/api/health/live` -> `200 OK` (`{"status":"ok","service":"admin-sun89-api","database":"sqlite-connected"}`)
- `GET http://localhost:3000/api/health/ready` -> `200 OK` (`{"status":"ready","checks":{"database":"healthy","storage":"healthy","config":"healthy"}}`)

---

## 9. Browser Verification Results (`http://localhost:3000/`, Strictly Read-Only)

- **Page Load:** `http://localhost:3000/` redirected cleanly to `http://localhost:3000/login` (`200 OK`, title `Admin SUN89`).
- **UI & Auth State:** Rendered `Biro Jasa System` / `Sistem Administrasi Operasional SUN89` login form (`Email`, `Password`, `Ingat saya`, `Masuk ke Sistem`) with regular login active (no demo quick-login buttons and no bootstrap notice). Sidebar/main navigation is properly gated behind login (`0` `nav`/`aside` elements pre-auth).
- **Proxy Check (`GET /api/health/ready` via `http://localhost:3000`):** Returned `200 OK` (`database: "healthy"`, `storage: "healthy"`, `config: "healthy"`).
- **Console & Network:** `0` console errors, `0` uncaught page errors, `0` HTTP `>= 400` responses, and `0` mutating (`POST`/`PUT`/`PATCH`/`DELETE`) requests triggered.
- **Host-Verified Screenshot:** `C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/d5734554-791c-4eb6-ad1a-cdd46548a69e/final_step_4.png`

---

## 10. Database Writes, Migrations & Startup Side Effects

- Zero schema changes (`schemaSqlHash` unchanged).
- Zero table row insertions, updates, or deletions across all 44 tables (`POST_HASHES` identical to pre-startup hashes).
- Zero demo seeding, zero account provisioning, and only normal SQLite WAL `-shm` shared-memory index update upon backend startup.

---

## 11. Git Working-Tree Status

- All pre-existing modified and untracked files on `chore/repository-cleanup` (Category 3 Payment Methods and Harga Dasar Samsat deliverables) remain intact; only this report file was created under `docs/qa/`.

---

## 12. Outstanding Issues or Blockers

- None. Note: OPDB contains `1` existing administrator account (`mahesaalghifari@sunbirojasa.id`); authenticated dashboard navigation requires signing in with that administrator's credentials cleanly in the browser UI.
