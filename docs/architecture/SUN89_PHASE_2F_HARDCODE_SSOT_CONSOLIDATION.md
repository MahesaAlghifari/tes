# SUN89 BIRO JASA — PHASE 2F: HARDCODE ELIMINATION & DATABASE SSOT CONSOLIDATION

> **Status Dokumen:** Audit Menyeluruh (Tahap 1), Klasifikasi (Tahap 2), Usulan Rancangan SSOT Database (Tahap 3), dan Daftar Keputusan Bisnis Pending Persetujuan.  
> **Batasan Eksekusi:** OPDB (`server/data/database.sqlite`) dan Staging dijaga **100% read-only**. Tidak ada DDL migrasi maupun asumsi kebijakan bisnis baru yang dijalankan tanpa persetujuan.

---

## 1. Tujuan & Prinsip Phase 2F

1. Mengeliminasi seluruh hardcode yang merepresentasikan **aturan, tarif, koefisien, wilayah, keterlambatan, maupun kebijakan transaksi bisnis**.
2. Menetapkan **Database SQLite (SSOT Canonical)** sebagai satu sumber kebenaran yang dapat dikelola lewat UI operasional Biaya Layanan / Master Data.
3. Memisahkan secara tegas **Aturan Bisnis** (Kelompok 1–6, target migrasi SSOT) dari **Konstanta Teknis / Invariant** (Kelompok 7, boleh tetap di kode).
4. **Rule Stop-on-Ambiguity:** Seluruh aturan bisnis yang memiliki konflik nilai di kode atau belum memiliki kebijakan final **dihentikan implementasinya** dan diajukan untuk persetujuan eksplisit sebelum migrasi skema dijalankan.

---

## 2. Klasifikasi Lengkap Hardcode (Kelompok 1 – 7)

### Kelompok 1 — Tarif & Nominal (`pending` kecuali catatan khusus)

