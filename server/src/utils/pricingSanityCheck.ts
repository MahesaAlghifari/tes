import { resolveCanonicalSamsatCogs } from "../../../src/domain/finance/samsatCogs";
import { dbSystemSettingsRepository } from "../repositories/dbSystemSettingsRepository";

/**
 * Server-Side Order Pricing Sanity & Anti-Tampering Validator
 * Admin SUN89 — Biro Jasa Management System
 */

export interface OrderPricingPayload {
  totalBiaya?: number | null;
  totalEstimasi?: number | null;
  biayaJasa?: number | null;
  biayaSamsat?: number | null;
  nominalPkbTerakhir?: number | null;
  nominalSwdkllj?: number | null;
  biayaAntarJemput?: number | null;
  profit?: number | null;
  uangKeluar?: number | null;
  pkb?: number | null;
  swdkllj?: number | null;
  jenisKendaraan?: string | null;
  layanan?: string | null;
  payment?: {
    totalBiaya?: number | null;
    [key: string]: any;
  } | null;
  [key: string]: any;
}

export interface PricingValidationResult {
  isValid: boolean;
  errorCode?: string;
  errorMessage?: string;
  warningMessage?: string;
  resolvedTotalBiaya: number;
  resolvedBiayaJasa: number;
  resolvedBiayaSamsat: number;
  taxFloor: number;
  thresholdsSource?: "DATABASE" | "EXPLICIT_OVERRIDE" | "UNCONFIGURED";
}

export interface PricingSanityThresholds {
  minOfficeFee: number;
  taxFloorToleranceRatio: number;
  source: "DATABASE" | "EXPLICIT_OVERRIDE" | "UNCONFIGURED";
}

/**
 * Resolves pricing sanity thresholds from DB `system_settings` (Single Source of Truth).
 * Marks `source = "UNCONFIGURED"` if queried before database settings are initialized.
 */
export function resolveActivePricingSanityThresholds(
  override?: Partial<{ minOfficeFee: number; taxFloorToleranceRatio: number }>
): PricingSanityThresholds {
  if (
    override &&
    Number.isFinite(Number(override.minOfficeFee)) &&
    Number.isFinite(Number(override.taxFloorToleranceRatio))
  ) {
    return {
      minOfficeFee: Number(override.minOfficeFee),
      taxFloorToleranceRatio: Number(override.taxFloorToleranceRatio),
      source: "EXPLICIT_OVERRIDE",
    };
  }

  const minFeeRes = dbSystemSettingsRepository.getNumericSetting("min_office_fee");
  const ratioRes = dbSystemSettingsRepository.getNumericSetting("tax_floor_tolerance_ratio");
  if (
    minFeeRes.isConfigured &&
    minFeeRes.value !== null &&
    ratioRes.isConfigured &&
    ratioRes.value !== null
  ) {
    return {
      minOfficeFee: minFeeRes.value,
      taxFloorToleranceRatio: ratioRes.value,
      source: "DATABASE",
    };
  }

  return {
    minOfficeFee: 0,
    taxFloorToleranceRatio: 0,
    source: "UNCONFIGURED",
  };
}

/**
 * Validates the pricing sanity and anti-tampering bounds of an incoming order payload.
 *
 * Rules:
 * 1. Basic Numerical Integrity:
 *    - totalBiaya must be a finite positive number (> 0).
 *    - biayaJasa must be finite and non-negative (>= 0).
 *    - biayaSamsat must be finite and non-negative (>= 0).
 *    - biayaAntarJemput (if present) must be non-negative (>= 0).
 * 2. Tax Pass-Through Threshold (Samsat Pass-Through Protection, read from DB `system_settings`):
 *    - If nominalPkbTerakhir > 0, warns when totalBiaya < nominalPkbTerakhir * taxFloorToleranceRatio.
 * 3. Services Without PKB:
 *    - If nominalPkbTerakhir === 0 or omitted, warns when totalBiaya < minOfficeFee.
 */
