# 48 — Logika Bisnis Harga, Estimasi & Kalkulasi Biaya (*Pricing, Estimation & Cost Calculation*)

> **Basis Bukti:** Inspeksi statis [`src/domain/pricing/pricingResolver.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/pricing/pricingResolver.ts), [`src/domain/estimation/estimationEngine.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/estimationEngine.ts), [`src/domain/estimation/excelDateUtils.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/excelDateUtils.ts), [`src/domain/estimation/defaultTemplates.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/defaultTemplates.ts), [`server/src/utils/publicPricingEstimator.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/publicPricingEstimator.ts), [`server/src/utils/pricingSanityCheck.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/pricingSanityCheck.ts), [`server/src/repositories/dbPricingRepository.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/repositories/dbPricingRepository.ts), [`src/app/data/pricingStore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/data/pricingStore.ts), dan [`src/app/components/BuatOrder.tsx`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/BuatOrder.tsx).

---

## 1. Sumber Harga, *Precedence* Tarif 4-Gerbang, & Biaya Layanan

### 1.1 Diagram Alur Resolusi Harga & Kalkulasi (*Calculation Flow*)
```mermaid
flowchart TB
    IN["Input Order / Simulasi (serviceId, samsatAsal, samsatTujuan, vehicleType, metodeLayanan, pkbDasar, dueDate)"] --> FEE["resolveServiceFee: Special Service (TIDAK ADA KTP) -> Inactive Check -> Explicit Override -> Standard/Template Baseline"]
    IN --> TARIFF["resolveTariff (4-Gate Precedence): 1. Destination Pending -> 2. Master Active? -> 3. Samsat Operational Override -> 4. National Default (R2 fallback ke R4 jika R2 null)"]
    IN --> DUR["calculateOverdueDuration (Excel DATEDIF + monthOffset R2/Jabar)"]
    FEE --> TMPL["buildSyncedTemplate + calculateEstimation (estimationEngine + kelipatanPembulatan 1000)"]
    DUR --> TMPL
    TARIFF --> COMP["resolveActiveServiceComponents (ASAL / TUJUAN / STANDARD)"]
    TMPL --> PATH{"Jalur Eksekusi?"}
    COMP --> PATH
    PATH -- "Public API (GET /pricing & POST /public/orders)" --> PUB["publicPricingEstimator: Jumlahkan semua lalu Math.ceil ke 1000 -> roundingDelta masuk totalBiayaSamsat (Otoritatif)"]
    PATH -- "Admin SPA (BuatOrder & POST /orders)" --> ADM["BuatOrder: totalEstimasi bulat + courier/custom/Samsat tanpa bulat ulang -> Backend cek pricingSanityCheck (totalBiaya>0; floor PKB & 20k hanya warning!)"]
```

### 1.2 *Precedence* Tarif Operasional Samsat (`resolveTariff`, `pricingResolver.ts:40–240`)
Untuk setiap komponen di `samsat_pricing`, harga diselesaikan berurutan melewati gerbang berikut:
1. **Ekstraksi Default & Flag Kendaraan (`L51–77`):** Untuk `"Motor"` (R2), memakai `basePriceR2`/`biayaDasarR2` bila ada; jika `null`/`undefined`, jatuh (*fallback*) ke `basePrice`/`biayaDasar` milik `"Mobil"` (R4). Hal sama berlaku untuk `activeR2`/`isActiveR2` terhadap `active`/`isActive`.
2. **Gerbang Tujuan (`PENDING_DESTINATION`, `L80–101`):** Untuk kategori `"Mutasi Masuk"` (`TUJUAN`) ketika `samsatTujuanId` kosong/`"-"`, mengembalikan `effectivePrice: null, source: "NONE"`.
3. **Gerbang Master Katalog (`L104–142`):** Jika item tidak ada (`NOT_CONFIGURED`) atau nonaktif (`!isMasterActive` -> `DISABLED_ITEM`), menimpa/mengabaikan seluruh *override* daerah.
4. **Gerbang Override Operasional Samsat (`L145–196`):** Bila terdapat baris `samsat_operational_tariffs` untuk `(samsat_id, pricing_item_id, tipe_kendaraan)`:
   - Non-finite / negatif / non-integer -> *fail-closed* `CORRUPTED_OVERRIDE` (`effectivePrice: null`).
   - Jika `is_active === 1`, memakai `nominal` override (`source: "OVERRIDE"`, `isExplicitZero: nominal === 0`). Jika `is_active === 0`, lanjut ke Default Nasional.
5. **Gerbang Default Nasional (`L199–239`):** Jika `isConfigured !== false` dan `nationalDefaultPrice >= 0`, memakai nilai nasional (`source: "DEFAULT"`), selain itu `NOT_CONFIGURED`.

