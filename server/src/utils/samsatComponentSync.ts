/**
 * Shared Backend Samsat Component Synchronization Utilities
 * Single Source of Truth: Bridges Biaya Layanan (service_pricing_configs)
 * and Harga Dasar Samsat (samsat_pricing + samsat_operational_tariffs) into Orders & Messenger Tasks.
 */

import { OperationalOrder, SamsatProcessItem } from "../../../src/domain/order/types";
import { MessengerComponentProgress } from "../../../src/domain/messenger/types";
import {
  normalizeVehicleCategory,
  resolveActiveServiceComponents,
  resolveTariff,
} from "../../../src/domain/pricing/pricingResolver";
import { ResolvedActiveServiceComponent } from "../../../src/domain/pricing/types";
import { dbPricingRepository } from "../repositories/dbPricingRepository";
import { dbSamsatTariffRepository } from "../repositories/dbSamsatTariffRepository";
import { dbWilayahRepository } from "../repositories/dbWilayahRepository";
import { dbSystemSettingsRepository } from "../repositories/dbSystemSettingsRepository";
import { ServiceEntity, serviceRepository } from "../repositories/dbServiceRepository";
import { dbEstimationRepository } from "../repositories/dbEstimationRepository";
import { resolveTemplateIdByService } from "../../../src/domain/estimation/templateSanitizer";
import {
  extractActiveEstimationTemplateComponents,
  hasGeneralEstimationTemplate,
  isAdminAccIdOrSkpComponent,
} from "../../../src/domain/estimation/samsatTemplateSync";
import { resolveGeneralCostVariableKeyFromCandidate } from "../../../src/domain/order/generalCostVariables";
import { lookupServicePricingConfig, resolveCanonicalServiceSlug } from "./publicPricingEstimator";

const GRANULAR_SEPARATE_SAMSAT_IDS = new Set([
  "pkb-tertunggak",
  "pajak-baru",
  "pkb-baru",
  "swdkllj-tertunggak",
  "swdkllj-pajak-baru",
]);

function resolveDedupVarKey(candidate: {
  id?: string | null;
  itemId?: string | null;
  componentId?: string | null;
  code?: string | null;
  name?: string | null;
}): string | null {
  const rawId = String(candidate.id ?? candidate.itemId ?? candidate.componentId ?? "")
    .trim()
    .toLowerCase();
  if (rawId && GRANULAR_SEPARATE_SAMSAT_IDS.has(rawId)) {
    return null;
  }
  return resolveGeneralCostVariableKeyFromCandidate(candidate);
}

const DESTINATION_REQUIRED_SLUGS = new Set([
  "mutasi-antar-samsat",
  "mutasi-luar-daerah",
  "balik-nama",
]);

function resolveMasterServiceForOrder(order: Partial<OperationalOrder>): {
  serviceEntity: Pick<ServiceEntity, "id" | "kode_layanan" | "nama_layanan" | "memerlukan_samsat_tujuan">;
  serviceSlug: string;
  isExemptService: boolean;
} {
  const rawServiceId = String((order as any).serviceId || (order as any).service_id || "").trim();
  const rawLayanan = String(order.layanan || "").trim();

  let dbSvc: ServiceEntity | undefined;
  if (rawServiceId) {
    dbSvc = serviceRepository.getById(rawServiceId);
  }
  if (!dbSvc && rawLayanan) {
    const lowerLayanan = rawLayanan.toLowerCase();
    dbSvc =
      serviceRepository.getByKode(rawLayanan) ||
      serviceRepository.getAll().find(
        (s) =>
          s.nama_layanan.toLowerCase() === lowerLayanan ||
          s.kode_layanan.toLowerCase() === lowerLayanan ||
          s.id.toLowerCase() === lowerLayanan
      );
  }

  const fallbackEntity: Pick<ServiceEntity, "id" | "kode_layanan" | "nama_layanan" | "memerlukan_samsat_tujuan"> =
    dbSvc || {
      id: rawServiceId || rawLayanan || "svc-perp-1th",
      kode_layanan: rawServiceId || rawLayanan || "LAINNYA",
      nama_layanan: rawLayanan || rawServiceId || "Layanan Standar",
      memerlukan_samsat_tujuan: 0,
    };

  const serviceSlug = resolveCanonicalServiceSlug(fallbackEntity);
  const isExemptService =
    fallbackEntity.id === "svc-lainnya" ||
    serviceSlug === "lainnya" ||
    rawLayanan.toLowerCase() === "lainnya";

  return { serviceEntity: fallbackEntity, serviceSlug, isExemptService };
}

