import React from "react";
import { PanelRightClose, PanelRightOpen, X } from "lucide-react";
import { cn } from "../ui/utils";
import { Button } from "../ui/button";
import { ServiceFeeInputVisibilityConfig } from "../../../domain/estimation/types";
import { formatRp } from "./workspaceHelpers";

export interface PreviewLineItem {
  id: string;
  name: string;
  amount: number;
}

export interface EstimationLivePreviewSidebarProps {
  open: boolean;
  onToggle: () => void;
  onClose: () => void;
  serviceName: string;
  wilayahName: string;
  r2Total: number;
  r4Total: number;
  r2ActiveCount: number;
  r4ActiveCount: number;
  r2BreakdownTotalCount?: number;
  r4BreakdownTotalCount?: number;
  r2Items?: PreviewLineItem[];
  r4Items?: PreviewLineItem[];
  tarifJasaR2: number;
  tarifJasaR4: number;
  jasaR2Enabled?: boolean;
  jasaR4Enabled?: boolean;
  biayaAntarSaja: number;
  biayaJemputSaja: number;
  biayaAntarJemput: number;
  antarJemputEnabled?: boolean;
  feeVisibility?: ServiceFeeInputVisibilityConfig;
  hasUnsavedDraft?: boolean;
  dirtyCategoryLabels?: string[];
}

