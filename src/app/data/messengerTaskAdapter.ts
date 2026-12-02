/**
 * Messenger Task Adapter
 * Single Source of Truth: Derives real operational tasks from OrderStore
 * Enforces strict per-employee data isolation and role-gated mutations
 */

import { orderStore, OperationalOrder, StageName, STAGES } from "./orderStore";
import { systemSettingsStore } from "./systemSettingsStore";
import { karyawanPenggunaAdapter } from "./karyawanPenggunaAdapter";
import { resolveMessengerBySelectionValue, type MessengerEmployeeOption } from "../../domain/order/messengerIdentity";
import { AdditionalProcessItem, CustomCostItem } from "../../domain/order/types";
import { pricingStore, resolveSamsatId, resolveServiceId, isComponentScopedForVehicle } from "./pricingStore";
import { estimationStore, resolveTemplateIdByService } from "./estimationStore";
import {
  evaluateSamsatComponentValidation,
  extractActiveEstimationTemplateComponents,
  hasGeneralEstimationTemplate,
  isAdminAccIdOrSkpComponent,
  resolveMandatoryEstimationBreakdownKeys,
} from "../../domain/estimation/samsatTemplateSync";
import {
  computeOrderStage8FinalTotal,
  GENERAL_COST_VARIABLE_LABELS,
  resolveGeneralCostVariableKeyFromCandidate,
  type GeneralCostVariableKey,
} from "../../domain/order/generalCostVariables";
import { normalizeVehicleCategory, getComponentJurisdiction } from "../../domain/pricing/pricingResolver";
import { isEligibleActiveSamsatComponent } from "../../domain/pricing/hargaDasarHelpers";
import { auditLog } from "../utils/auditLog";
import { APP_CONFIG } from "../config/appConfig";
import {
  ActionApiError,
  fetchWithTimeout,
  parseApiErrorResponse,
} from "../utils/actionErrorClassifier";

import {
  MessengerTaskType,
  MessengerTaskStatus,
  MessengerTaskStatusCode,
  MessengerAcceptanceStatus,
  TaskLifecycleStatus,
  MessengerTaskItem,
  MessengerHistoryItem,
  MessengerComponentProgress,
  ComponentEvidence,
  ChecklistSebelumBerangkat,
  PickupProof,
  DeliveryHandoverProof,
  MessengerTimelineEvent,
  TaskPriority,
  DeadlineStatus,
  ReimbursementCategory,
  ReimbursementStatus,
  ReimbursementRequest,
  WAITING_REASONS,
  SAMSAT_WAITING_REASONS,
  SamsatWaitingReason,
  getStatusDisplayLabel,
  formatMobileDeadline,
} from "../../domain/messenger/types";

export type {
  MessengerTaskType,
  MessengerTaskStatus,
  MessengerTaskStatusCode,
  MessengerAcceptanceStatus,
  TaskLifecycleStatus,
  MessengerTaskItem,
  MessengerHistoryItem,
  MessengerComponentProgress,
  ComponentEvidence,
  ChecklistSebelumBerangkat,
  PickupProof,
  DeliveryHandoverProof,
  MessengerTimelineEvent,
  TaskPriority,
  DeadlineStatus,
  ReimbursementCategory,
  ReimbursementStatus,
  ReimbursementRequest,
  SamsatWaitingReason,
  AdditionalProcessItem,
};

export {
  WAITING_REASONS,
  SAMSAT_WAITING_REASONS,
  getStatusDisplayLabel,
  formatMobileDeadline,
};

// ==========================================
// Date & Deadline Helpers
// ==========================================

export function calculateDeadlineStatus(deadlineAt?: string): DeadlineStatus {
  if (!deadlineAt) return "SAFE";
  const deadlineTime = new Date(deadlineAt).getTime();
  if (isNaN(deadlineTime)) return "SAFE";
  const now = Date.now();
  const diffHours = (deadlineTime - now) / (1000 * 60 * 60);
  const { taskSlaWarningHours } = systemSettingsStore.getOperationalDefaults();

  if (diffHours < 0) return "OVERDUE";
  if (diffHours <= taskSlaWarningHours) return "APPROACHING";
  return "SAFE";
}

export function calculateEstimatedCompletion(startedAt: string, durationMinutes: number): string {
  const start = new Date(startedAt).getTime();
  if (isNaN(start)) {
    return new Date(Date.now() + durationMinutes * 60000).toISOString();
  }
  return new Date(start + durationMinutes * 60000).toISOString();
}

export function mapStageToTaskType(step: number): MessengerTaskType {
  if (step <= 3) return "Jemput Dokumen";
  if (step <= 6) return "Proses Samsat";
  return "Pengantaran Dokumen";
}

// ==========================================
// Task Derivation from Orders (Single Source of Truth)
// ==========================================

export function deriveSingleTaskFromOrder(order: OperationalOrder): MessengerTaskItem {
  const step = order.currentStep;
  let keteranganTugas: MessengerTaskType = mapStageToTaskType(step);

  let messenger: string;
  let assignedMessengerId: string | undefined;
  let defaultStatus: MessengerTaskStatus;
  let lokasi: string;
  let tanggalTerima: string;
  let tanggalSelesai: string = "-";
  let keterangan: string;

  if (step <= 3) {
    keteranganTugas = "Jemput Dokumen";
    const isDatangLangsung = order.metodeLayanan === "Datang Langsung";
    if (isDatangLangsung) {
      messenger = "Datang Langsung (Loket)";
      assignedMessengerId = undefined;
      tanggalTerima = order.tanggalJemput || order.createdAt;
      lokasi = "Loket Kantor Biro Jasa SUN89";
      defaultStatus = "Selesai";
      keterangan = "Klien datang langsung ke loket kantor (Tanpa penjemputan kurir)";
    } else {
      messenger = order.messenger?.trim() || order.assignedMessengerName || "Belum Ditugaskan";
      assignedMessengerId = order.assignedMessengerId;
      tanggalTerima = order.tanggalJemput || order.createdAt;
      lokasi = order.alamatPenjemputan?.detail
        ? `${order.alamatPenjemputan.detail}, ${order.alamatPenjemputan.kota || order.wilayahSamsatAsal}`
        : (order.alamatPenjemputan?.kota || order.wilayahSamsatAsal || "Alamat Klien");

      if (step === 1) {
        defaultStatus = order.isScheduled && messenger !== "Belum Ditugaskan" && order.messengerTaskStatus ? order.messengerTaskStatus : "Belum Diambil";
        keterangan = order.catatanPenjadwalan || order.catatanOrder || "Menunggu verifikasi order & penjemputan";
      } else if (step === 2) {
        if (order.pickupCompleted || order.messengerTaskStatus === "Dokumen Sudah Tersedia") {
          defaultStatus = "Selesai";
        } else if (order.messengerTaskStatus === "Pending") {
          defaultStatus = "Pending";
        } else if (order.messengerTaskStatus === "Sedang Dijemput" || order.messengerTaskStatus === "Dalam Proses") {
          defaultStatus = "Dalam Proses";
        } else {
          defaultStatus = "Belum Diambil";
        }
        keterangan = order.catatanPenjadwalan || "Penjadwalan penjemputan berkas dari klien";
      } else {
        defaultStatus = "Selesai";
        keterangan = order.documentNotes || "Dokumen fisik diterima messenger, verifikasi kelengkapan berkas";
      }
    }
  } else if (step <= 6) {
    const samsatName = order.wilayahSamsatAsal || "Jakarta";
    lokasi = samsatName.toLowerCase().includes("samsat") ? samsatName : `Samsat ${samsatName}`;
    tanggalTerima = order.tanggalProsesSamsat || order.createdAt;

    if (step === 4) {
      if (order.samsatStatus === "Selesai") {
        // Distinct task for fetching Samsat results to office
        keteranganTugas = "Jemput Hasil Samsat";
        messenger = order.samsatPickupMessenger?.trim() || order.samsatPickupMessengerNama?.trim() || "Belum Ditugaskan";
        assignedMessengerId = order.samsatPickupMessengerId;
        if (order.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor") {
          defaultStatus = "Selesai";
        } else if (order.samsatPickupStatus === "Sedang Jemput Dokumen Samsat") {
          defaultStatus = "Dalam Proses";
        } else if (order.samsatPickupStatus === "Terkendala") {
          defaultStatus = "Pending";
        } else {
          defaultStatus = "Belum Diambil";
        }
        keterangan = order.samsatPickupNotes || "Penjemputan dokumen hasil Samsat";
      } else {
        keteranganTugas = "Proses Samsat";
        messenger = order.samsatMessenger?.trim() || order.samsatMessengerNama?.trim() || "Belum Ditugaskan";
        assignedMessengerId = order.samsatMessengerId;
        if (order.messengerTaskStatus === "Pending") {
          defaultStatus = "Pending";
        } else if (
          order.samsatStatus === "Menuju Samsat" ||
          order.samsatStatus === "Sedang Proses Samsat" ||
          (order.samsatSubstatus && order.samsatSubstatus.startsWith("Sedang")) ||
          order.messengerTaskStatus === "Dalam Proses"
        ) {
          defaultStatus = "Dalam Proses";
        } else {
          defaultStatus = "Belum Diambil";
        }
        keterangan = order.catatanSamsat || (order.samsatSubstatus ? `Status: ${order.samsatSubstatus}` : (order.currentSamsatProcess ? `Proses: ${order.currentSamsatProcess}` : "Berkas dalam pengurusan di loket Samsat"));
      }
    } else if (step === 5) {
      keteranganTugas = "Proses Samsat";
      messenger = order.samsatMessenger?.trim() || order.samsatMessengerNama?.trim() || "Belum Ditugaskan";
      assignedMessengerId = order.samsatMessengerId;
      defaultStatus = "Selesai";
      keterangan = order.isVerified ? "Penetapan pajak & biaya Samsat diverifikasi" : "Menunggu verifikasi ulang biaya Samsat";
    } else {
      keteranganTugas = "Proses Samsat";
      messenger = order.samsatMessenger?.trim() || order.samsatMessengerNama?.trim() || "Belum Ditugaskan";
      assignedMessengerId = order.samsatMessengerId;
      defaultStatus = "Selesai";
      keterangan = order.approvedBySpv ? `Disetujui SPV (${order.spvName || "Supervisor"})` : "Menunggu supervisi & kontrol SPV";
    }
  } else {
    keteranganTugas = "Pengantaran Dokumen";
    const deliveryMessenger = order.messengerPengantar?.trim();
    messenger = deliveryMessenger ? deliveryMessenger : "Belum Ditugaskan";
    assignedMessengerId = (order as any).deliveryMessengerId;
    tanggalTerima = order.tanggalPengantaran || order.createdAt;
    lokasi = order.alamatPengantaran?.detail
      ? `${order.alamatPengantaran.detail}, ${order.alamatPengantaran.kota || order.wilayahSamsatAsal}`
      : (order.alamatPengantaran?.kota || order.wilayahSamsatAsal || "Alamat Pengantaran Klien");

    if (step === 7) {
      if (order.deliveryStatus === "Dokumen Diserahkan" || order.isReceived) {
        defaultStatus = "Selesai";
      } else if (order.messengerTaskStatus === "Pending") {
        defaultStatus = "Pending";
      } else if (order.deliveryStatus === "Sedang Diantar" || order.messengerTaskStatus === "Dalam Proses") {
        defaultStatus = "Dalam Proses";
      } else {
        defaultStatus = "Belum Diambil";
      }
      keterangan = order.catatanPengantaran || "Dokumen siap/dalam pengantaran ke klien";
    } else {
      defaultStatus = "Selesai";
      tanggalSelesai = order.tanggalDiterima || order.completedAt || order.createdAt;
      keterangan = order.receiverName
        ? `Dokumen telah diserahkan dan diterima oleh ${order.receiverName}`
        : "Dokumen telah diserahkan dan diterima klien";
    }
  }

  const status: MessengerTaskStatus = defaultStatus;
  let statusCode: MessengerTaskStatusCode;
  if (status === "Selesai") {
    statusCode = "COMPLETED";
  } else if (status === "Dalam Proses") {
    statusCode = "IN_PROGRESS";
  } else if (status === "Pending") {
    statusCode = "WAITING";
  } else {
    // Belum Diambil: READY if scheduled / actionable
    if (step === 2) {
      statusCode = order.isScheduled ? "READY" : "NOT_STARTED";
    } else if (step === 4) {
      if (keteranganTugas === "Jemput Hasil Samsat") {
        statusCode = "READY";
      } else {
        statusCode = (order.isSamsatScheduled || order.samsatStatus === "Terjadwal Samsat") ? "READY" : "NOT_STARTED";
      }
    } else if (step === 7) {
      statusCode = (order.isDeliveryScheduled || order.deliveryStatus === "Terjadwal Antar") ? "READY" : "NOT_STARTED";
    } else {
      statusCode = "NOT_STARTED";
    }
  }

  // Derive acceptance status, lock status & reassignment details
  const taskAcceptanceEntry = order.taskAcceptance?.[keteranganTugas];
  const rawAcceptanceStatus = taskAcceptanceEntry?.status;
  const isSuperseded = rawAcceptanceStatus === "SUPERSEDED";

  let acceptanceStatus: MessengerAcceptanceStatus | undefined =
    rawAcceptanceStatus === "ACCEPTED" ||
    rawAcceptanceStatus === "DECLINED" ||
    rawAcceptanceStatus === "PENDING" ||
    rawAcceptanceStatus === "SUPERSEDED"
      ? (rawAcceptanceStatus as MessengerAcceptanceStatus)
      : undefined;
  let isLocked = Boolean(taskAcceptanceEntry?.isLocked);

  // STRICT TERMINAL STATE: If SUPERSEDED, lock status permanently and prevent any fallback heuristic (e.g. order.startedAt)
  if (isSuperseded) {
    acceptanceStatus = "SUPERSEDED";
    isLocked = true;
  } else if (!acceptanceStatus) {
    if (status === "Dalam Proses" || status === "Selesai") {
      acceptanceStatus = "ACCEPTED";
      isLocked = true;
    } else if (messenger && messenger !== "Belum Ditugaskan" && messenger !== "Datang Langsung (Loket)") {
      acceptanceStatus = "PENDING";
      isLocked = false;
    }
  } else if (acceptanceStatus === "ACCEPTED") {
    isLocked = true;
  }

  // Lifecycle status derivation (7-stage state machine)
  let lifecycleStatus: any = "MENUNGGU_PENUGASAN";
  if (isSuperseded) {
    lifecycleStatus = "DIBATALKAN";
  } else if (!messenger || messenger === "Belum Ditugaskan" || messenger === "-") {
    lifecycleStatus = "MENUNGGU_PENUGASAN";
  } else if (status === "Selesai") {
    lifecycleStatus = "SELESAI";
  } else if (status === "Dibatalkan") {
    lifecycleStatus = "DIBATALKAN";
  } else if (status === "Dalam Proses") {
    lifecycleStatus = "SEDANG_DIKERJAKAN";
  } else if (acceptanceStatus === "PENDING") {
    lifecycleStatus = "MENUNGGU_DITERIMA";
  } else if (acceptanceStatus === "ACCEPTED") {
    lifecycleStatus = "DITERIMA";
  }

  const targetCompletionDate = order.estimasiSelesaiOrder || order.deadlineAt;
  const deadlineStatus = calculateDeadlineStatus(order.deadlineAt);

  // Convert component progress record to array if available
  const componentProgress: MessengerComponentProgress[] = order.messengerComponentProgress
    ? Object.values(order.messengerComponentProgress)
    : [];

  return {
    id: order.orderNo,
    orderNo: order.orderNo,
    noBerkas: order.orderNo,
    customer: order.customer,
    phone: order.nomorHP || "-",
    nopol: order.nopol || "-",
    jenisTugas: order.layanan,
    keteranganTugas,
    lokasi,
    messenger,
    assignedMessengerId,
    status,
    statusCode,
    lifecycleStatus,
    acceptanceStatus,
    acceptedAt: taskAcceptanceEntry?.acceptedAt,
    declinedAt: taskAcceptanceEntry?.declinedAt,
    declineReason: taskAcceptanceEntry?.declineReason,
    isLocked,
    reassignedFrom: taskAcceptanceEntry?.reassignedFrom,
    reassignReason: taskAcceptanceEntry?.reassignReason,
    reassignedAt: taskAcceptanceEntry?.reassignedAt,
    targetCompletionDate,
    priority: order.messengerTaskPriority || "NORMAL",
    deadlineAt: order.deadlineAt,
    deadlineStatus,
    startedAt: order.startedAt,
    completedAt: order.completedAt || tanggalSelesai,
    tanggalTerima,
    tanggalSelesai,
    keterangan: order.messengerTaskNotes || keterangan,
    currentStep: step,
    currentStageName: order.currentStageName,
    rawOrder: order,
    checklist: order.checklistSebelumBerangkat,
    pickupProof: order.pickupProof,
    componentProgress,
  };
}

/**
 * Evaluates whether an operational order is strictly an active field messenger duty:
 * - Stage 2 (Penjadwalan): Penjemputan Berkas (Active unless walk-in or already picked up)
 * - Stage 4 (Proses Samsat): Pengurusan Loket Samsat & Jemput Hasil Samsat
 * - Stage 7 (Pengantaran): Pengantaran Dokumen ke Klien (Active unless office collection or already delivered)
 * Office verification stages (Stage 1 Verifikasi, Stage 3 Verifikasi Dokumen di Kantor,
 * Stage 5 Verifikasi Ulang Biaya, Stage 6 Supervisi SPV, Stage 8 Selesai) are strictly excluded.
 */
export function isOperationalOrderMessengerTask(order: OperationalOrder): boolean {
  if (!order) return false;

  // 1. Penjemputan Berkas (Stage 2)
  if (order.currentStep === 2 || order.currentStageName === "Penjadwalan") {
    // If walk-in (customer datang langsung ke loket kantor), no courier pickup
    if (order.metodeLayanan === "Datang Langsung") return false;
    // If pickup is already completed or documents are already marked available at office
    if (order.pickupCompleted || order.messengerTaskStatus === "Dokumen Sudah Tersedia") return false;
    return true;
  }

  // 2. Proses Samsat & Jemput Hasil Samsat (Stage 4)
  if (order.currentStep === 4 || order.currentStageName === "Proses Samsat") {
    // If Samsat process is completed AND result documents are already received at office
    if (order.samsatStatus === "Selesai" && order.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor") {
      return false;
    }
    // If Jemput Hasil Samsat task acceptance is superseded and not yet re-spawned in active cycle
    const jemputAcc = (order.taskAcceptance || {})["Jemput Hasil Samsat"] as any;
    if (order.samsatStatus === "Selesai" && jemputAcc?.status === "SUPERSEDED") {
      return false;
    }
    return true;
  }

  // 3. Pengantaran Dokumen ke Klien (Stage 7)
  if (order.currentStep === 7 || order.currentStageName === "Pengantaran") {
    // If client requested office collection (ambil di kantor), no courier delivery
    if (order.metodePengantaran === "Ambil di Kantor") return false;
    // If already delivered or received by client
    if (order.deliveryStatus === "Dokumen Diserahkan" || order.isReceived) return false;
    return true;
  }

  // All office verification and internal review stages must NOT appear in messenger active tasks
  return false;
}

/**
 * Derives active operational field tasks (used by Admin/SVP views)
 * Strictly includes orders currently requiring messenger field action:
 * Penjadwalan (Jemput Dokumen), Proses Samsat, and Pengantaran Dokumen.
 */
export function deriveMessengerTasksFromOrders(
  activeOrders: Record<StageName, OperationalOrder[]>
): MessengerTaskItem[] {
  const taskItems: MessengerTaskItem[] = [];
  const messengerStages: StageName[] = ["Penjadwalan", "Proses Samsat", "Pengantaran"];

  for (const stage of messengerStages) {
    const orders = activeOrders[stage] || [];
    for (const order of orders) {
      if (isOperationalOrderMessengerTask(order)) {
        taskItems.push(deriveSingleTaskFromOrder(order));
      }
    }
  }

  return taskItems;
}

/**
 * Checks whether an operational task has a valid assigned messenger.
 * Returns false if messenger is unassigned (empty, null, undefined, "Belum Ditugaskan", "-", or walk-in).
 */
/**
 * Resolves messenger name and employee ID strictly for the task's own stage,
 * preventing prior-stage assignment fields (e.g. Stage 2 assignedMessengerId)
 * from leaking into subsequent unassigned stages (Proses Samsat / Jemput Hasil Samsat / Pengantaran).
 */
function resolveStageMessengerIdentity(task: MessengerTaskItem): { name: string; id: string } {
  const raw = task.rawOrder;
  switch (task.keteranganTugas) {
    case "Jemput Hasil Samsat":
      return {
        name: (task.messenger || raw?.samsatPickupMessengerNama || raw?.samsatPickupMessenger || "").trim(),
        id: (task.assignedMessengerId || raw?.samsatPickupMessengerId || "").trim(),
      };
    case "Proses Samsat":
      return {
        name: (task.messenger || raw?.samsatMessengerNama || raw?.samsatMessenger || "").trim(),
        id: (task.assignedMessengerId || raw?.samsatMessengerId || "").trim(),
      };
    case "Pengantaran Dokumen":
      return {
        name: (task.messenger || raw?.messengerPengantar || "").trim(),
        id: (task.assignedMessengerId || (raw as any)?.deliveryMessengerId || "").trim(),
      };
    case "Jemput Dokumen":
    default:
      return {
        name: (task.messenger || raw?.assignedMessengerName || raw?.messenger || "").trim(),
        id: (task.assignedMessengerId || raw?.assignedMessengerId || "").trim(),
      };
  }
}

/**
 * Checks whether an operational task has a valid assigned messenger.
 * Returns false if messenger is unassigned (empty, null, undefined, "Belum Ditugaskan", "-", or walk-in).
 */
