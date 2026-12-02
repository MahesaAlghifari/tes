# 60 — Backup & Disaster Recovery Architecture

> **Fase Dokumentasi:** Phase H — Deployment & Environment Architecture  
> **Cakupan:** Arsitektur *snapshot* database SQLite (`VACUUM INTO`), penyalinan berkas upload, sinkronisasi *off-site* terenkripsi (`deploy/backup-offsite.sh`), verifikasi DR (`scripts/verify-dr.ts`), mekanisme restore (`backupRestore.ts`), serta celah otomasi dan pemantauan kesehatan backup.

---

## 1. Arsitektur Backup Lokal & *Off-Site*

Repositori menyediakan mekanisme backup dua tahap yang menggabungkan utilitas TypeScript ([`scripts/backup.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/backup.ts) & [`server/src/utils/backupRestore.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/backupRestore.ts)) dan skrip shell *off-site* ([`deploy/backup-offsite.sh`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/backup-offsite.sh)):

```mermaid
flowchart LR
    CronExt["Cron Eksternal (Unknown Config INFRA-UNK-06)"] --> OffsiteSh["deploy/backup-offsite.sh"]
    OffsiteSh -->|"node tsx scripts/backup.ts"| BackupTs["scripts/backup.ts"]
    BackupTs -->|"VACUUM INTO"| DbSnap["BACKUP_DIR/db_backup_{ts}.sqlite"]
    BackupTs -->|"readdirSync non-rekursif"| UpSnap["BACKUP_DIR/uploads_backup_{ts}/"]
    DbSnap --> TarGz["tar -czf sun89_bundle_{ts}.tar.gz"]
    UpSnap --> TarGz
    TarGz --> CheckEnc{"BACKUP_ENCRYPTION_KEY terisi?"}
    CheckEnc -->|"Ya"| OpensslEnc["openssl enc -aes-256-cbc -pbkdf2 (sun89_bundle_{ts}.tar.gz.enc)"]
    CheckEnc -->|"Kosong"| PlainTar["Tetap .tar.gz tanpa enkripsi (silent skip)"]
    OpensslEnc --> CheckRclone{"rclone tersedia?"}
    PlainTar --> CheckRclone
    CheckRclone -->|"Ya"| CloudSync["rclone copy -> OFFSITE_RCLONE_REMOTE/daily/"]
    CheckRclone -->|"Tidak"| LocalOnly["Warning + Exit 0 (tanpa off-site copy)"]
    TarGz -.-> Cleanup14d["find sun89_bundle_* -mtime +14 -delete (snapshot mentah tidak dihapus)"]
```

### 1.1 Mekanisme Snapshot (`server/src/utils/backupRestore.ts`)
- **`backupDatabase()` (`L42-66`):** Menggunakan perintah SQLite native `VACUUM INTO '<destination>';` untuk menghasilkan salinan tunggal mandiri (*crash-consistent*) yang sudah menggabungkan halaman WAL aktif.
- **`backupUploads()` (`L108-141`):** Membaca `CONFIG.UPLOAD_DIR` dengan `fs.readdirSync(sourceDir)` lalu menyalin setiap berkas dengan `stat.isFile()` ke `uploads_backup_<timestamp>/`.
  - **Celah Fungsional (`DEP-DISC-21`):** Penyalinan bersifat **non-rekursif** (subdirektori diabaikan jika suatu saat ada) dan **tidak menghasilkan manifest SHA-256** untuk paket backup.

---

## 2. Alur Pemulihan Bencana (*Disaster Recovery*) & Verifikasi

```mermaid
flowchart TD
    Incident["Insiden / Korupsi Data"] --> ManualSteps["Prosedur Manual di production-runbook.md (Belum Ada CLI Restore)"]
    ManualSteps --> StopSvc["1. sudo systemctl stop admin-sun89 (runbook: sun89)"]
    StopSvc --> Decrypt{"Arsip terenkripsi?"}
    Decrypt -->|"Ya"| OpenSSLDec["2. Dekripsi manual openssl + tar -xzf"]
    Decrypt -->|"Tidak"| VerifyDB["3. PRAGMA integrity_check pada db_backup.sqlite"]
    OpenSSLDec --> VerifyDB
    VerifyDB --> CopyFiles["4. Timpa DB_PATH & UPLOAD_DIR (tanpa cleanup -wal / -shm)"]
    CopyFiles --> VerifyDR["5. npx tsx scripts/verify-dr.ts (cek live DB vs UPLOAD_DIR)"]
    VerifyDR --> StartSvc["6. systemctl start & cek /api/health/ready"]
```

### Temuan Kritis pada Backup & Disaster Recovery

