import type { CustomCostItem, OperationalOrder } from "./types";
import type { OrderCostBreakdownItem } from "../pricing/types";
import { resolveGeneralCostVariableKeyFromCandidate } from "./generalCostVariables";
import { findRevisionsForCostItem, normalizeCostItemKey } from "./costRevisions";

export interface StageMutasiItemDescriptor {
  key: string;
  pricingId: string;
  name: string;
  basePrice: number;
}

export interface StageMutasiBaseMaps {
  keluarItems: StageMutasiItemDescriptor[];
  masukItems: StageMutasiItemDescriptor[];
  mutasiPricingIdSet: Set<string>;
}

export type InitialEstimateSource =
  | "COST_SNAPSHOT"
  | "COST_SNAPSHOT_BREAKDOWN"
  | "PAYMENT_ESTIMATE"
  | "ORDER_ESTIMATE"
  | "UNAVAILABLE_OVERWRITTEN";

export interface InitialEstimateProjection {
  estimasiAwal: number | null;
  source: InitialEstimateSource;
}

export type StageActualCostStatus = "VERIFIED" | "REPORTED_ACTUAL" | "UNREPORTED";

export interface HydratedStage56CostFields {
  populated: Record<string, string>;
  customCostItems: CustomCostItem[];
  editableBreakdown: OrderCostBreakdownItem[];
  mutasiKeluarTotal: number;
  mutasiMasukTotal: number;
  biayaLainnyaTotal: number;
  coreSum: number;
  customTotal: number;
  projectedTotal: number;
}

export interface OrderStageCostDisplayProjection {
  isStage5Verified: boolean;
  hasReportedActuals: boolean;
  actualStatus: StageActualCostStatus;
  estimasiAwal: number | null;
  estimasiAwalSource: InitialEstimateSource;
  authoritativeFinal: number | null;
  hasProjectedVariance: boolean;
  projectedTotal: number;
  displayTotal: number;
  stage5BiayaAktual: number | null;
}

function toFiniteNumberOrNull(value: unknown): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

const MUTASI_KELUAR_NAME_TO_KEY: Record<string, string> = {
  "legalisir cf": "mutasiKeluarLegalisirCf",
  "legalisir": "mutasiKeluarLegalisir",
  "hadir 2": "mutasiKeluarHadir",
  "hadir": "mutasiKeluarHadir",
  "cek fisik": "mutasiKeluarCf",
  "cf": "mutasiKeluarCf",
  "bantuan": "mutasiKeluarBantuanHadir",
  "cek blokir": "mutasiKeluarCekBlokir",
  "lok. pembukuan": "mutasiKeluarLokPembukuan",
  "pembukuan": "mutasiKeluarLokPembukuan",
  "lok. tu nopil": "mutasiKeluarLokTuNopil",
  "tu nopil": "mutasiKeluarLokTuNopil",
  "lok. tu": "mutasiKeluarLokTu",
  "loksus": "mutasiKeluarLoksus",
  "cetak skp": "mutasiKeluarCetakSkp",
  "skp": "mutasiKeluarCetakSkp",
  "cetak fiskal": "mutasiKeluarCetakFiskal",
  "fiskal": "mutasiKeluarCetakFiskal",
  "lok. arsip": "mutasiKeluarLokArsip",
  "arsip": "mutasiKeluarLokArsip",
  "cek progresif": "mutasiKeluarCekProgresif",
  "progresif": "mutasiKeluarCekProgresif",
  "matiin nopil": "mutasiKeluarMatiinNopil",
  "daftar mutmas kilat": "mutasiKeluarDaftarMutmasKilat",
  "mutmas kilat": "mutasiKeluarDaftarMutmasKilat",
  "daftar mutmas normal": "mutasiKeluarDaftarMutmasNormal",
  "mutmas normal": "mutasiKeluarDaftarMutmasNormal",
};

const MUTASI_MASUK_NAME_TO_KEY: Record<string, string> = {
  "legalisir mutmas": "mutasiMasukLegalisir",
  "legalisir": "mutasiMasukLegalisir",
  "mutmas by pendaftaran": "mutasiMasukPendaftaran",
  "pendaftaran": "mutasiMasukPendaftaran",
  "req ganjil genap": "mutasiMasukReqGanjilGenap",
  "ganjil genap": "mutasiMasukReqGanjilGenap",
  "nopol acak": "mutasiMasukAcak",
  "acak": "mutasiMasukAcak",
  "lok. tu masuk": "mutasiMasukLokTu",
  "lok. tu": "mutasiMasukLokTu",
  "lok. pembukuan masuk": "mutasiMasukLokPembukuan",
  "pembukuan": "mutasiMasukLokPembukuan",
  "daftar bpkb": "mutasiMasukDaftarBpkb",
  "penulisan bpkb": "mutasiMasukPenulisanBpkb",
  "cetak notice": "mutasiMasukCetakNotice",
  "notice": "mutasiMasukCetakNotice",
  "cetak stnk": "mutasiMasukCetakStnk",
  "cetak plat": "mutasiMasukCetakPlat",
};

const KNOWN_MUTASI_KELUAR_KEYS = [
  "mutasiKeluarLegalisir",
  "mutasiKeluarHadir",
  "mutasiKeluarLegalisirCf",
  "mutasiKeluarCf",
  "mutasiKeluarBantuanHadir",
  "mutasiKeluarCekBlokir",
  "mutasiKeluarLokPembukuan",
  "mutasiKeluarLokTu",
  "mutasiKeluarLokTuNopil",
  "mutasiKeluarLoksus",
  "mutasiKeluarCetakSkp",
  "mutasiKeluarCetakFiskal",
  "mutasiKeluarLokArsip",
  "mutasiKeluarCekProgresif",
  "mutasiKeluarMatiinNopil",
  "mutasiKeluarDaftarMutmasNormal",
  "mutasiKeluarDaftarMutmasKilat",
];

const KNOWN_MUTASI_MASUK_KEYS = [
  "mutasiMasukLegalisir",
  "mutasiMasukMutmas",
  "mutasiMasukBy",
  "mutasiMasukPendaftaran",
  "mutasiMasukReqGanjilGenap",
  "mutasiMasukAcak",
  "mutasiMasukLokTu",
  "mutasiMasukLokPembukuan",
  "mutasiMasukDaftarBpkb",
  "mutasiMasukPenulisanBpkb",
  "mutasiMasukCetakNotice",
  "mutasiMasukCetakStnk",
  "mutasiMasukCetakPlat",
];

const KNOWN_MUTASI_PRICING_IDS = new Set<string>([
  "mutasi-legalisir",
  "mutasi-hadir",
  "mutasi-legalisir-cf",
  "mutasi-cf",
  "mutasi-bantuan",
  "mutasi-cek-blokir",
  "mutasi-lok-pembukuan",
  "mutasi-lok-tu",
  "mutasi-lok-tu-nopil",
  "mutasi-loksus",
  "mutasi-cetak-skp",
  "mutasi-cetak-fiskal",
  "mutasi-lok-arsip",
  "mutasi-cek-progresif",
  "mutasi-matiin-nopil",
  "mutasi-daftar-normal",
  "mutasi-daftar-kilat",
  "mutmas-legalisir",
  "mutmas-mutmas",
  "mutmas-by",
  "mutmas-pendaftaran",
  "mutmas-ganjil-genap",
  "mutmas-acak",
  "mutmas-lok-tu",
  "mutmas-lok-pembukuan",
  "mutmas-daftar-bpkb",
  "mutmas-penulisan-bpkb",
  "mutmas-cetak-notice",
  "mutmas-cetak-stnk",
  "mutmas-cetak-plat",
]);

