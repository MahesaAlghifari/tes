/**
 * Domain types for Estimation Engine
 * Admin SUN89 — Biro Jasa Management System
 */

export type ProgramSamsat = "NORMAL" | "FREE Biaya Denda";

/** @deprecated Pensiun pada Fase 2C — dipertahankan hanya untuk pembacaan snapshot historis. */
export type KondisiBerkas = "LENGKAP" | "TIDAK ADA KTP";

/** @deprecated Pensiun pada Fase 2C — dipertahankan hanya untuk pembacaan snapshot historis. */
export type WilayahAccId =
  | "NON ACC ID"
  | "DKI Jakarta"
  | "Bogor"
  | "Tanggerang"
  | "Tangerang"
  | "Depok"
  | "Bekasi";

export type EstimationServiceType =
  | "Tahunan"
  | "5 Tahunan"
  | "Balik Nama"
  | "Mutasi Antar Samsat"
  | "Mutasi Luar Daerah";

export type ComponentCategory =
  | "PKB"
  | "DENDA_PKB"
  | "SWDKLLJ"
  | "DENDA_SWDKLLJ"
  | "ADMIN"
  | "JASA"
  | "INSIDENTAL"
  | "ACC_ID"
  | "PROSES"
  | "BBN";

export type ComponentValueType = "formula" | "conditional" | "manual";

export type EstimationGeneralVariableKey =
  | "bbnkb"
  | "opsenBbnkb"
  | "pkb"
  | "opsenPkb"
  | "swdkllj"
  | "penerbitanStnk"
  | "penerbitanTnkb";

export type GeneralNominalSourceMode =
  | "manual"
  | "fixed"
  | "percentage_pkb"
  | "percentage_njkb"
  | "template_rule";

export interface GeneralCostComponentConfig {
  variableKey: EstimationGeneralVariableKey;
  isActive: boolean;
  showInForm?: boolean;
  showInBreakdown?: boolean;
  nominalSourceMode: GeneralNominalSourceMode;
  defaultValue: number;
  ratePercentage?: number;
  includesInTotal: boolean;
}

export type CalculationMethod =
  | "fixed_amount"
  | "manual_amount"
  | "percentage_of_base"
  | "pkb_penalty_by_month"
  | "annual_rate_by_arrears"
  | "regional_allocation"
  | "formula_rule";

export type FormulaOperator = "+" | "-" | "*" | "/";

export type FormulaSectionId =
  | "A1"
  | "A2"
  | "A3"
  | "B1"
  | "B2"
  | "TJ"
  | "OP"
  | "COMP"
  | "MUTASI"
  | "FIXED";

export interface FormulaOperand {
  section: FormulaSectionId | "";
  variableKey: string;
  fixedValue?: number | null;
}

export interface FormulaStep extends FormulaOperand {
  op: FormulaOperator;
}

export interface ComponentFormulaSpec {
  primary: FormulaOperand;
  steps: FormulaStep[];
  roundToRp1000?: boolean;
}

export interface EstimationComponentRule {
  id: string;
  code: string;
  name: string;
  category: ComponentCategory;
  valueType: ComponentValueType;
  variableKey?: EstimationGeneralVariableKey;
  nominalSourceMode?: GeneralNominalSourceMode;
  calculationMethod?: CalculationMethod;
  defaultValue: number;
  minAmount?: number;
  maxAmount?: number;
  ratePercentage?: number;
  applicableVehicles?: "Mobil" | "Motor" | "Semua";
  applicableService?: string;
  isActive: boolean;
  showInForm?: boolean;
  showInBreakdown?: boolean;
  displayOrder: number;
  includesInTotal: boolean;
  ruleId?: string;
  customFormula?: ComponentFormulaSpec;
  isEditable?: boolean;
  description?: string;
  formulaCondition?: string;
  humanFormula?: string;
}

export interface ServiceFeeInputVisibilityConfig {
  samsatAsalShowInForm?: boolean;
  samsatTujuanShowInForm?: boolean;
  njkbShowInForm?: boolean;
  tarifJasaShowInForm?: boolean;
  antarSajaShowInForm?: boolean;
  jemputSajaShowInForm?: boolean;
  antarJemputShowInForm?: boolean;
  pkbBerlakuSdShowInForm?: boolean;
  masaBerlakuStnkShowInForm?: boolean;
}

