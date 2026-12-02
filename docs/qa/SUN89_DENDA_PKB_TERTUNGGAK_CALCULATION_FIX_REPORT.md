# SUN89 QA Report — Fix Denda PKB Tertunggak Rounding & Reuse Denda PKB Pajak Baru Method

Tanggal Verifikasi: `2026-11-27`  
Target Alur: `Order → Buat Order → Cara Perhitungan & Penjelasan Pajak → Denda PKB Tertunggak`

---

## 1. Analisis Implementasi Sebelumnya — `Denda PKB Pajak Baru`
Sebelum refaktorisasi bersama:
- **Sumber:** `BUILTIN_RULE_HANDLERS.DENDA_PKB_PAJAK_BARU` pada [estimationEngine.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/estimationEngine.ts) serta duplikasi fallback di [CalculationExplanationModal.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/estimation/CalculationExplanationModal.tsx).
- **Alur perhitungan:**
  1. Jika `programSamsat` (trimmed lowercase) === `"free biaya denda"`, mengembalikan `0`.
  2. Menggunakan basis pokok `pkbDasar` (PKB tahun berjalan), `koefisienDenda` dari template aktif (default `0.48`), `pembagi = template.pembagiBulan || 12`, dan `bulanTunggakan` hasil `calculateOverdueDuration` (+5 bulan penyesuaian khusus Motor Tahunan/5 Tahunan bila `isDelay`).
  3. Menghitung presisi penuh tanpa pembulatan antara: `raw = (pkbDasar * koefisienDenda / pembagi) * bulanTunggakan`.
  4. Pembulatan akhir menggunakan `Math.ceil(raw / pembulatan) * pembulatan` dengan `pembulatan = FIXED_ROUNDING_INCREMENT` (`1000`, setelah mengabaikan `kelipatanPembulatan` legacy).

## 2. Analisis Implementasi Sebelumnya — `Denda PKB Tertunggak`
- **Sumber:** `BUILTIN_RULE_HANDLERS.DENDA_PKB_TERTUNGGAK` pada [estimationEngine.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/estimationEngine.ts) dan [CalculationExplanationModal.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/estimation/CalculationExplanationModal.tsx).
- **Perilaku lama sebelum perbaikan:**
  - Fungsi terpisah menghitung `pkbTertunggak = ctx.pkbDasar * ctx.tahunTunggakan` lalu `raw = pkbTertunggak * ctx.template.koefisienDenda`.
  - Sebelum integrasi `FIXED_ROUNDING_INCREMENT`, baik mesin estimasi maupun `CalculationExplanationModal.tsx` menggunakan `template.kelipatanPembulatan` yang pada record OPDB `template-pajak-tahunan-r2` masih menyimpan `500` (`koefisienDenda: 0.48`, `pembagiBulan: 10`), sehingga `PKB 51.000` (`raw = 24.480`) dibulatkan ke kelipatan `Rp 500` menjadi `Rp 24.500` serta menampilkan penjelasan `kelipatan Rp 500` yang usang.
  - [CalculationExplanationModal.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/estimation/CalculationExplanationModal.tsx) dan [publicPricingEstimator.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/publicPricingEstimator.ts) (baris `580`) sebelumnya masih menduplikasi formula/pembulatan secara terpisah.

## 3. Perbedaan Eksak Formula & Durasi
| Aspek | `Denda PKB Pajak Baru` | `Denda PKB Tertunggak` |
|---|---|---|
| Basis PKB | `pkbDasar` (PKB 1 tahun berjalan) | `PKB Tertunggak = pkbDasar × tahunTunggakan` (pokok PKB tahun menunggak) |
| Durasi | `bulanTunggakan` bulan (+5 bln offset Motor bila terlambat) | `tahunTunggakan` tahun penuh menunggak (dalam basis `PKB Tertunggak`) |
| Pembagi / Divisor | `pembagiBulan \|\| 12` (proporsi bulanan) | `1` (periode tahun penuh utuh; menghindari distorsi bila `pembagiBulan = 10` pada R2) |
| Koefisien & Program | `koefisienDenda`, bebas denda -> `0` | `koefisienDenda`, bebas denda -> `0` |
| Pembulatan Akhir | `roundUpToRp1000(raw)` -> kelipatan atas `Rp 1.000` | `roundUpToRp1000(raw)` -> kelipatan atas `Rp 1.000` |

## 4. Metode Perhitungan Bersama yang Digunakan Ulang
Diekspor pada [estimationEngine.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/estimationEngine.ts):
- `roundUpToRp1000(rawAmount)`: mengembalikan `0` untuk nilai non-positif / non-finite, dan `Math.ceil(rawAmount / 1000) * 1000` untuk nilai positif.
- `calculatePkbPenalty({ pkbBase, koefisienDenda, durationUnits, divisor, programSamsat })`:
  1. Memeriksa `"free biaya denda"` -> `0`.
  2. Menjaga nilai nol/negatif tetap `0`.
  3. Menghitung `raw = ((pkbBase * koefisienDenda) / divisor) * durationUnits` pada presisi floating-point penuh (tanpa pembulatan antara).
  4. Membulatkan hasil akhir via `roundUpToRp1000(raw)`.
