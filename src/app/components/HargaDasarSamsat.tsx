import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  Search,
  Plus,
  RotateCcw,
  Pencil,
  Check,
  X,
  ArrowLeft,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Lock,
  Settings2,
  LayoutList,
  Table2,
} from "lucide-react";
import { toast } from "sonner";
import { usePricingStore } from "../data/pricingStore";
import { permissionStore, usePermissionStore } from "../data/permissionStore";
import { useNavigationGuard } from "../context/NavigationGuardContext";
import { SamsatCostItem, SamsatMasterItem } from "../../domain/pricing/types";
import {
  NATIONAL_TARGET_ID,
  DualDraftMap,
  formatRupiah,
  isMasterComponentActive,
  getNationalPriceForVehicle,
  parseIntegerTariffInput,
  buildDualDraftMapForTarget,
  areDualDraftMapsEqual,
  resolveDualSourceDisplay,
  formatSamsatRegionParts,
  getSamsatSearchableText,
} from "../../domain/pricing/hargaDasarHelpers";
import { ComponentConfigDialog } from "./ComponentConfigDialog";
import { HargaDasarGroupedMatrix } from "./HargaDasarGroupedMatrix";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Badge } from "./ui/badge";
import { Checkbox } from "./ui/checkbox";
import { Label } from "./ui/label";
import { DataTableEmptyRow } from "./ui/data-table";
import { ProvinsiFilterSelect } from "./ProvinsiFilterSelect";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { cn } from "./ui/utils";

type ComponentCategoryFilter = "ALL" | "Mutasi Keluar" | "Mutasi Masuk";
type HargaDasarViewMode = "master-detail" | "grouped-matrix";

const SAMSAT_PAGE_SIZE = 25;

type PendingTransition =
  | { type: "target"; targetId: string; fromMobileList?: boolean }
  | { type: "category"; category: ComponentCategoryFilter }
  | { type: "mobileBack" }
  | { type: "openConfig" }
  | { type: "viewMode"; mode: HargaDasarViewMode };

