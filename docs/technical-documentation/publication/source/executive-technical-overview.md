<!-- PUB_META:
title: SUN89 Admin — Executive Technical Overview
subtitle: High-Level Architecture, Workflows, Risk Posture, and Operations Guide
volume: Executive Technical Overview
version: 1.0
date: 2026-11-20
audience: Engineering Leadership, Technical Stakeholders, Incoming Developers, and Reviewers
baseline: Static Technical Documentation Corpus (docs/technical-documentation/01–70 & README.md)
scope: Concise architectural orientation summarizing Phases A–I without replacing Volumes I–III or primary Markdown sources.
-->

# Chapter 1: System Introduction

<div class="source-trace">Primary Sources: README.md, 01-SYSTEM-ARCHITECTURE.md, 02-TECHNICAL-INVENTORY.md, 67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md</div>

## 1.1 What Is SUN89 Admin?

**Admin SUN89 (*Biro Jasa Management System*)** is an internal operational and financial management platform for vehicle registration, tax renewal, title transfer (*BBN*), and mutation services (*Samsat* workflows), paired with a public-facing backend API for customer self-service order submission and tracking.

Based strictly on static inspection of the `sun89-birojasa-be` repository across Phases A–I, the system runs as a **single-server web application** combining a React Single Page Application (SPA) frontend (`src/`), an Express.js HTTP API backend (`server/src/`), an embedded SQLite database (`node:sqlite` in WAL mode), and local disk document storage (`UPLOAD_DIR`).

## 1.2 Publication Scope & Intended Audience

This Executive Technical Overview provides a concise technical orientation for management, technical leads, reviewers, and incoming developers before diving into the detailed engineering handbooks:

- **Volume I (`SUN89-Admin-Technical-Reference-Volume-I.pdf`):** System architecture, database schema/ERD, role workflows, data flows, and complete 183+22 API endpoint specifications (`01`–`38`).
- **Volume II (`SUN89-Admin-Technical-Reference-Volume-II.pdf`):** Security architecture, RBAC/IDOR review, `SEC-01`–`SEC-24`, Order/Pricing/COGS/Finance/Messenger business rules, 24 formula groups, and `BL-DISC-01`–`BL-DISC-30` (`39`–`54`).
- **Volume III (`SUN89-Admin-Technical-Reference-Volume-III.pdf`):** Deployment/environment architecture, persistence/DR, proxy boundaries, `DEP-DISC-01`–`DEP-DISC-24`, cross-document audit (`XDOC-01`–`XDOC-16`), and complete Master Registries (`55`–`70`).

## 1.3 System Boundaries & Verification Limitations

> [!IMPORTANT]
> **Static Documentation Baseline (`UNK-REG-28` to `UNK-REG-32`):** All architectural facts, findings, and metrics in this publication series originate exclusively from static inspection of source code, SQL schemas, scripts, and `deploy/` artifacts. No tests, builds, linters, typechecks, penetration tests, runtime servers, `.env` files, or production SQLite databases were executed or opened.

Four structural boundaries govern how this documentation must be interpreted:

1. **External Customer Portal Boundary (`UNK-REG-11`):** Only the backend Public API (`/api/v1/public/*` and `/api/public/*`) exists in this repository; the external customer web frontend lives outside `src/` and is unverified.
2. **Infrastructure & Live Data Boundary (`INFRA-UNK-01`–`12`, `UNK-REG-05`–`09`):** Production `.env` secrets, live SQLite volumes, OS/VPS hardware, active Nginx/Caddy configs on host, and offsite cron/rclone states are intentionally uninspected and classified as `Unknown — Scope Prohibited`.
3. **As-Is Preservation:** All **104** confirmed discrepancies (`PD-01`–`09`, `API-DISC-01`–`17`, `SEC-01`–`24`, `BL-DISC-01`–`30`, `DEP-DISC-01`–`24`) reflect the documented static codebase *as-is*; none are assumed fixed.
4. **Static Risk Estimates:** Security severity ratings (`SEC-01`–`SEC-24`) represent static architectural estimates, not results of runtime exploitation or penetration testing.

