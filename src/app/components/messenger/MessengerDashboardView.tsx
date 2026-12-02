import { useMemo } from "react";
import { Card } from "../ui/card";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Avatar, AvatarFallback } from "../ui/avatar";
import {
  LayoutDashboard,
  ClipboardList,
  Truck,
  Building2,
  CheckCircle2,
  Clock,
  Receipt,
  ArrowRight,
  MapPin,
} from "lucide-react";
import {
  UserContext,
  getMessengerTasksForEmployee,
} from "../../data/messengerTaskAdapter";
import { useOrderStore } from "../../data/orderStore";
import { useFinanceStore } from "../../data/financeStore";
import type { MessengerTabType } from "./MessengerWorkspace";

interface MessengerDashboardViewProps {
  currentUser: UserContext;
  poolCount: number;
  deliveryCount: number;
  samsatCount: number;
  onNavigateToTab: (tab: MessengerTabType) => void;
}

/**
 * Shared messenger KPI derivation using existing OrderStore & FinanceStore selectors (SSoT).
 */
export function useMessengerKpis(currentUser: UserContext) {
  const { activeOrders } = useOrderStore();
  const { reimbursements } = useFinanceStore();

  const myTasks = useMemo(
    () => getMessengerTasksForEmployee(activeOrders, currentUser),
    [activeOrders, currentUser]
  );

  const completedTasksCount = useMemo(
    () => myTasks.filter((t) => t.status === "Selesai" || t.statusCode === "COMPLETED").length,
    [myTasks]
  );

  const activeTasksCount = useMemo(
    () => myTasks.filter((t) => t.status !== "Selesai" && t.statusCode !== "COMPLETED").length,
    [myTasks]
  );

  const totalPaidReimbursement = useMemo(() => {
    if (!currentUser.employeeId) return 0;
    return reimbursements
      .filter((r) => r.employeeId === currentUser.employeeId && r.status === "Dibayar")
      .reduce((sum, r) => sum + Number(r.approvedAmount || r.amount || 0), 0);
  }, [reimbursements, currentUser.employeeId]);

  return {
    completedTasksCount,
    activeTasksCount,
    totalPaidReimbursement,
  };
}

/**
 * Distinct Dashboard Messenger Section (NBC-01 Option A):
 * Integrates courier identity, 3 real-time task counters, and 3 approved KPI cards
 * cleanly separated from Workspace operational execution, Admin Messenger Task, and Messenger History.
 */
export function MessengerDashboardView({
  currentUser,
  poolCount,
  deliveryCount,
  samsatCount,
  onNavigateToTab,
}: MessengerDashboardViewProps) {
  const {
    completedTasksCount,
    activeTasksCount,
    totalPaidReimbursement,
  } = useMessengerKpis(currentUser);

  const initials = currentUser.userName
    .split(" ")
    .map((n) => n[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  const operationalRegion = "Wilayah Operasional Lapangan";

  const formatShortRupiah = (nominal: number) =>
    nominal > 0 ? `Rp ${nominal.toLocaleString("id-ID")}` : "Rp 0";

  return (
    <section aria-label="Dashboard Messenger" className="w-full space-y-4 max-w-xl mx-auto pb-6 text-left">
      {/* Section Header Banner */}
      <Card className="p-4 sm:p-5 rounded-2xl border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-card shadow-xs space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar className="w-12 h-12 border-2 border-primary/20 shadow-xs shrink-0">
              <AvatarFallback className="bg-primary text-primary-foreground font-bold text-base">
                {initials}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-primary">
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  Dashboard Messenger
                </span>
                <Badge variant="outline" className="text-[11px] bg-primary/10 text-primary border-primary/20 font-semibold">
                  Petugas Lapangan
                </Badge>
              </div>
              <h2 className="text-lg font-bold text-foreground tracking-tight truncate mt-0.5">
                {currentUser.userName}
              </h2>
              <p className="text-xs text-muted-foreground flex items-center gap-1.5 mt-0.5 truncate">
                <span className="font-mono font-semibold text-foreground">{currentUser.employeeId || "-"}</span>
                <span>•</span>
                <MapPin className="w-3 h-3 shrink-0" />
                <span className="truncate">{operationalRegion}</span>
              </p>
            </div>
          </div>
        </div>
      </Card>

      {/* Group A: Real-Time Operational Task Counters */}
      <Card className="p-4 rounded-2xl border bg-card shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
            Beban Tugas Real-Time
          </h3>
          <span className="text-[11px] text-muted-foreground">Ketuk untuk membuka antrean</span>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateToTab("daftar-tugas")}
            className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/5 hover:bg-amber-500/10 text-left transition-colors flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between">
              <ClipboardList className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              <Badge variant="secondary" className="font-mono font-bold text-xs px-1.5 py-0">
                {poolCount}
              </Badge>
            </div>
            <span className="text-xs font-semibold text-foreground leading-tight">
              Daftar Tugas
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateToTab("antar-jemput")}
            className="p-3 rounded-xl border border-blue-500/25 bg-blue-500/5 hover:bg-blue-500/10 text-left transition-colors flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between">
              <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <Badge variant="secondary" className="font-mono font-bold text-xs px-1.5 py-0">
                {deliveryCount}
              </Badge>
            </div>
            <span className="text-xs font-semibold text-foreground leading-tight">
              Antar/Jemput
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateToTab("samsat")}
            className="p-3 rounded-xl border border-purple-500/25 bg-purple-500/5 hover:bg-purple-500/10 text-left transition-colors flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between">
              <Building2 className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <Badge variant="secondary" className="font-mono font-bold text-xs px-1.5 py-0">
                {samsatCount}
              </Badge>
            </div>
            <span className="text-xs font-semibold text-foreground leading-tight">
              Proses Samsat
            </span>
          </button>
        </div>
      </Card>

      {/* Group B: 3 Approved Courier KPI Cards */}
      <Card className="p-4 rounded-2xl border bg-card shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-foreground uppercase tracking-wider">
            Ringkasan Kinerja & Klaim Pribadi
          </h3>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-center space-y-1">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mx-auto" />
            <span className="text-[11px] text-muted-foreground font-bold uppercase tracking-wider block">
              Tugas Selesai
            </span>
            <span className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 block">
              {completedTasksCount}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-primary/10 border border-primary/20 text-center space-y-1">
            <Clock className="w-4 h-4 text-primary mx-auto" />
            <span className="text-[11px] text-muted-foreground font-bold uppercase tracking-wider block">
              Tugas Aktif
            </span>
            <span className="text-xl font-bold font-mono text-primary block">
              {activeTasksCount}
            </span>
          </div>

          <div className="p-3 rounded-xl bg-muted/50 border border-border/70 text-center space-y-1">
            <Receipt className="w-4 h-4 text-foreground/80 mx-auto" />
            <span className="text-[11px] text-muted-foreground font-bold uppercase tracking-wider block">
              Klaim Cair
            </span>
            <span className="text-sm font-bold font-mono text-foreground block truncate pt-1">
              {formatShortRupiah(totalPaidReimbursement)}
            </span>
          </div>
        </div>

        <div className="pt-2 border-t border-border/60 flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onNavigateToTab("daftar-tugas")}
            className="text-xs font-semibold flex-1 min-h-[40px]"
          >
            <span>Buka Workspace Tugas</span>
            <ArrowRight className="w-3.5 h-3.5 ml-1.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onNavigateToTab("reimbursement")}
            className="text-xs font-semibold flex-1 min-h-[40px]"
          >
            <span>Pengajuan Biaya</span>
          </Button>
        </div>
      </Card>
    </section>
  );
}