| ID | Identifier & Nilai Hardcoded | Lokasi Kode | Consumer | Layanan / Kendaraan | Target DB SSOT | Status Keputusan |
|---|---|---|---|---|---|---|
| `G1-01` | Fallback jasa/kurir Public unconfigured `{ jasa: 250000, kurir: 50000 }`, `antarSaja/jemputSaja: 50000` | `server/src/utils/publicPricingEstimator.ts:160-171`, `src/app/components/BiayaLayanan.tsx:142-146` | Public API Pricing vs `BuatOrder` (hard block `UNCONFIGURED_TARIFF`) | Semua / R2 & R4 | `service_standard_pricing` wajib terisi lengkap | `pending` |
| `G1-02` | `CANONICAL_SERVICE_DEFINITIONS` / `SERVICE_STANDARD_BASELINES` (8 layanan, e.g. BBN `1.2jt/750k`, Mutasi AS `800k/500k`) vs `seed.ts` `biaya_layanan` (`500k/750k`, antar/jemput `25k`) vs `defaultTemplates.ts` (`750k/500k`) vs `FinanceAddPage.tsx:334` (`150k`) vs `BiayaLayanan.tsx:401-420` (`30k` antar/jemput, `900k/300k` khusus) | `src/domain/pricing/serviceRegistry.ts:30-163,367`, `seed.ts:396-402`, `defaultTemplates.ts`, `BiayaLayanan.tsx:401-420`, `FinanceAddPage.tsx:334,562` | Store, Engine, Seed, UI Draft, Public Estimator | Semua / R2 & R4 | `service_standard_pricing` + `service_pricing_configs` (1 baseline resmi tanpa 4 angka berbeda) | `pending` |
| `G1-03` | Seed PNBP & Cek Fisik `harga_dasar_samsat` (`200k/100k` STNK, `100k/60k` TNKB, `375k/225k` BPKB, `143k/35k` SWDKLLJ, `100k/32k` Denda SWD, `25k/10k` Cek Fisik) vs `samsat_pricing` (`28` item `biaya_dasar_r2 = NULL`) | `server/src/database/seed.ts:96-120,331-342` | Seed tabel legacy `harga_dasar_samsat` vs aktif `samsat_pricing` | Semua / R2 & R4 | `samsat_operational_tariffs` (konsolidasi `samsat_pricing`) | `pending` |
| `G1-04` | Engine fallback PNBP/Proses: `ADMIN_STNK` (`200k`/`100k`), `ADMIN_TNKB` (`100k`/`60k`), `SWDKLLJ` (`143k`/`35k` & BBN/Mutasi `205k`/`97k`), `DENDA_SWDKLLJ` (`100k`/`32k`), `TARIK_BERKAS` (`1jt`/`1,5jt`), `MUTASI_MASUK_BPKB` (`1jt`/`1,5jt`), `BIAYA_PROSES_BBN` (`1jt`), `PROSES_DAN_JASA_MUTASI` (`1,5jt`/`750k`/`500k`) | `src/domain/estimation/estimationEngine.ts:252-265,341-368,423-458`, `formulaBuilder.ts:841-860,959-967`, `generalCostVariables.ts:401-409`, `CalculationExplanationModal.tsx` | Engine, Formula Builder, Modal Penjelasan | Non-Tahunan / BBN / Mutasi / Semua | `estimation_templates` + `samsat_operational_tariffs` | `pending` (modal fallback UI sudah dibersihkan aman pada Fase 2F-safe) |
| `G1-05` | Template seed `defaultTemplates.ts` (`biayaCetakSkp` `50k`/`100k` pada Tahunan/5Th, komponen insidental `pnbp-nopil` `500k`, `by-proses-5-tahunan` `450k`, `stnk-hilang` `200k`, dkk.) | `src/domain/estimation/defaultTemplates.ts:12-2599` | Seed awal `estimation_templates` | Semua 10 template | `estimation_templates` + komponen kanonis | `pending` (OPDB `cetak-skp` runtime sudah mengikuti input Tab A2) |
| `G1-06` | `getDefaultSamsatProcesses` nominal dummy (`30k..225k`), `messengerService.ts:969` & `financeStore.ts:3972` fallback `1500000`, `FinanceContent.tsx` & `InvoiceA5Dialog.tsx` rekening hardcoded **`BCA 7175095764 a/n ANISA SUSANTI`** vs `seed.ts` **`BCA 772-019-2831`** | `src/domain/order/types.ts:479-507`, `messengerService.ts:969`, `financeStore.ts:3972`, `FinanceContent.tsx:1289-1299,3064-3074`, `InvoiceA5Dialog.tsx:485-496,557-565,679-681` | Invoice A5, WhatsApp Penagihan Finance, Messenger, Order Checklist | Semua / Semua | `payment_methods` + `system_settings` / `company_profile` + `master_proses_samsat` | `pending` |
| `G1-07` | `MIN_OFFICE_FEE = 20_000` | `server/src/utils/pricingSanityCheck.ts:41` | Peringatan sanity order | Semua / Semua | `system_settings` (`min_office_fee`) | `pending` |

### Kelompok 2 — Persentase, Koefisien & Faktor Wilayah

