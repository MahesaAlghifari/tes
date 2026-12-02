/**
 * Canonical Service Registry & Standard Baselines (Single Source of Truth)
 * Shared across Frontend UI/Stores and Backend Repositories/Services.
 *
 * Consolidates all fragmented service ID/slug/code/display mappers,
 * R2/R4 standard fee baselines, and estimation template ID mappings.
 */

export interface CanonicalServiceDefinition {
  id: string;
  kodeLayanan: string;
  slug: string;
  displayName: string;
  requiresDestination: boolean;
  baseline: {
    jasa: number;
    jasaR4: number;
    jasaR2: number;
    kurir: number;
  };
  templateIds: {
    Mobil: string;
    Motor: string;
  } | null;
  aliases: readonly string[];
}

export const CANONICAL_SERVICE_DEFINITIONS: readonly CanonicalServiceDefinition[] = [
  {
    id: "svc-perp-1th",
    kodeLayanan: "PERP_1THN",
    slug: "perpanjangan-1-tahun",
    displayName: "Perpanjangan 1 Tahun",
    requiresDestination: false,
    baseline: { jasa: 250000, jasaR4: 250000, jasaR2: 200000, kurir: 50000 },
    templateIds: { Mobil: "template-pajak-tahunan-r4", Motor: "template-pajak-tahunan-r2" },
    aliases: [
      "svc-perp-1th",
      "perp_1thn",
      "perpanjangan-1-tahun",
      "perpanjangan 1 tahun",
      "tahunan",
      "perpanjangan stnk tahunan",
      "perpanjangan stnk",
      "perpanjangan-stnk",
      "perpanjangan-1",
    ],
  },
  {
    id: "svc-perp-5th",
    kodeLayanan: "PERP_5THN",
    slug: "perpanjangan-5-tahun",
    displayName: "Perpanjangan 5 Tahun",
    requiresDestination: false,
    baseline: { jasa: 500000, jasaR4: 500000, jasaR2: 300000, kurir: 50000 },
    templateIds: { Mobil: "template-pajak-5-tahun-r4", Motor: "template-pajak-5-tahun-r2" },
    aliases: [
      "svc-perp-5th",
      "perp_5thn",
      "perpanjangan-5-tahun",
      "perpanjangan 5 tahun",
      "5 tahunan",
      "perpanjangan plat 5 tahun",
      "ganti plat 5 tahun",
    ],
  },
  {
    id: "svc-mut-asal",
    kodeLayanan: "MUT_ASAL",
    slug: "mutasi-antar-samsat",
    displayName: "Mutasi Antar Samsat",
    requiresDestination: true,
    baseline: { jasa: 800000, jasaR4: 800000, jasaR2: 500000, kurir: 50000 },
    templateIds: { Mobil: "template-mutasi-as-r4", Motor: "template-mutasi-as-r2" },
    aliases: [
      "svc-mut-asal",
      "mut_asal",
      "mutasi-antar-samsat",
      "mutasi antar samsat",
      "mutasi asal samsat",
      "mutasi-asal",
      "mutasi as",
      "mutasi-as",
      "mutasi satu daerah",
      "mutasi lokal",
    ],
  },
  {
    id: "svc-mut-antar",
    kodeLayanan: "MUT_ANTAR",
    slug: "mutasi-luar-daerah",
    displayName: "Mutasi Luar Daerah",
    requiresDestination: true,
    baseline: { jasa: 1500000, jasaR4: 1500000, jasaR2: 500000, kurir: 50000 },
    templateIds: { Mobil: "template-mutasi-ld-r4", Motor: "template-mutasi-ld-r2" },
    aliases: [
      "svc-mut-antar",
      "mut_antar",
      "mutasi-luar-daerah",
      "mutasi luar daerah",
      "mutasi-antar-daerah",
      "mutasi antar daerah",
      "mutasi keluar daerah",
      "mutasi ld",
      "mutasi-ld",
    ],
  },
  {
    id: "svc-balik-nama",
    kodeLayanan: "BALIK_NAMA",
    slug: "balik-nama",
    displayName: "Balik Nama",
    requiresDestination: true,
    baseline: { jasa: 1200000, jasaR4: 1200000, jasaR2: 750000, kurir: 50000 },
    templateIds: { Mobil: "template-bbn-r4", Motor: "template-bbn-r2" },
    aliases: [
      "svc-balik-nama",
      "balik_nama",
      "balik-nama",
      "balik nama",
      "bbn",
      "bbn-kb",
    ],
  },
  {
    id: "svc-tarik-berkas",
    kodeLayanan: "TARIK_BERKAS",
    slug: "tarik-berkas",
    displayName: "Tarik Berkas",
    requiresDestination: false,
    baseline: { jasa: 600000, jasaR4: 600000, jasaR2: 400000, kurir: 50000 },
    templateIds: null,
    aliases: [
      "svc-tarik-berkas",
      "tarik_berkas",
      "tarik-berkas",
      "tarik berkas",
      "cabut berkas",
    ],
  },
  {
    id: "svc-duplikat-stnk",
    kodeLayanan: "DUPLIKAT_STNK",
    slug: "duplikat-stnk",
    displayName: "Duplikat STNK",
    requiresDestination: false,
    baseline: { jasa: 350000, jasaR4: 350000, jasaR2: 200000, kurir: 50000 },
    templateIds: null,
    aliases: [
      "svc-duplikat-stnk",
      "duplikat_stnk",
      "duplikat-stnk",
      "duplikat stnk",
      "stnk hilang",
    ],
  },
  {
    id: "svc-lainnya",
    kodeLayanan: "LAINNYA",
    slug: "lainnya",
    displayName: "Lainnya",
    requiresDestination: false,
    baseline: { jasa: 300000, jasaR4: 300000, jasaR2: 200000, kurir: 50000 },
    templateIds: null,
    aliases: ["svc-lainnya", "lainnya"],
  },
];

