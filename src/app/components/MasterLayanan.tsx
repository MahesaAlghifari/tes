/**
 * Master Data — Layanan & Persyaratan Dokumen (Requirements)
 * Admin SUN89 — Biro Jasa Management System
 */

import { useState, useMemo } from "react";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Badge } from "./ui/badge";
import { Textarea } from "./ui/textarea";
import { Switch } from "./ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./ui/dialog";
import {
  Edit3,
  FileCheck2,
  Plus,
  X,
  RefreshCw,
  Loader2,
  FileText,
  CheckCircle2,
  Info,
  ShieldCheck,
  Lock,
  AlertTriangle,
  Layers,
} from "lucide-react";
import { toast } from "sonner";
import { useServiceStore, ServiceItem } from "../data/serviceStore";

export function MasterLayanan() {
  const { services, hasSynced, isLoading, error, refreshServices, updateService } = useServiceStore();

  const [editingService, setEditingService] = useState<ServiceItem | null>(null);

  // Form states inside edit dialog
  const [formNama, setFormNama] = useState("");
  const [formDeskripsi, setFormDeskripsi] = useState("");
  const [formRequirements, setFormRequirements] = useState<string[]>([]);
  const [formHariMin, setFormHariMin] = useState<string>("");
  const [formHariMax, setFormHariMax] = useState<string>("");
  const [formDurasiLabel, setFormDurasiLabel] = useState<string>("");
  const [formTemplateR4, setFormTemplateR4] = useState<string>("");
  const [formTemplateR2, setFormTemplateR2] = useState<string>("");
  const [formStatusAktif, setFormStatusAktif] = useState(true);
  const [newDocInput, setNewDocInput] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Sorted services based on urutan
  const sortedServices = useMemo(() => {
    return [...services].sort((a, b) => a.urutan - b.urutan);
  }, [services]);

  const handleOpenEdit = (svc: ServiceItem) => {
    setEditingService(svc);
    setFormNama(svc.nama_layanan);
    setFormDeskripsi(svc.deskripsi || "");
    setFormRequirements([...(svc.requirements || [])]);
    setFormHariMin(svc.estimasi_hari_min !== null && svc.estimasi_hari_min !== undefined ? String(svc.estimasi_hari_min) : "");
    setFormHariMax(svc.estimasi_hari_max !== null && svc.estimasi_hari_max !== undefined ? String(svc.estimasi_hari_max) : "");
    setFormDurasiLabel(svc.estimasi_durasi_label || "");
    setFormTemplateR4(svc.estimation_template_r4_id || "");
    setFormTemplateR2(svc.estimation_template_r2_id || "");
    setFormStatusAktif(svc.status_aktif === 1);
    setNewDocInput("");
    setSaveError(null);
  };

  const handleAddRequirement = (docName: string) => {
    const trimmed = docName.trim();
    if (!trimmed) return;
    if (formRequirements.some((r) => r.toLowerCase() === trimmed.toLowerCase())) {
      toast.info(`Dokumen '${trimmed}' sudah ada di dalam daftar.`);
      return;
    }
    setFormRequirements((prev) => [...prev, trimmed]);
    setNewDocInput("");
  };

  const handleRemoveRequirement = (index: number) => {
    setFormRequirements((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    if (!editingService || isSaving) return;

    const pendingDoc = newDocInput.trim();
    const finalRequirements = [...formRequirements];
    if (
      pendingDoc &&
      !finalRequirements.some((r) => r.toLowerCase() === pendingDoc.toLowerCase())
    ) {
      finalRequirements.push(pendingDoc);
    }

    setSaveError(null);
    setIsSaving(true);
    try {
      const res = await updateService(editingService.id, {
        nama_layanan: editingService.nama_layanan,
        deskripsi: formDeskripsi.trim(),
        requirements: finalRequirements,
        estimasi_hari_min: formHariMin.trim() ? Math.round(Number(formHariMin)) : null,
        estimasi_hari_max: formHariMax.trim() ? Math.round(Number(formHariMax)) : null,
        estimasi_durasi_label: formDurasiLabel.trim() || null,
        estimation_template_r4_id: formTemplateR4.trim() || null,
        estimation_template_r2_id: formTemplateR2.trim() || null,
        status_aktif: formStatusAktif ? 1 : 0,
      });

      if (res.success) {
        setNewDocInput("");
        toast.success(`Layanan '${editingService.nama_layanan}' berhasil diperbarui.`);
        setEditingService(null);
      } else {
        const msg = res.error || "Gagal memperbarui layanan.";
        setSaveError(msg);
        toast.error(msg);
      }
    } catch (err: any) {
      const msg = err?.message || "Terjadi kesalahan saat menyimpan data.";
      setSaveError(msg);
      toast.error(msg);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-4 w-full min-w-0">
      {/* Action Toolbar: Service Count & Segarkan Button */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="text-xs font-semibold px-2.5 py-1 bg-card border-border/80 text-foreground">
            {services.length} Layanan
          </Badge>
          <span className="text-xs text-muted-foreground hidden sm:inline">
            Katalog layanan terdaftar
          </span>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => refreshServices()}
          disabled={isLoading}
          className="h-9 text-xs gap-1.5 font-medium bg-card border-border/80 hover:bg-accent"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
          Segarkan
        </Button>
      </div>

      {/* Loading / Error State Banners */}
      {isLoading && sortedServices.length === 0 && (
        <Card className="p-6 border-border/80 bg-card flex items-center justify-center gap-2.5 text-xs text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
          <span>Memuat katalog Master Layanan dari database...</span>
        </Card>
      )}
      {error && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 rounded-lg border border-destructive/40 bg-destructive/10 text-xs text-destructive">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">Gagal memuat katalog Master Layanan dari server</p>
              <p className="text-[11px] opacity-90">{error}</p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void refreshServices()}
            disabled={isLoading}
            className="h-7 px-3 text-[11px] border-destructive/40 text-destructive hover:bg-destructive/15 shrink-0 gap-1.5"
          >
            <RefreshCw className={`w-3 h-3 ${isLoading ? "animate-spin" : ""}`} />
            <span>Coba Lagi</span>
          </Button>
        </div>
      )}
      {!isLoading && !error && hasSynced && sortedServices.length === 0 && (
        <Card className="p-8 border-border/80 bg-card text-center space-y-2">
          <Layers className="w-7 h-7 text-muted-foreground mx-auto" />
          <p className="text-sm font-semibold text-foreground">Belum ada layanan terdaftar di database</p>
          <p className="text-xs text-muted-foreground">
            Katalog Master Layanan pada server masih kosong.
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void refreshServices()}
            className="h-8 text-xs gap-1.5 mt-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Muat Ulang</span>
          </Button>
        </Card>
      )}

      {/* Services Grid / Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {sortedServices.map((svc) => {
          const reqCount = svc.requirements?.length || 0;

          return (
            <Card
              key={svc.id}
              className="p-5 border-border/80 hover:border-primary/40 transition-all duration-200 bg-card hover:shadow-sm flex flex-col justify-between"
            >
              <div className="space-y-3.5">
                {/* Card Top: Code, Status */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="secondary" className="font-mono text-[11px] font-normal px-2 py-0.5 border">
                      {svc.kode_layanan}
                    </Badge>
                    {svc.estimasi_durasi_label ? (
                      <Badge variant="outline" className="text-[10px] font-normal px-2 py-0.5 text-muted-foreground">
                        SLA: {svc.estimasi_hari_min ?? "-"}–{svc.estimasi_hari_max ?? "-"} hr
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] font-normal px-2 py-0.5 text-amber-600 border-amber-500/30">
                        SLA Belum Diset
                      </Badge>
                    )}
                  </div>
                  <Badge
                    variant={svc.status_aktif === 1 ? "default" : "secondary"}
                    className={`text-[10px] font-medium px-2 py-0.5 ${
                      svc.status_aktif === 1 ? "bg-emerald-600 hover:bg-emerald-700 text-white" : "opacity-60"
                    }`}
                  >
                    {svc.status_aktif === 1 ? "Aktif" : "Nonaktif"}
                  </Badge>
                </div>

                {/* Service Name & Description */}
                <div>
                  <h3 className="text-base font-semibold text-foreground group-hover:text-primary transition-colors tracking-tight leading-snug">
                    {svc.nama_layanan}
                  </h3>
                  <p className="text-xs font-normal text-muted-foreground mt-1 line-clamp-2 leading-relaxed">
                    {svc.deskripsi || "Belum ada deskripsi layanan."}
                  </p>
                </div>

                {/* Requirements / Dokumen yang dibutuhkan */}
                <div className="pt-2 border-t border-border/60 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-xs text-foreground flex items-center gap-1.5">
                      <FileCheck2 className="w-3.5 h-3.5 text-primary" />
                      Dokumen yang Dibutuhkan ({reqCount}):
                    </span>
                    {reqCount === 0 && (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400 font-normal">
                        Belum ada dokumen disetel
                      </span>
                    )}
                  </div>

                  {reqCount > 0 ? (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {svc.requirements.map((doc, idx) => (
                        <span
                          key={idx}
                          className="inline-flex items-start gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium bg-muted/60 text-foreground border border-border/60 leading-normal"
                        >
                          <FileText className="w-3 h-3 text-muted-foreground shrink-0 mt-0.5" />
                          <span className="break-words">{doc}</span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground italic font-normal">
                      Klik "Edit Layanan" untuk menambahkan poin-poin dokumen persyaratan.
                    </p>
                  )}
                </div>
              </div>

              {/* Action Button */}
              <div className="pt-4 mt-3 border-t border-border/50 flex items-center justify-between">
                <span className="text-[11px] font-normal text-muted-foreground">
                  ID: <span className="font-mono text-muted-foreground/80 font-normal">{svc.id}</span>
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleOpenEdit(svc)}
                  className="h-8 text-xs font-medium gap-1.5 hover:border-primary/50 hover:bg-primary/5"
                >
                  <Edit3 className="w-3.5 h-3.5 text-primary" />
                  Edit Layanan
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* DIALOG EDIT LAYANAN */}
      <Dialog open={!!editingService} onOpenChange={(open) => { if (!open && !isSaving) setEditingService(null); }}>
        <DialogContent className="sm:max-w-xl bg-card border-border max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2 text-foreground">
              <Edit3 className="w-5 h-5 text-primary" />
              Edit Layanan: {editingService?.kode_layanan}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Sesuaikan nama resmi layanan, keterangan deskripsi, serta poin-poin dokumen persyaratan pengurusan.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-left">
            {/* Nama Layanan (Read-Only Baku) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>Nama Layanan Resmi</span>
                <span className="text-[11px] text-muted-foreground flex items-center gap-1 font-normal">
                  <Lock className="w-3 h-3 text-muted-foreground/70" /> Terkunci (Read-Only)
                </span>
              </Label>
              <div className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border bg-muted/40 text-foreground font-semibold text-sm">
                <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                <span className="flex-1">{editingService?.nama_layanan}</span>
                <Badge variant="outline" className="font-mono text-[10px] bg-background">
                  {editingService?.kode_layanan}
                </Badge>
              </div>
            </div>

            {/* Deskripsi */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                Deskripsi Layanan
              </Label>
              <Textarea
                rows={2}
                value={formDeskripsi}
                onChange={(e) => setFormDeskripsi(e.target.value)}
                placeholder="Jelaskan proses atau detail layanan ini..."
                className="text-xs"
              />
            </div>

            {/* Dokumen Requirements (Editor Poin-poin) */}
            <div className="space-y-2.5 pt-2 border-t border-border">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <FileCheck2 className="w-4 h-4 text-primary" />
                    Persyaratan Dokumen (Requirements)
                  </Label>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    Poin-poin berkas yang wajib disiapkan pelanggan dan dibawa oleh kurir saat operasional.
                  </p>
                </div>
                <Badge variant="secondary" className="text-xs font-mono font-semibold">
                  {formRequirements.length} Poin
                </Badge>
              </div>

              {/* Current Points List */}
              <div className="p-3 rounded-lg border border-border/80 bg-muted/20 min-h-[70px] space-y-2">
                {formRequirements.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {formRequirements.map((req, idx) => (
                      <div
                        key={idx}
                        className="inline-flex items-start gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium bg-card text-foreground border border-border shadow-2xs group leading-normal max-w-full"
                      >
                        <FileText className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                        <span className="break-words">{req}</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => handleRemoveRequirement(idx)}
                          className="size-6 rounded-full text-muted-foreground hover:text-destructive hover:bg-destructive/10 ml-0.5 shrink-0"
                          aria-label={`Hapus poin dokumen ${req}`}
                          title="Hapus dokumen ini"
                        >
                          <X className="w-3 h-3" />
                        </Button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-3 text-xs text-muted-foreground flex flex-col items-center gap-1">
                    <Info className="w-4 h-4 text-muted-foreground/60" />
                    <span>Belum ada poin dokumen. Tambahkan dokumen pada formulir di bawah.</span>
                  </div>
                )}
              </div>

              {/* Input New Document Point */}
              <div className="flex items-center gap-2">
                <Input
                  value={newDocInput}
                  onChange={(e) => setNewDocInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddRequirement(newDocInput);
                    }
                  }}
                  placeholder="Ketik nama dokumen (tekan Enter untuk menambah)..."
                  className="text-xs h-9"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => handleAddRequirement(newDocInput)}
                  disabled={!newDocInput.trim()}
                  className="h-9 px-3 text-xs font-semibold gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Tambah
                </Button>
              </div>
            </div>

            {/* SLA Estimasi Hari & Template Estimasi SSOT */}
            <div className="space-y-2.5 pt-2 border-t border-border">
              <Label className="text-xs font-bold text-foreground block">
                Konfigurasi SLA Publik & Template Estimasi (Database SSOT)
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[11px]">Estimasi Hari Min</Label>
                  <Input
                    type="number"
                    min={1}
                    value={formHariMin}
                    onChange={(e) => setFormHariMin(e.target.value)}
                    placeholder="Contoh: 1"
                    className="h-8 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Estimasi Hari Max</Label>
                  <Input
                    type="number"
                    min={1}
                    value={formHariMax}
                    onChange={(e) => setFormHariMax(e.target.value)}
                    placeholder="Contoh: 3"
                    className="h-8 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Label SLA Pelanggan</Label>
                  <Input
                    value={formDurasiLabel}
                    onChange={(e) => setFormDurasiLabel(e.target.value)}
                    placeholder="Estimasi pengerjaan: 1–3 Hari Kerja"
                    className="h-8 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[11px]">Template ID Mobil (R4)</Label>
                  <Input
                    value={formTemplateR4}
                    onChange={(e) => setFormTemplateR4(e.target.value)}
                    placeholder="Opsional (kosongkan jika non-template)"
                    className="h-8 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px]">Template ID Motor (R2)</Label>
                  <Input
                    value={formTemplateR2}
                    onChange={(e) => setFormTemplateR2(e.target.value)}
                    placeholder="Opsional (kosongkan jika non-template)"
                    className="h-8 text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Status Aktif Switch */}
            <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-card">
              <div>
                <Label className="text-xs font-semibold text-foreground block">
                  Status Layanan
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Layanan aktif akan tampil dalam pilihan order pelanggan dan kalkulasi Samsat.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  checked={formStatusAktif}
                  onCheckedChange={setFormStatusAktif}
                />
                <span className={`text-xs font-semibold ${formStatusAktif ? "text-emerald-600" : "text-muted-foreground"}`}>
                  {formStatusAktif ? "Aktif" : "Nonaktif"}
                </span>
              </div>
            </div>
          </div>

          {saveError && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive font-medium">
              {saveError}
            </div>
          )}

          <DialogFooter className="mt-4 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => setEditingService(null)}
              className="text-xs px-4"
            >
              Batal
            </Button>
            <Button
              type="button"
              disabled={isSaving}
              onClick={handleSave}
              className="text-xs px-4 font-semibold gap-1.5"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Menyimpan...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Simpan Perubahan
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
