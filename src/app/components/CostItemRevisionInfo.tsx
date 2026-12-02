/**
 * Displays item-level multi-stage price revision comparison (Stage 4 Messenger -> Stage 5 Admin -> Stage 6 Supervisor)
 * Strictly renders ONLY when `summary.hasChange` is true, and never fabricates missing actors or timestamps.
 */

import { Badge } from "./ui/badge";
import { cn } from "./ui/utils";
import type { CostItemChangeSummary } from "../../domain/order/costRevisions";

interface CostItemRevisionInfoProps {
  summary?: CostItemChangeSummary | null;
  className?: string;
}

function formatRevisionTime(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return null;
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function CostItemRevisionInfo({ summary, className }: CostItemRevisionInfoProps) {
  if (!summary || !summary.hasChange) return null;

  const isZeroFinal = summary.finalPrice <= 0;
  const isApproved = summary.approvalStatus === "DISETUJUI";
  if (isZeroFinal && !isApproved) return null;
  const msgTime = formatRevisionTime(summary.messengerSubmittedAt);
  const adminTime = formatRevisionTime(summary.adminAdjustedAt);
  const approvedTime = formatRevisionTime(summary.approvedAt);

  return (
    <div
      className={cn(
        "mt-1.5 rounded-lg border border-amber-500/30 bg-amber-500/5 p-2 text-[11px] space-y-1",
        isApproved && "border-emerald-500/30 bg-emerald-500/5",
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="font-semibold text-foreground/90">Riwayat Perubahan Biaya</span>
        <Badge
          variant="outline"
          className={cn(
            "text-[10px] px-1.5 py-0 font-semibold",
            isApproved
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              : "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300"
          )}
        >
          {isApproved ? "Disetujui" : "Menunggu Persetujuan"}
        </Badge>
      </div>

      <div className="grid grid-cols-1 gap-0.5 text-[10px] text-muted-foreground">
        {summary.samsatBasePrice !== null && (
          <div className="flex justify-between gap-2">
            <span>Harga Dasar Samsat:</span>
            <span className="font-mono text-foreground">
              Rp {summary.samsatBasePrice.toLocaleString("id-ID")}
            </span>
          </div>
        )}
        {summary.serviceFeePrice !== null && (
          <div className="flex justify-between gap-2">
            <span>Biaya Layanan (Standar):</span>
            <span className="font-mono text-foreground">
              Rp {summary.serviceFeePrice.toLocaleString("id-ID")}
            </span>
          </div>
        )}
        {summary.messengerSubmittedPrice !== null && (
          <div className="flex justify-between gap-2">
            <span>
              Diajukan Messenger
              {summary.messengerActorName ? ` (${summary.messengerActorName})` : ""}
              {msgTime ? ` • ${msgTime}` : ""}:
            </span>
            <span className="font-mono font-semibold text-amber-700 dark:text-amber-300">
              Rp {summary.messengerSubmittedPrice.toLocaleString("id-ID")}
            </span>
          </div>
        )}
        {summary.adminAdjustedPrice !== null && (
          <div className="flex justify-between gap-2">
            <span>
              Diubah Admin
              {summary.adminActorName ? ` (${summary.adminActorName})` : ""}
              {adminTime ? ` • ${adminTime}` : ""}:
            </span>
            <span className="font-mono font-semibold text-blue-700 dark:text-blue-300">
              Rp {summary.adminAdjustedPrice.toLocaleString("id-ID")}
            </span>
          </div>
        )}
        <div className="flex justify-between gap-2 pt-0.5 border-t border-border/40 text-foreground font-semibold">
          <span>Final:</span>
          <span className="font-mono">
            Rp {summary.finalPrice.toLocaleString("id-ID")}
            {summary.diffVsBaseline !== 0 && (
              <span
                className={cn(
                  "ml-1",
                  summary.diffVsBaseline > 0
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400"
                )}
              >
                ({summary.diffVsBaseline > 0 ? "+" : "-"}Rp{" "}
                {Math.abs(summary.diffVsBaseline).toLocaleString("id-ID")})
              </span>
            )}
          </span>
        </div>
        {isApproved && summary.approvedBy && (
          <div className="text-[10px] text-emerald-700 dark:text-emerald-300">
            Disetujui oleh {summary.approvedBy}
            {approvedTime ? ` • ${approvedTime}` : ""}
          </div>
        )}
      </div>
    </div>
  );
}
