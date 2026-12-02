import React from "react";
import { AlertCircle, ArrowDownLeft, ArrowUpRight, RefreshCw, SlidersHorizontal } from "lucide-react";
import { cn } from "../ui/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Switch } from "../ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import {
  ComponentFormulaSpec,
  EstimationComponentRule,
  EstimationGeneralVariableKey,
  EstimationTemplateConfig,
  GeneralCostComponentConfig,
  GeneralNominalSourceMode,
  ServiceFeeInputVisibilityConfig,
} from "../../../domain/estimation/types";
import {
  formatFormulaReadable,
  getDefaultFormulaSpecForComponent,
} from "../../../domain/estimation/formulaBuilder";
import {
  ALLOWED_ROUNDING_MULTIPLES,
  FIXED_ROUNDING_INCREMENT,
  resolveRoundingIncrement,
  roundUpByMultiple,
} from "../../../domain/estimation/estimationEngine";
import {
  GENERAL_COMPONENT_METADATA,
  GENERAL_COMPONENT_ORDER,
  GENERAL_PARAMETER_FIELDS,
  resolveTabBFieldDefinitions,
  resolveTemplateGeneralCostComponents,
  SamsatDraftSummarySource,
  TAB_B_DATE_INPUT_DEFS,
  TAB_B_LOCATION_INPUT_DEFS,
  TAB_B_NJKB_INPUT_DEF,
  TAB_B_SERVICE_FEE_INPUT_DEFS,
  UnifiedMutasiComponentRow,
} from "../../../domain/estimation/generalRulesHelpers";
import type { SamsatRegionalTaxRuleItem } from "../../data/systemSettingsStore";
import {
  buildUnifiedCatCRows,
  CAT_C_SECTIONS,
  formatNominalThousands,
  formatRp,
  parseNominalDigits,
} from "./workspaceHelpers";
import { CategoryModeBar } from "./CategoryModeBar";

export interface WorkspaceVehicleDraftView {
  koefDenda: string;
  pembagiBulan: string;
  kelipatanPembulatan?: string;
  swdklljPokok: string;
  opsenPkbNominal?: string;
  dendaSwdkllj: string;
  biayaCetakSkp: string;
  adminStnk: string;
  adminTnkb: string;
  components: EstimationComponentRule[];
  generalCostComponents?: GeneralCostComponentConfig[];
  serviceFeeInputSettings?: ServiceFeeInputVisibilityConfig;
}

export type WorkspaceParamKey =
  | "koefDenda"
  | "pembagiBulan"
  | "swdklljPokok"
  | "dendaSwdkllj"
  | "biayaCetakSkp"
  | "adminStnk"
  | "adminTnkb"
  | "opsenPkbNominal";

export interface CategoryEditModeProps {
  isEditing: boolean;
  isDirty: boolean;
  onStartEdit: () => void;
  onResetCategory: () => void;
  onCancelEdit: () => void;
  onSaveCategory: () => void;
}

interface WorkspaceCategoryCommonProps extends CategoryEditModeProps {
  serviceName: string;
  supportsAdminStnkTnkb: boolean;
  vehicleDrafts: Record<"Mobil" | "Motor", WorkspaceVehicleDraftView>;
  generalTemplates: Record<"Mobil" | "Motor", EstimationTemplateConfig>;
  isSaving: boolean;
  onUpdateParameter: (vehicle: "Mobil" | "Motor", field: WorkspaceParamKey, value: string) => void;
}

function renderCurrencyInput(opts: {
  id: string;
  ariaLabel: string;
  value: string;
  isEditing: boolean;
  disabled?: boolean;
  onChange: (digits: string) => void;
}) {
  const isInteractive = opts.isEditing && !opts.disabled;
  return (
    <div className="relative">
      <span
        className={cn(
          "absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] select-none",
          isInteractive ? "text-muted-foreground" : "text-muted-foreground/80"
        )}
      >
        Rp
      </span>
      <Input
        id={opts.id}
        aria-label={opts.ariaLabel}
        type="text"
        inputMode="numeric"
        readOnly={!isInteractive}
        tabIndex={!isInteractive ? -1 : undefined}
        aria-readonly={!opts.isEditing ? "true" : undefined}
        placeholder="0"
        value={formatNominalThousands(opts.value) || "0"}
        onChange={(e) => {
          if (!isInteractive) return;
          opts.onChange(parseNominalDigits(e.target.value));
        }}
        className={cn(
          "h-8 pl-7 pr-2.5 text-xs tabular-nums text-right transition-colors",
          isInteractive
            ? "bg-background border-input text-foreground shadow-2xs"
            : "border-transparent bg-muted/25 dark:bg-slate-900/40 shadow-none pointer-events-none cursor-default font-medium text-foreground focus-visible:ring-0"
        )}
      />
    </div>
  );
}

// ─── A. Master Parameter ──────────────────────────────────────────────────────────────────────

export interface RegionalOpsenDraftEntry {
  opsenPkbPct: string;
  opsenBbnkbPct: string;
}

export interface WorkspaceCategoryAProps extends WorkspaceCategoryCommonProps {
  onUpdateGeneralComponent: (
    vehicle: "Mobil" | "Motor",
    variableKey: EstimationGeneralVariableKey,
    patch: Partial<GeneralCostComponentConfig>
  ) => void;
  onUpdateRoundingMultiple: (value: string) => void;
  regionalRules?: SamsatRegionalTaxRuleItem[];
  regionalOpsenDraft?: Record<string, RegionalOpsenDraftEntry>;
  onUpdateRegionalOpsenPct?: (
    ruleId: string,
    field: "opsenPkbPct" | "opsenBbnkbPct",
    value: string
  ) => void;
}

const ROUNDING_OPTION_LABELS: Record<number, string> = {
  1: "1 — Tanpa pembulatan (Rp 1)",
  10: "10 — Kelipatan Rp 10",
  100: "100 — Kelipatan Rp 100",
  1000: "1.000 — Kelipatan Rp 1.000",
  10000: "10.000 — Kelipatan Rp 10.000",
  100000: "100.000 — Kelipatan Rp 100.000",
};

const ROUNDING_SAMPLE_RAW = 1482345;

