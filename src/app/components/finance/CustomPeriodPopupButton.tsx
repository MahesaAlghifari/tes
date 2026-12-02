import { useMemo, useState } from "react";
import { AlertCircle, Calendar as CalendarIcon } from "lucide-react";
import { Button } from "../ui/button";
import { Calendar } from "../ui/calendar";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import {
  MONTH_OPTIONS_ID,
  formatCustomPeriodRangeLabel,
  resolveMonthDateRange,
  validatePopupCustomDateRange,
} from "../../../domain/finance/profitAnalyticsHelpers";

export type CustomPeriodPopupMode = "range" | "month";

export interface CustomPeriodApplyPayload {
  startDate: string;
  endDate: string;
  mode: CustomPeriodPopupMode;
  monthLabel?: string;
}

interface CustomPeriodPopupButtonProps {
  isActive: boolean;
  appliedStartDate: string;
  appliedEndDate: string;
  appliedSubMode?: CustomPeriodPopupMode;
  onApply: (payload: CustomPeriodApplyPayload) => void;
  buttonClassName: string;
}

function getCurrentWibYearMonth(): { year: number; month: number } {
  const todayWib = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const [y, m] = todayWib.split("-");
  return {
    year: parseInt(y, 10) || new Date().getUTCFullYear(),
    month: parseInt(m, 10) || 1,
  };
}

function parseYmdToLocalDate(ymd?: string): Date | undefined {
  const s = String(ymd || "").trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!match) return undefined;
  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);
  const dt = new Date(year, month - 1, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return undefined;
  }
  return dt;
}

