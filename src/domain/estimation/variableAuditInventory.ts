/**
 * Pure Domain Inventory Builder for Code-to-UI Transparency & Variable Audit
 * Surfaces all estimation, formula, fee, incidental, Samsat tariff, conditional,
 * hardcoded, and legacy variables so admins can audit before cleanup decisions.
 */

import type {
  EstimationComponentRule,
  EstimationGeneralVariableKey,
  EstimationTemplateConfig,
  GeneralCostComponentConfig,
  ServiceFeeInputVisibilityConfig,
} from "./types";
import {
  GENERAL_COMPONENT_METADATA,
  GENERAL_COMPONENT_ORDER,
  resolveTemplateGeneralCostComponents,
} from "./generalRulesHelpers";
import {
  formatFormulaReadable,
  getDefaultFormulaSpecForComponent,
} from "./formulaBuilder";
import type {
  SamsatCostItem,
  ServiceFeeConfig,
  ServiceStandardPricing,
} from "../pricing/types";

export type VariableVisibilityStatus =
  | "TERLIHAT_EDITABLE"
  | "TERLIHAT_PARSIAL"
  | "TERSEMBUNYI_UI"
  | "HARDCODED_KODE"
  | "LEGACY_AKTIF"
  | "LEGACY_PENSIUN";

export type VariableAuditGroup =
  | "ESTIMASI_PARAMETER"
  | "FORMULA_RULE"
  | "KOMPONEN_BIAYA"
  | "INSIDENTAL"
  | "TARIF_SAMSAT"
  | "BIAYA_LAYANAN_TJOP"
  | "ORDER_AND_PUBLIC"
  | "HARDCODED"
  | "LEGACY";

export type Phase2gClassification = "KEEP" | "MIGRATE" | "REMOVE" | "PENDING";

export interface VariableAuditEntry {
  id: string;
  label: string;
  code: string;
  category: string;
  auditGroup: VariableAuditGroup;
  services: string;
  vehicles: string;
  valueSource: string;
  currentValue: string;
  usageCondition: string;
  activeStatus: string;
  visibilityStatus: VariableVisibilityStatus;
  phase2gDecision?: Phase2gClassification;
  uiLocation: string;
  consumers: string[];
  notes: string;
}

export interface VariableAuditBuildParams {
  serviceName?: string;
  templates?: {
    Mobil?: EstimationTemplateConfig | null;
    Motor?: EstimationTemplateConfig | null;
  };
  allTemplates?: EstimationTemplateConfig[];
  nationalPricingItems?: SamsatCostItem[];
  serviceStandard?: ServiceStandardPricing | null;
  activeServiceConfig?: ServiceFeeConfig | null;
  effectiveMutasiPrices?: Record<
    string,
    { r2?: string; r4?: string; isOverrideR2?: boolean; isOverrideR4?: boolean }
  >;
  selectedMutasiR4?: Record<string, boolean>;
  selectedMutasiR2?: Record<string, boolean>;
}

const fmtRp = (val: unknown): string => {
  const num = Number(val);
  if (!Number.isFinite(num)) return "Belum teridentifikasi";
  return `Rp ${Math.round(num).toLocaleString("id-ID")}`;
};

const fmtOptRp = (val: unknown): string => {
  if (val === null || val === undefined || val === "") {
    return "Belum teridentifikasi (NULL)";
  }
  return fmtRp(val);
};

function resolvePairTemplates(params: VariableAuditBuildParams): {
  r2?: EstimationTemplateConfig | null;
  r4?: EstimationTemplateConfig | null;
  all: EstimationTemplateConfig[];
} {
  const all = Array.isArray(params.allTemplates) ? params.allTemplates : [];
  const r2 =
    params.templates?.Motor ??
    all.find(
      (t) =>
        t.vehicleType === "Motor" &&
        (!params.serviceName || t.serviceType === params.serviceName)
    ) ??
    null;
  const r4 =
    params.templates?.Mobil ??
    all.find(
      (t) =>
        t.vehicleType === "Mobil" &&
        (!params.serviceName || t.serviceType === params.serviceName)
    ) ??
    null;
  return { r2, r4, all };
}

