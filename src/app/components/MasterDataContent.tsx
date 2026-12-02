import { useState, lazy } from "react";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "./ui/dialog";
import { Label } from "./ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { EnhancedTable } from "./EnhancedTable";
import { toast } from "sonner";
import { AlertTriangle, AlertCircle, RefreshCw, Loader2 } from "lucide-react";
import { useKaryawanPengguna } from "../data/karyawanPenggunaAdapter";
import { useSystemSettings } from "../data/systemSettingsStore";
import { usePricingStore } from "../data/pricingStore";
import { PermanentErasureDialog } from "./PermanentErasureDialog";
import { exportToCSV, exportToPrintablePDF } from "../utils/exportUtils";

// Route-tab lazy code splitting so switching to lightweight tabs (e.g. Layanan)
// does not download or evaluate heavy modules (BiayaLayanan, HargaDasarSamsat, etc.)
const BiayaLayanan = lazy(() => import("./BiayaLayanan").then((m) => ({ default: m.BiayaLayanan })));
const ManajemenPengguna = lazy(() => import("./ManajemenPengguna").then((m) => ({ default: m.ManajemenPengguna })));
const HargaDasarSamsat = lazy(() => import("./HargaDasarSamsat").then((m) => ({ default: m.HargaDasarSamsat })));
const MetodePembayaranMaster = lazy(() => import("./MetodePembayaranMaster").then((m) => ({ default: m.MetodePembayaranMaster })));
const MasterLayanan = lazy(() => import("./MasterLayanan").then((m) => ({ default: m.MasterLayanan })));
const WilayahSamsatManager = lazy(() => import("./WilayahSamsatManager").then((m) => ({ default: m.WilayahSamsatManager })));

interface MasterDataContentProps {
  tab: string;
}

export function MasterDataContent({ tab }: MasterDataContentProps) {
  if (tab === "samsat") return <WilayahSamsatManager />;
  if (tab === "karyawan") return <KaryawanMasterView />;
  if (tab === "layanan") return <MasterLayanan />;
  if (tab === "metode-pembayaran") return <MetodePembayaranMaster />;
  if (tab === "biaya-layanan") return <BiayaLayanan />;
  if (tab === "harga-dasar-samsat") return <HargaDasarSamsat />;
  if (tab === "pengguna") return <ManajemenPengguna />;

  return <div>Content not found</div>;
}

