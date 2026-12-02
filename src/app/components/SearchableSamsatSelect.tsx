import { useState, useMemo, useRef, useEffect } from "react";
import { AlertCircle, Check, ChevronDown, Loader2, RefreshCw, Search, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { Input } from "./ui/input";
import { Button } from "./ui/button";
import { pricingStore, usePricingStore } from "../data/pricingStore";
import type { SamsatMasterItem } from "../../domain/pricing/types";
import { cn } from "./ui/utils";

export interface SearchableSamsatSelectProps {
  value: string;
  selectedId?: string;
  onValueChange: (value: string, item?: SamsatMasterItem) => void;
  placeholder?: string;
  disabled?: boolean;
  error?: boolean;
  id?: string;
  className?: string;
}

function getSamsatJenisWilayah(s: SamsatMasterItem): "Kota" | "Kabupaten" {
  if (s.kode_kabupaten_kota) {
    const matched = pricingStore.getWilayahByKode(s.kode_kabupaten_kota);
    if (matched?.jenis_wilayah === "Kota" || matched?.jenis_wilayah === "Kabupaten") {
      return matched.jenis_wilayah;
    }
  }
  const combined = `${s.wilayah || ""} ${s.name || ""}`.trim().toLowerCase();
  if (/^(kota|samsat\s+kota)\b/.test(combined) || /^jakarta\s+(pusat|utara|barat|selatan|timur)\b/.test(combined)) {
    return "Kota";
  }
  return "Kabupaten";
}

function getSamsatDisplayTitle(s: SamsatMasterItem): string {
  const raw = (s.wilayah || s.name || "").trim();
  if (/^(kota|kab\.|kabupaten|kota\s+adm\.)\b/i.test(raw)) {
    return raw;
  }
  if (/^jakarta\s+(pusat|utara|barat|selatan|timur)\b/i.test(raw)) {
    return `Kota Adm. ${raw}`;
  }
  const jenis = getSamsatJenisWilayah(s);
  return `${jenis} ${raw}`;
}

export function SearchableSamsatSelect({
  value,
  selectedId,
  onValueChange,
  placeholder = "Pilih Samsat",
  disabled = false,
  error = false,
  id,
  className,
}: SearchableSamsatSelectProps) {
  usePricingStore(); // Subscribe so edits/renames in Master Data > Wilayah & Samsat reflect live
  const pricingVersion = pricingStore.getVersion();
  const isLoadingSamsats = pricingStore.isLoading();
  const samsatError = pricingStore.getError();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // 1. Active Samsats pre-sorted alphabetically A-Z by unambiguous display title (only recomputes on store change)
  const allSamsats = useMemo(() => {
    const collator = new Intl.Collator("id", { sensitivity: "base" });
    return pricingStore
      .getSamsats()
      .filter((s) => s.status_aktif !== false && s.id !== "-")
      .map((s) => ({ item: s, title: getSamsatDisplayTitle(s) }))
      .sort((a, b) => collator.compare(a.title, b.title))
      .map((entry) => entry.item);
  }, [pricingVersion]);

  // 2. Resolve selected item prioritizing exact ID to avoid Kota vs Kabupaten string collision
  const selectedItem = useMemo(() => {
    if (selectedId && selectedId !== "-") {
      const byId = allSamsats.find((s) => s.id === selectedId);
      if (byId) return byId;
    }
    if (!value) return null;
    const normalized = value.toLowerCase().trim();
    return (
      allSamsats.find((s) => s.id.toLowerCase() === normalized) ||
      allSamsats.find((s) => s.name.toLowerCase() === normalized) ||
      allSamsats.find((s) => getSamsatDisplayTitle(s).toLowerCase() === normalized) ||
      allSamsats.find((s) => s.wilayah.toLowerCase() === normalized) ||
      null
    );
  }, [allSamsats, selectedId, value]);

  // 3. Real-time search filter (case-insensitive, matches display title, name, wilayah, provinsi, kode)
  const filteredSamsats = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allSamsats;
    return allSamsats.filter((s) => {
      const displayTitle = getSamsatDisplayTitle(s).toLowerCase();
      return (
        displayTitle.includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.wilayah.toLowerCase().includes(q) ||
        (s.nama_provinsi && s.nama_provinsi.toLowerCase().includes(q)) ||
        (s.kode_kabupaten_kota && s.kode_kabupaten_kota.toLowerCase().includes(q))
      );
    });
  }, [allSamsats, search]);

  const groupedSamsats = useMemo(() => {
    const kota: SamsatMasterItem[] = [];
    const kabupaten: SamsatMasterItem[] = [];
    filteredSamsats.forEach((s) => {
      if (getSamsatJenisWilayah(s) === "Kota") {
        kota.push(s);
      } else {
        kabupaten.push(s);
      }
    });
    return { kota, kabupaten };
  }, [filteredSamsats]);

  useEffect(() => {
    if (open) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
    } else {
      setSearch("");
    }
  }, [open]);

  const displayLabel = selectedItem ? getSamsatDisplayTitle(selectedItem) : value || placeholder;

  const renderSamsatOption = (samsat: SamsatMasterItem) => {
    const jenis = getSamsatJenisWilayah(samsat);
    const title = getSamsatDisplayTitle(samsat);
    const isSelected = selectedItem
      ? selectedItem.id === samsat.id
      : samsat.wilayah.toLowerCase() === (value || "").toLowerCase() ||
        samsat.name.toLowerCase() === (value || "").toLowerCase();

    return (
      <button
        key={samsat.id}
        type="button"
        onClick={() => {
          onValueChange(title, samsat);
          setOpen(false);
        }}
        className={cn(
          "w-full text-left px-2.5 py-1.5 rounded-sm flex items-center justify-between hover:bg-accent hover:text-accent-foreground cursor-pointer transition-colors",
          isSelected && "bg-primary/10 text-primary font-medium"
        )}
      >
        <div className="flex flex-col min-w-0 pr-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="truncate font-medium">{title}</span>
            <span
              className={cn(
                "shrink-0 text-[9px] px-1.5 py-0.2 rounded font-semibold uppercase tracking-wide border",
                jenis === "Kota"
                  ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20"
                  : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
              )}
            >
              {jenis}
            </span>
          </div>
          <span className="text-[10px] text-muted-foreground truncate">
            {samsat.name} {samsat.nama_provinsi ? `• ${samsat.nama_provinsi}` : ""}
          </span>
        </div>
        {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-primary" />}
      </button>
    );
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild disabled={disabled}>
        <button
          type="button"
          id={id}
          className={cn(
            "w-full flex items-center justify-between rounded-md border border-border bg-input-background px-3 h-9 text-xs ring-offset-background placeholder:text-muted-foreground focus:outline-hidden focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 text-left transition-colors",
            error && "border-destructive ring-1 ring-destructive/40",
            !selectedItem && !value && "text-muted-foreground",
            className
          )}
        >
          <span className="truncate">{displayLabel}</span>
          <ChevronDown className="w-3.5 h-3.5 shrink-0 text-muted-foreground ml-2 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[320px] sm:w-[390px] p-2 bg-popover border border-border shadow-lg rounded-md z-50"
      >
        <div className="relative mb-2">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={inputRef}
            placeholder="Ketik Kota/Kabupaten, Samsat, atau Provinsi..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-8 pl-8 pr-7 text-xs bg-background border-border"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Hapus pencarian Samsat"
              title="Hapus pencarian"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground text-xs p-1 rounded"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
        <div className="max-h-64 overflow-y-auto space-y-2 text-xs pr-0.5">
          {allSamsats.length === 0 ? (
            isLoadingSamsats ? (
              <div className="py-6 px-3 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                <span>Memuat daftar kantor Samsat dari server...</span>
              </div>
            ) : samsatError ? (
              <div className="p-3 rounded-md border border-destructive/30 bg-destructive/5 text-center space-y-2">
                <div className="flex items-center justify-center gap-1.5 text-destructive font-medium">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>Gagal memuat daftar Samsat</span>
                </div>
                <p className="text-[11px] text-muted-foreground">{samsatError}</p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void pricingStore.initFromApi()}
                  className="h-7 px-2.5 text-[11px] border-destructive/40 text-destructive hover:bg-destructive/10 gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Coba Lagi</span>
                </Button>
              </div>
            ) : (
              <div className="py-6 px-3 text-center text-xs text-muted-foreground">
                Belum ada kantor Samsat terdaftar di database.
              </div>
            )
          ) : filteredSamsats.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              Samsat "{search}" tidak ditemukan
            </div>
          ) : (
            <>
              {groupedSamsats.kota.length > 0 && (
                <div className="space-y-0.5">
                  <div className="sticky top-0 z-10 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-700 dark:text-blue-300 bg-popover/95 backdrop-blur-xs border-b border-border/60 flex items-center justify-between">
                    <span>Kota</span>
                    <span className="font-mono text-[10px] opacity-75">{groupedSamsats.kota.length}</span>
                  </div>
                  <div className="divide-y divide-border/20">
                    {groupedSamsats.kota.map(renderSamsatOption)}
                  </div>
                </div>
              )}
              {groupedSamsats.kabupaten.length > 0 && (
                <div className="space-y-0.5">
                  <div className="sticky top-0 z-10 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300 bg-popover/95 backdrop-blur-xs border-b border-border/60 flex items-center justify-between">
                    <span>Kabupaten</span>
                    <span className="font-mono text-[10px] opacity-75">{groupedSamsats.kabupaten.length}</span>
                  </div>
                  <div className="divide-y divide-border/20">
                    {groupedSamsats.kabupaten.map(renderSamsatOption)}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
