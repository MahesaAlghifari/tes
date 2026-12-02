/**
 * Canonical Idempotency Key Extraction Helper
 * Supports X-Idempotency-Key, Idempotency-Key headers and body fallbacks uniformly.
 */

import { Request } from "express";

export function extractIdempotencyKey(req: Request): string | undefined {
  const headerVal =
    (typeof req.headers["x-idempotency-key"] === "string"
      ? req.headers["x-idempotency-key"]
      : Array.isArray(req.headers["x-idempotency-key"])
        ? req.headers["x-idempotency-key"][0]
        : undefined) ||
    (typeof req.headers["idempotency-key"] === "string"
      ? req.headers["idempotency-key"]
      : Array.isArray(req.headers["idempotency-key"])
        ? req.headers["idempotency-key"][0]
        : undefined);

  const body = (req.body || {}) as Record<string, any>;
  const raw =
    headerVal ??
    body.idempotencyKey ??
    body.clientRequestId ??
    body.details?.idempotencyKey ??
    body.details?.clientRequestId ??
    body.details?.transactionRef;

  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}
