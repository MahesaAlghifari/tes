import { ProfitReconciliationView } from "./finance/ProfitReconciliationView";
import { LabaRugiStatementView } from "./finance/LabaRugiStatementView";
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate, Navigate } from "react-router";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { 
  BarChart, 
  Bar, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer, 
  Legend 
} from "recharts";
import { DataPenjualan } from "./DataPenjualan";
import { EnhancedTableWithDialogs, Column } from "./EnhancedTableWithDialogs";
import { FinanceSummary } from "./finance/FinanceSummary";
import { cn } from "./ui/utils";
import { FinanceAddPage, FieldConfig } from "./FinanceAddPage";
import { FinanceDetailPage } from "./FinanceDetailPage";
import { AddKasMessengerModal } from "./finance/AddKasMessengerModal";
import { AddKasKantorModal } from "./finance/AddKasKantorModal";
import { CashLedgerDetailPage } from "./finance/CashLedgerDetailPage";
import { toast } from "sonner";
import { DATA_PENJUALAN_CATEGORIES } from "../config/routeConfig";
import { 
  TrendingUp, 
  TrendingDown, 
  Download, 
  Wallet, 
  ArrowUpRight, 
  ArrowDownRight, 
  Receipt,
  FileCheck,
  AlertCircle,
  AlertTriangle,
  Clock,
  MessageSquare,
  CheckCircle,
  CheckCircle2,
  ShieldCheck,
  Phone,
  Loader2,
  User,
  CreditCard,
  FileText,
  Plus,
  Pencil,
  Lock,
  Printer,
  MessageCircle,
  Undo2,
  History,
  Building2,
  Users,
  ChevronDown,
  ChevronUp,
  Layers,
  Calendar,
  BarChart3,
  RefreshCw,
} from "lucide-react";
import { InvoiceA5Dialog } from "./InvoiceA5Dialog";
import { KwitansiA5Dialog } from "./KwitansiA5Dialog";
import { VoucherRefundDialog } from "./VoucherRefundDialog";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "./ui/dialog";
import { formatRupiah, formatCustomerName, PlateNumberBadge, formatDateDDMMYYYY } from "../utils/financeFormatters";
import { useFinanceStore, InvoiceBillingRecord, financeStore } from "../data/financeStore";
import { APP_CONFIG } from "../config/appConfig";
import { orderStore } from "../data/orderStore";
import { permissionStore, usePermissionStore, normalizeRole } from "../data/permissionStore";
import { useKaryawanPengguna } from "../data/karyawanPenggunaAdapter";
import { documentRepository } from "../../data/repositories/documentRepository";
import { processDocumentUpload, formatFileSize } from "../utils/fileCompressor";
import { paymentMethodStore, usePaymentMethods } from "../data/paymentMethodStore";
import { useSystemSettings } from "../data/systemSettingsStore";
import type { PaymentProof } from "../../domain/order/types";
import { ActionInlineError } from "./ui/ActionInlineError";
import { useActionFeedback } from "../hooks/useActionFeedback";
import {
  ActionApiError,
  classifyActionError,
  fetchWithTimeout,
  parseApiErrorResponse,
} from "../utils/actionErrorClassifier";
import { Upload, ImageIcon, FileIcon, Trash2, Eye, ExternalLink } from "lucide-react";
import {
  cleanPaymentDisplayToken,
  extractCanonicalBankDisplayName,
  formatPaymentChannelText,
  formatPaymentMethodDisplayLabel,
  formatPaymentMethodDropdownLabel,
  getPaymentMethodFilterCategory,
  isCashPaymentMethodRow,
  isCashPaymentString,
} from "../../domain/finance/paymentMethodCanonical";
import { pricingStore } from "../data/pricingStore";
import { orderRepository } from "../../data/repositories/orderRepository";
import { derivePaymentStatus, calculateInvoiceProfitMetrics } from "../../domain/finance/types";
import { payoutIntentManager } from "../../domain/finance/payoutIntentManager";
import { DocumentPreviewModal } from "./DocumentPreviewModal";
import { Badge, FinanceStatusBadge } from "./ui/badge";
import {
  PaymentMethodBadgeCell,
  formatPaymentMethodExportSummary,
  type PaymentMethodCellInput,
} from "./finance/PaymentMethodBadgeCell";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Label } from "./ui/label";
import { Checkbox } from "./ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { EmptyState } from "./ui/empty-state";
import type { ReimbursementRequest } from "../../domain/messenger/types";

export const STANDARD_EXPENSE_CATEGORIES = [
  "Operasional Kantor & Utilitas",
  "Sewa & Pemeliharaan Gedung",
  "Gaji & Tunjangan Karyawan",
  "Perlengkapan & ATK Kantor",
  "Dana Talangan Samsat",
  "Bahan Bakar & Transportasi Kurir",
  "Konsumsi & Keperluan Harian",
  "Lain-lain / Biaya Tak Terduga",
];

/**
 * REM-02A: Validates whether a candidate string strictly matches the verified backend invoice contract.
 * Rejects order identifiers (ORD-*) and invalid non-invoice patterns.
 */
export function isValidInvoiceFormat(id: unknown): boolean {
  if (typeof id !== "string") return false;
  const trimmed = id.trim();
  if (!trimmed) return false;
  if (/^ORD-/i.test(trimmed)) return false;
  return /^INV-[A-Z0-9-]+$/i.test(trimmed);
}

/**
 * REM-02A: Independently extracts a valid invoice identifier without allowing an invalid nonempty invoiceNo
 * to mask a valid invoice property. Rejects order numbers and non-matching formats.
 */
export function extractValidInvoiceNo(item: any): string | null {
  if (!item || typeof item !== "object") return null;

  const rawInvoiceNo = typeof item.invoiceNo === "string" ? item.invoiceNo.trim() : null;
  const rawInvoice = typeof item.invoice === "string" ? item.invoice.trim() : null;

  const validInvoiceNo = rawInvoiceNo && isValidInvoiceFormat(rawInvoiceNo) ? rawInvoiceNo : null;
  const validInvoice = rawInvoice && isValidInvoiceFormat(rawInvoice) ? rawInvoice : null;

  return validInvoiceNo || validInvoice || null;
}

