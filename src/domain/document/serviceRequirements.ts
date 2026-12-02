/**
 * Shared Dynamic Service Document Requirements Resolver
 * Resolves read-only document requirements strictly from `order.serviceRequirementsSnapshot`
 * first, falling back to `serviceStore` (Master Data Layanan DB), applying conservative
 * filtering for explicit conditional ownership/vehicle wording without inventing requirements.
 */

import type { OperationalOrder } from "../order/types";
import type { ServiceRequirementsDetail } from "../../app/data/serviceStore";

export interface ResolvedDocumentRequirement {
  id: string;
  label: string;
  required: boolean;
  source: "SNAPSHOT" | "SERVICE_MASTER";
}

export interface ResolvedDocumentRequirementsResult {
  items: ResolvedDocumentRequirement[];
  source: "SNAPSHOT" | "SERVICE_MASTER" | "UNAVAILABLE";
  serviceName?: string;
  warningNotice?: string;
}

function isApplicableRequirementLabel(label: string, order?: OperationalOrder): boolean {
  if (!order) return true;
  const lower = label.toLowerCase();
  const ownership = String(
    (order as any).kepemilikanKendaraan || (order as any).statusKepemilikan || ""
  )
    .toLowerCase()
    .trim();

  if (
    ownership &&
    (ownership.includes("pribadi") || ownership.includes("perorangan")) &&
    /(jika\s+atas\s+nama\s+perusahaan|\(atas\s+nama\s+perusahaan\)|badan\s+usaha\/pt|surat\s+pelepasan\s+hak\s*\(jika\s+atas\s+nama\s+perusahaan\))/i.test(
      lower
    )
  ) {
    return false;
  }

  if (
    ownership &&
    (ownership.includes("perusahaan") || ownership.includes("pt") || ownership.includes("badan")) &&
    /(jika\s+atas\s+nama\s+pribadi|\(khusus\s+pribadi\))/i.test(lower)
  ) {
    return false;
  }

  return true;
}

export function resolveOrderDocumentRequirements(
  order: OperationalOrder | undefined,
  detail: ServiceRequirementsDetail
): ResolvedDocumentRequirementsResult {
  if (!order) {
    return {
      items: [],
      source: "UNAVAILABLE",
      warningNotice: "Data order tidak tersedia.",
    };
  }

  // 1. Primary Source of Truth: Order Service Requirements Snapshot
  const snap = (order as any).serviceRequirementsSnapshot;
  if (snap && typeof snap === "object" && Array.isArray(snap.requirements) && snap.requirements.length > 0) {
    const items: ResolvedDocumentRequirement[] = [];
    snap.requirements.forEach((raw: any, idx: number) => {
      const label = typeof raw === "string" ? raw.trim() : String(raw?.label || raw?.name || "").trim();
      if (!label || !isApplicableRequirementLabel(label, order)) return;
      items.push({
        id: String(raw?.id || `snap-${idx}`),
        label,
        required:
          typeof raw === "object" && raw?.required !== undefined
            ? Boolean(raw.required)
            : !/\(jika ada\)|opsional|\(bila ada\)/i.test(label),
        source: "SNAPSHOT",
      });
    });

    return {
      items,
      source: "SNAPSHOT",
      serviceName: snap.sourceServiceName || order.layanan,
    };
  }

  // 2. Fallback: Master Data Layanan resolved from database (without generic invented STNK fallback)
  if (
    detail &&
    Array.isArray(detail.requirements) &&
    detail.requirements.length > 0 &&
    detail.status !== "GENERIC_FALLBACK" &&
    detail.status !== "SERVICE_NOT_FOUND"
  ) {
    const items: ResolvedDocumentRequirement[] = [];
    detail.requirements.forEach((rawLabel, idx) => {
      const label = String(rawLabel || "").trim();
      if (!label || !isApplicableRequirementLabel(label, order)) return;
      items.push({
        id: `svc-${idx}`,
        label,
        required: !/\(jika ada\)|opsional|\(bila ada\)/i.test(label),
        source: "SERVICE_MASTER",
      });
    });

    return {
      items,
      source: "SERVICE_MASTER",
      serviceName: detail.serviceName || order.layanan,
      warningNotice: detail.warningNotice,
    };
  }

  return {
    items: [],
    source: "UNAVAILABLE",
    serviceName: detail?.serviceName || order.layanan,
    warningNotice:
      detail?.warningNotice ||
      "Daftar persyaratan layanan tidak tersedia di snapshot order maupun Master Data Layanan.",
  };
}
