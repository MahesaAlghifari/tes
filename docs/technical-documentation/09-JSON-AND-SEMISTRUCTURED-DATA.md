# 09 — Data JSON & Semi-Terstruktur (*JSON & Semi-Structured Data*)

> **Basis Bukti:** Inspeksi definisi kolom `schema.ts`, tipe domain `src/domain/*`, repository `server/src/repositories/*.ts`, dan layanan backend `server/src/services/*.ts`. Tidak ada pembacaan isi database operasional.

---

## 1. Ringkasan Kolom JSON / Serialized di Database SQLite

Terdapat **19 kolom** pada **19 tabel** yang menyimpan data JSON atau nilai ter-serialisasi bertipe `TEXT`:

| No. | Tabel | Kolom | Tipe & Pola | Konsumen & Produsen Utama | Status |
|---|---|---|---|---|---|
| 1 | `orders` | `data_json` | JSON Object (`OperationalOrder`) | `dbOrderRepository.ts`, `orderService.ts`, `publicController.ts`, `financeService.ts` | **Confirmed** |
| 2 | `finance_invoices` | `data_json` | JSON Object (`InvoiceBillingRecord` / metadata tagihan) | `dbFinanceRepository.ts`, `financeService.ts`, `orderService.ts` | **Confirmed** |
| 3 | `services` | `requirements` | JSON Array (`string[]` syarat dokumen) | `dbServiceRepository.ts`, `schema.ts:seedCanonicalServices` | **Confirmed** |
| 4 | `samsat_pricing` | `data_json` | JSON Object (`SamsatCostItem` + atribut dinamis) | `dbPricingRepository.ts` (`mapRowToSamsatItem`) | **Confirmed** |
| 5 | `service_pricing_configs` | `data_json` | JSON Object (aturan estimasi, tarif khusus, `components`) | `dbPricingRepository.ts`, `publicPricingEstimator.ts`, `samsatComponentSync.ts` | **Confirmed** |
| 6 | `estimation_templates` | `data_json` | JSON Object (`EstimationTemplateConfig`) | `dbEstimationRepository.ts`, `seed.ts`, `schema.ts:2210` | **Confirmed** |
| 7 | `role_permissions` | `permissions_json` | JSON Object (`version`, `modules`, `stages`) | `dbPermissionRepository.ts`, `middleware/auth.ts`, `2026-11-14-001` | **Confirmed** |
| 8 | `documents` | `metadata_json` | JSON Object / `null` (slot dokumen, fase, info upload) | `dbDocumentRepository.ts`, `documentController.ts` | **Confirmed** |
| 9 | `audit_logs` | `metadata_json` | JSON Object / `null` (payload konteks audit) | `dbAuditRepository.ts`, `auditService.ts`, `financeService.ts` | **Confirmed** |
| 10 | `security_audit_logs` | `metadata_json` | JSON Object / `null` (detail event keamanan/hapus log) | `dbAuditRepository.ts` | **Confirmed** |
| 11 | `notification_settings` | `recipient_emails` | JSON Array (`string[]` email penerima) | `dbNotificationSettingsRepository.ts`, `notificationConfigService.ts` | **Confirmed** |
| 12 | `messenger_reimbursements` | `items_json` | JSON Array / `null` (rincian butir klaim kurir) | `dbMessengerRepository.ts` | **Confirmed** |
| 13 | `idempotency_keys` | `response_json` | JSON Object (respons HTTP tersimpan untuk replay idempoten) | `dbFinanceRepository.ts`, `orderService.ts`, `invoicePaymentVerificationService.ts`, `permanentDeleteService.ts` | **Confirmed** |
| 14 | `kas_kantor` | `payment_method_snapshot` | JSON Object / `null` (snapshot saluran bayar saat transaksi) | `2026-11-11-001`, `financeService.ts`, `orderService.ts` | **Confirmed** |
| 15 | `kas_messenger` | `payment_method_snapshot` | JSON Object / `null` | `2026-11-11-001`, `financeService.ts`, `messengerService.ts` | **Confirmed** |
| 16 | `invoice_payments` | `payment_method_snapshot` | JSON Object / `null` | `2026-11-11-001`, `invoicePaymentVerificationService.ts`, `dbFinanceRepository.ts` | **Confirmed** |
| 17 | `biaya_layanan` *(Legacy)* | `biaya_lainnya_json` | JSON Object (`DEFAULT '{}'`) | `seed.ts:579` *(legacy non-aktif)* | **Confirmed** |
| 18 | `aturan_estimasi` *(Legacy)* | `aturan_pemutihan_json` | JSON Object (`DEFAULT '{}'`) | `seed.ts:549` *(legacy non-aktif)* | **Confirmed** |
| 19 | `schema_migrations` | `contract_json` | JSON Object / `null` (ringkasan kontrak migrasi Phase 3B) | `migrationFramework.ts:365–378` | **Confirmed** |

