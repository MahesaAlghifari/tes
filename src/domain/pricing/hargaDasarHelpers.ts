import { SamsatCostItem, PricingItem, SamsatMasterItem, WilayahAdministratif, ResolvedTariff } from "./types";

export type VehicleCategory = "Mobil" | "Motor";

export const NATIONAL_TARGET_ID = "__NATIONAL_STANDARD__";
export const MAX_NOMINAL_VALUE = 1_000_000_000;

export function formatSamsatRegionParts(
  samsat: Pick<
    SamsatMasterItem,
    "kode_kabupaten_kota" | "nama_kabupaten_kota" | "jenis_wilayah" | "nama_provinsi"
  >,
  getWilayahByKode?: (kode: string) => WilayahAdministratif | undefined
): {
  regionLabel: string | null;
  provinceLabel: string | null;
  fullLabel: string;
} {
  const wilayahMeta = samsat.kode_kabupaten_kota
    ? getWilayahByKode?.(samsat.kode_kabupaten_kota)
    : undefined;

  const rawRegionName = (
    samsat.nama_kabupaten_kota ||
    wilayahMeta?.nama_kabupaten_kota ||
    ""
  ).trim();
  const rawJenis = samsat.jenis_wilayah || wilayahMeta?.jenis_wilayah;
  const rawProvince = (samsat.nama_provinsi || wilayahMeta?.nama_provinsi || "").trim();

  let regionLabel: string | null = null;
  if (rawRegionName) {
    if (/^(kabupaten|kota)\b/i.test(rawRegionName)) {
      regionLabel = rawRegionName;
    } else if (rawJenis === "Kabupaten" || rawJenis === "Kota") {
      regionLabel = `${rawJenis} ${rawRegionName}`;
    } else {
      regionLabel = rawRegionName;
    }
  }

  const provinceLabel = rawProvince || null;
  const fullLabel =
    regionLabel && provinceLabel
      ? `${regionLabel} · ${provinceLabel}`
      : regionLabel || provinceLabel || "Wilayah belum terpetakan";

  return { regionLabel, provinceLabel, fullLabel };
}

export function getSamsatSearchableText(
  samsat: SamsatMasterItem,
  getWilayahByKode?: (kode: string) => WilayahAdministratif | undefined
): string {
  const { regionLabel, provinceLabel } = formatSamsatRegionParts(samsat, getWilayahByKode);
  return `${samsat.name} ${regionLabel || ""} ${samsat.wilayah || ""} ${provinceLabel || ""}`.toLowerCase();
}

export interface ComponentDraftValue {
  priceText: string;
  isActive: boolean;
}

export type DraftMap = Record<string, ComponentDraftValue>;

export interface DualComponentDraft {
  r4Text: string;
  r2Text: string;
}

export type DualDraftMap = Record<string, DualComponentDraft>;

export function formatRupiah(value: number): string {
  return `Rp ${Math.round(value).toLocaleString("id-ID")}`;
}

export function isMasterComponentActive(item: SamsatCostItem): boolean {
  return item.active !== false && item.isActive !== false;
}

export function getNationalPriceForVehicle(
  item: SamsatCostItem,
  vehicle: VehicleCategory
): number | null {
  if (item.isConfigured === false) return null;
  const r4 = item.basePrice ?? item.biayaDasar ?? null;
  if (vehicle === "Motor") {
    const r2 = item.basePriceR2 ?? item.biayaDasarR2;
    if (r2 !== undefined && r2 !== null) return Number(r2);
    return r4 !== null ? Number(r4) : null;
  }
  return r4 !== null ? Number(r4) : null;
}

export function getNationalActiveForVehicle(
  item: PricingItem | SamsatCostItem,
  vehicle: VehicleCategory
): boolean {
  const rec = item as Partial<SamsatCostItem>;
  if (vehicle === "Motor") {
    if (rec.vehicleScope === "Mobil") return false;
    if (rec.activeR2 !== undefined) return rec.activeR2 !== false;
    if (rec.isActiveR2 !== undefined) return rec.isActiveR2 !== false;
  } else {
    if (rec.vehicleScope === "Motor") return false;
  }
  return rec.active !== false && rec.isActive !== false;
}

export function isEligibleActiveSamsatComponent(
  item: PricingItem | SamsatCostItem | null | undefined,
  options?: {
    category?: "Mutasi Masuk" | "Mutasi Keluar";
    vehicleType?: VehicleCategory;
  }
): boolean {
  if (!item) return false;
  const rec = item as Partial<SamsatCostItem>;
  if (options?.category) {
    const cat = String(rec.category || rec.kategori || "").trim();
    if (cat !== options.category) return false;
  }
  if (options?.vehicleType) {
    return getNationalActiveForVehicle(item, options.vehicleType);
  }
  return rec.active !== false && rec.isActive !== false;
}

export function parseIntegerTariffInput(
  rawValue: string,
  allowEmpty: boolean
): { valid: boolean; value: number | null; error?: string } {
  const trimmed = rawValue.trim();
  if (trimmed === "") {
    return allowEmpty
      ? { valid: true, value: null }
      : { valid: false, value: null, error: "Nominal wajib diisi." };
  }
  const cleaned = trimmed.replace(/\s+/g, "");
  if (!/^\d{1,3}(\.\d{3})*$|^\d+$/.test(cleaned)) {
    return {
      valid: false,
      value: null,
      error: "Masukkan angka bulat non-negatif.",
    };
  }
  const normalizedDigits = cleaned.replace(/\./g, "");
  const parsed = Number(normalizedDigits);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > MAX_NOMINAL_VALUE) {
    return {
      valid: false,
      value: null,
      error: "Nominal harus antara Rp 0 hingga Rp 1.000.000.000.",
    };
  }
  return { valid: true, value: parsed };
}