function formatLocalDateToYmd(dt?: Date): string {
  if (!dt || Number.isNaN(dt.getTime())) return "";
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function CustomPeriodPopupButton({
  isActive,
  appliedStartDate,
  appliedEndDate,
  appliedSubMode = "range",
  onApply,
  buttonClassName,
}: CustomPeriodPopupButtonProps) {
  const currentWib = useMemo(() => getCurrentWibYearMonth(), []);
  const [open, setOpen] = useState(false);
  const [popupMode, setPopupMode] = useState<CustomPeriodPopupMode>("range");
  const [draftStart, setDraftStart] = useState("");
  const [draftEnd, setDraftEnd] = useState("");
  const [displayMonth, setDisplayMonth] = useState<Date>(
    () => new Date(currentWib.year, currentWib.month - 1, 1)
  );
  const [draftMonth, setDraftMonth] = useState<number>(currentWib.month);
  const [draftYear, setDraftYear] = useState<number>(currentWib.year);
  const [validationError, setValidationError] = useState<string | null>(null);

  const yearOptions = useMemo(() => {
    const years = new Set<number>();
    for (let y = currentWib.year - 5; y <= currentWib.year + 1; y++) {
      years.add(y);
    }
    if (draftYear) years.add(draftYear);
    return Array.from(years).sort((a, b) => b - a);
  }, [currentWib.year, draftYear]);

  const monthPreview = useMemo(
    () => resolveMonthDateRange(draftYear, draftMonth),
    [draftYear, draftMonth]
  );

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setValidationError(null);
      if (isActive && appliedStartDate) {
        const startDt = parseYmdToLocalDate(appliedStartDate);
        const initialMode = appliedSubMode || "range";
        setPopupMode(initialMode);
        setDraftStart(appliedStartDate);
        setDraftEnd(appliedEndDate || appliedStartDate);
        if (startDt) {
          setDisplayMonth(new Date(startDt.getFullYear(), startDt.getMonth(), 1));
          setDraftMonth(startDt.getMonth() + 1);
          setDraftYear(startDt.getFullYear());
        }
      } else {
        setPopupMode("range");
        setDraftStart("");
        setDraftEnd("");
        setDisplayMonth(new Date(currentWib.year, currentWib.month - 1, 1));
        setDraftMonth(currentWib.month);
        setDraftYear(currentWib.year);
      }
    }
    setOpen(nextOpen);
  };

  const selectedRange = useMemo(() => {
    const from = parseYmdToLocalDate(draftStart);
    const to = parseYmdToLocalDate(draftEnd);
    if (!from && !to) return undefined;
    if (from && to && draftStart <= draftEnd) {
      return { from, to };
    }
    return from ? { from, to: undefined } : undefined;
  }, [draftStart, draftEnd]);

  const handleCalendarSelect = (range: { from?: Date; to?: Date } | undefined) => {
    setValidationError(null);
    if (!range || !range.from) {
      setDraftStart("");
      setDraftEnd("");
      return;
    }
    const nextStart = formatLocalDateToYmd(range.from);
    const nextEnd = range.to ? formatLocalDateToYmd(range.to) : "";
    setDraftStart(nextStart);
    setDraftEnd(nextEnd);
  };

  const handleCancel = () => {
    setValidationError(null);
    setOpen(false);
  };

  const handleApply = () => {
    if (popupMode === "month") {
      const resolved = resolveMonthDateRange(draftYear, draftMonth);
      setValidationError(null);
      setOpen(false);
      onApply({
        startDate: resolved.startDate,
        endDate: resolved.endDate,
        mode: "month",
        monthLabel: resolved.monthLabel,
      });
      return;
    }

    const check = validatePopupCustomDateRange(draftStart, draftEnd);
    if (!check.valid) {
      setValidationError(check.error);
      return;
    }

    setValidationError(null);
    setOpen(false);
    onApply({
      startDate: draftStart,
      endDate: draftEnd,
      mode: "range",
    });
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-pressed={isActive}
          aria-haspopup="dialog"
          aria-expanded={open}
          className={buttonClassName}
        >
          Periode Kustom
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={6}
        style={{ fontFamily: '"Inter", var(--font-family-sans)' }}
        className="w-[min(calc(100vw-1.5rem),344px)] sm:w-[344px] max-w-[calc(100vw-1.5rem)] p-0 overflow-hidden bg-popover text-popover-foreground border border-slate-200/90 dark:border-slate-800 rounded-xl shadow-lg"
      >
        {/* Top segmented tabs */}
        <div className="px-3.5 pt-3 pb-2.5 border-b border-slate-200/70 dark:border-slate-800">
          <div
            role="tablist"
            aria-label="Mode pemilihan periode kustom"
            className="grid grid-cols-2 rounded-lg bg-slate-100/80 dark:bg-slate-900/70 p-0.5 border border-slate-200/70 dark:border-slate-800"
          >
            <button
              type="button"
              role="tab"
              aria-selected={popupMode === "range"}
              onClick={() => {
                setPopupMode("range");
                setValidationError(null);
              }}
              className={`h-7 rounded-md text-[12px] transition-colors cursor-pointer ${
                popupMode === "range"
                  ? "bg-background text-slate-900 dark:text-slate-100 font-medium shadow-xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-normal"
              }`}
            >
              Rentang Tanggal
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={popupMode === "month"}
              onClick={() => {
                setPopupMode("month");
                setValidationError(null);
              }}
              className={`h-7 rounded-md text-[12px] transition-colors cursor-pointer ${
                popupMode === "month"
                  ? "bg-background text-slate-900 dark:text-slate-100 font-medium shadow-xs"
                  : "text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 font-normal"
              }`}
            >
              Pilih Bulan
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-3.5 space-y-3">
          {popupMode === "range" ? (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                    Tanggal Mulai
                  </Label>
                  <Input
                    type="date"
                    aria-label="Tanggal Mulai"
                    value={draftStart}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftStart(val);
                      setValidationError(null);
                      const dt = parseYmdToLocalDate(val);
                      if (dt) setDisplayMonth(new Date(dt.getFullYear(), dt.getMonth(), 1));
                    }}
                    className="h-8 text-[12px] px-2 font-normal text-slate-700 dark:text-slate-200 bg-background border-slate-200/90 dark:border-slate-700"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                    Tanggal Selesai
                  </Label>
                  <Input
                    type="date"
                    aria-label="Tanggal Selesai"
                    value={draftEnd}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftEnd(val);
                      setValidationError(null);
                      const dt = parseYmdToLocalDate(val);
                      if (dt) setDisplayMonth(new Date(dt.getFullYear(), dt.getMonth(), 1));
                    }}
                    className="h-8 text-[12px] px-2 font-normal text-slate-700 dark:text-slate-200 bg-background border-slate-200/90 dark:border-slate-700"
                  />
                </div>
              </div>

              <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-background flex justify-center">
                <Calendar
                  mode="range"
                  month={displayMonth}
                  onMonthChange={setDisplayMonth}
                  selected={selectedRange}
                  onSelect={handleCalendarSelect}
                  numberOfMonths={1}
                  className="p-2"
                />
              </div>

              {draftStart && draftEnd && draftStart <= draftEnd && (
                <div className="text-[12px] text-slate-600 dark:text-slate-300 bg-slate-50/80 dark:bg-slate-900/50 border border-slate-200/70 dark:border-slate-800 rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                  <CalendarIcon className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">
                    {formatCustomPeriodRangeLabel(draftStart, draftEnd)}
                  </span>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
                    Bulan
                  </Label>
                  <Select
                    value={String(draftMonth)}
                    onValueChange={(v) => {
                      setDraftMonth(parseInt(v, 10) || 1);
                      setValidationError(null);
                    }}
                  >
                    <SelectTrigger
                      aria-label="Pilih Bulan"
                      className="h-9 sm:h-8 text-[13px] font-normal text-slate-700 dark:text-slate-200 bg-background border-slate-200/90 dark:border-slate-700"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {MONTH_OPTIONS_ID.map((m) => (
                        <SelectItem
                          key={m.value}
                          value={String(m.value)}
                          className="text-[13px] font-normal"
                        >
                          {m.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-[12px] font-medium text-slate-500 dark:text-slate-400">
                    Tahun
                  </Label>
                  <Select
                    value={String(draftYear)}
                    onValueChange={(v) => {
                      setDraftYear(parseInt(v, 10) || currentWib.year);
                      setValidationError(null);
                    }}
                  >
                    <SelectTrigger
                      aria-label="Pilih Tahun"
                      className="h-9 sm:h-8 text-[13px] font-normal text-slate-700 dark:text-slate-200 bg-background border-slate-200/90 dark:border-slate-700"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {yearOptions.map((y) => (
                        <SelectItem
                          key={y}
                          value={String(y)}
                          className="text-[13px] font-normal"
                        >
                          {y}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 px-3 py-2.5 space-y-0.5">
                <div className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
                  Rentang Tanggal Otomatis
                </div>
                <div className="text-[13px] font-medium text-slate-800 dark:text-slate-100">
                  {monthPreview.longRangeText}
                </div>
              </div>
            </div>
          )}

          {validationError && (
            <p
              role="alert"
              className="text-[12px] font-normal text-rose-600 dark:text-rose-400 flex items-center gap-1.5"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{validationError}</span>
            </p>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-3.5 py-2.5 border-t border-slate-200/70 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/40 flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCancel}
            className="h-8 px-3 text-[12.5px] font-normal border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
          >
            Batal
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleApply}
            className="h-8 px-3.5 text-[12.5px] font-medium bg-slate-800 text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
          >
            Terapkan
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
