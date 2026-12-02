/**
 * SQLite Customer & Customer Account Repository
 * Admin SUN89 — Biro Jasa Management System (Fase 2D)
 */

import { db, runInTransaction } from "../database/db";

export interface PublicCustomerAccountRow {
  account_id: string;
  customer_id: string;
  email: string;
  status_akun: string;
  password_hash: string;
  password_salt: string;
  tipe_pelanggan: string | null;
  nama_lengkap: string;
  nomor_wa: string;
  provinsi: string | null;
  kota_kabupaten: string | null;
  kecamatan: string | null;
  desa_kelurahan: string | null;
  rt_rw: string | null;
  no_rumah: string | null;
  patokan: string | null;
  detail_alamat: string | null;
  link_google_maps: string | null;
}

const PUBLIC_CUSTOMER_PROFILE_SELECT = `
  SELECT 
    ca.id as account_id,
    ca.customer_id,
    ca.email,
    ca.status_akun,
    ca.password_hash,
    ca.password_salt,
    c.tipe_pelanggan,
    c.nama_lengkap,
    c.nomor_wa,
    c.provinsi,
    c.kota_kabupaten,
    c.kecamatan,
    c.desa_kelurahan,
    c.rt_rw,
    c.no_rumah,
    c.patokan,
    c.detail_alamat,
    c.link_google_maps
  FROM customer_accounts ca
  JOIN customers c ON ca.customer_id = c.id
`;

export class DbCustomerRepository {
  public findCustomerIdById(id: string): string | null {
    const row = db
      .prepare("SELECT id FROM customers WHERE id = ? LIMIT 1")
      .get(id) as { id: string } | undefined;
    return row?.id ?? null;
  }

  public findCustomerIdByPhone(cleanPhone: string): string | null {
    const row = db
      .prepare("SELECT id FROM customers WHERE REPLACE(REPLACE(nomor_wa, ' ', ''), '-', '') = ? LIMIT 1")
      .get(cleanPhone) as { id: string } | undefined;
    return row?.id ?? null;
  }

  public findAccountByEmail(email: string, excludeAccountId?: string): { id: string } | undefined {
    if (excludeAccountId) {
      return db
        .prepare("SELECT id FROM customer_accounts WHERE LOWER(email) = LOWER(?) AND id != ? LIMIT 1")
        .get(email, excludeAccountId) as { id: string } | undefined;
    }
    return db
      .prepare("SELECT id FROM customer_accounts WHERE LOWER(email) = LOWER(?) LIMIT 1")
      .get(email) as { id: string } | undefined;
  }

  public findAccountAndCustomerByIdentity(accountOrCustomerId: string): PublicCustomerAccountRow | undefined {
    return db
      .prepare(`${PUBLIC_CUSTOMER_PROFILE_SELECT} WHERE ca.id = ? OR ca.customer_id = ? LIMIT 1`)
      .get(accountOrCustomerId, accountOrCustomerId) as PublicCustomerAccountRow | undefined;
  }

  public findAccountAndCustomerByEmail(email: string): PublicCustomerAccountRow | undefined {
    return db
      .prepare(`${PUBLIC_CUSTOMER_PROFILE_SELECT} WHERE LOWER(ca.email) = LOWER(?) LIMIT 1`)
      .get(email) as PublicCustomerAccountRow | undefined;
  }

  public touchLastLogin(accountId: string): void {
    db.prepare(
      "UPDATE customer_accounts SET last_login_at = datetime('now'), updated_at = datetime('now') WHERE id = ?"
    ).run(accountId);
  }

