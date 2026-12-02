# SUN89 — Active Samsat Component Synchronization Regression Fix Report

**Tanggal:** 2026-11-27  
**Branch:** `chore/repository-cleanup`  
**HEAD Commit:** `747fca170e7a2412205d27520dd2efb81f68fd7e`  
**Verdict:** **PASS**

---

## 1. Ringkasan Akar Masalah (Root Cause)

Kegagalan `tests/active-samsat-component-sync.test.ts` (sebelumnya **2/4 PASS, 2 FAIL** pada subtest ke-3 di baris `318`: `assert.ok(inactiveAdd.error?.includes("nonaktif"))`) disebabkan oleh kombinasi dua masalah:

1. **Urutan validasi terbalik + guard terkunci ganda pada `addSamsatComponentToOrder` (`src/app/data/messengerTaskAdapter.ts`):**
   - Pengecekan duplikasi (`isDuplicate`) terhadap `currentMap` yang dihidrasi oleh `hydrateCurrentMapFromMerged(order)` (termasuk komponen template ter-merge) sebelumnya berjalan **sebelum** pengecekan `matchedMaster` dan `isEligibleActiveSamsatComponent(matchedMaster, { vehicleType })`.
   - Akibatnya, ketika komponen master sudah dinonaktifkan tetapi masih hadir pada hasil merge/template order, percobaan `addSamsatComponentToOrder` mengembalikan error `"Komponen ... sudah ada pada proses Samsat order ini."` alih-alih `"Komponen ... sedang nonaktif di Harga Dasar Samsat dan tidak dapat ditambahkan."`.
   - Selain itu, terdapat blok `if (isOrderSamsatLocked(order))` kedua yang identik dan unreachable tepat setelah blok `if (isOrderSamsatLocked(order))` pertama (`L4055-4060`).

2. **Kebocoran wiring provider & stale cache pada `tests/active-samsat-component-sync.test.ts`:**
   - Suite hanya mengarahkan `pricingRepository` ke server uji terisolasi (`ApiPricingProvider` ke `${baseUrl}/api`), tetapi **tidak** mengarahkan `orderRepository` ke `ApiOrderProvider` maupun memperbarui `APP_CONFIG.apiBaseUrl`.
   - Selain itu, `orderStore.initFromApi()` dipanggil **sebelum** `dbOrderRepository.updateOrder(createdOrderNo, ...)` menugaskan `samsatMessengerId`, `samsatStatus: "Sedang Proses Samsat"`, `currentStep: 4`, dan `taskAcceptance`, lalu diikuti panggilan `orderStore.upsertOrderFromServer?.(...)` yang tidak ada pada `OrderStore`.
   - Saat runtime lokal (`npm run dev:all` pada `:3001`) aktif, `orderStore.initFromApi()` memuat `ORD-1126-001` dari `http://localhost:3001/api` (yang dimiliki `EMP-0002`), sehingga `addSamsatComponentToOrder` terblokir di `checkTaskOwnership` (`"Akses ditolak: Tugas Proses Samsat pada order ORD-1126-001 bukan penugasan aktif Anda."`) sebelum mencapai validasi komponen nonaktif.

---

## 2. Perubahan Kode yang Diterapkan

### A. `src/app/data/messengerTaskAdapter.ts`
1. **Penghapusan guard `isOrderSamsatLocked(order)` ganda yang redundan (`L4055-4060`):**
   - Satu-satunya guard `if (isOrderSamsatLocked(order))` dipertahankan tepat setelah `checkTaskOwnership(order, user)`, dengan pesan kanonis `"Order sudah terverifikasi / selesai sehingga komponen Samsat tidak dapat dimodifikasi."`.
2. **Urutan ulang validasi status aktif komponen master sebelum pemeriksaan duplikasi (`L4106-4152`):**
   - Lookup `matchedMaster` dari `pricingStore.getMasterPricingItems()` dan validasi `!isEligibleActiveSamsatComponent(matchedMaster, { vehicleType })` dijalankan **sebelum** `hydrateCurrentMapFromMerged(order)` dan `isDuplicate`.
   - Komponen aktif tetap melewati pengecekan `isDuplicate` terhadap `currentMap` dan `mergedList` seperti sebelumnya.
   - Tidak ada perubahan pada Stage 5, Finance, Kas Kantor, invoice guard, perhitungan harga, maupun modul lain.