const makeLunasIdempotencyKey = (invoiceId: number | string) =>
  `pay-${invoiceId}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

interface FinanceContentProps {
  tab: string;
}


export function formatPaymentMethodExportText(item: PaymentMethodCellInput): string {
  return formatPaymentMethodExportSummary(item);
}

export function renderPaymentMethodCell(item: PaymentMethodCellInput) {
  return PaymentMethodBadgeCell({ item });
}

export function FinanceContent({ tab }: FinanceContentProps) {
  if (tab === "profit") {
    return <ProfitReconciliationView />;
  }
  return <FinanceLegacyTabsContent tab={tab} />;
}

function FinanceLegacyTabsContent({ tab }: FinanceContentProps) {
  const navigate = useNavigate();
  const [filterPeriod, setFilterPeriod] = useState("monthly");
  const { canManageModule } = usePermissionStore();
  const sessionRole = permissionStore.getSessionRole() || "";
  const canVerifyInitialPayment =
    ["administrator", "admin", "finance"].includes(normalizeRole(sessionRole)) &&
    canManageModule(sessionRole, "finance-tagihan");
  
  // State for adding mode (switches from table view to standalone FinanceAddPage)
  const [isAdding, setIsAdding] = useState(false);
  const [isAddKasMessengerOpen, setIsAddKasMessengerOpen] = useState(false);
  const [isAddKasKantorOpen, setIsAddKasKantorOpen] = useState(false);
  const [isAnomalyDrawerOpen, setIsAnomalyDrawerOpen] = useState(false);
  const [lrCustomStartDate, setLrCustomStartDate] = useState("");
  const [lrCustomEndDate, setLrCustomEndDate] = useState("");
  const [isMessengerBreakdownOpen, setIsMessengerBreakdownOpen] = useState(false);

  // Authoritative employee records for messenger & responsible selectors
  const { karyawan, isKaryawanLoading: isEmployeeLoading, karyawanError: employeeError, refresh: refreshKaryawan } = useKaryawanPengguna();

  const allOrdersList = useMemo(() => {
    try {
      return orderRepository.getAllFlat();
    } catch {
      return [];
    }
  }, [tab, isAdding]);

  const availableOrderOptions = useMemo(() => {
    return ["-", ...allOrdersList.map((o) => `${o.orderNo} (${o.customer || o.namaPemilik || "Pelanggan"} - ${o.nopol || o.layanan})`)];
  }, [allOrdersList]);

  const extractOrderNo = (val: any): string | undefined => {
    if (!val || typeof val !== "string" || val === "-" || val === "Semua") return undefined;
    const match = val.match(/^([A-Za-z0-9\-_]+)/);
    return match ? match[1] : undefined;
  };

  const messengerOptions = useMemo(() => {
    const activeMessengers = karyawan.filter(
      (k) => (k.jabatan || "").toUpperCase() === "MESSENGER" && k.status === "Aktif"
    );
    return activeMessengers.map((k) => k.nama);
  }, [karyawan]);

  const responsibleOptions = useMemo(() => {
    const activeResponsible = karyawan.filter(
      (k) => (k.jabatan || "").toUpperCase() !== "MESSENGER" && k.status === "Aktif"
    );
    return activeResponsible.map((k) => k.nama);
  }, [karyawan]);
  
  // State for viewing detail mode (switches from table view to standalone FinanceDetailPage)
  const [viewingItem, setViewingItem] = useState<{
    item: any;
    subTabTitle: string;
    columns?: { key: string; label: string }[];
    autoOpenVerifyInitialPayment?: boolean;
  } | null>(null);

  const handleBackFromDetail = useCallback(() => {
    setViewingItem(null);
  }, []);

  // Confirmation state for Tagihan: Pelunasan & Selesai (Requirement: Audit Tombol Lunas)
  const [lunasTargetItem, setLunasTargetItem] = useState<InvoiceBillingRecord | null>(null);
  const [isSubmittingLunas, setIsSubmittingLunas] = useState(false);
  const [selesaiTargetItem, setSelesaiTargetItem] = useState<InvoiceBillingRecord | null>(null);
  const [isSubmittingSelesai, setIsSubmittingSelesai] = useState(false);
  const [selectedTagihanOrderNo, setSelectedTagihanOrderNo] = useState("");
  const [tagihanJatuhTempo, setTagihanJatuhTempo] = useState("");
  const [cashbackTargetItem, setCashbackTargetItem] = useState<any | null>(null);
  const [isSubmittingCashback, setIsSubmittingCashback] = useState(false);
  const {
    activeMethods,
    isLoading: isPmLoading,
    error: pmError,
    refresh: refreshPaymentMethods,
  } = usePaymentMethods();
  const { resolveInvoiceBillingProfile, operationalDefaults } = useSystemSettings();
  const billingProfile = resolveInvoiceBillingProfile(activeMethods);
  const [lunasMethod, setLunasMethod] = useState("");
  const [lunasMethodId, setLunasMethodId] = useState("");
  const [lunasProof, setLunasProof] = useState<PaymentProof | null>(null);
  const [lunasProofPreviewUrl, setLunasProofPreviewUrl] = useState<string>("");
  const [lunasIdempotencyKey, setLunasIdempotencyKey] = useState<string>("");
  const [isUploadingLunasProof, setIsUploadingLunasProof] = useState(false);
  const [lunasAmount, setLunasAmount] = useState<number>(0);
  const [lunasDate, setLunasDate] = useState<string>(() => new Date().toISOString().split("T")[0]);
  const [lunasUnknownOutcome, setLunasUnknownOutcome] = useState<boolean>(false);

  const [cashbackMethod, setCashbackMethod] = useState("");
  const [cashbackMethodId, setCashbackMethodId] = useState("");

  const [payoutTarget, setPayoutTarget] = useState<ReimbursementRequest | null>(null);
  const [payoutMethodId, setPayoutMethodId] = useState<string>("");
  const [isSubmittingPayout, setIsSubmittingPayout] = useState<boolean>(false);

  // Sinkronkan default metode pembayaran secara dinamis dari Master Data Metode Pembayaran
  useEffect(() => {
    const firstActive = activeMethods.find((m) => m.nama_metode?.trim());
    if (!firstActive) return;

    const lunasMatched = lunasMethodId ? activeMethods.find((m) => m.id === lunasMethodId) : undefined;
    const targetLunas = lunasMatched || firstActive;
    if (lunasMethodId !== targetLunas.id) setLunasMethodId(targetLunas.id);
    if (lunasMethod !== targetLunas.nama_metode) setLunasMethod(targetLunas.nama_metode);

    const cashbackMatched = cashbackMethodId ? activeMethods.find((m) => m.id === cashbackMethodId) : undefined;
    const targetCashback = cashbackMatched || firstActive;
    if (cashbackMethodId !== targetCashback.id) setCashbackMethodId(targetCashback.id);
    if (cashbackMethod !== targetCashback.nama_metode) setCashbackMethod(targetCashback.nama_metode);

    const payoutMatched = payoutMethodId ? activeMethods.find((m) => m.id === payoutMethodId) : undefined;
    const preferredCash = payoutMatched || activeMethods.find((m) => isCashPaymentMethodRow(m)) || firstActive;
    if (payoutMethodId !== preferredCash.id) setPayoutMethodId(preferredCash.id);
  }, [activeMethods]);
  const [cashbackProof, setCashbackProof] = useState<PaymentProof | null>(null);
  const [isUploadingCashbackProof, setIsUploadingCashbackProof] = useState(false);
  const [cashbackDate, setCashbackDate] = useState<string>(() => new Date().toISOString().split("T")[0]);
  const [cashbackIdempotencyKey, setCashbackIdempotencyKey] = useState<string>("");
  const [cashbackUnknownOutcome, setCashbackUnknownOutcome] = useState<boolean>(false);
  const [cashbackViewMode, setCashbackViewMode] = useState<"active" | "history">("active");
  const [selesaiInfoItem, setSelesaiInfoItem] = useState<any | null>(null);
  const [cashbackCompletionNotes, setCashbackCompletionNotes] = useState<string>("");
  const [editingCashbackItem, setEditingCashbackItem] = useState<any | null>(null);
  const [editingCashbackForm, setEditingCashbackForm] = useState<any>({});
  const [isSavingEditCashback, setIsSavingEditCashback] = useState<boolean>(false);
  const [isCashbackToday, setIsCashbackToday] = useState<boolean>(true);
  const [cashbackAmount, setCashbackAmount] = useState<number>(0);

  const [targetPayments, setTargetPayments] = useState<any[]>([]);
  const [isLoadingPayments, setIsLoadingPayments] = useState(false);

  const actionFeedback = useActionFeedback();
  const lunasSubmittingRef = useRef(false);
  const lunasUploadRef = useRef(false);
  const cashbackOpeningRef = useRef(false);
  const cashbackSubmittingRef = useRef(false);
  const cashbackUploadRef = useRef(false);
  const cashbackEditRef = useRef(false);
  const voidCashbackRef = useRef(false);
  const voidPaymentRef = useRef(false);
  const selesaiDismissRef = useRef(false);

  const handleLunasAmountChange = (nextAmount: number) => {
    actionFeedback.clearError("finance-lunas-submit");
    if (nextAmount !== lunasAmount) {
      setLunasUnknownOutcome(false);
      if (lunasTargetItem && !lunasSubmittingRef.current) {
        setLunasIdempotencyKey(makeLunasIdempotencyKey(lunasTargetItem.id));
      }
    }
    setLunasAmount(nextAmount);
  };

  // Sinkronkan preview bukti pelunasan secara langsung (data URL atau preview terautentikasi dari documentId)
  useEffect(() => {
    let active = true;
    if (!lunasTargetItem || !lunasProof) {
      setLunasProofPreviewUrl("");
      return;
    }
    const rawUrl = String(lunasProof.fileUrl || "").trim();
    if (rawUrl.startsWith("data:") || rawUrl.startsWith("blob:")) {
      setLunasProofPreviewUrl(rawUrl);
      return;
    }
    if (lunasProof.documentId) {
      documentRepository
        .getAuthenticatedPreviewUrl(lunasProof.documentId)
        .then((authUrl) => {
          if (active) setLunasProofPreviewUrl((prev) => prev || authUrl || rawUrl);
        })
        .catch(() => {
          if (active) setLunasProofPreviewUrl((prev) => prev || rawUrl);
        });
    } else {
      setLunasProofPreviewUrl(rawUrl);
    }
    return () => {
      active = false;
    };
  }, [lunasTargetItem, lunasProof]);

  const handleUploadLunasProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || lunasUploadRef.current) return;
    lunasUploadRef.current = true;
    actionFeedback.clearError("finance-lunas-proof");
    try {
      setIsUploadingLunasProof(true);
      toast.info(`Memproses bukti pelunasan ${file.name}...`);
      const processed = await processDocumentUpload(file);
      const uploaded = await documentRepository.uploadDocument(processed.file, {
        orderNo: lunasTargetItem?.orderNo,
        documentType: "BUKTI_PEMBAYARAN",
      });
      setLunasProofPreviewUrl(processed.fileUrl || uploaded.fileUrl || "");
      setLunasProof({
        fileName: processed.fileName,
        fileType: processed.fileType,
        fileUrl: uploaded.fileUrl,
        fileSize: formatFileSize(processed.fileSize),
        documentId: uploaded.id,
        uploadedAt: new Date().toISOString(),
      });
      toast.success(`Bukti pelunasan ${processed.fileName} berhasil diunggah.`);
    } catch (err: any) {
      const classified = actionFeedback.setError("finance-lunas-proof", err, {
        actionLabel: "mengunggah bukti pelunasan",
      });
      toast.error(classified.message);
    } finally {
      lunasUploadRef.current = false;
      setIsUploadingLunasProof(false);
      e.target.value = "";
    }
  };

  const handleUploadCashbackProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || cashbackUploadRef.current) return;
    cashbackUploadRef.current = true;
    actionFeedback.clearError("finance-cashback-proof");
    try {
      setIsUploadingCashbackProof(true);
      toast.info(`Memproses bukti pencairan ${file.name}...`);
      const processed = await processDocumentUpload(file);
      const uploaded = await documentRepository.uploadDocument(processed.file, {
        orderNo: cashbackTargetItem?.orderNo,
        documentType: "BUKTI_CASHBACK",
      });
      setCashbackProof({
        fileName: processed.fileName,
        fileType: processed.fileType,
        fileUrl: uploaded.fileUrl,
        fileSize: formatFileSize(processed.fileSize),
        documentId: uploaded.id,
        uploadedAt: new Date().toISOString(),
      });
      toast.success(`Bukti pencairan ${processed.fileName} berhasil diunggah.`);
    } catch (err: any) {
      const classified = actionFeedback.setError("finance-cashback-proof", err, {
        actionLabel: "mengunggah bukti pencairan",
      });
      toast.error(classified.message);
    } finally {
      cashbackUploadRef.current = false;
      setIsUploadingCashbackProof(false);
      e.target.value = "";
    }
  };

  // Profit Payment Method & Date Filters (Requirement 2)
  const [profitPaymentFilter, setProfitPaymentFilter] = useState("ALL");
  const [profitStartDate, setProfitStartDate] = useState("");
  const [profitEndDate, setProfitEndDate] = useState("");
  const [profitPengurusanFilter, setProfitPengurusanFilter] = useState("ALL");

  const [cashbackPenerima, setCashbackPenerima] = useState("");
  const [belumBayarFilter, setBelumBayarFilter] = useState<"ALL" | "BELUM" | "KURANG">("ALL");

  // Kas Messenger & Reimbursement Review/Payout States
  const [kasMessengerView, setKasMessengerView] = useState<"buku-kas" | "reimbursement">("buku-kas");
  const [reimbFilterStatus, setReimbFilterStatus] = useState<string>("ALL");
  const [reimbFilterMessenger, setReimbFilterMessenger] = useState<string>("ALL");
  const [reimbSearchQuery, setReimbSearchQuery] = useState<string>("");

  const [reviewTarget, setReviewTarget] = useState<ReimbursementRequest | null>(null);
  const [reviewApprovedAmount, setReviewApprovedAmount] = useState<string>("");
  const [reviewNotes, setReviewNotes] = useState<string>("");
  const [isSubmittingReview, setIsSubmittingReview] = useState<boolean>(false);

  const [previewReceiptDoc, setPreviewReceiptDoc] = useState<{ url: string; title: string } | null>(null);
  const [deleteCashbackHistoryTarget, setDeleteCashbackHistoryTarget] = useState<any | null>(null);
  const [isDeletingCashbackHistory, setIsDeletingCashbackHistory] = useState<boolean>(false);

  const handleOpenCashbackConfirm = async (item: any) => {
    if (cashbackOpeningRef.current) return;
    if (item.isPayoutGated) {
      const gatingReason =
        item.payoutGatingReason || (!item.hasFinalCost ? "Biaya Final Belum Ada" : "Menunggu persetujuan Supervisi (Stage 6)");
      toast.warning(`Pencairan belum dapat diproses: ${gatingReason}`);
      return;
    }
    const isAlreadyPaid =
      item.status === "Dibayar" ||
      item.cashbackStatus === "REALIZED" ||
      item.refundStatus === "PROCESSED";
    if (isAlreadyPaid) {
      toast.info(`Cashback untuk ${item.orderNo || item.invoice} sudah berstatus Dibayar.`);
      return;
    }

    actionFeedback.clearByPrefix("finance-cashback-");
    setCashbackUnknownOutcome(false);
    setCashbackTargetItem(item);
    const amount = Number(item.nominalKelebihan || item.jumlahCashback || 0);
    setCashbackAmount(amount);
    setCashbackPenerima(item.customer || "Konsumen");
    const today = new Date().toISOString().split("T")[0];
    setCashbackDate(today);
    setIsCashbackToday(true);

    const initialPm = activeMethods.find((m) => m.nama_metode?.trim());

    setCashbackMethodId(initialPm?.id || "");
    setCashbackMethod(initialPm?.nama_metode || "");
    setCashbackProof(null);

    cashbackOpeningRef.current = true;
    try {
      // DEF-FIN-005 Intent Lifecycle: Check for unresolved intent or strict 7-attribute server reconciliation
      const unresolved = payoutIntentManager.getUnresolvedIntent(item.id);
      if (unresolved && Array.isArray(item.payoutHistory)) {
        const reconciled = payoutIntentManager.reconcileWithInvoice(item.id, item.payoutHistory);
        if (reconciled) {
          toast.success("Transaksi pencairan sebelumnya telah berhasil dibukukan di server.");
          setCashbackTargetItem(null);
          return;
        }
      }

      const intent = await payoutIntentManager.getOrCreateIntentAsync(item.id, amount);
      setCashbackIdempotencyKey(intent.idempotencyKey);
      if (intent.status === "UNKNOWN_OUTCOME") {
        setCashbackUnknownOutcome(true);
        if (intent.nominal) {
          setCashbackAmount(intent.nominal);
        }
      }
    } catch (err: any) {
      const classified = actionFeedback.setError("finance-cashback-submit", err, {
        actionLabel: "menyiapkan pencairan cashback",
      });
      toast.error(classified.message);
    } finally {
      cashbackOpeningRef.current = false;
    }
  };

  const handleOpenEditCashback = (item: any) => {
    actionFeedback.clearError("finance-cashback-edit");
    setEditingCashbackItem(item);
    setEditingCashbackForm({
      orderNo: item.orderNo || item.invoice || "",
      nopol: item.nopol || "",
      customer: item.customer || "",
      phone: item.phone || item.noHp || "",
      tanggalMasukBerkas: item.tanggalMasukBerkas || item.tanggal || "",
      totalTagihan: Number(item.totalTagihan || 0),
      uangMasuk: Number(item.uangMasuk ?? item.terbayar ?? 0),
      nominalKelebihan: Number(item.nominalKelebihan ?? item.jumlahCashback ?? 0),
      status: item.status || "Pending",
      alasanPending: item.alasanPending || item.alasan || "",
    });
  };

  const handleSaveEditCashback = async () => {
    if (!editingCashbackItem || cashbackEditRef.current) return;
    actionFeedback.clearError("finance-cashback-edit");

    const trimmedCustomer = String(editingCashbackForm.customer || "").trim();
    const trimmedNopol = String(editingCashbackForm.nopol || "").trim();
    const totalTagihanNum = Number(editingCashbackForm.totalTagihan);
    const uangMasukNum = Number(editingCashbackForm.uangMasuk);
    const nominalKelebihanNum = Number(editingCashbackForm.nominalKelebihan);

    if (!trimmedCustomer) {
      const err = new ActionApiError(400, "VALIDATION_ERROR", "Nama customer wajib diisi.", { field: "customer" });
      const classified = actionFeedback.setError("finance-cashback-edit", err);
      toast.error(classified.message);
      return;
    }
    if (!trimmedNopol) {
      const err = new ActionApiError(400, "VALIDATION_ERROR", "Nomor polisi kendaraan wajib diisi.", { field: "nopol" });
      const classified = actionFeedback.setError("finance-cashback-edit", err);
      toast.error(classified.message);
      return;
    }
    if (
      Number.isNaN(totalTagihanNum) ||
      Number.isNaN(uangMasukNum) ||
      Number.isNaN(nominalKelebihanNum) ||
      totalTagihanNum < 0 ||
      uangMasukNum < 0 ||
      nominalKelebihanNum < 0
    ) {
      const err = new ActionApiError(
        400,
        "VALIDATION_ERROR",
        "Nominal tagihan, uang masuk, dan kelebihan bayar tidak boleh bernilai negatif."
      );
      const classified = actionFeedback.setError("finance-cashback-edit", err);
      toast.error(classified.message);
      return;
    }

    const isPaid =
      editingCashbackItem.status === "Dibayar" ||
      editingCashbackItem.cashbackStatus === "REALIZED" ||
      editingCashbackItem.refundStatus === "PROCESSED";
    const origTagihan = Number(editingCashbackItem.totalTagihan || 0);
    const origMasuk = Number(editingCashbackItem.uangMasuk ?? editingCashbackItem.terbayar ?? 0);
    const origKelebihan = Number(editingCashbackItem.nominalKelebihan ?? editingCashbackItem.jumlahCashback ?? 0);
    const origStatus = editingCashbackItem.status || "Pending";
    const hasFinancialChange =
      !isPaid &&
      (totalTagihanNum !== origTagihan ||
        uangMasukNum !== origMasuk ||
        nominalKelebihanNum !== origKelebihan ||
        String(editingCashbackForm.status || "Pending") !== origStatus);

    const validOrderNo =
      editingCashbackItem.orderNo && editingCashbackItem.orderNo !== "-" ? String(editingCashbackItem.orderNo) : "";

    cashbackEditRef.current = true;
    try {
      setIsSavingEditCashback(true);

      if (hasFinancialChange) {
        throw new ActionApiError(
          422,
          "BUSINESS_RULE_VIOLATION",
          "Perubahan nilai Total Tagihan, Uang Masuk, Kelebihan Bayar, atau Status cashback belum dapat disimpan dari formulir ini karena endpoint pembaruan finansial invoice belum tersedia di server. Gunakan aksi Cairkan / Void atau ubah biaya dari modul Order."
        );
      }
      if (!validOrderNo) {
        throw new ActionApiError(
          422,
          "BUSINESS_RULE_VIOLATION",
          "Transaksi ini belum terhubung ke Nomor Order di server sehingga perubahan data tidak dapat disimpan permanen."
        );
      }

      const orderUpdated = await orderStore.updateOrderAsync(validOrderNo, {
        customer: trimmedCustomer,
        nomorHP: String(editingCashbackForm.phone || "").trim(),
        nopol: trimmedNopol.toUpperCase(),
        tanggalMasukBerkas: editingCashbackForm.tanggalMasukBerkas,
        alasanPending: editingCashbackForm.alasanPending,
        alasan_pending: editingCashbackForm.alasanPending,
      });

      if (!orderUpdated) {
        throw new ActionApiError(404, "NOT_FOUND", `Data order ${validOrderNo} tidak ditemukan di server.`);
      }

      const updates: any = {
        nopol: trimmedNopol.toUpperCase(),
        customer: trimmedCustomer,
        phone: String(editingCashbackForm.phone || "").trim(),
        tanggalMasukBerkas: editingCashbackForm.tanggalMasukBerkas,
        alasan_pending: editingCashbackForm.alasanPending,
        alasan: editingCashbackForm.alasanPending,
      };

      updateInvoice(editingCashbackItem.id, updates);

      toast.success(`Perubahan transaksi ${editingCashbackItem.orderNo || editingCashbackItem.invoice} berhasil disimpan.`);
      setEditingCashbackItem(null);
    } catch (err: any) {
      const classified = actionFeedback.setError("finance-cashback-edit", err, {
        entityLabel: editingCashbackItem.orderNo || editingCashbackItem.invoice,
        actionLabel: "menyimpan perubahan transaksi",
      });
      toast.error(classified.message);
    } finally {
      cashbackEditRef.current = false;
      setIsSavingEditCashback(false);
    }
  };

  const handleConfirmCashbackPayment = async () => {
    if (!cashbackTargetItem || cashbackSubmittingRef.current) return;
    actionFeedback.clearError("finance-cashback-submit");

    if (cashbackTargetItem.isPayoutGated) {
      const gatingReason =
        cashbackTargetItem.payoutGatingReason ||
        (!cashbackTargetItem.hasFinalCost ? "Biaya Final Belum Ada" : "Menunggu persetujuan Supervisi (Stage 6)");
      const err = new ActionApiError(422, "SUPERVISI_NOT_APPROVED", `Pencairan belum dapat diproses: ${gatingReason}.`);
      const classified = actionFeedback.setError("finance-cashback-submit", err);
      toast.error(classified.message);
      return;
    }

    const isAlreadyPaid =
      cashbackTargetItem.status === "Dibayar" ||
      cashbackTargetItem.cashbackStatus === "REALIZED" ||
      cashbackTargetItem.refundStatus === "PROCESSED";
    if (isAlreadyPaid) {
      const err = new ActionApiError(
        409,
        "ALREADY_PROCESSED",
        `Cashback untuk transaksi ${cashbackTargetItem.orderNo || cashbackTargetItem.invoice} sudah berstatus Dibayar.`
      );
      const classified = actionFeedback.setError("finance-cashback-submit", err);
      toast.error(classified.message);
      return;
    }

    const maxAvailable = Number(cashbackTargetItem.nominalKelebihan || cashbackTargetItem.jumlahCashback || 0);
    const amount = Number(cashbackAmount) || 0;
    if (amount <= 0) {
      const err = new ActionApiError(400, "VALIDATION_ERROR", "Nominal yang dicairkan harus bernilai positif (lebih besar dari Rp 0).");
      const classified = actionFeedback.setError("finance-cashback-submit", err);
      toast.error(classified.message);
      return;
    }
    if (amount > maxAvailable && maxAvailable > 0) {
      const err = new ActionApiError(
        422,
        "EXCEEDS_LIMIT",
        `Nominal yang dicairkan tidak boleh melebihi saldo yang berhak dicairkan (${formatRupiah(maxAvailable)}).`
      );
      const classified = actionFeedback.setError("finance-cashback-submit", err);
      toast.error(classified.message);
      return;
    }
    if (!cashbackDate || !cashbackDate.trim()) {
      const err = new ActionApiError(400, "VALIDATION_ERROR", "Tanggal pengeluaran kas wajib diisi.", { field: "tanggal" });
      const classified = actionFeedback.setError("finance-cashback-submit", err);
      toast.error(classified.message);
      return;
    }

    const matchedCashbackMethod = cashbackMethodId
      ? paymentMethodStore.getAll().find((m) => m.id === cashbackMethodId)
      : undefined;
    if (!matchedCashbackMethod) {
      const err = new ActionApiError(
        400,
        "VALIDATION_ERROR",
        "Metode pembayaran keluar wajib dipilih dari Master Data."
      );
      const classified = actionFeedback.setError("finance-cashback-submit", err);
      toast.error(classified.message);
      return;
    }
    if (matchedCashbackMethod.status === "Nonaktif") {
      const err = new ActionApiError(
        422,
        "PAYMENT_METHOD_INACTIVE",
        `Metode pembayaran "${matchedCashbackMethod.nama_metode}" berstatus Nonaktif dan tidak dapat digunakan untuk pencairan.`
      );
      const classified = actionFeedback.setError("finance-cashback-submit", err);
      toast.error(classified.message);
      return;
    }

    const isCashbackCash = isCashPaymentMethodRow(matchedCashbackMethod);

    if (!cashbackProof || (!cashbackProof.fileUrl && !cashbackProof.documentId)) {
      const err = new ActionApiError(
        400,
        "VALIDATION_ERROR",
        "Bukti pencairan / transfer wajib diunggah sebelum konfirmasi pencairan."
      );
      actionFeedback.setError("finance-cashback-proof", err);
      const classified = actionFeedback.setError("finance-cashback-submit", err);
      toast.error(classified.message);
      return;
    }

    cashbackSubmittingRef.current = true;
    try {
      setIsSubmittingCashback(true);
      const isOverpaymentOnly = cashbackTargetItem.nominalKelebihan > 0 && (cashbackTargetItem.nominalKomisi || 0) === 0;
      const paymentType = isOverpaymentOnly ? "KELEBIHAN" : ((cashbackTargetItem.nominalKomisi || 0) > 0 && (cashbackTargetItem.nominalKelebihan || 0) === 0 ? "KOMISI" : "ALL");

      let key = cashbackIdempotencyKey;
      if (!key) {
        const intent = await payoutIntentManager.getOrCreateIntentAsync(cashbackTargetItem.id, amount, paymentType);
        key = intent.idempotencyKey;
        setCashbackIdempotencyKey(key);
      }
      payoutIntentManager.markInFlight(cashbackTargetItem.id, { nominal: amount, paymentType });
      const expectedVersion = Number(cashbackTargetItem.payoutVersion ?? (cashbackTargetItem.payoutHistory || []).length);
      const resolvedBankLabel = isCashbackCash
        ? "Tunai"
        : (matchedCashbackMethod?.bank || cashbackMethod || "Transfer Bank");
      const resolvedNoRek = isCashbackCash ? "" : (matchedCashbackMethod?.nomor_rekening || "");
      const resolvedNamaRek = isCashbackCash
        ? ""
        : (matchedCashbackMethod?.nama_rekening || cashbackPenerima || cashbackTargetItem.customer || "Konsumen");
      const ok = await processCashbackPayment(cashbackTargetItem.id, {
        processedBy: "Finance Admin",
        paymentType,
        expectedVersion,
        penerima: cashbackPenerima || cashbackTargetItem.customer || "Konsumen",
        tanggal: cashbackDate || new Date().toISOString().split("T")[0],
        bank: resolvedBankLabel,
        noRekening: resolvedNoRek,
        namaRekening: resolvedNamaRek,
        nominal: amount,
        bukti: cashbackProof.fileUrl,
        buktiPembayaran: cashbackProof,
        paymentMethodId: matchedCashbackMethod?.id || cashbackMethodId || undefined,
        paymentMethod: cashbackMethod,
        idempotencyKey: key,
      });

      if (ok) {
        payoutIntentManager.markDefinitiveSuccess(cashbackTargetItem.id);
        setCashbackUnknownOutcome(false);
        toast.success(
          `Cashback Berhasil Diproses: Pencairan dana untuk ${cashbackTargetItem.orderNo || cashbackTargetItem.invoice} sebesar ${formatRupiah(amount)} berhasil dicatat ke Kas Kantor & Riwayat Cashback.`
        );

        const voucherPayload = {
          orderNo: cashbackTargetItem.orderNo || cashbackTargetItem.invoice || `ORD-${cashbackTargetItem.id}`,
          invoiceNo: cashbackTargetItem.invoice || cashbackTargetItem.invoiceNo || (cashbackTargetItem.orderNo ? `INV/${cashbackTargetItem.orderNo.replace(/^ORD-/, "")}` : `INV-${cashbackTargetItem.id}`),
          voucherNo: `VCR-REF/${(cashbackTargetItem.orderNo || `ORD-${cashbackTargetItem.id}`).replace(/^ORD-/, "")}`,
          customer: cashbackTargetItem.customer || "Konsumen",
          phone: cashbackTargetItem.phone || cashbackTargetItem.nomorHp || "",
          nopol: cashbackTargetItem.nopol || "-",
          layanan: cashbackTargetItem.pengurusan || (cashbackTargetItem as any).jenisLayanan || "Pengurusan Dokumen Kendaraan",
          tanggal: cashbackDate || new Date().toISOString().split("T")[0],
          metode: cashbackMethod,
          bank: resolvedBankLabel,
          noRekening: resolvedNoRek,
          namaRekening: resolvedNamaRek || cashbackPenerima || cashbackTargetItem.customer || "Konsumen",
          nominal: amount,
          catatan: "Pengembalian kelebihan bayar customer",
          approvedBy: "Supervisor Finansial",
          kasirName: "Kasir SUN89",
          buktiPencairan: cashbackProof,
        };
        setPrintVoucherData(voucherPayload);

        // Authoritative store & DB refresh updates item status to "Dibayar" / REALIZED
        setCashbackTargetItem(null);
        setCashbackProof(null);
        setCashbackIdempotencyKey("");
      } else {
        const failErr = new ActionApiError(422, "BUSINESS_RULE_VIOLATION", "Gagal memproses pencairan cashback / refund. Periksa kembali data transaksi.");
        payoutIntentManager.markDefinitiveFailed(cashbackTargetItem.id, failErr.message);
        const classified = actionFeedback.setError("finance-cashback-submit", failErr);
        toast.error(classified.message);
      }
    } catch (err: any) {
      const classified = classifyActionError(err, { actionLabel: "mencairkan dana cashback" });
      const isUncertain =
        classified.code === "TIMEOUT" ||
        classified.code === "NETWORK_ERROR" ||
        classified.statusCode === 408 ||
        classified.statusCode === 429 ||
        (classified.statusCode !== undefined && classified.statusCode >= 500) ||
        err?.isDefinitive === false;

      if (!isUncertain) {
        payoutIntentManager.markDefinitiveFailed(cashbackTargetItem.id, classified.message);
        setCashbackUnknownOutcome(false);
        if (err?.errorCode === "CONCURRENT_MODIFICATION" || err?.code === "CONCURRENT_MODIFICATION") {
          const concErr = new ActionApiError(
            409,
            "CONCURRENT_MODIFICATION",
            "Transaksi ditolak: Data invoice telah diperbarui oleh pengguna atau perangkat lain. Data terbaru sedang dimuat ulang."
          );
          actionFeedback.setError("finance-cashback-submit", concErr);
          toast.error(concErr.message);
          financeStore.syncFromRepository();
        } else {
          actionFeedback.setError("finance-cashback-submit", err, { actionLabel: "mencairkan dana cashback" });
          toast.error(classified.message);
        }
      } else {
        payoutIntentManager.markUnknownOutcome(cashbackTargetItem.id, classified.message);
        setCashbackUnknownOutcome(true);
        const uncertainErr = new ActionApiError(
          classified.statusCode || 408,
          classified.code === "NETWORK_ERROR" ? "NETWORK_ERROR" : "TIMEOUT",
          "Gangguan koneksi atau server timeout saat memproses pencairan. Status pencairan BELUM terkonfirmasi (bukan dianggap berhasil ataupun gagal). Kunci idempotensi dipertahankan agar percobaan ulang tidak menyebabkan mutasi kas ganda — silakan periksa status transaksi sebelum mencoba lagi."
        );
        actionFeedback.setError("finance-cashback-submit", uncertainErr);
        toast.warning(uncertainErr.message);
      }
    } finally {
      cashbackSubmittingRef.current = false;
      setIsSubmittingCashback(false);
    }
  };

  const isRowWorkCompleted = (item: any): boolean =>
    String(item?.statusPengerjaan || "").trim().toLowerCase() === "selesai";

  const handleOpenLunasConfirm = (item: any) => {
    const completedWork = isRowWorkCompleted(item);
    // Phase B Gating: Prevent payment if final cost is not set or Supervisi is not approved (unless work status is Selesai)
    if (!completedWork && (item.isPaymentGated || !item.hasFinalCost || !item.isSupervisiApproved || item.costVerificationStatus === "PENDING_VERIFICATION" || item.isDraftEstimate)) {
      const reason = item.costVerificationStatus === "PENDING_VERIFICATION" || item.isDraftEstimate
        ? "Biaya Samsat berstatus Estimasi Sementara dan belum diverifikasi"
        : (item.paymentGatingReason || (!item.hasFinalCost ? "Biaya final belum ditetapkan (Stage 5)" : "Menunggu persetujuan Supervisi (Stage 6)"));
      toast.warning(`Pembayaran tidak dapat diproses: ${reason}.`);
      return;
    }

    const sisa = Number(item.kekurangan ?? item.sisa ?? 0);
    if (item.status === "Lunas" || sisa <= 0) {
      toast.info(`Tagihan ${item.invoice || item.invoiceNo || item.orderNo} sudah berstatus Lunas. Kelebihan bayar dapat dikelola di Cashback Terpending.`);
      return;
    }

    actionFeedback.clearByPrefix("finance-lunas-");
    setLunasUnknownOutcome(false);
    setLunasTargetItem(item);
    setLunasAmount(sisa);
    setLunasDate(new Date().toISOString().split("T")[0]);
    const initialLunasPm = activeMethods.find((m) => m.nama_metode?.trim());
    setLunasMethodId(initialLunasPm?.id || "");
    setLunasMethod(initialLunasPm?.nama_metode || "");
    setLunasProof(null);
    setLunasIdempotencyKey(makeLunasIdempotencyKey(item.id));

    // Fetch previous payment history for this invoice / order (REM-02A Guarded)
    setTargetPayments([]);
    actionFeedback.clearError("finance-lunas-history");
    const validInvoiceNo = extractValidInvoiceNo(item);
    const fallbackPayments = Array.isArray(item.riwayatPembayaran)
      ? item.riwayatPembayaran
      : (Array.isArray(item.paymentRecords) ? item.paymentRecords : []);

    if (validInvoiceNo) {
      setIsLoadingPayments(true);
      const token = localStorage.getItem("auth_token") || localStorage.getItem("sun89_auth_token") || "";
      fetchWithTimeout(
        `${APP_CONFIG.apiBaseUrl}/finance/invoices/${encodeURIComponent(validInvoiceNo)}/payments`,
        {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        },
        10000
      )
        .then(async (res) => {
          if (!res.ok) {
            throw await parseApiErrorResponse(res, "Gagal memuat riwayat pembayaran terbaru dari server.");
          }
          return res.json();
        })
        .then((payload) => {
          actionFeedback.clearError("finance-lunas-history");
          if (payload?.success && Array.isArray(payload.data) && payload.data.length > 0) {
            setTargetPayments(payload.data);
          } else {
            setTargetPayments(fallbackPayments);
          }
        })
        .catch((err) => {
          setTargetPayments(fallbackPayments);
          actionFeedback.setError("finance-lunas-history", err, {
            actionLabel: "memuat riwayat pembayaran",
          });
        })
        .finally(() => {
          setIsLoadingPayments(false);
        });
    } else {
      setTargetPayments(fallbackPayments);
      setIsLoadingPayments(false);
    }
  };

  const handleConfirmLunas = async () => {
    if (!lunasTargetItem || lunasSubmittingRef.current) return;
    actionFeedback.clearError("finance-lunas-submit");

    const completedWork = isRowWorkCompleted(lunasTargetItem);
    // Phase B Gating: Strict UI pre-guard before triggering backend (unless work status is Selesai)
    if (
      !completedWork && (
        lunasTargetItem.isPaymentGated ||
        !lunasTargetItem.hasFinalCost ||
        !lunasTargetItem.isSupervisiApproved ||
        lunasTargetItem.costVerificationStatus === "PENDING_VERIFICATION" ||
        lunasTargetItem.isDraftEstimate
      )
    ) {
      const reason =
        lunasTargetItem.costVerificationStatus === "PENDING_VERIFICATION" || lunasTargetItem.isDraftEstimate
          ? "Biaya Samsat berstatus Estimasi Sementara dan belum diverifikasi"
          : (lunasTargetItem.paymentGatingReason || (!lunasTargetItem.hasFinalCost ? "Biaya final belum ditetapkan (Stage 5)" : "Menunggu persetujuan Supervisi (Stage 6)"));
      const err = new ActionApiError(422, "SUPERVISI_NOT_APPROVED", `Pembayaran ditolak: ${reason}.`);
      const classified = actionFeedback.setError("finance-lunas-submit", err);
      toast.error(classified.message);
      return;
    }

    const payAmount = Number(lunasAmount) || 0;
    const currentSisa = Number(lunasTargetItem.kekurangan ?? lunasTargetItem.sisa ?? 0);
    if (payAmount <= 0) {
      const err = new ActionApiError(400, "VALIDATION_ERROR", "Nominal pembayaran harus lebih besar dari Rp 0.");
      const classified = actionFeedback.setError("finance-lunas-submit", err);
      toast.error(classified.message);
      return;
    }
    if (payAmount > currentSisa) {
      const err = new ActionApiError(
        422,
        "BUSINESS_RULE_VIOLATION",
        `Nominal pembayaran (${formatRupiah(payAmount)}) melebihi sisa tagihan (${formatRupiah(currentSisa)}). Untuk kelebihan bayar, silakan kelola pada alur Cashback / Pengembalian.`
      );
      const classified = actionFeedback.setError("finance-lunas-submit", err);
      toast.error(classified.message);
      return;
    }
    if (!lunasDate || !lunasDate.trim()) {
      const err = new ActionApiError(400, "VALIDATION_ERROR", "Tanggal pembayaran wajib diisi.", { field: "tanggal" });
      const classified = actionFeedback.setError("finance-lunas-submit", err);
      toast.error(classified.message);
      return;
    }

    if (!lunasProof || (!lunasProof.fileUrl && !lunasProof.documentId)) {
      const err = new ActionApiError(
        400,
        "VALIDATION_ERROR",
        "Bukti pembayaran wajib diunggah sebelum menyimpan transaksi."
      );
      actionFeedback.setError("finance-lunas-proof", err);
      const classified = actionFeedback.setError("finance-lunas-submit", err);
      toast.error(classified.message);
      return;
    }

    const matchedLunasMethod =
      (lunasMethodId ? paymentMethodStore.getAll().find((m) => m.id === lunasMethodId) : undefined) ||
      paymentMethodStore.getAll().find((m) => m.nama_metode === lunasMethod);
    if (matchedLunasMethod && matchedLunasMethod.status === "Nonaktif") {
      const err = new ActionApiError(
        422,
        "PAYMENT_METHOD_INACTIVE",
        `Metode pembayaran "${lunasMethod}" berstatus Nonaktif dan tidak dapat digunakan.`
      );
      const classified = actionFeedback.setError("finance-lunas-submit", err);
      toast.error(classified.message);
      return;
    }

    const isLunasCash =
      isCashPaymentString(matchedLunasMethod?.bank || "") ||
      isCashPaymentString(matchedLunasMethod?.nama_metode || lunasMethod);
    const resolvedLunasBank = isLunasCash
      ? "Tunai"
      : matchedLunasMethod?.bank ||
        extractCanonicalBankDisplayName(matchedLunasMethod?.nama_metode || lunasMethod) ||
        lunasMethod;
    const resolvedLunasDisplay = matchedLunasMethod
      ? formatPaymentMethodDisplayLabel(matchedLunasMethod)
      : formatPaymentMethodDisplayLabel(lunasMethod);

    lunasSubmittingRef.current = true;
    try {
      setIsSubmittingLunas(true);
      let key = lunasIdempotencyKey;
      if (!key) {
        key = makeLunasIdempotencyKey(lunasTargetItem.id);
        setLunasIdempotencyKey(key);
      }
      const isFull = payAmount === currentSisa;
      const priorPaid = Number(lunasTargetItem.terbayar ?? lunasTargetItem.dibayar ?? (lunasTargetItem as any).uangMasuk ?? 0);
      const accumulatedPaid = priorPaid + payAmount;
      const newRemaining = Math.max(0, Number(lunasTargetItem.totalTagihan || 0) - accumulatedPaid);
      const ok = await recordPayment(lunasTargetItem.id, payAmount, {
        ...(matchedLunasMethod?.id ? { paymentMethodId: matchedLunasMethod.id } : {}),
        paymentMethod: matchedLunasMethod?.nama_metode || lunasMethod,
        bank: resolvedLunasBank,
        tanggal: lunasDate || new Date().toISOString().split("T")[0],
        buktiPembayaran: lunasProof,
        catatan: `${isFull ? "Pelunasan" : "Pembayaran tambahan"} tagihan ${lunasTargetItem.invoice || lunasTargetItem.invoiceNo || lunasTargetItem.orderNo}`,
        idempotencyKey: key,
        autoVerify: true,
      });
      if (ok) {
        setLunasUnknownOutcome(false);
        actionFeedback.clearByPrefix("finance-lunas-");
        toast.success(
          `Pembayaran ${formatRupiah(payAmount)} untuk ${lunasTargetItem.invoice || lunasTargetItem.invoiceNo || lunasTargetItem.orderNo} (${lunasTargetItem.customer}) berhasil dicatat.`
        );

        const kwitansiPayload = {
          orderNo: lunasTargetItem.orderNo || lunasTargetItem.invoice || `ORD-${lunasTargetItem.id}`,
          invoiceNo: lunasTargetItem.invoice || lunasTargetItem.invoiceNo || (lunasTargetItem.orderNo ? `INV/${lunasTargetItem.orderNo.replace(/^ORD-/, "")}` : `INV-${lunasTargetItem.id}`),
          kwitansiNo: `KW/${(lunasTargetItem.orderNo || `ORD-${lunasTargetItem.id}`).replace(/^ORD-/, "")}/${Date.now().toString().slice(-4)}`,
          customer: lunasTargetItem.customer || "Pelanggan",
          phone: lunasTargetItem.phone || (lunasTargetItem as any).nomorHp || "",
          nopol: lunasTargetItem.nopol || "-",
          layanan: lunasTargetItem.pengurusan || (lunasTargetItem as any).jenisLayanan || "Pengurusan Dokumen Kendaraan",
          samsat:
            (lunasTargetItem as any).samsat ||
            (lunasTargetItem as any).wilayahSamsatAsal ||
            operationalDefaults.defaultSamsatWilayah ||
            "Belum Dikonfigurasi",
          tanggal: lunasDate || new Date().toISOString().split("T")[0],
          nominal: payAmount,
          totalTagihan: Number(lunasTargetItem.totalTagihan || 0),
          totalDibayar: accumulatedPaid,
          sisaTagihan: newRemaining,
          metodePembayaran: resolvedLunasDisplay,
          buktiPembayaran: lunasProof,
          kasirName: "Kasir SUN89",
        };
        setPrintKwitansiData(kwitansiPayload);

        setLunasTargetItem(null);
        setLunasProof(null);
        setLunasIdempotencyKey("");
        setLunasAmount(0);
        setTargetPayments([]);
      } else {
        const failErr = new ActionApiError(422, "BUSINESS_RULE_VIOLATION", "Gagal mencatat pembayaran tagihan. Silakan periksa kembali data transaksi.");
        const classified = actionFeedback.setError("finance-lunas-submit", failErr);
        toast.error(classified.message);
      }
    } catch (err: any) {
      const classified = classifyActionError(err, { actionLabel: "mencatat pembayaran tagihan" });
      const isUncertain =
        classified.code === "TIMEOUT" ||
        classified.code === "NETWORK_ERROR" ||
        classified.statusCode === 408 ||
        classified.statusCode === 429 ||
        (classified.statusCode !== undefined && classified.statusCode >= 500);

      if (isUncertain) {
        setLunasUnknownOutcome(true);
        const uncertainErr = new ActionApiError(
          classified.statusCode || 408,
          classified.code === "NETWORK_ERROR" ? "NETWORK_ERROR" : "TIMEOUT",
          "Gangguan koneksi atau server timeout saat memproses pembayaran. Status pembayaran BELUM terkonfirmasi dan tagihan belum dianggap lunas. Kunci idempotensi tetap dipertahankan — silakan periksa status tagihan sebelum mengirim ulang agar tidak terjadi pencatatan ganda."
        );
        actionFeedback.setError("finance-lunas-submit", uncertainErr);
        toast.warning(uncertainErr.message);
      } else {
        setLunasUnknownOutcome(false);
        const errCode = String(err?.errorCode || err?.code || classified.code);
        if (errCode === "IDEMPOTENCY_CONFLICT") {
          setLunasIdempotencyKey(makeLunasIdempotencyKey(lunasTargetItem.id));
        }
        if (errCode === "INVOICE_ALREADY_PAID" || errCode === "CONCURRENT_MODIFICATION" || classified.code === "CONFLICT") {
          financeStore.syncFromRepository();
        }
        actionFeedback.setError("finance-lunas-submit", err, { actionLabel: "mencatat pembayaran tagihan" });
        toast.error(classified.message);
      }
    } finally {
      lunasSubmittingRef.current = false;
      setIsSubmittingLunas(false);
    }
  };

  // Datasets from central Single Source of Truth
  const {
    tagihanList: tagihanData,
    kasKantorList: kasKantorData,
    kasMessengerList: kasMessengerData,
    pengeluaranList: pengeluaranData,
    profitList: profitData,
    belumBayarList: belumBayarData,
    profitPendingList: profitPendingData,
    cashbackPendingList: cashbackPendingData,
    refundPendingList: refundPendingData = [],
    cashbackHistoryList: cashbackHistoryData = [],
    labaRugiData,
    getCanonicalLabaRugi,
    getCashFlowReconciliation,
    recordPayment,
    resolveInvoice,
    processRefund,
    processCashbackPayment,
    voidInvoicePayment,
    voidCashbackPayout,
    getVoidAuditHistory,
    completeCashback,
    deleteCashbackHistory,
    addInvoice,
    updateInvoice,
    deleteInvoice,
    addKasKantor,
    addKasKantorAsync,
    updateKasKantor,
    deleteKasKantor,
    addKasMessenger,
    addKasMessengerAsync,
    updateKasMessenger,
    deleteKasMessenger,
    addPengeluaran,
    updatePengeluaran,
    deletePengeluaran,
    reimbursements,
    refreshReimbursements,
    reviewReimbursement,
    payReimbursement,
  } = useFinanceStore();

  const currentUser = useMemo(() => {
    try {
      const savedUserStr = localStorage.getItem("auth_user");
      if (savedUserStr) {
        const u = JSON.parse(savedUserStr);
        return {
          role: u.role || "admin",
          userName: u.nama || u.name || "Admin User",
          userId: u.userId || String(u.id || ""),
        };
      }
    } catch {}
    return { role: "admin", userName: "Admin User", userId: "" };
  }, []);

  useEffect(() => {
    if (tab === "kas-messenger") {
      refreshReimbursements();
    }
  }, [tab, refreshReimbursements]);

  // Phase 4B Batch 2C (GAP-FIN-07): Strict RBAC for Void operations matching backend requireRoles
  // Only canonical user.role evaluated against allowed roles; no jabatan inspection, no substring checks, admin strictly excluded
  const canVoidFinancialRecords = useMemo(() => {
    try {
      const savedUserStr = localStorage.getItem("auth_user");
      if (!savedUserStr) return false;
      const user = JSON.parse(savedUserStr);
      const r = String(user?.role || "").trim().toLowerCase();
      const allowedRoles = ["administrator"];
      return allowedRoles.includes(r);
    } catch {
      return false;
    }
  }, []);

  // Invoice A5 Print State (Tahap 1)
  const [printInvoiceData, setPrintInvoiceData] = useState<any | null>(null);

  // Tahap 3: Kwitansi & Voucher Refund State
  const [printKwitansiData, setPrintKwitansiData] = useState<any | null>(null);
  const [printVoucherData, setPrintVoucherData] = useState<any | null>(null);

  // Tahap 2: Void Payment & Cashback State (SPV / Admin Only)
  const [voidTargetPayment, setVoidTargetPayment] = useState<{
    invoiceId: number;
    paymentId: number;
    nominal: number;
    invoiceNo: string;
    orderNo?: string;
  } | null>(null);

  const [voidTargetCashback, setVoidTargetCashback] = useState<{
    invoiceId: number;
    nominal: number;
    orderNo: string;
    customer: string;
  } | null>(null);

  const [voidReasonText, setVoidReasonText] = useState<string>("");
  const [isSubmittingVoid, setIsSubmittingVoid] = useState<boolean>(false);

  // Tahap 4: Void Audit History State
  const [isVoidHistoryOpen, setIsVoidHistoryOpen] = useState<boolean>(false);
  const [voidHistoryData, setVoidHistoryData] = useState<{ payments: any[]; cashbacks: any[] }>({ payments: [], cashbacks: [] });
  const [isLoadingVoidHistory, setIsLoadingVoidHistory] = useState<boolean>(false);
  const [voidHistoryTab, setVoidHistoryTab] = useState<"payments" | "cashbacks">("payments");

  // Send Invoice / Tagihan directly to WhatsApp (Tahap 1)
  const handleSendWhatsAppTagihan = (item: any) => {
    if (!billingProfile.isCompanyApproved || !billingProfile.isBankApproved) {
      toast.error("Profil perusahaan atau rekening utama Invoice Belum Dikonfigurasi / menunggu persetujuan SSOT di Settings.");
      return;
    }
    const phone = item.nomorHP || item.noHp || item["No HP / WhatsApp"] || item.phone || "";
    const customer = item["Nama Customer"] || item.customer || "Pelanggan";
    const orderNo = item.orderNo || item["Nomor Order"] || item["No Order"] || (typeof item.id === "string" && item.id.startsWith("ord:") ? item.id.slice(4) : (item["No Invoice"] || `ORD-${item.id || "001"}`));
    const nopol = item["Plat No"] || item.nopol || "-";
    const layanan = item["Jenis Pengurusan"] || item.layanan || item.jenisLayanan || "Pengurusan Dokumen Kendaraan";
    const sisa = Number(item["Sisa Tagihan"] ?? item.Kekurangan ?? item.sisaTagihan ?? item.sisa ?? item.kurang ?? item.kekurangan ?? 0);

    if (!phone || !phone.trim() || phone === "-") {
      toast.warning(`Nomor WhatsApp tidak ditemukan pada data transaksi ${orderNo}.`);
      return;
    }
    let cleanPhone = phone.replace(/[^0-9]/g, "");
    if (cleanPhone.startsWith("0")) {
      cleanPhone = "62" + cleanPhone.slice(1);
    } else if (cleanPhone.startsWith("8")) {
      cleanPhone = "62" + cleanPhone;
    }
    const isPartial = Boolean(
      item.isDraftEstimate ||
      item.is_draft_estimate ||
      item.costVerificationStatus === "PENDING_VERIFICATION" ||
      item.cost_verification_status === "PENDING_VERIFICATION" ||
      (item.order && (item.order.costCompletenessStatus === "PARTIAL_ESTIMATE" || !item.order.isCostVerified))
    );
    const messageText = isPartial
      ? `Halo ${customer},

