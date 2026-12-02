/**
 * Canonical Payment Method Resolution & Profit Breakdown Helpers
 * Shared between Backend SQLite Repository and Frontend Profit UI/Stores.
 */

export interface CanonicalPaymentMethodRecord {
  id: string;
  nama_metode: string;
  bank: string;
  nama_rekening?: string | null;
  nomor_rekening?: string | null;
  status: string;
}

export interface ProfitPaymentBreakdownEntry {
  paymentMethodId: string | null;
  paymentMethodLabel: string;
  paymentMethodStatus: string | null;
  metodePencairan: string;
  namaBank: string;
  nomorRekening: string;
  namaPemilikRekening: string;
  nominal: number;
  count: number;
  tanggalBayar?: string;
}

const KNOWN_COMMERCIAL_BANKS = [
  "bca",
  "cimb",
  "muamalat",
  "mandiri",
  "bri",
  "bni",
  "bsi",
  "permata",
  "danamon",
  "ocbc",
  "panin",
  "mega",
  "maybank",
  "jenius",
  "jago",
  "seabank",
];

const KNOWN_BANK_DISPLAY_ENTRIES: Array<{ token: string; display: string }> = [
  { token: "cimb niaga", display: "CIMB Niaga" },
  { token: "cimb", display: "CIMB Niaga" },
  { token: "bca", display: "BCA" },
  { token: "muamalat", display: "Muamalat" },
  { token: "mandiri", display: "Mandiri" },
  { token: "bri", display: "BRI" },
  { token: "bni", display: "BNI" },
  { token: "bsi", display: "BSI" },
  { token: "permata", display: "Permata" },
  { token: "danamon", display: "Danamon" },
  { token: "ocbc", display: "OCBC" },
  { token: "panin", display: "Panin" },
  { token: "mega", display: "Mega" },
  { token: "maybank", display: "Maybank" },
  { token: "jenius", display: "Jenius" },
  { token: "jago", display: "Jago" },
  { token: "seabank", display: "SeaBank" },
];

export function isPaymentSchemeString(raw?: string | null): boolean {
  if (!raw) return false;
  const s = String(raw).toLowerCase().trim();
  return (
    s.includes("bayar di awal") ||
    s.includes("bayar di akhir") ||
    s.includes("tempo") ||
    s === "-" ||
    s === "—"
  );
}

export function isMissingPaymentToken(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  const trimmed = String(value).trim();
  if (!trimmed) return true;
  const lower = trimmed.toLowerCase();
  return (
    lower === "-" ||
    lower === "—" ||
    lower === "–" ||
    lower === "null" ||
    lower === "undefined" ||
    lower === "n/a" ||
    lower === "belum bayar" ||
    lower === "belum dibayar" ||
    lower === "belum ada" ||
    lower === "belum terhubung" ||
    lower === "belum ditentukan" ||
    lower === "belum terverifikasi"
  );
}

export function cleanPaymentDisplayToken(value: unknown): string {
  if (isMissingPaymentToken(value)) return "";
  const collapsed = String(value).trim().replace(/\s+/g, " ");
  if (isPaymentSchemeString(collapsed)) return "";
  return collapsed;
}

export function isCashPaymentString(raw?: string | null): boolean {
  if (!raw || isPaymentSchemeString(raw)) return false;
  const s = String(raw).toLowerCase().trim();
  if (!s) return false;
  if (KNOWN_COMMERCIAL_BANKS.some((b) => new RegExp(`(?:^|[^a-z0-9])${b}(?:$|[^a-z0-9])`, "i").test(s))) {
    return false;
  }
  return (
    /(?:^|[^a-z0-9])(?:cash|tunai)(?:$|[^a-z0-9])/i.test(s) ||
    s.includes("kas fisik") ||
    s.includes("kas messenger") ||
    s.includes("kas kantor")
  );
}

export function isCashPaymentMethodRow(pm: CanonicalPaymentMethodRecord): boolean {
  const combined = `${pm.nama_metode || ""} ${pm.bank || ""}`.trim();
  return isCashPaymentString(combined) && !isPaymentSchemeString(combined);
}