function buildMasterParameterEntries(
  params: VariableAuditBuildParams,
  r2?: EstimationTemplateConfig | null,
  r4?: EstimationTemplateConfig | null
): VariableAuditEntry[] {
  const svcScope = params.serviceName || "Tahunan, 5 Tahunan, Balik Nama, Mutasi AS, Mutasi LD";
  const r2Koef = r2 ? `${Math.round((r2.koefisienDenda <= 1 ? r2.koefisienDenda * 100 : r2.koefisienDenda) * 100) / 100}%` : "Belum teridentifikasi";
  const r4Koef = r4 ? `${Math.round((r4.koefisienDenda <= 1 ? r4.koefisienDenda * 100 : r4.koefisienDenda) * 100) / 100}%` : "Belum teridentifikasi";
  const r2Div = r2?.pembagiBulan ?? "Belum teridentifikasi (fallback 12)";
  const r4Div = r4?.pembagiBulan ?? "Belum teridentifikasi (fallback 12)";
  const roundVal = r4?.kelipatanPembulatan ?? r2?.kelipatanPembulatan;

  return [
    {
      id: "param-koefisienDenda",
      label: "Koefisien Denda PKB (% / thn)",
      code: "koefisienDenda / a1.koefisienDenda",
      category: "Parameter Rumus (A1)",
      auditGroup: "ESTIMASI_PARAMETER",
      services: svcScope,
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database + Input Pengguna (Tab A1)",
      currentValue: `R2: ${r2Koef} | R4: ${r4Koef}`,
      usageCondition: "Dipakai saat menghitung Denda PKB Tertunggak & Denda PKB Pajak Baru; dibatalkan jika Program = PEMUTIHAN.",
      activeStatus: "Aktif",
      visibilityStatus: "TERLIHAT_EDITABLE",
      uiLocation: "Tab A. Master Parameter (A1)",
      consumers: ["estimationEngine.ts", "formulaBuilder.ts", "BiayaLayanan.tsx"],
      notes: "Disinkronkan R2 dan R4 secara independen ke estimation_templates.",
    },
    {
      id: "param-pembagiBulan",
      label: "Pembagi Bulan Denda",
      code: "pembagiBulan / a1.pembagiBulan",
      category: "Parameter Rumus (A1)",
      auditGroup: "ESTIMASI_PARAMETER",
      services: svcScope,
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database + Input Pengguna (Tab A1), fallback hardcoded 12",
      currentValue: `R2: ${r2Div} | R4: ${r4Div}`,
      usageCondition: "Dipakai saat menghitung denda bulanan (denda-pkb-pajak-baru).",
      activeStatus: "Aktif",
      visibilityStatus: "TERLIHAT_EDITABLE",
      uiLocation: "Tab A. Master Parameter (A1)",
      consumers: ["estimationEngine.ts", "formulaBuilder.ts", "BiayaLayanan.tsx"],
      notes: "Sebagian row template lama di DB tidak menyertakan field ini sehingga runtime fallback ke 12.",
    },
    {
      id: "param-swdklljPokok",
      label: "SWDKLLJ Pokok",
      code: "swdklljPokok / a2.swdklljPokok",
      category: "Nominal Denda & Biaya Proses (A2)",
      auditGroup: "ESTIMASI_PARAMETER",
      services: svcScope,
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database + Input Pengguna (Tab A2 & A3)",
      currentValue: `R2: ${fmtOptRp(r2?.swdklljPokok)} | R4: ${fmtOptRp(r4?.swdklljPokok)}`,
      usageCondition: "Dipakai untuk SWDKLLJ tertunggak/baru dan sinkron dua arah dengan generalCostComponents[swdkllj].",
      activeStatus: "Aktif",
      visibilityStatus: "TERLIHAT_PARSIAL",
      uiLocation: "Tab A. Master Parameter (A2 & A3 duplikat sinkron)",
      consumers: ["estimationEngine.ts", "formulaBuilder.ts", "BiayaLayanan.tsx", "samsatTemplateSync.ts"],
      notes: "Teredit di dua blok UI (A2 dan A3) lalu disinkronkan bersama komponen SWDKLLJ Tab C.",
    },
    {
      id: "param-dendaSwdklljPokok",
      label: "Denda SWDKLLJ Pokok",
      code: "dendaSwdklljPokok / a2.dendaSwdklljPokok",
      category: "Nominal Denda & Biaya Proses (A2)",
      auditGroup: "ESTIMASI_PARAMETER",
      services: svcScope,
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database + Input Pengguna (Tab A2)",
      currentValue: `R2: ${fmtOptRp(r2?.dendaSwdklljPokok)} | R4: ${fmtOptRp(r4?.dendaSwdklljPokok)}`,
      usageCondition: "Dikenakan saat terdapat tunggakan tahun/bulan SWDKLLJ; nol saat PEMUTIHAN.",
      activeStatus: "Aktif",
      visibilityStatus: "TERLIHAT_EDITABLE",
      uiLocation: "Tab A. Master Parameter (A2)",
      consumers: ["estimationEngine.ts", "formulaBuilder.ts", "BiayaLayanan.tsx"],
      notes: "Nilai master R2 dan R4 terpisah di DB.",
    },
    {
      id: "param-biayaCetakSkp",
      label: "Biaya Proses dan ACC ID (A2 -> cetak-skp)",
      code: "biayaCetakSkp / a2.biayaCetakSkp",
      category: "Nominal Denda & Biaya Proses (A2)",
      auditGroup: "ESTIMASI_PARAMETER",
      services: "Tahunan & 5 Tahunan (input A2 tampil di semua template)",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Input Pengguna (Tab A2) -> Database -> Engine CETAK_SKP",
      currentValue: `R2: ${fmtOptRp(r2?.biayaCetakSkp)} | R4: ${fmtOptRp(r4?.biayaCetakSkp)}`,
      usageCondition: "Dipakai penuh oleh komponen cetak-skp (ADM-04/05) saat tahunTunggakan + bulanTunggakan > 0.",
      activeStatus: "Aktif (A2-driven)",
      visibilityStatus: "TERLIHAT_EDITABLE",
      uiLocation: "Tab A. Master Parameter (A2) -> Komponen cetak-skp (Tab C)",
      consumers: ["BiayaLayanan.tsx", "estimationEngine.ts", "formulaBuilder.ts", "CalculationExplanationModal.tsx", "BuatOrder.tsx", "publicPricingEstimator.ts"],
      notes: "Wajib mengikuti input Tab A2 tanpa nominal hardcoded pengganti; seed defaultTemplates masih menyimpan angka awal (50k/100k) hanya bila DB belum di-seed. Terpisah dari mutasi-cetak-skp (MK-12).",
    },
    {
      id: "param-adminStnk",
      label: "Admin STNK (PNBP)",
      code: "adminStnk / a2.adminStnk",
      category: "Nominal Denda & Biaya Proses (A2)",
      auditGroup: "ESTIMASI_PARAMETER",
      services: "5 Tahunan, Balik Nama, Mutasi AS, Mutasi LD (Tahunan = 0 di engine)",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database + Input Pengguna (Tab A2 & A3)",
      currentValue: `R2: ${fmtOptRp(r2?.adminStnk)} | R4: ${fmtOptRp(r4?.adminStnk)}`,
      usageCondition: "BUILTIN_RULE_HANDLERS.ADMIN_STNK mengembalikan 0 pada layanan Tahunan, tetapi prop supportsAdminStnkTnkb belum menyembunyikan input di UI Tab A2.",
      activeStatus: "Aktif (Tahunan: 0 di template_rule; aktif jika B2=fixed)",
      visibilityStatus: "TERLIHAT_PARSIAL",
      uiLocation: "Tab A. Master Parameter (A2 & A3 duplikat)",
      consumers: ["BiayaLayanan.tsx", "WorkspaceCategoryPanels.tsx", "estimationEngine.ts", "generalCostVariables.ts"],
      notes: "Ketidaksinkronan UI: input muncul di Tahunan walau rule bawaan memaksa 0 (kecuali mode B2 diubah ke fixed).",
    },
    {
      id: "param-adminTnkb",
      label: "Admin TNKB / Plat (PNBP)",
      code: "adminTnkb / a2.adminTnkb",
      category: "Nominal Denda & Biaya Proses (A2)",
      auditGroup: "ESTIMASI_PARAMETER",
      services: "5 Tahunan, Balik Nama, Mutasi AS, Mutasi LD (Tahunan = 0 di engine)",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database + Input Pengguna (Tab A2 & A3)",
      currentValue: `R2: ${fmtOptRp(r2?.adminTnkb)} | R4: ${fmtOptRp(r4?.adminTnkb)}`,
      usageCondition: "Sama seperti adminStnk: rule bawaan mengembalikan 0 pada Tahunan kecuali B2 diset fixed.",
      activeStatus: "Aktif (Tahunan: 0 di template_rule; aktif jika B2=fixed)",
      visibilityStatus: "TERLIHAT_PARSIAL",
      uiLocation: "Tab A. Master Parameter (A2 & A3 duplikat)",
      consumers: ["BiayaLayanan.tsx", "WorkspaceCategoryPanels.tsx", "estimationEngine.ts", "generalCostVariables.ts"],
      notes: "Terdapat duplikasi input A2 vs A3 dan prop supportsAdminStnkTnkb tidak memfilter tampilan Tab A.",
    },
    {
      id: "param-opsenPkbNominal",
      label: "OPSEN PKB Master Nominal (Root Template)",
      code: "template.opsenPkbNominal / a2.opsenPkbNominal",
      category: "Parameter Template Internal",
      auditGroup: "ESTIMASI_PARAMETER",
      services: svcScope,
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database (disinkronkan dari Tab A3 generalCostComponents[opsenPkb])",
      currentValue: `R2: ${fmtOptRp(r2?.opsenPkbNominal)} | R4: ${fmtOptRp(r4?.opsenPkbNominal)}`,
      usageCondition: "Jika > 0 pada Tahunan / 5 Tahunan dan tidak dinonaktifkan, engine diam-diam menyuntikkan baris opsen-pkb walau tidak ada di daftar awal Tab C!",
      activeStatus: "Aktif (tersembunyi dari blok A2)",
      visibilityStatus: "TERSEMBUNYI_UI",
      uiLocation: "Tidak ada di A2; disinkronkan lewat A3 (OPSEN PKB)",
      consumers: ["BiayaLayanan.tsx", "estimationEngine.ts", "samsatTemplateSync.ts", "estimationValidator.ts"],
      notes: "Berpotensi menyuntikkan item opsen-pkb di Tahunan/5 Tahunan saat nilai > 0.",
    },
    {
      id: "param-templateBiayaJasa",
      label: "Biaya Jasa Root Template",
      code: "template.biayaJasa",
      category: "Parameter Template Internal",
      auditGroup: "ESTIMASI_PARAMETER",
      services: svcScope,
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database (ditimpa komponen JASA Tab C & override TJOP)",
      currentValue: `R2: ${fmtOptRp(r2?.biayaJasa)} | R4: ${fmtOptRp(r4?.biayaJasa)}`,
      usageCondition: "Dipakai handler JASA/PROSES_DAN_JASA_MUTASI bila tidak ada override TJOP atau standar.",
      activeStatus: "Aktif (Fallback)",
      visibilityStatus: "TERSEMBUNYI_UI",
      uiLocation: "Tidak ada input langsung di Tab A; tertimpa otomatis dari TJOP & komponen jasa",
      consumers: ["BiayaLayanan.tsx", "estimationEngine.ts", "unifiedEstimator.ts"],
      notes: "Sumber tarif jasa kanonis sebenarnya ada di Tab TJOP (Tarif & Biaya Operasional).",
    },
    {
      id: "param-kelipatanPembulatan",
      label: "Kelipatan Pembulatan Estimasi",
      code: "kelipatanPembulatan",
      category: "Aturan Pembulatan (A4)",
      auditGroup: "ESTIMASI_PARAMETER",
      services: svcScope,
      vehicles: "Shared Motor R2 & Mobil R4",
      valueSource: "Database + Input Pengguna (Tab A4)",
      currentValue: roundVal ? fmtRp(roundVal) : "Belum teridentifikasi (default 1000)",
      usageCondition: "Mengatur pembulatan total estimasi/Samsat pada applyUnifiedRoundingPolicy(); tidak mengubah pembulatan internal Rp 1.000 pada rule PKB/Denda.",
      activeStatus: "Aktif",
      visibilityStatus: "TERLIHAT_PARSIAL",
      uiLocation: "Tab A. Master Parameter (A4)",
      consumers: ["BiayaLayanan.tsx", "unifiedEstimator.ts", "BuatOrder.tsx", "CalculationExplanationModal.tsx"],
      notes: "Nilai A4 berlaku sama untuk R2 & R4; Public Estimator memakai mode pembulatan berbeda (SINGLE_GRAND_TOTAL_INTO_SAMSAT).",
    },
  ];
}