---

# Chapter 2: System Architecture

<div class="source-trace">Primary Sources: 01-SYSTEM-ARCHITECTURE.md, 03-FRONTEND-ARCHITECTURE.md, 04-BACKEND-ARCHITECTURE.md, 55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md</div>

## 2.1 High-Level Stack & Components

| Architectural Layer | Verified Technology / Structure | Key Notes |
| --- | --- | --- |
| **Runtime Engine** | Node.js `>=22.0.0` (`package.json:7`), `"type": "module"` | Relies on Node 22 built-ins `node:sqlite` (`DatabaseSync`) and `process.loadEnvFile()`. |
| **Frontend SPA** | React (`^18.3.1 \|\| ^19.0.0`), Vite `6.3.5`, Tailwind CSS `4.1.12`, Radix UI, Recharts, Motion | Dual shell experience: Desktop operational UI vs. mobile-first Messenger workspace. |
| **Backend API** | Express `^5.2.1` (`server/src/app.ts`, `server/src/server.ts`) | **17** route files exporting **18** `Router` objects, mounted via **20** `app.use()` calls (`XDOC-01`). |
| **Domain & Data Layer** | **17** controllers, **21** services, **17** `db*Repository.ts` modules | Mixed layering: strict controller–service–repo paths coexist with controller and direct-fetch bypasses. |
| **Database & Storage** | Embedded SQLite (`WAL`, `foreign_keys=ON`, `busy_timeout=5000`) + Local Disk (`UPLOAD_DIR`) | Single-writer host model; document access tickets and rate limiters live in process memory (`Map`). |

<!-- DIAGRAM: D-01-01 | High-level system architecture showing Frontend SPA, Express API layers, SQLite WAL, disk storage, and external public API surface (Source: 01-SYSTEM-ARCHITECTURE.md). -->

## 2.2 Frontend, Backend & External Boundaries

- **Frontend (`src/`):** Uses `APP_CONFIG.apiBaseUrl` resolving to relative `"/api"` in browsers (`vite.config.ts` proxy in dev/staging, Nginx/Caddy or Express static serving in production). Data access is split between structured `Store → Repository → Api*Provider` chains (`Order`, `Finance`, `Pricing`, `Document`, `User`) and direct `fetch`/`fetchWithTimeout` stores (`Service`, `Estimation`, `PaymentMethod`, `NotificationSettings`, `Permission`, `AuditLog`, plus courier adapter actions).
- **Backend (`server/src/`):** Bootstraps via `CONFIG.validate()` → `initDatabase({ runSchema: true, allowOperationalWrite: true })` → `createApp()`. Notably, `server/` imports domain calculators and templates directly from `src/domain/*` and `src/app/data/pricingStore.ts` (`seed.ts:28`).
- **External Integrations:** No external email transport (`nodemailer`) is installed; `NotificationConfigService` only evaluates `SMTP_*` variables as status checks and logs synthetic rows (`DEP-DISC-09`). Offsite cloud backup relies on external `rclone` CLI invocation inside `deploy/backup-offsite.sh`.

---

# Chapter 3: Data Architecture

<div class="source-trace">Primary Sources: 06-DATABASE-OVERVIEW.md, 07-ENTITY-RELATIONSHIP-DIAGRAM.md, 08-DATA-DICTIONARY.md, 09-JSON-AND-SEMISTRUCTURED-DATA.md, 10-DATABASE-MIGRATIONS.md</div>

## 3.1 Database Overview & 9 Domains

Admin SUN89 persists operational state in **43 SQLite tables** (**555 columns**, **55 DDL-enforced Foreign Keys**) organized across 9 domains (`XDOC-02` confirms Domain 6 contains **11 tables**: 7 active + 4 legacy, giving `3+3+5+3+8+11+3+4+3 = 43`):

