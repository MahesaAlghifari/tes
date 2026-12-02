/**
 * User Controller
 * Admin SUN89 — Biro Jasa Management System
 */

import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../middleware/auth";
import { userService } from "../services/userService";
import { permanentErasureService } from "../services/permanentErasureService";
import { dbCustomerRepository } from "../repositories/dbCustomerRepository";
import { dbAuditRepository } from "../repositories/dbAuditRepository";
import { ApiError } from "../middleware/errorHandler";

export async function getUsers(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const users = userService.getAll();
    res.json({ success: true, message: "OK", data: users, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function getCustomerAccounts(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const rows = dbCustomerRepository.listCustomersWithAccounts();

    const data = rows.map((r) => ({
      id: r.id,
      accountId: r.account_id || null,
      customerType: r.tipe_pelanggan === "PERUSAHAAN_PT" ? "PERUSAHAAN_PT" : "PERORANGAN",
      fullName: r.nama_lengkap,
      phone: r.nomor_wa || "",
      email: r.email || "",
      provinsi: r.provinsi || "",
      kotaKabupaten: r.kota_kabupaten || "",
      kecamatan: r.kecamatan || "",
      desaKelurahan: r.desa_kelurahan || "",
      rtRw: r.rt_rw || "",
      noRumah: r.no_rumah || "",
      patokan: r.patokan || "",
      detailAlamat: r.detail_alamat || "",
      linkGoogleMaps: r.link_google_maps || "",
      statusAkun: r.account_id ? (r.status_akun || "AKTIF") : "BELUM_ADA_AKUN",
      lastLoginAt: r.last_login_at || null,
      createdAt: r.created_at,
      orderCount: Number(r.order_count || 0),
      vehicleCount: Number(r.vehicle_count || 0),
    }));

    res.json({ success: true, message: "OK", data, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function updateCustomerAccountStatus(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const customerId = String(req.params.customerId || "").trim();
    const rawStatus = String(req.body?.statusAkun || "").trim().toUpperCase();
    if (rawStatus !== "AKTIF" && rawStatus !== "NONAKTIF") {
      throw new ApiError(400, "VALIDATION_ERROR", "Status akun customer harus 'AKTIF' atau 'NONAKTIF'.");
    }

    const row = dbCustomerRepository.findCustomerWithAccountById(customerId);

    if (!row) {
      throw new ApiError(404, "CUSTOMER_ACCOUNT_NOT_FOUND", `Akun login web untuk customer '${customerId}' tidak ditemukan.`);
    }

    dbCustomerRepository.updateAccountStatus(row.account_id, rawStatus);

    dbAuditRepository.save({
      id: `log-cust-status-${Date.now()}`,
      userId: req.user?.userId || "usr-admin",
      userName: req.user?.nama || "Admin",
      userRole: req.user?.role || "admin",
      action: rawStatus === "AKTIF" ? "ACTIVATE_CUSTOMER_ACCOUNT" : "DEACTIVATE_CUSTOMER_ACCOUNT",
      module: "Manajemen Pengguna",
      details: `${rawStatus === "AKTIF" ? "Mengaktifkan" : "Menonaktifkan"} akun customer web ${row.nama_lengkap} (${row.email})`,
      metadata: { customerId, accountId: row.account_id, statusAkun: rawStatus },
      createdAt: new Date().toISOString(),
    });

    res.json({
      success: true,
      message: `Akun customer ${row.nama_lengkap} berhasil diubah menjadi ${rawStatus}.`,
      data: { customerId, accountId: row.account_id, statusAkun: rawStatus },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function getUserById(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const user = userService.getById(id);
    res.json({ success: true, message: "OK", data: user, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function createUser(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const newUser = userService.createUser(req.body, req.user);
    res.status(201).json({ success: true, message: "User berhasil dibuat.", data: newUser, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function updateUser(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const updated = userService.updateUser(id, req.body, req.user);
    res.json({ success: true, message: "User berhasil diperbarui.", data: updated, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function deleteUser(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const success = userService.deleteUser(id, req.user);
    res.json({ success, message: "User berhasil dihapus.", timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function resetUserPassword(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const result = userService.resetPassword(id, req.user);
    res.json({
      success: true,
      message: `Kata sandi akun ${result.nama} berhasil direset.`,
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function preflightPermanentErasure(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const preflight = permanentErasureService.preflightCheck(id, req.user);
    res.json({
      success: true,
      message: preflight.allowed
        ? "Target memenuhi syarat untuk penghapusan permanen."
        : "Target memiliki blocker yang mencegah penghapusan permanen.",
      data: preflight,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function permanentErasureUser(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const { confirmationText, reason } = req.body || {};
    const result = permanentErasureService.executeErasure(id, confirmationText, req.user || null, reason);
    res.json({
      success: true,
      message: result.message,
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function retryFileDeletionJob(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { jobId } = req.params;
    const updatedJob = permanentErasureService.retryFileDeletionJob(jobId);
    res.json({
      success: true,
      message: updatedJob.status === "COMPLETED" ? "File berhasil dibersihkan." : "Retry pembersihan file gagal.",
      data: updatedJob,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}