export function isCourierBreakdownItem(item: any): boolean {
  if (!item) return false;
  const pIdLower = String(item?.itemId || item?.id || "").toLowerCase();
  const pCode = String(item?.code || "").toUpperCase();
  const pCat = String(item?.category || "").toLowerCase();
  return (
    pIdLower === "fee-antar-jemput" ||
    pIdLower === "biaya-antar-jemput" ||
    pCode === "DEL-01" ||
    pCode === "OPS-ANTARJEMPUT" ||
    pCat === "antar jemput"
  );
}

function isBiayaLainnyaBreakdownItem(item: any): boolean {
  if (!item || isCourierBreakdownItem(item)) return false;
  const pIdLower = String(item?.itemId || item?.id || "").toLowerCase();
  const pCode = String(item?.code || "").toUpperCase();
  const pCat = String(item?.category || "").toLowerCase();
  const pSrc = String(item?.source || "").toLowerCase();
  return (
    pCode === "BIAYA-LAIN" ||
    pIdLower === "biaya-lainnya-order" ||
    pIdLower === "fee-biaya-lainnya" ||
    pIdLower.startsWith("bl-") ||
    (pCat === "operasional" && pSrc === "biayalayanan" && !pIdLower.includes("antar") && pCode !== "OPS-ANTARJEMPUT")
  );
}

function isAdHocBiayaLainnyaItem(item: any, hasExplicitOrderAdHoc?: boolean): boolean {
  if (!item) return false;
  const pIdLower = String(item?.itemId || item?.id || "").trim().toLowerCase();
  if (pIdLower === "biaya-lainnya-order") return true;
  if (pIdLower === "fee-biaya-lainnya") {
    if (hasExplicitOrderAdHoc) return false;
    const pSrc = String(item?.source || "").trim().toLowerCase();
    return pSrc !== "biayalayanan";
  }
  return false;
}

function isMutasiBreakdownItem(item: any, mutasiPricingIdSet: Set<string>): boolean {
  if (!item || isCourierBreakdownItem(item) || isBiayaLainnyaBreakdownItem(item)) return false;
  const pId = String(item?.itemId || item?.id || "");
  if (pId && mutasiPricingIdSet.has(pId)) return true;
  const cat = String(item?.category || "").toLowerCase();
  return cat === "mutasi keluar" || cat === "mutasi masuk";
}

function buildFallbackMutasiMaps(order: any): StageMutasiBaseMaps {
  const orderKeys = Object.keys(order || {});
  const dynamicKeluar = orderKeys.filter(
    (k) => k.startsWith("mutasiKeluar") && typeof order[k] !== "string" && order[k] !== undefined
  );
  const dynamicMasuk = orderKeys.filter(
    (k) => k.startsWith("mutasiMasuk") && typeof order[k] !== "string" && order[k] !== undefined
  );

  const keluarKeySet = Array.from(new Set([...KNOWN_MUTASI_KELUAR_KEYS, ...dynamicKeluar]));
  const masukKeySet = Array.from(new Set([...KNOWN_MUTASI_MASUK_KEYS, ...dynamicMasuk]));

  return {
    keluarItems: keluarKeySet.map((k) => ({ key: k, pricingId: k, name: k, basePrice: 0 })),
    masukItems: masukKeySet.map((k) => ({ key: k, pricingId: k, name: k, basePrice: 0 })),
    mutasiPricingIdSet: new Set<string>(KNOWN_MUTASI_PRICING_IDS),
  };
}

/**
 * Authoritative Stage 5 cost reconciliation check (distinct from Stage 1 verification flag).
 */
export function hasStage5CostVerificationFlag(order: any): boolean {
  if (!order) return false;
  return Boolean(
    order.stage5CostVerified ||
      order.costCompletenessStatus === "VERIFIED" ||
      (order.costVerifiedAt && order.costVerifiedBy)
  );
}

/**
 * Resolves the pre-Stage-5 Estimasi Awal with provenance checks so Stage 5 overwrites of
 * `order.totalEstimasi` do not masquerade as the initial estimate.
 */
export function resolveOrderInitialEstimate(order: any): InitialEstimateProjection {
  if (!order) {
    return { estimasiAwal: null, source: "UNAVAILABLE_OVERWRITTEN" };
  }

  const isExplicitZero = Boolean(order.isExplicitZero);
  const isStage5Verified = hasStage5CostVerificationFlag(order);

  const snapTotal = toFiniteNumberOrNull(order.costSnapshot?.totalEstimasi);
  if (snapTotal !== null && (snapTotal > 0 || isExplicitZero)) {
    return { estimasiAwal: snapTotal, source: "COST_SNAPSHOT" };
  }

  const snapBreakdown = order.costSnapshot?.breakdown;
  if (Array.isArray(snapBreakdown) && snapBreakdown.length > 0) {
    const breakdownSum = snapBreakdown.reduce((sum: number, item: any) => {
      if (item?.includesInTotal === false || item?.isActive === false) return sum;
      return sum + (toFiniteNumberOrNull(item?.amount) ?? 0);
    }, 0);
    const snapLainnya = toFiniteNumberOrNull(order.costSnapshot?.biayaLainnya) ?? 0;
    return {
      estimasiAwal: Math.max(0, breakdownSum + snapLainnya),
      source: "COST_SNAPSHOT_BREAKDOWN",
    };
  }

  const payEst = toFiniteNumberOrNull(order.payment?.totalEstimasi);
  if (payEst !== null && (payEst > 0 || isExplicitZero)) {
    return { estimasiAwal: payEst, source: "PAYMENT_ESTIMATE" };
  }

  const ordEst = toFiniteNumberOrNull(order.totalEstimasi);
  const finalCost = toFiniteNumberOrNull(order.finalCost);
  const isDistinctFromFinal = finalCost !== null && ordEst !== finalCost;

  if (ordEst !== null && (!isStage5Verified || isDistinctFromFinal || (isExplicitZero && ordEst === 0))) {
    return { estimasiAwal: ordEst, source: "ORDER_ESTIMATE" };
  }

  return { estimasiAwal: null, source: "UNAVAILABLE_OVERWRITTEN" };
}

/**
 * Shared Stage 5/6 cost hydration used identically by the Stage 5/6 popup (`openFinalCostWorkspace`)
 * and Stage 5/6/7 display projections so table totals and popup totals never drift.
 */
