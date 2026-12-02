import { useMemo } from "react";
import { AlertCircle, MapPin, RefreshCw, X } from "lucide-react";
import { Button } from "./ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger } from "./ui/select";
import { pricingStore, usePricingStore } from "../data/pricingStore";
import { cn } from "./ui/utils";

export interface ProvinsiFilterSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
  triggerClassName?: string;
  triggerSize?: "sm" | "default";
  resetButtonClassName?: string;
  placeholder?: string;
}

export function ProvinsiFilterSelect({
  value,
  onValueChange,
  className,
  triggerClassName,
  triggerSize = "sm",
  resetButtonClassName,
  placeholder: _placeholder = "Filter Provinsi",
}: ProvinsiFilterSelectProps) {
  usePricingStore();
  const pricingVersion = pricingStore.getVersion();
  const isLoading = pricingStore.isLoading();
  const wilayahError = pricingStore.getWilayahError();

  const sortedProvinces = useMemo(() => {
    return [...pricingStore.getProvinces()].sort((a, b) =>
      a.nama_provinsi.localeCompare(b.nama_provinsi, "id", { sensitivity: "base" })
    );
  }, [pricingVersion]);

  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger
          size={triggerSize}
          className={cn(
            "w-full sm:w-56 bg-background border-border shrink-0",
            triggerClassName
          )}
        >
          <div className="flex items-center gap-1.5 truncate">
            <MapPin className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <span className="truncate">
              {value === "all"
                ? "Semua Provinsi"
                : value === "unmapped"
                ? "Belum Terpetakan"
                : value}
            </span>
          </div>
        </SelectTrigger>
        <SelectContent className="max-h-72 z-50">
          <SelectItem value="all" className="text-xs font-medium">
            {sortedProvinces.length > 0
              ? `Semua Provinsi (${sortedProvinces.length} Provinsi)`
              : "Semua Provinsi"}
          </SelectItem>
          {isLoading && sortedProvinces.length === 0 ? (
            <div className="px-2.5 py-2 text-[11px] text-muted-foreground">
              Memuat daftar provinsi dari server...
            </div>
          ) : wilayahError && sortedProvinces.length === 0 ? (
            <div className="px-2.5 py-2 space-y-1.5 text-[11px] text-destructive">
              <div className="flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>Gagal memuat data provinsi: {wilayahError}</span>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={(e) => {
                  e.stopPropagation();
                  void pricingStore.initFromApi();
                }}
                className="h-6 px-2 text-[11px] w-full border-destructive/40 text-destructive hover:bg-destructive/10 gap-1"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Coba Lagi</span>
              </Button>
            </div>
          ) : sortedProvinces.length === 0 ? (
            <div className="px-2.5 py-2 text-[11px] text-muted-foreground">
              Belum ada data provinsi tersedia.
            </div>
          ) : (
            sortedProvinces.map((prov) => (
              <SelectItem key={prov.kode_provinsi} value={prov.nama_provinsi} className="text-xs">
                {prov.nama_provinsi}
              </SelectItem>
            ))
          )}
          <SelectItem value="unmapped" className="text-xs text-muted-foreground">
            Belum Terpetakan
          </SelectItem>
        </SelectContent>
      </Select>
      {value !== "all" && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onValueChange("all")}
          aria-label="Reset filter provinsi"
          title="Kembali ke Semua Provinsi"
          className={cn(
            "h-8.5 px-2 text-xs text-muted-foreground hover:text-foreground gap-1 shrink-0",
            resetButtonClassName
          )}
        >
          <X className="w-3 h-3" />
          <span className="hidden sm:inline">Reset</span>
        </Button>
      )}
    </div>
  );
}