| Domain | Tables | Key Entities & Persistence Role |
| --- | ---: | --- |
| **1. Auth, Users & RBAC** | 3 | `users`, `employees`, `role_permissions` |
| **2. Customers & Portal** | 3 | `customers`, `customer_accounts`, `customer_vehicles` |
| **3. Core Orders & Lifecycle** | 5 | `orders` (dual SQL projections + `data_json`), `order_status_history`, `order_cost_revisions`, `order_correction_requests`, `order_documents` |
| **4. Documents, Audit & Notif** | 3 | `documents` (SHA-256 metadata), `audit_logs`, `notification_logs` / `notification_settings` *(plus `security_audit_logs`)* |
| **5. Finance & Ledgers** | 8 | `finance_invoices`, `invoice_payments`, `payment_methods`, `kas_kantor`, `kas_messenger`, `pengeluaran`, `messenger_reimbursements`, `internal_transfers` *(410 disabled)* |
| **6. Master Data & Pricing** | 11 | 7 active (`services`, `samsat_offices`, `service_pricing_configs`, `estimation_templates`, `samsat_tariff_records`, `wilayah_administratif`, `document_tickets` *(unused)*) + 4 legacy (`biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi`, `master_proses_samsat`) |
| **7. Messenger & Analytics** | 3 | `messenger_tasks` *(DDL/seed only, unused at runtime)*, `laba_rugi_snapshots` *(unused)*, `idempotency_keys` |
| **8–9. System & Migrations** | 2+4 | Core config/migration tracking (`schema_migrations` from `migrationFramework.ts`, plus dropped `employee_accounts` & non-schema references `payroll_history`, `order_messenger_tasks`). |

## 3.2 Structural Persistence Patterns & Hybrid Migrations

- **Hybrid SQL + JSON (`orders.data_json`, 19 JSON columns across 19 tables):** `dbOrderRepository` dual-writes **28/26 physical SQL columns** alongside `orders.data_json`; on reads, SQL columns overwrite parsed JSON fields (`mapRowToOrder`) while `DbFinanceRepository.applyCanonicalCalculation()` dynamically enriches invoice balances and proportional profits from verified `invoice_payments`.
- **Relational Enforcement Gap:** Only **55 DDL foreign keys** exist; critical operational links (`orders ↔ finance_invoices` via `order_no`, `kas_* ↔ orders/invoices`, asymmetric reimbursement FKs) are logical text references without schema-level FK constraints or `CHECK(json_valid(...))`.
- **4 Fragmented Migration Paths (`DEP-DISC-14`):** (1) Automatic boot-time DDL inside `schema.ts:initializeSchema()`, (2) auto-run dated scripts (`2026-11-11-001`, `2026-11-14-001`, `2026-11-19-001`), (3) manual CLI-only migrations (`2026-11-12-001`, `2026-11-15-001`) plus static proposal `001_add_nopol_clean_functional_index.sql` and unwired `migrationFramework.ts`, and (4) defensive repository `ALTER TABLE` statements.

---

# Chapter 4: Core Business Workflow

<div class="source-trace">Primary Sources: 12-USER-FLOW-OVERVIEW.md, 14-ORDER-WORKFLOW.md, 15-MESSENGER-WORKFLOW.md, 16-FINANCE-WORKFLOW.md, 19-CROSS-ROLE-AND-EXCEPTION-WORKFLOW.md</div>

## 4.1 Canonical Actor Roles

| Canonical Role (`users.role`) | Organizational `jabatan` | Primary Operational Scope |
| --- | --- | --- |
| `administrator` | `SVP` | Full bypass authority (`requireRoles`/`requirePermission`), exclusive Stage 6 Supervisi lock, void operations, permanent ledger deletes, RBAC matrix editing, Permanent Erasure. |
| `admin` | `ADMIN` | Order intake, verification, scheduling, document approval (Stages 1–5 & 7–8), customer management, courier task assignment. |
| `finance` | `FINANCE` | Invoice verification, `kas_kantor`, `kas_messenger`, `pengeluaran`, cashback/refund payouts (OCC + Web Locks), profit reconciliation views. |
| `messenger` | `KURIR` / `MESSENGER` | Mobile task pool acceptance (*Right of First Refusal*), pickup/Samsat/delivery execution, structured `waitingReason` (`BD-WF-01`), reimbursement claims. |
| `customer` *(Public API)* | — | External portal self-service registration, vehicle management, public order creation, and `nopol`/order tracking (6 public milestones). |

