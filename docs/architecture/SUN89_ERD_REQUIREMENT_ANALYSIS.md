# SUN89 Biro Jasa — Analisis Kebutuhan ERD & Konsolidasi Data Model (Post-Fase 2E)

**Status Dokumen:** Draft Final Review & Rekomendasi Arsitektur (Read-Only Analysis)  
**Basis Audit:** Codebase aktual (`main @ 2e469d6f3c0df0cb62ae20eddd48b967367e2abf` + perubahan lokal Fase 2D–2E) & OPDB (`server/data/database.sqlite` — 45 tabel, 8 layanan, 10 template estimasi, 515 kantor Samsat, 515 baris `service_pricing_configs`, 1.028 baris `samsat_operational_tariffs`, 32 baris `samsat_pricing`).  
**Batasan:** Dokumen ini berisi rancangan konseptual dan analisis dampak. **Belum ada perubahan DDL/schema, tabel baru, kolom baru, atau eksekusi migrasi.**

---

## 1. Executive Summary

Hingga selesainya **Fase 2E**, sistem estimasi, pricing, dan pembuatan order SUN89 Biro Jasa telah mencapai satu engine perhitungan kanonis (`estimationEngine.ts`, `formulaBuilder.ts`, `unifiedEstimator.ts`), satu jalur penulisan `service_pricing_configs` (`dbPricingRepository.persistServicePricingRow`), serta sinkronisasi penuh antara UI konfigurasi (**Biaya Layanan** Tab A–E, Formula Editor) dan **Simulasi Real-Time / Live Preview / Buat Order / Public Estimator**.

Namun, audit kode dan OPDB pasca-Fase 2E mengonfirmasi bahwa **akar masalah duplikasi konfigurasi dan drift UI–Backend berasal dari keterbatasan model data existing**:

1. **Identitas Layanan Terfragmentasi (Triple-Key)**: `services.id` (`svc-perp-1th`), `service_pricing_configs.service_id` (`perpanjangan-1-tahun`), dan `estimation_templates.service_type` (`Tahunan`) memakai tiga kunci berbeda tanpa Foreign Key.
2. **Satu Blob JSON Mencampur 4 Domain Konfigurasi (`estimation_templates.data_json`)**: Parameter rumus (Tab A1–A4), konfigurasi field Form Buat Order (Tab B — yang sebenarnya milik *service*, bukan per *Mobil/Motor*), daftar komponen & AST formula (Tab C), dan metadata legacy (`adminStnk` vs `components[].defaultValue`, `biayaCetakSkp` vs `cetak-skp`) hidup berdampingan dalam dua baris JSON terpisah (`R2` & `R4`).
3. **Pseudo-Row `__STANDARD__` di `service_pricing_configs`**: Tarif standar nasional layanan dan override tarif per-Samsat dicampur dalam tabel yang sama tanpa FK ke `samsat_offices` maupun `services`.
4. **Duplikasi Nama & Status Komponen**: Komponen mutasi berada di `samsat_pricing` + `samsat_operational_tariffs`, checklist aktivasinya berada di `service_pricing_configs.data_json`, sedangkan komponen umum/administrasi berada di `estimation_templates.data_json`, sementara 4 tabel legacy (`biaya_layanan`, `aturan_estimasi`, `harga_dasar_samsat`, `master_proses_samsat`) masih tersisa di schema.

**Rekomendasi Akhir:** Mengadopsi **Desain B — Hybrid Relational Core + Typed JSON AST**, yaitu menormalkan relasi inti (**Service -> Service Order Fields -> Estimation Components -> Vehicle Component Rules / Service Pricing / Operational Tariffs**) ke tabel SQLite relasional dengan Foreign Key eksplisit, sementara mempertahankan JSON hanya untuk **Formula AST dinamis** (`formula_spec_json` tervalidasi) dan **Immutable Historical Snapshot** pada `orders` & `finance_invoices`.

---

## 2. Arsitektur Schema & ERD Existing

### 2.1 Inventaris Tabel Terkait Domain Layanan, Estimasi, Pricing, Samsat & Order (OPDB Aktual)

| Tabel | Baris OPDB | Status Domain | Foreign Key Aktual (OPDB) | Masalah Utama |
|---|---:|---|---|---|
| `services` | 8 | Aktif (Kanons) | Tidak ada | Tidak ter-FK oleh `estimation_templates` / `service_pricing_configs`. |
| `estimation_templates` | 10 | Aktif (JSON-heavy) | **Tidak ada FK** | Berbasis `service_type` string, tanpa `service_id`; `data_json` menyimpan Tab A, B, C, dan R2/R4. |
| `service_pricing_configs` | 515 | Aktif (Kanons Fase 2B) | **Tidak ada FK** | `service_id` berisi slug (`perpanjangan-1-tahun`), `samsat_id` bisa `__STANDARD__`, R2/R4 & checklist mutasi di `data_json`. |
| `samsat_offices` | 515 | Aktif (Kanons) | `kode_kabupaten_kota -> wilayah_administratif` | Menyimpan kolom sisa transisi (`id_biaya_layanan`, `nama_kantor`, `provinsi`, `alamat_lengkap`). |
| `wilayah_administratif` | 514 | Aktif (Kanons) | Tidak ada | Referensi Provinsi & Kab/Kota (Kepmendagri). |
| `samsat_pricing` | 32 | Aktif (Katalog Mutasi) | Tidak ada | Katalog item Mutasi Masuk/Keluar nasional (R4 & R2) + `data_json`. |
| `samsat_operational_tariffs` | 1.028 | Aktif (Override Samsat) | `samsat_id -> samsat_offices`, `pricing_item_id -> samsat_pricing`, `created/updated_by -> employees` | Tidak punya kolom `jurisdiction` (`ASAL`/`TUJUAN`), padahal runtime membedakan Mutasi Keluar vs Masuk. |
| `orders` | 1 | Aktif (Transaksi) | `service_id`, `customer_id`, `vehicle_id`, `samsat_asal_id`, `samsat_tujuan_id`, `created_by_employee_id` | Snapshot biaya tercampur di `data_json` (`costSnapshot`, `costBreakdown`, `estimationResult`) dengan field snake/camel campuran. |
| `finance_invoices` | 1 | Aktif (Transaksi) | `service_id -> services` | Belum ada `UNIQUE(order_no)` di schema dasar (index non-unique `idx_invoices_order`). |
| `order_cost_revisions` | 0 | Aktif (Audit Revisi) | `order_no -> orders` | Hanya menyimpan delta item revisi biaya. |
| `biaya_layanan` | 7 | Legacy / Deprecated | `service_id -> services` | Skema tarif standar lama (duplikat fungsi dengan `__STANDARD__` di `service_pricing_configs`). |
| `aturan_estimasi` | 7 | Legacy / Unused Runtime | `service_id -> services` | Parameter denda/pemutihan lama (duplikat `estimation_templates`). |
| `harga_dasar_samsat` | 12 | Legacy / Seed Static | Tidak ada | Duplikat historis dari `samsat_pricing`. |
| `master_proses_samsat` | 15 | Aktif parsial / Timeline | `service_id -> services` | Proses tahap Samsat (`PRA_SAMSAT` / timeline), belum menyatu dengan komponen checklist. |

### 2.2 Diagram ERD Kondisi Existing

```mermaid
erDiagram
    services ||--o{ biaya_layanan : "LEGACY FK (unused)"
    services ||--o{ aturan_estimasi : "LEGACY FK (unused)"
    services ||--o{ master_proses_samsat : "service_id"
    services ||--o{ orders : "service_id"
    services ||--o{ finance_invoices : "service_id"
    wilayah_administratif ||--o{ samsat_offices : "kode_kabupaten_kota"
    samsat_offices ||--o{ samsat_operational_tariffs : "samsat_id"
    samsat_pricing ||--o{ samsat_operational_tariffs : "pricing_item_id"
    samsat_offices ||--o{ orders : "samsat_asal_id / samsat_tujuan_id"
    orders ||--o{ finance_invoices : "order_no (NO UNIQUE IDX)"
    orders ||--o{ order_cost_revisions : "order_no"

    estimation_templates {
        TEXT id PK
        TEXT service_type "NO FK ke services"
        TEXT tipe_kendaraan "Mobil | Motor"
        TEXT data_json "Tab A + Tab B + Tab C + scalars"
    }
    service_pricing_configs {
        TEXT id PK
        TEXT service_id "slug, NO FK ke services"
        TEXT samsat_id "slug or __STANDARD__, NO FK"
        TEXT data_json "R2/R4 Jasa + Ops + Mutasi checklist + biayaLainnya"
    }
```

---

## 3. Masalah & Keterbatasan Data Model Sekarang

1. **Tab B (`Input Buat Order`) Terduplikasi di Dua Template Kendaraan (`Mobil` vs `Motor`)**:
   - Pengaturan visibilitas form order (`serviceFeeInputSettings`, `generalCostComponents[*].showInForm`) dan sumber nilai (`nominalSourceMode`) disimpan di dalam dua JSON terpisah (`template-*-r4` & `template-*-r2`), padahal UI Tab B mengelola satu definisi form per layanan. Jika salah satu template tersimpan tanpa sinkronisasi, terjadi *divergence*.
2. **Ketidaksinkronan Scalar Root Template vs `components[]` vs `generalCostComponents[]`**:
   - Pada OPDB: `template-pajak-tahunan-r2/r4` memiliki `biayaCetakSkp: 350000` di root JSON, sementara `components[id='cetak-skp'].defaultValue` masih `50000`/`100000`.
   - Sebaliknya, pada `template-bbn-*`, `template-mutasi-*`, dan `template-pajak-5-tahun-*`, root scalar `adminStnk` dan `adminTnkb` bernilai `undefined` di DB sementara `components[id='admin-stnk'|'admin-tnkb'].defaultValue` berisi `100000`/`200000` & `60000`/`100000`. Tanpa helper penambal (`BiayaLayanan.tsx`, `formulaBuilder.ts`), UI Tab A2 sempat membaca `0` untuk BBN/Mutasi.
3. **Asimetri Komponen Aktif antara R2 dan R4 di OPDB**:
   - Di `template-mutasi-as-r2`, komponen `opsen-pkb` tidak ada di `components[]`, sedangkan di `template-mutasi-as-r4` ada.
   - Di `template-pajak-tahunan-*` OPDB, komponen `opsen-pkb` dan `generalCostComponents[]` belum tersimpan (hanya disintesis di runtime), sedangkan di `template-bbn-*` & `template-mutasi-*`, `opsen-bbnkb` juga belum tersimpan di OPDB.
   - Komponen insidental R2 vs R4 di `Tahunan` memakai ID yang berbeda (`jr` & `pnbp-nopil` di R4 vs `stnk-hilang` & `req-nopol-ganjil-acak` di R2).
4. **Kunci Layanan Non-Relasional (`services.id` vs `service_pricing_configs.service_id` vs `estimation_templates.service_type`)**:
   - Query JOIN SQL murni antar layanan -> konfigurasi tarif -> template estimasi tidak dimungkinkan tanpa mapper string `serviceRegistry.ts`.
   - Di OPDB saat ini, `service_pricing_configs` baru terisi untuk `perpanjangan-1-tahun` (515 baris), sementara layanan lain (`perpanjangan-5-tahun`, `mutasi-antar-samsat`, `mutasi-luar-daerah`, `balik-nama`, dll.) mengandalkan fallback runtime `SERVICE_CANONICAL_BASELINES`.
5. **Campur Aduk Tarif Standar vs Override Wilayah vs Yurisdiksi Mutasi**:
   - `__STANDARD__` menumpang di tabel `service_pricing_configs` tanpa `service_standard_pricing` terpisah.
   - `samsat_operational_tariffs` memiliki `UNIQUE(samsat_id, pricing_item_id, tipe_kendaraan)` tanpa memodelkan apakah tarif tersebut berlaku saat Samsat bertindak sebagai **ASAL** (`Mutasi Keluar`) atau **TUJUAN** (`Mutasi Masuk`), walaupun kategori item di `samsat_pricing` membedakan kedua peran tersebut.
6. **Tidak Ada Tabel Definisi Variabel / Parameter Kontekstual per Layanan**:
   - Visibilitas `NJKB Simulasi` dan `Promo Free BBN` masih ditentukan secara implisit oleh nama layanan atau isi `customFormula`, belum terdata sebagai `service_order_fields` kelas-satu.
7. **Ketiadaan Versioning Konfigurasi pada Historical Snapshot**:
   - Order & Invoice menyimpan `costSnapshot` & `costBreakdown`, tetapi belum menyertakan `estimation_config_version` / `formula_spec_snapshot` yang terstruktur rapi maupun total sebelum vs sesudah pembulatan secara eksplisit di kolom/struktur baku.

---

## 4. Daftar Duplikasi Data & Konfigurasi

| Elemen Data | Lokasi #1 (Saat Ini) | Lokasi #2 (Duplikat / Shadow) | Lokasi #3 (Legacy) | Dampak Duplikasi |
|---|---|---|---|---|
| Pengaturan tampil field order (Tab B) | `estimation_templates(R4).data_json.serviceFeeInputSettings` | `estimation_templates(R2).data_json.serviceFeeInputSettings` | — | Risiko drift R2 vs R4 untuk form tunggal layanan. |
| Nominal master 7 komponen umum | `estimation_templates.data_json.generalCostComponents[*].defaultValue` | Scalar root (`swdklljPokok`, `opsenPkbNominal`, `adminStnk`, `adminTnkb`) & `components[*].defaultValue` | `harga_dasar_samsat`, `service_pricing_configs.opsenPkb / swdkllj` | Divergence OPDB (`cetak-skp`: `350000` vs `50000/100000`; `adminStnk`: `undefined` vs `200000`). |
| Tarif jasa standar & kurir per layanan | `service_pricing_configs` (`samsat_id = '__STANDARD__'`) | `estimation_templates.data_json.biayaJasa` | `biaya_layanan` & `SERVICE_CANONICAL_BASELINES` | `template.biayaJasa` tertinggal saat Tarif Standar diubah. |
| Tarif operasional Samsat (Mutasi) | `samsat_pricing` (nasional) & `samsat_operational_tariffs` (override) | `service_pricing_configs.data_json.components[]` (aktivasi & harga lama) | `harga_dasar_samsat` | Harus disinkronkan via `dbPricingRepository.persistServicePricingRow()`. |
| Informasi kantor Samsat & wilayah | `samsat_offices` + `wilayah_administratif` | `samsat_offices` kolom legacy (`provinsi`, `nama_kantor`, `id_biaya_layanan`, `alamat_lengkap`) | Nama string di `orders.samsat_asal` | Nama wilayah bisa tidak konsisten bila master diganti. |
| Breakdown biaya Order vs Invoice | `orders.data_json.costBreakdown` & `costSnapshot` | `orders.data_json.estimationResult.items` & `finance_invoices.data_json` | Kolom scalar PKB/SWDKLLJ di `orders.data_json` | Duplikasi payload pada JSON order. |

---

## 5. Daftar Variabel Canonical (`formulaBuilder.ts`, Engine & Input Order)

### 5.1 Peta Lengkap Variabel Formula

