import React from "react";
import { Loader2, ShieldCheck, AlertTriangle } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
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
import { ProvinsiFilterSelect } from "../ProvinsiFilterSelect";
import { RegionalBulkScopeLevel } from "../../../domain/pricing/types";
import { formatNominalThousands, formatRp, parseNominalDigits } from "./workspaceHelpers";
import { cn } from "../ui/utils";

export type BulkFieldKey = "jasaR2" | "jasaR4" | "antarSaja" | "jemputSaja" | "antarJemput";

export interface BulkFieldSelectionState {
  selected: Record<BulkFieldKey, boolean>;
  values: Record<BulkFieldKey, string>;
}

export const BULK_FIELD_DEFS: ReadonlyArray<{
  key: BulkFieldKey;
  label: string;
  group: "Tarif Jasa" | "Biaya Operasional";
}> = [
  { key: "jasaR2", label: "Tarif R2", group: "Tarif Jasa" },
  { key: "jasaR4", label: "Tarif R4", group: "Tarif Jasa" },
  { key: "antarSaja", label: "Antar Saja", group: "Biaya Operasional" },
  { key: "jemputSaja", label: "Jemput Saja", group: "Biaya Operasional" },
  { key: "antarJemput", label: "Antar Jemput", group: "Biaya Operasional" },
];

export interface WorkspaceBulkApplyModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  serviceName: string;
  bulkRegionLevel: RegionalBulkScopeLevel;
  onChangeBulkRegionLevel: (lvl: RegionalBulkScopeLevel) => void;
  bulkRegionProvinsi: string;
  onChangeBulkRegionProvinsi: (prov: string) => void;
  bulkRegionKabKota: string;
  onChangeBulkRegionKabKota: (kab: string) => void;
  allKabKotaOptions: string[];
  bulkFields: BulkFieldSelectionState;
  onToggleField: (key: BulkFieldKey, checked: boolean) => void;
  onChangeFieldValue: (key: BulkFieldKey, digits: string) => void;
  applyAllPolicy: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL";
  onChangeApplyAllPolicy: (policy: "PRESERVE_EXISTING_CUSTOM" | "OVERWRITE_ALL") => void;
  applyAllMetrics: {
    scopeLabel: string;
    totalOffices: number;
    customCount: number;
    willUpdateCount: number;
    previousDisplay: Record<BulkFieldKey, string>;
  };
  isApplyingAll: boolean;
  onConfirm: () => void;
}

