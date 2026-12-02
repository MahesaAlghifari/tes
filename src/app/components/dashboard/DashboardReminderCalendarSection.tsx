import { useMemo, useState } from "react";
import { ArrowUpRight, Calendar as CalendarIcon, Info } from "lucide-react";
import { Card } from "../ui/card";
import { Badge } from "../ui/badge";
import { Calendar } from "../ui/calendar";
import {
  DashboardCapabilities,
  DashboardReminderCalendarData,
  OperationalReminderCategory,
  OperationalReminderEvent,
} from "../../data/dashboardAdapter";

interface DashboardReminderCalendarSectionProps {
  reminderData: DashboardReminderCalendarData;
  selectedDate: Date | undefined;
  onSelectDate: (date: Date | undefined) => void;
  capabilities: DashboardCapabilities;
  onNavigate: (path: string) => void;
}

type FilterCategory = "all" | "samsat" | "pickup";

const CATEGORY_META: Record<
  OperationalReminderCategory,
  {
    label: string;
    variant: "info" | "primary" | "warning" | "success";
    dotColor: string;
  }
> = {
  samsat_estimate: {
    label: "Estimasi Samsat",
    variant: "info",
    dotColor: "var(--color-info)",
  },
  samsat_process: {
    label: "Proses Samsat",
    variant: "primary",
    dotColor: "var(--primary)",
  },
  pickup: {
    label: "Jemput Dokumen",
    variant: "warning",
    dotColor: "var(--color-warning)",
  },
  delivery: {
    label: "Pengantaran",
    variant: "success",
    dotColor: "var(--color-success)",
  },
};

