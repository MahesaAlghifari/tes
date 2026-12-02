/**
 * Canonical Sales-to-Profit Reconciliation & Deduplication Helpers
 * Admin SUN89 — Biro Jasa Management System (BUG-10)
 *
 * Guarantees:
 * - Strict identifier namespace separation (order keys NEVER collide with invoice keys or sequential IDs).
 * - Preserves every valid transaction even when duplicate invoice references or cross-namespace IDs occur.
 * - Reports duplicate invoice references / missing identifiers as non-silent data exceptions.
 * - Maintains profit & COGS parity with canonical Data Penjualan rules.
 */

import {
  ProfitPaymentBreakdownEntry,
  matchesWibDateRange,
  normalizeProfitCategoryKey,
} from "./paymentMethodCanonical";
import { resolveCanonicalInvoiceProfitAndHold } from "./canonicalProfitEngine";

export interface ProfitReconciliationException {
  type: "DUPLICATE_INVOICE_REFERENCE" | "MISSING_IDENTITY" | "UNCLASSIFIED_CATEGORY";
  message: string;
  orderNo?: string;
  invoiceNo?: string;
  serviceLabel?: string;
}

export interface ReconciledProfitRow {
  id: string | number;
  orderNo: string;
  categoryKey: string;
  serviceTitle: string;
  tanggal: string;
  nopol: string;
  customer: string;
  namaBerkas: string;
  uangMasuk: number;
  uangKeluar: number;
  profit: number;
  paymentMethodId: string | null;
  paymentMethodIds: string[];
  paymentMethodLabel: string;
  paymentBreakdown: ProfitPaymentBreakdownEntry[];
  metodePembayaran: string;
  bankUangKeluar: string;
  invoice: string;
  hasAuthoritativeProfit?: boolean;
  holdStatus?: string;
  profitStatus?: string;
}

export function isCostPendingHoldRow(src: any): boolean {
  if (!src) return false;
  const isExplicitZero = Boolean(
    src.isExplicitZero ||
      src.is_explicit_zero ||
      src.isZeroCostPromotion ||
      String(src.costClassification || "").trim().toUpperCase() === "EXPLICIT_ZERO"
  );
  if (isExplicitZero) return false;

  const holdStatus = String(src.holdStatus || "").trim().toUpperCase();
  const profitStatus = String(src.profitStatus || src.profit_status || "").trim().toUpperCase();
  const costVerif = String(src.costVerificationStatus || src.cost_verification_status || "").trim().toUpperCase();
  const costClass = String(src.costClassification || src.cost_classification || "").trim().toUpperCase();
  const costCompl = String(src.costCompletenessStatus || src.cost_completeness_status || "").trim().toUpperCase();

  return (
    holdStatus === "HOLD_COST_PENDING" ||
    profitStatus === "HOLD_COST_PENDING" ||
    Boolean(src.isCostPendingHold) ||
    Boolean(src.isDraftEstimate || src.is_draft_estimate) ||
    src.isCostVerified === false ||
    costCompl === "PARTIAL_ESTIMATE" ||
    costVerif === "PENDING_VERIFICATION" ||
    costVerif === "ESTIMATED" ||
    costVerif === "UNCONFIGURED" ||
    costClass === "ESTIMATED" ||
    costClass === "ESTIMATED_COST" ||
    costClass === "UNCONFIGURED"
  );
}

export interface ResolvedRowPaymentInfo {
  paymentMethodId: string | null;
  paymentMethodIds: string[];
  paymentMethodLabel: string;
  paymentBreakdown: ProfitPaymentBreakdownEntry[];
  hasVerifiedPayment: boolean;
}

const normalizeKey = (val: unknown): string => String(val ?? "").trim().toUpperCase();

const isPlaceholderId = (val: unknown): boolean => {
  const s = String(val ?? "").trim();
  return !s || s === "-" || s === "—" || s.toLowerCase() === "null" || s.toLowerCase() === "undefined";
};