export function hydrateStage56CostFields(
  order: Partial<OperationalOrder> & Record<string, any>,
  mutasiMaps?: StageMutasiBaseMaps
): HydratedStage56CostFields {
  const effectiveMaps = mutasiMaps || buildFallbackMutasiMaps(order);
  const { keluarItems, masukItems, mutasiPricingIdSet } = effectiveMaps;

  const populated: Record<string, string> = {
    finalBiayaJasa: (order.finalBiayaJasa ?? order.biayaJasa ?? order.costSnapshot?.biayaJasa ?? 0).toString(),
    finalPkb: (order.finalPkb ?? order.pkb ?? 0).toString(),
    finalSwdkllj: (order.finalSwdkllj ?? order.swdkllj ?? 0).toString(),
    finalDendaSwdkllj: (order.finalDendaSwdkllj ?? order.dendaSwdkllj ?? 0).toString(),
    finalMutasiKeluar: (order.finalMutasiKeluar ?? 0).toString(),
    finalMutasiMasuk: (order.finalMutasiMasuk ?? 0).toString(),
    finalBiayaLainnya: (
      order.finalBiayaLainnya ??
      order.biayaLainnya ??
      (order as any).biaya_lainnya ??
      (order.costSnapshot as { biayaLainnya?: number } | undefined)?.biayaLainnya ??
      0
    ).toString(),
    keteranganMutasiKeluar: order.keteranganMutasiKeluar || "",
    keteranganMutasiMasuk: order.keteranganMutasiMasuk || "",
    keteranganBiayaLainnya: order.keteranganBiayaLainnya || "",
  };

  keluarItems.forEach((item) => {
    const existingVal = order[item.key];
    populated[item.key] = existingVal !== undefined && existingVal !== null ? String(existingVal) : "";
  });
  masukItems.forEach((item) => {
    const existingVal = order[item.key];
    populated[item.key] = existingVal !== undefined && existingVal !== null ? String(existingVal) : "";
  });

  const rawSnapshotBreakdown =
    Array.isArray(order.costBreakdown) && order.costBreakdown.length > 0
      ? order.costBreakdown
      : Array.isArray(order.costSnapshot?.breakdown) && order.costSnapshot.breakdown.length > 0
      ? order.costSnapshot.breakdown
      : [];

  const pricingToKeluarKey = new Map(keluarItems.map((i) => [i.pricingId, i.key]));
  const pricingToMasukKey = new Map(masukItems.map((i) => [i.pricingId, i.key]));
  rawSnapshotBreakdown.forEach((bd: any) => {
    const pId = String(bd.itemId || bd.id || "");
    const val = toFiniteNumberOrNull(bd.actualCost) ?? toFiniteNumberOrNull(bd.amount) ?? 0;
    if (pricingToKeluarKey.has(pId)) {
      const k = pricingToKeluarKey.get(pId)!;
      if (populated[k] === undefined || populated[k] === null || String(populated[k]).trim() === "") {
        populated[k] = String(val);
      }
    } else if (pricingToMasukKey.has(pId)) {
      const k = pricingToMasukKey.get(pId)!;
      if (populated[k] === undefined || populated[k] === null || String(populated[k]).trim() === "") {
        populated[k] = String(val);
      }
    }
  });

  let computedMutasiKeluar = 0;
  let computedMutasiMasuk = 0;
  const hasMutasiBreakdownInRaw = rawSnapshotBreakdown.some((item: any) =>
    isMutasiBreakdownItem(item, mutasiPricingIdSet)
  );
  const filteredBreakdownSource = rawSnapshotBreakdown.filter(
    (item: any) => !isMutasiBreakdownItem(item, mutasiPricingIdSet) && !isBiayaLainnyaBreakdownItem(item)
  );
  const breakdownItemIdSet = new Set<string>(
    filteredBreakdownSource.map((item: any) => String(item?.itemId || item?.id || "").trim().toLowerCase()).filter(Boolean)
  );
  const breakdownItemNameSet = new Set<string>(
    filteredBreakdownSource.map((item: any) => String(item?.name || "").trim().toLowerCase()).filter(Boolean)
  );
  const breakdownVarKeySet = new Set<string>(
    filteredBreakdownSource
      .map((item: any) => resolveGeneralCostVariableKeyFromCandidate(item))
      .filter((k): k is NonNullable<typeof k> => Boolean(k))
  );
  const initialCustomCosts: CustomCostItem[] = [...(order.customCostItems || [])].filter((c: any) => {
    if (!c) return false;
    const progressMatch = c.id ? (order.messengerComponentProgress as any)?.[c.id] : undefined;
    if (progressMatch && !progressMatch.isCustom && !progressMatch.addedManually) {
      const cId = String(c.id || "").trim().toLowerCase();
      const cName = String(c.name || "").trim().toLowerCase();
      const cVarKey = resolveGeneralCostVariableKeyFromCandidate(c);
      if (
        (cId && breakdownItemIdSet.has(cId)) ||
        (cName && breakdownItemNameSet.has(cName)) ||
        (cVarKey && breakdownVarKeySet.has(cVarKey))
      ) {
        return false;
      }
    }
    return true;
  });
  const breakdownActualOverridesById = new Map<string, number>();
  const breakdownActualOverridesByName = new Map<string, number>();
  const breakdownActualOverridesByVarKey = new Map<string, number>();

  const isStage5Or6Authoritative =
    hasStage5CostVerificationFlag(order) ||
    Boolean((order as any).approvedBySpv || (order as any).documentApproval?.stage6Approved);

  if (order.messengerComponentProgress) {
    Object.values(order.messengerComponentProgress).forEach((comp: any) => {
      if (!comp) return;
      if (comp.name === "Komponen Samsat" && (toFiniteNumberOrNull(comp.nominal) ?? 0) === 0 && (toFiniteNumberOrNull(comp.actualOrderPrice) ?? 0) === 0) {
        return;
      }
      const explicitActual = toFiniteNumberOrNull(comp.actualOrderPrice);
      const price =
        explicitActual ??
        toFiniteNumberOrNull(comp.nominal) ??
        toFiniteNumberOrNull(comp.masterPrice) ??
        0;
      const cat = String(comp.category || "").toLowerCase();
      const compIdLower = String(comp.componentId || "").trim().toLowerCase();
      const nameLower = String(comp.name || "").toLowerCase().trim();

      if (comp.isCustom) {
        if (!initialCustomCosts.some((c) => c.id === comp.componentId || c.name.toLowerCase() === nameLower)) {
          initialCustomCosts.push({
            id: comp.componentId,
            name: comp.name,
            category:
              comp.category === "Mutasi Keluar"
                ? "Mutasi Keluar"
                : comp.category === "Mutasi Masuk"
                ? "Mutasi Masuk"
                : "Lainnya",
            actualCost: price,
            basePrice: comp.masterPrice || 0,
          });
        }
        return;
      }

      if (cat.includes("keluar") || cat === "mutasi keluar") {
        computedMutasiKeluar += price;
        for (const [pattern, key] of Object.entries(MUTASI_KELUAR_NAME_TO_KEY)) {
          if (nameLower.includes(pattern) || pattern.includes(nameLower)) {
            const hasAdminSavedVal = order[key] !== undefined && order[key] !== null && order[key] !== "";
            if (!isStage5Or6Authoritative && !hasAdminSavedVal && (!populated[key] || populated[key] === "0" || populated[key] === "")) {
              populated[key] = price.toString();
            }
            break;
          }
        }
      } else if (cat.includes("masuk") || cat === "mutasi masuk") {
        computedMutasiMasuk += price;
        for (const [pattern, key] of Object.entries(MUTASI_MASUK_NAME_TO_KEY)) {
          if (nameLower.includes(pattern) || pattern.includes(nameLower)) {
            const hasAdminSavedVal = order[key] !== undefined && order[key] !== null && order[key] !== "";
            if (!isStage5Or6Authoritative && !hasAdminSavedVal && (!populated[key] || populated[key] === "0" || populated[key] === "")) {
              populated[key] = price.toString();
            }
            break;
          }
        }
      } else {
        // Template / General Estimation breakdown components already represented in editableBreakdown
        // must update matching breakdown actualCost instead of double-counting into customCostItems.
        const compVarKey = resolveGeneralCostVariableKeyFromCandidate({
          itemId: comp.componentId,
          code: comp.code,
          name: comp.name,
        });
        const matchesSnapshotItem =
          (compIdLower && breakdownItemIdSet.has(compIdLower)) ||
          (nameLower && breakdownItemNameSet.has(nameLower)) ||
          Boolean(compVarKey && breakdownVarKeySet.has(compVarKey));

        if (!comp.addedManually && matchesSnapshotItem) {
          if (explicitActual !== null) {
            if (compIdLower) breakdownActualOverridesById.set(compIdLower, explicitActual);
            if (nameLower) breakdownActualOverridesByName.set(nameLower, explicitActual);
            if (compVarKey) breakdownActualOverridesByVarKey.set(compVarKey, explicitActual);
          }
          return;
        }

        // Unconfirmed initial estimation components must never inflate custom costs before Messenger confirmation
        if (!comp.addedManually && comp.isActualConfirmed === false && explicitActual === null) {
          return;
        }

        if (!initialCustomCosts.some((c) => c.id === comp.componentId || c.name.toLowerCase() === nameLower)) {
          initialCustomCosts.push({
            id: comp.componentId,
            name: comp.name,
            category: "Lainnya",
            actualCost: price,
            basePrice: comp.masterPrice || 0,
          });
        }
      }
    });
  }

  if (Array.isArray(order.additionalProcesses) && order.additionalProcesses.length > 0) {
    order.additionalProcesses.forEach((ap: any, idx: number) => {
      if (String(ap?.status || "").toUpperCase() === "DITOLAK") return;
      const apName = ap.name || ap.keterangan || "Proses Tambahan";
      if (!initialCustomCosts.some((c) => c.id === ap.id || c.name.toLowerCase() === String(apName).toLowerCase())) {
        initialCustomCosts.push({
          id: ap.id || `ap-${idx + 1}`,
          name: apName,
          category: "Lainnya",
          actualCost: toFiniteNumberOrNull(ap.nominal) ?? toFiniteNumberOrNull(ap.estimatedCost) ?? 0,
          basePrice: 0,
        });
      }
    });
  }

  const sumMkDirect = keluarItems.reduce((acc, i) => acc + (parseFloat(populated[i.key] || "0") || 0), 0);
  if (sumMkDirect > 0) {
    populated.finalMutasiKeluar = sumMkDirect.toString();
  } else if ((!populated.finalMutasiKeluar || populated.finalMutasiKeluar === "0") && computedMutasiKeluar > 0) {
    populated.finalMutasiKeluar = computedMutasiKeluar.toString();
  }

  const sumMmDirect = masukItems.reduce((acc, i) => acc + (parseFloat(populated[i.key] || "0") || 0), 0);
  if (sumMmDirect > 0) {
    populated.finalMutasiMasuk = sumMmDirect.toString();
  } else if ((!populated.finalMutasiMasuk || populated.finalMutasiMasuk === "0") && computedMutasiMasuk > 0) {
    populated.finalMutasiMasuk = computedMutasiMasuk.toString();
  }

  const editableBreakdown: OrderCostBreakdownItem[] = filteredBreakdownSource.map((item: any, idx: number) => {
    const estAmount = toFiniteNumberOrNull(item.amount) ?? 0;
    const itemIdLower = String(item.itemId || item.id || "").trim().toLowerCase();
    const itemNameLower = String(item.name || "").trim().toLowerCase();
    const itemVarKey = resolveGeneralCostVariableKeyFromCandidate(item);
    const messengerOverride =
      (itemIdLower && breakdownActualOverridesById.has(itemIdLower)
        ? breakdownActualOverridesById.get(itemIdLower)
        : undefined) ??
      (itemNameLower && breakdownActualOverridesByName.has(itemNameLower)
        ? breakdownActualOverridesByName.get(itemNameLower)
        : undefined) ??
      (itemVarKey && breakdownActualOverridesByVarKey.has(itemVarKey)
        ? breakdownActualOverridesByVarKey.get(itemVarKey)
        : undefined);
    const actualVal = toFiniteNumberOrNull(item.actualCost);
    const canonicalItemKey = resolveCanonicalStage5ItemKey({
      itemId: item.itemId || item.id || `item-${idx + 1}`,
      code: item.code || "",
      name: item.name,
    });
    const itemRevs = findRevisionsForCostItem(
      order.costChangeRevisions,
      [canonicalItemKey, itemIdLower, String(item.code || ""), String(item.name || "")],
      item.name
    );
    const latestRev = itemRevs.length > 0 ? itemRevs[itemRevs.length - 1] : null;
    const latestIsApprovedSpv = Boolean(
      latestRev &&
        latestRev.approvalStatus === "DISETUJUI" &&
        latestRev.approvedPrice !== null &&
        latestRev.approvedPrice !== undefined
    );
    const latestIsAdminOrSpv = Boolean(
      latestRev &&
        (latestRev.sourceLayer === "ADMIN" ||
          latestRev.sourceLayer === "SUPERVISOR" ||
          latestIsApprovedSpv)
    );
    const preferStage5Persisted = isStage5Or6Authoritative || latestIsAdminOrSpv;
    const resolvedActualCost = preferStage5Persisted
      ? (actualVal !== null
          ? actualVal
          : latestIsApprovedSpv
            ? Math.round(Number(latestRev!.approvedPrice))
            : latestIsAdminOrSpv
              ? Math.round(Number(latestRev!.proposedPrice))
              : messengerOverride !== undefined
                ? messengerOverride
                : estAmount)
      : (messengerOverride !== undefined
          ? messengerOverride
          : actualVal !== null
            ? actualVal
            : estAmount);
    return {
      itemId: item.itemId || item.id || `item-${idx + 1}`,
      ...(item.variableKey ? { variableKey: item.variableKey } : itemVarKey ? { variableKey: itemVarKey } : {}),
      code: item.code || "",
      name: item.name,
      amount: estAmount,
      actualCost: resolvedActualCost,
      category: item.category || "Samsat",
      source: item.source || "Estimasi",
      isRequired: item.isRequired ?? true,
      ...(item.includesInTotal !== undefined ? { includesInTotal: item.includesInTotal } : {}),
      ...(item.isActive !== undefined ? { isActive: item.isActive } : {}),
      ...(item.nominalSourceMode ? { nominalSourceMode: item.nominalSourceMode } : {}),
      notes: item.notes || "",
    };
  });

  const initialCourierEst =
    toFiniteNumberOrNull(order.costSnapshot?.biayaAntarJemput) ??
    toFiniteNumberOrNull(order.biayaAntarJemput) ??
    0;
  const explicitCourierActual = toFiniteNumberOrNull((order as any).finalBiayaAntarJemput);
  const courierActual = explicitCourierActual !== null ? explicitCourierActual : initialCourierEst;
  const shouldIncludeSynthesizedCourier =
    initialCourierEst > 0 || courierActual > 0 || explicitCourierActual !== null;

  if (editableBreakdown.length === 0) {
    const estPkb = toFiniteNumberOrNull(order.pkb) ?? toFiniteNumberOrNull(order.nominalPkbTerakhir) ?? 0;
    const actPkb = toFiniteNumberOrNull(order.finalPkb);
    if ((actPkb !== null && actPkb > 0) || estPkb > 0) {
      editableBreakdown.push({
        itemId: "pkb",
        code: "PKB-01",
        name: "PKB (Pajak Kendaraan Bermotor)",
        amount: estPkb,
        actualCost: actPkb !== null ? actPkb : estPkb,
        category: "Pajak",
        source: "Kendaraan",
        isRequired: true,
      });
    }
    const estSwd = toFiniteNumberOrNull(order.swdkllj) ?? toFiniteNumberOrNull(order.nominalSwdkllj) ?? 0;
    const actSwd = toFiniteNumberOrNull(order.finalSwdkllj);
    if ((actSwd !== null && actSwd > 0) || estSwd > 0) {
      editableBreakdown.push({
        itemId: "swdkllj",
        code: "SWD-01",
        name: "SWDKLLJ",
        amount: estSwd,
        actualCost: actSwd !== null ? actSwd : estSwd,
        category: "Pajak",
        source: "Kendaraan",
        isRequired: true,
      });
    }
    const estDenda = toFiniteNumberOrNull(order.dendaSwdkllj) ?? 0;
    const actDenda = toFiniteNumberOrNull(order.finalDendaSwdkllj);
    if ((actDenda !== null && actDenda > 0) || estDenda > 0) {
      editableBreakdown.push({
        itemId: "denda-swdkllj",
        code: "DSWD-01",
        name: "Denda SWDKLLJ",
        amount: estDenda,
        actualCost: actDenda !== null ? actDenda : estDenda,
        category: "Pajak",
        source: "Kendaraan",
        isRequired: false,
      });
    }
    const hasIndividualTaxItems = editableBreakdown.length > 0;
    const hasAnyMutasiRepresentation =
      (toFiniteNumberOrNull(order.finalMutasiKeluar) ?? 0) > 0 ||
      (toFiniteNumberOrNull(order.finalMutasiMasuk) ?? 0) > 0 ||
      sumMkDirect > 0 ||
      sumMmDirect > 0 ||
      computedMutasiKeluar > 0 ||
      computedMutasiMasuk > 0 ||
      hasMutasiBreakdownInRaw;
    if (
      !hasIndividualTaxItems &&
      (toFiniteNumberOrNull(order.biayaSamsat) ?? 0) > 0 &&
      !hasAnyMutasiRepresentation
    ) {
      const samsatAggregate = toFiniteNumberOrNull(order.biayaSamsat) ?? 0;
      editableBreakdown.push({
        itemId: "biaya-samsat",
        code: "SAMSAT-01",
        name: "Biaya Pokok Samsat",
        amount: samsatAggregate,
        actualCost: samsatAggregate,
        category: "Pajak",
        source: "Operasional",
        isRequired: true,
      });
    }
    const estJasa = toFiniteNumberOrNull(order.biayaJasa) ?? toFiniteNumberOrNull(order.costSnapshot?.biayaJasa) ?? 0;
    const actJasa = toFiniteNumberOrNull(order.finalBiayaJasa);
    editableBreakdown.push({
      itemId: "jasa",
      code: "FEE-01",
      name: "Biaya Jasa Pengurusan",
      amount: estJasa,
      actualCost: actJasa !== null ? actJasa : estJasa,
      category: "Jasa",
      source: "BiayaLayanan",
      isRequired: true,
    });
    if (shouldIncludeSynthesizedCourier) {
      editableBreakdown.push({
        itemId: "fee-antar-jemput",
        code: "DEL-01",
        name: "Biaya Antar Jemput",
        amount: initialCourierEst,
        actualCost: courierActual,
        category: "Operasional",
        source: "Operasional",
        isRequired: false,
      });
    }
  } else {
    // Ensure Antar Jemput fee is not dropped if breakdown was saved without it on Antar Jemput orders
    const hasCourierInBreakdown = editableBreakdown.some(isCourierBreakdownItem);
    if (!hasCourierInBreakdown && shouldIncludeSynthesizedCourier) {
      editableBreakdown.push({
        itemId: "fee-antar-jemput",
        code: "DEL-01",
        name: "Biaya Antar Jemput",
        amount: initialCourierEst,
        actualCost: courierActual,
        category: "Operasional",
        source: "Operasional",
        isRequired: false,
      });
    }
  }

  const coreSum = editableBreakdown.reduce((sum, item) => {
    if (item.includesInTotal === false || item.isActive === false) return sum;
    const val = toFiniteNumberOrNull(item.actualCost) ?? toFiniteNumberOrNull(item.amount) ?? 0;
    return sum + val;
  }, 0);

  const mutasiKeluarTotal =
    sumMkDirect > 0 ? sumMkDirect : (parseFloat(populated.finalMutasiKeluar || "0") || 0);
  const mutasiMasukTotal =
    sumMmDirect > 0 ? sumMmDirect : (parseFloat(populated.finalMutasiMasuk || "0") || 0);
  const biayaLainnyaTotal = Math.max(0, parseFloat(populated.finalBiayaLainnya || "0") || 0);
  const customTotal = initialCustomCosts.reduce((sum, item) => sum + (Number(item.actualCost) || 0), 0);

  const projectedTotal = coreSum + mutasiKeluarTotal + mutasiMasukTotal + biayaLainnyaTotal + customTotal;

  return {
    populated,
    customCostItems: initialCustomCosts,
    editableBreakdown,
    mutasiKeluarTotal,
    mutasiMasukTotal,
    biayaLainnyaTotal,
    coreSum,
    customTotal,
    projectedTotal,
  };
}

