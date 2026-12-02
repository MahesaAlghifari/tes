import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { useParams, useNavigate, useLocation } from "react-router";
import { Button } from "./ui/button";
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
  AlertCircle,
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Briefcase,
  Calculator,
  CheckCircle2,
  FileText,
  Layers,
  Loader2,
  RefreshCw,
  Sliders,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { pricingStore, usePricingStore, resolveSamsatId, resolveServiceId } from "../data/pricingStore";
import { systemSettingsStore, useSystemSettings } from "../data/systemSettingsStore";
import { getNationalActiveForVehicle, getNationalPriceForVehicle } from "../../domain/pricing/hargaDasarHelpers";
import {
  RegionalBulkScopeFilter,
  RegionalBulkScopeLevel,
  SamsatCostItem,
} from "../../domain/pricing/types";
import {
  useServiceStore,
  buildBiayaLayananCatalogFromServices,
  BIAYA_LAYANAN_ALIAS_MAP,
  type BiayaLayananServiceMeta,
} from "../data/serviceStore";
import { permissionStore } from "../data/permissionStore";
import { useNavigationGuard } from "../context/NavigationGuardContext";
export { BIAYA_LAYANAN_ALIAS_MAP, type BiayaLayananServiceMeta };
import { broadcastMutationPulse } from "../utils/useLiveSync";
import {
  estimationStore,
  useEstimationStore,
  ALL_DEFAULT_TEMPLATES,
  resolveTemplateIdByService,
  sanitizeComponentDescription,
  EstimationSaveResult,
} from "../data/estimationStore";
import {
  FIXED_ROUNDING_INCREMENT,
  resolveRoundingIncrement,
} from "../../domain/estimation/estimationEngine";
import { calculateOverdueDuration } from "../../domain/estimation/excelDateUtils";
import { getCanonicalWibTodayString } from "../../domain/estimation/unifiedEstimator";
import {
  ComponentFormulaSpec,
  EstimationComponentRule,
  EstimationGeneralVariableKey,
  EstimationTemplateConfig,
  GeneralCostComponentConfig,
  ProgramSamsat,
  ServiceFeeInputVisibilityConfig,
} from "../../domain/estimation/types";
import {
  detectTemplateFormulaCycle,
  formatFormulaReadable,
  migrateTemplatePercentageModes,
  validateComponentFormulaSpec,
} from "../../domain/estimation/formulaBuilder";
import { stripRetiredEstimationTemplateFields } from "../../domain/estimation/templateSanitizer";
import {
  buildUnifiedMutasiRows,
  buildVehicleSimulationResult,
  resolveTabBFieldDefinitions,
  resolveTemplateComponentGeneralVariableKey,
  resolveTemplateGeneralCostComponents,
  syncGeneralCostComponentsToTemplate,
} from "../../domain/estimation/generalRulesHelpers";
import { FormulaEditorModal } from "./estimation/FormulaEditorModal";
import { EstimationWorkspaceSidebar } from "./estimation/EstimationWorkspaceSidebar";
import { EstimationLivePreviewSidebar } from "./estimation/EstimationLivePreviewSidebar";
import {
  RegionalOpsenDraftEntry,
  WorkspaceCategoryAPanel,
  WorkspaceCategoryBPanel,
  WorkspaceCategoryCPanel,
  WorkspaceMutasiPanel,
  WorkspaceParamKey,
} from "./estimation/WorkspaceCategoryPanels";
import {
  SingleSamsatEditValues,
  WorkspaceRegionalTariffPanels,
} from "./estimation/WorkspaceRegionalTariffPanels";
import { SimDeliveryMode, WorkspaceSimulationPanel } from "./estimation/WorkspaceSimulationPanel";
import {
  BulkFieldKey,
  BulkFieldSelectionState,
  WorkspaceBulkApplyModal,
} from "./estimation/WorkspaceBulkApplyModal";
import { BiayaLayananCatalogView } from "./estimation/BiayaLayananCatalogView";
import { WorkspaceVariableAuditPanel } from "./estimation/WorkspaceVariableAuditPanel";
import { buildVariableAuditInventory } from "../../domain/estimation/variableAuditInventory";
import {
  buildUnifiedCatCRows,
  formatRp,
  WORKSPACE_NAV_ITEMS,
  WorkspaceNavId,
} from "./estimation/workspaceHelpers";
import {
  cloneGeneralSnapshot,
  EditableGeneralCategoryId,
  EditableRegionalCategoryId,
  EditableWorkspaceCategoryId,
  GeneralWorkspaceSnapshot,
  isGeneralCategoryDirty,
  isRegionalCategoryDirty,
  mergeGeneralCategorySlice,
  mergeRegionalCategorySlice,
  RegionalStandardDraft,
} from "./estimation/workspaceCategoryDrafts";
import { cn } from "./ui/utils";
import {
  SERVICE_STANDARD_BASELINES,
  getStandardJasa,
  isOpsenEnabledForVehicle,
  isServiceComponentEnabledForVehicle,
  resolveOpsenNominalForVehicle,
} from "../../domain/pricing/pricingResolver";
export { SERVICE_STANDARD_BASELINES, getStandardJasa };

// ─────────────────────────────────────────────────────────────────────────────
// Overrides Detector
// ─────────────────────────────────────────────────────────────────────────────

export const isRowCustomOrOverridden = (item: any, vehicle: "Mobil" | "Motor" = "Mobil"): boolean => {
  const std = pricingStore.getServiceStandard(item.serviceId || item.layanan || "");
  const baseline = SERVICE_STANDARD_BASELINES[item.layanan] || { jasa: 250000, kurir: 50000 };
  const baselineJasa =
    std?.biayaJasaR4 !== undefined && std?.biayaJasaR2 !== undefined
      ? (vehicle === "Mobil" ? std.biayaJasaR4 : std.biayaJasaR2)
      : (vehicle === "Mobil" ? (baseline.jasaR4 ?? baseline.jasa) : (baseline.jasaR2 ?? Math.round(baseline.jasa * 0.5)));
  const jasa = vehicle === "Mobil"
    ? (item.biayaJasaR4 ?? item.biayaJasaLengkap ?? item.biayaJasa ?? 0)
    : (item.biayaJasaR2 ?? baselineJasa);
  const kurir = item.biayaAntarJemput ?? 0;
  const antarSaja = item.biayaAntarSaja ?? kurir;
  const jemputSaja = item.biayaJemputSaja ?? kurir;
  const hasCustomFees =
    Array.isArray(item.biayaLainnya) &&
    item.biayaLainnya.some((b: any) => b.enabled !== false && b.label && b.label.trim() !== "");
  const isKhususActive = vehicle === "Mobil"
    ? (item.khususR4Enabled === true || item.pengurusanKhususEnabled === true || item.jasaNembakEnabled === true)
    : (
        item.khususR2Enabled === true ||
        (item.khususR2Enabled === undefined &&
          item.khususR4Enabled === undefined &&
          (item.pengurusanKhususEnabled === true || item.jasaNembakEnabled === true))
      );
  return (
    item.tarifStatus === "Khusus" ||
    item.operationalTarifStatus === "Khusus" ||
    jasa !== baselineJasa ||
    kurir !== (std?.biayaAntarJemput ?? baseline.kurir) ||
    antarSaja !== (std?.biayaAntarSaja ?? std?.biayaAntarJemput ?? baseline.kurir) ||
    jemputSaja !== (std?.biayaJemputSaja ?? std?.biayaAntarJemput ?? baseline.kurir) ||
    hasCustomFees ||
    isKhususActive
  );
};

export const isRowTarifJasaCustom = (item: any): boolean => {
  const std = pricingStore.getServiceStandard(item.serviceId || item.layanan || "");
  const jasaR4 = item.biayaJasaR4 ?? item.biayaJasaLengkap ?? item.biayaJasa ?? std.biayaJasaR4;
  const jasaR2 = item.biayaJasaR2 ?? std.biayaJasaR2;
  const hasCustomFees =
    Array.isArray(item.biayaLainnya) &&
    item.biayaLainnya.some((b: any) => b.enabled !== false && b.label && b.label.trim() !== "");
  const isKhususActive =
    item.khususR4Enabled === true ||
    item.khususR2Enabled === true ||
    item.pengurusanKhususEnabled === true ||
    item.jasaNembakEnabled === true;
  return (
    item.tarifStatus === "Khusus" ||
    jasaR4 !== std.biayaJasaR4 ||
    jasaR2 !== std.biayaJasaR2 ||
    hasCustomFees ||
    isKhususActive
  );
};

export const isRowOperationalCustom = (item: any): boolean => {
  const std = pricingStore.getServiceStandard(item.serviceId || item.layanan || "");
  const aj = item.biayaAntarJemput ?? std.biayaAntarJemput;
  const aSaja = item.biayaAntarSaja ?? aj;
  const jSaja = item.biayaJemputSaja ?? aj;
  return (
    item.operationalTarifStatus === "Khusus" ||
    aSaja !== std.biayaAntarSaja ||
    jSaja !== std.biayaJemputSaja ||
    aj !== std.biayaAntarJemput
  );
};

export const isRowAnyCustomOrOverridden = (item: any): boolean => {
  return isRowTarifJasaCustom(item) || isRowOperationalCustom(item);
};

// ─────────────────────────────────────────────────────────────────────────────
// Helpers & Types
// ─────────────────────────────────────────────────────────────────────────────

const hasAdminStnkTnkb = (layanan?: string) => {
  if (!layanan) return false;
  return (
    layanan.includes("5 Tahun") ||
    layanan.includes("Balik") ||
    layanan.includes("BBN") ||
    layanan.includes("Mutasi")
  );
};

export const GENERAL_SECTIONS = [
  {
    id: "parameter",
    label: "Parameter Rumus & Denda",
    shortLabel: "Parameter Rumus & Denda",
    icon: Sliders,
    description: "Koefisien denda, pembagi bulan, pembulatan Rp1.000, dan aturan komponen estimasi (R2 & R4)",
  },
  {
    id: "komponen-general",
    label: "7 Komponen Biaya General",
    shortLabel: "7 Komponen Biaya General",
    icon: Layers,
    description: "Konfigurasi BBNKB, OPSEN BBNKB, PKB, OPSEN PKB, SWDKLLJ, STNK, dan TNKB secara independen",
  },
  {
    id: "mutasi-masuk",
    label: "Komponen Samsat — Mutasi Masuk",
    shortLabel: "Mutasi Masuk",
    icon: ArrowDownLeft,
    description: "Biaya pendaftaran dan proses mutasi masuk di Samsat tujuan",
  },
  {
    id: "mutasi-keluar",
    label: "Komponen Samsat — Mutasi Keluar",
    shortLabel: "Mutasi Keluar",
    icon: ArrowUpRight,
    description: "Biaya fiskal, cek fisik, dan arsip mutasi keluar di Samsat asal",
  },
  {
    id: "ringkasan",
    label: "Ringkasan & Simulasi",
    shortLabel: "Ringkasan & Simulasi",
    icon: Calculator,
    description: "Live preview komponen aktif dan simulasi estimasi R2/R4 berdasarkan konfigurasi layanan aktif",
  },
] as const;

export const SAMSAT_SECTIONS = [
  {
    id: "biaya-layanan",
    label: "Biaya Layanan (Jasa)",
    shortLabel: "Biaya Jasa",
    icon: Briefcase,
    description: "Tarif jasa standar biro",
  },
  {
    id: "biaya-tambahan",
    label: "Biaya Tambahan",
    shortLabel: "Kurir Antar-Jemput",
    icon: Truck,
    description: "Tarif kurir penjemputan dan pengantaran dokumen ke alamat klien",
  },
  {
    id: "biaya-lainnya",
    label: "Biaya Lainnya (Kustom Wilayah)",
    shortLabel: "Biaya Kustom",
    icon: FileText,
    description: "Biaya operasional tambahan atau komponen khusus wilayah ini",
  },
  {
    id: "ringkasan-tarif",
    label: "Ringkasan Tarif Wilayah",
    shortLabel: "Ringkasan",
    icon: CheckCircle2,
    description: "Rincian total biaya jasa dan kurir aktif wilayah ini",
  },
] as const;

export const SECTIONS = [...GENERAL_SECTIONS, ...SAMSAT_SECTIONS] as const;
export type GeneralSectionId = typeof GENERAL_SECTIONS[number]["id"];
export type SamsatSectionId = typeof SAMSAT_SECTIONS[number]["id"];
export type SectionId = typeof SECTIONS[number]["id"];

export interface VehicleFormulaDraft {
  koefDenda: string;
  pembagiBulan: string;
  kelipatanPembulatan?: string;
  swdklljPokok: string;
  opsenPkbNominal?: string;
  njkbMutasiMasuk?: string;
  njkbMutasiKeluar?: string;
  dendaSwdkllj: string;
  biayaCetakSkp: string;
  adminStnk: string;
  adminTnkb: string;
  components: EstimationComponentRule[];
  generalCostComponents?: GeneralCostComponentConfig[];
  serviceFeeInputSettings?: ServiceFeeInputVisibilityConfig;
  savedIncludesInTotal: Record<string, boolean>;
}

export interface BiayaLainnyaItemDraft {
  id: string;
  label: string;
  nominal: number;
  enabled: boolean;
  includesInTotal: boolean;
  savedIncludesInTotal?: boolean;
}

export interface SamsatFeeDraft {
  wilayah: string;
  biayaJasaLengkap: string;
  jasaLengkapEnabled: boolean;
  jasaLengkapIncludesInTotal: boolean;
  savedJasaLengkapIncludesInTotal: boolean;

  biayaJasaR4: string;
  jasaR4Enabled: boolean;
  biayaJasaR2: string;
  jasaR2Enabled: boolean;

  biayaKhususR4: string;
  khususR4Enabled: boolean;
  biayaKhususR2: string;
  khususR2Enabled: boolean;

  biayaJasaNembak: string;
  jasaNembakEnabled: boolean;
  jasaNembakIncludesInTotal: boolean;
  savedJasaNembakIncludesInTotal: boolean;

  biayaAntarSaja: string;
  biayaJemputSaja: string;
  biayaAntarJemput: string;
  antarJemputEnabled: boolean;
  antarJemputIncludesInTotal: boolean;
  savedAntarJemputIncludesInTotal: boolean;
  antarJemputMode: "Antar & Jemput" | "Antar Saja" | "Jemput Saja";
  tarifStatus: "Standar" | "Khusus";
  operationalTarifStatus: "Standar" | "Khusus";

  nominalSwdkllj: string;
  swdklljEnabled: boolean;
  swdklljIncludesInTotal: boolean;
  savedSwdklljIncludesInTotal: boolean;
  opsenR4Enabled: boolean;
  opsenR2Enabled: boolean;

  biayaLainnya: BiayaLainnyaItemDraft[];

  selectedComponents: Record<string, boolean>;
  selectedComponentsR2: Record<string, boolean>;
  componentIncludesInTotal: Record<string, boolean>;
  componentIncludesInTotalR2: Record<string, boolean>;
  savedComponentIncludesInTotal: Record<string, boolean>;
}

const getCanonicalTemplateRef = (serviceName: string, vehicle: "Mobil" | "Motor") => {
  const tplId = resolveTemplateIdByService(serviceName, vehicle);
  return ALL_DEFAULT_TEMPLATES.find((t) => t.id === tplId) || null;
};

const buildEmptyVehicleDraft = (vehicle: "Mobil" | "Motor"): VehicleFormulaDraft => ({
  koefDenda: "48",
  pembagiBulan: "12",
  kelipatanPembulatan: "1000",
  swdklljPokok: vehicle === "Mobil" ? "143000" : "35000",
  opsenPkbNominal: "0",
  njkbMutasiMasuk: "0",
  njkbMutasiKeluar: "0",
  dendaSwdkllj: vehicle === "Mobil" ? "100000" : "32000",
  biayaCetakSkp: "0",
  adminStnk: vehicle === "Mobil" ? "200000" : "100000",
  adminTnkb: vehicle === "Mobil" ? "100000" : "60000",
  components: [],
  generalCostComponents: resolveTemplateGeneralCostComponents(null),
  savedIncludesInTotal: {},
});

const buildEmptySamsatDraft = (): SamsatFeeDraft => ({
  wilayah: systemSettingsStore.getOperationalDefaults().defaultSamsatWilayah,
  biayaJasaLengkap: "500000",
  jasaLengkapEnabled: true,
  jasaLengkapIncludesInTotal: true,
  savedJasaLengkapIncludesInTotal: true,
  biayaJasaR4: "1500000",
  jasaR4Enabled: true,
  biayaJasaR2: "500000",
  jasaR2Enabled: true,
  biayaKhususR4: "900000",
  khususR4Enabled: false,
  biayaKhususR2: "300000",
  khususR2Enabled: false,
  biayaJasaNembak: "300000",
  jasaNembakEnabled: false,
  jasaNembakIncludesInTotal: true,
  savedJasaNembakIncludesInTotal: true,
  biayaAntarSaja: "30000",
  biayaJemputSaja: "30000",
  biayaAntarJemput: "50000",
  antarJemputEnabled: true,
  antarJemputIncludesInTotal: true,
  savedAntarJemputIncludesInTotal: true,
  antarJemputMode: "Antar & Jemput",
  tarifStatus: "Standar",
  operationalTarifStatus: "Standar",
  nominalSwdkllj: "143000",
  swdklljEnabled: true,
  swdklljIncludesInTotal: true,
  savedSwdklljIncludesInTotal: true,
  opsenR4Enabled: true,
  opsenR2Enabled: true,
  biayaLainnya: [],
  selectedComponents: {},
  selectedComponentsR2: {},
  componentIncludesInTotal: {},
  componentIncludesInTotalR2: {},
  savedComponentIncludesInTotal: {},
});

function parseNonNegativeIntDraft(
  raw: string,
  fieldLabel: string,
  min = 0,
  max?: number
): { value?: number; error?: string } {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || !/^-?\d+$/.test(trimmed)) {
    return { error: `${fieldLabel} harus berupa bilangan bulat yang valid.` };
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < min) {
    return { error: `${fieldLabel} minimal ${min}.` };
  }
  if (typeof max === "number" && parsed > max) {
    return { error: `${fieldLabel} maksimal ${max}.` };
  }
  return { value: parsed };
}

