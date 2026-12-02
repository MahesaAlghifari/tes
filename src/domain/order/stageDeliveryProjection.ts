import type { OperationalOrder, StructuredAddress } from "./types";

const ADDRESS_PLACEHOLDER_PATTERNS = new Set([
  "-",
  "--",
  "n/a",
  "na",
  "null",
  "undefined",
  "belum diisi",
  "alamat pengantaran belum diisi",
  "alamat penjemputan belum diisi",
]);

function cleanAddressToken(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (!trimmed) return "";
  if (ADDRESS_PLACEHOLDER_PATTERNS.has(trimmed.toLowerCase())) return "";
  return trimmed;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function appendUniqueSegment(target: string[], rawSegment: string, patternInsideExisting?: RegExp): void {
  const clean = cleanAddressToken(rawSegment);
  if (!clean) return;
  const lower = clean.toLowerCase();
  const alreadyPresent = target.some((existing) => {
    const existingLower = existing.toLowerCase();
    if (existingLower === lower) return true;
    const subParts = existingLower
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (subParts.includes(lower)) return true;
    if (patternInsideExisting && patternInsideExisting.test(existing)) return true;
    return false;
  });
  if (!alreadyPresent) {
    target.push(clean);
  }
}

/**
 * Sanitizes a StructuredAddress for UI rendering so synthetic placeholder defaults
 * ("Alamat pengantaran belum diisi", "-") do not mask real legacy fallback fields.
 */
export function normalizeDisplayStructuredAddress(
  addr?: Partial<StructuredAddress> | string | null
): StructuredAddress | undefined {
  if (!addr) return undefined;
  if (typeof addr === "string") {
    const detail = cleanAddressToken(addr);
    if (!detail) return undefined;
    return {
      kota: "",
      kecamatan: "",
      kelurahan: "",
      detail,
      rtRw: "",
      nomor: "",
      landmark: "",
    };
  }
  const detail = cleanAddressToken(addr.detail);
  const nomor = cleanAddressToken(addr.nomor);
  const rtRw = cleanAddressToken(addr.rtRw);
  const kelurahan = cleanAddressToken(addr.kelurahan);
  const kecamatan = cleanAddressToken(addr.kecamatan);
  const kota = cleanAddressToken(addr.kota);
  const provinsi = cleanAddressToken(addr.provinsi);
  const landmark = cleanAddressToken(addr.landmark);
  const mapsUrl = typeof addr.mapsUrl === "string" && addr.mapsUrl.trim() ? addr.mapsUrl.trim() : undefined;

  if (!detail && !nomor && !rtRw && !kelurahan && !kecamatan && !kota && !provinsi && !landmark && !mapsUrl) {
    return undefined;
  }

  return {
    kota,
    kecamatan,
    kelurahan,
    ...(provinsi ? { provinsi } : {}),
    detail,
    rtRw,
    nomor,
    landmark,
    ...(mapsUrl ? { mapsUrl } : {}),
  };
}

/**
 * Formats Stage 7 delivery address cleanly without mutating input or altering Messenger mapsUrl logic.
 */
export function formatDeliveryAddressDisplay(
  order?: Partial<OperationalOrder> & Record<string, any> | null
): string {
  if (!order || typeof order !== "object") return "Belum diisi";

  const isDatangLangsung =
    String(order.metodeLayanan || "").trim().toLowerCase() === "datang langsung";
  const legacyDetail = cleanAddressToken(order.detailAlamatPengembalian);
  const fallbackRegion =
    cleanAddressToken(order.domisiliPengembalian) ||
    cleanAddressToken(order.wilayahSamsatTujuan) ||
    cleanAddressToken(order.wilayahSamsatAsal);

  const normalizedAddr = normalizeDisplayStructuredAddress(order.alamatPengantaran as any);

  const specificParts: string[] = [];
  if (normalizedAddr) {
    appendUniqueSegment(specificParts, normalizedAddr.detail);
    if (normalizedAddr.nomor) {
      const bareNomor = normalizedAddr.nomor.replace(/^no\.?\s*/i, "").trim();
      const noLabel = /^no\.?\s/i.test(normalizedAddr.nomor)
        ? normalizedAddr.nomor
        : `No. ${normalizedAddr.nomor}`;
      appendUniqueSegment(
        specificParts,
        noLabel,
        bareNomor ? new RegExp(`\\bno\\.?\\s*${escapeRegExp(bareNomor)}\\b`, "i") : undefined
      );
    }
    if (normalizedAddr.rtRw) {
      const bareRt = normalizedAddr.rtRw.replace(/^rt\/?rw\s*/i, "").trim();
      const rtLabel = /^rt\/?rw/i.test(normalizedAddr.rtRw)
        ? normalizedAddr.rtRw
        : `RT/RW ${normalizedAddr.rtRw}`;
      appendUniqueSegment(
        specificParts,
        rtLabel,
        bareRt ? new RegExp(`\\b(?:rt\\/?rw)?\\s*${escapeRegExp(bareRt)}\\b`, "i") : undefined
      );
    }
    appendUniqueSegment(specificParts, normalizedAddr.kelurahan);
    appendUniqueSegment(specificParts, normalizedAddr.kecamatan);
  }

  const cityPart = normalizedAddr?.kota || "";

  // Case 1: Structured address has specific street/kelurahan/kecamatan segments
  if (specificParts.length > 0) {
    const result = [...specificParts];
    appendUniqueSegment(result, cityPart);
    return result.join(", ");
  }

  // Case 2: Datang Langsung without a concrete delivery street or legacy address -> clear pickup label
  if (isDatangLangsung && !legacyDetail) {
    return "Ambil Langsung di Loket";
  }

  // Case 3: Legacy detail fallback (optionally enriched with non-duplicate city/domisili)
  if (legacyDetail) {
    const result: string[] = [];
    appendUniqueSegment(result, legacyDetail);
    appendUniqueSegment(result, cityPart || cleanAddressToken(order.domisiliPengembalian));
    return result.join(", ");
  }

  // Case 4: Partial structured city or region-only fallback for non-Datang Langsung
  const regionOnly: string[] = [];
  appendUniqueSegment(regionOnly, cityPart);
  appendUniqueSegment(regionOnly, fallbackRegion);
  if (regionOnly.length > 0) {
    return regionOnly.join(", ");
  }

  return isDatangLangsung ? "Ambil Langsung di Loket" : "Belum diisi";
}

export interface Stage7HandoverProjection {
  isDelivered: boolean;
  recipientName: string | null;
  relationship: string | null;
}

/**
 * Resolves canonical handover completion status & recipient metadata for Stage 7 views.
 */
export function resolveStage7HandoverDisplay(
  order?: Partial<OperationalOrder> & Record<string, any> | null
): Stage7HandoverProjection {
  if (!order) {
    return { isDelivered: false, recipientName: null, relationship: null };
  }
  const isDelivered = order.deliveryStatus === "Dokumen Diserahkan" || Boolean(order.isReceived);
  const recipientRaw = order.deliveryHandover?.recipientName || order.receiverName || "";
  const recipientName = typeof recipientRaw === "string" && recipientRaw.trim() ? recipientRaw.trim() : null;
  const relRaw = order.deliveryHandover?.relationship || "";
  const relationship = typeof relRaw === "string" && relRaw.trim() ? relRaw.trim() : null;
  return { isDelivered, recipientName, relationship };
}
