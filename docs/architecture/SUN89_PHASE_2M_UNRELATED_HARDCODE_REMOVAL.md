# SUN89 PHASE 2M — UNRELATED HARDCODE REMOVAL & CODEBASE CLEANUP

**Tanggal Eksekusi:** 2026-12-01  
**Mode Kerja:** Implementasi terbatas & non-destructive di luar tujuh area inti (`A`–`G`)  
**Branch / Baseline Commit:** `main` @ `2e469d6f3c0df0cb62ae20eddd48b967367e2abf (update)`  
**Suite Verifikasi Phase 2M:** [fase2m-unrelated-hardcode-removal.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/fase2m-unrelated-hardcode-removal.test.ts)

---

## 1. Fresh Preflight

Pemeriksaan awal repository tanpa perintah Git mutasi (`add`, `commit`, `push`, `reset`, `stash`, `checkout`, `clean`, `revert`):
- **Branch & Commit:** `main` @ `2e469d6f3c0df0cb62ae20eddd48b967367e2abf (update)`
- **Working Tree Baseline (Sebelum Phase 2M):** `TOTAL_STATUS_LINES: 204` (`M = 143`, `D = 5`, `?? = 56`), mempertahankan seluruh perubahan Phase 2A–2L utuh.
- **Staging Database:** `STAGING_EXISTS: False` (tidak ada file SQLite staging terpisah; tidak dibuat).
- **Hash SHA-256 OPDB Preflight:**
  - `server/data/database.sqlite`: `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2`
  - `server/data/database.sqlite-shm`: `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1`
  - `server/data/database.sqlite-wal`: `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3`
- **Laporan Acuan Phase 2G–2L:** Seluruh dokumen [SUN89_PHASE_2G_SSOT_CLASSIFICATION_MATRIX.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/architecture/SUN89_PHASE_2G_SSOT_CLASSIFICATION_MATRIX.md) hingga [SUN89_PHASE_2L_FINAL_ARCHITECTURE_SSOT_INTEGRITY_AUDIT.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/architecture/SUN89_PHASE_2L_FINAL_ARCHITECTURE_SSOT_INTEGRITY_AUDIT.md) dibaca & divalidasi sebagai baseline.

---

## 2. Daftar Hardcode Sebelum Perubahan (12 Kelompok Target Phase 2L §8 / 2M §5)

