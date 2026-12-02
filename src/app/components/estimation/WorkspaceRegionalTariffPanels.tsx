import React, { useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Layers,
  Pencil,
  RotateCcw,
  Search,
} from "lucide-react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { ProvinsiFilterSelect } from "../ProvinsiFilterSelect";
import { Switch } from "../ui/switch";
import { formatNominalThousands, formatRp, parseNominalDigits } from "./workspaceHelpers";
import { CategoryModeBar } from "./CategoryModeBar";

export interface SingleSamsatEditValues {
  biayaJasaR2: string;
  biayaJasaR4: string;
  biayaAntarSaja: string;
  biayaJemputSaja: string;
  biayaAntarJemput: string;
  jasaR2Enabled?: boolean;
  jasaR4Enabled?: boolean;
  antarJemputEnabled?: boolean;
}

export interface WorkspaceRegionalTariffPanelsProps {
  serviceName: string;
  isEditing: boolean;
  isDirty: boolean;
  isSavingCategory: boolean;
  isSavingRow: boolean;
  onStartEdit: () => void;
  onResetCategory: () => void;
  onCancelEdit: () => void;
  onSaveCategory: () => void;
  stdDraft: {
    biayaJasaR2: string;
    biayaJasaR4: string;
    biayaAntarSaja: string;
    biayaJemputSaja: string;
    biayaAntarJemput: string;
  };
  onChangeStdDraft: (patch: Partial<WorkspaceRegionalTariffPanelsProps["stdDraft"]>) => void;
  searchTerm: string;
  onSearchChange: (val: string) => void;
  statusFilter: "all" | "standar" | "khusus";
  onStatusFilterChange: (val: "all" | "standar" | "khusus") => void;
  selectedProvinsi: string;
  onProvinsiChange: (val: string) => void;
  selectedKabKota: string;
  onKabKotaChange: (val: string) => void;
  kabKotaOptions: string[];
  rows: any[];
  paginatedRows: any[];
  totalCount: number;
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  wilayahToProvinsiMap: Map<string, string>;
  wilayahToKabKotaMap: Map<string, { kode: string; nama: string }>;
  isRowTarifJasaCustom: (row: any) => boolean;
  isRowOperationalCustom: (row: any) => boolean;
  onSaveSingleSamsat: (row: any, values: SingleSamsatEditValues) => Promise<boolean>;
  onOpenBulkEdit: () => void;
}

