import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Badge, FinanceStatusBadge } from "./ui/badge";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import {
  ArrowLeft,
  Edit,
  ExternalLink,
  ShieldCheck,
  CheckCircle2,
  FileText,
  Eye,
  Download,
  Car,
  Building2,
  FolderOpen,
  MapPin,
  Receipt,
  User,
  Phone,
  Calendar,
  Sparkles,
  Layers,
  History,
  Clock,
  Upload,
  Loader2,
  AlertCircle,
  Check,
} from "lucide-react";
import {
  formatDateDDMMYYYY,
  formatRupiah,
  PlateNumberBadge,
} from "../utils/financeFormatters";
import { orderRepository } from "../../data/repositories/orderRepository";
import { financeRepository } from "../../data/repositories/financeRepository";
import { documentRepository } from "../../data/repositories/documentRepository";
import { useOrderStore, PaymentProof } from "../data/orderStore";
import { useFinanceStore } from "../data/financeStore";
import { permissionStore, usePermissionStore, normalizeRole } from "../data/permissionStore";
import { deriveStatusPengerjaan, deriveStatusPembayaran } from "../data/penjualanContractData";
import { DocumentPreviewModal } from "./DocumentPreviewModal";
import { downloadDataUrl } from "../utils/documentSvgGenerator";
import { processDocumentUpload, formatFileSize } from "../utils/fileCompressor";
import { ActionInlineError } from "./ui/ActionInlineError";
import { useActionFeedback } from "../hooks/useActionFeedback";
import { ActionApiError } from "../utils/actionErrorClassifier";
import { useNavigationGuard } from "../context/NavigationGuardContext";
import { toast } from "sonner";
import { cn } from "./ui/utils";
import { calculateInvoiceProfitMetrics } from "../../domain/finance/types";
import { resolveCanonicalInvoiceProfitAndHold } from "../../domain/finance/canonicalProfitEngine";
import {
  extractActivePendingPaymentRecords,
  resolvePendingPaymentAmount,
} from "../../domain/finance/paymentMethodCanonical";
import {
  cleanPaymentDisplayToken,
  extractCanonicalBankDisplayName,
  formatPaymentMethodDisplayLabel,
  isCashPaymentString,
} from "../../domain/finance/paymentMethodCanonical";

interface FieldDef {
  key: string;
  label: string;
}

interface FinanceDetailPageProps {
  subTabTitle: string;
  item: any;
  columns?: FieldDef[];
  onBack: () => void;
  onEdit?: () => void;
  autoOpenVerifyInitialPayment?: boolean;
}