export function buildDraftMapForTarget(
  targetId: string,
  vehicle: VehicleCategory,
  nationalItems: SamsatCostItem[],
  resolveEffectiveTariff: (
    samsatId: string,
    pricingItemId: string,
    jurisdiction: "ASAL" | "TUJUAN" | "STANDARD",
    vehicleType: VehicleCategory
  ) => ResolvedTariff
): DraftMap {
  const next: DraftMap = {};
  if (targetId === NATIONAL_TARGET_ID) {
    nationalItems.forEach((item) => {
      const isActive = getNationalActiveForVehicle(item, vehicle);
      let priceText = "";
      if (item.isConfigured !== false) {
        if (vehicle === "Motor") {
          const explicitR2 = item.basePriceR2 ?? item.biayaDasarR2;
          if (explicitR2 !== undefined && explicitR2 !== null) {
            priceText = String(Math.round(Number(explicitR2)));
          }
        } else if (item.basePrice !== undefined && item.basePrice !== null) {
          priceText = String(Math.round(Number(item.basePrice)));
        }
      }
      next[item.id] = { priceText, isActive };
    });
  } else {
    nationalItems.forEach((item) => {
      const resolved = resolveEffectiveTariff(
        targetId,
        item.id,
        "STANDARD",
        vehicle
      );
      const hasOverride =
        resolved.source === "OVERRIDE" && resolved.overridePrice !== null;
      next[item.id] = {
        priceText: hasOverride ? String(resolved.overridePrice) : "",
        isActive: resolved.isMasterActive,
      };
    });
  }
  return next;
}

export function areDraftMapsEqual(a: DraftMap, b: DraftMap): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const left = a[k];
    const right = b[k];
    if (!left || !right) return false;
    if (
      left.priceText.trim() !== right.priceText.trim() ||
      left.isActive !== right.isActive
    ) {
      return false;
    }
  }
  return true;
}

export function buildDualDraftMapForTarget(
  targetId: string,
  items: SamsatCostItem[],
  resolveEffectiveTariff: (
    samsatId: string,
    pricingItemId: string,
    jurisdiction: "ASAL" | "TUJUAN" | "STANDARD",
    vehicleType: VehicleCategory
  ) => ResolvedTariff
): DualDraftMap {
  const next: DualDraftMap = {};
  if (targetId === NATIONAL_TARGET_ID) {
    items.forEach((item) => {
      let r4Text = "";
      let r2Text = "";
      if (item.isConfigured !== false) {
        if (item.basePrice !== undefined && item.basePrice !== null) {
          r4Text = String(Math.round(Number(item.basePrice)));
        }
        const explicitR2 = item.basePriceR2 ?? item.biayaDasarR2;
        if (explicitR2 !== undefined && explicitR2 !== null) {
          r2Text = String(Math.round(Number(explicitR2)));
        }
      }
      next[item.id] = { r4Text, r2Text };
    });
  } else {
    items.forEach((item) => {
      const r4 = resolveEffectiveTariff(targetId, item.id, "STANDARD", "Mobil");
      const r2 = resolveEffectiveTariff(targetId, item.id, "STANDARD", "Motor");
      next[item.id] = {
        r4Text: r4.source === "OVERRIDE" && r4.overridePrice !== null ? String(r4.overridePrice) : "",
        r2Text: r2.source === "OVERRIDE" && r2.overridePrice !== null ? String(r2.overridePrice) : "",
      };
    });
  }
  return next;
}

export type DualSourceVariant = "standard" | "override" | "mixed" | "unconfigured";

export function resolveDualSourceDisplay(
  r4: ResolvedTariff | null,
  r2: ResolvedTariff | null,
  isNationalSelected: boolean,
  isNationalConfigured?: boolean
): { label: string; variant: DualSourceVariant } {
  if (isNationalSelected) {
    if (isNationalConfigured === false) {
      return { label: "Belum Diatur", variant: "unconfigured" };
    }
    return { label: "Standar", variant: "standard" };
  }

  const labelForSingle = (r: ResolvedTariff | null): "Khusus" | "Standar" | "Belum Diatur" => {
    if (!r) return "Belum Diatur";
    if (r.source === "OVERRIDE" && r.overridePrice !== null) return "Khusus";
    if (r.status === "NOT_CONFIGURED" || r.effectivePrice === null) return "Belum Diatur";
    return "Standar";
  };

  const s4 = labelForSingle(r4);
  const s2 = labelForSingle(r2);

  if (s4 === s2) {
    if (s4 === "Khusus") return { label: "Khusus", variant: "override" };
    if (s4 === "Standar") return { label: "Standar", variant: "standard" };
    return { label: "Belum Diatur", variant: "unconfigured" };
  }

  return {
    label: `R4: ${s4} · R2: ${s2}`,
    variant: "mixed",
  };
}

export function areDualDraftMapsEqual(a: DualDraftMap, b: DualDraftMap): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    const left = a[k];
    const right = b[k];
    if (!left || !right) return false;
    if (
      left.r4Text.trim() !== right.r4Text.trim() ||
      left.r2Text.trim() !== right.r2Text.trim()
    ) {
      return false;
    }
  }
  return true;
}