export const WorkspaceRegionalTariffPanels: React.FC<WorkspaceRegionalTariffPanelsProps> = ({
  serviceName,
  isEditing,
  isDirty,
  isSavingCategory,
  isSavingRow,
  onStartEdit,
  onResetCategory,
  onCancelEdit,
  onSaveCategory,
  stdDraft,
  onChangeStdDraft,
  searchTerm,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  selectedProvinsi,
  onProvinsiChange,
  selectedKabKota,
  onKabKotaChange,
  kabKotaOptions,
  rows,
  paginatedRows,
  totalCount,
  currentPage,
  totalPages,
  onPageChange,
  wilayahToProvinsiMap,
  wilayahToKabKotaMap,
  isRowTarifJasaCustom,
  isRowOperationalCustom,
  onSaveSingleSamsat,
  onOpenBulkEdit,
}) => {
  const [editingRow, setEditingRow] = useState<any>(null);
  const [modalValues, setModalValues] = useState<SingleSamsatEditValues>({
    biayaJasaR2: "0",
    biayaJasaR4: "0",
    biayaAntarSaja: "0",
    biayaJemputSaja: "0",
    biayaAntarJemput: "0",
    jasaR2Enabled: true,
    jasaR4Enabled: true,
    antarJemputEnabled: true,
  });

  useEffect(() => {
    if (!editingRow) return;
    const aj = String(editingRow.biayaAntarJemput ?? 0);
    setModalValues({
      biayaJasaR2: String(editingRow.biayaJasaR2 ?? 0),
      biayaJasaR4: String(editingRow.biayaJasaR4 ?? editingRow.biayaJasaLengkap ?? editingRow.biayaJasa ?? 0),
      biayaAntarSaja: String(editingRow.biayaAntarSaja ?? aj),
      biayaJemputSaja: String(editingRow.biayaJemputSaja ?? aj),
      biayaAntarJemput: aj,
      jasaR2Enabled: editingRow.jasaR2Enabled !== false,
      jasaR4Enabled: editingRow.jasaR4Enabled ?? editingRow.jasaLengkapEnabled ?? true,
      antarJemputEnabled: editingRow.antarJemputEnabled !== false,
    });
  }, [editingRow]);

  const isInteractive = isEditing && !isSavingCategory;
  const inputClassName = (interactive: boolean) =>
    cn(
      "h-8 pl-7 pr-2.5 text-xs tabular-nums text-right transition-colors",
      interactive
        ? "bg-background border-input text-foreground shadow-2xs"
        : "border-transparent bg-muted/25 dark:bg-slate-900/40 shadow-none pointer-events-none cursor-default font-medium text-foreground focus-visible:ring-0"
    );

  const modalJasaCustom =
    Number(modalValues.biayaJasaR2 || 0) !== Number(stdDraft.biayaJasaR2 || 0) ||
    Number(modalValues.biayaJasaR4 || 0) !== Number(stdDraft.biayaJasaR4 || 0);
  const modalOpsCustom =
    Number(modalValues.biayaAntarSaja || 0) !== Number(stdDraft.biayaAntarSaja || 0) ||
    Number(modalValues.biayaJemputSaja || 0) !== Number(stdDraft.biayaJemputSaja || 0) ||
    Number(modalValues.biayaAntarJemput || 0) !== Number(stdDraft.biayaAntarJemput || 0);
  const modalIsCustom = modalJasaCustom || modalOpsCustom;

  const standardFieldDefs: ReadonlyArray<{
    id: string;
    key: keyof WorkspaceRegionalTariffPanelsProps["stdDraft"];
    label: string;
  }> = [
    { id: "input-standard-jasa-r2", key: "biayaJasaR2", label: "Standar Tarif R2" },
    { id: "input-standard-jasa-r4", key: "biayaJasaR4", label: "Standar Tarif R4" },
    { id: "input-standard-antar-saja", key: "biayaAntarSaja", label: "Standar Antar Saja" },
    { id: "input-standard-jemput-saja", key: "biayaJemputSaja", label: "Standar Jemput Saja" },
    { id: "input-standard-antar-jemput", key: "biayaAntarJemput", label: "Standar Antar Jemput" },
  ];

  const modalFieldDefs: ReadonlyArray<{
    id: string;
    key: "biayaJasaR2" | "biayaJasaR4" | "biayaAntarSaja" | "biayaJemputSaja" | "biayaAntarJemput";
    label: string;
    group: string;
  }> = [
    { id: "modal-samsat-input-r2", key: "biayaJasaR2", label: "Tarif R2", group: "Tarif Jasa Motor" },
    { id: "modal-samsat-input-r4", key: "biayaJasaR4", label: "Tarif R4", group: "Tarif Jasa Mobil" },
    { id: "modal-samsat-input-antar-saja", key: "biayaAntarSaja", label: "Antar Saja", group: "Biaya Operasional" },
    { id: "modal-samsat-input-jemput-saja", key: "biayaJemputSaja", label: "Jemput Saja", group: "Biaya Operasional" },
    { id: "modal-samsat-input-antar-jemput", key: "biayaAntarJemput", label: "Antar Jemput", group: "Biaya Operasional" },
  ];

  return (
    <div id="panel-tarif-operasional" className="space-y-3.5">
      <CategoryModeBar
        categoryId="TJOP"
        title={`Tarif & Biaya Operasional — ${serviceName}`}
        description="Pengaturan Tarif Standar, nominal per Samsat, serta Edit Massal Tarif R2/R4 dan Biaya Operasional dalam satu tabel terpadu."
        isEditing={isEditing}
        isDirty={isDirty}
        isSaving={isSavingCategory}
        onStartEdit={onStartEdit}
        onReset={onResetCategory}
        onCancel={onCancelEdit}
        onSave={onSaveCategory}
      />

      {/* Unified Standard Tarif Card (All 5 Fields Side-by-Side) */}
      <div
        id="card-tarif-standar-unified"
        data-testid="card-tarif-standar-unified"
        className="rounded-lg border border-border/80 bg-card p-3.5 space-y-2.5"
      >
        <div>
          <h3 className="text-xs font-semibold text-foreground">
            Tarif Standar — {serviceName}
          </h3>
          <p className="text-[11px] text-muted-foreground">
            Acuan default layanan. Mengubah Tarif Standar tidak otomatis menimpa Samsat yang menggunakan tarif khusus.
          </p>
        </div>

        <div className="grid grid-cols-1 @md:grid-cols-2 @3xl:grid-cols-5 gap-2.5 pt-0.5">
          {standardFieldDefs.map((field) => (
            <label key={field.key} className="space-y-1">
              <span className="text-xs font-medium text-foreground block">{field.label}</span>
              <div className="relative">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                  Rp
                </span>
                <Input
                  id={field.id}
                  type="text"
                  inputMode="numeric"
                  readOnly={!isInteractive}
                  tabIndex={!isInteractive ? -1 : undefined}
                  aria-readonly={!isEditing ? "true" : undefined}
                  value={formatNominalThousands(stdDraft[field.key]) || "0"}
                  onChange={(e) => {
                    if (!isInteractive) return;
                    onChangeStdDraft({ [field.key]: parseNominalDigits(e.target.value) });
                  }}
                  className={inputClassName(isInteractive)}
                />
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* Filter Toolbar + Edit Massal Action Above Unified Table */}
      <div className="rounded-lg border border-border/80 bg-card p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                id="regional-search-input"
                type="text"
                value={searchTerm}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Cari Samsat, Kab/Kota, Provinsi..."
                className="h-8 pl-8 pr-2.5 text-xs bg-background border-input"
              />
            </div>

            <Select
              value={statusFilter}
              onValueChange={(v) => onStatusFilterChange(v as "all" | "standar" | "khusus")}
            >
              <SelectTrigger id="regional-status-filter" className="h-8 w-[140px] text-xs bg-background border-input">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">Semua Status</SelectItem>
                <SelectItem value="standar" className="text-xs">Standar</SelectItem>
                <SelectItem value="khusus" className="text-xs">Tarif Khusus</SelectItem>
              </SelectContent>
            </Select>

            <ProvinsiFilterSelect
              value={selectedProvinsi}
              onValueChange={(val) => {
                onProvinsiChange(val);
                onKabKotaChange("all");
              }}
              className="w-full sm:w-[175px] shrink-0"
              triggerClassName="w-full sm:w-full"
            />

            <Select value={selectedKabKota} onValueChange={onKabKotaChange}>
              <SelectTrigger id="regional-kabkota-filter" className="h-8 w-full sm:w-[175px] shrink-0 text-xs bg-background border-input">
                <SelectValue placeholder="Semua Kab/Kota" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">Semua Kab/Kota</SelectItem>
                {kabKotaOptions.map((kab) => (
                  <SelectItem key={kab} value={kab} className="text-xs">
                    {kab}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            type="button"
            variant={isEditing ? "default" : "outline"}
            size="sm"
            id="btn-open-edit-massal"
            disabled={!isEditing || isSavingCategory}
            onClick={onOpenBulkEdit}
            title={
              isEditing
                ? "Ubah beberapa atau seluruh tarif Samsat sekaligus berdasarkan wilayah"
                : "Klik Edit di atas terlebih dahulu untuk menggunakan Edit Massal"
            }
            className="h-8 text-xs gap-1.5 shrink-0"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Edit Massal</span>
          </Button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-border/60 text-[11px] text-muted-foreground">
          <span>
            Menampilkan <strong className="text-foreground font-medium tabular-nums">{rows.length}</strong> dari{" "}
            <strong className="text-foreground font-medium tabular-nums">{totalCount}</strong> Samsat
          </span>
          <span>Hierarki: Provinsi → Kabupaten/Kota → Samsat</span>
        </div>
      </div>

      {/* Unified 7-Column Table (Desktop / Tablet) + Responsive Card View (<640px) */}
      <div className="rounded-lg border border-border/80 bg-card overflow-hidden">
        {/* Mobile Stacked Cards */}
        <div className="@2xl:hidden divide-y divide-border/60">
          {paginatedRows.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              Tidak ada Wilayah / Samsat yang cocok dengan filter aktif.
            </div>
          ) : (
            paginatedRows.map((row) => {
              const key = String(row.wilayah || "").toLowerCase().trim();
              const prov = wilayahToProvinsiMap.get(key) || "-";
              const kab = wilayahToKabKotaMap.get(key)?.nama || "-";
              const isCustom = isRowTarifJasaCustom(row) || isRowOperationalCustom(row);
              const aj = row.biayaAntarJemput ?? 0;

              return (
                <div key={row.id} data-wilayah-card={row.id} className="p-3 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-semibold text-foreground">{row.wilayah}</span>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] px-1.5 py-0 font-normal",
                            isCustom
                              ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                              : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                          )}
                        >
                          {isCustom ? "Khusus" : "Standar"}
                        </Badge>
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        {kab} · {prov}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-edit-row-mobile={row.id}
                      disabled={!isEditing || isSavingRow || isSavingCategory}
                      onClick={() => setEditingRow(row)}
                      className="h-7 px-2.5 text-[11px] gap-1 shrink-0"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] pt-1 border-t border-border/50">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-muted-foreground">Tarif R2</span>
                      <span className="font-medium tabular-nums">{formatRp(row.biayaJasaR2 ?? 0)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-muted-foreground">Tarif R4</span>
                      <span className="font-medium tabular-nums">
                        {formatRp(row.biayaJasaR4 ?? row.biayaJasaLengkap ?? row.biayaJasa ?? 0)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-muted-foreground">Antar Saja</span>
                      <span className="font-medium tabular-nums">{formatRp(row.biayaAntarSaja ?? aj)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-muted-foreground">Jemput Saja</span>
                      <span className="font-medium tabular-nums">{formatRp(row.biayaJemputSaja ?? aj)}</span>
                    </div>
                    <div className="flex items-center justify-between gap-1 col-span-2">
                      <span className="text-muted-foreground">Antar Jemput</span>
                      <span className="font-medium tabular-nums">{formatRp(aj)}</span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Desktop 7-Column Unified Table */}
        <div className="hidden @2xl:block overflow-x-auto">
          <table id="table-tarif-operasional-unified" className="w-full text-[11.5px] @4xl:text-xs">
            <thead className="bg-muted/40 border-b border-border/70 text-[10px] @4xl:text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-2 @4xl:px-3 py-2 text-left">Wilayah / Samsat</th>
                <th className="px-1.5 @4xl:px-2.5 py-2 text-right leading-tight">Tarif R2</th>
                <th className="px-1.5 @4xl:px-2.5 py-2 text-right leading-tight">Tarif R4</th>
                <th className="px-1.5 @4xl:px-2.5 py-2 text-right leading-tight">Antar Saja</th>
                <th className="px-1.5 @4xl:px-2.5 py-2 text-right leading-tight">Jemput Saja</th>
                <th className="px-1.5 @4xl:px-2.5 py-2 text-right leading-tight">Antar Jemput</th>
                <th className="px-2 @4xl:px-3 py-2 text-center w-[68px] @4xl:w-20">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {paginatedRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-muted-foreground">
                    Tidak ada Wilayah / Samsat yang cocok dengan filter aktif.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((row) => {
                  const key = String(row.wilayah || "").toLowerCase().trim();
                  const prov = wilayahToProvinsiMap.get(key) || "-";
                  const kab = wilayahToKabKotaMap.get(key)?.nama || "-";
                  const isCustom = isRowTarifJasaCustom(row) || isRowOperationalCustom(row);
                  const aj = row.biayaAntarJemput ?? 0;

                  return (
                    <tr
                      key={row.id}
                      data-wilayah-row={row.id}
                      className="hover:bg-secondary/40 transition-colors"
                    >
                      <td className="px-2 @4xl:px-3 py-2.5 min-w-[140px] @4xl:min-w-[165px]">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-foreground">{row.wilayah}</span>
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px] px-1.5 py-0 font-normal",
                              isCustom
                                ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                                : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                            )}
                          >
                            {isCustom ? "Khusus" : "Standar"}
                          </Badge>
                        </div>
                        <div className="text-[11px] text-muted-foreground mt-0.5 truncate max-w-[155px] @4xl:max-w-[230px]">
                          {kab} · {prov}
                        </div>
                      </td>

                      <td className="px-1.5 @4xl:px-2.5 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">
                        {formatRp(row.biayaJasaR2 ?? 0)}
                      </td>
                      <td className="px-1.5 @4xl:px-2.5 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">
                        {formatRp(row.biayaJasaR4 ?? row.biayaJasaLengkap ?? row.biayaJasa ?? 0)}
                      </td>
                      <td className="px-1.5 @4xl:px-2.5 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">
                        {formatRp(row.biayaAntarSaja ?? aj)}
                      </td>
                      <td className="px-1.5 @4xl:px-2.5 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">
                        {formatRp(row.biayaJemputSaja ?? aj)}
                      </td>
                      <td className="px-1.5 @4xl:px-2.5 py-2.5 text-right font-medium tabular-nums whitespace-nowrap">
                        {formatRp(aj)}
                      </td>

                      <td className="px-2 @4xl:px-3 py-2.5 text-center">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-edit-row={row.id}
                          disabled={!isEditing || isSavingRow || isSavingCategory}
                          onClick={() => setEditingRow(row)}
                          title={
                            isEditing
                              ? `Edit tarif ${row.wilayah}`
                              : "Aktifkan Mode Edit di atas untuk mengubah tarif Samsat"
                          }
                          className="h-7 px-2 @4xl:px-2.5 text-[11px] gap-1"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </Button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-3.5 py-2 border-t border-border/70 bg-muted/20 flex items-center justify-between gap-2 text-xs">
            <span className="text-muted-foreground tabular-nums">
              Halaman {currentPage} / {totalPages}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={currentPage <= 1}
                onClick={() => onPageChange(Math.max(1, currentPage - 1))}
                className="h-7 w-7 p-0"
                aria-label="Halaman sebelumnya"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={currentPage >= totalPages}
                onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
                className="h-7 w-7 p-0"
                aria-label="Halaman berikutnya"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Per-Samsat Edit Modal (All 5 Fields Together) */}
      <Dialog
        open={Boolean(editingRow)}
        onOpenChange={(open) => {
          if (!open && !isSavingRow) setEditingRow(null);
        }}
      >
        <DialogContent
          id="modal-edit-single-samsat"
          className="sm:max-w-lg max-h-[90vh] flex flex-col p-0 overflow-hidden border-border"
        >
          <DialogHeader className="px-4 py-3 border-b border-border/70 shrink-0">
            <div className="flex items-center justify-between gap-2 pr-6">
              <DialogTitle className="text-sm font-semibold">
                Edit Tarif Samsat — {editingRow?.wilayah || ""}
              </DialogTitle>
              <Badge
                id="badge-samsat-modal-status"
                variant="outline"
                className={cn(
                  "text-[11px] px-2 py-0.5 font-medium shrink-0",
                  modalIsCustom
                    ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30"
                    : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                )}
              >
                {modalIsCustom ? "Tarif Khusus" : "Mengikuti Standar"}
              </Badge>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              Ubah kelima nominal tarif untuk Samsat ini. Perubahan hanya berlaku pada {editingRow?.wilayah || "Samsat ini"} dan tidak mengubah Samsat lain.
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 space-y-3 overflow-y-auto text-xs">
            <div className="flex items-center justify-between gap-2 pb-1">
              <span className="text-[11px] text-muted-foreground">
                Layanan: <strong className="text-foreground">{serviceName}</strong>
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={isSavingRow}
                id="btn-samsat-modal-reset-std"
                onClick={() =>
                  setModalValues({
                    biayaJasaR2: String(stdDraft.biayaJasaR2 || "0"),
                    biayaJasaR4: String(stdDraft.biayaJasaR4 || "0"),
                    biayaAntarSaja: String(stdDraft.biayaAntarSaja || "0"),
                    biayaJemputSaja: String(stdDraft.biayaJemputSaja || "0"),
                    biayaAntarJemput: String(stdDraft.biayaAntarJemput || "0"),
                    jasaR2Enabled: true,
                    jasaR4Enabled: true,
                    antarJemputEnabled: true,
                  })
                }
                className="h-7 px-2 text-[11px] text-primary hover:bg-primary/10 gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Samakan ke Standar</span>
              </Button>
            </div>

            <div className="divide-y divide-border/60 rounded-lg border border-border/80 bg-card overflow-hidden">
              {modalFieldDefs.map((field) => (
                <label
                  key={field.key}
                  className="px-3.5 py-2.5 grid grid-cols-1 sm:grid-cols-[1.1fr_1fr] gap-2 items-center"
                >
                  <div>
                    <div className="text-xs font-medium text-foreground">{field.label}</div>
                    <div className="text-[10.5px] text-muted-foreground">{field.group}</div>
                  </div>
                  <div className="relative">
                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">
                      Rp
                    </span>
                    <Input
                      id={field.id}
                      type="text"
                      inputMode="numeric"
                      disabled={isSavingRow}
                      aria-label={`${field.label} ${editingRow?.wilayah || ""}`}
                      value={formatNominalThousands(modalValues[field.key]) || "0"}
                      onChange={(e) => {
                        const digits = parseNominalDigits(e.target.value);
                        setModalValues((prev) => ({ ...prev, [field.key]: digits }));
                      }}
                      className="h-8 pl-7 pr-2.5 text-xs tabular-nums text-right bg-background border-input"
                    />
                  </div>
                </label>
              ))}
            </div>

            {/* Active Status Toggles for R2 Jasa, R4 Jasa & Courier */}
            <div className="rounded-lg border border-border/80 bg-muted/20 p-3 space-y-2">
              <div className="text-[11px] font-semibold text-foreground">Status Aktif Tarif di Samsat Ini</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-border/70 bg-background cursor-pointer">
                  <span className="text-[11px] font-medium">Jasa R2</span>
                  <Switch
                    id="modal-samsat-toggle-r2"
                    checked={modalValues.jasaR2Enabled !== false}
                    disabled={isSavingRow}
                    onCheckedChange={(v) => setModalValues((prev) => ({ ...prev, jasaR2Enabled: v }))}
                  />
                </label>
                <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-border/70 bg-background cursor-pointer">
                  <span className="text-[11px] font-medium">Jasa R4</span>
                  <Switch
                    id="modal-samsat-toggle-r4"
                    checked={modalValues.jasaR4Enabled !== false}
                    disabled={isSavingRow}
                    onCheckedChange={(v) => setModalValues((prev) => ({ ...prev, jasaR4Enabled: v }))}
                  />
                </label>
                <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-border/70 bg-background cursor-pointer">
                  <span className="text-[11px] font-medium">Kurir</span>
                  <Switch
                    id="modal-samsat-toggle-kurir"
                    checked={modalValues.antarJemputEnabled !== false}
                    disabled={isSavingRow}
                    onCheckedChange={(v) => setModalValues((prev) => ({ ...prev, antarJemputEnabled: v }))}
                  />
                </label>
              </div>
            </div>
          </div>

          <DialogFooter className="px-4 py-3 border-t border-border/70 shrink-0 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              id="btn-samsat-modal-cancel"
              disabled={isSavingRow}
              onClick={() => setEditingRow(null)}
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              id="btn-samsat-modal-save"
              disabled={isSavingRow}
              onClick={async () => {
                if (!editingRow) return;
                const ok = await onSaveSingleSamsat(editingRow, modalValues);
                if (ok) {
                  setEditingRow(null);
                }
              }}
            >
              {isSavingRow ? "Menyimpan..." : "Simpan"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
