/**
 * Konfigurasi Bisnis (SSOT Database) Panel
 * Rendered inside Settings.tsx so SPV can inspect, manage, and resolve
 * migrated operational configs, billing/bank profile, regional tax rules,
 * and PENDING_APPROVAL conflict entries transparently.
 */

import { useEffect, useState } from "react";
import { Card } from "../ui/card";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Badge } from "../ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Database,
  Info,
  Landmark,
  Loader2,
  MapPin,
  RefreshCw,
  Save,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import {
  DEFAULT_FALLBACK_OPERATIONAL,
  useSystemSettings,
  type SamsatRegionalTaxRuleItem,
} from "../../data/systemSettingsStore";
import { usePaymentMethods } from "../../data/paymentMethodStore";
import { usePricingStore } from "../../data/pricingStore";
import { Phase2hPendingReviewPanel } from "./Phase2hPendingReviewPanel";

interface Props {
  isSvp: boolean;
}

const OPERATIONAL_SETTING_KEYS = [
  "default_plate_prefix",
  "invoice_due_days",
  "min_office_fee",
  "tax_floor_tolerance_ratio",
  "default_process_duration_minutes",
  "task_sla_warning_hours",
  "finance_high_bill_threshold_rp",
  "finance_high_bill_aging_days",
] as const;