export function isTaskAssignedMessenger(task: MessengerTaskItem | null | undefined): boolean {
  if (!task) return false;

  const { name: rawMsg, id: rawEmpId } = resolveStageMessengerIdentity(task);
  const cleanMsg = rawMsg.toLowerCase();
  const cleanEmpId = rawEmpId.toLowerCase();

  const isMsgUnassigned =
    !cleanMsg ||
    cleanMsg === "belum ditugaskan" ||
    cleanMsg === "-" ||
    cleanMsg.includes("datang langsung");

  const isEmpIdUnassigned =
    !cleanEmpId ||
    cleanEmpId === "belum ditugaskan" ||
    cleanEmpId === "-";

  // Task is assigned if it has either a valid messenger name or a valid employee ID
  return !(isMsgUnassigned && isEmpIdUnassigned);
}

/**
 * Derives active operational field tasks that strictly have a valid assigned messenger.
 * Unassigned tasks ("Belum Ditugaskan") are excluded from operational display and KPI calculations,
 * while remaining fully intact in OrderStore and SQLite database.
 */
export function deriveAssignedMessengerTasks(
  activeOrders: Record<StageName, OperationalOrder[]>
): MessengerTaskItem[] {
  const allTasks = deriveMessengerTasksFromOrders(activeOrders);
  return allTasks.filter(isTaskAssignedMessenger);
}

/**
 * Calculates authoritative total bill / tagihan for an order
 */
export function calculateOrderTagihan(order: OperationalOrder): number {
  if (order.payment?.totalBiaya && order.payment.totalBiaya > 0) {
    return order.payment.totalBiaya;
  }
  if (order.totalEstimasi && order.totalEstimasi > 0) {
    return order.totalEstimasi;
  }
  const finalCost = computeOrderStage8FinalTotal(order);
  if (finalCost > 0) return finalCost;
  const initialCost =
    (order.biayaJasa || 0) +
    (order.biayaAntarJemput || 0) +
    (order.biayaLainnya || 0) +
    (order.pkb || 0) +
    (order.swdkllj || 0);
  if (initialCost > 0) return initialCost;
  return order.nominalPkbTerakhir || 0;
}

/**
 * Derives comprehensive Messenger Task History across all completed field tasks:
 * - Pickup tasks (Jemput Dokumen) that were completed
 * - Samsat tasks (Proses Samsat / Jemput Hasil) that were completed
 * - Delivery tasks (Pengantaran Dokumen) that were completed
 * Extracts messenger name, customer, nopol, vehicle, completed date/time, total tagihan,
 * recipient information, notes, and photo proofs.
 */
export function deriveAllMessengerHistory(
  activeOrders: Record<StageName, OperationalOrder[]>,
  archivedOrders: OperationalOrder[] = []
): MessengerHistoryItem[] {
  const history: MessengerHistoryItem[] = [];
  const seenIds = new Set<string>();

  // Gather all unique orders from both active stages and archived list
  const allOrdersMap = new Map<string, OperationalOrder>();
  for (const stage of STAGES) {
    for (const order of activeOrders[stage] || []) {
      if (order?.orderNo) allOrdersMap.set(order.orderNo, order);
    }
  }
  for (const order of archivedOrders) {
    if (order?.orderNo) allOrdersMap.set(order.orderNo, order);
  }

  const allOrders = Array.from(allOrdersMap.values());

  const isValidMessengerName = (name?: string): boolean => {
    if (!name) return false;
    const clean = name.trim().toLowerCase();
    return clean !== "" && clean !== "belum ditugaskan" && clean !== "-" && !clean.includes("datang langsung");
  };

  for (const order of allOrders) {
    const tagihan = calculateOrderTagihan(order);
    const terbayar = order.payment?.totalBayar || tagihan;
    const statusBayar = order.payment?.statusBayar || (terbayar >= tagihan ? "Lunas" : "Belum Lunas");

    // 1. Jemput Dokumen History
    const pickupMessengerName = isValidMessengerName(order.assignedMessengerName)
      ? order.assignedMessengerName!.trim()
      : (isValidMessengerName(order.messenger) ? order.messenger!.trim() : undefined);
    const hasMessengerForPickup = Boolean(pickupMessengerName);
    const isPickupDone =
      order.metodeLayanan !== "Datang Langsung" &&
      hasMessengerForPickup &&
      (order.pickupCompleted ||
        order.messengerTaskStatus === "Dokumen Sudah Tersedia" ||
        order.currentStep >= 3 ||
        Boolean(order.pickupCompletedAt) ||
        Boolean(order.pickupProof?.photoProofUrl));

    if (isPickupDone) {
      const histId = `HIST-${order.orderNo}-PICKUP`;
      if (!seenIds.has(histId)) {
        seenIds.add(histId);
        const mName = pickupMessengerName || "Kurir Penjemput";
        history.push({
          id: histId,
          orderNo: order.orderNo,
          taskType: "Jemput Dokumen",
          messenger: mName,
          messengerEmployeeId: order.assignedMessengerId || resolveMessengerEmployeeId(mName),
          customer: order.customer,
          phone: order.nomorHP || "-",
          nopol: order.nopol || "-",
          jenisKendaraan: order.jenisKendaraan || "-",
          layanan: order.layanan,
          wilayah: order.alamatPenjemputan?.kota || order.wilayahSamsatAsal || "Wilayah Klien",
          completedAt: order.pickupCompletedAt || order.pickupProof?.completedAt || order.tanggalJemput || order.createdAt,
          totalTagihan: tagihan,
          terbayar,
          statusBayar,
          status: "Selesai",
          keterangan: order.pickupProof?.notes || order.catatanPenjadwalan || order.messengerTaskNotes || "Dokumen berkas berhasil dijemput dari klien",
          photoProofUrl: order.pickupProof?.photoProofUrl,
          rawOrder: order,
        });
      }
    }

    // 2. Samsat Process History
    const samsatMessengerName = isValidMessengerName(order.samsatMessenger)
      ? order.samsatMessenger!.trim()
      : (isValidMessengerName(order.samsatMessengerNama)
        ? order.samsatMessengerNama!.trim()
        : (isValidMessengerName(order.assignedMessengerName)
          ? order.assignedMessengerName!.trim()
          : (isValidMessengerName(order.messenger) ? order.messenger!.trim() : undefined)));
    const hasMessengerForSamsat = Boolean(samsatMessengerName);
    const isSamsatDone =
      hasMessengerForSamsat &&
      (order.samsatStatus === "Selesai" ||
        Boolean(order.samsatCompletedAt) ||
        order.currentStep >= 5 ||
        Boolean(order.samsatPickupProof?.photoProofUrl) ||
        Boolean(order.samsatPickupCompletedAt));

    if (isSamsatDone) {
      const histId = `HIST-${order.orderNo}-SAMSAT`;
      if (!seenIds.has(histId)) {
        seenIds.add(histId);
        const mName = samsatMessengerName || "Kurir Samsat";
        history.push({
          id: histId,
          orderNo: order.orderNo,
          taskType: "Proses Samsat",
          messenger: mName,
          messengerEmployeeId: order.samsatMessengerId || resolveMessengerEmployeeId(mName),
          customer: order.customer,
          phone: order.nomorHP || "-",
          nopol: order.nopol || "-",
          jenisKendaraan: order.jenisKendaraan || "-",
          layanan: order.layanan,
          wilayah: order.wilayahSamsatAsal ? (order.wilayahSamsatAsal.toLowerCase().includes("samsat") ? order.wilayahSamsatAsal : `Samsat ${order.wilayahSamsatAsal}`) : "Samsat",
          completedAt: order.samsatCompletedAt || order.tanggalProsesSamsat || order.createdAt,
          totalTagihan: tagihan,
          terbayar,
          statusBayar,
          status: "Selesai",
          keterangan: order.catatanSamsat || order.samsatPickupNotes || "Pengurusan berkas loket Samsat telah diselesaikan",
          photoProofUrl: order.samsatPickupProof?.photoProofUrl,
          rawOrder: order,
        });
      }
    }

    // 3. Pengantaran Dokumen History
    const deliveryMessengerName = isValidMessengerName(order.messengerPengantar)
      ? order.messengerPengantar!.trim()
      : (isValidMessengerName(order.assignedMessengerName)
        ? order.assignedMessengerName!.trim()
        : (isValidMessengerName(order.messenger) ? order.messenger!.trim() : undefined));
    const hasMessengerForDelivery = Boolean(deliveryMessengerName);
    const isDeliveryDone =
      order.metodePengantaran !== "Ambil di Kantor" &&
      hasMessengerForDelivery &&
      (order.deliveryStatus === "Dokumen Diserahkan" ||
        order.isReceived ||
        order.currentStep >= 8 ||
        Boolean(order.deliveryHandover?.completedAt) ||
        Boolean(order.deliveryHandover?.photoProofUrl) ||
        Boolean(order.tanggalDiterima));

    if (isDeliveryDone) {
      const histId = `HIST-${order.orderNo}-DELIVERY`;
      if (!seenIds.has(histId)) {
        seenIds.add(histId);
        const mName = deliveryMessengerName || "Kurir Pengantar";
        history.push({
          id: histId,
          orderNo: order.orderNo,
          taskType: "Pengantaran Dokumen",
          messenger: mName,
          messengerEmployeeId: (order as any).deliveryMessengerId || resolveMessengerEmployeeId(mName),
          customer: order.customer,
          phone: order.nomorHP || "-",
          nopol: order.nopol || "-",
          jenisKendaraan: order.jenisKendaraan || "-",
          layanan: order.layanan,
          wilayah: order.alamatPengantaran?.kota || order.wilayahSamsatAsal || "Alamat Klien",
          completedAt: order.tanggalDiterima || order.deliveryHandover?.completedAt || order.completedAt || order.tanggalPengantaran || order.createdAt,
          totalTagihan: tagihan,
          terbayar,
          statusBayar,
          status: "Selesai",
          receiverName: order.deliveryHandover?.recipientName || order.receiverName || order.customer,
          relationship: order.deliveryHandover?.relationship || "Pemilik Langsung",
          keterangan: order.deliveryHandover?.notes || order.catatanPengantaran || order.messengerTaskNotes || "Dokumen hasil berhasil diserahkan ke klien",
          photoProofUrl: order.deliveryHandover?.photoProofUrl,
          rawOrder: order,
        });
      }
    }

    // 4. Jemput Hasil Samsat History (Phase 4 Dedicated)
    const jemputHasilAcc = (order.taskAcceptance || {})["Jemput Hasil Samsat"] as any;
    const isJemputHasilDone =
      order.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor" ||
      jemputHasilAcc?.status === "COMPLETED" ||
      Boolean(order.samsatPickupCompletedAt);

    if (isJemputHasilDone) {
      const cycle = jemputHasilAcc?.cycle || (order as any).samsatCycle || 1;
      const histId = `HIST-${order.orderNo}-JEMPUT_HASIL-C${cycle}`;
      if (!seenIds.has(histId)) {
        seenIds.add(histId);
        const mName =
          jemputHasilAcc?.completedBy ||
          order.samsatPickupMessengerNama ||
          order.samsatPickupMessenger ||
          jemputHasilAcc?.courierName ||
          "Kurir Jemput Hasil";
        const mId =
          jemputHasilAcc?.completedById ||
          order.samsatPickupMessengerId ||
          jemputHasilAcc?.courierId ||
          resolveMessengerEmployeeId(mName);

        history.push({
          id: histId,
          orderNo: order.orderNo,
          taskType: "Jemput Hasil Samsat",
          messenger: mName,
          messengerEmployeeId: mId,
          customer: order.customer,
          phone: order.nomorHP || "-",
          nopol: order.nopol || "-",
          jenisKendaraan: order.jenisKendaraan || "-",
          layanan: order.layanan,
          wilayah: order.wilayahSamsatAsal
            ? order.wilayahSamsatAsal.toLowerCase().includes("samsat")
              ? order.wilayahSamsatAsal
              : `Samsat ${order.wilayahSamsatAsal}`
            : "Samsat",
          completedAt:
            order.samsatPickupCompletedAt ||
            jemputHasilAcc?.completedAt ||
            (order as any).updatedAt ||
            order.createdAt,
          totalTagihan: tagihan,
          terbayar,
          statusBayar,
          status: "Selesai",
          keterangan: "Berkas fisik hasil Samsat telah diserahkan dan diterima di kantor",
          photoProofUrl: (order as any).samsatPickupProof || (order as any).samsatResultProof,
          rawOrder: order,
        });
      }
    }
  }

  // Sort by completedAt descending (newest completed first)
  return history.sort((a, b) => {
    const timeA = new Date(a.completedAt).getTime() || 0;
    const timeB = new Date(b.completedAt).getTime() || 0;
    return timeB - timeA;
  });
}

// ==========================================
// ==========================================
// Strict Per-Messenger Isolation Selectors & SSoT Matching
// ==========================================

/**
 * Phase 2G SSOT: Resolves a messenger's canonical employee ID exclusively from active
 * employees in Master Karyawan DB (never guesses hardcoded fake courier names/IDs).
 */
export function resolveMessengerEmployeeId(
  messengerName?: string,
  employeesOverride?: MessengerEmployeeOption[]
): string | undefined {
  if (!messengerName || messengerName === "Belum Ditugaskan" || messengerName === "-") {
    return undefined;
  }
  const sourceEmployees: MessengerEmployeeOption[] =
    employeesOverride ||
    karyawanPenggunaAdapter
      .getKaryawan()
      .filter((k) => k.status === "Aktif" && String(k.jabatan || "").toUpperCase() === "MESSENGER")
      .map((k) => ({ id: k.id, nama: k.nama, wilayah: k.wilayah }));

  const matched = resolveMessengerBySelectionValue(sourceEmployees, messengerName);
  return matched?.id;
}

/**
 * Checks whether a task is strictly assigned to the given messenger credentials
 */
export function isTaskAssignedToMessenger(
  task: MessengerTaskItem,
  employeeId?: string,
  optionalUserName?: string,
  userId?: string
): boolean {
  const empId = (task.assignedMessengerId || "").trim();
  if (!empId || empId === "belum ditugaskan" || empId === "-" || empId === "EMP-MSG") {
    return false;
  }

  const cleanEmpId = (employeeId || "").trim();
  const cleanUserId = (userId || "").trim();

  // 1. Direct employeeId match
  if (cleanEmpId && empId.toLowerCase() === cleanEmpId.toLowerCase()) {
    return true;
  }
  // Canonical alias matching for couriers Budi & Andi
  if (
    (cleanEmpId.toLowerCase() === "emp-0004" && empId.toLowerCase() === "emp-msg-001") ||
    (cleanEmpId.toLowerCase() === "emp-msg-001" && empId.toLowerCase() === "emp-0004") ||
    (cleanEmpId.toLowerCase() === "emp-0005" && empId.toLowerCase() === "emp-msg-002") ||
    (cleanEmpId.toLowerCase() === "emp-msg-002" && empId.toLowerCase() === "emp-0005")
  ) {
    return true;
  }
  // 2. Direct userId match
  if (cleanUserId && empId.toLowerCase() === cleanUserId.toLowerCase()) {
    return true;
  }

  return false;
}

/**
 * Checks whether a task is unassigned and open for any messenger to take
 */
export function isTaskAvailableUnassigned(task: MessengerTaskItem): boolean {
  // Cycle isolation: If task acceptance is superseded, it is invalidated and not available in pool
  const acc = (task.rawOrder?.taskAcceptance || {})[task.keteranganTugas] as any;
  if (acc?.status === "SUPERSEDED" || task.acceptanceStatus === "SUPERSEDED") return false;

  const { name, id } = resolveStageMessengerIdentity(task);
  const taskMsg = name.toLowerCase();
  const empId = id.toLowerCase();
  const isMsgEmpty = !taskMsg || taskMsg === "belum ditugaskan" || taskMsg === "-";
  const isEmpEmpty = !empId || empId === "belum ditugaskan" || empId === "-";

  // Task is unassigned and available if it is active (step < 8 and not completed)
  return isMsgEmpty && isEmpEmpty && task.currentStep < 8 && task.status !== "Selesai" && task.statusCode !== "COMPLETED";
}

/**
 * Returns tasks strictly assigned to the given messenger and scheduled by Admin:
 * - Unassigned tasks ("Belum Ditugaskan") and unscheduled orders are strictly EXCLUDED.
 * - Other messengers' tasks are strictly EXCLUDED.
 * - Only active tasks assigned to this messenger appear in their dashboard.
 */
export function getMessengerTasksForEmployee(
  activeOrders: Record<StageName, OperationalOrder[]>,
  userOrEmployeeId: string | UserContext,
  optionalUserName?: string
): MessengerTaskItem[] {
  let employeeId: string | undefined;
  let userName: string | undefined;
  let userId: string | undefined;

  if (typeof userOrEmployeeId === "object" && userOrEmployeeId !== null) {
    employeeId = userOrEmployeeId.employeeId;
    userName = userOrEmployeeId.userName;
    userId = userOrEmployeeId.userId;
  } else {
    employeeId = userOrEmployeeId;
    userName = optionalUserName;
  }

  const hasCanonicalId = Boolean((employeeId && employeeId.trim()) || (userId && userId.trim()));
  if (!hasCanonicalId) return [];

  const allTasks = deriveMessengerTasksFromOrders(activeOrders);
  return allTasks.filter((task) => {
    // 0. Task marked SUPERSEDED is permanently invalidated
    if (task.acceptanceStatus === "SUPERSEDED") return false;
    const taskAcc = (task.rawOrder?.taskAcceptance || {})[task.keteranganTugas] as any;
    if (taskAcc?.status === "SUPERSEDED") return false;

    // 1. Task MUST be strictly assigned to this messenger
    if (!isTaskAssignedToMessenger(task, employeeId, userName, userId)) {
      return false;
    }

    // 2. Task MUST be scheduled by admin and in an active courier stage
    const order = task.rawOrder;
    if (!order) return false;

    // A. Jemput Dokumen (Pickup)
    if (task.keteranganTugas === "Jemput Dokumen") {
      if (order.metodeLayanan === "Datang Langsung") return false;
      // In Stage 1, order is not yet scheduled by admin
      if (!order.isScheduled) return false;
      // Active pickup is in Step 1 (scheduled) or Step 2 (in progress/scheduled)
      return task.currentStep <= 2;
    }

    // B. Proses Samsat
    if (task.keteranganTugas === "Proses Samsat") {
      const isSamsatScheduled =
        !!order.isSamsatScheduled ||
        order.samsatStatus === "Terjadwal Samsat" ||
        order.samsatStatus === "Menuju Samsat" ||
        order.samsatStatus === "Sedang Proses Samsat" ||
        order.samsatStatus === "Selesai";
      if (!isSamsatScheduled) return false;
      return task.currentStep === 4;
    }

    // C. Jemput Hasil Samsat
    if (task.keteranganTugas === "Jemput Hasil Samsat") {
      return task.currentStep === 4 && order.samsatStatus === "Selesai";
    }

    // D. Pengantaran Dokumen
    if (task.keteranganTugas === "Pengantaran Dokumen") {
      if (order.metodePengantaran === "Ambil di Kantor") return false;
      const isDeliveryScheduled =
        !!order.isDeliveryScheduled ||
        order.deliveryStatus === "Terjadwal Antar" ||
        order.deliveryStatus === "Sedang Diantar" ||
        order.deliveryStatus === "Dokumen Diserahkan";
      if (!isDeliveryScheduled) return false;
      return task.currentStep === 7;
    }

    return false;
  });
}

/**
 * Returns new unaccepted tasks assigned to this employee (Tugas Baru)
 */
export function getNewTasksForEmployee(
  activeOrders: Record<StageName, OperationalOrder[]>,
  userOrEmployeeId: string | UserContext,
  optionalUserName?: string
): MessengerTaskItem[] {
  const all = getMessengerTasksForEmployee(activeOrders, userOrEmployeeId, optionalUserName);
  return all.filter((t) => t.acceptanceStatus === "PENDING" && t.status !== "Selesai" && t.statusCode !== "COMPLETED");
}

/**
 * Returns active accepted / in-progress tasks assigned to this employee (Tugas Aktif)
 */
export function getActiveTasksForEmployee(
  activeOrders: Record<StageName, OperationalOrder[]>,
  userOrEmployeeId: string | UserContext,
  optionalUserName?: string
): MessengerTaskItem[] {
  const all = getMessengerTasksForEmployee(activeOrders, userOrEmployeeId, optionalUserName);
  return all.filter(
    (t) =>
      t.acceptanceStatus !== "PENDING" &&
      t.acceptanceStatus !== "SUPERSEDED" &&
      t.status !== "Selesai" &&
      t.status !== "Dibatalkan" &&
      t.statusCode !== "COMPLETED"
  );
}

/**
 * Returns active accepted / in-progress delivery & pickup tasks (Jemput Dokumen, Jemput Hasil Samsat, Pengantaran Dokumen)
 */
export function getActiveDeliveryPickupTasksForEmployee(
  activeOrders: Record<StageName, OperationalOrder[]>,
  userOrEmployeeId: string | UserContext,
  optionalUserName?: string
): MessengerTaskItem[] {
  const all = getActiveTasksForEmployee(activeOrders, userOrEmployeeId, optionalUserName);
  return all.filter(
    (t) =>
      t.keteranganTugas === "Jemput Dokumen" ||
      t.keteranganTugas === "Jemput Hasil Samsat" ||
      t.keteranganTugas === "Pengantaran Dokumen"
  );
}

/**
 * Returns active accepted / in-progress Samsat tasks (Proses Samsat)
 */
export function getActiveSamsatTasksForEmployee(
  activeOrders: Record<StageName, OperationalOrder[]>,
  userOrEmployeeId: string | UserContext,
  optionalUserName?: string
): MessengerTaskItem[] {
  const all = getActiveTasksForEmployee(activeOrders, userOrEmployeeId, optionalUserName);
  return all.filter((t) => t.keteranganTugas === "Proses Samsat");
}