/**
 * Checks whether an order has reported actual component/cost figures prior to Stage 5 verification.
 */
export function hasReportedStageActuals(order: any): boolean {
  if (!order) return false;
  if (
    order.messengerComponentProgress &&
    Object.values(order.messengerComponentProgress).some((comp: any) => {
      if (!comp || comp.name === "Komponen Samsat") return false;
      const actualPrice = toFiniteNumberOrNull(comp.actualOrderPrice);
      const nominalPrice = toFiniteNumberOrNull(comp.nominal);
      if (comp.isActualConfirmed === false && actualPrice === null) return false;
      return actualPrice !== null || comp.isActualConfirmed === true || (nominalPrice !== null && nominalPrice > 0) || Boolean(comp.isCustom);
    })
  ) {
    return true;
  }
  if (
    Array.isArray(order.additionalProcesses) &&
    order.additionalProcesses.some((ap: any) => String(ap?.status || "").toUpperCase() !== "DITOLAK")
  ) {
    return true;
  }
  if (Array.isArray(order.customCostItems) && order.customCostItems.length > 0) {
    return true;
  }
  if (
    Array.isArray(order.costBreakdown) &&
    order.costBreakdown.some((item: any) => {
      if (!item) return false;
      const actualVal = toFiniteNumberOrNull(item.actualCost);
      const estVal = toFiniteNumberOrNull(item.amount) ?? 0;
      return actualVal !== null && actualVal !== estVal;
    })
  ) {
    return true;
  }
  if (
    toFiniteNumberOrNull(order.finalPkb) !== null ||
    toFiniteNumberOrNull(order.finalSwdkllj) !== null ||
    toFiniteNumberOrNull(order.finalDendaSwdkllj) !== null ||
    toFiniteNumberOrNull(order.finalBiayaJasa) !== null ||
    toFiniteNumberOrNull((order as any).finalBiayaAntarJemput) !== null ||
    toFiniteNumberOrNull(order.finalBiayaLainnya) !== null ||
    (toFiniteNumberOrNull(order.finalMutasiKeluar) ?? 0) > 0 ||
    (toFiniteNumberOrNull(order.finalMutasiMasuk) ?? 0) > 0
  ) {
    return true;
  }
  return false;
}