export function HargaDasarSamsat() {
  const store = usePricingStore();
  const { canManageModule } = usePermissionStore();
  const { setNavigationGuard } = useNavigationGuard();

  const sessionRole = permissionStore.getSessionRole();
  const canManage = canManageModule(sessionRole, "master-harga-dasar-samsat");

  // Store state subscriptions
  const storeVersion = store.getVersion();
  const isLoading = store.isLoading();
  const storeError = store.getError();
  const wilayahError = store.getWilayahError();
  const isStale = store.isStale();

  // Master-Detail vs Grouped Matrix view switcher & navigation filters (R4 and R2 render simultaneously; no vehicle toggle)
  const [viewMode, setViewMode] = useState<HargaDasarViewMode>("master-detail");
  const [selectedTargetId, setSelectedTargetId] = useState<string>(NATIONAL_TARGET_ID);
  const [categoryFilter, setCategoryFilter] = useState<ComponentCategoryFilter>("ALL");
  const [mobilePane, setMobilePane] = useState<"list" | "detail">("list");

  // Left-panel filters (positioned directly below Samsat list)
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedProvince, setSelectedProvince] = useState("all");
  const [specialOnly, setSpecialOnly] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

  // Inline Edit Mode state (strictly read-only by default; edits R4 & R2 simultaneously)
  const [isEditMode, setIsEditMode] = useState(false);
  const [draftValues, setDraftValues] = useState<DualDraftMap>({});
  const [initialDraftValues, setInitialDraftValues] = useState<DualDraftMap>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [saveErrorBanner, setSaveErrorBanner] = useState<string | null>(null);

  // Dirty-state transition dialog & Reset dialog & Component Config dialog
  const [pendingTransition, setPendingTransition] = useState<PendingTransition | null>(null);
  const [isDirtyDialogOpen, setIsDirtyDialogOpen] = useState(false);
  const [isResetDialogOpen, setIsResetDialogOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isComponentConfigOpen, setIsComponentConfigOpen] = useState(false);

  // Add Component modal state (strictly 4 required fields: Name, Category, R4, R2)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isAddingComponent, setIsAddingComponent] = useState(false);
  const [newCompName, setNewCompName] = useState("");
  const [newCompCategory, setNewCompCategory] = useState<"Mutasi Keluar" | "Mutasi Masuk">("Mutasi Keluar");
  const [newCompPriceR4, setNewCompPriceR4] = useState("");
  const [newCompPriceR2, setNewCompPriceR2] = useState("");
  const [newCompError, setNewCompError] = useState<string | null>(null);
  const [newlyCreatedCompId, setNewlyCreatedCompId] = useState<string | null>(null);

  // Post-create Apply-to-All Samsat confirmation state
  const [pendingApplyComp, setPendingApplyComp] = useState<{
    id: string;
    name: string;
    r4Price: number;
    r2Price: number;
  } | null>(null);
  const [isApplyingAll, setIsApplyingAll] = useState(false);
  const [applyAllError, setApplyAllError] = useState<string | null>(null);

  const detailScrollRef = useRef<HTMLDivElement | null>(null);
  const activeSaveSeqRef = useRef(0);
  const activeContextKeyRef = useRef(NATIONAL_TARGET_ID);

  // Derived canonical collections (Samsat list remains independent of component activation)
  const allNationalItems = useMemo(
    () => store.getNationalPricingItems(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storeVersion]
  );

  const activeComponents = useMemo(
    () => allNationalItems.filter(isMasterComponentActive),
    [allNationalItems]
  );

  const samsats = useMemo(
    () => store.getSamsats(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storeVersion]
  );

  const customOfficeIds = useMemo(() => {
    const r4Custom = store.getOfficesWithCustomPricing("Mobil");
    const r2Custom = store.getOfficesWithCustomPricing("Motor");
    const combined = new Set<string>();
    r4Custom.forEach((id) => combined.add(id));
    r2Custom.forEach((id) => combined.add(id));
    return combined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeVersion]);

  const isNationalSelected = selectedTargetId === NATIONAL_TARGET_ID;

  const selectedSamsat: SamsatMasterItem | null = useMemo(() => {
    if (isNationalSelected) return null;
    return samsats.find((s) => s.id === selectedTargetId) || null;
  }, [isNationalSelected, samsats, selectedTargetId]);

  const selectedSamsatRegionText = useMemo(() => {
    if (!selectedSamsat) return "";
    return formatSamsatRegionParts(selectedSamsat, (k) =>
      store.getWilayahByKode(k)
    ).fullLabel;
  }, [selectedSamsat, store]);

  // Recover cleanly if selected Samsat is absent after refresh
  useEffect(() => {
    if (!isNationalSelected && samsats.length > 0 && !selectedSamsat) {
      setSelectedTargetId(NATIONAL_TARGET_ID);
      setIsEditMode(false);
    }
  }, [isNationalSelected, samsats.length, selectedSamsat]);

  // Keep context key synchronized for async save race-condition guards
  useEffect(() => {
    activeContextKeyRef.current = selectedTargetId;
  }, [selectedTargetId]);

  useEffect(() => {
    if (!newlyCreatedCompId) return;
    const timer = window.setTimeout(() => {
      const targetRow = document.querySelector(
        `[data-component-col-id="${CSS.escape ? CSS.escape(newlyCreatedCompId) : newlyCreatedCompId}"]`
      );
      if (targetRow && typeof (targetRow as HTMLElement).scrollIntoView === "function") {
        (targetRow as HTMLElement).scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [newlyCreatedCompId]);

  // Filter & paginate Samsat list (with authoritative region name/type + province)
  const filteredSamsats = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const isProvinceFiltered = selectedProvince !== "all" && selectedProvince !== "ALL";
    return samsats.filter((s) => {
      if (isProvinceFiltered) {
        if (selectedProvince === "unmapped") {
          if (s.nama_provinsi) return false;
        } else if ((s.nama_provinsi || "") !== selectedProvince) {
          return false;
        }
      }
      if (specialOnly && !customOfficeIds.has(s.id)) {
        return false;
      }
      if (q) {
        const hay = getSamsatSearchableText(s, (k) =>
          store.getWilayahByKode(k)
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [samsats, selectedProvince, specialOnly, customOfficeIds, searchQuery, store]);

  const totalPages = Math.max(1, Math.ceil(filteredSamsats.length / SAMSAT_PAGE_SIZE));

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const paginatedSamsats = useMemo(() => {
    const start = (currentPage - 1) * SAMSAT_PAGE_SIZE;
    return filteredSamsats.slice(start, start + SAMSAT_PAGE_SIZE);
  }, [filteredSamsats, currentPage]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    (selectedProvince !== "all" && selectedProvince !== "ALL") ||
    specialOnly;

  const handleResetFilters = useCallback(() => {
    setSearchQuery("");
    setSelectedProvince("all");
    setSpecialOnly(false);
    setCurrentPage(1);
  }, []);

  // Build authoritative dual R4+R2 draft snapshot for current target
  const buildDraftSnapshot = useCallback(
    (targetId: string): DualDraftMap =>
      buildDualDraftMapForTarget(
        targetId,
        activeComponents,
        (sid, pid, jur, vt) => store.resolveEffectiveTariff(sid, pid, jur, vt)
      ),
    [activeComponents, store]
  );

  const isDirty = useMemo(() => {
    if (!isEditMode) return false;
    return !areDualDraftMapsEqual(initialDraftValues, draftValues);
  }, [isEditMode, initialDraftValues, draftValues]);

  // Enter edit mode for BOTH R4 and R2 simultaneously on selected target
  const handleEnterEditMode = useCallback(() => {
    if (!canManage) {
      toast.error("Anda tidak memiliki hak akses untuk mengubah Harga Dasar Samsat.");
      return;
    }
    const snapshot = buildDraftSnapshot(selectedTargetId);
    setDraftValues(snapshot);
    setInitialDraftValues(snapshot);
    setFieldErrors({});
    setSaveErrorBanner(null);
    setIsEditMode(true);
  }, [canManage, buildDraftSnapshot, selectedTargetId]);

  const handleCancelEdit = useCallback(() => {
    setIsEditMode(false);
    setDraftValues({});
    setInitialDraftValues({});
    setFieldErrors({});
    setSaveErrorBanner(null);
  }, []);

  // Validate & persist current R4 + R2 draft for selected target
  const handleSaveCurrentEdits = useCallback(async (): Promise<boolean> => {
    if (!canManage) {
      toast.error("Anda tidak memiliki hak akses untuk menyimpan perubahan.");
      return false;
    }
    const expectedContextKey = selectedTargetId;
    const saveSeq = ++activeSaveSeqRef.current;

    const errors: Record<string, string> = {};
    if (isNationalSelected) {
      const updatesQueue: Array<{ id: string; payload: Partial<SamsatCostItem> }> = [];
      for (const item of activeComponents) {
        const draft = draftValues[item.id];
        if (!draft) continue;

        const initial = initialDraftValues[item.id];
        const r4Changed = (initial?.r4Text.trim() ?? "") !== draft.r4Text.trim();
        const r2Changed = (initial?.r2Text.trim() ?? "") !== draft.r2Text.trim();
        if (!r4Changed && !r2Changed) continue;

        let parsedR4Value: number | null | undefined = undefined;
        let parsedR2Value: number | null | undefined = undefined;
        const requiresBothIfUnconfigured = item.isConfigured === false;

        if (r4Changed || requiresBothIfUnconfigured) {
          const parsedR4 = parseIntegerTariffInput(draft.r4Text, false);
          if (!parsedR4.valid) {
            errors[`${item.id}::Mobil`] = parsedR4.error || "Nominal wajib diisi.";
          } else if (r4Changed) {
            parsedR4Value = parsedR4.value;
          }
        }

        if (r2Changed || requiresBothIfUnconfigured) {
          const parsedR2 = parseIntegerTariffInput(draft.r2Text, false);
          if (!parsedR2.valid) {
            errors[`${item.id}::Motor`] = parsedR2.error || "Nominal wajib diisi.";
          } else if (r2Changed) {
            parsedR2Value = parsedR2.value;
          }
        }

        if (!errors[`${item.id}::Mobil`] && !errors[`${item.id}::Motor`]) {
          const payload: Partial<SamsatCostItem> = { isConfigured: true };
          if (parsedR4Value !== undefined && parsedR4Value !== null) {
            payload.basePrice = parsedR4Value;
            payload.biayaDasar = parsedR4Value;
          } else if (requiresBothIfUnconfigured && draft.r4Text.trim() !== "") {
            const p4 = parseIntegerTariffInput(draft.r4Text, false);
            if (p4.valid && p4.value !== null) {
              payload.basePrice = p4.value;
              payload.biayaDasar = p4.value;
            }
          }
          if (parsedR2Value !== undefined && parsedR2Value !== null) {
            payload.basePriceR2 = parsedR2Value;
            payload.biayaDasarR2 = parsedR2Value;
          } else if (requiresBothIfUnconfigured && draft.r2Text.trim() !== "") {
            const p2 = parseIntegerTariffInput(draft.r2Text, false);
            if (p2.valid && p2.value !== null) {
              payload.basePriceR2 = p2.value;
              payload.biayaDasarR2 = p2.value;
            }
          }
          updatesQueue.push({ id: item.id, payload });
        }
      }

      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        setSaveErrorBanner("Periksa kembali nominal yang ditandai sebelum menyimpan.");
        return false;
      }

      if (updatesQueue.length === 0) {
        handleCancelEdit();
        toast.info("Tidak ada perubahan tarif untuk disimpan.");
        return true;
      }

      setIsSaving(true);
      setFieldErrors({});
      setSaveErrorBanner(null);
      try {
        for (const entry of updatesQueue) {
          await store.updateNationalDefault(entry.id, entry.payload);
        }
        if (
          activeSaveSeqRef.current !== saveSeq ||
          activeContextKeyRef.current !== expectedContextKey
        ) {
          return true;
        }
        handleCancelEdit();
        toast.success("Standar Nasional Mobil (R4) & Motor (R2) berhasil disimpan.");
        return true;
      } catch (err: any) {
        const msg = err?.message || "Gagal menyimpan Standar Nasional ke server.";
        setSaveErrorBanner(msg);
        toast.error(msg);
        return false;
      } finally {
        setIsSaving(false);
      }
    } else {
      const r4Payload: Record<string, number | null> = {};
      const r2Payload: Record<string, number | null> = {};

      for (const item of activeComponents) {
        const draft = draftValues[item.id];
        if (!draft) continue;
        const initial = initialDraftValues[item.id];

        if ((initial?.r4Text.trim() ?? "") !== draft.r4Text.trim()) {
          const parsedR4 = parseIntegerTariffInput(draft.r4Text, true);
          if (!parsedR4.valid) {
            errors[`${item.id}::Mobil`] = parsedR4.error || "Nominal tidak valid.";
          } else {
            r4Payload[item.id] = parsedR4.value;
          }
        }

        if ((initial?.r2Text.trim() ?? "") !== draft.r2Text.trim()) {
          const parsedR2 = parseIntegerTariffInput(draft.r2Text, true);
          if (!parsedR2.valid) {
            errors[`${item.id}::Motor`] = parsedR2.error || "Nominal tidak valid.";
          } else {
            r2Payload[item.id] = parsedR2.value;
          }
        }
      }

      if (Object.keys(errors).length > 0) {
        setFieldErrors(errors);
        setSaveErrorBanner("Periksa kembali nominal yang ditandai sebelum menyimpan.");
        return false;
      }

      const hasR4Changes = Object.keys(r4Payload).length > 0;
      const hasR2Changes = Object.keys(r2Payload).length > 0;
      if (!hasR4Changes && !hasR2Changes) {
        handleCancelEdit();
        toast.info("Tidak ada perubahan tarif untuk disimpan.");
        return true;
      }

      setIsSaving(true);
      setFieldErrors({});
      setSaveErrorBanner(null);
      try {
        await store.saveSamsatDualRowOverrides(selectedTargetId, r4Payload, r2Payload);
        if (
          activeSaveSeqRef.current !== saveSeq ||
          activeContextKeyRef.current !== expectedContextKey
        ) {
          return true;
        }
        handleCancelEdit();
        toast.success(`Tarif ${selectedSamsat?.name || "Samsat"} berhasil disimpan.`);
        return true;
      } catch (err: any) {
        const msg = err?.message || "Gagal menyimpan tarif Samsat ke server.";
        setSaveErrorBanner(msg);
        toast.error(msg);
        return false;
      } finally {
        setIsSaving(false);
      }
    }
  }, [
    canManage,
    selectedTargetId,
    isNationalSelected,
    activeComponents,
    draftValues,
    initialDraftValues,
    store,
    selectedSamsat,
    handleCancelEdit,
  ]);

  // Apply transition after dirty check
  const applyTransition = useCallback(
    (transition: PendingTransition) => {
      handleCancelEdit();
      if (transition.type === "target") {
        setSelectedTargetId(transition.targetId);
        if (transition.fromMobileList) {
          setMobilePane("detail");
        }
      } else if (transition.type === "category") {
        setCategoryFilter(transition.category);
      } else if (transition.type === "mobileBack") {
        setMobilePane("list");
      } else if (transition.type === "openConfig") {
        setIsComponentConfigOpen(true);
      } else if (transition.type === "viewMode") {
        setViewMode(transition.mode);
      }
    },
    [handleCancelEdit]
  );

  const requestTransition = useCallback(
    (transition: PendingTransition) => {
      if (transition.type === "viewMode" && transition.mode === viewMode) {
        return;
      }
      if (transition.type === "target" && transition.targetId === selectedTargetId) {
        if (transition.fromMobileList) {
          setMobilePane("detail");
        }
        return;
      }
      if (transition.type === "category" && transition.category === categoryFilter) {
        return;
      }
      if (isDirty) {
        setPendingTransition(transition);
        setIsDirtyDialogOpen(true);
        return;
      }
      applyTransition(transition);
    },
    [viewMode, selectedTargetId, categoryFilter, isDirty, applyTransition]
  );

  const handleMatrixSelectAndEdit = useCallback(
    (targetId: string, enterEdit: boolean) => {
      setSelectedTargetId(targetId);
      setMobilePane("detail");
      setViewMode("master-detail");
      if (enterEdit && canManage) {
        const snapshot = buildDraftSnapshot(targetId);
        setDraftValues(snapshot);
        setInitialDraftValues(snapshot);
        setFieldErrors({});
        setSaveErrorBanner(null);
        setIsEditMode(true);
      } else {
        handleCancelEdit();
      }
    },
    [canManage, buildDraftSnapshot, handleCancelEdit]
  );

  // Navigation Guard & browser beforeunload integration
  useEffect(() => {
    if (!isDirty) {
      setNavigationGuard(null);
      return;
    }

    setNavigationGuard({
      isDirty: true,
      title: "Perubahan Tarif Belum Disimpan",
      description:
        "Anda sedang mengedit tarif Harga Dasar Samsat dan memiliki perubahan yang belum disimpan. Simpan atau buang perubahan sebelum berpindah halaman.",
      onDiscard: () => {
        handleCancelEdit();
      },
      onSave: async () => {
        return await handleSaveCurrentEdits();
      },
    });

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      setNavigationGuard(null);
    };
  }, [isDirty, setNavigationGuard, handleCancelEdit, handleSaveCurrentEdits]);

  // Auto-scroll smoothly when a new component is added
  useEffect(() => {
    if (!newlyCreatedCompId) return;
    const timer = window.setTimeout(() => {
      const container = detailScrollRef.current;
      if (!container) return;
      const targetEl = container.querySelector<HTMLElement>(
        `[data-component-col-id="${newlyCreatedCompId}"]`
      );
      if (targetEl) {
        const offsetTop = Math.max(0, targetEl.offsetTop - 24);
        container.scrollTo({ top: offsetTop, behavior: "smooth" });
      }
      setNewlyCreatedCompId(null);
    }, 120);
    return () => window.clearTimeout(timer);
  }, [newlyCreatedCompId]);

  // Reset all overrides (both Mobil & Motor) for selected Samsat
  const handleConfirmResetOverrides = async () => {
    if (!canManage || isNationalSelected || !selectedSamsat) return;
    setIsResetting(true);
    try {
      await store.resetAllSamsatOverrides(selectedSamsat.id);
      handleCancelEdit();
      setIsResetDialogOpen(false);
      toast.success(
        `Seluruh tarif khusus ${selectedSamsat.name} dikembalikan ke Standar Nasional.`
      );
    } catch (err: any) {
      toast.error(err?.message || "Gagal mereset tarif khusus Samsat.");
    } finally {
      setIsResetting(false);
    }
  };

  // Simplified 4-field add component modal handler
  const handleOpenAddModal = () => {
    if (!canManage) return;
    setNewCompName("");
    setNewCompCategory("Mutasi Keluar");
    setNewCompPriceR4("");
    setNewCompPriceR2("");
    setNewCompError(null);
    setIsAddModalOpen(true);
  };

  const handleSubmitAddComponent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || isAddingComponent) return;
    const trimmedName = newCompName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setNewCompError("Nama komponen wajib diisi (2–80 karakter).");
      return;
    }

    const parsedR4 = parseIntegerTariffInput(newCompPriceR4, false);
    if (!parsedR4.valid || parsedR4.value === null) {
      setNewCompError(`Tarif Standar Mobil (R4): ${parsedR4.error || "Wajib diisi."}`);
      return;
    }

    const parsedR2 = parseIntegerTariffInput(newCompPriceR2, false);
    if (!parsedR2.valid || parsedR2.value === null) {
      setNewCompError(`Tarif Standar Motor (R2): ${parsedR2.error || "Wajib diisi."}`);
      return;
    }

    setIsAddingComponent(true);
    setNewCompError(null);
    try {
      const created = await store.addMasterSamsatComponent({
        name: trimmedName,
        category: newCompCategory,
        vehicleScope: "ALL",
        basePrice: parsedR4.value,
        basePriceR2: parsedR2.value,
        active: true,
        activeR2: true,
      });
      setIsAddModalOpen(false);
      setCategoryFilter("ALL");
      setNewlyCreatedCompId(created.id);
      setApplyAllError(null);
      setPendingApplyComp({
        id: created.id,
        name: created.name || trimmedName,
        r4Price: parsedR4.value,
        r2Price: parsedR2.value,
      });
    } catch (err: any) {
      setNewCompError(err?.message || "Gagal menambahkan komponen baru.");
    } finally {
      setIsAddingComponent(false);
    }
  };

  const handleApplyToAllConfirm = async () => {
    if (!pendingApplyComp || isApplyingAll || store.isApplyingComponentToAll(pendingApplyComp.id)) {
      return;
    }
    setIsApplyingAll(true);
    setApplyAllError(null);
    try {
      const res = await store.applyMasterComponentToAllSamsats(pendingApplyComp.id, {
        basePriceR4: pendingApplyComp.r4Price,
        basePriceR2: pendingApplyComp.r2Price,
      });
      const failedCount = Number(res.failedCount || 0);
      const compName = pendingApplyComp.name;
      const compId = pendingApplyComp.id;
      if (failedCount > 0 && res.appliedCount === 0) {
        const msg = `Gagal menerapkan "${compName}" (${failedCount} kantor gagal diproses).`;
        setApplyAllError(msg);
        toast.error(msg);
        return;
      }
      setPendingApplyComp(null);
      setNewlyCreatedCompId(compId);
      if (failedCount > 0) {
        toast.warning(
          `Komponen "${compName}" diterapkan ke ${res.appliedCount} Samsat (${failedCount} gagal).`
        );
      } else {
        toast.success(
          `Komponen "${compName}" berhasil diterapkan ke ${res.appliedCount} Samsat untuk Tarif Mobil (R4) & Motor (R2).`
        );
      }
    } catch (err: any) {
      const msg = err?.message || "Gagal menerapkan komponen ke seluruh Samsat.";
      setApplyAllError(msg);
      toast.error(msg);
    } finally {
      setIsApplyingAll(false);
    }
  };

  // Grouping active components (Mutasi Keluar & Mutasi Masuk)
  const keluarComponents = useMemo(
    () => activeComponents.filter((item) => item.category === "Mutasi Keluar"),
    [activeComponents]
  );

  const masukComponents = useMemo(
    () => activeComponents.filter((item) => item.category === "Mutasi Masuk"),
    [activeComponents]
  );

  const filteredCategoryComponents = useMemo(() => {
    if (categoryFilter === "Mutasi Keluar") return keluarComponents;
    if (categoryFilter === "Mutasi Masuk") return masukComponents;
    return activeComponents;
  }, [categoryFilter, activeComponents, keluarComponents, masukComponents]);

  // Count overrides differing from National Default across BOTH Mobil & Motor for selected Samsat
  const selectedSamsatOverrideCount = useMemo(() => {
    if (isNationalSelected || !selectedSamsat) return 0;
    let count = 0;
    for (const item of activeComponents) {
      const r4 = store.resolveEffectiveTariff(selectedSamsat.id, item.id, "STANDARD", "Mobil");
      const r2 = store.resolveEffectiveTariff(selectedSamsat.id, item.id, "STANDARD", "Motor");
      if (r4.source === "OVERRIDE" && r4.overridePrice !== null) count += 1;
      if (r2.source === "OVERRIDE" && r2.overridePrice !== null) count += 1;
    }
    return count;
  }, [isNationalSelected, selectedSamsat, activeComponents, store]);

  const handleRetryLoad = useCallback(() => {
    void store.initFromApi();
  }, [store]);

  // One unified 6-column pricing table renderer (shows R4 & R2 simultaneously per component row)
  const renderUnifiedPricingTable = (items: SamsatCostItem[]) => {
    if (items.length === 0) {
      return (
        <div className="rounded-lg border border-border overflow-x-auto bg-card">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-muted/40 border-b border-border text-[11px] font-semibold text-muted-foreground">
                <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Nama Komponen</th>
                <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">Standar Nasional R4</th>
                <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">Tarif Berlaku R4</th>
                <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">Standar Nasional R2</th>
                <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">Tarif Berlaku R2</th>
                <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">Sumber</th>
              </tr>
            </thead>
            <tbody>
              <DataTableEmptyRow
                colSpan={6}
                title={`Tidak ada komponen aktif pada ${categoryFilter === "ALL" ? "katalog" : categoryFilter}`}
                description="Tambahkan komponen baru atau aktifkan melalui Konfigurasi Komponen."
              />
            </tbody>
          </table>
        </div>
      );
    }

    return (
      <div className="rounded-lg border border-border overflow-x-auto bg-card">
        <table className="w-full min-w-[680px] text-left border-collapse">
          <thead>
            <tr className="bg-muted/40 border-b border-border text-[11px] font-semibold text-muted-foreground">
              <th className="px-3.5 py-2.5 font-semibold whitespace-nowrap">Nama Komponen</th>
              <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">Standar Nasional R4</th>
              <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">Tarif Berlaku R4</th>
              <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">Standar Nasional R2</th>
              <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">Tarif Berlaku R2</th>
              <th className="px-3.5 py-2.5 font-semibold text-right whitespace-nowrap">Sumber</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {items.map((comp) => {
              const nationalR4 = getNationalPriceForVehicle(comp, "Mobil");
              const nationalR2 = getNationalPriceForVehicle(comp, "Motor");
              const r4Resolved =
                !isNationalSelected && selectedSamsat
                  ? store.resolveEffectiveTariff(
                      selectedSamsat.id,
                      comp.id,
                      "STANDARD",
                      "Mobil"
                    )
                  : null;
              const r2Resolved =
                !isNationalSelected && selectedSamsat
                  ? store.resolveEffectiveTariff(
                      selectedSamsat.id,
                      comp.id,
                      "STANDARD",
                      "Motor"
                    )
                  : null;

              const draft = draftValues[comp.id];
              const r4DraftText = draft ? draft.r4Text : "";
              const r2DraftText = draft ? draft.r2Text : "";
              const r4ErrorKey = `${comp.id}::Mobil`;
              const r2ErrorKey = `${comp.id}::Motor`;
              const r4Error = fieldErrors[r4ErrorKey];
              const r2Error = fieldErrors[r2ErrorKey];

              const hasOverrideR4 = Boolean(
                r4Resolved && r4Resolved.source === "OVERRIDE" && r4Resolved.overridePrice !== null
              );
              const hasOverrideR2 = Boolean(
                r2Resolved && r2Resolved.source === "OVERRIDE" && r2Resolved.overridePrice !== null
              );
              const hasAnyOverride = hasOverrideR4 || hasOverrideR2;
              const sourceMeta = resolveDualSourceDisplay(
                r4Resolved,
                r2Resolved,
                isNationalSelected,
                comp.isConfigured !== false
              );

              return (
                <tr
                  key={comp.id}
                  data-component-col-id={comp.id}
                  className={cn(
                    "transition-colors",
                    hasAnyOverride && !isEditMode && "bg-primary/5",
                    newlyCreatedCompId === comp.id && "bg-emerald-50/70 dark:bg-emerald-950/30",
                    (r4Error || r2Error) && "bg-destructive/5"
                  )}
                >
                  {/* 1. Nama Komponen */}
                  <td className="px-3.5 py-2.5 align-middle min-w-[160px]">
                    <div className="flex flex-col">
                      <span
                        title={comp.name}
                        className="text-[13px] font-medium text-foreground break-words"
                      >
                        {comp.name}
                      </span>
                      {categoryFilter === "ALL" && (
                        <span className="text-[11px] text-muted-foreground">
                          {comp.category}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* 2. Standar Nasional R4 */}
                  <td className="px-3.5 py-2.5 align-middle text-right whitespace-nowrap">
                    {nationalR4 === null ? (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400">
                        Belum dikonfigurasi
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {formatRupiah(nationalR4)}
                      </span>
                    )}
                  </td>

                  {/* 3. Tarif Berlaku R4 */}
                  <td className="px-3.5 py-2.5 align-middle text-right whitespace-nowrap">
                    {isEditMode && draft ? (
                      <div className="inline-flex flex-col items-end">
                        <Input
                          type="text"
                          inputMode="numeric"
                          inputSize="sm"
                          aria-label={`Nominal Mobil (R4) ${comp.name}`}
                          error={Boolean(r4Error)}
                          value={r4DraftText}
                          placeholder={
                            isNationalSelected
                              ? "0"
                              : nationalR4 !== null
                                ? String(nationalR4)
                                : "Belum diatur"
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftValues((prev) => ({
                              ...prev,
                              [comp.id]: {
                                ...(prev[comp.id] || { r4Text: "", r2Text: "" }),
                                r4Text: val,
                              },
                            }));
                            if (fieldErrors[r4ErrorKey]) {
                              setFieldErrors((prev) => {
                                const copy = { ...prev };
                                delete copy[r4ErrorKey];
                                return copy;
                              });
                            }
                          }}
                          className="w-28 text-right tabular-nums text-xs h-8"
                        />
                        {r4Error && (
                          <p className="text-[11px] text-destructive mt-1 text-right">
                            {r4Error}
                          </p>
                        )}
                      </div>
                    ) : isNationalSelected ? (
                      nationalR4 === null ? (
                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          Belum dikonfigurasi
                        </span>
                      ) : (
                        <span className="text-[13px] font-semibold text-foreground tabular-nums">
                          {formatRupiah(nationalR4)}
                        </span>
                      )
                    ) : !r4Resolved ||
                      r4Resolved.status === "NOT_CONFIGURED" ||
                      r4Resolved.effectivePrice === null ? (
                      <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        Belum dikonfigurasi
                      </span>
                    ) : (
                      <span
                        className={cn(
                          "text-[13px] font-semibold tabular-nums",
                          hasOverrideR4 ? "text-primary" : "text-foreground"
                        )}
                      >
                        {formatRupiah(r4Resolved.effectivePrice)}
                      </span>
                    )}
                  </td>

                  {/* 4. Standar Nasional R2 */}
                  <td className="px-3.5 py-2.5 align-middle text-right whitespace-nowrap">
                    {nationalR2 === null ? (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400">
                        Belum dikonfigurasi
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {formatRupiah(nationalR2)}
                      </span>
                    )}
                  </td>

                  {/* 5. Tarif Berlaku R2 */}
                  <td className="px-3.5 py-2.5 align-middle text-right whitespace-nowrap">
                    {isEditMode && draft ? (
                      <div className="inline-flex flex-col items-end">
                        <Input
                          type="text"
                          inputMode="numeric"
                          inputSize="sm"
                          aria-label={`Nominal Motor (R2) ${comp.name}`}
                          error={Boolean(r2Error)}
                          value={r2DraftText}
                          placeholder={
                            isNationalSelected
                              ? "0"
                              : nationalR2 !== null
                                ? String(nationalR2)
                                : "Belum diatur"
                          }
                          onChange={(e) => {
                            const val = e.target.value;
                            setDraftValues((prev) => ({
                              ...prev,
                              [comp.id]: {
                                ...(prev[comp.id] || { r4Text: "", r2Text: "" }),
                                r2Text: val,
                              },
                            }));
                            if (fieldErrors[r2ErrorKey]) {
                              setFieldErrors((prev) => {
                                const copy = { ...prev };
                                delete copy[r2ErrorKey];
                                return copy;
                              });
                            }
                          }}
                          className="w-28 text-right tabular-nums text-xs h-8"
                        />
                        {r2Error && (
                          <p className="text-[11px] text-destructive mt-1 text-right">
                            {r2Error}
                          </p>
                        )}
                      </div>
                    ) : isNationalSelected ? (
                      nationalR2 === null ? (
                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          Belum dikonfigurasi
                        </span>
                      ) : (
                        <span className="text-[13px] font-semibold text-foreground tabular-nums">
                          {formatRupiah(nationalR2)}
                        </span>
                      )
                    ) : !r2Resolved ||
                      r2Resolved.status === "NOT_CONFIGURED" ||
                      r2Resolved.effectivePrice === null ? (
                      <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                        Belum dikonfigurasi
                      </span>
                    ) : (
                      <span
                        className={cn(
                          "text-[13px] font-semibold tabular-nums",
                          hasOverrideR2 ? "text-primary" : "text-foreground"
                        )}
                      >
                        {formatRupiah(r2Resolved.effectivePrice)}
                      </span>
                    )}
                  </td>

                  {/* 6. Sumber (Resolves R4 & R2 independently) */}
                  <td className="px-3.5 py-2.5 align-middle text-right whitespace-nowrap">
                    {!isNationalSelected &&
                    isEditMode &&
                    draft &&
                    (r4DraftText.trim() !== "" || r2DraftText.trim() !== "") ? (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftValues((prev) => ({
                            ...prev,
                            [comp.id]: { r4Text: "", r2Text: "" },
                          }));
                        }}
                        className="text-[11px] font-medium text-muted-foreground hover:text-primary cursor-pointer"
                      >
                        Ikut Standar
                      </button>
                    ) : sourceMeta.variant === "override" || sourceMeta.variant === "mixed" ? (
                      <Badge
                        variant="secondary"
                        className={cn(
                          "text-[11px] font-medium px-2 py-0",
                          sourceMeta.variant === "override"
                            ? "bg-primary/10 text-primary border border-primary/25"
                            : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30"
                        )}
                      >
                        {sourceMeta.label}
                      </Badge>
                    ) : sourceMeta.variant === "standard" ? (
                      <span className="text-[11px] text-muted-foreground">
                        {sourceMeta.label}
                      </span>
                    ) : (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400">
                        {sourceMeta.label}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 w-full min-w-0 max-w-full overflow-x-hidden gap-2.5">
      {/* Compact Hybrid View Mode Switcher Bar (Master-Detail + Grouped Matrix) */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-card border border-border rounded-xl shadow-2xs shrink-0">
        <div
          role="tablist"
          aria-label="Pilih mode tampilan Harga Dasar Samsat"
          className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-muted/60 border border-border/60"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "master-detail"}
            onClick={() => requestTransition({ type: "viewMode", mode: "master-detail" })}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer",
              viewMode === "master-detail"
                ? "bg-card text-primary shadow-2xs border border-border/70 font-semibold"
                : "text-muted-foreground hover:text-foreground border border-transparent"
            )}
          >
            <LayoutList className="w-3.5 h-3.5" />
            <span>Master-Detail (Per Samsat)</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "grouped-matrix"}
            onClick={() => requestTransition({ type: "viewMode", mode: "grouped-matrix" })}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer",
              viewMode === "grouped-matrix"
                ? "bg-card text-primary shadow-2xs border border-border/70 font-semibold"
                : "text-muted-foreground hover:text-foreground border border-transparent"
            )}
          >
            <Table2 className="w-3.5 h-3.5" />
            <span>Grouped Matrix (Lintas Wilayah)</span>
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-muted-foreground tabular-nums">
          <span>
            <strong className="text-foreground">{samsats.length}</strong> Samsat
          </span>
          <span>•</span>
          <span>
            <strong className="text-foreground">{activeComponents.length}</strong> Komponen Aktif
          </span>
          <span>•</span>
          <span>
            <strong className="text-primary">{customOfficeIds.size}</strong> Tarif Khusus
          </span>
        </div>
      </div>

      {viewMode === "master-detail" ? (
        /* Main Master-Detail Split Card (Zero redundant page intro block; theme-aware surfaces) */
        <div className="flex flex-col md:flex-row flex-1 md:h-[calc(100dvh-11.25rem)] md:max-h-[calc(100dvh-11.25rem)] min-h-0 bg-card text-card-foreground border border-border rounded-xl shadow-xs overflow-hidden">
        {/* LEFT PANEL: SAMSAT LIST + BOTTOM FILTERS */}
        <aside
          aria-label="Daftar Samsat dan Standar Nasional"
          className={cn(
            "flex flex-col border-b md:border-b-0 md:border-r border-border bg-card w-full md:w-[272px] lg:w-[316px] xl:w-[340px] shrink-0 min-h-0 overflow-hidden",
            mobilePane === "detail" ? "hidden md:flex" : "flex flex-1 md:flex-initial"
          )}
        >
          {/* Left Panel Header */}
          <div className="px-3.5 py-3 border-b border-border/80 flex items-center justify-between gap-2 shrink-0">
            <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Daftar Samsat
            </h2>
            <Badge
              variant="secondary"
              className="text-[11px] font-medium px-2 py-0.5 tabular-nums shrink-0"
            >
              {hasActiveFilters
                ? `${filteredSamsats.length} / ${samsats.length}`
                : `${samsats.length} Samsat`}
            </Badge>
          </div>

          {/* Pinned STANDAR NASIONAL Item */}
          <div className="p-2 border-b border-border/80 bg-muted/30 shrink-0">
            <button
              type="button"
              onClick={() =>
                requestTransition({
                  type: "target",
                  targetId: NATIONAL_TARGET_ID,
                  fromMobileList: true,
                })
              }
              className={cn(
                "w-full text-left rounded-lg px-3 py-2.5 transition-colors cursor-pointer border flex items-start justify-between gap-2",
                isNationalSelected
                  ? "bg-primary/10 border-primary/30 text-foreground shadow-2xs"
                  : "bg-card border-border hover:border-primary/30 hover:bg-muted/50 text-foreground"
              )}
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck
                    className={cn(
                      "w-3.5 h-3.5 shrink-0",
                      isNationalSelected ? "text-primary" : "text-muted-foreground"
                    )}
                  />
                  <span
                    className={cn(
                      "text-xs font-bold tracking-wide truncate",
                      isNationalSelected ? "text-primary" : "text-foreground"
                    )}
                  >
                    STANDAR NASIONAL
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                  Tarif acuan seluruh Indonesia
                </p>
              </div>
              {isNationalSelected && (
                <span className="inline-block w-2 h-2 rounded-full bg-primary mt-1.5 shrink-0" />
              )}
            </button>
          </div>

          {/* Samsat Scrollable List */}
          <div className="flex-1 min-h-[200px] md:min-h-0 overflow-y-auto divide-y divide-border/50">
            {isLoading && samsats.length === 0 ? (
              <div className="p-3 space-y-2.5" aria-label="Memuat daftar Samsat">
                {Array.from({ length: 7 }).map((_, i) => (
                  <div key={i} className="space-y-1.5 py-1 animate-pulse">
                    <div className="h-3.5 w-3/4 rounded bg-muted" />
                    <div className="h-3 w-1/2 rounded bg-muted/70" />
                  </div>
                ))}
              </div>
            ) : (storeError || wilayahError) && samsats.length === 0 ? (
              <div className="p-4 flex flex-col items-center justify-center text-center gap-2.5 min-h-[220px]">
                <AlertCircle className="w-6 h-6 text-destructive shrink-0" />
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-foreground">
                    Gagal memuat data Samsat
                  </p>
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {storeError || wilayahError}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleRetryLoad}
                  className="text-xs mt-1"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Coba Lagi</span>
                </Button>
              </div>
            ) : paginatedSamsats.length === 0 ? (
              <table className="w-full">
                <tbody>
                  <DataTableEmptyRow
                    colSpan={1}
                    title={
                      hasActiveFilters
                        ? "Samsat tidak ditemukan"
                        : "Belum ada data Samsat"
                    }
                    description={
                      hasActiveFilters
                        ? "Ubah kata kunci pencarian, provinsi, atau filter tarif khusus."
                        : "Data kantor Samsat dari backend masih kosong."
                    }
                    action={
                      hasActiveFilters ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={handleResetFilters}
                        >
                          Reset Filter
                        </Button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={handleRetryLoad}
                        >
                          Muat Ulang
                        </Button>
                      )
                    }
                  />
                </tbody>
              </table>
            ) : (
              paginatedSamsats.map((samsat) => {
                const isSelected = selectedTargetId === samsat.id;
                const hasCustom = customOfficeIds.has(samsat.id);
                const { fullLabel } = formatSamsatRegionParts(samsat, (k) =>
                  store.getWilayahByKode(k)
                );
                return (
                  <button
                    key={samsat.id}
                    type="button"
                    onClick={() =>
                      requestTransition({
                        type: "target",
                        targetId: samsat.id,
                        fromMobileList: true,
                      })
                    }
                    className={cn(
                      "w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer flex items-start justify-between gap-2 border-l-2",
                      isSelected
                        ? "bg-primary/10 border-l-primary"
                        : "bg-transparent border-l-transparent hover:bg-muted/50"
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        className={cn(
                          "text-[13px] leading-snug break-words",
                          isSelected
                            ? "font-semibold text-primary"
                            : "font-medium text-foreground"
                        )}
                      >
                        {samsat.name}
                      </p>
                      <p className="text-[11px] text-muted-foreground break-words leading-snug mt-0.5">
                        {fullLabel}
                      </p>
                    </div>
                    {hasCustom && (
                      <Badge
                        variant="secondary"
                        className="text-[10px] font-medium px-1.5 py-0 h-5 shrink-0 mt-0.5 bg-primary/10 text-primary border border-primary/25"
                      >
                        Khusus
                      </Badge>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {/* Compact Pagination directly below list */}
          {filteredSamsats.length > SAMSAT_PAGE_SIZE && (
            <div className="px-3 py-2 border-t border-border/60 bg-card flex items-center justify-between gap-2 text-[11px] text-muted-foreground shrink-0">
              <span className="tabular-nums">
                {(currentPage - 1) * SAMSAT_PAGE_SIZE + 1}–
                {Math.min(currentPage * SAMSAT_PAGE_SIZE, filteredSamsats.length)} dari{" "}
                {filteredSamsats.length}
              </span>
              <div className="flex items-center gap-1">
                <Button
                  type="button"
                  size="icon-sm"
                  variant="outline"
                  aria-label="Halaman sebelumnya"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="h-7 w-7"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </Button>
                <span className="px-1.5 font-medium tabular-nums text-foreground">
                  {currentPage}/{totalPages}
                </span>
                <Button
                  type="button"
                  size="icon-sm"
                  variant="outline"
                  aria-label="Halaman berikutnya"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="h-7 w-7"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* FILTERS POSITIONED DIRECTLY BELOW THE SAMSAT LIST */}
          <div className="border-t border-border bg-muted/30 px-3 py-3 space-y-2.5 shrink-0 min-w-0">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-muted-foreground flex items-center gap-1.5">
                <SlidersHorizontal className="w-3 h-3" />
                <span>Filter Samsat</span>
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="text-[11px] font-medium text-primary hover:underline cursor-pointer"
                >
                  Reset Filter
                </button>
              )}
            </div>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                type="text"
                inputSize="sm"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Cari Samsat, wilayah, provinsi..."
                aria-label="Cari Samsat, wilayah, atau provinsi"
                className="pl-8 pr-7 text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label="Hapus pencarian"
                  onClick={() => {
                    setSearchQuery("");
                    setCurrentPage(1);
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Province Selector */}
            <ProvinsiFilterSelect
              value={selectedProvince}
              onValueChange={(val) => {
                const normalized = !val || val === "Semua Provinsi" ? "all" : val;
                setSelectedProvince(normalized);
                setCurrentPage(1);
              }}
              className="w-full min-w-0"
              triggerClassName="flex-1 min-w-0 h-8 text-xs"
              triggerSize="sm"
            />

            {/* Special Tariff Only Checkbox */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label
                htmlFor="hds-special-tariff-only"
                className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none"
              >
                <Checkbox
                  id="hds-special-tariff-only"
                  checked={specialOnly}
                  onCheckedChange={(checked) => {
                    setSpecialOnly(Boolean(checked));
                    setCurrentPage(1);
                  }}
                />
                <span>Hanya Tarif Khusus</span>
              </label>
              <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                {customOfficeIds.size} kantor
              </span>
            </div>
          </div>
        </aside>

        {/* RIGHT PANEL: SIMULTANEOUS R4 + R2 PRICING DETAIL WORKSPACE */}
        <section
          aria-label="Detail Harga Dasar Samsat"
          className={cn(
            "flex-1 flex flex-col min-w-0 min-h-0 bg-card",
            mobilePane === "list" ? "hidden md:flex" : "flex"
          )}
        >
          {/* Mobile Back Bar */}
          <div className="md:hidden px-3 py-2 border-b border-border bg-muted/30 flex items-center justify-between gap-2 shrink-0">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => requestTransition({ type: "mobileBack" })}
              className="px-2 text-foreground"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Daftar Samsat</span>
            </Button>
            <span className="text-[11px] font-medium text-muted-foreground truncate max-w-[180px]">
              {isNationalSelected ? "Standar Nasional" : selectedSamsat?.name || ""}
            </span>
          </div>

          {/* Detail Panel Header (Strictly NO R4/R2 selector!) */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shrink-0 min-w-0">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-foreground tracking-tight truncate">
                  {isNationalSelected
                    ? "Standar Nasional"
                    : selectedSamsat?.name || "Pilih Samsat"}
                </h2>
                {isNationalSelected ? (
                  <Badge
                    variant="secondary"
                    className="text-[11px] font-medium bg-primary/10 text-primary border border-primary/25"
                  >
                    Acuan Nasional
                  </Badge>
                ) : selectedSamsat ? (
                  selectedSamsatOverrideCount > 0 ? (
                    <Badge
                      variant="secondary"
                      className="text-[11px] font-medium bg-primary/10 text-primary border border-primary/25 tabular-nums"
                    >
                      Tarif Khusus ({selectedSamsatOverrideCount} tarif)
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="text-[11px] font-medium text-muted-foreground"
                    >
                      Ikut Standar Nasional
                    </Badge>
                  )
                ) : null}
              </div>
              <p className="text-xs text-muted-foreground break-words">
                {isNationalSelected
                  ? "Tarif acuan nasional Mobil (R4) & Motor (R2) untuk seluruh kantor Samsat"
                  : selectedSamsat
                    ? selectedSamsatRegionText
                    : "Pilih salah satu Samsat pada daftar di sebelah kiri"}
              </p>
            </div>

            {/* Right-aligned Edit / Add / Save / Cancel Actions */}
            <div className="flex items-center flex-wrap gap-2 min-w-0">
              {!canManage ? (
                <Badge
                  variant="outline"
                  className="text-xs font-medium text-muted-foreground gap-1 py-1 px-2.5"
                >
                  <Lock className="w-3 h-3" />
                  <span>Hanya Baca</span>
                </Badge>
              ) : isEditMode ? (
                <div className="flex items-center flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isSaving}
                    onClick={handleCancelEdit}
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Batal</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    loading={isSaving}
                    onClick={() => void handleSaveCurrentEdits()}
                  >
                    {!isSaving && <Check className="w-3.5 h-3.5" />}
                    <span>Simpan Perubahan</span>
                  </Button>
                </div>
              ) : (
                <div className="flex items-center flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={isLoading || allNationalItems.length === 0}
                    onClick={handleOpenAddModal}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Tambah Komponen</span>
                  </Button>
                  {!isNationalSelected && selectedSamsatOverrideCount > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setIsResetDialogOpen(true)}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Standar</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      isLoading ||
                      activeComponents.length === 0 ||
                      (!isNationalSelected && !selectedSamsat)
                    }
                    onClick={handleEnterEditMode}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit Tarif</span>
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Sub-bar: Component Category Tabs (Left) + Konfigurasi Komponen (Far Right) */}
          <div className="px-4 sm:px-5 py-2 border-b border-border/60 bg-muted/20 flex items-center justify-between flex-wrap gap-2 shrink-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: "ALL", label: "Semua Komponen", count: activeComponents.length },
                  {
                    id: "Mutasi Keluar",
                    label: "Mutasi Keluar",
                    count: keluarComponents.length,
                  },
                  {
                    id: "Mutasi Masuk",
                    label: "Mutasi Masuk",
                    count: masukComponents.length,
                  },
                ] as const
              ).map((tab) => {
                const isActive = categoryFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() =>
                      requestTransition({ type: "category", category: tab.id })
                    }
                    className={cn(
                      "px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer tabular-nums border",
                      isActive
                        ? "bg-card text-primary border-primary/30 shadow-2xs"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/50 border-transparent"
                    )}
                  >
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2 ml-auto flex-wrap">
              {isEditMode && (
                <p className="text-[11px] font-medium text-primary">
                  {isNationalSelected
                    ? "Mode Edit Standar Nasional (Mobil R4 & Motor R2)"
                    : "Kosongkan nominal untuk mengikuti Standar Nasional; isi 0 untuk Rp 0"}
                </p>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => requestTransition({ type: "openConfig" })}
                className="text-xs h-7 px-2.5 gap-1.5 shrink-0"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>Konfigurasi Komponen</span>
              </Button>
            </div>
          </div>

          {/* API Stale / Save Validation Alert */}
          {(storeError || wilayahError || isStale) && allNationalItems.length > 0 && (
            <div className="mx-4 sm:mx-5 mt-3 px-3 py-2 rounded-lg border border-amber-500/30 bg-amber-500/10 flex items-center justify-between gap-2 text-xs text-foreground shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="truncate">
                  {storeError ||
                    wilayahError ||
                    "Sinkronisasi data terbaru dari server belum selesai."}
                </span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleRetryLoad}
                className="shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Muat Ulang</span>
              </Button>
            </div>
          )}

          {saveErrorBanner && (
            <div
              role="alert"
              className="mx-4 sm:mx-5 mt-3 px-3 py-2 rounded-lg border border-destructive/40 bg-destructive/10 flex items-center gap-2 text-xs text-destructive shrink-0"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{saveErrorBanner}</span>
            </div>
          )}

          {/* Component Dual-Vehicle List Scroll Container */}
          <div
            ref={detailScrollRef}
            className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-6"
          >
            {isLoading && allNationalItems.length === 0 ? (
              <div className="space-y-3" aria-label="Memuat komponen tarif">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-4 py-2.5 border-b border-border/50 animate-pulse"
                  >
                    <div className="h-4 w-48 rounded bg-muted" />
                    <div className="h-4 w-24 rounded bg-muted" />
                  </div>
                ))}
              </div>
            ) : (storeError || wilayahError) && allNationalItems.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
                <AlertCircle className="w-8 h-8 text-destructive" />
                <div className="space-y-1 max-w-sm">
                  <p className="text-sm font-semibold text-foreground">
                    Gagal Memuat Komponen Tarif
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {storeError || wilayahError}
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline" onClick={handleRetryLoad}>
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Coba Lagi</span>
                </Button>
              </div>
            ) : activeComponents.length === 0 ? (
              <table className="w-full">
                <tbody>
                  <DataTableEmptyRow
                    colSpan={1}
                    title="Belum ada komponen tarif aktif"
                    description="Aktifkan komponen melalui menu Konfigurasi Komponen atau muat ulang dari server."
                    action={
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => requestTransition({ type: "openConfig" })}
                        >
                          Konfigurasi Komponen
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={handleRetryLoad}>
                          Muat Ulang
                        </Button>
                      </div>
                    }
                  />
                </tbody>
              </table>
            ) : (
              renderUnifiedPricingTable(filteredCategoryComponents)
            )}
          </div>
        </section>
      </div>
      ) : (
        <div className="flex flex-col flex-1 md:h-[calc(100dvh-11.25rem)] md:max-h-[calc(100dvh-11.25rem)] min-h-0">
          <HargaDasarGroupedMatrix
            activeComponents={activeComponents}
            samsats={samsats}
            filteredSamsats={filteredSamsats}
            paginatedSamsats={paginatedSamsats}
            customOfficeIds={customOfficeIds}
            currentPage={currentPage}
            totalPages={totalPages}
            pageSize={SAMSAT_PAGE_SIZE}
            searchQuery={searchQuery}
            selectedProvince={selectedProvince}
            specialOnly={specialOnly}
            hasActiveFilters={hasActiveFilters}
            canManage={canManage}
            newlyCreatedCompId={newlyCreatedCompId}
            resolveEffectiveTariff={(sid, pid, jur, vt) =>
              store.resolveEffectiveTariff(sid, pid, jur, vt)
            }
            getWilayahByKode={(k) => store.getWilayahByKode(k)}
            onSearchChange={(val) => {
              setSearchQuery(val);
              setCurrentPage(1);
            }}
            onProvinceChange={(val) => {
              setSelectedProvince(val);
              setCurrentPage(1);
            }}
            onSpecialOnlyChange={(val) => {
              setSpecialOnly(val);
              setCurrentPage(1);
            }}
            onResetFilters={handleResetFilters}
            onPageChange={(next) => setCurrentPage(next)}
            onSelectAndEditTarget={handleMatrixSelectAndEdit}
            onOpenAddModal={handleOpenAddModal}
            onOpenConfigModal={() => requestTransition({ type: "openConfig" })}
          />
        </div>
      )}

      {/* DIRTY-STATE TRANSITION CONFIRMATION DIALOG (Save / Discard / Continue Editing) */}
      <AlertDialog
        open={isDirtyDialogOpen}
        onOpenChange={(open) => {
          if (!isSaving) setIsDirtyDialogOpen(open);
        }}
      >
        <AlertDialogContent className="border-border sm:max-w-md bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
              Perubahan Tarif Belum Disimpan
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Anda memiliki perubahan tarif yang belum disimpan. Pilih untuk menyimpan perubahan, membuangnya, atau melanjutkan pengeditan saat ini.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="mt-3 gap-2 flex flex-wrap items-center justify-end w-full">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isSaving}
              onClick={() => {
                setIsDirtyDialogOpen(false);
                setPendingTransition(null);
              }}
            >
              Lanjut Mengedit
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={isSaving}
              onClick={() => {
                const next = pendingTransition;
                setIsDirtyDialogOpen(false);
                setPendingTransition(null);
                if (next) applyTransition(next);
              }}
            >
              Buang Perubahan
            </Button>
            <Button
              type="button"
              size="sm"
              loading={isSaving}
              onClick={async () => {
                const ok = await handleSaveCurrentEdits();
                setIsDirtyDialogOpen(false);
                const next = pendingTransition;
                setPendingTransition(null);
                if (ok && next) {
                  applyTransition(next);
                }
              }}
            >
              Simpan Perubahan
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* RESET OVERRIDES CONFIRMATION DIALOG */}
      <AlertDialog open={isResetDialogOpen} onOpenChange={setIsResetDialogOpen}>
        <AlertDialogContent className="border-border sm:max-w-md bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold text-foreground">
              Reset Tarif Khusus Samsat?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Seluruh tarif khusus pada{" "}
              <strong className="text-foreground">{selectedSamsat?.name}</strong>{" "}
              (Mobil R4 &amp; Motor R2) akan dihapus dan dikembalikan ke Standar Nasional.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isResetting}>Batal</AlertDialogCancel>
            <AlertDialogAction
              disabled={isResetting}
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmResetOverrides();
              }}
              className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
            >
              {isResetting ? "Mereset..." : "Ya, Reset ke Standar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ADD COMPONENT MODAL (Strictly 4 fields: Nama, Kategori, R4, R2) */}
      <Dialog
        open={isAddModalOpen}
        onOpenChange={(open) => {
          if (!isAddingComponent) setIsAddModalOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-foreground">
              Tambah Komponen Samsat Baru
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Komponen baru mendukung Tarif Mobil (R4) dan Motor (R2) sekaligus dan masuk ke katalog nasional.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmitAddComponent} className="space-y-3.5 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="hds-new-comp-name" className="text-xs font-medium">
                Nama Komponen
              </Label>
              <Input
                id="hds-new-comp-name"
                value={newCompName}
                onChange={(e) => setNewCompName(e.target.value)}
                placeholder="Contoh: Legalisir BPKB Tambahan"
                className="text-sm"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Kategori Mutasi</Label>
              <Select
                value={newCompCategory}
                onValueChange={(val) =>
                  setNewCompCategory(val as "Mutasi Keluar" | "Mutasi Masuk")
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Mutasi Keluar">Mutasi Keluar</SelectItem>
                  <SelectItem value="Mutasi Masuk">Mutasi Masuk</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="hds-new-comp-r4" className="text-xs font-medium">
                  Tarif Standar Mobil (R4)
                </Label>
                <Input
                  id="hds-new-comp-r4"
                  type="text"
                  inputMode="numeric"
                  value={newCompPriceR4}
                  onChange={(e) => setNewCompPriceR4(e.target.value)}
                  placeholder="Contoh: 150000"
                  className="tabular-nums text-sm"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="hds-new-comp-r2" className="text-xs font-medium">
                  Tarif Standar Motor (R2)
                </Label>
                <Input
                  id="hds-new-comp-r2"
                  type="text"
                  inputMode="numeric"
                  value={newCompPriceR2}
                  onChange={(e) => setNewCompPriceR2(e.target.value)}
                  placeholder="Contoh: 75000"
                  className="tabular-nums text-sm"
                  required
                />
              </div>
            </div>

            {newCompError && (
              <div
                role="alert"
                className="text-xs text-destructive bg-destructive/10 border border-destructive/30 rounded-lg px-3 py-2 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{newCompError}</span>
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={isAddingComponent}
                onClick={() => setIsAddModalOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" loading={isAddingComponent}>
                Simpan Komponen
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* POST-CREATION APPLY TO ALL SAMSAT CONFIRMATION DIALOG */}
      <AlertDialog
        open={Boolean(pendingApplyComp)}
        onOpenChange={(open) => {
          if (!open && !isApplyingAll && pendingApplyComp) {
            const compName = pendingApplyComp.name;
            setPendingApplyComp(null);
            toast.success(`Komponen "${compName}" berhasil ditambahkan ke Katalog Nasional.`);
          }
        }}
      >
        <AlertDialogContent className="border-border sm:max-w-md bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-semibold text-foreground">
              Terapkan Komponen ke Seluruh Samsat?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Komponen baru berhasil ditambahkan. Apakah Anda ingin menerapkan komponen ini ke seluruh Samsat dengan harga yang sama?
            </AlertDialogDescription>
          </AlertDialogHeader>

          {pendingApplyComp && (
            <div className="rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-xs space-y-1">
              <p className="font-semibold text-foreground">{pendingApplyComp.name}</p>
              <p className="text-muted-foreground tabular-nums">
                Mobil (R4): {formatRupiah(pendingApplyComp.r4Price)} · Motor (R2):{" "}
                {formatRupiah(pendingApplyComp.r2Price)}
              </p>
            </div>
          )}

          {applyAllError && (
            <div
              role="alert"
              className="text-xs text-destructive bg-destructive/10 border border-destructive/30 rounded-lg px-3 py-2 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{applyAllError}</span>
            </div>
          )}

          <AlertDialogFooter className="gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isApplyingAll}
              onClick={() => {
                if (!pendingApplyComp) return;
                const compName = pendingApplyComp.name;
                setPendingApplyComp(null);
                toast.success(`Komponen "${compName}" disimpan di Standar Nasional.`);
              }}
            >
              Tidak, Selesai
            </Button>
            <Button
              type="button"
              size="sm"
              loading={isApplyingAll}
              disabled={isApplyingAll}
              onClick={() => void handleApplyToAllConfirm()}
            >
              Ya, Terapkan ke Seluruh Samsat
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* COMPONENT ACTIVATION CONFIGURATION DIALOG (Konfigurasi Komponen) */}
      <ComponentConfigDialog
        open={isComponentConfigOpen}
        onOpenChange={setIsComponentConfigOpen}
        canManage={canManage}
      />
    </div>
  );
}
