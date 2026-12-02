import { ArrowUpRight, PieChart as PieIcon } from "lucide-react";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Card } from "../ui/card";
import {
  DashboardCapabilities,
  DashboardServiceDistributionResult,
} from "../../data/dashboardAdapter";

interface DashboardServiceDistributionSectionProps {
  distribution: DashboardServiceDistributionResult;
  capabilities: DashboardCapabilities;
  isClientMounted: boolean;
  prefersReducedMotion: boolean;
  onNavigate: (path: string) => void;
}

function DonutTooltipContent(props: {
  active?: boolean;
  payload?: Array<{
    payload?: {
      label?: string;
      count?: number;
      percentage?: number;
      color?: string;
    };
  }>;
}) {
  const { active, payload } = props;
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-lg border border-border bg-card/95 backdrop-blur-xs px-3 py-2 shadow-xs text-[12px] min-w-[175px]">
      <div className="flex items-center gap-1.5 pb-1 mb-1 border-b border-border-subtle font-medium text-foreground">
        <span
          className="size-2 rounded-full shrink-0"
          style={{ backgroundColor: item.color || "var(--primary)" }}
        />
        <span className="truncate">{item.label}</span>
      </div>
      <div className="flex items-center justify-between gap-4 tabular-nums">
        <span className="text-muted-foreground">{item.count ?? 0} berkas</span>
        <span className="font-semibold text-foreground">{item.percentage ?? 0}%</span>
      </div>
    </div>
  );
}

export function DashboardServiceDistributionSection({
  distribution,
  capabilities,
  isClientMounted,
  prefersReducedMotion,
  onNavigate,
}: DashboardServiceDistributionSectionProps) {
  const nonZeroSlices = distribution.items.filter((item) => item.count > 0);

  const detailHref = capabilities.canViewFinanceProfit
    ? "/finance/profit"
    : capabilities.canViewOrderRekap
    ? "/order/rekap"
    : null;

  return (
    <Card
      aria-label="Total Berkas Layanan"
      className="p-4 sm:p-5 rounded-xl border border-border bg-card shadow-none flex flex-col justify-between gap-3 h-full min-w-0"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[15px] sm:text-[16px] font-semibold text-foreground tracking-tight">
            Total Berkas Layanan
          </h2>
          <p className="text-[12px] text-muted-foreground mt-0.5">
            Distribusi seluruh berkas per jenis pengurusan
          </p>
        </div>

        {detailHref ? (
          <button
            type="button"
            onClick={() => onNavigate(detailHref)}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline focus-ring rounded-xs shrink-0"
          >
            <span>Lihat Detail</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {/* Body */}
      {!distribution.hasTransactions ? (
        <div className="flex-1 min-h-[240px] rounded-lg border border-dashed border-border bg-muted/15 flex flex-col items-center justify-center text-center px-4 py-6">
          <PieIcon className="size-6 text-muted-foreground mb-2" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">Belum ada berkas layanan</p>
          <p className="text-xs text-muted-foreground mt-1 max-w-xs">
            Distribusi persentase akan muncul otomatis setelah ada berkas pada Data Penjualan.
          </p>
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row xl:flex-col 2xl:flex-row items-center gap-4 flex-1 min-w-0">
          {/* Donut + Centered Total */}
          <div className="relative h-[185px] sm:h-[200px] w-full sm:w-[195px] xl:w-full 2xl:w-[195px] shrink-0 min-w-0">
            <div
              className="absolute inset-0 z-0 pointer-events-none flex flex-col items-center justify-center text-center"
              aria-hidden="true"
            >
              <span className="text-2xl font-semibold text-foreground typography-mono-num leading-none">
                {distribution.totalBerkas.toLocaleString("id-ID")}
              </span>
              <span className="text-[11px] text-muted-foreground mt-1">Total Berkas</span>
            </div>

            {!isClientMounted ? (
              <div className="h-full w-full rounded-full border-[14px] border-muted/40 mx-auto max-w-[160px] max-h-[160px]" />
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={nonZeroSlices}
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={76}
                    paddingAngle={nonZeroSlices.length > 1 ? 2 : 0}
                    dataKey="count"
                    nameKey="label"
                    stroke="var(--card)"
                    strokeWidth={2}
                    isAnimationActive={!prefersReducedMotion}
                  >
                    {nonZeroSlices.map((slice) => (
                      <Cell key={slice.key} fill={slice.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={<DonutTooltipContent />}
                    wrapperStyle={{ pointerEvents: "none", zIndex: 30 }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* Sorted Legend (largest first, keeps 0-transaction active services visible cleanly) */}
          <ul
            className="w-full flex-1 space-y-1.5 min-w-0 max-h-[225px] overflow-y-auto pr-0.5"
            role="list"
            aria-label="Rincian jumlah berkas per jenis pengurusan"
          >
            {distribution.items.map((item) => (
              <li
                key={item.key}
                className={`flex items-center justify-between gap-2 text-xs py-1 border-b border-border-subtle last:border-b-0 ${
                  item.count === 0 ? "opacity-60" : ""
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="size-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="text-foreground truncate">{item.label}</span>
                </div>
                <span className="typography-mono-num shrink-0 text-right">
                  <strong className="font-semibold text-foreground">{item.count} berkas</strong>{" "}
                  <span className="text-muted-foreground">— {item.percentage}%</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
