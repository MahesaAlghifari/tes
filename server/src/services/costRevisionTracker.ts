/**
 * Cost Revision Tracker Service
 * Records item-level price changes across Stage 4 (Messenger), Stage 5 (Admin),
 * and marks pending revisions approved when Stage 6 (Supervisor / SVP) approves.
 */

import { OperationalOrder } from "../../../src/domain/order/types";
import { normalizeCostItemKey } from "../../../src/domain/order/costRevisions";
import { dbPricingRepository } from "../repositories/dbPricingRepository";
import { dbOrderCostRevisionRepository } from "../repositories/dbOrderCostRevisionRepository";
import { TokenPayload } from "../utils/crypto";

function toFiniteNumber(val: unknown): number | null {
  if (val === undefined || val === null || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n) : null;
}

function buildSamsatPricingLookup(jenisKendaraan?: string) {
  const items = dbPricingRepository.getAllSamsatItems();
  const isMotor = /motor|r2/i.test(String(jenisKendaraan || ""));
  const byKey = new Map<string, number>();

  for (const item of items) {
    const rawPrice =
      isMotor && item.basePriceR2 !== null && item.basePriceR2 !== undefined
        ? Number(item.basePriceR2)
        : Number(item.basePrice ?? item.biayaDasar ?? 0);
    if (!Number.isFinite(rawPrice)) continue;

    const candidates = [item.id, item.name, item.namaItem];
    for (const c of candidates) {
      const k = normalizeCostItemKey(String(c || ""));
      if (k) byKey.set(k, rawPrice);
    }
  }
  return byKey;
}

function findBaselineFromOrder(
  existing: OperationalOrder,
  candidates: string[]
): number | null {
  const normSet = new Set(candidates.map(normalizeCostItemKey).filter(Boolean));

  const procMatch = (existing.samsatProcesses || []).find((p: any) => {
    const k1 = normalizeCostItemKey(p.id || "");
    const k2 = normalizeCostItemKey(p.code || "");
    const k3 = normalizeCostItemKey(p.name || "");
    return normSet.has(k1) || normSet.has(k2) || normSet.has(k3);
  });
  if (procMatch && procMatch.basePrice !== undefined && procMatch.basePrice !== null) {
    return toFiniteNumber(procMatch.basePrice);
  }

  const snapComps = Array.isArray((existing.costSnapshot as any)?.breakdown)
    ? (existing.costSnapshot as any).breakdown
    : Array.isArray((existing as any).costBreakdown)
      ? (existing as any).costBreakdown
      : (existing.costSnapshot as any)?.breakdown?.components ||
        (existing.costSnapshot as any)?.components ||
        (existing.costBreakdown as any)?.components;
  if (Array.isArray(snapComps)) {
    const m = snapComps.find((c: any) => {
      const k1 = normalizeCostItemKey(c.itemId || c.id || "");
      const k2 = normalizeCostItemKey(c.code || "");
      const k3 = normalizeCostItemKey(c.name || c.label || "");
      return normSet.has(k1) || normSet.has(k2) || normSet.has(k3);
    });
    if (m) {
      return toFiniteNumber(m.amount ?? m.nominal ?? m.basePrice ?? m.price);
    }
  }

  return null;
}