function resolveCanonicalSamsatOfficeId(
  idCandidate?: string | null,
  nameCandidate?: string | null
): string {
  const cleanId = String(idCandidate || "").trim();
  if (cleanId && cleanId !== "-") {
    const byId = dbWilayahRepository.getSamsatOfficeById(cleanId);
    if (byId) return byId.id;
    return cleanId;
  }

  const cleanName = String(nameCandidate || "").trim();
  if (!cleanName || cleanName === "-") return "";

  const lower = cleanName.toLowerCase();
  const stripped = lower.replace(/^samsat\s+/i, "").trim();
  const allOffices = dbWilayahRepository.getAllSamsatOffices();
  const matched = allOffices.find((o) => {
    const ow = String(o.wilayah || "").trim().toLowerCase();
    const on = String(o.name || "").trim().toLowerCase();
    return ow === lower || on === lower || ow === stripped || on === stripped;
  });

  if (matched) return matched.id;
  return `samsat-${stripped.replace(/\s+/g, "-")}`;
}

function parseExplicitMutationTypeFilter(order: any): "Mutasi Keluar" | "Mutasi Masuk" | null {
  const raw = String(order?.mutationType || order?.jenisMutasi || "").trim().toLowerCase();
  if (!raw) return null;
  if (raw.includes("keluar")) return "Mutasi Keluar";
  if (raw.includes("masuk")) return "Mutasi Masuk";
  return null;
}

/**
 * Resolves currently active mutation components from SQLite (service_pricing_configs +
 * samsat_pricing + samsat_operational_tariffs) for an order's service, Samsat origin/destination,
 * vehicle category, and optional mutation type filter.
 */