export function isCancelledSalesOrProfitRow(row: any): boolean {
  if (!row) return false;
  if (Boolean(row.isOrderCancelled) || Boolean(row.isCancelled)) return true;
  const st = String(row.status || row.billingStatus || "").trim().toUpperCase();
  if (st === "CANCELLED") return true;
  const stPengerjaan = String(row["Status Pengerjaan"] || "").trim().toLowerCase();
  const stPembayaran = String(row["Status Pembayaran"] || "").trim().toLowerCase();
  return stPengerjaan === "dibatalkan" || stPembayaran === "dibatalkan";
}

function computeCanonicalSalesFallbackProfit(row: any, uangMasuk: number, biayaSamsat: number, biayaLainnya: number): number {
  if (uangMasuk <= 0) return 0;
  if (isCostPendingHoldRow(row)) return 0;

  if (row["Profit"] !== undefined && row["Profit"] !== null && !Number.isNaN(Number(row["Profit"]))) {
    return Number(row["Profit"]);
  }
  if (row.profit !== undefined && row.profit !== null && !Number.isNaN(Number(row.profit))) {
    return Number(row.profit);
  }

  const totalTagihan = Number(row["Total Tagihan Konsumen"] ?? row.totalTagihan ?? row.totalEstimasi ?? 0);
  if (totalTagihan > 0) {
    return resolveCanonicalInvoiceProfitAndHold({
      totalTagihan,
      verifiedPaid: uangMasuk,
      biayaSamsat,
      biayaLainnya,
      isExplicitZero: Boolean(row.isExplicitZero || row.isZeroCostPromotion),
      isDraftEstimate: Boolean(row.isDraftEstimate),
      isCostVerified: row.isCostVerified,
      costVerificationStatus: row.costVerificationStatus,
      costClassification: row.costClassification,
      costCompletenessStatus: row.costCompletenessStatus,
    }).grossProfit;
  }

  return Math.max(0, uangMasuk - (Math.max(0, biayaSamsat) + Math.max(0, biayaLainnya)));
}

