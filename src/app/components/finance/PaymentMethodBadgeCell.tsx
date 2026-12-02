import React from "react";
import { Badge } from "../ui/badge";
import { cn } from "../ui/utils";
import { paymentMethodStore } from "../../data/paymentMethodStore";
import {
  cleanPaymentDisplayToken,
  extractCanonicalBankDisplayName,
  formatPaymentChannelText,
  formatPaymentMethodDisplayLabel,
  getPaymentMethodFilterCategory,
  isCashPaymentString,
  isPaymentSchemeString,
} from "../../../domain/finance/paymentMethodCanonical";

export interface PaymentMethodCellInput {
  paymentMethodId?: string | null;
  paymentMethodSnapshot?: unknown;
  payment_method_id?: string | null;
  payment_method_snapshot?: unknown;
  snapshot?: unknown;
  paymentMethod?: string | null;
  payment_method?: string | null;
  metodePembayaran?: string | null;
  metodePencairan?: string | null;
  metode?: string | null;
  namaBank?: string | null;
  bank?: string | null;
  nomorRekening?: string | null;
  noRekening?: string | null;
  nomor_rekening?: string | null;
  namaPemilikRekening?: string | null;
  namaRekening?: string | null;
  nama_rekening?: string | null;
  [key: string]: any;
}

export interface ResolvedPaymentMethodCellData {
  hasMethod: boolean;
  isCash: boolean;
  methodLabel: string;
  bankLabel: string;
  nomorRekening: string;
  namaPemilikRekening: string;
}

function cleanDetailToken(value: unknown): string {
  const cleaned = cleanPaymentDisplayToken(value);
  if (!cleaned) return "";
  const lower = cleaned.toLowerCase();
  if (lower === "-" || lower === "—" || lower === "null" || lower === "undefined" || lower === "n/a") {
    return "";
  }
  return cleaned;
}

function stripAccountHolderPrefix(value: string): string {
  return value.replace(/^a\.?\s*\/?\s*n\.?\s+/i, "").trim();
}

function looksLikeAccountNumber(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed) return false;
  return /^[0-9][0-9\s-]{3,}$/.test(trimmed) && /[0-9]{4,}/.test(trimmed.replace(/\D/g, ""));
}

export function resolvePaymentMethodSnapshotForDisplay(item?: PaymentMethodCellInput | null) {
  if (!item || typeof item !== "object") return null;

  let snap: any = null;
  const snapshotRaw =
    item.paymentMethodSnapshot ?? item.payment_method_snapshot ?? item.snapshot;
  if (snapshotRaw) {
    try {
      snap = typeof snapshotRaw === "string" ? JSON.parse(snapshotRaw) : snapshotRaw;
    } catch {
      snap = null;
    }
  }

  // Read-only fallback lookup by Master Data ID when snapshot was not embedded
  if (!snap && (item.paymentMethodId || item.payment_method_id)) {
    const id = item.paymentMethodId || item.payment_method_id;
    const fromStore = paymentMethodStore.getById(id!);
    if (fromStore) {
      snap = {
        id: fromStore.id,
        nama_metode: fromStore.nama_metode,
        bank: fromStore.bank,
        nomor_rekening: fromStore.nomor_rekening,
        nama_rekening: fromStore.nama_rekening,
      };
    }
  }

  return snap;
}

/**
 * Resolves canonical display data for any Finance table row (Kas Messenger, Kas Kantor,
 * Data Penjualan, Belum & Kurang Bayar, Profit Terpending, Cashback Terpending) without
 * fabricating account details or mutating historical IDs.
 */