/**
 * Canonical Stage 5/6/7 display projection guaranteeing parity across Stage 5 table, Stage 6 table,
 * and Stage 6 Supervisi popup while preserving Estimasi Awal vs Reported Actual vs Verified Final.
 */
export function resolveOrderStageCostDisplay(
  order: any,
  mutasiMaps?: StageMutasiBaseMaps
): OrderStageCostDisplayProjection {
  const isStage5Verified = hasStage5CostVerificationFlag(order);
  const { estimasiAwal, source: estimasiAwalSource } = resolveOrderInitialEstimate(order);
  const hydrated = hydrateStage56CostFields(order || {}, mutasiMaps);
  const hasReportedActuals = hasReportedStageActuals(order);

  const rawFinalCost = isStage5Verified ? toFiniteNumberOrNull(order?.finalCost) : null;
  const rawPaymentTotal = isStage5Verified ? toFiniteNumberOrNull(order?.payment?.totalBiaya) : null;
  const authoritativeFinal = rawFinalCost ?? rawPaymentTotal;

  const displayTotal = isStage5Verified
    ? authoritativeFinal ?? hydrated.projectedTotal
    : hydrated.projectedTotal;

  const hasProjectedVariance =
    authoritativeFinal !== null &&
    Math.round(authoritativeFinal) !== Math.round(hydrated.projectedTotal);

  const actualStatus: StageActualCostStatus = isStage5Verified
    ? "VERIFIED"
    : hasReportedActuals
      ? "REPORTED_ACTUAL"
      : "UNREPORTED";

  const stage5BiayaAktual = actualStatus === "UNREPORTED" ? null : displayTotal;

  return {
    isStage5Verified,
    hasReportedActuals,
    actualStatus,
    estimasiAwal,
    estimasiAwalSource,
    authoritativeFinal,
    hasProjectedVariance,
    projectedTotal: hydrated.projectedTotal,
    displayTotal,
    stage5BiayaAktual,
  };
}

