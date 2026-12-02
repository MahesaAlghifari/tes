import { useState, useRef, useMemo, useEffect, useCallback } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
} from "./ui/alert-dialog";
import { useNavigationGuard } from "../context/NavigationGuardContext";
import {
  ArrowLeft,
  ArrowRight,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Car,
  FileCheck,
  FolderOpen,
  Upload,
  Download,
  Eye,
  FileText,
  Loader2,
  Wallet,
  AlertCircle,
  RefreshCw,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { motion } from "motion/react";
import { formatDateDDMMYYYY, formatRupiah } from "../utils/financeFormatters";
import { PlateNumberInput } from "./PlateNumberInput";
import { SearchableSamsatSelect } from "./SearchableSamsatSelect";
import { DocumentPreviewModal } from "./DocumentPreviewModal";
import { orderRepository } from "../../data/repositories/orderRepository";
import { generateNextOrderAndInvoiceNo } from "../data/orderStore";
import { documentRepository } from "../../data/repositories/documentRepository";
import { processDocumentUpload, formatFileSize } from "../utils/fileCompressor";
import { usePaymentMethods, type PaymentMethod } from "../data/paymentMethodStore";
import { pricingStore, usePricingStore } from "../data/pricingStore";
import { DEFAULT_FALLBACK_OPERATIONAL, systemSettingsStore, useSystemSettings } from "../data/systemSettingsStore";
import { permissionStore } from "../data/permissionStore";
import { cn } from "./ui/utils";
import { classifyActionError } from "../utils/actionErrorClassifier";
import { formatPaymentMethodDropdownLabel } from "../../domain/finance/paymentMethodCanonical";
import { resolveCanonicalInvoiceProfitAndHold } from "../../domain/finance/canonicalProfitEngine";

export interface FieldConfig {
  key: string;
  label: string;
  type: "text" | "number" | "date" | "select" | "plate-number" | "samsat-select";
  placeholder?: string;
  options?: string[];
  readOnly?: boolean;
  helpText?: string;
}

export interface UploadedDocItem {
  id: string;
  documentId?: string;
  name: string;
  originalName?: string;
  customName?: string;
  kategori?: string;
  size: number;
  formattedSize: string;
  mimeType: string;
  fileUrl: string;
  downloadUrl?: string;
  createdAt: string;
  phase: "BEFORE" | "AFTER";
}

export const CANONICAL_SERVICES = [
  "Perpanjangan 1 Tahun",
  "Perpanjangan 5 Tahun",
  "Mutasi Asal Samsat",
  "Mutasi Antar Daerah",
  "Balik Nama",
  "Tarik Berkas",
  "Duplikat STNK",
  "Lainnya",
] as const;

export const CATEGORY_TO_SERVICE_NAME: Record<string, string> = {
  "perpanjangan-1-tahun": "Perpanjangan 1 Tahun",
  "perpanjangan-5-tahun": "Perpanjangan 5 Tahun",
  "mutasi-asal": "Mutasi Asal Samsat",
  "mutasi-antar-daerah": "Mutasi Antar Daerah",
  "balik-nama": "Balik Nama",
  "tarik-berkas": "Tarik Berkas",
  "duplikat-stnk": "Duplikat STNK",
  "lainnya": "Lainnya",
  // Legacy aliases
  "mutasi-ld": "Mutasi Antar Daerah",
  "mutasi-as": "Mutasi Asal Samsat",
  bbn: "Balik Nama",
  "perpanjangan-pajak": "Perpanjangan 1 Tahun",
  "lain-lain": "Tarik Berkas",
};

export function getDefaultServiceFromCategory(category?: string, subTabName?: string, title?: string): string {
  if (category && CATEGORY_TO_SERVICE_NAME[category]) {
    return CATEGORY_TO_SERVICE_NAME[category];
  }
  if (subTabName && CATEGORY_TO_SERVICE_NAME[subTabName]) {
    return CATEGORY_TO_SERVICE_NAME[subTabName];
  }
  if (title) {
    const matched = CANONICAL_SERVICES.find((s) => title.toLowerCase().includes(s.toLowerCase()));
    if (matched) return matched;
  }
  return "Perpanjangan 1 Tahun";
}

type FormTabKey = "order-vehicle" | "finance" | "documents";

interface FinanceAddPageProps {
  title: string;
  description: string;
  subTabName?: string;
  category?: string;
  fields?: FieldConfig[];
  onBack: () => void;
  onSubmit: (rows: any[], options?: { keepOpen?: boolean }) => Promise<any> | any;
  isEdit?: boolean;
  initialData?: any;
}

const makeDraftKey = () =>
  `draft-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

function toHtmlDateInputValue(raw?: string | null, fallback = ""): string {
  if (!raw) return fallback;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === "-") return fallback;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const yyyy = isoMatch[1];
    const mm = isoMatch[2].padStart(2, "0");
    const dd = isoMatch[3].padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  const dmyMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, "0");
    const mm = dmyMatch[2].padStart(2, "0");
    const yyyy = dmyMatch[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  return fallback;
}

function isCashMethodRecord(val?: string): boolean {
  const lower = String(val || "").trim().toLowerCase();
  return lower === "tunai" || lower === "cash" || lower === "cash / tunai" || lower === "kas tunai";
}

function formatPaymentMethodOptionLabel(m: PaymentMethod): string {
  const formatted = formatPaymentMethodDropdownLabel(m);
  return formatted && formatted !== "-" ? formatted : "Metode Pembayaran";
}

function formatSnapshotOptionLabel(metode?: string, bank?: string, namaRek?: string, noRek?: string): string {
  const formatted = formatPaymentMethodDropdownLabel({
    nama_metode: metode,
    bank,
    nama_rekening: namaRek,
    nomor_rekening: noRek,
  });
  return formatted && formatted !== "-" ? formatted : "Metode Tersimpan";
}

export function FinanceAddPage({
  title,
  description: _description,
  subTabName,
  category,
  fields: _fields,
  onBack,
  onSubmit,
  isEdit = false,
  initialData,
}: FinanceAddPageProps) {
  const { setCustomHeader, setNavigationGuard } = useNavigationGuard();
  const {
    activeMethods,
    methods: allMethods,
    isLoading: isPmLoading,
    error: pmError,
    refresh: refreshPaymentMethods,
  } = usePaymentMethods();
  const _pricingStoreState = usePricingStore();
  const { operationalDefaults, hasSynced: hasSettingsSynced } = useSystemSettings();
  const wilayahAdministratifList = pricingStore.getWilayahAdministratifList();

  useEffect(() => {
    if (permissionStore.getSessionAuthStatus() !== "authenticated") return;
    if (!systemSettingsStore.hasSynced()) {
      void systemSettingsStore.refresh();
    }
    if (
      pricingStore.getWilayahAdministratifList().length === 0 &&
      !pricingStore.isLoading() &&
      !pricingStore.getWilayahError()
    ) {
      void pricingStore.initFromApi();
    }
  }, []);

  const [activeTab, setActiveTab] = useState<FormTabKey>("order-vehicle");
  const [activeDraftIndex, setActiveDraftIndex] = useState<number>(0);

  // Helper to dynamically lookup Biaya Layanan from master store based on service and Samsat
  const lookupBiayaLayanan = useCallback((layananName: string, samsatName: string) => {
    if (!samsatName) return null;
    const effectiveLayanan = layananName || "Perpanjangan 1 Tahun";

    const cfg = pricingStore.getServiceFeeConfig(effectiveLayanan, samsatName);
    if (cfg && (cfg.biayaJasa || cfg.biayaAntarJemput)) {
      return {
        biayaJasa: cfg.biayaJasa || 0,
        biayaAntarJemput: cfg.biayaAntarJemput || 0,
        source: "Master Biaya Layanan",
      };
    }

    const storeRows = pricingStore.getBiayaLayananRows();
    const found = storeRows.find(
      (r) =>
        (r.layanan.toLowerCase().includes(effectiveLayanan.toLowerCase()) ||
          effectiveLayanan.toLowerCase().includes(r.layanan.toLowerCase())) &&
        (samsatName.toLowerCase().includes(r.wilayah.toLowerCase()) ||
          r.wilayah.toLowerCase().includes(samsatName.toLowerCase()))
    );
    if (found) {
      return {
        biayaJasa: found.biayaJasa || 0,
        biayaAntarJemput: found.biayaAntarJemput || 0,
        source: "Master Biaya Layanan",
      };
    }
    return null;
  }, []);

  const findMasterPaymentMethodByIdOrSnapshot = useCallback(
    (id?: string, metode?: string, bank?: string, noRek?: string): PaymentMethod | undefined => {
      if (id) {
        const byId = activeMethods.find((m) => m.id === id);
        if (byId) return byId;
      }
      const targetMetode = String(metode || "").trim().toLowerCase();
      const targetBank = String(bank || "").trim().toLowerCase();
      const targetNoRek = String(noRek || "").trim();

      if (targetNoRek && targetNoRek !== "-") {
        const byRek = activeMethods.find(
          (m) =>
            String(m.nomor_rekening || "").trim() === targetNoRek &&
            (!targetBank || String(m.bank || "").trim().toLowerCase() === targetBank)
        );
        if (byRek) return byRek;
      }
      if (targetMetode && targetBank) {
        const exact = activeMethods.find(
          (m) =>
            String(m.nama_metode || "").trim().toLowerCase() === targetMetode &&
            String(m.bank || "").trim().toLowerCase() === targetBank
        );
        if (exact) return exact;
      }
      if (targetBank && targetBank !== "-") {
        const byBank = activeMethods.find(
          (m) => String(m.bank || "").trim().toLowerCase() === targetBank
        );
        if (byBank) return byBank;
      }
      if (targetMetode) {
        return activeMethods.find(
          (m) => String(m.nama_metode || "").trim().toLowerCase() === targetMetode
        );
      }
      return undefined;
    },
    [activeMethods]
  );

  // Pick preferred defaults from Master Data when creating fresh draft
  const pickDefaultMethodMasuk = useCallback((): PaymentMethod | undefined => {
    return (
      activeMethods.find((m) => !isCashMethodRecord(m.nama_metode) && !isCashMethodRecord(m.bank)) ||
      activeMethods[0]
    );
  }, [activeMethods]);

  const pickDefaultMethodKeluar = useCallback((): PaymentMethod | undefined => {
    return (
      activeMethods.find((m) => isCashMethodRecord(m.nama_metode) || isCashMethodRecord(m.bank)) ||
      activeMethods[0]
    );
  }, [activeMethods]);

  const generateUniqueDraftNumbers = useCallback((tanggalBerkas: string, existingDraftRows: any[] = []) => {
    const repoOrders = orderRepository.getAllFlat?.() || [];
    const syntheticOrders = [
      ...repoOrders,
      ...existingDraftRows
        .filter((r) => r && r["Nomor Order"])
        .map((r) => ({
          orderNo: r["Nomor Order"],
          createdAt: r["Tanggal Masuk Berkas"],
          payment: { invoiceNo: r["No Invoice"] },
        })),
    ];
    return generateNextOrderAndInvoiceNo(tanggalBerkas, syntheticOrders as any);
  }, []);

  const createEmptyRow = useCallback(
    (existingDraftRows: any[] = []) => {
      const today = new Date().toISOString().split("T")[0];
      const { orderNo: autoOrderNo, invoiceNo: autoInvoice } = generateUniqueDraftNumbers(today, existingDraftRows);

      const initialService = getDefaultServiceFromCategory(category, subTabName, title);
      const isInitialMutasi =
        initialService === "Mutasi Asal Samsat" || initialService === "Mutasi Antar Daerah";
      const defaultWilayah = operationalDefaults.defaultSamsatWilayah;
      const defaultSamsatOffice = pricingStore
        .getSamsats()
        .find(
          (s) =>
            s.id === operationalDefaults.defaultSamsatId ||
            (s.wilayah || "").toLowerCase() === defaultWilayah.toLowerCase()
        );
      const initialSamsat =
        defaultSamsatOffice?.name ||
        (defaultWilayah.toLowerCase().startsWith("samsat ") ? defaultWilayah : `Samsat ${defaultWilayah}`);
      const initialPricing = lookupBiayaLayanan(initialService, initialSamsat);
      const initStd = pricingStore.getServiceStandard(initialService);
      const initBiayaJasa = initialPricing ? initialPricing.biayaJasa : (initStd?.biayaJasaR4 ?? 0);
      const initBiayaAntarJemput = initialPricing ? initialPricing.biayaAntarJemput : 0;
      const initBiayaSamsat = 0;
      const initBiayaLainnya = 0;
      const initTotalTagihan = initBiayaSamsat + initBiayaJasa + initBiayaAntarJemput + initBiayaLainnya;
      const initProfit = 0 - initBiayaSamsat - initBiayaLainnya;

      const defaultMasuk = pickDefaultMethodMasuk();
      const defaultKeluar = pickDefaultMethodKeluar();
      const draftKey = makeDraftKey();

      return {
        _draftKey: draftKey,
        clientRequestId: `penjualan-${draftKey}`,
        _saveStatus: "draft" as "draft" | "saved",
        _savedOrderNo: "",

        // Tab 1: Informasi Order & Kendaraan
        "Tanggal Masuk Berkas": today,
        "Nomor Order": autoOrderNo,
        "Jenis Pengurusan": initialService,
        "Status Pengerjaan": "Dalam Proses",

        "R4 / R2": "R4",
        "Status Kepemilikan": "Pribadi",
        "Plat No": operationalDefaults.defaultPlatePrefix || "B",
        "Nama Customer": "",
        "Nama Pemilik (STNK/BPKB)": "",
        "Nomor HP": "",
        "No HP": "",
        "Provinsi": defaultSamsatOffice?.nama_provinsi || "",
        "Kota/Kabupaten": defaultWilayah,
        "Kecamatan": "",
        "Kelurahan/Desa": "",
        "RT/RW": "",
        "Nomor Rumah": "",
        "Patokan": "",
        "Detail Alamat": "",
        "Link Lokasi": "",
        "Alamat": "",

        // Tab 2: Wilayah, Keuangan & Biaya
        "Samsat Asal": initialSamsat,
        "Samsat": initialSamsat,
        "Samsat Tujuan": isInitialMutasi ? "" : "-",

        "Tanggal Uang Masuk": today,
        "Uang Masuk dari Konsumen": 0,
        "Skema Pembayaran": "Bayar di Awal",
        paymentMethodIdMasuk: defaultMasuk?.id || "",
        "Metode Pembayaran Masuk": defaultMasuk?.nama_metode || "",
        "Bank Uang Masuk": defaultMasuk?.bank || "",
        "Nomor Rekening Masuk": defaultMasuk?.nomor_rekening || "",
        "Nama Rekening Masuk": defaultMasuk?.nama_rekening || "",
        "Nama Pemilik Rekening Masuk": defaultMasuk?.nama_rekening || "",
        "Nomor Rekening Pengirim": defaultMasuk?.nomor_rekening || "",

        "Tanggal Uang Keluar": today,
        "Biaya Pokok Samsat": 0,
        paymentMethodIdKeluar: defaultKeluar?.id || "",
        "Metode Pembayaran Keluar": defaultKeluar?.nama_metode || "",
        "Bank Uang Keluar": defaultKeluar?.bank || "",
        "Nomor Rekening Keluar": defaultKeluar?.nomor_rekening || "",
        "Nomor Rekening Penerima": defaultKeluar?.nomor_rekening || "",
        "Nama Rekening Keluar": defaultKeluar?.nama_rekening || "",
        "Nama Pemilik Rekening Keluar": defaultKeluar?.nama_rekening || "",

        "Biaya Jasa": initBiayaJasa,
        "Biaya Antar Jemput": initBiayaAntarJemput,
        "Biaya Lainnya": 0,
        "Total Tagihan Konsumen": initTotalTagihan,
        "Sisa Tagihan": initTotalTagihan,
        "Profit": initProfit,
        "Jumlah Cashback": 0,
        "Status Pembayaran": "Belum Bayar",

        // Tab 3: Dokumen & Informasi Tambahan
        "No Invoice": autoInvoice,
        "Dokumen BPKB": "Ada",
        "BPKB": "Ada",
        "Status BPKB": "Proses",
        "Nomor TTB BPKB": "",
        "TTB BPKB": "",
        "Tanda Terima": "",
        "Nomor Tanda Terima": "",
        "Keterangan": "",
        "Keterangan Dokumen BPKB": "",
        dokumenAwal: [],
        dokumenAkhir: [],
      };
    },
    [
      category,
      subTabName,
      title,
      generateUniqueDraftNumbers,
      lookupBiayaLayanan,
      pickDefaultMethodMasuk,
      pickDefaultMethodKeluar,
      operationalDefaults.defaultPlatePrefix,
      operationalDefaults.defaultSamsatId,
      operationalDefaults.defaultSamsatWilayah,
    ]
  );

  const getRowFromInitialData = useCallback(
    (init: any) => {
      const today = new Date().toISOString().split("T")[0];
      const initialService =
        init["Jenis Pengurusan"] ||
        init.layanan ||
        getDefaultServiceFromCategory(category, subTabName, title);
      const orderNo =
        init["Nomor Order"] ||
        init.orderNo ||
        (typeof init.id === "string" && init.id.startsWith("ord:") ? init.id.slice(4) : "");
      const canonicalOrder = orderNo ? orderRepository.getByOrderNo(orderNo) : null;

      let docsAwal: UploadedDocItem[] = [];
      let docsAkhir: UploadedDocItem[] = [];
      if (Array.isArray(init.dokumenAwal)) docsAwal = init.dokumenAwal;
      if (Array.isArray(init.dokumenAkhir)) docsAkhir = init.dokumenAkhir;
      if (docsAwal.length === 0 && docsAkhir.length === 0 && canonicalOrder?.rekapDocuments) {
        canonicalOrder.rekapDocuments.forEach((doc: any, idx: number) => {
          const item: UploadedDocItem = {
            id: doc.documentId || doc.id || `doc-${idx}`,
            documentId: doc.documentId || doc.id,
            name: doc.label || doc.customName || doc.originalName || doc.documentType || "Dokumen",
            originalName: doc.originalName || doc.fileName || doc.label,
            customName: doc.customName || doc.label,
            size: 102400,
            formattedSize: "100 KB",
            mimeType: doc.fileType === "PDF" ? "application/pdf" : "image/jpeg",
            fileUrl: doc.fileUrl || "",
            downloadUrl: doc.downloadUrl || doc.fileUrl || "",
            createdAt: doc.uploadedAt || new Date().toISOString(),
            phase: doc.phase || "BEFORE",
          };
          if (doc.phase === "AFTER") {
            docsAkhir.push(item);
          } else {
            docsAwal.push(item);
          }
        });
      }

      const rawMetodeMasuk =
        init["Metode Pembayaran Masuk"] ||
        init.metodePembayaranMasuk ||
        (canonicalOrder as any)?.metodePembayaranMasuk ||
        canonicalOrder?.payment?.metodePembayaran ||
        "";
      const rawBankMasuk =
        init["Bank Uang Masuk"] ||
        init.bankUangMasuk ||
        (canonicalOrder as any)?.bankUangMasuk ||
        canonicalOrder?.payment?.namaBank ||
        "";
      const rawNoRekMasuk =
        init["Nomor Rekening Masuk"] ||
        init["Nomor Rekening Pengirim"] ||
        init.noRekeningMasuk ||
        init.noRekeningPengirim ||
        canonicalOrder?.payment?.noRekening ||
        "";
      const rawNamaRekMasuk =
        init["Nama Rekening Masuk"] ||
        init["Nama Pemilik Rekening Masuk"] ||
        (canonicalOrder as any)?.namaRekeningMasuk ||
        canonicalOrder?.payment?.namaRekening ||
        "";
      const rawPmIdMasuk =
        init.paymentMethodIdMasuk ||
        (canonicalOrder as any)?.paymentMethodIdMasuk ||
        (canonicalOrder?.payment as any)?.paymentMethodId ||
        "";

      const matchedMasuk = findMasterPaymentMethodByIdOrSnapshot(
        rawPmIdMasuk,
        rawMetodeMasuk,
        rawBankMasuk,
        rawNoRekMasuk
      );

      const rawMetodeKeluar =
        init["Metode Pembayaran Keluar"] ||
        init.metodePembayaranKeluar ||
        (canonicalOrder as any)?.metodePembayaranKeluar ||
        "";
      const rawBankKeluar =
        init["Bank Uang Keluar"] ||
        init.bankUangKeluar ||
        (canonicalOrder as any)?.bankUangKeluar ||
        "";
      const rawNoRekKeluar =
        init["Nomor Rekening Keluar"] ||
        init["Nomor Rekening Penerima"] ||
        init.noRekeningKeluar ||
        init.noRekeningPenerima ||
        (canonicalOrder as any)?.noRekeningKeluar ||
        "";
      const rawNamaRekKeluar =
        init["Nama Rekening Keluar"] ||
        init["Nama Pemilik Rekening Keluar"] ||
        (canonicalOrder as any)?.namaRekeningKeluar ||
        "";
      const rawPmIdKeluar =
        init.paymentMethodIdKeluar || (canonicalOrder as any)?.paymentMethodIdKeluar || "";

      const matchedKeluar = findMasterPaymentMethodByIdOrSnapshot(
        rawPmIdKeluar,
        rawMetodeKeluar,
        rawBankKeluar,
        rawNoRekKeluar
      );

      const addr = canonicalOrder?.alamatPenjemputan || init.alamatPenjemputan || {};
      const detailAlamat =
        addr.detail || init.detailAlamat || init["Detail Alamat"] || init.alamat || init["Alamat"] || "";
      const defaultEditWilayah = operationalDefaults.defaultSamsatWilayah;
      const defaultEditOffice = pricingStore
        .getSamsats()
        .find(
          (s) =>
            s.id === operationalDefaults.defaultSamsatId ||
            (s.wilayah || "").toLowerCase() === defaultEditWilayah.toLowerCase()
        );
      const defaultEditSamsatName =
        defaultEditOffice?.name ||
        (defaultEditWilayah.toLowerCase().startsWith("samsat ")
          ? defaultEditWilayah
          : `Samsat ${defaultEditWilayah}`);
      const kota =
        addr.kota || init.kota || init["Kota/Kabupaten"] || init.samsat || init["Samsat Asal"] || defaultEditWilayah;
      const kecamatan = addr.kecamatan || init.kecamatan || init["Kecamatan"] || "";
      const kelurahan = addr.kelurahan || init.kelurahan || init["Kelurahan/Desa"] || "";
      const rtRw = addr.rtRw || init.rtRw || init["RT/RW"] || "";
      const nomorRumah = addr.nomor || init.nomorRumah || init["Nomor Rumah"] || "";
      const patokan = addr.landmark || init.patokan || init["Patokan"] || "";
      const linkLokasi = addr.mapsUrl || init.linkLokasi || init["Link Lokasi"] || "";
      const provinsi =
        init.provinsi ||
        init["Provinsi"] ||
        (addr as any)?.provinsi ||
        defaultEditOffice?.nama_provinsi ||
        "";

      const editStd = pricingStore.getServiceStandard(initialService);
      const biayaSamsat = Number(init["Biaya Pokok Samsat"] ?? init.biayaSamsat ?? init.uangKeluar ?? 0);
      const biayaJasa = Number(init["Biaya Jasa"] ?? init.biayaJasa ?? editStd?.biayaJasaR4 ?? 0);
      const biayaAntarJemput = Number(init["Biaya Antar Jemput"] ?? init.biayaAntarJemput ?? 0);
      const biayaLainnya = Number(init["Biaya Lainnya"] ?? init.biayaLainnya ?? 0);
      const totalTagihan = Number(
        init["Total Tagihan Konsumen"] ??
          init.totalTagihan ??
          init.totalEstimasi ??
          biayaSamsat + biayaJasa + biayaAntarJemput + biayaLainnya
      );
      const uangMasuk = Number(init["Uang Masuk dari Konsumen"] ?? init.uangMasuk ?? init.dibayar ?? 0);
      const initFallbackProfit = resolveCanonicalInvoiceProfitAndHold({
        totalTagihan,
        verifiedPaid: uangMasuk,
        biayaSamsat,
        biayaLainnya,
        isExplicitZero: Boolean(init.isExplicitZero || init.isZeroCostPromotion),
      }).grossProfit;
      const profit = Number(init["Profit"] ?? init.profit ?? initFallbackProfit);

      const draftKey = "edit-row";

      return {
        _draftKey: draftKey,
        clientRequestId: `edit-${orderNo || draftKey}`,
        _saveStatus: "draft" as const,
        _savedOrderNo: orderNo || "",

        "Tanggal Masuk Berkas": toHtmlDateInputValue(
          canonicalOrder?.tanggalMasukBerkas || init["Tanggal Masuk Berkas"] || init.tanggalMasukBerkas,
          today
        ),
        "Nomor Order": orderNo,
        "Jenis Pengurusan": initialService,
        "Status Pengerjaan": init["Status Pengerjaan"] || init.statusPengerjaan || "Dalam Proses",

        "R4 / R2": init["R4 / R2"] || (init.jenisKendaraan?.toLowerCase().includes("motor") ? "R2" : "R4") || "R4",
        "Status Kepemilikan":
          init["Status Kepemilikan"] ||
          init.kepemilikanKendaraan ||
          canonicalOrder?.kepemilikanKendaraan ||
          (canonicalOrder as any)?.statusKepemilikan ||
          "Pribadi",
        "Plat No": init["Plat No"] || init.nopol || "",
        "Nama Customer": init["Nama Customer"] || init.customer || "",
        "Nama Pemilik (STNK/BPKB)": init["Nama Pemilik (STNK/BPKB)"] || init.namaPemilik || "",
        "Nomor HP": init["Nomor HP"] || init["No HP"] || init.nomorHP || init.phone || "",
        "No HP": init["Nomor HP"] || init["No HP"] || init.nomorHP || init.phone || "",

        "Provinsi": provinsi,
        "Kota/Kabupaten": kota,
        "Kecamatan": kecamatan,
        "Kelurahan/Desa": kelurahan,
        "RT/RW": rtRw,
        "Nomor Rumah": nomorRumah,
        "Patokan": patokan,
        "Detail Alamat": detailAlamat,
        "Link Lokasi": linkLokasi,
        "Alamat": init["Alamat"] || init.alamat || "",

        "Samsat Asal": init["Samsat Asal"] || init.wilayahSamsatAsal || init["Samsat"] || defaultEditSamsatName,
        "Samsat": init["Samsat Asal"] || init.wilayahSamsatAsal || init["Samsat"] || defaultEditSamsatName,
        "Samsat Tujuan": init["Samsat Tujuan"] || init.wilayahSamsatTujuan || "-",

        dokumenAwal: docsAwal,
        dokumenAkhir: docsAkhir,

        "Tanggal Uang Masuk": toHtmlDateInputValue(
          (canonicalOrder as any)?.tanggalUangMasuk ||
            canonicalOrder?.payment?.tanggalBayar ||
            (canonicalOrder?.payment?.paymentRecords && canonicalOrder.payment.paymentRecords[0]?.tanggal) ||
            init["Tanggal Uang Masuk"],
          today
        ),
        "Uang Masuk dari Konsumen": uangMasuk,
        "Skema Pembayaran": init["Skema Pembayaran"] || init.jenisBayar || "Bayar di Awal",
        paymentMethodIdMasuk: matchedMasuk?.id || (rawMetodeMasuk || rawBankMasuk ? "__snapshot_masuk__" : ""),
        "Metode Pembayaran Masuk": rawMetodeMasuk || matchedMasuk?.nama_metode || "",
        "Bank Uang Masuk": (rawBankMasuk && rawBankMasuk !== "-" ? rawBankMasuk : matchedMasuk?.bank) || "",
        "Nomor Rekening Masuk": rawNoRekMasuk || matchedMasuk?.nomor_rekening || "",
        "Nama Rekening Masuk": rawNamaRekMasuk || matchedMasuk?.nama_rekening || "",
        "Nama Pemilik Rekening Masuk": rawNamaRekMasuk || matchedMasuk?.nama_rekening || "",
        "Nomor Rekening Pengirim": rawNoRekMasuk || matchedMasuk?.nomor_rekening || "",

        "Tanggal Uang Keluar": toHtmlDateInputValue(
          canonicalOrder?.tanggalPengeluaranSamsat ||
            (canonicalOrder as any)?.tanggalUangKeluar ||
            init["Tanggal Uang Keluar"],
          today
        ),
        "Biaya Pokok Samsat": biayaSamsat,
        paymentMethodIdKeluar: matchedKeluar?.id || (rawMetodeKeluar || rawBankKeluar ? "__snapshot_keluar__" : ""),
        "Metode Pembayaran Keluar": rawMetodeKeluar || matchedKeluar?.nama_metode || "",
        "Bank Uang Keluar": (rawBankKeluar && rawBankKeluar !== "-" ? rawBankKeluar : matchedKeluar?.bank) || "",
        "Nomor Rekening Keluar": rawNoRekKeluar || matchedKeluar?.nomor_rekening || "",
        "Nomor Rekening Penerima": rawNoRekKeluar || matchedKeluar?.nomor_rekening || "",
        "Nama Rekening Keluar": rawNamaRekKeluar || matchedKeluar?.nama_rekening || "",
        "Nama Pemilik Rekening Keluar": rawNamaRekKeluar || matchedKeluar?.nama_rekening || "",

        "Biaya Jasa": biayaJasa,
        "Biaya Antar Jemput": biayaAntarJemput,
        "Biaya Lainnya": biayaLainnya,
        "Total Tagihan Konsumen": totalTagihan,
        "Sisa Tagihan": Math.max(0, totalTagihan - uangMasuk),
        "Profit": profit,
        "Jumlah Cashback": Number(init["Jumlah Cashback"] || 0),
        "Status Pembayaran":
          init["Status Pembayaran"] ||
          (uangMasuk >= totalTagihan && totalTagihan > 0
            ? uangMasuk > totalTagihan
              ? "Kelebihan Bayar"
              : "Lunas"
            : uangMasuk > 0
              ? "Kurang Bayar"
              : "Belum Bayar"),

        "No Invoice": init["No Invoice"] || init.noInvoice || (orderNo ? orderNo.replace(/^ORD-/, "INV-") : ""),
        "Dokumen BPKB": init["Dokumen BPKB"] || init.bpkb || "Ada",
        "BPKB": init["BPKB"] || init["Dokumen BPKB"] || init.bpkb || "Ada",
        "Status BPKB": init["Status BPKB"] || "Proses",
        "Nomor TTB BPKB": init["Nomor TTB BPKB"] || init["TTB BPKB"] || "",
        "TTB BPKB": init["TTB BPKB"] || init["Nomor TTB BPKB"] || "",
        "Tanda Terima": init["Tanda Terima"] || "",
        "Nomor Tanda Terima": init["Nomor Tanda Terima"] || init["Tanda Terima"] || "",
        "Keterangan": init["Keterangan"] || "",
        "Keterangan Dokumen BPKB": init["Keterangan Dokumen BPKB"] || "",
      };
    },
    [category, subTabName, title, findMasterPaymentMethodByIdOrSnapshot]
  );

  const initialRowsData = useMemo(() => {
    if (isEdit && initialData) {
      return [getRowFromInitialData(initialData)];
    }
    return [createEmptyRow([])];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, initialData]);

  const [rows, setRows] = useState<any[]>(initialRowsData);
  const [initialSnapshot, setInitialSnapshot] = useState(() => JSON.stringify(initialRowsData));
  const hasUserModifiedRef = useRef(false);

  // When activeMethods arrive asynchronously after mount on Create mode,
  // auto-populate default Master Data options into untouched drafts.
  useEffect(() => {
    if (isEdit || hasUserModifiedRef.current || activeMethods.length === 0) return;
    const defMasuk = pickDefaultMethodMasuk();
    const defKeluar = pickDefaultMethodKeluar();
    if (!defMasuk && !defKeluar) return;

    setRows((prevRows) => {
      let changed = false;
      const nextRows = prevRows.map((row) => {
        if (row._saveStatus === "saved") return row;
        const nextRow = { ...row };
        if (defMasuk && !nextRow.paymentMethodIdMasuk) {
          nextRow.paymentMethodIdMasuk = defMasuk.id;
          nextRow["Metode Pembayaran Masuk"] = defMasuk.nama_metode;
          nextRow["Bank Uang Masuk"] = defMasuk.bank || "";
          nextRow["Nomor Rekening Masuk"] = defMasuk.nomor_rekening || "";
          nextRow["Nomor Rekening Pengirim"] = defMasuk.nomor_rekening || "";
          nextRow["Nama Rekening Masuk"] = defMasuk.nama_rekening || "";
          nextRow["Nama Pemilik Rekening Masuk"] = defMasuk.nama_rekening || "";
          changed = true;
        }
        if (defKeluar && !nextRow.paymentMethodIdKeluar) {
          nextRow.paymentMethodIdKeluar = defKeluar.id;
          nextRow["Metode Pembayaran Keluar"] = defKeluar.nama_metode;
          nextRow["Bank Uang Keluar"] = defKeluar.bank || "";
          nextRow["Nomor Rekening Keluar"] = defKeluar.nomor_rekening || "";
          nextRow["Nomor Rekening Penerima"] = defKeluar.nomor_rekening || "";
          nextRow["Nama Rekening Keluar"] = defKeluar.nama_rekening || "";
          nextRow["Nama Pemilik Rekening Keluar"] = defKeluar.nama_rekening || "";
          changed = true;
        }
        return nextRow;
      });
      if (changed) {
        setInitialSnapshot(JSON.stringify(nextRows));
        return nextRows;
      }
      return prevRows;
    });
  }, [isEdit, activeMethods, pickDefaultMethodMasuk, pickDefaultMethodKeluar]);

  // Hydrate untouched create draft rows once async systemSettingsStore & pricingStore finish syncing
  useEffect(() => {
    if (isEdit || hasUserModifiedRef.current || !hasSettingsSynced) return;
    const defaultWilayah =
      operationalDefaults.defaultSamsatWilayah || DEFAULT_FALLBACK_OPERATIONAL.defaultSamsatWilayah;
    const defaultPlatePrefix =
      operationalDefaults.defaultPlatePrefix || DEFAULT_FALLBACK_OPERATIONAL.defaultPlatePrefix;
    const defaultOffice = pricingStore
      .getSamsats()
      .find(
        (s) =>
          s.id === operationalDefaults.defaultSamsatId ||
          (s.wilayah || "").toLowerCase() === defaultWilayah.toLowerCase()
      );
    const resolvedSamsatLabel =
      defaultOffice?.name ||
      (defaultWilayah.toLowerCase().startsWith("samsat ") ? defaultWilayah : `Samsat ${defaultWilayah}`);

    setRows((prevRows) => {
      let changed = false;
      const nextRows = prevRows.map((row) => {
        if (row._saveStatus === "saved") return row;
        const nextRow = { ...row };
        const isDefaultWilayahRow =
          nextRow["Kota/Kabupaten"] === DEFAULT_FALLBACK_OPERATIONAL.defaultSamsatWilayah ||
          nextRow["Samsat Asal"] === `Samsat ${DEFAULT_FALLBACK_OPERATIONAL.defaultSamsatWilayah}`;
        if (isDefaultWilayahRow) {
          if (nextRow["Kota/Kabupaten"] !== defaultWilayah) {
            nextRow["Kota/Kabupaten"] = defaultWilayah;
            changed = true;
          }
          if (nextRow["Samsat Asal"] !== resolvedSamsatLabel) {
            nextRow["Samsat Asal"] = resolvedSamsatLabel;
            nextRow["Samsat"] = resolvedSamsatLabel;
            changed = true;
          }
          if (defaultOffice?.nama_provinsi && nextRow["Provinsi"] !== defaultOffice.nama_provinsi) {
            nextRow["Provinsi"] = defaultOffice.nama_provinsi;
            changed = true;
          }
        }
        if (
          nextRow["Plat No"] === DEFAULT_FALLBACK_OPERATIONAL.defaultPlatePrefix &&
          defaultPlatePrefix !== DEFAULT_FALLBACK_OPERATIONAL.defaultPlatePrefix
        ) {
          nextRow["Plat No"] = defaultPlatePrefix;
          changed = true;
        }
        return nextRow;
      });
      if (changed) {
        setInitialSnapshot(JSON.stringify(nextRows));
        return nextRows;
      }
      return prevRows;
    });
  }, [
    isEdit,
    hasSettingsSynced,
    operationalDefaults.defaultPlatePrefix,
    operationalDefaults.defaultSamsatId,
    operationalDefaults.defaultSamsatWilayah,
  ]);

  // On Edit mode, hydrate server-persisted documents
  useEffect(() => {
    if (!isEdit || !initialData) return;
    const targetOrderNo =
      initialData["Nomor Order"] ||
      initialData.orderNo ||
      (typeof initialData.id === "string" && initialData.id.startsWith("ord:") ? initialData.id.slice(4) : "");
    if (!targetOrderNo) return;

    let isMounted = true;
    documentRepository
      .getDocumentsByOrder(targetOrderNo)
      .then((serverDocs) => {
        if (!isMounted || !Array.isArray(serverDocs) || serverDocs.length === 0) return;
        setRows((prevRows) => {
          if (prevRows.length === 0) return prevRows;
          const firstRow = { ...prevRows[0] };
          const curAwal: UploadedDocItem[] = Array.isArray(firstRow.dokumenAwal) ? [...firstRow.dokumenAwal] : [];
          const curAkhir: UploadedDocItem[] = Array.isArray(firstRow.dokumenAkhir) ? [...firstRow.dokumenAkhir] : [];
          let addedAny = false;

          serverDocs.forEach((sd: any) => {
            const docId = sd.id;
            const arah = String(sd.arahDokumen || sd.arah_dokumen || "").toUpperCase();
            const phaseRaw = String(sd.metadata?.phase || sd.phase || "").toUpperCase();
            const isOutbound =
              arah === "KELUAR" ||
              phaseRaw === "AFTER" ||
              phaseRaw === "OUTBOUND" ||
              sd.documentType === "DOKUMEN_KELUAR";
            const targetList = isOutbound ? curAkhir : curAwal;
            const exists = targetList.some(
              (d) => d.id === docId || d.documentId === docId || (sd.originalName && d.originalName === sd.originalName)
            );
            if (!exists) {
              const fileUrl = sd.fileUrl || documentRepository.getPreviewUrl(docId);
              const downloadUrl = sd.downloadUrl || documentRepository.getDownloadUrl(docId);
              const sizeBytes = Number(sd.sizeBytes || sd.file_size || 0);
              targetList.push({
                id: docId,
                documentId: docId,
                name: sd.customName || sd.originalName || sd.fileName || "Dokumen",
                originalName: sd.originalName || sd.fileName || "Dokumen",
                customName: sd.customName || sd.originalName || sd.fileName,
                kategori: isOutbound ? "Dokumen Keluar" : "Dokumen Masuk",
                size: sizeBytes,
                formattedSize: formatFileSize(sizeBytes),
                mimeType: sd.mimeType || sd.mime_type || "image/jpeg",
                fileUrl,
                downloadUrl,
                createdAt: sd.createdAt || new Date().toISOString(),
                phase: isOutbound ? "AFTER" : "BEFORE",
              });
              addedAny = true;
            }
          });

          if (!addedAny) return prevRows;
          firstRow.dokumenAwal = curAwal;
          firstRow.dokumenAkhir = curAkhir;
          const updatedRows = [firstRow, ...prevRows.slice(1)];
          if (!hasUserModifiedRef.current) {
            setInitialSnapshot(JSON.stringify(updatedRows));
          }
          return updatedRows;
        });
      })
      .catch(() => {});

    return () => {
      isMounted = false;
    };
  }, [isEdit, initialData]);

  // Dialog & submission states
  const [isDiscardDialogOpen, setIsDiscardDialogOpen] = useState(false);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [isValidationAlertOpen, setIsValidationAlertOpen] = useState(false);
  const [isSaveConfirmOpen, setIsSaveConfirmOpen] = useState(false);
  const [pendingSubmitMode, setPendingSubmitMode] = useState<"active" | "all">("all");
  const [deleteDraftTargetIndex, setDeleteDraftTargetIndex] = useState<number | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  // Per-draft UI toggle maps keyed cleanly by stable _draftKey
  const [hasAddressMap, setHasAddressMap] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (isEdit && initialData) {
      const hasInitAddr = Boolean(
        (initialData?.detailAlamat && initialData.detailAlamat.trim()) ||
          (initialData?.["Detail Alamat"] && initialData["Detail Alamat"].trim()) ||
          (initialData?.alamatPenjemputan?.detail && initialData.alamatPenjemputan.detail.trim()) ||
          (initialData?.alamat &&
            initialData.alamat.trim() &&
            initialData.alamat !== "-" &&
            !initialData.alamat.toLowerCase().includes("loket kantor")) ||
          (initialData?.["Alamat"] && initialData["Alamat"].trim() && initialData["Alamat"] !== "-")
      );
      initial["edit-row"] = hasInitAddr;
    }
    return initial;
  });

  const [sameAsCustomerMap, setSameAsCustomerMap] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    if (isEdit && initialData) {
      const cust = (initialData["Nama Customer"] || initialData.customer || "").trim();
      const owner = (initialData["Nama Pemilik (STNK/BPKB)"] || initialData.namaPemilik || "").trim();
      if (cust && owner && cust.toLowerCase() === owner.toLowerCase()) {
        initial["edit-row"] = true;
      }
    }
    return initial;
  });

  const [uploadingAwal, setUploadingAwal] = useState<Record<string, boolean>>({});
  const [uploadingAkhir, setUploadingAkhir] = useState<Record<string, boolean>>({});
  const [isDraggingAwal, setIsDraggingAwal] = useState<Record<string, boolean>>({});
  const [isDraggingAkhir, setIsDraggingAkhir] = useState<Record<string, boolean>>({});

  const [previewDoc, setPreviewDoc] = useState<{
    isOpen: boolean;
    title: string;
    documentName: string;
    rawUrl?: string;
    fileType?: "image" | "pdf" | string;
    documentId?: string;
  } | null>(null);

  const fileInputAwalRef = useRef<HTMLInputElement | null>(null);
  const fileInputAkhirRef = useRef<HTMLInputElement | null>(null);
  const [activeUploadDraftIndex, setActiveUploadDraftIndex] = useState<number>(0);

  const safeActiveIndex = Math.min(Math.max(0, activeDraftIndex), Math.max(0, rows.length - 1));
  const activeRow = rows[safeActiveIndex] || rows[0];
  const activeDraftKey = String(activeRow?._draftKey || safeActiveIndex);
  const isActiveSaved = activeRow?._saveStatus === "saved";

  const unsavedRowsWithIndex = useMemo(
    () => rows.map((r, idx) => ({ row: r, idx })).filter(({ row }) => row._saveStatus !== "saved"),
    [rows]
  );

  const isFormDirty = useMemo(() => {
    if (isEdit) return JSON.stringify(rows) !== initialSnapshot;
    const unsavedChanged = rows.some(
      (r) =>
        r._saveStatus !== "saved" &&
        Boolean(
          (r["Nama Customer"] || "").trim() ||
            (r["Nama Pemilik (STNK/BPKB)"] || "").trim() ||
            (r["Nomor HP"] || "").trim() ||
            ((r["Plat No"] || "").trim() &&
              r["Plat No"] !== (operationalDefaults.defaultPlatePrefix || DEFAULT_FALLBACK_OPERATIONAL.defaultPlatePrefix)) ||
            Number(r["Uang Masuk dari Konsumen"] || 0) > 0 ||
            Number(r["Biaya Pokok Samsat"] || 0) > 0 ||
            (r["Keterangan"] || "").trim() ||
            (Array.isArray(r.dokumenAwal) && r.dokumenAwal.length > 0) ||
            (Array.isArray(r.dokumenAkhir) && r.dokumenAkhir.length > 0)
        )
    );
    return unsavedChanged || JSON.stringify(rows) !== initialSnapshot;
  }, [rows, initialSnapshot, isEdit]);

  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  const handleCancelClick = useCallback(() => {
    if (isFormDirty && unsavedRowsWithIndex.length > 0) {
      setIsDiscardDialogOpen(true);
    } else {
      onBackRef.current();
    }
  }, [isFormDirty, unsavedRowsWithIndex.length]);

  const handleConfirmDiscard = useCallback(() => {
    setIsDiscardDialogOpen(false);
    onBackRef.current();
  }, []);

  const isDraftPopulated = (r: any): boolean => {
    if (!r || r._saveStatus === "saved") return false;
    return Boolean(
      (r["Nama Customer"] || "").trim() ||
        (r["Nama Pemilik (STNK/BPKB)"] || "").trim() ||
        (r["Nomor HP"] || "").trim() ||
        ((r["Plat No"] || "").trim() &&
          r["Plat No"] !== (operationalDefaults.defaultPlatePrefix || DEFAULT_FALLBACK_OPERATIONAL.defaultPlatePrefix)) ||
        Number(r["Uang Masuk dari Konsumen"] || 0) > 0 ||
        Number(r["Biaya Pokok Samsat"] || 0) > 0 ||
        (r["Keterangan"] || "").trim() ||
        (Array.isArray(r.dokumenAwal) && r.dokumenAwal.length > 0) ||
        (Array.isArray(r.dokumenAkhir) && r.dokumenAkhir.length > 0)
    );
  };

  // Validate a single draft and tag errors with tab hints
  const validateSingleDraft = useCallback(
    (row: any, prefix = ""): { errors: string[]; tabFlags: Record<FormTabKey, boolean> } => {
      const errors: string[] = [];
      const tabFlags: Record<FormTabKey, boolean> = {
        "order-vehicle": false,
        finance: false,
        documents: false,
      };

      const customer = (row["Nama Customer"] || row.customer || "").trim();
      const nopol = (row["Plat No"] || row.nopol || "").trim();
      const phone = (row["Nomor HP"] || row["No HP"] || row.phone || "").trim();
      const phoneDigits = phone.replace(/[^0-9]/g, "");

      if (!customer) {
        errors.push(`${prefix}Nama Customer wajib diisi`);
        tabFlags["order-vehicle"] = true;
      }
      if (!row["Jenis Pengurusan"] || !String(row["Jenis Pengurusan"]).trim()) {
        errors.push(`${prefix}Jenis Pengurusan wajib diisi`);
        tabFlags["order-vehicle"] = true;
      }
      if (!nopol || nopol === (operationalDefaults.defaultPlatePrefix || "B") || nopol === "B -" || nopol.length < 3) {
        errors.push(`${prefix}Nomor Polisi wajib diisi lengkap`);
        tabFlags["order-vehicle"] = true;
      }
      if (!phone || phoneDigits.length < 9) {
        errors.push(`${prefix}Nomor HP / WhatsApp Customer wajib diisi (minimal 9 digit angka)`);
        tabFlags["order-vehicle"] = true;
      }
      if (!String(row["Samsat Asal"] || row["Samsat"] || "").trim()) {
        errors.push(`${prefix}Samsat Asal wajib dipilih`);
        tabFlags["order-vehicle"] = true;
      }

      if (
        row["Biaya Pokok Samsat"] === undefined ||
        row["Biaya Pokok Samsat"] === "" ||
        isNaN(Number(row["Biaya Pokok Samsat"]))
      ) {
        errors.push(`${prefix}Biaya Pokok Samsat wajib diisi`);
        tabFlags.finance = true;
      }
      if (row["Biaya Jasa"] === undefined || row["Biaya Jasa"] === "" || isNaN(Number(row["Biaya Jasa"]))) {
        errors.push(`${prefix}Biaya Jasa Kantor wajib diisi`);
        tabFlags.finance = true;
      }

      const totalKomponenBiaya =
        (Number(row["Biaya Pokok Samsat"]) || 0) +
        (Number(row["Biaya Jasa"]) || 0) +
        (Number(row["Biaya Antar Jemput"]) || 0) +
        (Number(row["Biaya Lainnya"]) || 0);
      if (totalKomponenBiaya <= 0) {
        errors.push(`${prefix}Total Tagihan Konsumen harus lebih dari Rp 0 (isi minimal satu komponen biaya)`);
        tabFlags.finance = true;
      }

      const uangMasuk = Number(row["Uang Masuk dari Konsumen"] || 0);
      const pmMasukId = String(row.paymentMethodIdMasuk || "").trim();
      if (pmMasukId && pmMasukId !== "__snapshot_masuk__") {
        const masterMasuk = allMethods.find((m) => m.id === pmMasukId);
        if (masterMasuk && masterMasuk.status !== "Aktif") {
          errors.push(`${prefix}Metode / Rekening Penerimaan sedang Nonaktif di Master Data`);
          tabFlags.finance = true;
        }
      }
      if (uangMasuk > 0 && !row["Metode Pembayaran Masuk"] && !row["Bank Uang Masuk"]) {
        errors.push(`${prefix}Metode / Rekening Penerimaan wajib dipilih`);
        tabFlags.finance = true;
      }

      const biayaSamsat = Number(row["Biaya Pokok Samsat"] || 0);
      const pmKeluarId = String(row.paymentMethodIdKeluar || "").trim();
      if (pmKeluarId && pmKeluarId !== "__snapshot_keluar__") {
        const masterKeluar = allMethods.find((m) => m.id === pmKeluarId);
        if (masterKeluar && masterKeluar.status !== "Aktif") {
          errors.push(`${prefix}Sumber Dana Pengeluaran sedang Nonaktif di Master Data`);
          tabFlags.finance = true;
        }
      }
      if (biayaSamsat > 0 && !row["Metode Pembayaran Keluar"] && !row["Bank Uang Keluar"]) {
        errors.push(`${prefix}Sumber Dana Pengeluaran wajib dipilih`);
        tabFlags.finance = true;
      }

      return { errors, tabFlags };
    },
    [allMethods]
  );

  // Add new draft with strictly unique internal Nomor Order & No Invoice
  const handleAddDraft = () => {
    hasUserModifiedRef.current = true;
    const nextRow = createEmptyRow(rows);
    const nextIdx = rows.length;
    setRows((prev) => [...prev, nextRow]);
    setActiveDraftIndex(nextIdx);
    setActiveTab("order-vehicle");
    toast.info(`Draft Data Penjualan #${nextIdx + 1} ditambahkan`);
  };

  const confirmRemoveDraftAt = (index: number) => {
    const targetRow = rows[index];
    if (!targetRow) return;
    if (rows.length === 1) {
      toast.error("Minimal harus ada satu draft data penjualan");
      return;
    }
    if (isDraftPopulated(targetRow)) {
      setDeleteDraftTargetIndex(index);
      return;
    }
    executeRemoveDraftAt(index);
  };

  const executeRemoveDraftAt = (index: number) => {
    const targetKey = String(rows[index]?._draftKey || "");
    const nextRows = rows.filter((_, i) => i !== index);
    setRows(nextRows);
    if (targetKey) {
      setHasAddressMap((prev) => {
        const copy = { ...prev };
        delete copy[targetKey];
        return copy;
      });
      setSameAsCustomerMap((prev) => {
        const copy = { ...prev };
        delete copy[targetKey];
        return copy;
      });
    }
    setActiveDraftIndex((prevIdx) => {
      if (prevIdx >= nextRows.length) return Math.max(0, nextRows.length - 1);
      if (index < prevIdx) return Math.max(0, prevIdx - 1);
      return prevIdx;
    });
    setDeleteDraftTargetIndex(null);
  };

  const handleToggleSameAsCustomer = (rowIndex: number, checked: boolean) => {
    const row = rows[rowIndex];
    if (!row || row._saveStatus === "saved") return;
    const key = String(row._draftKey || rowIndex);
    setSameAsCustomerMap((prev) => ({ ...prev, [key]: checked }));
    if (checked) {
      const custName = row["Nama Customer"] || "";
      handleFieldChange(rowIndex, "Nama Pemilik (STNK/BPKB)", custName);
    }
  };

  const handleSelectPaymentMethodMasuk = (rowIndex: number, selectedValue: string) => {
    const row = rows[rowIndex];
    if (!row || row._saveStatus === "saved") return;
    if (selectedValue === "__snapshot_masuk__") return;
    const matched = activeMethods.find((m) => m.id === selectedValue);
    if (!matched) return;

    hasUserModifiedRef.current = true;
    setRows((prev) => {
      const next = [...prev];
      const target = { ...next[rowIndex] };
      target.paymentMethodIdMasuk = matched.id;
      target["Metode Pembayaran Masuk"] = matched.nama_metode || "";
      target["Bank Uang Masuk"] = matched.bank || "";
      target["Nomor Rekening Masuk"] = matched.nomor_rekening || "";
      target["Nomor Rekening Pengirim"] = matched.nomor_rekening || "";
      target["Nama Rekening Masuk"] = matched.nama_rekening || "";
      target["Nama Pemilik Rekening Masuk"] = matched.nama_rekening || "";
      next[rowIndex] = target;
      return next;
    });
  };

  const handleSelectPaymentMethodKeluar = (rowIndex: number, selectedValue: string) => {
    const row = rows[rowIndex];
    if (!row || row._saveStatus === "saved") return;
    if (selectedValue === "__snapshot_keluar__") return;
    const matched = activeMethods.find((m) => m.id === selectedValue);
    if (!matched) return;

    hasUserModifiedRef.current = true;
    setRows((prev) => {
      const next = [...prev];
      const target = { ...next[rowIndex] };
      target.paymentMethodIdKeluar = matched.id;
      target["Metode Pembayaran Keluar"] = matched.nama_metode || "";
      target["Bank Uang Keluar"] = matched.bank || "";
      target["Nomor Rekening Keluar"] = matched.nomor_rekening || "";
      target["Nomor Rekening Penerima"] = matched.nomor_rekening || "";
      target["Nama Rekening Keluar"] = matched.nama_rekening || "";
      target["Nama Pemilik Rekening Keluar"] = matched.nama_rekening || "";
      next[rowIndex] = target;
      return next;
    });
  };

  const handleFieldChange = (rowIndex: number, fieldKey: string, value: any) => {
    const existingRow = rows[rowIndex];
    if (!existingRow || existingRow._saveStatus === "saved") return;

    hasUserModifiedRef.current = true;
    const draftKey = String(existingRow._draftKey || rowIndex);
    const updated = [...rows];
    const current = { ...updated[rowIndex], [fieldKey]: value };

    if (fieldKey === "Nama Customer" && sameAsCustomerMap[draftKey]) {
      current["Nama Pemilik (STNK/BPKB)"] = value;
    }

    // Dynamic fee lookup when Jenis Pengurusan or Samsat Asal changes
    if (fieldKey === "Jenis Pengurusan") {
      const currentSamsat = current["Samsat Asal"] || current["Samsat"];
      const pricing = lookupBiayaLayanan(value, currentSamsat);
      if (pricing) {
        current["Biaya Jasa"] = pricing.biayaJasa;
        if (pricing.biayaAntarJemput !== undefined) {
          current["Biaya Antar Jemput"] = pricing.biayaAntarJemput;
        }
      }
      const isNextMutasi = String(value || "").toLowerCase().includes("mutasi");
      if (!isNextMutasi) {
        current["Samsat Tujuan"] = "-";
      } else if (current["Samsat Tujuan"] === "-") {
        current["Samsat Tujuan"] = "";
      }
    }

    if (fieldKey === "Samsat Asal" || fieldKey === "Samsat") {
      const currentService = current["Jenis Pengurusan"];
      const pricing = lookupBiayaLayanan(currentService, value);
      if (pricing) {
        current["Biaya Jasa"] = pricing.biayaJasa;
        if (pricing.biayaAntarJemput !== undefined) {
          current["Biaya Antar Jemput"] = pricing.biayaAntarJemput;
        }
      }
      current["Samsat"] = value;
      current["Samsat Asal"] = value;
    }

    // Sync Dokumen BPKB & BPKB
    if (fieldKey === "Dokumen BPKB") {
      current["BPKB"] = value;
      current["Status BPKB"] = value === "Ada" ? "Proses" : value === "Tidak Ada" ? "-" : current["Status BPKB"] || "-";
    } else if (fieldKey === "BPKB") {
      current["Dokumen BPKB"] = value;
    }

    if (fieldKey === "Nomor TTB BPKB") {
      current["TTB BPKB"] = value;
    } else if (fieldKey === "TTB BPKB") {
      current["Nomor TTB BPKB"] = value;
    }

    if (fieldKey === "Tanda Terima") {
      current["Nomor Tanda Terima"] = value;
    } else if (fieldKey === "Nomor Tanda Terima") {
      current["Tanda Terima"] = value;
    }

    if (fieldKey === "Nomor HP") {
      current["No HP"] = value;
    } else if (fieldKey === "No HP") {
      current["Nomor HP"] = value;
    }

    // Financial calculations & status derivations
    if (
      fieldKey === "Uang Masuk dari Konsumen" ||
      fieldKey === "Biaya Pokok Samsat" ||
      fieldKey === "Biaya Jasa" ||
      fieldKey === "Biaya Antar Jemput" ||
      fieldKey === "Biaya Lainnya" ||
      fieldKey === "Total Tagihan Konsumen" ||
      fieldKey === "Samsat Asal" ||
      fieldKey === "Samsat" ||
      fieldKey === "Jenis Pengurusan"
    ) {
      const uangMasuk = Math.max(0, Number(current["Uang Masuk dari Konsumen"] || 0));
      const biayaSamsat = Math.max(0, Number(current["Biaya Pokok Samsat"] || 0));
      const biayaJasa = Math.max(0, Number(current["Biaya Jasa"] || 0));
      const biayaAntarJemput = Math.max(0, Number(current["Biaya Antar Jemput"] || 0));
      const biayaLainnya = Math.max(0, Number(current["Biaya Lainnya"] || 0));

      let totalTagihan = Number(current["Total Tagihan Konsumen"] || 0);
      if (
        fieldKey === "Biaya Jasa" ||
        fieldKey === "Biaya Antar Jemput" ||
        fieldKey === "Biaya Lainnya" ||
        fieldKey === "Biaya Pokok Samsat" ||
        fieldKey === "Samsat Asal" ||
        fieldKey === "Samsat" ||
        fieldKey === "Jenis Pengurusan"
      ) {
        totalTagihan = biayaSamsat + biayaJasa + biayaAntarJemput + biayaLainnya;
        current["Total Tagihan Konsumen"] = totalTagihan;
      }

      const sisaTagihan = Math.max(0, totalTagihan - uangMasuk);
      const cashback = Math.max(0, uangMasuk - totalTagihan);
      const profit = resolveCanonicalInvoiceProfitAndHold({
        totalTagihan,
        verifiedPaid: uangMasuk,
        biayaSamsat,
        biayaLainnya,
      }).grossProfit;

      current["Sisa Tagihan"] = sisaTagihan;
      current["Jumlah Cashback"] = cashback;
      current["Profit"] = profit;

      if (uangMasuk === 0) {
        current["Status Pembayaran"] = "Belum Bayar";
      } else if (totalTagihan > 0 && uangMasuk < totalTagihan) {
        current["Status Pembayaran"] = "Kurang Bayar";
      } else if (totalTagihan > 0 && uangMasuk > totalTagihan) {
        current["Status Pembayaran"] = "Kelebihan Bayar";
      } else {
        current["Status Pembayaran"] = "Lunas";
      }
    }

    // Regenerate unique order & invoice number across existing + sibling drafts when Tanggal Masuk Berkas changes
    if (fieldKey === "Tanggal Masuk Berkas" && !isEdit) {
      const siblingDrafts = updated.filter((_, i) => i !== rowIndex);
      const { orderNo: newOrderNo, invoiceNo: newInvoiceNo } = generateUniqueDraftNumbers(value, siblingDrafts);
      current["Nomor Order"] = newOrderNo;
      current["No Invoice"] = newInvoiceNo;
    }

    updated[rowIndex] = current;
    setRows(updated);
  };

  const handleAddressChange = (rowIndex: number, addrKey: string, val: string) => {
    const existingRow = rows[rowIndex];
    if (!existingRow || existingRow._saveStatus === "saved") return;

    hasUserModifiedRef.current = true;
    const updated = [...rows];
    const current = { ...updated[rowIndex], [addrKey]: val };

    const fullAlamat = [
      current["Detail Alamat"] || "",
      current["Nomor Rumah"] ? `No. ${current["Nomor Rumah"]}` : "",
      current["RT/RW"] ? `RT/RW ${current["RT/RW"]}` : "",
      current["Kelurahan/Desa"] ? `Kel. ${current["Kelurahan/Desa"]}` : "",
      current["Kecamatan"] ? `Kec. ${current["Kecamatan"]}` : "",
      current["Kota/Kabupaten"] || "",
      current["Provinsi"] || "",
    ]
      .filter(Boolean)
      .join(", ");

    current["Alamat"] = fullAlamat;
    updated[rowIndex] = current;
    setRows(updated);
  };

  // Document upload handlers (keyed by _draftKey)
  const triggerUploadAwal = (rowIndex: number) => {
    if (rows[rowIndex]?._saveStatus === "saved") return;
    setActiveUploadDraftIndex(rowIndex);
    if (fileInputAwalRef.current) {
      fileInputAwalRef.current.value = "";
      fileInputAwalRef.current.click();
    }
  };

  const triggerUploadAkhir = (rowIndex: number) => {
    if (rows[rowIndex]?._saveStatus === "saved") return;
    setActiveUploadDraftIndex(rowIndex);
    if (fileInputAkhirRef.current) {
      fileInputAkhirRef.current.value = "";
      fileInputAkhirRef.current.click();
    }
  };

  const handleProcessFiles = async (
    files: File[],
    type: "dokumenAwal" | "dokumenAkhir",
    rowIndex: number
  ) => {
    const targetRow = rows[rowIndex];
    if (!targetRow || targetRow._saveStatus === "saved" || files.length === 0) return;

    const draftKey = String(targetRow._draftKey || rowIndex);
    const isAwal = type === "dokumenAwal";
    const setUploading = isAwal ? setUploadingAwal : setUploadingAkhir;

    setUploading((prev) => ({ ...prev, [draftKey]: true }));

    try {
      const editOrderNo = isEdit
        ? initialData?.orderNo ||
          initialData?.["Nomor Order"] ||
          (typeof initialData?.id === "string" && initialData.id.startsWith("ord:") ? initialData.id.slice(4) : "")
        : "";

      const newItems: UploadedDocItem[] = [];
      const hasAuthToken =
        (typeof window !== "undefined" && Boolean(window.localStorage?.getItem("auth_token"))) ||
        (typeof process !== "undefined" && Boolean(process.env?.AUTH_TOKEN));
      const shouldUploadToBackend = Boolean(editOrderNo || hasAuthToken);

      for (const file of files) {
        const processed = await processDocumentUpload(file);
        let docId = `doc-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        let fileUrl = processed.fileUrl;
        let downloadUrl = processed.fileUrl;

        if (shouldUploadToBackend) {
          try {
            const uploadFile = processed.file || file;
            const uploaded = await documentRepository.uploadDocument(uploadFile, {
              ...(editOrderNo ? { orderNo: editOrderNo } : {}),
              documentType: "OTHER",
              metadata: {
                phase: isAwal ? "BEFORE" : "AFTER",
                originalName: file.name,
                arahDokumen: isAwal ? "MASUK" : "KELUAR",
              },
            });
            if (uploaded?.id) {
              docId = uploaded.id;
              fileUrl = uploaded.fileUrl || documentRepository.getPreviewUrl(uploaded.id);
              downloadUrl = uploaded.downloadUrl || documentRepository.getDownloadUrl(uploaded.id);
            }
          } catch (uploadErr) {
            const classified = classifyActionError(uploadErr, { entityLabel: "Dokumen" });
            throw new Error(`${file.name}: ${classified.message}`);
          }
        }

        newItems.push({
          id: docId,
          documentId: docId,
          name: processed.fileName || file.name,
          originalName: processed.fileName || file.name,
          customName: processed.fileName || file.name,
          kategori: isAwal ? "Dokumen Masuk" : "Dokumen Keluar",
          size: processed.fileSize,
          formattedSize: formatFileSize(processed.fileSize),
          mimeType: processed.mimeType,
          fileUrl,
          downloadUrl,
          createdAt: new Date().toISOString(),
          phase: isAwal ? "BEFORE" : "AFTER",
        });
      }

      setRows((prevRows) => {
        const copy = [...prevRows];
        const target = copy[rowIndex];
        if (!target) return prevRows;
        const currentList = Array.isArray(target[type]) ? target[type] : [];
        copy[rowIndex] = { ...target, [type]: [...currentList, ...newItems] };
        return copy;
      });
      hasUserModifiedRef.current = true;
      toast.success(
        `${files.length} berkas ${isAwal ? "Dokumen Masuk (INBOUND)" : "Dokumen Keluar (OUTBOUND)"} berhasil ditambahkan.`
      );
    } catch (err: any) {
      const classified = classifyActionError(err, { entityLabel: "Dokumen" });
      toast.error(classified.message || "Gagal mengunggah berkas dokumen ke server.");
    } finally {
      setUploading((prev) => ({ ...prev, [draftKey]: false }));
    }
  };

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    type: "dokumenAwal" | "dokumenAkhir"
  ) => {
    const files = Array.from(e.target.files || []);
    await handleProcessFiles(files, type, activeUploadDraftIndex);
    if (e.target) e.target.value = "";
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragEnter = (e: React.DragEvent, type: "dokumenAwal" | "dokumenAkhir", draftKey: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (type === "dokumenAwal") {
      setIsDraggingAwal((prev) => ({ ...prev, [draftKey]: true }));
    } else {
      setIsDraggingAkhir((prev) => ({ ...prev, [draftKey]: true }));
    }
  };

  const handleDragLeave = (e: React.DragEvent, type: "dokumenAwal" | "dokumenAkhir", draftKey: string) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget.contains(e.relatedTarget as Node)) return;
    if (type === "dokumenAwal") {
      setIsDraggingAwal((prev) => ({ ...prev, [draftKey]: false }));
    } else {
      setIsDraggingAkhir((prev) => ({ ...prev, [draftKey]: false }));
    }
  };

  const handleDrop = async (
    e: React.DragEvent,
    type: "dokumenAwal" | "dokumenAkhir",
    rowIndex: number,
    draftKey: string
  ) => {
    e.preventDefault();
    e.stopPropagation();
    if (type === "dokumenAwal") {
      setIsDraggingAwal((prev) => ({ ...prev, [draftKey]: false }));
    } else {
      setIsDraggingAkhir((prev) => ({ ...prev, [draftKey]: false }));
    }
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      await handleProcessFiles(files, type, rowIndex);
    }
  };

  const handleRemoveDoc = async (rowIndex: number, type: "dokumenAwal" | "dokumenAkhir", docId: string) => {
    const targetRow = rows[rowIndex];
    if (!targetRow || targetRow._saveStatus === "saved") return;
    const currentList = Array.isArray(targetRow[type]) ? targetRow[type] : [];
    if (docId && !docId.startsWith("doc-") && !docId.startsWith("data:")) {
      try {
        await documentRepository.deleteDocument(docId);
      } catch (err) {
        const classified = classifyActionError(err, { entityLabel: "Dokumen" });
        toast.error(classified.message || "Gagal menghapus dokumen dari server.");
        return;
      }
    }
    const updatedList = currentList.filter((d: UploadedDocItem) => d.id !== docId);
    handleFieldChange(rowIndex, type, updatedList);
    toast.success("Berkas dokumen dihapus dari daftar");
  };

  const handleUpdateDocName = (
    rowIndex: number,
    type: "dokumenAwal" | "dokumenAkhir",
    docId: string,
    newName: string
  ) => {
    const targetRow = rows[rowIndex];
    if (!targetRow || targetRow._saveStatus === "saved") return;
    const currentList = Array.isArray(targetRow[type]) ? targetRow[type] : [];
    const updatedList = currentList.map((d: UploadedDocItem) =>
      d.id === docId ? { ...d, name: newName, customName: newName, kategori: newName } : d
    );
    handleFieldChange(rowIndex, type, updatedList);
  };

  const handleDownloadDoc = async (doc: UploadedDocItem) => {
    let url = doc.downloadUrl || doc.fileUrl;
    const targetDocId = doc.documentId || doc.id;
    if (targetDocId && !/^doc-\d+-/i.test(String(targetDocId)) && (!url || !url.startsWith("data:"))) {
      try {
        url = await documentRepository.getAuthenticatedDownloadUrl(targetDocId);
      } catch {}
    }
    if (!url) {
      toast.error("Tautan berkas tidak tersedia.");
      return;
    }
    const a = document.createElement("a");
    a.href = url;
    a.download = doc.name;
    a.target = "_blank";
    a.rel = "noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Format a row right before submitting to repository / store
  const buildFormattedRow = (row: any) => {
    const formatted = { ...row };
    const draftKey = String(row._draftKey || "");

    if (formatted["Tanggal Masuk Berkas"]) {
      formatted["Tanggal Masuk Berkas"] = formatDateDDMMYYYY(formatted["Tanggal Masuk Berkas"]);
    }
    if (formatted["Tanggal Uang Masuk"]) {
      formatted["Tanggal Uang Masuk"] = formatDateDDMMYYYY(formatted["Tanggal Uang Masuk"]);
    }
    if (formatted["Tanggal Uang Keluar"]) {
      formatted["Tanggal Uang Keluar"] = formatDateDDMMYYYY(formatted["Tanggal Uang Keluar"]);
    }

    const detail = (formatted["Detail Alamat"] || "").trim();
    const nomor = (formatted["Nomor Rumah"] || "").trim();
    const rtRw = (formatted["RT/RW"] || "").trim();
    const kelurahan = (formatted["Kelurahan/Desa"] || "").trim();
    const kecamatan = (formatted["Kecamatan"] || "").trim();
    const kota = (formatted["Kota/Kabupaten"] || "").trim();
    const provinsi = (formatted["Provinsi"] || "").trim();
    const fullAlamat = [
      detail,
      nomor ? `No. ${nomor}` : "",
      rtRw ? `RT/RW ${rtRw}` : "",
      kelurahan ? `Kel. ${kelurahan}` : "",
      kecamatan ? `Kec. ${kecamatan}` : "",
      kota,
      provinsi,
    ]
      .filter(Boolean)
      .join(", ");

    formatted["Alamat"] = fullAlamat || formatted["Alamat"] || "";
    formatted.detailAlamat = detail;
    formatted.kota = kota;
    formatted.kecamatan = kecamatan;
    formatted.kelurahan = kelurahan;
    formatted.rtRw = rtRw;
    formatted.nomorRumah = nomor;
    formatted.provinsi = provinsi;
    formatted.patokan = (formatted["Patokan"] || "").trim();
    formatted.linkLokasi = (formatted["Link Lokasi"] || "").trim();

    formatted.alamatPenjemputan = {
      detail,
      kota,
      kecamatan,
      kelurahan,
      rtRw,
      nomor,
      landmark: (formatted["Patokan"] || "").trim(),
      mapsUrl: (formatted["Link Lokasi"] || "").trim(),
      provinsi,
    };
    formatted.alamatPengantaran = { ...formatted.alamatPenjemputan };

    if (formatted["Samsat Asal"]) {
      formatted["Samsat"] = formatted["Samsat Asal"];
    } else if (formatted["Samsat"]) {
      formatted["Samsat Asal"] = formatted["Samsat"];
    }

    formatted["Biaya Jasa"] = Number(formatted["Biaya Jasa"]) || 0;
    formatted.biayaJasa = formatted["Biaya Jasa"];
    formatted["Biaya Antar Jemput"] = Number(formatted["Biaya Antar Jemput"]) || 0;
    formatted.biayaAntarJemput = formatted["Biaya Antar Jemput"];
    formatted["Biaya Lainnya"] = Number(formatted["Biaya Lainnya"]) || 0;
    formatted.biayaLainnya = formatted["Biaya Lainnya"];

    // Preserve Kas Masuk snapshot
    const rekMasuk = (
      formatted["Nomor Rekening Masuk"] ||
      formatted["Nomor Rekening Pengirim"] ||
      formatted.noRekeningMasuk ||
      ""
    ).trim();
    formatted["Nomor Rekening Pengirim"] = rekMasuk;
    formatted["Nomor Rekening Masuk"] = rekMasuk;
    formatted.noRekeningPengirim = rekMasuk;
    formatted.noRekeningMasuk = rekMasuk;

    const namaRekMasuk = (
      formatted["Nama Rekening Masuk"] ||
      formatted["Nama Pemilik Rekening Masuk"] ||
      formatted.namaRekeningMasuk ||
      ""
    ).trim();
    formatted["Nama Rekening Masuk"] = namaRekMasuk;
    formatted["Nama Pemilik Rekening Masuk"] = namaRekMasuk;
    formatted.namaRekeningMasuk = namaRekMasuk;

    // Preserve Kas Keluar snapshot (strictly without fake "Nama Penerima")
    const rekKeluar = (
      formatted["Nomor Rekening Keluar"] ||
      formatted["Nomor Rekening Penerima"] ||
      formatted.noRekeningKeluar ||
      ""
    ).trim();
    formatted["Nomor Rekening Penerima"] = rekKeluar;
    formatted["Nomor Rekening Keluar"] = rekKeluar;
    formatted.noRekeningPenerima = rekKeluar;
    formatted.noRekeningKeluar = rekKeluar;

    const namaRekKeluar = (
      formatted["Nama Rekening Keluar"] ||
      formatted["Nama Pemilik Rekening Keluar"] ||
      formatted.namaRekeningKeluar ||
      ""
    ).trim();
    formatted["Nama Rekening Keluar"] = namaRekKeluar;
    formatted["Nama Pemilik Rekening Keluar"] = namaRekKeluar;
    formatted.namaRekeningKeluar = namaRekKeluar;
    formatted.namaPenerimaKeluar = namaRekKeluar;
    delete formatted["Nama Penerima"];
    delete formatted["Nama Rekening/Penerima"];
    formatted.namaPenerima = "";

    // Forward payment method IDs only when real Master Data record IDs exist (not synthetic edit sentinel)
    if (formatted.paymentMethodIdMasuk === "__snapshot_masuk__") {
      delete formatted.paymentMethodIdMasuk;
    }
    if (formatted.paymentMethodIdKeluar === "__snapshot_keluar__") {
      delete formatted.paymentMethodIdKeluar;
    }

    if (!formatted["No Invoice"]) {
      const ordNum = formatted["Nomor Order"];
      if (ordNum && ordNum.startsWith("ORD-")) {
        formatted["No Invoice"] = ordNum.replace(/^ORD-/, "INV-");
      } else {
        const generated = generateUniqueDraftNumbers(formatted["Tanggal Masuk Berkas"], []);
        formatted["No Invoice"] = generated.invoiceNo;
      }
    }

    formatted["Nomor Tanda Terima"] = formatted["Nomor Tanda Terima"] || formatted["Tanda Terima"] || "";
    formatted["Tanda Terima"] = formatted["Tanda Terima"] || formatted["Nomor Tanda Terima"] || "";
    formatted["Dokumen BPKB"] = formatted["Dokumen BPKB"] || formatted["BPKB"] || "Ada";
    formatted["BPKB"] = formatted["Dokumen BPKB"];
    formatted["TTB BPKB"] = formatted["TTB BPKB"] || formatted["Nomor TTB BPKB"] || "";
    formatted["Nomor TTB BPKB"] = formatted["TTB BPKB"];
    formatted["Keterangan Dokumen BPKB"] =
      formatted["Keterangan Dokumen BPKB"] || formatted.keteranganDokumenBPKB || "";
    formatted.keteranganDokumenBPKB = formatted["Keterangan Dokumen BPKB"];
    formatted["Keterangan"] = formatted["Keterangan"] || "";
    formatted.catatanOrder = formatted["Keterangan"];
    formatted.catatan = formatted["Keterangan"];
    formatted.tanggalUangMasuk = formatted["Tanggal Uang Masuk"];
    formatted.tanggalPengeluaranSamsat = formatted["Tanggal Uang Keluar"];

    if (sameAsCustomerMap[draftKey]) {
      formatted["Nama Pemilik (STNK/BPKB)"] = formatted["Nama Customer"];
    }

    const svcLower = String(formatted["Jenis Pengurusan"] || "").toLowerCase();
    const catLower = String(category || subTabName || "").toLowerCase();
    const isMutasiService =
      svcLower.includes("mutasi") ||
      catLower.includes("mutasi") ||
      formatted["Jenis Pengurusan"] === "Mutasi Asal Samsat" ||
      formatted["Jenis Pengurusan"] === "Mutasi Antar Daerah";

    if (
      !isMutasiService &&
      (!formatted["Samsat Tujuan"] || formatted["Samsat Tujuan"].trim() === "" || formatted["Samsat Tujuan"] === "-")
    ) {
      formatted["Samsat Tujuan"] = "-";
    }

    if (Array.isArray(formatted.dokumenAwal)) {
      formatted.dokumenAwal = formatted.dokumenAwal.map((d: any) => ({
        ...d,
        name: d.customName || d.name,
        kategori: d.customName || d.kategori || "Dokumen Masuk",
      }));
    }
    if (Array.isArray(formatted.dokumenAkhir)) {
      formatted.dokumenAkhir = formatted.dokumenAkhir.map((d: any) => ({
        ...d,
        name: d.customName || d.name,
        kategori: d.customName || d.kategori || "Dokumen Keluar",
      }));
    }

    return formatted;
  };

  const executeActualSubmit = async () => {
    if (isSubmitting || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);

    const targets =
      pendingSubmitMode === "active"
        ? [{ row: activeRow, idx: safeActiveIndex }]
        : unsavedRowsWithIndex;

    const formattedTargets = targets
      .filter(({ row }) => row && row._saveStatus !== "saved")
      .map(({ row }) => buildFormattedRow(row));

    if (formattedTargets.length === 0) {
      setIsSaveConfirmOpen(false);
      isSubmittingRef.current = false;
      setIsSubmitting(false);
      return;
    }

    const remainingAfterActive =
      pendingSubmitMode === "active"
        ? unsavedRowsWithIndex.filter(({ idx }) => idx !== safeActiveIndex).length
        : 0;
    const keepOpen = !isEdit && remainingAfterActive > 0;

    try {
      const result = await onSubmit(formattedTargets, { keepOpen });

      const savedDraftKeys: string[] = Array.isArray(result?.savedDraftKeys) ? result.savedDraftKeys : [];
      const savedOrderNos: string[] = Array.isArray(result?.savedOrderNos) ? result.savedOrderNos : [];

      if (savedDraftKeys.length > 0) {
        setRows((prevRows) =>
          prevRows.map((r) => {
            const pos = savedDraftKeys.indexOf(String(r._draftKey));
            if (pos === -1) return r;
            return {
              ...r,
              _saveStatus: "saved" as const,
              _savedOrderNo: savedOrderNos[pos] || r["Nomor Order"] || "",
              "Nomor Order": savedOrderNos[pos] || r["Nomor Order"],
            };
          })
        );
      }

      if (result === false || (result && typeof result === "object" && result.success === false)) {
        setIsSaveConfirmOpen(false);
        return;
      }

      setIsSaveConfirmOpen(false);
      if (keepOpen) {
        toast.success(
          `Data Penjualan (${savedOrderNos[0] || activeRow["Nomor Order"]}) berhasil disimpan. Anda masih memiliki ${remainingAfterActive} draft yang belum disimpan.`
        );
        const nextUnsavedIdx = rows.findIndex(
          (r, i) => i !== safeActiveIndex && r._saveStatus !== "saved" && !savedDraftKeys.includes(String(r._draftKey))
        );
        if (nextUnsavedIdx >= 0) {
          setActiveDraftIndex(nextUnsavedIdx);
          setActiveTab("order-vehicle");
        }
        return;
      }

      setCustomHeader(null);
      setNavigationGuard(null);
    } catch {
      setIsSaveConfirmOpen(false);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const triggerSubmitFlow = (mode: "active" | "all") => {
    if (isSubmitting || isSubmittingRef.current) return;
    const targets =
      mode === "active"
        ? [{ row: activeRow, idx: safeActiveIndex }].filter(({ row }) => row && row._saveStatus !== "saved")
        : unsavedRowsWithIndex;

    if (targets.length === 0) {
      toast.info("Seluruh data pada sesi ini sudah tersimpan.");
      return;
    }

    const combinedErrors: string[] = [];
    let firstInvalidDraftIndex: number | null = null;
    let firstInvalidTab: FormTabKey | null = null;

    targets.forEach(({ row, idx }) => {
      const prefix = rows.length > 1 ? `Data Penjualan ${idx + 1}: ` : "";
      const { errors, tabFlags } = validateSingleDraft(row, prefix);
      if (errors.length > 0) {
        combinedErrors.push(...errors);
        if (firstInvalidDraftIndex === null) {
          firstInvalidDraftIndex = idx;
          firstInvalidTab = tabFlags["order-vehicle"]
            ? "order-vehicle"
            : tabFlags.finance
              ? "finance"
              : "documents";
        }
      }
    });

    if (combinedErrors.length > 0) {
      if (firstInvalidDraftIndex !== null) {
        setActiveDraftIndex(firstInvalidDraftIndex);
        if (firstInvalidTab) setActiveTab(firstInvalidTab);
      }
      setValidationErrors(combinedErrors);
      setIsValidationAlertOpen(true);
      return;
    }

    setPendingSubmitMode(mode);
    setIsSaveConfirmOpen(true);
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    triggerSubmitFlow(unsavedRowsWithIndex.length > 1 ? "all" : "active");
  };

  const currentService = useMemo(() => {
    return (
      activeRow?.["Jenis Pengurusan"] ||
      getDefaultServiceFromCategory(category, subTabName, title) ||
      "Layanan"
    );
  }, [activeRow, category, subTabName, title]);

  const headerTitle = useMemo(() => {
    if (isEdit) {
      return `Edit Data Penjualan - ${currentService}`;
    }
    return `Tambah Data Penjualan - ${currentService}`;
  }, [isEdit, currentService]);

  const headerSubtitle = useMemo(() => {
    const currentCustomer =
      (
        activeRow?.["Nama Customer"] ||
        initialData?.customer ||
        initialData?.["Nama Customer"] ||
        ""
      ).trim() || "Customer belum diisi";
    const currentPlate =
      (
        activeRow?.["Plat No"] ||
        initialData?.nopol ||
        initialData?.platNo ||
        initialData?.["Plat No"] ||
        ""
      ).trim();
    const plateDisplay =
      currentPlate && currentPlate !== (operationalDefaults.defaultPlatePrefix || "B")
        ? currentPlate
        : "Nomor polisi belum diisi";

    return rows.length > 1
      ? `Draft ${safeActiveIndex + 1}/${rows.length} • ${currentCustomer} • ${plateDisplay}`
      : `${currentCustomer} • ${plateDisplay}`;
  }, [activeRow, initialData, rows.length, safeActiveIndex]);

  const prevHeaderKeyRef = useRef<string>("");
  useEffect(() => {
    const key = `${headerTitle}:::${headerSubtitle}`;
    if (prevHeaderKeyRef.current !== key) {
      prevHeaderKeyRef.current = key;
      setCustomHeader({
        title: headerTitle,
        subtitle: headerSubtitle,
        showBackButton: true,
        onBack: handleCancelClick,
        hideBreadcrumbs: true,
      });
    }
  }, [headerTitle, headerSubtitle, handleCancelClick, setCustomHeader]);

  const prevGuardKeyRef = useRef<boolean | null>(null);
  useEffect(() => {
    const dirtyActive = isFormDirty && unsavedRowsWithIndex.length > 0;
    if (prevGuardKeyRef.current !== dirtyActive) {
      prevGuardKeyRef.current = dirtyActive;
      setNavigationGuard({
        isDirty: dirtyActive,
        onDiscard: () => {
          onBackRef.current();
        },
      });
    }
    return () => {
      prevGuardKeyRef.current = null;
      setNavigationGuard(null);
    };
  }, [isFormDirty, unsavedRowsWithIndex.length, setNavigationGuard]);

  useEffect(() => {
    return () => {
      setCustomHeader(null);
    };
  }, [setCustomHeader]);

  useEffect(() => {
    if (!isFormDirty || unsavedRowsWithIndex.length === 0) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isFormDirty, unsavedRowsWithIndex.length]);

  const activeValidation = useMemo(() => {
    if (!activeRow) {
      return {
        errors: [],
        tabFlags: { "order-vehicle": false, finance: false, documents: false },
      };
    }
    return validateSingleDraft(activeRow);
  }, [activeRow, validateSingleDraft]);

  const docsAwalList: UploadedDocItem[] = Array.isArray(activeRow?.dokumenAwal) ? activeRow.dokumenAwal : [];
  const docsAkhirList: UploadedDocItem[] = Array.isArray(activeRow?.dokumenAkhir) ? activeRow.dokumenAkhir : [];

  const isMutasiServiceActive =
    activeRow?.["Jenis Pengurusan"] === "Mutasi Asal Samsat" ||
    activeRow?.["Jenis Pengurusan"] === "Mutasi Antar Daerah" ||
    String(activeRow?.["Jenis Pengurusan"] || "").toLowerCase().includes("mutasi");

  const resolvedMasukMethod = activeMethods.find((m) => m.id === activeRow?.paymentMethodIdMasuk);
  const resolvedKeluarMethod = activeMethods.find((m) => m.id === activeRow?.paymentMethodIdKeluar);

  const hasSnapshotMasukFallback = Boolean(
    !resolvedMasukMethod &&
      activeRow?.paymentMethodIdMasuk === "__snapshot_masuk__" &&
      (activeRow?.["Metode Pembayaran Masuk"] || activeRow?.["Bank Uang Masuk"])
  );
  const hasSnapshotKeluarFallback = Boolean(
    !resolvedKeluarMethod &&
      activeRow?.paymentMethodIdKeluar === "__snapshot_keluar__" &&
      (activeRow?.["Metode Pembayaran Keluar"] || activeRow?.["Bank Uang Keluar"])
  );

  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      className="space-y-4"
    >
      {/* Datalist Wilayah Administratif dari Backend API */}
      <datalist id="daftar-wilayah-kota-kab">
        {wilayahAdministratifList.map((w) => (
          <option key={w.kode_kabupaten_kota} value={w.nama_kabupaten_kota}>
            {w.nama_kabupaten_kota} ({w.nama_provinsi})
          </option>
        ))}
      </datalist>

      {/* Hidden File Inputs */}
      <input
        ref={fileInputAwalRef}
        type="file"
        multiple
        accept="image/*,application/pdf,.heic,.heif"
        className="hidden"
        onChange={(e) => handleFileChange(e, "dokumenAwal")}
      />
      <input
        ref={fileInputAkhirRef}
        type="file"
        multiple
        accept="image/*,application/pdf,.heic,.heif"
        className="hidden"
        onChange={(e) => handleFileChange(e, "dokumenAkhir")}
      />

      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Compact Multi-Draft Bar (Add Mode Only) */}
        {!isEdit && (
          <div className="rounded-lg border border-border/75 bg-card px-3.5 py-2.5 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-foreground">Daftar Draft</span>
                <span className="text-muted-foreground font-mono text-[11px]">
                  {unsavedRowsWithIndex.length} belum disimpan · {rows.length} total
                </span>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmitting}
                onClick={handleAddDraft}
                className="h-7 px-2.5 text-xs gap-1 border-border bg-background hover:bg-muted font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Data</span>
              </Button>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {rows.map((draftRow, idx) => {
                const isSelected = idx === safeActiveIndex;
                const isSaved = draftRow._saveStatus === "saved";
                const draftCheck = !isSaved ? validateSingleDraft(draftRow) : null;
                const isReady = Boolean(draftCheck && draftCheck.errors.length === 0);
                const custLabel = (draftRow["Nama Customer"] || "").trim() || "Customer belum diisi";
                const rawNopol = (draftRow["Plat No"] || "").trim();
                const nopolLabel = rawNopol && rawNopol !== "B" ? rawNopol : "-";

                return (
                  <div
                    key={draftRow._draftKey || idx}
                    onClick={() => setActiveDraftIndex(idx)}
                    className={cn(
                      "flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-xs cursor-pointer select-none transition-colors max-w-full sm:max-w-[260px]",
                      isSelected
                        ? "border-primary bg-primary/8 text-foreground"
                        : "border-border/70 bg-muted/20 hover:bg-muted/40 text-muted-foreground"
                    )}
                  >
                    <span
                      className={cn(
                        "w-1.5 h-1.5 rounded-full shrink-0",
                        isSaved ? "bg-emerald-500" : isReady ? "bg-blue-500" : "bg-amber-500"
                      )}
                    />
                    <div className="min-w-0 flex-1 truncate">
                      <span className="font-medium text-foreground">#{idx + 1}</span>
                      <span className="mx-1 text-border">·</span>
                      <span className="truncate">{custLabel}</span>
                      <span className="ml-1 font-mono text-[11px] opacity-75">({nopolLabel})</span>
                    </div>

                    {rows.length > 1 && (
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={(e) => {
                          e.stopPropagation();
                          confirmRemoveDraftAt(idx);
                        }}
                        aria-label={`Hapus Draft ${idx + 1}`}
                        className="p-0.5 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Saved Draft Lock Notice */}
        {isActiveSaved && (
          <div className="px-3.5 py-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>Draft data penjualan ini telah tersimpan di sistem.</span>
          </div>
        )}

        {/* 3-TAB FORM CONTAINER */}
        <Tabs
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as FormTabKey)}
          className="space-y-3"
        >
          <TabsList className="w-full sm:w-auto grid grid-cols-3 sm:inline-flex h-auto p-1 bg-muted/70">
            <TabsTrigger value="order-vehicle" className="text-xs py-1.5 px-3 gap-1.5">
              <Car className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">1. Order, Kendaraan &amp; Wilayah</span>
              {activeValidation.tabFlags["order-vehicle"] && !isActiveSaved && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title="Ada kolom wajib belum lengkap" />
              )}
            </TabsTrigger>
            <TabsTrigger value="finance" className="text-xs py-1.5 px-3 gap-1.5">
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">2. Keuangan &amp; Pembayaran</span>
              {activeValidation.tabFlags.finance && !isActiveSaved && (
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title="Ada kolom wajib belum lengkap" />
              )}
            </TabsTrigger>
            <TabsTrigger value="documents" className="text-xs py-1.5 px-3 gap-1.5">
              <FolderOpen className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">3. Dokumen &amp; Catatan</span>
              {docsAwalList.length + docsAkhirList.length > 0 && (
                <span className="text-[10px] font-mono opacity-75">
                  ({docsAwalList.length + docsAkhirList.length})
                </span>
              )}
            </TabsTrigger>
          </TabsList>

          {/* ================================================================= */}
          {/* TAB 1 — ORDER, KENDARAAN & WILAYAH                                */}
          {/* ================================================================= */}
          <TabsContent value="order-vehicle" className="mt-0">
            <div className="rounded-xl border border-border/75 bg-card divide-y divide-border/60">
              {/* Group A: Informasi Order (Nomor Order dikelola internal oleh sistem) */}
              <div className="p-4 sm:p-5 space-y-3.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  A. Informasi Order
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      Tanggal Masuk Berkas <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      type="date"
                      disabled={isActiveSaved}
                      className="w-full bg-input-background border-border h-9 text-xs"
                      value={activeRow["Tanggal Masuk Berkas"] || ""}
                      onChange={(e) => handleFieldChange(safeActiveIndex, "Tanggal Masuk Berkas", e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      Jenis Pengurusan <span className="text-destructive">*</span>
                    </Label>
                    {category === "lainnya" || subTabName === "lainnya" ? (
                      <Input
                        type="text"
                        disabled={isActiveSaved}
                        placeholder="Blokir STNK, Ganti Warna, dll."
                        className="w-full bg-input-background border-border h-9 text-xs"
                        value={activeRow["Jenis Pengurusan"] || ""}
                        onChange={(e) => handleFieldChange(safeActiveIndex, "Jenis Pengurusan", e.target.value)}
                      />
                    ) : (
                      <Input
                        type="text"
                        disabled
                        readOnly
                        className="w-full bg-muted/40 text-foreground border-border h-9 text-xs cursor-not-allowed select-none"
                        value={activeRow["Jenis Pengurusan"] || getDefaultServiceFromCategory(category, subTabName, title)}
                      />
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      Status Pengerjaan <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      disabled={isActiveSaved}
                      value={activeRow["Status Pengerjaan"] || "Dalam Proses"}
                      onValueChange={(val) => handleFieldChange(safeActiveIndex, "Status Pengerjaan", val)}
                    >
                      <SelectTrigger className="w-full bg-input-background border-border h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Dalam Proses" className="text-xs">Dalam Proses</SelectItem>
                        <SelectItem value="Pending" className="text-xs">Pending</SelectItem>
                        <SelectItem value="Menunggu Arsip" className="text-xs">Menunggu Arsip</SelectItem>
                        <SelectItem value="Selesai" className="text-xs">Selesai</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* Group B: Customer & Kendaraan */}
              <div className="p-4 sm:p-5 space-y-4">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  B. Customer &amp; Kendaraan
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      Nama Customer <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      type="text"
                      disabled={isActiveSaved}
                      placeholder="Nama lengkap customer"
                      className="w-full bg-input-background border-border h-9 text-xs"
                      value={activeRow["Nama Customer"] || ""}
                      onChange={(e) => handleFieldChange(safeActiveIndex, "Nama Customer", e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs font-medium text-foreground/90">
                        Pemilik STNK/BPKB
                      </Label>
                      <label className="flex items-center gap-1.5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          disabled={isActiveSaved}
                          id={`same-as-customer-${activeDraftKey}`}
                          checked={!!sameAsCustomerMap[activeDraftKey]}
                          onChange={(e) => handleToggleSameAsCustomer(safeActiveIndex, e.target.checked)}
                          className="h-3.5 w-3.5 rounded border-border text-primary cursor-pointer accent-primary"
                        />
                        <span className="text-[11px] text-muted-foreground">Sama dg Customer</span>
                      </label>
                    </div>
                    <Input
                      type="text"
                      disabled={isActiveSaved || !!sameAsCustomerMap[activeDraftKey]}
                      placeholder={sameAsCustomerMap[activeDraftKey] ? "Sama dengan customer" : "Nama di STNK/BPKB"}
                      className={cn(
                        "w-full bg-input-background border-border h-9 text-xs",
                        sameAsCustomerMap[activeDraftKey] && "bg-muted/40 cursor-not-allowed opacity-80"
                      )}
                      value={activeRow["Nama Pemilik (STNK/BPKB)"] || ""}
                      onChange={(e) => handleFieldChange(safeActiveIndex, "Nama Pemilik (STNK/BPKB)", e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      No. HP / WhatsApp <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      type="tel"
                      disabled={isActiveSaved}
                      placeholder="08..."
                      className="w-full bg-input-background border-border h-9 text-xs font-mono"
                      value={activeRow["Nomor HP"] || activeRow["No HP"] || ""}
                      onChange={(e) => handleFieldChange(safeActiveIndex, "Nomor HP", e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      R4 / R2 <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      disabled={isActiveSaved}
                      value={activeRow["R4 / R2"] || "R4"}
                      onValueChange={(val) => handleFieldChange(safeActiveIndex, "R4 / R2", val)}
                    >
                      <SelectTrigger className="w-full bg-input-background border-border h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="R4" className="text-xs">R4 (Mobil)</SelectItem>
                        <SelectItem value="R2" className="text-xs">R2 (Motor)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      Nomor Polisi <span className="text-destructive">*</span>
                    </Label>
                    <PlateNumberInput
                      disabled={isActiveSaved}
                      value={activeRow["Plat No"] || ""}
                      onChange={(formatted) => handleFieldChange(safeActiveIndex, "Plat No", formatted)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      Kepemilikan <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      disabled={isActiveSaved}
                      value={activeRow["Status Kepemilikan"] || "Pribadi"}
                      onValueChange={(val) => handleFieldChange(safeActiveIndex, "Status Kepemilikan", val)}
                    >
                      <SelectTrigger className="w-full bg-input-background border-border h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Pribadi" className="text-xs">Pribadi</SelectItem>
                        <SelectItem value="Perusahaan" className="text-xs">Perusahaan / PT</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Alamat Domisili Opsional */}
                <div className="pt-3 border-t border-border/50 space-y-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      disabled={isActiveSaved}
                      id={`has-address-${activeDraftKey}`}
                      checked={!!hasAddressMap[activeDraftKey]}
                      onChange={(e) =>
                        setHasAddressMap((prev) => ({ ...prev, [activeDraftKey]: e.target.checked }))
                      }
                      className="h-3.5 w-3.5 rounded border-border text-primary cursor-pointer accent-primary"
                    />
                    <span className="text-xs font-medium text-foreground">
                      Tambahkan Alamat Domisili (Opsional)
                    </span>
                  </label>

                  {hasAddressMap[activeDraftKey] && (
                    <div className="space-y-3 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Provinsi</Label>
                          <Input
                            type="text"
                            disabled={isActiveSaved}
                            className="w-full bg-input-background border-border h-8.5 text-xs"
                            value={activeRow["Provinsi"] || ""}
                            onChange={(e) => handleAddressChange(safeActiveIndex, "Provinsi", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Kota / Kabupaten</Label>
                          <Input
                            type="text"
                            disabled={isActiveSaved}
                            list="daftar-wilayah-kota-kab"
                            className="w-full bg-input-background border-border h-8.5 text-xs"
                            value={activeRow["Kota/Kabupaten"] || ""}
                            onChange={(e) => handleAddressChange(safeActiveIndex, "Kota/Kabupaten", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Kecamatan</Label>
                          <Input
                            type="text"
                            disabled={isActiveSaved}
                            className="w-full bg-input-background border-border h-8.5 text-xs"
                            value={activeRow["Kecamatan"] || ""}
                            onChange={(e) => handleAddressChange(safeActiveIndex, "Kecamatan", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Kelurahan / Desa</Label>
                          <Input
                            type="text"
                            disabled={isActiveSaved}
                            className="w-full bg-input-background border-border h-8.5 text-xs"
                            value={activeRow["Kelurahan/Desa"] || ""}
                            onChange={(e) => handleAddressChange(safeActiveIndex, "Kelurahan/Desa", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">RT / RW</Label>
                          <Input
                            type="text"
                            disabled={isActiveSaved}
                            placeholder="001/005"
                            className="w-full bg-input-background border-border h-8.5 text-xs font-mono"
                            value={activeRow["RT/RW"] || ""}
                            onChange={(e) => handleAddressChange(safeActiveIndex, "RT/RW", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Nomor Rumah</Label>
                          <Input
                            type="text"
                            disabled={isActiveSaved}
                            className="w-full bg-input-background border-border h-8.5 text-xs"
                            value={activeRow["Nomor Rumah"] || ""}
                            onChange={(e) => handleAddressChange(safeActiveIndex, "Nomor Rumah", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Patokan</Label>
                          <Input
                            type="text"
                            disabled={isActiveSaved}
                            className="w-full bg-input-background border-border h-8.5 text-xs"
                            value={activeRow["Patokan"] || ""}
                            onChange={(e) => handleAddressChange(safeActiveIndex, "Patokan", e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-[11px] text-muted-foreground">Link Google Maps</Label>
                          <Input
                            type="url"
                            disabled={isActiveSaved}
                            placeholder="https://maps.google.com/..."
                            className="w-full bg-input-background border-border h-8.5 text-xs"
                            value={activeRow["Link Lokasi"] || ""}
                            onChange={(e) => handleAddressChange(safeActiveIndex, "Link Lokasi", e.target.value)}
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">Detail Alamat / Nama Jalan</Label>
                        <Input
                          type="text"
                          disabled={isActiveSaved}
                          className="w-full bg-input-background border-border h-8.5 text-xs"
                          value={activeRow["Detail Alamat"] || ""}
                          onChange={(e) => handleAddressChange(safeActiveIndex, "Detail Alamat", e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Group C: Wilayah Samsat */}
              <div className="p-4 sm:p-5 space-y-3.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  C. Wilayah Samsat
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      Samsat Asal <span className="text-destructive">*</span>
                    </Label>
                    <SearchableSamsatSelect
                      disabled={isActiveSaved}
                      value={activeRow["Samsat Asal"] || activeRow["Samsat"] || ""}
                      onValueChange={(val) => handleFieldChange(safeActiveIndex, "Samsat Asal", val)}
                      placeholder="Pilih Samsat asal..."
                    />
                  </div>

                  {isMutasiServiceActive && (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-foreground/90">
                        Samsat Tujuan
                      </Label>
                      <SearchableSamsatSelect
                        disabled={isActiveSaved}
                        value={activeRow["Samsat Tujuan"] && activeRow["Samsat Tujuan"] !== "-" ? activeRow["Samsat Tujuan"] : ""}
                        onValueChange={(val) => handleFieldChange(safeActiveIndex, "Samsat Tujuan", val)}
                        placeholder="Pilih Samsat tujuan mutasi..."
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </TabsContent>

          {/* ================================================================= */}
          {/* TAB 2 — KEUANGAN & PEMBAYARAN                                     */}
          {/* ================================================================= */}
          <TabsContent value="finance" className="mt-0">
            <div className="rounded-xl border border-border/75 bg-card divide-y divide-border/60 overflow-hidden">
              {/* Group 1: Arus Kas Masuk & Keluar */}
              <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Penerimaan (Kas Masuk) */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Penerimaan (Kas Masuk)
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-foreground/90">
                        Tanggal Masuk <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        type="date"
                        disabled={isActiveSaved}
                        className="w-full bg-input-background border-border h-9 text-xs"
                        value={activeRow["Tanggal Uang Masuk"] || ""}
                        onChange={(e) => handleFieldChange(safeActiveIndex, "Tanggal Uang Masuk", e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-foreground/90">
                        Uang Masuk <span className="text-destructive">*</span>
                      </Label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-muted-foreground">
                          Rp
                        </span>
                        <Input
                          type="number"
                          min="0"
                          step="1000"
                          disabled={isActiveSaved}
                          className="w-full bg-input-background border-border h-9 pl-8 text-xs font-mono text-right tabular-nums"
                          value={activeRow["Uang Masuk dari Konsumen"] ?? ""}
                          onChange={(e) => handleFieldChange(safeActiveIndex, "Uang Masuk dari Konsumen", e.target.value)}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-foreground/90">
                        Skema Pembayaran
                      </Label>
                      <Select
                        disabled={isActiveSaved}
                        value={activeRow["Skema Pembayaran"] || "Bayar di Awal"}
                        onValueChange={(val) => handleFieldChange(safeActiveIndex, "Skema Pembayaran", val)}
                      >
                        <SelectTrigger className="w-full bg-input-background border-border h-9 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Bayar di Awal" className="text-xs">Bayar di Awal</SelectItem>
                          <SelectItem value="Bayar di Akhir" className="text-xs">Bayar di Akhir</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-foreground/90">
                        Metode Penerimaan
                      </Label>
                      {pmError && activeMethods.length === 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => void refreshPaymentMethods()}
                          className="w-full h-9 text-xs gap-1.5 border-destructive/40 text-destructive"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang Metode
                        </Button>
                      ) : (
                        <Select
                          disabled={isActiveSaved || (isPmLoading && activeMethods.length === 0)}
                          value={activeRow.paymentMethodIdMasuk || ""}
                          onValueChange={(val) => handleSelectPaymentMethodMasuk(safeActiveIndex, val)}
                        >
                          <SelectTrigger className="w-full bg-input-background border-border h-9 text-xs">
                            <SelectValue
                              placeholder={
                                isPmLoading && activeMethods.length === 0
                                  ? "Memuat..."
                                  : "Pilih metode penerimaan..."
                              }
                            />
                          </SelectTrigger>
                          <SelectContent>
                            {hasSnapshotMasukFallback && (
                              <SelectItem value="__snapshot_masuk__" className="text-xs">
                                {formatSnapshotOptionLabel(
                                  activeRow["Metode Pembayaran Masuk"],
                                  activeRow["Bank Uang Masuk"],
                                  activeRow["Nama Rekening Masuk"],
                                  activeRow["Nomor Rekening Masuk"]
                                )}
                              </SelectItem>
                            )}
                            {activeMethods.length === 0 ? (
                              <SelectItem value="__empty_pm_masuk__" disabled className="text-xs">
                                Tidak ada metode aktif
                              </SelectItem>
                            ) : (
                              activeMethods.map((m) => (
                                <SelectItem key={m.id} value={m.id} className="text-xs">
                                  {formatPaymentMethodOptionLabel(m)}
                                </SelectItem>
                              ))
                            )}
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  </div>
                </div>

                {/* Pengeluaran Samsat (Kas Keluar) */}
                <div className="space-y-3 lg:border-l lg:border-border/50 lg:pl-6">
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Pengeluaran Samsat (Kas Keluar)
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-foreground/90">
                        Tanggal Keluar <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        type="date"
                        disabled={isActiveSaved}
                        className="w-full bg-input-background border-border h-9 text-xs"
                        value={activeRow["Tanggal Uang Keluar"] || ""}
                        onChange={(e) => handleFieldChange(safeActiveIndex, "Tanggal Uang Keluar", e.target.value)}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium text-foreground/90">
                        Biaya Pokok Samsat <span className="text-destructive">*</span>
                      </Label>
                      <div className="relative">
                        <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-muted-foreground">
                          Rp
                        </span>
                        <Input
                          type="number"
                          min="0"
                          step="1000"
                          disabled={isActiveSaved}
                          className="w-full bg-input-background border-border h-9 pl-8 text-xs font-mono text-right tabular-nums"
                          value={activeRow["Biaya Pokok Samsat"] ?? ""}
                          onChange={(e) => handleFieldChange(safeActiveIndex, "Biaya Pokok Samsat", e.target.value)}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      Metode Pengeluaran
                    </Label>
                    {pmError && activeMethods.length === 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void refreshPaymentMethods()}
                        className="w-full h-9 text-xs gap-1.5 border-destructive/40 text-destructive"
                      >
                        <RefreshCw className="w-3.5 h-3.5" /> Muat Ulang Metode
                      </Button>
                    ) : (
                      <Select
                        disabled={isActiveSaved || (isPmLoading && activeMethods.length === 0)}
                        value={activeRow.paymentMethodIdKeluar || ""}
                        onValueChange={(val) => handleSelectPaymentMethodKeluar(safeActiveIndex, val)}
                      >
                        <SelectTrigger className="w-full bg-input-background border-border h-9 text-xs">
                          <SelectValue
                            placeholder={
                              isPmLoading && activeMethods.length === 0
                                ? "Memuat..."
                                : "Pilih metode pengeluaran..."
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {hasSnapshotKeluarFallback && (
                            <SelectItem value="__snapshot_keluar__" className="text-xs">
                              {formatSnapshotOptionLabel(
                                activeRow["Metode Pembayaran Keluar"],
                                activeRow["Bank Uang Keluar"],
                                activeRow["Nama Rekening Keluar"],
                                activeRow["Nomor Rekening Keluar"]
                              )}
                            </SelectItem>
                          )}
                          {activeMethods.length === 0 ? (
                            <SelectItem value="__empty_pm_keluar__" disabled className="text-xs">
                              Tidak ada metode aktif
                            </SelectItem>
                          ) : (
                            activeMethods.map((m) => (
                              <SelectItem key={m.id} value={m.id} className="text-xs">
                                {formatPaymentMethodOptionLabel(m)}
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              </div>

              {/* Group 3: Tarif Layanan Kantor */}
              <div className="p-4 sm:p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Tarif Layanan Kantor
                  </h4>
                  <span className="text-[11px] text-muted-foreground">
                    {lookupBiayaLayanan(activeRow["Jenis Pengurusan"], activeRow["Samsat Asal"] || activeRow["Samsat"])
                      ? "Mengikuti Master Biaya Layanan"
                      : "Input Manual"}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      Biaya Jasa Kantor <span className="text-destructive">*</span>
                    </Label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-muted-foreground">
                        Rp
                      </span>
                      <Input
                        type="number"
                        min="0"
                        step="1000"
                        disabled={isActiveSaved}
                        className="w-full bg-input-background border-border h-9 pl-8 text-xs font-mono text-right tabular-nums"
                        value={activeRow["Biaya Jasa"] !== undefined ? activeRow["Biaya Jasa"] : ""}
                        onChange={(e) => handleFieldChange(safeActiveIndex, "Biaya Jasa", e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      Biaya Antar Jemput
                    </Label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-muted-foreground">
                        Rp
                      </span>
                      <Input
                        type="number"
                        min="0"
                        step="1000"
                        disabled={isActiveSaved}
                        className="w-full bg-input-background border-border h-9 pl-8 text-xs font-mono text-right tabular-nums"
                        value={activeRow["Biaya Antar Jemput"] !== undefined ? activeRow["Biaya Antar Jemput"] : 0}
                        onChange={(e) => handleFieldChange(safeActiveIndex, "Biaya Antar Jemput", e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">
                      Biaya Lainnya
                    </Label>
                    <div className="relative">
                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono text-muted-foreground">
                        Rp
                      </span>
                      <Input
                        type="number"
                        min="0"
                        step="1000"
                        disabled={isActiveSaved}
                        className="w-full bg-input-background border-border h-9 pl-8 text-xs font-mono text-right tabular-nums"
                        value={activeRow["Biaya Lainnya"] !== undefined ? activeRow["Biaya Lainnya"] : 0}
                        onChange={(e) => handleFieldChange(safeActiveIndex, "Biaya Lainnya", e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* Group 4: Compact Horizontal Summary Bar */}
              <div className="px-4 py-3.5 sm:px-5 bg-muted/25 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-4 gap-y-2.5 items-center">
                <div>
                  <span className="block text-[11px] text-muted-foreground">Total Tagihan</span>
                  <span className="text-xs font-semibold font-mono text-foreground tabular-nums">
                    {formatRupiah(Number(activeRow["Total Tagihan Konsumen"]) || 0)}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] text-muted-foreground">Uang Masuk</span>
                  <span className="text-xs font-semibold font-mono text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatRupiah(Number(activeRow["Uang Masuk dari Konsumen"]) || 0)}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] text-muted-foreground">Sisa Tagihan</span>
                  <span
                    className={cn(
                      "text-xs font-semibold font-mono tabular-nums",
                      (Number(activeRow["Sisa Tagihan"]) || 0) > 0
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-foreground"
                    )}
                  >
                    {formatRupiah(Number(activeRow["Sisa Tagihan"]) || 0)}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] text-muted-foreground">Kelebihan Bayar</span>
                  <span
                    className={cn(
                      "text-xs font-semibold font-mono tabular-nums",
                      (Number(activeRow["Jumlah Cashback"]) || 0) > 0
                        ? "text-indigo-600 dark:text-indigo-400"
                        : "text-muted-foreground"
                    )}
                  >
                    {formatRupiah(Number(activeRow["Jumlah Cashback"]) || 0)}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] text-muted-foreground">Estimasi Profit</span>
                  <span className="text-xs font-semibold font-mono text-foreground tabular-nums">
                    {formatRupiah(Number(activeRow["Profit"]) || 0)}
                  </span>
                </div>

                <div>
                  <span className="block text-[11px] text-muted-foreground">Status</span>
                  {(() => {
                    const status = activeRow["Status Pembayaran"] || "Belum Bayar";
                    const tone =
                      status === "Lunas"
                        ? "text-emerald-600 dark:text-emerald-400"
                        : status === "Kurang Bayar"
                          ? "text-amber-600 dark:text-amber-400"
                          : status === "Kelebihan Bayar"
                            ? "text-indigo-600 dark:text-indigo-400"
                            : "text-rose-600 dark:text-rose-400";
                    return <span className={cn("text-xs font-semibold", tone)}>{status}</span>;
                  })()}
                </div>
              </div>
            </div>
          </TabsContent>

          {/* ================================================================= */}
          {/* TAB 3 — DOKUMEN & CATATAN                                         */}
          {/* ================================================================= */}
          <TabsContent value="documents" className="mt-0">
            <div className="rounded-xl border border-border/75 bg-card divide-y divide-border/60">
              {/* Group 1: Referensi Berkas & Catatan */}
              <div className="p-4 sm:p-5 space-y-3.5">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Referensi Berkas &amp; Catatan
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">No. Invoice</Label>
                    <Input
                      type="text"
                      disabled
                      readOnly
                      placeholder="(Otomatis oleh sistem)"
                      className="w-full bg-muted/40 text-foreground border-border h-9 text-xs font-mono cursor-not-allowed select-none"
                      value={activeRow["No Invoice"] || ""}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">Dokumen BPKB</Label>
                    <Select
                      disabled={isActiveSaved}
                      value={activeRow["Dokumen BPKB"] || activeRow["BPKB"] || "Ada"}
                      onValueChange={(val) => handleFieldChange(safeActiveIndex, "Dokumen BPKB", val)}
                    >
                      <SelectTrigger className="w-full bg-input-background border-border h-9 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Ada" className="text-xs">Ada (Diterima)</SelectItem>
                        <SelectItem value="Tidak Ada" className="text-xs">Tidak Ada</SelectItem>
                        <SelectItem value="Di Konsumen" className="text-xs">Di Konsumen</SelectItem>
                        <SelectItem value="Di Samsat" className="text-xs">Di Samsat</SelectItem>
                        <SelectItem value="Di Leasing" className="text-xs">Di Leasing</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">No. TTB BPKB</Label>
                    <Input
                      type="text"
                      disabled={isActiveSaved}
                      placeholder="TTB-..."
                      className="w-full bg-input-background border-border h-9 text-xs font-mono"
                      value={activeRow["Nomor TTB BPKB"] || activeRow["TTB BPKB"] || ""}
                      onChange={(e) => handleFieldChange(safeActiveIndex, "Nomor TTB BPKB", e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">Tanda Terima Berkas</Label>
                    <Input
                      type="text"
                      disabled={isActiveSaved}
                      placeholder="TT-..."
                      className="w-full bg-input-background border-border h-9 text-xs font-mono"
                      value={activeRow["Tanda Terima"] || activeRow["Nomor Tanda Terima"] || ""}
                      onChange={(e) => handleFieldChange(safeActiveIndex, "Tanda Terima", e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">Keterangan Dokumen BPKB</Label>
                    <Input
                      type="text"
                      disabled={isActiveSaved}
                      placeholder="Lokasi / status BPKB (opsional, mis. di leasing)"
                      className="w-full bg-input-background border-border h-9 text-xs"
                      value={activeRow["Keterangan Dokumen BPKB"] === "-" ? "" : activeRow["Keterangan Dokumen BPKB"] || ""}
                      onChange={(e) => handleFieldChange(safeActiveIndex, "Keterangan Dokumen BPKB", e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-foreground/90">Keterangan</Label>
                    <Textarea
                      rows={2}
                      disabled={isActiveSaved}
                      placeholder="Catatan tambahan (opsional)"
                      className="w-full bg-input-background border-border text-xs resize-none"
                      value={activeRow["Keterangan"] || ""}
                      onChange={(e) => handleFieldChange(safeActiveIndex, "Keterangan", e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Group 2: Lampiran Dokumen */}
              <div className="p-4 sm:p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Lampiran Dokumen
                  </h4>
                  <span className="text-[11px] font-mono text-muted-foreground">
                    {docsAwalList.length + docsAkhirList.length} berkas
                  </span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                  {(
                    [
                      {
                        kind: "dokumenAwal" as const,
                        heading: "Dokumen Masuk",
                        list: docsAwalList,
                        isDragging: !!isDraggingAwal[activeDraftKey],
                        isUploading: !!uploadingAwal[activeDraftKey],
                        onClickUpload: () => triggerUploadAwal(safeActiveIndex),
                        previewTitlePrefix: "Preview Dokumen Masuk",
                        isOutbound: false,
                      },
                      {
                        kind: "dokumenAkhir" as const,
                        heading: "Dokumen Keluar (Hasil Samsat)",
                        list: docsAkhirList,
                        isDragging: !!isDraggingAkhir[activeDraftKey],
                        isUploading: !!uploadingAkhir[activeDraftKey],
                        onClickUpload: () => triggerUploadAkhir(safeActiveIndex),
                        previewTitlePrefix: "Preview Dokumen Keluar",
                        isOutbound: true,
                      },
                    ] as const
                  ).map((panel) => (
                    <div
                      key={panel.kind}
                      onDragOver={handleDragOver}
                      onDragEnter={(e) => handleDragEnter(e, panel.kind, activeDraftKey)}
                      onDragLeave={(e) => handleDragLeave(e, panel.kind, activeDraftKey)}
                      onDrop={(e) => handleDrop(e, panel.kind, safeActiveIndex, activeDraftKey)}
                      className={cn(
                        "rounded-lg border p-3 space-y-2.5 transition-colors",
                        panel.isDragging
                          ? "border-primary bg-primary/5"
                          : "border-border/75 bg-muted/15"
                      )}
                    >
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground flex items-center gap-1.5">
                          {panel.isOutbound ? (
                            <FileCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          ) : (
                            <FileText className="w-3.5 h-3.5 text-primary" />
                          )}
                          {panel.heading}
                        </span>
                        <span className="text-[11px] font-mono text-muted-foreground">
                          {panel.list.length} berkas
                        </span>
                      </div>

                      <div
                        onClick={panel.onClickUpload}
                        className={cn(
                          "px-3 py-2 rounded-md border border-dashed flex items-center justify-between gap-2 text-xs transition-colors select-none",
                          isActiveSaved
                            ? "opacity-50 cursor-not-allowed border-border"
                            : "cursor-pointer border-border hover:border-primary/60 hover:bg-background"
                        )}
                      >
                        {panel.isUploading ? (
                          <span className="inline-flex items-center gap-2 text-primary font-medium">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Mengunggah...
                          </span>
                        ) : (
                          <>
                            <span className="inline-flex items-center gap-2 font-medium text-foreground/85">
                              <Upload className="w-3.5 h-3.5 text-muted-foreground" />
                              Unggah atau seret berkas
                            </span>
                            <span className="text-[10px] text-muted-foreground shrink-0">
                              PDF/Gambar · Maks 5MB
                            </span>
                          </>
                        )}
                      </div>

                      {panel.list.length > 0 && (
                        <div className="space-y-2">
                          {panel.list.map((doc) => (
                            <div
                              key={doc.id}
                              className="p-2 rounded-md border border-border/70 bg-card space-y-1.5 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <p className="font-mono text-[11px] text-foreground truncate">
                                    {doc.name}
                                  </p>
                                  <span className="text-[10px] text-muted-foreground">
                                    {doc.formattedSize}
                                  </span>
                                </div>

                                <div className="flex items-center gap-0.5 shrink-0">
                                  <Button
                                    type="button"
                                    size="icon-sm"
                                    variant="ghost"
                                    onClick={() =>
                                      setPreviewDoc({
                                        isOpen: true,
                                        title: `${panel.previewTitlePrefix} — ${doc.customName || doc.name}`,
                                        documentName: doc.customName || doc.name,
                                        rawUrl: doc.fileUrl,
                                        fileType: doc.mimeType?.includes("pdf") ? "pdf" : "image",
                                        documentId: doc.documentId || doc.id,
                                      })
                                    }
                                    className="h-6 w-6 text-primary"
                                    aria-label={`Lihat ${doc.name}`}
                                    title="Lihat Berkas"
                                  >
                                    <Eye className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="icon-sm"
                                    variant="ghost"
                                    onClick={() => handleDownloadDoc(doc)}
                                    className="h-6 w-6 text-muted-foreground hover:text-foreground"
                                    aria-label={`Unduh ${doc.name}`}
                                    title="Unduh Berkas"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </Button>
                                  {!isActiveSaved && (
                                    <Button
                                      type="button"
                                      size="icon-sm"
                                      variant="ghost"
                                      onClick={() => handleRemoveDoc(safeActiveIndex, panel.kind, doc.id)}
                                      className="h-6 w-6 text-destructive hover:bg-destructive/10"
                                      aria-label={`Hapus ${doc.name}`}
                                      title="Hapus Berkas"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </Button>
                                  )}
                                </div>
                              </div>

                              <Input
                                type="text"
                                disabled={isActiveSaved}
                                value={doc.customName !== undefined ? doc.customName : doc.name || ""}
                                onChange={(e) => handleUpdateDocName(safeActiveIndex, panel.kind, doc.id, e.target.value)}
                                placeholder="Label dokumen..."
                                className="h-7 text-xs bg-input-background border-border"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </TabsContent>
        </Tabs>

        {/* Bottom Navigation & Action Footer */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-border/70">
          <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmitting}
              onClick={handleCancelClick}
              className="text-xs h-9 px-3.5"
            >
              Batal
            </Button>

            {activeTab !== "order-vehicle" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setActiveTab(activeTab === "documents" ? "finance" : "order-vehicle")}
                className="text-xs h-9 px-3 gap-1 text-muted-foreground hover:text-foreground"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Sebelumnya</span>
              </Button>
            )}

            {activeTab !== "documents" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setActiveTab(activeTab === "order-vehicle" ? "finance" : "documents")}
                className="text-xs h-9 px-3 gap-1 text-muted-foreground hover:text-foreground"
              >
                <span>Berikutnya</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end flex-wrap">
            {!isEdit && unsavedRowsWithIndex.length > 1 && !isActiveSaved && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmitting}
                onClick={() => triggerSubmitFlow("active")}
                className="text-xs h-9 px-3.5 border-border font-medium"
              >
                Simpan Draft Aktif
              </Button>
            )}

            <Button
              type="button"
              disabled={isSubmitting || (!isEdit && unsavedRowsWithIndex.length === 0)}
              onClick={() =>
                triggerSubmitFlow(!isEdit && unsavedRowsWithIndex.length > 1 ? "all" : "active")
              }
              className="w-full sm:w-auto bg-primary text-primary-foreground hover:bg-primary/90 text-xs h-9 px-5 font-semibold shadow-2xs flex items-center justify-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isEdit
                      ? "Simpan Perubahan"
                      : unsavedRowsWithIndex.length > 1
                        ? `Simpan Semua (${unsavedRowsWithIndex.length})`
                        : "Simpan"}
                  </span>
                </>
              )}
            </Button>
          </div>
        </div>
      </form>

      {/* Confirm Delete Populated Draft */}
      <AlertDialog
        open={deleteDraftTargetIndex !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteDraftTargetIndex(null);
        }}
      >
        <AlertDialogContent className="border-border sm:max-w-md bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
              Hapus Draft Data Penjualan?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Draft{" "}
              <span className="font-semibold text-foreground">
                Data Penjualan {deleteDraftTargetIndex !== null ? deleteDraftTargetIndex + 1 : ""}
              </span>{" "}
              sudah berisi input data. Data draft yang belum disimpan akan hilang dari sesi ini.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 gap-2 flex items-center justify-end w-full">
            <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => setDeleteDraftTargetIndex(null)}>
              Batal
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="h-8 text-xs font-medium"
              onClick={() => {
                if (deleteDraftTargetIndex !== null) executeRemoveDraftAt(deleteDraftTargetIndex);
              }}
            >
              Hapus Draft
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Back Confirmation Guard */}
      <AlertDialog open={isDiscardDialogOpen} onOpenChange={setIsDiscardDialogOpen}>
        <AlertDialogContent className="border-border sm:max-w-md bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
              Tinggalkan Halaman?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Terdapat draft data penjualan yang belum disimpan. Apakah Anda yakin ingin meninggalkan halaman ini?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 gap-2 flex items-center justify-between sm:justify-between w-full">
            <Button size="sm" variant="outline" className="h-8.5 text-xs font-medium" onClick={() => setIsDiscardDialogOpen(false)}>
              Batal
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="h-8.5 text-xs bg-red-600 hover:bg-red-700 text-white font-semibold"
              onClick={handleConfirmDiscard}
            >
              Tinggalkan Halaman
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Incomplete Fields Alert Dialog */}
      <AlertDialog open={isValidationAlertOpen} onOpenChange={setIsValidationAlertOpen}>
        <AlertDialogContent className="border-border sm:max-w-md bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold text-destructive flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-destructive shrink-0" />
              Data Belum Lengkap
            </AlertDialogTitle>
            <div className="text-xs text-foreground/85 leading-relaxed space-y-2 pt-2">
              <p className="font-medium text-foreground">
                Mohon lengkapi kolom wajib berikut sebelum menyimpan:
              </p>
              <ul className="list-disc pl-5 space-y-1 text-xs text-muted-foreground max-h-48 overflow-y-auto">
                {validationErrors.map((err, idx) => (
                  <li key={idx} className="text-destructive/90">{err}</li>
                ))}
              </ul>
            </div>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 flex justify-end">
            <Button
              size="sm"
              className="h-8.5 text-xs font-semibold bg-primary text-primary-foreground"
              onClick={() => setIsValidationAlertOpen(false)}
            >
              Mengerti &amp; Lengkapi Data
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Save Confirmation Dialog */}
      <AlertDialog
        open={isSaveConfirmOpen}
        onOpenChange={(open) => {
          if (!isSubmitting) setIsSaveConfirmOpen(open);
        }}
      >
        <AlertDialogContent className="border-border sm:max-w-md bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />
              Konfirmasi Simpan Data Penjualan
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed pt-1">
              {pendingSubmitMode === "all" && unsavedRowsWithIndex.length > 1
                ? `Anda akan menyimpan ${unsavedRowsWithIndex.length} draft Data Penjualan secara berurutan per order ke sistem. Lanjutkan penyimpanan?`
                : "Data penjualan sudah lengkap dan siap dicatat sebagai transaksi resmi di sistem. Lanjutkan penyimpanan?"}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 gap-2 flex items-center justify-end sm:justify-end w-full">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSubmitting}
              className="h-8.5 text-xs font-medium"
              onClick={() => setIsSaveConfirmOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isSubmitting}
              className="h-8.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground flex items-center gap-1.5 disabled:opacity-60 disabled:cursor-not-allowed"
              onClick={executeActualSubmit}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyimpan...</span>
                </>
              ) : (
                "Ya, Simpan"
              )}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Document Preview Modal */}
      {previewDoc && (
        <DocumentPreviewModal
          isOpen={previewDoc.isOpen}
          onClose={() => setPreviewDoc(null)}
          title={previewDoc.title}
          documentName={previewDoc.documentName}
          rawUrl={previewDoc.rawUrl}
          fileType={previewDoc.fileType}
          documentId={previewDoc.documentId}
        />
      )}
    </motion.div>
  );
}