export function recordUpdateOrderCostRevisions(params: {
  existing: OperationalOrder;
  updates: Partial<OperationalOrder>;
  user?: TokenPayload | null;
  actorEmployeeId: string | null;
  nowIso: string;
}): void {
  const { existing, updates, user, actorEmployeeId, nowIso } = params;
  const role = String(user?.role || "admin").toLowerCase();
  const actorName = user?.nama || (user as any)?.userName || "Staff";
  const sourceLayer = role === "messenger" ? "MESSENGER" : "ADMIN";
  const samsatLookup = buildSamsatPricingLookup(existing.jenisKendaraan);
  const existingRevs = dbOrderCostRevisionRepository.getByOrderNo(existing.orderNo);

  // 1. Track messengerComponentProgress changes (Stage 4 active/custom components)
  if (updates.messengerComponentProgress && typeof updates.messengerComponentProgress === "object") {
    const oldMap = (existing.messengerComponentProgress || {}) as Record<string, any>;
    for (const [compKey, rawComp] of Object.entries<any>(updates.messengerComponentProgress)) {
      if (!rawComp || typeof rawComp !== "object") continue;
      const newPrice = toFiniteNumber(rawComp.actualOrderPrice ?? rawComp.nominal);
      if (newPrice === null) continue;

      const oldComp = oldMap[compKey];
      const itemName = String(rawComp.name || oldComp?.name || compKey).trim();
      const itemKey = normalizeCostItemKey(String(rawComp.code || rawComp.componentId || compKey || itemName));
      const matchedProc = (existing.samsatProcesses || []).find(
        (p: any) =>
          p.id === compKey ||
          (rawComp.componentId && p.id === rawComp.componentId) ||
          normalizeCostItemKey(p.name || "") === normalizeCostItemKey(itemName)
      );

      const oldPrice = oldComp
        ? toFiniteNumber(oldComp.actualOrderPrice ?? oldComp.nominal ?? oldComp.masterPrice ?? matchedProc?.basePrice)
        : matchedProc
          ? toFiniteNumber(matchedProc.basePrice)
          : null;

      // Avoid recording synthetic revision when starting/saving a component at Rp0 without any prior active charge > 0
      const changed = oldComp ? oldPrice !== newPrice : matchedProc ? oldPrice !== newPrice : true;
      if (!changed) continue;
      if (newPrice === 0 && (oldPrice === null || oldPrice === 0)) continue;

      const samsatBasePrice =
        samsatLookup.get(normalizeCostItemKey(rawComp.code || "")) ??
        samsatLookup.get(normalizeCostItemKey(itemName)) ??
        toFiniteNumber(rawComp.masterPrice ?? oldComp?.masterPrice ?? matchedProc?.basePrice);

      const serviceFeePrice =
        findBaselineFromOrder(existing, [compKey, rawComp.code || "", itemName]) ??
        toFiniteNumber(matchedProc?.basePrice ?? rawComp.masterPrice ?? oldComp?.masterPrice);

      // Avoid duplicate identical revision if caller re-saves same payload right away
      const lastRevForItem = [...existingRevs]
        .filter((r) => normalizeCostItemKey(r.itemKey) === itemKey || normalizeCostItemKey(r.itemName) === normalizeCostItemKey(itemName))
        .pop();
      if (lastRevForItem && lastRevForItem.sourceLayer === sourceLayer && lastRevForItem.proposedPrice === newPrice) {
        continue;
      }

      dbOrderCostRevisionRepository.insert({
        orderNo: existing.orderNo,
        itemKey,
        itemName,
        itemCategory: String(rawComp.category || oldComp?.category || (rawComp.isCustom ? "Komponen Tambahan" : "Komponen Samsat")),
        sourceLayer,
        samsatBasePrice,
        serviceFeePrice,
        previousPrice: oldPrice,
        proposedPrice: newPrice,
        approvedPrice: null,
        actorRole: String(user?.role || sourceLayer.toLowerCase()),
        actorEmployeeId,
        actorName,
        approvalStatus: "MENUNGGU_PERSETUJUAN",
        stage: Number(existing.currentStep || 4),
        note: null,
        createdAt: nowIso,
      });
    }
  }

  // 2. Track customCostItems additions/updates
  if (Array.isArray(updates.customCostItems)) {
    const oldItems = Array.isArray(existing.customCostItems) ? existing.customCostItems : [];
    for (const item of updates.customCostItems as any[]) {
      if (!item || typeof item !== "object") continue;
      const newPrice = toFiniteNumber(item.nominal ?? item.price ?? item.biaya);
      if (newPrice === null) continue;
      const itemName = String(item.label || item.name || item.nama || item.id || "Biaya Tambahan").trim();
      const itemKey = normalizeCostItemKey(String(item.id || itemName));
      const oldItem = oldItems.find(
        (o: any) => (item.id && o.id === item.id) || normalizeCostItemKey(o.label || o.name || "") === normalizeCostItemKey(itemName)
      );
      const oldPrice = oldItem ? toFiniteNumber((oldItem as any).nominal ?? (oldItem as any).price) : null;

      if (oldItem && oldPrice === newPrice) continue;

      const lastRevForItem = [...existingRevs]
        .filter((r) => normalizeCostItemKey(r.itemKey) === itemKey || normalizeCostItemKey(r.itemName) === normalizeCostItemKey(itemName))
        .pop();
      if (lastRevForItem && lastRevForItem.sourceLayer === sourceLayer && lastRevForItem.proposedPrice === newPrice) {
        continue;
      }

      dbOrderCostRevisionRepository.insert({
        orderNo: existing.orderNo,
        itemKey,
        itemName,
        itemCategory: String(item.category || "Biaya Tambahan"),
        sourceLayer,
        samsatBasePrice: null,
        serviceFeePrice: oldPrice,
        previousPrice: oldPrice,
        proposedPrice: newPrice,
        approvedPrice: null,
        actorRole: String(user?.role || sourceLayer.toLowerCase()),
        actorEmployeeId,
        actorName,
        approvalStatus: "MENUNGGU_PERSETUJUAN",
        stage: Number(existing.currentStep || 4),
        note: null,
        createdAt: nowIso,
      });
    }
  }
}

