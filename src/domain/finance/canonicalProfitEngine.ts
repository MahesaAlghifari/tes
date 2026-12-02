/**
 * Canonical Invoice Profit, Proportional COGS, and Hold Status Engine
 * Single Source of Truth shared between Backend services/repositories and Frontend analytics/stores.
 *
 * Financial Invariants:
 * - recognizedRevenue = Math.min(verifiedPaid, totalTagihan) (overpayment is custodial liability, not revenue).
 * - totalDirectCost = Math.max(0, biayaSamsat) + Math.max(0, biayaLainnya).
 * - Anomaly guard: when totalTagihan > 0 && biayaSamsat > totalTagihan => HOLD_ANOMALY (grossProfit = 0, matchedCOGS = 0).
 * - Pending/Draft cost guard: HOLD_COST_PENDING when cost is unverified/estimated/draft (unless isExplicitZero) => grossProfit = 0, matchedCOGS = 0.
 * - Proportional COGS matching: alpha = totalTagihan > 0 ? totalDirectCost / totalTagihan : 0;
 *   matchedCOGS = Math.min(totalDirectCost, Math.round(alpha * recognizedRevenue));
 *   grossProfit = Math.max(0, recognizedRevenue - matchedCOGS).
 */

export interface CanonicalProfitEngineInput {
  totalTagihan: number;
  verifiedPaid: number;
  biayaSamsat: number;
  biayaLainnya?: number;
  isExplicitZero?: boolean;
  isDraftEstimate?: boolean;
  isCostVerified?: boolean | number | null;
  costVerificationStatus?: string | null;
  costClassification?: string | null;
  costCompletenessStatus?: string | null;
  profitStatus?: string | null;
}

export interface CanonicalProfitEngineResult {
  totalTagihan: number;
  verifiedPaid: number;
  recognizedRevenue: number;
  biayaSamsat: number;
  biayaLainnya: number;
  totalDirectCost: number;
  alpha: number;
  matchedCOGS: number;
  grossProfit: number;
  isAnomaly: boolean;
  isCostHoldPending: boolean;
  isExplicitZero: boolean;
  holdStatus: "NONE" | "HOLD_ANOMALY" | "HOLD_COST_PENDING";
  profitStatus: "PENDING" | "REALIZED" | "HOLD_ANOMALY" | "HOLD_COST_PENDING";
}

function toCleanInt(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n);
}

export function isCanonicalExplicitZero(input: {
  biayaSamsat?: unknown;
  isExplicitZero?: unknown;
  isZeroCostPromotion?: unknown;
  costClassification?: unknown;
}): boolean {
  const samsat = toCleanInt(input.biayaSamsat);
  const cls = String(input.costClassification || "").trim().toUpperCase();
  return Boolean(
    input.isExplicitZero ||
      input.isZeroCostPromotion ||
      (samsat === 0 && (cls === "EXPLICIT_ZERO" || cls === "DEFINITIVE"))
  );
}

export function isCanonicalCostHoldPending(input: {
  isAnomaly?: boolean;
  isExplicitZero?: boolean;
  isDraftEstimate?: unknown;
  isCostVerified?: unknown;
  costVerificationStatus?: unknown;
  costClassification?: unknown;
  costCompletenessStatus?: unknown;
  profitStatus?: unknown;
}): boolean {
  if (input.isAnomaly) return false;
  if (input.isExplicitZero) return false;

  const costVerifUpper = String(input.costVerificationStatus || "").trim().toUpperCase();
  const costClassUpper = String(input.costClassification || "").trim().toUpperCase();
  const costComplUpper = String(input.costCompletenessStatus || "").trim().toUpperCase();
  const profitStatUpper = String(input.profitStatus || "").trim().toUpperCase();
  const explicitFalseVerified =
    input.isCostVerified === false ||
    input.isCostVerified === 0;

  return Boolean(
    input.isDraftEstimate ||
      explicitFalseVerified ||
      costVerifUpper === "PENDING_VERIFICATION" ||
      costVerifUpper === "ESTIMATED" ||
      costVerifUpper === "UNCONFIGURED" ||
      costClassUpper === "ESTIMATED" ||
      costClassUpper === "ESTIMATED_COST" ||
      costClassUpper === "UNCONFIGURED" ||
      costComplUpper === "PARTIAL_ESTIMATE" ||
      profitStatUpper === "HOLD_COST_PENDING"
  );
}

export function resolveCanonicalInvoiceProfitAndHold(
  input: CanonicalProfitEngineInput
): CanonicalProfitEngineResult {
  const totalTagihan = toCleanInt(input.totalTagihan);
  const verifiedPaid = toCleanInt(input.verifiedPaid);
  const biayaSamsat = toCleanInt(input.biayaSamsat);
  const biayaLainnya = toCleanInt(input.biayaLainnya);
  const totalDirectCost = biayaSamsat + biayaLainnya;
  const isExplicitZero = Boolean(input.isExplicitZero);

  const recognizedRevenue = Math.min(verifiedPaid, totalTagihan);
  const sisaTagihan = Math.max(0, totalTagihan - verifiedPaid);
  const overpayment = Math.max(0, verifiedPaid - totalTagihan);

  const isAnomaly = totalTagihan > 0 && biayaSamsat > totalTagihan;
  const isCostHoldPending = isCanonicalCostHoldPending({
    isAnomaly,
    isExplicitZero,
    isDraftEstimate: input.isDraftEstimate,
    isCostVerified: input.isCostVerified,
    costVerificationStatus: input.costVerificationStatus,
    costClassification: input.costClassification,
    costCompletenessStatus: input.costCompletenessStatus,
    profitStatus: input.profitStatus,
  });

  const alpha = totalTagihan > 0 ? totalDirectCost / totalTagihan : 0;
  const matchedCOGS =
    isAnomaly || isCostHoldPending
      ? 0
      : isExplicitZero
      ? Math.min(biayaLainnya, recognizedRevenue)
      : Math.min(totalDirectCost, Math.round(alpha * recognizedRevenue));

  const grossProfit =
    isAnomaly || isCostHoldPending
      ? 0
      : Math.max(0, recognizedRevenue - matchedCOGS);

  const holdStatus: "NONE" | "HOLD_ANOMALY" | "HOLD_COST_PENDING" = isAnomaly
    ? "HOLD_ANOMALY"
    : isCostHoldPending
    ? "HOLD_COST_PENDING"
    : "NONE";

  const isSettled = (sisaTagihan === 0 || overpayment > 0) && (totalTagihan > 0 || isExplicitZero);
  const profitStatus: "PENDING" | "REALIZED" | "HOLD_ANOMALY" | "HOLD_COST_PENDING" = isAnomaly
    ? "HOLD_ANOMALY"
    : isCostHoldPending
    ? "HOLD_COST_PENDING"
    : isSettled
    ? "REALIZED"
    : "PENDING";

  return {
    totalTagihan,
    verifiedPaid,
    recognizedRevenue,
    biayaSamsat,
    biayaLainnya,
    totalDirectCost,
    alpha,
    matchedCOGS,
    grossProfit,
    isAnomaly,
    isCostHoldPending,
    isExplicitZero,
    holdStatus,
    profitStatus,
  };
}
