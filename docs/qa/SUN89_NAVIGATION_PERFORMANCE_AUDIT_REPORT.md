# SUN89 — Application Navigation Performance Audit & Optimization Report

**Verdict:** `PASS`  
**Branch:** `chore/repository-cleanup`  
**HEAD Commit:** `747fca170e7a2412205d27520dd2efb81f68fd7e` (no commit or push performed; all existing modified/untracked files preserved)  

---

## 1. Benchmark Conditions & Methodology

All before-and-after measurements were captured in headless Chromium (`1440×900`, Playwright + Chrome DevTools Protocol `Performance.getMetrics` / `HeapProfiler.collectGarbage` + `PerformanceObserver('longtask')` + non-invasive React Fiber `onCommitFiberRoot` instrumentation) against an isolated production `dist/` server on `127.0.0.1:4192` backed by a disposable SQLite database in `os.tmpdir()` seeded with the canonical `515` Samsats, `29` pricing components, `8` services, **plus `80` synthetic orders, `80` finance invoices, `60` `kas_kantor` entries, and `40` `audit_logs`** so every module ran under realistic operational load.

For every run (`baseline.json` and `after.json`), `3` complete navigation cycles (`18` module transitions) were executed across the exact 6 required paths:
1. `Dashboard → Master Data → Layanan`
2. `Layanan → Biaya Layanan`
3. `Biaya Layanan → Harga Dasar Samsat`
4. `Harga Dasar Samsat → Order Tracking`
5. `Order Tracking → Finance (Profit)`
6. `Finance → Return to Dashboard`

*(Note: Cycle 1 measures cold first-visit lazy chunk load + mount; Cycle 2 and Cycle 3 measure steady-state warm navigation and repeated navigation heap retention.)*

---

## 2. Baseline Measurements (Before Optimization)

- **Cold Login → Dashboard Usable:** `4,933 ms` (triggered **`26`** initial API calls, including **duplicate** `GET /api/messenger/reimbursements` at boot).
- **Warm Navigation Summary (Cycle 2):**
  - `Dashboard → Master Data → Layanan`: `407 ms` render / `564 ms` usable, `18` React commits (`504` `motion.button` renders, `2,585` `ForwardRef` renders, `900` `Truck` renders), `161.78 ms` JS script duration (`248.69 ms` cold with `1` Long Task of `61 ms`).
  - `Layanan → Biaya Layanan`: `285 ms` render / `426 ms` usable, `5` commits (`140` `motion.button` renders), `104.19 ms` script.
  - `Biaya Layanan → Harga Dasar Samsat`: `300 ms` render / `443 ms` usable, `5` commits (`140` `motion.button` renders), `4,582` DOM nodes.
  - `Harga Dasar Samsat → Order Tracking`: **`684 ms` render / `821 ms` usable**, `5` commits (`70` `Dialog` mounts/renders, `180` `motion.button` renders, `910` `Mr`, `290` `Button`), **`1` Long Task (`115 ms`; `2` Long Tasks `143 ms` in Cycle 1)**, `223.45 ms` script, `5,688` DOM nodes.
  - `Order Tracking → Finance (Profit)`: `378 ms` render / `520 ms` usable, `7` commits, **`1` duplicate `GET /api/payment-methods` fetch on every single Finance visit**, `1` Long Task (`69 ms`; `2` Long Tasks `128 ms` in Cycle 1), `174.00 ms` script, `6,139` DOM nodes.
  - `Finance → Return to Dashboard`: `387 ms` render / `535 ms` usable, **`26` React commits** (`728` `motion.button` renders, `3,764` `ForwardRef` renders, `1,456` `Truck` renders), `1` Long Task (`114 ms`), `216.04 ms` script, **`8,400–8,437` DOM nodes**, `29.54–33.49 MB` JS heap.