export function reconcileSalesAndProfitRows(params: {
  categories: readonly string[];
  getCategoryRows: (category: string) => any[];
  profitSource: any[];
  serviceMetadata: Record<string, { title?: string } | undefined>;
  resolveRowPaymentInfo: (src: any, uangMasukVal: number) => ResolvedRowPaymentInfo;
}): {
  rows: ReconciledProfitRow[];
  dataExceptions: ProfitReconciliationException[];
} {
  const { categories, getCategoryRows, profitSource, serviceMetadata, resolveRowPaymentInfo } = params;
  const rows: ReconciledProfitRow[] = [];
  const dataExceptions: ProfitReconciliationException[] = [];

  // Namespace-separated deduplication sets:
  // Order keys (ORD) and unlinked invoice keys (INV) NEVER share a flat namespace.
  const seenOrderKeys = new Set<string>();
  const seenUnlinkedInvoiceKeys = new Set<string>();
  const seenOrderInvoicePairs = new Set<string>();
  const invoiceRefToOrders = new Map<string, Set<string>>();

  const profitByOrderNo = new Map<string, any>();
  const profitByInvoiceNo = new Map<string, any[]>();

  (profitSource || []).forEach((p: any) => {
    if (!p || isCancelledSalesOrProfitRow(p)) return;
    const ordKey = !isPlaceholderId(p.orderNo) ? normalizeKey(p.orderNo) : "";
    const rawInv = p.invoice ?? p.invoiceNo;
    const invKey = !isPlaceholderId(rawInv) ? normalizeKey(rawInv) : "";
    if (ordKey && !profitByOrderNo.has(ordKey)) {
      profitByOrderNo.set(ordKey, p);
    }
    if (invKey) {
      const list = profitByInvoiceNo.get(invKey) || [];
      list.push(p);
      profitByInvoiceNo.set(invKey, list);
    }
  });

  const findMatchedProfit = (ordKey: string, invKey: string): any | undefined => {
    if (ordKey && profitByOrderNo.has(ordKey)) {
      return profitByOrderNo.get(ordKey);
    }
    if (invKey) {
      const candidates = profitByInvoiceNo.get(invKey) || [];
      // If ordKey exists, only match an invoice candidate whose order_no is empty or matches ordKey
      if (ordKey) {
        return candidates.find((c) => {
          const cOrd = !isPlaceholderId(c.orderNo) ? normalizeKey(c.orderNo) : "";
          return !cOrd || cOrd === ordKey;
        });
      }
      if (candidates.length === 1) return candidates[0];
    }
    return undefined;
  };

  const trackDuplicateInvoiceRef = (invKey: string, ordKey: string, rawInvNo: string, rawOrdNo: string) => {
    if (!invKey || !ordKey) return;
    const owners = invoiceRefToOrders.get(invKey) || new Set<string>();
    const prevSize = owners.size;
    owners.add(ordKey);
    invoiceRefToOrders.set(invKey, owners);
    if (owners.size > 1 && owners.size !== prevSize) {
      dataExceptions.push({
        type: "DUPLICATE_INVOICE_REFERENCE",
        message: `Referensi invoice '${rawInvNo}' dipakai pada lebih dari satu order (${Array.from(owners).join(", ")}). Seluruh order tetap dipertahankan.`,
        orderNo: rawOrdNo,
        invoiceNo: rawInvNo,
      });
    }
  };

  // A. Read ALL non-cancelled rows 1:1 from every canonical category of Data Penjualan
  let syntheticIdx = 0;
  categories.forEach((catKey) => {
    let catRows: any[] = [];
    try {
      catRows = getCategoryRows(catKey) || [];
    } catch {
      catRows = [];
    }

    catRows.forEach((r: any) => {
      if (!r || isCancelledSalesOrProfitRow(r)) return;
      syntheticIdx += 1;

      const rawOrd = r["Nomor Order"] ?? r.orderNo;
      const rawInv = r["No Invoice"] ?? r.noInvoice ?? r.invoice;
      const ordNo = !isPlaceholderId(rawOrd) ? String(rawOrd).trim() : "";
      const invNo = !isPlaceholderId(rawInv) ? String(rawInv).trim() : "-";
      const ordKey = ordNo ? normalizeKey(ordNo) : "";
      const invKey = invNo !== "-" ? normalizeKey(invNo) : "";

      if (ordKey) {
        if (seenOrderKeys.has(ordKey)) return;
        seenOrderKeys.add(ordKey);
        if (invKey) {
          seenOrderInvoicePairs.add(`${ordKey}::${invKey}`);
          trackDuplicateInvoiceRef(invKey, ordKey, invNo, ordNo);
        }
      } else if (invKey) {
        if (seenUnlinkedInvoiceKeys.has(invKey)) return;
        seenUnlinkedInvoiceKeys.add(invKey);
      } else {
        const fallbackRawId = !isPlaceholderId(r.id) ? normalizeKey(r.id) : `SYNTH-${catKey}-${syntheticIdx}`;
        const syntheticKey = `UNLINKED:${fallbackRawId}`;
        if (seenUnlinkedInvoiceKeys.has(syntheticKey)) return;
        seenUnlinkedInvoiceKeys.add(syntheticKey);
        dataExceptions.push({
          type: "MISSING_IDENTITY",
          message: `Baris pada kategori '${catKey}' tidak memiliki Nomor Order maupun Nomor Invoice.`,
          serviceLabel: String(r["Jenis Pengurusan"] || serviceMetadata[catKey]?.title || catKey),
        });
      }

      const matchedProfit = findMatchedProfit(ordKey, invKey);

      const salesUangMasuk = Number(r["Uang Masuk dari Konsumen"] ?? r.uangMasuk ?? r.dibayar ?? 0);
      const salesBiayaSamsat = Number(
        r["Biaya Pokok Samsat"] ?? r["Uang Keluar dari Biro Jasa"] ?? r.biayaSamsat ?? 0
      );
      const salesBiayaLainnya = Number(r["Biaya Lainnya"] ?? r.biayaLainnya ?? 0);

      const isRowHeldByCost = isCostPendingHoldRow(r) || isCostPendingHoldRow(matchedProfit);
      const isRowAnomaly = matchedProfit?.isFinancialAnomaly === true || String(matchedProfit?.holdStatus || "").toUpperCase() === "HOLD_ANOMALY";

      const hasAuthoritativeProfit =
        Boolean(matchedProfit) &&
        Number(matchedProfit.verifiedPaymentCount ?? 0) > 0 &&
        !isRowHeldByCost &&
        !isRowAnomaly;

      const isHoldZeroProfit = isRowHeldByCost || isRowAnomaly;

      const uangMasukVal = hasAuthoritativeProfit
        ? Number(matchedProfit.uangMasuk ?? salesUangMasuk)
        : salesUangMasuk;
      const fallbackTotal = Number(r["Total Tagihan Konsumen"] ?? r.totalTagihan ?? r.totalEstimasi ?? 0);
      const fallbackMatchedCogs =
        isHoldZeroProfit || uangMasukVal <= 0
          ? 0
          : fallbackTotal > 0
          ? resolveCanonicalInvoiceProfitAndHold({
              totalTagihan: fallbackTotal,
              verifiedPaid: uangMasukVal,
              biayaSamsat: salesBiayaSamsat,
              biayaLainnya: salesBiayaLainnya,
              isExplicitZero: Boolean(r.isExplicitZero || r.isZeroCostPromotion),
              isDraftEstimate: Boolean(r.isDraftEstimate),
              isCostVerified: r.isCostVerified,
              costVerificationStatus: r.costVerificationStatus,
              costClassification: r.costClassification,
              costCompletenessStatus: r.costCompletenessStatus,
            }).matchedCOGS
          : Math.max(0, salesBiayaSamsat) + Math.max(0, salesBiayaLainnya);
      const biayaSamsatVal = hasAuthoritativeProfit
        ? Number(matchedProfit.matchedCOGS ?? matchedProfit.biayaSamsat ?? salesBiayaSamsat)
        : fallbackMatchedCogs;

      const salesProfitFallback = computeCanonicalSalesFallbackProfit(
        r,
        uangMasukVal,
        salesBiayaSamsat,
        salesBiayaLainnya
      );
      const profitVal = isHoldZeroProfit
        ? 0
        : hasAuthoritativeProfit
        ? Number(matchedProfit.profit ?? matchedProfit.grossProfit ?? salesProfitFallback)
        : salesProfitFallback;

      const payInfo = resolveRowPaymentInfo(
        hasAuthoritativeProfit ? { ...r, ...matchedProfit } : { ...matchedProfit, ...r },
        uangMasukVal
      );

      const svcTitle =
        serviceMetadata[catKey]?.title ||
        r["Jenis Pengurusan"] ||
        "Layanan Samsat";

      const resolvedHoldStatus = isRowAnomaly
        ? "HOLD_ANOMALY"
        : isRowHeldByCost
        ? "HOLD_COST_PENDING"
        : (matchedProfit?.holdStatus || "NONE");
      const resolvedProfitStatus = isRowAnomaly
        ? "HOLD_ANOMALY"
        : isRowHeldByCost
        ? "HOLD_COST_PENDING"
        : (matchedProfit?.profitStatus || r.profitStatus || (uangMasukVal > 0 ? "PENDING" : "PENDING"));

      rows.push({
        id: r.id || ordNo || invNo || `row-${syntheticIdx}`,
        orderNo: ordNo || invNo,
        categoryKey: catKey,
        serviceTitle: svcTitle,
        tanggal:
          (hasAuthoritativeProfit ? matchedProfit?.tanggalUangMasuk || matchedProfit?.tanggal : undefined) ??
          (r["Tanggal Uang Masuk"] || r["Tanggal Masuk Berkas"] || r.tanggal || ""),
        nopol: r["Plat No"] || r.nopol || "-",
        customer: r["Nama Customer"] || r.customer || "-",
        namaBerkas: r["Nama Pemilik (STNK/BPKB)"] || r.namaBerkas || "-",
        uangMasuk: uangMasukVal,
        uangKeluar: biayaSamsatVal,
        profit: profitVal,
        paymentMethodId: payInfo.paymentMethodId,
        paymentMethodIds: payInfo.paymentMethodIds,
        paymentMethodLabel: payInfo.paymentMethodLabel,
        paymentBreakdown: payInfo.paymentBreakdown,
        metodePembayaran: payInfo.paymentMethodLabel,
        bankUangKeluar: r["Bank Uang Keluar"] || r.bankUangKeluar || "Kas Kantor",
        invoice: matchedProfit?.invoice && matchedProfit.invoice !== "-" ? matchedProfit.invoice : invNo,
        hasAuthoritativeProfit,
        holdStatus: resolvedHoldStatus,
        profitStatus: resolvedProfitStatus,
      });
    });
  });

  // B. Merge remaining non-cancelled items from profitData not already covered by Data Penjualan
  (profitSource || []).forEach((p: any, pIdx: number) => {
    if (!p || isCancelledSalesOrProfitRow(p)) return;
    const rawOrd = p.orderNo;
    const rawInv = p.invoice ?? p.invoiceNo;
    const ordNo = !isPlaceholderId(rawOrd) ? String(rawOrd).trim() : "";
    const invNo = !isPlaceholderId(rawInv) ? String(rawInv).trim() : "";
    const ordKey = ordNo ? normalizeKey(ordNo) : "";
    const invKey = invNo ? normalizeKey(invNo) : "";

    if (ordKey) {
      if (seenOrderKeys.has(ordKey)) return;
      if (invKey && seenOrderInvoicePairs.has(`${ordKey}::${invKey}`)) return;
      seenOrderKeys.add(ordKey);
      if (invKey) {
        seenOrderInvoicePairs.add(`${ordKey}::${invKey}`);
        trackDuplicateInvoiceRef(invKey, ordKey, invNo, ordNo);
      }
    } else if (invKey) {
      // Only skip if an unlinked invoice with the exact same invoice number already exists,
      // or an existing order row already carries this invoice number cleanly.
      const pairAlreadyOwned = Array.from(seenOrderInvoicePairs).some((pair) => pair.endsWith(`::${invKey}`));
      if (pairAlreadyOwned || seenUnlinkedInvoiceKeys.has(invKey)) return;
      seenUnlinkedInvoiceKeys.add(invKey);
    } else {
      const syntheticKey = `UNLINKED:PROFIT:${pIdx}`;
      if (seenUnlinkedInvoiceKeys.has(syntheticKey)) return;
      seenUnlinkedInvoiceKeys.add(syntheticKey);
      dataExceptions.push({
        type: "MISSING_IDENTITY",
        message: "Baris profit dari server tidak memiliki Nomor Order maupun Nomor Invoice.",
        serviceLabel: String(p.pengurusan || ""),
      });
    }

    const uangMasukVal = Number(p.uangMasuk ?? 0);
    const matchedCat =
      p.categoryKey && serviceMetadata[p.categoryKey]
        ? p.categoryKey
        : normalizeProfitCategoryKey(p.pengurusan, p.serviceId || p.service_id);
    if (!serviceMetadata[matchedCat] && p.pengurusan) {
      dataExceptions.push({
        type: "UNCLASSIFIED_CATEGORY",
        message: `Kategori pengurusan '${p.pengurusan}' tidak terklasifikasi ke layanan standar dan dikelompokkan ke Lainnya.`,
        orderNo: ordNo || undefined,
        invoiceNo: invNo || undefined,
        serviceLabel: String(p.pengurusan),
      });
    }
    const svcTitle =
      serviceMetadata[matchedCat]?.title ||
      p.pengurusan ||
      "Layanan Samsat";

    const payInfo = resolveRowPaymentInfo(p, uangMasukVal);

    const isPartBHeld = isCostPendingHoldRow(p);
    const isPartBAnomaly = Boolean(p.isFinancialAnomaly) || String(p.holdStatus || "").toUpperCase() === "HOLD_ANOMALY";
    rows.push({
      id: p.id || invNo || `profit-${pIdx}`,
      orderNo: ordNo || invNo || `PROFIT-${pIdx}`,
      categoryKey: matchedCat,
      serviceTitle: svcTitle,
      tanggal: p.tanggalUangMasuk || p.tanggal || "",
      nopol: p.nopol || "-",
      customer: p.customer || "-",
      namaBerkas: p.namaBerkas || "-",
      uangMasuk: uangMasukVal,
      uangKeluar: isPartBHeld || isPartBAnomaly ? 0 : Number(p.matchedCOGS ?? p.biayaSamsat ?? 0),
      profit: uangMasukVal <= 0 || isPartBHeld || isPartBAnomaly ? 0 : Number(p.profit ?? p.grossProfit ?? 0),
      paymentMethodId: payInfo.paymentMethodId,
      paymentMethodIds: payInfo.paymentMethodIds,
      paymentMethodLabel: payInfo.paymentMethodLabel,
      paymentBreakdown: payInfo.paymentBreakdown,
      metodePembayaran: payInfo.paymentMethodLabel,
      bankUangKeluar: p.bankUangKeluar || "Kas Kantor",
      invoice: invNo || "-",
      hasAuthoritativeProfit: !isPartBHeld && !isPartBAnomaly,
      holdStatus: isPartBAnomaly ? "HOLD_ANOMALY" : (isPartBHeld ? "HOLD_COST_PENDING" : (p.holdStatus || "NONE")),
      profitStatus: isPartBAnomaly ? "HOLD_ANOMALY" : (isPartBHeld ? "HOLD_COST_PENDING" : (p.profitStatus || (uangMasukVal > 0 ? "PENDING" : "PENDING"))),
    });
  });

  return { rows, dataExceptions };
}