### 1.3 Resolusi Biaya Jasa (`resolveServiceFee`, `pricingResolver.ts:266–385`) & Replikasi Massal
- **Baseline Standar R4/R2 (`SERVICE_STANDARD_BASELINES`, `L266–278`):** Tahunan (`250k`/`200k`), 5 Tahunan (`500k`/`300k`), Mutasi Antar Samsat (`800k`/`500k`), Mutasi Luar Daerah (`1.500k`/`500k`), Balik Nama (`1.200k`/`750k`), Tarik Berkas (`600k`/`400k`), Duplikat STNK (`350k`/`200k`), Lainnya (`300k`/`200k`); kurir standar semua `50.000`. Jika tidak cocok, *fallback* `1.500k` (Mobil) / `500k` (Motor). *(Catatan: `SERVICE_CANONICAL_BASELINES` di `dbPricingRepository.ts` & `pricingStore.ts` hanya menyimpan nilai R4, sedangkan tabel `biaya_layanan` di `seed.ts:584–592` adalah warisan mati dengan angka lama dan `opsen_pkb_daerah: 0.66`.)*
- **Prioritas `resolveServiceFee`:** Khusus `"TIDAK ADA KTP"` -> pakai nominal/toggle Pengurusan Khusus -> cek toggle aktif jasa R2/R4 (`0` jika nonaktif) -> `isCustom` / nilai berbeda dari baseline (`OVERRIDE`) -> `cfgJasa ?? baseline ?? templateBiayaJasa ?? 0`. Jika `biayaJasaR2` tidak diisi pada *custom config*, dihitung `Math.round(biayaJasa * 0.5)`.
- **Mode Antar Jemput & Replikasi Massal (`batchReplicateServicePricing`, `dbPricingRepository.ts:482–752`):**
  - `antarJemputMode` (`"Antar & Jemput" | "Antar Saja" | "Jemput Saja"`) murni **label operasional** dan **tidak membagi atau mengubah nominal `biayaAntarJemput`**.
  - Kebijakan `"PRESERVE_EXISTING_CUSTOM"` melewati setiap Samsat di mana `isCustomOffice` bernilai true (terkecuali replikasi hanya mencentang `applyKomponenSamsat`).

---

## 2. Katalog Lengkap Formula Estimasi & Pajak (`estimationEngine.ts` & Estimators)

Seluruh formula di bawah diverifikasi langsung dari `excelDateUtils.ts`, `estimationEngine.ts`, `defaultTemplates.ts`, `BuatOrder.tsx`, `pricingStore.ts`, `publicPricingEstimator.ts`, dan `pricingSanityCheck.ts`:

| Formula ID | Formula Aktual | Input Utama | Source Evidence | Condition / Catatan |
|---|---|---|---|---|
| **`EST-DUR-01`** | `years` & `months` via kalender penuh `DATEDIF`, jika `hasExtraDays` (`MD > 0`) maka `totalMonths = months + 1`; jika `12`, `years += 1, months = 0`. `isDelay = years > 0 \|\| months > 0`.<br>`bulanTunggakan = isDelay ? months + monthOffset : 0` (`monthOffset`: `5` Tahunan/5Th Motor, `1` Mutasi AS Motor / BBN Mobil Jabar, `2` Mutasi LD Motor, else `0`). | `pkbBerlakuSd`, `today`, `serviceType`, `vehicleType`, `wilayahAsal/Tujuan` | `excelDateUtils.ts:90–153`, `estimationEngine.ts:341–364` | `Tepat jika dueIso >= today`. `isJabar` = false bila mengandung `"dki"`/`"jakarta"`, true bila mengandung `"jabar" \| "jawa barat" \| "bogor" \| "bekasi" \| "depok"` (`checkIsJabar` cek tujuan dulu baru asal). |
| **`EST-PKB-01`** | `PKB_TERTUNGGAK`: `pkbDasar * tahunTunggakan`<br>`PAJAK_BARU`: `pkbDasar` | `pkbDasar`, `tahunTunggakan` | `estimationEngine.ts:69–76` | Berlaku pada template Tahunan & 5 Tahunan. |
| **`EST-PKB-02`** | `PKB_TERTUNGGAK_BBN_MUTASI`:<br>- Jika `Mutasi & Motor`: `Math.ceil((pkbDasar*Y + pkbDasar*k*Y + (pkbDasar/12)*M + (pkbDasar*k/12)*M) / 1000) * 1000`<br>- Lainnya: `Math.ceil((pkbDasar*Y + (pkbDasar/12)*M) / 1000) * 1000` | `pkbDasar`, `Y = tahunTunggakan`, `M = bulanTunggakan`, `k = koefisienDenda` | `estimationEngine.ts:152–168` | `0` jika `pkbDasar === 0` atau `(Y===0 && M===0)`. Pada `Mutasi & Motor`, denda PKB digabung ke pos ini! |
| **`EST-PKB-03`** | `PKB_BARU_BBN_MUTASI` & `OPSEN_PKB`:<br>- `isJabar === true`:<br>`pkbBaru = ceil(ceil(pkbDasar*0.6 / 1000)*1000 * 1.2 / 1000) * 1000`<br>`opsenPkb = ceil(ceil(pkbDasar*0.4 / 1000)*1000 * 1.2 / 1000) * 1000`<br>- Non-Jabar: `pkbBaru = pkbDasar`, `opsenPkb = 0` | `pkbDasar`, `isJabar` | `estimationEngine.ts:246–263` | **Anomali:** `DEFAULT_R2_MUTASI_AS_TEMPLATE` tidak memiliki komponen `opsen-pkb` (`defaultTemplates.ts:1773–1985`). |
| **`EST-DND-01`** | `DENDA_PKB_TERTUNGGAK`: `ceil(((pkbDasar * Y) * k) / P) * P`<br>`DENDA_PKB_PAJAK_BARU`: `ceil(((pkbDasar * k / pembagiBulan) * M) / P) * P`<br>`DENDA_PKB_BBN_MUTASI`: `(pkbDasar * k)*Y + (monthBase * k / pembagiBulan)*M` dibulatkan ke atas kelipatan `P` (`monthBase = isJabar ? pkbBaru_60_12 : pkbDasar`) | `pkbDasar`, `k = 0.48` (def), `pembagiBulan = 12`, `P = kelipatanPembulatan` (`1000`) | `estimationEngine.ts:79–96, 171–194` | `0` bila `programSamsat === "FREE Biaya Denda"`, atau `Mutasi & Motor` pada handler BBN/Mutasi (sudah masuk `EST-PKB-02`). |
| **`EST-SWD-01`** | `SWDKLLJ_TERTUNGGAK`: `swdklljPokok * Y` (`143k` R4, `35k` R2)<br>`SWDKLLJ_PAJAK_BARU`: `swdklljPokok` (`143k/35k` atau `205k/97k` BBN/Mutasi)<br>`SWDKLLJ_TERTUNGGAK_BBN_MUTASI`: jika `Mutasi` (`Mobil ? 0 : (Y===0 ? 1 : Y+(M>0?1:0)) * rate`); jika `Balik Nama` (`rawSwd = Y+(M>0?1:0)`, `telatSwd = Mobil && isJabar ? rawSwd : max(0, rawSwd-1)`, hasil `rate * telatSwd`) | `swdklljPokok`, `Y`, `M = bulanKalender`, `serviceType`, `vehicleType`, `isJabar` | `estimationEngine.ts:99–106, 197–215` | `rate = Mobil ? 143000 : 35000`. |
| **`EST-SWD-02`** | `DENDA_SWDKLLJ_TERTUNGGAK`: `Y > 0 ? dendaSwdPokok * Y : 0`<br>`DENDA_SWDKLLJ_PAJAK_BARU`: `M > 0 ? dendaSwdPokok : 0`<br>`DENDA_SWDKLLJ_BBN_MUTASI`: `telatSwd * (Mobil ? 100000 : 32000)` | `dendaSwdklljPokok` (`100k` R4, `32k` R2), `Y`, `M`, `telatSwd` | `estimationEngine.ts:109–116, 218–235` | **Tidak dihapuskan** oleh program `"FREE Biaya Denda"`. |
| **`EST-ADM-01`** | `ADMIN_STNK`: `Tahunan ? 0 : (adminStnk ?? 200k/100k)`<br>`ADMIN_TNKB`: `Tahunan ? 0 : (adminTnkb ?? 100k/60k)`<br>`CETAK_SKP`: `(Y + M) > 0 ? biayaCetakSkp : 0` (`100k/50k`, `0` BBN/Mutasi)<br>`BBN_POKOK`: `freeBbn !== false ? 0 : (njkb > 0 ? ceil(njkb*0.01) : ceil((pkbDasar*2/3)/1000)*1000)` | `serviceType`, `vehicleType`, `Y`, `M`, `freeBbn`, `njkb` | `estimationEngine.ts:119–139, 238–243` | Konstanta proses: `TARIK_BERKAS_MUTASI_AS=1000k`, `_LD=1500k`, `MUTASI_MASUK_BPKB_AS=1000k`, `_LD=1500k`, `BIAYA_PROSES_BBN=1000k`, `ACC_ID` dievaluasi terpisah (`TIDAK ADA KTP`) & **tidak masuk** `totalEstimasi`. |
| **`EST-TOT-TMPL`** | `totalEstimasi = Math.ceil(sum(active & includesInTotal items) / P) * P` | Komponen template aktif | `estimationEngine.ts:459–460` | Pembulatan `P = template.kelipatanPembulatan \|\| 1000`. |
| **`EST-PUB-TOT`** | `rawBiayaSamsat = pkb + dendaPkb + swdTotal + dendaSwd + adminProses + extraSamsatComponents`<br>`rawTotal = biayaJasa + antarJemput + biayaLainnya + rawBiayaSamsat`<br>`roundedTotal = ceil(rawTotal / P) * P`<br>`roundingDelta = max(0, roundedTotal - rawTotal)`<br>`totalBiayaSamsat = rawBiayaSamsat + roundingDelta` | Semua komponen publik | `publicPricingEstimator.ts:588–605` | **Otoritatif untuk Public API:** `roundingDelta` dimasukkan ke `totalBiayaSamsat`; `biayaJasa + antarJemput + biayaLainnya + totalBiayaSamsat === roundedTotal`. |
| **`EST-ADM-TOT`** | **Template (`BuatOrder.tsx`):** `grandTotal = estimationResult.totalEstimasi + courierFee + totalKustomFees + totalSamsatComponents`.<br>**Non-template (`pricingStore.calculateOrderCost`):** `sum(breakdown.amount)` *(tanpa pembulatan 1000)*. | Hasil template + kurir + biaya lainnya + komponen Samsat | `BuatOrder.tsx:654–655, 770–771, 895–900`, `pricingStore.ts:3576–3830` | Tahunan R4/R2 di `BuatOrder` hanya memasukkan `cetak-skp` ke `biayaSamsat` (mengabaikan `jr`/`stnk-hilang`); tidak mengirim root `biayaLainnya` (`BL-DISC-07`, `BL-DISC-08`). |
| **`EST-SAN-01`** | **Validasi Order (`validateOrderPricingSanity`):** Wajib `totalBiaya > 0`, `biayaJasa >= 0`, `biayaSamsat >= 0`, `biayaAntarJemput >= 0`.<br>Batas PKB (`totalBiaya < pkb * 0.9`) & `MIN_OFFICE_FEE = 20_000` (`pkb <= 0 && totalBiaya < 20_000`) mengembalikan `isValid: true` + `warningMessage`. | Payload order admin `POST /api/orders` | `pricingSanityCheck.ts:41–212`, `orderService.ts:601–609` | **Tidak memblokir (`non-blocking warning only`)** meski docblock komentar menyebut `PRICING_MANIPULATION_DETECTED` (`BL-DISC-13`). |
| **`EST-PRM-01`** | **Promo / Diskon (`kodePromo`):** Tidak ada pengurang nominal. | `kodePromo: string` | `orderService.ts:903`, `orderStore.ts:489` | Hanya disimpan sebagai string metadata (`BL-DISC-14`). |