export function resolvePaymentMethodCellData(
  item?: PaymentMethodCellInput | null
): ResolvedPaymentMethodCellData {
  if (!item || typeof item !== "object") {
    return {
      hasMethod: false,
      isCash: false,
      methodLabel: "",
      bankLabel: "",
      nomorRekening: "",
      namaPemilikRekening: "",
    };
  }

  const snap = resolvePaymentMethodSnapshotForDisplay(item);
  const rawMetode = cleanDetailToken(
    snap?.nama_metode ??
      item.metodePencairan ??
      item.metodePembayaran ??
      item.paymentMethod ??
      item.payment_method ??
      item.metode
  );
  const rawBank = cleanDetailToken(snap?.bank ?? item.namaBank ?? item.bank);
  let noRek = cleanDetailToken(
    snap?.nomor_rekening ?? item.nomorRekening ?? item.noRekening ?? item.nomor_rekening
  );
  let namaRek = stripAccountHolderPrefix(
    cleanDetailToken(
      snap?.nama_rekening ?? item.namaPemilikRekening ?? item.namaRekening ?? item.nama_rekening
    )
  );

  // Extract trailing segments from historical composite strings (e.g. "Transfer BCA - PT SUN89 - 7720192831")
  let parsedCompositeBank = "";
  if (!snap && rawMetode && rawMetode.includes(" - ")) {
    const segments = rawMetode
      .split(" - ")
      .map((s) => cleanDetailToken(s))
      .filter(Boolean);
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (i === 0 && (isCashPaymentString(seg) || /^transfer/i.test(seg))) {
        const b = extractCanonicalBankDisplayName(seg);
        if (b && !parsedCompositeBank) parsedCompositeBank = b;
        continue;
      }
      if (!parsedCompositeBank && extractCanonicalBankDisplayName(seg)) {
        parsedCompositeBank = extractCanonicalBankDisplayName(seg);
        continue;
      }
      if (!noRek && looksLikeAccountNumber(seg)) {
        noRek = seg;
        continue;
      }
      if (
        !namaRek &&
        !isCashPaymentString(seg) &&
        !isPaymentSchemeString(seg) &&
        !/^transfer(\s+bank)?$/i.test(seg)
      ) {
        namaRek = stripAccountHolderPrefix(seg);
      }
    }
  }

  const effectiveBankInput = rawBank || parsedCompositeBank;
  const canonicalLabel = formatPaymentMethodDisplayLabel(
    snap
      ? snap
      : {
          metode: rawMetode,
          namaBank: effectiveBankInput,
          bank: effectiveBankInput,
        },
    { fallback: "" }
  );

  if (!canonicalLabel) {
    return {
      hasMethod: false,
      isCash: false,
      methodLabel: "",
      bankLabel: "",
      nomorRekening: "",
      namaPemilikRekening: "",
    };
  }

  if (canonicalLabel === "Tunai") {
    return {
      hasMethod: true,
      isCash: true,
      methodLabel: "Tunai",
      bankLabel: "",
      nomorRekening: "",
      namaPemilikRekening: "",
    };
  }

  const filterCategory = getPaymentMethodFilterCategory({
    snapshot: snap,
    metode: rawMetode,
    bank: effectiveBankInput,
  });
  const isTransferBank =
    filterCategory === "Transfer Bank" ||
    canonicalLabel === "Transfer Bank" ||
    /^transfer\s+/i.test(canonicalLabel) ||
    Boolean(extractCanonicalBankDisplayName(rawBank || rawMetode || canonicalLabel));

  const bankFromMethodOrRaw =
    extractCanonicalBankDisplayName(effectiveBankInput) ||
    extractCanonicalBankDisplayName(rawMetode) ||
    extractCanonicalBankDisplayName(canonicalLabel) ||
    cleanDetailToken(effectiveBankInput);

  const normalizedBankLabel =
    bankFromMethodOrRaw &&
    !isCashPaymentString(bankFromMethodOrRaw) &&
    bankFromMethodOrRaw.toLowerCase() !== "transfer bank"
      ? bankFromMethodOrRaw
      : "";

  return {
    hasMethod: true,
    isCash: false,
    methodLabel: isTransferBank ? "Transfer Bank" : canonicalLabel,
    bankLabel: isTransferBank ? normalizedBankLabel : "",
    nomorRekening: noRek,
    namaPemilikRekening: namaRek,
  };
}

/**
 * Formats one payment method row into canonical plain text for CSV/PDF export and sorting.
 */