| Variable Key Canonical | Section | Label UI | Tipe | Sumber Nilai Aktual | Satuan | Scope | Fallback Aktual | Komponen / Formula yang Bergantung |
|---|---|---|---|---|---|---|---|---|
| `a1.koefisienDenda` | `A1` | Koefisien Denda PKB | `number` | `estimation_templates.koefisien_denda` (Tab A1) | Rasio desimal (mis. `0.48`) | Service + Vehicle | `0.48` | `DENDA_PKB_PAJAK_BARU`, `DENDA_PKB_TERTUNGGAK`, `DENDA_PKB_BBN_MUTASI` |
| `a1.pembagiBulan` | `A1` | Pembagi Bulan Denda | `integer` | `template.pembagiBulan` (Tab A1) | Bulan (`> 0`) | Service + Vehicle | `12` | `DENDA_PKB_PAJAK_BARU` (wajib divisor `> 0`) |
| `a1.statusProgramDenda` | `A1` | Status Program Denda | `0\|1` | Runtime (`input.programSamsat === "FREE Biaya Denda" ? 0 : 1`) | Flag biner | Order/Simulasi | `1` | `DENDA_PKB_*` |
| `a1.statusTerlambatBulan` | `A1` | Status Terlambat Bulan | `0\|1` | Runtime (`bulanTunggakan > 0 ? 1 : 0`) | Flag biner | Order/Simulasi | `0` | `DENDA_SWDKLLJ_PAJAK_BARU` |
| `a1.statusTerlambatTotal` | `A1` | Status Keterlambatan Pajak | `0\|1` | Runtime (`tahunTunggakan + bulanTunggakan > 0 ? 1 : 0`) | Flag biner | Order/Simulasi | `0` | `CETAK_SKP` |
| `a1.faktorWilayahPkbBaru` | `A1` | Faktor Wilayah PKB Baru | `number` | Runtime `checkIsJabar(input)` (`0.72` Jabar, `1` Non-Jabar) | Rasio | Samsat Asal/Tujuan | `1` | `PKB_BARU_BBN_MUTASI` (BBN & Mutasi) |
| `a1.faktorWilayahOpsenPkb` | `A1` | Faktor Wilayah OPSEN PKB | `number` | Runtime `checkIsJabar(input)` (`0.48` Jabar, `0` Non-Jabar) | Rasio | Samsat Asal/Tujuan | `0` | `OPSEN_PKB` (BBN & Mutasi default rule) |
| `a1.statusBbnBerbayar` | `A1` | Status BBN Berbayar | `0\|1` | Runtime (`input.freeBbn ? 0 : 1`) | Flag biner | Order/Simulasi (BBN/Mutasi) | `0` (public default) / UI toggle | `BBN_POKOK` |
| `a2.swdklljPokok` | `A2` | SWDKLLJ Pokok | `integer` | `template.swdklljPokok` (Tab A2) | Rupiah | Service + Vehicle | `35000` (R2) / `143000` (R4) / Mutasi (`97000`/`205000`) | `SWDKLLJ_PAJAK_BARU`, `SWDKLLJ_TERTUNGGAK*` |
| `a2.dendaSwdklljPokok` | `A2` | Denda SWDKLLJ Pokok | `integer` | `template.dendaSwdklljPokok` (Tab A2) | Rupiah | Service + Vehicle | `32000` (R2) / `100000` (R4) | `DENDA_SWDKLLJ_TERTUNGGAK*`, `DENDA_SWDKLLJ_PAJAK_BARU` |
| `a2.biayaCetakSkp` | `A2` | Biaya Proses dan ACC ID | `integer` | `template.biayaCetakSkp` (Tab A2) | Rupiah | Service + Vehicle | `50000`/`100000` (OPDB `350000`) | `CETAK_SKP` (`cetak-skp`) |
| `a2.adminStnk` | `A2` | Admin Penerbitan STNK | `integer` | `template.adminStnk` -> `comp[admin-stnk].defaultValue` | Rupiah | Service + Vehicle | `0` (Tahunan); `100000`/`200000` (5Th/BBN/Mutasi) | `ADMIN_STNK` (`admin-stnk`) |
| `a2.adminTnkb` | `A2` | Admin Penerbitan TNKB | `integer` | `template.adminTnkb` -> `comp[admin-tnkb].defaultValue` | Rupiah | Service + Vehicle | `0` (Tahunan); `60000`/`100000` (5Th/BBN/Mutasi) | `ADMIN_TNKB` (`admin-tnkb`) |
| `a2.opsenPkbNominal` | `A2` | Nominal OPSEN PKB | `integer` | `template.opsenPkbNominal` (disinkronkan dengan A3 `opsenPkb`) | Rupiah | Service + Vehicle | `0` | `OPSEN_PKB` (`opsen-pkb`) |
| `a2.njkbReferensi` | `A2` | NJKB Referensi (Deprecated Write) | `integer` | `resolveCanonicalNjkb` (`njkb` -> legacy masuk -> legacy keluar) | Rupiah | Legacy read-only | `0` | Fallback NJKB historis |
| `a3.kelipatanPembulatan` | `A3` | Kelipatan Pembulatan Aktif | `integer` | `template.kelipatanPembulatan` (Tab A4) | Rupiah (`>= 1`) | Service + Vehicle | `1000` | Kebijakan pembulatan akhir |
| `b1.bbnkb` | `B1` | BBNKB (Master Nominal) | `integer` | `generalCostComponents[bbnkb].defaultValue` (Tab A3) / `manual` override | Rupiah | Service + Vehicle | `0` | `bbn` (`BBN_POKOK`) bila mode `fixed` |
| `b1.opsenBbnkb` | `B1` | OPSEN BBNKB (Master Nominal) | `integer` | `generalCostComponents[opsenBbnkb].defaultValue` (Tab A3) / `manual` override | Rupiah | Service + Vehicle | `0` | `opsen-bbnkb` (`OPSEN_BBNKB`) |
| `b1.pkb` | `B1` | PKB (Master Nominal) | `integer` | `generalCostComponents[pkb]` (`manual` -> `pkbDasar`, `fixed` -> `defaultValue`) | Rupiah | Service + Vehicle | `pkbDasar` / `0` | `pajak-baru`, `pkb-baru`, customFormula |
| `b1.opsenPkb` | `B1` | OPSEN PKB (Master Nominal) | `integer` | `generalCostComponents[opsenPkb]` (Tab A3) / override manual | Rupiah | Service + Vehicle | `0` | `opsen-pkb` |
| `b1.swdkllj` | `B1` | SWDKLLJ Pokok (Master Nominal) | `integer` | `generalCostComponents[swdkllj]` (Tab A3 / `swdklljPokok`) | Rupiah | Service + Vehicle | `swdklljPokok` | `swdkllj-pajak-baru`, `swdkllj-baru`, `swdkllj-masuk` |
| `b1.penerbitanStnk` | `B1` | Penerbitan STNK (Master Nominal) | `integer` | `generalCostComponents[penerbitanStnk]` / `adminStnk` | Rupiah | Service + Vehicle | `0` (Tahunan) / `100k`/`200k` | `admin-stnk` (`ADMIN_STNK`) |
| `b1.penerbitanTnkb` | `B1` | Penerbitan TNKB (Master Nominal) | `integer` | `generalCostComponents[penerbitanTnkb]` / `adminTnkb` | Rupiah | Service + Vehicle | `0` (Tahunan) / `60k`/`100k` | `admin-tnkb` (`ADMIN_TNKB`) |
| `b2.pkbDasar` | `B2` | PKB Pokok (Input Order) | `integer` | Input user `pkbDasar` | Rupiah | Order/Simulasi | `0` | Semua formula PKB, Denda PKB, OPSEN PKB |
| `b2.tahunTunggakan` | `B2` | Tahun Tunggakan PKB | `integer` | Kalender murni `(tanggalJatuhTempo PKB, tanggalEstimasi)` | Tahun | Order/Simulasi | `0` | `PKB_TERTUNGGAK*`, `DENDA_PKB_*`, `SWDKLLJ_TERTUNGGAK*`, `DENDA_SWDKLLJ_TERTUNGGAK*` |
| `b2.bulanTunggakan` | `B2` | Bulan Tunggakan PKB Efektif | `integer` | Kalender + offset layanan (`+5` Motor 1Th/5Th, `+1` Mutasi AS R2 / BBN Jabar R4, `+2` Mutasi LD R2) | Bulan | Order/Simulasi | `0` | `DENDA_PKB_PAJAK_BARU`, `PKB_TERTUNGGAK_BBN_MUTASI`, `DENDA_PKB_BBN_MUTASI`, `CETAK_SKP` |
| `b2.bulanKalender` | `B2` | Bulan Kalender Terlambat PKB | `integer` | Kalender murni tanpa offset layanan | Bulan | Order/Simulasi | `0` | Formula custom berbasis kalender murni |
| `b2.tahunMasaBerlakuStnk` | `B2` | Sisa Masa Berlaku STNK (Tahun) | `integer` | `computeStnkValidityMetrics(tanggalBerlakuStnk, tanggalEstimasi)` | Tahun | Order/Simulasi | `0` (jika kosong/expired) | Formula custom STNK |
| `b2.hariMasaBerlakuStnk` | `B2` | Sisa Masa Berlaku STNK (Hari) | `integer` | `computeStnkValidityMetrics(tanggalBerlakuStnk, tanggalEstimasi)` | Hari | Order/Simulasi | `0` | Formula custom STNK |
| `b2.njkbInput` | `B2` | NJKB Order / Referensi | `integer` | `resolveCanonicalNjkb` (input transaksi -> fallback legacy) | Rupiah | Order/Simulasi | `0` | `BBN_POKOK` (`njkb * 0.01 * statusBbnBerbayar`), `percentage_njkb` |
| `tj.biayaJasa` | `TJ` | Tarif Jasa Standar / Wilayah | `integer` | `service_pricing_configs` (Khusus / Wilayah -> Standar -> Template `biayaJasa`) | Rupiah | Service + Samsat + Vehicle | Baseline layanan | `JASA`, `PROSES_DAN_JASA_MUTASI` |
| `op.biayaOperasional` | `OP` | Biaya Operasional (Kurir) | `integer` | `resolveOperationalFee()` (mode Antar/Jemput pada `service_pricing_configs` tujuan) | Rupiah | Service + Samsat + Mode | `0` | `sim-antar-jemput` / line kurir Buat Order |
| `mutasi.*` (5 variabel) | `MUTASI` | Tarik Berkas / Mutasi Masuk / Proses BBN | `integer` | `allComponents` (`tarik-berkas`, `mutasi-masuk-bpkb`, `biaya-proses`) | Rupiah | Service + Samsat + Vehicle | `1.000.000` / `1.500.000` | Formula custom BBN/Mutasi |
| `comp.<componentId>` | `COMP` | Hasil Komponen Lain | `integer` | `evaluateSingleComponent()` + guard anti-siklus (`collectReverseComponentDependents`) | Rupiah | Template | `0` | Komponen turunan lain |

### 5.2 Catatan Khusus Variabel Audit (Bagian 2.C)

- **Jasa Raharja (`jr`)**: Saat ini berstatus komponen insidental manual (`id: "jr"`, `category: "ADMIN"`, hanya ada di beberapa template R4), **bukan** variabel terpisah — cukup direpresentasikan sebagai `estimation_component` (`manual`) bukan tabel khusus.
- **Biaya Proses & ACC ID (`cetak-skp`)**: Tetap menjadi komponen operasional/admin (`a2.biayaCetakSkp`), terpisah penuh dari `accIdRates` yang sudah dipensiunkan pada Fase 2C.
- **Antar & Jemput**: Dimodelkan pada tarif per-kombinasi `(service_id, samsat_id)` (`biaya_antar_saja`, `biaya_jemput_saja`, `biaya_antar_jemput`) dengan variabel formula `op.biayaOperasional`.
- **Variabel Keterlambatan PKB vs STNK**: Sudah terpisah independen (`tanggalJatuhTempo` -> `tahunTunggakan`/`bulanTunggakan`/`bulanKalender`; `tanggalBerlakuStnk` -> `tahunMasaBerlakuStnk`/`hariMasaBerlakuStnk`); di rekomendasi ERD cukup disimpan sebagai input field di `service_order_fields` & hasil terstruktur pada snapshot order, tanpa perlu tabel variabel SQL terpisah.

---

## 6. Daftar Komponen Estimasi & Dependensinya

| Component Key (`id`) | Kategori | Mekanisme / Rule Aktif | Dependensi Variabel / Master | R2 & R4? | Catatan Konsistensi Aktual |
|---|---|---|---|---|---|
| `pkb-tertunggak` | `PKB` | `PKB_TERTUNGGAK` / `_BBN_MUTASI` | `b2.pkbDasar`, `b2.tahunTunggakan`, `(Mutasi Motor: b2.bulanTunggakan, a1.*)` | Ya | Konsisten di semua layanan pajak/BBN/mutasi. |
| `pajak-baru` / `pkb-baru` | `PKB` | `PAJAK_BARU` / `PKB_BARU_BBN_MUTASI` | `b2.pkbDasar`, `(BBN/Mutasi: a1.faktorWilayahPkbBaru)` | Ya | ID berbeda antar Tahunan (`pajak-baru`) & BBN/Mutasi (`pkb-baru`), perlu canonical code/key. |
| `opsen-pkb` | `PKB` | `OPSEN_PKB` (customFormula / `a2.opsenPkbNominal` / Jabar `0.48`) | `b1.opsenPkb`, `a2.opsenPkbNominal`, `b2.pkbDasar`, `a1.faktorWilayahOpsenPkb` | Di OPDB `template-mutasi-as-r2` & `tahunan` tidak ada barisnya | Perlu diseragamkan antar R2/R4 & disatukan di tabel `estimation_components`. |
| `bbn` | `BBN` | `BBN_POKOK` (`njkb * 0.01 * statusBbnBerbayar`) / `b1.bbnkb` | `b2.njkbInput`, `a1.statusBbnBerbayar`, `b1.bbnkb` | Ya (BBN & Mutasi) | Konsisten pasca-Fase 2C (`ratePercentage` dihapus dari jalur simpan). |
| `opsen-bbnkb` | `BBN` / `PKB` | `OPSEN_BBNKB` (`customFormula` / `b1.opsenBbnkb`) | `b1.opsenBbnkb`, `b2.njkbInput` / `b2.pkbDasar` | Hanya di `defaultTemplates.ts`; belum ada di OPDB | Perlu sinkronisasi baris DB saat migrasi. |
| `denda-pkb-*` | `DENDA_PKB` | `DENDA_PKB_TERTUNGGAK` / `DENDA_PKB_PAJAK_BARU` / `DENDA_PKB_BBN_MUTASI` | `b2.pkbDasar`, `b2.tahunTunggakan`, `b2.bulanTunggakan`, `a1.koefisienDenda`, `a1.pembagiBulan`, `a1.statusProgramDenda` | Ya | Konsisten + pembulatan 1.000 per komponen. |
| `swdkllj-*` | `SWDKLLJ` | `SWDKLLJ_TERTUNGGAK*` & `SWDKLLJ_PAJAK_BARU` | `a2.swdklljPokok` / `b1.swdkllj`, `b2.tahunTunggakan` | Ya | Konsisten (Tahunan 35k/143k; BBN/Mutasi 97k/205k). |
| `denda-swdkllj-*` | `DENDA_SWDKLLJ` | `DENDA_SWDKLLJ_TERTUNGGAK*` & `_PAJAK_BARU` | `a2.dendaSwdklljPokok`, `b2.tahunTunggakan`, `a1.statusTerlambatBulan` | Ya | Konsisten; dipisahkan dari `denda-pkb` dan dikecualikan dari `dendaSwdkllj` di InvoiceA5 saat nonaktif. |
| `admin-stnk` | `ADMIN` | `ADMIN_STNK` (`a2.adminStnk` / `b1.penerbitanStnk`) | `a2.adminStnk` (`0` Tahunan; `100k/200k` 5Th/BBN/Mutasi) | Ya | **Telah diperbaiki Fase 2E Final Review** agar variabel `a2.adminStnk` & `b1.penerbitanStnk` selalu tersedia & resolved. |
| `admin-tnkb` | `ADMIN` | `ADMIN_TNKB` (`a2.adminTnkb` / `b1.penerbitanTnkb`) | `a2.adminTnkb` (`0` Tahunan; `60k/100k` 5Th/BBN/Mutasi) | Ya | **Telah diperbaiki Fase 2E Final Review** agar variabel `a2.adminTnkb` & `b1.penerbitanTnkb` selalu tersedia & resolved. |
| `cetak-skp` | `ADMIN` | `CETAK_SKP` (Proses & ACC ID saat ada keterlambatan) | `a2.biayaCetakSkp`, `a1.statusTerlambatTotal` | Tahunan & 5 Tahunan | OPDB memiliki drift nominal (`350000` di root vs `50000/100000` di `components[]`). |
| `jasa` / `proses-dan-jasa` | `JASA` | `JASA` / `PROSES_DAN_JASA_MUTASI` | `tj.biayaJasa` (`service_pricing_configs`) | Ya | Override wilayah & `Tarif Khusus` mengalahkan baseline template. |
| `tarik-berkas`, `mutasi-masuk-bpkb`, `biaya-proses` | `PROSES` | Fixed default / override formula | `mutasi.*`, `defaultValue` | Ya (BBN & Mutasi) | Perlu kejelasan batas bisnis vs item detail di Tab D/E (`samsat_pricing`). |
| Insidental (`etle`, `pnbp-nopil`, `req-nopol-*`, `stnk-hilang`, `buang-nopol`, `buka-blokir`, `kir`, `jr`, `by-proses-5-tahunan`, `pemekaran-wilayah`) | `INSIDENTAL` / `ADMIN` | Manual per order (`defaultValue: 0`) | Manual input Buat Order (tidak ada di Tab B/Simulasi) | **Asimetris R2 vs R4 di OPDB** | ID tidak seragam (`pnbp-nopil` vs `req-nopol-ganjil-acak`); belum terhubung ke `service_order_fields`. |

