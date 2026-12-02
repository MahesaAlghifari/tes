# SUN89 BIRO JASA — PHASE 2H: REMOVE UNRELATED HARDCODE & DEAD BUSINESS LOGIC

Tanggal Audit: 1 Desember 2026  
Status: **Selesai & Tervalidasi (Zero Mutation pada OPDB & Staging)**  
Baseline Repository: Branch `main`, commit `2e469d6 update` (dengan seluruh pekerjaan lokal Phase 2A–2H tetap dipertahankan utuh).

---

## 1. Fresh Preflight & Kondisi Repository

Preflight dijalankan langsung di workspace tanpa perintah Git yang mengubah state:
- **Branch & HEAD**: `main` @ `2e469d6 update`.
- **Perubahan Lokal & Untracked**: Seluruh pekerjaan lokal dari Phase 2A–2H (termasuk UI review 7 kelompok pending di `SystemSsotSettingsPanel` / `Phase2hPendingReviewPanel`, binding SSOT pada 5 dialog cetak, dan `tests/fase2h-pending-review-and-ssot-completion.test.ts`) tetap dipertahankan utuh.
- **Perlindungan OPDB & Staging (Read-Only)**:
  - `server/data/database.sqlite` (`6,033,408` bytes): `SHA256 = 1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2`
  - `server/data/database.sqlite-shm` (`32,768` bytes): `SHA256 = 442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1`
  - `server/data/database.sqlite-wal` (`7,597,312` bytes): `SHA256 = 4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3`
  - Tidak ditemukan file SQLite staging terpisah di repository.
- **Batasan 7 Area Inti (Dilindungi Penuh)**:
  1. A. Master Parameter (`estimationStore`, `estimationEngine`, `formulaBuilder`, DB templates)
  2. B. Input Buat Order — 15/15 field (`BuatOrder`, `generalCostVariables`, `buatOrderFormHelpers`)
  3. C. Detail Komponen Estimasi — 19 komponen (`MASTER_PRICING_CATALOG`, `samsat_pricing`)
  4. D. Mutasi Masuk — 11 komponen
  5. E. Mutasi Keluar — 19 komponen
  6. Tarif & Biaya Operasional (`service_pricing_configs`, `service_standard_pricing`, `samsat_operational_tariffs`)
  7. Simulasi Real-Time (`BiayaLayanan`, `WorkspaceSimulationPanel`, `WorkspaceCategoryPanels`)
  Beserta canonical estimation/formula evaluator, canonical profit/COGS (`canonicalProfitEngine`, `labaRugiCanonical`, `profitReconciliationCanonical`), historical snapshots (`accIdAmount`, `biayaCetakSkp`, `orders.data_json`), dan Stage 5–8 projection.

---

## 2. Ringkasan Kuantitatif Temuan Audit (Repo-Wide)

Audit menyeluruh dijalankan secara paralel di 3 layer (`src/app/` + `src/data/`, `src/domain/`, dan `server/src/` + `scripts/`) dengan verifikasi referensi silang lintas `src/`, `server/`, `tests/`, `scripts/`, `e2e/`, dan `package.json`.

- **Total temuan terinventarisasi**: **129 temuan** (Frontend & Data: `36`, Domain: `33`, Backend & Scripts: `60`).

---

## 3. Distribusi Klasifikasi (KEEP, REMOVE, MIGRATE, PENDING)

| Klasifikasi | Frontend & Data (`src/app`, `src/data`) | Domain (`src/domain`) | Backend & Scripts (`server/src`, `scripts`) | Total |
|---|---:|---:|---:|---:|
| **REMOVE** *(terbukti 0 caller aktif / mock di luar 7 area inti)* | 18 entri (39 simbol/blok kode) | 15 entri (18 simbol/fungsi/tipe) | 22 entri (26 simbol/route/helper) | **55 entri** *(dievaluasi konservatif)* |
| **MIGRATE** *(aktif namun perlu pemindahan bertahap ke DB/SSOT)* | 7 | 4 | 13 | **24 entri** |
| **PENDING** *(ada test legacy, dual route/table legacy, atau keputusan bisnis pending)* | 5 | 4 | 12 | **21 entri** |
| **KEEP** *(7 area inti, G4 teknis/keamanan, tombstones aktif)* | 6 kelompok utama | 10 kelompok utama | 13 kelompok utama | **29 kelompok utama** |

