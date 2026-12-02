# SUN89 PHASE 2S ADDENDUM — BIAYA LAYANAN: OPSEN & NJKB (AUDIT & PENDING DECISIONS)

**Tanggal:** 2026-12-02  
**Status Fase:** **AUDIT SELESAI — IMPLEMENTASI DITUNDA (`PENDING` Keputusan Bisnis & SSOT)**  
**OPDB (`server/data/database.sqlite`):** `B489A274ABB0CDE818C9D3D23AA5B04321303909C93AE7D56A03AD534B9E281D` (`6,688,768` bytes — **tidak disentuh pada Addendum ini**)  
**Staging DB:** `STAGING_COUNT=0` (tidak dibuat/diubah)  
**Scope Phase 2S Inti (`pm-cash -> Tunai`):** Tetap utuh & selesai (`SUN89_PHASE_2S_PAYMENT_METHOD_CANONICALIZATION_AND_FINAL_REGRESSION.md`).

---

## 1. Ringkasan Audit Pra-Implementasi (§2 & §7)

Sesuai instruksi **Batasan §7**, implementasi UI/rumus/migrasi untuk `Persentase Opsen BBNKB (%)`, `Persentase Opsen PKB (%)`, `NJKB`, `Total Opsen PKB`, dan `Total Opsen BBNKB` pada layanan **Perpanjangan 1 Tahun** **tidak boleh menebak persentase, tidak boleh menebak NJKB, tidak boleh membuat sumber SSOT tandingan, dan tidak boleh mengubah formula tanpa konfirmasi sumber data yang benar**.

Audit menyeluruh terhadap codebase dan OPDB read-only menemukan **konflik SSOT dan kebijakan bisnis yang masih berstatus `PENDING_APPROVAL`**, sehingga seluruh perubahan fitur baru pada Addendum ini ditandai **`PENDING`** menunggu keputusan pemilik sistem sebelum implementasi dieksekusi.

---

## 2. Kondisi Aktual Database & SSOT (Audit Read-Only)

### 2.1 Kondisi File OPDB (`server/data/database.sqlite`)
1. **`system_settings` & `samsat_regional_tax_rules`:** Belum ada di file snapshot OPDB (`no such table` sebelum server runtime bootstrap); keduanya baru dibuat & di-seed oleh `ensurePhase2gSsotSchemaAndSeed()` (`server/src/repositories/dbSystemSettingsRepository.ts:354`).
2. **`estimation_templates` (10 baris di OPDB):**
   - `template-pajak-tahunan-r2` & `template-pajak-tahunan-r4` tidak memiliki komponen `opsen-pkb`, `opsen-bbnkb`, maupun `bbn` di `data_json.components[]`, dan memiliki `opsenPkbNominal = undefined`, `generalCostComponents = undefined`.
   - `opsen-bbnkb` hanya didefinisikan di `defaultTemplates.ts` pada 6 template **Balik Nama & Mutasi** dengan default **`isActive: false`, `defaultValue: 0`**, dan tidak tersedia di template **Perpanjangan 1 Tahun / 5 Tahun**.
3. **`service_pricing_configs` (515 baris di OPDB):** Seluruh `515` baris memiliki `opsenPkb.nominal = 0` (`nonZeroOpsen = 0`).
4. **`vehicles` (`server/src/database/schema.ts:340-355`):** Tidak memiliki kolom `njkb`.
5. **`orders` (`ORD-1126-001`, 1 baris historis):** Tidak memiliki `njkb`, `opsenPkb`, atau `opsenBbnkb` di `data_json` / `costSnapshot.breakdown` (`nominalPkbTerakhir: 51000`, `costSnapshot.pkb: 144000`, `total_biaya: 878000`).