| ID Diskrepansi | Komponen | Fakta Statis yang Diverifikasi | Dampak Operasional |
| --- | --- | --- | --- |
| **`DEP-DISC-16`** & **`DEP-DISC-10`** | [`scripts/backup.ts`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/backup.ts), [`deploy/backup-offsite.sh`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/backup-offsite.sh#L13-L22) | `scripts/backup.ts` tidak menyetel `ALLOW_OPERATIONAL_WRITE=true` saat memanggil `db`, dan `backup-offsite.sh` meng-hardcode `BACKUP_DIR="/opt/admin-sun89/shared/backups"` serta menjalankan `scripts/backup.ts` tanpa memuat `/opt/admin-sun89/shared/.env`. | Jika `.env` tidak ada di `current/`, `backup.ts` jatuh ke path default `<PROJECT_ROOT>/server/data/database.sqlite` dan berisiko ditolak oleh *Operational Write Guard* `db.ts:175`. |
| **`DEP-DISC-21`** | [`deploy/backup-offsite.sh:44-63`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/deploy/backup-offsite.sh#L44-L63) | (1) Enkripsi OpenSSL melewati kunci lewat argumen CLI `-pass "pass:$BACKUP_ENCRYPTION_KEY"` (terlihat di daftar proses `ps`); (2) Enkripsi **dilewati diam-diam** jika `BACKUP_ENCRYPTION_KEY` kosong; (3) Script keluar dengan status **`0`** meski `rclone` tidak terpasang; (4) Pembersihan 14 hari hanya menargetkan `sun89_bundle_*`, sementara `db_backup_*.sqlite` dan `uploads_backup_*` mentah **tidak pernah dibersihkan**. | Potensi kebocoran kunci di tabel proses OS, backup *off-site* gagal secara senyap bila `rclone` absen, dan disk lokal dapat penuh oleh akumulasi snapshot mentah. |
| **`DEP-DISC-22`** | [`server/src/utils/backupRestore.ts:72-103`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/server/src/utils/backupRestore.ts#L72-L103), [`docs/production-runbook.md:249`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/production-runbook.md#L249) | Tidak ada skrip CLI restore (`package.json` hanya punya `backup`, tidak ada `restore`); tidak ada berkas unit `.timer` `systemd` atau jadwal `cron` di repositori. Selain itu, baik `restoreDatabase()` maupun prosedur runbook menimpa `database.sqlite` secara langsung **tanpa menghapus berkas `-wal` dan `-shm` lama** dari database sebelumnya. | Pemulihan membutuhkan intervensi manual rentan kesalahan; file `-wal`/`-shm` sisa sebelum restore dapat merusak database hasil pemulihan saat dibuka ulang. |
| **`DEP-DISC-23`** | [`scripts/verify-dr.ts:16`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/verify-dr.ts#L16), [`scripts/monitor-health.ts:141-178`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/scripts/monitor-health.ts#L141-L178) | `verify-dr.ts` memanggil `verifyDisasterRecovery(CONFIG.DB_PATH, CONFIG.UPLOAD_DIR)` pada **database dan direktori upload live** — sama sekali tidak menguji dekripsi `.tar.gz.enc`, ekstraksi arsip, maupun restorasi `restoreDatabase()` di direktori sementara. Sementara `monitor-health.ts` menandai status `DEGRADED` saat backup hilang atau > 24 jam namun tetap keluar dengan **exit code `0`**. | *Backup archive* aktual bisa saja korup atau kuncinya salah tanpa terdeteksi oleh `verify-dr.ts`; skrip pemantauan berbasis exit code tidak akan memicu alert ketika backup berhenti berjalan. |
| **`DEP-DISC-24`** | [`docs/production-runbook.md:226-229`](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/docs/production-runbook.md#L226-L229) | Dokumentasi runbook menetapkan retensi bertingkat (*Hourly 24h*, *Daily 30d*, *Monthly 12m*), tetapi implementasi kode di `backup-offsite.sh:63` hanya menghapus arsip `sun89_bundle_*` > 14 hari. | Kebijakan retensi terdokumentasi tidak tercermin pada otomasi yang ada di repositori. |

---

## 3. Matriks Cakupan Backup & DR

| Aset / Komponen Sistem | Tercakup dalam `backup.ts` & `backup-offsite.sh`? | Teruji oleh `verify-dr.ts`? | Keterangan |
| --- | --- | --- | --- |
| **Database SQLite (`DB_PATH`)** | **Ya** (via `VACUUM INTO`) | Hanya *live* DB (`PRAGMA integrity_check`) | Snapshot bersifat konsisten; arsip `.tar.gz` tidak diuji ulang. |
| **Dokumen Fisik (`UPLOAD_DIR`)** | **Ya** (tingkat teratas saja) | Hanya file aktif di *live* `UPLOAD_DIR` vs hash SHA-256 tabel `documents` | Subdirektori (bila ada) terlewati. |
| **Berkas Konfigurasi (`.env`)** | **Tidak** | Tidak | Operator harus mencadangkan `/opt/admin-sun89/shared/.env` & `BACKUP_ENCRYPTION_KEY` terpisah. |
| **Konfigurasi Proxy & Systemd (`/etc/nginx`, `/etc/caddy`, `/etc/systemd`)** | **Tidak** | Tidak | Tersimpan di repositori (`deploy/`), bukan di runtime backup. |
| **Tiket Akses Dokumen & Rate Limiter** | **Tidak** (Ephemeral in-memory) | Tidak | Wajar bersifat sementara; hilang saat *restart*. |

---

## 4. Elemen Backup yang Tidak Dapat Diverifikasi Secara Statis

Sesuai kategori **4 (*Unknown*)** dan **5 (*Unverifiable*)**, status aktual di server produksi berikut berada di luar jangkauan inspeksi repositori:
- **`INFRA-UNK-06`:** Apakah `crontab` untuk user `sun89` atau *systemd timer* telah dipasang di server produksi, apakah `rclone` terkonfigurasi ke *bucket* tertentu (S3/B2/R2/SFTP), dan apakah `BACKUP_ENCRYPTION_KEY` diaktifkan.
- **`INFRA-UNK-10`:** Jumlah dan kesuksesan eksekusi backup historis di `OFFSITE_RCLONE_REMOTE` serta sisa kapasitas partisi lokal.