> **Catatan Konservatif**: Dari seluruh kandidat `REMOVE`, item yang masih dipakai oleh test lama (seperti `classifyCost`, `toOrderPaymentStatus`, `buildDraftMapForTarget`/`areDraftMapsEqual`, `buildVehicleEstimationSummary`, `extractGeneralRuleEstimatesFromTemplate`), script QA `scripts/verify-production-runtime.cjs` / `scripts/post-reset-operational-verification.ts`, atau fallback akun/password dev (`"admin123"` di `userService.ts`/`employeeService.ts`, `"081200000000"` di `orderStore.ts`) sengaja **TIDAK dihapus** pada fase ini (ditahan sebagai `PENDING`/`MIGRATE`) agar tidak mematahkan test atau kontrak yang belum diaudit migrasi tesnya. Hanya item dengan **bukti 0 caller aktif/historis atau mock/contradictory G1 murni di luar 7 area inti** yang dieksekusi bersih.

---

## 4. Daftar Hardcode & Dead Code yang Dihapus atau Dibersihkan

### A. Domain Layer (`src/domain/`)

| File & Lokasi | Nama Hardcode / Dead Symbol | Kategori | Tindakan | Alasan & Bukti |
|---|---|---|---|---|
| `src/domain/order/types.ts:479-507` | `getDefaultSamsatProcesses` (hardcode harga `mk-1..6` `30000–75000` & `mm-1..5` `50000–225000`) + unused imports di `OrderTracking.tsx`, `orderStore.ts`, `orderService.ts` | G1/G2/G3 | **REMOVE** | 0 call site di seluruh repo; digantikan oleh `MASTER_PRICING_CATALOG` + DB `samsat_pricing`. |
| `src/domain/finance/labaRugiCanonical.ts:1028` | `isTransferDesc` | G3 | **REMOVE** | Helper internal tak pernah dipanggil (`selfCount === 1`); baris lain langsung memanggil `isInternalTransferTransaction`. |
| `src/domain/finance/types.ts:311,872,888,904,919,939` | `BelumKurangBayarItem`, `ProfitTerpendingItem`, `CashbackTerpendingItem`, `TagihanItem`, `PenjualanItem` | G2/G3 | **REMOVE** | 0 consumer di `src/`, `server/`, `tests/`, `scripts/` (`PayoutType` yang aktif tetap dipertahankan). |
| `src/domain/finance/datePeriod.ts:234` | `formatWibYmd` | G3 | **REMOVE** | 0 consumer di seluruh repo (`parseWibDateInfo` / `parseDateFlexibleWib` yang dipakai). |
| `src/domain/finance/paymentMethodCanonical.ts:230` | `formatSinglePaymentMethodLabel` | G3 | **REMOVE** | 0 consumer di seluruh repo. |
| `src/domain/pricing/pricingResolver.ts:275` | `OperationalDeliveryMethod` | G3 | **REMOVE** | Export type tak terpakai (`0` referensi eksternal). |
| `src/domain/pricing/types.ts:123-131` | `ServicePackageConfig` | G2/G3 | **REMOVE** | Digantikan `ServiceFeeConfig` & `ServiceStandardPricing`; hanya dipakai 3 dead wrapper di `pricingStore.ts` + unused import di `pricingRepository.ts:8`. |

### B. Frontend, UI & Stores (`src/app/`, `src/data/`)