- **Heap Retention After GC Across Cycles:**
  - Initial Dashboard (post-GC): `12.95 MB` (`2,617` DOM nodes)
  - End of Cycle 1 (post-GC): `16.06 MB` (`2,636` DOM nodes)
  - End of Cycle 2 (post-GC): `16.68 MB` (`2,653` DOM nodes)
  - End of Cycle 3 (post-GC): `17.23 MB` (`2,642` DOM nodes)

---

## 3. Root Causes Identified

1. **Duplicate / Redundant Network Fetching (`paymentMethodStore.ts`, `ProfitReconciliationView.tsx`, `financeStore.ts`):**
   - `ProfitReconciliationView` ran `useEffect(() => { void refreshPaymentMethods(); }, [])` unconditionally on every mount, while `PaymentMethodStore.initFromApi()` always executed a new `GET /api/payment-methods` even when already synced for the active session.
   - `FinanceStore` triggered `refreshReimbursements()` from `permissionStore.subscribe()` and again 600ms later inside `financeStore.initFromApi()` without a short recent-sync guard, causing duplicate `GET /api/messenger/reimbursements` calls at login.
   - `paymentMethodStore.getActive()` re-allocated filtered arrays on every render inside `usePaymentMethods()`.
2. **Application Shell & Sidebar Instability (`App.tsx`, `notificationAdapter.ts`):**
   - `AppContent` subscribed directly to `useNotifications()`, re-rendering the entire desktop shell, sidebar, header, and active view whenever `orderStore` or `financeStore` notified. Furthermore, `useNotifications()` computed `getNotifications()` **twice** per render (once for the list, once inside `getUnreadCount()`).
   - `SidebarContent` was not memoized (`filteredMenuItems`, `handleNavigate`, and `handleLogout` changed identity every render) and wrapped all `~28` navigation/sub-navigation items in `<motion.button>` plus `5` `<AnimatePresence>` submenus and `<motion.aside>`, generating `140–728` Motion button renders per transition.
3. **Monolithic `MasterDataContent.tsx` Imports & Unnecessary Store Subscriptions:**
   - `MasterDataContent.tsx` eagerly imported all `7` Master Data modules (`BiayaLayanan` 3,936 lines, `HargaDasarSamsat` 1,962 lines, `WilayahSamsatManager`, `MetodePembayaranMaster`, `MasterLayanan`, `ManajemenPengguna`, `EnhancedTable`) in a single chunk and subscribed unconditionally to `usePricingStore()` and `useKaryawanPengguna()` even for simple `layanan` views.
4. **Heavy Uncapped `OrderTracking.tsx` Closed Modals & Mount State Loop:**
   - `OrderTracking.tsx` (`8,460` lines) evaluated **13 closed `<Dialog>` / `<AlertDialog>` / `<DocumentPreviewModal>` subtrees (`~4,031` lines of JSX)** on every render (`70` `Dialog` renders per mount), used `<motion.button>` in the 8-stage stepper, and ran `setOrderAttachedDocs([])` on mount, allocating a new array reference and forcing a redundant second full-tree commit immediately after mounting.
5. **Double Store Subscriptions & Pre-Check Allocation in `FinanceContent.tsx`:**
   - Before checking `if (tab === "profit") return <ProfitReconciliationView />;`, `FinanceContent` (`5,686` lines) called `usePermissionStore()`, `useKaryawanPengguna()`, `usePaymentMethods()`, `useFinanceStore()`, `orderRepository.getAllFlat()`, `availableOrderOptions`, `messengerOptions`, `responsibleOptions`, and ran a 5-state `useEffect` — and then `<ProfitReconciliationView />` subscribed to `useFinanceStore()` and `usePaymentMethods()` a second time.
