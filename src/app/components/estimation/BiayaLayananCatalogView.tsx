import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Eye,
  FilterX,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Sliders,
  X,
} from "lucide-react";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Input } from "../ui/input";
import { cn } from "../ui/utils";
import type { BiayaLayananServiceMeta, ServiceItem } from "../../data/serviceStore";
import { pricingStore } from "../../data/pricingStore";
import type { EstimationTemplateConfig } from "../../../domain/estimation/types";
import type { SamsatCostItem } from "../../../domain/pricing/types";
import { formatRp } from "./workspaceHelpers";
import { WorkspaceVariableAuditPanel } from "./WorkspaceVariableAuditPanel";

type CatalogSortKey = "urutan" | "nama" | "r2" | "r4";

export interface BiayaLayananCatalogViewProps {
  catalogServices: BiayaLayananServiceMeta[];
  masterServices: ServiceItem[];
  biayaData: any[];
  allTemplates?: EstimationTemplateConfig[];
  masterPricingItems?: SamsatCostItem[];
  isLoading: boolean;
  hasSynced: boolean;
  error: string | null;
  pricingError: string | null;
  onRefresh: () => void;
  onOpenService: (serviceKey: string) => void;
  isRowCustomCheck: (row: any) => boolean;
}

export const BiayaLayananCatalogView: React.FC<BiayaLayananCatalogViewProps> = ({
  catalogServices,
  masterServices,
  biayaData,
  allTemplates,
  masterPricingItems,
  isLoading,
  hasSynced,
  error,
  pricingError,
  onRefresh,
  onOpenService,
  isRowCustomCheck,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [sortKey, setSortKey] = useState<CatalogSortKey>("urutan");
  const [sortDir, setSortDir] = useState<1 | -1>(1);
  const [selectedServiceKey, setSelectedServiceKey] = useState<string | null>(null);
  const [showAuditMode, setShowAuditMode] = useState(false);

  const masterById = useMemo(() => {
    const map = new Map<string, ServiceItem>();
    masterServices.forEach((s) => map.set(s.id, s));
    return map;
  }, [masterServices]);

  const enrichedServices = useMemo(() => {
    return catalogServices.map((meta, idx) => {
      const master = masterById.get(meta.id);
      const std = pricingStore.getServiceStandard(meta.dbLayanan);
      const serviceRows = biayaData.filter(
        (r) => r.serviceId === meta.id || r.layanan === meta.dbLayanan
      );
      const customCount = serviceRows.filter((r) => isRowCustomCheck(r)).length;

      return {
        meta,
        urutan: master?.urutan ?? idx + 1,
        deskripsi: master?.deskripsi || "",
        stdR2: std?.biayaJasaR2 ?? 0,
        stdR4: std?.biayaJasaR4 ?? 0,
        customCount,
      };
    });
  }, [catalogServices, masterById, biayaData, isRowCustomCheck]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const list = enrichedServices.filter((item) => {
      if (q !== "") {
        const hay = `${item.meta.label} ${item.meta.kode_layanan} ${item.deskripsi}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortKey === "nama") {
        return a.meta.label.localeCompare(b.meta.label, "id") * sortDir;
      }
      if (sortKey === "r2") {
        return (a.stdR2 - b.stdR2) * sortDir;
      }
      if (sortKey === "r4") {
        return (a.stdR4 - b.stdR4) * sortDir;
      }
      return (a.urutan - b.urutan) * sortDir;
    });
  }, [enrichedServices, searchQuery, sortKey, sortDir]);

  const selectedService = useMemo(
    () =>
      selectedServiceKey
        ? filteredServices.find((item) => item.meta.key === selectedServiceKey) ||
          enrichedServices.find((item) => item.meta.key === selectedServiceKey) ||
          null
        : null,
    [selectedServiceKey, filteredServices, enrichedServices]
  );

  const hasActiveSearch = searchQuery.trim() !== "";

  const handleToggleSort = (key: CatalogSortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 1 ? -1 : 1));
    } else {
      setSortKey(key);
      setSortDir(1);
    }
  };

  const renderSortIcon = (key: CatalogSortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-45" />;
    return sortDir === 1 ? <ArrowUp className="w-3 h-3 text-primary" /> : <ArrowDown className="w-3 h-3 text-primary" />;
  };

  const renderDetailPanelBody = (item: (typeof enrichedServices)[number]) => {
    const { meta } = item;
    return (
      <div className="flex flex-col justify-between gap-4">
        <div className="space-y-3 min-w-0">
          <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-border/70">
            <h3 className="text-sm font-semibold text-foreground leading-snug">
              {meta.label}
            </h3>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Tutup panel detail"
              onClick={() => setSelectedServiceKey(null)}
              className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          </div>

          <p className="text-xs text-muted-foreground leading-relaxed">
            {item.deskripsi || "Konfigurasi tarif jasa, biaya operasional kurir, dan aturan kalkulasi estimasi layanan."}
          </p>

          <p className="text-xs text-muted-foreground leading-relaxed pt-1 border-t border-border/60">
            Tarif jasa standar:{" "}
            <span className="font-mono tabular-nums text-foreground font-medium">
              R2 {formatRp(item.stdR2)}
            </span>{" "}
            ·{" "}
            <span className="font-mono tabular-nums text-foreground font-medium">
              R4 {formatRp(item.stdR4)}
            </span>
            {item.customCount > 0 ? ` · ${item.customCount} tarif khusus wilayah` : ""}
          </p>
        </div>

        <div className="pt-2 border-t border-border/70">
          <Button
            type="button"
            size="sm"
            data-open-workspace={meta.key}
            onClick={() => onOpenService(meta.key)}
            className="w-full h-8.5 text-xs font-medium justify-center gap-1.5"
          >
            <Sliders className="w-3.5 h-3.5 shrink-0" />
            <span>Atur Tarif &amp; Estimasi</span>
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div id="biaya-layanan-catalog" className="w-full space-y-3.5 relative">
      {/* Error Banners */}
      {(error || pricingError) && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-xs text-destructive flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Terjadi kendala saat memuat data katalog dari server</p>
              <p className="text-[11px] opacity-90">{error || pricingError}</p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onRefresh}
            disabled={isLoading}
            className="h-7.5 px-3 text-xs border-destructive/40 text-destructive hover:bg-destructive/15 shrink-0 gap-1.5"
          >
            <RefreshCw className={cn("w-3 h-3", isLoading && "animate-spin")} />
            <span>Coba Lagi</span>
          </Button>
        </div>
      )}

      {/* Simplified Single Toolbar: Search + Service Count (left) & Segarkan (right) */}
      <div className="rounded-lg border border-border/80 bg-card p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-0">
          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              id="catalog-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari layanan..."
              className="h-8.5 pl-8 pr-2.5 text-xs bg-background border-input"
            />
          </div>

          {hasActiveSearch && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              id="catalog-reset-filters"
              onClick={() => setSearchQuery("")}
              className="h-8.5 px-2.5 text-xs text-muted-foreground hover:text-foreground gap-1.5"
            >
              <FilterX className="w-3.5 h-3.5" />
              <span>Reset</span>
            </Button>
          )}

          <span id="catalog-count-info" className="text-[11px] text-muted-foreground tabular-nums">
            Menampilkan <strong className="text-foreground font-medium">{filteredServices.length}</strong> dari{" "}
            <strong className="text-foreground font-medium">{enrichedServices.length}</strong> layanan
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant={showAuditMode ? "default" : "outline"}
            size="sm"
            id="btn-catalog-variable-audit"
            onClick={() => setShowAuditMode((prev) => !prev)}
            className="h-8.5 text-xs gap-1.5"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>{showAuditMode ? "Kembali ke Katalog Layanan" : "Audit Seluruh Variabel Kode"}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            id="btn-catalog-refresh"
            onClick={onRefresh}
            disabled={isLoading}
            className="h-8.5 text-xs gap-1.5"
          >
            <RefreshCw className={cn("w-3.5 h-3.5", isLoading && "animate-spin")} />
            <span>Segarkan</span>
          </Button>
        </div>
      </div>

      {showAuditMode ? (
        <WorkspaceVariableAuditPanel
          title="Audit Transparansi Seluruh Variabel Kode & Database (Semua Layanan)"
          subtitle="Inventarisasi read-only seluruh variabel estimasi, formula, biaya layanan, insidental, tarif Samsat, konstanta hardcoded, dan entitas legacy lintas seluruh template."
          allTemplates={allTemplates}
          nationalPricingItems={masterPricingItems ?? pricingStore.getNationalPricingItems()}
        />
      ) : (
        <>
      {/* Content States */}
      {isLoading && !hasSynced && enrichedServices.length === 0 ? (
        <Card className="p-10 border-border/80 bg-card flex items-center justify-center gap-2.5 text-xs text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
          <span>Memuat katalog layanan dari database...</span>
        </Card>
      ) : enrichedServices.length === 0 ? (
        <Card className="p-10 border-border/80 bg-card text-center space-y-2.5">
          <Layers className="w-7 h-7 text-muted-foreground mx-auto" />
          <p className="text-sm font-semibold text-foreground">Belum ada layanan tersedia</p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            Katalog layanan pada database belum memiliki data. Muat ulang katalog untuk menyinkronkan layanan.
          </p>
          <Button type="button" size="sm" variant="outline" onClick={onRefresh} className="h-8 text-xs gap-1.5 mt-1">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Muat Ulang</span>
          </Button>
        </Card>
      ) : filteredServices.length === 0 ? (
        <Card className="p-10 border-border/80 bg-card text-center space-y-2.5">
          <Search className="w-7 h-7 text-muted-foreground mx-auto" />
          <p className="text-sm font-semibold text-foreground">Tidak ada layanan yang cocok</p>
          <p className="text-xs text-muted-foreground">
            Coba ubah kata kunci pencarian untuk menemukan layanan.
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => setSearchQuery("")} className="h-8 text-xs gap-1.5 mt-1">
            <FilterX className="w-3.5 h-3.5" />
            <span>Reset Pencarian</span>
          </Button>
        </Card>
      ) : (
        <div
          className={cn(
            "grid gap-4 items-start",
            selectedService ? "grid-cols-1 lg:grid-cols-[minmax(0,1fr)_300px]" : "grid-cols-1"
          )}
        >
          {/* Main 5-Column Catalog Table (Desktop md+) */}
          <div className="hidden md:block rounded-lg border border-border/80 bg-card overflow-hidden min-w-0 shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border/80 bg-muted/40 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th className="py-2.5 px-4">
                      <button
                        type="button"
                        onClick={() => handleToggleSort("nama")}
                        className="inline-flex items-center gap-1 hover:text-foreground transition-colors cursor-pointer"
                      >
                        <span>Layanan</span>
                        {renderSortIcon("nama")}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleSort("r2")}
                        className="inline-flex items-center justify-end gap-1 ml-auto hover:text-foreground transition-colors cursor-pointer"
                      >
                        <span>Tarif Jasa R2</span>
                        {renderSortIcon("r2")}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggleSort("r4")}
                        className="inline-flex items-center justify-end gap-1 ml-auto hover:text-foreground transition-colors cursor-pointer"
                      >
                        <span>Tarif Jasa R4</span>
                        {renderSortIcon("r4")}
                      </button>
                    </th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Tarif Khusus</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 text-xs">
                  {filteredServices.map((item) => {
                    const { meta } = item;
                    const isSelected = selectedService?.meta.key === meta.key;

                    return (
                      <tr
                        key={meta.id}
                        data-catalog-card={meta.key}
                        aria-selected={isSelected}
                        onClick={() =>
                          setSelectedServiceKey((prev) => (prev === meta.key ? null : meta.key))
                        }
                        className={cn(
                          "cursor-pointer transition-colors hover:bg-muted/45",
                          isSelected && "bg-primary/5 hover:bg-primary/10"
                        )}
                      >
                        <td className="py-2.5 px-4 font-semibold text-foreground leading-snug">
                          {meta.label}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-foreground whitespace-nowrap">
                          {formatRp(item.stdR2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium text-foreground whitespace-nowrap">
                          {formatRp(item.stdR4)}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          {item.customCount > 0 ? (
                            <span className="text-amber-600 dark:text-amber-400 font-medium tabular-nums">
                              {item.customCount} Khusus
                            </span>
                          ) : (
                            <span className="text-muted-foreground">Standar</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <Button
                            type="button"
                            size="sm"
                            variant={isSelected ? "default" : "outline"}
                            data-open-workspace={meta.key}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenService(meta.key);
                            }}
                            className="h-8 px-3 text-xs gap-1.5 whitespace-nowrap"
                          >
                            <Sliders className="w-3.5 h-3.5 shrink-0" />
                            <span>Atur Tarif &amp; Estimasi</span>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Mobile Card List (< md) */}
          <div className="md:hidden space-y-2.5">
            {filteredServices.map((item) => {
              const { meta } = item;
              return (
                <Card
                  key={meta.id}
                  data-catalog-card={meta.key}
                  onClick={() => setSelectedServiceKey(meta.key)}
                  className={cn(
                    "p-3.5 border border-border/80 bg-card cursor-pointer space-y-2.5",
                    selectedService?.meta.key === meta.key && "border-primary/50 bg-primary/5"
                  )}
                >
                  <div className="font-semibold text-sm text-foreground">{meta.label}</div>

                  <div className="flex items-center justify-between text-xs pt-1 border-t border-border/60">
                    <span>
                      R2: <strong className="font-mono tabular-nums">{formatRp(item.stdR2)}</strong>
                    </span>
                    <span>
                      R4: <strong className="font-mono tabular-nums">{formatRp(item.stdR4)}</strong>
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs pt-1">
                    <span className={item.customCount > 0 ? "text-amber-600 dark:text-amber-400 font-medium text-[11px]" : "text-muted-foreground text-[11px]"}>
                      {item.customCount > 0 ? `${item.customCount} Tarif Khusus` : "Semua Standar"}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      data-open-workspace={meta.key}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenService(meta.key);
                      }}
                      className="h-8 px-3 text-xs gap-1.5 whitespace-nowrap"
                    >
                      <Sliders className="w-3.5 h-3.5 shrink-0" />
                      <span>Atur Tarif &amp; Estimasi</span>
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Minimal Right Detail Panel (Desktop lg+) */}
          {selectedService && (
            <Card
              id="catalog-detail-panel"
              className="hidden lg:block p-4 border-border/80 bg-card shadow-sm sticky top-3"
            >
              {renderDetailPanelBody(selectedService)}
            </Card>
          )}
        </div>
      )}

      {/* Scoped Responsive Detail Drawer (< lg screens — never covers AppShell Header/Sidebar) */}
      {selectedService && (
        <div className="lg:hidden">
          <div
            onClick={() => setSelectedServiceKey(null)}
            className="absolute inset-0 z-20 bg-black/35 rounded-lg"
          />
          <div className="absolute top-0 right-0 bottom-0 z-30 w-full max-w-[340px] pointer-events-none">
            <aside
              aria-label="Detail Layanan"
              className="sticky top-2 pointer-events-auto bg-card border border-border rounded-lg p-4 max-h-[calc(100vh-120px)] overflow-y-auto shadow-2xl"
            >
              {renderDetailPanelBody(selectedService)}
            </aside>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
