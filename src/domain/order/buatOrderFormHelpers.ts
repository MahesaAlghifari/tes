/**
 * Pure Form Helpers for Buat Order:
 * 1. Calendar-accurate PKB validity & overdue duration formatting (informational only)
 * 2. Optional collapsible Biaya Lainnya resolution & validation
 */

import {
  addMonthsToIso,
  addYearsToIso,
  DateParts,
  parseDateParts,
  toIsoDateString,
} from "../estimation/excelDateUtils";
import { getWibTodayString, isValidCalendarDate } from "../../app/utils/orderDateUtils";

export interface PkbValidityStatus {
  kind: "overdue" | "today" | "future";
  years: number;
  months: number;
  days: number;
  message: string;
  expiryIso: string;
  referenceIso: string;
}

export function parseStrictCalendarParts(dateStr?: string | null): DateParts | null {
  if (!dateStr || typeof dateStr !== "string") return null;
  const parts = parseDateParts(dateStr);
  if (!parts) return null;
  if (!isValidCalendarDate(parts.y, parts.m, parts.d)) return null;
  return parts;
}

function diffIsoDays(earlierIso: string, laterIso: string): number {
  const a = parseStrictCalendarParts(earlierIso);
  const b = parseStrictCalendarParts(laterIso);
  if (!a || !b) return 0;
  const msA = Date.UTC(a.y, a.m - 1, a.d);
  const msB = Date.UTC(b.y, b.m - 1, b.d);
  return Math.max(0, Math.round((msB - msA) / 86_400_000));
}

function formatDurationParts(years: number, months: number, days: number): string {
  const segments: string[] = [];
  if (years > 0) segments.push(`${years} tahun`);
  if (months > 0) segments.push(`${months} bulan`);
  if (days > 0) segments.push(`${days} hari`);
  return segments.join(" ");
}

/**
 * Calculates an informational calendar duration between `pkbDateInput` and `referenceDateInput`
 * (defaults to today in Asia/Jakarta WIB). Does not mutate inputs or modify penalty estimation math.
 */
export function formatPkbValidityStatus(
  pkbDateInput?: string | null,
  referenceDateInput?: string | null
): PkbValidityStatus | null {
  const expiryParts = parseStrictCalendarParts(pkbDateInput);
  if (!expiryParts) return null;

  const refIsoRaw = referenceDateInput ? referenceDateInput : getWibTodayString();
  const refParts = parseStrictCalendarParts(refIsoRaw);
  if (!refParts) return null;

  const expiryIso = toIsoDateString(expiryParts);
  const referenceIso = toIsoDateString(refParts);

  if (expiryIso === referenceIso) {
    return {
      kind: "today",
      years: 0,
      months: 0,
      days: 0,
      message: "Masa berlaku PKB berakhir hari ini",
      expiryIso,
      referenceIso,
    };
  }

  const isOverdue = expiryIso < referenceIso;
  const startIso = isOverdue ? expiryIso : referenceIso;
  const endIso = isOverdue ? referenceIso : expiryIso;

  let years = 0;
  while (addYearsToIso(startIso, years + 1) <= endIso) {
    years += 1;
  }
  const afterYearsIso = addYearsToIso(startIso, years);

  let months = 0;
  while (months < 12 && addMonthsToIso(afterYearsIso, months + 1) <= endIso) {
    months += 1;
  }
  const afterMonthsIso = addMonthsToIso(afterYearsIso, months);
  let days = diffIsoDays(afterMonthsIso, endIso);

  // Overdue duration always rounds partial days up to the next full month (never displays "hari")
  if (isOverdue && days > 0) {
    months += 1;
    days = 0;
    if (months >= 12) {
      years += 1;
      months -= 12;
    }
  }

  const durationText = formatDurationParts(years, months, days);
  return {
    kind: isOverdue ? "overdue" : "future",
    years,
    months,
    days,
    message: isOverdue
      ? `Terlambat ${durationText}`
      : `Sisa masa berlaku ${durationText}`,
    expiryIso,
    referenceIso,
  };
}

export interface SimulationDateValidityStatus {
  kind: "empty" | "today" | "future" | "overdue";
  years: number;
  months: number;
  message: string;
  expiryIso: string | null;
  referenceIso: string;
}

/**
 * Pure calendar status formatter for Biaya Layanan Real-Time Simulation date inputs (PKB & STNK).
 * Zero UTC shift, zero /365 or /30 division, treats empty date as non-overdue.
 */