Kami dari ${billingProfile.companyName} menginformasikan estimasi biaya sementara untuk pengurusan ${layanan} (No. Polisi: ${String(nopol).toUpperCase()}, Order: ${orderNo}) sebesar ${formatRupiah(item.totalTagihan || item.totalBiaya || sisa)}.

*Perhatian:*
Nominal di atas merupakan ESTIMASI SEMENTARA dan bukan tagihan final. Biaya final Samsat akan kami konfirmasikan kembali setelah verifikasi resmi berkas di Samsat.

Rekening Resmi Pembayaran:
${billingProfile.bankName}: ${billingProfile.accountNumber}
a/n ${billingProfile.accountHolder} (${billingProfile.companyName})

Terima kasih atas kepercayaan Anda.`
      : `Halo ${customer},

kami dari ${billingProfile.companyName} menginformasikan tagihan pengurusan ${layanan} (No. Polisi: ${String(nopol).toUpperCase()}, Order: ${orderNo}) memiliki sisa tagihan sebesar ${formatRupiah(sisa)}.

Rekening Resmi Pembayaran:
${billingProfile.bankName}: ${billingProfile.accountNumber}
a/n ${billingProfile.accountHolder} (${billingProfile.companyName})

Mohon konfirmasi jadwal pelunasan.
Terima kasih.`;
    const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
    window.open(waUrl, "_blank");
    toast.success(`Membuka WhatsApp untuk mengirim tagihan ke ${customer} (${phone})`);
  };

  // Kirim WhatsApp untuk Konfirmasi / Bukti Pencairan Cashback
  const handleSendWhatsAppCashback = (item: any) => {
    if (!billingProfile.isCompanyApproved) {
      toast.error("Profil perusahaan Belum Dikonfigurasi / menunggu persetujuan SSOT di Settings.");
      return;
    }
    const phone = item.phone || item.nomorHp || item.nomorHP || item.noHp || item["No HP / WhatsApp"] || "";
    const customer = item.customer || item["Nama Customer"] || "Pelanggan";
    const orderNo = item.orderNo || item.invoice || `ORD-${item.id}`;
    const nopol = item.nopol || "-";
    const nominal = Number(item.nominalKelebihan || item.jumlahCashback || item.overpayment || 0);
    const isPaid =
      item.status === "Dibayar" ||
      item.cashbackStatus === "REALIZED" ||
      item.refundStatus === "PROCESSED";

    if (!phone || !phone.trim() || phone === "-") {
      toast.warning(`Nomor WhatsApp tidak ditemukan pada data transaksi ${orderNo}.`);
      return;
    }
    let cleanPhone = phone.replace(/[^0-9]/g, "");
    if (cleanPhone.startsWith("0")) {
      cleanPhone = "62" + cleanPhone.slice(1);
    } else if (cleanPhone.startsWith("8")) {
      cleanPhone = "62" + cleanPhone;
    }
    const messageText = isPaid
      ? `Halo ${customer},

Kami dari ${billingProfile.companyName} menginformasikan bahwa pengembalian dana/cashback sebesar ${formatRupiah(nominal)} untuk transaksi pengurusan ${orderNo} (${nopol}) telah berhasil dicairkan.

Terima kasih atas kepercayaan Anda menggunakan layanan ${billingProfile.companyName}.`
      : `Halo ${customer},

Kami dari ${billingProfile.companyName} menginformasikan bahwa terdapat dana lebih/cashback sebesar ${formatRupiah(nominal)} untuk transaksi pengurusan ${orderNo} (${nopol}) yang siap dicairkan.