export function applyProfitRowFilters(
  rows: ReconciledProfitRow[],
  filters: {
    startDate?: string;
    endDate?: string;
    selectedCategory?: string;
    selectedMethod?: string;
  }
): ReconciledProfitRow[] {
  const {
    startDate = "",
    endDate = "",
    selectedCategory = "ALL",
    selectedMethod = "ALL",
  } = filters;

  return rows
    .map((row) => {
      if (!matchesWibDateRange(row.tanggal, startDate, endDate)) {
        return null;
      }

      if (selectedCategory !== "ALL") {
        if (row.categoryKey !== selectedCategory && row.serviceTitle !== selectedCategory) {
          return null;
        }
      }

      if (selectedMethod !== "ALL") {
        if (Number(row.uangMasuk || 0) <= 0) {
          return null;
        }
        const breakdown: ProfitPaymentBreakdownEntry[] = Array.isArray(row.paymentBreakdown)
          ? row.paymentBreakdown
          : [];
        const matchedEntries = breakdown.filter((b) => b.paymentMethodId === selectedMethod);

        if (matchedEntries.length === 0) {
          if (breakdown.length === 0 && row.paymentMethodId === selectedMethod) {
            return row;
          }
          return null;
        }

        const totalBreakdownNominal = breakdown.reduce((s, b) => s + Number(b.nominal || 0), 0);
        const matchedNominal = matchedEntries.reduce((s, b) => s + Number(b.nominal || 0), 0);

        if (breakdown.length > 1 && totalBreakdownNominal > 0 && matchedNominal < totalBreakdownNominal) {
          const ratio = matchedNominal / totalBreakdownNominal;
          return {
            ...row,
            uangMasuk: Math.round(row.uangMasuk * ratio),
            uangKeluar: Math.round(row.uangKeluar * ratio),
            profit: Math.round(row.profit * ratio),
            paymentBreakdown: matchedEntries,
            paymentMethodId: selectedMethod,
            paymentMethodIds: [selectedMethod],
            paymentMethodLabel: matchedEntries[matchedEntries.length - 1].paymentMethodLabel,
            metodePembayaran: matchedEntries[matchedEntries.length - 1].paymentMethodLabel,
          };
        }

        return {
          ...row,
          paymentBreakdown: matchedEntries,
          paymentMethodId: selectedMethod,
          paymentMethodIds: [selectedMethod],
          paymentMethodLabel: matchedEntries[matchedEntries.length - 1].paymentMethodLabel,
          metodePembayaran: matchedEntries[matchedEntries.length - 1].paymentMethodLabel,
        };
      }

      return row;
    })
    .filter((row): row is ReconciledProfitRow => row !== null);
}