## 4.2 8-Stage Order Lifecycle, Courier Tasks & Cross-Role Handoffs

- **Order Stages:** `Stage 1 Verifikasi` → `Stage 2 Penjadwalan` → `Stage 3 Verifikasi Dokumen` → `Stage 4 Proses Samsat` → `Stage 5 Verifikasi Ulang` → `Stage 6 Supervisi` *(SVP-only)* → `Stage 7 Pengantaran` → `Stage 8 Dokumen Telah Diterima` → Archive (`is_archived = 1`, soft purge `2`). Walk-in orders (`Datang Langsung`) start directly at **Stage 3**.
- **Messenger Operations (`15`, `26`):** Tasks (`Jemput Dokumen`, `Proses Samsat`, `Jemput Hasil Samsat`, `Pengantaran Dokumen`) are dynamically derived from `orders.data_json` rather than `messenger_tasks`, with `biayaJasa` stripped to `0` and free-text courier notes strictly blocked (`BD-WF-01`).
- **Finance Lifecycle (`16`, `27`):** Payments are recorded into `invoice_payments` and reflected in `kas_kantor`; cashback/refund payouts use optimistic concurrency (`X-Expected-Version`) + browser Web Locks (`payoutIntentManager`) to prevent double-payouts.

<!-- DIAGRAM: D-12-01 | Cross-role workflow overview connecting Admin, Finance, Messenger, SVP (Administrator), and Public Customer API across operational modules (Source: 12-USER-FLOW-OVERVIEW.md). -->

---

# Chapter 5: Application & API Architecture

<div class="source-trace">Primary Sources: 21-APPLICATION-DATA-FLOW-OVERVIEW.md, 29-SYNCHRONIZATION-ERROR-AND-RECOVERY-FLOW.md, 31-API-DOCUMENTATION-OVERVIEW.md, 32-API-ENDPOINT-INVENTORY.md, 37-API-ERRORS-CONTRACTS-DISCREPANCIES.md</div>

## 5.1 Application Flow, Synchronization & Layer Bypasses

1. **Non-Uniform Frontend Transports (`PD-01`, `22`):** While `Order`, `Finance`, `Pricing` (reads), `Document`, and `User` follow `Store → Repository → ApiProvider`, 6 stores and adapter actions call `fetch` directly; `InMemoryStorage` is unused; token storage keys drift between `auth_token` and legacy `sun89_auth_token`.
2. **Backend Controller Bypasses (`24`):** `permissionController` and `wilayahController` omit service layers (`wilayahController` also bypasses global `errorHandler.ts` with flat `{ success, message }` errors), while `publicController`, `userController`, and `documentController` mix services with direct SQL/repo queries.
3. **Client Synchronization (`29`, `PD-02`, `PD-03`):** Without WebSockets or SSE, multi-tab freshness relies on `LiveSyncManager` polling every **45s** (`HEARTBEAT_INTERVAL_MS = 45000`, despite UI tooltip claiming `8 dtk`) and `BroadcastChannel("sun89_order_sync")`. The `"sun89_order_mutated"` window event listener has zero emitters in `src/`.

## 5.2 API Surface & OpenAPI Drift

The Express backend mounts **183 canonical endpoints** (**3** health probes + **180** router routes across **17** route files / **18** routers) plus **22 alias mounts** (`+5 /api/audit/*`, `+17 /api/public/*`) totaling **205 active HTTP endpoints** (`32`):

