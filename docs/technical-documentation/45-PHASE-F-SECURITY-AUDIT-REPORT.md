# 45 — Laporan Penyelesaian Phase F: Audit Arsitektur Keamanan, Autentikasi & Otorisasi

> **Fase:** **Phase F — Security Architecture & Authentication/Authorization Audit**  
> **Metode:** Inspeksi statis *read-only* terhadap kode sumber Backend (`server/src/`) dan Frontend (`src/`), merujuk garis dasar endpoint Phase E ([`32-API-ENDPOINT-INVENTORY.md`](./32-API-ENDPOINT-INVENTORY.md)), tanpa uji penetrasi, eksekusi runtime, pembacaan `.env`/secret, maupun modifikasi kode aplikasi.  
> **Tanggal Penyelesaian:** 2026-11-20

---

## 1. Tujuan, Ruang Lingkup, & Berkas yang Dihasilkan

Phase F memetakan dan mengaudit secara statis arsitektur keamanan **Admin SUN89** — meliputi autentikasi staf & pelanggan publik, siklus hidup JWT HS256, konfigurasi keamanan `env.ts`, mekanisme RBAC & `role_permissions`, konsistensi *guard* Frontend vs Backend, cakupan *middleware* pada seluruh **183 *endpoint* kanonik + 22 mount alias**, pola risiko IDOR/BOLA, serta pola eskalasi hak akses.

| Dokumen | Cakupan Utama |
|---|---|
| [`39-SECURITY-ARCHITECTURE-OVERVIEW.md`](./39-SECURITY-ARCHITECTURE-OVERVIEW.md) | Model 6 tipe aktor, *Overall Security Architecture*, 5 *Trust Boundaries*, pola kontrol vs keterbatasan, & daftar `Unknown`. |
| [`40-AUTHENTICATION-JWT-ARCHITECTURE.md`](./40-AUTHENTICATION-JWT-ARCHITECTURE.md) | PBKDF2-SHA512 (`600k`), struktur & verifikasi JWT HS256, siklus sesi internal vs publik, penyimpanan `localStorage`, konfigurasi `env.ts`, & *Trace Tables A–B*. |
| [`41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md`](./41-AUTHORIZATION-RBAC-PERMISSION-ENFORCEMENT.md) | Peran kanonik & alias (`canonicalIdentity.ts`), `role_permissions`, *fail-closed vs fail-open*, `requireStageAuthority`, perbandingan guard UI vs Backend, & *Trace Tables C–D*. |
| [`42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md`](./42-ENDPOINT-ACCESS-CONTROL-SECURITY-REVIEW.md) | Audit cakupan middleware 166 *route* internal (+5 alias) & tinjauan IDOR/BOLA per sumber daya (`Document`, `Order`, `Task`, `Reimbursement`, `Invoice`, `KasKantor`, `KasMessenger`, `User`), & *Trace Tables F–G*. |
| [`43-PUBLIC-API-SECURITY-BOUNDARY.md`](./43-PUBLIC-API-SECURITY-BOUNDARY.md) | Audit boundary `/api/v1/public/*` & `/api/public/*` (17+17 *route*), *customer portal auth*, *file upload* (`fileValidation.ts` + `MulterError`), *rate limiting* & `TRUST_PROXY`, & *Trace Table E*. |
| [`44-SECURITY-FINDINGS-DISCREPANCIES.md`](./44-SECURITY-FINDINGS-DISCREPANCIES.md) | Katalog lengkap **24 temuan keamanan (`SEC-01` s.d. `SEC-24`)** lengkap dengan baris kode sumber, klasifikasi risiko statis, *confidence*, dan arah investigasi. |
| [`45-PHASE-F-SECURITY-AUDIT-REPORT.md`](./45-PHASE-F-SECURITY-AUDIT-REPORT.md) | Laporan ringkasan penyelesaian Phase F *(dokumen ini)*. |

---

## 2. Statistik Temuan Keamanan, Distribusi Risiko & Keyakinan