| ID | Identifier & Nilai Hardcoded | Lokasi Kode | Consumer | Layanan / Kendaraan | Target DB SSOT | Status Keputusan |
|---|---|---|---|---|---|---|
| `G2-01` | `koefisienDenda` fallback `0.48` (`48%`) & `pembagiBulan` fallback `12` | `estimationEngine.ts:224,298-299,326-327`, `BiayaLayanan.tsx:383-384,1228-1229` | Engine & Draft UI | Semua / R2 & R4 | `estimation_templates` / `estimation_rule_profiles` | `pending` fallback |
| `G2-02` | Split Jawa Barat `0.6 * 1.2` bertahap (`estimationEngine.ts:329-330,396-399`) vs `0.72` langsung (`formulaBuilder.ts:807`), serta Opsen PKB Jabar `0.4 * 1.2` / `0.48` vs `0` luar Jabar (`formulaBuilder.ts:809`) & `opsen_pkb_daerah = 0.66` di `seed.ts:396-402` | `estimationEngine.ts:329-416`, `formulaBuilder.ts:451-452,806-809`, `seed.ts:396-402` | PKB Baru, Denda PKB, Opsen PKB | BBN, Mutasi / R2 & R4 | `samsat_regional_tax_rules` (`faktor_wilayah_pkb_baru`, `faktor_wilayah_opsen_pkb`) | `pending` (CRITICAL selisih hitung engine vs AST & luar Jabar) |
| `G2-03` | `BBN_POKOK`: `0.01 * NJKB` & fallback `2 / 3 * PKB` | `estimationEngine.ts:390`, `formulaBuilder.ts:665` | BBN Pokok bila `freeBbn === false` | BBN, Mutasi / Semua | `samsat_regional_tax_rules` (`bbn2_rate_percent`, `bbn_pkb_fallback_ratio`) | `pending` |
| `G2-04` | Rasio fallback store/UI: `jasaR2 = Math.round(jasaR4 * 0.5)` (`50%`) & `biayaKhusus = Math.round(jasa * 0.6)` (`60%`), `cashbackPersen || "3.5%"`, `TAX_FLOOR_TOLERANCE_RATIO = 0.9` | `BiayaLayanan.tsx:168-170,1312-1314`, `pricingStore.ts:1067,2146,2819,2976`, `financeStore.ts:1520`, `pricingSanityCheck.ts:44` | Pricing fallback, Finance Data Penjualan, Order sanity | Semua | Hapus rasio tebakan; `system_settings` untuk sanity ratio | `pending` |
| `G2-05` | Divisor persentase `100` | `formulaBuilder.ts:108` | Evaluasi operand persentase | Semua | Konstanta matematis | `technical` |

### Kelompok 3 — Formula & Parameter Perhitungan

| ID | Identifier & Nilai Hardcoded | Lokasi Kode | Consumer | Layanan / Kendaraan | Target DB SSOT | Status Keputusan |
|---|---|---|---|---|---|---|
| `G3-01` | Pembulatan internal `Math.ceil(x / 1000) * 1000` di dalam built-in handlers mengabaikan `kelipatanPembulatan` (Tab A4), serta konflik `SINGLE_GRAND_TOTAL_INTO_SAMSAT` (`publicPricingEstimator.ts:481`) vs `SEPARATE_SAMSAT_AND_GRAND` (`BuatOrder.tsx:1000`, `generalRulesHelpers.ts:1817`) | `estimationEngine.ts:34,295-415`, `formulaBuilder.ts:1063`, `publicPricingEstimator.ts:481`, `BuatOrder.tsx:1000` | Engine, Simulator, BuatOrder, Public Estimator | Semua | `estimation_rule_profiles` (`component_rounding_increment`, `rounding_placement_policy`) | `pending` (CRITICAL parity) |
| `G3-02` | Auto-sintesis komponen (`opsen-bbnkb`, `opsen-pkb`, `jasa`, `cetak-skp`) & definisi hardcoded 7 variabel general (`GENERAL_COMPONENT_ORDER`, kode `BBN-01`..`ADM-02`, alias nama `samsatTemplateSync.ts`) | `unifiedEstimator.ts:61-70,266-350`, `generalRulesHelpers.ts:50-89,314-378`, `samsatTemplateSync.ts:28-57` | Engine, Tab A/B/C, BuatOrder, Messenger Sync | Semua | `estimation_components` + `estimation_general_variables` | `pending` |
| `G3-03` | `sanitizeTemplateDescriptions` regex tulis ulang teks (`"Rp 1.000"`, `"÷ 12 ×"`, `jr` → `"Jasa Raharja"`) | `src/domain/estimation/templateSanitizer.ts:35-86` | Deskripsi komponen Tab C | Semua | Interpolasi dari `estimation_rule_profiles` | `pending` |
| `G3-04` | Operator formula `["+", "-", "*", "/"]`, AST grammar & label seksi Formula Editor | `formulaBuilder.ts:26-35,273-284` | Modal Formula Editor | Semua | Definisi struktur AST | `technical` (label `A4` diperjelas aman) |