- **API Contract Discrepancies (`API-DISC-01`–`17`):** Include missing `Idempotency-Key` / `X-Expected-Version` in CORS `allowedHeaders` (`API-DISC-01`), unhandled `MulterError` HTTP `500` on public order uploads (`API-DISC-14`), ambiguous multi-payment verification omissions (`API-DISC-05`), and `parseInt` blocking `INV-...`/`ORD-...` lookups (`API-DISC-12`).
- **Outdated `documentation/openapi.yaml` (`37 §3.2`):** Claims 148 operations, defines **155**, shares only **126** with actual code (**29 phantom**, **57 undocumented canonical**, **22 undocumented alias**, and **8 schema/rate-limit contract mismatches**).

---

# Chapter 6: Security Overview

<div class="source-trace">Primary Sources: 39-SECURITY-ARCHITECTURE-OVERVIEW.md, 40-AUTHENTICATION-JWT-ARCHITECTURE.md, 41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md, 43-PUBLIC-API-SECURITY-BOUNDARY.md, 44-SECURITY-FINDINGS-DISCREPANCIES.md, 45-PHASE-F-SECURITY-AUDIT-REPORT.md</div>

## 6.1 Security Posture, Controls & Boundaries

> [!CAUTION]
> **Audit Limitation Notice:** All security assessments below come from Phase F static code review (**44**, **45**). Risk ratings are **static architectural estimates**, not confirmed penetration-test exploits.

- **Authentication:** Passwords use `PBKDF2-SHA512` (**600,000** iterations; transparent rehash from legacy 100k/1k). Sessions issue stateless `HS256` JWTs (`24h` TTL) stored in browser `localStorage` without global CSP or server-side revocation (`token_version`/`jti` absent — `SEC-08`, `SEC-17`). Internal `auth.ts` re-validates `users.status = 'Aktif'` per request, whereas public `extractCustomerAuth` omits DB `status_akun` re-checks (`SEC-08`, `API-DISC-16`).
- **Authorization & RBAC:** Combines `requireRoles()`, `role_permissions` (`requirePermission`), and `requireStageAuthority()`. Master Data write routes (`pricing`, `services`, `wilayah`, `estimation`) and `/audit-logs` / `/order-corrections` omit `requirePermission` (`SEC-09`, `SEC-12`).

<!-- DIAGRAM: D-39-01 | Overall security architecture illustrating 6 actors, 5 Trust Boundaries, middleware chain, JWT/PBKDF2 controls, and RBAC guards (Source: 39-SECURITY-ARCHITECTURE-OVERVIEW.md). -->

## 6.2 High-Priority Security Findings (`SEC-01`–`SEC-07` of `SEC-01`–`SEC-24`)

Phase F documented **24 `Confirmed` findings** (**0 Critical, 7 High, 11 Medium, 5 Low, 1 Informational**). The **7 High-risk** architectural findings prioritized in `45` are:

| ID | Domain | Summary of Static Finding | Primary Impact |
| --- | --- | --- | --- |
| **`SEC-01`** | Orders / Stage 6 | `admin` can bypass Stage 6 SVP lock and clear `stage6Approved` using `req.body.targetStep` on rollback. | Weakens dual-control supervision invariant. |
| **`SEC-02`** | Public Auth | `/public/auth/register` lacks OTP verification and unique `customer_accounts.customer_id` constraint. | Account duplication or hijacking via matched WA/email. |
| **`SEC-03`** | Public IDOR | `GET /public/customer/orders` matches `LOWER(customer)` & `nomor_hp` editable via `PUT /customer/me`. | Horizontal IDOR exposing other customers' orders. |
| **`SEC-04`** | Public Orders | `POST /public/orders` accepts unauthenticated `customerId` and overwrites customer vehicle records. | Spoofing and unauthorized customer data mutation. |
| **`SEC-05`** | Documents | `PATCH /documents/:id/link-order` & `POST /documents/upload` lack order-ownership checks; re-linking resets Stage 5/6 approval. | Cross-order tampering by non-owning staff. |
| **`SEC-06`** | Users / Escalation | `userService.updateUser` mass-assigns `role` and `employee_id` from `req.body`. | Privilege manipulation and courier identity binding by `admin`. |
| **`SEC-07`** | Env / Config | `env.ts:309` coerces unrecognized `NODE_ENV` to `"development"` before `validateEnv()`. | Disables production `JWT_SECRET` & `CORS_ORIGIN` checks on typos (`DEP-DISC-07`). |