### 2.2 Konfigurasi SSOT (`dbSystemSettingsRepository.ts`)
- **`samsat_regional_tax_rules`:**
  - Kolom yang ada: `pkb_split_ratio`, `pkb_baru_multiplier`, `opsen_pkb_multiplier`, `bbn2_njkb_rate`, `bbn2_pkb_fallback_ratio`, `is_bbn2_exempt_default`, `overdue_month_offset`, `grace_days`, `round_up_partial_month`, `swdkllj_bbn_fee_split`.
  - **Belum ada kolom `opsen_bbnkb_multiplier`.**
  - Seluruh 3 baris seed (`RULE-JABAR-ALL-DEFAULT`, `RULE-DKI-ALL-DEFAULT`, `RULE-NASIONAL-LUAR-JABAR`) memiliki nilai `NULL` dan status **`PENDING_APPROVAL`**, dengan konflik terdokumentasi: Jabar `opsen_pkb_multiplier = 0.4 * 1.2 (0.48)` vs `0.66`; DKI `0` vs `0.66`; Nasional non-Opsen vs `0.66`; BBN2 `1% NJKB` vs `2/3 PKB`.
- **`public_pricing_policy` (`PENDING_APPROVAL`):** `includeOpsenInPkb = true` menggabungkan Opsen ke `estimasiPkbPokok` dan menyembunyikan baris Opsen terpisah di Public Estimator; `disableSwdklljWhenOpsenDisabled = true`; `roundingPlacementPolicy = "SINGLE_GRAND_TOTAL_INTO_SAMSAT"` (berbeda dengan Buat Order & Simulasi).
- **`transaction_default_policy` (`PENDING_APPROVAL`):** Mengunci `freeBbn = true` pada `Buat Order` dan `Public Estimator` (menyebabkan komponen `BBN_POKOK` selalu Rp `0`).

---

## 3. Field Mapping Saat Ini & Analisis Celah (`UI → DB → AST → Engine → Output`)