---

## 2. Rincian Struktur & Contoh Rekonstruksi (Berbasis Kode Sumber)

*(Seluruh contoh payload di bawah ini direkonstruksi murni dari interface TypeScript dan kode repository tanpa mengambil data nyata DB).*

### 2.1 `orders.data_json` (`OperationalOrder`)
- **Sumber Tipe & Konsumen:** `src/domain/order/types.ts:201–460`, `server/src/repositories/dbOrderRepository.ts`.
- **Pola Sinkronisasi (`dbOrderRepository.ts:89–463`):** Kolom SQL fisik (`order_no`, `customer`, `current_step`, `total_biaya`, `is_archived`, `is_cost_verified`, dll.) menjadi *Single Source of Truth* saat pembacaan (`mapRowToOrder`), menimpa properti duplikat di dalam `data_json` hasil `JSON.parse`. Sebaliknya `costChangeRevisions` dihilangkan sebelum serialisasi ke `data_json` karena telah dipisah ke tabel `order_cost_revisions` (`dbOrderRepository.ts:449`).
- **Validasi:** Validasi payload masuk oleh `middleware/validation.ts` & `orderService.ts`; fallback *catch* dengan `console.warn` jika `JSON.parse` gagal.
- **Rekonstruksi Struktur Anonim:**
```json
{
  "orderNo": "ORD-1126-001",
  "customer": "Pelanggan Contoh",
  "nomorHP": "081200000000",
  "layanan": "Perpanjangan 1 Tahun",
  "metodeLayanan": "Antar Jemput",
  "alamatPenjemputan": { "kota": "Jakarta Timur", "detail": "Jl. Contoh No. 1", "mapsUrl": "" },
  "alamatPengantaran": { "kota": "Jakarta Timur", "detail": "Jl. Contoh No. 1" },
  "clientDocuments": { "ktp": { "name": "KTP", "status": "Sudah Diunggah", "documentId": "DOC-001", "phase": "BEFORE" } },
  "samsatProcesses": [{ "id": "pkb", "name": "PKB Tahunan", "category": "Layanan Standar", "status": "Belum Diproses", "basePrice": 1500000 }],
  "payment": { "tipePembayaran": "Bayar di Awal", "totalBiaya": 1800000, "dibayar": 500000, "kurang": 1300000, "paymentRecords": [] },
  "taskAcceptance": { "pickup": { "status": "PENDING", "courierId": "EMP-0004" } },
  "costSnapshot": { "completenessStatus": "COMPLETE", "hasUnconfiguredTariff": false }
}
```

### 2.2 `finance_invoices.data_json`
- **Sumber & Konsumen:** `src/domain/finance/types.ts:33–136`, `server/src/repositories/dbFinanceRepository.ts:57–138`.
- **Isi Semi-Terstruktur:** Menyimpan metadata pelengkap invoice di luar kolom SQL fisik, seperti detail kontak pelanggan (`phone`, `email`, `alamat`), saluran keluar/masuk, `payoutHistory` *(array transaksi pencairan refund/cashback)*, `payoutVersion`, `cashbackCompletionNotes`, `costClassification`, `tanggal`, `jatuhTempo`, serta fallback flag (`isExplicitZero`).
- **Rekonstruksi Struktur Anonim:**
```json
{
  "tanggal": "2026-11-19",
  "jatuhTempo": "2026-11-26",
  "nopol": "B 0000 XXX",
  "r4r2": "R4",
  "costClassification": "ACTUAL_COST",
  "payoutVersion": 1,
  "payoutHistory": [
    { "id": "PAYOUT-001", "amount": 100000, "paidAt": "2026-11-19T10:00:00Z", "paidBy": "Finance Demo", "type": "CASHBACK" }
  ],
  "cashbackCompletionNotes": "Dikonfirmasi diterima pelanggan"
}
```

