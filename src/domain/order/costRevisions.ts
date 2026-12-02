/**
 * Canonical Cost Revision & Multi-Stage Cost Change Tracking Types/Helpers
 * Shared across Backend Persistence (order_cost_revisions) and Stage 5/6 UI.
 */

export type CostRevisionSourceLayer = "MESSENGER" | "ADMIN" | "SUPERVISOR";
export type CostRevisionApprovalStatus = "MENUNGGU_PERSETUJUAN" | "DISETUJUI";

export interface OrderCostRevisionRecord {
  id: string;
  orderNo: string;
  itemKey: string;
  itemName: string;
  itemCategory: string;
  sourceLayer: CostRevisionSourceLayer;
  samsatBasePrice: number | null;
  serviceFeePrice: number | null;
  previousPrice: number | null;
  proposedPrice: number;
  approvedPrice: number | null;
  actorRole: string;
  actorEmployeeId: string | null;
  actorName: string;
  approvalStatus: CostRevisionApprovalStatus;
  stage: number | null;
  note?: string | null;
  createdAt: string;
  approvedAt?: string | null;
  approvedBy?: string | null;
  approvedByEmployeeId?: string | null;
}

export interface CostItemChangeSummary {
  itemKey: string;
  itemName: string;
  itemCategory: string;
  hasChange: boolean;
  samsatBasePrice: number | null;
  serviceFeePrice: number | null;
  messengerSubmittedPrice: number | null;
  messengerActorName: string | null;
  messengerSubmittedAt: string | null;
  adminAdjustedPrice: number | null;
  adminActorName: string | null;
  adminAdjustedAt: string | null;
  finalPrice: number;
  diffVsBaseline: number;
  approvalStatus: CostRevisionApprovalStatus;
  approvedBy: string | null;
  approvedAt: string | null;
  revisions: OrderCostRevisionRecord[];
}

export function normalizeCostItemKey(raw: string): string {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function findRevisionsForCostItem(
  revisions: ReadonlyArray<OrderCostRevisionRecord> | undefined,
  candidateKeys: string[],
  candidateName?: string
): OrderCostRevisionRecord[] {
  if (!Array.isArray(revisions) || revisions.length === 0) return [];
  const normKeys = new Set(candidateKeys.map(normalizeCostItemKey).filter(Boolean));
  const normName = normalizeCostItemKey(candidateName || "");

  return revisions
    .filter((r) => {
      const rKey = normalizeCostItemKey(r.itemKey);
      const rName = normalizeCostItemKey(r.itemName);
      if (normKeys.has(r.itemKey) || (rKey && normKeys.has(rKey))) return true;
      if (normName && rName === normName) return true;
      return false;
    })
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

/**
 * Computes honest display summary for an order cost item.
 * Only reports actors, timestamps, or changes backed by real stored revisions.
 */
export function buildCostItemChangeSummary(params: {
  itemKey: string;
  itemName: string;
  itemCategory: string;
  samsatBasePrice: number | null;
  serviceFeePrice: number | null;
  currentPrice: number;
  revisions: ReadonlyArray<OrderCostRevisionRecord>;
}): CostItemChangeSummary {
  const {
    itemKey,
    itemName,
    itemCategory,
    samsatBasePrice,
    serviceFeePrice,
    currentPrice,
    revisions,
  } = params;

  const sorted = [...revisions].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  const messengerRevs = sorted.filter((r) => r.sourceLayer === "MESSENGER");
  const adminRevs = sorted.filter((r) => r.sourceLayer === "ADMIN");

  const latestMessenger = messengerRevs.length > 0 ? messengerRevs[messengerRevs.length - 1] : null;
  const latestAdmin = adminRevs.length > 0 ? adminRevs[adminRevs.length - 1] : null;
  const latestOverall = sorted.length > 0 ? sorted[sorted.length - 1] : null;

  const baselineRef =
    serviceFeePrice !== null && serviceFeePrice !== undefined
      ? serviceFeePrice
      : samsatBasePrice !== null && samsatBasePrice !== undefined
        ? samsatBasePrice
        : sorted[0]?.previousPrice ?? null;

  const diffVsBaseline = baselineRef !== null ? currentPrice - baselineRef : 0;
  // Komponen biaya bernilai akhir/aktual Rp0 tidak memerlukan persetujuan ulang
  const isZeroAmount = currentPrice <= 0;
  const meaningfulRevisions = isZeroAmount
    ? sorted.filter((r) => r.proposedPrice > 0 || (r.previousPrice !== null && r.previousPrice > 0 && r.proposedPrice > 0))
    : sorted;
  const hasPendingRevision =
    !isZeroAmount && meaningfulRevisions.some((r) => r.approvalStatus === "MENUNGGU_PERSETUJUAN");
  const hasAnyDiff = isZeroAmount
    ? meaningfulRevisions.length > 0
    : sorted.length > 0 || diffVsBaseline !== 0;

  const approvalStatus: CostRevisionApprovalStatus = hasPendingRevision
    ? "MENUNGGU_PERSETUJUAN"
    : "DISETUJUI";

  const resolvedApprovedRev = [...sorted].reverse().find((r) => r.approvalStatus === "DISETUJUI" && r.approvedBy);

  return {
    itemKey,
    itemName,
    itemCategory,
    hasChange: hasAnyDiff,
    samsatBasePrice:
      latestOverall?.samsatBasePrice !== null && latestOverall?.samsatBasePrice !== undefined
        ? latestOverall.samsatBasePrice
        : samsatBasePrice,
    serviceFeePrice:
      latestOverall?.serviceFeePrice !== null && latestOverall?.serviceFeePrice !== undefined
        ? latestOverall.serviceFeePrice
        : serviceFeePrice,
    messengerSubmittedPrice: latestMessenger ? latestMessenger.proposedPrice : null,
    messengerActorName: latestMessenger ? latestMessenger.actorName : null,
    messengerSubmittedAt: latestMessenger ? latestMessenger.createdAt : null,
    adminAdjustedPrice: latestAdmin ? latestAdmin.proposedPrice : null,
    adminActorName: latestAdmin ? latestAdmin.actorName : null,
    adminAdjustedAt: latestAdmin ? latestAdmin.createdAt : null,
    finalPrice: currentPrice,
    diffVsBaseline,
    approvalStatus,
    approvedBy: resolvedApprovedRev?.approvedBy || null,
    approvedAt: resolvedApprovedRev?.approvedAt || null,
    revisions: sorted,
  };
}