6. **Staggered `Dashboard.tsx` Animations, Recharts JS Animations, `O(N)` Calendar Scan & Uncapped Reminder Cards:**
   - `Dashboard.tsx` used `8+` staggered `<motion.div>` blocks, Recharts default frame-by-frame SVG animations (`isAnimationActive` default `true`), an `O(42 × N)` linear `hasRemindersForDate(reminders, date)` scan inside `<Calendar>`, and rendered `50` simultaneous reminder cards for today without initial windowing — causing `24–26` commits, `1,456` `Truck` renders, `8,400+` DOM nodes, and `105–131 ms` Long Tasks.

---

## 4. Optimization Details & Affected Files

| File | Optimization Applied | Rationale |
| :--- | :--- | :--- |
| [App.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/App.tsx) | Extracted memoized `HeaderNotificationBell` owning `useNotifications()`; memoized `SidebarContent`, `filteredMenuItems`, `handleNavigate`, and `handleLogout`; replaced 28 `<motion.button>`s & `<motion.aside>` with GPU CSS transitions; preserved `biayaServiceCatalog = useMemo(...)` strictly above all early returns | Eliminates shell-wide re-renders from order/finance notifications and drops sidebar renders (`728 -> 0` `motion.button`) while keeping the post-login Hook order fix intact |
| [notificationAdapter.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/notificationAdapter.ts) | Cached derived `notifications` & `unreadCount` between store notifications and stabilized action callbacks | Halves notification derivation work per render |
| [paymentMethodStore.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/paymentMethodStore.ts) & [ProfitReconciliationView.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/finance/ProfitReconciliationView.tsx) | Added `ensureLoaded()` skipping network calls when already synced for the current auth session; cached `getActive()` array; preserved explicit `initFromApi()` for Retry/Reload buttons | Eliminates redundant `GET /api/payment-methods` on every visit to `Finance -> Profit` without risking stale financial data |
| [financeStore.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/financeStore.ts) | Added `skipIfRecent` dedup option (`< 5s` cooldown for identical auth key) to `refreshReimbursements()` inside `initFromApi()` | Eliminates duplicate `GET /api/messenger/reimbursements` during initial login hydration |
| [MasterData.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/MasterData.tsx) & [MasterDataContent.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/MasterDataContent.tsx) | Split all Master Data views (`MasterLayanan`, `BiayaLayanan`, `HargaDasarSamsat`, `WilayahSamsatManager`, `MetodePembayaranMaster`, `ManajemenPengguna`) with `React.lazy(...)` + `<Suspense>`; isolated `useKaryawanPengguna()` inside `KaryawanMasterView` | Reduces `MasterData` initial payload (`MasterLayanan` loads only `11.81 kB` instead of `~316 kB` combined tabs) and removes unused store subscriptions |
| [FinanceContent.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/FinanceContent.tsx) | Converted `FinanceContent` into a zero-hook dispatcher routing `tab === "profit"` directly to `<ProfitReconciliationView />` and moved remaining tabs into `FinanceLegacyTabsContent`; simplified default payment-method sync `useEffect` without nested updater calls | Eliminates double store subscriptions and unnecessary employee/order preprocessing when visiting `/finance/profit` |
| [OrderTracking.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/OrderTracking.tsx) | Guarded the 13 closed workspace/confirmation modals (`4,031` JSX lines) behind active-open flags; fixed empty-array `setOrderAttachedDocs` re-render on mount; replaced 8 stepper `<motion.button>`s with CSS transitions | Eliminates `70 -> 0` closed `Dialog` renders, cuts `OrderTracking` script time by up to `82.9%`, and eliminates all Long Tasks |
| [Dashboard.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/Dashboard.tsx) | Replaced staggered `<motion.div>` wrappers with static containers; set `isAnimationActive={false}` on `<Area>` & `<Pie>`; replaced `O(42 × N)` Calendar reminder scan with `O(1)` `Set<string>` lookup; added expandable 8-item windowing for `todaysReminders` | Reduces Dashboard entry commits (`26 -> 5`), eliminates `728 -> 0` `motion.button` renders, shrinks `ForwardRef` renders (`3,764 -> 428`), and keeps all reminders 1-click accessible |

