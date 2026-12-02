import { useState, useMemo, useRef, useEffect } from "react";
import { getWibTodayString } from "../utils/orderDateUtils";
import { useNavigate } from "react-router";
import { motion, AnimatePresence } from "motion/react";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Checkbox } from "./ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { Calendar as CalendarPicker } from "./ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "./ui/alert-dialog";
import { Badge } from "./ui/badge";
import {
  User,
  MapPin,
  Calculator,
  FileText,
  CreditCard,
  Car,
  CheckCircle2,
  Upload,
  AlertCircle,
  AlertTriangle,
  Copy,
  Check,
  Eye,
  Trash2,
  RefreshCw,
  File as FileIcon,
  Image as ImageIcon,
  Building,
  FileUp,
  Banknote,
  ArrowRight,
  ArrowLeft,
  ChevronRight,
  ShieldCheck,
  Clock,
  Plus,
  Info,
  Calendar,
  FileCheck,
  HelpCircle,
  Loader2,
  Truck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { paymentMethodStore, usePaymentMethods } from "../data/paymentMethodStore";
import {
  formatPaymentMethodDropdownLabel,
  formatPaymentMethodDisplayLabel,
  isCashPaymentString,
} from "../../domain/finance/paymentMethodCanonical";
import { orderStore, OperationalOrder, StructuredAddress, OrderDocument } from "../data/orderStore";
import { pricingStore, usePricingStore, resolveServiceId, resolveSamsatId } from "../data/pricingStore";
import { cn } from "./ui/utils";
import { ActionInlineError } from "./ui/ActionInlineError";
import { ClassifiedActionError, classifyActionError } from "../utils/actionErrorClassifier";
import { resolveCanonicalNjkb } from "../../domain/estimation/estimationEngine";
import type { ProgramSamsat } from "../../domain/estimation/types";
import {
  applyUnifiedRoundingPolicy,
  runUnifiedTemplateEstimation,
  syncEstimationTemplateWithServiceFee,
} from "../../domain/estimation/unifiedEstimator";
import {
  resolveOperationalFee,
  resolveServiceFee,
  getComponentJurisdiction,
  isOpsenEnabledForVehicle,
  isServiceComponentEnabledForVehicle,
  resolveOpsenNominalForVehicle,
} from "../../domain/pricing/pricingResolver";
import { ResolvedServiceFee, OrderCostBreakdownItem } from "../../domain/pricing/types";
import { SERVICE_STANDARD_BASELINES, getStandardJasa } from "./BiayaLayanan";
import { DEFAULT_R4_ANNUAL_TEMPLATE, DEFAULT_R2_ANNUAL_TEMPLATE } from "../../domain/estimation/defaultTemplates";
import { estimationStore, useEstimationStore } from "../data/estimationStore";
import { CalculationExplanationModal } from "./estimation/CalculationExplanationModal";
import { SearchableSamsatSelect } from "./SearchableSamsatSelect";
import { serviceStore, useServiceStore, parseRequirementItem, ServiceItem } from "../data/serviceStore";
import { DEFAULT_FALLBACK_OPERATIONAL, systemSettingsStore, useSystemSettings } from "../data/systemSettingsStore";
import { permissionStore } from "../data/permissionStore";
import { PlateNumberInput } from "./PlateNumberInput";
import {
  EstimationGeneralVariableKey,
  EstimationInput,
  EstimationResult,
  EstimationTemplateConfig,
} from "../../domain/estimation/types";
import { parseDateParts } from "../../domain/estimation/excelDateUtils";
import {
  autoFormatDDMMYYYYInput,
  dateObjectToIso,
  formatIsoToDDMMYYYY,
  formatNominalThousands,
  formatPkbValidityStatus,
  isoToDateObject,
  parseDisplayDateToIso,
  parseNominalDigits,
  parseStrictCalendarParts,
  resolveOptionalOtherCost,
} from "../../domain/order/buatOrderFormHelpers";
import {
  GENERAL_COST_VARIABLE_KEYS,
  GeneralCostFormStateMap,
  GeneralCostPersistenceState,
  GeneralCostVariableKey,
  buildOrderGeneralCostIntegration,
  computeGeneralRulesEstimationDerivedAmounts,
  createGeneralCostPersistenceState,
  editGeneralCostPersistenceField,
  getStep2UnassignedGeneralEntries,
  resetAllGeneralCostPersistenceState,
  resetSingleGeneralCostPersistenceField,
  resolveFallbackStep2OpsenPkb,
  resolveGeneralCostRulesForVehicle,
  resolveOrderPkbCalculationBasis,
  resolveStep2ExtendedAdminGroupLines,
  resolveStep2PkbGroupLines,
  resolveStep2SwdklljGroupLines,
  resolveTemplateConfiguredPkbBase,
  syncGeneralCostPersistenceState,
} from "../../domain/order/generalCostVariables";

// Dynamic services bound via useServiceStore

const bulanOptions = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

export const getMonthNameFromDate = (dateStr: string): string => {
  if (!dateStr) return "";
  const parts = parseDateParts(dateStr);
  if (!parts || !parts.m || parts.m < 1 || parts.m > 12) return "";
  return bulanOptions[parts.m - 1];
};

export function resolveEstimationTemplateId(serviceName: string, vehicleType: string): string | null {
  const isMobil = vehicleType === "Mobil" || (vehicleType as string) === "R4";
  const isMotor = vehicleType === "Motor" || (vehicleType as string) === "R2";
  if (!isMobil && !isMotor) return null;

  const sId = resolveServiceId(serviceName);
  if (serviceName === "Perpanjangan 1 Tahun" || sId === "perpanjangan-1-tahun") {
    return isMobil ? "template-pajak-tahunan-r4" : "template-pajak-tahunan-r2";
  }
  if (serviceName === "Perpanjangan 5 Tahun" || sId === "perpanjangan-5-tahun") {
    return isMobil ? "template-pajak-5-tahun-r4" : "template-pajak-5-tahun-r2";
  }
  if (serviceName === "Balik Nama" || sId === "balik-nama") {
    return isMobil ? "template-bbn-r4" : "template-bbn-r2";
  }
  if (serviceName === "Mutasi Antar Samsat" || sId === "mutasi-antar-samsat") {
    return isMobil ? "template-mutasi-as-r4" : "template-mutasi-as-r2";
  }
  if (serviceName === "Mutasi Luar Daerah" || sId === "mutasi-luar-daerah") {
    return isMobil ? "template-mutasi-ld-r4" : "template-mutasi-ld-r2";
  }
  return null;
}

interface OrderDateFieldProps {
  inputId: string;
  pickerButtonId: string;
  label: string;
  required?: boolean;
  isoValue: string;
  displayValue: string;
  onDisplayValueChange: (val: string) => void;
  onIsoValueChange: (iso: string) => void;
  onValidationError: (msg: string | null) => void;
  error?: string;
  invalidMessage: string;
  clearAriaLabel: string;
  pickerAriaLabel: string;
}

/**
 * Shared dd/mm/yyyy date input + calendar popover used identically across tax date fields.
 * Persists canonical ISO `YYYY-MM-DD` upward while enforcing strict calendar validation.
 */
function OrderDateField({
  inputId,
  pickerButtonId,
  label,
  required,
  isoValue,
  displayValue,
  onDisplayValueChange,
  onIsoValueChange,
  onValidationError,
  error,
  invalidMessage,
  clearAriaLabel,
  pickerAriaLabel,
}: OrderDateFieldProps) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<Date | undefined>(() => isoToDateObject(isoValue));

  useEffect(() => {
    setCalendarMonth(isoToDateObject(isoValue));
  }, [isoValue]);

  return (
    <div className="space-y-1.5 min-w-0">
      <Label htmlFor={inputId} className="text-xs font-medium text-foreground block">
        {label} {required && <span className="text-destructive">*</span>}
      </Label>
      <div className="relative flex items-center">
        <Input
          id={inputId}
          type="text"
          inputMode="numeric"
          placeholder="dd/mm/yyyy"
          maxLength={10}
          value={displayValue}
          onChange={(e) => {
            const raw = e.target.value;
            if (!raw.trim()) {
              onDisplayValueChange("");
              onIsoValueChange("");
              setCalendarMonth(undefined);
              onValidationError(null);
              return;
            }
            const strictIsoParts = parseStrictCalendarParts(raw);
            if (strictIsoParts && /^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) {
              const nextIso = raw.trim();
              onDisplayValueChange(formatIsoToDDMMYYYY(nextIso));
              setCalendarMonth(isoToDateObject(nextIso));
              onIsoValueChange(nextIso);
              onValidationError(null);
              return;
            }
            const formatted = autoFormatDDMMYYYYInput(raw);
            onDisplayValueChange(formatted);
            if (formatted.length === 10) {
              const parsedIso = parseDisplayDateToIso(formatted);
              if (parsedIso) {
                setCalendarMonth(isoToDateObject(parsedIso));
                onIsoValueChange(parsedIso);
                onValidationError(null);
              } else {
                onIsoValueChange("");
                onValidationError(invalidMessage);
              }
            } else {
              onIsoValueChange("");
              onValidationError(null);
            }
          }}
          onBlur={() => {
            if (!displayValue.trim()) return;
            const parsedIso = parseDisplayDateToIso(displayValue);
            if (!parsedIso) {
              onValidationError(invalidMessage);
            } else {
              onDisplayValueChange(formatIsoToDDMMYYYY(parsedIso));
              setCalendarMonth(isoToDateObject(parsedIso));
              onIsoValueChange(parsedIso);
              onValidationError(null);
            }
          }}
          className={cn(
            "bg-input-background border-border h-9 w-full rounded-lg text-xs font-mono tabular-nums pl-3 pr-16",
            error && "border-destructive ring-1 ring-destructive/40"
          )}
        />
        {displayValue && (
          <button
            type="button"
            aria-label={clearAriaLabel}
            onClick={() => {
              onDisplayValueChange("");
              onIsoValueChange("");
              setCalendarMonth(undefined);
              onValidationError(null);
            }}
            className="absolute right-9 h-7 w-7 flex items-center justify-center text-muted-foreground/70 hover:text-foreground hover:bg-muted/60 rounded-md transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
          <PopoverTrigger asChild>
            <button
              id={pickerButtonId}
              type="button"
              aria-label={pickerAriaLabel}
              className="absolute right-1 h-7 w-8 flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 rounded-md transition-colors cursor-pointer"
            >
              <Calendar className="w-4 h-4" />
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-auto p-0">
            <CalendarPicker
              mode="single"
              captionLayout="dropdown"
              startMonth={new Date(1990, 0)}
              endMonth={new Date(2045, 11)}
              selected={isoToDateObject(isoValue)}
              month={calendarMonth ?? isoToDateObject(isoValue)}
              onMonthChange={setCalendarMonth}
              onSelect={(date) => {
                const nextIso = dateObjectToIso(date);
                if (!nextIso) return;
                onDisplayValueChange(formatIsoToDDMMYYYY(nextIso));
                setCalendarMonth(date ?? undefined);
                onIsoValueChange(nextIso);
                onValidationError(null);
                setCalendarOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
      </div>
      {error && (
        <p className="text-[11px] text-destructive mt-1 flex items-center gap-1 font-medium">
          <AlertCircle className="w-3 h-3 shrink-0" /> {error}
        </p>
      )}
    </div>
  );
}

interface BuatOrderProps {
  onOrderCreated?: (order: OperationalOrder) => void;
  currentUserName?: string;
  currentUserRole?: string;
  currentUserId?: string;
}

export function BuatOrder({
  onOrderCreated,
  currentUserName = "Admin Loket",
  currentUserRole = "admin",
  currentUserId,
}: BuatOrderProps) {
  const navigate = useNavigate();
  usePricingStore(); // Reactive subscription to pricingStore configuration
  useEstimationStore(); // Reactive subscription to estimationStore template parameters & components
  const {
    activeMethods,
    isLoading: isPmLoading,
    error: pmError,
    refresh: refreshPaymentMethods,
  } = usePaymentMethods();
  const { activeServices, isLoading: isServicesLoading, error: servicesError } = useServiceStore();
  const {
    operationalDefaults,
    getApprovedRegionalRule,
    getTransactionDefaultPolicy,
    hasSynced: hasSettingsSynced,
  } = useSystemSettings();
  const txDefaultPolicy = getTransactionDefaultPolicy();
  const effectiveOrderProgramSamsat: ProgramSamsat = (
    txDefaultPolicy.isApproved && txDefaultPolicy.value?.defaultProgramSamsat
      ? txDefaultPolicy.value.defaultProgramSamsat
      : "NORMAL"
  ) as ProgramSamsat;
  const resolveOrderDefaultFreeBbn = (
    approvedRule: ReturnType<typeof getApprovedRegionalRule>
  ): boolean => {
    if (txDefaultPolicy.isApproved && txDefaultPolicy.value?.freeBbnLocked === false) {
      return approvedRule?.isBbn2ExemptDefault !== null && approvedRule?.isBbn2ExemptDefault !== undefined
        ? approvedRule.isBbn2ExemptDefault
        : true;
    }
    return true;
  };
  const availableServices = useMemo(() => {
    return [...activeServices].sort((a: ServiceItem, b: ServiceItem) => (a.urutan || 0) - (b.urutan || 0));
  }, [activeServices]);

  // Stepper State: 1 = Data Klien & Kendaraan, 2 = Dokumen, Pembayaran & Ringkasan
  const [currentStep, setCurrentStep] = useState<1 | 2>(1);
  const [isSameAsCustomer, setIsSameAsCustomer] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSameAddress, setIsSameAddress] = useState(true);
  const [copiedBank, setCopiedBank] = useState(false);

  // 3-part Plate Number state (initialized from DB system_settings default_plate_prefix)
  const [platePrefix, setPlatePrefix] = useState(() => operationalDefaults.defaultPlatePrefix);
  const [plateNumber, setPlateNumber] = useState("");
  const [plateSuffix, setPlateSuffix] = useState("");

  // Validation & feedback errors
  const [step1Errors, setStep1Errors] = useState<Record<string, string>>({});
  const [step2Errors, setStep2Errors] = useState<{
    metodePembayaran?: string;
    nominalDibayarAwal?: string;
  }>({});
  const [submitError, setSubmitError] = useState<ClassifiedActionError | null>(null);

  // Synchronous double-submit lock + persistent idempotency key across timeout retries
  const isSubmittingRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);
  const idempotencySignatureRef = useRef<string | null>(null);

  // Confirmation dialogs
  const [showResetConfirm, setShowResetConfirm] = useState(false);
  const [showCreateConfirm, setShowCreateConfirm] = useState(false);
  const [createdOrderSuccess, setCreatedOrderSuccess] = useState<OperationalOrder | null>(null);

  // Calculation Explanation Popup Modal States
  const [explanationModalOpen, setExplanationModalOpen] = useState(false);
  const [explanationTargetItemId, setExplanationTargetItemId] = useState<string | null>("denda-pkb-pajak-baru");

  const handleOpenExplanation = (itemId: string | null = null) => {
    setExplanationTargetItemId(itemId);
    setExplanationModalOpen(true);
  };

  const clearFieldError = (key: string) => {
    if (step1Errors[key]) {
      setStep1Errors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  // Form State
  const [formData, setFormData] = useState({
    // 1. Data Klien & Pemilik
    customer: "",
    namaPemilik: "",
    nomorHP: "",
    kepemilikanKendaraan: "Pribadi",

    // 2. Kendaraan & Layanan
    layanan: "",
    serviceId: "",
    metodeLayanan: "Antar Jemput" as "Antar Jemput" | "Datang Langsung",
    antarJemputMode: "Antar & Jemput" as "Antar & Jemput" | "Antar Saja" | "Jemput Saja",
    jenisKendaraan: "Mobil",
    tahunKendaraan: new Date().getFullYear().toString(),
    wilayahSamsatAsal: operationalDefaults.defaultSamsatWilayah,
    samsatAsalId: operationalDefaults.defaultSamsatId,
    wilayahSamsatTujuan: "",
    samsatTujuanId: "",

    // 3. Informasi Pajak Kendaraan & Biaya Lainnya
    pkbBerlakuSd: "",
    masaBerlakuStnk: "",
    njkb: "",
    tahunPajak: "",
    bulanPajak: "",
    biayaLainnya: "",
    keteranganBiayaLainnya: "",

    // 4. Pembayaran
    tipePembayaran: "Bayar di Akhir" as "Bayar di Awal" | "Bayar di Akhir" | "Tempo",
    metodePembayaran: "",
    paymentMethodId: "",
    nominalDibayarAwal: "",

    // 5. Alamat Penjemputan
    jemputKota: operationalDefaults.defaultSamsatWilayah,
    jemputKecamatan: "",
    jemputKelurahan: "",
    jemputDetail: "",
    jemputRtRw: "",
    jemputNomor: "",
    jemputLandmark: "",
    jemputMapsUrl: "",

    // 6. Alamat Pengantaran
    antarKota: operationalDefaults.defaultSamsatWilayah,
    antarKecamatan: "",
    antarKelurahan: "",
    antarDetail: "",
    antarRtRw: "",
    antarNomor: "",
    antarLandmark: "",
    antarMapsUrl: "",
  });
  const [showOptionalBiayaLainnya, setShowOptionalBiayaLainnya] = useState(false);
  const [pkbDateDisplay, setPkbDateDisplay] = useState("");
  const [stnkDateDisplay, setStnkDateDisplay] = useState("");

  const pkbValidityStatus = useMemo(
    () => formatPkbValidityStatus(formData.pkbBerlakuSd),
    [formData.pkbBerlakuSd]
  );

  const handleRemoveOptionalBiayaLainnya = () => {
    setShowOptionalBiayaLainnya(false);
    setFormData((prev) => ({
      ...prev,
      biayaLainnya: "",
      keteranganBiayaLainnya: "",
    }));
    clearFieldError("biayaLainnya");
  };

  const getCombinedNopol = () => {
    const parts = [platePrefix.trim().toUpperCase(), plateNumber.trim(), plateSuffix.trim().toUpperCase()];
    return parts.filter(Boolean).join(" ");
  };

  const targetSamsatAsalKey = formData.samsatAsalId || formData.wilayahSamsatAsal;
  const currentConfig = formData.layanan
    ? pricingStore.getServiceFeeConfig(formData.layanan, targetSamsatAsalKey)
    : undefined;
  const opsenCfg = currentConfig?.opsenPkb;
  const isOpsenEnabled = isOpsenEnabledForVehicle(opsenCfg, formData.jenisKendaraan, false);
  const isAntarJemputEnabled = currentConfig ? currentConfig.antarJemputEnabled !== false : false;
  const pricingError = pricingStore.getError();
  const isPricingStale = pricingStore.isStale();
  const hasUnconfiguredServiceFee = Boolean(formData.layanan && !currentConfig);

  // Refresh master pricing, estimation rules, SSOT settings, and services whenever entering Buat Order
  useEffect(() => {
    if (permissionStore.getSessionAuthStatus() !== "authenticated") return;
    let cancelled = false;
    void Promise.allSettled([
      pricingStore.initFromApi(),
      estimationStore.initFromBackend({ force: true }),
      serviceStore.initFromApi(),
      paymentMethodStore.initFromApi(),
      systemSettingsStore.refresh(),
    ]).then(() => {
      if (cancelled) return;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Hydrate untouched initial defaults once async DB system_settings finishes syncing
  const initialOperationalDefaultsAppliedRef = useRef(false);
  useEffect(() => {
    if (!hasSettingsSynced || initialOperationalDefaultsAppliedRef.current) return;
    initialOperationalDefaultsAppliedRef.current = true;
    setPlatePrefix((prev) =>
      prev === DEFAULT_FALLBACK_OPERATIONAL.defaultPlatePrefix
        ? operationalDefaults.defaultPlatePrefix
        : prev
    );
    setFormData((prev) => {
      const isDefaultSamsat =
        prev.samsatAsalId === DEFAULT_FALLBACK_OPERATIONAL.defaultSamsatId ||
        prev.wilayahSamsatAsal === DEFAULT_FALLBACK_OPERATIONAL.defaultSamsatWilayah;
      const isDefaultJemputKota = prev.jemputKota === DEFAULT_FALLBACK_OPERATIONAL.defaultSamsatWilayah;
      const isDefaultAntarKota = prev.antarKota === DEFAULT_FALLBACK_OPERATIONAL.defaultSamsatWilayah;
      if (!isDefaultSamsat && !isDefaultJemputKota && !isDefaultAntarKota) return prev;
      return {
        ...prev,
        ...(isDefaultSamsat
          ? {
              wilayahSamsatAsal: operationalDefaults.defaultSamsatWilayah,
              samsatAsalId: operationalDefaults.defaultSamsatId,
            }
          : {}),
        ...(isDefaultJemputKota ? { jemputKota: operationalDefaults.defaultSamsatWilayah } : {}),
        ...(isDefaultAntarKota ? { antarKota: operationalDefaults.defaultSamsatWilayah } : {}),
      };
    });
  }, [
    hasSettingsSynced,
    operationalDefaults.defaultPlatePrefix,
    operationalDefaults.defaultSamsatId,
    operationalDefaults.defaultSamsatWilayah,
  ]);

  // Live-sync Samsat display names & OPSEN PKB default when Master Data updates
  const samsatsSnapshot = pricingStore.getSamsats();
  useEffect(() => {
    setFormData((prev) => {
      let next = prev;
      if (prev.samsatAsalId && prev.samsatAsalId !== "-") {
        const asalObj = samsatsSnapshot.find((s) => s.id === prev.samsatAsalId);
        if (asalObj && asalObj.wilayah && asalObj.wilayah !== prev.wilayahSamsatAsal) {
          next = { ...next, wilayahSamsatAsal: asalObj.wilayah };
        }
      }
      if (prev.samsatTujuanId && prev.samsatTujuanId !== "-") {
        const tujuanObj = samsatsSnapshot.find((s) => s.id === prev.samsatTujuanId);
        if (tujuanObj && tujuanObj.wilayah && tujuanObj.wilayah !== prev.wilayahSamsatTujuan) {
          next = { ...next, wilayahSamsatTujuan: tujuanObj.wilayah };
        }
      }
      return next;
    });
  }, [samsatsSnapshot.length, samsatsSnapshot.map((s) => `${s.id}:${s.wilayah}`).join("|")]);

  const resolvedOpsenNominal = resolveOpsenNominalForVehicle(opsenCfg, formData.jenisKendaraan, 0);

  const isR4Annual =
    (formData.layanan === "Perpanjangan 1 Tahun" || resolveServiceId(formData.layanan) === "perpanjangan-1-tahun") &&
    (formData.jenisKendaraan === "Mobil" || (formData.jenisKendaraan as string) === "R4");

  const isR2Annual =
    (formData.layanan === "Perpanjangan 1 Tahun" || resolveServiceId(formData.layanan) === "perpanjangan-1-tahun") &&
    (formData.jenisKendaraan === "Motor" || (formData.jenisKendaraan as string) === "R2");

  const selectedServiceItem = availableServices.find(
    (s: ServiceItem) => (formData.serviceId && s.id === formData.serviceId) || s.nama_layanan === formData.layanan
  );
  const requiresSamsatTujuan = selectedServiceItem?.memerlukan_samsat_tujuan === 1 || formData.layanan.includes("Mutasi");

  const dbAssignedTemplateId =
    selectedServiceItem
      ? formData.jenisKendaraan === "Motor"
        ? selectedServiceItem.estimation_template_r2_id || null
        : selectedServiceItem.estimation_template_r4_id || null
      : null;

  const extendedTemplateId =
    dbAssignedTemplateId && !isR4Annual && !isR2Annual
      ? dbAssignedTemplateId
      : resolveEstimationTemplateId(formData.layanan, formData.jenisKendaraan);
  const isExtendedEstimation = !isR4Annual && !isR2Annual && !!extendedTemplateId;

  const activeGeneralVehicleType: "Mobil" | "Motor" =
    formData.jenisKendaraan === "Motor" ? "Motor" : "Mobil";
  const activeGeneralTemplateId =
    dbAssignedTemplateId || resolveEstimationTemplateId(formData.layanan, formData.jenisKendaraan);
  const activeGeneralTemplate: EstimationTemplateConfig | null = activeGeneralTemplateId
    ? estimationStore.getTemplate(activeGeneralTemplateId)
    : null;

  const [generalCostPersistence, setGeneralCostPersistence] =
    useState<GeneralCostPersistenceState>(() =>
      createGeneralCostPersistenceState({
        vehicleType: formData.jenisKendaraan,
        serviceKey: formData.serviceId || formData.layanan,
        rules: resolveGeneralCostRulesForVehicle({
          vehicleType: formData.jenisKendaraan,
          template: activeGeneralTemplate,
          opsenPkbFallbackNominal: resolvedOpsenNominal,
          opsenPkbFallbackEnabled: Boolean(opsenCfg?.isGeneralNominalConfigured && isOpsenEnabled),
          isOpsenEnabledInPricing: currentConfig ? isOpsenEnabled : true,
        }),
      })
    );
  const generalCostFields: GeneralCostFormStateMap = generalCostPersistence.fields;
  const hasExplicitManualOverride = (field?: GeneralCostFormStateMap[GeneralCostVariableKey]) =>
    Boolean(field?.isManualOverride && field.rawValue.trim() !== "");

  const dynamicDocRequirements = useMemo(() => {
    if (selectedServiceItem && Array.isArray(selectedServiceItem.requirements) && selectedServiceItem.requirements.length > 0) {
      return selectedServiceItem.requirements.map((req: string, idx: number) => parseRequirementItem(req, idx));
    }
    return [
      { key: "stnk", label: "STNK Asli", isOptional: false, cleanName: "STNK Asli" },
      { key: "bpkb", label: "BPKB Asli / Surat Keterangan Leasing", isOptional: false, cleanName: "BPKB Asli" },
      { key: "ktp", label: "KTP Pemilik Asli Sesuai BPKB", isOptional: false, cleanName: "KTP Pemilik" },
      { key: "skkp", label: "SKKP (Surat Ketetapan Pajak Daerah)", isOptional: true, cleanName: "SKKP" },
      { key: "lainnya", label: "Dokumen Tambahan (Surat Kuasa / Faktur / Kuitansi)", isOptional: true, cleanName: "Dokumen Tambahan" },
    ];
  }, [selectedServiceItem]);

  const buildOrderEstimationBreakdownItems = (
    result: EstimationResult,
    template: EstimationTemplateConfig,
    includeExtendedSamsat: boolean
  ): OrderCostBreakdownItem[] => {
    const showMap = new Map(
      (template.components || []).map((c) => [c.id, c.showInBreakdown !== false])
    );
    return result.items
      .filter((it) => it.amount > 0 || it.includesInTotal)
      .map((it) => {
        let category: "Pajak" | "Jasa" | "Samsat" | "Operasional" = "Pajak";
        if (it.category === "JASA") category = "Jasa";
        else if (
          includeExtendedSamsat
            ? it.category === "ADMIN" || it.category === "PROSES" || it.category === "BBN"
            : it.category === "ADMIN"
        ) {
          category = "Samsat";
        } else if (it.category === "INSIDENTAL") {
          category = "Operasional";
        }

        return {
          itemId: it.id,
          code: it.code,
          name: it.name,
          amount: it.amount,
          category,
          source: it.isManual
            ? ("Operasional" as const)
            : it.category === "JASA"
            ? ("BiayaLayanan" as const)
            : ("Kendaraan" as const),
          isRequired: !it.isManual,
          includesInTotal: it.includesInTotal,
          showInBreakdown: showMap.get(it.id) ?? true,
        };
      });
  };

  const pkbBasis = useMemo(
    () =>
      resolveOrderPkbCalculationBasis({
        fields: generalCostFields,
        template: activeGeneralTemplate,
      }),
    [generalCostFields, activeGeneralTemplate]
  );

  const generalOpsenEnabledEffective = currentConfig ? isOpsenEnabled : true;
  const syncedGeneralTemplate = useMemo(
    () =>
      activeGeneralTemplate
        ? syncEstimationTemplateWithServiceFee({
            template: activeGeneralTemplate,
            resolvedBiayaJasa: activeGeneralTemplate.biayaJasa || 0,
            isJasaActive: true,
            isKhusus: false,
            tipeKendaraan: activeGeneralVehicleType,
            opsenPkbCfg: opsenCfg,
            explicitOpsenEnabled: generalOpsenEnabledEffective,
            addMissingJasaComponent: true,
          })
        : null,
    [activeGeneralTemplate, generalOpsenEnabledEffective, opsenCfg, activeGeneralVehicleType]
  );

  const showSamsatAsalInForm =
    syncedGeneralTemplate?.serviceFeeInputSettings?.samsatAsalShowInForm !== false;
  const showSamsatTujuanInForm =
    syncedGeneralTemplate?.serviceFeeInputSettings?.samsatTujuanShowInForm !== false;
  const showPkbDateInForm =
    syncedGeneralTemplate?.serviceFeeInputSettings?.pkbBerlakuSdShowInForm !== false;
  const showStnkDateInForm =
    syncedGeneralTemplate?.serviceFeeInputSettings?.masaBerlakuStnkShowInForm !== false;
  const showNjkbInForm =
    syncedGeneralTemplate?.serviceFeeInputSettings?.njkbShowInForm !== false;

  const orderNjkbNumeric = useMemo(() => {
    const digits = parseNominalDigits(formData.njkb || "");
    const parsed = Number(digits);
    return Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed) : 0;
  }, [formData.njkb]);

  const generalCostRules = useMemo(() => {
    const samsatsList = pricingStore.getSamsats();
    const asalOffice = samsatsList.find(
      (s) => s.id === formData.samsatAsalId || s.wilayah === formData.wilayahSamsatAsal
    );
    const tujuanOffice = requiresSamsatTujuan
      ? samsatsList.find(
          (s) => s.id === formData.samsatTujuanId || s.wilayah === formData.wilayahSamsatTujuan
        )
      : asalOffice;
    const provinsiAsal = asalOffice?.nama_provinsi;
    const provinsiTujuan = tujuanOffice?.nama_provinsi || provinsiAsal;
    const targetOfficeForGeneral = tujuanOffice || asalOffice;
    const kodeProvinsiForGeneral = targetOfficeForGeneral?.kode_kabupaten_kota
      ? String(targetOfficeForGeneral.kode_kabupaten_kota).split(".")[0]
      : undefined;
    const approvedRuleForGeneral = getApprovedRegionalRule({
      kodeProvinsi: kodeProvinsiForGeneral,
      namaProvinsi: provinsiTujuan || provinsiAsal,
      samsatId:
        (requiresSamsatTujuan ? formData.samsatTujuanId : formData.samsatAsalId) ||
        formData.samsatAsalId,
      vehicleType: formData.jenisKendaraan === "Motor" ? "Motor" : "Mobil",
      serviceSlug: formData.serviceId || resolveServiceId(formData.layanan),
    });

    const derived = computeGeneralRulesEstimationDerivedAmounts({
      template: syncedGeneralTemplate,
      pkbDasar: pkbBasis.pkbDasar,
      tanggalJatuhTempo: formData.pkbBerlakuSd || "",
      tanggalBerlakuStnk: formData.masaBerlakuStnk || undefined,
      tanggalEstimasi: getWibTodayString(),
      programSamsat: effectiveOrderProgramSamsat,
      wilayahAsal: formData.wilayahSamsatAsal,
      wilayahTujuan: requiresSamsatTujuan ? formData.wilayahSamsatTujuan : formData.wilayahSamsatAsal,
      freeBbn: resolveOrderDefaultFreeBbn(approvedRuleForGeneral),
      njkb: orderNjkbNumeric > 0 ? orderNjkbNumeric : undefined,
      provinsiAsal,
      provinsiTujuan,
      approvedRegionalRule: approvedRuleForGeneral,
      manualValues: {},
    });

    return resolveGeneralCostRulesForVehicle({
      vehicleType: formData.jenisKendaraan,
      template: syncedGeneralTemplate,
      hasExplicitPkbInput: derived.templatePkbBase > 0,
      calculatedPkbAmount: derived.calculatedPkbForGeneral,
      calculatedOpsenPkbAmount: derived.calculatedOpsenForGeneral,
      njkbInput: orderNjkbNumeric > 0 ? orderNjkbNumeric : undefined,
      opsenPkbFallbackNominal: resolvedOpsenNominal,
      opsenPkbFallbackEnabled: Boolean(opsenCfg?.isGeneralNominalConfigured && generalOpsenEnabledEffective),
      isOpsenEnabledInPricing: generalOpsenEnabledEffective,
    });
  }, [
    formData.jenisKendaraan,
    formData.pkbBerlakuSd,
    formData.masaBerlakuStnk,
    formData.njkb,
    orderNjkbNumeric,
    formData.wilayahSamsatAsal,
    formData.wilayahSamsatTujuan,
    formData.samsatAsalId,
    formData.samsatTujuanId,
    formData.serviceId,
    formData.layanan,
    requiresSamsatTujuan,
    syncedGeneralTemplate,
    pkbBasis.pkbDasar,
    resolvedOpsenNominal,
    opsenCfg?.isGeneralNominalConfigured,
    generalOpsenEnabledEffective,
    getApprovedRegionalRule,
    effectiveOrderProgramSamsat,
    txDefaultPolicy.isApproved,
    txDefaultPolicy.value?.freeBbnLocked,
  ]);

  const activeGeneralServiceKey = formData.serviceId || formData.layanan || "";

  useEffect(() => {
    setGeneralCostPersistence((prev) =>
      syncGeneralCostPersistenceState({
        prevState: prev,
        vehicleType: formData.jenisKendaraan,
        serviceKey: activeGeneralServiceKey,
        rules: generalCostRules,
      })
    );
  }, [generalCostRules, formData.jenisKendaraan, activeGeneralServiceKey]);

  const handleGeneralCostFieldChange = (key: GeneralCostVariableKey, rawValue: string) => {
    setGeneralCostPersistence((prev) =>
      editGeneralCostPersistenceField(prev, key, rawValue, {
        vehicleType: formData.jenisKendaraan,
        serviceKey: activeGeneralServiceKey,
      })
    );
  };

  const handleResetSingleGeneralCostField = (key: GeneralCostVariableKey) => {
    setGeneralCostPersistence((prev) =>
      resetSingleGeneralCostPersistenceField(prev, key, generalCostRules)
    );
  };

  const handleResetGeneralCostFields = () => {
    const resetConfiguredNjkb = resolveCanonicalNjkb({
      template: syncedGeneralTemplate,
    }).njkb;
    const samsatsList = pricingStore.getSamsats();
    const asalOffice = samsatsList.find(
      (s) => s.id === formData.samsatAsalId || s.wilayah === formData.wilayahSamsatAsal
    );
    const tujuanOffice = requiresSamsatTujuan
      ? samsatsList.find(
          (s) => s.id === formData.samsatTujuanId || s.wilayah === formData.wilayahSamsatTujuan
        )
      : asalOffice;
    const provinsiAsal = asalOffice?.nama_provinsi;
    const provinsiTujuan = tujuanOffice?.nama_provinsi || provinsiAsal;
    const targetResetOffice = tujuanOffice || asalOffice;
    const approvedResetRule = getApprovedRegionalRule({
      kodeProvinsi: targetResetOffice?.kode_kabupaten_kota
        ? String(targetResetOffice.kode_kabupaten_kota).split(".")[0]
        : undefined,
      namaProvinsi: provinsiTujuan || provinsiAsal,
      samsatId:
        (requiresSamsatTujuan ? formData.samsatTujuanId : formData.samsatAsalId) ||
        formData.samsatAsalId,
      vehicleType: formData.jenisKendaraan === "Motor" ? "Motor" : "Mobil",
      serviceSlug: formData.serviceId || resolveServiceId(formData.layanan),
    });
    const resetDerived = computeGeneralRulesEstimationDerivedAmounts({
      template: syncedGeneralTemplate,
      pkbDasar: resolveTemplateConfiguredPkbBase(syncedGeneralTemplate),
      tanggalJatuhTempo: formData.pkbBerlakuSd || "",
      tanggalBerlakuStnk: formData.masaBerlakuStnk || undefined,
      tanggalEstimasi: getWibTodayString(),
      programSamsat: effectiveOrderProgramSamsat,
      wilayahAsal: formData.wilayahSamsatAsal,
      wilayahTujuan: requiresSamsatTujuan ? formData.wilayahSamsatTujuan : formData.wilayahSamsatAsal,
      freeBbn: resolveOrderDefaultFreeBbn(approvedResetRule),
      njkb: resetConfiguredNjkb > 0 ? resetConfiguredNjkb : undefined,
      provinsiAsal,
      provinsiTujuan,
      approvedRegionalRule: approvedResetRule,
      manualValues: {},
    });
    const resetRules = resolveGeneralCostRulesForVehicle({
      vehicleType: formData.jenisKendaraan,
      template: syncedGeneralTemplate,
      hasExplicitPkbInput: resetDerived.templatePkbBase > 0,
      calculatedPkbAmount: resetDerived.calculatedPkbForGeneral,
      calculatedOpsenPkbAmount: resetDerived.calculatedOpsenForGeneral,
      njkbInput: resetConfiguredNjkb > 0 ? resetConfiguredNjkb : undefined,
      opsenPkbFallbackNominal: resolvedOpsenNominal,
      opsenPkbFallbackEnabled: Boolean(opsenCfg?.isGeneralNominalConfigured && generalOpsenEnabledEffective),
      isOpsenEnabledInPricing: generalOpsenEnabledEffective,
    });
    setGeneralCostPersistence((prev) =>
      resetAllGeneralCostPersistenceState({
        prevState: prev,
        vehicleType: formData.jenisKendaraan,
        serviceKey: activeGeneralServiceKey,
        rules: resetRules,
      })
    );
  };

  const resolveActiveSamsatComponents = (
    cfg: ReturnType<typeof pricingStore.getServiceFeeConfig>,
    isServiceMutasi: boolean,
    asalKey: string,
    tujuanKey: string,
    vehicleType: "Mobil" | "Motor" = "Mobil"
  ) => {
    const items: Array<{
      itemId: string;
      code: string;
      name: string;
      groupLabel: string;
      amount: number;
      category: "Samsat";
      source: "HargaDasarSamsat";
      isRequired: boolean;
      status?: "CONFIGURED" | "ZERO_EXPLICIT" | "UNCONFIGURED";
      isEstimated?: boolean;
    }> = [];
    let total = 0;

    if (!cfg || !Array.isArray(cfg.components)) {
      return { items, total };
    }

    const seenPricingIds = new Set<string>();
    cfg.components.forEach((comp) => {
      if (!isServiceComponentEnabledForVehicle(comp, vehicleType)) return;
      if (seenPricingIds.has(comp.pricingItemId)) return;
      seenPricingIds.add(comp.pricingItemId);
      const itemMeta = pricingStore.getPricingItemById(comp.pricingItemId);
      const rawCat = itemMeta?.category || "";
      const jurisdiction = getComponentJurisdiction(rawCat, isServiceMutasi);
      const targetOfficeId = jurisdiction === "TUJUAN" ? tujuanKey : asalKey;
      const label = comp.customLabel || itemMeta?.name || comp.pricingItemId;
      const groupLabel = rawCat || (jurisdiction === "TUJUAN" ? "Mutasi Masuk" : "Mutasi Keluar");

      if (jurisdiction === "TUJUAN" && (!tujuanKey || tujuanKey === "-")) {
        items.push({
          itemId: comp.pricingItemId,
          code: itemMeta?.code || "SAMSAT-ITEM",
          name: `${label} [Samsat Tujuan]`,
          groupLabel,
          amount: 0,
          category: "Samsat",
          source: "HargaDasarSamsat",
          isRequired: Boolean(comp.required),
          status: "UNCONFIGURED",
          isEstimated: true,
        });
        return;
      }

      const resolved = pricingStore.resolveEffectiveTariff(targetOfficeId || "-", comp.pricingItemId, jurisdiction, vehicleType);
      if (resolved.status === "DISABLED_ITEM") {
        return;
      }
      if (
        resolved.effectivePrice === null ||
        resolved.status === "NOT_CONFIGURED" ||
        resolved.status === "CORRUPTED_OVERRIDE"
      ) {
        items.push({
          itemId: comp.pricingItemId,
          code: itemMeta?.code || "SAMSAT-ITEM",
          name: label,
          groupLabel,
          amount: 0,
          category: "Samsat",
          source: "HargaDasarSamsat",
          isRequired: Boolean(comp.required),
          status: "UNCONFIGURED",
          isEstimated: true,
        });
        return;
      }

      total += resolved.effectivePrice;
      items.push({
        itemId: comp.pricingItemId,
        code: itemMeta?.code || "SAMSAT-ITEM",
        name: label,
        groupLabel,
        amount: resolved.effectivePrice,
        category: "Samsat",
        source: "HargaDasarSamsat",
        isRequired: Boolean(comp.required),
        status: resolved.isExplicitZero ? "ZERO_EXPLICIT" : "CONFIGURED",
      });
    });

    return { items, total };
  };

  // Cost calculation via pricingStore SSoT or estimationEngine (for R4, R2, and Extended)
  const calculateCost = () => {
    const pkb = pkbBasis.pkbDasar;
    const swdkllj = generalCostFields.swdkllj?.effectiveAmount || 0;
    const dendaSwdkllj = 0;

    const cfg = currentConfig || (formData.layanan ? pricingStore.getServiceFeeConfig(formData.layanan, targetSamsatAsalKey) : undefined);
    const dynStandard = formData.layanan ? pricingStore.getServiceStandard(formData.layanan) : null;
    const resolvedOps = resolveOperationalFee({
      metodeLayanan: formData.metodeLayanan,
      antarJemputMode: formData.antarJemputMode,
      feeConfig: cfg,
      standardFallback: dynStandard,
    });
    const isAntarJemput = formData.metodeLayanan === "Antar Jemput" && resolvedOps.isActive;
    const courierFee = formData.layanan && isAntarJemput ? resolvedOps.effectiveFee : 0;
    const isMutasiService = Boolean(requiresSamsatTujuan || formData.layanan.includes("Mutasi"));
    const targetSamsatTujuanKey = formData.samsatTujuanId || formData.wilayahSamsatTujuan;

    const currentVehicleType: "Mobil" | "Motor" =
      formData.jenisKendaraan === "Motor" ? "Motor" : "Mobil";
    const { items: samsatComponentItems, total: totalSamsatComponents } = formData.layanan
      ? resolveActiveSamsatComponents(cfg, isMutasiService, targetSamsatAsalKey, targetSamsatTujuanKey, currentVehicleType)
      : { items: [], total: 0 };
    const samsatUnconfiguredNames = samsatComponentItems
      .filter((it) => it.status === "UNCONFIGURED")
      .map((it) => it.name);
    const missingServiceFeeLabel = !cfg && formData.layanan
      ? `Biaya Layanan "${formData.layanan}" (${formData.wilayahSamsatAsal || targetSamsatAsalKey})`
      : "";
    const combinedUnconfiguredItems = [missingServiceFeeLabel, ...samsatUnconfiguredNames].filter(Boolean);
    const hasMissingServiceConfig = Boolean(formData.layanan && !cfg);

    const kustomItems: any[] = [];
    let totalKustomFees = 0;
    if (cfg?.biayaLainnya && Array.isArray(cfg.biayaLainnya)) {
      cfg.biayaLainnya.forEach((bl) => {
        const nom = Number(bl.nominal) || 0;
        if (bl.enabled !== false && bl.includesInTotal !== false && nom > 0) {
          kustomItems.push({
            itemId: bl.id,
            code: "BIAYA-LAIN",
            name: bl.label || "Biaya Tambahan Wilayah",
            amount: nom,
            category: "Operasional" as const,
            source: "BiayaLayanan" as const,
            isRequired: false,
          });
          totalKustomFees += nom;
        }
      });
    }

    const resolvedOptionalOtherCost = resolveOptionalOtherCost({
      isExpanded: showOptionalBiayaLainnya,
      rawAmount: formData.biayaLainnya,
      rawDescription: formData.keteranganBiayaLainnya,
    });
    const adHocBiayaLainnya = resolvedOptionalOtherCost.amount;
    const adHocKeterangan = resolvedOptionalOtherCost.description;
    const adHocBiayaLainnyaItem: OrderCostBreakdownItem | null =
      adHocBiayaLainnya > 0
        ? {
            itemId: "biaya-lainnya-order",
            code: "BIAYA-LAIN",
            name: adHocKeterangan ? `Biaya Lainnya (${adHocKeterangan})` : "Biaya Lainnya (Tambahan Order)",
            amount: adHocBiayaLainnya,
            category: "Operasional",
            source: "Operasional",
            isRequired: false,
            ...(adHocKeterangan ? { notes: adHocKeterangan } : {}),
          }
        : null;
    const combinedBiayaLainnya = totalKustomFees + adHocBiayaLainnya;

    const suppressedGeneralRuleKeys = new Set<GeneralCostVariableKey>();
    if (currentConfig && !isOpsenEnabled) suppressedGeneralRuleKeys.add("opsenPkb");

    const applyGeneralVariablesToBranch = (params: {
      baseBreakdown: OrderCostBreakdownItem[];
      baseTemplate?: EstimationTemplateConfig | null;
      baseSamsatTotal: number;
      baseGrandTotal: number;
      basePkbTotalForGeneral: number;
      calculatedOpsenForGeneral?: number | null;
      hasExplicitPkb?: boolean;
      applySuppressedFilter?: boolean;
    }) => {
      const hasPkbInput =
        params.hasExplicitPkb !== undefined
          ? params.hasExplicitPkb
          : pkbBasis.hasExplicitPkbBasis || params.basePkbTotalForGeneral > 0;
      const targetTemplate =
        params.baseTemplate !== undefined ? params.baseTemplate : syncedGeneralTemplate;
      const branchNjkb = resolveCanonicalNjkb({ template: targetTemplate }).njkb;
      const branchRules = resolveGeneralCostRulesForVehicle({
        vehicleType: formData.jenisKendaraan,
        template: targetTemplate,
        hasExplicitPkbInput: hasPkbInput,
        calculatedPkbAmount: hasPkbInput ? params.basePkbTotalForGeneral : null,
        calculatedOpsenPkbAmount: params.calculatedOpsenForGeneral,
        njkbInput: branchNjkb > 0 ? branchNjkb : undefined,
        opsenPkbFallbackNominal: resolvedOpsenNominal,
        opsenPkbFallbackEnabled: Boolean(opsenCfg?.isGeneralNominalConfigured && generalOpsenEnabledEffective),
        isOpsenEnabledInPricing: generalOpsenEnabledEffective,
      });
      const integrated = buildOrderGeneralCostIntegration({
        vehicleType: formData.jenisKendaraan,
        template: targetTemplate,
        formFields: generalCostFields,
        rules: branchRules,
        baseBreakdown: params.baseBreakdown,
        suppressedRuleKeys: params.applySuppressedFilter ? suppressedGeneralRuleKeys : undefined,
      });
      const rawSamsatTotal = Math.max(0, params.baseSamsatTotal + integrated.samsatDelta);
      const rawGrandTotal = Math.max(0, params.baseGrandTotal + integrated.samsatDelta);
      const rounded = applyUnifiedRoundingPolicy({
        rawSamsatTotal,
        rawGrandTotal,
        kelipatanPembulatan: targetTemplate?.kelipatanPembulatan,
        policy: "SEPARATE_SAMSAT_AND_GRAND",
      });
      return {
        integrated,
        breakdown: integrated.breakdown,
        samsatTotal: rounded.samsatTotal,
        grandTotal: rounded.grandTotal,
      };
    };

    const orderGeneralVariableOverrides: Partial<Record<EstimationGeneralVariableKey, number>> = {};
    for (const varKey of GENERAL_COST_VARIABLE_KEYS) {
      const field = generalCostFields[varKey];
      if (hasExplicitManualOverride(field)) {
        orderGeneralVariableOverrides[varKey] = Math.max(0, Math.round(Number(field.effectiveAmount) || 0));
      }
    }

    if (!formData.layanan) {
      return {
        biayaJasa: 0,
        biayaSamsat: 0,
        biayaAntarJemput: 0,
        biayaLainnya: adHocBiayaLainnya,
        adHocBiayaLainnya,
        subtotalLayanan: adHocBiayaLainnya,
        pkb,
        swdkllj,
        dendaSwdkllj,
        total: pkb + swdkllj + adHocBiayaLainnya,
        breakdown: adHocBiayaLainnyaItem ? [adHocBiayaLainnyaItem] : ([] as any[]),
        snapshot: undefined,
        isR4Annual: false,
        r4Result: undefined as EstimationResult | undefined,
        r4Template: undefined as EstimationTemplateConfig | undefined,
        isR2Annual: false,
        r2Result: undefined as EstimationResult | undefined,
        r2Template: undefined as EstimationTemplateConfig | undefined,
        isExtendedEstimation: false,
        extResult: undefined as EstimationResult | undefined,
        extTemplate: undefined as EstimationTemplateConfig | undefined,
        courierFee: 0,
        samsatComponentItems: [] as any[],
        totalSamsatComponents: 0,
        kustomItems: [],
        totalKustomFees: 0,
      };
    }

    if (isR4Annual) {
      const baseTemplate = estimationStore.getTemplate("template-pajak-tahunan-r4") || DEFAULT_R4_ANNUAL_TEMPLATE;
      const standardBaseline = dynStandard?.biayaJasaR4 ?? getStandardJasa(formData.layanan, "Mobil");
      const resolvedFee = cfg
        ? resolveServiceFee({
            serviceName: formData.layanan,
            vehicleType: "Mobil",
            samsatName: formData.wilayahSamsatAsal,
            feeConfig: cfg,
            templateBiayaJasa: baseTemplate.biayaJasa,
            standardBaselineJasa: standardBaseline,
          })
        : { effectiveJasa: 0, source: "INACTIVE" as const, isActive: false };
      const effectiveJasa = resolvedFee.effectiveJasa;
      const isKhusus = resolvedFee.source === "SPECIAL_SERVICE";
      const template = syncEstimationTemplateWithServiceFee({
        template: baseTemplate,
        resolvedBiayaJasa: resolvedFee.effectiveJasa,
        isJasaActive: resolvedFee.isActive,
        isKhusus,
        tipeKendaraan: "Mobil",
        opsenPkbCfg: opsenCfg,
        explicitOpsenEnabled: isOpsenEnabled,
        addMissingJasaComponent: true,
      });

      const asalOfficeObj = samsatsSnapshot.find((s) => s.id === formData.samsatAsalId);
      const tujuanOfficeObj = samsatsSnapshot.find((s) => s.id === formData.samsatTujuanId);
      const targetProvForRule = tujuanOfficeObj?.nama_provinsi || asalOfficeObj?.nama_provinsi;
      const targetR4Office = tujuanOfficeObj || asalOfficeObj;
      const approvedR4Rule = getApprovedRegionalRule({
        kodeProvinsi: targetR4Office?.kode_kabupaten_kota
          ? String(targetR4Office.kode_kabupaten_kota).split(".")[0]
          : undefined,
        namaProvinsi: targetProvForRule,
        samsatId: tujuanOfficeObj?.id || asalOfficeObj?.id,
        vehicleType: "Mobil",
        serviceSlug: resolveServiceId(formData.layanan),
      });

      const estimationInput: EstimationInput = {
        pkbDasar: pkb,
        njkb: orderNjkbNumeric > 0 ? orderNjkbNumeric : undefined,
        tanggalJatuhTempo: formData.pkbBerlakuSd || "",
        tanggalBerlakuStnk: formData.masaBerlakuStnk || undefined,
        tanggalEstimasi: getWibTodayString(),
        programSamsat: effectiveOrderProgramSamsat,
        freeBbn: resolveOrderDefaultFreeBbn(approvedR4Rule),
        manualValues: {},
        generalVariableOverrides: orderGeneralVariableOverrides,
        wilayahAsal: formData.wilayahSamsatAsal,
        wilayahTujuan: formData.wilayahSamsatTujuan,
        provinsiAsal: asalOfficeObj?.nama_provinsi,
        provinsiTujuan: tujuanOfficeObj?.nama_provinsi,
        approvedRegionalRule: approvedR4Rule,
      };

      const {
        result: r4Result,
        pkbOnly: r4PkbOnly,
        opsenOnly: r4OpsenOnly,
      } = runUnifiedTemplateEstimation({ input: estimationInput, syncedTemplate: template });

      const breakdown = buildOrderEstimationBreakdownItems(r4Result, template, false);

      if (isAntarJemput && courierFee > 0) {
        breakdown.push({
          itemId: "fee-antar-jemput",
          code: "OPS-ANTARJEMPUT",
          name: `Layanan Kurir (${resolvedOps.mode})`,
          amount: courierFee,
          category: "Operasional",
          source: "Operasional",
          isRequired: false,
        });
      }

      samsatComponentItems.forEach((sci) => breakdown.push(sci));
      kustomItems.forEach((ki) => breakdown.push(ki));
      if (adHocBiayaLainnyaItem) breakdown.push(adHocBiayaLainnyaItem);

      const adminSamsatAmount = r4Result.items
        .filter((i) => i.category === "ADMIN" && i.includesInTotal !== false)
        .reduce((sum, i) => sum + i.amount, 0);
      const jasaAmount = r4Result.items.find((i) => i.id === "jasa")?.amount ?? (resolvedFee.isActive ? effectiveJasa : 0);
      const r4RawEngineTotal = r4Result.items
        .filter((i) => i.includesInTotal !== false)
        .reduce((sum, i) => sum + i.amount, 0);
      const baseSamsatCostTotal = r4Result.totalPkb + r4Result.totalDendaPkb + r4Result.totalSwdkllj + r4Result.totalDendaSwdkllj + adminSamsatAmount + r4Result.totalInsidental + totalSamsatComponents;
      const baseGrandTotal = r4RawEngineTotal + courierFee + combinedBiayaLainnya + totalSamsatComponents;

      const genApplied = applyGeneralVariablesToBranch({
        baseBreakdown: breakdown,
        baseTemplate: template,
        baseSamsatTotal: baseSamsatCostTotal,
        baseGrandTotal,
        basePkbTotalForGeneral: r4PkbOnly,
        calculatedOpsenForGeneral: r4OpsenOnly > 0 ? r4OpsenOnly : null,
        applySuppressedFilter: true,
      });
      const samsatCostTotal = genApplied.samsatTotal;
      const grandTotal = genApplied.grandTotal;
      const finalR4Breakdown = genApplied.breakdown;

      const snapshot: any = {
        serviceId: "perpanjangan-1-tahun",
        serviceName: "Perpanjangan 1 Tahun",
        samsatId: formData.samsatAsalId || resolveSamsatId(formData.wilayahSamsatAsal),
        samsatName: formData.wilayahSamsatAsal,
        metodeLayanan: formData.metodeLayanan,
        antarJemputMode: resolvedOps.mode,
        biayaJasa: jasaAmount,
        biayaPengurusanKhusus: isKhusus ? effectiveJasa : undefined,
        biayaSamsat: samsatCostTotal,
        biayaAntarJemput: courierFee,
        biayaLainnya: combinedBiayaLainnya,
        ...(orderNjkbNumeric > 0 ? { njkb: orderNjkbNumeric } : {}),
        ...(adHocBiayaLainnya > 0 && adHocKeterangan ? { keteranganBiayaLainnya: adHocKeterangan } : {}),
        bbnkb: genApplied.integrated.snapshotValues.bbnkb,
        opsenBbnkb: genApplied.integrated.snapshotValues.opsenBbnkb,
        pkb: r4PkbOnly + r4Result.totalDendaPkb,
        swdkllj: genApplied.integrated.snapshotValues.swdkllj,
        ...(genApplied.integrated.snapshotValues.opsenPkb > 0
          ? { opsenPkb: genApplied.integrated.snapshotValues.opsenPkb }
          : {}),
        penerbitanStnk: genApplied.integrated.snapshotValues.penerbitanStnk,
        penerbitanTnkb: genApplied.integrated.snapshotValues.penerbitanTnkb,
        dendaSwdkllj: r4Result.totalDendaSwdkllj,
        totalEstimasi: grandTotal,
        breakdown: finalR4Breakdown,
        generalCostVariables: genApplied.integrated.snapshot,
        createdAt: new Date().toISOString(),
      };

      return {
        biayaJasa: jasaAmount,
        biayaSamsat: samsatCostTotal,
        biayaAntarJemput: courierFee,
        biayaLainnya: combinedBiayaLainnya,
        adHocBiayaLainnya,
        subtotalLayanan: r4Result.totalAdminDanJasa + r4Result.totalInsidental + courierFee + combinedBiayaLainnya + totalSamsatComponents,
        pkb: snapshot.pkb,
        opsenPkb: genApplied.integrated.snapshotValues.opsenPkb,
        swdkllj: snapshot.swdkllj,
        dendaSwdkllj: r4Result.totalDendaSwdkllj,
        total: grandTotal,
        breakdown: finalR4Breakdown,
        snapshot,
        hasUnconfiguredServiceFee: hasMissingServiceConfig,
        hasUnconfiguredTariff: hasMissingServiceConfig || samsatUnconfiguredNames.length > 0,
        unconfiguredItems: combinedUnconfiguredItems,
        completenessStatus: hasMissingServiceConfig
          ? "UNCONFIGURED"
          : samsatUnconfiguredNames.length > 0
            ? "PARTIAL_ESTIMATE"
            : "COMPLETE",
        isR4Annual: true,
        r4Result,
        r4Template: template,
        isR2Annual: false,
        r2Result: undefined as EstimationResult | undefined,
        r2Template: undefined as EstimationTemplateConfig | undefined,
        isExtendedEstimation: false,
        extResult: undefined as EstimationResult | undefined,
        extTemplate: undefined as EstimationTemplateConfig | undefined,
        courierFee,
        samsatComponentItems,
        totalSamsatComponents,
        kustomItems,
        totalKustomFees,
      };
    }

    if (isR2Annual) {
      const baseTemplate = estimationStore.getTemplate("template-pajak-tahunan-r2") || DEFAULT_R2_ANNUAL_TEMPLATE;
      const standardBaseline = dynStandard?.biayaJasaR2 ?? getStandardJasa(formData.layanan, "Motor");
      const resolvedFee = cfg
        ? resolveServiceFee({
            serviceName: formData.layanan,
            vehicleType: "Motor",
            samsatName: formData.wilayahSamsatAsal,
            feeConfig: cfg,
            templateBiayaJasa: baseTemplate.biayaJasa,
            standardBaselineJasa: standardBaseline,
          })
        : { effectiveJasa: 0, source: "INACTIVE" as const, isActive: false };
      const effectiveJasa = resolvedFee.effectiveJasa;
      const isKhusus = resolvedFee.source === "SPECIAL_SERVICE";
      const template = syncEstimationTemplateWithServiceFee({
        template: baseTemplate,
        resolvedBiayaJasa: resolvedFee.effectiveJasa,
        isJasaActive: resolvedFee.isActive,
        isKhusus,
        tipeKendaraan: "Motor",
        opsenPkbCfg: opsenCfg,
        explicitOpsenEnabled: isOpsenEnabled,
        addMissingJasaComponent: true,
      });

      const asalOfficeObj = samsatsSnapshot.find((s) => s.id === formData.samsatAsalId);
      const tujuanOfficeObj = samsatsSnapshot.find((s) => s.id === formData.samsatTujuanId);
      const targetProvForRule = tujuanOfficeObj?.nama_provinsi || asalOfficeObj?.nama_provinsi;
      const targetR2Office = tujuanOfficeObj || asalOfficeObj;
      const approvedR2Rule = getApprovedRegionalRule({
        kodeProvinsi: targetR2Office?.kode_kabupaten_kota
          ? String(targetR2Office.kode_kabupaten_kota).split(".")[0]
          : undefined,
        namaProvinsi: targetProvForRule,
        samsatId: tujuanOfficeObj?.id || asalOfficeObj?.id,
        vehicleType: "Motor",
        serviceSlug: resolveServiceId(formData.layanan),
      });

      const estimationInput: EstimationInput = {
        pkbDasar: pkb,
        njkb: orderNjkbNumeric > 0 ? orderNjkbNumeric : undefined,
        tanggalJatuhTempo: formData.pkbBerlakuSd || "",
        tanggalBerlakuStnk: formData.masaBerlakuStnk || undefined,
        tanggalEstimasi: getWibTodayString(),
        programSamsat: effectiveOrderProgramSamsat,
        freeBbn: resolveOrderDefaultFreeBbn(approvedR2Rule),
        manualValues: {},
        generalVariableOverrides: orderGeneralVariableOverrides,
        wilayahAsal: formData.wilayahSamsatAsal,
        wilayahTujuan: formData.wilayahSamsatTujuan,
        provinsiAsal: asalOfficeObj?.nama_provinsi,
        provinsiTujuan: tujuanOfficeObj?.nama_provinsi,
        approvedRegionalRule: approvedR2Rule,
      };

      const {
        result: r2Result,
        pkbOnly: r2PkbOnly,
        opsenOnly: r2OpsenOnly,
      } = runUnifiedTemplateEstimation({ input: estimationInput, syncedTemplate: template });

      const breakdown = buildOrderEstimationBreakdownItems(r2Result, template, false);

      if (isAntarJemput && courierFee > 0) {
        breakdown.push({
          itemId: "fee-antar-jemput",
          code: "OPS-ANTARJEMPUT",
          name: `Layanan Kurir (${resolvedOps.mode})`,
          amount: courierFee,
          category: "Operasional",
          source: "Operasional",
          isRequired: false,
        });
      }

      samsatComponentItems.forEach((sci) => breakdown.push(sci));
      kustomItems.forEach((ki) => breakdown.push(ki));
      if (adHocBiayaLainnyaItem) breakdown.push(adHocBiayaLainnyaItem);

      const adminSamsatAmountR2 = r2Result.items
        .filter((i) => i.category === "ADMIN" && i.includesInTotal !== false)
        .reduce((sum, i) => sum + i.amount, 0);
      const jasaAmount = r2Result.items.find((i) => i.id === "jasa")?.amount ?? (resolvedFee.isActive ? effectiveJasa : 0);
      const r2RawEngineTotal = r2Result.items
        .filter((i) => i.includesInTotal !== false)
        .reduce((sum, i) => sum + i.amount, 0);
      const baseSamsatCostTotalR2 = r2Result.totalPkb + r2Result.totalDendaPkb + r2Result.totalSwdkllj + r2Result.totalDendaSwdkllj + adminSamsatAmountR2 + r2Result.totalInsidental + totalSamsatComponents;
      const baseGrandTotalR2 = r2RawEngineTotal + courierFee + combinedBiayaLainnya + totalSamsatComponents;

      const genAppliedR2 = applyGeneralVariablesToBranch({
        baseBreakdown: breakdown,
        baseTemplate: template,
        baseSamsatTotal: baseSamsatCostTotalR2,
        baseGrandTotal: baseGrandTotalR2,
        basePkbTotalForGeneral: r2PkbOnly,
        calculatedOpsenForGeneral: r2OpsenOnly > 0 ? r2OpsenOnly : null,
        applySuppressedFilter: true,
      });
      const samsatCostTotalR2 = genAppliedR2.samsatTotal;
      const grandTotal = genAppliedR2.grandTotal;
      const finalR2Breakdown = genAppliedR2.breakdown;

      const snapshot: any = {
        serviceId: "perpanjangan-1-tahun",
        serviceName: "Perpanjangan 1 Tahun",
        samsatId: formData.samsatAsalId || resolveSamsatId(formData.wilayahSamsatAsal),
        samsatName: formData.wilayahSamsatAsal,
        metodeLayanan: formData.metodeLayanan,
        antarJemputMode: resolvedOps.mode,
        biayaJasa: jasaAmount,
        biayaPengurusanKhusus: isKhusus ? effectiveJasa : undefined,
        biayaSamsat: samsatCostTotalR2,
        biayaAntarJemput: courierFee,
        biayaLainnya: combinedBiayaLainnya,
        ...(orderNjkbNumeric > 0 ? { njkb: orderNjkbNumeric } : {}),
        ...(adHocBiayaLainnya > 0 && adHocKeterangan ? { keteranganBiayaLainnya: adHocKeterangan } : {}),
        bbnkb: genAppliedR2.integrated.snapshotValues.bbnkb,
        opsenBbnkb: genAppliedR2.integrated.snapshotValues.opsenBbnkb,
        pkb: r2PkbOnly + r2Result.totalDendaPkb,
        swdkllj: genAppliedR2.integrated.snapshotValues.swdkllj,
        ...(genAppliedR2.integrated.snapshotValues.opsenPkb > 0
          ? { opsenPkb: genAppliedR2.integrated.snapshotValues.opsenPkb }
          : {}),
        penerbitanStnk: genAppliedR2.integrated.snapshotValues.penerbitanStnk,
        penerbitanTnkb: genAppliedR2.integrated.snapshotValues.penerbitanTnkb,
        dendaSwdkllj: r2Result.totalDendaSwdkllj,
        totalEstimasi: grandTotal,
        breakdown: finalR2Breakdown,
        generalCostVariables: genAppliedR2.integrated.snapshot,
        createdAt: new Date().toISOString(),
      };

      return {
        biayaJasa: jasaAmount,
        biayaSamsat: samsatCostTotalR2,
        biayaAntarJemput: courierFee,
        biayaLainnya: combinedBiayaLainnya,
        adHocBiayaLainnya,
        subtotalLayanan: r2Result.totalAdminDanJasa + r2Result.totalInsidental + courierFee + combinedBiayaLainnya + totalSamsatComponents,
        pkb: snapshot.pkb,
        opsenPkb: genAppliedR2.integrated.snapshotValues.opsenPkb,
        swdkllj: snapshot.swdkllj,
        dendaSwdkllj: r2Result.totalDendaSwdkllj,
        total: grandTotal,
        breakdown: finalR2Breakdown,
        snapshot,
        hasUnconfiguredServiceFee: hasMissingServiceConfig,
        hasUnconfiguredTariff: hasMissingServiceConfig || samsatUnconfiguredNames.length > 0,
        unconfiguredItems: combinedUnconfiguredItems,
        completenessStatus: hasMissingServiceConfig
          ? "UNCONFIGURED"
          : samsatUnconfiguredNames.length > 0
            ? "PARTIAL_ESTIMATE"
            : "COMPLETE",
        isR4Annual: false,
        r4Result: undefined as EstimationResult | undefined,
        r4Template: undefined as EstimationTemplateConfig | undefined,
        isR2Annual: true,
        r2Result,
        r2Template: template,
        isExtendedEstimation: false,
        extResult: undefined as EstimationResult | undefined,
        extTemplate: undefined as EstimationTemplateConfig | undefined,
        courierFee,
        samsatComponentItems,
        totalSamsatComponents,
        kustomItems,
        totalKustomFees,
      };
    }

    const extTemplateId = resolveEstimationTemplateId(formData.layanan, formData.jenisKendaraan);
    const isExtendedEstimation = Boolean(
      extTemplateId &&
      !isR4Annual &&
      !isR2Annual
    );

    if (isExtendedEstimation && extTemplateId) {
      const baseTemplate = estimationStore.getTemplate(extTemplateId);
      const vehicleType: "Mobil" | "Motor" = formData.jenisKendaraan === "Motor" ? "Motor" : "Mobil";
      const standardBaseline =
        vehicleType === "Motor"
          ? (dynStandard?.biayaJasaR2 ?? getStandardJasa(formData.layanan, vehicleType))
          : (dynStandard?.biayaJasaR4 ?? getStandardJasa(formData.layanan, vehicleType));
      const resolvedFee = cfg
        ? resolveServiceFee({
            serviceName: formData.layanan,
            vehicleType,
            samsatName: formData.wilayahSamsatAsal,
            feeConfig: cfg,
            templateBiayaJasa: baseTemplate.biayaJasa,
            standardBaselineJasa: standardBaseline,
          })
        : { effectiveJasa: 0, source: "INACTIVE" as const, isActive: false };
      const effectiveJasa = resolvedFee.effectiveJasa;
      const isKhusus = resolvedFee.source === "SPECIAL_SERVICE";
      const template = syncEstimationTemplateWithServiceFee({
        template: baseTemplate,
        resolvedBiayaJasa: resolvedFee.effectiveJasa,
        isJasaActive: resolvedFee.isActive,
        isKhusus,
        tipeKendaraan: vehicleType,
        opsenPkbCfg: opsenCfg,
        explicitOpsenEnabled: isOpsenEnabled,
        addMissingJasaComponent: true,
      });

      const asalOfficeExt = samsatsSnapshot.find((s) => s.id === formData.samsatAsalId);
      const tujuanOfficeExt = samsatsSnapshot.find((s) => s.id === formData.samsatTujuanId);
      const targetExtOffice = tujuanOfficeExt || asalOfficeExt;
      const approvedExtRule = getApprovedRegionalRule({
        kodeProvinsi: targetExtOffice?.kode_kabupaten_kota
          ? String(targetExtOffice.kode_kabupaten_kota).split(".")[0]
          : undefined,
        namaProvinsi: tujuanOfficeExt?.nama_provinsi || asalOfficeExt?.nama_provinsi,
        samsatId: tujuanOfficeExt?.id || asalOfficeExt?.id,
        vehicleType,
        serviceSlug: resolveServiceId(formData.layanan),
      });

      const estimationInput: EstimationInput = {
        pkbDasar: pkb,
        njkb: orderNjkbNumeric > 0 ? orderNjkbNumeric : undefined,
        tanggalJatuhTempo: formData.pkbBerlakuSd || "",
        tanggalBerlakuStnk: formData.masaBerlakuStnk || undefined,
        tanggalEstimasi: getWibTodayString(),
        programSamsat: effectiveOrderProgramSamsat,
        manualValues: {},
        generalVariableOverrides: orderGeneralVariableOverrides,
        freeBbn: resolveOrderDefaultFreeBbn(approvedExtRule),
        wilayahAsal: formData.wilayahSamsatAsal,
        wilayahTujuan: formData.wilayahSamsatTujuan,
        provinsiAsal: asalOfficeExt?.nama_provinsi,
        provinsiTujuan: tujuanOfficeExt?.nama_provinsi,
        approvedRegionalRule: approvedExtRule,
      };

      const {
        result: extResult,
        pkbOnly: extPkbOnly,
        opsenOnly: extOpsenOnly,
      } = runUnifiedTemplateEstimation({ input: estimationInput, syncedTemplate: template });

      const breakdown = buildOrderEstimationBreakdownItems(extResult, template, true);

      if (isAntarJemput && courierFee > 0) {
        breakdown.push({
          itemId: "fee-antar-jemput",
          code: "OPS-ANTARJEMPUT",
          name: `Layanan Kurir (${resolvedOps.mode})`,
          amount: courierFee,
          category: "Operasional",
          source: "Operasional",
          isRequired: false,
        });
      }

      samsatComponentItems.forEach((sci) => breakdown.push(sci));
      kustomItems.forEach((ki) => breakdown.push(ki));
      if (adHocBiayaLainnyaItem) breakdown.push(adHocBiayaLainnyaItem);

      const jasaAmount = extResult.items.find((i) => i.category === "JASA")?.amount ?? (resolvedFee.isActive ? effectiveJasa : 0);
      const prosesAmount = extResult.items
        .filter(
          (i) =>
            (i.category === "ADMIN" || i.category === "PROSES" || i.category === "BBN") &&
            i.includesInTotal !== false
        )
        .reduce((sum, i) => sum + i.amount, 0);

      const extRawEngineTotal = extResult.items
        .filter((i) => i.includesInTotal !== false)
        .reduce((sum, i) => sum + i.amount, 0);
      const baseSamsatCostTotalExt = extResult.totalPkb + extResult.totalDendaPkb + extResult.totalSwdkllj + extResult.totalDendaSwdkllj + prosesAmount + extResult.totalInsidental + totalSamsatComponents;
      const baseGrandTotalExt = extRawEngineTotal + courierFee + combinedBiayaLainnya + totalSamsatComponents;

      const genAppliedExt = applyGeneralVariablesToBranch({
        baseBreakdown: breakdown,
        baseTemplate: template,
        baseSamsatTotal: baseSamsatCostTotalExt,
        baseGrandTotal: baseGrandTotalExt,
        basePkbTotalForGeneral: extPkbOnly,
        calculatedOpsenForGeneral: extOpsenOnly > 0 ? extOpsenOnly : null,
        applySuppressedFilter: true,
      });
      const samsatCostTotalExt = genAppliedExt.samsatTotal;
      const grandTotal = genAppliedExt.grandTotal;
      const finalExtBreakdown = genAppliedExt.breakdown;

      const snapshot: any = {
        serviceId: resolveServiceId(formData.layanan),
        serviceName: formData.layanan,
        samsatId: formData.samsatAsalId || resolveSamsatId(formData.wilayahSamsatAsal),
        samsatName: formData.wilayahSamsatAsal,
        metodeLayanan: formData.metodeLayanan,
        antarJemputMode: resolvedOps.mode,
        biayaJasa: jasaAmount,
        biayaPengurusanKhusus: isKhusus ? effectiveJasa : undefined,
        biayaSamsat: samsatCostTotalExt,
        biayaAntarJemput: courierFee,
        biayaLainnya: combinedBiayaLainnya,
        ...(orderNjkbNumeric > 0 ? { njkb: orderNjkbNumeric } : {}),
        ...(adHocBiayaLainnya > 0 && adHocKeterangan ? { keteranganBiayaLainnya: adHocKeterangan } : {}),
        bbnkb: genAppliedExt.integrated.snapshotValues.bbnkb,
        opsenBbnkb: genAppliedExt.integrated.snapshotValues.opsenBbnkb,
        pkb: extPkbOnly + extResult.totalDendaPkb,
        swdkllj: genAppliedExt.integrated.snapshotValues.swdkllj,
        ...(genAppliedExt.integrated.snapshotValues.opsenPkb > 0
          ? { opsenPkb: genAppliedExt.integrated.snapshotValues.opsenPkb }
          : {}),
        penerbitanStnk: genAppliedExt.integrated.snapshotValues.penerbitanStnk,
        penerbitanTnkb: genAppliedExt.integrated.snapshotValues.penerbitanTnkb,
        dendaSwdkllj: extResult.totalDendaSwdkllj,
        totalEstimasi: grandTotal,
        breakdown: finalExtBreakdown,
        generalCostVariables: genAppliedExt.integrated.snapshot,
        createdAt: new Date().toISOString(),
      };

      return {
        biayaJasa: jasaAmount,
        biayaSamsat: samsatCostTotalExt,
        biayaAntarJemput: courierFee,
        biayaLainnya: combinedBiayaLainnya,
        adHocBiayaLainnya,
        subtotalLayanan: extResult.totalAdminDanJasa + extResult.totalInsidental + courierFee + combinedBiayaLainnya + totalSamsatComponents,
        pkb: snapshot.pkb,
        opsenPkb: genAppliedExt.integrated.snapshotValues.opsenPkb,
        swdkllj: snapshot.swdkllj,
        dendaSwdkllj: extResult.totalDendaSwdkllj,
        total: grandTotal,
        breakdown: finalExtBreakdown,
        snapshot,
        hasUnconfiguredServiceFee: hasMissingServiceConfig,
        hasUnconfiguredTariff: hasMissingServiceConfig || samsatUnconfiguredNames.length > 0,
        unconfiguredItems: combinedUnconfiguredItems,
        completenessStatus: hasMissingServiceConfig
          ? "UNCONFIGURED"
          : samsatUnconfiguredNames.length > 0
            ? "PARTIAL_ESTIMATE"
            : "COMPLETE",
        isR4Annual: false,
        r4Result: undefined as EstimationResult | undefined,
        r4Template: undefined as EstimationTemplateConfig | undefined,
        isR2Annual: false,
        r2Result: undefined as EstimationResult | undefined,
        r2Template: undefined as EstimationTemplateConfig | undefined,
        isExtendedEstimation: true,
        extResult,
        extTemplate: template,
        courierFee,
        samsatComponentItems,
        totalSamsatComponents,
        kustomItems,
        totalKustomFees,
      };
    }

    if (!cfg) {
      const subtotalUnconfigured = adHocBiayaLainnya + totalSamsatComponents;
      const baseTotalUnconfigured = subtotalUnconfigured + dendaSwdkllj;
      const baseUnconfiguredBreakdown = [
        ...samsatComponentItems,
        ...(adHocBiayaLainnyaItem ? [adHocBiayaLainnyaItem] : []),
      ];
      const genAppliedUncfg = applyGeneralVariablesToBranch({
        baseBreakdown: baseUnconfiguredBreakdown,
        baseTemplate: syncedGeneralTemplate,
        baseSamsatTotal: totalSamsatComponents,
        baseGrandTotal: baseTotalUnconfigured,
        basePkbTotalForGeneral: pkb,
      });
      const unconfiguredBreakdown = genAppliedUncfg.breakdown;
      const totalUnconfigured = genAppliedUncfg.grandTotal;
      return {
        biayaJasa: 0,
        biayaSamsat: genAppliedUncfg.samsatTotal,
        biayaAntarJemput: 0,
        biayaLainnya: adHocBiayaLainnya,
        adHocBiayaLainnya,
        subtotalLayanan: subtotalUnconfigured,
        pkb: genAppliedUncfg.integrated.snapshotValues.pkb,
        swdkllj: genAppliedUncfg.integrated.snapshotValues.swdkllj,
        dendaSwdkllj,
        total: totalUnconfigured,
        breakdown: unconfiguredBreakdown,
        snapshot: {
          serviceId: resolveServiceId(formData.layanan),
          serviceName: formData.layanan,
          samsatId: formData.samsatAsalId || resolveSamsatId(formData.wilayahSamsatAsal),
          samsatName: formData.wilayahSamsatAsal,
          metodeLayanan: formData.metodeLayanan,
          biayaJasa: 0,
          biayaSamsat: genAppliedUncfg.samsatTotal,
          biayaAntarJemput: 0,
          biayaLainnya: adHocBiayaLainnya,
          ...(adHocBiayaLainnya > 0 && adHocKeterangan ? { keteranganBiayaLainnya: adHocKeterangan } : {}),
          bbnkb: genAppliedUncfg.integrated.snapshotValues.bbnkb,
          opsenBbnkb: genAppliedUncfg.integrated.snapshotValues.opsenBbnkb,
          pkb: genAppliedUncfg.integrated.snapshotValues.pkb,
          swdkllj: genAppliedUncfg.integrated.snapshotValues.swdkllj,
          ...(genAppliedUncfg.integrated.snapshotValues.opsenPkb > 0
            ? { opsenPkb: genAppliedUncfg.integrated.snapshotValues.opsenPkb }
            : {}),
          penerbitanStnk: genAppliedUncfg.integrated.snapshotValues.penerbitanStnk,
          penerbitanTnkb: genAppliedUncfg.integrated.snapshotValues.penerbitanTnkb,
          dendaSwdkllj,
          totalEstimasi: totalUnconfigured,
          breakdown: unconfiguredBreakdown,
          generalCostVariables: genAppliedUncfg.integrated.snapshot,
          hasUnconfiguredTariff: true,
          unconfiguredItems: combinedUnconfiguredItems,
          completenessStatus: "PARTIAL_ESTIMATE",
          createdAt: new Date().toISOString(),
        },
        hasUnconfiguredServiceFee: true,
        hasUnconfiguredTariff: true,
        unconfiguredItems: combinedUnconfiguredItems,
        completenessStatus: "UNCONFIGURED",
        isR4Annual: false,
        r4Result: undefined as EstimationResult | undefined,
        r4Template: undefined as EstimationTemplateConfig | undefined,
        isR2Annual: false,
        r2Result: undefined as EstimationResult | undefined,
        r2Template: undefined as EstimationTemplateConfig | undefined,
        isExtendedEstimation: false,
        extResult: undefined as EstimationResult | undefined,
        extTemplate: undefined as EstimationTemplateConfig | undefined,
        courierFee: 0,
        samsatComponentItems,
        totalSamsatComponents,
        kustomItems,
        totalKustomFees,
      };
    }

    const fallbackOpsenInput = generalOpsenEnabledEffective
      ? (hasExplicitManualOverride(generalCostFields.opsenPkb)
          ? generalCostFields.opsenPkb.effectiveAmount
          : (opsenCfg?.isGeneralNominalConfigured ? resolvedOpsenNominal : 0))
      : 0;
    const fallbackSwdklljInput = hasExplicitManualOverride(generalCostFields.swdkllj)
      ? generalCostFields.swdkllj.effectiveAmount
      : 0;
    const snapshot = pricingStore.calculateOrderCost({
      serviceName: formData.layanan,
      samsatId: formData.samsatAsalId || undefined,
      wilayahSamsat: formData.wilayahSamsatAsal,
      samsatTujuanId: isMutasiService ? (formData.samsatTujuanId || undefined) : undefined,
      wilayahSamsatTujuan: isMutasiService ? formData.wilayahSamsatTujuan : undefined,
      metodeLayanan: formData.metodeLayanan,
      antarJemputMode: formData.antarJemputMode,
      vehicleType: currentVehicleType,
      tipeJasa: "Lengkap",
      pkb,
      opsenPkb: fallbackOpsenInput,
      swdkllj: fallbackSwdklljInput,
      dendaSwdkllj,
    });

    const masterKustomFromSnapshot = (snapshot.breakdown || [])
      .filter(
        (item: any) =>
          item?.includesInTotal !== false &&
          (item?.code === "BIAYA-LAIN" || String(item?.itemId || "").startsWith("bl-"))
      )
      .reduce((sum: number, item: any) => sum + (Number(item?.amount) || 0), 0);
    const rawMergedBreakdown = adHocBiayaLainnyaItem
      ? [...snapshot.breakdown, adHocBiayaLainnyaItem]
      : snapshot.breakdown;
    const baseTotalWithAdHoc = snapshot.totalEstimasi + adHocBiayaLainnya;
    const fallbackCombinedBiayaLainnya = masterKustomFromSnapshot + adHocBiayaLainnya;

    const genAppliedFallback = applyGeneralVariablesToBranch({
      baseBreakdown: rawMergedBreakdown,
      baseTemplate: syncedGeneralTemplate,
      baseSamsatTotal: snapshot.biayaSamsat,
      baseGrandTotal: baseTotalWithAdHoc,
      basePkbTotalForGeneral: snapshot.pkb,
      calculatedOpsenForGeneral: snapshot.opsenPkb && snapshot.opsenPkb > 0 ? snapshot.opsenPkb : null,
      applySuppressedFilter: true,
    });
    const mergedBreakdown = genAppliedFallback.breakdown;
    const totalWithAdHoc = genAppliedFallback.grandTotal;
    const enrichedSnapshot: any = {
      ...snapshot,
      biayaSamsat: genAppliedFallback.samsatTotal,
      biayaLainnya: fallbackCombinedBiayaLainnya,
      ...(adHocBiayaLainnya > 0 && adHocKeterangan ? { keteranganBiayaLainnya: adHocKeterangan } : {}),
      bbnkb: genAppliedFallback.integrated.snapshotValues.bbnkb,
      opsenBbnkb: genAppliedFallback.integrated.snapshotValues.opsenBbnkb,
      pkb: genAppliedFallback.integrated.snapshotValues.pkb,
      swdkllj: genAppliedFallback.integrated.snapshotValues.swdkllj,
      ...(genAppliedFallback.integrated.snapshotValues.opsenPkb > 0
        ? { opsenPkb: genAppliedFallback.integrated.snapshotValues.opsenPkb }
        : {}),
      penerbitanStnk: genAppliedFallback.integrated.snapshotValues.penerbitanStnk,
      penerbitanTnkb: genAppliedFallback.integrated.snapshotValues.penerbitanTnkb,
      breakdown: mergedBreakdown,
      generalCostVariables: genAppliedFallback.integrated.snapshot,
      totalEstimasi: totalWithAdHoc,
    };

    const subtotalLayanan = snapshot.biayaJasa + snapshot.biayaAntarJemput + fallbackCombinedBiayaLainnya;

    return {
      biayaJasa: snapshot.biayaJasa,
      biayaSamsat: genAppliedFallback.samsatTotal,
      biayaAntarJemput: snapshot.biayaAntarJemput,
      biayaLainnya: fallbackCombinedBiayaLainnya,
      adHocBiayaLainnya,
      subtotalLayanan,
      pkb: enrichedSnapshot.pkb,
      opsenPkb: genAppliedFallback.integrated.snapshotValues.opsenPkb,
      swdkllj: enrichedSnapshot.swdkllj,
      dendaSwdkllj: snapshot.dendaSwdkllj,
      total: totalWithAdHoc,
      breakdown: mergedBreakdown,
      snapshot: enrichedSnapshot,
      hasUnconfiguredTariff: Boolean(snapshot.hasUnconfiguredTariff || snapshot.completenessStatus === "PARTIAL_ESTIMATE"),
      unconfiguredItems: snapshot.unconfiguredItems || [],
      completenessStatus: snapshot.completenessStatus,
      isR4Annual: false,
      r4Result: undefined as EstimationResult | undefined,
      r4Template: undefined as EstimationTemplateConfig | undefined,
      isR2Annual: false,
      r2Result: undefined as EstimationResult | undefined,
      r2Template: undefined as EstimationTemplateConfig | undefined,
      isExtendedEstimation: false,
      extResult: undefined as EstimationResult | undefined,
      extTemplate: undefined as EstimationTemplateConfig | undefined,
      courierFee,
      samsatComponentItems,
      totalSamsatComponents,
      kustomItems,
      totalKustomFees,
    };
  };

  const cost = calculateCost();

  // Copy to clipboard
  const handleCopy = (text: string, type: "bank" = "bank") => {
    navigator.clipboard.writeText(text);
    if (type === "bank") {
      setCopiedBank(true);
      setTimeout(() => setCopiedBank(false), 2000);
    }
    toast.success("Tersalin ke clipboard!");
  };

  const handleReset = () => {
    setCurrentStep(1);
    setIsSameAsCustomer(false);
    setPlatePrefix(operationalDefaults.defaultPlatePrefix);
    setPlateNumber("");
    setPlateSuffix("");
    setFormData({
      customer: "",
      namaPemilik: "",
      nomorHP: "",
      kepemilikanKendaraan: "Pribadi",
      layanan: "",
      serviceId: "",
      metodeLayanan: "Antar Jemput",
      antarJemputMode: "Antar & Jemput",
      jenisKendaraan: "Mobil",
      tahunKendaraan: new Date().getFullYear().toString(),
      wilayahSamsatAsal: operationalDefaults.defaultSamsatWilayah,
      samsatAsalId: operationalDefaults.defaultSamsatId,
      wilayahSamsatTujuan: "",
      samsatTujuanId: "",
      pkbBerlakuSd: "",
      masaBerlakuStnk: "",
      njkb: "",
      tahunPajak: "",
      bulanPajak: "",
      biayaLainnya: "",
      keteranganBiayaLainnya: "",
      tipePembayaran: "Bayar di Akhir",
      metodePembayaran: "",
      paymentMethodId: "",
      nominalDibayarAwal: "",
      jemputKota: operationalDefaults.defaultSamsatWilayah,
      jemputKecamatan: "",
      jemputKelurahan: "",
      jemputDetail: "",
      jemputRtRw: "",
      jemputNomor: "",
      jemputLandmark: "",
      jemputMapsUrl: "",
      antarKota: operationalDefaults.defaultSamsatWilayah,
      antarKecamatan: "",
      antarKelurahan: "",
      antarDetail: "",
      antarRtRw: "",
      antarNomor: "",
      antarLandmark: "",
      antarMapsUrl: "",
    });
    setIsSameAddress(true);
    const defaultResetRules = resolveGeneralCostRulesForVehicle({
      vehicleType: "Mobil",
      template: null,
      hasExplicitPkbInput: false,
      calculatedPkbAmount: null,
    });
    setGeneralCostPersistence(
      resetAllGeneralCostPersistenceState({
        vehicleType: "Mobil",
        serviceKey: "",
        rules: defaultResetRules,
      })
    );
    setPkbDateDisplay("");
    setStnkDateDisplay("");
    setShowOptionalBiayaLainnya(false);
    setStep1Errors({});
    setStep2Errors({});
    setSubmitError(null);
    setShowCreateConfirm(false);
    idempotencyKeyRef.current = null;
    idempotencySignatureRef.current = null;
  };

  // Step 1 Validation Helper
  const validateStep1Fields = (): { isValid: boolean; errors: Record<string, string>; firstKey?: string } => {
    const errors: Record<string, string> = {};

    if (!formData.customer.trim()) {
      errors.customer = "Nama Customer wajib diisi!";
    }
    if (!formData.nomorHP.trim()) {
      errors.nomorHP = "Nomor Telepon wajib diisi!";
    } else if (formData.nomorHP.length < 9) {
      errors.nomorHP = "Nomor Telepon minimal terdiri dari 9 digit angka!";
    }

    if (!formData.layanan) {
      errors.layanan = "Silakan pilih jenis pengurusan terlebih dahulu!";
    }
    if (!plateNumber.trim()) {
      errors.plateNumber = "Nomor polisi kendaraan wajib diisi!";
    }
    if (requiresSamsatTujuan && !formData.wilayahSamsatTujuan) {
      errors.wilayahSamsatTujuan = "Wilayah Samsat Tujuan wajib dipilih untuk layanan yang memerlukan tujuan!";
    }
    if (
      formData.metodeLayanan === "Antar Jemput" &&
      (formData.antarJemputMode === "Antar & Jemput" || formData.antarJemputMode === "Jemput Saja") &&
      !formData.jemputDetail.trim()
    ) {
      errors.jemputDetail = "Detail alamat penjemputan dokumen wajib diisi untuk layanan ini!";
    }
    if (showPkbDateInForm) {
      if (!pkbDateDisplay.trim() && (!formData.pkbBerlakuSd || !formData.pkbBerlakuSd.trim())) {
        errors.pkbBerlakuSd = "Masa Berlaku PKB S/D wajib diisi!";
      } else {
        const pkbCandidate = pkbDateDisplay.trim() || formData.pkbBerlakuSd;
        if (!parseDisplayDateToIso(pkbCandidate)) {
          errors.pkbBerlakuSd = "Format tanggal Masa Berlaku PKB S/D harus dd/mm/yyyy dan valid!";
        }
      }
    }
    if (showStnkDateInForm) {
      if (stnkDateDisplay.trim()) {
        if (!parseDisplayDateToIso(stnkDateDisplay)) {
          errors.masaBerlakuStnk = "Format tanggal Masa Berlaku STNK harus dd/mm/yyyy dan valid!";
        }
      } else if (formData.masaBerlakuStnk && !parseDisplayDateToIso(formData.masaBerlakuStnk)) {
        errors.masaBerlakuStnk = "Format tanggal Masa Berlaku STNK tidak valid!";
      }
    }
    if (pricingError) {
      errors.layanan = `Data tarif gagal dimuat (${pricingError}). Klik muat ulang terlebih dahulu.`;
    } else if (formData.layanan && !currentConfig) {
      errors.layanan = `Tarif Biaya Layanan "${formData.layanan}" di Samsat ${formData.wilayahSamsatAsal || "terpilih"} belum dikonfigurasi di Master Data.`;
    }
    const optionalOtherValidation = resolveOptionalOtherCost({
      isExpanded: showOptionalBiayaLainnya,
      rawAmount: formData.biayaLainnya,
      rawDescription: formData.keteranganBiayaLainnya,
    });
    if (!optionalOtherValidation.valid && optionalOtherValidation.error) {
      errors.biayaLainnya = optionalOtherValidation.error;
    }

    const keys = Object.keys(errors);
    return {
      isValid: keys.length === 0,
      errors,
      firstKey: keys[0],
    };
  };

  const focusAndScrollToError = (fieldKey: string) => {
    const el = document.getElementById(`field-${fieldKey}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      const inputEl = el.querySelector("input, select, textarea") || el;
      if (inputEl && typeof (inputEl as any).focus === "function") {
        (inputEl as any).focus();
      }
    }
  };

  // Step 1 Validation
  const handleNextStep1 = () => {
    const validation = validateStep1Fields();

    if (!validation.isValid) {
      setStep1Errors(validation.errors);
      toast.error(validation.errors[validation.firstKey!] || "Lengkapi data yang wajib diisi terlebih dahulu.");
      focusAndScrollToError(validation.firstKey!);
      return;
    }

    setStep1Errors({});
    setCurrentStep(2);
  };

  const validateOrderForSubmission = (): boolean => {
    // Final Validations using consistent Step 1 validation
    const validation = validateStep1Fields();
    if (!validation.isValid) {
      setStep1Errors(validation.errors);
      setCurrentStep(1);
      const firstErrMsg = validation.errors[validation.firstKey!] || "Lengkapi data wajib diisi terlebih dahulu.";
      toast.error(firstErrMsg);
      setTimeout(() => {
        focusAndScrollToError(validation.firstKey!);
      }, 100);
      return false;
    }
    setStep1Errors({});

    if (pricingError || (formData.layanan && !currentConfig)) {
      const msg = pricingError
        ? `Data tarif gagal dimuat (${pricingError}).`
        : `Tarif Biaya Layanan untuk "${formData.layanan}" di Samsat ${formData.wilayahSamsatAsal || "terpilih"} belum dikonfigurasi di Master Data.`;
      setSubmitError(
        classifyActionError({
          statusCode: 400,
          code: "UNCONFIGURED_TARIFF",
          message: msg,
          field: "layanan",
        })
      );
      toast.error(msg);
      return false;
    }

    const nextStep2Errors: { metodePembayaran?: string; nominalDibayarAwal?: string } = {};
    if (formData.tipePembayaran === "Bayar di Awal") {
      if (pmError && activeMethods.length === 0) {
        nextStep2Errors.metodePembayaran = `Gagal memuat metode pembayaran dari server (${pmError}). Muat ulang sebelum menyimpan order.`;
      } else {
        const selectedPmForValidation = formData.paymentMethodId
          ? activeMethods.find((m) => m.id === formData.paymentMethodId)
          : undefined;
        if (!formData.paymentMethodId && !formData.metodePembayaran) {
          nextStep2Errors.metodePembayaran = "Untuk pilihan 'Bayar di Awal', metode pembayaran wajib dipilih.";
        } else if (formData.paymentMethodId && !selectedPmForValidation) {
          nextStep2Errors.metodePembayaran = "Metode pembayaran yang dipilih sudah tidak aktif atau tidak tersedia. Pilih metode aktif lainnya.";
        }
      }
      const rawNominal = formData.nominalDibayarAwal ? formData.nominalDibayarAwal.replace(/[^0-9]/g, "") : "";
      if (!rawNominal) {
        nextStep2Errors.nominalDibayarAwal = "Nominal dibayar di awal wajib diisi.";
      } else {
        const parsed = Number(rawNominal);
        if (isNaN(parsed) || parsed <= 0) {
          nextStep2Errors.nominalDibayarAwal = "Nominal dibayar di awal harus lebih besar dari Rp 0.";
        }
      }
    }

    if (Object.keys(nextStep2Errors).length > 0) {
      setStep2Errors(nextStep2Errors);
      setCurrentStep(2);
      const firstMsg = nextStep2Errors.metodePembayaran || nextStep2Errors.nominalDibayarAwal || "Periksa informasi pembayaran.";
      setSubmitError(
        classifyActionError({
          statusCode: 400,
          code: "VALIDATION_ERROR",
          message: firstMsg,
          field: nextStep2Errors.metodePembayaran ? "metodePembayaran" : "nominalDibayarAwal",
        })
      );
      toast.error(firstMsg);
      return false;
    }
    setStep2Errors({});
    setSubmitError(null);
    return true;
  };

  // Trigger confirmation modal first when clicking "Buat Order" (does NOT submit yet)
  const handleSubmitOrder = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isSubmitting || isSubmittingRef.current) return;
    if (!validateOrderForSubmission()) return;
    setShowCreateConfirm(true);
  };

  // Executes actual order creation only after admin explicitly confirms
  const handleConfirmCreateOrder = async () => {
    if (isSubmitting || isSubmittingRef.current) return;
    if (!validateOrderForSubmission()) {
      setShowCreateConfirm(false);
      return;
    }

    const fullNopol = getCombinedNopol();

    // Lock synchronously to prevent double invocation from event bubbling/rapid clicks
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setShowCreateConfirm(false);

    // Compute payload signature to reuse clientRequestId / X-Idempotency-Key safely on retries
    const submissionSignature = JSON.stringify({
      customer: formData.customer.trim(),
      namaPemilik: formData.namaPemilik.trim(),
      nomorHP: formData.nomorHP.trim(),
      layanan: formData.layanan,
      serviceId: formData.serviceId,
      metodeLayanan: formData.metodeLayanan,
      jenisKendaraan: formData.jenisKendaraan,
      tahunKendaraan: formData.tahunKendaraan,
      nopol: fullNopol,
      samsatAsalId: formData.samsatAsalId,
      samsatTujuanId: requiresSamsatTujuan ? formData.samsatTujuanId : "",
      pkbBerlakuSd: formData.pkbBerlakuSd,
      masaBerlakuStnk: formData.masaBerlakuStnk || "",
      pkbDasar: pkbBasis.pkbDasar,
      tipePembayaran: formData.tipePembayaran,
      metodePembayaran: formData.metodePembayaran,
      nominalDibayarAwal: formData.nominalDibayarAwal,
      jemputDetail: formData.jemputDetail,
      antarDetail: isSameAddress ? formData.jemputDetail : formData.antarDetail,
      generalCostVariables: (cost.snapshot as any)?.generalCostVariables,
      total: cost.total,
    });

    if (!idempotencyKeyRef.current || idempotencySignatureRef.current !== submissionSignature) {
      idempotencyKeyRef.current = `REQ-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      idempotencySignatureRef.current = submissionSignature;
    }

    try {
      const defaultJemputDetail = formData.metodeLayanan === "Datang Langsung" && !formData.jemputDetail.trim()
        ? "Loket Biro Jasa SUN89 (Datang Langsung)"
        : formData.jemputDetail;
      const defaultAntarDetail = formData.metodeLayanan === "Datang Langsung" && !formData.antarDetail.trim()
        ? "Loket Biro Jasa SUN89 (Ambil di Loket)"
        : (formData.antarDetail || defaultJemputDetail);

      const asalSamsatMeta = samsatsSnapshot.find((s) => s.id === formData.samsatAsalId);
      const tujuanSamsatMeta = requiresSamsatTujuan
        ? samsatsSnapshot.find((s) => s.id === formData.samsatTujuanId)
        : undefined;
      const jemputProvinsi =
        pricingStore.findWilayahByName(formData.jemputKota)?.nama_provinsi ||
        asalSamsatMeta?.nama_provinsi ||
        undefined;
      const antarProvinsi = isSameAddress
        ? jemputProvinsi
        : (
            pricingStore.findWilayahByName(formData.antarKota)?.nama_provinsi ||
            tujuanSamsatMeta?.nama_provinsi ||
            asalSamsatMeta?.nama_provinsi ||
            undefined
          );

      const alamatPenjemputan: StructuredAddress = {
        kota: formData.jemputKota,
        kecamatan: formData.jemputKecamatan,
        kelurahan: formData.jemputKelurahan,
        ...(jemputProvinsi ? { provinsi: jemputProvinsi } : {}),
        detail: defaultJemputDetail,
        rtRw: formData.jemputRtRw,
        nomor: formData.jemputNomor,
        landmark: formData.jemputLandmark,
        mapsUrl: formData.jemputMapsUrl || undefined,
      };

      const alamatPengantaran: StructuredAddress = isSameAddress
        ? { ...alamatPenjemputan }
        : {
            kota: formData.antarKota,
            kecamatan: formData.antarKecamatan,
            kelurahan: formData.antarKelurahan,
            ...(antarProvinsi ? { provinsi: antarProvinsi } : {}),
            detail: defaultAntarDetail,
            rtRw: formData.antarRtRw,
            nomor: formData.antarNomor,
            landmark: formData.antarLandmark,
            mapsUrl: formData.antarMapsUrl || undefined,
          };

      // Inisialisasi slot dokumen persyaratan layanan sebagai Belum Diunggah;
      // proses unggah & verifikasi fisik dilakukan di Stage 3 Order Tracking.
      const clientDocuments: Record<string, OrderDocument> = {};
      dynamicDocRequirements.forEach((reqMeta) => {
        clientDocuments[reqMeta.key] = {
          name: "",
          label: reqMeta.cleanName || reqMeta.label,
          status: "Belum Diunggah",
          isOptional: reqMeta.isOptional,
        };
      });

      const isBayarAwal = formData.tipePembayaran === "Bayar di Awal";
      const paymentMethodResolved = isBayarAwal ? formData.metodePembayaran : "";

      const selectedPm = isBayarAwal && formData.paymentMethodId
        ? activeMethods.find((m) => m.id === formData.paymentMethodId)
        : undefined;
      const isCashMethodSelected = selectedPm
        ? isCashPaymentString(selectedPm.bank || selectedPm.nama_metode)
        : isCashPaymentString(paymentMethodResolved);
      const resolvedBankName = isBayarAwal
        ? (selectedPm?.bank || (isCashMethodSelected ? "Tunai" : ""))
        : "";
      const nominalAwal = isBayarAwal ? (parseFloat(formData.nominalDibayarAwal.replace(/[^0-9]/g, "")) || 0) : 0;
      const nowIso = new Date().toISOString();
      const resolvedBiayaLainnya = Number((cost as any).biayaLainnya ?? (cost.snapshot as any)?.biayaLainnya ?? 0);
      const resolvedAdHocLainnya = Number((cost as any).adHocBiayaLainnya ?? 0);
      const resolvedKeteranganLainnya =
        showOptionalBiayaLainnya && resolvedAdHocLainnya > 0 && resolvedBiayaLainnya > 0
          ? formData.keteranganBiayaLainnya.trim()
          : "";

      const createdOrder = await orderStore.addOrderAsync({
        clientRequestId: idempotencyKeyRef.current,
        customer: formData.customer.trim(),
        namaPemilik: formData.namaPemilik.trim() || formData.customer.trim(),
        nomorHP: formData.nomorHP.trim(),
        tanggalMasukBerkas: formData.metodeLayanan === "Datang Langsung" ? nowIso : undefined,
        layanan: formData.layanan,
        serviceId: formData.serviceId || selectedServiceItem?.id,
        samsatAsalId: formData.samsatAsalId || operationalDefaults.defaultSamsatId,
        samsatTujuanId: requiresSamsatTujuan ? (formData.samsatTujuanId || undefined) : undefined,
        metodeLayanan: formData.metodeLayanan,
        costBreakdown: cost.breakdown,
        costSnapshot: cost.snapshot,
        ...((cost.snapshot as any)?.generalCostVariables
          ? { generalCostVariables: (cost.snapshot as any).generalCostVariables }
          : {}),
        kepemilikanKendaraan: formData.kepemilikanKendaraan,
        statusKepemilikan: formData.kepemilikanKendaraan,
        jenisKendaraan: formData.jenisKendaraan,
        tahunKendaraan: formData.tahunKendaraan,
        nopol: fullNopol,
        wilayahSamsatAsal: formData.wilayahSamsatAsal,
        wilayahSamsatTujuan: requiresSamsatTujuan ? (formData.wilayahSamsatTujuan || "") : (formData.wilayahSamsatAsal || ""),
        pkbBerlakuSd: formData.pkbBerlakuSd,
        masaBerlakuStnk: formData.masaBerlakuStnk || "",
        tahunPajak: formData.tahunPajak || (formData.pkbBerlakuSd ? formData.pkbBerlakuSd.split("-")[0] : ""),
        bulanPajak: formData.bulanPajak || (formData.pkbBerlakuSd ? (getMonthNameFromDate(formData.pkbBerlakuSd) || "") : ""),
        nominalPkbTerakhir: pkbBasis.pkbDasar,
        nominalSwdkllj: cost.swdkllj,
        ...(orderNjkbNumeric > 0 ? { njkb: orderNjkbNumeric } : {}),
        biayaJasa: cost.biayaJasa,
        biayaSamsat: (cost as any).biayaSamsat ?? (cost.snapshot as any)?.biayaSamsat ?? 0,
        biayaAntarJemput: (cost as any).biayaAntarJemput ?? (cost.snapshot as any)?.biayaAntarJemput ?? 0,
        biayaLainnya: resolvedBiayaLainnya,
        ...(resolvedKeteranganLainnya ? { keteranganBiayaLainnya: resolvedKeteranganLainnya } : {}),
        pkb: cost.pkb,
        swdkllj: cost.swdkllj,
        dendaSwdkllj: cost.dendaSwdkllj,
        bbnkb: Number((cost.snapshot as any)?.bbnkb ?? 0),
        opsenBbnkb: Number((cost.snapshot as any)?.opsenBbnkb ?? 0),
        opsenPkb: Number((cost.snapshot as any)?.opsenPkb ?? 0),
        penerbitanStnk: Number((cost.snapshot as any)?.penerbitanStnk ?? 0),
        penerbitanTnkb: Number((cost.snapshot as any)?.penerbitanTnkb ?? 0),
        totalEstimasi: cost.total,
        ...(isBayarAwal && selectedPm?.id
          ? { paymentMethodId: selectedPm.id, paymentMethodIdMasuk: selectedPm.id }
          : {}),
        alamatPenjemputan,
        alamatPengantaran,
        clientDocuments,
        orderSource: "Offline / Loket",
        createdBy: currentUserName,
        createdById: currentUserId,
        createdByRole: currentUserRole,
        estimationResult: cost.r4Result || cost.r2Result || cost.extResult,
        payment: {
          tipePembayaran: (formData.tipePembayaran as string) === "Tempo" ? "Bayar di Akhir" : formData.tipePembayaran,
          metodePembayaran: paymentMethodResolved,
          ...(isBayarAwal && selectedPm?.id ? { paymentMethodId: selectedPm.id } : {}),
          namaBank: resolvedBankName,
          namaRekening: selectedPm?.nama_rekening || "",
          noRekening: selectedPm?.nomor_rekening || "",
          tanggalBayar: isBayarAwal && nominalAwal > 0 ? nowIso : undefined,
          statusPembayaran: isBayarAwal
            ? (nominalAwal >= cost.total ? "Lunas" : nominalAwal > 0 ? "Kurang Bayar" : "Belum Bayar")
            : "Belum Lunas",
          totalBiaya: cost.total,
          dibayar: nominalAwal,
          kurang: isBayarAwal ? Math.max(0, cost.total - nominalAwal) : cost.total,
          overpayment: isBayarAwal ? Math.max(0, nominalAwal - cost.total) : 0,
          nominalDibayarAwal: isBayarAwal ? nominalAwal : undefined,
          isPaymentVerified: isBayarAwal && nominalAwal > 0,
          paymentRecords: isBayarAwal && nominalAwal > 0 ? [
            {
              id: `pay-${Date.now()}`,
              nominal: nominalAwal,
              tanggal: nowIso,
              metodePembayaran: selectedPm?.nama_metode || paymentMethodResolved,
              ...(selectedPm?.id ? { paymentMethodId: selectedPm.id } : {}),
              namaBank: resolvedBankName,
              namaRekening: selectedPm?.nama_rekening,
              noRekening: selectedPm?.nomor_rekening,
              statusVerifikasi: "TERVERIFIKASI",
              verifiedBy: currentUserName,
              verifiedAt: nowIso,
              uploadedBy: currentUserName,
            }
          ] : [],
        },
      } as any);

      idempotencyKeyRef.current = null;
      idempotencySignatureRef.current = null;
      setCreatedOrderSuccess(createdOrder);
      onOrderCreated?.(createdOrder);
      if (formData.metodeLayanan === "Datang Langsung" || createdOrder.metodeLayanan === "Datang Langsung") {
        toast.success(`Order ${createdOrder.orderNo} berhasil dibuat dan langsung masuk ke tahap Verifikasi Dokumen (Datang Langsung)!`);
      } else {
        toast.success(`Order ${createdOrder.orderNo} berhasil dibuat dan otomatis masuk ke tahap Verifikasi!`);
      }
      setStep1Errors({});
      setStep2Errors({});
      setSubmitError(null);
    } catch (err: any) {
      const classified = classifyActionError(err, { entityLabel: "Order" });
      if (classified.code === "IDEMPOTENCY_CONFLICT") {
        idempotencyKeyRef.current = null;
        idempotencySignatureRef.current = null;
      }
      if (classified.field === "metodePembayaran" || classified.field === "nominalDibayarAwal") {
        setStep2Errors((prev) => ({ ...prev, [classified.field!]: classified.message }));
      } else if (classified.field) {
        setStep1Errors((prev) => ({ ...prev, [classified.field!]: classified.message }));
      }
      setSubmitError(classified);
      toast.error(classified.message);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const samsatList = pricingStore.getSamsatList();

  const renderOperationalExtrasCards = () => (
    <>
      {/* Komponen Samsat Aktif (Mutasi Keluar / Mutasi Masuk dari Master Biaya Layanan) */}
      {cost.samsatComponentItems && cost.samsatComponentItems.length > 0 && (
        <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
          <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-indigo-500" />
              Komponen Samsat Aktif (Mutasi Masuk &amp; Keluar)
            </span>
            <span className="font-mono tabular-nums text-primary font-bold">
              Rp {(cost.totalSamsatComponents || 0).toLocaleString("id-ID")}
            </span>
          </div>
          <div className="space-y-1 text-xs pl-2">
            {cost.samsatComponentItems.map((item: any, idx: number) => (
              <div key={item.itemId || idx} className="flex justify-between items-center gap-2">
                <span className="text-muted-foreground flex items-center gap-1.5 truncate">
                  <span className="truncate">{item.name}</span>
                  {item.groupLabel && (
                    <Badge variant="outline" className="text-[11px] px-1.5 py-0 bg-background shrink-0">
                      {item.groupLabel}
                    </Badge>
                  )}
                </span>
                <span className="font-mono tabular-nums shrink-0">
                  {item.status === "UNCONFIGURED"
                    ? "Menunggu Samsat Tujuan"
                    : `Rp ${(item.amount || 0).toLocaleString("id-ID")}`}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Kurir Antar-Jemput */}
      {cost.courierFee > 0 && (
        <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
          <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
            <span className="flex items-center gap-1.5">
              <Truck className="w-3.5 h-3.5 text-blue-500" />
              Layanan Kurir Antar-Jemput
            </span>
            <span className="font-mono tabular-nums text-primary font-bold">
              Rp {cost.courierFee.toLocaleString("id-ID")}
            </span>
          </div>
          <div className="flex justify-between items-center text-xs pl-2">
            <span className="text-muted-foreground">Metode Pengiriman:</span>
            <Badge variant="outline" className="text-[10px] bg-background">
              {(cost.snapshot as any)?.antarJemputMode || formData.antarJemputMode || currentConfig?.antarJemputMode || "Antar & Jemput"}
            </Badge>
          </div>
        </div>
      )}

      {/* Biaya Tambahan Wilayah (Kustom) */}
      {cost.kustomItems && cost.kustomItems.length > 0 && (
        <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
          <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-cyan-500" />
              Biaya Tambahan Wilayah ({formData.wilayahSamsatAsal})
            </span>
            <span className="font-mono tabular-nums text-primary font-bold">
              Rp {cost.totalKustomFees.toLocaleString("id-ID")}
            </span>
          </div>
          <div className="space-y-1 text-xs pl-2">
            {cost.kustomItems.map((item: any, idx: number) => (
              <div key={item.itemId || idx} className="flex justify-between items-center">
                <span className="text-muted-foreground">{item.name}:</span>
                <span className="font-mono tabular-nums">
                  Rp {item.amount.toLocaleString("id-ID")}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Biaya Lainnya (Ad Hoc Input Order) */}
      {Number((cost as any).adHocBiayaLainnya || 0) > 0 && (
        <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
          <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              Biaya Lainnya (Tambahan Order)
            </span>
            <span className="font-mono tabular-nums text-primary font-bold">
              Rp {Number((cost as any).adHocBiayaLainnya || 0).toLocaleString("id-ID")}
            </span>
          </div>
          {showOptionalBiayaLainnya && formData.keteranganBiayaLainnya.trim() && (
            <div className="flex justify-between items-center text-xs pl-2">
              <span className="text-muted-foreground">Keterangan:</span>
              <span className="font-medium text-foreground">{formData.keteranganBiayaLainnya.trim()}</span>
            </div>
          )}
        </div>
      )}

      {/* Komponen Biaya General (Koreksi Manual / Tambahan BBNKB & OPSEN BBNKB di luar Group 1-3) */}
      {(() => {
        const generalSnap = (cost.snapshot as any)?.generalCostVariables;
        const displayedEntries = getStep2UnassignedGeneralEntries({
          generalSnap,
          isR4Annual: cost.isR4Annual,
          isR2Annual: cost.isR2Annual,
          isExtendedEstimation: cost.isExtendedEstimation,
          extResult: cost.extResult,
        });
        if (displayedEntries.length === 0) return null;
        const sumManualGeneral = displayedEntries.reduce(
          (acc: number, e: any) =>
            acc + (e?.includesInTotal === false && e?.estimatedSource !== "manual" ? 0 : Number(e?.estimatedAmount || 0)),
          0
        );
        return (
          <div
            id="step2-general-cost-adjustments"
            className="rounded-lg border border-primary/25 p-2.5 space-y-1.5 bg-card/40"
          >
            <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
              <span className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-primary" />
                Penyesuaian Komponen Biaya General
              </span>
              <span className="font-mono tabular-nums text-primary font-bold">
                Rp {sumManualGeneral.toLocaleString("id-ID")}
              </span>
            </div>
            <div className="space-y-1 text-xs pl-2">
              {displayedEntries.map((entry: any) => (
                <div key={entry.key} className="flex justify-between items-center gap-2">
                  <span className="text-muted-foreground flex items-center gap-1.5">
                    <span>{entry.label}:</span>
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30"
                    >
                      {entry.estimatedSource === "manual" ? "Manual" : "General Rules"}
                    </Badge>
                    {entry.includesInTotal === false && entry.estimatedSource !== "manual" && (
                      <Badge
                        variant="outline"
                        className="text-[10px] px-1.5 py-0 bg-slate-500/10 text-muted-foreground border-border"
                      >
                        Di luar total
                      </Badge>
                    )}
                  </span>
                  <span
                    className={cn(
                      "font-mono tabular-nums font-medium",
                      entry.includesInTotal === false && entry.estimatedSource !== "manual" && "text-muted-foreground"
                    )}
                  >
                    Rp {Number(entry.estimatedAmount || 0).toLocaleString("id-ID")}
                  </span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}
    </>
  );

  return (
    <div className="w-full space-y-5 min-w-0 text-left content-fluid">
      {/* STEPPER NAVIGATION (2 Steps) */}
      <div className="grid grid-cols-2 gap-2 p-1.5 bg-muted/40 rounded-xl border border-border/60">
        {[
          { step: 1, label: "01 Data Klien & Kendaraan", desc: "Klien, Kendaraan & Layanan", short: "01 Klien" },
          { step: 2, label: "02 Pembayaran & Ringkasan", desc: "Pembayaran & Estimasi", short: "02 Pembayaran" },
        ].map((s) => {
          const isActive = currentStep === s.step;
          const isDone = currentStep > s.step;
          return (
            <button
              key={s.step}
              type="button"
              aria-label={`${s.label}: ${s.desc}`}
              aria-current={isActive ? "step" : undefined}
              onClick={() => {
                if (s.step < currentStep) setCurrentStep(s.step as 1 | 2);
                else if (s.step === 2 && currentStep === 1) handleNextStep1();
              }}
              className={cn(
                "flex items-center gap-1.5 sm:gap-2.5 p-2 sm:p-2.5 rounded-lg text-left transition-all min-w-0 justify-center sm:justify-start",
                isActive
                  ? "bg-card border border-border shadow-xs text-foreground"
                  : isDone
                  ? "hover:bg-muted/60 text-foreground/80 cursor-pointer"
                  : "opacity-60 cursor-not-allowed text-muted-foreground"
              )}
            >
              <div
                className={cn(
                  "w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[10px] sm:text-xs font-semibold shrink-0 transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : isDone
                    ? "bg-emerald-500 text-white"
                    : "bg-muted text-muted-foreground border border-border"
                )}
              >
                {isDone ? <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> : s.step}
              </div>
              <div className="min-w-0 hidden sm:block">
                <p className="text-xs font-semibold truncate leading-tight">{s.label}</p>
                <p className="text-[10px] text-muted-foreground truncate">{s.desc}</p>
              </div>
              <div className="min-w-0 sm:hidden">
                <p className="text-[11px] font-semibold truncate leading-tight">{s.short}</p>
              </div>
            </button>
          );
        })}
      </div>

      <Card className="p-4 sm:p-5 md:p-6 border-border/80 shadow-xs bg-card">
        <form onSubmit={handleSubmitOrder} noValidate className="space-y-6">
          <AnimatePresence mode="wait">
            {/* ======================================================== */}
            {/* STEP 1: DATA KLIEN, KENDARAAN & INFORMASI ORDER           */}
            {/* ======================================================== */}
            {currentStep === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-8 md:space-y-10"
              >
                {/* 1. DATA KLIEN & PEMILIK */}
                <div className="space-y-4 p-4 sm:p-5 rounded-xl border border-border/70 bg-card shadow-xs">
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-border/60">
                    <User className="w-3.5 h-3.5 text-primary" />
                    1. Data Klien & Pemilik Kendaraan
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div id="field-customer" className="space-y-1.5">
                      <Label htmlFor="input-customer" className="text-xs">
                        Nama Customer <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        id="input-customer"
                        required
                        placeholder="Nama pemesan atau instansi klien"
                        value={formData.customer}
                        onChange={(e) => {
                          const val = e.target.value;
                          setFormData((prev) => ({
                            ...prev,
                            customer: val,
                            ...(isSameAsCustomer ? { namaPemilik: val } : {}),
                          }));
                          clearFieldError("customer");
                        }}
                        className={cn(
                          "bg-input-background border-border h-9 text-xs",
                          step1Errors.customer && "border-destructive ring-1 ring-destructive/40"
                        )}
                      />
                      {step1Errors.customer && (
                        <p className="text-[11px] text-destructive mt-1 flex items-center gap-1 font-medium">
                          <AlertCircle className="w-3 h-3 shrink-0" /> {step1Errors.customer}
                        </p>
                      )}
                    </div>

                    <div id="field-nomorHP" className="space-y-1.5">
                      <Label htmlFor="input-nomorHP" className="text-xs">
                        Nomor Telepon <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        id="input-nomorHP"
                        required
                        placeholder="Contoh: 081234567890"
                        value={formData.nomorHP}
                        onChange={(e) => {
                          const sanitized = e.target.value.replace(/\D/g, "");
                          setFormData({ ...formData, nomorHP: sanitized });
                          clearFieldError("nomorHP");
                        }}
                        className={cn(
                          "bg-input-background border-border h-9 text-xs font-mono tabular-nums",
                          step1Errors.nomorHP && "border-destructive ring-1 ring-destructive/40"
                        )}
                      />
                      {step1Errors.nomorHP && (
                        <p className="text-[11px] text-destructive mt-1 flex items-center gap-1 font-medium">
                          <AlertCircle className="w-3 h-3 shrink-0" /> {step1Errors.nomorHP}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label htmlFor="input-namaPemilik" className="text-xs">Nama Pemilik Sesuai STNK/BPKB</Label>
                        <label className="flex items-center gap-1.5 cursor-pointer text-[11px] text-muted-foreground hover:text-foreground select-none">
                          <input
                            type="checkbox"
                            checked={isSameAsCustomer}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setIsSameAsCustomer(checked);
                              if (checked) {
                                setFormData((prev) => ({ ...prev, namaPemilik: prev.customer }));
                              }
                            }}
                            className="w-3.5 h-3.5 rounded border-border text-primary focus:ring-primary"
                          />
                          <span>Sama dengan nama customer</span>
                        </label>
                      </div>
                      <Input
                        id="input-namaPemilik"
                        placeholder={isSameAsCustomer ? (formData.customer || "Sama dengan nama customer") : "Nama pemilik sesuai STNK/BPKB"}
                        value={formData.namaPemilik}
                        disabled={isSameAsCustomer}
                        onChange={(e) => setFormData({ ...formData, namaPemilik: e.target.value })}
                        className={cn(
                          "bg-input-background border-border h-9 text-xs",
                          isSameAsCustomer && "bg-muted/40 cursor-not-allowed opacity-80"
                        )}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs">Status Kepemilikan</Label>
                      <Select
                        value={formData.kepemilikanKendaraan}
                        onValueChange={(value) => setFormData({ ...formData, kepemilikanKendaraan: value })}
                      >
                        <SelectTrigger className="bg-input-background border-border h-9 text-xs">
                          <SelectValue placeholder="Pilih status kepemilikan" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Pribadi" className="text-xs">Pribadi</SelectItem>
                          <SelectItem value="Perusahaan" className="text-xs">Perusahaan</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* 2. DATA KENDARAAN & LAYANAN */}
                <div className="space-y-4 p-4 sm:p-5 rounded-xl border border-border/70 bg-card shadow-xs">
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-border/60">
                    <Car className="w-3.5 h-3.5 text-primary" />
                    2. Data Kendaraan & Layanan
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    {/* Jenis Layanan */}
                    <div id="field-layanan" className="space-y-1.5 sm:col-span-2">
                      <Label className="text-xs">
                        Jenis Pengurusan <span className="text-destructive">*</span>
                      </Label>
                      <Select
                        value={formData.layanan}
                        onValueChange={(value) => {
                          const matchedSvc = availableServices.find((s: ServiceItem) => s.nama_layanan === value || s.id === value);
                          const serviceName = matchedSvc ? matchedSvc.nama_layanan : value;
                          const serviceId = matchedSvc ? matchedSvc.id : "";
                          const isMutasi = serviceName.includes("Mutasi") || matchedSvc?.memerlukan_samsat_tujuan === 1;
                          setFormData((prev) => ({
                            ...prev,
                            layanan: serviceName,
                            serviceId: serviceId,
                            wilayahSamsatTujuan: isMutasi ? prev.wilayahSamsatTujuan : "",
                            samsatTujuanId: isMutasi ? prev.samsatTujuanId : "",
                          }));
                          clearFieldError("layanan");
                        }}
                      >
                        <SelectTrigger className={cn("bg-input-background border-border h-9 text-xs", step1Errors.layanan && "border-destructive ring-1 ring-destructive/40")}>
                          <SelectValue placeholder={isServicesLoading ? "Memuat layanan..." : "Pilih jenis pengurusan Samsat"} />
                        </SelectTrigger>
                        <SelectContent>
                          {isServicesLoading && availableServices.length === 0 ? (
                            <div className="py-2 px-3 text-xs text-muted-foreground">Memuat layanan dari database...</div>
                          ) : servicesError && availableServices.length === 0 ? (
                            <div className="p-2.5 space-y-1.5 text-xs text-destructive">
                              <p className="font-medium">Gagal memuat layanan: {servicesError}</p>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => void serviceStore.initFromApi()}
                                className="h-6 px-2 text-[11px] border-destructive/40 text-destructive hover:bg-destructive/10 w-full"
                              >
                                Muat Ulang Layanan
                              </Button>
                            </div>
                          ) : availableServices.length === 0 ? (
                            <div className="py-2 px-3 text-xs text-muted-foreground">Tidak ada layanan aktif</div>
                          ) : (
                            availableServices.map((svc: ServiceItem) => (
                              <SelectItem key={svc.id} value={svc.nama_layanan} className="text-xs">
                                {svc.nama_layanan}
                              </SelectItem>
                            ))
                          )}
                        </SelectContent>
                      </Select>
                      {step1Errors.layanan && (
                        <p className="text-[11px] text-destructive mt-1 flex items-center gap-1 font-medium">
                          <AlertCircle className="w-3 h-3 shrink-0" /> {step1Errors.layanan}
                        </p>
                      )}
                      {(pricingError || isPricingStale) && (
                        <div className="mt-2 p-2.5 rounded-lg border border-destructive/40 bg-destructive/10 text-xs text-destructive flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-medium">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>Gagal menyinkronkan master tarif: {pricingError || "Data mungkin tidak mutakhir."}</span>
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => void pricingStore.initFromApi()}
                            className="h-6 px-2 text-[11px] border-destructive/40 text-destructive hover:bg-destructive/15 shrink-0"
                          >
                            Muat Ulang
                          </Button>
                        </div>
                      )}
                      {hasUnconfiguredServiceFee && !pricingError && (
                        <div className="mt-2 p-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-semibold">Tarif Biaya Layanan Belum Dikonfigurasi</p>
                            <p className="text-[11px] opacity-90">
                              Layanan <strong>{formData.layanan}</strong> di Samsat{" "}
                              <strong>{formData.wilayahSamsatAsal || "terpilih"}</strong> belum memiliki konfigurasi tarif di Master Data &gt; Biaya Layanan. Order tidak dapat disubmit sampai tarif dikonfigurasi.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Metode Layanan */}
                    {(() => {
                      const feeVis = syncedGeneralTemplate?.serviceFeeInputSettings;
                      const showTarifJasaInForm = feeVis?.tarifJasaShowInForm !== false;
                      const showAntarJemput = feeVis?.antarJemputShowInForm !== false;
                      const showAntarSaja = feeVis?.antarSajaShowInForm !== false;
                      const showJemputSaja = feeVis?.jemputSajaShowInForm !== false;
                      const dynStdPreview = formData.layanan ? pricingStore.getServiceStandard(formData.layanan) : null;
                      const previewVeh: "Mobil" | "Motor" = formData.jenisKendaraan === "Motor" ? "Motor" : "Mobil";
                      const previewStdJasa =
                        previewVeh === "Motor"
                          ? dynStdPreview?.biayaJasaR2 ?? getStandardJasa(formData.layanan, "Motor")
                          : dynStdPreview?.biayaJasaR4 ?? getStandardJasa(formData.layanan, "Mobil");
                      const previewResolvedJasa =
                        formData.layanan && currentConfig
                          ? resolveServiceFee({
                              serviceName: formData.layanan,
                              vehicleType: previewVeh,
                              samsatName: formData.wilayahSamsatAsal,
                              feeConfig: currentConfig,
                              templateBiayaJasa: activeGeneralTemplate?.biayaJasa ?? previewStdJasa,
                              standardBaselineJasa: previewStdJasa,
                            })
                          : {
                              effectiveJasa: activeGeneralTemplate?.biayaJasa ?? previewStdJasa,
                              source: "TEMPLATE" as const,
                              isActive: previewStdJasa > 0,
                            };
                      const previewAntarJemput = currentConfig?.biayaAntarJemput ?? dynStdPreview?.biayaAntarJemput ?? 0;
                      const previewAntarSaja = currentConfig?.biayaAntarSaja ?? dynStdPreview?.biayaAntarSaja ?? previewAntarJemput;
                      const previewJemputSaja = currentConfig?.biayaJemputSaja ?? dynStdPreview?.biayaJemputSaja ?? previewAntarJemput;

                      return (
                        <div className="space-y-3 sm:col-span-2">
                          {formData.layanan && showTarifJasaInForm && (
                            <div
                              id="field-tarif-jasa-form"
                              className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/25 px-3 py-2 text-xs"
                            >
                              <div className="min-w-0">
                                <span className="font-medium text-foreground">
                                  Tarif Jasa Biro ({previewVeh === "Motor" ? "Motor R2" : "Mobil R4"})
                                </span>
                                <span className="ml-2 text-[11px] text-muted-foreground">
                                  {previewResolvedJasa.isActive
                                    ? previewResolvedJasa.source === "OVERRIDE"
                                      ? "Override Samsat"
                                      : "Master Nominal"
                                    : "Nonaktif untuk Samsat ini"}
                                </span>
                              </div>
                              <span className="font-mono tabular-nums font-semibold text-foreground shrink-0">
                                {previewResolvedJasa.isActive
                                  ? `Rp ${previewResolvedJasa.effectiveJasa.toLocaleString("id-ID")}`
                                  : "Rp 0"}
                              </span>
                            </div>
                          )}
                          <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">Metode Layanan</Label>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            {showAntarJemput && (
                              <div
                                onClick={() => setFormData({ ...formData, metodeLayanan: "Antar Jemput", antarJemputMode: "Antar & Jemput" })}
                                className={cn(
                                  "p-3 rounded-lg border cursor-pointer transition-all flex items-start gap-2.5",
                                  formData.metodeLayanan === "Antar Jemput" && formData.antarJemputMode === "Antar & Jemput"
                                    ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary/30"
                                    : "border-border bg-card text-muted-foreground hover:bg-muted/30"
                                )}
                              >
                                <div
                                  className={cn(
                                    "w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5",
                                    formData.metodeLayanan === "Antar Jemput" && formData.antarJemputMode === "Antar & Jemput"
                                      ? "border-primary bg-primary text-primary-foreground"
                                      : "border-muted-foreground"
                                  )}
                                >
                                  {formData.metodeLayanan === "Antar Jemput" && formData.antarJemputMode === "Antar & Jemput" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <p className="font-semibold text-xs text-foreground">Antar Jemput</p>
                                    {!isAntarJemputEnabled && (
                                      <Badge variant="outline" className="text-[10px] bg-amber-500/10 text-amber-600 border-amber-500/20">
                                        Nonaktif
                                      </Badge>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-muted-foreground mt-0.5">
                                    Jemput &amp; antar berkas {formData.layanan ? `(Rp ${previewAntarJemput.toLocaleString("id-ID")})` : ""}
                                  </p>
                                </div>
                              </div>
                            )}

                            {showAntarSaja && (
                              <div
                                onClick={() => {
                                  setFormData({ ...formData, metodeLayanan: "Antar Jemput", antarJemputMode: "Antar Saja" });
                                  clearFieldError("jemputDetail");
                                }}
                                className={cn(
                                  "p-3 rounded-lg border cursor-pointer transition-all flex items-start gap-2.5",
                                  formData.metodeLayanan === "Antar Jemput" && formData.antarJemputMode === "Antar Saja"
                                    ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary/30"
                                    : "border-border bg-card text-muted-foreground hover:bg-muted/30"
                                )}
                              >
                                <div
                                  className={cn(
                                    "w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5",
                                    formData.metodeLayanan === "Antar Jemput" && formData.antarJemputMode === "Antar Saja"
                                      ? "border-primary bg-primary text-primary-foreground"
                                      : "border-muted-foreground"
                                  )}
                                >
                                  {formData.metodeLayanan === "Antar Jemput" && formData.antarJemputMode === "Antar Saja" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-xs text-foreground">Antar Saja</p>
                                  <p className="text-[11px] text-muted-foreground mt-0.5">
                                    Pengantaran berkas saja {formData.layanan ? `(Rp ${previewAntarSaja.toLocaleString("id-ID")})` : ""}
                                  </p>
                                </div>
                              </div>
                            )}

                            {showJemputSaja && (
                              <div
                                onClick={() => setFormData({ ...formData, metodeLayanan: "Antar Jemput", antarJemputMode: "Jemput Saja" })}
                                className={cn(
                                  "p-3 rounded-lg border cursor-pointer transition-all flex items-start gap-2.5",
                                  formData.metodeLayanan === "Antar Jemput" && formData.antarJemputMode === "Jemput Saja"
                                    ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary/30"
                                    : "border-border bg-card text-muted-foreground hover:bg-muted/30"
                                )}
                              >
                                <div
                                  className={cn(
                                    "w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5",
                                    formData.metodeLayanan === "Antar Jemput" && formData.antarJemputMode === "Jemput Saja"
                                      ? "border-primary bg-primary text-primary-foreground"
                                      : "border-muted-foreground"
                                  )}
                                >
                                  {formData.metodeLayanan === "Antar Jemput" && formData.antarJemputMode === "Jemput Saja" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                                </div>
                                <div className="min-w-0">
                                  <p className="font-semibold text-xs text-foreground">Jemput Saja</p>
                                  <p className="text-[11px] text-muted-foreground mt-0.5">
                                    Penjemputan berkas saja {formData.layanan ? `(Rp ${previewJemputSaja.toLocaleString("id-ID")})` : ""}
                                  </p>
                                </div>
                              </div>
                            )}

                            <div
                              onClick={() => {
                                setFormData({ ...formData, metodeLayanan: "Datang Langsung" });
                                clearFieldError("jemputDetail");
                              }}
                              className={cn(
                                "p-3 rounded-lg border cursor-pointer transition-all flex items-start gap-2.5",
                                formData.metodeLayanan === "Datang Langsung"
                                  ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary/30"
                                  : "border-border bg-card text-muted-foreground hover:bg-muted/30"
                              )}
                            >
                              <div
                                className={cn(
                                  "w-4 h-4 rounded-full border flex items-center justify-center shrink-0 mt-0.5",
                                  formData.metodeLayanan === "Datang Langsung"
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : "border-muted-foreground"
                                )}
                              >
                                {formData.metodeLayanan === "Datang Langsung" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                              </div>
                              <div className="min-w-0">
                                <p className="font-semibold text-xs text-foreground">Datang Langsung</p>
                                <p className="text-[11px] text-muted-foreground mt-0.5">Klien menyerahkan berkas langsung di loket.</p>
                              </div>
                            </div>
                          </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Jenis Kendaraan */}
                    <div className="space-y-1.5">
                      <Label className="text-xs">Jenis Kendaraan</Label>
                      <Select
                        value={formData.jenisKendaraan}
                        onValueChange={(value) => setFormData({ ...formData, jenisKendaraan: value })}
                      >
                        <SelectTrigger className="bg-input-background border-border h-9 text-xs">
                          <SelectValue placeholder="Pilih jenis kendaraan" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Mobil" className="text-xs">Mobil (Roda 4)</SelectItem>
                          <SelectItem value="Motor" className="text-xs">Motor (Roda 2)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Tahun Pembuatan Kendaraan */}
                    <div className="space-y-1.5">
                      <Label className="text-xs">Tahun Pembuatan Kendaraan</Label>
                      <Input
                        placeholder="Contoh: 2022"
                        value={formData.tahunKendaraan}
                        onChange={(e) => setFormData({ ...formData, tahunKendaraan: e.target.value.replace(/\D/g, "") })}
                        className="bg-input-background border-border h-9 text-xs font-mono tabular-nums"
                      />
                    </div>

                    {/* 3-PART NOMOR POLISI INPUT */}
                    <div id="field-plateNumber" className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="input-plateNumber" className="text-xs font-medium text-foreground">
                        Nomor Polisi <span className="text-destructive">*</span>
                      </Label>
                      <PlateNumberInput
                        value={getCombinedNopol()}
                        onChange={(_full, parts) => {
                          setPlatePrefix(parts.prefix);
                          setPlateNumber(parts.number);
                          setPlateSuffix(parts.suffix);
                          if (parts.number) clearFieldError("plateNumber");
                        }}
                        hasError={Boolean(step1Errors.plateNumber)}
                        id="input-plateNumber"
                      />
                      {step1Errors.plateNumber && (
                        <p className="text-[11px] text-destructive mt-1 flex items-center gap-1 font-medium">
                          <AlertCircle className="w-3 h-3 shrink-0" /> {step1Errors.plateNumber}
                        </p>
                      )}
                    </div>

                    {/* Wilayah Samsat Asal */}
                    {showSamsatAsalInForm && (
                    <div id="field-wilayahSamsatAsal" className="space-y-1.5">
                      <Label className="text-xs">Wilayah Samsat Asal</Label>
                      <SearchableSamsatSelect
                        value={formData.wilayahSamsatAsal}
                        selectedId={formData.samsatAsalId}
                        onValueChange={(value, item) => {
                          setFormData((prev) => ({
                            ...prev,
                            wilayahSamsatAsal: item?.wilayah || value,
                            samsatAsalId: item?.id || prev.samsatAsalId,
                            wilayahSamsatTujuan: (prev.layanan.includes("Mutasi") || requiresSamsatTujuan) ? prev.wilayahSamsatTujuan : (item?.wilayah || value),
                            samsatTujuanId: (prev.layanan.includes("Mutasi") || requiresSamsatTujuan) ? prev.samsatTujuanId : (item?.id || prev.samsatAsalId),
                          }));
                        }}
                        placeholder="Pilih Samsat Asal"
                        id="select-wilayahSamsatAsal"
                      />
                    </div>
                    )}

                    {/* Wilayah Samsat Tujuan */}
                    {(formData.layanan.includes("Mutasi") || requiresSamsatTujuan) && showSamsatTujuanInForm && (
                      <div id="field-wilayahSamsatTujuan" className="space-y-1.5">
                        <Label className="text-xs">
                          Wilayah Samsat Tujuan <span className="text-destructive">*</span>
                        </Label>
                        <SearchableSamsatSelect
                          value={formData.wilayahSamsatTujuan}
                          selectedId={formData.samsatTujuanId}
                          onValueChange={(value, item) => {
                            setFormData((prev) => ({
                              ...prev,
                              wilayahSamsatTujuan: item?.wilayah || value,
                              samsatTujuanId: item?.id || prev.samsatTujuanId,
                            }));
                            clearFieldError("wilayahSamsatTujuan");
                          }}
                          placeholder="Pilih Samsat Tujuan"
                          error={!!step1Errors.wilayahSamsatTujuan}
                          id="select-wilayahSamsatTujuan"
                        />
                        {step1Errors.wilayahSamsatTujuan && (
                          <p className="text-[11px] text-destructive mt-1 flex items-center gap-1 font-medium">
                            <AlertCircle className="w-3 h-3 shrink-0" /> {step1Errors.wilayahSamsatTujuan}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. INFORMASI PAJAK KENDARAAN */}
                <div className="space-y-4 p-4 sm:p-5 rounded-xl border border-border/70 bg-card shadow-xs">
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-border/60">
                    <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                    3. Informasi Pajak Kendaraan
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                    {showPkbDateInForm && (
                    <div id="field-pkbBerlakuSd" className="min-w-0">
                      <OrderDateField
                        inputId="input-pkbBerlakuSd"
                        pickerButtonId="btn-picker-pkbBerlakuSd"
                        label="Masa Berlaku PKB S/D"
                        required
                        isoValue={formData.pkbBerlakuSd}
                        displayValue={pkbDateDisplay}
                        onDisplayValueChange={setPkbDateDisplay}
                        onIsoValueChange={(isoVal) => {
                          const parts = parseDateParts(isoVal);
                          const derivedMonth = parts ? bulanOptions[parts.m - 1] : "";
                          const derivedYear = parts ? String(parts.y) : "";
                          setFormData((prev) => ({
                            ...prev,
                            pkbBerlakuSd: isoVal,
                            bulanPajak: derivedMonth,
                            tahunPajak: derivedYear,
                          }));
                        }}
                        onValidationError={(msg) => {
                          if (msg) {
                            setStep1Errors((prev) => ({ ...prev, pkbBerlakuSd: msg }));
                          } else {
                            clearFieldError("pkbBerlakuSd");
                          }
                        }}
                        error={step1Errors.pkbBerlakuSd}
                        invalidMessage="Format tanggal Masa Berlaku PKB S/D harus dd/mm/yyyy dan valid!"
                      clearAriaLabel="Hapus tanggal Masa Berlaku PKB S/D"
                      pickerAriaLabel="Pilih tanggal Masa Berlaku PKB S/D"
                    />
                    {pkbValidityStatus && !step1Errors.pkbBerlakuSd && (
                      <p
                        id="pkb-validity-note"
                        className={cn(
                          "text-[11px] leading-snug mt-1",
                          pkbValidityStatus.kind === "future"
                            ? "text-muted-foreground"
                            : "text-amber-600 dark:text-amber-400 font-medium"
                        )}
                      >
                        {pkbValidityStatus.message}
                      </p>
                    )}
                    </div>
                    )}

                    {showStnkDateInForm && (
                    <div id="field-masaBerlakuStnk" className="min-w-0">
                      <OrderDateField
                        inputId="input-masaBerlakuStnk"
                        pickerButtonId="btn-picker-masaBerlakuStnk"
                        label="Masa Berlaku STNK"
                        isoValue={formData.masaBerlakuStnk}
                        displayValue={stnkDateDisplay}
                        onDisplayValueChange={setStnkDateDisplay}
                        onIsoValueChange={(isoVal) => {
                          setFormData((prev) => ({
                            ...prev,
                            masaBerlakuStnk: isoVal,
                          }));
                        }}
                        onValidationError={(msg) => {
                          if (msg) {
                            setStep1Errors((prev) => ({ ...prev, masaBerlakuStnk: msg }));
                          } else {
                            clearFieldError("masaBerlakuStnk");
                          }
                        }}
                        error={step1Errors.masaBerlakuStnk}
                        invalidMessage="Format tanggal Masa Berlaku STNK harus dd/mm/yyyy dan valid!"
                        clearAriaLabel="Hapus tanggal Masa Berlaku STNK"
                        pickerAriaLabel="Pilih tanggal Masa Berlaku STNK"
                      />
                    </div>
                    )}

                    {showNjkbInForm && (
                    <div id="field-njkb" className="min-w-0 sm:col-span-2 space-y-1.5">
                      <Label htmlFor="input-order-njkb" className="text-xs font-medium text-foreground block">
                        NJKB Kendaraan (Rp) <span className="text-muted-foreground font-normal">(Opsional / Per Order)</span>
                      </Label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground select-none">
                          Rp
                        </span>
                        <Input
                          id="input-order-njkb"
                          data-testid="input-order-njkb"
                          type="text"
                          inputMode="numeric"
                          placeholder="0"
                          value={formatNominalThousands(formData.njkb)}
                          onChange={(e) => {
                            const digits = parseNominalDigits(e.target.value);
                            setFormData((prev) => ({ ...prev, njkb: digits }));
                          }}
                          className="bg-input-background border-border h-9 w-full rounded-lg pl-9 pr-3 text-xs sm:text-sm font-mono tabular-nums"
                        />
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Input NJKB khusus kendaraan pada order ini (hanya mempengaruhi komponen berbasis NJKB bila aktif).
                      </p>
                    </div>
                    )}

                    {/* KOMPONEN BIAYA GENERAL (7 VARIABEL R2 / R4 TERKONEKSI ATURAN ESTIMASI GENERAL) */}
                    <div
                      id="section-general-cost-variables"
                      className="sm:col-span-2 pt-3 border-t border-border/60 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground tracking-tight">
                          Komponen Biaya General
                        </span>
                        <Button
                          id="btn-reset-general-cost-variables"
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={!GENERAL_COST_VARIABLE_KEYS.some((k) => hasExplicitManualOverride(generalCostFields[k]))}
                          onClick={handleResetGeneralCostFields}
                          className="h-7 px-2.5 text-xs text-muted-foreground hover:text-foreground disabled:opacity-40"
                        >
                          Reset ke General Rules
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3.5 rounded-xl border border-border/60 bg-muted/20 p-3.5 sm:p-4">
                        {GENERAL_COST_VARIABLE_KEYS.filter((varKey) => generalCostRules[varKey]?.showInForm !== false).map((varKey) => {
                          const field = generalCostFields[varKey];
                          const isManualExplicit = hasExplicitManualOverride(field);
                          const placeholderNominal =
                            field.ruleStatus !== "UNCONFIGURED" && field.configuredAmount !== null
                              ? formatNominalThousands(String(field.configuredAmount))
                              : "0";
                          return (
                            <div key={varKey} className="space-y-1.5 min-w-0">
                              <div className="flex items-center justify-between gap-2 min-h-[18px]">
                                <Label
                                  htmlFor={`input-general-cost-${varKey}`}
                                  className="text-xs font-medium text-foreground"
                                >
                                  {field.label}
                                </Label>
                                {isManualExplicit && (
                                  <button
                                    type="button"
                                    onClick={() => handleResetSingleGeneralCostField(varKey)}
                                    className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                                    title="Kembalikan ke General Rules"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                              <Input
                                id={`input-general-cost-${varKey}`}
                                data-rule-status={field.ruleStatus}
                                data-value-source={field.source}
                                data-manual-override={isManualExplicit ? "true" : "false"}
                                type="text"
                                inputMode="numeric"
                                placeholder={placeholderNominal}
                                value={formatNominalThousands(field.rawValue)}
                                onChange={(e) => handleGeneralCostFieldChange(varKey, e.target.value)}
                                className={cn(
                                  "bg-background border-border h-9 w-full rounded-lg px-3 text-left text-xs sm:text-sm font-mono tabular-nums placeholder:text-muted-foreground/50",
                                  isManualExplicit && "border-primary/60 ring-1 ring-primary/15"
                                )}
                              />
                            </div>
                          );
                        })}
                        {GENERAL_COST_VARIABLE_KEYS.every((varKey) => generalCostRules[varKey]?.showInForm === false) && (
                          <p className="sm:col-span-2 text-xs text-muted-foreground italic">
                            Semua input variabel biaya general disembunyikan dari form sesuai aturan layanan (perhitungan aktif tetap berjalan otomatis).
                          </p>
                        )}
                      </div>
                    </div>

                    {/* BIAYA LAINNYA (AD HOC ORDER — TERSEDIA UNTUK SEMUA LAYANAN, OPSIONAL & COLLAPSIBLE) */}
                    <div id="field-biayaLainnya" className="sm:col-span-2 pt-3 border-t border-border/60">
                      {!showOptionalBiayaLainnya ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Button
                            id="btn-add-biaya-lainnya"
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setShowOptionalBiayaLainnya(true)}
                            className="h-8 gap-1.5 text-xs font-medium border-dashed border-border hover:border-primary/50"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            Tambah Biaya Lainnya
                          </Button>
                          {cost.totalKustomFees > 0 && (
                            <Badge variant="outline" className="text-[10px] bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/30">
                              + Wilayah Rp {cost.totalKustomFees.toLocaleString("id-ID")}
                            </Badge>
                          )}
                        </div>
                      ) : (
                        <div
                          id="section-optional-biaya-lainnya"
                          className="rounded-lg border border-border/70 bg-muted/20 p-3 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/50">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-medium text-foreground">
                                Biaya Lainnya <span className="text-muted-foreground font-normal">(Opsional)</span>
                              </span>
                              {cost.totalKustomFees > 0 && (
                                <Badge variant="outline" className="text-[10px] bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/30">
                                  + Wilayah Rp {cost.totalKustomFees.toLocaleString("id-ID")}
                                </Badge>
                              )}
                            </div>
                            <Button
                              id="btn-remove-biaya-lainnya"
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={handleRemoveOptionalBiayaLainnya}
                              aria-label="Hapus Biaya Lainnya"
                              className="h-7 px-2 gap-1 text-xs text-muted-foreground hover:text-destructive"
                            >
                              <X className="w-3.5 h-3.5" />
                              Hapus
                            </Button>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="space-y-1.5">
                              <Label htmlFor="input-biayaLainnya" className="text-xs font-medium">
                                Biaya Lainnya (Rp)
                              </Label>
                              <Input
                                id="input-biayaLainnya"
                                type="text"
                                inputMode="numeric"
                                placeholder="0"
                                value={formatNominalThousands(formData.biayaLainnya)}
                                onChange={(e) => {
                                  setFormData((prev) => ({
                                    ...prev,
                                    biayaLainnya: parseNominalDigits(e.target.value),
                                  }));
                                  clearFieldError("biayaLainnya");
                                }}
                                className={cn(
                                  "bg-input-background border-border h-9 text-xs font-mono tabular-nums",
                                  step1Errors.biayaLainnya && "border-destructive ring-1 ring-destructive/40"
                                )}
                              />
                              {step1Errors.biayaLainnya && (
                                <p className="text-[11px] text-destructive mt-1 flex items-center gap-1 font-medium">
                                  <AlertCircle className="w-3 h-3 shrink-0" /> {step1Errors.biayaLainnya}
                                </p>
                              )}
                            </div>

                            <div className="space-y-1.5">
                              <Label htmlFor="input-keteranganBiayaLainnya" className="text-xs font-medium">
                                Keterangan Biaya Lainnya (Opsional)
                              </Label>
                              <Input
                                id="input-keteranganBiayaLainnya"
                                type="text"
                                placeholder="Misal: Materai, parkir, fotokopi, atau biaya tambahan lain"
                                value={formData.keteranganBiayaLainnya}
                                onChange={(e) => setFormData((prev) => ({ ...prev, keteranganBiayaLainnya: e.target.value }))}
                                className="bg-input-background border-border h-9 text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* 4 & 5. ALAMAT PENJEMPUTAN & PENGANTARAN (KHUSUS ANTAR JEMPUT) */}
                {formData.metodeLayanan === "Antar Jemput" && (
                  <>
                    {/* 4. ALAMAT PENJEMPUTAN DOKUMEN */}
                    <div className="space-y-4 p-4 sm:p-5 rounded-xl border border-border/70 bg-card shadow-xs">
                      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-border/60">
                        <MapPin className="w-3.5 h-3.5 text-primary" />
                        4. Alamat Penjemputan Dokumen
                      </h4>

                      <div className="p-3.5 rounded-lg border border-border bg-muted/20 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div id="field-jemputDetail" className="space-y-1 sm:col-span-3">
                            <Label className="text-[11px] text-muted-foreground">
                              Detail Alamat / Jalan {formData.antarJemputMode !== "Antar Saja" && <span className="text-destructive">*</span>}
                            </Label>
                            <Input
                              required={formData.metodeLayanan === "Antar Jemput" && formData.antarJemputMode !== "Antar Saja"}
                              placeholder="Nama jalan, gedung, blok, atau patokan penjemputan berkas"
                              value={formData.jemputDetail}
                              onChange={(e) => {
                                setFormData({ ...formData, jemputDetail: e.target.value });
                                clearFieldError("jemputDetail");
                              }}
                              className={cn(
                                "bg-input-background border-border h-9 text-xs",
                                step1Errors.jemputDetail && "border-destructive ring-1 ring-destructive/40"
                              )}
                            />
                            {step1Errors.jemputDetail && (
                              <p className="text-[11px] text-destructive mt-1 flex items-center gap-1 font-medium">
                                <AlertCircle className="w-3 h-3 shrink-0" /> {step1Errors.jemputDetail}
                              </p>
                            )}
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">Kota / Kabupaten</Label>
                            <Input
                              placeholder={operationalDefaults.defaultSamsatWilayah || "Contoh: Kota/Kabupaten"}
                              value={formData.jemputKota}
                              onChange={(e) => setFormData({ ...formData, jemputKota: e.target.value })}
                              className="bg-input-background border-border h-9 text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">Kecamatan</Label>
                            <Input
                              placeholder="Contoh: Cakung"
                              value={formData.jemputKecamatan}
                              onChange={(e) => setFormData({ ...formData, jemputKecamatan: e.target.value })}
                              className="bg-input-background border-border h-9 text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">Kelurahan / Desa</Label>
                            <Input
                              placeholder="Contoh: Pulo Gebang"
                              value={formData.jemputKelurahan}
                              onChange={(e) => setFormData({ ...formData, jemputKelurahan: e.target.value })}
                              className="bg-input-background border-border h-9 text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">RT / RW</Label>
                            <Input
                              placeholder="001/002"
                              value={formData.jemputRtRw}
                              onChange={(e) => setFormData({ ...formData, jemputRtRw: e.target.value })}
                              className="bg-input-background border-border h-9 text-xs font-mono"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">Nomor Rumah/Kantor</Label>
                            <Input
                              placeholder="No. 12B"
                              value={formData.jemputNomor}
                              onChange={(e) => setFormData({ ...formData, jemputNomor: e.target.value })}
                              className="bg-input-background border-border h-9 text-xs"
                            />
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] text-muted-foreground">Landmark / Patokan</Label>
                            <Input
                              placeholder="Dekat Masjid / Seberang Alfa"
                              value={formData.jemputLandmark}
                              onChange={(e) => setFormData({ ...formData, jemputLandmark: e.target.value })}
                              className="bg-input-background border-border h-9 text-xs"
                            />
                          </div>
                          <div className="space-y-1 sm:col-span-3">
                            <Label className="text-[11px] text-muted-foreground">Link Google Maps (Opsional)</Label>
                            <Input
                              placeholder="https://maps.google.com/?q=..."
                              value={formData.jemputMapsUrl}
                              onChange={(e) => setFormData({ ...formData, jemputMapsUrl: e.target.value })}
                              className="bg-input-background border-border h-9 text-xs font-mono"
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 5. ALAMAT PENGANTARAN DOKUMEN */}
                    <div className="space-y-4 p-4 sm:p-5 rounded-xl border border-border/70 bg-card shadow-xs">
                      <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5 pb-2 border-b border-border/60">
                        <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        5. Alamat Pengantaran Dokumen
                      </h4>

                      <div className="flex items-center gap-2 px-1">
                        <Checkbox
                          id="sameAddress"
                          checked={isSameAddress}
                          onCheckedChange={(checked) => setIsSameAddress(Boolean(checked))}
                        />
                        <label htmlFor="sameAddress" className="text-xs text-foreground cursor-pointer select-none">
                          Alamat Pengantaran Dokumen sama dengan Alamat Penjemputan
                        </label>
                      </div>

                      {!isSameAddress && (
                        <div className="p-3.5 rounded-lg border border-border bg-muted/20 space-y-3">
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="space-y-1 sm:col-span-3">
                              <Label className="text-[11px] text-muted-foreground">Detail Alamat / Jalan Pengantaran</Label>
                              <Input
                                placeholder="Nama jalan atau gedung tujuan pengantaran"
                                value={formData.antarDetail}
                                onChange={(e) => setFormData({ ...formData, antarDetail: e.target.value })}
                                className="bg-input-background border-border h-9 text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px] text-muted-foreground">Kota / Kabupaten</Label>
                              <Input
                                value={formData.antarKota}
                                onChange={(e) => setFormData({ ...formData, antarKota: e.target.value })}
                                className="bg-input-background border-border h-9 text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px] text-muted-foreground">Kecamatan</Label>
                              <Input
                                value={formData.antarKecamatan}
                                onChange={(e) => setFormData({ ...formData, antarKecamatan: e.target.value })}
                                className="bg-input-background border-border h-9 text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px] text-muted-foreground">Kelurahan / Desa</Label>
                              <Input
                                value={formData.antarKelurahan}
                                onChange={(e) => setFormData({ ...formData, antarKelurahan: e.target.value })}
                                className="bg-input-background border-border h-9 text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px] text-muted-foreground">RT / RW</Label>
                              <Input
                                value={formData.antarRtRw}
                                onChange={(e) => setFormData({ ...formData, antarRtRw: e.target.value })}
                                className="bg-input-background border-border h-9 text-xs font-mono"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px] text-muted-foreground">Nomor</Label>
                              <Input
                                value={formData.antarNomor}
                                onChange={(e) => setFormData({ ...formData, antarNomor: e.target.value })}
                                className="bg-input-background border-border h-9 text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px] text-muted-foreground">Landmark</Label>
                              <Input
                                value={formData.antarLandmark}
                                onChange={(e) => setFormData({ ...formData, antarLandmark: e.target.value })}
                                className="bg-input-background border-border h-9 text-xs"
                              />
                            </div>
                            <div className="space-y-1 sm:col-span-3">
                              <Label className="text-[11px] text-muted-foreground">Link Google Maps</Label>
                              <Input
                                value={formData.antarMapsUrl}
                                onChange={(e) => setFormData({ ...formData, antarMapsUrl: e.target.value })}
                                className="bg-input-background border-border h-9 text-xs font-mono"
                              />
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {/* STEP 1 NAVIGATION BUTTONS */}
                <div className="flex justify-end gap-2.5 pt-3 border-t border-border/60">
                    <Button
                      type="button"
                      variant="outline"
                      className="h-9 text-xs"
                      onClick={() => setShowResetConfirm(true)}
                    >
                      Reset
                    </Button>
                  <Button
                    type="button"
                    onClick={handleNextStep1}
                    className="h-9 text-xs bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 shadow-xs font-semibold px-4"
                  >
                    <span>Lanjut ke Dokumen & Pembayaran</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </motion.div>
            )}

            {/* ======================================================== */}
            {/* STEP 2: DOKUMEN KENDARAAN (REAL UPLOAD UI)                */}
            {/* ======================================================== */}
            {currentStep === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 10 }}
                className="space-y-5"
              >
                {/* Read-only Daftar Dokumen Persyaratan Layanan (Unggah dilakukan di Stage 3 Order Tracking) */}
                <div className="space-y-1.5 pb-2 border-b border-border/60">
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-3.5 h-3.5 text-primary" />
                    Daftar Dokumen Persyaratan Layanan
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
                    Daftar persyaratan dokumen sesuai jenis pengurusan yang dipilih. Pengunggahan dan verifikasi berkas fisik dilakukan pada tahap <strong>Verifikasi Dokumen Fisik (Stage 3)</strong> di menu Order Tracking.
                  </p>
                </div>

                <div className="p-3.5 rounded-lg border border-border bg-muted/20 space-y-2">
                  <ul className="space-y-1.5">
                    {dynamicDocRequirements.map((item: any, idx: number) => (
                      <li
                        key={item.key || idx}
                        className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded bg-card border border-border/70"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-primary/10 text-primary text-[10px] font-mono flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <span className="font-medium text-foreground truncate">
                            {item.cleanName || item.label}
                          </span>
                        </div>
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] px-1.5 py-0 shrink-0",
                            item.isOptional
                              ? "text-muted-foreground border-border"
                              : "border-amber-500/30 text-amber-700 dark:text-amber-400 bg-amber-500/5"
                          )}
                        >
                          {item.isOptional ? "Opsional" : "Wajib"}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </div>

                  <div className="pt-6 pb-2 border-b border-border/60">
                    <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                      <CreditCard className="w-3.5 h-3.5 text-primary" />
                      Skema & Metode Pembayaran Serta Ringkasan Order
                    </h4>
                  </div>
                {/* 1. SKEMA & METODE PEMBAYARAN */}
                <div className="space-y-4">
                  {/* Scheme Selection (Decision 1) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Bayar di Awal */}
                    <div
                      onClick={() => setFormData({ ...formData, tipePembayaran: "Bayar di Awal" })}
                      className={cn(
                        "p-3.5 rounded-xl border cursor-pointer transition-all flex items-start gap-3",
                        formData.tipePembayaran === "Bayar di Awal"
                          ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary/30"
                          : "border-border bg-card text-muted-foreground hover:bg-muted/30"
                      )}
                    >
                      <div
                        className={cn(
                          "w-4 h-4 rounded-full border mt-0.5 flex items-center justify-center shrink-0",
                          formData.tipePembayaran === "Bayar di Awal"
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground"
                        )}
                      >
                        {formData.tipePembayaran === "Bayar di Awal" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                      <div>
                        <p className="font-semibold text-xs text-foreground">Bayar di Awal</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Pelunasan di depan saat order diinput di loket biro jasa.
                        </p>
                      </div>
                    </div>

                    {/* Bayar di Akhir */}
                    <div
                      onClick={() => setFormData({ ...formData, tipePembayaran: "Bayar di Akhir", metodePembayaran: "", paymentMethodId: "", nominalDibayarAwal: "" })}
                      className={cn(
                        "p-3.5 rounded-xl border cursor-pointer transition-all flex items-start gap-3",
                        formData.tipePembayaran === "Bayar di Akhir"
                          ? "border-primary bg-primary/5 text-foreground ring-1 ring-primary/30"
                          : "border-border bg-card text-muted-foreground hover:bg-muted/30"
                      )}
                    >
                      <div
                        className={cn(
                          "w-4 h-4 rounded-full border mt-0.5 flex items-center justify-center shrink-0",
                          formData.tipePembayaran === "Bayar di Akhir"
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-muted-foreground"
                        )}
                      >
                        {formData.tipePembayaran === "Bayar di Akhir" && <div className="w-1.5 h-1.5 rounded-full bg-white" />}
                      </div>
                      <div>
                        <p className="font-semibold text-xs text-foreground">Bayar di Akhir</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Pelunasan saat pengerjaan selesai / serah terima dokumen (COD).
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Dynamic Payment Details */}
                  {formData.tipePembayaran === "Bayar di Awal" ? (
                    <div className="p-4 rounded-xl border border-primary/20 bg-primary/5 space-y-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold text-foreground">
                          Metode Pembayaran <span className="text-destructive">*</span>
                        </Label>
                        {pmError && activeMethods.length === 0 ? (
                          <div className="p-2.5 rounded-lg border border-destructive/40 bg-destructive/10 text-xs text-destructive flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <span className="flex items-center gap-1.5 font-medium">
                              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                              <span>Gagal memuat metode pembayaran: {pmError}</span>
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void refreshPaymentMethods()}
                              className="h-7 px-2.5 text-[11px] border-destructive/40 text-destructive hover:bg-destructive/15 shrink-0 gap-1"
                            >
                              <RefreshCw className="w-3 h-3" />
                              <span>Muat Ulang</span>
                            </Button>
                          </div>
                        ) : (
                          <Select
                            disabled={isPmLoading && activeMethods.length === 0}
                            value={formData.paymentMethodId || ""}
                            onValueChange={(methodId) => {
                              const picked = activeMethods?.find((m) => m.id === methodId);
                              setFormData({
                                ...formData,
                                paymentMethodId: picked?.id || methodId,
                                metodePembayaran: picked?.nama_metode || "",
                              });
                              setStep2Errors((prev) => ({ ...prev, metodePembayaran: undefined }));
                              setSubmitError(null);
                            }}
                          >
                            <SelectTrigger className={cn("bg-input-background h-9 text-xs", step2Errors.metodePembayaran ? "border-destructive ring-1 ring-destructive/40" : "border-border")}>
                              <SelectValue
                                placeholder={
                                  isPmLoading && activeMethods.length === 0
                                    ? "Memuat metode pembayaran..."
                                    : "Pilih saluran pembayaran"
                                }
                              />
                            </SelectTrigger>
                            <SelectContent>
                              {isPmLoading && activeMethods.length === 0 ? (
                                <div className="py-2 px-3 text-xs text-muted-foreground flex items-center gap-1.5">
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                                  <span>Memuat metode pembayaran dari database...</span>
                                </div>
                              ) : activeMethods && activeMethods.length > 0 ? (
                                activeMethods.map((m) => (
                                  <SelectItem key={m.id} value={m.id} className="text-xs">
                                    {formatPaymentMethodDropdownLabel(m)}
                                  </SelectItem>
                                ))
                              ) : (
                                <div className="py-2 px-3 text-xs text-muted-foreground">Tidak ada metode pembayaran aktif</div>
                              )}
                            </SelectContent>
                          </Select>
                        )}
                        {step2Errors.metodePembayaran && (
                          <p className="text-[11px] text-destructive font-medium">{step2Errors.metodePembayaran}</p>
                        )}
                      </div>

                      {/* Transfer / Bank details dynamically from selected Master Data method */}
                      {(() => {
                        const matchedPm = formData.paymentMethodId
                          ? activeMethods?.find((m) => m.id === formData.paymentMethodId)
                          : undefined;
                        if (!matchedPm) return null;
                        const isCashSelected = isCashPaymentString(
                          matchedPm.bank || matchedPm.nama_metode
                        );
                        const isTransfer = !isCashSelected;
                        if (!isTransfer) return null;

                        const bankName =
                          matchedPm.bank ||
                          formatPaymentMethodDisplayLabel(
                            { nama_metode: matchedPm.nama_metode, bank: matchedPm.bank },
                            { fallback: "Transfer Bank" }
                          );
                        const accNo = matchedPm.nomor_rekening || "";
                        const accName = matchedPm.nama_rekening || "";

                        return (
                          <div className="p-3 rounded-lg border border-border bg-card text-xs space-y-2">
                            <p className="font-medium text-foreground text-xs flex items-center gap-1.5">
                              <Building className="w-3.5 h-3.5 text-primary" />
                              Rekening Resmi Penerimaan SUN89:
                            </p>
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-md bg-muted/30 border border-border/60">
                              <div>
                                <p className="font-semibold text-foreground text-xs">{bankName}</p>
                                <p className="font-mono text-sm font-bold text-primary mt-0.5">{accNo || "—"}</p>
                                {accName && <p className="text-[11px] text-muted-foreground">a.n. {accName}</p>}
                              </div>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!accNo}
                                onClick={() => handleCopy(accNo.replace(/[^0-9]/g, ""), "bank")}
                                className="h-8 text-xs gap-1.5 shrink-0"
                              >
                                {copiedBank ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                                {copiedBank ? "Tersalin" : "Salin Rekening"}
                              </Button>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Cash at counter */}
                      {(() => {
                        const matchedPm = formData.paymentMethodId
                          ? activeMethods?.find((m) => m.id === formData.paymentMethodId)
                          : undefined;
                        return Boolean(
                          matchedPm && isCashPaymentString(matchedPm.bank || matchedPm.nama_metode)
                        );
                      })() && (
                        <div className="p-3 rounded-lg border border-border bg-card text-xs flex items-center gap-2.5">
                          <AlertCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <p className="text-muted-foreground">
                            Uang tunai diterima langsung oleh petugas loket/kasir kantor dan akan diverifikasi pada Stage 1.
                          </p>
                        </div>
                      )}

                      {/* Nominal Dibayar di Awal */}
                      <div className="pt-2 border-t border-primary/20 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                            <Banknote className="w-3.5 h-3.5 text-primary" />
                            Nominal Dibayar di Awal <span className="text-destructive">*</span>
                          </Label>
                          <button
                            type="button"
                            onClick={() => setFormData({ ...formData, nominalDibayarAwal: String(cost.total) })}
                            className="text-[11px] font-medium text-primary hover:underline cursor-pointer flex items-center gap-1"
                          >
                            <span>Sesuai Total Estimasi (Rp {cost.total.toLocaleString("id-ID")})</span>
                          </button>
                        </div>

                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 font-bold text-xs text-muted-foreground">
                            Rp
                          </span>
                          <Input
                            type="text"
                            inputMode="numeric"
                            placeholder="0"
                            value={formatNominalThousands(formData.nominalDibayarAwal)}
                            onChange={(e) => {
                              const raw = parseNominalDigits(e.target.value);
                              setFormData({ ...formData, nominalDibayarAwal: raw });
                              setStep2Errors((prev) => ({ ...prev, nominalDibayarAwal: undefined }));
                              setSubmitError(null);
                            }}
                            className={cn(
                              "pl-9 bg-background h-9 text-xs font-mono font-bold tabular-nums",
                              step2Errors.nominalDibayarAwal ? "border-destructive ring-1 ring-destructive/40" : "border-border"
                            )}
                          />
                        </div>
                        {step2Errors.nominalDibayarAwal && (
                          <p className="text-[11px] text-destructive font-medium">{step2Errors.nominalDibayarAwal}</p>
                        )}

                        {/* Dynamic Calculation Helper */}
                        {(() => {
                          const parsed = parseFloat(formData.nominalDibayarAwal.replace(/[^0-9]/g, "")) || 0;
                          if (!formData.nominalDibayarAwal) {
                            return (
                              <p className="text-[11px] text-muted-foreground">
                                Masukkan nominal aktual rupiah yang dibayarkan pelanggan saat order di loket (Total Estimasi: Rp {cost.total.toLocaleString("id-ID")}).
                              </p>
                            );
                          }
                          if (parsed < cost.total) {
                            const sisa = cost.total - parsed;
                            return (
                              <div className="p-2.5 rounded-lg border border-amber-500/20 bg-amber-500/5 text-xs flex items-center justify-between gap-2">
                                <span className="text-amber-700 dark:text-amber-400 font-medium text-[11px]">
                                  Kurang Bayar: Sisa kewajiban Rp {sisa.toLocaleString("id-ID")} akan dicatat di tagihan dan ditagihkan saat penyerahan berkas.
                                </span>
                                <Badge variant="outline" className="text-[10px] shrink-0 bg-amber-500/10 text-amber-600 border-amber-500/20">
                                  Kurang Bayar
                                </Badge>
                              </div>
                            );
                          } else if (parsed === cost.total) {
                            return (
                              <div className="p-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 text-xs flex items-center justify-between gap-2">
                                <span className="text-emerald-700 dark:text-emerald-400 font-medium text-[11px]">
                                  Lunas: Nominal pas sesuai 100% total tagihan estimasi (Rp {cost.total.toLocaleString("id-ID")}).
                                </span>
                                <Badge variant="outline" className="text-[10px] shrink-0 bg-emerald-500/10 text-emerald-600 border-emerald-500/20">
                                  Lunas Pas
                                </Badge>
                              </div>
                            );
                          } else {
                            const kelebihan = parsed - cost.total;
                            return (
                              <div className="p-2.5 rounded-lg border border-blue-500/20 bg-blue-500/5 text-xs flex items-center justify-between gap-2">
                                <span className="text-blue-700 dark:text-blue-400 font-medium text-[11px]">
                                  Kelebihan Bayar: Rp {kelebihan.toLocaleString("id-ID")}. Kelebihan akan dialokasikan ke Cashback Terpending setelah penjemputan berkas selesai.
                                </span>
                                <Badge variant="outline" className="text-[10px] shrink-0 bg-blue-500/10 text-blue-600 border-blue-500/20">
                                  Kelebihan Bayar
                                </Badge>
                              </div>
                            );
                          }
                        })()}
                      </div>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-lg border border-border bg-muted/20 text-xs text-muted-foreground flex items-center gap-2.5">
                      <AlertCircle className="w-4 h-4 text-primary shrink-0" />
                      <span>
                        Skema Bayar di Akhir: Pembayaran ditagihkan saat seluruh dokumen selesai diproses dan diantar kembali ke klien (Stage 7 & 8).
                      </span>
                    </div>
                  )}
                </div>

                {/* 2. RINGKASAN ORDER & RINCIAN BIAYA */}
                <div className="p-4 rounded-xl border border-primary/25 bg-primary/5 space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-border/60">
                    <h4 className="text-xs font-semibold text-primary uppercase tracking-wider flex items-center gap-2">
                      <Calculator className="w-3.5 h-3.5" />
                      Ringkasan Order & Rincian Biaya
                    </h4>
                    <Badge variant="outline" className="text-[10px] bg-background">
                      {formData.metodeLayanan}
                    </Badge>
                  </div>

                  {/* Summary Overview Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-lg bg-card/60 border border-border/50 text-xs">
                    <div>
                      <p className="text-[11px] text-muted-foreground">Nama Customer</p>
                      <p className="font-semibold text-foreground">{formData.customer || "-"}</p>
                      <p className="text-[11px] text-muted-foreground font-mono">{formData.nomorHP || "-"}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Kendaraan & Nomor Polisi</p>
                      <p className="font-semibold text-foreground">{formData.jenisKendaraan} ({formData.tahunKendaraan})</p>
                      <p className="text-xs font-mono font-bold text-primary">{getCombinedNopol() || "-"}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Jenis Pengurusan & Metode</p>
                      <p className="font-semibold text-foreground">{formData.layanan || "-"}</p>
                      <p className="text-[11px] text-muted-foreground">{formData.metodeLayanan}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Samsat Asal → Tujuan</p>
                      <p className="font-semibold text-foreground">
                        {requiresSamsatTujuan
                          ? `${formData.wilayahSamsatAsal} → ${formData.wilayahSamsatTujuan || "Belum dipilih"}`
                          : formData.wilayahSamsatAsal}
                      </p>
                      <p className="text-[11px] text-muted-foreground">Skema: {formData.tipePembayaran}</p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Masa Berlaku PKB S/D</p>
                      <p className="font-mono font-semibold text-foreground">
                        {formatIsoToDDMMYYYY(formData.pkbBerlakuSd) || formData.pkbBerlakuSd || "-"}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-muted-foreground">Masa Berlaku STNK</p>
                      <p className="font-mono font-semibold text-foreground">
                        {formatIsoToDDMMYYYY(formData.masaBerlakuStnk) || "-"}
                      </p>
                    </div>
                  </div>

                  {/* Itemized Cost Breakdown */}
                  <div className="space-y-3 text-xs">
                    {cost.isR4Annual && cost.r4Result ? (
                      <div className="space-y-3 pb-2.5 border-b border-border/60">
                        {/* Header Banner */}
                        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-primary/5 border border-primary/20 text-xs">
                          <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-primary" />
                            <div>
                              <span className="font-semibold text-foreground">
                                Durasi Keterlambatan: {cost.r4Result.durasiKeterlambatan}
                              </span>
                              <span className="text-muted-foreground text-[11px] block">
                                {cost.r4Result.tahunTunggakan} Tahun, {cost.r4Result.bulanTunggakan} Bulan
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px] font-mono bg-background">
                              Template R4 Tahunan
                            </Badge>
                          </div>
                        </div>

                        {/* Group 1: Pokok & Denda PKB */}
                        {(() => {
                          const pkbGroup = resolveStep2PkbGroupLines({
                            result: cost.r4Result!,
                            isManualPkb: hasExplicitManualOverride(generalCostFields.pkb),
                            manualPkbAmount: (cost.snapshot as any)?.generalCostVariables?.items?.pkb?.estimatedAmount ?? 0,
                            opsenPkbAmount: Number(cost.snapshot?.opsenPkb || 0),
                            isManualOpsenPkb: hasExplicitManualOverride(generalCostFields.opsenPkb),
                            includeZeroLines: true,
                            generalSnap: (cost.snapshot as any)?.generalCostVariables,
                          });
                          return (
                            <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                              <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-blue-500" />
                                  1. Pokok & Denda PKB
                                </span>
                                <span className="font-mono tabular-nums text-primary font-bold">
                                  Rp {pkbGroup.headerTotal.toLocaleString("id-ID")}
                                </span>
                              </div>
                              <div className="space-y-1 text-xs pl-2">
                                {pkbGroup.rows.map((row) => (
                                  <div key={row.id} className="flex justify-between items-center">
                                    <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", (row.isExcludedFromTotal || row.includesInTotal === false) && "line-through opacity-75")}>
                                      <span>{row.label}:</span>
                                      {row.isManualOverride && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                          Manual
                                        </Badge>
                                      )}
                                      {(row.isExcludedFromTotal || row.includesInTotal === false) && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                          Di luar total
                                        </Badge>
                                      )}
                                      {row.explanationId && (
                                        <button
                                          type="button"
                                          onClick={() => handleOpenExplanation(row.explanationId!)}
                                          className="text-muted-foreground/60 hover:text-primary transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                          aria-label={`Lihat rumus & cara hitung ${row.label}`}
                                          title={`Lihat rumus & cara hitung ${row.label}`}
                                        >
                                          <HelpCircle className="w-3 h-3" />
                                        </button>
                                      )}
                                    </span>
                                    <span className={cn("font-mono tabular-nums", (row.isExcludedFromTotal || row.includesInTotal === false) ? "line-through text-muted-foreground" : row.isAdjustment ? "text-amber-700 dark:text-amber-400" : row.isPenalty ? (row.amount > 0 ? "text-destructive" : "text-muted-foreground") : "")}>
                                      {row.amount < 0
                                        ? `-Rp ${Math.abs(row.amount).toLocaleString("id-ID")}`
                                        : `Rp ${row.amount.toLocaleString("id-ID")}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}

                        {/* Group 2: Pokok & Denda SWDKLLJ */}
                        {(() => {
                          const swdGroup = resolveStep2SwdklljGroupLines({
                            result: cost.r4Result!,
                            isManualSwdkllj: hasExplicitManualOverride(generalCostFields.swdkllj),
                            manualSwdklljAmount: (cost.snapshot as any)?.generalCostVariables?.items?.swdkllj?.estimatedAmount ?? 0,
                            includeZeroLines: true,
                            generalSnap: (cost.snapshot as any)?.generalCostVariables,
                          });
                          return (
                            <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                              <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                                  2. Pokok & Denda SWDKLLJ
                                </span>
                                <span className="font-mono tabular-nums text-primary font-bold">
                                  Rp {swdGroup.headerTotal.toLocaleString("id-ID")}
                                </span>
                              </div>
                              <div className="space-y-1 text-xs pl-2">
                                {swdGroup.rows.map((row) => (
                                  <div key={row.id} className="flex justify-between items-center">
                                    <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", (row.isExcludedFromTotal || row.includesInTotal === false) && "line-through opacity-75")}>
                                      <span>{row.label}:</span>
                                      {row.isManualOverride && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                          Manual
                                        </Badge>
                                      )}
                                      {(row.isExcludedFromTotal || row.includesInTotal === false) && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                          Di luar total
                                        </Badge>
                                      )}
                                      {row.explanationId && (
                                        <button
                                          type="button"
                                          onClick={() => handleOpenExplanation(row.explanationId!)}
                                          className="text-muted-foreground/60 hover:text-primary transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                          aria-label={`Lihat tarif & rumus ${row.label}`}
                                          title={`Lihat tarif & rumus ${row.label}`}
                                        >
                                          <HelpCircle className="w-3 h-3" />
                                        </button>
                                      )}
                                    </span>
                                    <span className={cn("font-mono tabular-nums", (row.isExcludedFromTotal || row.includesInTotal === false) ? "line-through text-muted-foreground" : row.isAdjustment ? "text-amber-700 dark:text-amber-400" : row.isPenalty ? (row.amount > 0 ? "text-destructive" : "text-muted-foreground") : "")}>
                                      {row.amount < 0
                                        ? `-Rp ${Math.abs(row.amount).toLocaleString("id-ID")}`
                                        : `Rp ${row.amount.toLocaleString("id-ID")}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}

                        {/* Group 3: Administrasi & Jasa */}
                        <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                          <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-500" />
                              3. Administrasi & Jasa
                            </span>
                            <span className="font-mono tabular-nums text-primary font-bold">
                              Rp {cost.r4Result.totalAdminDanJasa.toLocaleString("id-ID")}
                            </span>
                          </div>
                          <div className="space-y-1 text-xs pl-2">
                            {(() => {
                              const cetakItem = cost.r4Result!.items.find((i) => i.id === "cetak-skp");
                              const jasaItem = cost.r4Result!.items.find((i) => i.id === "jasa");
                              return (
                                <>
                                  <div className="flex justify-between items-center">
                                    <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", cetakItem?.includesInTotal === false && "line-through opacity-75")}>
                                      <span>Proses dan ACC ID:</span>
                                      {cetakItem?.includesInTotal === false && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                          Di luar total
                                        </Badge>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenExplanation("cetak-skp")}
                                        className="text-muted-foreground/60 hover:text-primary transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        aria-label="Lihat aturan Proses dan ACC ID"
                                        title="Lihat aturan Proses dan ACC ID"
                                      >
                                        <HelpCircle className="w-3 h-3" />
                                      </button>
                                    </span>
                                    <span className={cn("font-mono tabular-nums", cetakItem?.includesInTotal === false && "line-through text-muted-foreground")}>
                                      Rp {(cetakItem?.amount || 0).toLocaleString("id-ID")}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                    <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", jasaItem?.includesInTotal === false && "line-through opacity-75")}>
                                      <span>Jasa Pengurusan Biro:</span>
                                      {jasaItem?.includesInTotal === false && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                          Di luar total
                                        </Badge>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenExplanation("jasa")}
                                        className="text-muted-foreground/60 hover:text-primary transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        aria-label="Lihat tarif Jasa Biro SUN89"
                                        title="Lihat tarif Jasa Biro SUN89"
                                      >
                                        <HelpCircle className="w-3 h-3" />
                                      </button>
                                    </span>
                                    <span className={cn("font-mono tabular-nums", jasaItem?.includesInTotal === false && "line-through text-muted-foreground")}>
                                      Rp {(jasaItem?.amount || 0).toLocaleString("id-ID")}
                                    </span>
                                  </div>
                                </>
                              );
                            })()}
                            {(cost.r4Result.items || [])
                              .filter(
                                (i) =>
                                  i.category === "ADMIN" &&
                                  i.id !== "cetak-skp" &&
                                  (i.amount > 0 || i.includesInTotal === false) &&
                                  cost.breakdown?.find((b: any) => b.itemId === i.id)?.showInBreakdown !== false
                              )
                              .map((adminItem) => (
                                <div key={adminItem.id} className="flex justify-between items-center">
                                  <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", adminItem.includesInTotal === false && "line-through opacity-75")}>
                                    <span>{adminItem.name}:</span>
                                    {adminItem.includesInTotal === false && (
                                      <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                        Di luar total
                                      </Badge>
                                    )}
                                  </span>
                                  <span className={cn("font-mono tabular-nums", adminItem.includesInTotal === false && "line-through text-muted-foreground")}>
                                    Rp {adminItem.amount.toLocaleString("id-ID")}
                                  </span>
                                </div>
                              ))}
                          </div>
                        </div>

                        {/* Group 4: Biaya Insidental (bila ada nilai) */}
                        {(cost.r4Result.items || []).some((i) => i.category === "INSIDENTAL" && (i.amount > 0 || i.includesInTotal === false) && cost.breakdown?.find((b: any) => b.itemId === i.id)?.showInBreakdown !== false) && (
                          <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                            <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-purple-500" />
                                4. Biaya Insidental
                              </span>
                              <span className="font-mono tabular-nums text-primary font-bold">
                                Rp {cost.r4Result.totalInsidental.toLocaleString("id-ID")}
                              </span>
                            </div>
                            <div className="space-y-1 text-xs pl-2">
                              {cost.r4Result.items
                                .filter((i) => i.category === "INSIDENTAL" && (i.amount > 0 || i.includesInTotal === false) && cost.breakdown?.find((b: any) => b.itemId === i.id)?.showInBreakdown !== false)
                                .map((item) => (
                                  <div key={item.id} className="flex justify-between items-center">
                                    <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", item.includesInTotal === false && "line-through opacity-75")}>
                                      <span>{item.name}:</span>
                                      {item.includesInTotal === false && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                          Di luar total
                                        </Badge>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenExplanation("insidental")}
                                        className="text-muted-foreground/60 hover:text-primary transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        aria-label="Lihat penjelasan biaya insidental"
                                        title="Lihat penjelasan biaya insidental"
                                      >
                                        <HelpCircle className="w-3 h-3" />
                                      </button>
                                    </span>
                                    <span className={cn("font-mono tabular-nums", item.includesInTotal === false && "line-through text-muted-foreground")}>Rp {item.amount.toLocaleString("id-ID")}</span>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}

                        {renderOperationalExtrasCards()}
                      </div>
                    ) : cost.isR2Annual && cost.r2Result ? (
                      <div className="space-y-3 pb-2.5 border-b border-border/60">
                        {/* Header Banner */}
                        {/* Header Banner */}
                        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-emerald-500/5 border border-emerald-500/20 text-xs">
                          <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-emerald-600" />
                            <div>
                              <span className="font-semibold text-foreground">
                                Durasi Keterlambatan: {cost.r2Result.durasiKeterlambatan}
                              </span>
                              <span className="text-muted-foreground text-[11px] block">
                                {cost.r2Result.tahunTunggakan} Tahun, Denda: {cost.r2Result.bulanTunggakan} Bulan
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px] font-mono bg-background text-emerald-600 border-emerald-500/30">
                              Template R2 Tahunan
                            </Badge>
                          </div>
                        </div>

                        {/* Group 1: Pokok & Denda PKB */}
                        {(() => {
                          const pkbGroup = resolveStep2PkbGroupLines({
                            result: cost.r2Result!,
                            isManualPkb: hasExplicitManualOverride(generalCostFields.pkb),
                            manualPkbAmount: (cost.snapshot as any)?.generalCostVariables?.items?.pkb?.estimatedAmount ?? 0,
                            opsenPkbAmount: Number(cost.snapshot?.opsenPkb || 0),
                            isManualOpsenPkb: hasExplicitManualOverride(generalCostFields.opsenPkb),
                            includeZeroLines: true,
                            generalSnap: (cost.snapshot as any)?.generalCostVariables,
                          });
                          return (
                            <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                              <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-blue-500" />
                                  1. Pokok & Denda PKB
                                </span>
                                <span className="font-mono tabular-nums text-primary font-bold">
                                  Rp {pkbGroup.headerTotal.toLocaleString("id-ID")}
                                </span>
                              </div>
                                <div className="space-y-1 text-xs pl-2">
                                 {pkbGroup.rows.map((row) => (
                                   <div key={row.id} className="flex justify-between items-center">
                                     <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", (row.isExcludedFromTotal || row.includesInTotal === false) && "line-through opacity-75")}>
                                       <span>{row.label}:</span>
                                       {row.isManualOverride && (
                                         <Badge variant="outline" className="text-[10px] px-1 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                           Manual
                                         </Badge>
                                       )}
                                       {(row.isExcludedFromTotal || row.includesInTotal === false) && (
                                         <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                           Di luar total
                                         </Badge>
                                       )}
                                      {row.explanationId && (
                                        <button
                                          type="button"
                                          onClick={() => handleOpenExplanation(row.explanationId!)}
                                          className="text-muted-foreground/60 hover:text-emerald-600 transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                          aria-label={`Lihat rumus & cara hitung ${row.label}`}
                                          title={`Lihat rumus & cara hitung ${row.label}`}
                                        >
                                          <HelpCircle className="w-3 h-3" />
                                        </button>
                                      )}
                                    </span>
                                    <span className={cn("font-mono tabular-nums", row.isAdjustment ? "text-amber-700 dark:text-amber-400" : row.isPenalty ? (row.amount > 0 ? "text-destructive" : "text-muted-foreground") : "")}>
                                      {row.amount < 0
                                        ? `-Rp ${Math.abs(row.amount).toLocaleString("id-ID")}`
                                        : `Rp ${row.amount.toLocaleString("id-ID")}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}

                        {/* Group 2: Pokok & Denda SWDKLLJ (Motor) */}
                        {(() => {
                          const swdGroup = resolveStep2SwdklljGroupLines({
                            result: cost.r2Result!,
                            isManualSwdkllj: hasExplicitManualOverride(generalCostFields.swdkllj),
                            manualSwdklljAmount: (cost.snapshot as any)?.generalCostVariables?.items?.swdkllj?.estimatedAmount ?? 0,
                            includeZeroLines: true,
                            generalSnap: (cost.snapshot as any)?.generalCostVariables,
                          });
                          return (
                            <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                              <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                                  2. Pokok & Denda SWDKLLJ (Motor)
                                </span>
                                <span className="font-mono tabular-nums text-primary font-bold">
                                  Rp {swdGroup.headerTotal.toLocaleString("id-ID")}
                                </span>
                              </div>
                              <div className="space-y-1 text-xs pl-2">
                                {swdGroup.rows.map((row) => (
                                  <div key={row.id} className="flex justify-between items-center">
                                    <span className="text-muted-foreground flex items-center gap-1">
                                      <span>{row.label}:</span>
                                      {row.isManualOverride && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                          Manual
                                        </Badge>
                                      )}
                                      {row.explanationId && (
                                        <button
                                          type="button"
                                          onClick={() => handleOpenExplanation(row.explanationId!)}
                                          className="text-muted-foreground/60 hover:text-emerald-600 transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                          aria-label={`Lihat tarif ${row.label}`}
                                          title={`Lihat tarif ${row.label}`}
                                        >
                                          <HelpCircle className="w-3 h-3" />
                                        </button>
                                      )}
                                    </span>
                                    <span className={cn("font-mono tabular-nums", row.isAdjustment ? "text-amber-700 dark:text-amber-400" : row.isPenalty ? (row.amount > 0 ? "text-destructive" : "text-muted-foreground") : "")}>
                                      {row.amount < 0
                                        ? `-Rp ${Math.abs(row.amount).toLocaleString("id-ID")}`
                                        : `Rp ${row.amount.toLocaleString("id-ID")}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}

                        {/* Group 3: Administrasi, Proses & Jasa */}
                        <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                          <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                            <span className="flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-500" />
                              3. Administrasi, Proses & Jasa
                            </span>
                            <span className="font-mono tabular-nums text-primary font-bold">
                              Rp {cost.r2Result.totalAdminDanJasa.toLocaleString("id-ID")}
                            </span>
                          </div>
                          <div className="space-y-1 text-xs pl-2">
                            {(() => {
                              const cetakItemR2 = cost.r2Result!.items.find((i) => i.id === "cetak-skp");
                              const jasaItemR2 = cost.r2Result!.items.find((i) => i.id === "jasa");
                              return (
                                <>
                                  <div className="flex justify-between items-center">
                                    <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", cetakItemR2?.includesInTotal === false && "line-through opacity-75")}>
                                      <span>Proses dan ACC ID:</span>
                                      {cetakItemR2?.includesInTotal === false && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                          Di luar total
                                        </Badge>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenExplanation("cetak-skp")}
                                        className="text-muted-foreground/60 hover:text-emerald-600 transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        aria-label="Lihat aturan Proses dan ACC ID"
                                        title="Lihat aturan Proses dan ACC ID"
                                      >
                                        <HelpCircle className="w-3 h-3" />
                                      </button>
                                    </span>
                                    <span className={cn("font-mono tabular-nums", cetakItemR2?.includesInTotal === false && "line-through text-muted-foreground")}>
                                      Rp {(cetakItemR2?.amount || 0).toLocaleString("id-ID")}
                                    </span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                    <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", jasaItemR2?.includesInTotal === false && "line-through opacity-75")}>
                                      <span>Jasa Pengurusan Biro:</span>
                                      {jasaItemR2?.includesInTotal === false && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                          Di luar total
                                        </Badge>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenExplanation("jasa")}
                                        className="text-muted-foreground/60 hover:text-emerald-600 transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        aria-label="Lihat tarif Jasa Pengurusan Motor"
                                        title="Lihat tarif Jasa Pengurusan Motor"
                                      >
                                        <HelpCircle className="w-3 h-3" />
                                      </button>
                                    </span>
                                    <span className={cn("font-mono tabular-nums", jasaItemR2?.includesInTotal === false && "line-through text-muted-foreground")}>
                                      Rp {(jasaItemR2?.amount || 0).toLocaleString("id-ID")}
                                    </span>
                                  </div>
                                </>
                              );
                            })()}
                            {(cost.r2Result.items || [])
                              .filter(
                                (i) =>
                                  i.category === "ADMIN" &&
                                  i.id !== "cetak-skp" &&
                                  (i.amount > 0 || i.includesInTotal === false) &&
                                  cost.breakdown?.find((b: any) => b.itemId === i.id)?.showInBreakdown !== false
                              )
                              .map((adminItem) => (
                                <div key={adminItem.id} className="flex justify-between items-center">
                                  <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", adminItem.includesInTotal === false && "line-through opacity-75")}>
                                    <span>{adminItem.name}:</span>
                                    {adminItem.includesInTotal === false && (
                                      <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                        Di luar total
                                      </Badge>
                                    )}
                                  </span>
                                  <span className={cn("font-mono tabular-nums", adminItem.includesInTotal === false && "line-through text-muted-foreground")}>
                                    Rp {adminItem.amount.toLocaleString("id-ID")}
                                  </span>
                                </div>
                              ))}
                          </div>
                        </div>

                        {/* Group 4: Biaya Insidental (bila ada nilai) */}
                        {(cost.r2Result.items || []).some((i) => i.category === "INSIDENTAL" && (i.amount > 0 || i.includesInTotal === false) && cost.breakdown?.find((b: any) => b.itemId === i.id)?.showInBreakdown !== false) && (
                          <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                            <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-purple-500" />
                                4. Biaya Insidental
                              </span>
                              <span className="font-mono tabular-nums text-primary font-bold">
                                Rp {cost.r2Result.totalInsidental.toLocaleString("id-ID")}
                              </span>
                            </div>
                            <div className="space-y-1 text-xs pl-2">
                              {cost.r2Result.items
                                .filter((i) => i.category === "INSIDENTAL" && (i.amount > 0 || i.includesInTotal === false) && cost.breakdown?.find((b: any) => b.itemId === i.id)?.showInBreakdown !== false)
                                .map((item) => (
                                  <div key={item.id} className="flex justify-between items-center">
                                    <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", item.includesInTotal === false && "line-through opacity-75")}>
                                      <span>{item.name}:</span>
                                      {item.includesInTotal === false && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                          Di luar total
                                        </Badge>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenExplanation("insidental")}
                                        className="text-muted-foreground/60 hover:text-emerald-600 transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        aria-label="Lihat penjelasan biaya insidental"
                                        title="Lihat penjelasan biaya insidental"
                                      >
                                        <HelpCircle className="w-3 h-3" />
                                      </button>
                                    </span>
                                    <span className={cn("font-mono tabular-nums", item.includesInTotal === false && "line-through text-muted-foreground")}>Rp {item.amount.toLocaleString("id-ID")}</span>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}

                        {renderOperationalExtrasCards()}
                      </div>
                    ) : cost.isExtendedEstimation && cost.extResult && cost.extTemplate ? (
                      <div className="space-y-3 pb-2.5 border-b border-border/60">
                        {/* Header Banner */}
                        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-lg bg-purple-500/5 border border-purple-500/20 text-xs">
                          <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-purple-600" />
                            <div>
                              <span className="font-semibold text-foreground">
                                Durasi Keterlambatan: {cost.extResult.durasiKeterlambatan}
                              </span>
                              <span className="text-muted-foreground text-[11px] block">
                                {cost.extResult.tahunTunggakan} Tahun, Denda: {cost.extResult.bulanTunggakan} Bulan
                              </span>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="text-[10px] font-mono bg-background text-purple-600 border-purple-500/30">
                              {cost.extTemplate.name}
                            </Badge>
                          </div>
                        </div>

                        {/* Breakdown per Item Category */}
                        {/* 1. Pokok & Denda PKB */}
                        {(() => {
                          const extPkbGroup = resolveStep2PkbGroupLines({
                            result: cost.extResult!,
                            isManualPkb: hasExplicitManualOverride(generalCostFields.pkb),
                            manualPkbAmount: (cost.snapshot as any)?.generalCostVariables?.items?.pkb?.estimatedAmount ?? 0,
                            opsenPkbAmount: Number(cost.snapshot?.opsenPkb || 0),
                            isManualOpsenPkb: hasExplicitManualOverride(generalCostFields.opsenPkb),
                            includeZeroLines: false,
                            generalSnap: (cost.snapshot as any)?.generalCostVariables,
                          });
                          if (extPkbGroup.headerTotal <= 0 && extPkbGroup.rows.length === 0) return null;
                          return (
                            <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                              <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-blue-500" />
                                  1. Pokok & Denda PKB
                                </span>
                                <span className="font-mono tabular-nums text-primary font-bold">
                                  Rp {extPkbGroup.headerTotal.toLocaleString("id-ID")}
                                </span>
                              </div>
                              <div className="space-y-1 text-xs pl-2">
                                {extPkbGroup.rows.map((row) => (
                                  <div key={row.id} className="flex justify-between items-center">
                                    <span className="text-muted-foreground flex items-center gap-1">
                                      <span>{row.label}:</span>
                                      {row.isManualOverride && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                          Manual
                                        </Badge>
                                      )}
                                      {row.explanationId && (
                                        <button
                                          type="button"
                                          onClick={() => handleOpenExplanation(row.explanationId!)}
                                          className="text-muted-foreground/60 hover:text-purple-600 transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                          aria-label={`Lihat aturan ${row.label}`}
                                          title={`Lihat aturan ${row.label}`}
                                        >
                                          <HelpCircle className="w-3 h-3" />
                                        </button>
                                      )}
                                    </span>
                                    <span className={cn("font-mono tabular-nums", row.isAdjustment ? "text-amber-700 dark:text-amber-400" : row.isPenalty && row.amount > 0 ? "text-destructive" : "")}>
                                      {row.amount < 0
                                        ? `-Rp ${Math.abs(row.amount).toLocaleString("id-ID")}`
                                        : `Rp ${row.amount.toLocaleString("id-ID")}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}

                        {/* 2. Pokok & Denda SWDKLLJ */}
                        {(() => {
                          const extSwdGroup = resolveStep2SwdklljGroupLines({
                            result: cost.extResult!,
                            isManualSwdkllj: hasExplicitManualOverride(generalCostFields.swdkllj),
                            manualSwdklljAmount: (cost.snapshot as any)?.generalCostVariables?.items?.swdkllj?.estimatedAmount ?? 0,
                            includeZeroLines: false,
                            generalSnap: (cost.snapshot as any)?.generalCostVariables,
                          });
                          if (extSwdGroup.headerTotal <= 0 && extSwdGroup.rows.length === 0) return null;
                          return (
                            <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                              <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-amber-500" />
                                  2. Pokok & Denda SWDKLLJ
                                </span>
                                <span className="font-mono tabular-nums text-primary font-bold">
                                  Rp {extSwdGroup.headerTotal.toLocaleString("id-ID")}
                                </span>
                              </div>
                              <div className="space-y-1 text-xs pl-2">
                                {extSwdGroup.rows.map((row) => (
                                  <div key={row.id} className="flex justify-between items-center">
                                    <span className="text-muted-foreground flex items-center gap-1">
                                      <span>{row.label}:</span>
                                      {row.isManualOverride && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                          Manual
                                        </Badge>
                                      )}
                                      {row.explanationId && (
                                        <button
                                          type="button"
                                          onClick={() => handleOpenExplanation(row.explanationId!)}
                                          className="text-muted-foreground/60 hover:text-purple-600 transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                          aria-label={`Lihat aturan ${row.label}`}
                                          title={`Lihat aturan ${row.label}`}
                                        >
                                          <HelpCircle className="w-3 h-3" />
                                        </button>
                                      )}
                                    </span>
                                    <span className={cn("font-mono tabular-nums", row.isAdjustment ? "text-amber-700 dark:text-amber-400" : row.isPenalty && row.amount > 0 ? "text-destructive" : "")}>
                                      {row.amount < 0
                                        ? `-Rp ${Math.abs(row.amount).toLocaleString("id-ID")}`
                                        : `Rp ${row.amount.toLocaleString("id-ID")}`}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}

                        {/* 3. Administrasi, Proses & BBN */}
                        {(() => {
                          const adminGroup = resolveStep2ExtendedAdminGroupLines({
                            result: cost.extResult!,
                            generalSnap: (cost.snapshot as any)?.generalCostVariables,
                          });
                          if (adminGroup.rows.length === 0) return null;
                          return (
                            <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                              <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-indigo-500" />
                                  3. Administrasi, Proses &amp; BBN (Samsat)
                                </span>
                                <span className="font-mono tabular-nums text-primary font-bold">
                                  Rp {adminGroup.headerTotal.toLocaleString("id-ID")}
                                </span>
                              </div>
                              <div className="space-y-1 text-xs pl-2">
                                {adminGroup.rows.map((row) => (
                                  <div key={row.id} className="flex justify-between items-center gap-2">
                                    <span className="text-muted-foreground flex items-center gap-1 flex-wrap">
                                      <span>{row.label}:</span>
                                      {row.isManualOverride && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                          Manual
                                        </Badge>
                                      )}
                                      {row.isGeneralRule && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                                          General Rules
                                        </Badge>
                                      )}
                                      {(row.isExcludedFromTotal || row.includesInTotal === false) && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-slate-500/10 text-muted-foreground border-border">
                                          Di luar total
                                        </Badge>
                                      )}
                                      {row.explanationId && (
                                        <button
                                          type="button"
                                          onClick={() => handleOpenExplanation(row.explanationId!)}
                                          className="text-muted-foreground/60 hover:text-purple-600 transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                          aria-label={`Lihat aturan ${row.label}`}
                                          title={`Lihat aturan ${row.label}`}
                                        >
                                          <HelpCircle className="w-3 h-3" />
                                        </button>
                                      )}
                                    </span>
                                    <span
                                      className={cn(
                                        "font-mono tabular-nums font-semibold shrink-0",
                                        (row.isExcludedFromTotal || row.includesInTotal === false) && "text-muted-foreground"
                                      )}
                                    >
                                      Rp {row.amount.toLocaleString("id-ID")}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })()}

                        {/* 4. Jasa Pengurusan Biro */}
                        {cost.extResult.items.some((i) => i.category === "JASA" && (i.amount > 0 || i.includesInTotal === false)) && (
                          <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                            <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                4. Jasa Layanan Biro
                              </span>
                              <span className="font-mono tabular-nums text-primary font-bold">
                                Rp {cost.extResult.items
                                  .filter((i) => i.category === "JASA" && i.includesInTotal !== false)
                                  .reduce((sum, i) => sum + i.amount, 0)
                                  .toLocaleString("id-ID")}
                              </span>
                            </div>
                            <div className="space-y-1 text-xs pl-2">
                              {cost.extResult.items
                                .filter((i) => i.category === "JASA" && (i.amount > 0 || i.includesInTotal === false))
                                .map((item) => (
                                  <div key={item.id} className="flex justify-between items-center">
                                    <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", item.includesInTotal === false && "line-through opacity-75")}>
                                      <span>{item.name}:</span>
                                      {item.includesInTotal === false && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                          Di luar total
                                        </Badge>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenExplanation("jasa")}
                                        className="text-muted-foreground/60 hover:text-emerald-600 transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        aria-label="Lihat tarif Jasa Biro"
                                        title="Lihat tarif Jasa Biro"
                                      >
                                        <HelpCircle className="w-3 h-3" />
                                      </button>
                                    </span>
                                    <span className={cn("font-mono tabular-nums font-semibold", item.includesInTotal === false && "line-through text-muted-foreground")}>
                                      Rp {item.amount.toLocaleString("id-ID")}
                                    </span>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}

                        {/* 5. Biaya Insidental (bila ada nilai) */}
                        {(cost.extResult.items || []).some((i) => i.category === "INSIDENTAL" && (i.amount > 0 || i.includesInTotal === false)) && (
                          <div className="rounded-lg border border-border/70 p-2.5 space-y-1.5 bg-card/40">
                            <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-1 border-b border-border/40">
                              <span className="flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-pink-500" />
                                5. Biaya Insidental / Tambahan
                              </span>
                              <span className="font-mono tabular-nums text-primary font-bold">
                                Rp {cost.extResult.totalInsidental.toLocaleString("id-ID")}
                              </span>
                            </div>
                            <div className="space-y-1 text-xs pl-2">
                              {cost.extResult.items
                                .filter((i) => i.category === "INSIDENTAL" && (i.amount > 0 || i.includesInTotal === false))
                                .map((item) => (
                                  <div key={item.id} className="flex justify-between items-center">
                                    <span className={cn("text-muted-foreground flex items-center gap-1 flex-wrap", item.includesInTotal === false && "line-through opacity-75")}>
                                      <span>{item.name}:</span>
                                      {item.includesInTotal === false && (
                                        <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                          Di luar total
                                        </Badge>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleOpenExplanation("insidental")}
                                        className="text-muted-foreground/60 hover:text-purple-600 transition-colors p-0.5 rounded cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        aria-label="Lihat penjelasan biaya insidental"
                                        title="Lihat penjelasan biaya insidental"
                                      >
                                        <HelpCircle className="w-3 h-3" />
                                      </button>
                                    </span>
                                    <span className={cn("font-mono tabular-nums", item.includesInTotal === false && "line-through text-muted-foreground")}>Rp {item.amount.toLocaleString("id-ID")}</span>
                                  </div>
                                ))}
                            </div>
                          </div>
                        )}

                        {renderOperationalExtrasCards()}
                      </div>
                    ) : (
                      cost.breakdown && cost.breakdown.length > 0 ? (
                        <div className="space-y-1.5 pb-2.5 border-b border-border/60">
                          <div className="flex items-center justify-between">
                            <div className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wide">
                              Komponen Biaya Terhitung:
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenExplanation("jasa")}
                              className="h-6 text-[10px] gap-1 px-2 border-primary/30 text-primary hover:bg-primary/10 bg-background/80"
                            >
                              <HelpCircle className="w-3 h-3" />
                              Penjelasan Biaya
                            </Button>
                          </div>
                          <div className="space-y-1 pl-1">
                            {cost.breakdown
                              .filter((item) => item.showInBreakdown !== false && (item.includesInTotal !== false || item.status === "UNCONFIGURED" || item.amount > 0))
                              .map((item, idx) => (
                              <div key={item.itemId || idx} className="flex justify-between items-center text-xs">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className={cn("text-foreground", item.includesInTotal === false && "line-through text-muted-foreground")}>{item.name}</span>
                                  <span className={cn(
                                    "text-[11px] px-1.5 py-0.5 rounded font-medium",
                                    item.category === "Samsat" ? "bg-amber-500/10 text-amber-600 border border-amber-500/20" :
                                    item.category === "Jasa" ? "bg-blue-500/10 text-blue-600 border border-blue-500/20" :
                                    item.category === "Operasional" ? "bg-emerald-500/10 text-emerald-600 border border-emerald-500/20" :
                                    "bg-purple-500/10 text-purple-600 border border-purple-500/20"
                                  )}>
                                    {item.category === "Samsat" ? "Samsat" :
                                     item.category === "Jasa" ? "Jasa" :
                                     item.category === "Operasional" ? "Kurir/Ops" : "Pajak"}
                                  </span>
                                  {item.includesInTotal === false && (
                                    <Badge variant="outline" className="text-[10px] px-1 py-0 bg-muted text-muted-foreground border-border">
                                      Di luar total
                                    </Badge>
                                  )}
                                  {item.status === "UNCONFIGURED" && (
                                    <span className="text-[11px] px-1.5 py-0.5 rounded font-semibold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                                      Belum Dikonfigurasi
                                    </span>
                                  )}
                                  {item.status === "ZERO_EXPLICIT" && (
                                    <span className="text-[11px] px-1.5 py-0.5 rounded font-medium bg-slate-500/10 text-slate-600 dark:text-slate-400 border border-slate-500/20">
                                      Gratis / Rp 0
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono tabular-nums font-medium text-foreground">
                                  {item.status === "UNCONFIGURED" ? (
                                    <span className="text-amber-600 dark:text-amber-400 italic text-[11px]">(Menunggu Konfirmasi Loket)</span>
                                  ) : (
                                    `Rp ${item.amount.toLocaleString("id-ID")}`
                                  )}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs text-muted-foreground italic py-1 pb-2 border-b border-border/60">
                          Pilih jenis pengurusan pada formulir di Step 1 untuk melihat rincian biaya.
                        </div>
                      )
                    )}

                    {!cost.isR4Annual && !cost.isR2Annual && !cost.isExtendedEstimation && (
                      <div className="space-y-1">
                        {(() => {
                          const fallbackOpsenAmount = resolveFallbackStep2OpsenPkb(
                            cost.snapshot as any,
                            (cost as any).opsenPkb
                          );
                          if (Number((cost as any).biayaSamsat || 0) <= 0 && fallbackOpsenAmount <= 0) return null;
                          return (
                            <div className="flex justify-between">
                              <span className="text-muted-foreground">
                                Subtotal Biaya Samsat &amp; Pajak
                                {fallbackOpsenAmount > 0
                                  ? ` (termasuk OPSEN PKB Rp ${fallbackOpsenAmount.toLocaleString("id-ID")})`
                                  : ""}
                                :
                              </span>
                              <span className="font-mono tabular-nums font-medium text-foreground">
                                Rp {Number((cost as any).biayaSamsat || 0).toLocaleString("id-ID")}
                              </span>
                            </div>
                          );
                        })()}
                        <div className="flex justify-between">
                          <span className="text-muted-foreground">Subtotal Biaya Layanan &amp; Operasional:</span>
                          <span className="font-mono tabular-nums font-semibold text-foreground">
                            Rp {(cost.subtotalLayanan || 0).toLocaleString("id-ID")}
                          </span>
                        </div>
                      </div>
                    )}

                    {(Boolean((cost as any).hasUnconfiguredServiceFee) || Boolean(cost.hasUnconfiguredTariff || cost.snapshot?.hasUnconfiguredTariff)) && (
                      <div
                        className={cn(
                          "p-2.5 rounded-md border text-xs space-y-1",
                          (cost as any).hasUnconfiguredServiceFee
                            ? "bg-destructive/10 border-destructive/40 text-destructive"
                            : "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200"
                        )}
                      >
                        <div className="flex items-center gap-1.5 font-bold">
                          <AlertTriangle
                            className={cn(
                              "w-4 h-4 shrink-0",
                              (cost as any).hasUnconfiguredServiceFee ? "text-destructive" : "text-amber-600"
                            )}
                          />
                          <span>
                            {(cost as any).hasUnconfiguredServiceFee
                              ? "Tarif Belum Dikonfigurasi"
                              : "Perhatian: Estimasi Biaya Parsial"}
                          </span>
                        </div>
                        <p className="text-[11px] leading-relaxed">
                          {(cost as any).hasUnconfiguredServiceFee
                            ? "Komponen tarif berikut belum dikonfigurasi pada database Master Data:"
                            : "Terdapat komponen tarif Samsat yang belum dikonfigurasi:"}{" "}
                          <strong className="underline">{(cost.unconfiguredItems || (cost.snapshot as any)?.unconfiguredItems || []).join(", ")}</strong>.
                        </p>
                        <p className="text-[10px] opacity-85 italic">
                          {(cost as any).hasUnconfiguredServiceFee
                            ? "Konfigurasikan Biaya Layanan di Master Data terlebih dahulu sebelum membuat order."
                            : "Total di bawah ini merupakan estimasi sementara. Invoice final dan pelunasan akan disahkan setelah verifikasi biaya fisik di loket Samsat terkait."}
                        </p>
                      </div>
                    )}

                    <div className="border-t border-border/80 pt-2 flex justify-between items-baseline">
                      <div>
                        <span className="text-sm font-semibold text-foreground flex items-center gap-1.5 flex-wrap">
                          {cost.isR4Annual || cost.isR2Annual || cost.isExtendedEstimation
                            ? "Total Estimasi Akhir (Pajak + Jasa):"
                            : (cost.hasUnconfiguredTariff || cost.snapshot?.hasUnconfiguredTariff ? "Total Estimasi Sementara:" : "Total Estimasi Awal:")}
                          {Boolean(cost.hasUnconfiguredTariff || cost.snapshot?.hasUnconfiguredTariff) && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider bg-amber-500/20 text-amber-800 dark:text-amber-300 border border-amber-500/40">
                              Estimasi Sementara
                            </span>
                          )}
                        </span>
                      </div>
                      <span className="text-base font-bold text-primary font-mono tabular-nums">
                        Rp {cost.total.toLocaleString("id-ID")}
                      </span>
                    </div>
                  </div>
                </div>

                {/* STEP 2 INLINE SUBMISSION ERROR + NAVIGATION & SUBMIT BUTTONS */}
                <ActionInlineError
                  error={submitError}
                  actionKey="buat-order-submit"
                  className="mt-2"
                  onDismiss={() => setSubmitError(null)}
                  onRetry={() => handleConfirmCreateOrder()}
                  isRetrying={isSubmitting}
                />
                <div className="flex flex-col sm:flex-row justify-between items-center gap-2.5 pt-4 border-t border-border/60">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full sm:w-auto h-9 text-xs gap-1.5"
                    onClick={() => setCurrentStep(1)}
                    disabled={isSubmitting}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Kembali ke Data Klien & Kendaraan</span>
                  </Button>
                  <Button
                    type="submit"
                    disabled={isSubmitting || Boolean(pricingError) || hasUnconfiguredServiceFee}
                    className="w-full sm:w-auto h-9 text-xs bg-primary hover:bg-primary/90 text-primary-foreground gap-1.5 shadow-xs font-semibold"
                  >
                    {isSubmitting ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Menyimpan Order...</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Buat Order</span>
                      </>
                    )}
                  </Button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </form>
      </Card>

      {/* RESET CONFIRMATION ALERT DIALOG */}
      <AlertDialog open={showResetConfirm} onOpenChange={setShowResetConfirm}>
        <AlertDialogContent className="border-border sm:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold">
              Reset Formulir?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground">
              Reset semua data yang sudah diisi? Semua isian yang telah Anda masukkan pada formulir order ini akan dikembalikan ke kondisi awal.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-4 gap-2">
            <AlertDialogCancel className="h-8 text-xs">Batal</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                handleReset();
                setStep1Errors({});
                setShowResetConfirm(false);
                toast.info("Formulir berhasil direset.");
              }}
              className="h-8 text-xs bg-destructive hover:bg-destructive/90 text-destructive-foreground shadow-xs"
            >
              Ya, Reset Form
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* CREATE ORDER CONFIRMATION ALERT DIALOG */}
      <AlertDialog
        open={showCreateConfirm}
        onOpenChange={(open) => {
          if (!isSubmitting && !isSubmittingRef.current) {
            setShowCreateConfirm(open);
          }
        }}
      >
        <AlertDialogContent className="border-border sm:max-w-md bg-card text-card-foreground">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-base font-semibold">
              <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />
              <span>Konfirmasi Pembuatan Order</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground space-y-2.5 pt-1 text-left" asChild>
              <div>
                <p>Apakah Anda yakin data order sudah sesuai dan ingin membuat order baru ini?</p>
                <div className="p-3 rounded-lg border border-border/70 bg-muted/30 space-y-1.5 text-xs text-foreground">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Customer:</span>
                    <span className="font-medium text-right">{formData.customer.trim() || "-"}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Layanan:</span>
                    <span className="font-medium text-right">{formData.layanan || "-"}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">No. Polisi:</span>
                    <span className="font-mono font-semibold text-right">{getCombinedNopol() || "-"}</span>
                  </div>
                  <div className="flex justify-between gap-2 pt-1.5 border-t border-border/50">
                    <span className="text-muted-foreground">Total Estimasi Biaya:</span>
                    <span className="font-mono font-semibold text-primary text-right">
                      Rp {(cost.total || 0).toLocaleString("id-ID")}
                    </span>
                  </div>
                </div>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel
              disabled={isSubmitting}
              className="h-8 text-xs"
            >
              Batal
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isSubmitting}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmCreateOrder();
              }}
              className="h-8 text-xs bg-primary hover:bg-primary/90 text-primary-foreground font-semibold gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyimpan Order...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Ya, Buat Order</span>
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* CREATE ORDER SUCCESS MODAL */}
      <Dialog
        open={!!createdOrderSuccess}
        onOpenChange={(open) => {
          if (!open) {
            setCreatedOrderSuccess(null);
            handleReset();
          }
        }}
      >
        <DialogContent className="border-border sm:max-w-md bg-card text-card-foreground p-5">
          <DialogHeader className="text-center sm:text-center">
            <div className="mx-auto w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mb-2">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <DialogTitle className="text-base font-semibold">
              Order Berhasil Dibuat
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Order berhasil disimpan dengan nomor {createdOrderSuccess?.orderNo || "-"}. Order otomatis masuk ke tahap Verifikasi (Stage 1).
            </DialogDescription>
          </DialogHeader>

          {createdOrderSuccess && (
            <div className="my-3 p-3.5 rounded-lg border border-border/70 bg-muted/20 space-y-2 text-xs">
              <div className="flex justify-between items-center pb-2 border-b border-border/50">
                <span className="text-muted-foreground">No. Order</span>
                <span className="font-mono font-bold text-primary">{createdOrderSuccess.orderNo}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Nama Customer</span>
                <span className="font-medium text-foreground">{createdOrderSuccess.customer}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Jenis Pengurusan</span>
                <span className="font-medium text-foreground">{createdOrderSuccess.layanan}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Nomor Polisi</span>
                <span className="font-mono font-semibold text-foreground">{createdOrderSuccess.nopol}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Samsat</span>
                <span className="font-medium text-foreground">
                  {createdOrderSuccess.wilayahSamsatAsal}
                  {(Boolean(createdOrderSuccess.samsatTujuanId) ||
                    (Boolean(createdOrderSuccess.wilayahSamsatTujuan) &&
                      createdOrderSuccess.wilayahSamsatTujuan !== createdOrderSuccess.wilayahSamsatAsal) ||
                    createdOrderSuccess.layanan.includes("Mutasi")) &&
                    createdOrderSuccess.wilayahSamsatTujuan &&
                    ` → ${createdOrderSuccess.wilayahSamsatTujuan}`}
                </span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-border/50">
                <span className="text-muted-foreground font-semibold">
                  {createdOrderSuccess.costCompletenessStatus === "PARTIAL_ESTIMATE" || !createdOrderSuccess.isCostVerified
                    ? "Total Estimasi Sementara"
                    : "Total Estimasi"}
                </span>
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                  Rp {(createdOrderSuccess.totalEstimasi || 0).toLocaleString("id-ID")}
                </span>
              </div>
              {(createdOrderSuccess.costCompletenessStatus === "PARTIAL_ESTIMATE" || !createdOrderSuccess.isCostVerified) && (
                <div className="p-2 rounded bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 text-[11px] leading-relaxed">
                  ⚠️ <strong>Estimasi Sementara:</strong> Terdapat tarif dasar yang belum dikonfigurasi. Invoice final dapat diterbitkan setelah biaya diverifikasi kasir/admin.
                </div>
              )}
            </div>
          )}

          <DialogFooter className="sm:justify-between gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              className="w-full sm:w-auto h-8.5 text-xs gap-1.5"
              onClick={() => {
                setCreatedOrderSuccess(null);
                handleReset();
                setCurrentStep(1);
              }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Buat Order Baru</span>
            </Button>
            <Button
              type="button"
              className="w-full sm:w-auto h-8.5 text-xs bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs font-semibold gap-1.5"
              onClick={() => {
                const ord = createdOrderSuccess?.orderNo;
                setCreatedOrderSuccess(null);
                navigate("/order/tracking", { state: { orderNo: ord } });
              }}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Lihat Tracking Order</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Calculation Explanation Popup Modal */}
      <CalculationExplanationModal
        open={explanationModalOpen}
        onOpenChange={setExplanationModalOpen}
        initialItemId={explanationTargetItemId}
        estimationResult={cost.r4Result || cost.r2Result || cost.extResult || null}
        template={cost.r4Template || cost.r2Template || cost.extTemplate || syncedGeneralTemplate}
        vehicleType={formData.jenisKendaraan}
        serviceType={formData.layanan}
        wilayahName={formData.wilayahSamsatTujuan || formData.wilayahSamsatAsal || operationalDefaults.defaultSamsatWilayah}
        approvedRegionalRule={(() => {
          const allSamsats = pricingStore.getSamsats();
          const office =
            allSamsats.find((s) => s.id === formData.samsatTujuanId) ||
            allSamsats.find((s) => s.id === formData.samsatAsalId);
          return getApprovedRegionalRule({
            kodeProvinsi: office?.kode_kabupaten_kota ? String(office.kode_kabupaten_kota).split(".")[0] : undefined,
            namaProvinsi: office?.nama_provinsi,
            samsatId: office?.id || formData.samsatTujuanId || formData.samsatAsalId,
            vehicleType:
              formData.jenisKendaraan === "Motor"
                ? "Motor"
                : formData.jenisKendaraan === "Mobil"
                  ? "Mobil"
                  : undefined,
          });
        })()}
        pkbDasar={pkbBasis.pkbDasar}
        tanggalJatuhTempo={formData.pkbBerlakuSd || ""}
        tanggalEstimasi={getWibTodayString()}
      />
    </div>
  );
}