function buildGeneralAndTabBEntries(
  params: VariableAuditBuildParams,
  r2?: EstimationTemplateConfig | null,
  r4?: EstimationTemplateConfig | null
): VariableAuditEntry[] {
  const entries: VariableAuditEntry[] = [];
  const svcScope = params.serviceName || "Semua layanan estimasi";
  const r2Gen = resolveTemplateGeneralCostComponents(r2 || null);
  const r4Gen = resolveTemplateGeneralCostComponents(r4 || null);

  for (const key of GENERAL_COMPONENT_ORDER) {
    const meta = GENERAL_COMPONENT_METADATA[key];
    const g2: GeneralCostComponentConfig | undefined = r2Gen.find((g) => g.variableKey === key);
    const g4: GeneralCostComponentConfig | undefined = r4Gen.find((g) => g.variableKey === key);
    const isDivergentMode = g2 && g4 && g2.nominalSourceMode !== g4.nominalSourceMode;
    entries.push({
      id: `gen-${key}`,
      label: `${meta.label} (${meta.variableKey})`,
      code: `generalCostComponents[${key}] / b1.${key}`,
      category: "Variabel General (A3 & B2)",
      auditGroup: "KOMPONEN_BIAYA",
      services: svcScope,
      vehicles: "Motor R2 & Mobil R4",
      valueSource: `R4: ${g4?.nominalSourceMode || "Belum teridentifikasi"} | R2: ${g2?.nominalSourceMode || "Belum teridentifikasi"}`,
      currentValue: `R2: ${fmtOptRp(g2?.defaultValue)} (showForm=${g2?.showInForm !== false}) | R4: ${fmtOptRp(g4?.defaultValue)} (showForm=${g4?.showInForm !== false})`,
      usageCondition: "Dipakai Tab A3, kontrol B2, Simulasi Real-Time, Formula Editor (b1.*), dan Buat Order (generalCostVariables).",
      activeStatus: g4?.isActive !== false || g2?.isActive !== false ? "Aktif" : "Nonaktif",
      visibilityStatus: isDivergentMode ? "TERLIHAT_PARSIAL" : "TERLIHAT_EDITABLE",
      uiLocation: "Tab A (A3 Nominal R2/R4) & Tab B (B2 Visibilitas + Sumber Nilai bersama)",
      consumers: ["BiayaLayanan.tsx", "WorkspaceCategoryPanels.tsx", "generalCostVariables.ts", "estimationEngine.ts", "BuatOrder.tsx"],
      notes: "Edit Tab B (showInForm & sumber nilai) menimpa R2 dan R4 sekaligus serta hanya membaca tampilan sumber dari R4; properti per-item includesInTotal / showInBreakdown tidak diekspos di Tab B.",
    });
  }

  const feeVis: ServiceFeeInputVisibilityConfig =
    r4?.serviceFeeInputSettings || r2?.serviceFeeInputSettings || {};
  const tabBSwitches: Array<{
    key: keyof ServiceFeeInputVisibilityConfig;
    label: string;
    note: string;
    status: VariableVisibilityStatus;
  }> = [
    { key: "samsatAsalShowInForm", label: "Visibilitas Samsat Asal", status: "TERLIHAT_PARSIAL", note: "Cek dirty signature B pada workspaceCategoryDrafts perlu dipastikan mencantumkan key lokasi." },
    { key: "samsatTujuanShowInForm", label: "Visibilitas Samsat Tujuan", status: "TERLIHAT_PARSIAL", note: "Mutasi memakai Samsat Tujuan; layanan non-mutasi tetap menampilkan switch B1." },
    { key: "pkbBerlakuSdShowInForm", label: "Visibilitas Tanggal Berlaku PKB", status: "TERLIHAT_EDITABLE", note: "Terkoneksi ke input jatuh tempo PKB di BuatOrder & Simulasi." },
    { key: "masaBerlakuStnkShowInForm", label: "Visibilitas Tanggal Berlaku STNK", status: "TERLIHAT_EDITABLE", note: "Tersedia di Simulasi dan BuatOrder." },
    { key: "tarifJasaShowInForm", label: "Visibilitas Input Tarif Jasa", status: "TERLIHAT_PARSIAL", note: "Mengubah indikator di Simulasi; perilaku sembunyi/tampil di BuatOrder perlu diaudit konsistensinya." },
    { key: "antarJemputShowInForm", label: "Visibilitas Paket Antar & Jemput", status: "TERLIHAT_EDITABLE", note: "Menyembunyikan/menampilkan opsi kurir Antar & Jemput di BuatOrder & Simulasi." },
    { key: "antarSajaShowInForm", label: "Visibilitas Opsi Antar Saja", status: "TERLIHAT_EDITABLE", note: "Menyembunyikan/menampilkan opsi kurir Antar Saja." },
    { key: "jemputSajaShowInForm", label: "Visibilitas Opsi Jemput Saja", status: "TERLIHAT_EDITABLE", note: "Menyembunyikan/menampilkan opsi kurir Jemput Saja." },
  ];

  for (const sw of tabBSwitches) {
    const val = feeVis[sw.key];
    entries.push({
      id: `tabb-${sw.key}`,
      label: sw.label,
      code: `serviceFeeInputSettings.${sw.key}`,
      category: "Konfigurasi Form Tab B",
      auditGroup: "ESTIMASI_PARAMETER",
      services: svcScope,
      vehicles: "Shared Motor R2 & Mobil R4",
      valueSource: "Database (atau fallback runtime true) + Switch Tab B",
      currentValue: val === undefined ? "Belum tersimpan di DB (default true)" : String(val),
      usageCondition: "Mengontrol kemunculan field pada form Buat Order & Simulasi.",
      activeStatus: val !== false ? "Tampil (Aktif)" : "Sembunyi",
      visibilityStatus: sw.status,
      uiLocation: "Tab B. Input Buat Order (B1 / B3 / B4)",
      consumers: ["WorkspaceCategoryPanels.tsx", "WorkspaceSimulationPanel.tsx", "BuatOrder.tsx", "generalRulesHelpers.ts"],
      notes: sw.note,
    });
  }

  return entries;
}

function buildTemplateComponentEntries(
  params: VariableAuditBuildParams,
  r2?: EstimationTemplateConfig | null,
  r4?: EstimationTemplateConfig | null,
  allTemplates: EstimationTemplateConfig[] = []
): VariableAuditEntry[] {
  const scopeTemplates =
    r2 || r4
      ? [r2, r4].filter((t): t is EstimationTemplateConfig => Boolean(t))
      : allTemplates;
  const byId = new Map<
    string,
    {
      comp: EstimationComponentRule;
      services: Set<string>;
      vehicles: Set<"Mobil" | "Motor">;
      r2Vals: string[];
      r4Vals: string[];
      hasDivergence: boolean;
      r2Obj?: EstimationComponentRule;
      r4Obj?: EstimationComponentRule;
    }
  >();

  for (const tpl of scopeTemplates) {
    for (const c of tpl.components || []) {
      const existing = byId.get(c.id) || {
        comp: c,
        services: new Set<string>(),
        vehicles: new Set<"Mobil" | "Motor">(),
        r2Vals: [],
        r4Vals: [],
        hasDivergence: false,
      };
      existing.services.add(tpl.serviceType);
      existing.vehicles.add(tpl.vehicleType);
      const spec = c.customFormula || (c.ruleId ? getDefaultFormulaSpecForComponent(c, tpl.serviceType, tpl.vehicleType, tpl) : null);
      const valSummary = `${fmtRp(c.defaultValue)}${c.customFormula ? " [customFormula]" : spec ? ` [rule:${c.ruleId}]` : ""}`;
      if (tpl.vehicleType === "Motor") {
        existing.r2Obj = c;
        existing.r2Vals.push(`${tpl.serviceType}: ${valSummary}`);
      } else {
        existing.r4Obj = c;
        existing.r4Vals.push(`${tpl.serviceType}: ${valSummary}`);
      }
      if (
        existing.r2Obj &&
        existing.r4Obj &&
        (existing.r2Obj.category !== existing.r4Obj.category ||
          existing.r2Obj.isActive !== existing.r4Obj.isActive ||
          JSON.stringify(existing.r2Obj.customFormula || null) !== JSON.stringify(existing.r4Obj.customFormula || null))
      ) {
        existing.hasDivergence = true;
      }
      byId.set(c.id, existing);
    }
  }

  const entries: VariableAuditEntry[] = [];
  for (const [id, info] of byId.entries()) {
    const c = info.comp;
    const isIncidental = String(c.category).toUpperCase() === "INSIDENTAL";
    const vehiclesArr = Array.from(info.vehicles);
    const vehicleText =
      vehiclesArr.length === 2
        ? "Motor R2 & Mobil R4"
        : vehiclesArr[0] === "Mobil"
          ? "Mobil R4 SAJA (Tidak ada di Motor R2)"
          : "Motor R2 SAJA (Tidak ada di Mobil R4)";
    const isManualNoFormInput =
      !c.ruleId &&
      !c.customFormula &&
      ["etle", "stnk-hilang", "buang-nopol", "buka-blokir", "pemekaran-wilayah", "kir", "jr", "by-proses-5-tahunan", "pnbp-nopil", "req-nopol-ganjil-acak", "request-nopol", "request-nopil"].includes(id);
    const formulaText = c.customFormula
      ? formatFormulaReadable(c.customFormula, {
          serviceType: Array.from(info.services)[0] || "Tahunan",
          vehicleType: vehiclesArr[0] || "Mobil",
          allComponents: [c],
        })
      : c.ruleId
        ? `Built-in rule: ${c.ruleId}`
        : "Manual / Default statis (belum ada field input di BuatOrder & Simulasi)";

    entries.push({
      id: `comp-${id}`,
      label: `${c.name}`,
      code: `${id} (${c.code || "-"})`,
      category: `Komponen ${c.category}`,
      auditGroup: isIncidental ? "INSIDENTAL" : "KOMPONEN_BIAYA",
      services: Array.from(info.services).join(", "),
      vehicles: vehicleText,
      valueSource: c.customFormula
        ? "Formula Editor + DB Template"
        : c.ruleId
          ? "Formula Built-in + DB Template"
          : "Manual / Default DB Template",
      currentValue: `R2: ${info.r2Vals.join("; ") || "Tidak ada di R2"} | R4: ${info.r4Vals.join("; ") || "Tidak ada di R4"}`,
      usageCondition: `${formulaText} | includesInTotal=${c.includesInTotal !== false} | showInBreakdown=${c.showInBreakdown !== false}`,
      activeStatus: c.isActive ? "Aktif" : "Nonaktif",
      visibilityStatus:
        isManualNoFormInput || vehiclesArr.length < 2 || info.hasDivergence
          ? "TERLIHAT_PARSIAL"
          : "TERLIHAT_EDITABLE",
      uiLocation: "Tab C. Detail Komponen Estimasi + Formula Editor",
      consumers: ["estimationEngine.ts", "WorkspaceCategoryPanels.tsx", "FormulaEditorModal.tsx", "BuatOrder.tsx", "publicPricingEstimator.ts"],
      notes: [
        id === "cetak-skp" ? "Mengikuti input Tab A2 (biayaCetakSkp); terpisah dari item loket mutasi-cetak-skp (MK-12)." : "",
        isManualNoFormInput ? "Komponen manual belum punya input nominal khusus (manualValues={}) di BuatOrder maupun Simulasi — hanya bernilai jika diset Fixed/Formula di Formula Editor." : "",
        vehiclesArr.length < 2 ? `Asimetri R2/R4: hanya ada di ${vehicleText}.` : "",
        info.hasDivergence ? "Terdapat perbedaan kategori/status/formula antara R2 dan R4 di template." : "",
        id === "stnk-hilang" ? "Perhatikan kategori OPDB Tahunan/5Th R2 vs R4 (ADMIN vs INSIDENTAL)." : "",
      ]
        .filter(Boolean)
        .join(" ") || "Komponen kanonis aktif di Tab C.",
    });
  }

  return entries;
}