### Kelompok 4 — Masa Berlaku & Keterlambatan

| ID | Identifier & Nilai Hardcoded | Lokasi Kode | Consumer | Layanan / Kendaraan | Target DB SSOT | Status Keputusan |
|---|---|---|---|---|---|---|
| `G4-01` | `monthOffset` terlambat hardcoded: `Tahunan/5Th Motor (+5 bln)`, `Mutasi AS Motor (+1 bln)`, `Mutasi LD Motor (+2 bln)`, `BBN Mobil Jabar (+1 bln)` | `estimationEngine.ts:577-587`, `CalculationExplanationModal.tsx:306,709` | Perhitungan durasi & denda PKB | Semua / R2 & R4 | `estimation_rule_profiles.overdue_month_offset` / `samsat_regional_overdue_rules` | `pending` (CRITICAL) |
| `G4-02` | Pembulatan hari terlambat `hasExtraDays` (`> 0` hari = `+1` bulan penuh) tanpa masa tenggang | `excelDateUtils.ts:96,117,125`, `buatOrderFormHelpers.ts:98-106` | `computeExcelDateDiff`, engine | Semua | `samsat_regional_overdue_rules.grace_days` | `pending` |
| `G4-03` | Aturan tertunggak SWDKLLJ BBN/Mutasi: Mutasi Mobil = `0`, Motor Mutasi min `1` tahun, BBN Mobil non-Jabar `rawSwd - 1` vs Jabar `rawSwd` | `estimationEngine.ts:354-381` | `SWDKLLJ_TERTUNGGAK_BBN_MUTASI`, `DENDA_SWDKLLJ_BBN_MUTASI` | BBN & Mutasi / R2 & R4 | `samsat_regional_tax_rules` | `pending` |
| `G4-04` | SLA estimasi hari layanan Publik (`1`, `2`, `3`, `5`, `7`, `14` hari berdasar substring nama) & jatuh tempo invoice `+7 hari`, default proses `30 menit`, SLA alert `<= 6 jam` & tagihan tinggi `>= 3jt / > 3 hari` | `publicController.ts:1189-1225`, `orderService.ts:1639`, `notificationAdapter.ts:124`, `messengerTaskAdapter.ts:101-103` | API Publik, Finance, Messenger, Notifikasi | Semua | `services` (kolom SLA hari min/max) + `system_settings` | `pending` |
| `G4-05` | Konstanta kalender teknis (`1440` mnt/hari, `86_400_000` ms/hari, `365` hari/thn STNK, rentang kalender `1900..2100` / picker `1990..2045`) | `formulaBuilder.ts:373-374`, `buatOrderFormHelpers.ts:40,317`, `BuatOrder.tsx:138-141`, `excelDateUtils.ts:38-55` | Utilitas tanggal & UI datepicker | Semua | Konstanta kalender & batas picker UI | `technical` (kecuali batas tahun kendaraan antik `1950` vs `1900`: `pending`) |

### Kelompok 5 — Layanan, Kendaraan, Samsat & Wilayah