export function formatSimulationDateStatus(
  dateInput?: string | null,
  referenceDateInput?: string | null
): SimulationDateValidityStatus {
  const refIsoRaw = referenceDateInput ? referenceDateInput : getWibTodayString();
  const refParts = parseStrictCalendarParts(refIsoRaw) ?? parseStrictCalendarParts(getWibTodayString())!;
  const referenceIso = toIsoDateString(refParts);

  const expiryParts = parseStrictCalendarParts(dateInput);
  if (!expiryParts) {
    return {
      kind: "empty",
      years: 0,
      months: 0,
      message: "Tanggal belum dipilih (tidak dihitung keterlambatan)",
      expiryIso: null,
      referenceIso,
    };
  }

  const expiryIso = toIsoDateString(expiryParts);
  if (expiryIso === referenceIso) {
    return {
      kind: "today",
      years: 0,
      months: 0,
      message: "Tepat waktu",
      expiryIso,
      referenceIso,
    };
  }

  if (expiryIso > referenceIso) {
    return {
      kind: "future",
      years: 0,
      months: 0,
      message: "Belum jatuh tempo",
      expiryIso,
      referenceIso,
    };
  }

  const startIso = expiryIso;
  const endIso = referenceIso;

  let years = 0;
  while (addYearsToIso(startIso, years + 1) <= endIso) {
    years += 1;
  }
  const afterYearsIso = addYearsToIso(startIso, years);

  let months = 0;
  while (months < 12 && addMonthsToIso(afterYearsIso, months + 1) <= endIso) {
    months += 1;
  }
  const afterMonthsIso = addMonthsToIso(afterYearsIso, months);
  const remainingDays = diffIsoDays(afterMonthsIso, endIso);

  let finalMonths = months + (remainingDays > 0 ? 1 : 0);
  let finalYears = years;
  if (finalMonths >= 12) {
    finalYears += Math.floor(finalMonths / 12);
    finalMonths = finalMonths % 12;
  }

  return {
    kind: "overdue",
    years: finalYears,
    months: finalMonths,
    message: `Terlambat ${finalYears} Tahun ${finalMonths} Bulan`,
    expiryIso,
    referenceIso,
  };
}

export interface ResolvedOptionalOtherCost {
  amount: number;
  description: string;
  valid: boolean;
  error?: string;
}

/**
 * Strips non-digit characters and normalizes leading zeros for Indonesian Rupiah nominal inputs.
 * Preserves single `"0"` when entered, returns `""` when empty.
 */
export function parseNominalDigits(raw: string | number | null | undefined): string {
  if (raw === null || raw === undefined) return "";
  const digits = String(raw).replace(/[^0-9]/g, "");
  if (!digits) return "";
  return digits.replace(/^0+(?=\d)/, "");
}

/**
 * Formats a numeric/digit nominal value using `.` as thousand separator (e.g. `2500000` -> `2.500.000`).
 * Returns `""` when empty/undefined/null.
 */
export function formatNominalThousands(value: string | number | null | undefined): string {
  const digits = parseNominalDigits(value);
  if (!digits) return "";
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function resolveOptionalOtherCost(params: {
  isExpanded: boolean;
  rawAmount: string;
  rawDescription: string;
}): ResolvedOptionalOtherCost {
  const { isExpanded, rawAmount, rawDescription } = params;
  if (!isExpanded) {
    return { amount: 0, description: "", valid: true };
  }

  const trimmedAmount = String(rawAmount ?? "").trim();
  const trimmedDesc = String(rawDescription ?? "").trim();

  if (trimmedAmount === "") {
    return { amount: 0, description: trimmedDesc, valid: true };
  }

  const parsed = Number(trimmedAmount);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return {
      amount: 0,
      description: trimmedDesc,
      valid: false,
      error: "Biaya Lainnya tidak boleh bernilai negatif!",
    };
  }

  return {
    amount: Math.round(parsed),
    description: trimmedDesc,
    valid: true,
  };
}

export function formatIsoToDDMMYYYY(isoDate?: string | null): string {
  const parts = parseStrictCalendarParts(isoDate);
  if (!parts) return "";
  const dd = String(parts.d).padStart(2, "0");
  const mm = String(parts.m).padStart(2, "0");
  const yyyy = String(parts.y).padStart(4, "0");
  return `${dd}/${mm}/${yyyy}`;
}

export function isoToDateObject(isoDate?: string | null): Date | undefined {
  const parts = parseStrictCalendarParts(isoDate);
  if (!parts) return undefined;
  return new Date(parts.y, parts.m - 1, parts.d);
}

export function dateObjectToIso(date?: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) return "";
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  if (!isValidCalendarDate(y, m, d)) return "";
  return toIsoDateString({ y, m, d });
}

export function autoFormatDDMMYYYYInput(rawInput: string): string {
  const digits = String(rawInput ?? "").replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Parses a user-entered date string (dd/mm/yyyy, dd-mm-yyyy, or YYYY-MM-DD).
 * Returns canonical ISO YYYY-MM-DD when valid, "" when blank, or null when invalid.
 */
export function parseDisplayDateToIso(rawInput?: string | null): string | null {
  const trimmed = (rawInput ?? "").trim();
  if (!trimmed) return "";

  const ddmmyyyyMatch = /^(\d{2})[/-](\d{2})[/-](\d{4})$/.exec(trimmed);
  if (ddmmyyyyMatch) {
    const d = Number(ddmmyyyyMatch[1]);
    const m = Number(ddmmyyyyMatch[2]);
    const y = Number(ddmmyyyyMatch[3]);
    if (y < 1900 || y > 2100 || !isValidCalendarDate(y, m, d)) {
      return null;
    }
    return toIsoDateString({ y, m, d });
  }

  const yyyymmddMatch = /^(\d{4})[-/](\d{2})[-/](\d{2})$/.exec(trimmed);
  if (yyyymmddMatch) {
    const y = Number(yyyymmddMatch[1]);
    const m = Number(yyyymmddMatch[2]);
    const d = Number(yyyymmddMatch[3]);
    if (y >= 1900 && y <= 2100 && isValidCalendarDate(y, m, d)) {
      return toIsoDateString({ y, m, d });
    }
    return null;
  }

  return null;
}