---

## 7. Evaluasi Alternatif Desain ERD

| Kriteria | Desain A: Normalized JSON (Perbaikan JSON Dalam Kolom Existing) | Desain B: Hybrid Relational Core + Typed JSON AST (**DIREKOMENDASIKAN**) | Desain C: Full Pure Relational (Termasuk Expression Tree SQL) |
|---|---|---|---|
| **Normalisasi** | Rendah–Sedang: `service_order_fields` & komponen tetap terbenam di blob JSON R2/R4. | **Tinggi & Proporsional**: entitas layanan, field order (per service), komponen estimasi, aturan per-kendaraan, tarif standar, tarif Samsat, dan override mutasi dinormalkan dengan FK. Formula AST tetap terstruktur dalam 1 kolom JSON tervalidasi. | Sangat Tinggi: memecah operator & operand formula ke tabel `formula_nodes` / `formula_steps`. |
| **Konsistensi Data** | Masih rentan drift R2 vs R4 untuk Tab B dan antara `service_id` vs slug. | **Kuat**: PK/FK `services.id` + `samsat_offices.id`, unique constraint `(service_id, field_key)` menghilangkan duplikasi Tab B R2/R4 & triple-key. | Kuat secara skema, tetapi rawan *partial step write* tanpa locking ketat. |
| **Queryability (SQL)** | Buruk: butuh `JSON.parse()` di aplikasi untuk cek komponen aktif atau field form. | **Sangat Baik**: query field aktif Tab B, komponen aktif Tab C, dan matriks tarif R2/R4 cukup dengan SQL `SELECT` standar. | Kompleks: merekonstruksi 1 formula butuh multi-join rekursif/ordered rows. |
| **Kemudahan Pengembangan** | Mudah di awal, makin berat di Fase 3+. | **Optimal**: menyederhanakan `BiayaLayanan.tsx`, `BuatOrder.tsx`, `publicPricingEstimator.ts`, dan validator; AST `ComponentFormulaSpec` tetap cocok 1:1 dengan TypeScript. | Berat: perubahan UI Formula Editor dan validator butuh ORM/graph loader berat di Node SQLite. |
| **Backward Compatibility** | Tinggi. | **Tinggi**: dapat di-backfill idempoten ke tabel baru sambil mempertahankan reader kompatibilitas selama masa transisi & menjaga snapshot order lama utuh 100%. | Sedang–Rendah: butuh konverter bi-direksional rumit untuk UI Formula Editor. |
| **Kompleksitas & Risiko Migrasi** | Rendah. | **Terukur & Rendah Risiko**: migrasi aditif (create new tables + idempotent backfill from `services`, `estimation_templates`, `service_pricing_configs`) tanpa menyentuh baris historis `orders`/`finance_invoices`. | Tinggi: risiko bug parsing ekspresi AST pada migrasi data dan penulisan UI. |

### Keputusan Rekomendasi: **Desain B (Hybrid Relational Core + Typed JSON AST)**
**Alasan Teknis & Bisnis:**
1. Memisahkan **apa yang bersifat relasional** (layanan, field input order Tab B per layanan, master komponen Tab C, konfigurasi nilai R2/R4 Tab A, tarif jasa standar/khusus per Samsat, tarif operasional Asal/Tujuan Mutasi) ke tabel SQLite ber-FK ketat.
2. Mempertahankan **Formula AST (`ComponentFormulaSpec`)** sebagai kolom `formula_spec_json` bertipe tervalidasi pada `service_component_vehicle_rules`, karena formula aritmatika berurutan (*primary + steps*) adalah struktur pohon/array yang tidak perlu di-JOIN di SQL, dan sudah teruji ketat di `formulaBuilder.ts`.
3. Menjaga **historical immutability**: order/invoice lama membaca snapshot historis (`orders.data_json` / `order_estimation_snapshots`) dan tidak pernah dihitung ulang ketika master berubah.

---

## 8. Rekomendasi Model Data Baru (Diagram ERD Konseptual)

```mermaid
erDiagram
    services ||--o{ service_order_fields : "has form fields (Tab B)"
    services ||--o{ estimation_components : "owns components (Tab C)"
    services ||--o| service_standard_fees : "default R2/R4 & ops (Tarif Standar)"
    services ||--o{ service_samsat_fees : "regional tarif & jasa per Samsat"
    services ||--o{ estimation_rule_profiles : "koef denda & pembulatan per vehicle"

    estimation_components ||--o{ component_vehicle_rules : "R2 vs R4 nominal/mode/AST (Tab A+C)"
    estimation_components ||--o{ service_order_fields : "optional link (linked_component_id)"

    samsat_offices ||--o{ service_samsat_fees : "samsat_id"
    samsat_offices ||--o{ samsat_operational_tariffs : "samsat_id (NULL for NATIONAL)"
    wilayah_administratif ||--o{ samsat_offices : "kode_kabupaten_kota"
    services ||--o{ service_mutasi_components : "service_id (linked pricing_item_id in samsat_operational_tariffs)"

    orders }o--|| services : "service_id"
    orders }o--|| samsat_offices : "samsat_asal_id"
    orders }o--o| samsat_offices : "samsat_tujuan_id"
    orders ||--o| order_estimation_snapshots : "immutable calculation snapshot"
    orders ||--o{ order_cost_items : "immutable normalized line items"
    orders ||--|| finance_invoices : "order_no (UNIQUE)"
```

---

## 9. Rekomendasi Tabel, Kolom, Constraint & Cardinality

### 9.1 Tabel Konfigurasi Layanan, Input Form, Komponen & Pricing

#### A. `service_order_fields` (Menormalisasi Tab B `Input Buat Order` menjadi 1 konfigurasi per `service_id`)
| Kolom | Tipe | Constraint / Default | Keterangan |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | `${service_id}:${field_key}` |
| `service_id` | `TEXT` | `NOT NULL, FK -> services(id) ON DELETE CASCADE` | Identitas layanan kanonis (`svc-*`). |
| `field_key` | `TEXT` | `NOT NULL` | `samsatAsal`, `samsatTujuan`, `bbnkb`, `opsenBbnkb`, `pkb`, `opsenPkb`, `swdkllj`, `penerbitanStnk`, `penerbitanTnkb`, `pkbBerlakuSd`, `masaBerlakuStnk`, `tarifJasa`, `antarSaja`, `jemputSaja`, `antarJemput`, `njkb`, `freeBbn`. |
| `field_group` | `TEXT` | `NOT NULL CHECK(field_group IN ('LOCATION','GENERAL_TAX','DATE_VALIDITY','SERVICE_FEE','CONTEXT'))` | Pengelompokan UI Tab B & Simulasi. |
| `label` | `TEXT` | `NOT NULL` | Label form Indonesia. |
| `input_type` | `TEXT` | `NOT NULL CHECK(input_type IN ('samsat_select','currency','date','select','toggle','readonly'))` | Tipe kontrol UI. |
| `is_visible_in_form` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK(is_visible_in_form IN (0,1))` | Menggantikan `showInForm` & `serviceFeeInputSettings.*`. |
| `is_required` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK(is_required IN (0,1))` | Aturan wajib isi order. |
| `value_source_mode` | `TEXT` | `NOT NULL CHECK(value_source_mode IN ('database_samsat','manual','master_nominal','template_rule','fixed'))` | Sumber nilai tunggal. |
| `data_source_ref` | `TEXT` | `NULL` | Mis. `samsat_offices` / `service_samsat_fees`. |
| `linked_component_id` | `TEXT` | `NULL, FK -> estimation_components(id) ON DELETE SET NULL` | Hubungan langsung field Tab B ke komponen Tab C. |
| `default_value_json` | `TEXT` | `NULL` | Nilai default non-nominal (opsional). |
| `validation_rules_json` | `TEXT` | `NULL` | Aturan min/max/format tanggal. |
| `vehicle_scope` | `TEXT` | `NOT NULL DEFAULT 'ALL' CHECK(vehicle_scope IN ('ALL','Motor','Mobil'))` | Cakupan kendaraan. |
| `sort_order` | `INTEGER` | `NOT NULL DEFAULT 0` | Urutan render Tab B & Simulasi. |
| `updated_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` | Audit timestamp. |

- **Unique Index:** `UNIQUE(service_id, field_key)`
- **Cardinality:** `services` `1` : `N` `service_order_fields`.

#### B. `estimation_rule_profiles` (Menormalisasi Tab A1, A2, A4 & Pembulatan per `service_id + vehicle_type`)
| Kolom | Tipe | Constraint | Keterangan |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | `${service_id}:${vehicle_type}` |
| `service_id` | `TEXT` | `NOT NULL, FK -> services(id) ON DELETE CASCADE` | FK resmi ke `services`. |
| `vehicle_type` | `TEXT` | `NOT NULL CHECK(vehicle_type IN ('Mobil','Motor'))` | R4 / R2. |
| `koefisien_denda` | `REAL` | `NOT NULL DEFAULT 0.48 CHECK(koefisien_denda >= 0)` | Tab A1 (`a1.koefisienDenda`). |
| `pembagi_bulan` | `INTEGER` | `NOT NULL DEFAULT 12 CHECK(pembagi_bulan > 0)` | Tab A1 (`a1.pembagiBulan`). |
| `denda_swdkllj_pokok` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK(denda_swdkllj_pokok >= 0)` | Tab A2 (`a2.dendaSwdklljPokok`). |
| `kelipatan_pembulatan` | `INTEGER` | `NOT NULL DEFAULT 1000 CHECK(kelipatan_pembulatan IN (1,10,100,1000,10000,100000))` | Tab A4 (`a3.kelipatanPembulatan`). |
| `legacy_template_id` | `TEXT` | `NULL UNIQUE` | Mapping ke `estimation_templates.id` selama masa transisi. |
| `updated_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` | Timestamp. |

- **Unique Index:** `UNIQUE(service_id, vehicle_type)`
- **Cardinality:** `services` `1` : `2` `estimation_rule_profiles` (`Mobil` & `Motor`).

#### C. `estimation_components` (Menormalisasi Identitas Komponen Tab C per Layanan — Hilangkan Duplikasi Nama/Kategori R2 vs R4)
| Kolom | Tipe | Constraint | Keterangan |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | `${service_id}:${component_code}` |
| `service_id` | `TEXT` | `NOT NULL, FK -> services(id) ON DELETE CASCADE` | Layanan pemilik. |
| `component_code` | `TEXT` | `NOT NULL` | Key kanonis mis. `pkb-tertunggak`, `opsen-pkb`, `admin-stnk`, `cetak-skp`, `bbn`. |
| `display_code` | `TEXT` | `NOT NULL` | Kode label `PKB-01`, `ADM-01`, dll. |
| `name` | `TEXT` | `NOT NULL` | Nama tampilan di Tab C, Simulasi, Breakdown, Invoice. |
| `category` | `TEXT` | `NOT NULL CHECK(category IN ('PKB','DENDA_PKB','SWDKLLJ','DENDA_SWDKLLJ','ADMIN','JASA','INSIDENTAL','PROSES','BBN'))` | Kategori kanonis. |
| `component_kind` | `TEXT` | `NOT NULL CHECK(component_kind IN ('FORMULA','FIXED_MASTER','MANUAL_ORDER','SERVICE_FEE'))` | Jenis komponen. |
| `general_var_key` | `TEXT` | `NULL CHECK(general_var_key IN ('bbnkb','opsenBbnkb','pkb','opsenPkb','swdkllj','penerbitanStnk','penerbitanTnkb'))` | Penghubung ke 7 variabel general Tab A3/B. |
| `rule_id` | `TEXT` | `NULL` | Handler built-in (`ADMIN_STNK`, `DENDA_PKB_PAJAK_BARU`, dll.). |
| `vehicle_scope` | `TEXT` | `NOT NULL DEFAULT 'ALL' CHECK(vehicle_scope IN ('ALL','Motor','Mobil'))` | Berlaku untuk semua / R2 saja / R4 saja. |
| `is_active` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK(is_active IN (0,1))` | Status "Gunakan di Estimasi" Tab C. |
| `show_in_breakdown` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK(show_in_breakdown IN (0,1))` | Visibilitas rincian biaya & publik. |
| `include_in_total` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK(include_in_total IN (0,1))` | Masuk grand total atau di luar total. |
| `display_order` | `INTEGER` | `NOT NULL DEFAULT 0` | Urutan komponen. |
| `description` | `TEXT` | `NULL` | Deskripsi komponen bersih (sanitized). |
| `updated_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` | Audit update. |

- **Unique Index:** `UNIQUE(service_id, component_code)`
- **Cardinality:** `services` `1` : `N` `estimation_components`.

#### D. `component_vehicle_rules` (Nilai Master Nominal R2/R4 + Formula AST Kanonis)
| Kolom | Tipe | Constraint | Keterangan |
|---|---|---|---|
| `id` | `TEXT` | `PRIMARY KEY` | `${component_id}:${vehicle_type}` |
| `component_id` | `TEXT` | `NOT NULL, FK -> estimation_components(id) ON DELETE CASCADE` | Komponen induk. |
| `vehicle_type` | `TEXT` | `NOT NULL CHECK(vehicle_type IN ('Mobil','Motor'))` | R4 / R2. |
| `value_source_mode` | `TEXT` | `NOT NULL CHECK(value_source_mode IN ('manual','fixed','template_rule'))` | Mode kanonis pasca-Fase 2C (`percentage_*` pensiun pada write baru). |
| `master_nominal` | `INTEGER` | `NOT NULL DEFAULT 0 CHECK(master_nominal >= 0)` | **Satu-satunya** tempat penyimpanan nominal master (menggantikan `adminStnk` vs `defaultValue` vs `swdklljPokok` terpisah). |
| `formula_spec_json` | `TEXT` | `NULL` | AST `ComponentFormulaSpec` tervalidasi (`{ primary, steps, roundToRp1000 }`). |
| `updated_at` | `TEXT` | `NOT NULL DEFAULT (datetime('now'))` | Audit update. |

- **Unique Index:** `UNIQUE(component_id, vehicle_type)`
- **Cardinality:** `estimation_components` `1` : `1..2` `component_vehicle_rules`.

#### E. `service_standard_fees` & `service_samsat_fees` (Memisahkan Tarif Standar Nasional dari Override Samsat Tanpa Pseudo-ID `__STANDARD__`)
- `service_standard_fees`: `service_id PK FK -> services(id)`, `biaya_jasa_r2`, `biaya_jasa_r4`, `jasa_r2_enabled`, `jasa_r4_enabled`, `biaya_antar_saja`, `biaya_jemput_saja`, `biaya_antar_jemput`, `antar_jemput_enabled`, `updated_at`.
- `service_samsat_fees`: `id PK`, `service_id NOT NULL FK -> services(id)`, `samsat_id NOT NULL FK -> samsat_offices(id)`, `tarif_status` (`'Standar'|'Khusus'`), `biaya_jasa_r2`, `biaya_jasa_r4`, `jasa_r2_enabled`, `jasa_r4_enabled`, `biaya_khusus_r2`, `biaya_khusus_r4`, `khusus_r2_enabled`, `khusus_r4_enabled`, `biaya_antar_saja`, `biaya_jemput_saja`, `biaya_antar_jemput`, `antar_jemput_enabled`, `antar_jemput_includes_in_total`, `biaya_lainnya_json`, `updated_at`; dengan **`UNIQUE(service_id, samsat_id)`**.
- `service_mutasi_components`: memindahkan `selectedComponents` / `selectedComponentsR2` / `includesInTotal` keluar dari blob `service_pricing_configs.data_json` menjadi tabel relasional (`service_id`, `pricing_item_id` merujuk item kanonis pada `samsat_operational_tariffs`, `is_active_r2`, `is_active_r4`, `include_in_total`, `UNIQUE(service_id, pricing_item_id)`).
- Konsolidasi `samsat_operational_tariffs` (Single Canonical Source — menggantikan `samsat_pricing`): Menyimpan baris `tariff_scope IN ('NATIONAL','REGIONAL')`, `samsat_id NULL` (`NATIONAL`) atau `FK -> samsat_offices(id) ON DELETE RESTRICT` (`REGIONAL`) yang dijamin oleh constraint `CHECK((tariff_scope = 'NATIONAL' AND samsat_id IS NULL) OR (tariff_scope = 'REGIONAL' AND samsat_id IS NOT NULL))` tanpa pseudo-ID Samsat, ditambah dua partial unique index (`WHERE tariff_scope = 'NATIONAL'` dan `WHERE tariff_scope = 'REGIONAL'`), kolom katalog (`pricing_item_id`, `item_code`, `item_name`, `category`, `jurisdiction_role`, `description`, `sort_order`), serta `nominal INTEGER DEFAULT NULL CHECK(nominal IS NULL OR nominal >= 0)` agar nominal R2 yang belum dikonfigurasi tidak disalin paksa dari R4 (lihat detail & strategi pelepasan FK `samsat_pricing` pada Bagian 15.2). **Tidak ada tabel master Samsat baru** — tetap merujuk `samsat_offices(id)`.

