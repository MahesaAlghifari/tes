/**
 * Canonical Document Slot & Phase Resolution Utilities
 * Shared across Customer Web, Backend Public/Order Services, BuatOrder, OrderTracking, and OrderHistory.
 */

export interface ParsedDocRequirement {
  key: string;
  rawId?: string;
  label: string;
  cleanName: string;
  isOptional: boolean;
}

export interface ResolvedOldDocumentSlot {
  key: string;
  label: string;
  isOptional: boolean;
  isExtra?: boolean;
  isAvailable: boolean;
  name: string;
  status: string;
  fileUrl?: string;
  documentId?: string;
  fileType: "pdf" | "image";
  fileSize?: string;
  uploadedAt?: string;
  uploadedBy?: string;
  source?: string;
}

export interface ResolvedNewDocumentItem {
  id: string;
  name: string;
  fileUrl: string;
  fileType: "pdf" | "image";
  fileSize?: string;
  uploadedAt: string;
  uploadedBy?: string;
  documentId?: string;
}

const DEFAULT_LABELS: Record<string, string> = {
  stnk: "STNK Asli",
  bpkb: "BPKB Asli",
  ktp: "KTP Pemilik Asli",
  cek_fisik: "Cek Fisik Kendaraan",
  surat_hilang: "Surat Keterangan Hilang Kepolisian",
  kwitansi: "Kwitansi Pembelian",
  pelepasan_hak: "Surat Pelepasan Hak",
  surat_kuasa: "Surat Kuasa Bermaterai",
  skkp: "SKKP (Surat Ketetapan Kewajiban Pembayaran)",
  lainnya: "Dokumen Tambahan (Surat Kuasa / Faktur / Lainnya)",
};

const LEGACY_DUMMY_BOOLEAN_KEYS = new Set([
  "stnkAsli",
  "bpkbAsli",
  "ktpAsli",
  "suratKuasa",
  "faktur",
]);

/**
 * Normalize any requirement label or snapshot slug into a canonical slot key.
 */
export function normalizeDocSlotKey(rawInput: string, fallbackIndex?: number): string {
  const trimmed = String(rawInput || "").trim();
  if (!trimmed) {
    return `doc_${fallbackIndex !== undefined ? fallbackIndex : "item"}`;
  }

  const lower = trimmed.toLowerCase();
  if (/ktp/.test(lower)) return "ktp";
  if (/stnk/.test(lower)) return "stnk";
  if (/bpkb/.test(lower)) return "bpkb";
  if (/cek.?fisik/.test(lower)) return "cek_fisik";
  if (/hilang|kepolisian/.test(lower)) return "surat_hilang";
  if (/kwitansi|kuitansi/.test(lower)) return "kwitansi";
  if (/pelepasan.?hak/.test(lower)) return "pelepasan_hak";
  if (/surat.?kuasa/.test(lower)) return "surat_kuasa";
  if (/skkp/.test(lower)) return "skkp";
  if (/lainnya|tambahan/.test(lower) && !/khusus/.test(lower)) return "lainnya";

  const baseSlug = lower
    .replace(/\+/g, "dan")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);

  return baseSlug || `doc_${fallbackIndex !== undefined ? fallbackIndex : "item"}`;
}

export function parseDocRequirementLabel(
  rawRequirement: string,
  index?: number
): ParsedDocRequirement {
  const trimmed = String(rawRequirement || "").trim();
  const isOptional = /\(jika ada\)/i.test(trimmed) || /opsional/i.test(trimmed);
  const cleanName = trimmed.replace(/\(jika ada\)/gi, "").replace(/opsional/gi, "").trim();
  const key = normalizeDocSlotKey(trimmed, index);
  return {
    key,
    label: trimmed || cleanName || `Dokumen ${index !== undefined ? index + 1 : ""}`.trim(),
    cleanName: cleanName || trimmed,
    isOptional,
  };
}

export function inferDocumentFileType(
  fileName?: string,
  explicitType?: string,
  mimeType?: string
): "pdf" | "image" {
  const typeLower = String(explicitType || "").toLowerCase();
  const mimeLower = String(mimeType || "").toLowerCase();
  const nameLower = String(fileName || "").toLowerCase();
  if (typeLower === "pdf" || mimeLower.includes("pdf") || nameLower.endsWith(".pdf")) {
    return "pdf";
  }
  return "image";
}