- Kedua handler (`DENDA_PKB_TERTUNGGAK` & `DENDA_PKB_PAJAK_BARU`) di [estimationEngine.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/domain/estimation/estimationEngine.ts) maupun fallback di [CalculationExplanationModal.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/estimation/CalculationExplanationModal.tsx) kini memanggil `calculatePkbPenalty` secara langsung. Selain itu [publicPricingEstimator.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/publicPricingEstimator.ts) baris `580` diperbaiki agar memakai `FIXED_ROUNDING_INCREMENT` (`1000`).

## 5. Verifikasi Pembulatan Ceiling `Rp 1.000`
Seluruh titik batas pada spesifikasi telah diuji deterministik oleh `roundUpToRp1000`:
- `0 -> 0`
- `1 -> 1.000`
- `24.000 -> 24.000`
- `24.001 -> 25.000`
- `24.500 -> 25.000`
- `24.999 -> 25.000`
- `25.000 -> 25.000`
- `25.001 -> 26.000`
- `99.999 -> 100.000`

## 6. Contoh Perhitungan Sebelum vs Sesudah
1. **Motor (R2) — PKB `Rp 51.000`, Terlambat `1 Tahun 3 Bulan`, `koefisienDenda = 48%` (template DB R2 menyimpan `kelipatanPembulatan: 500`):**
   - `PKB Tertunggak = 51.000 × 1 = Rp 51.000`
   - Nilai mentah: `51.000 × 48% = Rp 24.480`
   - **Sebelum (kelipatan Rp 500 legacy):** `Rp 24.500`
   - **Sesudah (ceiling tetap Rp 1.000 + `calculatePkbPenalty`):** **`Rp 25.000`**
2. **Mobil (R4) — PKB `Rp 3.964.000`, Terlambat `3 Tahun 0 Bulan` (per `2026-11-27`), `koefisienDenda = 48%`:**
   - `PKB Tertunggak = 3.964.000 × 3 = Rp 11.892.000`
   - Nilai mentah: `11.892.000 × 48% = Rp 5.708.160`
   - **Sesudah (`calculatePkbPenalty` + `roundUpToRp1000`):** **`Rp 5.709.000`**

## 7. Hasil Unit, Parity & Regression Tests (Terisolasi SQLite)
Dijalankan via `node scripts/run-test-isolated.cjs` (**7/7 suite PASS, `Failed: 0`**):
- [denda-pkb-tertunggak-calculation.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/denda-pkb-tertunggak-calculation.test.ts): **5/5 PASS** (seluruh 9 edge case rounding Rp 1.000, parity 1 tahun `DENDA_PKB_PAJAK_BARU` vs `DENDA_PKB_TERTUNGGAK`, pemisahan basis tertunggak vs baru, penghapusan teks `Rp 500`, R2/R4 reference intact).
- [buat-order-r4-estimation.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/buat-order-r4-estimation.test.ts): **7/7 PASS**.
- [buat-order-r2-estimation.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/buat-order-r2-estimation.test.ts): **3/3 PASS**.
- [estimation-extended.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/estimation-extended.test.ts): **PASS**.
- [public-pricing-sync.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/public-pricing-sync.test.ts): **6/6 PASS**.
- [opsen-general-rules-and-fixed-rounding.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/opsen-general-rules-and-fixed-rounding.test.ts): **7/7 PASS**.
- [app-hooks-consistency.test.ts](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/tests/app-hooks-consistency.test.ts): **3/3 PASS**.

## 8. Screenshot Verifikasi Browser (`http://127.0.0.1:4191`, Console & Network Error: `0`)
- **Motor (R2) Step 2 Buat Order — `Denda PKB Tertunggak = Rp 25.000`:** [r2_buat_order_breakdown.png](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/860181a2-15c7-4a9c-8c2e-bbdf06e11515/r2_buat_order_breakdown.png)
- **Motor (R2) Modal `Cara Perhitungan & Penjelasan Pajak — Denda PKB Tertunggak` (`Rp 25.000`, tanpa teks `Rp 500`):** [r2_denda_pkb_tertunggak_modal.png](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/860181a2-15c7-4a9c-8c2e-bbdf06e11515/r2_denda_pkb_tertunggak_modal.png)
- **Mobil (R4) Modal `Cara Perhitungan & Penjelasan Pajak — Denda PKB Tertunggak` (`Rp 5.709.000`):** [final_step_20.png](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/browser_evidence/860181a2-15c7-4a9c-8c2e-bbdf06e11515/final_step_20.png)

## 9. Hasil Production Build
- `npm run build` (`vite build && node scripts/build-server.mjs`): **PASS** (exit code `0`, `dist/assets/` & `dist-server/server.mjs` terkompilasi bersih).

## 10. Integritas Database Operasional (OPDB)
- Runtime `http://localhost:3001/api/health/live`, `/api/health/ready`, serta proxy `http://localhost:3000/api/health/*`: **200 OK**.
- File [database.sqlite](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/data/database.sqlite): `SIZE: 5959680`, `MTIME: 2026-11-27T04:18:19.162Z`, `SHA256: 7642abf4471261d28256a269f1984055fa05c9438493d51118683e17b0b58a6d` — identik 100% tanpa mutasi selama implementasi dan verifikasi.