export function buildTemplateFromVehicleDraft(
  baseTemplate: EstimationTemplateConfig,
  draft: VehicleFormulaDraft
): { template?: EstimationTemplateConfig; error?: string } {
  const vehicleLabel = baseTemplate.vehicleType === "Mobil" ? "Mobil (R4)" : "Motor (R2)";

  const koefRaw = Number(String(draft.koefDenda ?? "").trim());
  if (!Number.isFinite(koefRaw) || koefRaw < 0 || koefRaw > 500) {
    return { error: `Koefisien denda (${vehicleLabel}) harus bernilai antara 0% dan 500%.` };
  }

  const pembagiRes = parseNonNegativeIntDraft(draft.pembagiBulan, `Pembagi bulan (${vehicleLabel})`, 1, 60);
  if (pembagiRes.error) return { error: pembagiRes.error };

  const roundingRes = parseNonNegativeIntDraft(
    draft.kelipatanPembulatan ?? String(baseTemplate.kelipatanPembulatan ?? FIXED_ROUNDING_INCREMENT),
    `Kelipatan pembulatan (${vehicleLabel})`,
    1,
    10_000_000
  );
  if (roundingRes.error) return { error: roundingRes.error };
  const resolvedRounding = resolveRoundingIncrement(roundingRes.value, FIXED_ROUNDING_INCREMENT);

  const swdRes = parseNonNegativeIntDraft(draft.swdklljPokok, `SWDKLLJ pokok (${vehicleLabel})`, 0, 50_000_000);
  if (swdRes.error) return { error: swdRes.error };

  const opsenRaw = draft.opsenPkbNominal ?? String(baseTemplate.opsenPkbNominal ?? 0);
  const opsenRes = parseNonNegativeIntDraft(opsenRaw, `OPSEN PKB (${vehicleLabel})`, 0, 50_000_000);
  if (opsenRes.error) return { error: opsenRes.error };

  const dendaSwdRes = parseNonNegativeIntDraft(draft.dendaSwdkllj, `Denda SWDKLLJ (${vehicleLabel})`, 0, 50_000_000);
  if (dendaSwdRes.error) return { error: dendaSwdRes.error };

  const skpRes = parseNonNegativeIntDraft(draft.biayaCetakSkp, `Biaya Proses dan ACC ID (${vehicleLabel})`, 0, 50_000_000);
  if (skpRes.error) return { error: skpRes.error };

  const adminStnkRes = parseNonNegativeIntDraft(draft.adminStnk, `Admin STNK (${vehicleLabel})`, 0, 50_000_000);
  if (adminStnkRes.error) return { error: adminStnkRes.error };

  const adminTnkbRes = parseNonNegativeIntDraft(draft.adminTnkb, `Admin TNKB (${vehicleLabel})`, 0, 50_000_000);
  if (adminTnkbRes.error) return { error: adminTnkbRes.error };

  const koefisienDenda = Number((koefRaw / 100).toFixed(4));
  const mergedComponents = draft.components.map((c) => {
    const numVal = Math.max(0, Math.round(Number(c.defaultValue || 0) || 0));
    const syncedValue =
      c.ruleId === "SWDKLLJ_PAJAK_BARU"
        ? swdRes.value!
        : c.ruleId === "CETAK_SKP" || c.id === "cetak-skp"
          ? skpRes.value!
          : c.ruleId === "ADMIN_STNK"
            ? adminStnkRes.value!
            : c.ruleId === "ADMIN_TNKB"
              ? adminTnkbRes.value!
              : c.ruleId === "OPSEN_PKB" || c.id === "opsen-pkb"
                ? opsenRes.value!
                : numVal;
    return {
      ...c,
      defaultValue: syncedValue,
    };
  });

  const cycleErr = detectTemplateFormulaCycle(mergedComponents);
  if (cycleErr) {
    return { error: `Siklus formula terdeteksi (${vehicleLabel}): ${cycleErr}` };
  }

  for (const c of mergedComponents) {
    if (c.customFormula) {
      const fRes = validateComponentFormulaSpec(c.customFormula, {
        serviceType: baseTemplate.serviceType,
        vehicleType: baseTemplate.vehicleType,
        componentId: c.id,
        componentCategory: c.category,
        allComponents: mergedComponents,
        template: baseTemplate,
      });
      if (!fRes.valid) {
        return { error: `Formula tidak valid pada komponen ${c.name} (${vehicleLabel}): ${fRes.errors[0]}` };
      }
    }
  }

  const jasaComponent = mergedComponents.find((c) => c.category === "JASA");
  const resolvedBiayaJasa =
    jasaComponent && Number.isFinite(Number(jasaComponent.defaultValue))
      ? Math.max(0, Math.round(Number(jasaComponent.defaultValue)))
      : baseTemplate.biayaJasa;

  const rawBuiltTemplate: EstimationTemplateConfig = stripRetiredEstimationTemplateFields({
    ...baseTemplate,
    biayaJasa: resolvedBiayaJasa,
    koefisienDenda,
    pembagiBulan: pembagiRes.value!,
    kelipatanPembulatan: resolvedRounding,
    swdklljPokok: swdRes.value!,
    opsenPkbNominal: opsenRes.value!,
    dendaSwdklljPokok: dendaSwdRes.value!,
    biayaCetakSkp: skpRes.value!,
    adminStnk: adminStnkRes.value!,
    adminTnkb: adminTnkbRes.value!,
    components: mergedComponents,
    ...(draft.serviceFeeInputSettings
      ? { serviceFeeInputSettings: { ...draft.serviceFeeInputSettings } }
      : {}),
    updatedAt: new Date().toISOString(),
  }) as EstimationTemplateConfig;

  const opsenBaseline = Math.max(0, Math.round(Number(baseTemplate.opsenPkbNominal ?? 0) || 0));
  const swdBaseline = Math.max(0, Math.round(Number(baseTemplate.swdklljPokok ?? 0) || 0));
  const stnkBaseline = Math.max(0, Math.round(Number(baseTemplate.adminStnk ?? 0) || 0));
  const tnkbBaseline = Math.max(0, Math.round(Number(baseTemplate.adminTnkb ?? 0) || 0));
  const alignedGeneralCostComponents = Array.isArray(draft.generalCostComponents)
    ? draft.generalCostComponents.map((g) => {
        if (
          g.variableKey === "opsenPkb" &&
          opsenRes.value! !== opsenBaseline &&
          Math.max(0, Math.round(Number(g.defaultValue ?? 0) || 0)) === opsenBaseline
        ) {
          return { ...g, defaultValue: opsenRes.value! };
        }
        if (
          g.variableKey === "swdkllj" &&
          swdRes.value! !== swdBaseline &&
          Math.max(0, Math.round(Number(g.defaultValue ?? 0) || 0)) === swdBaseline
        ) {
          return { ...g, defaultValue: swdRes.value! };
        }
        if (
          g.variableKey === "penerbitanStnk" &&
          baseTemplate.serviceType !== "Tahunan" &&
          adminStnkRes.value! !== stnkBaseline &&
          Math.max(0, Math.round(Number(g.defaultValue ?? 0) || 0)) === stnkBaseline
        ) {
          return { ...g, defaultValue: adminStnkRes.value! };
        }
        if (
          g.variableKey === "penerbitanTnkb" &&
          baseTemplate.serviceType !== "Tahunan" &&
          adminTnkbRes.value! !== tnkbBaseline &&
          Math.max(0, Math.round(Number(g.defaultValue ?? 0) || 0)) === tnkbBaseline
        ) {
          return { ...g, defaultValue: adminTnkbRes.value! };
        }
        return g;
      })
    : undefined;

  const syncedTemplate = alignedGeneralCostComponents
    ? syncGeneralCostComponentsToTemplate(rawBuiltTemplate, alignedGeneralCostComponents)
    : rawBuiltTemplate;
  const finalTemplate = migrateTemplatePercentageModes(syncedTemplate).template;

  return { template: finalTemplate };
}

export interface GeneralRulesSaveDependencies {
  updateTemplateAsync: (template: EstimationTemplateConfig) => Promise<EstimationSaveResult>;
  applyConfigToAllSamsats: (
    serviceIdOrName: string,
    sourceConfig: any,
    options: any,
    overwriteMode: any
  ) => Promise<any>;
  updateNationalDefault?: (pricingItemId: string, updates: Partial<SamsatCostItem>) => Promise<boolean>;
  getNationalItem?: (pricingItemId: string) => SamsatCostItem | undefined;
}

export interface GeneralRulesSaveResult {
  success: boolean;
  shouldCloseModal: boolean;
  mobilResult?: EstimationSaveResult;
  motorResult?: EstimationSaveResult;
  samsatSyncError?: string;
  partialSuccessMessage?: string;
  errorMessage?: string;
  rolledBack?: boolean;
  rollbackErrors?: string[];
}

function cloneTemplateSnapshot(tpl: EstimationTemplateConfig): EstimationTemplateConfig {
  return stripRetiredEstimationTemplateFields({
    ...tpl,
    opsenPkbNominal: tpl.opsenPkbNominal ?? 0,
    adminStnk: tpl.adminStnk ?? 0,
    adminTnkb: tpl.adminTnkb ?? 0,
    components: Array.isArray(tpl.components) ? tpl.components.map((c) => ({ ...c })) : [],
    generalCostComponents: resolveTemplateGeneralCostComponents(tpl),
    ...(tpl.serviceFeeInputSettings ? { serviceFeeInputSettings: { ...tpl.serviceFeeInputSettings } } : {}),
  }) as EstimationTemplateConfig;
}

function extractNationalRestoreUpdates(item: SamsatCostItem): Partial<SamsatCostItem> {
  return {
    basePrice: item.basePrice ?? item.biayaDasar ?? 0,
    biayaDasar: item.biayaDasar ?? item.basePrice ?? 0,
    ...(item.basePriceR2 !== undefined || item.biayaDasarR2 !== undefined
      ? {
          basePriceR2: item.basePriceR2 ?? item.biayaDasarR2 ?? 0,
          biayaDasarR2: item.biayaDasarR2 ?? item.basePriceR2 ?? 0,
        }
      : {}),
    active: item.active !== false && item.isActive !== false,
    isActive: item.isActive !== false && item.active !== false,
    ...(item.activeR2 !== undefined || item.isActiveR2 !== undefined
      ? {
          activeR2: item.activeR2 !== false && item.isActiveR2 !== false,
          isActiveR2: item.isActiveR2 !== false && item.activeR2 !== false,
        }
      : {}),
    vehicleScope: item.vehicleScope || "ALL",
    tipeKendaraan: item.tipeKendaraan || "Mobil & Motor",
    isConfigured: item.isConfigured ?? true,
  };
}

export async function executeGeneralRulesSave(params: {
  currentLayanan: string;
  mobilBaseTemplate: EstimationTemplateConfig;
  motorBaseTemplate: EstimationTemplateConfig;
  mobilDraft: VehicleFormulaDraft;
  motorDraft: VehicleFormulaDraft;
  selectedComponents: Record<string, boolean>;
  selectedComponentsR2?: Record<string, boolean>;
  opsenPkb?: {
    enabled: boolean;
    enabledR2?: boolean;
    nominal?: number;
    nominalR2?: number;
    isGeneralNominalConfigured?: boolean;
  };
  mutasiNationalUpdates?: Array<{ itemId: string; updates: Partial<SamsatCostItem> }>;
  mutasiNationalSnapshots?: Record<string, Partial<SamsatCostItem>>;
  deps: GeneralRulesSaveDependencies;
}): Promise<GeneralRulesSaveResult> {
  const {
    currentLayanan,
    mobilBaseTemplate,
    motorBaseTemplate,
    mobilDraft,
    motorDraft,
    selectedComponents,
    selectedComponentsR2,
    opsenPkb,
    mutasiNationalUpdates,
    mutasiNationalSnapshots,
    deps,
  } = params;

  const mobilBuilt = buildTemplateFromVehicleDraft(mobilBaseTemplate, mobilDraft);
  if (mobilBuilt.error || !mobilBuilt.template) {
    return {
      success: false,
      shouldCloseModal: false,
      rolledBack: false,
      errorMessage: mobilBuilt.error || "Konfigurasi Mobil tidak valid.",
    };
  }

  const motorBuilt = buildTemplateFromVehicleDraft(motorBaseTemplate, motorDraft);
  if (motorBuilt.error || !motorBuilt.template) {
    return {
      success: false,
      shouldCloseModal: false,
      rolledBack: false,
      errorMessage: motorBuilt.error || "Konfigurasi Motor tidak valid.",
    };
  }

  const mobilSnapshot = cloneTemplateSnapshot(mobilBaseTemplate);
  const motorSnapshot = cloneTemplateSnapshot(motorBaseTemplate);
  const nationalSnapshotMap = new Map<string, Partial<SamsatCostItem>>();
  if (Array.isArray(mutasiNationalUpdates)) {
    for (const entry of mutasiNationalUpdates) {
      if (mutasiNationalSnapshots && mutasiNationalSnapshots[entry.itemId]) {
        nationalSnapshotMap.set(entry.itemId, { ...mutasiNationalSnapshots[entry.itemId] });
      } else if (deps.getNationalItem) {
        const existingItem = deps.getNationalItem(entry.itemId);
        if (existingItem) {
          nationalSnapshotMap.set(entry.itemId, extractNationalRestoreUpdates(existingItem));
        }
      }
    }
  }

  const resolvedOpsenPayload = {
    nominal: opsenPkb?.nominal ?? mobilBuilt.template.opsenPkbNominal ?? 0,
    nominalR2: opsenPkb?.nominalR2 ?? motorBuilt.template.opsenPkbNominal ?? 0,
    enabled: opsenPkb?.enabled ?? true,
    enabledR2: opsenPkb?.enabledR2 ?? true,
    isGeneralNominalConfigured: opsenPkb?.isGeneralNominalConfigured ?? true,
  };

  let didSaveMobil = false;
  let didSaveMotor = false;
  const appliedNationalRollbacks: Array<{ itemId: string; restoreUpdates: Partial<SamsatCostItem> }> = [];

  const rollbackCompletedTargets = async (): Promise<string[]> => {
    const rollbackErrors: string[] = [];
    if (deps.updateNationalDefault && appliedNationalRollbacks.length > 0) {
      for (let i = appliedNationalRollbacks.length - 1; i >= 0; i--) {
        const snap = appliedNationalRollbacks[i];
        try {
          const ok = await deps.updateNationalDefault(snap.itemId, snap.restoreUpdates);
          if (ok === false) {
            rollbackErrors.push(`Gagal rollback tarif nasional '${snap.itemId}'.`);
          }
        } catch (rbErr: any) {
          rollbackErrors.push(
            `Gagal rollback tarif nasional '${snap.itemId}': ${rbErr?.message || "Error"}`
          );
        }
      }
    }
    if (didSaveMotor) {
      try {
        const rbMotor = await deps.updateTemplateAsync(motorSnapshot);
        if (!rbMotor.success) {
          rollbackErrors.push(`Gagal rollback template Motor: ${rbMotor.error || "Error"}`);
        }
      } catch (rbErr: any) {
        rollbackErrors.push(`Gagal rollback template Motor: ${rbErr?.message || "Error"}`);
      }
    }
    if (didSaveMobil) {
      try {
        const rbMobil = await deps.updateTemplateAsync(mobilSnapshot);
        if (!rbMobil.success) {
          rollbackErrors.push(`Gagal rollback template Mobil: ${rbMobil.error || "Error"}`);
        }
      } catch (rbErr: any) {
        rollbackErrors.push(`Gagal rollback template Mobil: ${rbErr?.message || "Error"}`);
      }
    }
    return rollbackErrors;
  };

  let mobilResult: EstimationSaveResult;
  try {
    mobilResult = await deps.updateTemplateAsync(mobilBuilt.template);
  } catch (err: any) {
    mobilResult = { success: false, error: err?.message || "Gagal menyimpan template Mobil." };
  }
  if (!mobilResult.success) {
    return {
      success: false,
      shouldCloseModal: false,
      rolledBack: false,
      mobilResult,
      errorMessage: `Gagal menyimpan template Mobil: ${mobilResult.error || "Gagal menyimpan ke server"}. Tidak ada konfigurasi yang diubah.`,
    };
  }
  didSaveMobil = true;

  let motorResult: EstimationSaveResult;
  try {
    motorResult = await deps.updateTemplateAsync(motorBuilt.template);
  } catch (err: any) {
    motorResult = { success: false, error: err?.message || "Gagal menyimpan template Motor." };
  }
  if (!motorResult.success) {
    const rollbackErrors = await rollbackCompletedTargets();
    const msg =
      rollbackErrors.length === 0
        ? `Gagal menyimpan template Motor (${motorResult.error || "Error"}). Seluruh perubahan template Mobil telah di-rollback otomatis agar tidak terjadi konfigurasi parsial.`
        : `Gagal menyimpan template Motor (${motorResult.error || "Error"}) dan rollback menemui kendala: ${rollbackErrors.join("; ")}`;
    return {
      success: false,
      shouldCloseModal: false,
      mobilResult,
      motorResult,
      rolledBack: rollbackErrors.length === 0,
      rollbackErrors,
      errorMessage: msg,
    };
  }
  didSaveMotor = true;

  if (Array.isArray(mutasiNationalUpdates) && mutasiNationalUpdates.length > 0 && deps.updateNationalDefault) {
    try {
      for (const entry of mutasiNationalUpdates) {
        const ok = await deps.updateNationalDefault(entry.itemId, entry.updates);
        if (ok === false) {
          throw new Error(`Pembaruan tarif nasional '${entry.itemId}' ditolak oleh server.`);
        }
        const snap = nationalSnapshotMap.get(entry.itemId);
        if (snap) {
          appliedNationalRollbacks.push({ itemId: entry.itemId, restoreUpdates: snap });
        }
      }
    } catch (err) {
      const natErr =
        err instanceof Error ? err.message : "Gagal memperbarui tarif komponen Mutasi standar nasional";
      const rollbackErrors = await rollbackCompletedTargets();
      return {
        success: false,
        shouldCloseModal: false,
        mobilResult,
        motorResult,
        rolledBack: rollbackErrors.length === 0,
        rollbackErrors,
        errorMessage:
          rollbackErrors.length === 0
            ? `Pembaruan tarif komponen Mutasi gagal (${natErr}). Seluruh perubahan sebelumnya telah di-rollback otomatis.`
            : `Pembaruan tarif komponen Mutasi gagal (${natErr}); kendala rollback: ${rollbackErrors.join("; ")}`,
      };
    }
  }

  try {
    await deps.applyConfigToAllSamsats(
      currentLayanan,
      {
        biayaJasaLengkap: 0,
        jasaLengkapEnabled: true,
        biayaJasaNembak: 0,
        jasaNembakEnabled: false,
        biayaAntarJemput: 0,
        antarJemputEnabled: true,
        opsenPkb: resolvedOpsenPayload,
        components: selectedComponents,
        ...(selectedComponentsR2 ? { componentsR2: selectedComponentsR2 } : {}),
      },
      {
        applyBiayaLayanan: false,
        applyBiayaTambahan: false,
        applyKomponenSamsat: true,
        applyBiayaLainnya: false,
        applyAturanEstimasi: true,
      },
      "PRESERVE_EXISTING_CUSTOM"
    );
  } catch (err) {
    const samsatErr =
      err instanceof Error ? err.message : "Gagal menyinkronkan komponen ke seluruh Samsat";
    const rollbackErrors = await rollbackCompletedTargets();
    return {
      success: false,
      shouldCloseModal: false,
      mobilResult,
      motorResult,
      samsatSyncError: samsatErr,
      rolledBack: rollbackErrors.length === 0,
      rollbackErrors,
      errorMessage:
        rollbackErrors.length === 0
          ? `Sinkronisasi ke seluruh Samsat gagal (${samsatErr}). Seluruh perubahan template dan tarif Mutasi telah di-rollback otomatis.`
          : `Sinkronisasi ke seluruh Samsat gagal (${samsatErr}); kendala rollback: ${rollbackErrors.join("; ")}`,
    };
  }

  return {
    success: true,
    shouldCloseModal: true,
    mobilResult,
    motorResult,
    rolledBack: false,
  };
}

