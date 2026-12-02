/**
 * System Settings & Regional Tax Rules Store (Frontend SSOT Reader/Writer)
 * Admin SUN89 — Biro Jasa Management System
 *
 * Reads `/api/settings/ssot` so Invoice Print, WhatsApp Templates, Buat Order,
 * Simulasi Biaya Layanan, Messenger SLA, dan Finance Alerts share one DB source of truth
 * while transparently exposing any `PENDING_APPROVAL` conflicts without silent guesses.
 */

import { useState, useEffect } from "react";
import { APP_CONFIG } from "../config/appConfig";
import { permissionStore } from "./permissionStore";
import type { PaymentMethod } from "./paymentMethodStore";
import type { RegionalTaxRuleConfig } from "../../domain/estimation/types";

export type SsotApprovalStatus = "APPROVED" | "PENDING_APPROVAL";

export interface SystemSettingItem<T = any> {
  key: string;
  value: T;
  valueJson: string;
  valueType: "number" | "boolean" | "string" | "json";
  category: string;
  label: string;
  description: string;
  approvalStatus: SsotApprovalStatus;
  conflictNotes: string | null;
  isActive: boolean;
  isConfigured: boolean;
  version: number;
  updatedBy: string | null;
  updatedAt: string;
}

export interface SamsatRegionalTaxRuleItem extends RegionalTaxRuleConfig {
  conflictNotes?: string | null;
  isActive: boolean;
  version: number;
  updatedBy?: string | null;
  updatedAt?: string;
}

export interface SsotDiagnosticsSummary {
  samsatNullR2Count: number;
  nullR2Items: Array<{
    id: string;
    namaItem: string;
    kategori: string;
    biayaDasarR4: number;
    biayaDasarR2: number | null;
  }>;
  mutasiTestItems: Array<{
    id: string;
    namaItem: string;
    kategori: string;
    biayaDasar: number;
    biayaDasarR2: number | null;
    isActive: boolean;
    isActiveR2: boolean;
  }>;
  serviceStandards: Array<{
    serviceId: string;
    serviceName: string;
    biayaJasaR2: number;
    biayaJasaR4: number;
    biayaAntarSaja: number;
    biayaJemputSaja: number;
    biayaAntarJemput: number;
  }>;
  legacyTablesPresent: string[];
  legacyTableCounts: Record<string, number>;
  placeholderSamsatCount: number;
  quarantinedInvoicesCount: number;
  legacyExemptPaymentsCount: number;
}

export interface SsotActivePaymentMethodSummary {
  id: string;
  namaMetode: string;
  tipe: string;
  namaBank: string;
  nomorRekening: string;
  atasNama: string;
  status: string;
}

export interface ResolvedInvoiceBillingProfile {
  isConfigured: boolean;
  isCompanyApproved: boolean;
  isBankApproved: boolean;
  isPendingApproval: boolean;
  conflictSummary: string[];
  companyName: string;
  companyTagline: string;
  companyAddress: string;
  companyPhone: string;
  companyCity: string;
  companySigner: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  paymentMethodId: string | null;
}

export const UNCONFIGURED_BILLING_VALUE = "Belum Dikonfigurasi";

export const DEFAULT_FALLBACK_OPERATIONAL = {
  minOfficeFee: 20000,
  taxFloorToleranceRatio: 0.9,
  invoiceDueDays: 7,
  financeHighBillThresholdRp: 3000000,
  financeHighBillAgingDays: 3,
  defaultProcessDurationMinutes: 30,
  taskSlaWarningHours: 6,
  defaultSamsatId: "samsat-jakarta-timur",
  defaultSamsatWilayah: "Jakarta Timur",
  defaultPlatePrefix: "B",
} as const;

// Explicit unconfigured marker — legacy PII/account strings removed in Phase 2Q so unapproved profiles
// NEVER render or transmit unverified legacy address/phone/bank details as official identity.

class SystemSettingsStore {
  private settings: SystemSettingItem[] = [];
  private regionalRules: SamsatRegionalTaxRuleItem[] = [];
  private diagnostics: SsotDiagnosticsSummary = {
    samsatNullR2Count: 0,
    nullR2Items: [],
    mutasiTestItems: [],
    serviceStandards: [],
    legacyTablesPresent: [],
    legacyTableCounts: {},
    placeholderSamsatCount: 0,
    quarantinedInvoicesCount: 0,
    legacyExemptPaymentsCount: 0,
  };
  private activePaymentMethods: SsotActivePaymentMethodSummary[] = [];
  private listeners: Set<() => void> = new Set();
  private isLoadingState = false;
  private isSavingState = false;
  private hasSyncedState = false;
  private lastError: string | null = null;
  private activeFetch: Promise<void> | null = null;
  private lastAuthKey = "";