| ID | Identifier & Nilai Hardcoded | Lokasi Kode | Consumer | Layanan / Kendaraan | Target DB SSOT | Status Keputusan |
|---|---|---|---|---|---|---|
| `G5-01` | `isJawaBaratRegion` hanya mencocokkan 5 kata kunci (`jabar`, `jawa barat`, `bogor`, `bekasi`, `depok`) & menolak `dki`/`jakarta` — meleset untuk Bandung, Cirebon, Karawang, Sukabumi, Tasikmalaya, dll. | `estimationEngine.ts:172-183` | `PKB_BARU`, `OPSEN_PKB`, `DENDA_PKB`, `computeOverdueDuration` | Semua / R2 & R4 | `wilayah_administratif.nama_provinsi = 'Jawa Barat'` + `samsat_regional_tax_rules` | `pending` (CRITICAL BUG) |
| `G5-02` | Pemetaan statis 10 template `resolveEstimationTemplateId` & deteksi mutasi `.includes("Mutasi")` + `50+` alias string Mutasi | `BuatOrder.tsx:150-172`, `samsatTemplateSync.ts:139-155`, `stageCostProjection.ts:65-183` | `BuatOrder`, `samsatTemplateSync`, `stageCostProjection` | Semua | `services.estimation_template_r4_id` / `r2_id` & `samsat_operational_tariffs` | `pending` |
| `G5-03` | Koersi kendaraan publik non-motor/non-R2 diam-diam jadi `"Mobil"`, inferensi `"Kota"` vs `"Kabupaten"` tanpa kode Kemendagri | `publicController.ts:33-36,110-116` | Endpoint publik & katalog Samsat | Semua | Validasi enum ketat + `wilayah_administratif.jenis_wilayah` | `pending` |
| `G5-04` | Default lokasi `"Jakarta Timur"` / `"samsat-jakarta-timur"` / `"Samsat DKI Jakarta"` & `platePrefix = "B"` & dummy `"-" ('Bukan Layanan Mutasi')` di `samsat_offices` | `BuatOrder.tsx:374,430-460`, `BiayaLayanan.tsx:400`, `orderService.ts:974`, `pricingStore.ts:132`, `seed.ts:242-246` | Form & fallback lokasi di frontend/backend | Semua | `system_settings.default_samsat_id` & bersihkan sentinel `'-'` | `pending` |
| `G5-05` | Inkonsistensi allowlist kategori breakdown antara Public (`estimasiBiayaProsesAdmin`, `manualSwdkllj` 3 ID) vs `BuatOrder` vs `stageCostProjection` | `publicPricingEstimator.ts:357-361,394-403,529`, `BuatOrder.tsx:611-623` | Breakdown biaya & Stage 5 Finance | Semua | `estimation_components` & kode kanonis tunggal | `pending` |

### Kelompok 6 — Default & Kebijakan Transaksi

| ID | Identifier & Nilai Hardcoded | Lokasi Kode | Consumer | Layanan / Kendaraan | Target DB SSOT | Status Keputusan |
|---|---|---|---|---|---|---|
| `G6-01` | `freeBbn` terkunci `true` di `BuatOrder` & default `true` di Public vs `false` (toggleable) di Simulasi; `programSamsat` terkunci `"NORMAL"` di `BuatOrder` & Public vs toggleable `"PEMUTIHAN"` di Simulasi | `BuatOrder.tsx:689-692,1395-1399`, `publicPricingEstimator.ts:373,378`, `BiayaLayanan.tsx:1143,2955` | BBN, Denda PKB, Denda SWDKLLJ | Semua / BBN & Mutasi | Input form/API + `samsat_regional_tax_rules.is_bbn2_exempt_default` & `samsat_amnesty_programs` | `pending` (CRITICAL) |
| `G6-02` | Public `estimasiPkbPokok` & `snapshot.pkb` menggabung `pkb + opsenPkb` + `disableSwdklljWhenOpsenDisabled: true` + `allowExplicitZero: false` vs terpisah di `BuatOrder` | `publicPricingEstimator.ts:224,352,428,575`, `unifiedEstimator.ts:37-46` | Public Pricing vs Internal Order Snapshot | Semua | Kebijakan kanonis `orders` & pemisahan SWDKLLJ vs OPSEN | `pending` (CRITICAL) |
| `G6-03` | `isAntarJemputEnabled`: `true` jika unconfigured di Public vs `false` di `BuatOrder`; Public menolak mode `"Antar Saja"` / `"Jemput Saja"` | `publicPricingEstimator.ts:171`, `publicController.ts:220-222`, `BuatOrder.tsx:499` | Pemilihan kurir | Semua | `service_standard_pricing` & 4 enum `metodeLayanan` | `pending` |
| `G6-04` | Karantina finansial hardcoded `invoiceNo === "INV-1026-080"` / `totalTagihan >= 5_000_000_000` & `paymentRow.id <= 7` | `dbFinanceRepository.ts:348`, `financeService.ts:1200` | Agregasi Finance & verifikasi bayar | Transaksi historis | Kolom DB `finance_invoices.is_quarantined`, `invoice_payments.is_legacy_exempt` | `pending` |
| `G6-05` | Identitas kurir fallback `MessengerReimbursementView || "EMP-0004"` & 6 nama kurir hardcoded di `messengerTaskAdapter.ts:804-828`; default password `"admin123"` / DOB `"1990-01-01"` & batas password (`6` vs `8` vs `10`); profil perusahaan cetak Invoice (`Jl. Muara Beres...`, `0812-1980-1888`, `Bogor`, `Bagian Keuangan`) | `MessengerReimbursementView.tsx:171`, `messengerTaskAdapter.ts:804-828`, `InvoiceA5Dialog.tsx:485-784`, `seed.ts:474`, `publicController.ts:2113`, `Settings.tsx:77`, `adminProvisioningService.ts:39-50` | Messenger, Invoice, Akun | Semua | DB `employees`, `company_profile` / `system_settings`, standar kebijakan password | `pending` |