const BY_EXACT_KEY = new Map<string, CanonicalServiceDefinition>();
for (const def of CANONICAL_SERVICE_DEFINITIONS) {
  BY_EXACT_KEY.set(def.id.toLowerCase(), def);
  BY_EXACT_KEY.set(def.kodeLayanan.toLowerCase(), def);
  BY_EXACT_KEY.set(def.slug.toLowerCase(), def);
  BY_EXACT_KEY.set(def.displayName.toLowerCase(), def);
  for (const alias of def.aliases) {
    BY_EXACT_KEY.set(alias.toLowerCase(), def);
  }
}

export const SERVICE_STANDARD_BASELINES: Record<
  string,
  { jasa: number; jasaR4?: number; jasaR2?: number; kurir: number }
> = Object.fromEntries(
  CANONICAL_SERVICE_DEFINITIONS.map((def) => [def.displayName, { ...def.baseline }])
);

/**
 * Multi-key baseline view derived directly from CANONICAL_SERVICE_DEFINITIONS
 * (includes jasaR2, jasaR4, jasa, kurir for id, slug, and displayName).
 */
export const SERVICE_CANONICAL_BASELINES: Record<
  string,
  { jasa: number; jasaR4: number; jasaR2: number; kurir: number }
> = CANONICAL_SERVICE_DEFINITIONS.reduce((acc, def) => {
  acc[def.id] = { ...def.baseline };
  acc[def.slug] = { ...def.baseline };
  acc[def.displayName] = { ...def.baseline };
  return acc;
}, {} as Record<string, { jasa: number; jasaR4: number; jasaR2: number; kurir: number }>);

export const SLUG_TO_DISPLAY_NAME: Record<string, string> = CANONICAL_SERVICE_DEFINITIONS.reduce(
  (acc, def) => {
    acc[def.id] = def.displayName;
    acc[def.slug] = def.displayName;
    return acc;
  },
  {} as Record<string, string>
);

export type ServiceLookupInput =
  | string
  | {
      id?: string | null;
      kode_layanan?: string | null;
      nama_layanan?: string | null;
      serviceId?: string | null;
      serviceName?: string | null;
    }
  | null
  | undefined;

function extractServiceLookupCandidates(input: ServiceLookupInput): string[] {
  if (input === null || input === undefined) return [];
  if (typeof input === "string") {
    const trimmed = input.trim();
    return trimmed ? [trimmed] : [];
  }
  if (typeof input === "object") {
    const raw = [
      input.id,
      input.kode_layanan,
      input.nama_layanan,
      input.serviceId,
      input.serviceName,
    ];
    return raw
      .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
      .map((v) => v.trim());
  }
  return [];
}