function KaryawanMasterView() {
  const { operationalDefaults } = useSystemSettings();
  const defaultWilayah = operationalDefaults.defaultSamsatWilayah || "";
  const {
    karyawan: karyawanData,
    isKaryawanLoading,
    karyawanError,
    isKaryawanStale,
    refresh: refreshKaryawanBase,
    addKaryawan,
    updateKaryawan,
  } = useKaryawanPengguna();
  const refreshKaryawan = () => refreshKaryawanBase({ target: "employees" });

  const [isAddKaryawanOpen, setIsAddKaryawanOpen] = useState(false);
  const [isEditKaryawanOpen, setIsEditKaryawanOpen] = useState(false);
  const [isDeleteKaryawanOpen, setIsDeleteKaryawanOpen] = useState(false);
  const [selectedKaryawan, setSelectedKaryawan] = useState<any>(null);
  const [isSubmittingKaryawan, setIsSubmittingKaryawan] = useState(false);
  const [karyawanFormError, setKaryawanFormError] = useState("");
  const [isEmailManuallyEdited, setIsEmailManuallyEdited] = useState(false);

  const [karyawanForm, setKaryawanForm] = useState({
    nama: "", jabatan: "ADMIN" as any, email: "", wilayah: defaultWilayah, noHp: "", status: "Aktif" as any,
    jenisKelamin: "Laki-laki" as any, alamat: "", tanggalBergabung: "", tanggalLahir: "2000-01-01",
    nikKtp: ""
  });

  const validateKaryawanForm = (): string | null => {
    const trimmedName = karyawanForm.nama.trim();
    const trimmedEmail = karyawanForm.email.trim();
    const trimmedNik = (karyawanForm.nikKtp || "").trim();

    if (!trimmedName || !karyawanForm.jabatan || !trimmedEmail) {
      return "Harap lengkapi Nama Lengkap, Jabatan, dan Email!";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      return "Format email tidak valid.";
    }
    if (trimmedNik && !/^\d{16}$/.test(trimmedNik)) {
      return "NIK KTP harus terdiri dari tepat 16 digit angka (atau kosongkan untuk otomatis).";
    }
    return null;
  };

  // Karyawan handlers
  const handleAddKaryawan = async () => {
    const validationErr = validateKaryawanForm();
    if (validationErr) {
      setKaryawanFormError(validationErr);
      toast.error(validationErr);
      return;
    }

    setKaryawanFormError("");
    try {
      setIsSubmittingKaryawan(true);
      const created = await addKaryawan({
        nama: karyawanForm.nama.trim(),
        jabatan: karyawanForm.jabatan,
        email: karyawanForm.email.trim(),
        wilayah: karyawanForm.wilayah,
        noHp: karyawanForm.noHp.trim(),
        status: karyawanForm.status,
        jenisKelamin: karyawanForm.jenisKelamin,
        alamat: karyawanForm.alamat.trim(),
        gajiPokok: 0,
        tanggalBergabung: karyawanForm.tanggalBergabung || new Date().toISOString().split("T")[0],
        tanggalLahir: karyawanForm.tanggalLahir || "2000-01-01",
        nikKtp: (karyawanForm.nikKtp || "").trim() || undefined,
      });
      setIsEmailManuallyEdited(false);
      setKaryawanForm({
        nama: "", jabatan: "ADMIN", email: "", wilayah: defaultWilayah, noHp: "", status: "Aktif",
        jenisKelamin: "Laki-laki", alamat: "", tanggalBergabung: "", tanggalLahir: "2000-01-01",
        nikKtp: ""
      });
      setIsAddKaryawanOpen(false);
      toast.success("Karyawan & akun Pengguna berhasil ditambahkan!", {
        description: created.initialPassword
          ? `Email: ${created.email} | Password awal: ${created.initialPassword} (DDMMYYYY tanggal lahir)`
          : undefined,
        duration: 8000,
      });
    } catch (err: any) {
      const msg = err?.message || "Gagal menambahkan karyawan ke server.";
      setKaryawanFormError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingKaryawan(false);
    }
  };

  const handleEditKaryawan = async () => {
    if (!selectedKaryawan) return;
    const validationErr = validateKaryawanForm();
    if (validationErr) {
      setKaryawanFormError(validationErr);
      toast.error(validationErr);
      return;
    }

    setKaryawanFormError("");
    try {
      setIsSubmittingKaryawan(true);
      await updateKaryawan(selectedKaryawan.id, {
        ...karyawanForm,
        nama: karyawanForm.nama.trim(),
        email: karyawanForm.email.trim(),
        nikKtp: (karyawanForm.nikKtp || "").trim() || undefined,
        gajiPokok: Number(selectedKaryawan.gajiPokok) || 0,
      });
      setIsEditKaryawanOpen(false);
      toast.success("Data karyawan berhasil diupdate!");
    } catch (err: any) {
      const msg = err?.message || "Gagal memperbarui data karyawan.";
      setKaryawanFormError(msg);
      toast.error(msg);
    } finally {
      setIsSubmittingKaryawan(false);
    }
  };

  // Sub-tab Breadcrumb renderer (Shell header in App.tsx already provides authoritative breadcrumb & title)
  const renderSubTabHeader = (_title: string, _description?: string) => null;

  return (
    <div className="flex-1 flex flex-col min-h-0 space-y-4">
      {renderSubTabHeader("Karyawan", "Kelola data karyawan dan informasi terkait")}

        {isKaryawanLoading && karyawanData.length === 0 ? (
          <Card className="p-8 border border-border/80 bg-card shadow-xs flex-1 flex flex-col items-center justify-center text-center">
            <Loader2 className="w-8 h-8 animate-spin text-primary mb-3" />
            <p className="text-sm font-medium text-foreground">Memuat data karyawan dari database...</p>
            <p className="text-xs text-muted-foreground mt-1">Menghubungkan ke API server...</p>
          </Card>
        ) : karyawanError && karyawanData.length === 0 ? (
          <Card className="p-8 border border-red-500/20 bg-red-500/5 shadow-xs flex-1 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center text-red-500 mb-3">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h3 className="text-base font-semibold text-foreground">Gagal Memuat Data Karyawan</h3>
            <p className="text-sm text-muted-foreground mt-1 max-w-md">
              {karyawanError}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => refreshKaryawan()}
              className="mt-4 gap-2 border-border text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Coba Lagi</span>
            </Button>
          </Card>
        ) : (
          <Card className="p-4 sm:p-5 border border-border/80 bg-card shadow-xs flex-1 flex flex-col min-h-0">
            {isKaryawanStale && (
              <div className="mb-4 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-between text-xs text-amber-700 dark:text-amber-400">
                <div className="flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>
                    <strong>Peringatan Sinkronisasi:</strong> Gagal memperbarui data dari server ({karyawanError}). Menampilkan data cache lokal terakhir.
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => refreshKaryawan()}
                  className="h-7 text-xs gap-1 hover:bg-amber-500/20"
                >
                  <RefreshCw className="w-3 h-3" />
                  Coba Sinkron Ulang
                </Button>
              </div>
            )}
            <EnhancedTable
              columns={[
                { key: "id", label: "NIK / ID", width: "110px", align: "center" },
                { key: "nama", label: "Nama", width: "160px" },
                { key: "jabatan", label: "Jabatan", width: "110px", align: "center" },
                { key: "email", label: "Email", width: "180px" },
                { key: "wilayah", label: "Wilayah", width: "130px" },
                { key: "noHp", label: "No. HP", width: "120px" },
                { key: "tanggalLahir", label: "Tgl Lahir", width: "100px", align: "center" },
                { key: "status", label: "Status", width: "100px", align: "center" },
              ]}
              data={karyawanData}
              showRowNumber={true}
              onAdd={() => {
                setKaryawanFormError("");
                setIsEmailManuallyEdited(false);
                setKaryawanForm({
                  nama: "", jabatan: "ADMIN", email: "", wilayah: defaultWilayah, noHp: "", status: "Aktif",
                  jenisKelamin: "Laki-laki", alamat: "", tanggalBergabung: "", tanggalLahir: "2000-01-01",
                  nikKtp: ""
                });
                setIsAddKaryawanOpen(true);
              }}
              onEdit={(item) => {
                setKaryawanFormError("");
                setSelectedKaryawan(item);
                setKaryawanForm({
                  nama: item.nama, jabatan: item.jabatan, email: item.email,
                  wilayah: item.wilayah, noHp: item.noHp, status: item.status,
                  jenisKelamin: item.jenisKelamin, alamat: item.alamat,
                  tanggalBergabung: item.tanggalBergabung,
                  tanggalLahir: item.tanggalLahir || "2000-01-01",
                  nikKtp: item.nikKtp || ""
                });
                setIsEditKaryawanOpen(true);
              }}
              onDelete={(item) => {
                setSelectedKaryawan(item);
                setIsDeleteKaryawanOpen(true);
              }}
              onExport={(format, dataToExport) => {
                if (dataToExport.length === 0) {
                  toast.error("Tidak ada data karyawan untuk diekspor");
                  return;
                }
                const today = new Date().toISOString().split("T")[0];
                if (format === "csv") {
                  exportToCSV({
                    filename: `data-karyawan-${today}.csv`,
                    columns: [
                      { header: "No", format: (_, idx) => idx + 1 },
                      { header: "NIK / ID", key: "id" },
                      { header: "Nama Lengkap", key: "nama" },
                      { header: "Jabatan", key: "jabatan" },
                      { header: "Email", key: "email" },
                      { header: "Wilayah", key: "wilayah" },
                      { header: "No. HP", key: "noHp" },
                      { header: "Tanggal Lahir", key: "tanggalLahir" },
                      { header: "Gaji Pokok", format: (r) => r.gajiPokok ? `Rp ${Number(r.gajiPokok).toLocaleString("id-ID")}` : "-" },
                      { header: "Tanggal Bergabung", key: "tanggalBergabung" },
                      { header: "Status", key: "status" },
                    ],
                    data: dataToExport,
                  });
                  toast.success(`Berhasil mengekspor ${dataToExport.length} data karyawan ke CSV!`);
                } else {
                  exportToPrintablePDF({
                    title: "LAPORAN DATA KARYAWAN",
                    subtitle: "Master data staf dan karyawan operasional SUN Biro Jasa",
                    metadata: [
                      { label: "Total Karyawan", value: `${dataToExport.length} Orang` },
                      { label: "Status Operasional", value: "Aktif & Terdaftar" },
                    ],
                    columns: [
                      { header: "No", width: "40px", align: "center", format: (_, idx) => idx + 1 },
                      { header: "NIK / ID", width: "95px", align: "center", key: "id" },
                      { header: "Nama", width: "140px", key: "nama" },
                      { header: "Jabatan", width: "95px", align: "center", format: (r) => `<span class="badge">${r.jabatan}</span>` },
                      { header: "Email", width: "150px", key: "email" },
                      { header: "Wilayah", width: "110px", key: "wilayah" },
                      { header: "No. HP", width: "105px", key: "noHp" },
                      { header: "Status", width: "80px", align: "center", format: (r) => `<span class="badge">${r.status}</span>` },
                    ],
                    data: dataToExport,
                  });
                  toast.success(`Membuka dokumen cetak ${dataToExport.length} data karyawan...`);
                }
              }}
              searchPlaceholder="Cari karyawan..."
            />
          </Card>
        )}

        {/* Add Karyawan */}
        <Dialog open={isAddKaryawanOpen} onOpenChange={(open) => { if (!isSubmittingKaryawan) setIsAddKaryawanOpen(open); }}>
          <DialogContent className="border-border sm:max-w-2xl p-5 bg-card max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold">Tambah Karyawan</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Tambahkan data karyawan baru sekaligus membuat akun login di menu Pengguna (password awal: DDMMYYYY tanggal lahir).
              </DialogDescription>
            </DialogHeader>
            {karyawanFormError && (
              <div className="mt-2 p-2.5 rounded-lg border border-destructive/30 bg-destructive/10 text-destructive text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{karyawanFormError}</span>
              </div>
            )}
            <KaryawanForm
              form={karyawanForm}
              isEmailManuallyEdited={isEmailManuallyEdited}
              onEmailManualEditChange={setIsEmailManuallyEdited}
              onChange={(nextForm) => {
                setKaryawanForm(nextForm);
                if (karyawanFormError) setKaryawanFormError("");
              }}
            />
            <DialogFooter className="mt-4 gap-2">
              <Button variant="outline" size="sm" className="h-8 text-xs" disabled={isSubmittingKaryawan} onClick={() => setIsAddKaryawanOpen(false)}>Batal</Button>
              <Button size="sm" className="h-8 text-xs font-medium gap-1.5" disabled={isSubmittingKaryawan} onClick={handleAddKaryawan}>
                {isSubmittingKaryawan && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Tambah</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Edit Karyawan */}
        <Dialog open={isEditKaryawanOpen} onOpenChange={(open) => { if (!isSubmittingKaryawan) setIsEditKaryawanOpen(open); }}>
          <DialogContent className="border-border sm:max-w-2xl p-5 bg-card max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-base font-semibold">Edit Karyawan</DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">Update data karyawan</DialogDescription>
            </DialogHeader>
            {karyawanFormError && (
              <div className="mt-2 p-2.5 rounded-lg border border-destructive/30 bg-destructive/10 text-destructive text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{karyawanFormError}</span>
              </div>
            )}
            <KaryawanForm
              form={karyawanForm}
              isEdit
              onChange={(nextForm) => {
                setKaryawanForm(nextForm);
                if (karyawanFormError) setKaryawanFormError("");
              }}
            />
            <DialogFooter className="mt-4 gap-2">
              <Button variant="outline" size="sm" className="h-8 text-xs" disabled={isSubmittingKaryawan} onClick={() => setIsEditKaryawanOpen(false)}>Batal</Button>
              <Button size="sm" className="h-8 text-xs font-medium gap-1.5" disabled={isSubmittingKaryawan} onClick={handleEditKaryawan}>
                {isSubmittingKaryawan && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan</span>
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

      {/* Permanent Erasure Dialog for Karyawan */}
      <PermanentErasureDialog
        open={isDeleteKaryawanOpen}
        onOpenChange={setIsDeleteKaryawanOpen}
        targetId={selectedKaryawan?.id || null}
        targetName={selectedKaryawan?.nama}
        onErasureSuccess={() => {
          refreshKaryawanBase({ target: "all" });
        }}
      />
    </div>
  );
}