/**
 * Pure gating predicate for Stage 5 "Simpan Rekonsiliasi" button (BUG-003).
 */
export function canShowStage5ReconciliationButton(params: {
  canManageStage5: boolean;
  isCostVerified: boolean;
  isEditing: boolean;
  isDirty: boolean;
}): boolean {
  if (!params.canManageStage5) return false;
  return !params.isCostVerified || params.isEditing || params.isDirty;
}

export function canExecuteStage5ReconciliationSave(params: {
  canManageStage5: boolean;
  isCostVerified: boolean;
  isEditing: boolean;
  isDirty: boolean;
  isBusy?: boolean;
}): boolean {
  if (!params.canManageStage5 || params.isBusy) return false;
  if (!params.isCostVerified) return true;
  return params.isDirty;
}

const STAGE5_PKB_SCALAR_IDS = new Set([
  "pkb-tertunggak",
  "pajak-baru",
  "pkb-baru",
  "denda-pkb-tertunggak",
  "denda-pkb-pajak-baru",
  "denda-pkb",
  "pkb",
  "pajak-pkb",
]);
const STAGE5_SWD_CANONICAL_IDS = new Set([
  "swdkllj-tertunggak",
  "swdkllj-pajak-baru",
  "swdkllj",
]);
const STAGE5_DENDA_SWD_IDS = new Set([
  "denda-swdkllj-tertunggak",
  "denda-swdkllj-pajak-baru",
  "denda-swdkllj",
  "pajak-denda-swdkllj",
]);

function resolveCanonicalStage5ItemKey(item: Pick<OrderCostBreakdownItem, "itemId" | "code" | "name">): string {
  const normId = normalizeCostItemKey(String(item.itemId || ""));
  if (
    normId === "pkb-tertunggak" ||
    normId === "pajak-baru" ||
    normId === "pkb-baru" ||
    normId === "opsen-pkb" ||
    normId === "cetak-skp" ||
    normId === "denda-pkb-tertunggak" ||
    normId === "denda-pkb-pajak-baru" ||
    normId === "swdkllj-tertunggak" ||
    normId === "swdkllj-pajak-baru" ||
    normId === "denda-swdkllj-tertunggak" ||
    normId === "denda-swdkllj-pajak-baru"
  ) {
    return normId;
  }
  if (normId === "adm-04" || normId === "adm-05" || normId === "proses-dan-acc-id") {
    return "cetak-skp";
  }
  if (normId === "pajak-opsen-pkb") {
    return /opsen/i.test(String(item.name || "")) ? "opsen-pkb" : "swdkllj";
  }
  return normId || normalizeCostItemKey(String(item.code || item.name || ""));
}

/**
 * Computes updated scalar `finalPkb`, `finalSwdkllj`, and `finalDendaSwdkllj` across both
 * canonical estimation-engine items (`pkb-tertunggak`, `pajak-baru`, `swdkllj-*`) and legacy rows.
 */