| File & Lokasi | Nama Hardcode / Dead Symbol | Kategori | Tindakan | Alasan & Bukti |
|---|---|---|---|---|
| `src/app/data/pricingStore.ts:45,249-292,319-325,883-889,1035-1046,1152-1155,1216,1570,1749,2575-2656,2675-2721,3029-3048,3595-3908,4166-4229` | 6 array row cache legacy (`mutasiASRows`, `mutasiLDRows`, `balikNamaRows`, `tarikBerkasRows`, `duplikatSTNKRows`, `hargaDasarRows`), 4 map (`MUTASI_LD_ROW_KEY_MAP`..`DUPLIKAT_STNK_ROW_KEY_MAP`), & 27 dead method termasuk `getServicePackages`/`getServicePackage`/`updateServicePackage` (hardcode `"samsat-jakarta-timur"` & `50000`), `updateSamsatItem`, `addSamsatItem`, `getEffectiveSamsatPricing`, `deleteSamsatPrice`, `add/update/deleteBiayaLainnya`, `get/update/add/deleteMutasiASRow`, `deleteBiayaLayananRow`, `get/update/add/deleteMutasiLDRow`/`BalikNamaRow`/`TarikBerkasRow`/`DuplikatSTNKRow`/`HargaDasarRow` | G2/G3 | **REMOVE** | 0 caller aktif di seluruh repo (`BiayaLayanan` & UI modern membaca `serviceConfigs`/`samsatOverrides`/`nationalPricing` langsung); menghilangkan 470+ baris dead legacy code & sisa hardcode `"samsat-jakarta-timur"` / `50000`. |
| `src/app/data/estimationStore.ts:383,545-600,883-955` | `syncToBackend`, `toggleIncludeInTotalAsync`, `addManualComponentAsync`, `removeManualComponentAsync`, `toggleIncludeInTotal`, `addManualComponent`, `removeManualComponent` | G3 | **REMOVE** | 0 caller di seluruh repo (`Workspace` memakai `updateTemplate`, `updateComponentRule`, `toggleComponentAsync`). |
| `src/app/data/messengerTaskAdapter.ts:124,889,1157,2633,3267,3679,4181-4193` | `mapToStatusCode`, `isTaskAssignedToOther`, `getMessengerStatsForEmployee`, `addAdditionalProcess`, `updateMessengerChecklist`, `uploadMessengerEvidence`, & `AVAILABLE_SAMSAT_COMPONENTS` (hardcode `"samsat-cibinong"`) | G1/G3 | **REMOVE** | 0 caller di seluruh repo; menghapus inisialisasi tarif hardcoded `"samsat-cibinong"` di level modul. |
| `src/data/repositories/financeRepository.ts:346`, `pricingRepository.ts:321`, `userRepository.ts:119` | `InMemoryFinanceRepository`, `InMemoryPricingRepository`, `InMemoryUserRepository` | G3 | **REMOVE** | Alias lama fase in-memory; 0 import di seluruh repo. |
| `src/app/data/penjualanContractData.ts:82-152` | `BELUM_KURANG_BAYAR_COLUMNS_CONTRACT`, `PROFIT_TERPENDING_COLUMNS_CONTRACT`, `CASHBACK_TERPENDING_COLUMNS_CONTRACT` | G3 | **REMOVE** | 0 caller di seluruh repo (termasuk `tests/` & `e2e/`). |
| `src/app/data/dashboardAdapter.ts:440-451` | `hasRemindersForDate` | G3 | **REMOVE** | 0 caller (`Dashboard.tsx` memakai `reminderDateKeys.has`). |
| `src/app/components/PlateNumberInput.tsx:78-81` | `normalizePlateNumberForSearch` | G3 | **REMOVE** | 0 caller di seluruh repo. |
| `src/app/utils/financeFormatters.tsx:99,181-200` | `formatDateIndonesian`, `toSentenceCase` | G3 | **REMOVE** | 0 caller di seluruh repo. |
| `src/app/utils/auditLog.ts:209-272` | `clearLogs`, unreachable body setelah `throw` di `clearLogsOnServer()`, `useAuditLog()` | G3 | **REMOVE** | `clearLogsOnServer()` langsung me-throw `BD-RBAC-01` sehingga baris `216-259` tak pernah tereksekusi; `clearLogs` & `useAuditLog` 0 caller. |
| `src/app/components/AuditLog.tsx:36-38,167-183,500-642` | State/handler mati Clear History + 2 mock dialog (`isDocumentViewOpen` placeholder PDF & `isInvoiceViewOpen` faktur fiktif `BP DEDE`, `BJ_25-09_1915`, `BCA 7175095764 a/n. ANISA SUSANTI`, `Tel: 021-83715981`, `Rp 900.000`) | G1/G3 | **REMOVE** | Dialog PDF hanya teks placeholder dan Invoice menampilkan data statis fiktif di luar modul Order/Finance; 0 test atau E2E mengandalkan dialog mock ini. |
| `src/app/components/Settings.tsx:41-42,533-570` | `is2FAEnabled` state lokal non-persisten & Card mock toggle 2FA OTP | G1 | **REMOVE** | Tidak terhubung ke backend/auth service (hanya toggle `useState` lokal + toast). |
| `src/app/components/messenger/MessengerProfileView.tsx:88,91,156,160` | Fallback hardcoded `"EMP-0004"`, `"Jabodetabek (Bogor, Depok, Cibinong)"`, `"In-Memory Operational Store"`, badge `"v2.4-MOCK"` | G1 | **REMOVE** | Diganti tampilan dinamis dari `currentUser` (`"-"`, role aktif, `"Admin SUN89 • Database SSOT"`, `"Production"`). |
| `src/app/components/OrderTracking.tsx:4470` | Fallback `order.tanggalDiterima \|\| "2024-11-22"` | G1 | **REMOVE** | Diganti `order.tanggalDiterima \|\| order.createdAt \|\| "-"` agar tidak memalsukan tanggal 2024. |
| `src/data/api/apiFinanceProvider.ts:305` | Fallback `inv.jatuhTempo \|\| "2026-10-15"` | G1 | **REMOVE** | Diganti `inv.jatuhTempo \|\| "-"` (mengikuti data SSOT/DB aktual). |
| `src/app/components/FinanceContent.tsx:1676-1678` | Branch unreachable `if (tab === "profit")` di `FinanceLegacyTabsContent` | G3 | **REMOVE** | Sudah ditangani lebih dulu di `FinanceContent` L192 (`ProfitReconciliationView`). |
| `src/app/components/FinanceAddPage.tsx:692-760` | `createStagingDemoDraftRows` (draft sintetis `Budi Santoso`, `Siti Aminah`, `0812-0000-0001/2`) | G1 | **REMOVE** | 0 referensi pada `tests/` maupun `e2e/` (`demoDrafts`). |

