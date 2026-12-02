/**
 * Invoice Payment Verification Service (Canonical SSOT Facade)
 * Phase 4B Batch 2B -> Consolidated Fase 2D Single Write Path
 *
 * Delegates all database reads/writes strictly to `financeService.verifyPayment`
 * using `DbFinanceRepository`, `DbOrderRepository`, and `DbAuditRepository`.
 */

import type { DatabaseSync } from "node:sqlite";
import { db, getDb } from "../database/db";
import { ApiError } from "../middleware/errorHandler";
import { financeService, validatePaymentMethodSnapshot } from "./financeService";

export { validatePaymentMethodSnapshot };

export interface PaymentMethodSnapshot {
  id: string;
  nama_metode: string;
  bank: string;
  nama_rekening: string;
  nomor_rekening: string;
}

export interface InvoicePaymentRow {
  id: number;
  payment_id: string | null;
  invoice_no: string;
  order_no: string | null;
  nominal: number;
  tanggal_bayar: string;
  metode_pembayaran: string | null;
  metode_pembayaran_id: string | null;
  payment_method_snapshot: string | null;
  status_verifikasi: string;
  kas_kantor_id: number | null;
  is_void: number;
  created_at: string;
}

export interface IdempotencyRow {
  key: string;
  scope: string;
  user_id: string | null;
  resource_id: string | null;
  request_hash: string;
  response_json: string;
}

/**
 * Atomically verifies a customer invoice payment and posts Debit to Kas Kantor.
 * Single canonical write path backed by `financeService.verifyPayment`.
 */
export function verifyInvoicePaymentAtomic(
  paymentId: number | string,
  invoiceIdentifier: number | string,
  actorId: string,
  actorRole: string,
  idempotencyKey: string,
  targetDb?: DatabaseSync
): { success: boolean; data: any; timestamp: string } {
  if (targetDb && targetDb !== getDb() && targetDb !== db) {
    throw new ApiError(
      500,
      "UNSUPPORTED_TARGET_DB",
      "verifyInvoicePaymentAtomic membutuhkan koneksi database aktif (single canonical repository)."
    );
  }

  const result = financeService.verifyPayment({
    strictFinanceContract: true,
    paymentId: paymentId !== undefined && paymentId !== null ? String(paymentId) : "",
    strictInvoiceIdentifier: invoiceIdentifier,
    actorId,
    actorRole,
    idempotencyKey,
  });

  if (!result.strictResponse) {
    throw new ApiError(500, "INTERNAL_ERROR", "Respon verifikasi kanonis tidak tersedia.");
  }

  return result.strictResponse;
}