export const WorkspaceCategoryAPanel: React.FC<WorkspaceCategoryAProps> = ({
  vehicleDrafts,
  generalTemplates,
  isSaving,
  isEditing,
  isDirty,
  onStartEdit,
  onResetCategory,
  onCancelEdit,
  onSaveCategory,
  onUpdateParameter,
  onUpdateGeneralComponent,
  onUpdateRoundingMultiple,
  regionalRules = [],
  regionalOpsenDraft = {},
  onUpdateRegionalOpsenPct,
}) => {
  const formulaFields = GENERAL_PARAMETER_FIELDS.filter(
    (f) => f.key === "koefDenda" || f.key === "pembagiBulan"
  );
  const nominalFields = GENERAL_PARAMETER_FIELDS.filter(
    (f) => f.key !== "koefDenda" && f.key !== "pembagiBulan"
  );

  const general7R2 = React.useMemo(
    () =>
      vehicleDrafts.Motor.generalCostComponents?.length
        ? vehicleDrafts.Motor.generalCostComponents
        : resolveTemplateGeneralCostComponents(generalTemplates.Motor),
    [vehicleDrafts.Motor.generalCostComponents, generalTemplates.Motor]
  );

  const general7R4 = React.useMemo(
    () =>
      vehicleDrafts.Mobil.generalCostComponents?.length
        ? vehicleDrafts.Mobil.generalCostComponents
        : resolveTemplateGeneralCostComponents(generalTemplates.Mobil),
    [vehicleDrafts.Mobil.generalCostComponents, generalTemplates.Mobil]
  );

  const activeRounding = resolveRoundingIncrement(
    vehicleDrafts.Mobil.kelipatanPembulatan ??
      vehicleDrafts.Motor.kelipatanPembulatan ??
      generalTemplates.Mobil?.kelipatanPembulatan ??
      generalTemplates.Motor?.kelipatanPembulatan,
    FIXED_ROUNDING_INCREMENT
  );
  const roundingExampleAfter = roundUpByMultiple(ROUNDING_SAMPLE_RAW, activeRounding);
  const activeRoundingLabel =
    ROUNDING_OPTION_LABELS[activeRounding] ||
    `Rp ${activeRounding.toLocaleString("id-ID")}`;

  const activeRegionalList = regionalRules.filter((r) => r.isActive !== false);
  const defaultRegionBase = activeRegionalList[0];

  const resolveRuleForVehicle = (veh: "Motor" | "Mobil"): SamsatRegionalTaxRuleItem | undefined => {
    if (!defaultRegionBase) return undefined;
    const sameScope = activeRegionalList.filter(
      (r) =>
        (r.samsatId || null) === (defaultRegionBase.samsatId || null) &&
        r.namaProvinsi === defaultRegionBase.namaProvinsi &&
        (r.serviceSlug || "ALL") === (defaultRegionBase.serviceSlug || "ALL")
    );
    return (
      sameScope.find((r) => r.vehicleType === veh) ||
      sameScope.find((r) => r.vehicleType === "ALL") ||
      defaultRegionBase
    );
  };

  const motorRegionalRule = resolveRuleForVehicle("Motor");
  const mobilRegionalRule = resolveRuleForVehicle("Mobil");

  const getRegionalPctValue = (
    rule: SamsatRegionalTaxRuleItem | undefined,
    field: "opsenPkbPct" | "opsenBbnkbPct"
  ): string => {
    if (!rule) return "";
    const drafted = regionalOpsenDraft[rule.id]?.[field];
    if (drafted !== undefined) return drafted;
    const mult =
      field === "opsenPkbPct" ? rule.opsenPkbMultiplier : rule.opsenBbnkbMultiplier;
    if (mult === null || mult === undefined || !Number.isFinite(Number(mult))) {
      return "";
    }
    return String(Number((Number(mult) * 100).toFixed(4)));
  };

  const isInteractive = isEditing && !isSaving;

  return (
    <div className="space-y-4">
      <CategoryModeBar
        categoryId="A"
        title="A. Master Parameter"
        description="Konfigurasi parameter rumus, nominal denda & biaya proses, Master Nominal komponen, serta aturan pembulatan hasil estimasi."
        isEditing={isEditing}
        isDirty={isDirty}
        isSaving={isSaving}
        onStartEdit={onStartEdit}
        onReset={onResetCategory}
        onCancel={onCancelEdit}
        onSave={onSaveCategory}
      />

      {/* A1. Parameter Rumus */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-foreground">A1. Parameter Rumus</h3>
        <div className="rounded-lg border border-border/80 bg-card overflow-hidden">
          <div className="hidden @xl:grid @xl:grid-cols-[minmax(190px,1.3fr)_1fr_1fr] gap-3 px-3.5 py-2 bg-muted/40 border-b border-border/70 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span>Parameter</span>
            <span>Motor R2</span>
            <span>Mobil R4</span>
          </div>
          <div className="divide-y divide-border/60">
            {formulaFields.map((field) => (
              <div
                key={field.key}
                className="px-3.5 py-2.5 grid grid-cols-1 @xl:grid-cols-[minmax(190px,1.3fr)_1fr_1fr] gap-2.5 @xl:gap-3 items-center"
              >
                <div className="text-xs font-medium text-foreground">{field.label}</div>
                {(["Motor", "Mobil"] as const).map((veh) => {
                  const tag = veh === "Motor" ? "r2" : "r4";
                  return (
                    <div key={veh} className="flex items-center gap-2">
                      <span className="@xl:hidden text-[11px] text-muted-foreground w-20 shrink-0">
                        {veh === "Motor" ? "Motor R2" : "Mobil R4"}
                      </span>
                      <div className="relative flex-1">
                        <Input
                          id={`param-${tag}-${field.key}`}
                          aria-label={`${field.label} ${veh}`}
                          type="number"
                          min="0"
                          step={field.inputKind === "percentage" ? "any" : "1"}
                          readOnly={!isInteractive}
                          tabIndex={!isInteractive ? -1 : undefined}
                          aria-readonly={!isEditing ? "true" : undefined}
                          value={vehicleDrafts[veh][field.key]}
                          onChange={(e) => {
                            if (!isInteractive) return;
                            onUpdateParameter(veh, field.key, e.target.value);
                          }}
                          className={cn(
                            "h-8 text-xs tabular-nums text-right transition-colors",
                            field.suffix ? "pr-10" : "pr-2.5",
                            isInteractive
                              ? "bg-background border-input text-foreground shadow-2xs"
                              : "border-transparent bg-muted/25 dark:bg-slate-900/40 shadow-none pointer-events-none cursor-default font-medium text-foreground focus-visible:ring-0"
                          )}
                        />
                        {field.suffix && (
                          <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground select-none">
                            {field.suffix}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

            {([
              {
                key: "opsenPkbPct" as const,
                label: "Persentase Opsen PKB (%)",
              },
              {
                key: "opsenBbnkbPct" as const,
                label: "Persentase Opsen BBNKB (%)",
              },
            ]).map((opsenField) => (
              <div
                key={opsenField.key}
                data-testid={`a1-row-${opsenField.key}`}
                className="px-3.5 py-2.5 grid grid-cols-1 @xl:grid-cols-[minmax(190px,1.3fr)_1fr_1fr] gap-2.5 @xl:gap-3 items-center"
              >
                <div className="text-xs font-medium text-foreground">{opsenField.label}</div>
                {(["Motor", "Mobil"] as const).map((veh) => {
                  const tag = veh === "Motor" ? "r2" : "r4";
                  const rule = veh === "Motor" ? motorRegionalRule : mobilRegionalRule;
                  const pctVal = getRegionalPctValue(rule, opsenField.key);
                  const isUnconfigured = pctVal === "";
                  return (
                    <div key={veh} className="flex items-center gap-2">
                      <span className="@xl:hidden text-[11px] text-muted-foreground w-20 shrink-0">
                        {veh === "Motor" ? "Motor R2" : "Mobil R4"}
                      </span>
                      <div className="relative flex-1">
                        <Input
                          id={`param-${tag}-${opsenField.key}`}
                          data-testid={`param-${tag}-${opsenField.key}`}
                          aria-label={`${opsenField.label} ${veh}`}
                          type="number"
                          min="0"
                          max="100"
                          step="any"
                          placeholder={isUnconfigured ? "Belum Dikonfigurasi" : "0"}
                          readOnly={!isInteractive || !rule || !onUpdateRegionalOpsenPct}
                          tabIndex={!isInteractive ? -1 : undefined}
                          aria-readonly={!isEditing ? "true" : undefined}
                          value={pctVal}
                          onChange={(e) => {
                            if (!isInteractive || !rule || !onUpdateRegionalOpsenPct) return;
                            onUpdateRegionalOpsenPct(rule.id, opsenField.key, e.target.value);
                          }}
                          className={cn(
                            "h-8 text-xs tabular-nums text-right pr-10 transition-colors",
                            isInteractive && rule && onUpdateRegionalOpsenPct
                              ? "bg-background border-input text-foreground shadow-2xs"
                              : "border-transparent bg-muted/25 dark:bg-slate-900/40 shadow-none pointer-events-none cursor-default font-medium text-foreground focus-visible:ring-0"
                          )}
                        />
                        <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground select-none">
                          %
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* A2. Nominal Denda & Biaya Proses */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-foreground">A2. Nominal Denda &amp; Biaya Proses</h3>
        <div className="rounded-lg border border-border/80 bg-card overflow-hidden">
          <div className="hidden @xl:grid @xl:grid-cols-[minmax(190px,1.3fr)_1fr_1fr] gap-3 px-3.5 py-2 bg-muted/40 border-b border-border/70 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span>Biaya</span>
            <span>Motor R2</span>
            <span>Mobil R4</span>
          </div>
          <div className="divide-y divide-border/60">
            {nominalFields.map((field) => (
              <div
                key={field.key}
                className="px-3.5 py-2.5 grid grid-cols-1 @xl:grid-cols-[minmax(190px,1.3fr)_1fr_1fr] gap-2.5 @xl:gap-3 items-center"
              >
                <div className="text-xs font-medium text-foreground">{field.label}</div>
                {(["Motor", "Mobil"] as const).map((veh) => {
                  const tag = veh === "Motor" ? "r2" : "r4";
                  return (
                    <div key={veh} className="flex items-center gap-2">
                      <span className="@xl:hidden text-[11px] text-muted-foreground w-20 shrink-0">
                        {veh === "Motor" ? "Motor R2" : "Mobil R4"}
                      </span>
                      <div className="flex-1">
                        {renderCurrencyInput({
                          id: `param-${tag}-${field.key}`,
                          ariaLabel: `${field.label} ${veh}`,
                          value: vehicleDrafts[veh][field.key],
                          isEditing,
                          disabled: isSaving,
                          onChange: (digits) => onUpdateParameter(veh, field.key, digits),
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* A3. Master Nominal (Tanpa Toggle On/Off — Aktivasi Komponen diatur di Kategori C) */}
      <section id="section-master-nominal" data-b1-no-toggle="true" className="space-y-2">
        <h3 className="text-xs font-semibold text-foreground">A3. Master Nominal</h3>

        <div className="rounded-lg border border-border/80 bg-card overflow-hidden">
          <div className="hidden @xl:grid @xl:grid-cols-[minmax(175px,1.25fr)_1fr_1fr] gap-3 px-3.5 py-2 bg-muted/40 border-b border-border/70 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span>Komponen</span>
            <span>Motor R2</span>
            <span>Mobil R4</span>
          </div>

          <div className="divide-y divide-border/60">
            {GENERAL_COMPONENT_ORDER.map((varKey) => {
              const meta = GENERAL_COMPONENT_METADATA[varKey];
              const r2Cfg = general7R2.find((g) => g.variableKey === varKey)!;
              const r4Cfg = general7R4.find((g) => g.variableKey === varKey)!;

              return (
                <div
                  key={varKey}
                  data-general-var-row={varKey}
                  className="px-3.5 py-2.5 grid grid-cols-1 @xl:grid-cols-[minmax(175px,1.25fr)_1fr_1fr] gap-2.5 @xl:gap-3 items-center"
                >
                  <div className="text-xs font-medium text-foreground">{meta.label}</div>
                  {(["Motor", "Mobil"] as const).map((veh) => {
                    const tag = veh === "Motor" ? "r2" : "r4";
                    const cfg = veh === "Motor" ? r2Cfg : r4Cfg;
                    return (
                      <div key={veh} className="flex items-center gap-2 min-w-0">
                        <span className="@xl:hidden text-[11px] font-semibold text-muted-foreground w-20 shrink-0">
                          {veh === "Motor" ? "Motor R2" : "Mobil R4"}
                        </span>
                        <div className="flex-1 min-w-0">
                          {renderCurrencyInput({
                            id: `input-general-default-${tag}-${varKey}`,
                            ariaLabel: `Nominal ${meta.label} ${veh}`,
                            value: String(cfg.defaultValue ?? 0),
                            isEditing,
                            disabled: isSaving,
                            onChange: (digits) =>
                              onUpdateGeneralComponent(veh, varKey, {
                                defaultValue: Math.max(0, Math.round(Number(digits || "0") || 0)),
                              }),
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* A4. Pembulatan Otomatis Hasil Estimasi */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-foreground">
          A4. Pembulatan Otomatis Hasil Estimasi
        </h3>
        <div
          id="fixed-rounding-info"
          className="rounded-lg border border-border/80 bg-card px-3.5 py-3 flex flex-col gap-3"
        >
          <div className="flex flex-col @xl:flex-row @xl:items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <label
                htmlFor="select-a4-kelipatan-pembulatan"
                className="text-xs font-medium text-foreground"
              >
                Kelipatan Pembulatan
              </label>
              <Badge
                id="badge-active-rounding"
                variant="outline"
                className="text-[11px] font-medium tabular-nums"
              >
                Aktif: {activeRoundingLabel}
              </Badge>
            </div>

            <div className="w-full @xl:w-[270px] shrink-0">
              <Select
                value={String(activeRounding)}
                disabled={!isInteractive}
                onValueChange={(val) => {
                  if (!isInteractive) return;
                  onUpdateRoundingMultiple(val);
                }}
              >
                <SelectTrigger
                  id="select-a4-kelipatan-pembulatan"
                  aria-label="Pilih kelipatan pembulatan hasil estimasi"
                  className={cn(
                    "h-8 w-full text-xs tabular-nums",
                    isInteractive
                      ? "bg-background border-input"
                      : "bg-muted/30 border-border/60 text-foreground"
                  )}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ALLOWED_ROUNDING_MULTIPLES.map((opt) => (
                    <SelectItem
                      key={opt}
                      value={String(opt)}
                      className="text-xs tabular-nums"
                    >
                      {ROUNDING_OPTION_LABELS[opt]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div
            id="rounding-example-preview"
            className="rounded-md border border-border/60 bg-muted/25 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          >
            <span className="text-muted-foreground">Contoh hasil pembulatan:</span>
            <span className="tabular-nums font-medium text-foreground">
              Sebelum: {formatRp(ROUNDING_SAMPLE_RAW)} → Sesudah:{" "}
              <strong className="text-primary">{formatRp(roundingExampleAfter)}</strong>
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};

// ─── B. Input Buat Order ──────────────────────────────────────────────────────────────────────

export interface WorkspaceCategoryBProps extends WorkspaceCategoryCommonProps {
  onUpdateGeneralComponent: (
    vehicle: "Mobil" | "Motor",
    variableKey: EstimationGeneralVariableKey,
    patch: Partial<GeneralCostComponentConfig>
  ) => void;
  onUpdateServiceFeeInputSettings: (patch: Partial<ServiceFeeInputVisibilityConfig>) => void;
}

export const WorkspaceCategoryBPanel: React.FC<WorkspaceCategoryBProps> = ({
  vehicleDrafts,
  generalTemplates,
  isSaving,
  isEditing,
  isDirty,
  onStartEdit,
  onResetCategory,
  onCancelEdit,
  onSaveCategory,
  onUpdateGeneralComponent,
  onUpdateServiceFeeInputSettings,
}) => {
  const general7R2 = React.useMemo(
    () =>
      vehicleDrafts.Motor.generalCostComponents?.length
        ? vehicleDrafts.Motor.generalCostComponents
        : resolveTemplateGeneralCostComponents(generalTemplates.Motor),
    [vehicleDrafts.Motor.generalCostComponents, generalTemplates.Motor]
  );

  const general7R4 = React.useMemo(
    () =>
      vehicleDrafts.Mobil.generalCostComponents?.length
        ? vehicleDrafts.Mobil.generalCostComponents
        : resolveTemplateGeneralCostComponents(generalTemplates.Mobil),
    [vehicleDrafts.Mobil.generalCostComponents, generalTemplates.Mobil]
  );

  const feeVis: ServiceFeeInputVisibilityConfig =
    vehicleDrafts.Mobil.serviceFeeInputSettings ||
    vehicleDrafts.Motor.serviceFeeInputSettings ||
    generalTemplates.Mobil?.serviceFeeInputSettings ||
    generalTemplates.Motor?.serviceFeeInputSettings ||
    {};

  const tabBFields = React.useMemo(
    () =>
      resolveTabBFieldDefinitions({
        generalR4: general7R4,
        generalR2: general7R2,
        feeSettings: feeVis,
        templates: generalTemplates,
      }),
    [general7R4, general7R2, feeVis, generalTemplates]
  );

  const handleToggleGeneralShowInForm = (varKey: EstimationGeneralVariableKey, nextShow: boolean) => {
    if (!isEditing || isSaving) return;
    onUpdateGeneralComponent("Motor", varKey, { showInForm: nextShow });
    onUpdateGeneralComponent("Mobil", varKey, { showInForm: nextShow });
  };

  const handleChangeGeneralSourceMode = (
    varKey: EstimationGeneralVariableKey,
    mode: GeneralNominalSourceMode
  ) => {
    if (!isEditing || isSaving) return;
    onUpdateGeneralComponent("Motor", varKey, { nominalSourceMode: mode });
    onUpdateGeneralComponent("Mobil", varKey, { nominalSourceMode: mode });
  };

  const b2ShownCount = tabBFields.filter((f) => f.showInForm).length;
  const b2TotalCount = tabBFields.length;

  return (
    <div className="space-y-4">
      <CategoryModeBar
        categoryId="B"
        title="B. Input Buat Order"
        description={`Menentukan field yang tampil saat Buat Order & Simulasi Real-Time (${b2ShownCount}/${b2TotalCount} tampil) serta sumber nilainya: Database Samsat, Manual (Isi di Order), Master Nominal dari Tab A, atau Aturan Rumus (Template) dari Tab C.`}
        isEditing={isEditing}
        isDirty={isDirty}
        isSaving={isSaving}
        onStartEdit={onStartEdit}
        onReset={onResetCategory}
        onCancel={onCancelEdit}
        onSave={onSaveCategory}
      />

      <section id="section-b2">
        <div className="rounded-lg border border-border/80 bg-card overflow-hidden">
          <div className="hidden @xl:grid @xl:grid-cols-[minmax(180px,1.25fr)_140px_minmax(180px,1fr)] gap-3 px-3.5 py-2 bg-muted/40 border-b border-border/70 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span>Komponen</span>
            <span className="text-center">Tampilkan di Form</span>
            <span>Sumber Nilai</span>
          </div>
          <div className="divide-y divide-border/60">
            {/* Location Inputs (Samsat Asal & Samsat Tujuan — Database Samsat Canonical ID) */}
            {TAB_B_LOCATION_INPUT_DEFS.map((loc) => {
              const checked = feeVis[loc.settingKey] !== false;
              return (
                <div
                  key={loc.id}
                  data-testid={`b2-row-${loc.id}`}
                  data-b2-row={loc.id}
                  className="px-3.5 py-2.5 grid grid-cols-1 @xl:grid-cols-[minmax(180px,1.25fr)_140px_minmax(180px,1fr)] gap-2.5 @xl:gap-3 items-center"
                >
                  <div className="text-xs font-medium text-foreground">{loc.label}</div>
                  <div className="flex items-center justify-between @xl:justify-center gap-2">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Tampilkan di Form</span>
                    <div className="flex items-center gap-2">
                      <Switch
                        id={`switch-b2-${loc.settingKey}`}
                        data-testid={`switch-b2-${loc.settingKey}`}
                        checked={checked}
                        disabled={!isEditing || isSaving}
                        onCheckedChange={(val) => {
                          if (!isEditing || isSaving) return;
                          onUpdateServiceFeeInputSettings({ [loc.settingKey]: val });
                        }}
                        aria-label={`Tampilkan ${loc.label} di Form`}
                        className={!isEditing ? "disabled:opacity-75 pointer-events-none" : undefined}
                      />
                      <span
                        className={cn(
                          "text-[11px] min-w-[52px]",
                          checked ? "text-primary font-medium" : "text-muted-foreground"
                        )}
                      >
                        {checked ? "Tampil" : "Sembunyi"}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between @xl:block">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Sumber Nilai</span>
                    <span data-b2-database-samsat={loc.id} className="text-xs font-medium text-primary">
                      Database Samsat
                    </span>
                  </div>
                </div>
              );
            })}

            {GENERAL_COMPONENT_ORDER.map((varKey) => {
              const meta = GENERAL_COMPONENT_METADATA[varKey];
              const r4Cfg = general7R4.find((g) => g.variableKey === varKey)!;
              const r2Cfg = general7R2.find((g) => g.variableKey === varKey)!;
              const isShown = r4Cfg.showInForm !== false && r2Cfg.showInForm !== false;
              const rawMode = (r4Cfg.nominalSourceMode || "manual") as GeneralNominalSourceMode;
              const uiSourceLabel =
                rawMode === "fixed"
                  ? "Master Nominal"
                  : rawMode === "template_rule"
                    ? "Aturan Rumus (Template)"
                    : rawMode === "percentage_pkb"
                      ? "Persentase PKB"
                      : rawMode === "percentage_njkb"
                        ? "Persentase NJKB"
                        : "Manual (Isi di Order)";

              return (
                <div
                  key={varKey}
                  data-b2-row={varKey}
                  className="px-3.5 py-2.5 grid grid-cols-1 @xl:grid-cols-[minmax(180px,1.25fr)_140px_minmax(180px,1fr)] gap-2.5 @xl:gap-3 items-center"
                >
                  <div className="text-xs font-medium text-foreground">{meta.label}</div>
                  <div className="flex items-center justify-between @xl:justify-center gap-2">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Tampilkan di Form</span>
                    <div className="flex items-center gap-2">
                      <Switch
                        id={`switch-b2-show-${varKey}`}
                        checked={isShown}
                        disabled={!isEditing || isSaving}
                        onCheckedChange={(checked) => handleToggleGeneralShowInForm(varKey, checked)}
                        aria-label={`Tampilkan ${meta.label} di Form`}
                        className={!isEditing ? "disabled:opacity-75 pointer-events-none" : undefined}
                      />
                      <span
                        className={cn(
                          "text-[11px] min-w-[52px]",
                          isShown ? "text-primary font-medium" : "text-muted-foreground"
                        )}
                      >
                        {isShown ? "Tampil" : "Sembunyi"}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between @xl:block">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Sumber Nilai</span>
                    {!isEditing ? (
                      <span
                        id={`select-b2-source-${varKey}`}
                        data-readonly-source={rawMode}
                        className="text-xs font-medium text-foreground"
                      >
                        {uiSourceLabel}
                      </span>
                    ) : (
                      <Select
                        value={rawMode}
                        disabled={isSaving}
                        onValueChange={(v) =>
                          handleChangeGeneralSourceMode(varKey, v as GeneralNominalSourceMode)
                        }
                      >
                        <SelectTrigger
                          id={`select-b2-source-${varKey}`}
                          className="h-8 text-xs bg-background border-input"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="manual" className="text-xs">
                            Manual (Isi di Order)
                          </SelectItem>
                          <SelectItem value="fixed" className="text-xs">
                            Master Nominal
                          </SelectItem>
                          <SelectItem value="template_rule" className="text-xs">
                            Aturan Rumus (Template)
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Date Inputs (Toggleable Form Visibility, Fixed Manual Input) */}
            {TAB_B_DATE_INPUT_DEFS.map((dt) => {
              const checked = feeVis[dt.settingKey] !== false;
              return (
                <div
                  key={dt.id}
                  data-testid={`b2-row-${dt.id}`}
                  data-b2-row={dt.id}
                  className="px-3.5 py-2.5 grid grid-cols-1 @xl:grid-cols-[minmax(180px,1.25fr)_140px_minmax(180px,1fr)] gap-2.5 @xl:gap-3 items-center"
                >
                  <div className="text-xs font-medium text-foreground">{dt.label}</div>
                  <div className="flex items-center justify-between @xl:justify-center gap-2">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Tampilkan di Form</span>
                    <div className="flex items-center gap-2">
                      <Switch
                        id={`switch-b2-${dt.settingKey}`}
                        data-testid={`switch-b2-${dt.settingKey}`}
                        checked={checked}
                        disabled={!isEditing || isSaving}
                        onCheckedChange={(val) => {
                          if (!isEditing || isSaving) return;
                          onUpdateServiceFeeInputSettings({ [dt.settingKey]: val });
                        }}
                        aria-label={`Tampilkan ${dt.label} di Form`}
                        className={!isEditing ? "disabled:opacity-75 pointer-events-none" : undefined}
                      />
                      <span
                        className={cn(
                          "text-[11px] min-w-[52px]",
                          checked ? "text-primary font-medium" : "text-muted-foreground"
                        )}
                      >
                        {checked ? "Tampil" : "Sembunyi"}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between @xl:block">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Sumber Nilai</span>
                    <span data-b2-manual-locked={dt.id} className="text-xs text-muted-foreground">
                      Manual (Isi di Order)
                    </span>
                  </div>
                </div>
              );
            })}

            {/* NJKB Kendaraan (Per Kendaraan / Per Order — Manual di Buat Order & Simulasi, bukan A3 Global) */}
            {(() => {
              const checked = feeVis[TAB_B_NJKB_INPUT_DEF.settingKey] !== false;
              return (
                <div
                  key={TAB_B_NJKB_INPUT_DEF.id}
                  data-testid={`b2-row-${TAB_B_NJKB_INPUT_DEF.id}`}
                  data-b2-row={TAB_B_NJKB_INPUT_DEF.id}
                  className="px-3.5 py-2.5 grid grid-cols-1 @xl:grid-cols-[minmax(180px,1.25fr)_140px_minmax(180px,1fr)] gap-2.5 @xl:gap-3 items-center"
                >
                  <div className="text-xs font-medium text-foreground">{TAB_B_NJKB_INPUT_DEF.label}</div>
                  <div className="flex items-center justify-between @xl:justify-center gap-2">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Tampilkan di Form</span>
                    <div className="flex items-center gap-2">
                      <Switch
                        id={`switch-b2-${TAB_B_NJKB_INPUT_DEF.settingKey}`}
                        data-testid={`switch-b2-${TAB_B_NJKB_INPUT_DEF.settingKey}`}
                        checked={checked}
                        disabled={!isEditing || isSaving}
                        onCheckedChange={(val) => {
                          if (!isEditing || isSaving) return;
                          onUpdateServiceFeeInputSettings({ [TAB_B_NJKB_INPUT_DEF.settingKey]: val });
                        }}
                        aria-label={`Tampilkan ${TAB_B_NJKB_INPUT_DEF.label} di Form`}
                        className={!isEditing ? "disabled:opacity-75 pointer-events-none" : undefined}
                      />
                      <span
                        className={cn(
                          "text-[11px] min-w-[52px]",
                          checked ? "text-primary font-medium" : "text-muted-foreground"
                        )}
                      >
                        {checked ? "Tampil" : "Sembunyi"}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between @xl:block">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Sumber Nilai</span>
                    <span data-b2-manual-locked={TAB_B_NJKB_INPUT_DEF.id} className="text-xs text-muted-foreground">
                      Manual (Isi di Order)
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Tarif Jasa & Biaya Operasional Visibility (Master Nominal) */}
            {TAB_B_SERVICE_FEE_INPUT_DEFS.map((item) => {
              const checked = feeVis[item.settingKey] !== false;
              return (
                <div
                  key={item.id}
                  data-testid={`b2-row-${item.id}`}
                  data-b2-row={item.id}
                  className="px-3.5 py-2.5 grid grid-cols-1 @xl:grid-cols-[minmax(180px,1.25fr)_140px_minmax(180px,1fr)] gap-2.5 @xl:gap-3 items-center"
                >
                  <div className="text-xs font-medium text-foreground">{item.label}</div>
                  <div className="flex items-center justify-between @xl:justify-center gap-2">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Tampilkan di Form</span>
                    <div className="flex items-center gap-2">
                      <Switch
                        id={`switch-b2-${item.settingKey}`}
                        data-testid={`switch-b2-${item.settingKey}`}
                        checked={checked}
                        disabled={!isEditing || isSaving}
                        onCheckedChange={(val) => {
                          if (!isEditing || isSaving) return;
                          onUpdateServiceFeeInputSettings({ [item.settingKey]: val });
                        }}
                        aria-label={`Tampilkan ${item.label} di Form`}
                        className={!isEditing ? "disabled:opacity-75 pointer-events-none" : undefined}
                      />
                      <span
                        className={cn(
                          "text-[11px] min-w-[52px]",
                          checked ? "text-primary font-medium" : "text-muted-foreground"
                        )}
                      >
                        {checked ? "Tampil" : "Sembunyi"}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center justify-between @xl:block">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Sumber Nilai</span>
                    <span data-b2-master-locked={item.settingKey} className="text-xs font-medium text-primary">
                      Master Nominal
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};

// ─── C. Detail Komponen Estimasi ──────────────────────────────────────────────────────────────

export interface WorkspaceCategoryCProps {
  serviceName: string;
  vehicleDrafts: Record<"Mobil" | "Motor", WorkspaceVehicleDraftView>;
  generalTemplates: Record<"Mobil" | "Motor", EstimationTemplateConfig>;
  isSaving: boolean;
  isDirty: boolean;
  onResetCategory: () => void;
  onCancelEdit: () => void;
  onSaveCategory: () => void;
  onToggleUnifiedComponentActive: (componentId: string) => void;
  onOpenFormulaModal: (componentId: string) => void;
}

export const WorkspaceCategoryCPanel: React.FC<WorkspaceCategoryCProps> = ({
  serviceName,
  vehicleDrafts,
  generalTemplates,
  isSaving,
  isDirty,
  onResetCategory,
  onCancelEdit,
  onSaveCategory,
  onToggleUnifiedComponentActive,
  onOpenFormulaModal,
}) => {
  const unifiedRows = React.useMemo(
    () => buildUnifiedCatCRows(vehicleDrafts.Motor.components, vehicleDrafts.Mobil.components),
    [vehicleDrafts.Motor.components, vehicleDrafts.Mobil.components]
  );

  const resolveUnifiedFormulaDisplay = (row: (typeof unifiedRows)[number]) => {
    const primaryVeh: "Mobil" | "Motor" = row.r4Rule ? "Mobil" : "Motor";
    const primaryRule = (row.r4Rule || row.r2Rule)!;
    const primarySpec: ComponentFormulaSpec = getDefaultFormulaSpecForComponent(
      primaryRule,
      serviceName,
      primaryVeh,
      generalTemplates[primaryVeh]
    );
    const r2Spec = row.r2Rule
      ? getDefaultFormulaSpecForComponent(row.r2Rule, serviceName, "Motor", generalTemplates.Motor)
      : null;
    const r4Spec = row.r4Rule
      ? getDefaultFormulaSpecForComponent(row.r4Rule, serviceName, "Mobil", generalTemplates.Mobil)
      : null;
    const hasLegacyDivergence =
      Boolean(r2Spec && r4Spec) && JSON.stringify(r2Spec) !== JSON.stringify(r4Spec);

    const readable = formatFormulaReadable(primarySpec, {
      serviceType: serviceName,
      vehicleType: primaryVeh,
      componentId: primaryRule.id,
      componentCategory: primaryRule.category,
      allComponents: generalTemplates[primaryVeh].components,
      template: generalTemplates[primaryVeh],
    });
    return { readable, hasLegacyDivergence };
  };

  return (
    <div className="space-y-4">
      <CategoryModeBar
        categoryId="C"
        title="C. Detail Komponen Estimasi"
        description="Aktifkan komponen yang digunakan dalam perhitungan estimasi dan kelola formula perhitungan secara langsung tanpa duplikasi Motor R2 / Mobil R4."
        isEditing={isDirty}
        isDirty={isDirty}
        isSaving={isSaving}
        showEditButton={false}
        readOnlyLabel="Tersimpan"
        editModeLabel="Perubahan Belum Disimpan"
        onStartEdit={() => {}}
        onReset={onResetCategory}
        onCancel={onCancelEdit}
        onSave={onSaveCategory}
      />

      <div className="space-y-3.5">
        {CAT_C_SECTIONS.map((sec) => {
          const rows = unifiedRows.filter((r) => r.sectionCode === sec.code);
          if (rows.length === 0) return null;
          return (
            <div
              key={sec.code}
              data-catc-section={sec.code}
              className="rounded-lg border border-border/80 bg-card overflow-hidden"
            >
              <div className="hidden @2xl:grid @2xl:grid-cols-[minmax(150px,0.95fr)_145px_minmax(220px,1.5fr)_118px] gap-3 px-3.5 py-2 bg-muted/40 border-b border-border/70 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground items-center">
                <span>{sec.title}</span>
                <span className="text-center">Gunakan di Estimasi</span>
                <span>Formula</span>
                <span className="text-right">Aksi</span>
              </div>
              <div className="@2xl:hidden px-3.5 py-2 bg-muted/40 border-b border-border/70 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-foreground">{sec.title}</span>
                <span className="text-[11px] text-muted-foreground tabular-nums">
                  {rows.length} komponen
                </span>
              </div>
              <div className="divide-y divide-border/60">
                {rows.map((row) => {
                  const isUsedInEstimation = Boolean(
                    row.r4Rule?.isActive ?? row.r2Rule?.isActive
                  );
                  const { readable, hasLegacyDivergence } = resolveUnifiedFormulaDisplay(row);

                  return (
                    <div
                      key={row.id}
                      data-catc-row={row.id}
                      className="px-3.5 py-2.5 grid grid-cols-1 @2xl:grid-cols-[minmax(150px,0.95fr)_145px_minmax(220px,1.5fr)_118px] gap-2.5 @2xl:gap-3 items-center hover:bg-muted/15 transition-colors"
                    >
                      <div className="text-xs font-medium text-foreground min-w-0">
                        {row.name}
                      </div>

                      <div className="flex items-center justify-between @2xl:justify-center gap-2">
                        <span className="@2xl:hidden text-[11px] text-muted-foreground">
                          Gunakan di Estimasi
                        </span>
                        <div className="flex items-center gap-2">
                          <Switch
                            id={`switch-comp-use-${row.id}`}
                            data-testid={`switch-comp-use-${row.id}`}
                            checked={isUsedInEstimation}
                            disabled={isSaving}
                            onCheckedChange={() => {
                              if (isSaving) return;
                              onToggleUnifiedComponentActive(row.id);
                            }}
                            aria-label={`Gunakan ${row.name} di Estimasi`}
                          />
                          <span
                            className={cn(
                              "text-[11px] min-w-[52px]",
                              isUsedInEstimation
                                ? "text-primary font-medium"
                                : "text-muted-foreground"
                            )}
                          >
                            {isUsedInEstimation ? "Aktif" : "Nonaktif"}
                          </span>
                        </div>
                      </div>

                      <div className="min-w-0">
                        <span className="@2xl:hidden text-[10.5px] uppercase tracking-wide text-muted-foreground block mb-0.5">
                          Formula
                        </span>
                        <div
                          data-catc-formula={row.id}
                          className="text-xs font-mono text-foreground/90 break-words leading-relaxed"
                        >
                          {readable}
                        </div>
                        {hasLegacyDivergence && (
                          <div className="text-[10.5px] text-amber-600 dark:text-amber-400 mt-0.5">
                            Terdapat perbedaan formula R2 lama — simpan melalui Edit Formula untuk menyatukan.
                          </div>
                        )}
                      </div>

                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          data-edit-formula={row.id}
                          disabled={isSaving}
                          onClick={() => onOpenFormulaModal(row.id)}
                          className="h-7 px-2.5 text-[11px] shrink-0 gap-1 border-input"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          <span>Edit Formula</span>
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ─── D & E. Mutasi Masuk / Keluar ─────────────────────────────────────────────────────────────

export interface WorkspaceMutasiPanelProps extends CategoryEditModeProps {
  kind: "masuk" | "keluar";
  rows: UnifiedMutasiComponentRow[];
  samsatDraft: SamsatDraftSummarySource;
  mutasiPrices: Record<string, { r2?: string; r4?: string; isOverrideR2?: boolean; isOverrideR4?: boolean }>;
  activeSamsatLabel?: string;
  pricingError: string | null;
  isSaving: boolean;
  onReloadPricing: () => void;
  onToggleMutasiComponent: (vehicle: "Mobil" | "Motor", componentId: string) => void;
}

export const WorkspaceMutasiPanel: React.FC<WorkspaceMutasiPanelProps> = ({
  kind,
  rows,
  samsatDraft,
  mutasiPrices,
  activeSamsatLabel,
  pricingError,
  isSaving,
  isEditing,
  isDirty,
  onStartEdit,
  onResetCategory,
  onCancelEdit,
  onSaveCategory,
  onReloadPricing,
  onToggleMutasiComponent,
}) => {
  const isMasuk = kind === "masuk";
  const category = isMasuk ? "Mutasi Masuk" : "Mutasi Keluar";
  const r2Active = rows.filter((r) => Boolean(samsatDraft.selectedComponentsR2[r.id])).length;
  const r4Active = rows.filter((r) => Boolean(samsatDraft.selectedComponents[r.id])).length;

  return (
    <div id={`general-sec-${isMasuk ? "mutasi-masuk" : "mutasi-keluar"}`} className="space-y-4">
      <CategoryModeBar
        categoryId={isMasuk ? "D" : "E"}
        title={
          <span className="inline-flex items-center gap-1.5">
            {isMasuk ? (
              <ArrowDownLeft className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <ArrowUpRight className="w-4 h-4 text-blue-500 shrink-0" />
            )}
            <span>{isMasuk ? "D. Mutasi Masuk" : "E. Mutasi Keluar"}</span>
          </span>
        }
        description={
          isMasuk
            ? `Aktivasi komponen Samsat tujuan pada layanan ini (R2: ${r2Active} aktif · R4: ${r4Active} aktif).`
            : `Aktivasi komponen cek fisik & arsip Samsat asal pada layanan ini (R2: ${r2Active} aktif · R4: ${r4Active} aktif).`
        }
        isEditing={isEditing}
        isDirty={isDirty}
        isSaving={isSaving}
        onStartEdit={onStartEdit}
        onReset={onResetCategory}
        onCancel={onCancelEdit}
        onSave={onSaveCategory}
      />

      {/* Component Activation & Price Table */}
      {pricingError && rows.length === 0 ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive flex items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Gagal memuat daftar komponen {category}</p>
              <p className="text-destructive/80 mt-0.5">{pricingError}</p>
            </div>
          </div>
          <Button type="button" size="sm" variant="outline" onClick={onReloadPricing}>
            <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
            Muat Ulang
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-5 text-center space-y-1 bg-muted/20">
          <p className="text-xs font-semibold text-foreground">
            Tidak ada komponen aktif pada kategori {category}
          </p>
          <p className="text-xs text-muted-foreground">
            Belum ada komponen {category} yang diaktifkan untuk layanan ini.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border border-border/80 bg-card overflow-hidden">
          <div className="hidden @xl:grid @xl:grid-cols-[minmax(180px,1.5fr)_100px_100px_76px_76px] gap-2 px-3.5 py-2 bg-muted/40 border-b border-border/70 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            <span>Komponen {category}</span>
            <span className="text-right">Tarif R2</span>
            <span className="text-right">Tarif R4</span>
            <span className="text-center">Aktif R2</span>
            <span className="text-center">Aktif R4</span>
          </div>
          <div className="divide-y divide-border/60">
            {rows.map((row) => {
              const r2PriceNum = Number(mutasiPrices[row.id]?.r2 ?? row.r2Price ?? 0) || 0;
              const r4PriceNum = Number(mutasiPrices[row.id]?.r4 ?? row.r4Price ?? 0) || 0;
              const isOverR2 = Boolean(mutasiPrices[row.id]?.isOverrideR2);
              const isOverR4 = Boolean(mutasiPrices[row.id]?.isOverrideR4);
              return (
                <div
                  key={row.id}
                  data-mutasi-row={row.id}
                  className="px-3.5 py-2.5 grid grid-cols-1 @xl:grid-cols-[minmax(180px,1.5fr)_100px_100px_76px_76px] gap-2 items-center"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-foreground truncate">{row.name}</div>
                    {(isOverR2 || isOverR4) && activeSamsatLabel && (
                      <div className="text-[10.5px] text-amber-600 dark:text-amber-400 truncate">
                        Override Samsat ({activeSamsatLabel})
                      </div>
                    )}
                  </div>
                  <div className="text-xs font-medium tabular-nums text-foreground flex items-center justify-between @xl:block @xl:text-right whitespace-nowrap">
                    <span className="@xl:hidden text-muted-foreground font-normal">Tarif R2</span>
                    <span id={`mutasi-price-r2-${row.id}`}>{formatRp(r2PriceNum)}</span>
                  </div>
                  <div className="text-xs font-medium tabular-nums text-foreground flex items-center justify-between @xl:block @xl:text-right whitespace-nowrap">
                    <span className="@xl:hidden text-muted-foreground font-normal">Tarif R4</span>
                    <span id={`mutasi-price-r4-${row.id}`}>{formatRp(r4PriceNum)}</span>
                  </div>
                  <div className="flex items-center justify-between @xl:justify-center">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Aktif R2</span>
                    <Switch
                      id={`switch-mutasi-r2-${row.id}`}
                      checked={Boolean(samsatDraft.selectedComponentsR2[row.id])}
                      disabled={!isEditing || isSaving}
                      onCheckedChange={() => {
                        if (!isEditing || isSaving) return;
                        onToggleMutasiComponent("Motor", row.id);
                      }}
                      aria-label={`Gunakan ${row.name} Motor R2`}
                      className={!isEditing ? "disabled:opacity-75 pointer-events-none" : undefined}
                    />
                  </div>
                  <div className="flex items-center justify-between @xl:justify-center">
                    <span className="@xl:hidden text-[11px] text-muted-foreground">Aktif R4</span>
                    <Switch
                      id={`switch-mutasi-r4-${row.id}`}
                      checked={Boolean(samsatDraft.selectedComponents[row.id])}
                      disabled={!isEditing || isSaving}
                      onCheckedChange={() => {
                        if (!isEditing || isSaving) return;
                        onToggleMutasiComponent("Mobil", row.id);
                      }}
                      aria-label={`Gunakan ${row.name} Mobil R4`}
                      className={!isEditing ? "disabled:opacity-75 pointer-events-none" : undefined}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