function matchSingleCandidateDefinition(candidate: string): CanonicalServiceDefinition | null {
  const normalized = candidate.toLowerCase().trim();
  if (!normalized) return null;

  const exact = BY_EXACT_KEY.get(normalized);
  if (exact) return exact;

  if (
    normalized.includes("luar daerah") ||
    normalized.includes("mutasi-luar") ||
    normalized.includes("mutasi luar") ||
    normalized.includes("antar daerah") ||
    normalized.includes("mutasi-antar-daerah")
  ) {
    return BY_EXACT_KEY.get("svc-mut-antar")!;
  }
  if (
    normalized.includes("antar samsat") ||
    normalized.includes("mutasi-antar-samsat") ||
    normalized.includes("asal samsat") ||
    normalized.includes("mutasi-asal") ||
    normalized.includes("mutasi-antar") ||
    normalized.includes("antar")
  ) {
    return BY_EXACT_KEY.get("svc-mut-asal")!;
  }
  if (normalized.includes("luar")) return BY_EXACT_KEY.get("svc-mut-antar")!;
  if (
    normalized.includes("1 tahun") ||
    normalized.includes("1-tahun") ||
    normalized.includes("perpanjangan-stnk") ||
    normalized.includes("tahunan") ||
    normalized.includes("perp-1")
  ) {
    return BY_EXACT_KEY.get("svc-perp-1th")!;
  }
  if (
    normalized.includes("5 tahun") ||
    normalized.includes("5-tahun") ||
    normalized.includes("plat") ||
    normalized.includes("perp-5")
  ) {
    return BY_EXACT_KEY.get("svc-perp-5th")!;
  }
  if (normalized.includes("balik") || normalized.includes("bbn")) {
    return BY_EXACT_KEY.get("svc-balik-nama")!;
  }
  if (normalized.includes("tarik")) return BY_EXACT_KEY.get("svc-tarik-berkas")!;
  if (normalized.includes("duplikat")) return BY_EXACT_KEY.get("svc-duplikat-stnk")!;
  if (normalized.includes("lain")) return BY_EXACT_KEY.get("svc-lainnya")!;

  return null;
}

/**
 * Resolves any service identifier, code, slug, display name, or entity object to its canonical definition.
 * Matches exact aliases first across all candidates, then deterministic substring heuristics.
 */
export function resolveCanonicalServiceDefinition(
  input?: ServiceLookupInput
): CanonicalServiceDefinition | null {
  const candidates = extractServiceLookupCandidates(input);
  if (candidates.length === 0) return null;

  for (const candidate of candidates) {
    const exact = BY_EXACT_KEY.get(candidate.toLowerCase());
    if (exact) return exact;
  }

  for (const candidate of candidates) {
    const matched = matchSingleCandidateDefinition(candidate);
    if (matched) return matched;
  }

  return null;
}

export function resolveCanonicalPricingSlug(input?: ServiceLookupInput): string {
  const candidates = extractServiceLookupCandidates(input);
  if (candidates.length === 0) return "mutasi-antar-samsat";
  const def = resolveCanonicalServiceDefinition(input);
  if (def) return def.slug;
  const fallback =
    typeof input === "object" && input !== null
      ? (input.nama_layanan || input.serviceName || input.id || input.serviceId || candidates[0])
      : candidates[0];
  return (
    String(fallback || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "lainnya"
  );
}

export function resolveCanonicalEstimationTemplateId(
  serviceInput: ServiceLookupInput,
  vehicle: "Mobil" | "Motor",
  options?: { allowFallbackToTahunan?: boolean }
): string | null {
  const def = resolveCanonicalServiceDefinition(serviceInput);
  if (def) {
    if (def.templateIds) {
      return vehicle === "Motor" ? def.templateIds.Motor : def.templateIds.Mobil;
    }
    return options?.allowFallbackToTahunan
      ? vehicle === "Motor"
        ? "template-pajak-tahunan-r2"
        : "template-pajak-tahunan-r4"
      : null;
  }
  if (options?.allowFallbackToTahunan) {
    return vehicle === "Motor"
      ? "template-pajak-tahunan-r2"
      : "template-pajak-tahunan-r4";
  }
  return null;
}

export function getCanonicalStandardJasa(
  serviceInput: ServiceLookupInput,
  vehicle: "Mobil" | "Motor" = "Mobil"
): number {
  const def = resolveCanonicalServiceDefinition(serviceInput);
  if (!def) return vehicle === "Mobil" ? 1500000 : 500000;
  return vehicle === "Mobil" ? def.baseline.jasaR4 : def.baseline.jasaR2;
}
