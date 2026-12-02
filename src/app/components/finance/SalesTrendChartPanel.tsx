import { useEffect, useMemo, useState } from "react";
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
import { AlertCircle, Loader2, RefreshCw, TrendingDown, TrendingUp } from "lucide-react";
import { Card } from "../ui/card";
import { Button } from "../ui/button";
import {
  PROFIT_CHART_METRIC_OPTIONS,
  ProfitChartMetric,
  SalesTrendResult,
  ServiceMetricInsights,
  ServiceMetricRankGroup,
  formatChartMetricAxisTick,
  formatChartMetricValue,
  isCurrencyChartMetric,
} from "../../../domain/finance/profitAnalyticsHelpers";

interface SalesTrendChartPanelProps {
  trend: SalesTrendResult;
  insights: ServiceMetricInsights;
  metric: ProfitChartMetric;
  onMetricChange: (next: ProfitChartMetric) => void;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
  periodLabel: string;
}

function getMetricSubtitle(metric: ProfitChartMetric, periodLabel: string): string {
  switch (metric) {
    case "total_pemasukan":
      return `Total pemasukan per jenis pengurusan (${periodLabel}).`;
    case "total_pengeluaran":
      return `Total pengeluaran per jenis pengurusan (${periodLabel}).`;
    case "total_profit":
      return `Total profit bersih per jenis pengurusan (${periodLabel}).`;
    case "jumlah_berkas":
    default:
      return `Jumlah berkas per jenis pengurusan (${periodLabel}).`;
  }
}

function getInsightCaption(
  group: ServiceMetricRankGroup,
  insights: ServiceMetricInsights,
  kind: "highest" | "lowest"
): string | null {
  if (group.isAllZeroTie) {
    return "Belum ada transaksi pada periode terpilih";
  }

  const parts: string[] = [];
  if (group.services.length > 1) {
    parts.push(
      `${group.services.length} layanan memiliki nilai ${
        kind === "highest" ? "tertinggi" : "terendah"
      } yang sama.`
    );
  }
  if (insights.zeroTransactionServicesCount > 0) {
    parts.push(
      `Dari layanan bertransaksi (${insights.zeroTransactionServicesCount} layanan aktif lainnya ${insights.zeroValueLabel}).`
    );
  }

  return parts.length > 0 ? parts.join(" ") : null;
}