| Konsep / Field Diminta | UI Field Saat Ini | Canonical DB Field | Formula Variable (`formulaBuilder.ts`) | Calculation Engine (`estimationEngine.ts`) | Output Component | Status Audit / Celah |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Persentase Opsen PKB (%)** | Tidak ada di A1 (`WorkspaceCategoryPanels.tsx:230` hanya `koefDenda`, `pembagiBulan`). Ada nominal Rp di A3 (`opsenPkb`). Mode `percentage_pkb` di-retire (`estimationValidator.ts:308`). | `samsat_regional_tax_rules.opsen_pkb_multiplier` *(per-provinsi, `NULL`, `PENDING_APPROVAL`)* vs `estimation_templates` *(tidak punya kolom/field persentase)* | `a1.faktorWilayahOpsenPkb` *(read-only, hanya muncul jika `isExtended` BBN/Mutasi `L452`; disembunyikan untuk Perpanjangan 1 Tahun)* | `BUILTIN_RULE_HANDLERS.OPSEN_PKB` (`L469-488`): prioritas `template.opsenPkbNominal` (Rp) → `approvedRule.opsenPkbMultiplier` → **`0` untuk Tahunan/5Th** → Jabar `0.48` khusus BBN/Mutasi | `opsen-pkb` | **KONFLIK SSOT:** Jika ditambah ke A1 per-template (`R2/R4`), berpotensi bersaing dengan `samsat_regional_tax_rules`. Selain itu `estimationValidator.ts` menolak `ratePercentage`. |
| **Persentase Opsen BBNKB (%)** | Tidak ada di A1/A2/A3 maupun modal formula. | **Tidak ada di DB** (tidak ada di `samsat_regional_tax_rules`, `system_settings`, maupun `estimation_templates`). | **Tidak ada.** | `OPSEN_BBNKB` (`L532-568`) hanya membaca nominal tetap `generalCostComponents.opsenBbnkb.defaultValue` (`isActive: false`) atau `customFormula` AST. | `opsen-bbnkb` *(tidak ada di template Tahunan)* | **BUTUH KEPUTUSAN & SCHEMA:** Belum ada sumber persentase, belum jelas berlaku pada `Perpanjangan 1 Tahun` atau hanya BBN, dan konflik dengan `freeBbn = true`. |
| **NJKB** | Tidak ada di A3 maupun Tab B. Hanya ada `#sim-njkb` (`simNjkbRaw`) di `WorkspaceSimulationPanel.tsx:649-666` khusus `BBN/Mutasi`; tidak ada di `BuatOrder.tsx` & `publicController.ts`. | **Tidak ada kolom aktif.** `njkbMutasiMasuk/Keluar` sudah di-retire (`400 LEGACY_CONTRACT_RETIRED`); `vehicles` & `orders` tidak punya kolom `njkb`. | `b2.njkbInput` & `a2.njkbReferensi` (`L477,514`) **tersembunyi untuk Tahunan** (`if (isExtended)`). | `resolveCanonicalNjkb` (`formulaBuilder.ts:48`) → `input.njkb` → legacy fallback → `0`. `BBN_POKOK` memakai `njkb * rate`, namun terkunci `0` oleh `freeBbn=true`. | Basis `bbn` (`BBN_POKOK`) & potensial `opsen-bbnkb` | **LOKASI KANONIK:** NJKB bersifat **per-kendaraan / per-order**, bukan nominal master global A3 (§1 A3). Lokasi kanonik yang tepat adalah input transaksi Tab B + `orders`/`vehicles` (atau default simulasi saja di tab Simulasi). |
| **Total Opsen PKB** | Tab C `C3. BBNKB & OPSEN` (`opsen-pkb`) di UI; di `BuatOrder.tsx` & `Simulasi` ada; di `Public Estimator` digabung ke `estimasiPkbPokok` saat `includeOpsenInPkb=true`. | `orders.data_json.generalCostVariables.opsenPkb` / `costSnapshot.breakdown` | `comp.opsen-pkb`, `b1.opsenPkb`, `a2.opsenPkbNominal` | `OPSEN_PKB` + `buildVehicleSimulationResult` (`generalRulesHelpers.ts`) + `runUnifiedTemplateEstimation` (`unifiedEstimator.ts`) | `Total Opsen PKB` (`id: "opsen-pkb"`) | Sudah ada di engine & Tab C, namun untuk `Perpanjangan 1 Tahun` bernilai `0` selama `opsenPkbNominal = 0` & `samsat_regional_tax_rules` belum `APPROVED`, dan tersembunyi di Public Estimator oleh `public_pricing_policy`. |
| **Total Opsen BBNKB** | Tab C `C3` hanya ada di template **BBN/Mutasi** (`isActive: false`); **tidak ada** di template `Perpanjangan 1 Tahun`. | `orders.data_json.generalCostVariables.opsenBbnkb` / `costSnapshot.breakdown` | `b1.opsenBbnkb` *(tersembunyi kecuali `isExtended`)* | `OPSEN_BBNKB` (`L532-568`) mengembalikan `0` kecuali diaktifkan manual/AST; tidak terhubung ke % Opsen BBNKB atau `bbn`. | `opsen-bbnkb` (`id: "opsen-bbnkb"` / `"general-opsenBbnkb"`) | Belum ada pada template `Perpanjangan 1 Tahun`, belum punya formula berbasis `% * BBNKB`, dan bergantung pada keputusan apakah `Perpanjangan 1 Tahun` mengenakan BBNKB/Opsen BBNKB. |

---

## 4. Evaluasi Schema Migration: Pakai Field Eksisting vs Migration Baru