### C. Backend & Scripts (`server/src/`)

| File & Lokasi | Nama Hardcode / Dead Symbol | Kategori | Tindakan | Alasan & Bukti |
|---|---|---|---|---|
| `server/src/repositories/dbNotificationSettingsRepository.ts:40,49` | Fallback email demo `["admin@sunbirojasa.com"]` | G1 | **REMOVE** | Bertentangan langsung dengan `seed.ts:248-255` (`JSON.stringify([])` netral tanpa email demo hardcoded). |
| `server/src/services/messengerService.ts:969` | Fallback nominal palsu `\|\| 1500000` pada `tagihan` riwayat kurir | G1 | **REMOVE** | Diganti `?? 0` konsisten dengan baris `:1660` (`totalTagihan ?? 0`). |
| `server/src/routes/pricingRoutes.ts:127-132` | Route duplikat `POST /api/pricing/samsat-tariffs` | G2/G3 | **REMOVE** | Seluruh frontend & test memakai `PUT /samsat-tariffs` (`0` caller `POST`). |
| `server/src/services/auditService.ts:32-40` & `server/src/repositories/dbAuditRepository.ts:82,119` | `AuditService.clearLogs`, `DbAuditRepository.clearAllLogs`, `DbAuditRepository.getSecurityLogs` | G3 | **REMOVE** | Route audit clear selalu ditolak HTTP 405 `AUDIT_LOG_IMMUTABLE`; ketiganya punya `0` caller aktif. |
| `server/src/controllers/documentController.ts:162` | Alias `createDocumentTicket = createAccessTicket` | G3 | **REMOVE** | `documentRoutes.ts:73` memakai `createAccessTicket`; 0 caller alias. |
| `server/src/services/documentService.ts:196` | `DocumentService.getDocumentBuffer` | G3 | **REMOVE** | 0 caller (`documentController` stream file langsung). |
| `server/src/services/documentTicketService.ts:138,177,184,191,198` | `revokeTicket`, `sweepExpiredTickets`, `getActiveTicketCount`, `getUsedTicketCount`, `clearAll` | G3 | **REMOVE** | 0 caller di `server/`, `src/`, `tests/`, `scripts/`. |
| `server/src/repositories/dbDocumentRepository.ts:155,167` | `hardDelete`, `linkInvoice` | G3 | **REMOVE** | 0 caller (`softDelete`/`permanentErasureService` & `linkOrder` yang dipakai). |
| `server/src/repositories/dbOrderCorrectionRepository.ts:45` | `listByOrderNo` | G3 | **REMOVE** | 0 caller (`listAll({ orderNo })` & `getPendingByOrderNo` yang dipakai). |
| `server/src/services/financeService.ts:167,2767,3468,4004` & `server/src/repositories/dbFinanceRepository.ts:2042,2262` | `getOrderPayments`, `getCashbackHistory`, `deletePengeluaran`, `deleteKasMessenger` | G2/G3 | **REMOVE** | Controller memakai `getInvoicePayments`, `getCashbackHistoryPaginated`, dan `permanentDeleteService` (`0` caller di `server/`, `src/`, `tests/`). |
| `server/src/services/orderService.ts:4276` | `autoSpawnSamsatResultPickup` | G3 | **REMOVE** | Digantikan spawn `"Jemput Hasil Samsat"` inline pada `completeSamsatProcess`; 0 caller. |
| `server/src/services/pricingService.ts:306,472,648` | `getServicePricingById`, `getServiceStandardByServiceId`, `resolveEffectiveTariff` | G3 | **REMOVE** | Wrapper service tanpa endpoint/caller (`getEffectivePricing` memakai `resolveTariff` langsung). |
| `server/src/validators/estimationValidator.ts:38` | `WRITABLE_NOMINAL_SOURCE_MODES` | G3 | **REMOVE** | 0 caller di seluruh repo. |
| `server/src/utils/canonicalHasher.ts:27,62` | `ALLOWED_SCOPES`, `parseScopedIdempotencyKey` | G3 | **REMOVE** | 0 caller (`formatScopedIdempotencyKey` tetap dipertahankan). |

