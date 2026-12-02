/**
 * First Administrator Provisioning Service
 * Admin SUN89 — Biro Jasa Management System
 *
 * Operator-only provisioning of the initial administrator account:
 * - Strictly refuses hardcoded or weak/demo default credentials.
 * - Rejects duplicate administrator provisioning once any admin/SVP account exists.
 * - Hashes passwords via the canonical PBKDF2-SHA512 utility (600,000 iterations).
 * - Links a canonical `employees` record without creating demo customers or orders.
 * - Never writes plaintext passwords, hashes, or salts to logs or audit metadata.
 */

import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { getDb, runInTransaction } from "../database/db";
import { ApiError } from "../middleware/errorHandler";
import { hashPassword } from "../utils/crypto";

export interface ProvisionFirstAdminInput {
  email: string;
  nama: string;
  password: string;
  noHp?: string;
  wilayah?: string;
  alamatDomisili?: string;
  nikKtp?: string;
}

export interface ProvisionFirstAdminResult {
  userId: number;
  employeeId: string;
  email: string;
  nama: string;
  jabatan: string;
  role: "administrator";
  status: "Aktif";
}

export const DISALLOWED_WEAK_PASSWORDS = new Set([
  "admin123",
  "finance123",
  "messenger123",
  "klien123",
  "password",
  "password123",
  "12345678",
  "1234567890",
  "qwerty1234",
  "sun89admin",
]);

function generateNextEmployeeId(activeDb: DatabaseSync): string {
  const rows = activeDb.prepare("SELECT id FROM employees").all() as Array<{ id: string }>;
  let maxNum = 0;
  for (const r of rows) {
    const m = String(r.id || "").match(/^EMP-(\d+)$/i);
    if (m) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  return `EMP-${String(maxNum + 1).padStart(4, "0")}`;
}

export function validateAdminProvisioningInput(input: ProvisionFirstAdminInput): {
  email: string;
  nama: string;
  password: string;
  noHp: string;
  wilayah: string;
  alamatDomisili: string;
  nikKtp: string;
} {
  const rawEmail = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    throw new ApiError(400, "INVALID_ADMIN_EMAIL", "Email administrator tidak valid atau kosong.");
  }

  const rawNama = typeof input.nama === "string" ? input.nama.trim() : "";
  if (rawNama.length < 2) {
    throw new ApiError(400, "INVALID_ADMIN_NAME", "Nama lengkap administrator wajib diisi (minimal 2 karakter).");
  }

  const rawPassword = typeof input.password === "string" ? input.password : "";
  if (!rawPassword || rawPassword.trim().length === 0) {
    throw new ApiError(400, "MISSING_ADMIN_PASSWORD", "Password administrator wajib disediakan oleh operator.");
  }
  if (rawPassword.length < 10) {
    throw new ApiError(
      400,
      "WEAK_ADMIN_PASSWORD",
      "Password administrator minimal 10 karakter demi keamanan akun operasional."
    );
  }
  if (DISALLOWED_WEAK_PASSWORDS.has(rawPassword.toLowerCase())) {
    throw new ApiError(
      400,
      "DISALLOWED_DEFAULT_PASSWORD",
      "Password bawaan/lemah dilarang untuk akun administrator. Gunakan password unik yang kuat."
    );
  }

  return {
    email: rawEmail,
    nama: rawNama,
    password: rawPassword,
    noHp: typeof input.noHp === "string" && input.noHp.trim() ? input.noHp.trim() : "-",
    wilayah: typeof input.wilayah === "string" && input.wilayah.trim() ? input.wilayah.trim() : "Kantor Pusat",
    alamatDomisili:
      typeof input.alamatDomisili === "string" && input.alamatDomisili.trim() ? input.alamatDomisili.trim() : "-",
    nikKtp:
      typeof input.nikKtp === "string" && input.nikKtp.trim()
        ? input.nikKtp.trim()
        : `ADMIN-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
  };
}

/**
 * Provisions the very first administrator account cleanly and atomically.
 * Fails closed if any administrator account already exists or if credentials are invalid.
 */
export function provisionFirstAdmin(
  input: ProvisionFirstAdminInput,
  targetDb?: DatabaseSync
): ProvisionFirstAdminResult {
  const clean = validateAdminProvisioningInput(input);
  const activeDb = targetDb ?? getDb();

  return runInTransaction(() => {
    const existingAdmin = activeDb
      .prepare(
        "SELECT id, email FROM users WHERE LOWER(role) IN ('administrator', 'svp') OR LOWER(jabatan) IN ('administrator', 'svp') LIMIT 1"
      )
      .get() as { id: number; email: string } | undefined;

    if (existingAdmin) {
      throw new ApiError(
        409,
        "ADMIN_ALREADY_EXISTS",
        `Administrator pertama sudah terdaftar (${existingAdmin.email}). Provisioning administrator kedua melalui bootstrap ditolak.`
      );
    }

    const existingEmail = activeDb
      .prepare("SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1")
      .get(clean.email) as { id: number } | undefined;
    if (existingEmail) {
      throw new ApiError(409, "DUPLICATE_EMAIL", `Email '${clean.email}' sudah terdaftar di tabel users.`);
    }

    const employeeId = generateNextEmployeeId(activeDb);
    const { hash, salt } = hashPassword(clean.password);

    activeDb
      .prepare(
        `INSERT INTO employees (
          id, nik_ktp, nama_lengkap, no_hp, tgl_lahir, wilayah, alamat_domisili, jabatan, gaji_pokok, status_karyawan, created_at, updated_at
        ) VALUES (?, ?, ?, ?, '1990-01-01', ?, ?, 'SVP', 0, 'TETAP', datetime('now'), datetime('now'))`
      )
      .run(employeeId, clean.nikKtp, clean.nama, clean.noHp, clean.wilayah, clean.alamatDomisili);

    const userRes = activeDb
      .prepare(
        `INSERT INTO users (
          email, password_hash, password_salt, nama, jabatan, role, employee_id, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'SVP', 'administrator', ?, 'Aktif', datetime('now'), datetime('now'))`
      )
      .run(clean.email, hash, salt, clean.nama, employeeId);

    const userId = Number(userRes.lastInsertRowid);

    activeDb
      .prepare(
        `INSERT INTO audit_logs (
          id, user_id, user_name, user_role, action, module, details, metadata_json, created_at
        ) VALUES (?, ?, ?, 'administrator', 'PROVISION_FIRST_ADMIN', 'System Security', ?, ?, datetime('now'))`
      )
      .run(
        `audit-provision-admin-${crypto.randomUUID()}`,
        `usr-${userId}`,
        clean.nama,
        `Provisioning administrator pertama: ${clean.email} (${employeeId})`,
        JSON.stringify({ userId, employeeId, email: clean.email, role: "administrator" })
      );

    return {
      userId,
      employeeId,
      email: clean.email,
      nama: clean.nama,
      jabatan: "SVP",
      role: "administrator",
      status: "Aktif",
    };
  }, activeDb);
}