export function resolveOrderActiveSamsatComponents(
  order: Partial<OperationalOrder>
): ResolvedActiveServiceComponent[] {
  const { serviceEntity, serviceSlug, isExemptService } = resolveMasterServiceForOrder(order);
  const vehicleType = normalizeVehicleCategory(order.jenisKendaraan);
  const serviceDisplayName = serviceEntity.nama_layanan || order.layanan || "";

  let serviceComponents: ResolvedActiveServiceComponent[] = [];
  const defaultSamsatWilayah =
    dbSystemSettingsRepository.getStringSetting("default_samsat_wilayah").value || "Jakarta Timur";
  const samsatAsalId = resolveCanonicalSamsatOfficeId(
    (order as any).samsatAsalId || (order as any).samsat_asal_id,
    order.wilayahSamsatAsal || (order as any).samsat_asal || (order as any).samsatAsal || defaultSamsatWilayah
  );

  if (samsatAsalId) {
    const samsatTujuanId = resolveCanonicalSamsatOfficeId(
      (order as any).samsatTujuanId || (order as any).samsat_tujuan_id,
      order.wilayahSamsatTujuan || (order as any).samsat_tujuan || (order as any).samsatTujuan || "-"
    );

    let pricingConfig = lookupServicePricingConfig(
      serviceEntity,
      serviceSlug,
      samsatAsalId,
      true
    );

    // If the office-specific config exists with an empty component list, fall back to the
    // most recent service-level config that has non-empty General Rules components.
    if (
      pricingConfig &&
      (!Array.isArray(pricingConfig.components) || pricingConfig.components.length === 0) &&
      !isExemptService
    ) {
      const fallbackComponents = dbPricingRepository.findNonEmptyServiceComponentsTemplate({
        serviceId: serviceEntity.id,
        serviceName: serviceEntity.nama_layanan,
        serviceSlug,
      });
      if (fallbackComponents) {
        pricingConfig = { ...pricingConfig, components: fallbackComponents };
      }
    }

    if (pricingConfig && Array.isArray(pricingConfig.components) && pricingConfig.components.length > 0) {
      const serviceRequiresDest =
        Boolean(serviceEntity.memerlukan_samsat_tujuan) ||
        DESTINATION_REQUIRED_SLUGS.has(serviceSlug);
      const mutationTypeFilter = parseExplicitMutationTypeFilter(order);

      const masterItems = dbPricingRepository.getAllSamsatItems();
      const asalOverrides = dbSamsatTariffRepository.getBySamsatId(samsatAsalId, true, vehicleType);
      const asalMap = new Map(asalOverrides.map((o) => [o.pricing_item_id, o]));

      const hasValidTujuan = Boolean(samsatTujuanId && samsatTujuanId !== "-");
      const tujuanOverrides = hasValidTujuan
        ? dbSamsatTariffRepository.getBySamsatId(samsatTujuanId, true, vehicleType)
        : [];
      const tujuanMap = new Map(tujuanOverrides.map((o) => [o.pricing_item_id, o]));

      serviceComponents = resolveActiveServiceComponents({
        serviceRequiresDestination: serviceRequiresDest,
        configComponents: pricingConfig.components,
        masterItems,
        samsatAsalId,
        samsatTujuanId,
        vehicleType,
        mutationTypeFilter,
        allowExplicitZero: true,
        getOverride: (targetSamsatId, pricingItemId) => {
          if (targetSamsatId === samsatTujuanId && hasValidTujuan) {
            return tujuanMap.get(pricingItemId) || null;
          }
          return asalMap.get(pricingItemId) || null;
        },
      });
    }
  }

  // Merge active General Estimation Template components (Tab 1 Parameter Rumus & Tab 2 General Components)
  const merged = [...serviceComponents];
  const seenIds = new Set(merged.map((c) => c.id.toLowerCase()));
  const seenNames = new Set(merged.map((c) => c.name.trim().toLowerCase()));
  const seenVarKeys = new Set(
    merged.map((c) => resolveDedupVarKey(c)).filter((k): k is string => Boolean(k))
  );

  if (!isExemptService && hasGeneralEstimationTemplate(serviceDisplayName)) {
    const templateId = resolveTemplateIdByService(serviceDisplayName, vehicleType);
    const tpl = dbEstimationRepository.getTemplateById(templateId);
    const tplComponents = extractActiveEstimationTemplateComponents(order, tpl);
    for (const tc of tplComponents) {
      const idKey = tc.id.toLowerCase();
      const nameKey = tc.name.trim().toLowerCase();
      const varKey = resolveDedupVarKey(tc);
      if (seenIds.has(idKey) || seenNames.has(nameKey) || (varKey && seenVarKeys.has(varKey))) continue;
      seenIds.add(idKey);
      seenNames.add(nameKey);
      if (varKey) seenVarKeys.add(varKey);
      merged.push({
        id: tc.id,
        code: "",
        name: tc.name,
        category: tc.category,
        nominal: tc.nominal,
        jurisdiction: "STANDARD",
        targetSamsatId: samsatAsalId || "",
        required: tc.required,
        source: "ESTIMATION_TEMPLATE",
        fromTemplateConfig: true,
      });
    }
  }

  return merged;
}

function isHistoricalOrLockedOrder(order: Partial<OperationalOrder>): boolean {
  if (!order) return true;
  if (order.samsatStatus === "Selesai") return true;
  if (order.currentStep !== undefined && Number(order.currentStep) > 4) return true;
  if ((order as any).stage5CostVerified || (order.costVerifiedAt && order.costVerifiedBy)) return true;
  if (order.approvedBySpv) return true;
  if (order.isArchived) return true;
  if (order.isCancelled || order.currentStageName === "Dibatalkan" || order.status === "Dibatalkan") return true;
  return false;
}

/**
 * Builds initial `samsatProcesses` during order creation by normalizing any valid Samsat items
 * from `costBreakdown` and merging active components configured in SQLite Biaya Layanan.
 */