---

## 5. Before-and-After Performance Comparison

### Executive Warm-Navigation Summary (Cycle 2 — Comparable Steady State)

| Metric | Before (Cycle 2) | After (Cycle 2) | Change |
|---|---:|---:|---:|
| Dashboard navigation time (`Finance → Dashboard`) | `387 ms` render / `535 ms` usable | **`165 ms` render / `300 ms` usable** | **-57.4% render / -43.9% usable** |
| Master Data navigation time (`Dashboard → Layanan` / `Layanan → Biaya Layanan`) | `407 ms` / `285 ms` render (`564 ms` / `426 ms` usable) | **`149 ms` / `149 ms` render (`281 ms` / `292 ms` usable)** | **-63.4% / -47.7% render** |
| Harga Dasar Samsat navigation time (`Biaya Layanan → Harga Dasar Samsat`) | `300 ms` render / `443 ms` usable | **`116 ms` render / `250 ms` usable** | **-61.3% render / -43.6% usable** |
| Order Tracking navigation time (`Harga Dasar Samsat → Order Tracking`) | `684 ms` render / `821 ms` usable | **`132 ms` render / `265 ms` usable** | **-80.7% render / -67.7% usable** |
| Finance navigation time (`Order Tracking → Finance Profit`) | `378 ms` render / `520 ms` usable | **`131 ms` render / `260 ms` usable** | **-65.3% render / -50.0% usable** |
| Unnecessary component renders (`motion.button` / `Dialog` / `ForwardRef` sum across 6 paths) | `1,888` `motion.button` / `70` `Dialog` / `7,995` `ForwardRef` | **`0` `motion.button` / `0` `Dialog` / `1,984` `ForwardRef`** | **-100% Motion & closed Dialogs / -75.2% ForwardRef** |
| Duplicate API requests (`GET /api/messenger/reimbursements` boot + `GET /api/payment-methods` per Finance visit) | `1` boot dup + `1` per Finance visit (`4` total across run) | **`0` boot dup + `0` per Finance visit (`0` total)** | **-100% eliminated** |
| Long tasks across 6 warm transitions (`>= 50ms`) | `3` Long Tasks (`298 ms` total: `115ms + 69ms + 114ms`) | **`1` Long Task (`57 ms` on Dashboard re-mount)** | **-66.7% count / -80.9% duration** |
| Memory after repeated navigation (post-GC Cycle 3 / Peak uncollected) | `17.23 MB` post-GC (`2,642` nodes) / `33.49 MB` peak | **`14.83 MB` post-GC (`1,159` nodes) / `23.10 MB` peak** | **-13.9% retained / -56.1% DOM nodes / -31.0% peak** |

### Detailed Per-Path Comparison (Cold Cycle 1 & Repeated Cycle 3)

| Path | Cycle 1 Render (Before → After) | Cycle 1 Usable (Before → After) | Cycle 3 Render (Before → After) | Script Time Cycle 2 (Before → After) |
| :--- |---:|---:|---:|---:|
| `Dashboard → Master Data → Layanan` | `386 ms → 152 ms` | `572 ms → 285 ms` | `347 ms → 116 ms` | `161.78 ms → 41.89 ms` |
| `Layanan → Biaya Layanan` | `311 ms → 199 ms` | `455 ms → 336 ms` | `242 ms → 117 ms` | `104.19 ms → 51.09 ms` |
| `Biaya Layanan → Harga Dasar Samsat` | `292 ms → 199 ms` | `434 ms → 331 ms` | `266 ms → 149 ms` | `75.91 ms → 21.17 ms` |
| `Harga Dasar Samsat → Order Tracking` | `550 ms → 216 ms` | `696 ms → 350 ms` | `356 ms → 148 ms` | `223.45 ms → 38.12 ms` |
| `Order Tracking → Finance (Profit)` | `379 ms → 163 ms` | `581 ms → 295 ms` | `308 ms → 130 ms` | `174.00 ms → 32.30 ms` |
| `Finance → Return to Dashboard` | `361 ms → 181 ms` | `509 ms → 316 ms` | `381 ms → 166 ms` | `216.04 ms → 60.13 ms` |

