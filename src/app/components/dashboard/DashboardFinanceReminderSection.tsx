import { AlertCircle, ArrowUpRight, CheckCircle2, Clock } from "lucide-react";
import { Card } from "../ui/card";
import { Badge } from "../ui/badge";
import {
  DashboardCapabilities,
  DashboardFinanceRemindersSummary,
  KasMessengerSummary,
  formatCurrencyFullIdr,
} from "../../data/dashboardAdapter";

interface DashboardFinanceReminderSectionProps {
  reminders: DashboardFinanceRemindersSummary;
  kasMessengerSummary: KasMessengerSummary;
  capabilities: DashboardCapabilities;
  onNavigate: (path: string) => void;
}

export function DashboardFinanceReminderSection({
  reminders,
  kasMessengerSummary,
  capabilities,
  onNavigate,
}: DashboardFinanceReminderSectionProps) {
  const showUnpaid = capabilities.canViewBelumBayar;
  const showCashback = capabilities.canViewCashbackPending;

  if (!showUnpaid && !showCashback) {
    if (!capabilities.canViewKasMessenger) return null;

    // Role without invoice/cashback billing access (e.g., Admin operational) sees Kas Messenger queue
    return (
      <Card
        aria-label="Reminder Keuangan Operasional"
        className="p-4 sm:p-5 lg:p-6 rounded-xl border border-border bg-card shadow-none space-y-4 min-w-0"
      >
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-border-subtle">
          <div>
            <h2 className="text-[15px] sm:text-[16px] font-semibold text-foreground tracking-tight">
              Reminder Kas Messenger
            </h2>
            <p className="text-[12px] text-muted-foreground mt-0.5">
              Ringkasan pengajuan biaya operasional kurir
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate("/finance/kas-messenger")}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline focus-ring rounded-xs shrink-0"
          >
            <span>Buka Rincian</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 rounded-lg border border-border bg-background/50 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted-foreground">Pengajuan Menunggu Review</span>
            <Badge
              variant={kasMessengerSummary.pendingReimbursementCount > 0 ? "warning" : "success"}
              preserveCase
            >
              {kasMessengerSummary.pendingReimbursementCount} Pengajuan
            </Badge>
          </div>
          <p className="text-xl font-semibold text-foreground typography-mono-num">
            {formatCurrencyFullIdr(kasMessengerSummary.pendingReimbursementAmount)}
          </p>
          <p className="text-xs text-muted-foreground typography-mono-num">
            Saldo Kas Messenger saat ini: {formatCurrencyFullIdr(kasMessengerSummary.saldoAkhir)}
          </p>
        </div>
      </Card>
    );
  }

  return (
    <Card
      aria-label="Reminder Keuangan"
      className="p-4 sm:p-5 rounded-xl border border-border bg-card shadow-none space-y-3 h-full min-w-0 flex flex-col justify-between"
    >
      <div className="space-y-4">
        <div className="pb-3 border-b border-border-subtle">
          <h2 className="text-[15px] sm:text-[16px] font-semibold text-foreground tracking-tight">
            Reminder Keuangan
          </h2>
          <p className="text-[12px] text-muted-foreground mt-0.5">
            Ringkasan tagihan belum lunas dan antrean cashback terpending
          </p>
        </div>

        {/* Block 1: Belum & Kurang Bayar */}
        {showUnpaid ? (
          <div className="p-3.5 sm:p-4 rounded-lg border border-border bg-background/40 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-foreground">
                    Belum & Kurang Bayar
                  </span>
                  <Badge
                    variant={reminders.unpaid.totalCount > 0 ? "danger" : "success"}
                    preserveCase
                    className="typography-mono-num"
                  >
                    {reminders.unpaid.totalCount} Item
                  </Badge>
                </div>
                <p className="text-lg font-semibold text-foreground typography-mono-num">
                  {formatCurrencyFullIdr(reminders.unpaid.totalNominal)}
                </p>
                {reminders.unpaid.totalCount > 0 ? (
                  <p className="text-[11.5px] text-muted-foreground">
                    {reminders.unpaid.belumBayarCount} belum bayar ·{" "}
                    {reminders.unpaid.kurangBayarCount} kurang bayar
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => onNavigate("/finance/belum-bayar")}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline focus-ring rounded-xs shrink-0"
              >
                <span>Rincian</span>
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            {reminders.unpaid.items.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1 border-t border-border-subtle">
                <CheckCircle2
                  className="size-3.5 shrink-0"
                  style={{ color: "var(--color-success)" }}
                  aria-hidden="true"
                />
                <span>Semua tagihan customer sudah lunas.</span>
              </div>
            ) : (
              <ul className="space-y-1.5 pt-2 border-t border-border-subtle" role="list">
                {reminders.unpaid.items.slice(0, 3).map((item) => (
                  <li
                    key={String(item.id)}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-foreground typography-mono-num">
                        {item.orderNo}
                      </span>{" "}
                      <span className="text-muted-foreground truncate">· {item.customer}</span>
                    </div>
                    <span className="font-semibold text-foreground typography-mono-num shrink-0">
                      {formatCurrencyFullIdr(item.remaining)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}

        {/* Block 2: Cashback Terpending */}
        {showCashback ? (
          <div className="p-3.5 sm:p-4 rounded-lg border border-border bg-background/40 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-foreground">
                    Cashback Terpending
                  </span>
                  <Badge
                    variant={reminders.cashback.totalCount > 0 ? "warning" : "success"}
                    preserveCase
                    className="typography-mono-num"
                  >
                    {reminders.cashback.totalCount} Item
                  </Badge>
                </div>
                <p className="text-lg font-semibold text-foreground typography-mono-num">
                  {formatCurrencyFullIdr(reminders.cashback.totalNominal)}
                </p>
                {reminders.cashback.totalCount > 0 ? (
                  <p className="text-[11.5px] text-muted-foreground">
                    {reminders.cashback.readyCount} siap dicairkan ·{" "}
                    {reminders.cashback.gatedCount} menunggu Stage 5/6
                    {reminders.cashback.cancelledRefundCount > 0
                      ? ` · ${reminders.cashback.cancelledRefundCount} refund batal`
                      : ""}
                  </p>
                ) : null}
              </div>

              <button
                type="button"
                onClick={() => onNavigate("/finance/cashback-pending")}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline focus-ring rounded-xs shrink-0"
              >
                <span>Rincian</span>
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>

            {reminders.cashback.items.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground pt-1 border-t border-border-subtle">
                <CheckCircle2
                  className="size-3.5 shrink-0"
                  style={{ color: "var(--color-success)" }}
                  aria-hidden="true"
                />
                <span>Tidak ada antrean cashback atau refund pending.</span>
              </div>
            ) : (
              <ul className="space-y-1.5 pt-2 border-t border-border-subtle" role="list">
                {reminders.cashback.items.slice(0, 3).map((item) => (
                  <li
                    key={String(item.id)}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {item.isPayoutGated ? (
                        <Clock
                          className="size-3 shrink-0"
                          style={{ color: "var(--color-warning)" }}
                          aria-label="Tertahan gating"
                        />
                      ) : (
                        <AlertCircle
                          className="size-3 shrink-0 text-[var(--primary)]"
                          aria-label="Siap diproses"
                        />
                      )}
                      <span className="font-medium text-foreground typography-mono-num shrink-0">
                        {item.orderNo}
                      </span>
                      <span className="text-muted-foreground truncate">· {item.customer}</span>
                    </div>
                    <span className="font-semibold text-foreground typography-mono-num shrink-0">
                      {formatCurrencyFullIdr(item.nominal)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : null}
      </div>
    </Card>
  );
}
