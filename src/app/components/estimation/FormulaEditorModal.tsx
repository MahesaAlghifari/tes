import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, Plus, RotateCcw, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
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
import { cn } from "../ui/utils";
import {
  ComponentFormulaSpec,
  EstimationComponentRule,
  EstimationGeneralVariableKey,
  EstimationServiceType,
  EstimationTemplateConfig,
  FormulaOperator,
  FormulaSectionId,
  FormulaStep,
  RegionalTaxRuleConfig,
} from "../../../domain/estimation/types";
import {
  computeStnkValidityMetrics,
  createPercentageFormulaSpec,
  evaluateFormulaSpec,
  FORMULA_OPERATORS,
  formatFormulaReadable,
  FormulaContextFilter,
  FormulaEvalRuntimeContext,
  getAvailableFormulaSections,
  getDefaultFormulaSpecForComponent,
  getVariablesForFormulaSection,
  validateComponentFormulaSpec,
} from "../../../domain/estimation/formulaBuilder";
import { checkIsJabar } from "../../../domain/estimation/estimationEngine";
import { resolveComponentDisplayName } from "./workspaceHelpers";

export interface FormulaEditorModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  targetVehicle?: "Motor" | "Mobil";
  component: EstimationComponentRule | null;
  serviceType: EstimationServiceType | string;
  templates: Record<"Mobil" | "Motor", EstimationTemplateConfig>;
  simInput: {
    pkbDasar: number;
    tahunTunggakan: number;
    bulanTunggakan: number;
    bulanKalender: number;
    njkb: number;
    wilayahAsal?: string;
    wilayahTujuan?: string;
    tanggalEstimasi?: string;
    tanggalBerlakuStnk?: string;
    isFreePenalty: boolean;
    isFreeBbn: boolean;
    approvedRegionalRule?: RegionalTaxRuleConfig | null;
    approvedRegionalRuleByVehicle?: Partial<Record<"Mobil" | "Motor", RegionalTaxRuleConfig | null>>;
    biayaJasaR2: number;
    biayaJasaR4: number;
    biayaAntarJemput: number;
  };
  onSaveFormula: (
    componentId: string,
    formula: ComponentFormulaSpec,
    includesInTotal: boolean,
    showInBreakdown?: boolean
  ) => void;
}

function buildFixedInputText(val: number | null | undefined): string {
  if (val === null || val === undefined) return "";
  return String(val);
}

function parseStrictFixedNumber(raw: string): number | null {
  const trimmed = raw.trim().replace(",", ".");
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return Number.NaN;
  return parsed;
}

