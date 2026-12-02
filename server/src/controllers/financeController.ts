import { verifyInvoicePaymentAtomic } from "../services/invoicePaymentVerificationService";
import { deletePermanentlyWithAuditAndIdempotency } from "../services/permanentDeleteService";
/**
 * Finance Controller
 * Admin SUN89 — Biro Jasa Management System
 */

import { Response, NextFunction } from "express";
import { AuthenticatedRequest } from "../middleware/auth";
import { financeService } from "../services/financeService";
import { orderService } from "../services/orderService";
import { normalizeInvoicePaymentPayload } from "../utils/aliasNormalizer";
import { ApiError } from "../middleware/errorHandler";
import { validatePositiveInteger, validatePositiveFiniteAmount, discriminatePaymentIdentifier } from "../utils/canonicalHasher";
import { extractIdempotencyKey } from "../utils/idempotency";

export async function getInvoices(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const invoices = financeService.getAllInvoices();
    res.json({ success: true, message: "OK", data: invoices, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function getProfitList(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const paymentMethodId =
      typeof req.query.paymentMethodId === "string" && req.query.paymentMethodId.trim()
        ? req.query.paymentMethodId.trim()
        : undefined;
    const startDate =
      typeof req.query.startDate === "string" && req.query.startDate.trim()
        ? req.query.startDate.trim()
        : undefined;
    const endDate =
      typeof req.query.endDate === "string" && req.query.endDate.trim()
        ? req.query.endDate.trim()
        : undefined;
    const category =
      typeof req.query.category === "string" && req.query.category.trim()
        ? req.query.category.trim()
        : undefined;

    const profitList = financeService.getProfitList({
      paymentMethodId,
      startDate,
      endDate,
      category,
    });
    res.json({ success: true, message: "OK", data: profitList, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function getLabaRugiSummary(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { period, startDate, endDate } = req.query as any;
    const summary = financeService.getCanonicalLabaRugiSummary(period || "monthly", startDate, endDate);
    res.json({ success: true, message: "OK", data: summary, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function getInvoiceById(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parseInt(req.params.id, 10);
    const invoice = financeService.getInvoiceById(id);
    res.json({ success: true, message: "OK", data: invoice, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function getInvoicePayments(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const invoiceNo = req.params.invoiceNo;
    const payments = financeService.getInvoicePayments(invoiceNo);
    res.json({ success: true, message: "OK", data: payments, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function payInvoice(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validatePositiveInteger(req.params.id, "ID invoice");

    normalizeInvoicePaymentPayload(req.body);
    const validAmount = validatePositiveFiniteAmount(req.body.amount, "Nominal pembayaran");

    const idempotencyKey = extractIdempotencyKey(req);

    const rawDetails = req.body.details || req.body;
    normalizeInvoicePaymentPayload(rawDetails);

    const actorRole = String(req.user?.role || "").trim().toLowerCase();
    const actorUserId = String(req.user?.userId || "").trim().toLowerCase();
    if (
      !req.user ||
      !actorRole ||
      actorRole === "public" ||
      actorRole === "customer" ||
      actorRole === "messenger" ||
      actorUserId === "usr-public-web" ||
      actorUserId.startsWith("public")
    ) {
      throw new ApiError(
        403,
        "UNAUTHORIZED_PAYMENT_VERIFICATION",
        "Hanya petugas internal yang berwenang yang dapat mencatat pembayaran Finance."
      );
    }

    const details = {
      ...rawDetails,
      autoVerify: true,
      ...(idempotencyKey ? { idempotencyKey } : {}),
    };

    const invoice = financeService.recordPayment(id, validAmount, details, req.user);
    res.json({ success: true, message: "Pembayaran berhasil dicatat.", data: invoice, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function verifyInvoicePayment(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const paymentId = req.params.paymentId || req.body?.paymentId || req.body?.payment_id;
    const invoiceIdentifier = req.params.id;
    const idempotencyKey = extractIdempotencyKey(req);
    const actorId = String(req.user?.userId || (req.user as any)?.id || "");
    const actorRole = String(req.user?.role || "");

    const result = verifyInvoicePaymentAtomic(
      paymentId,
      invoiceIdentifier,
      actorId,
      actorRole,
      idempotencyKey ?? ""
    );

    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

export async function getKasKantor(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const entries = financeService.getAllKasKantor();
    res.json({ success: true, message: "OK", data: entries, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function addKasKantor(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const entry = financeService.addKasKantor(req.body, req.user);
    res.status(201).json({ success: true, message: "Transaksi kas berhasil ditambahkan.", data: entry, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function updateKasKantor(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new ApiError(400, "INVALID_ID", "ID transaksi kas kantor tidak valid.");
    }
    const entry = financeService.updateKasKantor(id, req.body || {}, req.user);
    res.status(200).json({
      success: true,
      message: "Transaksi kas kantor berhasil diperbarui.",
      data: entry,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function getPengeluaran(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const entries = financeService.getAllPengeluaran();
    res.json({ success: true, message: "OK", data: entries, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function addPengeluaran(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const entry = financeService.addPengeluaran(req.body, req.user);
    res.status(201).json({ success: true, message: "Transaksi pengeluaran berhasil ditambahkan.", data: entry, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function payoutCashback(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parseInt(req.params.id, 10);
    const idempotencyKey = extractIdempotencyKey(req);

    if (!idempotencyKey) {
      throw new ApiError(400, "IDEMPOTENCY_KEY_REQUIRED", "Idempotency key (X-Idempotency-Key) wajib disertakan untuk transaksi pencairan cashback.");
    }

    const headerVersion = req.headers["x-expected-version"] as string | undefined;
    const bodyVersion = req.body?.expectedVersion;
    const rawVersion = bodyVersion !== undefined ? bodyVersion : headerVersion;

    if (rawVersion === undefined || rawVersion === null || String(rawVersion).trim() === "") {
      throw new ApiError(400, "EXPECTED_VERSION_REQUIRED", "expectedVersion (X-Expected-Version) wajib disertakan untuk transaksi pencairan cashback.");
    }

    const expectedVersion = Number(rawVersion);
    if (isNaN(expectedVersion) || !Number.isInteger(expectedVersion) || expectedVersion < 0) {
      throw new ApiError(400, "INVALID_EXPECTED_VERSION", "expectedVersion harus berupa bilangan bulat non-negatif (0, 1, 2, ...).");
    }

    const payoutData = {
      ...req.body,
      idempotencyKey,
      expectedVersion,
    };

    const invoice = financeService.payoutCashback(id, payoutData, req.user);
    res.json({
      success: true,
      message: "Pencairan cashback/refund berhasil dicatat dan dibukukan ke Kas Kantor.",
      data: invoice,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function completeInvoice(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parseInt(req.params.id, 10);
    const invoice = financeService.completeInvoice(id, req.user);
    res.json({
      success: true,
      message: "Tagihan berhasil diselesaikan dan diarsipkan.",
      data: invoice,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function completeCashback(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validatePositiveInteger(req.params.id, "ID invoice");
    const idempotencyKey = extractIdempotencyKey(req);

    const invoice = financeService.completeCashback(
      id,
      {
        catatan: req.body?.catatan,
        idempotencyKey,
        expectedVersion: req.body?.expectedVersion,
      },
      req.user
    );
    res.json({
      success: true,
      message: "Transaksi cashback berhasil diselesaikan dan dipindahkan ke Riwayat Cashback.",
      data: invoice,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function getCashbackHistory(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const metode = typeof req.query.metode === "string" ? req.query.metode : undefined;
    const page = req.query.page !== undefined ? Number(req.query.page) : undefined;
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : undefined;
    const result = financeService.getCashbackHistoryPaginated({
      search,
      metode,
      ...(Number.isFinite(page) && (page as number) > 0 ? { page } : {}),
      ...(Number.isFinite(limit) && (limit as number) > 0 ? { limit } : {}),
    });
    res.json({
      success: true,
      message: "OK",
      data: result.rows,
      meta: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteCashbackHistory(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const rawId = req.params.id;
    const result = financeService.deleteCashbackHistory(rawId, req.user);
    res.json({
      success: true,
      message: "Entri Riwayat Cashback berhasil dihapus dari daftar riwayat tanpa mengubah data keuangan.",
      data: result,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteKasKantor(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = req.params.id;
    const reason = req.body?.reason;
    const idempotencyKey = extractIdempotencyKey(req);
    const actorId = String(req.user?.userId || (req.user as any)?.id || "");
    const actorRole = String(req.user?.role || "");

    const result = deletePermanentlyWithAuditAndIdempotency("kas_kantor", id, reason, actorId, actorRole, idempotencyKey ?? "");
    res.status(result.statusCode).json(result.body);
  } catch (err) {
    next(err);
  }
}

export async function deletePengeluaran(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = req.params.id;
    const reason = req.body?.reason;
    const idempotencyKey = extractIdempotencyKey(req);
    const actorId = String(req.user?.userId || (req.user as any)?.id || "");
    const actorRole = String(req.user?.role || "");

    const result = deletePermanentlyWithAuditAndIdempotency("pengeluaran", id, reason, actorId, actorRole, idempotencyKey ?? "");
    res.status(result.statusCode).json(result.body);
  } catch (err) {
    next(err);
  }
}

export async function getKasMessenger(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const filterMessengerId = (req.query.messengerId as string)?.trim() || undefined;
    const result = financeService.getAllKasMessenger(filterMessengerId, req.user);
    res.json({
      success: true,
      message: "OK",
      data: result.data,
      summary: result.summary,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function addKasMessenger(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const entry = financeService.addKasMessenger(req.body, req.user);
    res.status(201).json({ success: true, message: "Kas messenger berhasil dicatat.", data: entry, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function updateKasMessenger(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      throw new ApiError(400, "INVALID_ID", "ID transaksi kas messenger tidak valid.");
    }
    const entry = financeService.updateKasMessenger(id, req.body || {}, req.user);
    res.status(200).json({
      success: true,
      message: "Transaksi kas messenger berhasil diperbarui.",
      data: entry,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function getCashReconciliation(_req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const summary = financeService.getCashLedgerReconciliation();
    res.status(200).json({
      success: true,
      message: "OK",
      data: summary,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteKasMessenger(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = req.params.id;
    const reason = req.body?.reason;
    const idempotencyKey = extractIdempotencyKey(req);
    const actorId = String(req.user?.userId || (req.user as any)?.id || "");
    const actorRole = String(req.user?.role || "");

    const result = deletePermanentlyWithAuditAndIdempotency("kas_messenger", id, reason, actorId, actorRole, idempotencyKey ?? "");
    res.status(result.statusCode).json(result.body);
  } catch (err) {
    next(err);
  }
}

export async function voidInvoicePayment(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validatePositiveInteger(req.params.id, "ID invoice");
    const paymentIdDiscriminated = discriminatePaymentIdentifier(req.params.paymentId);

    const reason = req.body?.reason || req.body?.voidReason || req.body?.alasan;
    const invoice = financeService.voidInvoicePayment(id, paymentIdDiscriminated.value, reason, req.user);
    res.json({
      success: true,
      message: "Pembayaran berhasil dibatalkan (Void) dan jurnal pembalik telah dicatat.",
      data: invoice,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function voidCashbackPayout(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id) || id <= 0) {
      throw new ApiError(400, "VALIDATION_ERROR", "ID invoice harus berupa bilangan bulat positif yang valid.");
    }

    const reason = req.body?.reason || req.body?.voidReason || req.body?.alasan;
    const payoutId = req.body?.payoutId;
    const payoutType = req.body?.payoutType || req.body?.type;
    const invoice = financeService.voidCashbackPayout(id, reason, req.user, { payoutId, payoutType });
    res.json({
      success: true,
      message: "Pencairan cashback berhasil dibatalkan (Void) dan saldo kas telah dipulihkan.",
      data: invoice,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function getVoidAuditHistory(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const history = financeService.getVoidAuditHistory();
    res.json({
      success: true,
      message: "OK",
      data: history,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}




export async function transferMessengerToOffice(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { messengerId, amount, notes } = req.body;
    const idempotencyKey = extractIdempotencyKey(req);
    const user = (req as any).user;
    const result = financeService.transferMessengerToOffice(
      { messengerId, amount: Number(amount), notes, idempotencyKey },
      user
    );
    res.status(200).json({
      success: true,
      data: result,
      message: "Setoran kas messenger ke kas kantor berhasil dibukukan.",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function transferOfficeToMessenger(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const { messengerId, amount, notes } = req.body;
    const resolvedKey = extractIdempotencyKey(req);
    const user = (req as any).user;
    const result = financeService.transferOfficeToMessenger(
      { messengerId, amount: Number(amount), notes, idempotencyKey: resolvedKey },
      user
    );
    res.status(200).json({
      success: true,
      data: result,
      message: "Penyerahan kas operasional kantor ke kurir berhasil dibukukan.",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}

export async function getSalesOrders(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const orders = orderService.getAllSalesOrders();
    res.json({ success: true, message: "OK", data: orders, timestamp: new Date().toISOString() });
  } catch (err) {
    next(err);
  }
}

export async function createSalesOrder(req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const idempotencyKey = extractIdempotencyKey(req);
    const { order, isExisting } = orderService.createOrderWithIdempotency(req.body, req.user, idempotencyKey, {
      enforcePaymentVerificationAuthority: true,
      autoVerifyValidInitialPayment: true,
    });
    res.status(isExisting ? 200 : 201).json({
      success: true,
      message: isExisting ? "Data penjualan sudah ada (idempotent)." : "Data penjualan berhasil dibuat.",
      data: order,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
}