function buildMutasiAndSamsatTariffEntries(
  params: VariableAuditBuildParams
): VariableAuditEntry[] {
  const items = params.nationalPricingItems || [];
  const entries: VariableAuditEntry[] = [];

  for (const item of items) {
    const eff = params.effectiveMutasiPrices?.[item.id];
    const isTestItem =
      item.id === "mutasi-tes" ||
      item.id === "mutasi-tes-2" ||
      item.id === "mutasi-tes2";
    const r2Val = eff?.r2 !== undefined ? fmtRp(eff.r2) : fmtOptRp(item.basePriceR2);
    const r4Val = eff?.r4 !== undefined ? fmtRp(eff.r4) : fmtOptRp(item.basePrice);
    const isMissingR2 = item.basePriceR2 === null || item.basePriceR2 === undefined;
    const isInactiveGlobal = item.active === false;
    const selR4 = params.selectedMutasiR4?.[item.id];
    const selR2 = params.selectedMutasiR2?.[item.id];
    const svcStatus =
      selR4 !== undefined || selR2 !== undefined
        ? `Checklist layanan ini -> R2: ${Boolean(selR2)} | R4: ${Boolean(selR4)}`
        : "Tersimpan per layanan di service_pricing_configs";

    entries.push({
      id: `mutasi-item-${item.id}`,
      label: item.name,
      code: `${item.id} (${item.code || "-"})`,
      category: `Tarif Samsat - ${item.category}`,
      auditGroup: "TARIF_SAMSAT",
      services: "Dipilih per layanan (Mutasi / BBN / Tahunan jika dicentang) via Samsat Asal/Tujuan",
      vehicles: item.tipeKendaraan || item.vehicleScope || "Mobil & Motor",
      valueSource: "Database (samsat_pricing nasional + samsat_operational_tariffs per-Samsat)",
      currentValue: `R4: ${r4Val}${eff?.isOverrideR4 ? " [Override]" : ""} | R2: ${r2Val}${eff?.isOverrideR2 ? " [Override]" : ""}`,
      usageCondition: `Jurisdiksi: ${item.category === "Mutasi Keluar" ? "Samsat Asal" : "Samsat Tujuan"} | ${svcStatus}`,
      activeStatus: `Master R4: ${item.active !== false ? "Aktif" : "Nonaktif"} | Master R2: ${item.activeR2 !== false ? "Aktif" : "Nonaktif"}`,
      visibilityStatus: isInactiveGlobal ? "TERSEMBUNYI_UI" : "TERLIHAT_PARSIAL",
      uiLocation: isInactiveGlobal
        ? "Tersembunyi di Workspace D/E (filter isActive=false); terlihat hanya jika tidak difilter di DB/Harga Dasar"
        : "Tab D/E (Checklist aktif & harga read-only) + Menu Harga Dasar Samsat (Edit harga)",
      consumers: ["pricingStore.ts", "hargaDasarHelpers.ts", "BuatOrder.tsx", "MessengerTask.tsx", "stageCostProjection.ts"],
      notes: [
        isMissingR2 ? "biaya_dasar_r2 masih NULL di DB sehingga getNationalPriceForVehicle fallback ke harga R4 Mobil." : "",
        isTestItem ? "Teridentifikasi sebagai item uji/dummy OPDB (mutasi-tes-2 memiliki 1.028 baris override di samsat_operational_tariffs)." : "",
        item.id === "mutasi-cetak-skp" ? "Item loket operasional Mutasi Keluar (MK-12) — berbeda dari komponen ADM-04 Proses dan ACC ID (cetak-skp)." : "",
      ]
        .filter(Boolean)
        .join(" ") || "Harga di Workspace D/E hanya tampil read-only; pengeditan nominal berada di menu Harga Dasar Samsat.",
    });
  }

  return entries;
}