export const EstimationLivePreviewSidebar: React.FC<EstimationLivePreviewSidebarProps> = ({
  open,
  onToggle,
  onClose,
  serviceName,
  wilayahName,
  r2Total,
  r4Total,
  r2ActiveCount,
  r4ActiveCount,
  r2BreakdownTotalCount,
  r4BreakdownTotalCount,
  r2Items = [],
  r4Items = [],
  tarifJasaR2,
  tarifJasaR4,
  jasaR2Enabled = true,
  jasaR4Enabled = true,
  biayaAntarSaja,
  biayaJemputSaja,
  biayaAntarJemput,
  antarJemputEnabled = true,
  feeVisibility,
  hasUnsavedDraft = false,
  dirtyCategoryLabels = [],
}) => {
  const [previewVeh, setPreviewVeh] = React.useState<"r2" | "r4">("r2");
  const showJasa = feeVisibility?.tarifJasaShowInForm !== false;
  const showAntar = feeVisibility?.antarSajaShowInForm !== false;
  const showJemput = feeVisibility?.jemputSajaShowInForm !== false;
  const showAj = feeVisibility?.antarJemputShowInForm !== false;

  const activeItems = previewVeh === "r2" ? r2Items : r4Items;
  const shownCount = previewVeh === "r2" ? r2ActiveCount : r4ActiveCount;
  const totalRuleCount = previewVeh === "r2" ? r2BreakdownTotalCount : r4BreakdownTotalCount;

  return (
    <>
      {open && (
        <div
          id="live-preview-backdrop"
          onClick={onClose}
          className="absolute inset-0 right-10 z-20 bg-black/30 lg:hidden"
        />
      )}

      {/* Side Panel (Docked side-by-side on lg+; overlay drawer within workspace body on < lg without covering header or category nav) */}
      {open && (
        <aside
          id="live-preview-panel"
          data-open="true"
          className={cn(
            "bg-card border-l border-border/80 shrink-0 h-full overflow-y-auto overscroll-contain",
            "absolute top-0 bottom-0 right-10 z-30 w-[276px] max-w-[calc(100%-2.5rem)] shadow-2xl",
            "lg:static lg:z-auto lg:shadow-none lg:w-[264px] xl:w-[278px]"
          )}
        >
          <div className="p-3.5 space-y-3 w-full">
            <div className="flex items-start justify-between gap-2 pb-2.5 border-b border-border/70">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-foreground">Live Preview</h3>
                <p className="text-[11px] text-muted-foreground truncate">
                  {serviceName} · {wilayahName}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                id="btn-close-preview-panel"
                onClick={onClose}
                aria-label="Tutup Live Preview"
                title="Tutup Live Preview"
                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            </div>

            {hasUnsavedDraft && (
              <div
                id="live-preview-draft-indicator"
                role="status"
                className="px-2.5 py-1.5 rounded-md border border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] leading-snug"
              >
                <span className="font-medium block">Menampilkan draft belum disimpan</span>
                {dirtyCategoryLabels.length > 0 && (
                  <span className="text-[10.5px] opacity-90">
                    Perubahan aktif: {dirtyCategoryLabels.join(", ")}
                  </span>
                )}
              </div>
            )}

            {/* Estimasi R2 & R4 Live Totals */}
            <div className="space-y-2">
              <div className="p-2.5 rounded-md border border-border/80 bg-muted/30 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-foreground">Motor R2</div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    {r2ActiveCount} rincian · {wilayahName}
                  </div>
                </div>
                <span
                  id="preview-r2-total"
                  className="text-sm font-bold text-primary tabular-nums shrink-0 whitespace-nowrap"
                >
                  {formatRp(r2Total)}
                </span>
              </div>

              <div className="p-2.5 rounded-md border border-border/80 bg-muted/30 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-foreground">Mobil R4</div>
                  <div className="text-[11px] text-muted-foreground truncate">
                    {r4ActiveCount} rincian · {wilayahName}
                  </div>
                </div>
                <span
                  id="preview-r4-total"
                  className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums shrink-0 whitespace-nowrap"
                >
                  {formatRp(r4Total)}
                </span>
              </div>
            </div>

            {/* Itemized R2 | R4 Breakdown */}
            <div className="p-2.5 rounded-md border border-border/80 bg-background/70 space-y-2">
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-border/60">
                <span className="text-[11px] font-semibold text-foreground">
                  Rincian ({previewVeh.toUpperCase()})
                </span>
                <div className="inline-flex items-center gap-1 rounded bg-muted p-0.5">
                  <button
                    type="button"
                    data-preview-veh="r2"
                    onClick={() => setPreviewVeh("r2")}
                    className={cn(
                      "px-1.5 py-0.5 rounded text-[10.5px] font-medium cursor-pointer transition-colors",
                      previewVeh === "r2"
                        ? "bg-card text-primary shadow-2xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    R2
                  </button>
                  <button
                    type="button"
                    data-preview-veh="r4"
                    onClick={() => setPreviewVeh("r4")}
                    className={cn(
                      "px-1.5 py-0.5 rounded text-[10.5px] font-medium cursor-pointer transition-colors",
                      previewVeh === "r4"
                        ? "bg-card text-primary shadow-2xs font-semibold"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    R4
                  </button>
                </div>
              </div>

              {activeItems.length > 0 && (
                <div className="space-y-1 text-[11.5px]">
                  {activeItems.map((it) => (
                    <div key={it.id} className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground truncate">{it.name}</span>
                      <span className="font-medium tabular-nums text-foreground whitespace-nowrap shrink-0">
                        {formatRp(it.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-border/60 text-[11px]">
                <span className="text-muted-foreground">Rincian Tampil</span>
                <span className="font-semibold tabular-nums text-foreground">
                  {totalRuleCount ? `${shownCount}/${totalRuleCount}` : shownCount}
                </span>
              </div>
            </div>

            {/* Tarif Jasa & Operasional Preview */}
            <div className="p-2.5 rounded-md border border-border/80 bg-background/70 space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground pb-1 border-b border-border/60 truncate">
                Tarif Jasa &amp; Operasional ({wilayahName})
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground whitespace-nowrap">Tarif Jasa</span>
                <span id="preview-tj-jasa" className="font-medium tabular-nums text-foreground text-right whitespace-nowrap">
                  {!showJasa
                    ? "Sembunyi (Form)"
                    : `${jasaR2Enabled ? formatRp(tarifJasaR2) : "Nonaktif"} / ${jasaR4Enabled ? formatRp(tarifJasaR4) : "Nonaktif"}`}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">Antar Saja</span>
                <span className="font-medium tabular-nums text-foreground whitespace-nowrap">
                  {!antarJemputEnabled ? "Nonaktif (Tarif)" : showAntar ? formatRp(biayaAntarSaja) : "Sembunyi (Form)"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">Jemput Saja</span>
                <span className="font-medium tabular-nums text-foreground whitespace-nowrap">
                  {!antarJemputEnabled ? "Nonaktif (Tarif)" : showJemput ? formatRp(biayaJemputSaja) : "Sembunyi (Form)"}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">Antar Jemput</span>
                <span className="font-medium tabular-nums text-foreground whitespace-nowrap">
                  {!antarJemputEnabled ? "Nonaktif (Tarif)" : showAj ? formatRp(biayaAntarJemput) : "Sembunyi (Form)"}
                </span>
              </div>
            </div>
          </div>
        </aside>
      )}

      {/* Slim Right Icon Rail (Fixed, always accessible, opens/closes Live Preview without shrinking header or category nav) */}
      <div
        id="live-preview-rail"
        className="w-10 lg:w-11 shrink-0 border-l border-border/80 bg-card flex flex-col items-center py-2.5 gap-2.5 z-30"
      >
        <Button
          type="button"
          variant={open ? "secondary" : "ghost"}
          size="sm"
          id="btn-toggle-preview"
          aria-controls="live-preview-panel"
          aria-expanded={open}
          aria-label={open ? "Tutup Live Preview" : "Buka Live Preview"}
          title={
            hasUnsavedDraft
              ? `${open ? "Tutup" : "Buka"} Live Preview (Draft belum disimpan)`
              : open
                ? "Tutup Live Preview"
                : "Buka Live Preview"
          }
          onClick={onToggle}
          className={cn(
            "relative h-8 w-8 p-0 shrink-0",
            open && "text-primary bg-primary/10 hover:bg-primary/15"
          )}
        >
          {open ? (
            <PanelRightClose className="w-4 h-4" />
          ) : (
            <PanelRightOpen className="w-4 h-4" />
          )}
          {hasUnsavedDraft && (
            <span
              data-preview-dirty-dot="true"
              className="absolute top-1 right-1 w-2 h-2 rounded-full bg-amber-500 ring-2 ring-card"
            />
          )}
        </Button>

        <span className="hidden lg:block text-[10px] font-medium text-muted-foreground tracking-wider [writing-mode:vertical-rl] rotate-180 select-none">
          Preview
        </span>
      </div>
    </>
  );
};