export function buildInitialSamsatProcessesForOrder(
  orderDraft: Partial<OperationalOrder>,
  costBreakdown?: any[]
): SamsatProcessItem[] {
  const masterItems = dbPricingRepository.getAllSamsatItems();
  const masterById = new Map(masterItems.map((m) => [m.id, m]));
  const masterByName = new Map(
    masterItems.map((m) => [String(m.name || m.namaItem || "").toLowerCase().trim(), m])
  );

  const items: SamsatProcessItem[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const seenVarKeys = new Set<string>();

  if (Array.isArray(costBreakdown)) {
    for (let idx = 0; idx < costBreakdown.length; idx++) {
      const item = costBreakdown[idx];
      if (!item || !item.name) continue;
      if (isAdminAccIdOrSkpComponent(item)) continue;
      if (item.isActive === false || item.ruleStatus === "UNCONFIGURED") continue;
      const breakdownVarKey = resolveDedupVarKey(item);
      const isGeneralActiveCostItem =
        Boolean(breakdownVarKey) &&
        (Number(item.amount ?? 0) > 0 ||
          item.amountSource === "manual" ||
          item.nominalSourceMode === "manual");
      const isSamsatBreakdownItem =
        item.category === "Samsat" ||
        item.category === "Komponen Samsat" ||
        item.source === "HargaDasarSamsat" ||
        item.source === "KomponenSamsat" ||
        isGeneralActiveCostItem;
      if (!isSamsatBreakdownItem) continue;

      const rawId = String(item.itemId || "").trim();
      const rawName = String(item.name).trim();
      const normName = rawName.toLowerCase();
      const matchedMaster =
        (rawId ? masterById.get(rawId) : undefined) || masterByName.get(normName);

      if (matchedMaster) {
        const vehicleCategory = normalizeVehicleCategory(orderDraft.jenisKendaraan);
        const masterResolved = resolveTariff({
          masterItem: matchedMaster,
          override: null,
          samsatId: resolveCanonicalSamsatOfficeId(
            (orderDraft as any).samsatAsalId || (orderDraft as any).samsat_asal_id,
            orderDraft.wilayahSamsatAsal ||
              dbSystemSettingsRepository.getStringSetting("default_samsat_wilayah").value ||
              "Jakarta Timur"
          ),
          vehicleType: vehicleCategory,
        });
        if (masterResolved.status === "DISABLED_ITEM") {
          continue;
        }
      }

      const resolvedId = matchedMaster?.id || rawId || `comp-${idx}`;
      const varKey = resolveDedupVarKey(item);
      if (seenIds.has(resolvedId) || seenNames.has(normName) || (varKey && seenVarKeys.has(varKey))) continue;

      const resolvedCategory = matchedMaster
        ? String(matchedMaster.category || matchedMaster.kategori || "Mutasi Keluar")
        : (item.groupLabel && String(item.groupLabel).toLowerCase().includes("masuk")
            ? "Mutasi Masuk"
            : item.groupLabel && String(item.groupLabel).toLowerCase().includes("keluar")
              ? "Mutasi Keluar"
              : item.category === "Pajak"
                ? "Pajak"
                : "Komponen Samsat");

      const price = Math.max(0, Math.round(Number(item.amount ?? 0) || 0));
      seenIds.add(resolvedId);
      seenNames.add(normName);
      if (varKey) seenVarKeys.add(varKey);
      items.push({
        id: resolvedId,
        code: item.code || matchedMaster?.code,
        name: matchedMaster?.name || matchedMaster?.namaItem || rawName,
        category: resolvedCategory,
        status: "Belum Diproses",
        basePrice: price,
        actualCost: price,
        fromMasterConfig: Boolean(matchedMaster),
      });
    }
  }

  const orderForResolution =
    Array.isArray(costBreakdown) && costBreakdown.length > 0 && !orderDraft.costSnapshot?.breakdown?.length
      ? {
          ...orderDraft,
          costSnapshot: {
            ...((orderDraft.costSnapshot as any) || {}),
            breakdown: costBreakdown,
          },
        }
      : orderDraft;

  const activeComponents = resolveOrderActiveSamsatComponents(orderForResolution as Partial<OperationalOrder>)
    .filter((comp) => !isAdminAccIdOrSkpComponent(comp));
  for (const comp of activeComponents) {
    const normName = comp.name.toLowerCase().trim();
    const compVarKey = resolveDedupVarKey(comp);
    if (seenIds.has(comp.id) || seenNames.has(normName) || (compVarKey && seenVarKeys.has(compVarKey))) continue;
    seenIds.add(comp.id);
    seenNames.add(normName);
    if (compVarKey) seenVarKeys.add(compVarKey);
    items.push({
      id: comp.id,
      code: comp.code,
      name: comp.name,
      category: comp.category,
      status: "Belum Diproses",
      basePrice: comp.nominal,
      actualCost: undefined,
      fromMasterConfig: true,
      ...(comp.fromTemplateConfig ? { fromTemplateConfig: true } : {}),
    });
  }

  return items;
}

export interface SyncOrderComponentsOptions {
  allowAddNewComponents?: boolean;
  allowPruneUnstartedBeforeSamsat?: boolean;
}

export interface SyncOrderComponentsResult {
  changed: boolean;
  samsatProcesses: SamsatProcessItem[];
  messengerComponentProgress?: Record<string, MessengerComponentProgress>;
  addedCount: number;
}

/**
 * Idempotent, historical-safe synchronization of an order's Samsat components against Biaya Layanan SSoT.
 * Never alters completed/started/price-adjusted/manual components or locked/completed orders.
 */
export function syncOrderActiveSamsatComponents(
  order: OperationalOrder,
  options: SyncOrderComponentsOptions = {}
): SyncOrderComponentsResult {
  const existingProcesses: SamsatProcessItem[] = Array.isArray(order.samsatProcesses)
    ? order.samsatProcesses.map((p) => ({ ...p }))
    : [];
  const existingProgress: Record<string, MessengerComponentProgress> | undefined =
    order.messengerComponentProgress
      ? Object.fromEntries(
          Object.entries(order.messengerComponentProgress).map(([k, v]) => [k, { ...v }])
        )
      : undefined;

  if (isHistoricalOrLockedOrder(order)) {
    return {
      changed: false,
      samsatProcesses: existingProcesses,
      messengerComponentProgress: existingProgress,
      addedCount: 0,
    };
  }

  const { allowAddNewComponents = true, allowPruneUnstartedBeforeSamsat = false } = options;

  const masterItems = dbPricingRepository.getAllSamsatItems();
  const masterById = new Map(masterItems.map((m) => [m.id, m]));
  const masterByName = new Map(
    masterItems.map((m) => [String(m.name || m.namaItem || "").toLowerCase().trim(), m])
  );

  const activeComponents = resolveOrderActiveSamsatComponents(order)
    .filter((comp) => !isAdminAccIdOrSkpComponent(comp));
  const activeById = new Map(activeComponents.map((c) => [c.id, c]));
  const deletedIds = new Set<string>(
    Array.isArray((order as any).deletedMasterComponentIds)
      ? (order as any).deletedMasterComponentIds.map((x: any) => String(x))
      : []
  );

  let changed = false;
  let nextProcesses = [...existingProcesses];

  // 1. Optional pre-Samsat prune strictly for unstarted synced master drafts when admin deactivated them before Stage 4 start
  if (allowPruneUnstartedBeforeSamsat && !order.samsatStartedAt && order.samsatStatus !== "Sedang Proses Samsat") {
    const beforeLen = nextProcesses.length;
    nextProcesses = nextProcesses.filter((proc) => {
      if (!proc.fromMasterConfig) return true;
      const isUnstartedProc = !proc.status || proc.status === "Belum Diproses";
      const progEntry = existingProgress?.[proc.id];
      const hasProgressOrCustomPrice = Boolean(
        progEntry &&
          (progEntry.status !== "NOT_STARTED" ||
            progEntry.addedManually ||
            progEntry.isCustom ||
            (progEntry.actualOrderPrice !== undefined &&
              progEntry.masterPrice !== undefined &&
              progEntry.actualOrderPrice !== progEntry.masterPrice))
      );
      if (!isUnstartedProc || hasProgressOrCustomPrice) return true;
      return activeById.has(proc.id);
    });
    if (nextProcesses.length !== beforeLen) {
      changed = true;
    }
  }

  // 2. Non-destructive metadata backfill (code + canonical mutation category only) on existing items without touching prices/statuses
  const existingIds = new Set<string>();
  const existingNames = new Set<string>();
  const existingVarKeys = new Set<string>();

  for (const proc of nextProcesses) {
    const matchedMaster =
      masterById.get(proc.id) || masterByName.get(String(proc.name || "").toLowerCase().trim());
    if (matchedMaster) {
      if (!proc.code && matchedMaster.code) {
        proc.code = matchedMaster.code;
        changed = true;
      }
      if ((!proc.category || proc.category === "Komponen Samsat") && matchedMaster.category) {
        proc.category = String(matchedMaster.category || matchedMaster.kategori);
        changed = true;
      }
      existingIds.add(matchedMaster.id);
    }
    if (proc.id) existingIds.add(proc.id);
    if (proc.name) existingNames.add(proc.name.toLowerCase().trim());
    const vk = resolveDedupVarKey(proc);
    if (vk) existingVarKeys.add(vk);
  }

  if (existingProgress) {
    for (const comp of Object.values(existingProgress)) {
      const matchedMaster =
        masterById.get(comp.componentId) ||
        masterByName.get(String(comp.name || "").toLowerCase().trim());
      if (matchedMaster) {
        if (!comp.code && matchedMaster.code) {
          comp.code = matchedMaster.code;
          changed = true;
        }
        if ((!comp.category || comp.category === "Komponen Samsat") && matchedMaster.category) {
          comp.category = String(matchedMaster.category || matchedMaster.kategori);
          changed = true;
        }
        existingIds.add(matchedMaster.id);
      }
      if (comp.componentId) existingIds.add(comp.componentId);
      if (comp.name) existingNames.add(comp.name.toLowerCase().trim());
      const vk = resolveDedupVarKey({
        itemId: comp.componentId,
        code: comp.code,
        name: comp.name,
      });
      if (vk) existingVarKeys.add(vk);
    }
  }

  // 3. Add newly configured active components that aren't already present or tombstoned
  let addedCount = 0;
  if (allowAddNewComponents) {
    const hasNonEmptyProgressMap = Boolean(
      existingProgress && Object.keys(existingProgress).length > 0
    );

    for (const activeComp of activeComponents) {
      const normName = activeComp.name.toLowerCase().trim();
      const activeVarKey = resolveDedupVarKey(activeComp);
      if (
        existingIds.has(activeComp.id) ||
        existingNames.has(normName) ||
        (activeVarKey && existingVarKeys.has(activeVarKey)) ||
        deletedIds.has(activeComp.id)
      ) {
        continue;
      }

      existingIds.add(activeComp.id);
      existingNames.add(normName);
      if (activeVarKey) existingVarKeys.add(activeVarKey);

      nextProcesses.push({
        id: activeComp.id,
        code: activeComp.code,
        name: activeComp.name,
        category: activeComp.category,
        status: "Belum Diproses",
        basePrice: activeComp.nominal,
        actualCost: undefined,
        fromMasterConfig: true,
        ...(activeComp.fromTemplateConfig ? { fromTemplateConfig: true } : {}),
      });

      if (hasNonEmptyProgressMap && existingProgress && !existingProgress[activeComp.id]) {
        existingProgress[activeComp.id] = {
          componentId: activeComp.id,
          code: activeComp.code,
          name: activeComp.name,
          category: activeComp.category,
          nominal: activeComp.nominal,
          masterPrice: activeComp.nominal,
          isActualConfirmed: false,
          status: "NOT_STARTED",
          fromMasterConfig: true,
          ...(activeComp.fromTemplateConfig ? { fromTemplateConfig: true } : {}),
        };
      }

      addedCount++;
      changed = true;
    }
  }

  return {
    changed,
    samsatProcesses: nextProcesses,
    messengerComponentProgress: existingProgress,
    addedCount,
  };
}
