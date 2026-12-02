import { useState } from "react";
import { ArrowUpRight, ExternalLink, FileClock, ShieldAlert } from "lucide-react";
import { Card } from "../ui/card";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "../ui/table";
import {
  DashboardActivityRow,
  DashboardCapabilities,
} from "../../data/dashboardAdapter";

interface DashboardActivityTableSectionProps {
  rows: DashboardActivityRow[];
  capabilities: DashboardCapabilities;
  onNavigate: (path: string) => void;
}

export function DashboardActivityTableSection({
  rows,
  capabilities,
  onNavigate,
}: DashboardActivityTableSectionProps) {
  const [selectedRow, setSelectedRow] = useState<DashboardActivityRow | null>(null);

  return (
    <Card
      aria-label="Riwayat Aktivitas"
      className="p-4 sm:p-5 rounded-xl border border-border bg-card shadow-none space-y-3 h-full min-w-0 flex flex-col"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-border-subtle">
        <div className="min-w-0">
          <h2 className="text-[15px] sm:text-[16px] font-semibold text-foreground tracking-tight">
            Riwayat Aktivitas
          </h2>
          <p className="text-[12.5px] text-muted-foreground mt-0.5">
            Aktivitas pengguna terbaru pada sistem
          </p>
        </div>
        {capabilities.canViewAuditLog ? (
          <button
            type="button"
            onClick={() => onNavigate("/manajemen/riwayat-aktivitas")}
            className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline focus-ring rounded-xs shrink-0 self-start sm:self-center"
          >
            <span>Lihat Semua Aktivitas</span>
            <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {!capabilities.canViewAuditLog ? (
        <div className="py-8 px-4 rounded-lg border border-dashed border-border bg-muted/15 text-center space-y-1.5">
          <ShieldAlert className="size-6 mx-auto text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">
            Riwayat aktivitas sistem dibatasi untuk Administrator (SVP)
          </p>
          <p className="text-xs text-muted-foreground">
            Akses modul Audit Log tidak aktif untuk peran akun Anda.
          </p>
        </div>
      ) : rows.length === 0 ? (
        <div className="py-8 px-4 rounded-lg border border-dashed border-border bg-muted/15 text-center space-y-1.5">
          <FileClock className="size-6 mx-auto text-muted-foreground" aria-hidden="true" />
          <p className="text-sm font-medium text-foreground">Belum ada aktivitas tercatat</p>
          <p className="text-xs text-muted-foreground">
            Perubahan order, pembayaran, dan pengaturan akan otomatis tampil di sini.
          </p>
        </div>
      ) : (
        <>
          {/* Desktop & Tablet Semantic Table */}
          <div className="hidden sm:block overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="border-border-subtle hover:bg-transparent">
                  <TableHead className="w-[140px] text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                    Waktu
                  </TableHead>
                  <TableHead className="w-[155px] text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                    Pengguna
                  </TableHead>
                  <TableHead className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                    Aktivitas
                  </TableHead>
                  <TableHead className="w-[190px] text-right text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                    Referensi
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="border-border-subtle hover:bg-muted/35 transition-colors"
                  >
                    <TableCell className="align-top py-3">
                      <div className="text-xs font-medium text-foreground typography-mono-num whitespace-nowrap">
                        {row.formattedTime}
                      </div>
                      <div className="text-[11px] text-muted-foreground whitespace-nowrap">
                        {row.relativeTime}
                      </div>
                    </TableCell>
                    <TableCell className="align-top py-3">
                      <div className="text-xs font-medium text-foreground truncate max-w-[145px]">
                        {row.userName}
                      </div>
                      <div className="text-[11px] text-muted-foreground capitalize">
                        {row.userRole}
                      </div>
                    </TableCell>
                    <TableCell className="align-top py-3 min-w-[220px]">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <Badge
                          variant={
                            row.severity === "success"
                              ? "success"
                              : row.severity === "pending"
                              ? "info"
                              : "warning"
                          }
                          preserveCase
                        >
                          {row.action}
                        </Badge>
                        <span className="text-xs font-medium text-foreground">
                          {row.module}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground line-clamp-2 break-words">
                        {row.details}
                      </p>
                    </TableCell>
                    <TableCell className="align-top py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-2">
                        {row.objectRef ? (
                          <span className="text-xs font-medium text-foreground typography-mono-num">
                            {row.objectRef}
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedRow(row)}
                          className="h-7 px-2 text-xs text-[var(--primary)] hover:bg-[var(--primary-subtle)]"
                        >
                          Detail
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {/* Mobile Card List (Zero Horizontal Overflow at 320px/390px) */}
          <ul className="sm:hidden divide-y divide-border-subtle" role="list">
            {rows.map((row) => (
              <li key={row.id} className="py-3 first:pt-0 last:pb-0">
                <button
                  type="button"
                  onClick={() => setSelectedRow(row)}
                  className="w-full text-left space-y-1.5 rounded-md p-1 -m-1 hover:bg-muted/35 focus-ring"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Badge
                        variant={
                          row.severity === "success"
                            ? "success"
                            : row.severity === "pending"
                            ? "info"
                            : "warning"
                        }
                        preserveCase
                      >
                        {row.action}
                      </Badge>
                      <span className="text-xs font-medium text-foreground truncate">
                        {row.userName}
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground typography-mono-num shrink-0">
                      {row.relativeTime}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2 break-words">
                    <strong className="font-medium text-foreground">{row.module}:</strong>{" "}
                    {row.details}
                  </p>
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="typography-mono-num">{row.objectRef || row.formattedTime}</span>
                    <span className="text-[var(--primary)] font-medium">Lihat detail</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      {/* Activity Detail Dialog */}
      <Dialog open={Boolean(selectedRow)} onOpenChange={(open) => !open && setSelectedRow(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle className="text-base">Detail Aktivitas</DialogTitle>
            <DialogDescription>
              {selectedRow ? `${selectedRow.formattedTime} WIB · ${selectedRow.module}` : ""}
            </DialogDescription>
          </DialogHeader>

          {selectedRow ? (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 rounded-lg bg-muted/30 border border-border-subtle">
                <div>
                  <span className="text-muted-foreground block">Pengguna</span>
                  <span className="font-medium text-foreground">
                    {selectedRow.userName} ({selectedRow.userRole})
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Aksi & Referensi</span>
                  <span className="font-medium text-foreground typography-mono-num">
                    {selectedRow.action}
                    {selectedRow.objectRef ? ` · ${selectedRow.objectRef}` : ""}
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-muted-foreground block">Keterangan</span>
                <p className="text-foreground leading-relaxed break-words">
                  {selectedRow.details}
                </p>
              </div>
            </div>
          ) : null}

          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setSelectedRow(null)}>
              Tutup
            </Button>
            {selectedRow?.targetHref ? (
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  const href = selectedRow.targetHref!;
                  setSelectedRow(null);
                  onNavigate(href);
                }}
                className="gap-1.5"
              >
                <span>Buka Modul Terkait</span>
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
