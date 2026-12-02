import React from "react";
import { RotateCcw } from "lucide-react";
import { cn } from "../ui/utils";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { Switch } from "../ui/switch";
import {
  buildVehicleSimulationResult,
  resolveGeneralComponentModeNominal,
  resolveTabBFieldDefinitions,
  resolveTabBSourceLabel,
  resolveTemplateGeneralCostComponents,
  SamsatDraftSummarySource,
  TabBFieldSourceKind,
} from "../../../domain/estimation/generalRulesHelpers";
import {
  EstimationGeneralVariableKey,
  EstimationTemplateConfig,
  ProgramSamsat,
} from "../../../domain/estimation/types";
import { getCanonicalWibTodayString } from "../../../domain/estimation/unifiedEstimator";
import { formatSimulationDateStatus } from "../../../domain/order/buatOrderFormHelpers";
import { SamsatCostItem } from "../../../domain/pricing/types";
import { resolveServiceId } from "../../data/pricingStore";
import { useSystemSettings } from "../../data/systemSettingsStore";
import { formatNominalThousands, formatRp, parseNominalDigits } from "./workspaceHelpers";

export type SimDeliveryMode = "Datang Langsung" | "Antar Saja" | "Jemput Saja" | "Antar & Jemput";

export interface SimSamsatOption {
  id: string;
  wilayah: string;
  name: string;
  nama_provinsi?: string;
  kode_kabupaten_kota?: string;
  status_aktif?: boolean | number;
}

export interface WorkspaceSimulationPanelProps {
  serviceName: string;
  generalTemplates: Record<"Mobil" | "Motor", EstimationTemplateConfig>;
  samsatOptions: ReadonlyArray<SimSamsatOption>;
  selectedSamsatId: string;
  selectedSamsatLabel: string;
  onSelectSamsatId?: (samsatId: string) => void;
  simSamsatAsalId?: string;
  onChangeSimSamsatAsalId?: (samsatId: string) => void;
  simSamsatTujuanId?: string;
  onChangeSimSamsatTujuanId?: (samsatId: string) => void;
  samsatDraft: SamsatDraftSummarySource;
  masterPricingItems: SamsatCostItem[];
  mutasiPrices: Record<string, { r2?: string; r4?: string }>;
  mutasiPricesAsal?: Record<string, { r2?: string; r4?: string }>;
  mutasiPricesTujuan?: Record<string, { r2?: string; r4?: string }>;
  simVehicle: "Motor" | "Mobil";
  onChangeSimVehicle: (veh: "Motor" | "Mobil") => void;
  simPkbRaw: string;
  onChangeSimPkbRaw: (val: string) => void;
  simPkbExpiryDate?: string;
  onChangeSimPkbExpiryDate?: (dateIso: string) => void;
  simStnkExpiryDate?: string;
  onChangeSimStnkExpiryDate?: (dateIso: string) => void;
  simOverdueMode?: "ontime" | "late";
  onChangeSimOverdueMode?: (mode: "ontime" | "late") => void;
  simStnkOverdueMode?: "ontime" | "late";
  onChangeSimStnkOverdueMode?: (mode: "ontime" | "late") => void;
  simProgram: ProgramSamsat;
  onChangeSimProgram: (prog: ProgramSamsat) => void;
  simNjkbRaw: string;
  onChangeSimNjkbRaw: (val: string) => void;
  simDeliveryMode: SimDeliveryMode;
  onChangeSimDeliveryMode: (mode: SimDeliveryMode) => void;
  simFreeBbn: boolean;
  onToggleSimFreeBbn: () => void;
  simGeneralManualValues?: Partial<Record<EstimationGeneralVariableKey, string>>;
  onChangeSimGeneralManualValue?: (key: EstimationGeneralVariableKey, val: string) => void;
  estimationDateOverride?: string;
  hasUnsavedDraft?: boolean;
  onResetSimulation: () => void;
}