export function validateOrderPricingSanity(
  payload: OrderPricingPayload,
  thresholdsOverride?: Partial<{ minOfficeFee: number; taxFloorToleranceRatio: number }>
): PricingValidationResult {
  const thresholds = resolveActivePricingSanityThresholds(thresholdsOverride);
  if (!payload || typeof payload !== "object") {
    return {
      isValid: false,
      errorCode: "INVALID_PRICING",
      errorMessage: "Payload order pricing tidak valid.",
      resolvedTotalBiaya: 0,
      resolvedBiayaJasa: 0,
      resolvedBiayaSamsat: 0,
      taxFloor: 0,
    };
  }

  // 1. Resolve raw totalBiaya from canonical or alias fields
  const rawTotal =
    payload.payment?.totalBiaya ??
    payload.totalBiaya ??
    payload.totalEstimasi ??
    payload.biayaJasa;

  if (rawTotal === undefined || rawTotal === null || (rawTotal as any) === "") {
    return {
      isValid: false,
      errorCode: "INVALID_PRICING",
      errorMessage: "Total biaya / total estimasi wajib diisi dan harus berupa angka positif.",
      resolvedTotalBiaya: 0,
      resolvedBiayaJasa: 0,
      resolvedBiayaSamsat: 0,
      taxFloor: 0,
    };
  }

  const totalBiaya = Number(rawTotal);
  if (!Number.isFinite(totalBiaya) || totalBiaya <= 0) {
    return {
      isValid: false,
      errorCode: "INVALID_PRICING",
      errorMessage: "Total biaya order harus berupa bilangan positif lebih dari 0.",
      resolvedTotalBiaya: 0,
      resolvedBiayaJasa: 0,
      resolvedBiayaSamsat: 0,
      taxFloor: 0,
    };
  }

  // 2. Resolve and validate biayaJasa and biayaSamsat
  const rawJasa = payload.biayaJasa ?? payload.profit ?? payload.costSnapshot?.biayaJasa ?? 0;
  const biayaJasa = Number(rawJasa);
  if (!Number.isFinite(biayaJasa) || biayaJasa < 0) {
    return {
      isValid: false,
      errorCode: "INVALID_PRICING",
      errorMessage: "Biaya jasa tidak boleh bernilai negatif.",
      resolvedTotalBiaya: totalBiaya,
      resolvedBiayaJasa: 0,
      resolvedBiayaSamsat: 0,
      taxFloor: 0,
    };
  }

  const rawSamsat = payload.biayaSamsat ?? payload.uangKeluar ?? payload.costSnapshot?.biayaSamsat ?? 0;
  const rawSamsatNum = Number(rawSamsat);
  if (!Number.isFinite(rawSamsatNum) || rawSamsatNum < 0) {
    return {
      isValid: false,
      errorCode: "INVALID_PRICING",
      errorMessage: "Biaya Samsat tidak boleh bernilai negatif.",
      resolvedTotalBiaya: totalBiaya,
      resolvedBiayaJasa: biayaJasa,
      resolvedBiayaSamsat: 0,
      taxFloor: 0,
    };
  }

  const cogsResolution = resolveCanonicalSamsatCogs({
    biayaSamsat: payload.biayaSamsat ?? payload.uangKeluar ?? null,
    biayaJasa,
    biayaAntarJemput: Number(payload.biayaAntarJemput ?? payload.costSnapshot?.biayaAntarJemput ?? 0),
    totalTagihan: totalBiaya,
    pkb: Number(payload.pkb ?? payload.nominalPkbTerakhir ?? payload.costSnapshot?.pkb ?? 0),
    dendaPkb: Number((payload as any).dendaPkb ?? payload.costSnapshot?.dendaPkb ?? 0),
    swdkllj: Number(payload.swdkllj ?? payload.nominalSwdkllj ?? payload.costSnapshot?.swdkllj ?? 0),
    dendaSwdkllj: Number(payload.dendaSwdkllj ?? payload.costSnapshot?.dendaSwdkllj ?? 0),
    costSnapshot: payload.costSnapshot,
    isExplicitZero: Boolean((payload as any).isExplicitZero),
    isDraftEstimate: Boolean((payload as any).isDraftEstimate),
  });
  const biayaSamsat = cogsResolution.biayaSamsat;

  const rawAntarJemput = payload.biayaAntarJemput ?? 0;
  const biayaAntarJemput = Number(rawAntarJemput);
  if (!Number.isFinite(biayaAntarJemput) || biayaAntarJemput < 0) {
    return {
      isValid: false,
      errorCode: "INVALID_PRICING",
      errorMessage: "Biaya antar jemput tidak boleh bernilai negatif.",
      resolvedTotalBiaya: totalBiaya,
      resolvedBiayaJasa: biayaJasa,
      resolvedBiayaSamsat: biayaSamsat,
      taxFloor: 0,
    };
  }

  const rawBiayaLainnya = (payload as any).biayaLainnya ?? (payload as any).biaya_lainnya ?? payload.costSnapshot?.biayaLainnya ?? 0;
  const biayaLainnya = Number(rawBiayaLainnya);
  if (!Number.isFinite(biayaLainnya) || biayaLainnya < 0) {
    return {
      isValid: false,
      errorCode: "INVALID_PRICING",
      errorMessage: "Biaya lainnya tidak boleh bernilai negatif.",
      resolvedTotalBiaya: totalBiaya,
      resolvedBiayaJasa: biayaJasa,
      resolvedBiayaSamsat: biayaSamsat,
      taxFloor: 0,
    };
  }

  // 3. Tax Pass-Through Threshold (Non-blocking warning only — never blocks Buat Order)
  const rawPkb = payload.nominalPkbTerakhir ?? payload.pkb ?? 0;
  const pkb = Number(rawPkb);

  if (Number.isFinite(pkb) && pkb > 0) {
    const taxFloor = pkb;
    if (thresholds.source === "UNCONFIGURED") {
      return {
        isValid: true,
        warningMessage: "Ambang toleransi pajak (tax_floor_tolerance_ratio) belum dikonfigurasi pada database system_settings.",
        resolvedTotalBiaya: totalBiaya,
        resolvedBiayaJasa: biayaJasa,
        resolvedBiayaSamsat: biayaSamsat,
        taxFloor,
        thresholdsSource: thresholds.source,
      };
    }

    const minimumAllowedTotal = pkb * thresholds.taxFloorToleranceRatio;

    if (totalBiaya < minimumAllowedTotal) {
      return {
        isValid: true,
        warningMessage: `Total biaya (Rp ${Math.round(totalBiaya).toLocaleString("id-ID")}) berada di bawah estimasi batas minimum komponen pajak PKB Samsat (Rp ${Math.round(pkb).toLocaleString("id-ID")}).`,
        resolvedTotalBiaya: totalBiaya,
        resolvedBiayaJasa: biayaJasa,
        resolvedBiayaSamsat: biayaSamsat,
        taxFloor,
        thresholdsSource: thresholds.source,
      };
    }

    return {
      isValid: true,
      resolvedTotalBiaya: totalBiaya,
      resolvedBiayaJasa: biayaJasa,
      resolvedBiayaSamsat: biayaSamsat,
      taxFloor,
      thresholdsSource: thresholds.source,
    };
  }

  // 4. Services Without PKB (Non-blocking minimum threshold notice)
  if (thresholds.source === "UNCONFIGURED") {
    return {
      isValid: true,
      warningMessage: "Ambang biaya minimum loket (min_office_fee) belum dikonfigurasi pada database system_settings.",
      resolvedTotalBiaya: totalBiaya,
      resolvedBiayaJasa: biayaJasa,
      resolvedBiayaSamsat: biayaSamsat,
      taxFloor: 0,
      thresholdsSource: thresholds.source,
    };
  }

  if (totalBiaya < thresholds.minOfficeFee) {
    return {
      isValid: true,
      warningMessage: `Total biaya (Rp ${Math.round(totalBiaya).toLocaleString("id-ID")}) berada di bawah ambang biaya operasional loket kantor (Rp ${thresholds.minOfficeFee.toLocaleString("id-ID")}).`,
      resolvedTotalBiaya: totalBiaya,
      resolvedBiayaJasa: biayaJasa,
      resolvedBiayaSamsat: biayaSamsat,
      taxFloor: thresholds.minOfficeFee,
      thresholdsSource: thresholds.source,
    };
  }

  return {
    isValid: true,
    resolvedTotalBiaya: totalBiaya,
    resolvedBiayaJasa: biayaJasa,
    resolvedBiayaSamsat: biayaSamsat,
    taxFloor: thresholds.minOfficeFee,
    thresholdsSource: thresholds.source,
  };
}