---

# Chapter 7: Business Logic Overview

<div class="source-trace">Primary Sources: 46-BUSINESS-LOGIC-OVERVIEW.md, 48-PRICING-ESTIMATION-COST-CALCULATION.md, 49-SAMSAT-COGS-COST-RECONCILIATION.md, 50-FINANCE-BUSINESS-LOGIC.md, 51-TRANSACTION-INTEGRITY-MUTATION-PROTECTION.md, 53-BUSINESS-LOGIC-DISCREPANCIES-CANONICAL-RULES.md</div>

## 7.1 Core Calculation Engines & Concurrency Architecture

<!-- DIAGRAM: D-46-01 | Business logic dependency map linking Pricing (EST-*), Order Stages, Samsat COGS (COGS-*), Finance (FIN-*), and Transaction Integrity controls (Source: 46-BUSINESS-LOGIC-OVERVIEW.md). -->

- **Pricing & Estimation (`13 EST-*` formulas):** Effective tariffs follow a 4-gate precedence hierarchy (`pricingResolver.ts`). Public estimator (`publicPricingEstimator.ts`) applies full-total `Math.ceil` rounding (`roundingDelta` -> `totalBiayaSamsat`), whereas `BuatOrder` rounds templates separately and `pricingSanityCheck` emits non-blocking warnings (`BL-DISC-07`, `BL-DISC-13`).
- **Samsat COGS & Profit Recognition (`4 COGS-*`, `7 FIN-*` groups):** Non-Samsat fees are excluded from COGS (`COGS-EXC-01`), double-counting between `denda` and legacy `admin` fees is guarded (`COGS-TAX-01`), and `dbFinanceRepository.getProfitList` holds profit at `0` when actual cost exceeds invoice total (`S > T` / `HOLD_ANOMALY`) or cost is unfinalized (`HOLD_COST_PENDING`), using proportional COGS matching (`alpha * eligiblePayment`). Client-side calculators diverge in multiple views (`BL-DISC-17`, `BL-DISC-18`, `BL-DISC-19`).
- **Transaction Integrity (`51`):** Server mutations predominantly use synchronous `runInTransaction()` (`BEGIN IMMEDIATE` + nested `SAVEPOINT` + connection quarantine), `idempotency_keys` (no TTL, `BL-DISC-23`), optimistic concurrency (`X-Expected-Version`), and client Web Locks (`payoutIntentManager`).

## 7.2 Summary of Business Logic Discrepancies (`BL-DISC-01`–`BL-DISC-30`)

Phase G cataloged **30 `Confirmed` discrepancies** (**3 High, 19 Medium, 8 Low**). Three **High-impact** items require priority engineering alignment:
- **`BL-DISC-15` (Dual Payment Verification Divergence):** Unused `/finance/invoices/:id/payments/:pid/verify` (`verifyInvoicePaymentAtomic`) skips updating `finance_invoices` and `orders.data_json.payment`, unlike active `/orders/:orderNo/verify-payment` (`PD-06`).
- **`BL-DISC-18` (Profit Divergence on `S > T` & `HOLD_COST_PENDING`):** Server holds anomaly/pending profit at `0`, while `deriveProfitFromInvoices`, `financeStore.getProfitList`, and reconciliation views overwrite or emit raw negative margins.
- **`BL-DISC-27` (Courier Billing Property Bug):** `messengerTaskAdapter.ts` reads `order.payment?.totalBayar || tagihan`, misclassifying unpaid orders as fully `Lunas` inside adapter task histories.

---

# Chapter 8: Deployment Overview