export const FormulaEditorModal: React.FC<FormulaEditorModalProps> = ({
  open,
  onOpenChange,
  targetVehicle = "Mobil",
  component,
  serviceType,
  templates,
  simInput,
  onSaveFormula,
}) => {
  const activeTemplate = templates[targetVehicle] || templates.Mobil || templates.Motor;

  const [draftFormula, setDraftFormula] = useState<ComponentFormulaSpec>(() =>
    component
      ? getDefaultFormulaSpecForComponent(component, serviceType, targetVehicle, activeTemplate)
      : { primary: { section: "", variableKey: "" }, steps: [] }
  );
  const [primaryFixedText, setPrimaryFixedText] = useState<string>("");
  const [stepFixedTexts, setStepFixedTexts] = useState<string[]>([]);
  const [includesInTotal, setIncludesInTotal] = useState<boolean>(component?.includesInTotal ?? true);
  const [showInBreakdown, setShowInBreakdown] = useState<boolean>(component?.showInBreakdown !== false);

  useEffect(() => {
    if (!open || !component) return;
    const initial = getDefaultFormulaSpecForComponent(
      component,
      serviceType,
      targetVehicle,
      templates[targetVehicle]
    );
    setDraftFormula(initial);
    setPrimaryFixedText(
      initial.primary.section === "FIXED" ? buildFixedInputText(initial.primary.fixedValue) : ""
    );
    setStepFixedTexts(
      (initial.steps || []).map((st) => (st.section === "FIXED" ? buildFixedInputText(st.fixedValue) : ""))
    );
    setIncludesInTotal(component.includesInTotal);
    setShowInBreakdown(component.showInBreakdown !== false);
  }, [open, component, serviceType, targetVehicle, templates]);

  const contextFilter: FormulaContextFilter = useMemo(
    () => ({
      serviceType,
      vehicleType: targetVehicle,
      componentId: component?.id,
      componentCategory: component?.category,
      allComponents: activeTemplate?.components || [],
      template: activeTemplate,
    }),
    [serviceType, targetVehicle, component?.id, component?.category, activeTemplate]
  );

  const availableSections = useMemo(
    () => getAvailableFormulaSections(contextFilter),
    [contextFilter]
  );

  const primaryVariables = useMemo(
    () => getVariablesForFormulaSection(draftFormula.primary.section, contextFilter),
    [draftFormula.primary.section, contextFilter]
  );

  const buildRuntimeCtx = (veh: "Motor" | "Mobil"): FormulaEvalRuntimeContext => {
    const tpl = templates[veh];
    const stnkMetrics = computeStnkValidityMetrics(simInput.tanggalBerlakuStnk, simInput.tanggalEstimasi);
    const isJabar = checkIsJabar({
      wilayahAsal: simInput.wilayahAsal,
      wilayahTujuan: simInput.wilayahTujuan,
    });
    const generalResolvedValues: Partial<Record<EstimationGeneralVariableKey, number>> = {
      pkb: Math.max(0, Math.round(simInput.pkbDasar || 0)),
    };
    if (Array.isArray(tpl.generalCostComponents)) {
      for (const g of tpl.generalCostComponents) {
        if (!g || !g.variableKey) continue;
        if (!g.isActive) {
          generalResolvedValues[g.variableKey] = 0;
        } else if (g.nominalSourceMode === "fixed") {
          generalResolvedValues[g.variableKey] = Math.max(0, Math.round(Number(g.defaultValue) || 0));
        } else if (g.nominalSourceMode === "percentage_pkb" || g.nominalSourceMode === "percentage_njkb") {
          const pctRes = evaluateFormulaSpec(
            createPercentageFormulaSpec(
              g.nominalSourceMode === "percentage_njkb" ? "njkb" : "pkb",
              Number(g.ratePercentage ?? 0) || 0
            ),
            {
              pkbDasar: simInput.pkbDasar,
              tahunTunggakan: simInput.tahunTunggakan,
              bulanTunggakan: simInput.bulanTunggakan,
              bulanKalender: simInput.bulanKalender,
              tahunMasaBerlakuStnk: stnkMetrics.years,
              hariMasaBerlakuStnk: stnkMetrics.days,
              njkb: simInput.njkb,
              isJabar,
              isFreePenalty: simInput.isFreePenalty,
              isFreeBbn: simInput.isFreeBbn,
              template: tpl,
              allComponents: tpl.components,
            }
          );
          generalResolvedValues[g.variableKey] = pctRes.valid ? pctRes.value : 0;
        } else if (g.variableKey === "pkb") {
          generalResolvedValues[g.variableKey] = Math.max(0, Math.round(simInput.pkbDasar || 0));
        } else {
          generalResolvedValues[g.variableKey] = Math.max(0, Math.round(Number(g.defaultValue) || 0));
        }
      }
    }
    return {
      pkbDasar: simInput.pkbDasar,
      tahunTunggakan: simInput.tahunTunggakan,
      bulanTunggakan: simInput.bulanTunggakan,
      bulanKalender: simInput.bulanKalender,
      tahunMasaBerlakuStnk: stnkMetrics.years,
      hariMasaBerlakuStnk: stnkMetrics.days,
      njkb: simInput.njkb,
      isJabar,
      isFreePenalty: simInput.isFreePenalty,
      isFreeBbn: simInput.isFreeBbn,
      isFreeBbnExplicit: true,
      approvedRegionalRule:
        simInput.approvedRegionalRuleByVehicle?.[veh] ?? simInput.approvedRegionalRule ?? null,
      template: tpl,
      allComponents: tpl.components,
      generalResolvedValues,
      biayaJasaEffective: veh === "Motor" ? simInput.biayaJasaR2 : simInput.biayaJasaR4,
      biayaOperasionalEffective: simInput.biayaAntarJemput,
    };
  };

  const validation = useMemo(() => {
    const runtimeTarget = buildRuntimeCtx(targetVehicle);
    return validateComponentFormulaSpec(draftFormula, contextFilter, runtimeTarget);
  }, [draftFormula, contextFilter, targetVehicle, templates, simInput]);

  const evalR2 = useMemo(() => {
    if (!validation.valid) return null;
    return evaluateFormulaSpec(
      draftFormula,
      buildRuntimeCtx("Motor"),
      component ? new Set([component.id]) : new Set()
    );
  }, [validation.valid, draftFormula, templates, simInput, component]);

  const evalR4 = useMemo(() => {
    if (!validation.valid) return null;
    return evaluateFormulaSpec(
      draftFormula,
      buildRuntimeCtx("Mobil"),
      component ? new Set([component.id]) : new Set()
    );
  }, [validation.valid, draftFormula, templates, simInput, component]);

  const runtimeError = useMemo(() => {
    const hasR2 = Boolean(component && templates.Motor?.components?.some((c) => c.id === component.id));
    const hasR4 = Boolean(component && templates.Mobil?.components?.some((c) => c.id === component.id));
    if ((targetVehicle === "Motor" || hasR2) && evalR2 && !evalR2.valid) {
      return `Motor R2: ${evalR2.error}`;
    }
    if ((targetVehicle === "Mobil" || hasR4) && evalR4 && !evalR4.valid) {
      return `Mobil R4: ${evalR4.error}`;
    }
    return undefined;
  }, [targetVehicle, evalR2, evalR4, component, templates]);

  const readablePreview = useMemo(
    () => formatFormulaReadable(draftFormula, contextFilter),
    [draftFormula, contextFilter]
  );

  const canSave = validation.valid && !runtimeError && Boolean(component);

  const handleChangePrimarySection = (nextSection: FormulaSectionId) => {
    setDraftFormula((prev) => ({
      ...prev,
      primary: {
        section: nextSection,
        variableKey: "",
        fixedValue: nextSection === "FIXED" ? null : undefined,
      },
    }));
    setPrimaryFixedText("");
  };

  const handleChangePrimaryVariable = (nextVar: string) => {
    setDraftFormula((prev) => ({
      ...prev,
      primary: {
        ...prev.primary,
        variableKey: nextVar,
      },
    }));
  };

  const handleChangePrimaryFixed = (raw: string) => {
    setPrimaryFixedText(raw);
    const parsed = parseStrictFixedNumber(raw);
    setDraftFormula((prev) => ({
      ...prev,
      primary: {
        section: "FIXED",
        variableKey: "",
        fixedValue: parsed,
      },
    }));
  };

  const handleAddStep = () => {
    setDraftFormula((prev) => ({
      ...prev,
      steps: [...(prev.steps || []), { op: "*", section: "", variableKey: "" }],
    }));
    setStepFixedTexts((prev) => [...prev, ""]);
  };

  const handleRemoveStep = (idx: number) => {
    setDraftFormula((prev) => ({
      ...prev,
      steps: prev.steps.filter((_, i) => i !== idx),
    }));
    setStepFixedTexts((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleChangeStepOp = (idx: number, nextOp: FormulaOperator) => {
    setDraftFormula((prev) => ({
      ...prev,
      steps: prev.steps.map((st, i) => (i === idx ? { ...st, op: nextOp } : st)),
    }));
  };

  const handleChangeStepSection = (idx: number, nextSec: FormulaSectionId) => {
    setDraftFormula((prev) => ({
      ...prev,
      steps: prev.steps.map((st, i) =>
        i === idx
          ? {
              op: st.op,
              section: nextSec,
              variableKey: "",
              fixedValue: nextSec === "FIXED" ? null : undefined,
            }
          : st
      ),
    }));
    setStepFixedTexts((prev) => prev.map((v, i) => (i === idx ? "" : v)));
  };

  const handleChangeStepVariable = (idx: number, nextVar: string) => {
    setDraftFormula((prev) => ({
      ...prev,
      steps: prev.steps.map((st, i) => (i === idx ? { ...st, variableKey: nextVar } : st)),
    }));
  };

  const handleChangeStepFixed = (idx: number, raw: string) => {
    setStepFixedTexts((prev) => prev.map((v, i) => (i === idx ? raw : v)));
    const parsed = parseStrictFixedNumber(raw);
    setDraftFormula((prev) => ({
      ...prev,
      steps: prev.steps.map((st, i) =>
        i === idx
          ? {
              ...st,
              section: "FIXED",
              variableKey: "",
              fixedValue: parsed,
            }
          : st
      ),
    }));
  };

  const handleResetDefault = () => {
    if (!component) return;
    const withoutCustom: EstimationComponentRule = { ...component, customFormula: undefined };
    const defSpec = getDefaultFormulaSpecForComponent(
      withoutCustom,
      serviceType,
      targetVehicle,
      activeTemplate
    );
    setDraftFormula(defSpec);
    setPrimaryFixedText(
      defSpec.primary.section === "FIXED" ? buildFixedInputText(defSpec.primary.fixedValue) : ""
    );
    setStepFixedTexts(
      (defSpec.steps || []).map((st) => (st.section === "FIXED" ? buildFixedInputText(st.fixedValue) : ""))
    );
  };

  const handleSubmit = () => {
    if (!component || !canSave) return;
    onSaveFormula(component.id, draftFormula, includesInTotal, showInBreakdown);
    onOpenChange(false);
  };

  const componentDisplayName = component ? resolveComponentDisplayName(component) : "Komponen";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        id="formula-editor-modal"
        className="w-[95vw] sm:max-w-2xl max-h-[88vh] flex flex-col p-0 gap-0 bg-card border-border text-foreground overflow-hidden"
      >
        <DialogHeader className="px-4 py-3 border-b border-border shrink-0">
          <div className="flex items-center justify-between gap-3 pr-6">
            <DialogTitle className="text-sm font-semibold text-foreground">
              Edit Formula — {componentDisplayName}
            </DialogTitle>
            {component?.ruleId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleResetDefault}
                className="h-7 px-2 text-[11px] text-muted-foreground hover:text-foreground gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Default
              </Button>
            )}
          </div>
        </DialogHeader>

        <div className="p-4 space-y-3.5 overflow-y-auto text-xs flex-1">
          {/* Sumber Nilai Utama */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-foreground">Sumber Nilai Utama</label>
            <div className="grid grid-cols-1 sm:grid-cols-[225px_minmax(0,1fr)] gap-2 items-start">
              <Select
                value={draftFormula.primary.section || undefined}
                onValueChange={(v) => handleChangePrimarySection(v as FormulaSectionId)}
              >
                <SelectTrigger id="formula-primary-section" className="h-8 text-xs bg-background border-input">
                  <SelectValue placeholder="Pilih Section" />
                </SelectTrigger>
                <SelectContent>
                  {availableSections.map((sec) => (
                    <SelectItem key={sec.id} value={sec.id} className="text-xs">
                      {sec.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {draftFormula.primary.section === "FIXED" ? (
                <Input
                  id="formula-primary-fixed"
                  type="number"
                  step="any"
                  min="0"
                  placeholder="Masukkan angka (>= 0)"
                  value={primaryFixedText}
                  onChange={(e) => handleChangePrimaryFixed(e.target.value)}
                  className={cn(
                    "h-8 text-xs text-right tabular-nums bg-background border-input",
                    validation.primaryError && "border-destructive"
                  )}
                />
              ) : (
                <Select
                  disabled={!draftFormula.primary.section}
                  value={draftFormula.primary.variableKey || undefined}
                  onValueChange={handleChangePrimaryVariable}
                >
                  <SelectTrigger
                    id="formula-primary-var"
                    className={cn(
                      "h-8 text-xs bg-background border-input",
                      validation.primaryError && "border-destructive"
                    )}
                  >
                    <SelectValue
                      placeholder={
                        draftFormula.primary.section
                          ? "Pilih Variabel"
                          : "Pilih Section terlebih dahulu"
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {primaryVariables.map((v) => (
                      <SelectItem key={v.key} value={v.key} className="text-xs">
                        {v.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            {validation.primaryError && (
              <p className="text-[11px] text-destructive flex items-center gap-1">
                <AlertCircle className="w-3 h-3 shrink-0" />
                {validation.primaryError}
              </p>
            )}
          </div>

          {/* Operasi Perhitungan */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-foreground">Operasi Perhitungan</label>
            <div id="formula-steps-list" className="space-y-2">
              {draftFormula.steps.length === 0 ? (
                <div className="px-3 py-2 rounded-md border border-dashed border-border text-[11px] text-muted-foreground">
                  Belum ada operasi tambahan.
                </div>
              ) : (
                draftFormula.steps.map((st: FormulaStep, idx: number) => {
                  const stepVars = getVariablesForFormulaSection(st.section, contextFilter);
                  const stepErr = validation.stepErrors[idx];
                  return (
                    <div key={idx} data-formula-step={idx} className="space-y-1">
                      <div className="grid grid-cols-1 sm:grid-cols-[112px_185px_minmax(0,1fr)_auto] gap-2 items-center">
                        <Select
                          value={st.op}
                          onValueChange={(v) => handleChangeStepOp(idx, v as FormulaOperator)}
                        >
                          <SelectTrigger
                            id={`formula-step-op-${idx}`}
                            className="h-8 text-xs bg-background border-input"
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {FORMULA_OPERATORS.map((o) => (
                              <SelectItem key={o.op} value={o.op} className="text-xs">
                                {o.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <Select
                          value={st.section || undefined}
                          onValueChange={(v) => handleChangeStepSection(idx, v as FormulaSectionId)}
                        >
                          <SelectTrigger
                            id={`formula-step-section-${idx}`}
                            className="h-8 text-xs bg-background border-input"
                          >
                            <SelectValue placeholder="Pilih Section" />
                          </SelectTrigger>
                          <SelectContent>
                            {availableSections.map((sec) => (
                              <SelectItem key={sec.id} value={sec.id} className="text-xs">
                                {sec.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        {st.section === "FIXED" ? (
                          <Input
                            id={`formula-step-fixed-${idx}`}
                            type="number"
                            step="any"
                            min="0"
                            placeholder="Nilai..."
                            value={stepFixedTexts[idx] ?? ""}
                            onChange={(e) => handleChangeStepFixed(idx, e.target.value)}
                            className={cn(
                              "h-8 text-xs text-right tabular-nums bg-background border-input",
                              stepErr && "border-destructive"
                            )}
                          />
                        ) : (
                          <Select
                            disabled={!st.section}
                            value={st.variableKey || undefined}
                            onValueChange={(v) => handleChangeStepVariable(idx, v)}
                          >
                            <SelectTrigger
                              id={`formula-step-var-${idx}`}
                              className={cn(
                                "h-8 text-xs bg-background border-input",
                                stepErr && "border-destructive"
                              )}
                            >
                              <SelectValue
                                placeholder={st.section ? "Pilih Variabel" : "Pilih Section"}
                              />
                            </SelectTrigger>
                            <SelectContent>
                              {stepVars.map((v) => (
                                <SelectItem key={v.key} value={v.key} className="text-xs">
                                  {v.label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}

                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          aria-label={`Hapus operasi #${idx + 1}`}
                          data-formula-remove-step={idx}
                          onClick={() => handleRemoveStep(idx)}
                          className="h-8 w-8 shrink-0 border-input text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                      {stepErr && (
                        <p className="text-[11px] text-destructive flex items-center gap-1">
                          <AlertCircle className="w-3 h-3 shrink-0" />
                          {stepErr}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5 flex-wrap">
              <Button
                type="button"
                id="btn-add-formula-step"
                variant="outline"
                size="sm"
                onClick={handleAddStep}
                className="h-8 px-2.5 text-xs border-input gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Operasi
              </Button>

              <div className="flex items-center gap-4 flex-wrap">
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <Switch
                    id="formula-includes-in-total"
                    checked={includesInTotal}
                    onCheckedChange={setIncludesInTotal}
                  />
                  <span className="text-foreground font-medium">Masuk Total Estimasi</span>
                </label>

                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <Switch
                    id="formula-show-in-breakdown"
                    checked={showInBreakdown}
                    onCheckedChange={setShowInBreakdown}
                  />
                  <span className="text-foreground font-medium">Tampil di Rincian</span>
                </label>
              </div>
            </div>
          </div>

          {/* Live Formula Preview (tanpa judul dekoratif berlebihan) */}
          <div
            id="formula-preview-box"
            className="rounded-lg border border-border bg-secondary/45 px-3 py-2.5 space-y-1.5"
          >
            <div id="formula-readable-preview" className="text-xs font-semibold text-foreground">
              {readablePreview}
            </div>
            {!canSave ? (
              <div id="formula-validation-error" className="text-[11px] text-destructive flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{runtimeError || validation.errors[0]}</span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-4 text-[11px] tabular-nums text-muted-foreground">
                <span>
                  Motor (R2):{" "}
                  <strong id="formula-preview-r2" className="text-primary font-semibold">
                    Rp {(evalR2?.value ?? 0).toLocaleString("id-ID")}
                  </strong>
                </span>
                <span>
                  Mobil (R4):{" "}
                  <strong id="formula-preview-r4" className="text-primary font-semibold">
                    Rp {(evalR4?.value ?? 0).toLocaleString("id-ID")}
                  </strong>
                </span>
                {draftFormula.roundToRp1000 && (
                  <span className="text-muted-foreground">Pembulatan kelipatan Rp 1.000</span>
                )}
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="px-4 py-3 border-t border-border shrink-0 flex items-center justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Batal
          </Button>
          <Button
            type="button"
            id="btn-save-formula-editor"
            size="sm"
            disabled={!canSave}
            onClick={handleSubmit}
          >
            Simpan Formula
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