export function findSummaryComponentRule(
  components: EstimationComponentRule[],
  kind: "SWDKLLJ_POKOK" | "CETAK_SKP" | "ADMIN_STNK" | "ADMIN_TNKB"
): EstimationComponentRule | undefined {
  if (kind === "SWDKLLJ_POKOK") {
    return components.find(
      (c) =>
        c.ruleId === "SWDKLLJ_PAJAK_BARU" ||
        c.id === "swdkllj-pajak-baru" ||
        c.id === "swdkllj-baru" ||
        c.id === "swdkllj-masuk"
    );
  }
  if (kind === "CETAK_SKP") {
    return components.find((c) => c.ruleId === "CETAK_SKP" || c.id === "cetak-skp");
  }
  if (kind === "ADMIN_STNK") {
    return components.find((c) => c.ruleId === "ADMIN_STNK" || c.id === "admin-stnk");
  }
  return components.find((c) => c.ruleId === "ADMIN_TNKB" || c.id === "admin-tnkb");
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Component — Workspace Opsi D V9 Full Page
// ─────────────────────────────────────────────────────────────────────────────

export function BiayaLayanan() {
  usePricingStore();
  const { operationalDefaults, getApprovedRegionalRule, regionalRules, updateRegionalRule } =
    useSystemSettings();
  const estStore = useEstimationStore();
  const [estVersion, setEstVersion] = useState(0);
  useEffect(() => {
    return estimationStore.subscribe(() => setEstVersion((v) => v + 1));
  }, []);
  const pricingVersion = pricingStore.getVersion();
  const isPricingLoading = pricingStore.isLoading();
  const pricingError = pricingStore.getError();
  const allTemplates = useMemo(() => estStore.getAllTemplates(), [estVersion]);

  const {
    services: masterServices,
    hasSynced: hasServicesSynced,
    isLoading: isServicesLoading,
    error: servicesError,
    refreshServices,
  } = useServiceStore();

  const catalogServices = useMemo(
    () => buildBiayaLayananCatalogFromServices(masterServices),
    [masterServices]
  );
  const biayaData = useMemo(() => pricingStore.getBiayaLayananRows(), [pricingVersion]);

  const { service } = useParams<{ service?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { requestNavigate, setNavigationGuard } = useNavigationGuard();

  useEffect(() => {
    if (
      permissionStore.getSessionAuthStatus() === "authenticated" &&
      !hasServicesSynced &&
      !isServicesLoading &&
      !servicesError
    ) {
      void refreshServices();
    }
  }, [hasServicesSynced, isServicesLoading, servicesError, refreshServices]);

  const pathService = location.pathname.replace(/^\/master-data\/biaya-layanan\/?/, "").split("/")[0];
  const rawService = service || pathService;
  const isCatalogView = !rawService;
  const activeServiceKey = rawService
    ? BIAYA_LAYANAN_ALIAS_MAP[rawService] || rawService
    : "";

  useEffect(() => {
    if (!rawService) return;
    if (BIAYA_LAYANAN_ALIAS_MAP[rawService]) {
      navigate(`/master-data/biaya-layanan/${BIAYA_LAYANAN_ALIAS_MAP[rawService]}${location.search}`, {
        replace: true,
      });
    }
  }, [rawService, location.search, navigate]);

  const activeService = useMemo(
    () => (activeServiceKey ? catalogServices.find((s) => s.key === activeServiceKey) || null : null),
    [catalogServices, activeServiceKey]
  );

  const getCurrentLayanan = () => activeService?.dbLayanan || "";

  const handleRequestOpenService = (val: string) => {
    const canonicalKey = BIAYA_LAYANAN_ALIAS_MAP[val] || val;
    const targetPath = `/master-data/biaya-layanan/${canonicalKey}`;
    if (typeof requestNavigate === "function") {
      requestNavigate(targetPath);
    } else {
      navigate(targetPath);
    }
  };

  const handleRequestBackToCatalog = () => {
    const targetPath = "/master-data/biaya-layanan";
    if (typeof requestNavigate === "function") {
      requestNavigate(targetPath);
    } else {
      navigate(targetPath);
    }
  };

  // Workspace Shell States — Read/Edit Mode per Category + Slim Right Live Preview Icon Rail (collapsed by default)
  const [workspaceNav, setWorkspaceNav] = useState<WorkspaceNavId>("A");
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [editingCategories, setEditingCategories] = useState<
    Record<EditableWorkspaceCategoryId, boolean>
  >({
    A: false,
    B: false,
    C: false,
    D: false,
    E: false,
    TJOP: false,
  });
  const [persistedGeneral, setPersistedGeneral] = useState<
    GeneralWorkspaceSnapshot<VehicleFormulaDraft> | null
  >(null);
  const [persistedStdDraft, setPersistedStdDraft] = useState<RegionalStandardDraft>({
    biayaJasaR2: "0",
    biayaJasaR4: "0",
    biayaAntarSaja: "0",
    biayaJemputSaja: "0",
    biayaAntarJemput: "0",
  });
  const [persistedSamsatDraft, setPersistedSamsatDraft] = useState<SamsatFeeDraft>(
    buildEmptySamsatDraft()
  );
  const [preEditSnapshots, setPreEditSnapshots] = useState<
    Partial<
      Record<
        EditableWorkspaceCategoryId,
        {
          general?: GeneralWorkspaceSnapshot<VehicleFormulaDraft>;
          std?: RegionalStandardDraft;
          samsat?: SamsatFeeDraft;
        }
      >
    >
  >({});
  const [pendingNavTarget, setPendingNavTarget] = useState<
    { type: "NAV"; nav: WorkspaceNavId } | { type: "SAMSAT_ROW"; row: any } | null
  >(null);
  const [isCategorySwitchSaving, setIsCategorySwitchSaving] = useState(false);

  // Filters & Pagination (Tarif Jasa & Biaya Operasional)
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedProvinsi, setSelectedProvinsi] = useState("all");
  const [selectedKabKota, setSelectedKabKota] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "standar" | "khusus">("all");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 25;

  // Draft & Modal States
  const [selectedItem, setSelectedItem] = useState<any>(null);
  const [samsatDraft, setSamsatDraft] = useState<SamsatFeeDraft>(buildEmptySamsatDraft());
  const [vehicleDrafts, setVehicleDrafts] = useState<Record<"Mobil" | "Motor", VehicleFormulaDraft>>({
    Mobil: buildEmptyVehicleDraft("Mobil"),
    Motor: buildEmptyVehicleDraft("Motor"),
  });
  const [mutasiPricesDraft, setMutasiPricesDraft] = useState<Record<string, { r2?: string; r4?: string }>>({});
  const [initialGeneralSnapshot, setInitialGeneralSnapshot] = useState<string>("");

  const [isSavingGeneralRules, setIsSavingGeneralRules] = useState(false);
  const [generalRulesSaveError, setGeneralRulesSaveError] = useState<string | null>(null);
  const [isSavingSamsat, setIsSavingSamsat] = useState(false);

  // Formula Editor Modal
  const [formulaModalTarget, setFormulaModalTarget] = useState<{
    componentId: string;
  } | null>(null);

  // Set Tarif Standar & Scoped Bulk Apply Modal
  const [stdDraft, setStdDraft] = useState({
    biayaJasaR2: "0",
    biayaJasaR4: "0",
    biayaAntarSaja: "0",
    biayaJemputSaja: "0",
    biayaAntarJemput: "0",
  });
  const [isSavingStandard, setIsSavingStandard] = useState(false);
  const [isApplyAllDialogOpen, setIsApplyAllDialogOpen] = useState(false);
  const [applyAllPolicy, setApplyAllPolicy] = useState<"PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL">("PRESERVE_EXISTING_CUSTOM");
  const [isApplyingAll, setIsApplyingAll] = useState(false);
  const [bulkFields, setBulkFields] = useState<BulkFieldSelectionState>({
    selected: {
      jasaR2: false,
      jasaR4: false,
      antarSaja: false,
      jemputSaja: false,
      antarJemput: false,
    },
    values: {
      jasaR2: "0",
      jasaR4: "0",
      antarSaja: "0",
      jemputSaja: "0",
      antarJemput: "0",
    },
  });
  const [bulkRegionLevel, setBulkRegionLevel] = useState<RegionalBulkScopeLevel>("ALL");
  const [bulkRegionProvinsi, setBulkRegionProvinsi] = useState<string>("");
  const [bulkRegionKabKota, setBulkRegionKabKota] = useState<string>("");
  const [bulkRegionSamsatIds, setBulkRegionSamsatIds] = useState<string[]>([]);

  // Live Preview & Simulasi State (pure sandbox, never mutates saved config)
  const defaultSimTodayIso = useMemo(() => getCanonicalWibTodayString(), []);
  const [simVehicle, setSimVehicle] = useState<"Motor" | "Mobil">("Motor");
  const [simPkbRaw, setSimPkbRaw] = useState<string>("1200000");
  const [simPkbExpiryDate, setSimPkbExpiryDate] = useState<string>(defaultSimTodayIso);
  const [simStnkExpiryDate, setSimStnkExpiryDate] = useState<string>(defaultSimTodayIso);
  const [simProgram, setSimProgram] = useState<ProgramSamsat>("NORMAL");
  const [simNjkbRaw, setSimNjkbRaw] = useState<string>("150000000");
  const [simDeliveryMode, setSimDeliveryMode] = useState<SimDeliveryMode>("Antar & Jemput");
  const [simFreeBbn, setSimFreeBbn] = useState(false);
  const [simSamsatAsalId, setSimSamsatAsalId] = useState<string>("");
  const [simSamsatTujuanId, setSimSamsatTujuanId] = useState<string>("");
  const [simGeneralManualValues, setSimGeneralManualValues] = useState<
    Partial<Record<EstimationGeneralVariableKey, string>>
  >({});

  const [regionalOpsenDraft, setRegionalOpsenDraft] = useState<Record<string, RegionalOpsenDraftEntry>>({});
  const [persistedRegionalOpsenDraft, setPersistedRegionalOpsenDraft] = useState<
    Record<string, RegionalOpsenDraftEntry>
  >({});

  useEffect(() => {
    if (permissionStore.getSessionAuthStatus() === "authenticated" && !systemSettingsStore.hasSynced()) {
      void systemSettingsStore.refresh();
    }
  }, []);

  const buildRegionalOpsenMap = useCallback(
    (rulesList: typeof regionalRules): Record<string, RegionalOpsenDraftEntry> => {
      const next: Record<string, RegionalOpsenDraftEntry> = {};
      for (const r of rulesList) {
        next[r.id] = {
          opsenPkbPct:
            r.opsenPkbMultiplier !== null && r.opsenPkbMultiplier !== undefined
              ? String(Number((Number(r.opsenPkbMultiplier) * 100).toFixed(4)))
              : "",
          opsenBbnkbPct:
            r.opsenBbnkbMultiplier !== null && r.opsenBbnkbMultiplier !== undefined
              ? String(Number((Number(r.opsenBbnkbMultiplier) * 100).toFixed(4)))
              : "",
        };
      }
      return next;
    },
    []
  );

  const isRegionalOpsenDirty = useMemo(() => {
    const keys = new Set([
      ...Object.keys(regionalOpsenDraft),
      ...Object.keys(persistedRegionalOpsenDraft),
    ]);
    for (const id of keys) {
      const a = regionalOpsenDraft[id] || { opsenPkbPct: "", opsenBbnkbPct: "" };
      const b = persistedRegionalOpsenDraft[id] || { opsenPkbPct: "", opsenBbnkbPct: "" };
      if (a.opsenPkbPct.trim() !== b.opsenPkbPct.trim() || a.opsenBbnkbPct.trim() !== b.opsenBbnkbPct.trim()) {
        return true;
      }
    }
    return false;
  }, [regionalOpsenDraft, persistedRegionalOpsenDraft]);

  useEffect(() => {
    const baseline = buildRegionalOpsenMap(regionalRules);
    setPersistedRegionalOpsenDraft(baseline);
    if (!editingCategories.A) {
      setRegionalOpsenDraft(baseline);
    }
  }, [regionalRules, editingCategories.A, buildRegionalOpsenMap]);

  const handleUpdateRegionalOpsenPct = (
    ruleId: string,
    field: "opsenPkbPct" | "opsenBbnkbPct",
    value: string
  ) => {
    setRegionalOpsenDraft((prev) => {
      const existing = prev[ruleId] || persistedRegionalOpsenDraft[ruleId] || { opsenPkbPct: "", opsenBbnkbPct: "" };
      return {
        ...prev,
        [ruleId]: { ...existing, [field]: value },
      };
    });
  };

  // Regional Metadata Maps
  const wilayahToProvinsiMap = useMemo(() => {
    const map = new Map<string, string>();
    pricingStore.getSamsats().forEach((s) => {
      if (s.nama_provinsi) {
        map.set(s.wilayah.toLowerCase().trim(), s.nama_provinsi);
        map.set(s.name.toLowerCase().trim(), s.nama_provinsi);
        map.set(s.id.toLowerCase().trim(), s.nama_provinsi);
      }
    });
    return map;
  }, [pricingVersion]);

  const wilayahToKabKotaMap = useMemo(() => {
    const map = new Map<string, { kode: string; nama: string }>();
    const adminByCode = new Map<string, string>();
    pricingStore.getWilayahAdministratifList().forEach((w) => {
      adminByCode.set(w.kode_kabupaten_kota, w.nama_kabupaten_kota);
    });
    pricingStore.getSamsats().forEach((s) => {
      if (s.id === "-" || s.id === "__STANDARD__") return;
      const kode = s.kode_kabupaten_kota || "";
      const nama = s.nama_kabupaten_kota || (kode ? adminByCode.get(kode) : undefined) || "";
      if (nama || kode) {
        const entry = { kode, nama: nama || s.wilayah };
        map.set(s.id.toLowerCase().trim(), entry);
        map.set(s.wilayah.toLowerCase().trim(), entry);
        map.set(s.name.toLowerCase().trim(), entry);
      }
    });
    return map;
  }, [pricingVersion]);

  const validSamsatOptions = useMemo(
    () =>
      pricingStore
        .getSamsats()
        .filter((s) => s.id !== "-" && s.id !== "__STANDARD__" && s.status_aktif !== false)
        .sort((a, b) => a.wilayah.localeCompare(b.wilayah, "id", { sensitivity: "base" })),
    [pricingVersion]
  );

  const kabKotaFilterOptions = useMemo(() => {
    const seen = new Map<string, string>();
    const provTarget = selectedProvinsi.toLowerCase();
    for (const s of validSamsatOptions) {
      if (selectedProvinsi !== "all" && selectedProvinsi !== "unmapped") {
        if ((s.nama_provinsi || "").toLowerCase() !== provTarget) continue;
      } else if (selectedProvinsi === "unmapped") {
        if (s.nama_provinsi && s.nama_provinsi !== "-" && s.nama_provinsi !== "Belum Terpetakan") continue;
      }
      const kEntry = wilayahToKabKotaMap.get(s.id.toLowerCase().trim());
      if (kEntry?.nama) {
        seen.set(kEntry.nama, kEntry.nama);
      }
    }
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b, "id", { sensitivity: "base" }));
  }, [validSamsatOptions, selectedProvinsi, wilayahToKabKotaMap]);

  const allKabKotaOptions = useMemo(() => {
    const names = new Set<string>();
    const provTarget = bulkRegionProvinsi.trim().toLowerCase();
    validSamsatOptions.forEach((s) => {
      if (provTarget && (s.nama_provinsi || "").toLowerCase() !== provTarget) return;
      const kName = s.nama_kabupaten_kota || wilayahToKabKotaMap.get(s.id.toLowerCase())?.nama || "";
      if (kName) names.add(kName);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b, "id", { sensitivity: "base" }));
  }, [validSamsatOptions, bulkRegionProvinsi, wilayahToKabKotaMap]);

  // Build initial drafts cleanly
  const buildVehicleDraft = (serviceName: string, vehicle: "Mobil" | "Motor"): VehicleFormulaDraft => {
    const tplId = resolveTemplateIdByService(serviceName, vehicle);
    const tpl = estimationStore.getTemplate(tplId);
    const refTpl = getCanonicalTemplateRef(serviceName, vehicle);

    const koefDenda = tpl
      ? (tpl.koefisienDenda <= 1 ? Math.round(tpl.koefisienDenda * 100) : tpl.koefisienDenda).toString()
      : (refTpl ? Math.round(refTpl.koefisienDenda <= 1 ? refTpl.koefisienDenda * 100 : refTpl.koefisienDenda).toString() : "48");

    const pembagiBulan = (tpl?.pembagiBulan ?? refTpl?.pembagiBulan ?? 12).toString();
    const kelipatanPembulatan = (tpl?.kelipatanPembulatan ?? refTpl?.kelipatanPembulatan ?? 1000).toString();
    const swdklljPokok = (tpl?.swdklljPokok ?? refTpl?.swdklljPokok ?? (vehicle === "Mobil" ? 143000 : 35000)).toString();
    const opsenPkbNominal = (tpl?.opsenPkbNominal ?? refTpl?.opsenPkbNominal ?? 0).toString();
    const njkbMutasiMasuk = (tpl?.njkbMutasiMasuk ?? refTpl?.njkbMutasiMasuk ?? 0).toString();
    const njkbMutasiKeluar = (tpl?.njkbMutasiKeluar ?? refTpl?.njkbMutasiKeluar ?? 0).toString();
    const dendaSwdkllj = (tpl?.dendaSwdklljPokok ?? refTpl?.dendaSwdklljPokok ?? (vehicle === "Mobil" ? 100000 : 32000)).toString();
    const skpCompDefault =
      tpl?.components?.find((c) => c.id === "cetak-skp" || c.ruleId === "CETAK_SKP")?.defaultValue;
    const biayaCetakSkp = (
      tpl?.biayaCetakSkp !== undefined &&
      tpl?.biayaCetakSkp !== null &&
      Number.isFinite(Number(tpl.biayaCetakSkp))
        ? Number(tpl.biayaCetakSkp)
        : skpCompDefault !== undefined && Number.isFinite(Number(skpCompDefault))
          ? Number(skpCompDefault)
          : (refTpl?.biayaCetakSkp ?? 0)
    ).toString();
    const stnkCompDefault =
      tpl?.components?.find((c) => c.id === "admin-stnk")?.defaultValue ??
      refTpl?.components?.find((c) => c.id === "admin-stnk")?.defaultValue;
    const tnkbCompDefault =
      tpl?.components?.find((c) => c.id === "admin-tnkb")?.defaultValue ??
      refTpl?.components?.find((c) => c.id === "admin-tnkb")?.defaultValue;
    const adminStnk = (
      tpl?.adminStnk ??
      refTpl?.adminStnk ??
      (hasAdminStnkTnkb(serviceName)
        ? (stnkCompDefault && stnkCompDefault > 0 ? stnkCompDefault : vehicle === "Mobil" ? 200000 : 100000)
        : 0)
    ).toString();
    const adminTnkb = (
      tpl?.adminTnkb ??
      refTpl?.adminTnkb ??
      (hasAdminStnkTnkb(serviceName)
        ? (tnkbCompDefault && tnkbCompDefault > 0 ? tnkbCompDefault : vehicle === "Mobil" ? 100000 : 60000)
        : 0)
    ).toString();

    const components = (tpl?.components || refTpl?.components || []).map((c) => ({
      ...c,
      description: sanitizeComponentDescription(c.description),
    }));
    const generalCostComponents = resolveTemplateGeneralCostComponents(tpl || refTpl);
    const savedIncludesInTotal: Record<string, boolean> = {};
    components.forEach((c) => {
      savedIncludesInTotal[c.id] = c.includesInTotal ?? true;
    });

    return {
      koefDenda,
      pembagiBulan,
      kelipatanPembulatan,
      swdklljPokok,
      opsenPkbNominal,
      njkbMutasiMasuk,
      njkbMutasiKeluar,
      dendaSwdkllj,
      biayaCetakSkp,
      adminStnk,
      adminTnkb,
      components,
      generalCostComponents,
      serviceFeeInputSettings: tpl?.serviceFeeInputSettings ? { ...tpl.serviceFeeInputSettings } : undefined,
      savedIncludesInTotal,
    };
  };

  const buildSamsatDraft = (item: any): SamsatFeeDraft => {
    const serviceId = item.serviceId ? resolveServiceId(String(item.serviceId)) : resolveServiceId(item.layanan);
    const samsatId = item.samsatId ? resolveSamsatId(String(item.samsatId)) : resolveSamsatId(item.wilayah);
    const config = pricingStore.getServiceFeeConfig(serviceId, samsatId);
    const dynStd = pricingStore.getServiceStandard(serviceId);

    const defaultMobilJasa = dynStd?.biayaJasaR4 ?? getStandardJasa(item.layanan, "Mobil");
    const defaultMotorJasa = dynStd?.biayaJasaR2 ?? getStandardJasa(item.layanan, "Motor");

    const jasaR4Nom = (config?.biayaJasaR4 ?? item.biayaJasaR4 ?? defaultMobilJasa).toString();
    const jasaR4En = config?.jasaR4Enabled ?? item.jasaR4Enabled ?? true;
    const jasaR2Nom = (config?.biayaJasaR2 ?? item.biayaJasaR2 ?? defaultMotorJasa).toString();
    const jasaR2En = config?.jasaR2Enabled ?? item.jasaR2Enabled ?? true;

    const khususR4Nom = (config?.biayaKhususR4 ?? item.biayaKhususR4 ?? Math.round(Number(jasaR4Nom) * 0.6)).toString();
    const khususR4En = config?.khususR4Enabled ?? item.khususR4Enabled ?? false;
    const khususR2Nom = (config?.biayaKhususR2 ?? item.biayaKhususR2 ?? Math.round(Number(jasaR2Nom) * 0.6)).toString();
    const khususR2En = config?.khususR2Enabled ?? item.khususR2Enabled ?? false;

    const jasaLengkapNom = (config?.jasaLengkap?.nominal ?? item.biayaJasaLengkap ?? item.biayaJasa ?? jasaR4Nom).toString();
    const jasaLengkapEn = config?.jasaLengkap?.enabled ?? item.jasaLengkapEnabled ?? true;
    const jasaNembakNom = (config?.biayaPengurusanKhusus?.nominal ?? config?.jasaNembak?.nominal ?? item.biayaPengurusanKhusus ?? item.biayaJasaNembak ?? khususR4Nom).toString();
    const jasaNembakEn = config?.biayaPengurusanKhusus?.enabled ?? config?.jasaNembak?.enabled ?? item.pengurusanKhususEnabled ?? item.jasaNembakEnabled ?? false;

    const antarJemputNom = (config?.biayaAntarJemput ?? item.biayaAntarJemput ?? dynStd?.biayaAntarJemput ?? 50000).toString();
    const antarSajaNom = (config?.biayaAntarSaja ?? item.biayaAntarSaja ?? config?.biayaAntarJemput ?? item.biayaAntarJemput ?? dynStd?.biayaAntarSaja ?? 30000).toString();
    const jemputSajaNom = (config?.biayaJemputSaja ?? item.biayaJemputSaja ?? config?.biayaAntarJemput ?? item.biayaAntarJemput ?? dynStd?.biayaJemputSaja ?? 30000).toString();

    const opsenCfg = config?.opsenPkb ?? item.opsenPkb;
    const swdCfg = config?.swdkllj ?? item.swdkllj;

    const selectedComponents: Record<string, boolean> = {};
    const selectedComponentsR2: Record<string, boolean> = {};
    const componentIncludesInTotal: Record<string, boolean> = {};
    const componentIncludesInTotalR2: Record<string, boolean> = {};
    const savedComponentIncludesInTotal: Record<string, boolean> = {};

    const masterItems = pricingStore
      .getNationalPricingItems()
      .filter((c) => getNationalActiveForVehicle(c, "Mobil") || getNationalActiveForVehicle(c, "Motor"));
    const configComponents = Array.isArray(config?.components) ? config.components : [];
    masterItems.forEach((c) => {
      const found = configComponents.find((sc) => sc.pricingItemId === c.id);
      selectedComponents[c.id] = isServiceComponentEnabledForVehicle(found, "Mobil");
      selectedComponentsR2[c.id] = isServiceComponentEnabledForVehicle(found, "Motor");
      componentIncludesInTotal[c.id] = true;
      componentIncludesInTotalR2[c.id] = true;
      savedComponentIncludesInTotal[c.id] = true;
    });

    return {
      wilayah: item.wilayah,
      biayaJasaLengkap: jasaLengkapNom,
      jasaLengkapEnabled: jasaLengkapEn,
      jasaLengkapIncludesInTotal: true,
      savedJasaLengkapIncludesInTotal: true,
      biayaJasaR4: jasaR4Nom,
      jasaR4Enabled: jasaR4En,
      biayaJasaR2: jasaR2Nom,
      jasaR2Enabled: jasaR2En,
      biayaKhususR4: khususR4Nom,
      khususR4Enabled: khususR4En,
      biayaKhususR2: khususR2Nom,
      khususR2Enabled: khususR2En,
      biayaJasaNembak: jasaNembakNom,
      jasaNembakEnabled: jasaNembakEn,
      jasaNembakIncludesInTotal: true,
      savedJasaNembakIncludesInTotal: true,
      biayaAntarSaja: antarSajaNom,
      biayaJemputSaja: jemputSajaNom,
      biayaAntarJemput: antarJemputNom,
      antarJemputEnabled: config?.antarJemputEnabled ?? item.antarJemputEnabled ?? true,
      antarJemputIncludesInTotal: true,
      savedAntarJemputIncludesInTotal: true,
      antarJemputMode: (config?.antarJemputMode || item.antarJemputMode || "Antar & Jemput") as "Antar & Jemput" | "Antar Saja" | "Jemput Saja",
      tarifStatus: config?.tarifStatus === "Khusus" || item.tarifStatus === "Khusus" || isRowTarifJasaCustom(item) ? "Khusus" : "Standar",
      operationalTarifStatus: config?.operationalTarifStatus === "Khusus" || item.operationalTarifStatus === "Khusus" || isRowOperationalCustom(item) ? "Khusus" : "Standar",
      nominalSwdkllj: (swdCfg?.nominal ?? 0).toString(),
      swdklljEnabled: swdCfg?.enabled ?? true,
      opsenR4Enabled: opsenCfg ? isOpsenEnabledForVehicle(opsenCfg, "Mobil", true) : true,
      opsenR2Enabled: opsenCfg ? isOpsenEnabledForVehicle(opsenCfg, "Motor", true) : true,
      swdklljIncludesInTotal: true,
      savedSwdklljIncludesInTotal: true,
      biayaLainnya: (config?.biayaLainnya || item.biayaLainnya || []).map((b: any) => ({
        id: b.id,
        label: b.label || "",
        nominal: b.nominal || 0,
        enabled: b.enabled ?? true,
        includesInTotal: b.includesInTotal ?? true,
        savedIncludesInTotal: b.includesInTotal ?? true,
      })),
      selectedComponents,
      selectedComponentsR2,
      componentIncludesInTotal,
      componentIncludesInTotalR2,
      savedComponentIncludesInTotal,
    };
  };

  // Load workspace drafts when active service or underlying store data updates
  const loadWorkspaceDraftsForService = (layanan: string, preferredRow?: any) => {
    if (!layanan) return;
    setGeneralRulesSaveError(null);
    setMutasiPricesDraft({});

    const mobilDraft = buildVehicleDraft(layanan, "Mobil");
    const motorDraft = buildVehicleDraft(layanan, "Motor");

    const serviceId = resolveServiceId(layanan);
    const serviceConfigs = pricingStore.getAllServiceConfigsForService
      ? pricingStore.getAllServiceConfigsForService(serviceId)
      : [];
    const defaultSamsatId = operationalDefaults.defaultSamsatId || "samsat-jakarta-timur";
    const defaultWilayah = operationalDefaults.defaultSamsatWilayah || "Jakarta Timur";
    const matchingRow =
      preferredRow ||
      biayaData.find(
        (r) =>
          r.layanan === layanan &&
          (r.samsatId === defaultSamsatId ||
            (r.wilayah || "").trim().toLowerCase() === defaultWilayah.trim().toLowerCase())
      ) ||
      biayaData.find((r) => r.layanan === layanan || resolveServiceId(r.serviceId || r.layanan) === serviceId);
    const refRow = matchingRow || {
      id: `${serviceId}:${defaultSamsatId}`,
      serviceId,
      samsatId: defaultSamsatId,
      wilayah: defaultWilayah,
      layanan,
    };
    setSelectedItem(refRow);

    const sDraft = buildSamsatDraft(refRow);
    const sampleWithOpsen = serviceConfigs.find((c) => c.opsenPkb);
    if (sampleWithOpsen?.opsenPkb) {
      const cfg = sampleWithOpsen.opsenPkb;
      if (cfg.isGeneralNominalConfigured || cfg.nominalR2 !== undefined) {
        if (mobilDraft.opsenPkbNominal === undefined || String(mobilDraft.opsenPkbNominal).trim() === "") {
          const cfgR4 = resolveOpsenNominalForVehicle(cfg, "Mobil", 0);
          if (cfgR4 > 0) {
            mobilDraft.opsenPkbNominal = String(cfgR4);
            mobilDraft.generalCostComponents = mobilDraft.generalCostComponents?.map((g) =>
              g.variableKey === "opsenPkb" ? { ...g, defaultValue: cfgR4 } : g
            );
          }
        }
        if (motorDraft.opsenPkbNominal === undefined || String(motorDraft.opsenPkbNominal).trim() === "") {
          const cfgR2 = resolveOpsenNominalForVehicle(cfg, "Motor", 0);
          if (cfgR2 > 0) {
            motorDraft.opsenPkbNominal = String(cfgR2);
            motorDraft.generalCostComponents = motorDraft.generalCostComponents?.map((g) =>
              g.variableKey === "opsenPkb" ? { ...g, defaultValue: cfgR2 } : g
            );
          }
        }
      }
    }

    const mobilOpsenGen = mobilDraft.generalCostComponents?.find((g) => g.variableKey === "opsenPkb");
    sDraft.opsenR4Enabled = mobilOpsenGen
      ? mobilOpsenGen.isActive
      : mobilDraft.components.find((c) => c.id === "opsen-pkb")?.isActive ?? true;

    const motorOpsenGen = motorDraft.generalCostComponents?.find((g) => g.variableKey === "opsenPkb");
    sDraft.opsenR2Enabled = motorOpsenGen
      ? motorOpsenGen.isActive
      : motorDraft.components.find((c) => c.id === "opsen-pkb")?.isActive ?? true;

    if (serviceConfigs.length > 0) {
      const sampleWithComps = serviceConfigs.find((c) => Array.isArray(c.components) && c.components.length > 0);
      if (sampleWithComps) {
        const syncedR4 = { ...sDraft.selectedComponents };
        const syncedR2 = { ...sDraft.selectedComponentsR2 };
        pricingStore
          .getNationalPricingItems()
          .filter((item) => getNationalActiveForVehicle(item, "Mobil") || getNationalActiveForVehicle(item, "Motor"))
          .forEach((item) => {
            const found = sampleWithComps.components.find((sc) => sc.pricingItemId === item.id);
            if (found) {
              syncedR4[item.id] = isServiceComponentEnabledForVehicle(found, "Mobil");
              syncedR2[item.id] = isServiceComponentEnabledForVehicle(found, "Motor");
            }
          });
        sDraft.selectedComponents = syncedR4;
        sDraft.selectedComponentsR2 = syncedR2;
      }
    }

    const baselineSnap = cloneGeneralSnapshot({
      Mobil: mobilDraft,
      Motor: motorDraft,
      selectedComponents: sDraft.selectedComponents,
      selectedComponentsR2: sDraft.selectedComponentsR2,
      mutasiPrices: {},
    });
    const dynStd = pricingStore.getServiceStandard(layanan);
    const baselineStd: RegionalStandardDraft = {
      biayaJasaR2: String(dynStd.biayaJasaR2 ?? 0),
      biayaJasaR4: String(dynStd.biayaJasaR4 ?? 0),
      biayaAntarSaja: String(dynStd.biayaAntarSaja ?? 0),
      biayaJemputSaja: String(dynStd.biayaJemputSaja ?? 0),
      biayaAntarJemput: String(dynStd.biayaAntarJemput ?? 0),
    };

    setVehicleDrafts({ Mobil: mobilDraft, Motor: motorDraft });
    setSamsatDraft(sDraft);
    setPersistedGeneral(baselineSnap);
    setPersistedStdDraft(baselineStd);
    setStdDraft(baselineStd);
    setPersistedSamsatDraft(JSON.parse(JSON.stringify(sDraft)));
    setPreEditSnapshots({});
    setInitialGeneralSnapshot(JSON.stringify(baselineSnap));
  };

  const loadedServiceKeyRef = useRef<string>("");
  const isDirtyGeneralRef = useRef<boolean>(false);
  const isDirtyAnyRef = useRef<boolean>(false);
  const selectedItemRef = useRef<any>(null);
  selectedItemRef.current = selectedItem;
  const activeServiceRef = useRef<typeof activeService>(activeService);
  activeServiceRef.current = activeService;
  const saveAllDirtyCategoriesRef = useRef<() => Promise<boolean>>(async () => false);
  const loadWorkspaceDraftsRef = useRef<(layanan: string, preferredRow?: any) => void>(() => {});
  loadWorkspaceDraftsRef.current = loadWorkspaceDraftsForService;

  useEffect(() => {
    if (isCatalogView || !activeService?.dbLayanan) {
      loadedServiceKeyRef.current = "";
      return;
    }
    const layanan = activeService.dbLayanan;
    const isServiceChanged = loadedServiceKeyRef.current !== activeService.key;

    if (isServiceChanged) {
      loadedServiceKeyRef.current = activeService.key;
      setSearchTerm("");
      setSelectedProvinsi("all");
      setSelectedKabKota("all");
      setStatusFilter("all");
      setCurrentPage(1);
      setFormulaModalTarget(null);
      setIsApplyAllDialogOpen(false);
      setPendingNavTarget(null);
      setEditingCategories({ A: false, B: false, C: false, D: false, E: false, TJOP: false });
      loadWorkspaceDraftsForService(layanan);
      return;
    }

    const currentSelectedId = selectedItemRef.current?.id;
    const refreshedRow = currentSelectedId
      ? biayaData.find((r) => r.id === currentSelectedId && r.layanan === layanan)
      : undefined;

    if (refreshedRow) {
      setSelectedItem(refreshedRow);
    }

    if (!isDirtyAnyRef.current) {
      loadWorkspaceDraftsForService(layanan, refreshedRow);
    } else if (refreshedRow) {
      const latestRowDraft = buildSamsatDraft(refreshedRow);
      setPersistedSamsatDraft(JSON.parse(JSON.stringify(latestRowDraft)));
    }
  }, [isCatalogView, activeService?.key, activeService?.dbLayanan, estVersion, pricingVersion, biayaData]);

  useEffect(() => {
    const layanan = getCurrentLayanan();
    if (!layanan) return;
    const dynStd = pricingStore.getServiceStandard(layanan);
    const nextBaselineStd: RegionalStandardDraft = {
      biayaJasaR2: String(dynStd.biayaJasaR2 ?? 0),
      biayaJasaR4: String(dynStd.biayaJasaR4 ?? 0),
      biayaAntarSaja: String(dynStd.biayaAntarSaja ?? 0),
      biayaJemputSaja: String(dynStd.biayaJemputSaja ?? 0),
      biayaAntarJemput: String(dynStd.biayaAntarJemput ?? 0),
    };
    setPersistedStdDraft(nextBaselineStd);
    if (!isDirtyAnyRef.current) {
      setStdDraft(nextBaselineStd);
    }
  }, [activeService?.dbLayanan, pricingVersion]);

  const masterPricingItems = useMemo(() => pricingStore.getNationalPricingItems(), [pricingVersion]);
  const activeMasterPricingItems = useMemo(() => pricingStore.getActiveMasterPricingItems(), [pricingVersion]);

  const mutasiMasukRows = useMemo(
    () =>
      buildUnifiedMutasiRows({
        masterItems: activeMasterPricingItems,
        category: "Mutasi Masuk",
        selectedComponentsR2: samsatDraft.selectedComponentsR2,
        selectedComponentsR4: samsatDraft.selectedComponents,
      }),
    [activeMasterPricingItems, samsatDraft.selectedComponentsR2, samsatDraft.selectedComponents]
  );

  const mutasiKeluarRows = useMemo(
    () =>
      buildUnifiedMutasiRows({
        masterItems: activeMasterPricingItems,
        category: "Mutasi Keluar",
        selectedComponentsR2: samsatDraft.selectedComponentsR2,
        selectedComponentsR4: samsatDraft.selectedComponents,
      }),
    [activeMasterPricingItems, samsatDraft.selectedComponentsR2, samsatDraft.selectedComponents]
  );

  const mutasiMasukIds = useMemo(() => mutasiMasukRows.map((r) => r.id), [mutasiMasukRows]);
  const mutasiKeluarIds = useMemo(() => mutasiKeluarRows.map((r) => r.id), [mutasiKeluarRows]);

  const currentGeneralSnapshot = useMemo<GeneralWorkspaceSnapshot<VehicleFormulaDraft>>(
    () => ({
      Mobil: vehicleDrafts.Mobil,
      Motor: vehicleDrafts.Motor,
      selectedComponents: samsatDraft.selectedComponents,
      selectedComponentsR2: samsatDraft.selectedComponentsR2,
      mutasiPrices: mutasiPricesDraft,
    }),
    [vehicleDrafts, samsatDraft.selectedComponents, samsatDraft.selectedComponentsR2, mutasiPricesDraft]
  );

  const dirtyByCategory = useMemo<Record<EditableWorkspaceCategoryId, boolean>>(() => {
    if (isCatalogView || !persistedGeneral) {
      return { A: false, B: false, C: false, D: false, E: false, TJOP: false };
    }
    return {
      A: isGeneralCategoryDirty(currentGeneralSnapshot, persistedGeneral, "A") || isRegionalOpsenDirty,
      B: isGeneralCategoryDirty(currentGeneralSnapshot, persistedGeneral, "B"),
      C: isGeneralCategoryDirty(currentGeneralSnapshot, persistedGeneral, "C"),
      D: isGeneralCategoryDirty(currentGeneralSnapshot, persistedGeneral, "D", mutasiMasukIds),
      E: isGeneralCategoryDirty(currentGeneralSnapshot, persistedGeneral, "E", mutasiKeluarIds),
      TJOP: isRegionalCategoryDirty({
        currentStd: stdDraft,
        baselineStd: persistedStdDraft,
        currentSamsat: samsatDraft,
        baselineSamsat: persistedSamsatDraft,
        category: "TJOP",
      }),
    };
  }, [
    isCatalogView,
    currentGeneralSnapshot,
    persistedGeneral,
    isRegionalOpsenDirty,
    mutasiMasukIds,
    mutasiKeluarIds,
    stdDraft,
    persistedStdDraft,
    samsatDraft,
    persistedSamsatDraft,
  ]);

  const isDirtyGeneral =
    dirtyByCategory.A ||
    dirtyByCategory.B ||
    dirtyByCategory.C ||
    dirtyByCategory.D ||
    dirtyByCategory.E;
  const isAnyDirty = isDirtyGeneral || dirtyByCategory.TJOP;
  const dirtyCategoryLabels = useMemo(
    () =>
      (["A", "B", "C", "D", "E", "TJOP"] as EditableWorkspaceCategoryId[])
        .filter((k) => dirtyByCategory[k])
        .map((k) => WORKSPACE_NAV_ITEMS.find((item) => item.id === k)?.shortLabel || k),
    [dirtyByCategory]
  );

  isDirtyGeneralRef.current = isDirtyGeneral;
  isDirtyAnyRef.current = isAnyDirty;

  const handleGuardSave = useCallback(() => saveAllDirtyCategoriesRef.current(), []);
  const handleGuardDiscard = useCallback(() => {
    const svc = activeServiceRef.current;
    setEditingCategories({ A: false, B: false, C: false, D: false, E: false, TJOP: false });
    setPendingNavTarget(null);
    if (svc?.dbLayanan) {
      loadWorkspaceDraftsRef.current(svc.dbLayanan, selectedItemRef.current);
    }
  }, []);

  useEffect(() => {
    if (isCatalogView || !activeService?.key || !isAnyDirty) {
      setNavigationGuard(null);
      return;
    }
    setNavigationGuard({
      isDirty: true,
      title: "Simpan Perubahan Aturan Estimasi?",
      description: `Anda memiliki perubahan konfigurasi yang belum disimpan (${dirtyCategoryLabels.join(", ")}) pada layanan ${activeService.label}.`,
      onSave: handleGuardSave,
      onDiscard: handleGuardDiscard,
    });
    return () => setNavigationGuard(null);
  }, [
    isCatalogView,
    activeService?.key,
    activeService?.label,
    isAnyDirty,
    dirtyCategoryLabels,
    setNavigationGuard,
    handleGuardSave,
    handleGuardDiscard,
  ]);

  // Regional bulk metrics & filtering
  const activeBulkRegionScope = useMemo<RegionalBulkScopeFilter>(() => {
    if (bulkRegionLevel === "PROVINSI") return { level: "PROVINSI", value: bulkRegionProvinsi };
    if (bulkRegionLevel === "KABKOTA") return { level: "KABKOTA", value: bulkRegionKabKota };
    if (bulkRegionLevel === "SAMSAT") return { level: "SAMSAT", samsatIds: bulkRegionSamsatIds };
    return { level: "ALL" };
  }, [bulkRegionLevel, bulkRegionProvinsi, bulkRegionKabKota, bulkRegionSamsatIds]);

  const filteredData = useMemo(() => {
    const currentLayanan = getCurrentLayanan();
    const q = searchTerm.toLowerCase().trim();
    const provTarget = selectedProvinsi.toLowerCase();
    const kabTarget = selectedKabKota.toLowerCase();

    return biayaData.filter((item) => {
      if (item.layanan !== currentLayanan) return false;

      const isCustomView = isRowAnyCustomOrOverridden(item);
      if (statusFilter === "khusus" && !isCustomView) return false;
      if (statusFilter === "standar" && isCustomView) return false;

      const samsatKey = (item.samsatId || item.wilayah || "").toLowerCase().trim();
      const itemProv =
        wilayahToProvinsiMap.get(samsatKey) ||
        wilayahToProvinsiMap.get(item.wilayah.toLowerCase().trim()) ||
        pricingStore.getSamsatById(item.wilayah)?.nama_provinsi;
      const itemKab =
        wilayahToKabKotaMap.get(samsatKey)?.nama ||
        wilayahToKabKotaMap.get(item.wilayah.toLowerCase().trim())?.nama ||
        "";

      if (selectedProvinsi !== "all") {
        if (selectedProvinsi === "unmapped") {
          if (itemProv && itemProv !== "-" && itemProv !== "Belum Terpetakan") return false;
        } else if (!itemProv || itemProv.toLowerCase() !== provTarget) {
          return false;
        }
      }

      if (selectedKabKota !== "all") {
        if (!itemKab || itemKab.toLowerCase() !== kabTarget) return false;
      }

      if (q !== "") {
        const mW = item.wilayah.toLowerCase().includes(q);
        const mP = itemProv ? itemProv.toLowerCase().includes(q) : false;
        const mK = itemKab ? itemKab.toLowerCase().includes(q) : false;
        if (!mW && !mP && !mK) return false;
      }

      return true;
    });
  }, [biayaData, activeService, statusFilter, selectedProvinsi, selectedKabKota, searchTerm, wilayahToProvinsiMap, wilayahToKabKotaMap]);

  const serviceTotalCount = useMemo(() => {
    const currentLayanan = getCurrentLayanan();
    return biayaData.filter((item) => item.layanan === currentLayanan).length;
  }, [biayaData, activeService]);

  const totalPages = Math.max(1, Math.ceil(filteredData.length / itemsPerPage));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedData = filteredData.slice((safeCurrentPage - 1) * itemsPerPage, safeCurrentPage * itemsPerPage);

  const applyAllMetrics = useMemo(() => {
    const currentLayanan = getCurrentLayanan();
    const rowsForService = currentLayanan ? biayaData.filter((item) => item.layanan === currentLayanan) : [];
    const hasMissingScopeTarget =
      (bulkRegionLevel === "PROVINSI" && !bulkRegionProvinsi.trim()) ||
      (bulkRegionLevel === "KABKOTA" && (!bulkRegionProvinsi.trim() || !bulkRegionKabKota.trim()));
    const matchedIds = pricingStore.getMatchingSamsatIdsByScope(activeBulkRegionScope);
    const scopedRows = hasMissingScopeTarget
      ? []
      : bulkRegionLevel === "ALL"
        ? rowsForService
        : rowsForService.filter((item) => matchedIds.has(item.samsatId || resolveSamsatId(item.wilayah)));

    const totalOffices = scopedRows.length;
    const targetRows =
      applyAllPolicy === "PRESERVE_EXISTING_CUSTOM"
        ? scopedRows.filter((item) => !isRowAnyCustomOrOverridden(item))
        : scopedRows;
    const customCount = scopedRows.filter((item) => isRowAnyCustomOrOverridden(item)).length;
    const willUpdateCount = targetRows.length;

    const resolvePrevValue = (getter: (row: any) => number): string => {
      if (targetRows.length === 0) return "-";
      const first = getter(targetRows[0]);
      for (let i = 1; i < targetRows.length; i++) {
        if (getter(targetRows[i]) !== first) return "Beragam";
      }
      return formatRp(first);
    };

    const scopeLabel =
      bulkRegionLevel === "ALL"
        ? "Semua Samsat"
        : bulkRegionLevel === "PROVINSI"
          ? bulkRegionProvinsi
            ? `Provinsi ${bulkRegionProvinsi}`
            : "Pilih Provinsi..."
          : bulkRegionKabKota
            ? `${bulkRegionKabKota}${bulkRegionProvinsi ? ` (${bulkRegionProvinsi})` : ""}`
            : "Pilih Kabupaten/Kota...";

    return {
      currentLayanan,
      scopeLabel,
      totalOffices,
      customCount,
      willUpdateCount,
      previousDisplay: {
        jasaR2: resolvePrevValue((r) => Number(r.biayaJasaR2 ?? 0) || 0),
        jasaR4: resolvePrevValue((r) => Number(r.biayaJasaR4 ?? r.biayaJasaLengkap ?? r.biayaJasa ?? 0) || 0),
        antarSaja: resolvePrevValue((r) => Number(r.biayaAntarSaja ?? r.biayaAntarJemput ?? 0) || 0),
        jemputSaja: resolvePrevValue((r) => Number(r.biayaJemputSaja ?? r.biayaAntarJemput ?? 0) || 0),
        antarJemput: resolvePrevValue((r) => Number(r.biayaAntarJemput ?? 0) || 0),
      } as Record<BulkFieldKey, string>,
    };
  }, [biayaData, activeService, activeBulkRegionScope, bulkRegionLevel, bulkRegionProvinsi, bulkRegionKabKota, applyAllPolicy]);

  // Live built templates for Category C, Formula Modal, Simulation & Live Preview
  const generalTemplates = useMemo(() => {
    const currentLayanan = getCurrentLayanan();
    const mobilBase = estimationStore.getTemplate(resolveTemplateIdByService(currentLayanan, "Mobil"));
    const motorBase = estimationStore.getTemplate(resolveTemplateIdByService(currentLayanan, "Motor"));
    const mobilRes = buildTemplateFromVehicleDraft(mobilBase, vehicleDrafts.Mobil);
    const motorRes = buildTemplateFromVehicleDraft(motorBase, vehicleDrafts.Motor);
    return {
      Mobil: mobilRes.template || mobilBase,
      Motor: motorRes.template || motorBase,
    };
  }, [activeService?.dbLayanan, vehicleDrafts, allTemplates]);

  // Effective Mutasi prices for active Samsat (resolves s_operational_tariffs override -> national fallback -> draft)
  const effectiveMutasiPrices = useMemo(() => {
    const activeSamsatId =
      selectedItem?.samsatId ||
      resolveSamsatId(selectedItem?.wilayah || samsatDraft.wilayah || operationalDefaults.defaultSamsatWilayah);
    const map: Record<
      string,
      { r2?: string; r4?: string; isOverrideR2?: boolean; isOverrideR4?: boolean }
    > = {};
    for (const item of activeMasterPricingItems) {
      const cat = String(item.category || "").trim();
      const jurisdiction =
        cat === "Mutasi Keluar" ? "ASAL" : cat === "Mutasi Masuk" ? "TUJUAN" : "STANDARD";
      const effR2 = pricingStore.resolveEffectiveTariff(activeSamsatId, item.id, jurisdiction, "Motor");
      const effR4 = pricingStore.resolveEffectiveTariff(activeSamsatId, item.id, jurisdiction, "Mobil");
      const draftEntry = mutasiPricesDraft[item.id];
      const r2Price =
        draftEntry?.r2 !== undefined
          ? draftEntry.r2
          : effR2.effectivePrice !== null
            ? String(effR2.effectivePrice)
            : undefined;
      const r4Price =
        draftEntry?.r4 !== undefined
          ? draftEntry.r4
          : effR4.effectivePrice !== null
            ? String(effR4.effectivePrice)
            : undefined;
      map[item.id] = {
        ...(r2Price !== undefined ? { r2: r2Price } : {}),
        ...(r4Price !== undefined ? { r4: r4Price } : {}),
        isOverrideR2: effR2.source === "OVERRIDE",
        isOverrideR4: effR4.source === "OVERRIDE",
      };
    }
    return map;
  }, [
    activeMasterPricingItems,
    selectedItem?.samsatId,
    selectedItem?.wilayah,
    samsatDraft.wilayah,
    mutasiPricesDraft,
    pricingVersion,
  ]);

  const baseSelectedSamsatId = useMemo(
    () =>
      selectedItem?.samsatId ||
      resolveSamsatId(selectedItem?.wilayah || samsatDraft.wilayah || operationalDefaults.defaultSamsatWilayah),
    [selectedItem?.samsatId, selectedItem?.wilayah, samsatDraft.wilayah, operationalDefaults.defaultSamsatWilayah]
  );

  const effectiveSimSamsatAsalId = simSamsatAsalId || baseSelectedSamsatId;
  const effectiveSimSamsatTujuanId = simSamsatTujuanId || baseSelectedSamsatId;

  const resolveMutasiPricesBySamsat = useCallback(
    (targetSamsatId: string, targetJurisdiction: "ASAL" | "TUJUAN") => {
      if (targetSamsatId === baseSelectedSamsatId) {
        return effectiveMutasiPrices;
      }
      const map: Record<
        string,
        { r2?: string; r4?: string; isOverrideR2?: boolean; isOverrideR4?: boolean }
      > = {};
      for (const item of activeMasterPricingItems) {
        const effR2 = pricingStore.resolveEffectiveTariff(
          targetSamsatId,
          item.id,
          targetJurisdiction,
          "Motor"
        );
        const effR4 = pricingStore.resolveEffectiveTariff(
          targetSamsatId,
          item.id,
          targetJurisdiction,
          "Mobil"
        );
        map[item.id] = {
          ...(effR2.effectivePrice !== null ? { r2: String(effR2.effectivePrice) } : {}),
          ...(effR4.effectivePrice !== null ? { r4: String(effR4.effectivePrice) } : {}),
          isOverrideR2: effR2.source === "OVERRIDE",
          isOverrideR4: effR4.source === "OVERRIDE",
        };
      }
      return map;
    },
    [baseSelectedSamsatId, effectiveMutasiPrices, activeMasterPricingItems, pricingVersion]
  );

  const simMutasiPricesAsal = useMemo(
    () => resolveMutasiPricesBySamsat(effectiveSimSamsatAsalId, "ASAL"),
    [resolveMutasiPricesBySamsat, effectiveSimSamsatAsalId]
  );
  const simMutasiPricesTujuan = useMemo(
    () => resolveMutasiPricesBySamsat(effectiveSimSamsatTujuanId, "TUJUAN"),
    [resolveMutasiPricesBySamsat, effectiveSimSamsatTujuanId]
  );

  const simAsalSamsatLabel = useMemo(() => {
    const found = validSamsatOptions.find((s) => s.id === effectiveSimSamsatAsalId);
    return found?.wilayah || selectedItem?.wilayah || samsatDraft.wilayah || operationalDefaults.defaultSamsatWilayah;
  }, [validSamsatOptions, effectiveSimSamsatAsalId, selectedItem?.wilayah, samsatDraft.wilayah, operationalDefaults.defaultSamsatWilayah]);

  const simTujuanSamsatLabel = useMemo(() => {
    const found = validSamsatOptions.find((s) => s.id === effectiveSimSamsatTujuanId);
    return found?.wilayah || selectedItem?.wilayah || samsatDraft.wilayah || operationalDefaults.defaultSamsatWilayah;
  }, [validSamsatOptions, effectiveSimSamsatTujuanId, selectedItem?.wilayah, samsatDraft.wilayah, operationalDefaults.defaultSamsatWilayah]);

  const simSandboxSamsatDraft = useMemo(() => {
    if (effectiveSimSamsatTujuanId === baseSelectedSamsatId) {
      return samsatDraft;
    }
    const targetServiceId = resolveServiceId(getCurrentLayanan() || "Perpanjangan 1 Tahun");
    const targetCfg = pricingStore.getServiceFeeConfig(targetServiceId, effectiveSimSamsatTujuanId);
    if (!targetCfg) {
      return {
        ...samsatDraft,
        wilayah: simTujuanSamsatLabel,
      };
    }
    return {
      ...samsatDraft,
      wilayah: simTujuanSamsatLabel,
      biayaJasaR4: String(targetCfg.biayaJasaR4 ?? targetCfg.jasaLengkap?.nominal ?? samsatDraft.biayaJasaR4),
      jasaR4Enabled: targetCfg.jasaR4Enabled ?? targetCfg.jasaLengkap?.enabled ?? samsatDraft.jasaR4Enabled,
      biayaJasaR2: String(targetCfg.biayaJasaR2 ?? samsatDraft.biayaJasaR2),
      jasaR2Enabled: targetCfg.jasaR2Enabled ?? samsatDraft.jasaR2Enabled,
      biayaAntarSaja: String(targetCfg.biayaAntarSaja ?? targetCfg.biayaAntarJemput ?? samsatDraft.biayaAntarSaja),
      biayaJemputSaja: String(targetCfg.biayaJemputSaja ?? targetCfg.biayaAntarJemput ?? samsatDraft.biayaJemputSaja),
      biayaAntarJemput: String(targetCfg.biayaAntarJemput ?? samsatDraft.biayaAntarJemput),
      antarJemputEnabled: targetCfg.antarJemputEnabled ?? samsatDraft.antarJemputEnabled,
      antarJemputIncludesInTotal: samsatDraft.antarJemputIncludesInTotal,
    };
  }, [
    effectiveSimSamsatTujuanId,
    baseSelectedSamsatId,
    samsatDraft,
    activeService?.dbLayanan,
    simTujuanSamsatLabel,
    pricingVersion,
  ]);

  // Live Preview totals for right sidebar (updates instantly as drafts change)
  const previewSimInput = useMemo(() => {
    const activeTpl = generalTemplates[simVehicle];
    const activeFeeVis = activeTpl?.serviceFeeInputSettings || {};
    const activeGenList = resolveTemplateGeneralCostComponents(activeTpl);
    const generalVariableOverrides: Partial<Record<EstimationGeneralVariableKey, number>> = {};
    for (const g of activeGenList) {
      if (g.nominalSourceMode !== "manual") continue;
      if (g.variableKey === "pkb") {
        const parsedPkb = parseInt(simPkbRaw || "0", 10);
        if (Number.isFinite(parsedPkb) && parsedPkb >= 0) {
          generalVariableOverrides.pkb = parsedPkb;
        }
        continue;
      }
      const rawOv = simGeneralManualValues[g.variableKey];
      if (rawOv !== undefined && String(rawOv).trim() !== "") {
        const parsed = parseInt(String(rawOv), 10);
        if (Number.isFinite(parsed) && parsed >= 0) {
          generalVariableOverrides[g.variableKey] = parsed;
        }
      }
    }
    const pkbShown = activeFeeVis.pkbBerlakuSdShowInForm !== false;
    const stnkShown = activeFeeVis.masaBerlakuStnkShowInForm !== false;
    const simProvAsal =
      wilayahToProvinsiMap.get((simAsalSamsatLabel || "").toLowerCase().trim()) ||
      wilayahToProvinsiMap.get((effectiveSimSamsatAsalId || "").toLowerCase().trim());
    const simProvTujuan =
      wilayahToProvinsiMap.get((simTujuanSamsatLabel || "").toLowerCase().trim()) ||
      wilayahToProvinsiMap.get((effectiveSimSamsatTujuanId || "").toLowerCase().trim());
    return {
      pkbDasar: parseInt(simPkbRaw || "0", 10) || 0,
      njkb: simNjkbRaw.trim() !== "" ? parseInt(simNjkbRaw, 10) || 0 : undefined,
      tanggalJatuhTempo:
        pkbShown && simPkbExpiryDate.trim() ? simPkbExpiryDate.trim() : defaultSimTodayIso,
      tanggalEstimasi: defaultSimTodayIso,
      tanggalBerlakuStnk:
        stnkShown && simStnkExpiryDate.trim() ? simStnkExpiryDate.trim() : "",
      programSamsat: simProgram,
      freeBbn: Boolean(simFreeBbn),
      wilayahAsal: simAsalSamsatLabel,
      wilayahTujuan: simTujuanSamsatLabel,
      provinsiAsal: simProvAsal,
      provinsiTujuan: simProvTujuan,
      generalVariableOverrides,
    };
  }, [
    generalTemplates,
    simVehicle,
    simPkbRaw,
    simNjkbRaw,
    simPkbExpiryDate,
    simStnkExpiryDate,
    defaultSimTodayIso,
    simProgram,
    simFreeBbn,
    simAsalSamsatLabel,
    simTujuanSamsatLabel,
    simGeneralManualValues,
  ]);

  const previewSimSamsatDraft = useMemo(
    () => ({
      ...simSandboxSamsatDraft,
      antarJemputMode: simDeliveryMode === "Datang Langsung" ? "Antar & Jemput" : simDeliveryMode,
      antarJemputEnabled: simDeliveryMode === "Datang Langsung" ? false : simSandboxSamsatDraft.antarJemputEnabled,
    }),
    [simSandboxSamsatDraft, simDeliveryMode]
  );

  const livePreviewR2 = useMemo(
    () =>
      buildVehicleSimulationResult({
        vehicle: "Motor",
        serviceName: getCurrentLayanan() || "Perpanjangan 1 Tahun",
        template: generalTemplates.Motor,
        samsatDraft: previewSimSamsatDraft,
        masterItems: activeMasterPricingItems,
        mutasiPricesOverride: effectiveMutasiPrices,
        mutasiPricesAsalOverride: simMutasiPricesAsal,
        mutasiPricesTujuanOverride: simMutasiPricesTujuan,
        simulationInput: {
          ...previewSimInput,
          approvedRegionalRule: getApprovedRegionalRule({
            namaProvinsi: previewSimInput.provinsiTujuan || previewSimInput.provinsiAsal,
            samsatId: effectiveSimSamsatTujuanId || effectiveSimSamsatAsalId,
            vehicleType: "Motor",
            serviceSlug: resolveServiceId(getCurrentLayanan() || "Perpanjangan 1 Tahun"),
          }),
        },
      }),
    [
      generalTemplates.Motor,
      activeService?.dbLayanan,
      previewSimSamsatDraft,
      activeMasterPricingItems,
      effectiveMutasiPrices,
      simMutasiPricesAsal,
      simMutasiPricesTujuan,
      previewSimInput,
      effectiveSimSamsatTujuanId,
      effectiveSimSamsatAsalId,
      getApprovedRegionalRule,
    ]
  );

  const livePreviewR4 = useMemo(
    () =>
      buildVehicleSimulationResult({
        vehicle: "Mobil",
        serviceName: getCurrentLayanan() || "Perpanjangan 1 Tahun",
        template: generalTemplates.Mobil,
        samsatDraft: previewSimSamsatDraft,
        masterItems: activeMasterPricingItems,
        mutasiPricesOverride: effectiveMutasiPrices,
        mutasiPricesAsalOverride: simMutasiPricesAsal,
        mutasiPricesTujuanOverride: simMutasiPricesTujuan,
        simulationInput: {
          ...previewSimInput,
          approvedRegionalRule: getApprovedRegionalRule({
            namaProvinsi: previewSimInput.provinsiTujuan || previewSimInput.provinsiAsal,
            samsatId: effectiveSimSamsatTujuanId || effectiveSimSamsatAsalId,
            vehicleType: "Mobil",
            serviceSlug: resolveServiceId(getCurrentLayanan() || "Perpanjangan 1 Tahun"),
          }),
        },
      }),
    [
      generalTemplates.Mobil,
      activeService?.dbLayanan,
      previewSimSamsatDraft,
      activeMasterPricingItems,
      effectiveMutasiPrices,
      simMutasiPricesAsal,
      simMutasiPricesTujuan,
      previewSimInput,
      effectiveSimSamsatTujuanId,
      effectiveSimSamsatAsalId,
      getApprovedRegionalRule,
    ]
  );

  // ─────────────────────────────────────────────────────────────────────────────
  // Mutation Handlers (preserved contracts)
  // ─────────────────────────────────────────────────────────────────────────────

  const handleToggleComponentActive = (vehicle: "Mobil" | "Motor", componentId: string) => {
    setVehicleDrafts((prev) => {
      const target = { ...prev[vehicle] };
      const nextComp = target.components.find((c) => c.id === componentId);
      const nextActive = nextComp ? !nextComp.isActive : true;
      target.components = target.components.map((c) =>
        c.id === componentId ? { ...c, isActive: nextActive } : c
      );
      const mappedVarKey = resolveTemplateComponentGeneralVariableKey(nextComp || { id: componentId });
      if (mappedVarKey && Array.isArray(target.generalCostComponents)) {
        target.generalCostComponents = target.generalCostComponents.map((g) =>
          g.variableKey === mappedVarKey ? { ...g, isActive: nextActive } : g
        );
      }
      return { ...prev, [vehicle]: target };
    });
  };

  const handleToggleGeneralOpsen = (vehicle: "Mobil" | "Motor", nextEnabled: boolean) => {
    setVehicleDrafts((prev) => {
      const target = { ...prev[vehicle] };
      target.components = target.components.map((c) =>
        c.id === "opsen-pkb" || c.ruleId === "OPSEN_PKB" ? { ...c, isActive: nextEnabled } : c
      );
      if (Array.isArray(target.generalCostComponents)) {
        target.generalCostComponents = target.generalCostComponents.map((g) =>
          g.variableKey === "opsenPkb" ? { ...g, isActive: nextEnabled } : g
        );
      }
      return { ...prev, [vehicle]: target };
    });
  };

  const handleUpdateGeneralComponent = (
    vehicle: "Mobil" | "Motor",
    variableKey: EstimationGeneralVariableKey,
    patch: Partial<GeneralCostComponentConfig>
  ) => {
    setVehicleDrafts((prev) => {
      const target = { ...prev[vehicle] };
      const baseList =
        Array.isArray(target.generalCostComponents) && target.generalCostComponents.length > 0
          ? target.generalCostComponents
          : resolveTemplateGeneralCostComponents(null);
      const nextGeneral = baseList.map((g) => (g.variableKey === variableKey ? { ...g, ...patch } : g));
      target.generalCostComponents = nextGeneral;

      const updatedItem = nextGeneral.find((g) => g.variableKey === variableKey);
      if (updatedItem) {
        if (variableKey === "opsenPkb") target.opsenPkbNominal = String(updatedItem.defaultValue);
        else if (variableKey === "swdkllj") target.swdklljPokok = String(updatedItem.defaultValue);
        else if (variableKey === "penerbitanStnk") target.adminStnk = String(updatedItem.defaultValue);
        else if (variableKey === "penerbitanTnkb") target.adminTnkb = String(updatedItem.defaultValue);

        target.components = target.components.map((c) =>
          resolveTemplateComponentGeneralVariableKey(c) === variableKey
            ? {
                ...c,
                isActive: updatedItem.isActive,
                includesInTotal: updatedItem.includesInTotal,
                nominalSourceMode: updatedItem.nominalSourceMode,
                ...(updatedItem.showInForm !== undefined ? { showInForm: updatedItem.showInForm } : {}),
                ...(updatedItem.showInBreakdown !== undefined ? { showInBreakdown: updatedItem.showInBreakdown } : {}),
                defaultValue: updatedItem.defaultValue,
                variableKey,
              }
            : c
        );
      }
      return { ...prev, [vehicle]: target };
    });
  };

  const handleUpdateGeneralVehicleParam = (
    vehicle: "Mobil" | "Motor",
    field: WorkspaceParamKey,
    value: string
  ) => {
    const parsedNum = Math.max(0, Math.round(Number(value || "0") || 0));
    setVehicleDrafts((prev) => {
      const current = prev[vehicle];
      let nextComponents = current.components;
      let nextGeneral = current.generalCostComponents;
      const syncGeneralVal = (varKey: EstimationGeneralVariableKey) => {
        if (!Array.isArray(nextGeneral)) return;
        nextGeneral = nextGeneral.map((g) =>
          g.variableKey === varKey ? { ...g, defaultValue: parsedNum } : g
        );
      };
      if (field === "swdklljPokok") {
        nextComponents = nextComponents.map((c) =>
          c.id === "swdkllj-pajak-baru" || c.id === "swdkllj-baru" || c.id === "swdkllj-masuk" || c.ruleId === "SWDKLLJ_PAJAK_BARU"
            ? { ...c, defaultValue: parsedNum }
            : c
        );
        syncGeneralVal("swdkllj");
      } else if (field === "biayaCetakSkp") {
        nextComponents = nextComponents.map((c) =>
          c.id === "cetak-skp" || c.ruleId === "CETAK_SKP" ? { ...c, defaultValue: parsedNum } : c
        );
      } else if (field === "adminStnk") {
        nextComponents = nextComponents.map((c) =>
          c.id === "admin-stnk" || c.ruleId === "ADMIN_STNK" ? { ...c, defaultValue: parsedNum } : c
        );
        syncGeneralVal("penerbitanStnk");
      } else if (field === "adminTnkb") {
        nextComponents = nextComponents.map((c) =>
          c.id === "admin-tnkb" || c.ruleId === "ADMIN_TNKB" ? { ...c, defaultValue: parsedNum } : c
        );
        syncGeneralVal("penerbitanTnkb");
      } else if (field === "opsenPkbNominal") {
        nextComponents = nextComponents.map((c) =>
          c.id === "opsen-pkb" || c.ruleId === "OPSEN_PKB" ? { ...c, defaultValue: parsedNum } : c
        );
        syncGeneralVal("opsenPkb");
      }
      return {
        ...prev,
        [vehicle]: {
          ...current,
          [field]: value,
          components: nextComponents,
          ...(nextGeneral ? { generalCostComponents: nextGeneral } : {}),
        },
      };
    });
  };

  const handleUpdateRoundingMultiple = (val: string) => {
    const resolved = String(resolveRoundingIncrement(val, FIXED_ROUNDING_INCREMENT));
    setVehicleDrafts((prev) => ({
      Mobil: { ...prev.Mobil, kelipatanPembulatan: resolved },
      Motor: { ...prev.Motor, kelipatanPembulatan: resolved },
    }));
  };

  const handleUpdateComponentAmount = (
    vehicle: "Mobil" | "Motor",
    componentId: string,
    value: string
  ) => {
    const parsedNum = Math.max(0, Math.round(Number(value || "0") || 0));
    const otherVehicle: "Mobil" | "Motor" = vehicle === "Mobil" ? "Motor" : "Mobil";

    setVehicleDrafts((prev) => {
      const target = { ...prev[vehicle] };
      const existingComp = target.components.find((c) => c.id === componentId);
      const counterpartComp = prev[otherVehicle].components.find((c) => c.id === componentId);
      const refComp = existingComp || counterpartComp;
      const mappedVarKey = resolveTemplateComponentGeneralVariableKey(refComp || { id: componentId });

      if (existingComp) {
        target.components = target.components.map((c) =>
          c.id === componentId
            ? { ...c, defaultValue: parsedNum, ...(mappedVarKey ? { variableKey: mappedVarKey } : {}) }
            : c
        );
      } else if (counterpartComp) {
        target.components = [
          ...target.components,
          {
            ...counterpartComp,
            applicableVehicles: "Semua" as const,
            isActive: false,
            includesInTotal: false,
            defaultValue: parsedNum,
            ...(mappedVarKey ? { variableKey: mappedVarKey } : {}),
          },
        ].sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99));
      }

      if (mappedVarKey) {
        const baseGeneral =
          Array.isArray(target.generalCostComponents) && target.generalCostComponents.length > 0
            ? target.generalCostComponents
            : resolveTemplateGeneralCostComponents(null);
        target.generalCostComponents = baseGeneral.map((g) =>
          g.variableKey === mappedVarKey
            ? {
                ...g,
                defaultValue: parsedNum,
                ...(g.nominalSourceMode === "manual" ? { nominalSourceMode: "fixed" as const } : {}),
              }
            : g
        );
      }

      return { ...prev, [vehicle]: target };
    });
  };

  const handleUpdateComponentVisibility = (
    vehicle: "Mobil" | "Motor",
    componentId: string,
    patch: { showInForm?: boolean; showInBreakdown?: boolean }
  ) => {
    setVehicleDrafts((prev) => {
      const target = { ...prev[vehicle] };
      const mappedVarKey = resolveTemplateComponentGeneralVariableKey({ id: componentId });
      target.components = target.components.map((c) =>
        c.id === componentId ? { ...c, ...patch } : c
      );
      if (mappedVarKey && Array.isArray(target.generalCostComponents)) {
        target.generalCostComponents = target.generalCostComponents.map((g) =>
          g.variableKey === mappedVarKey ? { ...g, ...patch } : g
        );
      }
      return { ...prev, [vehicle]: target };
    });
  };

  const handleUpdateServiceFeeInputSettings = (patch: Partial<ServiceFeeInputVisibilityConfig>) => {
    setVehicleDrafts((prev) => ({
      Mobil: {
        ...prev.Mobil,
        serviceFeeInputSettings: { ...(prev.Mobil.serviceFeeInputSettings || {}), ...patch },
      },
      Motor: {
        ...prev.Motor,
        serviceFeeInputSettings: { ...(prev.Motor.serviceFeeInputSettings || {}), ...patch },
      },
    }));
  };

  const handleToggleUnifiedComponentActive = (componentId: string) => {
    setVehicleDrafts((prev) => {
      const refRule =
        prev.Mobil.components.find((c) => c.id === componentId) ||
        prev.Motor.components.find((c) => c.id === componentId);
      const nextActive = refRule ? !refRule.isActive : true;
      const mappedVarKey = resolveTemplateComponentGeneralVariableKey(refRule || { id: componentId });

      const updateVeh = (vehDraft: VehicleFormulaDraft): VehicleFormulaDraft => ({
        ...vehDraft,
        components: vehDraft.components.map((c) =>
          c.id === componentId ? { ...c, isActive: nextActive } : c
        ),
        ...(mappedVarKey && Array.isArray(vehDraft.generalCostComponents)
          ? {
              generalCostComponents: vehDraft.generalCostComponents.map((g) =>
                g.variableKey === mappedVarKey ? { ...g, isActive: nextActive } : g
              ),
            }
          : {}),
      });

      return {
        Mobil: updateVeh(prev.Mobil),
        Motor: updateVeh(prev.Motor),
      };
    });
  };

  const handleUpdateComponentFormula = (
    componentId: string,
    formula: ComponentFormulaSpec,
    includesInTotal: boolean,
    showInBreakdown?: boolean
  ) => {
    const currentLayanan = getCurrentLayanan();
    const mappedVarKey = resolveTemplateComponentGeneralVariableKey({ id: componentId });
    setVehicleDrafts((prev) => {
      const updateVeh = (veh: "Mobil" | "Motor", vehDraft: VehicleFormulaDraft): VehicleFormulaDraft => {
        const allComps = vehDraft.components;
        const readable = formatFormulaReadable(formula, {
          serviceType: currentLayanan,
          vehicleType: veh,
          componentId,
          allComponents: allComps,
        });
        const clonedFormula = JSON.parse(JSON.stringify(formula)) as ComponentFormulaSpec;
        return {
          ...vehDraft,
          components: allComps.map((c) =>
            c.id === componentId
              ? {
                  ...c,
                  valueType: "formula",
                  customFormula: clonedFormula,
                  includesInTotal,
                  ...(typeof showInBreakdown === "boolean" ? { showInBreakdown } : {}),
                  humanFormula: readable,
                }
              : c
          ),
          savedIncludesInTotal: {
            ...vehDraft.savedIncludesInTotal,
            [componentId]: includesInTotal,
          },
          ...(mappedVarKey && Array.isArray(vehDraft.generalCostComponents)
            ? {
                generalCostComponents: vehDraft.generalCostComponents.map((g) =>
                  g.variableKey === mappedVarKey
                    ? {
                        ...g,
                        includesInTotal,
                        ...(typeof showInBreakdown === "boolean" ? { showInBreakdown } : {}),
                      }
                    : g
                ),
              }
            : {}),
        };
      };

      return {
        Mobil: updateVeh("Mobil", prev.Mobil),
        Motor: updateVeh("Motor", prev.Motor),
      };
    });
  };

  const handleToggleMutasiComponent = (vehicle: "Mobil" | "Motor", compId: string) => {
    setSamsatDraft((prev) => {
      if (vehicle === "Motor") {
        const nextActive = !prev.selectedComponentsR2[compId];
        return {
          ...prev,
          selectedComponentsR2: { ...prev.selectedComponentsR2, [compId]: nextActive },
          componentIncludesInTotalR2: { ...prev.componentIncludesInTotalR2, [compId]: nextActive },
        };
      }
      const nextActive = !prev.selectedComponents[compId];
      return {
        ...prev,
        selectedComponents: { ...prev.selectedComponents, [compId]: nextActive },
        componentIncludesInTotal: { ...prev.componentIncludesInTotal, [compId]: nextActive },
        savedComponentIncludesInTotal: { ...prev.savedComponentIncludesInTotal, [compId]: nextActive },
      };
    });
  };

  const parseIntDraft = (raw: string | undefined, fallback: number): number => {
    if (raw === undefined || raw === null) return fallback;
    const trimmed = String(raw).trim();
    if (trimmed === "") return fallback;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? Math.trunc(parsed) : Number.NaN;
  };

  const getCategoryMutasiIds = (cat: EditableWorkspaceCategoryId): string[] => {
    if (cat === "D") return mutasiMasukIds;
    if (cat === "E") return mutasiKeluarIds;
    return [];
  };

  const applySavedGeneralCategorySuccess = (
    category: EditableGeneralCategoryId,
    savedPayload: GeneralWorkspaceSnapshot<VehicleFormulaDraft>
  ) => {
    const cleanPersisted = cloneGeneralSnapshot({
      ...savedPayload,
      mutasiPrices: {},
    });
    setPersistedGeneral(cleanPersisted);
    setInitialGeneralSnapshot(JSON.stringify(cleanPersisted));
    if (category === "D" || category === "E") {
      const savedIds = new Set(getCategoryMutasiIds(category));
      setMutasiPricesDraft((prev) => {
        const next: Record<string, { r2?: string; r4?: string }> = {};
        for (const [k, v] of Object.entries(prev)) {
          if (!savedIds.has(k)) next[k] = v;
        }
        return next;
      });
    }
    setEditingCategories((prev) => ({ ...prev, [category]: false }));
    setPreEditSnapshots((prev) => {
      const next = { ...prev };
      delete next[category];
      return next;
    });
  };

  const handleSaveGeneralRulesCategory = async (
    category: EditableGeneralCategoryId,
    overrideSnapshot?: GeneralWorkspaceSnapshot<VehicleFormulaDraft>
  ): Promise<boolean> => {
    if (isSavingGeneralRules) return false;
    const currentLayanan = getCurrentLayanan();
    if (!currentLayanan || !persistedGeneral) return false;

    const sourceSnap = overrideSnapshot || currentGeneralSnapshot;
    const catMutasiIds = getCategoryMutasiIds(category);
    const savePayload = mergeGeneralCategorySlice({
      source: sourceSnap,
      target: persistedGeneral,
      category,
      mutasiCategoryItemIds: catMutasiIds,
    });

    const mobilTplId = resolveTemplateIdByService(currentLayanan, "Mobil");
    const motorTplId = resolveTemplateIdByService(currentLayanan, "Motor");
    const mobilBaseTemplate = estimationStore.getTemplate(mobilTplId);
    const motorBaseTemplate = estimationStore.getTemplate(motorTplId);

    setIsSavingGeneralRules(true);
    setGeneralRulesSaveError(null);
    try {
      const nationalItems = pricingStore.getNationalPricingItems();
      const mutasiNationalUpdates: Array<{ itemId: string; updates: Partial<SamsatCostItem> }> = [];
      const mutasiNationalSnapshots: Record<string, Partial<SamsatCostItem>> = {};

      if (category === "D" || category === "E") {
        const targetCategoryName = category === "D" ? "Mutasi Masuk" : "Mutasi Keluar";
        for (const item of nationalItems) {
          const itemCat = String(item.category || (item as any).kategori || "").trim();
          if (itemCat !== targetCategoryName) continue;
          const edited = savePayload.mutasiPrices?.[item.id];
          const wantsR4On = Boolean(savePayload.selectedComponents[item.id]);
          const wantsR2On = Boolean(savePayload.selectedComponentsR2[item.id]);
          const needsR4Unlock = wantsR4On && !getNationalActiveForVehicle(item, "Mobil");
          const needsR2Unlock = wantsR2On && !getNationalActiveForVehicle(item, "Motor");
          if (!edited && !needsR4Unlock && !needsR2Unlock) continue;

          const existingR4 = getNationalPriceForVehicle(item, "Mobil") ?? 0;
          const existingR2 = getNationalPriceForVehicle(item, "Motor") ?? 0;
          mutasiNationalSnapshots[item.id] = extractNationalRestoreUpdates(item);
          const parsedR4 =
            edited?.r4 !== undefined
              ? parseNonNegativeIntDraft(edited.r4 || "0", `Tarif Mobil (R4) ${item.name}`, 0)
              : { value: existingR4 };
          if (parsedR4.error) {
            setGeneralRulesSaveError(parsedR4.error);
            toast.error(parsedR4.error);
            return false;
          }
          const parsedR2 =
            edited?.r2 !== undefined
              ? parseNonNegativeIntDraft(edited.r2 || "0", `Tarif Motor (R2) ${item.name}`, 0)
              : { value: existingR2 };
          if (parsedR2.error) {
            setGeneralRulesSaveError(parsedR2.error);
            toast.error(parsedR2.error);
            return false;
          }

          const nextR4 = parsedR4.value!;
          const nextR2 = parsedR2.value!;
          const nextActiveR4 = item.active !== false && item.isActive !== false ? true : wantsR4On;
          const nextActiveR2 =
            item.activeR2 !== undefined || item.isActiveR2 !== undefined
              ? (item.activeR2 !== false && item.isActiveR2 !== false ? true : wantsR2On)
              : (nextActiveR4 || wantsR2On);

          mutasiNationalUpdates.push({
            itemId: item.id,
            updates: {
              basePrice: nextR4,
              biayaDasar: nextR4,
              basePriceR2: nextR2,
              biayaDasarR2: nextR2,
              active: nextActiveR4,
              isActive: nextActiveR4,
              activeR2: nextActiveR2,
              isActiveR2: nextActiveR2,
              vehicleScope: "ALL",
              tipeKendaraan: "Mobil & Motor",
              isConfigured: true,
            },
          });
        }
      }

      const dirtyRegionalUpdates: Array<{
        ruleId: string;
        opsenPkbMultiplier: number | null;
        opsenBbnkbMultiplier: number | null;
      }> = [];
      if (category === "A") {
        const parseRegionalPctToMultiplier = (raw: string, label: string): { value: number | null; error?: string } => {
          const trimmed = String(raw ?? "").trim();
          if (trimmed === "") return { value: null };
          const pct = Number(trimmed);
          if (!Number.isFinite(pct) || pct < 0 || pct > 100) {
            return { value: null, error: `${label} harus berada antara 0% hingga 100% (atau kosongkan jika belum dikonfigurasi).` };
          }
          return { value: Number((pct / 100).toFixed(6)) };
        };
        for (const r of regionalRules) {
          const cur = regionalOpsenDraft[r.id];
          const base = persistedRegionalOpsenDraft[r.id] || { opsenPkbPct: "", opsenBbnkbPct: "" };
          if (!cur) continue;
          if (cur.opsenPkbPct.trim() === base.opsenPkbPct.trim() && cur.opsenBbnkbPct.trim() === base.opsenBbnkbPct.trim()) {
            continue;
          }
          const parsedPkb = parseRegionalPctToMultiplier(cur.opsenPkbPct, `Persentase Opsen PKB (${r.namaProvinsi})`);
          if (parsedPkb.error) {
            setGeneralRulesSaveError(parsedPkb.error);
            toast.error(parsedPkb.error);
            return false;
          }
          const parsedBbn = parseRegionalPctToMultiplier(cur.opsenBbnkbPct, `Persentase Opsen BBNKB (${r.namaProvinsi})`);
          if (parsedBbn.error) {
            setGeneralRulesSaveError(parsedBbn.error);
            toast.error(parsedBbn.error);
            return false;
          }
          dirtyRegionalUpdates.push({
            ruleId: r.id,
            opsenPkbMultiplier: parsedPkb.value,
            opsenBbnkbMultiplier: parsedBbn.value,
          });
        }
      }

      const saveResult = await executeGeneralRulesSave({
        currentLayanan,
        mobilBaseTemplate,
        motorBaseTemplate,
        mobilDraft: savePayload.Mobil,
        motorDraft: savePayload.Motor,
        selectedComponents: savePayload.selectedComponents,
        selectedComponentsR2: savePayload.selectedComponentsR2,
        opsenPkb: {
          nominal: Number(savePayload.Mobil.opsenPkbNominal || "0") || 0,
          nominalR2: Number(savePayload.Motor.opsenPkbNominal || "0") || 0,
          enabled:
            savePayload.Mobil.generalCostComponents?.find((g) => g.variableKey === "opsenPkb")?.isActive ?? true,
          enabledR2:
            savePayload.Motor.generalCostComponents?.find((g) => g.variableKey === "opsenPkb")?.isActive ?? true,
          isGeneralNominalConfigured: true,
        },
        mutasiNationalUpdates,
        mutasiNationalSnapshots,
        deps: {
          updateTemplateAsync: (tpl) => estimationStore.updateTemplateAsync(tpl),
          applyConfigToAllSamsats: (serviceIdOrName, sourceConfig, options, overwriteMode) =>
            pricingStore.applyConfigToAllSamsats(serviceIdOrName, sourceConfig, options, overwriteMode),
          updateNationalDefault: (pricingItemId, updates) =>
            pricingStore.updateNationalDefault(pricingItemId, updates),
          getNationalItem: (pricingItemId) =>
            pricingStore.getNationalPricingItems().find((it) => it.id === pricingItemId),
        },
      });

      if (!saveResult.success) {
        const msg = saveResult.errorMessage || "Gagal menyimpan aturan estimasi ke server.";
        setGeneralRulesSaveError(msg);
        toast.error(msg);
        return false;
      }

      if (category === "A" && dirtyRegionalUpdates.length > 0) {
        for (const ru of dirtyRegionalUpdates) {
          const regRes = await updateRegionalRule(ru.ruleId, {
            opsenPkbMultiplier: ru.opsenPkbMultiplier,
            opsenBbnkbMultiplier: ru.opsenBbnkbMultiplier,
          });
          if (!regRes.success) {
            const regErr = regRes.error || `Gagal menyimpan aturan persentase Opsen wilayah '${ru.ruleId}'.`;
            setGeneralRulesSaveError(regErr);
            toast.error(regErr);
            return false;
          }
        }
      }

      broadcastMutationPulse();
      applySavedGeneralCategorySuccess(category, savePayload);
      const navLabel = WORKSPACE_NAV_ITEMS.find((it) => it.id === category)?.label || `Kategori ${category}`;
      toast.success(`Perubahan pada ${navLabel} (${currentLayanan}) berhasil disimpan.`);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Terjadi kesalahan saat menyimpan aturan estimasi.";
      setGeneralRulesSaveError(msg);
      toast.error(msg);
      return false;
    } finally {
      setIsSavingGeneralRules(false);
    }
  };

  // Regional Tarif Save / Reset / Standard Handlers (Combined Category TJOP)
  const applySelectRegionalRowDirect = (row: any) => {
    const built = buildSamsatDraft(row);
    setSelectedItem(row);
    setPersistedSamsatDraft(JSON.parse(JSON.stringify(built)));
    setSamsatDraft((prev) => ({
      ...built,
      selectedComponents: prev.selectedComponents,
      selectedComponentsR2: prev.selectedComponentsR2,
    }));
  };

  const handleRequestSelectRegionalRow = (row: any) => {
    if (!row || row.id === selectedItem?.id) return;
    const isRowEditActive =
      workspaceNav === "TJOP" &&
      editingCategories.TJOP &&
      (String(samsatDraft.biayaJasaR2) !== String(persistedSamsatDraft.biayaJasaR2) ||
        String(samsatDraft.biayaJasaR4) !== String(persistedSamsatDraft.biayaJasaR4) ||
        samsatDraft.jasaR2Enabled !== persistedSamsatDraft.jasaR2Enabled ||
        samsatDraft.jasaR4Enabled !== persistedSamsatDraft.jasaR4Enabled ||
        String(samsatDraft.biayaAntarSaja) !== String(persistedSamsatDraft.biayaAntarSaja) ||
        String(samsatDraft.biayaJemputSaja) !== String(persistedSamsatDraft.biayaJemputSaja) ||
        String(samsatDraft.biayaAntarJemput) !== String(persistedSamsatDraft.biayaAntarJemput) ||
        samsatDraft.antarJemputEnabled !== persistedSamsatDraft.antarJemputEnabled);

    if (isRowEditActive) {
      setPendingNavTarget({ type: "SAMSAT_ROW", row });
      return;
    }
    applySelectRegionalRowDirect(row);
  };

  const handleResetRowToStandard = (mode: "jasa" | "operasional") => {
    const dynStd = pricingStore.getServiceStandard(
      selectedItem?.serviceId || selectedItem?.layanan || getCurrentLayanan()
    );
    if (mode === "jasa") {
      setSamsatDraft((prev) => ({
        ...prev,
        biayaJasaR2: String(dynStd.biayaJasaR2),
        biayaJasaR4: String(dynStd.biayaJasaR4),
        biayaJasaLengkap: String(dynStd.biayaJasaR4),
        tarifStatus: "Standar",
      }));
    } else {
      setSamsatDraft((prev) => ({
        ...prev,
        biayaAntarSaja: String(dynStd.biayaAntarSaja),
        biayaJemputSaja: String(dynStd.biayaJemputSaja),
        biayaAntarJemput: String(dynStd.biayaAntarJemput),
        operationalTarifStatus: "Standar",
      }));
    }
  };

  const handleSaveRegionalCategory = async (
    category: EditableRegionalCategoryId
  ): Promise<boolean> => {
    const layanan = getCurrentLayanan();
    if (!layanan || isSavingStandard || isSavingSamsat) return false;

    const merged = mergeRegionalCategorySlice({
      sourceStd: stdDraft,
      targetStd: persistedStdDraft,
      sourceSamsat: samsatDraft,
      targetSamsat: persistedSamsatDraft,
      category,
    });

    const jasaR2Std = parseIntDraft(merged.std.biayaJasaR2, 0);
    const jasaR4Std = parseIntDraft(merged.std.biayaJasaR4, 0);
    const antarSajaStd = parseIntDraft(merged.std.biayaAntarSaja, 0);
    const jemputSajaStd = parseIntDraft(merged.std.biayaJemputSaja, 0);
    const antarJemputStd = parseIntDraft(merged.std.biayaAntarJemput, 0);

    const biayaJasaLengkapFallback = parseIntDraft(merged.samsat.biayaJasaLengkap, 0);
    const biayaJasaR4Num = parseIntDraft(merged.samsat.biayaJasaR4, biayaJasaLengkapFallback);
    const biayaJasaR2Num = parseIntDraft(merged.samsat.biayaJasaR2, 0);
    const biayaAntarJemputNum = parseIntDraft(merged.samsat.biayaAntarJemput, 0);
    const biayaAntarSajaNum = parseIntDraft(merged.samsat.biayaAntarSaja, biayaAntarJemputNum);
    const biayaJemputSajaNum = parseIntDraft(merged.samsat.biayaJemputSaja, biayaAntarJemputNum);

    if (
      !Number.isFinite(jasaR2Std) || jasaR2Std < 0 ||
      !Number.isFinite(jasaR4Std) || jasaR4Std < 0 ||
      !Number.isFinite(antarSajaStd) || antarSajaStd < 0 ||
      !Number.isFinite(jemputSajaStd) || jemputSajaStd < 0 ||
      !Number.isFinite(antarJemputStd) || antarJemputStd < 0 ||
      !Number.isFinite(biayaJasaR4Num) || biayaJasaR4Num < 0 ||
      !Number.isFinite(biayaJasaR2Num) || biayaJasaR2Num < 0 ||
      !Number.isFinite(biayaAntarJemputNum) || biayaAntarJemputNum < 0 ||
      !Number.isFinite(biayaAntarSajaNum) || biayaAntarSajaNum < 0 ||
      !Number.isFinite(biayaJemputSajaNum) || biayaJemputSajaNum < 0
    ) {
      toast.error("Nominal tarif harus berupa angka non-negatif yang valid!");
      return false;
    }

    const stdJasaChanged =
      String(merged.std.biayaJasaR2) !== String(persistedStdDraft.biayaJasaR2) ||
      String(merged.std.biayaJasaR4) !== String(persistedStdDraft.biayaJasaR4);
    const stdOpsChanged =
      String(merged.std.biayaAntarSaja) !== String(persistedStdDraft.biayaAntarSaja) ||
      String(merged.std.biayaJemputSaja) !== String(persistedStdDraft.biayaJemputSaja) ||
      String(merged.std.biayaAntarJemput) !== String(persistedStdDraft.biayaAntarJemput);

    const rowJasaChanged =
      Boolean(selectedItem) &&
      (String(merged.samsat.biayaJasaR2) !== String(persistedSamsatDraft.biayaJasaR2) ||
        String(merged.samsat.biayaJasaR4) !== String(persistedSamsatDraft.biayaJasaR4) ||
        merged.samsat.jasaR2Enabled !== persistedSamsatDraft.jasaR2Enabled ||
        merged.samsat.jasaR4Enabled !== persistedSamsatDraft.jasaR4Enabled);
    const rowOpsChanged =
      Boolean(selectedItem) &&
      (String(merged.samsat.biayaAntarSaja) !== String(persistedSamsatDraft.biayaAntarSaja) ||
        String(merged.samsat.biayaJemputSaja) !== String(persistedSamsatDraft.biayaJemputSaja) ||
        String(merged.samsat.biayaAntarJemput) !== String(persistedSamsatDraft.biayaAntarJemput) ||
        merged.samsat.antarJemputEnabled !== persistedSamsatDraft.antarJemputEnabled);

    const stdChanged = stdJasaChanged || stdOpsChanged;
    const rowChanged = rowJasaChanged || rowOpsChanged;

    setIsSavingStandard(true);
    setIsSavingSamsat(true);
    try {
      if (stdChanged) {
        await pricingStore.updateServiceStandard(layanan, {
          ...(stdJasaChanged ? { biayaJasaR2: jasaR2Std, biayaJasaR4: jasaR4Std } : {}),
          ...(stdOpsChanged
            ? {
                biayaAntarSaja: antarSajaStd,
                biayaJemputSaja: jemputSajaStd,
                biayaAntarJemput: antarJemputStd,
              }
            : {}),
        });
      }

      if (rowChanged && selectedItem) {
        const serviceId = selectedItem.serviceId
          ? resolveServiceId(String(selectedItem.serviceId))
          : resolveServiceId(selectedItem.layanan);
        const samsatId = selectedItem.samsatId
          ? resolveSamsatId(String(selectedItem.samsatId))
          : resolveSamsatId(selectedItem.wilayah);
        const effStd = {
          biayaJasaR2: jasaR2Std,
          biayaJasaR4: jasaR4Std,
          biayaAntarSaja: antarSajaStd,
          biayaJemputSaja: jemputSajaStd,
          biayaAntarJemput: antarJemputStd,
        };
        const nextTarifStatus: "Standar" | "Khusus" = rowJasaChanged
          ? (biayaJasaR4Num !== effStd.biayaJasaR4 || biayaJasaR2Num !== effStd.biayaJasaR2
              ? "Khusus"
              : "Standar")
          : (selectedItem.tarifStatus === "Khusus" || isRowTarifJasaCustom(selectedItem) ? "Khusus" : "Standar");
        const nextOpsStatus: "Standar" | "Khusus" = rowOpsChanged
          ? (biayaAntarSajaNum !== effStd.biayaAntarSaja ||
              biayaJemputSajaNum !== effStd.biayaJemputSaja ||
              biayaAntarJemputNum !== effStd.biayaAntarJemput
              ? "Khusus"
              : "Standar")
          : (selectedItem.operationalTarifStatus === "Khusus" || isRowOperationalCustom(selectedItem)
              ? "Khusus"
              : "Standar");

        const updatedRow: any = {
          ...selectedItem,
          serviceId,
          samsatId,
          biayaJasa: biayaJasaR4Num,
          biayaJasaLengkap: biayaJasaR4Num,
          biayaJasaR4: biayaJasaR4Num,
          biayaJasaR2: biayaJasaR2Num,
          jasaR4Enabled: merged.samsat.jasaR4Enabled,
          jasaR2Enabled: merged.samsat.jasaR2Enabled,
          jasaLengkapEnabled: merged.samsat.jasaR4Enabled,
          biayaAntarSaja: biayaAntarSajaNum,
          biayaJemputSaja: biayaJemputSajaNum,
          biayaAntarJemput: biayaAntarJemputNum,
          antarJemputEnabled: merged.samsat.antarJemputEnabled,
          antarJemputMode: merged.samsat.antarJemputMode,
          tarifStatus: nextTarifStatus,
          operationalTarifStatus: nextOpsStatus,
          biayaLainnya: merged.samsat.biayaLainnya.map((b) => ({
            id: b.id,
            label: b.label.trim(),
            nominal: Number(b.nominal) || 0,
            enabled: b.enabled,
            includesInTotal: b.includesInTotal,
          })),
          selectedComponents: { ...(persistedGeneral?.selectedComponents || samsatDraft.selectedComponents) },
        };
        await pricingStore.updateBiayaLayananRow(selectedItem.id, updatedRow);
      }

      if (stdChanged || rowChanged) {
        broadcastMutationPulse();
      }
      setPersistedStdDraft(merged.std);
      setPersistedSamsatDraft(JSON.parse(JSON.stringify(merged.samsat)));
      setEditingCategories((prev) => ({ ...prev, [category]: false }));
      setPreEditSnapshots((prev) => {
        const next = { ...prev };
        delete next[category];
        return next;
      });
      toast.success(`Perubahan Tarif & Biaya Operasional (${layanan}) berhasil disimpan.`);
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Gagal menyimpan perubahan ke server.");
      return false;
    } finally {
      setIsSavingStandard(false);
      setIsSavingSamsat(false);
    }
  };

  const handleStartEditCategory = (cat: EditableWorkspaceCategoryId) => {
    setPreEditSnapshots((prev) => ({
      ...prev,
      [cat]:
        cat === "TJOP"
          ? {
              std: { ...stdDraft },
              samsat: JSON.parse(JSON.stringify(samsatDraft)),
            }
          : {
              general: cloneGeneralSnapshot(currentGeneralSnapshot),
            },
    }));
    setEditingCategories((prev) => ({ ...prev, [cat]: true }));
  };

  const restoreCategorySliceFromSource = (
    cat: EditableWorkspaceCategoryId,
    source: {
      general?: GeneralWorkspaceSnapshot<VehicleFormulaDraft>;
      std?: RegionalStandardDraft;
      samsat?: SamsatFeeDraft;
    }
  ) => {
    if (cat === "TJOP") {
      if (!source.std || !source.samsat) return;
      const merged = mergeRegionalCategorySlice({
        sourceStd: source.std,
        targetStd: stdDraft,
        sourceSamsat: source.samsat,
        targetSamsat: samsatDraft,
        category: cat,
      });
      setStdDraft(merged.std);
      setSamsatDraft(merged.samsat);
      return;
    }
    if (!source.general) return;
    const restored = mergeGeneralCategorySlice({
      source: source.general,
      target: currentGeneralSnapshot,
      category: cat,
      mutasiCategoryItemIds: getCategoryMutasiIds(cat),
    });
    setVehicleDrafts({ Mobil: restored.Mobil, Motor: restored.Motor });
    setSamsatDraft((prev) => ({
      ...prev,
      selectedComponents: restored.selectedComponents,
      selectedComponentsR2: restored.selectedComponentsR2,
    }));
    setMutasiPricesDraft(restored.mutasiPrices);
  };

  const handleResetCategory = (cat: EditableWorkspaceCategoryId) => {
    if (cat === "TJOP") {
      restoreCategorySliceFromSource(cat, { std: persistedStdDraft, samsat: persistedSamsatDraft });
      return;
    }
    if (cat === "A") {
      setRegionalOpsenDraft(persistedRegionalOpsenDraft);
    }
    if (!persistedGeneral) return;
    restoreCategorySliceFromSource(cat, { general: persistedGeneral });
  };

  const handleCancelCategoryEdit = (cat: EditableWorkspaceCategoryId) => {
    const preEdit = preEditSnapshots[cat];
    if (preEdit) {
      restoreCategorySliceFromSource(cat, preEdit);
    } else {
      handleResetCategory(cat);
    }
    if (cat === "C") {
      setFormulaModalTarget(null);
    }
    setEditingCategories((prev) => ({ ...prev, [cat]: false }));
    setPreEditSnapshots((prev) => {
      const next = { ...prev };
      delete next[cat];
      return next;
    });
  };

  const handleSaveCategory = async (cat: EditableWorkspaceCategoryId): Promise<boolean> => {
    if (cat === "TJOP") {
      return handleSaveRegionalCategory(cat);
    }
    return handleSaveGeneralRulesCategory(cat);
  };

  const handleSaveAllDirtyCategories = async (): Promise<boolean> => {
    const order: EditableWorkspaceCategoryId[] = ["A", "B", "C", "D", "E", "TJOP"];
    let workingGeneral = cloneGeneralSnapshot(currentGeneralSnapshot);
    for (const cat of order) {
      if (!dirtyByCategory[cat]) continue;
      if (cat === "TJOP") {
        const ok = await handleSaveRegionalCategory(cat);
        if (!ok) return false;
      } else {
        const ok = await handleSaveGeneralRulesCategory(cat, workingGeneral);
        if (!ok) return false;
        workingGeneral = mergeGeneralCategorySlice({
          source: workingGeneral,
          target: workingGeneral,
          category: cat,
          mutasiCategoryItemIds: getCategoryMutasiIds(cat),
        });
      }
    }
    return true;
  };
  saveAllDirtyCategoriesRef.current = handleSaveAllDirtyCategories;

  const handleRequestSelectNav = (nextNav: WorkspaceNavId) => {
    if (nextNav === workspaceNav) return;
    if (workspaceNav !== "SIM" && workspaceNav !== "AUDIT" && dirtyByCategory[workspaceNav]) {
      setPendingNavTarget({ type: "NAV", nav: nextNav });
      return;
    }
    if (workspaceNav !== "SIM" && workspaceNav !== "AUDIT" && editingCategories[workspaceNav]) {
      setEditingCategories((prev) => ({ ...prev, [workspaceNav]: false }));
      setPreEditSnapshots((prev) => {
        const next = { ...prev };
        delete next[workspaceNav];
        return next;
      });
    }
    setWorkspaceNav(nextNav);
  };

  const handleResetSimulation = () => {
    setSimVehicle("Motor");
    setSimPkbRaw("1200000");
    setSimPkbExpiryDate(defaultSimTodayIso);
    setSimStnkExpiryDate(defaultSimTodayIso);
    setSimProgram("NORMAL");
    setSimNjkbRaw("150000000");
    setSimDeliveryMode("Antar & Jemput");
    setSimFreeBbn(false);
    setSimSamsatAsalId("");
    setSimSamsatTujuanId("");
    setSimGeneralManualValues({});
  };

  const openBulkEditDialog = () => {
    setApplyAllPolicy("PRESERVE_EXISTING_CUSTOM");
    setBulkFields({
      selected: {
        jasaR2: false,
        jasaR4: false,
        antarSaja: false,
        jemputSaja: false,
        antarJemput: false,
      },
      values: {
        jasaR2: String(parseIntDraft(stdDraft.biayaJasaR2, 0)),
        jasaR4: String(parseIntDraft(stdDraft.biayaJasaR4, 0)),
        antarSaja: String(parseIntDraft(stdDraft.biayaAntarSaja, 0)),
        jemputSaja: String(parseIntDraft(stdDraft.biayaJemputSaja, 0)),
        antarJemput: String(parseIntDraft(stdDraft.biayaAntarJemput, 0)),
      },
    });
    setBulkRegionLevel(
      selectedKabKota !== "all" && selectedProvinsi !== "all" && selectedProvinsi !== "unmapped"
        ? "KABKOTA"
        : selectedProvinsi !== "all" && selectedProvinsi !== "unmapped"
          ? "PROVINSI"
          : "ALL"
    );
    setBulkRegionProvinsi(selectedProvinsi !== "all" && selectedProvinsi !== "unmapped" ? selectedProvinsi : "");
    setBulkRegionKabKota(
      selectedKabKota !== "all" && selectedProvinsi !== "all" && selectedProvinsi !== "unmapped"
        ? selectedKabKota
        : ""
    );
    setBulkRegionSamsatIds([]);
    setIsApplyAllDialogOpen(true);
  };

  const handleSaveSingleSamsat = async (
    targetRow: any,
    values: SingleSamsatEditValues
  ): Promise<boolean> => {
    if (!targetRow || isSavingSamsat) return false;
    const jasaR2Num = parseIntDraft(values.biayaJasaR2, 0);
    const jasaR4Num = parseIntDraft(values.biayaJasaR4, 0);
    const antarSajaNum = parseIntDraft(values.biayaAntarSaja, 0);
    const jemputSajaNum = parseIntDraft(values.biayaJemputSaja, 0);
    const antarJemputNum = parseIntDraft(values.biayaAntarJemput, 0);

    if (
      !Number.isFinite(jasaR2Num) || jasaR2Num < 0 ||
      !Number.isFinite(jasaR4Num) || jasaR4Num < 0 ||
      !Number.isFinite(antarSajaNum) || antarSajaNum < 0 ||
      !Number.isFinite(jemputSajaNum) || jemputSajaNum < 0 ||
      !Number.isFinite(antarJemputNum) || antarJemputNum < 0
    ) {
      toast.error("Semua nominal tarif harus berupa angka non-negatif yang valid!");
      return false;
    }

    const effStd = pricingStore.getServiceStandard(
      targetRow.serviceId || targetRow.layanan || getCurrentLayanan()
    );
    const nextTarifStatus: "Standar" | "Khusus" =
      jasaR4Num !== effStd.biayaJasaR4 || jasaR2Num !== effStd.biayaJasaR2
        ? "Khusus"
        : "Standar";
    const nextOpsStatus: "Standar" | "Khusus" =
      antarSajaNum !== effStd.biayaAntarSaja ||
      jemputSajaNum !== effStd.biayaJemputSaja ||
      antarJemputNum !== effStd.biayaAntarJemput
        ? "Khusus"
        : "Standar";

    const serviceId = targetRow.serviceId
      ? resolveServiceId(String(targetRow.serviceId))
      : resolveServiceId(targetRow.layanan);
    const samsatId = targetRow.samsatId
      ? resolveSamsatId(String(targetRow.samsatId))
      : resolveSamsatId(targetRow.wilayah);

    setIsSavingSamsat(true);
    try {
      const updatedRow: any = {
        ...targetRow,
        serviceId,
        samsatId,
        biayaJasa: jasaR4Num,
        biayaJasaLengkap: jasaR4Num,
        biayaJasaR4: jasaR4Num,
        biayaJasaR2: jasaR2Num,
        ...(values.jasaR2Enabled !== undefined ? { jasaR2Enabled: values.jasaR2Enabled } : {}),
        ...(values.jasaR4Enabled !== undefined
          ? { jasaR4Enabled: values.jasaR4Enabled, jasaLengkapEnabled: values.jasaR4Enabled }
          : {}),
        ...(values.antarJemputEnabled !== undefined
          ? { antarJemputEnabled: values.antarJemputEnabled }
          : {}),
        biayaAntarSaja: antarSajaNum,
        biayaJemputSaja: jemputSajaNum,
        biayaAntarJemput: antarJemputNum,
        tarifStatus: nextTarifStatus,
        operationalTarifStatus: nextOpsStatus,
        selectedComponents: { ...(persistedGeneral?.selectedComponents || samsatDraft.selectedComponents) },
      };
      await pricingStore.updateBiayaLayananRow(targetRow.id, updatedRow);
      if (selectedItem?.id === targetRow.id) {
        applySelectRegionalRowDirect(updatedRow);
      }
      broadcastMutationPulse();
      toast.success(`Tarif Samsat ${targetRow.wilayah} berhasil diperbarui.`);
      return true;
    } catch (err: any) {
      toast.error(err?.message || "Gagal menyimpan tarif Samsat ke server.");
      return false;
    } finally {
      setIsSavingSamsat(false);
    }
  };

  const handleApplyAllConfirm = async () => {
    const currentLayanan = getCurrentLayanan();
    if (!currentLayanan) return;
    if (bulkRegionLevel === "PROVINSI" && !bulkRegionProvinsi.trim()) {
      toast.error("Pilih Provinsi target terlebih dahulu.");
      return;
    }
    if (bulkRegionLevel === "KABKOTA" && (!bulkRegionProvinsi.trim() || !bulkRegionKabKota.trim())) {
      toast.error("Pilih Provinsi dan Kabupaten/Kota target terlebih dahulu.");
      return;
    }

    const sel = bulkFields.selected;
    const applyJasaR2 = Boolean(sel.jasaR2);
    const applyJasaR4 = Boolean(sel.jasaR4);
    const applyAntarSaja = Boolean(sel.antarSaja);
    const applyJemputSaja = Boolean(sel.jemputSaja);
    const applyAntarJemput = Boolean(sel.antarJemput);
    const applyBiayaLayanan = applyJasaR2 || applyJasaR4;
    const applyBiayaTambahan = applyAntarSaja || applyJemputSaja || applyAntarJemput;

    if (!applyBiayaLayanan && !applyBiayaTambahan) {
      toast.error("Centang minimal satu field nominal yang akan diterapkan.");
      return;
    }

    const parsedJasaR2 = parseIntDraft(bulkFields.values.jasaR2, 0);
    const parsedJasaR4 = parseIntDraft(bulkFields.values.jasaR4, 0);
    const parsedAntarSaja = parseIntDraft(bulkFields.values.antarSaja, 0);
    const parsedJemputSaja = parseIntDraft(bulkFields.values.jemputSaja, 0);
    const parsedAntarJemput = parseIntDraft(bulkFields.values.antarJemput, 0);

    if (
      (applyJasaR2 && (!Number.isFinite(parsedJasaR2) || parsedJasaR2 < 0)) ||
      (applyJasaR4 && (!Number.isFinite(parsedJasaR4) || parsedJasaR4 < 0)) ||
      (applyAntarSaja && (!Number.isFinite(parsedAntarSaja) || parsedAntarSaja < 0)) ||
      (applyJemputSaja && (!Number.isFinite(parsedJemputSaja) || parsedJemputSaja < 0)) ||
      (applyAntarJemput && (!Number.isFinite(parsedAntarJemput) || parsedAntarJemput < 0))
    ) {
      toast.error("Semua nominal yang dipilih harus berupa angka non-negatif yang valid.");
      return;
    }

    setIsApplyingAll(true);
    try {
      const result = await pricingStore.applyConfigToAllSamsats(
        currentLayanan,
        {
          biayaJasaLengkap: applyJasaR4 ? parsedJasaR4 : parseIntDraft(stdDraft.biayaJasaR4, 0),
          biayaJasaR4: applyJasaR4 ? parsedJasaR4 : parseIntDraft(stdDraft.biayaJasaR4, 0),
          biayaJasaR2: applyJasaR2 ? parsedJasaR2 : parseIntDraft(stdDraft.biayaJasaR2, 0),
          jasaR4Enabled: true,
          jasaR2Enabled: true,
          jasaLengkapEnabled: true,
          biayaAntarSaja: applyAntarSaja ? parsedAntarSaja : parseIntDraft(stdDraft.biayaAntarSaja, 0),
          biayaJemputSaja: applyJemputSaja ? parsedJemputSaja : parseIntDraft(stdDraft.biayaJemputSaja, 0),
          biayaAntarJemput: applyAntarJemput ? parsedAntarJemput : parseIntDraft(stdDraft.biayaAntarJemput, 0),
          antarJemputEnabled: samsatDraft.antarJemputEnabled,
          antarJemputMode: samsatDraft.antarJemputMode,
        },
        {
          applyBiayaLayanan,
          applyBiayaTambahan,
          applyJasaR2,
          applyJasaR4,
          applyAntarSaja,
          applyJemputSaja,
          applyAntarJemput,
          applyKomponenSamsat: false,
          applyBiayaLainnya: false,
          applyAturanEstimasi: false,
          regionScope: activeBulkRegionScope,
        },
        applyAllPolicy
      );

      broadcastMutationPulse();
      setIsApplyAllDialogOpen(false);
      if (applyAllPolicy === "PRESERVE_EXISTING_CUSTOM" && result && result.preservedCount > 0) {
        toast.success(
          `Berhasil menerapkan perubahan ke ${result.updatedCount} Samsat! (${result.preservedCount} Samsat bertarif khusus tetap dipertahankan)`
        );
      } else {
        toast.success(
          `Berhasil menerapkan perubahan ke ${result?.updatedCount ?? applyAllMetrics.willUpdateCount} Samsat pada ${applyAllMetrics.scopeLabel}!`
        );
      }
    } catch (err: any) {
      toast.error(`Gagal menerapkan edit massal: ${err?.message || "Terjadi kesalahan sistem"}`);
    } finally {
      setIsApplyingAll(false);
    }
  };

  const currentLayanan = getCurrentLayanan();

  const formulaModalComp = useMemo(() => {
    if (!formulaModalTarget) return null;
    return (
      generalTemplates.Mobil?.components.find((c) => c.id === formulaModalTarget.componentId) ||
      generalTemplates.Motor?.components.find((c) => c.id === formulaModalTarget.componentId) ||
      null
    );
  }, [formulaModalTarget, generalTemplates]);

  const workspaceCounts: Partial<Record<WorkspaceNavId, string>> = useMemo(() => {
    const feeVis =
      vehicleDrafts.Mobil.serviceFeeInputSettings ||
      vehicleDrafts.Motor.serviceFeeInputSettings ||
      generalTemplates.Mobil?.serviceFeeInputSettings ||
      generalTemplates.Motor?.serviceFeeInputSettings ||
      {};
    const tabBFields = resolveTabBFieldDefinitions({
      generalR4: vehicleDrafts.Mobil.generalCostComponents,
      generalR2: vehicleDrafts.Motor.generalCostComponents,
      feeSettings: feeVis,
      templates: generalTemplates,
    });
    const bShownCount = tabBFields.filter((f) => f.showInForm).length;
    const bTotalCount = tabBFields.length;
    const unifiedC = buildUnifiedCatCRows(
      vehicleDrafts.Motor.components,
      vehicleDrafts.Mobil.components
    ).length;
    const auditEntriesCount = buildVariableAuditInventory({
      serviceName: getCurrentLayanan(),
      templates: generalTemplates,
      allTemplates,
      nationalPricingItems: masterPricingItems,
      serviceStandard: pricingStore.getServiceStandard(getCurrentLayanan() || "Perpanjangan 1 Tahun"),
      activeServiceConfig: pricingStore.getServiceFeeConfig(
        getCurrentLayanan() || "Perpanjangan 1 Tahun",
        selectedItem?.samsatId || samsatDraft.wilayah || operationalDefaults.defaultSamsatWilayah
      ),
      effectiveMutasiPrices,
      selectedMutasiR4: samsatDraft.selectedComponents,
      selectedMutasiR2: samsatDraft.selectedComponentsR2,
    }).length;
    return {
      B: `${bShownCount}/${bTotalCount}`,
      C: `${unifiedC}`,
      D: `${mutasiMasukRows.length}`,
      E: `${mutasiKeluarRows.length}`,
      TJOP: `${serviceTotalCount}`,
      AUDIT: `${auditEntriesCount}`,
    };
  }, [
    vehicleDrafts.Mobil.generalCostComponents,
    vehicleDrafts.Motor.generalCostComponents,
    vehicleDrafts.Mobil.serviceFeeInputSettings,
    vehicleDrafts.Motor.serviceFeeInputSettings,
    generalTemplates,
    allTemplates,
    masterPricingItems,
    selectedItem?.samsatId,
    samsatDraft.wilayah,
    samsatDraft.selectedComponents,
    samsatDraft.selectedComponentsR2,
    effectiveMutasiPrices,
    vehicleDrafts.Mobil.components,
    vehicleDrafts.Motor.components,
    mutasiMasukRows.length,
    mutasiKeluarRows.length,
    serviceTotalCount,
  ]);

  // 1. Front Catalog View when visiting /master-data/biaya-layanan (without :service slug)
  if (isCatalogView) {
    return (
      <BiayaLayananCatalogView
        catalogServices={catalogServices}
        masterServices={masterServices}
        biayaData={biayaData}
        allTemplates={allTemplates}
        masterPricingItems={masterPricingItems}
        isLoading={(isServicesLoading && !hasServicesSynced) || isPricingLoading}
        hasSynced={hasServicesSynced}
        error={servicesError}
        pricingError={pricingError}
        onRefresh={() => {
          void refreshServices();
          void pricingStore.initFromApi();
        }}
        onOpenService={(svcKey) => handleRequestOpenService(svcKey)}
        isRowCustomCheck={(row) => isRowAnyCustomOrOverridden(row)}
      />
    );
  }

  // 2. Loading & Error / Unknown Service Early States for Workspace
  if ((isServicesLoading && !hasServicesSynced) || isPricingLoading) {
    return (
      <div className="p-6 flex items-center justify-center gap-2 text-xs text-muted-foreground min-h-[320px]">
        <Loader2 className="w-4 h-4 animate-spin text-primary" />
        <span>Memuat Workspace Aturan Estimasi &amp; Tarif Layanan...</span>
      </div>
    );
  }

  if (servicesError || !activeService) {
    return (
      <div className="p-4 sm:p-6">
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-destructive">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {servicesError
                  ? "Gagal memuat data layanan"
                  : `Layanan "${activeServiceKey}" tidak ditemukan pada katalog.`}
              </p>
              <p className="text-[11px] opacity-90 mt-0.5">
                {servicesError || "Periksa kembali katalog layanan yang tersedia atau muat ulang halaman."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => navigate("/master-data/biaya-layanan")}
              className="h-8 text-xs gap-1.5 bg-background"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Kembali ke Katalog</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void refreshServices()}
              className="h-8 text-xs gap-1.5 bg-background"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Muat Ulang</span>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div id="estimation-workspace-v9" className="flex-1 flex flex-col bg-background min-h-0 h-full overflow-hidden">
      {generalRulesSaveError && (
        <div
          role="alert"
          className="shrink-0 mx-3.5 sm:mx-5 mt-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-1.5 text-xs text-destructive flex items-center gap-2"
        >
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{generalRulesSaveError}</span>
        </div>
      )}

      {/* Main 3-Pane Workspace Body: Fixed Category Rail + Center Vertical Scroll Only + Live Preview Icon Rail */}
      <div id="workspace-body" className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden items-stretch relative">
        <EstimationWorkspaceSidebar
          activeNav={workspaceNav}
          onSelectNav={handleRequestSelectNav}
          counts={workspaceCounts}
          dirtyNavs={dirtyByCategory}
          editingNavs={editingCategories}
        />

        <div className="flex-1 flex min-w-0 min-h-0 overflow-hidden relative">
          <main
            id="workspace-center-scroll"
            className="flex-1 min-w-0 min-h-0 @container overflow-y-auto overflow-x-hidden p-3.5 sm:p-5 bg-muted/15"
          >
            <div className="w-full max-w-none transition-all duration-200">
              {workspaceNav === "A" && (
                <WorkspaceCategoryAPanel
                  serviceName={currentLayanan}
                  supportsAdminStnkTnkb={hasAdminStnkTnkb(currentLayanan)}
                  vehicleDrafts={vehicleDrafts}
                  generalTemplates={generalTemplates}
                  isSaving={isSavingGeneralRules}
                  isEditing={editingCategories.A}
                  isDirty={dirtyByCategory.A}
                  onStartEdit={() => handleStartEditCategory("A")}
                  onResetCategory={() => handleResetCategory("A")}
                  onCancelEdit={() => handleCancelCategoryEdit("A")}
                  onSaveCategory={() => void handleSaveCategory("A")}
                  onUpdateParameter={handleUpdateGeneralVehicleParam}
                  onUpdateGeneralComponent={handleUpdateGeneralComponent}
                  onUpdateRoundingMultiple={handleUpdateRoundingMultiple}
                  regionalRules={regionalRules}
                  regionalOpsenDraft={regionalOpsenDraft}
                  onUpdateRegionalOpsenPct={handleUpdateRegionalOpsenPct}
                />
              )}

              {workspaceNav === "B" && (
                <WorkspaceCategoryBPanel
                  serviceName={currentLayanan}
                  supportsAdminStnkTnkb={hasAdminStnkTnkb(currentLayanan)}
                  vehicleDrafts={vehicleDrafts}
                  generalTemplates={generalTemplates}
                  isSaving={isSavingGeneralRules}
                  isEditing={editingCategories.B}
                  isDirty={dirtyByCategory.B}
                  onStartEdit={() => handleStartEditCategory("B")}
                  onResetCategory={() => handleResetCategory("B")}
                  onCancelEdit={() => handleCancelCategoryEdit("B")}
                  onSaveCategory={() => void handleSaveCategory("B")}
                  onUpdateParameter={handleUpdateGeneralVehicleParam}
                  onUpdateGeneralComponent={handleUpdateGeneralComponent}
                  onUpdateServiceFeeInputSettings={handleUpdateServiceFeeInputSettings}
                />
              )}

              {workspaceNav === "C" && (
                <WorkspaceCategoryCPanel
                  serviceName={currentLayanan}
                  vehicleDrafts={vehicleDrafts}
                  generalTemplates={generalTemplates}
                  isSaving={isSavingGeneralRules}
                  isDirty={dirtyByCategory.C}
                  onResetCategory={() => handleResetCategory("C")}
                  onCancelEdit={() => handleCancelCategoryEdit("C")}
                  onSaveCategory={() => void handleSaveCategory("C")}
                  onToggleUnifiedComponentActive={handleToggleUnifiedComponentActive}
                  onOpenFormulaModal={(componentId) =>
                    setFormulaModalTarget({ componentId })
                  }
                />
              )}

              {workspaceNav === "D" && (
                <WorkspaceMutasiPanel
                  kind="masuk"
                  rows={mutasiMasukRows}
                  samsatDraft={samsatDraft}
                  mutasiPrices={effectiveMutasiPrices}
                  activeSamsatLabel={selectedItem?.wilayah || samsatDraft.wilayah || operationalDefaults.defaultSamsatWilayah}
                  pricingError={pricingError}
                  isSaving={isSavingGeneralRules}
                  isEditing={editingCategories.D}
                  isDirty={dirtyByCategory.D}
                  onStartEdit={() => handleStartEditCategory("D")}
                  onResetCategory={() => handleResetCategory("D")}
                  onCancelEdit={() => handleCancelCategoryEdit("D")}
                  onSaveCategory={() => void handleSaveCategory("D")}
                  onReloadPricing={() => void pricingStore.initFromApi()}
                  onToggleMutasiComponent={handleToggleMutasiComponent}
                />
              )}

              {workspaceNav === "E" && (
                <WorkspaceMutasiPanel
                  kind="keluar"
                  rows={mutasiKeluarRows}
                  samsatDraft={samsatDraft}
                  mutasiPrices={effectiveMutasiPrices}
                  activeSamsatLabel={selectedItem?.wilayah || samsatDraft.wilayah || operationalDefaults.defaultSamsatWilayah}
                  pricingError={pricingError}
                  isSaving={isSavingGeneralRules}
                  isEditing={editingCategories.E}
                  isDirty={dirtyByCategory.E}
                  onStartEdit={() => handleStartEditCategory("E")}
                  onResetCategory={() => handleResetCategory("E")}
                  onCancelEdit={() => handleCancelCategoryEdit("E")}
                  onSaveCategory={() => void handleSaveCategory("E")}
                  onReloadPricing={() => void pricingStore.initFromApi()}
                  onToggleMutasiComponent={handleToggleMutasiComponent}
                />
              )}

              {workspaceNav === "TJOP" && (
                <WorkspaceRegionalTariffPanels
                  serviceName={currentLayanan}
                  isEditing={editingCategories.TJOP}
                  isDirty={dirtyByCategory.TJOP}
                  isSavingCategory={isSavingStandard || isSavingSamsat}
                  isSavingRow={isSavingSamsat}
                  onStartEdit={() => handleStartEditCategory("TJOP")}
                  onResetCategory={() => handleResetCategory("TJOP")}
                  onCancelEdit={() => handleCancelCategoryEdit("TJOP")}
                  onSaveCategory={() => void handleSaveCategory("TJOP")}
                  stdDraft={stdDraft}
                  onChangeStdDraft={(patch) => setStdDraft((prev) => ({ ...prev, ...patch }))}
                  searchTerm={searchTerm}
                  onSearchChange={(val) => {
                    setSearchTerm(val);
                    setCurrentPage(1);
                  }}
                  statusFilter={statusFilter}
                  onStatusFilterChange={(val) => {
                    setStatusFilter(val);
                    setCurrentPage(1);
                  }}
                  selectedProvinsi={selectedProvinsi}
                  onProvinsiChange={(val) => {
                    setSelectedProvinsi(val);
                    setCurrentPage(1);
                  }}
                  selectedKabKota={selectedKabKota}
                  onKabKotaChange={(val) => {
                    setSelectedKabKota(val);
                    setCurrentPage(1);
                  }}
                  kabKotaOptions={kabKotaFilterOptions}
                  rows={filteredData}
                  paginatedRows={paginatedData}
                  totalCount={serviceTotalCount}
                  currentPage={safeCurrentPage}
                  totalPages={totalPages}
                  onPageChange={setCurrentPage}
                  wilayahToProvinsiMap={wilayahToProvinsiMap}
                  wilayahToKabKotaMap={wilayahToKabKotaMap}
                  isRowTarifJasaCustom={isRowTarifJasaCustom}
                  isRowOperationalCustom={isRowOperationalCustom}
                  onSaveSingleSamsat={handleSaveSingleSamsat}
                  onOpenBulkEdit={() => {
                    if (!editingCategories.TJOP) return;
                    openBulkEditDialog();
                  }}
                />
              )}

              {workspaceNav === "SIM" && (
                <WorkspaceSimulationPanel
                  serviceName={currentLayanan}
                  generalTemplates={generalTemplates}
                  samsatOptions={validSamsatOptions}
                  selectedSamsatId={baseSelectedSamsatId}
                  selectedSamsatLabel={selectedItem?.wilayah || samsatDraft.wilayah || operationalDefaults.defaultSamsatWilayah}
                  simSamsatAsalId={effectiveSimSamsatAsalId}
                  onChangeSimSamsatAsalId={setSimSamsatAsalId}
                  simSamsatTujuanId={effectiveSimSamsatTujuanId}
                  onChangeSimSamsatTujuanId={setSimSamsatTujuanId}
                  onSelectSamsatId={(samsatId) => {
                    const found = biayaData.find(
                      (r) =>
                        r.layanan === currentLayanan &&
                        (r.samsatId === samsatId || resolveSamsatId(r.wilayah) === samsatId)
                    );
                    if (found) handleRequestSelectRegionalRow(found);
                  }}
                  samsatDraft={simSandboxSamsatDraft}
                  masterPricingItems={activeMasterPricingItems}
                  mutasiPrices={effectiveMutasiPrices}
                  mutasiPricesAsal={simMutasiPricesAsal}
                  mutasiPricesTujuan={simMutasiPricesTujuan}
                  simVehicle={simVehicle}
                  onChangeSimVehicle={setSimVehicle}
                  simPkbRaw={simPkbRaw}
                  onChangeSimPkbRaw={setSimPkbRaw}
                  simPkbExpiryDate={simPkbExpiryDate}
                  onChangeSimPkbExpiryDate={setSimPkbExpiryDate}
                  simStnkExpiryDate={simStnkExpiryDate}
                  onChangeSimStnkExpiryDate={setSimStnkExpiryDate}
                  simProgram={simProgram}
                  onChangeSimProgram={setSimProgram}
                  simNjkbRaw={simNjkbRaw}
                  onChangeSimNjkbRaw={setSimNjkbRaw}
                  simDeliveryMode={simDeliveryMode}
                  onChangeSimDeliveryMode={setSimDeliveryMode}
                  simFreeBbn={simFreeBbn}
                  onToggleSimFreeBbn={() => setSimFreeBbn((prev) => !prev)}
                  simGeneralManualValues={simGeneralManualValues}
                  onChangeSimGeneralManualValue={(key, val) =>
                    setSimGeneralManualValues((prev) => ({ ...prev, [key]: val }))
                  }
                  estimationDateOverride={defaultSimTodayIso}
                  hasUnsavedDraft={isAnyDirty}
                  onResetSimulation={handleResetSimulation}
                />
              )}

              {workspaceNav === "AUDIT" && (
                <WorkspaceVariableAuditPanel
                  serviceName={currentLayanan}
                  templates={generalTemplates}
                  allTemplates={allTemplates}
                  nationalPricingItems={masterPricingItems}
                  serviceStandard={pricingStore.getServiceStandard(currentLayanan)}
                  activeServiceConfig={pricingStore.getServiceFeeConfig(
                    currentLayanan,
                    baseSelectedSamsatId || selectedItem?.wilayah || samsatDraft.wilayah || operationalDefaults.defaultSamsatWilayah
                  )}
                  effectiveMutasiPrices={effectiveMutasiPrices}
                  selectedMutasiR4={samsatDraft.selectedComponents}
                  selectedMutasiR2={samsatDraft.selectedComponentsR2}
                />
              )}
            </div>
          </main>

          <EstimationLivePreviewSidebar
            open={previewOpen}
            onToggle={() => setPreviewOpen((prev) => !prev)}
            onClose={() => setPreviewOpen(false)}
            serviceName={currentLayanan}
            wilayahName={selectedItem?.wilayah || samsatDraft.wilayah || operationalDefaults.defaultSamsatWilayah}
            r2Total={livePreviewR2.grandTotal}
            r4Total={livePreviewR4.grandTotal}
            r2ActiveCount={livePreviewR2.items.length}
            r4ActiveCount={livePreviewR4.items.length}
            r2BreakdownTotalCount={generalTemplates.Motor.components.length}
            r4BreakdownTotalCount={generalTemplates.Mobil.components.length}
            r2Items={livePreviewR2.items.slice(0, 8).map((it) => ({
              id: it.id,
              name: it.name,
              amount: it.amount,
            }))}
            r4Items={livePreviewR4.items.slice(0, 8).map((it) => ({
              id: it.id,
              name: it.name,
              amount: it.amount,
            }))}
            tarifJasaR2={Number(samsatDraft.biayaJasaR2 || 0) || 0}
            tarifJasaR4={Number(samsatDraft.biayaJasaR4 || 0) || 0}
            jasaR2Enabled={samsatDraft.jasaR2Enabled}
            jasaR4Enabled={samsatDraft.jasaR4Enabled}
            biayaAntarSaja={Number(samsatDraft.biayaAntarSaja ?? samsatDraft.biayaAntarJemput ?? 0) || 0}
            biayaJemputSaja={Number(samsatDraft.biayaJemputSaja ?? samsatDraft.biayaAntarJemput ?? 0) || 0}
            biayaAntarJemput={Number(samsatDraft.biayaAntarJemput ?? 0) || 0}
            antarJemputEnabled={samsatDraft.antarJemputEnabled}
            feeVisibility={generalTemplates.Mobil?.serviceFeeInputSettings}
            hasUnsavedDraft={isAnyDirty}
            dirtyCategoryLabels={dirtyCategoryLabels}
          />
        </div>
      </div>

      {/* Category Switch / Unsaved Edit Confirmation Dialog */}
      <AlertDialog
        open={Boolean(pendingNavTarget)}
        onOpenChange={(open) => {
          if (!open && !isCategorySwitchSaving) {
            setPendingNavTarget(null);
          }
        }}
      >
        <AlertDialogContent id="workspace-category-guard-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Simpan Perubahan yang Belum Disimpan?</AlertDialogTitle>
            <AlertDialogDescription>
              Anda memiliki perubahan pada{" "}
              <strong>
                {WORKSPACE_NAV_ITEMS.find((it) => it.id === workspaceNav)?.label || `Kategori ${workspaceNav}`}
              </strong>{" "}
              yang belum disimpan. Pilih simpan perubahan atau buang perubahan sebelum melanjutkan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2">
            <AlertDialogCancel
              disabled={isCategorySwitchSaving}
              id="btn-cat-guard-stay"
              onClick={() => setPendingNavTarget(null)}
            >
              Tetap di Sini
            </AlertDialogCancel>
            <Button
              type="button"
              variant="outline"
              disabled={isCategorySwitchSaving}
              id="btn-cat-guard-discard"
              onClick={() => {
                const target = pendingNavTarget;
                if (!target) return;
                if (workspaceNav !== "SIM" && workspaceNav !== "AUDIT") {
                  handleCancelCategoryEdit(workspaceNav);
                }
                setPendingNavTarget(null);
                if (target.type === "NAV") {
                  setWorkspaceNav(target.nav);
                } else {
                  applySelectRegionalRowDirect(target.row);
                }
              }}
              className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              Buang Perubahan
            </Button>
            <AlertDialogAction
              disabled={isCategorySwitchSaving}
              id="btn-cat-guard-save-move"
              onClick={async (e) => {
                e.preventDefault();
                if (!pendingNavTarget || workspaceNav === "SIM" || workspaceNav === "AUDIT" || isCategorySwitchSaving) return;
                const target = pendingNavTarget;
                setIsCategorySwitchSaving(true);
                try {
                  const ok = await handleSaveCategory(workspaceNav);
                  if (ok) {
                    setPendingNavTarget(null);
                    if (target.type === "NAV") {
                      setWorkspaceNav(target.nav);
                    } else {
                      applySelectRegionalRowDirect(target.row);
                    }
                  }
                } finally {
                  setIsCategorySwitchSaving(false);
                }
              }}
            >
              {isCategorySwitchSaving ? "Menyimpan..." : "Simpan & Lanjutkan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Formula Editor Modal (Direct unified editing for Category C draft) */}
      {formulaModalTarget && formulaModalComp && (
        <FormulaEditorModal
          open={Boolean(formulaModalTarget)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setFormulaModalTarget(null);
          }}
          targetVehicle={
            generalTemplates.Mobil?.components.some((c) => c.id === formulaModalTarget.componentId)
              ? "Mobil"
              : "Motor"
          }
          component={formulaModalComp}
          serviceType={currentLayanan}
          templates={generalTemplates}
          simInput={(() => {
            const targetVeh: "Mobil" | "Motor" = generalTemplates.Mobil?.components.some(
              (c) => c.id === formulaModalTarget.componentId
            )
              ? "Mobil"
              : "Motor";
            const simAsalObj = validSamsatOptions.find((s) => s.id === effectiveSimSamsatAsalId);
            const simTujuanObj = validSamsatOptions.find((s) => s.id === effectiveSimSamsatTujuanId);
            const targetOffice = simTujuanObj || simAsalObj;
            const targetKodeProv = targetOffice?.kode_kabupaten_kota
              ? String(targetOffice.kode_kabupaten_kota).split(".")[0]
              : undefined;
            const serviceSlug = resolveServiceId(currentLayanan);
            const approvedRuleR4 = getApprovedRegionalRule({
              kodeProvinsi: targetKodeProv,
              namaProvinsi: targetOffice?.nama_provinsi,
              samsatId: effectiveSimSamsatTujuanId || effectiveSimSamsatAsalId,
              vehicleType: "Mobil",
              serviceSlug,
            });
            const approvedRuleR2 = getApprovedRegionalRule({
              kodeProvinsi: targetKodeProv,
              namaProvinsi: targetOffice?.nama_provinsi,
              samsatId: effectiveSimSamsatTujuanId || effectiveSimSamsatAsalId,
              vehicleType: "Motor",
              serviceSlug,
            });
            const activeFormulaRule = targetVeh === "Motor" ? approvedRuleR2 : approvedRuleR4;
            const pkbOverdue = calculateOverdueDuration(
              previewSimInput.tanggalJatuhTempo,
              previewSimInput.tanggalEstimasi,
              activeFormulaRule
                ? {
                    graceDays: activeFormulaRule.graceDays,
                    roundUpPartialMonth: activeFormulaRule.roundUpPartialMonth,
                  }
                : undefined
            );
            return {
              pkbDasar: simPkbRaw.trim() !== "" ? (Number(simPkbRaw) || 0) : 1_200_000,
              tahunTunggakan: pkbOverdue.years,
              bulanTunggakan: pkbOverdue.months,
              bulanKalender: pkbOverdue.months,
              njkb: simNjkbRaw.trim() !== "" ? (Number(simNjkbRaw) || 0) : 150_000_000,
              wilayahAsal: simAsalSamsatLabel,
              wilayahTujuan: simTujuanSamsatLabel,
              tanggalEstimasi: previewSimInput.tanggalEstimasi,
              tanggalBerlakuStnk: previewSimInput.tanggalBerlakuStnk,
              isFreePenalty: simProgram === "FREE Biaya Denda",
              isFreeBbn: simFreeBbn,
              approvedRegionalRule: activeFormulaRule,
              approvedRegionalRuleByVehicle: {
                Mobil: approvedRuleR4,
                Motor: approvedRuleR2,
              },
              biayaJasaR2: Number(simSandboxSamsatDraft.biayaJasaR2 || 0) || 0,
              biayaJasaR4: Number(simSandboxSamsatDraft.biayaJasaR4 || 0) || 0,
              biayaAntarJemput: Number(simSandboxSamsatDraft.biayaAntarJemput || 0) || 0,
            };
          })()}
          onSaveFormula={(compId, formula, incTotal, showInBreakdown) => {
            handleUpdateComponentFormula(compId, formula, incTotal, showInBreakdown);
            setFormulaModalTarget(null);
          }}
        />
      )}

      {/* Edit Massal Modal */}
      <WorkspaceBulkApplyModal
        open={isApplyAllDialogOpen}
        onOpenChange={setIsApplyAllDialogOpen}
        serviceName={currentLayanan}
        bulkRegionLevel={bulkRegionLevel}
        onChangeBulkRegionLevel={(lvl) => {
          setBulkRegionLevel(lvl);
          if (lvl === "ALL") {
            setBulkRegionProvinsi("");
            setBulkRegionKabKota("");
          } else if (lvl === "PROVINSI") {
            setBulkRegionKabKota("");
          }
        }}
        bulkRegionProvinsi={bulkRegionProvinsi}
        onChangeBulkRegionProvinsi={(prov) => {
          setBulkRegionProvinsi(prov);
          setBulkRegionKabKota("");
        }}
        bulkRegionKabKota={bulkRegionKabKota}
        onChangeBulkRegionKabKota={setBulkRegionKabKota}
        allKabKotaOptions={allKabKotaOptions}
        bulkFields={bulkFields}
        onToggleField={(key, checked) =>
          setBulkFields((prev) => ({
            ...prev,
            selected: { ...prev.selected, [key]: checked },
          }))
        }
        onChangeFieldValue={(key, digits) =>
          setBulkFields((prev) => ({
            ...prev,
            values: { ...prev.values, [key]: digits },
          }))
        }
        applyAllPolicy={applyAllPolicy}
        onChangeApplyAllPolicy={setApplyAllPolicy}
        applyAllMetrics={applyAllMetrics}
        isApplyingAll={isApplyingAll}
        onConfirm={() => void handleApplyAllConfirm()}
      />
    </div>
  );
}