### Kelompok 7 — Konstanta Teknis & Validasi Struktural (Tetap di Kode)

| Sub-Kelompok | Contoh Konstanta & Lokasi | Alasan Tetap di Kode (Bukan Config Bisnis DB) |
|---|---|---|
| Kriptografi & Token | `MODERN_ITERATIONS = 600000`, `KEY_LEN = 64`, `DIGEST = "sha512"`, salt `16`, `JWT 86400s`, clock-skew `60s`, ticket TTL `10..300s`, entropy `32 bytes` (`crypto.ts`, `documentTicketService.ts`, `env.ts`) | Konstanta keamanan & kriptografi yang harus diset via kode/`ENV`, bukan UI admin. |
| Rate Limiter & Network | `RATE_LIMIT_*`, JSON limit `"10mb"`, shutdown timeout `10000ms`, HSTS `31536000`, `MAX_FILE_SIZE_BYTES`, `%%EOF` check, kompresi `1920px / 0.85` (`rateLimiter.ts`, `app.ts`, `fileValidation.ts`, `fileCompressor.ts`, `env.ts`) | Perlindungan infrastruktur server, I/O, dan guard `env.ts`. |
| Lokalisasi, Format & Matematika | `Asia/Jakarta`, `id-ID`, `en-CA`, pembagi persen `100`, toleransi drift float ledger `-0.001` / `0.01`, radix `36`/`10`, `A5` / `"A4 portrait"` print CSS, timeouts `600ms`/`2000ms`/`15000ms`, cache clear `4000`, paginasi `[10, 25, 50, 100]` | Invarian matematika, lokalisasi sistem Indonesia, dan konstanta ergonomi UI/transport HTTP. |
| Batas Anti-Corrupt & Invarian State Machine | `ESTIMATION_NUMERIC_BOUNDS` (`estimationValidator.ts`), minimal `10` karakter alasan void/hapus (`financeService.ts`), teks konfirmasi `'HAPUS PERMANEN'` / `'HAPUS DATA'`, 8-step operasional & Stage 6 SVP gate, `canonicalProfitEngine` COGS proporsional (`recognizedRevenue`, `HOLD_COST_PENDING`) | Aturan integritas audit, pembukuan kanonis, dan proteksi kerusakan data. |

---

## 3. Usulan Desain Database Canonical SSOT (Tahap 3 — Belum Dieksekusi)

