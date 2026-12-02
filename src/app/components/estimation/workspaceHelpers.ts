import {
  ArrowDownLeft,
  ArrowUpRight,
  Briefcase,
  Calculator,
  Eye,
  FileText,
  Layers,
  Sliders,
} from "lucide-react";
import type React from "react";
import type {
  ComponentCategory,
  EstimationComponentRule,
} from "../../../domain/estimation/types";

export type WorkspaceNavId = "A" | "B" | "C" | "D" | "E" | "TJOP" | "SIM" | "AUDIT";

export interface WorkspaceNavItem {
  id: WorkspaceNavId;
  label: string;
  shortLabel: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  accent?: boolean;
}

export const WORKSPACE_NAV_ITEMS: ReadonlyArray<WorkspaceNavItem> = [
  {
    id: "A",
    label: "A. Master Parameter",
    shortLabel: "Master Parameter",
    description: "Parameter rumus, nominal denda & biaya proses, Master Nominal 7 komponen, serta pembulatan hasil estimasi.",
    icon: Sliders,
  },
  {
    id: "B",
    label: "B. Input Buat Order",
    shortLabel: "Input Buat Order",
    description: "Visibilitas field dan pemilihan sumber nilai (Manual vs Master Nominal) pada form Buat Order.",
    icon: FileText,
  },
  {
    id: "C",
    label: "C. Detail Komponen Estimasi",
    shortLabel: "Detail Komponen",
    description: "Konfigurasi penggunaan komponen estimasi dan formula perhitungan C1–C6.",
    icon: Layers,
  },
  {
    id: "D",
    label: "D. Mutasi Masuk",
    shortLabel: "Mutasi Masuk",
    description: "Aktivasi komponen Samsat tujuan per layanan untuk Motor R2 dan Mobil R4.",
    icon: ArrowDownLeft,
  },
  {
    id: "E",
    label: "E. Mutasi Keluar",
    shortLabel: "Mutasi Keluar",
    description: "Aktivasi komponen cek fisik & arsip Samsat asal per layanan untuk Motor R2 dan Mobil R4.",
    icon: ArrowUpRight,
  },
  {
    id: "TJOP",
    label: "Tarif & Biaya Operasional",
    shortLabel: "Tarif & Operasional",
    description: "Standar & tarif khusus Tarif Jasa (R2/R4) serta Biaya Operasional (Antar Saja, Jemput Saja, Antar Jemput) per Wilayah / Samsat.",
    icon: Briefcase,
  },
  {
    id: "SIM",
    label: "Simulasi Real-Time",
    shortLabel: "Simulasi",
    description: "Uji langsung kalkulasi estimasi Motor R2 dan Mobil R4 secara real-time.",
    icon: Calculator,
    accent: true,
  },
  {
    id: "AUDIT",
    label: "Audit Variabel Kode",
    shortLabel: "Audit Variabel",
    description: "Inspeksi read-only seluruh variabel estimasi, formula, tarif tersembunyi, hardcoded, & legacy.",
    icon: Eye,
  },
];

export type CatCSectionCode = "C1" | "C2" | "C3" | "C4" | "C5" | "C6";

export interface CatCSectionDef {
  code: CatCSectionCode;
  title: string;
}

export const CAT_C_SECTIONS: ReadonlyArray<CatCSectionDef> = [
  { code: "C1", title: "C1. Pajak Kendaraan" },
  { code: "C2", title: "C2. SWDKLLJ" },
  { code: "C3", title: "C3. BBNKB & OPSEN" },
  { code: "C4", title: "C4. Administrasi" },
  { code: "C5", title: "C5. Jasa & Operasional" },
  { code: "C6", title: "C6. Biaya Tambahan" },
];

export function resolveCatCSectionCode(comp: {
  id: string;
  category?: ComponentCategory | string;
}): CatCSectionCode {
  const id = (comp.id || "").toLowerCase();
  const cat = (comp.category || "").toUpperCase();

  if (id === "bbnkb" || id === "opsen-pkb" || id === "opsen-bbnkb" || cat === "BBN") {
    return "C3";
  }
  if (cat === "PKB" || cat === "DENDA_PKB" || id.includes("pkb")) {
    return "C1";
  }
  if (cat === "SWDKLLJ" || cat === "DENDA_SWDKLLJ" || id.includes("swdkllj")) {
    return "C2";
  }
  if (
    cat === "JASA" ||
    id === "jasa" ||
    id === "biaya-antar-jemput" ||
    id.includes("antar") ||
    id.includes("jemput")
  ) {
    return "C5";
  }
  if (cat === "ADMIN" || cat === "ACC_ID" || cat === "PROSES") {
    return "C4";
  }
  if (cat === "INSIDENTAL") {
    return "C6";
  }
  return "C4";
}

export function formatNominalThousands(raw: string | number | undefined | null): string {
  const digits = String(raw ?? "").replace(/\D+/g, "");
  if (!digits) return "";
  const num = Number(digits);
  if (!Number.isFinite(num)) return "";
  return num.toLocaleString("id-ID");
}

export function parseNominalDigits(input: string): string {
  const digits = input.replace(/\D+/g, "");
  if (!digits) return "0";
  return String(Number(digits));
}

export function formatRp(val: number | undefined | null): string {
  const n = Math.round(Number(val) || 0);
  return `Rp ${n.toLocaleString("id-ID")}`;
}

export interface UnifiedCatCRow {
  id: string;
  name: string;
  sectionCode: CatCSectionCode;
  r2Rule?: EstimationComponentRule;
  r4Rule?: EstimationComponentRule;
}

export function resolveComponentDisplayName(comp: {
  id?: string;
  name?: string;
}): string {
  const raw = (comp.name || "").trim();
  if (comp.id === "jr" && (!raw || raw.toUpperCase() === "JR")) {
    return "Jasa Raharja";
  }
  if (comp.id === "opsen-pkb" || raw === "OPSEN PKB (Pajak Daerah)") {
    return "OPSEN PKB";
  }
  return raw || comp.id || "";
}

export function buildUnifiedCatCRows(
  r2Components: ReadonlyArray<EstimationComponentRule>,
  r4Components: ReadonlyArray<EstimationComponentRule>
): UnifiedCatCRow[] {
  const orderedIds: string[] = [];
  const byId = new Map<string, { r2?: EstimationComponentRule; r4?: EstimationComponentRule }>();

  for (const c of r4Components) {
    if (!byId.has(c.id)) orderedIds.push(c.id);
    byId.set(c.id, { ...(byId.get(c.id) || {}), r4: c });
  }
  for (const c of r2Components) {
    if (!byId.has(c.id)) orderedIds.push(c.id);
    byId.set(c.id, { ...(byId.get(c.id) || {}), r2: c });
  }

  return orderedIds.map((id) => {
    const pair = byId.get(id)!;
    const primary = pair.r4 || pair.r2!;
    return {
      id,
      name: resolveComponentDisplayName(primary),
      sectionCode: resolveCatCSectionCode(primary),
      r2Rule: pair.r2,
      r4Rule: pair.r4,
    };
  });
}