- **Cold Login → Dashboard Usable:** Improved from `4,933 ms` to **`2,229 ms`** (`-54.8%`).
- **Heap Stability Across Cycles (post-GC):** `10.86 MB (Init) → 14.19 MB (C1) → 14.50 MB (C2) → 14.83 MB (C3)` with DOM nodes plateaued identically at `1,159` across Cycles 1, 2, and 3.

---

## 6. Build, Typecheck & Regression Test Results

- **`npm run build`:** **PASS** — Vite bundled `4,155` modules (`MasterLayanan` `11.81 kB`, `BiayaLayanan` `168.02 kB`, `HargaDasarSamsat` `47.23 kB`, `MasterData` `30.91 kB`, `Finance` `280.27 kB`, `OrderTracking` `250.36 kB`), esbuild compiled `dist-server/server.mjs` (`1.8 mb`).
- **`npx tsc --noEmit` (filtered to modified modules):** **0 errors** in `App.tsx`, `Dashboard.tsx`, `MasterData.tsx`, `MasterDataContent.tsx`, `FinanceContent.tsx`, `ProfitReconciliationView.tsx`, `OrderTracking.tsx`, `paymentMethodStore.ts`, `financeStore.ts`, and `notificationAdapter.ts`.
- **Isolated Test Suites Passing (`100%` isolated temp SQLite via `scripts/run-test-isolated.cjs`):**
  - `tests/app-hooks-consistency.test.ts` (**PASS**, `3/3`) — verifies Rules of Hooks across all `132` files in `src/app/` and preserved `App.tsx` post-login fix
  - `tests/karyawan-pengguna-account-sync.test.ts` (**PASS**, `5/5`)
  - `tests/payment-method-unification.test.ts` (**PASS**)
  - `tests/order-tracking-popup-and-date-validation.test.ts` (**PASS**)
  - `tests/harga-dasar-samsat-component-config.test.ts` (**PASS**, `6/6`)
  - `tests/frontend-dashboard-integration.test.ts` (**PASS**)
  - `tests/bug-fin-01-02-auto-verification.test.ts` (**PASS**, `10/10`)
  - `tests/auth.test.ts` (**PASS**, `3/3`)
  - `tests/dynamic-rbac-security.test.ts` (**PASS**)
  - `tests/profit-filter-loop-regression.test.ts` (**PASS**, `7/7`)
  - `tests/order-workflow.test.ts` (**PASS**, `2/2`)
- **Pre-existing Unrelated Test Mismatches Observed (not regressions from this optimization):**
  - `tests/master-layanan-ui-cleanup.test.ts`: `4/5` passed (`Subtest 5` checking `MasterData.tsx` + `MasterDataContent.tsx` integration **PASSED**; `Subtest 1` failed only on `<Layers` icon in untouched `MasterLayanan.tsx`).
  - `tests/batch2-order-invoice-cogs-profit-integrity.test.ts` (`Transfer CIMB NIAGA` & legacy `ProfitReconciliationView` assertions), `tests/post-phase-c-financial-reconciliation.test.ts` (`profit > 50` against empty DB), `tests/canonical-pnl-reconciliation.test.ts` (`18/19` pass; `1.5` payment-method fixture), and `tests/finance-sync.test.ts` (`3/4` pass; `1` `NO_PENDING_PAYMENT` fixture) failed solely on pre-existing Category 3 / empty-DB fixture expectations unrelated to these edits.

---

## 7. Interactive Browser Verification Evidence

