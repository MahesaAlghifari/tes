/**
 * Canonical Google Maps URL Validator & Task-Type Location Resolver
 * Shared across Messenger Views (Pool, Mobile Detail, Card, Samsat) and Unit Tests.
 */

import type { OperationalOrder, StructuredAddress } from "../order/types";
import type { MessengerTaskType } from "./types";
import type { SamsatMasterItem } from "../pricing/types";

export type MapsLocationSource =
  | "PICKUP_MAPS_URL"
  | "PICKUP_ADDRESS"
  | "DELIVERY_MAPS_URL"
  | "DELIVERY_ADDRESS"
  | "SAMSAT_MAPS_URL"
  | "SAMSAT_ADDRESS"
  | "NONE";

export interface ResolvedMapsLocation {
  url: string | null;
  label: string;
  source: MapsLocationSource;
  hasExplicitMapsUrl: boolean;
  isConfiguredInvalidUrl: boolean;
}

const KNOWN_MAPS_HOST_WITHOUT_SCHEME_RE =
  /^(?:maps\.google\.[a-z.]+|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps|maps\.app\.goo\.gl)\S*$/i;

function isPlaceholderValue(val?: string | null): boolean {
  if (!val) return true;
  const clean = String(val).trim();
  if (!clean) return true;
  const lower = clean.toLowerCase();
  return (
    clean === "-" ||
    clean === "--" ||
    lower === "n/a" ||
    lower === "na" ||
    lower === "null" ||
    lower === "undefined" ||
    lower === "jakarta" && false
  );
}

/**
 * Validates and normalizes an external HTTP/HTTPS URL cleanly.
 * Returns null for empty, placeholder, malformed, or unsafe URLs (e.g. javascript:, data:, relative garbage).
 */
export function sanitizeGoogleMapsUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed === "-") return null;

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    if (KNOWN_MAPS_HOST_WITHOUT_SCHEME_RE.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return null;
    }
  }

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function buildStructuredAddressQuery(addr?: Partial<StructuredAddress> | null): string | null {
  if (!addr || typeof addr !== "object") return null;
  const parts = [
    addr.detail,
    addr.nomor ? `No. ${String(addr.nomor).trim()}` : undefined,
    addr.rtRw ? `RT/RW ${String(addr.rtRw).trim()}` : undefined,
    addr.kelurahan,
    addr.kecamatan,
    addr.kota,
  ]
    .map((p) => (typeof p === "string" ? p.trim() : ""))
    .filter((p) => p.length > 0 && !isPlaceholderValue(p));

  if (parts.length === 0) return null;
  return parts.join(", ");
}