/**
 * Returns all active operational field tasks currently unassigned and open to be taken
 */
export function getAvailableUnassignedTasks(
  activeOrders: Record<StageName, OperationalOrder[]>
): MessengerTaskItem[] {
  const allTasks = deriveMessengerTasksFromOrders(activeOrders);
  return allTasks.filter(isTaskAvailableUnassigned);
}

/**
 * Returns task history for the given employeeId (Stage 8 or archived orders).
 */
export function getMessengerTaskHistoryForEmployee(
  activeOrders: Record<StageName, OperationalOrder[]>,
  userOrEmployeeId: string | UserContext,
  archivedOrders: OperationalOrder[] = []
): MessengerTaskItem[] {
  let employeeId: string | undefined;
  let userName: string | undefined;
  let userId: string | undefined;

  if (typeof userOrEmployeeId === "object" && userOrEmployeeId !== null) {
    employeeId = userOrEmployeeId.employeeId;
    userName = userOrEmployeeId.userName;
    userId = userOrEmployeeId.userId;
  } else {
    employeeId = userOrEmployeeId;
  }

  const hasCanonicalId = Boolean((employeeId && employeeId.trim()) || (userId && userId.trim()));
  if (!hasCanonicalId) return [];

  const historyItems: MessengerTaskItem[] = [];
  const seenTaskIds = new Set<string>();

  // 1. Check completed Jemput Hasil Samsat across all active stages (Step 4, 5, 6, 7, etc.)
  // So courier can see completed Jemput Hasil in history without waiting for Stage 8 or archiving!
  for (const stage of Object.keys(activeOrders) as StageName[]) {
    for (const order of activeOrders[stage] || []) {
      const jemputHasilAcc = (order.taskAcceptance || {})["Jemput Hasil Samsat"] as any;
      const isJemputHasilDone =
        order.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor" ||
        jemputHasilAcc?.status === "COMPLETED" ||
        Boolean(order.samsatPickupCompletedAt);

      if (isJemputHasilDone) {
        const courierId = jemputHasilAcc?.completedById || order.samsatPickupMessengerId || jemputHasilAcc?.courierId;
        const courierName =
          jemputHasilAcc?.completedBy ||
          order.samsatPickupMessengerNama ||
          order.samsatPickupMessenger ||
          jemputHasilAcc?.courierName;

        const isAssigned =
          (employeeId && courierId && employeeId.trim().toLowerCase() === courierId.trim().toLowerCase()) ||
          (userId && courierId && userId.trim().toLowerCase() === courierId.trim().toLowerCase()) ||
          (!employeeId && !userId && userName && courierName && userName.trim().toLowerCase() === courierName.trim().toLowerCase());

        if (isAssigned) {
          const cycle = jemputHasilAcc?.cycle || (order as any).samsatCycle || 1;
          const taskId = `HIST-${order.orderNo}-JEMPUT_HASIL-C${cycle}`;
          if (!seenTaskIds.has(taskId)) {
            seenTaskIds.add(taskId);
            const task = deriveSingleTaskFromOrder(order);
            historyItems.push({
              ...task,
              id: taskId,
              keteranganTugas: "Jemput Hasil Samsat",
              status: "Selesai",
              statusCode: "COMPLETED",
              completedAt:
                order.samsatPickupCompletedAt ||
                jemputHasilAcc?.completedAt ||
                (order as any).updatedAt ||
                order.createdAt,
              keterangan: "Berkas fisik hasil Samsat telah diserahkan dan diterima di kantor",
            });
          }
        }
      }
    }
  }

  // 2. Check stage 8 in active orders
  const stage8Orders = activeOrders["Dokumen Telah Diterima"] || [];
  for (const order of stage8Orders) {
    const task = deriveSingleTaskFromOrder(order);
    if (isTaskAssignedToMessenger(task, employeeId, userName, userId)) {
      if (!seenTaskIds.has(String(task.id))) {
        seenTaskIds.add(String(task.id));
        historyItems.push(task);
      }
    }
  }

  // 3. Check archived orders
  for (const order of archivedOrders) {
    const task = deriveSingleTaskFromOrder(order);
    if (isTaskAssignedToMessenger(task, employeeId, userName, userId)) {
      if (!seenTaskIds.has(String(task.id))) {
        seenTaskIds.add(String(task.id));
        historyItems.push(task);
      }
    }
  }

  return historyItems;
}

// ==========================================
// Operational Mutation Handlers with Security
// ==========================================

export interface UserContext {
  userId?: string;
  employeeId?: string;
  role: string;
  userName: string;
}

function toAuditRole(role: string): "administrator" | "finance" | "admin" | "messenger" {
  if (role === "administrator") return "administrator";
  if (role === "finance") return "finance";
  if (role === "messenger") return "messenger";
  return "admin";
}

export function checkTaskOwnership(
  order: OperationalOrder,
  user: UserContext,
  taskType?: MessengerTaskType
): { allowed: boolean; error?: string } {
  // Admin and SVP have global operational supervision
  if (user.role === "admin" || user.role === "administrator") {
    return { allowed: true };
  }

  // Messenger must have verifiable identity
  const empId = typeof user.employeeId === "string" ? user.employeeId.trim() : "";
  const uId = typeof user.userId === "string" ? user.userId.trim() : "";
  if ((!empId && !uId) || empId === "EMP-MSG" || uId === "EMP-MSG" || empId === "Belum Ditugaskan" || empId === "-") {
    return {
      allowed: false,
      error: "Identitas kurir tidak valid atau tidak terverifikasi.",
    };
  }

  const task = deriveSingleTaskFromOrder(order);
  const targetType = taskType || task.keteranganTugas;

  // Strictly match by canonical ID (employee ID or user ID), never by display name alone (DEFECT-P2-02, Phase 3.1)
  const matchesId = (id?: string): boolean => {
    if (!id || id === "Belum Ditugaskan" || id === "-" || id === "EMP-MSG") return false;
    const clean = id.trim();
    return Boolean((empId && clean === empId) || (uId && clean === uId));
  };

  let isAssignedToUser = false;
  let isPoolTask = false;

  if (targetType === "Jemput Dokumen") {
    const acc = order.taskAcceptance?.["Jemput Dokumen"];
    isAssignedToUser =
      matchesId(order.assignedMessengerId) ||
      Boolean(acc?.isLocked && matchesId(acc.courierId));
    isPoolTask = Boolean(
      !order.assignedMessengerId ||
      order.assignedMessengerId === "Belum Ditugaskan" ||
      !acc?.isLocked
    );
  } else if (targetType === "Pengantaran Dokumen") {
    const acc = order.taskAcceptance?.["Pengantaran Dokumen"];
    isAssignedToUser =
      matchesId((order as any).deliveryMessengerId) ||
      Boolean(acc?.isLocked && matchesId(acc.courierId));
    isPoolTask = Boolean(
      !(order as any).deliveryMessengerId ||
      (order as any).deliveryMessengerId === "Belum Ditugaskan" ||
      !acc?.isLocked
    );
  } else if (targetType === "Proses Samsat") {
    const acc = order.taskAcceptance?.["Proses Samsat"];
    isAssignedToUser =
      matchesId(order.samsatMessengerId) ||
      Boolean(acc?.isLocked && matchesId(acc.courierId));
    isPoolTask = Boolean(
      !order.samsatMessengerId ||
      order.samsatMessengerId === "Belum Ditugaskan" ||
      !acc?.isLocked
    );
  } else if (targetType === "Jemput Hasil Samsat") {
    const acc = order.taskAcceptance?.["Jemput Hasil Samsat"];
    isAssignedToUser =
      matchesId(order.samsatPickupMessengerId) ||
      Boolean(acc?.isLocked && matchesId(acc.courierId));
    isPoolTask = Boolean(
      !order.samsatPickupMessengerId ||
      order.samsatPickupMessengerId === "Belum Ditugaskan" ||
      !acc?.isLocked
    );
  } else {
    isAssignedToUser = matchesId(task.assignedMessengerId);
    isPoolTask = isTaskAvailableUnassigned(task);
  }

  if (isAssignedToUser) {
    return { allowed: true };
  }

  // Scope D: If unassigned, task is in the pool and is READ-ONLY to messengers!
  if (isPoolTask) {
    return {
      allowed: false,
      error: `Tugas ${targetType} pada order ${order.orderNo} masih berada di Daftar Tugas (Pool) dan belum diambil. Ambil tugas terlebih dahulu sebelum melakukan pembaruan.`,
    };
  }

  return {
    allowed: false,
    error: `Akses ditolak: Tugas ${targetType} pada order ${order.orderNo} bukan penugasan aktif Anda.`,
  };
}

// ==========================================
// Phase 2B: Authoritative Task Action Results & Helpers
// ==========================================

export type TaskActionResult = Promise<{ success: boolean; error?: string }> & {
  success: boolean;
  error?: string;
};

function createActionResult(
  promise: Promise<{ success: boolean; error?: string }>,
  immediate: { success: boolean; error?: string } = { success: true }
): TaskActionResult {
  return Object.assign(promise, immediate);
}

function getAuthHeader(): Record<string, string> {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const token =
        window.localStorage.getItem("auth_token") ||
        window.localStorage.getItem("sun89_auth_token");
      if (token) {
        return { Authorization: `Bearer ${token}` };
      }
    }
    if (typeof process !== "undefined" && process.env?.AUTH_TOKEN) {
      return { Authorization: `Bearer ${process.env.AUTH_TOKEN}` };
    }
  } catch {}
  return {};
}

function applyServerSnapshot(orderNo: string, backendOrder: OperationalOrder): void {
  const provider: any = (orderStore as any).repository?.getProvider?.();
  if (provider && typeof provider.applyServerOrderSnapshot === "function") {
    provider.applyServerOrderSnapshot(orderNo, backendOrder);
  } else {
    orderStore.updateOrder(orderNo, backendOrder);
  }
}

/**
 * Start task (Action: Mulai Tugas)
 * Transitions status to IN_PROGRESS, assigns to messenger if unassigned, and records startedAt timestamp
 */
/**
 * Start Pickup Task Action (Scope A)
 */
export function startPickupTaskAction(
  orderNo: string,
  user: UserContext
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  if ((order as any).isCancelled || order.currentStageName === "Dibatalkan" || (order as any).status === "Dibatalkan") {
    const err = `Order ${orderNo} sudah dibatalkan.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }
  if (order.currentStep !== 2 && order.currentStageName !== "Penjadwalan") {
    const err = `Penjemputan berkas hanya dapat dimulai pada tahap Penjadwalan (Step 2), saat ini berada di Step ${order.currentStep}.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user, "Jemput Dokumen");
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  if (order.pickupCompleted || order.messengerTaskStatus === "Dokumen Sudah Tersedia" || order.messengerTaskStatus === "Selesai") {
    const err = `Penjemputan berkas untuk order ${orderNo} sudah selesai.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  // Idempotency: Already started
  if (order.messengerTaskStatus === "Sedang Dijemput" || order.messengerTaskStatus === "Dalam Proses") {
    return createActionResult(Promise.resolve({ success: true }), { success: true });
  }

  const applyLocal = (): { success: boolean; error?: string } => {
    const nowIso = new Date().toISOString();
    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-pickup-start-${Date.now()}`,
      timestamp: nowIso,
      title: "Mulai Penjemputan Dokumen",
      note: `Kurir ${user.userName} memulai proses penjemputan berkas fisik dari klien.`,
      author: user.userName,
      type: "STATUS_CHANGE",
    };

    const existingTimeline = order.messengerTimeline || [];
    const success = orderStore.updateOrder(orderNo, {
      startedAt: order.startedAt || nowIso,
      messengerTaskStatus: "Sedang Dijemput",
      messengerTimeline: [timelineEvent, ...existingTimeline],
    });

    return { success, error: success ? undefined : "Gagal memulai penjemputan berkas" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const promise = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/pickup/start`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders },
          }
        );
        if (!res.ok) {
          const errorMsg = await parseApiErrorResponse(res, `Gagal memulai penjemputan berkas (${res.status})`);
          return { success: false, error: errorMsg };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
      } catch (err: any) {
        return { success: false, error: err?.message || "Gagal menghubungi server untuk memulai penjemputan" };
      }
      return applyLocal();
    })();
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Complete Pickup Task Action (Scope B)
 * Synchronized with backend orderService.completePickupTask contract:
 * Expects { checklist, photoUrl }. Strict zero free-text notes for courier.
 */
export function completePickupTaskAction(
  orderNo: string,
  payload: {
    pickupChecklist?: Record<string, boolean>;
    photoProofUrl?: string;
    notes?: string;
  },
  user: UserContext
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  if ((order as any).isCancelled || order.currentStageName === "Dibatalkan" || (order as any).status === "Dibatalkan") {
    const err = `Order ${orderNo} sudah dibatalkan.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }
  if (order.currentStep !== 2 && order.currentStageName !== "Penjadwalan") {
    const err = `Penjemputan berkas hanya dapat diselesaikan pada tahap Penjadwalan (Step 2), saat ini berada di Step ${order.currentStep}.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user, "Jemput Dokumen");
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  const isStarted =
    order.messengerTaskStatus === "Sedang Dijemput" ||
    order.messengerTaskStatus === "Dalam Proses" ||
    (order as any).status === "Dalam Proses" ||
    Boolean(order.startedAt);
  if (!isStarted && user.role !== "admin" && user.role !== "administrator") {
    const err = "Penjemputan berkas belum dimulai. Tekan 'Mulai Tugas' terlebih dahulu.";
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  if (order.pickupCompleted && order.messengerTaskStatus === "Dokumen Sudah Tersedia") {
    return createActionResult(Promise.resolve({ success: true }), { success: true });
  }

  const checklist = payload.pickupChecklist || order.pickupChecklist;
  if (checklist && order.clientDocuments && Object.keys(order.clientDocuments).length > 0) {
    for (const [docKey, doc] of Object.entries(order.clientDocuments)) {
      const isDocMandatory = typeof doc === "object" && doc !== null
        ? doc.isOptional !== true
        : ["stnk", "stnkAsli", "bpkb", "bpkbAsli", "ktp", "ktpAsli"].includes(docKey);
      if (isDocMandatory && !checklist[docKey]) {
        const docName = (typeof doc === "object" && doc !== null && (doc as any).name) || docKey;
        const err = `Dokumen wajib '${docName}' belum dicentang.`;
        return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
      }
    }
  }

  const isMessengerUser = user.role === "kurir" || user.role === "messenger" || user.role === "courier";
  const isAdminTakeover = user.role === "admin" || user.role === "administrator";
  const cleanAdminNotes = !isMessengerUser ? (payload.notes?.trim() || undefined) : undefined;

  const applyLocal = (): { success: boolean; error?: string } => {
    const nowIso = new Date().toISOString();
    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-pickup-comp-${Date.now()}`,
      timestamp: nowIso,
      title: isAdminTakeover ? "Penjemputan Dokumen Diselesaikan (Ambil Alih)" : "Penjemputan Dokumen Selesai",
      note: isAdminTakeover
        ? `Tugas penjemputan diambil alih & diselesaikan oleh ${user.userName}.${cleanAdminNotes ? ` Catatan: ${cleanAdminNotes}` : ""}`
        : `Dokumen fisik berhasil diambil oleh kurir ${user.userName}. Berkas siap diverifikasi kantor.`,
      author: user.userName,
      type: "STATUS_CHANGE",
    };

    const existingTimeline = order.messengerTimeline || [];
    const pickupUpdates: Partial<OperationalOrder> = {
      pickupCompleted: true,
      pickupCompletedAt: nowIso,
      completedAt: nowIso,
      messengerTaskStatus: "Dokumen Sudah Tersedia",
      pickupChecklist: checklist || order.pickupChecklist,
      pickupProof: {
        photoProofUrl: payload.photoProofUrl || order.pickupProof?.photoProofUrl,
        pickupChecklist: checklist || order.pickupChecklist,
        notes: cleanAdminNotes || order.pickupProof?.notes,
        completedAt: nowIso,
      },
      messengerTimeline: [timelineEvent, ...existingTimeline],
    };
    if (isAdminTakeover) {
      pickupUpdates.messenger = user.userName;
      pickupUpdates.assignedMessengerName = user.userName;
      pickupUpdates.assignedMessengerId = user.employeeId || user.userId || order.assignedMessengerId;
      if (cleanAdminNotes) pickupUpdates.messengerTaskNotes = cleanAdminNotes;
    }
    const success = orderStore.updateOrder(orderNo, pickupUpdates);

    return { success, error: success ? undefined : "Gagal menyelesaikan penjemputan berkas" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const promise = (async () => {
      try {
        const backendPayload: Record<string, any> = {};
        if (checklist) backendPayload.checklist = checklist;
        const photoUrl = payload.photoProofUrl || order.pickupProof?.photoProofUrl;
        if (photoUrl) backendPayload.photoUrl = photoUrl;
        if (cleanAdminNotes) backendPayload.notes = cleanAdminNotes;
        // BD-WF-01 Zero Free-Text Notes: courier never sends notes or note

        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/pickup/complete`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...authHeaders,
            },
            body: JSON.stringify(backendPayload),
          }
        );

        if (!res.ok) {
          const errorMsg = await parseApiErrorResponse(res, `Gagal menyelesaikan penjemputan berkas (${res.status})`);
          return { success: false, error: errorMsg };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
      } catch (err: any) {
        return { success: false, error: err?.message || "Gagal menghubungi server untuk menyelesaikan penjemputan" };
      }
      return applyLocal();
    })();
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Release Pickup Task to Pool (Scope C)
 */
export function releasePickupTaskAction(
  orderNo: string,
  user: UserContext,
  notes?: string
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user, "Jemput Dokumen");
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  const applyLocal = (): { success: boolean; error?: string } => {
    const nowIso = new Date().toISOString();
    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-rel-pickup-${Date.now()}`,
      timestamp: nowIso,
      title: "Tugas Penjemputan Diserahkan ke Tim",
      note: notes || `Kurir ${user.userName} menyimpan progres dan mengembalikan tugas penjemputan ke pool untuk dilanjutkan rekan kurir.`,
      author: user.userName,
      type: "STATUS_CHANGE",
    };

    const updatedAcceptance = {
      ...(order.taskAcceptance || {}),
      ["Jemput Dokumen"]: {
        status: "PENDING" as const,
        isLocked: false,
      },
    };

    const success = orderStore.updateOrder(orderNo, {
      messenger: "Belum Ditugaskan",
      assignedMessengerName: "Belum Ditugaskan",
      assignedMessengerId: undefined,
      taskAcceptance: updatedAcceptance,
      messengerTimeline: [timelineEvent, ...(order.messengerTimeline || [])],
    });

    return { success, error: success ? undefined : "Gagal melepaskan tugas penjemputan" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const promise = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/pickup/release`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...authHeaders,
            },
            body: JSON.stringify({ notes }),
          }
        );
        if (!res.ok) {
          const errorMsg = await parseApiErrorResponse(res, `Gagal melepaskan tugas penjemputan (${res.status})`);
          return { success: false, error: errorMsg };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
      } catch (err: any) {
        return { success: false, error: err?.message || "Gagal menghubungi server untuk melepaskan tugas penjemputan" };
      }
      return applyLocal();
    })();
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Start Delivery Task Action (Scope A)
 */
export function startDeliveryTaskAction(
  orderNo: string,
  user: UserContext
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  if ((order as any).isCancelled || order.currentStageName === "Dibatalkan" || (order as any).status === "Dibatalkan") {
    const err = `Order ${orderNo} sudah dibatalkan.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }
  if (order.currentStep !== 7 && order.currentStageName !== "Pengantaran") {
    const err = `Pengantaran berkas hanya dapat dimulai pada tahap Pengantaran (Step 7), saat ini berada di Step ${order.currentStep}.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user, "Pengantaran Dokumen");
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  if (order.deliveryStatus === "Dokumen Diserahkan" || order.isReceived) {
    const err = `Pengantaran berkas untuk order ${orderNo} sudah selesai.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  // Idempotency: Already started
  if (order.deliveryStatus === "Sedang Diantar") {
    return createActionResult(Promise.resolve({ success: true }), { success: true });
  }

  const applyLocal = (): { success: boolean; error?: string } => {
    const nowIso = new Date().toISOString();
    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-deliv-start-${Date.now()}`,
      timestamp: nowIso,
      title: "Mulai Pengantaran Dokumen",
      note: `Kurir ${user.userName} memulai proses pengantaran dokumen ke klien.`,
      author: user.userName,
      type: "STATUS_CHANGE",
    };

    const existingTimeline = order.messengerTimeline || [];
    const success = orderStore.updateOrder(orderNo, {
      deliveryStartedAt: (order as any).deliveryStartedAt || nowIso,
      deliveryStatus: "Sedang Diantar",
      messengerTaskStatus: "Dalam Proses",
      messengerTimeline: [timelineEvent, ...existingTimeline],
    });

    return { success, error: success ? undefined : "Gagal memulai pengantaran dokumen" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const promise = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/delivery/start`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders },
          }
        );
        if (!res.ok) {
          const errorMsg = await parseApiErrorResponse(res, `Gagal memulai pengantaran dokumen (${res.status})`);
          return { success: false, error: errorMsg };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
      } catch (err: any) {
        return { success: false, error: err?.message || "Gagal menghubungi server untuk memulai pengantaran" };
      }
      return applyLocal();
    })();
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Complete Delivery Task Action (Scope B — Simplified Delivery Completion)
 * Synchronized with backend orderService.completeDeliveryTask contract:
 * Recipient/photo proof fields are optional; strict zero free-text notes for courier.
 */
export function completeDeliveryTaskAction(
  orderNo: string,
  payload: {
    recipientName?: string;
    relationship?: string;
    photoProofUrl?: string;
    fileName?: string;
    fileType?: "image" | "pdf";
    fileSize?: number;
    notes?: string;
  } = {},
  user: UserContext
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  if ((order as any).isCancelled || order.currentStageName === "Dibatalkan" || (order as any).status === "Dibatalkan") {
    const err = `Order ${orderNo} sudah dibatalkan.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }
  if (order.currentStep !== 7 && order.currentStageName !== "Pengantaran") {
    const err = `Pengantaran berkas hanya dapat diselesaikan pada tahap Pengantaran (Step 7), saat ini berada di Step ${order.currentStep}.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user, "Pengantaran Dokumen");
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  const isStarted =
    order.deliveryStatus === "Sedang Diantar" ||
    order.messengerTaskStatus === "Dalam Proses" ||
    (order as any).status === "Dalam Proses" ||
    Boolean((order as any).deliveryStartedAt);
  if (!isStarted && user.role !== "admin" && user.role !== "administrator") {
    const err = "Pengantaran berkas belum dimulai. Tekan 'Mulai Tugas' terlebih dahulu.";
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  if (order.deliveryStatus === "Dokumen Diserahkan" && order.isReceived) {
    return createActionResult(Promise.resolve({ success: true }), { success: true });
  }

  const explicitRecipient = payload?.recipientName?.trim() || "";
  const cleanRecipient = explicitRecipient || (order as any).receiverName || order.customer || "Pelanggan";
  const cleanRelationship = payload?.relationship?.trim() || "Pemilik Langsung";
  const isMessenger = user.role === "kurir" || user.role === "messenger" || user.role === "courier";

  const applyLocal = (): { success: boolean; error?: string } => {
    const nowIso = new Date().toISOString();
    const dateStr = nowIso.split("T")[0];

    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-deliv-comp-${Date.now()}`,
      timestamp: nowIso,
      title: "Serah Terima Dokumen Selesai",
      note: explicitRecipient
        ? `Dokumen diserahkan kepada ${cleanRecipient} (${cleanRelationship}).`
        : `Pengantaran dokumen selesai oleh ${user.userName}.`,
      author: user.userName,
      type: "DELIVERY",
    };

    const existingTimeline = order.messengerTimeline || [];
    const isAdminTakeover = user.role === "admin" || user.role === "administrator";
    const hasExplicitProofMeta = Boolean(explicitRecipient || payload?.photoProofUrl || order.deliveryHandover);
    const deliveryUpdates: Partial<OperationalOrder> = {
      deliveryStatus: "Dokumen Diserahkan",
      isReceived: true,
      receiverName: cleanRecipient,
      tanggalDiterima: dateStr,
      completedAt: nowIso,
      messengerTaskStatus: "Selesai",
      ...(hasExplicitProofMeta
        ? {
            deliveryHandover: {
              ...(order.deliveryHandover || {}),
              recipientName: cleanRecipient,
              relationship: order.deliveryHandover?.relationship || cleanRelationship,
              ...(payload?.photoProofUrl ? { photoProofUrl: payload.photoProofUrl } : {}),
              ...(payload?.fileName ? { fileName: payload.fileName } : {}),
              ...(payload?.fileType ? { fileType: payload.fileType } : {}),
              ...(payload?.fileSize ? { fileSize: payload.fileSize } : {}),
              ...(isMessenger ? {} : payload?.notes ? { notes: payload.notes } : {}),
              completedAt: order.deliveryHandover?.completedAt || nowIso,
            },
          }
        : {}),
      messengerTimeline: [timelineEvent, ...existingTimeline],
    };
    if (isAdminTakeover) {
      deliveryUpdates.messengerPengantar = user.userName;
      (deliveryUpdates as any).deliveryMessengerId = user.employeeId || user.userId || (order as any).deliveryMessengerId;
    }
    const success = orderStore.updateOrder(orderNo, deliveryUpdates);

    return { success, error: success ? undefined : "Gagal menyelesaikan serah terima dokumen" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const promise = (async () => {
      try {
        const backendPayload: Record<string, any> = {};
        if (explicitRecipient) backendPayload.receiverName = explicitRecipient;
        if (payload?.relationship?.trim()) backendPayload.relationship = cleanRelationship;
        if (payload?.photoProofUrl) backendPayload.photoUrl = payload.photoProofUrl;
        // BD-WF-01 Zero Free-Text Notes: courier must never send notes or note
        if (!isMessenger && payload?.notes?.trim()) {
          backendPayload.notes = payload.notes.trim();
        }

        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/delivery/complete`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...authHeaders,
            },
            body: JSON.stringify(backendPayload),
          }
        );

        if (!res.ok) {
          const errorMsg = await parseApiErrorResponse(res, `Gagal menyelesaikan serah terima dokumen (${res.status})`);
          return { success: false, error: errorMsg };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
      } catch (err: any) {
        return { success: false, error: err?.message || "Gagal menghubungi server untuk menyelesaikan pengantaran" };
      }
      return applyLocal();
    })();
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Release Delivery Task to Pool (Scope C)
 */