### 9.2 Snapshot Historis Order & Invoice (Immutable)

#### F. `order_estimation_snapshots` & `order_cost_items` (Menormalisasi Breakdown Order Tanpa Mengubah Order Lama)
- `order_estimation_snapshots`:
  - `order_no TEXT PRIMARY KEY FK -> orders(order_no) ON DELETE CASCADE`
  - `service_id TEXT NOT NULL FK -> services(id)`
  - `vehicle_type TEXT NOT NULL`
  - `samsat_asal_id TEXT FK -> samsat_offices(id)` & `samsat_asal_name TEXT NOT NULL`
  - `samsat_tujuan_id TEXT FK -> samsat_offices(id)` & `samsat_tujuan_name TEXT`
  - `input_payload_json TEXT NOT NULL` (menyimpan exact `pkbDasar`, `njkb`, `tanggalJatuhTempo PKB`, `tanggalBerlakuStnk`, `tanggalEstimasi`, `programSamsat`, `freeBbn`, `metodeLayanan`, `manualOverrides`)
  - `rounding_multiple INTEGER NOT NULL`
  - `raw_tax_samsat_total INTEGER NOT NULL`
  - `service_fee_total INTEGER NOT NULL`
  - `operational_fee_total INTEGER NOT NULL`
  - `other_fee_total INTEGER NOT NULL`
  - `raw_grand_total INTEGER NOT NULL` (sebelum pembulatan)
  - `rounding_delta INTEGER NOT NULL`
  - `grand_total INTEGER NOT NULL` (sesudah pembulatan)
  - `config_revision_ref TEXT` (mis. hash JSON aturan saat order dibuat)
  - `created_at TEXT NOT NULL`
- `order_cost_items`:
  - `id TEXT PRIMARY KEY`, `order_no NOT NULL FK -> orders(order_no) ON DELETE CASCADE`, `component_code NOT NULL`, `component_name NOT NULL`, `category NOT NULL`, `source_layer NOT NULL` (`ENGINE|GENERAL|MUTASI|JASA|OPERASIONAL|BIAYA_LAINNYA|ROUNDING`), `estimated_amount INTEGER NOT NULL`, `actual_amount INTEGER`, `includes_in_total INTEGER NOT NULL`, `show_in_breakdown INTEGER NOT NULL`, `formula_snapshot_json TEXT`, `display_order INTEGER NOT NULL`.
- Catatan Finance: Pastikan constraint `UNIQUE(order_no)` pada `finance_invoices` diterapkan pada fase konsolidasi DB aman agar 1 order tepat memiliki 1 invoice kanonis (saat ini baru index non-unique `idx_invoices_order`).

---

## 10. Matriks Relasi

| Entitas Induk | Entitas Anak | Cardinality | Foreign Key | On Delete |
|---|---|---|---|---|
| `services` | `service_order_fields` | `1 : N` | `service_id -> services(id)` | `CASCADE` |
| `services` | `estimation_rule_profiles` | `1 : 2` | `service_id -> services(id)` | `CASCADE` |
| `services` | `estimation_components` | `1 : N` | `service_id -> services(id)` | `CASCADE` |
| `estimation_components` | `component_vehicle_rules` | `1 : 1..2` | `component_id -> estimation_components(id)` | `CASCADE` |
| `estimation_components` | `service_order_fields` | `1 : N` (opsional) | `linked_component_id -> estimation_components(id)` | `SET NULL` |
| `services` | `service_standard_fees` | `1 : 1` | `service_id -> services(id)` | `CASCADE` |
| `services` | `service_samsat_fees` | `1 : N` | `service_id -> services(id)` | `CASCADE` |
| `samsat_offices` | `service_samsat_fees` | `1 : N` | `samsat_id -> samsat_offices(id)` | `RESTRICT` |
| `samsat_offices` | `samsat_operational_tariffs` | `1 : N` (nullable untuk `NATIONAL`) | `samsat_id -> samsat_offices(id)` | `RESTRICT` |
| `services` | `service_mutasi_components` | `1 : N` | `service_id -> services(id)` | `CASCADE` |
| `samsat_operational_tariffs` (`NATIONAL`) | `service_mutasi_components` | `1 : N` (logis via `pricing_item_id`) | Lookup tervalidasi repository per `pricing_item_id` | `RESTRICT` |
| `orders` | `order_estimation_snapshots` | `1 : 1` | `order_no -> orders(order_no)` | `CASCADE` |
| `orders` | `order_cost_items` | `1 : N` | `order_no -> orders(order_no)` | `CASCADE` |

---

## 11. Matriks Legacy-to-Canonical Mapping & Migrasi Data

| Sumber Lama (`OPDB Existing`) | Target Kanonis Baru | Aturan Transformasi |
|---|---|---|
| `estimation_templates(id).service_type` | `services.id` (`svc-*`) | Petakan via `serviceRegistry` (`Tahunan -> svc-perp-1th`, `5 Tahunan -> svc-perp-5th`, `Balik Nama -> svc-balik-nama`, `Mutasi Antar Samsat -> svc-mut-asal`, `Mutasi Luar Daerah -> svc-mut-antar`). |
| `estimation_templates.koefisien_denda`, `pembagiBulan`, `dendaSwdklljPokok`, `kelipatanPembulatan` | `estimation_rule_profiles` | 1 baris per `(service_id, vehicle_type)`. Default `pembagi_bulan = 12`, `kelipatan_pembulatan = 1000` jika `null`. |
| `estimation_templates.serviceFeeInputSettings` + `generalCostComponents[*].showInForm` + `TAB_B_*` | `service_order_fields` | Gabung R4 & R2 per `service_id` (bila salah satu `false`, evaluasi aturan bisnis sebelum migrasi; default `show = 1`). Tambahkan `njkb` & `freeBbn` untuk BBN/Mutasi. |
| `estimation_templates.components[]` + `generalCostComponents[]` | `estimation_components` + `component_vehicle_rules` | `components[]` menjadi identitas `estimation_components` (`is_active`, `show_in_breakdown`, `include_in_total`, `category`). Nilai R2 & R4 (`master_nominal`, `value_source_mode`, `formula_spec_json`) masuk ke `component_vehicle_rules`; **scalar root `biayaCetakSkp` (Rp 350.000) dihapus** sehingga `cetak-skp` menjadi single source, serta seluruh komponen insidental disamakan antara R2 dan R4 (lihat Bagian 15.1 & 15.3). |
| `service_pricing_configs` (`samsat_id = '__STANDARD__'`) | `service_standard_fees` | Pindahkan baris standar keluar dari tabel regional per-Samsat; resolve `service_id` slug -> `services.id`. |
| `service_pricing_configs` (`samsat_id != '__STANDARD__'`) | `service_samsat_fees` + `service_mutasi_components` | Normalisasi `service_id` slug -> `services.id` (`svc-*`), validasi `samsat_id` exist di `samsat_offices`. Checklist mutasi `selectedComponents*` ke `service_mutasi_components`. |
| `orders.data_json.costSnapshot` & `costBreakdown` (order existing) | `order_estimation_snapshots` & `order_cost_items` (backfill **read-only copy**, `orders.data_json` TIDAK dimodifikasi) | Ekstrak item existing ke row relasional hanya untuk analitik/audit; API baca order historis tetap menghormati nilai historis `orders.total_biaya` & `data_json` jika snapshot baru belum ada. |
| `biaya_layanan`, `aturan_estimasi`, `harga_dasar_samsat` | Tetap dipertahankan sebagai tabel arsip read-only pada fase awal | Tidak ada `DROP TABLE` sampai seluruh script/test legacy diverifikasi tidak membaca lagi. |

---

## 12. Contoh Alur Operasional pada Model Baru

### 12.1 Alur Penyimpanan Konfigurasi (Biaya Layanan Tab B & Tab C)
1. Admin mengubah visibilitas `Samsat Asal` di **Tab B** -> `PUT /api/services/:serviceId/order-fields` cukup menulis **1 baris** di `service_order_fields` (`service_id = 'svc-perp-1th', field_key = 'samsatAsal', is_visible_in_form = 0`). Tidak lagi perlu menulis ulang dua JSON blob `template-pajak-tahunan-r2` & `r4`.
2. Admin mengubah formula komponen `opsen-pkb` di **Tab C Formula Editor** -> `PUT /api/services/:serviceId/components/opsen-pkb` memperbarui `estimation_components` (`is_active`, `show_in_breakdown`, `include_in_total`) dan `component_vehicle_rules` (`formula_spec_json`, `value_source_mode = 'template_rule'`).

### 12.2 Alur Perhitungan Estimasi (Simulasi, Live Preview, Buat Order, Public API)
1. Input diterima dengan `(serviceId, vehicleType, samsatAsalId, samsatTujuanId, pkbDasar, njkb, pkbBerlakuSd, masaBerlakuStnk, metodeLayanan, manualOverrides)`.
2. Sistem memuat secara deterministik:
   - Field & visibilitas Tab B dari `service_order_fields WHERE service_id = ?`.
   - Parameter denda & pembulatan dari `estimation_rule_profiles WHERE service_id = ? AND vehicle_type = ?`.
   - Komponen aktif + rule kendaraan dari `estimation_components JOIN component_vehicle_rules WHERE is_active = 1`.
   - Tarif jasa & kurir dari `service_samsat_fees` (fallback ke `service_standard_fees`).
   - Komponen mutasi aktif dari `service_mutasi_components` + override `samsat_operational_tariffs` (Asal untuk `Mutasi Keluar`, Tujuan untuk `Mutasi Masuk`).
3. Seluruh channel memanggil satu pure orchestrator (`unifiedEstimator`) untuk menghasilkan breakdown, hidden items (`show_in_breakdown = 0` & `include_in_total = 1`), subtotal sebelum pembulatan, `rounding_delta`, dan `grand_total`.

### 12.3 Contoh Historical Order Snapshot (JSON + Relasional)
```json
{
  "order_no": "ORD-1226-014",
  "service_id": "svc-mut-antar",
  "vehicle_type": "Mobil",
  "samsat_asal": { "id": "samsat-jakarta-timur", "name": "Jakarta Timur" },
  "samsat_tujuan": { "id": "samsat-bekasi", "name": "Bekasi" },
  "input_payload": {
    "pkbDasar": 2400000,
    "njkb": 180000000,
    "pkbBerlakuSd": "2025-05-01",
    "masaBerlakuStnk": "2027-05-01",
    "tanggalEstimasi": "2026-12-01",
    "programSamsat": "NORMAL",
    "freeBbn": false,
    "metodeLayanan": "Antar & Jemput"
  },
  "totals": {
    "raw_tax_samsat_total": 5815200,
    "service_fee_total": 1500000,
    "operational_fee_total": 50000,
    "other_fee_total": 0,
    "raw_grand_total": 7365200,
    "rounding_multiple": 1000,
    "rounding_delta": 800,
    "grand_total": 7366000
  }
}
```

---

## 13. Dampak Terhadap Seluruh Consumer, Risiko Migrasi & Strategi Rollback

### 13.1 Peta Consumer yang Terdampak
- **Backend Repositories & Services**: `dbEstimationRepository.ts`, `dbPricingRepository.ts`, `dbSamsatTariffRepository.ts`, `dbServiceRepository.ts`, `estimationService.ts`, `pricingService.ts`, `orderService.ts`.
- **Validators & Calculators**: `estimationValidator.ts`, `publicPricingEstimator.ts`, `samsatComponentSync.ts`, `canonicalInvoiceCalculator.ts`.
- **Frontend Stores & Views**: `estimationStore.ts`, `pricingStore.ts`, `BiayaLayanan.tsx`, `WorkspaceCategoryPanels.tsx`, `WorkspaceSimulationPanel.tsx`, `FormulaEditorModal.tsx`, `BuatOrder.tsx`, `OrderTracking.tsx`, `DetailOrderPrintDialog.tsx`, `InvoiceA5Dialog.tsx`, `MessengerSamsatView.tsx`.
- **Fixture & Reset Scripts**: `stagingSyntheticDataset.ts`, `seed.ts`, `transactionResetService.ts`.

### 13.2 Strategi Backward Compatibility, Risiko & Rollback
1. **Expand–Migrate–Verify–Contract (Zero-Downtime / Zero Data Loss)**:
   - **Expand**: Buat tabel baru (`service_order_fields`, `estimation_rule_profiles`, `estimation_components`, `component_vehicle_rules`, `service_standard_fees`, `service_samsat_fees`, `service_mutasi_components`, `order_estimation_snapshots`, `order_cost_items`) tanpa menghapus atau mengubah kolom legacy.
   - **Dual-Read Fallback**: Jika baris pada tabel baru belum tersedia (mis. test fixture minimal), reader membaca `estimation_templates` / `service_pricing_configs`.
   - **Dual-Write / Parity Gate**: Selama masa transisi, API write memperbarui struktur relasional baru sekaligus menyinkronkan proyeksi read-model bila diperlukan, dengan test paritas wajib 100% pada ke-10 template OPDB.
   - **Contract**: Pensiunkan write ke JSON monolitik `estimation_templates` hanya setelah 100% consumer & test terverifikasi memakai tabel relasional baru.
2. **Risiko Migrasi & Mitigasi**:
   - *Risiko 1 (Ketidakcocokan nominal OPDB saat ini — mis. `cetak-skp` `350000` vs `50000`, `adminStnk` `undefined` vs `200000`)*: Jalankan dry-run reconciliation report sebelum backfill agar owner bisnis menyetujui nilai kanonis tiap layanan.
   - *Risiko 2 (Order historis berubah saat order dibuka ulang)*: Blokir mutasi pada `orders.total_biaya` & `data_json` existing; snapshot historis dibaca dari salinan saat order dibuat.
   - *Rollback Plan*: Karena fase Expand bersifat aditif (hanya menambah tabel baru & backup otomatis OPDB pra-migrasi), rollback cukup mengembalikan flag feature toggle ke reader existing (`estimation_templates` + `service_pricing_configs`) atau restore snapshot backup pra-migrasi.

---

## 14. Prioritas Implementasi (Roadmap Pasca-Persetujuan User)

1. **Prioritas 1 (Eksekusi Keputusan Bisnis yang Sudah Ditetapkan + Rekonsiliasi Final)**: Hapus scalar root `biayaCetakSkp` (Rp 350.000) ke single source komponen `cetak-skp`; selesaikan keputusan minor `opsen-pkb` / `opsen-bbnkb` / kebijakan pembulatan/OPSEN/freeBbn Public API.
2. **Prioritas 2 (DDL Aditif & Konsolidasi `samsat_operational_tariffs` + Backfill Idempoten)**: Tambah `service_order_fields`, `estimation_rule_profiles`, `estimation_components`, `component_vehicle_rules`, `service_standard_fees`, `service_samsat_fees`, `service_mutasi_components`, perluas `samsat_operational_tariffs` sebagai SSOT tarif operasional (scope `NATIONAL` + `REGIONAL`), samakan komponen insidental R2 & R4, lalu jalankan backfill & parity checker tanpa menyentuh `orders` historis.
3. **Prioritas 3 (Repository Single-Writer & API Adapter)**: Arahkan `estimationService`, `pricingService`, `dbSamsatTariffRepository`, `publicPricingEstimator`, dan store frontend ke tabel kanonis baru.
4. **Prioritas 4 (Immutable `order_estimation_snapshots` & `order_cost_items`)**: Simpan snapshot versi baru saat order baru dibuat / dikoreksi biaya.
5. **Prioritas 5 (Cleanup Legacy)**: Hapus `samsat_pricing` (setelah seluruh 32 item dimigrasikan ke `samsat_operational_tariffs` scope `NATIONAL` & seluruh consumer beralih), serta arsipkan/pensiunkan `biaya_layanan`, `aturan_estimasi`, `harga_dasar_samsat`, dan JSON blob redundant.

---

## 15. Addendum Validasi, Audit Forensik & Konsolidasi Data Wajib (Revisi Final Desain)