export function formatPaymentMethodExportSummary(
  item?: PaymentMethodCellInput | null
): string {
  const snap = resolvePaymentMethodSnapshotForDisplay(item);
  if (snap) {
    return (
      formatPaymentChannelText({
        nama_metode: snap.nama_metode,
        bank: snap.bank,
        nama_rekening: snap.nama_rekening,
        nomor_rekening: snap.nomor_rekening,
      }) || formatPaymentMethodDisplayLabel(snap, { fallback: "—" })
    );
  }
  if (!item) return "—";
  const resolved = resolvePaymentMethodCellData(item);
  if (!resolved.hasMethod) return "—";
  if (resolved.isCash) return "Tunai";
  return (
    formatPaymentChannelText({
      metode: resolved.bankLabel ? `${resolved.methodLabel} ${resolved.bankLabel}` : resolved.methodLabel,
      bank: resolved.bankLabel,
      namaRekening: resolved.namaPemilikRekening,
      nomorRekening: resolved.nomorRekening,
    }) ||
    formatPaymentMethodDisplayLabel(item, { fallback: "—" })
  );
}

export interface PaymentMethodBadgeCellProps {
  item?: PaymentMethodCellInput | null;
  trailingContent?: React.ReactNode;
  className?: string;
}

/**
 * Shared horizontal payment method cell component for all 6 Finance tables:
 * - Transfer Bank: [Transfer Bank] [CIMB NIAGA] 707751492800 · a.n. ANISA SUSANTI
 * - Tunai: [Tunai]
 * - Missing: —
 */
export function PaymentMethodBadgeCell({
  item,
  trailingContent,
  className,
}: PaymentMethodBadgeCellProps) {
  const data = resolvePaymentMethodCellData(item);

  if (!data.hasMethod) {
    if (trailingContent) {
      return (
        <div
          className={cn(
            "flex items-center gap-x-1.5 gap-y-1 flex-wrap md:flex-nowrap text-left leading-none max-w-full",
            className
          )}
        >
          <span className="text-muted-foreground font-mono">—</span>
          {trailingContent}
        </div>
      );
    }
    return <span className="text-muted-foreground font-mono">—</span>;
  }

  if (data.isCash) {
    if (trailingContent) {
      return (
        <div
          className={cn(
            "flex items-center gap-x-1.5 gap-y-1 flex-wrap md:flex-nowrap text-left leading-none max-w-full",
            className
          )}
        >
          <Badge variant="success" preserveCase className="finance-method-badge shrink-0">
            Tunai
          </Badge>
          {trailingContent}
        </div>
      );
    }
    return (
      <Badge variant="success" preserveCase className="finance-method-badge shrink-0">
        Tunai
      </Badge>
    );
  }

  const isGenericTransfer = data.methodLabel === "Transfer Bank";
  const summaryTitle = [
    data.methodLabel,
    data.bankLabel,
    data.nomorRekening,
    data.namaPemilikRekening ? `a.n. ${data.namaPemilikRekening}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={cn(
        "flex items-center gap-x-1.5 gap-y-1 flex-wrap md:flex-nowrap text-left leading-none max-w-full",
        className
      )}
      title={summaryTitle || undefined}
    >
      <Badge
        variant={isGenericTransfer ? "info" : "neutral"}
        preserveCase
        className="finance-method-badge shrink-0"
      >
        {data.methodLabel}
      </Badge>

      {data.bankLabel && (
        <Badge
          variant="neutral"
          preserveCase
          className="finance-method-badge h-[18px] px-1.5 text-[10px] font-bold uppercase tracking-wide shrink-0 whitespace-nowrap"
        >
          {data.bankLabel}
        </Badge>
      )}

      {data.nomorRekening && (
        <span className="finance-table__secondary font-mono text-[10px] font-semibold text-foreground tracking-tight whitespace-nowrap">
          {data.nomorRekening}
        </span>
      )}

      {data.nomorRekening && data.namaPemilikRekening && (
        <span
          className="finance-table__secondary text-[10px] text-muted-foreground/70 select-none shrink-0"
          aria-hidden="true"
        >
          ·
        </span>
      )}

      {data.namaPemilikRekening && (
        <span className="finance-table__secondary text-[10px] text-muted-foreground md:whitespace-nowrap break-words">
          a.n.{" "}
          <strong className="font-medium text-foreground/85">
            {data.namaPemilikRekening}
          </strong>
        </span>
      )}

      {trailingContent}
    </div>
  );
}