export function releaseDeliveryTaskAction(
  orderNo: string,
  user: UserContext,
  notes?: string
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user, "Pengantaran Dokumen");
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  const applyLocal = (): { success: boolean; error?: string } => {
    const nowIso = new Date().toISOString();
    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-rel-deliv-${Date.now()}`,
      timestamp: nowIso,
      title: "Tugas Pengantaran Diserahkan ke Tim",
      note: notes || `Kurir ${user.userName} menyimpan progres dan mengembalikan tugas pengantaran ke pool untuk dilanjutkan rekan kurir.`,
      author: user.userName,
      type: "STATUS_CHANGE",
    };

    const updatedAcceptance = {
      ...(order.taskAcceptance || {}),
      ["Pengantaran Dokumen"]: {
        status: "PENDING" as const,
        isLocked: false,
      },
    };

    const success = orderStore.updateOrder(orderNo, {
      messengerPengantar: "Belum Ditugaskan",
      deliveryMessengerId: undefined,
      taskAcceptance: updatedAcceptance,
      messengerTimeline: [timelineEvent, ...(order.messengerTimeline || [])],
    } as any);

    return { success, error: success ? undefined : "Gagal melepaskan tugas pengantaran" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const promise = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/delivery/release`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...authHeaders,
            },
            body: JSON.stringify({ notes }),
          }
        );
        if (!res.ok) {
          const errorMsg = await parseApiErrorResponse(res, `Gagal melepaskan tugas pengantaran (${res.status})`);
          return { success: false, error: errorMsg };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
      } catch (err: any) {
        return { success: false, error: err?.message || "Gagal menghubungi server untuk melepaskan tugas pengantaran" };
      }
      return applyLocal();
    })();
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Start task (Action: Mulai Tugas)
 * Cleanly routes to the workflow-specific start action.
 */
export function startMessengerTask(orderNo: string, user: UserContext): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = { success: false, error: `Order ${orderNo} tidak ditemukan` };
    return createActionResult(Promise.resolve(err), err);
  }

  const task = deriveSingleTaskFromOrder(order);
  if (task.keteranganTugas === "Jemput Dokumen") {
    return startPickupTaskAction(orderNo, user);
  } else if (task.keteranganTugas === "Proses Samsat") {
    return startSamsatProcessAction(orderNo, user);
  } else if (task.keteranganTugas === "Pengantaran Dokumen") {
    return startDeliveryTaskAction(orderNo, user);
  } else if (task.keteranganTugas === "Jemput Hasil Samsat") {
    return startSamsatResultPickup(orderNo, user);
  }

  const err = { success: false, error: `Jenis tugas ${task.keteranganTugas} tidak mendukung aksi mulai tugas` };
  return createActionResult(Promise.resolve(err), err);
}

/**
 * Messenger accepts a new task (Terima Tugas)
 * Locks the task to this messenger and transitions from Tugas Baru to Tugas Aktif
 */
export async function acceptMessengerTaskAction(
  orderNo: string,
  taskType: string,
  user: UserContext
): Promise<{ success: boolean; error?: string }> {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) return { success: false, error: `Order ${orderNo} tidak ditemukan` };

  const nowIso = new Date().toISOString();
  const rawEmpId = typeof user.employeeId === "string" ? user.employeeId.trim() : "";
  const rawUserId = typeof user.userId === "string" ? user.userId.trim() : "";
  const resolvedEmpId = rawEmpId || rawUserId;
  if (!resolvedEmpId || resolvedEmpId === "EMP-MSG" || resolvedEmpId === "Belum Ditugaskan" || resolvedEmpId === "-") {
    return { success: false, error: "Identitas kurir tidak valid atau tidak terverifikasi." };
  }

  // Double-accept race condition protection
  const existingAcceptance = (order.taskAcceptance || {})[taskType];
  if (
    existingAcceptance?.isLocked &&
    existingAcceptance.courierId &&
    existingAcceptance.courierId !== resolvedEmpId
  ) {
    return {
      success: false,
      error: `Tugas ini sudah diterima dan terkunci oleh kurir lain (${existingAcceptance.courierName || existingAcceptance.courierId}).`,
    };
  }

  // Backend API call
  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    try {
      const res = await fetchWithTimeout(
        `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/tasks/${encodeURIComponent(taskType)}/accept`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
        }
      );
      if (!res.ok) {
        const errorMsg = (await parseApiErrorResponse(res, `Gagal menerima tugas (${res.status})`)).message;
        return { success: false, error: errorMsg };
      }
      const data = await res.json().catch(() => ({}));
      if (data?.data && typeof data.data === "object") {
        applyServerSnapshot(orderNo, data.data);
        return { success: true };
      }
    } catch (err: any) {
      return { success: false, error: err?.message || "Gagal menghubungi server untuk menerima tugas" };
    }
  }

  // Update orderStore
  const updatedAcceptance = {
    ...(order.taskAcceptance || {}),
    [taskType]: {
      status: "ACCEPTED" as const,
      acceptedAt: nowIso,
      courierId: resolvedEmpId,
      courierName: user.userName,
      isLocked: true,
    },
  };

  const timelineEvent: MessengerTimelineEvent = {
    id: `tl-acc-${Date.now()}`,
    timestamp: nowIso,
    title: `Tugas ${taskType} Diterima`,
    note: `Tugas diterima oleh ${user.userName} (Penugasan Terkunci).`,
    author: user.userName,
    type: "STATUS_CHANGE",
  };
  const existingTimeline = order.messengerTimeline || [];

  const orderUpdates: Partial<OperationalOrder> = {
    taskAcceptance: updatedAcceptance,
    messengerTimeline: [timelineEvent, ...existingTimeline],
  };

  if (taskType === "Jemput Dokumen") {
    orderUpdates.messenger = user.userName;
    orderUpdates.assignedMessengerName = user.userName;
    orderUpdates.assignedMessengerId = resolvedEmpId;
    orderUpdates.isScheduled = true;
    if (!order.tanggalJemput) orderUpdates.tanggalJemput = nowIso.split("T")[0];
  } else if (taskType === "Proses Samsat") {
    orderUpdates.samsatMessenger = user.userName;
    orderUpdates.samsatMessengerNama = user.userName;
    orderUpdates.samsatMessengerId = resolvedEmpId;
    orderUpdates.isSamsatScheduled = true;
    if (!order.tanggalProsesSamsat) orderUpdates.tanggalProsesSamsat = nowIso.split("T")[0];
  } else if (taskType === "Jemput Hasil Samsat") {
    orderUpdates.samsatPickupMessenger = user.userName;
    orderUpdates.samsatPickupMessengerNama = user.userName;
    orderUpdates.samsatPickupMessengerId = resolvedEmpId;
    // Finding WF-07 Alignment: Canonical backend status is "Sedang Jemput Dokumen Samsat"
    orderUpdates.samsatPickupStatus = "Sedang Jemput Dokumen Samsat";
  } else if (taskType === "Pengantaran Dokumen") {
    orderUpdates.messengerPengantar = user.userName;
    (orderUpdates as any).deliveryMessengerId = resolvedEmpId;
    orderUpdates.isDeliveryScheduled = true;
    if (!order.tanggalPengantaran) orderUpdates.tanggalPengantaran = nowIso.split("T")[0];
  }

  const success = orderStore.updateOrder(orderNo, orderUpdates);

  return { success, error: success ? undefined : "Gagal mengupdate status tugas di store" };
}

/**
 * Messenger declines a task (Tolak Tugas)
 * BD-WF-01: Zero Free-Text Notes policy. Courier can decline without notes/reason.
 * Resets task to unassigned so admin can reassign
 */
export async function declineMessengerTaskAction(
  orderNo: string,
  taskType: string,
  reason: string | undefined,
  user: UserContext
): Promise<{ success: boolean; error?: string }> {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) return { success: false, error: `Order ${orderNo} tidak ditemukan` };

  const isMessenger = user.role === "kurir" || user.role === "messenger" || user.role === "courier";
  const cleanReason = (reason || "").trim();

  // For non-messenger (e.g. admin), reason is mandatory if provided
  // For courier, BD-WF-01 strictly maintains Zero Free-Text Notes: no reason required and none sent to backend
  if (!isMessenger && !cleanReason) {
    return { success: false, error: "Alasan penolakan tugas wajib diisi." };
  }

  const nowIso = new Date().toISOString();
  const rawEmpId = typeof user.employeeId === "string" ? user.employeeId.trim() : "";
  const rawUserId = typeof user.userId === "string" ? user.userId.trim() : "";
  const resolvedEmpId = rawEmpId || rawUserId;
  if (!resolvedEmpId || resolvedEmpId === "EMP-MSG" || resolvedEmpId === "Belum Ditugaskan" || resolvedEmpId === "-") {
    return { success: false, error: "Identitas kurir tidak valid atau tidak terverifikasi." };
  }

  // Backend API call: courier sends {} (omitting reason/notes to avoid MESSENGER_NOTES_NOT_ALLOWED)
  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    try {
      const backendBody = isMessenger ? {} : (cleanReason ? { reason: cleanReason } : {});
      const res = await fetchWithTimeout(
        `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/tasks/${encodeURIComponent(taskType)}/decline`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify(backendBody),
        }
      );
      if (!res.ok) {
        const errorMsg = (await parseApiErrorResponse(res, `Gagal menolak tugas (${res.status})`)).message;
        return { success: false, error: errorMsg };
      }
      const data = await res.json().catch(() => ({}));
      if (data?.data && typeof data.data === "object") {
        applyServerSnapshot(orderNo, data.data);
        return { success: true };
      }
    } catch (err: any) {
      return { success: false, error: err?.message || "Gagal menghubungi server untuk menolak tugas" };
    }
  }

  const declineNote = isMessenger ? "Ditolak oleh kurir" : (cleanReason || "Ditolak oleh admin");
  const updatedAcceptance = {
    ...(order.taskAcceptance || {}),
    [taskType]: {
      status: "DECLINED" as const,
      declinedAt: nowIso,
      declineReason: declineNote,
      courierId: resolvedEmpId,
      courierName: user.userName,
      isLocked: false,
    },
  };

  const timelineNote = isMessenger
    ? `Tugas ditolak oleh ${user.userName}.`
    : `Tugas ditolak oleh ${user.userName}.${cleanReason ? ` Alasan: ${cleanReason}` : ""}`;

  const timelineEvent: MessengerTimelineEvent = {
    id: `tl-dec-${Date.now()}`,
    timestamp: nowIso,
    title: `Tugas ${taskType} Ditolak`,
    note: timelineNote,
    author: user.userName,
    type: "STATUS_CHANGE",
  };
  const existingTimeline = order.messengerTimeline || [];

  const updates: Partial<OperationalOrder> = {
    taskAcceptance: updatedAcceptance,
    messengerTimeline: [timelineEvent, ...existingTimeline],
  };

  if (taskType === "Jemput Dokumen") {
    updates.messenger = "Belum Ditugaskan";
    updates.assignedMessengerName = "Belum Ditugaskan";
    updates.assignedMessengerId = undefined;
    updates.messengerTaskStatus = "Belum Diambil";
  } else if (taskType === "Proses Samsat") {
    updates.samsatMessenger = "Belum Ditugaskan";
    updates.samsatMessengerNama = "Belum Ditugaskan";
    updates.samsatMessengerId = undefined;
    updates.messengerTaskStatus = "Belum Diambil";
  } else if (taskType === "Jemput Hasil Samsat") {
    updates.samsatPickupMessenger = undefined;
    updates.samsatPickupMessengerNama = undefined;
    updates.samsatPickupMessengerId = undefined;
    updates.samsatPickupStatus = "Belum Dijadwal";
  } else if (taskType === "Pengantaran Dokumen") {
    updates.messengerPengantar = "Belum Ditugaskan";
    (updates as any).deliveryMessengerId = undefined;
    updates.deliveryStatus = "Belum Ditugaskan";
    updates.messengerTaskStatus = "Belum Diambil";
  }

  const success = orderStore.updateOrder(orderNo, updates);
  return { success, error: success ? undefined : "Gagal memperbarui status tugas di store" };
}

/**
 * Admin Reassigns Task (Alihkan Tugas Resmi dengan Catatan & Audit Log)
 * Moves task to new courier's Tugas Baru
 */
export async function reassignMessengerTaskAction(
  orderNo: string,
  taskType: string,
  newCourierName: string,
  newCourierId: string,
  reason: string | undefined,
  adminUser: UserContext
): Promise<{ success: boolean; error?: string }> {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) return { success: false, error: `Order ${orderNo} tidak ditemukan` };

  const cleanReason = (reason || "").trim();
  if (!newCourierName || !newCourierName.trim()) {
    return { success: false, error: "Nama kurir pengganti wajib dipilih." };
  }
  if (!newCourierId || !newCourierId.trim() || newCourierId.trim().toUpperCase() === "EMP-MSG" || newCourierId === "Belum Ditugaskan" || newCourierId === "-") {
    return { success: false, error: "ID kurir pengganti tidak valid atau belum terdaftar." };
  }
  const expectedId = resolveMessengerEmployeeId(newCourierName);
  if (expectedId && expectedId.toLowerCase() !== newCourierId.trim().toLowerCase()) {
    return { success: false, error: `Employee ID '${newCourierId}' tidak cocok dengan kurir yang dipilih '${newCourierName}'.` };
  }

  const nowIso = new Date().toISOString();
  const currentAcceptance = (order.taskAcceptance || {})[taskType];
  const oldCourier = currentAcceptance?.courierName || order.messenger || "Kurir Sebelumnya";

  // Backend API call (Authoritative in authenticated API mode — NEVER mask failure with local fallback)
  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    try {
      const res = await fetchWithTimeout(
        `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/tasks/${encodeURIComponent(taskType)}/reassign`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({
            newCourierName: newCourierName.trim(),
            newCourierId: newCourierId.trim(),
            reason: cleanReason,
          }),
        }
      );
      if (!res.ok) {
        const parsedErr = await parseApiErrorResponse(res, `Gagal mengalihkan tugas (${res.status})`);
        return { success: false, error: parsedErr?.message || `Gagal mengalihkan tugas (${res.status})` };
      }
      const data = await res.json().catch(() => ({}));
      if (data?.data && typeof data.data === "object") {
        applyServerSnapshot(orderNo, data.data);
      }
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || "Gagal menghubungi server untuk pengalihan tugas.",
      };
    }
  }

  const updatedAcceptance = {
    ...(order.taskAcceptance || {}),
    [taskType]: {
      status: "PENDING" as const,
      courierId: newCourierId,
      courierName: newCourierName.trim(),
      isLocked: false,
      reassignedFrom: oldCourier,
      reassignReason: cleanReason,
      reassignedAt: nowIso,
    },
  };

  const timelineEvent: MessengerTimelineEvent = {
    id: `tl-reassign-${Date.now()}`,
    timestamp: nowIso,
    title: `Tugas ${taskType} Dialihkan`,
    note: cleanReason
      ? `Tugas dialihkan dari ${oldCourier} ke ${newCourierName.trim()} oleh ${adminUser.userName}. Alasan: ${cleanReason}`
      : `Tugas dialihkan dari ${oldCourier} ke ${newCourierName.trim()} oleh ${adminUser.userName}.`,
    author: adminUser.userName,
    type: "ASSIGNMENT",
  };
  const existingTimeline = order.messengerTimeline || [];

  const updates: Partial<OperationalOrder> = {
    taskAcceptance: updatedAcceptance,
    messengerTimeline: [timelineEvent, ...existingTimeline],
  };

  if (taskType === "Jemput Dokumen") {
    updates.messenger = newCourierName.trim();
    updates.assignedMessengerName = newCourierName.trim();
    updates.assignedMessengerId = newCourierId;
    if (order.messengerTaskStatus === "Sedang Dijemput" || order.messengerTaskStatus === "Dalam Proses") {
      updates.messengerTaskStatus = "Terjadwal Jemput";
    }
  } else if (taskType === "Proses Samsat") {
    updates.samsatMessenger = newCourierName.trim();
    updates.samsatMessengerNama = newCourierName.trim();
    updates.samsatMessengerId = newCourierId;
  } else if (taskType === "Jemput Hasil Samsat") {
    updates.samsatPickupMessenger = newCourierName.trim();
    updates.samsatPickupMessengerNama = newCourierName.trim();
    updates.samsatPickupMessengerId = newCourierId;
    if (order.samsatPickupStatus === "Sedang Jemput Dokumen Samsat") {
      updates.samsatPickupStatus = "Terjadwal Jemput Samsat";
    }
  } else if (taskType === "Pengantaran Dokumen") {
    updates.messengerPengantar = newCourierName.trim();
    (updates as any).deliveryMessengerId = newCourierId;
    if (order.deliveryStatus === "Sedang Diantar") {
      updates.deliveryStatus = "Terjadwal Antar";
    }
    if (order.messengerTaskStatus === "Dalam Proses") {
      updates.messengerTaskStatus = "Terjadwal Antar";
    }
  }

  const success = orderStore.updateOrder(orderNo, updates);
  return { success, error: success ? undefined : "Gagal mengalihkan tugas di store" };
}

const inFlightSamsatSubprogress = new Map<string, Promise<{ success: boolean; error?: string }>>();
const inFlightSamsatStart = new Map<string, Promise<{ success: boolean; error?: string }>>();