### B. `tests/active-samsat-component-sync.test.ts`
1. Menghubungkan `orderRepository.setProvider(new ApiOrderProvider(...))` ke `${baseUrl}/api` dan `APP_CONFIG.apiBaseUrl = "${baseUrl}/api"`, serta memulihkan provider/config/timer (`apiOrderProvider.destroy()`, `liveSyncManager.heartbeatTimer`) di `t.after(...)`.
2. Memanggil `await orderStore.initFromApi()` **setelah** `dbOrderRepository.updateOrder(createdOrderNo, ...)` dan memastikan order terisolasi termuat di `orderStore` dengan `assert.ok(orderStore.getOrderByNo(createdOrderNo), ...)`.
3. Seluruh assertion fungsional dan pesan error (termasuk `inactiveAdd.error?.includes("nonaktif")`) dipertahankan utuh tanpa pelemahan atau penghapusan.

---

## 3. Dampak Terhadap Validasi Komponen Aktif / Nonaktif & Non-Regresi Stage 5

- **Komponen master nonaktif (`active: false` / `isActive: false`):** selalu ditolak dengan pesan yang memuat `"nonaktif"` meskipun nama komponen ada pada template ter-merge order (`Mutasi Masuk` / `Mutasi Keluar`).
- **Komponen master aktif yang duplikat:** tetap lolos validasi `isEligibleActiveSamsatComponent` lalu ditolak secara deterministik oleh `isDuplicate` dengan pesan `"sudah ada"`.
- **Guard order terkunci:** seluruh guard `isOrderSamsatLocked(order)` dan pre-start `samsatStatus` tetap aktif tanpa perubahan perilaku.
- **Stage 5 & Finance:** tidak ada satu baris pun di alur Stage 5, `stageCostProjection.ts`, `orderService.ts`, invoice verification, profit, atau Kas Kantor yang diubah; seluruh suite terkait lulus penuh.

---

## 4. Hasil Validasi Aktual (Pasca Edit Terakhir)

Semua eksekusi test dilakukan menggunakan isolated test runner (`node scripts/run-test-isolated.cjs`) terhadap database sementara di `os.tmpdir()`:

| Pemeriksaan | Hasil Aktual | Detail Output |
| --- | --- | --- |
| `tests/active-samsat-component-sync.test.ts` | **PASS (4/4)** | `# tests 4, # pass 4, # fail 0, exit: 0` (4.41s) |
| `tests/biaya-layanan-messenger-component-sync.test.ts` | **PASS (10/10)** | `# tests 10, # pass 10, # fail 0, exit: 0` (11.01s) |
| `tests/messenger-samsat-estimation-component-sync.test.ts` | **PASS (2/2)** | `# tests 2, # pass 2, # fail 0, exit: 0` (4.72s) |
| `tests/order-cost-verification-invoice-guard.test.ts` | **PASS (6/6)** | `# tests 6, # pass 6, # fail 0, exit: 0` (2.39s) |
| `npx tsc --noEmit` | **PASS** | `TSC_EXIT=0` (0 errors) |
| `npm run build` | **PASS** | `BUILD_EXIT=0` (`dist/` via Vite 6.3.5 dalam 13.66s + `dist-server/server.mjs` 1.8mb) |

---

## 5. Keselamatan Repository & Integritas Database

- **Branch aktif:** `chore/repository-cleanup`
- **HEAD commit:** `747fca170e7a2412205d27520dd2efb81f68fd7e`
- **OPDB (`server/data/database.sqlite`) SHA-256:**
  - **Pre-edit:** `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2`
  - **Post-edit:** `1A32BF462AE31D4B5B4795AD5DC887818378C3A2CB88CE63BB057B7051429EB2` (identik, tidak tersentuh)
- **Konfirmasi Git:** Tidak ada `git commit`, `git push`, `git reset`, `git stash`, maupun `git revert` yang dijalankan. Perubahan lokal eksisting tetap utuh dan runtime daemon lokal (`npm run dev:all`) tetap berjalan tanpa gangguan.

---

## 6. Final Verdict

**PASS** — Regresi pada `tests/active-samsat-component-sync.test.ts` teratasi penuh (`4/4 PASS`), seluruh regression suite terkait lulus 100%, `npx tsc --noEmit` dan `npm run build` bersih, serta OPDB dan alur Stage 5 Finance tetap terlindungi tanpa regresi.