  public updateAccountPassword(accountId: string, hash: string, salt: string): void {
    db.prepare(
      `UPDATE customer_accounts
       SET password_hash = ?, password_salt = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(hash, salt, accountId);
  }

  public updateAccountStatus(accountId: string, status: string): void {
    db.prepare(
      "UPDATE customer_accounts SET status_akun = ?, updated_at = datetime('now') WHERE id = ?"
    ).run(status, accountId);
  }

  public listCustomersWithAccounts(): any[] {
    return db
      .prepare(
        `
      SELECT 
        c.*,
        COALESCE(ca.email, c.email, '') as email,
        ca.id as account_id,
        ca.status_akun,
        ca.last_login_at,
        (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) as order_count,
        (SELECT COUNT(*) FROM vehicles v WHERE v.customer_id = c.id) as vehicle_count
      FROM customers c
      LEFT JOIN customer_accounts ca ON ca.customer_id = c.id
      ORDER BY COALESCE(ca.created_at, c.created_at) DESC, c.id DESC
    `
      )
      .all() as any[];
  }

  public findCustomerWithAccountById(customerId: string): any | undefined {
    return db
      .prepare(
        `
      SELECT ca.id as account_id, ca.email, ca.status_akun, c.nama_lengkap
      FROM customers c
      JOIN customer_accounts ca ON ca.customer_id = c.id
      WHERE c.id = ?
      LIMIT 1
    `
      )
      .get(customerId);
  }

  public registerOrLinkCustomerAccount(params: {
    customerType: string;
    fullName: string;
    cleanPhone: string;
    email: string;
    passwordHash: string;
    passwordSalt: string;
    provinsi: string | null;
    kotaKabupaten: string | null;
    kecamatan: string | null;
    desaKelurahan: string | null;
    rtRw: string | null;
    noRumah: string | null;
    patokan: string | null;
    detailAlamat: string | null;
    linkGoogleMaps: string | null;
  }): { customerId: string; accountId: string } {
    return runInTransaction(() => {
      const existingCustomer = db
        .prepare(
          "SELECT id FROM customers WHERE REPLACE(REPLACE(nomor_wa, ' ', ''), '-', '') = ? OR LOWER(email) = LOWER(?) LIMIT 1"
        )
        .get(params.cleanPhone, params.email) as { id: string } | undefined;

      let customerId: string;
      if (existingCustomer) {
        customerId = existingCustomer.id;
        db.prepare(
          `
          UPDATE customers
          SET
            tipe_pelanggan = ?,
            nama_lengkap = ?,
            nomor_wa = ?,
            email = ?,
            provinsi = COALESCE(?, provinsi),
            kota_kabupaten = COALESCE(?, kota_kabupaten),
            kecamatan = COALESCE(?, kecamatan),
            desa_kelurahan = COALESCE(?, desa_kelurahan),
            rt_rw = COALESCE(?, rt_rw),
            no_rumah = COALESCE(?, no_rumah),
            patokan = COALESCE(?, patokan),
            detail_alamat = COALESCE(?, detail_alamat),
            link_google_maps = COALESCE(?, link_google_maps),
            updated_at = datetime('now')
          WHERE id = ?
        `
        ).run(
          params.customerType,
          params.fullName,
          params.cleanPhone,
          params.email,
          params.provinsi,
          params.kotaKabupaten,
          params.kecamatan,
          params.desaKelurahan,
          params.rtRw,
          params.noRumah,
          params.patokan,
          params.detailAlamat,
          params.linkGoogleMaps,
          customerId
        );
      } else {
        const custRows = db
          .prepare("SELECT id FROM customers WHERE id GLOB 'CUST-*'")
          .all() as { id: string }[];
        let maxCust = 0;
        for (const r of custRows) {
          const m = r.id.match(/^CUST-(\d+)$/);
          if (m) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > maxCust) maxCust = n;
          }
        }
        customerId = `CUST-${String(maxCust + 1).padStart(4, "0")}`;
        db.prepare(
          `
          INSERT INTO customers (
            id, tipe_pelanggan, nama_lengkap, nomor_wa, email,
            provinsi, kota_kabupaten, kecamatan, desa_kelurahan, rt_rw, no_rumah, patokan, detail_alamat, link_google_maps,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
        `
        ).run(
          customerId,
          params.customerType,
          params.fullName,
          params.cleanPhone,
          params.email,
          params.provinsi,
          params.kotaKabupaten,
          params.kecamatan,
          params.desaKelurahan,
          params.rtRw,
          params.noRumah,
          params.patokan,
          params.detailAlamat,
          params.linkGoogleMaps
        );
      }

      const accRows = db
        .prepare("SELECT id FROM customer_accounts WHERE id GLOB 'CA-*'")
        .all() as { id: string }[];
      let maxAcc = 0;
      for (const r of accRows) {
        const m = r.id.match(/^CA-(\d+)$/);
        if (m) {
          const n = parseInt(m[1], 10);
          if (!isNaN(n) && n > maxAcc) maxAcc = n;
        }
      }
      const accountId = `CA-${String(maxAcc + 1).padStart(4, "0")}`;

      db.prepare(
        `
        INSERT INTO customer_accounts (
          id, customer_id, email, password_hash, password_salt, status_akun, last_login_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, 'AKTIF', datetime('now'), datetime('now'), datetime('now'))
      `
      ).run(accountId, customerId, params.email, params.passwordHash, params.passwordSalt);

      db.prepare(
        `
        UPDATE orders
        SET customer_id = ?
        WHERE customer_id IS NULL AND REPLACE(REPLACE(nomor_hp, ' ', ''), '-', '') = ?
      `
      ).run(customerId, params.cleanPhone);

      return { customerId, accountId };
    });
  }

  public updateCustomerAndAccountProfile(params: {
    customerId: string;
    accountId: string;
    customerType: string;
    fullName: string;
    phone: string;
    email: string;
    provinsi: string | null;
    kotaKabupaten: string | null;
    kecamatan: string | null;
    desaKelurahan: string | null;
    rtRw: string | null;
    noRumah: string | null;
    patokan: string | null;
    detailAlamat: string | null;
    linkGoogleMaps: string | null;
  }): void {
    runInTransaction(() => {
      db.prepare(
        `
        UPDATE customers
        SET
          tipe_pelanggan = ?,
          nama_lengkap = ?,
          nomor_wa = ?,
          email = ?,
          provinsi = ?,
          kota_kabupaten = ?,
          kecamatan = ?,
          desa_kelurahan = ?,
          rt_rw = ?,
          no_rumah = ?,
          patokan = ?,
          detail_alamat = ?,
          link_google_maps = ?,
          updated_at = datetime('now')
        WHERE id = ?
      `
      ).run(
        params.customerType,
        params.fullName,
        params.phone,
        params.email,
        params.provinsi,
        params.kotaKabupaten,
        params.kecamatan,
        params.desaKelurahan,
        params.rtRw,
        params.noRumah,
        params.patokan,
        params.detailAlamat,
        params.linkGoogleMaps,
        params.customerId
      );

      db.prepare(
        `
        UPDATE customer_accounts
        SET email = ?, updated_at = datetime('now')
        WHERE id = ?
      `
      ).run(params.email, params.accountId);
    });
  }
}

export const dbCustomerRepository = new DbCustomerRepository();