Bagian ini menyelaraskan seluruh temuan forensik OPDB, klarifikasi identitas bisnis, batasan scope penyeragaman R2/R4, serta rancangan DDL & matriks final sebelum tahap implementasi migrasi dieksekusi (**masih tahap desain & validasi — belum ada perubahan kode, schema, DDL, atau database aktual**).

---

### 15.1 Pensiun `biayaCetakSkp` & Bukti Forensik Pemisahan Identitas Bisnis (`ORD-1126-001`)

#### A. Keputusan Arsitektur
1. Scalar root `biayaCetakSkp` (`350.000` pada OPDB `template-pajak-tahunan-r2/r4`, `50.000`/`100.000` pada `template-pajak-5-tahun-r2/r4`, `0` pada BBN & Mutasi) **resmi dipensiunkan**.
2. Pada tahap implementasi nanti, seluruh runtime reader/writer scalar root `biayaCetakSkp` dibersihkan hingga hilang dual source.
3. Komponen `cetak-skp` menjadi **single canonical source** untuk biaya proses keterlambatan tersebut pada layanan yang menggunakannya (`Tahunan` dan `5 Tahunan`).
4. Seluruh **historical order & invoice snapshots** (termasuk `ORD-1126-001` & `INV-1126-001`) **wajib dipertahankan utuh tanpa perubahan**.

#### B. Bukti Forensik `ORD-1126-001` — Pemisahan Identitas `Proses dan ACC ID` vs `Cetak SKP`
Audit read-only terhadap snapshot `orders` baris `ORD-1126-001` (`Perpanjangan 1 Tahun` — `Motor`, `total_biaya = Rp 878.000`, `biayaSamsat = Rp 678.000`, `biayaJasa = Rp 200.000`, invoice `INV-1126-001`) membuktikan bahwa **dua item yang sering dianggap sama muncul berdampingan sebagai dua item berbeda di dalam satu order yang sama**:

| Field Snapshot di `ORD-1126-001.data_json` | Item #1: `cetak-skp` | Item #2: `mutasi-cetak-skp` |
|---|---|---|
| `itemId` / `id` | `cetak-skp` | `mutasi-cetak-skp` |
| `code` | `ADM-04` | `MK-12` |
| `name` | **`Proses dan ACC ID`** | **`Cetak SKP`** |
| `category` / `groupLabel` | `Samsat` (`ADMIN` di template; `Komponen Samsat` di `samsatProcesses`) | `Samsat` — `Mutasi Keluar` |
| `amount` / `basePrice` | **Rp 350.000** | **Rp 50.000** |
| `source` | `Kendaraan` (aturan `CETAK_SKP` membaca scalar `template.biayaCetakSkp = 350000`) | `HargaDasarSamsat` (dari `service_pricing_configs` `perpanjangan-1-tahun` di mana `mutasi-cetak-skp` aktif untuk `enabledR2: true`, tarif `biaya_dasar_r2 = 50000`) |
| `samsatProcesses.fromMasterConfig` | `false` | `true` |
| Fungsi Bisnis Sebenarnya | **Biaya Proses & ACC ID keterlambatan pajak** (berkaitan dengan kondisi telat PKB/STNK; dikecualikan dari tugas Messenger oleh `isAdminAccIdOrSkpComponent`). | **Biaya loket operasional Cetak SKP (Mutasi Keluar)** dari katalog tarif operasional Samsat Asal (`MK-12`). |

**Kesimpulan Pemisahan Identitas:**
- **`cetak-skp` (`ADM-04`, `"Proses dan ACC ID"`)** dan **`mutasi-cetak-skp` (`MK-12`, `"Cetak SKP"`)** memiliki **dua fungsi bisnis yang berbeda** dan **tidak boleh digabung atau saling menggantikan**. Penjumlahan snapshot `ORD-1126-001` (`PKB 51k + 51k`, `Denda PKB 25k + 17k`, `SWDKLLJ 35k + 35k`, `Denda SWD 32k + 32k`, `ADM-04 Proses dan ACC ID 350k`, `MK-12 Cetak SKP 50k` = `678.000` Samsat + `200.000` Jasa = `Rp 878.000`) mengonfirmasi keduanya dihitung terpisah.
- Peringatan dampak nominal saat migrasi: di OPDB saat ini, `template-pajak-tahunan-r2/r4` memiliki scalar root `biayaCetakSkp = 350000` **tetapi** komponen `components[id='cetak-skp'].defaultValue` masih bernilai **`50.000` (R2)** dan **`100.000` (R4)**. Ketika scalar root `biayaCetakSkp` dipensiunkan tanpa menyesuaikan `defaultValue`, estimasi baru untuk order telat pada `Tahunan` akan turun dari Rp 350.000 menjadi Rp 50.000 (R2) / Rp 100.000 (R4). **Keputusan bisnis wajib ditetapkan sebelum backfill:** apakah nilai kanonis `cetak-skp` (`Proses dan ACC ID`) pada `Tahunan` memakai `50.000 / 100.000` atau `350.000`.

#### C. Daftar Seluruh Consumer `biayaCetakSkp` / `cetak-skp` yang Terdampak Saat Implementasi Nanti

| File / Modul | Lokasi / Simbol | Kondisi Sekarang | Arah Pembersihan Pasca-Persetujuan |
|---|---|---|---|
| `src/domain/estimation/types.ts` | `EstimationTemplateConfig.biayaCetakSkp` | Field scalar root aktif di interface | Tandai `@deprecated` read-only selama masa transisi, lalu hapus dari schema tulis baru. |
| `src/domain/estimation/defaultTemplates.ts` | Scalar `biayaCetakSkp` di 10 default template | Nilai `350k / 50k / 100k / 0` ganda dengan `cetak-skp` | Hapus scalar root; satu-satunya sumber adalah `components[id='cetak-skp']` / tabel `component_vehicle_rules`. |
| `src/domain/estimation/estimationEngine.ts` | `BUILTIN_RULE_HANDLERS.CETAK_SKP` (`L269-271`) | Memprioritaskan `ctx.template.biayaCetakSkp` | Baca **hanya** `comp?.defaultValue ?? 0` (komponen `cetak-skp`). |
| `src/domain/estimation/formulaBuilder.ts` | `getVariablesForFormulaSection` (`L463`), `CETAK_SKP` AST (`L648`), `resolveFormulaOperandValue` (`L828-829`) | Mengambil `a2.biayaCetakSkp` | Arahkan ke nominal komponen kanonis `cetak-skp` (`component_vehicle_rules`). |
| `src/domain/estimation/samsatTemplateSync.ts` | `extractActiveEstimationTemplateComponents` (`L116-117`) | Membaca `template.biayaCetakSkp ?? comp.defaultValue` | Baca hanya `comp.defaultValue ?? 0`; tetap kecualikan `cetak-skp` dari Messenger (`isAdminAccIdOrSkpComponent`). |
| `src/domain/estimation/generalRulesHelpers.ts` | `GENERAL_PARAMETER_FIELDS` (`L38, 73`), `VehicleFormulaDraft` (`L289`), `resolveSummary` (`L772, 991`) | Menyimpan/memetakan `vehicleDraft.biayaCetakSkp` | Ikat input UI langsung ke komponen `cetak-skp` (`ADM-04 Proses dan ACC ID`). |
| `src/app/components/BiayaLayanan.tsx` | `buildVehicleDraft` (`L1234`), `buildTemplateFromVehicleDraft` (`L506`), `handleUpdateGeneralVehicleParam` (`L2170`) | Menulis scalar `biayaCetakSkp` dan sinkronisasi ke komponen | Hapus penulisan scalar root `biayaCetakSkp`; tulis hanya komponen `cetak-skp`. |
| `src/app/components/estimation/workspaceCategoryDrafts.ts` | `VehicleCategoryDraft.biayaCetakSkp` | Membawa draft scalar Tab A2 | Hubungkan ke komponen `cetak-skp` tanpa scalar template. |
| `server/src/validators/estimationValidator.ts` | `SCALAR_LIMITS.biayaCetakSkp` (`L91`) | Memvalidasi payload `biayaCetakSkp` | Tolak atau abaikan write baru `biayaCetakSkp` setelah masa transisi. |
| `src/app/components/estimation/CalculationExplanationModal.tsx`, `BuatOrder.tsx`, `publicPricingEstimator.ts` | Konsumen hasil komponen `cetak-skp` | Membaca hasil item `cetak-skp` | Tetap berjalan konsisten melalui 1 sumber `cetak-skp`. |
| `src/domain/pricing/masterCatalog.ts`, `hargaDasarHelpers.ts`, `stageCostProjection.ts` | `mutasi-cetak-skp` (`MK-12`) | Item operasional `Mutasi Keluar - Cetak SKP` | **Tidak diubah fungsi bisnisnya**; bermigrasi bersama seluruh item `samsat_pricing` ke `samsat_operational_tariffs`. |

---

### 15.2 Konsolidasi `samsat_pricing` & `samsat_operational_tariffs` (Tanpa Pseudo-ID Samsat + Audit 28 Baris `R2 = NULL`)

#### A. Perbandingan Aktual OPDB (`samsat_pricing` vs `samsat_operational_tariffs`)

| Dimensi Evaluasi | `samsat_pricing` (`32` baris OPDB) | `samsat_operational_tariffs` (`1.028` baris OPDB) |
|---|---|---|
| **Isi Aktual OPDB** | `21` item `Mutasi Keluar` (termasuk `3` item tes: `mutasi-tes`, `mutasi-tes-2`, `mutasi-tes2`) + `11` item `Mutasi Masuk`. | `1.028` baris hanya untuk **`mutasi-tes-2`** (`514` Mobil Rp 15.000 + `514` Motor Rp 1.200). Belum ada override produksi. |
| **PK & Unique Constraints** | `id TEXT PRIMARY KEY` (tanpa unique nama/kategori). | `id TEXT PRIMARY KEY` + `UNIQUE(samsat_id, pricing_item_id, tipe_kendaraan)`. |
| **Foreign Key** | Tidak ada FK sama sekali. | `samsat_id -> samsat_offices(id) ON DELETE RESTRICT`, `pricing_item_id -> samsat_pricing(id) ON DELETE RESTRICT`, `created/updated_by_employee_id -> employees(id) ON DELETE SET NULL`. |
| **Model R2 vs R4** | Denormalisasi horizontal (`biaya_dasar`, `biaya_dasar_r2`, `is_active`, `is_active_r2`, `tipe_kendaraan`, + `data_json`). **28 dari 32 item** punya `biaya_dasar_r2 = NULL`. | Ternormalisasi vertikal (`1` baris per `tipe_kendaraan IN ('Mobil','Motor')`) + indeks komposit `(samsat_id, pricing_item_id, tipe_kendaraan)`. |
| **Kesenjangan Sebelum Konsolidasi** | Tidak mendukung override per-Samsat; punya blob `data_json` ganda. | Saat ini belum menyimpan atribut katalog item, belum menampung tarif `NATIONAL`, `nominal` masih `NOT NULL`, dan masih terkunci FK ke `samsat_pricing(id)`. |

#### B. Rancangan Target `samsat_operational_tariffs` (Canonical SSOT Tanpa Pseudo-ID)
1. **Tidak ada pseudo-ID Samsat (`'__STANDARD__'`, `'-'`, dll.)** dan tidak ada tabel master Samsat baru. `samsat_id` tetap merujuk **`samsat_offices(id) ON DELETE RESTRICT`**, bernilai **`NULL` khusus untuk baris `tariff_scope = 'NATIONAL'`**, dan wajib **`NOT NULL` untuk `tariff_scope = 'REGIONAL'`**.
2. **Aturan Nullability & Scope Invariant** dijamin di level DDL:
   ```sql
   CREATE TABLE samsat_operational_tariffs_v2 (
     id TEXT PRIMARY KEY,
     tariff_scope TEXT NOT NULL CHECK(tariff_scope IN ('NATIONAL', 'REGIONAL')),
     samsat_id TEXT NULL,
     pricing_item_id TEXT NOT NULL,
     item_code TEXT NOT NULL,
     item_name TEXT NOT NULL,
     category TEXT NOT NULL CHECK(category IN ('Mutasi Keluar', 'Mutasi Masuk')),
     jurisdiction_role TEXT NOT NULL CHECK(jurisdiction_role IN ('ASAL', 'TUJUAN')),
     description TEXT,
     sort_order INTEGER NOT NULL DEFAULT 0,
     tipe_kendaraan TEXT NOT NULL CHECK(tipe_kendaraan IN ('Mobil', 'Motor')),
     nominal INTEGER DEFAULT NULL CHECK(nominal IS NULL OR nominal >= 0),
     is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
     is_test_data INTEGER NOT NULL DEFAULT 0 CHECK(is_test_data IN (0, 1)),
     created_by_employee_id TEXT,
     updated_by_employee_id TEXT,
     created_at TEXT NOT NULL DEFAULT (datetime('now')),
     updated_at TEXT NOT NULL DEFAULT (datetime('now')),
     FOREIGN KEY (samsat_id) REFERENCES samsat_offices(id) ON DELETE RESTRICT,
     FOREIGN KEY (created_by_employee_id) REFERENCES employees(id) ON DELETE SET NULL,
     FOREIGN KEY (updated_by_employee_id) REFERENCES employees(id) ON DELETE SET NULL,
     CHECK (
       (tariff_scope = 'NATIONAL' AND samsat_id IS NULL) OR
       (tariff_scope = 'REGIONAL' AND samsat_id IS NOT NULL)
     )
   );

   -- Dua partial unique index SQLite agar NATIONAL (samsat_id IS NULL) & REGIONAL tetap 100% unik tanpa pseudo-ID:
   CREATE UNIQUE INDEX uq_samsat_tariffs_national
     ON samsat_operational_tariffs_v2(pricing_item_id, tipe_kendaraan)
     WHERE tariff_scope = 'NATIONAL';

   CREATE UNIQUE INDEX uq_samsat_tariffs_regional
     ON samsat_operational_tariffs_v2(samsat_id, pricing_item_id, tipe_kendaraan)
     WHERE tariff_scope = 'REGIONAL';

   CREATE INDEX idx_samsat_tariffs_scope_lookup
     ON samsat_operational_tariffs_v2(tariff_scope, category, jurisdiction_role, is_active);
   ```
   *Catatan `nominal NULL`:* Mengizinkan `nominal IS NULL` secara eksplisit membedakan "tarif belum dikonfigurasi (butuh pengisian atau konfirmasi)" dari "gratis Rp 0", sehingga sistem **tidak lagi menyamarkan `NULL` sebagai tarif Mobil R4** seperti perilaku fallback lama pada `getNationalPriceForVehicle()` (`src/domain/pricing/hargaDasarHelpers.ts:81-93`).
3. **Strategi Pelepasan FK dari `samsat_pricing` Sebelum Penghapusan Tabel Lama (SQLite Table-Rebuild):**
   - Pada DDL existing, `samsat_operational_tariffs` masih memiliki `FOREIGN KEY (pricing_item_id) REFERENCES samsat_pricing(id) ON DELETE RESTRICT`. Karena SQLite tidak mendukung `ALTER TABLE ... DROP CONSTRAINT`, penghapusan FK dilakukan aman dalam transaksi migrasi:
     1. Buat `samsat_operational_tariffs_v2` (tanpa FK ke `samsat_pricing`).
     2. Backfill `32 × 2 = 64` baris `NATIONAL` dari `samsat_pricing` (Mobil + Motor) serta `1.028` baris `REGIONAL` dari `samsat_operational_tariffs` existing (menggabungkan metadata katalog dari `samsat_pricing`).
     3. Verifikasi jumlah baris, `PRAGMA foreign_key_check`, serta uji paritas hasil query antara tabel lama dan v2.
     4. Jalankan swap atomik (`DROP TABLE samsat_operational_tariffs; ALTER TABLE samsat_operational_tariffs_v2 RENAME TO samsat_operational_tariffs;`, recreate index) dan alihkan seluruh repository (`dbSamsatTariffRepository` / `dbPricingRepository`) serta `service_mutasi_components` agar merujuk katalog `pricing_item_id WHERE tariff_scope = 'NATIONAL'`.
     5. Setelah seluruh consumer & regresi lulus 100%, barulah jalankan migrasi kontrak final `DROP TABLE samsat_pricing;` (dan `DROP TABLE harga_dasar_samsat;` jika sudah tidak dipakai test/script).

#### C. Audit Lengkap Seluruh 32 Item `samsat_pricing` di OPDB & Klasifikasi 28 Baris `biaya_dasar_r2 IS NULL`