export interface EstimationTemplateConfig {
  id: string;
  name: string;
  serviceType: EstimationServiceType;
  vehicleType: "Mobil" | "Motor";
  koefisienDenda: number;
  pembagiBulan?: number;
  kelipatanPembulatan?: number;
  biayaJasa: number;
  swdklljPokok: number;
  opsenPkbNominal?: number;
  /** @deprecated Fase 2C — legacy template field, read-only compatibility; write baru dihentikan. */
  njkbMutasiMasuk?: number;
  /** @deprecated Fase 2C — legacy template field, read-only compatibility; write baru dihentikan. */
  njkbMutasiKeluar?: number;
  dendaSwdklljPokok: number;
  biayaCetakSkp: number;
  adminStnk?: number;
  adminTnkb?: number;
  components: EstimationComponentRule[];
  generalCostComponents?: GeneralCostComponentConfig[];
  serviceFeeInputSettings?: ServiceFeeInputVisibilityConfig;
  /** @deprecated Fase 2C — dipensiunkan dari kontrak estimasi; hanya untuk pembacaan snapshot historis. */
  accIdRates?: Record<string, number>;
  description?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface RegionalTaxRuleConfig {
  id: string;
  kodeProvinsi?: string | null;
  namaProvinsi: string;
  samsatId?: string | null;
  vehicleType?: "ALL" | "Mobil" | "Motor";
  serviceSlug?: string;
  pkbSplitRatio?: number | null;
  pkbBaruMultiplier?: number | null;
  opsenPkbMultiplier?: number | null;
  opsenBbnkbMultiplier?: number | null;
  bbn2NjkbRate?: number | null;
  bbn2PkbFallbackRatio?: number | null;
  isBbn2ExemptDefault?: boolean | null;
  overdueMonthOffset?: number | null;
  graceDays?: number | null;
  roundUpPartialMonth?: boolean;
  swdklljBbnFeeSplit?: number | null;
  approvalStatus: "APPROVED" | "PENDING_APPROVAL";
}

export interface EstimationInput {
  pkbDasar: number;
  tanggalJatuhTempo: string; // YYYY-MM-DD or DD/MM/YYYY
  tanggalEstimasi?: string;  // YYYY-MM-DD or DD/MM/YYYY, defaults to today
  tanggalBerlakuStnk?: string;
  programSamsat: ProgramSamsat;
  /** @deprecated Fase 2C — dipensiunkan dari kontrak estimasi. */
  kondisiBerkas?: KondisiBerkas;
  /** @deprecated Fase 2C — dipensiunkan dari kontrak estimasi. */
  wilayahAccId?: WilayahAccId;
  manualValues?: Record<string, number>;
  /** Real order / simulation overrides for Category B1 general cost variables (b1.*) */
  generalVariableOverrides?: Partial<Record<EstimationGeneralVariableKey, number>>;
  customerName?: string;
  nopol?: string;
  njkb?: number;
  freeBbn?: boolean;
  wilayahAsal?: string;
  wilayahTujuan?: string;
  provinsiAsal?: string;
  provinsiTujuan?: string;
  approvedRegionalRule?: RegionalTaxRuleConfig | null;
  biayaJasaOverride?: number;
  biayaOperasionalOverride?: number;
}

export interface EstimationResultItem {
  id: string;
  code: string;
  name: string;
  category: ComponentCategory;
  amount: number;
  isManual: boolean;
  includesInTotal: boolean;
  description?: string;
}

export interface OverdueDuration {
  years: number;
  months: number;
  formatted: string;
}

export interface EstimationResult {
  tahunTunggakan: number;
  bulanTunggakan: number;
  bulanKalender?: number;
  durasiKeterlambatan: string;
  items: EstimationResultItem[];
  totalPkb: number;
  totalDendaPkb: number;
  totalSwdkllj: number;
  totalDendaSwdkllj: number;
  totalAdminDanJasa: number;
  totalInsidental: number;
  /** @deprecated Fase 2C — dipensiunkan dari kontrak estimasi; dipertahankan null/opsional demi snapshot historis. */
  accIdAmount?: number | null;
  /** @deprecated Fase 2C — dipensiunkan dari kontrak estimasi; dipertahankan demi snapshot historis. */
  accIdStatus?: "LENGKAP" | "CALCULATED" | "NOT_AVAILABLE" | "RETIRED";
  /** @deprecated Fase 2C — legacy template echo untuk pembacaan snapshot historis. */
  njkbMutasiMasuk?: number;
  /** @deprecated Fase 2C — legacy template echo untuk pembacaan snapshot historis. */
  njkbMutasiKeluar?: number;
  /** Sumber resolusi NJKB kanonis yang digunakan pada perhitungan estimasi */
  njkbResolved?: number;
  njkbSource?: "input" | "legacy_masuk" | "legacy_keluar" | "none";
  totalEstimasi: number;
}