// ─── Karyawan form extracted to avoid duplication ─────────────────────────
export function generateEmployeeEmailFromName(name: string): string {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "");

  return slug ? `${slug}@sun89birojasa.com` : "";
}

type KaryawanFormData = {
  nama: string; jabatan: string; email: string; wilayah: string;
  noHp: string; status: string; jenisKelamin: string; alamat: string;
  tanggalBergabung: string; tanggalLahir: string;
  nikKtp: string;
};

function KaryawanForm({
  form,
  onChange,
  isEdit = false,
  isEmailManuallyEdited = false,
  onEmailManualEditChange,
}: {
  form: KaryawanFormData;
  onChange: (f: KaryawanFormData) => void;
  isEdit?: boolean;
  isEmailManuallyEdited?: boolean;
  onEmailManualEditChange?: (edited: boolean) => void;
}) {
  const set = (key: keyof KaryawanFormData) => (val: string) =>
    onChange({ ...form, [key]: val });

  const { operationalDefaults } = useSystemSettings();
  const pricing = usePricingStore();
  const wilayahOpts = Array.from(
    new Set(
      [
        operationalDefaults.defaultSamsatWilayah,
        form.wilayah,
        ...pricing
          .getSamsats()
          .map((s) => (s.wilayah || "").trim())
          .filter((w) => Boolean(w) && w.toLowerCase() !== "nasional"),
      ].filter((w): w is string => Boolean(w && w.trim()))
    )
  ).sort((a, b) => a.localeCompare(b, "id-ID"));

  return (
    <div className="space-y-3 mt-3 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Nama Lengkap <span className="text-destructive">*</span></Label>
          <Input
            className="bg-input-background border-border h-9 text-xs"
            placeholder="Nama karyawan"
            value={form.nama}
            onChange={(e) => {
              const nextNama = e.target.value;
              if (!isEdit && !isEmailManuallyEdited) {
                onChange({
                  ...form,
                  nama: nextNama,
                  email: generateEmployeeEmailFromName(nextNama),
                });
                return;
              }
              set("nama")(nextNama);
            }}
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Jenis Kelamin</Label>
          <Select value={form.jenisKelamin} onValueChange={set("jenisKelamin")}>
            <SelectTrigger className="bg-input-background border-border h-9 text-xs">
              <SelectValue placeholder="Pilih" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Laki-laki" className="text-xs">Laki-laki</SelectItem>
              <SelectItem value="Perempuan" className="text-xs">Perempuan</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Jabatan <span className="text-destructive">*</span></Label>
          <Select value={form.jabatan} onValueChange={set("jabatan")}>
            <SelectTrigger className="bg-input-background border-border h-9 text-xs">
              <SelectValue placeholder="Pilih jabatan" />
            </SelectTrigger>
            <SelectContent>
              {["ADMIN", "SVP", "FINANCE", "MESSENGER"].map(j => (
                <SelectItem key={j} value={j} className="text-xs">{j}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Wilayah</Label>
          <Select value={form.wilayah} onValueChange={set("wilayah")}>
            <SelectTrigger className="bg-input-background border-border h-9 text-xs">
              <SelectValue placeholder="Pilih wilayah" />
            </SelectTrigger>
            <SelectContent>
              {wilayahOpts.map(w => <SelectItem key={w} value={w} className="text-xs">{w}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Email <span className="text-destructive">*</span></Label>
          <Input
            className="bg-input-background border-border h-9 text-xs"
            type="email"
            placeholder="nama@sun89birojasa.com"
            disabled={isEdit}
            value={form.email}
            onChange={(e) => {
              const nextEmail = e.target.value;
              if (!isEdit) {
                onEmailManualEditChange?.(nextEmail.trim() !== "");
              }
              set("email")(nextEmail);
            }}
          />
          {!isEdit && (
            <p className="text-[11px] text-muted-foreground">
              Terisi otomatis dari nama (@sun89birojasa.com), dapat diubah manual. Password awal: DDMMYYYY tgl lahir.
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">No. HP</Label>
          <Input
            className="bg-input-background border-border h-9 text-xs font-mono tabular-nums"
            placeholder="081234567890"
            value={form.noHp}
            onChange={(e) => set("noHp")(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">NIK KTP</Label>
          <Input
            className="bg-input-background border-border h-9 text-xs font-mono tabular-nums"
            placeholder="16 digit angka (atau kosongkan)"
            maxLength={16}
            value={form.nikKtp || ""}
            onChange={(e) => set("nikKtp")(e.target.value.replace(/\D/g, "").slice(0, 16))}
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Alamat</Label>
          <Input
            className="bg-input-background border-border h-9 text-xs"
            placeholder="Alamat domisili"
            value={form.alamat}
            onChange={(e) => set("alamat")(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Tanggal Lahir <span className="text-destructive">*</span></Label>
          <Input
            className="bg-input-background border-border h-9 text-xs"
            type="date"
            value={form.tanggalLahir}
            onChange={(e) => set("tanggalLahir")(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Tanggal Bergabung</Label>
          <Input
            className="bg-input-background border-border h-9 text-xs"
            type="date"
            value={form.tanggalBergabung}
            onChange={(e) => set("tanggalBergabung")(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label className="text-xs font-medium">Status</Label>
        <Select value={form.status} onValueChange={set("status")}>
          <SelectTrigger className="bg-input-background border-border h-9 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Aktif" className="text-xs">Aktif</SelectItem>
            <SelectItem value="Nonaktif" className="text-xs">Nonaktif</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