---

## 5. Bukti Ketidakbutuhan terhadap Tujuh Area Inti

- Seluruh simbol yang dihapus telah diverifikasi melalui pencarian teks lengkap across `src/`, `server/`, `tests/`, `scripts/`, `e2e/`, dan `package.json`:
  - **0 pemanggil produksi** di 7 area inti (`A. Master Parameter`, `B. Input Buat Order`, `C. Detail Komponen`, `D. Mutasi Masuk`, `E. Mutasi Keluar`, `Tarif & Biaya Operasional`, `Simulasi Real-Time`).
  - **0 pemanggil test & E2E** (sehingga 0 suite dipecah oleh penghapusan).
  - **0 ketergantungan snapshot historis**: field/reader historis seperti `accIdAmount`, `biayaCetakSkp`, `readHistoricalAccIdSnapshot`, `isQuarantinedInvoice`, dan `extractBackfillPaymentId` **100% dipertahankan**.

---

## 6. Hardcode yang Dipertahankan (KEEP) Beserta Alasannya

### A. Kebutuhan 7 Area Inti & Data Historis
- **`src/domain/estimation/estimationEngine.ts`, `formulaBuilder.ts`, `defaultTemplates.ts`, `templateSanitizer.ts`, `samsatTemplateSync.ts`**: Engine estimasi kanonik, AST formula evaluator, pembulatan `FIXED_ROUNDING_INCREMENT = 1000`, `ALLOWED_ROUNDING_MULTIPLES`, dan dukungan baca snapshot historis (`readHistoricalAccIdSnapshot`).
- **`src/domain/pricing/masterCatalog.ts`**: Katalog resmi 18 Mutasi Keluar + 11 Mutasi Masuk + item umum (`MASTER_PRICING_CATALOG`) tanpa hardcode tarif final.
- **`src/domain/finance/canonicalProfitEngine.ts`, `labaRugiCanonical.ts`, `profitReconciliationCanonical.ts`, `samsatCogs.ts`**: Kalkulasi profit/COGS/rekonsiliasi kanonik.
- **`src/domain/order/stageCostProjection.ts`, `stageDeliveryProjection.ts`, `generalCostVariables.ts`**: Proyeksi Stage 5–8 dan state persistence 15 input Buat Order.