export function isClientDocAvailable(doc?: any): boolean {
  if (!doc || typeof doc !== "object") return false;
  const status = String(doc.status || "").trim();
  if (status === "Belum Tersedia" || status === "Belum Diunggah") {
    return Boolean(doc.fileUrl || doc.documentId);
  }
  return Boolean(doc.fileUrl || doc.documentId || doc.name);
}

/**
 * Find the matching entry inside `order.clientDocuments` for a canonical slot key or raw snapshot ID.
 */
export function resolveClientDocEntry(
  clientDocuments: Record<string, any> | undefined,
  canonicalKey: string,
  rawId?: string
): any {
  if (!clientDocuments || typeof clientDocuments !== "object") return undefined;

  if (clientDocuments[canonicalKey] && typeof clientDocuments[canonicalKey] === "object") {
    return clientDocuments[canonicalKey];
  }
  if (rawId && clientDocuments[rawId] && typeof clientDocuments[rawId] === "object") {
    return clientDocuments[rawId];
  }

  const lowerCanonical = canonicalKey.toLowerCase();
  for (const [k, v] of Object.entries(clientDocuments)) {
    if (!v || typeof v !== "object") continue;
    if (k.toLowerCase() === lowerCanonical || normalizeDocSlotKey(k) === canonicalKey) {
      return v;
    }
  }
  return undefined;
}

/**
 * Derive deduplicated document requirement slots from an order's snapshot, existing clientDocuments, or fallback.
 */
export function getCanonicalOrderDocumentRequirements(order?: any): ParsedDocRequirement[] {
  if (!order) return [];
  const usedKeys = new Set<string>();
  const ensureUniqueKey = (candidate: string, idx: number): string => {
    let finalKey = candidate;
    if (usedKeys.has(finalKey)) {
      finalKey = `${candidate}_${idx + 1}`;
    }
    usedKeys.add(finalKey);
    return finalKey;
  };

  if (
    order.serviceRequirementsSnapshot?.requirements &&
    Array.isArray(order.serviceRequirementsSnapshot.requirements) &&
    order.serviceRequirementsSnapshot.requirements.length > 0
  ) {
    return order.serviceRequirementsSnapshot.requirements.map((r: any, idx: number) => {
      const label = String(r?.label || r?.name || "Dokumen Persyaratan").trim();
      const rawId = r?.id || r?.key;
      const baseCanonical = normalizeDocSlotKey(label || String(rawId || ""), idx);
      const uniqueKey = ensureUniqueKey(baseCanonical, idx);
      const isOptional =
        r?.required === false || /\(jika ada\)/i.test(label) || /opsional/i.test(label);
      return {
        key: uniqueKey,
        rawId: rawId ? String(rawId) : undefined,
        label,
        cleanName: label.replace(/\(jika ada\)/gi, "").replace(/opsional/gi, "").trim() || label,
        isOptional,
      };
    });
  }

  if (order.clientDocuments && typeof order.clientDocuments === "object") {
    const validEntries = Object.entries(order.clientDocuments).filter(
      ([k, v]) => v && typeof v === "object" && !LEGACY_DUMMY_BOOLEAN_KEYS.has(k)
    );
    if (validEntries.length > 0) {
      return validEntries.map(([k, v]: [string, any], idx: number) => {
        const canonical = normalizeDocSlotKey(k, idx);
        const uniqueKey = ensureUniqueKey(canonical, idx);
        const label = DEFAULT_LABELS[canonical] || v?.label || v?.name || k.toUpperCase().replace(/_/g, " ");
        return {
          key: uniqueKey,
          rawId: k,
          label,
          cleanName: label,
          isOptional: Boolean(v?.isOptional ?? canonical === "lainnya"),
        };
      });
    }
  }

  return [
    { key: "ktp", label: "KTP asli + fotokopi (2 rangkap)", cleanName: "KTP Pemilik", isOptional: false },
    { key: "stnk", label: "STNK asli + fotokopi (2 rangkap)", cleanName: "STNK Asli", isOptional: false },
    { key: "bpkb", label: "BPKB asli / Surat Keterangan Leasing", cleanName: "BPKB Asli", isOptional: false },
  ];
}