Desain ini memperluas struktur kanonis yang sudah ada (`services`, `estimation_templates`, `service_standard_pricing`, `service_pricing_configs`, `samsat_operational_tariffs`, `payment_methods`) tanpa tabel/kolom duplikat dan tanpa menyimpan hasil antara kalkulasi:

1. **Tabel Baru `system_settings` (Key-Value Terstruktur + Versi Audit untuk Kebijakan Global & Profil Cetak Invoice)**
   - Kolom: `key TEXT PRIMARY KEY`, `value_json TEXT NOT NULL`, `value_type TEXT NOT NULL CHECK(value_type IN ('number','boolean','string','json'))`, `category TEXT NOT NULL`, `description TEXT`, `is_active INTEGER NOT NULL DEFAULT 1`, `version INTEGER NOT NULL DEFAULT 1`, `updated_by TEXT`, `updated_at TEXT NOT NULL`.
   - Menampung: `company_profile` (nama biro, alamat, no WA/telp, kota cetak, label penandatangan), `primary_invoice_payment_method_id` (`FK -> payment_methods(id)`), `min_office_fee`, `tax_floor_tolerance_ratio`, `invoice_due_days`, `default_samsat_id`, `default_plate_prefix`, `rounding_placement_policy`, `public_include_opsen_in_pkb`, `public_unconfigured_service_policy`.

2. **Tabel Baru `samsat_regional_tax_rules` (Menghilangkan Hardcode `isJawaBaratRegion` & Faktor Pajak/BBN/Keterlambatan Daerah)**
   - Kolom: `id TEXT PRIMARY KEY`, `kode_provinsi TEXT NOT NULL FK -> wilayah_administratif(kode_provinsi)` *(opsional `samsat_id TEXT NULL FK -> samsat_offices(id)`)*, `vehicle_type TEXT NOT NULL CHECK(vehicle_type IN ('Mobil','Motor','ALL'))`, `service_id TEXT NULL FK -> services(id)`, `pkb_baru_multiplier REAL NOT NULL DEFAULT 1`, `pkb_split_ratio REAL NOT NULL DEFAULT 1`, `opsen_pkb_multiplier REAL NOT NULL DEFAULT 0`, `bbn2_njkb_rate REAL NOT NULL DEFAULT 0`, `bbn2_pkb_fallback_ratio REAL NOT NULL DEFAULT 0`, `is_bbn2_exempt_default INTEGER NOT NULL DEFAULT 0`, `overdue_month_offset INTEGER NOT NULL DEFAULT 0`, `grace_days INTEGER NOT NULL DEFAULT 0`, `round_up_partial_month INTEGER NOT NULL DEFAULT 1`, `swdkllj_bbn_fee_split INTEGER NOT NULL DEFAULT 0`, `is_active INTEGER NOT NULL DEFAULT 1`, `version INTEGER NOT NULL DEFAULT 1`, `updated_at TEXT NOT NULL`.
   - *Manfaat:* Menggantikan total `isJawaBaratRegion` (regex 5 kata yang gagal pada Bandung/Cirebon/Karawang), `0.6 * 1.2` / `0.72`, `0.4 * 1.2` / `0.48`, `0.01 * NJKB` / `2/3 PKB`, `monthOffset +5/+1/+2/+1`, dan `rawSwd - 1` melalui satu sumber DB yang terbaca UI.

3. **Ekstensi `services` (Menghilangkan Static Service Maps & Hardcoded Public SLAs)**
   - Tambah kolom: `estimasi_hari_min INTEGER NOT NULL DEFAULT 1`, `estimasi_hari_max INTEGER NOT NULL DEFAULT 1`, `estimasi_durasi_label TEXT NOT NULL DEFAULT '1 Hari Kerja'`, `estimation_template_r4_id TEXT NULL`, `estimation_template_r2_id TEXT NULL`, `default_public_milestones_json TEXT` *(opsional mapping tahap publik)*.