Saat ini di OPDB, hanya **4 baris** yang memiliki `biaya_dasar_r2` non-NULL (`mutasi-cetak-skp` + `3` item tes), sementara **28 item produksi memiliki `biaya_dasar_r2 = NULL`** dengan `tipe_kendaraan = 'Mobil'` dan `is_active_r2 = 1`. Selama ini `getNationalPriceForVehicle()` diam-diam fallback ke `biaya_dasar` (tarif Mobil), sehingga jika migrasi asal menyalin `R4 -> R2`, tarif Motor bisa salah total. **Keputusan desain: dilarang menyalin paksa nominal R4 ke R2 saat backfill; isi `nominal = NULL` untuk baris R2 yang belum punya nominal dan tandai untuk konfirmasi/pengisian bisnis.**

| No | `pricing_item_id` | Nama Item | Kategori (`Role`) | `R4 (Mobil)` | `R2 (Motor)` di OPDB | Aktif (`R4/R2`) | Klasifikasi Migrasi & Catatan Bisnis |
|---|---|---|---|---:|---:|---|---|
| 1 | `mutasi-cetak-skp` | Cetak SKP | `Mutasi Keluar` (`ASAL`) | Rp 100.000 | **Rp 50.000** | `1 / 1` | **Dual-Rate Terisi** — Salin eksak `100k` (R4) & `50k` (R2). Independen dari `ADM-04 cetak-skp`. |
| 2 | `mutasi-bantuan` | Bantuan | `Mutasi Keluar` (`ASAL`) | Rp 60.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL` di R2; jangan salin Rp 60k sebelum dikonfirmasi). |
| 3 | `mutasi-cek-blokir` | Cek Blokir | `Mutasi Keluar` (`ASAL`) | Rp 25.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`; butuh tarif Motor resmi). |
| 4 | `mutasi-cek-progresif` | Cek Progresif | `Mutasi Keluar` (`ASAL`) | Rp 50.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 5 | `mutasi-cetak-fiskal` | Cetak Fiskal | `Mutasi Keluar` (`ASAL`) | Rp 25.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 6 | `mutasi-cf` | Cek Fisik | `Mutasi Keluar` (`ASAL`) | Rp 80.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`; cek fisik Motor umumnya lebih rendah dari Mobil). |
| 7 | `mutasi-daftar-mutmas-kilat` | Daftar Mutmas Kilat | `Mutasi Keluar` (`ASAL`) | Rp 250.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 8 | `mutasi-daftar-mutmas-normal` | Daftar Mutmas Normal | `Mutasi Keluar` (`ASAL`) | Rp 150.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 9 | `mutasi-hadir` | Hadir | `Mutasi Keluar` (`ASAL`) | Rp 75.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 10 | `mutasi-hadir2` | Hadir 2 | `Mutasi Keluar` (`ASAL`) | Rp 70.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 11 | `mutasi-legalisir` | Legalisir | `Mutasi Keluar` (`ASAL`) | Rp 50.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 12 | `mutasi-legalisir-cf` | Legalisir CF | `Mutasi Keluar` (`ASAL`) | Rp 100.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 13 | `mutasi-lok-arsip` | Lok. Arsip | `Mutasi Keluar` (`ASAL`) | Rp 30.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 14 | `mutasi-lok-pembukuan` | Lok. Pembukuan | `Mutasi Keluar` (`ASAL`) | Rp 30.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 15 | `mutasi-lok-tu` | Lok. TU | `Mutasi Keluar` (`ASAL`) | Rp 35.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 16 | `mutasi-lok-tu-nopil` | Lok. TU Nopil | `Mutasi Keluar` (`ASAL`) | Rp 40.000 | **`NULL`** | `1 / 1` | **Perlu Keputusan Bisnis R2** (apakah pengurusan loket TU Nopil juga dipakai untuk R2; simpan `NULL` sampai ditetapkan). |
| 17 | `mutasi-loksus` | Loksus | `Mutasi Keluar` (`ASAL`) | Rp 45.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 18 | `mutasi-matiin-nopil` | Matiin Nopil | `Mutasi Keluar` (`ASAL`) | Rp 35.000 | **`NULL`** | `1 / 1` | **Perlu Keputusan Bisnis R2** (penonaktifan nomor pilihan untuk R2 vs R4; simpan `NULL`). |
| 19 | `mutasi-tes` | Tes | `Mutasi Keluar` (`ASAL`) | Rp 2.000 | **Rp 1.000** | `1 / 1` | **Data Uji / Dummy OPDB** — tandai `is_test_data = 1` / arsipkan; **jangan jadikan seed produksi**. |
| 20 | `mutasi-tes-2` | Tes 2 | `Mutasi Keluar` (`ASAL`) | Rp 15.000 | **Rp 1.200** | `0 / 0` | **Data Uji / Dummy OPDB** (memiliki 1.028 baris regional test) — tandai `is_test_data = 1` / bersihkan terpisah atas izin bisnis. |
| 21 | `mutasi-tes2` | tes2 | `Mutasi Keluar` (`ASAL`) | Rp 1.000 | **Rp 1.000** | `0 / 0` | **Data Uji / Dummy OPDB** — tandai `is_test_data = 1` / bersihkan atas izin bisnis. |
| 22 | `mutasi-acak` | Nopol Acak | `Mutasi Masuk` (`TUJUAN`) | Rp 40.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 23 | `mutasi-cetak-notice` | Cetak Notice | `Mutasi Masuk` (`TUJUAN`) | Rp 25.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 24 | `mutasi-cetak-plat` | Cetak Plat | `Mutasi Masuk` (`TUJUAN`) | Rp 75.000 | **`NULL`** | `1 / 1` | **Wajib Nominal R2 Terpisah** — tarif plat/loket R2 & R4 berbeda secara operasional (`nominal = NULL` hingga diisi). |
| 25 | `mutasi-cetak-stnk` | Cetak STNK | `Mutasi Masuk` (`TUJUAN`) | Rp 50.000 | **`NULL`** | `1 / 1` | **Wajib Nominal R2 Terpisah** — tarif cetak STNK R2 & R4 berbeda secara operasional (`nominal = NULL` hingga diisi). |
| 26 | `mutasi-daftar-bpkb` | Daftar BPKB | `Mutasi Masuk` (`TUJUAN`) | Rp 150.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 27 | `mutasi-legalisir-mutmas` | Legalisir Mutmas | `Mutasi Masuk` (`TUJUAN`) | Rp 100.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 28 | `mutasi-lok-pembukuan-masuk` | Lok. Pembukuan Masuk | `Mutasi Masuk` (`TUJUAN`) | Rp 30.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 29 | `mutasi-lok-tu-masuk` | Lok. TU Masuk | `Mutasi Masuk` (`TUJUAN`) | Rp 35.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 30 | `mutasi-mutmas-pendaftaran` | Mutmas By Pendaftaran | `Mutasi Masuk` (`TUJUAN`) | Rp 50.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 31 | `mutasi-penulisan-bpkb` | Penulisan BPKB | `Mutasi Masuk` (`TUJUAN`) | Rp 100.000 | **`NULL`** | `1 / 1` | **Berlaku R2, Nominal Belum Diisi** (`nominal = NULL`). |
| 32 | `mutasi-req-ganjil-genap` | Req Ganjil Genap | `Mutasi Masuk` (`TUJUAN`) | Rp 50.000 | **`NULL`** | `1 / 1` | **Kemungkinan R4-Only** (aturan ganjil-genap berlaku untuk Mobil R4; konfirmasi bisnis untuk set `is_active = 0` di baris Motor R2). |

*Ringkasan 32 Item:* `1` item produksi dual-rate (`mutasi-cetak-skp`), `3` item tes (`mutasi-tes*`), **`28` item dengan `R2 = NULL`** (terdiri dari `17` Mutasi Keluar & `11` Mutasi Masuk, yang wajib diisi nominal R2 atau ditetapkan non-aktif R2 sebelum fallback lama dihapus).

---

### 15.3 Koreksi Batasan Kesamaan R2 & R4 (`INSIDENTAL` Saja) + Analisis Semantik Nopol & Bug `stnk-hilang`

#### A. Prinsip Batasan Kategori (Koreksi Wajib)
1. **Kewajiban kesamaan daftar komponen antara Motor R2 dan Mobil R4 berlaku KHUSUS untuk kategori `INSIDENTAL`** per layanan (sama ID kanonis, sama nama/kategori, sama status aktif & struktur Tab B/breakdown — hanya nominal aktual/input order yang boleh berbeda).
2. **Komponen di luar `INSIDENTAL` TIDAK boleh dimasukkan ke kelompok `INSIDENTAL` maupun diseragamkan paksa bila sifat pajaknya khusus kendaraan tertentu:**
   - `jr` (`ADM-03`) tetap berada pada kategori **`ADMIN`** (bukan `INSIDENTAL`).
   - `by-proses-5-tahunan` (`ADM-04`) tetap berada pada kategori **`ADMIN`** (bukan `INSIDENTAL`).
   - `opsen-pkb` (`PKB-03`) tetap berada pada kategori **`PKB`** (bukan `INSIDENTAL`).
   Ketidaksinkronan ketiganya tetap dicatat secara transparan sebagai konflik kategori `ADMIN` / `PKB`, bukan sebagai komponen `INSIDENTAL`.

#### B. Temuan Bug Kategori di OPDB: `stnk-hilang` Salah Kategori (`ADMIN` vs `INSIDENTAL`)
- Pada OPDB saat ini, seluruh deskripsi `stnk-hilang` bermakna sama (*"Biaya pengurusan kehilangan STNK jika ada"* / *"Pengurusan STNK hilang jika ada"*), namun kategorinya tidak konsisten:
  - `Tahunan R2` (`template-pajak-tahunan-r2`): `code = ADM-03`, **`category = "ADMIN"`**.
  - `5 Tahunan R2` (`template-pajak-5-tahun-r2`): `code = ADM-03`, **`category = "ADMIN"`**.
  - `Tahunan R4`, `5 Tahunan R4`, `BBN R2/R4`, `Mutasi AS R2/R4`, `Mutasi LD R2/R4`: **`category = "INSIDENTAL"`** (`INS-03`, `INS-02`, `INS-01`).
- **Tindakan Desain:** Pindahkan `stnk-hilang` pada `Tahunan R2` dan `5 Tahunan R2` dari `ADMIN` ke **`INSIDENTAL`** agar 100% selaras dengan R4 dan semua layanan lainnya.

#### C. Analisis Semantik & Identitas Bisnis Varian Nopol / Nopil
Audit aktual OPDB menemukan 4 ID berbeda pada komponen Nopol / Nopil dengan nama & deskripsi berikut:

| ID OPDB | Layanan & Kendaraan | Nama OPDB | Deskripsi OPDB | Analisis Makna Bisnis | Rekomendasi Kanonis |
|---|---|---|---|---|---|
| `pnbp-nopil` | `Tahunan R4`, `5 Tahunan R4` | `PNBP Nopil` | `"PNBP nomor pilihan jika ada"` | Merujuk **PNBP resmi negara** atas nomor pilihan registrasi kendaraan (umumnya ada tarif resmi PP PNBP, dominan Mobil). | **JANGAN digabung otomatis** ke `request-nopol` jika bisnis masih membedakan **PNBP resmi** vs **biaya request/pengurusan ganjil-acak**. Memerlukan keputusan bisnis apakah `pnbp-nopil` juga ada slotnya di R2. |
| `req-nopol-ganjil-acak` | `Tahunan R2`, `5 Tahunan R2` | `REQ NOPOL GANJIL ACAK` | `"Request nomor polisi acak/ganjil jika ada"` | Biaya permintaan pelat nomor acak / ganjil-genap. | Identik secara fungsi bisnis dengan `request-nopil` & `request-nopol` -> **satukan menjadi `request-nopol`** (`"Request Nopol (Ganjil/Genap/Acak)"`). |
| `request-nopil` | `Mutasi AS R2` & `R4` | R2: `Request Nopil`<br>R4: `Request Nopil Ganjil Acak` | `"Request nomor pilihan acak jika ada"` | Biaya permintaan nomor pilihan acak (R2 & R4 deskripsinya sama persis, hanya nama berbeda). | Identik secara fungsi bisnis -> **satukan ke `request-nopol`** dan seragamkan nama R2=R4. |
| `request-nopol` | `BBN R2/R4`, `Mutasi LD R2/R4` | `Request Nopol` | BBN: `"Request nopol ganjil/genap jika ada"`<br>Mutasi LD: `"Request nomor polisi jika ada"` | Biaya permintaan nopol ganjil/genap/pilihan. | Gunakan sebagai **Canonical ID tunggal** untuk permintaan nopol di semua layanan yang memakainya (R2 & R4). |

---

### 15.4 Matriks Final Lengkap Per Layanan & Kendaraan (Terpisah per Kategori + Daftar Anomali)

Seluruh matriks di bawah menggunakan **11 kolom standar audit** berdasarkan pembacaan aktual **10 `estimation_templates` OPDB**, `service_pricing_configs`, `samsat_pricing` / `samsat_operational_tariffs`, serta definisi Tab B (`resolveTabBFieldDefinitions` di `generalRulesHelpers.ts`):
`Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown`

*Catatan umum Tab B di OPDB:* `serviceFeeInputSettings` & `generalCostComponents` pada ke-10 row OPDB bernilai `undefined`/`[]`, sehingga UI menggunakan fallback `resolveTabBFieldDefinitions()` (`samsatAsal`, `samsatTujuan`, 7 variabel general [`bbnkb`, `opsenBbnkb`, `pkb`, `opsenPkb`, `swdkllj`, `penerbitanStnk`, `penerbitanTnkb`], `pkbBerlakuSd`, `masaBerlakuStnk`, `tarifJasa`, `antarSaja`, `jemputSaja`, `antarJemput`). Komponen manual tanpa variabel general belum punya slot khusus di Tab B.

---

#### Layanan 1 — Perpanjangan 1 Tahun (`svc-perp-1th` / `Tahunan`)

**1A. Kategori `PAJAK` (`PKB`, `DENDA_PKB`)**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `pkb-tertunggak` | PKB Tertunggak | `PKB` | Rumus Template (`PKB_TERTUNGGAK`) | `b2.pkbDasar * b2.tahunTunggakan` | Rp 0 | Rp 0 | `pkb` + `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `pajak-baru` | Pajak Baru | `PKB` | Rumus Template (`PAJAK_BARU`) | `b2.pkbDasar` | Rp 0 | Rp 0 | `pkb` | Aktif (R2 & R4) | Ya | Ya |
| `opsen-pkb` *(Konflik OPDB)* | Opsen PKB | `PKB` | Manual / Runtime A3 (`OPSEN_PKB`) | `b2.opsenPkb` | **Absen di OPDB** (0) | **Absen di OPDB** (0) | `opsenPkb` (Tab B ada, komponen template belum ada) | Absen OPDB | *(Konflik)* | *(Konflik)* |
| `denda-pkb-tertunggak` | Denda PKB Tertunggak | `DENDA_PKB` | Rumus Template (`DENDA_PKB_TERTUNGGAK`) | `ROUND_UP(pkbDasar * tahunTunggakan * koefisienDenda * statusProgram, kelipatanPembulatan)` | Rp 0 | Rp 0 | `pkb`, `pkbBerlakuSd`, `programSamsat` | Aktif (R2 & R4) | Ya | Ya |
| `denda-pkb-pajak-baru` | Denda PKB Pajak Baru | `DENDA_PKB` | Rumus Template (`DENDA_PKB_PAJAK_BARU`) | `ROUND_UP(pkbDasar * koefisienDenda / pembagiBulan * bulanTunggakan * statusProgram, kelipatanPembulatan)` | Rp 0 | Rp 0 | `pkb`, `pkbBerlakuSd`, `programSamsat` | Aktif (R2 & R4) | Ya | Ya |