function isBeforePhaseDocEntity(doc: any): boolean {
  if (!doc) return false;
  const metaPhase = String(doc.metadata?.phase || doc.phase || "").toUpperCase();
  const docType = String(doc.documentType || "").toUpperCase();
  if (metaPhase === "AFTER" || metaPhase === "OUTBOUND") return false;
  if (
    docType === "REKAP_AFTER" ||
    docType === "DOKUMEN_HASIL" ||
    docType === "BUKTI_PEMBAYARAN" ||
    docType === "SURAT_JALAN" ||
    docType === "PICKUP_PROOF" ||
    docType === "DELIVERY_PROOF"
  ) {
    return false;
  }
  if (metaPhase === "BEFORE" || metaPhase === "INBOUND") return true;
  // Unphased customer requirement uploads
  if (docType === "DOKUMEN_PERSYARATAN") return true;
  if (doc.metadata?.documentKey) return true;
  return false;
}

/**
 * Resolve ALL "Dokumen Lama" (BEFORE) items consistently from requirement slots,
 * clientDocuments, DB documents, and BEFORE rekapDocuments without duplicates.
 */
export function resolveOrderOldDocuments(
  order: any,
  attachedDocs: any[] = [],
  options?: { includeExtraLainnyaSlot?: boolean }
): ResolvedOldDocumentSlot[] {
  if (!order) return [];

  const requirements = getCanonicalOrderDocumentRequirements(order);
  const clientDocsObj = order.clientDocuments || {};
  const matchedDocIds = new Set<string>();
  const matchedUrls = new Set<string>();

  // Gather candidate BEFORE attachments from DB documents and order.rekapDocuments
  const beforePool: Array<{
    id: string;
    documentKey?: string;
    documentLabel?: string;
    name: string;
    fileUrl: string;
    fileType: "pdf" | "image";
    fileSize?: string;
    uploadedAt?: string;
    uploadedBy?: string;
    source?: string;
  }> = [];

  for (const d of attachedDocs || []) {
    if (!isBeforePhaseDocEntity(d)) continue;
    const id = String(d.id || "");
    const fileUrl = d.fileUrl || (id ? `/api/documents/${encodeURIComponent(id)}/preview` : "");
    beforePool.push({
      id,
      documentKey: d.metadata?.documentKey ? normalizeDocSlotKey(String(d.metadata.documentKey)) : undefined,
      documentLabel: d.metadata?.documentLabel,
      name: d.originalName || d.metadata?.customDocName || "Dokumen Pelanggan",
      fileUrl,
      fileType: inferDocumentFileType(d.originalName, undefined, d.mimeType),
      uploadedAt: d.createdAt,
      uploadedBy: d.uploadedBy,
      source: d.metadata?.source || (String(d.uploadedById || "") === "usr-public-web" ? "CUSTOMER_WEB" : "ADMIN"),
    });
  }

  for (const r of order.rekapDocuments || []) {
    if (String(r?.phase || "").toUpperCase() !== "BEFORE") continue;
    const id = String(r.documentId || r.id || "");
    if (id && beforePool.some((x) => x.id === id)) continue;
    const fileUrl = r.fileUrl || (id ? `/api/documents/${encodeURIComponent(id)}/preview` : "");
    beforePool.push({
      id,
      documentKey: r.documentKey ? normalizeDocSlotKey(String(r.documentKey)) : undefined,
      documentLabel: r.label,
      name: r.fileName || r.label || r.name || "Dokumen Pelanggan",
      fileUrl,
      fileType: inferDocumentFileType(r.label || r.name, r.fileType),
      uploadedAt: r.uploadedAt,
      uploadedBy: r.uploadedBy,
      source: r.source || "CUSTOMER_WEB",
    });
  }

  const slotList: ParsedDocRequirement[] = [...requirements];
  if (options?.includeExtraLainnyaSlot && !slotList.some((s) => s.key === "lainnya")) {
    slotList.push({
      key: "lainnya",
      label: DEFAULT_LABELS.lainnya,
      cleanName: "Dokumen Tambahan",
      isOptional: true,
    });
  }

  const results: ResolvedOldDocumentSlot[] = [];

  for (const req of slotList) {
    const entry = resolveClientDocEntry(clientDocsObj, req.key, req.rawId);
    let docId: string | undefined = entry?.documentId;
    let fileUrl: string | undefined = entry?.fileUrl;
    let name: string = entry?.name || "";
    let status: string = entry?.status || "Belum Diunggah";
    let fileType: "pdf" | "image" = inferDocumentFileType(name, entry?.fileType);
    let fileSize: string | undefined = entry?.fileSize;
    let uploadedAt: string | undefined = entry?.updatedAt || entry?.uploadedAt;
    let uploadedBy: string | undefined = entry?.uploadedBy;
    let source: string | undefined = entry?.source;

    if (docId) matchedDocIds.add(docId);
    if (fileUrl) matchedUrls.add(fileUrl);

    // If slot still empty, try matching explicitly tagged BEFORE attachments
    if (!isClientDocAvailable(entry)) {
      const taggedMatch = beforePool.find(
        (b) => (!b.id || !matchedDocIds.has(b.id)) && b.documentKey === req.key
      );
      if (taggedMatch) {
        docId = taggedMatch.id || docId;
        fileUrl = taggedMatch.fileUrl || fileUrl;
        name = taggedMatch.name;
        status = "Sudah Diunggah";
        fileType = taggedMatch.fileType;
        fileSize = taggedMatch.fileSize;
        uploadedAt = taggedMatch.uploadedAt;
        uploadedBy = taggedMatch.uploadedBy;
        source = taggedMatch.source || "CUSTOMER_WEB";
        if (docId) matchedDocIds.add(docId);
        if (fileUrl) matchedUrls.add(fileUrl);
      }
    }

    const available = Boolean(fileUrl || docId || (name && status !== "Belum Tersedia" && status !== "Belum Diunggah"));
    if (available && (status === "Belum Tersedia" || !status)) {
      status = "Sudah Diunggah";
    }
    if (!available) {
      status = "Belum Diunggah";
    }

    results.push({
      key: req.key,
      label: req.label,
      isOptional: req.isOptional,
      isAvailable: available,
      name: available ? name || req.cleanName : "",
      status,
      fileUrl,
      documentId: docId,
      fileType,
      fileSize,
      uploadedAt,
      uploadedBy,
      source,
    });
  }

  // Also include extra clientDocuments slots not in service requirements (e.g. skkp / lainnya already uploaded)
  for (const [rawKey, rawEntry] of Object.entries(clientDocsObj)) {
    if (!rawEntry || typeof rawEntry !== "object" || LEGACY_DUMMY_BOOLEAN_KEYS.has(rawKey)) continue;
    const entry = rawEntry as Record<string, any>;
    const canonical = normalizeDocSlotKey(rawKey);
    if (results.some((r) => r.key === canonical || r.key === rawKey)) continue;
    if (!isClientDocAvailable(entry)) continue;

    if (entry.documentId) matchedDocIds.add(String(entry.documentId));
    if (entry.fileUrl) matchedUrls.add(String(entry.fileUrl));

    results.push({
      key: canonical,
      label: DEFAULT_LABELS[canonical] || entry.label || rawKey.toUpperCase().replace(/_/g, " "),
      isOptional: true,
      isExtra: true,
      isAvailable: true,
      name: entry.name || rawKey,
      status: entry.status && entry.status !== "Belum Tersedia" ? entry.status : "Sudah Diunggah",
      fileUrl: entry.fileUrl,
      documentId: entry.documentId,
      fileType: inferDocumentFileType(entry.name, entry.fileType),
      fileSize: entry.fileSize,
      uploadedAt: entry.updatedAt || entry.uploadedAt,
      uploadedBy: entry.uploadedBy,
      source: entry.source,
    });
  }

  // Append any unslotted BEFORE attachments (e.g. customer uploaded extra files without slot tags)
  let unslottedIdx = 1;
  for (const att of beforePool) {
    if (att.id && matchedDocIds.has(att.id)) continue;
    if (att.fileUrl && matchedUrls.has(att.fileUrl)) continue;
    if (att.id) matchedDocIds.add(att.id);
    if (att.fileUrl) matchedUrls.add(att.fileUrl);

    results.push({
      key: `customer_extra_${att.id || unslottedIdx++}`,
      label: att.documentLabel || att.name || "Lampiran Tambahan Pelanggan",
      isOptional: true,
      isExtra: true,
      isAvailable: true,
      name: att.name,
      status: "Sudah Diunggah",
      fileUrl: att.fileUrl,
      documentId: att.id || undefined,
      fileType: att.fileType,
      fileSize: att.fileSize,
      uploadedAt: att.uploadedAt,
      uploadedBy: att.uploadedBy || "Customer Website",
      source: att.source || "CUSTOMER_WEB",
    });
  }

  return results;
}