export function recordStage5VerificationRevisions(params: {
  existing: OperationalOrder;
  payload: Record<string, any>;
  resolvedBiayaJasa: number;
  resolvedBiayaAntarJemput: number;
  resolvedBiayaLainnya: number;
  user?: TokenPayload | null;
  actorEmployeeId: string | null;
  nowIso: string;
}): void {
  const {
    existing,
    payload,
    resolvedBiayaJasa,
    resolvedBiayaAntarJemput,
    resolvedBiayaLainnya,
    user,
    actorEmployeeId,
    nowIso,
  } = params;

  const verifierName = user?.nama || (user as any)?.userName || "Admin";
  const samsatLookup = buildSamsatPricingLookup(existing.jenisKendaraan);
  const existingRevs = dbOrderCostRevisionRepository.getByOrderNo(existing.orderNo);

  const recordIfAdjusted = (entry: {
    itemKey: string;
    itemName: string;
    itemCategory: string;
    samsatBasePrice: number | null;
    serviceFeePrice: number | null;
    previousPrice: number | null;
    proposedPrice: number | null;
  }) => {
    if (entry.proposedPrice === null) return;
    const prevRef = entry.previousPrice ?? entry.serviceFeePrice ?? entry.samsatBasePrice;
    // Do not flag unused/uncharged Rp0 components as pending revision
    if (entry.proposedPrice === 0 && (entry.previousPrice === null || entry.previousPrice <= 0)) return;
    if (prevRef !== null && entry.proposedPrice === prevRef) return;

    const itemRevs = existingRevs.filter(
      (r) =>
        normalizeCostItemKey(r.itemKey) === normalizeCostItemKey(entry.itemKey) ||
        normalizeCostItemKey(r.itemName) === normalizeCostItemKey(entry.itemName)
    );
    const lastRev = itemRevs[itemRevs.length - 1];
    if (lastRev && lastRev.proposedPrice === entry.proposedPrice) {
      return;
    }

    dbOrderCostRevisionRepository.insert({
      orderNo: existing.orderNo,
      itemKey: normalizeCostItemKey(entry.itemKey),
      itemName: entry.itemName,
      itemCategory: entry.itemCategory,
      sourceLayer: "ADMIN",
      samsatBasePrice: entry.samsatBasePrice,
      serviceFeePrice: entry.serviceFeePrice,
      previousPrice: prevRef,
      proposedPrice: entry.proposedPrice,
      approvedPrice: null,
      actorRole: String(user?.role || "admin"),
      actorEmployeeId,
      actorName: verifierName,
      approvalStatus: "MENUNGGU_PERSETUJUAN",
      stage: 5,
      note: typeof payload.notes === "string" && payload.notes.trim() ? payload.notes.trim() : null,
      createdAt: nowIso,
    });
  };

  const snapBreakdown: any = (existing.costSnapshot as any)?.breakdown || existing.costBreakdown || [];
  const currentBreakdown: any = existing.costBreakdown || [];

  const extractBreakdownAmount = (bd: any, keys: string[]): number | null => {
    if (!bd) return null;
    if (Array.isArray(bd)) {
      const m = bd.find((item: any) => keys.includes(String(item?.itemId || item?.id || "")) || keys.some((k) => normalizeCostItemKey(item?.name || "") === k));
      return m ? toFiniteNumber(m.actualCost ?? m.amount ?? m.nominal) : null;
    }
    if (typeof bd === "object") {
      for (const k of keys) {
        if (bd[k] !== undefined) return toFiniteNumber(bd[k]);
      }
    }
    return null;
  };

  const itemRecKeys = new Set(
    Array.isArray(payload.itemReconciliations)
      ? payload.itemReconciliations
          .filter((it: any) => it && typeof it === "object")
          .map((it: any) => normalizeCostItemKey(String(it.itemKey || it.itemName || "")))
      : []
  );
  const hasGranularPkb =
    (Array.isArray(currentBreakdown) &&
      currentBreakdown.some((i: any) =>
        ["pkb-tertunggak", "pajak-baru", "pkb-baru", "denda-pkb-tertunggak", "denda-pkb-pajak-baru"].includes(
          String(i?.itemId || "").toLowerCase()
        )
      )) ||
    itemRecKeys.has("pkb-tertunggak") ||
    itemRecKeys.has("pajak-baru") ||
    itemRecKeys.has("pkb-baru");
  const hasGranularSwd =
    (Array.isArray(currentBreakdown) &&
      currentBreakdown.some((i: any) =>
        ["swdkllj-tertunggak", "swdkllj-pajak-baru"].includes(String(i?.itemId || "").toLowerCase())
      )) ||
    itemRecKeys.has("swdkllj-tertunggak") ||
    itemRecKeys.has("swdkllj-pajak-baru");
  const hasGranularDendaSwd =
    (Array.isArray(currentBreakdown) &&
      currentBreakdown.some((i: any) =>
        ["denda-swdkllj-tertunggak", "denda-swdkllj-pajak-baru"].includes(String(i?.itemId || "").toLowerCase())
      )) ||
    itemRecKeys.has("denda-swdkllj-tertunggak") ||
    itemRecKeys.has("denda-swdkllj-pajak-baru");

  // 1. Standard Stage 5 cost items (only record if Admin actually alters value from existing/baseline
  // and not already represented by canonical granular estimation rows in itemReconciliations)
  if (payload.finalPkb !== undefined && !hasGranularPkb && !itemRecKeys.has("pkb") && !itemRecKeys.has("pajak-pkb")) {
    const basePkb = toFiniteNumber(extractBreakdownAmount(snapBreakdown, ["pajak-pkb", "pkb"]) ?? existing.nominalPkbTerakhir);
    const prevPkb = toFiniteNumber((existing as any).finalPkb ?? extractBreakdownAmount(currentBreakdown, ["pajak-pkb", "pkb"]) ?? basePkb);
    recordIfAdjusted({
      itemKey: "pkb-pokok",
      itemName: "PKB Pokok / Pajak Tahunan",
      itemCategory: "Pajak & SAMSAT",
      samsatBasePrice: basePkb,
      serviceFeePrice: basePkb,
      previousPrice: prevPkb,
      proposedPrice: toFiniteNumber(payload.finalPkb),
    });
  }

  if (payload.finalSwdkllj !== undefined && !hasGranularSwd && !itemRecKeys.has("swdkllj")) {
    const baseSwd = toFiniteNumber(
      extractBreakdownAmount(snapBreakdown, ["swdkllj", "swd-01", "swdkllj-pajak-baru"]) ??
        existing.nominalSwdkllj
    );
    const prevSwd = toFiniteNumber(
      (existing as any).finalSwdkllj ??
        extractBreakdownAmount(currentBreakdown, ["swdkllj", "swd-01", "swdkllj-pajak-baru"]) ??
        baseSwd
    );
    recordIfAdjusted({
      itemKey: "swdkllj",
      itemName: "SWDKLLJ",
      itemCategory: "Pajak & SAMSAT",
      samsatBasePrice: baseSwd,
      serviceFeePrice: baseSwd,
      previousPrice: prevSwd,
      proposedPrice: toFiniteNumber(payload.finalSwdkllj),
    });
  }

  if (payload.finalDendaSwdkllj !== undefined && !hasGranularDendaSwd && !itemRecKeys.has("denda-swdkllj")) {
    const baseDenda = toFiniteNumber(extractBreakdownAmount(snapBreakdown, ["pajak-denda-swdkllj", "dendaSwdkllj", "denda-swdkllj"]) ?? 0);
    const prevDenda = toFiniteNumber((existing as any).finalDendaSwdkllj ?? extractBreakdownAmount(currentBreakdown, ["pajak-denda-swdkllj", "dendaSwdkllj", "denda-swdkllj"]) ?? baseDenda);
    recordIfAdjusted({
      itemKey: "denda-swdkllj",
      itemName: "Denda SWDKLLJ / Pajak",
      itemCategory: "Pajak & SAMSAT",
      samsatBasePrice: baseDenda,
      serviceFeePrice: baseDenda,
      previousPrice: prevDenda,
      proposedPrice: toFiniteNumber(payload.finalDendaSwdkllj),
    });
  }

  const genFallbackSpecs: Array<{
    payloadField: string;
    initialField: string;
    genKey: string;
    itemKey: string;
    itemName: string;
    recAliases: string[];
    breakdownAliases: string[];
  }> = [
    {
      payloadField: "finalBbnkb",
      initialField: "bbnkb",
      genKey: "bbnkb",
      itemKey: "bbnkb",
      itemName: "BBNKB",
      recAliases: ["bbnkb", "bbn", "bbn-1", "bbn-pokok", "general-bbnkb", "bea-balik-nama"],
      breakdownAliases: ["general-bbnkb", "bbnkb", "bbn", "bbn-1", "bea-balik-nama"],
    },
    {
      payloadField: "finalOpsenBbnkb",
      initialField: "opsenBbnkb",
      genKey: "opsenBbnkb",
      itemKey: "opsen-bbnkb",
      itemName: "OPSEN BBNKB",
      recAliases: ["opsen-bbnkb", "opsenbbnkb", "general-opsenbbnkb", "obbn-01"],
      breakdownAliases: ["general-opsenBbnkb", "opsen-bbnkb", "opsenbbnkb"],
    },
    {
      payloadField: "finalOpsenPkb",
      initialField: "opsenPkb",
      genKey: "opsenPkb",
      itemKey: "opsen-pkb",
      itemName: "OPSEN PKB",
      recAliases: ["opsen-pkb", "opsenpkb", "general-opsenpkb", "pajak-opsen-pkb"],
      breakdownAliases: ["general-opsenPkb", "opsen-pkb", "pajak-opsen-pkb"],
    },
    {
      payloadField: "finalPenerbitanStnk",
      initialField: "penerbitanStnk",
      genKey: "penerbitanStnk",
      itemKey: "penerbitan-stnk",
      itemName: "Penerbitan STNK",
      recAliases: ["admin-stnk", "administrasi-stnk", "penerbitan-stnk", "general-penerbitanstnk"],
      breakdownAliases: ["general-penerbitanStnk", "admin-stnk", "penerbitan-stnk", "administrasi-stnk"],
    },
    {
      payloadField: "finalPenerbitanTnkb",
      initialField: "penerbitanTnkb",
      genKey: "penerbitanTnkb",
      itemKey: "penerbitan-tnkb",
      itemName: "Penerbitan TNKB",
      recAliases: ["admin-tnkb", "administrasi-tnkb", "penerbitan-tnkb", "general-penerbitantnkb"],
      breakdownAliases: ["general-penerbitanTnkb", "admin-tnkb", "penerbitan-tnkb", "administrasi-tnkb"],
    },
  ];

  const existingGenItems =
    (existing as any).generalCostVariables?.items ||
    (existing.costSnapshot as any)?.generalCostVariables?.items;

  for (const spec of genFallbackSpecs) {
    const proposedRaw = (payload as any)[spec.payloadField];
    if (proposedRaw === undefined) continue;
    const alreadyCoveredByRecs = spec.recAliases.some((alias) =>
      itemRecKeys.has(normalizeCostItemKey(alias))
    );
    if (alreadyCoveredByRecs) continue;

    const genEntry = existingGenItems?.[spec.genKey];
    const baseAmt = toFiniteNumber(
      extractBreakdownAmount(snapBreakdown, spec.breakdownAliases) ??
        genEntry?.estimatedAmount ??
        (existing as any)[spec.initialField]
    );
    const prevAmt = toFiniteNumber(
      (existing as any)[spec.payloadField] ??
        genEntry?.actualAmount ??
        extractBreakdownAmount(currentBreakdown, spec.breakdownAliases) ??
        baseAmt
    );
    recordIfAdjusted({
      itemKey: spec.itemKey,
      itemName: spec.itemName,
      itemCategory: "Pajak & SAMSAT",
      samsatBasePrice: baseAmt,
      serviceFeePrice: baseAmt,
      previousPrice: prevAmt,
      proposedPrice: toFiniteNumber(proposedRaw),
    });
  }

  if (payload.finalBiayaJasa !== undefined) {
    const baseJasa = toFiniteNumber((existing.costSnapshot as any)?.biayaJasa ?? existing.biayaJasa);
    const prevJasa = toFiniteNumber((existing as any).finalBiayaJasa ?? existing.biayaJasa);
    recordIfAdjusted({
      itemKey: "biaya-jasa",
      itemName: "Biaya Jasa Biro",
      itemCategory: "Biaya Layanan",
      samsatBasePrice: null,
      serviceFeePrice: baseJasa,
      previousPrice: prevJasa,
      proposedPrice: resolvedBiayaJasa,
    });
  }

  if (payload.finalBiayaAntarJemput !== undefined) {
    const baseAntar = toFiniteNumber((existing.costSnapshot as any)?.biayaAntarJemput ?? existing.biayaAntarJemput);
    const prevAntar = toFiniteNumber((existing as any).finalBiayaAntarJemput ?? existing.biayaAntarJemput);
    recordIfAdjusted({
      itemKey: "biaya-antar-jemput",
      itemName: "Biaya Antar Jemput",
      itemCategory: "Biaya Layanan",
      samsatBasePrice: null,
      serviceFeePrice: baseAntar,
      previousPrice: prevAntar,
      proposedPrice: resolvedBiayaAntarJemput,
    });
  }

  if (payload.finalBiayaLainnya !== undefined) {
    const baseLainnya = toFiniteNumber((existing.costSnapshot as any)?.biayaLainnya ?? (existing as any).biayaLainnya ?? 0);
    const prevLainnya = toFiniteNumber((existing as any).finalBiayaLainnya ?? (existing as any).biayaLainnya ?? 0);
    recordIfAdjusted({
      itemKey: "biaya-lainnya",
      itemName: "Biaya Lainnya",
      itemCategory: "Biaya Tambahan",
      samsatBasePrice: null,
      serviceFeePrice: baseLainnya,
      previousPrice: prevLainnya,
      proposedPrice: resolvedBiayaLainnya,
    });
  }

  // 2. Explicit per-item adjustments submitted by Stage 5 Admin (e.g., Messenger components or custom items)
  if (Array.isArray(payload.itemReconciliations)) {
    for (const item of payload.itemReconciliations) {
      if (!item || typeof item !== "object") continue;
      const itemName = String(item.itemName || item.name || item.itemKey || "Komponen Samsat").trim();
      const itemKey = normalizeCostItemKey(String(item.itemKey || itemName));
      const newPrice = toFiniteNumber(item.proposedPrice ?? item.actualPrice ?? item.nominal);
      if (newPrice === null) continue;

      const samsatBase =
        toFiniteNumber(item.samsatBasePrice) ??
        samsatLookup.get(itemKey) ??
        samsatLookup.get(normalizeCostItemKey(itemName)) ??
        null;
      const serviceFee =
        toFiniteNumber(item.serviceFeePrice) ??
        findBaselineFromOrder(existing, [itemKey, itemName]);
      const prevPrice = toFiniteNumber(item.previousPrice);
      if (newPrice === 0 && (prevPrice === null || prevPrice <= 0)) continue;

      recordIfAdjusted({
        itemKey,
        itemName,
        itemCategory: String(item.itemCategory || "Komponen Samsat"),
        samsatBasePrice: samsatBase,
        serviceFeePrice: serviceFee,
        previousPrice: prevPrice,
        proposedPrice: newPrice,
      });
    }
  }
}