  constructor() {
    permissionStore.subscribe(() => {
      const authKey = this.getAuthToken();
      if (!authKey) {
        this.settings = [];
        this.regionalRules = [];
        this.hasSyncedState = false;
        this.lastAuthKey = "";
        this.notify();
      } else if (authKey !== this.lastAuthKey) {
        this.lastAuthKey = authKey;
        void this.refresh();
      }
    });
    if (typeof window !== "undefined" && this.getAuthToken()) {
      void this.refresh();
    }
  }

  private getAuthToken(): string {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        return window.localStorage.getItem("auth_token") || "";
      }
    } catch {
      // ignore
    }
    return "";
  }

  private getAuthHeaders(): Record<string, string> {
    const token = this.getAuthToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    this.listeners.forEach((l) => l());
  }

  public async refresh(): Promise<void> {
    if (!this.getAuthToken()) return;
    if (this.activeFetch) return this.activeFetch;

    this.isLoadingState = true;
    this.lastError = null;
    this.notify();

    this.activeFetch = (async () => {
      try {
        const res = await fetch(`${APP_CONFIG.apiBaseUrl}/settings/ssot`, {
          headers: { "Content-Type": "application/json", ...this.getAuthHeaders() },
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok || !payload.success || !payload.data) {
          throw new Error(payload?.error?.message || payload?.message || `HTTP ${res.status}`);
        }
        this.settings = Array.isArray(payload.data.settings) ? payload.data.settings : [];
        this.regionalRules = Array.isArray(payload.data.regionalRules) ? payload.data.regionalRules : [];
        this.diagnostics = payload.data.diagnostics || this.diagnostics;
        this.activePaymentMethods = Array.isArray(payload.data.activePaymentMethods)
          ? payload.data.activePaymentMethods
          : [];
        this.hasSyncedState = true;
      } catch (err: any) {
        this.lastError = err?.message || "Gagal memuat konfigurasi SSOT.";
      } finally {
        this.isLoadingState = false;
        this.activeFetch = null;
        this.notify();
      }
    })();

    return this.activeFetch;
  }

  public async updateSetting(
    key: string,
    payload: { value: any; approvalStatus?: SsotApprovalStatus; conflictNotes?: string | null }
  ): Promise<{ success: boolean; error?: string }> {
    this.isSavingState = true;
    this.notify();
    try {
      const res = await fetch(`${APP_CONFIG.apiBaseUrl}/settings/ssot/${encodeURIComponent(key)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...this.getAuthHeaders() },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return {
          success: false,
          error: data?.error?.message || data?.message || `Gagal menyimpan '${key}'.`,
        };
      }
      const idx = this.settings.findIndex((s) => s.key === key);
      if (idx !== -1) {
        this.settings[idx] = data.data;
      } else if (data.data) {
        this.settings.push(data.data);
      }
      this.notify();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Kesalahan jaringan saat menyimpan konfigurasi." };
    } finally {
      this.isSavingState = false;
      this.notify();
    }
  }

  public async updateRegionalRule(
    id: string,
    updates: Partial<SamsatRegionalTaxRuleItem>
  ): Promise<{ success: boolean; error?: string }> {
    this.isSavingState = true;
    this.notify();
    try {
      const res = await fetch(
        `${APP_CONFIG.apiBaseUrl}/settings/ssot/regional-rules/${encodeURIComponent(id)}`,
        {
          method: "PUT",
          headers: { "Content-Type": "application/json", ...this.getAuthHeaders() },
          body: JSON.stringify(updates),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return {
          success: false,
          error: data?.error?.message || data?.message || `Gagal menyimpan aturan wilayah '${id}'.`,
        };
      }
      const idx = this.regionalRules.findIndex((r) => r.id === id);
      if (idx !== -1) {
        this.regionalRules[idx] = data.data;
      } else if (data.data) {
        this.regionalRules.push(data.data);
      }
      this.notify();
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || "Kesalahan jaringan saat menyimpan aturan wilayah." };
    } finally {
      this.isSavingState = false;
      this.notify();
    }
  }

  public getAllSettings(): SystemSettingItem[] {
    return this.settings;
  }

  public getSetting(key: string): SystemSettingItem | undefined {
    return this.settings.find((s) => s.key === key);
  }

  public getNumber(key: string, fallback: number): number {
    const rec = this.getSetting(key);
    if (!rec || !rec.isActive || !rec.isConfigured) return fallback;
    const num = Number(rec.value);
    return Number.isFinite(num) ? num : fallback;
  }

  public getString(key: string, fallback: string): string {
    const rec = this.getSetting(key);
    if (!rec || !rec.isActive || !rec.isConfigured) return fallback;
    const str = String(rec.value || "").trim();
    return str || fallback;
  }

  public getRegionalRules(): SamsatRegionalTaxRuleItem[] {
    return this.regionalRules;
  }

  public getApprovedRegionalRule(params: {
    kodeProvinsi?: string;
    namaProvinsi?: string;
    samsatId?: string;
    vehicleType?: "Mobil" | "Motor";
    serviceSlug?: string;
  }): SamsatRegionalTaxRuleItem | null {
    const approved = this.regionalRules.filter(
      (r) => r.isActive && r.approvalStatus === "APPROVED"
    );
    if (approved.length === 0) return null;

    const normKodeProv = (params.kodeProvinsi || "").trim();
    const normProv = (params.namaProvinsi || "").trim().toLowerCase();
    const normSamsat = (params.samsatId || "").trim();
    const normVeh = params.vehicleType || "Mobil";
    const normSvc = (params.serviceSlug || "").trim().toLowerCase();

    const matches = approved.filter((r) => {
      if (r.vehicleType !== "ALL" && r.vehicleType !== normVeh) return false;
      if (r.serviceSlug && r.serviceSlug !== "ALL" && r.serviceSlug.toLowerCase() !== normSvc) return false;
      if (r.samsatId && normSamsat && r.samsatId === normSamsat) return true;
      if (r.samsatId) return false;
      if (normKodeProv && r.kodeProvinsi && r.kodeProvinsi === normKodeProv) return true;
      if (normProv && r.namaProvinsi.toLowerCase() === normProv) return true;
      if (r.kodeProvinsi === "*") return true;
      return false;
    });

    if (matches.length === 0) return null;
    matches.sort((a, b) => {
      const score = (r: SamsatRegionalTaxRuleItem) =>
        (r.samsatId ? 8 : 0) +
        (r.serviceSlug && r.serviceSlug !== "ALL" ? 4 : 0) +
        (r.vehicleType !== "ALL" ? 2 : 0) +
        (r.kodeProvinsi && r.kodeProvinsi !== "*" ? 1 : 0);
      return score(b) - score(a);
    });
    return matches[0];
  }

  public getPolicySetting<T = Record<string, any>>(key: string): {
    approvalStatus: SsotApprovalStatus;
    isApproved: boolean;
    isConfigured: boolean;
    value: T | null;
    conflictNotes: string | null;
  } {
    const rec = this.getSetting(key);
    if (!rec || !rec.isActive) {
      return {
        approvalStatus: "PENDING_APPROVAL",
        isApproved: false,
        isConfigured: false,
        value: null,
        conflictNotes: rec?.conflictNotes ?? null,
      };
    }
    const valObj = rec.value && typeof rec.value === "object" ? (rec.value as T) : null;
    const isConfigured = Boolean(rec.isConfigured && (valObj ? (valObj as any).configured !== false : true));
    return {
      approvalStatus: rec.approvalStatus,
      isApproved: rec.approvalStatus === "APPROVED" && isConfigured,
      isConfigured,
      value: valObj,
      conflictNotes: rec.conflictNotes,
    };
  }

  public getPublicPricingPolicy() {
    return this.getPolicySetting<{
      roundingPlacementPolicy?: "SINGLE_GRAND_TOTAL_INTO_SAMSAT" | "SEPARATE_SAMSAT_AND_GRAND";
      includeOpsenInPkb?: boolean;
      disableSwdklljWhenOpsenDisabled?: boolean;
      allowUnconfiguredFallback?: boolean;
      allowPartialCourierMethods?: boolean;
    }>("public_pricing_policy");
  }

  public getTransactionDefaultPolicy() {
    return this.getPolicySetting<{
      freeBbnLocked?: boolean;
      defaultProgramSamsat?: string;
    }>("transaction_default_policy");
  }

  public getOperationalDefaults() {
    return {
      minOfficeFee: this.getNumber("min_office_fee", DEFAULT_FALLBACK_OPERATIONAL.minOfficeFee),
      taxFloorToleranceRatio: this.getNumber(
        "tax_floor_tolerance_ratio",
        DEFAULT_FALLBACK_OPERATIONAL.taxFloorToleranceRatio
      ),
      invoiceDueDays: this.getNumber("invoice_due_days", DEFAULT_FALLBACK_OPERATIONAL.invoiceDueDays),
      financeHighBillThresholdRp: this.getNumber(
        "finance_high_bill_threshold_rp",
        DEFAULT_FALLBACK_OPERATIONAL.financeHighBillThresholdRp
      ),
      financeHighBillAgingDays: this.getNumber(
        "finance_high_bill_aging_days",
        DEFAULT_FALLBACK_OPERATIONAL.financeHighBillAgingDays
      ),
      defaultProcessDurationMinutes: this.getNumber(
        "default_process_duration_minutes",
        DEFAULT_FALLBACK_OPERATIONAL.defaultProcessDurationMinutes
      ),
      taskSlaWarningHours: this.getNumber(
        "task_sla_warning_hours",
        DEFAULT_FALLBACK_OPERATIONAL.taskSlaWarningHours
      ),
      defaultSamsatId: this.getString("default_samsat_id", DEFAULT_FALLBACK_OPERATIONAL.defaultSamsatId),
      defaultSamsatWilayah: this.getString(
        "default_samsat_wilayah",
        DEFAULT_FALLBACK_OPERATIONAL.defaultSamsatWilayah
      ),
      defaultPlatePrefix: this.getString(
        "default_plate_prefix",
        DEFAULT_FALLBACK_OPERATIONAL.defaultPlatePrefix
      ),
    };
  }

  public resolveInvoiceBillingProfile(
    paymentMethods?: PaymentMethod[]
  ): ResolvedInvoiceBillingProfile {
    const companySetting = this.getSetting("company_profile");
    const bankSetting = this.getSetting("primary_invoice_payment_method_id");

    const compVal = companySetting?.value;
    const hasRequiredCompanyFields = Boolean(
      compVal &&
        typeof compVal === "object" &&
        String(compVal.namaBiro || "").trim() &&
        String(compVal.alamat || "").trim() &&
        String(compVal.telepon || "").trim() &&
        String(compVal.kotaCetak || "").trim()
    );

    const companyApproved = Boolean(
      companySetting?.approvalStatus === "APPROVED" &&
        companySetting?.isConfigured &&
        compVal?.configured === true &&
        hasRequiredCompanyFields
    );

    const selectedPmId: string | null =
      bankSetting?.approvalStatus === "APPROVED" &&
      bankSetting?.isConfigured &&
      bankSetting?.value?.configured === true &&
      bankSetting?.value?.paymentMethodId
        ? String(bankSetting.value.paymentMethodId)
        : null;

    const candidatePm = selectedPmId
      ? (paymentMethods || []).find((m) => m.id === selectedPmId) ||
        this.activePaymentMethods.find((m) => m.id === selectedPmId)
      : undefined;

    const isCandidatePmValidBank = Boolean(
      candidatePm &&
        (!(candidatePm as any).status || String((candidatePm as any).status).toLowerCase() === "aktif") &&
        (candidatePm as any).id !== "pm-cash" &&
        !/^(tunai|cash)$/i.test(String((candidatePm as any).nama_metode || (candidatePm as any).namaMetode || "").trim()) &&
        !/^(tunai|cash)$/i.test(String((candidatePm as any).bank || (candidatePm as any).namaBank || "").trim()) &&
        String((candidatePm as any).nomor_rekening || (candidatePm as any).nomorRekening || "").trim() !== "" &&
        String((candidatePm as any).nama_rekening || (candidatePm as any).atasNama || "").trim() !== ""
    );
    const matchedPm = isCandidatePmValidBank ? candidatePm : undefined;
    const bankApproved = Boolean(selectedPmId && matchedPm);

    const conflictSummary: string[] = [];
    if (!companyApproved) {
      conflictSummary.push(
        companySetting?.conflictNotes ||
          "Profil perusahaan cetak Invoice Belum Dikonfigurasi / belum disetujui di Pengaturan -> Konfigurasi Bisnis (SSOT)."
      );
    }
    if (!bankApproved) {
      conflictSummary.push(
        bankSetting?.conflictNotes ||
          "Rekening utama Invoice/WhatsApp Belum Dikonfigurasi atau metode pembayaran tertaut sedang nonaktif (PENDING APPROVAL SSOT)."
      );
    }

    const approvedCompanyName = companyApproved ? String(compVal.namaBiro).trim() : UNCONFIGURED_BILLING_VALUE;
    const approvedBankName = bankApproved
      ? String((matchedPm as any).bank || (matchedPm as any).namaBank || "").trim() || UNCONFIGURED_BILLING_VALUE
      : UNCONFIGURED_BILLING_VALUE;
    const approvedAccountNumber = bankApproved
      ? String((matchedPm as any).nomor_rekening || (matchedPm as any).nomorRekening || "").trim() ||
        UNCONFIGURED_BILLING_VALUE
      : UNCONFIGURED_BILLING_VALUE;
    const approvedAccountHolder = bankApproved
      ? String((matchedPm as any).nama_rekening || (matchedPm as any).atasNama || "").trim() ||
        UNCONFIGURED_BILLING_VALUE
      : UNCONFIGURED_BILLING_VALUE;

    return {
      isConfigured: companyApproved && bankApproved,
      isCompanyApproved: companyApproved,
      isBankApproved: bankApproved,
      isPendingApproval: !companyApproved || !bankApproved,
      conflictSummary,
      companyName: approvedCompanyName,
      companyTagline: companyApproved
        ? String(compVal.tagline || "").trim()
        : `${UNCONFIGURED_BILLING_VALUE} (Menunggu Persetujuan SSOT)`,
      companyAddress: companyApproved ? String(compVal.alamat).trim() : UNCONFIGURED_BILLING_VALUE,
      companyPhone: companyApproved ? String(compVal.telepon).trim() : UNCONFIGURED_BILLING_VALUE,
      companyCity: companyApproved ? String(compVal.kotaCetak).trim() : UNCONFIGURED_BILLING_VALUE,
      companySigner: companyApproved
        ? String(compVal.penandatangan || compVal.namaBiro || "").trim()
        : UNCONFIGURED_BILLING_VALUE,
      bankName: approvedBankName,
      accountNumber: approvedAccountNumber,
      accountHolder: approvedAccountHolder,
      paymentMethodId: bankApproved ? selectedPmId : null,
    };
  }

  public getDiagnostics(): SsotDiagnosticsSummary {
    return this.diagnostics;
  }

  public getActivePaymentMethods(): SsotActivePaymentMethodSummary[] {
    return this.activePaymentMethods;
  }

  public isLoading(): boolean {
    return this.isLoadingState;
  }

  public isSaving(): boolean {
    return this.isSavingState;
  }

  public hasSynced(): boolean {
    return this.hasSyncedState;
  }

  public getError(): string | null {
    return this.lastError;
  }
}

export const systemSettingsStore = new SystemSettingsStore();

export function useSystemSettings() {
  const [, setTick] = useState(0);

  useEffect(() => {
    return systemSettingsStore.subscribe(() => setTick((t) => t + 1));
  }, []);

  return {
    settings: systemSettingsStore.getAllSettings(),
    regionalRules: systemSettingsStore.getRegionalRules(),
    diagnostics: systemSettingsStore.getDiagnostics(),
    activePaymentMethods: systemSettingsStore.getActivePaymentMethods(),
    operationalDefaults: systemSettingsStore.getOperationalDefaults(),
    isLoading: systemSettingsStore.isLoading(),
    isSaving: systemSettingsStore.isSaving(),
    hasSynced: systemSettingsStore.hasSynced(),
    error: systemSettingsStore.getError(),
    refresh: () => systemSettingsStore.refresh(),
    updateSetting: systemSettingsStore.updateSetting.bind(systemSettingsStore),
    updateRegionalRule: systemSettingsStore.updateRegionalRule.bind(systemSettingsStore),
    resolveInvoiceBillingProfile: systemSettingsStore.resolveInvoiceBillingProfile.bind(systemSettingsStore),
    getApprovedRegionalRule: systemSettingsStore.getApprovedRegionalRule.bind(systemSettingsStore),
    getPublicPricingPolicy: systemSettingsStore.getPublicPricingPolicy.bind(systemSettingsStore),
    getTransactionDefaultPolicy: systemSettingsStore.getTransactionDefaultPolicy.bind(systemSettingsStore),
  };
}