### 2.3 `service_pricing_configs.data_json` & `samsat_pricing.data_json`
- **`service_pricing_configs.data_json` (`dbPricingRepository.ts:355–469`, `samsatComponentSync.ts`, `publicPricingEstimator.ts`):** Menyimpan konfigurasi rinci per kombinasi `(service, samsat/wilayah)` atau aturan estimasi global, termasuk `biayaJasa`, `biayaAntarJemput`, variasi tarif khusus `R2`/`R4`, serta daftar komponen aktif (`components`). Kolom SQL (`biaya_jasa`, `biaya_antar_jemput`) diprioritaskan di `getAllServicePricing()`.
- **`samsat_pricing.data_json` (`dbPricingRepository.ts:36–127`):** Menyimpan properti `SamsatCostItem` berikut alias bilingual dan atribut dinamis seperti `code`, `vehicleScope` (`"ALL" | "Mobil" | "Motor"`), serta cerminan nilai SQL (`basePrice`, `basePriceR2`, `active`, `isActiveR2`, `isConfigured`).

### 2.4 `estimation_templates.data_json` (`EstimationTemplateConfig`)
- **Sumber:** `src/domain/estimation/types.ts:72–91`, `server/src/repositories/dbEstimationRepository.ts`.
- **Struktur:** Menyimpan koefisien denda, `pembagiBulan`, `kelipatanPembulatan`, `biayaJasa`, `swdklljPokok`, `dendaSwdklljPokok`, `biayaCetakSkp`, `adminStnk`, `adminTnkb`, `accIdRates` (`Record<string, number>`), serta array `components` (`EstimationComponentRule[]`).

### 2.5 `role_permissions.permissions_json`
- **Sumber & Validasi Ketat:** `server/src/repositories/dbPermissionRepository.ts:48–130` (`validateAndNormalizeRolePermissions`).
- **Validasi:** Memaksa boolean ketat untuk `modules[key].view` dan `modules[key].manage`, memaksa seluruh key kanonikal terisi, dan mengunci invariant **`stages.stage6_supervisi === false`** untuk seluruh role non-administrator (`admin`, `finance`, `messenger`).
- **Rekonstruksi Struktur Anonim:**
```json
{
  "version": 1,
  "modules": {
    "dashboard": { "view": true, "manage": false },
    "order-tracking": { "view": true, "manage": true }
  },
  "stages": {
    "stage1_verifikasi": true,
    "stage4_prosesSamsat": true,
    "stage6_supervisi": false
  }
}
```

### 2.6 Kolom JSON Pendukung Lainnya
- **`services.requirements`:** Array string JSON (`["KTP asli + fotokopi (2 rangkap)", ...]`), diparse di `dbServiceRepository.ts:38–49`.
- **`notification_settings.recipient_emails`:** Array string email tervalidasi `EMAIL_REGEX` (`notificationConfigService.ts:23,66–75`).
- **`messenger_reimbursements.items_json`:** Array opsional objek rincian pengeluaran pada satu klaim (`dbMessengerRepository.ts:80,180`).
- **`documents.metadata_json`:** Objek JSON opsional slot/konteks dokumen (`dbDocumentRepository.ts:60,95`).
- **`audit_logs.metadata_json` & `security_audit_logs.metadata_json`:** Payload JSON opsional berisi rincian perubahan, IP, atau `updatedUserIds` (`financeService.ts:3167`, `2026-11-15-001:172`).
- **`idempotency_keys.response_json`:** Objek JSON respons sukses tersimpan untuk *idempotent replay* pada mutasi order/payment/delete.
- **`payment_method_snapshot` (`kas_kantor`, `kas_messenger`, `invoice_payments`):** JSON/teks beku yang menyimpan identitas rekening/saluran pembayaran (`id`, `nama_metode`, `bank`, `nomor_rekening`, `nama_rekening`) saat transaksi dicatat (`invoicePaymentVerificationService.ts:375`, `financeService.ts:370`).
- **`schema_migrations.contract_json`:** JSON ringkasan `MigrationContract` Phase 3B (`migrationFramework.ts:365–378`).
- **`biaya_layanan.biaya_lainnya_json` & `aturan_estimasi.aturan_pemutihan_json`:** Kolom JSON legacy pada tabel master non-aktif (`DEFAULT '{}'`).

---

## 3. Ketidakpastian / Observasi Semi-Terstruktur

- **Fleksibilitas `orders.data_json` dan `finance_invoices.data_json`:** Karena mapper menggunakan *spread operator* (`...parsed` di `dbOrderRepository.ts` dan `dbFinanceRepository.ts`), properti lama atau dinamis di JSON dapat terbawa ke respons API meski tidak semuanya memiliki kolom SQL eksplisit.
- **Tidak Ada Validasi JSON Engine SQLite:** Kolom bertipe `TEXT` tanpa constraint `CHECK(json_valid(...))` pada definisi tabel `schema.ts` saat ini (`json_valid` baru direncanakan sebagai preflight/migration M2 di `phase3bContracts.ts:32`).