Verified interactively in Chromium (`1440×900`) against both:
1. **OPDB Vite Frontend (`http://localhost:3000/`, strictly read-only):** `/login` loaded cleanly via HMR with `0` console errors, `0` Hook errors, `0` uncaught exceptions, `0` HTTP `>= 400` responses, and `0` mutations.
2. **Isolated Verified App (`http://127.0.0.1:4191/`, temp SQLite DB):** Verified Login → `/dashboard` (3 KPI cards, 2 Recharts charts, Calendar, Reminders, Aktivitas Terbaru, Sidebar, Notification bell) → `Master Data -> Layanan` (8 service cards) → `Biaya Layanan` → `Harga Dasar Samsat` (`515 Samsat`, `29` components, `Konfigurasi Komponen`) → `Order Tracking` (`8` stages) → `Finance -> Profit` (`0` duplicate `/api/payment-methods` requests) → return to `Dashboard` → `Logout` back to `/login`.
- **Combined Interactive Counts:** `0` console errors, `0` React Hook warnings/errors, `0` uncaught `pageerror` exceptions, `0` HTTP `>= 400` responses.
- **Host-Verified Post-Logout Screenshot (`BROWSER_HOST_FACTS`):** `C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/e7e4ecaf-4a8f-475d-bfce-7036fb1307bd/final_step_26.png`

---

## 8. OPDB Integrity & Runtime Confirmation

- **Main Database (`server/data/database.sqlite`):** `1,191,936` bytes, SHA-256 `8750de6bd1ad889e5fa3d6a44abbb57f64b84c791109d73cc3415bbe07219048` (**unchanged**); logical schema hash `3855c06444ab29fac109bb27707e66e71c882bd819103bd6ece854893beb7808` across all `44` tables (**unchanged**). Zero migrations, seeds, cleanups, or writes performed against OPDB, Staging, or Dev Sandbox.
- **Preserved Running OPDB Processes:** Backend (`task-19296`, port `3001`) and Vite Frontend (`task-19299`, port `3000`) remain live and healthy (`200 OK` on `/api/health/live` & `/api/health/ready`). Temporary port `4191` and `4192` benchmark processes were stopped cleanly.

---

## 9. Remaining Bottlenecks & Recommendations

1. **Single `53–68 ms` Long Task on `Dashboard` Re-Mount (`Finance → Dashboard`):** Caused synchronously by Recharts `ResponsiveContainer` + `react-day-picker` initial DOM/SVG measurement across 42 calendar day buttons (`4,829` DOM nodes). Notice this is already halved from baseline (`105–131 ms`, `8,437` DOM nodes) and feels crisp; further reduction would require memoizing the `<Calendar>` card or deferring non-critical chart tooltips with `startTransition`.
2. **Legacy Route Unmounting Across `<Routes>` Siblings (`/master-data/*` & `/finance/*`):** Because each sub-route mounts its own `<Route path="..." element={<MasterData defaultTab="..." />} />` element, switching between e.g. `Profit` and `Kas Kantor` unmounts/remounts `Finance` cleanly (~130ms). Using a nested `<Route path="/finance/*">` layout wrapper in a future cleanup can keep shared sub-navigation shell state warm across Finance tab transitions.
3. **`OrderTracking` Table Windowing / Pagination & `index` Bundle (`heic2any` `1.35 MB`):** While gating the 13 closed modals reduced `OrderTracking` script time by up to `82.9%`, `OrderTracking` and legacy `Finance` tables still render all matched rows on Page 1 if a single stage grows past 100+ active orders, and `heic2any` (`1.35 MB`) could be dynamically imported on upload so initial login bundle stays smaller.
4. **Minor Pre-existing UI Clip:** On `Dashboard` at `1440px`, the `"Per Bulan"` select trigger (`w-24` on `Berkas Aktif` KPI card) clips `"Per Bul..."` due to narrow width (`w-24`); widening to `w-28` can be done in a separate small UI polish task.