| # | Kelompok Target | Lokasi Kode & Nilai Sebelum Perubahan | Hubungan ke A–G |
|---|---|---|---|
| 1 | Preset durasi kurir | `MessengerSamsatView.tsx:88-98,160,281,333-334,756` (`PRESET_DURATIONS` mulai `15` mnt `"⚡ Segera (< 30 Menit)"`) | Di luar A–G (UI SLA kurir) |
| 2 | Profil bisnis lama & dialog cetak | `systemSettingsStore.ts:117-127` (`LEGACY_PENDING_BILLING_PROFILE`), `DetailOrderPrintDialog.tsx:36-37`, `OrderHistoryDocumentDialog.tsx:40-41` (`resolveInvoiceBillingProfile()` tanpa `paymentMethods` & tanpa notice `PENDING APPROVAL SSOT`) | Di luar A–G (Cetak & Identitas) |
| 3 | Fallback rekening & nominal import Excel | `financeStore.ts:1480,1510,1521,3399,4024` (`"BCA"`, `"3.5%"`, `1500000`) | Di luar A–G (Finance & Excel Import) |
| 4 | Default & alias data karyawan | `permanentErasureService.ts:286,923-924` (`"emp-0004"` / `"emp-msg-001"` / `"emp-msg-002"`), `adminProvisioningService.ts:158` (`'1990-01-01'`) | Di luar A–G (HR/Erasure/Provisioning) |
| 5 | Fallback credential provisioning/admin | `adminProvisioningService.ts:39-41` (`DISALLOWED_WEAK_PASSWORDS`), `userService.ts:64`, `employeeService.ts:99`, `seed.ts:474` *(nilai literal password tidak dicantumkan sesuai aturan keamanan §7A)* | Di luar A–G (Security & Seeding) |
| 6 | Quarantine fallback `INV-1026-080` | `dbFinanceRepository.ts:349-355`, `labaRugiCanonical.ts:169-175`, `financeService.ts:1196` | Di luar A–G (Finance Anomaly Guard) |
| 7 | Preset & konfigurasi notifikasi | `notificationAdapter.ts:117-129,143`, `dbNotificationSettingsRepository.ts:36-40` | Di luar A–G (Notifikasi) |
| 8 | Helper wilayah alamat karyawan | `MasterDataContent.tsx:425-428` (`wilayahOpts` 10 kota statis), `wilayahIndonesiaData.ts` (dataset tes performa) | Di luar A–G (Master Karyawan UI) |
| 9 | Fallback operasional di luar estimasi | `FinanceAddPage.tsx:337,569` (duplikat `\|\| "Jakarta Timur"`), `orderStore.ts:234` (`\|\| "081200000000"`), `dbOrderRepository.ts:380,422-423,479` (SQL `samsat_asal = NULL`), `orderStore.ts:498,590-591`, `OrderTracking.tsx:188,1781,4590` | Di luar A–G (Form Finance/Order Repo) |
| 10 | Kode legacy tanpa active consumer | Kandidat utilitas (`pricingResolver`, `backupRestore`, `samsatNaming`, `actorResolver`, dll.) | Di luar A–G |
| 11 | Data dummy / test di tabel OPDB | OPDB `samsat_pricing`: `mutasi-tes` aktif + `mutasi-tes2` / `mutasi-tes-2` nonaktif | Data DB (bukan kode A–G; OPDB read-only) |
| 12 | Hardcode UI lain di luar A–G | Hint `placeholder="Contoh: ..."` (`HargaDasarSamsat`, `MetodePembayaranMaster`, `WilayahSamsatManager`, `BuatOrder`, `OrderTracking`), komentar JSDoc `financeFormatters.tsx:350` | Di luar A–G (UI ergonomi/komentar) |

---

## 3. Klasifikasi `REMOVE` / `MIGRATE` / `KEEP` / `PENDING`

