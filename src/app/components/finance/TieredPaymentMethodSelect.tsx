import { useMemo } from "react";
import { Label } from "../ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { usePaymentMethods } from "../../data/paymentMethodStore";
import { CreditCard, Wallet, AlertCircle, AlertTriangle, Loader2, RefreshCw } from "lucide-react";
import {
  cleanPaymentDisplayToken,
  extractCanonicalBankDisplayName,
  formatPaymentMethodDropdownLabel,
  isCashPaymentString,
} from "../../../domain/finance/paymentMethodCanonical";

export interface PaymentMethodSnapshotData {
  id: string;
  nama_metode: string;
  bank: string;
  nama_rekening: string;
  nomor_rekening: string;
}

export interface TieredPaymentMethodSelectProps {
  value: string | null;
  onChange: (methodId: string | null, snapshot: PaymentMethodSnapshotData | null) => void;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  error?: string | null;
}

export function TieredPaymentMethodSelect({
  value,
  onChange,
  required = true,
  disabled = false,
  className = "",
  error,
}: TieredPaymentMethodSelectProps) {
  const { activeMethods, isLoading, error: pmError, refresh } = usePaymentMethods();

  // Cash method from active methods
  const cashMethods = useMemo(() => {
    return activeMethods.filter(
      (m) => isCashPaymentString(m.nama_metode) || isCashPaymentString(m.bank)
    );
  }, [activeMethods]);

  // Bank transfer methods
  const bankMethods = useMemo(() => {
    return activeMethods.filter(
      (m) => !isCashPaymentString(m.nama_metode) && !isCashPaymentString(m.bank)
    );
  }, [activeMethods]);

  const handleSelect = (methodId: string) => {
    if (!methodId) {
      onChange(null, null);
      return;
    }
    const method = activeMethods.find((m) => m.id === methodId);
    if (!method) {
      onChange(null, null);
      return;
    }
    onChange(method.id, {
      id: method.id,
      nama_metode: method.nama_metode,
      bank: method.bank || "Tunai",
      nama_rekening: method.nama_rekening || "",
      nomor_rekening: method.nomor_rekening || "",
    });
  };

  return (
    <div className={`space-y-1.5 ${className}`}>
      {/* Label */}
      <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <CreditCard className="w-3.5 h-3.5 text-primary" />
          Metode Pembayaran {required && <span className="text-rose-500">*</span>}
        </span>
        <span className="text-[10px] text-muted-foreground font-normal">
          Sumber: Master Payment Methods
        </span>
      </Label>

      {/* Direct Single Select from payment_methods Table */}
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
            onClick={() => void refresh()}
            className="h-7 px-2.5 text-[11px] border-destructive/40 text-destructive hover:bg-destructive/15 shrink-0 gap-1"
          >
            <RefreshCw className="w-3 h-3" />
            <span>Muat Ulang</span>
          </Button>
        </div>
      ) : (
        <Select
          disabled={disabled || (isLoading && activeMethods.length === 0)}
          value={value || ""}
          onValueChange={handleSelect}
        >
          <SelectTrigger className="min-h-10 h-auto py-2 text-xs bg-background border-border">
            <SelectValue placeholder={isLoading ? "Memuat metode pembayaran..." : "Pilih Metode Pembayaran (Tunai / Rekening Bank)..."} />
          </SelectTrigger>
          <SelectContent className="max-h-[300px]">
            {isLoading && activeMethods.length === 0 ? (
              <div className="py-2.5 px-3 text-xs text-muted-foreground flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                <span>Memuat metode pembayaran...</span>
              </div>
            ) : activeMethods.length === 0 ? (
              <div className="py-2.5 px-3 text-xs text-muted-foreground">
                Belum ada metode pembayaran aktif di Master Data.
              </div>
            ) : (
              <>
                {/* Cash Methods Group */}
                {cashMethods.length > 0 && (
                  <SelectGroup>
                    <SelectLabel className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-2 py-1 bg-muted/40">
                      💵 Kas Tunai (Fisik)
                    </SelectLabel>
                    {cashMethods.map((m) => (
                      <SelectItem key={m.id} value={m.id} className="text-xs py-2 cursor-pointer">
                        <div className="flex items-center gap-2">
                          <Wallet className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatPaymentMethodDropdownLabel(m)}
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}

                {/* Bank Transfer Methods Group */}
                {bankMethods.length > 0 && (
                  <SelectGroup>
                    <SelectLabel className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider px-2 py-1 bg-muted/40 mt-1">
                      🏦 Rekening Transfer Bank
                    </SelectLabel>
                    {bankMethods.map((m) => (
                      <SelectItem key={m.id} value={m.id} className="text-xs py-2 cursor-pointer">
                        <div className="flex flex-col text-left leading-snug">
                          <div className="flex items-center gap-2">
                            <Badge
                              variant="outline"
                              className="text-[10px] bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-300/40 font-bold uppercase tracking-wide px-1.5 py-0"
                            >
                              {extractCanonicalBankDisplayName(m.bank || m.nama_metode) || cleanPaymentDisplayToken(m.bank) || formatPaymentMethodDropdownLabel(m)}
                            </Badge>
                            <span className="font-mono text-xs font-bold text-foreground">
                              {m.nomor_rekening || "—"}
                            </span>
                          </div>
                          {m.nama_rekening && (
                            <span className="text-[11px] text-muted-foreground mt-0.5">
                              a.n. <strong className="font-medium text-foreground/85">{m.nama_rekening}</strong>
                            </span>
                          )}
                        </div>
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </>
            )}
          </SelectContent>
        </Select>
      )}

      {error && (
        <p className="text-[11px] text-rose-500 flex items-center gap-1 mt-1">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
