import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router";
import { motion } from "motion/react";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Separator } from "./ui/separator";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { Badge, getStatusBadgeClass } from "./ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { DataTableShell, DataTableEmptyRow } from "./ui/data-table";
import { TablePagination } from "./ui/TablePagination";
import {
  Plus,
  Search,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  Truck,
  PackageOpen,
  Eye,
  RotateCcw,
  ShieldAlert,
  FileText,
  Check,
  CheckCircle2,
  AlertTriangle,
  Info,
  Play,
  ArrowRight,
  UserCheck,
  Calendar,
  History,
  Wallet,
  Building2,
  ExternalLink,
  Receipt,
  CheckCheck,
  Layers,
  ArrowRightLeft,
  Trash2,
  RefreshCw,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "./ui/dialog";
import { Checkbox } from "./ui/checkbox";
import { Label } from "./ui/label";
import { toast } from "sonner";
import { useOrderStore, orderStore, OperationalOrder, StageName } from "../data/orderStore";
import {
  deriveMessengerTasksFromOrders,
  deriveAssignedMessengerTasks,
  isTaskAssignedMessenger,
  calculateOrderTagihan,
  MessengerTaskItem,
  resolveMessengerEmployeeId,
  completeMessengerPickup,
  completeSamsatProcess,
  completeSamsatResultPickup,
  completeMessengerDelivery,
  startMessengerTask,
  deriveSingleTaskFromOrder,
  updateMessengerTaskStatusAction,
  updateMessengerComponent,
  addSamsatComponentToOrder,
  buildMergedSamsatComponentsForTask,
  calculateComponentSyncUpdates,
  stripProtectedRootFinalFields,
  getMasterSamsatComponents,
  MessengerComponentProgress,
  reassignMessengerTaskAction,
} from "../data/messengerTaskAdapter";
import { useKaryawanPengguna } from "../data/karyawanPenggunaAdapter";
import { permissionStore } from "../data/permissionStore";
import { formatRupiah } from "../utils/financeFormatters";
import { useServiceStore, serviceStore } from "../data/serviceStore";
import { resolveOrderDocumentRequirements } from "../../domain/document/serviceRequirements";
import {
  pricingStore,
  usePricingStore,
  resolveSamsatId,
  resolveServiceId,
  isComponentScopedForVehicle,
} from "../data/pricingStore";
import { isEligibleActiveSamsatComponent } from "../../domain/pricing/hargaDasarHelpers";
import {
  getComponentJurisdiction,
  normalizeVehicleCategory,
} from "../../domain/pricing/pricingResolver";

const getStatusColor = (status: string) => getStatusBadgeClass(status);

const getStatusIcon = (status: string) => {
  switch (status) {
    case "Selesai":
      return <CheckCircle className="w-4 h-4" />;
    case "Dalam Proses":
      return <Clock className="w-4 h-4" />;
    case "Belum Diambil":
      return <AlertCircle className="w-4 h-4" />;
    case "Pending":
      return <AlertCircle className="w-4 h-4" />;
    case "Dibatalkan":
      return <XCircle className="w-4 h-4" />;
    default:
      return <Truck className="w-4 h-4" />;
  }
};

function formatDateTime(isoString?: string): string {
  if (!isoString) return "-";
  try {
    const d = new Date(isoString);
    if (isNaN(d.getTime())) return isoString;
    return d.toLocaleString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return isoString;
  }
}

function getCurrentAdminUser(): { userId?: string; userName: string; role: string; employeeId?: string } {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem("auth_user");
      if (raw) {
        const u = JSON.parse(raw);
        const resolvedId = u.employeeId || u.userId || u.id || undefined;
        return {
          userId: u.userId || u.id || undefined,
          userName: u.nama || u.name || u.username || "Admin Kantor",
          role: u.role || "admin",
          employeeId: resolvedId,
        };
      }
    }
  } catch {}
  return {
    userId: "usr-admin",
    userName: "Admin Kantor",
    role: "admin",
    employeeId: "usr-admin",
  };
}

