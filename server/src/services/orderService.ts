/**
 * Order Domain Service
 * Admin SUN89 — Biro Jasa Management System
 */

import crypto from "node:crypto";
import { dbOrderRepository } from "../repositories/dbOrderRepository";
import { dbFinanceRepository } from "../repositories/dbFinanceRepository";
import { dbAuditRepository } from "../repositories/dbAuditRepository";
import { dbDocumentRepository } from "../repositories/dbDocumentRepository";
import { dbNotificationSettingsRepository } from "../repositories/dbNotificationSettingsRepository";
import { notificationConfigService } from "./notificationConfigService";
import { OperationalOrder, StageName, STAGES, ServiceRequirementsSnapshot } from "../../../src/domain/order/types";
import { parseDisplayDateToIso } from "../../../src/domain/order/buatOrderFormHelpers";
import { normalizeDocSlotKey } from "../../../src/domain/document/documentSlots";
import { serviceRepository, ServiceEntity } from "../repositories/dbServiceRepository";
import { dbPricingRepository } from "../repositories/dbPricingRepository";
import { normalizeVehicleCategory } from "../../../src/domain/pricing/pricingResolver";
import { isEligibleActiveSamsatComponent } from "../../../src/domain/pricing/hargaDasarHelpers";
import { dbWilayahRepository } from "../repositories/dbWilayahRepository";
import { dbPaymentMethodRepository } from "../repositories/dbPaymentMethodRepository";
import { dbPermissionRepository } from "../repositories/dbPermissionRepository";
import { dbSystemSettingsRepository } from "../repositories/dbSystemSettingsRepository";
import { buildServiceRequirementsSnapshot } from "../utils/serviceSnapshot";
import { normalizeToWibCalendarDate } from "../utils/dateNormalizer";
import { ApiError } from "../middleware/errorHandler";
import { TokenPayload } from "../utils/crypto";
import { db, runInTransaction } from "../database/db";
import { assertNoProtectedFieldViolations, normalizeOrderPayload } from "../utils/aliasNormalizer";
import { validateOrderPricingSanity } from "../utils/pricingSanityCheck";
import { resolveCanonicalActorEmployeeId } from "../utils/actorResolver";
import { resolveCanonicalSamsatCogs } from "../../../src/domain/finance/samsatCogs";
import { resolveCanonicalInvoiceProfitAndHold } from "../../../src/domain/finance/canonicalProfitEngine";
import { resolveCanonicalServiceDefinition } from "../../../src/domain/pricing/serviceRegistry";
import { generateCanonicalPaymentId, formatScopedIdempotencyKey } from "../utils/canonicalHasher";
import { financeService } from "./financeService";
import { buildInitialSamsatProcessesForOrder, syncOrderActiveSamsatComponents } from "../utils/samsatComponentSync";
import {
  evaluateSamsatComponentValidation,
  isAdminAccIdOrSkpComponent,
} from "../../../src/domain/estimation/samsatTemplateSync";
import { dbOrderCostRevisionRepository } from "../repositories/dbOrderCostRevisionRepository";
import { recordUpdateOrderCostRevisions, recordStage5VerificationRevisions } from "./costRevisionTracker";
import {
  cloneGeneralCostVariablesSnapshot,
  confirmGeneralCostVariableActual,
  reconcileGeneralCostSnapshotWithBreakdown,
  resolveGeneralCostVariableKeyFromCandidate,
  type GeneralCostVariableKey,
} from "../../../src/domain/order/generalCostVariables";

function assertNoNewInactiveSamsatComponents(
  entries: any[],
  vehicleInput?: string | null,
  existingOrder?: Partial<OperationalOrder> | null
): void {
  if (!Array.isArray(entries) || entries.length === 0) return;

  const masterItems = dbPricingRepository.getAllSamsatItems();
  const masterById = new Map(masterItems.map((m) => [m.id, m]));
  const masterByName = new Map(
    masterItems.map((m) => [String(m.name || m.namaItem || "").toLowerCase().trim(), m])
  );
  const vehicleCat = normalizeVehicleCategory(vehicleInput);

  const existingIds = new Set<string>();
  const existingNames = new Set<string>();
  if (existingOrder) {
    if (Array.isArray(existingOrder.samsatProcesses)) {
      for (const p of existingOrder.samsatProcesses) {
        if (!p) continue;
        if (p.id) existingIds.add(String(p.id).trim());
        if (p.name) existingNames.add(String(p.name).toLowerCase().trim());
      }
    }
    if (existingOrder.messengerComponentProgress && typeof existingOrder.messengerComponentProgress === "object") {
      for (const [k, cp] of Object.entries(existingOrder.messengerComponentProgress)) {
        if (!cp) continue;
        existingIds.add(String(cp.componentId || k).trim());
        if (cp.name) existingNames.add(String(cp.name).toLowerCase().trim());
      }
    }
  }

  for (const entry of entries) {
    if (!entry || entry.isCustom === true) continue;
    const rawCategory = String(entry.category || "").trim();
    if (rawCategory.toLowerCase() === "tambahan lapangan") continue;

    const itemId = String(
      entry.itemId || entry.pricingItemId || entry.componentId || entry.id || ""
    ).trim();
    const rawName = String(entry.name || "").trim();
    const normName = rawName.toLowerCase();

    const isSamsatEntry =
      rawCategory === "Samsat" ||
      rawCategory === "Komponen Samsat" ||
      rawCategory === "Mutasi Keluar" ||
      rawCategory === "Mutasi Masuk" ||
      entry.source === "HargaDasarSamsat" ||
      entry.source === "KomponenSamsat" ||
      Boolean(entry.fromMasterConfig) ||
      Boolean(entry.componentId);
    if (!isSamsatEntry) continue;

    const matchedMaster =
      (itemId ? masterById.get(itemId) : undefined) ||
      (normName ? masterByName.get(normName) : undefined);
    if (!matchedMaster) continue;

    const masterNormName = String(matchedMaster.name || matchedMaster.namaItem || "").toLowerCase().trim();
    if (
      existingOrder &&
      (existingIds.has(matchedMaster.id) ||
        (itemId && existingIds.has(itemId)) ||
        (masterNormName && existingNames.has(masterNormName)))
    ) {
      continue;
    }

    if (!isEligibleActiveSamsatComponent(matchedMaster, { vehicleType: vehicleCat })) {
      throw new ApiError(
        400,
        "COMPONENT_INACTIVE",
        `Komponen Samsat '${matchedMaster.name || matchedMaster.namaItem || matchedMaster.id}' sedang nonaktif dan tidak dapat dipilih atau ditambahkan.`
      );
    }
  }
}