export const WorkspaceBulkApplyModal: React.FC<WorkspaceBulkApplyModalProps> = ({
  open,
  onOpenChange,
  serviceName,
  bulkRegionLevel,
  onChangeBulkRegionLevel,
  bulkRegionProvinsi,
  onChangeBulkRegionProvinsi,
  bulkRegionKabKota,
  onChangeBulkRegionKabKota,
  allKabKotaOptions,
  bulkFields,
  onToggleField,
  onChangeFieldValue,
  applyAllPolicy,
  onChangeApplyAllPolicy,
  applyAllMetrics,
  isApplyingAll,
  onConfirm,
}) => {
  const checkedFields = BULK_FIELD_DEFS.filter((f) => bulkFields.selected[f.key]);
  const hasScopeMissing =
    (bulkRegionLevel === "PROVINSI" && !bulkRegionProvinsi.trim()) ||
    (bulkRegionLevel === "KABKOTA" && (!bulkRegionProvinsi.trim() || !bulkRegionKabKota.trim()));

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!isApplyingAll) onOpenChange(next); }}>
      <DialogContent
        id="modal-edit-massal"
        className="sm:max-w-2xl max-h-[90vh] flex flex-col p-0 overflow-hidden border-border"
      >
        <DialogHeader className="px-4 py-3 border-b border-border/70 shrink-0">
          <DialogTitle className="text-sm font-semibold">
            Edit Massal Tarif &amp; Biaya Operasional — {serviceName}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Pilih cakupan wilayah serta komponen nominal yang ingin diubah secara massal. Komponen yang tidak dicentang tetap mempertahankan nilai masing-masing Samsat.
          </DialogDescription>
        </DialogHeader>

        <div className="p-4 space-y-4 overflow-y-auto text-xs">
          {/* A. Cakupan Penerapan */}
          <div className="space-y-2 rounded-lg border border-border/80 bg-muted/20 p-3">
            <div className="text-xs font-semibold text-foreground">A. Cakupan Penerapan</div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { value: "ALL", label: "Semua Samsat" },
                  { value: "PROVINSI", label: "Berdasarkan Provinsi" },
                  { value: "KABKOTA", label: "Berdasarkan Kabupaten/Kota" },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.value}
                  className={cn(
                    "flex items-center gap-2 px-2.5 py-2 rounded-md border cursor-pointer transition-colors",
                    bulkRegionLevel === opt.value
                      ? "border-primary bg-primary/10 text-foreground font-medium"
                      : "border-border/80 bg-background text-foreground/85 hover:bg-secondary/50"
                  )}
                >
                  <input
                    type="radio"
                    name="bulkRegionLevel"
                    checked={bulkRegionLevel === opt.value}
                    disabled={isApplyingAll}
                    onChange={() => onChangeBulkRegionLevel(opt.value)}
                    className="accent-primary"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>

            {(bulkRegionLevel === "PROVINSI" || bulkRegionLevel === "KABKOTA") && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-foreground block">
                    {bulkRegionLevel === "KABKOTA" ? "1. Pilih Provinsi" : "Pilih Provinsi"}
                  </span>
                  <ProvinsiFilterSelect
                    value={bulkRegionProvinsi || "all"}
                    onValueChange={(val) => onChangeBulkRegionProvinsi(val === "all" ? "" : val)}
                    className="w-full"
                  />
                </div>

                {bulkRegionLevel === "KABKOTA" && (
                  <label className="space-y-1">
                    <span className="text-[11px] font-medium text-foreground block">
                      2. Pilih Kabupaten / Kota
                    </span>
                    <Select
                      value={bulkRegionKabKota || undefined}
                      disabled={isApplyingAll || !bulkRegionProvinsi.trim()}
                      onValueChange={onChangeBulkRegionKabKota}
                    >
                      <SelectTrigger
                        id="bulk-kabkota-select"
                        className="h-8 text-xs bg-background border-input"
                      >
                        <SelectValue
                          placeholder={
                            bulkRegionProvinsi.trim()
                              ? "Pilih Kabupaten/Kota..."
                              : "Pilih Provinsi dahulu..."
                          }
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {allKabKotaOptions.map((kab) => (
                          <SelectItem key={kab} value={kab} className="text-xs">
                            {kab}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </label>
                )}
              </div>
            )}
          </div>

          {/* B. Field Nominal (5 Field Independen) */}
          <div className="space-y-2 rounded-lg border border-border/80 bg-card p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-semibold text-foreground">B. Field Nominal yang Diterapkan</div>
              <span className="text-[11px] text-muted-foreground">
                {checkedFields.length} dari 5 dipilih
              </span>
            </div>

            <div className="divide-y divide-border/60 rounded-md border border-border/70 overflow-hidden">
              {BULK_FIELD_DEFS.map((field) => {
                const isChecked = bulkFields.selected[field.key];
                const rawVal = bulkFields.values[field.key] ?? "0";
                return (
                  <div
                    key={field.key}
                    className={cn(
                      "px-3 py-2 grid grid-cols-1 sm:grid-cols-[1.2fr_1fr] gap-2 items-center transition-colors",
                      isChecked ? "bg-primary/5" : "bg-background"
                    )}
                  >
                    <label className="flex items-center gap-2.5 cursor-pointer select-none">
                      <input
                        id={`bulk-check-${field.key}`}
                        type="checkbox"
                        checked={isChecked}
                        disabled={isApplyingAll}
                        onChange={(e) => onToggleField(field.key, e.target.checked)}
                        className="accent-primary w-3.5 h-3.5"
                      />
                      <span className="font-medium text-foreground">{field.label}</span>
                      <span className="text-[10.5px] text-muted-foreground">({field.group})</span>
                    </label>

                    <div className="relative">
                      <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                        Rp
                      </span>
                      <Input
                        id={`bulk-input-${field.key}`}
                        type="text"
                        inputMode="numeric"
                        disabled={!isChecked || isApplyingAll}
                        aria-label={`Nominal baru ${field.label}`}
                        value={isChecked ? formatNominalThousands(rawVal) || "0" : ""}
                        placeholder="Tidak diubah"
                        onChange={(e) => onChangeFieldValue(field.key, parseNominalDigits(e.target.value))}
                        className={cn(
                          "h-8 pl-7 pr-2.5 text-xs tabular-nums text-right",
                          isChecked ? "bg-background border-input" : "bg-muted/40 text-muted-foreground"
                        )}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Policy: Preserve Custom vs Overwrite */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <label className="flex items-start gap-2 p-2.5 rounded-md border border-border/80 bg-background cursor-pointer">
                <input
                  type="radio"
                  name="applyAllPolicy"
                  checked={applyAllPolicy === "PRESERVE_EXISTING_CUSTOM"}
                  disabled={isApplyingAll}
                  onChange={() => onChangeApplyAllPolicy("PRESERVE_EXISTING_CUSTOM")}
                  className="mt-0.5 accent-primary"
                />
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 font-medium text-foreground">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Pertahankan Tarif Khusus</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {applyAllMetrics.customCount} Samsat bertarif khusus tetap dipertahankan.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2 p-2.5 rounded-md border border-border/80 bg-background cursor-pointer">
                <input
                  type="radio"
                  name="applyAllPolicy"
                  checked={applyAllPolicy === "OVERWRITE_ALL"}
                  disabled={isApplyingAll}
                  onChange={() => onChangeApplyAllPolicy("OVERWRITE_ALL")}
                  className="mt-0.5 accent-primary"
                />
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 font-medium text-foreground">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                    <span>Timpa Semua di Cakupan Ini</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Menerapkan ke seluruh {applyAllMetrics.totalOffices} Samsat (termasuk khusus).
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* C. Preview Sebelum Penerapan */}
          <div id="bulk-preview-section" className="space-y-2 rounded-lg border border-border/80 bg-muted/25 p-3">
            <div className="text-xs font-semibold text-foreground">C. Preview Sebelum Penerapan</div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="text-muted-foreground">
                Cakupan: <strong className="text-foreground">{applyAllMetrics.scopeLabel}</strong>
              </span>
              <span id="bulk-preview-affected-count" className="text-muted-foreground tabular-nums">
                Samsat terdampak: <strong className="text-foreground">{applyAllMetrics.willUpdateCount}</strong> dari{" "}
                <strong className="text-foreground">{applyAllMetrics.totalOffices}</strong> Samsat
              </span>
            </div>

            {checkedFields.length === 0 ? (
              <div className="rounded-md border border-dashed border-border p-3 text-center text-[11px] text-muted-foreground bg-background">
                Centang minimal satu field nominal di atas untuk melihat preview perubahan.
              </div>
            ) : (
              <div className="rounded-md border border-border/70 bg-background overflow-hidden">
                <table id="bulk-preview-table" className="w-full text-xs">
                  <thead className="bg-muted/40 border-b border-border/70 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    <tr>
                      <th className="px-3 py-1.5 text-left">Komponen</th>
                      <th className="px-3 py-1.5 text-right">Nilai Sebelumnya</th>
                      <th className="px-3 py-1.5 text-right">Nilai Baru</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {checkedFields.map((field) => {
                      const prevDisp = applyAllMetrics.previousDisplay[field.key] || "-";
                      const newNum = Number(bulkFields.values[field.key] || "0") || 0;
                      return (
                        <tr key={field.key} data-bulk-preview-row={field.key}>
                          <td className="px-3 py-1.5 font-medium text-foreground">{field.label}</td>
                          <td className="px-3 py-1.5 text-right text-muted-foreground tabular-nums">
                            {prevDisp}
                          </td>
                          <td className="px-3 py-1.5 text-right font-semibold text-primary tabular-nums">
                            {formatRp(newNum)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        {/* D. Konfirmasi */}
        <DialogFooter className="px-4 py-3 border-t border-border/70 shrink-0 gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            id="btn-cancel-apply-all"
            disabled={isApplyingAll}
            onClick={() => onOpenChange(false)}
          >
            Batal
          </Button>
          <Button
            type="button"
            size="sm"
            id="btn-confirm-apply-all"
            disabled={
              isApplyingAll ||
              checkedFields.length === 0 ||
              hasScopeMissing ||
              applyAllMetrics.willUpdateCount === 0
            }
            onClick={onConfirm}
            className="gap-1.5"
          >
            {isApplyingAll && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isApplyingAll ? "Menerapkan..." : "Terapkan Perubahan"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