export interface SamsatSubprogressOptions {
  subprogress: string;
  componentId?: string;
  componentUpdate?: {
    code?: string;
    name?: string;
    category?: string;
    masterPrice?: number;
    nominal?: number;
    actualOrderPrice?: number;
    isCustom?: boolean;
    status?: MessengerComponentProgress["status"];
    estimatedDurationMinutes?: number;
    isCustomDuration?: boolean;
    customDurationDays?: number;
    startedAt?: string;
    waitingReason?: string;
  };
}

/**
 * Messenger departs to Samsat (Menuju Samsat)
 * Routes through dedicated Samsat start endpoint in API mode so generic PUT never carries `samsatStatus`.
 */
export function startSamsatJourney(orderNo: string, user: UserContext): TaskActionResult {
  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    return startSamsatProcessAction(orderNo, user);
  }

  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }
  const authCheck = checkTaskOwnership(order, user);
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  const nowIso = new Date().toISOString();
  const timelineEvent: MessengerTimelineEvent = {
    id: `tl-${Date.now()}`,
    timestamp: nowIso,
    title: "Menuju Samsat",
    note: `Messenger ${user.userName} berangkat menuju kantor Samsat.`,
    author: user.userName,
    type: "STATUS_CHANGE",
  };
  const existingTimeline = order.messengerTimeline || [];

  const success = orderStore.updateOrder(orderNo, {
    samsatStatus: "Menuju Samsat",
    samsatJourneyStartedAt: nowIso,
    messengerTimeline: [timelineEvent, ...existingTimeline],
  });
  const syncResult = { success, error: success ? undefined : "Gagal memperbarui status ke Menuju Samsat" };
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Messenger arrives at Samsat (Tiba di Samsat / Mulai Proses Samsat)
 * Routes through dedicated Samsat start endpoint in API mode so generic PUT never carries `samsatStatus`.
 */
export function arriveAtSamsat(orderNo: string, user: UserContext): TaskActionResult {
  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    return startSamsatProcessAction(orderNo, user);
  }

  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }
  const authCheck = checkTaskOwnership(order, user);
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  const nowIso = new Date().toISOString();
  const timelineEvent: MessengerTimelineEvent = {
    id: `tl-${Date.now()}`,
    timestamp: nowIso,
    title: "Tiba di Samsat",
    note: `Messenger ${user.userName} telah tiba di Samsat dan memulai pengurusan berkas.`,
    author: user.userName,
    type: "STATUS_CHANGE",
  };
  const existingTimeline = order.messengerTimeline || [];

  const success = orderStore.updateOrder(orderNo, {
    samsatStatus: "Sedang Proses Samsat",
    samsatArrivedAt: nowIso,
    messengerTimeline: [timelineEvent, ...existingTimeline],
  });
  const syncResult = { success, error: success ? undefined : "Gagal memperbarui status ke Sedang Proses Samsat" };
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Dedicated Samsat Subprogress & Component Start Action (Final Patch).
 * Persists `samsatSubstatus`, `currentSamsatProcess`, and optional `componentUpdate` via
 * `POST /api/orders/:orderNo/samsat/subprogress` without sending protected `samsatStatus` via PUT.
 */