### B. Konstanta Teknis & Keamanan (G4)
- **Backend Security & Isolation**: `server/src/config/env.ts` (prod fail-closed JWT/CORS + staging path isolation), `server/src/database/db.ts` (`assertSafeStagingDbPath` pelindung OPDB), `server/src/utils/crypto.ts` (PBKDF2-SHA512 `600000` iterasi + `timingSafeEqual`), `server/src/middleware/auth.ts` (live DB auth/role revalidation), `server/src/middleware/rateLimiter.ts`, `server/src/middleware/securityHeaders.ts`, `server/src/routes/documentRoutes.ts` + `fileValidation.ts` (Multer `MAX_FILE_SIZE_BYTES` & magic-byte validation), `server/src/utils/aliasNormalizer.ts` (`assertCanonicalServicePricingWritePayload`), `server/src/repositories/dbOrderRepository.ts` (`evaluateOrderCostCompleteness`), dan `server/src/utils/transactionResetService.ts` (`PRAGMA foreign_key_check`).
- **Tombstones Integritas/Keamanan**: `server/src/routes/auditRoutes.ts` (HTTP 405 `AUDIT_LOG_IMMUTABLE`), `server/src/routes/financeRoutes.ts:313-328` (HTTP 410 `TRANSFERS_DISABLED`).
- **Frontend/Domain Technical Constants**: `appConfig.ts`, `fileCompressor.ts` (`5MB` upload limit, JPEG `0.85`, `1920px`), `useLiveSync.tsx` (`45000ms` heartbeat), `excelDateUtils.ts` (`DATEDIF` + `Asia/Jakarta`), `datePeriod.ts` (`WIB_OFFSET_MS`, `INDONESIAN_MONTH_MAP`), `payoutIntentManager.ts` (`STORAGE_PREFIX`), `hargaDasarHelpers.ts` (`NATIONAL_TARGET_ID`, `MAX_NOMINAL_VALUE`), `mapsUrl.ts`, `financeFormatters.tsx` (`KNOWN_ACRONYMS`, `MONTH_NAMES_MAP`), `status-config.ts`, `logoSun89Base64.ts`, `printA5Iframe.ts`.

---

## 7. Legacy Logic yang Belum Aman Dihapus (PENDING / MIGRATE)

1. **Test-Coupled Legacy Symbols (0 production callers, menunggu migrasi test)**:
   - `FinancePaymentMethodSummary.tsx` (diimpor 4 suite finance UI/payment), `ui/radio-group.tsx` (dibaca `admin-table-standardization.test.ts:134`), `MUTASI_*_COLUMNS_CONTRACT` (`order-sales-projection.test.ts`), `classifyCost` (`phase-b2-*.test.ts`), `toOrderPaymentStatus` (`cross-module-data-integrity.test.ts`), `buildDraftMapForTarget`/`areDraftMapsEqual` (`harga-dasar-samsat-master-detail.test.ts`), `buildVehicleEstimationSummary`/`mergeVehicleGeneralComponentRows` (4 suite general estimation lama), `extractGeneralRuleEstimatesFromTemplate` & `buildGeneralCostVariablesSnapshot` (3 suite general-cost lama), `FinanceService.deleteKasKantor` (`phase2-step1-cash-mutation-atomicity.test.ts:332`), `scripts/reconcile-invoices.ts` (`phase8-1-blocker-resolution.test.ts`).
2. **Route & Permission Aliases (masih diuji RBAC/E2E tests)**:
   - `/api/audit`, `/api/public`, `/api/orders/archive`, `/api/finance/pnl`, `/finance/pengeluaran` + `/finance/tagihan`, `PATCH /orders/:orderNo/tasks/:taskType/status`.
3. **Dataset Duplikat & Duplikasi Interface TS**:
   - `src/domain/pricing/wilayahIndonesiaData.ts` (5.364 baris, hanya diimpor `tests/pricing-performance-regression.test.ts:5`, duplikat `server/src/database/wilayahData.ts`).
   - 5 interface duplikat di `src/domain/finance/types.ts` (`ProfitItem`, `KasMessengerItem`, `KasKantorItem`, `PengeluaranItem`, `LabaRugiMonthlyItem`).
   - Write-only sub-maps `byService`/`byVehicle`/`latestManualByKey` di `GeneralCostPersistenceState` (`generalCostVariables.ts`) ditahan sebagai `PENDING` demi kehati-hatian pada Core Area #2.
4. **Konflik Bisnis & Tabel Legacy Phase 2H (`PENDING_APPROVAL`)**:
   - Seluruh 7 kelompok pending di UI `Phase2hPendingReviewPanel.tsx` (`SERVICE_STANDARD_BASELINES`, 28 Mutasi R2 NULL & 3 `mutasi-tes*`, `publicPricingEstimator.ts`, `freeBbn`/`programSamsat`, `samsat_regional_tax_rules`, `LEGACY_PENDING_BILLING_PROFILE`/`documentSvgGenerator.ts`, `isQuarantinedInvoice` fallback ID/5M, `id <= 7` di `financeService.ts:1200`, `emp-0004`/`emp-msg-001` di `permanentErasureService.ts`, dan tabel `biaya_layanan`/`harga_dasar_samsat`/`aturan_estimasi`), serta fallback `"admin123"`/`"01011990"`/`"081200000000"`/`"Jakarta Timur"` yang memerlukan penyelarasan kontrak validasi & test.
   - `scripts/post-reset-operational-verification.ts` dan `scripts/verify-production-runtime.cjs` tetap dipertahankan hingga konfirmasi retirement ops.