export function extractCanonicalBankDisplayName(raw?: string | null): string {
  const cleaned = cleanPaymentDisplayToken(raw);
  if (!cleaned) return "";
  if (isCashPaymentString(cleaned)) return "";

  const lower = cleaned.toLowerCase();
  for (const entry of KNOWN_BANK_DISPLAY_ENTRIES) {
    const pattern = new RegExp(`(?:^|[^a-z0-9])${entry.token}(?:$|[^a-z0-9])`, "i");
    if (pattern.test(lower)) {
      return entry.display;
    }
  }

  const normalized = cleaned.replace(/_/g, " ").replace(/\s+/g, " ").trim();
  const prefixMatch = normalized.match(/^(?:transfer(?:\s+bank)?|bank)\s*[-:]?\s*(.*)$/i);
  if (!prefixMatch) {
    return "";
  }
  const stripped = (prefixMatch[1] || "").trim();
  if (!stripped || /^(transfer\s+bank|transfer|bank)$/i.test(stripped)) {
    return "";
  }
  return stripped;
}

export function getPaymentMethodBaseLabel(pm: CanonicalPaymentMethodRecord): string {
  const nama = String(pm.nama_metode || "").trim();
  const bank = String(pm.bank || "").trim();

  if (isCashPaymentMethodRow(pm)) {
    if (nama && nama.toLowerCase() !== "cash") return nama;
    return "Tunai";
  }

  const lowerNama = nama.toLowerCase();
  const lowerBank = bank.toLowerCase();

  if (lowerNama === "transfer bank" || lowerNama === "transfer" || !nama) {
    return bank ? `Transfer ${bank}` : nama || "Transfer Bank";
  }

  if (bank && !lowerNama.includes(lowerBank)) {
    return `${nama} - ${bank}`;
  }

  return nama || `Transfer ${bank}` || pm.id;
}

export interface FormattedPaymentMethodLabels {
  displayLabel: string;
  dropdownLabel: string;
  baseLabel: string;
}

/**
 * Builds deterministic canonical labels for all DB payment methods.
 * Disambiguates duplicate bank/account labels using nomor_rekening or nama_rekening,
 * and marks inactive methods with `(Nonaktif)`.
 */
export function buildPaymentMethodLabelMap(
  methods: CanonicalPaymentMethodRecord[]
): Map<string, FormattedPaymentMethodLabels> {
  const baseById = new Map<string, string>();
  const countByBase = new Map<string, number>();

  for (const pm of methods) {
    const base = getPaymentMethodBaseLabel(pm);
    baseById.set(pm.id, base);
    const key = base.toLowerCase();
    countByBase.set(key, (countByBase.get(key) || 0) + 1);
  }

  const result = new Map<string, FormattedPaymentMethodLabels>();
  for (const pm of methods) {
    const baseLabel = baseById.get(pm.id) || pm.id;
    const isDuplicateBase = (countByBase.get(baseLabel.toLowerCase()) || 0) > 1;
    const acct = String(pm.nomor_rekening || "").trim();
    const owner = String(pm.nama_rekening || "").trim();

    let displayLabel = baseLabel;
    if (isDuplicateBase) {
      if (acct) {
        displayLabel = `${baseLabel} (${acct})`;
      } else if (owner) {
        displayLabel = `${baseLabel} (${owner})`;
      } else {
        displayLabel = `${baseLabel} [${pm.id}]`;
      }
    }

    const isInactive = String(pm.status || "").trim().toLowerCase() !== "aktif";
    const dropdownLabel = isInactive ? `${displayLabel} (Nonaktif)` : displayLabel;

    result.set(pm.id, {
      baseLabel,
      displayLabel: dropdownLabel,
      dropdownLabel,
    });
  }

  return result;
}

function normalizeAccountNumber(raw?: string | null): string {
  return String(raw || "")
    .replace(/[\s\-_.]/g, "")
    .trim()
    .toLowerCase();
}

