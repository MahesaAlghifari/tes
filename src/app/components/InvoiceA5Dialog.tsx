import React, { useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "./ui/dialog";
import { Button } from "./ui/button";
import { Printer, CheckCircle2, ShieldAlert, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { LOGO_SUN89_BASE64 } from "../assets/logoSun89Base64";
import { formatRupiah, formatDateDDMMYYYY } from "../utils/financeFormatters";
import { printA5Document } from "../utils/printA5Iframe";
import { validateDocumentFinancialData } from "../../domain/finance/types";
import { resolveOrderGeneralComponentBreakdown } from "../../domain/order/generalCostVariables";
import { useSystemSettings } from "../data/systemSettingsStore";
import { usePaymentMethods } from "../data/paymentMethodStore";

export interface InvoiceA5Data {
  orderNo?: string;
  invoiceNo?: string;
  customer?: string;
  namaPemilik?: string;
  nopol?: string;
  layanan?: string;
  samsat?: string;
  tanggal?: string;
  totalBiaya?: number;
  dibayar?: number;
  kurang?: number;
  biayaJasa?: number;
  pkb?: number;
  swdkllj?: number;
  opsenPkb?: number;
  pnbp?: number;
  statusPembayaran?: string;
  metodePembayaran?: string;
  noHp?: string;
  alamat?: string;
}

interface InvoiceA5DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: any;
}

export interface InvoiceA5SamsatSubItem {
  id: string;
  label: string;
  sublabel: string;
  amount: number;
  variableKey?: string;
}

export interface InvoiceA5ResolvedLineItems {
  hasExplicitBiayaSamsat: boolean;
  biayaJasa: number;
  pkb: number;
  swdkllj: number;
  opsenPkb: number;
  bbnkb: number;
  opsenBbnkb: number;
  penerbitanStnk: number;
  penerbitanTnkb: number;
  otherSamsat: number;
  samsatLineItems: InvoiceA5SamsatSubItem[];
  biayaAntarJemput: number;
  biayaLainnya: number;
  showSwdklljRow: boolean;
}

const GENERAL_INVOICE_SUBLABELS: Record<string, { label: string; sublabel: string }> = {
  pkb: {
    label: "Pajak Kendaraan Bermotor (PKB Pokok)",
    sublabel: "Ketetapan pajak pokok kendaraan bermotor",
  },
  opsenPkb: {
    label: "OPSEN PKB",
    sublabel: "Tambahan pungutan opsen pajak kendaraan bermotor",
  },
  bbnkb: {
    label: "BBNKB",
    sublabel: "Bea Balik Nama Kendaraan Bermotor",
  },
  opsenBbnkb: {
    label: "OPSEN BBNKB",
    sublabel: "Opsen Bea Balik Nama Kendaraan Bermotor",
  },
  swdkllj: {
    label: "SWDKLLJ / Jasa Raharja",
    sublabel: "Sumbangan Wajib Dana Kecelakaan Lalu Lintas Jalan",
  },
  penerbitanStnk: {
    label: "Penerbitan STNK",
    sublabel: "Biaya PNBP penerbitan Surat Tanda Nomor Kendaraan",
  },
  penerbitanTnkb: {
    label: "Penerbitan TNKB",
    sublabel: "Biaya PNBP penerbitan Tanda Nomor Kendaraan Bermotor",
  },
};

/**
 * Resolves line items for Invoice A5 without double-counting into canonical `total`.
 * When `biayaSamsat` is explicit, proportionally decomposes configured 7 general components
 * (including SWDKLLJ when present) strictly inside `biayaSamsat`, while keeping legacy fallback safe.
 */
export function resolveInvoiceA5LineItems(
  data: Record<string, any>,
  total: number
): InvoiceA5ResolvedLineItems {
  const biayaAntarJemput = Math.max(
    0,
    Number(data["Biaya Antar Jemput"] ?? data.biayaAntarJemput ?? data.biaya_antar_jemput ?? 0) || 0
  );
  const biayaLainnya = Math.max(
    0,
    Number(data["Biaya Lainnya"] ?? data.biayaLainnya ?? data.biaya_lainnya ?? 0) || 0
  );

  const rawExplicitBiayaSamsat =
    data["Biaya Pokok Samsat"] !== undefined
      ? data["Biaya Pokok Samsat"]
      : data.biayaSamsat !== undefined
        ? data.biayaSamsat
        : data.biaya_samsat;
  const isFiniteBiayaSamsat =
    rawExplicitBiayaSamsat !== undefined &&
    rawExplicitBiayaSamsat !== null &&
    rawExplicitBiayaSamsat !== "" &&
    Number.isFinite(Number(rawExplicitBiayaSamsat));
  const numericBiayaSamsat = isFiniteBiayaSamsat
    ? Math.max(0, Number(rawExplicitBiayaSamsat) || 0)
    : 0;
  const isSyntheticFallback = Boolean(data.isSyntheticBiayaSamsatFallback);
  const hasLegacySplitTax =
    Math.max(0, Number(data.pkb ?? 0) || 0) > 0 ||
    Math.max(0, Number(data.swdkllj ?? 0) || 0) > 0;
  const isDeclaredExplicitZero = Boolean(
    data.isExplicitZero ||
      data.is_explicit_zero ||
      data.isZeroCostPromotion ||
      data.costClassification === "EXPLICIT_ZERO" ||
      data.cost_classification === "EXPLICIT_ZERO" ||
      data.hasExplicitBiayaSamsat === true ||
      (data.costSnapshot &&
        (data.costSnapshot.biayaSamsat === 0 || data.costSnapshot.totalEstimasi === 0))
  );
  const hasExplicitBiayaSamsat =
    isFiniteBiayaSamsat &&
    !isSyntheticFallback &&
    (numericBiayaSamsat > 0 || isDeclaredExplicitZero || !hasLegacySplitTax);

  const rawJasa =
    data["Biaya Jasa"] !== undefined
      ? data["Biaya Jasa"]
      : data.biayaJasa !== undefined
        ? data.biayaJasa
        : data.biaya_jasa;
  const hasExplicitJasa =
    rawJasa !== undefined && rawJasa !== null && rawJasa !== "" && Number.isFinite(Number(rawJasa));

  const resolvedGen = resolveOrderGeneralComponentBreakdown(data);
  const genByKey = new Map(resolvedGen.map((item) => [item.key, item]));

  const readGenActiveAmount = (key: keyof typeof GENERAL_INVOICE_SUBLABELS) => {
    const entry = genByKey.get(key as any);
    if (!entry) return 0;
    if (!entry.isActive || !entry.includesInTotal) return 0;
    return Math.max(0, Number(entry.amount) || 0);
  };

  if (hasExplicitBiayaSamsat) {
    const targetSamsatBudget = Math.max(0, Number(rawExplicitBiayaSamsat) || 0);
    const biayaJasa = hasExplicitJasa
      ? Math.max(0, Number(rawJasa) || 0)
      : Math.max(0, total - targetSamsatBudget - biayaAntarJemput - biayaLainnya);

    const rawPkb = readGenActiveAmount("pkb");
    const rawOpsenPkb = readGenActiveAmount("opsenPkb");
    const rawBbnkb = readGenActiveAmount("bbnkb");
    const rawOpsenBbnkb = readGenActiveAmount("opsenBbnkb");
    const rawSwdkllj = readGenActiveAmount("swdkllj");
    const rawStnk = readGenActiveAmount("penerbitanStnk");
    const rawTnkb = readGenActiveAmount("penerbitanTnkb");
    const breakdownListForDenda: any[] = Array.isArray(data.costBreakdown)
      ? data.costBreakdown
      : Array.isArray(data.costSnapshot?.breakdown)
        ? data.costSnapshot.breakdown
        : [];
    const dendaBreakdownEntry = breakdownListForDenda.find(
      (b: any) =>
        b?.itemId === "denda-swdkllj" ||
        b?.itemId === "pajak-denda-swdkllj" ||
        b?.id === "denda-swdkllj" ||
        /denda\s*swdkllj/i.test(String(b?.name || ""))
    );
    const isDendaExcluded = Boolean(
      dendaBreakdownEntry &&
        (dendaBreakdownEntry.includesInTotal === false || dendaBreakdownEntry.isActive === false)
    );
    const rawDendaSwd = isDendaExcluded
      ? 0
      : Math.max(0, Number(data.finalDendaSwdkllj ?? data.dendaSwdkllj ?? 0) || 0);

    const hasGranularBreakdown =
      rawSwdkllj > 0 ||
      rawOpsenPkb > 0 ||
      rawBbnkb > 0 ||
      rawOpsenBbnkb > 0 ||
      rawStnk > 0 ||
      rawTnkb > 0 ||
      rawDendaSwd > 0 ||
      Boolean(data.generalCostVariables) ||
      (Array.isArray(data.costBreakdown) && data.costBreakdown.length > 0);

    if (targetSamsatBudget === 0 || !hasGranularBreakdown) {
      return {
        hasExplicitBiayaSamsat: true,
        biayaJasa,
        pkb: targetSamsatBudget,
        swdkllj: 0,
        opsenPkb: 0,
        bbnkb: 0,
        opsenBbnkb: 0,
        penerbitanStnk: 0,
        penerbitanTnkb: 0,
        otherSamsat: 0,
        samsatLineItems: [
          {
            id: "biaya-pokok-samsat",
            label: "Biaya Pokok Samsat (PKB, Opsen & SWDKLLJ)",
            sublabel: "Ketetapan pajak kendaraan, SWDKLLJ & komponen resmi Samsat",
            amount: targetSamsatBudget,
          },
        ],
        biayaAntarJemput,
        biayaLainnya,
        showSwdklljRow: false,
      };
    }

    // Allocate within targetSamsatBudget strictly without ever exceeding targetSamsatBudget (zero double-count)
    let remaining = targetSamsatBudget;
    const alloc = (requested: number): number => {
      const taken = Math.min(remaining, Math.max(0, Math.round(requested)));
      remaining = Math.max(0, remaining - taken);
      return taken;
    };

    const pkb = rawPkb > 0 ? alloc(rawPkb) : 0;
    const swdkllj = alloc(rawSwdkllj);
    const opsenPkb = alloc(rawOpsenPkb);
    const bbnkb = alloc(rawBbnkb);
    const opsenBbnkb = alloc(rawOpsenBbnkb);
    const penerbitanStnk = alloc(rawStnk);
    const penerbitanTnkb = alloc(rawTnkb);
    const dendaSwdkllj = alloc(rawDendaSwd);
    const otherSamsat = remaining;

    const samsatLineItems: InvoiceA5SamsatSubItem[] = [];
    const pushItem = (
      id: string,
      label: string,
      sublabel: string,
      amount: number,
      variableKey?: string
    ) => {
      if (amount <= 0) return;
      samsatLineItems.push({ id, label, sublabel, amount, ...(variableKey ? { variableKey } : {}) });
    };

    pushItem("pkb", GENERAL_INVOICE_SUBLABELS.pkb.label, GENERAL_INVOICE_SUBLABELS.pkb.sublabel, pkb, "pkb");
    pushItem("opsenPkb", GENERAL_INVOICE_SUBLABELS.opsenPkb.label, GENERAL_INVOICE_SUBLABELS.opsenPkb.sublabel, opsenPkb, "opsenPkb");
    pushItem("bbnkb", GENERAL_INVOICE_SUBLABELS.bbnkb.label, GENERAL_INVOICE_SUBLABELS.bbnkb.sublabel, bbnkb, "bbnkb");
    pushItem("opsenBbnkb", GENERAL_INVOICE_SUBLABELS.opsenBbnkb.label, GENERAL_INVOICE_SUBLABELS.opsenBbnkb.sublabel, opsenBbnkb, "opsenBbnkb");
    pushItem("swdkllj", GENERAL_INVOICE_SUBLABELS.swdkllj.label, GENERAL_INVOICE_SUBLABELS.swdkllj.sublabel, swdkllj, "swdkllj");
    pushItem("denda-swdkllj", "Denda SWDKLLJ", "Denda keterlambatan Sumbangan Wajib Jasa Raharja", dendaSwdkllj);
    pushItem("penerbitanStnk", GENERAL_INVOICE_SUBLABELS.penerbitanStnk.label, GENERAL_INVOICE_SUBLABELS.penerbitanStnk.sublabel, penerbitanStnk, "penerbitanStnk");
    pushItem("penerbitanTnkb", GENERAL_INVOICE_SUBLABELS.penerbitanTnkb.label, GENERAL_INVOICE_SUBLABELS.penerbitanTnkb.sublabel, penerbitanTnkb, "penerbitanTnkb");
    if (otherSamsat > 0) {
      let remainingOther = otherSamsat;
      const generalOrExcludedIds = new Set([
        "pkb", "pajak-pkb", "pkb-pokok", "opsen-pkb", "pajak-opsen-pkb", "opsenpkb",
        "bbnkb", "opsen-bbnkb", "opsenbbnkb", "swdkllj", "swd-01", "denda-swdkllj",
        "pajak-denda-swdkllj", "penerbitan-stnk", "admin-stnk", "penerbitanstnk",
        "penerbitan-tnkb", "admin-tnkb", "penerbitantnkb", "biaya-jasa", "fee-jasa",
        "fee-jasa-nembak", "fee-antar-jemput", "biaya-antar-jemput", "pembulatan-estimasi",
      ]);
      const granularItems = breakdownListForDenda.filter((it: any) => {
        if (!it || it.includesInTotal === false) return false;
        const amt = Math.max(0, Number(it.actualCost ?? it.amount ?? 0) || 0);
        if (amt <= 0) return false;
        const cat = String(it.category || "").toLowerCase();
        const iid = String(it.itemId || it.id || "").toLowerCase();
        if (cat === "jasa" || cat === "operasional" || cat === "pajak") return false;
        if (generalOrExcludedIds.has(iid) || iid.startsWith("general-")) return false;
        return cat === "samsat" || String(it.source || "") === "HargaDasarSamsat";
      });
      for (const g of granularItems) {
        if (remainingOther <= 0) break;
        const gAmt = Math.min(remainingOther, Math.max(0, Math.round(Number(g.actualCost ?? g.amount ?? 0))));
        if (gAmt <= 0) continue;
        remainingOther -= gAmt;
        samsatLineItems.push({
          id: String(g.itemId || g.id || g.name || "samsat-item"),
          label: String(g.name || "Komponen Samsat"),
          sublabel: g.code ? `Komponen Resmi Samsat (${g.code})` : "Biaya proses resmi loket Samsat",
          amount: gAmt,
        });
      }
      if (remainingOther > 0) {
        samsatLineItems.push({
          id: "komponen-samsat-lainnya",
          label: pkb === 0 && swdkllj === 0 ? "Biaya Pokok Samsat & Proses Resmi" : "Komponen Samsat / Proses Mutasi",
          sublabel: "Biaya proses resmi loket Samsat & administrasi terkait",
          amount: remainingOther,
        });
      }
    }

    return {
      hasExplicitBiayaSamsat: true,
      biayaJasa,
      pkb,
      swdkllj,
      opsenPkb,
      bbnkb,
      opsenBbnkb,
      penerbitanStnk,
      penerbitanTnkb,
      otherSamsat: otherSamsat + dendaSwdkllj,
      samsatLineItems,
      biayaAntarJemput,
      biayaLainnya,
      showSwdklljRow: swdkllj > 0,
    };
  }

  const swdkllj = Math.max(0, Number(data.swdkllj || 0) || 0);
  const biayaJasa = hasExplicitJasa ? Math.max(0, Number(rawJasa) || 0) : 0;
  const pkb =
    data.pkb !== undefined && data.pkb !== null && data.pkb !== ""
      ? Math.max(0, Number(data.pkb) || 0)
      : Math.max(0, total - biayaJasa - swdkllj - biayaAntarJemput - biayaLainnya);

  const legacyItems: InvoiceA5SamsatSubItem[] = [
    {
      id: "pkb",
      label: "Pajak Kendaraan Bermotor (PKB Pokok + Opsen)",
      sublabel: "Ketetapan Surat Pemberitahuan Pajak Daerah resmi",
      amount: pkb,
      variableKey: "pkb",
    },
    {
      id: "swdkllj",
      label: "SWDKLLJ / Jasa Raharja",
      sublabel: "Sumbangan Wajib Dana Kecelakaan Lalu Lintas Jalan",
      amount: swdkllj,
      variableKey: "swdkllj",
    },
  ];

  return {
    hasExplicitBiayaSamsat: false,
    biayaJasa,
    pkb,
    swdkllj,
    opsenPkb: 0,
    bbnkb: 0,
    opsenBbnkb: 0,
    penerbitanStnk: 0,
    penerbitanTnkb: 0,
    otherSamsat: 0,
    samsatLineItems: legacyItems,
    biayaAntarJemput,
    biayaLainnya,
    showSwdklljRow: true,
  };
}

export function InvoiceA5Dialog({ open, onOpenChange, data }: InvoiceA5DialogProps) {
  const printAreaRef = useRef<HTMLDivElement>(null);
  const { resolveInvoiceBillingProfile, operationalDefaults } = useSystemSettings();
  const { methods: paymentMethods } = usePaymentMethods();

  if (!data) return null;

  const billingProfile = resolveInvoiceBillingProfile(paymentMethods);

  // Normalize incoming fields
  const customer = data["Nama Customer"] || data.customer || "Pelanggan Umum";
  const namaPemilik = data["Nama Pemilik (STNK/BPKB)"] || data["Nama"] || data.namaPemilik || customer;
  const nopol = data["Plat No"] || data.nopol || "-";
  const layanan = data["Jenis Pengurusan"] || data.layanan || data.jenisLayanan || "Pengurusan Samsat";
  const samsat =
    data["Samsat Asal"] ||
    data["Samsat"] ||
    data.wilayahSamsatAsal ||
    data.samsat ||
    operationalDefaults.defaultSamsatWilayah ||
    "Belum Dikonfigurasi";
  
  const rawTanggal = data["Tanggal Masuk Berkas"] || data.tanggal || data.createdAt || new Date().toISOString();
  const tanggalStr = formatDateDDMMYYYY(rawTanggal);

  const orderNo = data.orderNo || data["Nomor Order"] || data["No Order"] || (typeof data.id === "string" && data.id.startsWith("ord:") ? data.id.slice(4) : (data["No Invoice"] || `ORD-${data.id || "001"}`));
  const invoiceNo = data["No Invoice"] || data.invoice || data.invoiceNo || (orderNo ? `INV/${orderNo.replace(/^ORD-/, "")}` : "INV-001");

  // Financial figures
  const uangMasuk = typeof data["Uang Masuk dari Konsumen"] === "number" 
    ? data["Uang Masuk dari Konsumen"] 
    : (data.dibayar ?? data.terbayar ?? 0);

  const sisa = typeof data["Sisa Tagihan"] === "number"
    ? data["Sisa Tagihan"]
    : typeof data.Kekurangan === "number"
    ? data.Kekurangan
    : (data.sisaTagihan ?? data.sisa ?? data.kurang ?? 0);

  // Distinguish Data States (Phase B2.2, B2.4 & B2.5 Canonical Validation):
  const val = validateDocumentFinancialData(data);
  const isUnloaded = val.isUnloaded;
  const isInvalidData = val.isInvalidData;
  const isNoSnapshot = val.isNoSnapshot;
  const isValidZero = val.isValidZero;
  const total = val.total;
  const dibayar = val.dibayar;
  const kurang = val.sisa;
  const isLunas = val.isLunas;
  const isValidToPrint = val.isValidToPrint;

  const isCostVerified = Boolean(
    data.isCostVerified === true ||
    data.is_cost_verified === 1 ||
    data.is_cost_verified === true ||
    data.costVerificationStatus === "VERIFIED" ||
    data.cost_verification_status === "VERIFIED"
  );

  const isPartialEstimate = (
    data.costSnapshot?.completenessStatus === "PARTIAL_ESTIMATE" ||
    data.completenessStatus === "PARTIAL_ESTIMATE" ||
    data.cost_completeness_status === "PARTIAL_ESTIMATE" ||
    data.costVerificationStatus === "PENDING_VERIFICATION" ||
    data.cost_verification_status === "PENDING_VERIFICATION" ||
    data.isDraftEstimate === true ||
    data.is_draft_estimate === 1
  ) && !isCostVerified;

  // Breakdown items
  const resolvedLines = resolveInvoiceA5LineItems(data, total);
  const {
    biayaJasa,
    samsatLineItems,
    biayaAntarJemput,
    biayaLainnya,
  } = resolvedLines;

  const phone = data.nomorHP || data.noHp || data["No HP / WhatsApp"] || data.phone || "";

  // Format nama file: nomor order - nama customer - plat nomor polisi
  const cleanOrder = String(orderNo || "ORD").trim().replace(/[/\\?%*:|"<>]/g, "-");
  const cleanCustomer = String(customer || "Customer").trim().replace(/[/\\?%*:|"<>]/g, "-");
  const cleanNopol = String(nopol || "").trim().toUpperCase().replace(/[/\\?%*:|"<>]/g, "-");
  const pdfFileName = `${cleanOrder} - ${cleanCustomer} - ${cleanNopol}`;

  const handlePrint = () => {
    if (!val.isValidToPrint) {
      toast.error(val.validationErrorMessage || "Faktur tidak dapat dicetak karena data tagihan tidak valid atau snapshot biaya belum tersedia.");
      return;
    }
    if (!billingProfile.isCompanyApproved || !billingProfile.isBankApproved) {
      toast.error("Profil perusahaan atau rekening utama Invoice Belum Dikonfigurasi / menunggu persetujuan SSOT di Settings.");
      return;
    }
    printA5Document(printAreaRef.current, pdfFileName);
    toast.success("Faktur invoice A5 siap dicetak!");
  };

  const handleSendWhatsApp = () => {
    if (!val.isValidToPrint) {
      toast.error(val.validationErrorMessage || "Tidak dapat mengirim tagihan melalui WhatsApp karena data tagihan tidak valid.");
      return;
    }
    if (!billingProfile.isCompanyApproved || !billingProfile.isBankApproved) {
      toast.error("Tidak dapat mengirim instruksi transfer WhatsApp: profil perusahaan atau rekening utama Invoice Belum Dikonfigurasi (PENDING APPROVAL SSOT).");
      return;
    }
    if (!phone || !phone.trim() || phone === "-") {
      toast.warning("Nomor WhatsApp konsumen tidak tersedia pada data transaksi ini.");
      return;
    }
    let cleanPhone = phone.replace(/[^0-9]/g, "");
    if (cleanPhone.startsWith("0")) {
      cleanPhone = "62" + cleanPhone.slice(1);
    } else if (cleanPhone.startsWith("8")) {
      cleanPhone = "62" + cleanPhone;
    }

    const messageText = isPartialEstimate
      ? `Halo ${customer},

Kami dari ${billingProfile.companyName} menginformasikan estimasi biaya sementara untuk pengurusan ${layanan} (No. Polisi: ${String(nopol).toUpperCase()}, Order: ${orderNo}) dengan total estimasi sebesar ${formatRupiah(total)}.

*Perhatian:*
Nominal di atas merupakan ESTIMASI SEMENTARA. Biaya final Samsat akan kami konfirmasikan kembali setelah berkas diverifikasi di loket Samsat terkait. Dokumen ini bukan tagihan final.

Rekening Resmi ${billingProfile.companyName}:
${billingProfile.bankName}: ${billingProfile.accountNumber}
a/n ${billingProfile.accountHolder} (${billingProfile.companyName})

Terima kasih atas kepercayaan Anda.`
      : `Halo ${customer},

kami dari ${billingProfile.companyName} menginformasikan tagihan pengurusan ${layanan} (No. Polisi: ${String(nopol).toUpperCase()}, Order: ${orderNo}) memiliki sisa tagihan sebesar ${formatRupiah(kurang)}.

Rekening Resmi Pembayaran:
${billingProfile.bankName}: ${billingProfile.accountNumber}
a/n ${billingProfile.accountHolder} (${billingProfile.companyName})

Mohon konfirmasi jadwal pelunasan.
Terima kasih.`;

    const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
    window.open(waUrl, "_blank");
    toast.success(`Membuka WhatsApp untuk mengirim tagihan ke ${customer} (${phone})`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-full sm:max-w-2xl max-h-[92dvh] flex flex-col p-0 bg-card text-card-foreground overflow-hidden">
        <DialogHeader className="print:hidden p-4 sm:p-5 pb-3 border-b border-border/70 sticky top-0 bg-card z-10 shrink-0">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-sm font-semibold flex items-center gap-2">
              <Printer className="w-4 h-4 text-primary" />
              <span>{isPartialEstimate ? "Cetak Dokumen Estimasi Biaya (A5)" : "Cetak Invoice Resmi A5"}</span>
            </DialogTitle>
            <span className="text-[11px] font-mono text-muted-foreground">{invoiceNo}</span>
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            Format faktur cetak standar A5 portrait ({billingProfile.isCompanyApproved ? billingProfile.companyName : "Profil Perusahaan Belum Dikonfigurasi"})
          </DialogDescription>
        </DialogHeader>

        {/* Scrollable Container on Screen */}
        <div className="flex-1 overflow-y-auto p-4 bg-muted/30 flex justify-center">
          {/* Printable A5 Sheet Container */}
          <div
            id="invoice-a5-print-area"
            ref={printAreaRef}
            className="relative w-full max-w-[148mm] min-h-[195mm] bg-white text-slate-900 px-5 pt-5 pb-6 rounded-md shadow-md border border-slate-200 text-[11px] flex flex-col justify-between overflow-x-hidden"
            style={{ fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif", color: "#0f172a" }}
          >
            {isPartialEstimate && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none select-none opacity-[0.07] rotate-[-25deg] z-0">
                <span className="text-4xl font-extrabold uppercase text-amber-900 tracking-widest border-4 border-amber-900 p-4 rounded-xl">
                  ESTIMASI SEMENTARA
                </span>
              </div>
            )}
            {/* INVOICE HEADER */}
            <div className="relative z-1">
              {isInvalidData || isNoSnapshot || isUnloaded ? (
                <div className="mb-2.5 p-2 rounded bg-rose-50 border border-rose-300 text-rose-900 text-center text-[10px] font-bold tracking-wider uppercase">
                  ⚠️ DATA TAGIHAN TIDAK VALID / SNAPSHOT BELUM TERSEDIA — BUKAN FAKTUR RESMI
                </div>
              ) : billingProfile.isPendingApproval ? (
                <div className="mb-2.5 p-1.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-900 text-center text-[10px] font-bold tracking-wider uppercase">
                  ⚠️ PROFIL PERUSAHAAN / REKENING BELUM DIKONFIGURASI — PENDING APPROVAL SSOT
                </div>
              ) : isPartialEstimate ? (
                <div className="mb-2.5 p-1.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-900 text-center text-[10px] font-bold tracking-wider uppercase">
                  ⚠️ ESTIMASI SEMENTARA — BIAYA BELUM TERVERIFIKASI
                </div>
              ) : null}
              <div className="flex items-start justify-between pb-3 border-b-2 border-slate-900 gap-4">
                {/* Logo & Company info - Stacked Vertically, Logo Enlarged, Header Text Removed */}
                <div className="flex flex-col items-start gap-1 max-w-[62%]">
                  <img
                    src={LOGO_SUN89_BASE64}
                    alt={billingProfile.isCompanyApproved ? `Logo ${billingProfile.companyName}` : "Logo Perusahaan"}
                    className="h-12 w-auto object-contain object-left mb-0.5"
                  />
                  <p className="text-[9px] font-semibold text-slate-700 leading-tight">
                    {billingProfile.companyTagline}
                  </p>
                  <p className="text-[9px] text-slate-500 leading-tight">
                    {billingProfile.companyAddress}
                  </p>
                  <p className="text-[9px] text-slate-500 font-mono leading-tight">
                    Telp / WhatsApp: {billingProfile.companyPhone}
                  </p>
                </div>

                {/* Invoice Title & Meta - Single line per item, font sized to fit perfectly */}
                <div className="text-right shrink-0">
                  <span className={`inline-block font-bold text-xs uppercase px-2.5 py-0.5 rounded tracking-wider mb-2 ${
                    isInvalidData || isNoSnapshot || isUnloaded
                      ? "bg-rose-700 text-white"
                      : isPartialEstimate ? "bg-amber-600 text-white" : "bg-slate-900 text-white"
                  }`}>
                    {isInvalidData || isNoSnapshot || isUnloaded ? "DATA TIDAK VALID" : isPartialEstimate ? "ESTIMASI BIAYA" : "INVOICE RESMI"}
                  </span>
                  <div className="text-[9px] space-y-1 text-right">
                    <p className="whitespace-nowrap">
                      <span className="text-slate-500">Nomor Invoice: </span>
                      <strong className="font-mono text-slate-900">{invoiceNo}</strong>
                    </p>
                    <p className="whitespace-nowrap">
                      <span className="text-slate-500">Tanggal: </span>
                      <strong className="font-mono text-slate-900">{tanggalStr}</strong>
                    </p>
                    <p className="whitespace-nowrap">
                      <span className="text-slate-500">Nomor Order: </span>
                      <strong className="font-mono text-slate-900">{orderNo}</strong>
                    </p>
                  </div>
                </div>
              </div>

              {/* CLIENT & VEHICLE INFORMATION CARD */}
              <div className="grid grid-cols-2 gap-3 my-2.5 p-2.5 bg-slate-50 rounded border border-slate-200 text-[10px]">
                <div className="min-w-0">
                  <p className="text-slate-500 uppercase font-semibold text-[8px] tracking-wider mb-0.5">Informasi Customer</p>
                  <p className="font-bold text-slate-900 text-xs break-words">{customer}</p>
                  <div className="mt-1 space-y-0.5">
                    <p className="text-[9px] text-slate-500 leading-tight">Pemilik STNK/BPKB:</p>
                    <p className="text-[10.5px] font-semibold text-slate-800 leading-snug break-words">{namaPemilik}</p>
                  </div>
                  {data.nomorHP && <p className="text-slate-600 font-mono mt-0.5 break-words">Kontak: {data.nomorHP}</p>}
                </div>
                <div className="min-w-0 text-right">
                  <p className="text-slate-500 uppercase font-semibold text-[8px] tracking-wider mb-0.5">Detail Kendaraan &amp; Layanan</p>
                  <div className="inline-block bg-slate-900 text-white font-mono font-bold text-xs px-2 py-0.5 rounded tracking-widest mb-1">
                    {nopol.toUpperCase()}
                  </div>
                  <p className="font-semibold text-slate-800 break-words">{layanan}</p>
                  <p className="text-[8.5px] text-slate-500 leading-tight mt-0.5 break-words">Wilayah: {samsat}</p>
                </div>
              </div>

              {/* ITEMIZATION TABLE */}
              <table className="w-full border-collapse my-2.5 text-[10px]">
                <thead>
                  <tr className="border-y border-slate-300 bg-slate-100 text-slate-700">
                    <th className="py-1.5 px-2 text-left font-semibold w-8">NO</th>
                    <th className="py-1.5 px-2 text-left font-semibold">URAIAN / RINCIAN BIAYA</th>
                    <th className="py-1.5 px-2 text-right font-semibold w-28">JUMLAH (RP)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="py-1.5 px-2 text-center text-slate-500 font-mono">1</td>
                    <td className="py-1.5 px-2">
                      <span className="font-medium text-slate-900">
                        {billingProfile.isCompanyApproved ? `Jasa Pengurusan ${billingProfile.companyName}` : "Jasa Pengurusan Dokumen Kendaraan"}
                      </span>
                      <span className="block text-[9px] text-slate-500">Pengurusan berkas Samsat ({layanan})</span>
                    </td>
                    <td className="py-1.5 px-2 text-right font-mono font-semibold text-slate-900">{formatRupiah(biayaJasa)}</td>
                  </tr>
                  {samsatLineItems.map((item, idx) => (
                    <tr key={item.id}>
                      <td className="py-1 px-2 text-center text-slate-500 font-mono">{idx + 2}</td>
                      <td className="py-1 px-2">
                        <span className="font-medium text-slate-900">{item.label}</span>
                        <span className="block text-[9px] text-slate-500">{item.sublabel}</span>
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-semibold text-slate-900">{formatRupiah(item.amount)}</td>
                    </tr>
                  ))}
                  {biayaAntarJemput > 0 && (
                    <tr>
                      <td className="py-1 px-2 text-center text-slate-500 font-mono">{samsatLineItems.length + 2}</td>
                      <td className="py-1 px-2">
                        <span className="font-medium text-slate-900">Biaya Antar / Jemput</span>
                        <span className="block text-[9px] text-slate-500">Layanan penjemputan dan pengantaran berkas</span>
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-semibold text-slate-900">{formatRupiah(biayaAntarJemput)}</td>
                    </tr>
                  )}
                  {biayaLainnya > 0 && (
                    <tr>
                      <td className="py-1 px-2 text-center text-slate-500 font-mono">
                        {samsatLineItems.length + 2 + (biayaAntarJemput > 0 ? 1 : 0)}
                      </td>
                      <td className="py-1 px-2">
                        <span className="font-medium text-slate-900">Biaya Lainnya</span>
                        <span className="block text-[9px] text-slate-500">
                          {data.keteranganBiayaLainnya ? String(data.keteranganBiayaLainnya) : "Biaya tambahan / operasional pengurusan"}
                        </span>
                      </td>
                      <td className="py-1 px-2 text-right font-mono font-semibold text-slate-900">{formatRupiah(biayaLainnya)}</td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* PAYMENT SUMMARY & STAMP */}
              <div className="flex justify-between items-start my-2.5 pt-1.5 gap-4">
                {/* Left Column: Official Bank Account Box */}
                <div className="w-[48%]">
                  <div className="p-2.5 rounded bg-slate-50 border border-slate-200 text-[9.5px] space-y-1">
                    <p className="font-bold text-slate-900 uppercase tracking-wide">
                      Rekening Resmi Pembayaran:
                    </p>
                    <div className="pl-0.5 space-y-0.5">
                      {billingProfile.isBankApproved ? (
                        <>
                          <p className="text-slate-800 font-mono font-bold text-[11px]">
                            {billingProfile.bankName}: {billingProfile.accountNumber}
                          </p>
                          <p className="text-slate-700 font-medium">a/n {billingProfile.accountHolder}</p>
                        </>
                      ) : (
                        <p className="text-amber-700 font-semibold text-[10px]">
                          Belum Dikonfigurasi — PENDING APPROVAL SSOT
                        </p>
                      )}
                      <p className="text-slate-500 text-[8.5px] italic">
                        {billingProfile.isCompanyApproved ? billingProfile.companyName : "Profil Perusahaan Belum Dikonfigurasi"}
                        {billingProfile.isPendingApproval ? " (PENDING APPROVAL SSOT)" : ""}
                      </p>
                    </div>
                  </div>
                  <p className="text-[8.5px] text-slate-500 mt-1.5 pl-0.5 leading-relaxed">
                    * Harap cantumkan Nomor Order atau Nomor Invoice saat melakukan konfirmasi transfer.
                  </p>
                  {isPartialEstimate && (
                    <p className="text-[8.5px] text-amber-700 font-semibold mt-1 pl-0.5 leading-tight">
                      * PERHATIAN: Rincian biaya Samsat di atas berstatus estimasi sementara dan dapat disesuaikan setelah verifikasi resmi loket Samsat.
                    </p>
                  )}
                </div>

                {/* Right Column: Financial Figures + Status Stamp Underneath */}
                <div className="w-[52%]">
                  <div className="space-y-1 text-[10px]">
                    <div className="flex justify-between py-1 border-b border-slate-200">
                      <span className="text-slate-600">Total Tagihan:</span>
                      <strong className="font-mono text-slate-900">{formatRupiah(total)}</strong>
                    </div>
                    <div className="flex justify-between py-1 border-b border-slate-200 text-emerald-700">
                      <span>Total Terbayar:</span>
                      <span className="font-mono font-bold">{formatRupiah(dibayar)}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b-2 border-slate-900">
                      <span className="font-bold text-slate-900">Sisa Tagihan:</span>
                      <span className={`font-mono font-bold ${kurang > 0 ? "text-rose-600" : "text-emerald-700"}`}>
                        {formatRupiah(kurang)}
                      </span>
                    </div>

                    {/* Status Badge Positioned Under Sisa Tagihan */}
                    <div className="pt-1.5">
                      {isInvalidData || isNoSnapshot ? (
                        <div className="p-2 rounded border border-rose-500/40 bg-rose-50 text-rose-900 flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                            <div className="min-w-0">
                              <p className="font-bold text-[10.5px] uppercase tracking-wider leading-none text-rose-800">
                                {isNoSnapshot ? "SNAPSHOT BELUM TERSEDIA" : "DATA INVOICE TIDAK VALID"}
                              </p>
                              <p className="text-[8.5px] mt-0.5 text-rose-700 truncate">
                                {isNoSnapshot ? "Tagihan Rp 0 tanpa snapshot biaya resmi." : "Periksa master konfigurasi atau data berkas."}
                              </p>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className={`p-2 rounded border flex items-center justify-between gap-2 ${
                          isPartialEstimate
                            ? "border-amber-400 bg-amber-100 text-amber-950"
                            : isLunas 
                              ? "border-emerald-400 bg-emerald-100 text-emerald-950" 
                              : "border-amber-400 bg-amber-100 text-amber-950"
                        }`}>
                          <div className="flex items-center gap-1.5 min-w-0">
                            {isPartialEstimate ? (
                              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                            ) : isLunas ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                            ) : (
                              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <p className={`font-bold text-[10.5px] uppercase tracking-wider leading-none ${
                                isPartialEstimate ? "text-amber-950" : isLunas ? "text-emerald-950" : "text-amber-950"
                              }`}>
                                {isPartialEstimate
                                  ? "ESTIMASI SEMENTARA (MENUNGGU VERIFIKASI)"
                                  : isLunas
                                  ? "LUNAS (TERVERIFIKASI)"
                                  : "BELUM LUNAS / KURANG BAYAR"}
                              </p>
                              <p className="text-[8.5px] mt-0.5 text-slate-800 truncate">
                                {isPartialEstimate
                                  ? "Biaya Samsat belum diverifikasi loket resmi."
                                  : isLunas 
                                  ? "Pembayaran telah diterima sah."
                                  : `Sisa kewajiban: ${formatRupiah(kurang)}`}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* INVOICE FOOTER SIGNATURES */}
            <div className="mt-4 pt-3.5 pb-1 border-t border-slate-300 shrink-0">
              <div className="flex justify-between items-end text-center text-[10px]">
                <div className="w-36">
                  <p className="text-slate-600 mb-9 text-[9.5px]">Tanda Terima Pelanggan</p>
                  <div className="border-t border-slate-400 font-semibold text-slate-900 pt-1">
                    ( {customer.slice(0, 20)} )
                  </div>
                </div>
                <div className="w-40 text-center">
                  <p className="text-[9px] text-slate-600 mb-0.5">{billingProfile.companyCity}, {tanggalStr}</p>
                  <p className="text-slate-600 mb-8 text-[9.5px]">{billingProfile.companySigner}</p>
                  <div className="border-t border-slate-400 font-semibold text-slate-900 pt-1">
                    ( Bagian Keuangan )
                  </div>
                </div>
              </div>
              <p className="text-center text-[8px] text-slate-500 mt-2.5 uppercase tracking-wider">
                Dokumen ini diterbitkan oleh sistem komputerisasi {billingProfile.isCompanyApproved ? billingProfile.companyName : "Biro Jasa (Belum Dikonfigurasi)"}
              </p>
            </div>
          </div>
        </div>

        {/* Action Buttons in Modal Footer */}
        <DialogFooter className="print:hidden p-4 sm:p-5 pt-3 border-t border-border/70 sticky bottom-0 bg-card z-10 flex items-center justify-between sm:justify-between shrink-0">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} className="h-8 text-xs">
            Tutup
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSendWhatsApp}
              disabled={!val.isValidToPrint}
              className="h-8 text-xs gap-1.5 text-emerald-600 border-emerald-500/40 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 hover:text-emerald-700 font-semibold disabled:opacity-50 disabled:pointer-events-none"
              title="Kirim rincian tagihan faktur ke WhatsApp customer"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Kirim ke WhatsApp</span>
            </Button>
            <Button
              size="sm"
              onClick={handlePrint}
              disabled={!val.isValidToPrint}
              className="h-8 text-xs bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 shadow-xs font-semibold disabled:opacity-50 disabled:pointer-events-none"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{isPartialEstimate ? "Cetak Estimasi (A5)" : "Cetak Faktur (A5)"}</span>
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
