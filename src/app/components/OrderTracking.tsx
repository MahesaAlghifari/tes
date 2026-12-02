import { useState, useMemo, useEffect } from "react";
import type { DocumentItem } from "../../domain/document/types";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Textarea } from "./ui/textarea";
import { Label } from "./ui/label";
import { Badge, getStatusBadgeClass } from "./ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { ScrollArea } from "./ui/scroll-area";
import { Separator } from "./ui/separator";
import { EmptyState } from "./ui/empty-state";
import { MutasiCostField } from "./MutasiCostFields";
import { CostItemRevisionInfo } from "./CostItemRevisionInfo";
import {
  buildCostItemChangeSummary,
  findRevisionsForCostItem,
  normalizeCostItemKey,
} from "../../domain/order/costRevisions";
import {
  formatAmbiguousLegacyMessengerMessage,
  resolveMessengerBySelectionValue,
  resolveMessengerSelectionFromOrder,
} from "../../domain/order/messengerIdentity";
import { systemSettingsStore } from "../data/systemSettingsStore";
import {
  buildStage5BreakdownReconciliations,
  canExecuteStage5ReconciliationSave,
  canShowStage5ReconciliationButton,
  hasStage5CostVerificationFlag,
  hydrateStage56CostFields,
  isCourierBreakdownItem,
  mergeStage5CostBreakdown,
  resolveOrderInitialEstimate,
  resolveOrderStageCostDisplay,
  resolveStage5ScalarTaxLookup,
  type StageMutasiBaseMaps,
} from "../../domain/order/stageCostProjection";
import {
  computeOrderStage8FinalTotal,
  resolveGeneralCostVariableKeyFromCandidate,
} from "../../domain/order/generalCostVariables";
import {
  formatDeliveryAddressDisplay,
  normalizeDisplayStructuredAddress,
  resolveStage7HandoverDisplay,
} from "../../domain/order/stageDeliveryProjection";
import { OrderDocumentListSection } from "./OrderDocumentListSection";
import {
  getCanonicalOrderDocumentRequirements,
  resolveOrderNewDocuments,
  resolveOrderOldDocuments,
  type ResolvedOldDocumentSlot,
} from "../../domain/document/documentSlots";
import { formatPaymentMethodDisplayLabel } from "../../domain/finance/paymentMethodCanonical";
import {
  Search,
  CheckCircle,
  CheckCircle2,
  Clock,
  PackageCheck,
  Truck,
  FileCheck,
  User,
  MapPin,
  Eye,
  Calculator,
  RefreshCw,
  Edit,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  AlertCircle,
  Upload,
  FileText,
  Phone,
  Car,
  Calendar,
  Check,
  Archive,
  ArrowRight,
  Shield,
  ShieldCheck,
  FileUp,
  ExternalLink,
  ShieldAlert,
  Plus,
  Trash2,
  CreditCard,
  Info,
  Receipt,
  RotateCcw,
  Loader2,
  Banknote,
  History,
} from "lucide-react";
import { cn } from "./ui/utils";
import { toast } from "sonner";
import { documentRepository } from "../../data/repositories/documentRepository";
import { processDocumentUpload, formatFileSize } from "../utils/fileCompressor";
import { DocumentPreviewModal } from "./DocumentPreviewModal";
import { ActionInlineError } from "./ui/ActionInlineError";
import { useActionFeedback } from "../hooks/useActionFeedback";
import { ActionApiError } from "../utils/actionErrorClassifier";
import {
  useOrderStore,
  orderStore,
  OperationalOrder,
  PaymentProof,
  StageName,
  StructuredAddress,
  SamsatProcessItem,
  CustomCostItem,
  STAGES,
} from "../data/orderStore";
import {
  recoverSamsatPickupKendalaAction,
  buildMergedSamsatComponentsForTask,
} from "../data/messengerTaskAdapter";
import type { OrderCostBreakdownItem } from "../../domain/pricing/types";

export interface VerificationUploadedDoc {
  id: string;
  name: string;
  fileUrl: string;
  fileType: "image" | "pdf";
  fileSize?: string;
  uploadedAt: string;
  uploadedBy?: string;
}
import { financeStore } from "../data/financeStore";
import {
  hargaDasarMutasiKeluar,
  hargaDasarMutasiMasuk,
  MUTASI_KEY_TO_PRICING_ITEM_ID,
  getHargaDasarItem,
} from "../data/pricingReference";
import {
  pricingStore,
  MASTER_PRICING_ITEMS,
  resolveSamsatId,
  isComponentScopedForVehicle,
} from "../data/pricingStore";
import { permissionStore } from "../data/permissionStore";
import { serviceStore, useServiceStore, parseRequirementItem } from "../data/serviceStore";
import { useKaryawanPengguna } from "../data/karyawanPenggunaAdapter";
import { getMessengerTasksForEmployee } from "../data/messengerTaskAdapter";
import { generateDocumentSvgUrl, downloadDataUrl } from "../utils/documentSvgGenerator";
import {
  getWibTodayString,
  normalizeOrderCalendarDate,
  validateSamsatScheduleDates,
} from "../utils/orderDateUtils";

// 8 Workflow stages as specified
export const trackingSteps = [
  { id: 1, title: "Verifikasi", icon: CheckCircle },
  { id: 2, title: "Penjadwalan", icon: Clock },
  { id: 3, title: "Verifikasi Dokumen", icon: FileText },
  { id: 4, title: "Proses Samsat", icon: PackageCheck },
  { id: 5, title: "Verifikasi Ulang", icon: RefreshCw },
  { id: 6, title: "Supervisi", icon: FileCheck },
  { id: 7, title: "Pengantaran", icon: Truck },
  { id: 8, title: "Dokumen Telah Diterima", displayTitle: "Pengurusan Selesai", icon: CheckCircle2 },
];

// Helper to derive document requirements from order snapshot, clientDocuments, or legacy fallback
function getOrderDocumentRequirements(order?: any): Array<{ key: string; label: string }> {
  return getCanonicalOrderDocumentRequirements(order).map((r) => ({
    key: r.key,
    label: r.label,
  }));
}
const bulanOptions = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

// Helper to render structured address with fallback
function renderAddress(addr?: StructuredAddress, fallbackDetail?: string, fallbackDomisili?: string) {
  const cleanAddr = normalizeDisplayStructuredAddress(addr);
  const cleanFallbackDetail =
    fallbackDetail && !["-", "--", "belum diisi", "alamat pengantaran belum diisi", "alamat penjemputan belum diisi"].includes(fallbackDetail.trim().toLowerCase())
      ? fallbackDetail.trim()
      : undefined;
  const cleanFallbackDomisili =
    fallbackDomisili && !["-", "--"].includes(fallbackDomisili.trim())
      ? fallbackDomisili.trim()
      : undefined;

  if (cleanAddr && (cleanAddr.detail || cleanAddr.kota || cleanAddr.kecamatan || cleanFallbackDetail)) {
    return (
      <div className="space-y-1 text-xs">
        <p className="font-medium text-foreground">{cleanAddr.detail || cleanFallbackDetail || "-"}</p>
        {(cleanAddr.rtRw || cleanAddr.nomor) && (
          <p className="text-[11px] text-muted-foreground">
            {cleanAddr.rtRw ? `RT/RW: ${cleanAddr.rtRw}` : ""}{cleanAddr.rtRw && cleanAddr.nomor ? " • " : ""}{cleanAddr.nomor ? `No. ${cleanAddr.nomor}` : ""}
          </p>
        )}
        {(cleanAddr.kelurahan || cleanAddr.kecamatan || cleanAddr.kota || cleanFallbackDomisili) && (
          <p className="text-[11px] text-muted-foreground">
            {[cleanAddr.kelurahan, cleanAddr.kecamatan, cleanAddr.kota || cleanFallbackDomisili].filter(Boolean).join(", ")}
          </p>
        )}
        {cleanAddr.landmark && (
          <p className="text-[11px] text-primary/90 font-medium">Patokan: {cleanAddr.landmark}</p>
        )}
        {cleanAddr.mapsUrl && (
          <a
            href={cleanAddr.mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] text-blue-600 dark:text-blue-400 hover:underline pt-0.5"
          >
            <ExternalLink className="w-3 h-3" />
            Buka Peta Google Maps
          </a>
        )}
      </div>
    );
  }
  return (
    <div className="space-y-1 text-xs">
      <p className="font-medium text-foreground">{cleanFallbackDetail || "Belum diisi"}</p>
      {cleanFallbackDomisili && <p className="text-[11px] text-muted-foreground">Domisili: {cleanFallbackDomisili}</p>}
    </div>
  );
}

interface OrderTrackingProps {
  userRole?: 'administrator' | 'finance' | 'admin' | 'messenger' | null;
  userName?: string;
  userId?: string;
}

export function OrderTracking({
  userRole = 'administrator',
  userName = 'Admin Operasional',
  userId = 'usr-admin',
}: OrderTrackingProps) {
  const { activeOrders, advanceOrder, advanceOrderAsync, verifyOrderAsync, rollbackOrderAsync, archiveOrder, archiveOrderAsync, updateOrder, updateOrderAsync, verifyPayment, verifyPaymentAsync, processRefund, addRekapDocument, addRekapDocumentAsync, approveDocumentsAsync, verifyOrderCostAsync, completeDeliveryDirectAsync } = useOrderStore();
  const { services } = useServiceStore();
  const { karyawan, isKaryawanLoading, karyawanError, refresh: refreshKaryawanBase } = useKaryawanPengguna();

  useEffect(() => {
    if (permissionStore.getSessionAuthStatus() === "authenticated" && services.length === 0) {
      void serviceStore.initFromApi();
    }
  }, [services.length]);

  const enrichOrderWithDynamicRequirements = (order: any) => {
    if (!order) return order;
    if (
      order.serviceRequirementsSnapshot &&
      Array.isArray(order.serviceRequirementsSnapshot.requirements) &&
      order.serviceRequirementsSnapshot.requirements.length > 0
    ) {
      return order;
    }
    const detail = serviceStore.getOrderRequirementsDetail(order);
    if (!detail || !Array.isArray(detail.requirements) || detail.requirements.length === 0) {
      return order;
    }
    return {
      ...order,
      serviceRequirementsSnapshot: {
        schemaVersion: 1 as const,
        sourceServiceId: detail.serviceId || order.serviceId || order.service_id || "",
        sourceServiceName: detail.serviceName || order.layanan || "",
        sourceRequirementsVersion: 1,
        capturedAt: order.createdAt || new Date().toISOString(),
        requirements: detail.requirements.map((raw, idx) => {
          const parsed = parseRequirementItem(raw, idx);
          return {
            id: parsed.key,
            label: parsed.label,
            required: !parsed.isOptional,
          };
        }),
      },
    };
  };
  const refreshKaryawan = () => refreshKaryawanBase({ target: "employees" });
  const actionFeedback = useActionFeedback();
  const activeMessengers = useMemo(() => {
    return (karyawan || [])
      .filter((k) => (k.jabatan || "").toUpperCase() === "MESSENGER" && k.status === "Aktif")
      .map((k) => ({
        id: k.id,
        nama: k.nama,
        wilayah: k.wilayah,
      }));
  }, [karyawan]);

  const messengers = useMemo(() => activeMessengers.map((m) => m.nama), [activeMessengers]);

  // Role & Permission stage action checker
  const canManage = (stageNum: number) => permissionStore.canManageStage(userRole, stageNum);
  // Order Tracking directly focuses on active workflow orders, default stage: "Verifikasi"
  const [currentTab, setCurrentTab] = useState<string>("Verifikasi");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<any>(null);

  // Operational Workspaces Dialog States
  const [isVerifyWorkspaceOpen, setIsVerifyWorkspaceOpen] = useState(false);
  const [isConfirmPaymentDialogOpen, setIsConfirmPaymentDialogOpen] = useState(false);
  const [isVerifyingPayment, setIsVerifyingPayment] = useState(false);
  const [editPaymentAmount, setEditPaymentAmount] = useState("");
  const [editPaymentNote, setEditPaymentNote] = useState("");
  const [isEditingPayment, setIsEditingPayment] = useState(false);
  const [isScheduleWorkspaceOpen, setIsScheduleWorkspaceOpen] = useState(false);
  const [isDocVerificationWorkspaceOpen, setIsDocVerificationWorkspaceOpen] = useState(false);
  const [isSamsatScheduleModalOpen, setIsSamsatScheduleModalOpen] = useState(false);
  const [isSamsatPickupModalOpen, setIsSamsatPickupModalOpen] = useState(false);
  const [isSamsatProgressDialogOpen, setIsSamsatProgressDialogOpen] = useState(false);
  const [isFinalCostDialogOpen, setIsFinalCostDialogOpen] = useState(false);
  const [isDeliveryWorkspaceOpen, setIsDeliveryWorkspaceOpen] = useState(false);
  const [isArchiveDialogOpen, setIsArchiveDialogOpen] = useState(false);
  const [directHandoverData, setDirectHandoverData] = useState<{
    recipientName: string;
    relationship: string;
  }>({
    recipientName: "",
    relationship: "Pemilik Langsung",
  });
  const [deliveryMode, setDeliveryMode] = useState<"jadwal" | "langsung">("jadwal");

  // Preview Dialog State
  const [previewDoc, setPreviewDoc] = useState<{
    name: string;
    type: string;
    fileUrl?: string;
    fileType?: string;
    documentId?: string;
  } | null>(null);

  const handleClosePreview = () => {
    setPreviewDoc(null);
  };

  const handleOpenPreview = (
    name: string,
    type: string,
    rawUrl?: string,
    fileType?: string,
    documentId?: string
  ) => {
    setPreviewDoc({
      name,
      type,
      fileUrl: rawUrl,
      fileType,
      documentId,
    });
  };

  // Fetch DB-linked documents whenever Stage 1, Stage 3, Stage 5, or Stage 6 verification dialog opens
  const [orderAttachedDocs, setOrderAttachedDocs] = useState<DocumentItem[]>([]);
  useEffect(() => {
    const orderNo = selectedOrder?.orderNo;
    if (
      !orderNo ||
      (!isVerifyWorkspaceOpen && !isDocVerificationWorkspaceOpen && !isFinalCostDialogOpen)
    ) {
      setOrderAttachedDocs((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    let cancelled = false;
    documentRepository
      .getDocumentsByOrder(orderNo)
      .then((docs) => {
        if (!cancelled) {
          setOrderAttachedDocs(Array.isArray(docs) ? docs : []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOrderAttachedDocs([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedOrder?.orderNo, isVerifyWorkspaceOpen, isDocVerificationWorkspaceOpen, isFinalCostDialogOpen]);

  // Schedule form state
  const [scheduleData, setScheduleData] = useState({
    tanggalJemput: "",
    messenger: "",
  });

  // Samsat schedule form state
  const [samsatScheduleData, setSamsatScheduleData] = useState({
    tanggalProsesSamsat: "",
    samsatMessenger: "",
  });

  const [messengerAmbiguityNotice, setMessengerAmbiguityNotice] = useState<{
    stage2?: string | null;
    stage4a?: string | null;
    stage4b?: string | null;
    stage7?: string | null;
  }>({});

  // Samsat result pickup assignment form state
  const [samsatPickupData, setSamsatPickupData] = useState({
    samsatPickupDate: "",
    samsatPickupMessenger: "",
    samsatPickupNotes: "",
  });

  // Document verification workspace state
  const [docState, setDocState] = useState<Record<string, {
    name: string;
    status: string;
    fileUrl?: string;
    documentId?: string;
    fileType?: string;
    fileSize?: string;
  }>>({
    stnk: { name: "", status: "Belum Tersedia" },
    bpkb: { name: "", status: "Belum Tersedia" },
    ktp: { name: "", status: "Belum Tersedia" },
    skkp: { name: "", status: "Belum Tersedia" },
    lainnya: { name: "", status: "Belum Tersedia" },
  });
  const [docNotes, setDocNotes] = useState("");

  const handleDocUpload = async (key: string, label: string, file: File) => {
    const orderNo = selectedOrder?.orderNo;
    if (!orderNo) return;
    const actionKey = `m3-doc:${key}:${orderNo}`;

    await actionFeedback.runAction(
      actionKey,
      async () => {
        const processed = await processDocumentUpload(file);
        let uploadedDocId: string | undefined;
        let finalFileUrl = processed.fileUrl;

        const uploaded = await documentRepository.uploadDocument(processed.file, {
          orderNo,
          documentType: "DOKUMEN_PERSYARATAN",
          metadata: {
            documentKey: key,
            documentLabel: label,
            phase: "BEFORE",
            category: "Dokumen Lama",
          },
        });
        if (uploaded?.id) {
          uploadedDocId = uploaded.id;
          finalFileUrl = uploaded.fileUrl;
        }

        const updatedItem = {
          name: processed.fileName,
          status: "Sudah Diunggah",
          fileUrl: finalFileUrl,
          documentId: uploadedDocId,
          fileType: processed.fileType,
          fileSize: formatFileSize(processed.fileSize),
        };

        const nextClientDocs = {
          ...(selectedOrder.clientDocuments || {}),
          [key]: updatedItem,
        };

        const ok = await updateOrderAsync(orderNo, {
          clientDocuments: nextClientDocs,
        });
        if (!ok) {
          throw new ActionApiError(
            500,
            "INTERNAL_SERVER_ERROR",
            `Gagal menyimpan lampiran ${label} ke server.`
          );
        }

        setDocState((prev) => ({
          ...prev,
          [key]: updatedItem,
        }));
        setSelectedOrder((prev: any) =>
          prev && prev.orderNo === orderNo
            ? { ...prev, clientDocuments: nextClientDocs }
            : prev
        );

        if (processed.compressed && processed.compressionRatio) {
          toast.success(
            `${label} (${file.name}) berhasil dikompres (${formatFileSize(file.size)} ➔ ${formatFileSize(processed.fileSize)}, hemat ${processed.compressionRatio})!`
          );
        } else {
          toast.success(`${label} (${file.name}) berhasil diunggah.`);
        }
      },
      {
        entityLabel: `dokumen ${label}`,
        actionLabel: `mengunggah ${label}`,
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
  };

  // Final Cost form state
  const [finalCostData, setFinalCostData] = useState<Record<string, string>>({
    finalBiayaJasa: "",
    finalPkb: "",
    finalSwdkllj: "",
    finalDendaSwdkllj: "",
    finalMutasiKeluar: "",
    finalMutasiMasuk: "",
    finalBiayaLainnya: "",
    keteranganMutasiKeluar: "",
    keteranganMutasiMasuk: "",
    keteranganBiayaLainnya: "",
    mutasiKeluarLegalisir: "",
    mutasiKeluarHadir: "",
    mutasiKeluarLegalisirCf: "",
    mutasiKeluarCf: "",
    mutasiKeluarBantuanHadir: "",
    mutasiKeluarCekBlokir: "",
    mutasiKeluarLokPembukuan: "",
    mutasiKeluarLokTu: "",
    mutasiKeluarLokTuNopil: "",
    mutasiKeluarLoksus: "",
    mutasiKeluarCetakSkp: "",
    mutasiKeluarCetakFiskal: "",
    mutasiKeluarLokArsip: "",
    mutasiKeluarCekProgresif: "",
    mutasiKeluarMatiinNopil: "",
    mutasiKeluarDaftarMutmasNormal: "",
    mutasiKeluarDaftarMutmasKilat: "",
    mutasiMasukLegalisir: "",
    mutasiMasukMutmas: "",
    mutasiMasukBy: "",
    mutasiMasukPendaftaran: "",
    mutasiMasukReqGanjilGenap: "",
    mutasiMasukAcak: "",
    mutasiMasukLokTu: "",
    mutasiMasukLokPembukuan: "",
    mutasiMasukDaftarBpkb: "",
    mutasiMasukPenulisanBpkb: "",
    mutasiMasukCetakNotice: "",
    mutasiMasukCetakStnk: "",
    mutasiMasukCetakPlat: "",
  });

  const [showMutasiKeluar, setShowMutasiKeluar] = useState(false);
  const [showMutasiMasuk, setShowMutasiMasuk] = useState(false);
  const [newSamsatDocs, setNewSamsatDocs] = useState<string[]>([]);
  const [editableBreakdown, setEditableBreakdown] = useState<OrderCostBreakdownItem[]>([]);
  const [uploadedNewDocs, setUploadedNewDocs] = useState<VerificationUploadedDoc[]>([]);

  const resolvedOldDocuments = useMemo(() => {
    if (!selectedOrder) return [] as ResolvedOldDocumentSlot[];
    const mergedClientDocs = isDocVerificationWorkspaceOpen
      ? { ...(selectedOrder.clientDocuments || {}), ...docState }
      : selectedOrder.clientDocuments || {};
    const enrichedOrder = enrichOrderWithDynamicRequirements({
      ...selectedOrder,
      clientDocuments: mergedClientDocs,
    });
    return resolveOrderOldDocuments(
      enrichedOrder,
      orderAttachedDocs,
      { includeExtraLainnyaSlot: isDocVerificationWorkspaceOpen }
    );
  }, [selectedOrder, orderAttachedDocs, isDocVerificationWorkspaceOpen, docState, services]);

  const resolvedNewDocuments = useMemo(() => {
    if (!selectedOrder) return [];
    const base = resolveOrderNewDocuments(selectedOrder, orderAttachedDocs);
    const seen = new Set(base.map((b) => b.id));
    const combined = [...base];
    for (const d of uploadedNewDocs) {
      if (!seen.has(d.id)) {
        seen.add(d.id);
        combined.push({
          id: d.id,
          documentId: d.id.startsWith("DOC-") ? d.id : undefined,
          name: d.name,
          fileUrl: d.fileUrl || "",
          fileType: d.fileType,
          fileSize: d.fileSize,
          uploadedAt: d.uploadedAt,
          uploadedBy: d.uploadedBy,
        });
      }
    }
    return combined;
  }, [selectedOrder, orderAttachedDocs, uploadedNewDocs]);

  const stage56NewDocSlots = useMemo<ResolvedOldDocumentSlot[]>(() => {
    return resolvedNewDocuments.map((doc) => ({
      key: doc.id,
      label: doc.name,
      isOptional: true,
      isAvailable: true,
      name: doc.fileSize ? `${doc.name}` : doc.name,
      status: "Tersedia",
      fileUrl: doc.fileUrl,
      documentId: doc.documentId || (doc.id.startsWith("DOC-") ? doc.id : undefined),
      fileType: doc.fileType,
      fileSize: doc.fileSize,
      uploadedAt: doc.uploadedAt,
      uploadedBy: doc.uploadedBy,
    }));
  }, [resolvedNewDocuments]);

  // Form Upload Dokumen Baru (Nama Dokumen + File Dokumen)
  const [isUploadNewDocModalOpen, setIsUploadNewDocModalOpen] = useState(false);
  const [newDocTargetContext, setNewDocTargetContext] = useState<"SUPERVISI" | "ARCHIVE_AFTER">("SUPERVISI");
  const [newDocName, setNewDocName] = useState("");
  const [newDocFile, setNewDocFile] = useState<File | null>(null);
  const [newDocError, setNewDocError] = useState("");
  const [isSubmittingNewDoc, setIsSubmittingNewDoc] = useState(false);

  const handleOpenUploadNewDocModal = (context: "SUPERVISI" | "ARCHIVE_AFTER") => {
    setNewDocTargetContext(context);
    setNewDocName("");
    setNewDocFile(null);
    setNewDocError("");
    actionFeedback.clearByPrefix("upload-new-doc:");
    setIsUploadNewDocModalOpen(true);
  };

  const handleSaveNewDocument = async () => {
    const orderNo = selectedOrder?.orderNo;
    const actionKey = `upload-new-doc:${orderNo || "none"}`;

    if (!newDocName.trim()) {
      const msg = "Nama dokumen wajib diisi!";
      setNewDocError(msg);
      actionFeedback.setError(actionKey, {
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: msg,
        field: "newDocName",
      });
      return;
    }
    if (!newDocFile) {
      const msg = "File dokumen wajib dipilih!";
      setNewDocError(msg);
      actionFeedback.setError(actionKey, {
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: msg,
        field: "newDocFile",
      });
      return;
    }
    if (!orderNo) return;

    setIsSubmittingNewDoc(true);
    setNewDocError("");

    const result = await actionFeedback.runAction(
      actionKey,
      async () => {
        const processed = await processDocumentUpload(newDocFile);
        const isPdf = processed.fileType === "pdf";
        const uploaded = await documentRepository.uploadDocument(processed.file, {
          orderNo,
          documentType: newDocTargetContext === "ARCHIVE_AFTER" ? "REKAP_AFTER" : "DOKUMEN_HASIL",
          metadata: {
            customDocName: newDocName.trim(),
            phase: "AFTER",
            category: "Dokumen Hasil",
          },
        });

        if (newDocTargetContext === "SUPERVISI") {
          const newDoc: VerificationUploadedDoc = {
            id: uploaded.id || `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: newDocName.trim(),
            fileUrl: uploaded.fileUrl,
            fileType: isPdf ? "pdf" : "image",
            fileSize: formatFileSize(processed.fileSize),
            uploadedAt: new Date().toISOString(),
            uploadedBy: userName || "Staff",
          };
          const currentRekap = selectedOrder.rekapDocuments || [];
          const updatedRekap = [
            ...currentRekap,
            {
              id: newDoc.id,
              orderId: orderNo,
              phase: "AFTER" as const,
              documentType: (["STNK", "BPKB", "SKKP"].includes(newDoc.name.toUpperCase())
                ? newDoc.name.toUpperCase()
                : "OTHER") as "STNK" | "BPKB" | "SKKP" | "OTHER",
              label: newDoc.name,
              fileType: (isPdf ? "PDF" : "IMAGE") as "PDF" | "IMAGE",
              fileUrl: newDoc.fileUrl,
              uploadedAt: newDoc.uploadedAt,
              uploadedBy: newDoc.uploadedBy || userName,
            },
          ];
          const updatedUploadedDocs = [...(selectedOrder.uploadedDocs || []), newDoc];

          const ok = await updateOrderAsync(orderNo, {
            rekapDocuments: updatedRekap,
            uploadedDocs: updatedUploadedDocs,
          });
          if (!ok) {
            throw new ActionApiError(
              500,
              "INTERNAL_SERVER_ERROR",
              "Gagal menyimpan daftar dokumen baru ke server."
            );
          }

          setUploadedNewDocs((prev) => [...prev, newDoc]);
          setNewSamsatDocs((prev) => [...prev, newDocName.trim()]);
          setSelectedOrder((prev: any) =>
            prev && prev.orderNo === orderNo
              ? { ...prev, rekapDocuments: updatedRekap, uploadedDocs: updatedUploadedDocs }
              : prev
          );
          setIsStage5DocApproved(false);
          setIsStage6DocApproved(false);
          toast.info("Dokumen baru ditambahkan. Persetujuan dokumen direset dan perlu disetujui ulang.");
        } else {
          const docInput = {
            phase: "AFTER" as const,
            documentType: (["STNK", "BPKB", "SKKP"].includes(newDocName.trim().toUpperCase()) ? newDocName.trim().toUpperCase() : "OTHER") as "STNK" | "BPKB" | "SKKP" | "OTHER",
            label: newDocName.trim(),
            fileType: (isPdf ? "PDF" : "IMAGE") as "PDF" | "IMAGE",
            fileUrl: uploaded.fileUrl,
            uploadedBy: userName,
          };
          const ok = await addRekapDocumentAsync(orderNo, docInput);
          if (!ok) {
            throw new ActionApiError(
              500,
              "INTERNAL_SERVER_ERROR",
              "Gagal menyimpan dokumen rekap hasil Samsat ke server."
            );
          }
          setSelectedOrder((prev: any) =>
            prev && prev.orderNo === orderNo
              ? {
                  ...prev,
                  rekapDocuments: [
                    ...(prev.rekapDocuments || []),
                    {
                      ...docInput,
                      id: uploaded.id || `doc-${Date.now()}`,
                      orderId: orderNo,
                      uploadedAt: new Date().toISOString(),
                    },
                  ],
                }
              : prev
          );
        }

        toast.success(`Dokumen "${newDocName.trim()}" (${newDocFile.name}) berhasil diunggah.`);
        setIsUploadNewDocModalOpen(false);
        setNewDocName("");
        setNewDocFile(null);
      },
      {
        entityLabel: "dokumen order",
        actionLabel: "mengunggah dokumen baru",
        onError: (classified) => {
          setNewDocError(classified.message);
          toast.error(classified.message);
        },
      }
    );

    setIsSubmittingNewDoc(false);
    return result.ok;
  };

  // Samsat progress state
  const [samsatProgress, setSamsatProgress] = useState({
    mutasiKeluar: {
      legalisirHadir: false,
      legalisirCf: false,
      cfBantuanHadir: false,
      cekBlokir: false,
      lokPembukuan: false,
      lokTu: false,
      lokTuNopil: false,
      loksus: false,
      cetakSkp: false,
      cetakFiskal: false,
      lokArsip: false,
      cekProgresif: false,
      matiinNopil: false,
      daftarMutmasNormal: false,
      daftarMutmasKilat: false,
    },
    mutasiMasuk: {
      legalisirMutmas: false,
      byPendaftaran: false,
      reqGanjilGenap: false,
      acak: false,
      lokTu: false,
      lokPembukuan: false,
      daftarBpkb: false,
      penulisanBpkb: false,
      cetakNotice: false,
      cetakStnk: false,
      cetakPlat: false,
    }
  });

  // Delivery form state
  const [deliveryData, setDeliveryData] = useState({
    tanggalPengantaran: "",
    messenger: "",
  });

  // Filter orders by search keyword
  const currentOrders = activeOrders[currentTab as StageName] || [];
  const filteredOrders = useMemo(() => {
    if (!searchTerm.trim()) return currentOrders;
    const term = searchTerm.toLowerCase();
    return currentOrders.filter((order: any) =>
      order.orderNo.toLowerCase().includes(term) ||
      order.customer.toLowerCase().includes(term) ||
      order.nopol.toLowerCase().includes(term)
    );
  }, [currentOrders, searchTerm]);

  // Stage 5 & 6 Edit toggle state (Default is VIEW-ONLY as required)
  const [isEditingFinalCost, setIsEditingFinalCost] = useState(false);
  const [customCostItems, setCustomCostItems] = useState<CustomCostItem[]>([]);
  const [isSubmittingFinalCost, setIsSubmittingFinalCost] = useState(false);
  const [stage5DirtyOrders, setStage5DirtyOrders] = useState<Record<string, boolean>>({});
  const markStage5Dirty = (orderNo?: string) => {
    if (!orderNo) return;
    setStage5DirtyOrders((prev) => (prev[orderNo] ? prev : { ...prev, [orderNo]: true }));
  };

  // Document Approval States for Stage 5 & 6
  const [isStage5DocApproved, setIsStage5DocApproved] = useState(false);
  const [isStage6DocApproved, setIsStage6DocApproved] = useState(false);
  const [docApprovalDetails, setDocApprovalDetails] = useState<{
    stage5VerifiedBy?: string;
    stage5VerifiedAt?: string;
    stage5Notes?: string;
    stage6ApprovedBy?: string;
    stage6ApprovedAt?: string;
    stage6Notes?: string;
  }>({});
  const [isSubmittingApproval, setIsSubmittingApproval] = useState(false);
  const [isSubmittingDocsSave, setIsSubmittingDocsSave] = useState(false);

  // Stage 1 initial verification check (distinct from Stage 5 financial isVerified)
  const isStage1OrderVerified = (order: any): boolean => {
    if (!order) return false;
    return Boolean(order.stage1Verified || order.isVerified);
  };

  // Authoritative Stage 5 cost reconciliation check (distinct from Stage 1 initial verification or creation-time COMPLETE status)
  const hasStage5CostVerification = (order: any): boolean => {
    return hasStage5CostVerificationFlag(order);
  };

  // Unified Stage Advance Confirmation Modal State
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [advanceConfirmData, setAdvanceConfirmData] = useState<{
    isOpen: boolean;
    orderNo: string;
    targetStage: string;
    summaryText: string;
    onConfirm: () => Promise<void> | void;
  } | null>(null);

  const confirmAndAdvance = (
    orderNo: string,
    targetStage: string,
    summaryText: string,
    action: () => Promise<void> | void
  ) => {
    const confirmKey = `confirm-advance:${orderNo}`;
    actionFeedback.clearError(confirmKey);
    setAdvanceConfirmData({
      isOpen: true,
      orderNo,
      targetStage,
      summaryText,
      onConfirm: async () => {
        if (isAdvancing) return;
        setIsAdvancing(true);
        const result = await actionFeedback.runAction(
          confirmKey,
          async () => {
            await action();
          },
          {
            entityLabel: `order ${orderNo}`,
            actionLabel: `memindahkan order ke ${targetStage}`,
            onError: (classified) => {
              toast.error(classified.message);
            },
          }
        );
        setIsAdvancing(false);
        if (result.ok) {
          setAdvanceConfirmData(null);
        }
      },
    });
  };

  // ----------------------------------------------------
  // WORKFLOW ACTION HANDLERS
  // ----------------------------------------------------

  // Stage 1: Upload Bukti Pembayaran Langsung di Loket / Stage 1
  const handleUploadStage1Proof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const orderNo = selectedOrder?.orderNo;
    e.target.value = "";
    if (!file || !orderNo) return;

    const actionKey = `m1-proof:${orderNo}`;
    await actionFeedback.runAction(
      actionKey,
      async () => {
        toast.info(`Memproses bukti pembayaran ${file.name}...`);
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
        const updatedPayment = {
          ...selectedOrder.payment,
          buktiPembayaran: proof,
        };
        const ok = await updateOrderAsync(orderNo, { payment: updatedPayment });
        if (!ok) {
          throw new ActionApiError(
            500,
            "INTERNAL_SERVER_ERROR",
            "Gagal menyimpan bukti pembayaran ke server."
          );
        }
        setSelectedOrder((prev: any) =>
          prev && prev.orderNo === orderNo ? { ...prev, payment: updatedPayment } : prev
        );
        toast.success(`Bukti pembayaran ${processed.fileName} berhasil diunggah.`);
      },
      {
        entityLabel: "bukti pembayaran",
        actionLabel: "mengunggah bukti pembayaran",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
  };

  // Stage 1: Action Verifikasi & Koreksi Pembayaran Awal
  const handleSavePaymentVerificationAndCorrection = async (
    overrideAmount?: number,
    overrideNotes?: string,
    callerActionKey?: string
  ): Promise<boolean> => {
    if (!selectedOrder) return false;
    const orderNo = selectedOrder.orderNo;
    const actionKey = callerActionKey || `m1-verify-payment:${orderNo}`;

    const rawInput = overrideAmount !== undefined ? String(overrideAmount) : editPaymentAmount;
    const cleanStr = rawInput.replace(/[^0-9]/g, "");
    if (!cleanStr || isNaN(Number(cleanStr))) {
      const msg = "Nominal pembayaran terkonfirmasi harus berupa angka valid!";
      actionFeedback.setError(actionKey, {
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: msg,
        field: "editPaymentAmount",
      });
      toast.error(msg);
      return false;
    }
    const confirmedNominal = Number(cleanStr);
    if (confirmedNominal < 0) {
      const msg = "Nominal pembayaran tidak boleh bernilai negatif!";
      actionFeedback.setError(actionKey, {
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: msg,
        field: "editPaymentAmount",
      });
      toast.error(msg);
      return false;
    }

    setIsVerifyingPayment(true);
    const result = await actionFeedback.runAction(
      actionKey,
      async () => {
        const notesToSave = overrideNotes !== undefined ? overrideNotes : editPaymentNote.trim();
        const verifiedOrder = await verifyPaymentAsync(
          orderNo,
          userName,
          confirmedNominal,
          notesToSave,
          selectedOrder.payment?.buktiPembayaran
        );

        const totalBiaya = verifiedOrder?.payment?.totalBiaya ?? selectedOrder.payment?.totalBiaya ?? selectedOrder.totalEstimasi ?? 0;
        const sisa = verifiedOrder?.payment?.kurang ?? Math.max(0, totalBiaya - confirmedNominal);
        const overpayment = verifiedOrder?.payment?.overpayment ?? Math.max(0, confirmedNominal - totalBiaya);
        const statusPembayaran = verifiedOrder?.payment?.statusPembayaran ?? (confirmedNominal >= totalBiaya ? "Lunas" : confirmedNominal > 0 ? "Kurang Bayar" : "Belum Bayar");
        const nowStr = new Date().toISOString();

        const updatedPayment = verifiedOrder?.payment || {
          ...selectedOrder.payment,
          isPaymentVerified: true,
          paymentVerifiedAt: nowStr,
          paymentVerifiedBy: userName,
          nominalPembayaranAwalTerkonfirmasi: confirmedNominal,
          statusPembayaran,
          dibayar: confirmedNominal,
          kurang: sisa,
          overpayment,
          tanggalBayar: nowStr.split("T")[0],
        };

        setSelectedOrder((prev: any) =>
          prev && prev.orderNo === orderNo
            ? { ...(verifiedOrder || prev), payment: updatedPayment }
            : prev
        );

        setEditPaymentNote("");
        setIsEditingPayment(false);
        setIsConfirmPaymentDialogOpen(false);
        actionFeedback.clearByPrefix(`m1-verify-payment:${orderNo}`);
        actionFeedback.clearByPrefix(`confirm-payment:${orderNo}`);
        toast.success(
          `Pembayaran order ${orderNo} berhasil dikonfirmasi: Rp ${confirmedNominal.toLocaleString("id-ID")} (${statusPembayaran})`
        );
      },
      {
        entityLabel: `pembayaran order ${orderNo}`,
        actionLabel: "memverifikasi pembayaran order",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
    setIsVerifyingPayment(false);
    return result.ok;
  };

  const handleMarkPaymentVerified = async () => {
    const orderNo = selectedOrder?.orderNo;
    return handleSavePaymentVerificationAndCorrection(
      undefined,
      undefined,
      orderNo ? `confirm-payment:${orderNo}` : undefined
    );
  };

  // Stage 1: Verify Order ONLY (remains at Stage 1 until user clicks 'Lanjut' in table)
  const handleVerifyOrder = async () => {
    if (!selectedOrder) return;
    const orderNo = selectedOrder.orderNo;
    const m1VerifyKey = `m1-verify:${orderNo}`;
    actionFeedback.clearError(m1VerifyKey);

    if (isStage1OrderVerified(selectedOrder)) {
      toast.info(`Order ${orderNo} sudah diverifikasi pada Stage 1. Gunakan tombol 'Lanjut' pada tabel untuk memajukan order.`);
      return;
    }

    // Jika Bayar di Awal dan pembayaran belum terverifikasi secara tersimpan, otomatis simpan verifikasi pembayaran
    const isBayarDiAwal = selectedOrder.payment?.tipePembayaran === "Bayar di Awal";
    const isPaymentVerified = selectedOrder.payment?.isPaymentVerified;
    if (isBayarDiAwal && !isPaymentVerified) {
      const paymentOk = await handleSavePaymentVerificationAndCorrection(
        undefined,
        undefined,
        m1VerifyKey
      );
      if (!paymentOk) return;
    }

    await actionFeedback.runAction(
      m1VerifyKey,
      async () => {
        const verifiedOrder = await verifyOrderAsync(orderNo);
        if (!verifiedOrder) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal memverifikasi order pada Stage 1.");
        }
        setSelectedOrder((prev: any) =>
          prev && prev.orderNo === orderNo
            ? {
                ...prev,
                ...verifiedOrder,
                stage1Verified: true,
              }
            : prev
        );
        toast.success(`Order ${orderNo} berhasil diverifikasi! Klik tombol 'Lanjut' pada tabel Stage 1 untuk melanjutkan order.`);
      },
      {
        entityLabel: `order ${orderNo}`,
        actionLabel: "memverifikasi order Stage 1",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
  };

  // Stage 1 -> Stage 2 (Penjadwalan) atau Stage 3 (Verifikasi Dokumen jika Datang Langsung) via table 'Lanjut' button
  const handleAdvanceFromVerifikasi = (order: any) => {
    const orderNo = order.orderNo;
    const actionKey = `row-stage1-advance:${orderNo}`;
    actionFeedback.clearError(actionKey);

    if (!canManage(1)) {
      const msg = "Akses Ditolak: Anda tidak memiliki izin untuk memajukan order dari Stage 1.";
      actionFeedback.setError(actionKey, { statusCode: 403, code: "FORBIDDEN", message: msg });
      toast.error(msg);
      return;
    }

    if (!isStage1OrderVerified(order)) {
      const msg = "Order wajib diverifikasi terlebih dahulu melalui tombol Verifikasi sebelum dapat dilanjutkan.";
      actionFeedback.setError(actionKey, { statusCode: 422, code: "BUSINESS_RULE_VIOLATION", message: msg });
      toast.error(msg);
      return;
    }

    const isDatangLangsung = order.metodeLayanan === "Datang Langsung";
    if (isDatangLangsung) {
      confirmAndAdvance(
        orderNo,
        "Stage 3 – Verifikasi Dokumen Fisik",
        `Order ${orderNo} menggunakan metode Datang Langsung (berkas diserahkan langsung di loket). Lanjutkan ke Stage 3 (Verifikasi Dokumen Fisik di Loket)?`,
        async () => {
          const updated = await advanceOrderAsync(orderNo, "Verifikasi Dokumen", {
            pickupCompleted: true,
            messengerTaskStatus: "Dokumen Sudah Tersedia",
            messenger: "Datang Langsung (Loket)",
            assignedMessengerName: "Datang Langsung (Loket)",
            catatanPenjadwalan: "Klien datang langsung ke loket kantor Biro Jasa SUN89",
          });
          if (!updated) {
            throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal memajukan order ke Verifikasi Dokumen.");
          }
          toast.success(`Order ${orderNo} (Datang Langsung) dilanjutkan ke Stage 3 (Verifikasi Dokumen)!`);
          setCurrentTab("Verifikasi Dokumen");
        }
      );
      return;
    }

    confirmAndAdvance(
      orderNo,
      "Stage 2 – Penjadwalan",
      `Lanjutkan order ${orderNo} yang telah diverifikasi menuju Stage 2 — Penjadwalan?`,
      async () => {
        const updated = await advanceOrderAsync(orderNo, "Penjadwalan", {});
        if (!updated) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal memajukan order ke Penjadwalan.");
        }
        toast.success(`Order ${orderNo} dilanjutkan ke Stage 2 — Penjadwalan!`);
        setCurrentTab("Penjadwalan");
      }
    );
  };

  // Stage 2: Save schedule in place (Stage 2)
  const handleSaveScheduleOnly = async () => {
    if (!selectedOrder) return;
    const orderNo = selectedOrder.orderNo;
    const actionKey = `m2-save:${orderNo}`;
    actionFeedback.clearError(actionKey);

    if (!scheduleData.tanggalJemput) {
      const msg = "Harap tentukan tanggal jemput dokumen!";
      actionFeedback.setError(actionKey, {
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: msg,
        field: "tanggalJemput",
      });
      toast.error(msg);
      return;
    }
    if (!scheduleData.messenger) {
      const msg = "Harap pilih messenger penjemput!";
      actionFeedback.setError(actionKey, {
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: msg,
        field: "messenger",
      });
      toast.error(msg);
      return;
    }
    const selectedMessengerObj = resolveMessengerBySelectionValue(
      activeMessengers,
      scheduleData.messenger
    );
    if (!selectedMessengerObj) {
      const msg = "Messenger yang dipilih tidak valid atau tidak aktif!";
      actionFeedback.setError(actionKey, {
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: msg,
        field: "messenger",
      });
      toast.error(msg);
      return;
    }

    const normalizedTanggalJemput =
      normalizeOrderCalendarDate(scheduleData.tanggalJemput) || scheduleData.tanggalJemput;

    await actionFeedback.runAction(
      actionKey,
      async () => {
        const ok = await updateOrderAsync(orderNo, {
          tanggalJemput: normalizedTanggalJemput,
          messenger: selectedMessengerObj.nama,
          assignedMessengerId: selectedMessengerObj.id,
          assignedMessengerName: selectedMessengerObj.nama,
          isScheduled: true,
          messengerTaskStatus: "Terjadwal Jemput",
        });
        if (!ok) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal menyimpan jadwal penjemputan ke server.");
        }
        setIsScheduleWorkspaceOpen(false);
        toast.success(`Jadwal jemput untuk ${orderNo} berhasil disimpan (${selectedMessengerObj.nama})!`);
        setSelectedOrder(null);
      },
      {
        entityLabel: `jadwal order ${orderNo}`,
        actionLabel: "menyimpan jadwal penjemputan",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
  };

  // Stage 2 -> Stage 3 (Advance to Verifikasi Dokumen only when pickup completed from table)
  const handleAdvanceFromPickup = (order: any) => {
    const rowKey = `row-stage2-advance:${order.orderNo}`;
    actionFeedback.clearError(rowKey);
    if (!order.pickupCompleted && order.messengerTaskStatus !== "Dokumen Sudah Tersedia") {
      const msg = "Penjemputan dokumen belum diselesaikan oleh messenger!";
      actionFeedback.setError(rowKey, {
        statusCode: 422,
        code: "BUSINESS_RULE_VIOLATION",
        message: msg,
      });
      toast.error(msg);
      return;
    }
    confirmAndAdvance(
      order.orderNo,
      "Stage 3 — Verifikasi Dokumen Fisik",
      "Apakah Anda yakin berkas fisik telah tiba dan siap diverifikasi kelengkapannya di kantor?",
      async () => {
        const updated = await advanceOrderAsync(order.orderNo, "Verifikasi Dokumen", {});
        if (!updated) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal memajukan order ke Verifikasi Dokumen.");
        }
        setCurrentTab("Verifikasi Dokumen");
        toast.success(`Dokumen order ${order.orderNo} siap diverifikasi fisik di kantor!`);
      }
    );
  };

  // Stage 3 -> Stage 4 (Verifikasi Dokumen -> Proses Samsat)
  const handleVerifyDocuments = () => {
    if (!selectedOrder) return;
    const orderNo = selectedOrder.orderNo;
    actionFeedback.clearError(`m3-advance:${orderNo}`);
    confirmAndAdvance(
      orderNo,
      "Stage 4 — Proses Samsat",
      "Apakah Anda yakin seluruh berkas fisik (STNK, BPKB, KTP, SKKP, Surat Kuasa) sudah lengkap dan benar untuk diproses ke Samsat?",
      async () => {
        const updated = await advanceOrderAsync(orderNo, "Proses Samsat", {
          clientDocuments: {
            ...(selectedOrder.clientDocuments || {}),
            ...(docState as any),
          },
          documentNotes: docNotes,
          documentsVerified: true,
          samsatStatus: "Belum Terjadwal",
          isSamsatScheduled: false,
        });
        if (!updated) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal memajukan order ke Proses Samsat.");
        }

        setIsDocVerificationWorkspaceOpen(false);
        setCurrentTab("Proses Samsat");
        toast.success(`Verifikasi dokumen fisik selesai. Order ${orderNo} siap diproses Samsat!`);
        setSelectedOrder(null);
      }
    );
  };

  // Stage 4 -> Stage 5 (Proses Samsat -> Verifikasi Ulang)
  const handleAdvanceFromSamsat = () => {
    if (!selectedOrder) return;
    const orderNo = selectedOrder.orderNo;
    const actionKey = `m4-advance:${orderNo}`;
    actionFeedback.clearError(actionKey);
    if (!canManage(4)) {
      const msg = "Akses Ditolak: Anda tidak memiliki izin untuk memproses tahap Samsat.";
      actionFeedback.setError(actionKey, { statusCode: 403, code: "FORBIDDEN", message: msg });
      toast.error(msg);
      return;
    }
    if (selectedOrder.samsatPickupStatus !== "Dokumen Samsat Diterima di Kantor") {
      const msg = "Dokumen hasil Samsat belum diserahkan dan diterima di kantor!";
      actionFeedback.setError(actionKey, { statusCode: 422, code: "BUSINESS_RULE_VIOLATION", message: msg });
      toast.error(msg);
      return;
    }
    confirmAndAdvance(
      orderNo,
      "Stage 5 — Verifikasi Ulang Biaya",
      "Apakah Anda yakin seluruh tahapan Samsat telah selesai dan dokumen hasil sudah diterima kantor untuk diverifikasi biayanya?",
      async () => {
        const updated = await advanceOrderAsync(orderNo, "Verifikasi Ulang", {});
        if (!updated) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal memajukan order ke Verifikasi Ulang.");
        }

        setIsSamsatProgressDialogOpen(false);
        setCurrentTab("Verifikasi Ulang");
        toast.success(`Proses Samsat selesai! Order ${orderNo} berlanjut ke Verifikasi Ulang.`);
        setSelectedOrder(null);
      }
    );
  };

  // Stage 4 -> Stage 5 from Stage 4 Table
  const handleAdvanceFromSamsatResult = (order: any) => {
    const rowKey = `row-stage4-advance:${order.orderNo}`;
    actionFeedback.clearError(rowKey);
    if (!canManage(4)) {
      const msg = "Akses Ditolak: Anda tidak memiliki izin untuk memproses tahap Samsat.";
      actionFeedback.setError(rowKey, { statusCode: 403, code: "FORBIDDEN", message: msg });
      toast.error(msg);
      return;
    }
    if (order.samsatPickupStatus !== "Dokumen Samsat Diterima di Kantor") {
      const msg = "Dokumen hasil Samsat belum diserahkan dan diterima di kantor!";
      actionFeedback.setError(rowKey, { statusCode: 422, code: "BUSINESS_RULE_VIOLATION", message: msg });
      toast.error(msg);
      return;
    }
    confirmAndAdvance(
      order.orderNo,
      "Stage 5 — Verifikasi Ulang Biaya",
      "Apakah Anda yakin dokumen hasil Samsat sudah diverifikasi dan siap direkonsiliasi biayanya?",
      async () => {
        const updated = await advanceOrderAsync(order.orderNo, "Verifikasi Ulang", {});
        if (!updated) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal memajukan order ke Verifikasi Ulang.");
        }

        setCurrentTab("Verifikasi Ulang");
        toast.success(`Dokumen hasil Samsat diterima. Order ${order.orderNo} berlanjut ke Verifikasi Ulang Biaya.`);
      }
    );
  };

  // Stage 7 -> Stage 8 from Stage 7 Table
  const handleAdvanceFromDelivery = (order: any) => {
    const rowKey = `row-stage7-advance:${order.orderNo}`;
    actionFeedback.clearError(rowKey);
    if (order.deliveryStatus !== "Dokumen Diserahkan" && !order.isReceived) {
      const msg = "Pengantaran dokumen belum diselesaikan oleh messenger!";
      actionFeedback.setError(rowKey, { statusCode: 422, code: "BUSINESS_RULE_VIOLATION", message: msg });
      toast.error(msg);
      return;
    }
    confirmAndAdvance(
      order.orderNo,
      "Stage 8 — Dokumen Telah Diterima",
      "Apakah Anda yakin dokumen fisik telah diserahkan dan diterima oleh pihak pemesan?",
      async () => {
        const dateStr = getWibTodayString();
        const updated = await advanceOrderAsync(order.orderNo, "Dokumen Telah Diterima", {
          tanggalDiterima: dateStr,
        });
        if (!updated) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal memajukan order ke Dokumen Telah Diterima.");
        }

        setCurrentTab("Dokumen Telah Diterima");
        toast.success(`Order ${order.orderNo} berhasil diserahkan ke pelanggan! Berpindah ke tahap Dokumen Telah Diterima.`);
      }
    );
  };

  // Calculation helpers (resolving Master Harga Dasar Samsat items dynamically)
  const getOrderMutasiBaseMaps = (order: any) => {
    const asalWilayah =
      order?.samsatAsalId ||
      order?.wilayahSamsatAsal ||
      systemSettingsStore.getOperationalDefaults().defaultSamsatWilayah;
    const tujuanWilayah =
      order?.samsatTujuanId && order.samsatTujuanId !== "-"
        ? order.samsatTujuanId
        : order?.wilayahSamsatTujuan && order.wilayahSamsatTujuan !== "-"
          ? order.wilayahSamsatTujuan
          : asalWilayah;
    const asalOfficeId = resolveSamsatId(asalWilayah);
    const tujuanOfficeId = resolveSamsatId(tujuanWilayah);

    const pricingToKey = new Map<string, string>();
    Object.entries(MUTASI_KEY_TO_PRICING_ITEM_ID).forEach(([k, pId]) => {
      if (!pricingToKey.has(pId)) pricingToKey.set(pId, k);
    });

    const keluarItems: Array<{ key: string; pricingId: string; name: string; basePrice: number }> = [];
    const masukItems: Array<{ key: string; pricingId: string; name: string; basePrice: number }> = [];
    const seenKeluar = new Set<string>();
    const seenMasuk = new Set<string>();

    const orderVehicleType: "Mobil" | "Motor" =
      order?.jenisKendaraan === "Motor" || order?.tipeKendaraan === "Motor" ? "Motor" : "Mobil";
    const masterItems = pricingStore.getPricingItems?.() || MASTER_PRICING_ITEMS;
    masterItems.forEach((item: any) => {
      if (!isComponentScopedForVehicle(item, orderVehicleType)) return;
      const isItemActiveForVehicle =
        orderVehicleType === "Motor" && (item.activeR2 !== undefined || item.isActiveR2 !== undefined)
          ? item.activeR2 !== false && item.isActiveR2 !== false
          : item.active !== false;
      if (!isItemActiveForVehicle) return;
      if (item.category === "Mutasi Keluar") {
        const mappedKey = pricingToKey.get(item.id) || `extraMutasiKeluar_${item.id}`;
        if (!seenKeluar.has(mappedKey)) {
          seenKeluar.add(mappedKey);
          const storePrice = pricingStore.getSamsatPrice(asalOfficeId, item.id, "STANDARD", orderVehicleType);
          const basePrice =
            storePrice !== null && storePrice !== undefined && !isNaN(storePrice)
              ? Number(storePrice)
              : mappedKey in hargaDasarMutasiKeluar
                ? getHargaDasarItem(mappedKey, asalWilayah)
                : 0;
          keluarItems.push({ key: mappedKey, pricingId: item.id, name: item.name, basePrice });
        }
      } else if (item.category === "Mutasi Masuk") {
        const mappedKey = pricingToKey.get(item.id) || `extraMutasiMasuk_${item.id}`;
        if (!seenMasuk.has(mappedKey)) {
          seenMasuk.add(mappedKey);
          const storePrice = pricingStore.getSamsatPrice(tujuanOfficeId, item.id, "STANDARD", orderVehicleType);
          const basePrice =
            storePrice !== null && storePrice !== undefined && !isNaN(storePrice)
              ? Number(storePrice)
              : mappedKey in hargaDasarMutasiMasuk
                ? getHargaDasarItem(mappedKey, tujuanWilayah)
                : 0;
          masukItems.push({ key: mappedKey, pricingId: item.id, name: item.name, basePrice });
        }
      }
    });

    Object.keys(hargaDasarMutasiKeluar).forEach((key) => {
      if (!seenKeluar.has(key)) {
        seenKeluar.add(key);
        const label = key.replace("mutasiKeluar", "").replace(/([A-Z])/g, " $1").trim();
        keluarItems.push({
          key,
          pricingId: MUTASI_KEY_TO_PRICING_ITEM_ID[key] || key,
          name: label,
          basePrice: getHargaDasarItem(key, asalWilayah),
        });
      }
    });
    Object.keys(hargaDasarMutasiMasuk).forEach((key) => {
      if (!seenMasuk.has(key)) {
        seenMasuk.add(key);
        const label = key.replace("mutasiMasuk", "").replace(/([A-Z])/g, " $1").trim();
        masukItems.push({
          key,
          pricingId: MUTASI_KEY_TO_PRICING_ITEM_ID[key] || key,
          name: label,
          basePrice: getHargaDasarItem(key, tujuanWilayah),
        });
      }
    });

    return {
      keluarItems,
      masukItems,
      accumulatedKeluarBase: keluarItems.reduce((s, i) => s + (i.basePrice || 0), 0),
      accumulatedMasukBase: masukItems.reduce((s, i) => s + (i.basePrice || 0), 0),
    };
  };

  const calculateMutasiGroupTotals = () => {
    const maps = selectedOrder ? getOrderMutasiBaseMaps(selectedOrder) : null;
    const keluarKeys = maps ? maps.keluarItems.map((i) => i.key) : Object.keys(hargaDasarMutasiKeluar);
    const masukKeys = maps ? maps.masukItems.map((i) => i.key) : Object.keys(hargaDasarMutasiMasuk);

    const rincianMutasiKeluar = keluarKeys.reduce(
      (sum, k) => sum + (parseFloat(finalCostData[k] || "0") || 0),
      0
    );
    const rincianMutasiMasuk = masukKeys.reduce(
      (sum, k) => sum + (parseFloat(finalCostData[k] || "0") || 0),
      0
    );
    const mutasiKeluarTotal =
      rincianMutasiKeluar > 0 ? rincianMutasiKeluar : (parseFloat(finalCostData.finalMutasiKeluar || "0") || 0);
    const mutasiMasukTotal =
      rincianMutasiMasuk > 0 ? rincianMutasiMasuk : (parseFloat(finalCostData.finalMutasiMasuk || "0") || 0);

    return { mutasiKeluarTotal, mutasiMasukTotal, rincianMutasiKeluar, rincianMutasiMasuk };
  };

  const calculateTotalFinal = () => {
    // 1. Core items from editableBreakdown (PKB, SWDKLLJ/OPSEN, Denda, Jasa, Antar Jemput, Non-Mutasi Samsat)
    let coreSum = 0;
    if (editableBreakdown && editableBreakdown.length > 0) {
      coreSum = editableBreakdown.reduce((sum, item) => {
        if (item.includesInTotal === false || item.isActive === false) return sum;
        const val = item.actualCost !== undefined ? Number(item.actualCost) : Number(item.amount || 0);
        return sum + (isNaN(val) ? 0 : val);
      }, 0);
    } else {
      coreSum = (parseFloat(finalCostData.finalBiayaJasa || "0") || 0) +
                (parseFloat(finalCostData.finalPkb || "0") || 0) +
                (parseFloat(finalCostData.finalOpsenPkb || "0") || 0) +
                (parseFloat(finalCostData.finalBbnkb || "0") || 0) +
                (parseFloat(finalCostData.finalOpsenBbnkb || "0") || 0) +
                (parseFloat(finalCostData.finalSwdkllj || "0") || 0) +
                (parseFloat(finalCostData.finalDendaSwdkllj || "0") || 0) +
                (parseFloat(finalCostData.finalPenerbitanStnk || "0") || 0) +
                (parseFloat(finalCostData.finalPenerbitanTnkb || "0") || 0) +
                (parseFloat(finalCostData.finalBiayaAntarJemput || "0") || 0);
    }

    // 2 & 3. Mutasi Keluar & Mutasi Masuk
    const { mutasiKeluarTotal, mutasiMasukTotal } = calculateMutasiGroupTotals();

    // 4. Biaya Lainnya
    const biayaLainnyaTotal = parseFloat(finalCostData.finalBiayaLainnya || "0") || 0;

    // 5. Legacy Custom Costs (if any already existed on older orders)
    const customTotal = customCostItems.reduce((sum, item) => sum + (Number(item.actualCost) || 0), 0);

    return coreSum + mutasiKeluarTotal + mutasiMasukTotal + biayaLainnyaTotal + customTotal;
  };

  const handleMutasiKeluarItemChange = (key: string, val: string) => {
    const updated = { ...finalCostData, [key]: val };
    const maps = selectedOrder ? getOrderMutasiBaseMaps(selectedOrder) : null;
    const keys = maps ? maps.keluarItems.map((i) => i.key) : Object.keys(hargaDasarMutasiKeluar);
    const sum = keys.reduce(
      (acc, k) => acc + (parseFloat(updated[k] || "0") || 0),
      0
    );
    updated.finalMutasiKeluar = sum.toString();
    setFinalCostData(updated);
    markStage5Dirty(selectedOrder?.orderNo);
  };

  const handleMutasiMasukItemChange = (key: string, val: string) => {
    const updated = { ...finalCostData, [key]: val };
    const maps = selectedOrder ? getOrderMutasiBaseMaps(selectedOrder) : null;
    const keys = maps ? maps.masukItems.map((i) => i.key) : Object.keys(hargaDasarMutasiMasuk);
    const sum = keys.reduce(
      (acc, k) => acc + (parseFloat(updated[k] || "0") || 0),
      0
    );
    updated.finalMutasiMasuk = sum.toString();
    setFinalCostData(updated);
    markStage5Dirty(selectedOrder?.orderNo);
  };

  const handleBreakdownActualCostChange = (itemId: string, newActual: string) => {
    const numVal = parseFloat(newActual) || 0;
    setEditableBreakdown(prev => prev.map(item => {
      if (item.itemId === itemId) {
        return { ...item, actualCost: numVal };
      }
      return item;
    }));
    markStage5Dirty(selectedOrder?.orderNo);
  };

  const handleUploadNewVerificationDoc = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const orderNo = selectedOrder?.orderNo;
    e.target.value = "";
    if (!file || !orderNo) return;

    const actionKey = `m56-upload-doc:${orderNo}`;
    await actionFeedback.runAction(
      actionKey,
      async () => {
        const processed = await processDocumentUpload(file);
        const uploaded = await documentRepository.uploadDocument(processed.file, {
          orderNo,
          documentType: "Hasil Samsat",
          metadata: {
            phase: "AFTER",
            category: "Dokumen Hasil",
          },
        });

        const newDoc: VerificationUploadedDoc = {
          id: uploaded.id || `doc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          fileUrl: uploaded.fileUrl,
          fileType: processed.fileType === "pdf" ? "pdf" : "image",
          fileSize: formatFileSize(processed.fileSize),
          uploadedAt: new Date().toISOString(),
          uploadedBy: userName || "Staff",
        };

        const currentRekap = selectedOrder.rekapDocuments || [];
        const updatedRekap = [
          ...currentRekap,
          {
            id: newDoc.id,
            name: newDoc.name,
            category: "Dokumen Hasil" as const,
            phase: "AFTER" as const,
            fileUrl: newDoc.fileUrl,
            fileType: newDoc.fileType,
            fileSize: newDoc.fileSize,
            uploadedAt: newDoc.uploadedAt,
            uploadedBy: newDoc.uploadedBy,
            status: "Tersedia",
          },
        ];
        const updatedUploadedDocs = [...(selectedOrder.uploadedDocs || []), newDoc];

        const ok = await updateOrderAsync(orderNo, {
          rekapDocuments: updatedRekap,
          uploadedDocs: updatedUploadedDocs,
        });
        if (!ok) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal menyimpan dokumen ke server.");
        }

        setUploadedNewDocs((prev) => [...prev, newDoc]);
        setNewSamsatDocs((prev) => [...prev, file.name]);
        setIsStage5DocApproved(false);
        setIsStage6DocApproved(false);
        setSelectedOrder((prev: any) =>
          prev && prev.orderNo === orderNo
            ? { ...prev, rekapDocuments: updatedRekap, uploadedDocs: updatedUploadedDocs }
            : prev
        );
        toast.info("Dokumen baru diunggah. Persetujuan dokumen direset dan harus disetujui ulang.");
        toast.success(`Dokumen "${file.name}" berhasil diunggah.`);
      },
      {
        entityLabel: "dokumen verifikasi",
        actionLabel: "mengunggah dokumen baru",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
  };

  const handleRemoveUploadedDoc = async (docId: string) => {
    const orderNo = selectedOrder?.orderNo;
    if (!orderNo) return;
    const actionKey = `m56-doc-remove:${docId}:${orderNo}`;

    await actionFeedback.runAction(
      actionKey,
      async () => {
        await documentRepository.deleteDocument(docId);

        const remainingUploaded = uploadedNewDocs.filter((d) => d.id !== docId);
        const remainingNames = remainingUploaded.map((d) => d.name);
        const removedDoc = uploadedNewDocs.find((d) => d.id === docId);
        const remainingRekap = (selectedOrder.rekapDocuments || []).filter(
          (rd: any) => rd.id !== docId && (!removedDoc || rd.label !== removedDoc.name)
        );
        const remainingOrderUploaded = (selectedOrder.uploadedDocs || []).filter(
          (ud: any) => ud.id !== docId
        );

        const ok = await updateOrderAsync(orderNo, {
          rekapDocuments: remainingRekap,
          uploadedDocs: remainingOrderUploaded,
          updatedDocuments: remainingNames,
        });
        if (!ok) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal memperbarui daftar dokumen di server.");
        }

        setUploadedNewDocs(remainingUploaded);
        setOrderAttachedDocs((prev) => prev.filter((d) => d.id !== docId));
        setNewSamsatDocs(remainingNames);
        setIsStage5DocApproved(false);
        setIsStage6DocApproved(false);
        setSelectedOrder((prev: any) =>
          prev && prev.orderNo === orderNo
            ? {
                ...prev,
                rekapDocuments: remainingRekap,
                uploadedDocs: remainingOrderUploaded,
                updatedDocuments: remainingNames,
              }
            : prev
        );
        toast.info("Dokumen dihapus. Persetujuan dokumen direset dan harus disetujui ulang.");
        toast.success("Dokumen dihapus.");
      },
      {
        entityLabel: "dokumen verifikasi",
        actionLabel: "menghapus dokumen",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
  };

  // Shared Document Save-Only Handler (Stage 5 & Stage 6): persists documents without approving or advancing stage
  const handleSaveStage56DocumentsOnly = async (stage: 5 | 6) => {
    if (!selectedOrder || isSubmittingDocsSave) return;
    const orderNo = selectedOrder.orderNo;
    const actionKey = stage === 6 ? `m6-save-docs:${orderNo}` : `m5-save-docs:${orderNo}`;
    actionFeedback.clearError(actionKey);

    if (!canManage(stage)) {
      const msg =
        stage === 6
          ? "Akses Ditolak: Anda tidak memiliki izin menyimpan dokumen Stage 6 (Supervisi)."
          : "Akses Ditolak: Anda tidak memiliki izin menyimpan dokumen Stage 5.";
      actionFeedback.setError(actionKey, { statusCode: 403, code: "FORBIDDEN", message: msg });
      toast.error(msg);
      return;
    }

    setIsSubmittingDocsSave(true);
    await actionFeedback.runAction(
      actionKey,
      async () => {
        const nowIso = new Date().toISOString();
        const actorName = userName || (stage === 6 ? "Supervisor" : "Admin Loket");
        const docNames = uploadedNewDocs.map((d) => d.name);
        const existingRekap = selectedOrder.rekapDocuments || [];
        const mergedRekap = [
          ...existingRekap,
          ...uploadedNewDocs
            .filter((d) => !existingRekap.some((rd: any) => rd.id === d.id || rd.fileUrl === d.fileUrl))
            .map((d) => ({
              id: d.id,
              orderId: orderNo,
              phase: "AFTER" as const,
              documentType: (d.name.toLowerCase().includes("stnk")
                ? "STNK"
                : d.name.toLowerCase().includes("bpkb")
                  ? "BPKB"
                  : d.name.toLowerCase().includes("skkp")
                    ? "SKKP"
                    : "OTHER") as "STNK" | "BPKB" | "SKKP" | "OTHER",
              label: d.name,
              fileType: (d.fileType === "pdf" ? "PDF" : "IMAGE") as "PDF" | "IMAGE",
              fileUrl: d.fileUrl,
              uploadedAt: d.uploadedAt,
              uploadedBy: d.uploadedBy || actorName,
            })),
        ];
        const mergedUploadedDocs = uploadedNewDocs.length > 0 ? uploadedNewDocs : (selectedOrder.uploadedDocs || []);
        const resolvedUpdatedDocs = docNames.length > 0 ? docNames : (newSamsatDocs.length > 0 ? newSamsatDocs : (selectedOrder.updatedDocuments || []));

        const docUpdates = {
          rekapDocuments: mergedRekap,
          uploadedDocs: mergedUploadedDocs,
          updatedDocuments: resolvedUpdatedDocs,
          documentsSavedAt: nowIso,
          documentsSavedBy: actorName,
        };

        const ok = await updateOrderAsync(orderNo, docUpdates as any);
        if (!ok) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal menyimpan perubahan dokumen ke server.");
        }

        setSelectedOrder((prev: any) =>
          prev && prev.orderNo === orderNo
            ? {
                ...prev,
                ...docUpdates,
              }
            : prev
        );

        toast.success(
          stage === 6
            ? `Dokumen order ${orderNo} berhasil disimpan (menunggu persetujuan Supervisor). Order tetap di Stage 6.`
            : `Dokumen order ${orderNo} berhasil disimpan (menunggu persetujuan Stage 5). Order tetap di Stage 5.`
        );
        setIsFinalCostDialogOpen(false);
        setSelectedOrder(null);
      },
      {
        entityLabel: `dokumen Stage ${stage} order ${orderNo}`,
        actionLabel: `menyimpan dokumen Stage ${stage}`,
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
    setIsSubmittingDocsSave(false);
  };

  // Explicit Document Approval Handlers
  const handleApproveStage5Documents = async () => {
    if (!selectedOrder || isSubmittingApproval) return;
    const orderNo = selectedOrder.orderNo;
    const actionKey = `m5-approve-docs:${orderNo}`;

    setIsSubmittingApproval(true);
    await actionFeedback.runAction(
      actionKey,
      async () => {
        const allDocNames = [
          ...resolvedOldDocuments.filter((d) => d.isAvailable).map((d) => d.name || d.label),
          ...resolvedNewDocuments.map((d) => d.name),
        ];
        const existingStage5Notes = selectedOrder.documentApproval?.stage5Notes || undefined;
        const ok = await approveDocumentsAsync(
          orderNo,
          5,
          { name: userName || "Admin Loket", role: userRole || "admin" },
          existingStage5Notes,
          allDocNames
        );
        if (!ok) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal menyetujui dokumen Stage 5.");
        }
        const nowIso = new Date().toISOString();
        setIsStage5DocApproved(true);
        setDocApprovalDetails(prev => ({
          ...prev,
          stage5VerifiedBy: userName || "Admin Loket",
          stage5VerifiedAt: nowIso,
          stage5Notes: existingStage5Notes || prev.stage5Notes || "",
        }));
        setSelectedOrder((prev: any) =>
          prev && prev.orderNo === orderNo
            ? {
                ...prev,
                documentsVerified: true,
                documentApproval: {
                  ...(prev.documentApproval || {}),
                  stage5Verified: true,
                  stage5VerifiedBy: userName || "Admin Loket",
                  stage5VerifiedAt: nowIso,
                  ...(existingStage5Notes ? { stage5Notes: existingStage5Notes } : {}),
                },
              }
            : prev
        );
        actionFeedback.clearError(`m5-advance:${orderNo}`);
        toast.success("Dokumen berhasil disetujui untuk Stage 5.");
      },
      {
        entityLabel: `dokumen Stage 5 order ${orderNo}`,
        actionLabel: "menyetujui dokumen Stage 5",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
    setIsSubmittingApproval(false);
  };

  const handleApproveStage6Documents = async () => {
    if (!selectedOrder || isSubmittingApproval) return;
    const orderNo = selectedOrder.orderNo;
    const actionKey = `m6-approve-docs:${orderNo}`;
    if (!canManage(6)) {
      const msg = "Akses Ditolak: Stage 6 (Supervisi) bersifat eksklusif untuk SVP.";
      actionFeedback.setError(actionKey, { statusCode: 403, code: "FORBIDDEN", message: msg });
      toast.error(msg);
      return;
    }

    setIsSubmittingApproval(true);
    await actionFeedback.runAction(
      actionKey,
      async () => {
        const allDocNames = [
          ...resolvedOldDocuments.filter((d) => d.isAvailable).map((d) => d.name || d.label),
          ...resolvedNewDocuments.map((d) => d.name),
        ];
        const existingStage6Notes = selectedOrder.documentApproval?.stage6Notes || undefined;
        const ok = await approveDocumentsAsync(
          orderNo,
          6,
          { name: userName || "Supervisor", role: userRole || "administrator" },
          existingStage6Notes,
          allDocNames
        );
        if (!ok) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal menyetujui dokumen Supervisor.");
        }
        const nowIso = new Date().toISOString();
        setIsStage6DocApproved(true);
        setDocApprovalDetails(prev => ({
          ...prev,
          stage6ApprovedBy: userName || "Supervisor",
          stage6ApprovedAt: nowIso,
          stage6Notes: existingStage6Notes || prev.stage6Notes || "",
        }));
        const latestOrderAfterApprove = orderStore.getOrderByNo(orderNo);
        setSelectedOrder((prev: any) =>
          prev && prev.orderNo === orderNo
            ? {
                ...prev,
                ...(latestOrderAfterApprove || {}),
                approvedBySpv: true,
                spvName: userName || "Supervisor",
                documentApproval: {
                  ...(prev.documentApproval || {}),
                  stage6Approved: true,
                  stage6ApprovedBy: userName || "Supervisor",
                  stage6ApprovedAt: nowIso,
                  ...(existingStage6Notes ? { stage6Notes: existingStage6Notes } : {}),
                },
              }
            : prev
        );
        actionFeedback.clearError(`m6-advance:${orderNo}`);
        toast.success("Dokumen berhasil disetujui oleh Supervisor (Stage 6). Klik 'Lanjut Proses' untuk memindahkan ke Pengantaran.");
      },
      {
        entityLabel: `supervisi dokumen order ${orderNo}`,
        actionLabel: "menyetujui dokumen Stage 6",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
    setIsSubmittingApproval(false);
  };

  // Shared Stage 5/6 Cost Reconciliation Computation Helper
  const buildStage5ReconciliationPayload = () => {
    if (!selectedOrder) return null;
    const orderNo = selectedOrder.orderNo;
    const { keluarItems, masukItems } = getOrderMutasiBaseMaps(selectedOrder);
    const exceededItems: string[] = [];

    keluarItems.forEach((item) => {
      const val = parseFloat(finalCostData[item.key] || "0") || 0;
      if (val > item.basePrice && item.basePrice > 0) {
        exceededItems.push(`Mutasi Keluar - ${item.name}: Rp ${val.toLocaleString("id-ID")} (Harga Dasar: Rp ${item.basePrice.toLocaleString("id-ID")})`);
      }
    });
    masukItems.forEach((item) => {
      const val = parseFloat(finalCostData[item.key] || "0") || 0;
      if (val > item.basePrice && item.basePrice > 0) {
        exceededItems.push(`Mutasi Masuk - ${item.name}: Rp ${val.toLocaleString("id-ID")} (Harga Dasar: Rp ${item.basePrice.toLocaleString("id-ID")})`);
      }
    });

    const parsedData: any = {};
    Object.keys(finalCostData).forEach((k) => {
      if (k.startsWith("keterangan")) {
        parsedData[k] = finalCostData[k];
      } else {
        parsedData[k] = parseFloat(finalCostData[k] || "0") || 0;
      }
    });

    const { mutasiKeluarTotal, mutasiMasukTotal } = calculateMutasiGroupTotals();
    parsedData.finalMutasiKeluar = mutasiKeluarTotal;
    parsedData.finalMutasiMasuk = mutasiMasukTotal;

    const totalFinal = calculateTotalFinal();
    const jasaItem = editableBreakdown.find(
      (item) =>
        item.category === "Jasa" ||
        item.itemId === "biaya-jasa" ||
        item.itemId === "tarif-jasa" ||
        item.itemId === "jasa-layanan" ||
        item.itemId === "fee-jasa" ||
        item.itemId === "jasa" ||
        /^(biaya|tarif)\s*jasa(\s|$)/i.test((item.name || "").trim())
    );
    const isJasaIncluded = jasaItem ? jasaItem.includesInTotal !== false && jasaItem.isActive !== false : true;
    const rawJasaCost = jasaItem
      ? (jasaItem.actualCost !== undefined ? Number(jasaItem.actualCost) : Number(jasaItem.amount || 0))
      : (parseFloat(finalCostData.finalBiayaJasa || "0") || selectedOrder.biayaJasa || selectedOrder.costSnapshot?.biayaJasa || 0);
    const finalBiayaJasa = isJasaIncluded ? rawJasaCost : 0;
    const courierItem = editableBreakdown.find(
      (item) =>
        isCourierBreakdownItem(item) ||
        (item.name || "").toLowerCase().includes("antar jemput")
    );
    const isCourierIncluded = courierItem ? courierItem.includesInTotal !== false && courierItem.isActive !== false : true;
    const rawCourierCost = courierItem
      ? (courierItem.actualCost !== undefined && courierItem.actualCost !== null
          ? Number(courierItem.actualCost)
          : Number(courierItem.amount || 0))
      : (parseFloat(finalCostData.finalBiayaAntarJemput || "0") || Number(selectedOrder.biayaAntarJemput || 0));
    const finalCourierInTotal = isCourierIncluded ? rawCourierCost : 0;
    const finalBiayaLainnya = parseFloat(finalCostData.finalBiayaLainnya || "0") || 0;
    const totalBiayaSamsat = Math.max(0, totalFinal - finalBiayaJasa - finalCourierInTotal - finalBiayaLainnya);

    const scalarTaxes = resolveStage5ScalarTaxLookup(editableBreakdown);
    if (scalarTaxes.finalPkb !== undefined) parsedData.finalPkb = scalarTaxes.finalPkb;
    if (scalarTaxes.finalSwdkllj !== undefined) parsedData.finalSwdkllj = scalarTaxes.finalSwdkllj;
    if (scalarTaxes.finalDendaSwdkllj !== undefined) parsedData.finalDendaSwdkllj = scalarTaxes.finalDendaSwdkllj;
    if (scalarTaxes.finalOpsenPkb !== undefined) parsedData.finalOpsenPkb = scalarTaxes.finalOpsenPkb;
    if (scalarTaxes.finalBbnkb !== undefined) parsedData.finalBbnkb = scalarTaxes.finalBbnkb;
    if (scalarTaxes.finalOpsenBbnkb !== undefined) parsedData.finalOpsenBbnkb = scalarTaxes.finalOpsenBbnkb;
    if (scalarTaxes.finalPenerbitanStnk !== undefined) parsedData.finalPenerbitanStnk = scalarTaxes.finalPenerbitanStnk;
    if (scalarTaxes.finalPenerbitanTnkb !== undefined) parsedData.finalPenerbitanTnkb = scalarTaxes.finalPenerbitanTnkb;
    parsedData.finalBiayaJasa = finalBiayaJasa;
    parsedData.finalBiayaAntarJemput = finalCourierInTotal;

    const paid = selectedOrder.payment?.dibayar || 0;
    const difference = totalFinal - paid;
    let settlementCondition: "BALANCED" | "UNDERPAID" | "OVERPAID" = "BALANCED";
    let refundStatus: "NONE" | "PENDING" = "NONE";
    let newKurang = 0;
    let newOverpayment = 0;
    let newStatus: "Lunas" | "Belum Bayar" | "Kurang Bayar" = "Lunas";

    if (difference === 0) {
      settlementCondition = "BALANCED";
      refundStatus = "NONE";
      newStatus = "Lunas";
    } else if (difference > 0) {
      settlementCondition = "UNDERPAID";
      refundStatus = "NONE";
      newKurang = difference;
      newStatus = paid > 0 ? "Kurang Bayar" : "Belum Bayar";
    } else {
      settlementCondition = "OVERPAID";
      refundStatus = "PENDING";
      newOverpayment = Math.abs(difference);
      newStatus = "Lunas";
    }

    const updatedPayment = {
      ...(selectedOrder.payment || {}),
      totalBiaya: totalFinal,
      kurang: newKurang,
      overpayment: newOverpayment,
      settlementCondition,
      refundStatus,
      statusPembayaran: newStatus,
    };

    const newDocNames = uploadedNewDocs.map((d) => d.name);
    const combinedRekapDocs = [
      ...(selectedOrder.rekapDocuments || []),
      ...uploadedNewDocs
        .filter((d) => !(selectedOrder.rekapDocuments || []).some((rd: any) => rd.fileUrl === d.fileUrl || rd.label === d.name))
        .map((d) => ({
          id: d.id,
          orderId: orderNo,
          phase: "AFTER" as const,
          documentType: (d.name.toLowerCase().includes("stnk") ? "STNK" : d.name.toLowerCase().includes("bpkb") ? "BPKB" : "SKKP") as any,
          label: d.name,
          fileType: (d.fileType === "pdf" ? "PDF" : "IMAGE") as any,
          fileUrl: d.fileUrl,
          uploadedAt: d.uploadedAt,
          uploadedBy: d.uploadedBy || userName,
        })),
    ];

    const itemReconciliations: Array<{
      itemKey: string;
      itemName: string;
      itemCategory: string;
      samsatBasePrice: number | null;
      serviceFeePrice: number | null;
      previousPrice: number | null;
      proposedPrice: number;
    }> = [];

    const snapBreakdownList: any[] =
      selectedOrder.costSnapshot?.breakdown || selectedOrder.costBreakdown || [];
    const findSnapAmount = (pId: string, itemName: string): number | null => {
      const m = snapBreakdownList.find(
        (b: any) =>
          (pId && (b.itemId === pId || b.id === pId)) ||
          normalizeCostItemKey(b.name || "") === normalizeCostItemKey(itemName)
      );
      if (!m) return null;
      const v = Number(m.amount ?? m.nominal ?? m.basePrice);
      return Number.isFinite(v) ? v : null;
    };

    keluarItems.forEach((item) => {
      const val = parseFloat(finalCostData[item.key] || "0") || 0;
      const existingRevs = findRevisionsForCostItem(
        selectedOrder.costChangeRevisions,
        [item.key, item.pricingId, item.name],
        item.name
      );
      const lastProposed = existingRevs.length > 0 ? existingRevs[existingRevs.length - 1].proposedPrice : null;
      const prevOrderVal =
        selectedOrder[item.key] !== undefined && selectedOrder[item.key] !== null
          ? Number(selectedOrder[item.key])
          : null;
      const snapAmt = findSnapAmount(item.pricingId, item.name);
      const wasPreviouslyPositive =
        (lastProposed !== null && lastProposed > 0) ||
        (prevOrderVal !== null && prevOrderVal > 0) ||
        (snapAmt !== null && snapAmt > 0);
      const prevPrice = lastProposed ?? prevOrderVal ?? snapAmt ?? 0;
      if (val === prevPrice) return;
      if (val === 0 && !wasPreviouslyPositive) return;
      itemReconciliations.push({
        itemKey: normalizeCostItemKey(item.key),
        itemName: item.name,
        itemCategory: "Mutasi Keluar",
        samsatBasePrice: item.basePrice > 0 ? item.basePrice : null,
        serviceFeePrice: snapAmt ?? (item.basePrice > 0 ? item.basePrice : null),
        previousPrice: prevPrice,
        proposedPrice: val,
      });
    });

    masukItems.forEach((item) => {
      const val = parseFloat(finalCostData[item.key] || "0") || 0;
      const existingRevs = findRevisionsForCostItem(
        selectedOrder.costChangeRevisions,
        [item.key, item.pricingId, item.name],
        item.name
      );
      const lastProposed = existingRevs.length > 0 ? existingRevs[existingRevs.length - 1].proposedPrice : null;
      const prevOrderVal =
        selectedOrder[item.key] !== undefined && selectedOrder[item.key] !== null
          ? Number(selectedOrder[item.key])
          : null;
      const snapAmt = findSnapAmount(item.pricingId, item.name);
      const wasPreviouslyPositive =
        (lastProposed !== null && lastProposed > 0) ||
        (prevOrderVal !== null && prevOrderVal > 0) ||
        (snapAmt !== null && snapAmt > 0);
      const prevPrice = lastProposed ?? prevOrderVal ?? snapAmt ?? 0;
      if (val === prevPrice) return;
      if (val === 0 && !wasPreviouslyPositive) return;
      itemReconciliations.push({
        itemKey: normalizeCostItemKey(item.key),
        itemName: item.name,
        itemCategory: "Mutasi Masuk",
        samsatBasePrice: item.basePrice > 0 ? item.basePrice : null,
        serviceFeePrice: snapAmt ?? (item.basePrice > 0 ? item.basePrice : null),
        previousPrice: prevPrice,
        proposedPrice: val,
      });
    });

    customCostItems.forEach((cItem) => {
      const existingRevs = findRevisionsForCostItem(
        selectedOrder.costChangeRevisions,
        [cItem.id, cItem.name],
        cItem.name
      );
      const lastProposed = existingRevs.length > 0 ? existingRevs[existingRevs.length - 1].proposedPrice : null;
      const nextActual = Number(cItem.actualCost || 0);
      const prevCustom = lastProposed ?? cItem.basePrice ?? nextActual;
      if (nextActual === prevCustom) return;
      itemReconciliations.push({
        itemKey: normalizeCostItemKey(cItem.id || cItem.name),
        itemName: cItem.name,
        itemCategory: cItem.category || "Biaya Tambahan",
        samsatBasePrice: cItem.basePrice ?? null,
        serviceFeePrice: cItem.basePrice ?? null,
        previousPrice: prevCustom,
        proposedPrice: nextActual,
      });
    });

    itemReconciliations.push(
      ...buildStage5BreakdownReconciliations({
        selectedOrder,
        editableBreakdown,
      })
    );

    const payload: Partial<OperationalOrder> = {
      ...parsedData,
      totalEstimasi: totalFinal,
      finalCost: totalFinal,
      settlementCondition,
      refundStatus,
      payment: updatedPayment,
      exceededItems: exceededItems.length > 0 ? exceededItems : null,
      updatedDocuments: newDocNames.length > 0 ? newDocNames : (newSamsatDocs.length > 0 ? newSamsatDocs : selectedOrder.updatedDocuments || []),
      rekapDocuments: combinedRekapDocs,
      costBreakdown: mergeStage5CostBreakdown({
        selectedOrder,
        editableBreakdown,
        mutasiMaps: { keluarItems, masukItems, mutasiPricingIdSet: getOrderMutasiBaseMaps(selectedOrder).keluarItems.length || getOrderMutasiBaseMaps(selectedOrder).masukItems.length ? new Set([...keluarItems.map((i) => i.pricingId), ...masukItems.map((i) => i.pricingId)]) : new Set() },
        finalCostData,
      }),
      customCostItems,
      isVerified: true,
    };

    return {
      orderNo,
      payload,
      exceededItems,
      totalFinal,
      totalBiayaSamsat,
      finalBiayaJasa,
      finalCourierInTotal,
      finalBiayaLainnya,
      itemReconciliations,
    };
  };

  // Stage 5: Save Reconciliation ONLY in place (Row 34 — stays on Stage 5)
  const handleSaveReconciliationOnly = async () => {
    if (!selectedOrder || isSubmittingFinalCost) return;
    const orderNo = selectedOrder.orderNo;
    const actionKey = `m5-save:${orderNo}`;
    actionFeedback.clearError(actionKey);

    if (!canManage(5)) {
      const msg = "Akses Ditolak: Anda tidak memiliki izin untuk menyimpan rekonsiliasi biaya Stage 5.";
      actionFeedback.setError(actionKey, { statusCode: 403, code: "FORBIDDEN", message: msg });
      toast.error(msg);
      return;
    }

    const isStage5CostVerified = hasStage5CostVerification(selectedOrder);
    const isStage5Dirty = Boolean(orderNo && stage5DirtyOrders[orderNo]);
    if (
      !canExecuteStage5ReconciliationSave({
        canManageStage5: true,
        isCostVerified: isStage5CostVerified,
        isEditing: isEditingFinalCost,
        isDirty: isStage5Dirty,
        isBusy: isSubmittingDocsSave || isSubmittingApproval || isAdvancing,
      })
    ) {
      return;
    }

    const computed = buildStage5ReconciliationPayload();
    if (!computed) return;
    const { payload, exceededItems, totalFinal, totalBiayaSamsat, finalBiayaJasa, finalCourierInTotal, finalBiayaLainnya, itemReconciliations } = computed;

    if (exceededItems.length > 0) {
      toast.warning(`${exceededItems.length} item mutasi melebihi harga dasar.`);
    }

    setIsSubmittingFinalCost(true);
    await actionFeedback.runAction(
      actionKey,
      async () => {
        const updatedOrder = await verifyOrderCostAsync(orderNo, {
          ...(payload as any),
          finalBiayaSamsat: totalBiayaSamsat,
          finalTotalBiaya: totalFinal,
          finalBiayaJasa,
          finalBiayaAntarJemput: finalCourierInTotal,
          finalBiayaLainnya,
          itemReconciliations,
        });

        orderStore.syncFinalCostToFinance(
          orderNo,
          totalFinal,
          totalBiayaSamsat,
          undefined,
          customCostItems,
          undefined,
          finalBiayaLainnya
        );

        setStage5DirtyOrders((prev) => ({ ...prev, [orderNo]: false }));
        setIsEditingFinalCost(false);
        setSelectedOrder((prev: any) =>
          prev && prev.orderNo === orderNo
            ? {
                ...prev,
                ...updatedOrder,
                stage5CostVerified: true,
                costCompletenessStatus: "VERIFIED",
              }
            : prev
        );
        if (isStage5DocApproved) {
          setIsFinalCostDialogOpen(false);
          setSelectedOrder(null);
          toast.success(`Rekonsiliasi biaya order ${orderNo} disimpan! Klik 'Lanjut Proses' untuk mengajukan ke Supervisi SPV.`);
        } else {
          toast.success(`Rekonsiliasi biaya order ${orderNo} berhasil disimpan (status persetujuan dokumen tetap terpisah).`);
        }
      },
      {
        entityLabel: `rekonsiliasi order ${orderNo}`,
        actionLabel: "menyimpan rekonsiliasi biaya Stage 5",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
    setIsSubmittingFinalCost(false);
  };

  // Stage 5 -> Stage 6 Table Button ("Lanjut Proses" beside "Verifikasi Ulang")
  const handleAdvanceFromVerifikasiUlang = (order: any) => {
    const orderNo = order.orderNo;
    const actionKey = `row-stage5-advance:${orderNo}`;
    actionFeedback.clearError(actionKey);

    if (!canManage(5)) {
      const msg = "Akses Ditolak: Anda tidak memiliki izin untuk memajukan order dari Stage 5.";
      actionFeedback.setError(actionKey, { statusCode: 403, code: "FORBIDDEN", message: msg });
      toast.error(msg);
      return;
    }

    const isVerifiedClean = hasStage5CostVerification(order) && !stage5DirtyOrders[orderNo];
    if (!isVerifiedClean) {
      const msg = "Simpan rekonsiliasi biaya terlebih dahulu sebelum melanjutkan ke Supervisi SPV.";
      actionFeedback.setError(actionKey, { statusCode: 422, code: "BUSINESS_RULE_VIOLATION", message: msg });
      toast.error(msg);
      return;
    }

    const isDocsApproved = Boolean(order.documentApproval?.stage5Verified);
    if (!isDocsApproved) {
      const msg = "Dokumen fisik & hasil Samsat wajib disetujui pada menu Verifikasi Ulang sebelum lanjut ke Supervisi.";
      actionFeedback.setError(actionKey, { statusCode: 422, code: "BUSINESS_RULE_VIOLATION", message: msg });
      toast.error(msg);
      return;
    }

    confirmAndAdvance(
      orderNo,
      "Stage 6 — Supervisi & Review SPV",
      `Apakah Anda yakin rincian biaya final dan dokumen order ${orderNo} sudah sesuai dan siap diajukan ke Stage 6 — Supervisi SPV?`,
      async () => {
        const updated = await advanceOrderAsync(orderNo, "Supervisi", {});
        if (!updated) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal memajukan order ke Supervisi.");
        }
        setCurrentTab("Supervisi");
        toast.success(`Order ${orderNo} resmi diajukan ke Stage 6 — Supervisi SPV!`);
      }
    );
  };

  // Stage 6 -> Stage 7 Table Button ("Lanjut Proses" beside "Supervisi")
  const handleAdvanceFromSupervisi = (order: any) => {
    const orderNo = order.orderNo;
    const actionKey = `row-stage6-advance:${orderNo}`;
    actionFeedback.clearError(actionKey);

    if (!canManage(6)) {
      const msg = "Akses Ditolak: Stage 6 (Supervisi) bersifat eksklusif untuk SVP.";
      actionFeedback.setError(actionKey, { statusCode: 403, code: "FORBIDDEN", message: msg });
      toast.error(msg);
      return;
    }

    const isStage6Approved = Boolean(order.documentApproval?.stage6Approved || order.approvedBySpv);
    if (!isStage6Approved) {
      const msg = "Dokumen harus disetujui Supervisor pada menu Supervisi terlebih dahulu sebelum lanjut ke Pengantaran.";
      actionFeedback.setError(actionKey, { statusCode: 422, code: "BUSINESS_RULE_VIOLATION", message: msg });
      toast.error(msg);
      return;
    }

    confirmAndAdvance(
      orderNo,
      "Stage 7 — Pengantaran Dokumen",
      `Apakah Anda yakin menyetujui kelanjutan order ${orderNo} ke Stage 7 — Pengantaran Dokumen?`,
      async () => {
        const updated = await advanceOrderAsync(orderNo, "Pengantaran", {});
        if (!updated) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal memajukan order ke Pengantaran.");
        }
        setCurrentTab("Pengantaran");
        toast.success(`Supervisi selesai! Order ${orderNo} dipindahkan ke Stage 7 — Pengantaran.`);
      }
    );
  };

  // Stage 7: Save delivery schedule in place (Stage 7)
  const handleSaveDelivery = async () => {
    if (!selectedOrder) return;
    const orderNo = selectedOrder.orderNo;
    const actionKey = `m7-save-schedule:${orderNo}`;
    actionFeedback.clearError(`m7-handover-save:${orderNo}`);

    if (!deliveryData.tanggalPengantaran) {
      const msg = "Harap tentukan tanggal pengantaran dokumen!";
      actionFeedback.setError(actionKey, {
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: msg,
        field: "tanggalPengantaran",
      });
      toast.error(msg);
      return;
    }
    const selectedMessengerIdOrToken = deliveryData.messenger;
    if (!selectedMessengerIdOrToken) {
      const msg = messengerAmbiguityNotice.stage7 || "Harap pilih messenger pengantar dokumen!";
      actionFeedback.setError(actionKey, {
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: msg,
        field: "messenger",
      });
      toast.error(msg);
      return;
    }
    const selectedMessengerObj = resolveMessengerBySelectionValue(
      activeMessengers,
      selectedMessengerIdOrToken
    );
    if (!selectedMessengerObj) {
      const msg = "Messenger pengantar yang dipilih tidak valid atau tidak aktif!";
      actionFeedback.setError(actionKey, {
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: msg,
        field: "messenger",
      });
      toast.error(msg);
      return;
    }

    await actionFeedback.runAction(
      actionKey,
      async () => {
        const finalMessengerName = selectedMessengerObj.nama;
        const ok = await updateOrderAsync(orderNo, {
          tanggalPengantaran: deliveryData.tanggalPengantaran,
          messengerPengantar: finalMessengerName,
          deliveryMessengerId: selectedMessengerObj.id,
          metodePengantaran: "Diantar Kurir",
          isDeliveryScheduled: true,
          deliveryStatus: "Terjadwal Antar",
        });
        if (!ok) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal menyimpan jadwal pengantaran ke server.");
        }
        setIsDeliveryWorkspaceOpen(false);
        toast.success(`Jadwal pengantaran untuk ${orderNo} berhasil disimpan (${finalMessengerName})!`);
        setSelectedOrder(null);
      },
      {
        entityLabel: `jadwal pengantaran ${orderNo}`,
        actionLabel: "menyimpan jadwal pengantaran",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
  };

  // Stage 7: Save direct handover in office/counter (save-only in Stage 7; Stage 8 advance remains manual via table action)
  const handleSaveDirectHandover = async () => {
    if (!selectedOrder) return;
    const orderNo = selectedOrder.orderNo;
    const actionKey = `m7-handover-save:${orderNo}`;
    actionFeedback.clearError(`m7-save-schedule:${orderNo}`);
    actionFeedback.clearError(actionKey);

    if (!canManage(7)) {
      const msg = "Akses Ditolak: Anda tidak memiliki izin untuk menyimpan serah terima dokumen Stage 7.";
      actionFeedback.setError(actionKey, { statusCode: 403, code: "FORBIDDEN", message: msg });
      toast.error(msg);
      return;
    }

    const resolvedRecipient =
      directHandoverData.recipientName.trim() || selectedOrder.customer || "Pelanggan";
    const resolvedRelationship = directHandoverData.relationship || "Pemilik Langsung";

    await actionFeedback.runAction(
      actionKey,
      async () => {
        if (selectedOrder.deliveryStatus !== "Dokumen Diserahkan" && !selectedOrder.isReceived) {
          const completed = await completeDeliveryDirectAsync(orderNo, {
            receiverName: resolvedRecipient,
            relationship: resolvedRelationship,
          });
          if (!completed) {
            throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal mencatat serah terima dokumen.");
          }
        }
        setIsDeliveryWorkspaceOpen(false);
        toast.success(
          `Serah terima dokumen order ${orderNo} (${resolvedRecipient}) tersimpan di Stage 7. Klik 'Selesaikan Order' pada tabel untuk lanjut ke Stage 8.`
        );
        setSelectedOrder(null);
      },
      {
        entityLabel: `serah terima dokumen ${orderNo}`,
        actionLabel: "menyimpan data serah terima Stage 7",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
  };

  // Stage 8 -> Riwayat Order (Final Archiving)
  const handleArchiveOrder = () => {
    if (!selectedOrder) return;
    const orderNo = selectedOrder.orderNo;
    actionFeedback.clearError(`m8-archive:${orderNo}`);
    confirmAndAdvance(
      orderNo,
      "Arsip Riwayat Operasional & Rekap Order",
      "Apakah Anda yakin ingin menyelesaikan proses dan mengarsipkan order ini ke Riwayat Order?",
      async () => {
        const ok = await archiveOrderAsync(orderNo);
        if (!ok) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", `Gagal mengarsipkan order ${orderNo}.`);
        }

        setIsArchiveDialogOpen(false);
        toast.success(`Order ${orderNo} berhasil diselesaikan dan diarsipkan ke Riwayat Order!`);
        setSelectedOrder(null);
      }
    );
  };

  // Open Handlers with full data hydration
  const openVerifyWorkspace = (order: any) => {
    actionFeedback.clearByPrefix("m1-");
    actionFeedback.clearByPrefix("confirm-payment:");
    setSelectedOrder(order);
    const initialAmount = order?.payment?.nominalPembayaranAwalTerkonfirmasi !== undefined
      ? order.payment.nominalPembayaranAwalTerkonfirmasi
      : (order?.payment?.nominalDibayarAwal !== undefined
          ? order.payment.nominalDibayarAwal
          : (order?.payment?.dibayar || 0));
    setEditPaymentAmount(initialAmount > 0 ? String(initialAmount) : (order?.payment?.totalBiaya ? String(order.payment.totalBiaya) : "0"));
    setEditPaymentNote("");
    setIsEditingPayment(!order?.payment?.isPaymentVerified);
    setIsVerifyWorkspaceOpen(true);
  };

  const openScheduleWorkspace = (order: any) => {
    actionFeedback.clearByPrefix("m2-");
    setSelectedOrder(order);
    const resolution = resolveMessengerSelectionFromOrder(activeMessengers, {
      id: order.assignedMessengerId,
      name: order.assignedMessengerName || order.messenger,
      fallbackFirstActive: false,
    });
    setMessengerAmbiguityNotice((prev) => ({
      ...prev,
      stage2: formatAmbiguousLegacyMessengerMessage(resolution),
    }));
    setScheduleData({
      tanggalJemput: normalizeOrderCalendarDate(order.tanggalJemput) || getWibTodayString(),
      messenger: resolution.selectedId,
    });
    setIsScheduleWorkspaceOpen(true);
  };

  const openDocVerificationWorkspace = (order: any) => {
    actionFeedback.clearByPrefix("m3-");
    setSelectedOrder(order);
    const resolvedSlots = resolveOrderOldDocuments(
      enrichOrderWithDynamicRequirements(order),
      [],
      { includeExtraLainnyaSlot: true }
    );
    const initialDocState: Record<string, any> = { ...(order.clientDocuments || {}) };
    resolvedSlots.forEach((slot) => {
      initialDocState[slot.key] = {
        name: slot.name || "",
        status: slot.isAvailable ? slot.status : "Belum Diunggah",
        fileUrl: slot.fileUrl,
        documentId: slot.documentId,
        fileType: slot.fileType,
        fileSize: slot.fileSize,
      };
    });
    setDocState(initialDocState);
    setDocNotes(order.documentNotes || "");
    setIsDocVerificationWorkspaceOpen(true);
  };

  const openSamsatProgressWorkspace = (order: any) => {
    actionFeedback.clearByPrefix("m4-");
    setSelectedOrder(order);
    setIsSamsatProgressDialogOpen(true);
  };

  const openSamsatScheduleModal = (order: any) => {
    actionFeedback.clearByPrefix("m4a-");
    setSelectedOrder(order);

    const defaultDate = normalizeOrderCalendarDate(order.tanggalProsesSamsat) || getWibTodayString();

    const samsatRes = resolveMessengerSelectionFromOrder(activeMessengers, {
      id: order.samsatMessengerId,
      name: order.samsatMessengerNama || order.samsatMessenger,
      fallbackFirstActive: false,
    });

    let defaultMessengerId = samsatRes.selectedId;
    const ambiguityMsg = formatAmbiguousLegacyMessengerMessage(samsatRes);

    if (!ambiguityMsg && !defaultMessengerId && order.metodeLayanan === "Antar Jemput" && (order.assignedMessengerId || order.messenger)) {
      // Kondisi 1: Dokumen dijemput kurir (prioritaskan ID kurir penjemput secara ketat)
      const pickupRes = resolveMessengerSelectionFromOrder(activeMessengers, {
        id: order.assignedMessengerId,
        name: order.assignedMessengerName || order.messenger,
        fallbackFirstActive: false,
      });
      if (pickupRes.selectedId) {
        defaultMessengerId = pickupRes.selectedId;
      }
    }

    // Kondisi 2: Offline / Datang Langsung, atau kurir penjemput tidak aktif
    if (!ambiguityMsg && !defaultMessengerId && activeMessengers.length > 0) {
      const couriersWithLoad = activeMessengers.map((m) => {
        const activeTasks = getMessengerTasksForEmployee(activeOrders, m.id, m.nama);
        return {
          ...m,
          load: activeTasks.length,
        };
      });

      const minLoad = Math.min(...couriersWithLoad.map((c) => c.load));
      const tiedCandidates = couriersWithLoad
        .filter((c) => c.load === minLoad)
        .sort((a, b) => a.id.localeCompare(b.id));

      if (tiedCandidates.length === 1) {
        defaultMessengerId = tiedCandidates[0].id;
      } else {
        // Persistent Deterministic Round-Robin
        const storageKey = "admin_sun89_last_assigned_samsat_courier_id";
        const lastId = localStorage.getItem(storageKey);
        let nextIdx = 0;
        if (lastId) {
          const lastIdx = tiedCandidates.findIndex((c) => c.id === lastId);
          if (lastIdx !== -1) {
            nextIdx = (lastIdx + 1) % tiedCandidates.length;
          }
        }
        const chosen = tiedCandidates[nextIdx];
        localStorage.setItem(storageKey, chosen.id);
        defaultMessengerId = chosen.id;
      }
    }

    setMessengerAmbiguityNotice((prev) => ({
      ...prev,
      stage4a: ambiguityMsg,
    }));
    setSamsatScheduleData({
      tanggalProsesSamsat: defaultDate,
      samsatMessenger: ambiguityMsg ? "" : (defaultMessengerId || activeMessengers[0]?.id || ""),
    });
    setIsSamsatScheduleModalOpen(true);
  };

  const handleSaveSamsatSchedule = async () => {
    if (!selectedOrder) return;
    const orderNo = selectedOrder.orderNo;
    const actionKey = `m4a-save:${orderNo}`;
    actionFeedback.clearError(actionKey);

    const dateValidation = validateSamsatScheduleDates({
      tanggalProsesSamsat: samsatScheduleData.tanggalProsesSamsat,
      tanggalMasukBerkas: selectedOrder.tanggalMasukBerkas,
      today: getWibTodayString(),
    });
    if (!dateValidation.valid) {
      actionFeedback.setError(actionKey, {
        statusCode: 422,
        code: "VALIDATION_ERROR",
        message: dateValidation.message,
        ...(dateValidation.field ? { field: dateValidation.field } : {}),
      });
      toast.error(dateValidation.message);
      return;
    }

    if (!samsatScheduleData.samsatMessenger) {
      const msg = "Harap pilih messenger yang bertanggung jawab!";
      actionFeedback.setError(actionKey, { statusCode: 422, code: "VALIDATION_ERROR", message: msg, field: "samsatMessenger" });
      toast.error(msg);
      return;
    }
    const selectedMessengerObj = resolveMessengerBySelectionValue(
      activeMessengers,
      samsatScheduleData.samsatMessenger
    );
    if (!selectedMessengerObj) {
      const msg = "Messenger Samsat yang dipilih tidak valid atau tidak aktif!";
      actionFeedback.setError(actionKey, { statusCode: 422, code: "VALIDATION_ERROR", message: msg, field: "samsatMessenger" });
      toast.error(msg);
      return;
    }

    await actionFeedback.runAction(
      actionKey,
      async () => {
        const messengerNama = selectedMessengerObj.nama;
        const messengerId = selectedMessengerObj.id;
        const ok = await updateOrderAsync(orderNo, {
          tanggalProsesSamsat: dateValidation.normalizedProsesDate,
          samsatMessengerId: messengerId,
          samsatMessengerNama: messengerNama,
          samsatMessenger: messengerNama,
          samsatStatus: "Terjadwal Samsat",
          isSamsatScheduled: true,
        });
        if (!ok) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal menyimpan jadwal proses Samsat ke server.");
        }
        setIsSamsatScheduleModalOpen(false);
        toast.success(`Jadwal proses Samsat untuk ${orderNo} berhasil disimpan (${messengerNama})!`);
        setSelectedOrder(null);
      },
      {
        entityLabel: `jadwal Samsat ${orderNo}`,
        actionLabel: "menyimpan jadwal proses Samsat",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
  };

  const openSamsatPickupModal = (order: any) => {
    actionFeedback.clearByPrefix("m4b-");
    setSelectedOrder(order);
    const pickupRes = resolveMessengerSelectionFromOrder(activeMessengers, {
      id: order.samsatPickupMessengerId,
      name: order.samsatPickupMessengerNama || order.samsatPickupMessenger,
      fallbackFirstActive: false,
    });
    let selectedPickupId = pickupRes.selectedId;
    const ambiguityMsg = formatAmbiguousLegacyMessengerMessage(pickupRes);

    if (!ambiguityMsg && !selectedPickupId) {
      const samsatFallback = resolveMessengerSelectionFromOrder(activeMessengers, {
        id: order.samsatMessengerId,
        name: order.samsatMessengerNama || order.samsatMessenger,
        fallbackFirstActive: false,
      });
      if (samsatFallback.selectedId) {
        selectedPickupId = samsatFallback.selectedId;
      } else if (!samsatFallback.isAmbiguousLegacyName) {
        const stage2Fallback = resolveMessengerSelectionFromOrder(activeMessengers, {
          id: order.assignedMessengerId,
          name: order.assignedMessengerName || order.messenger,
          fallbackFirstActive: true,
        });
        selectedPickupId = stage2Fallback.selectedId;
      }
    }

    setMessengerAmbiguityNotice((prev) => ({
      ...prev,
      stage4b: ambiguityMsg,
    }));
    setSamsatPickupData({
      samsatPickupDate: order.samsatPickupDate || getWibTodayString(),
      samsatPickupMessenger: ambiguityMsg ? "" : selectedPickupId,
      samsatPickupNotes: order.samsatPickupNotes || "Ambil notice pajak dan STNK baru dari Samsat, serahkan ke kantor.",
    });
    setIsSamsatPickupModalOpen(true);
  };

  const handleSaveSamsatPickupAssignment = async () => {
    if (!selectedOrder) return;
    const orderNo = selectedOrder.orderNo;
    const actionKey = `m4b-save:${orderNo}`;
    actionFeedback.clearError(actionKey);

    if (!samsatPickupData.samsatPickupDate) {
      const msg = "Harap tentukan tanggal penjemputan dokumen hasil Samsat!";
      actionFeedback.setError(actionKey, { statusCode: 422, code: "VALIDATION_ERROR", message: msg, field: "samsatPickupDate" });
      toast.error(msg);
      return;
    }
    if (!samsatPickupData.samsatPickupMessenger) {
      const msg = "Harap pilih messenger penjemput hasil Samsat!";
      actionFeedback.setError(actionKey, { statusCode: 422, code: "VALIDATION_ERROR", message: msg, field: "samsatPickupMessenger" });
      toast.error(msg);
      return;
    }
    const selectedMessengerObj = resolveMessengerBySelectionValue(
      activeMessengers,
      samsatPickupData.samsatPickupMessenger
    );
    if (!selectedMessengerObj) {
      const msg = "Messenger penjemput hasil Samsat tidak valid atau tidak aktif!";
      actionFeedback.setError(actionKey, { statusCode: 422, code: "VALIDATION_ERROR", message: msg, field: "samsatPickupMessenger" });
      toast.error(msg);
      return;
    }

    await actionFeedback.runAction(
      actionKey,
      async () => {
        const messengerNama = selectedMessengerObj.nama;
        const messengerId = selectedMessengerObj.id;
        const ok = await updateOrderAsync(orderNo, {
          samsatPickupDate: samsatPickupData.samsatPickupDate,
          samsatPickupMessengerId: messengerId,
          samsatPickupMessengerNama: messengerNama,
          samsatPickupNotes: samsatPickupData.samsatPickupNotes,
          samsatPickupStatus: "Terjadwal Jemput Samsat",
        });
        if (!ok) {
          throw new ActionApiError(500, "INTERNAL_SERVER_ERROR", "Gagal menyimpan penugasan jemput hasil Samsat ke server.");
        }
        setIsSamsatPickupModalOpen(false);
        toast.success(`Penugasan jemput hasil Samsat ${orderNo} berhasil disimpan (${messengerNama})!`);
        setSelectedOrder(null);
      },
      {
        entityLabel: `penugasan jemput hasil ${orderNo}`,
        actionLabel: "menyimpan penugasan jemput hasil Samsat",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
  };

  const handleRecoverSamsatPickupKendala = async (order: any) => {
    const rowKey = `row-stage4-recover:${order.orderNo}`;
    await actionFeedback.runAction(
      rowKey,
      async () => {
        const resAction = await recoverSamsatPickupKendalaAction(order.orderNo, {
          userId: "usr-admin",
          userName: userName || "Admin Operasional",
          role: (userRole || "administrator") as any,
        });

        if (!resAction.success) {
          if (resAction.errorObj) {
            throw resAction.errorObj;
          }
          throw new ActionApiError(
            resAction.statusCode ?? 500,
            resAction.code || "BUSINESS_RULE_VIOLATION",
            typeof resAction.error === "string" ? resAction.error : "Gagal memulihkan kendala"
          );
        }

        toast.success(`Kendala jemput hasil untuk order ${order.orderNo} berhasil dipulihkan!`);
      },
      {
        entityLabel: `kendala order ${order.orderNo}`,
        actionLabel: "memulihkan kendala penjemputan",
        onError: (classified) => {
          toast.error(classified.message);
        },
      }
    );
  };

  const buildStageMutasiBaseMaps = (order: any): StageMutasiBaseMaps => {
    const { keluarItems, masukItems } = getOrderMutasiBaseMaps(order);
    return {
      keluarItems,
      masukItems,
      mutasiPricingIdSet: new Set<string>([
        ...keluarItems.map((i) => i.pricingId),
        ...masukItems.map((i) => i.pricingId),
        ...Object.values(MUTASI_KEY_TO_PRICING_ITEM_ID),
      ]),
    };
  };

  const closeFinalCostWorkspace = () => {
    setIsFinalCostDialogOpen(false);
    setIsEditingFinalCost(false);
    if (selectedOrder?.orderNo) {
      const closingOrderNo = selectedOrder.orderNo;
      setStage5DirtyOrders((prev) => (prev[closingOrderNo] ? { ...prev, [closingOrderNo]: false } : prev));
    }
  };

  const openFinalCostWorkspace = (order: any) => {
    actionFeedback.clearByPrefix("m5");
    actionFeedback.clearByPrefix("m6");
    setSelectedOrder(order);
    setIsEditingFinalCost(false); // DEFAULT VIEW-ONLY as required
    if (order?.orderNo) {
      setStage5DirtyOrders((prev) => (prev[order.orderNo] ? { ...prev, [order.orderNo]: false } : prev));
    }
    const isMutasi =
      /mutasi/i.test(String(order.layanan || "")) ||
      Number(order.finalMutasiKeluar || 0) > 0 ||
      Number(order.finalMutasiMasuk || 0) > 0;
    setShowMutasiKeluar(isMutasi);
    setShowMutasiMasuk(isMutasi);

    const hydrated = hydrateStage56CostFields(order, buildStageMutasiBaseMaps(order));
    setFinalCostData(hydrated.populated);
    setCustomCostItems(hydrated.customCostItems);
    setEditableBreakdown(hydrated.editableBreakdown);

    // Initialize ONLY AFTER / Dokumen Baru / Hasil Samsat from order (strictly exclude BEFORE / customer web docs)
    const initialUploaded: VerificationUploadedDoc[] = resolveOrderNewDocuments(order).map((d) => ({
      id: d.id,
      name: d.name,
      fileUrl: d.fileUrl,
      fileType: d.fileType,
      fileSize: d.fileSize,
      uploadedAt: d.uploadedAt,
      uploadedBy: d.uploadedBy,
    }));
    setUploadedNewDocs(initialUploaded);
    setNewSamsatDocs(initialUploaded.map(d => d.name));

    const approval = order.documentApproval;
    const s5Ok = Boolean(approval?.stage5Verified);
    const s6Ok = Boolean(approval?.stage6Approved || order.approvedBySpv);
    setIsStage5DocApproved(s5Ok);
    setIsStage6DocApproved(s6Ok);
    setDocApprovalDetails({
      stage5VerifiedBy: approval?.stage5VerifiedBy,
      stage5VerifiedAt: approval?.stage5VerifiedAt,
      stage5Notes: approval?.stage5Notes || "",
      stage6ApprovedBy: approval?.stage6ApprovedBy || (order.approvedBySpv ? (order.spvName || "Supervisor") : undefined),
      stage6ApprovedAt: approval?.stage6ApprovedAt || (order.approvedBySpv ? order.spvApprovedAt : undefined),
      stage6Notes: approval?.stage6Notes || "",
    });

    setIsFinalCostDialogOpen(true);
  };

  const openDeliveryWorkspace = (order: any) => {
    actionFeedback.clearByPrefix("m7-");
    setSelectedOrder(order);
    const deliveryRes = resolveMessengerSelectionFromOrder(activeMessengers, {
      id: order.deliveryMessengerId,
      name: order.messengerPengantar,
      fallbackFirstActive: !order.messengerPengantar,
    });
    setMessengerAmbiguityNotice((prev) => ({
      ...prev,
      stage7: formatAmbiguousLegacyMessengerMessage(deliveryRes),
    }));
    setDeliveryData({
      tanggalPengantaran: normalizeOrderCalendarDate(order.tanggalPengantaran) || getWibTodayString(),
      messenger: deliveryRes.selectedId,
    });
    setDirectHandoverData({
      recipientName: order.deliveryHandover?.recipientName || order.receiverName || order.customer || "",
      relationship: order.deliveryHandover?.relationship || "Pemilik Langsung",
    });
    setDeliveryMode(order.metodeLayanan === "Datang Langsung" ? "langsung" : "jadwal");
    setIsDeliveryWorkspaceOpen(true);
  };

  const openArchiveWorkspace = (order: any) => {
    actionFeedback.clearByPrefix("m8-");
    setSelectedOrder(order);
    setIsArchiveDialogOpen(true);
  };

  const renderEmptyStage = (stageName: string, colSpan = 7) => (
    <TableRow className="h-full hover:bg-transparent">
      <TableCell colSpan={colSpan} className="text-center p-0 align-middle">
        <EmptyState
          title={`Tidak ada order pada tahap ${stageName}`}
          description="Semua berkas pada tahap ini telah selesai diproses atau belum dialihkan."
        />
      </TableCell>
    </TableRow>
  );

  return (
    <div className="flex-1 flex flex-col min-h-full space-y-4 w-full min-w-0 text-left content-fluid">
      {/* Workflow Stepper Navigation */}
      <Card className="p-3 md:p-5 border border-border/80 bg-card shadow-xs shrink-0">
        {/* Mobile & Tablet (< xl): Stage Selector */}
        <div className="block xl:hidden">
          <Select value={currentTab} onValueChange={setCurrentTab}>
            <SelectTrigger className="bg-input-background border-border h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {trackingSteps.map((step) => {
                const Icon = step.icon;
                const count = activeOrders[step.title as StageName]?.length || 0;
                return (
                  <SelectItem key={step.id} value={step.title}>
                    <div className="flex items-center gap-2">
                      <Icon className="w-4 h-4 text-primary" />
                      <span>{step.id}. {(step as any).displayTitle || step.title}</span>
                      <Badge status={step.id} className="ml-auto font-mono tabular-nums">
                        {count}
                      </Badge>
                    </div>
                  </SelectItem>
                );
              })}
            </SelectContent>
          </Select>
        </div>

        {/* Desktop (>= xl): Interactive Progress Steps */}
        <div className="hidden xl:flex items-center justify-between min-w-0 w-full overflow-x-auto pb-1">
          {trackingSteps.map((step, index) => {
            const Icon = step.icon;
            const currentIndex = trackingSteps.findIndex(s => s.title === currentTab);
            const isActive = currentIndex >= index;
            const isCurrent = currentIndex === index;
            const count = activeOrders[step.title as StageName]?.length || 0;

            return (
              <div key={step.id} className="flex items-center flex-1">
                <div 
                  className="flex flex-col items-center flex-1 cursor-pointer group"
                  onClick={() => setCurrentTab(step.title)}
                >
                  <button
                    type="button"
                    className={cn(
                      "w-10 h-10 rounded-full flex items-center justify-center transition-[transform,color,background-color,box-shadow] duration-150 hover:scale-105 active:scale-95 cursor-pointer relative",
                      isCurrent
                        ? "bg-primary text-primary-foreground shadow-xs ring-4 ring-primary/15"
                        : isActive
                        ? "bg-primary/15 text-primary"
                        : "bg-muted text-muted-foreground hover:bg-muted/80"
                    )}
                    onClick={() => setCurrentTab(step.title)}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                  <p className={cn(
                    "text-[11px] mt-1.5 text-center leading-tight max-w-[90px]",
                    isCurrent
                      ? "text-primary font-semibold"
                      : isActive
                      ? "text-foreground font-medium"
                      : "text-muted-foreground font-normal"
                  )}>
                    {(step as any).displayTitle || step.title}
                  </p>
                  <Badge status={step.id} className="mt-1 text-[10px] px-1.5 py-0 font-mono tabular-nums">
                    {count}
                  </Badge>
                </div>
                {index < trackingSteps.length - 1 && (
                  <div className={cn(
                    "h-0.5 flex-1 mx-1.5 transition-all rounded-full",
                    currentIndex > index ? "bg-primary" : "bg-border/60"
                  )} />
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Main Tabs Container */}
      <Tabs value={currentTab} onValueChange={setCurrentTab} className="flex-1 flex flex-col min-h-0">
        <TabsList className="hidden">
          {trackingSteps.map((step) => (
            <TabsTrigger key={step.id} value={step.title}>
              {step.title}
            </TabsTrigger>
          ))}
        </TabsList>

        {/* ======================================================== */}
        {/* STAGE 1: VERIFIKASI                                      */}
        {/* ======================================================== */}
        <TabsContent value="Verifikasi" className="flex-1 flex flex-col min-h-0 mt-0 data-[state=inactive]:hidden">
          <Card className="p-4 md:p-5 border border-border bg-card flex-1 flex flex-col min-h-0">
            <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-foreground">Stage 1 — Verifikasi Order Baru</h3>
                <p className="text-xs text-muted-foreground">
                  Review informasi order secara komprehensif dan lakukan verifikasi data pemohon
                </p>
              </div>
              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative w-full md:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Cari order..."
                    className="pl-9 h-9 text-xs"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                {searchTerm && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSearchTerm("")}
                    className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
                    title="Reset Pencarian"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    Reset
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden shadow-2xs flex-1 flex flex-col min-h-0">
              <div className="w-full flex-1 flex flex-col min-h-0">
                <Table 
                  containerClassName="overflow-y-auto overflow-x-auto max-h-[calc(100vh-320px)] sm:max-h-[calc(100vh-340px)] min-h-[160px]"
                  className={cn("w-full min-w-[700px]", filteredOrders.length === 0 && "h-full")}
                >
                  <TableHeader className="sticky top-0 z-10 bg-card border-b border-border shadow-2xs">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="bg-card">Nomor Order</TableHead>
                      <TableHead className="bg-card">Nama Customer</TableHead>
                      <TableHead className="bg-card">Nomor Polisi</TableHead>
                      <TableHead className="bg-card">Jenis Pengurusan</TableHead>
                      <TableHead className="bg-card">Wilayah Samsat</TableHead>
                      <TableHead className="bg-card">Status Pengerjaan</TableHead>
                      <TableHead className="text-right bg-card">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredOrders.length > 0 ? (
                      filteredOrders.map((order: any) => (
                        <TableRow key={order.orderNo}>
                          <TableCell className="font-mono text-primary font-medium">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{order.orderNo}</span>
                              {Boolean(order.isCancelled || order.currentStageName === "Dibatalkan" || order.status === "Dibatalkan") && (
                                <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans">
                                  Dibatalkan
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="font-medium text-foreground">{order.customer}</TableCell>
                          <TableCell className="font-mono tabular-nums">{order.nopol}</TableCell>
                          <TableCell>{order.layanan}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {order.wilayahSamsatAsal} {order.wilayahSamsatTujuan ? `→ ${order.wilayahSamsatTujuan}` : ''}
                          </TableCell>
                          <TableCell>
                            {isStage1OrderVerified(order) ? (
                              <Badge status="success">Sudah Diverifikasi</Badge>
                            ) : (
                              <Badge status={order.currentStep}>Menunggu Verifikasi</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {/* TWO EXPLICIT ACTIONS: 1. Verifikasi (modal verify-only), 2. Lanjut (advance once verified) */}
                            {canManage(1) ? (
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant={isStage1OrderVerified(order) ? "outline" : "default"}
                                  className="h-8 gap-1.5"
                                  onClick={() => openVerifyWorkspace(order)}
                                >
                                  <CheckCircle className="w-3.5 h-3.5" />
                                  Verifikasi
                                </Button>
                                <Button
                                  size="sm"
                                  disabled={!isStage1OrderVerified(order) || isAdvancing}
                                  className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                                  onClick={() => handleAdvanceFromVerifikasi(order)}
                                >
                                  Lanjut
                                  <ArrowRight className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1.5 text-muted-foreground hover:text-foreground"
                                onClick={() => openVerifyWorkspace(order)}
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Lihat Detail
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      renderEmptyStage("Verifikasi", 7)
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </Card>
        </TabsContent>

        {/* ======================================================== */}
        {/* STAGE 2: PENJADWALAN                                     */}
        {/* ======================================================== */}
        <TabsContent value="Penjadwalan" className="flex-1 flex flex-col min-h-0 mt-0 data-[state=inactive]:hidden">
          <Card className="p-4 md:p-5 border border-border bg-card flex-1 flex flex-col min-h-0">
            <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-foreground">Stage 2 — Penjadwalan Penjemputan</h3>
                <p className="text-xs text-muted-foreground">
                  Atur tanggal jemput dokumen fisik dan tentukan messenger operasional yang bertugas
                </p>
              </div>
              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative w-full md:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Cari order..."
                    className="pl-9 h-9 text-xs"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                {searchTerm && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSearchTerm("")}
                    className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
                    title="Reset Pencarian"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    Reset
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden shadow-2xs flex-1 flex flex-col min-h-0">
              <div className="w-full flex-1 flex flex-col min-h-0">
                <Table 
                  containerClassName="overflow-y-auto overflow-x-auto max-h-[calc(100vh-320px)] sm:max-h-[calc(100vh-340px)] min-h-[160px]"
                  className={cn("w-full min-w-[750px]", filteredOrders.length === 0 && "h-full")}
                >
                  <TableHeader className="sticky top-0 z-10 bg-card border-b border-border shadow-2xs">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="bg-card">Nomor Order</TableHead>
                      <TableHead className="bg-card">Nama Customer</TableHead>
                      <TableHead className="bg-card">Nomor Polisi</TableHead>
                      <TableHead className="bg-card">Jenis Pengurusan</TableHead>
                      <TableHead className="bg-card">Lokasi Jemput</TableHead>
                      <TableHead className="bg-card">Messenger</TableHead>
                      <TableHead className="bg-card">Jadwal</TableHead>
                      <TableHead className="bg-card">Status Pengerjaan</TableHead>
                      <TableHead className="text-right bg-card">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredOrders.length > 0 ? (
                      filteredOrders.map((order: any) => (
                        <TableRow key={order.orderNo}>
                          <TableCell className="font-mono text-primary font-medium">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{order.orderNo}</span>
                              {Boolean(order.isCancelled || order.currentStageName === "Dibatalkan" || order.status === "Dibatalkan") && (
                                <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans">
                                  Dibatalkan
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="font-medium text-foreground">{order.customer}</TableCell>
                          <TableCell className="font-mono tabular-nums">{order.nopol}</TableCell>
                          <TableCell>{order.layanan}</TableCell>
                          <TableCell className="text-xs text-muted-foreground max-w-[180px] truncate">
                            {order.detailAlamatPengambilan}
                          </TableCell>
                          <TableCell>{order.messenger || "--"}</TableCell>
                          <TableCell className="font-mono text-xs">{order.tanggalJemput || "--"}</TableCell>
                          <TableCell>
                            {order.pickupCompleted || order.messengerTaskStatus === "Dokumen Sudah Tersedia" ? (
                              <Badge status="success">Dokumen Sudah Tersedia</Badge>
                            ) : order.messengerTaskStatus === "Sedang Dijemput" ? (
                              <Badge status="info">Sedang Dijemput</Badge>
                            ) : order.isScheduled ? (
                              <Badge status="info">Terjadwal Jemput</Badge>
                            ) : (
                              <Badge status="warning">Belum Dijadwal</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex flex-col items-end gap-1">
                              {canManage(2) ? (
                                order.pickupCompleted || order.messengerTaskStatus === "Dokumen Sudah Tersedia" ? (
                                  <Button
                                    size="sm"
                                    disabled={actionFeedback.isLoading(`row-stage2-advance:${order.orderNo}`) || isAdvancing}
                                    className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                                    onClick={() => handleAdvanceFromPickup(order)}
                                  >
                                    <ArrowRight className="w-3.5 h-3.5" />
                                    Lanjut ke Verifikasi Dokumen
                                  </Button>
                                ) : (
                                  <Button
                                    size="sm"
                                    variant={order.isScheduled ? "outline" : "default"}
                                    className="h-8 gap-1.5"
                                    onClick={() => openScheduleWorkspace(order)}
                                  >
                                    <Calendar className="w-3.5 h-3.5" />
                                    {order.isScheduled ? "Ubah Jadwal" : "Jadwalkan"}
                                  </Button>
                                )
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 gap-1.5 text-muted-foreground hover:text-foreground"
                                  onClick={() => openScheduleWorkspace(order)}
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Lihat Detail
                                </Button>
                              )}
                              <ActionInlineError
                                compact
                                actionKey={`row-stage2-advance:${order.orderNo}`}
                                error={actionFeedback.getError(`row-stage2-advance:${order.orderNo}`)}
                                onDismiss={() => actionFeedback.clearError(`row-stage2-advance:${order.orderNo}`)}
                                className="max-w-[260px]"
                              />
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      renderEmptyStage("Penjadwalan", 9)
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </Card>
        </TabsContent>

        {/* ======================================================== */}
        {/* STAGE 3: VERIFIKASI DOKUMEN                             */}
        {/* ======================================================== */}
        <TabsContent value="Verifikasi Dokumen" className="flex-1 flex flex-col min-h-0 mt-0 data-[state=inactive]:hidden">
          <Card className="p-4 md:p-5 border border-border bg-card flex-1 flex flex-col min-h-0">
            <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-foreground">Stage 3 — Verifikasi Dokumen Fisik</h3>
                <p className="text-xs text-muted-foreground">
                  Validasi berkas yang telah dijemput (STNK, BPKB, KTP Pemilik, SKKP) sebelum diteruskan ke Samsat
                </p>
              </div>
              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative w-full md:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Cari order..."
                    className="pl-9 h-9 text-xs"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                {searchTerm && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSearchTerm("")}
                    className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
                    title="Reset Pencarian"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    Reset
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden shadow-2xs flex-1 flex flex-col min-h-0">
              <div className="w-full flex-1 flex flex-col min-h-0">
                <Table 
                  containerClassName="overflow-y-auto overflow-x-auto max-h-[calc(100vh-320px)] sm:max-h-[calc(100vh-340px)] min-h-[160px]"
                  className={cn("w-full min-w-[750px]", filteredOrders.length === 0 && "h-full")}
                >
                  <TableHeader className="sticky top-0 z-10 bg-card border-b border-border shadow-2xs">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="bg-card">No Order</TableHead>
                      <TableHead className="bg-card">Nama Customer</TableHead>
                      <TableHead className="bg-card">Nomor Polisi</TableHead>
                      <TableHead className="bg-card">Jenis Pengurusan</TableHead>
                      <TableHead className="bg-card">Messenger</TableHead>
                      <TableHead className="bg-card">Kelengkapan</TableHead>
                      <TableHead className="bg-card">Status</TableHead>
                      <TableHead className="text-right bg-card">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filteredOrders.length > 0 ? (
                      filteredOrders.map((order: any) => (
                        <TableRow key={order.orderNo}>
                          <TableCell className="font-mono text-primary font-medium">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{order.orderNo}</span>
                              {Boolean(order.isCancelled || order.currentStageName === "Dibatalkan" || order.status === "Dibatalkan") && (
                                <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans">
                                  Dibatalkan
                                </Badge>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="font-medium text-foreground">{order.customer}</TableCell>
                          <TableCell className="font-mono tabular-nums">{order.nopol}</TableCell>
                          <TableCell>{order.layanan}</TableCell>
                          <TableCell>{order.messenger}</TableCell>
                          <TableCell className="text-xs">
                            <span className="font-medium text-emerald-600 dark:text-emerald-400">STNK, BPKB, KTP, SKKP</span>
                            {(order.pickupProof?.notes || order.messengerTaskNotes) && (
                              <p className="text-[10px] text-muted-foreground italic truncate max-w-[140px]" title={order.pickupProof?.notes || order.messengerTaskNotes}>
                                "{order.pickupProof?.notes || order.messengerTaskNotes}"
                              </p>
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge status={order.documentsVerified ? "success" : "warning"}>
                              {order.documentsVerified ? "Terverifikasi" : "Perlu Verifikasi"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            {/* ONE PRIMARY ACTION: Verifikasi Dokumen */}
                            {canManage(3) ? (
                              <Button
                                size="sm"
                                className="h-8 gap-1.5"
                                onClick={() => openDocVerificationWorkspace(order)}
                              >
                                <FileCheck className="w-3.5 h-3.5" />
                                Verifikasi Dokumen
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1.5 text-muted-foreground hover:text-foreground"
                                onClick={() => openDocVerificationWorkspace(order)}
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Lihat Detail
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      renderEmptyStage("Verifikasi Dokumen", 8)
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          </Card>
        </TabsContent>

        {/* ======================================================== */}
        {/* STAGE 4: PROSES SAMSAT                                   */}
        {/* ======================================================== */}
        <TabsContent value="Proses Samsat" className="flex-1 flex flex-col min-h-0 mt-0 data-[state=inactive]:hidden">
          <Card className="p-4 md:p-5 border border-border bg-card flex-1 flex flex-col min-h-0">
            <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-foreground">Stage 4 — Proses Samsat</h3>
                <p className="text-xs text-muted-foreground">
                  Pantau dan catat seluruh tahapan mutasi keluar & masuk yang sedang dikerjakan di kantor Samsat
                </p>
              </div>
              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative w-full md:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Cari order..."
                    className="pl-9 h-9 text-xs"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                {searchTerm && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSearchTerm("")}
                    className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
                    title="Reset Pencarian"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    Reset
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden shadow-2xs flex-1 flex flex-col min-h-0">
              <div className="w-full flex-1 flex flex-col min-h-0">
                <Table 
                  containerClassName="overflow-y-auto overflow-x-auto max-h-[calc(100vh-320px)] sm:max-h-[calc(100vh-340px)] min-h-[160px]"
                  className={cn("w-full min-w-[750px]", filteredOrders.length === 0 && "h-full")}
                >
                  <TableHeader className="sticky top-0 z-10 bg-card border-b border-border shadow-2xs">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="bg-card">No Order</TableHead>
                      <TableHead className="bg-card">Nama Customer</TableHead>
                      <TableHead className="bg-card">Nomor Polisi</TableHead>
                      <TableHead className="bg-card">Jenis Pengurusan</TableHead>
                      <TableHead className="bg-card">Messenger Samsat</TableHead>
                      <TableHead className="bg-card">Wilayah Samsat</TableHead>
                      <TableHead className="bg-card">Status Operasional</TableHead>
                      <TableHead className="text-right bg-card">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                <TableBody>
                  {filteredOrders.length > 0 ? (
                    filteredOrders.map((order: any) => (
                      <TableRow key={order.orderNo}>
                        <TableCell className="font-mono text-primary font-medium">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{order.orderNo}</span>
                            {Boolean(order.isCancelled || order.currentStageName === "Dibatalkan" || order.status === "Dibatalkan") && (
                              <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans">
                                Dibatalkan
                              </Badge>
                            )}
                            {Boolean(order.isFinancialAnomaly || (order as any).financialAnomalyReason) && (
                              <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans bg-rose-500/10 text-rose-600 border border-rose-300">
                                Anomali Biaya (S &gt; T)
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="font-medium text-foreground">{order.customer}</TableCell>
                        <TableCell className="font-mono tabular-nums">{order.nopol}</TableCell>
                        <TableCell>{order.layanan}</TableCell>
                        <TableCell>{order.samsatMessengerNama || order.samsatMessenger || order.messenger || "--"}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {order.wilayahSamsatTujuan || order.wilayahSamsatAsal || "--"}
                        </TableCell>
                        <TableCell>
                          {(() => {
                            const rawProgress = order.messengerComponentProgress
                              ? Object.values(order.messengerComponentProgress)
                              : [];
                            const formatEtaLabel = (comp: any): string => {
                              if (!comp) return "Belum Ditentukan";
                              if (comp.isCustomDuration && comp.customDurationDays) {
                                return `${comp.customDurationDays} Hari`;
                              }
                              const mins = Number(comp.estimatedDurationMinutes || 0);
                              if (mins === 15) return "Segera (< 30 menit)";
                              if (mins >= 1440 && mins % 1440 === 0) {
                                return `${mins / 1440} Hari`;
                              }
                              if (mins >= 60) {
                                const h = Math.floor(mins / 60);
                                const m = mins % 60;
                                return m > 0 ? `${h} Jam ${m} Menit` : `${h} Jam`;
                              }
                              if (mins > 0) return `${mins} Menit`;
                              if (comp.estimatedCompletedAt) {
                                return `Hingga ${new Date(comp.estimatedCompletedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}`;
                              }
                              return "Belum Ditentukan";
                            };

                            const waitingComp: any = rawProgress.find((c: any) => c.status === "WAITING");
                            if (waitingComp) {
                              const waitEta = formatEtaLabel(waitingComp);
                              return (
                                <div className="space-y-1">
                                  <Badge status="warning" className="gap-1 bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                                    <Clock className="w-3 h-3 text-amber-600 animate-spin" />
                                    Menunggu ({waitEta})
                                  </Badge>
                                  <p className="text-[10px] text-muted-foreground line-clamp-1 max-w-[190px]" title={waitingComp.waitingReason}>
                                    {waitingComp.name}: {waitingComp.waitingReason || "Antrean"} • Estimasi: {waitEta}
                                  </p>
                                </div>
                              );
                            }

                            const inProgressComp: any = rawProgress.find((c: any) => c.status === "IN_PROGRESS");
                            const statusBadge =
                              order.samsatPickupStatus === "Terkendala" ? (
                                <Badge status="error" className="bg-red-500/15 text-red-700 dark:text-red-400 border border-red-500/30">
                                  Terkendala Jemput Hasil
                                </Badge>
                              ) : order.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor" ? (
                                <Badge status="success">Dokumen Samsat di Kantor</Badge>
                              ) : order.samsatPickupStatus === "Sedang Jemput Dokumen Samsat" ? (
                                <Badge status="info">Sedang Jemput Hasil</Badge>
                              ) : order.samsatPickupStatus === "Terjadwal Jemput Samsat" ? (
                                <Badge status="info">Terjadwal Jemput Hasil</Badge>
                              ) : order.samsatStatus === "Selesai" ? (
                                <Badge status="warning">Jemput Dokumen dari Samsat</Badge>
                              ) : order.samsatStatus === "Menuju Samsat" ? (
                                <Badge status="info">Menuju Samsat</Badge>
                              ) : inProgressComp ? (
                                <Badge status="info">{inProgressComp.name || order.samsatSubstatus || order.currentSamsatProcess}</Badge>
                              ) : (order.samsatSubstatus || order.currentSamsatProcess) ? (
                                <Badge status="info">{order.samsatSubstatus || order.currentSamsatProcess}</Badge>
                              ) : order.samsatStatus === "Sedang Proses Samsat" ? (
                                <Badge status="info">Sedang Proses Samsat</Badge>
                              ) : order.samsatStatus === "Belum Terjadwal" || (!order.isSamsatScheduled && !order.tanggalProsesSamsat) ? (
                                <Badge status="warning">Belum Terjadwal</Badge>
                              ) : order.samsatStatus === "Terjadwal Samsat" || (order.isSamsatScheduled && order.tanggalProsesSamsat) ? (
                                <Badge status="info">Terjadwal Samsat</Badge>
                              ) : (
                                <Badge status="warning">Belum Terjadwal</Badge>
                              );

                            const showEtaLine = Boolean(
                              inProgressComp ||
                              order.samsatStatus === "Sedang Proses Samsat" ||
                              order.samsatStatus === "Menuju Samsat"
                            );
                            const etaText = inProgressComp ? formatEtaLabel(inProgressComp) : "Belum Ditentukan";

                            return (
                              <div className="space-y-1">
                                {statusBadge}
                                {showEtaLine && order.samsatStatus !== "Selesai" && (
                                  <p className="text-[10px] text-muted-foreground flex items-center gap-1 max-w-[200px] truncate" title={`Estimasi: ${etaText}`}>
                                    <Clock className="w-3 h-3 text-primary shrink-0" />
                                    <span className="truncate">Estimasi: <span className="font-medium text-foreground">{etaText}</span></span>
                                  </p>
                                )}
                              </div>
                            );
                          })()}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-col items-end gap-1">
                            {canManage(4) && order.samsatPickupStatus === "Terkendala" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={actionFeedback.isLoading(`row-stage4-recover:${order.orderNo}`)}
                                className="h-8 gap-1.5 border-red-500/40 text-red-600 hover:bg-red-500/10 font-medium"
                                onClick={() => handleRecoverSamsatPickupKendala(order)}
                              >
                                {actionFeedback.isLoading(`row-stage4-recover:${order.orderNo}`) ? (
                                  <>
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    Memulihkan...
                                  </>
                                ) : (
                                  <>
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    Pulihkan Kendala
                                  </>
                                )}
                              </Button>
                            ) : canManage(4) && order.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor" ? (
                              <Button
                                size="sm"
                                disabled={actionFeedback.isLoading(`row-stage4-advance:${order.orderNo}`) || isAdvancing}
                                className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                                onClick={() => handleAdvanceFromSamsatResult(order)}
                              >
                                <ArrowRight className="w-3.5 h-3.5" />
                                Lanjut ke Verifikasi Biaya
                              </Button>
                            ) : canManage(4) && order.samsatStatus === "Selesai" && order.samsatPickupStatus !== "Sedang Jemput Dokumen Samsat" && order.samsatPickupStatus !== "Terjadwal Jemput Samsat" ? (
                              <Button
                                size="sm"
                                className="h-8 gap-1.5 font-medium"
                                onClick={() => openSamsatPickupModal(order)}
                              >
                                <Truck className="w-3.5 h-3.5" />
                                Tugaskan Jemput Hasil
                              </Button>
                            ) : canManage(4) && order.samsatPickupStatus === "Terjadwal Jemput Samsat" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1.5"
                                onClick={() => openSamsatPickupModal(order)}
                              >
                                <Truck className="w-3.5 h-3.5" />
                                Ubah Jemput Hasil
                              </Button>
                            ) : order.samsatStatus !== "Belum Terjadwal" && (order.samsatStatus === "Terjadwal Samsat" || (order.isSamsatScheduled && order.tanggalProsesSamsat)) && order.samsatStatus !== "Menuju Samsat" && order.samsatStatus !== "Sedang Proses Samsat" && !order.samsatSubstatus ? (
                              <div className="flex items-center justify-end gap-1.5">
                                {canManage(4) && (
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 gap-1.5"
                                    onClick={() => openSamsatScheduleModal(order)}
                                  >
                                    <Calendar className="w-3.5 h-3.5" />
                                    Ubah Jadwal
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 gap-1.5"
                                  onClick={() => openSamsatProgressWorkspace(order)}
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Detail
                                </Button>
                              </div>
                            ) : order.samsatStatus === "Menuju Samsat" || order.samsatStatus === "Sedang Proses Samsat" || order.samsatSubstatus || order.samsatPickupStatus === "Sedang Jemput Dokumen Samsat" || !canManage(4) ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1.5"
                                onClick={() => openSamsatProgressWorkspace(order)}
                              >
                                <PackageCheck className="w-3.5 h-3.5" />
                                Detail Progres
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                className="h-8 gap-1.5"
                                onClick={() => openSamsatScheduleModal(order)}
                              >
                                <Calendar className="w-3.5 h-3.5" />
                                Jadwalkan Samsat
                              </Button>
                            )}
                            <ActionInlineError
                              compact
                              actionKey={`row-stage4-recover:${order.orderNo}`}
                              error={actionFeedback.getError(`row-stage4-recover:${order.orderNo}`)}
                              onRetry={() => handleRecoverSamsatPickupKendala(order)}
                              isRetrying={actionFeedback.isLoading(`row-stage4-recover:${order.orderNo}`)}
                              onDismiss={() => actionFeedback.clearError(`row-stage4-recover:${order.orderNo}`)}
                              className="max-w-[260px]"
                            />
                            <ActionInlineError
                              compact
                              actionKey={`row-stage4-advance:${order.orderNo}`}
                              error={actionFeedback.getError(`row-stage4-advance:${order.orderNo}`)}
                              onDismiss={() => actionFeedback.clearError(`row-stage4-advance:${order.orderNo}`)}
                              className="max-w-[260px]"
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    renderEmptyStage("Proses Samsat", 8)
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </Card>
      </TabsContent>

        {/* ======================================================== */}
        {/* STAGE 5: VERIFIKASI ULANG (ADMIN)                       */}
        {/* ======================================================== */}
        <TabsContent value="Verifikasi Ulang" className="flex-1 flex flex-col min-h-0 mt-0 data-[state=inactive]:hidden">
          <Card className="p-4 md:p-5 border border-border bg-card flex-1 flex flex-col min-h-0">
            <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-foreground">Stage 5 — Verifikasi Ulang Biaya (Admin)</h3>
                <p className="text-xs text-muted-foreground">
                  Admin menginput dan mencocokkan biaya aktual realisasi Samsat dengan referensi harga dasar
                </p>
              </div>
              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative w-full md:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Cari order..."
                    className="pl-9 h-9 text-xs"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                {searchTerm && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSearchTerm("")}
                    className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
                    title="Reset Pencarian"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    Reset
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden shadow-2xs flex-1 flex flex-col min-h-0">
              <div className="w-full flex-1 flex flex-col min-h-0">
                <Table 
                  containerClassName="overflow-y-auto overflow-x-auto max-h-[calc(100vh-320px)] sm:max-h-[calc(100vh-340px)] min-h-[160px]"
                  className={cn("w-full min-w-[750px]", filteredOrders.length === 0 && "h-full")}
                >
                  <TableHeader className="sticky top-0 z-10 bg-card border-b border-border shadow-2xs">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="bg-card">No Order</TableHead>
                      <TableHead className="bg-card">Nama Customer</TableHead>
                      <TableHead className="bg-card">Nomor Polisi</TableHead>
                      <TableHead className="bg-card">Jenis Pengurusan</TableHead>
                      <TableHead className="text-right bg-card">Estimasi Awal</TableHead>
                      <TableHead className="text-right bg-card">Biaya Aktual</TableHead>
                      <TableHead className="bg-card">Status Biaya</TableHead>
                      <TableHead className="bg-card">Status Pembayaran</TableHead>
                      <TableHead className="text-right bg-card">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                <TableBody>
                  {filteredOrders.length > 0 ? (
                    filteredOrders.map((order: any) => {
                      const costProjection = resolveOrderStageCostDisplay(order, buildStageMutasiBaseMaps(order));
                      const hasOverwrittenEstimate = costProjection.estimasiAwalSource === "UNAVAILABLE_OVERWRITTEN";
                      const fallbackComponentEstimasi =
                        (order.biayaJasa || 0) +
                        (order.biayaSamsat ?? (
                          (order.pkb || 0) +
                          (order.opsenPkb || 0) +
                          (order.bbnkb || 0) +
                          (order.opsenBbnkb || 0) +
                          (order.swdkllj || 0) +
                          (order.dendaSwdkllj || 0) +
                          (order.penerbitanStnk || 0) +
                          (order.penerbitanTnkb || 0) +
                          (order.mutasiKeluar || 0) +
                          (order.mutasiMasuk || 0)
                        )) +
                        (order.biayaAntarJemput || 0) +
                        (order.biayaLainnya || 0);
                      const totalEstimasi: number | null =
                        costProjection.estimasiAwal !== null
                          ? costProjection.estimasiAwal
                          : hasOverwrittenEstimate
                            ? null
                            : Number(order.totalEstimasi ?? fallbackComponentEstimasi);

                      return (
                        <TableRow key={order.orderNo}>
                          <TableCell className="font-mono text-primary font-medium">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{order.orderNo}</span>
                            {Boolean(order.isCancelled || order.currentStageName === "Dibatalkan" || order.status === "Dibatalkan") && (
                              <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans">
                                Dibatalkan
                              </Badge>
                            )}
                            {Boolean(order.isFinancialAnomaly || (order as any).financialAnomalyReason) && (
                              <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans bg-rose-500/10 text-rose-600 border border-rose-300">
                                Anomali Biaya (S &gt; T)
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                          <TableCell className="font-medium text-foreground">{order.customer}</TableCell>
                          <TableCell className="font-mono tabular-nums">{order.nopol}</TableCell>
                          <TableCell>{order.layanan}</TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-xs text-muted-foreground">
                            {totalEstimasi !== null ? `Rp ${totalEstimasi.toLocaleString('id-ID')}` : "--"}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-xs font-semibold text-foreground">
                            {costProjection.actualStatus === "VERIFIED" ? (
                              <span>Rp {costProjection.displayTotal.toLocaleString('id-ID')}</span>
                            ) : costProjection.actualStatus === "REPORTED_ACTUAL" && costProjection.stage5BiayaAktual !== null ? (
                              <div className="flex flex-col items-end gap-0.5">
                                <span>Rp {costProjection.stage5BiayaAktual.toLocaleString('id-ID')}</span>
                                <span className="text-[10px] font-sans font-medium px-1.5 py-0 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                                  Laporan Aktual
                                </span>
                              </div>
                            ) : (
                              <div className="flex flex-col items-end gap-0.5">
                                <span className="text-muted-foreground">--</span>
                                <span className="text-[10px] font-sans font-normal text-muted-foreground">
                                  Belum Verifikasi
                                </span>
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            {(() => {
                              const costVerifiedStage5 = costProjection.isStage5Verified;
                              const docsVerifiedStage5 = Boolean(order.documentApproval?.stage5Verified);
                              return (
                                <Badge
                                  status={
                                    stage5DirtyOrders[order.orderNo]
                                      ? "warning"
                                      : costVerifiedStage5 && docsVerifiedStage5
                                        ? "success"
                                        : costVerifiedStage5
                                          ? "info"
                                          : "warning"
                                  }
                                >
                                  {stage5DirtyOrders[order.orderNo]
                                    ? "Perlu Simpan Ulang"
                                    : costVerifiedStage5 && docsVerifiedStage5
                                      ? "Siap Lanjut"
                                      : costVerifiedStage5
                                        ? "Menunggu Persetujuan"
                                        : docsVerifiedStage5
                                          ? "Menunggu Rekonsiliasi"
                                          : "Belum Verifikasi"}
                                </Badge>
                              );
                            })()}
                          </TableCell>
                          <TableCell>
                            {(() => {
                              const total =
                                order.payment?.totalBiaya ??
                                (costProjection.isStage5Verified
                                  ? costProjection.displayTotal
                                  : (totalEstimasi ?? costProjection.displayTotal));
                              const paid = order.payment?.dibayar ?? 0;
                              let status = "Belum Bayar";
                              if (paid > total || order.payment?.settlementCondition === "OVERPAID" || order.payment?.refundStatus === "PENDING") {
                                status = "Kelebihan Bayar";
                              } else if (paid === total && total > 0) {
                                status = "Lunas";
                              } else if (paid > 0 && paid < total) {
                                status = "Kurang Bayar";
                              }

                              return (
                                <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                                  status === "Lunas"
                                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                                    : status === "Kelebihan Bayar"
                                      ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20"
                                      : status === "Kurang Bayar"
                                        ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                                        : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20"
                                }`}>
                                  {status}
                                </span>
                              );
                            })()}
                          </TableCell>
                          <TableCell className="text-right">
                            {/* Stage 5 Actions: Verifikasi Ulang + Lanjut Proses (Row 34) */}
                            {(() => {
                              const isReconciled = hasStage5CostVerification(order) && !stage5DirtyOrders[order.orderNo];
                              const isDocsReady = Boolean(order.documentApproval?.stage5Verified);
                              const canAdvanceStage5 = isReconciled && isDocsReady && canManage(5);
                              return canManage(5) ? (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <Button
                                    size="sm"
                                    variant={canAdvanceStage5 ? "outline" : "default"}
                                    className="h-8 gap-1.5"
                                    onClick={() => openFinalCostWorkspace(order)}
                                  >
                                    <Calculator className="w-3.5 h-3.5" />
                                    Verifikasi Ulang
                                  </Button>
                                  <Button
                                    size="sm"
                                    disabled={!canAdvanceStage5 || isAdvancing}
                                    title={
                                      !isReconciled
                                        ? "Simpan rekonsiliasi biaya di Verifikasi Ulang terlebih dahulu"
                                        : !isDocsReady
                                          ? "Setujui dokumen Stage 5 di menu Verifikasi Ulang terlebih dahulu"
                                          : "Lanjutkan order ke Stage 6 — Supervisi (SPV)"
                                    }
                                    className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                                    onClick={() => handleAdvanceFromVerifikasiUlang(order)}
                                  >
                                    Lanjut Proses
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 gap-1.5 text-muted-foreground hover:text-foreground"
                                  onClick={() => openFinalCostWorkspace(order)}
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Lihat Detail
                                </Button>
                              );
                            })()}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    renderEmptyStage("Verifikasi Ulang", 9)
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </Card>
      </TabsContent>

        {/* ======================================================== */}
        {/* STAGE 6: SUPERVISI (SPV)                                */}
        {/* ======================================================== */}
        <TabsContent value="Supervisi" className="flex-1 flex flex-col min-h-0 mt-0 data-[state=inactive]:hidden">
          <Card className="p-4 md:p-5 border border-border bg-card flex-1 flex flex-col min-h-0">
            <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-foreground">Stage 6 — Supervisi & Review SPV</h3>
                <p className="text-xs text-muted-foreground">
                  Supervisor meninjau rincian biaya final, item melebihi harga dasar, dan menyetujui order ke tahap pengantaran
                </p>
              </div>
              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative w-full md:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Cari order..."
                    className="pl-9 h-9 text-xs"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                {searchTerm && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSearchTerm("")}
                    className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
                    title="Reset Pencarian"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    Reset
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden shadow-2xs flex-1 flex flex-col min-h-0">
              <div className="w-full flex-1 flex flex-col min-h-0">
                <Table 
                  containerClassName="overflow-y-auto overflow-x-auto max-h-[calc(100vh-320px)] sm:max-h-[calc(100vh-340px)] min-h-[160px]"
                  className={cn("w-full min-w-[750px]", filteredOrders.length === 0 && "h-full")}
                >
                  <TableHeader className="sticky top-0 z-10 bg-card border-b border-border shadow-2xs">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="bg-card">No Order</TableHead>
                      <TableHead className="bg-card">Nama Customer</TableHead>
                      <TableHead className="bg-card">Nomor Polisi</TableHead>
                      <TableHead className="bg-card">Jenis Pengurusan</TableHead>
                      <TableHead className="text-right bg-card">Estimasi Awal</TableHead>
                      <TableHead className="text-right bg-card">Total Biaya</TableHead>
                      <TableHead className="bg-card">Status Harga</TableHead>
                      <TableHead className="bg-card">Status</TableHead>
                      <TableHead className="text-right bg-card">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                <TableBody>
                  {filteredOrders.length > 0 ? (
                    filteredOrders.map((order: any) => {
                      const costProjection = resolveOrderStageCostDisplay(order, buildStageMutasiBaseMaps(order));
                      const hasExceeded = order.exceededItems && order.exceededItems.length > 0;

                      return (
                        <TableRow key={order.orderNo}>
                          <TableCell className="font-mono text-primary font-medium">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{order.orderNo}</span>
                            {Boolean(order.isCancelled || order.currentStageName === "Dibatalkan" || order.status === "Dibatalkan") && (
                              <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans">
                                Dibatalkan
                              </Badge>
                            )}
                            {Boolean(order.isFinancialAnomaly || (order as any).financialAnomalyReason) && (
                              <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans bg-rose-500/10 text-rose-600 border border-rose-300">
                                Anomali Biaya (S &gt; T)
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                          <TableCell className="font-medium text-foreground">{order.customer}</TableCell>
                          <TableCell className="font-mono tabular-nums">{order.nopol}</TableCell>
                          <TableCell>{order.layanan}</TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-xs text-muted-foreground">
                            {costProjection.estimasiAwal !== null
                              ? `Rp ${costProjection.estimasiAwal.toLocaleString('id-ID')}`
                              : "--"}
                          </TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-xs font-semibold text-primary">
                            <div className="flex flex-col items-end gap-0.5">
                              <span>Rp {costProjection.displayTotal.toLocaleString('id-ID')}</span>
                              {(order.costCompletenessStatus === "PARTIAL_ESTIMATE" || (!order.isCostVerified && !costProjection.isStage5Verified)) && (
                                <span className="text-[11px] px-1.5 py-0.5 rounded font-semibold bg-amber-500/10 text-amber-600 border border-amber-500/20">
                                  Estimasi
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            {hasExceeded ? (
                              <Badge status="warning" className="gap-1 text-[11px]">
                                <AlertTriangle className="w-3 h-3 text-amber-500" />
                                Melebihi Harga Dasar
                              </Badge>
                            ) : (
                              <Badge status="success">Sesuai Standar</Badge>
                            )}
                          </TableCell>
                          <TableCell>
                            {order.documentApproval?.stage6Approved || order.approvedBySpv ? (
                              <Badge status="success">Dokumen Disetujui</Badge>
                            ) : order.documentsSavedAt ? (
                              <Badge status="info">Dokumen Tersimpan</Badge>
                            ) : (
                              <Badge status="warning">Menunggu Approval</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {(() => {
                              const isStage6ApprovedRow = Boolean(order.documentApproval?.stage6Approved || order.approvedBySpv);
                              return canManage(6) ? (
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <Button
                                    size="sm"
                                    variant={isStage6ApprovedRow ? "outline" : "default"}
                                    className="h-8 gap-1.5"
                                    onClick={() => openFinalCostWorkspace(order)}
                                  >
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    Supervisi
                                  </Button>
                                  <Button
                                    size="sm"
                                    disabled={!isStage6ApprovedRow || isAdvancing}
                                    title={
                                      !isStage6ApprovedRow
                                        ? "Setujui dokumen di menu Supervisi terlebih dahulu"
                                        : "Lanjutkan order ke Stage 7 — Pengantaran Dokumen"
                                    }
                                    className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50"
                                    onClick={() => handleAdvanceFromSupervisi(order)}
                                  >
                                    Lanjut Proses
                                    <ArrowRight className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-8 gap-1.5 text-muted-foreground hover:text-foreground"
                                  onClick={() => openFinalCostWorkspace(order)}
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                  Lihat Detail
                                </Button>
                              );
                            })()}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    renderEmptyStage("Supervisi", 9)
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </Card>
      </TabsContent>

        {/* ======================================================== */}
        {/* STAGE 7: PENGANTARAN                                     */}
        {/* ======================================================== */}
        <TabsContent value="Pengantaran" className="flex-1 flex flex-col min-h-0 mt-0 data-[state=inactive]:hidden">
          <Card className="p-4 md:p-5 border border-border bg-card flex-1 flex flex-col min-h-0">
            <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-foreground">Stage 7 — Pengantaran Dokumen</h3>
                <p className="text-xs text-muted-foreground">
                  Atur jadwal dan tugaskan messenger untuk mengantarkan kembali berkas selesai kepada customer
                </p>
              </div>
              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative w-full md:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Cari order..."
                    className="pl-9 h-9 text-xs"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                {searchTerm && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSearchTerm("")}
                    className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
                    title="Reset Pencarian"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    Reset
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden shadow-2xs flex-1 flex flex-col min-h-0">
              <div className="w-full flex-1 flex flex-col min-h-0">
                <Table 
                  containerClassName="overflow-y-auto overflow-x-auto max-h-[calc(100vh-320px)] sm:max-h-[calc(100vh-340px)] min-h-[160px]"
                  className={cn("w-full min-w-[750px]", filteredOrders.length === 0 && "h-full")}
                >
                  <TableHeader className="sticky top-0 z-10 bg-card border-b border-border shadow-2xs">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="bg-card">No Order</TableHead>
                      <TableHead className="bg-card">Nama Customer</TableHead>
                      <TableHead className="bg-card">Nomor Polisi</TableHead>
                      <TableHead className="bg-card">Alamat Antar</TableHead>
                      <TableHead className="bg-card">Messenger</TableHead>
                      <TableHead className="bg-card">Tanggal Antar</TableHead>
                      <TableHead className="bg-card">Status</TableHead>
                      <TableHead className="text-right bg-card">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                <TableBody>
                  {filteredOrders.length > 0 ? (
                    filteredOrders.map((order: any) => (
                      <TableRow key={order.orderNo}>
                        <TableCell className="font-mono text-primary font-medium">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{order.orderNo}</span>
                            {Boolean(order.isCancelled || order.currentStageName === "Dibatalkan" || order.status === "Dibatalkan") && (
                              <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans">
                                Dibatalkan
                              </Badge>
                            )}
                            {Boolean(order.isFinancialAnomaly || (order as any).financialAnomalyReason) && (
                              <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans bg-rose-500/10 text-rose-600 border border-rose-300">
                                Anomali Biaya (S &gt; T)
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="font-medium text-foreground">{order.customer}</TableCell>
                        <TableCell className="font-mono tabular-nums">{order.nopol}</TableCell>
                        {(() => {
                          const deliveryAddress = formatDeliveryAddressDisplay(order);
                          return (
                            <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate" title={deliveryAddress}>
                              {deliveryAddress}
                            </TableCell>
                          );
                        })()}
                        <TableCell>{order.messengerPengantar || order.messenger || "--"}</TableCell>
                        <TableCell className="font-mono text-xs">{order.tanggalPengantaran || "--"}</TableCell>
                        <TableCell>
                          {(() => {
                            const handover = resolveStage7HandoverDisplay(order);
                            return handover.isDelivered ? (
                              <div className="flex flex-col items-start gap-0.5">
                                <Badge status="success">Dokumen Diserahkan</Badge>
                                {handover.recipientName && (
                                  <span className="text-[11px] text-muted-foreground leading-tight">
                                    Penerima: <span className="font-medium text-foreground">{handover.recipientName}</span>
                                    {handover.relationship ? ` (${handover.relationship})` : ""}
                                  </span>
                                )}
                              </div>
                            ) : order.deliveryStatus === "Sedang Diantar" ? (
                              <Badge status="info">Sedang Diantar</Badge>
                            ) : order.isDeliveryScheduled || order.deliveryStatus === "Terjadwal Antar" ? (
                              <Badge status="info">Terjadwal Antar</Badge>
                            ) : (
                              <Badge status="warning">Belum Dijadwal</Badge>
                            );
                          })()}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex flex-col items-end gap-1">
                            {canManage(7) ? (
                              order.deliveryStatus === "Dokumen Diserahkan" || order.isReceived ? (
                                <Button
                                  size="sm"
                                  disabled={actionFeedback.isLoading(`row-stage7-advance:${order.orderNo}`) || isAdvancing}
                                  className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                                  onClick={() => handleAdvanceFromDelivery(order)}
                                >
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Selesaikan Order
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant={order.isDeliveryScheduled ? "outline" : "default"}
                                  className="h-8 gap-1.5"
                                  onClick={() => openDeliveryWorkspace(order)}
                                >
                                  <Truck className="w-3.5 h-3.5" />
                                  {order.isDeliveryScheduled ? "Ubah Jadwal Antar" : "Atur Pengantaran"}
                                </Button>
                              )
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1.5 text-muted-foreground hover:text-foreground"
                                onClick={() => openDeliveryWorkspace(order)}
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Lihat Detail
                              </Button>
                            )}
                            <ActionInlineError
                              compact
                              actionKey={`row-stage7-advance:${order.orderNo}`}
                              error={actionFeedback.getError(`row-stage7-advance:${order.orderNo}`)}
                              onDismiss={() => actionFeedback.clearError(`row-stage7-advance:${order.orderNo}`)}
                              className="max-w-[260px]"
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    renderEmptyStage("Pengantaran", 8)
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </Card>
      </TabsContent>

        {/* ======================================================== */}
        {/* STAGE 8: DOKUMEN TELAH DITERIMA (FINAL STAGE)           */}
        {/* ======================================================== */}
        <TabsContent value="Dokumen Telah Diterima" className="flex-1 flex flex-col min-h-0 mt-0 data-[state=inactive]:hidden">
          <Card className="p-4 md:p-5 border border-border bg-card flex-1 flex flex-col min-h-0">
            <div className="flex flex-col md:flex-row md:justify-between md:items-center gap-4 mb-4 shrink-0">
              <div>
                <h3 className="text-base font-semibold text-foreground">Stage 8 — Pengurusan Selesai</h3>
                <p className="text-xs text-muted-foreground">
                  Proses akhir konfirmasi serah terima berkas selesai sebelum order diarsipkan ke Riwayat Order
                </p>
              </div>
              <div className="flex items-center gap-2 w-full md:w-auto">
                <div className="relative w-full md:w-64">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Cari order..."
                    className="pl-9 h-9 text-xs"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                {searchTerm && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setSearchTerm("")}
                    className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
                    title="Reset Pencarian"
                  >
                    <RotateCcw className="w-3.5 h-3.5 mr-1" />
                    Reset
                  </Button>
                )}
              </div>
            </div>

            <div className="rounded-lg border border-border bg-card overflow-hidden shadow-2xs flex-1 flex flex-col min-h-0">
              <div className="w-full flex-1 flex flex-col min-h-0">
                <Table 
                  containerClassName="overflow-y-auto overflow-x-auto max-h-[calc(100vh-320px)] sm:max-h-[calc(100vh-340px)] min-h-[160px]"
                  className={cn("w-full min-w-[750px]", filteredOrders.length === 0 && "h-full")}
                >
                  <TableHeader className="sticky top-0 z-10 bg-card border-b border-border shadow-2xs">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="bg-card">No Order</TableHead>
                      <TableHead className="bg-card">Nama Customer</TableHead>
                      <TableHead className="bg-card">Nomor Polisi</TableHead>
                      <TableHead className="bg-card">Jenis Pengurusan</TableHead>
                      <TableHead className="bg-card">Messenger</TableHead>
                      <TableHead className="bg-card">Tanggal Selesai</TableHead>
                      <TableHead className="text-right bg-card">Total Biaya</TableHead>
                      <TableHead className="bg-card">Status</TableHead>
                      <TableHead className="text-right bg-card">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                <TableBody>
                  {filteredOrders.length > 0 ? (
                    filteredOrders.map((order: any) => {
                      const finalTotal = computeOrderStage8FinalTotal(order);

                      return (
                        <TableRow key={order.orderNo}>
                          <TableCell className="font-mono text-primary font-medium">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span>{order.orderNo}</span>
                            {Boolean(order.isCancelled || order.currentStageName === "Dibatalkan" || order.status === "Dibatalkan") && (
                              <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans">
                                Dibatalkan
                              </Badge>
                            )}
                            {Boolean(order.isFinancialAnomaly || (order as any).financialAnomalyReason) && (
                              <Badge status="error" className="text-[11px] px-1.5 py-0 font-sans bg-rose-500/10 text-rose-600 border border-rose-300">
                                Anomali Biaya (S &gt; T)
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                          <TableCell className="font-medium text-foreground">{order.customer}</TableCell>
                          <TableCell className="font-mono tabular-nums">{order.nopol}</TableCell>
                          <TableCell>{order.layanan}</TableCell>
                          <TableCell>{order.messenger}</TableCell>
                          <TableCell className="font-mono text-xs text-muted-foreground">{order.tanggalDiterima || order.createdAt || "-"}</TableCell>
                          <TableCell className="text-right font-mono tabular-nums text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            Rp {finalTotal.toLocaleString('id-ID')}
                          </TableCell>
                          <TableCell>
                            {(() => {
                              const total = order.payment?.totalBiaya ?? finalTotal ?? order.totalEstimasi ?? 0;
                              const paid = order.payment?.dibayar ?? 0;
                              let status = "Belum Bayar";
                              if (paid > total || order.payment?.settlementCondition === "OVERPAID" || order.payment?.refundStatus === "PENDING") {
                                status = "Kelebihan Bayar";
                              } else if (paid === total && total > 0) {
                                status = "Lunas";
                              } else if (paid > 0 && paid < total) {
                                status = "Kurang Bayar";
                              }

                              return (
                                <div className="flex flex-col gap-1">
                                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border w-fit ${
                                    status === "Lunas"
                                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                                      : status === "Kelebihan Bayar"
                                        ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20"
                                        : status === "Kurang Bayar"
                                          ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                                          : "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20"
                                  }`}>
                                    {status}
                                  </span>
                                  {status === "Kurang Bayar" && (
                                    <span className="text-[10px] text-amber-600 dark:text-amber-400 font-mono">
                                      Sisa: Rp {Math.max(0, total - paid).toLocaleString('id-ID')}
                                    </span>
                                  )}
                                  {status === "Kelebihan Bayar" && (
                                    <span className="text-[10px] text-blue-600 dark:text-blue-400 font-mono">
                                      Lebih: Rp {Math.max(0, paid - total).toLocaleString('id-ID')}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </TableCell>
                          <TableCell className="text-right">
                            {/* ACTION: Selesai */}
                            {canManage(8) ? (
                              <Button
                                size="sm"
                                className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                                onClick={() => openArchiveWorkspace(order)}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Selesai
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 gap-1.5 text-muted-foreground hover:text-foreground"
                                onClick={() => openArchiveWorkspace(order)}
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Lihat Detail
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })
                  ) : (
                    renderEmptyStage("Dokumen Telah Diterima", 9)
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </Card>
      </TabsContent>
      </Tabs>

      {/* ======================================================== */}
      {/* 1. OPERATIONAL WORKSPACE: VERIFIKASI (VIEW + VERIFIKASI) */}
      {/* ======================================================== */}
      {(isVerifyWorkspaceOpen ||
        isScheduleWorkspaceOpen ||
        isDocVerificationWorkspaceOpen ||
        isSamsatProgressDialogOpen ||
        isSamsatScheduleModalOpen ||
        isSamsatPickupModalOpen ||
        isFinalCostDialogOpen ||
        isDeliveryWorkspaceOpen ||
        isArchiveDialogOpen ||
        isUploadNewDocModalOpen ||
        Boolean(previewDoc) ||
        isConfirmPaymentDialogOpen ||
        Boolean(advanceConfirmData?.isOpen)) && (
      <>
      <Dialog
        open={isVerifyWorkspaceOpen}
        onOpenChange={(open) => {
          if (!open && (actionFeedback.isAnyLoading("m1-") || isVerifyingPayment || isAdvancing)) return;
          setIsVerifyWorkspaceOpen(open);
        }}
      >
        <DialogContent className="w-full sm:max-w-2xl lg:max-w-4xl max-h-[90dvh] bg-card text-card-foreground p-0 overflow-hidden flex flex-col">
          <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border bg-muted/20 shrink-0">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Badge status={1} className="text-xs">
                  Stage 1 — Verifikasi Order Baru
                </Badge>
                <Badge variant="outline" className="text-[11px] font-mono border-primary/30 text-primary bg-primary/5">
                  {(selectedOrder as any)?.channelOrder === "CUSTOMER_WEB" ||
                  (selectedOrder as any)?.channel_order === "CUSTOMER_WEB"
                    ? "Website Pelanggan"
                    : selectedOrder?.orderSource || "Offline / Loket"}
                </Badge>
              </div>
              <span className="font-mono text-xs font-semibold text-foreground">{selectedOrder?.nopol}</span>
            </div>
            <DialogTitle className="text-base sm:text-lg font-semibold text-foreground mt-1">
              Verifikasi Order — {selectedOrder?.orderNo}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Pemohon: <span className="font-medium text-foreground">{selectedOrder?.customer}</span> ({selectedOrder?.nomorHP}) • Layanan: <span className="font-medium text-foreground">{selectedOrder?.layanan}</span> • Petugas Entri: <span className="font-medium text-foreground">{selectedOrder?.createdBy || "Admin"}</span>
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 p-4 sm:p-5 overflow-y-auto">
            {selectedOrder && (
              <div className="space-y-4 sm:space-y-5 text-xs">
                {/* Estimasi Waktu Penyelesaian Customer vs Status Proses (Requirement #1) */}
                <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-primary/5 border border-primary/20 text-xs">
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-primary shrink-0" />
                    <span className="text-muted-foreground">Estimasi Selesai Order:</span>
                    <span className="font-bold text-foreground">
                      {selectedOrder.estimasiSelesaiOrder || selectedOrder.deadlineAt
                        ? new Date(selectedOrder.estimasiSelesaiOrder || selectedOrder.deadlineAt!).toLocaleDateString("id-ID", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })
                        : "Sesuai estimasi layanan"}
                    </span>
                  </div>
                  <span className="text-border hidden sm:inline">•</span>
                  <div className="flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                    <span className="text-muted-foreground">Tahap Pengerjaan:</span>
                    <span className="font-semibold text-primary">{selectedOrder.currentStageName}</span>
                  </div>
                  {Boolean(selectedOrder.tanggalSelesaiAktualOrder || selectedOrder.tanggalDiterima) && (
                    <>
                      <span className="text-border hidden sm:inline">•</span>
                      <div className="flex items-center gap-1.5">
                        <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="text-muted-foreground">Selesai Aktual:</span>
                        <span className="font-bold text-emerald-600">
                          {selectedOrder.tanggalSelesaiAktualOrder || selectedOrder.tanggalDiterima}
                        </span>
                      </div>
                    </>
                  )}
                </div>
                {/* 1. Data Pemilik & Kontak */}
                <div>
                  <h4 className="font-semibold text-sm text-foreground flex items-center gap-1.5 mb-2.5">
                    <User className="w-4 h-4 text-primary" />
                    Data Pemilik Kendaraan
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 p-3.5 rounded-lg bg-muted/30 border border-border">
                    <div>
                      <p className="text-muted-foreground">Nama Pemilik</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.namaPemilik}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Nomor Telepon</p>
                      <p className="font-mono text-foreground mt-0.5">{selectedOrder.nomorHP}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Status Kepemilikan</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.kepemilikanKendaraan}</p>
                    </div>
                  </div>
                </div>

                {/* 2. Layanan & Kendaraan */}
                <div>
                  <h4 className="font-semibold text-sm text-foreground flex items-center gap-1.5 mb-2.5">
                    <Car className="w-4 h-4 text-primary" />
                    Detail Layanan & Identitas Kendaraan
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 p-3.5 rounded-lg bg-muted/30 border border-border">
                    <div>
                      <p className="text-muted-foreground">Jenis Pengurusan</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.layanan}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Nomor Polisi</p>
                      <p className="font-mono text-foreground font-semibold mt-0.5">{selectedOrder.nopol}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Jenis Kendaraan</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.jenisKendaraan}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Tahun Pembuatan</p>
                      <p className="font-mono text-foreground mt-0.5">{selectedOrder.tahunKendaraan}</p>
                    </div>
                    {((selectedOrder as any).merkKendaraan || (selectedOrder as any).modelKendaraan) && (
                      <div>
                        <p className="text-muted-foreground">Merk / Model</p>
                        <p className="font-medium text-foreground mt-0.5">
                          {[(selectedOrder as any).merkKendaraan, (selectedOrder as any).modelKendaraan]
                            .filter(Boolean)
                            .join(" ")}
                        </p>
                      </div>
                    )}
                    {(selectedOrder as any).warnaKendaraan && (
                      <div>
                        <p className="text-muted-foreground">Warna</p>
                        <p className="font-medium text-foreground mt-0.5">{(selectedOrder as any).warnaKendaraan}</p>
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Informasi Pajak & Samsat */}
                <div>
                  <h4 className="font-semibold text-sm text-foreground flex items-center gap-1.5 mb-2.5">
                    <Shield className="w-4 h-4 text-primary" />
                    Informasi Pajak & Wilayah Samsat
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 p-3.5 rounded-lg bg-muted/30 border border-border">
                    <div>
                      <p className="text-muted-foreground">PKB Berlaku S/D</p>
                      <p className="font-mono text-foreground mt-0.5">{selectedOrder.pkbBerlakuSd || "-"}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Masa Berlaku STNK</p>
                      <p className="font-mono text-foreground mt-0.5">
                        {selectedOrder.masaBerlakuStnk
                          ? (/^(\d{4})-(\d{2})-(\d{2})$/.test(selectedOrder.masaBerlakuStnk)
                              ? selectedOrder.masaBerlakuStnk.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1")
                              : selectedOrder.masaBerlakuStnk)
                          : "-"}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Periode Pajak</p>
                      <p className="text-foreground mt-0.5">{selectedOrder.bulanPajak} {selectedOrder.tahunPajak}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Samsat Asal</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.wilayahSamsatAsal}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Samsat Tujuan</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.wilayahSamsatTujuan || "-"}</p>
                    </div>
                  </div>
                </div>

                {/* 4. Alamat Jemput & Antar Terstruktur */}
                <div>
                  <h4 className="font-semibold text-sm text-foreground flex items-center gap-1.5 mb-2.5">
                    <MapPin className="w-4 h-4 text-primary" />
                    Alamat Penjemputan & Pengantaran (Terstruktur)
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3.5 rounded-lg bg-muted/30 border border-border">
                      <p className="text-muted-foreground font-medium mb-1">Alamat Penjemputan Dokumen</p>
                      {renderAddress(
                        selectedOrder.alamatPenjemputan,
                        selectedOrder.detailAlamatPengambilan,
                        selectedOrder.domisiliPengambilan || selectedOrder.wilayahSamsatAsal
                      )}
                    </div>
                    <div className="p-3.5 rounded-lg bg-muted/30 border border-border">
                      <p className="text-muted-foreground font-medium mb-1">Alamat Pengantaran Dokumen</p>
                      {renderAddress(
                        selectedOrder.alamatPengantaran,
                        selectedOrder.detailAlamatPengembalian,
                        selectedOrder.domisiliPengembalian || selectedOrder.wilayahSamsatTujuan || selectedOrder.wilayahSamsatAsal
                      )}
                    </div>
                  </div>
                </div>

                {/* 5. PAYMENT INFORMATION (AUTHORITATIVE) */}
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <h4 className="font-semibold text-sm text-foreground flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-primary" />
                      Informasi Pembayaran & Status Pelunasan
                    </h4>
                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-xs px-2 py-0.5",
                          selectedOrder.payment?.tipePembayaran === "Bayar di Awal"
                            ? "border-primary/40 bg-primary/10 text-primary"
                            : "border-border text-muted-foreground"
                        )}
                      >
                        {selectedOrder.payment?.tipePembayaran || "Bayar di Akhir"}
                      </Badge>
                      <Badge
                        status={selectedOrder.payment?.statusPembayaran === "Lunas" ? "success" : "warning"}
                        className="text-xs px-2 py-0.5"
                      >
                        {selectedOrder.payment?.statusPembayaran || "Belum Lunas"}
                      </Badge>
                    </div>
                  </div>

                  <Card className="p-4 border-border bg-card space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5 text-xs">
                      <div className="p-2.5 rounded-lg bg-muted/30 border border-border/60">
                        <div className="flex items-center justify-between">
                          <span className="text-muted-foreground text-[11px]">
                            {selectedOrder.costCompletenessStatus === "PARTIAL_ESTIMATE" || !selectedOrder.isCostVerified
                              ? "Total Estimasi Sementara"
                              : "Total Tagihan"}
                          </span>
                          {(selectedOrder.costCompletenessStatus === "PARTIAL_ESTIMATE" || !selectedOrder.isCostVerified) && (
                            <span className="text-[11px] px-1.5 py-0.5 rounded font-semibold bg-amber-500/10 text-amber-600 border border-amber-500/20">
                              Estimasi
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-xs sm:text-sm font-bold text-foreground mt-0.5">
                          Rp {(selectedOrder.payment?.totalBiaya || selectedOrder.totalEstimasi || 0).toLocaleString('id-ID')}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-muted/30 border border-border/60">
                        <span className="text-muted-foreground text-[11px]">Diinput di Awal</span>
                        <p className="font-mono text-xs sm:text-sm font-semibold text-primary mt-0.5">
                          Rp {(selectedOrder.payment?.nominalDibayarAwal ?? selectedOrder.payment?.dibayar ?? 0).toLocaleString('id-ID')}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-muted/30 border border-border/60">
                        <span className="text-muted-foreground text-[11px]">Terkonfirmasi</span>
                        <p className="font-mono text-xs sm:text-sm font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                          Rp {(selectedOrder.payment?.isPaymentVerified ? (selectedOrder.payment?.nominalPembayaranAwalTerkonfirmasi ?? selectedOrder.payment?.dibayar ?? 0) : 0).toLocaleString('id-ID')}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-muted/30 border border-border/60">
                        <span className="text-muted-foreground text-[11px]">Sisa Tagihan</span>
                        <p className={cn("font-mono text-xs sm:text-sm font-semibold mt-0.5", (selectedOrder.payment?.kurang || 0) > 0 ? "text-destructive" : "text-emerald-600")}>
                          Rp {(selectedOrder.payment?.kurang || 0).toLocaleString('id-ID')}
                        </p>
                      </div>
                      <div className="p-2.5 rounded-lg bg-muted/30 border border-border/60 col-span-2 sm:col-span-1">
                        <span className="text-muted-foreground text-[11px]">
                          {(selectedOrder.payment?.overpayment || 0) > 0 ? "Kelebihan Bayar" : "Metode Bayar"}
                        </span>
                        <p className="font-medium text-foreground mt-0.5 truncate">
                          {(selectedOrder.payment?.overpayment || 0) > 0
                            ? `Rp ${(selectedOrder.payment?.overpayment || 0).toLocaleString('id-ID')}`
                            : selectedOrder.payment?.tipePembayaran === "Bayar di Akhir" &&
                              !(Number(selectedOrder.payment?.dibayar || 0) > 0) &&
                              !selectedOrder.payment?.isPaymentVerified &&
                              (!selectedOrder.payment?.paymentRecords || selectedOrder.payment.paymentRecords.length === 0)
                              ? "Belum Ditentukan"
                              : formatPaymentMethodDisplayLabel(
                                  {
                                    metode: selectedOrder.payment?.metodePembayaran,
                                    namaBank: selectedOrder.payment?.namaBank,
                                    paymentMethodSnapshot: selectedOrder.payment?.paymentMethodSnapshot,
                                  },
                                  { fallback: "-" }
                                )}
                        </p>
                      </div>
                    </div>

                    {(selectedOrder.costCompletenessStatus === "PARTIAL_ESTIMATE" || !selectedOrder.isCostVerified) && (
                      <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <span className="font-semibold">Estimasi Biaya Sementara (Menunggu Verifikasi Samsat)</span>
                          <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">
                            Biaya Samsat pada order ini berstatus estimasi sementara. Biaya final akan disahkan setelah berkas diverifikasi di loket Samsat.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* KHUSUS BAYAR DI AWAL: VERIFIKASI & KOREKSI PEMBAYARAN */}
                    {selectedOrder.payment?.tipePembayaran === "Bayar di Awal" ? (
                      <div className="p-3.5 rounded-lg border border-primary/20 bg-primary/5 space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                            <FileCheck className="w-3.5 h-3.5 text-primary" />
                            Verifikasi Bukti & Nominal Pembayaran
                          </p>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${
                                selectedOrder.payment?.isPaymentVerified
                                  ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                                  : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                              }`}
                            >
                              {selectedOrder.payment?.isPaymentVerified ? "Terverifikasi" : "Belum Diverifikasi"}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setIsEditingPayment(!isEditingPayment)}
                              className="h-6 text-[11px] px-2 gap-1 border-primary/30 text-primary hover:bg-primary/10"
                            >
                              <Edit className="w-3 h-3" />
                              <span>{isEditingPayment ? "Tutup Form" : "Koreksi / Edit Nominal"}</span>
                            </Button>
                          </div>
                        </div>

                        {/* Bukti File Box */}
                        {selectedOrder.payment?.buktiPembayaran?.fileName ? (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-md bg-background/90 border border-primary/20">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <div className="w-9 h-9 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0 border border-primary/20">
                                {selectedOrder.payment.buktiPembayaran.fileType === "pdf" ? (
                                  <FileText className="w-5 h-5 text-rose-500" />
                                ) : (
                                  <FileUp className="w-5 h-5 text-primary" />
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-foreground truncate">
                                  {selectedOrder.payment.buktiPembayaran.fileName}
                                </p>
                                <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-1.5 mt-0.5">
                                  <span className="uppercase font-mono font-medium px-1 rounded bg-muted text-[10px]">
                                    {selectedOrder.payment.buktiPembayaran.fileType}
                                  </span>
                                  {selectedOrder.payment.buktiPembayaran.fileSize && (
                                    <span>• {selectedOrder.payment.buktiPembayaran.fileSize}</span>
                                  )}
                                  {selectedOrder.payment.buktiPembayaran.uploadedAt && (
                                    <span>• Diunggah {new Date(selectedOrder.payment.buktiPembayaran.uploadedAt).toLocaleDateString('id-ID')}</span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs gap-1 border-primary/40 text-primary hover:bg-primary/5"
                                onClick={() =>
                                  handleOpenPreview(
                                    selectedOrder.payment.buktiPembayaran.fileName,
                                    "Bukti Pembayaran",
                                    selectedOrder.payment.buktiPembayaran.fileUrl,
                                    selectedOrder.payment.buktiPembayaran.fileType,
                                    (selectedOrder.payment.buktiPembayaran as any)?.documentId
                                  )
                                }
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>{selectedOrder.payment.buktiPembayaran.fileType === "pdf" ? "Buka / View PDF" : "Preview Gambar"}</span>
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <div className="p-3 rounded-md bg-muted/40 border border-border text-xs text-muted-foreground flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                              <div className="flex items-center gap-2">
                                <Info className="w-4 h-4 text-primary shrink-0" />
                                <span>Bukti pembayaran belum dilampirkan (opsional). Anda dapat mengunggah bukti jika tersedia atau langsung memverifikasi nominal di bawah.</span>
                              </div>
                              <label className={cn("shrink-0", actionFeedback.isLoading(`m1-proof:${selectedOrder.orderNo}`) ? "pointer-events-none opacity-60" : "cursor-pointer")}>
                                <span className="inline-flex items-center justify-center h-7 px-2.5 rounded-md text-xs font-medium border border-border bg-background hover:bg-muted text-foreground gap-1.5 transition-colors shadow-xs">
                                  {actionFeedback.isLoading(`m1-proof:${selectedOrder.orderNo}`) ? (
                                    <>
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      Mengunggah...
                                    </>
                                  ) : (
                                    <>
                                      <Upload className="w-3.5 h-3.5" />
                                      Upload Bukti (Opsional)
                                    </>
                                  )}
                                </span>
                                <input
                                  type="file"
                                  accept=".pdf,.jpg,.jpeg,.png,.heic,.HEIC"
                                  disabled={actionFeedback.isLoading(`m1-proof:${selectedOrder.orderNo}`)}
                                  className="hidden"
                                  onChange={handleUploadStage1Proof}
                                />
                              </label>
                            </div>
                            <ActionInlineError
                              compact
                              actionKey={`m1-proof:${selectedOrder.orderNo}`}
                              error={actionFeedback.getError(`m1-proof:${selectedOrder.orderNo}`)}
                              onDismiss={() => actionFeedback.clearError(`m1-proof:${selectedOrder.orderNo}`)}
                            />
                          </div>
                        )}

                        {/* EDIT / VERIFY INTERFACE */}
                        {(isEditingPayment || !selectedOrder.payment?.isPaymentVerified) && (
                          <div className="p-3 rounded-lg border border-primary/20 bg-background space-y-3 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-foreground flex items-center gap-1.5">
                                <Banknote className="w-3.5 h-3.5 text-primary" />
                                {selectedOrder.payment?.isPaymentVerified ? "Koreksi Nominal Pembayaran Awal" : "Konfirmasi Nominal Pembayaran"}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    actionFeedback.clearError(`m1-verify-payment:${selectedOrder.orderNo}`);
                                    setEditPaymentAmount(String(selectedOrder.payment?.totalBiaya || selectedOrder.totalEstimasi || 0));
                                  }}
                                  className="text-[10px] text-primary hover:underline cursor-pointer"
                                >
                                  Sesuai Tagihan
                                </button>
                                {selectedOrder.payment?.nominalDibayarAwal !== undefined && (
                                  <>
                                    <span className="text-muted-foreground text-[10px]">•</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        actionFeedback.clearError(`m1-verify-payment:${selectedOrder.orderNo}`);
                                        setEditPaymentAmount(String(selectedOrder.payment?.nominalDibayarAwal || 0));
                                      }}
                                      className="text-[10px] text-primary hover:underline cursor-pointer"
                                    >
                                      Sesuai Diinput Klien
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>

                            <div className="space-y-1">
                              <Label className="text-[11px] font-medium text-foreground">
                                Nominal Pembayaran Terkonfirmasi (Rp) <span className="text-destructive">*</span>
                              </Label>
                              <div className="relative">
                                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 font-bold text-xs text-muted-foreground">
                                  Rp
                                </span>
                                <Input
                                  type="text"
                                  inputMode="numeric"
                                  value={editPaymentAmount ? Number(editPaymentAmount.replace(/[^0-9]/g, "")).toLocaleString("id-ID") : ""}
                                  onChange={(e) => {
                                    const raw = e.target.value.replace(/[^0-9]/g, "");
                                    actionFeedback.clearError(`m1-verify-payment:${selectedOrder.orderNo}`);
                                    setEditPaymentAmount(raw);
                                  }}
                                  className="pl-8 bg-background border-border h-8 text-xs font-mono font-bold max-w-sm"
                                  placeholder="0"
                                />
                              </div>
                            </div>

                            {/* Live calculation & diff banner */}
                            {(() => {
                              const currentParsed = parseFloat(editPaymentAmount.replace(/[^0-9]/g, "")) || 0;
                              const prevAmount = selectedOrder.payment?.nominalPembayaranAwalTerkonfirmasi ?? selectedOrder.payment?.nominalDibayarAwal ?? selectedOrder.payment?.dibayar ?? 0;
                              const totalTagihan = selectedOrder.payment?.totalBiaya || selectedOrder.totalEstimasi || 0;
                              const isChanged = currentParsed !== prevAmount;
                              const diffSisa = Math.max(0, totalTagihan - currentParsed);
                              const diffOver = Math.max(0, currentParsed - totalTagihan);

                              return (
                                <div className="space-y-2 pt-1">
                                  {isChanged && (
                                    <div className="p-2 rounded border border-primary/30 bg-primary/10 text-xs flex flex-wrap items-center justify-between gap-1.5">
                                      <div className="flex items-center gap-1.5 text-[11px]">
                                        <span className="text-muted-foreground">Perubahan:</span>
                                        <span className="font-mono line-through text-muted-foreground">
                                          Rp {prevAmount.toLocaleString("id-ID")}
                                        </span>
                                        <ArrowRight className="w-3 h-3 text-primary" />
                                        <span className="font-mono font-bold text-foreground">
                                          Rp {currentParsed.toLocaleString("id-ID")}
                                        </span>
                                      </div>
                                      <Badge variant="outline" className="text-[10px] bg-primary/20 text-primary border-primary/30">
                                        Perubahan Belum Disimpan
                                      </Badge>
                                    </div>
                                  )}

                                  <div className="p-2 rounded border border-border bg-muted/40 text-xs flex flex-wrap items-center justify-between gap-2">
                                    {currentParsed < totalTagihan ? (
                                      <div className="flex items-center gap-1.5 text-amber-700 dark:text-amber-400 text-[11px]">
                                        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                                        <span>
                                          Kurang Bayar: Sisa kewajiban Rp {diffSisa.toLocaleString("id-ID")} dicatat di Tagihan & Kurang/Belum Bayar.
                                        </span>
                                      </div>
                                    ) : currentParsed === totalTagihan ? (
                                      <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 text-[11px]">
                                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                                        <span>
                                          Lunas Pas: Pembayaran memenuhi 100% total tagihan estimasi (Rp {totalTagihan.toLocaleString("id-ID")}).
                                        </span>
                                      </div>
                                    ) : (
                                      <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-400 text-[11px]">
                                        <Info className="w-3.5 h-3.5 shrink-0 text-blue-600" />
                                        <span>
                                          Kelebihan Bayar: Rp {diffOver.toLocaleString("id-ID")}. Dialokasikan ke Cashback Terpending setelah penjemputan berkas selesai.
                                        </span>
                                      </div>
                                    )}

                                    <Button
                                      type="button"
                                      size="sm"
                                      disabled={isVerifyingPayment}
                                      onClick={() => handleSavePaymentVerificationAndCorrection()}
                                      className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1 ml-auto"
                                    >
                                      {isVerifyingPayment ? (
                                        <>
                                          <Loader2 className="w-3 h-3 animate-spin" />
                                          <span>Menyimpan...</span>
                                        </>
                                      ) : (
                                        <>
                                          <Check className="w-3 h-3" />
                                          <span>{selectedOrder.payment?.isPaymentVerified ? "Simpan Koreksi" : "Verifikasi & Simpan"}</span>
                                        </>
                                      )}
                                    </Button>
                                  </div>
                                  <ActionInlineError
                                    compact
                                    actionKey={`m1-verify-payment:${selectedOrder.orderNo}`}
                                    error={actionFeedback.getError(`m1-verify-payment:${selectedOrder.orderNo}`)}
                                    onRetry={() => handleSavePaymentVerificationAndCorrection()}
                                    isRetrying={isVerifyingPayment}
                                    onDismiss={() => actionFeedback.clearError(`m1-verify-payment:${selectedOrder.orderNo}`)}
                                  />
                                </div>
                              );
                            })()}
                          </div>
                        )}

                        {/* STATUS LABEL JIKA SUDAH TERVERIFIKASI & FORM TERTUTUP */}
                        {selectedOrder.payment?.isPaymentVerified && !isEditingPayment && (
                          <div className="p-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                              <span className="font-medium text-[11px]">
                                Terkonfirmasi Rp {(selectedOrder.payment?.nominalPembayaranAwalTerkonfirmasi ?? selectedOrder.payment?.dibayar ?? 0).toLocaleString('id-ID')} ({selectedOrder.payment.statusPembayaran}) oleh {selectedOrder.payment.paymentVerifiedBy || userName} ({selectedOrder.payment.paymentVerifiedAt ? new Date(selectedOrder.payment.paymentVerifiedAt).toLocaleDateString('id-ID') : "Hari ini"})
                              </span>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setIsEditingPayment(true)}
                              className="h-7 text-xs text-primary hover:bg-primary/10 gap-1 shrink-0"
                            >
                              <Edit className="w-3 h-3" />
                              <span>Ubah Nominal</span>
                            </Button>
                          </div>
                        )}

                        {/* RIWAYAT KOREKSI PEMBAYARAN (AUDIT TRAIL) */}
                        {selectedOrder.payment?.riwayatKoreksiPembayaran && selectedOrder.payment.riwayatKoreksiPembayaran.length > 0 && (
                          <div className="p-3 rounded-lg border border-border/80 bg-muted/20 space-y-2">
                            <p className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                              <History className="w-3.5 h-3.5 text-primary" />
                              Riwayat Koreksi Nominal Pembayaran:
                            </p>
                            <div className="space-y-1.5">
                              {selectedOrder.payment.riwayatKoreksiPembayaran.map((hist: any, hIdx: number) => (
                                <div
                                  key={hIdx}
                                  className="p-2 rounded border border-border/60 bg-background text-[11px] flex flex-wrap items-center justify-between gap-2"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-mono text-muted-foreground line-through">
                                      Rp {(hist.nominalLama || 0).toLocaleString("id-ID")}
                                    </span>
                                    <ArrowRight className="w-3 h-3 text-primary" />
                                    <span className="font-mono font-bold text-foreground">
                                      Rp {(hist.nominalBaru || 0).toLocaleString("id-ID")}
                                    </span>
                                    {hist.catatan && (
                                      <span className="text-muted-foreground ml-1.5 italic">({hist.catatan})</span>
                                    )}
                                  </div>
                                  <div className="text-muted-foreground text-[10px] flex items-center gap-1.5">
                                    <span>Oleh <strong className="text-foreground">{hist.admin}</strong></span>
                                    <span>•</span>
                                    <span>{new Date(hist.tanggal).toLocaleString("id-ID")}</span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="p-3 rounded-lg border border-border bg-muted/20 text-xs text-muted-foreground flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 text-primary shrink-0" />
                        <span>
                          Skema Bayar di Akhir: Pembayaran ditagihkan pada tahap serah terima berkas (Pengantaran/Diterima). Tidak memerlukan bukti pembayaran di Stage 1.
                        </span>
                      </div>
                    )}
                  </Card>
                </div>

                {/* 6. Dokumen Lama / Persyaratan Layanan (View Only di Stage 1) */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <h4 className="font-semibold text-sm text-foreground flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-primary" />
                      Dokumen Lama (Persyaratan Layanan)
                    </h4>
                    <span className="text-[11px] text-muted-foreground">
                      (View Only — hasil kiriman Customer Web / input awal)
                    </span>
                  </div>

                  <OrderDocumentListSection
                    items={resolvedOldDocuments}
                    mode="view"
                    orderNo={selectedOrder.orderNo}
                    emptyText="Belum ada berkas persyaratan yang diunggah."
                    onPreview={(doc) =>
                      handleOpenPreview(
                        doc.name,
                        doc.label,
                        doc.fileUrl,
                        doc.fileType,
                        doc.documentId
                      )
                    }
                  />
                </div>
              </div>
            )}
          </ScrollArea>

          <DialogFooter className="p-3 sm:p-4 border-t border-border bg-muted/10 shrink-0 flex flex-col gap-2.5">
            {selectedOrder && (
              <ActionInlineError
                actionKey={`m1-verify:${selectedOrder.orderNo}`}
                error={actionFeedback.getError(`m1-verify:${selectedOrder.orderNo}`)}
                onRetry={handleVerifyOrder}
                isRetrying={isVerifyingPayment || actionFeedback.isLoading(`m1-verify:${selectedOrder.orderNo}`)}
                onDismiss={() => actionFeedback.clearError(`m1-verify:${selectedOrder.orderNo}`)}
                className="w-full"
              />
            )}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 w-full">
              <div>
                {selectedOrder && isStage1OrderVerified(selectedOrder) ? (
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">
                    Order telah diverifikasi{selectedOrder.stage1VerifiedBy || selectedOrder.verifiedBy ? ` oleh ${selectedOrder.stage1VerifiedBy || selectedOrder.verifiedBy}` : ""}. Gunakan tombol &quot;Lanjut&quot; pada tabel Stage 1 untuk memajukan order.
                  </p>
                ) : selectedOrder?.payment?.tipePembayaran === "Bayar di Awal" && !selectedOrder?.payment?.isPaymentVerified ? (
                  <p className="text-[11px] text-muted-foreground font-medium">
                    Klik &quot;Verifikasi&quot; untuk mengonfirmasi nominal pembayaran dan memverifikasi order pada Stage 1.
                  </p>
                ) : null}
              </div>

              <div className="flex flex-col-reverse sm:flex-row items-center gap-2 w-full sm:w-auto">
                <Button
                  variant="outline"
                  disabled={isVerifyingPayment || isAdvancing || actionFeedback.isAnyLoading("m1-")}
                  onClick={() => setIsVerifyWorkspaceOpen(false)}
                  className="w-full sm:w-auto"
                >
                  Tutup
                </Button>
                {canManage(1) && (
                  <Button
                    onClick={handleVerifyOrder}
                    disabled={
                      isVerifyingPayment ||
                      isAdvancing ||
                      isStage1OrderVerified(selectedOrder) ||
                      actionFeedback.isAnyLoading("m1-")
                    }
                    className="gap-2 w-full sm:w-auto"
                  >
                    {(isVerifyingPayment || Boolean(selectedOrder && actionFeedback.isLoading(`m1-verify:${selectedOrder.orderNo}`))) ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Memverifikasi...
                      </>
                    ) : isStage1OrderVerified(selectedOrder) ? (
                      <>
                        <CheckCircle className="w-4 h-4" />
                        Sudah Diverifikasi ✓
                      </>
                    ) : (
                      <>
                        <CheckCircle className="w-4 h-4" />
                        Verifikasi
                      </>
                    )}
                  </Button>
                )}
              </div>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* 2. OPERATIONAL WORKSPACE: PENJADWALAN                    */}
      {/* ======================================================== */}
      <Dialog
        open={isScheduleWorkspaceOpen}
        onOpenChange={(open) => {
          if (!open && (actionFeedback.isAnyLoading("m2-") || isAdvancing)) return;
          setIsScheduleWorkspaceOpen(open);
        }}
      >
        <DialogContent className="w-full sm:max-w-2xl lg:max-w-3xl max-h-[90dvh] bg-card text-card-foreground p-0 overflow-hidden flex flex-col">
          <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border bg-muted/20 shrink-0">
            <div className="flex items-center justify-between">
              <Badge status={2} className="text-xs">
                Stage 2 — Penjadwalan Jemput
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">{selectedOrder?.nopol}</span>
            </div>
            <DialogTitle className="text-base sm:text-lg font-semibold text-foreground mt-1">
              Atur Jadwal Penjemputan — {selectedOrder?.orderNo}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Tinjau konteks lokasi pengambilan dokumen sebelum menugaskan messenger
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 p-4 sm:p-5 overflow-y-auto">
            {selectedOrder && (
              <div className="space-y-4 text-xs">
                {/* Order Context Banner */}
                <div className="p-3.5 sm:p-4 rounded-lg bg-muted/30 border border-border space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Konteks Order & Lokasi Jemput
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <p className="text-muted-foreground">Nama Customer</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.customer}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{selectedOrder.nomorHP}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Jenis Pengurusan</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.layanan}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Kendaraan & Nomor Polisi</p>
                      <p className="font-mono text-foreground font-semibold mt-0.5">{selectedOrder.nopol}</p>
                      <p className="text-muted-foreground text-[11px]">{selectedOrder.jenisKendaraan} ({selectedOrder.tahunKendaraan})</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Samsat</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.wilayahSamsatAsal}</p>
                    </div>
                  </div>
                  <Separator />
                  <div>
                    <p className="text-muted-foreground font-medium">Alamat Penjemputan Dokumen:</p>
                    <p className="text-foreground font-medium mt-0.5 flex items-start gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                      <span>{selectedOrder.detailAlamatPengambilan} (Domisili: {selectedOrder.domisiliPengambilan})</span>
                    </p>
                  </div>
                </div>

                {/* Scheduling Fields */}
                <Card className="p-3.5 sm:p-4 border border-border bg-card space-y-4">
                  <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-primary" />
                    Konfigurasi Penjemputan
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-foreground">Tanggal Jemput Dokumen</Label>
                      <Input
                        type="date"
                        value={scheduleData.tanggalJemput}
                        onChange={(e) => {
                          actionFeedback.clearByPrefix("m2-");
                          setScheduleData({ ...scheduleData, tanggalJemput: e.target.value });
                        }}
                        className="bg-input-background h-9 text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-foreground">Tugaskan Messenger</Label>
                      <Select
                        value={scheduleData.messenger}
                        onValueChange={(val) => {
                          actionFeedback.clearByPrefix("m2-");
                          setMessengerAmbiguityNotice((prev) => ({ ...prev, stage2: null }));
                          setScheduleData({ ...scheduleData, messenger: val });
                        }}
                        disabled={isKaryawanLoading || activeMessengers.length === 0}
                      >
                        <SelectTrigger className="bg-input-background h-9 text-xs">
                          <SelectValue placeholder={
                            isKaryawanLoading
                              ? "Memuat daftar messenger..."
                              : karyawanError
                                ? "Gagal memuat messenger"
                                : activeMessengers.length === 0
                                  ? "Tidak ada messenger aktif"
                                  : "Pilih Messenger Penjemput..."
                          } />
                        </SelectTrigger>
                        <SelectContent className="z-[100]">
                          {isKaryawanLoading ? (
                            <div className="p-3 text-center text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Memuat data messenger...
                            </div>
                          ) : karyawanError ? (
                            <div className="p-3 text-center text-xs text-destructive space-y-1">
                              <p>Gagal memuat messenger dari server.</p>
                              <button
                                type="button"
                                onClick={(e) => { e.preventDefault(); refreshKaryawan?.(); }}
                                className="text-[11px] underline text-primary hover:text-primary/80 font-medium inline-flex items-center gap-1"
                              >
                                <RefreshCw className="w-3 h-3" /> Coba Lagi
                              </button>
                            </div>
                          ) : activeMessengers.length === 0 ? (
                            <div className="p-3 text-center text-xs text-muted-foreground">
                              Tidak ada messenger aktif tersedia
                            </div>
                          ) : (
                            activeMessengers.map((m) => (
                              <SelectItem key={m.id || m.nama} value={m.id || m.nama} className="text-xs">
                                <div className="flex items-center justify-between w-full gap-2">
                                  <span className="font-medium text-foreground">{m.nama}</span>
                                  <span className="text-[11px] text-muted-foreground font-mono">{m.id}</span>
                                </div>
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      {messengerAmbiguityNotice.stage2 && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1.5 mt-1">
                          {messengerAmbiguityNotice.stage2}
                        </p>
                      )}
                      {karyawanError && (
                        <p className="text-[11px] text-destructive flex items-center justify-between mt-1">
                          <span>Gagal memuat messenger: {karyawanError}</span>
                          <button
                            type="button"
                            onClick={() => refreshKaryawan?.()}
                            className="text-[11px] underline text-primary hover:text-primary/80 font-medium flex items-center gap-1"
                          >
                            <RefreshCw className="w-3 h-3" /> Retry
                          </button>
                        </p>
                      )}
                    </div>
                  </div>
                </Card>
              </div>
            )}
          </ScrollArea>

          <DialogFooter className="p-3 sm:p-4 border-t border-border bg-muted/10 shrink-0 flex flex-col gap-2.5">
            {selectedOrder && (
              <ActionInlineError
                actionKey={`m2-save:${selectedOrder.orderNo}`}
                error={actionFeedback.getError(`m2-save:${selectedOrder.orderNo}`)}
                onRetry={handleSaveScheduleOnly}
                isRetrying={actionFeedback.isLoading(`m2-save:${selectedOrder.orderNo}`)}
                onDismiss={() => actionFeedback.clearError(`m2-save:${selectedOrder.orderNo}`)}
                className="w-full"
              />
            )}
            <div className="flex flex-col-reverse sm:flex-row gap-2 justify-end w-full">
              <Button
                variant="outline"
                onClick={() => setIsScheduleWorkspaceOpen(false)}
                disabled={isAdvancing || actionFeedback.isAnyLoading("m2-")}
                className="w-full sm:w-auto"
              >
                {canManage(2) ? "Batal" : "Tutup"}
              </Button>
              {canManage(2) && (
                <Button
                  onClick={handleSaveScheduleOnly}
                  disabled={actionFeedback.isAnyLoading("m2-") || isAdvancing || isKaryawanLoading || activeMessengers.length === 0 || !scheduleData.messenger || !resolveMessengerBySelectionValue(activeMessengers, scheduleData.messenger)}
                  className="gap-1.5 w-full sm:w-auto font-medium bg-primary text-primary-foreground"
                >
                  {selectedOrder && actionFeedback.isLoading(`m2-save:${selectedOrder.orderNo}`) ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Menyimpan...
                    </>
                  ) : (
                    <>
                      <Calendar className="w-4 h-4" />
                      Simpan Jadwal
                    </>
                  )}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* 3. OPERATIONAL WORKSPACE: VERIFIKASI DOKUMEN             */}
      {/* ======================================================== */}
      <Dialog
        open={isDocVerificationWorkspaceOpen}
        onOpenChange={(open) => {
          if (!open && (actionFeedback.isAnyLoading("m3-") || isAdvancing)) return;
          setIsDocVerificationWorkspaceOpen(open);
        }}
      >
        <DialogContent className="w-full sm:max-w-2xl lg:max-w-3xl max-h-[90dvh] bg-card text-card-foreground p-0 overflow-hidden flex flex-col">
          <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border bg-muted/20 shrink-0">
            <div className="flex items-center justify-between">
              <Badge status={3} className="text-xs">
                Stage 3 — Verifikasi Dokumen Fisik
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">{selectedOrder?.nopol}</span>
            </div>
            <DialogTitle className="text-base sm:text-lg font-semibold text-foreground mt-1">
              Verifikasi & Upload Dokumen — {selectedOrder?.orderNo}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Pastikan berkas fisik yang diterima lengkap, terbaca jelas, dan siap diproses ke Samsat
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 p-4 sm:p-5 overflow-y-auto">
            {selectedOrder && (
              <div className="space-y-5 text-xs">
                {/* Context Strip */}
                <div className="p-3 rounded-lg bg-muted/30 border border-border flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <User className="w-4 h-4 text-primary" />
                    <div>
                      <p className="font-medium text-foreground">{selectedOrder.customer}</p>
                      <p className="text-[11px] text-muted-foreground">{selectedOrder.layanan} • {selectedOrder.nopol}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-muted-foreground text-[11px]">Messenger Penjemput</p>
                    <p className="font-medium text-foreground">
                      {selectedOrder.messenger || "Belum Ditugaskan"}
                      {selectedOrder.assignedMessengerId && (
                        <span className="ml-1.5 font-mono text-[11px] text-muted-foreground">
                          ({selectedOrder.assignedMessengerId})
                        </span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Laporan Lapangan Messenger */}
                {(selectedOrder.pickupProof || selectedOrder.messengerTaskNotes) && (
                  <div className="p-3 rounded-lg border border-border bg-muted/20 space-y-2 text-xs">
                    {(selectedOrder.pickupProof?.notes || selectedOrder.messengerTaskNotes || selectedOrder.pickupProof?.photoProofUrl) && (
                      <div className="p-2.5 rounded bg-emerald-500/10 border border-emerald-500/20 text-emerald-900 dark:text-emerald-200 space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                            <Truck className="w-3.5 h-3.5" />
                            Catatan & Bukti dari Messenger ({selectedOrder.messenger || "Messenger"}):
                          </span>
                          {selectedOrder.pickupProof?.completedAt && (
                            <span className="text-[10px] text-muted-foreground">
                              {new Date(selectedOrder.pickupProof.completedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })} WIB
                            </span>
                          )}
                        </div>
                        {(selectedOrder.pickupProof?.notes || selectedOrder.messengerTaskNotes) && (
                          <p className="italic bg-card/60 p-2 rounded border border-border/50 text-foreground">
                            "{selectedOrder.pickupProof?.notes || selectedOrder.messengerTaskNotes}"
                          </p>
                        )}
                        {selectedOrder.pickupProof?.photoProofUrl && (
                          <div className="flex items-center gap-2 pt-1">
                            <img
                              src={selectedOrder.pickupProof.photoProofUrl}
                              alt="Bukti Penjemputan"
                              className="w-12 h-12 object-cover rounded-md border border-border"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs"
                              onClick={() => handleOpenPreview("Bukti Penjemputan", "Foto Bukti Penjemputan Messenger", selectedOrder.pickupProof?.photoProofUrl, "image")}
                            >
                              <Eye className="w-3.5 h-3.5 mr-1" />
                              Lihat Foto Bukti Jemput
                            </Button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Section Dokumen Lama (Upload + View Konsisten sesuai Persyaratan Layanan) */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-primary" />
                      Dokumen Lama (Persyaratan Layanan &amp; Lampiran Klien)
                    </h4>
                    <span className="text-[11px] text-muted-foreground">
                      Pusat unggah &amp; verifikasi dokumen persyaratan sesuai jenis layanan order
                    </span>
                  </div>

                  <OrderDocumentListSection
                    items={resolvedOldDocuments}
                    mode="upload"
                    allowUpload={true}
                    allowRemove={false}
                    orderNo={selectedOrder.orderNo}
                    actionKeyPrefix="m3-doc"
                    actionFeedback={actionFeedback}
                    onPreview={(doc) =>
                      handleOpenPreview(
                        doc.name,
                        doc.label,
                        doc.fileUrl,
                        doc.fileType,
                        doc.documentId
                      )
                    }
                    onUploadFile={(key, label, file) => handleDocUpload(key, label, file)}
                  />
                </div>
              </div>
            )}
          </ScrollArea>

          <DialogFooter className="p-3 sm:p-4 border-t border-border bg-muted/10 shrink-0 flex flex-col gap-2.5">
            {selectedOrder && (
              <ActionInlineError
                actionKey={`m3-advance:${selectedOrder.orderNo}`}
                error={actionFeedback.getError(`m3-advance:${selectedOrder.orderNo}`)}
                onDismiss={() => actionFeedback.clearError(`m3-advance:${selectedOrder.orderNo}`)}
                className="w-full"
              />
            )}
            <div className="flex flex-col-reverse sm:flex-row gap-2 justify-end w-full">
              <Button
                variant="outline"
                disabled={actionFeedback.isAnyLoading("m3-") || isAdvancing}
                onClick={() => setIsDocVerificationWorkspaceOpen(false)}
                className="w-full sm:w-auto"
              >
                {canManage(3) ? "Batal" : "Tutup"}
              </Button>
              {canManage(3) && (
                <Button
                  onClick={handleVerifyDocuments}
                  disabled={actionFeedback.isAnyLoading("m3-") || isAdvancing}
                  className="gap-2 w-full sm:w-auto"
                >
                  <CheckCircle className="w-4 h-4" />
                  Verifikasi & Lanjut ke Samsat
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* 4. OPERATIONAL WORKSPACE: PROSES SAMSAT                  */}
      {/* ======================================================== */}
      <Dialog open={isSamsatProgressDialogOpen} onOpenChange={setIsSamsatProgressDialogOpen}>
        <DialogContent className="w-full sm:max-w-2xl lg:max-w-4xl max-h-[90dvh] bg-card text-card-foreground p-0 overflow-hidden flex flex-col">
          <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border bg-muted/20 shrink-0">
            <div className="flex items-center justify-between">
              <Badge status={4} className="text-xs">
                Stage 4 — Proses Samsat (Progress Tracking)
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">{selectedOrder?.nopol}</span>
            </div>
            <DialogTitle className="text-base sm:text-lg font-semibold text-foreground mt-1">
              Tracking Real-time Proses Samsat — {selectedOrder?.orderNo}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Status tahapan dipantau langsung dari operasional messenger di kantor Samsat (View-Only)
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 p-4 sm:p-5 overflow-y-auto">
            {selectedOrder && (() => {
              const mergedComponents = buildMergedSamsatComponentsForTask(selectedOrder);
              const processes: any[] = mergedComponents.map((c) => ({
                id: c.componentId,
                code: c.code,
                name: c.name,
                category: c.category || "Komponen Samsat",
                status:
                  c.status === "COMPLETED"
                    ? "Selesai"
                    : c.status === "IN_PROGRESS"
                    ? "Sedang Diproses"
                    : c.status === "WAITING"
                    ? "Menunggu"
                    : "Belum Diproses",
                completedAt: c.completedAt,
                basePrice: c.masterPrice || c.nominal || 0,
                actualCost: c.actualOrderPrice ?? c.nominal ?? 0,
                waitingReason: c.waitingReason,
                estimatedDurationMinutes: c.estimatedDurationMinutes,
                isCustomDuration: c.isCustomDuration,
                customDurationDays: c.customDurationDays,
                estimatedCompletedAt: c.estimatedCompletedAt,
              }));

              const completedProcesses = processes.filter((p: any) => p.status === "Selesai");
              const inProgressProcess = processes.find((p: any) => p.status === "Sedang Diproses");
              const waitingProcesses = processes.filter((p: any) => p.status === "Menunggu");
              const pendingProcesses = processes.filter((p: any) => p.status === "Belum Diproses");
              const completionPercent = processes.length > 0 ? Math.round((completedProcesses.length / processes.length) * 100) : 0;

              const formatWaitDuration = (proc: any) => {
                if (proc.isCustomDuration && proc.customDurationDays) {
                  return `${proc.customDurationDays} Hari`;
                }
                if (proc.estimatedDurationMinutes) {
                  const mins = Number(proc.estimatedDurationMinutes);
                  if (mins >= 1440) {
                    const days = Math.floor(mins / 1440);
                    return `${days} Hari`;
                  }
                  if (mins >= 60) {
                    const hours = Math.floor(mins / 60);
                    const remMins = mins % 60;
                    return remMins > 0 ? `${hours} Jam ${remMins} Menit` : `${hours} Jam`;
                  }
                  return `${mins} Menit`;
                }
                if (proc.estimatedCompletedAt) {
                  try {
                    const d = new Date(proc.estimatedCompletedAt);
                    return `Hingga ${d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB`;
                  } catch {
                    return "Durasi menunggu aktif";
                  }
                }
                return "Durasi belum ditentukan";
              };

              return (
                <div className="space-y-4 sm:space-y-5 text-xs">
                  {/* Context & Estimasi Awal */}
                  <div className="p-3.5 sm:p-4 rounded-lg bg-muted/30 border border-border space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <p className="text-muted-foreground">Nama Customer</p>
                        <p className="font-medium text-foreground mt-0.5">{selectedOrder.customer}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Nomor Polisi</p>
                        <p className="font-mono text-foreground font-semibold mt-0.5">{selectedOrder.nopol}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Jenis Pengurusan</p>
                        <p className="font-medium text-foreground mt-0.5">{selectedOrder.layanan}</p>
                      </div>
                      <div>
                        <p className="text-muted-foreground">Petugas Messenger</p>
                        <p className="font-medium text-primary mt-0.5">{selectedOrder.samsatMessengerNama || selectedOrder.samsatMessenger || selectedOrder.messenger || "Belum ditugaskan"}</p>
                      </div>
                    </div>

                    <Separator />

                    {/* Progress Bar & Counter */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between items-center text-xs">
                        <span className="font-medium text-foreground">
                          Progress Keseluruhan: {completedProcesses.length} dari {processes.length} Tahapan Selesai
                        </span>
                        <span className="font-mono font-semibold text-primary">{completionPercent}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full bg-primary transition-all duration-300 rounded-full"
                          style={{ width: `${completionPercent}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Catatan Instruksi Samsat & Laporan Messenger */}
                  {(selectedOrder.catatanSamsat || selectedOrder.messengerTaskNotes || selectedOrder.samsatPickupNotes) && (
                    <div className="p-3.5 rounded-lg border border-border bg-muted/20 space-y-2 text-xs">
                      {selectedOrder.catatanSamsat && (
                        <div className="p-2.5 rounded bg-blue-500/10 border border-blue-500/20 text-blue-900 dark:text-blue-200">
                          <span className="font-semibold block text-[11px] text-blue-700 dark:text-blue-300">
                            Instruksi Samsat dari Admin Kantor:
                          </span>
                          <p className="mt-0.5 whitespace-pre-wrap">{selectedOrder.catatanSamsat}</p>
                        </div>
                      )}
                      {(selectedOrder.samsatPickupNotes || selectedOrder.messengerTaskNotes) && (
                        <div className="p-2.5 rounded bg-purple-500/10 border border-purple-500/20 text-purple-900 dark:text-purple-200">
                          <span className="font-semibold block text-[11px] text-purple-700 dark:text-purple-300">
                            Catatan Lapangan dari Messenger Samsat:
                          </span>
                          <p className="mt-0.5 whitespace-pre-wrap italic">"{selectedOrder.samsatPickupNotes || selectedOrder.messengerTaskNotes}"</p>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Highlight Biaya Tambahan Dilaporkan Messenger */}
                  {selectedOrder.additionalProcesses && selectedOrder.additionalProcesses.length > 0 && (
                    <Card className="p-3.5 bg-amber-500/10 border border-amber-500/30 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-xs text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                          <AlertTriangle className="w-4 h-4 text-amber-500" />
                          Proses & Biaya Tambahan Dilaporkan Messenger ({selectedOrder.additionalProcesses.length})
                        </span>
                        <Badge status="warning" className="text-[10px]">DILAPORKAN_MENUNGGU_REVIEW</Badge>
                      </div>
                      <div className="space-y-1.5">
                        {selectedOrder.additionalProcesses.map((ap: any) => (
                          <div
                            key={ap.id}
                            className="p-2.5 rounded-md bg-background/80 border border-border flex items-center justify-between text-xs"
                          >
                            <div>
                              <p className="font-medium text-foreground">{ap.name}</p>
                              {ap.notes && <p className="text-[11px] text-muted-foreground">{ap.notes}</p>}
                              <p className="text-[10px] text-muted-foreground font-mono mt-0.5">Dilaporkan: {ap.reportedAt || "-"}</p>
                            </div>
                            <div className="text-right shrink-0">
                              <span className="font-mono font-semibold text-amber-600 dark:text-amber-400">
                                Rp {Number(ap.estimatedCost || 0).toLocaleString('id-ID')}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  )}

                  {/* Highlight Tahapan Sedang Menunggu (WAITING) */}
                  {waitingProcesses.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold text-xs text-amber-700 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-amber-500 animate-spin" />
                          Tahapan Menunggu Proses Samsat ({waitingProcesses.length})
                        </h4>
                        <Badge status="warning" className="text-[10px]">MENUNGGU / TERTUNDA</Badge>
                      </div>
                      <div className="space-y-2">
                        {waitingProcesses.map((proc: any) => (
                          <Card
                            key={proc.id}
                            className="p-3.5 bg-amber-500/10 border border-amber-500/30 space-y-2.5 text-xs text-left"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                              <div className="flex items-center gap-2">
                                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                                <span className="font-bold text-foreground text-xs sm:text-sm">{proc.name}</span>
                                {proc.category && (
                                  <Badge variant="outline" className="text-[10px] text-muted-foreground">
                                    {proc.category}
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <Badge className="bg-amber-600 text-white font-semibold text-[10px] px-2.5 py-0.5">
                                  Durasi Menunggu: {formatWaitDuration(proc)}
                                </Badge>
                              </div>
                            </div>

                            <div className="p-2.5 rounded-lg bg-background/80 border border-amber-500/20 grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                              <div>
                                <span className="text-[10px] text-muted-foreground block font-medium">Estimasi Waktu Selesai:</span>
                                <span className="font-semibold text-foreground">
                                  {proc.estimatedCompletedAt ? (
                                    `${new Date(proc.estimatedCompletedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })} WIB (${new Date(proc.estimatedCompletedAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })})`
                                  ) : (
                                    `Durasi: ${formatWaitDuration(proc)}`
                                  )}
                                </span>
                              </div>
                              <div>
                                <span className="text-[10px] text-muted-foreground block font-medium">Alasan Menunggu (Laporan Lapangan):</span>
                                <span className="font-medium text-amber-900 dark:text-amber-200">
                                  {proc.waitingReason || "Tidak ada catatan khusus"}
                                </span>
                              </div>
                            </div>
                          </Card>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Highlight Tahapan Sedang Berjalan */}
                  {inProgressProcess ? (
                    <Card className="p-3.5 bg-blue-500/10 border border-blue-500/30 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-blue-500/20 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 animate-pulse">
                          <Clock className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium">Sedang Diproses Saat Ini:</p>
                          <p className="text-sm font-semibold text-foreground">
                            {inProgressProcess.category} — {inProgressProcess.name}
                          </p>
                        </div>
                      </div>
                      <Badge status="info" className="shrink-0 animate-pulse">
                        In Progress
                      </Badge>
                    </Card>
                  ) : processes.length === 0 ? (
                    <Card className="p-3 bg-muted/20 border border-border flex items-center gap-2">
                      <Info className="w-4 h-4 text-muted-foreground shrink-0" />
                      <span className="font-medium text-muted-foreground text-xs">
                        Tidak ada komponen loket Samsat khusus pada order ini. Messenger dapat menambahkan biaya atau komponen lapangan jika diperlukan.
                      </span>
                    </Card>
                  ) : completedProcesses.length === processes.length ? (
                    <Card className="p-3 bg-emerald-500/10 border border-emerald-500/30 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span className="font-medium text-foreground text-xs">
                        Seluruh proses Samsat pada berkas ini telah tuntas diselesaikan oleh messenger!
                      </span>
                    </Card>
                  ) : null}

                  {/* 1. Tahapan yang Sudah Selesai (Di Posisi Paling Atas dengan Checkmark) */}
                  <div className="space-y-2.5">
                    <h4 className="font-semibold text-xs text-foreground uppercase tracking-wider flex items-center justify-between">
                      <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                        <CheckCircle className="w-3.5 h-3.5" />
                        Tahapan Samsat Selesai ({completedProcesses.length})
                      </span>
                      <span className="text-[11px] text-muted-foreground font-normal">Diurutkan teratas</span>
                    </h4>

                    {completedProcesses.length > 0 ? (
                      <div className="space-y-1.5">
                        {completedProcesses.map((proc: any) => (
                          <div
                            key={proc.id}
                            className="p-3 rounded-lg border border-emerald-500/20 bg-emerald-500/5 flex items-center justify-between text-xs"
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                                <Check className="w-3 h-3" />
                              </div>
                              <div>
                                <span className="font-semibold text-foreground">{proc.name}</span>
                                <span className="text-[11px] text-muted-foreground ml-2">({proc.category})</span>
                              </div>
                            </div>
                            <div className="flex items-center gap-3 shrink-0 font-mono text-[11px]">
                              {proc.completedAt && (
                                <span className="text-muted-foreground">Pukul {proc.completedAt} WIB</span>
                              )}
                              <Badge status="success">Selesai</Badge>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-muted-foreground text-xs italic p-3 bg-muted/20 rounded border border-border">
                        Belum ada tahapan yang diselesaikan.
                      </p>
                    )}
                  </div>

                  {/* 2. Tahapan Berikutnya / Menunggu */}
                  {pendingProcesses.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="font-semibold text-xs text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5" />
                        Tahapan Menunggu Antrean Loket ({pendingProcesses.length})
                      </h4>
                      <div className="space-y-1.5">
                        {pendingProcesses.map((proc: any) => (
                          <div
                            key={proc.id}
                            className="p-3 rounded-lg border border-border bg-muted/10 flex items-center justify-between text-xs opacity-70"
                          >
                            <div className="flex items-center gap-2.5">
                              <div className="w-5 h-5 rounded-full border border-muted-foreground/30 flex items-center justify-center shrink-0">
                                <span className="w-1.5 h-1.5 rounded-full bg-muted-foreground" />
                              </div>
                              <div>
                                <span className="font-medium text-foreground">{proc.name}</span>
                                <span className="text-[11px] text-muted-foreground ml-2">({proc.category})</span>
                              </div>
                            </div>
                            <Badge status="neutral" className="text-[10px]">
                              Menunggu
                            </Badge>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}
          </ScrollArea>

          <DialogFooter className="p-3 sm:p-4 border-t border-border bg-muted/10 shrink-0 flex flex-col gap-2.5">
            {selectedOrder && (
              <ActionInlineError
                actionKey={`m4-advance:${selectedOrder.orderNo}`}
                error={actionFeedback.getError(`m4-advance:${selectedOrder.orderNo}`)}
                onDismiss={() => actionFeedback.clearError(`m4-advance:${selectedOrder.orderNo}`)}
                className="w-full"
              />
            )}
            <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end w-full">
              <Button variant="outline" onClick={() => setIsSamsatProgressDialogOpen(false)} className="w-full sm:w-auto">
                Tutup
              </Button>
              {canManage(4) && selectedOrder?.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor" && (
                <Button
                  disabled={isAdvancing}
                  onClick={handleAdvanceFromSamsat}
                  className="gap-2 w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                >
                  <ArrowRight className="w-4 h-4" />
                  Lanjut ke Verifikasi Biaya Final
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* 4a. OPERATIONAL WORKSPACE: JADWALKAN PROSES SAMSAT      */}
      {/* ======================================================== */}
      <Dialog
        open={isSamsatScheduleModalOpen}
        onOpenChange={(open) => {
          if (!open && actionFeedback.isAnyLoading("m4a-")) return;
          setIsSamsatScheduleModalOpen(open);
        }}
      >
        <DialogContent className="w-full sm:max-w-2xl lg:max-w-3xl max-h-[90dvh] bg-card text-card-foreground p-0 overflow-hidden flex flex-col">
          <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border bg-muted/20 shrink-0">
            <div className="flex items-center justify-between">
              <Badge status={4} className="text-xs">
                Stage 4 — Penjadwalan Proses Samsat
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">{selectedOrder?.nopol}</span>
            </div>
            <DialogTitle className="text-base sm:text-lg font-semibold text-foreground mt-1">
              Jadwalkan Proses Samsat — {selectedOrder?.orderNo}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Tentukan tanggal mulai proses dan pilih messenger yang bertanggung jawab di kantor Samsat
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 p-4 sm:p-5 overflow-y-auto">
            {selectedOrder && (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 sm:p-4 rounded-lg bg-muted/30 border border-border space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Konteks Order & Samsat Tujuan
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <p className="text-muted-foreground">Nama Customer</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.customer}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{selectedOrder.nomorHP}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Jenis Pengurusan</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.layanan}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Kendaraan & Nomor Polisi</p>
                      <p className="font-mono text-foreground font-semibold mt-0.5">{selectedOrder.nopol}</p>
                      <p className="text-muted-foreground text-[11px]">{selectedOrder.jenisKendaraan} ({selectedOrder.tahunKendaraan})</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Wilayah Samsat</p>
                      <p className="font-medium text-foreground mt-0.5">
                        {selectedOrder.wilayahSamsatAsal} {selectedOrder.wilayahSamsatTujuan ? `→ ${selectedOrder.wilayahSamsatTujuan}` : ""}
                      </p>
                    </div>
                  </div>
                </div>

                <Card className="p-3.5 sm:p-4 border border-border bg-card space-y-4">
                  <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-primary" />
                    Konfigurasi Penugasan Samsat
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-foreground">Tanggal Mulai Proses Samsat</Label>
                      <Input
                        type="date"
                        value={samsatScheduleData.tanggalProsesSamsat}
                        onChange={(e) => {
                          actionFeedback.clearByPrefix("m4a-");
                          setSamsatScheduleData({ ...samsatScheduleData, tanggalProsesSamsat: e.target.value });
                        }}
                        className="bg-input-background h-9 text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-foreground">Tugaskan Messenger Samsat</Label>
                      <Select
                        value={samsatScheduleData.samsatMessenger}
                        onValueChange={(val) => {
                          actionFeedback.clearByPrefix("m4a-");
                          setMessengerAmbiguityNotice((prev) => ({ ...prev, stage4a: null }));
                          setSamsatScheduleData({ ...samsatScheduleData, samsatMessenger: val });
                        }}
                        disabled={isKaryawanLoading || activeMessengers.length === 0}
                      >
                        <SelectTrigger className="bg-input-background h-9 text-xs">
                          <SelectValue placeholder={
                            isKaryawanLoading
                              ? "Memuat daftar messenger..."
                              : karyawanError
                                ? "Gagal memuat messenger"
                                : activeMessengers.length === 0
                                  ? "Tidak ada messenger aktif"
                                  : "Pilih Messenger Samsat..."
                          } />
                        </SelectTrigger>
                        <SelectContent className="z-[100]">
                          {isKaryawanLoading ? (
                            <div className="p-3 text-center text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Memuat data messenger...
                            </div>
                          ) : karyawanError ? (
                            <div className="p-3 text-center text-xs text-destructive space-y-1">
                              <p>Gagal memuat messenger dari server.</p>
                              <button
                                type="button"
                                onClick={(e) => { e.preventDefault(); refreshKaryawan?.(); }}
                                className="text-[11px] underline text-primary hover:text-primary/80 font-medium inline-flex items-center gap-1"
                              >
                                <RefreshCw className="w-3 h-3" /> Coba Lagi
                              </button>
                            </div>
                          ) : activeMessengers.length === 0 ? (
                            <div className="p-3 text-center text-xs text-muted-foreground">
                              Tidak ada messenger aktif tersedia
                            </div>
                          ) : (
                            activeMessengers.map((m) => (
                              <SelectItem key={m.id || m.nama} value={m.id || m.nama} className="text-xs">
                                <div className="flex items-center justify-between w-full gap-2">
                                  <span className="font-medium text-foreground">{m.nama}</span>
                                  <span className="text-[11px] text-muted-foreground font-mono">{m.id}</span>
                                </div>
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      {messengerAmbiguityNotice.stage4a && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1.5 mt-1">
                          {messengerAmbiguityNotice.stage4a}
                        </p>
                      )}
                      {karyawanError && (
                        <p className="text-[11px] text-destructive flex items-center justify-between mt-1">
                          <span>Gagal memuat messenger: {karyawanError}</span>
                          <button
                            type="button"
                            onClick={() => refreshKaryawan?.()}
                            className="text-[11px] underline text-primary hover:text-primary/80 font-medium flex items-center gap-1"
                          >
                            <RefreshCw className="w-3 h-3" /> Retry
                          </button>
                        </p>
                      )}
                    </div>
                  </div>
                </Card>
              </div>
            )}
          </ScrollArea>

          <DialogFooter className="p-3 sm:p-4 border-t border-border bg-muted/10 shrink-0 flex flex-col gap-2.5">
            {selectedOrder && (
              <ActionInlineError
                actionKey={`m4a-save:${selectedOrder.orderNo}`}
                error={actionFeedback.getError(`m4a-save:${selectedOrder.orderNo}`)}
                onRetry={handleSaveSamsatSchedule}
                isRetrying={actionFeedback.isLoading(`m4a-save:${selectedOrder.orderNo}`)}
                onDismiss={() => actionFeedback.clearError(`m4a-save:${selectedOrder.orderNo}`)}
                className="w-full"
              />
            )}
            <div className="flex flex-col-reverse sm:flex-row gap-2 justify-end w-full">
              <Button
                variant="outline"
                disabled={Boolean(selectedOrder && actionFeedback.isLoading(`m4a-save:${selectedOrder.orderNo}`))}
                onClick={() => setIsSamsatScheduleModalOpen(false)}
                className="w-full sm:w-auto"
              >
                Batal
              </Button>
              <Button
                onClick={handleSaveSamsatSchedule}
                disabled={
                  Boolean(selectedOrder && actionFeedback.isLoading(`m4a-save:${selectedOrder.orderNo}`)) ||
                  isKaryawanLoading ||
                  activeMessengers.length === 0 ||
                  !samsatScheduleData.samsatMessenger ||
                  !resolveMessengerBySelectionValue(activeMessengers, samsatScheduleData.samsatMessenger)
                }
                className="gap-1.5 w-full sm:w-auto font-medium"
              >
                {selectedOrder && actionFeedback.isLoading(`m4a-save:${selectedOrder.orderNo}`) ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  <>
                    <Calendar className="w-4 h-4" />
                    Simpan Jadwal Samsat
                  </>
                )}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* 4b. OPERATIONAL WORKSPACE: PENUGASAN JEMPUT HASIL SAMSAT */}
      {/* ======================================================== */}
      <Dialog
        open={isSamsatPickupModalOpen}
        onOpenChange={(open) => {
          if (!open && actionFeedback.isAnyLoading("m4b-")) return;
          setIsSamsatPickupModalOpen(open);
        }}
      >
        <DialogContent className="w-full sm:max-w-2xl lg:max-w-3xl max-h-[90dvh] bg-card text-card-foreground p-0 overflow-hidden flex flex-col">
          <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border bg-muted/20 shrink-0">
            <div className="flex items-center justify-between">
              <Badge status={4} className="text-xs">
                Stage 4 — Penjemputan Dokumen Hasil Samsat
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">{selectedOrder?.nopol}</span>
            </div>
            <DialogTitle className="text-base sm:text-lg font-semibold text-foreground mt-1">
              Tugaskan Penjemputan Hasil Samsat — {selectedOrder?.orderNo}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Tugaskan messenger untuk mengambil berkas jadi di Samsat dan menyerahkannya ke kantor
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 p-4 sm:p-5 overflow-y-auto">
            {selectedOrder && (
              <div className="space-y-4 text-xs">
                <div className="p-3.5 sm:p-4 rounded-lg bg-muted/30 border border-border space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Konteks Order & Lokasi Samsat
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <p className="text-muted-foreground">Nama Customer</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.customer}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Jenis Pengurusan</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.layanan}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Kendaraan & Plat</p>
                      <p className="font-mono text-foreground font-semibold mt-0.5">{selectedOrder.nopol}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Lokasi Samsat</p>
                      <p className="font-medium text-foreground mt-0.5">
                        {selectedOrder.wilayahSamsatTujuan || selectedOrder.wilayahSamsatAsal || "-"}
                      </p>
                    </div>
                  </div>
                </div>

                <Card className="p-3.5 sm:p-4 border border-border bg-card space-y-4">
                  <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-primary" />
                    Penugasan Penjemput Hasil Samsat
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-foreground">Tanggal Penjemputan Hasil</Label>
                      <Input
                        type="date"
                        value={samsatPickupData.samsatPickupDate}
                        onChange={(e) => {
                          actionFeedback.clearByPrefix("m4b-");
                          setSamsatPickupData({ ...samsatPickupData, samsatPickupDate: e.target.value });
                        }}
                        className="bg-input-background h-9 text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-foreground">Tugaskan Messenger Penjemput</Label>
                      <Select
                        value={samsatPickupData.samsatPickupMessenger}
                        onValueChange={(val) => {
                          actionFeedback.clearByPrefix("m4b-");
                          setMessengerAmbiguityNotice((prev) => ({ ...prev, stage4b: null }));
                          setSamsatPickupData({ ...samsatPickupData, samsatPickupMessenger: val });
                        }}
                        disabled={isKaryawanLoading || activeMessengers.length === 0}
                      >
                        <SelectTrigger className="bg-input-background h-9 text-xs">
                          <SelectValue placeholder={
                            isKaryawanLoading
                              ? "Memuat daftar messenger..."
                              : karyawanError
                                ? "Gagal memuat messenger"
                                : activeMessengers.length === 0
                                  ? "Tidak ada messenger aktif"
                                  : "Pilih Messenger..."
                          } />
                        </SelectTrigger>
                        <SelectContent className="z-[100]">
                          {isKaryawanLoading ? (
                            <div className="p-3 text-center text-xs text-muted-foreground flex items-center justify-center gap-1.5">
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Memuat data messenger...
                            </div>
                          ) : karyawanError ? (
                            <div className="p-3 text-center text-xs text-destructive space-y-1">
                              <p>Gagal memuat messenger dari server.</p>
                              <button
                                type="button"
                                onClick={(e) => { e.preventDefault(); refreshKaryawan?.(); }}
                                className="text-[11px] underline text-primary hover:text-primary/80 font-medium inline-flex items-center gap-1"
                              >
                                <RefreshCw className="w-3 h-3" /> Coba Lagi
                              </button>
                            </div>
                          ) : activeMessengers.length === 0 ? (
                            <div className="p-3 text-center text-xs text-muted-foreground">
                              Tidak ada messenger aktif tersedia
                            </div>
                          ) : (
                            activeMessengers.map((m) => (
                              <SelectItem key={m.id || m.nama} value={m.id || m.nama} className="text-xs">
                                <div className="flex items-center justify-between w-full gap-2">
                                  <span className="font-medium text-foreground">{m.nama}</span>
                                  <span className="text-[11px] text-muted-foreground font-mono">{m.id}</span>
                                </div>
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      {messengerAmbiguityNotice.stage4b && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1.5 mt-1">
                          {messengerAmbiguityNotice.stage4b}
                        </p>
                      )}
                      {karyawanError && (
                        <p className="text-[11px] text-destructive flex items-center justify-between mt-1">
                          <span>Gagal memuat messenger: {karyawanError}</span>
                          <button
                            type="button"
                            onClick={() => refreshKaryawan?.()}
                            className="text-[11px] underline text-primary hover:text-primary/80 font-medium flex items-center gap-1"
                          >
                            <RefreshCw className="w-3 h-3" /> Retry
                          </button>
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs text-foreground">Catatan / Instruksi Pengambilan (Opsional)</Label>
                    <Input
                      placeholder="Contoh: Ambil berkas di loket penyerahan, pastikan notice pajak asli tercetak"
                      value={samsatPickupData.samsatPickupNotes}
                      onChange={(e) => {
                        actionFeedback.clearByPrefix("m4b-");
                        setSamsatPickupData({ ...samsatPickupData, samsatPickupNotes: e.target.value });
                      }}
                      className="bg-input-background h-9 text-xs"
                    />
                  </div>
                </Card>
              </div>
            )}
          </ScrollArea>

          <DialogFooter className="p-3 sm:p-4 border-t border-border bg-muted/10 shrink-0 flex flex-col gap-2.5">
            {selectedOrder && (
              <ActionInlineError
                actionKey={`m4b-save:${selectedOrder.orderNo}`}
                error={actionFeedback.getError(`m4b-save:${selectedOrder.orderNo}`)}
                onRetry={handleSaveSamsatPickupAssignment}
                isRetrying={actionFeedback.isLoading(`m4b-save:${selectedOrder.orderNo}`)}
                onDismiss={() => actionFeedback.clearError(`m4b-save:${selectedOrder.orderNo}`)}
                className="w-full"
              />
            )}
            <div className="flex flex-col-reverse sm:flex-row gap-2 justify-end w-full">
              <Button
                variant="outline"
                disabled={Boolean(selectedOrder && actionFeedback.isLoading(`m4b-save:${selectedOrder.orderNo}`))}
                onClick={() => setIsSamsatPickupModalOpen(false)}
                className="w-full sm:w-auto"
              >
                Batal
              </Button>
              <Button
                onClick={handleSaveSamsatPickupAssignment}
                disabled={
                  Boolean(selectedOrder && actionFeedback.isLoading(`m4b-save:${selectedOrder.orderNo}`)) ||
                  isKaryawanLoading ||
                  activeMessengers.length === 0 ||
                  !samsatPickupData.samsatPickupMessenger ||
                  !resolveMessengerBySelectionValue(activeMessengers, samsatPickupData.samsatPickupMessenger)
                }
                className="gap-1.5 w-full sm:w-auto font-medium"
              >
                {selectedOrder && actionFeedback.isLoading(`m4b-save:${selectedOrder.orderNo}`) ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Menyimpan...
                  </>
                ) : (
                  <>
                    <Truck className="w-4 h-4" />
                    Tugaskan Messenger Jemput Hasil
                  </>
                )}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* 5 & 6. OPERATIONAL WORKSPACE: VERIFIKASI ULANG & SUPERVISI */}
      {/* ======================================================== */}
      <Dialog
        open={isFinalCostDialogOpen}
        onOpenChange={(open) => {
          if (
            !open &&
            (isSubmittingApproval ||
              isSubmittingFinalCost ||
              isSubmittingDocsSave ||
              actionFeedback.isAnyLoading("m5") ||
              actionFeedback.isAnyLoading("m6") ||
              isAdvancing)
          ) {
            return;
          }
          if (open) {
            setIsFinalCostDialogOpen(true);
          } else {
            closeFinalCostWorkspace();
          }
        }}
      >
        <DialogContent className="w-full sm:max-w-3xl lg:max-w-5xl max-h-[90dvh] bg-card text-card-foreground p-0 overflow-hidden flex flex-col">
          <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border bg-muted/20 shrink-0">
            <div className="flex items-center justify-between">
              <Badge status={currentTab === "Supervisi" ? 6 : 5} className="text-xs">
                {currentTab === "Supervisi" ? "Stage 6 — Supervisi (SPV)" : "Stage 5 — Verifikasi Ulang Biaya Final (Admin)"}
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">{selectedOrder?.nopol}</span>
            </div>
            <DialogTitle className="text-base sm:text-lg font-semibold text-foreground mt-1">
              {currentTab === "Supervisi" ? "Review & Supervisi Biaya" : "Verifikasi Ulang Biaya Final"} — {selectedOrder?.orderNo}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Nama Customer: <span className="font-medium text-foreground">{selectedOrder?.customer}</span> • Jenis Pengurusan: <span className="font-medium text-foreground">{selectedOrder?.layanan}</span>
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 p-4 sm:p-5 overflow-y-auto">
            {selectedOrder && (() => {
              const isStage6Modal = currentTab === "Supervisi";
              const isCostEditable = !isStage6Modal && isEditingFinalCost;
              const { keluarItems, masukItems, accumulatedKeluarBase, accumulatedMasukBase } = getOrderMutasiBaseMaps(selectedOrder);
              const { mutasiKeluarTotal, mutasiMasukTotal } = calculateMutasiGroupTotals();

              const isPkbItem = (item: OrderCostBreakdownItem) => {
                const vKey = resolveGeneralCostVariableKeyFromCandidate(item);
                if (vKey === "pkb" || vKey === "opsenPkb") return true;
                if (vKey !== null) return false;
                return (
                  item.itemId === "pajak-pkb" ||
                  item.itemId === "pkb" ||
                  item.itemId === "pajak-opsen-pkb" ||
                  (/pkb/i.test(item.name || "") && !/swdkllj|bbnkb|stnk|tnkb/i.test(item.name || "")) ||
                  (/opsen/i.test(item.name || "") && !/bbn/i.test(item.name || ""))
                );
              };
              const isSwdItem = (item: OrderCostBreakdownItem) => {
                const vKey = resolveGeneralCostVariableKeyFromCandidate(item);
                if (vKey === "swdkllj") return true;
                if (vKey !== null) return false;
                return (
                  item.itemId === "pajak-denda-swdkllj" ||
                  item.itemId === "swdkllj" ||
                  item.itemId === "denda-swdkllj" ||
                  /swdkllj/i.test(item.name || "")
                );
              };

              const pkbGroupItems = editableBreakdown.filter(isPkbItem);
              const swdGroupItems = editableBreakdown.filter(isSwdItem);
              const serviceAdminGroupItems = editableBreakdown.filter((i) => !isPkbItem(i) && !isSwdItem(i));

              const pkbGroupTotal = pkbGroupItems.reduce((s, i) => (i.includesInTotal === false || i.isActive === false ? s : s + Number(i.actualCost ?? i.amount ?? 0)), 0);
              const swdGroupTotal = swdGroupItems.reduce((s, i) => (i.includesInTotal === false || i.isActive === false ? s : s + Number(i.actualCost ?? i.amount ?? 0)), 0);
              const serviceAdminGroupTotal = serviceAdminGroupItems.reduce((s, i) => (i.includesInTotal === false || i.isActive === false ? s : s + Number(i.actualCost ?? i.amount ?? 0)), 0);

              const popupInitialEstimate = resolveOrderInitialEstimate(selectedOrder);
              const totalEstimasiAwal = popupInitialEstimate.estimasiAwal;
              const computedEditableTotal = calculateTotalFinal();
              const popupCostProjection = resolveOrderStageCostDisplay(selectedOrder, buildStageMutasiBaseMaps(selectedOrder));
              const persistedAuthoritativeTotal = popupCostProjection.authoritativeFinal;
              const isStage5DirtyForSelected = Boolean(selectedOrder?.orderNo && stage5DirtyOrders[selectedOrder.orderNo]);
              const hasPersistedVariance =
                persistedAuthoritativeTotal !== null &&
                Math.round(computedEditableTotal) !== Math.round(persistedAuthoritativeTotal);
              const totalFinal =
                !isEditingFinalCost && !isStage5DirtyForSelected && persistedAuthoritativeTotal !== null
                  ? persistedAuthoritativeTotal
                  : computedEditableTotal;
              const orderCostRevisions = Array.isArray(selectedOrder.costChangeRevisions)
                ? selectedOrder.costChangeRevisions
                : [];
              const getItemRevSummary = (params: {
                candidateKeys: string[];
                itemName: string;
                itemCategory: string;
                samsatBasePrice: number | null;
                serviceFeePrice: number | null;
                currentPrice: number;
              }) => {
                const matchedRevs = findRevisionsForCostItem(
                  orderCostRevisions,
                  params.candidateKeys,
                  params.itemName
                );
                return buildCostItemChangeSummary({
                  itemKey: params.candidateKeys[0] || normalizeCostItemKey(params.itemName),
                  itemName: params.itemName,
                  itemCategory: params.itemCategory,
                  samsatBasePrice: params.samsatBasePrice,
                  serviceFeePrice: params.serviceFeePrice,
                  currentPrice: params.currentPrice,
                  revisions: matchedRevs,
                });
              };

              return (
                <div className="space-y-5 text-xs">
                  {/* Mode Banner & Toggle Button (Stage 5 editable, Stage 6 read-only) */}
                  <div className={cn(
                    "flex flex-col sm:flex-row sm:items-center justify-between p-3.5 rounded-lg border gap-3",
                    isCostEditable ? "bg-amber-500/10 border-amber-500/30" : "bg-muted/30 border-border"
                  )}>
                    <div className="flex items-center gap-2.5">
                      {isStage6Modal ? (
                        <Badge status="info" className="text-xs shrink-0 gap-1">
                          <ShieldCheck className="w-3 h-3" />
                          Read-Only Supervisi (SPV)
                        </Badge>
                      ) : isCostEditable ? (
                        <Badge status="warning" className="text-xs shrink-0">
                          Mode: Edit Biaya
                        </Badge>
                      ) : null}
                      <p className="text-xs text-foreground/80">
                        {isStage6Modal
                          ? "Tinjau ringkasan order, rincian biaya final, mutasi Samsat, dan dokumen hasil. Gunakan Simpan Dokumen untuk menyimpan perubahan berkas tanpa melakukan persetujuan, atau Setujui Dokumen (Supervisor Stage 6) sebagai aksi persetujuan terpisah."
                          : isCostEditable
                            ? "Ubah nominal realisasi biaya pada kolom di bawah, lalu klik Simpan Rekonsiliasi."
                            : "Tinjau rincian biaya realisasi Samsat dan kelengkapan dokumen. Penyimpanan dokumen, penyimpanan rekonsiliasi biaya, dan persetujuan dokumen adalah tindakan yang terpisah dan independen."}
                      </p>
                    </div>

                    {!isStage6Modal && canManage(5) && (
                      <div className="shrink-0 flex items-center gap-2">
                        {isEditingFinalCost ? (
                          <Button
                            size="sm"
                            className="h-8 gap-1.5 text-xs bg-primary text-primary-foreground font-medium"
                            onClick={() => {
                              setIsEditingFinalCost(false);
                              toast.success("Mode edit ditutup. Klik 'Simpan Rekonsiliasi' untuk menyimpan ke server.");
                            }}
                          >
                            <Check className="w-3.5 h-3.5" />
                            Selesai Edit
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1.5 text-xs font-medium"
                            onClick={() => setIsEditingFinalCost(true)}
                          >
                            <Edit className="w-3.5 h-3.5" />
                            Edit / Sesuaikan Biaya
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 1. Ringkasan Order & Rincian Biaya (Aligned with Buat Order - Row 33) */}
                  <div className="p-4 rounded-xl border border-primary/25 bg-primary/5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
                      <h4 className="text-xs font-semibold text-primary uppercase tracking-wider flex items-center gap-2">
                        <Calculator className="w-3.5 h-3.5" />
                        Ringkasan Order & Rincian Biaya
                      </h4>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className="text-[10px] bg-background">
                          {selectedOrder.metodeLayanan || "Antar Jemput"}
                        </Badge>
                        {totalEstimasiAwal !== null && (
                          <Badge variant="outline" className="text-[10px] font-mono bg-background text-muted-foreground">
                            Est. Awal: Rp {totalEstimasiAwal.toLocaleString("id-ID")}
                          </Badge>
                        )}
                      </div>
                    </div>

                    {/* Overview Grid matching Buat Order */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 p-3 rounded-lg bg-card/80 border border-border/50 text-xs">
                      <div>
                        <p className="text-[11px] text-muted-foreground">Nama Customer</p>
                        <p className="font-semibold text-foreground">{selectedOrder.customer || "-"}</p>
                        <p className="text-[11px] text-muted-foreground font-mono">{selectedOrder.nomorHP || "-"}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Kendaraan & Nomor Polisi</p>
                        <p className="font-semibold text-foreground">
                          {selectedOrder.jenisKendaraan || "Kendaraan"} {selectedOrder.tahunKendaraan ? `(${selectedOrder.tahunKendaraan})` : ""}
                        </p>
                        <p className="text-xs font-mono font-bold text-primary">{selectedOrder.nopol || "-"}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Jenis Pengurusan & Metode</p>
                        <p className="font-semibold text-foreground">{selectedOrder.layanan || "-"}</p>
                        <p className="text-[11px] text-muted-foreground">{selectedOrder.metodeLayanan || "Antar Jemput"}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Samsat Asal → Tujuan</p>
                        <p className="font-semibold text-foreground">
                          {selectedOrder.wilayahSamsatTujuan && selectedOrder.wilayahSamsatTujuan !== "-"
                            ? `${selectedOrder.wilayahSamsatAsal || "-"} → ${selectedOrder.wilayahSamsatTujuan}`
                            : (selectedOrder.wilayahSamsatAsal || "-")}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          Skema: {selectedOrder.payment?.tipePembayaran || "Bayar di Akhir"}
                        </p>
                      </div>
                    </div>

                    {/* Grouped Cost Cards matching Buat Order */}
                    <div className="space-y-3 text-xs">
                      {/* Group 1: Pokok & Denda PKB */}
                      {pkbGroupItems.length > 0 && (
                        <div className="rounded-lg border border-border/70 p-3 space-y-2 bg-card/80">
                          <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1.5 border-b border-border/40">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-blue-500" />
                              1. Pokok & Denda PKB
                            </span>
                            <span className="font-mono tabular-nums text-primary font-bold">
                              Rp {pkbGroupTotal.toLocaleString("id-ID")}
                            </span>
                          </div>
                          <div className="space-y-2 pl-2">
                            {pkbGroupItems.map((item) => {
                              const actualVal = item.actualCost !== undefined ? Number(item.actualCost) : Number(item.amount || 0);
                              const estVal = Number(item.amount || 0);
                              const diff = actualVal - estVal;
                              const revSummary = getItemRevSummary({
                                candidateKeys:
                                  item.itemId === "pkb" || item.itemId === "pajak-pkb"
                                    ? ["pkb-pokok", "pkb", "pajak-pkb", item.itemId]
                                    : [item.itemId],
                                itemName: item.name,
                                itemCategory: "Pajak & SAMSAT",
                                samsatBasePrice: estVal,
                                serviceFeePrice: estVal,
                                currentPrice: actualVal,
                              });
                              return (
                                <div key={item.itemId} className="space-y-1">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div className="space-y-0.5">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="text-foreground font-medium">{item.name}</span>
                                        {item.includesInTotal === false && (
                                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                            Di luar total
                                          </Badge>
                                        )}
                                      </div>
                                      <span className="text-[10px] text-muted-foreground block font-mono">
                                        Estimasi Awal: Rp {estVal.toLocaleString("id-ID")}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2 sm:justify-end">
                                      {diff !== 0 && (
                                        <span className={cn("text-[10px] font-mono", diff > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400")}>
                                          {diff > 0 ? `+Rp ${diff.toLocaleString("id-ID")}` : `-Rp ${Math.abs(diff).toLocaleString("id-ID")}`}
                                        </span>
                                      )}
                                      {isCostEditable ? (
                                        <Input
                                          type="number"
                                          value={item.actualCost !== undefined ? item.actualCost : item.amount}
                                          onChange={(e) => handleBreakdownActualCostChange(item.itemId, e.target.value)}
                                          className="bg-input-background h-8 w-36 text-right font-mono text-xs tabular-nums font-semibold"
                                          placeholder="0"
                                        />
                                      ) : (
                                        <span className="font-mono font-bold tabular-nums text-foreground">
                                          Rp {actualVal.toLocaleString("id-ID")}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <CostItemRevisionInfo summary={revSummary} />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Group 2: Pokok & Denda OPSEN PKB / SWDKLLJ */}
                      {swdGroupItems.length > 0 && (
                        <div className="rounded-lg border border-border/70 p-3 space-y-2 bg-card/80">
                          <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1.5 border-b border-border/40">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-amber-500" />
                              2. OPSEN PKB / SWDKLLJ
                            </span>
                            <span className="font-mono tabular-nums text-primary font-bold">
                              Rp {swdGroupTotal.toLocaleString("id-ID")}
                            </span>
                          </div>
                          <div className="space-y-2 pl-2">
                            {swdGroupItems.map((item) => {
                              const actualVal = item.actualCost !== undefined ? Number(item.actualCost) : Number(item.amount || 0);
                              const estVal = Number(item.amount || 0);
                              const diff = actualVal - estVal;
                              const isDenda = item.itemId.includes("denda") || /denda/i.test(item.name || "");
                              const revSummary = getItemRevSummary({
                                candidateKeys: isDenda
                                  ? [item.itemId, "denda-swdkllj", "pajak-denda-swdkllj"]
                                  : item.itemId === "opsen-pkb"
                                    ? ["opsen-pkb", item.itemId]
                                    : [item.itemId, "swdkllj", "pajak-opsen-pkb"],
                                itemName: item.name,
                                itemCategory: "Pajak & SAMSAT",
                                samsatBasePrice: estVal,
                                serviceFeePrice: estVal,
                                currentPrice: actualVal,
                              });
                              return (
                                <div key={item.itemId} className="space-y-1">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div className="space-y-0.5">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="text-foreground font-medium">{item.name}</span>
                                        {item.includesInTotal === false && (
                                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                            Di luar total
                                          </Badge>
                                        )}
                                      </div>
                                      <span className="text-[10px] text-muted-foreground block font-mono">
                                        Estimasi Awal: Rp {estVal.toLocaleString("id-ID")}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2 sm:justify-end">
                                      {diff !== 0 && (
                                        <span className={cn("text-[10px] font-mono", diff > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400")}>
                                          {diff > 0 ? `+Rp ${diff.toLocaleString("id-ID")}` : `-Rp ${Math.abs(diff).toLocaleString("id-ID")}`}
                                        </span>
                                      )}
                                      {isCostEditable ? (
                                        <Input
                                          type="number"
                                          value={item.actualCost !== undefined ? item.actualCost : item.amount}
                                          onChange={(e) => handleBreakdownActualCostChange(item.itemId, e.target.value)}
                                          className="bg-input-background h-8 w-36 text-right font-mono text-xs tabular-nums font-semibold"
                                          placeholder="0"
                                        />
                                      ) : (
                                        <span className="font-mono font-bold tabular-nums text-foreground">
                                          Rp {actualVal.toLocaleString("id-ID")}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <CostItemRevisionInfo summary={revSummary} />
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Group 3: Administrasi, Jasa Biro & Operasional */}
                      <div className="rounded-lg border border-border/70 p-3 space-y-2 bg-card/80">
                        <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1.5 border-b border-border/40">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-500" />
                            3. Jasa Layanan Biro & Operasional
                          </span>
                          <span className="font-mono tabular-nums text-primary font-bold">
                            Rp {(
                              (serviceAdminGroupItems.length > 0
                                ? serviceAdminGroupTotal
                                : ((parseFloat(finalCostData.finalBiayaJasa || "0") || 0) +
                                   (parseFloat(finalCostData.finalBiayaAntarJemput || "0") || Number(selectedOrder?.biayaAntarJemput || 0)))) +
                              (parseFloat(finalCostData.finalBiayaLainnya || "0") || 0)
                            ).toLocaleString("id-ID")}
                          </span>
                        </div>
                        <div className="space-y-2 pl-2">
                          {serviceAdminGroupItems.length > 0 ? (
                            serviceAdminGroupItems.map((item) => {
                              const actualVal = item.actualCost !== undefined ? Number(item.actualCost) : Number(item.amount || 0);
                              const estVal = Number(item.amount || 0);
                              const diff = actualVal - estVal;
                              const isCourier =
                                String(item.category || "") === "Antar Jemput" ||
                                item.itemId.includes("antar") ||
                                /antar jemput/i.test(item.name || "");
                              const isJasaLine =
                                String(item.category || "") === "Jasa" ||
                                item.itemId === "jasa" ||
                                item.itemId === "fee-jasa" ||
                                item.itemId === "fee-jasa-nembak";
                              const revSummary = getItemRevSummary({
                                candidateKeys: isCourier
                                  ? ["biaya-antar-jemput", "fee-antar-jemput", item.itemId]
                                  : isJasaLine
                                    ? ["biaya-jasa", item.itemId]
                                    : [item.itemId],
                                itemName: item.name,
                                itemCategory: "Biaya Layanan",
                                samsatBasePrice: null,
                                serviceFeePrice: estVal,
                                currentPrice: actualVal,
                              });
                              return (
                                <div key={item.itemId} className="space-y-1">
                                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                    <div className="space-y-0.5">
                                      <div className="flex items-center gap-1.5 flex-wrap">
                                        <span className="text-foreground font-medium">{item.name}</span>
                                        <Badge variant="outline" className="text-[11px] px-1.5 py-0">{item.category}</Badge>
                                        {item.includesInTotal === false && (
                                          <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300">
                                            Di luar total
                                          </Badge>
                                        )}
                                      </div>
                                      <span className="text-[10px] text-muted-foreground block font-mono">
                                        Estimasi Awal: Rp {estVal.toLocaleString("id-ID")}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-2 sm:justify-end">
                                      {diff !== 0 && (
                                        <span className={cn("text-[10px] font-mono", diff > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400")}>
                                          {diff > 0 ? `+Rp ${diff.toLocaleString("id-ID")}` : `-Rp ${Math.abs(diff).toLocaleString("id-ID")}`}
                                        </span>
                                      )}
                                      {isCostEditable ? (
                                        <Input
                                          type="number"
                                          value={item.actualCost !== undefined ? item.actualCost : item.amount}
                                          onChange={(e) => handleBreakdownActualCostChange(item.itemId, e.target.value)}
                                          className="bg-input-background h-8 w-36 text-right font-mono text-xs tabular-nums font-semibold"
                                          placeholder="0"
                                        />
                                      ) : (
                                        <span className="font-mono font-bold tabular-nums text-foreground">
                                          Rp {actualVal.toLocaleString("id-ID")}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <CostItemRevisionInfo summary={revSummary} />
                                </div>
                              );
                            })
                          ) : (
                            <div className="space-y-1">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                  <span className="text-foreground font-medium">Jasa Pengurusan Biro</span>
                                  <span className="text-[10px] text-muted-foreground block font-mono">
                                    Estimasi Awal: Rp {Number(selectedOrder.biayaJasa || selectedOrder.costSnapshot?.biayaJasa || 0).toLocaleString("id-ID")}
                                  </span>
                                </div>
                                {isCostEditable ? (
                                  <Input
                                    type="number"
                                    value={finalCostData.finalBiayaJasa}
                                    onChange={(e) => {
                                      setFinalCostData({ ...finalCostData, finalBiayaJasa: e.target.value });
                                      markStage5Dirty(selectedOrder?.orderNo);
                                    }}
                                    className="bg-input-background h-8 w-36 text-right font-mono text-xs tabular-nums font-semibold"
                                    placeholder="0"
                                  />
                                ) : (
                                  <span className="font-mono font-bold tabular-nums text-foreground">
                                    Rp {(parseFloat(finalCostData.finalBiayaJasa || "0") || 0).toLocaleString("id-ID")}
                                  </span>
                                )}
                              </div>
                              <CostItemRevisionInfo
                                summary={getItemRevSummary({
                                  candidateKeys: ["biaya-jasa"],
                                  itemName: "Biaya Jasa Biro",
                                  itemCategory: "Biaya Layanan",
                                  samsatBasePrice: null,
                                  serviceFeePrice: Number(selectedOrder.costSnapshot?.biayaJasa ?? selectedOrder.biayaJasa ?? 0),
                                  currentPrice: parseFloat(finalCostData.finalBiayaJasa || "0") || 0,
                                })}
                              />
                            </div>
                          )}

                          {/* Biaya Tambahan / Lainnya */}
                          <div className="pt-2 border-t border-border/40 space-y-1.5">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                              <div>
                                <span className="text-foreground font-medium">Biaya Lainnya / Tambahan</span>
                                <span className="text-[10px] text-muted-foreground block">
                                  {finalCostData.keteranganBiayaLainnya || "Biaya operasional atau administrasi tambahan"}
                                </span>
                              </div>
                              {isCostEditable ? (
                                <Input
                                  type="number"
                                  value={finalCostData.finalBiayaLainnya}
                                  onChange={(e) => {
                                    setFinalCostData({ ...finalCostData, finalBiayaLainnya: e.target.value });
                                    markStage5Dirty(selectedOrder?.orderNo);
                                  }}
                                  className="bg-input-background h-8 w-36 text-right font-mono text-xs tabular-nums font-semibold"
                                  placeholder="0"
                                />
                              ) : (
                                <span className="font-mono font-semibold tabular-nums text-foreground">
                                  Rp {(parseFloat(finalCostData.finalBiayaLainnya || "0") || 0).toLocaleString("id-ID")}
                                </span>
                              )}
                            </div>
                            <CostItemRevisionInfo
                              summary={getItemRevSummary({
                                candidateKeys: ["biaya-lainnya"],
                                itemName: "Biaya Lainnya",
                                itemCategory: "Biaya Tambahan",
                                samsatBasePrice: null,
                                serviceFeePrice: Number(selectedOrder.costSnapshot?.biayaLainnya ?? selectedOrder.biayaLainnya ?? 0),
                                currentPrice: parseFloat(finalCostData.finalBiayaLainnya || "0") || 0,
                              })}
                            />
                            {isCostEditable && (
                              <Input
                                placeholder="Catatan / keterangan biaya lainnya..."
                                value={finalCostData.keteranganBiayaLainnya}
                                onChange={(e) => {
                                  setFinalCostData({ ...finalCostData, keteranganBiayaLainnya: e.target.value });
                                  markStage5Dirty(selectedOrder?.orderNo);
                                }}
                                className="bg-input-background h-7 text-[11px] max-w-md"
                              />
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Ringkasan Footer Estimasi vs Final */}
                      <div className="rounded-lg border border-primary/30 bg-card/90 p-3 flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">Total Biaya Final Aktual:</span>
                        <span className="text-sm font-bold text-primary font-mono tabular-nums">
                          Rp {totalFinal.toLocaleString("id-ID")}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* 2. Rincian Item Mutasi Keluar & Mutasi Masuk (Keduanya tampil lengkap & terakumulasi dari Harga Dasar Samsat - Row 31) */}
                  <div className="space-y-4">
                    {/* Mutasi Keluar */}
                    <div className="rounded-xl border border-destructive/20 bg-destructive/5 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowMutasiKeluar(!showMutasiKeluar)}
                        className="w-full flex flex-wrap items-center justify-between gap-2 p-3.5 hover:bg-destructive/10 transition-colors"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-destructive" />
                          <span className="font-semibold text-xs text-foreground">Rincian Item Mutasi Keluar</span>
                          <span className="text-[11px] text-muted-foreground">
                            • {keluarItems.length} Item ({selectedOrder.wilayahSamsatAsal || "Asal"})
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-[10px] font-mono bg-background">
                            Dasar: Rp {accumulatedKeluarBase.toLocaleString("id-ID")}
                          </Badge>
                          <Badge variant="outline" className="text-[10px] font-mono bg-background font-semibold text-foreground">
                            Aktual: Rp {mutasiKeluarTotal.toLocaleString("id-ID")}
                          </Badge>
                          {showMutasiKeluar ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                        </div>
                      </button>

                      {showMutasiKeluar && (
                        <div className="p-4 space-y-3 border-t border-destructive/10 bg-card">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-border/60">
                            <div>
                              <p className="text-xs font-semibold text-foreground">Total Mutasi Keluar</p>
                              <p className="text-[11px] text-muted-foreground">
                                {finalCostData.keteranganMutasiKeluar || "Akumulasi komponen pencabutan berkas mutasi keluar dari Harga Dasar Samsat"}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-xs sm:text-sm text-foreground tabular-nums">
                              Rp {mutasiKeluarTotal.toLocaleString("id-ID")}
                            </span>
                          </div>
                          {isCostEditable && (
                            <Input
                              placeholder="Catatan / keterangan mutasi keluar..."
                              value={finalCostData.keteranganMutasiKeluar}
                              onChange={(e) => {
                                setFinalCostData({ ...finalCostData, keteranganMutasiKeluar: e.target.value });
                                markStage5Dirty(selectedOrder?.orderNo);
                              }}
                              className="bg-input-background h-7 text-[11px] max-w-md"
                            />
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                            {keluarItems.map((item) => {
                              const currentVal = parseFloat(finalCostData[item.key] || "0") || 0;
                              const exceeds = item.basePrice > 0 && currentVal > item.basePrice;
                              const revSummary = getItemRevSummary({
                                candidateKeys: [item.key, item.pricingId, item.name],
                                itemName: item.name,
                                itemCategory: "Mutasi Keluar",
                                samsatBasePrice: item.basePrice > 0 ? item.basePrice : null,
                                serviceFeePrice: item.basePrice > 0 ? item.basePrice : null,
                                currentPrice: currentVal,
                              });

                              if (!isCostEditable) {
                                return (
                                  <div
                                    key={item.key}
                                    className={cn(
                                      "p-2.5 rounded-lg border space-y-1",
                                      currentVal > 0 ? "border-border bg-muted/20" : "border-border/50 bg-muted/10 opacity-75"
                                    )}
                                  >
                                    <p className="font-medium text-foreground text-xs">{item.name}</p>
                                    <p className="font-mono text-xs font-semibold">Rp {currentVal.toLocaleString("id-ID")}</p>
                                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                                      <span>Dasar: Rp {item.basePrice.toLocaleString("id-ID")}</span>
                                      {exceeds && (
                                        <span className="text-amber-600 dark:text-amber-400 font-medium">
                                          +Rp {(currentVal - item.basePrice).toLocaleString("id-ID")}
                                        </span>
                                      )}
                                    </div>
                                    <CostItemRevisionInfo summary={revSummary} />
                                  </div>
                                );
                              }

                              return (
                                <MutasiCostField
                                  key={item.key}
                                  label={item.name}
                                  value={finalCostData[item.key] || ""}
                                  basePrice={item.basePrice}
                                  revisionSummary={revSummary}
                                  onChange={(val) => handleMutasiKeluarItemChange(item.key, val)}
                                />
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Mutasi Masuk */}
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowMutasiMasuk(!showMutasiMasuk)}
                        className="w-full flex flex-wrap items-center justify-between gap-2 p-3.5 hover:bg-emerald-500/10 transition-colors"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-500" />
                          <span className="font-semibold text-xs text-foreground">Rincian Item Mutasi Masuk</span>
                          <span className="text-[11px] text-muted-foreground">
                            • {masukItems.length} Item ({selectedOrder.wilayahSamsatTujuan && selectedOrder.wilayahSamsatTujuan !== "-" ? selectedOrder.wilayahSamsatTujuan : (selectedOrder.wilayahSamsatAsal || "Tujuan")})
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-[10px] font-mono bg-background">
                            Dasar: Rp {accumulatedMasukBase.toLocaleString("id-ID")}
                          </Badge>
                          <Badge variant="outline" className="text-[10px] font-mono bg-background font-semibold text-foreground">
                            Aktual: Rp {mutasiMasukTotal.toLocaleString("id-ID")}
                          </Badge>
                          {showMutasiMasuk ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                        </div>
                      </button>

                      {showMutasiMasuk && (
                        <div className="p-4 space-y-3 border-t border-emerald-500/10 bg-card">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-border/60">
                            <div>
                              <p className="text-xs font-semibold text-foreground">Total Mutasi Masuk</p>
                              <p className="text-[11px] text-muted-foreground">
                                {finalCostData.keteranganMutasiMasuk || "Akumulasi komponen pendaftaran berkas mutasi masuk dari Harga Dasar Samsat"}
                              </p>
                            </div>
                            <span className="font-mono font-bold text-xs sm:text-sm text-foreground tabular-nums">
                              Rp {mutasiMasukTotal.toLocaleString("id-ID")}
                            </span>
                          </div>
                          {isCostEditable && (
                            <Input
                              placeholder="Catatan / keterangan mutasi masuk..."
                              value={finalCostData.keteranganMutasiMasuk}
                              onChange={(e) => {
                                setFinalCostData({ ...finalCostData, keteranganMutasiMasuk: e.target.value });
                                markStage5Dirty(selectedOrder?.orderNo);
                              }}
                              className="bg-input-background h-7 text-[11px] max-w-md"
                            />
                          )}
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
                            {masukItems.map((item) => {
                              const currentVal = parseFloat(finalCostData[item.key] || "0") || 0;
                              const exceeds = item.basePrice > 0 && currentVal > item.basePrice;
                              const revSummary = getItemRevSummary({
                                candidateKeys: [item.key, item.pricingId, item.name],
                                itemName: item.name,
                                itemCategory: "Mutasi Masuk",
                                samsatBasePrice: item.basePrice > 0 ? item.basePrice : null,
                                serviceFeePrice: item.basePrice > 0 ? item.basePrice : null,
                                currentPrice: currentVal,
                              });

                              if (!isCostEditable) {
                                return (
                                  <div
                                    key={item.key}
                                    className={cn(
                                      "p-2.5 rounded-lg border space-y-1",
                                      currentVal > 0 ? "border-border bg-muted/20" : "border-border/50 bg-muted/10 opacity-75"
                                    )}
                                  >
                                    <p className="font-medium text-foreground text-xs">{item.name}</p>
                                    <p className="font-mono text-xs font-semibold">Rp {currentVal.toLocaleString("id-ID")}</p>
                                    <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                                      <span>Dasar: Rp {item.basePrice.toLocaleString("id-ID")}</span>
                                      {exceeds && (
                                        <span className="text-amber-600 dark:text-amber-400 font-medium">
                                          +Rp {(currentVal - item.basePrice).toLocaleString("id-ID")}
                                        </span>
                                      )}
                                    </div>
                                    <CostItemRevisionInfo summary={revSummary} />
                                  </div>
                                );
                              }

                              return (
                                <MutasiCostField
                                  key={item.key}
                                  label={item.name}
                                  value={finalCostData[item.key] || ""}
                                  basePrice={item.basePrice}
                                  revisionSummary={revSummary}
                                  onChange={(val) => handleMutasiMasukItemChange(item.key, val)}
                                />
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Komponen / Biaya Tambahan Khusus & Perubahan Harga Komponen Samsat */}
                  {customCostItems.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground flex items-center gap-1.5">
                        <Calculator className="w-3.5 h-3.5 text-primary" />
                        Komponen & Biaya Tambahan ({customCostItems.length})
                      </h4>
                      <div className="space-y-2">
                        {customCostItems.map((cItem) => {
                          const revSummary = getItemRevSummary({
                            candidateKeys: [cItem.id, cItem.name],
                            itemName: cItem.name,
                            itemCategory: cItem.category || "Komponen Tambahan",
                            samsatBasePrice: cItem.basePrice ?? null,
                            serviceFeePrice: cItem.basePrice ?? null,
                            currentPrice: Number(cItem.actualCost || 0),
                          });
                          return (
                            <div
                              key={cItem.id}
                              className="p-3 rounded-lg border border-border bg-card/80 space-y-1.5 text-xs"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                  <span className="font-semibold text-foreground">{cItem.name}</span>
                                  <Badge variant="outline" className="ml-2 text-[10px] px-1.5 py-0">
                                    {cItem.category}
                                  </Badge>
                                  {cItem.basePrice !== undefined && cItem.basePrice > 0 && (
                                    <span className="text-[10px] text-muted-foreground block font-mono">
                                      Harga Dasar: Rp {Number(cItem.basePrice).toLocaleString("id-ID")}
                                    </span>
                                  )}
                                </div>
                                {isCostEditable ? (
                                  <Input
                                    type="number"
                                    value={cItem.actualCost}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value || "0") || 0;
                                      setCustomCostItems((prev) =>
                                        prev.map((x) => (x.id === cItem.id ? { ...x, actualCost: val } : x))
                                      );
                                      markStage5Dirty(selectedOrder?.orderNo);
                                    }}
                                    className="bg-input-background h-8 w-36 text-right font-mono text-xs tabular-nums font-semibold"
                                    placeholder="0"
                                  />
                                ) : (
                                  <span className="font-mono font-bold text-foreground">
                                    Rp {Number(cItem.actualCost || 0).toLocaleString("id-ID")}
                                  </span>
                                )}
                              </div>
                              <CostItemRevisionInfo summary={revSummary} />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Biaya Tambahan Dilaporkan Messenger (Lapangan - read-only info if present) */}
                  {selectedOrder.additionalProcesses && selectedOrder.additionalProcesses.length > 0 && (
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                          Catatan Proses Tambahan Messenger ({selectedOrder.additionalProcesses.length})
                        </h4>
                      </div>
                      <div className="space-y-1.5">
                        {selectedOrder.additionalProcesses.map((ap: any) => (
                          <div
                            key={ap.id}
                            className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/5 flex items-center justify-between text-xs"
                          >
                            <div>
                              <span className="font-semibold text-foreground">{ap.name}</span>
                              {ap.notes && <p className="text-[11px] text-muted-foreground mt-0.5">{ap.notes}</p>}
                            </div>
                            <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 text-xs">
                              Rp {Number(ap.estimatedCost || 0).toLocaleString("id-ID")}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 5. Simplified Total Biaya Final & Financial Reconciliation Card (Rows 31 & 32) */}
                  {(() => {
                    const paid = selectedOrder.payment?.dibayar || 0;
                    const diff = totalFinal - paid;
                    const isOverpaid = diff < 0;
                    const isUnpaid = diff > 0 && paid <= 0;
                    const isUnderpaid = diff > 0 && paid > 0;
                    const overpaidAmt = Math.abs(diff);
                    const statusPembayaranLabel = isOverpaid
                      ? "Kelebihan Bayar"
                      : isUnpaid
                        ? "Belum Bayar"
                        : isUnderpaid
                          ? "Kurang Bayar"
                          : "Lunas";

                    const moduleRoutingNote =
                      statusPembayaranLabel === "Kelebihan Bayar"
                        ? "Kelebihan Bayar: Masuk ke tab Cashback Terpending untuk pengembalian dana"
                        : statusPembayaranLabel === "Lunas"
                          ? "Lunas: Masuk ke Profit Terpending hingga proses pengurusan selesai"
                          : "Belum Bayar / Kurang Bayar: Masuk ke tab Belum & Kurang Bayar untuk pelunasan";

                    return (
                      <Card className="p-4 sm:p-5 bg-muted/40 border border-border space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
                          <div className="flex items-center gap-2">
                            <Receipt className="w-4 h-4 text-primary" />
                            <span className="text-xs font-bold text-foreground uppercase tracking-wider">
                              REKONSILIASI BIAYA
                            </span>
                          </div>
                          <Badge
                            status={
                              statusPembayaranLabel === "Lunas"
                                ? "success"
                                : statusPembayaranLabel === "Kelebihan Bayar"
                                  ? "info"
                                  : statusPembayaranLabel === "Kurang Bayar"
                                    ? "warning"
                                    : "error"
                            }
                            className="text-[11px] px-2.5 py-0.5 font-semibold"
                          >
                            {statusPembayaranLabel}
                          </Badge>
                        </div>

                        {/* Financial Metrics Grid */}
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                          <div className="p-2.5 rounded-lg bg-card border border-border">
                            <span className="text-[10px] text-muted-foreground block font-medium">Estimasi Awal</span>
                            <span className="font-mono font-semibold text-foreground text-xs sm:text-sm">
                              {totalEstimasiAwal !== null ? `Rp ${totalEstimasiAwal.toLocaleString("id-ID")}` : "--"}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-card border border-border">
                            <span className="text-[10px] text-muted-foreground block font-medium">Total Terbayar</span>
                            <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm">
                              Rp {paid.toLocaleString("id-ID")}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-card border border-border">
                            <span className="text-[10px] text-muted-foreground block font-medium">Total Biaya Final</span>
                            <span className="font-mono font-bold text-primary text-xs sm:text-sm">
                              Rp {totalFinal.toLocaleString("id-ID")}
                            </span>
                          </div>
                          <div className="p-2.5 rounded-lg bg-card border border-border">
                            <span className="text-[10px] text-muted-foreground block font-medium">Selisih</span>
                            <span className={cn(
                              "font-mono font-bold text-xs sm:text-sm",
                              isOverpaid
                                ? "text-blue-600 dark:text-blue-400"
                                : (isUnderpaid || isUnpaid)
                                  ? "text-amber-600 dark:text-amber-400"
                                  : "text-emerald-600 dark:text-emerald-400"
                            )}>
                              {isOverpaid
                                ? `- Rp ${overpaidAmt.toLocaleString("id-ID")} (Lebih)`
                                : (isUnderpaid || isUnpaid)
                                  ? `+ Rp ${diff.toLocaleString("id-ID")} (Kurang)`
                                  : "Rp 0 (Pas)"}
                            </span>
                          </div>
                        </div>

                        {hasPersistedVariance && persistedAuthoritativeTotal !== null && (
                          <div className="px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/10 text-[11px] text-amber-700 dark:text-amber-300">
                            {isEditingFinalCost || isStage5DirtyForSelected
                              ? `Draft rincian komponen aktif (Rp ${computedEditableTotal.toLocaleString("id-ID")}) berbeda dengan Final Tersimpan (Rp ${persistedAuthoritativeTotal.toLocaleString("id-ID")}).`
                              : `Perhatian: Jumlah rincian komponen saat ini (Rp ${computedEditableTotal.toLocaleString("id-ID")}) berbeda dengan Total Final tersimpan (Rp ${persistedAuthoritativeTotal.toLocaleString("id-ID")}).`}
                          </div>
                        )}

                        {/* Simplified 1-line status routing banner (Row 32) */}
                        <div className={cn(
                          "px-3 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-2",
                          statusPembayaranLabel === "Lunas"
                            ? "bg-emerald-500/10 border-emerald-500/25 text-emerald-800 dark:text-emerald-200"
                            : statusPembayaranLabel === "Kelebihan Bayar"
                              ? "bg-blue-500/10 border-blue-500/25 text-blue-900 dark:text-blue-200"
                              : "bg-amber-500/10 border-amber-500/25 text-amber-900 dark:text-amber-200"
                        )}>
                          <div className="flex items-center gap-2">
                            {statusPembayaranLabel === "Lunas" ? (
                              <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600" />
                            ) : statusPembayaranLabel === "Kelebihan Bayar" ? (
                              <Info className="w-4 h-4 shrink-0 text-blue-600" />
                            ) : (
                              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
                            )}
                            <span className="text-[11px] font-medium">{moduleRoutingNote}</span>
                          </div>
                          <span className="font-mono font-semibold text-[11px] shrink-0">{statusPembayaranLabel}</span>
                        </div>
                      </Card>
                    );
                  })()}

                  {/* 6. Section Dokumen Terpisah: Dokumen Klien VS Dokumen Terbaru */}
                  <div className="space-y-4">
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-primary" />
                      Pemisahan Dokumen Order
                    </h4>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* SECTION 1: Dokumen Lama (Persyaratan Klien — View Only) */}
                      <Card className="p-3.5 border border-border bg-card space-y-2.5">
                        <div className="flex items-center justify-between border-b border-border pb-2">
                          <span className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                            <User className="w-3.5 h-3.5 text-muted-foreground" />
                            1. Dokumen Lama (Persyaratan Klien)
                          </span>
                          <Badge status="neutral" className="text-[11px]">View Only</Badge>
                        </div>
                        <OrderDocumentListSection
                          items={resolvedOldDocuments}
                          mode="view"
                          compact
                          orderNo={selectedOrder.orderNo}
                          emptyText="Belum ada dokumen lama yang diunggah."
                          onPreview={(doc) =>
                            handleOpenPreview(
                              doc.name,
                              doc.label,
                              doc.fileUrl,
                              doc.fileType,
                              doc.documentId
                            )
                          }
                        />
                      </Card>

                      {/* SECTION 2: Dokumen Baru / Hasil Samsat (Stage 5: canManage(5), Stage 6: canManage(6)) */}
                      <Card className="p-3.5 border border-border bg-card space-y-2.5">
                        <div className="flex items-center justify-between border-b border-border pb-2">
                          <span className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            2. Dokumen Baru / Hasil Samsat ({stage56NewDocSlots.length})
                          </span>
                          {(currentTab !== "Supervisi" ? canManage(5) : canManage(6)) ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenUploadNewDocModal("SUPERVISI")}
                              className="h-6 px-2.5 rounded text-[11px] font-semibold border-primary/30 bg-primary/10 text-primary hover:bg-primary/20 gap-1.5 shadow-2xs"
                            >
                              <Upload className="w-3 h-3" />
                              Upload Dokumen Baru
                            </Button>
                          ) : (
                            <Badge status="neutral" className="text-[11px]">View Only</Badge>
                          )}
                        </div>

                        <OrderDocumentListSection
                          items={stage56NewDocSlots}
                          mode="view"
                          allowUpload={false}
                          allowRemove={currentTab !== "Supervisi" ? canManage(5) : canManage(6)}
                          compact
                          accent="success"
                          orderNo={selectedOrder.orderNo}
                          actionKeyPrefix="m56-doc-remove"
                          actionFeedback={actionFeedback}
                          emptyText="Belum ada dokumen baru atau hasil Samsat diunggah."
                          emptyHint={
                            (currentTab !== "Supervisi" ? canManage(5) : canManage(6))
                              ? "Klik tombol Upload Dokumen Baru di atas untuk melampirkan Notice Pajak, STNK baru, atau Kuitansi."
                              : "Menunggu dokumen hasil Samsat diunggah."
                          }
                          onPreview={(doc) =>
                            handleOpenPreview(
                              doc.name,
                              "Dokumen Hasil Samsat",
                              doc.fileUrl,
                              doc.fileType,
                              doc.documentId
                            )
                          }
                          onRemoveItem={
                            (currentTab !== "Supervisi" ? canManage(5) : canManage(6))
                              ? (doc) => handleRemoveUploadedDoc(doc.key)
                              : undefined
                          }
                        />
                      </Card>
                    </div>
                  </div>

                  {/* 7. Section Persetujuan Keabsahan Dokumen (Stage 5 & Stage 6) */}
                  <Card className="p-4 border border-border bg-card space-y-3.5 shadow-2xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-2.5">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 text-primary" />
                        <div>
                          <h4 className="text-xs font-semibold text-foreground">
                            Status Dokumen &amp; Persetujuan Terpisah
                          </h4>
                          <p className="text-[11px] text-muted-foreground">
                            Simpan Dokumen menyimpan berkas tanpa mengubah status persetujuan. Persetujuan dokumen merupakan tindakan eksplisit terpisah sebelum tombol Lanjut Proses aktif.
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {currentTab !== "Supervisi" ? (
                          isStage5DocApproved ? (
                            <Badge status="success" className="text-xs gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Dokumen Stage 5 Terverifikasi
                            </Badge>
                          ) : selectedOrder.documentsSavedAt ? (
                            <Badge status="info" className="text-xs gap-1">
                              <FileCheck className="w-3 h-3" />
                              Dokumen Tersimpan — Menunggu Persetujuan
                            </Badge>
                          ) : (
                            <Badge status="warning" className="text-xs gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              Belum Diverifikasi (Stage 5)
                            </Badge>
                          )
                        ) : (
                          isStage6DocApproved ? (
                            <Badge status="success" className="text-xs gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              Supervisi Dokumen Disetujui
                            </Badge>
                          ) : selectedOrder.documentsSavedAt ? (
                            <Badge status="info" className="text-xs gap-1">
                              <FileCheck className="w-3 h-3" />
                              Dokumen Tersimpan — Menunggu Approval
                            </Badge>
                          ) : (
                            <Badge status="warning" className="text-xs gap-1">
                              <AlertTriangle className="w-3 h-3" />
                              Menunggu Persetujuan Supervisor
                            </Badge>
                          )
                        )}
                      </div>
                    </div>

                    {/* Detailed Approval Status & Controls */}
                    {currentTab !== "Supervisi" ? (
                      // Stage 5 Document Approval Controls
                      <div className="space-y-3 text-xs">
                        {isStage5DocApproved ? (
                          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 space-y-1 text-emerald-900 dark:text-emerald-200">
                            <div className="flex items-center gap-2 font-medium">
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              <span>Keabsahan dokumen fisik dan hasil Samsat telah disetujui oleh {docApprovalDetails.stage5VerifiedBy || "Admin"}.</span>
                            </div>
                            {docApprovalDetails.stage5VerifiedAt && (
                              <p className="text-[11px] text-muted-foreground pl-6">
                                Waktu persetujuan: {new Date(docApprovalDetails.stage5VerifiedAt).toLocaleString("id-ID")}
                              </p>
                            )}
                            {docApprovalDetails.stage5Notes && (
                              <p className="text-[11px] text-foreground/90 pl-6 italic">
                                Catatan: &quot;{docApprovalDetails.stage5Notes}&quot;
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 space-y-2.5">
                            <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                              <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                              <p className="text-xs">
                                Pastikan berkas fisik asli klien (STNK/BPKB/KTP) dan dokumen hasil Samsat (Notice Pajak baru, STNK baru) telah diperiksa keabsahannya.
                              </p>
                            </div>
                            <ActionInlineError
                              actionKey={`m5-approve-docs:${selectedOrder.orderNo}`}
                              error={actionFeedback.getError(`m5-approve-docs:${selectedOrder.orderNo}`)}
                              onRetry={handleApproveStage5Documents}
                              isRetrying={isSubmittingApproval}
                              onDismiss={() => actionFeedback.clearError(`m5-approve-docs:${selectedOrder.orderNo}`)}
                            />
                            {canManage(5) && (
                              <div className="flex justify-end">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={handleApproveStage5Documents}
                                  disabled={isSubmittingApproval}
                                  className="h-8 text-xs font-semibold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                  {isSubmittingApproval ? (
                                    <>
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                      Menyimpan...
                                    </>
                                  ) : (
                                    <>
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      Setujui Dokumen (Stage 5)
                                    </>
                                  )}
                                </Button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ) : (
                      // Stage 6 Document Approval Controls
                      <div className="space-y-3 text-xs">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="p-2.5 rounded border border-border bg-muted/20">
                            <span className="text-[10px] text-muted-foreground uppercase font-semibold block">Verifikasi Stage 5 (Admin Loket)</span>
                            <div className="flex items-center gap-1.5 mt-1">
                              {isStage5DocApproved ? (
                                <>
                                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                                    Disetujui ({docApprovalDetails.stage5VerifiedBy || "Admin"})
                                  </span>
                                </>
                              ) : (
                                <>
                                  <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                                  <span className="text-xs font-medium text-amber-700 dark:text-amber-300">Belum Disetujui</span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="p-2.5 rounded border border-border bg-muted/20">
                            <span className="text-[10px] text-muted-foreground uppercase font-semibold block">Supervisi Stage 6 (Supervisor)</span>
                            <div className="flex items-center gap-1.5 mt-1">
                              {isStage6DocApproved ? (
                                <>
                                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                                  <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                                    Disetujui ({docApprovalDetails.stage6ApprovedBy || "SPV"})
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Clock className="w-3.5 h-3.5 text-amber-600" />
                                  <span className="text-xs font-medium text-amber-700 dark:text-amber-300">Menunggu Review SPV</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        {isStage6DocApproved ? (
                          <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 space-y-1 text-emerald-900 dark:text-emerald-200">
                            <div className="flex items-center gap-2 font-medium">
                              <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                              <span>Supervisi dokumen telah disetujui oleh {docApprovalDetails.stage6ApprovedBy || "Supervisor"}.</span>
                            </div>
                            {docApprovalDetails.stage6ApprovedAt && (
                              <p className="text-[11px] text-muted-foreground pl-6">
                                Waktu persetujuan: {new Date(docApprovalDetails.stage6ApprovedAt).toLocaleString("id-ID")}
                              </p>
                            )}
                            {docApprovalDetails.stage6Notes && (
                              <p className="text-[11px] text-foreground/90 pl-6 italic">
                                Catatan SPV: &quot;{docApprovalDetails.stage6Notes}&quot;
                              </p>
                            )}
                          </div>
                        ) : (
                          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/25 space-y-2.5">
                            <div className="flex items-start gap-2 text-amber-900 dark:text-amber-200">
                              <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                              <div className="space-y-1">
                                <p className="text-xs">
                                  Penyimpanan dokumen tidak otomatis menyetujui order. Gunakan <strong>Simpan Dokumen</strong> di bawah kapan saja untuk menyimpan berkas, dan tekan <strong>Setujui Dokumen (Supervisor Stage 6)</strong> secara terpisah bila siap dilanjutkan ke Pengantaran.
                                </p>
                                {selectedOrder.documentsSavedAt && (
                                  <p className="text-[11px] text-blue-700 dark:text-blue-300 font-medium">
                                    Dokumen tersimpan{selectedOrder.documentsSavedBy ? ` oleh ${selectedOrder.documentsSavedBy}` : ""} pada {new Date(selectedOrder.documentsSavedAt).toLocaleString("id-ID")} — status persetujuan tetap menunggu approval eksplisit Supervisor.
                                  </p>
                                )}
                              </div>
                            </div>
                            {canManage(6) ? (
                              <>
                                <ActionInlineError
                                  actionKey={`m6-approve-docs:${selectedOrder.orderNo}`}
                                  error={actionFeedback.getError(`m6-approve-docs:${selectedOrder.orderNo}`)}
                                  onRetry={handleApproveStage6Documents}
                                  isRetrying={isSubmittingApproval}
                                  onDismiss={() => actionFeedback.clearError(`m6-approve-docs:${selectedOrder.orderNo}`)}
                                />
                                <div className="flex justify-end">
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={handleApproveStage6Documents}
                                    disabled={isSubmittingApproval}
                                    className="h-8 text-xs font-semibold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                                  >
                                    {isSubmittingApproval ? (
                                      <>
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                        Menyimpan...
                                      </>
                                    ) : (
                                      <>
                                        <ShieldCheck className="w-3.5 h-3.5" />
                                        Setujui Dokumen (Supervisor Stage 6)
                                      </>
                                    )}
                                  </Button>
                                </div>
                              </>
                            ) : (
                              <p className="text-[11px] text-muted-foreground italic">
                                * Anda tidak memiliki izin aksi untuk menyetujui dokumen tahap Supervisi (Stage 6).
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </Card>
                </div>
              );
            })()}
          </ScrollArea>

          <DialogFooter className="p-4 border-t border-border bg-muted/10 shrink-0 flex flex-col gap-2.5">
            {selectedOrder && (
              <>
                <ActionInlineError
                  actionKey={
                    currentTab === "Supervisi"
                      ? `m6-save-docs:${selectedOrder.orderNo}`
                      : `m5-save:${selectedOrder.orderNo}`
                  }
                  error={actionFeedback.getError(
                    currentTab === "Supervisi"
                      ? `m6-save-docs:${selectedOrder.orderNo}`
                      : `m5-save:${selectedOrder.orderNo}`
                  )}
                  onDismiss={() =>
                    actionFeedback.clearError(
                      currentTab === "Supervisi"
                        ? `m6-save-docs:${selectedOrder.orderNo}`
                        : `m5-save:${selectedOrder.orderNo}`
                    )
                  }
                  className="w-full"
                />
                {currentTab !== "Supervisi" && (
                  <ActionInlineError
                    actionKey={`m5-save-docs:${selectedOrder.orderNo}`}
                    error={actionFeedback.getError(`m5-save-docs:${selectedOrder.orderNo}`)}
                    onDismiss={() => actionFeedback.clearError(`m5-save-docs:${selectedOrder.orderNo}`)}
                    className="w-full"
                  />
                )}
              </>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-between items-stretch sm:items-center gap-2 w-full">
              <Button
                variant="outline"
                onClick={closeFinalCostWorkspace}
                disabled={isSubmittingFinalCost || isSubmittingApproval || isSubmittingDocsSave || isAdvancing}
                className="w-full sm:w-auto"
              >
                {currentTab === "Supervisi" && !canManage(6) ? "Tutup" : "Batal"}
              </Button>
              {currentTab === "Supervisi" ? (
                canManage(6) ? (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                    <Button
                      type="button"
                      onClick={() => handleSaveStage56DocumentsOnly(6)}
                      disabled={isSubmittingDocsSave || isSubmittingApproval || isAdvancing}
                      className="gap-2 w-full sm:w-auto font-medium"
                    >
                      {isSubmittingDocsSave ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Menyimpan...
                        </>
                      ) : (
                        <>
                          <FileCheck className="w-4 h-4" />
                          Simpan Dokumen
                        </>
                      )}
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground italic">
                    <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
                    <span>Mode Tinjauan: Anda tidak memiliki izin aksi Supervisi (Stage 6)</span>
                  </div>
                )
              ) : canManage(5) ? (
                (() => {
                  const isStage5CostVerified = hasStage5CostVerification(selectedOrder);
                  const isStage5Dirty = Boolean(selectedOrder?.orderNo && stage5DirtyOrders[selectedOrder.orderNo]);
                  const isBusy = isSubmittingFinalCost || isSubmittingDocsSave || isSubmittingApproval || isAdvancing;
                  const showSaveReconcilBtn = canShowStage5ReconciliationButton({
                    canManageStage5: true,
                    isCostVerified: isStage5CostVerified,
                    isEditing: isEditingFinalCost,
                    isDirty: isStage5Dirty,
                  });
                  const canExecuteSaveReconcil = canExecuteStage5ReconciliationSave({
                    canManageStage5: true,
                    isCostVerified: isStage5CostVerified,
                    isEditing: isEditingFinalCost,
                    isDirty: isStage5Dirty,
                    isBusy,
                  });

                  return (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 flex-wrap justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => handleSaveStage56DocumentsOnly(5)}
                        disabled={isBusy}
                        className="gap-2 w-full sm:w-auto font-medium"
                      >
                        {isSubmittingDocsSave ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            Menyimpan...
                          </>
                        ) : (
                          <>
                            <FileCheck className="w-4 h-4" />
                            Simpan Dokumen
                          </>
                        )}
                      </Button>
                      {showSaveReconcilBtn ? (
                        <Button
                          type="button"
                          onClick={handleSaveReconciliationOnly}
                          disabled={!canExecuteSaveReconcil}
                          title={
                            isStage5CostVerified && !isStage5Dirty
                              ? "Belum ada perubahan biaya baru untuk disimpan"
                              : "Simpan rekonsiliasi biaya final Stage 5"
                          }
                          className="gap-2 w-full sm:w-auto font-medium"
                        >
                          {isSubmittingFinalCost ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" />
                              Menyimpan...
                            </>
                          ) : (
                            <>
                              <CheckCircle className="w-4 h-4" />
                              Simpan Rekonsiliasi
                            </>
                          )}
                        </Button>
                      ) : (
                        <Badge status="success" className="h-8 px-3 text-xs gap-1.5 justify-center">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Rekonsiliasi Tersimpan
                        </Badge>
                      )}
                    </div>
                  );
                })()
              ) : (
                <div className="flex items-center gap-2 text-xs text-muted-foreground italic">
                  <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Mode Tinjauan: Hanya tampilan detail</span>
                </div>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* 7. OPERATIONAL WORKSPACE: PENGANTARAN                     */}
      {/* ======================================================== */}
      <Dialog
        open={isDeliveryWorkspaceOpen}
        onOpenChange={(open) => {
          if (!open && (actionFeedback.isAnyLoading("m7-") || isAdvancing)) return;
          setIsDeliveryWorkspaceOpen(open);
        }}
      >
        <DialogContent className="w-full sm:max-w-2xl lg:max-w-3xl max-h-[90dvh] bg-card text-card-foreground p-0 overflow-hidden flex flex-col">
          <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border bg-muted/20 shrink-0">
            <div className="flex items-center justify-between">
              <Badge status={7} className="text-xs">
                Stage 7 — Pengantaran Dokumen
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">{selectedOrder?.nopol}</span>
            </div>
            <DialogTitle className="text-base sm:text-lg font-semibold text-foreground mt-1">
              Atur Pengantaran Dokumen — {selectedOrder?.orderNo}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Konfirmasi alamat pengembalian berkas dan jadwalkan messenger pengantar
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="flex-1 p-4 sm:p-5 overflow-y-auto">
            {selectedOrder && (
              <div className="space-y-4 text-xs">
                {/* Context Card */}
                <div className="p-4 rounded-lg bg-muted/30 border border-border space-y-3">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Konteks Order & Alamat Pengantaran Dokumen
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <p className="text-muted-foreground">Penerima Dokumen</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.customer}</p>
                      <p className="font-mono text-[11px] text-muted-foreground">{selectedOrder.nomorHP || "-"}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Jenis Pengurusan</p>
                      <p className="font-medium text-foreground mt-0.5">{selectedOrder.layanan}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Kendaraan & Nomor Polisi</p>
                      <p className="font-mono text-foreground font-semibold mt-0.5">{selectedOrder.nopol}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Total Tagihan Final</p>
                      <p className="font-mono text-emerald-600 dark:text-emerald-400 font-semibold mt-0.5">
                        Rp {(resolveOrderStageCostDisplay(selectedOrder, buildStageMutasiBaseMaps(selectedOrder)).displayTotal || 0).toLocaleString('id-ID')}
                      </p>
                    </div>
                  </div>
                  <Separator />
                  <div className="space-y-1.5">
                    <p className="text-muted-foreground font-semibold flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-primary" />
                      Alamat Pengantaran Dokumen:
                    </p>
                    <div className="pl-5">
                      {renderAddress(
                        selectedOrder.alamatPengantaran,
                        selectedOrder.detailAlamatPengembalian,
                        selectedOrder.domisiliPengembalian || selectedOrder.wilayahSamsatTujuan || selectedOrder.wilayahSamsatAsal
                      )}
                    </div>
                  </div>
                </div>

                {/* Mode Selector */}
                <div className="flex border-b border-border">
                  <button
                    type="button"
                    onClick={() => setDeliveryMode("jadwal")}
                    className={cn(
                      "px-3 py-2 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5",
                      deliveryMode === "jadwal"
                        ? "border-primary text-primary font-semibold"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Truck className="w-3.5 h-3.5" />
                    Penugasan Messenger Pengantar
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryMode("langsung")}
                    className={cn(
                      "px-3 py-2 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5",
                      deliveryMode === "langsung"
                        ? "border-primary text-primary font-semibold"
                        : "border-transparent text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <FileCheck className="w-3.5 h-3.5" />
                    Serah Terima di Loket / Kantor Langsung
                  </button>
                </div>

                {deliveryMode === "jadwal" ? (
                  /* Scheduling Form */
                  <Card className="p-4 border border-border bg-card space-y-4">
                    <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                      <Truck className="w-4 h-4 text-primary" />
                      Penugasan Pengantaran
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs text-foreground">Tanggal Pengantaran</Label>
                        <Input
                          type="date"
                          value={deliveryData.tanggalPengantaran}
                          onChange={(e) => {
                            actionFeedback.clearError(`m7-save-schedule:${selectedOrder.orderNo}`);
                            setDeliveryData({ ...deliveryData, tanggalPengantaran: e.target.value });
                          }}
                          className="bg-input-background h-9 text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-foreground">Tugaskan Messenger</Label>
                        <Select
                          value={deliveryData.messenger}
                          onValueChange={(val) => {
                            actionFeedback.clearError(`m7-save-schedule:${selectedOrder.orderNo}`);
                            setMessengerAmbiguityNotice((prev) => ({ ...prev, stage7: null }));
                            setDeliveryData({ ...deliveryData, messenger: val });
                          }}
                        >
                          <SelectTrigger className="bg-input-background h-9 text-xs">
                            <SelectValue placeholder="Pilih Messenger" />
                          </SelectTrigger>
                          <SelectContent>
                            {activeMessengers.length === 0 ? (
                              <div className="p-3 text-center text-xs text-muted-foreground">
                                Tidak ada messenger aktif tersedia
                              </div>
                            ) : (
                              activeMessengers.map((m) => (
                                <SelectItem key={m.id || m.nama} value={m.id || m.nama} className="text-xs">
                                  <div className="flex items-center justify-between w-full gap-2">
                                    <span className="font-medium text-foreground">{m.nama}</span>
                                    {m.id && (
                                      <span className="text-[11px] text-muted-foreground font-mono">{m.id}</span>
                                    )}
                                  </div>
                                </SelectItem>
                              ))
                            )}
                          </SelectContent>
                        </Select>
                        {messengerAmbiguityNotice.stage7 && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1.5 mt-1">
                            {messengerAmbiguityNotice.stage7}
                          </p>
                        )}
                      </div>
                    </div>
                  </Card>
                ) : (
                  /* Direct Handover Form */
                  <Card className="p-4 border border-border bg-card space-y-4">
                    <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                      <FileCheck className="w-4 h-4 text-emerald-600" />
                      Catat Serah Terima Dokumen di Loket / Kantor
                    </h4>
                    <p className="text-[11px] text-muted-foreground">
                      Gunakan formulir ini jika pelanggan datang langsung ke loket biro jasa atau serah terima berkas selesai diserahkan di kantor tanpa kurir pengantar.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs text-foreground">Nama Penerima Berkas (Opsional)</Label>
                        <Input
                          placeholder="Default: Nama customer..."
                          value={directHandoverData.recipientName}
                          onChange={(e) => {
                            actionFeedback.clearError(`m7-handover-save:${selectedOrder.orderNo}`);
                            setDirectHandoverData({ ...directHandoverData, recipientName: e.target.value });
                          }}
                          className="bg-input-background h-9 text-xs"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs text-foreground">Hubungan dengan Pelanggan</Label>
                        <Select
                          value={directHandoverData.relationship}
                          onValueChange={(val) => setDirectHandoverData({ ...directHandoverData, relationship: val })}
                        >
                          <SelectTrigger className="bg-input-background h-9 text-xs">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Pemilik Langsung" className="text-xs">Pemilik Langsung</SelectItem>
                            <SelectItem value="Keluarga Serumah" className="text-xs">Keluarga Serumah</SelectItem>
                            <SelectItem value="Staff / Karyawan Kantor" className="text-xs">Staff / Karyawan Kantor</SelectItem>
                            <SelectItem value="Supir / Perwakilan" className="text-xs">Supir / Perwakilan</SelectItem>
                            <SelectItem value="Lainnya" className="text-xs">Lainnya</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </Card>
                )}
              </div>
            )}
          </ScrollArea>

          <DialogFooter className="p-4 border-t border-border bg-muted/10 shrink-0 flex flex-col gap-2.5">
            {selectedOrder && (
              <>
                <ActionInlineError
                  actionKey={`m7-handover-save:${selectedOrder.orderNo}`}
                  error={actionFeedback.getError(`m7-handover-save:${selectedOrder.orderNo}`)}
                  onRetry={handleSaveDirectHandover}
                  isRetrying={actionFeedback.isLoading(`m7-handover-save:${selectedOrder.orderNo}`)}
                  onDismiss={() => actionFeedback.clearError(`m7-handover-save:${selectedOrder.orderNo}`)}
                  className="w-full"
                />
                <ActionInlineError
                  actionKey={`m7-save-schedule:${selectedOrder.orderNo}`}
                  error={actionFeedback.getError(`m7-save-schedule:${selectedOrder.orderNo}`)}
                  onRetry={handleSaveDelivery}
                  isRetrying={actionFeedback.isLoading(`m7-save-schedule:${selectedOrder.orderNo}`)}
                  onDismiss={() => actionFeedback.clearError(`m7-save-schedule:${selectedOrder.orderNo}`)}
                  className="w-full"
                />
              </>
            )}
            <div className="flex flex-col-reverse sm:flex-row sm:justify-between items-stretch sm:items-center gap-2 w-full">
              <Button
                variant="outline"
                disabled={actionFeedback.isAnyLoading("m7-") || isAdvancing}
                onClick={() => setIsDeliveryWorkspaceOpen(false)}
                className="w-full sm:w-auto"
              >
                {canManage(7) ? "Batal" : "Tutup"}
              </Button>
              {canManage(7) && (
                <div className="flex flex-col sm:flex-row gap-2">
                  {deliveryMode === "langsung" ? (
                    <Button
                      onClick={handleSaveDirectHandover}
                      disabled={actionFeedback.isAnyLoading("m7-") || isAdvancing}
                      className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white w-full sm:w-auto font-medium"
                    >
                      {selectedOrder && actionFeedback.isLoading(`m7-handover-save:${selectedOrder.orderNo}`) ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Menyimpan...
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-4 h-4" />
                          Simpan Serah Terima Dokumen
                        </>
                      )}
                    </Button>
                  ) : (
                    <Button
                      onClick={handleSaveDelivery}
                      disabled={actionFeedback.isAnyLoading("m7-") || isAdvancing}
                      className="gap-2 w-full sm:w-auto font-medium"
                    >
                      {selectedOrder && actionFeedback.isLoading(`m7-save-schedule:${selectedOrder.orderNo}`) ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Menyimpan...
                        </>
                      ) : (
                        <>
                          <Truck className="w-4 h-4" />
                          Simpan Jadwal Pengantaran
                        </>
                      )}
                    </Button>
                  )}
                </div>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* 8. ARCHIVE CONFIRMATION DIALOG: SIMPAN KE RIWAYAT ORDER */}
      {/* ======================================================== */}
      <Dialog
        open={isArchiveDialogOpen}
        onOpenChange={(open) => {
          if (!open && (actionFeedback.isAnyLoading("m8-") || isAdvancing)) return;
          setIsArchiveDialogOpen(open);
        }}
      >
        <DialogContent className="w-full sm:max-w-xl max-h-[90dvh] bg-card text-card-foreground p-4 sm:p-5 overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
              <Archive className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              Stage 8 — Penyelesaian Serah Terima Dokumen
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground pt-1">
              Verifikasi kelengkapan dokumen hasil Samsat dan status finansial sebelum menyimpan order ke riwayat
            </DialogDescription>
          </DialogHeader>

          {selectedOrder && (() => {
            const paid = selectedOrder.payment?.dibayar || 0;
            const computedStage8Total = computeOrderStage8FinalTotal(selectedOrder);
            const total = selectedOrder.isExplicitZero
              ? 0
              : (computedStage8Total > 0 ? computedStage8Total : (selectedOrder.payment?.totalBiaya ?? selectedOrder.totalEstimasi ?? 0));
            const kurang = selectedOrder.payment?.kurang || 0;
            const isUnderpaid = kurang > 0;
            const isRefundPending = selectedOrder.payment?.refundStatus === "PENDING" && (selectedOrder.payment?.overpayment || 0) > 0;
            const overpayment = selectedOrder.payment?.overpayment || 0;
            const isFinanciallySettled = !isUnderpaid && !isRefundPending && selectedOrder.payment?.statusPembayaran === "Lunas";

            return (
              <div className="space-y-4 my-2 text-xs">
                {/* 1. Order Summary */}
                <div className="p-3 rounded-lg bg-muted/30 border border-border space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Nomor Order:</span>
                    <span className="font-mono text-primary font-semibold">{selectedOrder.orderNo}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Nama Customer:</span>
                    <span className="font-medium text-foreground">{selectedOrder.customer} ({selectedOrder.nomorHP})</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Nomor Polisi:</span>
                    <span className="font-mono font-medium">{selectedOrder.nopol} ({selectedOrder.jenisKendaraan || "Kendaraan"})</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Jenis Pengurusan:</span>
                    <span>{selectedOrder.layanan}</span>
                  </div>
                </div>

                {/* 2. Dua Konsep Terpisah: Status Operasional VS Status Finansial (Section 6) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Status Operasional */}
                  <div className="p-3 rounded-lg border border-emerald-500/25 bg-emerald-500/5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        Status Operasional
                      </span>
                      <Badge status="success" className="text-[10px] px-2 py-0.5 font-bold">
                        SELESAI
                      </Badge>
                    </div>
                    <div className="flex items-center gap-1.5 pt-0.5 text-emerald-700 dark:text-emerald-300 font-semibold text-xs">
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                      <span>Dokumen Telah Diterima Customer</span>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Proses pengurusan di Samsat dan penyerahan fisik berkas kepada customer telah tuntas.
                    </p>
                  </div>

                  {/* Status Finansial */}
                  <div className={cn(
                    "p-3 rounded-lg border space-y-1.5",
                    isUnderpaid 
                      ? "border-rose-500/30 bg-rose-500/5" 
                      : isRefundPending 
                      ? "border-blue-500/30 bg-blue-500/5" 
                      : "border-emerald-500/25 bg-emerald-500/5"
                  )}>
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider">
                        Status Finansial
                      </span>
                      {isUnderpaid ? (
                        <Badge status="error" className="text-[10px] px-2 py-0.5 font-bold">
                          JATUH TEMPO
                        </Badge>
                      ) : isRefundPending ? (
                        <Badge status="info" className="text-[10px] px-2 py-0.5 font-bold">
                          REFUND PENDING
                        </Badge>
                      ) : (
                        <Badge status="success" className="text-[10px] px-2 py-0.5 font-bold">
                          LUNAS
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center justify-between pt-0.5">
                      <span className="font-semibold text-foreground text-xs">
                        {isUnderpaid ? "KURANG BAYAR" : isRefundPending ? "LEBIH BAYAR" : "LUNAS"}
                      </span>
                      <span className={cn(
                        "font-mono font-bold text-xs",
                        isUnderpaid ? "text-rose-600 dark:text-rose-400" : isRefundPending ? "text-blue-600 dark:text-blue-400" : "text-emerald-600 dark:text-emerald-400"
                      )}>
                        {isUnderpaid ? `Rp ${kurang.toLocaleString('id-ID')}` : isRefundPending ? `Rp ${overpayment.toLocaleString('id-ID')}` : `Rp 0`}
                      </span>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Terbayar: Rp {paid.toLocaleString('id-ID')} / Total: Rp {total.toLocaleString('id-ID')}
                    </p>
                  </div>
                </div>

                {/* Financial Action & Notification Banner */}
                {isRefundPending && (
                  <div className="p-3 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-900 dark:text-blue-200 space-y-2">
                    <div className="flex items-start gap-2">
                      <Info className="w-4 h-4 shrink-0 text-blue-600 mt-0.5" />
                      <div>
                        <p className="font-semibold">Kelebihan Bayar: Rp {overpayment.toLocaleString('id-ID')} (Refund / Cashback Pending)</p>
                        <p className="text-[11px] opacity-90 mt-0.5">
                          Kelebihan dana otomatis tercatat pada menu Cashback Terpending untuk diproses via Kas Kantor.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {isFinanciallySettled && (
                  <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                    <CheckCircle className="w-4 h-4 shrink-0 text-emerald-600" />
                    <span>Finansial Lunas & Selesai. Order memenuhi syarat penuh untuk masuk ke <strong>Rekap Order</strong>.</span>
                  </div>
                )}
              </div>
            );
          })()}

          <DialogFooter className="gap-2.5 flex flex-col pt-2 border-t border-border">
            {selectedOrder && (
              <ActionInlineError
                actionKey={`m8-archive:${selectedOrder.orderNo}`}
                error={actionFeedback.getError(`m8-archive:${selectedOrder.orderNo}`)}
                onDismiss={() => actionFeedback.clearError(`m8-archive:${selectedOrder.orderNo}`)}
                className="w-full"
              />
            )}
            <div className="gap-2 flex flex-col-reverse sm:flex-row sm:justify-end w-full">
              <Button
                variant="outline"
                disabled={actionFeedback.isAnyLoading("m8-") || isAdvancing}
                onClick={() => setIsArchiveDialogOpen(false)}
                className="w-full sm:w-auto"
              >
                {canManage(8) ? "Batal" : "Tutup"}
              </Button>
              {canManage(8) && (
                <Button
                  onClick={handleArchiveOrder}
                  disabled={actionFeedback.isAnyLoading("m8-") || isAdvancing}
                  className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white w-full sm:w-auto"
                >
                  <Check className="w-4 h-4" />
                  Selesaikan Alur & Arsipkan Order
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* UPLOAD DOKUMEN BARU MODAL (Nama Dokumen + File)          */}
      {/* ======================================================== */}
      <Dialog
        open={isUploadNewDocModalOpen}
        onOpenChange={(open) => {
          if (!open && isSubmittingNewDoc) return;
          setIsUploadNewDocModalOpen(open);
        }}
      >
        <DialogContent className="w-full sm:max-w-md bg-card text-card-foreground p-5">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold flex items-center gap-2">
              <Upload className="w-4 h-4 text-primary" />
              Tambah Dokumen Baru
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Unggah berkas resmi baru (PDF, JPG, PNG maks 5MB) untuk melengkapi arsip order
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* 1. Nama Dokumen */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                Nama Dokumen <span className="text-destructive">*</span>
              </Label>
              <Input
                placeholder="Contoh: STNK Asli Baru, SKPD / Pajak Baru, Faktur..."
                value={newDocName}
                disabled={isSubmittingNewDoc}
                onChange={(e) => {
                  setNewDocName(e.target.value);
                  setNewDocError("");
                  actionFeedback.clearError(`upload-new-doc:${selectedOrder?.orderNo || "none"}`);
                }}
                className="bg-input-background h-9 text-xs"
              />
            </div>

            {/* 2. File Dokumen */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                File Dokumen <span className="text-destructive">*</span>
              </Label>
              <div className="flex flex-col gap-2">
                <input
                  id="new-doc-file-input"
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.heic,.HEIC"
                  disabled={isSubmittingNewDoc}
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files[0]) {
                      const f = e.target.files[0];
                      const docKey = `upload-new-doc:${selectedOrder?.orderNo || "none"}`;
                      const isPdf = f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf");
                      if (isPdf && f.size > 5 * 1024 * 1024) {
                        const sizeMsg = "Ukuran file PDF melebihi batas 5MB. Pilih berkas yang lebih kecil.";
                        setNewDocError(sizeMsg);
                        actionFeedback.setError(docKey, {
                          statusCode: 422,
                          code: "VALIDATION_ERROR",
                          message: sizeMsg,
                          field: "newDocFile",
                        });
                        return;
                      }
                      setNewDocFile(f);
                      setNewDocError("");
                      actionFeedback.clearError(docKey);
                      if (!newDocName.trim()) {
                        const baseName = f.name.replace(/\.[^/.]+$/, "").replace(/_/g, " ");
                        setNewDocName(baseName);
                      }
                    }
                  }}
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isSubmittingNewDoc}
                    onClick={() => document.getElementById("new-doc-file-input")?.click()}
                    className="h-9 text-xs gap-1.5 shrink-0"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {newDocFile ? "Ganti File" : "Pilih File"}
                  </Button>
                  <span className="text-xs text-muted-foreground truncate flex-1">
                    {newDocFile ? `${newDocFile.name} (${formatFileSize(newDocFile.size)})` : "Belum ada file dipilih"}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Format yang didukung: PDF, JPEG, JPG, PNG, HEIC (Maksimal 5MB)
                </p>
              </div>
            </div>

            {/* Upload Error Message */}
            <ActionInlineError
              actionKey={`upload-new-doc:${selectedOrder?.orderNo || "none"}`}
              error={
                (selectedOrder && actionFeedback.getError(`upload-new-doc:${selectedOrder.orderNo}`)) ||
                actionFeedback.getError("upload-new-doc:none") ||
                newDocError ||
                null
              }
              onRetry={handleSaveNewDocument}
              isRetrying={isSubmittingNewDoc}
              onDismiss={() => {
                setNewDocError("");
                actionFeedback.clearError(`upload-new-doc:${selectedOrder?.orderNo || "none"}`);
                actionFeedback.clearError("upload-new-doc:none");
              }}
            />
          </div>

          <DialogFooter className="gap-2 sm:gap-0 sm:justify-end">
            <Button
              variant="outline"
              size="sm"
              disabled={isSubmittingNewDoc}
              onClick={() => setIsUploadNewDocModalOpen(false)}
              className="h-8 text-xs"
            >
              Batal
            </Button>
            <Button
              size="sm"
              disabled={isSubmittingNewDoc}
              onClick={handleSaveNewDocument}
              className="h-8 text-xs bg-primary text-primary-foreground hover:bg-primary/90 font-medium gap-1.5"
            >
              {isSubmittingNewDoc ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Mengunggah...
                </>
              ) : (
                "Simpan Dokumen"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* DOCUMENT PREVIEW MODAL                                   */}
      {/* ======================================================== */}
      <DocumentPreviewModal
        isOpen={!!previewDoc}
        onClose={handleClosePreview}
        title={previewDoc?.type ? `Preview Dokumen — ${previewDoc.type}` : "Preview Dokumen"}
        documentName={previewDoc?.name}
        rawUrl={previewDoc?.fileUrl}
        fileType={previewDoc?.fileType}
        documentId={previewDoc?.documentId}
      />

      {/* Confirmation Dialog: Verifikasi Pembayaran Lunas (Stage 1) */}
      <AlertDialog open={isConfirmPaymentDialogOpen} onOpenChange={(open) => { if (!open && !isVerifyingPayment) setIsConfirmPaymentDialogOpen(false); }}>
        <AlertDialogContent className="border-border sm:max-w-md bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
              <CheckCircle className="w-4 h-4 text-emerald-600" />
              Konfirmasi Verifikasi Pembayaran Awal
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-xs text-muted-foreground pt-1 space-y-3">
              <p className="leading-relaxed">
                Pastikan nominal pembayaran untuk order ini sesuai bukti transfer / kas loket. Setelah dikonfirmasi, nominal terkonfirmasi menjadi acuan perhitungan sisa tagihan atau kelebihan bayar.
              </p>
              {selectedOrder && (
                <div className="rounded-lg border border-border/80 bg-muted/30 p-3 space-y-1.5 text-xs">
                  <div className="flex justify-between items-center py-0.5 border-b border-border/40">
                    <span className="text-muted-foreground">No Order:</span>
                    <span className="font-mono font-semibold text-foreground">{selectedOrder.orderNo}</span>
                  </div>
                  <div className="flex justify-between items-center py-0.5 border-b border-border/40">
                    <span className="text-muted-foreground">Customer:</span>
                    <span className="font-medium text-foreground">{selectedOrder.customer}</span>
                  </div>
                  <div className="flex justify-between items-center py-0.5 border-b border-border/40">
                    <span className="text-muted-foreground">Total Tagihan:</span>
                    <span className="font-mono font-semibold text-foreground">
                      Rp {(selectedOrder.payment?.totalBiaya || selectedOrder.totalEstimasi || 0).toLocaleString("id-ID")}
                    </span>
                  </div>
                  <div className="flex justify-between items-center py-0.5">
                    <span className="text-muted-foreground font-semibold">Nominal Terkonfirmasi:</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                      Rp {(parseFloat(editPaymentAmount.replace(/[^0-9]/g, "")) || selectedOrder.payment?.nominalDibayarAwal || selectedOrder.payment?.totalBiaya || 0).toLocaleString("id-ID")}
                    </span>
                  </div>
                  {!selectedOrder.payment?.buktiPembayaran?.fileUrl && (
                    <div className="mt-2 p-2 rounded bg-muted/50 border border-border text-[11px] text-muted-foreground flex items-start gap-1.5">
                      <Info className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                      <span>Bukti pembayaran belum dilampirkan (opsional). Anda dapat langsung melanjutkan konfirmasi pembayaran.</span>
                    </div>
                  )}
                </div>
              )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {selectedOrder && (
            <ActionInlineError
              actionKey={`confirm-payment:${selectedOrder.orderNo}`}
              error={actionFeedback.getError(`confirm-payment:${selectedOrder.orderNo}`)}
              onRetry={handleMarkPaymentVerified}
              isRetrying={isVerifyingPayment}
              onDismiss={() => actionFeedback.clearError(`confirm-payment:${selectedOrder.orderNo}`)}
              className="mt-2"
            />
          )}
          <AlertDialogFooter className="mt-4 gap-2">
            <AlertDialogCancel disabled={isVerifyingPayment} className="h-8 text-xs font-medium">
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isVerifyingPayment}
              onClick={(e) => {
                e.preventDefault();
                handleMarkPaymentVerified();
              }}
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isVerifyingPayment ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Memverifikasi...
                </>
              ) : (
                "Konfirmasi & Simpan"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirmation Dialog: Pindah Proses Selanjutnya (Popup Pengingat Verifikasi) */}
      <AlertDialog
        open={advanceConfirmData?.isOpen || false}
        onOpenChange={(open) => {
          if (!open && !isAdvancing) {
            if (advanceConfirmData?.orderNo) {
              actionFeedback.clearError(`confirm-advance:${advanceConfirmData.orderNo}`);
            }
            setAdvanceConfirmData(null);
          }
        }}
      >
        <AlertDialogContent className="border-border sm:max-w-md bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold flex items-center gap-2 text-foreground">
              <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
              Konfirmasi Pindah Proses Selanjutnya
            </AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="text-xs text-muted-foreground pt-1 space-y-2.5">
              <p className="leading-relaxed">
                Apakah Anda yakin ingin memindahkan order <strong className="text-foreground font-mono font-semibold">{advanceConfirmData?.orderNo}</strong> ke proses berikutnya?
              </p>
              <div className="p-2.5 rounded-lg bg-primary/10 border border-primary/25 text-primary text-xs font-semibold text-center flex items-center justify-center gap-2">
                <span>Tahap Tujuan:</span>
                <span className="underline decoration-primary/40 font-bold">{advanceConfirmData?.targetStage}</span>
              </div>
              <div className="rounded-lg border border-border/80 bg-muted/30 p-2.5 text-xs space-y-1">
                <span className="font-semibold text-foreground flex items-center gap-1.5">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                  Pengingat Verifikasi Data:
                </span>
                <p className="text-muted-foreground leading-relaxed">
                  {advanceConfirmData?.summaryText}
                </p>
              </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          {advanceConfirmData?.orderNo && (
            <ActionInlineError
              actionKey={`confirm-advance:${advanceConfirmData.orderNo}`}
              error={actionFeedback.getError(`confirm-advance:${advanceConfirmData.orderNo}`)}
              onRetry={() => {
                if (advanceConfirmData?.onConfirm) {
                  advanceConfirmData.onConfirm();
                }
              }}
              isRetrying={isAdvancing}
              onDismiss={() => actionFeedback.clearError(`confirm-advance:${advanceConfirmData.orderNo}`)}
              className="mt-2"
            />
          )}
          <AlertDialogFooter className="mt-3 gap-2">
            <AlertDialogCancel
              disabled={isAdvancing}
              className="h-8 text-xs font-medium"
            >
              Batal / Periksa Kembali
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isAdvancing}
              onClick={async (e) => {
                e.preventDefault();
                if (advanceConfirmData?.onConfirm) {
                  await advanceConfirmData.onConfirm();
                }
              }}
              className="h-8 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-semibold shadow-xs flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isAdvancing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Memproses...
                </>
              ) : (
                <>
                  <ArrowRight className="w-3.5 h-3.5" />
                  Ya, Lanjutkan Proses
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      </>
      )}
    </div>
  );
}