export function MessengerTask() {
  const navigate = useNavigate();
  // Authoritative Single Source of Truth: OrderStore
  const { activeOrders, archivedOrders } = useOrderStore();
  const { karyawan } = useKaryawanPengguna();
  const { services } = useServiceStore();
  usePricingStore();

  const currentAdminUser = useMemo(() => getCurrentAdminUser(), []);
  const canManageMessengerTask = useMemo(
    () =>
      permissionStore.canManageModule(currentAdminUser.role, "messenger-task") &&
      (currentAdminUser.role === "admin" || currentAdminUser.role === "administrator"),
    [currentAdminUser.role]
  );

  useEffect(() => {
    if (pricingStore.getMasterPricingItems().length === 0) {
      void pricingStore.initFromApi();
    }
    if (services.length === 0) {
      void serviceStore.initFromApi();
    }
  }, [services.length]);
  
  // Real derived operational tasks from active orders (strictly field messenger tasks with assigned courier)
  // Real derived operational field tasks (Stage 2 Penjadwalan Jemput, Stage 4 Proses Samsat, Stage 7 Pengantaran)
  // Menampilkan seluruh tugas lapangan baik yang sudah ditugaskan maupun yang Belum Ditugaskan
  const taskData = useMemo(() => deriveMessengerTasksFromOrders(activeOrders), [activeOrders]);

  // Active Tasks Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterMessenger, setFilterMessenger] = useState("all");
  const [filterTaskType, setFilterTaskType] = useState("all");
  const [filterAssignment, setFilterAssignment] = useState<"all" | "unassigned" | "assigned">("all");

  // Quick Assign Dialog State
  const [isAssignDialogOpen, setIsAssignDialogOpen] = useState(false);
  const [assignTargetTask, setAssignTargetTask] = useState<MessengerTaskItem | null>(null);
  const [selectedAssignMessenger, setSelectedAssignMessenger] = useState("");
  const [assignTaskDate, setAssignTaskDate] = useState("");

  // Formal Reassignment Dialog State (Alihkan Tugas Resmi)
  const [isReassignDialogOpen, setIsReassignDialogOpen] = useState(false);
  const [reassignTargetTask, setReassignTargetTask] = useState<MessengerTaskItem | null>(null);
  const [selectedReassignMessenger, setSelectedReassignMessenger] = useState("");
  const [isReassignSubmitting, setIsReassignSubmitting] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [isViewDialogOpen, setIsViewDialogOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<MessengerTaskItem | null>(null);

  // Ambil Alih (Takeover) Dialog State
  const [isAmbilAlihOpen, setIsAmbilAlihOpen] = useState(false);
  const [ambilAlihTask, setAmbilAlihTask] = useState<MessengerTaskItem | null>(null);
  const [isSubmittingTakeover, setIsSubmittingTakeover] = useState(false);

  // Pengantaran Takeover Form (kontekstual: identitas penerima)
  const [recipientName, setRecipientName] = useState("");
  const [recipientRelationship, setRecipientRelationship] = useState("Pemilik Langsung");

  // Samsat Process Takeover Form
  const [takeoverComponents, setTakeoverComponents] = useState<
    Array<{
      componentId: string;
      code?: string;
      name: string;
      category: string;
      nominal: number;
      masterPrice: number;
      isPriceConfigured?: boolean;
      status: "NOT_STARTED" | "IN_PROGRESS" | "WAITING" | "COMPLETED";
      selected: boolean;
      fromMasterConfig?: boolean;
    }>
  >([]);
  const [takeoverCustomCosts, setTakeoverCustomCosts] = useState<
    Array<{ id: string; name: string; category: string; nominal: string }>
  >([]);

  const liveOrder = useMemo(() => {
    if (!ambilAlihTask) return null;
    return orderStore.getOrderByNo(ambilAlihTask.noBerkas) || null;
  }, [ambilAlihTask, activeOrders]);

  const liveComponents: MessengerComponentProgress[] = useMemo(() => {
    if (!liveOrder) return [];
    return buildMergedSamsatComponentsForTask(liveOrder);
  }, [liveOrder, activeOrders]);

  // Available messengers for filtering (strictly messengers who have active assigned tasks)
  const filterMessengers = useMemo(() => {
    const set = new Set<string>();
    taskData.forEach(t => {
      if (t.messenger && t.messenger.trim().toLowerCase() !== "belum ditugaskan" && t.messenger !== "-") {
        set.add(t.messenger.trim());
      }
    });
    return Array.from(set);
  }, [taskData]);

  // Available messengers for assignment dropdown in dialogs
  const assignableMessengers = useMemo(() => {
    const active = karyawan
      .filter((k) => (k.jabatan || "").toUpperCase() === "MESSENGER" && k.status === "Aktif")
      .map((k) => k.nama);
    const set = new Set<string>(["Belum Ditugaskan", ...active]);
    taskData.forEach(t => {
      if (t.messenger && t.messenger !== "Belum Ditugaskan") {
        set.add(t.messenger);
      }
    });
    return Array.from(set);
  }, [taskData, karyawan]);

  // Filter data for Active Tasks
  const getFilteredData = () => {
    return taskData.filter(item => {
      const matchSearch = searchTerm === "" || 
        item.noBerkas.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.messenger.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.customer.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.nopol.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.jenisTugas.toLowerCase().includes(searchTerm.toLowerCase());
      const matchStatus = filterStatus === "all" || item.status === filterStatus;
      const matchMessenger = filterMessenger === "all" || item.messenger === filterMessenger;
      const matchTaskType = filterTaskType === "all" || item.keteranganTugas === filterTaskType;
      const isUnassigned = !item.messenger || item.messenger === "Belum Ditugaskan" || item.messenger === "-";
      const matchAssignment =
        filterAssignment === "all" ? true :
        filterAssignment === "unassigned" ? isUnassigned :
        !isUnassigned;
      
      return matchSearch && matchStatus && matchMessenger && matchTaskType && matchAssignment;
    });
  };

  // Pagination for Active Tasks
  const filteredData = getFilteredData();
  const totalPages = Math.max(1, Math.ceil(filteredData.length / itemsPerPage));
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedData = filteredData.slice(startIndex, startIndex + itemsPerPage);

  // Reset to page 1 when filters change
  const handleFilterChange = () => {
    setCurrentPage(1);
  };

  const handleResetFilters = () => {
    setSearchTerm("");
    setFilterMessenger("all");
    setFilterStatus("all");
    setFilterTaskType("all");
    setFilterAssignment("all");
    setCurrentPage(1);
  };

  const hasActiveFilters = Boolean(
    searchTerm || filterMessenger !== "all" || filterStatus !== "all" || filterTaskType !== "all" || filterAssignment !== "all"
  );

  // Stats calculation directly derived from real active assigned tasks
  const statusCounts = useMemo(() => ({
    belumDiambil: taskData.filter(t => t.status === "Belum Diambil").length,
    dalamProses: taskData.filter(t => t.status === "Dalam Proses").length,
    selesai: taskData.filter(t => t.status === "Selesai").length,
    pending: taskData.filter(t => t.status === "Pending").length,
  }), [taskData]);

  const handleOpenAssignDialog = (task: MessengerTaskItem) => {
    if (!canManageMessengerTask) {
      toast.error("Anda tidak memiliki izin untuk menugaskan kurir.");
      return;
    }
    setAssignTargetTask(task);
    setSelectedAssignMessenger("");
    setAssignTaskDate(new Date().toISOString().split("T")[0]);
    setIsAssignDialogOpen(true);
  };

  const handleConfirmAssign = async () => {
    if (!canManageMessengerTask) {
      toast.error("Anda tidak memiliki izin untuk menugaskan kurir.");
      return;
    }
    if (!assignTargetTask) return;
    if (!selectedAssignMessenger) {
      toast.error("Pilih kurir terlebih dahulu!");
      return;
    }
    const orderNo = assignTargetTask.noBerkas;
    const currentOrder = orderStore.getOrderByNo(orderNo);
    if (!currentOrder) {
      toast.error("Order tidak ditemukan");
      return;
    }

    const courierName = selectedAssignMessenger.trim();
    const courierId = resolveMessengerEmployeeId(courierName);
    if (!courierId || courierId.toUpperCase() === "EMP-MSG" || courierId === "Belum Ditugaskan" || courierId === "-") {
      toast.error(`Identitas kurir '${courierName}' tidak valid atau belum terdaftar di sistem. Pilih kurir yang valid.`);
      return;
    }
    const targetDate = assignTaskDate || new Date().toISOString().split("T")[0];

    // Initialize acceptance status to PENDING so task enters courier's Tugas Baru
    const updatedAcceptance = {
      ...(currentOrder.taskAcceptance || {}),
      [assignTargetTask.keteranganTugas]: {
        status: "PENDING" as const,
        courierId,
        courierName,
        isLocked: false,
      },
    };

    let saved = false;
    if (assignTargetTask.keteranganTugas === "Pengantaran Dokumen") {
      saved = await orderStore.updateOrderAsync(orderNo, {
        messengerPengantar: courierName,
        deliveryMessengerId: courierId,
        tanggalPengantaran: targetDate,
        isDeliveryScheduled: true,
        taskAcceptance: updatedAcceptance,
        deliveryStatus: "Terjadwal Antar",
      });
    } else if (assignTargetTask.keteranganTugas === "Proses Samsat") {
      saved = await orderStore.updateOrderAsync(orderNo, {
        samsatMessenger: courierName,
        samsatMessengerNama: courierName,
        samsatMessengerId: courierId,
        tanggalProsesSamsat: targetDate,
        isSamsatScheduled: true,
        taskAcceptance: updatedAcceptance,
        samsatStatus: "Terjadwal Samsat",
      });
    } else if (assignTargetTask.keteranganTugas === "Jemput Hasil Samsat") {
      saved = await orderStore.updateOrderAsync(orderNo, {
        samsatPickupMessenger: courierName,
        samsatPickupMessengerNama: courierName,
        samsatPickupMessengerId: courierId,
        samsatPickupDate: targetDate,
        taskAcceptance: updatedAcceptance,
        samsatPickupStatus: "Terjadwal Jemput Samsat",
      });
    } else {
      // Jemput Dokumen
      saved = await orderStore.updateOrderAsync(orderNo, {
        messenger: courierName,
        assignedMessengerName: courierName,
        assignedMessengerId: courierId,
        tanggalJemput: targetDate,
        isScheduled: true,
        taskAcceptance: updatedAcceptance,
        messengerTaskStatus: "Terjadwal Jemput",
      });
    }

    if (!saved) {
      toast.error("Gagal menyimpan penugasan kurir ke server. Silakan coba kembali.");
      return;
    }

    setIsAssignDialogOpen(false);
    setAssignTargetTask(null);
    toast.success(`Kurir ${courierName} berhasil ditugaskan! Tugas masuk ke tab Tugas Baru kurir.`);
  };

  const handleOpenReassignDialog = (task: MessengerTaskItem) => {
    if (!canManageMessengerTask) {
      toast.error("Anda tidak memiliki izin untuk mengalihkan tugas kurir.");
      return;
    }
    if (task.status === "Selesai" || task.status === "Dibatalkan" || task.acceptanceStatus === "SUPERSEDED") {
      toast.error("Tugas yang sudah selesai, dibatalkan, atau tidak berlaku tidak dapat dialihkan.");
      return;
    }
    setReassignTargetTask(task);
    setSelectedReassignMessenger("");
    setIsReassignDialogOpen(true);
  };

  const handleConfirmReassign = async () => {
    if (!canManageMessengerTask) {
      toast.error("Anda tidak memiliki izin untuk mengalihkan tugas kurir.");
      return;
    }
    if (!reassignTargetTask) return;
    if (!selectedReassignMessenger) {
      toast.error("Pilih kurir pengganti terlebih dahulu!");
      return;
    }

    const orderNo = reassignTargetTask.noBerkas;
    const newCourierName = selectedReassignMessenger.trim();
    const newCourierId = resolveMessengerEmployeeId(newCourierName);
    if (!newCourierId || newCourierId.trim() === "" || newCourierId.toUpperCase() === "EMP-MSG" || newCourierId === "Belum Ditugaskan" || newCourierId === "-") {
      toast.error(`Identitas kurir '${newCourierName}' tidak valid atau belum terdaftar di sistem. Pilih kurir yang valid.`);
      return;
    }

    const adminUser = getCurrentAdminUser();

    setIsReassignSubmitting(true);
    try {
      const res = await reassignMessengerTaskAction(
        orderNo,
        reassignTargetTask.keteranganTugas,
        newCourierName,
        newCourierId,
        undefined,
        adminUser
      );
      if (res.success) {
        toast.success(`Tugas order ${orderNo} berhasil dialihkan ke ${newCourierName} (masuk ke Tugas Baru)!`);
        setIsReassignDialogOpen(false);
        setReassignTargetTask(null);
      } else {
        toast.error(res.error || "Gagal mengalihkan tugas");
      }
    } finally {
      setIsReassignSubmitting(false);
    }
  };

  const handleViewDetail = (task: MessengerTaskItem) => {
    setSelectedTask(task);
    setIsViewDialogOpen(true);
  };

  const handleOpenAmbilAlih = (task: MessengerTaskItem) => {
    if (!canManageMessengerTask) {
      toast.error("Anda tidak memiliki izin untuk mengambil alih tugas kurir.");
      return;
    }
    if (task.status === "Selesai" || task.status === "Dibatalkan" || task.acceptanceStatus === "SUPERSEDED") {
      toast.error("Tugas yang sudah selesai, dibatalkan, atau tidak berlaku tidak dapat diambil alih.");
      return;
    }
    const ord = orderStore.getOrderByNo(task.noBerkas);
    setAmbilAlihTask(task);
    setRecipientName(ord?.deliveryHandover?.recipientName || ord?.receiverName || ord?.customer || "");
    setRecipientRelationship(ord?.deliveryHandover?.relationship || "Pemilik Langsung");

    // Hydrate Samsat Cost Components strictly from ACTIVE Master Data Harga Dasar Samsat
    if (ord) {
      const merged = buildMergedSamsatComponentsForTask(ord);
      const mergedById = new Map(merged.map((c) => [c.componentId, c]));
      const mergedByName = new Map(merged.map((c) => [c.name.toLowerCase().trim(), c]));

      const vehicleType = normalizeVehicleCategory(ord.jenisKendaraan);
      const serviceSlug = resolveServiceId(ord.serviceId || ord.service_id || ord.layanan || "");
      const isMutasiService = serviceSlug.includes("mutasi") || (ord.layanan || "").toLowerCase().includes("mutasi");
      const asalId = resolveSamsatId(ord.samsatAsalId || ord.wilayahSamsatAsal);
      const rawTujuan = String(ord.samsatTujuanId || ord.wilayahSamsatTujuan || "").trim();
      const tujuanId = rawTujuan && rawTujuan !== "-" ? resolveSamsatId(rawTujuan) : "";

      const allCatalogItems = pricingStore.getMasterPricingItems();
      const inactiveMasterIds = new Set(
        allCatalogItems
          .filter((item) => !isEligibleActiveSamsatComponent(item, { vehicleType }))
          .map((item) => item.id)
      );
      const inactiveMasterNames = new Set(
        allCatalogItems
          .filter((item) => !isEligibleActiveSamsatComponent(item, { vehicleType }))
          .map((item) => item.name.toLowerCase().trim())
      );

      const masterMutasiItems = pricingStore
        .getActiveMasterPricingItems({ vehicleType })
        .filter(
          (item) => item.category === "Mutasi Keluar" || item.category === "Mutasi Masuk"
        );

      const masterList = masterMutasiItems.map((item) => {
        const existing = mergedById.get(item.id) || mergedByName.get(item.name.toLowerCase().trim());
        const jurisdiction = getComponentJurisdiction(item.category, isMutasiService);
        const isDestPending = jurisdiction === "TUJUAN" && !tujuanId;
        const targetOfficeId = jurisdiction === "TUJUAN" ? (tujuanId || "") : asalId;
        const resolvedTariff = pricingStore.resolveEffectiveTariff(
          targetOfficeId,
          item.id,
          jurisdiction,
          vehicleType
        );
        const rawMasterPrice = isDestPending ? null : resolvedTariff.effectivePrice;
        const isPriceConfigured = rawMasterPrice !== null;
        const resolvedMasterPrice =
          rawMasterPrice ?? existing?.masterPrice ?? 0;
        const currentPrice =
          existing?.actualOrderPrice !== undefined
            ? existing.actualOrderPrice
            : existing?.nominal !== undefined
              ? existing.nominal
              : resolvedMasterPrice;

        return {
          componentId: existing?.componentId || item.id,
          code: existing?.code || item.code,
          name: item.name,
          category: item.category,
          nominal: Number(currentPrice) || 0,
          masterPrice: Number(resolvedMasterPrice) || 0,
          isPriceConfigured,
          status: (existing?.status || "NOT_STARTED") as "NOT_STARTED" | "IN_PROGRESS" | "WAITING" | "COMPLETED",
          selected: Boolean(existing),
          fromMasterConfig: existing?.fromMasterConfig ?? true,
        };
      });

      const masterIds = new Set(masterList.map((m) => m.componentId));
      const masterNames = new Set(masterList.map((m) => m.name.toLowerCase().trim()));
      const extraNonCustom = merged
        .filter(
          (c) =>
            !c.isCustom &&
            !masterIds.has(c.componentId) &&
            !masterNames.has(c.name.toLowerCase().trim()) &&
            !inactiveMasterIds.has(c.componentId) &&
            !inactiveMasterNames.has(c.name.toLowerCase().trim())
        )
        .map((c) => ({
          componentId: c.componentId,
          code: c.code,
          name: c.name,
          category: c.category || "Mutasi Keluar",
          nominal: Number(c.actualOrderPrice ?? c.nominal ?? c.masterPrice ?? 0) || 0,
          masterPrice: Number(c.masterPrice ?? c.nominal ?? 0) || 0,
          isPriceConfigured: true,
          status: (c.status || "NOT_STARTED") as "NOT_STARTED" | "IN_PROGRESS" | "WAITING" | "COMPLETED",
          selected: true,
          fromMasterConfig: c.fromMasterConfig,
        }));

      setTakeoverComponents([...masterList, ...extraNonCustom]);

      const customFromProgress = merged
        .filter((c) => c.isCustom)
        .map((c) => ({
          id: c.componentId,
          name: c.name,
          category: c.category || "Proses Tambahan Lapangan",
          nominal: String(Number(c.actualOrderPrice ?? c.nominal ?? 0) || 0),
        }));
      const customFromOrder = Array.isArray(ord.customCostItems)
        ? ord.customCostItems
            .filter((ci) => !merged.some((m) => m.isCustom && m.componentId === ci.id))
            .map((ci) => ({
              id: ci.id,
              name: ci.name,
              category: ci.category || "Lainnya",
              nominal: String(Number(ci.actualCost ?? ci.basePrice ?? 0) || 0),
            }))
        : [];
      setTakeoverCustomCosts([...customFromProgress, ...customFromOrder]);
    } else {
      setTakeoverComponents([]);
      setTakeoverCustomCosts([]);
    }

    setIsAmbilAlihOpen(true);
  };

  const handleAddCustomCostRow = () => {
    setTakeoverCustomCosts((prev) => [
      ...prev,
      { id: `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: "", category: "Proses Tambahan Lapangan", nominal: "0" },
    ]);
  };

  const handleRemoveCustomCostRow = (id: string) => {
    setTakeoverCustomCosts((prev) => prev.filter((row) => row.id !== id));
  };

  const renderServiceRequirementsList = (order: OperationalOrder | null) => {
    if (!order) return null;
    const svcDetail = serviceStore.getOrderRequirementsDetail(order);
    const resolved = resolveOrderDocumentRequirements(order, svcDetail);
    return (
      <Card className="p-3.5 border border-border bg-card space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-bold text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-primary" />
            Persyaratan Dokumen ({resolved.serviceName || order.layanan || "Layanan"})
          </h4>
          <Badge variant="outline" className="text-[10px] font-normal">
            {resolved.source === "SNAPSHOT" ? "Snapshot Order" : resolved.source === "SERVICE_MASTER" ? "Master Layanan DB" : "Belum Tersedia"}
          </Badge>
        </div>
        {resolved.items.length > 0 ? (
          <ul className="space-y-1.5 pl-4 list-disc text-xs text-foreground">
            {resolved.items.map((req) => (
              <li key={req.id} className="leading-relaxed">
                <span className="font-medium">{req.label}</span>{" "}
                <span className="text-[10px] text-muted-foreground">
                  ({req.required ? "Wajib" : "Opsional"})
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground italic">
            {resolved.warningNotice || "Daftar persyaratan dokumen untuk layanan ini belum tersedia di database."}
          </p>
        )}
      </Card>
    );
  };

  const takeoverTotals = useMemo(() => {
    let mutasiKeluar = 0;
    let mutasiMasuk = 0;
    let otherSelected = 0;
    takeoverComponents.forEach((c) => {
      if (!c.selected) return;
      const val = Number(c.nominal) || 0;
      if (c.category === "Mutasi Keluar") mutasiKeluar += val;
      else if (c.category === "Mutasi Masuk") mutasiMasuk += val;
      else otherSelected += val;
    });
    const customTotal = takeoverCustomCosts.reduce((sum, row) => {
      const n = parseInt(String(row.nominal || "0").replace(/[^0-9]/g, ""), 10) || 0;
      return row.name.trim() ? sum + n : sum;
    }, 0);
    return {
      mutasiKeluar,
      mutasiMasuk,
      biayaLainnya: customTotal + otherSelected,
      grandTotal: mutasiKeluar + mutasiMasuk + customTotal + otherSelected,
    };
  }, [takeoverComponents, takeoverCustomCosts]);

  const handleConfirmAmbilAlih = async () => {
    if (!ambilAlihTask) return;
    const orderNo = ambilAlihTask.noBerkas;
    const currentOrder = orderStore.getOrderByNo(orderNo);
    if (!currentOrder) {
      toast.error("Order tidak ditemukan");
      return;
    }

    const adminUser = getCurrentAdminUser();

    setIsSubmittingTakeover(true);

    try {
      if (ambilAlihTask.keteranganTugas === "Jemput Dokumen") {
        const res = await completeMessengerPickup(
          orderNo,
          {},
          adminUser
        );
        if (res.success) {
          if (currentOrder.currentStep === 2) {
            await orderStore.advanceOrderAsync(orderNo, "Verifikasi Dokumen", {
              messenger: adminUser.userName,
              assignedMessengerName: adminUser.userName,
              assignedMessengerId: adminUser.employeeId || adminUser.userId || currentOrder.assignedMessengerId,
              pickupCompleted: true,
              messengerTaskStatus: "Dokumen Sudah Tersedia",
            });
          }
          toast.success(`Penjemputan dokumen ${orderNo} berhasil diambil alih dan diselesaikan oleh Admin! Berkas siap diverifikasi di Stage 3.`);
          setIsAmbilAlihOpen(false);
          setAmbilAlihTask(null);
        } else {
          toast.error(res.error || "Gagal menyelesaikan penjemputan");
        }
      } else if (ambilAlihTask.keteranganTugas === "Proses Samsat") {
        const invalidCustomRow = takeoverCustomCosts.find(
          (r) => !r.name.trim() && (parseInt(String(r.nominal || "0").replace(/[^0-9]/g, ""), 10) || 0) > 0
        );
        if (invalidCustomRow) {
          toast.error("Nama biaya tambahan tidak boleh kosong jika nominal lebih dari Rp 0.");
          setIsSubmittingTakeover(false);
          return;
        }

        const nowIso = new Date().toISOString();
        const nextProgressMap: Record<string, MessengerComponentProgress> = {};
        const nextProcesses: any[] = [];

        takeoverComponents.forEach((c) => {
          if (!c.selected) return;
          const cleanNominal = Math.max(0, Number(c.nominal) || 0);
          nextProgressMap[c.componentId] = {
            componentId: c.componentId,
            ...(c.code ? { code: c.code } : {}),
            name: c.name,
            category: c.category,
            nominal: cleanNominal,
            masterPrice: c.masterPrice,
            actualOrderPrice: cleanNominal,
            fromMasterConfig: c.fromMasterConfig,
            status: "COMPLETED",
            completedAt: nowIso,
          };
          nextProcesses.push({
            id: c.componentId,
            code: c.code,
            name: c.name,
            category: c.category,
            basePrice: c.masterPrice,
            actualCost: cleanNominal,
            fromMasterConfig: c.fromMasterConfig,
            status: "Selesai",
            completedAt: nowIso,
          });
        });

        takeoverCustomCosts.forEach((row) => {
          const cleanName = row.name.trim();
          if (!cleanName) return;
          const cleanNominal = parseInt(String(row.nominal || "0").replace(/[^0-9]/g, ""), 10) || 0;
          const compId = row.id || `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          nextProgressMap[compId] = {
            componentId: compId,
            name: cleanName,
            category: row.category || "Proses Tambahan Lapangan",
            nominal: cleanNominal,
            masterPrice: 0,
            actualOrderPrice: cleanNominal,
            isCustom: true,
            addedManually: true,
            status: "COMPLETED",
            createdBy: adminUser.userName,
            createdAt: nowIso,
            completedAt: nowIso,
          };
        });

        const syncUpdates = stripProtectedRootFinalFields(calculateComponentSyncUpdates(nextProgressMap, currentOrder));
        const componentSaved = await orderStore.updateOrderAsync(orderNo, {
          messengerComponentProgress: nextProgressMap,
          samsatProcesses: nextProcesses,
          ...syncUpdates,
        });
        if (!componentSaved) {
          toast.error("Gagal menyimpan rincian komponen & biaya Samsat ke server.");
          setIsSubmittingTakeover(false);
          return;
        }

        const res = await completeSamsatProcess(
          orderNo,
          adminUser,
          undefined,
          { takeover: true }
        );
        if (res.success) {
          toast.success(`Pengurusan Samsat ${orderNo} berhasil diambil alih dan diselesaikan oleh ${adminUser.userName}!`);
          setIsAmbilAlihOpen(false);
          setAmbilAlihTask(null);
        } else {
          toast.error(res.error || "Gagal menyelesaikan pengurusan Samsat");
        }
      } else if (ambilAlihTask.keteranganTugas === "Jemput Hasil Samsat") {
        const res = await completeSamsatResultPickup(
          orderNo,
          undefined,
          adminUser
        );
        if (res.success) {
          toast.success(`Pengambilan berkas hasil Samsat ${orderNo} berhasil diambil alih oleh ${adminUser.userName} dan tiba di kantor!`);
          setIsAmbilAlihOpen(false);
          setAmbilAlihTask(null);
        } else {
          toast.error(res.error || "Gagal menyelesaikan penjemputan hasil Samsat");
        }
      } else if (ambilAlihTask.keteranganTugas === "Pengantaran Dokumen") {
        if (!recipientName.trim()) {
          toast.error("Nama penerima berkas wajib diisi!");
          setIsSubmittingTakeover(false);
          return;
        }
        const res = await completeMessengerDelivery(
          orderNo,
          {
            recipientName: recipientName.trim(),
            relationship: recipientRelationship,
          },
          adminUser
        );
        if (res.success) {
          if (currentOrder.currentStep === 7) {
            await orderStore.advanceOrderAsync(orderNo, "Dokumen Telah Diterima", {
              messengerPengantar: adminUser.userName,
              deliveryMessengerId: adminUser.employeeId || adminUser.userId || currentOrder.deliveryMessengerId,
              deliveryStatus: "Dokumen Diserahkan",
              isReceived: true,
              receiverName: recipientName.trim(),
              tanggalDiterima: new Date().toISOString().split("T")[0],
              deliveryHandover: {
                recipientName: recipientName.trim(),
                relationship: recipientRelationship,
                completedAt: new Date().toISOString(),
              },
            });
          }
          toast.success(`Pengantaran dokumen ${orderNo} berhasil diambil alih oleh ${adminUser.userName} dan diserahkan ke klien!`);
          setIsAmbilAlihOpen(false);
          setAmbilAlihTask(null);
        } else {
          toast.error(res.error || "Gagal menyelesaikan pengantaran dokumen");
        }
      }
    } finally {
      setIsSubmittingTakeover(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-full space-y-3 p-3 sm:p-4 md:p-4 w-full min-w-0 text-left">
      {/* Active Tasks & History Link Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-end gap-2 pb-0.5 shrink-0">
        <Badge variant="outline" className="text-xs font-medium px-2.5 py-1 gap-1.5 border-primary/20 bg-primary/5 text-primary self-start sm:self-auto">
          <Truck className="w-3.5 h-3.5" />
          <span>Tugas Aktif Lapangan: {taskData.length}</span>
        </Badge>

        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate("/messenger/history")}
          className="h-8 px-2.5 text-xs font-medium gap-1.5 rounded-lg border-primary/40 text-primary hover:bg-primary/10 self-start sm:self-auto"
          title="Buka Halaman Lengkap Messenger History (Arsip Detail & Pengajuan Biaya)"
        >
          <Receipt className="w-3.5 h-3.5" />
          <span>Portal Messenger History & Biaya</span>
          <ExternalLink className="w-3 h-3" />
        </Button>
      </div>

      <>
        {/* Quick Stats for Active Tasks */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
          >
            <Card className="p-3 border border-border/80 bg-card shadow-2xs">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                  <AlertCircle className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Belum Diambil</p>
                  <h3 className="text-xl font-semibold font-mono tabular-nums text-foreground mt-0.5">{statusCounts.belumDiambil}</h3>
                </div>
              </div>
            </Card>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
          >
            <Card className="p-3 border border-border/80 bg-card shadow-2xs">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 shrink-0">
                  <Clock className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Dalam Proses</p>
                  <h3 className="text-xl font-semibold font-mono tabular-nums text-foreground mt-0.5">{statusCounts.dalamProses}</h3>
                </div>
              </div>
            </Card>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
          >
            <Card className="p-3 border border-border/80 bg-card shadow-2xs">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shrink-0">
                  <CheckCircle className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Selesai Lapangan</p>
                  <h3 className="text-xl font-semibold font-mono tabular-nums text-foreground mt-0.5">{statusCounts.selesai}</h3>
                </div>
              </div>
            </Card>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
          >
            <Card className="p-3 border border-border/80 bg-card shadow-2xs">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 shrink-0">
                  <AlertCircle className="w-4 h-4" />
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">Pending / Menunggu</p>
                  <h3 className="text-xl font-semibold font-mono tabular-nums text-foreground mt-0.5">{statusCounts.pending}</h3>
                </div>
              </div>
            </Card>
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="flex-1 flex flex-col min-h-0"
        >
          <Card className="p-3 sm:p-4 border border-border/80 bg-card shadow-2xs flex-1 flex flex-col min-h-0 rounded-xl">
            {/* Active Tasks Filters */}
            <div className="flex flex-col sm:flex-row gap-2 mb-3 shrink-0 items-stretch sm:items-center">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                <Input 
                  placeholder="Cari nomor order, nama customer, messenger, atau nomor polisi..." 
                  className="pl-9 bg-input-background border-border h-8 text-xs font-normal"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    handleFilterChange();
                  }}
                />
              </div>
              <Select 
                value={filterAssignment} 
                onValueChange={(value) => {
                  setFilterAssignment(value as any);
                  handleFilterChange();
                }}
              >
                <SelectTrigger className="w-full sm:w-[155px] bg-input-background border-border h-8 text-xs font-normal">
                  <SelectValue placeholder="Semua Penugasan" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">Semua Penugasan</SelectItem>
                  <SelectItem value="unassigned" className="text-xs font-medium text-amber-600 dark:text-amber-400">Belum Ditugaskan</SelectItem>
                  <SelectItem value="assigned" className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">Sudah Ditugaskan</SelectItem>
                </SelectContent>
              </Select>
              <Select 
                value={filterMessenger} 
                onValueChange={(value) => {
                  setFilterMessenger(value);
                  handleFilterChange();
                }}
              >
                <SelectTrigger className="w-full sm:w-[160px] bg-input-background border-border h-8 text-xs font-normal">
                  <SelectValue placeholder="Semua Messenger" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">Semua Messenger</SelectItem>
                  {filterMessengers.map((messenger) => (
                    <SelectItem key={messenger} value={messenger} className="text-xs">
                      {messenger}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select 
                value={filterTaskType} 
                onValueChange={(value) => {
                  setFilterTaskType(value);
                  handleFilterChange();
                }}
              >
                <SelectTrigger className="w-full sm:w-[160px] bg-input-background border-border h-8 text-xs font-normal">
                  <SelectValue placeholder="Semua Jenis Tugas" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">Semua Jenis Tugas</SelectItem>
                  <SelectItem value="Jemput Dokumen" className="text-xs">Jemput Dokumen</SelectItem>
                  <SelectItem value="Proses Samsat" className="text-xs">Proses Samsat</SelectItem>
                  <SelectItem value="Pengantaran Dokumen" className="text-xs">Pengantaran Dokumen</SelectItem>
                </SelectContent>
              </Select>
              <Select 
                value={filterStatus} 
                onValueChange={(value) => {
                  setFilterStatus(value);
                  handleFilterChange();
                }}
              >
                <SelectTrigger className="w-full sm:w-[150px] bg-input-background border-border h-8 text-xs font-normal">
                  <SelectValue placeholder="Semua Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">Semua Status</SelectItem>
                  <SelectItem value="Belum Diambil" className="text-xs">Belum Diambil</SelectItem>
                  <SelectItem value="Dalam Proses" className="text-xs">Dalam Proses</SelectItem>
                  <SelectItem value="Selesai" className="text-xs">Selesai</SelectItem>
                  <SelectItem value="Pending" className="text-xs">Pending</SelectItem>
                  <SelectItem value="Dibatalkan" className="text-xs">Dibatalkan</SelectItem>
                </SelectContent>
              </Select>
              {hasActiveFilters && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="border-border text-xs h-8 gap-1 text-muted-foreground hover:text-foreground shrink-0 font-medium px-2.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset
                </Button>
              )}
            </div>

            {/* Table of Active Tasks */}
            <DataTableShell
              footerClassName="px-3.5 pb-2.5 bg-card shrink-0 mt-auto"
              footer={
                <TablePagination
                  currentPage={currentPage}
                  totalItems={filteredData.length}
                  itemsPerPage={itemsPerPage}
                  onPageChange={setCurrentPage}
                  onItemsPerPageChange={(newSize) => {
                    setItemsPerPage(newSize);
                    setCurrentPage(1);
                  }}
                  pageSizeOptions={[10, 25, 50, 100]}
                />
              }
            >
              <div className="w-full flex-1 flex flex-col min-h-0">
                <Table 
                  containerClassName="overflow-y-auto overflow-x-auto max-h-[calc(100vh-320px)] sm:max-h-[calc(100vh-340px)] min-h-[160px]"
                  className={`w-full min-w-[850px] ${paginatedData.length === 0 ? "h-full" : ""}`}
                >
                  <TableHeader className="sticky top-0 z-10 bg-card border-b border-border/80 shadow-2xs">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="w-10 h-8 px-2 text-center text-[11px] font-medium text-muted-foreground uppercase tracking-wider bg-card">No</TableHead>
                      <TableHead className="h-8 px-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider bg-card">Nomor Order</TableHead>
                      <TableHead className="h-8 px-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider bg-card">Messenger</TableHead>
                      <TableHead className="h-8 px-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider bg-card">Nama Customer</TableHead>
                      <TableHead className="h-8 px-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider bg-card">Jenis Pengurusan</TableHead>
                      <TableHead className="h-8 px-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider bg-card">Keterangan Tugas</TableHead>
                      <TableHead className="h-8 px-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider bg-card">Lokasi</TableHead>
                      <TableHead className="h-8 px-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider bg-card">Tgl Terima</TableHead>
                      <TableHead className="h-8 px-2.5 text-[11px] font-medium text-muted-foreground uppercase tracking-wider text-center bg-card">Status</TableHead>
                      <TableHead className="h-8 px-2 text-[11px] font-medium text-muted-foreground uppercase tracking-wider text-center min-w-[130px] xl:min-w-[190px] bg-card">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginatedData.length > 0 ? (
                      paginatedData.map((task, index) => {
                        const isAssigned = isTaskAssignedMessenger(task);
                        const isCompletedOrCancelled =
                          task.status === "Selesai" ||
                          task.status === "Dibatalkan" ||
                          task.statusCode === "COMPLETED" ||
                          Boolean((task.rawOrder as any)?.isCancelled) ||
                          Boolean((task.rawOrder as any)?.isArchived);
                        const isSuperseded = task.acceptanceStatus === "SUPERSEDED";
                        const isTaskAcceptedOrActive = Boolean(
                          isAssigned && (
                            task.acceptanceStatus === "ACCEPTED" ||
                            task.status === "Dalam Proses" ||
                            task.lifecycleStatus === "DITERIMA" ||
                            task.lifecycleStatus === "SEDANG_DIKERJAKAN"
                          )
                        );
                        const canActOnActiveTask =
                          canManageMessengerTask &&
                          isAssigned &&
                          !isCompletedOrCancelled &&
                          !isSuperseded;

                        return (
                          <TableRow key={task.id} className="hover:bg-muted/30 transition-colors border-b border-border/60 last:border-0 h-9">
                            <TableCell className="w-10 px-2 py-1.5 text-muted-foreground text-center font-mono text-[11px] font-normal">{startIndex + index + 1}</TableCell>
                            <TableCell className="px-2.5 py-1.5 font-mono text-primary font-medium text-xs">
                              {task.noBerkas}
                            </TableCell>
                            <TableCell className="px-2.5 py-1.5 text-xs">
                              {!isAssigned ? (
                                <Badge variant="outline" className="text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10 font-medium text-[11px] px-1.5 py-0.5">
                                  Belum Ditugaskan
                                </Badge>
                              ) : (
                                <div>
                                  <span className="text-foreground font-medium text-xs block leading-tight">
                                    {task.messenger && task.messenger !== "Belum Ditugaskan" && task.messenger !== "-"
                                      ? task.messenger
                                      : (task.assignedMessengerId || "Kurir Ditugaskan")}
                                  </span>
                                  {task.acceptanceStatus === "PENDING" && !isTaskAcceptedOrActive && task.status !== "Selesai" && (
                                    <Badge variant="outline" className="text-[10px] font-medium px-1.5 py-0 bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-800 flex items-center gap-1 w-fit mt-0.5">
                                      <Clock className="w-2.5 h-2.5" />
                                      Menunggu Diterima
                                    </Badge>
                                  )}
                                  {task.reassignedFrom && (
                                    <span className="block text-[10px] font-normal text-muted-foreground truncate max-w-[130px] mt-0.5" title={`Dialihkan dari ${task.reassignedFrom} (${task.reassignReason || ""})`}>
                                      ex: {task.reassignedFrom}
                                    </span>
                                  )}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="px-2.5 py-1.5 font-normal text-foreground text-xs">{task.customer}</TableCell>
                            <TableCell className="px-2.5 py-1.5 text-xs text-foreground/80 font-normal">{task.jenisTugas}</TableCell>
                            <TableCell className="px-2.5 py-1.5 text-xs">
                              <span className="flex items-center gap-1.5 font-medium text-foreground">
                                <PackageOpen className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                {task.keteranganTugas}
                              </span>
                            </TableCell>
                            <TableCell className="px-2.5 py-1.5 max-w-[180px] truncate text-xs text-muted-foreground font-normal" title={task.lokasi}>
                              {task.lokasi}
                            </TableCell>
                            <TableCell className="px-2.5 py-1.5 text-xs">
                              <div className="font-mono text-foreground/80 font-normal">{task.tanggalTerima}</div>
                              {task.targetCompletionDate && (
                                <div className="text-[10px] font-normal text-muted-foreground flex items-center gap-1 mt-0.5" title="Estimasi Selesai Order Customer">
                                  <Calendar className="w-2.5 h-2.5 text-primary shrink-0" />
                                  <span>Est: {new Date(task.targetCompletionDate).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}</span>
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="px-2.5 py-1.5 text-center text-xs">
                              <Badge status={task.status} className="font-medium text-[11px] px-2 py-0.5">
                                <span className="flex items-center gap-1">
                                  {getStatusIcon(task.status)}
                                  {task.status}
                                </span>
                              </Badge>
                            </TableCell>
                            <TableCell className="text-center px-2 py-1.5 min-w-[130px] xl:min-w-[190px]">
                              <div className="flex items-center gap-1 justify-center">
                                <Button
                                  size="icon-sm"
                                  variant="ghost"
                                  className="h-7 w-7 text-muted-foreground hover:text-primary hover:bg-primary/10"
                                  onClick={() => handleViewDetail(task)}
                                  aria-label={`Lihat detail tugas ${task.orderNo}`}
                                  title="Lihat Detail"
                                >
                                  <Eye className="w-3.5 h-3.5" />
                                </Button>
                                {!isAssigned && canManageMessengerTask && !isCompletedOrCancelled ? (
                                  <Button
                                    size="sm"
                                    variant="default"
                                    className="h-7 px-2 text-[11px] font-medium gap-1 bg-primary hover:bg-primary/90 text-primary-foreground rounded transition-colors shadow-2xs"
                                    onClick={() => handleOpenAssignDialog(task)}
                                    title="Tugaskan Kurir untuk Tugas Lapangan Ini"
                                  >
                                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                                    <span>Tugaskan</span>
                                  </Button>
                                ) : canActOnActiveTask ? (
                                  <>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={isReassignSubmitting || isSubmittingTakeover}
                                      className="h-7 px-1.5 text-[11px] font-medium gap-1 border-blue-500/40 text-blue-700 dark:text-blue-300 bg-blue-500/10 hover:bg-blue-500/20 rounded transition-colors shadow-2xs"
                                      onClick={() => handleOpenReassignDialog(task)}
                                      title="Alihkan Tugas Resmi"
                                    >
                                      <ArrowRightLeft className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                      <span className="hidden xl:inline">Alihkan</span>
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      disabled={isReassignSubmitting || isSubmittingTakeover}
                                      className="h-7 px-1.5 text-[11px] font-medium gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 rounded transition-colors shadow-2xs"
                                      onClick={() => handleOpenAmbilAlih(task)}
                                      title="Ambil Alih Fungsi Messenger (Admin Takeover)"
                                    >
                                      <ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                      <span className="hidden xl:inline">Ambil Alih</span>
                                    </Button>
                                  </>
                                ) : null}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    ) : (
                      <DataTableEmptyRow
                        colSpan={10}
                        title="Tidak ada tugas messenger aktif ditemukan"
                        description="Saat ini tidak ada order yang sedang berada dalam proses kurir aktif (Penjemputan, Samsat, atau Pengantaran)."
                      />
                    )}
                  </TableBody>
                </Table>
              </div>
            </DataTableShell>
          </Card>
        </motion.div>
      </>

      {/* View Detail Dialog */}
      <Dialog open={isViewDialogOpen} onOpenChange={setIsViewDialogOpen}>
        <DialogContent className="w-full sm:max-w-2xl max-h-[90dvh] flex flex-col p-4 sm:p-6 overflow-hidden">
          <DialogHeader className="shrink-0 pb-2 border-b border-border/80">
            <DialogTitle className="text-base font-semibold text-foreground">Detail Tugas Operasional</DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">Informasi lengkap tugas messenger terintegrasi OrderStore</DialogDescription>
          </DialogHeader>
          {selectedTask && (
            <div className="flex-1 overflow-y-auto py-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Nomor Order</Label>
                  <p className="font-mono text-primary font-medium text-xs">{selectedTask.noBerkas}</p>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Status</Label>
                  <Badge status={selectedTask.status}>
                    <span className="flex items-center gap-1">
                      {getStatusIcon(selectedTask.status)}
                      {selectedTask.status}
                    </span>
                  </Badge>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Messenger</Label>
                  <p className="font-medium text-foreground">{selectedTask.messenger}</p>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Nama Customer</Label>
                  <p className="font-medium text-foreground">{selectedTask.customer}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Jenis Pengurusan</Label>
                  <p className="text-foreground">{selectedTask.jenisTugas}</p>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Keterangan Tugas</Label>
                  <p className="text-foreground font-medium">{selectedTask.keteranganTugas}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Nomor Polisi</Label>
                  <p className="font-mono text-foreground">{selectedTask.nopol}</p>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Nomor Telepon</Label>
                  <p className="font-mono text-foreground">{selectedTask.phone}</p>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Lokasi / Alamat</Label>
                <p className="text-foreground">{selectedTask.lokasi}</p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Tanggal Terima</Label>
                  <p className="font-mono text-foreground">{selectedTask.tanggalTerima}</p>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Tanggal Selesai</Label>
                  <p className="font-mono text-foreground">{selectedTask.tanggalSelesai}</p>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Catatan Operasional</Label>
                <p className="text-foreground/90">{selectedTask.keterangan}</p>
              </div>
            </div>
          )}
          <DialogFooter className="shrink-0 pt-3 border-t border-border/80 flex flex-col-reverse sm:flex-row justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsViewDialogOpen(false)} className="w-full sm:w-auto h-8 text-xs">
              Tutup
            </Button>
            {selectedTask && selectedTask.status !== "Selesai" && (
              <Button
                size="sm"
                className="w-full sm:w-auto h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold gap-1.5 shadow-xs"
                onClick={() => {
                  const taskToTake = selectedTask;
                  setIsViewDialogOpen(false);
                  handleOpenAmbilAlih(taskToTake);
                }}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                Ambil Alih Tugas Ini
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* AMBIL ALIH FUNGSI MESSENGER (ADMIN TAKEOVER DIALOG)      */}
      {/* ======================================================== */}
      <Dialog open={isAmbilAlihOpen} onOpenChange={setIsAmbilAlihOpen}>
        <DialogContent className="w-full sm:max-w-2xl lg:max-w-3xl max-h-[92dvh] flex flex-col p-0 overflow-hidden bg-card text-card-foreground">
          <DialogHeader className="p-4 sm:p-5 pb-3 border-b border-border bg-muted/20 shrink-0">
            <div className="flex items-center justify-between">
              <Badge status={ambilAlihTask?.status || "Dalam Proses"} className="text-xs">
                {ambilAlihTask?.keteranganTugas || "Tugas Messenger"}
              </Badge>
              <span className="font-mono text-xs text-muted-foreground">{ambilAlihTask?.noBerkas}</span>
            </div>
            <DialogTitle className="text-base sm:text-lg font-semibold text-foreground flex items-center gap-2 mt-1">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0" />
              Ambil Alih Tugas Messenger — {ambilAlihTask?.noBerkas}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Formulir pengambilalihan tugas operasional kurir oleh Admin / Supervisor (apabila kurir berhalangan atau lupa melapor)
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
            {/* Context Order & Messenger Terjadwal */}
            <div className="p-3.5 rounded-xl bg-muted/30 border border-border space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Customer</span>
                  <span className="font-semibold text-foreground">{ambilAlihTask?.customer}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Nomor Polisi</span>
                  <span className="font-mono font-semibold text-foreground">{ambilAlihTask?.nopol}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Pengurusan</span>
                  <span className="font-medium text-foreground">{ambilAlihTask?.jenisTugas}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Messenger Asal</span>
                  <span className="font-medium text-amber-700 dark:text-amber-400">
                    {ambilAlihTask?.messenger || "Belum Ditugaskan"}
                  </span>
                </div>
              </div>

              {/* Admin Office Instructions */}
              {(liveOrder?.catatanPenjadwalan || liveOrder?.catatanSamsat || liveOrder?.catatanPengantaran || liveOrder?.catatanOrder) && (
                <div className="p-2.5 rounded-lg border border-blue-500/30 bg-blue-500/10 text-xs text-blue-950 dark:text-blue-100 space-y-1 mt-2">
                  <div className="font-bold flex items-center gap-1.5 text-blue-700 dark:text-blue-400">
                    <Info className="w-3.5 h-3.5" />
                    <span>Instruksi Admin Kantor Sebelumnya:</span>
                  </div>
                  {ambilAlihTask?.keteranganTugas === "Jemput Dokumen" && (liveOrder.catatanPenjadwalan || liveOrder.catatanOrder) && (
                    <p className="whitespace-pre-wrap">{liveOrder.catatanPenjadwalan || liveOrder.catatanOrder}</p>
                  )}
                  {ambilAlihTask?.keteranganTugas === "Proses Samsat" && (liveOrder.catatanSamsat || liveOrder.catatanOrder) && (
                    <p className="whitespace-pre-wrap">{liveOrder.catatanSamsat || liveOrder.catatanOrder}</p>
                  )}
                  {ambilAlihTask?.keteranganTugas === "Pengantaran Dokumen" && (liveOrder.catatanPengantaran || liveOrder.catatanOrder) && (
                    <p className="whitespace-pre-wrap">{liveOrder.catatanPengantaran || liveOrder.catatanOrder}</p>
                  )}
                  {ambilAlihTask?.keteranganTugas === "Jemput Hasil Samsat" && (liveOrder.catatanSamsat || liveOrder.catatanOrder) && (
                    <p className="whitespace-pre-wrap">{liveOrder.catatanSamsat || liveOrder.catatanOrder}</p>
                  )}
                </div>
              )}
            </div>

            {/* CASE 1: JEMPUT DOKUMEN */}
            {ambilAlihTask?.keteranganTugas === "Jemput Dokumen" && (
              <div className="space-y-4">
                {renderServiceRequirementsList(liveOrder)}
                <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    Dengan menekan tombol konfirmasi di bawah, tugas penjemputan dokumen ditandai selesai diambil alih oleh Admin dan berkas siap masuk ke tahap Verifikasi Dokumen (Stage 3).
                  </span>
                </div>
              </div>
            )}

            {/* CASE 2: PROSES SAMSAT */}
            {ambilAlihTask?.keteranganTugas === "Proses Samsat" && (
              <div className="space-y-4">
                {pricingStore.getError() && takeoverComponents.length === 0 && (
                  <div
                    role="alert"
                    className="rounded-lg border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">Gagal memuat komponen Harga Dasar Samsat</p>
                        <p className="text-destructive/80 mt-0.5">{pricingStore.getError()}</p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void pricingStore.initFromApi()}
                      className="h-8 text-xs shrink-0 border-destructive/40 hover:bg-destructive/15"
                    >
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                      Muat Ulang
                    </Button>
                  </div>
                )}

                {/* Komponen Biaya Mutasi Keluar & Mutasi Masuk (Master Data Harga Dasar Samsat Aktif) */}
                {(["Mutasi Keluar", "Mutasi Masuk"] as const).map((catName) => {
                  const groupItems = takeoverComponents.filter((c) => c.category === catName);
                  const selectedCount = groupItems.filter((c) => c.selected).length;
                  const groupSubtotal = groupItems
                    .filter((c) => c.selected)
                    .reduce((sum, c) => sum + (Number(c.nominal) || 0), 0);

                  return (
                    <Card key={catName} className="p-3.5 border border-border bg-card space-y-2.5">
                      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2">
                        <h4 className="font-bold text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                          <Layers className="w-3.5 h-3.5 text-primary" />
                          Komponen {catName} ({selectedCount}/{groupItems.length} Dipilih)
                        </h4>
                        <span className="text-xs font-mono font-semibold text-primary">
                          {formatRupiah(groupSubtotal)}
                        </span>
                      </div>

                      {groupItems.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {groupItems.map((comp) => (
                            <div
                              key={comp.componentId}
                              className={`p-2.5 rounded-lg border text-xs space-y-1.5 transition-colors ${
                                comp.selected
                                  ? "border-primary/40 bg-primary/5"
                                  : "border-border/70 bg-muted/15"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <label className="flex items-center gap-2 cursor-pointer min-w-0 flex-1">
                                  <Checkbox
                                    checked={comp.selected}
                                    onCheckedChange={(checked) => {
                                      const isChecked = checked === true;
                                      setTakeoverComponents((prev) =>
                                        prev.map((item) =>
                                          item.componentId === comp.componentId
                                            ? {
                                                ...item,
                                                selected: isChecked,
                                                nominal: isChecked
                                                  ? (item.nominal > 0 ? item.nominal : item.masterPrice)
                                                  : item.nominal,
                                              }
                                            : item
                                        )
                                      );
                                    }}
                                  />
                                  <span className="font-semibold text-foreground truncate">{comp.name}</span>
                                </label>
                                <span className="text-[10px] text-muted-foreground font-mono shrink-0">
                                  Dasar: {comp.isPriceConfigured !== false ? formatRupiah(comp.masterPrice) : "Belum diatur"}
                                </span>
                              </div>

                              {comp.selected && (
                                <div className="relative">
                                  <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-muted-foreground pointer-events-none">
                                    Rp
                                  </span>
                                  <Input
                                    type="number"
                                    min="0"
                                    value={comp.nominal}
                                    onChange={(e) => {
                                      const nextVal = Math.max(0, parseInt(e.target.value || "0", 10) || 0);
                                      setTakeoverComponents((prev) =>
                                        prev.map((item) =>
                                          item.componentId === comp.componentId
                                            ? { ...item, nominal: nextVal }
                                            : item
                                        )
                                      );
                                    }}
                                    className="h-7 pl-8 text-xs font-mono bg-background"
                                  />
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-muted-foreground italic">
                          Tidak ada komponen aktif pada kategori {catName}.
                        </p>
                      )}
                    </Card>
                  );
                })}

                {/* Biaya Lainnya / Tambahan Dinamis */}
                <Card className="p-3.5 border border-border bg-card space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Wallet className="w-3.5 h-3.5 text-primary" />
                      Biaya Tambahan / Biaya Lainnya ({takeoverCustomCosts.length})
                    </h4>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1 text-primary border-primary/40 bg-primary/5 hover:bg-primary/10"
                      onClick={handleAddCustomCostRow}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah Biaya Lainnya
                    </Button>
                  </div>

                  {takeoverCustomCosts.length > 0 ? (
                    <div className="space-y-2">
                      {takeoverCustomCosts.map((row, idx) => (
                        <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-6 sm:col-span-7">
                            <Input
                              value={row.name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setTakeoverCustomCosts((prev) =>
                                  prev.map((r) => (r.id === row.id ? { ...r, name: val } : r))
                                );
                              }}
                              placeholder={`Nama biaya tambahan #${idx + 1}`}
                              className="h-8 text-xs bg-background"
                            />
                          </div>
                          <div className="col-span-4 sm:col-span-4 relative">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-muted-foreground pointer-events-none">
                              Rp
                            </span>
                            <Input
                              type="number"
                              min="0"
                              value={row.nominal}
                              onChange={(e) => {
                                const val = e.target.value;
                                setTakeoverCustomCosts((prev) =>
                                  prev.map((r) => (r.id === row.id ? { ...r, nominal: val } : r))
                                );
                              }}
                              placeholder="0"
                              className="h-8 pl-8 text-xs font-mono bg-background"
                            />
                          </div>
                          <div className="col-span-2 sm:col-span-1 flex justify-end">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => handleRemoveCustomCostRow(row.id)}
                              className="h-8 w-8 text-destructive hover:bg-destructive/10"
                              aria-label="Hapus baris biaya tambahan"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground italic">
                      Belum ada biaya tambahan. Klik "+ Tambah Biaya Lainnya" jika ada biaya non-standar.
                    </p>
                  )}
                </Card>

                {/* Ringkasan Total Biaya Komponen */}
                <div className="p-3 rounded-lg bg-primary/5 border border-primary/20 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Mutasi Keluar</span>
                    <span className="font-mono font-semibold text-foreground">{formatRupiah(takeoverTotals.mutasiKeluar)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Mutasi Masuk</span>
                    <span className="font-mono font-semibold text-foreground">{formatRupiah(takeoverTotals.mutasiMasuk)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground block">Biaya Lainnya</span>
                    <span className="font-mono font-semibold text-foreground">{formatRupiah(takeoverTotals.biayaLainnya)}</span>
                  </div>
                  <div className="text-right sm:text-left">
                    <span className="text-[10px] text-primary font-medium block">Total Komponen</span>
                    <span className="font-mono font-bold text-primary text-sm">{formatRupiah(takeoverTotals.grandTotal)}</span>
                  </div>
                </div>
              </div>
            )}

            {/* CASE 3: JEMPUT HASIL SAMSAT */}
            {ambilAlihTask?.keteranganTugas === "Jemput Hasil Samsat" && (
              <div className="space-y-4">
                {renderServiceRequirementsList(liveOrder)}
                <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    Dengan menekan tombol konfirmasi di bawah, status penjemputan hasil Samsat akan ditandai selesai dan dokumen tercatat tiba di kantor.
                  </span>
                </div>
              </div>
            )}

            {/* CASE 4: PENGANTARAN DOKUMEN */}
            {ambilAlihTask?.keteranganTugas === "Pengantaran Dokumen" && (
              <div className="space-y-4">
                {renderServiceRequirementsList(liveOrder)}

                {/* Identitas Penerima */}
                <Card className="p-3.5 border border-border bg-card space-y-3">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-primary" />
                    Identitas Penerima Berkas
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-foreground">
                        Nama Penerima <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        value={recipientName}
                        onChange={(e) => setRecipientName(e.target.value)}
                        placeholder="Nama lengkap penerima dokumen"
                        className="h-8 text-xs bg-input-background"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold text-foreground">
                        Hubungan dengan Pemilik
                      </Label>
                      <Select value={recipientRelationship} onValueChange={setRecipientRelationship}>
                        <SelectTrigger className="h-8 text-xs bg-input-background">
                          <SelectValue placeholder="Pilih hubungan" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Pemilik Langsung" className="text-xs">Pemilik Langsung</SelectItem>
                          <SelectItem value="Pasangan (Suami/Istri)" className="text-xs">Pasangan (Suami/Istri)</SelectItem>
                          <SelectItem value="Keluarga Serumah" className="text-xs">Keluarga Serumah</SelectItem>
                          <SelectItem value="Karyawan / Rekan Kerja" className="text-xs">Karyawan / Rekan Kerja</SelectItem>
                          <SelectItem value="Security / Penerima Titipan" className="text-xs">Security / Penerima Titipan</SelectItem>
                          <SelectItem value="Lainnya" className="text-xs">Lainnya</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </Card>

                <div className="p-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    Dengan menekan tombol konfirmasi di bawah, pengantaran dokumen diselesaikan atas nama Admin dan order berlanjut ke tahap selesai diterima klien.
                  </span>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="p-3 sm:p-4 border-t border-border bg-muted/10 shrink-0 flex flex-col-reverse sm:flex-row gap-2 justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsAmbilAlihOpen(false)}
              className="w-full sm:w-auto h-8 text-xs"
            >
              Batal
            </Button>
            <Button
              onClick={handleConfirmAmbilAlih}
              disabled={isSubmittingTakeover}
              size="sm"
              className="w-full sm:w-auto h-8 text-xs bg-amber-600 hover:bg-amber-700 text-white font-semibold gap-1.5 shadow-xs"
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              {isSubmittingTakeover ? "Memproses..." : "Konfirmasi Selesaikan Tugas (Ambil Alih)"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Assign Messenger Dialog */}
      <Dialog open={isAssignDialogOpen} onOpenChange={setIsAssignDialogOpen}>
        <DialogContent className="w-full sm:max-w-md p-4 sm:p-6 text-xs">
          <DialogHeader className="pb-2 border-b border-border/80">
            <DialogTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-primary" />
              Tugaskan Kurir Lapangan
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Alokasikan tugas {assignTargetTask?.keteranganTugas} ({assignTargetTask?.noBerkas}) kepada messenger
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-3">
            <div className="p-3 bg-muted/40 rounded-lg border border-border/60 space-y-1">
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">No. Order / Berkas:</span>
                <span className="font-mono font-semibold text-primary">{assignTargetTask?.noBerkas}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Customer:</span>
                <span className="font-medium text-foreground">{assignTargetTask?.customer}</span>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Tugas Operasional:</span>
                <Badge variant="secondary" className="text-[11px] font-medium">{assignTargetTask?.keteranganTugas}</Badge>
              </div>
              <div className="flex justify-between items-center text-xs">
                <span className="text-muted-foreground">Lokasi:</span>
                <span className="truncate max-w-[200px] text-foreground">{assignTargetTask?.lokasi}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Pilih Messenger / Kurir <span className="text-destructive">*</span></Label>
              <Select value={selectedAssignMessenger} onValueChange={setSelectedAssignMessenger}>
                <SelectTrigger className="bg-input-background border-border h-9 text-xs">
                  <SelectValue placeholder="Pilih messenger operasional..." />
                </SelectTrigger>
                <SelectContent>
                  {assignableMessengers
                    .filter((m) => m !== "Belum Ditugaskan")
                    .map((m) => (
                      <SelectItem key={m} value={m} className="text-xs">
                        {m}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Tanggal Tugas Operasional</Label>
              <Input
                type="date"
                value={assignTaskDate}
                onChange={(e) => setAssignTaskDate(e.target.value)}
                className="bg-input-background border-border h-9 text-xs font-mono"
              />
            </div>
          </div>
          <DialogFooter className="pt-2 border-t border-border/80 flex flex-row items-center justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setIsAssignDialogOpen(false)} className="h-8 text-xs font-medium">
              Batal
            </Button>
            <Button
              size="sm"
              onClick={handleConfirmAssign}
              disabled={!selectedAssignMessenger}
              className="h-8 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-medium gap-1.5 shadow-2xs"
            >
              <Check className="w-3.5 h-3.5" />
              Simpan & Tugaskan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Formal Reassignment Dialog (Alihkan Tugas Resmi) */}
      <Dialog open={isReassignDialogOpen} onOpenChange={setIsReassignDialogOpen}>
        <DialogContent className="w-full sm:max-w-md p-4 sm:p-6 text-xs text-left">
          <DialogHeader className="pb-2 border-b border-border/80">
            <DialogTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <ArrowRightLeft className="w-4 h-4 text-blue-600" />
              Alihkan Tugas Kurir Resmi (Reassign)
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Pilih kurir pengganti untuk mengalihkan tugas ini. Pengalihan akan dicatat dalam riwayat audit.
            </DialogDescription>
          </DialogHeader>

          {reassignTargetTask && (
            <div className="space-y-3.5 py-2">
              <div className="p-3 rounded-lg bg-muted/50 border border-border space-y-1.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Nomor Order:</span>
                  <span className="font-semibold text-foreground font-mono">{reassignTargetTask.noBerkas}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Customer:</span>
                  <span className="font-medium text-foreground">{reassignTargetTask.customer}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Keterangan Tugas:</span>
                  <span className="font-medium text-primary">{reassignTargetTask.keteranganTugas}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Kurir Saat Ini:</span>
                  <span className="font-medium text-amber-600 dark:text-amber-400">{reassignTargetTask.messenger}</span>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">
                  Pilih Kurir Pengganti <span className="text-rose-500">*</span>
                </Label>
                <Select value={selectedReassignMessenger} onValueChange={setSelectedReassignMessenger}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Pilih Kurir Baru" />
                  </SelectTrigger>
                  <SelectContent>
                    {assignableMessengers
                      .filter((m) => m !== "Belum Ditugaskan" && m !== reassignTargetTask.messenger)
                      .map((messenger) => (
                        <SelectItem key={messenger} value={messenger} className="text-xs">
                          {messenger}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 pt-2 border-t border-border/80">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setIsReassignDialogOpen(false);
                setReassignTargetTask(null);
              }}
              disabled={isReassignSubmitting}
              className="h-8 text-xs font-medium"
            >
              Batal
            </Button>
            <Button
              size="sm"
              onClick={handleConfirmReassign}
              disabled={isReassignSubmitting || !selectedReassignMessenger}
              className="h-8 text-xs bg-blue-600 hover:bg-blue-700 text-white font-medium gap-1.5 shadow-2xs"
            >
              {isReassignSubmitting ? (
                <>
                  <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                  Mengalihkan...
                </>
              ) : (
                <>
                  <ArrowRightLeft className="w-3.5 h-3.5" />
                  Konfirmasi Alihkan Tugas
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