/**
 * Strictly resolve ONLY "Dokumen Baru / Hasil Samsat" (AFTER phase).
 * Guarantees BEFORE / customer requirement uploads NEVER appear as Stage 5/6 Dokumen Baru.
 */
export function resolveOrderNewDocuments(
  order: any,
  attachedDocs: any[] = []
): ResolvedNewDocumentItem[] {
  if (!order) return [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const items: ResolvedNewDocumentItem[] = [];

  // 1. Order rekapDocuments strictly filtered to AFTER phase
  for (const rd of order.rekapDocuments || []) {
    const phase = String(rd?.phase || "").toUpperCase();
    const category = String(rd?.category || "").toLowerCase();
    if (phase === "BEFORE" || phase === "INBOUND") continue;
    if (phase !== "AFTER" && category !== "dokumen hasil") continue;

    const id = String(rd.documentId || rd.id || "");
    const name = String(rd.label || rd.name || "Dokumen Hasil Samsat").trim();
    if (id && seenIds.has(id)) continue;
    if (id) seenIds.add(id);
    seenNames.add(name.toLowerCase());

    items.push({
      id: id || `rekap-after-${items.length + 1}`,
      documentId: rd.documentId || (id.startsWith("DOC-") ? id : undefined),
      name,
      fileUrl: rd.fileUrl || (id.startsWith("DOC-") ? `/api/documents/${encodeURIComponent(id)}/preview` : ""),
      fileType: inferDocumentFileType(name, rd.fileType),
      fileSize: rd.fileSize,
      uploadedAt: rd.uploadedAt || new Date().toISOString(),
      uploadedBy: rd.uploadedBy || "Staff",
    });
  }

  // 2. order.uploadedDocs (explicit Stage 5 uploads)
  for (const ud of order.uploadedDocs || []) {
    const phase = String(ud?.phase || "").toUpperCase();
    if (phase === "BEFORE" || phase === "INBOUND") continue;
    const id = String(ud.documentId || ud.id || "");
    const name = String(ud.name || ud.label || "Dokumen Hasil Samsat").trim();
    if (id && seenIds.has(id)) continue;
    if (seenNames.has(name.toLowerCase()) && !id) continue;
    if (id) seenIds.add(id);
    seenNames.add(name.toLowerCase());

    items.push({
      id: id || `up-after-${items.length + 1}`,
      documentId: ud.documentId || (id.startsWith("DOC-") ? id : undefined),
      name,
      fileUrl: ud.fileUrl || (id.startsWith("DOC-") ? `/api/documents/${encodeURIComponent(id)}/preview` : ""),
      fileType: inferDocumentFileType(name, ud.fileType),
      fileSize: ud.fileSize,
      uploadedAt: ud.uploadedAt || new Date().toISOString(),
      uploadedBy: ud.uploadedBy || "Staff",
    });
  }

  // 3. DB attachedDocs strictly tagged as AFTER / REKAP_AFTER / DOKUMEN_HASIL
  for (const d of attachedDocs || []) {
    const metaPhase = String(d?.metadata?.phase || d?.phase || "").toUpperCase();
    const docType = String(d?.documentType || "").toUpperCase();
    const isAfter =
      metaPhase === "AFTER" ||
      metaPhase === "OUTBOUND" ||
      docType === "REKAP_AFTER" ||
      docType === "DOKUMEN_HASIL";
    if (!isAfter) continue;

    const id = String(d.id || "");
    if (id && seenIds.has(id)) continue;
    if (id) seenIds.add(id);

    const name = String(d.metadata?.customDocName || d.originalName || "Dokumen Hasil Samsat").trim();
    seenNames.add(name.toLowerCase());

    items.push({
      id,
      documentId: id,
      name,
      fileUrl: d.fileUrl || `/api/documents/${encodeURIComponent(id)}/preview`,
      fileType: inferDocumentFileType(d.originalName, undefined, d.mimeType),
      uploadedAt: d.createdAt || new Date().toISOString(),
      uploadedBy: d.uploadedBy || "Staff",
    });
  }

  // 4. Legacy string array fallback (updatedDocuments)
  for (const [idx, rawName] of (order.updatedDocuments || []).entries()) {
    const name = typeof rawName === "string" ? rawName.trim() : String(rawName?.name || "").trim();
    if (!name || seenNames.has(name.toLowerCase())) continue;
    seenNames.add(name.toLowerCase());
    items.push({
      id: `updoc-${idx}`,
      name,
      fileUrl: "",
      fileType: inferDocumentFileType(name),
      uploadedAt: new Date().toISOString(),
      uploadedBy: "Staff",
    });
  }

  return items;
}