export const WorkspaceSimulationPanel: React.FC<WorkspaceSimulationPanelProps> = ({
  serviceName,
  generalTemplates,
  samsatOptions,
  selectedSamsatId,
  selectedSamsatLabel,
  simSamsatAsalId: controlledAsalId,
  onChangeSimSamsatAsalId,
  simSamsatTujuanId: controlledTujuanId,
  onChangeSimSamsatTujuanId,
  samsatDraft,
  masterPricingItems,
  mutasiPrices,
  mutasiPricesAsal,
  mutasiPricesTujuan,
  simVehicle,
  onChangeSimVehicle,
  simPkbRaw,
  onChangeSimPkbRaw,
  simPkbExpiryDate: controlledPkbDate,
  onChangeSimPkbExpiryDate,
  simStnkExpiryDate: controlledStnkDate,
  onChangeSimStnkExpiryDate,
  simProgram,
  onChangeSimProgram,
  simNjkbRaw,
  onChangeSimNjkbRaw,
  simDeliveryMode,
  onChangeSimDeliveryMode,
  simFreeBbn,
  onToggleSimFreeBbn,
  simGeneralManualValues: controlledGeneralManualValues,
  onChangeSimGeneralManualValue,
  estimationDateOverride,
  hasUnsavedDraft = false,
  onResetSimulation,
}) => {
  const defaultTodayIso = React.useMemo(
    () => estimationDateOverride || getCanonicalWibTodayString(),
    [estimationDateOverride]
  );

  // Uncontrolled fallbacks for backward-compatible standalone usage
  const [localAsalId, setLocalAsalId] = React.useState<string>(selectedSamsatId);
  const [localTujuanId, setLocalTujuanId] = React.useState<string>(selectedSamsatId);
  const [localPkbDate, setLocalPkbDate] = React.useState<string>(defaultTodayIso);
  const [localStnkDate, setLocalStnkDate] = React.useState<string>(defaultTodayIso);
  const [localGeneralManualValues, setLocalGeneralManualValues] = React.useState<
    Partial<Record<EstimationGeneralVariableKey, string>>
  >({});

  React.useEffect(() => {
    setLocalAsalId(selectedSamsatId);
    setLocalTujuanId(selectedSamsatId);
  }, [selectedSamsatId]);

  const activeSamsatOptions = React.useMemo(
    () =>
      samsatOptions.filter(
        (s) => s.id !== "-" && s.id !== "__STANDARD__" && s.status_aktif !== false && s.status_aktif !== 0
      ),
    [samsatOptions]
  );

  const effectiveAsalId = controlledAsalId ?? localAsalId ?? selectedSamsatId;
  const effectiveTujuanId = controlledTujuanId ?? localTujuanId ?? selectedSamsatId;
  const simPkbExpiryDate = controlledPkbDate !== undefined ? controlledPkbDate : localPkbDate;
  const simStnkExpiryDate = controlledStnkDate !== undefined ? controlledStnkDate : localStnkDate;
  const simGeneralManualValues = controlledGeneralManualValues ?? localGeneralManualValues;

  const setSimAsalId = (id: string) => {
    if (onChangeSimSamsatAsalId) onChangeSimSamsatAsalId(id);
    else setLocalAsalId(id);
  };
  const setSimTujuanId = (id: string) => {
    if (onChangeSimSamsatTujuanId) onChangeSimSamsatTujuanId(id);
    else setLocalTujuanId(id);
  };
  const setSimPkbDate = (iso: string) => {
    if (onChangeSimPkbExpiryDate) onChangeSimPkbExpiryDate(iso);
    else setLocalPkbDate(iso);
  };
  const setSimStnkDate = (iso: string) => {
    if (onChangeSimStnkExpiryDate) onChangeSimStnkExpiryDate(iso);
    else setLocalStnkDate(iso);
  };
  const setGeneralManualValue = (key: EstimationGeneralVariableKey, val: string) => {
    if (key === "pkb") {
      onChangeSimPkbRaw(val);
      return;
    }
    if (onChangeSimGeneralManualValue) {
      onChangeSimGeneralManualValue(key, val);
    } else {
      setLocalGeneralManualValues((prev) => ({ ...prev, [key]: val }));
    }
  };

  const resolveSamsatOption = (id: string): SimSamsatOption | undefined =>
    activeSamsatOptions.find((s) => s.id === id) || samsatOptions.find((s) => s.id === id);

  const resolveSamsatLabel = (id: string): string => {
    const found = resolveSamsatOption(id);
    return found?.wilayah || found?.name || selectedSamsatLabel || "-";
  };

  const { getApprovedRegionalRule } = useSystemSettings();
  const asalOffice = resolveSamsatOption(effectiveAsalId);
  const tujuanOffice = resolveSamsatOption(effectiveTujuanId);
  const asalLabel = resolveSamsatLabel(effectiveAsalId);
  const tujuanLabel = resolveSamsatLabel(effectiveTujuanId);
  const provinsiAsal = asalOffice?.nama_provinsi;
  const provinsiTujuan = tujuanOffice?.nama_provinsi || provinsiAsal;
  const approvedRegionalRule = getApprovedRegionalRule({
    namaProvinsi: provinsiTujuan || provinsiAsal,
    samsatId: effectiveTujuanId || effectiveAsalId,
    vehicleType: simVehicle,
    serviceSlug: resolveServiceId(serviceName),
  });

  const activeTemplate = generalTemplates[simVehicle];
  const activeTemplateGeneralList = React.useMemo(
    () => resolveTemplateGeneralCostComponents(activeTemplate),
    [activeTemplate]
  );
  const feeSettings = activeTemplate.serviceFeeInputSettings || {};

  // Single canonical Tab B field definitions shared between Configuration Tab B and Real-Time Simulation
  const tabBFields = React.useMemo(
    () =>
      resolveTabBFieldDefinitions({
        templates: generalTemplates,
        feeSettings,
      }),
    [generalTemplates, feeSettings]
  );

  const isBbnMutasi =
    serviceName.includes("Balik") ||
    serviceName.includes("BBN") ||
    serviceName.includes("Mutasi") ||
    activeTemplate.components.some(
      (c) => c.isActive && c.customFormula && JSON.stringify(c.customFormula).toLowerCase().includes("njkb")
    );

  const antarSajaNom = Number(samsatDraft.biayaAntarSaja ?? samsatDraft.biayaAntarJemput ?? 0) || 0;
  const jemputSajaNom = Number(samsatDraft.biayaJemputSaja ?? samsatDraft.biayaAntarJemput ?? 0) || 0;
  const antarJemputNom = Number(samsatDraft.biayaAntarJemput ?? 0) || 0;

  const courierActiveInSamsat = samsatDraft.antarJemputEnabled !== false;
  const showAntarSaja = feeSettings.antarSajaShowInForm !== false;
  const showJemputSaja = feeSettings.jemputSajaShowInForm !== false;
  const showAntarJemput = feeSettings.antarJemputShowInForm !== false;
  const hasAnyCourierChoice = showAntarSaja || showJemputSaja || showAntarJemput;

  const courierChoices: Array<{ key: SimDeliveryMode; label: string; amount: number; disabled?: boolean }> = [
    { key: "Datang Langsung", label: "Datang Langsung", amount: 0 },
    ...(showAntarSaja
      ? [{ key: "Antar Saja" as const, label: "Antar Saja", amount: courierActiveInSamsat ? antarSajaNom : 0, disabled: !courierActiveInSamsat }]
      : []),
    ...(showJemputSaja
      ? [{ key: "Jemput Saja" as const, label: "Jemput Saja", amount: courierActiveInSamsat ? jemputSajaNom : 0, disabled: !courierActiveInSamsat }]
      : []),
    ...(showAntarJemput
      ? [{ key: "Antar & Jemput" as const, label: "Antar & Jemput", amount: courierActiveInSamsat ? antarJemputNom : 0, disabled: !courierActiveInSamsat }]
      : []),
  ];

  const effectiveSimDeliveryMode: SimDeliveryMode = courierChoices.some(
    (c) => c.key === simDeliveryMode && !c.disabled
  )
    ? simDeliveryMode
    : "Datang Langsung";

  React.useEffect(() => {
    if (effectiveSimDeliveryMode !== simDeliveryMode) {
      onChangeSimDeliveryMode(effectiveSimDeliveryMode);
    }
  }, [effectiveSimDeliveryMode, simDeliveryMode, onChangeSimDeliveryMode]);

  const simSamsatDraft: SamsatDraftSummarySource = React.useMemo(
    () => ({
      ...samsatDraft,
      antarJemputMode:
        effectiveSimDeliveryMode === "Datang Langsung"
          ? "Antar & Jemput"
          : effectiveSimDeliveryMode,
      antarJemputEnabled:
        effectiveSimDeliveryMode === "Datang Langsung" ? false : samsatDraft.antarJemputEnabled,
    }),
    [samsatDraft, effectiveSimDeliveryMode]
  );

  const pkbDateStatus = React.useMemo(
    () => formatSimulationDateStatus(simPkbExpiryDate, defaultTodayIso),
    [simPkbExpiryDate, defaultTodayIso]
  );
  const stnkDateStatus = React.useMemo(
    () => formatSimulationDateStatus(simStnkExpiryDate, defaultTodayIso),
    [simStnkExpiryDate, defaultTodayIso]
  );

  const generalVariableOverrides = React.useMemo(() => {
    const out: Partial<Record<EstimationGeneralVariableKey, number>> = {};
    for (const cfg of activeTemplateGeneralList) {
      if (cfg.nominalSourceMode !== "manual") continue;
      if (cfg.variableKey === "pkb") {
        const parsedPkb = parseInt(simPkbRaw || "0", 10);
        if (Number.isFinite(parsedPkb) && parsedPkb >= 0) {
          out.pkb = parsedPkb;
        }
        continue;
      }
      const rawVal = simGeneralManualValues[cfg.variableKey];
      if (rawVal !== undefined && String(rawVal).trim() !== "") {
        const parsed = parseInt(String(rawVal), 10);
        if (Number.isFinite(parsed) && parsed >= 0) {
          out[cfg.variableKey] = parsed;
        }
      }
    }
    return out;
  }, [activeTemplateGeneralList, simPkbRaw, simGeneralManualValues]);

  const simulationInput = React.useMemo(() => {
    const pkbFieldShown = feeSettings.pkbBerlakuSdShowInForm !== false;
    const stnkFieldShown = feeSettings.masaBerlakuStnkShowInForm !== false;
    return {
      pkbDasar: parseInt(simPkbRaw || "0", 10) || 0,
      njkb: simNjkbRaw.trim() !== "" ? parseInt(simNjkbRaw, 10) || 0 : undefined,
      // When empty or hidden in Tab B, fallback to reference date so zero fabricated overdue delay occurs
      tanggalJatuhTempo:
        pkbFieldShown && pkbDateStatus.expiryIso ? pkbDateStatus.expiryIso : defaultTodayIso,
      tanggalEstimasi: defaultTodayIso,
      tanggalBerlakuStnk:
        stnkFieldShown && stnkDateStatus.expiryIso ? stnkDateStatus.expiryIso : "",
      programSamsat: simProgram,
      freeBbn: Boolean(simFreeBbn),
      wilayahAsal: asalLabel,
      wilayahTujuan: tujuanLabel,
      provinsiAsal,
      provinsiTujuan,
      approvedRegionalRule,
      generalVariableOverrides,
    };
  }, [
    feeSettings.pkbBerlakuSdShowInForm,
    feeSettings.masaBerlakuStnkShowInForm,
    simPkbRaw,
    simNjkbRaw,
    pkbDateStatus.expiryIso,
    stnkDateStatus.expiryIso,
    defaultTodayIso,
    simProgram,
    simFreeBbn,
    asalLabel,
    tujuanLabel,
    provinsiAsal,
    provinsiTujuan,
    approvedRegionalRule,
    generalVariableOverrides,
  ]);

  const simResult = React.useMemo(() => {
    return buildVehicleSimulationResult({
      vehicle: simVehicle,
      serviceName,
      template: activeTemplate,
      samsatDraft: simSamsatDraft,
      masterItems: masterPricingItems,
      mutasiPricesOverride: mutasiPrices,
      mutasiPricesAsalOverride: mutasiPricesAsal ?? mutasiPrices,
      mutasiPricesTujuanOverride: mutasiPricesTujuan ?? mutasiPrices,
      simulationInput,
    });
  }, [
    simVehicle,
    serviceName,
    activeTemplate,
    simSamsatDraft,
    masterPricingItems,
    mutasiPrices,
    mutasiPricesAsal,
    mutasiPricesTujuan,
    simulationInput,
  ]);

  const tarifJasaShown = feeSettings.tarifJasaShowInForm !== false;
  const rawTaxAndMutasiSum = simResult.rawTaxAndMutasiSum;
  const jasaAmt =
    simResult.items.find(
      (i) => i.id.startsWith("sim-jasa-") || i.category === "Jasa" || i.id === "fee-jasa"
    )?.amount ?? 0;
  const kurirAmt =
    simResult.items.find(
      (i) => i.id === "sim-antar-jemput" || i.category === "Operasional" || i.id === "fee-kurir"
    )?.amount ?? 0;
  const lainnyaAmt = simResult.items
    .filter((i) => i.id.startsWith("sim-lainnya-") && i.includesInTotal)
    .reduce((acc, i) => acc + i.amount, 0);

  const visibleFormFieldsCount = tabBFields.filter((f) => f.showInForm).length;
  const summaryWilayahDisplay =
    asalLabel === tujuanLabel ? tujuanLabel : `${asalLabel} -> ${tujuanLabel}`;

  const renderGeneralFieldControl = (field: (typeof tabBFields)[number]) => {
    if (!field.variableKey) return null;
    const varKey = field.variableKey;
    const activeCfg = activeTemplateGeneralList.find((g) => g.variableKey === varKey);
    const effectiveMode = (activeCfg?.nominalSourceMode || field.sourceMode) as TabBFieldSourceKind;
    const sourceText = resolveTabBSourceLabel(effectiveMode);
    const inputId = varKey === "pkb" ? "sim-pkb-dasar" : `sim-general-${varKey}`;

    if (effectiveMode === "manual") {
      const currentRaw =
        varKey === "pkb" ? simPkbRaw : String(simGeneralManualValues[varKey] ?? "");
      return (
        <label key={field.id} className="space-y-1">
          <span className="flex items-center justify-between gap-1 text-xs font-medium text-foreground">
            <span>{field.label} (Rp)</span>
            <span className="text-[10px] font-normal text-muted-foreground">{sourceText}</span>
          </span>
          <div className="relative">
            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
              Rp
            </span>
            <Input
              id={inputId}
              type="text"
              inputMode="numeric"
              placeholder="0"
              value={formatNominalThousands(currentRaw)}
              onChange={(e) => setGeneralManualValue(varKey, parseNominalDigits(e.target.value))}
              className="h-8 pl-7 pr-2.5 text-xs tabular-nums text-right bg-background border-input"
            />
          </div>
        </label>
      );
    }

    const pkbBasis = parseInt(simPkbRaw || "0", 10) || 0;
    const njkbBasis = parseInt(simNjkbRaw || "0", 10) || 0;
    const masterVal =
      activeCfg
        ? resolveGeneralComponentModeNominal({
            config: activeCfg,
            pkbBasis,
            njkbBasis,
            templateFallbackAmount: activeCfg.defaultValue,
          })
        : null;
    const readOnlyDisplay =
      effectiveMode === "fixed"
        ? formatRp(masterVal ?? activeCfg?.defaultValue ?? 0)
        : masterVal !== null
          ? formatRp(masterVal)
          : "Mengikuti Rumus Tab C";

    return (
      <div key={field.id} className="space-y-1">
        <span className="flex items-center justify-between gap-1 text-xs font-medium text-foreground">
          <span>{field.label}</span>
          <span className="text-[10px] font-normal text-muted-foreground">{sourceText}</span>
        </span>
        <div
          id={inputId}
          data-source-mode={effectiveMode}
          className="h-8 px-2.5 rounded-md border border-border/80 bg-muted/40 flex items-center justify-between gap-2 text-xs text-muted-foreground"
        >
          <span className="truncate">{effectiveMode === "fixed" ? "Dari Master Tab A" : "Otomatis Tab C"}</span>
          <span className="font-medium tabular-nums text-foreground shrink-0">{readOnlyDisplay}</span>
        </div>
      </div>
    );
  };

  const renderDateValidityBadgeClass = (kind: ReturnType<typeof formatSimulationDateStatus>["kind"]) => {
    if (kind === "overdue") return "text-amber-600 dark:text-amber-400";
    if (kind === "today" || kind === "future") return "text-emerald-600 dark:text-emerald-400";
    return "text-muted-foreground";
  };

  return (
    <div id="general-simulation-panel" className="space-y-4">
      <div
        data-category-header="SIM"
        className="rounded-lg border border-border/80 bg-card px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-sm font-semibold text-foreground">
              Simulasi Real-Time — {serviceName}
            </h2>
            <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
              Mode Uji · Input Selalu Aktif
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            {hasUnsavedDraft
              ? `Menghitung dari draft aktif (${summaryWilayahDisplay}). Input simulasi sandbox tidak mengubah konfigurasi tersimpan.`
              : `Menguji aturan tersimpan (${summaryWilayahDisplay}). Input simulasi sandbox tidak mengubah konfigurasi tersimpan.`}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          variant="outline"
          id="btn-reset-simulation"
          onClick={() => {
            setLocalAsalId(selectedSamsatId);
            setLocalTujuanId(selectedSamsatId);
            setLocalPkbDate(defaultTodayIso);
            setLocalStnkDate(defaultTodayIso);
            setLocalGeneralManualValues({});
            onResetSimulation();
          }}
          className="h-8 px-2.5 text-xs gap-1.5 shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset Simulasi</span>
        </Button>
      </div>

      {/* Dynamic Parameter Uji Form aligned 100% with Tab B */}
      <div className="rounded-lg border border-border/80 bg-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
            Parameter Uji Simulasi (Sandbox)
          </div>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            Sinkron Tab B · {visibleFormFieldsCount}/{tabBFields.length} field tampil
          </span>
        </div>

        <div className="grid grid-cols-1 @md:grid-cols-2 @2xl:grid-cols-3 gap-3">
          {/* Dynamic Location Fields from Tab B (Samsat Asal & Samsat Tujuan) */}
          {tabBFields
            .filter((f) => f.kind === "location" && f.showInForm)
            .map((locField) => {
              const isAsal = locField.id === "samsatAsal";
              const selectId = isAsal ? "sim-samsat-asal" : "sim-samsat-tujuan";
              const currentValue = isAsal ? effectiveAsalId : effectiveTujuanId;
              const onValueChange = isAsal ? setSimAsalId : setSimTujuanId;
              return (
                <label key={locField.id} className="space-y-1">
                  <span className="flex items-center justify-between gap-1 text-xs font-medium text-foreground">
                    <span>{locField.label}</span>
                    <span className="text-[10px] font-normal text-muted-foreground">
                      {locField.sourceLabel}
                    </span>
                  </span>
                  <Select value={currentValue} onValueChange={onValueChange}>
                    <SelectTrigger id={selectId} className="h-8 text-xs bg-background border-input">
                      <SelectValue placeholder={`Pilih ${locField.label}...`} />
                    </SelectTrigger>
                    <SelectContent>
                      {activeSamsatOptions.map((s) => (
                        <SelectItem key={s.id} value={s.id} className="text-xs">
                          {s.wilayah || s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </label>
              );
            })}

          <label className="space-y-1">
            <span className="text-xs font-medium text-foreground block">Jenis Kendaraan</span>
            <Select
              value={simVehicle}
              onValueChange={(v) => onChangeSimVehicle(v as "Motor" | "Mobil")}
            >
              <SelectTrigger id="sim-vehicle" className="h-8 text-xs bg-background border-input">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Motor" className="text-xs">Motor R2</SelectItem>
                <SelectItem value="Mobil" className="text-xs">Mobil R4</SelectItem>
              </SelectContent>
            </Select>
          </label>

          {/* Dynamic 7 General Cost Fields driven by Tab B showInForm + nominalSourceMode */}
          {tabBFields
            .filter((f) => f.kind === "general" && f.showInForm)
            .map((genField) => renderGeneralFieldControl(genField))}

          {/* Dynamic Date Validity Inputs (Calendar YYYY-MM-DD + pure calendar delay status) */}
          {tabBFields
            .filter((f) => f.kind === "date" && f.showInForm)
            .map((dateField) => {
              const isPkbDate = dateField.id === "pkbBerlakuSd";
              const inputId = isPkbDate ? "sim-pkb-expiry" : "sim-stnk-expiry";
              const statusId = isPkbDate ? "sim-pkb-expiry-status" : "sim-stnk-expiry-status";
              const label = isPkbDate ? "Masa Berlaku PKB" : "Masa Berlaku STNK";
              const value = isPkbDate ? simPkbExpiryDate : simStnkExpiryDate;
              const status = isPkbDate ? pkbDateStatus : stnkDateStatus;
              return (
                <label key={dateField.id} className="space-y-1">
                  <span className="text-xs font-medium text-foreground block">{label}</span>
                  <Input
                    id={inputId}
                    type="date"
                    value={value}
                    onChange={(e) =>
                      isPkbDate ? setSimPkbDate(e.target.value) : setSimStnkDate(e.target.value)
                    }
                    className="h-8 text-xs bg-background border-input"
                  />
                  <div
                    id={statusId}
                    data-date-kind={status.kind}
                    className={cn("text-[11px] font-medium", renderDateValidityBadgeClass(status.kind))}
                  >
                    {status.message}
                  </div>
                </label>
              );
            })}

          <label className="space-y-1">
            <span className="text-xs font-medium text-foreground block">Program</span>
            <Select
              value={simProgram}
              onValueChange={(v) => onChangeSimProgram(v as ProgramSamsat)}
            >
              <SelectTrigger id="sim-program" className="h-8 text-xs bg-background border-input">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NORMAL" className="text-xs">Normal</SelectItem>
                <SelectItem value="FREE Biaya Denda" className="text-xs">FREE Biaya Denda</SelectItem>
              </SelectContent>
            </Select>
          </label>

          {hasAnyCourierChoice && (
            <label className="space-y-1">
              <span className="text-xs font-medium text-foreground block">Metode Pengantaran Dokumen</span>
              <Select
                value={effectiveSimDeliveryMode}
                onValueChange={(v) => onChangeSimDeliveryMode(v as SimDeliveryMode)}
              >
                <SelectTrigger id="sim-kurir-option" className="h-8 text-xs bg-background border-input">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {courierChoices.map((c) => (
                    <SelectItem key={c.key} value={c.key} disabled={c.disabled} className="text-xs">
                      {c.label} — {c.disabled ? "Nonaktif di Samsat (Rp 0)" : formatRp(c.amount)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          )}

          {tabBFields.find((f) => f.id === "njkb")?.showInForm !== false && (
            <label className="space-y-1">
              <span className="flex items-center justify-between gap-1 text-xs font-medium text-foreground">
                <span>NJKB Kendaraan (Rp)</span>
                <span className="text-[10px] font-normal text-muted-foreground">Manual (Isi di Order)</span>
              </span>
              <div className="relative">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                  Rp
                </span>
                <Input
                  id="sim-njkb"
                  type="text"
                  inputMode="numeric"
                  placeholder="0"
                  value={formatNominalThousands(simNjkbRaw)}
                  onChange={(e) => onChangeSimNjkbRaw(parseNominalDigits(e.target.value))}
                  className="h-8 pl-7 pr-2.5 text-xs tabular-nums text-right bg-background border-input"
                />
              </div>
            </label>
          )}

          {isBbnMutasi && (
            <div className="flex items-end">
              <label className="h-8 w-full px-3 rounded-md border border-input bg-background flex items-center justify-between gap-2 cursor-pointer text-xs">
                <span className="font-medium text-foreground">Promo Free BBN</span>
                <Switch checked={simFreeBbn} onCheckedChange={onToggleSimFreeBbn} />
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Results Summary + Breakdown Table */}
      <div className="grid grid-cols-1 @2xl:grid-cols-[1fr_1.45fr] gap-3 items-start">
        <div id="sim-summary-card" className="rounded-lg border border-border/80 bg-card overflow-hidden">
          <div className="px-3.5 py-2 bg-muted/40 border-b border-border/70 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">Rincian Biaya</span>
            <span className="text-[11px] text-muted-foreground truncate">{summaryWilayahDisplay}</span>
          </div>
          <div className="p-3.5 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Estimasi Pajak &amp; Biaya Samsat</span>
              <span id="sim-sum-pajak" className="font-medium tabular-nums text-foreground">
                {formatRp(rawTaxAndMutasiSum)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">
                Tarif Jasa {!tarifJasaShown && "(Sembunyi Tab B)"}
              </span>
              <span id="sim-sum-jasa" className="font-medium tabular-nums text-foreground">
                {formatRp(jasaAmt)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">
                Biaya Operasional ({effectiveSimDeliveryMode})
              </span>
              <span id="sim-sum-operasional" className="font-medium tabular-nums text-foreground">
                {formatRp(kurirAmt)}
              </span>
            </div>
            {lainnyaAmt > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Biaya Tambahan Wilayah</span>
                <span id="sim-sum-lainnya" className="font-medium tabular-nums text-foreground">
                  {formatRp(lainnyaAmt)}
                </span>
              </div>
            )}
            {simResult.roundingDelta > 0 && (
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Pembulatan Otomatis</span>
                <span id="sim-sum-rounding" className="font-medium tabular-nums text-foreground">
                  {formatRp(simResult.roundingDelta)}
                </span>
              </div>
            )}
            <div className="pt-2.5 mt-1 border-t border-border/70 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-foreground">TOTAL KESELURUHAN</span>
              <span id="sim-grand-total" className="text-sm font-semibold text-primary tabular-nums">
                {formatRp(simResult.grandTotal)}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-border/80 bg-card overflow-hidden">
          <div className="px-3.5 py-2 bg-muted/40 border-b border-border/70 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-foreground">Detail Komponen Estimasi</span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {simResult.items.length} komponen
            </span>
          </div>
          <div className="divide-y divide-border/60">
            {simResult.items.map((line) => (
              <div
                key={line.id}
                className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={cn("font-medium text-foreground", !line.includesInTotal && "text-muted-foreground")}>
                      {line.name}
                    </span>
                    {line.category && (
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-normal">
                        {line.category}
                      </Badge>
                    )}
                    {!line.includesInTotal && (
                      <Badge
                        variant="outline"
                        className="text-[10px] px-1.5 py-0 bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                      >
                        Di luar total
                      </Badge>
                    )}
                  </div>
                </div>
                <span className="font-medium tabular-nums text-foreground shrink-0">
                  {formatRp(line.amount)}
                </span>
              </div>
            ))}
          </div>
          {simResult.hiddenBreakdownItems.length > 0 && (
            <div
              id="sim-hidden-breakdown-note"
              className="px-3.5 py-2 bg-muted/25 border-t border-border/60 text-[11px] text-muted-foreground flex items-center justify-between gap-2"
            >
              <span>
                {simResult.hiddenBreakdownItems.length} komponen aktif disembunyikan dari rincian (showInBreakdown nonaktif)
              </span>
              {simResult.hiddenIncludedTotal > 0 && (
                <span className="font-medium tabular-nums text-foreground shrink-0">
                  Masuk total: {formatRp(simResult.hiddenIncludedTotal)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