export function updateSamsatSubprogressAction(
  orderNo: string,
  options: SamsatSubprogressOptions,
  user: UserContext
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user, "Proses Samsat");
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  const isSamsatStarted =
    order.samsatStatus === "Sedang Proses Samsat" ||
    order.samsatStatus === "Menuju Samsat" ||
    order.samsatStatus === "Di Lokasi Samsat";
  if (!isSamsatStarted) {
    const err = "Proses Samsat belum dimulai. Tekan 'Mulai Proses Samsat' terlebih dahulu.";
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const cleanSubprogress = (options.subprogress || options.componentUpdate?.name || "").trim();
  if (!cleanSubprogress) {
    const err = "Nama subprogress atau komponen Samsat wajib diisi.";
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const applyLocal = (): { success: boolean; error?: string } => {
    if (options.componentId && options.componentUpdate) {
      const compRes = updateMessengerComponent(orderNo, options.componentId, options.componentUpdate, user);
      if (!compRes.success) {
        return compRes;
      }
    }

    const latestOrder = orderStore.getOrderByNo(orderNo) || order;
    const formattedSubstatus = cleanSubprogress.startsWith("Sedang ") ? cleanSubprogress : `Sedang ${cleanSubprogress}`;
    const nowIso = new Date().toISOString();
    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: nowIso,
      title: `Progres Samsat: ${formattedSubstatus}`,
      note: `Tahapan pengurusan diperbarui oleh ${user.userName}`,
      author: user.userName,
      type: "STATUS_CHANGE",
    };
    const existingTimeline = latestOrder.messengerTimeline || [];

    const success = orderStore.updateOrder(orderNo, {
      samsatSubstatus: formattedSubstatus,
      currentSamsatProcess: formattedSubstatus,
      messengerTimeline: [timelineEvent, ...existingTimeline],
    });
    return { success, error: success ? undefined : "Gagal memperbarui subprogress Samsat" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const dedupeKey = `${orderNo}::${options.componentId || cleanSubprogress}`;
    const existingInFlight = inFlightSamsatSubprogress.get(dedupeKey);
    if (existingInFlight) {
      return createActionResult(existingInFlight);
    }

    const promise = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/samsat/subprogress`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...authHeaders,
            },
            body: JSON.stringify({
              subprogress: cleanSubprogress,
              componentId: options.componentId,
              componentUpdate: options.componentUpdate,
            }),
          }
        );
        if (!res.ok) {
          const apiErr = await parseApiErrorResponse(
            res,
            `Gagal memperbarui subprogress Samsat (${res.status})`
          );
          return { success: false, error: apiErr.message };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
        return { success: false, error: "Respons server untuk subprogress Samsat tidak valid." };
      } catch (err: any) {
        return {
          success: false,
          error: err?.message || "Gagal menghubungi server untuk memperbarui subprogress Samsat",
        };
      } finally {
        inFlightSamsatSubprogress.delete(dedupeKey);
      }
    })();

    inFlightSamsatSubprogress.set(dedupeKey, promise);
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Messenger updates active subprogress (e.g. Sedang Cek Plat, Sedang Mutasi Masuk — Legalisir)
 */
export function updateSamsatSubprogress(
  orderNo: string,
  subprogress: string,
  user: UserContext
): TaskActionResult {
  return updateSamsatSubprogressAction(orderNo, { subprogress }, user);
}

/**
 * Start Samsat Result Pickup (Sedang Jemput Dokumen Samsat)
 */
export function startSamsatResultPickup(
  orderNo: string,
  user: UserContext
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = { success: false, error: `Order ${orderNo} tidak ditemukan` };
    return createActionResult(Promise.resolve(err), err);
  }
  const authCheck = checkTaskOwnership(order, user);
  if (!authCheck.allowed) {
    const err = { success: false, error: authCheck.error };
    return createActionResult(Promise.resolve(err), err);
  }

  const nowIso = new Date().toISOString();
  const timelineEvent: MessengerTimelineEvent = {
    id: `tl-${Date.now()}`,
    timestamp: nowIso,
    title: "Mulai Jemput Hasil Samsat",
    note: `Messenger ${user.userName} mulai menjemput dokumen hasil dari Samsat.`,
    author: user.userName,
    type: "STATUS_CHANGE",
  };
  const existingTimeline = order.messengerTimeline || [];

  const success = orderStore.updateOrder(orderNo, {
    samsatPickupStatus: "Sedang Jemput Dokumen Samsat",
    samsatPickupStartedAt: nowIso,
    messengerTimeline: [timelineEvent, ...existingTimeline],
  });

  const res = { success, error: success ? undefined : "Gagal memperbarui status penjemputan hasil Samsat" };
  return createActionResult(Promise.resolve(res), res);
}

/**
 * Complete Samsat Result Pickup (Dokumen Samsat Diterima di Kantor)
 */
export function completeSamsatResultPickup(
  orderNo: string,
  notes: string | { photoProofUrl?: string; notes?: string } | undefined,
  user: UserContext
): TaskActionResult {
  const evidence = typeof notes === "string" ? { notes } : notes;
  return completeSamsatPickupTaskAction(orderNo, user, evidence);
}

/**
 * PHASE 4: Report Kendala on Jemput Hasil Samsat
 * - Gated to assigned messenger or Admin
 * - Sets structured status to Terkendala
 * - Strictly NO free-text order.catatanKendala pollution
 */
export function reportSamsatPickupKendalaAction(
  orderNo: string,
  user: UserContext
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user, "Jemput Hasil Samsat");
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  if (order.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor") {
    const err = "Tugas penjemputan hasil Samsat sudah selesai diserahkan ke kantor.";
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  // Idempotency: Already Terkendala
  if (order.samsatPickupStatus === "Terkendala") {
    return createActionResult(Promise.resolve({ success: true }), { success: true });
  }

  const applyLocal = (): { success: boolean; error?: string } => {
    const nowIso = new Date().toISOString();
    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-kendala-pickup-${Date.now()}`,
      timestamp: nowIso,
      title: "Kendala Jemput Hasil Samsat",
      note: "Kurir melaporkan kendala pada penjemputan berkas hasil Samsat. Menunggu instruksi atau recovery dari Admin/Supervisor.",
      author: user.userName,
      type: "STATUS_CHANGE",
    };

    const pickupTaskAcc = (order.taskAcceptance || {})["Jemput Hasil Samsat"] || {};
    const currentCycle = (order as any).samsatCycle || 1;

    const success = orderStore.updateOrder(orderNo, {
      samsatPickupStatus: "Terkendala",
      taskAcceptance: {
        ...(order.taskAcceptance || {}),
        ["Jemput Hasil Samsat"]: {
          ...pickupTaskAcc,
          hasKendala: true,
          kendalaAt: nowIso,
          cycle: currentCycle,
        },
      },
      messengerTimeline: [timelineEvent, ...(order.messengerTimeline || [])],
    } as any);

    return { success, error: success ? undefined : "Gagal melaporkan kendala penjemputan hasil Samsat" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const promise = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/samsat-pickup/kendala`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...authHeaders,
            },
            // BD-WF-01: Courier sends {} (no free-text notes)
            body: JSON.stringify({}),
          }
        );
        if (!res.ok) {
          const errorMsg = await parseApiErrorResponse(res, `Gagal melaporkan kendala penjemputan hasil Samsat (${res.status})`);
          return { success: false, error: errorMsg };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
      } catch (err: any) {
        return { success: false, error: err?.message || "Gagal menghubungi server untuk melaporkan kendala" };
      }
      return applyLocal();
    })();
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * PHASE 4: Recover Kendala on Jemput Hasil Samsat
 * - Gated STRICTLY to Admin / SVP
 * - Single authoritative HTTP request to backend
 * - Prevents double request & timeline duplication
 */
export async function recoverSamsatPickupKendalaAction(
  orderNo: string,
  user: UserContext
): Promise<{
  success: boolean;
  error?: string;
  code?: string;
  statusCode?: number;
  errorObj?: ActionApiError;
}> {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const errObj = new ActionApiError(404, "NOT_FOUND", `Order ${orderNo} tidak ditemukan.`);
    return {
      success: false,
      error: errObj.message,
      code: errObj.code,
      statusCode: errObj.statusCode,
      errorObj: errObj,
    };
  }

  const role = (user.role || "").toLowerCase();
  const isAdmin = role === "administrator" || role === "admin";
  if (!isAdmin) {
    const errObj = new ActionApiError(
      403,
      "FORBIDDEN",
      "Hanya Admin atau Supervisor yang berwenang memulihkan status Kendala."
    );
    return {
      success: false,
      error: errObj.message,
      code: errObj.code,
      statusCode: errObj.statusCode,
      errorObj: errObj,
    };
  }

  // Idempotency: Already recovered
  if (order.samsatPickupStatus === "Sedang Jemput Dokumen Samsat") {
    return { success: true };
  }
  if (order.samsatPickupStatus !== "Terkendala") {
    const errObj = new ActionApiError(
      422,
      "BUSINESS_RULE_VIOLATION",
      `Order ${orderNo} tidak dalam status Terkendala.`
    );
    return {
      success: false,
      error: errObj.message,
      code: errObj.code,
      statusCode: errObj.statusCode,
      errorObj: errObj,
    };
  }

  const authHeaders = getAuthHeader();

  try {
    const res = await fetchWithTimeout(
      `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/samsat-pickup/recover`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
      },
      15000
    );
    if (!res.ok) {
      const apiErr = await parseApiErrorResponse(
        res,
        `Gagal memulihkan kendala order ${orderNo}.`
      );
      return {
        success: false,
        error: apiErr.message,
        code: apiErr.code,
        statusCode: apiErr.statusCode,
        errorObj: apiErr,
      };
    }

    const data = await res.json().catch(() => ({}));
    const backendOrder: OperationalOrder | undefined = data?.data;
    if (backendOrder && typeof backendOrder === "object") {
      const provider: any = (orderStore as any).repository?.getProvider?.();
      if (provider && typeof provider.applyServerOrderSnapshot === "function") {
        provider.applyServerOrderSnapshot(orderNo, backendOrder);
      } else {
        orderStore.updateOrder(orderNo, backendOrder);
      }
      return { success: true };
    }

    return { success: true };
  } catch (apiErr: any) {
    if (apiErr instanceof ActionApiError || apiErr?.isActionApiError) {
      const normalizedErr =
        apiErr instanceof ActionApiError
          ? apiErr
          : new ActionApiError(
              apiErr.statusCode ?? 500,
              apiErr.code || "INTERNAL_SERVER_ERROR",
              apiErr.message || `Gagal memulihkan kendala order ${orderNo}.`
            );
      return {
        success: false,
        error: normalizedErr.message,
        code: normalizedErr.code,
        statusCode: normalizedErr.statusCode,
        errorObj: normalizedErr,
      };
    }
    const netErr = new ActionApiError(
      0,
      "NETWORK_ERROR",
      apiErr?.message || "Tidak dapat terhubung ke server untuk memulihkan kendala."
    );
    return {
      success: false,
      error: netErr.message,
      code: netErr.code,
      statusCode: netErr.statusCode,
      errorObj: netErr,
    };
  }
}

/**
 * PHASE 4: Complete Jemput Hasil Samsat (Dokumen Diserahkan ke Kantor)
 * - Gated to assigned messenger or Admin
 * - Validates that task is not Terkendala
 * - Does NOT advance order to Step 5
 */
export function completeSamsatPickupTaskAction(
  orderNo: string,
  user: UserContext,
  evidence?: { photoProofUrl?: string; notes?: string }
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user, "Jemput Hasil Samsat");
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  const isAdminTakeover = user.role === "admin" || user.role === "administrator";
  if (order.samsatPickupStatus === "Terkendala" && !isAdminTakeover) {
    const err = "Tugas masih dalam kondisi Terkendala. Harap selesaikan kendala melalui Admin sebelum menyerahkan dokumen.";
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  // Idempotency: Already completed
  if (order.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor") {
    return createActionResult(Promise.resolve({ success: true }), { success: true });
  }

  const isMessengerUser = user.role === "kurir" || user.role === "messenger" || user.role === "courier";
  const cleanAdminNotes = !isMessengerUser ? (evidence?.notes?.trim() || undefined) : undefined;
  const cleanPhotoUrl = evidence?.photoProofUrl || undefined;

  const applyLocal = (): { success: boolean; error?: string } => {
    const nowIso = new Date().toISOString();
    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-pickup-done-office-${Date.now()}`,
      timestamp: nowIso,
      title: isAdminTakeover ? "Hasil Samsat Diterima di Kantor (Ambil Alih)" : "Dokumen Hasil Samsat Diterima di Kantor",
      note: isAdminTakeover
        ? `Penjemputan hasil Samsat diambil alih & diselesaikan oleh ${user.userName}.${cleanAdminNotes ? ` Catatan: ${cleanAdminNotes}` : ""}`
        : `Berkas hasil proses Samsat telah diserahkan oleh kurir ${user.userName} dan diterima di kantor.`,
      author: user.userName,
      type: "STATUS_CHANGE",
    };

    const pickupTaskAcc = (order.taskAcceptance || {})["Jemput Hasil Samsat"] || {};
    const currentCycle = (order as any).samsatCycle || 1;
    const localUpdates: any = {
      samsatPickupStatus: "Dokumen Samsat Diterima di Kantor",
      samsatPickupCompletedAt: nowIso,
      taskAcceptance: {
        ...(order.taskAcceptance || {}),
        ["Jemput Hasil Samsat"]: {
          ...pickupTaskAcc,
          status: "COMPLETED",
          completedAt: nowIso,
          completedBy: user.userName,
          completedById: user.employeeId || user.userId,
          courierId: isAdminTakeover ? (user.employeeId || user.userId) : pickupTaskAcc.courierId,
          courierName: isAdminTakeover ? user.userName : pickupTaskAcc.courierName,
          isLocked: true,
          cycle: currentCycle,
        },
      },
      messengerTimeline: [timelineEvent, ...(order.messengerTimeline || [])],
    };
    if (isAdminTakeover) {
      localUpdates.samsatPickupMessenger = user.userName;
      localUpdates.samsatPickupMessengerNama = user.userName;
      localUpdates.samsatPickupMessengerId = user.employeeId || user.userId;
      if (cleanAdminNotes) {
        localUpdates.samsatPickupNotes = cleanAdminNotes;
        localUpdates.messengerTaskNotes = cleanAdminNotes;
      }
      if (cleanPhotoUrl) {
        localUpdates.samsatPickupProof = { photoProofUrl: cleanPhotoUrl, notes: cleanAdminNotes, completedAt: nowIso };
      }
    }

    const success = orderStore.updateOrder(orderNo, localUpdates);

    return { success, error: success ? undefined : "Gagal menyerahkan berkas hasil Samsat ke kantor" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const promise = (async () => {
      try {
        const reqBody: Record<string, any> = {};
        if (!isMessengerUser) {
          if (cleanAdminNotes) reqBody.notes = cleanAdminNotes;
          if (cleanPhotoUrl) reqBody.photoUrl = cleanPhotoUrl;
        }
        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/samsat-pickup/complete`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...authHeaders,
            },
            // BD-WF-01: Courier sends {} (no free-text notes)
            body: JSON.stringify(reqBody),
          }
        );
        if (!res.ok) {
          const errorMsg = await parseApiErrorResponse(res, `Gagal menyerahkan berkas hasil Samsat ke kantor (${res.status})`);
          return { success: false, error: errorMsg };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
      } catch (err: any) {
        return { success: false, error: err?.message || "Gagal menghubungi server untuk menyerahkan berkas hasil Samsat" };
      }
      return applyLocal();
    })();
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Dedicated Task Status Update Action (Final Patch).
 * Calls `POST /api/orders/:orderNo/tasks/:taskType/status` in API mode so protected
 * `messengerTaskStatus` is never sent via generic `PUT /api/orders/:orderNo`.
 */
export function updateMessengerTaskStatusAction(
  orderNo: string,
  newStatus: MessengerTaskStatusCode | MessengerTaskStatus,
  options: { taskType?: MessengerTaskType; waitingReason?: string; note?: string },
  user: UserContext
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const task = deriveSingleTaskFromOrder(order);
  const resolvedTaskType = options.taskType || task.keteranganTugas;

  const authCheck = checkTaskOwnership(order, user, resolvedTaskType);
  if (!authCheck.allowed) {
    return createActionResult(
      Promise.resolve({ success: false, error: authCheck.error }),
      { success: false, error: authCheck.error }
    );
  }

  // Validation: WAITING / Pending status requires reason
  const isWaiting = newStatus === "WAITING" || newStatus === "Pending";
  const cleanWaitingReason = (options.waitingReason || "").trim();
  const cleanNote = (options.note || "").trim();
  if (isWaiting) {
    if (user.role === "messenger" && !cleanWaitingReason) {
      const err = "Alasan menunggu wajib diisi saat memilih status Menunggu (WAITING).";
      return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
    }
    if (!cleanWaitingReason && !cleanNote) {
      const err = "Alasan menunggu wajib diisi saat memilih status Menunggu (Pending).";
      return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
    }
  }

  const applyLocal = (): { success: boolean; error?: string } => {
    // Map to legacy display status for order store
    let mappedDisplayStatus: MessengerTaskStatus;
    switch (newStatus) {
      case "WAITING":
      case "Pending":
        mappedDisplayStatus = "Pending";
        break;
      case "IN_PROGRESS":
      case "Dalam Proses":
        mappedDisplayStatus = "Dalam Proses";
        break;
      case "COMPLETED":
      case "Selesai":
        mappedDisplayStatus = "Selesai";
        break;
      default:
        mappedDisplayStatus = "Belum Diambil";
    }

    const wasUnassigned = isTaskAvailableUnassigned(task);
    const rawEmpId = typeof user.employeeId === "string" ? user.employeeId.trim() : "";
    const rawUserId = typeof user.userId === "string" ? user.userId.trim() : "";
    const resolvedEmpId = rawEmpId || rawUserId;
    if (
      user.role === "messenger" &&
      (!resolvedEmpId || resolvedEmpId === "EMP-MSG" || resolvedEmpId === "Belum Ditugaskan" || resolvedEmpId === "-")
    ) {
      return { success: false, error: "Identitas kurir tidak valid atau tidak terverifikasi." };
    }

    const nowIso = new Date().toISOString();
    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-${Date.now()}`,
      timestamp: nowIso,
      title: `Ubah Status: ${getStatusDisplayLabel(newStatus)}`,
      note: cleanWaitingReason
        ? `Alasan: ${cleanWaitingReason}.${cleanNote ? ` Catatan: ${cleanNote}` : ""}`
        : cleanNote,
      author: user.userName,
      type: "STATUS_CHANGE",
    };

    const existingTimeline = order.messengerTimeline || [];

    const updates: Partial<OperationalOrder> = {
      messengerTaskStatus: mappedDisplayStatus,
      messengerTaskNotes: cleanNote || cleanWaitingReason || order.messengerTaskNotes,
      messengerTimeline: [timelineEvent, ...existingTimeline],
    };

    if (wasUnassigned && user.role === "messenger") {
      updates.messenger = user.userName;
      updates.assignedMessengerName = user.userName;
      updates.assignedMessengerId = resolvedEmpId;
    }

    const success = orderStore.updateOrder(orderNo, updates);
    return { success, error: success ? undefined : "Gagal memperbarui status tugas di store" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const promise = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/tasks/${encodeURIComponent(resolvedTaskType)}/status`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...authHeaders,
            },
            body: JSON.stringify({
              status: newStatus,
              waitingReason: cleanWaitingReason || undefined,
              note: cleanNote || undefined,
            }),
          }
        );
        if (!res.ok) {
          const apiErr = await parseApiErrorResponse(
            res,
            `Gagal memperbarui status tugas (${res.status})`
          );
          return { success: false, error: apiErr.message };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
        return { success: false, error: "Respons server untuk pembaruan status tugas tidak valid." };
      } catch (err: any) {
        return {
          success: false,
          error: err?.message || "Gagal menghubungi server untuk memperbarui status tugas",
        };
      }
    })();
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Update task status
 * Validates mandatory waiting reason when selecting WAITING / Pending
 */
export function updateMessengerTaskStatus(
  orderNo: string,
  newStatus: MessengerTaskStatusCode | MessengerTaskStatus,
  options: { taskType?: MessengerTaskType; waitingReason?: string; note?: string },
  user: UserContext
): TaskActionResult {
  return updateMessengerTaskStatusAction(orderNo, newStatus, options, user);
}

export function isMessengerActualConfirmed(
  comp: Partial<MessengerComponentProgress> | null | undefined
): boolean {
  if (!comp) return false;
  if (typeof comp.isActualConfirmed === "boolean") return comp.isActualConfirmed;
  if (comp.addedManually || comp.isCustom) {
    return typeof comp.actualOrderPrice === "number" && Number.isFinite(comp.actualOrderPrice);
  }
  if (comp.status === "COMPLETED") {
    return typeof comp.actualOrderPrice === "number" && Number.isFinite(comp.actualOrderPrice);
  }
  if (
    typeof comp.actualOrderPrice === "number" &&
    Number.isFinite(comp.actualOrderPrice) &&
    typeof comp.masterPrice === "number" &&
    Number.isFinite(comp.masterPrice) &&
    comp.actualOrderPrice !== comp.masterPrice
  ) {
    return true;
  }
  return false;
}

function hydrateCurrentMapFromMerged(
  order: OperationalOrder,
  baseMap?: Record<string, MessengerComponentProgress>
): Record<string, MessengerComponentProgress> {
  const nextMap: Record<string, MessengerComponentProgress> = { ...(baseMap || order.messengerComponentProgress || {}) };
  const merged = buildMergedSamsatComponentsForTask(order);
  for (const m of merged) {
    if (!nextMap[m.componentId]) {
      nextMap[m.componentId] = { ...m };
    }
  }
  return nextMap;
}

export function isOrderSamsatLocked(order?: OperationalOrder | null): boolean {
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
 * Helper to sync component prices from messengerComponentProgress to order's Mutasi breakdown and totals
 */
export function calculateComponentSyncUpdates(
  currentMap: Record<string, MessengerComponentProgress>,
  order?: OperationalOrder | null
): {
  finalMutasiKeluar: number;
  finalMutasiMasuk: number;
  customCostItems: CustomCostItem[];
  [key: string]: any;
} {
  let mutasiKeluarTotal = 0;
  let mutasiMasukTotal = 0;
  const breakdown: Record<string, number> = {};
  const customCostItems: CustomCostItem[] = [];

  const orderGenItems: Record<string, any> | undefined =
    (order as any)?.generalCostVariables?.items ||
    (order?.costSnapshot as any)?.generalCostVariables?.items;
  const orderBreakdown: any[] = Array.isArray(order?.costBreakdown)
    ? order!.costBreakdown
    : Array.isArray(order?.costSnapshot?.breakdown)
      ? (order!.costSnapshot!.breakdown as any[])
      : [];
  const breakdownById = new Map<string, any>();
  for (const bd of orderBreakdown) {
    if (!bd) continue;
    const keyId = String(bd.itemId || bd.id || "").trim().toLowerCase();
    if (keyId) breakdownById.set(keyId, bd);
  }

  // Mutasi Keluar patterns to order field names
  const mkMapping: Record<string, string> = {
    "legalisir cf": "mutasiKeluarLegalisirCf",
    "legalisir": "mutasiKeluarLegalisir",
    "hadir 2": "mutasiKeluarHadir",
    "hadir": "mutasiKeluarHadir",
    "cek fisik": "mutasiKeluarCf",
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

  // Mutasi Masuk patterns to order field names
  const mmMapping: Record<string, string> = {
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

  const genFinalScalars: Record<string, number> = {};
  const genScalarKeyMap: Record<GeneralCostVariableKey, string> = {
    bbnkb: "finalBbnkb",
    opsenBbnkb: "finalOpsenBbnkb",
    pkb: "finalPkb",
    opsenPkb: "finalOpsenPkb",
    swdkllj: "finalSwdkllj",
    penerbitanStnk: "finalPenerbitanStnk",
    penerbitanTnkb: "finalPenerbitanTnkb",
  };

  Object.values(currentMap).forEach((comp) => {
    // Skip empty dummy placeholder
    if (comp.name === "Komponen Samsat" && (comp.nominal || 0) === 0 && (comp.actualOrderPrice || 0) === 0) {
      return;
    }

    const price = comp.actualOrderPrice !== undefined ? comp.actualOrderPrice : (comp.nominal || comp.masterPrice || 0);
    const varKey = resolveGeneralCostVariableKeyFromCandidate({
      itemId: comp.componentId,
      code: comp.code,
      name: comp.name,
    });
    const genEntry = varKey && orderGenItems ? orderGenItems[varKey] : undefined;
    const bdEntry = breakdownById.get(String(comp.componentId || "").trim().toLowerCase());
    const isComponentActive =
      comp.isActive !== false &&
      genEntry?.isActive !== false &&
      bdEntry?.isActive !== false;
    const isComponentIncludedInTotal =
      comp.includesInTotal !== false &&
      genEntry?.includesInTotal !== false &&
      bdEntry?.includesInTotal !== false;
    const contributesToBillableTotal = isComponentActive && isComponentIncludedInTotal;

    if (!contributesToBillableTotal) {
      // Preserve actual nominal & confirmation inside messengerComponentProgress / order history,
      // while ensuring inactive or includesInTotal=false items never inflate final billing scalars.
      return;
    }

    if (varKey && (comp.isActualConfirmed || comp.actualOrderPrice !== undefined)) {
      const targetScalar = genScalarKeyMap[varKey];
      genFinalScalars[targetScalar] = (genFinalScalars[targetScalar] || 0) + Math.max(0, Math.round(Number(price) || 0));
    }
    const cat = (comp.category || "").toLowerCase();
    const nameLower = comp.name.toLowerCase().trim();

    if (comp.isCustom) {
      customCostItems.push({
        id: comp.componentId,
        name: comp.name,
        category: comp.category === "Mutasi Keluar" ? "Mutasi Keluar" : comp.category === "Mutasi Masuk" ? "Mutasi Masuk" : "Lainnya",
        actualCost: price,
        basePrice: comp.masterPrice || 0,
      });
      return;
    }

    if (cat.includes("keluar") || cat === "mutasi keluar") {
      mutasiKeluarTotal += price;
      for (const [pattern, key] of Object.entries(mkMapping)) {
        if (nameLower.includes(pattern) || pattern.includes(nameLower)) {
          breakdown[key] = price;
          break;
        }
      }
    } else if (cat.includes("masuk") || cat === "mutasi masuk") {
      mutasiMasukTotal += price;
      for (const [pattern, key] of Object.entries(mmMapping)) {
        if (nameLower.includes(pattern) || pattern.includes(nameLower)) {
          breakdown[key] = price;
          break;
        }
      }
    } else {
      // Estimation template checklist items (fromTemplateConfig) belong to breakdown estimation,
      // never duplicate into additional customCostItems unless manually added as an extra field cost.
      if (comp.fromTemplateConfig && !comp.addedManually) {
        return;
      }
      customCostItems.push({
        id: comp.componentId,
        name: comp.name,
        category: "Lainnya",
        actualCost: price,
        basePrice: comp.masterPrice || 0,
      });
    }
  });

  return {
    finalMutasiKeluar: mutasiKeluarTotal,
    finalMutasiMasuk: mutasiMasukTotal,
    customCostItems,
    ...genFinalScalars,
    ...breakdown,
  };
}

/**
 * Update component progress in Samsat
 */
export function updateMessengerComponent(
  orderNo: string,
  componentId: string,
  updates: Partial<MessengerComponentProgress>,
  user: UserContext
): { success: boolean; error?: string } {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    return { success: false, error: `Order ${orderNo} tidak ditemukan` };
  }

  const authCheck = checkTaskOwnership(order, user);
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error };
  }

  if (isOrderSamsatLocked(order)) {
    return {
      success: false,
      error: "Order sudah terverifikasi / selesai sehingga komponen Samsat tidak dapat dimodifikasi.",
    };
  }

  // Pre-start component mutation guard (RISK-P2-01)
  if (
    user.role === "messenger" &&
    order.samsatStatus !== "Sedang Proses Samsat" &&
    order.samsatStatus !== "Menuju Samsat" &&
    order.samsatStatus !== "Di Lokasi Samsat"
  ) {
    return {
      success: false,
      error: "Komponen Samsat tidak dapat dimodifikasi sebelum proses Samsat resmi dimulai.",
    };
  }

  // Validate waiting reason on component
  if (updates.status === "WAITING" && (!updates.waitingReason || !updates.waitingReason.trim())) {
    return {
      success: false,
      error: "Alasan menunggu wajib diisi saat mengubah status komponen ke Menunggu.",
    };
  }

  const currentMap = { ...(order.messengerComponentProgress || {}) };
  
  let resolvedName = updates.name;
  let resolvedCategory = updates.category;
  let resolvedMasterPrice = updates.masterPrice;
  if (!resolvedName) {
    const fromSamsat = order.samsatProcesses?.find((p) => p.id === componentId);
    if (fromSamsat) {
      resolvedName = fromSamsat.name;
      resolvedCategory = fromSamsat.category;
      resolvedMasterPrice = fromSamsat.basePrice;
    } else {
      const fromMaster = pricingStore.getMasterPricingItems().find((p) => p.id === componentId);
      if (fromMaster) {
        resolvedName = fromMaster.name;
        resolvedCategory = fromMaster.category;
      }
    }
  }

  const fromSamsatCode = order.samsatProcesses?.find((p) => p.id === componentId)?.code;
  const fromMasterCode = pricingStore.getMasterPricingItems().find((p) => p.id === componentId)?.code;

  const existingComp = currentMap[componentId] || {
    componentId,
    code: updates.code || fromSamsatCode || fromMasterCode,
    name: resolvedName || "Komponen Samsat",
    category: resolvedCategory,
    masterPrice: resolvedMasterPrice,
    nominal: resolvedMasterPrice || 0,
    isActualConfirmed: false,
    status: "NOT_STARTED",
  };

  const nowIso = new Date().toISOString();
  let estimatedCompletedAt = updates.estimatedCompletedAt || existingComp.estimatedCompletedAt;
  let startedAt = updates.startedAt || existingComp.startedAt;
  let completedAt = updates.completedAt || existingComp.completedAt;

  if (updates.status === "IN_PROGRESS" && !startedAt) {
    startedAt = nowIso;
  }

  if (updates.isCustomDuration && updates.customDurationDays && updates.customDurationDays > 0) {
    const customMinutes = updates.customDurationDays * 1440;
    updates.estimatedDurationMinutes = customMinutes;
    estimatedCompletedAt = calculateEstimatedCompletion(startedAt || nowIso, customMinutes);
  } else if (updates.estimatedDurationMinutes) {
    estimatedCompletedAt = calculateEstimatedCompletion(startedAt || nowIso, updates.estimatedDurationMinutes);
  }

  if (updates.status === "COMPLETED") {
    completedAt = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
  }

  currentMap[componentId] = {
    ...existingComp,
    ...updates,
    startedAt,
    completedAt,
    estimatedCompletedAt,
  };

  const timelineEvent: MessengerTimelineEvent = {
    id: `tl-${Date.now()}`,
    timestamp: nowIso,
    title: `Update Komponen: ${currentMap[componentId].name}`,
    note: `Status: ${currentMap[componentId].status}. ${updates.note || ""}`,
    author: user.userName,
    type: "COMPONENT_UPDATE",
  };

  const existingTimeline = order.messengerTimeline || [];
  const syncUpdates = calculateComponentSyncUpdates(currentMap, order);

  const success = orderStore.updateOrder(orderNo, {
    messengerComponentProgress: currentMap,
    messengerTimeline: [timelineEvent, ...existingTimeline],
    ...syncUpdates,
  });

  return { success, error: success ? undefined : "Gagal memperbarui progres komponen Samsat" };
}

/**
 * Complete delivery task (Stage 7 -> Stage 8)
 * Proof-of-handover is optional in the simplified Messenger delivery flow.
 * Delegates to authoritative completeDeliveryTaskAction
 */
export function completeMessengerDelivery(
  orderNo: string,
  handoverProof: Partial<DeliveryHandoverProof> | undefined,
  user: UserContext
): TaskActionResult {
  return completeDeliveryTaskAction(
    orderNo,
    {
      recipientName: handoverProof?.recipientName,
      relationship: handoverProof?.relationship,
      photoProofUrl: handoverProof?.photoProofUrl,
      fileName: handoverProof?.fileName,
      fileType: handoverProof?.fileType,
      fileSize: handoverProof?.fileSize,
      notes: handoverProof?.notes,
    },
    user
  );
}

/**
 * Reassign Task (Strictly gated to ADMIN and SVP)
 * Messengers CANNOT reassign tasks
 */
export function reassignMessengerTask(
  orderNo: string,
  newMessengerId: string,
  newMessengerName: string,
  reassigner: UserContext
): { success: boolean; error?: string } {
  // Gating: Only Admin / SVP can reassign
  if (reassigner.role === "messenger") {
    return {
      success: false,
      error: "Messenger tidak memiliki izin untuk mengalihkan (reassign) tugas. Silakan hubungi Administrator atau Supervisor.",
    };
  }

  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    return { success: false, error: `Order ${orderNo} tidak ditemukan` };
  }

  const oldMessenger = order.assignedMessengerName || order.messenger || "Belum Ditugaskan";
  const nowIso = new Date().toISOString();

  const timelineEvent: MessengerTimelineEvent = {
    id: `tl-${Date.now()}`,
    timestamp: nowIso,
    title: "Pengalihan Tugas (Reassign)",
    note: `Tugas dialihkan dari ${oldMessenger} ke ${newMessengerName} oleh ${reassigner.userName}`,
    author: reassigner.userName,
    type: "ASSIGNMENT",
  };

  const existingTimeline = order.messengerTimeline || [];

  const success = orderStore.updateOrder(orderNo, {
    assignedMessengerId: newMessengerId,
    assignedMessengerName: newMessengerName,
    messenger: newMessengerName,
    messengerPengantar: newMessengerName,
    messengerTimeline: [timelineEvent, ...existingTimeline],
  });

  if (success) {
    try {
      auditLog.log({
        userId: reassigner.employeeId || "admin",
        userName: reassigner.userName,
        userRole: toAuditRole(reassigner.role),
        action: "UPDATE",
        module: "Messenger Task Assignment",
        details: `Reassign tugas order ${orderNo} dari ${oldMessenger} ke ${newMessengerName}`,
        metadata: { orderNo, from: oldMessenger, to: newMessengerName },
      });
    } catch {
      // safe fallback
    }
  }

  return { success, error: success ? undefined : "Gagal memperbarui pengalihan tugas" };
}

// ==========================================
// Available Samsat Components (SSoT: Harga Dasar Samsat / pricingStore)
// ==========================================

export interface AvailableSamsatComponent {
  id: string;
  code?: string;
  name: string;
  category: string;
  basePrice?: number;
  defaultNominal?: number;
  isPriceConfigured?: boolean;
  jurisdiction?: "ASAL" | "TUJUAN" | "STANDARD";
}

/**
 * Returns ONLY ACTIVE master Samsat components directly from pricingStore (Harga Dasar Samsat)
 * scoped to the target vehicle category and resolved against applicable Samsat jurisdiction.
 */
export function getMasterSamsatComponents(
  samsatIdOrWilayah?: string,
  vehicleType: "Mobil" | "Motor" = "Mobil",
  orderContext?: {
    samsatAsalId?: string;
    wilayahSamsatAsal?: string;
    samsatTujuanId?: string;
    wilayahSamsatTujuan?: string;
    serviceId?: string;
    service_id?: string;
    layanan?: string;
  }
): AvailableSamsatComponent[] {
  const defaultSamsatId = resolveSamsatId(samsatIdOrWilayah);
  const serviceSlug = orderContext
    ? resolveServiceId(orderContext.serviceId || orderContext.service_id || orderContext.layanan || "")
    : "";
  const serviceRequiresDest =
    serviceSlug === "mutasi-antar-samsat" ||
    serviceSlug === "mutasi-luar-daerah" ||
    serviceSlug === "balik-nama";
  const asalId = orderContext
    ? resolveSamsatId(orderContext.samsatAsalId || orderContext.wilayahSamsatAsal || samsatIdOrWilayah)
    : defaultSamsatId;
  const rawTujuan = orderContext
    ? String(orderContext.samsatTujuanId || orderContext.wilayahSamsatTujuan || "").trim()
    : "";
  const tujuanId = rawTujuan && rawTujuan !== "-" ? resolveSamsatId(rawTujuan) : "";

  const masterItems = pricingStore.getActiveMasterPricingItems({ vehicleType });
  return masterItems.map((item) => {
    const jurisdiction = orderContext
      ? getComponentJurisdiction(item.category, serviceRequiresDest)
      : "STANDARD";
    const targetSamsatId =
      jurisdiction === "TUJUAN" ? (tujuanId || "") : asalId;
    const isDestinationPending = Boolean(orderContext && jurisdiction === "TUJUAN" && !tujuanId);
    const resolved = pricingStore.resolveEffectiveTariff(
      targetSamsatId,
      item.id,
      jurisdiction,
      vehicleType
    );
    const price = isDestinationPending ? null : resolved.effectivePrice;
    return {
      id: item.id,
      code: item.code,
      name: item.name,
      category: item.category,
      basePrice: price ?? undefined,
      defaultNominal: price ?? undefined,
      isPriceConfigured: price !== null,
      jurisdiction,
    };
  });
}

/**
 * Shared Canonical Component Resolution & Merge Helper for Messenger Workspace.
 * Combines order.samsatProcesses, live order.messengerComponentProgress, and (for non-completed Stage <= 4 tasks)
 * any active Biaya Layanan configured components from pricingStore without duplicating or overwriting historical data.
 */
export function buildMergedSamsatComponentsForTask(order: OperationalOrder): MessengerComponentProgress[] {
  if (!order) return [];
  const taskVehicleType: "Mobil" | "Motor" =
    order.jenisKendaraan === "Motor" || (order as any).tipeKendaraan === "Motor" ? "Motor" : "Mobil";
  const masterItems = pricingStore
    .getMasterPricingItems()
    .filter((item) => isComponentScopedForVehicle(item, taskVehicleType));
  const masterById = new Map(masterItems.map((m) => [m.id, m]));
  const masterByName = new Map(masterItems.map((m) => [m.name.toLowerCase().trim(), m]));

  const map = new Map<string, MessengerComponentProgress>();
  const nameToKey = new Map<string, string>();
  const varKeyToKey = new Map<string, string>();
  const seenVarKeys = new Set<string>();
  const resolveTrackableVarKey = (candidate: { componentId?: string; id?: string; code?: string; name?: string }) => {
    const rawId = String(candidate.componentId || candidate.id || "").trim().toLowerCase();
    if (
      rawId === "pkb-tertunggak" ||
      rawId === "pajak-baru" ||
      rawId === "pkb-baru" ||
      rawId === "swdkllj-tertunggak" ||
      rawId === "swdkllj-pajak-baru"
    ) {
      return null;
    }
    return resolveGeneralCostVariableKeyFromCandidate(candidate);
  };
  const trackVarKey = (candidate: { componentId?: string; id?: string; code?: string; name?: string }, mapKey?: string) => {
    const vKey = resolveTrackableVarKey(candidate);
    if (vKey) {
      seenVarKeys.add(vKey);
      if (mapKey && !varKeyToKey.has(vKey)) varKeyToKey.set(vKey, mapKey);
    }
  };
  const deletedIds = new Set<string>(
    Array.isArray((order as any).deletedMasterComponentIds)
      ? (order as any).deletedMasterComponentIds.map((x: any) => String(x))
      : []
  );

  if (Array.isArray(order.samsatProcesses)) {
    for (const p of order.samsatProcesses) {
      if (!p || !p.name) continue;
      if (isAdminAccIdOrSkpComponent(p) && !order.isArchived) continue;
      const id = String(p.id || p.name).trim();
      const matchedMaster = masterById.get(id) || masterByName.get(p.name.toLowerCase().trim());
      const resolvedCategory =
        (!p.category || p.category === "Komponen Samsat") && matchedMaster
          ? matchedMaster.category
          : p.category;
      const entry: MessengerComponentProgress = {
        componentId: id,
        code: p.code || matchedMaster?.code,
        name: p.name,
        category: resolvedCategory,
        nominal: p.basePrice || 0,
        masterPrice: p.basePrice || 0,
        ...(typeof p.actualCost === "number" ? { actualOrderPrice: p.actualCost } : {}),
        isActualConfirmed:
          typeof (p as any).isActualConfirmed === "boolean"
            ? (p as any).isActualConfirmed
            : typeof p.actualCost === "number" &&
              (p.status === "Selesai" ||
                (p.status as string) === "COMPLETED" ||
                p.actualCost !== (p.basePrice ?? 0)),
        fromMasterConfig: p.fromMasterConfig,
        ...(p.fromTemplateConfig ? { fromTemplateConfig: true } : {}),
        status:
          p.status === "Selesai" || (p.status as string) === "COMPLETED"
            ? "COMPLETED"
            : p.status === "Sedang Diproses" || (p.status as string) === "IN_PROGRESS" || (p.status as string) === "Dalam Proses"
            ? "IN_PROGRESS"
            : (p.status as string) === "Menunggu" || (p.status as string) === "WAITING"
            ? "WAITING"
            : "NOT_STARTED",
        ...(p.completedAt ? { completedAt: p.completedAt } : {}),
      };
      map.set(id, entry);
      nameToKey.set(p.name.toLowerCase().trim(), id);
      if (matchedMaster) nameToKey.set(matchedMaster.id, id);
      trackVarKey(entry, id);
    }
  }

  if (order.messengerComponentProgress && typeof order.messengerComponentProgress === "object") {
    for (const [key, cp] of Object.entries(order.messengerComponentProgress)) {
      if (!cp || !cp.name) continue;
      if (isAdminAccIdOrSkpComponent(cp) && !order.isArchived) continue;
      const compKey = String(cp.componentId || key).trim();
      const normName = cp.name.toLowerCase().trim();
      const matchedMaster = masterById.get(compKey) || masterByName.get(normName);
      const vKey = resolveTrackableVarKey({ ...cp, componentId: compKey });
      const targetKey = map.has(compKey)
        ? compKey
        : nameToKey.get(normName) || (vKey ? varKeyToKey.get(vKey) : undefined) || compKey;
      const resolvedCategory =
        (!cp.category || cp.category === "Komponen Samsat") && matchedMaster
          ? matchedMaster.category
          : cp.category;
      const existing = map.get(targetKey) || ({} as Partial<MessengerComponentProgress>);
      map.set(targetKey, {
        ...existing,
        ...cp,
        componentId: targetKey,
        code: cp.code || existing.code || matchedMaster?.code,
        category: resolvedCategory || existing.category,
      });
      nameToKey.set(normName, targetKey);
      if (matchedMaster) nameToKey.set(matchedMaster.id, targetKey);
      trackVarKey({ ...existing, ...cp, componentId: targetKey }, targetKey);
    }
  }

  const isLockedOrHistorical =
    order.samsatStatus === "Selesai" ||
    (order.currentStep !== undefined && Number(order.currentStep) > 4) ||
    Boolean((order as any).stage5CostVerified || (order.costVerifiedAt && order.costVerifiedBy)) ||
    Boolean(order.approvedBySpv) ||
    Boolean(order.isArchived) ||
    Boolean(order.isCancelled || order.currentStageName === "Dibatalkan" || order.status === "Dibatalkan");

  if (!isLockedOrHistorical) {
    const activeFromStore = pricingStore.getActiveServiceComponentsForOrder({
      serviceIdOrName: order.serviceId || order.service_id || order.layanan,
      samsatAsalIdOrName: order.samsatAsalId || order.samsat_asal_id || order.wilayahSamsatAsal,
      samsatTujuanIdOrName: order.samsatTujuanId || order.samsat_tujuan_id || order.wilayahSamsatTujuan,
      vehicleType: order.jenisKendaraan,
      mutationTypeFilter: ((order as any).mutationType || (order as any).jenisMutasi || null) as any,
    });

    for (const activeComp of activeFromStore) {
      if (isAdminAccIdOrSkpComponent(activeComp)) continue;
      const normName = activeComp.name.toLowerCase().trim();
      const vKey = resolveGeneralCostVariableKeyFromCandidate(activeComp);
      if (
        map.has(activeComp.id) ||
        nameToKey.has(activeComp.id) ||
        nameToKey.has(normName) ||
        (vKey && seenVarKeys.has(vKey)) ||
        deletedIds.has(activeComp.id)
      ) {
        continue;
      }
      map.set(activeComp.id, {
        componentId: activeComp.id,
        code: activeComp.code,
        name: activeComp.name,
        category: activeComp.category,
        nominal: activeComp.nominal,
        masterPrice: activeComp.nominal,
        isActualConfirmed: false,
        status: "NOT_STARTED",
        fromMasterConfig: true,
      });
      nameToKey.set(normName, activeComp.id);
      trackVarKey(activeComp);
    }

    const serviceNameForTpl = String(order.layanan || (order as any).serviceName || "").trim();
    if (hasGeneralEstimationTemplate(serviceNameForTpl)) {
      const tplId = resolveTemplateIdByService(serviceNameForTpl, taskVehicleType);
      const tpl = estimationStore.getTemplate(tplId);
      const tplComponents = extractActiveEstimationTemplateComponents(order, tpl);
      for (const tc of tplComponents) {
        const normName = tc.name.toLowerCase().trim();
        const vKey = resolveGeneralCostVariableKeyFromCandidate(tc);
        if (
          map.has(tc.id) ||
          nameToKey.has(tc.id) ||
          nameToKey.has(normName) ||
          (vKey && seenVarKeys.has(vKey)) ||
          deletedIds.has(tc.id)
        ) {
          continue;
        }
        map.set(tc.id, {
          componentId: tc.id,
          name: tc.name,
          category: tc.category,
          nominal: tc.nominal,
          masterPrice: tc.masterPrice,
          isActualConfirmed: false,
          status: "NOT_STARTED",
          fromMasterConfig: true,
          fromTemplateConfig: true,
        });
        nameToKey.set(normName, tc.id);
        trackVarKey(tc);
      }
    }

    const genItems =
      (order as any).generalCostVariables?.items ||
      (order.costSnapshot as any)?.generalCostVariables?.items;
    if (genItems && typeof genItems === "object") {
      for (const gKey of Object.keys(genItems)) {
        const gEntry = genItems[gKey];
        if (!gEntry || gEntry.isActive === false || gEntry.ruleStatus === "UNCONFIGURED") continue;
        if (seenVarKeys.has(gKey)) continue;
        const gCompId = `general-${gKey}`;
        if (map.has(gCompId) || deletedIds.has(gCompId)) continue;
        const estAmt = Math.max(0, Math.round(Number(gEntry.estimatedAmount ?? 0) || 0));
        if (estAmt <= 0 && gEntry.estimatedSource !== "manual" && gEntry.nominalSourceMode !== "manual") {
          continue;
        }
        const gLabel =
          gEntry.label ||
          GENERAL_COST_VARIABLE_LABELS[gKey as GeneralCostVariableKey] ||
          gKey;
        const gCat = gKey === "penerbitanStnk" || gKey === "penerbitanTnkb" ? "Administrasi" : "Pajak";
        map.set(gCompId, {
          componentId: gCompId,
          name: gLabel,
          category: gCat,
          nominal: estAmt,
          masterPrice: estAmt,
          isActualConfirmed: false,
          status: "NOT_STARTED",
          fromMasterConfig: true,
          fromTemplateConfig: true,
        });
        nameToKey.set(gLabel.toLowerCase().trim(), gCompId);
        seenVarKeys.add(gKey);
      }
    }
  }

  const genItemsMap: Record<string, any> | undefined =
    (order as any).generalCostVariables?.items ||
    (order.costSnapshot as any)?.generalCostVariables?.items;
  const orderBreakdownArr: any[] = Array.isArray(order.costBreakdown)
    ? order.costBreakdown
    : Array.isArray(order.costSnapshot?.breakdown)
      ? (order.costSnapshot!.breakdown as any[])
      : [];
  const breakdownFlagsById = new Map<string, { includesInTotal?: boolean; isActive?: boolean }>();
  for (const bd of orderBreakdownArr) {
    if (!bd) continue;
    const bid = String(bd.itemId || bd.id || "").trim().toLowerCase();
    if (bid) {
      breakdownFlagsById.set(bid, { includesInTotal: bd.includesInTotal, isActive: bd.isActive });
    }
  }

  return Array.from(map.values()).map((entry) => {
    const vKey = resolveTrackableVarKey(entry);
    const gEntry = vKey && genItemsMap ? genItemsMap[vKey] : undefined;
    const bdFlags = breakdownFlagsById.get(String(entry.componentId || "").trim().toLowerCase());
    const resolvedIncludes =
      entry.includesInTotal === false || gEntry?.includesInTotal === false || bdFlags?.includesInTotal === false
        ? false
        : entry.includesInTotal;
    const resolvedActive =
      entry.isActive === false || gEntry?.isActive === false || bdFlags?.isActive === false
        ? false
        : entry.isActive;
    return {
      ...entry,
      ...(resolvedIncludes !== undefined ? { includesInTotal: resolvedIncludes } : {}),
      ...(resolvedActive !== undefined ? { isActive: resolvedActive } : {}),
    };
  });
}

/**
 * Add a Samsat Component to an Order (Master Data or Custom)
 * Rule: Master components take reference price from Harga Dasar Samsat (masterPrice).
 * Custom components DO NOT alter master pricing, finance invoice, or client billing.
 */
export function addSamsatComponentToOrder(
  orderNo: string,
  component: {
    name: string;
    category?: string;
    isCustom?: boolean;
    note?: string;
    nominal?: number;
    addedManually?: boolean;
  },
  user: UserContext
): { success: boolean; error?: string; component?: MessengerComponentProgress } {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    return { success: false, error: `Order ${orderNo} tidak ditemukan` };
  }

  const authCheck = checkTaskOwnership(order, user);
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error };
  }

  if (isOrderSamsatLocked(order)) {
    return {
      success: false,
      error: "Order sudah terverifikasi / selesai sehingga komponen Samsat tidak dapat dimodifikasi.",
    };
  }

  // Pre-start component mutation guard (RISK-P2-01)
  if (
    user.role === "messenger" &&
    order.samsatStatus !== "Sedang Proses Samsat" &&
    order.samsatStatus !== "Menuju Samsat" &&
    order.samsatStatus !== "Di Lokasi Samsat"
  ) {
    return {
      success: false,
      error: "Komponen Samsat tidak dapat ditambahkan sebelum proses Samsat resmi dimulai.",
    };
  }

  const cleanName = component.name.trim();
  if (!cleanName) {
    return { success: false, error: "Nama komponen wajib diisi." };
  }

  const vehicleType = normalizeVehicleCategory(order.jenisKendaraan);
  const serviceSlug = resolveServiceId(order.serviceId || order.service_id || order.layanan || "");
  const serviceRequiresDest =
    serviceSlug === "mutasi-antar-samsat" ||
    serviceSlug === "mutasi-luar-daerah" ||
    serviceSlug === "balik-nama";

  let compId = component.isCustom
    ? `cust-${Date.now()}`
    : `comp-${cleanName.toLowerCase().replace(/[^a-z0-9]/g, "-")}-${Date.now()}`;

  const nowIso = new Date().toISOString();
  const asalId = resolveSamsatId(order.samsatAsalId || order.wilayahSamsatAsal);
  const rawTujuan = String(order.samsatTujuanId || order.wilayahSamsatTujuan || "").trim();
  const tujuanId = rawTujuan && rawTujuan !== "-" ? resolveSamsatId(rawTujuan) : "";

  let masterPrice = 0;
  let category = component.category || (component.isCustom ? "Custom" : "Samsat");
  let resolvedName = cleanName;
  let resolvedCode: string | undefined = undefined;

  const explicitNominal =
    component.nominal !== undefined && !isNaN(Number(component.nominal))
      ? Math.max(0, Number(component.nominal))
      : undefined;

  const matchedMaster = !component.isCustom
    ? pricingStore
        .getMasterPricingItems()
        .find(
          (p) =>
            p.id === cleanName ||
            (component as any).id === p.id ||
            p.name.toLowerCase() === cleanName.toLowerCase()
        )
    : undefined;

  // Enforce active master component eligibility before duplicate checks so deactivated
  // master items are never masked as template duplicates.
  if (matchedMaster) {
    if (!isEligibleActiveSamsatComponent(matchedMaster, { vehicleType })) {
      return {
        success: false,
        error: `Komponen "${matchedMaster.name}" sedang nonaktif di Harga Dasar Samsat dan tidak dapat ditambahkan.`,
      };
    }
    compId = matchedMaster.id;
    resolvedCode = matchedMaster.code;
    resolvedName = matchedMaster.name;
    category = matchedMaster.category;
  }

  const currentMap = hydrateCurrentMapFromMerged(order);
  const mergedList = Object.values(currentMap);
  const resolvedNameLower = resolvedName.toLowerCase().trim();
  const cleanNameLower = cleanName.toLowerCase();

  // Duplicate Check (Requirement #43 - Case Insensitive across both progress and auto-synced components)
  const isDuplicate =
    Object.values(currentMap).some((c) => {
      const existingNameLower = c.name.toLowerCase().trim();
      return existingNameLower === cleanNameLower || existingNameLower === resolvedNameLower;
    }) ||
    mergedList.some((c) => {
      const existingNameLower = c.name.toLowerCase().trim();
      return existingNameLower === cleanNameLower || existingNameLower === resolvedNameLower;
    });
  if (isDuplicate) {
    return {
      success: false,
      error: `Komponen "${resolvedName}" sudah ada pada proses Samsat order ini.`,
    };
  }

  if (matchedMaster) {
    const jurisdiction = getComponentJurisdiction(category, serviceRequiresDest);
    if (jurisdiction === "TUJUAN" && !tujuanId && explicitNominal === undefined) {
      return {
        success: false,
        error: `Samsat tujuan belum dipilih sehingga tarif komponen "${matchedMaster.name}" belum tersedia.`,
      };
    }
    const targetSamsatId = jurisdiction === "TUJUAN" ? tujuanId : asalId;
    const resolvedTariff = pricingStore.resolveEffectiveTariff(
      targetSamsatId,
      matchedMaster.id,
      jurisdiction,
      vehicleType
    );
    if (resolvedTariff.effectivePrice === null && explicitNominal === undefined) {
      return {
        success: false,
        error: `Tarif komponen "${matchedMaster.name}" belum dikonfigurasi pada Harga Dasar Samsat.`,
      };
    }
    masterPrice = resolvedTariff.effectivePrice ?? 0;
  }

  const actualOrderPrice = explicitNominal !== undefined ? explicitNominal : masterPrice;

  const newComponent: MessengerComponentProgress = {
    componentId: compId,
    ...(resolvedCode ? { code: resolvedCode } : {}),
    name: resolvedName,
    category,
    status: "NOT_STARTED",
    nominal: actualOrderPrice,
    masterPrice,
    actualOrderPrice,
    isActualConfirmed: true,
    isCustom: !!component.isCustom,
    addedManually: true,
    createdBy: user.userName,
    createdAt: nowIso,
    note: component.note?.trim(),
  };

  currentMap[compId] = newComponent;

  const timelineEvent: MessengerTimelineEvent = {
    id: `tl-${Date.now()}`,
    timestamp: nowIso,
    title: component.isCustom ? `Tambah Tambahan Lapangan: ${resolvedName}` : `Tambah Komponen: ${resolvedName}`,
    note: component.note ? `Catatan: ${component.note}` : undefined,
    author: user.userName,
    type: "COMPONENT_UPDATE",
  };

  const existingTimeline = order.messengerTimeline || [];
  const syncUpdates = calculateComponentSyncUpdates(currentMap, order);

  const success = orderStore.updateOrder(orderNo, {
    messengerComponentProgress: currentMap,
    messengerTimeline: [timelineEvent, ...existingTimeline],
    ...syncUpdates,
  });

  if (success && component.isCustom) {
    try {
      auditLog.log({
        userId: user.employeeId || "emp-messenger",
        userName: user.userName,
        userRole: toAuditRole(user.role),
        action: "CREATE",
        module: "Samsat Component",
        details: `Custom component "${resolvedName}" ditambahkan oleh ${user.userName} pada order ${orderNo}`,
        metadata: { orderNo, componentId: compId, componentName: resolvedName },
      });
    } catch {}
  }

  return { success, error: success ? undefined : "Gagal menambahkan komponen ke order", component: newComponent };
}

/**
 * Update actual component price for a specific order in field (Edit Harga)
 * Only affects this specific order. Does NOT alter pricingStore or other orders.
 */
export function updateMessengerComponentPrice(
  orderNo: string,
  componentId: string,
  newActualPrice: number,
  user: UserContext,
  note?: string
): { success: boolean; error?: string; component?: MessengerComponentProgress } {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    return { success: false, error: `Order ${orderNo} tidak ditemukan` };
  }

  const authCheck = checkTaskOwnership(order, user);
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error };
  }

  if (isOrderSamsatLocked(order)) {
    return {
      success: false,
      error: "Order sudah terkunci/diverifikasi sehingga harga komponen tidak dapat diubah.",
    };
  }

  // Pre-start component mutation guard (RISK-P2-01)
  if (
    user.role === "messenger" &&
    order.samsatStatus !== "Sedang Proses Samsat" &&
    order.samsatStatus !== "Menuju Samsat" &&
    order.samsatStatus !== "Di Lokasi Samsat"
  ) {
    return {
      success: false,
      error: "Harga komponen Samsat tidak dapat diubah sebelum proses Samsat resmi dimulai.",
    };
  }

  if (newActualPrice < 0 || isNaN(newActualPrice)) {
    return { success: false, error: "Harga aktual harus berupa nominal positif atau 0." };
  }

  const currentMap = hydrateCurrentMapFromMerged(order);
  const existingComp = currentMap[componentId];
  if (!existingComp) {
    return { success: false, error: `Komponen ${componentId} tidak ditemukan pada order ini.` };
  }

  const masterPrice = existingComp.masterPrice !== undefined ? existingComp.masterPrice : (existingComp.nominal || 0);
  const oldActualPrice = existingComp.actualOrderPrice !== undefined ? existingComp.actualOrderPrice : masterPrice;

  const nowIso = new Date().toISOString();
  const updatedComp: MessengerComponentProgress = {
    ...existingComp,
    masterPrice,
    actualOrderPrice: newActualPrice,
    nominal: newActualPrice,
    isActualConfirmed: true,
    note: note ? (existingComp.note ? `${existingComp.note} | ${note}` : note) : existingComp.note,
  };

  currentMap[componentId] = updatedComp;

  const diff = newActualPrice - masterPrice;
  const diffStr = diff > 0
    ? `(+Rp ${diff.toLocaleString("id-ID")})`
    : diff < 0
    ? `(-Rp ${Math.abs(diff).toLocaleString("id-ID")})`
    : `(Sesuai Harga Dasar)`;

  const timelineEvent: MessengerTimelineEvent = {
    id: `tl-${Date.now()}`,
    timestamp: nowIso,
    title: `Edit Harga Aktual: ${existingComp.name}`,
    note: `Harga aktual diubah dari Rp ${oldActualPrice.toLocaleString("id-ID")} ke Rp ${newActualPrice.toLocaleString("id-ID")} ${diffStr}. ${note ? `Catatan: ${note}` : ""}`,
    author: user.userName,
    type: "COMPONENT_UPDATE",
  };

  const existingTimeline = order.messengerTimeline || [];
  const syncUpdates = calculateComponentSyncUpdates(currentMap, order);

  const success = orderStore.updateOrder(orderNo, {
    messengerComponentProgress: currentMap,
    messengerTimeline: [timelineEvent, ...existingTimeline],
    ...syncUpdates,
  });

  if (success) {
    try {
      auditLog.log({
        userId: user.employeeId || "emp-messenger",
        userName: user.userName,
        userRole: toAuditRole(user.role),
        action: "UPDATE",
        module: "Samsat Component Price",
        details: `Harga aktual komponen "${existingComp.name}" pada order ${orderNo} diubah menjadi Rp ${newActualPrice.toLocaleString("id-ID")} oleh ${user.userName}`,
        metadata: {
          orderNo,
          componentId,
          componentName: existingComp.name,
          masterPrice,
          oldActualPrice,
          newActualPrice,
        },
      });
    } catch {}
  }

  return { success, error: success ? undefined : "Gagal mengupdate harga komponen", component: updatedComp };
}

/**
 * Delete a Samsat Component from an Order
 */
export function deleteSamsatComponentFromOrder(
  orderNo: string,
  componentId: string,
  user: UserContext
): { success: boolean; error?: string } {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    return { success: false, error: `Order ${orderNo} tidak ditemukan` };
  }

  const authCheck = checkTaskOwnership(order, user);
  if (!authCheck.allowed) {
    return { success: false, error: authCheck.error };
  }

  if (isOrderSamsatLocked(order)) {
    return {
      success: false,
      error: "Order sudah terkunci/diverifikasi sehingga komponen tidak dapat dihapus.",
    };
  }

  const currentMap = hydrateCurrentMapFromMerged(order);
  const targetComp = currentMap[componentId];
  if (!targetComp) {
    return { success: false, error: `Komponen ${componentId} tidak ditemukan pada order ini.` };
  }

  const removedName = targetComp.name;
  delete currentMap[componentId];

  // Also remove from samsatProcesses if present
  let updatedSamsatProcesses = order.samsatProcesses;
  if (updatedSamsatProcesses && updatedSamsatProcesses.some((p) => p.id === componentId)) {
    updatedSamsatProcesses = updatedSamsatProcesses.filter((p) => p.id !== componentId);
  }

  const nowIso = new Date().toISOString();
  const timelineEvent: MessengerTimelineEvent = {
    id: `tl-${Date.now()}`,
    timestamp: nowIso,
    title: `Hapus Komponen: ${removedName}`,
    note: `Komponen dihapus dari proses Samsat oleh ${user.userName}`,
    author: user.userName,
    type: "COMPONENT_UPDATE",
  };

  const existingTimeline = order.messengerTimeline || [];
  const syncUpdates = calculateComponentSyncUpdates(currentMap);

  const shouldTrackDeletedMaster = Boolean(targetComp.fromMasterConfig && !targetComp.addedManually && !targetComp.isCustom);
  const existingDeletedIds = Array.isArray((order as any).deletedMasterComponentIds)
    ? ((order as any).deletedMasterComponentIds as string[])
    : [];
  const nextDeletedIds = shouldTrackDeletedMaster
    ? Array.from(new Set([...existingDeletedIds, componentId]))
    : existingDeletedIds;

  const success = orderStore.updateOrder(orderNo, {
    messengerComponentProgress: currentMap,
    samsatProcesses: updatedSamsatProcesses,
    ...(nextDeletedIds.length > 0 ? { deletedMasterComponentIds: nextDeletedIds } : {}),
    messengerTimeline: [timelineEvent, ...existingTimeline],
    ...syncUpdates,
  } as any);

  if (success) {
    try {
      auditLog.log({
        userId: user.employeeId || "emp-messenger",
        userName: user.userName,
        userRole: toAuditRole(user.role),
        action: "DELETE",
        module: "Samsat Component",
        details: `Komponen "${removedName}" dihapus oleh ${user.userName} pada order ${orderNo}`,
        metadata: { orderNo, componentId, componentName: removedName },
      });
    } catch {}
  }

  return { success, error: success ? undefined : "Gagal menghapus komponen dari order" };
}

export const PROTECTED_ROOT_FINAL_SCALAR_FIELDS = [
  "finalBbnkb",
  "finalOpsenBbnkb",
  "finalPkb",
  "finalOpsenPkb",
  "finalSwdkllj",
  "finalDendaSwdkllj",
  "finalPenerbitanStnk",
  "finalPenerbitanTnkb",
  "finalMutasiKeluar",
  "finalMutasiMasuk",
  "finalBiayaJasa",
  "finalBiayaAntarJemput",
  "finalBiayaLainnya",
] as const;

export function stripProtectedRootFinalFields<T extends Record<string, any>>(updates: T): Partial<T> {
  const cleaned: Record<string, any> = { ...updates };
  for (const field of PROTECTED_ROOT_FINAL_SCALAR_FIELDS) {
    delete cleaned[field];
  }
  return cleaned as Partial<T>;
}

/**
 * Async persistence helpers ensuring messenger component mutations sync directly to SQLite backend
 * when authenticated while keeping synchronous callers and order.costSnapshot / original estimates untouched.
 */
async function persistMessengerComponentMutationAsync(orderNo: string): Promise<{ success: boolean; error?: string }> {
  const latest = orderStore.getOrderByNo(orderNo);
  if (!latest) return { success: false, error: `Order ${orderNo} tidak ditemukan` };
  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    try {
      const payload = stripProtectedRootFinalFields({
        messengerComponentProgress: latest.messengerComponentProgress,
        samsatProcesses: latest.samsatProcesses,
        messengerTimeline: latest.messengerTimeline,
        customCostItems: latest.customCostItems,
        ...(Array.isArray((latest as any).deletedMasterComponentIds) &&
        (latest as any).deletedMasterComponentIds.length > 0
          ? { deletedMasterComponentIds: (latest as any).deletedMasterComponentIds }
          : {}),
      });
      await orderStore.updateOrderAsync(orderNo, payload as any);
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || "Gagal menyimpan perubahan komponen ke server",
      };
    }
  }
  return { success: true };
}

export async function addSamsatComponentToOrderAsync(
  orderNo: string,
  component: {
    id?: string;
    name: string;
    category?: string;
    isCustom?: boolean;
    note?: string;
    nominal?: number;
    addedManually?: boolean;
  },
  user: UserContext
): Promise<{ success: boolean; error?: string; component?: MessengerComponentProgress }> {
  const before = orderStore.getOrderByNo(orderNo);
  const prevSnapshot = before
    ? {
        messengerComponentProgress: before.messengerComponentProgress,
        messengerTimeline: before.messengerTimeline,
        finalMutasiKeluar: before.finalMutasiKeluar,
        finalMutasiMasuk: before.finalMutasiMasuk,
        customCostItems: before.customCostItems,
      }
    : null;
  const res = addSamsatComponentToOrder(orderNo, component, user);
  if (!res.success) return res;
  const persisted = await persistMessengerComponentMutationAsync(orderNo);
  if (!persisted.success) {
    if (prevSnapshot) orderStore.updateOrder(orderNo, prevSnapshot as any);
    return { success: false, error: persisted.error };
  }
  return res;
}

export async function updateMessengerComponentAsync(
  orderNo: string,
  componentId: string,
  updates: Partial<MessengerComponentProgress>,
  user: UserContext
): Promise<{ success: boolean; error?: string }> {
  const before = orderStore.getOrderByNo(orderNo);
  const prevSnapshot = before
    ? {
        messengerComponentProgress: before.messengerComponentProgress,
        samsatProcesses: before.samsatProcesses,
        messengerTimeline: before.messengerTimeline,
        finalMutasiKeluar: before.finalMutasiKeluar,
        finalMutasiMasuk: before.finalMutasiMasuk,
        customCostItems: before.customCostItems,
      }
    : null;
  const res = updateMessengerComponent(orderNo, componentId, updates, user);
  if (!res.success) return res;
  const persisted = await persistMessengerComponentMutationAsync(orderNo);
  if (!persisted.success) {
    if (prevSnapshot) orderStore.updateOrder(orderNo, prevSnapshot as any);
    return { success: false, error: persisted.error || "Gagal menyimpan perubahan status komponen ke server." };
  }
  return res;
}

export async function updateMessengerComponentPriceAsync(
  orderNo: string,
  componentId: string,
  newActualPrice: number,
  user: UserContext,
  note?: string
): Promise<{ success: boolean; error?: string; component?: MessengerComponentProgress }> {
  const before = orderStore.getOrderByNo(orderNo);
  const prevSnapshot = before
    ? {
        messengerComponentProgress: before.messengerComponentProgress,
        messengerTimeline: before.messengerTimeline,
        finalMutasiKeluar: before.finalMutasiKeluar,
        finalMutasiMasuk: before.finalMutasiMasuk,
        customCostItems: before.customCostItems,
      }
    : null;
  const res = updateMessengerComponentPrice(orderNo, componentId, newActualPrice, user, note);
  if (!res.success) return res;
  const persisted = await persistMessengerComponentMutationAsync(orderNo);
  if (!persisted.success) {
    if (prevSnapshot) orderStore.updateOrder(orderNo, prevSnapshot as any);
    return { success: false, error: persisted.error };
  }
  return res;
}

export async function deleteSamsatComponentFromOrderAsync(
  orderNo: string,
  componentId: string,
  user: UserContext
): Promise<{ success: boolean; error?: string }> {
  const before = orderStore.getOrderByNo(orderNo);
  const prevSnapshot = before
    ? {
        messengerComponentProgress: before.messengerComponentProgress,
        samsatProcesses: before.samsatProcesses,
        deletedMasterComponentIds: (before as any).deletedMasterComponentIds,
        messengerTimeline: before.messengerTimeline,
        finalMutasiKeluar: before.finalMutasiKeluar,
        finalMutasiMasuk: before.finalMutasiMasuk,
        customCostItems: before.customCostItems,
      }
    : null;
  const res = deleteSamsatComponentFromOrder(orderNo, componentId, user);
  if (!res.success) return res;
  const persisted = await persistMessengerComponentMutationAsync(orderNo);
  if (!persisted.success) {
    if (prevSnapshot) orderStore.updateOrder(orderNo, prevSnapshot as any);
    return { success: false, error: persisted.error };
  }
  return res;
}

/**
 * Complete document pickup (Jemput Dokumen)
 * Allows optional photo proof and notes
 * Delegates to authoritative completePickupTaskAction
 */
export function completeMessengerPickup(
  orderNo: string,
  evidence: {
    photoProofUrl?: string;
    notes?: string;
    catatanKendala?: string;
    pickupChecklist?: Record<string, boolean>;
    documentChecklist?: any;
  },
  user: UserContext
): TaskActionResult {
  return completePickupTaskAction(
    orderNo,
    {
      pickupChecklist: evidence.pickupChecklist || evidence.documentChecklist,
      photoProofUrl: evidence.photoProofUrl,
      notes: evidence.notes,
    },
    user
  );
}

/**
 * Authoritative Samsat Component Completion Validation (Scope 2)
 * Synchronized with backend validateSamsatCompletion.
 */
export function validateSamsatComponents(order: OperationalOrder): {
  allowed: boolean;
  code?: string;
  error?: string;
  totalComponents: number;
  completedComponents: number;
  incompleteComponents: string[];
  unconfirmedMandatoryComponents?: string[];
} {
  return evaluateSamsatComponentValidation(order);
}

/**
 * Messenger Starts Samsat Process Action (Scope 1)
 */
export function startSamsatProcessAction(
  orderNo: string,
  user: UserContext
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  // Task A: Lifecycle Guard
  if ((order as any).isCancelled || order.currentStageName === "Dibatalkan" || (order as any).status === "Dibatalkan") {
    const err = `Order ${orderNo} sudah dibatalkan.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }
  const isSamsatStage = order.currentStep === 4 || order.currentStageName === "Proses Samsat";
  if (!isSamsatStage) {
    const err = `Order ${orderNo} berada pada tahap '${order.currentStageName}' (Step ${order.currentStep}), bukan pada tahap Proses Samsat.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user);
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  const currentCycle = (order as any).samsatCycle || 1;
  if (order.samsatStatus === "Selesai" && (order as any).samsatCompletedCycle === currentCycle) {
    const err = `Proses Samsat siklus ${currentCycle} untuk order ${orderNo} sudah selesai. Gunakan alur rollback jika perlu pembetulan loket.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  // Idempotency check: Already started
  if (
    order.samsatStatus === "Sedang Proses Samsat" ||
    order.samsatStatus === "Menuju Samsat" ||
    order.samsatStatus === "Di Lokasi Samsat"
  ) {
    return createActionResult(Promise.resolve({ success: true }), { success: true });
  }

  const applyLocal = (): { success: boolean; error?: string } => {
    const nowIso = new Date().toISOString();
    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-start-${Date.now()}`,
      timestamp: nowIso,
      title: "Mulai Proses Samsat",
      note: `Petugas ${user.userName} memulai proses pengurusan berkas di loket Samsat.`,
      author: user.userName,
      type: "STATUS_CHANGE",
    };

    const existingTimeline = order.messengerTimeline || [];
    const success = orderStore.updateOrder(orderNo, {
      samsatStatus: "Sedang Proses Samsat",
      samsatStartedAt: order.samsatStartedAt || nowIso,
      samsatJourneyStartedAt: order.samsatJourneyStartedAt || nowIso,
      messengerTimeline: [timelineEvent, ...existingTimeline],
    });

    return { success, error: success ? undefined : "Gagal memulai proses Samsat" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const existingInFlight = inFlightSamsatStart.get(orderNo);
    if (existingInFlight) {
      return createActionResult(existingInFlight);
    }

    const promise = (async () => {
      try {
        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/samsat/start`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...authHeaders,
            },
          }
        );
        if (!res.ok) {
          const apiErr = await parseApiErrorResponse(res, `Gagal memulai proses Samsat (${res.status})`);
          return { success: false, error: apiErr.message };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
        return { success: false, error: "Respons server untuk memulai proses Samsat tidak valid." };
      } catch (err: any) {
        return { success: false, error: err?.message || "Gagal menghubungi server untuk memulai proses Samsat" };
      } finally {
        inFlightSamsatStart.delete(orderNo);
      }
    })();

    inFlightSamsatStart.set(orderNo, promise);
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Complete Samsat Process (Kirim Hasil)
 * Transitions Samsat stage when all components are completed
 * Synchronized with backend Zero Free-Text Notes policy (BD-WF-01)
 */
export function completeSamsatProcess(
  orderNo: string,
  user: UserContext,
  note?: string,
  options?: { takeover?: boolean }
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = `Order ${orderNo} tidak ditemukan`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  // Task A: Lifecycle Guard
  if ((order as any).isCancelled || order.currentStageName === "Dibatalkan" || (order as any).status === "Dibatalkan") {
    const err = `Order ${orderNo} sudah dibatalkan.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }
  const isSamsatStage = order.currentStep === 4 || order.currentStageName === "Proses Samsat";
  if (!isSamsatStage) {
    const err = `Order ${orderNo} berada pada tahap '${order.currentStageName}' (Step ${order.currentStep}), bukan pada tahap Proses Samsat.`;
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user);
  if (!authCheck.allowed) {
    return createActionResult(Promise.resolve({ success: false, error: authCheck.error }), { success: false, error: authCheck.error });
  }

  const isAdminRole = user.role === "admin" || user.role === "administrator";
  const isAdminTakeover = Boolean(options?.takeover && isAdminRole);

  // Authoritative Component Validation (Scope 2) — skipped when Admin/SVP takes over explicitly
  if (!isAdminTakeover) {
    const valResult = validateSamsatComponents(order);
    if (!valResult.allowed) {
      return createActionResult(Promise.resolve({ success: false, error: valResult.error }), { success: false, error: valResult.error });
    }
  }

  const currentCycle = (order as any).samsatCycle || 1;

  // Idempotency: Already completed in current cycle
  if (order.samsatStatus === "Selesai" && (order as any).samsatCompletedCycle === currentCycle) {
    return createActionResult(Promise.resolve({ success: true }), { success: true });
  }

  const isMessenger = user.role === "kurir" || user.role === "messenger" || user.role === "courier";

  const applyLocal = (): { success: boolean; error?: string } => {
    const nowIso = new Date().toISOString();
    const currentPickupTask = (order.taskAcceptance || {})["Jemput Hasil Samsat"];
    const isSpawnedForCurrentCycle = Boolean(
      currentPickupTask && (currentPickupTask as any).cycle === currentCycle
    );

    const timelineEventsToPrepend: MessengerTimelineEvent[] = [];
    if (!isSpawnedForCurrentCycle) {
      timelineEventsToPrepend.push({
        id: `tl-spawn-pickup-c${currentCycle}-${Date.now()}`,
        timestamp: nowIso,
        title: "Tugas Otomatis: Jemput Hasil Samsat",
        note: "Sistem otomatis membuat tugas penjemputan berkas hasil Samsat ke kantor (tersedia bagi kurir).",
        author: "Sistem Otomasi",
        type: "STATUS_CHANGE",
      });
    }

    timelineEventsToPrepend.push({
      id: `tl-samsat-done-c${currentCycle}-${Date.now()}`,
      timestamp: nowIso,
      title: isAdminTakeover ? "Proses Samsat Selesai (Ambil Alih)" : "Proses Samsat Selesai (Kirim Hasil)",
      note: isMessenger
        ? "Seluruh tahapan komponen pengurusan di loket Samsat telah selesai diproses."
        : (note || "Seluruh tahapan komponen pengurusan di loket Samsat telah selesai diproses."),
      author: user.userName,
      type: "STATUS_CHANGE",
    });

    const existingTimeline = order.messengerTimeline || [];

    const existingProsesAcc = (order.taskAcceptance || {})["Proses Samsat"] || {};
    const updatedAcceptance: any = {
      ...(order.taskAcceptance || {}),
      ...(isAdminRole ? {
        ["Proses Samsat"]: {
          ...existingProsesAcc,
          status: "COMPLETED" as const,
          courierId: user.employeeId || user.userId,
          courierName: user.userName,
          completedAt: nowIso,
          takenOverBy: user.userName,
          isLocked: true,
        },
      } : {}),
      ["Jemput Hasil Samsat"]: {
        status: "PENDING" as const,
        isLocked: false,
        spawnedAt: nowIso,
        cycle: currentCycle,
      },
    };

    const localUpdates: any = {
      samsatStatus: "Selesai",
      samsatCompletedAt: nowIso,
      samsatCompletedCycle: currentCycle,
      samsatPickupStatus: order.samsatPickupStatus && order.samsatPickupStatus !== "Belum Dijadwal"
        ? order.samsatPickupStatus
        : "Belum Dijadwal",
      taskAcceptance: updatedAcceptance,
      messengerTaskNotes: isMessenger ? order.messengerTaskNotes : (note?.trim() || order.messengerTaskNotes),
      messengerTimeline: [...timelineEventsToPrepend, ...existingTimeline],
    };

    if (isAdminRole) {
      localUpdates.samsatMessenger = user.userName;
      localUpdates.samsatMessengerNama = user.userName;
      localUpdates.samsatMessengerId = user.employeeId || user.userId || order.samsatMessengerId;
      if (isAdminTakeover && Array.isArray(order.samsatProcesses)) {
        localUpdates.samsatProcesses = order.samsatProcesses.map((p: any) => ({ ...p, status: "Selesai" }));
      }
      if (isAdminTakeover && order.messengerComponentProgress && typeof order.messengerComponentProgress === "object") {
        const compCopy: Record<string, any> = {};
        for (const [k, comp] of Object.entries(order.messengerComponentProgress)) {
          compCopy[k] = { ...comp, status: "COMPLETED", completedAt: (comp as any).completedAt || nowIso, updatedBy: user.userName };
        }
        localUpdates.messengerComponentProgress = compCopy;
      }
    }

    // Update in-memory orderStore
    const success = orderStore.updateOrder(orderNo, localUpdates);

    return { success, error: success ? undefined : "Gagal menyelesaikan pengurusan Samsat" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const promise = (async () => {
      try {
        // BD-WF-01: Courier must never send note/notes to backend
        const backendPayload = isMessenger
          ? {}
          : {
              ...(note?.trim() ? { note: note.trim() } : {}),
              ...(isAdminTakeover ? { takeover: true } : {}),
            };
        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/samsat/complete`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              ...authHeaders,
            },
            body: JSON.stringify(backendPayload),
          }
        );
        if (!res.ok) {
          const errorMsg = await parseApiErrorResponse(res, `Gagal menyelesaikan pengurusan Samsat (${res.status})`);
          return { success: false, error: errorMsg };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
      } catch (err: any) {
        return { success: false, error: err?.message || "Gagal menghubungi server untuk menyelesaikan Samsat" };
      }
      return applyLocal();
    })();
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

