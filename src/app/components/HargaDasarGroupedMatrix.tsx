import React, { useMemo, useState, useEffect } from "react";
import {
  Search,
  Plus,
  Pencil,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Settings2,
  X,
  RotateCcw,
  Lock,
} from "lucide-react";
import { SamsatCostItem, SamsatMasterItem, ResolvedTariff } from "../../domain/pricing/types";
import {
  formatRupiah,
  formatSamsatRegionParts,
  getNationalPriceForVehicle,
} from "../../domain/pricing/hargaDasarHelpers";
import { ProvinsiFilterSelect } from "./ProvinsiFilterSelect";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Badge } from "./ui/badge";
import { Checkbox } from "./ui/checkbox";
import { DataTableEmptyRow } from "./ui/data-table";
import { cn } from "./ui/utils";

type MatrixCategoryFilter = "Mutasi Keluar" | "Mutasi Masuk";
type MatrixVehicleType = "Mobil" | "Motor";

function formatCompactDelta(delta: number): string {
  const abs = Math.abs(delta);
  const sign = delta > 0 ? "+" : "-";
  if (abs >= 1_000_000) {
    const jt = abs / 1_000_000;
    return `${sign}${Number.isInteger(jt) ? jt : jt.toFixed(1)}jt`;
  }
  if (abs >= 1_000) {
    const rb = abs / 1_000;
    return `${sign}${Number.isInteger(rb) ? rb : rb.toFixed(1)}rb`;
  }
  return `${sign}${abs}`;
}

export interface HargaDasarGroupedMatrixProps {
  activeComponents: SamsatCostItem[];
  samsats: SamsatMasterItem[];
  filteredSamsats: SamsatMasterItem[];
  paginatedSamsats: SamsatMasterItem[];
  customOfficeIds: Set<string>;
  currentPage: number;
  totalPages: number;
  pageSize: number;
  searchQuery: string;
  selectedProvince: string;
  specialOnly: boolean;
  hasActiveFilters: boolean;
  canManage: boolean;
  newlyCreatedCompId: string | null;
  resolveEffectiveTariff: (
    samsatId: string,
    pricingItemId: string,
    jurisdiction: "ASAL" | "TUJUAN" | "STANDARD",
    vehicleType: "Mobil" | "Motor"
  ) => ResolvedTariff;
  getWilayahByKode: (kode: string) => any;
  onSearchChange: (val: string) => void;
  onProvinceChange: (val: string) => void;
  onSpecialOnlyChange: (val: boolean) => void;
  onResetFilters: () => void;
  onPageChange: (nextPage: number) => void;
  onSelectAndEditTarget: (targetId: string, enterEdit: boolean) => void;
  onOpenAddModal: () => void;
  onOpenConfigModal: () => void;
}