function buildStaticAndLegacySystemEntries(
  params: VariableAuditBuildParams,
  r2?: EstimationTemplateConfig | null,
  r4?: EstimationTemplateConfig | null
): VariableAuditEntry[] {
  const std = params.serviceStandard;
  const cfg = params.activeServiceConfig;
  const svcLabel = params.serviceName || "Layanan aktif / Semua layanan";

  return [
    // TJOP Standard & Hidden Flags
    {
      id: "tjop-standard-fees",
      label: "Tarif Jasa & Kurir Standar (R2/R4/Antar/Jemput)",
      code: "biayaJasaR2, biayaJasaR4, biayaAntarSaja, biayaJemputSaja, biayaAntarJemput",
      category: "Tarif & Biaya Operasional (TJOP)",
      auditGroup: "BIAYA_LAYANAN_TJOP",
      services: svcLabel,
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database (service_pricing_configs / fallback service_standard_pricing)",
      currentValue: std
        ? `R2: ${fmtRp(std.biayaJasaR2)} | R4: ${fmtRp(std.biayaJasaR4)} | Antar: ${fmtRp(std.biayaAntarSaja)} | Jemput: ${fmtRp(std.biayaJemputSaja)} | A+J: ${fmtRp(std.biayaAntarJemput)}`
        : "Belum teridentifikasi",
      usageCondition: "Dipakai saat Samsat tidak memiliki tarif khusus (Tarif Standar) maupun saat Edit Massal.",
      activeStatus: "Aktif",
      visibilityStatus: "TERLIHAT_EDITABLE",
      uiLocation: "Tab Tarif & Biaya Operasional (Kartu Tarif Standar & Modal Per-Samsat/Massal)",
      consumers: ["pricingStore.ts", "pricingResolver.ts", "WorkspaceRegionalTariffPanels.tsx", "BuatOrder.tsx"],
      notes: "Di OPDB, baru perpanjangan-1-tahun yang memiliki 515 row penuh service_pricing_configs.",
    },
    {
      id: "tjop-enabled-flags",
      label: "Status Aktif Jasa R2 / R4 & Antar Jemput (Standar & Massal)",
      code: "jasaR2Enabled, jasaR4Enabled, antarJemputEnabled",
      category: "Tarif & Biaya Operasional (TJOP)",
      auditGroup: "BIAYA_LAYANAN_TJOP",
      services: svcLabel,
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database (service_pricing_configs.data_json & service_standard_pricing)",
      currentValue: std
        ? `jasaR2=${std.jasaR2Enabled !== false}, jasaR4=${std.jasaR4Enabled !== false}, antarJemput=${std.antarJemputEnabled !== false}`
        : "Default true",
      usageCondition: "Jika false di per-Samsat/standar, resolveServiceFee/resolveOperationalFee menghasilkan Rp 0.",
      activeStatus: "Aktif",
      visibilityStatus: "TERLIHAT_PARSIAL",
      uiLocation: "Modal Edit Single Samsat ada toggle; Kartu Standar & Edit Massal belum memiliki toggle aktif/nonaktif",
      consumers: ["WorkspaceRegionalTariffPanels.tsx", "WorkspaceBulkApplyModal.tsx", "pricingResolver.ts", "dbPricingRepository.ts"],
      notes: "Admin hanya bisa mengubah ketiga toggle ini di modal edit 1 Samsat, belum di Tarif Standar maupun Edit Massal.",
    },
    {
      id: "tjop-biayaLainnya",
      label: "Biaya Tambahan Wilayah (Biaya Lainnya Master)",
      code: "ServiceFeeConfig.biayaLainnya[]",
      category: "Tarif & Biaya Operasional (Hidden)",
      auditGroup: "BIAYA_LAYANAN_TJOP",
      services: svcLabel,
      vehicles: "Shared R2/R4",
      valueSource: "Database (service_pricing_configs.data_json.biayaLainnya)",
      currentValue: cfg?.biayaLainnya?.length
        ? `${cfg.biayaLainnya.length} item (${cfg.biayaLainnya.map((b) => `${b.label || b.customLabel || b.id}: ${fmtRp(b.nominal)}`).join(", ")})`
        : "0 item pada Samsat aktif",
      usageCondition: "Jika ada item enabled & nominal > 0 pada Samsat terpilih, ikut ditambahkan ke total estimasi & rincian.",
      activeStatus: "Aktif di Runtime (jika ada data)",
      visibilityStatus: "TERSEMBUNYI_UI",
      uiLocation: "Tidak ada editor UI di Workspace TJOP (hanya dipertahankan saat save)",
      consumers: ["BuatOrder.tsx", "generalRulesHelpers.ts", "publicPricingEstimator.ts", "BiayaLayanan.tsx"],
      notes: "Data historis/tersimpan di DB masih memengaruhi kalkulasi namun tidak dapat dilihat/edit di panel TJOP.",
    },
    {
      id: "tjop-khusus-nembak-legacy",
      label: "Biaya Pengurusan Khusus / Jasa Nembak",
      code: "biayaKhususR4, khususR4Enabled, biayaKhususR2, khususR2Enabled, biayaPengurusanKhusus, pengurusanKhususEnabled, biayaJasaNembak, jasaNembakEnabled",
      category: "Legacy TJOP (Aktif di Resolver & DB)",
      auditGroup: "LEGACY",
      services: "Semua layanan di service_pricing_configs",
      vehicles: "Mobil (R4) & Motor (R2)",
      valueSource: "Database (service_pricing_configs kolom + data_json) + fallback 60% jasa di UI load",
      currentValue: cfg
        ? `KhususR4=${fmtOptRp(cfg.biayaKhususR4)} (${Boolean(cfg.khususR4Enabled)}), KhususR2=${fmtOptRp(cfg.biayaKhususR2)} (${Boolean(cfg.khususR2Enabled)}), Nembak=${fmtOptRp(cfg.jasaNembak?.nominal)} (${Boolean(cfg.jasaNembak?.enabled)})`
        : "Fallback 60% dari Jasa jika data DB kosong",
      usageCondition: "Dipakai di resolveServiceFee saat isKhusus === true atau kondisiBerkas === 'TIDAK ADA KTP'; BuatOrder & Public saat ini mengirim isKhusus: false.",
      activeStatus: "Aktif di DB & Resolver (Legacy)",
      visibilityStatus: "LEGACY_AKTIF",
      uiLocation: "Tidak ada di UI Workspace Biaya Layanan maupun BuatOrder",
      consumers: ["pricingResolver.ts", "pricingStore.ts", "dbPricingRepository.ts", "BiayaLayanan.tsx"],
      notes: " Masih diinspeksi fungsi isRowCustomOrOverridden dan masih tersimpan di JSON OPDB (has_jasa_nembak=515).",
    },
    {
      id: "tjop-swdkllj-opsen-shadow",
      label: "Override Per-Samsat SWDKLLJ & OPSEN PKB di Service Config",
      code: "ServiceFeeConfig.swdkllj, ServiceFeeConfig.opsenPkb",
      category: "Hidden Tax Override di TJOP",
      auditGroup: "BIAYA_LAYANAN_TJOP",
      services: "Semua layanan di service_pricing_configs",
      vehicles: "Mobil & Motor",
      valueSource: "Database (service_pricing_configs.data_json)",
      currentValue: cfg
        ? `SWDKLLJ=${fmtOptRp(cfg.swdkllj?.nominal)} (en=${Boolean(cfg.swdkllj?.enabled)}), Opsen R4=${fmtOptRp(cfg.opsenPkb?.nominal)} (en=${cfg.opsenPkb?.enabled !== false}), R2=${fmtOptRp(cfg.opsenPkb?.nominalR2)} (en=${cfg.opsenPkb?.enabledR2 !== false})`
        : "Default DB / Store",
      usageCondition: "Jika opsenPkb.enabled / enabledR2 bernilai false pada Samsat terpilih, BuatOrder & publicPricingEstimator menekan OPSEN PKB menjadi Rp 0.",
      activeStatus: "Aktif sebagai gating/fallback",
      visibilityStatus: "TERSEMBUNYI_UI",
      uiLocation: "Tidak ada editor di Workspace TJOP (disinkronkan tersembunyi via unifiedEstimator)",
      consumers: ["BuatOrder.tsx", "pricingResolver.ts", "unifiedEstimator.ts", "publicPricingEstimator.ts"],
      notes: "Sumber pajak utama berada di Tab A/C, tetapi flag per-Samsat ini tetap masih punya efek runtime.",
    },
    {
      id: "tjop-kurir-includes-flags",
      label: "Default Mode Kurir & Flag includesInTotal Config Jasa",
      code: "antarJemputMode, antarJemputIncludesInTotal, jasaLengkapIncludesInTotal, componentIncludesInTotal*",
      category: "Hidden Draft Flags",
      auditGroup: "BIAYA_LAYANAN_TJOP",
      services: "Semua layanan",
      vehicles: "Mobil & Motor",
      valueSource: "Hardcoded default di BiayaLayanan & Store",
      currentValue: "antarJemputMode = 'Antar & Jemput', *IncludesInTotal = true",
      usageCondition: "Dipakai saat order tidak mengirim mode spesifik atau saat checklist Mutasi D/E disimpan.",
      activeStatus: "Aktif internal",
      visibilityStatus: "TERSEMBUNYI_UI",
      uiLocation: "Tidak ada toggle di UI (Tab D/E mengikat includesInTotal = status centang aktif)",
      consumers: ["BiayaLayanan.tsx", "pricingResolver.ts", "dbPricingRepository.ts"],
      notes: "Flag granularity ini eksis di store & backend namun di-hardcode true oleh UI saat simpan.",
    },
    // Hardcoded formula constants & rules
    {
      id: "hardcoded-bulan-tambahan",
      label: "Penambahan Bulan Keterlambatan Kendaraan/Wilayah",
      code: "extraMonths / a1.bulanTambahan",
      category: "Aturan Denda Hardcoded",
      auditGroup: "HARDCODED",
      services: "Tahunan, 5 Tahunan, Balik Nama, Mutasi AS, Mutasi LD",
      vehicles: "Motor R2 & Mobil R4 (kondisional)",
      valueSource: "Hardcoded di estimationEngine.ts (read-only a1.bulanTambahan di Formula Editor)",
      currentValue: "Tahunan/5Th Motor: +5 bln | Mutasi AS Motor & BBN Mobil Jabar: +1 bln | Mutasi LD Motor: +2 bln | Lainnya: 0",
      usageCondition: "Diterapkan HANYA jika terlambat (overdue.years > 0 || overdue.months > 0).",
      activeStatus: "Aktif (Hardcoded)",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Hanya read-only operand a1.bulanTambahan di Formula Editor; tidak bisa diedit nominal bulannya",
      consumers: ["estimationEngine.ts", "formulaBuilder.ts", "CalculationExplanationModal.tsx"],
      notes: "Memengaruhi langsung perhitungan Denda PKB Pajak Baru & akumulasi telat Motor/Jabar.",
    },
    {
      id: "hardcoded-jabar-factors",
      label: "Deteksi Wilayah Jawa Barat & Pengali 60% / 40% / 1.2x",
      code: "isJawaBaratRegion, checkIsJabar, a1.faktorWilayahPkbBaru, a1.faktorWilayahOpsenPkb",
      category: "Aturan Wilayah Hardcoded",
      auditGroup: "HARDCODED",
      services: "Balik Nama, Mutasi AS, Mutasi LD",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Hardcoded di estimationEngine.ts & formulaBuilder.ts",
      currentValue: "Keyword: 'jabar','jawa barat','bogor','bekasi','depok' (kecuali 'dki'/'jakarta') | PKB Baru: 0.6*1.2 (0.72) | Opsen: 0.4*1.2 (0.48)",
      usageCondition: "Aktif bila wilayahTujuan (fallback wilayahAsal) cocok keyword Jabar dan formula tidak dioverride manual.",
      activeStatus: "Aktif (Hardcoded)",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Tidak dapat dikonfigurasi di UI (read-only operand a1.faktorWilayah* di Formula Editor)",
      consumers: ["estimationEngine.ts", "formulaBuilder.ts", "BuatOrder.tsx", "publicPricingEstimator.ts"],
      notes: "Di formulaBuilder memakai 0.72/0.48 langsung sedangkan estimationEngine melakukan ceil Rp 1.000 bertahap sebelum * 1.2.",
    },
    {
      id: "hardcoded-internal-rounding-1000",
      label: "Pembulatan Internal Aturan Komponen (Rp 1.000)",
      code: "Math.ceil(... / 1000) * 1000 / FormulaSpec.roundToRp1000",
      category: "Pembulatan Hardcoded",
      auditGroup: "HARDCODED",
      services: "Semua layanan estimasi",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Hardcoded 1000 di handler estimationEngine.ts & checkbox Formula Editor",
      currentValue: "Rp 1.000",
      usageCondition: "Tetap membulatkan PKB/Denda/BBN/Opsen ke kelipatan 1.000 walau A4 kelipatanPembulatan diganti ke nilai lain.",
      activeStatus: "Aktif (Hardcoded)",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Checkbox roundToRp1000 hanya muncul untuk custom formula; tidak mengontrol built-in handlers",
      consumers: ["estimationEngine.ts", "formulaBuilder.ts"],
      notes: "Dropdown A4 hanya membulatkan hasil subtotal/grand total di akhir.",
    },
    {
      id: "hardcoded-bbn-and-freebbn",
      label: "Rumus BBN-KB II (1% NJKB / 2/3 PKB) & Flag freeBbn",
      code: "BUILTIN_RULE_HANDLERS.BBN_POKOK, input.freeBbn",
      category: "Pajak BBN Kondisional / Hardcoded",
      auditGroup: "HARDCODED",
      services: "Balik Nama, Mutasi AS, Mutasi LD",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Hardcoded 0.01*NJKB / (2/3)*PKB; freeBbn hardcoded true di BuatOrder & default Public",
      currentValue: "BBN = freeBbn !== false ? 0 : (NJKB>0 ? 1% NJKB : 2/3 PKB) | BuatOrder freeBbn = true",
      usageCondition: "Hanya bernilai > 0 jika freeBbn === false (bisa diubah di Simulasi; tidak ada toggle freeBbn di BuatOrder).",
      activeStatus: "Aktif (BuatOrder terkunci Free BBN)",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Hanya Simulasi yang punya switch Promo Free BBN; BuatOrder mengunci freeBbn=true",
      consumers: ["estimationEngine.ts", "WorkspaceSimulationPanel.tsx", "BuatOrder.tsx", "publicPricingEstimator.ts"],
      notes: "Berpotensi berbeda antara hasil Simulasi (freeBbn toggleable) dan order nyata jika belum ada keputusan bisnis freeBbn.",
    },
    {
      id: "hardcoded-swdkllj-bbn-mutasi",
      label: "Aturan SWDKLLJ & Denda SWDKLLJ BBN/Mutasi",
      code: "SWDKLLJ_TERTUNGGAK_BBN_MUTASI, DENDA_SWDKLLJ_BBN_MUTASI",
      category: "SWDKLLJ Hardcoded",
      auditGroup: "HARDCODED",
      services: "Balik Nama, Mutasi AS, Mutasi LD",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Hardcoded di estimationEngine.ts",
      currentValue: "Bundle telat < 1th: R4 Rp 205.000 / R2 Rp 97.000 | Mutasi Mobil tertunggak: 0 | Denda: rule (rawSwd - 1)",
      usageCondition: "Evaluasi otomatis saat template_rule aktif tanpa customFormula; Pemutihan menghapus denda SWD.",
      activeStatus: "Aktif (Hardcoded)",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Tidak ada input terpisah di Tab A untuk angka bundle 205k/97k ataupun rule (rawSwd - 1)",
      consumers: ["estimationEngine.ts", "BuatOrder.tsx", "WorkspaceSimulationPanel.tsx"],
      notes: "Template BBN/Mutasi sudah menyimpan 205k/97k di komponen swdkllj-baru/masuk, namun logic tertunggak di engine tetap hardcoded.",
    },
    {
      id: "hardcoded-service-baselines",
      label: "Fallback Tarif Jasa Proses Mutasi & Service Registry Baselines",
      code: "PROSES_DAN_JASA_MUTASI, SERVICE_STANDARD_BASELINES",
      category: "Fallback Jasa Hardcoded",
      auditGroup: "HARDCODED",
      services: "Semua 8 layanan katalog",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Hardcoded di estimationEngine.ts & serviceRegistry.ts",
      currentValue: "PROSES_DAN_JASA_MUTASI: LD 1,5jt / AS 750k / Lain 500k | SERVICE_STANDARD_BASELINES: R2/R4 per layanan + kurir 50k",
      usageCondition: "Dipakai hanya jika biayaJasa <= 0 atau database service_standard_pricing kosong.",
      activeStatus: "Aktif sebagai fallback terakhir",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Tidak tampil di UI (selama DB ada datanya, nilai DB yang dipakai)",
      consumers: ["estimationEngine.ts", "serviceRegistry.ts", "dbPricingRepository.ts", "pricingService.ts"],
      notes: "Berfungsi sebagai jaring pengaman agar aplikasi tidak 0 jika baris DB belum terisi.",
    },
    {
      id: "formula-mutasi-vars",
      label: "Referensi Variabel Mutasi di Formula Editor",
      code: "mutasi.tarikBerkasAs, mutasi.tarikBerkasLd, mutasi.mutasiMasukBpkbAs, mutasi.mutasiMasukBpkbLd, mutasi.biayaProsesBbn",
      category: "Variabel Formula Builder",
      auditGroup: "FORMULA_RULE",
      services: "Balik Nama, Mutasi AS, Mutasi LD",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Membaca defaultValue komponen Cat C terkait (mengabaikan customFormula target!)",
      currentValue: `TarikBerkas R2/R4: ${fmtOptRp(r2?.components?.find((c) => c.id === "tarik-berkas")?.defaultValue)} / ${fmtOptRp(r4?.components?.find((c) => c.id === "tarik-berkas")?.defaultValue)}`,
      usageCondition: "Tersedia sebagai operand di Formula Editor; tidak ikut membaca jika komponen target punya customFormula.",
      activeStatus: "Aktif",
      visibilityStatus: "TERLIHAT_PARSIAL",
      uiLocation: "Hanya di modal Formula Editor (grup Mutasi)",
      consumers: ["formulaBuilder.ts", "FormulaEditorModal.tsx"],
      notes: "Waspadai selisih jika komponen target diubah melalui customFormula dan bukan defaultValue.",
    },
    {
      id: "hidden-silent-opsen-injection",
      label: "Injeksi Otomatis OPSEN BBNKB & OPSEN PKB Engine",
      code: "general-opsenBbnkb, opsen-pkb (silent engine injection)",
      category: "Aturan Engine Tersembunyi",
      auditGroup: "ORDER_AND_PUBLIC",
      services: "Tahunan, 5 Tahunan, dan layanan tanpa baris opsen-bbnkb di Tab C",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Formula / Tab A3 (opsenBbnkb & opsenPkbNominal > 0)",
      currentValue: "Otomatis disuntik ke EstimationResult.items jika > 0 dan belum nonaktif",
      usageCondition: "Jika user mengisi A3 opsenBbnkb / opsenPkb > 0 pada layanan yang tidak punya baris komponennya di Tab C.",
      activeStatus: "Aktif (Kondisional)",
      visibilityStatus: "TERSEMBUNYI_UI",
      uiLocation: "Tidak tampak di Tab C (hanya muncul di hasil Estimasi/Simulasi ketika > 0)",
      consumers: ["estimationEngine.ts", "samsatTemplateSync.ts", "generalCostVariables.ts"],
      notes: "Menjelaskan mengapa OPSEN dapat muncul di kalkulasi walau tidak tercantum di checklist komponen Tab C layanan tertentu.",
    },
    {
      id: "hidden-component-schema-props",
      label: "Properti Lanjutan Aturan Komponen",
      code: "valueType, minAmount, maxAmount, calculationMethod, applicableVehicles, applicableService, isEditable, formulaCondition",
      category: "Metadata Komponen Estimasi",
      auditGroup: "KOMPONEN_BIAYA",
      services: "Semua layanan estimasi",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database (estimation_templates.data_json.components[]) & Validator",
      currentValue: "Divalidasi backend, dipertahankan saat save; minAmount/maxAmount belum ditegakkan di engine",
      usageCondition: "Hanya includesInTotal & showInBreakdown yang punya kontrol di FormulaEditorModal.",
      activeStatus: "Aktif di schema/validator",
      visibilityStatus: "TERSEMBUNYI_UI",
      uiLocation: "Tidak tampil di Tab C maupun FormulaEditorModal",
      consumers: ["estimationValidator.ts", "templateSanitizer.ts", "BiayaLayanan.tsx"],
      notes: "Disimpan di JSON komponen untuk kompatibilitas kontrak penuh.",
    },
    // Order & Public parameters
    {
      id: "order-programSamsat",
      label: "Program Samsat (Normal vs Pemutihan Denda)",
      code: "input.programSamsat / simProgram",
      category: "Parameter Input Transaksi",
      auditGroup: "ORDER_AND_PUBLIC",
      services: "Semua layanan estimasi",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Simulasi: Input Pengguna | BuatOrder & Public API: Hardcoded 'NORMAL'",
      currentValue: "Default: NORMAL (Pemutihan menghapus semua denda PKB & SWDKLLJ)",
      usageCondition: "Hanya dapat diuji di Tab Simulasi; belum ada kontrol pemutihan per order di BuatOrder.",
      activeStatus: "Aktif di Simulasi / Terkunci di Order",
      visibilityStatus: "TERLIHAT_PARSIAL",
      uiLocation: "Tampil di Tab Simulasi; Tersembunyi / Terkunci di BuatOrder & Public",
      consumers: ["estimationEngine.ts", "WorkspaceSimulationPanel.tsx", "BuatOrder.tsx", "publicPricingEstimator.ts"],
      notes: "Perlu keputusan apakah admin BuatOrder boleh memilih Pemutihan per order.",
    },
    {
      id: "order-njkb-runtime",
      label: "Nilai Jual Kendaraan Bermotor (NJKB) Transaksi",
      code: "input.njkb / simNjkbRaw / resolveCanonicalNjkb",
      category: "Basis Pajak Kendaraan",
      auditGroup: "ORDER_AND_PUBLIC",
      services: "Balik Nama, Mutasi AS, Mutasi LD (dan formula pakai general.njkb)",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Simulasi: Input Pengguna | BuatOrder & Public: fallback legacy / 0",
      currentValue: "Simulasi default Rp 150.000.000 | Order/Public: 0 bila legacy njkbMutasi* kosong",
      usageCondition: "Dipakai BBN_POKOK saat freeBbn === false dan formula yang memakai variabel general.njkb.",
      activeStatus: "Aktif di Simulasi / Belum ada input Order",
      visibilityStatus: "TERLIHAT_PARSIAL",
      uiLocation: "Tampil di Tab Simulasi; Belum terpasang di form BuatOrder & Tab A/B",
      consumers: ["formulaBuilder.ts", "estimationEngine.ts", "WorkspaceSimulationPanel.tsx", "BuatOrder.tsx", "publicPricingEstimator.ts"],
      notes: "Kontrak input NJKB di order/API publik masih menunggu keputusan bisnis.",
    },
    {
      id: "order-kondisiBerkas",
      label: "Kondisi Berkas (LENGKAP vs TIDAK ADA KTP)",
      code: "input.kondisiBerkas",
      category: "Kondisi Order / Hardcoded",
      auditGroup: "ORDER_AND_PUBLIC",
      services: "Semua layanan",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Hardcoded 'LENGKAP' di BuatOrder.tsx",
      currentValue: "'LENGKAP'",
      usageCondition: "pricingResolver masih memeriksa 'TIDAK ADA KTP' untuk biaya khusus; accIdRates pada kondisi berkas telah dipensiunkan di Fase 2C.",
      activeStatus: "Terkunci 'LENGKAP'",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Tidak ada di UI (legacy dropdown kondisi berkas sudah dihapus)",
      consumers: ["BuatOrder.tsx", "pricingResolver.ts", "estimationEngine.ts"],
      notes: "ACC ID lama yang dulu terpicu kondisiBerkas sudah resmi pensiun di Fase 2C.",
    },
    {
      id: "order-adhoc-biayaLainnya",
      label: "Biaya Lainnya Ad-Hoc pada Form Order",
      code: "formData.biayaLainnya, keteranganBiayaLainnya",
      category: "Biaya Transaksi Order",
      auditGroup: "ORDER_AND_PUBLIC",
      services: "Semua layanan pada form BuatOrder",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Input Pengguna langsung di Step 1 BuatOrder",
      currentValue: "Rp 0 (opsional saat buat order)",
      usageCondition: "Ditambahkan langsung ke tagihan & breakdown order saat admin mengisi pada transaksi tertentu.",
      activeStatus: "Aktif di BuatOrder",
      visibilityStatus: "TERSEMBUNYI_UI",
      uiLocation: "Ada di form BuatOrder; tidak termasuk di Workspace Biaya Layanan",
      consumers: ["BuatOrder.tsx", "orderService.ts", "stageCostProjection.ts"],
      notes: "Berbeda dari ServiceFeeConfig.biayaLainnya (master per-Samsat).",
    },
    {
      id: "public-estimator-divergence",
      label: "Kebijakan Pembulatan & OPSEN Public Pricing Estimator",
      code: "SINGLE_GRAND_TOTAL_INTO_SAMSAT, disableSwdklljWhenOpsenDisabled, costSnapshot.pkb merge",
      category: "Perbedaan Internal vs API Publik",
      auditGroup: "ORDER_AND_PUBLIC",
      services: "Semua layanan katalog publik",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Hardcoded di server/src/utils/publicPricingEstimator.ts",
      currentValue: "Rounding: SINGLE_GRAND_TOTAL_INTO_SAMSAT (Internal BuatOrder/Simulasi memakai SEPARATE_SAMSAT_AND_GRAND)",
      usageCondition: "Hanya berjalan di endpoint kalkulator publik; menonaktifkan SWDKLLJ bila OPSEN config per-Samsat nonaktif & menggabung opsenPkb ke costSnapshot.pkb.",
      activeStatus: "Aktif",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Tidak ada pengatur UI di Biaya Layanan",
      consumers: ["publicPricingEstimator.ts", "publicController.ts"],
      notes: "Menjadi salah satu butir kebijakan bisnis yang belum disamakan antara simulator internal dan publik.",
    },
    {
      id: "order-sanity-floors",
      label: "Ambang Batas Kewajaran Harga Order (Warning Only)",
      code: "MIN_OFFICE_FEE = 20000, TAX_FLOOR_TOLERANCE_RATIO = 0.9",
      category: "Validasi Server Hardcoded",
      auditGroup: "HARDCODED",
      services: "Semua pembuatan order",
      vehicles: "Semua kendaraan",
      valueSource: "Hardcoded di server/src/utils/pricingSanityCheck.ts",
      currentValue: "MIN_OFFICE_FEE = Rp 20.000 | TAX_FLOOR_TOLERANCE_RATIO = 90%",
      usageCondition: "Dievaluasi di orderService.createOrder sebagai peringatan non-blokir bila biaya operasional/pajak di bawah toleransi.",
      activeStatus: "Aktif (Warning log)",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Tidak tampil di UI",
      consumers: ["orderService.ts", "pricingSanityCheck.ts"],
      notes: "Tidak menolak transaksi namun mencatat indikasi anomali nominal.",
    },
    {
      id: "db-samsat-placeholder-dash",
      label: "Baris Placeholder Samsat Non-Mutasi ('-')",
      code: "samsat_offices.id = '-' ('Bukan Layanan Mutasi' / Nasional)",
      category: "Anomali Data Wilayah / DB",
      auditGroup: "BIAYA_LAYANAN_TJOP",
      services: "Semua layanan (muncul sebagai baris ke-515 di TJOP)",
      vehicles: "Semua",
      valueSource: "Database seed (samsat_offices + service_pricing_configs)",
      currentValue: "id = '-' (status_aktif = 1, wilayah = 'Nasional')",
      usageCondition: "Disaring keluar di dropdown Simulasi & bulk Mutasi, namun masih direplikasi oleh sebagian jalur batch service_pricing_configs.",
      activeStatus: "Aktif di DB",
      visibilityStatus: "TERLIHAT_PARSIAL",
      uiLocation: "Muncul sebagai salah satu dari 515 baris di tabel TJOP",
      consumers: ["seed.ts", "dbPricingRepository.ts", "BiayaLayanan.tsx"],
      notes: "Akar penyebab jumlah baris TJOP = 515 sementara Kab/Kota wilayah_administratif berjumlah 514.",
    },
    // Legacy & Retired
    {
      id: "legacy-accIdRates",
      label: "Tarif ACC ID per Wilayah (Legacy)",
      code: "template.accIdRates, accIdAmount, accIdStatus, proses-dan-acc-id",
      category: "Legacy Pensiun (Fase 2C)",
      auditGroup: "LEGACY",
      services: "Semua layanan (hanya snapshot order lama)",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Ditolak pada write baru (HTTP 400); read-only untuk snapshot order historis",
      currentValue: "accIdAmount = null, accIdStatus = NOT_AVAILABLE (order baru)",
      usageCondition: "readHistoricalAccIdSnapshot hanya menampilkan data order terdahulu; write baru diblokir estimationValidator.",
      activeStatus: "Pensiun Tulis / Aktif Baca Historis",
      visibilityStatus: "LEGACY_PENSIUN",
      uiLocation: "Dihapus dari editor UI Workspace",
      consumers: ["estimationEngine.ts", "templateSanitizer.ts", "estimationValidator.ts", "CalculationExplanationModal.tsx"],
      notes: "Data historis OPDB (DKI Jakarta dll.) tidak dihapus agar histori order lama tetap utuh.",
    },
    {
      id: "legacy-njkbMutasi",
      label: "NJKB Template Mutasi Masuk & Keluar (Legacy)",
      code: "njkbMutasiMasuk, njkbMutasiKeluar",
      category: "Legacy Pensiun (Fase 2C)",
      auditGroup: "LEGACY",
      services: "Balik Nama, Mutasi AS, Mutasi LD",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Ditolak pada write baru; fallback read-only di resolveCanonicalNjkb bila input.njkb tidak dikirim",
      currentValue: `R2: In=${fmtOptRp(r2?.njkbMutasiMasuk)} / Out=${fmtOptRp(r2?.njkbMutasiKeluar)} | R4: In=${fmtOptRp(r4?.njkbMutasiMasuk)} / Out=${fmtOptRp(r4?.njkbMutasiKeluar)}`,
      usageCondition: "Dibuang stripRetiredEstimationTemplateFields saat simpan; estimationValidator menolak jika dikirim di payload PUT.",
      activeStatus: "Pensiun Tulis / Fallback Baca",
      visibilityStatus: "LEGACY_PENSIUN",
      uiLocation: "Dihapus dari UI Tab D/E",
      consumers: ["formulaBuilder.ts", "BiayaLayanan.tsx", "templateSanitizer.ts", "estimationValidator.ts"],
      notes: "Tetap diawasi sebelum penghapusan total karena BuatOrder yang belum punya input njkb masih membaca fallback ini.",
    },
    {
      id: "legacy-percentage-modes",
      label: "Mode Persentase PKB / NJKB Lama",
      code: "ratePercentage, nominalSourceMode: 'percentage_pkb' | 'percentage_njkb'",
      category: "Legacy Pensiun Tulis",
      auditGroup: "LEGACY",
      services: "Semua layanan estimasi",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Auto-migrasi ke FormulaSpec (template_rule) saat save; evaluator tetap baca template lama",
      currentValue: "Dimigrasi otomatis oleh migrateTemplatePercentageModes()",
      usageCondition: "Jika payload lama mengirim mode percentage_* langsung ke API PUT, validator menolak (LEGACY_MODE_RETIRED).",
      activeStatus: "Pensiun Tulis / Aktif Baca Kompatibilitas",
      visibilityStatus: "LEGACY_PENSIUN",
      uiLocation: "Dihapus dari dropdown Tab B2 (label warning muncul hanya jika data DB lama masih pakai mode ini)",
      consumers: ["formulaBuilder.ts", "estimationEngine.ts", "generalRulesHelpers.ts", "estimationValidator.ts", "BiayaLayanan.tsx"],
      notes: "Kompatibilitas baca tetap dijaga agar data template lama sebelum disave tidak rusak.",
    },
    {
      id: "legacy-sqlite-tables",
      label: "Tabel Master Tarif & Aturan Legacy SQLite",
      code: "biaya_layanan (7 row), harga_dasar_samsat (12 row), aturan_estimasi (7 row), FORBIDDEN_SERVICE_PRICING_STORAGE_KEYS",
      category: "Tabel Legacy Database",
      auditGroup: "LEGACY",
      services: "7 layanan lama & 12 tarif PNBP awal",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Database SQLite (schema.ts + seed.ts) + guard aliasNormalizer.ts",
      currentValue: "Ada di schema/OPDB, 0 consumer runtime aktif untuk kalkulasi estimasi",
      usageCondition: "Disiapkan untuk pengarsipan/penghapusan di tahap konsolidasi ERD setelah persetujuan user.",
      activeStatus: "Tidak Dipakai Runtime (Masih Ada di Schema/Seed)",
      visibilityStatus: "LEGACY_PENSIUN",
      uiLocation: "Tidak tampil di UI Workspace V9",
      consumers: ["schema.ts", "seed.ts", "2026-12-01-001-fase2d-opdb-ssot-cleanup.ts", "aliasNormalizer.ts"],
      notes: "Dilarang di-DROP pada tahap ini sebelum persetujuan terpisah.",
    },
    // Phase 2F New Hardcode Findings (Order, Finance, Invoice, Messenger & Public SLA)
    {
      id: "hardcoded-invoice-company-bank",
      label: "Rekening Bank & Identitas Perusahaan Hardcoded di Invoice & WA",
      code: "BCA 7175095764 a/n ANISA SUSANTI, Jl. Muara Beres No.06, 0812-1980-1888, Bogor",
      category: "Profil Bisnis & Pembayaran Hardcoded",
      auditGroup: "HARDCODED",
      services: "Semua cetak Invoice A5 & pengingat WA Finance",
      vehicles: "Semua",
      valueSource: "Hardcoded di InvoiceA5Dialog.tsx & FinanceContent.tsx (berbeda dengan seed payment_methods 772-019-2831)",
      currentValue: "BCA 7175095764 (Invoice/WA) vs BCA 772-019-2831 (seed payment_methods)",
      usageCondition: "Selalu dicetak pada Invoice A5 dan pesan tagihan WhatsApp Finance.",
      activeStatus: "Aktif (Menunggu Keputusan SSOT DB)",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Tidak membaca Master Metode Pembayaran / system_settings",
      consumers: ["InvoiceA5Dialog.tsx", "DetailOrderPrintDialog.tsx", "FinanceContent.tsx"],
      notes: "Kandidat SSOT: payment_methods + tabel/settings company_profile.",
    },
    {
      id: "hardcoded-public-sla-and-service-map",
      label: "SLA Hari Layanan Publik & Mapping 10 Template Statis",
      code: "resolvePublicSamsatDurationInfo (1,2,3,5,7,14 hr), resolveEstimationTemplateId",
      category: "Aturan Layanan Hardcoded",
      auditGroup: "HARDCODED",
      services: "Semua 8 layanan",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "Hardcoded substring & map di publicController.ts, BuatOrder.tsx, samsatTemplateSync.ts",
      currentValue: "1Th=1hr, 5Th=2hr, Duplikat=3hr, BBN=5hr, Tarik=5hr, MutasiAS=7hr, MutasiLD=14hr, Default=3hr",
      usageCondition: "Dipakai saat mengembalikan estimasi durasi publik dan resolusi service->template.",
      activeStatus: "Aktif (Menunggu Keputusan SSOT DB)",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Tidak dapat diedit dari Master Data -> Layanan",
      consumers: ["publicController.ts", "BuatOrder.tsx", "samsatTemplateSync.ts"],
      notes: "Kandidat SSOT: kolom SLA & FK template di tabel services.",
    },
    {
      id: "hardcoded-finance-quarantine-and-fallbacks",
      label: "Karantina Invoice INV-1026-080, Payment id <= 7, Jatuh Tempo +7 Hari, Cashback 3.5% & Fallback 1.5jt",
      code: "INV-1026-080, ORD-1026-080, >= 5000000000, payment.id <= 7, jatuhTempo +7d, '3.5%', 1500000",
      category: "Aturan Akuntansi & Finance Hardcoded",
      auditGroup: "HARDCODED",
      services: "Semua transaksi Finance & Messenger",
      vehicles: "Semua",
      valueSource: "Hardcoded literal di dbFinanceRepository, financeService, orderService, financeStore, messengerService",
      currentValue: "Quarantine: INV-1026-080 / 5M | Exempt id<=7 | Due +7d | Cashback 3.5% | Fallback Rp 1.500.000",
      usageCondition: "Berjalan saat agregasi keuangan, pembuatan invoice, dan tampilan Data Penjualan.",
      activeStatus: "Aktif (Menunggu Keputusan SSOT DB)",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Tidak tampil di UI pengaturan",
      consumers: ["dbFinanceRepository.ts", "financeService.ts", "orderService.ts", "financeStore.ts", "messengerService.ts"],
      notes: "Kandidat SSOT: kolom flag eksplisit is_quarantined / is_legacy_exempt & system_settings.",
    },
    {
      id: "hardcoded-messenger-and-location-defaults",
      label: "Identitas Kurir Reimbursement & Default Lokasi/Plat Form Order (Dimigrasi Phase 2G)",
      code: "MessengerReimbursementView(strict employeeId) + messengerTaskAdapter(employees DB) + system_settings(default_samsat_id/plate_prefix)",
      category: "Migrasi SSOT Phase 2G",
      auditGroup: "HARDCODED",
      services: "Semua order, reimbursement kurir, form baru",
      vehicles: "Semua",
      valueSource: "Database employees & system_settings (/api/settings/ssot)",
      currentValue: "EMP-0004 fallback & 6-name fake map DIHAPUS | Default Samsat/Plat dari DB system_settings",
      usageCondition: "Aktif saat kurir login atau user membuka form order baru.",
      activeStatus: "Dimigrasi ke DB SSOT (Phase 2G)",
      visibilityStatus: "TERLIHAT_EDITABLE",
      phase2gDecision: "REMOVE",
      uiLocation: "Pengaturan -> Konfigurasi SSOT & Master Karyawan",
      consumers: ["MessengerReimbursementView.tsx", "messengerTaskAdapter.ts", "BuatOrder.tsx", "systemSettingsStore.ts"],
      notes: "Fallback keras EMP-0004 dan pemetaan kurir fiktif telah dihapus; default Samsat & kode plat kini dikelola di database system_settings.",
    },
    {
      id: "hardcoded-conflicting-service-baselines",
      label: "Konflik 4 Sumber Baseline Jasa & Kurir (Registry vs Seed vs UI Draft vs Public)",
      code: "SERVICE_STANDARD_BASELINES vs seed.ts biaya_layanan vs FinanceAddPage (150k) vs public (250k/50k) vs BiayaLayanan (30k/60%/50%)",
      category: "Konflik Tarif Layanan Hardcoded",
      auditGroup: "HARDCODED",
      services: "Semua 8 layanan",
      vehicles: "Motor R2 & Mobil R4",
      valueSource: "4 sumber hardcoded berbeda di repo",
      currentValue: "BBN: 1,2jt/750k (Registry) vs 750k/500k (Template/Seed); AntarSaja: 50k (SSP) vs 25k (Seed) vs 30k (Draft)",
      usageCondition: "Dipakai saat DB kosong, empty draft, atau fallback estimasi.",
      activeStatus: "Konflik Aktif (Hentikan Eliminasi Sampai Disetujui)",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Terfragmentasi antara BiayaLayanan, FinanceAddPage, dan Public API",
      consumers: ["serviceRegistry.ts", "seed.ts", "defaultTemplates.ts", "BiayaLayanan.tsx", "FinanceAddPage.tsx", "publicPricingEstimator.ts"],
      notes: "Menunggu keputusan bisnis resmi mana tarif standar tunggal di service_standard_pricing.",
    },
    {
      id: "tech-constants-group7-summary",
      label: "Konstanta Teknis, Kriptografi, Rate Limit & Lokalisasi (Kelompok 7)",
      code: "PBKDF2 600k sha512, JWT 86400s, Ticket 60s, JSON 10mb, MAX_FILE 5MB, Asia/Jakarta, ESTIMATION_NUMERIC_BOUNDS, Void min 10 char",
      category: "Konstanta Teknis Non-Bisnis",
      auditGroup: "HARDCODED",
      services: "Seluruh sistem",
      vehicles: "Semua",
      valueSource: "Hardcoded teknis / ENV (env.ts, crypto.ts, rateLimiter.ts, estimationValidator.ts, useLiveSync.tsx)",
      currentValue: "600k iter | 86400s | 5MB | 15000ms timeout | [10,25,50,100] paginasi | Void>=10 char",
      usageCondition: "Selalu aktif sebagai invarian keamanan, jaringan, matematika, dan UI.",
      activeStatus: "Dipertahankan di Kode / ENV",
      visibilityStatus: "HARDCODED_KODE",
      uiLocation: "Dikelola via ENV/kode; tidak dimigrasi ke UI aturan bisnis",
      consumers: ["crypto.ts", "env.ts", "rateLimiter.ts", "estimationValidator.ts", "useLiveSync.tsx"],
      notes: "Kelompok 7 memang bukan aturan bisnis dan disarankan tetap berada di kode/ENV.",
    },
  ];
}