function isSameCalendarDay(a: Date, b?: Date): boolean {
  if (!b) return false;
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function DashboardReminderCalendarSection({
  reminderData,
  selectedDate,
  onSelectDate,
  capabilities,
  onNavigate,
}: DashboardReminderCalendarSectionProps) {
  const [filterCat, setFilterCat] = useState<FilterCategory>("all");
  const [activeMonth, setActiveMonth] = useState<Date>(() => selectedDate || new Date());
  const [selectedEvent, setSelectedEvent] = useState<OperationalReminderEvent | null>(null);

  const filteredEvents = useMemo(() => {
    if (filterCat === "all") return reminderData.events;
    if (filterCat === "samsat") {
      return reminderData.events.filter(
        (e) => e.category === "samsat_estimate" || e.category === "samsat_process"
      );
    }
    return reminderData.events.filter((e) => e.category === "pickup");
  }, [reminderData.events, filterCat]);

  const selectedDayEvents = useMemo(() => {
    return filteredEvents.filter((e) => isSameCalendarDay(e.date, selectedDate));
  }, [filteredEvents, selectedDate]);

  const samsatDates = useMemo(
    () =>
      filteredEvents
        .filter((e) => e.category === "samsat_estimate" || e.category === "samsat_process")
        .map((e) => e.date),
    [filteredEvents]
  );

  const pickupDates = useMemo(
    () => filteredEvents.filter((e) => e.category === "pickup").map((e) => e.date),
    [filteredEvents]
  );

  const deliveryDates = useMemo(
    () => filteredEvents.filter((e) => e.category === "delivery").map((e) => e.date),
    [filteredEvents]
  );

  return (
    <Card
      aria-label="Kalender Pengingat Operasional"
      className="p-4 sm:p-5 rounded-xl border border-border bg-card shadow-none space-y-3 h-full min-w-0 flex flex-col justify-between"
    >
      <div className="space-y-4">
        {/* Header + Type Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-border-subtle">
          <div className="flex items-center gap-2 min-w-0">
            <CalendarIcon className="size-4 text-[var(--primary)] shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="text-[15px] sm:text-[16px] font-semibold text-foreground tracking-tight">
                Kalender Pengingat
              </h2>
              <p className="text-[12px] text-muted-foreground">
                Estimasi proses Samsat & jadwal jemput dokumen aktual
              </p>
            </div>
          </div>

          <div
            role="group"
            aria-label="Filter jenis pengingat"
            className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5 self-start sm:self-auto shrink-0"
          >
            {(
              [
                { id: "all", label: "Semua" },
                { id: "samsat", label: "Samsat" },
                { id: "pickup", label: "Jemput" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={filterCat === opt.id}
                onClick={() => {
                  setFilterCat(opt.id);
                  setSelectedEvent(null);
                }}
                className={`px-2.5 py-1 text-[11.5px] rounded-md transition-colors focus-ring ${
                  filterCat === opt.id
                    ? "bg-card text-foreground font-medium shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Calendar + Daily Detail Split */}
        <div className="flex flex-col md:flex-row gap-4 items-stretch min-w-0">
          <div className="rounded-lg border border-border bg-background/40 flex flex-col items-center self-center md:self-start max-w-full overflow-x-auto">
            <Calendar
              mode="single"
              month={activeMonth}
              onMonthChange={setActiveMonth}
              selected={selectedDate}
              onSelect={(dt) => {
                onSelectDate(dt);
                setSelectedEvent(null);
              }}
              className="p-2.5"
              modifiers={{
                samsatEvent: samsatDates,
                pickupEvent: pickupDates,
                deliveryEvent: deliveryDates,
              }}
              modifiersClassNames={{
                samsatEvent:
                  "font-semibold bg-[var(--color-info-bg)] text-[var(--color-info-fg)] rounded-md",
                pickupEvent:
                  "font-semibold bg-[var(--color-warning-bg)] text-[var(--color-warning-fg)] rounded-md",
                deliveryEvent:
                  "font-semibold bg-[var(--color-success-bg)] text-[var(--color-success-fg)] rounded-md",
              }}
            />
            {/* Compact Color Legend */}
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 px-3 pb-2.5 text-[11px] text-muted-foreground border-t border-border-subtle pt-2 w-full">
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full" style={{ backgroundColor: "var(--color-info)" }} />
                Estimasi/Proses Samsat
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full" style={{ backgroundColor: "var(--color-warning)" }} />
                Jemput Dokumen
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="size-2 rounded-full" style={{ backgroundColor: "var(--color-success)" }} />
                Pengantaran
              </span>
            </div>
          </div>

          <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-foreground">
                  {selectedDate
                    ? selectedDate.toLocaleDateString("id-ID", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        year: "numeric",
                      })
                    : "Pilih tanggal kalender"}
                </p>
                <span className="text-[11px] text-muted-foreground typography-mono-num shrink-0">
                  {selectedDayEvents.length} agenda
                </span>
              </div>

              {selectedDayEvents.length === 0 ? (
                <div className="py-6 px-4 rounded-lg border border-dashed border-border bg-muted/15 text-center space-y-1">
                  <p className="text-xs font-medium text-foreground">
                    Tidak ada pengingat pada tanggal ini
                  </p>
                  <p className="text-[11.5px] text-muted-foreground">
                    {filteredEvents.length > 0
                      ? `Total ${filteredEvents.length} jadwal tersedia pada kalender.`
                      : "Belum ada order aktif yang memiliki tanggal estimasi Samsat atau jadwal jemput."}
                  </p>
                </div>
              ) : (
                <ul className="space-y-2 max-h-[250px] overflow-y-auto pr-0.5" role="list">
                  {selectedDayEvents.map((ev) => {
                    const meta = CATEGORY_META[ev.category];
                    const isActive = selectedEvent?.id === ev.id;
                    return (
                      <li key={ev.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedEvent(isActive ? null : ev)}
                          className={`w-full text-left p-2.5 rounded-lg border transition-colors focus-ring ${
                            isActive
                              ? "border-[var(--primary)] bg-[var(--primary-subtle)]/40"
                              : "border-border bg-background/40 hover:bg-muted/40"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-foreground flex items-center gap-1.5 min-w-0">
                              <span
                                className="size-2 rounded-full shrink-0"
                                style={{ backgroundColor: meta.dotColor }}
                                aria-hidden="true"
                              />
                              <span className="truncate">{ev.title}</span>
                            </span>
                            <Badge variant={meta.variant} preserveCase>
                              {meta.label}
                            </Badge>
                          </div>
                          <p className="text-[11.5px] text-muted-foreground mt-1 truncate">
                            <span className="typography-mono-num text-foreground font-medium">
                              {ev.orderNo}
                            </span>{" "}
                            · {ev.customer} ({ev.nopol})
                          </p>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Selected Event Detail Strip */}
              {selectedEvent ? (
                <div className="p-3 rounded-lg border border-border bg-muted/25 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground typography-mono-num">
                      {selectedEvent.orderNo} · {selectedEvent.stage}
                    </span>
                    {capabilities.canViewOrderTracking ? (
                      <button
                        type="button"
                        onClick={() => onNavigate("/order/tracking")}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline focus-ring rounded-xs"
                      >
                        <span>Buka Order</span>
                        <ArrowUpRight className="size-3" aria-hidden="true" />
                      </button>
                    ) : null}
                  </div>
                  <p className="text-[11.5px] text-muted-foreground">
                    Layanan: {selectedEvent.layanan}
                    {selectedEvent.messenger ? ` · Petugas: ${selectedEvent.messenger}` : ""}
                    {selectedEvent.location ? ` · Lokasi: ${selectedEvent.location}` : ""}
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* Honest Data Availability Report (No Dummy Estimates) */}
      {(reminderData.missingSamsatEstimateCount > 0 || reminderData.missingPickupScheduleCount > 0) ? (
        <div className="flex items-start gap-2 pt-2.5 border-t border-border-subtle text-[11.5px] text-muted-foreground">
          <Info className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Sumber data aktual:{" "}
            {reminderData.missingSamsatEstimateCount > 0
              ? `${reminderData.missingSamsatEstimateCount} berkas belum memiliki tanggal estimasi Samsat`
              : ""}
            {reminderData.missingSamsatEstimateCount > 0 && reminderData.missingPickupScheduleCount > 0
              ? " dan "
              : ""}
            {reminderData.missingPickupScheduleCount > 0
              ? `${reminderData.missingPickupScheduleCount} berkas tahap awal belum dijadwalkan jemput`
              : ""}
            .
          </p>
        </div>
      ) : null}
    </Card>
  );
}