function buildSearchMapsUrl(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

function normalizeSamsatMatchText(val?: string | null): string {
  return String(val || "")
    .toLowerCase()
    .replace(/^samsat\s+/i, "")
    .replace(/^(kabupaten|kab\.?|kota\s+administrasi|kota)\s+/i, "")
    .trim();
}

export function findMatchingSamsatOffice(
  order?: Partial<OperationalOrder> | null,
  samsatOffices?: ReadonlyArray<Partial<SamsatMasterItem> & { mapsUrl?: string }>
): (Partial<SamsatMasterItem> & { mapsUrl?: string }) | undefined {
  if (!order || !Array.isArray(samsatOffices) || samsatOffices.length === 0) return undefined;

  const targetId = String((order as any).samsatAsalId || (order as any).samsat_asal_id || "").trim();
  if (targetId && targetId !== "-") {
    const byId = samsatOffices.find((o) => String(o.id || "").trim() === targetId);
    if (byId) return byId;
  }

  const rawName = String(order.wilayahSamsatAsal || (order as any).samsat_asal || "").trim();
  if (!rawName || rawName === "-") return undefined;

  const lowerName = rawName.toLowerCase();
  const normalizedTarget = normalizeSamsatMatchText(rawName);

  return (
    samsatOffices.find((o) => String(o.name || "").trim().toLowerCase() === lowerName) ||
    samsatOffices.find((o) => String(o.wilayah || "").trim().toLowerCase() === lowerName) ||
    samsatOffices.find(
      (o) =>
        normalizeSamsatMatchText(o.name) === normalizedTarget ||
        normalizeSamsatMatchText(o.wilayah) === normalizedTarget
    )
  );
}

/**
 * Resolves the authoritative Google Maps URL strictly according to task type:
 * - Jemput Dokumen: `alamatPenjemputan.mapsUrl` -> structured pickup address
 * - Pengantaran Dokumen: `alamatPengantaran.mapsUrl` -> structured delivery address
 * - Proses Samsat / Jemput Hasil Samsat: Samsat office `maps_url` -> Samsat office address / wilayah
 * Never cross-substitutes customer pickup URL into Delivery or Samsat tasks.
 */
export function resolveTaskMapsLocation(params: {
  taskType: MessengerTaskType | string;
  order?: Partial<OperationalOrder> | null;
  fallbackLocation?: string | null;
  samsatOffices?: ReadonlyArray<Partial<SamsatMasterItem> & { mapsUrl?: string }>;
}): ResolvedMapsLocation {
  const { taskType, order, fallbackLocation, samsatOffices } = params;

  if (taskType === "Proses Samsat" || taskType === "Jemput Hasil Samsat") {
    const office = findMatchingSamsatOffice(order, samsatOffices);
    const rawOfficeMapsUrl =
      office?.maps_url || office?.mapsUrl || (order as any)?.samsatMapsUrl || undefined;
    const validOfficeUrl = sanitizeGoogleMapsUrl(rawOfficeMapsUrl);
    if (validOfficeUrl) {
      return {
        url: validOfficeUrl,
        label: office?.name || order?.wilayahSamsatAsal || "Lokasi Samsat",
        source: "SAMSAT_MAPS_URL",
        hasExplicitMapsUrl: true,
        isConfiguredInvalidUrl: false,
      };
    }

    const hadInvalidOfficeUrl = Boolean(rawOfficeMapsUrl && String(rawOfficeMapsUrl).trim() && rawOfficeMapsUrl !== "-");
    const officeName = String(office?.name || "").trim();
    const officeAlamat = String(office?.alamat || "").trim();
    const samsatRawName = String(order?.wilayahSamsatAsal || (order as any)?.samsat_asal || "").trim();
    const formattedSamsatName =
      officeName ||
      (!isPlaceholderValue(samsatRawName)
        ? samsatRawName.toLowerCase().includes("samsat")
          ? samsatRawName
          : `Samsat ${samsatRawName}`
        : "");

    const samsatParts = [
      formattedSamsatName,
      officeAlamat && !isPlaceholderValue(officeAlamat) ? officeAlamat : "",
    ].filter((p, idx, arr) => p.length > 0 && arr.indexOf(p) === idx);

    const queryText =
      samsatParts.join(", ") ||
      (!isPlaceholderValue(fallbackLocation) && String(fallbackLocation).toLowerCase().includes("samsat")
        ? String(fallbackLocation).trim()
        : "");

    if (!queryText) {
      return {
        url: null,
        label: "Lokasi Samsat belum tersedia",
        source: "NONE",
        hasExplicitMapsUrl: false,
        isConfiguredInvalidUrl: hadInvalidOfficeUrl,
      };
    }

    return {
      url: buildSearchMapsUrl(queryText),
      label: queryText,
      source: "SAMSAT_ADDRESS",
      hasExplicitMapsUrl: false,
      isConfiguredInvalidUrl: hadInvalidOfficeUrl,
    };
  }

  if (taskType === "Pengantaran Dokumen") {
    const rawDeliveryUrl = order?.alamatPengantaran?.mapsUrl;
    const validDeliveryUrl = sanitizeGoogleMapsUrl(rawDeliveryUrl);
    if (validDeliveryUrl) {
      return {
        url: validDeliveryUrl,
        label: buildStructuredAddressQuery(order?.alamatPengantaran) || "Lokasi Pengantaran",
        source: "DELIVERY_MAPS_URL",
        hasExplicitMapsUrl: true,
        isConfiguredInvalidUrl: false,
      };
    }

    const hadInvalidDeliveryUrl = Boolean(rawDeliveryUrl && String(rawDeliveryUrl).trim() && rawDeliveryUrl !== "-");
    const structuredDelivery = buildStructuredAddressQuery(order?.alamatPengantaran);
    const legacyDelivery = !isPlaceholderValue(order?.detailAlamatPengembalian)
      ? String(order?.detailAlamatPengembalian).trim()
      : null;
    const deliveryText =
      structuredDelivery ||
      legacyDelivery ||
      (!isPlaceholderValue(fallbackLocation) ? String(fallbackLocation).trim() : null);

    if (!deliveryText) {
      return {
        url: null,
        label: "Lokasi pengantaran belum tersedia",
        source: "NONE",
        hasExplicitMapsUrl: false,
        isConfiguredInvalidUrl: hadInvalidDeliveryUrl,
      };
    }

    return {
      url: buildSearchMapsUrl(deliveryText),
      label: deliveryText,
      source: "DELIVERY_ADDRESS",
      hasExplicitMapsUrl: false,
      isConfiguredInvalidUrl: hadInvalidDeliveryUrl,
    };
  }

  // Default: Jemput Dokumen
  const rawPickupUrl = order?.alamatPenjemputan?.mapsUrl;
  const validPickupUrl = sanitizeGoogleMapsUrl(rawPickupUrl);
  if (validPickupUrl) {
    return {
      url: validPickupUrl,
      label: buildStructuredAddressQuery(order?.alamatPenjemputan) || "Lokasi Penjemputan",
      source: "PICKUP_MAPS_URL",
      hasExplicitMapsUrl: true,
      isConfiguredInvalidUrl: false,
    };
  }

  const hadInvalidPickupUrl = Boolean(rawPickupUrl && String(rawPickupUrl).trim() && rawPickupUrl !== "-");
  const structuredPickup = buildStructuredAddressQuery(order?.alamatPenjemputan);
  const pickupText =
    structuredPickup ||
    (!isPlaceholderValue(fallbackLocation) ? String(fallbackLocation).trim() : null);

  if (!pickupText) {
    return {
      url: null,
      label: "Lokasi penjemputan belum tersedia",
      source: "NONE",
      hasExplicitMapsUrl: false,
      isConfiguredInvalidUrl: hadInvalidPickupUrl,
    };
  }

  return {
    url: buildSearchMapsUrl(pickupText),
    label: pickupText,
    source: "PICKUP_ADDRESS",
    hasExplicitMapsUrl: false,
    isConfiguredInvalidUrl: hadInvalidPickupUrl,
  };
}