Seluruh temuan pada [`44-SECURITY-FINDINGS-DISCREPANCIES.md`](./44-SECURITY-FINDINGS-DISCREPANCIES.md) diklasifikasikan secara konservatif berdasarkan bukti kode sumber statis:

### 2.1 Distribusi Tingkat Risiko (*Static Risk Classification*)
| Klasifikasi | Jumlah | Persentase | Daftar Finding ID |
|---|---:|---:|---|
| **Critical** | **0** | 0,0% | *(Tidak ditetapkan tanpa verifikasi eksploitasibilitas runtime)* |
| **High** | **7** | 29,2% | `SEC-01`, `SEC-02`, `SEC-03`, `SEC-04`, `SEC-05`, `SEC-06`, `SEC-07` |
| **Medium** | **11** | 45,8% | `SEC-08`, `SEC-09`, `SEC-10`, `SEC-11`, `SEC-12`, `SEC-13`, `SEC-14`, `SEC-15`, `SEC-16`, `SEC-17`, `SEC-18` |
| **Low** | **5** | 20,8% | `SEC-19`, `SEC-20`, `SEC-21`, `SEC-22`, `SEC-23` |
| **Informational** | **1** | 4,2% | `SEC-24` |
| **Total Temuan** | **24** | **100%** | `SEC-01` s.d. `SEC-24` |

### 2.2 Distribusi Keyakinan (*Confidence Distribution*)
| Tingkat Confidence | Jumlah | Makna |
|---|---:|---|
| **Confirmed** | **24** | Seluruh mekanisme, kondisi cabang, dan ketiadaan pengecekan terverifikasi langsung pada berkas kode sumber. |
| **High / Medium / Low / Unknown** *(untuk temuan)* | **0** | Aspek konfigurasi runtime/proxy yang belum dapat diamati dicatat terpisah pada Bagian 4 (*Unknowns*). |

### 2.3 Cakupan Audit *Access Control* Endpoint (183 Kanonik + 22 Alias)
- **Internal & Health (166 kanonik + 5 `/api/audit/*`):** 98 *route* dilindungi penuh (`requireAuth` + `requireRoles` + `requirePermission`), 3 *route* memakai `requireStageAuthority`, 1 *route* memakai `requireUserSelfOrAdmin`, 27 *route* memakai `requireAuth` + `requireRoles` tanpa `requirePermission`, 29 *route* hanya memakai `requireAuth`, serta 8 *route* khusus tanpa auth wajib (3 health, 1 login, 2 tiket dokumen, dan 2 `GET /api/estimation/templates*` dengan `authenticateToken` opsional).
- **Publik & Portal Pelanggan (17 kanonik + 17 `/api/public/*`):** 8 *route* katalog/order/tracking publik, 2 *route* auth pelanggan, dan 7 *route* `/customer/*` dengan `extractCustomerAuth`.

---

## 3. Ringkasan Temuan Inti per Area