| Target | Klasifikasi | Dampak (UI / API / DB / Security / Historical) | Keputusan Eksekusi |
|---|---|---|---|
| `FinanceAddPage.tsx:337,569` (`\|\| "Jakarta Timur"`) | **`REMOVE`** | UI only. `operationalDefaults.defaultSamsatWilayah` sudah dijamin tersedia oleh `systemSettingsStore`. 0 risiko. | **Dihapus** |
| `orderStore.ts:234` (`\|\| "081200000000"`) | **`REMOVE`** | Store helper `createCanonicalOrderPayload`. `financeStore.ts:3357,3965` sudah memblokir nomor dummy tersebut. 0 test bergantung padanya. | **Dihapus** (dikosongkan `""`) |
| `MasterDataContent.tsx:425-428` (`wilayahOpts` 10 kota hardcoded) | **`REMOVE` + `MIGRATE`** | UI Master Karyawan. Diganti sumber dinamis `usePricingStore().getSamsats()` (514 kabupaten/kota di DB) + `operationalDefaults.defaultSamsatWilayah` + `form.wilayah`. | **Dihapus & Dimigrasi ke DB SSOT** |
| `DetailOrderPrintDialog.tsx:36-37,378-382` & `OrderHistoryDocumentDialog.tsx:40-41,245-250` | **`MIGRATE`** | UI cetak riwayat/detail order. Diselaraskan penuh memakai `usePaymentMethods()` + indikator `PENDING APPROVAL SSOT`. | **Dimigrasi ke SSOT Penuh** |
| `dbOrderRepository.ts:380,422-423,479` (SQL `samsat_asal`) | **`MIGRATE`** | Persistence repository order. Menyamakan nilai kolom SQL `samsat_asal` dengan JSON `wilayahSamsatAsal` (`getSsotDefaultSamsatWilayah()`). Order historis di DB tidak disentuh. | **Dimigrasi ke SSOT Kanonik** |
| `MessengerSamsatView.tsx` (`PRESET_DURATIONS` `15` mnt) | **`PENDING`** | UI kurir Samsat (Requirement #4 popup durasi dengan opsi Segera `< 30 mnt`). Menghapus/mengubah tanpa keputusan UX berisiko memutus alur kurir. | **Ditahan** |
| `LEGACY_PENDING_BILLING_PROFILE` (`systemSettingsStore.ts`) | **`PENDING`** | Diperlukan agar dokumen cetak tetap berjalan sampai SPV meng-approve `company_profile` & rekening di Settings. | **Ditahan (`PENDING_APPROVAL`)** |
| `financeStore.ts` fallback import/rekap (`"BCA"`, `"3.5%"`, `1500000`) | **`PENDING`** | Terkait kontrak import & tab pending Finance (`§7B`: jangan ubah perilaku finance/status invoice tanpa keputusan). | **Ditahan** |
| `permanentErasureService.ts` alias `"emp-0004"`/`"emp-msg-001"` | **`KEEP`** | Keamanan penghapusan GDPR/PDP untuk order historis ber-alias kurir lama. | **Dipertahankan** |
| `adminProvisioningService.ts` (`DISALLOWED_WEAK_PASSWORDS` & `'1990-01-01'`) | **`KEEP`** | Policy keamanan memblokir password lemah saat provisioning SVP & default tanggal CLI. | **Dipertahankan** |
| `userService.ts` / `employeeService.ts` / `seed.ts` credential dev/fallback | **`PENDING`** | Terhubung ke suite test provisioning/seed terisolasi (`§7A`: jangan melemahkan atau menghapus fallback keamanan tanpa analisis). | **Ditahan (tidak dihapus & tidak dicetak literalnya)** |
| Quarantine guard `INV-1026-080` (`dbFinanceRepository`, `labaRugiCanonical`, `financeService`) | **`KEEP`** | Flag DB `is_quarantined`/`is_legacy_exempt` sudah diprioritaskan; fallback ID/5M dibutuhkan untuk snapshot OPDB pra-backfill. | **Dipertahankan** |
| `notificationAdapter.ts` (`"Alamat kantor/klien"`), `OrderTracking.tsx` (`"Admin Loket"`, `"Offline / Loket"`, nama bulan), UI `placeholder="Contoh: ..."` | **`KEEP`** | Label UI bahasa Indonesia, fallback aktor non-bisnis, dan teks contoh placeholder murni. | **Dipertahankan** |
| `wilayahIndonesiaData.ts`, `mutasi-tes*` OPDB, tabel legacy `biaya_layanan`/`harga_dasar_samsat`/`aturan_estimasi` | **`PENDING`** | `wilayahIndonesiaData` masih dipakai `tests/pricing-performance-regression.test.ts`; `mutasi-tes*` & 3 tabel legacy berada di OPDB read-only dan memerlukan jadwal/izin terpisah. | **Ditahan** |

---

## 4. Daftar Hardcode yang Dihapus (`REMOVE`)

1. **`src/app/components/FinanceAddPage.tsx` (`L337`, `L569`)**: Menghapus fallback string literal redundan `|| "Jakarta Timur"` sehingga kedua lokasi membaca langsung `operationalDefaults.defaultSamsatWilayah`.
2. **`src/app/data/orderStore.ts` (`L234`)**: Menghapus fallback nomor HP dummy `"081200000000"`, diganti `""` ketika `data.nomorHP` kosong agar konsisten dengan validasi fail-closed `financeStore.ts:3357,3965`.
3. **`src/app/components/MasterDataContent.tsx` (`L425-428`)**: Menghapus array kota Jabodetabek hardcoded 10 elemen (`wilayahOpts = ["Jakarta Timur", ..., "Tangerang Selatan"]`).

---

## 5. Daftar Hardcode / Gap yang Dipindahkan ke DB SSOT (`MIGRATE`)

1. **`src/app/components/MasterDataContent.tsx` (`L12-13`, `L425-437`)**: `wilayahOpts` di `KaryawanForm` kini disusun dinamis dari `usePricingStore().getSamsats()` (514 kabupaten/kota resmi dari DB, mengecualikan `"Nasional"`), `useSystemSettings().operationalDefaults.defaultSamsatWilayah`, dan nilai tersimpan `form.wilayah`.
2. **`src/app/components/DetailOrderPrintDialog.tsx` (`L11`, `L36-38`, `L378-386`) & `src/app/components/OrderHistoryDocumentDialog.tsx` (`L13`, `L40-42`, `L245-253`)**: Kedua dialog cetak kini mengikat `usePaymentMethods()` ke `resolveInvoiceBillingProfile(paymentMethods)` dan menampilkan label `Profil Bisnis: PENDING APPROVAL SSOT` saat `billingProfile.isPendingApproval === true`, konsisten dengan `InvoiceDialog`, `InvoiceA5Dialog`, `KwitansiA5Dialog`, dan `VoucherRefundDialog`.
3. **`server/src/repositories/dbOrderRepository.ts` (`L380-381`, `L423-424`, `L480`)**: `saveOrder` kini menyinkronkan kolom SQL `samsat_asal` (`rawSamsatAsal || getSsotDefaultSamsatWilayah()`) dengan `data_json.wilayahSamsatAsal` dan perilaku `updateOrder`, tanpa mengubah baris historis yang sudah tersimpan.

---

## 6. Daftar Hardcode yang Dipertahankan (`KEEP` & `PENDING`)

- **`KEEP` (Teknis, Security, Historical Safety, Pure UI Hints):**
  - Security & auth guards (`crypto.ts`, `rateLimiter.ts`, `securityHeaders.ts`, `adminProvisioningService.ts` `DISALLOWED_WEAK_PASSWORDS`, `permanentErasureService.ts` legacy alias map `emp-0004`/`emp-msg-001`/`emp-msg-002`).
  - Historical financial guard (`INV-1026-080` / `ORD-1026-080` / `is_quarantined` / `is_legacy_exempt`).
  - Canonical profit/estimation mathematical invariants (`canonicalProfitEngine.ts`, `FIXED_ROUNDING_INCREMENT = 1000`, `ALLOWED_ROUNDING_MULTIPLES`, `ESTIMATION_NUMERIC_BOUNDS`).
  - Pure UI example placeholders (`placeholder="Contoh: ..."` di `HargaDasarSamsat`, `MetodePembayaranMaster`, `WilayahSamsatManager`, `BuatOrder`, `OrderTracking`, `PermanentErasureDialog`), `OrderTracking` actor/month labels, `notificationAdapter` generic fallback `"Alamat kantor/klien"`.
- **`PENDING` (Menunggu Keputusan Bisnis / Kontrak Test / Maintenance Window):**
  - `LEGACY_PENDING_BILLING_PROFILE`, `SERVICE_STANDARD_BASELINES` / `UNCONFIGURED_FALLBACK` (`250k/200k/50k`), rule default AST/Engine saat status masih `PENDING_APPROVAL`, `MessengerSamsatView.tsx` preset `"⚡ Segera (< 30 Menit)"` (`15` mnt), `financeStore.ts` fallback import/rekap (`"BCA"`, `"3.5%"`, `1500000`), fallback password dev/seed (tidak ditulis nilainya), `wilayahIndonesiaData.ts` (dipakai test `pricing-performance-regression`), 28 `biaya_dasar_r2 = NULL` & 3 `mutasi-tes*` di OPDB, serta 3 tabel SQL legacy.

---

## 7. Dependency Map

| Simbol / Berkas Tersentuh | Pemanggil Aktif (Terverifikasi) | Status Pasca-Phase 2M |
|---|---|---|
| `FinanceAddPage` (`defaultWilayah`, `defaultEditWilayah`) | Internal component row generator & edit initializer | Memakai SSOT murni tanpa fallback literal ganda |
| `orderStore.createCanonicalOrderPayload` | `orderStore.addOrder`, `apiOrderProvider.createOrder` | Aman; seluruh test mengirim `nomorHP` valid, nilai kosong menjadi `""` |
| `dbOrderRepository.saveOrder` | `orderService.createOrder`, `publicController` | Kolom SQL `samsat_asal` & JSON `wilayahSamsatAsal` konsisten |
| `MasterDataContent.KaryawanForm` | `KaryawanMasterView` Add & Edit dialogs | Daftar wilayah dinamis dari `pricingStore.getSamsats()` & `systemSettingsStore` |
| `DetailOrderPrintDialog` & `OrderHistoryDocumentDialog` | `DataPenjualan`, `OrderTracking`, `OrderHistory` | Sinkron penuh dengan `usePaymentMethods()` & SSOT pending indicator |
| 7 Area Inti (`A`–`G`) & Finance Core | `estimationEngine`, `formulaBuilder`, `canonicalProfitEngine`, `BuatOrder`, `BiayaLayanan` | **0 perubahan**, 100% utuh |

---

## 8. Daftar File yang Berubah

- **Diubah (6 file produksi di luar A–G):**
  1. [FinanceAddPage.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/FinanceAddPage.tsx)
  2. [orderStore.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/orderStore.ts)
  3. [dbOrderRepository.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbOrderRepository.ts)
  4. [MasterDataContent.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/MasterDataContent.tsx)
  5. [DetailOrderPrintDialog.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/DetailOrderPrintDialog.tsx)
  6. [OrderHistoryDocumentDialog.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/OrderHistoryDocumentDialog.tsx)
- **Ditambah (2 file baru):**
  1. [fase2m-unrelated-hardcode-removal.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/fase2m-unrelated-hardcode-removal.test.ts)
  2. [SUN89_PHASE_2M_UNRELATED_HARDCODE_REMOVAL.md](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/architecture/SUN89_PHASE_2M_UNRELATED_HARDCODE_REMOVAL.md)

---

## 9. Hasil Verifikasi (`typecheck`, `build`, & Isolated Tests)

| Pemeriksaan | Cakupan | Hasil Teramati | Catatan Akurat |
|---|---|---|---|
| **Typecheck** *(pasca-edit terakhir)* | `npm run typecheck` (`tsc --noEmit && tsc -p server/tsconfig.json --noEmit`) | **PASS** (exit `0`) | **0 error** frontend & backend |
| **Build** *(pasca-edit terakhir)* | `npm run build` (`vite build && node scripts/build-server.mjs`) | **PASS** (exit `0`) | `4175 modules` (16.34s) + `dist-server/server.mjs` `2.0mb` (155ms) |
| **Batch M1 (20 Suite)** | `node scripts/run-test-isolated.cjs` mencakup `fase2k`, `fase2i`, `fase2h`, `fase2g`, `fase2c`, `buat-order-ui-redirect-regression`, `order-repository`, `order-store-compatibility`, `audit-log`, `dynamic-master-data-binding`, `karyawan-pengguna-account-sync`, `estimation-extended`, `estimation-r2-annual`, `estimation-r4-annual`, `general-estimation-unified-r2-r4`, `formula-builder-and-calculation-integrity`, `public-api`, `tarif-standar-and-settings-integrity`, `canonical-pnl-reconciliation` + versi awal `fase2m` | **19/20 PASS** (exit `1`, 92.88s) | Ke-19 suite inti/estimasi/order/karyawan/P&L **PASS 100%**; 1 gagal fixture di `fase2m` Subtest 2 (`upsertSetting` value string vs object) langsung diperbaiki di `tests/fase2m-...` |
| **Batch M2 (9 Suite)** *(setelah perbaikan fixture `fase2m`)* | `node scripts/run-test-isolated.cjs` mencakup `fase2m-unrelated-hardcode-removal`, `order-workflow`, `data-penjualan-feedback`, `data-penjualan-field-persistence`, `phase4b-a-payment-profit-integrity`, `phase4b-batch2b-stepC-payment-lifecycle`, `phase-d-downstream-integration`, `phase-d-fix-messenger-and-cost-integrity`, `e2e-order-finance-audit` | **9/9 PASS** (exit `0`, 44.16s) | `fase2m` **4/4 PASS** (2.68s); seluruh 9 suite lulus 100% |
| **Pre-existing / Contract Usang (Audit Phase 2L, tidak diubah)** | `batch4-cashback-profit-laba-rugi-integrity`, `phase-b2-4-output-safety-profit-adoption` (`Profit-8`), `phase-b2-financial-logic` (`Scenario 3`) | **Terpisah / Tidak Dijalankan di Phase 2M** | Telah dibuktikan pada Phase 2L berasal dari `HEAD` `2e469d6` |
| **Not Executed in Phase 2M** | **212 file `*.test.ts`** lain dari total **240 file** di `tests/` | **Not Executed** | Tidak ada klaim eksekusi penuh di luar 28 suite unik yang dijalankan (19 M1 + 9 M2) |

---

## 10. Verifikasi Tujuh Area Inti & Historical Integrity

- **Tujuh Area Inti (`A`–`G`):** Terbukti tidak mengalami modifikasi kode maupun perilaku (seluruh suite `estimation-*`, `general-estimation-*`, `formula-builder-*`, `fase2c`, `fase2k`, dan `buat-order-ui-redirect-regression` PASS 100%). `MASTER_PRICING_CATALOG` tetap tepat **18 Mutasi Keluar** kanonik + **11 Mutasi Masuk** kanonik (`mutasi-tes*` tidak dihitung sebagai komponen bisnis resmi).
- **Historical Integrity:** `dbOrderRepository.saveOrder`, `updateOrder`, `readHistoricalAccIdSnapshot`, serta snapshot `ORD-1126-001` / `INV-1126-001` tetap utuh dan immutable.
- **Tabel SQL Legacy:** `biaya_layanan`, `harga_dasar_samsat`, dan `aturan_estimasi` tetap dipertahankan utuh (0 `DROP TABLE`).

---

## 11. Verifikasi Hash OPDB & Staging (Pre → Post Phase 2M)

| File Database | SHA-256 Preflight & Post-Verification | Status |
|---|---|---|
| `server/data/database.sqlite` | `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` | **IDENTIK (0 mutasi)** |
| `server/data/database.sqlite-shm` | `442F8C6C8004BA2C03D026E04735DAD80B8495CC7EC14ED93F9EF53B2395C8D1` | **IDENTIK (0 mutasi)** |
| `server/data/database.sqlite-wal` | `4A3DF4B4F42856B6E1239A9CB1EBDA8C6E57F402C8FE9E897E183009ECAB6BE3` | **IDENTIK (0 mutasi)** |
| `server/data/staging_database.sqlite` | *(Tidak ada di workspace — `STAGING_EXISTS: False`)* | **Tidak dibuat / tidak berubah** |

---

## 12. Residual Hardcode yang Masih Memerlukan Keputusan Bisnis (`PENDING`)

1. Penetapan & approval konfigurasi di `Settings → Konfigurasi SSOT` (`company_profile`, `primary_invoice_payment_method_id`, `public_pricing_policy`, `transaction_default_policy`, baseline 8 layanan & 28 tarif Mutasi R2 `NULL`, penghapusan 3 row dummy `mutasi-tes*` di OPDB, dan aturan `samsat_regional_tax_rules`).
2. Keputusan UX atas `PRESET_DURATIONS` opsi `"⚡ Segera (< 30 Menit)"` (`15` mnt) di `MessengerSamsatView.tsx` serta kontrak fallback import Excel di `financeStore.ts`.
3. Sinkronisasi keputusan test/kontrak lama (`wilayahIndonesiaData.ts` di `pricing-performance-regression.test.ts` serta 3 test finansial pra-existing yang diaudit di Phase 2L) dan pengarsipan/penghapusan terencana 3 tabel SQL legacy pada fase pasca-approval tersendiri.
