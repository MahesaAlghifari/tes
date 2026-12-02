import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FilterX,
  Info,
  Layers,
  Search,
  ShieldAlert,
} from "lucide-react";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { cn } from "../ui/utils";
import {
  buildVariableAuditInventory,
  Phase2gClassification,
  VariableAuditBuildParams,
  VariableAuditEntry,
  VariableAuditGroup,
  VariableVisibilityStatus,
} from "../../../domain/estimation/variableAuditInventory";

const PHASE2G_META: Record<Phase2gClassification, { label: string; badgeClass: string }> = {
  KEEP: {
    label: "KEEP (Teknis)",
    badgeClass: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30",
  },
  MIGRATE: {
    label: "MIGRATE (SSOT DB)",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  REMOVE: {
    label: "REMOVE / DIBERSIHKAN",
    badgeClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
  },
  PENDING: {
    label: "PENDING APPROVAL",
    badgeClass: "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40",
  },
};

export interface WorkspaceVariableAuditPanelProps extends VariableAuditBuildParams {
  title?: string;
  subtitle?: string;
}

const VISIBILITY_META: Record<
  VariableVisibilityStatus,
  { label: string; badgeClass: string }
> = {
  TERLIHAT_EDITABLE: {
    label: "Terlihat & Dapat Diedit",
    badgeClass:
      "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  },
  TERLIHAT_PARSIAL: {
    label: "Terlihat Parsial / Asimetris",
    badgeClass:
      "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30",
  },
  TERSEMBUNYI_UI: {
    label: "Tersembunyi di UI",
    badgeClass:
      "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/40",
  },
  HARDCODED_KODE: {
    label: "Hardcoded di Kode",
    badgeClass:
      "bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/40",
  },
  LEGACY_AKTIF: {
    label: "Legacy Aktif di Runtime",
    badgeClass:
      "bg-purple-500/15 text-purple-800 dark:text-purple-300 border-purple-500/40",
  },
  LEGACY_PENSIUN: {
    label: "Legacy Pensiun / Baca Historis",
    badgeClass:
      "bg-rose-500/10 text-rose-800 dark:text-rose-300 border-rose-500/30",
  },
};

const GROUP_LABELS: Record<"ALL" | VariableAuditGroup, string> = {
  ALL: "Semua Kelompok",
  ESTIMASI_PARAMETER: "Parameter Estimasi & Tab B",
  FORMULA_RULE: "Rumus & Variabel Formula",
  KOMPONEN_BIAYA: "Komponen Biaya & Tab C",
  INSIDENTAL: "Biaya Insidental",
  TARIF_SAMSAT: "Tarif Samsat (Mutasi D/E)",
  BIAYA_LAYANAN_TJOP: "Tarif & Operasional (TJOP)",
  ORDER_AND_PUBLIC: "Order & Kalkulator Publik",
  HARDCODED: "Konstanta & Aturan Hardcoded",
  LEGACY: "Variabel & Tabel Legacy",
};

type VisibilityFilter = "ALL" | "NEEDS_REVIEW" | VariableVisibilityStatus;

export const WorkspaceVariableAuditPanel: React.FC<
  WorkspaceVariableAuditPanelProps
> = ({
  title,
  subtitle,
  serviceName,
  templates,
  allTemplates,
  nationalPricingItems,
  serviceStandard,
  activeServiceConfig,
  effectiveMutasiPrices,
  selectedMutasiR4,
  selectedMutasiR2,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [groupFilter, setGroupFilter] = useState<"ALL" | VariableAuditGroup>("ALL");
  const [visFilter, setVisFilter] = useState<VisibilityFilter>("ALL");
  const [phase2gFilter, setPhase2gFilter] = useState<"ALL" | Phase2gClassification>("ALL");

  const entries = useMemo<VariableAuditEntry[]>(
    () =>
      buildVariableAuditInventory({
        serviceName,
        templates,
        allTemplates,
        nationalPricingItems,
        serviceStandard,
        activeServiceConfig,
        effectiveMutasiPrices,
        selectedMutasiR4,
        selectedMutasiR2,
      }),
    [
      serviceName,
      templates,
      allTemplates,
      nationalPricingItems,
      serviceStandard,
      activeServiceConfig,
      effectiveMutasiPrices,
      selectedMutasiR4,
      selectedMutasiR2,
    ]
  );

  const counts = useMemo(() => {
    const c = {
      total: entries.length,
      hidden: 0,
      hardcoded: 0,
      legacy: 0,
      partial: 0,
      editable: 0,
    };
    for (const e of entries) {
      if (e.visibilityStatus === "TERSEMBUNYI_UI") c.hidden += 1;
      else if (e.visibilityStatus === "HARDCODED_KODE") c.hardcoded += 1;
      else if (
        e.visibilityStatus === "LEGACY_AKTIF" ||
        e.visibilityStatus === "LEGACY_PENSIUN"
      )
        c.legacy += 1;
      else if (e.visibilityStatus === "TERLIHAT_PARSIAL") c.partial += 1;
      else c.editable += 1;
    }
    return c;
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return entries.filter((item) => {
      if (groupFilter !== "ALL" && item.auditGroup !== groupFilter) return false;
      if (phase2gFilter !== "ALL" && item.phase2gDecision !== phase2gFilter) return false;
      if (visFilter === "NEEDS_REVIEW") {
        if (item.visibilityStatus === "TERLIHAT_EDITABLE") return false;
      } else if (visFilter !== "ALL" && item.visibilityStatus !== visFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          item.label,
          item.code,
          item.category,
          item.services,
          item.vehicles,
          item.valueSource,
          item.currentValue,
          item.usageCondition,
          item.activeStatus,
          item.uiLocation,
          item.notes,
          item.consumers.join(" "),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [entries, groupFilter, visFilter, phase2gFilter, searchQuery]);

  const hasFilters =
    searchQuery.trim() !== "" ||
    groupFilter !== "ALL" ||
    visFilter !== "ALL" ||
    phase2gFilter !== "ALL";

  return (
    <div id="variable-audit-panel" className="space-y-4">
      <div className="rounded-lg border border-border/80 bg-card p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Eye className="w-4 h-4 text-primary shrink-0" />
              <span>
                {title ||
                  `Audit Transparansi Variabel Kode${serviceName ? ` — ${serviceName}` : ""}`}
              </span>
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {subtitle ||
                "Seluruh variabel kalkulasi, formula, biaya layanan, insidental, tarif Samsat, aturan hardcoded, dan kontrak legacy ditampilkan read-only untuk audit sebelum keputusan pembersihan."}
            </p>
          </div>
          <Badge variant="outline" className="self-start sm:self-center text-[11px] shrink-0">
            Read-Only Audit View
          </Badge>
        </div>

        <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Tidak ada penghapusan variabel, perubahan nominal, ataupun penggabungan komponen otomatis pada tampilan ini. Gunakan daftar ini untuk memeriksa variabel yang tersembunyi di UI, hardcoded di kode, atau masih berstatus legacy.
          </span>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 pt-1">
          <button
            type="button"
            onClick={() => setVisFilter("ALL")}
            className={cn(
              "text-left rounded-md border px-2.5 py-2 transition-colors cursor-pointer",
              visFilter === "ALL"
                ? "border-primary bg-primary/5"
                : "border-border/70 bg-background hover:bg-muted/40"
            )}
          >
            <div className="text-[11px] text-muted-foreground">Total Terinventarisasi</div>
            <div className="text-base font-semibold tabular-nums">{counts.total}</div>
          </button>
          <button
            type="button"
            onClick={() => setVisFilter("TERSEMBUNYI_UI")}
            className={cn(
              "text-left rounded-md border px-2.5 py-2 transition-colors cursor-pointer",
              visFilter === "TERSEMBUNYI_UI"
                ? "border-amber-500 bg-amber-500/10"
                : "border-border/70 bg-background hover:bg-muted/40"
            )}
          >
            <div className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1">
              <EyeOff className="w-3 h-3" />
              <span>Tersembunyi di UI</span>
            </div>
            <div className="text-base font-semibold tabular-nums">{counts.hidden}</div>
          </button>
          <button
            type="button"
            onClick={() => setVisFilter("HARDCODED_KODE")}
            className={cn(
              "text-left rounded-md border px-2.5 py-2 transition-colors cursor-pointer",
              visFilter === "HARDCODED_KODE"
                ? "border-orange-500 bg-orange-500/10"
                : "border-border/70 bg-background hover:bg-muted/40"
            )}
          >
            <div className="text-[11px] text-orange-700 dark:text-orange-300 flex items-center gap-1">
              <AlertTriangle className="w-3 h-3" />
              <span>Hardcoded Kode</span>
            </div>
            <div className="text-base font-semibold tabular-nums">{counts.hardcoded}</div>
          </button>
          <button
            type="button"
            onClick={() => setVisFilter("TERLIHAT_PARSIAL")}
            className={cn(
              "text-left rounded-md border px-2.5 py-2 transition-colors cursor-pointer",
              visFilter === "TERLIHAT_PARSIAL"
                ? "border-sky-500 bg-sky-500/10"
                : "border-border/70 bg-background hover:bg-muted/40"
            )}
          >
            <div className="text-[11px] text-sky-700 dark:text-sky-300 flex items-center gap-1">
              <Layers className="w-3 h-3" />
              <span>Parsial / Asimetris</span>
            </div>
            <div className="text-base font-semibold tabular-nums">{counts.partial}</div>
          </button>
          <button
            type="button"
            onClick={() => setVisFilter("NEEDS_REVIEW")}
            className={cn(
              "text-left rounded-md border px-2.5 py-2 transition-colors cursor-pointer",
              visFilter === "NEEDS_REVIEW"
                ? "border-rose-500 bg-rose-500/10"
                : "border-border/70 bg-background hover:bg-muted/40"
            )}
          >
            <div className="text-[11px] text-rose-700 dark:text-rose-300 flex items-center gap-1">
              <Info className="w-3 h-3" />
              <span>Legacy + Perlu Review</span>
            </div>
            <div className="text-base font-semibold tabular-nums">
              {counts.legacy} legacy / {counts.total - counts.editable} review
            </div>
          </button>
        </div>

        {/* Filter Bar */}
        <div className="flex flex-col md:flex-row gap-2 pt-1">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              id="audit-variable-search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama, kode, kategori, nominal, kondisi, atau file consumer..."
              className="h-8 pl-8 text-xs bg-background"
            />
          </div>

          <Select
            value={groupFilter}
            onValueChange={(v) => setGroupFilter(v as "ALL" | VariableAuditGroup)}
          >
            <SelectTrigger id="audit-group-filter" className="h-8 w-full md:w-[220px] text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(GROUP_LABELS) as Array<"ALL" | VariableAuditGroup>).map((k) => (
                <SelectItem key={k} value={k} className="text-xs">
                  {GROUP_LABELS[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={visFilter}
            onValueChange={(v) => setVisFilter(v as VisibilityFilter)}
          >
            <SelectTrigger id="audit-visibility-filter" className="h-8 w-full md:w-[220px] text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">Semua Status UI</SelectItem>
              <SelectItem value="NEEDS_REVIEW" className="text-xs">Hanya Non-Editable / Perlu Review</SelectItem>
              <SelectItem value="TERSEMBUNYI_UI" className="text-xs">Tersembunyi di UI</SelectItem>
              <SelectItem value="HARDCODED_KODE" className="text-xs">Hardcoded di Kode</SelectItem>
              <SelectItem value="TERLIHAT_PARSIAL" className="text-xs">Terlihat Parsial / Asimetris</SelectItem>
              <SelectItem value="LEGACY_AKTIF" className="text-xs">Legacy Aktif</SelectItem>
              <SelectItem value="LEGACY_PENSIUN" className="text-xs">Legacy Pensiun / Baca Historis</SelectItem>
              <SelectItem value="TERLIHAT_EDITABLE" className="text-xs">Terlihat & Dapat Diedit</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={phase2gFilter}
            onValueChange={(v) => setPhase2gFilter(v as "ALL" | Phase2gClassification)}
          >
            <SelectTrigger id="audit-phase2g-filter" className="h-8 w-full md:w-[190px] text-xs bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL" className="text-xs">Semua Kategori Phase 2G</SelectItem>
              <SelectItem value="MIGRATE" className="text-xs">MIGRATE (SSOT DB)</SelectItem>
              <SelectItem value="PENDING" className="text-xs">PENDING APPROVAL</SelectItem>
              <SelectItem value="REMOVE" className="text-xs">REMOVE / Dibersihkan</SelectItem>
              <SelectItem value="KEEP" className="text-xs">KEEP (Konstanta Teknis)</SelectItem>
            </SelectContent>
          </Select>

          {hasFilters && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSearchQuery("");
                setGroupFilter("ALL");
                setVisFilter("ALL");
                setPhase2gFilter("ALL");
              }}
              className="h-8 text-xs gap-1.5 shrink-0"
            >
              <FilterX className="w-3.5 h-3.5" />
              <span>Reset</span>
            </Button>
          )}
        </div>

        <div className="text-[11px] text-muted-foreground tabular-nums">
          Menampilkan <strong className="text-foreground">{filteredEntries.length}</strong> dari{" "}
          <strong className="text-foreground">{entries.length}</strong> variabel/komponen.
        </div>
      </div>

      {/* Audit Entries List */}
      <div className="space-y-2.5">
        {filteredEntries.length === 0 ? (
          <Card className="p-8 text-center text-xs text-muted-foreground border-border/80">
            Tidak ada variabel yang sesuai dengan filter pencarian.
          </Card>
        ) : (
          filteredEntries.map((item) => {
            const vis = VISIBILITY_META[item.visibilityStatus];
            return (
              <Card
                key={item.id}
                data-audit-var-id={item.id}
                className="p-3.5 border-border/80 bg-card space-y-2 shadow-2xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="text-xs font-semibold text-foreground">
                        {item.label}
                      </h3>
                      <Badge variant="outline" className={cn("text-[10px] py-0 px-1.5", vis.badgeClass)}>
                        {vis.label}
                      </Badge>
                      {item.phase2gDecision && (
                        <Badge
                          variant="outline"
                          className={cn("text-[10px] py-0 px-1.5", PHASE2G_META[item.phase2gDecision].badgeClass)}
                        >
                          {PHASE2G_META[item.phase2gDecision].label}
                        </Badge>
                      )}
                      <Badge variant="secondary" className="text-[10px] py-0 px-1.5">
                        {item.category}
                      </Badge>
                    </div>
                    <div className="text-[11px] font-mono text-muted-foreground break-all">
                      {item.code}
                    </div>
                  </div>
                  <Badge variant="outline" className="text-[10px] shrink-0 self-start">
                    {item.activeStatus}
                  </Badge>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-1.5 text-[11px] pt-1 border-t border-border/50">
                  <div>
                    <span className="font-medium text-muted-foreground">Layanan: </span>
                    <span className="text-foreground">{item.services}</span>
                  </div>
                  <div>
                    <span className="font-medium text-muted-foreground">Kendaraan: </span>
                    <span className="text-foreground">{item.vehicles}</span>
                  </div>
                  <div>
                    <span className="font-medium text-muted-foreground">Sumber Nilai: </span>
                    <span className="text-foreground">{item.valueSource}</span>
                  </div>
                  <div className="md:col-span-2 xl:col-span-3">
                    <span className="font-medium text-muted-foreground">Nilai / Parameter Saat Ini: </span>
                    <span className="font-mono text-foreground">{item.currentValue}</span>
                  </div>
                  <div className="md:col-span-2 xl:col-span-3">
                    <span className="font-medium text-muted-foreground">Kondisi Penggunaan: </span>
                    <span className="text-foreground">{item.usageCondition}</span>
                  </div>
                  <div className="md:col-span-2 xl:col-span-3">
                    <span className="font-medium text-muted-foreground">Lokasi UI: </span>
                    <span className="text-foreground">{item.uiLocation}</span>
                  </div>
                  <div className="md:col-span-2 xl:col-span-3">
                    <span className="font-medium text-muted-foreground">Consumer / Keterangan Khusus: </span>
                    <span className="text-foreground">{item.notes}</span>{" "}
                    <span className="text-muted-foreground font-mono">
                      [{item.consumers.join(", ")}]
                    </span>
                  </div>
                </div>
              </Card>
            );
          })
        )}
      </div>
    </div>
  );
};