**1B. Kategori `SWDKLLJ` (`SWDKLLJ`, `DENDA_SWDKLLJ`)**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `swdkllj-tertunggak` | SWDKLLJ Tertunggak | `SWDKLLJ` | Rumus Template (`SWDKLLJ_TERTUNGGAK`) | `swdklljPokok * tahunTunggakan` | Rp 0 | Rp 0 | `swdkllj` + `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `swdkllj-pajak-baru` | SWDKLLJ Pajak Baru | `SWDKLLJ` | Master Tab A2 / Override Tab B (`SWDKLLJ_PAJAK_BARU`) | `swdklljDasar \| a2.swdklljPokok` | **Rp 35.000** | **Rp 143.000** | `swdkllj` | Aktif (R2 & R4) | Ya | Ya |
| `denda-swdkllj-tertunggak` | Denda SWDKLLJ Tertunggak | `DENDA_SWDKLLJ` | Rumus Template (`DENDA_SWDKLLJ_TERTUNGGAK`) | `dendaSwdklljPokok * tahunTunggakan` *(R2: `32k`, R4: `100k`)* | Rp 0 | Rp 0 | `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `denda-swdkllj-pajak-baru` | Denda SWDKLLJ Pajak Baru | `DENDA_SWDKLLJ` | Rumus Template (`DENDA_SWDKLLJ_PAJAK_BARU`) | `dendaSwdklljPokok * statusTerlambatBulan` *(R2: `32k`, R4: `100k`)* | Rp 0 | Rp 0 | `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |

**1C. Kategori `ADMIN`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `admin-stnk` | Admin STNK | `ADMIN` | Master Tab A2 / Tab B (`ADMIN_STNK`) | `penerbitanStnk \| a2.adminStnk` | Rp 0 | Rp 0 | `penerbitanStnk` | Aktif (R2 & R4) | Ya | Ya |
| `admin-tnkb` | Admin TNKB | `ADMIN` | Master Tab A2 / Tab B (`ADMIN_TNKB`) | `penerbitanTnkb \| a2.adminTnkb` | Rp 0 | Rp 0 | `penerbitanTnkb` | Aktif (R2 & R4) | Ya | Ya |
| `jr` *(Konflik R2/R4)* | JR | `ADMIN` | Manual (`defaultValue`) | Manual per order | **Tidak ada di R2** | **Rp 0 (Ada di R4)** | Tidak ada di Tab B | Absen R2 / Aktif R4 | Ya (R4) | Ya (R4) |
| `cetak-skp` | Proses dan ACC ID | `ADMIN` | Master Komponen (`CETAK_SKP` — pasca-pensiun scalar `biayaCetakSkp`) | `comp['cetak-skp'].defaultValue * statusTerlambatTotal` *(Konflik: scalar OPDB `350k` vs komponen `50k`/`100k`)* | **Rp 50.000** *(scalar lama: 350k)* | **Rp 100.000** *(scalar lama: 350k)* | Tidak ada (otomatis saat telat) | Aktif (R2 & R4) | Ya | Ya |

**1D. Kategori `JASA`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `jasa` | Jasa | `JASA` | Wilayah / Standar (`JASA` + `service_samsat_fees`) | `overrideServiceFee \| spc.biayaJasaR2/R4 \| template.biayaJasa` | **Rp 200.000** | **Rp 250.000** | `tarifJasa` | Aktif (R2 & R4) | Ya | Ya |

**1E. Kategori `OPERASIONAL` (Kurir + Item Loket `samsat_pricing` / `service_pricing_configs`)**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `antar-jemput` *(Layer Service Config)* | Antar / Jemput Berkas | `OPERASIONAL` | `service_pricing_configs` (`perpanjangan-1-tahun` per Samsat / standar) | Berdasarkan `metodeLayanan` (`Antar & Jemput`: 50k; mode lain sesuai config) | Rp 50.000 | Rp 50.000 | `metodeLayanan` (`antarSaja`/`jemputSaja`/`antarJemput`) | Aktif (R2 & R4) | Ya | Ya |
| `mutasi-cetak-skp` *(MK-12 aktif R2 di OPDB!)* | Cetak SKP | `OPERASIONAL` (`Mutasi Keluar`) | `samsat_operational_tariffs` (eks `samsat_pricing`) + checklist `service_pricing_configs` | Nominal R2/R4 sesuai kendaraan (`50k` R2 / `100k` R4) saat checklist aktif | **Rp 50.000** *(enabledR2=true)* | Rp 100.000 *(enabled=false)* | Checklist Tab E / Buat Order (`samsatProcesses`) | Aktif R2 / Nonaktif R4 | Ya (saat aktif) | Ya |

**1F. Kategori `INSIDENTAL`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `etle` | ETLE | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `stnk-hilang` *(Bug Kategori R2!)* | STNK Hilang | `INSIDENTAL` *(OPDB R2 = `ADMIN`!)* | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `pnbp-nopil` *(Asimetri R4)* | PNBP Nopil | `INSIDENTAL` | Manual | Manual per order | **Tidak ada di R2** | **Rp 0 (Ada di R4)** | Belum ada di Tab B | Absen R2 / Aktif R4 | Ya (R4) | Ya (R4) |
| `req-nopol-ganjil-acak` *(Asimetri R2)* | REQ NOPOL GANJIL ACAK | `INSIDENTAL` | Manual | Manual per order | **Rp 0 (Ada di R2)** | **Tidak ada di R4** | Belum ada di Tab B | Aktif R2 / Absen R4 | Ya (R2) | Ya (R2) |
| `pemekaran-wilayah` | Pemekaran Wilayah | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |

---

#### Layanan 2 — Perpanjangan 5 Tahun (`svc-perp-5th` / `5 Tahunan`)

**2A. Kategori `PAJAK` & `SWDKLLJ`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `pkb-tertunggak` | PKB Tertunggak | `PKB` | Rumus Template (`PKB_TERTUNGGAK`) | `b2.pkbDasar * b2.tahunTunggakan` | Rp 0 | Rp 0 | `pkb` + `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `pajak-baru` | Pajak Baru | `PKB` | Rumus Template (`PAJAK_BARU`) | `b2.pkbDasar` | Rp 0 | Rp 0 | `pkb` | Aktif (R2 & R4) | Ya | Ya |
| `denda-pkb-tertunggak` | Denda PKB Tertunggak | `DENDA_PKB` | Rumus Template | `ROUND_UP(pkbDasar * tahunTunggakan * koef * statusProgram, 1000)` | Rp 0 | Rp 0 | `pkb`, `pkbBerlakuSd`, `programSamsat` | Aktif (R2 & R4) | Ya | Ya |
| `denda-pkb-pajak-baru` | Denda PKB Pajak Baru | `DENDA_PKB` | Rumus Template | `ROUND_UP(pkbDasar * koef / pembagiBulan * bulanTunggakan * statusProgram, 1000)` | Rp 0 | Rp 0 | `pkb`, `pkbBerlakuSd`, `programSamsat` | Aktif (R2 & R4) | Ya | Ya |
| `swdkllj-tertunggak` | SWDKLLJ Tertunggak | `SWDKLLJ` | Rumus Template | `swdklljPokok * tahunTunggakan` | Rp 0 | Rp 0 | `swdkllj` + `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `swdkllj-pajak-baru` | SWDKLLJ Pajak Baru | `SWDKLLJ` | Master Tab A2 / Tab B | `swdklljDasar \| a2.swdklljPokok` | **Rp 35.000** | **Rp 143.000** | `swdkllj` | Aktif (R2 & R4) | Ya | Ya |
| `denda-swdkllj-tertunggak` | Denda SWDKLLJ Tertunggak | `DENDA_SWDKLLJ` | Rumus Template | `dendaSwdklljPokok * tahunTunggakan` *(R2: `32k`, R4: `100k`)* | Rp 0 | Rp 0 | `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `denda-swdkllj-pajak-baru` | Denda SWDKLLJ Pajak Baru | `DENDA_SWDKLLJ` | Rumus Template | `dendaSwdklljPokok * statusTerlambatBulan` *(R2: `32k`, R4: `100k`)* | Rp 0 | Rp 0 | `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |

**2B. Kategori `ADMIN`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `admin-stnk` | Admin STNK | `ADMIN` | Master Tab A2 / Tab B (`ADMIN_STNK`) | `penerbitanStnk \| comp.defaultValue` | **Rp 100.000** | **Rp 200.000** | `penerbitanStnk` | Aktif (R2 & R4) | Ya | Ya |
| `admin-tnkb` | Admin TNKB | `ADMIN` | Master Tab A2 / Tab B (`ADMIN_TNKB`) | `penerbitanTnkb \| comp.defaultValue` | **Rp 60.000** | **Rp 100.000** | `penerbitanTnkb` | Aktif (R2 & R4) | Ya | Ya |
| `jr` *(Konflik R2/R4)* | JR | `ADMIN` | Manual | Manual per order | **Tidak ada di R2** | **Rp 0 (Ada di R4)** | Tidak ada di Tab B | Absen R2 / Aktif R4 | Ya (R4) | Ya (R4) |
| `by-proses-5-tahunan` *(Konflik R2/R4)* | By Proses 5 Tahunan | `ADMIN` | Manual | Manual per order | **Tidak ada di R2** | **Rp 0 (Ada di R4)** | Tidak ada di Tab B | Absen R2 / Aktif R4 | Ya (R4) | Ya (R4) |
| `cetak-skp` | Proses dan ACC ID | `ADMIN` | Master Komponen (`CETAK_SKP`) | `comp['cetak-skp'].defaultValue * statusTerlambatTotal` *(scalar OPDB = 50k/100k sama dgn defaultValue)* | **Rp 50.000** | **Rp 100.000** | Tidak ada (otomatis saat telat) | Aktif (R2 & R4) | Ya | Ya |

**2C. Kategori `JASA` & `OPERASIONAL`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `jasa` | Jasa | `JASA` | Wilayah / Standar (`JASA`) | `override \| spc \| template.biayaJasa` | **Rp 200.000** | **Rp 250.000** | `tarifJasa` | Aktif (R2 & R4) | Ya | Ya |
| `antar-jemput` & item `samsat_operational_tariffs` | Kurir & Operasional Loket | `OPERASIONAL` | `service_samsat_fees` + `samsat_operational_tariffs` | Belum punya baris khusus di `service_pricing_configs` OPDB (pakai default `50k` / master) | Rp 50.000 (default kurir) | Rp 50.000 (default kurir) | `metodeLayanan` | Default Aktif (Kurir) / Nonaktif (Mutasi) | Ya (bila aktif) | Ya |

**2D. Kategori `INSIDENTAL`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `etle` | ETLE | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `stnk-hilang` *(Bug Kategori R2!)* | STNK Hilang | `INSIDENTAL` *(OPDB R2 = `ADMIN`!)* | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `pnbp-nopil` *(Asimetri R4)* | PNBP Nopil | `INSIDENTAL` | Manual | Manual per order | **Tidak ada di R2** | **Rp 0 (Ada di R4)** | Belum ada di Tab B | Absen R2 / Aktif R4 | Ya (R4) | Ya (R4) |
| `req-nopol-ganjil-acak` *(Asimetri R2)* | REQ NOPOL GANJIL ACAK | `INSIDENTAL` | Manual | Manual per order | **Rp 0 (Ada di R2)** | **Tidak ada di R4** | Belum ada di Tab B | Aktif R2 / Absen R4 | Ya (R2) | Ya (R2) |
| `pemekaran-wilayah` | Pemekaran Wilayah | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |

---

#### Layanan 3 — Balik Nama (`svc-balik-nama` / `BBN`)

**3A. Kategori `PAJAK` (`PKB`, `DENDA_PKB`, `BBN`)**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `pkb-tertunggak` | PKB Tertunggak | `PKB` | Rumus Template (`PKB_TERTUNGGAK_BBN_MUTASI`) | Sesuai tunggakan PKB + akumulasi bulanan | Rp 0 | Rp 0 | `pkb` + `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `denda-pkb` | Denda PKB | `DENDA_PKB` | Rumus Template (`DENDA_PKB_BBN_MUTASI`) | Rumus denda PKB BBN/Mutasi × `statusProgram` | Rp 0 | Rp 0 | `pkb`, `pkbBerlakuSd`, `programSamsat` | Aktif (R2 & R4) | Ya | Ya |
| `bbn` | BBN | `BBN` | Rumus / Input Tab B (`BBN_POKOK`) | `freeBbn ? 0 : (bbnkbInput \| rule)` | Rp 0 | Rp 0 | `bbnkb` + `freeBbn` | Aktif (R2 & R4) | Ya | Ya |
| `opsen-bbnkb` *(Konflik Kode vs OPDB)* | Opsen BBNKB | `BBN` | General / Rumus (`OPSEN_BBNKB`) | Ada di `defaultTemplates.ts`, **absen di OPDB** `template-bbn-*` | **Absen OPDB** | **Absen OPDB** | `opsenBbnkb` | Absen OPDB | *(Konflik)* | *(Konflik)* |
| `pkb-baru` | PKB Baru | `PKB` | Rumus / Tab B (`PKB_BARU_BBN_MUTASI`) | `b2.pkbDasar` | Rp 0 | Rp 0 | `pkb` | Aktif (R2 & R4) | Ya | Ya |
| `opsen-pkb` | Opsen PKB | `PKB` | Rumus / Tab B (`OPSEN_PKB`) | `opsenPkbInput \| (66% PKB baru per Jabar)` | Rp 0 | Rp 0 | `opsenPkb` + `samsatAsal` | Aktif (R2 & R4) | Ya | Ya |

**3B. Kategori `SWDKLLJ` (`SWDKLLJ`, `DENDA_SWDKLLJ`)**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `swdkllj-tertunggak` | SWDKLLJ Tertunggak | `SWDKLLJ` | Rumus Template (`SWDKLLJ_TERTUNGGAK_BBN_MUTASI`) | `swdklljPokok * tahunTunggakan` | Rp 0 | Rp 0 | `swdkllj` + `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `denda-swdkllj` | Denda SWDKLLJ | `DENDA_SWDKLLJ` | Rumus Template (`DENDA_SWDKLLJ_BBN_MUTASI`) | Denda SWDKLLJ BBN/Mutasi *(R2: `32k`, R4: `100k` dasar)* | Rp 0 | Rp 0 | `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `swdkllj-baru` | SWDKLLJ | `SWDKLLJ` | Master Tab A2 / Tab B (`SWDKLLJ_PAJAK_BARU`) | `swdklljDasar \| comp.defaultValue` *(35k+62k R2; 143k+62k R4)* | **Rp 97.000** | **Rp 205.000** | `swdkllj` | Aktif (R2 & R4) | Ya | Ya |

**3C. Kategori `ADMIN`, `JASA`, `OPERASIONAL`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `admin-stnk` | Administrasi STNK | `ADMIN` | Master Komponen (`ADMIN_STNK`) | `penerbitanStnk \| comp.defaultValue` | **Rp 100.000** | **Rp 200.000** | `penerbitanStnk` | Aktif (R2 & R4) | Ya | Ya |
| `admin-tnkb` | Administrasi No. Polisi | `ADMIN` | Master Komponen (`ADMIN_TNKB`) | `penerbitanTnkb \| comp.defaultValue` | **Rp 60.000** | **Rp 100.000** | `penerbitanTnkb` | Aktif (R2 & R4) | Ya | Ya |
| `jasa` | Jasa | `JASA` | Wilayah / Master (`JASA`) | `override \| spc \| template.biayaJasa` | **Rp 500.000** | **Rp 750.000** | `tarifJasa` | Aktif (R2 & R4) | Ya | Ya |
| `biaya-proses` | Biaya Proses (Cek Fisik, Daftar dan BPKB) | `OPERASIONAL` (`PROSES` di template) | Master Komponen (`BIAYA_PROSES_BBN`) | `comp.defaultValue` (Rp 1.000.000) | **Rp 1.000.000** | **Rp 1.000.000** | Tidak ada (otomatis) | Aktif (R2 & R4) | Ya | Ya |
| `antar-jemput` & item `samsat_operational_tariffs` | Kurir & Operasional Loket | `OPERASIONAL` | `service_samsat_fees` + `samsat_operational_tariffs` | Default kurir `50k` + item Mutasi terchecklist bila dikonfigurasi | Rp 50.000 (default) | Rp 50.000 (default) | `metodeLayanan` | Default Aktif (Kurir) | Ya | Ya |

**3D. Kategori `INSIDENTAL` (Sudah 100% Simetris R2 & R4 di OPDB)**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `etle` | ETLE | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `stnk-hilang` | STNK Hilang | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `buang-nopol` | Buang Nopol | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `request-nopol` | Request Nopol | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `buka-blokir` | Buka Blokir, Absah dan Blokir | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |

---

#### Layanan 4 — Mutasi Antar Samsat (`svc-mut-asal` / `Mutasi AS`)