function parseSnapshotObject(snap: unknown): Record<string, any> | null {
  if (!snap) return null;
  if (typeof snap === "object") return snap as Record<string, any>;
  if (typeof snap === "string" && snap.trim()) {
    try {
      const parsed = JSON.parse(snap);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Deterministically resolves a DB payment_methods record ONLY when unambiguous.
 * Never defaults NULL/empty/unknown strings to Tunai and never collides duplicate "Transfer Bank" names.
 */
export function resolveCanonicalPaymentMethod(
  raw: {
    id?: string | null;
    snapshot?: unknown;
    metode?: string | null;
    namaBank?: string | null;
    nomorRekening?: string | null;
  },
  methods: CanonicalPaymentMethodRecord[]
): CanonicalPaymentMethodRecord | null {
  if (!methods.length) return null;

  const pmById = new Map<string, CanonicalPaymentMethodRecord>();
  for (const pm of methods) {
    if (pm.id) pmById.set(String(pm.id).trim(), pm);
  }

  // 1. Canonical paymentMethodId lookup
  if (raw.id) {
    const exact = pmById.get(String(raw.id).trim());
    if (exact) return exact;
  }

  // 2. Snapshot ID lookup
  const snapObj = parseSnapshotObject(raw.snapshot);
  if (snapObj?.id) {
    const fromSnapId = pmById.get(String(snapObj.id).trim());
    if (fromSnapId) return fromSnapId;
  }

  const rawMetode = String(raw.metode || snapObj?.nama_metode || "").trim();
  const rawBank = String(raw.namaBank || snapObj?.bank || "").trim();
  const rawAcct = String(raw.nomorRekening || snapObj?.nomor_rekening || "").trim();

  const metodeClean = isPaymentSchemeString(rawMetode) ? "" : rawMetode;
  const bankClean = isPaymentSchemeString(rawBank) ? "" : rawBank;

  // 3. Account number match (strict & non-colliding)
  const normAcct = normalizeAccountNumber(rawAcct);
  if (normAcct.length >= 4) {
    const acctMatches = methods.filter(
      (pm) => normalizeAccountNumber(pm.nomor_rekening) === normAcct
    );
    if (acctMatches.length === 1) return acctMatches[0];
    if (acctMatches.length > 1 && bankClean) {
      const narrowed = acctMatches.filter(
        (pm) => String(pm.bank || "").trim().toLowerCase() === bankClean.toLowerCase()
      );
      if (narrowed.length === 1) return narrowed[0];
    }
  }

  // 4. Explicit Cash / Tunai match
  const cashSignal = bankClean || metodeClean;
  if (isCashPaymentString(cashSignal)) {
    const cashRows = methods.filter(isCashPaymentMethodRow);
    if (cashRows.length === 1) return cashRows[0];
    const canonicalCash = cashRows.find((c) => c.id === "pm-cash");
    if (canonicalCash) return canonicalCash;
  }

  // 5. Exact Bank match (must be unique if no account number disambiguates)
  if (bankClean) {
    const lowerBank = bankClean.toLowerCase();
    const bankMatches = methods.filter(
      (pm) => !isCashPaymentMethodRow(pm) && String(pm.bank || "").trim().toLowerCase() === lowerBank
    );
    if (bankMatches.length === 1) return bankMatches[0];
  }

  // 6. Non-generic legacy metode suffix match (e.g., "Transfer Bank BCA" -> "BCA")
  if (metodeClean) {
    const lowerMetode = metodeClean.toLowerCase();
    if (lowerMetode !== "transfer" && lowerMetode !== "transfer bank" && lowerMetode !== "bank") {
      const stripped = lowerMetode.replace(/^(transfer\s+bank|transfer|bank)\s*/i, "").trim();
      const nonCash = methods.filter((pm) => !isCashPaymentMethodRow(pm));

      if (stripped) {
        const suffixMatches = nonCash.filter((pm) => {
          const pmBank = String(pm.bank || "").trim().toLowerCase();
          return pmBank.length >= 2 && (pmBank === stripped || pmBank === lowerMetode);
        });
        if (suffixMatches.length === 1) return suffixMatches[0];
      }

      const tokenMatches = nonCash.filter((pm) => {
        const pmBank = String(pm.bank || "").trim().toLowerCase();
        return pmBank.length >= 2 && lowerMetode.includes(pmBank);
      });
      if (tokenMatches.length === 1) return tokenMatches[0];
    }
  }

  return null;
}

export function formatUnlinkedPaymentMethodLabel(raw?: {
  metode?: string | null;
  namaBank?: string | null;
}): string {
  const bank = raw?.namaBank && !isPaymentSchemeString(raw.namaBank) ? raw.namaBank.trim() : "";
  const metode = raw?.metode && !isPaymentSchemeString(raw.metode) ? raw.metode.trim() : "";

  if (isCashPaymentString(bank || metode)) {
    return "Tunai (Non-Master)";
  }
  if (bank) {
    return bank.toLowerCase().startsWith("transfer") ? bank : `Transfer ${bank}`;
  }
  if (metode) {
    return metode;
  }
  return "Belum Terhubung";
}

export interface PaymentMethodPresentationInput {
  id?: string | null;
  paymentMethodId?: string | null;
  payment_method_id?: string | null;
  snapshot?: unknown;
  paymentMethodSnapshot?: unknown;
  payment_method_snapshot?: unknown;
  metode?: unknown;
  metodePembayaran?: unknown;
  metodePembayaranMasuk?: unknown;
  metodePembayaranKeluar?: unknown;
  metodePencairan?: unknown;
  paymentMethod?: unknown;
  payment_method?: unknown;
  nama_metode?: unknown;
  bank?: unknown;
  namaBank?: unknown;
  bankUangMasuk?: unknown;
  bankUangKeluar?: unknown;
  namaRekening?: unknown;
  nama_rekening?: unknown;
  nomorRekening?: unknown;
  noRekening?: unknown;
  nomor_rekening?: unknown;
}

function cleanAccountDetailToken(value: unknown): string {
  if (isMissingPaymentToken(value)) return "";
  return String(value).trim().replace(/\s+/g, " ");
}

function pickFirstCleanToken(
  candidates: unknown[],
  cleaner: (v: unknown) => string = cleanPaymentDisplayToken
): string {
  for (const candidate of candidates) {
    const cleaned = cleaner(candidate);
    if (cleaned) return cleaned;
  }
  return "";
}

function resolveRawPresentationFields(
  input: string | null | undefined | PaymentMethodPresentationInput
): {
  metode: string;
  bank: string;
  namaRek: string;
  noRek: string;
} {
  if (input === null || input === undefined) {
    return { metode: "", bank: "", namaRek: "", noRek: "" };
  }
  if (typeof input !== "object") {
    return {
      metode: cleanPaymentDisplayToken(input),
      bank: "",
      namaRek: "",
      noRek: "",
    };
  }

  const snapObj = parseSnapshotObject(
    input.snapshot ?? input.paymentMethodSnapshot ?? input.payment_method_snapshot
  );

  const metode = pickFirstCleanToken([
    input.metode,
    input.metodePembayaran,
    input.metodePembayaranMasuk,
    input.metodePembayaranKeluar,
    input.paymentMethod,
    input.payment_method,
    input.nama_metode,
    snapObj?.nama_metode,
    input.metodePencairan,
  ]);
  const bank = pickFirstCleanToken([
    input.bank,
    input.namaBank,
    input.bankUangMasuk,
    input.bankUangKeluar,
    snapObj?.bank,
  ]);
  const namaRek = pickFirstCleanToken(
    [input.namaRekening, input.nama_rekening, snapObj?.nama_rekening],
    cleanAccountDetailToken
  );
  const noRek = pickFirstCleanToken(
    [input.nomorRekening, input.noRekening, input.nomor_rekening, snapObj?.nomor_rekening],
    cleanAccountDetailToken
  );

  return { metode, bank, namaRek, noRek };
}

/**
 * Pure canonical presentation formatter for payment methods across Finance UI.
 * Never mutates source objects and never invents a payment method when missing/scheme-only.
 */
export function formatPaymentMethodDisplayLabel(
  input: string | null | undefined | PaymentMethodPresentationInput,
  options?: { fallback?: string }
): string {
  const fallback = options?.fallback !== undefined ? options.fallback : "-";
  const { metode, bank } = resolveRawPresentationFields(input);

  if (!metode && !bank) {
    return fallback;
  }

  const isGenericTransferOnly = /^(transfer(?:[\s_]+bank)?|bank(?:[\s_]+transfer)?)$/i.test(metode);
  if (isCashPaymentString(metode) || ((!metode || isGenericTransferOnly) && isCashPaymentString(bank))) {
    return "Tunai";
  }

  const bankFromField = extractCanonicalBankDisplayName(bank);
  const bankFromMetode = extractCanonicalBankDisplayName(metode);
  const canonicalBank = bankFromField || bankFromMetode;

  if (canonicalBank) {
    return `Transfer ${canonicalBank}`;
  }

  if (bank) {
    if (/^transfer\s+/i.test(bank)) {
      const rest = bank.replace(/^transfer\s+(?:bank\s+)?/i, "").trim();
      return rest ? `Transfer ${rest}` : "Transfer Bank";
    }
    const cleanBank = bank.replace(/^bank\s+/i, "").trim();
    return cleanBank ? `Transfer ${cleanBank}` : "Transfer Bank";
  }

  if (isGenericTransferOnly) {
    return "Transfer Bank";
  }

  return metode || fallback;
}

/**
 * Standardized dropdown label for master payment methods without duplicating
 * "Tunai (Tunai)", "Cash (Tunai)", or "Transfer BCA (BCA - ...)".
 */
export function formatPaymentMethodDropdownLabel(pm: {
  id?: string | null;
  nama_metode?: string | null;
  bank?: string | null;
  nama_rekening?: string | null;
  nomor_rekening?: string | null;
  status?: string | null;
}): string {
  const methodLabel = formatPaymentMethodDisplayLabel(
    { nama_metode: pm.nama_metode, bank: pm.bank },
    { fallback: "" }
  );
  const base =
    methodLabel ||
    cleanPaymentDisplayToken(pm.nama_metode) ||
    cleanPaymentDisplayToken(pm.bank) ||
    String(pm.id || "-");

  const isInactive = String(pm.status || "").trim().toLowerCase() === "nonaktif";
  const inactiveSuffix = isInactive ? " (Nonaktif)" : "";

  if (base === "Tunai") {
    return `Tunai${inactiveSuffix}`;
  }

  const namaRek = cleanAccountDetailToken(pm.nama_rekening);
  const noRek = cleanAccountDetailToken(pm.nomor_rekening);

  const holderPart = namaRek ? ` — ${namaRek}` : "";
  const acctPart = noRek ? ` (${noRek})` : "";
  return `${base}${holderPart}${acctPart}${inactiveSuffix}`;
}

/**
 * Formats one payment channel (incoming or outgoing) into a compact human-readable string
 * using canonical method presentation and deduplicated account details.
 */
export function formatPaymentChannelText(
  input: PaymentMethodPresentationInput & { ignoreCounterPlaceholder?: boolean }
): string {
  const fields = resolveRawPresentationFields(input);
  let namaRek = fields.namaRek;
  if (
    input.ignoreCounterPlaceholder &&
    namaRek &&
    namaRek.toLowerCase() === "petugas loket samsat" &&
    !fields.noRek
  ) {
    namaRek = "";
  }

  const canonicalMethod = formatPaymentMethodDisplayLabel(
    { metode: fields.metode, bank: fields.bank },
    { fallback: "" }
  );

  if (!canonicalMethod && !fields.bank && !namaRek && !fields.noRek) {
    return "";
  }

  if (
    canonicalMethod === "Tunai" &&
    !fields.noRek &&
    (!namaRek || namaRek.toLowerCase() === "petugas loket samsat")
  ) {
    return "Tunai";
  }

  const parts: string[] = [];
  const pushUnique = (token: string) => {
    if (!token) return;
    const lower = token.toLowerCase();
    if (parts.some((p) => p.toLowerCase() === lower)) return;
    parts.push(token);
  };

  if (canonicalMethod) {
    pushUnique(canonicalMethod);
  }
  if (fields.bank && !isCashPaymentString(fields.bank)) {
    const bankLower = fields.bank.toLowerCase();
    const alreadyInMethod = canonicalMethod && canonicalMethod.toLowerCase().includes(bankLower);
    if (!alreadyInMethod) {
      pushUnique(fields.bank);
    }
  }
  if (namaRek) pushUnique(namaRek);
  if (fields.noRek) pushUnique(fields.noRek);

  return parts.join(" - ");
}

/**
 * Canonical high-level category for filtering/grouping in Profit Terpending & summaries.
 * Returns "" for missing/scheme values so callers never force unknown entries into Transfer BCA.
 */
export function getPaymentMethodFilterCategory(
  raw?: string | null | PaymentMethodPresentationInput
): "Tunai" | "Transfer Bank" | "" {
  const display = formatPaymentMethodDisplayLabel(raw, { fallback: "" });
  if (!display) return "";
  if (display === "Tunai") return "Tunai";
  return "Transfer Bank";
}

export function toWibDateYmd(dateStr?: string | null): string {
  if (!dateStr) return "";
  const s = String(dateStr).trim();
  if (!s || s === "-" || s === "—") return "";

  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) {
    const [d, m, y] = s.split("/");
    return `${y}-${m}-${d}`;
  }

  // Full ISO timestamp with timezone/Z -> shift into Asia/Jakarta (+07:00)
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s) && /(Z|[+-]\d{2}:?\d{2})$/i.test(s)) {
    const parsed = new Date(s);
    if (!Number.isNaN(parsed.getTime())) {
      const wibMs = parsed.getTime() + 7 * 60 * 60 * 1000;
      return new Date(wibMs).toISOString().slice(0, 10);
    }
  }

  const m = s.match(/^(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : "";
}

export function matchesWibDateRange(
  dateStr?: string | null,
  startDate?: string,
  endDate?: string
): boolean {
  if (!startDate && !endDate) return true;
  const target = toWibDateYmd(dateStr);
  if (!target) return false;
  if (startDate && target < startDate) return false;
  if (endDate && target > endDate) return false;
  return true;
}

export function normalizeProfitCategoryKey(
  pengRaw?: string | null,
  serviceId?: string | null
): string {
  const sid = String(serviceId || "").trim().toLowerCase();
  if (sid) {
    if (sid.includes("perp-5") || sid.includes("perp_5") || sid.includes("5-tahun") || sid === "svc-perp-5th") {
      return "perpanjangan-5-tahun";
    }
    if (sid.includes("bbn") || sid.includes("balik-nama")) return "balik-nama";
    if (sid.includes("mut-as") || sid.includes("mutasi-asal") || sid.includes("mut_as")) return "mutasi-asal";
    if (sid.includes("mut-ld") || sid.includes("mutasi-antar") || sid.includes("mut_ld")) return "mutasi-antar-daerah";
    if (sid.includes("tarik") || sid.includes("cabut")) return "tarik-berkas";
    if (sid.includes("dup") || sid.includes("duplikat")) return "duplikat-stnk";
    if (sid.includes("perp-1") || sid.includes("perp_1") || sid.includes("1-tahun") || sid === "svc-perp-1th") {
      return "perpanjangan-1-tahun";
    }
    if (sid === "lainnya" || sid === "svc-lainnya") return "lainnya";
  }

  const raw = String(pengRaw || "").trim().toLowerCase();
  if (!raw) return "lainnya";
  if (raw.includes("duplikat")) return "duplikat-stnk";
  if (raw.includes("tarik berkas") || raw.includes("cabut berkas") || raw.includes("tarik")) {
    return "tarik-berkas";
  }
  if (
    raw.includes("mutasi asal") ||
    raw.includes("antar samsat") ||
    raw === "mutasi as" ||
    raw.includes("mutasi as ") ||
    raw.endsWith("mutasi as")
  ) {
    return "mutasi-asal";
  }
  if (
    raw.includes("antar daerah") ||
    raw.includes("luar daerah") ||
    raw === "mutasi ld" ||
    raw.includes("mutasi ld ") ||
    raw.endsWith("mutasi ld") ||
    raw.includes("mutasi")
  ) {
    return "mutasi-antar-daerah";
  }
  if (raw.includes("balik nama") || raw.includes("bbn")) return "balik-nama";
  if (
    raw.includes("5 tahun") ||
    raw.includes("5 thn") ||
    raw.includes("lima tahun") ||
    raw.includes("ganti plat") ||
    raw.includes("ganti kaleng")
  ) {
    return "perpanjangan-5-tahun";
  }
  if (
    raw.includes("blokir") ||
    raw.includes("ganti warna") ||
    raw.includes("ubah bentuk") ||
    raw.includes("ganti mesin") ||
    raw.includes("cek fisik") ||
    raw === "lainnya"
  ) {
    return "lainnya";
  }
  if (
    raw.includes("1 tahun") ||
    raw.includes("1 thn") ||
    raw.includes("satu tahun") ||
    raw.includes("perpanjangan") ||
    raw.includes("pajak") ||
    raw.includes("stnk") ||
    raw.includes("tahunan")
  ) {
    return "perpanjangan-1-tahun";
  }
  return "lainnya";
}

/**
 * Extract active pending paymentRecords from an order payment payload while ignoring
 * voided records and superseded legacy initial placeholders (e.g. records[0] `pay-<ts>`
 * paired with a verified `pay-verif-<ts>` / "Verifikasi Pembayaran Awal" / same-documentId companion).
 * Preserves legitimate subsequent pending installments even with identical amounts.
 */
export function extractActivePendingPaymentRecords(payment: any): any[] {
  const records: any[] = Array.isArray(payment?.paymentRecords) ? payment.paymentRecords : [];
  if (records.length === 0) return [];

  let suppressIdx0 = false;
  if (records.length >= 2) {
    const rec0 = records[0];
    if (rec0 && !rec0.isVoid && !rec0.is_void) {
      const st0 = String(rec0.statusVerifikasi || rec0.status_verifikasi || "").trim().toUpperCase();
      const isPending0 =
        st0 === "MENUNGGU_VERIFIKASI" ||
        st0 === "MENUNGGU_BUKTI" ||
        st0 === "PENDING" ||
        st0 === "TERCATAT" ||
        (!st0 && payment?.isPaymentVerified === false);
      const nom0 = Math.round(Number(rec0.nominal || 0));
      if (isPending0 && nom0 > 0) {
        const doc0 = String(
          rec0.documentId || rec0.document_id || rec0.buktiPembayaran?.documentId || ""
        )
          .trim()
          .toUpperCase();
        suppressIdx0 = records.slice(1).some((r: any) => {
          if (!r || r.isVoid || r.is_void) return false;
          const st = String(r.statusVerifikasi || r.status_verifikasi || "").trim().toUpperCase();
          if (st !== "TERVERIFIKASI") return false;
          if (Math.round(Number(r.nominal || 0)) !== nom0) return false;
          const rid = String(r.payment_id || r.paymentId || r.id || "").trim();
          const rDoc = String(
            r.documentId || r.document_id || r.buktiPembayaran?.documentId || ""
          )
            .trim()
            .toUpperCase();
          const rCatatan = String(r.catatan || r.keterangan || "").trim();
          return (
            /^pay-verif-/i.test(rid) ||
            /verifikasi pembayaran awal/i.test(rCatatan) ||
            Boolean(doc0 && rDoc && doc0 === rDoc)
          );
        });
      }
    }
  }

  return records.filter((pr: any, idx: number) => {
    if (!pr || pr.isVoid || pr.is_void) return false;
    if (idx === 0 && suppressIdx0) return false;
    const st = String(pr.statusVerifikasi || pr.status_verifikasi || "").trim().toUpperCase();
    return (
      st === "MENUNGGU_VERIFIKASI" ||
      st === "MENUNGGU_BUKTI" ||
      st === "PENDING" ||
      st === "TERCATAT" ||
      (!st && payment?.isPaymentVerified === false)
    );
  });
}

/**
 * Shared canonical resolver for active pending payment verification amount.
 * Never counts cancelled rows or falls back to stale flags once verified money exists.
 */
export function resolvePendingPaymentAmount(params: {
  payment?: any;
  invoice?: any;
  verifiedPaid?: number;
  isCancelled?: boolean;
}): number {
  if (params.isCancelled) return 0;

  const { payment, invoice, verifiedPaid = 0 } = params;
  const hasCanonicalPending =
    invoice?.pendingPaid !== undefined && invoice?.pendingPaid !== null;
  if (hasCanonicalPending) {
    return Math.max(0, Number(invoice.pendingPaid) || 0);
  }

  const pendingRecords = extractActivePendingPaymentRecords(payment);
  const pendingFromRecords = pendingRecords.reduce(
    (sum: number, pr: any) => sum + (Number(pr.nominal) || 0),
    0
  );
  if (pendingFromRecords > 0) {
    return Math.max(0, pendingFromRecords);
  }

  if (
    verifiedPaid <= 0 &&
    payment?.tipePembayaran === "Bayar di Awal" &&
    payment?.isPaymentVerified === false
  ) {
    return Math.max(0, Number(payment.nominalDibayarAwal ?? payment.dibayar ?? 0) || 0);
  }

  return 0;
}