export function FinanceDetailPage({
  subTabTitle,
  item,
  columns,
  onBack,
  onEdit,
  autoOpenVerifyInitialPayment = false,
}: FinanceDetailPageProps) {
  const navigate = useNavigate();
  const { setCustomHeader } = useNavigationGuard();
  const { verifyPaymentAsync } = useOrderStore();
  useFinanceStore();
  const { canManageModule } = usePermissionStore();
  const actionFeedback = useActionFeedback();

  // Canonical order resolution (checks orderNo, "Nomor Order", "No Order", or ID prefixed with "ord:")
  const orderNo = item
    ? item.orderNo ||
      item["Nomor Order"] ||
      item["No Order"] ||
      item.order_no ||
      (typeof item.id === "string" && item.id.startsWith("ord:")
        ? item.id.slice(4)
        : typeof item.id === "string" && item.id.toUpperCase().startsWith("ORD-")
        ? item.id
        : null)
    : null;

  const canonicalOrder = orderNo ? orderRepository.getByOrderNo(orderNo) : null;
  const canonicalInvoice = orderNo ? financeRepository.getInvoiceByOrderNo?.(orderNo) : null;
  const isProjectedOrder = Boolean(canonicalOrder);
  const hasLiveCanonical = Boolean(canonicalInvoice || canonicalOrder);

  // Top-level Hooks (Unconditionally called on every render)
  const [previewDoc, setPreviewDoc] = useState<{
    name: string;
    title: string;
    rawUrl?: string;
    fileType?: string;
    documentId?: string;
  } | null>(null);

  const [serverDocs, setServerDocs] = useState<any[]>([]);
  const [isVerifyModalOpen, setIsVerifyModalOpen] = useState(false);
  const [verifyAmountInput, setVerifyAmountInput] = useState("");
  const [verifyNoteInput, setVerifyNoteInput] = useState("");
  const [verifyProof, setVerifyProof] = useState<PaymentProof | null>(null);
  const [isUploadingVerifyProof, setIsUploadingVerifyProof] = useState(false);
  const [isVerifyingInitialPayment, setIsVerifyingInitialPayment] = useState(false);
  const [verifyIdempotencyKey, setVerifyIdempotencyKey] = useState("");
  const verifyingInitialRef = useRef(false);
  const didAutoOpenVerifyRef = useRef(false);

  useEffect(() => {
    if (!orderNo) return;
    let isMounted = true;
    documentRepository
      .getDocumentsByOrder(orderNo)
      .then((docs) => {
        if (isMounted && Array.isArray(docs)) {
          setServerDocs(docs);
        }
      })
      .catch((err) => {
        console.warn("[FinanceDetailPage] Could not fetch server documents:", err);
      });
    return () => {
      isMounted = false;
    };
  }, [orderNo]);

  // Derive Canonical Service Name & Header metadata safely for the header effect
  const rawService = item
    ? item["Jenis Pengurusan"] ||
      canonicalOrder?.layanan ||
      item.layanan ||
      (subTabTitle && subTabTitle.replace(/^Data Penjualan\s*[-–—]\s*/i, "")) ||
      "Perpanjangan 1 Tahun"
    : "";

  const serviceName = rawService.trim();
  const customerName = item ? item["Nama Customer"] || canonicalOrder?.customer || item.customer || "-" : "-";
  const platNo = item ? item["Plat No"] || canonicalOrder?.nopol || item.nopol || "-" : "-";

  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  const handleHeaderBack = useCallback(() => {
    onBackRef.current();
  }, []);

  const prevHeaderKeyRef = useRef<string>("");

  // Register Header Tunggal Terpadu (Unified App Shell Header)
  useEffect(() => {
    if (!item) {
      prevHeaderKeyRef.current = "";
      return;
    }
    const headerTitle = `Detail Data Penjualan - ${serviceName}`;
    const headerSubtitle = `${orderNo || "-"} • ${customerName} • ${platNo}`;
    const key = `${headerTitle}:::${headerSubtitle}`;
    if (prevHeaderKeyRef.current !== key) {
      prevHeaderKeyRef.current = key;
      setCustomHeader({
        title: headerTitle,
        subtitle: headerSubtitle,
        showBackButton: true,
        onBack: handleHeaderBack,
        hideBreadcrumbs: true,
      });
    }
  }, [item, serviceName, orderNo, customerName, platNo, handleHeaderBack, setCustomHeader]);

  useEffect(() => {
    return () => {
      prevHeaderKeyRef.current = "";
      setCustomHeader(null);
    };
  }, [setCustomHeader]);

  const sessionRole = permissionStore.getSessionRole() || "";
  const canVerifyInitialPayment =
    ["administrator", "admin", "finance"].includes(normalizeRole(sessionRole)) &&
    canManageModule(sessionRole, "finance-tagihan");

  const handleOpenVerifyModalRef = useRef<() => void>(() => {});
  useEffect(() => {
    if (autoOpenVerifyInitialPayment && !didAutoOpenVerifyRef.current && item && orderNo && canVerifyInitialPayment) {
      didAutoOpenVerifyRef.current = true;
      handleOpenVerifyModalRef.current();
    }
  }, [autoOpenVerifyInitialPayment, item, orderNo, canVerifyInitialPayment]);

  if (!item) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-muted-foreground text-sm">Data transaksi tidak ditemukan</p>
        <Button variant="outline" size="sm" onClick={onBack}>
          <ArrowLeft className="w-4 h-4 mr-1.5" />
          Kembali
        </Button>
      </div>
    );
  }

  const isMutasiService =
    serviceName.toLowerCase().includes("mutasi") ||
    (subTabTitle && subTabTitle.toLowerCase().includes("mutasi"));

  // Customer & Vehicle attributes
  const customerPhone = item["Nomor HP"] || item["No HP"] || canonicalOrder?.nomorHP || item.phone || "-";
  const namaPemilik = item["Nama Pemilik (STNK/BPKB)"] || canonicalOrder?.namaPemilik || item.namaPemilik || customerName;
  const r4r2 = item["R4 / R2"] || canonicalOrder?.jenisKendaraan || (canonicalOrder as any)?.r4_r2 || item.r4_r2 || "R4";
  const statusKepemilikan = item["Status Kepemilikan"] || canonicalOrder?.kepemilikanKendaraan || (canonicalOrder as any)?.statusKepemilikan || "Pribadi";
  const tanggalMasukBerkas = item["Tanggal Masuk Berkas"] || item.tanggalMasukBerkas || (canonicalOrder as any)?.tanggalOrder || canonicalOrder?.createdAt || item.tanggal || item["Tanggal"] || "-";

  // 9-Part Structured Address Attributes
  const pickup = canonicalOrder?.alamatPenjemputan;
  const detailAlamat = (item["Detail Alamat"] || item.detailAlamat || pickup?.detail || "").trim();
  const nomorRumah = (item["Nomor Rumah"] || item.nomorRumah || pickup?.nomor || "").trim();
  const rtRw = (item["RT/RW"] || item.rtRw || pickup?.rtRw || "").trim();
  const kelurahan = (item["Kelurahan/Desa"] || item.kelurahan || pickup?.kelurahan || "").trim();
  const kecamatan = (item["Kecamatan"] || item.kecamatan || pickup?.kecamatan || "").trim();
  const kota = (item["Kota/Kabupaten"] || item.kota || pickup?.kota || "").trim();
  const provinsi = (item["Provinsi"] || item.provinsi || (pickup as any)?.provinsi || "").trim();
  const patokan = (item["Patokan"] || item.patokan || pickup?.landmark || "").trim();
  const linkLokasi = (item["Link Lokasi"] || item.linkLokasi || pickup?.mapsUrl || "").trim();
  const compiledAlamat =
    item["Alamat"] ||
    item.alamat ||
    (canonicalOrder as any)?.alamat ||
    [
      detailAlamat,
      nomorRumah ? `No. ${nomorRumah}` : "",
      rtRw ? `RT/RW ${rtRw}` : "",
      kelurahan ? `Kel. ${kelurahan}` : "",
      kecamatan ? `Kec. ${kecamatan}` : "",
      kota,
      provinsi,
    ]
      .filter(Boolean)
      .join(", ");

  // Samsat Office Locations
  const samsatAsal =
    item["Samsat Asal"] ||
    item["Samsat"] ||
    canonicalOrder?.wilayahSamsatAsal ||
    "-";

  const samsatTujuan =
    item["Samsat Tujuan"] ||
    canonicalOrder?.wilayahSamsatTujuan ||
    (isMutasiService ? "-" : "- (Bukan Layanan Mutasi)");

  // Statuses & Documents
  const statusPengerjaan =
    item["Status Pengerjaan"] ||
    (canonicalOrder ? deriveStatusPengerjaan(canonicalOrder) : "Dalam Proses");

  const dokumenBPKB = item["Dokumen BPKB"] || item["BPKB"] || "Ada";
  const nomorTTB = item["Nomor TTB BPKB"] || item["TTB BPKB"] || "-";
  const tandaTerima = item["Tanda Terima"] || item["Nomor Tanda Terima"] || "-";
  const catatan = item["Keterangan"] || canonicalOrder?.catatanOrder || "-";

  // Financial Attributes (Supports canonical camelCase, snake_case, and localized label aliases)
  const biayaSamsat = Number(
    item["Biaya Pokok Samsat"] ??
      item.biayaPokokSamsat ??
      (canonicalOrder as any)?.finalBiayaSamsat ??
      item.biayaSamsat ??
      item.biaya_samsat ??
      (canonicalOrder as any)?.biayaSamsat ??
      canonicalOrder?.pkb ??
      0
  );

  const biayaJasa = Number(
    item["Biaya Jasa"] ??
      (canonicalOrder as any)?.finalBiayaJasa ??
      canonicalOrder?.biayaJasa ??
      (canonicalOrder?.payment as any)?.biayaJasa ??
      item.biayaJasa ??
      item.biaya_jasa ??
      0
  );

  const biayaAntarJemput = Number(
    item["Biaya Antar Jemput"] ??
      (canonicalOrder as any)?.finalBiayaAntarJemput ??
      canonicalOrder?.biayaAntarJemput ??
      (canonicalOrder?.payment as any)?.biayaAntarJemput ??
      item.biayaAntarJemput ??
      item.biaya_antar_jemput ??
      0
  );

  const biayaLainnya = Number(
    item["Biaya Lainnya"] ??
      (canonicalOrder as any)?.finalBiayaLainnya ??
      (canonicalOrder as any)?.biayaLainnya ??
      (canonicalOrder?.payment as any)?.biayaLainnya ??
      item.biayaLainnya ??
      item.biaya_lainnya ??
      0
  );

  const totalTagihan = Number(
    item["Total Tagihan Konsumen"] ??
      item.totalTagihan ??
      item.total_tagihan ??
      canonicalOrder?.payment?.totalBiaya ??
      item.totalBiaya ??
      item.nominal ??
      item["Total Tagihan"] ??
      (item.biayaSamsat !== undefined && (item.profit !== undefined || item.uangMasuk !== undefined) && item.totalTagihan === undefined
        ? Number(item.uangMasuk || 0)
        : (biayaSamsat + biayaJasa + biayaAntarJemput + biayaLainnya))
  );

  const verifiedOrderRecordsPaid = Array.isArray(canonicalOrder?.payment?.paymentRecords)
    ? canonicalOrder.payment.paymentRecords
        .filter(
          (pr: any) =>
            !pr.isVoid &&
            !pr.is_void &&
            String(pr.statusVerifikasi || pr.status_verifikasi || "").trim().toUpperCase() === "TERVERIFIKASI"
        )
        .reduce((sum: number, pr: any) => sum + (Number(pr.nominal) || 0), 0)
    : 0;
  const fallbackOrderVerifiedPaid =
    canonicalOrder?.payment?.isPaymentVerified === false
      ? verifiedOrderRecordsPaid
      : canonicalOrder?.payment?.dibayar;

  const uangMasuk = Number(
    hasLiveCanonical
      ? canonicalInvoice?.uangMasuk ??
          canonicalInvoice?.terbayar ??
          canonicalInvoice?.dibayar ??
          fallbackOrderVerifiedPaid ??
          (canonicalOrder?.payment as any)?.sudahBayar ??
          item["Uang Masuk dari Konsumen"] ??
          item.uangMasuk ??
          item.dibayar ??
          item.terbayar ??
          0
      : item["Uang Masuk dari Konsumen"] ??
          item.uangMasuk ??
          item.dibayar ??
          item.terbayar ??
          (item["Status Pembayaran"] === "Lunas" || item.status === "Lunas" ? totalTagihan : 0)
  );

  // Separate pending verification amount & metadata (must NEVER be mixed into confirmed Uang Masuk or Profit)
  const hasCanonicalInvoice = Boolean(canonicalInvoice);
  const pendingOrderRecords = extractActivePendingPaymentRecords(canonicalOrder?.payment);
  const hasLivePendingCancelled = Boolean(
    (canonicalOrder as any)?.isCancelled ||
      canonicalOrder?.currentStageName === "Dibatalkan" ||
      canonicalInvoice?.billingStatus === "CANCELLED" ||
      canonicalInvoice?.status === "CANCELLED" ||
      (canonicalInvoice as any)?.isCancelled
  );
  const computedPendingAmount = resolvePendingPaymentAmount({
    payment: canonicalOrder?.payment,
    invoice: hasCanonicalInvoice
      ? canonicalInvoice
      : (item.pendingPaid !== undefined ? { pendingPaid: item.pendingPaid } : undefined),
    verifiedPaid: uangMasuk,
    isCancelled: hasLivePendingCancelled,
  });
  const pendingPaymentAmount = Math.max(
    0,
    Number(
      hasLiveCanonical
        ? computedPendingAmount
        : item.pendingPaymentAmount ?? computedPendingAmount
    ) || 0
  );
  const latestPendingRec = pendingOrderRecords.length > 0 ? pendingOrderRecords[pendingOrderRecords.length - 1] : undefined;
  const pendingInvMeta = canonicalInvoice?.pendingPaymentMeta;
  const targetPendingPaymentId: string | undefined =
    pendingInvMeta?.paymentId ||
    latestPendingRec?.payment_id ||
    latestPendingRec?.paymentId ||
    latestPendingRec?.id ||
    item.pendingPaymentId ||
    undefined;
  const existingPendingProof: PaymentProof | undefined =
    latestPendingRec?.buktiPembayaran ||
    (latestPendingRec as any)?.buktiBayar ||
    (latestPendingRec?.documentId
      ? {
          documentId: latestPendingRec.documentId,
          fileName: "Bukti Pembayaran Terlampir",
          fileType: "image",
          fileUrl: documentRepository.getPreviewUrl(latestPendingRec.documentId),
        }
      : undefined) ||
    (canonicalOrder?.payment?.buktiPembayaran?.fileUrl || canonicalOrder?.payment?.buktiPembayaran?.fileName
      ? canonicalOrder.payment.buktiPembayaran
      : undefined);

  const pendingPaymentDate =
    pendingPaymentAmount > 0
      ? hasLiveCanonical
        ? formatDateDDMMYYYY(pendingInvMeta?.tanggal || latestPendingRec?.tanggal || item.pendingPaymentDate)
        : item.pendingPaymentDate && item.pendingPaymentDate !== "-"
        ? item.pendingPaymentDate
        : formatDateDDMMYYYY(pendingInvMeta?.tanggal || latestPendingRec?.tanggal)
      : "-";
  const rawPendingMethod =
    pendingPaymentAmount > 0
      ? hasLiveCanonical
        ? pendingInvMeta?.metodePembayaran || latestPendingRec?.metodePembayaran || canonicalOrder?.payment?.metodePembayaran || item.pendingPaymentMethod || ""
        : item.pendingPaymentMethod && item.pendingPaymentMethod !== "-"
        ? item.pendingPaymentMethod
        : pendingInvMeta?.metodePembayaran || latestPendingRec?.metodePembayaran || canonicalOrder?.payment?.metodePembayaran || ""
      : "";
  const rawPendingBank =
    pendingPaymentAmount > 0
      ? hasLiveCanonical
        ? pendingInvMeta?.namaBank || latestPendingRec?.namaBank || (canonicalOrder?.payment as any)?.namaBank || item.pendingPaymentBank || ""
        : item.pendingPaymentBank && item.pendingPaymentBank !== "-"
        ? item.pendingPaymentBank
        : pendingInvMeta?.namaBank || latestPendingRec?.namaBank || (canonicalOrder?.payment as any)?.namaBank || ""
      : "";
  const pendingPaymentMethod =
    pendingPaymentAmount > 0
      ? formatPaymentMethodDisplayLabel({ metode: rawPendingMethod, namaBank: rawPendingBank })
      : "-";
  const pendingPaymentBank =
    pendingPaymentAmount > 0
      ? (isCashPaymentString(pendingPaymentMethod)
          ? "-"
          : extractCanonicalBankDisplayName(rawPendingBank || rawPendingMethod) ||
            cleanPaymentDisplayToken(rawPendingBank) ||
            "-")
      : "-";

  const partnerCashback = Number(
    item.cashback ??
      item.cashback_nominal ??
      item["Komisi Rekanan"] ??
      (canonicalOrder as any)?.cashback ??
      (canonicalOrder as any)?.cashback_mitra ??
      0
  );

  const canUseOrderPaymentBalance = Boolean(
    canonicalOrder?.payment && canonicalOrder.payment.isPaymentVerified !== false
  );
  const overpayment = Number(
    canonicalInvoice
      ? canonicalInvoice.overpayment ??
          (canUseOrderPaymentBalance ? canonicalOrder?.payment?.overpayment : undefined) ??
          Math.max(0, uangMasuk - totalTagihan)
      : canonicalOrder
      ? (canUseOrderPaymentBalance ? canonicalOrder.payment?.overpayment : undefined) ??
          Math.max(0, uangMasuk - totalTagihan)
      : item.overpayment ??
          item.kelebihanBayar ??
          item["Kelebihan Bayar"] ??
          Math.max(0, uangMasuk - totalTagihan)
  );

  const sisaTagihan = Number(
    canonicalInvoice
      ? canonicalInvoice.sisa ??
          (canUseOrderPaymentBalance ? canonicalOrder?.payment?.kurang : undefined) ??
          Math.max(0, totalTagihan - uangMasuk)
      : canonicalOrder
      ? (canUseOrderPaymentBalance ? canonicalOrder.payment?.kurang : undefined) ??
          Math.max(0, totalTagihan - uangMasuk)
      : item["Sisa Tagihan"] ??
          item.sisa ??
          item.sisaTagihan ??
          Math.max(0, totalTagihan - uangMasuk)
  );

  const isExplicitZero = Boolean(
    item.isExplicitZero ||
    item.is_explicit_zero ||
    item.isZeroCostPromotion ||
    item.costClassification === "EXPLICIT_ZERO" ||
    (canonicalOrder as any)?.isExplicitZero
  );

  const profitMetrics = calculateInvoiceProfitMetrics({
    dibayar: uangMasuk,
    totalTagihan,
    biayaSamsat,
    biayaAntarJemput,
    biayaLainnya,
    cashback: partnerCashback,
    isExplicitZero,
  });

  const isCancelledTransaction = Boolean(
    (canonicalOrder as any)?.isCancelled ||
      canonicalOrder?.currentStageName === "Dibatalkan" ||
      String(item["Status Pengerjaan"] || "").toLowerCase() === "dibatalkan" ||
      String(item["Status Pembayaran"] || item.status || "").toLowerCase() === "dibatalkan"
  );

  const canonicalBackendProfit = hasLiveCanonical
    ? typeof canonicalInvoice?.profit === "number" && Number.isFinite(canonicalInvoice.profit)
      ? canonicalInvoice.profit
      : typeof item["Profit"] === "number" && Number.isFinite(item["Profit"])
      ? item["Profit"]
      : typeof item.profit === "number" && Number.isFinite(item.profit)
      ? item.profit
      : undefined
    : typeof item["Profit"] === "number" && Number.isFinite(item["Profit"])
    ? item["Profit"]
    : typeof canonicalInvoice?.profit === "number" && Number.isFinite(canonicalInvoice.profit)
    ? canonicalInvoice.profit
    : typeof item.profit === "number" && Number.isFinite(item.profit)
    ? item.profit
    : undefined;

  const isExplicitOperatingDeficit =
    !isCancelledTransaction &&
    ((typeof canonicalBackendProfit === "number" && canonicalBackendProfit < 0) ||
      Boolean(item.isGrossDeficit) ||
      Boolean(item.isNetDeficit) ||
      (totalTagihan > 0 && biayaSamsat > totalTagihan && uangMasuk > 0));

  let profit = 0;
  let isDeficit = false;

  if (isCancelledTransaction) {
    profit = 0;
    isDeficit = false;
  } else if (isExplicitOperatingDeficit) {
    isDeficit = true;
    profit =
      typeof canonicalBackendProfit === "number" && canonicalBackendProfit < 0
        ? canonicalBackendProfit
        : profitMetrics.netTransactionMargin < 0
        ? profitMetrics.netTransactionMargin
        : profitMetrics.grossServiceMargin;
  } else if (uangMasuk <= 0) {
    // Zero recognized revenue MUST NOT produce false negative full-COGS profit
    profit = 0;
    isDeficit = false;
  } else if (totalTagihan > 0 && uangMasuk < totalTagihan) {
    // Partial verified payment: honor canonical backend profit or shared proportional COGS matching
    const partialEval = resolveCanonicalInvoiceProfitAndHold({
      totalTagihan,
      verifiedPaid: uangMasuk,
      biayaSamsat,
      biayaLainnya,
      isExplicitZero: Boolean(canonicalInvoice?.isExplicitZero || item?.isExplicitZero),
    });
    profit =
      canonicalBackendProfit !== undefined && canonicalBackendProfit >= 0
        ? canonicalBackendProfit
        : partialEval.grossProfit;
    isDeficit = profit < 0;
  } else {
    isDeficit = profitMetrics.isNetDeficit || profitMetrics.isGrossDeficit;
    if (isDeficit) {
      profit =
        profitMetrics.netTransactionMargin < 0
          ? profitMetrics.netTransactionMargin
          : profitMetrics.grossServiceMargin;
    } else if (canonicalBackendProfit !== undefined) {
      profit = canonicalBackendProfit;
    } else {
      profit = profitMetrics.netTransactionMargin !== 0 ? profitMetrics.netTransactionMargin : 0;
    }
  }
  const cashback = partnerCashback;

  const statusPembayaran = hasLiveCanonical
    ? canonicalOrder
      ? deriveStatusPembayaran(canonicalInvoice || null, canonicalOrder)
      : sisaTagihan === 0 && (totalTagihan > 0 || isExplicitZero)
      ? "Lunas"
      : uangMasuk > 0
      ? "Kurang Bayar"
      : "Belum Bayar"
    : item["Status Pembayaran"] ||
      item.status ||
      item.statusPembayaran ||
      (sisaTagihan === 0 && (totalTagihan > 0 || isExplicitZero)
        ? "Lunas"
        : uangMasuk > 0
        ? "Kurang Bayar"
        : "Belum Bayar");

  const skemaPembayaran = item["Skema Pembayaran"] || item.skemaBayar || canonicalOrder?.payment?.tipePembayaran || "Bayar di Awal";
  const noInvoice = item["No Invoice"] || item.noInvoice || (orderNo ? orderNo.replace(/^ORD-/, "INV-") : "-");

  // Confirmed payment channel & receipt date: ONLY shown as confirmed when uangMasuk > 0
  const hasVerifiedCashInflow = uangMasuk > 0;
  const rawVerifiedDate = hasLiveCanonical
    ? (canonicalInvoice as any)?.tanggalUangMasuk ||
      canonicalInvoice?.tanggalBayar ||
      canonicalOrder?.payment?.paymentVerifiedAt ||
      canonicalOrder?.payment?.tanggalBayar ||
      (item["Tanggal Uang Masuk"] && item["Tanggal Uang Masuk"] !== "-" ? item["Tanggal Uang Masuk"] : "") ||
      ""
    : (item["Tanggal Uang Masuk"] && item["Tanggal Uang Masuk"] !== "-" ? item["Tanggal Uang Masuk"] : "") ||
      (item["Tanggal Masuk"] && item["Tanggal Masuk"] !== "-" ? item["Tanggal Masuk"] : "") ||
      item.tanggalMasuk ||
      item.tanggalBayar ||
      "";
  const tglUangMasuk = hasVerifiedCashInflow
    ? (rawVerifiedDate ? formatDateDDMMYYYY(rawVerifiedDate) : formatDateDDMMYYYY(tanggalMasukBerkas))
    : "-";
  const rawMetodeBayarMasuk = hasVerifiedCashInflow
    ? (hasLiveCanonical
        ? (canonicalOrder as any)?.metodePembayaranMasuk || canonicalInvoice?.metodePembayaran || canonicalOrder?.payment?.metodePembayaran || item["Metode Pembayaran Masuk"]
        : item["Metode Pembayaran Masuk"] || item.metodePembayaranMasuk || item.metodeBayarMasuk) || ""
    : "";
  const rawBankMasuk = hasVerifiedCashInflow
    ? (hasLiveCanonical
        ? (canonicalOrder as any)?.bankUangMasuk || canonicalInvoice?.bank || canonicalOrder?.payment?.namaBank || item["Bank Uang Masuk"]
        : item["Bank Uang Masuk"] || item.bankUangMasuk || item.bankMasuk || item.namaBank) || ""
    : "";
  const rawSnapshotMasuk =
    (canonicalOrder as any)?.paymentMethodSnapshot ||
    (canonicalOrder?.payment as any)?.paymentMethodSnapshot ||
    item.paymentMethodSnapshot;
  let parsedSnapshotMasuk: any = null;
  if (rawSnapshotMasuk) {
    try {
      parsedSnapshotMasuk =
        typeof rawSnapshotMasuk === "string" ? JSON.parse(rawSnapshotMasuk) : rawSnapshotMasuk;
    } catch {
      parsedSnapshotMasuk = null;
    }
  }
  const metodeBayarMasuk = hasVerifiedCashInflow
    ? formatPaymentMethodDisplayLabel({
        snapshot: rawSnapshotMasuk,
        metode: rawMetodeBayarMasuk,
        namaBank: rawBankMasuk,
      })
    : "-";
  const bankMasuk = hasVerifiedCashInflow
    ? isCashPaymentString(metodeBayarMasuk)
      ? "-"
      : extractCanonicalBankDisplayName(
          parsedSnapshotMasuk?.bank || rawBankMasuk || rawMetodeBayarMasuk
        ) ||
        cleanPaymentDisplayToken(parsedSnapshotMasuk?.bank || rawBankMasuk) ||
        "-"
    : "-";
  const namaRekMasuk = hasVerifiedCashInflow
    ? ((hasLiveCanonical
        ? (canonicalOrder as any)?.namaRekeningMasuk || canonicalOrder?.payment?.namaRekening || item["Nama Rekening Masuk"]
        : item["Nama Rekening Masuk"] || item["Nama Pemilik Rekening Masuk"] || item.namaRekeningMasuk) || "-")
    : "-";
  const noRekMasuk = hasVerifiedCashInflow
    ? ((hasLiveCanonical
        ? (canonicalOrder as any)?.noRekeningMasuk || (canonicalOrder as any)?.noRekeningPengirim || canonicalOrder?.payment?.noRekening || item["Nomor Rekening Masuk"]
        : item["Nomor Rekening Masuk"] || item["Nomor Rekening Pengirim"] || item.noRekeningMasuk || item.noRekeningPengirim) || "-")
    : "-";

  const handleOpenVerifyModal = () => {
    if (!orderNo || !canVerifyInitialPayment || isCancelledTransaction || pendingPaymentAmount <= 0) return;
    actionFeedback.clearByPrefix("finance-detail-verify-");
    setVerifyAmountInput(String(pendingPaymentAmount));
    setVerifyNoteInput("");
    setVerifyProof(existingPendingProof || null);
    const freshKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `fin-verif-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    setVerifyIdempotencyKey(freshKey);
    setIsVerifyModalOpen(true);
  };
  handleOpenVerifyModalRef.current = handleOpenVerifyModal;

  const handleUploadVerifyProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !orderNo) return;

    actionFeedback.clearError("finance-detail-verify-proof");
    actionFeedback.clearError("finance-detail-verify-submit");
    setIsUploadingVerifyProof(true);
    try {
      const processed = await processDocumentUpload(file);
      const uploaded = await documentRepository.uploadDocument(processed.file, {
        orderNo,
        documentType: "BUKTI_PEMBAYARAN",
      });
      const proof: PaymentProof = {
        fileName: processed.fileName,
        fileType: processed.fileType,
        fileUrl: uploaded.fileUrl,
        uploadedAt: new Date().toISOString(),
        fileSize: formatFileSize(processed.fileSize),
        documentId: uploaded.id,
      };
      setVerifyProof(proof);
      toast.success(`Bukti pembayaran ${processed.fileName} berhasil diunggah.`);
    } catch (err: any) {
      actionFeedback.setError("finance-detail-verify-proof", err, {
        actionLabel: "mengunggah bukti pembayaran",
      });
      toast.error(err?.message || "Gagal mengunggah bukti pembayaran.");
    } finally {
      setIsUploadingVerifyProof(false);
    }
  };

  const handleConfirmVerifyInitialPayment = async () => {
    if (!orderNo || verifyingInitialRef.current || isVerifyingInitialPayment || isUploadingVerifyProof) return;
    actionFeedback.clearError("finance-detail-verify-submit");

    const cleanStr = verifyAmountInput.replace(/[^0-9]/g, "");
    if (!cleanStr || isNaN(Number(cleanStr))) {
      const err = new ActionApiError(422, "VALIDATION_ERROR", "Nominal pembayaran terkonfirmasi harus berupa angka valid.");
      actionFeedback.setError("finance-detail-verify-submit", err);
      toast.error(err.message);
      return;
    }

    const confirmedNominal = Number(cleanStr);
    if (!Number.isSafeInteger(confirmedNominal) || confirmedNominal < 0) {
      const err = new ActionApiError(422, "VALIDATION_ERROR", "Nominal pembayaran tidak boleh bernilai negatif.");
      actionFeedback.setError("finance-detail-verify-submit", err);
      toast.error(err.message);
      return;
    }

    const effectiveProof = verifyProof || existingPendingProof;
    if (
      confirmedNominal > 0 &&
      !effectiveProof?.fileUrl &&
      !effectiveProof?.fileName &&
      !effectiveProof?.documentId
    ) {
      const err = new ActionApiError(
        400,
        "PAYMENT_PROOF_REQUIRED",
        "Bukti pembayaran (transfer / struk kas loket) wajib diunggah sebelum pembayaran diverifikasi."
      );
      actionFeedback.setError("finance-detail-verify-submit", err);
      toast.error(err.message);
      return;
    }

    let verifierName = "Finance";
    try {
      const rawUser = typeof window !== "undefined" ? window.localStorage.getItem("auth_user") : null;
      if (rawUser) {
        verifierName = JSON.parse(rawUser)?.nama || "Finance";
      }
    } catch {}

    verifyingInitialRef.current = true;
    setIsVerifyingInitialPayment(true);
    const result = await actionFeedback.runAction(
      "finance-detail-verify-submit",
      async () => {
        const verifiedOrder = await verifyPaymentAsync(
          orderNo,
          verifierName,
          confirmedNominal,
          verifyNoteInput.trim() || undefined,
          effectiveProof,
          {
            paymentId: targetPendingPaymentId,
            idempotencyKey: verifyIdempotencyKey || undefined,
          }
        );

        try {
          const docs = await documentRepository.getDocumentsByOrder(orderNo);
          if (Array.isArray(docs)) {
            setServerDocs(docs);
          }
        } catch {}

        setIsVerifyModalOpen(false);
        setVerifyNoteInput("");
        setVerifyProof(null);
        setVerifyIdempotencyKey("");
        actionFeedback.clearByPrefix("finance-detail-verify-");
        toast.success(
          `Pembayaran order ${orderNo} berhasil diverifikasi: ${formatRupiah(confirmedNominal)} (${verifiedOrder?.payment?.statusPembayaran || "Terverifikasi"})`
        );
      },
      {
        entityLabel: `pembayaran order ${orderNo}`,
        actionLabel: "memverifikasi pembayaran awal",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
    verifyingInitialRef.current = false;
    setIsVerifyingInitialPayment(false);
    return result.ok;
  };

  const tglUangKeluar = item["Tanggal Uang Keluar"] || item["Tanggal Keluar"] || item.tanggalKeluar || tanggalMasukBerkas;
  const rawMetodeBayarKeluar = item["Metode Pembayaran Keluar"] || item.metodePembayaranKeluar || item.metodeBayarKeluar || (canonicalOrder as any)?.metodePembayaranKeluar || "";
  const rawBankKeluar = item["Bank Uang Keluar"] || item.bankUangKeluar || item.bankKeluar || (canonicalOrder as any)?.bankUangKeluar || "";
  const metodeBayarKeluar = formatPaymentMethodDisplayLabel({
    metode: rawMetodeBayarKeluar,
    namaBank: rawBankKeluar,
  });
  const bankKeluar = isCashPaymentString(metodeBayarKeluar)
    ? "-"
    : extractCanonicalBankDisplayName(rawBankKeluar || rawMetodeBayarKeluar) ||
      cleanPaymentDisplayToken(rawBankKeluar) ||
      "-";
  const namaRekKeluar = item["Nama Rekening Keluar"] || item["Nama Pemilik Rekening Keluar"] || item["Nama Rekening/Penerima"] || item["Nama Penerima"] || item.namaPenerimaKeluar || item.namaPenerima || (canonicalOrder as any)?.namaPenerimaKeluar || (canonicalOrder as any)?.namaPemilikRekeningKeluar || "-";
  const noRekKeluar = item["Nomor Rekening Keluar"] || item["Nomor Rekening Penerima"] || item.noRekeningPenerima || (canonicalOrder as any)?.noRekeningPenerima || "-";


  // Download helper for attached files
  const handleDownloadFile = (url?: string, filename?: string) => {
    if (!url) {
      toast.error("Tautan berkas tidak tersedia");
      return;
    }
    const cleanName = filename || "dokumen";
    if (url.startsWith("data:")) {
      downloadDataUrl(url, cleanName);
      toast.success(`Mengunduh ${cleanName}`);
    } else {
      const a = document.createElement("a");
      a.href = url;
      a.download = cleanName;
      a.target = "_blank";
      a.rel = "noreferrer";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  // Build Inbound Documents (Dokumen Masuk dari Klien)
  const itemAwalDocs: any[] = Array.isArray(item.dokumenAwal) ? item.dokumenAwal : [];
  const clientDocs = canonicalOrder?.clientDocuments || {};
  const standardBeforeSlots = [
    { key: "stnk", label: "STNK Asli", item: clientDocs.stnk || clientDocs.STNK },
    { key: "bpkb", label: "BPKB Asli", item: clientDocs.bpkb || clientDocs.BPKB },
    { key: "ktp", label: "KTP Pemilik", item: clientDocs.ktp || clientDocs.KTP },
    { key: "skkp", label: "SKKP / Notice Pajak Asal", item: clientDocs.skkp || clientDocs.SKKP },
    { key: "kuasa", label: "Surat Kuasa Bermaterai", item: clientDocs.lainnya || clientDocs.LAINNYA },
  ];

  const canonicalBeforeDocs = [
    ...(canonicalOrder?.rekapDocuments?.filter(
      (d: any) =>
        d.phase === "BEFORE" ||
        d.phase === "INBOUND" ||
        (!d.phase && d.category !== "Dokumen Hasil")
    ) || []),
    ...((canonicalOrder as any)?.uploadedDocs?.filter(
      (d: any) =>
        d.phase === "BEFORE" ||
        d.phase === "INBOUND" ||
        (!d.phase && d.category !== "Dokumen Hasil")
    ) || []),
  ];

  const inboundList: Array<{
    id: string;
    label: string;
    name: string;
    fileUrl?: string;
    fileType?: string;
    formattedSize?: string;
    documentId?: string;
    isAvailable: boolean;
  }> = [];

  // 1. Add uploaded docs from item.dokumenAwal
  itemAwalDocs.forEach((doc, idx) => {
    const rawUrl = doc.fileUrl || doc.downloadUrl || (doc.id ? documentRepository.getPreviewUrl(doc.id) : undefined);
    inboundList.push({
      id: doc.id || `awal-${idx}`,
      label: doc.name || doc.label || `Dokumen Masuk #${idx + 1}`,
      name: doc.name || doc.label || `Dokumen Masuk #${idx + 1}`,
      fileUrl: rawUrl,
      fileType: doc.mimeType?.includes("pdf") ? "PDF" : "IMAGE",
      formattedSize: doc.formattedSize,
      documentId: doc.id,
      isAvailable: Boolean(rawUrl),
    });
  });

  // 2. Add canonical before docs (rekapDocuments phase BEFORE/INBOUND)
  canonicalBeforeDocs.forEach((doc: any, idx: number) => {
    const docName = doc.name || doc.label || doc.documentType || `Dokumen Masuk #${idx + 1}`;
    const alreadyExists = inboundList.some(
      (d) => d.name.toLowerCase() === docName.toLowerCase() || (doc.id && d.id === doc.id)
    );
    if (!alreadyExists) {
      const rawUrl = doc.fileUrl || (doc.id ? documentRepository.getPreviewUrl(doc.id) : undefined);
      inboundList.push({
        id: doc.id || `can-before-${idx}`,
        label: docName,
        name: doc.fileName || docName,
        fileUrl: rawUrl,
        fileType: (doc.fileType || (docName.toLowerCase().endsWith(".pdf") ? "PDF" : "IMAGE")).toUpperCase(),
        documentId: doc.id && /^doc-\d+-/i.test(String(doc.id)) ? undefined : (doc.documentId || doc.id),
        isAvailable: Boolean(rawUrl),
      });
    }
  });

  // 3. Add canonical clientDocs slots if real file is present
  standardBeforeSlots.forEach((slot) => {
    const hasDigital = Boolean(
      slot.item?.fileUrl &&
        slot.item?.name &&
        !slot.item.name.toLowerCase().includes("belum")
    );
    const alreadyExists = inboundList.some(
      (d) =>
        d.name.toLowerCase().includes(slot.key) ||
        d.label.toLowerCase().includes(slot.key)
    );
    if (!alreadyExists && hasDigital) {
      inboundList.push({
        id: slot.item?.documentId || slot.key,
        label: slot.label,
        name: slot.item?.name || slot.label,
        fileUrl: slot.item?.fileUrl,
        fileType:
          slot.item?.fileType?.toUpperCase() ||
          (slot.item?.name?.toLowerCase().endsWith(".pdf") ? "PDF" : "IMAGE"),
        documentId: slot.item?.documentId,
        isAvailable: true,
      });
    }
  });

  // 4. Add server docs from SQLite order_documents where arah === 'MASUK'
  serverDocs
    .filter((sd) => {
      const arah = (sd.arahDokumen || sd.arah_dokumen || "").toUpperCase();
      const phase = sd.metadata?.phase || sd.phase;
      return (
        arah === "MASUK" ||
        phase === "BEFORE" ||
        phase === "INBOUND" ||
        sd.documentType === "DOKUMEN_MASUK" ||
        (!arah && !phase && sd.documentType !== "DOKUMEN_KELUAR")
      );
    })
    .forEach((doc) => {
      const docName = doc.originalName || doc.nama_file_asli || doc.fileName || doc.kategori_dokumen || doc.documentType || "Dokumen Masuk";
      const alreadyExists = inboundList.some(
        (d) => d.id === doc.id || d.name === docName
      );
      if (!alreadyExists) {
        const previewUrl = doc.fileUrl || documentRepository.getPreviewUrl(doc.id);
        inboundList.unshift({
          id: doc.id,
          label: doc.kategori_dokumen || doc.documentType || docName,
          name: docName,
          fileUrl: previewUrl,
          fileType: (doc.mimeType || doc.mime_type || "").includes("pdf") ? "PDF" : "IMAGE",
          formattedSize: doc.sizeBytes || doc.file_size ? `${Math.round((doc.sizeBytes || doc.file_size) / 1024)} KB` : undefined,
          documentId: doc.id,
          isAvailable: Boolean(previewUrl),
        });
      }
    });

  // Build Outbound Documents (Dokumen Keluar Hasil Jadi Samsat)
  const itemAkhirDocs: any[] = Array.isArray(item.dokumenAkhir) ? item.dokumenAkhir : [];
  const canonicalAfterDocs = [
    ...(canonicalOrder?.rekapDocuments?.filter(
      (d: any) =>
        d.phase === "AFTER" ||
        d.phase === "OUTBOUND" ||
        d.category === "Dokumen Hasil"
    ) || []),
    ...((canonicalOrder as any)?.uploadedDocs?.filter(
      (d: any) =>
        d.phase === "AFTER" ||
        d.phase === "OUTBOUND" ||
        d.category === "Dokumen Hasil"
    ) || []),
    ...(canonicalOrder?.deliveryHandover?.photoProofUrl
      ? [
          {
            id: "handover-proof",
            name: canonicalOrder.deliveryHandover.fileName || "Bukti Serah Terima",
            label: "Bukti Serah Terima",
            fileUrl: canonicalOrder.deliveryHandover.photoProofUrl,
            fileType: canonicalOrder.deliveryHandover.fileType || "IMAGE",
            status: "Dokumen Diserahkan",
          },
        ]
      : []),
  ];

  const outboundList: Array<{
    id: string;
    label: string;
    name: string;
    fileUrl?: string;
    fileType?: string;
    formattedSize?: string;
    documentId?: string;
    isAvailable: boolean;
  }> = [];

  // 1. Add uploaded docs from item.dokumenAkhir
  itemAkhirDocs.forEach((doc, idx) => {
    const rawUrl = doc.fileUrl || doc.downloadUrl || (doc.id ? documentRepository.getPreviewUrl(doc.id) : undefined);
    outboundList.push({
      id: doc.id || `akhir-${idx}`,
      label: doc.name || doc.label || `Dokumen Keluar #${idx + 1}`,
      name: doc.name || doc.label || `Dokumen Keluar #${idx + 1}`,
      fileUrl: rawUrl,
      fileType: doc.mimeType?.includes("pdf") ? "PDF" : "IMAGE",
      formattedSize: doc.formattedSize,
      documentId: doc.id,
      isAvailable: Boolean(rawUrl),
    });
  });

  // 2. Add canonical order after docs
  canonicalAfterDocs.forEach((doc: any, idx: number) => {
    const docName = doc.name || doc.label || doc.documentType || `Dokumen Hasil #${idx + 1}`;
    const alreadyExists = outboundList.some(
      (d) => d.name === docName || d.id === doc.id
    );
    if (!alreadyExists) {
      const rawUrl = doc.fileUrl || (doc.id ? documentRepository.getPreviewUrl(doc.id) : undefined);
      outboundList.push({
        id: doc.id || `can-after-${idx}`,
        label: docName,
        name: doc.fileName || docName,
        fileUrl: rawUrl,
        fileType: (doc.fileType || (docName.toLowerCase().endsWith(".pdf") ? "PDF" : "IMAGE")).toUpperCase(),
        documentId: doc.id && /^doc-\d+-/i.test(String(doc.id)) ? undefined : (doc.documentId || doc.id),
        isAvailable: Boolean(rawUrl),
      });
    }
  });

  // 3. Add server docs from SQLite order_documents where arah === 'KELUAR'
  serverDocs
    .filter((sd) => {
      const arah = (sd.arahDokumen || sd.arah_dokumen || "").toUpperCase();
      const phase = sd.metadata?.phase || sd.phase;
      return (
        arah === "KELUAR" ||
        phase === "AFTER" ||
        phase === "OUTBOUND" ||
        sd.documentType === "DOKUMEN_KELUAR"
      );
    })
    .forEach((doc) => {
      const docName = doc.originalName || doc.nama_file_asli || doc.fileName || doc.kategori_dokumen || doc.documentType || "Dokumen Keluar";
      const alreadyExists = outboundList.some(
        (d) => d.id === doc.id || d.name === docName
      );
      if (!alreadyExists) {
        const previewUrl = doc.fileUrl || documentRepository.getPreviewUrl(doc.id);
        outboundList.unshift({
          id: doc.id,
          label: doc.kategori_dokumen || doc.documentType || docName,
          name: docName,
          fileUrl: previewUrl,
          fileType: (doc.mimeType || doc.mime_type || "").includes("pdf") ? "PDF" : "IMAGE",
          formattedSize: doc.sizeBytes || doc.file_size ? `${Math.round((doc.sizeBytes || doc.file_size) / 1024)} KB` : undefined,
          documentId: doc.id,
          isAvailable: Boolean(previewUrl),
        });
      }
    });

  // 3.5 Add cashback / refund disbursement proofs from invoice
  const payoutProofCandidates: Array<{ label: string; proof: any }> = [];
  if ((item as any).refundProof) {
    payoutProofCandidates.push({ label: "Bukti Pencairan Refund", proof: (item as any).refundProof });
  }
  if ((item as any).cashbackProof) {
    payoutProofCandidates.push({ label: "Bukti Pencairan Cashback", proof: (item as any).cashbackProof });
  }
  if (Array.isArray((item as any).payoutHistory)) {
    (item as any).payoutHistory.forEach((p: any, idx: number) => {
      if (p?.proofUrl) {
        payoutProofCandidates.push({
          label: `Bukti Pencairan #${idx + 1} (${p.payoutType || "REFUND"})`,
          proof: p.proofUrl,
        });
      }
    });
  }
  payoutProofCandidates.forEach(({ label, proof }, idx) => {
    const proofObj = typeof proof === "string" ? { fileUrl: proof } : proof;
    const rawUrl = proofObj?.fileUrl || (proofObj?.documentId ? documentRepository.getPreviewUrl(proofObj.documentId) : undefined);
    if (!rawUrl) return;
    const exists = outboundList.some((d) => d.fileUrl === rawUrl || (proofObj?.documentId && d.documentId === proofObj.documentId));
    if (!exists) {
      outboundList.push({
        id: proofObj?.documentId || `payout-proof-${idx}`,
        label,
        name: proofObj?.fileName || label,
        fileUrl: rawUrl,
        fileType: String(proofObj?.fileType || "").toLowerCase().includes("pdf") || String(proofObj?.fileName || "").toLowerCase().endsWith(".pdf") ? "PDF" : "IMAGE",
        documentId: proofObj?.documentId,
        isAvailable: true,
      });
    }
  });

  // Filter strictly to valid files
  const activeInboundList = inboundList.filter((d) => Boolean(d.fileUrl));
  const activeOutboundList = outboundList.filter((d) => Boolean(d.fileUrl));

  // Build rows for Tabel Faktur Transaksi
  const fakturItems: Array<{
    no: number;
    tanggal: string;
    item: string;
    kategori: "masuk" | "keluar" | "jasa" | "lainnya";
    metode: string;
    bank: string;
    namaRek: string;
    noRek: string;
    nominal: number;
  }> = [
    {
      no: 1,
      tanggal: formatDateDDMMYYYY(tglUangMasuk),
      item: "Uang Masuk Konsumen",
      kategori: "masuk",
      metode: metodeBayarMasuk,
      bank: bankMasuk,
      namaRek: namaRekMasuk,
      noRek: noRekMasuk,
      nominal: uangMasuk,
    },
    {
      no: 2,
      tanggal: formatDateDDMMYYYY(tglUangKeluar),
      item: `Biaya Pokok Samsat (${samsatAsal})`,
      kategori: "keluar",
      metode: metodeBayarKeluar,
      bank: bankKeluar,
      namaRek: namaRekKeluar,
      noRek: noRekKeluar,
      nominal: biayaSamsat,
    },
    {
      no: 3,
      tanggal: formatDateDDMMYYYY(tglUangMasuk),
      item: "Biaya Jasa Kantor",
      kategori: "jasa",
      metode: metodeBayarMasuk,
      bank: bankMasuk,
      namaRek: namaRekMasuk,
      noRek: noRekMasuk,
      nominal: biayaJasa,
    },
  ];

  let nextNo = 4;
  if (biayaAntarJemput > 0) {
    fakturItems.push({
      no: nextNo++,
      tanggal: formatDateDDMMYYYY(tglUangMasuk),
      item: "Biaya Antar / Jemput",
      kategori: "lainnya",
      metode: metodeBayarMasuk,
      bank: bankMasuk,
      namaRek: namaRekMasuk,
      noRek: noRekMasuk,
      nominal: biayaAntarJemput,
    });
  }

  if (biayaLainnya > 0) {
    fakturItems.push({
      no: nextNo++,
      tanggal: formatDateDDMMYYYY(tglUangKeluar),
      item: "Biaya Lainnya",
      kategori: "lainnya",
      metode: metodeBayarKeluar,
      bank: bankKeluar,
      namaRek: namaRekKeluar,
      noRek: noRekKeluar,
      nominal: biayaLainnya,
    });
  }

  return (
    <div className="space-y-6 pb-12">
      {/* =========================================================================
          SECTION 1: DATA BERKAS & ORDER (Read-Only Clean Presentation)
          ========================================================================= */}
      <Card className="border border-border/80 bg-card shadow-xs overflow-hidden">
        {/* Header Section 1 */}
        <div className="p-4 sm:p-5 border-b border-border/70 bg-muted/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-semibold text-foreground">
                  1. Informasi Berkas & Order
                </h3>
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/20">
                  {orderNo || "-"}
                </span>
                <Badge variant="secondary" className="text-xs font-semibold">
                  {serviceName}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Data identitas pemesan, legalitas kendaraan, rincian alamat penjemputan, dan kantor Samsat
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
            <FinanceStatusBadge status={statusPengerjaan} domain="work" />
            {isProjectedOrder && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => navigate("/order/tracking")}
                className="h-8 text-xs border-primary/40 text-primary hover:bg-primary/10 gap-1.5 font-medium"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Lacak Order</span>
              </Button>
            )}
            {onEdit && (
              <Button
                size="sm"
                onClick={onEdit}
                className="h-8 text-xs bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 font-semibold shadow-2xs"
              >
                <Edit className="w-3.5 h-3.5" />
                <span>Ubah Data</span>
              </Button>
            )}
          </div>
        </div>

        {/* Content Section 1: Read-Only Grid */}
        <div className="p-4 sm:p-5 space-y-5">
          {/* Group A: Identitas Pemesan & Legalitas Kendaraan */}
          <div className="space-y-2">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-primary" />
              Identitas Pemesan & Kendaraan
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-muted/20 p-3.5 rounded-xl border border-border/60">
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Nama Customer</span>
                <p className="font-semibold text-foreground text-sm">{customerName}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Nomor HP / WhatsApp</span>
                <p className="font-mono font-medium text-foreground text-sm">{customerPhone}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Plat Nomor Kendaraan</span>
                <div className="pt-0.5">
                  <PlateNumberBadge plate={platNo} />
                </div>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Kategori & Kepemilikan</span>
                <p className="font-medium text-foreground text-sm">
                  {r4r2} • {statusKepemilikan}
                </p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Nama Legal di STNK / BPKB</span>
                <p className="font-medium text-foreground">{namaPemilik}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Tanggal Masuk Berkas</span>
                <p className="font-medium text-foreground font-mono">{formatDateDDMMYYYY(tanggalMasukBerkas)}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Samsat Asal</span>
                <p className="font-medium text-foreground">{samsatAsal}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Samsat Tujuan</span>
                <p className="font-medium text-foreground">{samsatTujuan}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Status Dokumen Fisik BPKB</span>
                <p className="font-medium text-foreground">{dokumenBPKB}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Nomor TTB BPKB</span>
                <p className="font-mono font-medium text-foreground">{nomorTTB}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Tanda Terima Berkas</span>
                <p className="font-mono font-medium text-foreground">{tandaTerima}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[11px] text-muted-foreground">Catatan Khusus</span>
                <p className="font-medium text-foreground italic truncate" title={catatan}>{catatan}</p>
              </div>
            </div>
          </div>

          {/* Group B: 9-Part Structured Address */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-primary" />
                Alamat Lengkap Pemilik / Penjemputan Berkas (9 Komponen)
              </h4>
              {linkLokasi && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => window.open(linkLokasi, "_blank", "noreferrer")}
                  className="h-6 text-[11px] border-primary/30 text-primary hover:bg-primary/10 gap-1 px-2"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Buka Google Maps</span>
                </Button>
              )}
            </div>

            {compiledAlamat && (
              <div className="p-3 rounded-lg bg-muted/30 border border-border/70 text-xs text-foreground font-medium leading-relaxed">
                <span className="text-muted-foreground font-normal">Kompilasi Alamat: </span>
                {compiledAlamat}
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs bg-muted/15 p-3 rounded-xl border border-border/50">
              <div className="space-y-0.5">
                <span className="text-[10px] text-muted-foreground">Provinsi</span>
                <p className="font-medium text-foreground truncate">{provinsi || "-"}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[10px] text-muted-foreground">Kota / Kab</span>
                <p className="font-medium text-foreground truncate">{kota || "-"}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[10px] text-muted-foreground">Kecamatan</span>
                <p className="font-medium text-foreground truncate">{kecamatan || "-"}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[10px] text-muted-foreground">Kelurahan</span>
                <p className="font-medium text-foreground truncate">{kelurahan || "-"}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[10px] text-muted-foreground">RT / RW</span>
                <p className="font-mono font-medium text-foreground">{rtRw || "-"}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[10px] text-muted-foreground">No. Rumah</span>
                <p className="font-medium text-foreground">{nomorRumah || "-"}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[10px] text-muted-foreground">Patokan</span>
                <p className="font-medium text-foreground truncate" title={patokan}>{patokan || "-"}</p>
              </div>
              <div className="space-y-0.5">
                <span className="text-[10px] text-muted-foreground">Detail Jalan</span>
                <p className="font-medium text-foreground truncate" title={detailAlamat}>{detailAlamat || "-"}</p>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* =========================================================================
          SECTION 2: TABEL FAKTUR TRANSAKSI & HASIL KEUANGAN
          ========================================================================= */}
      <Card className="border border-border/80 bg-card shadow-xs overflow-hidden">
        {/* Header Section 2 */}
        <div className="p-4 sm:p-5 border-b border-border/70 bg-muted/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold shrink-0">
              <Receipt className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-semibold text-foreground">
                  2. Rincian Keuangan & Faktur Tagihan
                </h3>
                <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-muted text-foreground border border-border">
                  {noInvoice}
                </span>
                <Badge variant="outline" className="text-xs">
                  {skemaPembayaran}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Buku besar perincian pos keuangan, penerimaan kas konsumen, biaya operasional Samsat, dan profit
              </p>
            </div>
          </div>

          {/* Status Pembayaran Badge & Akses Riwayat Audit Transaksi */}
          <div className="flex items-center gap-2 self-start sm:self-center shrink-0">
            {(() => {
              let isSpvOrAdmin = false;
              try {
                const raw = localStorage.getItem("auth_user");
                if (raw) {
                  const r = JSON.parse(raw).role;
                  isSpvOrAdmin = r === "administrator" || r === "admin";
                }
              } catch {}
              if (isSpvOrAdmin) {
                return (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const searchKey = orderNo || noInvoice || "";
                      navigate(`/manajemen/riwayat-aktivitas?search=${encodeURIComponent(searchKey)}`);
                    }}
                    className="h-7 px-2.5 text-xs gap-1.5 border-border hover:bg-muted text-muted-foreground hover:text-foreground shrink-0"
                    title="Buka Riwayat Aktivitas & jejak audit pembatalan (void) transaksi ini"
                  >
                    <History className="w-3.5 h-3.5 text-primary" />
                    <span>Riwayat Audit</span>
                  </Button>
                );
              }
              return null;
            })()}
            <div className="flex items-center gap-1.5 flex-wrap">
              <FinanceStatusBadge status={statusPembayaran} domain="payment" className="shrink-0">
                <ShieldCheck />
                <span>{statusPembayaran}</span>
              </FinanceStatusBadge>
              {!isCancelledTransaction && pendingPaymentAmount > 0 && (
                <FinanceStatusBadge status="Menunggu Verifikasi" domain="payment" className="shrink-0">
                  <Clock />
                  <span>Menunggu Verifikasi ({formatRupiah(pendingPaymentAmount)})</span>
                </FinanceStatusBadge>
              )}
            </div>
          </div>
        </div>

        {/* Tabel Faktur Transaksi & Rincian Saluran Pembayaran */}
        <div className="p-4 sm:p-5 space-y-4">
          {!isCancelledTransaction && pendingPaymentAmount > 0 && (
            <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <div className="font-semibold text-amber-800 dark:text-amber-300">
                    Pembayaran Menunggu Verifikasi: {formatRupiah(pendingPaymentAmount)}
                  </div>
                  <p className="text-[11px] text-amber-700/90 dark:text-amber-300/90">
                    Nominal ini diajukan pada skema {skemaPembayaran}
                    {pendingPaymentMethod && pendingPaymentMethod !== "-" ? ` melalui ${pendingPaymentMethod}` : ""}
                    {pendingPaymentBank && pendingPaymentBank !== "-" && !String(pendingPaymentMethod).toLowerCase().includes(String(pendingPaymentBank).toLowerCase()) ? ` (${pendingPaymentBank})` : ""}
                    {pendingPaymentDate && pendingPaymentDate !== "-" ? ` tanggal ${pendingPaymentDate}` : ""}. Belum dihitung ke Uang Masuk maupun Profit sebelum diverifikasi di Stage 1 / Finance.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                <FinanceStatusBadge status="Belum Diverifikasi" domain="payment" />
                {canVerifyInitialPayment && orderNo && (
                  <Button
                    type="button"
                    size="sm"
                    data-testid="verify-initial-payment-btn"
                    onClick={handleOpenVerifyModal}
                    className="h-7 px-3 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 shadow-2xs"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Verifikasi Pembayaran</span>
                  </Button>
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5 space-y-1.5 text-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                Saluran Uang Masuk
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                <span className="text-muted-foreground">Metode Pembayaran Masuk:</span>
                <span className="font-medium text-foreground">{metodeBayarMasuk}</span>
                <span className="text-muted-foreground">Nama Bank Masuk:</span>
                <span className="font-medium text-foreground">{bankMasuk}</span>
                <span className="text-muted-foreground">Nama Rekening Masuk:</span>
                <span className="font-medium text-foreground">{namaRekMasuk}</span>
                <span className="text-muted-foreground">Nomor Rekening Masuk:</span>
                <span className="font-mono text-foreground">{noRekMasuk}</span>
              </div>
            </div>
            <div className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/5 space-y-1.5 text-xs">
              <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                Saluran Uang Keluar
              </div>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                <span className="text-muted-foreground">Metode Pembayaran Keluar:</span>
                <span className="font-medium text-foreground">{metodeBayarKeluar}</span>
                <span className="text-muted-foreground">Nama Bank Keluar:</span>
                <span className="font-medium text-foreground">{bankKeluar}</span>
                <span className="text-muted-foreground">Nama Rekening Keluar:</span>
                <span className="font-medium text-foreground">{namaRekKeluar}</span>
                <span className="text-muted-foreground">Nomor Rekening Keluar:</span>
                <span className="font-mono text-foreground">{noRekKeluar}</span>
              </div>
            </div>
          </div>

          <div className="app-table-scroll overflow-x-auto rounded-xl border border-border bg-card shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase text-[10px] tracking-wider font-semibold">
                <tr>
                  <th className="py-3 px-3 text-center w-12">No</th>
                  <th className="py-3 px-3 w-28">Tanggal</th>
                  <th className="py-3 px-4">Item</th>
                  <th className="py-3 px-3 w-36">Metode Pembayaran</th>
                  <th className="py-3 px-3 w-28">Bank</th>
                  <th className="py-3 px-3 w-40">Nama Rekening</th>
                  <th className="py-3 px-3 w-40">Nomor Rekening</th>
                  <th className="py-3 px-4 text-right w-36">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {fakturItems.map((row) => (
                  <tr key={row.no} className="hover:bg-muted/20 transition-colors">
                    <td className="py-2.5 px-3 text-center font-mono text-muted-foreground font-medium">
                      {row.no}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-foreground font-medium">
                      {row.tanggal}
                    </td>
                    <td className="py-2.5 px-4 font-semibold text-foreground">
                      <div className="flex items-center gap-2">
                        {row.kategori === "masuk" && (
                          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        )}
                        {row.kategori === "keluar" && (
                          <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                        )}
                        {row.kategori === "jasa" && (
                          <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
                        )}
                        {row.kategori === "lainnya" && (
                          <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
                        )}
                        <span>{row.item}</span>
                      </div>
                    </td>
                    <td className="py-2.5 px-3 text-foreground">
                      <Badge variant="neutral" preserveCase>
                        {row.metode}
                      </Badge>
                    </td>
                    <td className="py-2.5 px-3 font-medium text-foreground">
                      {row.bank}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-foreground">
                      {row.namaRek}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-muted-foreground">
                      {row.noRek}
                    </td>
                    <td className={cn(
                      "py-2.5 px-4 text-right font-mono font-semibold tabular-nums text-sm",
                      row.kategori === "masuk" ? "text-emerald-600 dark:text-emerald-400" : "text-foreground"
                    )}>
                      {formatRupiah(row.nominal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* HASIL RINGKASAN KEUANGAN (Executive Summary Footer) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2">
            {/* Total Uang Masuk */}
            <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-800 dark:text-emerald-300">
                Total Uang Masuk
              </span>
              <p className="font-mono font-bold text-sm sm:text-base text-emerald-600 dark:text-emerald-400 tabular-nums">
                {formatRupiah(uangMasuk)}
              </p>
              {!isCancelledTransaction && pendingPaymentAmount > 0 && (
                <p className="text-[10px] font-medium text-amber-700 dark:text-amber-300 tabular-nums">
                  + {formatRupiah(pendingPaymentAmount)} menunggu verifikasi
                </p>
              )}
            </div>

            {/* Total Tagihan */}
            <div className="p-3 rounded-xl bg-muted/30 border border-border space-y-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                Total Tagihan
              </span>
              <p className="font-mono font-bold text-sm sm:text-base text-foreground tabular-nums">
                {formatRupiah(totalTagihan)}
              </p>
            </div>

            {/* Sisa Tagihan */}
            <div className="p-3 rounded-xl bg-muted/30 border border-border space-y-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                Sisa Tagihan
              </span>
              {sisaTagihan === 0 && (totalTagihan > 0 || isExplicitZero) ? (
                <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-bold text-xs pt-0.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Lunas (Rp 0)</span>
                </div>
              ) : (
                <p className={cn(
                  "font-mono font-bold text-sm sm:text-base tabular-nums",
                  sisaTagihan > 0 ? "text-amber-600 dark:text-amber-400" : "text-foreground"
                )}>
                  {formatRupiah(sisaTagihan)}
                </p>
              )}
            </div>

            {/* Kelebihan Bayar */}
            <div className="p-3 rounded-xl bg-muted/30 border border-border space-y-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                Kelebihan Bayar
              </span>
              <p className={cn(
                "font-mono font-bold text-sm sm:text-base tabular-nums",
                overpayment > 0 ? "text-indigo-600 dark:text-indigo-400" : "text-muted-foreground"
              )}>
                {formatRupiah(overpayment)}
              </p>
            </div>

            {/* Estimasi Profit (Only if > 0 or Defisit) */}
            <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/25 space-y-1">
              <span className="text-[10px] uppercase font-bold tracking-wider text-indigo-800 dark:text-indigo-300">
                Estimasi Profit
              </span>
              <p className={cn(
                "font-mono font-bold text-sm sm:text-base tabular-nums",
                isDeficit
                  ? "text-rose-600 dark:text-rose-400"
                  : (profit > 0 ? "text-indigo-600 dark:text-indigo-400" : "text-muted-foreground")
              )}>
                {isDeficit
                  ? `${formatRupiah(profit)} (Defisit)`
                  : (profit > 0 ? formatRupiah(profit) : formatRupiah(0))}
              </p>
            </div>

            {/* Status Pembayaran */}
            <div className="p-3 rounded-xl bg-muted/30 border border-border space-y-1 flex flex-col justify-between">
              <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">
                Status Pembayaran
              </span>
              <span className="font-bold text-xs text-foreground truncate">
                {statusPembayaran}
              </span>
            </div>
          </div>
        </div>
      </Card>

      {/* =========================================================================
          SECTION 3: DOKUMEN TRANSAKSI (DOKUMEN MASUK & DOKUMEN KELUAR)
          ========================================================================= */}
      <Card className="border border-border/80 bg-card shadow-xs overflow-hidden">
        {/* Header Section 3 */}
        <div className="p-4 sm:p-5 border-b border-border/70 bg-muted/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0">
              <FolderOpen className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-semibold text-foreground">
                  3. Dokumen Transaksi (Masuk & Keluar)
                </h3>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Arsip berkas digital: Dokumen Masuk dari Klien (INBOUND) dan Dokumen Keluar Hasil Jadi Samsat (OUTBOUND)
              </p>
            </div>
          </div>

          <Badge variant="outline" className="text-xs bg-primary/10 text-primary border-primary/30 shrink-0 self-start sm:self-center">
            {activeInboundList.length + activeOutboundList.length} Berkas Terlampir
          </Badge>
        </div>

        {/* Content Section 3: Dual Column Documents */}
        <div className="p-4 sm:p-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Kolom 1: Dokumen Masuk dari Klien (INBOUND) */}
            <div className="p-4 rounded-xl border border-border bg-muted/15 space-y-3">
              <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                <span className="font-semibold text-foreground flex items-center gap-2 text-xs">
                  <FileText className="w-4 h-4 text-primary" />
                  Dokumen Masuk dari Klien (INBOUND)
                </span>
                <Badge variant="outline" className="text-[10px] bg-primary/10 text-primary border-primary/20">
                  {activeInboundList.length} Berkas
                </Badge>
              </div>

              <div className="space-y-2">
                {activeInboundList.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground italic space-y-1">
                    <p>Tidak ada dokumen masuk terlampir</p>
                    <p className="text-[10px]">Unggah berkas melalui menu Ubah Data</p>
                  </div>
                ) : (
                  activeInboundList.map((doc, idx) => (
                    <div
                      key={doc.id || idx}
                      className="p-3 rounded-lg border border-border bg-card hover:bg-muted/30 flex items-center justify-between gap-3 transition-colors shadow-2xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-md flex items-center justify-center shrink-0 text-xs font-semibold bg-primary/10 text-primary">
                          <FileText className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-foreground text-xs truncate">
                              {doc.label}
                            </span>
                            {doc.fileType && (
                              <span className="px-1.5 py-0.5 rounded bg-muted text-[11px] font-mono text-muted-foreground uppercase">
                                {doc.fileType}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] truncate font-mono block text-muted-foreground">
                            {doc.name} {doc.formattedSize ? `• ${doc.formattedSize}` : ""}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs gap-1 border-border"
                          onClick={() => {
                            setPreviewDoc({
                              name: doc.name,
                              title: `Dokumen Masuk — ${doc.label}`,
                              rawUrl: doc.fileUrl,
                              fileType: doc.fileType,
                              documentId: doc.documentId,
                            });
                          }}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Lihat</span>
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          onClick={() => handleDownloadFile(doc.fileUrl, doc.name)}
                          aria-label={`Unduh berkas ${doc.name}`}
                          title="Unduh Berkas"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Kolom 2: Dokumen Keluar Hasil Jadi Samsat (OUTBOUND) */}
            <div className="p-4 rounded-xl border border-border bg-card space-y-3">
              <div className="flex items-center justify-between border-b border-border/60 pb-2.5">
                <span className="font-semibold text-foreground flex items-center gap-2 text-xs">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  Dokumen Keluar Hasil Jadi (OUTBOUND)
                </span>
                <Badge variant="success" preserveCase className="tabular-nums">
                  {activeOutboundList.length} Berkas
                </Badge>
              </div>

              <div className="space-y-2">
                {activeOutboundList.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground italic space-y-1">
                    <p>Tidak ada dokumen keluar terlampir</p>
                    <p className="text-[10px]">Hasil jadi Samsat akan muncul di sini</p>
                  </div>
                ) : (
                  activeOutboundList.map((doc, idx) => (
                    <div
                      key={doc.id || idx}
                      className="p-3 rounded-lg border border-emerald-500/25 bg-emerald-500/5 hover:bg-emerald-500/10 flex items-center justify-between gap-3 transition-colors shadow-2xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-8 h-8 rounded-md flex items-center justify-center shrink-0 text-xs font-semibold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                          <ShieldCheck className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-foreground text-xs truncate">
                              {doc.label}
                            </span>
                            {doc.fileType && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-[11px] font-mono text-emerald-700 dark:text-emerald-300 uppercase">
                                {doc.fileType}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] truncate font-mono block text-muted-foreground">
                            {doc.name} {doc.formattedSize ? `• ${doc.formattedSize}` : ""}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs gap-1 text-emerald-600 dark:text-emerald-400 border-emerald-300 dark:border-emerald-800"
                          onClick={() => {
                            setPreviewDoc({
                              name: doc.name,
                              title: `Dokumen Keluar — ${doc.label}`,
                              rawUrl: doc.fileUrl,
                              fileType: doc.fileType,
                              documentId: doc.documentId,
                            });
                          }}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Lihat</span>
                        </Button>
                        <Button
                          size="icon-sm"
                          variant="ghost"
                          className="h-7 w-7 text-muted-foreground hover:text-foreground"
                          onClick={() => handleDownloadFile(doc.fileUrl, doc.name)}
                          aria-label={`Unduh berkas ${doc.name}`}
                          title="Unduh Berkas"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Unified Document Preview Modal */}
      <DocumentPreviewModal
        isOpen={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.title || "Preview Dokumen"}
        documentName={previewDoc?.name}
        rawUrl={previewDoc?.rawUrl}
        fileType={previewDoc?.fileType}
        documentId={previewDoc?.documentId}
      />

      {/* Konfirmasi Verifikasi Pembayaran Awal */}
      <AlertDialog
        open={isVerifyModalOpen}
        onOpenChange={(open) => {
          if (!open && !isVerifyingInitialPayment && !isUploadingVerifyProof) {
            actionFeedback.clearByPrefix("finance-detail-verify-");
            setIsVerifyModalOpen(false);
            setVerifyProof(null);
            setVerifyNoteInput("");
            setVerifyIdempotencyKey("");
          }
        }}
      >
        <AlertDialogContent className="border-border sm:max-w-lg bg-card p-5 gap-3">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              Konfirmasi Verifikasi Pembayaran Awal
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground">
              Periksa nominal, bukti pembayaran, dan metode masuk sebelum mengakui kas masuk serta proyeksi profit.
            </AlertDialogDescription>
          </AlertDialogHeader>

          <div className="space-y-3 text-xs">
            <div className="rounded-lg border border-border/80 bg-muted/30 p-3 space-y-1.5">
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Nomor Order:</span>
                <span className="font-mono font-semibold text-foreground">{orderNo || "-"}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Customer:</span>
                <span className="font-medium text-foreground">{customerName}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Nominal Diajukan:</span>
                <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
                  {formatRupiah(pendingPaymentAmount)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Metode Pembayaran:</span>
                <span className="font-medium text-foreground">
                  {pendingPaymentMethod !== "-" ? pendingPaymentMethod : "-"}
                  {pendingPaymentBank !== "-" && !String(pendingPaymentMethod).toLowerCase().includes(String(pendingPaymentBank).toLowerCase())
                    ? ` (${pendingPaymentBank})`
                    : ""}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Tanggal Pengajuan:</span>
                <span className="font-mono text-foreground">{pendingPaymentDate}</span>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="verify-initial-amount" className="text-[11px] font-semibold text-foreground">
                  Nominal Terkonfirmasi (Rp) <span className="text-destructive">*</span>
                </Label>
                <button
                  type="button"
                  onClick={() => {
                    actionFeedback.clearError("finance-detail-verify-submit");
                    setVerifyAmountInput(String(pendingPaymentAmount));
                  }}
                  className="text-[11px] text-primary hover:underline font-medium"
                >
                  Sesuai Pengajuan ({formatRupiah(pendingPaymentAmount)})
                </button>
              </div>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                  Rp
                </span>
                <Input
                  id="verify-initial-amount"
                  type="text"
                  inputMode="numeric"
                  value={verifyAmountInput ? Number(verifyAmountInput.replace(/[^0-9]/g, "")).toLocaleString("id-ID") : ""}
                  onChange={(e) => {
                    actionFeedback.clearError("finance-detail-verify-submit");
                    setVerifyAmountInput(e.target.value.replace(/[^0-9]/g, ""));
                  }}
                  className="pl-9 font-mono font-bold text-xs h-9"
                  placeholder="0"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="verify-initial-note" className="text-[11px] font-semibold text-foreground">
                Catatan Verifikasi (Opsional)
              </Label>
              <Input
                id="verify-initial-note"
                type="text"
                value={verifyNoteInput}
                onChange={(e) => setVerifyNoteInput(e.target.value)}
                placeholder="Contoh: Mutasi BCA terkonfirmasi / Terima kas tunai loket"
                className="text-xs h-9"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-[11px] font-semibold text-foreground">
                  Bukti Pembayaran (Transfer / Struk Loket) <span className="text-destructive">*</span>
                </Label>
                {(verifyProof || existingPendingProof) ? (
                  <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                    ✓ Terlampir
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    Wajib Diunggah
                  </span>
                )}
              </div>

              {(verifyProof || existingPendingProof) ? (
                <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-mono text-[11px] truncate text-foreground font-medium">
                      {(verifyProof || existingPendingProof)?.fileName || "Bukti Pembayaran"}
                    </span>
                  </div>
                  {verifyProof && !existingPendingProof && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isVerifyingInitialPayment || isUploadingVerifyProof}
                      onClick={() => setVerifyProof(null)}
                      className="h-6 px-2 text-[11px] text-muted-foreground hover:text-destructive shrink-0"
                    >
                      Ganti
                    </Button>
                  )}
                </div>
              ) : (
                <label
                  className={cn(
                    "flex items-center justify-center gap-2 p-3 rounded-lg border border-dashed border-primary/40 bg-primary/5 hover:bg-primary/10 transition-colors text-xs font-medium text-primary",
                    isUploadingVerifyProof || isVerifyingInitialPayment ? "opacity-60 pointer-events-none" : "cursor-pointer"
                  )}
                >
                  {isUploadingVerifyProof ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Mengunggah bukti pembayaran...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-4 h-4" />
                      <span>Pilih File Bukti Pembayaran (JPG / PNG / PDF)</span>
                    </>
                  )}
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png,.heic,.HEIC"
                    disabled={isUploadingVerifyProof || isVerifyingInitialPayment}
                    onChange={handleUploadVerifyProof}
                    className="hidden"
                  />
                </label>
              )}

              <ActionInlineError
                compact
                actionKey="finance-detail-verify-proof"
                error={actionFeedback.getError("finance-detail-verify-proof")}
                onDismiss={() => actionFeedback.clearError("finance-detail-verify-proof")}
              />
            </div>

            {!(verifyProof || existingPendingProof) && Number(verifyAmountInput.replace(/[^0-9]/g, "") || 0) > 0 && (
              <div className="p-2 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Unggah bukti transfer / tanda terima kas loket sebelum menekan Konfirmasi &amp; Verifikasi.</span>
              </div>
            )}
          </div>

          <ActionInlineError
            compact
            actionKey="finance-detail-verify-submit"
            error={actionFeedback.getError("finance-detail-verify-submit")}
            onDismiss={() => actionFeedback.clearError("finance-detail-verify-submit")}
            onRetry={handleConfirmVerifyInitialPayment}
            isRetrying={isVerifyingInitialPayment}
          />

          <AlertDialogFooter className="mt-2 gap-2">
            <AlertDialogCancel
              disabled={isVerifyingInitialPayment || isUploadingVerifyProof}
              onClick={() => {
                actionFeedback.clearByPrefix("finance-detail-verify-");
                setIsVerifyModalOpen(false);
                setVerifyProof(null);
                setVerifyNoteInput("");
                setVerifyIdempotencyKey("");
              }}
              className="h-9 text-xs px-4"
            >
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isVerifyingInitialPayment || isUploadingVerifyProof}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmVerifyInitialPayment();
              }}
              data-testid="confirm-verify-initial-payment-btn"
              className="h-9 text-xs px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1.5"
            >
              {isVerifyingInitialPayment ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Memverifikasi...</span>
                </>
              ) : (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Konfirmasi &amp; Verifikasi</span>
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