**4A. Kategori `PAJAK` & `SWDKLLJ`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `pkb-tertunggak` | PKB Tertunggak | `PKB` | Rumus (`PKB_TERTUNGGAK_BBN_MUTASI`) | Tunggakan PKB + akumulasi bulanan | Rp 0 | Rp 0 | `pkb` + `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `bbn` | BBN | `BBN` | Rumus / Tab B (`BBN_POKOK`) | `freeBbn ? 0 : bbnkbInput` | Rp 0 | Rp 0 | `bbnkb` + `freeBbn` | Aktif (R2 & R4) | Ya | Ya |
| `pkb-baru` | PKB | `PKB` | Rumus (`PKB_BARU_BBN_MUTASI`) | `b2.pkbDasar` | Rp 0 | Rp 0 | `pkb` | Aktif (R2 & R4) | Ya | Ya |
| `opsen-pkb` *(Konflik R2/R4 PKB!)* | Opsen PKB | `PKB` | Rumus / Tab B (`OPSEN_PKB`) | `opsenPkbInput \| (66% PKB baru per Jabar)` | **Tidak ada di OPDB R2** | **Rp 0 (Ada di R4)** | `opsenPkb` + `samsatTujuan` | Absen R2 / Aktif R4 | Ya (R4) | Ya (R4) |
| `swdkllj-tertunggak` | SWDKLLJ Tertunggak | `SWDKLLJ` | Rumus (`SWDKLLJ_TERTUNGGAK_BBN_MUTASI`) | `swdklljPokok * tahunTunggakan` | Rp 0 | Rp 0 | `swdkllj` + `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `denda-swdkllj` | Denda SWDKLLJ | `DENDA_SWDKLLJ` | Rumus (`DENDA_SWDKLLJ_BBN_MUTASI`) | Denda SWDKLLJ BBN/Mutasi | Rp 0 | Rp 0 | `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `swdkllj-masuk` | SWDKLLJ | `SWDKLLJ` | Master (`SWDKLLJ_PAJAK_BARU`) | `swdklljDasar \| comp.defaultValue` | **Rp 97.000** | **Rp 205.000** | `swdkllj` | Aktif (R2 & R4) | Ya | Ya |

**4B. Kategori `ADMIN`, `JASA`, `OPERASIONAL`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `admin-stnk` | Administrasi STNK | `ADMIN` | Master (`ADMIN_STNK`) | `penerbitanStnk \| comp.defaultValue` | **Rp 100.000** | **Rp 200.000** | `penerbitanStnk` | Aktif (R2 & R4) | Ya | Ya |
| `admin-tnkb` | Administrasi No. Polisi | `ADMIN` | Master (`ADMIN_TNKB`) | `penerbitanTnkb \| comp.defaultValue` | **Rp 60.000** | **Rp 100.000** | `penerbitanTnkb` | Aktif (R2 & R4) | Ya | Ya |
| `proses-dan-jasa` | Proses dan Jasa | `JASA` | Master / Wilayah (`PROSES_DAN_JASA_MUTASI`) | `override \| spc \| comp.defaultValue` | **Rp 500.000** | **Rp 750.000** | `tarifJasa` | Aktif (R2 & R4) | Ya | Ya |
| `tarik-berkas` | Tarik Berkas | `OPERASIONAL` (`PROSES` di template) | Master Komponen (`TARIK_BERKAS_MUTASI_AS`) | `comp.defaultValue` (Rp 1.000.000) | **Rp 1.000.000** | **Rp 1.000.000** | `samsatAsal` (lokasi) | Aktif (R2 & R4) | Ya | Ya |
| `mutasi-masuk-bpkb` | Mutasi Masuk BPKB | `OPERASIONAL` (`PROSES` di template) | Master Komponen (`MUTASI_MASUK_BPKB_AS`) | `comp.defaultValue` (Rp 1.000.000) | **Rp 1.000.000** | **Rp 1.000.000** | `samsatTujuan` (lokasi) | Aktif (R2 & R4) | Ya | Ya |
| `mutasi-*` (`32` item loket `samsat_operational_tariffs`) | Item Mutasi Keluar (`ASAL`) & Mutasi Masuk (`TUJUAN`) | `OPERASIONAL` | `samsat_operational_tariffs` (eks `samsat_pricing`) + `service_mutasi_components` | Lookup regional `samsatAsal` (`ASAL`) & `samsatTujuan` (`TUJUAN`), fallback `NATIONAL` | `50k` (`cetak-skp`); **`NULL`** (28 item) | Lihat Tabel 15.2.C (`25k–250k`) | Checklist Tab D/E (`BiayaLayanan`) | Sesuai checklist layanan (default nonaktif) | Ya (bila aktif) | Ya |

**4C. Kategori `INSIDENTAL`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `etle` | ETLE | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `buang-nopol` | Buang Nopol | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `stnk-hilang` | STNK Hilang | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `request-nopil` *(Nama R2≠R4 & ID≠BBN/LD)* | R2: `Request Nopil`<br>R4: `Request Nopil Ganjil Acak` | `INSIDENTAL` | Manual | Manual per order *(rekomendasi satukan ke `request-nopol`)* | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `buka-blokir` | Buka Blokir, Absah dan Blokir | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |

---

#### Layanan 5 — Mutasi Luar Daerah (`svc-mut-antar` / `Mutasi LD`)

**5A. Kategori `PAJAK` & `SWDKLLJ` (Sudah 100% Simetris R2 & R4 di OPDB)**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `pkb-tertunggak` | PKB Tertunggak | `PKB` | Rumus (`PKB_TERTUNGGAK_BBN_MUTASI`) | Tunggakan PKB + akumulasi bulanan | Rp 0 | Rp 0 | `pkb` + `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `bbn` | BBN | `BBN` | Rumus / Tab B (`BBN_POKOK`) | `freeBbn ? 0 : bbnkbInput` | Rp 0 | Rp 0 | `bbnkb` + `freeBbn` | Aktif (R2 & R4) | Ya | Ya |
| `pkb-baru` | PKB | `PKB` | Rumus (`PKB_BARU_BBN_MUTASI`) | `b2.pkbDasar` | Rp 0 | Rp 0 | `pkb` | Aktif (R2 & R4) | Ya | Ya |
| `opsen-pkb` | Opsen PKB | `PKB` | Rumus / Tab B (`OPSEN_PKB`) | `opsenPkbInput \| (66% PKB baru per Jabar)` | Rp 0 | Rp 0 | `opsenPkb` + `samsatTujuan` | Aktif (R2 & R4) | Ya | Ya |
| `swdkllj-tertunggak` | SWDKLLJ Tertunggak | `SWDKLLJ` | Rumus (`SWDKLLJ_TERTUNGGAK_BBN_MUTASI`) | `swdklljPokok * tahunTunggakan` | Rp 0 | Rp 0 | `swdkllj` + `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `denda-swdkllj` | Denda SWDKLLJ | `DENDA_SWDKLLJ` | Rumus (`DENDA_SWDKLLJ_BBN_MUTASI`) | Denda SWDKLLJ BBN/Mutasi | Rp 0 | Rp 0 | `pkbBerlakuSd` | Aktif (R2 & R4) | Ya | Ya |
| `swdkllj-masuk` | SWDKLLJ | `SWDKLLJ` | Master (`SWDKLLJ_PAJAK_BARU`) | `swdklljDasar \| comp.defaultValue` | **Rp 97.000** | **Rp 205.000** | `swdkllj` | Aktif (R2 & R4) | Ya | Ya |

**5B. Kategori `ADMIN`, `JASA`, `OPERASIONAL`**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `admin-stnk` | Administrasi STNK | `ADMIN` | Master (`ADMIN_STNK`) | `penerbitanStnk \| comp.defaultValue` | **Rp 100.000** | **Rp 200.000** | `penerbitanStnk` | Aktif (R2 & R4) | Ya | Ya |
| `admin-tnkb` | Administrasi No. Polisi | `ADMIN` | Master (`ADMIN_TNKB`) | `penerbitanTnkb \| comp.defaultValue` | **Rp 60.000** | **Rp 100.000** | `penerbitanTnkb` | Aktif (R2 & R4) | Ya | Ya |
| `proses-dan-jasa` | Proses dan Jasa | `JASA` | Master / Wilayah (`PROSES_DAN_JASA_MUTASI`) | `override \| spc \| comp.defaultValue` | **Rp 500.000** | **Rp 1.500.000** | `tarifJasa` | Aktif (R2 & R4) | Ya | Ya |
| `tarik-berkas` | Tarik Berkas | `OPERASIONAL` (`PROSES` di template) | Master Komponen (`TARIK_BERKAS_MUTASI_LD`) | `comp.defaultValue` (Rp 1.500.000) | **Rp 1.500.000** | **Rp 1.500.000** | `samsatAsal` (lokasi) | Aktif (R2 & R4) | Ya | Ya |
| `mutasi-masuk-bpkb` | Mutasi Masuk BPKB | `OPERASIONAL` (`PROSES` di template) | Master Komponen (`MUTASI_MASUK_BPKB_LD`) | `comp.defaultValue` (Rp 1.500.000) | **Rp 1.500.000** | **Rp 1.500.000** | `samsatTujuan` (lokasi) | Aktif (R2 & R4) | Ya | Ya |
| `mutasi-*` (`32` item loket `samsat_operational_tariffs`) | Item Mutasi Keluar (`ASAL`) & Mutasi Masuk (`TUJUAN`) | `OPERASIONAL` | `samsat_operational_tariffs` + `service_mutasi_components` | Lookup regional `samsatAsal` & `samsatTujuan`, fallback `NATIONAL` | `50k` (`cetak-skp`); **`NULL`** (28 item) | Lihat Tabel 15.2.C (`25k–250k`) | Checklist Tab D/E (`BiayaLayanan`) | Sesuai checklist layanan | Ya (bila aktif) | Ya |

**5C. Kategori `INSIDENTAL` (Sudah 100% Simetris R2 & R4 di OPDB)**
| Canonical ID | Nama | Kategori | Sumber Nilai | Formula | Nominal R2 | Nominal R4 | Input Tab B | Status Aktif | Include in Total | Show in Breakdown |
|---|---|---|---|---|---:|---:|---|---|---|---|
| `stnk-hilang` | STNK Hilang | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `buang-nopol` | Buang Nopol | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `etle` | ETLE | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `kir` | KIR | `INSIDENTAL` | Manual | Manual per order *(uji KIR bila ada)* | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `request-nopol` | Request Nopol | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |
| `buka-blokir` | Buka Blokir, Absah dan Blokir | `INSIDENTAL` | Manual | Manual per order | Rp 0 | Rp 0 | Belum ada di Tab B | Aktif (R2 & R4) | Ya | Ya |

---

#### D. 5 Daftar Khusus Audit Anomali & Konflik Sebelum Migrasi

1. **Daftar Komponen `INSIDENTAL` yang Tidak Ada di R2:**
   - `Tahunan` (`svc-perp-1th`): **`pnbp-nopil`** (`INS-02`, `"PNBP Nopil"`) hanya ada di R4, tidak ada di R2 *(selain `stnk-hilang` R2 yang tercatat salah kategori sebagai `ADM-03 ADMIN`, bukan `INSIDENTAL`)*.
   - `5 Tahunan` (`svc-perp-5th`): **`pnbp-nopil`** (`INS-02`, `"PNBP Nopil"`) hanya ada di R4, tidak ada di R2 *(ditambah `stnk-hilang` R2 salah kategori `ADMIN`)*.
   - `BBN`, `Mutasi AS`, `Mutasi LD`: **Nihil** (semua komponen insidental ada di R2).

2. **Daftar Komponen `INSIDENTAL` yang Tidak Ada di R4:**
   - `Tahunan` (`svc-perp-1th`): **`req-nopol-ganjil-acak`** (`INS-02`, `"REQ NOPOL GANJIL ACAK"`) hanya ada di R2, tidak ada di R4.
   - `5 Tahunan` (`svc-perp-5th`): **`req-nopol-ganjil-acak`** (`INS-02`, `"REQ NOPOL GANJIL ACAK"`) hanya ada di R2, tidak ada di R4.
   - `BBN`, `Mutasi AS`, `Mutasi LD`: **Nihil** (semua komponen insidental ada di R4).

3. **Daftar Komponen yang ID-nya Berbeda Tetapi Fungsinya Sama:**
   - `req-nopol-ganjil-acak` (`Tahunan R2` & `5 Tahunan R2`, `"REQ NOPOL GANJIL ACAK"`) vs `request-nopil` (`Mutasi AS R2` `"Request Nopil"` & `Mutasi AS R4` `"Request Nopil Ganjil Acak"`) vs `request-nopol` (`BBN R2/R4` & `Mutasi LD R2/R4`, `"Request Nopol"`). Ketiganya sama-sama mewakili **biaya permintaan nopol acak / ganjil-genap**, sehingga direkomendasikan bersatu pada 1 ID `request-nopol` (tetap pertahankan pemetaan alias lama untuk baca snapshot historis).

4. **Daftar Komponen yang Namanya Mirip Tetapi Fungsinya Berbeda (Wajib Tetap Terpisah):**
   - **`cetak-skp`** (`ADM-04`, `"Proses dan ACC ID"` — biaya keterlambatan pajak di `Tahunan` & `5 Tahunan`, dikecualikan dari Messenger) **VS** **`mutasi-cetak-skp`** (`MK-12`, `"Cetak SKP"` — biaya loket `Mutasi Keluar` di Samsat Asal yang muncul sebagai task/proses operasional).
   - **`pnbp-nopil`** (`"PNBP Nopil"`, deskripsi *"PNBP nomor pilihan jika ada"* — mengacu penerimaan negara resmi PNBP nomor pilihan) **VS** **`request-nopol` / `req-nopol-ganjil-acak` / `request-nopil`** (*"Request nomor polisi acak/ganjil/genap"* — biaya permintaan/pengurusan pelat nopol).
   - **`mutasi-lok-pembukuan`** (`Mutasi Keluar`, Samsat Asal, Rp 30k) **VS** **`mutasi-lok-pembukuan-masuk`** (`Mutasi Masuk`, Samsat Tujuan, Rp 30k).
   - **`mutasi-lok-tu`** (`Mutasi Keluar`, Samsat Asal, Rp 35k) **VS** **`mutasi-lok-tu-masuk`** (`Mutasi Masuk`, Samsat Tujuan, Rp 35k).
   - **`swdkllj-baru` / `swdkllj-masuk`** (`97k R2 / 205k R4`) **VS** **`swdkllj-pajak-baru`** (`35k R2 / 143k R4`) — berbeda komponen dasar + pro-rata/baru antar kelompok layanan.

5. **Daftar Konflik & Keputusan Bisnis yang Harus Ditetapkan Sebelum Migrasi ERD:**
   1. **Nominal Kanonis `cetak-skp` (`ADM-04`, `"Proses dan ACC ID"`) pasca-pensiun scalar `biayaCetakSkp`:** Tetapkan apakah `Tahunan` memakai `50.000 (R2) / 100.000 (R4)` (nilai komponen saat ini) atau `350.000` (nilai scalar lama yang dipakai `ORD-1126-001`).
   2. **Kebijakan `pnbp-nopil` vs `request-nopol` di `Tahunan` & `5 Tahunan`:** Tetapkan apakah `pnbp-nopil` juga diaktifkan untuk Motor R2, dan apakah `Tahunan`/`5 Tahunan` memisahkan `pnbp-nopil` dan `request-nopol` pada R2 & R4 secara simetris.
   3. **Tarif Motor R2 untuk 28 Item `samsat_pricing` yang Masih `NULL`:** Tetapkan nominal resmi Motor R2 (khususnya `mutasi-cetak-plat`, `mutasi-cetak-stnk`, `mutasi-cf`, dkk.), konfirmasi apakah `mutasi-req-ganjil-genap` diset `is_active = 0` untuk R2 (`R4-only`), serta izin penghapusan 3 item tes (`mutasi-tes`, `mutasi-tes-2` + 1.028 baris regionalnya, `mutasi-tes2`).
   4. **Konflik Kategori `ADMIN` & `PKB` Non-Insidental:**
      - Perbaikan `stnk-hilang` di `Tahunan R2` & `5 Tahunan R2` dari `ADMIN` ke **`INSIDENTAL`** agar simetris R2=R4.
      - Status komponen `jr` (`ADMIN`, saat ini hanya di `Tahunan R4` & `5 Tahunan R4`) dan `by-proses-5-tahunan` (`ADMIN`, hanya di `5 Tahunan R4`): tetap R4-only (`vehicle_scope = 'Mobil'`) atau ditambahkan ke R2?
      - Kehadiran **`opsen-pkb`** (`PKB`) di `Mutasi AS R2` (absen di OPDB R2, ada di R4), `Tahunan` (absen di OPDB `estimation_templates`), serta **`opsen-bbnkb`** (`BBN`) di `BBN` (ada di `defaultTemplates.ts`, absen di OPDB).
      - Kebijakan pembulatan Public Estimator vs Internal (`Tax-only` vs `Grand Total`), input `njkb`, & default `freeBbn`.

