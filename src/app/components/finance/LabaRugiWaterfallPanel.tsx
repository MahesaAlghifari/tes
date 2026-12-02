import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card } from "../ui/card";
import { FinanceStatusBadge } from "../ui/badge";
import { formatRupiah } from "../../utils/financeFormatters";
import {
  LabaRugiWaterfallData,
  LabaRugiWaterfallStep,
  LabaRugiWaterfallStepKind,
  formatChartMetricAxisTick,
} from "../../../domain/finance/profitAnalyticsHelpers";

interface LabaRugiWaterfallPanelProps {
  waterfall: LabaRugiWaterfallData;
  periodLabel: string;
}

function getBarColor(kind: LabaRugiWaterfallStepKind): string {
  switch (kind) {
    case "inflow":
    case "adjustment_in":
      return "#059669"; // emerald-600
    case "deduction":
    case "adjustment_out":
      return "#e11d48"; // rose-600
    case "total_profit":
      return "#0f766e"; // teal-700
    case "total_loss":
      return "#be123c"; // rose-700
    case "total_zero":
    default:
      return "#64748b"; // slate-500
  }
}

function formatSignedRupiah(amount: number): string {
  if (amount > 0) return `+${formatRupiah(amount)}`;
  if (amount < 0) return `-${formatRupiah(Math.abs(amount))}`;
  return formatRupiah(0);
}