4. **Konsolidasi `samsat_operational_tariffs` (Sesuai Desain Phase 2E ERD)**
   - Menyatukan seluruh 32 item `samsat_pricing` (`tariff_scope = 'NATIONAL'`, `samsat_id = NULL` tanpa pseudo-ID) dan override per-Samsat (`tariff_scope = 'REGIONAL'`, `samsat_id NOT NULL`), kolom `nominal INTEGER DEFAULT NULL` agar item R2 `NULL` tampil jujur tanpa fallback ke tarif Mobil R4.

5. **Kolom Flag Eksplisit Pengganti Magic IDs**
   - `finance_invoices.is_quarantined INTEGER NOT NULL DEFAULT 0` + `quarantine_reason TEXT` (mengganti hardcode `INV-1026-080` / `ORD-1026-080`).
   - `invoice_payments.is_legacy_exempt INTEGER NOT NULL DEFAULT 0` (mengganti hardcode `id <= 7`).

6. **Pembersihan Legacy Setelah Konsolidasi Terverifikasi**
   - `DROP TABLE biaya_layanan`, `harga_dasar_samsat`, `aturan_estimasi` hanya setelah parity check 100% lulus dan disetujui.

---

## 4. Daftar Aturan Bisnis yang Wajib Diputuskan Sebelum Migrasi Penuh (Hentikan Asumsi)

Implementasi migrasi skema & penghapusan hardcode bisnis **dihentikan sementara** pada butir berikut sampai Anda memberikan keputusan:
1. **Tarif Standar Tunggal 8 Layanan & Kurir:** Mana nominal resmi yang benar antara `serviceRegistry.ts`, `defaultTemplates.ts`, `FinanceAddPage` (`150k`), `BiayaLayanan` draft (`30k` antar/jemput), vs `biaya_layanan` seed (`25k`)?
2. **28 Item `samsat_pricing` dengan `biaya_dasar_r2 = NULL` & 3 Item Tes (`mutasi-tes*`):** Berapa tarif Motor R2 resminya, dan apakah item tes boleh dihapus?
3. **Keseragaman Kalkulasi Internal vs Public API:**
   - Pembulatan: ikuti `SEPARATE_SAMSAT_AND_GRAND` (`BuatOrder` & Simulasi) atau `SINGLE_GRAND_TOTAL_INTO_SAMSAT` (`Public`)?
   - Pemisahan `opsenPkb` dari `pkb` pada `costSnapshot` & `estimasiPkbPokok` publik, serta pencabutan coupling `disableSwdklljWhenOpsenDisabled`?
   - Apakah order publik boleh menerima metode `Antar Saja` / `Jemput Saja` dan `UNCONFIGURED_TARIFF` behavior disamakan?
4. **Kebijakan `freeBbn` & `programSamsat`:** Apakah transaksi nyata (`BuatOrder` & API Publik) boleh menginput `freeBbn = false` / `NJKB` / `Pemutihan`, atau dikontrol aturan per provinsi pada `samsat_regional_tax_rules`?
5. **Aturan Daerah & Keterlambatan (`monthOffset +5/+1/+2/+1`, Jabar `0.6/0.4/1.2`, BBN `1% NJKB` vs `2/3 PKB`, `rawSwd - 1`):** Konfirmasi apakah nilai existing saat ini dijadikan baseline awal `samsat_regional_tax_rules` per provinsi?
6. **Rekening Invoice & WhatsApp Penagihan:** Apakah cetak A5 & pesan WA (`InvoiceA5Dialog` & `FinanceContent`) harus membaca rekening aktif di `payment_methods` + `company_profile` dari DB menggantikan `BCA 7175095764 a/n ANISA SUSANTI`?
7. **Pembersihan Data Anomali & Identitas Kurir:** Persetujuan memindah `INV-1026-080` / `id <= 7` ke flag DB, menghapus fallback `EMP-0004` / 6-person map kurir & `"Jakarta Timur"` default diam-diam, serta menonaktifkan/drop 3 tabel SQLite legacy.