1. **Untuk Persentase Opsen PKB (%):** Sudah tersedia kolom kanonik `samsat_regional_tax_rules.opsen_pkb_multiplier`. Tidak boleh menambah kolom duplikat di `estimation_templates` jika kebijakan bisnis memilih rule regional (`PENDING`).
2. **Untuk Persentase Opsen BBNKB (%):** Belum tersedia di DB (`samsat_regional_tax_rules` maupun `estimation_templates`). Jika bisnis menetapkan aturan berbasis wilayah (konsisten dengan UU HKPD), diperlukan migration aditif terpisah (`opsen_bbnkb_multiplier REAL DEFAULT NULL` pada `samsat_regional_tax_rules`)—**hanya** setelah persentase/cakupannya disetujui.
3. **Untuk NJKB:** Karena NJKB merupakan nilai per kendaraan (`nopol`), **tidak tepat** dijadikan nominal master global di `estimation_templates` (A3), dan `njkbMutasiMasuk/Keluar` telah di-retire oleh validator (`estimationValidator.ts`). Jika NJKB dibutuhkan dalam transaksi nyata `Perpanjangan 1 Tahun` / `BBN`, jalur kanonik adalah mengaktifkan input Tab B + kolom opsional `njkb` pada input order (`BuatOrder.tsx`, `publicController.ts`) dan `vehicles.njkb` (opsional lewat migration aditif terpisah), bukan menduplikasi ke master global A3.
4. **Untuk Total Opsen PKB & Total Opsen BBNKB:** Merupakan runtime output komponen (`costSnapshot.breakdown` / `generalCostVariables`), tidak perlu kolom master baru sebagai input manual.

---

## 5. Konsumen Opsen PKB, Opsen BBNKB & NJKB di Codebase

1. **Biaya Layanan UI:** `BiayaLayanan.tsx` (`buildVehicleDraft`, `executeGeneralRulesSave`), `WorkspaceCategoryPanels.tsx` (`A1/A2/A3/B/C`), `WorkspaceSimulationPanel.tsx` (`#sim-njkb`, `buildVehicleSimulationResult`). Tidak memakai evaluator kedua—seluruhnya lewat `estimationEngine.ts` / `formulaBuilder.ts` / `generalRulesHelpers.ts`.
2. **Buat Order & Order Flow:** `BuatOrder.tsx` (`runUnifiedTemplateEstimation`, `applyGeneralVariablesToBranch`, `resolveOrderDefaultFreeBbn`, `resolveStep2PkbGroupLines`), `OrderTracking.tsx` (Stage 5 `finalOpsenPkb`/`finalOpsenBbnkb`), `OrderHistory.tsx`, `OrderHistoryDocumentDialog.tsx`, `InvoiceA5Dialog.tsx`, `DetailOrderPrintDialog.tsx`.
3. **Public Estimator:** `server/src/controllers/publicController.ts` (`GET /api/v1/public/pricing`, `POST /api/v1/public/orders`) dan `server/src/services/publicPricingEstimator.ts` (`calculatePublicOrderPricing`).

---

## 6. Historical Order Snapshots Protection

- Tidak ada perubahan terhadap OPDB (`B489A274ABB0CDE818C9D3D23AA5B04321303909C93AE7D56A03AD534B9E281D`), Staging (`STAGING_COUNT=0`), maupun baris historis `ORD-1126-001`.
- Engine dan serializer order menjaga snapshot `costSnapshot` & `generalCostVariables` historis tetap immutable tanpa dihitung ulang.

---

## 7. Hasil Uji Baseline Opsen & NJKB Pasca-Audit