function TrendTooltipContent(props: {
  metric: ProfitChartMetric;
  active?: boolean;
  payload?: Array<{
    dataKey?: string;
    name?: string;
    value?: number;
    color?: string;
    payload?: { tooltipLabel?: string };
  }>;
}) {
  const { metric, active, payload } = props;
  if (!active || !payload || payload.length === 0) return null;

  const headerLabel = payload[0]?.payload?.tooltipLabel || "";
  const sortedItems = [...payload].sort(
    (a, b) => Number(b.value ?? 0) - Number(a.value ?? 0)
  );
  const totalInPeriod = sortedItems.reduce((sum, entry) => sum + Number(entry.value ?? 0), 0);

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs px-3 py-2 shadow-sm text-[12px] min-w-[205px] max-w-[280px]">
      <div className="flex items-center justify-between gap-3 pb-1.5 mb-1.5 border-b border-slate-200/70 dark:border-slate-700/70">
        <span className="font-medium text-slate-800 dark:text-slate-100">{headerLabel}</span>
        <span className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums">
          {formatChartMetricValue(totalInPeriod, metric)}
        </span>
      </div>
      <div className="space-y-1 max-h-[200px] overflow-hidden">
        {sortedItems.map((entry) => (
          <div
            key={String(entry.dataKey || entry.name)}
            className="flex items-center justify-between gap-2.5"
          >
            <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300 min-w-0 font-normal">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: entry.color || "#2563eb" }}
              />
              <span className="truncate">{entry.name}</span>
            </span>
            <span className="font-mono text-[12px] font-medium text-slate-800 dark:text-slate-100 tabular-nums shrink-0">
              {formatChartMetricValue(Number(entry.value ?? 0), metric)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SalesTrendChartPanel({
  trend,
  insights,
  metric,
  onMetricChange,
  isLoading,
  error,
  onRetry,
  periodLabel,
}: SalesTrendChartPanelProps) {
  const [isClientMounted, setIsClientMounted] = useState(false);

  useEffect(() => {
    setIsClientMounted(true);
  }, []);

  const hasNegativeValues = useMemo(() => {
    for (const pt of trend.points) {
      for (const s of trend.series) {
        if (Number(pt[s.key] ?? 0) < 0) return true;
      }
    }
    return false;
  }, [trend.points, trend.series]);

  const isCurrency = isCurrencyChartMetric(metric);
  const zeroBaselineText = formatChartMetricValue(0, metric);

  const renderChartBody = () => {
    if (isLoading) {
      return (
        <div className="h-[290px] sm:h-[340px] flex flex-col items-center justify-center gap-2.5 rounded-lg border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 text-slate-500 dark:text-slate-400 text-[13px] font-normal">
          <Loader2 className="w-5 h-5 animate-spin text-slate-500" />
          <span>Memuat grafik tren penjualan per jenis pengurusan...</span>
        </div>
      );
    }

    if (error) {
      return (
        <div
          role="alert"
          className="h-[280px] sm:h-[320px] flex flex-col items-center justify-center gap-3 rounded-lg border border-rose-200 dark:border-rose-900/50 bg-rose-50/50 dark:bg-rose-950/20 px-4 text-center"
        >
          <div className="inline-flex items-center gap-2 text-[13px] font-medium text-rose-700 dark:text-rose-400">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Gagal Memuat Grafik Tren Penjualan</span>
          </div>
          <p className="text-[12.5px] font-normal text-slate-500 dark:text-slate-400 max-w-md">
            {error}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRetry}
            className="h-8 text-[13px] font-medium gap-1.5 border-slate-200 dark:border-slate-700"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Muat Ulang Data</span>
          </Button>
        </div>
      );
    }

    const singleZeroPointBaselineColor =
      trend.points.length === 1 && !trend.hasNonZeroValues && trend.series.length > 0
        ? trend.series[trend.series.length - 1].color
        : null;

    return (
      <div className="space-y-2">
        <div className="w-full h-[290px] sm:h-[340px] lg:h-[360px] min-w-0">
          {isClientMounted ? (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={trend.points}
                margin={{ top: 10, right: 12, left: 2, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="var(--border)"
                  strokeOpacity={0.7}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                  tickLine={false}
                  axisLine={{ stroke: "var(--border)" }}
                  minTickGap={24}
                  padding={{ left: 10, right: 10 }}
                />
                <YAxis
                  allowDecimals={false}
                  domain={[
                    (dataMin: number) => (dataMin < 0 ? dataMin : 0),
                    (dataMax: number) =>
                      dataMax <= 0
                        ? hasNegativeValues
                          ? 0
                          : isCurrency
                            ? 100_000
                            : 4
                        : isCurrency
                          ? dataMax
                          : Math.max(dataMax, 4),
                  ]}
                  width={isCurrency ? 76 : 38}
                  tickFormatter={(value: number) => formatChartMetricAxisTick(value, metric)}
                  tick={{ fontSize: 12, fill: "var(--muted-foreground)" }}
                  tickLine={false}
                  axisLine={false}
                />
                <ReferenceLine y={0} stroke="var(--border)" strokeWidth={1} />
                {singleZeroPointBaselineColor && (
                  <ReferenceLine
                    y={0}
                    stroke={singleZeroPointBaselineColor}
                    strokeWidth={2}
                    strokeDasharray="4 2"
                  />
                )}
                <Tooltip
                  content={<TrendTooltipContent metric={metric} />}
                  allowEscapeViewBox={{ x: false, y: true }}
                  wrapperStyle={{ pointerEvents: "none", zIndex: 30 }}
                  cursor={{ stroke: "var(--border)", strokeWidth: 1, strokeDasharray: "3 3" }}
                />
                {trend.series.map((s) => (
                  <Line
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={s.label}
                    stroke={s.color}
                    strokeWidth={2}
                    dot={trend.points.length <= 24 ? { r: 3, strokeWidth: 1.5, fill: "var(--card)" } : false}
                    activeDot={{ r: 5, strokeWidth: 2, fill: s.color }}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-full rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/20 flex flex-col justify-between p-4 text-[12px] font-normal text-slate-500 dark:text-slate-400">
              <div className="flex items-center justify-between">
                <span>Grafik multi-seri (Baseline: {zeroBaselineText})</span>
                <span className="font-mono tabular-nums">
                  {trend.points.map((p) => p.label).slice(0, 7).join(" · ")}
                </span>
              </div>
              <div className="border-b border-slate-200 dark:border-slate-800 w-full" />
            </div>
          )}
        </div>

        {!trend.hasTransactions && trend.series.length > 0 && (
          <p className="text-[12px] font-normal text-slate-500 dark:text-slate-400">
            Baseline {zeroBaselineText} — belum ada transaksi pada periode terpilih; seluruh {trend.series.length} layanan aktif digambarkan pada garis nol.
          </p>
        )}
      </div>
    );
  };

  return (
    <Card className="p-4 sm:p-5 lg:p-6 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-card shadow-none space-y-5">
      {/* Header Panel Grafik + Pilihan Metrik */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h2 className="text-[16px] sm:text-[17px] font-medium text-slate-800 dark:text-slate-100 leading-snug">
            Tren Penjualan per Jenis Pengurusan
          </h2>
          <p className="text-[12.5px] sm:text-[13px] font-normal text-slate-500 dark:text-slate-400">
            {getMetricSubtitle(metric, periodLabel)}
          </p>
        </div>

        <div
          role="group"
          aria-label="Pilih metrik grafik"
          className="grid grid-cols-2 sm:inline-flex items-center rounded-lg border border-slate-200/80 dark:border-slate-700/80 bg-slate-100/70 dark:bg-slate-800/60 p-1 gap-0.5 w-full sm:w-auto shrink-0"
        >
          {PROFIT_CHART_METRIC_OPTIONS.map((opt) => {
            const active = metric === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => onMetricChange(opt.id)}
                className={`px-3 py-1.5 rounded-md text-[12.5px] sm:text-[13px] transition-colors cursor-pointer text-center whitespace-nowrap ${
                  active
                    ? "bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 font-medium shadow-2xs border border-slate-200/70 dark:border-slate-700"
                    : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-normal"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Grafik */}
      {renderChartBody()}

      {/* 3. Insight Tertinggi dan Terendah (Tepat di bawah grafik) */}
      <div
        aria-label="Insight Jenis Pengurusan"
        className="pt-4 border-t border-slate-200/70 dark:border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4"
      >
        {/* Panel Tertinggi / Terbanyak */}
        <div className="rounded-lg border border-slate-200/70 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/35 px-4 py-3 flex items-start gap-3">
          <div className="p-2 rounded-md bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 mt-0.5">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="space-y-1 min-w-0 flex-1">
            {isLoading ? (
              <p className="text-[13px] font-normal text-slate-500">
                {insights.highestTitle}: Memuat...
              </p>
            ) : error ? (
              <p className="text-[13px] font-normal text-rose-600 dark:text-rose-400">
                {insights.highestTitle}: Data tidak tersedia saat terjadi kegagalan muat.
              </p>
            ) : insights.highest ? (
              <>
                <p className="text-[13.5px] sm:text-[14px] font-medium text-slate-800 dark:text-slate-100 tabular-nums break-words">
                  {insights.highest.lineText}
                </p>
                {(() => {
                  const caption = getInsightCaption(insights.highest, insights, "highest");
                  return caption ? (
                    <p className="text-[12px] font-normal text-slate-500 dark:text-slate-400">
                      {caption}
                    </p>
                  ) : null;
                })()}
              </>
            ) : null}
          </div>
        </div>

        {/* Panel Terendah */}
        <div className="rounded-lg border border-slate-200/70 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-900/35 px-4 py-3 flex items-start gap-3">
          <div className="p-2 rounded-md bg-slate-200/60 dark:bg-slate-800 text-slate-600 dark:text-slate-300 shrink-0 mt-0.5">
            <TrendingDown className="w-4 h-4" />
          </div>
          <div className="space-y-1 min-w-0 flex-1">
            {isLoading ? (
              <p className="text-[13px] font-normal text-slate-500">
                {insights.lowestTitle}: Memuat...
              </p>
            ) : error ? (
              <p className="text-[13px] font-normal text-rose-600 dark:text-rose-400">
                {insights.lowestTitle}: Data tidak tersedia saat terjadi kegagalan muat.
              </p>
            ) : insights.lowest ? (
              <>
                <p className="text-[13.5px] sm:text-[14px] font-medium text-slate-800 dark:text-slate-100 tabular-nums break-words">
                  {insights.lowest.lineText}
                </p>
                {(() => {
                  const caption = getInsightCaption(insights.lowest, insights, "lowest");
                  return caption ? (
                    <p className="text-[12px] font-normal text-slate-500 dark:text-slate-400">
                      {caption}
                    </p>
                  ) : null;
                })()}
              </>
            ) : null}
          </div>
        </div>
      </div>
    </Card>
  );
}