1. **Autentikasi & JWT:** Kredensial internal maupun publik sudah memakai **PBKDF2-SHA512 (`600.000` iterasi)** dengan `timingSafeEqual` dan lookup DB *real-time* pada staf (`requireAuth`). Kelemahan utama terletak pada **ketiadaan revokasi token aktif** (`token_version`/`jti`/endpoint logout), pembagian `JWT_SECRET` staf & publik tanpa klaim `iss`/`aud`, tidak adanya pengecekan ulang `customer_accounts.status_akun` pada `extractCustomerAuth`, kebocoran status `403 ACCOUNT_INACTIVE` sebelum cek sandi di login internal, serta koersi `NODE_ENV` di [`env.ts:308–316`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/config/env.ts#L308-L316) yang menetralkan validasi produksi (`SEC-07`).
2. **RBAC, Privilege Escalation & Sinkronisasi Guard:** Meskipun `administrator` (SVP), `permissionValidator.ts`, dan `requireStageAuthority` membangun pagar ketat, ditemukan celah bypass kunci Stage 6 pada `POST /rollback` lewat `req.body.targetStep` (`SEC-01`), *mass-assignment* pada `userService.updateUser` (`SEC-06`), rusaknya *blocker* self-deletion & last-administrator di `PermanentErasureService` (`SEC-10`), serta desinkronisasi `users.jabatan` vs `users.role` saat edit karyawan (`SEC-11`). Di sisi UI, beberapa komponen memiliki *fallback* *fail-open* ke `"admin"` atau menampilkan aksi khusus SVP ke role lain (`SEC-21`).
3. **Kontrol Akses Objek (IDOR/BOLA) & Public Boundary:** Jalur tugas kurir dan kas messenger terisolasi ketat via `assertMessengerOwnership` dan `resolveAuthenticatedMessenger`, namun terdapat celah tingkat objek pada `PATCH /api/documents/:id/link-order` dan `POST /api/documents/upload` (`SEC-05`), akses `orderNo` *unassigned* / riwayat kurir via substring nama (`SEC-13`, `SEC-14`), dan **3 celah *High* di `publicController.ts`** yakni *account hijacking* saat registrasi berbasis nomor WA tanpa OTP (`SEC-02`), IDOR nama/HP di `GET /customer/orders` (`SEC-03`), dan *spoofing* `customerId` anonim pada `POST /public/orders` (`SEC-04`).

---

## 4. Keterbatasan Audit Statis & Daftar *Unknowns*

1. **Topologi Proxy & Variabel Lingkungan Operasional (*Unknown*):** Tidak memeriksa berkas `.env` sehingga nilai terpasang `NODE_ENV`, panjang/entropi `JWT_SECRET`, daftar `CORS_ORIGIN`, pengaturan `TRUST_PROXY` (`true` vs `false` vs hop), serta header keamanan tambahan di layer reverse proxy (Nginx/Caddy) tidak diketahui.
2. **Data Database Aktual (*Unknown*):** Tidak mengkueri database operasional/staging, sehingga keberadaan akun warisan dengan hash PBKDF2 lama, peran `"svp"`/`"kurir"`, duplikasi `customer_accounts.customer_id`, maupun isi aktual `role_permissions` di produksi tidak diketahui.
3. **Klien Eksternal Public API (*Unknown*):** Implementasi portal pelanggan yang mengakses `/api/v1/public/*` tidak berada di repositori ini.
4. **Dampak Runtime Tanpa Pengujian:** Sesuai batasan fase, kerentanan diukur sebagai risiko arsitektural statis dan tidak diuji dengan permintaan HTTP nyata maupun *security scanner*.

---

## 5. Kepatuhan Ruang Lingkup

- **Read-Only terhadap Kode Aplikasi:** `git status` memastikan `src/`, `server/`, `documentation/`, dan `docs/user-manual/` tidak dimodifikasi sama sekali.
- **Tanpa Eksposur Rahasia & Eksekusi Runtime:** Tidak membaca `.env`, tidak mengakses database operasional, tidak menyentuh riwayat Git untuk rahasia, dan tidak menjalankan test, build, lint, typecheck, browser, ataupun pemindai kerentanan.
- **Dokumentasi Terkurung:** Perubahan hanya berada di `docs/technical-documentation/39`–`45` serta pembaruan [`README.md`](./README.md).

---

## 6. Rekomendasi Fase Berikutnya (**Phase G — Business Logic Documentation**)

1. Melanjutkan ke **Phase G — Business Logic Documentation** untuk membedah aturan bisnis kalkulasi biaya & estimasi (`pricingResolver`, `estimationEngine`, `publicPricingEstimator`), rekonsiliasi COGS/Samsat vs tagihan (`canonicalInvoiceCalculator`), akuntansi kas terpisah & *Laba Rugi kanonis*, *idempotency key* vs OCC, transaksi *Void*, serta validasi siklus hidup Order 8 tahap.
2. Sebelum perbaikan teknis dieksekusi oleh tim rekayasa, memprioritaskan peninjauan temuan **`SEC-01` s.d. `SEC-07`** sebagai fokus remediasi tahap awal beserta penyusunan ulang spesifikasi API OpenAPI (`documentation/openapi.yaml` historis).