function WaterfallTooltipContent(props: {
  active?: boolean;
  payload?: Array<{ payload?: LabaRugiWaterfallStep }>;
}) {
  const { active, payload } = props;
  if (!active || !payload || payload.length === 0) return null;
  const step = payload[0]?.payload;
  if (!step) return null;

  const formattedDelta = step.isTotal
    ? step.delta < 0
      ? `-${formatRupiah(Math.abs(step.delta))}`
      : formatRupiah(step.delta)
    : formatSignedRupiah(step.delta);

  const valueColorClass =
    step.delta > 0
      ? "text-emerald-700 dark:text-emerald-400"
      : step.delta < 0
        ? "text-rose-700 dark:text-rose-400"
        : "text-slate-600 dark:text-slate-300";

  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs px-3 py-2.5 shadow-sm text-[12px] min-w-[205px] max-w-[270px]">
      <div className="font-medium text-slate-800 dark:text-slate-100 pb-1.5 mb-1.5 border-b border-slate-200/70 dark:border-slate-700/70">
        {step.label}
      </div>
      <div className="space-y-1 tabular-nums">
        <div className="flex items-center justify-between gap-3">
          <span className="text-slate-500 dark:text-slate-400">
            {step.isTotal ? (step.delta < 0 ? "Rugi Bersih" : "Laba Bersih") : "Nominal"}
          </span>
          <span className={`font-semibold ${valueColorClass}`}>{formattedDelta}</span>
        </div>
        {!step.isTotal && (
          <div className="flex items-center justify-between gap-3 pt-1 border-t border-slate-200/50 dark:border-slate-800">
            <span className="text-slate-500 dark:text-slate-400">Posisi Berjalan</span>
            <span className="font-medium text-slate-700 dark:text-slate-200">
              {step.end < 0 ? `-${formatRupiah(Math.abs(step.end))}` : formatRupiah(step.end)}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function WaterfallBarShape(props: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fill?: string;
  payload?: LabaRugiWaterfallStep;
}) {
  const x = Number(props.x ?? 0);
  const rawY = Number(props.y ?? 0);
  const width = Math.max(0, Number(props.width ?? 0));
  const rawHeight = Number(props.height ?? 0);
  const fill = props.fill || "#64748b";
  const step = props.payload;

  if (width <= 0) return null;

  // Handle zero-delta step with a subtle crisp 2px marker at exact value line
  const absHeight = Math.abs(rawHeight);
  if (absHeight < 2 || (step && step.delta === 0)) {
    const markerY = rawHeight < 0 ? rawY + rawHeight : rawY;
    return (
      <rect
        x={x}
        y={markerY - 1}
        width={width}
        height={2}
        rx={1}
        fill={step?.delta === 0 ? "#94a3b8" : fill}
        fillOpacity={0.75}
      />
    );
  }

  const rectY = rawHeight < 0 ? rawY + rawHeight : rawY;
  return (
    <rect
      x={x}
      y={rectY}
      width={width}
      height={absHeight}
      rx={4}
      ry={4}
      fill={fill}
      fillOpacity={step?.isTotal ? 0.95 : 0.88}
    />
  );
}

function CustomWaterfallXAxisTick(props: {
  x?: number | string;
  y?: number | string;
  payload?: { value?: string | number };
  stepByKey: Map<string, LabaRugiWaterfallStep>;
  isCompact: boolean;
}) {
  const { x = 0, y = 0, payload, stepByKey, isCompact } = props;
  const xNum = Number(x ?? 0);
  const yNum = Number(y ?? 0);
  const key = String(payload?.value || "");
  const step = stepByKey.get(key);
  if (!step) return null;

  if (isCompact) {
    return (
      <g transform={`translate(${xNum},${yNum})`}>
        <text
          x={0}
          y={0}
          dy={6}
          textAnchor="end"
          transform="rotate(-32)"
          fill="var(--muted-foreground)"
          fontSize={10.5}
          fontWeight={step.isTotal ? 600 : 400}
        >
          {step.shortLabel}
        </text>
      </g>
    );
  }

  const [line1, line2] = step.axisLines;
  return (
    <g transform={`translate(${xNum},${yNum})`}>
      <text
        x={0}
        y={0}
        dy={12}
        textAnchor="middle"
        fill={step.isTotal ? "var(--foreground)" : "var(--muted-foreground)"}
        fontSize={11.5}
        fontWeight={step.isTotal ? 600 : 400}
      >
        <tspan x={0} dy={12}>
          {line1}
        </tspan>
        {line2 && (
          <tspan x={0} dy={14}>
            {line2}
          </tspan>
        )}
      </text>
    </g>
  );
}

export function LabaRugiWaterfallPanel({
  waterfall,
  periodLabel,
}: LabaRugiWaterfallPanelProps) {
  const [isClientMounted, setIsClientMounted] = useState(false);
  const [isCompactViewport, setIsCompactViewport] = useState(false);

  useEffect(() => {
    setIsClientMounted(true);
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      const mql = window.matchMedia("(max-width: 767px)");
      const update = () => setIsCompactViewport(mql.matches);
      update();
      mql.addEventListener("change", update);
      return () => mql.removeEventListener("change", update);
    }
    return undefined;
  }, []);

  const stepByKey = useMemo(() => {
    const map = new Map<string, LabaRugiWaterfallStep>();
    waterfall.steps.forEach((s) => map.set(s.key, s));
    return map;
  }, [waterfall.steps]);

  const { domainMin, domainMax } = useMemo(() => {
    let minVal = 0;
    let maxVal = 0;
    waterfall.steps.forEach((s) => {
      minVal = Math.min(minVal, s.start, s.end);
      maxVal = Math.max(maxVal, s.start, s.end);
    });
    if (minVal === 0 && maxVal === 0) {
      return { domainMin: 0, domainMax: 100_000 };
    }
    const padTop = maxVal > 0 ? Math.ceil(maxVal * 1.12) : 0;
    const padBottom = minVal < 0 ? Math.floor(minVal * 1.12) : 0;
    return { domainMin: padBottom, domainMax: padTop };
  }, [waterfall.steps]);

  const outcomeBadge =
    waterfall.outcome === "loss"
      ? "Rugi"
      : waterfall.outcome === "profit"
        ? "Laba"
        : "Nol";

  const formattedOutcomeAmount =
    waterfall.finalLabaBersih < 0
      ? `-${formatRupiah(Math.abs(waterfall.finalLabaBersih))}`
      : formatRupiah(waterfall.finalLabaBersih);

  return (
    <Card className="p-4 sm:p-5 lg:p-6 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-card shadow-none space-y-4 min-w-0 overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-200/70 dark:border-slate-800">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-[16px] sm:text-[17px] font-medium text-slate-800 dark:text-slate-100 leading-snug">
              Jembatan Laba Rugi
            </h2>
            <FinanceStatusBadge
              status={outcomeBadge}
              domain="ledger"
              isDeficit={waterfall.outcome === "loss"}
              variant={
                waterfall.outcome === "loss"
                  ? "danger"
                  : waterfall.outcome === "profit"
                    ? "success"
                    : "neutral"
              }
            />
          </div>
          <p className="text-[12.5px] sm:text-[13px] font-normal text-slate-500 dark:text-slate-400">
            Alur pembentukan laba rugi periode {periodLabel}.
          </p>
        </div>

        <div className="flex items-baseline gap-2 shrink-0 sm:text-right">
          <span className="text-[12px] font-normal text-slate-500 dark:text-slate-400">
            {waterfall.outcome === "loss" ? "Rugi Bersih:" : "Laba Bersih:"}
          </span>
          <span
            className={`text-[15px] sm:text-[16px] font-semibold tabular-nums ${
              waterfall.outcome === "loss"
                ? "text-rose-700 dark:text-rose-400"
                : waterfall.outcome === "profit"
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-slate-700 dark:text-slate-200"
            }`}
          >
            {formattedOutcomeAmount}
          </span>
        </div>
      </div>

      {/* Grafik Waterfall */}
      <div className="w-full max-w-full min-w-0 h-[290px] sm:h-[330px]">
        {isClientMounted ? (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={waterfall.steps}
              margin={{
                top: 12,
                right: 12,
                left: 4,
                bottom: isCompactViewport ? 12 : 4,
              }}
              barCategoryGap="24%"
            >
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="var(--border)"
                strokeOpacity={0.7}
              />
              <XAxis
                dataKey="key"
                interval={0}
                height={isCompactViewport ? 68 : 46}
                tickLine={false}
                axisLine={{ stroke: "var(--border)" }}
                tick={(tickProps) => (
                  <CustomWaterfallXAxisTick
                    {...tickProps}
                    stepByKey={stepByKey}
                    isCompact={isCompactViewport}
                  />
                )}
              />
              <YAxis
                domain={[domainMin, domainMax]}
                width={isCompactViewport ? 62 : 76}
                tickFormatter={(value: number) =>
                  formatChartMetricAxisTick(value, "total_profit")
                }
                tick={{ fontSize: isCompactViewport ? 10.5 : 12, fill: "var(--muted-foreground)" }}
                tickLine={false}
                axisLine={false}
              />
              <ReferenceLine
                y={0}
                stroke="var(--muted-foreground)"
                strokeOpacity={0.45}
                strokeWidth={1.25}
              />
              <Tooltip
                content={<WaterfallTooltipContent />}
                cursor={{ fill: "var(--muted)", opacity: 0.35 }}
                wrapperStyle={{ pointerEvents: "none", zIndex: 30 }}
              />
              <Bar
                dataKey="range"
                isAnimationActive={false}
                maxBarSize={48}
                shape={(shapeProps: any) => <WaterfallBarShape {...shapeProps} />}
              >
                {waterfall.steps.map((step) => (
                  <Cell key={step.key} fill={getBarColor(step.kind)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/20 flex flex-col justify-between p-4 text-[12px] font-normal text-slate-500 dark:text-slate-400">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span>
                {waterfall.hasTransactions
                  ? "Diagram Jembatan Laba Rugi"
                  : "Baseline Rp 0 — belum ada transaksi pada periode terpilih"}
              </span>
              <span className="font-mono tabular-nums">{formattedOutcomeAmount}</span>
            </div>
            <div className="flex items-center gap-2 flex-wrap text-[11.5px] text-slate-400 dark:text-slate-500">
              {waterfall.steps.map((s) => (
                <span key={s.key}>{s.label}</span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Ringkasan legenda ringkas + baseline nol */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[12px] text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
            <span>Penambah</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-600 inline-block" />
            <span>Pengurang</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className={`w-2.5 h-2.5 rounded-xs inline-block ${
                waterfall.outcome === "loss"
                  ? "bg-rose-700"
                  : waterfall.outcome === "profit"
                    ? "bg-teal-700"
                    : "bg-slate-500"
              }`}
            />
            <span>Hasil Akhir ({outcomeBadge})</span>
          </span>
        </div>
        {!waterfall.hasTransactions && (
          <span>Baseline Rp 0 — belum ada transaksi pada periode terpilih.</span>
        )}
      </div>
    </Card>
  );
}