---

## 8. File yang Berubah, Dibuat, atau Dihapus (Selama Phase 2H Cleanup)

- **Dibuat (Laporan)**:
  - `docs/architecture/SUN89_PHASE_2H_UNRELATED_HARDCODE_CLEANUP.md`
- **Diubah (38 file)**:
  - Domain: `src/domain/order/types.ts`, `src/domain/finance/labaRugiCanonical.ts`, `src/domain/finance/types.ts`, `src/domain/finance/datePeriod.ts`, `src/domain/finance/paymentMethodCanonical.ts`, `src/domain/pricing/pricingResolver.ts`, `src/domain/pricing/types.ts`
  - Stores, Providers & Repositories: `src/app/data/pricingStore.ts`, `src/app/data/estimationStore.ts`, `src/app/data/messengerTaskAdapter.ts`, `src/app/data/orderStore.ts`, `src/app/data/penjualanContractData.ts`, `src/app/data/dashboardAdapter.ts`, `src/data/repositories/pricingRepository.ts`, `src/data/repositories/financeRepository.ts`, `src/data/repositories/userRepository.ts`, `src/data/api/apiFinanceProvider.ts`
  - UI & Utils: `src/app/utils/auditLog.ts`, `src/app/utils/financeFormatters.tsx`, `src/app/components/AuditLog.tsx`, `src/app/components/Settings.tsx`, `src/app/components/messenger/MessengerProfileView.tsx`, `src/app/components/OrderTracking.tsx`, `src/app/components/FinanceContent.tsx`, `src/app/components/FinanceAddPage.tsx`, `src/app/components/PlateNumberInput.tsx`
  - Backend: `server/src/repositories/dbNotificationSettingsRepository.ts`, `server/src/repositories/dbAuditRepository.ts`, `server/src/repositories/dbDocumentRepository.ts`, `server/src/repositories/dbOrderCorrectionRepository.ts`, `server/src/repositories/dbFinanceRepository.ts`, `server/src/services/messengerService.ts`, `server/src/services/auditService.ts`, `server/src/services/documentService.ts`, `server/src/services/documentTicketService.ts`, `server/src/services/financeService.ts`, `server/src/services/orderService.ts`, `server/src/services/pricingService.ts`, `server/src/controllers/documentController.ts`, `server/src/routes/pricingRoutes.ts`, `server/src/validators/estimationValidator.ts`, `server/src/utils/canonicalHasher.ts`
- **Dihapus**: Tidak ada file yang dihapus fisik pada fase ini (seluruh modul masih memiliki consumer aktif atau test yang sedang dipertahankan sebagai `PENDING`).

---

## 9. Hasil Verifikasi `typecheck`, `build`, dan Test (Pasca-Edit Terakhir)