/**
 * Release Samsat Task back to the Pool (Daftar Tugas)
 * Allows another courier to continue remaining Samsat components without resetting progress. (Requirement #7)
 */
export function releaseSamsatTaskAction(
  orderNo: string,
  user: UserContext,
  notes?: string
): TaskActionResult {
  const order = orderStore.getOrderByNo(orderNo);
  if (!order) {
    const err = "Order tidak ditemukan";
    return createActionResult(Promise.resolve({ success: false, error: err }), { success: false, error: err });
  }

  const authCheck = checkTaskOwnership(order, user, "Proses Samsat");
  if (!authCheck.allowed) {
    return createActionResult(
      Promise.resolve({ success: false, error: authCheck.error }),
      { success: false, error: authCheck.error }
    );
  }

  const applyLocal = (): { success: boolean; error?: string } => {
    const nowIso = new Date().toISOString();
    const timelineEvent: MessengerTimelineEvent = {
      id: `tl-rel-${Date.now()}`,
      timestamp: nowIso,
      title: "Tugas Samsat Diserahkan ke Tim",
      note:
        user.role === "messenger"
          ? `Kurir ${user.userName} menyimpan progres dan mengembalikan sisa pengurusan Samsat ke pool untuk dilanjutkan rekan kurir.`
          : notes || `Tugas Samsat dikembalikan ke pool antrean oleh ${user.userName}.`,
      author: user.userName,
      type: "ASSIGNMENT",
    };

    const updatedAcceptance = {
      ...(order.taskAcceptance || {}),
      ["Proses Samsat"]: {
        status: "PENDING" as const,
        isLocked: false,
        releasedAt: nowIso,
        releasedBy: user.userName,
      },
    };

    const success = orderStore.updateOrder(orderNo, {
      samsatMessenger: "Belum Ditugaskan",
      samsatMessengerNama: "Belum Ditugaskan",
      samsatMessengerId: undefined,
      messengerTaskStatus: "Belum Diambil",
      taskAcceptance: updatedAcceptance,
      messengerTimeline: [timelineEvent, ...(order.messengerTimeline || [])],
    });

    if (success) {
      try {
        auditLog.log({
          userId: user.employeeId || "emp-messenger",
          userName: user.userName,
          userRole: toAuditRole(user.role),
          action: "UPDATE",
          module: "Proses Samsat",
          details: `Tugas Samsat untuk order ${orderNo} dikembalikan ke Daftar Tugas oleh ${user.userName}`,
          metadata: { orderNo },
        });
      } catch {}
    }

    return { success, error: success ? undefined : "Gagal melepaskan tugas" };
  };

  const authHeaders = getAuthHeader();
  if (typeof fetch !== "undefined" && authHeaders.Authorization) {
    const promise = (async () => {
      try {
        const cleanNotes = user.role === "messenger" ? undefined : notes?.trim() || undefined;
        const res = await fetchWithTimeout(
          `${APP_CONFIG.apiBaseUrl}/orders/${encodeURIComponent(orderNo)}/samsat/release`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json", ...authHeaders },
            body: JSON.stringify(cleanNotes ? { notes: cleanNotes } : {}),
          }
        );
        if (!res.ok) {
          const errorMsg = await parseApiErrorResponse(res, `Gagal melepaskan tugas Samsat (${res.status})`);
          return { success: false, error: errorMsg };
        }
        const data = await res.json().catch(() => ({}));
        if (data?.data && typeof data.data === "object") {
          applyServerSnapshot(orderNo, data.data);
          return { success: true };
        }
      } catch (err: any) {
        return { success: false, error: err?.message || "Gagal menghubungi server untuk menyerahkan tugas Samsat" };
      }
      return applyLocal();
    })();
    return createActionResult(promise);
  }

  const syncResult = applyLocal();
  return createActionResult(Promise.resolve(syncResult), syncResult);
}