Mohon konfirmasi rekening tujuan pencairan Anda.
Terima kasih.`;
    const waUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(messageText)}`;
    window.open(waUrl, "_blank");
    toast.success(`Membuka WhatsApp untuk konfirmasi cashback ke ${customer} (${phone})`);
  };

  // Void Payment Execution (Tahap 2)
  const handleConfirmVoidPayment = async () => {
    if (!voidTargetPayment || voidPaymentRef.current) return;
    actionFeedback.clearError("finance-payment-void");
    if (!voidReasonText || voidReasonText.trim().length < 10) {
      const err = new ActionApiError(400, "VALIDATION_ERROR", "Alasan pembatalan (Void) wajib diisi minimal 10 karakter sebagai bukti audit.");
      const classified = actionFeedback.setError("finance-payment-void", err);
      toast.error(classified.message);
      return;
    }
    voidPaymentRef.current = true;
    try {
      setIsSubmittingVoid(true);
      await voidInvoicePayment(voidTargetPayment.invoiceId, voidTargetPayment.paymentId, voidReasonText.trim());
      toast.success(`Pembayaran ${formatRupiah(voidTargetPayment.nominal)} berhasil dibatalkan (Void) dan saldo kas disesuaikan.`);
      setVoidTargetPayment(null);
      setVoidReasonText("");

      if (lunasTargetItem) {
        const validInvoiceNo = extractValidInvoiceNo(lunasTargetItem);
        if (validInvoiceNo) {
          const token = localStorage.getItem("auth_token") || localStorage.getItem("sun89_auth_token") || "";
          const res = await fetchWithTimeout(
            `${APP_CONFIG.apiBaseUrl}/finance/invoices/${encodeURIComponent(validInvoiceNo)}/payments`,
            { headers: token ? { Authorization: `Bearer ${token}` } : {} },
            10000
          );
          if (res.ok) {
            const payload = await res.json();
            if (payload?.success && Array.isArray(payload.data)) {
              setTargetPayments(payload.data);
            }
          }
        }
      }
    } catch (err: any) {
      const classified = actionFeedback.setError("finance-payment-void", err, {
        actionLabel: "membatalkan transaksi pembayaran",
      });
      toast.error(classified.message);
    } finally {
      voidPaymentRef.current = false;
      setIsSubmittingVoid(false);
    }
  };

  // Void Cashback Payout Execution (Tahap 2)
  const handleConfirmVoidCashback = async () => {
    if (!voidTargetCashback || voidCashbackRef.current) return;
    actionFeedback.clearError("finance-cashback-void");
    if (!voidReasonText || voidReasonText.trim().length < 10) {
      const err = new ActionApiError(400, "VALIDATION_ERROR", "Alasan pembatalan (Void) wajib diisi minimal 10 karakter sebagai bukti audit.");
      const classified = actionFeedback.setError("finance-cashback-void", err);
      toast.error(classified.message);
      return;
    }
    voidCashbackRef.current = true;
    try {
      setIsSubmittingVoid(true);
      await voidCashbackPayout(voidTargetCashback.invoiceId, voidReasonText.trim());
      toast.success(`Pencairan cashback untuk ${voidTargetCashback.orderNo} berhasil dibatalkan (Void) dan kas kantor dikembalikan.`);
      actionFeedback.clearError("finance-cashback-void");
      setVoidTargetCashback(null);
      setVoidReasonText("");
    } catch (err: any) {
      const classified = actionFeedback.setError("finance-cashback-void", err, {
        entityLabel: voidTargetCashback.orderNo,
        actionLabel: "membatalkan pencairan cashback",
      });
      toast.error(classified.message);
    } finally {
      voidCashbackRef.current = false;
      setIsSubmittingVoid(false);
    }
  };

  // Tahap 4: Fetch SPV Void Audit History
  const handleOpenVoidHistory = async () => {
    setIsVoidHistoryOpen(true);
    setIsLoadingVoidHistory(true);
    try {
      const history = await getVoidAuditHistory();
      setVoidHistoryData(history || { payments: [], cashbacks: [] });
    } catch (err: any) {
      const classified = classifyActionError(err, { actionLabel: "memuat log audit pembatalan" });
      toast.error(classified.message);
    } finally {
      setIsLoadingVoidHistory(false);
    }
  };

  // Reusable Dialog Renderers
  const renderKwitansiModal = () => (
    <KwitansiA5Dialog
      open={!!printKwitansiData}
      onOpenChange={(open) => {
        if (!open) setPrintKwitansiData(null);
      }}
      data={printKwitansiData}
    />
  );

  const renderVoucherModal = () => (
    <VoucherRefundDialog
      open={!!printVoucherData}
      onOpenChange={(open) => {
        if (!open) setPrintVoucherData(null);
      }}
      data={printVoucherData}
    />
  );

  const renderVoidHistoryModal = () => (
    <Dialog open={isVoidHistoryOpen} onOpenChange={setIsVoidHistoryOpen}>
      <DialogContent className="border-border sm:max-w-4xl max-h-[90vh] overflow-y-auto bg-card">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-destructive/10 flex items-center justify-center text-destructive">
                <History className="w-4 h-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-semibold text-foreground">
                  Log Audit Pembatalan Transaksi (Void & Storno Kas)
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Catatan pembatalan transaksi oleh SPV / Admin dengan pembukuan jurnal pembalik otomatis
                </DialogDescription>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleOpenVoidHistory}
              disabled={isLoadingVoidHistory}
              className="h-7 text-xs px-2.5 gap-1 border-border"
            >
              {isLoadingVoidHistory ? <Loader2 className="w-3 h-3 animate-spin" /> : <History className="w-3 h-3" />}
              <span>Segarkan</span>
            </Button>
          </div>
        </DialogHeader>

        <div className="space-y-3 pt-2">
          <div className="flex items-center gap-2 border-b border-border pb-2">
            <button
              type="button"
              onClick={() => setVoidHistoryTab("payments")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                voidHistoryTab === "payments"
                  ? "bg-destructive/10 text-destructive border border-destructive/20"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Void Pembayaran Invoice ({voidHistoryData.payments?.length || 0})
            </button>
            <button
              type="button"
              onClick={() => setVoidHistoryTab("cashbacks")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                voidHistoryTab === "cashbacks"
                  ? "bg-destructive/10 text-destructive border border-destructive/20"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Void Pencairan Cashback ({voidHistoryData.cashbacks?.length || 0})
            </button>
          </div>

          {isLoadingVoidHistory ? (
            <div className="p-8 flex flex-col items-center justify-center gap-2 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <p className="text-xs">Memuat catatan log audit void...</p>
            </div>
          ) : voidHistoryTab === "payments" ? (
            voidHistoryData.payments && voidHistoryData.payments.length > 0 ? (
              <div className="border border-border rounded-lg overflow-hidden">
                <Table
                  containerClassName="overflow-x-auto overflow-y-auto max-h-[48vh]"
                  className="finance-table text-xs"
                >
                  <TableHeader className="finance-table__header sticky top-0 z-10 bg-card border-b border-border text-[11px] font-semibold text-muted-foreground">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="py-2 px-2.5 h-auto">Waktu Void</TableHead>
                      <TableHead className="py-2 px-2.5 h-auto">No. Invoice / Order</TableHead>
                      <TableHead className="py-2 px-2.5 h-auto">Customer</TableHead>
                      <TableHead className="py-2 px-2.5 h-auto text-right">Nominal Void</TableHead>
                      <TableHead className="py-2 px-2.5 h-auto">Dibatalkan Oleh</TableHead>
                      <TableHead className="py-2 px-2.5 h-auto">Alasan Pembatalan</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="finance-table__body divide-y divide-border">
                    {voidHistoryData.payments.map((p: any, idx: number) => (
                      <TableRow key={p.payment_id || idx} className="hover:bg-muted/20">
                        <TableCell className="py-2 px-2.5 text-[11px] font-mono text-muted-foreground whitespace-nowrap">
                          {p.voided_at || "-"}
                        </TableCell>
                        <TableCell className="py-2 px-2.5 font-mono font-semibold text-primary">
                          {p.invoice_no || p.order_no || "-"}
                        </TableCell>
                        <TableCell className="py-2 px-2.5 font-medium text-foreground">{p.customer || "-"}</TableCell>
                        <TableCell className="py-2 px-2.5 text-right font-mono font-bold text-destructive">
                          {formatRupiah(p.nominal || 0)}
                        </TableCell>
                        <TableCell className="py-2 px-2.5">
                          <Badge variant="outline" className="text-[11px] font-semibold bg-primary/10 text-primary border-primary/20">
                            {p.voided_by || "Supervisor"}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2 px-2.5 text-muted-foreground max-w-xs truncate" title={p.void_reason}>
                          {p.void_reason || "-"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="border border-dashed border-border rounded-lg">
                <EmptyState
                  className="min-h-[140px] py-6"
                  title="Belum ada riwayat pembatalan pembayaran"
                  description="Belum ada catatan pembatalan pembayaran invoice (Void)."
                />
              </div>
            )
          ) : (
            voidHistoryData.cashbacks && voidHistoryData.cashbacks.length > 0 ? (
              <div className="border border-border rounded-lg overflow-hidden">
                <Table
                  containerClassName="overflow-x-auto overflow-y-auto max-h-[48vh]"
                  className="finance-table text-xs"
                >
                  <TableHeader className="finance-table__header sticky top-0 z-10 bg-card border-b border-border text-[11px] font-semibold text-muted-foreground">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="py-2 px-2.5 h-auto">Waktu Void</TableHead>
                      <TableHead className="py-2 px-2.5 h-auto">Target / Referensi</TableHead>
                      <TableHead className="py-2 px-2.5 h-auto">Dibatalkan Oleh</TableHead>
                      <TableHead className="py-2 px-2.5 h-auto">Role</TableHead>
                      <TableHead className="py-2 px-2.5 h-auto">Alasan Pembatalan / Keterangan</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="finance-table__body divide-y divide-border">
                    {voidHistoryData.cashbacks.map((c: any, idx: number) => (
                      <TableRow key={c.id || idx} className="hover:bg-muted/20">
                        <TableCell className="py-2 px-2.5 text-[11px] font-mono text-muted-foreground whitespace-nowrap">
                          {c.voided_at || "-"}
                        </TableCell>
                        <TableCell className="py-2 px-2.5 font-mono font-semibold text-primary">
                          {c.invoice_no || "-"}
                        </TableCell>
                        <TableCell className="py-2 px-2.5">
                          <Badge variant="outline" className="text-[11px] font-semibold bg-primary/10 text-primary border-primary/20">
                            {c.voided_by || "Supervisor"}
                          </Badge>
                        </TableCell>
                        <TableCell className="py-2 px-2.5 text-[11px] text-muted-foreground uppercase">{c.user_role || "spv"}</TableCell>
                        <TableCell className="py-2 px-2.5 text-muted-foreground max-w-sm truncate" title={c.void_reason}>
                          {c.void_reason || "-"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="border border-dashed border-border rounded-lg">
                <EmptyState
                  className="min-h-[140px] py-6"
                  title="Belum ada riwayat pembatalan cashback"
                  description="Belum ada catatan pembatalan pencairan cashback (Void)."
                />
              </div>
            )
          )}
        </div>

        <DialogFooter className="mt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsVoidHistoryOpen(false)}
            className="h-8 text-xs font-medium"
          >
            Tutup
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  const { category } = useParams<{ category?: string }>();
  const activeCategoryLabel = category && DATA_PENJUALAN_CATEGORIES[category] ? DATA_PENJUALAN_CATEGORIES[category] : "Mutasi LD";

  // Sub-tab Breadcrumb renderer (Global shell header already displays breadcrumbs cleanly below the header)
  const renderSubTabHeader = (_title: string, _description?: string, _subCategory?: string) => {
    return null;
  };

  // If viewing detail, show the detail page (Requirement 18 & 19)
  if (viewingItem) {
    if (viewingItem.subTabTitle?.toLowerCase().includes("kas")) {
      return (
        <CashLedgerDetailPage
          subTabTitle={viewingItem.subTabTitle}
          item={viewingItem.item}
          onBack={handleBackFromDetail}
        />
      );
    }
    return (
      <FinanceDetailPage
        subTabTitle={viewingItem.subTabTitle}
        item={viewingItem.item}
        columns={viewingItem.columns}
        onBack={handleBackFromDetail}
        autoOpenVerifyInitialPayment={viewingItem.autoOpenVerifyInitialPayment}
      />
    );
  }

  // ==========================================
  // 2. SUB-TAB: KAS MESSENGER & REIMBURSEMENT
  // ==========================================
  if (tab === "kas-messenger") {
    const kasMessengerFields: FieldConfig[] = [
      { key: "tanggal", label: "Tanggal", type: "date" },
      { key: "jenis", label: "Jenis transaksi", type: "select", options: ["Petty cash", "Operasional", "Biaya Samsat"] },
      { key: "messenger", label: "Nama messenger", type: "select", options: messengerOptions, placeholder: "Pilih messenger" },
      { key: "orderNo", label: "Nomor Order Terkait (Opsional)", type: "select", options: availableOrderOptions, placeholder: "Pilih order jika terkait berkas" },
      { key: "keterangan", label: "Keterangan", type: "text", placeholder: "Rincian keperluan kas" },
      { key: "in", label: "Kas masuk (in)", type: "number", placeholder: "0" },
      { key: "out", label: "Kas keluar (out)", type: "number", placeholder: "0" },
      { key: "reason", label: "Alasan Perubahan", type: "text", placeholder: "Jelaskan alasan koreksi (tercatat di audit log)" },
    ];

    const kasMessengerColumns: Column[] = [
      { key: "tanggal", label: "Tanggal", filterable: true, filterType: "text" },
      { 
        key: "jenis", 
        label: "Jenis kas", 
        filterable: true, 
        filterType: "select", 
        filterOptions: ["Petty cash", "Operasional", "Biaya Samsat"],
        render: (val: any) => {
          const str = String(val || "");
          const lower = str.toLowerCase();
          if (lower.includes("petty")) return "Petty cash";
          if (lower.includes("operasional")) return "Operasional";
          if (lower.includes("samsat")) return "Biaya Samsat";
          return str;
        }
      },
      { 
        key: "messenger", 
        label: "Messenger", 
        filterable: true, 
        filterType: "select", 
        filterOptions: messengerOptions 
      },
      { 
        key: "keterangan", 
        label: "Keterangan",
        render: (val: any, row: any) => {
          const reimbId = row.reimbursementId;
          const ordNo = row.orderNo;
          return (
            <div className="flex flex-col gap-1 text-left">
              <span className="text-foreground">{val || "-"}</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {reimbId && (
                  <Badge variant="info" preserveCase className="font-mono">
                    Ref: {reimbId}
                  </Badge>
                )}
                {ordNo && (
                  <Badge variant="neutral" preserveCase className="font-mono">
                    {ordNo}
                  </Badge>
                )}
              </div>
            </div>
          );
        }
      },
      {
        key: "paymentMethod",
        label: "Metode Pembayaran",
        render: (_val: any, row: any) => renderPaymentMethodCell(row),
        exportValue: (_val: any, row: any) => formatPaymentMethodExportText(row),
        sortValue: (row: any) => formatPaymentMethodExportText(row),
      },
      { 
        key: "in", 
        label: "Masuk",
        render: (val: any) => (val > 0 ? <span className="text-emerald-600 font-medium">{formatRupiah(val)}</span> : <span className="text-muted-foreground">—</span>)
      },
      { 
        key: "out", 
        label: "Keluar",
        render: (val: any) => (val > 0 ? <span className="text-rose-600 font-medium">{formatRupiah(val)}</span> : <span className="text-muted-foreground">—</span>)
      },
      { 
        key: "total", 
        label: "Saldo akhir",
        render: (val: any) => <span className="font-semibold text-foreground">{formatRupiah(val)}</span>
      },
      {
        key: "receiptUrl",
        label: "Bukti Struk",
        render: (val: any, row: any) => {
          const url = val || row.receiptUrl;
          if (!url) return <span className="text-muted-foreground text-xs">—</span>;
          return (
            <Button
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs gap-1 text-emerald-600 border-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
              onClick={(e) => {
                e.stopPropagation();
                setPreviewReceiptDoc({
                  url,
                  title: `Bukti Kuitansi ${row.reimbursementId || ""} (${row.messenger})`
                });
              }}
            >
              <Eye className="w-3.5 h-3.5" />
              Foto
            </Button>
          );
        }
      }
    ];

    const totalKasMasuk = kasMessengerData.reduce((acc, item) => acc + item.in, 0);
    const totalKasKeluar = kasMessengerData.reduce((acc, item) => acc + item.out, 0);
    const sisaSaldoMessenger = totalKasMasuk - totalKasKeluar;

    // Reimbursement KPIs
    const pendingReimbList = reimbursements.filter((r) => r.status === "Diajukan" || r.status === "Sedang Ditinjau");
    const approvedReimbList = reimbursements.filter((r) => r.status === "Disetujui");
    const paidReimbList = reimbursements.filter((r) => r.status === "Dibayar");
    const rejectedReimbList = reimbursements.filter((r) => r.status === "Ditolak");

    const totalReimbSubmitted = reimbursements.reduce((acc, r) => acc + (r.amount || 0), 0);
    const totalReimbPending = pendingReimbList.reduce((acc, r) => acc + (r.amount || 0), 0);
    const totalReimbApproved = approvedReimbList.reduce((acc, r) => acc + (r.approvedAmount ?? r.amount ?? 0), 0);
    const totalReimbPaid = paidReimbList.reduce((acc, r) => acc + (r.approvedAmount ?? r.amount ?? 0), 0);

    // Filtered Reimbursements
    const filteredReimbursements = reimbursements.filter((r) => {
      if (reimbFilterStatus !== "ALL" && r.status !== reimbFilterStatus) return false;
      if (reimbFilterMessenger !== "ALL" && r.messengerName !== reimbFilterMessenger) return false;
      if (reimbSearchQuery.trim()) {
        const q = reimbSearchQuery.toLowerCase();
        const matchId = (r.id || "").toLowerCase().includes(q);
        const matchMsg = (r.messengerName || "").toLowerCase().includes(q);
        const matchOrder = (r.orderNo || "").toLowerCase().includes(q);
        const matchNote = (r.note || "").toLowerCase().includes(q);
        const matchCat = (r.category || "").toLowerCase().includes(q);
        if (!matchId && !matchMsg && !matchOrder && !matchNote && !matchCat) return false;
      }
      return true;
    });

    const handleAddSubmit = (rows: any[]) => {
      rows.forEach((row) => {
        addKasMessenger({
          tanggal: row.tanggal || new Date().toLocaleDateString("id-ID"),
          jenis: row.jenis || "Operasional",
          messenger: row.messenger || messengerOptions[0] || "Rudi Hartono",
          keterangan: row.keterangan || "",
          in: parseInt(row.in) || 0,
          out: parseInt(row.out) || 0,
          orderNo: extractOrderNo(row.orderNo),
          total: undefined, // Dihitung otomatis oleh running total sistem
        });
      });
      setIsAdding(false);
      toast.success(`${rows.length} data kas messenger berhasil ditambahkan`);
    };

    const handleOpenReview = (r: ReimbursementRequest) => {
      if (r.status === "Dibayar") {
        toast.info(`Pengajuan ${r.id} sudah dicairkan.`);
        return;
      }
      if (r.status === "Disetujui") {
        toast.info(`Pengajuan ${r.id} sudah disetujui. Silakan klik Cairkan Kas untuk mencairkan.`);
        return;
      }
      setReviewTarget(r);
      setReviewApprovedAmount(String(r.approvedAmount !== undefined ? r.approvedAmount : r.amount));
      setReviewNotes(r.reviewNotes || "");
    };

    const handleConfirmReview = async (decision: "Disetujui" | "Ditolak") => {
      if (!reviewTarget) return;
      if (reviewTarget.status === "Dibayar" || (reviewTarget.status === "Disetujui" && decision === "Disetujui")) {
        toast.error("Pengajuan ini sudah disetujui / dicairkan sebelumnya.");
        setReviewTarget(null);
        return;
      }
      const cleanApproved = parseInt(String(reviewApprovedAmount).replace(/[^0-9]/g, ""), 10) || 0;

      if (decision === "Disetujui") {
        if (cleanApproved <= 0) {
          toast.error("Nominal yang disetujui harus lebih besar dari Rp 0.");
          return;
        }
        if (cleanApproved > reviewTarget.amount) {
          toast.error(`Nominal disetujui tidak boleh melebihi nominal diajukan (${formatRupiah(reviewTarget.amount)}).`);
          return;
        }
        if (cleanApproved < reviewTarget.amount && !reviewNotes.trim()) {
          toast.error("Wajib memberikan catatan/alasan jika nominal yang disetujui lebih kecil dari yang diajukan.");
          return;
        }
      } else if (decision === "Ditolak") {
        if (!reviewNotes.trim()) {
          toast.error("Wajib memberikan catatan/alasan penolakan pengajuan biaya.");
          return;
        }
      }

      setIsSubmittingReview(true);
      try {
        const rejectedAmt = decision === "Disetujui" 
          ? Math.max(0, reviewTarget.amount - cleanApproved) 
          : reviewTarget.amount;
        const approvedAmt = decision === "Disetujui" ? cleanApproved : 0;

        const res = await reviewReimbursement(
          reviewTarget.id,
          decision,
          { role: currentUser.role, userName: currentUser.userName },
          reviewNotes.trim() || undefined,
          approvedAmt,
          rejectedAmt
        );

        if (res.success) {
          toast.success(
            decision === "Disetujui"
              ? `Pengajuan ${reviewTarget.id} berhasil disetujui sebesar ${formatRupiah(approvedAmt)}. Siap dicairkan!`
              : `Pengajuan ${reviewTarget.id} berhasil ditolak.`
          );
          setReviewTarget(null);
          await refreshReimbursements();
        } else {
          toast.error(res.error || "Gagal memperbarui status pengajuan.");
        }
      } catch (err: any) {
        toast.error(err?.message || "Terjadi kesalahan saat memproses review.");
      } finally {
        setIsSubmittingReview(false);
      }
    };

    const handleOpenPayout = (r: ReimbursementRequest) => {
      setPayoutTarget(r);
      const defaultCashPm =
        activeMethods.find((m) => isCashPaymentMethodRow(m)) || activeMethods[0];
      setPayoutMethodId(defaultCashPm?.id || "");
    };

    const handleConfirmPayout = async () => {
      if (!payoutTarget || isSubmittingPayout) return;
      const pickedPm = payoutMethodId
        ? paymentMethodStore.getAll().find((m) => m.id === payoutMethodId)
        : undefined;
      if (!pickedPm) {
        toast.error("Metode pembayaran wajib dipilih dari Master Data.");
        return;
      }
      if (String(pickedPm.status || "").trim().toLowerCase() === "nonaktif") {
        toast.error(`Metode pembayaran "${pickedPm.nama_metode}" berstatus Nonaktif dan tidak dapat digunakan.`);
        return;
      }
      setIsSubmittingPayout(true);
      try {
        const res = await payReimbursement(
          payoutTarget.id,
          { role: currentUser.role, userName: currentUser.userName },
          { paymentMethodId: pickedPm.id, channel: "Kas Messenger" }
        );

        if (res.success) {
          const amt = payoutTarget.approvedAmount || payoutTarget.amount;
          toast.success(
            `Pencairan reimbursement ${payoutTarget.id} sebesar ${formatRupiah(amt)} berhasil dicatat di Kas Messenger!`
          );
          setPayoutTarget(null);
          await refreshReimbursements();
        } else {
          toast.error(res.error || "Gagal memproses pencairan reimbursement.");
        }
      } catch (err: any) {
        toast.error(err?.message || "Terjadi kesalahan saat memproses pencairan.");
      } finally {
        setIsSubmittingPayout(false);
      }
    };

    // Modern modal dialog handles adding kas messenger transactions

    return (
      <div className="flex-1 flex flex-col min-h-0 space-y-4 text-left">
        {renderSubTabHeader("Kas Messenger", "Kelola pencatatan kas petty cash, operasional, dan reimbursement messenger")}

        {/* Level 2 Sub-Nav: Buku Kas vs Pengajuan Biaya Reimbursement */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-2 rounded-xl border border-border shadow-2xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setKasMessengerView("buku-kas")}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 ${
                kasMessengerView === "buku-kas"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Wallet className="w-4 h-4" />
              Buku Kas Messenger ({kasMessengerData.length})
            </button>

            <button
              type="button"
              onClick={() => setKasMessengerView("reimbursement")}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all flex items-center gap-2 ${
                kasMessengerView === "reimbursement"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Receipt className="w-4 h-4" />
              Pengajuan Biaya Operasional ({reimbursements.length})
              {pendingReimbList.length > 0 && (
                <Badge variant="warning" preserveCase className="tabular-nums">
                  {pendingReimbList.length} Menunggu
                </Badge>
              )}
              {approvedReimbList.length > 0 && (
                <Badge variant="success" preserveCase className="tabular-nums">
                  {approvedReimbList.length} Siap Cair
                </Badge>
              )}
            </button>
          </div>


        </div>

        {/* VIEW 1: BUKU KAS MESSENGER */}
        {kasMessengerView === "buku-kas" && (
          <div className="flex-1 flex flex-col min-h-0 space-y-4">
            <Card className="p-3.5 sm:p-4 border border-border bg-card shadow-xs md:h-[calc(100vh-180px)] min-h-[500px] flex flex-col shrink-0">
              <EnhancedTableWithDialogs
                columns={kasMessengerColumns}
                data={kasMessengerData}
                subTabTitle="Kas Messenger"
                onAdd={() => {
                  if (karyawan.length === 0 || employeeError) {
                    void refreshKaryawan({ target: "employees" });
                  }
                  setIsAddKasMessengerOpen(true);
                }}
                onView={(item) => setViewingItem({ item, subTabTitle: "Kas messenger", columns: kasMessengerColumns })}
                onEdit={async (item, updated) => {
                  const inVal = Number(updated.in || 0);
                  const outVal = Number(updated.out || 0);
                  await updateKasMessenger(item.id, {
                    tanggal: updated.tanggal,
                    jenis: updated.jenis,
                    messenger: updated.messenger,
                    orderNo: extractOrderNo(updated.orderNo),
                    keterangan: updated.keterangan,
                    in: inVal,
                    out: outVal,
                    reason: updated.reason ? String(updated.reason).trim() : undefined,
                  });
                }}
                onDelete={(item, reason) => deleteKasMessenger(item.id, reason || "")}
                searchPlaceholder="Cari berdasarkan messenger, keterangan, jenis..."
                editFields={kasMessengerFields}
              />
            </Card>

            {/* Modal Tambah Transaksi Kas Messenger dengan Tiered Payment Method */}
            <AddKasMessengerModal
              open={isAddKasMessengerOpen}
              onOpenChange={setIsAddKasMessengerOpen}
              messengerOptions={messengerOptions}
              orderOptions={availableOrderOptions}
              isLoading={isEmployeeLoading}
              error={employeeError}
              onSubmit={async (data) => {
                await addKasMessengerAsync({
                  tanggal: data.tanggal,
                  jenis: data.jenis,
                  messenger: data.messenger,
                  keterangan: data.keterangan,
                  in: data.in,
                  out: data.out,
                  orderNo: data.orderNo,
                  payment_method_id: data.payment_method_id,
                  payment_method_snapshot: data.payment_method_snapshot,
                });
                toast.success("Transaksi kas messenger berhasil ditambahkan");
              }}
            />

            {/* Standardized Neutral Financial Summary in Normal Document Flow Below Table */}
            <div className="pt-2 pb-8 shrink-0">
              <FinanceSummary
                items={[
                  {
                    id: "kas-masuk",
                    label: "Total Kas Masuk",
                    value: totalKasMasuk,
                    type: "inflow",
                    subtitle: "Penerimaan kas & petty cash",
                  },
                  {
                    id: "kas-keluar",
                    label: "Total Kas Keluar",
                    value: totalKasKeluar,
                    type: "outflow",
                    subtitle: "Operasional & reimbursement messenger",
                  },
                  {
                    id: "saldo-messenger",
                    label: "Sisa Saldo Kas Messenger",
                    value: sisaSaldoMessenger,
                    type: "neutral",
                    subtitle: "Posisi saldo saat ini",
                  },
                ]}
                columnsCount={3}
              />
            </div>
          </div>
        )}

        {/* VIEW 2: PENGAJUAN REIMBURSEMENT MESSENGER */}
        {kasMessengerView === "reimbursement" && (
          <div className="flex-1 flex flex-col min-h-0 space-y-4">


            {/* Filter and Search Bar */}
            <Card className="p-3 border border-border bg-card shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                {/* Status tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                  {[
                    { id: "ALL", label: `Semua (${reimbursements.length})` },
                    { id: "Diajukan", label: `Diajukan (${pendingReimbList.length})` },
                    { id: "Disetujui", label: `Disetujui (${approvedReimbList.length})` },
                    { id: "Dibayar", label: `Dibayar (${paidReimbList.length})` },
                    { id: "Ditolak", label: `Ditolak (${rejectedReimbList.length})` },
                  ].map((tabItem) => (
                    <button
                      key={tabItem.id}
                      type="button"
                      onClick={() => setReimbFilterStatus(tabItem.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 ${
                        reimbFilterStatus === tabItem.id
                          ? "bg-primary text-primary-foreground shadow-2xs"
                          : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                      }`}
                    >
                      {tabItem.label}
                    </button>
                  ))}
                </div>

                {/* Messenger Filter & Search Input */}
                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  <Select value={reimbFilterMessenger} onValueChange={setReimbFilterMessenger}>
                    <SelectTrigger className="w-[180px] h-8 text-xs bg-background">
                      <SelectValue placeholder="Pilih Messenger" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Semua Messenger</SelectItem>
                      {messengerOptions.map((name) => (
                        <SelectItem key={name} value={name}>
                          {name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Input
                    type="text"
                    value={reimbSearchQuery}
                    onChange={(e) => setReimbSearchQuery(e.target.value)}
                    placeholder="Cari ref, order, catatan..."
                    className="h-8 text-xs w-[200px]"
                  />
                </div>
              </div>
            </Card>

            {/* Reimbursement Table */}
            <Card className="p-3.5 sm:p-4 border border-border bg-card shadow-xs md:h-[calc(100vh-235px)] min-h-[460px] flex flex-col shrink-0 overflow-hidden">
              <div className="app-table-scroll overflow-x-auto overflow-y-auto flex-1 min-h-0">
                <table className="finance-table finance-table--font-1 w-full text-[10px] text-left">
                  <thead className="finance-table__header bg-muted border-b border-border text-muted-foreground uppercase text-[10px] tracking-wider sticky top-0 z-10">
                    <tr>
                      <th className="finance-table__no-col py-2 px-1 text-center w-9 min-w-[34px] max-w-[38px] text-[10px] font-semibold">No.</th>
                      <th className="py-2 px-2.5 text-[10px]">No. Ref & Tanggal</th>
                      <th className="py-2 px-2.5 text-[10px]">Messenger</th>
                      <th className="py-2 px-2.5 text-[10px]">Order Terkait</th>
                      <th className="py-2 px-2.5 text-[10px]">Kategori & Keterangan</th>
                      <th className="py-2 px-2.5 text-center text-[10px]">Bukti Struk</th>
                      <th className="py-2 px-2.5 text-right text-[10px]">Diajukan</th>
                      <th className="py-2 px-2.5 text-right text-[10px]">Disetujui</th>
                      <th className="py-2 px-2.5 text-[10px]">Sumber Bank / Kas Pencairan</th>
                      <th className="py-2 px-2.5 text-center text-[10px]">Status</th>
                      <th className="py-2 px-2.5 text-center text-[10px]">Aksi Tim Finance</th>
                    </tr>
                  </thead>
                  <tbody className="finance-table__body divide-y divide-border/60">
                    {filteredReimbursements.length > 0 ? (
                      filteredReimbursements.map((r, idx) => {
                        const isPartial = r.approvedAmount !== undefined && r.approvedAmount < r.amount;
                        return (
                          <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                            {/* No. */}
                            <td className="finance-table__no-col py-2 px-1 align-top text-center font-mono text-muted-foreground text-[10px] tabular-nums w-9 min-w-[34px] max-w-[38px]">
                              {idx + 1}
                            </td>

                            {/* Ref & Tanggal */}
                            <td className="py-2 px-2.5 align-top font-mono text-[10px]">
                              <span className="font-bold text-foreground block">{r.id}</span>
                              <span className="text-[10px] text-muted-foreground block">{r.date}</span>
                            </td>

                            {/* Messenger */}
                            <td className="py-2 px-2.5 align-top text-[10px]">
                              <span className="font-semibold text-foreground block">{r.messengerName}</span>
                              <span className="text-[10px] text-muted-foreground block font-mono">{r.employeeId}</span>
                            </td>

                            {/* Order */}
                            <td className="py-2 px-2.5 align-top text-[10px]">
                              {r.orderNo ? (
                                <Badge variant="neutral" preserveCase className="font-mono">
                                  {r.orderNo}
                                </Badge>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>

                            {/* Kategori & Keterangan */}
                            <td className="py-2 px-2.5 align-top max-w-[220px] text-[10px]">
                              <Badge variant="outline" preserveCase className="mb-1">
                                {r.category}
                              </Badge>
                              {r.note && (
                                <p className="text-foreground/90 leading-relaxed text-[10px] line-clamp-2" title={r.note}>
                                  {r.note}
                                </p>
                              )}
                              {r.reviewNotes && (
                                <p className="text-[10px] text-amber-700 dark:text-amber-400 mt-1 italic line-clamp-2" title={r.reviewNotes}>
                                  Note: {r.reviewNotes}
                                </p>
                              )}
                            </td>

                            {/* Bukti Struk */}
                            <td className="py-2 px-2.5 align-top text-center text-[10px]">
                              {r.receiptUrl ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setPreviewReceiptDoc({ url: r.receiptUrl!, title: `Bukti ${r.id} (${r.messengerName})` })}
                                  className="h-7 px-2 border-emerald-200 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 text-[11px] font-semibold gap-1"
                                  title="Lihat foto kuitansi/struk"
                                >
                                  <ImageIcon className="w-3.5 h-3.5" />
                                  Foto
                                </Button>
                              ) : (
                                <span className="text-muted-foreground text-[10px]">—</span>
                              )}
                            </td>

                            {/* Nominal Diajukan */}
                            <td className="py-2 px-2.5 align-top text-right font-medium text-foreground text-[10px]">
                              {formatRupiah(r.amount)}
                            </td>

                            {/* Nominal Disetujui */}
                            <td className="py-2 px-2.5 align-top text-right text-[10px]">
                              {r.approvedAmount !== undefined && r.status !== "Diajukan" ? (
                                <div>
                                  <span className="font-bold text-emerald-600 dark:text-emerald-400 block">
                                    {formatRupiah(r.approvedAmount)}
                                  </span>
                                  {isPartial && (
                                    <span className="text-[10px] text-amber-600 dark:text-amber-400 block font-semibold">
                                      Parsial
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </td>

                            {/* Sumber Bank / Kas Pencairan */}
                            <td className="py-2 px-2.5 align-middle text-[10px]">
                              {r.status === "Dibayar" ? (
                                (() => {
                                  const hasStructuredPm = Boolean(r.paymentMethodId || r.paymentMethodSnapshot);
                                  const rawPmStr = cleanPaymentDisplayToken(r.paymentMethod);
                                  if (!hasStructuredPm && !rawPmStr) {
                                    return <span className="text-muted-foreground">—</span>;
                                  }
                                  const canonicalPm = rawPmStr
                                    ? formatPaymentMethodDisplayLabel(rawPmStr, { fallback: "-" })
                                    : "";
                                  const isCash = canonicalPm === "Tunai";
                                  const suffixIdx = rawPmStr.indexOf(" - ");
                                  const trailingDetails =
                                    !isCash && suffixIdx > -1 ? rawPmStr.slice(suffixIdx + 3).trim() : "";
                                  const compositeStr =
                                    trailingDetails && !rawPmStr.toLowerCase().includes("transfer")
                                      ? `${canonicalPm} - ${trailingDetails}`
                                      : rawPmStr;
                                  return (
                                    <PaymentMethodBadgeCell
                                      item={{
                                        paymentMethodId: r.paymentMethodId,
                                        paymentMethodSnapshot: r.paymentMethodSnapshot,
                                        paymentMethod: compositeStr || undefined,
                                      }}
                                      trailingContent={
                                        r.kasMessengerId ? (
                                          <span className="finance-table__secondary text-[10px] font-mono text-muted-foreground whitespace-nowrap">
                                            Ref: Kas #{r.kasMessengerId}
                                          </span>
                                        ) : undefined
                                      }
                                    />
                                  );
                                })()
                              ) : (
                                <span className="text-muted-foreground text-[10px]">—</span>
                              )}
                            </td>

                            {/* Status */}
                            <td className="py-2 px-2.5 align-top text-center text-[10px]">
                              <FinanceStatusBadge status={r.status} domain="reimbursement">
                                {r.status === "Sedang Ditinjau" ? "Ditinjau" : r.status}
                              </FinanceStatusBadge>
                            </td>

                            {/* Aksi */}
                            <td className="py-2 px-2.5 align-top text-center text-[10px]">
                              {(r.status === "Diajukan" || r.status === "Sedang Ditinjau") && (
                                <Button
                                  size="sm"
                                  onClick={() => handleOpenReview(r)}
                                  className="h-7 px-2.5 text-xs font-semibold bg-primary text-primary-foreground shadow-2xs hover:bg-primary/90"
                                >
                                  Tinjau & Setujui
                                </Button>
                              )}

                              {r.status === "Disetujui" && (
                                <Button
                                  size="sm"
                                  onClick={() => handleOpenPayout(r)}
                                  className="h-7 px-2.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs gap-1"
                                >
                                  <Wallet className="w-3 h-3" /> Cairkan Kas
                                </Button>
                              )}

                              {r.status === "Dibayar" && (
                                <div className="text-[10px] text-muted-foreground flex flex-col items-center">
                                  <span className="text-emerald-600 font-semibold flex items-center gap-1">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Cair
                                  </span>
                                  {r.kasMessengerId && (
                                    <span className="text-[10px] font-mono text-muted-foreground">
                                      Kas #{r.kasMessengerId}
                                    </span>
                                  )}
                                </div>
                              )}

                              {r.status === "Ditolak" && (
                                <span className="text-[10px] text-rose-600 font-medium">Ditolak</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan={11} className="p-0 text-center">
                          <EmptyState
                            className="min-h-[180px]"
                            title="Belum ada data reimbursement"
                            description="Tidak ada data pengajuan reimbursement yang sesuai filter."
                          />
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Standardized Neutral Financial Summary in Normal Document Flow Below Table */}
            <div className="pt-2 pb-8 shrink-0">
              <FinanceSummary
                items={[
                  {
                    id: "reimb-submitted",
                    label: "Total Diajukan",
                    value: totalReimbSubmitted,
                    type: "neutral",
                    subtitle: `${reimbursements.length} pengajuan`,
                  },
                  {
                    id: "reimb-pending",
                    label: "Menunggu Review",
                    value: totalReimbPending,
                    type: "neutral",
                    subtitle: `${pendingReimbList.length} butuh persetujuan`,
                  },
                  {
                    id: "reimb-approved",
                    label: "Siap Dicairkan",
                    value: totalReimbApproved,
                    type: "outflow",
                    subtitle: `${approvedReimbList.length} disetujui (belum cair)`,
                  },
                  {
                    id: "reimb-paid",
                    label: "Sudah Dicairkan",
                    value: totalReimbPaid,
                    type: "outflow",
                    subtitle: `${paidReimbList.length} transaksi kas`,
                  },
                ]}
                columnsCount={4}
              />
            </div>
          </div>
        )}

        {/* DIALOG 1: TINJAU & REVIEW PENGAJUAN BIAYA */}
        <AlertDialog open={!!reviewTarget} onOpenChange={(open) => { if (!open && !isSubmittingReview) setReviewTarget(null); }}>
          <AlertDialogContent className="border-border sm:max-w-md bg-card">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
                <Receipt className="w-4 h-4 text-emerald-600" />
                Tinjau Pengajuan Biaya: {reviewTarget?.id}
              </AlertDialogTitle>
              <AlertDialogDescription className="text-xs text-muted-foreground pt-1 space-y-3">
                <p>
                  Tentukan nominal yang disetujui untuk penggantian biaya operasional messenger. Nominal diajukan tidak akan hilang dan tercatat permanen.
                </p>

                {/* Information Card */}
                <div className="p-3 rounded-lg border border-border bg-muted/30 space-y-2 text-left">
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <span className="text-muted-foreground block text-[11px]">Nama Messenger</span>
                      <span className="font-semibold text-foreground">{reviewTarget?.messengerName}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[11px]">Tanggal Pengeluaran</span>
                      <span className="font-medium text-foreground">{reviewTarget?.date}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[11px]">Kategori</span>
                      <span className="font-medium text-foreground">{reviewTarget?.category}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block text-[11px]">Nomor Order</span>
                      <span className="font-mono text-foreground">{reviewTarget?.orderNo || "Tidak terikat order"}</span>
                    </div>
                  </div>

                  {reviewTarget?.note && (
                    <div className="pt-2 border-t border-border/50 text-xs">
                      <span className="text-muted-foreground block text-[11px]">Keterangan Messenger</span>
                      <p className="text-foreground italic">{reviewTarget.note}</p>
                    </div>
                  )}

                  {reviewTarget?.receiptUrl && (
                    <div className="pt-2 border-t border-border/50 flex items-center justify-between">
                      <span className="text-xs font-medium text-foreground">Bukti Foto Struk / Kuitansi:</span>
                      <Button
                        size="sm"
                        variant="outline"
                        type="button"
                        className="h-7 text-xs text-emerald-600 gap-1"
                        onClick={() => setPreviewReceiptDoc({ url: reviewTarget.receiptUrl!, title: `Struk ${reviewTarget.id}` })}
                      >
                        <Eye className="w-3.5 h-3.5" /> Lihat Foto Kuitansi
                      </Button>
                    </div>
                  )}
                </div>

                {/* Form Controls */}
                <div className="space-y-3 pt-2 text-left">
                  <div>
                    <Label className="text-xs font-semibold text-foreground block mb-1">
                      Nominal Diajukan Messenger
                    </Label>
                    <Input
                      type="text"
                      disabled
                      value={formatRupiah(reviewTarget?.amount || 0)}
                      className="bg-muted text-foreground font-semibold"
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-semibold text-foreground block mb-1">
                      Nominal Disetujui Admin (Rp) *
                    </Label>
                    <Input
                      type="number"
                      value={reviewApprovedAmount}
                      onChange={(e) => setReviewApprovedAmount(e.target.value)}
                      placeholder="Masukkan nominal persetujuan"
                      className="text-sm font-bold text-foreground"
                    />
                    <p className="text-[10px] text-muted-foreground mt-1">
                      Default sesuai pengajuan ({formatRupiah(reviewTarget?.amount || 0)}). Dapat disesuaikan lebih kecil jika disetujui sebagian.
                    </p>
                  </div>

                  <div>
                    <Label className="text-xs font-semibold text-foreground block mb-1">
                      Catatan / Alasan Tim Finance {parseInt(reviewApprovedAmount || "0", 10) < (reviewTarget?.amount || 0) ? "(Wajib)" : "(Opsional)"}
                    </Label>
                    <Textarea
                      rows={2}
                      value={reviewNotes}
                      onChange={(e) => setReviewNotes(e.target.value)}
                      placeholder="Misal: Biaya bensin disetujui Rp 50.000 sesuai struk resmi SPBU"
                      className="text-xs"
                    />
                  </div>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="mt-4 gap-2">
              <AlertDialogCancel disabled={isSubmittingReview} className="h-9 text-xs px-3 font-medium">
                Batal
              </AlertDialogCancel>
              <Button
                type="button"
                variant="outline"
                disabled={isSubmittingReview}
                onClick={() => handleConfirmReview("Ditolak")}
                className="h-9 text-xs px-3 font-semibold text-rose-600 border-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/20"
              >
                Tolak Pengajuan
              </Button>
              <Button
                type="button"
                disabled={isSubmittingReview}
                onClick={() => handleConfirmReview("Disetujui")}
                className="h-9 text-xs px-4 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {isSubmittingReview ? "Menyimpan..." : "Setujui Pengajuan"}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* DIALOG 2: KONFIRMASI PENCAIRAN REIMBURSEMENT KE KAS MESSENGER */}
        <AlertDialog open={!!payoutTarget} onOpenChange={(open) => { if (!open && !isSubmittingPayout) setPayoutTarget(null); }}>
          <AlertDialogContent className="border-border sm:max-w-md bg-card">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
                <Wallet className="w-4 h-4 text-emerald-600" />
                Konfirmasi Pencairan Kas Messenger
              </AlertDialogTitle>
              <AlertDialogDescription className="text-xs text-muted-foreground pt-1 space-y-3">
                <p>
                  Pengeluaran kas sebesar nominal yang telah disetujui akan dibukukan secara otomatis ke dalam Buku Kas Messenger.
                </p>

                <div className="p-3 rounded-lg border border-emerald-200/60 dark:border-emerald-900/40 bg-emerald-50/20 dark:bg-emerald-950/15 space-y-2 text-left">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">ID Pengajuan:</span>
                    <span className="font-mono font-bold text-foreground">{payoutTarget?.id}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">Penerima (Messenger):</span>
                    <span className="font-semibold text-foreground">{payoutTarget?.messengerName}</span>
                  </div>
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-muted-foreground">Kategori Biaya:</span>
                    <span className="font-medium text-foreground">{payoutTarget?.category}</span>
                  </div>
                  {payoutTarget?.orderNo && (
                    <div className="flex justify-between items-center text-xs">
                      <span className="text-muted-foreground">Order Terkait:</span>
                      <span className="font-mono text-foreground">{payoutTarget.orderNo}</span>
                    </div>
                  )}
                  <div className="flex justify-between items-center text-sm pt-2 border-t border-emerald-200/60 dark:border-emerald-900/40 font-bold">
                    <span className="text-foreground">Nominal Pencairan:</span>
                    <span className="text-emerald-600 dark:text-emerald-400">
                      {formatRupiah(payoutTarget?.approvedAmount || payoutTarget?.amount || 0)}
                    </span>
                  </div>
                </div>

                <div className="space-y-3 pt-1 text-left">
                  <div>
                    <Label className="text-xs font-semibold text-foreground block mb-1">
                      Kanal Pembukuan
                    </Label>
                    <Input
                      type="text"
                      disabled
                      value="Kas Messenger (Pengeluaran Operasional Kurir)"
                      className="bg-muted text-xs font-medium text-foreground"
                    />
                  </div>

                  <div>
                    <Label className="text-xs font-semibold text-foreground block mb-1">
                      Metode Pembayaran
                    </Label>
                    {pmError && activeMethods.length === 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void refreshPaymentMethods()}
                        className="w-full h-9 text-xs gap-1.5 border-destructive/40 text-destructive"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Gagal memuat metode — Muat Ulang
                      </Button>
                    ) : (
                      <Select
                        disabled={isPmLoading && activeMethods.length === 0}
                        value={payoutMethodId}
                        onValueChange={setPayoutMethodId}
                      >
                        <SelectTrigger className="w-full h-9 text-xs bg-background">
                          <SelectValue placeholder={isPmLoading && activeMethods.length === 0 ? "Memuat metode..." : "Pilih Sumber Bank / Kas"} />
                        </SelectTrigger>
                        <SelectContent>
                          {activeMethods.length > 0 ? (
                            activeMethods.map((m) => (
                              <SelectItem key={m.id} value={m.id} className="text-xs">
                                <span className="font-medium">{formatPaymentMethodDropdownLabel(m)}</span>
                              </SelectItem>
                            ))
                          ) : (
                            <SelectItem value="__empty_kas_method__" disabled>
                              {isPmLoading ? "Memuat metode pembayaran..." : "Belum ada metode aktif di Master Data"}
                            </SelectItem>
                          )}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="mt-4 gap-2">
              <AlertDialogCancel disabled={isSubmittingPayout} className="h-9 text-xs px-4 font-medium">
                Batal
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={isSubmittingPayout}
                onClick={handleConfirmPayout}
                className="h-9 text-xs px-4 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
              >
                {isSubmittingPayout ? "Membukukan..." : "Cairkan & Catat ke Kas"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* DIALOG 3: PREVIEW FOTO STRUK / KUITANSI */}
        <DocumentPreviewModal
          isOpen={!!previewReceiptDoc}
          onClose={() => setPreviewReceiptDoc(null)}
          title={previewReceiptDoc?.title || "Pratinjau Kuitansi"}
          documentName="Foto Struk / Kuitansi Pengeluaran"
          rawUrl={previewReceiptDoc?.url}
          fileType="image"
        />
      </div>
    );
  }

  // ==========================================
  // 3. SUB-TAB: KAS KANTOR
  // ==========================================
  if (tab === "kas-kantor") {
    const kasKantorFields: FieldConfig[] = [
      { key: "tanggal", label: "Tanggal", type: "date" },
      { key: "status", label: "Tipe arus kas", type: "select", options: ["Debit", "Kredit"] },
      { key: "kategori", label: "Kategori Kas", type: "select", options: STANDARD_EXPENSE_CATEGORIES },
      { key: "debit", label: "Debit (Masuk)", type: "number", placeholder: "0" },
      { key: "kredit", label: "Kredit (Keluar)", type: "number", placeholder: "0" },
      { key: "keterangan", label: "Keterangan", type: "text", placeholder: "Contoh: Pembayaran invoice atau biaya sewa" },
      { key: "penanggungJawab", label: "Penanggung jawab", type: "select", options: responsibleOptions, placeholder: "Pilih penanggung jawab" },
      { key: "orderNo", label: "Nomor Order Terkait (Opsional)", type: "select", options: availableOrderOptions, placeholder: "Pilih order terkait jika ada" },
      { key: "reason", label: "Alasan Perubahan", type: "text", placeholder: "Jelaskan alasan koreksi (tercatat di audit log)" },
    ];

    const kasKantorColumns: Column[] = [
      { key: "tanggal", label: "Tanggal", filterable: true, filterType: "text" },
      { 
        key: "status", 
        label: "Status", 
        filterable: true, 
        filterType: "select", 
        filterOptions: ["Debit", "Kredit"] 
      },
      { 
        key: "kategori", 
        label: "Kategori", 
        filterable: true, 
        filterType: "select", 
        filterOptions: ["Semua", ...STANDARD_EXPENSE_CATEGORIES],
        render: (val: any) => val || "Operasional"
      },
      { key: "keterangan", label: "Keterangan" },
      {
        key: "paymentMethod",
        label: "Metode Pembayaran",
        render: (_val: any, row: any) => renderPaymentMethodCell(row),
        exportValue: (_val: any, row: any) => formatPaymentMethodExportText(row),
        sortValue: (row: any) => formatPaymentMethodExportText(row),
      },
      { 
        key: "penanggungJawab", 
        label: "Penanggung jawab", 
        filterable: true, 
        filterType: "select", 
        filterOptions: responsibleOptions,
        render: (val: any) => val || "-"
      },
      { key: "debit", label: "Debit (masuk)" },
      { key: "kredit", label: "Kredit (keluar)" },
      { key: "total", label: "Saldo" },
    ];

    const totalDebit = kasKantorData.reduce((acc, item) => acc + item.debit, 0);
    const totalKredit = kasKantorData.reduce((acc, item) => acc + item.kredit, 0);
    const saldoAkhirKantor = totalDebit - totalKredit;

    const handleAddSubmit = (rows: any[]) => {
      rows.forEach((row) => {
        const isDebit = String(row.status || "").toLowerCase().includes("debit") || row.status === "Pemasukan";
        const nominal = parseInt(row.nominal) || parseInt(row.debit) || parseInt(row.kredit) || 0;
        addKasKantor({
          tanggal: row.tanggal || new Date().toLocaleDateString("id-ID"),
          status: isDebit ? "Debit" : "Kredit",
          kategori: row.kategori || STANDARD_EXPENSE_CATEGORIES[0],
          keterangan: row.keterangan || "",
          penanggungJawab: row.penanggungJawab || undefined,
          debit: isDebit ? nominal : 0,
          kredit: !isDebit ? nominal : 0,
          orderNo: extractOrderNo(row.orderNo),
          total: undefined, // Dihitung otomatis oleh saldo berjalan sistem
        });
      });
      setIsAdding(false);
      toast.success(`${rows.length} data kas kantor berhasil ditambahkan`);
    };

    // Modern modal dialog handles adding kas kantor transactions

    return (
      <div className="flex-1 flex flex-col min-h-0 space-y-4">
        {renderSubTabHeader("Kas Kantor", "Kelola transaksi arus kas operasional kantor")}

        {/* Level 3: Table (Maximized Viewport Height with internal scrolling) */}
        <Card className="p-3.5 sm:p-4 border border-border bg-card shadow-xs md:h-[calc(100vh-140px)] min-h-[500px] flex flex-col shrink-0">
          <EnhancedTableWithDialogs
            columns={kasKantorColumns}
            data={kasKantorData}
            subTabTitle="Kas Kantor"
            onAdd={() => {
              if (karyawan.length === 0 || employeeError) {
                void refreshKaryawan({ target: "employees" });
              }
              setIsAddKasKantorOpen(true);
            }}
            onView={(item) => setViewingItem({ item, subTabTitle: "Kas kantor", columns: kasKantorColumns })}
            onEdit={async (item, updated) => {
              const rawStatus = String(updated.status || "Debit").toLowerCase();
              const isDebit = rawStatus.includes("debit") || rawStatus === "pemasukan";
              const debitVal = Number(updated.debit || 0);
              const kreditVal = Number(updated.kredit || 0);
              await updateKasKantor(item.id, {
                tanggal: updated.tanggal,
                status: isDebit ? "Debit" : "Kredit",
                kategori: updated.kategori,
                debit: debitVal,
                kredit: kreditVal,
                keterangan: updated.keterangan,
                penanggungJawab: updated.penanggungJawab,
                orderNo: extractOrderNo(updated.orderNo),
                reason: updated.reason ? String(updated.reason).trim() : undefined,
              });
            }}
            onDelete={(item, reason) => deleteKasKantor(item.id, reason || "")}
            searchPlaceholder="Cari berdasarkan keterangan transaksi..."
            editFields={kasKantorFields}
          />
        </Card>

        {/* Modal Tambah Transaksi Kas Kantor dengan Tiered Payment Method */}
        <AddKasKantorModal
          open={isAddKasKantorOpen}
          onOpenChange={setIsAddKasKantorOpen}
          responsibleOptions={responsibleOptions}
          orderOptions={availableOrderOptions}
          expenseCategories={STANDARD_EXPENSE_CATEGORIES}
          isLoading={isEmployeeLoading}
          error={employeeError}
          onSubmit={async (data) => {
            await addKasKantorAsync({
              tanggal: data.tanggal,
              status: data.status,
              kategori: data.kategori,
              keterangan: data.keterangan,
              penanggungJawab: data.penanggungJawab,
              debit: data.debit,
              kredit: data.kredit,
              orderNo: data.orderNo,
              payment_method_id: data.payment_method_id,
              payment_method_snapshot: data.payment_method_snapshot,
            });
            toast.success("Transaksi kas kantor berhasil ditambahkan");
          }}
        />

        {/* Standardized Neutral Financial Summary in Normal Document Flow Below Table */}
        <div className="pt-2 pb-8 shrink-0">
          <FinanceSummary
            items={[
              {
                id: "debit",
                label: "Total Penerimaan (Debit)",
                value: totalDebit,
                type: "inflow",
                subtitle: "Pemasukan kas utama kantor",
              },
              {
                id: "kredit",
                label: "Total Pengeluaran (Kredit)",
                value: totalKredit,
                type: "outflow",
                subtitle: "Biaya sewa, gaji, dan utilitas",
              },
              {
                id: "saldo",
                label: "Saldo Kas Kantor",
                value: saldoAkhirKantor,
                type: "neutral",
                subtitle: "Saldo bersih kas operasional",
              },
            ]}
            columnsCount={3}
          />
        </div>
      </div>
    );
  }

  // ==========================================
  // 4. SUB-TAB: PENGELUARAN
  // ==========================================
  if (tab === "pengeluaran") {
    const pengeluaranFields: FieldConfig[] = [
      { key: "tanggal", label: "Tanggal pengeluaran", type: "date" },
      { key: "kategori", label: "Kategori Pengeluaran", type: "select", options: STANDARD_EXPENSE_CATEGORIES },
      { key: "keterangan", label: "Keterangan biaya", type: "text", placeholder: "Contoh: Listrik bulanan, ATK kantor" },
      { key: "penanggungJawab", label: "Penanggung jawab", type: "select", options: responsibleOptions, placeholder: "Pilih penanggung jawab" },
      { key: "orderNo", label: "Nomor Order Terkait (Opsional)", type: "select", options: availableOrderOptions, placeholder: "Pilih order jika terkait berkas" },
      { key: "nominal", label: "Nominal pengeluaran", type: "number", placeholder: "0" },
    ];

    const pengeluaranColumns: Column[] = [
      { key: "tanggal", label: "Tanggal", filterable: true, filterType: "text" },
      { 
        key: "kategori", 
        label: "Kategori", 
        filterable: true, 
        filterType: "select", 
        filterOptions: ["Semua", ...STANDARD_EXPENSE_CATEGORIES],
        render: (val: any) => val || "Operasional Kantor & Utilitas"
      },
      { key: "keterangan", label: "Keterangan pengeluaran", filterable: true, filterType: "text" },
      { 
        key: "penanggungJawab", 
        label: "Penanggung jawab", 
        filterable: true, 
        filterType: "select", 
        filterOptions: responsibleOptions,
        render: (val: any) => val || "-"
      },
      { key: "nominal", label: "Nominal" },
    ];

    const totalPengeluaranBulanIni = pengeluaranData.reduce((acc, item) => acc + item.nominal, 0);

    const handleAddSubmit = (rows: any[]) => {
      rows.forEach((row) => {
        addPengeluaran({
          tanggal: row.tanggal || new Date().toLocaleDateString("id-ID"),
          kategori: row.kategori || STANDARD_EXPENSE_CATEGORIES[0],
          keterangan: row.keterangan || "",
          penanggungJawab: row.penanggungJawab || undefined,
          nominal: parseInt(row.nominal) || 0,
          orderNo: extractOrderNo(row.orderNo),
        });
      });
      setIsAdding(false);
      toast.success(`${rows.length} data pengeluaran berhasil ditambahkan`);
    };

    if (isAdding) {
      return (
        <FinanceAddPage
          title="Tambah data pengeluaran"
          description="Catat biaya operasional, perlengkapan, atau utilitas kantor"
          fields={pengeluaranFields}
          onBack={() => setIsAdding(false)}
          onSubmit={handleAddSubmit}
        />
      );
    }

    return (
      <div className="flex-1 flex flex-col min-h-0 space-y-4">
        {renderSubTabHeader("Pengeluaran", "Catat dan monitor seluruh pos pengeluaran operasional kantor")}

        {/* Level 3: Table */}
        <Card className="p-3.5 sm:p-4 border border-border bg-card shadow-xs flex-1 flex flex-col min-h-0">
          <EnhancedTableWithDialogs
            columns={pengeluaranColumns}
            data={pengeluaranData}
            subTabTitle="Pengeluaran"
            onAdd={() => setIsAdding(true)}
            onView={(item) => setViewingItem({ item, subTabTitle: "Pengeluaran", columns: pengeluaranColumns })}
            onEdit={(item, updated) => updatePengeluaran(item.id, updated)}
            onDelete={(item, reason) => deletePengeluaran(item.id, reason || "")}
            searchPlaceholder="Cari berdasarkan keterangan pengeluaran..."
            editFields={pengeluaranFields}
          />
        </Card>

        {/* Level 3: Summary Cards (Requirement 4: MOVED BELOW TABLE) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 shrink-0">
          <Card className="p-4 border border-border bg-card shadow-2xs">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Total pengeluaran operasional</p>
                <h3 className="text-xl font-bold text-rose-600 dark:text-rose-400 mt-1 tabular-nums">
                  {formatRupiah(totalPengeluaranBulanIni)}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Akumulasi pengeluaran kantor</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-rose-500/10 flex items-center justify-center text-rose-500">
                <ArrowDownRight className="w-5 h-5" />
              </div>
            </div>
          </Card>

          <Card className="p-4 border border-border bg-card shadow-2xs">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Jumlah transaksi pengeluaran</p>
                <h3 className="text-xl font-bold text-foreground mt-1 tabular-nums">
                  {pengeluaranData.length} transaksi
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">Item operasional tercatat</p>
              </div>
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                <Receipt className="w-5 h-5" />
              </div>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  // ==========================================
  // 5. SUB-TAB: DATA PENJUALAN
  // ==========================================
  if (tab === "penjualan") {
    return (
      <div className="flex-1 flex flex-col min-h-0 space-y-4">
        {renderSubTabHeader("Data Penjualan", "Kelola dan pantau data penjualan berkas", activeCategoryLabel)}
        <DataPenjualan />
      </div>
    );
  }

  // ==========================================
  // 6. SUB-TAB: TAGIHAN (REMOVED & REDIRECTED TO BELUM & KURANG BAYAR)
  // ==========================================
  if (tab === "tagihan") {
    return <Navigate to="/finance/belum-bayar" replace />;
  }

  // ==========================================
  // 7. SUB-TAB: LABA RUGI
  // ==========================================
  if (tab === "laba-rugi") {
    return <LabaRugiStatementView />;
  }

  // ==========================================
  // DIRECT FALLBACK SUB-TABS: BELUM BAYAR, PROFIT PENDING, CASHBACK PENDING
  // ==========================================
  if (tab === "belum-bayar") {
    const totalPiutangMurni = belumBayarData.filter((d: any) => (d.status || d.statusPembayaran) === "Belum Bayar").reduce((acc: number, item: any) => acc + (item.sisaTagihan ?? item.kekurangan ?? item.sisa ?? 0), 0);
    const totalPiutangKurang = belumBayarData.filter((d: any) => (d.status || d.statusPembayaran) === "Kurang Bayar").reduce((acc: number, item: any) => acc + (item.sisaTagihan ?? item.kekurangan ?? item.sisa ?? 0), 0);
    const totalSemuaPiutang = totalPiutangMurni + totalPiutangKurang;

    const belumBayarColumns: Column[] = [
      { 
        key: "tanggalMasukBerkas", 
        label: "Masuk Berkas", 
        filterable: true, 
        filterType: "text" as const,
        render: (val: string, item: any) => (
          <span className="font-mono text-[11px] text-muted-foreground/85 whitespace-nowrap">
            {formatDateDDMMYYYY(val || item.tanggal || "-")}
          </span>
        )
      },
      {
        key: "orderNo",
        label: "Nomor Order",
        filterable: true,
        filterType: "text" as const,
        render: (_val: any, item: any) => (
          <span className="font-mono text-[11px] text-muted-foreground/85 font-medium whitespace-nowrap">
            {item.orderNo || item.invoice || "-"}
          </span>
        ),
      },
      { 
        key: "nopol", 
        label: "Nomor Polisi", 
        filterable: true, 
        filterType: "text" as const,
        render: (value: string) => <PlateNumberBadge plate={value || "-"} />
      },
      { 
        key: "customer", 
        label: "Nama Customer", 
        filterable: true, 
        filterType: "text" as const,
        render: (value: string) => <span className="font-semibold text-foreground">{formatCustomerName(value)}</span>
      },
      {
        key: "phone",
        label: "Nomor Telepon",
        render: (_val: any, item: any) => {
          const phone = item.phone || item.nomorHp || item.noHp || "";
          const hasPhone = phone && phone.replace(/[^0-9]/g, "").length >= 8;
          if (!hasPhone) {
            return <span className="text-muted-foreground text-xs italic">-</span>;
          }
          const cleanPhone = phone.replace(/[^0-9]/g, "");
          const waPhone = cleanPhone.startsWith("0") ? `62${cleanPhone.slice(1)}` : (cleanPhone.startsWith("8") ? `62${cleanPhone}` : cleanPhone);
          const sisa = formatRupiah(item.sisaTagihan ?? item.kekurangan ?? item.sisa ?? 0);
          const isPartial = Boolean(
            item.isDraftEstimate ||
            item.is_draft_estimate ||
            item.costVerificationStatus === "PENDING_VERIFICATION" ||
            item.cost_verification_status === "PENDING_VERIFICATION"
          );
          const totalVal = formatRupiah(item.totalTagihan || item.totalBiaya || item.sisaTagihan || 0);
          const rawText = isPartial
            ? `Halo ${item.customer},

Kami dari ${billingProfile.companyName} menginformasikan estimasi biaya sementara untuk pengurusan ${item.pengurusan || item.jenisLayanan} (No. Polisi: ${item.nopol || "-"}, Order: ${item.orderNo || item.invoice || "-"}) sebesar ${totalVal}.

*Perhatian:*
Nominal di atas merupakan ESTIMASI SEMENTARA dan bukan tagihan final. Biaya final Samsat akan kami konfirmasikan kembali setelah verifikasi resmi berkas di Samsat.

Rekening Resmi Pembayaran:
${billingProfile.bankName}: ${billingProfile.accountNumber}
a/n ${billingProfile.accountHolder} (${billingProfile.companyName})

Terima kasih atas kepercayaan Anda.`
            : `Halo ${item.customer},

kami dari ${billingProfile.companyName} menginformasikan tagihan pengurusan ${item.pengurusan || item.jenisLayanan} (No. Polisi: ${item.nopol || "-"}, Order: ${item.orderNo || item.invoice || "-"}) memiliki sisa tagihan sebesar ${sisa}.

Rekening Resmi Pembayaran:
${billingProfile.bankName}: ${billingProfile.accountNumber}
a/n ${billingProfile.accountHolder} (${billingProfile.companyName})

Mohon konfirmasi jadwal pelunasan.
Terima kasih.`;
          const textMsg = encodeURIComponent(rawText);
          const isBillingReady = billingProfile.isCompanyApproved && billingProfile.isBankApproved;
          return (
            <div className="inline-flex items-center gap-1 whitespace-nowrap">
              {isBillingReady ? (
                <a
                  href={`https://wa.me/${waPhone}?text=${textMsg}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center p-0.5 rounded text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10 transition-colors shrink-0"
                  onClick={(e) => e.stopPropagation()}
                  title={`Kirim Tagihan WhatsApp (${phone})`}
                >
                  <MessageCircle className="w-3 h-3 shrink-0" />
                </a>
              ) : (
                <button
                  type="button"
                  className="inline-flex items-center p-0.5 rounded text-amber-600 hover:bg-amber-500/10 transition-colors shrink-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    toast.error("Profil perusahaan atau rekening utama Invoice Belum Dikonfigurasi / menunggu persetujuan SSOT di Settings.");
                  }}
                  title="Belum Dikonfigurasi (PENDING APPROVAL SSOT)"
                >
                  <MessageCircle className="w-3 h-3 shrink-0" />
                </button>
              )}
              <span className="font-mono text-foreground/90 whitespace-nowrap">{phone}</span>
            </div>
          );
        },
      },
      { key: "pengurusan", label: "Jenis Pengurusan" },
      { 
        key: "totalTagihan", 
        label: "Total Tagihan",
        align: "right" as const,
        render: (val: number) => (
          <span className="font-mono tabular-nums text-xs font-medium text-foreground">
            {formatRupiah(val || 0)}
          </span>
        )
      },
      { 
        key: "uangMasuk", 
        label: "Uang Masuk dari Konsumen",
        align: "right" as const,
        render: (val: number, item: any) => (
          <span className="font-mono tabular-nums text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            {formatRupiah(val ?? item.terbayar ?? item.dibayar ?? 0)}
          </span>
        )
      },
      { 
        key: "sisaTagihan", 
        label: "Sisa Tagihan",
        align: "right" as const,
        render: (val: number, item: any) => (
          <span className="font-mono tabular-nums text-xs font-bold text-rose-600 dark:text-rose-400">
            {formatRupiah(val ?? item.kekurangan ?? item.sisa ?? 0)}
          </span>
        )
      },
      {
        key: "metodePembayaran",
        label: "Metode Pembayaran",
        filterable: true,
        filterType: "select" as const,
        filterOptions: ["Tunai", "Transfer Bank", "-"],
        filterMatch: (item: any, filterVal: string) => {
          const cat = getPaymentMethodFilterCategory(item);
          if (filterVal === "-") return !cat;
          return cat !== "" && cat === getPaymentMethodFilterCategory(filterVal);
        },
        render: (_val: any, item: any) => renderPaymentMethodCell(item),
        exportValue: (_val: any, item: any) => formatPaymentMethodExportText(item),
        sortValue: (item: any) => formatPaymentMethodExportText(item),
      },
      { 
        key: "status", 
        label: "Status Pembayaran", 
        filterable: true, 
        filterType: "select" as const, 
        filterOptions: ["Belum Bayar", "Kurang Bayar"],
        render: (value: string, item: any) => {
          const st = value || item.statusPembayaran || "Belum Bayar";
          const pendingAmt = Number(item.pendingPaymentAmount ?? item.pendingPaid ?? 0);
          return (
            <div className="flex flex-col gap-1 items-start">
              <FinanceStatusBadge status={st} domain="payment" />
              {pendingAmt > 0 && (
                <FinanceStatusBadge status="Menunggu Verifikasi" domain="payment">
                  <Clock />
                  <span>Menunggu Verifikasi: {formatRupiah(pendingAmt)}</span>
                </FinanceStatusBadge>
              )}
            </div>
          );
        }
      },
      { 
        key: "statusPengerjaan", 
        label: "Status Pengerjaan",
        render: (val: string, item: any) => {
          const baseStep = val || (item.currentStep ? `Tahap ${item.currentStep}` : "Dalam Proses");
          const completedWork = isRowWorkCompleted(item);

          return (
            <FinanceStatusBadge status={baseStep} domain="work" completed={completedWork} />
          );
        }
      },
      { 
        key: "alasanPending", 
        label: "Alasan / Sumber",
        render: (val: string, item: any) => {
          const pendingAmt = Number(item.pendingPaymentAmount ?? item.pendingPaid ?? 0);
          const pendingMethod = item.pendingPaymentMethod || item.pendingPaymentMeta?.metodePembayaran;
          const pendingBank = item.pendingPaymentBank || item.pendingPaymentMeta?.namaBank;
          const pendingDate = item.pendingPaymentDate || item.pendingPaymentMeta?.tanggal;
          const pendingChannel = formatPaymentMethodDisplayLabel(
            { metode: pendingMethod, namaBank: pendingBank },
            { fallback: "" }
          );
          const pendingSummary = pendingAmt > 0
            ? `Pembayaran awal ${formatRupiah(pendingAmt)} menunggu verifikasi${pendingChannel ? ` (${pendingChannel})` : ""}${pendingDate ? ` • ${formatDateDDMMYYYY(pendingDate)}` : ""}`
            : "";
          const rawReason = val || item.alasan || item.alasan_pending || "";
          const text =
            pendingSummary && (!rawReason || rawReason === "Masih terdapat sisa tagihan yang belum dibayar")
              ? pendingSummary
              : (rawReason || "Penetapan biaya final pengurusan");
          return (
            <span className="text-xs text-muted-foreground line-clamp-1" title={text}>
              {text}
            </span>
          );
        }
      },
      {
        key: "aksi",
        label: "Aksi",
        align: "right" as const,
        render: (_val: any, item: any) => {
          const completedWork = isRowWorkCompleted(item);
          const isFinalCostMissing = !completedWork && (
            !item.hasFinalCost ||
            item.costVerificationStatus === "PENDING_VERIFICATION" ||
            Boolean(item.isDraftEstimate)
          );
          const isGated = !completedWork && Boolean(isFinalCostMissing || item.isPaymentGated);
          const gatingReason = item.costVerificationStatus === "PENDING_VERIFICATION" || item.isDraftEstimate
            ? "Estimasi Sementara: Menunggu verifikasi biaya Samsat"
            : (item.paymentGatingReason || (!item.hasFinalCost ? "Biaya Final Belum Ada" : "Menunggu persetujuan Supervisi"));
          const pendingAmt = Number(item.pendingPaymentAmount ?? item.pendingPaid ?? 0);
          const hasVerifiablePending = pendingAmt > 0 && canVerifyInitialPayment && Boolean(item.orderNo && item.orderNo !== "-");

          return (
            <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              {hasVerifiablePending && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="row-verify-initial-payment"
                  className="h-6 px-2 text-[11px] gap-1 font-semibold whitespace-nowrap border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                  onClick={() =>
                    setViewingItem({
                      item,
                      subTabTitle: "Belum & Kurang Bayar",
                      columns: belumBayarColumns,
                      autoOpenVerifyInitialPayment: true,
                    })
                  }
                  title="Verifikasi pembayaran awal yang masih menunggu bukti/konfirmasi"
                >
                  <ShieldCheck className="w-3 h-3" />
                  <span>Verifikasi Bayar Awal</span>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isGated}
                className={cn(
                  "h-6 px-2 text-[11px] gap-1 font-medium whitespace-nowrap",
                  isGated
                    ? "opacity-60 cursor-not-allowed text-muted-foreground border-border bg-muted/40"
                    : "text-primary hover:text-primary hover:bg-primary/5 border-primary/40"
                )}
                onClick={() => {
                  if (isGated) {
                    toast.warning(`Pembayaran belum dapat diproses: ${gatingReason}`);
                    return;
                  }
                  handleOpenLunasConfirm(item);
                }}
                title={isGated ? `Pembayaran ditahan: ${gatingReason}` : "Catat pembayaran atau pelunasan tagihan"}
              >
                {isFinalCostMissing ? (
                  <>
                    <Lock className="w-3 h-3" />
                    <span>Menunggu Biaya Final</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-3 h-3 text-primary" />
                    <span>Bayar / Lunasi</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 px-2 text-[11px] gap-1 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium whitespace-nowrap"
                onClick={() => setPrintInvoiceData(item)}
                title="Cetak Faktur Invoice Format A5"
              >
                <Printer className="w-3 h-3 text-slate-600 dark:text-slate-400" />
                <span>Cetak</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted font-medium whitespace-nowrap"
                onClick={() => setViewingItem({ item, subTabTitle: "Belum & Kurang Bayar", columns: belumBayarColumns })}
                title="Lihat rincian lengkap transaksi"
              >
                <Eye className="w-3 h-3" />
                <span>Detail</span>
              </Button>
            </div>
          );
        }
      }
    ];

    return (
      <div className="flex-1 flex flex-col min-h-0 space-y-4">
        {renderSubTabHeader("Belum & Kurang Bayar", "Daftar tagihan customer yang memiliki sisa kewajiban pembayaran")}

        <Card className="p-3.5 sm:p-4 border border-border bg-card shadow-xs md:h-[calc(100vh-140px)] min-h-[520px] flex flex-col shrink-0">
          <EnhancedTableWithDialogs
            columns={belumBayarColumns}
            data={belumBayarData}
            subTabTitle="Belum & Kurang Bayar"
            suppressTrailingActionColumn={true}
            onEdit={(item, updated) => updateInvoice(item.id, updated)}
            hideDeleteButton={true}
            searchPlaceholder="Cari nama customer, nomor polisi, nomor order..."
            hideAddButton={true}
            hideEditButton={true}
            toolbarExtras={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenVoidHistory}
                className="h-8 text-xs border-border gap-1.5 shrink-0"
              >
                <History className="w-3.5 h-3.5" />
                <span>Log Audit Void</span>
              </Button>
            }
          />
        </Card>

        {/* Standardized Neutral Financial Summary in Normal Document Flow Below Table */}
        <div className="pt-2 pb-8 shrink-0">
          <FinanceSummary
            items={[
              {
                id: "total-piutang",
                label: "Total Sisa Piutang Belum Lunas",
                value: totalSemuaPiutang,
                type: "outflow", // Merah! (Hak kas yang belum tertagih)
                subtitle: "Akumulasi kewajiban tertagih customer",
              },
              {
                id: "tagihan-aktif",
                label: "Jumlah Tagihan Aktif",
                value: `${belumBayarData.length} tagihan`,
                type: "neutral",
                isCurrency: false,
                subtitle: "Menunggu pelunasan sisa pembayaran",
              },
            ]}
            columnsCount={2}
          />
        </div>

        {/* Modal Catat Pembayaran / Pelunasan Tagihan */}
        <AlertDialog
          open={!!lunasTargetItem}
          onOpenChange={(open) => {
            if (!open && !isSubmittingLunas && !isUploadingLunasProof) {
              actionFeedback.clearByPrefix("finance-lunas-");
              setLunasUnknownOutcome(false);
              setLunasTargetItem(null);
              setLunasProof(null);
              setTargetPayments([]);
            }
          }}
        >
          <AlertDialogContent className="border-border sm:max-w-2xl lg:max-w-3xl bg-card p-5 gap-3">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
                <CheckCircle className="w-4 h-4 text-primary" />
                Catat Pembayaran / Pelunasan Tagihan
              </AlertDialogTitle>
              <AlertDialogDescription className="text-xs text-muted-foreground">
                Catat pembayaran sisa tagihan customer dan unggah bukti pembayaran yang valid.
              </AlertDialogDescription>
            </AlertDialogHeader>

            {lunasUnknownOutcome && (
              <div className="bg-amber-500/10 border border-amber-500/40 text-amber-800 dark:text-amber-300 p-2.5 rounded-md text-xs flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Status Pembayaran Sebelumnya Belum Terkonfirmasi</p>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    Permintaan sebelumnya terputus atau timeout. Sistem mempertahankan kunci transaksi ({lunasIdempotencyKey.slice(0, 12)}...) agar percobaan ulang dengan nominal sama tidak menimbulkan pencatatan ganda.
                  </p>
                </div>
              </div>
            )}

            {lunasTargetItem && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 py-0.5 text-left">
                {/* Kolom 1: Ringkasan Tagihan & Riwayat Pembayaran */}
                <div className="rounded-lg border border-border/80 bg-muted/30 p-3 space-y-2 text-xs flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="font-semibold text-foreground text-xs border-b border-border/50 pb-1.5 flex items-center justify-between gap-2">
                      <span>Rincian Tagihan</span>
                      <span className="font-mono text-primary font-bold text-[11px]">
                        {lunasTargetItem.invoice || lunasTargetItem.orderNo}
                      </span>
                    </div>
                    {lunasTargetItem.invoice && lunasTargetItem.orderNo && (
                      <div className="flex justify-between items-center py-0.5">
                        <span className="text-muted-foreground">Nomor Order:</span>
                        <span className="font-mono text-foreground text-[11px]">{lunasTargetItem.orderNo}</span>
                      </div>
                    )}
                    <div className="flex justify-between items-center py-0.5">
                      <span className="text-muted-foreground">Customer:</span>
                      <span className="font-medium text-foreground">
                        {formatCustomerName(lunasTargetItem.customer || "-")}
                      </span>
                    </div>
                    <div className="flex justify-between items-center py-0.5">
                      <span className="text-muted-foreground">Nomor Polisi:</span>
                      <span className="font-mono font-semibold text-foreground">{lunasTargetItem.nopol || "-"}</span>
                    </div>
                    <div className="flex justify-between items-center py-0.5">
                      <span className="text-muted-foreground">Jenis Pengurusan:</span>
                      <span className="font-medium text-foreground text-right">
                        {lunasTargetItem.pengurusan || (lunasTargetItem as any).jenisLayanan || "Layanan Samsat"}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-border/40 text-center">
                      <div className="p-2 rounded bg-background/60 border border-border/50">
                        <p className="text-[10px] text-muted-foreground">Total Tagihan</p>
                        <p className="text-[11px] font-semibold text-foreground font-mono mt-0.5">
                          {formatRupiah(lunasTargetItem.totalTagihan || 0)}
                        </p>
                      </div>
                      <div className="p-2 rounded bg-background/60 border border-border/50">
                        <p className="text-[10px] text-muted-foreground">Sudah Terbayar</p>
                        <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">
                          {formatRupiah(lunasTargetItem.terbayar ?? lunasTargetItem.dibayar ?? (lunasTargetItem as any).uangMasuk ?? 0)}
                        </p>
                      </div>
                      <div className="p-2 rounded bg-rose-500/10 border border-rose-500/20">
                        <p className="text-[10px] text-rose-600 dark:text-rose-400 font-medium">Sisa Tagihan</p>
                        <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 font-mono mt-0.5">
                          {formatRupiah(lunasTargetItem.kekurangan ?? lunasTargetItem.sisa ?? 0)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between p-2 rounded-md bg-emerald-500/10 border border-emerald-500/20 text-[11px] text-emerald-800 dark:text-emerald-300">
                      <div className="flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="font-medium">Biaya Final & Supervisi Disetujui</span>
                      </div>
                      {lunasTargetItem.spvApprovedAt && (
                        <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                          {lunasTargetItem.spvApprovedAt}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Riwayat Pembayaran Sebelumnya */}
                  <div className="pt-2 border-t border-border/50 space-y-1.5">
                    <p className="text-[11px] font-semibold text-foreground flex items-center justify-between">
                      <span>Riwayat Pembayaran ({targetPayments.length})</span>
                      {isLoadingPayments && <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" />}
                    </p>
                    <ActionInlineError
                      compact
                      actionKey="finance-lunas-history"
                      error={actionFeedback.getError("finance-lunas-history")}
                      onDismiss={() => actionFeedback.clearError("finance-lunas-history")}
                    />
                    {targetPayments.length > 0 ? (
                      <div className="space-y-1">
                        {targetPayments.slice(0, 2).map((p: any, idx: number) => {
                          const isVoid = Boolean(p.is_void || p.isVoid);
                          const rawVerif = String(p.status_verifikasi || p.statusVerifikasi || "").trim().toUpperCase();
                          const verifLabel = rawVerif || "TERCATAT";
                          return (
                            <div
                              key={p.id || idx}
                              className={`p-2 rounded border text-[11px] flex items-center justify-between gap-2 ${
                                isVoid ? "bg-destructive/5 border-destructive/20 opacity-60" : "bg-background/70 border-border/50"
                              }`}
                            >
                              <div className="flex flex-col min-w-0">
                                <span className={`font-semibold font-mono ${isVoid ? "line-through text-muted-foreground" : "text-foreground"}`}>
                                  {formatRupiah(p.nominal || p.amount || 0)}
                                </span>
                                <span className="text-[10px] text-muted-foreground truncate">
                                  {(p.tanggal_bayar || p.tanggal || "-").slice(0, 10)} •{" "}
                                  {formatPaymentMethodDisplayLabel({
                                    snapshot: p.payment_method_snapshot || p.paymentMethodSnapshot,
                                    metode: p.metode_pembayaran || p.metodePembayaran,
                                    namaBank: p.nama_bank || p.namaBank,
                                  })}
                                </span>
                              </div>
                              {!isVoid && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <FinanceStatusBadge status={verifLabel} domain="payment">
                                    {verifLabel === "TERVERIFIKASI" ? "Sah" : verifLabel}
                                  </FinanceStatusBadge>
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="h-6 px-1.5 text-[10px] gap-1"
                                    onClick={() => {
                                      const accPaid = Number(lunasTargetItem.terbayar ?? lunasTargetItem.dibayar ?? p.nominal ?? 0);
                                      const accSisa = Math.max(0, Number(lunasTargetItem.totalTagihan || 0) - accPaid);
                                      const itemProof =
                                        p.bukti_pembayaran ||
                                        p.buktiPembayaran ||
                                        (p.document_id
                                          ? { documentId: p.document_id, fileUrl: documentRepository.getPreviewUrl(p.document_id), fileName: "Bukti_Pembayaran" }
                                          : undefined);
                                      setPrintKwitansiData({
                                        orderNo: lunasTargetItem.orderNo || lunasTargetItem.invoice || `ORD-${lunasTargetItem.id}`,
                                        invoiceNo: lunasTargetItem.invoice || lunasTargetItem.invoiceNo || `INV/${(lunasTargetItem.orderNo || "").replace(/^ORD-/, "")}`,
                                        kwitansiNo: `KW/${(lunasTargetItem.orderNo || "").replace(/^ORD-/, "")}/${p.id || "01"}`,
                                        customer: lunasTargetItem.customer || "Pelanggan",
                                        phone: lunasTargetItem.phone || (lunasTargetItem as any).nomorHp || "",
                                        nopol: lunasTargetItem.nopol || "-",
                                        layanan: lunasTargetItem.pengurusan || (lunasTargetItem as any).jenisLayanan || "Pengurusan Dokumen Kendaraan",
                                        tanggal: p.tanggal_bayar || p.tanggal || new Date().toISOString().split("T")[0],
                                        nominal: Number(p.nominal || p.amount || 0),
                                        totalTagihan: Number(lunasTargetItem.totalTagihan || 0),
                                        totalDibayar: accPaid,
                                        sisaTagihan: accSisa,
                                        metodePembayaran: p.metode_pembayaran || p.metodePembayaran || "Transfer Bank",
                                        buktiPembayaran: itemProof,
                                        kasirName: "Kasir SUN89",
                                      });
                                    }}
                                    title="Cetak Kwitansi Tanda Terima Setoran (A5 Landscape)"
                                  >
                                    <Printer className="w-2.5 h-2.5" />
                                    <span>Kwitansi</span>
                                  </Button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-[11px] text-muted-foreground italic bg-background/50 p-2 rounded border border-border/40">
                        {isLoadingPayments
                          ? "Memuat riwayat pembayaran..."
                          : (!extractValidInvoiceNo(lunasTargetItem)
                              ? "Order ini belum memiliki invoice resmi."
                              : "Belum ada riwayat pembayaran tambahan.")}
                      </p>
                    )}
                  </div>
                </div>

                {/* Kolom 2: Form Input Pembayaran & Upload Bukti Wajib */}
                <div className="space-y-3 text-xs">
                  {/* Nominal Pembayaran & Kalkulator Sisa */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] font-semibold text-foreground block">
                        Nominal Pembayaran <span className="text-destructive">*</span>
                      </Label>
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        onClick={() => {
                          const curSisa = Number(lunasTargetItem.kekurangan ?? lunasTargetItem.sisa ?? 0);
                          handleLunasAmountChange(curSisa);
                        }}
                        className="h-auto p-0 text-[11px] font-semibold"
                      >
                        Lunasi Sisa ({formatRupiah(Number(lunasTargetItem.kekurangan ?? lunasTargetItem.sisa ?? 0))})
                      </Button>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground z-10 pointer-events-none">
                        Rp
                      </span>
                      <Input
                        type="number"
                        min="1"
                        max={Number(lunasTargetItem.kekurangan ?? lunasTargetItem.sisa ?? 0)}
                        value={lunasAmount || ""}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value));
                          handleLunasAmountChange(val);
                        }}
                        placeholder="0"
                        className="pl-9 font-mono font-semibold text-xs"
                      />
                    </div>
                    {(() => {
                      const curSisa = Number(lunasTargetItem.kekurangan ?? lunasTargetItem.sisa ?? 0);
                      const sisaBerjalan = Math.max(0, curSisa - lunasAmount);
                      return (
                        <div className="flex justify-between items-center px-2.5 py-1.5 rounded bg-muted/40 border border-border/50 text-[11px]">
                          <span className="text-muted-foreground">Sisa Tagihan Setelah Bayar:</span>
                          <span className={`font-mono font-bold ${sisaBerjalan === 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                            {formatRupiah(sisaBerjalan)} {sisaBerjalan === 0 ? "(Lunas)" : "(Kurang Bayar)"}
                          </span>
                        </div>
                      );
                    })()}
                    {lunasAmount <= 0 && (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400 flex items-center gap-1 font-medium">
                        <AlertCircle className="w-3 h-3" />
                        Nominal pembayaran harus lebih besar dari Rp 0.
                      </p>
                    )}
                    {lunasAmount > Number(lunasTargetItem.kekurangan ?? lunasTargetItem.sisa ?? 0) && (
                      <p className="text-[10px] text-destructive flex items-center gap-1 font-medium">
                        <AlertCircle className="w-3 h-3" />
                        Nominal melebihi sisa tagihan ({formatRupiah(Number(lunasTargetItem.kekurangan ?? lunasTargetItem.sisa ?? 0))}).
                      </p>
                    )}
                  </div>

                  {/* Baris Tanggal & Metode Pembayaran */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-foreground block">
                        Tanggal Pembayaran <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        type="date"
                        value={lunasDate}
                        onChange={(e) => {
                          actionFeedback.clearError("finance-lunas-submit");
                          setLunasDate(e.target.value);
                        }}
                        className="text-xs"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-foreground block">
                        Metode / Kas Masuk <span className="text-destructive">*</span>
                      </Label>
                      {pmError && activeMethods.length === 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void refreshPaymentMethods()}
                          className="w-full h-9 text-xs gap-1.5 border-destructive/40 text-destructive"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Gagal memuat metode — Muat Ulang
                        </Button>
                      ) : (
                        <Select
                          disabled={isPmLoading && activeMethods.length === 0}
                          value={
                            lunasMethodId ||
                            (activeMethods.filter((m) => m.nama_metode === lunasMethod).length === 1
                              ? activeMethods.find((m) => m.nama_metode === lunasMethod)?.id
                              : "") ||
                            ""
                          }
                          onValueChange={(methodId) => {
                            actionFeedback.clearError("finance-lunas-submit");
                            const picked = activeMethods.find((m) => m.id === methodId);
                            setLunasMethodId(picked?.id || methodId);
                            setLunasMethod(picked?.nama_metode || "");
                          }}
                        >
                          <SelectTrigger className="h-9 text-xs font-normal">
                            <SelectValue placeholder={isPmLoading && activeMethods.length === 0 ? "Memuat metode..." : "Pilih metode pembayaran"} />
                          </SelectTrigger>
                          <SelectContent>
                            {activeMethods.filter((m) => m.nama_metode?.trim()).length > 0 ? (
                              activeMethods
                                .filter((m) => m.nama_metode?.trim())
                                .map((m) => (
                                  <SelectItem key={m.id} value={m.id}>
                                    {formatPaymentMethodDropdownLabel(m)}
                                  </SelectItem>
                                ))
                            ) : (
                              <SelectItem value="__empty_lunas_method__" disabled>
                                {isPmLoading ? "Memuat metode pembayaran..." : "Belum ada metode aktif di Master Data"}
                              </SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  </div>

                  {/* Unggah Bukti Pembayaran (WAJIB) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5 text-primary" />
                        Bukti Pembayaran / Struk Transfer <span className="text-destructive">*</span>
                      </label>
                      <span className={lunasProof ? "text-emerald-600 font-semibold text-[10px]" : "text-destructive font-semibold text-[10px]"}>
                        {lunasProof ? "✓ Terlampir" : "Wajib Diunggah"}
                      </span>
                    </div>

                    {lunasProof ? (
                      <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0 flex items-center gap-1.5">
                            <FileIcon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="font-mono text-[11px] truncate text-foreground font-medium">
                              {lunasProof.fileName}
                            </span>
                            <span className="text-[10px] text-muted-foreground uppercase shrink-0">
                              ({lunasProof.fileType}{lunasProof.fileSize ? ` • ${lunasProof.fileSize}` : ""})
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            {(lunasProofPreviewUrl || lunasProof.fileUrl) && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-6 px-1.5 text-[10px] gap-1 text-primary hover:bg-primary/10"
                                onClick={() => {
                                  const target = lunasProofPreviewUrl || lunasProof.fileUrl;
                                  if (target) window.open(target, "_blank", "noopener,noreferrer");
                                }}
                                title="Buka pratinjau penuh di tab baru"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span>Buka</span>
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => {
                                setLunasProof(null);
                                setLunasProofPreviewUrl("");
                              }}
                              className="h-6 w-6 text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                              aria-label="Hapus bukti pembayaran"
                              title="Hapus / ganti berkas"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>

                        {lunasProof.fileType === "pdf" ? (
                          lunasProofPreviewUrl || lunasProof.fileUrl ? (
                            <iframe
                              src={lunasProofPreviewUrl || lunasProof.fileUrl}
                              title={`Preview ${lunasProof.fileName}`}
                              className="w-full h-24 rounded border border-border bg-white"
                            />
                          ) : (
                            <div className="h-20 flex items-center justify-center rounded border border-dashed border-border bg-background text-[11px] text-muted-foreground">
                              Memuat pratinjau dokumen PDF...
                            </div>
                          )
                        ) : (lunasProofPreviewUrl || lunasProof.fileUrl) ? (
                          <div className="w-full rounded border border-border bg-white p-1 flex items-center justify-center max-h-24 overflow-hidden">
                            <img
                              src={lunasProofPreviewUrl || lunasProof.fileUrl}
                              alt={`Preview ${lunasProof.fileName}`}
                              className="max-h-22 w-auto object-contain"
                            />
                          </div>
                        ) : (
                          <div className="h-20 flex items-center justify-center rounded border border-dashed border-border bg-background text-[11px] text-muted-foreground">
                            Memuat pratinjau gambar...
                          </div>
                        )}
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center p-3 border border-dashed border-primary/40 rounded-lg bg-background hover:bg-muted/30 cursor-pointer transition-colors">
                        <Upload className="w-4 h-4 text-primary mb-1" />
                        <span className="text-[11px] font-medium text-foreground">
                          {isUploadingLunasProof ? "Mengunggah..." : "Klik untuk upload bukti pembayaran (Wajib)"}
                        </span>
                        <span className="text-[10px] text-muted-foreground">JPG, PNG, PDF, HEIC (Maks. 5 MB)</span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.heic,.HEIC"
                          className="hidden"
                          disabled={isUploadingLunasProof || isSubmittingLunas}
                          onChange={handleUploadLunasProof}
                        />
                      </label>
                    )}
                    <ActionInlineError
                      compact
                      actionKey="finance-lunas-proof"
                      error={actionFeedback.getError("finance-lunas-proof")}
                      onDismiss={() => actionFeedback.clearError("finance-lunas-proof")}
                    />
                  </div>
                </div>
              </div>
            )}

            <ActionInlineError
              actionKey="finance-lunas-submit"
              error={actionFeedback.getError("finance-lunas-submit")}
              onDismiss={() => actionFeedback.clearError("finance-lunas-submit")}
              onRetry={handleConfirmLunas}
              isRetrying={isSubmittingLunas}
              className="mt-2"
            />
            <AlertDialogFooter className="mt-3 gap-2">
              <AlertDialogCancel
                disabled={isSubmittingLunas || isUploadingLunasProof}
                onClick={() => {
                  actionFeedback.clearByPrefix("finance-lunas-");
                  setLunasUnknownOutcome(false);
                  setLunasTargetItem(null);
                  setLunasProof(null);
                  setTargetPayments([]);
                }}
                className="h-9 text-xs px-4 font-medium"
              >
                Batal
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={
                  isSubmittingLunas ||
                  isUploadingLunasProof ||
                  !lunasProof ||
                  lunasAmount <= 0 ||
                  lunasAmount > Number(lunasTargetItem?.kekurangan ?? lunasTargetItem?.sisa ?? 0)
                }
                onClick={(e) => {
                  e.preventDefault();
                  handleConfirmLunas();
                }}
                className="h-9 text-xs px-4 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-xs flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmittingLunas ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Memproses...
                  </>
                ) : (
                  "Simpan Pembayaran"
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* MODAL CETAK INVOICE A5 RESMI */}
        <InvoiceA5Dialog
          open={!!printInvoiceData}
          onOpenChange={(open) => {
            if (!open) setPrintInvoiceData(null);
          }}
          data={printInvoiceData}
        />

        {renderKwitansiModal()}
        {renderVoidHistoryModal()}
      </div>
    );
  }

  if (tab === "profit-pending") {
    const filteredProfitPendingData = profitPendingData;

    const totalMasukPending = filteredProfitPendingData.reduce((acc: number, item: any) => acc + (item.totalUangMasuk || item.uangMasuk || 0), 0);
    const totalDanaTitipan = filteredProfitPendingData.reduce((acc: number, item: any) => acc + (item.danaTitipanPajak || item.biayaSamsat || 0), 0);
    const totalSelisihKas = filteredProfitPendingData.reduce((acc: number, item: any) => acc + (item.selisihKasSementara || 0), 0);
    const totalEstimasiProfit = filteredProfitPendingData.reduce((acc: number, item: any) => acc + (item.estimasiProfit || item.profit || 0), 0);

    const profitPendingColumns: Column[] = [
      { key: "tanggal", label: "Tanggal Order", filterable: true, filterType: "text" as const },
      {
        key: "orderNo",
        label: "Nomor Order",
        filterable: true,
        filterType: "text" as const,
        render: (_val: any, item: any) => (
          <span className="font-mono text-xs font-semibold text-primary">
            {item.orderNo || item.invoice || "-"}
          </span>
        ),
      },
      {
        key: "tanggalUangMasuk",
        label: "Tanggal Uang Masuk",
        render: (_val: any, item: any) => {
          const isPaid = Number(item.totalUangMasuk || item.uangMasuk || 0) > 0;
          if (!isPaid) return <span className="text-muted-foreground italic text-xs">-</span>;
          return <span className="font-mono text-[11px] text-muted-foreground/85 whitespace-nowrap">{formatDateDDMMYYYY(item.tanggalUangMasuk || item.tanggal || "-")}</span>;
        },
      },
      { 
        key: "nopol", 
        label: "Nomor Polisi", 
        filterable: true, 
        filterType: "text" as const,
        render: (value: string) => <PlateNumberBadge plate={value || "-"} />
      },
      { 
        key: "customer", 
        label: "Nama Customer", 
        filterable: true, 
        filterType: "text" as const,
        render: (value: string) => <span className="font-semibold text-foreground">{formatCustomerName(value)}</span>
      },
      { key: "pengurusan", label: "Jenis Pengurusan" },
      {
        key: "metodePembayaran",
        label: "Metode Pembayaran",
        filterable: true,
        filterType: "select" as const,
        filterOptions: (() => {
          const masterCategories = Array.from(
            new Set(
              paymentMethodStore
                .getAll()
                .map((m) => getPaymentMethodFilterCategory(m))
                .filter(Boolean)
            )
          );
          return masterCategories.length > 0 ? masterCategories : ["Tunai", "Transfer Bank"];
        })(),
        filterMatch: (item: any, filterVal: string) => {
          const isPaid = Number(item.totalUangMasuk || item.uangMasuk || 0) > 0;
          if (!isPaid) return false;
          const cat = getPaymentMethodFilterCategory({
            snapshot: item.paymentMethodSnapshot || item.payment_method_snapshot,
            metode: item.metodePencairan || item.metodePembayaran,
            bank: item.namaBank || item.bank || item.rekening,
          });
          return cat !== "" && cat === getPaymentMethodFilterCategory(filterVal);
        },
        exportValue: (_val: any, item: any) => {
          const isPaid = Number(item.totalUangMasuk || item.uangMasuk || 0) > 0;
          if (!isPaid) return "—";
          return formatPaymentMethodExportText(item);
        },
        sortValue: (item: any) => {
          const isPaid = Number(item.totalUangMasuk || item.uangMasuk || 0) > 0;
          if (!isPaid) return "";
          return formatPaymentMethodExportText(item);
        },
        render: (_val: any, item: any) => {
          const isPaid = Number(item.totalUangMasuk || item.uangMasuk || 0) > 0;
          if (!isPaid) {
            return renderPaymentMethodCell({ paymentMethod: "" });
          }
          return renderPaymentMethodCell(item);
        },
      },
      { 
        key: "totalTagihan", 
        label: "Total Tagihan",
        align: "right" as const,
        render: (val: number) => (
          <span className="font-mono tabular-nums text-xs text-muted-foreground">
            {formatRupiah(val || 0)}
          </span>
        )
      },
      { 
        key: "totalUangMasuk", 
        label: "Total Terbayar",
        align: "right" as const,
        render: (val: number) => (
          <span className="font-mono tabular-nums text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            {formatRupiah(val || 0)}
          </span>
        )
      },
      { 
        key: "danaTitipanPajak", 
        label: "Biaya Pokok Samsat",
        align: "right" as const,
        render: (val: number) => (
          <span className="font-mono tabular-nums text-xs text-rose-500 font-medium" title="Biaya pokok resmi Samsat/Kas Negara (Pass-through)">
            {formatRupiah(val || 0)}
          </span>
        )
      },
      { 
        key: "totalUangKeluarAktual", 
        label: "Uang Keluar Aktual",
        align: "right" as const,
        render: (val: number) => (
          <span className="font-mono tabular-nums text-xs text-rose-600 dark:text-rose-400">
            {formatRupiah(val || 0)}
          </span>
        )
      },
      { 
        key: "selisihKasSementara", 
        label: "Selisih Kas Sementara",
        align: "right" as const,
        render: (val: number) => (
          <span className="font-mono tabular-nums text-xs font-bold text-foreground">
            {formatRupiah(val || 0)}
          </span>
        )
      },
      { 
        key: "estimasiProfit", 
        label: "Estimasi Profit",
        align: "right" as const,
        render: (val: number) => (
          <div className="inline-flex items-baseline justify-end gap-1 whitespace-nowrap">
            <span className="font-mono tabular-nums text-xs font-bold text-amber-600 dark:text-amber-400">
              {formatRupiah(val || 0)}
            </span>
            <span className="text-xs text-muted-foreground uppercase tracking-wider font-medium">
              (Est.)
            </span>
          </div>
        )
      },
      { 
        key: "statusPengerjaan", 
        label: "Status Pengerjaan",
        render: (val: string, item: any) => {
          const statusLabel = val || (item.currentStep ? `Tahap ${item.currentStep}` : "Proses");
          return (
            <div className="flex flex-col">
              <FinanceStatusBadge status={statusLabel} domain="work" />
            </div>
          );
        }
      },
      { 
        key: "invoice", 
        label: "Invoice",
        render: (val: string) => <span className="font-mono text-[11px] text-muted-foreground/85 font-medium whitespace-nowrap">{val || "-"}</span>
      },
      {
        key: "aksi",
        label: "Aksi",
        align: "right" as const,
        render: (_val: any, item: any) => {
          const ordNo = item.orderNo || item.invoice || "";
          return (
            <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 px-2 text-[11px] gap-1 text-primary hover:text-primary hover:bg-primary/5 border-primary/40 font-medium whitespace-nowrap"
                onClick={() => {
                  const targetUrl = ordNo ? `/order/tracking?orderNo=${encodeURIComponent(ordNo)}` : `/order/tracking`;
                  navigate(targetUrl);
                }}
                title="Lacak progres berkas di Order Tracking"
              >
                <ArrowUpRight className="w-3 h-3 text-primary" />
                <span>Lacak</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted font-medium whitespace-nowrap"
                onClick={() => setViewingItem({ item, subTabTitle: "Profit Terpending", columns: profitPendingColumns })}
                title="Lihat rincian transaksi"
              >
                <Eye className="w-3 h-3" />
                <span>Detail</span>
              </Button>
            </div>
          );
        },
      },
    ];

    return (
      <div className="flex-1 flex flex-col min-h-0 space-y-4">
        {renderSubTabHeader("Profit Terpending", "Transaksi lunas yang proses pengerjaannya sedang berjalan")}



        <Card className="p-3.5 sm:p-4 border border-border bg-card shadow-xs md:h-[calc(100vh-140px)] min-h-[520px] flex flex-col shrink-0">
          <EnhancedTableWithDialogs
            columns={profitPendingColumns}
            data={filteredProfitPendingData}
            subTabTitle="Profit Terpending"
            suppressTrailingActionColumn={true}
            searchPlaceholder="Cari nama customer, nomor polisi, invoice, alasan..."
            hideAddButton={true}
            hideEditButton={true}
            hideDeleteButton={true}
          />
        </Card>

        {/* Standardized Neutral Financial Summary in Normal Document Flow Below Table */}
        <div className="pt-2 pb-8 shrink-0">
          <FinanceSummary
            items={[
              {
                id: "masuk-pending",
                label: "Total Uang Masuk Terverifikasi",
                value: totalMasukPending,
                type: "inflow",
                subtitle: `${filteredProfitPendingData.length} order lunas berjalan`,
              },
              {
                id: "titipan-samsat",
                label: "Dana Titipan Samsat (Pass-Through)",
                value: totalDanaTitipan,
                type: "outflow",
                subtitle: "Kewajiban pajak ke kas negara",
              },
              {
                id: "selisih-kas",
                label: "Selisih Kas Sementara",
                value: totalSelisihKas,
                type: "neutral",
                subtitle: "Uang masuk - beban aktual",
              },
              {
                id: "estimasi-profit",
                label: "Total Estimasi Profit",
                value: totalEstimasiProfit,
                type: "neutral",
                subtitle: "Menunggu pengerjaan tuntas",
              },
            ]}
            columnsCount={4}
          />
        </div>

        {renderKwitansiModal()}
        {renderVoidHistoryModal()}
      </div>
    );
  }

    if (tab === "cashback-pending") {
    const mergedCashbackMap = new Map<string, any>();
    cashbackPendingData.forEach((item: any) => {
      const k = String(item.orderNo || `inv:${item.id}`);
      mergedCashbackMap.set(k, item);
    });
    refundPendingData.forEach((inv: any) => {
      if (inv.cashbackCompletionStatus === "COMPLETED" || inv.cashbackCompletedAt) return;
      const k = String(inv.orderNo || `inv:${inv.id}`);
      if (mergedCashbackMap.has(k)) return;
      const total = Number(inv.totalTagihan || 0);
      const paid = Number(inv.terbayar ?? inv.dibayar ?? 0);
      const overpayment = Number(inv.overpayment || Math.max(0, paid - total));
      if (overpayment <= 0) return;
      const linkedOrd = inv.orderNo ? orderRepository.getByOrderNo(inv.orderNo) : null;
      const isCompleted = linkedOrd
        ? (
            String((linkedOrd as any).statusPengerjaan || (linkedOrd as any).salesSnapshotStatus || "").trim() === "Selesai" ||
            Boolean((linkedOrd as any).isArchived) ||
            (linkedOrd.currentStep !== undefined && linkedOrd.currentStep >= 8)
          )
        : true;
      const hasFinalCost = isCompleted ? true : (linkedOrd ? Boolean(linkedOrd.isVerified || Number((linkedOrd as any).finalCost) > 0 || linkedOrd.documentApproval?.stage5Verified || linkedOrd.currentStep >= 6) : true);
      const isSupervisiApproved = isCompleted ? true : (linkedOrd ? Boolean(linkedOrd.approvedBySpv || linkedOrd.documentApproval?.stage6Approved || linkedOrd.currentStep >= 7) : true);
      const fallbackSnap =
        (inv as any).refundAccount?.paymentMethodSnapshot ||
        (inv as any).paymentMethodSnapshot ||
        (inv as any).payment_method_snapshot ||
        (linkedOrd?.payment as any)?.paymentMethodSnapshot ||
        undefined;
      const fallbackMethodId =
        (inv as any).refundAccount?.paymentMethodId ||
        (inv as any).paymentMethodId ||
        (linkedOrd?.payment as any)?.paymentMethodId ||
        undefined;
      const fallbackMethodSrc =
        (inv as any).refundAccount?.metode ||
        linkedOrd?.payment?.metodePembayaran ||
        inv.metodePembayaran ||
        "";
      const fallbackBankSrc =
        (inv as any).refundAccount?.bank ||
        (linkedOrd?.payment as any)?.namaBank ||
        inv.bank ||
        "";
      const fallbackCat = getPaymentMethodFilterCategory({
        snapshot: fallbackSnap,
        metode: fallbackMethodSrc,
        bank: fallbackBankSrc,
      });
      const isFallbackCash = fallbackCat === "Tunai";
      const fallbackBankResolved = isFallbackCash
        ? ""
        : extractCanonicalBankDisplayName(fallbackBankSrc) ||
          extractCanonicalBankDisplayName(fallbackMethodSrc) ||
          cleanPaymentDisplayToken(fallbackBankSrc);
      const fallbackMethodDisplay = formatPaymentMethodDisplayLabel(
        {
          snapshot: fallbackSnap,
          metode: fallbackMethodSrc,
          namaBank: fallbackBankResolved,
        },
        { fallback: "" }
      );
      mergedCashbackMap.set(k, {
        ...inv,
        orderNo: inv.orderNo || linkedOrd?.orderNo || "-",
        nopol: linkedOrd?.nopol || inv.nopol || "-",
        customer: linkedOrd?.customer || inv.customer || "-",
        phone: linkedOrd?.nomorHP || (inv as any).phone || "-",
        tanggalMasukBerkas: linkedOrd?.tanggalMasukBerkas || inv.tanggal || "-",
        pengurusan: linkedOrd?.layanan || inv.jenisLayanan || inv.layanan || "Layanan Samsat",
        uangMasuk: paid > 0 ? paid : total,
        nominalKelebihan: overpayment,
        nominalKomisi: 0,
        jumlahCashback: overpayment,
        cashback: overpayment,
        status: inv.refundStatus === "PROCESSED" ? "Dibayar" : "Pending",
        statusCashback: inv.refundStatus === "PROCESSED" ? "Dibayar" : "Pending",
        hasFinalCost,
        isSupervisiApproved,
        isPayoutGated: !hasFinalCost || !isSupervisiApproved,
        payoutGatingReason: !hasFinalCost ? "Biaya final belum ditetapkan (Stage 5)" : (!isSupervisiApproved ? "Menunggu persetujuan Supervisi (Stage 6)" : ""),
        paymentMethodId: fallbackMethodId,
        paymentMethodSnapshot: fallbackSnap,
        metodePembayaran: fallbackMethodDisplay || (fallbackCat || ""),
        namaBank: fallbackBankResolved,
        nomorRekening: isFallbackCash
          ? ""
          : cleanPaymentDisplayToken(
              (inv as any).refundAccount?.noRekening ||
                linkedOrd?.payment?.noRekening ||
                (inv as any).noRekening
            ),
        namaPemilikRekening: isFallbackCash
          ? ""
          : cleanPaymentDisplayToken(
              (inv as any).refundAccount?.namaRekening ||
                linkedOrd?.payment?.namaRekening ||
                (inv as any).namaRekening
            ),
        alasanPending: (inv as any)?.alasan_pending || (inv as any)?.alasan || "Kelebihan pembayaran konsumen yang perlu dikembalikan",
      });
    });
    const displayCashbackData = Array.from(mergedCashbackMap.values());
    const isItemPaid = (item: any) =>
      item?.status === "Dibayar" ||
      item?.cashbackStatus === "REALIZED" ||
      item?.refundStatus === "PROCESSED";

    const totalKelebihan = displayCashbackData.reduce((acc: number, item: any) => acc + (item.nominalKelebihan || item.jumlahCashback || 0), 0);
    const totalPendingCount = displayCashbackData.filter((item: any) => !isItemPaid(item)).length;
    const totalSudahDibayarCount = displayCashbackData.length - totalPendingCount;
    const totalHistoryNominal = cashbackHistoryData.reduce(
      (acc: number, item: any) => acc + Number(item.jumlahCashback || item.nominalKelebihan || item.nominalKomisi || 0),
      0
    );

    const cashbackPendingColumns: Column[] = [
      { 
        key: "tanggalMasukBerkas", 
        label: "Masuk Berkas", 
        filterable: true, 
        filterType: "text" as const,
        render: (val: string, item: any) => (
          <span className="font-mono text-[11px] text-muted-foreground/85 whitespace-nowrap">
            {formatDateDDMMYYYY(val || item.tanggal || "-")}
          </span>
        ),
      },
      { 
        key: "orderNo", 
        label: "Nomor Order", 
        filterable: true, 
        filterType: "text" as const,
        render: (_val: any, item: any) => (
          <span className="font-mono text-[11px] text-muted-foreground/85 font-medium whitespace-nowrap">
            {item.orderNo || item.invoice || "-"}
          </span>
        ),
      },
      { 
        key: "nopol", 
        label: "Nomor Polisi", 
        filterable: true, 
        filterType: "text" as const,
        render: (value: string) => <PlateNumberBadge plate={value || "-"} />
      },
      { 
        key: "customer", 
        label: "Nama Customer", 
        filterable: true, 
        filterType: "text" as const,
        render: (value: string) => <span className="font-semibold text-foreground">{formatCustomerName(value)}</span>
      },
      {
        key: "phone",
        label: "Nomor Telepon",
        render: (_val: any, item: any) => {
          const phone = item.phone || item.nomorHp || item.noHp || "";
          const hasPhone = phone && phone.replace(/[^0-9]/g, "").length >= 8;
          if (!hasPhone) {
            return <span className="text-muted-foreground text-xs italic">-</span>;
          }
          const cleanPhone = phone.replace(/[^0-9]/g, "");
          const waPhone = cleanPhone.startsWith("0") ? `62${cleanPhone.slice(1)}` : (cleanPhone.startsWith("8") ? `62${cleanPhone}` : cleanPhone);
          const sisaKelebihan = formatRupiah(item.nominalKelebihan || item.jumlahCashback || 0);
          const textMsg = encodeURIComponent(
            `Halo ${item.customer}, kami dari ${billingProfile.companyName} menginformasikan ada pengembalian dana / kelebihan bayar pengurusan ${item.pengurusan || item.jenisLayanan} (No. Polisi: ${item.nopol || "-"}, Order: ${item.orderNo || item.invoice || "-"}) sebesar ${sisaKelebihan}. Mohon konfirmasi rekening tujuan pengembalian. Terima kasih.`
          );
          return (
            <div className="inline-flex items-center gap-1 whitespace-nowrap">
              {billingProfile.isCompanyApproved ? (
                <a
                  href={`https://wa.me/${waPhone}?text=${textMsg}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center p-0.5 rounded text-emerald-600 hover:text-emerald-700 hover:bg-emerald-500/10 transition-colors shrink-0"
                  onClick={(e) => e.stopPropagation()}
                  title={`Hubungi WA (${phone})`}
                >
                  <MessageCircle className="w-3 h-3 shrink-0" />
                </a>
              ) : (
                <button
                  type="button"
                  className="inline-flex items-center p-0.5 rounded text-amber-600 hover:bg-amber-500/10 transition-colors shrink-0"
                  onClick={(e) => {
                    e.stopPropagation();
                    toast.error("Profil perusahaan Belum Dikonfigurasi / menunggu persetujuan SSOT di Settings.");
                  }}
                  title="Belum Dikonfigurasi (PENDING APPROVAL SSOT)"
                >
                  <MessageCircle className="w-3 h-3 shrink-0" />
                </button>
              )}
              <span className="font-mono text-foreground/90 whitespace-nowrap">{phone}</span>
            </div>
          );
        },
      },
      { key: "pengurusan", label: "Jenis Pengurusan" },
      { 
        key: "uangMasuk", 
        label: "Uang Masuk dari Konsumen",
        align: "right" as const,
        render: (val: number, item: any) => (
          <span className="font-mono tabular-nums text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            {formatRupiah(val ?? item.terbayar ?? item.dibayar ?? 0)}
          </span>
        )
      },
      { 
        key: "totalTagihan", 
        label: "Total Tagihan",
        align: "right" as const,
        render: (val: number) => (
          <span className="font-mono tabular-nums text-xs font-medium text-foreground">
            {formatRupiah(val || 0)}
          </span>
        )
      },
      { 
        key: "nominalKelebihan", 
        label: "Kelebihan Bayar",
        align: "right" as const,
        render: (val: number, item: any) => {
          const amount = Number(val ?? item.jumlahCashback ?? 0);
          return (
            <span className="font-mono tabular-nums text-xs font-bold text-blue-600 dark:text-blue-400">
              {amount > 0 ? formatRupiah(amount) : "-"}
            </span>
          );
        }
      },
      {
        key: "metodePembayaran",
        label: "Metode Pembayaran",
        filterable: true,
        filterType: "select" as const,
        filterOptions: ["Tunai", "Transfer Bank", "-"],
        filterMatch: (item: any, filterVal: string) => {
          const cat = getPaymentMethodFilterCategory(item);
          if (filterVal === "-") return !cat;
          return cat !== "" && cat === getPaymentMethodFilterCategory(filterVal);
        },
        render: (_val: any, item: any) => renderPaymentMethodCell(item),
        exportValue: (_val: any, item: any) => formatPaymentMethodExportText(item),
        sortValue: (item: any) => formatPaymentMethodExportText(item),
      },
      { 
        key: "status", 
        label: "Status",
        filterable: true,
        filterType: "select" as const,
        filterOptions: ["Pending", "Dibayar", "Menunggu Supervisi"],
        render: (val: string, item: any) => {
          const isPaid = val === "Dibayar" || isItemPaid(item);
          if (isPaid) {
            return <FinanceStatusBadge status="Dibayar" domain="cashback" />;
          }
          if (item.isPayoutGated) {
            const reason = !item.hasFinalCost ? "Biaya Final Belum Ada" : "Menunggu Supervisi";
            return (
              <FinanceStatusBadge
                status={reason}
                domain="cashback"
                title={item.payoutGatingReason || "Menunggu persetujuan Supervisi (Stage 6)"}
              >
                <Lock />
                <span>{reason}</span>
              </FinanceStatusBadge>
            );
          }
          return <FinanceStatusBadge status="Pending" domain="cashback" />;
        }
      },
      {
        key: "aksi",
        label: "Aksi",
        align: "right" as const,
        render: (_val: any, item: any) => {
          const isPaid =
      item.status === "Dibayar" ||
      item.cashbackStatus === "REALIZED" ||
      item.refundStatus === "PROCESSED";
          const isGated = Boolean(item.isPayoutGated);
          const gatingReason = item.payoutGatingReason || (!item.hasFinalCost ? "Biaya Final Belum Ada" : "Menunggu persetujuan Supervisi (Stage 6)");

          return (
            <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
              {isPaid ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2.5 text-[11px] gap-1 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 border-emerald-500/40 font-semibold whitespace-nowrap"
                    onClick={() => {
                      actionFeedback.clearError("finance-cashback-selesai");
                      setSelesaiInfoItem(item);
                    }}
                    title="Selesaikan transaksi cashback yang sudah dicairkan"
                  >
                    <CheckCircle className="w-3 h-3 text-emerald-600" />
                    <span>Selesai</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-6 px-2 text-[11px] gap-1 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium whitespace-nowrap"
                    onClick={() => {
                      setPrintVoucherData({
                        orderNo: item.orderNo || item.invoice || `ORD-${item.id}`,
                        invoiceNo: item.invoice || (item.orderNo ? `INV/${item.orderNo.replace(/^ORD-/, "")}` : "INV-001"),
                        voucherNo: `VCR-REF/${(item.orderNo || `ORD-${item.id}`).replace(/^ORD-/, "")}`,
                        customer: item.customer || "Konsumen",
                        phone: item.phone || item.nomorHp || "",
                        nopol: item.nopol || "-",
                        layanan: item.pengurusan || item.jenisLayanan || "Pengurusan Dokumen Kendaraan",
                        tanggal: item.refundProcessedAt || item.cashbackPaidAt || item.tanggalMasukBerkas || item.tanggal || new Date().toISOString().split("T")[0],
                        nominal: Number(item.refundedAmount || item.nominalKelebihan || item.jumlahCashback || 0),
                        metode: (item as any).refundAccount?.metode || item.metodePembayaran || "Transfer Bank",
                        bank: (item as any).refundAccount?.bank || item.bank || "",
                        noRekening: (item as any).refundAccount?.noRekening || item.noRekening || "",
                        namaRekening: item.customer || "Konsumen",
                        catatan: "Bukti Voucher Pengeluaran Kas (Refund)",
                        approvedBy: "Supervisor Finansial",
                        kasirName: "Kasir SUN89",
                        buktiPencairan: (item as any).refundProof || (item as any).cashbackProof || (Array.isArray(item.payoutHistory) ? item.payoutHistory.find((p: any) => p.proofUrl)?.proofUrl : undefined),
                      });
                    }}
                    title="Cetak Voucher Pengeluaran Kas (Bukti Refund A5)"
                  >
                    <Printer className="w-3 h-3 text-slate-600 dark:text-slate-400" />
                    <span>Cetak</span>
                  </Button>
                  {canVoidFinancialRecords && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-6 px-1.5 text-[10px] gap-1 text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30 font-medium whitespace-nowrap"
                      onClick={() => {
                        actionFeedback.clearError("finance-cashback-void");
                        setVoidTargetCashback({
                          invoiceId: item.id,
                          nominal: Number(item.nominalKelebihan || item.jumlahCashback || 0),
                          orderNo: item.orderNo || item.invoice || `INV-${item.id}`,
                          customer: item.customer || "Konsumen"
                        });
                        setVoidReasonText("");
                      }}
                      title="Batalkan pencairan cashback (Koreksi kas kantor dan pulihkan status)"
                    >
                      <Undo2 className="w-2.5 h-2.5 text-destructive" />
                      <span>Void</span>
                    </Button>
                  )}
                </>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isGated}
                  className={cn(
                    "h-6 px-2.5 text-[11px] gap-1 font-semibold whitespace-nowrap",
                    isGated
                      ? "opacity-50 cursor-not-allowed text-muted-foreground border-border bg-muted/30"
                      : "text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950/40 border-blue-500/40"
                  )}
                  onClick={() => {
                    if (isGated) {
                      toast.warning(`Pencairan belum dapat diproses: ${gatingReason}`);
                      return;
                    }
                    handleOpenCashbackConfirm(item);
                  }}
                  title={isGated ? `Pencairan belum dapat diproses: ${gatingReason}` : "Cairkan pengembalian kelebihan bayar"}
                >
                  <CheckCircle className="w-3 h-3 text-blue-600" />
                  <span>Cairkan</span>
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted font-medium whitespace-nowrap"
                onClick={() => setViewingItem({ item, subTabTitle: "Cashback terpending", columns: cashbackPendingColumns })}
                title="Lihat rincian transaksi"
              >
                <Eye className="w-3 h-3" />
                <span>Detail</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground border-border hover:bg-muted font-medium"
                onClick={() => handleOpenEditCashback(item)}
                title="Edit data transaksi cashback"
              >
                <Pencil className="w-3 h-3" />
                <span>Edit</span>
              </Button>
            </div>
          );
        }
      }
    ];

    const cashbackHistoryColumns: Column[] = [
      {
        key: "orderNo",
        label: "No. Order / Invoice",
        filterable: true,
        filterType: "text" as const,
        render: (val: string, item: any) => (
          <span className="font-mono text-[11px] text-muted-foreground/85 font-medium whitespace-nowrap">
            {val && val !== "-" ? val : item.invoice || item.invoiceNo || "-"}
          </span>
        ),
      },
      {
        key: "customer",
        label: "Nama Customer",
        filterable: true,
        filterType: "text" as const,
        render: (value: string) => (
          <span className="font-semibold text-foreground">{formatCustomerName(value)}</span>
        ),
      },
      {
        key: "nopol",
        label: "Plat No.",
        filterable: true,
        filterType: "text" as const,
        render: (value: string) => <PlateNumberBadge plate={value || "-"} />,
      },
      {
        key: "jumlahCashback",
        label: "Nominal Cashback",
        align: "right" as const,
        render: (val: number, item: any) => (
          <span className="font-mono tabular-nums text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {formatRupiah(Number(val ?? item.nominal ?? item.nominalKelebihan ?? item.nominalKomisi ?? 0))}
          </span>
        ),
      },
      {
        key: "tanggalPencairan",
        label: "Tgl Pencairan",
        filterable: true,
        filterType: "text" as const,
        render: (val: string, item: any) => (
          <span className="font-mono text-[11px] text-muted-foreground/85 whitespace-nowrap">
            {formatDateDDMMYYYY((val || item.cashbackPaidAt || item.refundProcessedAt || "-").slice(0, 10))}
          </span>
        ),
      },
      {
        key: "metodePembayaran",
        label: "Metode Pembayaran",
        filterable: true,
        filterType: "select" as const,
        filterOptions: ["Tunai", "Transfer Bank", "-"],
        filterMatch: (item: any, filterVal: string) => {
          const cat = getPaymentMethodFilterCategory(item);
          if (filterVal === "-") return !cat;
          return cat !== "" && cat === getPaymentMethodFilterCategory(filterVal);
        },
        render: (_val: any, item: any) => renderPaymentMethodCell(item),
        exportValue: (_val: any, item: any) => formatPaymentMethodExportText(item),
        sortValue: (item: any) => formatPaymentMethodExportText(item),
      },
      {
        key: "petugasPencairan",
        label: "Petugas",
        filterable: true,
        filterType: "text" as const,
        render: (val: string, item: any) =>
          val || item.cashbackCompletedBy || item.cashbackPaidBy || item.refundProcessedBy || "-",
      },
      {
        key: "catatan",
        label: "Catatan",
        render: (val: string, item: any) => (
          <span className="text-xs text-muted-foreground line-clamp-1" title={val || item.cashbackCompletionNotes || "-"}>
            {val || item.cashbackCompletionNotes || "-"}
          </span>
        ),
      },
      {
        key: "statusCashback",
        label: "Status",
        filterable: true,
        filterType: "select" as const,
        filterOptions: ["Dibayar", "Selesai"],
        render: (val: string) => (
          <FinanceStatusBadge status={val || "Dibayar"} domain="cashback" />
        ),
      },
      {
        key: "aksi",
        label: "Aksi",
        align: "right" as const,
        render: (_: any, item: any) => (
          <div className="flex items-center justify-end" onClick={(e) => e.stopPropagation()}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              data-testid="btn-hapus-riwayat-cashback"
              className="h-6 px-2.5 text-[11px] gap-1 text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30 font-semibold whitespace-nowrap"
              onClick={() => {
                actionFeedback.clearError("finance-cashback-history-delete");
                setDeleteCashbackHistoryTarget(item);
              }}
              title="Hapus entri dari daftar Riwayat Cashback"
            >
              <Trash2 className="w-3 h-3" />
              <span>Hapus Riwayat</span>
            </Button>
          </div>
        ),
      },
    ];

    return (
      <div className="flex-1 flex flex-col min-h-0 space-y-4">
        {renderSubTabHeader("Cashback Terpending", "Kewajiban pengembalian kelebihan bayar kepada customer & arsip penyelesaian DB")}

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={cashbackViewMode === "active" ? "default" : "outline"}
            size="sm"
            className="h-8 text-xs font-semibold"
            onClick={() => setCashbackViewMode("active")}
          >
            Antrean Aktif ({displayCashbackData.length})
          </Button>
          <Button
            type="button"
            variant={cashbackViewMode === "history" ? "default" : "outline"}
            size="sm"
            className="h-8 text-xs font-semibold"
            onClick={() => setCashbackViewMode("history")}
          >
            Riwayat Cashback (Arsip DB) ({cashbackHistoryData.length})
          </Button>
        </div>

        <Card className="p-3.5 sm:p-4 border border-border bg-card shadow-xs md:h-[calc(100vh-140px)] min-h-[520px] flex flex-col shrink-0">
          {cashbackViewMode === "active" ? (
            <EnhancedTableWithDialogs
              columns={cashbackPendingColumns}
              data={displayCashbackData}
              subTabTitle="Cashback Terpending"
              suppressTrailingActionColumn={true}
              hideDeleteButton={true}
              searchPlaceholder="Cari nama customer, nomor polisi, order..."
              hideAddButton={true}
              hideEditButton={true}
            />
          ) : (
            <EnhancedTableWithDialogs
              columns={cashbackHistoryColumns}
              data={cashbackHistoryData}
              subTabTitle="Riwayat Cashback (Arsip DB)"
              suppressTrailingActionColumn={true}
              hideDeleteButton={true}
              searchPlaceholder="Cari riwayat customer, order, petugas, catatan..."
              hideAddButton={true}
              hideEditButton={true}
            />
          )}
        </Card>

        {/* Standardized Neutral Financial Summary in Normal Document Flow Below Table */}
        <div className="pt-2 pb-8 shrink-0">
          <FinanceSummary
            items={
              cashbackViewMode === "active"
                ? [
                    {
                      id: "kelebihan-pembayaran",
                      label: "Kelebihan Pembayaran Pelanggan",
                      value: totalKelebihan,
                      type: "outflow",
                      subtitle: `${displayCashbackData.length} transaksi aktif pada antrean`,
                    },
                    {
                      id: "menunggu-pencairan",
                      label: "Status Menunggu Pencairan",
                      value: `${totalPendingCount} transaksi`,
                      type: "neutral",
                      isCurrency: false,
                      subtitle: "Siap diproses pengembalian kas",
                    },
                    {
                      id: "selesai-dicairkan",
                      label: "Tersimpan di Riwayat Cashback",
                      value: `${cashbackHistoryData.length} transaksi`,
                      type: "neutral",
                      isCurrency: false,
                      subtitle: "Otomatis dipindahkan setelah pencairan berhasil",
                    },
                  ]
                : [
                    {
                      id: "riwayat-total-nominal",
                      label: "Total Cashback Terselesaikan (Arsip DB)",
                      value: totalHistoryNominal,
                      type: "neutral",
                      subtitle: `${cashbackHistoryData.length} transaksi selesai di database`,
                    },
                    {
                      id: "riwayat-jumlah-arsip",
                      label: "Jumlah Arsip Selesai",
                      value: `${cashbackHistoryData.length} transaksi`,
                      type: "neutral",
                      isCurrency: false,
                      subtitle: "Tetap tersedia lintas reload & sesi pengguna",
                    },
                    {
                      id: "antrean-aktif-sisa",
                      label: "Sisa Antrean Aktif",
                      value: `${displayCashbackData.length} transaksi`,
                      type: "neutral",
                      isCurrency: false,
                      subtitle: "Kewajiban aktif yang belum diselesaikan",
                    },
                  ]
            }
            columnsCount={3}
          />
        </div>

        {/* Modal Konfirmasi Pencairan Cashback / Refund (Dua Kolom Desktop, Field Rapih) */}
        <AlertDialog
          open={!!cashbackTargetItem}
          onOpenChange={(open) => {
            if (!open && !isSubmittingCashback && !isUploadingCashbackProof) {
              if (cashbackTargetItem) {
                payoutIntentManager.cancelDraft(cashbackTargetItem.id);
              }
              actionFeedback.clearByPrefix("finance-cashback-");
              setCashbackUnknownOutcome(false);
              setCashbackTargetItem(null);
              setCashbackProof(null);
            }
          }}
        >
          <AlertDialogContent className="border-border sm:max-w-2xl lg:max-w-3xl bg-card p-5 gap-3">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
                <CheckCircle className="w-4 h-4 text-primary" />
                Konfirmasi Pencairan Cashback / Refund
              </AlertDialogTitle>
              <AlertDialogDescription className="text-xs text-muted-foreground">
                Catat pengeluaran kas kantor untuk pengembalian kelebihan bayar customer beserta bukti pencairan yang sah.
              </AlertDialogDescription>
            </AlertDialogHeader>
            {cashbackTargetItem &&
              (cashbackUnknownOutcome ||
                payoutIntentManager.getIntent(cashbackTargetItem.id)?.status === "UNKNOWN_OUTCOME") && (
              <div className="bg-amber-500/10 border border-amber-500/40 text-amber-700 dark:text-amber-400 p-2.5 rounded-md text-xs flex items-start gap-2 my-1">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Status Pencairan Sebelumnya Belum Terkonfirmasi</p>
                  <p className="text-[11px] opacity-90 mt-0.5">
                    Percobaan sebelumnya terganggu koneksi atau timeout. Kunci idempotensi ({cashbackIdempotencyKey ? `${cashbackIdempotencyKey.slice(0, 8)}...` : "-"}) tetap dipertahankan agar percobaan ulang tidak menyebabkan mutasi kas ganda.
                  </p>
                </div>
              </div>
            )}

            {cashbackTargetItem && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-1 text-left">
                {/* Kolom 1: Ringkasan Order & Kelebihan Bayar */}
                <div className="rounded-lg border border-border/80 bg-muted/30 p-3.5 space-y-2.5 text-xs flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="font-semibold text-foreground text-xs border-b border-border/50 pb-1.5 flex items-center justify-between">
                      <span>Rincian Order</span>
                      <span className="font-mono text-primary font-bold text-[11px]">{cashbackTargetItem.orderNo || cashbackTargetItem.invoice}</span>
                    </div>

                    <div className="flex justify-between items-center py-0.5">
                      <span className="text-muted-foreground">Nomor Polisi:</span>
                      <span className="font-mono font-semibold text-foreground">{cashbackTargetItem.nopol || "-"}</span>
                    </div>

                    <div className="flex justify-between items-center py-0.5">
                      <span className="text-muted-foreground">Nama Customer:</span>
                      <span className="font-medium text-foreground">{formatCustomerName(cashbackTargetItem.customer || "-")}</span>
                    </div>

                    <div className="flex justify-between items-center py-0.5">
                      <span className="text-muted-foreground">No. Telepon / WA:</span>
                      <span className="font-mono text-muted-foreground text-[11px]">{cashbackTargetItem.phone || cashbackTargetItem.nomorHp || "-"}</span>
                    </div>

                    <div className="flex justify-between items-center py-0.5">
                      <span className="text-muted-foreground">Tanggal Berkas:</span>
                      <span className="text-foreground">{cashbackTargetItem.tanggalMasukBerkas || cashbackTargetItem.tanggal || "-"}</span>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-1.5 border-t border-border/40 text-center">
                      <div className="p-2 rounded bg-background/60 border border-border/50">
                        <p className="text-[10px] text-muted-foreground">Uang Masuk</p>
                        <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 font-mono mt-0.5">
                          {formatRupiah(cashbackTargetItem.uangMasuk ?? cashbackTargetItem.terbayar ?? 0)}
                        </p>
                      </div>
                      <div className="p-2 rounded bg-background/60 border border-border/50">
                        <p className="text-[10px] text-muted-foreground">Total Tagihan</p>
                        <p className="text-[11px] font-semibold text-foreground font-mono mt-0.5">
                          {formatRupiah(cashbackTargetItem.totalTagihan || 0)}
                        </p>
                      </div>
                      <div className="p-2 rounded bg-blue-500/10 border border-blue-500/20">
                        <p className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">Kelebihan</p>
                        <p className="text-[11px] font-bold text-blue-600 dark:text-blue-400 font-mono mt-0.5">
                          {formatRupiah(cashbackTargetItem.nominalKelebihan || cashbackTargetItem.jumlahCashback || 0)}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="p-2.5 rounded-md bg-blue-500/10 border border-blue-500/20 text-center">
                    <p className="text-[10px] text-muted-foreground">Uang Masuk Konsumen Setelah Refund:</p>
                    <p className="text-sm font-bold text-foreground font-mono mt-0.5">
                      {formatRupiah(
                        Math.max(
                          0,
                          Number(cashbackTargetItem.uangMasuk ?? cashbackTargetItem.terbayar ?? 0) -
                            (Number(cashbackAmount) || 0)
                        )
                      )}
                    </p>
                  </div>
                </div>

                {/* Kolom 2: Form Input Pencairan Kas & Upload Bukti Wajib */}
                <div className="space-y-3 text-xs">
                  {/* Nominal yang Dicairkan */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <Label className="text-[11px] font-semibold text-foreground block">
                        Nominal yang Dicairkan <span className="text-destructive">*</span>
                      </Label>
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        onClick={() => {
                          actionFeedback.clearError("finance-cashback-submit");
                          setCashbackAmount(Number(cashbackTargetItem.nominalKelebihan || cashbackTargetItem.jumlahCashback || 0));
                        }}
                        className="h-auto p-0 text-[11px] font-semibold"
                      >
                        Maksimal ({formatRupiah(Number(cashbackTargetItem.nominalKelebihan || cashbackTargetItem.jumlahCashback || 0))})
                      </Button>
                    </div>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground z-10 pointer-events-none">
                        Rp
                      </span>
                      <Input
                        type="number"
                        min="1"
                        max={Number(cashbackTargetItem.nominalKelebihan || cashbackTargetItem.jumlahCashback || 0)}
                        value={cashbackAmount || ""}
                        onChange={(e) => {
                          actionFeedback.clearError("finance-cashback-submit");
                          setCashbackAmount(Math.max(0, Number(e.target.value)));
                        }}
                        className="pl-9 font-mono font-semibold text-xs"
                      />
                    </div>
                    {cashbackAmount <= 0 && (
                      <p className="text-[10px] text-amber-600 dark:text-amber-400 mt-0.5">
                        Nominal pencairan harus lebih dari Rp 0.
                      </p>
                    )}
                    {Number(cashbackTargetItem.nominalKelebihan || cashbackTargetItem.jumlahCashback || 0) > 0 &&
                      cashbackAmount > Number(cashbackTargetItem.nominalKelebihan || cashbackTargetItem.jumlahCashback || 0) && (
                        <p className="text-[10px] text-destructive mt-0.5">
                          Nominal melebihi batas saldo ({formatRupiah(Number(cashbackTargetItem.nominalKelebihan || cashbackTargetItem.jumlahCashback || 0))}).
                        </p>
                    )}
                  </div>

                  {/* Baris Tanggal & Metode Pembayaran Keluar */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <Label className="text-[11px] font-semibold text-foreground block">
                          Tanggal Kas Keluar <span className="text-destructive">*</span>
                        </Label>
                        <label className="flex items-center gap-1 text-[10px] text-muted-foreground cursor-pointer select-none">
                          <Checkbox
                            checked={isCashbackToday}
                            onCheckedChange={(checked) => {
                              const isChecked = checked === true;
                              actionFeedback.clearError("finance-cashback-submit");
                              setIsCashbackToday(isChecked);
                              if (isChecked) {
                                setCashbackDate(new Date().toISOString().split("T")[0]);
                              }
                            }}
                          />
                          <span>Hari Ini</span>
                        </label>
                      </div>
                      <Input
                        type="date"
                        value={cashbackDate}
                        onChange={(e) => {
                          actionFeedback.clearError("finance-cashback-submit");
                          setCashbackDate(e.target.value);
                          setIsCashbackToday(e.target.value === new Date().toISOString().split("T")[0]);
                        }}
                        className="text-xs font-normal"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-foreground block">
                        Metode Pembayaran Keluar <span className="text-destructive">*</span>
                      </Label>
                      {pmError && activeMethods.length === 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void refreshPaymentMethods()}
                          className="w-full h-9 text-xs gap-1.5 border-destructive/40 text-destructive"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Gagal memuat metode — Muat Ulang
                        </Button>
                      ) : (
                        <Select
                          disabled={isPmLoading && activeMethods.length === 0}
                          value={cashbackMethodId}
                          onValueChange={(methodId) => {
                            actionFeedback.clearError("finance-cashback-submit");
                            const picked = activeMethods.find((m) => m.id === methodId);
                            setCashbackMethodId(picked?.id || methodId);
                            setCashbackMethod(picked?.nama_metode || "");
                          }}
                        >
                          <SelectTrigger className="h-9 text-xs font-normal">
                            <SelectValue placeholder={isPmLoading && activeMethods.length === 0 ? "Memuat metode..." : "Pilih metode pembayaran"} />
                          </SelectTrigger>
                          <SelectContent>
                            {activeMethods.filter((m) => m.nama_metode?.trim()).length > 0 ? (
                              activeMethods
                                .filter((m) => m.nama_metode?.trim())
                                .map((m) => (
                                  <SelectItem key={m.id} value={m.id}>
                                    {formatPaymentMethodDropdownLabel(m)}
                                  </SelectItem>
                                ))
                            ) : (
                              <SelectItem value="__empty_cashback_method__" disabled>
                                {isPmLoading ? "Memuat metode pembayaran..." : "Belum ada metode aktif di Master Data"}
                              </SelectItem>
                            )}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  </div>

                  {/* Upload Bukti Pencairan (WAJIB) */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
                        <Upload className="w-3.5 h-3.5 text-primary" />
                        Bukti Transfer / Pencairan Dana <span className="text-destructive">*</span>
                      </label>
                      <span className={cashbackProof ? "text-emerald-600 font-semibold text-[10px]" : "text-destructive font-semibold text-[10px]"}>
                        {cashbackProof ? "✓ Terlampir" : "Wajib Diunggah"}
                      </span>
                    </div>

                    {cashbackProof ? (
                      <div className="p-2.5 rounded-md border border-emerald-500/30 bg-emerald-500/5 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {cashbackProof.fileType === "pdf" ? (
                            <FileIcon className="w-5 h-5 text-primary shrink-0" />
                          ) : (
                            <img
                              src={cashbackProof.fileUrl}
                              alt="Preview Bukti Pencairan"
                              className="w-10 h-10 object-cover rounded border border-border shrink-0 bg-white"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="font-mono text-[11px] truncate text-foreground font-medium">{cashbackProof.fileName}</p>
                            <p className="text-[10px] text-muted-foreground uppercase">{cashbackProof.fileType} • Terunggah</p>
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => setCashbackProof(null)}
                          className="text-destructive hover:text-destructive hover:bg-destructive/10 shrink-0"
                          aria-label="Hapus bukti pencairan"
                          title="Hapus berkas"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <label className="flex flex-col items-center justify-center p-3 border border-dashed border-primary/40 rounded-lg bg-background hover:bg-muted/30 cursor-pointer transition-colors">
                        <Upload className="w-4 h-4 text-primary mb-1" />
                        <span className="text-[11px] font-medium text-foreground">
                          {isUploadingCashbackProof ? "Mengunggah..." : "Klik untuk upload bukti transfer / pencairan (Wajib)"}
                        </span>
                        <span className="text-[10px] text-muted-foreground">JPG, PNG, PDF, HEIC (Maks. 5 MB)</span>
                        <input
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,.heic,.HEIC"
                          className="hidden"
                          disabled={isUploadingCashbackProof || isSubmittingCashback}
                          onChange={handleUploadCashbackProof}
                        />
                      </label>
                    )}
                    <ActionInlineError
                      compact
                      actionKey="finance-cashback-proof"
                      error={actionFeedback.getError("finance-cashback-proof")}
                      onDismiss={() => actionFeedback.clearError("finance-cashback-proof")}
                    />
                  </div>
                </div>
              </div>
            )}

            <ActionInlineError
              actionKey="finance-cashback-submit"
              error={actionFeedback.getError("finance-cashback-submit")}
              onDismiss={() => actionFeedback.clearError("finance-cashback-submit")}
              onRetry={handleConfirmCashbackPayment}
              isRetrying={isSubmittingCashback}
              className="mt-2"
            />
            <AlertDialogFooter className="mt-3 gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isSubmittingCashback || isUploadingCashbackProof}
                onClick={() => {
                  if (cashbackTargetItem) {
                    payoutIntentManager.cancelDraft(cashbackTargetItem.id);
                  }
                  actionFeedback.clearByPrefix("finance-cashback-");
                  setCashbackUnknownOutcome(false);
                  setCashbackTargetItem(null);
                  setCashbackProof(null);
                }}
                className="h-9 text-xs px-4 font-medium"
              >
                Batal
              </Button>
              <Button
                type="button"
                disabled={
                  isSubmittingCashback ||
                  isUploadingCashbackProof ||
                  !cashbackProof ||
                  cashbackAmount <= 0 ||
                  (Number(cashbackTargetItem?.nominalKelebihan || cashbackTargetItem?.jumlahCashback || 0) > 0 &&
                    cashbackAmount > Number(cashbackTargetItem?.nominalKelebihan || cashbackTargetItem?.jumlahCashback || 0))
                }
                onClick={handleConfirmCashbackPayment}
                className="h-9 text-xs px-4 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-xs flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmittingCashback ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Memproses...
                  </>
                ) : (
                  "Ya, Cairkan Dana"
                )}
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Modal Selesai (Konfirmasi Penyelesaian Cashback Permanen di DB -> Arsip Riwayat) */}
        <AlertDialog
          open={!!selesaiInfoItem}
          onOpenChange={(open) => {
            if (!open && !isSubmittingSelesai) {
              actionFeedback.clearError("finance-cashback-selesai");
              setSelesaiInfoItem(null);
              setCashbackCompletionNotes("");
            }
          }}
        >
          <AlertDialogContent className="border-border sm:max-w-md bg-card">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
                <CheckCircle className="w-4 h-4 text-emerald-600" />
                Selesaikan & Arsipkan Cashback
              </AlertDialogTitle>
              <AlertDialogDescription asChild className="text-xs text-muted-foreground pt-1 space-y-2">
                <div>
                  <p className="leading-relaxed">
                    Transaksi cashback ini sudah dicairkan. Konfirmasi <strong>OK</strong> untuk menandai penyelesaian secara permanen di database dan memindahkannya ke tab <strong>Riwayat Cashback (Arsip DB)</strong>.
                  </p>
                  {selesaiInfoItem && (
                    <div className="p-3 rounded-md border border-border/80 bg-muted/30 space-y-1 font-mono text-xs text-foreground mt-2">
                      <div>Order: <span className="font-semibold text-primary">{selesaiInfoItem.orderNo || selesaiInfoItem.invoice}</span></div>
                      <div>Customer: <span className="font-semibold">{selesaiInfoItem.customer}</span></div>
                      <div>Nominal: <span className="font-semibold text-emerald-600 dark:text-emerald-400">{formatRupiah(selesaiInfoItem.nominalKelebihan || selesaiInfoItem.jumlahCashback || 0)}</span></div>
                    </div>
                  )}
                  <div className="pt-2 space-y-1">
                    <Label htmlFor="cashback-completion-notes" className="text-[11px] font-medium text-foreground">
                      Catatan Penyelesaian (Opsional)
                    </Label>
                    <Input
                      id="cashback-completion-notes"
                      value={cashbackCompletionNotes}
                      onChange={(e) => setCashbackCompletionNotes(e.target.value)}
                      placeholder="Contoh: Diterima oleh customer / arsip terverifikasi"
                      className="h-8 text-xs"
                      disabled={isSubmittingSelesai}
                    />
                  </div>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <ActionInlineError
              actionKey="finance-cashback-selesai"
              error={actionFeedback.getError("finance-cashback-selesai")}
              onDismiss={() => actionFeedback.clearError("finance-cashback-selesai")}
              className="mt-2"
            />
            <AlertDialogFooter className="mt-4">
              <AlertDialogCancel
                disabled={isSubmittingSelesai}
                className="h-8 text-xs px-3 font-medium"
              >
                Tutup
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={isSubmittingSelesai}
                onClick={async (e) => {
                  e.preventDefault();
                  if (!selesaiInfoItem || selesaiDismissRef.current) return;
                  actionFeedback.clearError("finance-cashback-selesai");
                  const target = selesaiInfoItem;
                  const targetPaid =
                    target.status === "Dibayar" ||
                    target.cashbackStatus === "REALIZED" ||
                    target.refundStatus === "PROCESSED";
                  if (!targetPaid) {
                    const err = new ActionApiError(422, "BUSINESS_RULE_VIOLATION", "Transaksi cashback belum berstatus Dibayar sehingga tidak dapat diselesaikan dari antrean.");
                    const classified = actionFeedback.setError("finance-cashback-selesai", err);
                    toast.error(classified.message);
                    return;
                  }
                  selesaiDismissRef.current = true;
                  try {
                    setIsSubmittingSelesai(true);
                    const validOrderNo = target.orderNo && target.orderNo !== "-" ? target.orderNo : "";
                    await completeCashback(target.id, {
                      catatan: cashbackCompletionNotes.trim() || undefined,
                    });
                    toast.success(`Transaksi ${validOrderNo || target.invoice || target.id} berhasil diselesaikan dan diarsipkan di database.`);
                    setSelesaiInfoItem(null);
                    setCashbackCompletionNotes("");
                  } catch (err: any) {
                    const classified = actionFeedback.setError("finance-cashback-selesai", err, {
                      actionLabel: "menyelesaikan antrean cashback",
                    });
                    toast.error(classified.message);
                  } finally {
                    selesaiDismissRef.current = false;
                    setIsSubmittingSelesai(false);
                  }
                }}
                className="h-8 text-xs px-4 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold flex items-center gap-1.5"
              >
                {isSubmittingSelesai ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Memproses...
                  </>
                ) : (
                  "OK"
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Modal Konfirmasi Hapus Riwayat Cashback (Soft Delete Tampilan Riwayat Saja) */}
        <AlertDialog
          open={!!deleteCashbackHistoryTarget}
          onOpenChange={(open) => {
            if (!open && !isDeletingCashbackHistory) {
              actionFeedback.clearError("finance-cashback-history-delete");
              setDeleteCashbackHistoryTarget(null);
            }
          }}
        >
          <AlertDialogContent className="border-border sm:max-w-md bg-card">
            <AlertDialogHeader>
              <AlertDialogTitle className="text-base font-semibold flex items-center gap-2 text-destructive">
                <Trash2 className="w-4 h-4" />
                Hapus Entri Riwayat Cashback
              </AlertDialogTitle>
              <AlertDialogDescription asChild className="text-xs text-muted-foreground pt-1 space-y-2">
                <div>
                  <p className="leading-relaxed">
                    Apakah Anda yakin ingin menghapus entri ini dari tampilan daftar <strong>Riwayat Cashback</strong>?
                  </p>
                  {deleteCashbackHistoryTarget && (
                    <div className="p-3 rounded-md border border-border/80 bg-muted/30 space-y-1 font-mono text-xs text-foreground">
                      <div>Order / Invoice: <span className="font-semibold text-primary">{deleteCashbackHistoryTarget.orderNo || deleteCashbackHistoryTarget.invoice}</span></div>
                      <div>Customer: <span className="font-semibold">{deleteCashbackHistoryTarget.customer}</span></div>
                      <div>Nominal: <span className="font-semibold text-emerald-600 dark:text-emerald-400">{formatRupiah(Number(deleteCashbackHistoryTarget.jumlahCashback || deleteCashbackHistoryTarget.nominal || 0))}</span></div>
                    </div>
                  )}
                  <p className="text-[11px] leading-relaxed text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/25 rounded p-2">
                    Tindakan ini hanya menghapus entri dari daftar riwayat tampilan. Data order, invoice, pembayaran terverifikasi, catatan Debit/Kredit Kas Kantor, serta audit log keuangan asli tidak akan dihapus atau diubah.
                  </p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <ActionInlineError
              actionKey="finance-cashback-history-delete"
              error={actionFeedback.getError("finance-cashback-history-delete")}
              onDismiss={() => actionFeedback.clearError("finance-cashback-history-delete")}
              className="mt-2"
            />
            <AlertDialogFooter className="mt-4">
              <AlertDialogCancel
                disabled={isDeletingCashbackHistory}
                className="h-8 text-xs px-3 font-medium"
              >
                Batal
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={isDeletingCashbackHistory}
                onClick={async (e) => {
                  e.preventDefault();
                  if (!deleteCashbackHistoryTarget || isDeletingCashbackHistory) return;
                  actionFeedback.clearError("finance-cashback-history-delete");
                  try {
                    setIsDeletingCashbackHistory(true);
                    const targetLabel =
                      deleteCashbackHistoryTarget.orderNo ||
                      deleteCashbackHistoryTarget.invoice ||
                      `#${deleteCashbackHistoryTarget.id}`;
                    await deleteCashbackHistory(deleteCashbackHistoryTarget.id);
                    toast.success(`Entri riwayat cashback ${targetLabel} berhasil dihapus dari daftar riwayat.`);
                    setDeleteCashbackHistoryTarget(null);
                  } catch (err: any) {
                    const classified = actionFeedback.setError("finance-cashback-history-delete", err, {
                      actionLabel: "menghapus riwayat cashback",
                    });
                    toast.error(classified.message);
                  } finally {
                    setIsDeletingCashbackHistory(false);
                  }
                }}
                className="h-8 text-xs px-4 bg-destructive hover:bg-destructive/90 text-destructive-foreground font-semibold flex items-center gap-1.5"
              >
                {isDeletingCashbackHistory ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Menghapus...
                  </>
                ) : (
                  "Hapus Riwayat"
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Modal Edit Transaksi In-Place */}
        <Dialog
          open={!!editingCashbackItem}
          onOpenChange={(open) => {
            if (!open && !isSavingEditCashback) {
              actionFeedback.clearError("finance-cashback-edit");
              setEditingCashbackItem(null);
            }
          }}
        >
          <DialogContent className="border-border sm:max-w-lg bg-card max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
                <Pencil className="w-4 h-4 text-primary" />
                Edit Transaksi Cashback / Refund
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground pt-0.5">
                Perbarui data transaksi. Perubahan disimpan langsung ke data kanonis tanpa membuat baris baru.
              </DialogDescription>
            </DialogHeader>

            {editingCashbackItem && (() => {
              const isPaid =
      editingCashbackItem.status === "Dibayar" ||
      editingCashbackItem.cashbackStatus === "REALIZED" ||
      editingCashbackItem.refundStatus === "PROCESSED";
              return (
                <div className="space-y-3 py-2 text-xs">
                  {isPaid && (
                    <div className="p-2.5 rounded-md border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-400 leading-relaxed">
                      ⚠️ Transaksi ini berstatus <strong>Dibayar</strong>. Nilai finansial (Total Tagihan, Uang Masuk, Kelebihan Bayar) dan Status dikunci demi menjaga integritas pembukuan kas.
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-foreground">Nomor Order</Label>
                      <Input
                        value={editingCashbackForm.orderNo || ""}
                        disabled
                        className="h-8 text-xs font-mono bg-muted/50"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-foreground">Tanggal Masuk Berkas</Label>
                      <Input
                        disabled={isSavingEditCashback}
                        value={editingCashbackForm.tanggalMasukBerkas || ""}
                        onChange={(e) => {
                          actionFeedback.clearError("finance-cashback-edit");
                          setEditingCashbackForm({ ...editingCashbackForm, tanggalMasukBerkas: e.target.value });
                        }}
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-foreground">
                        Nomor Polisi <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        disabled={isSavingEditCashback}
                        value={editingCashbackForm.nopol || ""}
                        onChange={(e) => {
                          actionFeedback.clearError("finance-cashback-edit");
                          setEditingCashbackForm({ ...editingCashbackForm, nopol: e.target.value });
                        }}
                        className="h-8 text-xs font-mono uppercase"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-foreground">No. Telepon / WhatsApp</Label>
                      <Input
                        disabled={isSavingEditCashback}
                        value={editingCashbackForm.phone || ""}
                        onChange={(e) => {
                          actionFeedback.clearError("finance-cashback-edit");
                          setEditingCashbackForm({ ...editingCashbackForm, phone: e.target.value });
                        }}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">
                      Nama Customer <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      disabled={isSavingEditCashback}
                      value={editingCashbackForm.customer || ""}
                      onChange={(e) => {
                        actionFeedback.clearError("finance-cashback-edit");
                        setEditingCashbackForm({ ...editingCashbackForm, customer: e.target.value });
                      }}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="space-y-1">
                      <Label className="text-[10px] font-semibold text-foreground">Total Tagihan</Label>
                      <Input
                        type="number"
                        disabled={isPaid || isSavingEditCashback}
                        value={editingCashbackForm.totalTagihan ?? 0}
                        onChange={(e) => {
                          actionFeedback.clearError("finance-cashback-edit");
                          const tagihan = Number(e.target.value) || 0;
                          const masuk = Number(editingCashbackForm.uangMasuk) || 0;
                          setEditingCashbackForm({
                            ...editingCashbackForm,
                            totalTagihan: tagihan,
                            nominalKelebihan: Math.max(0, masuk - tagihan),
                          });
                        }}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-semibold text-foreground">Uang Masuk</Label>
                      <Input
                        type="number"
                        disabled={isPaid || isSavingEditCashback}
                        value={editingCashbackForm.uangMasuk ?? 0}
                        onChange={(e) => {
                          actionFeedback.clearError("finance-cashback-edit");
                          const masuk = Number(e.target.value) || 0;
                          const tagihan = Number(editingCashbackForm.totalTagihan) || 0;
                          setEditingCashbackForm({
                            ...editingCashbackForm,
                            uangMasuk: masuk,
                            nominalKelebihan: Math.max(0, masuk - tagihan),
                          });
                        }}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px] font-semibold text-foreground">Kelebihan Bayar</Label>
                      <Input
                        type="number"
                        disabled={isPaid || isSavingEditCashback}
                        value={editingCashbackForm.nominalKelebihan ?? 0}
                        onChange={(e) => {
                          actionFeedback.clearError("finance-cashback-edit");
                          setEditingCashbackForm({ ...editingCashbackForm, nominalKelebihan: Number(e.target.value) || 0 });
                        }}
                        className="h-8 text-xs font-mono font-bold text-blue-600"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Status</Label>
                    <Select
                      disabled={isPaid || isSavingEditCashback}
                      value={editingCashbackForm.status || "Pending"}
                      onValueChange={(val) => {
                        actionFeedback.clearError("finance-cashback-edit");
                        setEditingCashbackForm({ ...editingCashbackForm, status: val });
                      }}
                    >
                      <SelectTrigger size="sm" className="text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Pending">Pending</SelectItem>
                        <SelectItem value="Dibayar">Dibayar</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Alasan / Catatan</Label>
                    <Textarea
                      rows={2}
                      disabled={isSavingEditCashback}
                      value={editingCashbackForm.alasanPending || ""}
                      onChange={(e) => {
                        actionFeedback.clearError("finance-cashback-edit");
                        setEditingCashbackForm({ ...editingCashbackForm, alasanPending: e.target.value });
                      }}
                      placeholder="Catatan alasan kelebihan bayar atau pengembalian..."
                      className="text-xs"
                    />
                  </div>
                </div>
              );
            })()}

            <ActionInlineError
              actionKey="finance-cashback-edit"
              error={actionFeedback.getError("finance-cashback-edit")}
              onDismiss={() => actionFeedback.clearError("finance-cashback-edit")}
              onRetry={handleSaveEditCashback}
              isRetrying={isSavingEditCashback}
              className="mt-2"
            />
            <DialogFooter className="mt-3 gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSavingEditCashback}
                className="h-8 text-xs"
                onClick={() => {
                  actionFeedback.clearError("finance-cashback-edit");
                  setEditingCashbackItem(null);
                }}
              >
                Batal
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isSavingEditCashback}
                className="h-8 text-xs bg-primary text-primary-foreground font-semibold flex items-center gap-1.5"
                onClick={handleSaveEditCashback}
              >
                {isSavingEditCashback ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  "Simpan Perubahan"
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* MODAL KONFIRMASI VOID / BATALKAN PENCAIRAN CASHBACK (OTORISASI SPV & ADMIN) */}
        <AlertDialog
          open={!!voidTargetCashback}
          onOpenChange={(open) => {
            if (!open && !isSubmittingVoid) {
              actionFeedback.clearError("finance-cashback-void");
              setVoidTargetCashback(null);
              setVoidReasonText("");
            }
          }}
        >
          <AlertDialogContent className="w-full sm:max-w-md bg-card text-card-foreground border-destructive/30">
            <AlertDialogHeader>
              <div className="flex items-center gap-2.5 text-destructive mb-1">
                <div className="w-9 h-9 rounded-full bg-destructive/10 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-destructive" />
                </div>
                <div>
                  <AlertDialogTitle className="text-sm font-semibold">
                    Batalkan Pencairan Cashback (Void)
                  </AlertDialogTitle>
                  <p className="text-[11px] text-muted-foreground">
                    Otorisasi Khusus Supervisor / Administrator
                  </p>
                </div>
              </div>
              <AlertDialogDescription className="text-xs text-muted-foreground space-y-3 pt-2 text-left" asChild>
                <div>
                  <div className="p-3 rounded-lg border border-border/60 bg-muted/30 space-y-1.5 text-foreground text-xs">
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground text-[11px]">No Order / Transaksi:</span>
                      <span className="font-semibold font-mono">{voidTargetCashback?.orderNo}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground text-[11px]">Penerima Cashback:</span>
                      <span className="font-semibold">{voidTargetCashback?.customer}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground text-[11px]">Nominal Pencairan:</span>
                      <span className="font-bold font-mono text-destructive text-sm">
                        {formatRupiah(voidTargetCashback?.nominal || 0)}
                      </span>
                    </div>
                  </div>

                  <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-400 text-[11px] leading-relaxed">
                    <p className="font-semibold flex items-center gap-1 mb-0.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      Konsekuensi Akuntansi:
                    </p>
                    <ul className="list-disc list-inside space-y-0.5 pl-1">
                      <li>Jurnal pembalik (Debit) otomatis dibukukan di Kas Kantor (memulihkan kas keluar).</li>
                      <li>Status cashback dikembalikan menjadi Pending (belum dicairkan).</li>
                      <li>Tindakan dicatat dalam jejak audit immutable.</li>
                    </ul>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <Label className="text-[11px] font-semibold text-foreground flex items-center justify-between">
                      <span>Alasan Pembatalan / Void <span className="text-destructive">*</span></span>
                      <span className={`text-[10px] ${voidReasonText.trim().length < 10 ? "text-destructive font-medium" : "text-muted-foreground"}`}>
                        {voidReasonText.trim().length}/10 karakter min
                      </span>
                    </Label>
                    <Textarea
                      rows={3}
                      placeholder="Contoh: Kesalahan transfer rekening customer, pengembalian dibatalkan atau direvisi..."
                      value={voidReasonText}
                      onChange={(e) => {
                        actionFeedback.clearError("finance-cashback-void");
                        setVoidReasonText(e.target.value);
                      }}
                      className="text-xs text-foreground bg-input-background resize-none"
                      disabled={isSubmittingVoid}
                    />
                  </div>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <ActionInlineError
              actionKey="finance-cashback-void"
              error={actionFeedback.getError("finance-cashback-void")}
              onDismiss={() => actionFeedback.clearError("finance-cashback-void")}
              onRetry={voidReasonText.trim().length >= 10 ? handleConfirmVoidCashback : undefined}
              isRetrying={isSubmittingVoid}
              className="mt-2"
            />
            <AlertDialogFooter className="mt-3 gap-2">
              <AlertDialogCancel
                disabled={isSubmittingVoid}
                onClick={() => {
                  actionFeedback.clearError("finance-cashback-void");
                  setVoidTargetCashback(null);
                  setVoidReasonText("");
                }}
                className="h-8 text-xs px-3 font-medium"
              >
                Tutup
              </AlertDialogCancel>
              <AlertDialogAction
                disabled={isSubmittingVoid}
                onClick={(e) => {
                  e.preventDefault();
                  handleConfirmVoidCashback();
                }}
                className="h-8 text-xs px-3.5 bg-destructive hover:bg-destructive/90 text-destructive-foreground font-semibold flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmittingVoid ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Membatalkan...</span>
                  </>
                ) : (
                  <>
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>Eksekusi Void</span>
                  </>
                )}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {renderVoucherModal()}
        {renderVoidHistoryModal()}
      </div>
    );
  }

  return null;
}