- **`npm run typecheck`** (`tsc --noEmit && tsc -p server/tsconfig.json --noEmit`): **PASS (exit code 0)**.
- **`npm run build`** (`vite build && node scripts/build-server.mjs`): **PASS (exit code 0)** (`AuditLog` bundle menyusut `19.67 kB → 14.94 kB`; `Settings` menyusut `59.25 kB → 57.90 kB`; main `index` menyusut `1,280.08 kB → 1,261.60 kB`; `dist-server/server.mjs` `2.0mb`).
- **Isolated Regression Suites (`node scripts/run-test-isolated.cjs`)**: **28 suite PASS**, **2 suite gagal pre-existing (bukan regresi fase ini)**, **1 path non-existent tidak dijalankan**:
  - **Batch 1 (24 PASS / 3 FAIL)**:
    - **PASS (24)**: `fase2h-pending-review-and-ssot-completion.test.ts`, `fase2g-ssot-implementation-and-parity.test.ts`, `fase2f-ssot-hardcode-audit-and-safe-cleanup.test.ts`, `fase2e-addendum-a2-acc-id-and-variable-audit.test.ts`, `fase2e-biaya-layanan-alignment.test.ts`, `fase2d-architecture-consolidation.test.ts`, `fase2c-estimation-consolidation-parity.test.ts`, `ux-estimate-invoice-customer-communication.test.ts`, `denda-pkb-tertunggak-calculation.test.ts`, `estimation-r2-annual.test.ts`, `estimation-r4-annual.test.ts`, `biaya-layanan-general-rules-estimation.test.ts`, `general-estimation-unified-r2-r4.test.ts`, `phase1-estimation-persistence-hardening.test.ts`, `public-pricing-sync.test.ts`, `buat-order-r4-estimation.test.ts`, `formula-builder-and-calculation-integrity.test.ts`, `pricing-samsat-architecture.test.ts`, `backend-erd-consolidation.test.ts`, `tarif-standar-and-settings-integrity.test.ts`, `canonical-pnl-reconciliation.test.ts`, `phase-e-fix-2-messenger-identity.test.ts`, `public-api.test.ts`, `audit-logs-rbac.test.ts`.
    - **FAIL pre-existing (2)**:
      1. `tests/master-data-hardening.test.ts:114`: Test #2 mengharapkan `json.message` pada error 400 tanpa kabupaten/kota (`TypeError: Cannot read properties of undefined (reading 'includes')` karena response API memakai `json.error.message`), sedangkan Test #1 dan Test #4 (`pricingStore.addSamsat`) tetap lulus.
      2. `tests/phase2-security-hardening.test.ts:209`: Test #4 mengharapkan HTTP `403` untuk `GET /api/finance/invoices` saat izin `finance-tagihan` dicabut, namun endpoint mengembalikan `200` (modul permission pre-existing pada route Finance; file RBAC & financeRoutes tidak diubah pada fase ini).
    - **Tidak ditemukan (1)**: `tests/notification-settings.test.ts` (file tidak ada di repository).
  - **Batch 2 Tambahan Messenger & Finance Kas (4/4 PASS)**:
    - `phase-d-fix-messenger-and-cost-integrity.test.ts` (**PASS**)
    - `phase4b-batch2b-kas-messenger-kantor.test.ts` (**PASS**)
    - `phase4b-batch2b-stepC-payment-lifecycle.test.ts` (**PASS**)
    - `messenger-samsat-estimation-component-sync.test.ts` (**PASS**)

---

## 10. Konfirmasi OPDB & Staging Tidak Berubah

Verifikasi ulang SHA-256 pada seluruh file database di `server/data/` **setelah seluruh build & test selesai**:
- `database.sqlite`: `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` (**IDENTIK dengan preflight**)
- `database.sqlite-shm`: `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1` (**IDENTIK dengan preflight**)
- `database.sqlite-wal`: `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3` (**IDENTIK dengan preflight**)

Tidak ada migration, seed, ataupun tulis ke OPDB maupun Staging.

---

## 11. Risiko & Pekerjaan Lanjutan

1. **Perbaikan Pre-Existing Test Mismatches**: Selaraskan `tests/master-data-hardening.test.ts:114` (`json.error?.message`) dan telusuri submodule check `finance-tagihan` vs `finance-penjualan` pada `tests/phase2-security-hardening.test.ts:209` di batch security berikutnya.
2. **Migrasi Test-Coupled Legacy Code (`PENDING`)**: Migrasikan 10 kelompok test legacy ke API modern sebelum menghapus `classifyCost`, `toOrderPaymentStatus`, `buildDraftMapForTarget`, `buildVehicleEstimationSummary`, `FinancePaymentMethodSummary.tsx`, `radio-group.tsx`, dan alias route `/api/audit` / `/api/public`.
3. **Konsolidasi Pasca-Persetujuan Bisnis (`Settings → Konfigurasi SSOT`)**: Setelah keputusan SVP pada 7 kelompok pending ditetapkan, lanjutkan migrasi fallback nominal (`publicPricingEstimator.ts`, `pricingStore.ts`, `BiayaLayanan.tsx`, `FinanceAddPage.tsx`), `LEGACY_PENDING_BILLING_PROFILE` / `documentSvgGenerator.ts`, dan pembersihan fallback `"admin123"` / `"01011990"` / `"081200000000"`.