Verifikasi suite eksisting terkait Opsen & NJKB (`node scripts/run-test-isolated.cjs`, `task-39767`) tanpa modifikasi kode produksi maupun OPDB:
- **`tests/opsen-general-rules-and-fixed-rounding.test.ts`:** **PASS (`8/8`)** — konfirmasi `OPSEN_PKB` nominal R2/R4, `buildVehicleSimulationResult`, fixed rounding, dan isolasi snapshot order.
- **`tests/general-rules-opsen-components-njkb.test.ts`:** **6/8 PASS (`PRE-EXISTING FAIL` 1 subtest pada Subtest 1 `L95`)** — Subtest 1.1 gagal secara pre-existing karena memeriksa regex legacy `/njkbMutasiMasuk/` di `CalculationExplanationModal.tsx` (sudah di-retire oleh Phase 2F/2I), sedangkan Subtest 1.6 & Subtest 2 (backend validator menolak write baru `njkbMutasiMasuk`/`njkbMutasiKeluar` + persistence E2E) **PASS**.
- **OPDB (`server/data/database.sqlite`):** SHA-256 tetap **`B489A274ABB0CDE818C9D3D23AA5B04321303909C93AE7D56A03AD534B9E281D`** (`6,688,768` bytes), `STAGING_COUNT=0`. Status Phase 2S inti (`pm-cash -> Tunai`, `41/41` suite PASS) 100% utuh.

---

## 8. Daftar Keputusan Bisnis yang Ditandai `PENDING` (Wajib Disetujui Sebelum Implementasi)

1. **SSOT & Nilai Resmi `Persentase Opsen PKB (%)` dan `Persentase Opsen BBNKB (%)`:**
   - Apakah persentase Opsen bersumber dari `samsat_regional_tax_rules` per-provinsi (`Jawa Barat`, `DKI Jakarta`, `Luar Jabar`) atau dari Master Parameter `A1` per-layanan (`Perpanjangan 1 Tahun` R2/R4)? *(Menempatkannya di A1 tanpa penyelarasan melanggar aturan anti-duplikasi §3).*
   - Berapa nilai resmi per wilayah & tipe kendaraan (`48%` vs `66%` vs `0%`), termasuk apakah kolom `opsen_bbnkb_multiplier` perlu ditambahkan ke `samsat_regional_tax_rules`?
   - Bagaimana prioritas bila **A1 Persentase (%)** dan **A3 Master Nominal (Rp)** sama-sama terisi?
2. **Relevansi & Formula `BBNKB` / `Total Opsen BBNKB` pada Layanan `Perpanjangan 1 Tahun`:**
   - Pada `Perpanjangan 1 Tahun` (pajak STNK tahunan), template kanonik saat ini **tidak memiliki komponen `BBN_POKOK` maupun `OPSEN_BBNKB`**, dan `transaction_default_policy` mengunci `freeBbn = true`.
   - Perlu konfirmasi bisnis: apakah `Total Opsen BBNKB` pada `Perpanjangan 1 Tahun` dihitung dari `BBNKB Pokok * % Opsen BBNKB` (bernilai `Rp 0` saat tidak ada BBN) atau langsung `NJKB * tarif_BBN * % Opsen BBNKB` dengan membuka `freeBbn`?
3. **Lokasi Kanonik `NJKB` (Per-Kendaraan/Order vs Master Referensi):**
   - Konfirmasi bahwa `NJKB` disimpan sebagai **input per-kendaraan/order** (Tab B `Input Buat Order` + UI `BuatOrder.tsx` + `publicController.ts` + opsional kolom `vehicles.njkb`) beserta nilai default **Simulasi Real-Time** saja, dan **bukan** konstanta global `A3 Master Nominal` yang sebelumnya di-retire di validator (`400 LEGACY_CONTRACT_RETIRED`).
4. **Kebijakan `public_pricing_policy` (`includeOpsenInPkb` & Rounding):**
   - Menyetujui apakah Public Estimator (`/api/v1/public/pricing`) harus memisahkan `Total Opsen PKB` & `Total Opsen BBNKB` (sama seperti `Buat Order` & `Simulasi`) alih-alih menggabungkannya ke `estimasiPkbPokok`.
5. **Sinkronisasi OPDB `estimation_templates` & `service_pricing_configs`:**
   - Mengonfirmasi apakah 10 baris `estimation_templates` OPDB perlu diperbarui komponennya setelah desain final A1/A3/Tab B/Tab C disetujui.
