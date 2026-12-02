import React, { useState, useMemo, useEffect } from "react";
import {
  Search,
  X,
  Power,
  PowerOff,
  AlertCircle,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { usePricingStore } from "../data/pricingStore";
import { SamsatCostItem } from "../../domain/pricing/types";
import { isMasterComponentActive } from "../../domain/pricing/hargaDasarHelpers";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Badge } from "./ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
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
import { cn } from "./ui/utils";

export type ComponentConfigFilter =
  | "all"
  | "active"
  | "inactive"
  | "Mutasi Keluar"
  | "Mutasi Masuk";

export interface ComponentConfigDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage: boolean;
  onStatusChanged?: (updated: SamsatCostItem) => void;
}

export function ComponentConfigDialog({
  open,
  onOpenChange,
  canManage,
  onStatusChanged,
}: ComponentConfigDialogProps) {
  const store = usePricingStore();
  const storeVersion = store.getVersion();

  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<ComponentConfigFilter>("all");
  const [confirmTarget, setConfirmTarget] = useState<{
    component: SamsatCostItem;
    nextActive: boolean;
  } | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const allComponents = useMemo(
    () => store.getNationalPricingItems(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storeVersion]
  );

  const counts = useMemo(() => {
    let active = 0;
    let inactive = 0;
    let keluar = 0;
    let masuk = 0;
    for (const c of allComponents) {
      if (isMasterComponentActive(c)) active += 1;
      else inactive += 1;
      if (c.category === "Mutasi Keluar") keluar += 1;
      else if (c.category === "Mutasi Masuk") masuk += 1;
    }
    return {
      total: allComponents.length,
      active,
      inactive,
      keluar,
      masuk,
    };
  }, [allComponents]);

  const filteredComponents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allComponents.filter((comp) => {
      const isAct = isMasterComponentActive(comp);
      if (filterMode === "active" && !isAct) return false;
      if (filterMode === "inactive" && isAct) return false;
      if (filterMode === "Mutasi Keluar" && comp.category !== "Mutasi Keluar") return false;
      if (filterMode === "Mutasi Masuk" && comp.category !== "Mutasi Masuk") return false;
      if (q) {
        const hay = `${comp.name || comp.namaItem || ""} ${comp.category || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allComponents, filterMode, searchQuery]);

  useEffect(() => {
    if (!open) {
      setActionError(null);
      setConfirmTarget(null);
    }
  }, [open]);

  const handleConfirmStatusChange = async () => {
    if (!confirmTarget || !canManage) return;
    const { component, nextActive } = confirmTarget;
    if (submittingId || store.isUpdatingComponentStatus(component.id)) return;

    setSubmittingId(component.id);
    setActionError(null);
    try {
      const updated = await store.updateMasterComponentStatus(component.id, nextActive);
      setConfirmTarget(null);
      onStatusChanged?.(updated);
      toast.success(
        nextActive
          ? `Komponen "${updated.name || updated.namaItem}" berhasil diaktifkan kembali.`
          : `Komponen "${updated.name || updated.namaItem}" berhasil dinonaktifkan.`
      );
    } catch (err: any) {
      const msg = err?.message || "Gagal memperbarui status komponen.";
      setActionError(msg);
      toast.error(msg);
      setConfirmTarget(null);
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-3xl w-[calc(100vw-1.5rem)] max-h-[88dvh] flex flex-col p-0 gap-0 bg-card border-border overflow-hidden">
          <DialogHeader className="px-4 sm:px-6 pt-4 sm:pt-5 pb-3.5 border-b border-border shrink-0 text-left">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pr-6">
              <div>
                <DialogTitle className="text-base font-semibold text-foreground">
                  Konfigurasi Komponen
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Kelola status aktif atau nonaktif komponen tarif Samsat tanpa menghapus nominal tarif maupun data transaksi historis.
                </DialogDescription>
              </div>
              {!canManage && (
                <Badge variant="outline" className="text-xs text-muted-foreground gap-1 w-fit shrink-0">
                  <Lock className="w-3 h-3" />
                  <span>Hanya Baca</span>
                </Badge>
              )}
            </div>

            {/* Live Summary Counts */}
            <div className="grid grid-cols-3 gap-2 pt-3">
              <div className="rounded-lg border border-border bg-muted/30 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">Total Komponen</p>
                <p className="text-sm font-semibold text-foreground tabular-nums">
                  {counts.total}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">Aktif</p>
                <p className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {counts.active}
                </p>
              </div>
              <div className="rounded-lg border border-border bg-muted/30 px-3 py-2">
                <p className="text-[11px] text-muted-foreground">Nonaktif</p>
                <p className="text-sm font-semibold text-muted-foreground tabular-nums">
                  {counts.inactive}
                </p>
              </div>
            </div>
          </DialogHeader>

          {/* Search & Filter Pills */}
          <div className="px-4 sm:px-6 py-3 border-b border-border bg-muted/20 space-y-2.5 shrink-0">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="text"
                inputSize="sm"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama komponen..."
                aria-label="Cari komponen tarif"
                className="pl-8 pr-7 text-xs w-full"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Hapus pencarian komponen"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div
              role="tablist"
              aria-label="Filter komponen"
              className="flex items-center flex-wrap gap-1.5"
            >
              {(
                [
                  { id: "all", label: `Semua (${counts.total})` },
                  { id: "active", label: `Aktif (${counts.active})` },
                  { id: "inactive", label: `Nonaktif (${counts.inactive})` },
                  { id: "Mutasi Keluar", label: `Mutasi Keluar (${counts.keluar})` },
                  { id: "Mutasi Masuk", label: `Mutasi Masuk (${counts.masuk})` },
                ] as const
              ).map((tab) => {
                const isSelected = filterMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setFilterMode(tab.id)}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer tabular-nums border",
                      isSelected
                        ? "bg-card text-primary border-primary/30 shadow-2xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/50 border-transparent"
                    )}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {actionError && (
            <div
              role="alert"
              className="mx-4 sm:mx-6 mt-3 px-3 py-2 rounded-lg border border-destructive/40 bg-destructive/10 flex items-center gap-2 text-xs text-destructive shrink-0"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}

          {/* Component List */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-border/60">
            <div className="hidden sm:grid sm:grid-cols-12 gap-3 px-6 py-2 bg-muted/40 text-[11px] font-semibold text-muted-foreground border-b border-border sticky top-0 z-10">
              <div className="col-span-5">Nama Komponen</div>
              <div className="col-span-3">Kategori</div>
              <div className="col-span-2 text-center">Status</div>
              <div className="col-span-2 text-right">Aksi</div>
            </div>

            {filteredComponents.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <p className="text-sm font-medium text-foreground">
                  Komponen tidak ditemukan
                </p>
                <p className="text-xs text-muted-foreground">
                  Ubah kata kunci pencarian atau pilih filter lain.
                </p>
                {(searchQuery || filterMode !== "all") && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setSearchQuery("");
                      setFilterMode("all");
                    }}
                  >
                    Reset Filter
                  </Button>
                )}
              </div>
            ) : (
              filteredComponents.map((comp) => {
                const active = isMasterComponentActive(comp);
                const isBusy =
                  submittingId === comp.id || store.isUpdatingComponentStatus(comp.id);

                return (
                  <div
                    key={comp.id}
                    data-config-component-id={comp.id}
                    className="px-4 sm:px-6 py-3 flex flex-col sm:grid sm:grid-cols-12 sm:items-center gap-2 sm:gap-3 hover:bg-muted/20 transition-colors"
                  >
                    <div className="sm:col-span-5 min-w-0">
                      <p className="text-[13px] font-medium text-foreground break-words">
                        {comp.name || comp.namaItem}
                      </p>
                    </div>

                    <div className="sm:col-span-3 min-w-0">
                      <span className="text-xs text-muted-foreground">
                        {comp.category}
                      </span>
                    </div>

                    <div className="sm:col-span-2 flex items-center sm:justify-center">
                      {active ? (
                        <Badge
                          variant="secondary"
                          className="text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 px-2 py-0"
                        >
                          Aktif
                        </Badge>
                      ) : (
                        <Badge
                          variant="secondary"
                          className="text-[11px] font-medium bg-muted text-muted-foreground border border-border px-2 py-0"
                        >
                          Nonaktif
                        </Badge>
                      )}
                    </div>

                    <div className="sm:col-span-2 flex items-center justify-end">
                      {!canManage ? (
                        <span className="text-[11px] text-muted-foreground">
                          Hanya Baca
                        </span>
                      ) : active ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={Boolean(submittingId) || isBusy}
                          loading={isBusy}
                          onClick={() =>
                            setConfirmTarget({ component: comp, nextActive: false })
                          }
                          className="text-xs"
                        >
                          {!isBusy && <PowerOff className="w-3.5 h-3.5" />}
                          <span>Nonaktifkan</span>
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="default"
                          disabled={Boolean(submittingId) || isBusy}
                          loading={isBusy}
                          onClick={() =>
                            setConfirmTarget({ component: comp, nextActive: true })
                          }
                          className="text-xs"
                        >
                          {!isBusy && <Power className="w-3.5 h-3.5" />}
                          <span>Aktifkan</span>
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* COMPONENT STATUS CONFIRMATION DIALOG */}
      <AlertDialog
        open={Boolean(confirmTarget)}
        onOpenChange={(isOpen) => {
          if (!isOpen && !submittingId) setConfirmTarget(null);
        }}
      >
        <AlertDialogContent className="border-border sm:max-w-md bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold text-foreground">
              {confirmTarget?.nextActive
                ? "Aktifkan Komponen?"
                : "Nonaktifkan Komponen?"}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              {confirmTarget?.nextActive
                ? "Komponen ini akan tersedia kembali dalam pengelolaan tarif dan transaksi baru."
                : "Komponen ini tidak akan ditampilkan dalam pengelolaan tarif aktif dan tidak akan tersedia untuk transaksi baru. Tarif yang tersimpan dan data transaksi historis tetap dipertahankan."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={Boolean(submittingId)}>
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={Boolean(submittingId)}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmStatusChange();
              }}
              className={cn(
                confirmTarget?.nextActive
                  ? "bg-primary hover:bg-primary-hover text-primary-foreground"
                  : "bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              )}
            >
              {submittingId
                ? "Memproses..."
                : confirmTarget?.nextActive
                  ? "Ya, Aktifkan"
                  : "Ya, Nonaktifkan"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
