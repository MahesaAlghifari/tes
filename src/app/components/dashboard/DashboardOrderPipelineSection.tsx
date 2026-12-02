import { useMemo, useState } from "react";
import { AlertCircle, ArrowUpRight, CheckCircle2, Clock } from "lucide-react";
import { Card } from "../ui/card";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  DashboardCapabilities,
  DashboardOrderPipelineResult,
} from "../../data/dashboardAdapter";
import { StageName } from "../../../domain/order/types";

interface DashboardOrderPipelineSectionProps {
  pipeline: DashboardOrderPipelineResult;
  capabilities: DashboardCapabilities;
  onNavigate: (path: string) => void;
}

export function DashboardOrderPipelineSection({
  pipeline,
  capabilities,
  onNavigate,
}: DashboardOrderPipelineSectionProps) {
  const [selectedStage, setSelectedStage] = useState<StageName | "ALL_ATTENTION">("ALL_ATTENTION");

  const displayedOrders = useMemo(() => {
    if (selectedStage === "ALL_ATTENTION") {
      return pipeline.attentionOrders.slice(0, 4).map((item) => ({
        orderNo: item.orderNo,
        customer: item.customer,
        nopol: item.nopol,
        layanan: item.layanan,
        stage: item.stage,
        messenger: item.messenger,
        reasons: item.reasons,
        severity: item.severity,
        deadlineLabel: item.deadlineLabel,
      }));
    }

    const stageObj = pipeline.stages.find((s) => s.stage === selectedStage);
    if (!stageObj) return [];
    const attentionByOrder = new Map(
      pipeline.attentionOrders.map((a) => [a.orderNo, a])
    );
    return stageObj.orders.slice(0, 4).map((o) => {
      const att = attentionByOrder.get(o.orderNo);
      return {
        orderNo: o.orderNo,
        customer: o.customer || "-",
        nopol: o.nopol || "-",
        layanan: o.layanan || "-",
        stage: stageObj.stage,
        messenger: o.messenger || "Belum Ditugaskan",
        reasons: att?.reasons || [],
        severity: att?.severity || ("info" as const),
        deadlineLabel: att?.deadlineLabel,
      };
    });
  }, [selectedStage, pipeline]);

  return (
    <Card
      aria-label="Alur Tahap Berkas"
      className="p-4 sm:p-5 rounded-xl border border-border bg-card shadow-none flex flex-col justify-between gap-3.5 h-full min-w-0"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-[15px] sm:text-[16px] font-semibold text-foreground tracking-tight">
              Alur Tahap Berkas
            </h2>
            <Badge variant="outline" preserveCase className="typography-mono-num">
              {pipeline.totalActiveCount} Berkas Aktif
            </Badge>
            {pipeline.lateCount > 0 ? (
              <Badge variant="danger" preserveCase className="typography-mono-num">
                {pipeline.lateCount} Terlambat
              </Badge>
            ) : null}
            {pipeline.stuckCount > 0 ? (
              <Badge variant="warning" preserveCase className="typography-mono-num">
                {pipeline.stuckCount} Tertahan
              </Badge>
            ) : null}
          </div>
          <p className="text-[12.5px] text-muted-foreground">
            Klik tahap untuk meninjau berkas, status keterlambatan, dan tindak lanjut.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant={selectedStage === "ALL_ATTENTION" ? "secondary" : "ghost"}
            size="sm"
            onClick={() => setSelectedStage("ALL_ATTENTION")}
            className="h-8 text-xs"
          >
            Perlu Perhatian ({pipeline.totalAttentionCount})
          </Button>
          {capabilities.canViewOrderTracking ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onNavigate("/order/tracking")}
              className="h-8 text-xs gap-1"
            >
              <span>Buka Tracking</span>
              <ArrowUpRight className="size-3.5" aria-hidden="true" />
            </Button>
          ) : null}
        </div>
      </div>

      {/* 8-Step Compact Stage Pipeline */}
      <div
        role="tablist"
        aria-label="Tahap proses order"
        className="grid grid-cols-2 sm:grid-cols-4 gap-2"
      >
        {pipeline.stages.map((s) => {
          const isSelected = selectedStage === s.stage;
          const hasLate = s.lateCount > 0;
          const hasAttention = s.attentionCount > 0;

          return (
            <button
              key={s.stage}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setSelectedStage(s.stage)}
              className={`text-left p-3 rounded-lg border transition-colors focus-ring flex flex-col justify-between gap-2 min-w-0 ${
                isSelected
                  ? "border-[var(--primary)] bg-[var(--primary-subtle)]/60"
                  : hasLate
                  ? "border-[var(--color-danger-border)] bg-background hover:bg-muted/40"
                  : hasAttention
                  ? "border-[var(--color-warning-border)] bg-background hover:bg-muted/40"
                  : "border-border bg-background hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 w-full">
                <span className="text-[11px] font-medium text-muted-foreground typography-mono-num">
                  Tahap {s.step}
                </span>
                {hasLate ? (
                  <AlertCircle
                    className="size-3.5 shrink-0"
                    style={{ color: "var(--color-danger)" }}
                    aria-label={`${s.lateCount} terlambat`}
                  />
                ) : hasAttention ? (
                  <Clock
                    className="size-3.5 shrink-0"
                    style={{ color: "var(--color-warning)" }}
                    aria-label={`${s.attentionCount} butuh tindakan`}
                  />
                ) : null}
              </div>

              <div>
                <p className="text-lg font-semibold text-foreground typography-mono-num leading-none">
                  {s.count}
                </p>
                <p className="text-[11.5px] font-medium text-foreground/90 mt-1.5 leading-snug line-clamp-2">
                  {s.stage}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Selected Stage / Attention Preview Strip */}
      <div className="pt-2 border-t border-border-subtle">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <p className="text-xs font-medium text-muted-foreground">
            {selectedStage === "ALL_ATTENTION"
              ? "Berkas Membutuhkan Perhatian"
              : `Daftar Berkas — ${selectedStage}`}
          </p>
          {capabilities.canViewBuatOrder && pipeline.totalActiveCount === 0 ? (
            <button
              type="button"
              onClick={() => onNavigate("/order/buat")}
              className="text-xs font-medium text-[var(--primary)] hover:underline focus-ring rounded-xs"
            >
              + Buat Order Baru
            </button>
          ) : null}
        </div>

        {displayedOrders.length === 0 ? (
          <div className="py-5 px-4 rounded-lg border border-dashed border-border bg-muted/15 flex items-center justify-center gap-2 text-center">
            <CheckCircle2
              className="size-4 shrink-0"
              style={{ color: "var(--color-success)" }}
              aria-hidden="true"
            />
            <p className="text-xs text-muted-foreground">
              {selectedStage === "ALL_ATTENTION"
                ? "Tidak ada berkas terlambat, tertahan, atau menunggu penugasan saat ini."
                : `Belum ada berkas aktif pada tahap ${selectedStage}.`}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {displayedOrders.map((item) => (
              <div
                key={`${item.stage}-${item.orderNo}`}
                className="p-3 rounded-lg border border-border bg-background/50 flex flex-col justify-between gap-2 min-w-0"
              >
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground typography-mono-num truncate">
                      {item.orderNo} · {item.nopol}
                    </p>
                    <p className="text-xs text-muted-foreground truncate mt-0.5">
                      {item.customer} — {item.layanan}
                    </p>
                  </div>
                  <Badge
                    variant={
                      item.severity === "danger"
                        ? "danger"
                        : item.severity === "warning"
                        ? "warning"
                        : "info"
                    }
                    preserveCase
                  >
                    {item.reasons[0] || item.stage}
                  </Badge>
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground pt-1 border-t border-border-subtle">
                  <span className="truncate">
                    {item.stage} · {item.messenger}
                    {item.deadlineLabel ? ` · Target ${item.deadlineLabel}` : ""}
                  </span>
                  {capabilities.canViewOrderTracking ? (
                    <button
                      type="button"
                      onClick={() => onNavigate("/order/tracking")}
                      className="font-medium text-[var(--primary)] hover:underline shrink-0 focus-ring rounded-xs"
                    >
                      Tinjau
                    </button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}