export function resolveStage5ScalarTaxLookup(
  editableBreakdown: ReadonlyArray<OrderCostBreakdownItem>
): {
  finalPkb?: number;
  finalSwdkllj?: number;
  finalDendaSwdkllj?: number;
  finalOpsenPkb?: number;
  finalBbnkb?: number;
  finalOpsenBbnkb?: number;
  finalPenerbitanStnk?: number;
  finalPenerbitanTnkb?: number;
} {
  let hasPkb = false;
  let pkbSum = 0;
  let hasCanonicalSwd = false;
  let canonicalSwdSum = 0;
  let hasLegacyOpsenSwd = false;
  let legacyOpsenSwdSum = 0;
  let hasDendaSwd = false;
  let dendaSwdSum = 0;
  let hasOpsenPkb = false;
  let opsenPkbSum = 0;
  let hasBbnkb = false;
  let bbnkbSum = 0;
  let hasOpsenBbnkb = false;
  let opsenBbnkbSum = 0;
  let hasStnk = false;
  let stnkSum = 0;
  let hasTnkb = false;
  let tnkbSum = 0;

  for (const item of editableBreakdown) {
    if (!item || item.includesInTotal === false || item.isActive === false) continue;
    const id = String(item.itemId || "").trim().toLowerCase();
    const varKey = resolveGeneralCostVariableKeyFromCandidate(item);
    const val = Math.round(toFiniteNumberOrNull(item.actualCost) ?? toFiniteNumberOrNull(item.amount) ?? 0);
    if (STAGE5_PKB_SCALAR_IDS.has(id) || varKey === "pkb") {
      hasPkb = true;
      pkbSum += val;
    }
    if (STAGE5_SWD_CANONICAL_IDS.has(id) || varKey === "swdkllj") {
      hasCanonicalSwd = true;
      canonicalSwdSum += val;
    } else if (id === "pajak-opsen-pkb" && varKey !== "opsenPkb") {
      hasLegacyOpsenSwd = true;
      legacyOpsenSwdSum += val;
    }
    if (STAGE5_DENDA_SWD_IDS.has(id)) {
      hasDendaSwd = true;
      dendaSwdSum += val;
    }
    if (varKey === "opsenPkb") {
      hasOpsenPkb = true;
      opsenPkbSum += val;
    } else if (varKey === "bbnkb") {
      hasBbnkb = true;
      bbnkbSum += val;
    } else if (varKey === "opsenBbnkb") {
      hasOpsenBbnkb = true;
      opsenBbnkbSum += val;
    } else if (varKey === "penerbitanStnk") {
      hasStnk = true;
      stnkSum += val;
    } else if (varKey === "penerbitanTnkb") {
      hasTnkb = true;
      tnkbSum += val;
    }
  }

  return {
    ...(hasPkb ? { finalPkb: pkbSum } : {}),
    ...(hasCanonicalSwd ? { finalSwdkllj: canonicalSwdSum } : hasLegacyOpsenSwd ? { finalSwdkllj: legacyOpsenSwdSum } : {}),
    ...(hasDendaSwd ? { finalDendaSwdkllj: dendaSwdSum } : {}),
    ...(hasOpsenPkb ? { finalOpsenPkb: opsenPkbSum } : {}),
    ...(hasBbnkb ? { finalBbnkb: bbnkbSum } : {}),
    ...(hasOpsenBbnkb ? { finalOpsenBbnkb: opsenBbnkbSum } : {}),
    ...(hasStnk ? { finalPenerbitanStnk: stnkSum } : {}),
    ...(hasTnkb ? { finalPenerbitanTnkb: tnkbSum } : {}),
  };
}

export interface Stage5BreakdownReconciliationItem {
  itemKey: string;
  itemName: string;
  itemCategory: string;
  samsatBasePrice: number | null;
  serviceFeePrice: number | null;
  previousPrice: number | null;
  proposedPrice: number;
}

/**
 * Generates `itemReconciliations` for core `editableBreakdown` items (such as `pkb-tertunggak`,
 * `pajak-baru`, `opsen-pkb`, `cetak-skp`, `swdkllj-*`, `admin-*`, etc.), skipping Jasa/Courier
 * (tracked separately via scalar fields) and omitting items whose nominal did not change.
 */
export function buildStage5BreakdownReconciliations(params: {
  selectedOrder: Partial<OperationalOrder> & Record<string, any>;
  editableBreakdown: ReadonlyArray<OrderCostBreakdownItem>;
}): Stage5BreakdownReconciliationItem[] {
  const { selectedOrder, editableBreakdown } = params;
  const existingRawList: any[] =
    Array.isArray(selectedOrder.costBreakdown) && selectedOrder.costBreakdown.length > 0
      ? selectedOrder.costBreakdown
      : Array.isArray(selectedOrder.costSnapshot?.breakdown)
        ? selectedOrder.costSnapshot.breakdown
        : [];
  const snapList: any[] =
    Array.isArray(selectedOrder.costSnapshot?.breakdown) && selectedOrder.costSnapshot.breakdown.length > 0
      ? selectedOrder.costSnapshot.breakdown
      : existingRawList;

  const isStage5Or6Authoritative =
    hasStage5CostVerificationFlag(selectedOrder) ||
    Boolean((selectedOrder as any).approvedBySpv || (selectedOrder as any).documentApproval?.stage6Approved);

  const out: Stage5BreakdownReconciliationItem[] = [];
  for (const item of editableBreakdown) {
    if (!item) continue;
    const rawId = String(item.itemId || "").trim().toLowerCase();
    const rawName = String(item.name || "").trim();
    if (
      isCourierBreakdownItem(item) ||
      /antar jemput/i.test(rawName) ||
      item.category === "Jasa" ||
      rawId === "jasa" ||
      rawId === "fee-jasa" ||
      rawId === "fee-jasa-nembak" ||
      rawId === "biaya-samsat"
    ) {
      continue;
    }

    const canonicalKey = resolveCanonicalStage5ItemKey(item);
    if (!canonicalKey) continue;

    const proposedPrice = Math.round(toFiniteNumberOrNull(item.actualCost) ?? toFiniteNumberOrNull(item.amount) ?? 0);
    const estAmount = Math.round(toFiniteNumberOrNull(item.amount) ?? 0);

    const existingMatch = existingRawList.find((ex: any) => {
      const exId = normalizeCostItemKey(String(ex?.itemId || ex?.id || ""));
      return (exId && (exId === rawId || exId === canonicalKey)) ||
        (rawName && normalizeCostItemKey(String(ex?.name || "")) === normalizeCostItemKey(rawName));
    });
    const messengerProg = selectedOrder.messengerComponentProgress as Record<string, any> | undefined;
    const msgMatch = messengerProg
      ? Object.values(messengerProg).find((c: any) => {
          const cid = normalizeCostItemKey(String(c?.componentId || ""));
          return (cid && (cid === rawId || cid === canonicalKey)) ||
            (rawName && normalizeCostItemKey(String(c?.name || "")) === normalizeCostItemKey(rawName));
        })
      : undefined;
    const existingRevs = findRevisionsForCostItem(
      selectedOrder.costChangeRevisions,
      [canonicalKey, rawId, item.code || "", rawName],
      rawName
    );
    const lastRev = existingRevs.length > 0 ? existingRevs[existingRevs.length - 1] : null;
    const latestApprovedPrice =
      lastRev &&
      lastRev.approvalStatus === "DISETUJUI" &&
      lastRev.approvedPrice !== null &&
      lastRev.approvedPrice !== undefined
        ? Number(lastRev.approvedPrice)
        : null;
    const msgActual = msgMatch
      ? toFiniteNumberOrNull(msgMatch.actualOrderPrice) ?? toFiniteNumberOrNull(msgMatch.nominal)
      : null;
    const persistedExisting = existingMatch
      ? toFiniteNumberOrNull(existingMatch.actualCost) ?? toFiniteNumberOrNull(existingMatch.amount)
      : null;

    const baseFallbackPrev =
      isStage5Or6Authoritative && persistedExisting !== null
        ? persistedExisting
        : (msgActual ?? persistedExisting ?? estAmount);
    const previousPrice = Math.round(
      latestApprovedPrice ?? lastRev?.proposedPrice ?? baseFallbackPrev
    );

    if (proposedPrice === previousPrice) {
      continue;
    }

    const snapMatch = snapList.find((sn: any) => {
      const snId = normalizeCostItemKey(String(sn?.itemId || sn?.id || ""));
      return (snId && (snId === rawId || snId === canonicalKey)) ||
        (rawName && normalizeCostItemKey(String(sn?.name || "")) === normalizeCostItemKey(rawName));
    });
    const snapAmount = snapMatch ? toFiniteNumberOrNull(snapMatch.amount ?? snapMatch.nominal) : null;
    const isTaxLike =
      item.category === "Pajak" ||
      /pkb|opsen|swdkllj|bbn|denda/i.test(`${canonicalKey} ${rawName}`);

    out.push({
      itemKey: canonicalKey,
      itemName: rawName || canonicalKey,
      itemCategory: isTaxLike ? "Pajak & SAMSAT" : "Komponen Samsat",
      samsatBasePrice: snapAmount ?? estAmount,
      serviceFeePrice: snapAmount ?? estAmount,
      previousPrice,
      proposedPrice,
    });
  }
  return out;
}