export function SystemSsotSettingsPanel({ isSvp }: Props) {
  const {
    settings,
    regionalRules,
    diagnostics,
    activePaymentMethods: ssotPaymentMethods,
    isLoading,
    isSaving,
    refresh,
    updateSetting,
    updateRegionalRule,
  } = useSystemSettings();
  const { methods: storePaymentMethods } = usePaymentMethods();
  const samsatOffices = usePricingStore().getSamsats();
  const [activeSubTab, setActiveSubTab] = useState<"review" | "editor">("review");

  const [draftValues, setDraftValues] = useState<Record<string, string>>({});
  const [selectedSamsatId, setSelectedSamsatId] = useState<string>(
    DEFAULT_FALLBACK_OPERATIONAL.defaultSamsatId
  );
  const [companyForm, setCompanyForm] = useState({
    namaBiro: "",
    tagline: "",
    alamat: "",
    telepon: "",
    kotaCetak: "",
    penandatangan: "",
  });
  const [selectedPaymentMethodId, setSelectedPaymentMethodId] = useState("");
  const [ruleDrafts, setRuleDrafts] = useState<
    Record<
      string,
      {
        pkbSplitRatio: string;
        pkbBaruMultiplier: string;
        opsenPkbMultiplier: string;
        bbn2NjkbRate: string;
        bbn2PkbFallbackRatio: string;
        isBbn2ExemptDefault: "inherit" | "true" | "false";
        overdueMonthOffset: string;
        graceDays: string;
        roundUpPartialMonth: boolean;
        swdklljBbnFeeSplit: string;
      }
    >
  >({});
  const [publicPolicyDraft, setPublicPolicyDraft] = useState({
    roundingPlacementPolicy: "UNSET" as
      | "UNSET"
      | "SINGLE_GRAND_TOTAL_INTO_SAMSAT"
      | "SEPARATE_SAMSAT_AND_GRAND",
    includeOpsenInPkb: "UNSET" as "UNSET" | "true" | "false",
    disableSwdklljWhenOpsenDisabled: "UNSET" as "UNSET" | "true" | "false",
    allowUnconfiguredFallback: "UNSET" as "UNSET" | "true" | "false",
    allowPartialCourierMethods: "UNSET" as "UNSET" | "true" | "false",
  });
  const [txPolicyDraft, setTxPolicyDraft] = useState({
    freeBbnLocked: "UNSET" as "UNSET" | "true" | "false",
    defaultProgramSamsat: "UNSET" as "UNSET" | "NORMAL" | "FREE BIAYA DENDA",
  });

  useEffect(() => {
    const nextDrafts: Record<string, string> = {};
    for (const key of OPERATIONAL_SETTING_KEYS) {
      const rec = settings.find((s) => s.key === key);
      if (rec) {
        nextDrafts[key] = rec.value === null || rec.value === undefined ? "" : String(rec.value);
      }
    }
    setDraftValues(nextDrafts);

    const defSamsat = settings.find((s) => s.key === "default_samsat_id");
    if (defSamsat?.value) setSelectedSamsatId(String(defSamsat.value));

    const comp = settings.find((s) => s.key === "company_profile")?.value;
    if (comp && typeof comp === "object") {
      setCompanyForm({
        namaBiro: comp.namaBiro || "",
        tagline: comp.tagline || "",
        alamat: comp.alamat || "",
        telepon: comp.telepon || "",
        kotaCetak: comp.kotaCetak || "",
        penandatangan: comp.penandatangan || "",
      });
    }

    const bank = settings.find((s) => s.key === "primary_invoice_payment_method_id")?.value;
    if (bank && typeof bank === "object" && bank.paymentMethodId) {
      setSelectedPaymentMethodId(String(bank.paymentMethodId));
    }

    const nextRules: typeof ruleDrafts = {};
    for (const r of regionalRules) {
      nextRules[r.id] = {
        pkbSplitRatio: r.pkbSplitRatio !== null && r.pkbSplitRatio !== undefined ? String(r.pkbSplitRatio) : "",
        pkbBaruMultiplier:
          r.pkbBaruMultiplier !== null && r.pkbBaruMultiplier !== undefined ? String(r.pkbBaruMultiplier) : "",
        opsenPkbMultiplier:
          r.opsenPkbMultiplier !== null && r.opsenPkbMultiplier !== undefined ? String(r.opsenPkbMultiplier) : "",
        bbn2NjkbRate: r.bbn2NjkbRate !== null && r.bbn2NjkbRate !== undefined ? String(r.bbn2NjkbRate) : "",
        bbn2PkbFallbackRatio:
          r.bbn2PkbFallbackRatio !== null && r.bbn2PkbFallbackRatio !== undefined
            ? String(r.bbn2PkbFallbackRatio)
            : "",
        isBbn2ExemptDefault:
          r.isBbn2ExemptDefault === null || r.isBbn2ExemptDefault === undefined
            ? "inherit"
            : r.isBbn2ExemptDefault
              ? "true"
              : "false",
        overdueMonthOffset:
          r.overdueMonthOffset !== null && r.overdueMonthOffset !== undefined ? String(r.overdueMonthOffset) : "",
        graceDays: r.graceDays !== null && r.graceDays !== undefined ? String(r.graceDays) : "",
        roundUpPartialMonth: r.roundUpPartialMonth !== false,
        swdklljBbnFeeSplit:
          r.swdklljBbnFeeSplit !== null && r.swdklljBbnFeeSplit !== undefined
            ? String(r.swdklljBbnFeeSplit)
            : "",
      };
    }
    setRuleDrafts(nextRules);

    const pubPol = settings.find((s) => s.key === "public_pricing_policy")?.value;
    if (pubPol && typeof pubPol === "object") {
      setPublicPolicyDraft({
        roundingPlacementPolicy:
          pubPol.roundingPlacementPolicy === "SINGLE_GRAND_TOTAL_INTO_SAMSAT" ||
          pubPol.roundingPlacementPolicy === "SEPARATE_SAMSAT_AND_GRAND"
            ? pubPol.roundingPlacementPolicy
            : "UNSET",
        includeOpsenInPkb:
          typeof pubPol.includeOpsenInPkb === "boolean"
            ? String(pubPol.includeOpsenInPkb) as "true" | "false"
            : "UNSET",
        disableSwdklljWhenOpsenDisabled:
          typeof pubPol.disableSwdklljWhenOpsenDisabled === "boolean"
            ? String(pubPol.disableSwdklljWhenOpsenDisabled) as "true" | "false"
            : "UNSET",
        allowUnconfiguredFallback:
          typeof pubPol.allowUnconfiguredFallback === "boolean"
            ? String(pubPol.allowUnconfiguredFallback) as "true" | "false"
            : "UNSET",
        allowPartialCourierMethods:
          typeof pubPol.allowPartialCourierMethods === "boolean"
            ? String(pubPol.allowPartialCourierMethods) as "true" | "false"
            : "UNSET",
      });
    }

    const txPol = settings.find((s) => s.key === "transaction_default_policy")?.value;
    if (txPol && typeof txPol === "object") {
      setTxPolicyDraft({
        freeBbnLocked:
          typeof txPol.freeBbnLocked === "boolean"
            ? String(txPol.freeBbnLocked) as "true" | "false"
            : "UNSET",
        defaultProgramSamsat:
          txPol.defaultProgramSamsat === "NORMAL" || txPol.defaultProgramSamsat === "FREE BIAYA DENDA"
            ? txPol.defaultProgramSamsat
            : "UNSET",
      });
    }
  }, [settings, regionalRules]);

  const paymentMethodChoices =
    storePaymentMethods.length > 0
      ? storePaymentMethods
          .filter(
            (pm) =>
              pm.status === "Aktif" &&
              pm.id !== "pm-cash" &&
              !/^(tunai|cash)$/i.test(String(pm.nama_metode || "").trim()) &&
              !/^(tunai|cash)$/i.test(String(pm.bank || "").trim()) &&
              Boolean(String(pm.nomor_rekening || "").trim()) &&
              Boolean(String(pm.nama_rekening || "").trim())
          )
          .map((pm) => ({
            id: pm.id,
            label: `${pm.nama_metode} — ${pm.bank} ${pm.nomor_rekening || ""} a/n ${pm.nama_rekening || "-"}`,
          }))
      : ssotPaymentMethods
          .filter(
            (pm) =>
              pm.id !== "pm-cash" &&
              !/^(tunai|cash)$/i.test(String(pm.namaMetode || "").trim()) &&
              !/^(tunai|cash)$/i.test(String(pm.namaBank || "").trim()) &&
              Boolean(String(pm.nomorRekening || "").trim()) &&
              Boolean(String(pm.atasNama || "").trim())
          )
          .map((pm) => ({
            id: pm.id,
            label: `${pm.namaMetode} — ${pm.namaBank} ${pm.nomorRekening || ""} a/n ${pm.atasNama || "-"}`,
          }));

  const pendingPolicySettings = settings.filter(
    (s) => s.approvalStatus === "PENDING_APPROVAL"
  );

  const handleSaveOperationalSetting = async (key: string, valueType: string) => {
    if (!isSvp) {
      toast.error("Hanya SPV (Administrator) yang dapat mengubah konfigurasi SSOT.");
      return;
    }
    const raw = draftValues[key] ?? "";
    const parsed = valueType === "number" ? Number(raw) : raw.trim();
    const res = await updateSetting(key, { value: parsed, approvalStatus: "APPROVED" });
    if (res.success) {
      toast.success(`Konfigurasi '${key}' berhasil disimpan ke database SSOT.`);
    } else {
      toast.error(res.error || "Gagal menyimpan konfigurasi SSOT.");
    }
  };

  const handleSaveDefaultSamsat = async () => {
    if (!isSvp) {
      toast.error("Hanya SPV yang dapat mengubah default Samsat.");
      return;
    }
    const office = samsatOffices.find((o) => o.id === selectedSamsatId);
    const r1 = await updateSetting("default_samsat_id", {
      value: selectedSamsatId,
      approvalStatus: "APPROVED",
    });
    const r2 = await updateSetting("default_samsat_wilayah", {
      value: office?.wilayah || office?.name || selectedSamsatId,
      approvalStatus: "APPROVED",
    });
    if (r1.success && r2.success) {
      toast.success("Default Samsat & wilayah form order berhasil diperbarui di database SSOT.");
    } else {
      toast.error(r1.error || r2.error || "Gagal memperbarui default Samsat.");
    }
  };

  const handleApproveCompanyProfile = async () => {
    if (!isSvp) return;
    if (
      !companyForm.namaBiro.trim() ||
      !companyForm.alamat.trim() ||
      !companyForm.telepon.trim() ||
      !companyForm.kotaCetak.trim()
    ) {
      toast.error("Nama biro, alamat, nomor telepon/WhatsApp, dan kota cetak wajib diisi sebelum menyetujui profil.");
      return;
    }
    const res = await updateSetting("company_profile", {
      value: {
        configured: true,
        ...companyForm,
      },
      approvalStatus: "APPROVED",
    });
    if (res.success) {
      toast.success("Profil perusahaan resmi disimpan & diaktifkan sebagai SSOT cetak Invoice.");
    } else {
      toast.error(res.error || "Gagal menyimpan profil perusahaan.");
    }
  };

  const handleApprovePrimaryBank = async () => {
    if (!isSvp) return;
    if (!selectedPaymentMethodId) {
      toast.error("Pilih salah satu rekening aktif dari Master Payment Methods.");
      return;
    }
    const res = await updateSetting("primary_invoice_payment_method_id", {
      value: {
        configured: true,
        paymentMethodId: selectedPaymentMethodId,
      },
      approvalStatus: "APPROVED",
    });
    if (res.success) {
      toast.success("Rekening utama Invoice & WhatsApp berhasil ditautkan ke database payment_methods.");
    } else {
      toast.error(res.error || "Gagal menyetujui rekening utama.");
    }
  };

  const parseNullableNumber = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : null;
  };

  const parseNullableInt = (raw: string): number | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isFinite(n) ? Math.trunc(n) : null;
  };

  const handleSaveRegionalRule = async (
    rule: SamsatRegionalTaxRuleItem,
    approve: boolean
  ) => {
    if (!isSvp) return;
    const d = ruleDrafts[rule.id];
    if (!d) return;
    const pkbSplitRatio = parseNullableNumber(d.pkbSplitRatio);
    const pkbBaruMultiplier = parseNullableNumber(d.pkbBaruMultiplier);
    const opsenPkbMultiplier = parseNullableNumber(d.opsenPkbMultiplier);
    const bbn2NjkbRate = parseNullableNumber(d.bbn2NjkbRate);
    const bbn2PkbFallbackRatio = parseNullableNumber(d.bbn2PkbFallbackRatio);
    const overdueMonthOffset = parseNullableInt(d.overdueMonthOffset);
    const graceDays = parseNullableInt(d.graceDays);
    const swdklljBbnFeeSplit = parseNullableInt(d.swdklljBbnFeeSplit);

    for (const [label, val] of [
      ["PKB Split", pkbSplitRatio],
      ["PKB Multiplier", pkbBaruMultiplier],
      ["Opsen Mult.", opsenPkbMultiplier],
      ["BBN2 NJKB Rate", bbn2NjkbRate],
      ["BBN2 PKB Fallback", bbn2PkbFallbackRatio],
    ] as const) {
      if (val !== null && val < 0) {
        toast.error(`${label} tidak boleh bernilai negatif.`);
        return;
      }
    }
    if (overdueMonthOffset !== null && (overdueMonthOffset < 0 || overdueMonthOffset > 24)) {
      toast.error("Month Offset harus di antara 0 dan 24.");
      return;
    }
    if (graceDays !== null && (graceDays < 0 || graceDays > 60)) {
      toast.error("Grace Days harus di antara 0 dan 60 hari.");
      return;
    }
    if (swdklljBbnFeeSplit !== null && (swdklljBbnFeeSplit < -10 || swdklljBbnFeeSplit > 10)) {
      toast.error("SWDKLLJ BBN Offset harus di antara -10 dan +10.");
      return;
    }

    const res = await updateRegionalRule(rule.id, {
      pkbSplitRatio,
      pkbBaruMultiplier,
      opsenPkbMultiplier,
      bbn2NjkbRate,
      bbn2PkbFallbackRatio,
      isBbn2ExemptDefault:
        d.isBbn2ExemptDefault === "inherit" ? null : d.isBbn2ExemptDefault === "true",
      overdueMonthOffset,
      graceDays,
      roundUpPartialMonth: d.roundUpPartialMonth,
      swdklljBbnFeeSplit,
      approvalStatus: approve ? "APPROVED" : rule.approvalStatus,
    });
    if (res.success) {
      toast.success(
        approve
          ? `Aturan wilayah '${rule.namaProvinsi}' disetujui & aktif sebagai SSOT DB.`
          : `Draft aturan wilayah '${rule.namaProvinsi}' tersimpan.`
      );
    } else {
      toast.error(res.error || "Gagal memperbarui aturan wilayah.");
    }
  };

  const handleSavePublicPricingPolicy = async (approve: boolean) => {
    if (!isSvp) return;
    if (
      approve &&
      (publicPolicyDraft.roundingPlacementPolicy === "UNSET" ||
        publicPolicyDraft.includeOpsenInPkb === "UNSET" ||
        publicPolicyDraft.disableSwdklljWhenOpsenDisabled === "UNSET" ||
        publicPolicyDraft.allowUnconfiguredFallback === "UNSET" ||
        publicPolicyDraft.allowPartialCourierMethods === "UNSET")
    ) {
      toast.error("Seluruh 5 opsi public_pricing_policy wajib dipilih sebelum menyetujui kebijakan.");
      return;
    }
    const payload = {
      configured: approve,
      roundingPlacementPolicy:
        publicPolicyDraft.roundingPlacementPolicy === "UNSET"
          ? null
          : publicPolicyDraft.roundingPlacementPolicy,
      includeOpsenInPkb:
        publicPolicyDraft.includeOpsenInPkb === "UNSET"
          ? null
          : publicPolicyDraft.includeOpsenInPkb === "true",
      disableSwdklljWhenOpsenDisabled:
        publicPolicyDraft.disableSwdklljWhenOpsenDisabled === "UNSET"
          ? null
          : publicPolicyDraft.disableSwdklljWhenOpsenDisabled === "true",
      allowUnconfiguredFallback:
        publicPolicyDraft.allowUnconfiguredFallback === "UNSET"
          ? null
          : publicPolicyDraft.allowUnconfiguredFallback === "true",
      allowPartialCourierMethods:
        publicPolicyDraft.allowPartialCourierMethods === "UNSET"
          ? null
          : publicPolicyDraft.allowPartialCourierMethods === "true",
    };
    const res = await updateSetting("public_pricing_policy", {
      value: payload,
      approvalStatus: approve ? "APPROVED" : "PENDING_APPROVAL",
    });
    if (res.success) {
      toast.success(
        approve
          ? "Kebijakan public_pricing_policy disetujui & aktif di database SSOT."
          : "Draft public_pricing_policy tersimpan (tetap PENDING_APPROVAL)."
      );
    } else {
      toast.error(res.error || "Gagal menyimpan public_pricing_policy.");
    }
  };

  const handleSaveTransactionDefaultPolicy = async (approve: boolean) => {
    if (!isSvp) return;
    if (
      approve &&
      (txPolicyDraft.freeBbnLocked === "UNSET" || txPolicyDraft.defaultProgramSamsat === "UNSET")
    ) {
      toast.error("Seluruh opsi transaction_default_policy wajib dipilih sebelum menyetujui kebijakan.");
      return;
    }
    const payload = {
      configured: approve,
      freeBbnLocked:
        txPolicyDraft.freeBbnLocked === "UNSET" ? null : txPolicyDraft.freeBbnLocked === "true",
      defaultProgramSamsat:
        txPolicyDraft.defaultProgramSamsat === "UNSET" ? null : txPolicyDraft.defaultProgramSamsat,
    };
    const res = await updateSetting("transaction_default_policy", {
      value: payload,
      approvalStatus: approve ? "APPROVED" : "PENDING_APPROVAL",
    });
    if (res.success) {
      toast.success(
        approve
          ? "Kebijakan transaction_default_policy disetujui & aktif di database SSOT."
          : "Draft transaction_default_policy tersimpan (tetap PENDING_APPROVAL)."
      );
    } else {
      toast.error(res.error || "Gagal menyimpan transaction_default_policy.");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Toolbar */}
      <Card className="p-5 border border-border/80 bg-card shadow-xs rounded-xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Database className="w-4.5 h-4.5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-semibold text-foreground">
                  Konfigurasi Bisnis & Aturan SSOT Database
                </h3>
                <Badge variant="outline" className="text-[10px]">
                  Phase 2G/2H SSOT
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Pusat pengelolaan aturan operasional yang telah dimigrasikan ke database serta resolusi konflik berstatus{" "}
                <strong>PENDING APPROVAL</strong> tanpa fallback diam-diam.
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refresh()}
            disabled={isLoading}
            className="h-8 text-xs gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Segarkan DB
          </Button>
        </div>

        {/* Diagnostics strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-border/50 text-xs">
          <div className="p-2.5 rounded-lg bg-secondary/20 border border-border/60">
            <p className="text-[11px] text-muted-foreground">Pending Approval</p>
            <p className="text-sm font-bold text-amber-600 dark:text-amber-400">
              {pendingPolicySettings.length +
                regionalRules.filter((r) => r.approvalStatus === "PENDING_APPROVAL").length}{" "}
              Item
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-secondary/20 border border-border/60">
            <p className="text-[11px] text-muted-foreground">Samsat R2 = NULL</p>
            <p className="text-sm font-bold text-foreground">
              {diagnostics.samsatNullR2Count} Komponen
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-secondary/20 border border-border/60">
            <p className="text-[11px] text-muted-foreground">Item Tes (mutasi-tes*)</p>
            <p className="text-sm font-bold text-foreground">
              {diagnostics.mutasiTestItems.length} Baris
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-secondary/20 border border-border/60">
            <p className="text-[11px] text-muted-foreground">Tabel Legacy Aktif (Read-Only)</p>
            <p className="text-sm font-bold text-foreground">
              {diagnostics.legacyTablesPresent.length} Tabel
            </p>
          </div>
        </div>

        {/* Sub-tab switcher: 7-Group Business Review vs Approval Editor */}
        <div className="flex flex-wrap items-center gap-2 mt-4 pt-3 border-t border-border/50">
          <Button
            type="button"
            variant={activeSubTab === "review" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveSubTab("review")}
            className="h-8 text-xs"
          >
            Review 7 Kelompok Pending
          </Button>
          <Button
            type="button"
            variant={activeSubTab === "editor" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveSubTab("editor")}
            className="h-8 text-xs"
          >
            Editor & Persetujuan SSOT
          </Button>
        </div>
      </Card>

      {activeSubTab === "review" && (
        <Phase2hPendingReviewPanel
          settings={settings}
          regionalRules={regionalRules}
          diagnostics={diagnostics}
          activePaymentMethods={ssotPaymentMethods}
          onSwitchToApprovalEditor={() => setActiveSubTab("editor")}
        />
      )}

      {activeSubTab === "editor" && (
        <>
      {/* Section A: Approved Operational Parameters */}
      <Card className="p-5 border border-border/80 bg-card shadow-xs rounded-xl space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2 border-b border-border/50 pb-3">
          <div>
            <h4 className="text-sm font-semibold text-foreground">
              A. Parameter Operasional SSOT (Aktif dari Database)
            </h4>
            <p className="text-xs text-muted-foreground mt-0.5">
              Menggantikan konstanta hardcoded pada validasi order, jatuh tempo invoice, pengingat finance, dan SLA kurir.
            </p>
          </div>
          <Badge className="bg-emerald-600 text-white text-[10px]">APPROVED SSOT</Badge>
        </div>

        {/* Default Samsat & Plate Prefix */}
        <div className="p-3.5 rounded-lg border border-border/70 bg-secondary/10 space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
            <div className="md:col-span-2 space-y-1">
              <Label className="text-xs font-medium">Default Samsat Asal (Form Buat Order & Simulasi)</Label>
              <Select
                value={selectedSamsatId}
                onValueChange={setSelectedSamsatId}
                disabled={!isSvp || isSaving}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Pilih Kantor Samsat Default" />
                </SelectTrigger>
                <SelectContent>
                  {samsatOffices
                    .filter((o) => o.id && o.id !== "-")
                    .map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.name} ({o.wilayah})
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={!isSvp || isSaving}
              onClick={handleSaveDefaultSamsat}
              className="h-9 text-xs gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Simpan Samsat Default
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {OPERATIONAL_SETTING_KEYS.map((key) => {
            const rec = settings.find((s) => s.key === key);
            if (!rec) return null;
            return (
              <div
                key={key}
                className="p-3.5 rounded-lg border border-border/70 bg-secondary/10 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <Label className="text-xs font-semibold text-foreground">{rec.label}</Label>
                    <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                      {rec.description}
                    </p>
                  </div>
                  <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                    v{rec.version}
                  </Badge>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <Input
                    type={rec.valueType === "number" ? "number" : "text"}
                    step={key === "tax_floor_tolerance_ratio" ? "0.05" : "1"}
                    value={draftValues[key] ?? ""}
                    onChange={(e) =>
                      setDraftValues((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                    disabled={!isSvp || isSaving}
                    className="h-8 text-xs font-mono"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!isSvp || isSaving}
                    onClick={() => handleSaveOperationalSetting(key, rec.valueType)}
                    className="h-8 px-3 text-xs shrink-0 gap-1"
                  >
                    <Save className="w-3 h-3" />
                    Simpan
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Section B: Billing Profile & Primary Bank Resolution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Company Profile */}
        <Card className="p-5 border border-border/80 bg-card shadow-xs rounded-xl space-y-3.5">
          <div className="flex items-start justify-between gap-2 border-b border-border/50 pb-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary shrink-0" />
              <h4 className="text-sm font-semibold text-foreground">
                B1. Profil Perusahaan Cetak Invoice
              </h4>
            </div>
            <Badge
              variant="outline"
              className={
                settings.find((s) => s.key === "company_profile")?.approvalStatus === "APPROVED"
                  ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-[10px]"
                  : "bg-amber-500/10 text-amber-700 border-amber-500/30 text-[10px]"
              }
            >
              {settings.find((s) => s.key === "company_profile")?.approvalStatus === "APPROVED"
                ? "APPROVED"
                : "PENDING APPROVAL"}
            </Badge>
          </div>

          {settings.find((s) => s.key === "company_profile")?.conflictNotes && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{settings.find((s) => s.key === "company_profile")?.conflictNotes}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="space-y-1">
              <Label className="text-[11px]">Nama Biro Jasa *</Label>
              <Input
                value={companyForm.namaBiro}
                placeholder="Nama badan usaha / biro jasa resmi"
                onChange={(e) => setCompanyForm((p) => ({ ...p, namaBiro: e.target.value }))}
                disabled={!isSvp}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">No. Telp / WhatsApp Resmi *</Label>
              <Input
                value={companyForm.telepon}
                placeholder="Nomor telepon / WhatsApp kantor resmi"
                onChange={(e) => setCompanyForm((p) => ({ ...p, telepon: e.target.value }))}
                disabled={!isSvp}
                className="h-8 text-xs"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-[11px]">Tagline / Deskripsi Singkat Perusahaan</Label>
              <Input
                value={companyForm.tagline}
                placeholder="Contoh: Jasa Pengurusan Dokumen Kendaraan"
                onChange={(e) => setCompanyForm((p) => ({ ...p, tagline: e.target.value }))}
                disabled={!isSvp}
                className="h-8 text-xs"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-[11px]">Alamat Lengkap Cetak Invoice *</Label>
              <Input
                value={companyForm.alamat}
                placeholder="Alamat kantor resmi yang dicetak pada faktur"
                onChange={(e) => setCompanyForm((p) => ({ ...p, alamat: e.target.value }))}
                disabled={!isSvp}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Kota Tanda Tangan *</Label>
              <Input
                value={companyForm.kotaCetak}
                placeholder="Nama kota tempat faktur ditandatangani"
                onChange={(e) => setCompanyForm((p) => ({ ...p, kotaCetak: e.target.value }))}
                disabled={!isSvp}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px]">Label Penandatangan</Label>
              <Input
                value={companyForm.penandatangan}
                placeholder="Kosongkan untuk mengikuti Nama Biro"
                onChange={(e) => setCompanyForm((p) => ({ ...p, penandatangan: e.target.value }))}
                disabled={!isSvp}
                className="h-8 text-xs"
              />
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            disabled={!isSvp || isSaving}
            onClick={handleApproveCompanyProfile}
            className="h-8 text-xs gap-1.5"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            Setujui & Simpan Profil Perusahaan SSOT
          </Button>
        </Card>

        {/* Primary Payment Method */}
        <Card className="p-5 border border-border/80 bg-card shadow-xs rounded-xl space-y-3.5">
          <div className="flex items-start justify-between gap-2 border-b border-border/50 pb-3">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-primary shrink-0" />
              <h4 className="text-sm font-semibold text-foreground">
                B2. Rekening Utama Tagihan Invoice & WhatsApp
              </h4>
            </div>
            <Badge
              variant="outline"
              className={
                settings.find((s) => s.key === "primary_invoice_payment_method_id")?.approvalStatus === "APPROVED"
                  ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-[10px]"
                  : "bg-amber-500/10 text-amber-700 border-amber-500/30 text-[10px]"
              }
            >
              {settings.find((s) => s.key === "primary_invoice_payment_method_id")?.approvalStatus === "APPROVED"
                ? "APPROVED"
                : "PENDING APPROVAL"}
            </Badge>
          </div>

          {settings.find((s) => s.key === "primary_invoice_payment_method_id")?.conflictNotes && (
            <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                {settings.find((s) => s.key === "primary_invoice_payment_method_id")?.conflictNotes}
              </span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Pilih Rekening Resmi dari Master Payment Methods DB</Label>
            <Select
              value={selectedPaymentMethodId}
              onValueChange={setSelectedPaymentMethodId}
              disabled={!isSvp || isSaving}
            >
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Pilih rekening aktif dari DB payment_methods..." />
              </SelectTrigger>
              <SelectContent>
                {paymentMethodChoices.map((pm) => (
                  <SelectItem key={pm.id} value={pm.id}>
                    {pm.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            type="button"
            size="sm"
            disabled={!isSvp || isSaving || !selectedPaymentMethodId}
            onClick={handleApprovePrimaryBank}
            className="h-8 text-xs gap-1.5"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            Tetapkan Rekening Resmi Invoice
          </Button>
        </Card>
      </div>

      {/* Section C: Regional Tax Rules (`samsat_regional_tax_rules`) */}
      <Card className="p-5 border border-border/80 bg-card shadow-xs rounded-xl space-y-4">
        <div className="flex items-start justify-between gap-2 border-b border-border/50 pb-3 flex-wrap">
          <div className="flex items-center gap-2">
            <MapPin className="w-4 h-4 text-primary shrink-0" />
            <div>
              <h4 className="text-sm font-semibold text-foreground">
                C. Aturan Pajak Wilayah & Keterlambatan (`samsat_regional_tax_rules`)
              </h4>
              <p className="text-xs text-muted-foreground mt-0.5">
                Menggantikan deteksi keyword wilayah manual & faktor daerah hardcoded setelah disetujui SPV per provinsi.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          {regionalRules.map((rule) => {
            const d = ruleDrafts[rule.id] || {
              pkbSplitRatio: "",
              pkbBaruMultiplier: "",
              opsenPkbMultiplier: "",
              bbn2NjkbRate: "",
              bbn2PkbFallbackRatio: "",
              isBbn2ExemptDefault: "inherit" as const,
              overdueMonthOffset: "",
              graceDays: "",
              roundUpPartialMonth: true,
              swdklljBbnFeeSplit: "",
            };
            return (
              <div
                key={rule.id}
                className="p-4 rounded-lg border border-border/80 bg-secondary/10 space-y-3"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-foreground">
                      {rule.namaProvinsi}
                    </span>
                    <Badge variant="outline" className="text-[10px] font-mono">
                      {rule.id}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      Kendaraan: {rule.vehicleType || "ALL"}
                    </Badge>
                  </div>
                  <Badge
                    variant="outline"
                    className={
                      rule.approvalStatus === "APPROVED"
                        ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30 text-[10px]"
                        : "bg-amber-500/10 text-amber-700 border-amber-500/30 text-[10px]"
                    }
                  >
                    {rule.approvalStatus === "APPROVED" ? "APPROVED" : "PENDING APPROVAL"}
                  </Badge>
                </div>

                {rule.conflictNotes && (
                  <div className="p-2.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300 flex items-start gap-2">
                    <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{rule.conflictNotes}</span>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 text-[11px]">
                  <div>
                    <Label className="text-[10px]">PKB Split</Label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="Kosong (Pending)"
                      value={d.pkbSplitRatio}
                      onChange={(e) =>
                        setRuleDrafts((p) => ({
                          ...p,
                          [rule.id]: { ...d, pkbSplitRatio: e.target.value },
                        }))
                      }
                      disabled={!isSvp}
                      className="h-7 text-xs font-mono mt-0.5"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px]">PKB Multiplier</Label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="Kosong (Pending)"
                      value={d.pkbBaruMultiplier}
                      onChange={(e) =>
                        setRuleDrafts((p) => ({
                          ...p,
                          [rule.id]: { ...d, pkbBaruMultiplier: e.target.value },
                        }))
                      }
                      disabled={!isSvp}
                      className="h-7 text-xs font-mono mt-0.5"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px]">Opsen Mult.</Label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="Kosong (Pending)"
                      value={d.opsenPkbMultiplier}
                      onChange={(e) =>
                        setRuleDrafts((p) => ({
                          ...p,
                          [rule.id]: { ...d, opsenPkbMultiplier: e.target.value },
                        }))
                      }
                      disabled={!isSvp}
                      className="h-7 text-xs font-mono mt-0.5"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px]">BBN2 NJKB Rate</Label>
                    <Input
                      type="number"
                      step="0.005"
                      placeholder="Kosong"
                      value={d.bbn2NjkbRate}
                      onChange={(e) =>
                        setRuleDrafts((p) => ({
                          ...p,
                          [rule.id]: { ...d, bbn2NjkbRate: e.target.value },
                        }))
                      }
                      disabled={!isSvp}
                      className="h-7 text-xs font-mono mt-0.5"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px]">BBN2 PKB Fallback</Label>
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="Kosong"
                      value={d.bbn2PkbFallbackRatio}
                      onChange={(e) =>
                        setRuleDrafts((p) => ({
                          ...p,
                          [rule.id]: { ...d, bbn2PkbFallbackRatio: e.target.value },
                        }))
                      }
                      disabled={!isSvp}
                      className="h-7 text-xs font-mono mt-0.5"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px]">Month Offset</Label>
                    <Input
                      type="number"
                      step="1"
                      placeholder="Kosong"
                      value={d.overdueMonthOffset}
                      onChange={(e) =>
                        setRuleDrafts((p) => ({
                          ...p,
                          [rule.id]: { ...d, overdueMonthOffset: e.target.value },
                        }))
                      }
                      disabled={!isSvp}
                      className="h-7 text-xs font-mono mt-0.5"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px]">Grace Days (0–60)</Label>
                    <Input
                      type="number"
                      step="1"
                      min="0"
                      max="60"
                      placeholder="0"
                      value={d.graceDays}
                      onChange={(e) =>
                        setRuleDrafts((p) => ({
                          ...p,
                          [rule.id]: { ...d, graceDays: e.target.value },
                        }))
                      }
                      disabled={!isSvp}
                      className="h-7 text-xs font-mono mt-0.5"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px]">Default Bebas BBN2</Label>
                    <Select
                      value={d.isBbn2ExemptDefault}
                      onValueChange={(val: "inherit" | "true" | "false") =>
                        setRuleDrafts((p) => ({
                          ...p,
                          [rule.id]: { ...d, isBbn2ExemptDefault: val },
                        }))
                      }
                      disabled={!isSvp}
                    >
                      <SelectTrigger className="h-7 text-[11px] mt-0.5">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="inherit">Kosong (Ikut Sistem)</SelectItem>
                        <SelectItem value="true">Bebas BBN2 (true)</SelectItem>
                        <SelectItem value="false">BBN2 Berbayar (false)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-[10px]">SWDKLLJ BBN Offset</Label>
                    <Input
                      type="number"
                      step="1"
                      min="-10"
                      max="10"
                      placeholder="-1 / 0"
                      value={d.swdklljBbnFeeSplit}
                      onChange={(e) =>
                        setRuleDrafts((p) => ({
                          ...p,
                          [rule.id]: { ...d, swdklljBbnFeeSplit: e.target.value },
                        }))
                      }
                      disabled={!isSvp}
                      className="h-7 text-xs font-mono mt-0.5"
                    />
                  </div>
                  <div className="flex flex-col justify-end pb-1">
                    <label className="flex items-center gap-1.5 text-[10px] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={d.roundUpPartialMonth}
                        onChange={(e) =>
                          setRuleDrafts((p) => ({
                            ...p,
                            [rule.id]: { ...d, roundUpPartialMonth: e.target.checked },
                          }))
                        }
                        disabled={!isSvp}
                        className="rounded border-border"
                      />
                      <span>Bulatkan Sisa Hari (+1 Bln)</span>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!isSvp || isSaving}
                    onClick={() => handleSaveRegionalRule(rule, false)}
                    className="h-7 text-[11px]"
                  >
                    Simpan Draft
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={!isSvp || isSaving}
                    onClick={() => handleSaveRegionalRule(rule, true)}
                    className="h-7 text-[11px] gap-1"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    Setujui & Aktifkan Rule DB
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Section D: Pending & Policy Config Editors */}
      {(() => {
        const pubRec = settings.find((s) => s.key === "public_pricing_policy");
        const txRec = settings.find((s) => s.key === "transaction_default_policy");
        return (
          <Card className="p-5 border border-border/80 bg-card shadow-xs rounded-xl space-y-4">
            <div className="flex items-center justify-between gap-2 border-b border-border/50 pb-3 flex-wrap">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
                <div>
                  <h4 className="text-sm font-semibold text-foreground">
                    D. Kebijakan Parity Publik & Default Transaksi (`system_settings`)
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Konfigurasi eksplisit untuk `public_pricing_policy` dan `transaction_default_policy`. Tetap menjaga perilaku kompatibilitas selama berstatus PENDING_APPROVAL.
                  </p>
                </div>
              </div>
            </div>

            {/* 1. public_pricing_policy editor */}
            <div className="p-4 rounded-lg border border-border/80 bg-secondary/10 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <span className="text-xs font-semibold text-foreground">
                    {pubRec?.label || "Kebijakan Parity Kalkulasi Publik vs Internal"}
                  </span>
                  <p className="text-[11px] text-muted-foreground">
                    {pubRec?.description || "Menyatukan pembulatan, opsen PKB, SWDKLLJ, fallback tarif, dan kurir publik."}
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={
                    pubRec?.approvalStatus === "APPROVED"
                      ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30 text-[10px]"
                      : "bg-amber-500/10 text-amber-700 border-amber-500/30 text-[10px]"
                  }
                >
                  {pubRec?.approvalStatus === "APPROVED" ? "APPROVED" : "PENDING APPROVAL"}
                </Badge>
              </div>
              {pubRec?.conflictNotes && (
                <div className="p-2 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300">
                  {pubRec.conflictNotes}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <Label className="text-[10px]">Rounding Placement Policy</Label>
                  <Select
                    value={publicPolicyDraft.roundingPlacementPolicy}
                    onValueChange={(val: any) =>
                      setPublicPolicyDraft((p) => ({ ...p, roundingPlacementPolicy: val }))
                    }
                    disabled={!isSvp}
                  >
                    <SelectTrigger className="h-8 text-xs mt-0.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNSET">Belum Dipilih (Pending)</SelectItem>
                      <SelectItem value="SINGLE_GRAND_TOTAL_INTO_SAMSAT">SINGLE_GRAND_TOTAL_INTO_SAMSAT</SelectItem>
                      <SelectItem value="SEPARATE_SAMSAT_AND_GRAND">SEPARATE_SAMSAT_AND_GRAND</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-[10px]">Gabung Opsen ke PKB (`includeOpsenInPkb`)</Label>
                  <Select
                    value={publicPolicyDraft.includeOpsenInPkb}
                    onValueChange={(val: any) =>
                      setPublicPolicyDraft((p) => ({ ...p, includeOpsenInPkb: val }))
                    }
                    disabled={!isSvp}
                  >
                    <SelectTrigger className="h-8 text-xs mt-0.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNSET">Belum Dipilih (Pending)</SelectItem>
                      <SelectItem value="true">Gabung Opsen ke PKB (true)</SelectItem>
                      <SelectItem value="false">Pisahkan Opsen PKB (false)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-[10px]">Matikan SWDKLLJ Saat Opsen Mati</Label>
                  <Select
                    value={publicPolicyDraft.disableSwdklljWhenOpsenDisabled}
                    onValueChange={(val: any) =>
                      setPublicPolicyDraft((p) => ({ ...p, disableSwdklljWhenOpsenDisabled: val }))
                    }
                    disabled={!isSvp}
                  >
                    <SelectTrigger className="h-8 text-xs mt-0.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNSET">Belum Dipilih (Pending)</SelectItem>
                      <SelectItem value="true">Ya, Nonaktifkan (true)</SelectItem>
                      <SelectItem value="false">Tidak, Tetap Hitung (false)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-[10px]">Izinkan Fallback Layanan Kosong</Label>
                  <Select
                    value={publicPolicyDraft.allowUnconfiguredFallback}
                    onValueChange={(val: any) =>
                      setPublicPolicyDraft((p) => ({ ...p, allowUnconfiguredFallback: val }))
                    }
                    disabled={!isSvp}
                  >
                    <SelectTrigger className="h-8 text-xs mt-0.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNSET">Belum Dipilih (Pending)</SelectItem>
                      <SelectItem value="true">Izinkan Fallback (true)</SelectItem>
                      <SelectItem value="false">Blokir UNCONFIGURED (false)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-[10px]">Kurir Parsial Publik (Antar/Jemput Saja)</Label>
                  <Select
                    value={publicPolicyDraft.allowPartialCourierMethods}
                    onValueChange={(val: any) =>
                      setPublicPolicyDraft((p) => ({ ...p, allowPartialCourierMethods: val }))
                    }
                    disabled={!isSvp}
                  >
                    <SelectTrigger className="h-8 text-xs mt-0.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNSET">Belum Dipilih (Pending)</SelectItem>
                      <SelectItem value="true">Izinkan 4 Metode (true)</SelectItem>
                      <SelectItem value="false">Hanya 2 Metode (false)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!isSvp || isSaving}
                  onClick={() => handleSavePublicPricingPolicy(false)}
                  className="h-7 text-[11px]"
                >
                  Simpan Draft
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!isSvp || isSaving}
                  onClick={() => handleSavePublicPricingPolicy(true)}
                  className="h-7 text-[11px] gap-1"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Setujui & Aktifkan Policy Publik
                </Button>
              </div>
            </div>

            {/* 2. transaction_default_policy editor */}
            <div className="p-4 rounded-lg border border-border/80 bg-secondary/10 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <span className="text-xs font-semibold text-foreground">
                    {txRec?.label || "Kebijakan Default freeBbn & programSamsat Order"}
                  </span>
                  <p className="text-[11px] text-muted-foreground">
                    {txRec?.description || "Mengatur apakah Buat Order & API Publik mengunci Bebas BBN & program NORMAL."}
                  </p>
                </div>
                <Badge
                  variant="outline"
                  className={
                    txRec?.approvalStatus === "APPROVED"
                      ? "bg-emerald-500/10 text-emerald-700 border-emerald-500/30 text-[10px]"
                      : "bg-amber-500/10 text-amber-700 border-amber-500/30 text-[10px]"
                  }
                >
                  {txRec?.approvalStatus === "APPROVED" ? "APPROVED" : "PENDING APPROVAL"}
                </Badge>
              </div>
              {txRec?.conflictNotes && (
                <div className="p-2 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-800 dark:text-amber-300">
                  {txRec.conflictNotes}
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <Label className="text-[10px]">Kunci Bebas BBN (`freeBbnLocked`)</Label>
                  <Select
                    value={txPolicyDraft.freeBbnLocked}
                    onValueChange={(val: any) =>
                      setTxPolicyDraft((p) => ({ ...p, freeBbnLocked: val }))
                    }
                    disabled={!isSvp}
                  >
                    <SelectTrigger className="h-8 text-xs mt-0.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNSET">Belum Dipilih (Pending)</SelectItem>
                      <SelectItem value="true">Kunci freeBbn = true</SelectItem>
                      <SelectItem value="false">Ikuti Regional Rule (false)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-[10px]">Default Program Samsat Order (`defaultProgramSamsat`)</Label>
                  <Select
                    value={txPolicyDraft.defaultProgramSamsat}
                    onValueChange={(val: any) =>
                      setTxPolicyDraft((p) => ({ ...p, defaultProgramSamsat: val }))
                    }
                    disabled={!isSvp}
                  >
                    <SelectTrigger className="h-8 text-xs mt-0.5">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="UNSET">Belum Dipilih (Pending)</SelectItem>
                      <SelectItem value="NORMAL">NORMAL</SelectItem>
                      <SelectItem value="FREE BIAYA DENDA">FREE BIAYA DENDA</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!isSvp || isSaving}
                  onClick={() => handleSaveTransactionDefaultPolicy(false)}
                  className="h-7 text-[11px]"
                >
                  Simpan Draft
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!isSvp || isSaving}
                  onClick={() => handleSaveTransactionDefaultPolicy(true)}
                  className="h-7 text-[11px] gap-1"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Setujui & Aktifkan Default Order
                </Button>
              </div>
            </div>
          </Card>
        );
      })()}

      {/* Section E: Remaining Pending Policy Conflicts Summary */}
      {pendingPolicySettings.length > 0 && (
        <Card className="p-5 border border-amber-500/40 bg-amber-500/5 shadow-xs rounded-xl space-y-3">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-semibold text-sm">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              E. Ringkasan Aturan Bisnis Berstatus PENDING APPROVAL ({pendingPolicySettings.length} Item Konflik)
            </span>
          </div>
          <div className="space-y-2">
            {pendingPolicySettings.map((item) => (
              <div
                key={item.key}
                className="p-3 rounded-lg bg-card border border-amber-500/30 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{item.label}</span>
                  <Badge variant="outline" className="text-[10px] font-mono">
                    {item.key}
                  </Badge>
                </div>
                {item.conflictNotes && (
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {item.conflictNotes}
                  </p>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
        </>
      )}
    </div>
  );
}
