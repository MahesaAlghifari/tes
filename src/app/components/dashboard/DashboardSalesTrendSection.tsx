import { useMemo, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "../ui/card";
import { DashboardCapabilities } from "../../data/dashboardAdapter";
import {
  SalesTrendResult,
  ServiceMetricInsights,
} from "../../../domain/finance/profitAnalyticsHelpers";

interface DashboardSalesTrendSectionProps {
  trend: SalesTrendResult;
  insights: ServiceMetricInsights;
  sourceMode: "sales" | "orders";
  capabilities: DashboardCapabilities;
  isClientMounted: boolean;
  prefersReducedMotion: boolean;
  onNavigate: (path: string) => void;
}

function DashboardSalesTrendTooltip(props: {
  active?: boolean;
  payload?: Array<{
    dataKey?: string;
    name?: string;
    value?: number;
    color?: string;
    payload?: { tooltipLabel?: string };
  }>;
}) {
  const { active, payload } = props;
  if (!active || !payload || payload.length === 0) return null;

  const headerLabel = payload[0]?.payload?.tooltipLabel || "";
  const sorted = [...payload].sort((a, b) => Number(b.value ?? 0) - Number(a.value ?? 0));
  const totalInPeriod = sorted.reduce((sum, entry) => sum + Number(entry.value ?? 0), 0);

  return (
    <div className="rounded-lg border border-border bg-card/95 backdrop-blur-xs px-3 py-2.5 shadow-xs text-[12px] min-w-[205px] max-w-[270px]">
      <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-border-subtle">
        <span className="font-medium text-foreground">{headerLabel}</span>
        <span className="typography-mono-num text-[11px] font-semibold text-muted-foreground">
          {totalInPeriod} berkas
        </span>
      </div>
      <div className="space-y-1 max-h-[200px] overflow-hidden">
        {sorted.map((entry) => (
          <div key={String(entry.dataKey || entry.name)} className="flex items-center justify-between gap-2.5">
            <span className="flex items-center gap-1.5 text-muted-foreground min-w-0">
              <span
                className="size-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || "var(--primary)" }}
              />
              <span className="truncate">{entry.name}</span>
            </span>
            <span className="typography-mono-num font-semibold text-foreground shrink-0">
              {Number(entry.value ?? 0)} berkas
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DashboardSalesTrendSection({
  trend,
  insights,
  sourceMode,
  capabilities,
  isClientMounted,
  prefersReducedMotion,
  onNavigate,
}: DashboardSalesTrendSectionProps) {
  const [hiddenKeys, setHiddenKeys] = useState<string[]>([]);

  const visibleSeries = useMemo(
    () => trend.series.filter((s) => !hiddenKeys.includes(s.key)),
    [trend.series, hiddenKeys]
  );

  const toggleSeriesVisibility = (key: string) => {
    setHiddenKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key);
      }
      // Keep at least one series visible when toggling
      if (prev.length >= trend.series.length - 1) {
        return prev;
      }
      return [...prev, key];
    });
  };

  const detailHref = capabilities.canViewFinanceProfit
    ? "/finance/profit"
    : capabilities.canViewOrderRekap
    ? "/order/rekap"
    : null;

  const trendSummaryLine = useMemo(() => {
    const scopeLabel = sourceMode === "sales" ? "Seluruh riwayat Data Penjualan" : "Seluruh riwayat Order";
    if (!trend.hasTransactions) {
      return `${scopeLabel} · Belum ada berkas tercatat.`;
    }
    if (insights.highest && !insights.highest.isAllZeroTie) {
      return `${scopeLabel} · ${trend.totalBerkas.toLocaleString("id-ID")} berkas · Terbanyak: ${insights.highest.lineText}.`;
    }
    return `${scopeLabel} · Total ${trend.totalBerkas.toLocaleString("id-ID")} berkas.`;
  }, [sourceMode, trend.hasTransactions, trend.totalBerkas, insights.highest]);

  return (
    <Card
      aria-label="Tren Penjualan per Jenis Pengurusan"
      className="p-4 sm:p-5 rounded-xl border border-border bg-card shadow-none flex flex-col justify-between gap-3 h-full min-w-0"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-[15px] sm:text-[16px] font-semibold text-foreground tracking-tight">
            Tren Penjualan per Jenis Pengurusan
          </h2>
          <p className="text-[12px] text-muted-foreground leading-snug">
            {trendSummaryLine}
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

      {/* Multi-series Historical Line Chart */}
      <div className="w-full h-[220px] sm:h-[245px] min-w-0">
        {trend.series.length === 0 ? (
          <div className="h-full rounded-lg border border-dashed border-border bg-muted/15 flex flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-medium text-foreground">Belum ada kategori pengurusan aktif</p>
            <p className="text-xs text-muted-foreground mt-1">
              Tambahkan jenis layanan pada Master Data Layanan untuk melihat tren penjualan.
            </p>
          </div>
        ) : !isClientMounted ? (
          <div className="h-full rounded-lg border border-border-subtle bg-muted/20 flex flex-col justify-between p-4 text-xs text-muted-foreground">
            <div className="flex items-center justify-between gap-2">
              <span>Grafik Tren Jumlah Berkas (Semua Riwayat)</span>
              <span className="typography-mono-num">{trend.totalBerkas} berkas</span>
            </div>
            <div className="border-b border-border w-full" />
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={trend.points} margin={{ top: 8, right: 10, left: 0, bottom: 2 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" strokeOpacity={0.75} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11.5, fill: "var(--muted-foreground)" }}
                tickLine={false}
                axisLine={{ stroke: "var(--border)" }}
                minTickGap={22}
                padding={{ left: 8, right: 8 }}
              />
              <YAxis
                allowDecimals={false}
                domain={[0, (max: number) => Math.max(max, 4)]}
                width={32}
                tick={{ fontSize: 11.5, fill: "var(--muted-foreground)" }}
                tickLine={false}
                axisLine={false}
              />
              <ReferenceLine y={0} stroke="var(--border)" strokeWidth={1} />
              <Tooltip
                content={<DashboardSalesTrendTooltip />}
                allowEscapeViewBox={{ x: false, y: true }}
                wrapperStyle={{ pointerEvents: "none", zIndex: 30 }}
                cursor={{ stroke: "var(--border)", strokeWidth: 1, strokeDasharray: "3 3" }}
              />
              {visibleSeries.map((s) => (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  name={s.label}
                  stroke={s.color}
                  strokeWidth={2}
                  dot={trend.points.length <= 24 ? { r: 2.5, strokeWidth: 1.5, fill: "var(--card)" } : false}
                  activeDot={{ r: 4.5, strokeWidth: 2, fill: s.color }}
                  isAnimationActive={!prefersReducedMotion}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Compact Show/Hide Interactive Legend */}
      {trend.series.length > 0 ? (
        <div
          className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border-subtle"
          aria-label="Legenda tampil atau sembunyikan seri jenis pengurusan"
        >
          {trend.series.map((s) => {
            const isHidden = hiddenKeys.includes(s.key);
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={!isHidden}
                onClick={() => toggleSeriesVisibility(s.key)}
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] border transition-colors focus-ring ${
                  !isHidden
                    ? "border-border bg-muted/30 text-foreground"
                    : "border-transparent bg-transparent text-muted-foreground opacity-45 hover:opacity-80 line-through"
                }`}
              >
                <span
                  className="size-2 rounded-full shrink-0"
                  style={{ backgroundColor: s.color }}
                  aria-hidden="true"
                />
                <span className="truncate max-w-[130px]">{s.label}</span>
                <span className="typography-mono-num text-[10.5px] font-semibold text-muted-foreground">
                  {s.totalBerkas}
                </span>
              </button>
            );
          })}
          {hiddenKeys.length > 0 ? (
            <button
              type="button"
              onClick={() => setHiddenKeys([])}
              className="text-[11px] font-medium text-[var(--primary)] hover:underline px-1.5 py-0.5 focus-ring rounded-xs"
            >
              Tampilkan Semua
            </button>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