function normalizeOrderDateInput(raw?: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === "-") return undefined;
  const dmy = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const iso = `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
    return normalizeToWibCalendarDate(iso) || iso;
  }
  return normalizeToWibCalendarDate(trimmed) || trimmed;
}

function normalizeStnkExpiryDate(raw?: unknown): string {
  if (raw === undefined || raw === null) return "";
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === "-") return "";
  const parsed = parseDisplayDateToIso(trimmed);
  if (parsed === null) {
    throw new ApiError(400, "VALIDATION_ERROR", "Format tanggal Masa Berlaku STNK tidak valid. Gunakan format YYYY-MM-DD atau dd/mm/yyyy.");
  }
  return parsed;
}

export const CANONICAL_SERVICES_MAP: Record<string, { id: string; nama: string }> = {
  // 1. Perpanjangan 1 Tahun
  "svc-perp-1th": { id: "svc-perp-1th", nama: "Perpanjangan 1 Tahun" },
  "perp_1thn": { id: "svc-perp-1th", nama: "Perpanjangan 1 Tahun" },
  "perpanjangan 1 tahun": { id: "svc-perp-1th", nama: "Perpanjangan 1 Tahun" },
  "tahunan": { id: "svc-perp-1th", nama: "Perpanjangan 1 Tahun" },
  "perpanjangan stnk tahunan": { id: "svc-perp-1th", nama: "Perpanjangan 1 Tahun" },
  "perpanjangan stnk": { id: "svc-perp-1th", nama: "Perpanjangan 1 Tahun" },

  // 2. Perpanjangan 5 Tahun
  "svc-perp-5th": { id: "svc-perp-5th", nama: "Perpanjangan 5 Tahun" },
  "perp_5thn": { id: "svc-perp-5th", nama: "Perpanjangan 5 Tahun" },
  "perpanjangan 5 tahun": { id: "svc-perp-5th", nama: "Perpanjangan 5 Tahun" },
  "5 tahunan": { id: "svc-perp-5th", nama: "Perpanjangan 5 Tahun" },
  "perpanjangan plat 5 tahun": { id: "svc-perp-5th", nama: "Perpanjangan 5 Tahun" },
  "ganti plat 5 tahun": { id: "svc-perp-5th", nama: "Perpanjangan 5 Tahun" },

  // 3. Mutasi Antar Samsat (legacy alias: Mutasi Asal Samsat)
  "svc-mut-asal": { id: "svc-mut-asal", nama: "Mutasi Antar Samsat" },
  "mut_asal": { id: "svc-mut-asal", nama: "Mutasi Antar Samsat" },
  "mutasi asal samsat": { id: "svc-mut-asal", nama: "Mutasi Antar Samsat" },
  "mutasi antar samsat": { id: "svc-mut-asal", nama: "Mutasi Antar Samsat" },
  "mutasi as": { id: "svc-mut-asal", nama: "Mutasi Antar Samsat" },
  "mutasi satu daerah": { id: "svc-mut-asal", nama: "Mutasi Antar Samsat" },
  "mutasi lokal": { id: "svc-mut-asal", nama: "Mutasi Antar Samsat" },

  // 4. Mutasi Luar Daerah (legacy alias: Mutasi Antar Daerah)
  "svc-mut-antar": { id: "svc-mut-antar", nama: "Mutasi Luar Daerah" },
  "mut_antar": { id: "svc-mut-antar", nama: "Mutasi Luar Daerah" },
  "mutasi antar daerah": { id: "svc-mut-antar", nama: "Mutasi Luar Daerah" },
  "mutasi luar daerah": { id: "svc-mut-antar", nama: "Mutasi Luar Daerah" },
  "mutasi ld": { id: "svc-mut-antar", nama: "Mutasi Luar Daerah" },
  "mutasi keluar daerah": { id: "svc-mut-antar", nama: "Mutasi Luar Daerah" },

  // 5. Balik Nama
  "svc-balik-nama": { id: "svc-balik-nama", nama: "Balik Nama" },
  "balik_nama": { id: "svc-balik-nama", nama: "Balik Nama" },
  "balik nama": { id: "svc-balik-nama", nama: "Balik Nama" },
  "bbn": { id: "svc-balik-nama", nama: "Balik Nama" },
  "bbn-kb": { id: "svc-balik-nama", nama: "Balik Nama" },

  // 6. Tarik Berkas
  "svc-tarik-berkas": { id: "svc-tarik-berkas", nama: "Tarik Berkas" },
  "tarik_berkas": { id: "svc-tarik-berkas", nama: "Tarik Berkas" },
  "tarik berkas": { id: "svc-tarik-berkas", nama: "Tarik Berkas" },
  "cabut berkas": { id: "svc-tarik-berkas", nama: "Tarik Berkas" },

  // 7. Duplikat STNK
  "svc-duplikat-stnk": { id: "svc-duplikat-stnk", nama: "Duplikat STNK" },
  "duplikat_stnk": { id: "svc-duplikat-stnk", nama: "Duplikat STNK" },
  "duplikat stnk": { id: "svc-duplikat-stnk", nama: "Duplikat STNK" },
  "stnk hilang": { id: "svc-duplikat-stnk", nama: "Duplikat STNK" },
};

export function resolveServiceIdentity(
  serviceIdInput?: string | null,
  layananInput?: string | null
): { serviceId: string | null; namaLayanan: string } {
  const normSvcId = (serviceIdInput || "").trim().toLowerCase();
  if (normSvcId) {
    // 1. Check database first
    const dbSvc = serviceRepository.getById(normSvcId);
    if (dbSvc) {
      return { serviceId: dbSvc.id, namaLayanan: dbSvc.nama_layanan };
    }
    // 2. Check canonical map / shared serviceRegistry
    if (CANONICAL_SERVICES_MAP[normSvcId]) {
      const match = CANONICAL_SERVICES_MAP[normSvcId];
      return { serviceId: match.id, namaLayanan: match.nama };
    }
    const defFromId = resolveCanonicalServiceDefinition(normSvcId);
    if (defFromId) {
      return { serviceId: defFromId.id, namaLayanan: defFromId.displayName };
    }
  }

  const normLayanan = (layananInput || "").trim().toLowerCase();
  if (normLayanan) {
    // Check database by name or code
    const allDb = serviceRepository.getAll();
    const dbMatch = allDb.find(
      (s) => s.nama_layanan.toLowerCase() === normLayanan || s.kode_layanan.toLowerCase() === normLayanan
    );
    if (dbMatch) {
      return { serviceId: dbMatch.id, namaLayanan: dbMatch.nama_layanan };
    }
    if (CANONICAL_SERVICES_MAP[normLayanan]) {
      const match = CANONICAL_SERVICES_MAP[normLayanan];
      return { serviceId: match.id, namaLayanan: match.nama };
    }
    const defFromName = resolveCanonicalServiceDefinition(normLayanan);
    if (defFromName) {
      return { serviceId: defFromName.id, namaLayanan: defFromName.displayName };
    }
  }

  return {
    serviceId: serviceIdInput || null,
    namaLayanan: layananInput || "Layanan Standar",
  };
}


export interface CancelOrderOptions {
  skipRefundPending?: boolean;
}

export interface SamsatValidationResult {
  allowed: boolean;
  code?: string;
  error?: string;
  totalComponents: number;
  completedComponents: number;
  incompleteComponents: string[];
}

/**
 * Authoritative Samsat Component Completion Validation
 * Gathers components from messengerComponentProgress and samsatProcesses without fragile fallback.
 * Enforces that all required components must be COMPLETED.
 * Blocks completion if any component is WAITING, IN_PROGRESS, or NOT_STARTED.
 * Blocks completion if component collection is empty, unless explicit service exemption applies.
 */
export function validateSamsatCompletion(order: OperationalOrder): SamsatValidationResult {
  return evaluateSamsatComponentValidation(order);
}

/**
 * Validates that an order is currently eligible for Samsat lifecycle processing (Step 4, Not Cancelled).
 * DEFECT-P2-01 Remediation
 */
export function assertValidSamsatStageAndStatus(order: OperationalOrder): void {
  if ((order as any).isCancelled || order.currentStageName === "Dibatalkan" || (order as any).status === "Dibatalkan") {
    throw new ApiError(400, "ORDER_CANCELLED", `Order '${order.orderNo}' sudah dibatalkan.`);
  }

  const stageList = STAGES as readonly string[];
  const currentStep = order.currentStep !== undefined
    ? Number(order.currentStep)
    : (order.currentStageName ? stageList.indexOf(order.currentStageName as any) + 1 : 0);

  const isSamsatStage = currentStep === 4 || order.currentStageName === "Proses Samsat";
  if (!isSamsatStage) {
    throw new ApiError(
      400,
      "INVALID_STAGE",
      `Order '${order.orderNo}' berada pada tahap '${order.currentStageName || "Tidak Diketahui"}' (Step ${currentStep}), bukan pada tahap Proses Samsat.`
    );
  }
}

/**
 * Validates canonical Messenger assignment identity against the order.
 * Strictly prevents generic fallbacks (EMP-MSG) or display-name spoofing.
 * Canonical Identity Contract:
 * - employeeId is authoritative primary identifier.
 * - userId is secondary account identifier.
 * - Display names (nama, userName) are NEVER used for authorization.
 * DEFECT-P2-02, Phase 3.1 & Phase 4 Canonical Remediation
 */
export function assertMessengerOwnership(
  order: OperationalOrder,
  user: TokenPayload | null | undefined,
  taskContext: "SAMSAT" | "PICKUP" | "DELIVERY" | "SAMSAT_PICKUP" | "ANY" = "ANY"
): { messengerId: string; messengerName: string } {
  if (!user) {
    throw new ApiError(401, "UNAUTHENTICATED", "Autentikasi diperlukan.");
  }
  const role = (user.role || "").toLowerCase();
  if (role === "admin" || role === "administrator") {
    const courierName = user.nama || (user as any).userName || "Petugas Operasional";
    const courierId = (user as any).employeeId || user.userId || "EMP-ADMIN";
    return { messengerId: courierId, messengerName: courierName };
  }

  if (role !== "messenger") {
    throw new ApiError(403, "FORBIDDEN", "Hanya Messenger atau Admin yang memiliki wewenang untuk tugas ini.");
  }

  const messengerId = (user as any).employeeId;
  if (!messengerId || messengerId === "EMP-MSG" || messengerId === "EMP-SAMSAT" || messengerId === "Belum Ditugaskan" || messengerId === "-") {
    throw new ApiError(403, "FORBIDDEN", "Identitas kurir tidak valid atau tidak memiliki employeeId kanonikal.");
  }
  const messengerName = user.nama || (user as any).userName || "Messenger";

  const matchesId = (idToCheck?: string) => {
    if (!idToCheck || idToCheck === "Belum Ditugaskan" || idToCheck === "-") return false;
    return idToCheck === messengerId ||
           (user.employeeId && idToCheck === user.employeeId) ||
           (user.userId && idToCheck === user.userId);
  };

  if (taskContext === "SAMSAT") {
    const assignedId = order.samsatMessengerId;
    const acceptance = order.taskAcceptance?.["Proses Samsat"];
    const isAssigned = matchesId(assignedId) || (acceptance?.isLocked && matchesId(acceptance?.courierId));
    if (!isAssigned) {
      if (!assignedId || assignedId === "Belum Ditugaskan") {
        throw new ApiError(403, "FORBIDDEN", `Tugas Samsat pada order '${order.orderNo}' masih berada di pool dan belum diambil. Ambil tugas terlebih dahulu.`);
      }
      throw new ApiError(403, "FORBIDDEN", `Akses ditolak: Tugas Samsat pada order '${order.orderNo}' ditugaskan kepada kurir lain.`);
    }
  } else if (taskContext === "PICKUP") {
    const assignedId = order.assignedMessengerId;
    const acceptance = order.taskAcceptance?.["Jemput Dokumen"];
    const isAssigned = matchesId(assignedId) || (acceptance?.isLocked && matchesId(acceptance?.courierId));
    if (!isAssigned) {
      if (!assignedId || assignedId === "Belum Ditugaskan") {
        throw new ApiError(403, "FORBIDDEN", `Tugas Penjemputan pada order '${order.orderNo}' masih berada di pool dan belum diambil. Ambil tugas terlebih dahulu.`);
      }
      throw new ApiError(403, "FORBIDDEN", `Akses ditolak: Tugas Penjemputan pada order '${order.orderNo}' bukan penugasan aktif Anda.`);
    }
  } else if (taskContext === "DELIVERY") {
    const assignedId = (order as any).deliveryMessengerId;
    const acceptance = order.taskAcceptance?.["Pengantaran Dokumen"];
    const isAssigned = matchesId(assignedId) || (acceptance?.isLocked && matchesId(acceptance?.courierId));
    if (!isAssigned) {
      if (!assignedId || assignedId === "Belum Ditugaskan") {
        throw new ApiError(403, "FORBIDDEN", `Tugas Pengantaran pada order '${order.orderNo}' masih berada di pool dan belum diambil. Ambil tugas terlebih dahulu.`);
      }
      throw new ApiError(403, "FORBIDDEN", `Akses ditolak: Tugas Pengantaran pada order '${order.orderNo}' bukan penugasan aktif Anda.`);
    }
  } else if (taskContext === "SAMSAT_PICKUP") {
    const assignedId = order.samsatPickupMessengerId;
    const acceptance = order.taskAcceptance?.["Jemput Hasil Samsat"];
    const isAssigned = matchesId(assignedId) || (acceptance?.isLocked && matchesId(acceptance?.courierId));
    if (!isAssigned) {
      if (!assignedId || assignedId === "Belum Ditugaskan") {
        throw new ApiError(403, "FORBIDDEN", `Tugas Jemput Hasil Samsat pada order '${order.orderNo}' masih berada di pool dan belum diambil. Ambil tugas terlebih dahulu.`);
      }
      throw new ApiError(403, "FORBIDDEN", `Akses ditolak: Tugas Jemput Hasil Samsat pada order '${order.orderNo}' bukan penugasan aktif Anda.`);
    }
  } else if (taskContext === "ANY") {
    const samsatAcc = order.taskAcceptance?.["Proses Samsat"];
    const pickupAcc = order.taskAcceptance?.["Jemput Dokumen"];
    const deliveryAcc = order.taskAcceptance?.["Pengantaran Dokumen"];
    const samsatPickupAcc = order.taskAcceptance?.["Jemput Hasil Samsat"];

    const isAssigned =
      matchesId(order.samsatMessengerId) ||
      matchesId(order.assignedMessengerId) ||
      matchesId((order as any).deliveryMessengerId) ||
      matchesId(order.samsatPickupMessengerId) ||
      (samsatAcc?.isLocked && matchesId(samsatAcc.courierId)) ||
      (pickupAcc?.isLocked && matchesId(pickupAcc.courierId)) ||
      (deliveryAcc?.isLocked && matchesId(deliveryAcc.courierId)) ||
      (samsatPickupAcc?.isLocked && matchesId(samsatPickupAcc.courierId));

    if (!isAssigned) {
      throw new ApiError(403, "FORBIDDEN", `Akses ditolak: Anda tidak memiliki penugasan aktif pada order '${order.orderNo}'.`);
    }
  }

  return { messengerId, messengerName };
}

/**
 * Ensures messenger callers cannot act on tasks whose acceptance record is PENDING, DECLINED, or SUPERSEDED.
 */
function assertMessengerTaskAcceptanceValid(
  order: OperationalOrder,
  taskType: string,
  user: TokenPayload
): void {
  const role = (user.role || "").toLowerCase();
  if (role !== "messenger") return;
  const acc = (order.taskAcceptance || {})[taskType];
  if (acc?.status === "SUPERSEDED") {
    throw new ApiError(400, "TASK_SUPERSEDED", `Tugas ${taskType} ini sudah tidak berlaku (superseded).`);
  }
  if (acc?.status === "DECLINED" || acc?.status === "PENDING") {
    throw new ApiError(
      403,
      "FORBIDDEN",
      `Tugas ${taskType} pada order '${order.orderNo}' belum diterima. Terima tugas terlebih dahulu.`
    );
  }
}

/**
 * Deep clones order payload non-destructively so caller's original object is never mutated.
 */
function cloneOrderPayload<T>(input: T): T {
  if (input === null || typeof input !== "object") return input;
  if (input instanceof Date) return new Date(input.getTime()) as any;
  if (input instanceof RegExp) return new RegExp(input.source, input.flags) as any;
  if (Array.isArray(input)) return input.map(cloneOrderPayload) as any;
  const copy: any = {};
  for (const key of Object.keys(input as any)) {
    copy[key] = cloneOrderPayload((input as any)[key]);
  }
  return copy;
}

/**
 * Constructs a deterministic canonical representation of the business order payload
 * for stable idempotency hashing.
 */
function buildCanonicalOrderPayload(data: any): Record<string, any> {
  return {
    customer: String(data.customer || "").trim().replace(/\s+/g, " "),
    nomorHP: String(data.nomorHP || "").trim().replace(/[\s\-\.]/g, ""),
    layanan: String(data.layanan || "").trim().toLowerCase().replace(/\s+/g, " "),
    nopol: String(data.nopol || "").trim().toUpperCase().replace(/[\s\-\.]/g, ""),
    wilayahSamsatAsal: String(data.wilayahSamsatAsal || data.samsatAsalId || data.samsat_asal_id || "").trim().toLowerCase(),
    totalEstimasi: Number(data.totalBiaya || data.totalEstimasi || data.payment?.totalBiaya || 0),
  };
}

export class OrderService {
  private orderCounter = 0;
  private idempotencyCache = new Map<string, { order: OperationalOrder; timestamp: number }>();

  constructor() {
    try {
      // 1. Scan ALL orders (including archived) to prevent counter reset
      const activeOrders = dbOrderRepository.getAllFlat(false);
      const archivedOrders = dbOrderRepository.getAllFlat(true);
      const allOrders = [...activeOrders, ...archivedOrders];
      if (allOrders.length > 0) {
        const nums = allOrders
          .map((o) => parseInt(o.orderNo.replace(/\D/g, ""), 10))
          .filter((n) => !isNaN(n));
        if (nums.length > 0) {
          this.orderCounter = Math.max(0, ...nums);
        }
      }

      // 2. Direct atomic SQLite query across all historical rows to guarantee highest sequence
      const row = db
        .prepare("SELECT COALESCE(MAX(CAST(SUBSTR(order_no, 5) AS INTEGER)), 0) AS maxSeq FROM orders")
        .get() as { maxSeq: number } | undefined;
      if (row && typeof row.maxSeq === "number" && row.maxSeq > this.orderCounter) {
        this.orderCounter = row.maxSeq;
      }
    } catch {
      // safe fallback if schema not yet initialized
    }
  }

  public getActiveOrders(): Record<StageName, OperationalOrder[]> {
    return dbOrderRepository.getActiveOrders();
  }

  public getAllFlat(archived = false): OperationalOrder[] {
    return dbOrderRepository.getAllFlat(archived);
  }

  public getAllSalesOrders(): OperationalOrder[] {
    return dbOrderRepository.getAllSalesOrders();
  }

  public getOrdersPaginated(options: {
    page?: number;
    pageSize?: number;
    archived?: boolean;
    stage?: string;
    search?: string;
  }) {
    return dbOrderRepository.getOrdersPaginated(options);
  }

  public getByOrderNo(orderNo: string): OperationalOrder {
    const order = dbOrderRepository.getByOrderNo(orderNo);
    if (!order) {
      throw new ApiError(404, "ORDER_NOT_FOUND", `Order dengan nomor '${orderNo}' tidak ditemukan.`);
    }
    return order;
  }

  private hasInitialPaymentAutoVerifyAuthority(
    user?: TokenPayload | null,
    options?: { allowBuatOrderAuthority?: boolean }
  ): boolean {
    if (!user || !user.role) return false;
    const cleanRole = String(user.role).trim().toLowerCase();
    const cleanUserId = String(user.userId || "").trim().toLowerCase();
    if (
      cleanRole === "public" ||
      cleanRole === "customer" ||
      cleanRole === "messenger" ||
      cleanUserId === "usr-public-web" ||
      cleanUserId.startsWith("public")
    ) {
      return false;
    }
    if (cleanRole === "administrator") {
      return true;
    }
    const perms = dbPermissionRepository.getByRole(cleanRole);
    if (!perms) return false;
    if (
      perms.modules?.["finance-penjualan"]?.manage === true ||
      perms.modules?.["finance-tagihan"]?.manage === true
    ) {
      return true;
    }
    if (
      options?.allowBuatOrderAuthority &&
      perms.modules?.["buat-order"]?.manage === true
    ) {
      return true;
    }
    return false;
  }

  public createOrder(
    data: any,
    user?: TokenPayload | null,
    idempotencyKey?: string,
    options?: {
      enforcePaymentVerificationAuthority?: boolean;
      allowBuatOrderAuthority?: boolean;
      autoVerifyValidInitialPayment?: boolean;
    }
  ): OperationalOrder {
    return this.createOrderWithIdempotency(data, user, idempotencyKey, options).order;
  }

  public createOrderWithIdempotency(
    rawInput: any,
    user?: TokenPayload | null,
    idempotencyKey?: string,
    options?: {
      enforcePaymentVerificationAuthority?: boolean;
      allowBuatOrderAuthority?: boolean;
      autoVerifyValidInitialPayment?: boolean;
    }
  ): { order: OperationalOrder; isExisting: boolean } {
    if (!rawInput || typeof rawInput !== "object") {
      throw new ApiError(400, "VALIDATION_ERROR", "Data order wajib berupa objek yang valid.");
    }

    // 1. Non-destructively clone the input data to preserve caller's reference
    const data = cloneOrderPayload(rawInput);

    // 2. Canonicalize incoming fields and resolve alias conflicts FIRST
    normalizeOrderPayload(data);

    // 2a. Server-side validation of initial payment amounts & snapshot consistency (MEDIUM-1)
    const validateNonNegativeFiniteAmount = (val: unknown, label: string): number | undefined => {
      if (val === undefined || val === null || val === "") return undefined;
      if (typeof val === "boolean") {
        throw new ApiError(400, "VALIDATION_ERROR", `${label} harus berupa angka yang valid.`);
      }
      const num = Number(val);
      if (!Number.isFinite(num) || num < 0) {
        throw new ApiError(400, "VALIDATION_ERROR", `${label} tidak boleh bernilai negatif atau tidak valid.`);
      }
      return Math.round(num);
    };

    const paymentInput = data.payment as Record<string, any> | undefined;
    const validatedDibayar = validateNonNegativeFiniteAmount(paymentInput?.dibayar, "Nominal pembayaran (dibayar)");
    const validatedNominalAwal = validateNonNegativeFiniteAmount(
      paymentInput?.nominalDibayarAwal,
      "Nominal pembayaran awal"
    );
    const validatedUangMasuk = validateNonNegativeFiniteAmount(
      (data as any).uangMasuk,
      "Nominal uang masuk konsumen (uangMasuk)"
    );
    const effectiveInitialPaidInput = validatedDibayar ?? validatedNominalAwal ?? validatedUangMasuk;
    if (Array.isArray(paymentInput?.paymentRecords)) {
      for (let i = 0; i < paymentInput.paymentRecords.length; i++) {
        const rec = paymentInput.paymentRecords[i];
        if (rec && rec.nominal !== undefined && rec.nominal !== null && rec.nominal !== "") {
          validateNonNegativeFiniteAmount(rec.nominal, `Nominal paymentRecords[${i}]`);
        }
      }
      if (
        paymentInput.paymentRecords.length > 0 &&
        paymentInput.paymentRecords[0]?.nominal !== undefined &&
        paymentInput.paymentRecords[0]?.nominal !== null &&
        paymentInput.paymentRecords[0]?.nominal !== "" &&
        validatedDibayar !== undefined
      ) {
        const rec0Nom = Math.round(Number(paymentInput.paymentRecords[0].nominal));
        if (rec0Nom !== validatedDibayar) {
          throw new ApiError(
            400,
            "VALIDATION_ERROR",
            "Nominal pada snapshot paymentRecords[0] tidak cocok dengan nominal dibayar."
          );
        }
      }
    }
    if (
      Boolean(paymentInput?.isPaymentVerified) &&
      validatedNominalAwal !== undefined &&
      validatedDibayar !== undefined &&
      validatedNominalAwal !== validatedDibayar
    ) {
      throw new ApiError(
        400,
        "VALIDATION_ERROR",
        "Nominal pembayaran awal tidak konsisten dengan nominal dibayar terverifikasi."
      );
    }

    // 2b. Server-side authorization guard for automatic initial payment verification
    // Customer/public actors NEVER have authority to auto-verify payments on order creation.
    const requestedAutoVerify =
      Boolean(paymentInput?.isPaymentVerified) ||
      (Array.isArray(paymentInput?.paymentRecords) &&
        paymentInput.paymentRecords.some(
          (pr: any) => String(pr?.statusVerifikasi || "").trim().toUpperCase() === "TERVERIFIKASI"
        ));
    const cleanActorRole = String(user?.role || "").trim().toLowerCase();
    const cleanActorUserId = String(user?.userId || "").trim().toLowerCase();
    const isPublicOrNonFinanceRole =
      cleanActorRole === "public" ||
      cleanActorRole === "customer" ||
      cleanActorRole === "messenger" ||
      cleanActorUserId === "usr-public-web" ||
      cleanActorUserId.startsWith("public");

    if (requestedAutoVerify) {
      if (
        isPublicOrNonFinanceRole ||
        (options?.enforcePaymentVerificationAuthority &&
          !this.hasInitialPaymentAutoVerifyAuthority(user, {
            allowBuatOrderAuthority: options?.allowBuatOrderAuthority,
          }))
      ) {
        throw new ApiError(
          403,
          "UNAUTHORIZED_PAYMENT_VERIFICATION",
          "Anda tidak memiliki kewenangan untuk memverifikasi pembayaran awal secara otomatis."
        );
      }
    }

    const resolvedKey = (idempotencyKey || data.clientRequestId || data.idempotencyKey)?.trim();
    let requestHash = "";

    if (resolvedKey) {
      const canonicalPayload = buildCanonicalOrderPayload(data);
      requestHash = crypto.createHash("sha256").update(JSON.stringify(canonicalPayload)).digest("hex");

      try {
        const scopedKey = formatScopedIdempotencyKey("CREATE_ORDER", resolvedKey);
        // 1. Primary Lookup: Look for new scoped key (CREATE_ORDER::${resolvedKey})
        let getStmt = db.prepare("SELECT key, scope, user_id, request_hash, resource_id, response_json FROM idempotency_keys WHERE key = ?");
        let record = getStmt.get(scopedKey) as { key: string; scope: string; user_id: string | null; request_hash: string; resource_id: string | null; response_json: string } | undefined;

        // 2. Dual-Read Fallback: Look for legacy unprefixed key matching CREATE_ORDER scope
        if (!record) {
          getStmt = db.prepare("SELECT key, scope, user_id, request_hash, resource_id, response_json FROM idempotency_keys WHERE key = ? AND scope = 'CREATE_ORDER'");
          record = getStmt.get(resolvedKey) as any;
        }

        if (record) {
          // Ownership verification
          if (record.user_id !== null && record.user_id !== undefined) {
            if (user?.userId && record.user_id !== user.userId) {
              throw new ApiError(403, "IDEMPOTENCY_USER_MISMATCH", "Idempotency key milik pengguna lain.");
            }
          } else {
            // Historical record with NULL user_id: non-admin callers rejected fail-closed
            const userRole = (user?.role || "").toLowerCase();
            const isAdmin = userRole === "admin" || userRole === "administrator";
            if (!isAdmin) {
              throw new ApiError(403, "IDEMPOTENCY_OWNERSHIP_UNVERIFIABLE", "Kepemilikan record historis tidak dapat diverifikasi; hubungi administrator.");
            }
          }

          if (record.request_hash !== requestHash) {
            throw new ApiError(422, "IDEMPOTENCY_CONFLICT", "Idempotency key sudah digunakan untuk permintaan order dengan data yang berbeda.");
          }
          if (record.resource_id && record.resource_id !== "IN_PROGRESS") {
            const existing = dbOrderRepository.getByOrderNo(record.resource_id);
            if (existing) {
              this.idempotencyCache.set(resolvedKey, { order: existing, timestamp: Date.now() });
              return { order: existing, isExisting: true };
            }
          }
          // If IN_PROGRESS, wait for concurrent request to finish
          if (record.resource_id === "IN_PROGRESS") {
            const startWait = Date.now();
            while (Date.now() - startWait < 3000) {
              Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
              const polled = getStmt.get(resolvedKey) as any;
              if (polled && polled.resource_id && polled.resource_id !== "IN_PROGRESS") {
                const existing = dbOrderRepository.getByOrderNo(polled.resource_id);
                if (existing) {
                  this.idempotencyCache.set(resolvedKey, { order: existing, timestamp: Date.now() });
                  return { order: existing, isExisting: true };
                }
              }
            }
          }
        } else {
          // Reserve the key atomically using SQLite PRIMARY KEY constraint
          try {
            const reserveStmt = db.prepare(`
              INSERT INTO idempotency_keys (key, scope, user_id, request_hash, resource_id, response_json, created_at)
              VALUES (?, 'CREATE_ORDER', ?, ?, 'IN_PROGRESS', '{}', datetime('now'))
            `);
            reserveStmt.run(resolvedKey, user?.userId || "usr-system", requestHash);
          } catch (reserveErr: any) {
            // Concurrent race condition: another request inserted between get and insert
            const raced = getStmt.get(resolvedKey) as any;
            if (raced) {
              if (raced.request_hash !== requestHash) {
                throw new ApiError(422, "IDEMPOTENCY_CONFLICT", "Idempotency key sudah digunakan untuk permintaan order dengan data yang berbeda.");
              }
              const startWait = Date.now();
              while (Date.now() - startWait < 3000) {
                Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
                const polled = getStmt.get(resolvedKey) as any;
                if (polled && polled.resource_id && polled.resource_id !== "IN_PROGRESS") {
                  const existing = dbOrderRepository.getByOrderNo(polled.resource_id);
                  if (existing) {
                    this.idempotencyCache.set(resolvedKey, { order: existing, timestamp: Date.now() });
                    return { order: existing, isExisting: true };
                  }
                }
              }
            }
          }
        }
      } catch (err: any) {
        if (err instanceof ApiError) throw err;
        // In case idempotency_keys table has any issue, fall back to memory / flat search safely
        if (this.idempotencyCache.has(resolvedKey)) {
          const cached = this.idempotencyCache.get(resolvedKey)!;
          const existing = dbOrderRepository.getByOrderNo(cached.order.orderNo);
          if (existing) return { order: existing, isExisting: true };
        }
      }

      // Backward compatibility fallback for legacy orders without idempotency_keys entry
      const allRecent = dbOrderRepository.getAllFlat(false);
      const legacyExisting = allRecent.find((o) => (o as any).clientRequestId === resolvedKey);
      if (legacyExisting) {
        this.idempotencyCache.set(resolvedKey, { order: legacyExisting, timestamp: Date.now() });
        return { order: legacyExisting, isExisting: true };
      }
    }

    try {
    if (!data.customer || !data.nomorHP || !data.layanan || !data.nopol) {
      throw new ApiError(400, "VALIDATION_ERROR", "Data wajib belum lengkap (customer, nomorHP, layanan, nopol).");
    }

    // Reject inactive pricing components on new (non-archived) orders at the backend layer
    if (!data.isArchived) {
      const incomingProgress =
        data.messengerComponentProgress && typeof data.messengerComponentProgress === "object"
          ? Object.values(data.messengerComponentProgress)
          : [];
      const incomingBreakdown = [
        ...(Array.isArray((data as any).costBreakdown) ? (data as any).costBreakdown : []),
        ...(Array.isArray((data as any).costSnapshot?.items) ? (data as any).costSnapshot.items : []),
        ...(Array.isArray((data as any).costSnapshot?.breakdown) ? (data as any).costSnapshot.breakdown : []),
        ...(Array.isArray(data.samsatProcesses) ? data.samsatProcesses : []),
        ...incomingProgress,
      ];
      assertNoNewInactiveSamsatComponents(incomingBreakdown, data.jenisKendaraan, null);
    }

    // Server-side Pricing Sanity & Anti-Tampering Guard
    const pricingSanity = validateOrderPricingSanity(data);
    if (!pricingSanity.isValid) {
      throw new ApiError(
        400,
        pricingSanity.errorCode || "VALIDATION_ERROR",
        pricingSanity.errorMessage || "Kalkulasi harga order tidak valid atau terindikasi manipulasi."
      );
    }

    const resolvedTanggalBerkas = normalizeOrderDateInput(
      (data as any).tanggalMasukBerkas || (data as any).tanggal_masuk_berkas
    );
    const rawInputTanggalUangMasuk = normalizeOrderDateInput(
      (data as any).tanggalUangMasuk || (data as any).tanggalBayar || (data.payment as any)?.tanggalBayar
    );
    const nowStr = new Date().toISOString();
    const isActorPermittedAutoVerify =
      !isPublicOrNonFinanceRole &&
      (!options?.enforcePaymentVerificationAuthority ||
        this.hasInitialPaymentAutoVerifyAuthority(user, {
          allowBuatOrderAuthority: options?.allowBuatOrderAuthority,
        }));
    const rawInitialPaidInput = effectiveInitialPaidInput ?? 0;
    const rawSchemeStr = String(
      data.payment?.tipePembayaran || (data as any).tipePembayaran || (data as any).skemaPembayaran || ""
    )
      .trim()
      .toLowerCase();
    const isBayarAwalInput =
      rawSchemeStr === "bayar di awal" ||
      rawSchemeStr === "bayar awal" ||
      (rawInitialPaidInput > 0 && rawSchemeStr !== "bayar di akhir" && rawSchemeStr !== "bayar nanti");
    const shouldServerAutoVerify =
      Boolean(options?.autoVerifyValidInitialPayment) && isBayarAwalInput && rawInitialPaidInput > 0;
    const isInitialPaymentVerified =
      rawInitialPaidInput > 0 &&
      isActorPermittedAutoVerify &&
      (Boolean(data.payment?.isPaymentVerified) || shouldServerAutoVerify);
    const resolvedTanggalUangMasuk = isInitialPaymentVerified
      ? (rawInputTanggalUangMasuk || (rawInitialPaidInput > 0 ? (normalizeToWibCalendarDate(nowStr) || nowStr.split("T")[0]) : undefined))
      : undefined;
    const resolvedTanggalUangKeluar = normalizeOrderDateInput(
      (data as any).tanggalPengeluaranSamsat || (data as any).tanggalUangKeluar
    );

    const parsePeriodMMYY = (dateVal?: string): string => {
      if (!dateVal) {
        const d = new Date();
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const yy = String(d.getFullYear()).slice(-2);
        return `${mm}${yy}`;
      }
      const iso = dateVal.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
      if (iso) {
        const yy = iso[1].slice(-2);
        const mm = iso[2].padStart(2, "0");
        return `${mm}${yy}`;
      }
      const slash = dateVal.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
      if (slash) {
        const mm = slash[2].padStart(2, "0");
        const yy = slash[3].slice(-2);
        return `${mm}${yy}`;
      }
      const d = new Date(dateVal);
      if (!isNaN(d.getTime())) {
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const yy = String(d.getFullYear()).slice(-2);
        return `${mm}${yy}`;
      }
      const dNow = new Date();
      return `${String(dNow.getMonth() + 1).padStart(2, "0")}${String(dNow.getFullYear()).slice(-2)}`;
    };

    const targetMMYY = parsePeriodMMYY(resolvedTanggalBerkas || nowStr);

    // BD-FIN-03: Strip & Ignore client-provided invoice numbers
    if (data.noInvoice !== undefined || (data.payment && (data.payment as any).invoiceNo !== undefined)) {
      console.warn(`[SSoT INVOICE] Client-provided invoice number ignored. Authoritative backend number will be generated.`);
    }

    let orderNo = (data.orderNo || "").trim();
    const orderPattern = new RegExp(`^ORD-${targetMMYY}-\\d+$`);
    let isTaken = false;
    if (orderNo && orderPattern.test(orderNo)) {
      try {
        const existing = db.prepare("SELECT 1 FROM orders WHERE order_no = ?").get(orderNo);
        if (existing) isTaken = true;
      } catch {
        // safe fallback
      }
    }
    if (isTaken && (data as any).rejectDuplicateOrder) {
      throw new ApiError(409, "DUPLICATE_RECORD", `Nomor order '${orderNo}' sudah terdaftar.`);
    }

    // Preliminary tentative numbering for pre-transaction structure assembly
    let preliminaryOrderNo = orderNo;
    if (!preliminaryOrderNo || !orderPattern.test(preliminaryOrderNo) || isTaken) {
      let maxSeq = 0;
      try {
        const orderRows = db.prepare("SELECT order_no FROM orders WHERE order_no GLOB ?").all(`ORD-${targetMMYY}-*`) as { order_no: string }[];
        for (const r of orderRows) {
          const m = r.order_no.match(new RegExp(`^ORD-${targetMMYY}-(\\d+)$`));
          if (m) {
            const seq = parseInt(m[1], 10);
            if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
          }
        }
      } catch {}
      preliminaryOrderNo = `ORD-${targetMMYY}-${String(maxSeq + 1).padStart(3, "0")}`;
    }

    const preliminaryParts = preliminaryOrderNo.split("-");
    const preliminarySuffix = preliminaryParts.length >= 3 ? preliminaryParts[2] : "001";
    const matchingInvoiceNo = `INV-${targetMMYY}-${preliminarySuffix}`;
    let resolvedNoInvoice = matchingInvoiceNo;

    const resolvedMetodeLayanan = data.metodeLayanan || data.costSnapshot?.metodeLayanan || "Antar Jemput";
    const isArchivedDirectStep8 = Boolean(data.isArchived) && Number(data.currentStep) === 8;
    const isDatangLangsung = !isArchivedDirectStep8 && /datang\s*langsung/i.test(String(resolvedMetodeLayanan));
    const normalizedMetodeLayanan = isDatangLangsung ? "Datang Langsung" : resolvedMetodeLayanan;
    const initialStep = isDatangLangsung ? 3 : 1;
    const initialStageName: StageName = isDatangLangsung ? "Verifikasi Dokumen" : "Verifikasi";

    const resolvedStatusPengerjaan = data.salesSnapshotStatus || data.statusPengerjaan;

    // Service Validation & Canonical Resolution (Phase B)
    const rawServiceId = (data as any).service_id || (data as any).serviceId;
    let masterService: ServiceEntity | undefined = undefined;

    if (rawServiceId && String(rawServiceId).trim()) {
      const cleanId = String(rawServiceId).trim();
      masterService = serviceRepository.getById(cleanId);
      if (!masterService) {
        throw new ApiError(400, "INVALID_SERVICE", `Layanan dengan ID '${cleanId}' tidak ditemukan di database.`);
      }
      if (Number(masterService.status_aktif) !== 1) {
        throw new ApiError(400, "SERVICE_INACTIVE", `Layanan '${masterService.nama_layanan}' sedang nonaktif dan tidak dapat digunakan untuk order baru.`);
      }
    } else {
      const resolvedSvc = resolveServiceIdentity(null, data.layanan);
      if (resolvedSvc.serviceId) {
        masterService = serviceRepository.getById(resolvedSvc.serviceId);
      }
      if (!masterService && data.layanan) {
        masterService = serviceRepository.getByKode(data.layanan) ||
          serviceRepository.getAll().find((s) => s.nama_layanan.toLowerCase() === String(data.layanan).toLowerCase());
      }
    }

    const resolvedLayanan = masterService ? masterService.nama_layanan : (data.layanan || "Layanan Standar");
    const resolvedServiceId = masterService ? masterService.id : (rawServiceId || null);

    const ssotDefaultSamsatWilayah =
      dbSystemSettingsRepository.getStringSetting("default_samsat_wilayah").value || "Jakarta Timur";

    // Samsat Asal Validation & Canonical Resolution (Phase C)
    const rawSamsatAsalId = (data as any).samsat_asal_id || (data as any).samsatAsalId;
    let resolvedSamsatAsalId: string | null = null;
    let resolvedSamsatAsal: string =
      (data as any).samsat_asal || (data as any).samsatAsal || data.wilayahSamsatAsal || ssotDefaultSamsatWilayah;

    if (rawSamsatAsalId && String(rawSamsatAsalId).trim()) {
      const cleanAsalId = String(rawSamsatAsalId).trim();
      const officeAsal = dbWilayahRepository.getSamsatOfficeById(cleanAsalId);
      if (!officeAsal) {
        throw new ApiError(400, "INVALID_SAMSAT", `Samsat Asal dengan ID '${cleanAsalId}' tidak ditemukan di database.`);
      }
      if (Number(officeAsal.status_aktif) === 0) {
        throw new ApiError(400, "SAMSAT_INACTIVE", `Samsat Asal '${officeAsal.name}' sedang nonaktif.`);
      }
      resolvedSamsatAsalId = officeAsal.id;
      resolvedSamsatAsal = officeAsal.wilayah || officeAsal.name;
    } else if (resolvedSamsatAsal) {
      const allOffices = dbWilayahRepository.getAllSamsatOffices();
      const matched = allOffices.find(
        (o) => o.wilayah.toLowerCase() === resolvedSamsatAsal.toLowerCase() || o.name.toLowerCase() === resolvedSamsatAsal.toLowerCase()
      );
      if (matched) {
        resolvedSamsatAsalId = matched.id;
      }
    }

    // Samsat Tujuan Validation & Canonical Resolution (Phase C)
    const requiresSamsatTujuan = masterService
      ? Number(masterService.memerlukan_samsat_tujuan) === 1
      : resolvedLayanan.toLowerCase().includes("mutasi");

    const rawSamsatTujuanId = (data as any).samsat_tujuan_id || (data as any).samsatTujuanId;
    let resolvedSamsatTujuanId: string = "-";
    let resolvedSamsatTujuan: string = (data as any).samsat_tujuan || (data as any).samsatTujuan || data.wilayahSamsatTujuan || "-";

    if (requiresSamsatTujuan) {
      if (rawSamsatTujuanId && rawSamsatTujuanId !== "-") {
        const cleanTujuanId = String(rawSamsatTujuanId).trim();
        const officeTujuan = dbWilayahRepository.getSamsatOfficeById(cleanTujuanId);
        if (!officeTujuan) {
          throw new ApiError(400, "INVALID_SAMSAT", `Samsat Tujuan dengan ID '${cleanTujuanId}' tidak ditemukan di database.`);
        }
        if (Number(officeTujuan.status_aktif) === 0) {
          throw new ApiError(400, "SAMSAT_INACTIVE", `Samsat Tujuan '${officeTujuan.name}' sedang nonaktif.`);
        }
        resolvedSamsatTujuanId = officeTujuan.id;
        resolvedSamsatTujuan = officeTujuan.wilayah || officeTujuan.name;
      } else if (resolvedSamsatTujuan && resolvedSamsatTujuan !== "-") {
        const allOffices = dbWilayahRepository.getAllSamsatOffices();
        const matched = allOffices.find(
          (o) => o.wilayah.toLowerCase() === resolvedSamsatTujuan.toLowerCase() || o.name.toLowerCase() === resolvedSamsatTujuan.toLowerCase()
        );
        if (matched) {
          resolvedSamsatTujuanId = matched.id;
        }
      }
    }

    // Payment Method Validation (Phase F)
    const incomingPaymentMethod =
      data.payment?.metodePembayaran || data.metodePembayaran || (data as any).metodePembayaranMasuk;
    const paymentScheme =
      data.payment?.tipePembayaran ||
      data.tipePembayaran ||
      (data as any).skemaPembayaran ||
      "Bayar di Akhir";
    const initialPaidAmount = rawInitialPaidInput;
    if (!incomingPaymentMethod && options?.autoVerifyValidInitialPayment && initialPaidAmount > 0 && !data.isArchived) {
      const hasPmIdOrBank = Boolean(
        (data.payment as any)?.paymentMethodId ||
          (data as any)?.paymentMethodId ||
          (data as any)?.paymentMethodIdMasuk ||
          (data.payment as any)?.namaBank ||
          (data as any)?.bankUangMasuk
      );
      if (!hasPmIdOrBank) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "Metode pembayaran atau rekening tujuan wajib dipilih untuk pembayaran awal Data Penjualan."
        );
      }
    }
    if (incomingPaymentMethod && typeof incomingPaymentMethod === "string") {
      const cleanPm = incomingPaymentMethod.trim();
      const isCashOrDeferred =
        (cleanPm === "-" && initialPaidAmount <= 0) ||
        cleanPm === "Tunai" ||
        cleanPm === "Cash" ||
        cleanPm.includes("Cash") ||
        cleanPm.includes("Bayar di Akhir") ||
        cleanPm === "Konfirmasi Admin / Tunai" ||
        cleanPm === "Tunai / Konfirmasi Admin" ||
        (cleanPm === "Transfer Bank" && paymentScheme === "Bayar di Akhir" && initialPaidAmount <= 0);
      if (!isCashOrDeferred) {
        const activePms = dbPaymentMethodRepository.getActive();
        const allPms = dbPaymentMethodRepository.getAll();
        const bankHint = String(
          (data.payment as any)?.namaBank || (data as any).bankUangMasuk || ""
        ).trim().toLowerCase();

        const isGenericTransfer =
          cleanPm.toLowerCase() === "transfer bank" && (!bankHint || bankHint === "-" || bankHint === "lainnya");
        const matchesPm = (m: any) => {
          const sameMethod = m.nama_metode.toLowerCase() === cleanPm.toLowerCase();
          if (bankHint && bankHint !== "-" && bankHint !== "lainnya") {
            return Boolean(m.bank && m.bank.toLowerCase() === bankHint);
          }
          if (isGenericTransfer) {
            return (
              sameMethod ||
              m.nama_metode.toLowerCase().startsWith("transfer ") ||
              Boolean(m.bank && !/^(tunai|cash|qris|-)$/i.test(m.bank.trim()))
            );
          }
          return sameMethod || Boolean(m.bank && cleanPm.toLowerCase().includes(m.bank.toLowerCase()));
        };

        const pmMatched = activePms.find(matchesPm);
        const inactiveMatch = !pmMatched
          ? allPms.find((m) => matchesPm(m) && m.status === "Nonaktif")
          : undefined;
        if (inactiveMatch) {
          throw new ApiError(400, "PAYMENT_METHOD_INACTIVE", `Metode pembayaran '${incomingPaymentMethod}' sedang nonaktif.`);
        }
        if (!pmMatched) {
          throw new ApiError(400, "PAYMENT_METHOD_INACTIVE", `Metode pembayaran '${incomingPaymentMethod}' tidak valid atau sedang nonaktif.`);
        }
      }
    }

    let serviceRequirementsSnapshot: ServiceRequirementsSnapshot | undefined = undefined;
    if (masterService) {
      if (typeof (masterService.requirements as any) === "string") {
        try {
          const parsed = JSON.parse(masterService.requirements as any);
          if (!Array.isArray(parsed)) {
            throw new ApiError(500, "MALFORMED_SERVICE_REQUIREMENTS", `Persyaratan dokumen master layanan '${masterService.nama_layanan}' tidak valid.`);
          }
        } catch {
          throw new ApiError(500, "MALFORMED_SERVICE_REQUIREMENTS", `Persyaratan dokumen master layanan '${masterService.nama_layanan}' tidak valid.`);
        }
      }
      serviceRequirementsSnapshot = buildServiceRequirementsSnapshot(masterService, nowStr);
    }

    const isExplicitZeroOrder = Boolean(
      (data as any).isExplicitZero ||
      (data as any).costSnapshot?.isExplicitZero
    );
    const isDeferredScheme = rawSchemeStr === "bayar di akhir" || rawSchemeStr === "bayar nanti";
    const authoritativeStatusPembayaran = !isInitialPaymentVerified
      ? (rawInitialPaidInput === 0 &&
         (data.payment?.statusPembayaran === "Belum Bayar" ||
          data.payment?.statusPembayaran === "Belum Lunas")
          ? data.payment.statusPembayaran
          : "Belum Lunas")
      : (rawInitialPaidInput > pricingSanity.resolvedTotalBiaya && pricingSanity.resolvedTotalBiaya > 0
          ? "Kelebihan Bayar"
          : rawInitialPaidInput >= pricingSanity.resolvedTotalBiaya &&
              (pricingSanity.resolvedTotalBiaya > 0 || isExplicitZeroOrder)
          ? "Lunas"
          : rawInitialPaidInput > 0
          ? "Kurang Bayar"
          : "Belum Lunas");

    const newOrder: OperationalOrder = {
      orderNo,
      ...(resolvedKey ? { clientRequestId: resolvedKey } : {}),
      customer: data.customer,
      nomorHP: data.nomorHP,
      layanan: resolvedLayanan,
      serviceId: resolvedServiceId || undefined,
      service_id: resolvedServiceId || undefined,
      tanggalMasukBerkas: resolvedTanggalBerkas,
      tanggal_masuk_berkas: resolvedTanggalBerkas,
      wilayahSamsatAsal: resolvedSamsatAsal,
      samsat_asal: resolvedSamsatAsal,
      wilayahSamsatTujuan: resolvedSamsatTujuan,
      samsat_tujuan: resolvedSamsatTujuan,
      samsatAsalId: resolvedSamsatAsalId || undefined,
      samsat_asal_id: resolvedSamsatAsalId || undefined,
      samsatTujuanId: resolvedSamsatTujuanId,
      samsat_tujuan_id: resolvedSamsatTujuanId,
      metodeLayanan: normalizedMetodeLayanan,
      serviceRequirementsSnapshot,
      currentStep: isDatangLangsung ? 3 : (data.currentStep !== undefined ? data.currentStep : initialStep),
      currentStageName: isDatangLangsung ? "Verifikasi Dokumen" : (data.currentStageName || initialStageName),
      pickupCompleted: isDatangLangsung ? true : (data.pickupCompleted ?? false),
      isScheduled: isDatangLangsung ? true : (data.isScheduled ?? false),
      messenger: isDatangLangsung ? "Datang Langsung (Loket)" : (data.messenger || "Belum Ditugaskan"),
      messengerTaskStatus: isDatangLangsung ? "Dokumen Sudah Tersedia" : data.messengerTaskStatus,
      catatanPenjadwalan: isDatangLangsung ? "Klien datang langsung ke loket kantor (Tanpa penjemputan kurir)" : data.catatanPenjadwalan,
      tanggalJemput: isDatangLangsung ? (normalizeToWibCalendarDate(nowStr) || nowStr.split("T")[0]) : data.tanggalJemput,
      ...(isDatangLangsung
        ? {
            messengerTimeline: (data as any).messengerTimeline || [
              {
                id: `tl-dl-${Date.now()}`,
                timestamp: nowStr,
                status: "Dokumen Sudah Tersedia",
                title: "Stage 1 & Stage 2 Dilewati Otomatis (Datang Langsung)",
                description:
                  "Metode pengurusan Datang Langsung (Offline / Loket): Stage 1 (Verifikasi Order Baru) & Stage 2 (Penjadwalan) dilewati otomatis menuju Stage 3 (Verifikasi Dokumen).",
                actor: user?.nama || "Sistem SUN89",
              },
            ],
          }
        : {}),
      catatanOrder: data.catatanOrder || (isDatangLangsung ? "Order Datang Langsung ke Loket (Stage 1 & 2 dilewati otomatis)." : "Order baru dibuat dari API Buat Order."),
      createdAt: normalizeOrderDateInput((data as any).createdAt) || normalizeToWibCalendarDate(nowStr) || nowStr.split("T")[0],

      namaPemilik: data.namaPemilik ? String(data.namaPemilik).trim() : "",
      kepemilikanKendaraan: data.statusKepemilikan || data.kepemilikanKendaraan || "Pribadi",
      statusKepemilikan: data.statusKepemilikan || data.kepemilikanKendaraan || "Pribadi",
      jenisKendaraan: data.jenisKendaraan || "Mobil",
      tahunKendaraan: data.tahunKendaraan || new Date().getFullYear(),
      nopol: data.nopol,
      pkbBerlakuSd: data.pkbBerlakuSd || "",
      masaBerlakuStnk: normalizeStnkExpiryDate((data as any).masaBerlakuStnk ?? (data as any).masa_berlaku_stnk),
      tahunPajak: data.tahunPajak || String(new Date().getFullYear()),
      bulanPajak: data.bulanPajak || "Januari",
      nominalPkbTerakhir: data.nominalPkbTerakhir ?? 0,
      nominalSwdkllj: data.nominalSwdkllj ?? data.costSnapshot?.swdkllj ?? 0,
      ...((data as any).njkb !== undefined || (data.costSnapshot as any)?.njkb !== undefined
        ? { njkb: Number((data as any).njkb ?? (data.costSnapshot as any)?.njkb ?? 0) }
        : {}),
      kodePromo: data.kodePromo || "",

      pkb: data.pkb !== undefined ? Number(data.pkb) : 0,
      swdkllj: data.swdkllj !== undefined ? Number(data.swdkllj) : 0,
      dendaSwdkllj: Number(data.dendaSwdkllj ?? 0),
      ...((data as any).bbnkb !== undefined || (data.costSnapshot as any)?.bbnkb !== undefined
        ? { bbnkb: Number((data as any).bbnkb ?? (data.costSnapshot as any)?.bbnkb ?? 0) }
        : {}),
      ...((data as any).opsenBbnkb !== undefined || (data.costSnapshot as any)?.opsenBbnkb !== undefined
        ? { opsenBbnkb: Number((data as any).opsenBbnkb ?? (data.costSnapshot as any)?.opsenBbnkb ?? 0) }
        : {}),
      ...((data as any).opsenPkb !== undefined || (data.costSnapshot as any)?.opsenPkb !== undefined
        ? { opsenPkb: Number((data as any).opsenPkb ?? (data.costSnapshot as any)?.opsenPkb ?? 0) }
        : {}),
      ...((data as any).penerbitanStnk !== undefined || (data.costSnapshot as any)?.penerbitanStnk !== undefined
        ? { penerbitanStnk: Number((data as any).penerbitanStnk ?? (data.costSnapshot as any)?.penerbitanStnk ?? 0) }
        : {}),
      ...((data as any).penerbitanTnkb !== undefined || (data.costSnapshot as any)?.penerbitanTnkb !== undefined
        ? { penerbitanTnkb: Number((data as any).penerbitanTnkb ?? (data.costSnapshot as any)?.penerbitanTnkb ?? 0) }
        : {}),
      biayaSamsat: pricingSanity.resolvedBiayaSamsat,
      uangKeluar: pricingSanity.resolvedBiayaSamsat,
      ...((data as any).isExplicitZero !== undefined ? { isExplicitZero: Boolean((data as any).isExplicitZero) } : {}),
      biayaJasa: pricingSanity.resolvedBiayaJasa,
      biayaAntarJemput: Number(data.biayaAntarJemput ?? 0),
      biayaLainnya: Math.max(0, Number((data as any).biayaLainnya ?? (data as any).biaya_lainnya ?? data.costSnapshot?.biayaLainnya ?? 0) || 0),
      ...((data as any).keteranganBiayaLainnya || data.costSnapshot?.keteranganBiayaLainnya
        ? { keteranganBiayaLainnya: String((data as any).keteranganBiayaLainnya || data.costSnapshot?.keteranganBiayaLainnya).trim() }
        : {}),
      totalEstimasi: pricingSanity.resolvedTotalBiaya,
      namaPenerimaKeluar: (data.namaRekeningKeluar || data.namaPenerimaKeluar || data.namaPemilikRekeningKeluar || "").trim(),
      namaRekeningKeluar: (data.namaRekeningKeluar || data.namaPenerimaKeluar || data.namaPemilikRekeningKeluar || "").trim(),
      namaPemilikRekeningKeluar: (data.namaRekeningKeluar || data.namaPenerimaKeluar || data.namaPemilikRekeningKeluar || "").trim(),
      bankUangKeluar: data.bankUangKeluar || "",
      metodePembayaranKeluar: data.metodePembayaranKeluar || "",
      tanggalPengeluaranSamsat: resolvedTanggalUangKeluar || "",
      ...({ tanggalUangKeluar: resolvedTanggalUangKeluar || "" } as any),
      tanggalUangMasuk: resolvedTanggalUangMasuk || "",
      metodePembayaranMasuk: (data as any).metodePembayaranMasuk || "",
      bankUangMasuk: (data as any).bankUangMasuk || "",
      noRekeningMasuk: (data as any).noRekeningMasuk || (data as any).noRekeningPengirim || "",
      namaRekeningMasuk: (data as any).namaRekeningMasuk || "",
      ...((data as any).paymentMethodIdMasuk ? { paymentMethodIdMasuk: (data as any).paymentMethodIdMasuk } : {}),
      ...((data as any).paymentMethodIdKeluar ? { paymentMethodIdKeluar: (data as any).paymentMethodIdKeluar } : {}),
      stafPengirim: (data as any).stafPengirim || "",
      namaPenerima: (data as any).namaPenerima || (data.namaRekeningKeluar || data.namaPenerimaKeluar || data.namaPemilikRekeningKeluar || "").trim(),
      noRekeningPengirim: (data as any).noRekeningPengirim || (data as any).noRekeningMasuk || "",
      noRekeningPenerima: (data as any).noRekeningKeluar || (data as any).noRekeningPenerima || "",
      noRekeningKeluar: (data as any).noRekeningKeluar || (data as any).noRekeningPenerima || "",

      ...(resolvedStatusPengerjaan ? { salesSnapshotStatus: resolvedStatusPengerjaan, statusPengerjaan: resolvedStatusPengerjaan } : {}),
      ...(resolvedNoInvoice !== undefined ? { noInvoice: resolvedNoInvoice } : {}),
      ...((data as any).mutationType !== undefined ? { mutationType: (data as any).mutationType } : {}),
      ...((data as any).jenisMutasi !== undefined ? { jenisMutasi: (data as any).jenisMutasi } : {}),
      ...((data as any).alamat !== undefined ? { alamat: (data as any).alamat } : {}),
      ...(data.tandaTerima !== undefined ? { tandaTerima: data.tandaTerima } : {}),
      ...((data as any).nomorTandaTerima !== undefined ? { nomorTandaTerima: (data as any).nomorTandaTerima } : {}),
      ...(data.ttbBPKB !== undefined ? { ttbBPKB: data.ttbBPKB } : {}),
      ...((data as any).nomorTTBBPKB !== undefined ? { nomorTTBBPKB: (data as any).nomorTTBBPKB } : {}),
      ...(data.statusBPKB !== undefined ? { statusBPKB: data.statusBPKB } : {}),
      ...(data.bpkb !== undefined ? { bpkb: data.bpkb } : {}),
      ...((data as any).dokumenBPKB !== undefined ? { dokumenBPKB: (data as any).dokumenBPKB } : {}),
      ...((data as any).keteranganDokumenBPKB !== undefined ? { keteranganDokumenBPKB: (data as any).keteranganDokumenBPKB } : {}),
      ...(data.isArchived !== undefined ? { isArchived: data.isArchived } : {}),

      alamatPenjemputan: data.alamatPenjemputan || {
        kota: data.wilayahSamsatAsal || ssotDefaultSamsatWilayah,
        kecamatan: "",
        kelurahan: "",
        detail: "Alamat penjemputan belum diisi",
        rtRw: "",
        nomor: "",
        landmark: "",
      },
      alamatPengantaran: data.alamatPengantaran || {
        kota: data.wilayahSamsatAsal || ssotDefaultSamsatWilayah,
        kecamatan: "",
        kelurahan: "",
        detail: "Alamat pengantaran belum diisi",
        rtRw: "",
        nomor: "",
        landmark: "",
      },

      clientDocuments: data.clientDocuments || (
        serviceRequirementsSnapshot?.requirements?.length
          ? Object.fromEntries(
              serviceRequirementsSnapshot.requirements.map((r, idx) => [
                normalizeDocSlotKey(r.label || r.id, idx),
                {
                  name: "",
                  status: "Belum Diunggah",
                  isOptional: r.required === false || /\(jika ada\)|opsional/i.test(r.label),
                },
              ])
            )
          : {}
      ),

      samsatProcesses: (() => {
        const sanitizedExplicit = Array.isArray(data.samsatProcesses)
          ? data.samsatProcesses.filter((p: any) => !isAdminAccIdOrSkpComponent(p))
          : [];
        if (sanitizedExplicit.length > 0) {
          return sanitizedExplicit;
        }
        return buildInitialSamsatProcessesForOrder(
          {
            serviceId: resolvedServiceId || undefined,
            service_id: resolvedServiceId || undefined,
            layanan: resolvedLayanan,
            wilayahSamsatAsal: resolvedSamsatAsal,
            wilayahSamsatTujuan: resolvedSamsatTujuan,
            samsatAsalId: resolvedSamsatAsalId || undefined,
            samsatTujuanId: resolvedSamsatTujuanId,
            jenisKendaraan: data.jenisKendaraan || "Mobil",
            ...((data as any).mutationType ? { mutationType: (data as any).mutationType } : {}),
            ...((data as any).jenisMutasi ? { jenisMutasi: (data as any).jenisMutasi } : {}),
            ...((data as any).generalCostVariables || (data.costSnapshot as any)?.generalCostVariables
              ? {
                  generalCostVariables:
                    (data as any).generalCostVariables || (data.costSnapshot as any)?.generalCostVariables,
                }
              : {}),
          } as any,
          data.costBreakdown || data.costSnapshot?.breakdown
        );
      })(),

      payment: {
        ...(data.payment || {}),
        tipePembayaran:
          data.payment?.tipePembayaran ||
          data.tipePembayaran ||
          (data as any).skemaPembayaran ||
          (rawInitialPaidInput > 0 ? "Bayar di Awal" : "Bayar di Akhir"),
        metodePembayaran:
          data.payment?.metodePembayaran !== undefined
            ? data.payment.metodePembayaran
            : data.metodePembayaran !== undefined
            ? data.metodePembayaran
            : (data as any).metodePembayaranMasuk !== undefined
            ? (data as any).metodePembayaranMasuk
            : (data.payment?.tipePembayaran || data.tipePembayaran || (data as any).skemaPembayaran || "Bayar di Akhir") === "Bayar di Akhir" &&
              !(rawInitialPaidInput > 0)
            ? ""
            : "Transfer Bank",
        totalBiaya: pricingSanity.resolvedTotalBiaya,
        totalEstimasi: pricingSanity.resolvedTotalBiaya,
        dibayar: isInitialPaymentVerified ? rawInitialPaidInput : 0,
        nominalDibayarAwal:
          isDeferredScheme && !isPublicOrNonFinanceRole
            ? 0
            : data.payment?.nominalDibayarAwal !== undefined
            ? Number(data.payment.nominalDibayarAwal)
            : rawInitialPaidInput,
        kurang: Math.max(
          0,
          pricingSanity.resolvedTotalBiaya -
            (isInitialPaymentVerified ? rawInitialPaidInput : 0)
        ),
        overpayment:
          pricingSanity.resolvedTotalBiaya > 0
            ? Math.max(
                0,
                (isInitialPaymentVerified ? rawInitialPaidInput : 0) -
                  pricingSanity.resolvedTotalBiaya
              )
            : 0,
        statusPembayaran: authoritativeStatusPembayaran,
        isPaymentVerified: isInitialPaymentVerified,
        invoiceNo: resolvedNoInvoice !== undefined ? resolvedNoInvoice : `INV-${orderNo}`,
        ...(resolvedTanggalUangMasuk ? { tanggalBayar: resolvedTanggalUangMasuk } : {}),
      },

      rekapDocuments: Array.isArray(data.rekapDocuments) ? data.rekapDocuments : [],
      costSnapshot: data.costSnapshot,
      costBreakdown: data.costBreakdown,
      ...((data as any).generalCostVariables || (data.costSnapshot as any)?.generalCostVariables
        ? { generalCostVariables: (data as any).generalCostVariables || (data.costSnapshot as any)?.generalCostVariables }
        : {}),
      estimationResult: data.estimationResult,
      ...(data.costCompletenessStatus !== undefined ? { costCompletenessStatus: data.costCompletenessStatus } : {}),
      ...(data.isCostVerified !== undefined ? { isCostVerified: data.isCostVerified } : {}),
      ...((data as any).costVerificationStatus !== undefined ? { costVerificationStatus: (data as any).costVerificationStatus } : {}),
      ...((data as any).costClassification !== undefined ? { costClassification: (data as any).costClassification } : {}),
      ...((data as any).isDraftEstimate !== undefined ? { isDraftEstimate: Boolean((data as any).isDraftEstimate) } : {}),
    };

    // Phase 4B Batch 2B Step B & Final Snapshot: Canonical Payment Identity & Frozen Snapshot for initial downpayment (Path 1)
    const existingRecords = newOrder.payment?.paymentRecords as any[] | undefined;
    const hasExistingRecords = Array.isArray(existingRecords) && existingRecords.length > 0;
    const hasInitialPaymentAmount =
      Number(newOrder.payment?.nominalDibayarAwal) > 0 || Number(newOrder.payment?.dibayar) > 0;
    const isAutoVerifiedCreation = Boolean(newOrder.payment?.isPaymentVerified) && hasInitialPaymentAmount;
    const hasInitialDownpayment =
      hasInitialPaymentAmount &&
      (newOrder.payment?.tipePembayaran === "Bayar di Awal" || isAutoVerifiedCreation);

    if (hasExistingRecords || hasInitialDownpayment) {
      const canonicalPaymentId = generateCanonicalPaymentId();
      const initialNominal = hasExistingRecords
        ? Number(existingRecords[0].nominal ?? newOrder.payment?.nominalDibayarAwal ?? newOrder.payment?.dibayar ?? 0)
        : Number(newOrder.payment?.nominalDibayarAwal ?? newOrder.payment?.dibayar ?? 0);

      // Section 1: Resolve Master Payment Method & Construct Frozen Snapshot AT ORDER CREATION TIME
      const inputPmId =
        (existingRecords?.[0] as any)?.paymentMethodId ||
        (existingRecords?.[0] as any)?.payment_method_id ||
        (existingRecords?.[0] as any)?.metode_pembayaran_id ||
        (newOrder.payment as any)?.paymentMethodId ||
        (newOrder.payment as any)?.payment_method_id ||
        (newOrder.payment as any)?.metode_pembayaran_id ||
        (data.payment as any)?.paymentMethodId ||
        (data as any)?.paymentMethodId ||
        (data as any)?.paymentMethodIdMasuk ||
        null;

      const rawMethodName =
        (existingRecords?.[0] as any)?.metodePembayaran ||
        newOrder.payment?.metodePembayaran ||
        (data.payment as any)?.metodePembayaran ||
        (data as any)?.metodePembayaran ||
        (data as any)?.metodePembayaranMasuk ||
        "Transfer Bank";

      let pmRow: any = null;
      if (inputPmId) {
        pmRow = db.prepare("SELECT * FROM payment_methods WHERE id = ?").get(String(inputPmId).trim());
        if (!pmRow) {
          throw new ApiError(400, "INVALID_PAYMENT_METHOD", `Metode pembayaran dengan ID '${inputPmId}' tidak ditemukan.`);
        }
      } else if (rawMethodName) {
        const cleanMethodName = String(rawMethodName).trim();
        pmRow = db.prepare("SELECT * FROM payment_methods WHERE LOWER(nama_metode) = LOWER(?)").get(cleanMethodName);
        if (!pmRow && /^(tunai|cash|kas\s+(kantor|fisik|messenger))$/i.test(cleanMethodName)) {
          pmRow = dbPaymentMethodRepository.getActiveTunai(db);
        }
        if (!pmRow && /^transfer\s+bank$/i.test(cleanMethodName)) {
          pmRow = db.prepare(
            "SELECT * FROM payment_methods WHERE LOWER(TRIM(status)) = 'aktif' AND (LOWER(nama_metode) LIKE 'transfer%' OR (bank IS NOT NULL AND TRIM(bank) != '' AND LOWER(bank) NOT IN ('tunai','cash','qris'))) ORDER BY created_at ASC LIMIT 1"
          ).get();
        }
      }

      if (pmRow) {
        const normStatus = String(pmRow.status || "").trim().toLowerCase();
        if (normStatus !== "aktif") {
          throw new ApiError(400, "INVALID_PAYMENT_METHOD", `Metode pembayaran '${pmRow.nama_metode}' tidak aktif.`);
        }
      } else if (options?.autoVerifyValidInitialPayment && hasInitialDownpayment && !data.isArchived) {
        throw new ApiError(
          400,
          "INVALID_PAYMENT_METHOD",
          "Metode pembayaran atau rekening bank tujuan tidak ditemukan / sedang nonaktif."
        );
      } else {
        pmRow = db.prepare("SELECT * FROM payment_methods WHERE status = 'Aktif' LIMIT 1").get();
      }

      let frozenSnapshotJson = null;
      let effectivePmId = null;

      if (pmRow) {
        effectivePmId = pmRow.id;
        const isCashPm =
          pmRow.id === "pm-cash" ||
          /^(tunai|cash)$/i.test(String(pmRow.nama_metode || "").trim()) ||
          /^(tunai|cash)$/i.test(String(pmRow.bank || "").trim());
        const isBank =
          !isCashPm &&
          ((Boolean(pmRow.bank) && String(pmRow.bank).trim() !== "") ||
            /transfer|bank|bca|mandiri|bni|bri/i.test(String(pmRow.nama_metode || "")));
        frozenSnapshotJson = JSON.stringify({
          id: pmRow.id,
          nama_metode: pmRow.nama_metode,
          tipe: isBank ? "BANK" : "CASH",
          bank: pmRow.bank || null,
          nomor_rekening: pmRow.nomor_rekening || null,
          nama_rekening: pmRow.nama_rekening || null,
          frozen_at: nowStr,
        });
      }

      const existingRecord0: Record<string, any> = hasExistingRecords ? existingRecords[0] : {};
      const consolidatedRecord = {
        ...existingRecord0,
        id: canonicalPaymentId,
        payment_id: canonicalPaymentId,
        paymentId: canonicalPaymentId,
        nominal: initialNominal,
        tanggal: normalizeOrderDateInput(existingRecord0.tanggal) || rawInputTanggalUangMasuk || nowStr,
        metodePembayaran: pmRow ? pmRow.nama_metode : (existingRecord0.metodePembayaran || rawMethodName),
        namaBank: pmRow ? (pmRow.bank || "") : (existingRecord0.namaBank || (newOrder.payment as any)?.namaBank || ""),
        nomorRekening: pmRow ? (pmRow.nomor_rekening || "") : (existingRecord0.noRekening || (newOrder.payment as any)?.noRekening || ""),
        namaRekening: pmRow ? (pmRow.nama_rekening || "") : (existingRecord0.namaRekening || (newOrder.payment as any)?.namaRekening || ""),
        statusVerifikasi: newOrder.payment?.isPaymentVerified
          ? "TERVERIFIKASI"
          : (existingRecord0.statusVerifikasi || "MENUNGGU_VERIFIKASI"),
        ...(isAutoVerifiedCreation
          ? {
              verifiedBy: user?.nama || existingRecord0.verifiedBy || "Admin Super (SVP)",
              verifiedAt: nowStr,
            }
          : {}),
        uploadedBy: user?.nama || "Admin Super (SVP)",
        payment_method_id: effectivePmId,
        paymentMethodId: effectivePmId,
        metode_pembayaran_id: effectivePmId,
        payment_method_snapshot: frozenSnapshotJson,
        paymentMethodSnapshot: frozenSnapshotJson,
      };

      if (!newOrder.payment) {
        newOrder.payment = {} as any;
      }
      if (hasExistingRecords && existingRecords) {
        existingRecords[0] = consolidatedRecord;
      } else {
        newOrder.payment.paymentRecords = [consolidatedRecord as any];
      }

      if (isAutoVerifiedCreation) {
        (newOrder.payment as any).paymentVerifiedAt = nowStr;
        (newOrder.payment as any).paymentVerifiedBy = user?.nama || "Admin Super (SVP)";
        (newOrder.payment as any).nominalPembayaranAwalTerkonfirmasi = initialNominal;
      }

      (newOrder.payment as any).paymentMethodId = effectivePmId;
      (newOrder.payment as any).paymentMethodSnapshot = frozenSnapshotJson;
    }

    const result = runInTransaction(() => {
      // SSoT & In-Transaction Monotonic Sequence Determination (BEGIN IMMEDIATE lock held)
      const orderPrefix = `ORD-${targetMMYY}-`;
      const invoicePrefix = `INV-${targetMMYY}-`;
      const orderRegex = new RegExp(`^ORD-${targetMMYY}-(\\d+)$`);
      const invoiceRegex = new RegExp(`^INV-${targetMMYY}-(\\d+)$`);

      let maxSeq = 0;
      try {
        const orderRows = db.prepare("SELECT order_no FROM orders WHERE order_no GLOB ?").all(`${orderPrefix}*`) as { order_no: string }[];
        for (const r of orderRows) {
          const m = r.order_no.match(orderRegex);
          if (m) {
            const seq = parseInt(m[1], 10);
            if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
          } else {
            console.warn(`[SEQUENCE_ANOMALY] Non-standard order number format: ${r.order_no}`);
          }
        }
        const invoiceRows = db.prepare("SELECT invoice_no FROM finance_invoices WHERE invoice_no GLOB ?").all(`${invoicePrefix}*`) as { invoice_no: string }[];
        for (const r of invoiceRows) {
          const m = r.invoice_no.match(invoiceRegex);
          if (m) {
            const seq = parseInt(m[1], 10);
            if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
          } else {
            console.warn(`[SEQUENCE_ANOMALY] Non-standard invoice number format: ${r.invoice_no}`);
          }
        }
      } catch (scanErr) {
        console.warn(`[SEQUENCE_SCAN_ERROR] Error scanning sequences:`, scanErr);
      }

      let finalOrderNo = (data.orderNo || "").trim();
      let isFinalTaken = false;
      if (finalOrderNo && orderRegex.test(finalOrderNo)) {
        try {
          const existing = db.prepare("SELECT 1 FROM orders WHERE order_no = ?").get(finalOrderNo);
          if (existing) isFinalTaken = true;
        } catch {}
      }
      if (isFinalTaken && (data as any).rejectDuplicateOrder) {
        throw new ApiError(409, "DUPLICATE_RECORD", `Nomor order '${finalOrderNo}' sudah terdaftar.`);
      }

      if (!finalOrderNo || !orderRegex.test(finalOrderNo) || isFinalTaken) {
        const nextSeq = maxSeq + 1;
        finalOrderNo = `${orderPrefix}${String(nextSeq).padStart(3, "0")}`;
      }

      const orderParts = finalOrderNo.split("-");
      const seqSuffix = orderParts.length >= 3 ? orderParts[2] : String(maxSeq + 1).padStart(3, "0");
      const authoritativeInvoiceNo = `${invoicePrefix}${seqSuffix}`;

      // Update newOrder identifiers synchronously under transaction lock
      newOrder.orderNo = finalOrderNo;
      newOrder.noInvoice = authoritativeInvoiceNo;
      if (newOrder.payment) {
        (newOrder.payment as any).invoiceNo = authoritativeInvoiceNo;
      }
      if (newOrder.payment?.paymentRecords?.[0]) {
        (newOrder.payment.paymentRecords[0] as any).orderNo = finalOrderNo;
        (newOrder.payment.paymentRecords[0] as any).invoiceNo = authoritativeInvoiceNo;
      }

      dbOrderRepository.saveOrder(newOrder);
      if (isDatangLangsung && newOrder.currentStep === 3) {
        let validActorEmpId: string | null = null;
        if ((user as any)?.employeeId) {
          try {
            const emp = db.prepare("SELECT id FROM employees WHERE id = ?").get(String((user as any).employeeId)) as { id: string } | undefined;
            if (emp?.id) validActorEmpId = emp.id;
          } catch {}
        }
        dbOrderRepository.recordStatusHistory(
          finalOrderNo,
          1,
          3,
          "Verifikasi Dokumen",
          "Stage 1 (Verifikasi Order Baru) & Stage 2 (Penjadwalan Jemput) dilewati otomatis karena metode pengurusan Datang Langsung (Offline / Loket).",
          validActorEmpId
        );
      }
      const persistedOrder = dbOrderRepository.getByOrderNo(finalOrderNo) || newOrder;
      const isPartialEstimateOrder =
        persistedOrder.costCompletenessStatus === "PARTIAL_ESTIMATE" ||
        persistedOrder.isCostVerified === false ||
        Boolean((data as any).isDraftEstimate) ||
        ["PENDING_VERIFICATION", "ESTIMATED", "UNCONFIGURED"].includes(
          String((data as any).costVerificationStatus || "").trim().toUpperCase()
        ) ||
        ["ESTIMATED", "ESTIMATED_COST", "UNCONFIGURED"].includes(
          String((data as any).costClassification || "").trim().toUpperCase()
        );

      // Save initial invoice to finance (unverified Bayar di Awal MUST NOT count as paid cash or realized profit)
      const rawInitialPaid = persistedOrder.payment.dibayar || 0;
      const isInitialPaymentVerified = Boolean(persistedOrder.payment.isPaymentVerified);
      const initialVerifiedPaid = isInitialPaymentVerified ? rawInitialPaid : 0;
      const totalTagihan = persistedOrder.payment.totalBiaya;
      const isOverpaid = initialVerifiedPaid > totalTagihan && totalTagihan > 0;
      const isLunas = initialVerifiedPaid >= totalTagihan && totalTagihan > 0;
      const resolvedIsExplicitZeroOrder = Boolean(
        isExplicitZeroOrder ||
        (persistedOrder as any).isExplicitZero
      );
      const initialLainnya = Number((persistedOrder as any).biayaLainnya ?? (data as any).biayaLainnya ?? 0);
      const initialProfitEval = resolveCanonicalInvoiceProfitAndHold({
        totalTagihan,
        verifiedPaid: initialVerifiedPaid,
        biayaSamsat: Number(pricingSanity.resolvedBiayaSamsat || 0),
        biayaLainnya: initialLainnya,
        isExplicitZero: resolvedIsExplicitZeroOrder,
        isDraftEstimate: isPartialEstimateOrder,
        isCostVerified: !isPartialEstimateOrder,
        costVerificationStatus: isPartialEstimateOrder ? "PENDING_VERIFICATION" : "VERIFIED",
        costClassification: resolvedIsExplicitZeroOrder ? "EXPLICIT_ZERO" : (isPartialEstimateOrder ? "ESTIMATED" : "ACTUAL_COST"),
        costCompletenessStatus: persistedOrder.costCompletenessStatus,
      });
      const initialProfit = initialProfitEval.grossProfit;
      const initialProfitStatus = initialProfitEval.profitStatus;
      dbFinanceRepository.saveInvoice({
        invoiceNo: authoritativeInvoiceNo,
        orderNo: finalOrderNo,
        service_id: resolvedServiceId || undefined,
        serviceId: resolvedServiceId || undefined,
        customer: persistedOrder.customer,
        layanan: persistedOrder.layanan,
        nopol: persistedOrder.nopol,
        metodePembayaran: persistedOrder.payment.metodePembayaran,
        bank: (persistedOrder.payment as any).bank || (persistedOrder.payment as any).namaBank || "",
        status: isOverpaid ? "OVERPAID" : isLunas ? "PAID" : initialVerifiedPaid > 0 ? "PARTIAL" : "UNPAID",
        totalTagihan,
        dibayar: initialVerifiedPaid,
        sisa: Math.max(0, totalTagihan - initialVerifiedPaid),
        biayaSamsat: pricingSanity.resolvedBiayaSamsat,
        pendapatanJasa: Number(pricingSanity.resolvedBiayaJasa || Math.max(0, totalTagihan - pricingSanity.resolvedBiayaSamsat)),
        biayaJasa: pricingSanity.resolvedBiayaJasa,
        biayaAntarJemput: Number(data.biayaAntarJemput ?? 0),
        biayaLainnya: initialLainnya,
        namaPenerimaKeluar: (data.namaPenerimaKeluar || data.namaPemilikRekeningKeluar || "").trim(),
        tandaTerima: data.tandaTerima,
        ttbBPKB: data.ttbBPKB,
        tanggalUangMasuk: resolvedTanggalUangMasuk || "",
        jatuhTempo: (() => {
          const dueDaysRes = dbSystemSettingsRepository.getNumericSetting("invoice_due_days");
          const dueDays = dueDaysRes.isConfigured && dueDaysRes.value !== null && dueDaysRes.value >= 1
            ? Math.round(dueDaysRes.value)
            : 7;
          const dueDate = new Date(Date.now() + dueDays * 86400000);
          return normalizeToWibCalendarDate(dueDate) || dueDate.toISOString().split("T")[0];
        })(),
        tanggalInvoice: resolvedTanggalBerkas || normalizeToWibCalendarDate(nowStr) || nowStr.split("T")[0],
        overpayment: Math.max(0, initialVerifiedPaid - totalTagihan),
        settlementCondition: isOverpaid ? "OVERPAID" : isLunas ? "BALANCED" : "UNDERPAID",
        refundStatus: isOverpaid ? "PENDING" : "NONE",
        profit: initialProfit,
        profitStatus: initialProfitStatus,
        isExplicitZero: resolvedIsExplicitZeroOrder,
        costVerificationStatus: resolvedIsExplicitZeroOrder
          ? "DEFINITIVE"
          : (isPartialEstimateOrder ? "PENDING_VERIFICATION" : "VERIFIED"),
        isDraftEstimate: isPartialEstimateOrder,
        isCostVerified: Boolean(persistedOrder.isCostVerified),
        costCompletenessStatus: persistedOrder.costCompletenessStatus,
      } as any);

      // Persist canonical initial payment & cash ledger atomically when auto-verified,
      // or record pending payment (kas_kantor_id = NULL) when manual verification is required.
      const existingOrderPayments = dbFinanceRepository.getPaymentsByOrderNo(finalOrderNo);
      if (isInitialPaymentVerified && initialVerifiedPaid > 0) {
        const initialVerifiedRecord = persistedOrder.payment?.paymentRecords?.[0] as any;
        const verifiedPayId =
          initialVerifiedRecord?.payment_id ||
          initialVerifiedRecord?.paymentId ||
          initialVerifiedRecord?.id ||
          generateCanonicalPaymentId();
        const hasVerifiedAlready = existingOrderPayments.some(
          (p: any) => !p.is_void && (p.payment_id === verifiedPayId || String(p.status_verifikasi || "").toUpperCase() === "TERVERIFIKASI")
        );
        if (!hasVerifiedAlready) {
          const effectivePmId =
            initialVerifiedRecord?.metode_pembayaran_id ||
            initialVerifiedRecord?.payment_method_id ||
            initialVerifiedRecord?.paymentMethodId ||
            (persistedOrder.payment as any)?.paymentMethodId ||
            null;
          const effectivePmSnapshot =
            initialVerifiedRecord?.payment_method_snapshot ||
            initialVerifiedRecord?.paymentMethodSnapshot ||
            (persistedOrder.payment as any)?.paymentMethodSnapshot ||
            null;
          const payMethodName =
            initialVerifiedRecord?.metodePembayaran ||
            persistedOrder.payment?.metodePembayaran ||
            "Transfer Bank";
          const payDateYmd =
            normalizeToWibCalendarDate(initialVerifiedRecord?.tanggal || resolvedTanggalUangMasuk || nowStr) ||
            nowStr.split("T")[0];
          const verifierName =
            user?.nama || initialVerifiedRecord?.verifiedBy || "Admin Super (SVP)";

          const existingKas = db
            .prepare("SELECT id FROM kas_kantor WHERE order_no = ? AND kategori = 'PEMBAYARAN_INVOICE' AND debit = ? LIMIT 1")
            .get(finalOrderNo, initialVerifiedPaid) as { id: number } | undefined;

          const kasItem = existingKas
            ? { id: existingKas.id }
            : dbFinanceRepository.addKasKantor({
                tanggal: payDateYmd,
                keterangan: `Penerimaan Pembayaran Invoice ${authoritativeInvoiceNo} (Order ${finalOrderNo}) - ${payMethodName}`,
                status: "Debit",
                debit: initialVerifiedPaid,
                kredit: 0,
                penanggungJawab: verifierName,
                orderNo: finalOrderNo,
                invoiceNo: authoritativeInvoiceNo,
                kategori: "PEMBAYARAN_INVOICE",
                payment_method_id: effectivePmId,
                payment_method_snapshot: effectivePmSnapshot,
              } as any);

          const initPayIdemKey = resolvedKey
            ? `${resolvedKey}-init-pay`
            : `${finalOrderNo}-init-pay-${verifiedPayId}`;

          dbFinanceRepository.recordInvoicePayment({
            paymentId: verifiedPayId,
            invoiceNo: authoritativeInvoiceNo,
            orderNo: finalOrderNo,
            nominal: initialVerifiedPaid,
            metodePembayaran: payMethodName,
            namaBank: initialVerifiedRecord?.namaBank || (persistedOrder.payment as any)?.namaBank || "",
            nomorRekening: initialVerifiedRecord?.nomorRekening || initialVerifiedRecord?.noRekening || (persistedOrder.payment as any)?.noRekening || undefined,
            tanggalBayar: payDateYmd,
            documentId: initialVerifiedRecord?.documentId || undefined,
            kasKantorId: kasItem.id,
            statusVerifikasi: "TERVERIFIKASI",
            idempotencyKey: initPayIdemKey,
            verifiedBy: verifierName,
            verifiedAt: nowStr,
            catatan: initialVerifiedRecord?.catatan || "Pembayaran awal terverifikasi otomatis",
            metode_pembayaran_id: effectivePmId,
            payment_method_snapshot: effectivePmSnapshot,
          });

          if (initialVerifiedRecord) {
            initialVerifiedRecord.kasKantorId = kasItem.id;
            initialVerifiedRecord.kas_kantor_id = kasItem.id;
            initialVerifiedRecord.verifiedBy = verifierName;
            initialVerifiedRecord.verifiedAt = nowStr;
          }
          if (!persistedOrder.tanggalUangMasuk && payDateYmd) {
            (persistedOrder as any).tanggalUangMasuk = payDateYmd;
          }
          if (!persistedOrder.payment.tanggalBayar && payDateYmd) {
            persistedOrder.payment.tanggalBayar = payDateYmd;
          }
          dbOrderRepository.saveOrder(persistedOrder);
        }
      } else {
        const initialPendingRecord = !isInitialPaymentVerified
          ? (persistedOrder.payment?.paymentRecords?.[0] as any)
          : undefined;
        if (initialPendingRecord && Number(initialPendingRecord.nominal || 0) > 0) {
          const pendingPayId = initialPendingRecord.payment_id || initialPendingRecord.paymentId || initialPendingRecord.id;
          const alreadyExists = existingOrderPayments.some(
            (p: any) => !p.is_void && p.payment_id === pendingPayId
          );
          if (!alreadyExists) {
            dbFinanceRepository.recordInvoicePayment({
              paymentId: pendingPayId,
              invoiceNo: authoritativeInvoiceNo,
              orderNo: finalOrderNo,
              nominal: Number(initialPendingRecord.nominal),
              metodePembayaran: initialPendingRecord.metodePembayaran || persistedOrder.payment?.metodePembayaran || "Transfer Bank",
              namaBank: initialPendingRecord.namaBank || "",
              nomorRekening: initialPendingRecord.nomorRekening || initialPendingRecord.noRekening || undefined,
              tanggalBayar: initialPendingRecord.tanggal || nowStr,
              documentId: initialPendingRecord.documentId || undefined,
              statusVerifikasi: initialPendingRecord.statusVerifikasi || "MENUNGGU_BUKTI",
              idempotencyKey: resolvedKey ? `${resolvedKey}-init-pay` : undefined,
              catatan: "Pembayaran awal menunggu verifikasi",
              metode_pembayaran_id: initialPendingRecord.metode_pembayaran_id || initialPendingRecord.paymentMethodId || null,
              payment_method_snapshot: initialPendingRecord.payment_method_snapshot || initialPendingRecord.paymentMethodSnapshot || null,
            });
          }
        }
      }

      // Audit Log
      dbAuditRepository.save({
        id: `log-ord-create-${Date.now()}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "CREATE",
        module: "Order",
        details: `Membuat order baru ${finalOrderNo} (${newOrder.customer} - ${newOrder.layanan})`,
        metadata: { orderNo: finalOrderNo, customer: newOrder.customer, nopol: newOrder.nopol },
        createdAt: nowStr,
      });

      if (resolvedKey) {
        try {
          const scopedKey = formatScopedIdempotencyKey("CREATE_ORDER", resolvedKey);
          const updateStmt = db.prepare(`
            UPDATE idempotency_keys
            SET resource_id = ?, response_json = ?
            WHERE key = ? AND scope = 'CREATE_ORDER'
          `);
          updateStmt.run(
            newOrder.orderNo,
            JSON.stringify({ orderNo: newOrder.orderNo, noInvoice: newOrder.noInvoice, customer: newOrder.customer }),
            resolvedKey
          );
          if (scopedKey !== resolvedKey) {
            db.prepare(`
              INSERT OR IGNORE INTO idempotency_keys (key, scope, user_id, request_hash, resource_id, response_json, created_at)
              VALUES (?, 'CREATE_ORDER', ?, ?, ?, ?, datetime('now'))
            `).run(
              scopedKey,
              user?.userId || "usr-system",
              requestHash,
              newOrder.orderNo,
              JSON.stringify({ orderNo: newOrder.orderNo, noInvoice: newOrder.noInvoice, customer: newOrder.customer })
            );
          }
        } catch {}
        this.idempotencyCache.set(resolvedKey, { order: persistedOrder, timestamp: Date.now() });
      }

      this.linkOrderDocuments(persistedOrder);

      return { order: persistedOrder, isExisting: false };
    });

    if (!result.isExisting) {
      this.linkOrderDocuments(result.order);
      this.triggerOrderNotification(result.order, "ORDER_CREATE");
    }

    return result;
    } catch (createErr: any) {
      if (resolvedKey) {
        try {
          const deleteReservation = db.prepare(`
            DELETE FROM idempotency_keys
            WHERE key = ? AND scope = 'CREATE_ORDER' AND resource_id = 'IN_PROGRESS'
          `);
          deleteReservation.run(resolvedKey);
        } catch {}
      }
      if (createErr && (createErr.code === "SQLITE_BUSY" || createErr.errcode === 5 || String(createErr.message).includes("database is locked") || String(createErr.message).includes("SQLITE_BUSY"))) {
        throw new ApiError(503, "SERVICE_UNAVAILABLE", "Sistem sedang sibuk memproses transaksi lain. Silakan coba beberapa saat lagi.");
      }
      throw createErr;
    }
  }

  private triggerOrderNotification(order: OperationalOrder, eventType: "ORDER_CREATE" | "ORDER_UPDATE", extraDetail?: string): void {
    try {
      const settings = dbNotificationSettingsRepository.getSettings();
      if (!settings.notifyOrderUpdate) return;

      const smtp = notificationConfigService.getSmtpStatus();
      const recipients = settings.recipientEmails && settings.recipientEmails.length > 0
        ? settings.recipientEmails
        : ["admin@sunbirojasa.com"];

      for (const recipient of recipients) {
        if (!smtp.isConfigured) {
          dbNotificationSettingsRepository.addLog({
            type: eventType,
            recipient,
            title: eventType === "ORDER_CREATE"
              ? `Notifikasi Order Baru: ${order.orderNo} (${order.customer} - ${order.nopol})`
              : `Update Status Order: ${order.orderNo} (${extraDetail || order.currentStageName || 'Diproses'})`,
            referenceNo: order.orderNo,
            status: "GAGAL",
            errorMessage: "Layanan SMTP pengirim belum dikonfigurasi di server backend (.env). Pengiriman notifikasi email order ditangguhkan.",
          });
        } else {
          dbNotificationSettingsRepository.addLog({
            type: eventType,
            recipient,
            title: eventType === "ORDER_CREATE"
              ? `Notifikasi Order Baru: ${order.orderNo} (${order.customer} - ${order.nopol})`
              : `Update Status Order: ${order.orderNo} (${extraDetail || order.currentStageName || 'Diproses'})`,
            referenceNo: order.orderNo,
            status: "BERHASIL",
            errorMessage: null,
          });
        }
      }
    } catch (notifErr) {
      console.warn("[OrderService] Warning triggering order notification:", notifErr);
    }
  }

  public updateOrder(orderNo: string, updates: Partial<OperationalOrder>, user?: TokenPayload | null): OperationalOrder {
    const existing = this.getByOrderNo(orderNo);

    // Protected Snapshot Immutability Guard (Patch D): Never allow overwriting existing snapshot
    delete (updates as any).serviceRequirementsSnapshot;
    delete (updates as any).service_requirements_snapshot;
    delete (updates as any).requirementsSnapshot;
    delete (updates as any).requirements_snapshot;

    // Role field scoping & Canonical Identity Enforcement (Phase 2.1, 3.1 & 4)
    if (user && user.role === "messenger") {
      const allowedMessengerFields = new Set([
        // Task timing & completion
        "startedAt", "completedAt",
        "messengerTaskStatus",

        // Pickup (Stage 2)
        "pickupChecklist", "pickupProof", "pickupCompleted", "pickupCompletedAt",
        "checklistSebelumBerangkat", "tanggalJemput",

        // Samsat (Stage 4)
        "tanggalProsesSamsat",
        "samsatJourneyStartedAt", "samsatArrivedAt", "samsatCompletedAt",
        "samsatStatus", "samsatSubstatus", "samsatProcesses", "currentSamsatProcess",
        "additionalProcesses", "samsatPickupStatus",
        "samsatPickupStartedAt", "samsatPickupCompletedAt", "samsatResultProof",
        "messengerComponentProgress", "customCostItems",

        // Delivery (Stage 7)
        "tanggalPengantaran",
        "deliveryStartedAt", "deliveryStatus", "deliveryHandover",
        "deliveryProof", "receiverName", "tanggalDiterima", "isReceived",

        // Timeline & Multi-Stage Execution (ownership/acceptance MUST go through dedicated task endpoints)
        "messengerTimeline", "samsatStageExecutions",
        "estimasiSelesaiOrder", "tanggalSelesaiAktualOrder"
      ]);

      const adminInstructionFields = new Set([
        "catatanOrder", "catatan_order",
        "catatanPenjadwalan", "catatan_penjadwalan",
        "catatanSamsat", "catatan_samsat",
        "catatanPengantaran", "catatan_pengantaran"
      ]);

      const messengerNoteFields = new Set([
        "messengerTaskNotes", "messenger_task_notes",
        "samsatPickupNotes", "samsat_pickup_notes",
        "catatanKendala", "catatan_kendala",
        "catatanPenyerahan", "catatan_penyerahan",
        "note", "notes", "reason", "catatan"
      ]);

      for (const k of Object.keys(updates)) {
        if (adminInstructionFields.has(k)) {
          throw new ApiError(403, "FORBIDDEN", `Messenger tidak memiliki wewenang untuk mengubah field instruksi Admin '${k}'.`);
        }
        if (messengerNoteFields.has(k)) {
          throw new ApiError(403, "FORBIDDEN", `Messenger tidak diizinkan mengubah catatan operasional bebas '${k}'.`);
        }
        const isMutasiBreakdown = k.startsWith("mutasiKeluar") || k.startsWith("mutasiMasuk");
        if (!allowedMessengerFields.has(k) && !isMutasiBreakdown) {
          throw new ApiError(403, "FORBIDDEN", `Messenger tidak memiliki wewenang untuk mengubah field '${k}'.`);
        }
      }

      // Defense in depth: Check nested objects against free-text notes injection
      if (updates.pickupProof && typeof updates.pickupProof === "object") {
        const pp = updates.pickupProof as any;
        if (
          (pp.notes && typeof pp.notes === "string" && pp.notes.trim()) ||
          (pp.catatanKendala && typeof pp.catatanKendala === "string" && pp.catatanKendala.trim()) ||
          (pp.note && typeof pp.note === "string" && pp.note.trim()) ||
          (pp.catatan && typeof pp.catatan === "string" && pp.catatan.trim())
        ) {
          throw new ApiError(403, "FORBIDDEN", "Messenger tidak diizinkan mengubah catatan operasional bebas pada pickupProof.");
        }
      }
      if (updates.deliveryHandover && typeof updates.deliveryHandover === "object") {
        const dh = updates.deliveryHandover as any;
        if (
          (dh.notes && typeof dh.notes === "string" && dh.notes.trim()) ||
          (dh.note && typeof dh.note === "string" && dh.note.trim()) ||
          (dh.catatan && typeof dh.catatan === "string" && dh.catatan.trim())
        ) {
          throw new ApiError(403, "FORBIDDEN", "Messenger tidak diizinkan mengubah catatan operasional bebas pada deliveryHandover.");
        }
      }
      if (updates.deliveryProof && typeof updates.deliveryProof === "object") {
        const dp = updates.deliveryProof as any;
        if (
          (dp.notes && typeof dp.notes === "string" && dp.notes.trim()) ||
          (dp.note && typeof dp.note === "string" && dp.note.trim()) ||
          (dp.catatan && typeof dp.catatan === "string" && dp.catatan.trim())
        ) {
          throw new ApiError(403, "FORBIDDEN", "Messenger tidak diizinkan mengubah catatan operasional bebas pada deliveryProof.");
        }
      }
      if (updates.messengerComponentProgress && typeof updates.messengerComponentProgress === "object") {
        for (const [compKey, compVal] of Object.entries(updates.messengerComponentProgress)) {
          if (compVal && typeof compVal === "object" && (compVal as any).note && typeof (compVal as any).note === "string" && (compVal as any).note.trim()) {
            throw new ApiError(403, "FORBIDDEN", `Messenger tidak diizinkan mengisi catatan operasional bebas pada komponen Samsat '${compKey}'.`);
          }
        }
      }
      if (Array.isArray(updates.additionalProcesses)) {
        for (const proc of updates.additionalProcesses) {
          if (proc && typeof proc === "object" && proc.note && typeof proc.note === "string" && proc.note.trim()) {
            throw new ApiError(403, "FORBIDDEN", "Messenger tidak diizinkan mengisi catatan operasional bebas pada proses tambahan.");
          }
        }
      }

      // Canonical Messenger Identity Check (DEFECT-P2-02, Phase 3.1)
      const messengerId = (user as any).employeeId;
      if (!messengerId || messengerId === "EMP-MSG" || messengerId === "EMP-SAMSAT" || messengerId === "Belum Ditugaskan" || messengerId === "-") {
        throw new ApiError(403, "FORBIDDEN", "Identitas kurir tidak valid atau tidak memiliki employeeId kanonikal.");
      }

      // Check if order is cancelled
      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }

      // Check Pickup-specific mutation authorization
      const hasPickupFields = Object.keys(updates).some(
        (k) =>
          k === "pickupChecklist" ||
          k === "pickupProof" ||
          k === "pickupCompleted" ||
          k === "pickupCompletedAt" ||
          k === "checklistSebelumBerangkat" ||
          (k === "messengerTaskStatus" && (existing.currentStep === 2 || existing.currentStageName === "Penjadwalan"))
      );

      // Check Samsat-specific mutation authorization
      const hasSamsatFields = Object.keys(updates).some(
        (k) =>
          k === "samsatProcesses" ||
          k === "messengerComponentProgress" ||
          k === "customCostItems" ||
          k === "samsatStatus" ||
          k === "samsatSubstatus" ||
          k === "currentSamsatProcess" ||
          k === "additionalProcesses" ||
          k.startsWith("mutasiKeluar") ||
          k.startsWith("mutasiMasuk")
      );

      // Check Samsat-Pickup (Jemput Hasil) mutation authorization
      const hasSamsatPickupFields = Object.keys(updates).some(
        (k) =>
          k === "samsatPickupStatus" ||
          k === "samsatPickupStartedAt" ||
          k === "samsatPickupCompletedAt" ||
          k === "samsatResultProof"
      );

      // Check Delivery-specific mutation authorization
      const hasDeliveryFields = Object.keys(updates).some(
        (k) =>
          k === "deliveryStatus" ||
          k === "deliveryHandover" ||
          k === "deliveryProof" ||
          k === "receiverName" ||
          k === "tanggalDiterima" ||
          k === "isReceived" ||
          k === "deliveryStartedAt" ||
          (k === "messengerTaskStatus" && (existing.currentStep === 7 || existing.currentStageName === "Pengantaran"))
      );

      if (hasSamsatFields) {
        assertMessengerOwnership(existing, user, "SAMSAT");
        const isLockedHistoricalOrder =
          existing.samsatStatus === "Selesai" ||
          (existing.currentStep !== undefined && Number(existing.currentStep) > 4) ||
          Boolean((existing as any).stage5CostVerified || (existing.costVerifiedAt && existing.costVerifiedBy)) ||
          Boolean(existing.approvedBySpv) ||
          Boolean(existing.isArchived);
        if (isLockedHistoricalOrder && (updates.messengerComponentProgress || updates.samsatProcesses || updates.customCostItems)) {
          throw new ApiError(
            400,
            "ORDER_LOCKED",
            `Komponen Samsat pada order '${orderNo}' sudah dikunci (selesai, terverifikasi biaya, atau diarsipkan) dan tidak dapat diubah.`
          );
        }
        const isSamsatStarted =
          existing.samsatStatus === "Sedang Proses Samsat" ||
          existing.samsatStatus === "Menuju Samsat" ||
          existing.samsatStatus === "Di Lokasi Samsat" ||
          existing.samsatStatus === "Selesai";
        if (!isSamsatStarted && !updates.samsatStatus && (updates.messengerComponentProgress || updates.samsatProcesses || updates.customCostItems)) {
          throw new ApiError(
            400,
            "SAMSAT_NOT_STARTED",
            `Proses Samsat pada order '${orderNo}' belum dimulai. Tekan 'Mulai Proses' sebelum memperbarui komponen atau progres Samsat.`
          );
        }
      }
      if (hasPickupFields) {
        assertMessengerOwnership(existing, user, "PICKUP");
        const isPickupStarted =
          existing.messengerTaskStatus === "Sedang Dijemput" ||
          existing.messengerTaskStatus === "Dokumen Sudah Tersedia" ||
          existing.pickupCompleted;
        if (!isPickupStarted && !updates.messengerTaskStatus && (updates.pickupChecklist || updates.pickupProof || updates.checklistSebelumBerangkat)) {
          throw new ApiError(
            400,
            "PICKUP_NOT_STARTED",
            `Tugas penjemputan berkas pada order '${orderNo}' belum dimulai. Tekan 'Mulai Tugas' terlebih dahulu sebelum memperbarui checklist atau progres berkas.`
          );
        }
      }
      if (hasDeliveryFields) {
        assertMessengerOwnership(existing, user, "DELIVERY");
        const isDeliveryStarted =
          existing.deliveryStatus === "Sedang Diantar" ||
          existing.deliveryStatus === "Dokumen Diserahkan" ||
          existing.isReceived;
        if (!isDeliveryStarted && !updates.deliveryStartedAt && updates.deliveryStatus !== "Sedang Diantar" && (updates.deliveryHandover || updates.deliveryProof || updates.receiverName)) {
          throw new ApiError(
            400,
            "DELIVERY_NOT_STARTED",
            `Tugas pengantaran berkas pada order '${orderNo}' belum dimulai. Tekan 'Mulai Tugas' terlebih dahulu sebelum memperbarui formulir serah terima.`
          );
        }
      }
      if (hasSamsatPickupFields) {
        assertMessengerOwnership(existing, user, "SAMSAT_PICKUP");
      }
      if (!hasSamsatFields && !hasPickupFields && !hasDeliveryFields && !hasSamsatPickupFields) {
        assertMessengerOwnership(existing, user, "ANY");
      }
    }

    // Defense in Depth: Reject server-controlled and approval-gated fields across all alias variants
    assertNoProtectedFieldViolations(updates, user);

    // Canonicalize update payload and resolve alias conflicts
    normalizeOrderPayload(updates);

    const safeUpdates: Partial<OperationalOrder> = { ...updates };

    // Reject newly added/selected inactive master Samsat components (preserving existing/historical snapshots)
    if (!existing.isArchived && !safeUpdates.isArchived) {
      const incomingUpdateComponents = [
        ...(Array.isArray(safeUpdates.samsatProcesses) ? safeUpdates.samsatProcesses : []),
        ...(safeUpdates.messengerComponentProgress && typeof safeUpdates.messengerComponentProgress === "object"
          ? Object.values(safeUpdates.messengerComponentProgress)
          : []),
        ...(Array.isArray((safeUpdates as any).costBreakdown) ? (safeUpdates as any).costBreakdown : []),
      ];
      assertNoNewInactiveSamsatComponents(
        incomingUpdateComponents,
        safeUpdates.jenisKendaraan || existing.jenisKendaraan,
        existing
      );

      // Guard against duplicate case-insensitive component names across messengerComponentProgress & samsatProcesses
      if (safeUpdates.messengerComponentProgress && typeof safeUpdates.messengerComponentProgress === "object") {
        const seenNamesMap = new Map<string, string>();
        for (const [k, cp] of Object.entries(safeUpdates.messengerComponentProgress)) {
          if (!cp || !cp.name) continue;
          const norm = String(cp.name).toLowerCase().trim();
          const compKey = String((cp as any).componentId || k).trim();
          const prevKey = seenNamesMap.get(norm);
          if (prevKey && prevKey !== compKey) {
            throw new ApiError(
              400,
              "DUPLICATE_COMPONENT",
              `Komponen "${String(cp.name).trim()}" sudah ada pada proses Samsat order ini.`
            );
          }
          seenNamesMap.set(norm, compKey);
        }
      }
    }

    // Duplicate Invoice Check (Data Penjualan Mutation Integrity)
    const incomingInvNo = (safeUpdates as any).noInvoice ?? (safeUpdates as any).invoiceNo ?? safeUpdates.payment?.invoiceNo;
    if (incomingInvNo && typeof incomingInvNo === "string" && incomingInvNo.trim()) {
      const cleanInv = incomingInvNo.trim();
      const existingInv = dbFinanceRepository.getInvoiceByNo(cleanInv);
      if (existingInv && existingInv.orderNo !== orderNo) {
        throw new ApiError(409, "DUPLICATE_RECORD", `Nomor invoice '${cleanInv}' sudah digunakan.`);
      }
    }

    // Enforcement: For role messenger, preserve historical notes and strip forbidden note fields
    if (user && user.role === "messenger") {
      if (safeUpdates.pickupProof && typeof safeUpdates.pickupProof === "object") {
        safeUpdates.pickupProof = {
          ...safeUpdates.pickupProof,
          notes: existing?.pickupProof?.notes,
          catatanKendala: existing?.pickupProof?.catatanKendala,
        };
      }
      if (safeUpdates.deliveryHandover && typeof safeUpdates.deliveryHandover === "object") {
        safeUpdates.deliveryHandover = {
          ...safeUpdates.deliveryHandover,
          notes: existing?.deliveryHandover?.notes,
        };
      }
      delete (safeUpdates as any).messengerTaskNotes;
      delete (safeUpdates as any).samsatPickupNotes;
      delete (safeUpdates as any).catatanKendala;
      delete (safeUpdates as any).catatanOrder;
      delete (safeUpdates as any).catatanPenjadwalan;
      delete (safeUpdates as any).catatanSamsat;
      delete (safeUpdates as any).catatanPengantaran;
      delete (safeUpdates as any).note;
      delete (safeUpdates as any).notes;
      delete (safeUpdates as any).reason;
    }

    // Resolve service identity if service_id or layanan is updated
    if (safeUpdates.layanan || (safeUpdates as any).service_id || (safeUpdates as any).serviceId) {
      const resolvedSvc = resolveServiceIdentity(
        (safeUpdates as any).service_id || (safeUpdates as any).serviceId,
        safeUpdates.layanan
      );
      if (resolvedSvc.serviceId) {
        (safeUpdates as any).service_id = resolvedSvc.serviceId;
        (safeUpdates as any).serviceId = resolvedSvc.serviceId;
      }
      if (safeUpdates.layanan) {
        safeUpdates.layanan = resolvedSvc.namaLayanan;
      }
    }

    if (safeUpdates.tanggalMasukBerkas) {
      safeUpdates.tanggalMasukBerkas = normalizeOrderDateInput(safeUpdates.tanggalMasukBerkas) || safeUpdates.tanggalMasukBerkas;
      (safeUpdates as any).tanggal_masuk_berkas = safeUpdates.tanggalMasukBerkas;
    }
    if ((safeUpdates as any).tanggal_masuk_berkas) {
      (safeUpdates as any).tanggal_masuk_berkas =
        normalizeOrderDateInput((safeUpdates as any).tanggal_masuk_berkas) || (safeUpdates as any).tanggal_masuk_berkas;
      safeUpdates.tanggalMasukBerkas = (safeUpdates as any).tanggal_masuk_berkas;
    }
    if ((safeUpdates as any).tanggalUangMasuk !== undefined) {
      const normUangMasukDate = normalizeOrderDateInput((safeUpdates as any).tanggalUangMasuk);
      (safeUpdates as any).tanggalUangMasuk = normUangMasukDate ?? "";
      if (safeUpdates.payment && normUangMasukDate) {
        (safeUpdates.payment as any).tanggalBayar = normUangMasukDate;
      }
    }
    if ((safeUpdates as any).tanggalPengeluaranSamsat !== undefined) {
      const normUangKeluarDate = normalizeOrderDateInput((safeUpdates as any).tanggalPengeluaranSamsat);
      (safeUpdates as any).tanggalPengeluaranSamsat = normUangKeluarDate ?? "";
      (safeUpdates as any).tanggalUangKeluar = normUangKeluarDate ?? "";
    }
    if ((safeUpdates as any).masaBerlakuStnk !== undefined || (safeUpdates as any).masa_berlaku_stnk !== undefined) {
      const rawStnk = (safeUpdates as any).masaBerlakuStnk ?? (safeUpdates as any).masa_berlaku_stnk;
      (safeUpdates as any).masaBerlakuStnk = normalizeStnkExpiryDate(rawStnk);
      delete (safeUpdates as any).masa_berlaku_stnk;
    }

    if (safeUpdates.wilayahSamsatAsal) (safeUpdates as any).samsat_asal = safeUpdates.wilayahSamsatAsal;
    if ((safeUpdates as any).samsat_asal) safeUpdates.wilayahSamsatAsal = (safeUpdates as any).samsat_asal;

    if (safeUpdates.wilayahSamsatTujuan) (safeUpdates as any).samsat_tujuan = safeUpdates.wilayahSamsatTujuan;
    if ((safeUpdates as any).samsat_tujuan) safeUpdates.wilayahSamsatTujuan = (safeUpdates as any).samsat_tujuan;

    // Synchronize active Samsat mutation components non-destructively when scheduling Stage 4
    // or changing service / vehicle / Samsat before Samsat completion.
    const shouldSyncSamsatOnUpdate =
      !safeUpdates.samsatProcesses &&
      (safeUpdates.samsatStatus === "Terjadwal Samsat" ||
        Boolean(safeUpdates.samsatMessengerId) ||
        Boolean(safeUpdates.layanan) ||
        Boolean((safeUpdates as any).serviceId) ||
        Boolean((safeUpdates as any).service_id) ||
        Boolean(safeUpdates.jenisKendaraan) ||
        Boolean(safeUpdates.wilayahSamsatAsal) ||
        Boolean(safeUpdates.wilayahSamsatTujuan) ||
        Boolean((safeUpdates as any).samsatAsalId) ||
        Boolean((safeUpdates as any).samsatTujuanId));

    if (shouldSyncSamsatOnUpdate) {
      const candidateOrder = { ...existing, ...safeUpdates } as OperationalOrder;
      if (Number(candidateOrder.currentStep ?? 1) === 4 || safeUpdates.samsatStatus === "Terjadwal Samsat") {
        const syncRes = syncOrderActiveSamsatComponents(candidateOrder, {
          allowAddNewComponents: true,
          allowPruneUnstartedBeforeSamsat: false,
        });
        if (syncRes.changed) {
          safeUpdates.samsatProcesses = syncRes.samsatProcesses;
          if (syncRes.messengerComponentProgress && !safeUpdates.messengerComponentProgress) {
            safeUpdates.messengerComponentProgress = syncRes.messengerComponentProgress;
          }
        }
      }
    }

    if (Array.isArray(safeUpdates.samsatProcesses) && !existing.isArchived) {
      safeUpdates.samsatProcesses = safeUpdates.samsatProcesses.filter(
        (p: any) => !isAdminAccIdOrSkpComponent(p)
      );
    }

    // Sync Messenger actual prices into generalCostVariables, scalar final fields, and costBreakdown
    // while strictly preserving unconfirmed estimates and Admin/SPV Stage 5/6 authority.
    const isStage5AdminAuthoritative = Boolean(
      (existing as any).stage5CostVerified || (existing.costVerifiedAt && existing.costVerifiedBy)
    );
    if (safeUpdates.messengerComponentProgress && typeof safeUpdates.messengerComponentProgress === "object") {
      const baseGenVars =
        (safeUpdates as any).generalCostVariables ||
        (existing as any).generalCostVariables ||
        (existing.costSnapshot as any)?.generalCostVariables;
      if (baseGenVars) {
        const clonedBase = cloneGeneralCostVariablesSnapshot(baseGenVars);
        const reconciled = reconcileGeneralCostSnapshotWithBreakdown({
          snapshot: clonedBase,
          breakdown: ((safeUpdates as any).costBreakdown ?? existing.costBreakdown) as any,
          messengerComponentProgress: safeUpdates.messengerComponentProgress as any,
          preferBreakdownOverMessenger: isStage5AdminAuthoritative,
        });
        if (!isStage5AdminAuthoritative) {
          (safeUpdates as any).generalCostVariables = {
            ...clonedBase,
            items: reconciled.items,
          };
          const scalarFieldByVarKey: Record<GeneralCostVariableKey, string> = {
            bbnkb: "finalBbnkb",
            opsenBbnkb: "finalOpsenBbnkb",
            pkb: "finalPkb",
            opsenPkb: "finalOpsenPkb",
            swdkllj: "finalSwdkllj",
            penerbitanStnk: "finalPenerbitanStnk",
            penerbitanTnkb: "finalPenerbitanTnkb",
          };
          for (const vKey of Object.keys(scalarFieldByVarKey) as GeneralCostVariableKey[]) {
            const entry = reconciled.items[vKey];
            if (
              entry &&
              entry.isActive !== false &&
              entry.includesInTotal !== false &&
              entry.isActualConfirmed &&
              entry.actualAmount !== null &&
              entry.actualSource === "messenger"
            ) {
              const scalarField = scalarFieldByVarKey[vKey];
              if ((safeUpdates as any)[scalarField] === undefined && (existing as any)[scalarField] === undefined) {
                (safeUpdates as any)[scalarField] = entry.actualAmount;
              } else if ((safeUpdates as any)[scalarField] === undefined && entry.actualSource === "messenger") {
                (safeUpdates as any)[scalarField] = entry.actualAmount;
              }
            }
          }
        }
      }

      if (!isStage5AdminAuthoritative && !(safeUpdates as any).costBreakdown && Array.isArray(existing.costBreakdown) && existing.costBreakdown.length > 0) {
        const msgByVar = new Map<GeneralCostVariableKey, { actual: number; confirmed: boolean }>();
        const msgById = new Map<string, { actual: number; confirmed: boolean }>();
        const msgByName = new Map<string, { actual: number; confirmed: boolean }>();
        for (const [mKey, rawComp] of Object.entries<any>(safeUpdates.messengerComponentProgress)) {
          if (!rawComp || typeof rawComp !== "object") continue;
          const hasPrice = rawComp.actualOrderPrice !== undefined && rawComp.actualOrderPrice !== null;
          const confirmed = rawComp.isActualConfirmed === true;
          if (!hasPrice && !confirmed) continue;
          const price = Math.max(0, Math.round(Number(rawComp.actualOrderPrice ?? rawComp.nominal ?? 0) || 0));
          const vKey = resolveGeneralCostVariableKeyFromCandidate({
            itemId: rawComp.componentId || mKey,
            code: rawComp.code,
            name: rawComp.name,
          });
          if (vKey) msgByVar.set(vKey, { actual: price, confirmed });
          const idTok = String(rawComp.componentId || mKey).trim().toLowerCase();
          if (idTok) msgById.set(idTok, { actual: price, confirmed });
          const nameTok = String(rawComp.name || "").trim().toLowerCase();
          if (nameTok) msgByName.set(nameTok, { actual: price, confirmed });
        }
        if (msgByVar.size > 0 || msgById.size > 0 || msgByName.size > 0) {
          let breakdownTouched = false;
          const nextBd = existing.costBreakdown.map((item: any) => {
            if (!item) return item;
            const iId = String(item.itemId || "").trim().toLowerCase();
            const iName = String(item.name || "").trim().toLowerCase();
            const iVar = resolveGeneralCostVariableKeyFromCandidate(item);
            const matched =
              (iId && msgById.get(iId)) ||
              (iName && msgByName.get(iName)) ||
              (iVar && msgByVar.get(iVar));
            if (!matched) return item;
            // Respect Admin/SPV confirmed actuals
            if (item.isActualConfirmed === true && item.amountSource && item.amountSource !== "messenger") {
              return item;
            }
            breakdownTouched = true;
            return {
              ...item,
              actualCost: matched.actual,
              isActualConfirmed: matched.confirmed,
              ...(matched.confirmed ? { amountSource: "messenger" } : {}),
            };
          });
          if (breakdownTouched) {
            (safeUpdates as any).costBreakdown = nextBd;
          }
        }
      }
    }

    const incomingTotal = Number(
      safeUpdates.payment?.totalBiaya ??
      (safeUpdates as any).total_biaya ??
      (safeUpdates as any).totalBiaya ??
      (safeUpdates as any).totalEstimasi ??
      0
    );
    if (incomingTotal > 0) {
      (safeUpdates as any).total_biaya = incomingTotal;
      (safeUpdates as any).totalEstimasi = incomingTotal;
      if (!safeUpdates.payment) safeUpdates.payment = { ...(existing.payment || {}) } as any;
      if (safeUpdates.payment) {
        safeUpdates.payment.totalBiaya = incomingTotal;
        safeUpdates.payment.totalEstimasi = incomingTotal;
      }
    }

    if ((safeUpdates as any).biayaLainnya !== undefined) {
      (safeUpdates as any).biaya_lainnya = Number((safeUpdates as any).biayaLainnya);
    }

    // Auto-Spawn follow-up pickup task when Samsat is marked completed (Requirement #4)
    if (safeUpdates.samsatStatus === "Selesai") {
      if (!existing.samsatPickupStatus || existing.samsatPickupStatus === "Belum Dijadwal" || existing.samsatPickupStatus === "Belum Dijadwal Jemput Samsat") {
        safeUpdates.samsatPickupStatus = "Belum Dijadwal";
        const updatedAcceptance = {
          ...(existing.taskAcceptance || {}),
          ...(safeUpdates.taskAcceptance || {}),
          ["Jemput Hasil Samsat"]: {
            status: "PENDING" as const,
            isLocked: false,
          },
        };
        safeUpdates.taskAcceptance = updatedAcceptance;
      }
    }

    // Stage 7 Delivery assignment sync (Terjadwal Antar -> Messenger App Queue)
    const isSchedulingDelivery =
      safeUpdates.deliveryStatus === "Terjadwal Antar" ||
      Boolean(safeUpdates.messengerPengantar && safeUpdates.messengerPengantar !== "Belum Ditugaskan") ||
      Boolean((safeUpdates as any).deliveryMessengerId);
    if (
      isSchedulingDelivery &&
      existing.deliveryStatus !== "Dokumen Diserahkan" &&
      !existing.isReceived
    ) {
      const targetDeliveryName = String(
        safeUpdates.messengerPengantar || existing.messengerPengantar || ""
      ).trim();
      let targetDeliveryId = String(
        (safeUpdates as any).deliveryMessengerId || (existing as any).deliveryMessengerId || ""
      ).trim();

      if ((!targetDeliveryId || targetDeliveryId === "-" || targetDeliveryId === "Belum Ditugaskan") && targetDeliveryName && targetDeliveryName !== "Belum Ditugaskan") {
        try {
          const matchedEmps = db
            .prepare("SELECT id FROM employees WHERE LOWER(TRIM(nama_lengkap)) = LOWER(?) AND status_karyawan != 'NONAKTIF'")
            .all(targetDeliveryName) as Array<{ id: string }>;
          // Only auto-resolve legacy name-only delivery assignment when unambiguous (single active match)
          if (matchedEmps.length === 1 && matchedEmps[0]?.id) {
            targetDeliveryId = matchedEmps[0].id;
          }
        } catch {}
      }

      if (targetDeliveryId && targetDeliveryId !== "-" && targetDeliveryId !== "Belum Ditugaskan") {
        (safeUpdates as any).deliveryMessengerId = targetDeliveryId;
        safeUpdates.isDeliveryScheduled = true;
        if (!safeUpdates.deliveryStatus && !existing.deliveryStatus) {
          safeUpdates.deliveryStatus = "Terjadwal Antar";
        }
        if (safeUpdates.deliveryStatus === "Terjadwal Antar" && existing.metodePengantaran === "Ambil di Kantor" && !safeUpdates.metodePengantaran) {
          safeUpdates.metodePengantaran = "Diantar Kurir";
        }
        const existingDelivAcc = (existing.taskAcceptance || {})["Pengantaran Dokumen"];
        const sameCourierAccepted =
          existingDelivAcc?.status === "ACCEPTED" &&
          existingDelivAcc?.courierId &&
          existingDelivAcc.courierId === targetDeliveryId;
        if (!sameCourierAccepted && !(safeUpdates.taskAcceptance || {})["Pengantaran Dokumen"]) {
          safeUpdates.taskAcceptance = {
            ...(existing.taskAcceptance || {}),
            ...(safeUpdates.taskAcceptance || {}),
            ["Pengantaran Dokumen"]: {
              ...(existingDelivAcc || {}),
              status: "PENDING" as const,
              courierId: targetDeliveryId,
              courierName: targetDeliveryName || existingDelivAcc?.courierName || "Messenger",
              isLocked: false,
            },
          };
        }
      }
    }

    return runInTransaction(() => {
      // Invalidate existing Supervisor approval if fundamental order data changes after approval
      if (existing.approvedBySpv && (safeUpdates.customer || safeUpdates.nopol || safeUpdates.layanan)) {
        this.invalidateDocumentApproval(
          orderNo,
          `Perubahan data dasar order (${[safeUpdates.customer ? 'customer' : '', safeUpdates.nopol ? 'nopol' : '', safeUpdates.layanan ? 'layanan' : ''].filter(Boolean).join(', ')}) setelah supervisi disetujui`
        );
      }

      const success = dbOrderRepository.updateOrder(orderNo, safeUpdates);
      if (!success) {
        throw new ApiError(500, "UPDATE_FAILED", `Gagal memperbarui order ${orderNo}`);
      }

      recordUpdateOrderCostRevisions({
        existing,
        updates: safeUpdates,
        user,
        actorEmployeeId: resolveCanonicalActorEmployeeId(user),
        nowIso: new Date().toISOString(),
      });

      let updated = this.getByOrderNo(orderNo);
      this.linkOrderDocuments(updated);

      // Financial and Invoice atomic sync across orders and finance_invoices
      const inv = dbFinanceRepository.getInvoiceByOrderNo(orderNo);
      if (inv && ((safeUpdates as any).noInvoice !== undefined || safeUpdates.payment?.invoiceNo !== undefined)) {
        const authoritativeInvNo = inv.invoiceNo || inv.invoice;
        if (authoritativeInvNo && ((safeUpdates as any).noInvoice !== authoritativeInvNo || safeUpdates.payment?.invoiceNo !== authoritativeInvNo)) {
          dbOrderRepository.updateOrder(orderNo, {
            noInvoice: authoritativeInvNo,
            payment: {
              ...(updated?.payment || existing.payment || {}),
              invoiceNo: authoritativeInvNo,
            } as any,
          } as any);
          updated = this.getByOrderNo(orderNo);
        }
      }
      if (inv) {
        const resolvedSvcId = (safeUpdates as any).service_id || (safeUpdates as any).serviceId || inv.service_id || (inv as any).serviceId;
        const isTerminalCancelled =
          Boolean((existing as any).isCancelled) ||
          existing.currentStageName === "Dibatalkan" ||
          (existing as any).status === "Dibatalkan" ||
          String(inv.status || "").trim().toUpperCase() === "CANCELLED" ||
          String((inv as any).billingStatus || "").trim().toUpperCase() === "CANCELLED";

        if (isTerminalCancelled) {
          // Preserve terminal CANCELLED invoice state, refund liability, and payout metadata unconditionally
          dbFinanceRepository.saveInvoice({
            ...inv,
            customer: safeUpdates.customer || inv.customer,
            layanan: safeUpdates.layanan || inv.layanan,
            service_id: resolvedSvcId || undefined,
            serviceId: resolvedSvcId || undefined,
            nopol: safeUpdates.nopol || inv.nopol,
            status: "CANCELLED" as any,
            billingStatus: "CANCELLED" as any,
            namaPenerimaKeluar: (safeUpdates as any).namaPenerimaKeluar || (safeUpdates as any).namaPemilikRekeningKeluar || (inv as any).namaPenerimaKeluar || undefined,
            tandaTerima: (safeUpdates as any).tandaTerima || (inv as any).tandaTerima || undefined,
            ttbBPKB: (safeUpdates as any).ttbBPKB || (inv as any).ttbBPKB || undefined,
          } as any);
        } else {
          const newTotal = incomingTotal > 0
            ? incomingTotal
            : Number(inv.totalTagihan ?? inv.total_tagihan ?? 0);
          const hasExplicitSamsatUpdate =
            (safeUpdates as any).biayaSamsat !== undefined ||
            (safeUpdates as any).uangKeluar !== undefined;
          const hasItemizedTaxUpdate =
            (safeUpdates as any).pkb !== undefined ||
            (safeUpdates as any).dendaPkb !== undefined ||
            (safeUpdates as any).swdkllj !== undefined ||
            (safeUpdates as any).dendaSwdkllj !== undefined ||
            (safeUpdates as any).costSnapshot !== undefined;
          const rawIncomingSamsat = hasExplicitSamsatUpdate
            ? Number((safeUpdates as any).biayaSamsat ?? (safeUpdates as any).uangKeluar ?? 0)
            : (hasItemizedTaxUpdate ? undefined : Number(inv.biayaSamsat ?? inv.biaya_samsat ?? 0));
          const updatedCogs = resolveCanonicalSamsatCogs({
            biayaSamsat: rawIncomingSamsat,
            biayaJasa: (safeUpdates as any).biayaJasa ?? inv.biayaJasa ?? inv.biaya_jasa,
            biayaAntarJemput: (safeUpdates as any).biayaAntarJemput ?? inv.biayaAntarJemput ?? inv.biaya_antar_jemput,
            totalTagihan: newTotal,
            pkb: (safeUpdates as any).pkb ?? updated?.pkb,
            dendaPkb: (safeUpdates as any).dendaPkb ?? (updated as any)?.dendaPkb,
            swdkllj: (safeUpdates as any).swdkllj ?? updated?.swdkllj,
            dendaSwdkllj: (safeUpdates as any).dendaSwdkllj ?? updated?.dendaSwdkllj,
            costSnapshot: (safeUpdates as any).costSnapshot ?? updated?.costSnapshot,
            isCostVerified: Boolean(updated?.isCostVerified),
            isExplicitZero: Boolean((safeUpdates as any).isExplicitZero ?? (inv as any).isExplicitZero),
          });
          const newSamsat = updatedCogs.biayaSamsat;
          const newJasa = (safeUpdates as any).biayaJasa !== undefined
            ? Number((safeUpdates as any).biayaJasa)
            : ((safeUpdates as any).profit !== undefined
                ? Number((safeUpdates as any).profit)
                : Number(inv.biayaJasa ?? inv.biaya_jasa ?? 0));
          const newAntarJemput = (safeUpdates as any).biayaAntarJemput !== undefined
            ? Number((safeUpdates as any).biayaAntarJemput)
            : Number(inv.biayaAntarJemput ?? inv.biaya_antar_jemput ?? 0);
          const newLainnya = (safeUpdates as any).biayaLainnya !== undefined
            ? Number((safeUpdates as any).biayaLainnya)
            : Number((inv as any).biayaLainnya ?? (inv as any).biaya_lainnya ?? 0);
          const rawIncomingPaid =
            (safeUpdates as any).uangMasuk !== undefined
              ? Number((safeUpdates as any).uangMasuk)
              : safeUpdates.payment?.dibayar !== undefined
              ? Number(safeUpdates.payment.dibayar)
              : undefined;
          const currentDibayar = rawIncomingPaid !== undefined && !isNaN(rawIncomingPaid)
            ? rawIncomingPaid
            : Number(inv.dibayar ?? 0);
          const newSisa = Math.max(0, newTotal - currentDibayar);
          const newOverpayment = Math.max(0, currentDibayar - newTotal);
          const newRefundStatus =
            newOverpayment > 0
              ? (inv.refundStatus === "PROCESSED" ? "PROCESSED" : "PENDING")
              : "NONE";
          const newSettlement =
            newOverpayment > 0
              ? "OVERPAID"
              : currentDibayar >= newTotal && newTotal > 0
              ? "BALANCED"
              : (inv.settlementCondition || "PENDING_FINALIZATION");
          const newStatus =
            currentDibayar > newTotal && newTotal > 0
              ? "OVERPAID"
              : currentDibayar >= newTotal && newTotal > 0
              ? "PAID"
              : currentDibayar > 0
              ? "PARTIAL"
              : "UNPAID";

          const updateProfitEval = resolveCanonicalInvoiceProfitAndHold({
            totalTagihan: newTotal,
            verifiedPaid: currentDibayar,
            biayaSamsat: newSamsat,
            biayaLainnya: newLainnya,
            isExplicitZero: Boolean((inv as any).isExplicitZero || (inv as any).is_explicit_zero),
            isDraftEstimate: Boolean((inv as any).isDraftEstimate || (inv as any).is_draft_estimate),
            isCostVerified: (inv as any).isCostVerified,
            costVerificationStatus: (inv as any).costVerificationStatus || (inv as any).cost_verification_status,
            costClassification: (inv as any).costClassification,
            costCompletenessStatus: (inv as any).costCompletenessStatus || (inv as any).cost_completeness_status,
            profitStatus: (inv as any).profitStatus || (inv as any).profit_status,
          });
          const updatedProfit = updateProfitEval.grossProfit;

          dbFinanceRepository.saveInvoice({
            ...inv,
            customer: safeUpdates.customer || inv.customer,
            layanan: safeUpdates.layanan || inv.layanan,
            service_id: resolvedSvcId || undefined,
            serviceId: resolvedSvcId || undefined,
            nopol: safeUpdates.nopol || inv.nopol,
            totalTagihan: newTotal,
            dibayar: currentDibayar,
            overpayment: newOverpayment,
            refundStatus: newRefundStatus as any,
            settlementCondition: newSettlement as any,
            biayaSamsat: newSamsat,
            pendapatanJasa: newJasa,
            biayaJasa: newJasa,
            biayaAntarJemput: newAntarJemput,
            biayaLainnya: newLainnya,
            profit: updatedProfit,
            profitStatus: updateProfitEval.profitStatus as any,
            sisa: newSisa,
            status: newStatus as any,
            metodePembayaran:
              (safeUpdates as any).metodePembayaranMasuk ||
              safeUpdates.payment?.metodePembayaran ||
              inv.metodePembayaran,
            bank:
              (safeUpdates as any).bankUangMasuk ||
              safeUpdates.payment?.namaBank ||
              inv.bank,
            namaPenerimaKeluar: (safeUpdates as any).namaPenerimaKeluar || (safeUpdates as any).namaPemilikRekeningKeluar || (inv as any).namaPenerimaKeluar || undefined,
            tandaTerima: (safeUpdates as any).tandaTerima ?? (inv as any).tandaTerima ?? undefined,
            ttbBPKB: (safeUpdates as any).ttbBPKB ?? (inv as any).ttbBPKB ?? undefined,
            ...((safeUpdates as any).tanggalUangMasuk !== undefined ? { tanggalUangMasuk: (safeUpdates as any).tanggalUangMasuk } : {}),
            ...((safeUpdates as any).noRekeningMasuk !== undefined ? { noRekeningMasuk: (safeUpdates as any).noRekeningMasuk } : {}),
            ...((safeUpdates as any).namaRekeningMasuk !== undefined ? { namaRekeningMasuk: (safeUpdates as any).namaRekeningMasuk } : {}),
          } as any);
        }
      }

      // Audit Log with verified actor
      dbAuditRepository.save({
        id: `log-ord-update-${Date.now()}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "UPDATE",
        module: "Order Tracking",
        details: `Memperbarui data order ${orderNo}`,
        metadata: { orderNo, updates: safeUpdates },
        createdAt: new Date().toISOString(),
      });

      return updated;
    });
  }

  /**
   * Dedicated Stage 1 Verification Endpoint Service
   * Verifies a newly created order at Stage 1 WITHOUT advancing its stage.
   * Sets `stage1Verified` (never sets Stage 5's `isVerified` cost/component lock flag).
   */
  public verifyOrder(
    orderNo: string,
    payload: { notes?: string } = {},
    user?: TokenPayload | null
  ): OperationalOrder {
    if (!orderNo || typeof orderNo !== "string") {
      throw new ApiError(400, "VALIDATION_ERROR", "Nomor order wajib diisi.");
    }

    const role = (user?.role || "").toLowerCase().trim();
    if (role && role !== "administrator" && role !== "admin") {
      throw new ApiError(403, "FORBIDDEN", "Hanya Admin atau Supervisor yang berwenang memverifikasi order baru pada Stage 1.");
    }

    const actorEmployeeId = resolveCanonicalActorEmployeeId(user);
    const verifierName = user?.nama || (user as any)?.userName || "Admin";
    const nowIso = new Date().toISOString();

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan dan tidak dapat diverifikasi.`);
      }
      if ((existing as any).isArchived) {
        throw new ApiError(400, "ORDER_ARCHIVED", `Order '${orderNo}' sudah diarsipkan dan tidak dapat diverifikasi.`);
      }

      const stageList = STAGES as readonly string[];
      const currentStep =
        existing.currentStep !== undefined && Number(existing.currentStep) >= 1 && Number(existing.currentStep) <= 8
          ? Number(existing.currentStep)
          : (existing.currentStageName ? stageList.indexOf(existing.currentStageName as any) + 1 : 1);

      if (currentStep !== 1 && existing.currentStageName !== "Verifikasi") {
        throw new ApiError(
          400,
          "INVALID_STAGE",
          `Verifikasi Order Baru hanya dapat dilakukan pada Stage 1 (Verifikasi), tahapan saat ini adalah Step ${currentStep} (${existing.currentStageName}).`
        );
      }

      if ((existing as any).stage1Verified || existing.isVerified) {
        throw new ApiError(
          409,
          "ALREADY_VERIFIED",
          `Order '${orderNo}' sudah diverifikasi pada Stage 1 sebelumnya.`
        );
      }

      const updates: Partial<OperationalOrder> = {
        stage1Verified: true,
        stage1VerifiedBy: verifierName,
        stage1VerifiedAt: nowIso,
        verifiedBy: verifierName,
        verifiedAt: nowIso,
      };

      const ok = dbOrderRepository.updateOrder(orderNo, updates);
      if (!ok) {
        throw new ApiError(500, "VERIFY_FAILED", `Gagal memverifikasi order ${orderNo}.`);
      }

      const cleanNote = typeof payload?.notes === "string" && payload.notes.trim()
        ? payload.notes.trim()
        : `Order diverifikasi di Stage 1 oleh ${verifierName}.`;

      dbOrderRepository.recordStatusHistory(
        orderNo,
        1,
        1,
        "Verifikasi",
        cleanNote,
        actorEmployeeId || null
      );

      dbAuditRepository.save({
        id: `log-ord-verify-s1-${Date.now()}`,
        userId: actorEmployeeId || user?.userId || "usr-system",
        userName: verifierName,
        userRole: user?.role || "admin",
        action: "VERIFY_ORDER_STAGE1",
        module: "Order Tracking",
        details: `Order ${orderNo} diverifikasi pada Stage 1 oleh ${verifierName} (tetap di Stage 1)`,
        metadata: { orderNo, stage: 1, stage1VerifiedBy: verifierName, stage1VerifiedAt: nowIso },
        createdAt: nowIso,
      });

      return this.getByOrderNo(orderNo)!;
    });
  }

  public getCostRevisions(orderNo: string) {
    const existing = this.getByOrderNo(orderNo);
    if (!existing) {
      throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
    }
    return dbOrderCostRevisionRepository.getByOrderNo(orderNo);
  }

  public advanceOrder(orderNo: string, targetStage: StageName, updates: Partial<OperationalOrder> = {}, user?: TokenPayload | null): OperationalOrder {
    if (!orderNo || typeof orderNo !== "string") {
      throw new ApiError(400, "VALIDATION_ERROR", "Nomor order wajib diisi.");
    }
    if (!(STAGES as readonly string[]).includes(targetStage)) {
      throw new ApiError(400, "INVALID_STAGE", `Target stage '${targetStage}' tidak valid.`);
    }

    // Resolve canonical actor employee identity from authenticated server context
    const actorEmployeeId = resolveCanonicalActorEmployeeId(user);

    const updated = runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan dan tidak dapat diproses lebih lanjut.`);
      }
      if ((existing as any).isArchived) {
        throw new ApiError(400, "ORDER_ARCHIVED", `Order '${orderNo}' sudah diarsipkan dan tidak dapat diubah tahapan.`);
      }

      const stageList = STAGES as readonly string[];
      const currentStep = existing.currentStep !== undefined && Number(existing.currentStep) >= 1 && Number(existing.currentStep) <= 8
        ? Number(existing.currentStep)
        : (existing.currentStageName ? stageList.indexOf(existing.currentStageName as any) + 1 : 1);
      const targetStep = stageList.indexOf(targetStage) + 1;

      // Terminal step guard: order completed at Step 8 cannot advance
      if (currentStep === 8 || existing.currentStageName === "Dokumen Telah Diterima") {
        if (targetStage !== "Dokumen Telah Diterima") {
          throw new ApiError(
            400,
            "INVALID_STAGE_TRANSITION",
            `Order '${orderNo}' sudah berada pada tahap selesai (Dokumen Telah Diterima) dan tidak dapat dimajukan lagi.`
          );
        }
      }

      // Backward transition guard: advance endpoint cannot move backwards
      if (targetStep < currentStep) {
        throw new ApiError(
          400,
          "INVALID_STAGE_TRANSITION",
          `Transisi mundur dari '${existing.currentStageName}' (Step ${currentStep}) ke '${targetStage}' (Step ${targetStep}) tidak dapat dilakukan melalui endpoint /advance. Gunakan endpoint /rollback.`
        );
      }

      const isDatangLangsung =
        existing.metodeLayanan === "Datang Langsung" ||
        existing.costSnapshot?.metodeLayanan === "Datang Langsung";

      const isStage6Authorized = (caller?: TokenPayload | null): boolean => {
        if (!caller) return false;
        const callerRole = (caller.role || "").toLowerCase();
        return callerRole === "administrator";
      };

      // Forward transition guard: sequential enforcement and Datang Langsung shortcut
      if (targetStep > currentStep) {
        const isNormalNextStep = targetStep === currentStep + 1;
        const isDatangLangsungShortcut = currentStep === 1 && targetStep === 3 && isDatangLangsung;

        if (!isNormalNextStep && !isDatangLangsungShortcut) {
          throw new ApiError(
            400,
            "INVALID_STAGE_TRANSITION",
            `Transisi tahapan tidak valid: Order tidak dapat melompat dari '${existing.currentStageName}' (Step ${currentStep}) ke '${targetStage}' (Step ${targetStep}). Urutan tahapan harus diproses secara sekuensial.`
          );
        }
      }

      // Gating 1 -> >1: Verifikasi Order Baru -> Penjadwalan (or Verifikasi Dokumen for Datang Langsung)
      if (currentStep === 1 && targetStep > 1) {
        const hasStage1Verified = Boolean((existing as any).stage1Verified || existing.isVerified);
        if (!hasStage1Verified) {
          throw new ApiError(
            400,
            "ORDER_NOT_VERIFIED",
            "Order wajib diverifikasi terlebih dahulu melalui tombol Verifikasi pada Stage 1 sebelum dapat dilanjutkan ke tahap berikutnya."
          );
        }
      }

      // Role authority check: Supervisi Stage 6 is strictly SVP-only
      if (existing.currentStageName === "Supervisi" || currentStep === 6) {
        if (user && !isStage6Authorized(user)) {
          throw new ApiError(403, "FORBIDDEN", "Stage 6 (Supervisi) bersifat eksklusif untuk SVP.");
        }
      }

      // Gating 2 -> 3: Penjadwalan -> Verifikasi Dokumen (Authoritative DB check only)
      if (currentStep === 2 && targetStep === 3) {
        const hasAssignedMessenger = Boolean(
          (existing.assignedMessengerId && existing.assignedMessengerId !== "Belum Ditugaskan" && existing.assignedMessengerId !== "-") ||
          (existing.messenger && existing.messenger !== "Belum Ditugaskan" && existing.messenger !== "-")
        );
        const isPickupDone =
          isDatangLangsung ||
          Boolean(existing.pickupCompleted) ||
          existing.messengerTaskStatus === "Dokumen Sudah Tersedia";
        if (!isPickupDone || (!isDatangLangsung && !hasAssignedMessenger)) {
          throw new ApiError(
            400,
            "PREREQUISITE_NOT_MET",
            "Penjemputan berkas oleh kurir belum selesai. Order belum dapat dimajukan ke Verifikasi Dokumen."
          );
        }
      }

      // Gating 3 -> 4: Verifikasi Dokumen -> Proses Samsat (Physical documents verified required)
      if (currentStep === 3 && targetStep === 4) {
        const isDocsDone =
          updates.documentsVerified ||
          existing.documentsVerified;
        if (!isDocsDone) {
          throw new ApiError(
            400,
            "PREREQUISITE_NOT_MET",
            "Verifikasi kelengkapan berkas fisik wajib disetujui terlebih dahulu sebelum order dapat diproses ke Samsat."
          );
        }
      }

      // Gating 4.5: Stage 4 -> Stage 5 Samsat Components & Samsat Pickup Completion Gating (Authoritative DB state only)
      if (currentStep === 4 && targetStep >= 5) {
        const valResult = validateSamsatCompletion(existing);
        if (!valResult.allowed) {
          throw new ApiError(
            400,
            valResult.code || "SAMSAT_COMPONENTS_INCOMPLETE",
            valResult.error || "Seluruh tahapan komponen loket Samsat wajib berstatus Selesai (COMPLETED) sebelum order dapat dilanjutkan."
          );
        }
        if (existing.samsatPickupStatus !== "Dokumen Samsat Diterima di Kantor") {
          throw new ApiError(
            400,
            "PREREQUISITE_NOT_MET",
            "Dokumen hasil Samsat belum diserahkan dan diterima di kantor melalui endpoint tugas kurir."
          );
        }
      }

      // Persetujuan dokumen & verifikasi biaya Stage 5 gating (Verifikasi Ulang -> Supervisi)
      // Must NEVER treat Stage 3's documentsVerified, Stage 1's isVerified, or Stage 5 documentApproval as cost verification!
      if (existing.currentStageName === "Verifikasi Ulang" && targetStage === "Supervisi") {
        const isStage5DocsApproved = Boolean(
          existing.documentApproval?.stage5Verified
        );
        if (!isStage5DocsApproved) {
          throw new ApiError(
            400,
            "DOCUMENTS_NOT_VERIFIED",
            "Dokumen berkas Samsat wajib diperiksa dan disetujui terlebih dahulu pada Stage 5 (Verifikasi Ulang) sebelum order diajukan ke Supervisi."
          );
        }

        const hasStage5CostVerified = Boolean(
          (existing as any).stage5CostVerified ||
          existing.costCompletenessStatus === "VERIFIED" ||
          (existing.costVerifiedAt && existing.costVerifiedBy)
        );
        if (!hasStage5CostVerified) {
          throw new ApiError(
            400,
            "COST_NOT_VERIFIED",
            "Rekonsiliasi & verifikasi ulang biaya Stage 5 wajib diselesaikan dan disimpan terlebih dahulu sebelum order diajukan ke Supervisi."
          );
        }
      }

      // Sanitize advance updates: strip operational workflow status flags so /advance cannot forge completion state,
      // and prevent unauthorized callers from forging Stage 5/6 approval or cost verification metadata.
      const canApproveStage6 = isStage6Authorized(user);
      const safeAdvanceUpdates: Partial<OperationalOrder> = { ...updates };
      delete (safeAdvanceUpdates as any).pickupCompleted;
      delete (safeAdvanceUpdates as any).pickup_completed;
      delete (safeAdvanceUpdates as any).messengerTaskStatus;
      delete (safeAdvanceUpdates as any).messenger_task_status;
      delete (safeAdvanceUpdates as any).isScheduled;
      delete (safeAdvanceUpdates as any).is_scheduled;
      delete (safeAdvanceUpdates as any).samsatStatus;
      delete (safeAdvanceUpdates as any).samsat_status;
      delete (safeAdvanceUpdates as any).samsatPickupStatus;
      delete (safeAdvanceUpdates as any).samsat_pickup_status;
      delete (safeAdvanceUpdates as any).deliveryStatus;
      delete (safeAdvanceUpdates as any).delivery_status;
      delete (safeAdvanceUpdates as any).isReceived;
      delete (safeAdvanceUpdates as any).is_received;
      delete (safeAdvanceUpdates as any).isVerified;
      delete (safeAdvanceUpdates as any).is_verified;
      delete (safeAdvanceUpdates as any).stage1Verified;
      delete (safeAdvanceUpdates as any).stage1VerifiedBy;
      delete (safeAdvanceUpdates as any).stage1VerifiedAt;
      delete (safeAdvanceUpdates as any).verifiedBy;
      delete (safeAdvanceUpdates as any).verifiedAt;
      delete (safeAdvanceUpdates as any).costChangeRevisions;
      delete (safeAdvanceUpdates as any).stage5CostVerified;
      delete (safeAdvanceUpdates as any).stage5_cost_verified;
      delete (safeAdvanceUpdates as any).isCostVerified;
      delete (safeAdvanceUpdates as any).is_cost_verified;
      delete (safeAdvanceUpdates as any).costCompletenessStatus;
      delete (safeAdvanceUpdates as any).cost_completeness_status;
      delete (safeAdvanceUpdates as any).costVerifiedAt;
      delete (safeAdvanceUpdates as any).costVerifiedBy;
      delete (safeAdvanceUpdates as any).finalCost;
      delete (safeAdvanceUpdates as any).final_cost;
      delete (safeAdvanceUpdates as any).biayaSamsat;
      delete (safeAdvanceUpdates as any).biaya_samsat;

      if (safeAdvanceUpdates.documentApproval) {
        safeAdvanceUpdates.documentApproval = {
          ...(safeAdvanceUpdates.documentApproval as any),
        };
        delete (safeAdvanceUpdates.documentApproval as any).stage5Verified;
        delete (safeAdvanceUpdates.documentApproval as any).stage5VerifiedBy;
        delete (safeAdvanceUpdates.documentApproval as any).stage5VerifiedAt;
      }

      if (!canApproveStage6) {
        delete (safeAdvanceUpdates as any).approvedBySpv;
        delete (safeAdvanceUpdates as any).spvName;
        delete (safeAdvanceUpdates as any).spvApprovedAt;
        delete (safeAdvanceUpdates as any).spvNotes;
        if (safeAdvanceUpdates.documentApproval) {
          delete (safeAdvanceUpdates.documentApproval as any).stage6Approved;
          delete (safeAdvanceUpdates.documentApproval as any).stage6ApprovedBy;
          delete (safeAdvanceUpdates.documentApproval as any).stage6ApprovedAt;
        }
      } else if (safeAdvanceUpdates.approvedBySpv) {
        safeAdvanceUpdates.spvName = user!.nama;
        safeAdvanceUpdates.spvApprovedAt = new Date().toISOString();
      }

      // Persetujuan dokumen Stage 6 gating (Supervisi -> Pengantaran)
      if (existing.currentStageName === "Supervisi" && targetStage === "Pengantaran") {
        const isApproved =
          (canApproveStage6 && (safeAdvanceUpdates.documentApproval?.stage6Approved || safeAdvanceUpdates.approvedBySpv)) ||
          existing.documentApproval?.stage6Approved ||
          existing.approvedBySpv;
        if (!isApproved) {
          throw new ApiError(
            400,
            "DOCUMENTS_NOT_APPROVED",
            "Dokumen hasil Samsat wajib disetujui pada Stage 6 (Supervisi) terlebih dahulu melalui persetujuan dokumen resmi sebelum order dilanjutkan ke Pengantaran."
          );
        }
        dbOrderCostRevisionRepository.approvePendingRevisions({
          orderNo,
          approvedBy: user?.nama || "Supervisor",
          approvedByEmployeeId: actorEmployeeId || null,
          approvedAt: new Date().toISOString(),
        });
      }

      // Gating 7 -> 8: Pengantaran -> Dokumen Telah Diterima (Authoritative DB check only; proof-of-handover upload/form is optional)
      if (currentStep === 7 && targetStep === 8) {
        const isDeliveryDone =
          existing.deliveryStatus === "Dokumen Diserahkan" ||
          Boolean(existing.isReceived);
        if (!isDeliveryDone) {
          throw new ApiError(
            400,
            "PREREQUISITE_NOT_MET",
            "Pengantaran dokumen kepada customer belum diselesaikan. Selesaikan pengiriman terlebih dahulu."
          );
        }
      }

      if (targetStage === "Proses Samsat" && !safeAdvanceUpdates.samsatProcesses) {
        const syncRes = syncOrderActiveSamsatComponents(
          { ...existing, ...safeAdvanceUpdates } as OperationalOrder,
          { allowAddNewComponents: true, allowPruneUnstartedBeforeSamsat: true }
        );
        if (syncRes.changed) {
          safeAdvanceUpdates.samsatProcesses = syncRes.samsatProcesses;
          if (syncRes.messengerComponentProgress && !safeAdvanceUpdates.messengerComponentProgress) {
            safeAdvanceUpdates.messengerComponentProgress = syncRes.messengerComponentProgress;
          }
        }
      }

      const success = dbOrderRepository.advanceOrder(orderNo, targetStage, safeAdvanceUpdates, actorEmployeeId);
      if (!success) {
        throw new ApiError(500, "ADVANCE_FAILED", `Gagal memajukan order ${orderNo} ke stage ${targetStage}`);
      }

      const currentUpdated = this.getByOrderNo(orderNo);
      this.linkOrderDocuments(currentUpdated);

      // Audit Log with verified actor
      dbAuditRepository.save({
        id: `log-ord-advance-${Date.now()}`,
        userId: actorEmployeeId || user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "ADVANCE_STAGE",
        module: "Order Tracking",
        details: `Transisi order ${orderNo} dari '${existing.currentStageName}' ke '${targetStage}'`,
        metadata: { orderNo, fromStage: existing.currentStageName, toStage: targetStage, actorEmployeeId },
        createdAt: new Date().toISOString(),
      });

      return currentUpdated;
    });

    // Side effect (Notification) executed asynchronously outside the transaction boundary
    this.triggerOrderNotification(updated, "ORDER_UPDATE", targetStage);

    return updated;
  }

  public rollbackOrder(orderNo: string, targetStage: StageName, updates: Partial<OperationalOrder> = {}, user?: TokenPayload | null): OperationalOrder {
    if (!orderNo || typeof orderNo !== "string") {
      throw new ApiError(400, "VALIDATION_ERROR", "Nomor order wajib diisi.");
    }
    if (!(STAGES as readonly string[]).includes(targetStage)) {
      throw new ApiError(400, "INVALID_STAGE", `Target stage rollback '${targetStage}' tidak valid.`);
    }

    // Role authority check
    if (user && user.role === "messenger") {
      throw new ApiError(403, "FORBIDDEN", "Messenger tidak memiliki akses untuk rollback tahapan order.");
    }
    if (user && user.role === "finance") {
      throw new ApiError(403, "FORBIDDEN", "Finance tidak berwenang mengubah tahapan operasional order.");
    }

    // Resolve canonical actor employee identity from authenticated server context
    const actorEmployeeId = resolveCanonicalActorEmployeeId(user);

    const updated = runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan dan tidak dapat di-rollback.`);
      }
      if ((existing as any).isArchived) {
        throw new ApiError(400, "ORDER_ARCHIVED", `Order '${orderNo}' sudah diarsipkan dan tidak dapat di-rollback.`);
      }

      const stageList = STAGES as readonly string[];
      const currentStep = existing.currentStep !== undefined && Number(existing.currentStep) >= 1 && Number(existing.currentStep) <= 8
        ? Number(existing.currentStep)
        : (existing.currentStageName ? stageList.indexOf(existing.currentStageName as any) + 1 : 1);
      const targetStep = stageList.indexOf(targetStage) + 1;

      if (targetStep >= currentStep) {
        throw new ApiError(
          400,
          "INVALID_ROLLBACK",
          `Tahapan tujuan rollback '${targetStage}' (Step ${targetStep}) harus mendahului tahapan saat ini '${existing.currentStageName}' (Step ${currentStep}).`
        );
      }
      const revokedApproval = { ...((existing as any).documentApproval || {}) };
      const revokedFields: string[] = [];
      const rollbackUpdates: Partial<OperationalOrder> = { ...updates };

      // 1. Audit & Revoke Stage 6 approval if destination <= Step 6
      if (targetStep <= 6) {
        if (revokedApproval.stage6Approved) {
          revokedApproval.stage6Approved = false;
          delete revokedApproval.stage6ApprovedBy;
          delete revokedApproval.stage6ApprovedAt;
          delete revokedApproval.approvedDocsSnapshot;
          revokedFields.push("stage6Approved (Supervisor)");
        }
        rollbackUpdates.approvedBySpv = false;
        (rollbackUpdates as any).spvApprovedAt = null;
        (rollbackUpdates as any).spvName = null;

        // Reset delivery scheduling if rolled back to or before Stage 6
        rollbackUpdates.isDeliveryScheduled = false;
        (rollbackUpdates as any).deliveryStartedAt = null;
        (rollbackUpdates as any).deliveryStatus = null;
        (rollbackUpdates as any).tanggalPengantaran = null;
      }

      // 2. Audit & Revoke Stage 5 approval if destination <= Step 5
      if (targetStep <= 5) {
        if (revokedApproval.stage5Verified) {
          revokedApproval.stage5Verified = false;
          delete revokedApproval.stage5VerifiedBy;
          delete revokedApproval.stage5VerifiedAt;
          revokedFields.push("stage5Verified (Verifikasi Ulang)");
        }
        rollbackUpdates.documentsVerified = false;
        rollbackUpdates.isVerified = false;
        (rollbackUpdates as any).stage5CostVerified = false;
        (rollbackUpdates as any).isCostVerified = false;
        (rollbackUpdates as any).costCompletenessStatus = "PARTIAL_ESTIMATE";
        (rollbackUpdates as any).costVerifiedAt = null;
        (rollbackUpdates as any).costVerifiedBy = null;
      }

      // 2b. Reset Stage 1 verification only if rolling all the way back to Step 1
      if (targetStep === 1 && existing.stage1Verified) {
        rollbackUpdates.stage1Verified = false;
        (rollbackUpdates as any).stage1VerifiedBy = undefined;
        (rollbackUpdates as any).stage1VerifiedAt = undefined;
        (rollbackUpdates as any).verifiedBy = undefined;
        (rollbackUpdates as any).verifiedAt = undefined;
        revokedFields.push("stage1Verified (Verifikasi Order Baru)");
      }

      // 3. Reset Stage 8 reception completion if destination <= Step 7
      if (targetStep <= 7) {
        rollbackUpdates.isReceived = false;
        (rollbackUpdates as any).tanggalDiterima = null;
        (rollbackUpdates as any).receiverName = null;
      }

      // 4. Reset Samsat completion flags if destination <= Step 4 & increment cycle
      if (targetStep <= 4) {
        const nextCycle = ((existing as any).samsatCycle || 1) + 1;
        if (existing.samsatStatus === "Selesai") {
          rollbackUpdates.samsatStatus = "Sedang Proses Samsat";
          rollbackUpdates.samsatCycle = nextCycle;
          revokedFields.push("samsatStatus: Selesai -> Sedang Proses Samsat");
        }
        if (
          existing.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor" ||
          existing.samsatPickupStatus === "Sedang Jemput Dokumen Samsat" ||
          existing.samsatPickupStatus === "Terkendala"
        ) {
          rollbackUpdates.samsatPickupStatus = "Belum Dijadwal";
          delete (rollbackUpdates as any).samsatPickupMessengerId;
          delete (rollbackUpdates as any).samsatPickupMessenger;
          delete (rollbackUpdates as any).samsatPickupMessengerNama;
          delete (rollbackUpdates as any).samsatPickupStartedAt;
          delete (rollbackUpdates as any).samsatPickupCompletedAt;
          revokedFields.push(`samsatPickupStatus: ${existing.samsatPickupStatus} -> Belum Dijadwal (Superseded)`);
        }

        // Mark previous Jemput Hasil Samsat acceptance as SUPERSEDED for cycle isolation
        if (existing.taskAcceptance?.["Jemput Hasil Samsat"]) {
          rollbackUpdates.taskAcceptance = {
            ...(rollbackUpdates.taskAcceptance || existing.taskAcceptance || {}),
            ["Jemput Hasil Samsat"]: {
              ...(existing.taskAcceptance["Jemput Hasil Samsat"] as any),
              status: "SUPERSEDED" as any,
              isLocked: true,
              supersededAt: new Date().toISOString(),
              supersededReason: `Samsat rolled back to Step ${targetStep} (Cycle ${nextCycle})`,
            },
          };
        }
      }

      rollbackUpdates.documentApproval = revokedApproval;
      rollbackUpdates.currentStageName = targetStage;
      rollbackUpdates.currentStep = targetStep;

      const success = dbOrderRepository.updateOrder(orderNo, rollbackUpdates);
      if (!success) {
        throw new ApiError(500, "ROLLBACK_FAILED", `Gagal memproses rollback order ${orderNo} ke stage ${targetStage}`);
      }

      // Atomically record rollback in order_status_history with canonical actor
      dbOrderRepository.recordStatusHistory(
        orderNo,
        currentStep,
        targetStep,
        targetStage,
        (updates as any)?.catatanPenjadwalan || (updates as any)?.catatan || `Rollback order ${orderNo} dari '${existing.currentStageName}' (Step ${currentStep}) ke '${targetStage}' (Step ${targetStep})`,
        actorEmployeeId || null
      );

      const currentUpdated = this.getByOrderNo(orderNo);
      this.linkOrderDocuments(currentUpdated);

      // 5. Audit invoice and financial ledger: NEVER wipe recorded payments
      const inv = dbFinanceRepository.getInvoiceByOrderNo(orderNo);
      if (inv) {
        const recordedPaid = Number(inv.dibayar ?? inv.terbayar ?? 0);
        const hasRecordedPayment = recordedPaid > 0 || inv.status === "PAID" || inv.status === "PARTIAL";
        const wasCompleted = inv.billingStatus === "COMPLETED";

        if (hasRecordedPayment) {
          // Preserve all financial numbers & payment status!
          const invUpdates: Partial<any> = {};
          if (wasCompleted) {
            invUpdates.billingStatus = "ACTIVE";
          }
          invUpdates.keterangan = `Order di-rollback ke '${targetStage}'. Pembayaran riil Rp ${recordedPaid.toLocaleString("id-ID")} (${inv.status}) tetap aman dipertahankan.`;
          dbFinanceRepository.updateInvoice(inv.id, invUpdates);
        } else {
          // No payments recorded yet
          const invUpdates: Partial<any> = {};
          if (wasCompleted) {
            invUpdates.billingStatus = "ACTIVE";
          }
          invUpdates.keterangan = `Order di-rollback dari '${existing.currentStageName}' ke '${targetStage}'.`;
          dbFinanceRepository.updateInvoice(inv.id, invUpdates);
        }
      }

      // 6. Audit Log
      const revocationNote = revokedFields.length > 0 ? ` [Izin/Approval dicabut: ${revokedFields.join(", ")}]` : "";
      dbAuditRepository.save({
        id: `log-ord-rollback-${Date.now()}`,
        userId: user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "ROLLBACK_STAGE",
        module: "Order Tracking",
        details: `Rollback order ${orderNo} dari '${existing.currentStageName}' (Step ${currentStep}) ke '${targetStage}' (Step ${targetStep})${revocationNote}`,
        metadata: {
          orderNo,
          fromStage: existing.currentStageName,
          fromStep: currentStep,
          toStage: targetStage,
          toStep: targetStep,
          revokedFields,
        },
        createdAt: new Date().toISOString(),
      });

      return currentUpdated;
    });

    // Side effect (Notification) executed asynchronously outside the transaction boundary
    this.triggerOrderNotification(updated, "ORDER_UPDATE", `Rollback ke ${targetStage}`);

    return updated;
  }

  public approveOrderDocuments(
    orderNo: string,
    stage: 5 | 6,
    user: TokenPayload,
    snapshotDocs: string[] = []
  ): OperationalOrder {
    const existing = this.getByOrderNo(orderNo);
    if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
      throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan dan persetujuan dokumen tidak dapat diproses.`);
    }

    const nowIso = new Date().toISOString();

    if (stage === 6) {
      const role = (user.role || "").toLowerCase();
      const isSpv = role === "administrator";
      if (!isSpv) {
        throw new ApiError(403, "FORBIDDEN", "Stage 6 (Supervisi) hanya dapat disetujui oleh SVP.");
      }
    }

    if (stage === 5) {
      const canVerifyStage5 = user.role === "administrator" || user.role === "admin";
      if (!canVerifyStage5) {
        throw new ApiError(403, "FORBIDDEN", "Hanya Admin dan Supervisor / SVP yang berwenang memverifikasi dokumen Stage 5.");
      }
    }

    const currentApproval = (existing as any).documentApproval || {
      stage5Verified: false,
      stage6Approved: false,
    };

    const updatedApproval = {
      ...currentApproval,
      ...(stage === 5
        ? {
            stage5Verified: true,
            stage5VerifiedBy: user.nama,
            stage5VerifiedAt: nowIso,
            approvedDocsSnapshot: snapshotDocs,
          }
        : {
            stage6Approved: true,
            stage6ApprovedBy: user.nama,
            stage6ApprovedAt: nowIso,
            approvedDocsSnapshot: snapshotDocs,
          }),
    };

    const updates: Partial<OperationalOrder> = {
      ...({ documentApproval: updatedApproval } as any),
      ...(stage === 5 ? { documentsVerified: true } : {}),
      ...(stage === 6 ? { approvedBySpv: true, spvApprovedAt: nowIso, spvName: user.nama } : {}),
    };

    return runInTransaction(() => {
      dbOrderRepository.updateOrder(orderNo, updates);

      if (stage === 6) {
        dbOrderCostRevisionRepository.approvePendingRevisions({
          orderNo,
          approvedBy: user.nama || "Supervisor",
          approvedByEmployeeId: resolveCanonicalActorEmployeeId(user),
          approvedAt: nowIso,
        });
      }

      dbAuditRepository.save({
        id: `log-doc-approve-${Date.now()}`,
        userId: user.userId || "usr-system",
        userName: user.nama || "Staff",
        userRole: user.role || "admin",
        action: stage === 5 ? "STAGE5_DOCS_VERIFIED" : "STAGE6_DOCS_APPROVED",
        module: "Order Tracking",
        details: `${stage === 5 ? 'Verifikasi' : 'Persetujuan'} dokumen untuk order ${orderNo} oleh ${user.nama} (${user.role})`,
        metadata: { orderNo, stage, snapshotDocs },
        createdAt: nowIso,
      });

      const updated = this.getByOrderNo(orderNo);
      this.linkOrderDocuments(updated);
      return updated;
    });
  }

  public invalidateDocumentApproval(orderNo: string, reason?: string): void {
    const existing = this.getByOrderNo(orderNo);
    if (!existing) return;

    runInTransaction(() => {
      dbOrderRepository.updateOrder(orderNo, {
        ...({
          documentApproval: {
            stage5Verified: false,
            stage6Approved: false,
            approvedDocsSnapshot: [],
          },
        } as any),
        documentsVerified: false,
        approvedBySpv: false,
      });

      dbAuditRepository.save({
        id: `log-doc-inval-${Date.now()}`,
        userId: "usr-system",
        userName: "System Audit",
        userRole: "system",
        action: "DOCUMENT_APPROVAL_INVALIDATED",
        module: "Order Tracking",
        details: `Persetujuan dokumen dibatalkan untuk order ${orderNo}. Alasan: ${reason || 'Perubahan dokumen'}`,
        metadata: { orderNo, reason },
        createdAt: new Date().toISOString(),
      });
    });
  }

  public archiveOrder(orderNo: string, user?: TokenPayload | null): boolean {
    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(
          400,
          "ORDER_CANCELLED",
          `Order '${orderNo}' sudah dibatalkan dan tidak dapat diarsipkan melalui arsip penyelesaian normal.`
        );
      }

      if ((existing as any).isArchived === 2) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' telah dihapus dari rekap.`);
      }

      if ((existing as any).isArchived === true || Number((existing as any).isArchived) === 1) {
        // Idempotent safe return when order is already archived
        return true;
      }

      const resolvedStep = Number(existing.currentStep);
      const isAtStage8 =
        resolvedStep === 8 &&
        existing.currentStageName === "Dokumen Telah Diterima";

      if (!isAtStage8) {
        throw new ApiError(
          400,
          "INVALID_ARCHIVE_STAGE",
          `Order '${orderNo}' belum mencapai Stage 8 (Dokumen Telah Diterima) dan tidak dapat diarsipkan (saat ini: Stage ${resolvedStep || "-"} - ${existing.currentStageName || "-"}).`
        );
      }

      const success = dbOrderRepository.archiveOrder(orderNo);
      if (success) {
        dbAuditRepository.save({
          id: `log-ord-arch-${Date.now()}`,
          userId: user?.userId || "usr-system",
          userName: user?.nama || "Admin API",
          userRole: user?.role || "admin",
          action: "ARCHIVE",
          module: "Order Tracking",
          details: `Mengarsipkan order ${orderNo} (Stage 8 - Dokumen Telah Diterima)`,
          metadata: {
            orderNo,
            previousStep: resolvedStep,
            previousStageName: existing.currentStageName,
          },
          createdAt: new Date().toISOString(),
        });
      }
      return success;
    });
  }

  public deleteArchivedOrder(orderNo: string, user?: TokenPayload | null): boolean {
    return runInTransaction(() => {
      const success = dbOrderRepository.deleteArchivedOrder(orderNo);
      if (success) {
        dbAuditRepository.save({
          id: `log-ord-del-arch-${Date.now()}`,
          userId: user?.userId || "usr-admin",
          userName: user?.nama || "Admin API",
          userRole: user?.role || "admin",
          action: "DELETE",
          module: "Order History",
          details: `Menghapus rekap order sementara ${orderNo}`,
          metadata: { orderNo },
          createdAt: new Date().toISOString(),
        });
      }
      return success;
    });
  }

  public hardDeleteOrder(orderNo: string, user?: TokenPayload | null): boolean {
    return runInTransaction(() => {
      const success = dbOrderRepository.hardDeleteOrder(orderNo);
      if (success) {
        dbAuditRepository.save({
          id: `log-ord-hard-del-${Date.now()}`,
          userId: user?.userId || "usr-admin",
          userName: user?.nama || "Admin API",
          userRole: user?.role || "admin",
          action: "DELETE",
          module: "Data Penjualan",
          details: `Menghapus data order secara permanen (Hard Delete): ${orderNo}`,
          metadata: { orderNo },
          createdAt: new Date().toISOString(),
        });
      }
      return success;
    });
  }

  public cancelOrder(
    orderNo: string,
    reason: string,
    user?: TokenPayload | null,
    options?: CancelOrderOptions
  ): OperationalOrder {
    if (!reason || !reason.trim()) {
      throw new ApiError(400, "VALIDATION_ERROR", "Alasan pembatalan order wajib diisi.");
    }
    const actorEmployeeId = resolveCanonicalActorEmployeeId(user);
    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan") {
        // Idempotent safe return: order already cancelled, return cleanly without duplicating mutations
        return existing;
      }

      const nowStr = new Date().toISOString();
      const stageBeforeCancel = (existing.currentStageName !== "Dibatalkan" ? existing.currentStageName : (existing as any).stageBeforeCancel) || "Verifikasi";
      const updatedOrder: OperationalOrder = {
        ...existing,
        stageBeforeCancel,
        currentStageName: "Dibatalkan" as any,
        catatanOrder: `${existing.catatanOrder ? existing.catatanOrder + " | " : ""}Dibatalkan: ${reason.trim()} (oleh ${user?.nama || "Admin"})`,
      };
      (updatedOrder as any).isCancelled = true;
      (updatedOrder as any).status = "Dibatalkan";
      (updatedOrder as any).cancelledAt = nowStr;
      (updatedOrder as any).cancelledBy = user?.nama || "Admin";
      (updatedOrder as any).cancellationReason = reason.trim();

      dbOrderRepository.updateOrder(orderNo, updatedOrder);

      // Atomically record cancellation in order_status_history with canonical actor
      dbOrderRepository.recordStatusHistory(
        orderNo,
        existing.currentStep,
        0,
        "Dibatalkan",
        `Dibatalkan: ${reason.trim()}`,
        actorEmployeeId || null
      );

      // Also update matching invoice
      const inv = dbFinanceRepository.getInvoiceByOrderNo(orderNo);
      if (inv) {
        const paidAmount = Number(inv.dibayar ?? inv.terbayar ?? 0);
        const invoiceUpdates: any = {
          status: "CANCELLED" as any,
          billingStatus: "CANCELLED" as any,
          keterangan: `Order dibatalkan: ${reason.trim()}`,
          alasan_pending: reason.trim(),
        };

        // QC-01 Fix: If customer already paid deposit/full amount, route funds to Cashback Terpending (Refund Liability)
        if (paidAmount > 0 && !options?.skipRefundPending) {
          invoiceUpdates.overpayment = paidAmount;
          invoiceUpdates.refundStatus = "PENDING";
          invoiceUpdates.settlementCondition = "OVERPAID";
          invoiceUpdates.keterangan = `Order dibatalkan: ${reason.trim()} (Dana setoran Rp ${paidAmount.toLocaleString("id-ID")} dialihkan ke Refund/Cashback Terpending)`;
        }

        dbFinanceRepository.updateInvoice(inv.id, invoiceUpdates);
      }

      // Save audit log
      dbAuditRepository.save({
        id: `log-ord-cancel-${Date.now()}`,
        userId: actorEmployeeId || user?.userId || "usr-system",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "CANCEL_ORDER",
        module: "Data Penjualan",
        details: `Membatalkan order ${orderNo}. Alasan: ${reason.trim()}`,
        metadata: { orderNo, reason: reason.trim(), actorEmployeeId },
        createdAt: nowStr,
      });

      return updatedOrder;
    });
  }

  public clearArchivedOrders(user?: TokenPayload | null): number {
    const count = dbOrderRepository.clearArchivedOrders();
    if (count > 0) {
      dbAuditRepository.save({
        id: `log-ord-clear-all-${Date.now()}`,
        userId: user?.userId || "usr-admin",
        userName: user?.nama || "Admin API",
        userRole: user?.role || "admin",
        action: "DELETE",
        module: "Order History",
        details: `Membersihkan seluruh data Rekap Order (${count} berkas)`,
        metadata: { clearedCount: count },
        createdAt: new Date().toISOString(),
      });
    }
    return count;
  }

  /**
   * Phase 4B Batch 2B Step C: Single Write Path Delegation
   * Delegates all verification lifecycle operations to the unified financeService.verifyPayment engine.
   * Handles polymorphic legacy parameters for backward compatibility.
   */
  public verifyPayment(
    orderNo: string,
    verifierNameOrUser?: string | TokenPayload | null,
    userOrAmount?: TokenPayload | number | null,
    confirmedAmountOrNotes?: number | string,
    notesOrProof?: string | any,
    proofPayload?: any,
    paymentId?: string,
    idempotencyKey?: string
  ): OperationalOrder {
    let effectiveVerifier: string = "Admin";
    let effectiveUser: TokenPayload | null | undefined = undefined;
    let effectiveAmount: number | undefined = undefined;
    let effectiveNotes: string | undefined = undefined;
    let effectiveProof: any = undefined;

    if (verifierNameOrUser && typeof verifierNameOrUser === "object") {
      effectiveUser = verifierNameOrUser as TokenPayload;
      effectiveVerifier = effectiveUser.nama || "Admin";
      if (typeof userOrAmount === "number") {
        effectiveAmount = userOrAmount;
        effectiveNotes = typeof confirmedAmountOrNotes === "string" ? confirmedAmountOrNotes : undefined;
        effectiveProof = notesOrProof;
      } else {
        effectiveAmount = typeof confirmedAmountOrNotes === "number" ? confirmedAmountOrNotes : undefined;
        effectiveNotes = typeof notesOrProof === "string" ? notesOrProof : undefined;
        effectiveProof = proofPayload;
      }
    } else {
      if (typeof verifierNameOrUser === "string") {
        effectiveVerifier = verifierNameOrUser;
      }
      if (userOrAmount && typeof userOrAmount === "object") {
        effectiveUser = userOrAmount as TokenPayload;
        effectiveAmount = typeof confirmedAmountOrNotes === "number" ? confirmedAmountOrNotes : undefined;
        effectiveNotes = typeof notesOrProof === "string" ? notesOrProof : undefined;
        effectiveProof = proofPayload;
      } else if (typeof userOrAmount === "number") {
        effectiveAmount = userOrAmount;
        effectiveNotes = typeof confirmedAmountOrNotes === "string" ? confirmedAmountOrNotes : undefined;
        effectiveProof = notesOrProof;
      } else {
        effectiveAmount = typeof confirmedAmountOrNotes === "number" ? confirmedAmountOrNotes : undefined;
        effectiveNotes = typeof notesOrProof === "string" ? notesOrProof : undefined;
        effectiveProof = proofPayload;
      }
    }

    const result = financeService.verifyPayment({
      orderNo,
      verifierName: effectiveVerifier,
      user: effectiveUser,
      confirmedAmount: effectiveAmount,
      notes: effectiveNotes,
      proofPayload: effectiveProof,
      paymentId,
      idempotencyKey,
    });

    return result.order;
  }

  /**
   * Messenger Accepts Task (Tugas Baru -> Tugas Aktif & Terkunci)
   * Enforces race condition protection against double acceptance
   */
  private normalizeCanonicalTaskType(rawTaskType: string): "Jemput Dokumen" | "Proses Samsat" | "Jemput Hasil Samsat" | "Pengantaran Dokumen" {
    const clean = String(rawTaskType || "").trim().toLowerCase();
    if (clean === "jemput dokumen" || clean === "pickup") return "Jemput Dokumen";
    if (clean === "proses samsat" || clean === "samsat") return "Proses Samsat";
    if (clean === "jemput hasil samsat" || clean === "jemput hasil" || clean === "samsat_pickup") return "Jemput Hasil Samsat";
    if (clean === "pengantaran dokumen" || clean === "delivery") return "Pengantaran Dokumen";
    throw new ApiError(400, "INVALID_TASK_TYPE", `Jenis tugas '${rawTaskType}' tidak dikenali.`);
  }

  private getTaskAssignedCourierId(order: OperationalOrder, taskType: string): string | undefined {
    const acc = (order.taskAcceptance || {})[taskType] as any;
    const isReal = (id?: string, name?: string) => {
      if (!id) return false;
      const cid = String(id).trim();
      const clow = cid.toLowerCase();
      if (!cid || clow === "-" || clow === "emp-msg" || clow === "emp-samsat" || clow === "belum ditugaskan" || clow === "datang langsung (loket)") {
        return false;
      }
      if (name) {
        const nlow = String(name).trim().toLowerCase();
        if (nlow === "belum ditugaskan" || nlow === "-" || nlow === "datang langsung (loket)") {
          return false;
        }
      }
      return true;
    };

    const accId = acc?.courierId || acc?.assignedMessengerId;
    if (isReal(accId, acc?.courierName || acc?.assignedMessengerName)) {
      return String(accId).trim();
    }

    if (taskType === "Jemput Dokumen") {
      return isReal(order.assignedMessengerId, order.assignedMessengerName || order.messenger) ? String(order.assignedMessengerId).trim() : undefined;
    }
    if (taskType === "Proses Samsat") {
      return isReal(order.samsatMessengerId, order.samsatMessengerNama || order.samsatMessenger) ? String(order.samsatMessengerId).trim() : undefined;
    }
    if (taskType === "Jemput Hasil Samsat") {
      return isReal(order.samsatPickupMessengerId, order.samsatPickupMessengerNama || order.samsatPickupMessenger) ? String(order.samsatPickupMessengerId).trim() : undefined;
    }
    if (taskType === "Pengantaran Dokumen") {
      return isReal((order as any).deliveryMessengerId, order.messengerPengantar) ? String((order as any).deliveryMessengerId).trim() : undefined;
    }
    return undefined;
  }

  private assertTaskNotCompleted(order: OperationalOrder, taskType: string): void {
    if (taskType === "Jemput Dokumen" && (order.pickupCompleted || order.messengerTaskStatus === "Dokumen Sudah Tersedia" || order.messengerTaskStatus === "Selesai")) {
      throw new ApiError(400, "TASK_ALREADY_COMPLETED", `Tugas Penjemputan pada order '${order.orderNo}' sudah selesai.`);
    }
    if (taskType === "Proses Samsat" && order.samsatStatus === "Selesai") {
      throw new ApiError(400, "TASK_ALREADY_COMPLETED", `Tugas Proses Samsat pada order '${order.orderNo}' sudah selesai.`);
    }
    if (taskType === "Jemput Hasil Samsat" && order.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor") {
      throw new ApiError(400, "TASK_ALREADY_COMPLETED", `Tugas Jemput Hasil Samsat pada order '${order.orderNo}' sudah selesai.`);
    }
    if (taskType === "Pengantaran Dokumen" && (order.deliveryStatus === "Dokumen Diserahkan" || order.isReceived)) {
      throw new ApiError(400, "TASK_ALREADY_COMPLETED", `Tugas Pengantaran Dokumen pada order '${order.orderNo}' sudah selesai.`);
    }
  }

  public acceptMessengerTask(orderNo: string, taskType: string, user: TokenPayload): OperationalOrder {
    const canonicalTaskType = this.normalizeCanonicalTaskType(taskType);
    const courierName = user.nama || (user as any).userName || "Messenger Lapangan";
    const role = (user.role || "").toLowerCase();
    const courierId = role === "messenger" ? (user as any).employeeId : ((user as any).employeeId || user.userId);

    if (role === "messenger") {
      if (!courierId || courierId === "EMP-MSG" || courierId === "EMP-SAMSAT" || courierId === "Belum Ditugaskan" || courierId === "-") {
        throw new ApiError(403, "FORBIDDEN", "Identitas kurir tidak valid atau tidak memiliki employeeId kanonikal.");
      }
    } else if (!courierId) {
      throw new ApiError(403, "FORBIDDEN", "Identitas pengguna tidak valid.");
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }
      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if ((existing as any).isArchived) {
        throw new ApiError(400, "ORDER_ARCHIVED", `Order '${orderNo}' sudah diarsipkan.`);
      }

      const currentAcceptance = (existing.taskAcceptance || {})[canonicalTaskType];

      // 1. Idempotency Check: Same courier retrying acceptance before completion
      if (currentAcceptance?.isLocked && currentAcceptance.courierId && currentAcceptance.courierId === courierId && currentAcceptance.status === "ACCEPTED") {
        // Already accepted and locked by the same courier.
        // Return existing order without creating duplicate timeline events or duplicate audit logs.
        return existing;
      }

      this.assertTaskNotCompleted(existing, canonicalTaskType);

      // 2. Concurrency Conflict: Task is already locked by a different courier
      if (currentAcceptance?.isLocked && currentAcceptance.courierId && currentAcceptance.courierId !== courierId) {
        throw new ApiError(
          409,
          "TASK_ALREADY_ACCEPTED",
          `Tugas ${canonicalTaskType} pada order ${orderNo} sudah diterima dan dikunci oleh kurir lain (${currentAcceptance.courierName || "Petugas lain"}).`
        );
      }

      // 3. Ownership Check: Specifically assigned PENDING task cannot be stolen by another courier
      const assignedOwnerId = this.getTaskAssignedCourierId(existing, canonicalTaskType);
      if (role === "messenger" && assignedOwnerId && assignedOwnerId !== courierId) {
        throw new ApiError(
          403,
          "FORBIDDEN",
          `Tugas ${canonicalTaskType} pada order ${orderNo} sudah ditugaskan secara khusus kepada kurir lain.`
        );
      }

      const nowIso = new Date().toISOString();
      const prevHistory = Array.isArray((currentAcceptance as any)?.history) ? (currentAcceptance as any).history : [];

      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        [canonicalTaskType]: {
          status: "ACCEPTED" as const,
          acceptedAt: nowIso,
          courierId,
          courierName,
          isLocked: true,
          reassignedFrom: currentAcceptance?.reassignedFrom,
          reassignReason: currentAcceptance?.reassignReason,
          reassignedAt: currentAcceptance?.reassignedAt,
          history: [
            ...prevHistory,
            { action: "ACCEPTED", courierId, courierName, timestamp: nowIso },
          ],
        },
      };

      const taskUpdates: Partial<OperationalOrder> = {
        taskAcceptance: updatedAcceptance,
      };

      const timelineEvent: any = {
        id: `tl-acc-${Date.now()}`,
        timestamp: nowIso,
        title: `Tugas ${canonicalTaskType} Diterima`,
        note: `Tugas operasional diterima dan dikunci oleh kurir ${courierName}`,
        author: courierName,
        type: "STATUS_CHANGE",
      };
      const existingTimeline = existing.messengerTimeline || [];
      taskUpdates.messengerTimeline = [timelineEvent, ...existingTimeline];

      // Canonical check: Courier must have valid non-generic identity
      if (!courierId || courierId === "EMP-MSG" || courierId === "Belum Ditugaskan" || courierId === "-") {
        throw new ApiError(403, "FORBIDDEN", "Identitas kurir tidak valid atau tidak terverifikasi.");
      }

      // Align order-level courier assignment fields
      if (canonicalTaskType === "Jemput Dokumen") {
        if (existing.currentStep !== 2 && existing.currentStageName !== "Penjadwalan") {
          throw new ApiError(400, "INVALID_STAGE", `Tugas Jemput Dokumen hanya dapat diterima pada Step 2 (Penjadwalan).`);
        }
        taskUpdates.messenger = courierName;
        taskUpdates.assignedMessengerName = courierName;
        taskUpdates.assignedMessengerId = courierId;
        taskUpdates.isScheduled = true;
        if (!existing.tanggalJemput) taskUpdates.tanggalJemput = normalizeToWibCalendarDate(nowIso) || nowIso.split("T")[0];
      } else if (canonicalTaskType === "Proses Samsat") {
        if (existing.currentStep !== 4 && existing.currentStageName !== "Proses Samsat") {
          throw new ApiError(400, "INVALID_STAGE", `Tugas Proses Samsat hanya dapat diterima pada Step 4 (Proses Samsat).`);
        }
        taskUpdates.samsatMessenger = courierName;
        taskUpdates.samsatMessengerNama = courierName;
        taskUpdates.samsatMessengerId = courierId;
        taskUpdates.isSamsatScheduled = true;
        if (!existing.tanggalProsesSamsat) taskUpdates.tanggalProsesSamsat = normalizeToWibCalendarDate(nowIso) || nowIso.split("T")[0];
      } else if (canonicalTaskType === "Jemput Hasil Samsat") {
        // Validate order stage and Samsat status
        if (existing.currentStep !== 4 && existing.currentStageName !== "Proses Samsat") {
          throw new ApiError(400, "INVALID_STAGE", `Tugas Jemput Hasil Samsat hanya dapat diambil pada Step 4 (Proses Samsat).`);
        }
        if (existing.samsatStatus !== "Selesai") {
          throw new ApiError(400, "SAMSAT_NOT_COMPLETED", `Proses pengurusan Samsat belum berstatus Selesai.`);
        }

        // Cycle & Superseded check
        const currentCycle = (existing as any).samsatCycle || 1;
        const existingPickupAcc = (existing.taskAcceptance || {})["Jemput Hasil Samsat"];
        if (existingPickupAcc?.status === "SUPERSEDED") {
          throw new ApiError(400, "TASK_SUPERSEDED", "Tugas Jemput Hasil Samsat ini sudah tidak berlaku (superseded) karena proses Samsat di-rollback.");
        }
        if (existingPickupAcc?.cycle && existingPickupAcc.cycle !== currentCycle) {
          throw new ApiError(400, "TASK_SUPERSEDED", `Tugas Jemput Hasil Samsat berasal dari cycle lama (Cycle ${existingPickupAcc.cycle}), cycle aktif adalah Cycle ${currentCycle}.`);
        }

        taskUpdates.samsatPickupMessenger = courierName;
        taskUpdates.samsatPickupMessengerNama = courierName;
        taskUpdates.samsatPickupMessengerId = courierId;
        // Task Acceptance begins the lifecycle immediately
        taskUpdates.samsatPickupStatus = "Sedang Jemput Dokumen Samsat";
        taskUpdates.samsatPickupStartedAt = existing.samsatPickupStartedAt || nowIso;

        // Ensure updated acceptance has cycle info
        (updatedAcceptance["Jemput Hasil Samsat"] as any).cycle = currentCycle;
        (updatedAcceptance["Jemput Hasil Samsat"] as any).startedAt = nowIso;
      } else if (canonicalTaskType === "Pengantaran Dokumen") {
        if (existing.currentStep !== 7 && existing.currentStageName !== "Pengantaran") {
          throw new ApiError(400, "INVALID_STAGE", `Tugas Pengantaran Dokumen hanya dapat diterima pada Step 7 (Pengantaran).`);
        }
        taskUpdates.messengerPengantar = courierName;
        (taskUpdates as any).deliveryMessengerId = courierId;
        taskUpdates.isDeliveryScheduled = true;
        if (!existing.tanggalPengantaran) taskUpdates.tanggalPengantaran = normalizeToWibCalendarDate(nowIso) || nowIso.split("T")[0];
      }

      dbOrderRepository.updateOrder(orderNo, taskUpdates);
      const updated = this.getByOrderNo(orderNo);

      dbAuditRepository.save({
        id: `log-task-accept-${Date.now()}`,
        userId: courierId,
        userName: courierName,
        userRole: (user.role as any) || "messenger",
        action: "ACCEPT_TASK",
        module: "Messenger Task",
        details: `Kurir ${courierName} menerima dan mengunci tugas ${canonicalTaskType} pada order ${orderNo}`,
        metadata: { orderNo, taskType: canonicalTaskType, courierId, courierName, acceptedAt: nowIso },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Messenger Declines Task (Tolak Tugas -> Menunggu Penugasan Kembali)
   */
  public declineMessengerTask(orderNo: string, taskType: string, reason: string | undefined, user: TokenPayload): OperationalOrder {
    const canonicalTaskType = this.normalizeCanonicalTaskType(taskType);
    const courierName = user.nama || (user as any).userName || "Messenger Lapangan";
    const role = (user.role || "").toLowerCase();
    const courierId = (user as any).employeeId || user.userId;
    if (!courierId || courierId === "EMP-MSG" || courierId === "Belum Ditugaskan" || courierId === "-") {
      throw new ApiError(403, "FORBIDDEN", "Identitas kurir tidak valid atau tidak terverifikasi.");
    }

    // Zero free-text operational notes enforcement: Rejection reason must not be free-text for messengers
    if (role === "messenger" && reason && typeof reason === "string" && reason.trim().length > 0) {
      throw new ApiError(400, "MESSENGER_NOTES_NOT_ALLOWED", "Catatan/alasan operasional bebas (free-text reason) tidak diizinkan pada penolakan tugas.");
    }

    const canonicalReason = "Ditolak oleh kurir";

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }
      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if ((existing as any).isArchived) {
        throw new ApiError(400, "ORDER_ARCHIVED", `Order '${orderNo}' sudah diarsipkan.`);
      }

      this.assertTaskNotCompleted(existing, canonicalTaskType);

      // Ownership Enforcement: Only the assigned courier (or Admin/Administrator) can decline a task
      const assignedOwnerId = this.getTaskAssignedCourierId(existing, canonicalTaskType);
      if (role === "messenger") {
        if (!assignedOwnerId || assignedOwnerId !== courierId) {
          throw new ApiError(
            403,
            "FORBIDDEN",
            `Anda tidak berwenang menolak tugas ${canonicalTaskType} pada order ${orderNo} karena bukan kurir yang ditugaskan.`
          );
        }
      }

      const nowIso = new Date().toISOString();
      const currentAcceptance = (existing.taskAcceptance || {})[canonicalTaskType];
      const prevHistory = Array.isArray((currentAcceptance as any)?.history) ? (currentAcceptance as any).history : [];

      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        [canonicalTaskType]: {
          status: "DECLINED" as const,
          declinedAt: nowIso,
          declineReason: canonicalReason,
          courierId,
          courierName,
          isLocked: false,
          history: [
            ...prevHistory,
            { action: "DECLINED", courierId, courierName, reason: canonicalReason, timestamp: nowIso },
          ],
        },
      };

      const taskUpdates: Partial<OperationalOrder> = {
        taskAcceptance: updatedAcceptance,
      };

      const timelineEvent: any = {
        id: `tl-dec-${Date.now()}`,
        timestamp: nowIso,
        title: `Tugas ${canonicalTaskType} Ditolak`,
        note: `Tugas ${canonicalTaskType} ditolak oleh kurir ${courierName}.`,
        author: courierName,
        type: "STATUS_CHANGE",
      };
      const existingTimeline = existing.messengerTimeline || [];
      taskUpdates.messengerTimeline = [timelineEvent, ...existingTimeline];

      // Reset courier assignment so it returns to unassigned
      if (canonicalTaskType === "Jemput Dokumen") {
        taskUpdates.messenger = "Belum Ditugaskan";
        taskUpdates.assignedMessengerName = "Belum Ditugaskan";
        taskUpdates.assignedMessengerId = undefined;
        taskUpdates.messengerTaskStatus = "Belum Diambil";
      } else if (canonicalTaskType === "Proses Samsat") {
        taskUpdates.samsatMessenger = "Belum Ditugaskan";
        taskUpdates.samsatMessengerNama = "Belum Ditugaskan";
        taskUpdates.samsatMessengerId = undefined;
        taskUpdates.messengerTaskStatus = "Belum Diambil";
      } else if (canonicalTaskType === "Jemput Hasil Samsat") {
        taskUpdates.samsatPickupMessenger = undefined;
        taskUpdates.samsatPickupMessengerNama = undefined;
        taskUpdates.samsatPickupMessengerId = undefined;
        taskUpdates.samsatPickupStatus = "Belum Dijadwal";
      } else if (canonicalTaskType === "Pengantaran Dokumen") {
        taskUpdates.messengerPengantar = "Belum Ditugaskan";
        (taskUpdates as any).deliveryMessengerId = undefined;
        taskUpdates.deliveryStatus = undefined;
        taskUpdates.messengerTaskStatus = "Belum Diambil";
      }

      dbOrderRepository.updateOrder(orderNo, taskUpdates);
      const updated = this.getByOrderNo(orderNo);

      dbAuditRepository.save({
        id: `log-task-decline-${Date.now()}`,
        userId: courierId,
        userName: courierName,
        userRole: (user.role as any) || "messenger",
        action: "DECLINE_TASK",
        module: "Messenger Task",
        details: `Kurir ${courierName} menolak tugas ${canonicalTaskType} pada order ${orderNo}`,
        metadata: { orderNo, taskType: canonicalTaskType, courierId, courierName },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Admin Reassigns Task (Alihkan Tugas Resmi dengan Catatan & Audit Log)
   */
  public reassignMessengerTask(
    orderNo: string,
    taskType: string,
    newCourierName: string,
    newCourierId: string,
    reason: string,
    adminUser: TokenPayload
  ): OperationalOrder {
    const actorRole = (adminUser?.role || "").toLowerCase();
    if (actorRole !== "administrator" && actorRole !== "admin") {
      throw new ApiError(403, "FORBIDDEN", "Hanya Admin atau Administrator yang berwenang mengalihkan tugas.");
    }

    const canonicalTaskType = this.normalizeCanonicalTaskType(taskType);
    const nowIso = new Date().toISOString();
    const adminName = adminUser.nama || (adminUser as any).userName || "Admin Kantor";
    const cleanReason = (reason || "").trim();
    const cleanCourierId = String(newCourierId || "").trim();

    if (!cleanCourierId || ["-", "emp-msg", "emp-samsat", "belum ditugaskan"].includes(cleanCourierId.toLowerCase())) {
      throw new ApiError(400, "INVALID_COURIER", "ID kurir pengganti tidak valid.");
    }

    // Validate replacement courier against authoritative SQLite employees table
    const targetEmp = db
      .prepare("SELECT id, nama_lengkap, jabatan, status_karyawan FROM employees WHERE id = ?")
      .get(cleanCourierId) as { id: string; nama_lengkap: string; jabatan: string; status_karyawan: string } | undefined;

    if (!targetEmp) {
      throw new ApiError(400, "INVALID_COURIER", `Kurir pengganti '${cleanCourierId}' tidak ditemukan di data karyawan.`);
    }
    const normalizedEmpStatus = String(targetEmp.status_karyawan || "").trim().toLowerCase();
    if (!normalizedEmpStatus || ["nonaktif", "non-aktif", "tidak aktif", "resign", "berhenti", "inactive"].includes(normalizedEmpStatus)) {
      throw new ApiError(400, "INVALID_COURIER", `Kurir pengganti '${targetEmp.nama_lengkap}' tidak berstatus Aktif.`);
    }
    if (!String(targetEmp.jabatan || "").toLowerCase().includes("messenger")) {
      throw new ApiError(400, "INVALID_COURIER", `Karyawan '${targetEmp.nama_lengkap}' bukan Messenger.`);
    }

    const resolvedCourierName = (newCourierName && newCourierName.trim()) ? newCourierName.trim() : targetEmp.nama_lengkap;
    if (!resolvedCourierName) {
      throw new ApiError(400, "COURIER_REQUIRED", "Nama kurir pengganti wajib dipilih.");
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }
      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if ((existing as any).isArchived) {
        throw new ApiError(400, "ORDER_ARCHIVED", `Order '${orderNo}' sudah diarsipkan.`);
      }

      this.assertTaskNotCompleted(existing, canonicalTaskType);

      const currentAcceptance = (existing.taskAcceptance || {})[canonicalTaskType];
      if ((currentAcceptance as any)?.status === "SUPERSEDED") {
        throw new ApiError(400, "TASK_SUPERSEDED", `Tugas ${canonicalTaskType} pada order '${orderNo}' sudah tidak berlaku (superseded).`);
      }
      const oldCourierId = this.getTaskAssignedCourierId(existing, canonicalTaskType);
      const oldCourier =
        currentAcceptance?.courierName ||
        (canonicalTaskType === "Proses Samsat"
          ? existing.samsatMessengerNama || existing.samsatMessenger
          : canonicalTaskType === "Jemput Hasil Samsat"
            ? existing.samsatPickupMessengerNama || existing.samsatPickupMessenger
            : canonicalTaskType === "Pengantaran Dokumen"
              ? existing.messengerPengantar
              : existing.assignedMessengerName || existing.messenger) ||
        "Kurir Sebelumnya";

      const prevHistory = Array.isArray((currentAcceptance as any)?.history) ? (currentAcceptance as any).history : [];
      const historyEntry = {
        action: "REASSIGNED",
        fromCourierId: oldCourierId,
        fromCourierName: oldCourier,
        toCourierId: cleanCourierId,
        toCourierName: resolvedCourierName,
        previousStatus: currentAcceptance?.status || "UNASSIGNED",
        reason: cleanReason,
        actorId: adminUser.userId || "usr-admin",
        actorName: adminName,
        actorRole: adminUser.role,
        timestamp: nowIso,
      };

      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        [canonicalTaskType]: {
          status: "PENDING" as const,
          courierId: cleanCourierId,
          courierName: resolvedCourierName,
          isLocked: false,
          reassignedFrom: oldCourier,
          reassignReason: cleanReason,
          reassignedAt: nowIso,
          history: [...prevHistory, historyEntry],
        },
      };

      const taskUpdates: Partial<OperationalOrder> = {
        taskAcceptance: updatedAcceptance,
      };

      const timelineEvent: any = {
        id: `tl-reassign-${Date.now()}`,
        timestamp: nowIso,
        title: `Tugas ${canonicalTaskType} Dialihkan`,
        note: cleanReason
          ? `Tugas dialihkan dari ${oldCourier} ke ${resolvedCourierName} oleh ${adminName}. Alasan: ${cleanReason}`
          : `Tugas dialihkan dari ${oldCourier} ke ${resolvedCourierName} oleh ${adminName}.`,
        author: adminName,
        type: "ASSIGNMENT",
      };
      const existingTimeline = existing.messengerTimeline || [];
      taskUpdates.messengerTimeline = [timelineEvent, ...existingTimeline];

      if (canonicalTaskType === "Jemput Dokumen") {
        taskUpdates.messenger = resolvedCourierName;
        taskUpdates.assignedMessengerName = resolvedCourierName;
        taskUpdates.assignedMessengerId = cleanCourierId;
        taskUpdates.isScheduled = true;
        if (existing.messengerTaskStatus === "Sedang Dijemput" || existing.messengerTaskStatus === "Dalam Proses") {
          taskUpdates.messengerTaskStatus = "Terjadwal Jemput";
        }
      } else if (canonicalTaskType === "Proses Samsat") {
        taskUpdates.samsatMessenger = resolvedCourierName;
        taskUpdates.samsatMessengerNama = resolvedCourierName;
        taskUpdates.samsatMessengerId = cleanCourierId;
        taskUpdates.isSamsatScheduled = true;
      } else if (canonicalTaskType === "Jemput Hasil Samsat") {
        taskUpdates.samsatPickupMessenger = resolvedCourierName;
        taskUpdates.samsatPickupMessengerNama = resolvedCourierName;
        taskUpdates.samsatPickupMessengerId = cleanCourierId;
        if (existing.samsatPickupStatus === "Sedang Jemput Dokumen Samsat") {
          taskUpdates.samsatPickupStatus = "Terjadwal Jemput Samsat";
        }
      } else if (canonicalTaskType === "Pengantaran Dokumen") {
        taskUpdates.messengerPengantar = resolvedCourierName;
        (taskUpdates as any).deliveryMessengerId = cleanCourierId;
        taskUpdates.isDeliveryScheduled = true;
        if (existing.deliveryStatus === "Sedang Diantar") {
          taskUpdates.deliveryStatus = "Terjadwal Antar";
        }
        if (existing.messengerTaskStatus === "Dalam Proses") {
          taskUpdates.messengerTaskStatus = "Terjadwal Antar";
        }
      }

      dbOrderRepository.updateOrder(orderNo, taskUpdates);
      const updated = this.getByOrderNo(orderNo);

      dbAuditRepository.save({
        id: `log-task-reassign-${Date.now()}`,
        userId: adminUser.userId || "usr-admin",
        userName: adminName,
        userRole: (adminUser.role as any) || "admin",
        action: "REASSIGN_TASK",
        module: "Messenger Task",
        details: cleanReason
          ? `Admin ${adminName} mengalihkan tugas ${canonicalTaskType} order ${orderNo} dari ${oldCourier} ke ${resolvedCourierName}. Alasan: ${cleanReason}`
          : `Admin ${adminName} mengalihkan tugas ${canonicalTaskType} order ${orderNo} dari ${oldCourier} ke ${resolvedCourierName}.`,
        metadata: {
          orderNo,
          taskType: canonicalTaskType,
          oldCourier,
          oldCourierId,
          newCourier: resolvedCourierName,
          newCourierId: cleanCourierId,
          previousStatus: currentAcceptance?.status || "UNASSIGNED",
          reason: cleanReason,
          actorName: adminName,
          actorRole: adminUser.role,
          timestamp: nowIso,
        },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Messenger Starts Samsat Process (Scope 1)
   * Activates Samsat journey / process atomically with idempotency protection.
   */
  public startSamsatProcess(orderNo: string, user: TokenPayload): OperationalOrder {
    const courierName = user.nama || (user as any).userName || "Messenger Lapangan";
    const role = (user.role || "").toLowerCase();
    const courierId = role === "messenger" ? (user as any).employeeId : ((user as any).employeeId || user.userId);

    if (role === "messenger") {
      if (!courierId || courierId === "EMP-MSG" || courierId === "EMP-SAMSAT" || courierId === "Belum Ditugaskan" || courierId === "-") {
        throw new ApiError(403, "FORBIDDEN", "Identitas kurir tidak valid atau tidak memiliki employeeId kanonikal.");
      }
    } else if (!courierId) {
      throw new ApiError(403, "FORBIDDEN", "Identitas pengguna tidak valid.");
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      // Check Stage and Cancellation
      assertValidSamsatStageAndStatus(existing);

      // Verify Messenger Assignment Ownership & Task Acceptance
      assertMessengerOwnership(existing, user, "SAMSAT");
      assertMessengerTaskAcceptanceValid(existing, "Proses Samsat", user);

      // 3. Completed Cycle Guard: Prevent restarting a completed cycle without new cycle (DEFECT-P2-01)
      const currentCycle = (existing as any).samsatCycle || 1;
      if (existing.samsatStatus === "Selesai" && (existing as any).samsatCompletedCycle === currentCycle) {
        throw new ApiError(
          400,
          "SAMSAT_ALREADY_COMPLETED",
          `Proses Samsat siklus ${currentCycle} untuk order '${orderNo}' sudah selesai. Gunakan alur rollback jika perlu pembetulan loket.`
        );
      }

      const shouldSyncFromMaster =
        currentCycle <= 1 && !(existing as any).samsatCompletedCycle;
      const syncRes = shouldSyncFromMaster
        ? syncOrderActiveSamsatComponents(existing, {
            allowAddNewComponents: true,
            allowPruneUnstartedBeforeSamsat: !existing.samsatStartedAt,
          })
        : {
            changed: false,
            samsatProcesses: existing.samsatProcesses || [],
            messengerComponentProgress: existing.messengerComponentProgress,
          };

      // Idempotency: If process is already started in this cycle, ensure missing active components are still hydrated and return existing
      if (
        existing.samsatStatus === "Sedang Proses Samsat" ||
        existing.samsatStatus === "Menuju Samsat" ||
        existing.samsatStatus === "Di Lokasi Samsat"
      ) {
        if (syncRes.changed) {
          dbOrderRepository.updateOrder(orderNo, {
            samsatProcesses: syncRes.samsatProcesses,
            ...(syncRes.messengerComponentProgress
              ? { messengerComponentProgress: syncRes.messengerComponentProgress }
              : {}),
          });
          return this.getByOrderNo(orderNo)!;
        }
        return existing;
      }

      const nowIso = new Date().toISOString();
      const timelineEvent: any = {
        id: `tl-samsat-start-${Date.now()}`,
        timestamp: nowIso,
        title: "Mulai Proses Samsat",
        note: `Proses Samsat untuk ${existing.customer} (${existing.layanan}) dimulai oleh ${courierName}`,
        author: courierName,
        type: "STATUS_CHANGE",
      };

      const updates: Partial<OperationalOrder> = {
        samsatStatus: "Sedang Proses Samsat",
        samsatStartedAt: existing.samsatStartedAt || nowIso,
        samsatJourneyStartedAt: existing.samsatJourneyStartedAt || nowIso,
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
        ...(syncRes.changed ? { samsatProcesses: syncRes.samsatProcesses } : {}),
        ...(syncRes.changed && syncRes.messengerComponentProgress
          ? { messengerComponentProgress: syncRes.messengerComponentProgress }
          : {}),
      };

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo);

      dbAuditRepository.save({
        id: `log-samsat-start-${Date.now()}`,
        userId: courierId,
        userName: courierName,
        userRole: (user.role as any) || "messenger",
        action: "START_SAMSAT_PROCESS",
        module: "Proses Samsat",
        details: `Petugas ${courierName} memulai proses Samsat order ${orderNo}`,
        metadata: { orderNo },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Atomic Samsat Process Completion (Scope 2, Scope 4)
   * Enforces component completion validation, idempotent retry, cycle differentiation,
   * and atomic auto-spawn of Jemput Hasil Samsat task.
   */
  public completeSamsatProcess(
    orderNo: string,
    payload: { note?: string; takeover?: boolean } = {},
    user: TokenPayload
  ): OperationalOrder {
    const actorName = user.nama || (user as any).userName || "Petugas Samsat";
    const role = (user.role || "").toLowerCase();
    const actorId = role === "messenger" ? (user as any).employeeId : ((user as any).employeeId || user.userId);
    const isAdminActor = role === "admin" || role === "administrator";
    const isAdminTakeover = Boolean(payload?.takeover && isAdminActor);

    if (role === "messenger") {
      if (!actorId || actorId === "EMP-MSG" || actorId === "EMP-SAMSAT" || actorId === "Belum Ditugaskan" || actorId === "-") {
        throw new ApiError(403, "FORBIDDEN", "Identitas kurir tidak valid atau tidak memiliki employeeId kanonikal.");
      }
      if (payload.note && typeof payload.note === "string" && payload.note.trim().length > 0) {
        throw new ApiError(
          400,
          "MESSENGER_NOTES_NOT_ALLOWED",
          "Catatan operasional bebas (free-text notes) tidak diizinkan pada penyelesaian Samsat."
        );
      }
    } else if (!actorId) {
      throw new ApiError(403, "FORBIDDEN", "Identitas pengguna tidak valid.");
    }
    const note = (payload.note || "").trim();

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      // Check Stage and Cancellation
      assertValidSamsatStageAndStatus(existing);

      // Verify Messenger Assignment Ownership & Task Acceptance
      assertMessengerOwnership(existing, user, "SAMSAT");
      assertMessengerTaskAcceptanceValid(existing, "Proses Samsat", user);

      // Track Samsat Cycle
      const currentCycle = (existing as any).samsatCycle || 1;

      // 1. Idempotency Check: Already completed in this cycle
      if (existing.samsatStatus === "Selesai" && (existing as any).samsatCompletedCycle === currentCycle) {
        return existing;
      }

      const nowIso = new Date().toISOString();

      // Admin/SVP Takeover auto-completes remaining pending Samsat components
      let takeoverProcesses: any[] | undefined;
      let takeoverCompProgress: Record<string, any> | undefined;
      if (isAdminTakeover) {
        if (Array.isArray(existing.samsatProcesses)) {
          takeoverProcesses = existing.samsatProcesses.map((p: any) => ({ ...p, status: "Selesai" }));
        }
        if (existing.messengerComponentProgress && typeof existing.messengerComponentProgress === "object") {
          takeoverCompProgress = {};
          for (const [k, comp] of Object.entries(existing.messengerComponentProgress)) {
            takeoverCompProgress[k] = {
              ...comp,
              status: "COMPLETED",
              completedAt: (comp as any)?.completedAt || nowIso,
              updatedBy: actorName,
            };
          }
        }
      } else {
        // 2. Component Completion Validation
        const valResult = validateSamsatCompletion(existing);
        if (!valResult.allowed) {
          throw new ApiError(
            400,
            valResult.code || "SAMSAT_COMPONENTS_INCOMPLETE",
            valResult.error || "Seluruh komponen loket Samsat wajib selesai sebelum menyelesaikan proses Samsat."
          );
        }
      }

      // Check if auto-spawn already exists for the CURRENT cycle
      const currentPickupTask = (existing.taskAcceptance || {})["Jemput Hasil Samsat"];
      const isSpawnedForCurrentCycle = Boolean(
        currentPickupTask && (currentPickupTask as any).cycle === currentCycle
      );

      const timelineEventsToPrepend: any[] = [];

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
        note: isAdminTakeover
          ? `Pengurusan Samsat diambil alih & diselesaikan oleh ${actorName}.${note ? ` Catatan: ${note}` : ""}`
          : "Seluruh tahapan komponen pengurusan di loket Samsat telah selesai diproses.",
        author: actorName,
        type: "STATUS_CHANGE",
      });

      const existingProsesAcc = (existing.taskAcceptance || {})["Proses Samsat"] || {};
      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        ...(isAdminActor
          ? {
              ["Proses Samsat"]: {
                ...existingProsesAcc,
                status: "COMPLETED" as const,
                courierId: actorId,
                courierName: actorName,
                completedAt: nowIso,
                takenOverBy: actorName,
                isLocked: true,
              },
            }
          : {}),
        ["Jemput Hasil Samsat"]: {
          status: "PENDING" as const,
          isLocked: false,
          spawnedAt: nowIso,
          cycle: currentCycle,
        },
      };

      const updates: Partial<OperationalOrder> = {
        samsatStatus: "Selesai",
        samsatCompletedAt: nowIso,
        samsatCompletedCycle: currentCycle,
        samsatPickupStatus: existing.samsatPickupStatus && existing.samsatPickupStatus !== "Belum Dijadwal"
          ? existing.samsatPickupStatus
          : "Belum Dijadwal",
        taskAcceptance: updatedAcceptance,
        messengerTaskNotes: (role !== "messenger" && note) ? note : existing.messengerTaskNotes,
        messengerTimeline: [...timelineEventsToPrepend, ...(existing.messengerTimeline || [])],
      };

      if (isAdminActor) {
        updates.samsatMessenger = actorName;
        updates.samsatMessengerNama = actorName;
        updates.samsatMessengerId = actorId;
        if (takeoverProcesses) updates.samsatProcesses = takeoverProcesses;
        if (takeoverCompProgress) updates.messengerComponentProgress = takeoverCompProgress;
      }

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo);

      dbAuditRepository.save({
        id: `log-samsat-complete-${Date.now()}`,
        userId: actorId,
        userName: actorName,
        userRole: (user.role as any) || "messenger",
        action: "COMPLETE_SAMSAT",
        module: "Proses Samsat",
        details: `Pengurusan Samsat order ${orderNo} diselesaikan oleh ${actorName}`,
        metadata: { orderNo, cycle: currentCycle },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Messenger Starts Pickup Task (Scope A)
   * Activates pickup process atomically with idempotency protection.
   */
  public startPickupTask(orderNo: string, user: TokenPayload): OperationalOrder {
    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      // 1. Stage and Cancellation Guard
      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if (existing.currentStep !== 2 && existing.currentStageName !== "Penjadwalan") {
        throw new ApiError(400, "INVALID_STAGE", `Tugas penjemputan berkas hanya dapat dimulai pada Step 2 (Penjadwalan), tahapan saat ini adalah Step ${existing.currentStep} (${existing.currentStageName}).`);
      }

      // 2. Ownership & Role Guard
      const { messengerId, messengerName } = assertMessengerOwnership(existing, user, "PICKUP");

      // 3. Idempotency Check
      if (existing.messengerTaskStatus === "Sedang Dijemput" || existing.pickupCompleted) {
        return existing;
      }

      const nowIso = new Date().toISOString();
      const timelineEvent: any = {
        id: `tl-pickup-start-${Date.now()}`,
        timestamp: nowIso,
        title: "Mulai Penjemputan Dokumen",
        note: `Penjemputan berkas dari pelanggan ${existing.customer} (${existing.nomorHP || '-'}) dimulai oleh kurir ${messengerName}`,
        author: messengerName,
        type: "STATUS_CHANGE",
      };

      const updates: Partial<OperationalOrder> = {
        messengerTaskStatus: "Sedang Dijemput",
        startedAt: existing.startedAt || nowIso,
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
      };

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-pickup-start-${Date.now()}`,
        userId: messengerId,
        userName: messengerName,
        userRole: (user.role as any) || "messenger",
        action: "START_TASK",
        module: "Penjemputan Dokumen",
        details: `Kurir ${messengerName} memulai tugas penjemputan berkas order ${orderNo}`,
        metadata: { orderNo, taskType: "Jemput Dokumen" },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Completes Pickup Task (Scope B)
   */
  public completePickupTask(
    orderNo: string,
    payload: { checklist?: Record<string, boolean>; photoUrl?: string; notes?: string; note?: string },
    user: TokenPayload
  ): OperationalOrder {
    const role = (user.role || "").toLowerCase();
    if (role === "messenger") {
      const pNote = (payload.notes || payload.note || "").trim();
      if (pNote.length > 0) {
        throw new ApiError(
          400,
          "MESSENGER_NOTES_NOT_ALLOWED",
          "Catatan operasional bebas (free-text notes) tidak diizinkan pada penyelesaian penjemputan berkas."
        );
      }
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if (existing.currentStep !== 2 && existing.currentStageName !== "Penjadwalan") {
        throw new ApiError(400, "INVALID_STAGE", `Tugas penjemputan berkas hanya dapat diselesaikan pada Step 2 (Penjadwalan).`);
      }

      const { messengerId, messengerName } = assertMessengerOwnership(existing, user, "PICKUP");

      // Idempotency: If already completed, return existing
      if (existing.pickupCompleted && existing.messengerTaskStatus === "Dokumen Sudah Tersedia") {
        return existing;
      }

      const nowIso = new Date().toISOString();
      const finalChecklist = { ...(existing.pickupChecklist || {}), ...(payload.checklist || {}) };
      const isAdminActor = role === "admin" || role === "administrator";
      const cleanAdminNotes = role !== "messenger" ? ((payload.notes || payload.note || "").trim() || undefined) : undefined;

      const timelineEvent: any = {
        id: `tl-pickup-done-${Date.now()}`,
        timestamp: nowIso,
        title: isAdminActor ? "Penjemputan Berkas Selesai (Ambil Alih)" : "Penjemputan Berkas Selesai",
        note: isAdminActor
          ? `Berkas fisik dari pelanggan ${existing.customer} diambil alih & diselesaikan oleh ${messengerName}.${cleanAdminNotes ? ` Catatan: ${cleanAdminNotes}` : ""}`
          : `Berkas fisik dari pelanggan ${existing.customer} telah dijemput dan dibawa oleh kurir ${messengerName}`,
        author: messengerName,
        type: "STATUS_CHANGE",
      };

      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        ["Jemput Dokumen"]: {
          status: "COMPLETED" as const,
          completedAt: nowIso,
          courierId: messengerId,
          courierName: messengerName,
          takenOverBy: isAdminActor ? messengerName : undefined,
          isLocked: true,
        },
      };

      const updates: Partial<OperationalOrder> = {
        pickupCompleted: true,
        pickupCompletedAt: existing.pickupCompletedAt || nowIso,
        messengerTaskStatus: "Dokumen Sudah Tersedia",
        pickupChecklist: finalChecklist,
        pickupProof: (payload.photoUrl || cleanAdminNotes)
          ? (typeof existing.pickupProof === "object" && existing.pickupProof !== null
              ? {
                  ...existing.pickupProof,
                  ...(payload.photoUrl ? { photoProofUrl: payload.photoUrl } : {}),
                  ...(cleanAdminNotes ? { notes: cleanAdminNotes } : {}),
                  completedAt: nowIso,
                }
              : {
                  ...(payload.photoUrl ? { photoProofUrl: payload.photoUrl } : {}),
                  ...(cleanAdminNotes ? { notes: cleanAdminNotes } : {}),
                  completedAt: nowIso,
                })
          : existing.pickupProof,
        taskAcceptance: updatedAcceptance,
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
      };

      if (isAdminActor) {
        updates.messenger = messengerName;
        updates.assignedMessengerName = messengerName;
        updates.assignedMessengerId = messengerId;
        if (cleanAdminNotes) {
          updates.messengerTaskNotes = cleanAdminNotes;
        }
      }

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-pickup-done-${Date.now()}`,
        userId: messengerId,
        userName: messengerName,
        userRole: (user.role as any) || "messenger",
        action: "COMPLETE_TASK",
        module: "Penjemputan Dokumen",
        details: `Kurir ${messengerName} menyelesaikan tugas penjemputan berkas order ${orderNo}`,
        metadata: { orderNo, taskType: "Jemput Dokumen" },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Releases Pickup Task back to Team Pool (Scope C Handover)
   */
  public releasePickupTask(
    orderNo: string,
    user: TokenPayload,
    notes?: string
  ): OperationalOrder {
    const role = (user.role || "").toLowerCase();
    const cleanNotes = (notes || "").trim();
    if (role === "messenger" && cleanNotes.length > 0) {
      throw new ApiError(
        400,
        "MESSENGER_NOTES_NOT_ALLOWED",
        "Catatan operasional bebas (free-text notes) tidak diizinkan pada penyerahan tugas."
      );
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }

      const { messengerId, messengerName } = assertMessengerOwnership(existing, user, "PICKUP");

      const nowIso = new Date().toISOString();

      const timelineEvent: any = {
        id: `tl-pickup-release-${Date.now()}`,
        timestamp: nowIso,
        title: "Tugas Penjemputan Diserahkan ke Tim",
        note: `Tugas penjemputan dikembalikan ke pool antrean oleh kurir ${messengerName}.`,
        author: messengerName,
        type: "ASSIGNMENT",
      };

      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        ["Jemput Dokumen"]: {
          status: "PENDING" as const,
          isLocked: false,
          releasedAt: nowIso,
          releasedBy: messengerName,
        },
      };

      const updates: Partial<OperationalOrder> = {
        messenger: "Belum Ditugaskan",
        assignedMessengerName: "Belum Ditugaskan",
        assignedMessengerId: undefined,
        messengerTaskStatus: "Belum Diambil",
        taskAcceptance: updatedAcceptance,
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
      };

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-pickup-release-${Date.now()}`,
        userId: messengerId,
        userName: messengerName,
        userRole: (user.role as any) || "messenger",
        action: "RELEASE_TASK",
        module: "Penjemputan Dokumen",
        details: `Tugas penjemputan berkas order ${orderNo} diserahkan ke tim oleh ${messengerName}`,
        metadata: { orderNo, taskType: "Jemput Dokumen" },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Messenger Starts Delivery Task (Scope A)
   */
  public startDeliveryTask(orderNo: string, user: TokenPayload): OperationalOrder {
    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if (existing.currentStep !== 7 && existing.currentStageName !== "Pengantaran") {
        throw new ApiError(400, "INVALID_STAGE", `Tugas pengantaran berkas hanya dapat dimulai pada Step 7 (Pengantaran), tahapan saat ini adalah Step ${existing.currentStep} (${existing.currentStageName}).`);
      }

      const { messengerId, messengerName } = assertMessengerOwnership(existing, user, "DELIVERY");

      // Idempotency
      if (existing.deliveryStatus === "Sedang Diantar" || existing.deliveryStatus === "Dokumen Diserahkan") {
        return existing;
      }

      const nowIso = new Date().toISOString();
      const timelineEvent: any = {
        id: `tl-delivery-start-${Date.now()}`,
        timestamp: nowIso,
        title: "Mulai Pengantaran Dokumen",
        note: `Pengantaran berkas hasil kepada pelanggan ${existing.customer} (${existing.alamatPengantaran || '-'}) dimulai oleh kurir ${messengerName}`,
        author: messengerName,
        type: "STATUS_CHANGE",
      };

      const updates: Partial<OperationalOrder> = {
        deliveryStatus: "Sedang Diantar",
        deliveryStartedAt: existing.deliveryStartedAt || nowIso,
        messengerTaskStatus: "Dalam Proses",
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
      };

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-delivery-start-${Date.now()}`,
        userId: messengerId,
        userName: messengerName,
        userRole: (user.role as any) || "messenger",
        action: "START_TASK",
        module: "Pengantaran Dokumen",
        details: `Kurir ${messengerName} memulai tugas pengantaran berkas order ${orderNo}`,
        metadata: { orderNo, taskType: "Pengantaran Dokumen" },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Completes Delivery Task (Scope B)
   */
  public completeDeliveryTask(
    orderNo: string,
    payload: { receiverName?: string; recipientName?: string; relationship?: string; photoUrl?: string; notes?: string; note?: string } = {},
    user: TokenPayload
  ): OperationalOrder {
    const role = (user.role || "").toLowerCase();
    if (role === "messenger") {
      const pNote = (payload.notes || payload.note || "").trim();
      if (pNote.length > 0) {
        throw new ApiError(
          400,
          "MESSENGER_NOTES_NOT_ALLOWED",
          "Catatan operasional bebas (free-text notes) tidak diizinkan pada penyelesaian pengantaran berkas."
        );
      }
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if (existing.currentStep !== 7 && existing.currentStageName !== "Pengantaran") {
        throw new ApiError(400, "INVALID_STAGE", `Tugas pengantaran berkas hanya dapat diselesaikan pada Step 7 (Pengantaran).`);
      }

      const { messengerId, messengerName } = assertMessengerOwnership(existing, user, "DELIVERY");

      const explicitReceiver = (payload?.receiverName || (payload as any)?.recipientName || "").trim();
      const cleanReceiver = explicitReceiver || existing.receiverName || existing.customer || "Pelanggan";

      // Idempotency: If already completed, return existing
      if (existing.deliveryStatus === "Dokumen Diserahkan" && existing.isReceived) {
        return existing;
      }

      const nowIso = new Date().toISOString();
      const currentDeliveryAcc = (existing.taskAcceptance || {})["Pengantaran Dokumen"] as any;
      const prevDeliveryHistory = Array.isArray(currentDeliveryAcc?.history) ? currentDeliveryAcc.history : [];
      const isAdminActor = role === "admin" || role === "administrator";
      const cleanAdminNotes = role !== "messenger" ? ((payload.notes || payload.note || "").trim() || undefined) : undefined;

      const timelineEvent: any = {
        id: `tl-delivery-done-${Date.now()}`,
        timestamp: nowIso,
        title: isAdminActor ? "Pengantaran Berkas Selesai (Ambil Alih)" : "Pengantaran Berkas Selesai",
        note: isAdminActor
          ? `Berkas diserahkan kepada ${cleanReceiver} melalui pengambilalihan oleh ${messengerName}.${cleanAdminNotes ? ` Catatan: ${cleanAdminNotes}` : ""}`
          : `Berkas telah diserahkan dan diterima oleh ${cleanReceiver}. Pengantaran selesai oleh kurir ${messengerName}`,
        author: messengerName,
        type: "STATUS_CHANGE",
      };

      const resolvedPhoto = payload.photoUrl || existing.deliveryProof;
      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        ["Pengantaran Dokumen"]: {
          status: "COMPLETED" as const,
          completedAt: nowIso,
          courierId: messengerId,
          courierName: messengerName,
          takenOverBy: isAdminActor ? messengerName : undefined,
          isLocked: true,
          history: [
            ...prevDeliveryHistory,
            { action: "COMPLETED", courierId: messengerId, courierName: messengerName, receiverName: cleanReceiver, timestamp: nowIso },
          ],
        },
      };

      const hasExplicitHandoverMeta = Boolean(
        explicitReceiver || payload?.photoUrl || cleanAdminNotes || existing.deliveryHandover
      );
      const updates: Partial<OperationalOrder> = {
        deliveryStatus: "Dokumen Diserahkan",
        messengerTaskStatus: "Selesai",
        deliveryCompletedAt: existing.deliveryCompletedAt || nowIso,
        receiverName: cleanReceiver,
        tanggalDiterima: existing.tanggalDiterima || normalizeToWibCalendarDate(nowIso) || nowIso.split("T")[0],
        isReceived: true,
        ...(resolvedPhoto ? { deliveryProof: resolvedPhoto } : {}),
        ...(hasExplicitHandoverMeta
          ? {
              deliveryHandover: {
                ...(existing.deliveryHandover || {}),
                recipientName: cleanReceiver,
                relationship: existing.deliveryHandover?.relationship || (payload as any)?.relationship || "Pemilik Langsung",
                ...(resolvedPhoto ? { photoProofUrl: resolvedPhoto } : {}),
                ...(cleanAdminNotes ? { notes: cleanAdminNotes } : {}),
                completedAt: existing.deliveryCompletedAt || nowIso,
              },
            }
          : {}),
        taskAcceptance: updatedAcceptance,
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
      };

      if (isAdminActor) {
        updates.messengerPengantar = messengerName;
        (updates as any).deliveryMessengerId = messengerId;
        if (cleanAdminNotes) {
          updates.messengerTaskNotes = cleanAdminNotes;
        }
      }

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-delivery-done-${Date.now()}`,
        userId: messengerId,
        userName: messengerName,
        userRole: (user.role as any) || "messenger",
        action: "COMPLETE_TASK",
        module: "Pengantaran Dokumen",
        details: `Kurir ${messengerName} menyelesaikan pengantaran berkas order ${orderNo} kepada ${cleanReceiver}`,
        metadata: { orderNo, taskType: "Pengantaran Dokumen", receiverName: cleanReceiver },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Releases Delivery Task back to Team Pool (Scope C Handover)
   */
  public releaseDeliveryTask(
    orderNo: string,
    user: TokenPayload,
    notes?: string
  ): OperationalOrder {
    const role = (user.role || "").toLowerCase();
    const cleanNotes = (notes || "").trim();
    if (role === "messenger" && cleanNotes.length > 0) {
      throw new ApiError(
        400,
        "MESSENGER_NOTES_NOT_ALLOWED",
        "Catatan operasional bebas (free-text notes) tidak diizinkan pada penyerahan tugas."
      );
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }

      const { messengerId, messengerName } = assertMessengerOwnership(existing, user, "DELIVERY");

      const nowIso = new Date().toISOString();

      const timelineEvent: any = {
        id: `tl-delivery-release-${Date.now()}`,
        timestamp: nowIso,
        title: "Tugas Pengantaran Diserahkan ke Tim",
        note: `Tugas pengantaran dikembalikan ke pool antrean oleh kurir ${messengerName}.`,
        author: messengerName,
        type: "ASSIGNMENT",
      };

      const currentDelivAcc = (existing.taskAcceptance || {})["Pengantaran Dokumen"] as any;
      const prevDelivReleaseHistory = Array.isArray(currentDelivAcc?.history) ? currentDelivAcc.history : [];
      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        ["Pengantaran Dokumen"]: {
          status: "PENDING" as const,
          isLocked: false,
          releasedAt: nowIso,
          releasedBy: messengerName,
          history: [
            ...prevDelivReleaseHistory,
            { action: "RELEASED", courierId: messengerId, courierName: messengerName, timestamp: nowIso },
          ],
        },
      };

      const updates: Partial<OperationalOrder> = {
        messengerPengantar: undefined,
        deliveryMessengerId: undefined,
        deliveryStatus: undefined,
        messengerTaskStatus: "Belum Diambil",
        taskAcceptance: updatedAcceptance,
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
      };

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-delivery-release-${Date.now()}`,
        userId: messengerId,
        userName: messengerName,
        userRole: (user.role as any) || "messenger",
        action: "RELEASE_TASK",
        module: "Pengantaran Dokumen",
        details: `Tugas pengantaran berkas order ${orderNo} diserahkan ke tim oleh ${messengerName}`,
        metadata: { orderNo, taskType: "Pengantaran Dokumen", releasedById: messengerId, releasedByName: messengerName },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Releases Samsat Task back to Team Pool (Scope C Handover)
   */
  public releaseSamsatTask(
    orderNo: string,
    user: TokenPayload,
    notes?: string
  ): OperationalOrder {
    const role = (user.role || "").toLowerCase();
    const cleanNotes = (notes || "").trim();
    if (role === "messenger" && cleanNotes.length > 0) {
      throw new ApiError(
        400,
        "MESSENGER_NOTES_NOT_ALLOWED",
        "Catatan operasional bebas (free-text notes) tidak diizinkan pada penyerahan tugas."
      );
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }
      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if ((existing as any).isArchived) {
        throw new ApiError(400, "ORDER_ARCHIVED", `Order '${orderNo}' sudah diarsipkan.`);
      }
      if (existing.samsatStatus === "Selesai") {
        throw new ApiError(400, "TASK_ALREADY_COMPLETED", `Proses Samsat untuk order '${orderNo}' sudah selesai dan tidak dapat diserahkan.`);
      }

      const { messengerId, messengerName } = assertMessengerOwnership(existing, user, "SAMSAT");
      const nowIso = new Date().toISOString();

      const timelineEvent: any = {
        id: `tl-samsat-release-${Date.now()}`,
        timestamp: nowIso,
        title: "Tugas Samsat Diserahkan ke Tim",
        note: `Tugas pengurusan Samsat dikembalikan ke pool antrean oleh kurir ${messengerName}. Progres komponen tetap tersimpan.`,
        author: messengerName,
        type: "ASSIGNMENT",
      };

      const currentSamsatAcc = (existing.taskAcceptance || {})["Proses Samsat"] as any;
      const prevSamsatHistory = Array.isArray(currentSamsatAcc?.history) ? currentSamsatAcc.history : [];
      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        ["Proses Samsat"]: {
          status: "PENDING" as const,
          isLocked: false,
          releasedAt: nowIso,
          releasedBy: messengerName,
          history: [
            ...prevSamsatHistory,
            { action: "RELEASED", courierId: messengerId, courierName: messengerName, timestamp: nowIso },
          ],
        },
      };

      const updates: Partial<OperationalOrder> = {
        samsatMessenger: "Belum Ditugaskan",
        samsatMessengerNama: "Belum Ditugaskan",
        samsatMessengerId: undefined,
        samsatStatus: existing.samsatStatus === "Sedang Proses Samsat" || existing.samsatStatus === "Menuju Samsat" || existing.samsatStatus === "Di Lokasi Samsat"
          ? "Terjadwal Samsat"
          : existing.samsatStatus,
        messengerTaskStatus: "Belum Diambil",
        taskAcceptance: updatedAcceptance,
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
      };

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-samsat-release-${Date.now()}`,
        userId: messengerId,
        userName: messengerName,
        userRole: (user.role as any) || "messenger",
        action: "RELEASE_TASK",
        module: "Proses Samsat",
        details: `Tugas Proses Samsat order ${orderNo} diserahkan ke tim oleh ${messengerName}`,
        metadata: { orderNo, taskType: "Proses Samsat", releasedById: messengerId, releasedByName: messengerName },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * PHASE 4: Report Kendala on Jemput Hasil Samsat
   * - Authorized for assigned Messenger or Admin
   * - Sets structured status to "Terkendala"
   * - Strictly NO free-text order.catatanKendala pollution
   * - Idempotent
   */
  public reportSamsatPickupKendala(
    orderNo: string,
    user: TokenPayload,
    payload?: { note?: string; notes?: string; catatanKendala?: string }
  ): OperationalOrder {
    const role = (user.role || "").toLowerCase();
    if (role === "messenger" && payload) {
      const pNote = (payload.notes || payload.note || payload.catatanKendala || "").trim();
      if (pNote.length > 0) {
        throw new ApiError(
          400,
          "MESSENGER_NOTES_NOT_ALLOWED",
          "Catatan operasional bebas (free-text notes) tidak diizinkan pada pelaporan kendala jemput hasil."
        );
      }
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if (existing.currentStep !== 4 && existing.currentStageName !== "Proses Samsat") {
        throw new ApiError(400, "INVALID_STAGE", `Kendala penjemputan hasil Samsat hanya dapat dilaporkan pada Step 4 (Proses Samsat).`);
      }
      if (existing.samsatStatus !== "Selesai") {
        throw new ApiError(400, "SAMSAT_NOT_COMPLETED", `Proses pengurusan Samsat belum selesai.`);
      }

      const currentCycle = (existing as any).samsatCycle || 1;
      const pickupTaskAcc = (existing.taskAcceptance || {})["Jemput Hasil Samsat"];
      if (pickupTaskAcc?.status === "SUPERSEDED") {
        throw new ApiError(400, "TASK_SUPERSEDED", "Tugas Jemput Hasil Samsat ini sudah tidak berlaku (superseded) karena proses Samsat di-rollback.");
      }
      if (pickupTaskAcc?.cycle && pickupTaskAcc.cycle !== currentCycle) {
        throw new ApiError(400, "TASK_SUPERSEDED", `Tugas Jemput Hasil Samsat berasal dari cycle lama (Cycle ${pickupTaskAcc.cycle}), cycle aktif adalah Cycle ${currentCycle}.`);
      }

      if (existing.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor") {
        throw new ApiError(400, "INVALID_STATE", "Tugas penjemputan hasil Samsat sudah selesai diserahkan ke kantor.");
      }

      const { messengerId, messengerName } = assertMessengerOwnership(existing, user, "SAMSAT_PICKUP");

      // Idempotency: If already Terkendala, return existing without duplicate log
      if (existing.samsatPickupStatus === "Terkendala") {
        return existing;
      }

      const nowIso = new Date().toISOString();
      const timelineEvent: any = {
        id: `tl-kendala-pickup-${Date.now()}`,
        timestamp: nowIso,
        title: "Kendala Jemput Hasil Samsat",
        note: "Kurir melaporkan kendala pada penjemputan berkas hasil Samsat. Menunggu instruksi atau recovery dari Admin/Supervisor.",
        author: messengerName,
        type: "STATUS_CHANGE",
      };

      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        ["Jemput Hasil Samsat"]: {
          ...pickupTaskAcc,
          hasKendala: true,
          kendalaAt: nowIso,
          cycle: currentCycle,
        },
      };

      const updates: Partial<OperationalOrder> = {
        samsatPickupStatus: "Terkendala",
        taskAcceptance: updatedAcceptance,
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
      };

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-samsat-pickup-kendala-${Date.now()}`,
        userId: messengerId,
        userName: messengerName,
        userRole: (user.role as any) || "messenger",
        action: "SAMSAT_PICKUP_KENDALA",
        module: "Jemput Hasil Samsat",
        details: `Petugas ${messengerName} melaporkan kendala pada penjemputan berkas hasil Samsat order ${orderNo}`,
        metadata: { orderNo, cycle: currentCycle },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * PHASE 4: Recover Kendala on Jemput Hasil Samsat
   * - STRICTLY authorized for Admin / SVP role
   * - Messenger calling this receives HTTP 403 FORBIDDEN
   * - Restores samsatPickupStatus to "Sedang Jemput Dokumen Samsat"
   * - Preserves messenger assignment
   */
  public recoverSamsatPickupKendala(orderNo: string, user: TokenPayload): OperationalOrder {
    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      const role = (user.role || "").toLowerCase();
      const isAdmin = role === "administrator" || role === "admin";
      if (!isAdmin) {
        throw new ApiError(403, "FORBIDDEN", "Hanya Admin atau Supervisor yang berwenang memulihkan status Kendala Jemput Hasil.");
      }

      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if (existing.currentStep !== 4 && existing.currentStageName !== "Proses Samsat") {
        throw new ApiError(400, "INVALID_STAGE", `Pemulihan kendala penjemputan hasil Samsat hanya dapat dilakukan pada Step 4 (Proses Samsat).`);
      }

      const adminName = user.nama || (user as any).userName || "Admin Operasional";
      const adminId = (user as any).employeeId || user.userId || "EMP-ADMIN";

      // Idempotency: If already back to Sedang Jemput, return existing
      if (existing.samsatPickupStatus === "Sedang Jemput Dokumen Samsat") {
        return existing;
      }
      if (existing.samsatPickupStatus !== "Terkendala") {
        throw new ApiError(400, "INVALID_STATE", `Order '${orderNo}' tidak dalam status Terkendala (status saat ini: '${existing.samsatPickupStatus || "Normal"}').`);
      }

      const nowIso = new Date().toISOString();
      const pickupTaskAcc = (existing.taskAcceptance || {})["Jemput Hasil Samsat"];

      const timelineEvent: any = {
        id: `tl-recover-pickup-${Date.now()}`,
        timestamp: nowIso,
        title: "Kendala Jemput Hasil Dipulihkan",
        note: "Status kendala penjemputan berkas hasil Samsat telah diselesaikan dan dipulihkan oleh Admin/Supervisor. Penjemputan dilanjutkan.",
        author: adminName,
        type: "STATUS_CHANGE",
      };

      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        ["Jemput Hasil Samsat"]: {
          ...pickupTaskAcc,
          hasKendala: false,
          recoveredAt: nowIso,
          recoveredBy: adminName,
        },
      };

      const updates: Partial<OperationalOrder> = {
        samsatPickupStatus: "Sedang Jemput Dokumen Samsat",
        taskAcceptance: updatedAcceptance,
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
      };

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-samsat-pickup-recover-${Date.now()}`,
        userId: adminId,
        userName: adminName,
        userRole: (user.role as any) || "admin",
        action: "SAMSAT_PICKUP_RECOVERED",
        module: "Jemput Hasil Samsat",
        details: `Admin ${adminName} memulihkan kendala penjemputan berkas hasil Samsat order ${orderNo}`,
        metadata: { orderNo },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * PHASE 4: Complete Jemput Hasil Samsat (Dokumen Diserahkan ke Kantor)
   * - Handover berkas dari Samsat ke Kantor
   * - Validates cycle isolation and blocks if Terkendala
   * - Does NOT automatically advance to Step 5 (Verifikasi Biaya remains under Admin control)
   * - Idempotent
   */
  public completeSamsatPickupTask(
    orderNo: string,
    user: TokenPayload,
    payload?: { note?: string; notes?: string; photoUrl?: string }
  ): OperationalOrder {
    const role = (user.role || "").toLowerCase();
    const isAdminActor = role === "admin" || role === "administrator";
    if (role === "messenger" && payload) {
      const pNote = (payload.notes || payload.note || "").trim();
      if (pNote.length > 0) {
        throw new ApiError(
          400,
          "MESSENGER_NOTES_NOT_ALLOWED",
          "Catatan operasional bebas (free-text notes) tidak diizinkan pada penyerahan hasil Samsat."
        );
      }
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if (existing.currentStep !== 4 && existing.currentStageName !== "Proses Samsat") {
        throw new ApiError(400, "INVALID_STAGE", `Penyerahan hasil Samsat hanya dapat dilakukan pada Step 4 (Proses Samsat).`);
      }
      if (existing.samsatStatus !== "Selesai") {
        throw new ApiError(400, "SAMSAT_NOT_COMPLETED", `Proses pengurusan Samsat belum selesai.`);
      }

      const currentCycle = (existing as any).samsatCycle || 1;
      const pickupTaskAcc = (existing.taskAcceptance || {})["Jemput Hasil Samsat"];
      if (pickupTaskAcc?.status === "SUPERSEDED") {
        throw new ApiError(400, "TASK_SUPERSEDED", "Tugas Jemput Hasil Samsat ini sudah tidak berlaku (superseded) karena proses Samsat di-rollback.");
      }
      if (pickupTaskAcc?.cycle && pickupTaskAcc.cycle !== currentCycle) {
        throw new ApiError(400, "TASK_SUPERSEDED", `Tugas Jemput Hasil Samsat berasal dari cycle lama (Cycle ${pickupTaskAcc.cycle}), cycle aktif adalah Cycle ${currentCycle}.`);
      }

      if (existing.samsatPickupStatus === "Terkendala" && !isAdminActor) {
        throw new ApiError(400, "TASK_TERKENDALA", "Tugas masih dalam kondisi Terkendala. Harap selesaikan kendala melalui Admin sebelum menyerahkan dokumen.");
      }

      const { messengerId, messengerName } = assertMessengerOwnership(existing, user, "SAMSAT_PICKUP");

      // Idempotency: If already completed, return existing
      if (existing.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor") {
        return existing;
      }

      const nowIso = new Date().toISOString();
      const cleanAdminNotes = role !== "messenger" ? ((payload?.notes || payload?.note || "").trim() || undefined) : undefined;
      const cleanPhotoUrl = payload?.photoUrl || undefined;

      const timelineEvent: any = {
        id: `tl-pickup-done-office-${Date.now()}`,
        timestamp: nowIso,
        title: isAdminActor ? "Hasil Samsat Diterima di Kantor (Ambil Alih)" : "Dokumen Hasil Samsat Diterima di Kantor",
        note: isAdminActor
          ? `Berkas hasil proses Samsat diambil alih & diterima di kantor oleh ${messengerName}.${cleanAdminNotes ? ` Catatan: ${cleanAdminNotes}` : ""}`
          : `Berkas hasil proses Samsat telah diserahkan oleh kurir ${messengerName} dan diterima di kantor.`,
        author: messengerName,
        type: "STATUS_CHANGE",
      };

      const updatedAcceptance = {
        ...(existing.taskAcceptance || {}),
        ["Jemput Hasil Samsat"]: {
          ...pickupTaskAcc,
          status: "COMPLETED" as const,
          completedAt: nowIso,
          completedBy: messengerName,
          completedById: messengerId,
          courierId: messengerId,
          courierName: messengerName,
          takenOverBy: isAdminActor ? messengerName : undefined,
          isLocked: true,
          cycle: currentCycle,
        },
      };

      const updates: Partial<OperationalOrder> = {
        samsatPickupStatus: "Dokumen Samsat Diterima di Kantor",
        samsatPickupCompletedAt: existing.samsatPickupCompletedAt || nowIso,
        taskAcceptance: updatedAcceptance,
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
      };

      if (isAdminActor) {
        updates.samsatPickupMessenger = messengerName;
        updates.samsatPickupMessengerNama = messengerName;
        updates.samsatPickupMessengerId = messengerId;
        if (cleanAdminNotes) {
          updates.samsatPickupNotes = cleanAdminNotes;
          updates.messengerTaskNotes = cleanAdminNotes;
        }
        if (cleanPhotoUrl) {
          (updates as any).samsatPickupProof = {
            photoProofUrl: cleanPhotoUrl,
            notes: cleanAdminNotes,
            completedAt: nowIso,
          };
        }
      }

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-samsat-pickup-complete-${Date.now()}`,
        userId: messengerId,
        userName: messengerName,
        userRole: (user.role as any) || "messenger",
        action: "COMPLETE_TASK",
        module: "Jemput Hasil Samsat",
        details: `Petugas ${messengerName} menyerahkan berkas hasil proses Samsat order ${orderNo} ke kantor`,
        metadata: { orderNo, cycle: currentCycle },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Dedicated Cost Verification Endpoint (Phase 2 & Phase 3)
   * Strictly authorized for Administrator / Admin / SVP.
   * Client cannot tamper with protected fields (costVerifiedBy, isCostVerified).
   * Validates consistency between component breakdown and final total.
   * Preserves costSnapshot immutability.
   * Updates order cost completeness and marks invoice verified.
   */
  public verifyOrderCost(
    orderNo: string,
    payload: { finalBiayaSamsat: number; finalTotalBiaya?: number; notes?: string; [key: string]: any },
    user?: TokenPayload | any
  ): OperationalOrder {
    if (
      payload.costVerifiedBy !== undefined ||
      payload.isCostVerified !== undefined ||
      (payload as any).costCompletenessStatus !== undefined
    ) {
      throw new ApiError(403, "FORBIDDEN_PROPERTY", "Field costVerifiedBy cannot be modified via client request.");
    }

    const role = (user?.role || "").toLowerCase();
    const isAuthorized = role === "administrator" || role === "admin";
    if (!isAuthorized) {
      throw new ApiError(403, "FORBIDDEN", "Hanya Administrator atau Supervisor yang berwenang memverifikasi biaya order.");
    }

    if (payload.finalBiayaSamsat === undefined || typeof payload.finalBiayaSamsat !== "number" || payload.finalBiayaSamsat < 0) {
      throw new ApiError(400, "INVALID_COST_PAYLOAD", "Biaya Samsat final wajib berupa angka non-negatif.");
    }

    if (payload.notes !== undefined && typeof payload.notes !== "string") {
      throw new ApiError(400, "INVALID_NOTES", "Catatan verifikasi biaya harus berupa teks.");
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      if (
        existing.isCancelled ||
        existing.currentStageName === "Dibatalkan" ||
        (existing as any).status === "Dibatalkan"
      ) {
        throw new ApiError(
          400,
          "ORDER_CANCELLED",
          `Order '${orderNo}' telah dibatalkan dan tidak dapat dilakukan verifikasi biaya.`
        );
      }

      const resolvedBiayaJasa =
        payload.finalBiayaJasa !== undefined && !isNaN(Number(payload.finalBiayaJasa))
          ? Number(payload.finalBiayaJasa)
          : Number(existing.biayaJasa || 0);
      const resolvedBiayaAntarJemput =
        payload.finalBiayaAntarJemput !== undefined && !isNaN(Number(payload.finalBiayaAntarJemput))
          ? Number(payload.finalBiayaAntarJemput)
          : Number(existing.biayaAntarJemput || 0);
      const resolvedBiayaLainnya =
        payload.finalBiayaLainnya !== undefined && !isNaN(Number(payload.finalBiayaLainnya))
          ? Math.max(0, Number(payload.finalBiayaLainnya))
          : Number((existing as any).biayaLainnya ?? (existing as any).biaya_lainnya ?? (existing.costSnapshot as any)?.biayaLainnya ?? 0);

      const expectedTotal =
        resolvedBiayaJasa + resolvedBiayaAntarJemput + resolvedBiayaLainnya + payload.finalBiayaSamsat;
      if (payload.finalTotalBiaya !== undefined && payload.finalTotalBiaya !== expectedTotal) {
        throw new ApiError(400, "INCONSISTENT_COST_PAYLOAD", `Total biaya ${payload.finalTotalBiaya} tidak konsisten dengan komponen biaya (${expectedTotal}).`);
      }

      const updatedTotalBiaya = payload.finalTotalBiaya !== undefined ? payload.finalTotalBiaya : expectedTotal;
      const existingPayment = existing.payment || {
        totalBiaya: 0,
        dibayar: 0,
        kurang: 0,
        statusPembayaran: "Belum Lunas" as const,
        tipePembayaran: "Bayar di Akhir" as const,
        metodePembayaran: "",
      };
      const currentDibayar = Number(existingPayment.dibayar || 0);
      const kurang = Math.max(0, updatedTotalBiaya - currentDibayar);
      const overpayment = Math.max(0, currentDibayar - updatedTotalBiaya);
      const settlementCondition = overpayment > 0 ? "OVERPAID" : kurang > 0 ? "UNDERPAID" : "BALANCED";
      const refundStatus =
        overpayment > 0
          ? existingPayment.refundStatus === "PROCESSED"
            ? "PROCESSED"
            : "PENDING"
          : "NONE";
      const statusPembayaran =
        overpayment > 0
          ? "Kelebihan Bayar"
          : currentDibayar >= updatedTotalBiaya && updatedTotalBiaya > 0
          ? "Lunas"
          : currentDibayar > 0
          ? "Kurang Bayar"
          : "Belum Lunas";

      const verifierName = user?.nama || (user as any)?.userName || "Admin";
      const nowIso = new Date().toISOString();

      const passthroughReconciliation: Record<string, any> = {};
      const allowedMetaKeys = [
        "finalBiayaJasa",
        "finalBiayaAntarJemput",
        "finalPkb",
        "finalOpsenPkb",
        "finalBbnkb",
        "finalOpsenBbnkb",
        "finalSwdkllj",
        "finalPenerbitanStnk",
        "finalPenerbitanTnkb",
        "finalDendaSwdkllj",
        "finalMutasiKeluar",
        "finalMutasiMasuk",
        "finalBiayaLainnya",
        "keteranganMutasiKeluar",
        "keteranganMutasiMasuk",
        "keteranganBiayaLainnya",
        "costBreakdown",
        "exceededItems",
        "rekapDocuments",
        "updatedDocuments",
        "customCostItems",
        "messengerComponentProgress",
      ];
      for (const mk of allowedMetaKeys) {
        if ((payload as any)[mk] !== undefined) {
          passthroughReconciliation[mk] = (payload as any)[mk];
        }
      }
      for (const [k, v] of Object.entries(payload)) {
        if ((k.startsWith("mutasiKeluar") || k.startsWith("mutasiMasuk")) && v !== undefined) {
          passthroughReconciliation[k] = v;
        }
      }

      const baseGeneralVars =
        (existing as any).generalCostVariables ||
        (existing.costSnapshot as any)?.generalCostVariables;
      let nextGeneralVars = baseGeneralVars
        ? cloneGeneralCostVariablesSnapshot(baseGeneralVars)
        : undefined;
      const stage5ScalarConfirms: Array<[GeneralCostVariableKey, string]> = [
        ["bbnkb", "finalBbnkb"],
        ["opsenBbnkb", "finalOpsenBbnkb"],
        ["pkb", "finalPkb"],
        ["opsenPkb", "finalOpsenPkb"],
        ["swdkllj", "finalSwdkllj"],
        ["penerbitanStnk", "finalPenerbitanStnk"],
        ["penerbitanTnkb", "finalPenerbitanTnkb"],
      ];

      const explicitBreakdownPassed = Array.isArray(passthroughReconciliation.costBreakdown);
      const effectiveBreakdownSource = explicitBreakdownPassed
        ? (passthroughReconciliation.costBreakdown as any[])
        : Array.isArray(existing.costBreakdown)
          ? existing.costBreakdown.map((item: any) => ({ ...item }))
          : null;

      if (effectiveBreakdownSource && !explicitBreakdownPassed) {
        let syncedAnyFromScalars = false;
        const countByVarKey = new Map<GeneralCostVariableKey, number>();
        for (const item of effectiveBreakdownSource) {
          const vk = item ? resolveGeneralCostVariableKeyFromCandidate(item) : null;
          if (vk) countByVarKey.set(vk, (countByVarKey.get(vk) || 0) + 1);
        }
        for (const [varKey, payloadKey] of stage5ScalarConfirms) {
          const rawVal = (payload as any)[payloadKey] ?? (existing as any)[payloadKey];
          const fromExplicitPayload = (payload as any)[payloadKey] !== undefined && (payload as any)[payloadKey] !== null;
          const isAlreadyAdminVar = nextGeneralVars?.items?.[varKey]?.actualSource === "admin_stage5";
          if (!fromExplicitPayload && !isAlreadyAdminVar) continue;
          if (rawVal === undefined || rawVal === null || !Number.isFinite(Number(rawVal))) continue;
          if ((countByVarKey.get(varKey) || 0) !== 1) continue;
          const cleanScalar = Math.max(0, Math.round(Number(rawVal)));
          for (const item of effectiveBreakdownSource) {
            if (!item || resolveGeneralCostVariableKeyFromCandidate(item) !== varKey) continue;
            if (item.includesInTotal === false || item.isActive === false) continue;
            item.actualCost = cleanScalar;
            item.isActualConfirmed = true;
            item.amountSource = "admin_stage5";
            syncedAnyFromScalars = true;
          }
        }
        if (syncedAnyFromScalars) {
          passthroughReconciliation.costBreakdown = effectiveBreakdownSource;
        }
      }

      if (nextGeneralVars) {
        const reconciled = reconcileGeneralCostSnapshotWithBreakdown({
          snapshot: nextGeneralVars,
          breakdown: (passthroughReconciliation.costBreakdown ?? existing.costBreakdown) as any,
          messengerComponentProgress: (passthroughReconciliation.messengerComponentProgress ??
            existing.messengerComponentProgress) as any,
          preferBreakdownOverMessenger: true,
        });
        nextGeneralVars = {
          ...nextGeneralVars,
          items: reconciled.items,
        };
        for (const [varKey, payloadKey] of stage5ScalarConfirms) {
          const rawVal = (payload as any)[payloadKey];
          if (rawVal !== undefined && rawVal !== null && Number.isFinite(Number(rawVal))) {
            nextGeneralVars = confirmGeneralCostVariableActual(nextGeneralVars, {
              key: varKey,
              actualAmount: Math.max(0, Math.round(Number(rawVal))),
              actualSource: "admin_stage5",
              confirmedBy: verifierName,
              confirmedAt: nowIso,
            });
          }
        }
      }

      const updates: Partial<OperationalOrder> = {
        ...passthroughReconciliation,
        ...(nextGeneralVars ? { generalCostVariables: nextGeneralVars } : {}),
        isVerified: true,
        isCostVerified: true,
        ...( { stage5CostVerified: true } as any ),
        costCompletenessStatus: "VERIFIED",
        costVerifiedAt: nowIso,
        costVerifiedBy: verifierName,
        biayaJasa: resolvedBiayaJasa,
        biayaAntarJemput: resolvedBiayaAntarJemput,
        biayaLainnya: resolvedBiayaLainnya,
        ...( { biaya_lainnya: resolvedBiayaLainnya } as any ),
        biayaSamsat: payload.finalBiayaSamsat,
        finalCost: updatedTotalBiaya,
        totalEstimasi: updatedTotalBiaya,
        settlementCondition,
        refundStatus,
        payment: {
          ...existingPayment,
          totalBiaya: updatedTotalBiaya,
          kurang,
          overpayment,
          settlementCondition,
          refundStatus,
          statusPembayaran: statusPembayaran as any,
        } as any,
      };

      const isCostAnomaly = updatedTotalBiaya > 0 && payload.finalBiayaSamsat > updatedTotalBiaya;
      if (isCostAnomaly) {
        updates.isFinancialAnomaly = true;
        updates.financialAnomalyReason = "BIAYA_SAMSAT_MELEBIHI_TAGIHAN";
      } else {
        updates.isFinancialAnomaly = false;
        updates.financialAnomalyReason = undefined;
      }

      dbOrderRepository.updateOrder(orderNo, updates);

      recordStage5VerificationRevisions({
        existing,
        payload,
        resolvedBiayaJasa,
        resolvedBiayaAntarJemput,
        resolvedBiayaLainnya,
        user,
        actorEmployeeId: resolveCanonicalActorEmployeeId(user),
        nowIso,
      });

      const existingInvoice = dbFinanceRepository.getInvoiceByOrderNo(orderNo);
      if (existingInvoice) {
        const invDibayar = Number(existingInvoice.dibayar || 0);
        const invSisa = Math.max(0, updatedTotalBiaya - invDibayar);
        const invOverpayment = Math.max(0, invDibayar - updatedTotalBiaya);
        const invStatus =
          invOverpayment > 0
            ? "OVERPAID"
            : invDibayar >= updatedTotalBiaya && updatedTotalBiaya > 0
            ? "PAID"
            : invDibayar > 0
            ? "PARTIAL"
            : "UNPAID";
        const invRefundStatus =
          invOverpayment > 0
            ? (existingInvoice as any).refundStatus === "PROCESSED"
              ? "PROCESSED"
              : "PENDING"
            : "NONE";
        const invProfitEval = resolveCanonicalInvoiceProfitAndHold({
          totalTagihan: updatedTotalBiaya,
          verifiedPaid: invDibayar,
          biayaSamsat: payload.finalBiayaSamsat,
          biayaLainnya: resolvedBiayaLainnya,
          isExplicitZero: Boolean(existingInvoice.isExplicitZero) && Number(payload.finalBiayaSamsat || 0) === 0,
          isDraftEstimate: false,
          isCostVerified: true,
          costVerificationStatus: "VERIFIED",
          costClassification: Boolean(existingInvoice.isExplicitZero) && Number(payload.finalBiayaSamsat || 0) === 0 ? "EXPLICIT_ZERO" : "ACTUAL_COST",
          costCompletenessStatus: "VERIFIED",
        });
        const invProfit = invProfitEval.grossProfit;
        const invProfitStatus = invProfitEval.profitStatus;
        dbFinanceRepository.saveInvoice({
          ...existingInvoice,
          totalTagihan: updatedTotalBiaya,
          biayaSamsat: payload.finalBiayaSamsat,
          biayaJasa: resolvedBiayaJasa,
          biayaAntarJemput: resolvedBiayaAntarJemput,
          biayaLainnya: resolvedBiayaLainnya,
          pendapatanJasa: resolvedBiayaJasa,
          profit: invProfit,
          profitStatus: invProfitStatus,
          sisa: invSisa,
          overpayment: invOverpayment,
          settlementCondition: invOverpayment > 0 ? "OVERPAID" : invSisa > 0 ? "UNDERPAID" : "BALANCED",
          refundStatus: invRefundStatus,
          status: invStatus,
          costVerificationStatus: "VERIFIED",
          costClassification: Boolean(existingInvoice.isExplicitZero) && Number(payload.finalBiayaSamsat || 0) === 0
            ? "EXPLICIT_ZERO"
            : "ACTUAL_COST",
          isDraftEstimate: false,
          isCostVerified: true,
          costCompletenessStatus: "VERIFIED",
          invoiceNo: existingInvoice.invoiceNo,
          orderNo: existingInvoice.orderNo,
        } as any);
      }

      dbAuditRepository.save({
        id: `log-verify-cost-${Date.now()}`,
        userId: user?.userId || "usr-admin",
        userName: verifierName,
        userRole: (user?.role as any) || "administrator",
        action: "VERIFY_ORDER_COST",
        module: "Finance",
        details: `Biaya order ${orderNo} diverifikasi oleh ${verifierName}. Total: ${updatedTotalBiaya}`,
        metadata: { orderNo, finalBiayaSamsat: payload.finalBiayaSamsat, finalTotalBiaya: updatedTotalBiaya, notes: payload.notes },
        createdAt: nowIso,
      });

      return this.getByOrderNo(orderNo)!;
    });
  }

  /**
   * Dedicated Samsat Subprogress & Component Start Endpoint Service (Phase 2 Remediation)
   * Eliminates generic PUT /orders/:orderNo mutation containing protected `samsatStatus`.
   * Enforces Stage 4, active Samsat process, ownership, idempotency, and audit trail.
   */
  public updateSamsatSubprogress(
    orderNo: string,
    payload: {
      subprogress?: string;
      componentId?: string;
      componentUpdate?: {
        code?: string;
        name?: string;
        category?: string;
        masterPrice?: number;
        nominal?: number;
        actualOrderPrice?: number;
        isCustom?: boolean;
        status?: string;
        estimatedDurationMinutes?: number;
        isCustomDuration?: boolean;
        customDurationDays?: number;
        startedAt?: string;
        waitingReason?: string;
        note?: string;
      };
      note?: string;
      notes?: string;
    },
    user: TokenPayload
  ): OperationalOrder {
    const role = (user.role || "").toLowerCase();
    const courierName = user.nama || (user as any).userName || "Messenger Lapangan";
    const courierId = role === "messenger" ? (user as any).employeeId : ((user as any).employeeId || user.userId);

    if (role === "messenger") {
      if (!courierId || courierId === "EMP-MSG" || courierId === "EMP-SAMSAT" || courierId === "Belum Ditugaskan" || courierId === "-") {
        throw new ApiError(403, "FORBIDDEN", "Identitas kurir tidak valid atau tidak memiliki employeeId kanonikal.");
      }
      const freeNote = (payload.note || payload.notes || payload.componentUpdate?.note || "").trim();
      if (freeNote.length > 0) {
        throw new ApiError(
          400,
          "MESSENGER_NOTES_NOT_ALLOWED",
          "Catatan operasional bebas (free-text notes) tidak diizinkan pada progres komponen Samsat."
        );
      }
    } else if (!courierId) {
      throw new ApiError(403, "FORBIDDEN", "Identitas pengguna tidak valid.");
    }

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }

      assertValidSamsatStageAndStatus(existing);
      assertMessengerOwnership(existing, user, "SAMSAT");
      assertMessengerTaskAcceptanceValid(existing, "Proses Samsat", user);

      const currentCycle = (existing as any).samsatCycle || 1;
      if (existing.samsatStatus === "Selesai" && (existing as any).samsatCompletedCycle === currentCycle) {
        throw new ApiError(
          400,
          "SAMSAT_ALREADY_COMPLETED",
          `Proses Samsat siklus ${currentCycle} untuk order '${orderNo}' sudah selesai.`
        );
      }

      const isSamsatStarted =
        existing.samsatStatus === "Sedang Proses Samsat" ||
        existing.samsatStatus === "Menuju Samsat" ||
        existing.samsatStatus === "Di Lokasi Samsat";
      if (!isSamsatStarted) {
        throw new ApiError(
          400,
          "SAMSAT_NOT_STARTED",
          `Proses Samsat pada order '${orderNo}' belum dimulai. Tekan 'Mulai Proses Samsat' terlebih dahulu.`
        );
      }

      const rawSubprogress = (payload.subprogress || payload.componentUpdate?.name || "").trim();
      if (!rawSubprogress) {
        throw new ApiError(400, "VALIDATION_ERROR", "Nama subprogress atau komponen Samsat wajib diisi.");
      }
      const formattedSubstatus = rawSubprogress.startsWith("Sedang ")
        ? rawSubprogress
        : `Sedang ${rawSubprogress}`;

      const nowIso = new Date().toISOString();
      const updates: Partial<OperationalOrder> = {
        samsatSubstatus: formattedSubstatus,
        currentSamsatProcess: formattedSubstatus,
      };
      const timelineEvents: any[] = [];

      let componentChanged = false;
      if (payload.componentId && payload.componentUpdate) {
        const compUpd = payload.componentUpdate;
        assertNoNewInactiveSamsatComponents(
          [
            {
              ...compUpd,
              componentId: payload.componentId,
              category: compUpd.category || "Komponen Samsat",
            },
          ],
          existing.jenisKendaraan,
          existing
        );
        if (compUpd.status === "WAITING" && (!compUpd.waitingReason || !compUpd.waitingReason.trim())) {
          throw new ApiError(
            400,
            "VALIDATION_ERROR",
            "Alasan menunggu wajib diisi saat mengubah status komponen ke Menunggu."
          );
        }

        const currentMap: Record<string, any> = { ...((existing as any).messengerComponentProgress || {}) };
        const matchedSamsatProc = (existing.samsatProcesses || []).find((p: any) => p.id === payload.componentId);
        const existingComp = currentMap[payload.componentId] || {
          componentId: payload.componentId,
          code: compUpd.code || matchedSamsatProc?.code,
          name: compUpd.name || matchedSamsatProc?.name || rawSubprogress,
          category: compUpd.category || matchedSamsatProc?.category,
          masterPrice: compUpd.masterPrice ?? matchedSamsatProc?.basePrice,
          nominal: compUpd.nominal ?? matchedSamsatProc?.basePrice ?? 0,
          actualOrderPrice: compUpd.actualOrderPrice ?? matchedSamsatProc?.basePrice ?? 0,
          status: "NOT_STARTED",
        };

        const targetStatus = compUpd.status || existingComp.status || "IN_PROGRESS";
        const resolvedDurationMinutes =
          compUpd.isCustomDuration && compUpd.customDurationDays && compUpd.customDurationDays > 0
            ? compUpd.customDurationDays * 1440
            : (compUpd.estimatedDurationMinutes ?? existingComp.estimatedDurationMinutes);

        const isSameCompState =
          existingComp.status === targetStatus &&
          existingComp.estimatedDurationMinutes === resolvedDurationMinutes &&
          existingComp.waitingReason === compUpd.waitingReason;

        if (!isSameCompState || existing.samsatSubstatus !== formattedSubstatus) {
          const startedAt =
            targetStatus === "IN_PROGRESS"
              ? (existingComp.startedAt || compUpd.startedAt || nowIso)
              : existingComp.startedAt;
          let estimatedCompletedAt = existingComp.estimatedCompletedAt;
          if (resolvedDurationMinutes && Number(resolvedDurationMinutes) > 0) {
            const baseStartMs = new Date(startedAt || nowIso).getTime();
            const resolvedMs = isNaN(baseStartMs) ? Date.now() : baseStartMs;
            estimatedCompletedAt = new Date(resolvedMs + Number(resolvedDurationMinutes) * 60000).toISOString();
          }
          const completedAt =
            targetStatus === "COMPLETED"
              ? (existingComp.completedAt || new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }))
              : existingComp.completedAt;

          currentMap[payload.componentId] = {
            ...existingComp,
            ...(compUpd.code ? { code: compUpd.code } : {}),
            ...(compUpd.name ? { name: compUpd.name } : {}),
            ...(compUpd.category ? { category: compUpd.category } : {}),
            ...(compUpd.isCustom !== undefined ? { isCustom: compUpd.isCustom } : {}),
            ...(compUpd.isCustomDuration !== undefined ? { isCustomDuration: compUpd.isCustomDuration } : {}),
            ...(compUpd.customDurationDays !== undefined ? { customDurationDays: compUpd.customDurationDays } : {}),
            ...(resolvedDurationMinutes !== undefined ? { estimatedDurationMinutes: resolvedDurationMinutes } : {}),
            ...(compUpd.waitingReason ? { waitingReason: compUpd.waitingReason.trim() } : {}),
            status: targetStatus,
            startedAt,
            completedAt,
            estimatedCompletedAt,
          };

          updates.messengerComponentProgress = currentMap;
          componentChanged = true;

          timelineEvents.push({
            id: `tl-comp-${Date.now()}`,
            timestamp: nowIso,
            title: `Update Komponen: ${currentMap[payload.componentId].name}`,
            note: `Status: ${currentMap[payload.componentId].status}.`,
            author: courierName,
            type: "COMPONENT_UPDATE",
          });
        }
      }

      // Idempotency: Already on same subprogress and no component state change
      if (existing.samsatSubstatus === formattedSubstatus && !componentChanged) {
        return existing;
      }

      if (existing.samsatSubstatus !== formattedSubstatus) {
        timelineEvents.unshift({
          id: `tl-subprog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: nowIso,
          title: `Progres Samsat: ${formattedSubstatus}`,
          note: `Tahapan pengurusan diperbarui oleh ${courierName}`,
          author: courierName,
          type: "STATUS_CHANGE",
        });
      }

      updates.messengerTimeline = [...timelineEvents, ...(existing.messengerTimeline || [])];

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-samsat-subprog-${Date.now()}`,
        userId: courierId,
        userName: courierName,
        userRole: (user.role as any) || "messenger",
        action: "UPDATE_SAMSAT_SUBPROGRESS",
        module: "Proses Samsat",
        details: `Petugas ${courierName} memperbarui progres loket Samsat order ${orderNo}: ${formattedSubstatus}`,
        metadata: {
          orderNo,
          previousSubstatus: existing.samsatSubstatus || null,
          newSubstatus: formattedSubstatus,
          componentId: payload.componentId || null,
        },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  /**
   * Dedicated Messenger Task Status Transition Endpoint Service (Phase 3 Remediation)
   * Replaces generic PUT /orders/:orderNo modification of protected `messengerTaskStatus`.
   * Enforces role/ownership, transition lifecycle rules, stage consistency, idempotency & audit log.
   */
  public updateMessengerTaskStatus(
    orderNo: string,
    taskType: string,
    payload: {
      status?: string;
      newStatus?: string;
      waitingReason?: string;
      reason?: string;
      note?: string;
      notes?: string;
      keterangan?: string;
    },
    user: TokenPayload
  ): OperationalOrder {
    const validTaskTypes = new Set([
      "Jemput Dokumen",
      "Proses Samsat",
      "Jemput Hasil Samsat",
      "Pengantaran Dokumen",
    ]);
    const cleanTaskType = (taskType || "").trim();
    if (!validTaskTypes.has(cleanTaskType)) {
      throw new ApiError(400, "INVALID_TASK_TYPE", `Jenis tugas '${taskType}' tidak valid.`);
    }

    const role = (user.role || "").toLowerCase().trim();
    if (!["administrator", "admin", "messenger"].includes(role)) {
      throw new ApiError(403, "FORBIDDEN", "Role Anda tidak berwenang memperbarui status tugas kurir.");
    }

    const rawTarget = (payload.newStatus ?? payload.status ?? "").trim();
    if (!rawTarget) {
      throw new ApiError(400, "VALIDATION_ERROR", "Status tugas target wajib diisi.");
    }

    const normalizedKey = rawTarget.toUpperCase().replace(/\s+/g, "_");
    // Terminal / cancel shortcuts are strictly rejected so completion/cancel workflows cannot be bypassed
    const forbiddenShortcutSet = new Set([
      "SELESAI",
      "COMPLETED",
      "DOKUMEN_SUDAH_TERSEDIA",
      "DOKUMEN_DISERAHKAN",
      "DOKUMEN_SAMSAT_DITERIMA_DI_KANTOR",
      "DIBATALKAN",
      "CANCELLED",
    ]);
    if (forbiddenShortcutSet.has(normalizedKey)) {
      throw new ApiError(
        400,
        "INVALID_STATUS_TRANSITION",
        `Transisi status ke '${rawTarget}' tidak diizinkan melalui endpoint status tugas. Gunakan endpoint penyelesaian atau pembatalan resmi.`
      );
    }

    let mappedDisplayStatus: "Belum Diambil" | "Dalam Proses" | "Pending";
    if (normalizedKey === "BELUM_DIAMBIL" || normalizedKey === "PENDING_PICKUP") {
      mappedDisplayStatus = "Belum Diambil";
    } else if (
      normalizedKey === "DALAM_PROSES" ||
      normalizedKey === "IN_PROGRESS" ||
      normalizedKey === "SEDANG_DIJEMPUT" ||
      normalizedKey === "SEDANG_DIANTAR" ||
      normalizedKey === "SEDANG_PROSES_SAMSAT"
    ) {
      mappedDisplayStatus = "Dalam Proses";
    } else if (normalizedKey === "PENDING" || normalizedKey === "WAITING") {
      mappedDisplayStatus = "Pending";
    } else {
      throw new ApiError(
        400,
        "INVALID_STATUS_TRANSITION",
        `Status tugas '${rawTarget}' tidak dikenali atau tidak valid.`
      );
    }

    if (role === "messenger") {
      const freeNote = (payload.note || payload.notes || payload.keterangan || "").trim();
      if (freeNote.length > 0) {
        throw new ApiError(
          400,
          "MESSENGER_NOTES_NOT_ALLOWED",
          "Catatan operasional bebas (free-text notes) tidak diizinkan bagi Messenger."
        );
      }
      if (mappedDisplayStatus === "Belum Diambil") {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "Messenger tidak dapat mengembalikan status tugas ke 'Belum Diambil' secara langsung. Gunakan endpoint tolak atau serahkan tugas."
        );
      }
    }

    const cleanWaitingReason = (payload.waitingReason || payload.reason || "").trim();
    const cleanAdminNote = role === "messenger" ? "" : (payload.note || payload.notes || payload.keterangan || "").trim();

    if (mappedDisplayStatus === "Pending") {
      if (role === "messenger" && !cleanWaitingReason) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "Alasan menunggu (waitingReason) wajib diisi saat memilih status Menunggu (Pending)."
        );
      }
      if (!cleanWaitingReason && !cleanAdminNote) {
        throw new ApiError(
          400,
          "VALIDATION_ERROR",
          "Alasan menunggu wajib diisi saat memilih status Pending."
        );
      }
    }

    const ownershipContext =
      cleanTaskType === "Jemput Dokumen"
        ? "PICKUP"
        : cleanTaskType === "Proses Samsat"
        ? "SAMSAT"
        : cleanTaskType === "Jemput Hasil Samsat"
        ? "SAMSAT_PICKUP"
        : "DELIVERY";

    return runInTransaction(() => {
      const existing = this.getByOrderNo(orderNo);
      if (!existing) {
        throw new ApiError(404, "ORDER_NOT_FOUND", `Order '${orderNo}' tidak ditemukan.`);
      }
      if ((existing as any).isCancelled || existing.currentStageName === "Dibatalkan" || (existing as any).status === "Dibatalkan") {
        throw new ApiError(400, "ORDER_CANCELLED", `Order '${orderNo}' sudah dibatalkan.`);
      }
      if ((existing as any).isArchived === 1 || (existing as any).isArchived === true || (existing as any).isArchived === 2) {
        throw new ApiError(400, "ORDER_ARCHIVED", `Order '${orderNo}' sudah diarsipkan dan status tugas tidak dapat diubah.`);
      }

      const { messengerId: actorId, messengerName: actorName } = assertMessengerOwnership(existing, user, ownershipContext);
      assertMessengerTaskAcceptanceValid(existing, cleanTaskType, user);

      // Stage & completion transition validation
      const step = Number(existing.currentStep || 0);
      if (cleanTaskType === "Jemput Dokumen") {
        if (step > 2 || existing.pickupCompleted || existing.messengerTaskStatus === "Dokumen Sudah Tersedia") {
          throw new ApiError(
            400,
            "INVALID_STATUS_TRANSITION",
            `Tugas Jemput Dokumen order '${orderNo}' sudah selesai atau melewati tahap Penjadwalan.`
          );
        }
      } else if (cleanTaskType === "Proses Samsat") {
        if (step !== 4 && existing.currentStageName !== "Proses Samsat") {
          throw new ApiError(
            400,
            "INVALID_STATUS_TRANSITION",
            `Order '${orderNo}' saat ini berada di Step ${step}, bukan pada tahap Proses Samsat.`
          );
        }
        const currentCycle = (existing as any).samsatCycle || 1;
        if (existing.samsatStatus === "Selesai" && (existing as any).samsatCompletedCycle === currentCycle) {
          throw new ApiError(
            400,
            "INVALID_STATUS_TRANSITION",
            `Proses Samsat order '${orderNo}' sudah selesai pada siklus saat ini.`
          );
        }
      } else if (cleanTaskType === "Jemput Hasil Samsat") {
        if (
          (step !== 4 && existing.currentStageName !== "Proses Samsat") ||
          existing.samsatStatus !== "Selesai" ||
          existing.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor"
        ) {
          throw new ApiError(
            400,
            "INVALID_STATUS_TRANSITION",
            `Tugas Jemput Hasil Samsat order '${orderNo}' tidak dalam status aktif yang dapat diubah.`
          );
        }
      } else if (cleanTaskType === "Pengantaran Dokumen") {
        if (
          (step !== 7 && existing.currentStageName !== "Pengantaran") ||
          existing.deliveryStatus === "Dokumen Diserahkan" ||
          existing.isReceived
        ) {
          throw new ApiError(
            400,
            "INVALID_STATUS_TRANSITION",
            `Tugas Pengantaran Dokumen order '${orderNo}' sudah selesai atau tidak berada pada Step 7 (Pengantaran).`
          );
        }
      }

      const effectiveReasonOrNote =
        mappedDisplayStatus === "Pending"
          ? (cleanWaitingReason || cleanAdminNote)
          : (cleanAdminNote || existing.messengerTaskNotes || "");

      const isAlreadyAtStatus =
        existing.messengerTaskStatus === mappedDisplayStatus &&
        (mappedDisplayStatus !== "Pending" || existing.messengerTaskNotes === effectiveReasonOrNote);

      if (isAlreadyAtStatus && !cleanAdminNote && !cleanWaitingReason) {
        return existing;
      }

      const nowIso = new Date().toISOString();
      const statusLabel =
        mappedDisplayStatus === "Pending"
          ? "Menunggu"
          : mappedDisplayStatus;
      const timelineNote = cleanWaitingReason
        ? `Alasan: ${cleanWaitingReason}.${cleanAdminNote ? ` Catatan: ${cleanAdminNote}` : ""}`
        : cleanAdminNote || `Status tugas ${cleanTaskType} diperbarui menjadi ${statusLabel}.`;

      const timelineEvent: any = {
        id: `tl-status-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: nowIso,
        title: `Ubah Status: ${statusLabel}`,
        note: timelineNote,
        author: actorName,
        type: "STATUS_CHANGE",
      };

      const updates: Partial<OperationalOrder> = {
        messengerTaskStatus: mappedDisplayStatus,
        messengerTimeline: [timelineEvent, ...(existing.messengerTimeline || [])],
      };

      if (mappedDisplayStatus === "Pending") {
        updates.messengerTaskNotes = effectiveReasonOrNote;
      } else if (cleanAdminNote) {
        updates.messengerTaskNotes = cleanAdminNote;
      }

      if (cleanTaskType === "Proses Samsat" && mappedDisplayStatus === "Dalam Proses" && existing.samsatStatus !== "Sedang Proses Samsat") {
        updates.samsatStatus = "Sedang Proses Samsat";
        updates.samsatStartedAt = existing.samsatStartedAt || nowIso;
        updates.samsatJourneyStartedAt = existing.samsatJourneyStartedAt || nowIso;
      } else if (cleanTaskType === "Pengantaran Dokumen" && mappedDisplayStatus === "Dalam Proses" && existing.deliveryStatus !== "Sedang Diantar") {
        updates.deliveryStatus = "Sedang Diantar";
        updates.deliveryStartedAt = existing.deliveryStartedAt || nowIso;
      }

      dbOrderRepository.updateOrder(orderNo, updates);
      const updated = this.getByOrderNo(orderNo)!;

      dbAuditRepository.save({
        id: `log-task-status-${Date.now()}`,
        userId: actorId,
        userName: actorName,
        userRole: (user.role as any) || "messenger",
        action: "UPDATE_TASK_STATUS",
        module: "Messenger Task",
        details: `Mengubah status tugas ${cleanTaskType} pada order ${orderNo} dari '${existing.messengerTaskStatus || "-"}' menjadi '${mappedDisplayStatus}'`,
        metadata: {
          orderNo,
          taskType: cleanTaskType,
          previousStatus: existing.messengerTaskStatus || null,
          newStatus: mappedDisplayStatus,
          waitingReason: cleanWaitingReason || null,
        },
        createdAt: nowIso,
      });

      return updated;
    });
  }

  public getStatusHistory(orderNo: string) {
    return dbOrderRepository.getStatusHistoryByOrderNo(orderNo);
  }

  private linkOrderDocuments(order: OperationalOrder): void {
    if (!order || !order.orderNo) return;
    try {
      const orderJson = JSON.stringify(order);
      const matches = orderJson.match(/DOC-[A-Za-z0-9_-]+/g);
      if (matches && matches.length > 0) {
        const uniqueDocIds = [...new Set(matches)];
        for (const docId of uniqueDocIds) {
          try {
            dbDocumentRepository.linkOrder(docId, order.orderNo);
          } catch {
            // Ignore single doc linking warning
          }
        }
      }
    } catch (err) {
      console.warn(`[OrderService] Document linking warning for order ${order.orderNo}:`, err);
    }
  }
}

export const orderService = new OrderService();