<div class="source-trace">Primary Sources: 55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md, 56-ENVIRONMENT-CONFIGURATION-ARCHITECTURE.md, 57-BUILD-DEPLOYMENT-WORKFLOW.md, 58-DATABASE-DEPLOYMENT-PERSISTENCE.md, 59-FILE-STORAGE-DOCUMENT-PERSISTENCE.md, 60-BACKUP-DISASTER-RECOVERY-ARCHITECTURE.md, 61-NETWORK-PROXY-INFRASTRUCTURE-BOUNDARIES.md</div>

<!-- DIAGRAM: D-55-01 | Documented repository deployment topology (/opt/admin-sun89, reverse proxy TLS termination, systemd unit, shared persistent state, and offsite backup flow) (Source: 55-DEPLOYMENT-ARCHITECTURE-OVERVIEW.md). -->

## 8.1 Production Topology vs. Historical Documentation

1. **Repository-Defined Target (`deploy/`):** Single-host Linux setup using symlinked releases under `/opt/admin-sun89/{releases,current,shared}`, `systemd` (`admin-sun89.service`), and either **Nginx** (`admin-sun89.conf`) or **Caddy** (`Caddyfile`) terminating TLS on `:443`, serving `current/dist/`, blocking `/uploads*` (`404`), and proxying `/api/*` to Express on `127.0.0.1:3001`.
2. **Isolation Modes (`scripts/`):** `staging-orchestrator.cjs` (`SUN89_STAGING_MODE=1`, ports `3100/3101`) enforces fail-closed path guards outside operational directories and `os.tmpdir()`; `run-test-isolated.cjs` (`NODE_ENV=test`) enforces ephemeral temp DBs.
3. **Persistence, Storage & Backup:** SQLite enables `WAL`, `foreign_keys=ON`, `busy_timeout=5000` (no explicit `PRAGMA synchronous`, no `wal_checkpoint` in `closeDb()`). Uploads write directly via `fs.promises.writeFile(..., { mode: 0o640 })` (non-atomic despite comments) and rely on in-memory `DocumentTicketService` (`60s` TTL). Backups use `VACUUM INTO` (`scripts/backup.ts`) plus `deploy/backup-offsite.sh` (`.tar.gz`, optional AES-256-CBC, optional `rclone`), with **no CLI restore script**, **no systemd timers/cron definitions in repo**, and **`verify-dr.ts` checking only live DB/uploads** rather than backup archives (`DEP-DISC-21`–`23`).

---

# Chapter 9: Major Technical Findings

<div class="source-trace">Primary Sources: 62-DEPLOYMENT-CONFIGURATION-OPERATIONAL-DISCREPANCIES.md, 65-CROSS-DOCUMENT-CONSISTENCY-AUDIT.md, 66-MASTER-DISCREPANCY-REGISTRY.md, 67-MASTER-UNKNOWN-LIMITATION-REGISTRY.md</div>

Cross-phase consolidation mapped **104 confirmed discrepancies** into **14 multi-phase clusters (`XREF-01`–`XREF-14`)**. The highest-leverage cross-cutting risks across the entire SUN89 platform are:

| Cluster / IDs | Architectural Issue | Cross-Phase Impact |
| --- | --- | --- |
| **Release & Runtime Packaging (`DEP-DISC-01`–`06`, `17`)** | `tsx` omitted from `package.json` despite `npm ci --omit=dev` + `systemd ExecStart`; `package-release.ts` strips `scripts/`/`docs/`/`dist-server/`; `deploy.sh` targets `:3000` smoke URL; `docs/deployment.md` drifts on Node/paths/service name (`XDOC-07`). | Production deploys from `release:package` skip backup/smoke hooks and risk startup/rollback failures unless mitigated externally. |
| **Config, Proxy & CORS (`SEC-07`, `SEC-18`, `API-DISC-01`, `14`, `DEP-DISC-07`, `10`–`12`, `20`)** | `NODE_ENV` coercion disables prod secret validation; `TRUST_PROXY` defaults `"false"` in prod; Nginx `/assets/` drops security headers; duplicate HSTS (`63072000` vs `31536000`); proxy `10M` cap vs `50MB`/12-file uploads; CORS omits `Idempotency-Key`/`X-Expected-Version` & returns HTTP `500` on rejected origin. | Breaks cross-origin idempotent retries, rate-limit client IP attribution, and multi-file public upload error handling. |
| **Access Control & Stage Supervision (`SEC-01`–`06`, `08`, `15`, `BL-DISC-06`, `API-DISC-15`–`16`)** | Stage 6 rollback `targetStep` bypass (`SEC-01`), Public API registration/IDOR/spoofing (`SEC-02`–`04`), document cross-linking (`SEC-05`), `userService` mass-assignment (`SEC-06`), and `admin` `403` inside SVP-only void during order correction (`SEC-15`/`BL-DISC-06`). | Primary static security and workflow authority remediation targets. |
| **Finance Calculation & Sync (`PD-04`–`07`, `BL-DISC-15`, `17`–`19`, `22`–`25`)** | Dual payment verification paths (`BL-DISC-15`), `S > T` profit divergence (`BL-DISC-18`), client `payoutHistory` PnL lookup bug (`BL-DISC-17`), `CREATE_ORDER` 6-vs-11 field hash asymmetry (`BL-DISC-22`), and `LiveSync` dead `sun89_order_mutated` / `45s` vs `8s` tooltip (`PD-02`, `PD-03`). | Creates temporary ledger/UI discrepancies until reads refresh from canonical backend enrichment. |
| **Backup, DR & Monitoring Gaps (`DEP-DISC-13`, `16`, `21`–`24`)** | `scripts/backup.ts` lacks `ALLOW_OPERATIONAL_WRITE`; `backup-offsite.sh` skips loading `shared/.env`, leaks `-pass` CLI arg, leaves raw snapshots unpruned, and exits `0` without `rclone`; `monitor-health.ts` exits `0` on `DEGRADED`; no CLI restore or WAL cleanup (`-wal`/`-shm`). | Increases operational recovery risk and hides silent backup failures. |

---

# Chapter 10: Technical Documentation Navigation

<div class="source-trace">Primary Sources: 64-TECHNICAL-DOCUMENTATION-COVERAGE-MAP.md, 68-CANONICAL-TECHNICAL-REFERENCE-MAP.md, 69-TECHNICAL-DOCUMENTATION-MAINTENANCE-GUIDELINE.md, README.md</div>

<!-- DIAGRAM: D-68-01 | Canonical domain relationship map linking README.md, Volumes I–III, source phases A–H, and master registries 65–67 (Source: 68-CANONICAL-TECHNICAL-REFERENCE-MAP.md). -->

## 10.1 How to Navigate This Publication & Primary Corpus

- **For Architecture, Database, Flows, and API Contracts:** Read **Volume I (`SUN89-Admin-Technical-Reference-Volume-I.pdf`)**, backed by Markdown sources `01`–`38` (start with `01`, `06`, `08`, `12`, `21`, `31`, `32`).
- **For Security Audits, Formulas, Concurrency, and Business Rules:** Read **Volume II (`SUN89-Admin-Technical-Reference-Volume-II.pdf`)**, backed by Markdown sources `39`–`54` (start with `39`, `44`, `46`, `48`, `50`, `51`, `53`).
- **For Deployment, Persistence, Backups, Audit Findings, and Complete Registries:** Read **Volume III (`SUN89-Admin-Technical-Reference-Volume-III.pdf`)**, backed by Markdown sources `55`–`70` (start with `55`, `56`, `62`, `65`, `66`, `67`, `68`).
- **Source Maintenance:** Original Markdown files `01`–`70` under `docs/technical-documentation/` remain the **primary canonical technical truth**; follow `69-TECHNICAL-DOCUMENTATION-MAINTENANCE-GUIDELINE.md` whenever codebase changes occur and regenerate these derived PDFs using the publication build workflow documented in `publication/README.md`.