function resolvePhase2gDecision(entry: VariableAuditEntry): Phase2gClassification {
  if (entry.phase2gDecision) return entry.phase2gDecision;
  if (entry.id === "tech-constants-group7-summary") return "KEEP";
  if (entry.visibilityStatus === "TERLIHAT_EDITABLE") return "MIGRATE";
  if (entry.visibilityStatus === "LEGACY_PENSIUN") return "REMOVE";
  if (
    entry.id === "hardcoded-public-sla-and-service-map" ||
    entry.id === "hardcoded-finance-quarantine-and-fallbacks"
  ) {
    return "MIGRATE";
  }
  return "PENDING";
}

export function buildVariableAuditInventory(
  params: VariableAuditBuildParams
): VariableAuditEntry[] {
  const { r2, r4, all } = resolvePairTemplates(params);
  const rawEntries = [
    ...buildMasterParameterEntries(params, r2, r4),
    ...buildGeneralAndTabBEntries(params, r2, r4),
    ...buildTemplateComponentEntries(params, r2, r4, all),
    ...buildMutasiAndSamsatTariffEntries(params),
    ...buildStaticAndLegacySystemEntries(params, r2, r4),
  ];
  return rawEntries.map((entry) => ({
    ...entry,
    phase2gDecision: resolvePhase2gDecision(entry),
  }));
}