---

## 3. Ringkasan Diskrepansi Utama Kalkulasi Harga (`BL-DISC-07` s.d. `BL-DISC-14`)

1. **Perbedaan Atribusi `roundingDelta` & Pembulatan (`BL-DISC-07`):** `publicPricingEstimator.ts` membulatkan total gabungan dan menampung selisih pembulatan di `totalBiayaSamsat`, sedangkan `BuatOrder.tsx` membulatkan `estimationResult.totalEstimasi` terlebih dahulu sebelum menjumlahkan kurir & komponen daerah, dan `pricingStore.calculateOrderCost` tidak membulatkan sama sekali.
2. **Item `ADMIN` Tahunan & Field `biayaLainnya` (`BL-DISC-08`):** `BuatOrder.tsx` mengecualikan `jr` & `stnk-hilang` dari `biayaSamsat` tahunan serta tidak meneruskan total `biayaLainnya` ke field akar order (`orders` menyimpan `biayaLainnya: 0` sementara `costBreakdown` memuat item kustom).
3. **Konfigurasi, Template & Sanitasi (`BL-DISC-09` – `BL-DISC-14`):** `allowServiceWideFallback`, `allowExplicitZero`, deduplikasi `rincianResmi`, `includesInTotal`, `isCustomOffice` di `batchReplicate`, absennya `opsen-pkb` di `DEFAULT_R2_MUTASI_AS_TEMPLATE`, `MIN_OFFICE_FEE` non-blocking, serta `kodePromo` tanpa potongan harga menciptakan variasi angka antara UI estimator, `BuatOrder`, dan API publik.