export function HargaDasarGroupedMatrix({
  activeComponents,
  samsats,
  filteredSamsats,
  paginatedSamsats,
  customOfficeIds,
  currentPage,
  totalPages,
  pageSize,
  searchQuery,
  selectedProvince,
  specialOnly,
  hasActiveFilters,
  canManage,
  newlyCreatedCompId,
  resolveEffectiveTariff,
  getWilayahByKode,
  onSearchChange,
  onProvinceChange,
  onSpecialOnlyChange,
  onResetFilters,
  onPageChange,
  onSelectAndEditTarget,
  onOpenAddModal,
  onOpenConfigModal,
}: HargaDasarGroupedMatrixProps) {
  const [matrixCategory, setMatrixCategory] = useState<MatrixCategoryFilter>("Mutasi Keluar");
  const [matrixVehicle, setMatrixVehicle] = useState<MatrixVehicleType>("Mobil");

  const keluarItems = useMemo(
    () => activeComponents.filter((c) => c.category === "Mutasi Keluar"),
    [activeComponents]
  );
  const masukItems = useMemo(
    () => activeComponents.filter((c) => c.category === "Mutasi Masuk"),
    [activeComponents]
  );

  // Focus newly created component automatically inside matrix mode
  useEffect(() => {
    if (!newlyCreatedCompId) return;
    const createdItem = activeComponents.find((c) => c.id === newlyCreatedCompId);
    if (!createdItem) return;
    setMatrixCategory(
      createdItem.category === "Mutasi Masuk" ? "Mutasi Masuk" : "Mutasi Keluar"
    );
  }, [newlyCreatedCompId, activeComponents]);

  const visibleColumns = matrixCategory === "Mutasi Masuk" ? masukItems : keluarItems;

  return (
    <div className="flex flex-col flex-1 min-h-0 bg-card text-card-foreground border border-border rounded-xl shadow-xs overflow-hidden">
      {/* Compact Toolbar: R4/R2 Split + Search + Province + Special Only + Category Tabs */}
      <div className="px-3.5 py-2.5 border-b border-border/80 bg-muted/20 space-y-2 shrink-0">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
            {/* Grouped Matrix Vehicle Split: Mobil (R4) vs Motor (R2) */}
            <div
              role="group"
              aria-label="Pilih kategori kendaraan Matrix"
              className="inline-flex items-center p-0.5 rounded-md bg-muted border border-border/70 shrink-0"
            >
              {(["Mobil", "Motor"] as const).map((vt) => {
                const isAct = matrixVehicle === vt;
                return (
                  <button
                    key={vt}
                    type="button"
                    onClick={() => setMatrixVehicle(vt)}
                    className={cn(
                      "px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer",
                      isAct
                        ? "bg-primary text-primary-foreground shadow-2xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {vt === "Mobil" ? "Mobil (R4)" : "Motor (R2)"}
                  </button>
                );
              })}
            </div>

            <div className="relative flex-1 min-w-[180px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="text"
                inputSize="sm"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Cari Samsat, wilayah, provinsi..."
                aria-label="Cari Samsat, wilayah, atau provinsi di Grouped Matrix"
                className="pl-8 pr-7 text-xs h-8"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => onSearchChange("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="w-full sm:w-[195px]">
              <ProvinsiFilterSelect
                value={selectedProvince}
                onValueChange={(val) =>
                  onProvinceChange(!val || val === "Semua Provinsi" ? "all" : val)
                }
                className="w-full"
                triggerClassName="w-full h-8 text-xs"
                triggerSize="sm"
              />
            </div>

            <label
              htmlFor="hds-matrix-special-only"
              className="flex items-center gap-1.5 text-xs text-foreground cursor-pointer select-none px-2 py-1 rounded-md border border-border/70 bg-card h-8"
            >
              <Checkbox
                id="hds-matrix-special-only"
                checked={specialOnly}
                onCheckedChange={(checked) => onSpecialOnlyChange(Boolean(checked))}
              />
              <span>Tarif Khusus</span>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                ({customOfficeIds.size})
              </span>
            </label>

            {hasActiveFilters && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={onResetFilters}
                className="h-8 text-xs text-primary px-2"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </Button>
            )}
          </div>

          <div className="flex items-center flex-wrap gap-1.5 shrink-0">
            {canManage ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onOpenAddModal}
                className="h-8 text-xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Komponen</span>
              </Button>
            ) : (
              <Badge
                variant="outline"
                className="text-xs font-medium text-muted-foreground gap-1 py-1 px-2.5 h-8"
              >
                <Lock className="w-3 h-3" />
                <span>Hanya Baca</span>
              </Badge>
            )}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onOpenConfigModal}
              className="h-8 text-xs gap-1.5"
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>Konfigurasi Komponen</span>
            </Button>
          </div>
        </div>

        {/* Category Strip: Strictly Mutasi Keluar & Mutasi Masuk (no sub-groups) */}
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/50 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] font-medium text-muted-foreground mr-0.5 inline-flex items-center gap-1">
              <SlidersHorizontal className="w-3 h-3" />
              Kategori:
            </span>
            {(
              [
                { id: "Mutasi Keluar", label: `Mutasi Keluar (${keluarItems.length})` },
                { id: "Mutasi Masuk", label: `Mutasi Masuk (${masukItems.length})` },
              ] as const
            ).map((cat) => {
              const isAct = matrixCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setMatrixCategory(cat.id)}
                  className={cn(
                    "px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer border tabular-nums",
                    isAct
                      ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                      : "bg-card text-muted-foreground border-border/70 hover:text-foreground hover:bg-muted/50"
                  )}
                >
                  {cat.label}
                </button>
              );
            })}
          </div>

          <span className="text-[11px] text-muted-foreground tabular-nums">
            Menampilkan {visibleColumns.length} komponen ({matrixVehicle === "Mobil" ? "Mobil R4" : "Motor R2"})
          </span>
        </div>
      </div>

      {/* Dense Matrix Table with Pinned STANDAR NASIONAL inside sticky thead */}
      <div className="flex-1 min-h-0 overflow-auto relative">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-20 bg-card">
            {/* Row 1: Column Headers */}
            <tr className="bg-muted border-b border-border text-[11px] font-semibold text-muted-foreground">
              <th className="sticky left-0 z-30 bg-muted px-3 py-2 min-w-[200px] border-r border-border/70 whitespace-nowrap">
                Nama Samsat / Provinsi
              </th>
              {visibleColumns.length > 0 ? (
                visibleColumns.map((comp) => (
                  <th
                    key={comp.id}
                    className={cn(
                      "px-2.5 py-2 min-w-[108px] text-right border-r border-border/40 whitespace-nowrap text-foreground font-semibold",
                      newlyCreatedCompId === comp.id && "bg-emerald-500/15"
                    )}
                  >
                    {comp.name}
                  </th>
                ))
              ) : (
                <th className="px-3 py-2 text-muted-foreground">Komponen Tarif</th>
              )}
              <th className="sticky right-0 z-30 bg-muted px-2.5 py-2 text-center border-l border-border/70 min-w-[76px] whitespace-nowrap">
                Aksi
              </th>
            </tr>

            {/* Row 2: Pinned STANDAR NASIONAL (stays fixed vertically AND column-aligned horizontally) */}
            {visibleColumns.length > 0 && (
              <tr className="bg-card border-b-2 border-primary/30 shadow-2xs">
                <th className="sticky left-0 z-30 bg-card px-3 py-2 border-r border-border/70 text-left font-medium">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="text-xs font-bold text-primary tracking-wide whitespace-nowrap">
                      STANDAR NASIONAL ({matrixVehicle === "Mobil" ? "R4" : "R2"})
                    </span>
                  </div>
                  <p className="text-[10px] text-muted-foreground font-normal leading-tight mt-0.5 whitespace-nowrap">
                    Acuan {samsats.length} Samsat
                  </p>
                </th>
                {visibleColumns.map((comp) => {
                  const natPrice = getNationalPriceForVehicle(comp, matrixVehicle);
                  return (
                    <th
                      key={comp.id}
                      className="px-2.5 py-2 text-right border-r border-border/40 whitespace-nowrap align-middle bg-primary/5 font-semibold text-xs text-foreground tabular-nums"
                    >
                      {natPrice !== null ? (
                        formatRupiah(natPrice)
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400 text-[11px] font-medium">
                          Belum diatur
                        </span>
                      )}
                    </th>
                  );
                })}
                <th className="sticky right-0 z-30 bg-card px-2.5 py-2 text-center border-l border-border/70">
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    onClick={() => onSelectAndEditTarget("__NATIONAL_STANDARD__", canManage)}
                    className="h-6.5 px-2 text-[11px]"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>{canManage ? "Atur" : "Lihat"}</span>
                  </Button>
                </th>
              </tr>
            )}
          </thead>

          <tbody className="divide-y divide-border/50 text-xs">
            {visibleColumns.length === 0 ? (
              <DataTableEmptyRow
                colSpan={3}
                title={`Tidak ada komponen aktif pada ${matrixCategory}`}
                description="Aktifkan komponen melalui menu Konfigurasi Komponen untuk melihat perbandingan tarif."
              />
            ) : paginatedSamsats.length === 0 ? (
              <DataTableEmptyRow
                colSpan={visibleColumns.length + 2}
                title={hasActiveFilters ? "Samsat tidak ditemukan" : "Belum ada data Samsat"}
                description={
                  hasActiveFilters
                    ? "Ubah kata kunci pencarian, provinsi, atau filter tarif khusus."
                    : "Data kantor Samsat dari backend masih kosong."
                }
              />
            ) : (
              paginatedSamsats.map((samsat) => {
                const hasCustom = customOfficeIds.has(samsat.id);
                const { fullLabel } = formatSamsatRegionParts(samsat, getWilayahByKode);
                return (
                  <tr
                    key={samsat.id}
                    className="hover:bg-muted/35 transition-colors"
                  >
                    <td className="sticky left-0 z-10 bg-card px-3 py-1.5 border-r border-border/70 align-middle">
                      <button
                        type="button"
                        onClick={() => onSelectAndEditTarget(samsat.id, false)}
                        className="text-left group cursor-pointer w-full"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-foreground group-hover:text-primary transition-colors text-xs truncate max-w-[150px]">
                            {samsat.name}
                          </span>
                          {hasCustom && (
                            <Badge
                              variant="secondary"
                              className="text-[10px] px-1 py-0 h-4 bg-primary/10 text-primary border border-primary/25 shrink-0"
                            >
                              Khusus
                            </Badge>
                          )}
                        </div>
                        <p className="text-[10px] text-muted-foreground truncate max-w-[185px] leading-tight">
                          {fullLabel}
                        </p>
                      </button>
                    </td>

                    {visibleColumns.map((comp) => {
                      const tariff = resolveEffectiveTariff(
                        samsat.id,
                        comp.id,
                        "STANDARD",
                        matrixVehicle
                      );
                      const isOv = tariff.source === "OVERRIDE" && tariff.overridePrice !== null;
                      const delta =
                        isOv && tariff.nationalDefaultPrice !== null && tariff.effectivePrice !== null
                          ? tariff.effectivePrice - tariff.nationalDefaultPrice
                          : 0;

                      return (
                        <td
                          key={comp.id}
                          className={cn(
                            "px-2.5 py-1.5 text-right border-r border-border/40 whitespace-nowrap align-middle tabular-nums",
                            isOv && "bg-primary/5"
                          )}
                        >
                          <div className="inline-flex items-center justify-end gap-1">
                            <span
                              className={cn(
                                "text-xs",
                                isOv
                                  ? "font-semibold text-primary"
                                  : "text-foreground/85"
                              )}
                            >
                              {tariff.effectivePrice !== null ? (
                                formatRupiah(tariff.effectivePrice)
                              ) : (
                                <span className="text-amber-600 dark:text-amber-400 text-[11px]">
                                  Belum diatur
                                </span>
                              )}
                            </span>
                            {isOv && delta !== 0 && (
                              <span className="text-[10px] px-1 rounded bg-primary/15 text-primary font-medium">
                                {formatCompactDelta(delta)}
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}

                    <td className="sticky right-0 z-10 bg-card px-2.5 py-1.5 text-center border-l border-border/70">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => onSelectAndEditTarget(samsat.id, canManage)}
                        className="h-6.5 px-2 text-[11px]"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>{canManage ? "Edit" : "Lihat"}</span>
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Compact Pagination Footer */}
      {filteredSamsats.length > pageSize && (
        <div className="px-3.5 py-2 border-t border-border/70 bg-muted/15 flex items-center justify-between gap-2 text-xs text-muted-foreground shrink-0">
          <span className="tabular-nums">
            {(currentPage - 1) * pageSize + 1}–
            {Math.min(currentPage * pageSize, filteredSamsats.length)} dari{" "}
            {filteredSamsats.length} Samsat
          </span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Halaman sebelumnya"
              disabled={currentPage <= 1}
              onClick={() => onPageChange(Math.max(1, currentPage - 1))}
              className="h-7 w-7"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </Button>
            <span className="px-2 font-medium tabular-nums text-foreground">
              {currentPage} / {totalPages}
            </span>
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Halaman berikutnya"
              disabled={currentPage >= totalPages}
              onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
              className="h-7 w-7"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