/**
 * Merges edited Stage 5 core breakdown items back with existing Mutasi & Biaya Lainnya items
 * so `order.costBreakdown` never drops Mutasi/Biaya Lainnya while `costSnapshot.breakdown`
 * remains completely untouched.
 */
export function mergeStage5CostBreakdown(params: {
  selectedOrder: Partial<OperationalOrder> & Record<string, any>;
  editableBreakdown: ReadonlyArray<OrderCostBreakdownItem>;
  mutasiMaps?: StageMutasiBaseMaps;
  finalCostData: Record<string, string>;
}): OrderCostBreakdownItem[] | undefined {
  const { selectedOrder, editableBreakdown, mutasiMaps, finalCostData } = params;
  const effectiveMaps = mutasiMaps || buildFallbackMutasiMaps(selectedOrder);
  const { keluarItems, masukItems, mutasiPricingIdSet } = effectiveMaps;
  const pricingToMutasiKey = new Map<string, string>([
    ...keluarItems.map((i): [string, string] => [i.pricingId, i.key]),
    ...masukItems.map((i): [string, string] => [i.pricingId, i.key]),
  ]);

  const rawPriorBreakdown: any[] =
    Array.isArray(selectedOrder.costBreakdown) && selectedOrder.costBreakdown.length > 0
      ? selectedOrder.costBreakdown
      : Array.isArray(selectedOrder.costSnapshot?.breakdown)
        ? selectedOrder.costSnapshot.breakdown
        : [];

  const merged: OrderCostBreakdownItem[] = editableBreakdown.map((item) => ({ ...item }));
  const seenKeys = new Set(
    merged.map((it) => normalizeCostItemKey(String(it.itemId || it.name || ""))).filter(Boolean)
  );

  const hasExplicitOrderAdHoc = rawPriorBreakdown.some(
    (x: any) => String(x?.itemId || x?.id || "").trim().toLowerCase() === "biaya-lainnya-order"
  );
  const masterLainnyaSum = rawPriorBreakdown
    .filter((x: any) => isBiayaLainnyaBreakdownItem(x) && !isAdHocBiayaLainnyaItem(x, hasExplicitOrderAdHoc))
    .reduce(
      (s: number, x: any) =>
        s + Math.round(toFiniteNumberOrNull(x?.actualCost) ?? toFiniteNumberOrNull(x?.amount) ?? 0),
      0
    );
  const hasFinalBiayaLainnyaInput =
    finalCostData.finalBiayaLainnya !== undefined && String(finalCostData.finalBiayaLainnya).trim() !== "";
  const totalLainnyaInput = hasFinalBiayaLainnyaInput
    ? Math.max(0, Math.round(toFiniteNumberOrNull(finalCostData.finalBiayaLainnya) ?? 0))
    : 0;
  const adHocTarget = Math.max(0, totalLainnyaInput - masterLainnyaSum);
  let adHocSynced = false;

  for (const prior of rawPriorBreakdown) {
    if (!prior || typeof prior !== "object") continue;
    const isMutasi = isMutasiBreakdownItem(prior, mutasiPricingIdSet);
    const isLainnya = isBiayaLainnyaBreakdownItem(prior);
    if (!isMutasi && !isLainnya) continue;

    const pId = String(prior.itemId || prior.id || "").trim();
    const dedupKey = normalizeCostItemKey(pId || String(prior.name || ""));
    if (dedupKey && seenKeys.has(dedupKey)) continue;
    if (dedupKey) seenKeys.add(dedupKey);

    let nextActual = toFiniteNumberOrNull(prior.actualCost) ?? toFiniteNumberOrNull(prior.amount) ?? 0;
    if (isMutasi && pricingToMutasiKey.has(pId)) {
      const mKey = pricingToMutasiKey.get(pId)!;
      if (finalCostData[mKey] !== undefined && String(finalCostData[mKey]).trim() !== "") {
        nextActual = Math.round(toFiniteNumberOrNull(finalCostData[mKey]) ?? nextActual);
      }
    } else if (isLainnya && isAdHocBiayaLainnyaItem(prior, hasExplicitOrderAdHoc) && hasFinalBiayaLainnyaInput) {
      if (!adHocSynced) {
        nextActual = adHocTarget;
        adHocSynced = true;
      } else {
        continue;
      }
    }

    const updatedName =
      isLainnya &&
      isAdHocBiayaLainnyaItem(prior, hasExplicitOrderAdHoc) &&
      String(finalCostData.keteranganBiayaLainnya || "").trim()
        ? `Biaya Lainnya (${String(finalCostData.keteranganBiayaLainnya).trim()})`
        : prior.name;

    merged.push({
      ...prior,
      name: updatedName,
      itemId: prior.itemId || prior.id || dedupKey,
      amount: toFiniteNumberOrNull(prior.amount) ?? 0,
      actualCost: nextActual,
    });
  }

  if (hasFinalBiayaLainnyaInput && !adHocSynced && adHocTarget > 0) {
    const adHocKey = "biaya-lainnya-order";
    if (!seenKeys.has(adHocKey)) {
      seenKeys.add(adHocKey);
      const ket = String(finalCostData.keteranganBiayaLainnya || "").trim();
      merged.push({
        itemId: adHocKey,
        code: "BIAYA-LAIN",
        name: ket ? `Biaya Lainnya (${ket})` : "Biaya Lainnya (Tambahan Order)",
        amount: 0,
        actualCost: adHocTarget,
        category: "Operasional",
        source: "Operasional",
        isRequired: false,
      });
    }
  }

  return merged.length > 0 ? merged : selectedOrder.costBreakdown;
}
