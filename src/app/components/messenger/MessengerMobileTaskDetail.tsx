import { useState, useMemo, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "../ui/dialog";
import { Button } from "../ui/button";
import { Badge } from "../ui/badge";
import { Textarea } from "../ui/textarea";
import {
  MapPin,
  Phone,
  Clock,
  Play,
  CheckCircle2,
  ExternalLink,
  MessageCircle,
  X,
  ArrowRight,
  FileCheck2,
  Save,
  Share2,
  Info,
} from "lucide-react";
import {
  MessengerTaskItem,
  getStatusDisplayLabel,
  formatMobileDeadline,
} from "../../../domain/messenger/types";
import { resolveTaskMapsLocation, sanitizeGoogleMapsUrl } from "../../../domain/messenger/mapsUrl";
import { resolveOrderDocumentRequirements } from "../../../domain/document/serviceRequirements";
import {
  startMessengerTask,
  updateMessengerTaskStatusAction,
  completeMessengerDelivery,
  completeMessengerPickup,
  completeSamsatResultPickup,
  acceptMessengerTaskAction,
  declineMessengerTaskAction,
  releasePickupTaskAction,
  releaseDeliveryTaskAction,
  UserContext,
} from "../../data/messengerTaskAdapter";
import { orderStore } from "../../data/orderStore";
import { usePricingStore } from "../../data/pricingStore";
import { serviceStore } from "../../data/serviceStore";
import { MessengerWaitingReasonDialog } from "./MessengerWaitingReasonDialog";
import { toast } from "sonner";
import { cn } from "../ui/utils";

interface MessengerMobileTaskDetailProps {
  task: MessengerTaskItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUser: UserContext;
  onTaskUpdated: () => void;
  onNavigateToSamsat?: (orderNo: string) => void;
  onAcceptTask?: (task: MessengerTaskItem) => Promise<void> | void;
  onDeclineTask?: (task: MessengerTaskItem) => void;
}

export function MessengerMobileTaskDetail({
  task,
  open,
  onOpenChange,
  currentUser,
  onTaskUpdated,
  onNavigateToSamsat,
  onAcceptTask,
  onDeclineTask,
}: MessengerMobileTaskDetailProps) {
  const [isWaitingDialogOpen, setIsWaitingDialogOpen] = useState(false);
  const [isAcceptingTask, setIsAcceptingTask] = useState(false);
  const [isDetailDeclineOpen, setIsDetailDeclineOpen] = useState(false);
  const [detailDeclineReason, setDetailDeclineReason] = useState("");
  const [isDetailDeclineSubmitting, setIsDetailDeclineSubmitting] = useState(false);

  const handleAcceptPendingTask = async () => {
    if (!task) return;
    setIsAcceptingTask(true);
    try {
      if (onAcceptTask) {
        await onAcceptTask(task);
        onTaskUpdated();
        onOpenChange(false);
        return;
      }

      const res = await acceptMessengerTaskAction(task.orderNo, task.keteranganTugas, currentUser);
      if (res.success) {
        toast.success(`Tugas ${task.orderNo} (${task.keteranganTugas}) berhasil diterima!`);
        onTaskUpdated();
        onOpenChange(false);
      } else {
        const errorMsg = res.error || "Gagal menerima tugas";
        const isConflict =
          errorMsg.toLowerCase().includes("conflict") ||
          errorMsg.toLowerCase().includes("sudah diambil") ||
          errorMsg.toLowerCase().includes("tidak tersedia");
        if (isConflict) {
          toast.error(errorMsg || "Tugas ini sudah diambil kurir lain.");
          onOpenChange(false);
        } else {
          toast.error(errorMsg);
        }
        onTaskUpdated();
      }
    } finally {
      setIsAcceptingTask(false);
    }
  };

  const handleConfirmDetailDecline = async () => {
    if (!task) return;
    setIsDetailDeclineSubmitting(true);
    try {
      const res = await declineMessengerTaskAction(
        task.orderNo,
        task.keteranganTugas,
        detailDeclineReason.trim() || undefined,
        currentUser
      );
      if (res.success) {
        toast.success(`Tugas ${task.orderNo} berhasil ditolak.`);
        setIsDetailDeclineOpen(false);
        setDetailDeclineReason("");
        onTaskUpdated();
        onOpenChange(false);
      } else {
        toast.error(res.error || "Gagal menolak tugas");
      }
    } finally {
      setIsDetailDeclineSubmitting(false);
    }
  };

  const pricing = usePricingStore();
  const samsats = pricing.getSamsats();

  // Local state for Jemput Dokumen actions
  const [isSubmittingPickup, setIsSubmittingPickup] = useState(false);
  const [isCancelPickupOpen, setIsCancelPickupOpen] = useState(false);
  const [isCancellingPickup, setIsCancellingPickup] = useState(false);
  const [isStartingTask, setIsStartingTask] = useState(false);

  // Read-only Document Requirements (Snapshot first -> Master DB fallback, conservative condition filtering)
  const documentRequirements = useMemo(() => {
    if (!task?.rawOrder) {
      return {
        items: [],
        source: "UNAVAILABLE" as const,
        warningNotice: "Data order tidak tersedia.",
      };
    }
    const reqDetail = serviceStore.getOrderRequirementsDetail(task.rawOrder);
    return resolveOrderDocumentRequirements(task.rawOrder, reqDetail);
  }, [task?.rawOrder]);

  const [isSubmittingDelivery, setIsSubmittingDelivery] = useState(false);

  // Local state for Samsat Result Pickup completion form
  const [isSubmittingSamsatPickup, setIsSubmittingSamsatPickup] = useState(false);

  // Scope C: Save Progress & Handover State (Tetap Pegang vs Serahkan ke Tim)
  const [isSaveProgressOpen, setIsSaveProgressOpen] = useState(false);
  const [saveProgressReleaseToPool, setSaveProgressReleaseToPool] = useState(false);
  const [isSavingProgress, setIsSavingProgress] = useState(false);

  const handleConfirmSaveProgress = async () => {
    if (!task) return;
    setIsSavingProgress(true);
    try {
      if (saveProgressReleaseToPool) {
        let res: { success: boolean; error?: string };
        if (task.keteranganTugas === "Jemput Dokumen") {
          res = await releasePickupTaskAction(task.orderNo, currentUser);
        } else if (task.keteranganTugas === "Pengantaran Dokumen") {
          res = await releaseDeliveryTaskAction(task.orderNo, currentUser);
        } else {
          res = { success: false, error: "Workflow tidak mendukung serah terima tugas" };
        }

        if (res.success) {
          toast.success("Tugas berhasil disimpan dan diserahkan ke tim (Daftar Tugas)!");
          setIsSaveProgressOpen(false);
          onOpenChange(false);
          onTaskUpdated();
        } else {
          toast.error(res.error || "Gagal menyerahkan tugas ke tim");
        }
      } else {
        if (task.keteranganTugas === "Jemput Dokumen") {
          toast.success("Tugas penjemputan tetap dipegang dan siap diselesaikan!");
        } else if (task.keteranganTugas === "Pengantaran Dokumen") {
          toast.success("Tugas pengantaran tetap dipegang dan status siap diselesaikan!");
        }
        setIsSaveProgressOpen(false);
        onTaskUpdated();
      }
    } finally {
      setIsSavingProgress(false);
    }
  };

  if (!task) return null;

  const isStartable =
    task.status === "Belum Diambil" ||
    task.statusCode === "NOT_STARTED" ||
    task.statusCode === "READY";
  const isInProgress =
    task.status === "Dalam Proses" || task.statusCode === "IN_PROGRESS";
  const isCompleted =
    task.status === "Selesai" || task.statusCode === "COMPLETED";

  const roleLower = (currentUser.role || "").toLowerCase();
  const canManagePickup =
    roleLower === "administrator" ||
    roleLower === "admin" ||
    !task.assignedMessengerId ||
    task.assignedMessengerId === currentUser.employeeId ||
    (currentUser.userName && task.messenger === currentUser.userName);

  const cleanPhone = task.phone ? task.phone.replace(/[^0-9]/g, "") : "";
  const waNumber = cleanPhone.startsWith("0") ? `62${cleanPhone.slice(1)}` : cleanPhone;
  const resolvedMap = resolveTaskMapsLocation({
    taskType: task.keteranganTugas,
    order: task.rawOrder,
    fallbackLocation: task.lokasi,
    samsatOffices: samsats,
  });
  const mapsUrl = resolvedMap.url;

  const handleStartTask = async () => {
    if (!task || isStartingTask) return;
    setIsStartingTask(true);
    try {
      const res = await startMessengerTask(task.orderNo, currentUser);
      if (res.success) {
        toast.success(`Tugas ${task.orderNo} berhasil dimulai!`);
        onTaskUpdated();
      } else {
        toast.error(res.error || "Gagal memulai tugas");
      }
    } catch (err: any) {
      toast.error(err?.message || "Gagal memulai tugas");
    } finally {
      setIsStartingTask(false);
    }
  };

  const handleWaitingReasonSubmit = async (reason: string) => {
    const res = await updateMessengerTaskStatusAction(
      task.orderNo,
      "WAITING",
      { taskType: task.keteranganTugas, waitingReason: reason },
      currentUser
    );
    if (res.success) {
      toast.info(`Status tugas diubah menjadi Menunggu: ${reason}`);
      setIsWaitingDialogOpen(false);
      onTaskUpdated();
    } else {
      toast.error(res.error || "Gagal mengubah status tugas");
    }
  };

  const handleCompletePickup = async () => {
    if (!task || isSubmittingPickup) return;
    setIsSubmittingPickup(true);
    try {
      const res = await completeMessengerPickup(task.orderNo, {}, currentUser);
      if (res.success) {
        toast.success(`Penjemputan dokumen untuk order ${task.orderNo} selesai!`);
        onTaskUpdated();
        onOpenChange(false);
      } else {
        toast.error(res.error || "Gagal menyelesaikan penjemputan");
      }
    } finally {
      setIsSubmittingPickup(false);
    }
  };

  const handleConfirmCancelPickup = async () => {
    if (!task || isCancellingPickup) return;
    setIsCancellingPickup(true);
    try {
      const res = await releasePickupTaskAction(task.orderNo, currentUser);
      if (res.success) {
        toast.success(`Penugasan Jemput Dokumen ${task.orderNo} dibatalkan dan dikembalikan ke antrean.`);
        setIsCancelPickupOpen(false);
        onTaskUpdated();
        onOpenChange(false);
      } else {
        toast.error(res.error || "Gagal membatalkan penugasan jemput dokumen.");
      }
    } finally {
      setIsCancellingPickup(false);
    }
  };

  const handleCompleteDelivery = async () => {
    if (!task || isSubmittingDelivery) return;
    setIsSubmittingDelivery(true);
    try {
      const res = await completeMessengerDelivery(task.orderNo, undefined, currentUser);

      if (res.success) {
        toast.success(`Pengantaran order ${task.orderNo} berhasil diselesaikan!`);
        onTaskUpdated();
        onOpenChange(false);
      } else {
        toast.error(res.error || "Gagal menyelesaikan pengantaran");
      }
    } finally {
      setIsSubmittingDelivery(false);
    }
  };

  const handleCompleteSamsatResultPickupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingSamsatPickup(true);
    try {
      const res = await completeSamsatResultPickup(task.orderNo, undefined, currentUser);

      if (res.success) {
        toast.success(`Dokumen hasil Samsat untuk order ${task.orderNo} berhasil diserahkan ke kantor!`);
        onTaskUpdated();
        onOpenChange(false);
      } else {
        toast.error(res.error || "Gagal memperbarui status penyerahan dokumen");
      }
    } finally {
      setIsSubmittingSamsatPickup(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg w-full max-h-[92vh] overflow-y-auto p-0 gap-0 text-left border-border bg-card">
          {/* Header */}
          <div className="sticky top-0 z-20 bg-card border-b border-border/80 px-4 py-3.5 flex items-center justify-between">
            <div className="min-w-0 pr-2">
              <div className="flex items-center gap-2 flex-wrap">
                <DialogTitle asChild>
                  <span className="font-bold text-lg sm:text-xl text-foreground tracking-tight">
                    {task.orderNo}
                  </span>
                </DialogTitle>
                <Badge variant="outline" className="text-xs font-semibold px-2 py-0.5">
                  {task.keteranganTugas}
                </Badge>
              </div>
              <DialogDescription asChild>
                <p className="text-sm sm:text-base text-muted-foreground mt-0.5 truncate">
                  {task.customer} • <span className="font-mono text-foreground font-bold">{task.nopol}</span>
                  {task.rawOrder.jenisKendaraan && (
                    <span className="text-xs text-muted-foreground ml-1 font-medium">({task.rawOrder.jenisKendaraan}{task.rawOrder.tahunKendaraan ? ` • ${task.rawOrder.tahunKendaraan}` : ""})</span>
                  )}
                </p>
              </DialogDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="h-10 w-10 p-0 rounded-full shrink-0"
              aria-label="Tutup Detail"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>

          <div className="p-4 sm:p-5 space-y-4 pb-24">
            {/* Status & Deadline Banner */}
            <div className="flex items-center justify-between p-3.5 rounded-xl bg-muted/40 border border-border/60">
              <div>
                <span className="text-xs text-muted-foreground uppercase font-bold tracking-wider block">
                  Status Tugas
                </span>
                <span className="text-sm sm:text-base font-bold text-foreground">
                  {getStatusDisplayLabel(task.statusCode || task.status)}
                </span>
                {task.waitingReason && (
                  <p className="text-xs text-amber-600 dark:text-amber-400 mt-1 font-medium">
                    Kendala: {task.waitingReason}
                  </p>
                )}
              </div>

              <div className="text-right">
                <span className="text-xs text-muted-foreground uppercase font-bold tracking-wider block">
                  Batas Waktu
                </span>
                <span className="text-sm sm:text-base font-semibold text-foreground">
                  {formatMobileDeadline(task.deadlineAt)}
                </span>
              </div>
            </div>

            {/* Quick Contact & Navigation Actions */}
            <div className="p-4 rounded-xl border border-border/80 bg-card space-y-3">
              <div className="flex items-start gap-2.5">
                <MapPin className="w-5 h-5 text-primary shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <span className="font-bold text-sm sm:text-base text-foreground block">Alamat Operasional</span>
                  <p className="text-sm text-muted-foreground mt-1 leading-relaxed">{task.lokasi}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5 pt-2.5 border-t border-border/60">
                {task.phone ? (
                  <a
                    href={`tel:${task.phone}`}
                    className="flex flex-col items-center justify-center py-2.5 px-1 min-h-[48px] rounded-xl border border-border bg-muted/40 hover:bg-muted text-foreground text-center transition-colors"
                  >
                    <Phone className="w-4 h-4 text-emerald-600 mb-1" />
                    <span className="text-xs font-semibold">Telepon</span>
                  </a>
                ) : (
                  <div className="flex flex-col items-center justify-center py-2.5 px-1 min-h-[48px] rounded-xl border border-border/40 opacity-50 text-center">
                    <Phone className="w-4 h-4 text-muted-foreground mb-1" />
                    <span className="text-xs">Tanpa No</span>
                  </div>
                )}

                {waNumber ? (
                  <a
                    href={`https://wa.me/${waNumber}?text=Halo%20${encodeURIComponent(task.customer)},%20saya%20${encodeURIComponent(currentUser.userName)}%20dari%20Biro%20Jasa%20terkait%20order%20${task.orderNo}`}
                    target="_blank"
                    rel="noreferrer"
                    className="flex flex-col items-center justify-center py-2.5 px-1 min-h-[48px] rounded-xl border border-border bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-center transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 text-emerald-600 mb-1" />
                    <span className="text-xs font-semibold">WhatsApp</span>
                  </a>
                ) : (
                  <div className="flex flex-col items-center justify-center py-2.5 px-1 min-h-[48px] rounded-xl border border-border/40 opacity-50 text-center">
                    <MessageCircle className="w-4 h-4 text-muted-foreground mb-1" />
                    <span className="text-xs">WhatsApp</span>
                  </div>
                )}

                {mapsUrl ? (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex flex-col items-center justify-center py-2.5 px-1 min-h-[48px] rounded-xl border border-border bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-blue-300 text-center transition-colors"
                    title={resolvedMap.isConfiguredInvalidUrl ? "URL peta tidak valid — dialihkan ke pencarian alamat" : "Buka di Google Maps"}
                  >
                    <ExternalLink className="w-4 h-4 text-blue-600 mb-1" />
                    <span className="text-xs font-semibold">Google Maps</span>
                  </a>
                ) : (
                  <div className="flex flex-col items-center justify-center py-2.5 px-1 min-h-[48px] rounded-xl border border-border/40 opacity-50 text-center">
                    <ExternalLink className="w-4 h-4 text-muted-foreground mb-1" />
                    <span className="text-xs">Tanpa Peta</span>
                  </div>
                )}
              </div>
            </div>

            {/* Admin Notes / Instructions for Pickup & Samsat only (removed from Messenger Delivery interface) */}
            {((task.rawOrder.catatanPenjadwalan && task.keteranganTugas === "Jemput Dokumen") ||
              (task.rawOrder.catatanSamsat && (task.keteranganTugas === "Proses Samsat" || task.keteranganTugas === "Jemput Hasil Samsat"))) && (
              <div className="p-4 rounded-xl border border-blue-500/30 bg-blue-500/10 text-xs sm:text-sm text-blue-950 dark:text-blue-100 space-y-2 shadow-sm">
                <div className="font-bold flex items-center gap-2 text-blue-700 dark:text-blue-400">
                  <Info className="w-4 h-4 shrink-0" />
                  <span>Instruksi & Catatan dari Admin Kantor:</span>
                </div>
                {task.rawOrder.catatanPenjadwalan && task.keteranganTugas === "Jemput Dokumen" && (
                  <div>
                    <span className="font-semibold text-blue-800 dark:text-blue-300">Catatan Penjemputan: </span>
                    <span className="whitespace-pre-wrap">{task.rawOrder.catatanPenjadwalan}</span>
                  </div>
                )}
                {task.rawOrder.catatanSamsat && (task.keteranganTugas === "Proses Samsat" || task.keteranganTugas === "Jemput Hasil Samsat") && (
                  <div>
                    <span className="font-semibold text-blue-800 dark:text-blue-300">Catatan Samsat: </span>
                    <span className="whitespace-pre-wrap">{task.rawOrder.catatanSamsat}</span>
                  </div>
                )}
              </div>
            )}

            {/* === WORKFLOW SECTION: JEMPUT DOKUMEN === */}
            {task.keteranganTugas === "Jemput Dokumen" && (
              <div className="space-y-4">
                {/* Read-only Service Document Requirements (no checkboxes, no photo upload) */}
                <div className="p-4 rounded-xl border border-border bg-card space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="text-xs sm:text-sm font-bold text-foreground uppercase tracking-wider">
                        Persyaratan Dokumen Layanan
                      </h4>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        Daftar persyaratan dokumen berdasarkan layanan {task.rawOrder?.layanan || "order ini"}.
                      </p>
                    </div>
                  </div>

                  {documentRequirements.items.length > 0 ? (
                    <ul className="space-y-2 pt-1">
                      {documentRequirements.items.map((doc) => (
                        <li
                          key={doc.id}
                          className="flex items-center justify-between gap-3 p-3 rounded-xl border border-border/80 bg-muted/30"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0 mt-1.5" />
                            <span className="text-xs sm:text-sm font-medium text-foreground leading-snug break-words">
                              {doc.label}
                            </span>
                          </div>
                          <Badge variant="outline" className="text-[10px] text-muted-foreground shrink-0">
                            {doc.required ? "Wajib" : "Opsional"}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-muted-foreground italic py-2">
                      {documentRequirements.warningNotice || "Daftar persyaratan layanan tidak tersedia."}
                    </p>
                  )}
                </div>

                {/* Bukti Penjemputan Tersimpan (historical record when completed) */}
                {task.rawOrder.pickupProof && (
                  <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/20 dark:bg-emerald-950/20 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        Penjemputan Terverifikasi
                      </span>
                      {task.rawOrder.pickupProof.completedAt && (
                        <span className="text-xs text-muted-foreground font-mono">
                          {new Date(task.rawOrder.pickupProof.completedAt).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      )}
                    </div>
                    {task.rawOrder.pickupProof.photoProofUrl && (
                      <img
                        src={task.rawOrder.pickupProof.photoProofUrl}
                        alt="Bukti penjemputan"
                        className="w-full max-h-48 object-cover rounded-lg border border-border"
                      />
                    )}
                    {task.rawOrder.pickupProof.catatanKendala && (
                      <p className="text-xs text-foreground/80 italic bg-card p-2 rounded-lg border border-border/60">
                        Kendala Lapangan: "{task.rawOrder.pickupProof.catatanKendala}"
                      </p>
                    )}
                    {task.rawOrder.pickupProof.notes && (
                      <p className="text-xs text-foreground/80 italic bg-card p-2 rounded-lg border border-border/60">
                        Catatan: "{task.rawOrder.pickupProof.notes}"
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* === WORKFLOW SECTION: JEMPUT HASIL SAMSAT === */}
            {task.keteranganTugas === "Jemput Hasil Samsat" && (
              <div className="space-y-4">
                {/* Selesaikan Penjemputan Hasil Form (When in progress) */}
                {isInProgress && (
                  <form onSubmit={handleCompleteSamsatResultPickupSubmit} className="p-4 rounded-xl border border-border bg-card space-y-3.5">
                    <div>
                      <h4 className="text-sm sm:text-base font-bold text-foreground uppercase tracking-wider">
                        Serahkan Dokumen ke Kantor
                      </h4>
                      <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">
                        Konfirmasi penyerahan fisik berkas hasil Samsat kepada tim Admin di kantor.
                      </p>
                    </div>

                    <Button
                      type="submit"
                      disabled={isSubmittingSamsatPickup}
                      className="w-full bg-blue-600 hover:bg-blue-700 text-white text-base font-semibold min-h-[48px] rounded-xl shadow-xs"
                    >
                      <CheckCircle2 className="w-4 h-4 mr-2" />
                      {isSubmittingSamsatPickup ? "Menyimpan..." : "Dokumen Diserahkan ke Kantor"}
                    </Button>
                  </form>
                )}

                {/* Status Dokumen Telah Diterima di Kantor */}
                {task.rawOrder.samsatPickupStatus === "Dokumen Samsat Diterima di Kantor" && (
                  <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/20 dark:bg-emerald-950/20 space-y-2">
                    <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                      Dokumen Samsat Diterima di Kantor
                    </span>
                    <p className="text-xs text-muted-foreground font-mono">
                      {task.rawOrder.samsatPickupCompletedAt && new Date(task.rawOrder.samsatPickupCompletedAt).toLocaleString("id-ID")}
                    </p>
                    {task.rawOrder.samsatPickupNotes && (
                      <p className="text-xs text-foreground/80 italic bg-card p-2 rounded-lg border border-border/60">
                        Catatan: "{task.rawOrder.samsatPickupNotes}"
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* === WORKFLOW SECTION: PENGANTARAN DOKUMEN === */}
            {task.keteranganTugas === "Pengantaran Dokumen" && (
              <div className="space-y-4">
                {/* Section 4: Alamat Pengantaran Dokumen (Authoritative from Admin) */}
                <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-50/10 dark:bg-emerald-950/10 space-y-2">
                  <div className="flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    <h4 className="text-xs sm:text-sm font-bold text-foreground uppercase tracking-wider">
                      Alamat Pengantaran Dokumen
                    </h4>
                  </div>
                  {task.rawOrder.alamatPengantaran && (task.rawOrder.alamatPengantaran.detail || task.rawOrder.alamatPengantaran.kota || task.rawOrder.alamatPengantaran.kecamatan) ? (
                    <div className="space-y-1 text-xs sm:text-sm pt-1">
                      <p className="font-bold text-foreground">
                        {task.rawOrder.alamatPengantaran.detail}
                      </p>
                      {(task.rawOrder.alamatPengantaran.rtRw || task.rawOrder.alamatPengantaran.nomor) && (
                        <p className="text-xs text-muted-foreground">
                          {task.rawOrder.alamatPengantaran.rtRw ? `RT/RW: ${task.rawOrder.alamatPengantaran.rtRw}` : ""}{task.rawOrder.alamatPengantaran.rtRw && task.rawOrder.alamatPengantaran.nomor ? " • " : ""}{task.rawOrder.alamatPengantaran.nomor ? `No. ${task.rawOrder.alamatPengantaran.nomor}` : ""}
                        </p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        {[task.rawOrder.alamatPengantaran.kelurahan, task.rawOrder.alamatPengantaran.kecamatan, task.rawOrder.alamatPengantaran.kota].filter(Boolean).join(", ")}
                      </p>
                      {task.rawOrder.alamatPengantaran.landmark && (
                        <p className="text-xs text-primary/90 font-medium">Patokan: {task.rawOrder.alamatPengantaran.landmark}</p>
                      )}
                      {sanitizeGoogleMapsUrl(task.rawOrder.alamatPengantaran.mapsUrl) && (
                        <a
                          href={sanitizeGoogleMapsUrl(task.rawOrder.alamatPengantaran.mapsUrl)!}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline pt-1"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> Buka Google Maps Pengantaran
                        </a>
                      )}
                    </div>
                  ) : task.rawOrder.detailAlamatPengembalian ? (
                    <p className="text-xs sm:text-sm text-foreground font-medium pt-1">
                      {task.rawOrder.detailAlamatPengembalian}
                    </p>
                  ) : (
                    <p className="text-xs sm:text-sm text-muted-foreground italic pt-1">
                      Alamat pengantaran belum diisi di sistem Admin.
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* === WORKFLOW SECTION: PROSES SAMSAT === */}
            {task.keteranganTugas === "Proses Samsat" && (
              <div className="p-4 sm:p-5 rounded-xl border border-purple-200 dark:border-purple-900 bg-purple-50/30 dark:bg-purple-950/20 space-y-3 text-center">
                <h4 className="text-sm sm:text-base font-bold text-purple-950 dark:text-purple-200 uppercase tracking-wider">
                  Pengurusan Komponen Samsat
                </h4>
                <p className="text-sm text-muted-foreground leading-relaxed">
                  Kelola progres loket Samsat, estimasi durasi, dan tambah komponen langsung pada tab <strong>Proses Samsat</strong>.
                </p>
                {onNavigateToSamsat && (
                  <Button
                    onClick={() => {
                      onOpenChange(false);
                      onNavigateToSamsat(task.orderNo);
                    }}
                    className="bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold min-h-[44px] px-5 rounded-xl shadow-xs"
                  >
                    Buka Pengurusan Samsat <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Sticky Bottom Actions Bar with touch target >= 48px */}
          <div className="sticky bottom-0 z-20 bg-card border-t border-border px-4 py-3 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 shadow-lg">
            {task.acceptanceStatus === "PENDING" ? (
              <>
                <Button
                  variant="outline"
                  disabled={isAcceptingTask}
                  onClick={() => {
                    if (onDeclineTask) {
                      onDeclineTask(task);
                      onOpenChange(false);
                    } else {
                      setIsDetailDeclineOpen(true);
                    }
                  }}
                  className="h-12 min-h-[48px] px-5 text-sm font-semibold rounded-xl border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <X className="w-4 h-4 mr-1.5" />
                  Tolak Tugas
                </Button>

                <Button
                  disabled={isAcceptingTask}
                  onClick={handleAcceptPendingTask}
                  className="h-12 min-h-[48px] px-6 text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-md flex-1"
                >
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  {isAcceptingTask ? "Memproses..." : "Terima Tugas Ini"}
                </Button>
              </>
            ) : (
              <>
                {task.keteranganTugas === "Jemput Dokumen" && !isCompleted && canManagePickup && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isCancellingPickup || isSubmittingPickup || isStartingTask}
                    onClick={() => setIsCancelPickupOpen(true)}
                    className="text-sm text-rose-600 border-rose-300 dark:border-rose-800 hover:bg-rose-50 dark:hover:bg-rose-950 min-h-[48px] h-12 px-4 rounded-xl shrink-0"
                  >
                    <X className="w-4 h-4 mr-1.5 shrink-0" />
                    <span>Batalkan</span>
                  </Button>
                )}

                {task.keteranganTugas !== "Jemput Dokumen" && !isCompleted && (
                  <Button
                    variant="outline"
                    onClick={() => setIsWaitingDialogOpen(true)}
                    className="text-sm text-amber-600 border-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950 min-h-[48px] h-12 px-4 rounded-xl shrink-0"
                  >
                    <Clock className="w-4 h-4 mr-1.5" />
                    Kendala
                  </Button>
                )}

                {isStartable && (
                  <Button
                    onClick={handleStartTask}
                    disabled={isStartingTask || isCancellingPickup}
                    className="bg-primary hover:bg-primary/90 text-primary-foreground text-sm sm:text-base font-semibold min-h-[48px] h-12 px-4 sm:px-5 flex-1 min-w-0 rounded-xl shadow-xs"
                  >
                    <Play className="w-4 h-4 mr-1.5 fill-current shrink-0" />
                    <span className="truncate">{isStartingTask ? "Memulai Tugas..." : "Mulai Tugas"}</span>
                  </Button>
                )}

                {isInProgress && task.keteranganTugas === "Jemput Dokumen" && (
                  <Button
                    type="button"
                    onClick={handleCompletePickup}
                    disabled={isSubmittingPickup || isCancellingPickup}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm sm:text-base font-semibold min-h-[48px] h-12 px-4 sm:px-5 flex-1 min-w-0 rounded-xl shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1.5 shrink-0" />
                    <span className="truncate">
                      {isSubmittingPickup ? "Menyimpan..." : "Selesaikan Jemput Dokumen"}
                    </span>
                  </Button>
                )}

                {isInProgress && task.keteranganTugas === "Pengantaran Dokumen" && (
                  <Button
                    type="button"
                    onClick={handleCompleteDelivery}
                    disabled={isSubmittingDelivery}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm sm:text-base font-semibold min-h-[48px] h-12 px-4 sm:px-5 flex-1 min-w-[200px] rounded-xl shadow-xs"
                  >
                    <CheckCircle2 className="w-4 h-4 mr-2 shrink-0" />
                    <span className="truncate">
                      {isSubmittingDelivery ? "Menyelesaikan..." : "Selesaikan Pengantaran (Stage 8)"}
                    </span>
                  </Button>
                )}

                {isCompleted && (
                  <div className="text-sm text-emerald-600 font-bold flex items-center gap-1.5 min-h-[48px]">
                    <CheckCircle2 className="w-5 h-5" /> Tugas Selesai
                  </div>
                )}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>


      {/* Scope C: Save Progress & Handover Dialog (Tetap Pegang vs Serahkan ke Tim) */}
      <Dialog open={isSaveProgressOpen} onOpenChange={setIsSaveProgressOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl p-5 text-left">
          <DialogTitle className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
            <Save className="w-5 h-5 text-primary" />
            Simpan Progres Tugas
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Pilih apakah Anda akan tetap memegang tugas ini atau menyerahkan sisa pekerjaan ke tim (Daftar Tugas).
          </DialogDescription>

          <div className="space-y-3 py-2 text-sm">
            <div className="grid grid-cols-1 gap-2.5">
              <button
                type="button"
                onClick={() => setSaveProgressReleaseToPool(false)}
                className={cn(
                  "p-3.5 rounded-xl border text-left transition-all",
                  !saveProgressReleaseToPool
                    ? "border-primary bg-primary/10 shadow-2xs"
                    : "border-border hover:bg-muted/50"
                )}
              >
                <p className="text-sm font-bold text-foreground">
                  Tetap Pegang Tugas Ini
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Progres saat ini tersimpan dan Anda tetap menjadi penanggung jawab tugas ini.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSaveProgressReleaseToPool(true)}
                className={cn(
                  "p-3.5 rounded-xl border text-left transition-all",
                  saveProgressReleaseToPool
                    ? "border-amber-600 bg-amber-500/10 shadow-2xs"
                    : "border-border hover:bg-muted/50"
                )}
              >
                <p className="text-sm font-bold text-foreground flex items-center gap-1.5">
                  <Share2 className="w-4 h-4 text-amber-600" />
                  Serahkan ke Tim (Kembalikan ke Daftar Tugas)
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Progres saat ini tersimpan. Tugas akan kembali ke Daftar Tugas (Pool) agar dapat dilanjutkan oleh rekan kurir lain.
                </p>
              </button>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              disabled={isSavingProgress}
              onClick={() => setIsSaveProgressOpen(false)}
              className="h-11 px-4 text-sm font-semibold rounded-xl"
            >
              Batal
            </Button>
            <Button
              onClick={handleConfirmSaveProgress}
              disabled={isSavingProgress}
              className={cn(
                "h-11 px-5 text-sm font-bold rounded-xl text-white shadow-xs",
                saveProgressReleaseToPool
                  ? "bg-amber-600 hover:bg-amber-700"
                  : "bg-primary hover:bg-primary/90"
              )}
            >
              {isSavingProgress
                ? "Menyimpan..."
                : saveProgressReleaseToPool
                ? "Simpan & Serahkan ke Tim"
                : "Simpan Progres"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Waiting Reason Dialog */}
      <MessengerWaitingReasonDialog
        open={isWaitingDialogOpen}
        onOpenChange={setIsWaitingDialogOpen}
        onSubmit={handleWaitingReasonSubmit}
      />

      {/* Cancel Pickup Assignment Confirmation Dialog (Choice A: Release to Unassigned Pool only) */}
      <Dialog
        open={isCancelPickupOpen}
        onOpenChange={(open) => {
          if (!open && !isCancellingPickup) {
            setIsCancelPickupOpen(false);
          }
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl p-5 text-left">
          <DialogTitle className="text-lg font-bold text-rose-600 flex items-center gap-2">
            <X className="w-5 h-5" />
            Batalkan Penugasan Jemput Dokumen?
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Tindakan ini hanya membatalkan dan melepas penugasan Jemput Dokumen dari Anda. Tugas akan kembali ke antrean dengan status belum ditugaskan, dan order tidak akan dibatalkan.
          </DialogDescription>

          <div className="p-3 rounded-xl bg-muted/60 space-y-1 border border-border my-2 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Nomor Order:</span>
              <span className="font-bold text-foreground font-mono">{task.orderNo}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Customer:</span>
              <span className="font-semibold text-foreground">{task.customer}</span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              disabled={isCancellingPickup}
              onClick={() => setIsCancelPickupOpen(false)}
              className="h-11 px-4 text-sm font-semibold rounded-xl"
            >
              Kembali
            </Button>
            <Button
              onClick={handleConfirmCancelPickup}
              disabled={isCancellingPickup}
              className="h-11 px-5 text-sm font-bold rounded-xl bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
            >
              {isCancellingPickup ? "Melepas..." : "Ya, Batalkan Penugasan"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Detail Decline Confirmation Dialog */}
      <Dialog
        open={isDetailDeclineOpen}
        onOpenChange={(open) => {
          if (!open) {
            setIsDetailDeclineOpen(false);
            setDetailDeclineReason("");
          }
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl p-5 text-left">
          <DialogTitle className="text-lg font-bold text-rose-600 flex items-center gap-2">
            <X className="w-5 h-5" />
            Tolak Penugasan
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Apakah Anda yakin ingin menolak tugas ini? Tugas akan dikembalikan ke status belum ditugaskan agar dapat dialihkan oleh Admin.
          </DialogDescription>

          <div className="space-y-3 py-2 text-sm">
            <div className="p-3 rounded-xl bg-muted/60 space-y-1 border border-border">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Nomor Order:</span>
                <span className="font-bold text-foreground font-mono">{task.orderNo}</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">Tugas:</span>
                <span className="font-semibold text-primary">{task.keteranganTugas}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Alasan Penolakan <span className="text-muted-foreground text-[10px] font-normal">(opsional)</span>
              </label>
              <Textarea
                value={detailDeclineReason}
                onChange={(e) => setDetailDeclineReason(e.target.value)}
                placeholder="Catatan penolakan tugas (opsional)..."
                rows={3}
                className="text-sm rounded-xl"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              variant="outline"
              disabled={isDetailDeclineSubmitting}
              onClick={() => setIsDetailDeclineOpen(false)}
              className="h-11 px-4 text-sm font-semibold rounded-xl"
            >
              Batal
            </Button>
            <Button
              onClick={handleConfirmDetailDecline}
              disabled={isDetailDeclineSubmitting}
              className="h-11 px-5 text-sm font-bold rounded-xl bg-rose-600 hover:bg-rose-700 text-white shadow-xs"
            >
              {isDetailDeclineSubmitting ? "Menolak..." : "Ya, Tolak Tugas"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
