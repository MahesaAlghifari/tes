/**
 * Isolated Synthetic Dataset Builder for User Manual Screenshot Staging
 * Admin SUN89 — Biro Jasa Management System (Phase 3.6B)
 *
 * Safety & Determinism Invariants:
 * - Requires SUN89_STAGING_MODE === "1"
 * - Re-verifies DB_PATH, UPLOAD_DIR, and BACKUP_DIR resolve strictly outside
 *   PROJECT_ROOT and protected operational directories (`server/data`, `server/uploads`, `server/backups`).
 * - Zero copy/read of operational database (`server/data/database.sqlite`).
 * - Generates 100% fictional, non-PII, internally consistent records across:
 *   - Layer A: Baseline staging entities (employees, users, customers, vehicles, payment methods, master tariffs)
 *   - Layer B: Finance Scenarios FIN-SCN-01 through FIN-SCN-10
 *   - Layer C: Order Stages 1-8 + Archived + Cancelled + Messenger Hybrid + Dashboard + Management views
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { CONFIG } from "../config/env";
import { assertSafeStagingDbPath, getDb, runInTransaction } from "./db";
import { hashPassword } from "../utils/crypto";
import {
  recalculateKasKantorRunningBalances,
  recalculateKasMessengerRunningBalances,
} from "../services/cashLedgerCalculationService";

export interface StagingSyntheticPopulationSummary {
  dbPath: string;
  uploadDir: string;
  backupDir: string;
  employeesCount: number;
  usersCount: number;
  customersCount: number;
  customerAccountsCount: number;
  vehiclesCount: number;
  paymentMethodsCount: number;
  servicePricingOverridesCount: number;
  samsatTariffOverridesCount: number;
  ordersCount: number;
  invoicesCount: number;
  invoicePaymentsCount: number;
  kasKantorCount: number;
  pengeluaranCount: number;
  kasMessengerCount: number;
  reimbursementsCount: number;
  internalTransfersCount: number;
  messengerTasksCount: number;
  documentsCount: number;
  orderDocumentsCount: number;
  costRevisionsCount: number;
  auditLogsCount: number;
  notificationLogsCount: number;
  generatedFiles: string[];
}

function normalizeForCompare(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function resolveWithExistingAncestorRealpath(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  try {
    if (fs.existsSync(resolved)) {
      return fs.realpathSync(resolved);
    }
  } catch {
    // Fallback to ancestor walk below
  }

  const partsToAppend: string[] = [];
  let cursor = resolved;
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    partsToAppend.unshift(path.basename(cursor));
    cursor = parent;
  }

  try {
    const realBase = fs.existsSync(cursor) ? fs.realpathSync(cursor) : cursor;
    return path.resolve(realBase, ...partsToAppend);
  } catch {
    return resolved;
  }
}

function isPathInsideDir(candidatePath: string, directoryPath: string): boolean {
  const normCandidate = normalizeForCompare(candidatePath);
  const normDir = normalizeForCompare(directoryPath);
  const rel = path.relative(normDir, normCandidate);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function assertStagingTargetSafe(dbPath: string, uploadDir: string, backupDir: string): {
  resolvedDbPath: string;
  resolvedUploadDir: string;
  resolvedBackupDir: string;
} {
  if (process.env.SUN89_STAGING_MODE !== "1") {
    throw new Error("[FATAL STAGING GUARD] Synthetic dataset builder requires SUN89_STAGING_MODE=1.");
  }

  const resolvedDbPath = assertSafeStagingDbPath(dbPath);
  const resolvedUploadDir = resolveWithExistingAncestorRealpath(uploadDir);
  const resolvedBackupDir = resolveWithExistingAncestorRealpath(backupDir);
  const resolvedProjectRoot = resolveWithExistingAncestorRealpath(CONFIG.PROJECT_ROOT);

  const protectedDirs = [
    resolveWithExistingAncestorRealpath(path.resolve(CONFIG.PROJECT_ROOT, "server/data")),
    resolveWithExistingAncestorRealpath(path.resolve(CONFIG.PROJECT_ROOT, "server/uploads")),
    resolveWithExistingAncestorRealpath(path.resolve(CONFIG.PROJECT_ROOT, "server/backups")),
  ];

  const targets = [
    { label: "DB_PATH", value: resolvedDbPath },
    { label: "UPLOAD_DIR", value: resolvedUploadDir },
    { label: "BACKUP_DIR", value: resolvedBackupDir },
  ];

  for (const t of targets) {
    if (isPathInsideDir(t.value, resolvedProjectRoot)) {
      throw new Error(
        `[FATAL STAGING GUARD] ${t.label} ('${t.value}') must reside strictly outside PROJECT_ROOT ('${resolvedProjectRoot}').`
      );
    }
    for (const dir of protectedDirs) {
      if (isPathInsideDir(t.value, dir)) {
        throw new Error(
          `[FATAL STAGING GUARD] ${t.label} ('${t.value}') resolves inside protected operational directory '${dir}'.`
        );
      }
    }
  }

  return { resolvedDbPath, resolvedUploadDir, resolvedBackupDir };
}

// ─────────────────────────────────────────────────────────────────────────────
// Pure Node.js Watermarked Sample PNG & PDF Builders (Zero external native deps)
// ─────────────────────────────────────────────────────────────────────────────

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC32_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makePngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, crcInput, crcBuf]);
}

// Compact 3x5 uppercase glyph patterns for crisp watermark banners inside PNG images
const TINY_FONT_3X5: Record<string, string[]> = {
  A: ["010", "101", "111", "101", "101"],
  B: ["110", "101", "110", "101", "110"],
  C: ["011", "100", "100", "100", "011"],
  D: ["110", "101", "101", "101", "110"],
  E: ["111", "100", "110", "100", "111"],
  F: ["111", "100", "110", "100", "100"],
  G: ["011", "100", "101", "101", "011"],
  H: ["101", "101", "111", "101", "101"],
  I: ["111", "010", "010", "010", "111"],
  J: ["001", "001", "001", "101", "010"],
  K: ["101", "101", "110", "101", "101"],
  L: ["100", "100", "100", "100", "111"],
  M: ["101", "111", "111", "101", "101"],
  N: ["101", "111", "111", "111", "101"],
  O: ["010", "101", "101", "101", "010"],
  P: ["110", "101", "110", "100", "100"],
  Q: ["010", "101", "101", "111", "011"],
  R: ["110", "101", "110", "101", "101"],
  S: ["011", "100", "010", "001", "110"],
  T: ["111", "010", "010", "010", "010"],
  U: ["101", "101", "101", "101", "111"],
  V: ["101", "101", "101", "101", "010"],
  W: ["101", "101", "111", "111", "101"],
  X: ["101", "101", "010", "101", "101"],
  Y: ["101", "101", "010", "010", "010"],
  Z: ["111", "001", "010", "100", "111"],
  "0": ["111", "101", "101", "101", "111"],
  "1": ["010", "110", "010", "010", "111"],
  "2": ["110", "001", "010", "100", "111"],
  "3": ["110", "001", "010", "001", "110"],
  "4": ["101", "101", "111", "001", "001"],
  "5": ["111", "100", "110", "001", "110"],
  "6": ["011", "100", "111", "101", "111"],
  "7": ["111", "001", "010", "010", "010"],
  "8": ["111", "101", "111", "101", "111"],
  "9": ["111", "101", "111", "001", "110"],
  "-": ["000", "000", "111", "000", "000"],
  "/": ["001", "001", "010", "100", "100"],
  ".": ["000", "000", "000", "000", "010"],
  ":": ["000", "010", "000", "010", "000"],
  " ": ["000", "000", "000", "000", "000"],
};

function buildWatermarkedSamplePng(watermarkLabel: string, docLabel: string, refCode: string): Buffer {
  const width = 480;
  const height = 280;
  const stride = 1 + width * 4;
  const raw = Buffer.alloc(stride * height);

  const setPixel = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const off = y * stride + 1 + x * 4;
    raw[off] = r;
    raw[off + 1] = g;
    raw[off + 2] = b;
    raw[off + 3] = a;
  };

  const drawText = (text: string, startX: number, startY: number, scale: number, r: number, g: number, b: number) => {
    const upper = text.toUpperCase();
    let cursorX = startX;
    for (const ch of upper) {
      const glyph = TINY_FONT_3X5[ch] || TINY_FONT_3X5[" "];
      for (let gy = 0; gy < 5; gy++) {
        for (let gx = 0; gx < 3; gx++) {
          if (glyph[gy][gx] === "1") {
            for (let sy = 0; sy < scale; sy++) {
              for (let sx = 0; sx < scale; sx++) {
                setPixel(cursorX + gx * scale + sx, startY + gy * scale + sy, r, g, b);
              }
            }
          }
        }
      }
      cursorX += 4 * scale;
    }
  };

  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter type 0
    for (let x = 0; x < width; x++) {
      const isBorder = x < 8 || x >= width - 8 || y < 8 || y >= height - 8;
      const isTopBand = y >= 8 && y < 56;
      const isWatermarkBand = y >= 104 && y < 176;
      const isDiagonalStripe = ((x + y) % 36) < 4;

      if (isBorder) {
        setPixel(x, y, 220, 38, 38); // red sample border
      } else if (isTopBand) {
        setPixel(x, y, 241, 245, 249); // light slate header
      } else if (isWatermarkBand) {
        setPixel(x, y, 254, 242, 242); // soft red watermark ribbon
      } else if (isDiagonalStripe) {
        setPixel(x, y, 248, 250, 252);
      } else {
        setPixel(x, y, 255, 255, 255);
      }
    }
  }

  // Faux paper placeholder lines
  for (let row = 0; row < 3; row++) {
    const lineY = 200 + row * 20;
    const lineWidth = row === 2 ? 220 : 340;
    for (let x = 32; x < 32 + lineWidth; x++) {
      for (let t = 0; t < 4; t++) {
        setPixel(x, lineY + t, 203, 213, 225);
      }
    }
  }

  drawText(docLabel.slice(0, 34), 24, 22, 3, 15, 23, 42);
  drawText(watermarkLabel.slice(0, 24), 28, 126, 5, 185, 28, 28);
  drawText(`SUN89 STAGING FIKTIF - ${refCode}`.slice(0, 38), 24, 72, 2, 71, 85, 105);

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    signature,
    makePngChunk("IHDR", ihdr),
    makePngChunk("IDAT", idat),
    makePngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function buildWatermarkedSamplePdf(title: string, subtitle: string): Buffer {
  const escapePdfText = (s: string) => s.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
  const contentStream = [
    "BT",
    "/F1 20 Tf",
    "72 720 Td",
    `(${escapePdfText("CONTOH DOKUMEN / SAMPLE")}) Tj`,
    "/F1 13 Tf",
    "0 -32 Td",
    `(${escapePdfText(title)}) Tj`,
    "0 -22 Td",
    `(${escapePdfText(subtitle)}) Tj`,
    "0 -22 Td",
    `(${escapePdfText("DATA FIKTIF UNTUK STAGING USER MANUAL SUN89 - BUKAN DOKUMEN ASLI")}) Tj`,
    "ET",
  ].join("\n");

  const objs = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, "latin1")} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objs) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += obj;
  }
  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

function writeSampleDocumentFile(
  uploadDir: string,
  storageName: string,
  buffer: Buffer
): { storageName: string; sizeBytes: number; sha256: string } {
  fs.mkdirSync(uploadDir, { recursive: true });
  const target = path.resolve(uploadDir, storageName);
  if (!isPathInsideDir(target, uploadDir)) {
    throw new Error(`[FATAL STAGING GUARD] Refused sample file write outside uploadDir: ${target}`);
  }
  fs.writeFileSync(target, buffer);
  const sha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  return { storageName, sizeBytes: buffer.length, sha256 };
}

export function populateStagingSyntheticDataset(options: {
  dbPath: string;
  uploadDir: string;
  backupDir: string;
}): StagingSyntheticPopulationSummary {
  const { resolvedDbPath, resolvedUploadDir, resolvedBackupDir } = assertStagingTargetSafe(
    options.dbPath,
    options.uploadDir,
    options.backupDir
  );

  const activeDb = getDb({ targetPath: resolvedDbPath });
  const generatedFiles: string[] = [];

  // Write watermarked dummy PNG & PDF files ONLY into isolated staging uploadDir
  const dummyFileSpecs = [
    {
      id: "DOC-STG-KTP-01",
      storageName: "stg-sample-ktp-stnk.png",
      originalName: "CONTOH_DOKUMEN_KTP_STNK_SAMPLE.png",
      mimeType: "image/png",
      buffer: buildWatermarkedSamplePng("CONTOH DOKUMEN", "KTP & STNK SAMPLE", "ORD-1126-001"),
      documentType: "SYARAT_BEFORE",
      orderNo: "ORD-1126-001",
    },
    {
      id: "DOC-STG-BUKTI-01",
      storageName: "stg-sample-bukti-bayar-01.png",
      originalName: "CONTOH_STRUK_PEMBAYARAN_LUNAS_SAMPLE.png",
      mimeType: "image/png",
      buffer: buildWatermarkedSamplePng("CONTOH STRUK", "BUKTI BAYAR LUNAS", "ORD-1126-001"),
      documentType: "BUKTI_PEMBAYARAN",
      orderNo: "ORD-1126-001",
    },
    {
      id: "DOC-STG-BUKTI-02",
      storageName: "stg-sample-bukti-dp-02.png",
      originalName: "CONTOH_STRUK_DP_KURANG_BAYAR_SAMPLE.png",
      mimeType: "image/png",
      buffer: buildWatermarkedSamplePng("CONTOH STRUK", "BUKTI DP SEBAGIAN", "ORD-1126-002"),
      documentType: "BUKTI_PEMBAYARAN",
      orderNo: "ORD-1126-002",
    },
    {
      id: "DOC-STG-HASIL-01",
      storageName: "stg-sample-hasil-samsat.png",
      originalName: "CONTOH_DOKUMEN_HASIL_SAMSAT_SAMPLE.png",
      mimeType: "image/png",
      buffer: buildWatermarkedSamplePng("CONTOH DOKUMEN", "HASIL SAMSAT AFTER", "ORD-1126-001"),
      documentType: "DOKUMEN_HASIL",
      orderNo: "ORD-1126-001",
    },
    {
      id: "DOC-STG-STRUK-REIMB",
      storageName: "stg-sample-struk-kurir.png",
      originalName: "CONTOH_STRUK_BENSIN_KURIR_SAMPLE.png",
      mimeType: "image/png",
      buffer: buildWatermarkedSamplePng("CONTOH STRUK", "KLAIM BBM KURIR", "REIMB-DEMO-001"),
      documentType: "BUKTI_REIMBURSEMENT",
      orderNo: "ORD-1126-003",
    },
    {
      id: "DOC-STG-REFUND-11",
      storageName: "stg-sample-voucher-refund.png",
      originalName: "CONTOH_BUKTI_REFUND_CASHBACK_SAMPLE.png",
      mimeType: "image/png",
      buffer: buildWatermarkedSamplePng("CONTOH STRUK", "BUKTI REFUND SAMPLE", "ORD-1126-011"),
      documentType: "BUKTI_CASHBACK",
      orderNo: "ORD-1126-011",
    },
    {
      id: "DOC-STG-PDF-07",
      storageName: "stg-sample-berkas-syarat.pdf",
      originalName: "CONTOH_DOKUMEN_PERSYARATAN_SAMPLE.pdf",
      mimeType: "application/pdf",
      buffer: buildWatermarkedSamplePdf("Persyaratan Layanan Samsat (Demo)", "Order Referensi: ORD-1126-007"),
      documentType: "SYARAT_BEFORE",
      orderNo: "ORD-1126-007",
    },
  ];

  const writtenFilesMap = new Map<
    string,
    { id: string; storageName: string; originalName: string; mimeType: string; sizeBytes: number; sha256: string; documentType: string; orderNo: string }
  >();
  for (const spec of dummyFileSpecs) {
    const written = writeSampleDocumentFile(resolvedUploadDir, spec.storageName, spec.buffer);
    generatedFiles.push(path.join(resolvedUploadDir, written.storageName));
    writtenFilesMap.set(spec.id, {
      ...spec,
      sizeBytes: written.sizeBytes,
      sha256: written.sha256,
    });
  }

  return runInTransaction(() => {
    // 1. Clean volatile synthetic tables deterministically (keeps schema, services, 514 wilayah, 514 samsat_offices, estimation_templates, samsat_pricing, permissions)
    const cleanupTables = [
      "order_cost_revisions",
      "order_corrections",
      "document_tickets",
      "messenger_tasks",
      "order_documents",
      "order_status_history",
      "order_timeline_processes",
      "invoice_payments",
      "internal_transfers",
      "messenger_reimbursements",
      "kas_messenger",
      "pengeluaran",
      "kas_kantor",
      "laba_rugi_snapshots",
      "documents",
      "finance_invoices",
      "orders",
      "vehicles",
      "customer_accounts",
      "customers",
      "idempotency_keys",
      "audit_logs",
      "notification_logs",
      "samsat_operational_tariffs",
      "service_pricing_configs",
    ];
    for (const tbl of cleanupTables) {
      activeDb.prepare(`DELETE FROM ${tbl}`).run();
    }

    // Lookup canonical Samsat offices dynamically from seeded 514 table
    const findSamsat = (pattern: string, fallbackId: string, fallbackName: string): { id: string; name: string; wilayah: string } => {
      const row = activeDb
        .prepare("SELECT id, name, wilayah FROM samsat_offices WHERE id != '-' AND LOWER(name) LIKE ? LIMIT 1")
        .get(pattern.toLowerCase()) as { id: string; name: string; wilayah: string } | undefined;
      return row || { id: fallbackId, name: fallbackName, wilayah: fallbackName };
    };
    const samsatFirstFallback = (activeDb
      .prepare("SELECT id, name, wilayah FROM samsat_offices WHERE id != '-' ORDER BY id ASC LIMIT 1")
      .get() as { id: string; name: string; wilayah: string } | undefined) || {
      id: "SAMSAT-31.75",
      name: "Samsat Jakarta Timur",
      wilayah: "DKI Jakarta",
    };

    const samsatJaktim = findSamsat("%jakarta timur%", samsatFirstFallback.id, samsatFirstFallback.name);
    const samsatJaksel = findSamsat("%jakarta selatan%", samsatFirstFallback.id, samsatFirstFallback.name);
    const samsatBekasi = findSamsat("%kota bekasi%", samsatFirstFallback.id, samsatFirstFallback.name);
    const samsatBandung = findSamsat("%kota bandung%", samsatFirstFallback.id, samsatFirstFallback.name);

    // ─────────────────────────────────────────────────────────────────────────
    // LAYER A: Baseline Synthetic Identities, Customers, Vehicles & Master Data
    // ─────────────────────────────────────────────────────────────────────────

    // A1. Synthetic Employees & Users (explicit demo names, fictional NIK 0000..., synthetic .contoh.local emails)
    const stagingPassAdmin = hashPassword("admin123");
    const stagingPassFinance = hashPassword("finance123");
    const stagingPassMessenger = hashPassword("messenger123");
    const stagingPassCustomer = hashPassword("klien123");

    activeDb.prepare("DELETE FROM messengers").run();
    activeDb.prepare("DELETE FROM users").run();
    activeDb.prepare("DELETE FROM employees").run();

    const syntheticEmployees = [
      {
        id: "EMP-0001",
        nik: "0000000000000001",
        nama: "SVP Demo",
        hp: "081200000101",
        tglLahir: "1990-01-01",
        wilayah: "DKI Jakarta",
        alamat: "Jl. Contoh Merdeka No. 1, Jakarta Timur",
        jabatan: "SVP",
        gaji: 12000000,
        status: "TETAP",
        tglGabung: "2024-01-10",
        gender: "Laki-laki",
      },
      {
        id: "EMP-0002",
        nik: "0000000000000002",
        nama: "Admin Demo",
        hp: "081200000102",
        tglLahir: "1990-01-01",
        wilayah: "DKI Jakarta",
        alamat: "Jl. Contoh Merdeka No. 2, Jakarta Timur",
        jabatan: "ADMIN",
        gaji: 6500000,
        status: "TETAP",
        tglGabung: "2024-03-15",
        gender: "Laki-laki",
      },
      {
        id: "EMP-0003",
        nik: "0000000000000003",
        nama: "Finance Demo",
        hp: "081200000103",
        tglLahir: "1990-01-01",
        wilayah: "DKI Jakarta",
        alamat: "Jl. Contoh Merdeka No. 3, Jakarta Timur",
        jabatan: "FINANCE",
        gaji: 7500000,
        status: "TETAP",
        tglGabung: "2024-05-01",
        gender: "Perempuan",
      },
      {
        id: "EMP-0004",
        nik: "0000000000000004",
        nama: "Kurir Demo 01",
        hp: "081200000104",
        tglLahir: "1990-01-01",
        wilayah: "Jakarta Timur & Bekasi",
        alamat: "Jl. Contoh Merdeka No. 4, Jakarta Timur",
        jabatan: "MESSENGER",
        gaji: 5000000,
        status: "TETAP",
        tglGabung: "2024-06-01",
        gender: "Laki-laki",
      },
      {
        id: "EMP-0005",
        nik: "0000000000000005",
        nama: "Kurir Demo 02",
        hp: "081200000105",
        tglLahir: "1990-01-01",
        wilayah: "Jakarta Selatan & Depok",
        alamat: "Jl. Contoh Merdeka No. 5, Jakarta Selatan",
        jabatan: "MESSENGER",
        gaji: 5000000,
        status: "TETAP",
        tglGabung: "2024-08-01",
        gender: "Laki-laki",
      },
      {
        id: "EMP-0006",
        nik: "0000000000000006",
        nama: "Kurir Demo Cadangan",
        hp: "081200000106",
        tglLahir: "1990-01-01",
        wilayah: "Jakarta Barat & Tangerang",
        alamat: "Jl. Contoh Merdeka No. 6, Jakarta Barat",
        jabatan: "MESSENGER",
        gaji: 4800000,
        status: "TETAP",
        tglGabung: "2025-01-10",
        gender: "Laki-laki",
      },
    ];

    const insertEmp = activeDb.prepare(`
      INSERT INTO employees (
        id, nik_ktp, nama_lengkap, no_hp, tgl_lahir, wilayah, alamat_domisili, jabatan,
        gaji_pokok, status_karyawan, tanggal_bergabung, jenis_kelamin, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `);
    for (const e of syntheticEmployees) {
      insertEmp.run(e.id, e.nik, e.nama, e.hp, e.tglLahir, e.wilayah, e.alamat, e.jabatan, e.gaji, e.status, e.tglGabung, e.gender);
    }

    const syntheticUsers = [
      { id: 1, empId: "EMP-0001", email: "svp.demo@contoh.local", creds: stagingPassAdmin, nama: "SVP Demo", jabatan: "SVP", role: "administrator" },
      { id: 2, empId: "EMP-0002", email: "admin.demo@contoh.local", creds: stagingPassAdmin, nama: "Admin Demo", jabatan: "ADMIN", role: "admin" },
      { id: 3, empId: "EMP-0003", email: "finance.demo@contoh.local", creds: stagingPassFinance, nama: "Finance Demo", jabatan: "FINANCE", role: "finance" },
      { id: 4, empId: "EMP-0004", email: "kurir1.demo@contoh.local", creds: stagingPassMessenger, nama: "Kurir Demo 01", jabatan: "MESSENGER", role: "messenger" },
      { id: 5, empId: "EMP-0005", email: "kurir2.demo@contoh.local", creds: stagingPassMessenger, nama: "Kurir Demo 02", jabatan: "MESSENGER", role: "messenger" },
      { id: 6, empId: "EMP-0006", email: "messenger.demo@contoh.local", creds: stagingPassMessenger, nama: "Kurir Demo Cadangan", jabatan: "MESSENGER", role: "messenger" },
    ];
    const insertUser = activeDb.prepare(`
      INSERT INTO users (id, employee_id, email, password_hash, password_salt, nama, jabatan, role, status, last_login_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Aktif', '2026-11-19T08:30:00.000Z', datetime('now'), datetime('now'))
    `);
    for (const u of syntheticUsers) {
      insertUser.run(u.id, u.empId, u.email, u.creds.hash, u.creds.salt, u.nama, u.jabatan, u.role);
    }

    // Messengers profile links
    activeDb.prepare(`
      INSERT INTO messengers (id, employee_id, plat_motor_operasional, wilayah_tugas_utama, status_tugas, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `).run("MSG-0001", "EMP-0004", "B 9001 DEM", "Jakarta Timur & Bekasi", "ON_DUTY");
    activeDb.prepare(`
      INSERT INTO messengers (id, employee_id, plat_motor_operasional, wilayah_tugas_utama, status_tugas, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `).run("MSG-0002", "EMP-0005", "B 9002 DEM", "Jakarta Selatan & Depok", "STANDBY");
    activeDb.prepare(`
      INSERT INTO messengers (id, employee_id, plat_motor_operasional, wilayah_tugas_utama, status_tugas, created_at)
      VALUES (?, ?, ?, ?, ?, datetime('now'))
    `).run("MSG-0003", "EMP-0006", "B 9003 DEM", "Jakarta Barat & Tangerang", "STANDBY");

    // A2. Fictional Payment Methods (replaces specific bank/account seeds inside staging DB ONLY)
    activeDb.prepare("DELETE FROM payment_methods").run();
    const syntheticPaymentMethods = [
      { id: "pm-cash", nama: "Tunai (Kas Kantor)", bank: "Tunai", rekName: "", rekNo: "", status: "Aktif" },
      { id: "pm-contoh-a", nama: "Transfer Bank Contoh A", bank: "Bank Contoh A", rekName: "PT SUN89 Contoh", rekNo: "0000-1111-0001", status: "Aktif" },
      { id: "pm-contoh-b", nama: "Transfer Bank Contoh B", bank: "Bank Contoh B", rekName: "PT SUN89 Contoh", rekNo: "0000-2222-0002", status: "Aktif" },
      { id: "pm-contoh-nonaktif", nama: "Transfer Bank Contoh Lama", bank: "Bank Contoh C", rekName: "PT SUN89 Contoh", rekNo: "0000-3333-0003", status: "Nonaktif" },
    ];
    const insertPm = activeDb.prepare(`
      INSERT INTO payment_methods (id, nama_metode, bank, nama_rekening, nomor_rekening, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `);
    for (const pm of syntheticPaymentMethods) {
      insertPm.run(pm.id, pm.nama, pm.bank, pm.rekName, pm.rekNo, pm.status);
    }

    // Replace default notification recipient email with synthetic .contoh.local
    activeDb.prepare(`
      UPDATE notification_settings
      SET recipient_emails = ?, updated_by = 'SVP Demo', updated_at = datetime('now')
      WHERE id = 'global'
    `).run(JSON.stringify(["svp.demo@contoh.local", "admin.demo@contoh.local"]));

    // A3. Synthetic Customers & Web Customer Accounts (6 entities matching Finance scenario docs)
    const syntheticCustomers = [
      {
        id: "CUST-0001",
        tipe: "PERORANGAN",
        nama: "Budi Santoso",
        wa: "0812-0000-0001",
        email: "budi.santoso@contoh.local",
        prov: "DKI Jakarta",
        kota: "Kota Adm. Jakarta Timur",
        kec: "Matraman",
        kel: "Utan Kayu Selatan",
        rt: "001/002",
        no: "No. 10",
        patokan: "Contoh Alamat Pelanggan 01",
        detail: "Jl. Contoh Sejahtera No. 10, Matraman",
      },
      {
        id: "CUST-0002",
        tipe: "PERORANGAN",
        nama: "Siti Aminah",
        wa: "0812-0000-0002",
        email: "siti.aminah@contoh.local",
        prov: "DKI Jakarta",
        kota: "Kota Adm. Jakarta Selatan",
        kec: "Tebet",
        kel: "Tebet Barat",
        rt: "002/003",
        no: "No. 22",
        patokan: "Contoh Alamat Pelanggan 02",
        detail: "Jl. Contoh Melati No. 22, Tebet",
      },
      {
        id: "CUST-0003",
        tipe: "PERORANGAN",
        nama: "Andi Wijaya",
        wa: "0812-0000-0003",
        email: "andi.wijaya@contoh.local",
        prov: "Jawa Barat",
        kota: "Kota Depok",
        kec: "Beji",
        kel: "Kemiri Muka",
        rt: "003/004",
        no: "No. 35",
        patokan: "Contoh Alamat Pelanggan 03",
        detail: "Jl. Contoh Nusantara No. 35, Depok",
      },
      {
        id: "CUST-0004",
        tipe: "PERUSAHAAN_PT",
        nama: "PT Contoh Sejahtera",
        wa: "0812-0000-0004",
        email: "armada@contohsejahtera.local",
        prov: "DKI Jakarta",
        kota: "Kota Adm. Jakarta Pusat",
        kec: "Menteng",
        kel: "Kebon Sirih",
        rt: "004/005",
        no: "Gedung Contoh Lt. 2",
        patokan: "Seberang Taman Contoh",
        detail: "Jl. Contoh Korporat Kav. 88, Menteng",
      },
      {
        id: "CUST-0005",
        tipe: "PERORANGAN",
        nama: "Dewi Lestari",
        wa: "0812-0000-0005",
        email: "dewi.lestari@contoh.local",
        prov: "Jawa Barat",
        kota: "Kota Bekasi",
        kec: "Bekasi Selatan",
        kel: "Pekayon Jaya",
        rt: "005/006",
        no: "No. 12",
        patokan: "Contoh Alamat Pelanggan 05",
        detail: "Jl. Contoh Flamboyan No. 12, Bekasi",
      },
      {
        id: "CUST-0006",
        tipe: "PERORANGAN",
        nama: "Rudi Hartono",
        wa: "0812-0000-0006",
        email: "rudi.hartono@contoh.local",
        prov: "DKI Jakarta",
        kota: "Kota Adm. Jakarta Barat",
        kec: "Kebon Jeruk",
        kel: "Duri Kepa",
        rt: "006/007",
        no: "No. 77",
        patokan: "Contoh Alamat Pelanggan 06",
        detail: "Jl. Contoh Damai No. 77, Kebon Jeruk",
      },
    ];

    const insertCust = activeDb.prepare(`
      INSERT INTO customers (
        id, tipe_pelanggan, nama_lengkap, nomor_wa, email,
        provinsi, kota_kabupaten, kecamatan, desa_kelurahan, rt_rw, no_rumah, patokan, detail_alamat, link_google_maps,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `);
    for (const c of syntheticCustomers) {
      insertCust.run(
        c.id, c.tipe, c.nama, c.wa, c.email, c.prov, c.kota, c.kec, c.kel, c.rt, c.no, c.patokan, c.detail,
        "https://maps.contoh.local/?q=demo"
      );
    }

    const insertCustAcc = activeDb.prepare(`
      INSERT INTO customer_accounts (id, customer_id, email, password_hash, password_salt, status_akun, last_login_at, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
    `);
    insertCustAcc.run("ACCT-CUST-0001", "CUST-0001", "budi.santoso@contoh.local", stagingPassCustomer.hash, stagingPassCustomer.salt, "AKTIF", "2026-11-18T10:00:00.000Z");
    insertCustAcc.run("ACCT-CUST-0002", "CUST-0002", "siti.aminah@contoh.local", stagingPassCustomer.hash, stagingPassCustomer.salt, "AKTIF", "2026-11-17T14:20:00.000Z");

    // A4. Synthetic Vehicles
    const syntheticVehicles = [
      { id: "VEH-001", custId: "CUST-0001", nopol: "B 1234 XYZ", r4r2: "R4", merk: "Contoh Mobil A", model: "MPV Contoh 1.5", tahun: 2022, warna: "Hitam", owner: "Budi Santoso" },
      { id: "VEH-002", custId: "CUST-0002", nopol: "B 2345 ABC", r4r2: "R4", merk: "Contoh Mobil B", model: "SUV Contoh 2.0", tahun: 2021, warna: "Putih", owner: "Siti Aminah" },
      { id: "VEH-003", custId: "CUST-0003", nopol: "B 3456 DEF", r4r2: "R2", merk: "Contoh Motor A", model: "Matic Contoh 150", tahun: 2023, warna: "Merah", owner: "Andi Wijaya" },
      { id: "VEH-004", custId: "CUST-0004", nopol: "B 4567 GHI", r4r2: "R4", merk: "Contoh Mobil C", model: "Sedan Contoh 1.8", tahun: 2022, warna: "Silver", owner: "PT Contoh Sejahtera" },
      { id: "VEH-005", custId: "CUST-0005", nopol: "B 5678 JKL", r4r2: "R2", merk: "Contoh Motor B", model: "Sport Contoh 150", tahun: 2021, warna: "Biru", owner: "Dewi Lestari" },
      { id: "VEH-006", custId: "CUST-0006", nopol: "B 6789 MNO", r4r2: "R4", merk: "Contoh Mobil D", model: "Hatchback Contoh", tahun: 2020, warna: "Abu-abu", owner: "Rudi Hartono" },
      { id: "VEH-007", custId: "CUST-0001", nopol: "B 7890 PQR", r4r2: "R4", merk: "Contoh Mobil A", model: "MPV Contoh 1.5", tahun: 2021, warna: "Putih", owner: "Budi Santoso" },
      { id: "VEH-008", custId: "CUST-0002", nopol: "B 8901 STU", r4r2: "R2", merk: "Contoh Motor C", model: "Cub Contoh 125", tahun: 2022, warna: "Hitam", owner: "Siti Aminah" },
      { id: "VEH-009", custId: "CUST-0003", nopol: "B 9012 VWX", r4r2: "R4", merk: "Contoh Mobil E", model: "Crossover Contoh", tahun: 2023, warna: "Putih", owner: "Andi Wijaya" },
      { id: "VEH-010", custId: "CUST-0004", nopol: "B 1122 ZAA", r4r2: "R4", merk: "Contoh Niaga A", model: "Pickup Contoh", tahun: 2021, warna: "Putih", owner: "PT Contoh Sejahtera" },
      { id: "VEH-011", custId: "CUST-0005", nopol: "B 3344 ZBB", r4r2: "R4", merk: "Contoh Mobil B", model: "MPV Contoh 1.5", tahun: 2022, warna: "Silver", owner: "Dewi Lestari" },
      { id: "VEH-012", custId: "CUST-0006", nopol: "B 5566 ZCC", r4r2: "R4", merk: "Contoh Mobil A", model: "Sedan Contoh", tahun: 2022, warna: "Hitam", owner: "Rudi Hartono" },
      { id: "VEH-013", custId: "CUST-0001", nopol: "B 7788 ZDD", r4r2: "R2", merk: "Contoh Motor A", model: "Matic Contoh 125", tahun: 2023, warna: "Biru", owner: "Budi Santoso" },
      { id: "VEH-014", custId: "CUST-0002", nopol: "B 9900 ZEE", r4r2: "R4", merk: "Contoh Mobil F", model: "MPV Contoh", tahun: 2020, warna: "Abu-abu", owner: "Siti Aminah" },
      { id: "VEH-015", custId: "CUST-0003", nopol: "B 2211 ZFF", r4r2: "R2", merk: "Contoh Motor B", model: "Sport Contoh 150", tahun: 2022, warna: "Hitam", owner: "Andi Wijaya" },
      { id: "VEH-016", custId: "CUST-0001", nopol: "B 4433 ZGG", r4r2: "R4", merk: "Contoh Mobil C", model: "Sedan Contoh", tahun: 2021, warna: "Silver", owner: "Budi Santoso" },
    ];
    const insertVeh = activeDb.prepare(`
      INSERT INTO vehicles (id, customer_id, nopol, r4_r2, merk, model, tahun_pembuatan, warna, nomor_rangka, nomor_mesin, nama_pemilik_stnk)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    syntheticVehicles.forEach((v, idx) => {
      insertVeh.run(
        v.id, v.custId, v.nopol, v.r4r2, v.merk, v.model, v.tahun, v.warna,
        `MHKDEMO00000000${String(idx + 1).padStart(2, "0")}`,
        `1NRDEMO000000${String(idx + 1).padStart(2, "0")}`,
        v.owner
      );
    });

    // A5. Master Data Pricing Configurations & Per-Samsat Overrides (SS-034 & SS-035)
    const canonicalServices = activeDb.prepare("SELECT id, nama_layanan FROM services ORDER BY urutan ASC").all() as { id: string; nama_layanan: string }[];
    const insertSpc = activeDb.prepare(`
      INSERT INTO service_pricing_configs (id, service_id, service_name, samsat_id, wilayah, biaya_jasa, biaya_antar_jemput, data_json, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `);
    const sampleOfficesForPricing = [samsatJaktim, samsatJaksel];
    let servicePricingOverridesCount = 0;
    const baseServiceFees: Record<string, number> = {
      "svc-perp-1th": 250000,
      "svc-perp-5th": 500000,
      "svc-mut-asal": 800000,
      "svc-mut-antar": 1500000,
      "svc-balik-nama": 1200000,
      "svc-tarik-berkas": 600000,
      "svc-duplikat-stnk": 350000,
      "svc-lainnya": 300000,
    };
    for (const office of sampleOfficesForPricing) {
      for (const svc of canonicalServices) {
        const fee = baseServiceFees[svc.id] ?? 300000;
        const kurir = office.id === samsatJaksel.id ? 60000 : 50000;
        const cfgPayload = {
          id: `${svc.id}:${office.id}`,
          serviceId: svc.id,
          serviceName: svc.nama_layanan,
          samsatId: office.id,
          wilayah: office.wilayah,
          biayaJasa: fee,
          biayaJasaLengkap: fee,
          biayaJasaR4: fee,
          biayaJasaR2: Math.round(fee * 0.8),
          jasaLengkapEnabled: true,
          jasaR4Enabled: true,
          jasaR2Enabled: true,
          biayaAntarJemput: kurir,
          antarJemputEnabled: true,
          antarJemputMode: "Antar & Jemput",
          active: true,
        };
        insertSpc.run(
          cfgPayload.id, svc.id, svc.nama_layanan, office.id, office.wilayah, fee, kurir, JSON.stringify(cfgPayload)
        );
        servicePricingOverridesCount++;
      }
    }

    const samsatPricingItems = activeDb
      .prepare("SELECT id, biaya_dasar, biaya_dasar_r2 FROM samsat_pricing LIMIT 4")
      .all() as { id: string; biaya_dasar: number; biaya_dasar_r2?: number | null }[];
    const insertTariff = activeDb.prepare(`
      INSERT INTO samsat_operational_tariffs (
        id, samsat_id, pricing_item_id, tipe_kendaraan, nominal, is_active, created_by_employee_id, updated_by_employee_id, updated_at
      ) VALUES (?, ?, ?, ?, ?, 1, 'EMP-0002', 'EMP-0002', datetime('now'))
    `);
    let samsatTariffOverridesCount = 0;
    for (const item of samsatPricingItems) {
      const overrideNominalR4 = Math.max(25000, Number(item.biaya_dasar || 100000) + 15000);
      insertTariff.run(`tar-${samsatJaktim.id}-${item.id}`, samsatJaktim.id, item.id, "Mobil", overrideNominalR4);
      samsatTariffOverridesCount++;

      const overrideNominalR2 = Math.max(
        20000,
        Number(item.biaya_dasar_r2 ?? Math.round((item.biaya_dasar || 100000) * 0.7)) + 10000
      );
      insertTariff.run(`tar-${samsatJaktim.id}-${item.id}-r2`, samsatJaktim.id, item.id, "Motor", overrideNominalR2);
      samsatTariffOverridesCount++;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // LAYER B & C: Orders (Stages 1-8 + Archived + Cancelled), Invoices, Ledger
    // ─────────────────────────────────────────────────────────────────────────

    const insertDoc = activeDb.prepare(`
      INSERT INTO documents (
        id, order_no, invoice_id, document_type, original_name, storage_name,
        mime_type, size_bytes, sha256, uploaded_by, uploaded_by_id, uploaded_by_role,
        metadata_json, is_active, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);

    const insertOrder = activeDb.prepare(`
      INSERT INTO orders (
        order_no, customer, nomor_hp, layanan, nopol, current_step, current_stage_name,
        payment_status, total_biaya, is_archived, data_json, created_at, updated_at,
        service_id, tanggal_masuk_berkas, samsat_asal, samsat_tujuan, customer_id, vehicle_id,
        samsat_asal_id, samsat_tujuan_id, cashback_mitra, channel_order, created_by_employee_id,
        biaya_antar_jemput, biaya_jasa, nama_penerima_keluar, bank_uang_keluar, metode_pembayaran_keluar,
        alasan_pending, is_cost_verified, cost_completeness_status, cost_verified_at, cost_verified_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'LOKET_ADMIN', 'EMP-0002', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertInvoice = activeDb.prepare(`
      INSERT INTO finance_invoices (
        invoice_no, order_no, customer, layanan, status, total_tagihan, dibayar, sisa,
        data_json, created_at, updated_at, service_id, is_explicit_zero, customer_id,
        biaya_antar_jemput, biaya_jasa, nama_penerima_keluar, biaya_samsat, pendapatan_jasa,
        overpayment, settlement_condition, refund_status, cashback_nominal, cashback_status,
        profit_final, profit_status, alasan_pending, cost_verification_status, is_draft_estimate,
        cashback_completion_status, cashback_completed_at, cashback_completed_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertKasKantor = activeDb.prepare(`
      INSERT INTO kas_kantor (
        tanggal, keterangan, status, debit, kredit, saldo, penanggung_jawab, penanggung_jawab_employee_id,
        order_no, invoice_no, kategori, payment_method_id, payment_method_snapshot, created_at
      ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertPay = activeDb.prepare(`
      INSERT INTO invoice_payments (
        payment_id, invoice_no, order_no, nominal, metode_pembayaran, nama_bank, nomor_rekening,
        tanggal_bayar, document_id, kas_kantor_id, status_verifikasi, idempotency_key,
        verified_by, verified_by_employee_id, verified_at, catatan,
        metode_pembayaran_id, payment_method_snapshot, is_void, void_reason, voided_by, voided_at, reversal_kas_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const makeAddress = (cust: (typeof syntheticCustomers)[number]) => ({
      kota: cust.kota,
      kecamatan: cust.kec,
      kelurahan: cOr(cust.kel, "Contoh"),
      detail: cust.detail,
      rtRw: cust.rt,
      nomor: cust.no,
      landmark: cust.patokan,
      mapsUrl: "https://maps.contoh.local/?q=demo",
    });

    function cOr(val: string, fb: string) {
      return val || fb;
    }

    const bankContohASnapshot = JSON.stringify({
      id: "pm-contoh-a",
      nama_metode: "Transfer Bank Contoh A",
      bank: "Bank Contoh A",
      nama_rekening: "PT SUN89 Contoh",
      nomor_rekening: "0000-1111-0001",
    });

    const cashSnapshot = JSON.stringify({
      id: "pm-cash",
      nama_metode: "Tunai (Kas Kantor)",
      bank: "Tunai",
      nama_rekening: "",
      nomor_rekening: "",
    });

    // Opening Capital for FIN-SCN-07 (Kas Kantor MODAL_AWAL Rp 25.000.000)
    insertKasKantor.run(
      "2026-11-01",
      "Setoran Modal Awal Operasional Kas Kantor (Demo)",
      "Debit",
      25000000,
      0,
      "Finance Demo",
      "EMP-0003",
      null,
      null,
      "MODAL_AWAL",
      "pm-cash",
      cashSnapshot,
      "2026-11-01T08:00:00.000Z"
    );

    // Helper to create an order + linked invoice cleanly
    interface SeedScenarioOrderInput {
      orderNo: string;
      invoiceNo: string;
      tanggal: string;
      cust: (typeof syntheticCustomers)[number];
      veh: (typeof syntheticVehicles)[number];
      serviceId: string;
      layanan: string;
      samsatAsal: { id: string; name: string };
      samsatTujuan?: { id: string; name: string };
      step: number;
      stageName: string;
      isArchived?: number;
      isCancelled?: boolean;
      cancellationReason?: string;
      skema: "Bayar di Awal" | "Bayar di Akhir";
      pkb: number;
      swdkllj: number;
      biayaSamsat: number;
      biayaJasa: number;
      biayaAntarJemput: number;
      totalTagihan: number;
      dibayar: number;
      paymentStatusLabel: string;
      invoiceStatus: "PAID" | "PARTIAL" | "UNPAID" | "OVERPAID" | "CANCELLED";
      settlementCondition: string;
      refundStatus: string;
      cashbackNominal?: number;
      cashbackStatus?: string;
      cashbackCompletionStatus?: string;
      cashbackCompletedAt?: string;
      cashbackCompletedBy?: string;
      profitFinal: number;
      profitStatus: string;
      isCostVerified?: boolean;
      costCompletenessStatus?: "COMPLETE" | "PARTIAL_ESTIMATE" | "VERIFIED";
      costVerificationStatus?: string;
      isDraftEstimate?: boolean;
      isFinancialAnomaly?: boolean;
      financialAnomalyReason?: string;
      alasanPending?: string;
      assignedMessengerId?: string;
      assignedMessengerName?: string;
      samsatMessengerId?: string;
      samsatMessenger?: string;
      samsatStatus?: string;
      catatanKendala?: string;
      deliveryMessengerId?: string;
      messengerPengantar?: string;
      metodeLayanan?: "Antar Jemput" | "Datang Langsung";
      stage5Verified?: boolean;
      stage6Approved?: boolean;
      tandaTerima?: string;
      payoutHistory?: any[];
      refundedAmount?: number;
      remainingRefund?: number;
      extraJson?: Record<string, any>;
    }

    const scenarios: SeedScenarioOrderInput[] = [
      // FIN-SCN-01 — Fully Paid Order (Stage 8 Archived, Perpanjangan 1 Tahun)
      {
        orderNo: "ORD-1126-001",
        invoiceNo: "INV-1126-001",
        tanggal: "2026-11-10",
        cust: syntheticCustomers[0],
        veh: syntheticVehicles[0],
        serviceId: "svc-perp-1th",
        layanan: "Perpanjangan 1 Tahun",
        samsatAsal: samsatJaktim,
        step: 8,
        stageName: "Selesai (Arsip)",
        isArchived: 1,
        skema: "Bayar di Awal",
        pkb: 2307000,
        swdkllj: 143000,
        biayaSamsat: 2450000,
        biayaJasa: 250000,
        biayaAntarJemput: 50000,
        totalTagihan: 2750000,
        dibayar: 2750000,
        paymentStatusLabel: "Lunas",
        invoiceStatus: "PAID",
        settlementCondition: "BALANCED",
        refundStatus: "NONE",
        profitFinal: 250000,
        profitStatus: "REALIZED",
        isCostVerified: true,
        costCompletenessStatus: "VERIFIED",
        costVerificationStatus: "VERIFIED",
        stage5Verified: true,
        stage6Approved: true,
        assignedMessengerId: "EMP-0004",
        assignedMessengerName: "Kurir Demo 01",
        deliveryMessengerId: "EMP-0004",
        messengerPengantar: "Kurir Demo 01",
        tandaTerima: "TT-1126-001",
      },
      // FIN-SCN-02 — Underpayment (Stage 7 Pengantaran, Balik Nama, Ready for Pelunasan)
      {
        orderNo: "ORD-1126-002",
        invoiceNo: "INV-1126-002",
        tanggal: "2026-11-12",
        cust: syntheticCustomers[1],
        veh: syntheticVehicles[1],
        serviceId: "svc-balik-nama",
        layanan: "Balik Nama",
        samsatAsal: samsatJaksel,
        step: 7,
        stageName: "Pengantaran",
        isArchived: 0,
        skema: "Bayar di Awal",
        pkb: 2600000,
        swdkllj: 143000,
        biayaSamsat: 3250000,
        biayaJasa: 1200000,
        biayaAntarJemput: 50000,
        totalTagihan: 4500000,
        dibayar: 2000000,
        paymentStatusLabel: "Kurang Bayar",
        invoiceStatus: "PARTIAL",
        settlementCondition: "UNDERPAID",
        refundStatus: "NONE",
        profitFinal: 0,
        profitStatus: "PENDING",
        isCostVerified: true,
        costCompletenessStatus: "VERIFIED",
        costVerificationStatus: "VERIFIED",
        stage5Verified: true,
        stage6Approved: true,
        alasanPending: "Kurang bayar sisa pelunasan sebesar Rp 2.500.000",
        assignedMessengerId: "EMP-0004",
        assignedMessengerName: "Kurir Demo 01",
        deliveryMessengerId: "EMP-0004",
        messengerPengantar: "Kurir Demo 01",
        tandaTerima: "TT-1126-002",
        extraJson: {
          isDeliveryScheduled: true,
          tanggalPengantaran: "2026-11-19",
          deliveryStatus: "Terjadwal Antar",
          taskAcceptance: {
            "Pengantaran Dokumen": {
              status: "ACCEPTED",
              acceptedAt: "2026-11-18T15:00:00.000Z",
              courierId: "EMP-0004",
              courierName: "Kurir Demo 01",
              isLocked: true,
            },
          },
        },
      },
      // FIN-SCN-03 — Unpaid Order & Estimate Lock (Stage 4 Proses Samsat, Perpanjangan 5 Tahun)
      {
        orderNo: "ORD-1126-003",
        invoiceNo: "INV-1126-003",
        tanggal: "2026-11-14",
        cust: syntheticCustomers[2],
        veh: syntheticVehicles[2],
        serviceId: "svc-perp-5th",
        layanan: "Perpanjangan 5 Tahun",
        samsatAsal: samsatJaktim,
        step: 4,
        stageName: "Proses Samsat",
        isArchived: 0,
        skema: "Bayar di Akhir",
        pkb: 320000,
        swdkllj: 35000,
        biayaSamsat: 500000,
        biayaJasa: 300000,
        biayaAntarJemput: 50000,
        totalTagihan: 850000,
        dibayar: 0,
        paymentStatusLabel: "Belum Bayar",
        invoiceStatus: "UNPAID",
        settlementCondition: "UNDERPAID",
        refundStatus: "NONE",
        profitFinal: 0,
        profitStatus: "PENDING",
        isCostVerified: false,
        costCompletenessStatus: "PARTIAL_ESTIMATE",
        costVerificationStatus: "PENDING_VERIFICATION",
        isDraftEstimate: true,
        alasanPending: "Menunggu penetapan biaya final Samsat (Stage 4 berjalan)",
        samsatMessengerId: "EMP-0004",
        samsatMessenger: "Kurir Demo 01",
        samsatStatus: "Sedang Proses Samsat",
        tandaTerima: "TT-1126-003",
        extraJson: {
          isSamsatScheduled: true,
          tanggalProsesSamsat: "2026-11-19",
          deadlineAt: "2026-11-20T17:00:00.000Z",
          taskAcceptance: {
            "Proses Samsat": {
              status: "ACCEPTED",
              acceptedAt: "2026-11-18T09:00:00.000Z",
              courierId: "EMP-0004",
              courierName: "Kurir Demo 01",
              isLocked: true,
            },
          },
          samsatProcesses: [
            { id: "PRC-P5T-01", name: "Cek Fisik Kendaraan & Gesek Nomor Rangka/Mesin", category: "Layanan Standar", status: "Selesai", completedAt: "09:45", basePrice: 25000, actualCost: 25000, fromMasterConfig: true },
            { id: "PRC-P5T-02", name: "Pendaftaran Loket 5 Tahunan & Penetapan", category: "Layanan Standar", status: "Sedang Diproses", basePrice: 100000, fromMasterConfig: true },
            { id: "PRC-P5T-03", name: "Pembayaran Kasir Bank Samsat & PNBP", category: "Layanan Standar", status: "Belum Diproses", basePrice: 375000, fromMasterConfig: true },
          ],
        },
      },
      // FIN-SCN-04 (Part 1: Active Pending Overpayment Cashback) — Stage 7, Mutasi Antar Samsat
      {
        orderNo: "ORD-1126-004",
        invoiceNo: "INV-1126-004",
        tanggal: "2026-11-15",
        cust: syntheticCustomers[3],
        veh: syntheticVehicles[3],
        serviceId: "svc-mut-asal",
        layanan: "Mutasi Antar Samsat",
        samsatAsal: samsatJaktim,
        samsatTujuan: samsatJaksel,
        step: 7,
        stageName: "Pengantaran",
        isArchived: 0,
        skema: "Bayar di Awal",
        pkb: 2957000,
        swdkllj: 143000,
        biayaSamsat: 3800000,
        biayaJasa: 800000,
        biayaAntarJemput: 50000,
        totalTagihan: 4650000,
        dibayar: 5000000,
        paymentStatusLabel: "Kelebihan Bayar",
        invoiceStatus: "OVERPAID",
        settlementCondition: "OVERPAID",
        refundStatus: "PENDING",
        cashbackCompletionStatus: "PENDING",
        profitFinal: 850000,
        profitStatus: "REALIZED",
        isCostVerified: true,
        costCompletenessStatus: "VERIFIED",
        costVerificationStatus: "VERIFIED",
        stage5Verified: true,
        stage6Approved: true,
        alasanPending: "Kelebihan pembayaran DP awal sebesar Rp 350.000 siap dikembalikan",
        deliveryMessengerId: "EMP-0005",
        messengerPengantar: "Kurir Demo 02",
        tandaTerima: "TT-1126-004",
      },
      // FIN-SCN-05 — Cancelled Order with DP (Customer Refund)
      {
        orderNo: "ORD-1126-005",
        invoiceNo: "INV-1126-005",
        tanggal: "2026-11-15",
        cust: syntheticCustomers[4],
        veh: syntheticVehicles[4],
        serviceId: "svc-duplikat-stnk",
        layanan: "Duplikat STNK",
        samsatAsal: samsatBekasi,
        step: 2,
        stageName: "Dibatalkan",
        isArchived: 0,
        isCancelled: true,
        cancellationReason: "Konsumen menunda pengurusan berkas (Contoh Skenario Refund)",
        skema: "Bayar di Awal",
        pkb: 0,
        swdkllj: 0,
        biayaSamsat: 0,
        biayaJasa: 0,
        biayaAntarJemput: 0,
        totalTagihan: 0,
        dibayar: 500000,
        paymentStatusLabel: "Dibatalkan",
        invoiceStatus: "CANCELLED",
        settlementCondition: "OVERPAID",
        refundStatus: "PENDING",
        cashbackCompletionStatus: "PENDING",
        profitFinal: 0,
        profitStatus: "PENDING",
        isCostVerified: true,
        costCompletenessStatus: "VERIFIED",
        costVerificationStatus: "VERIFIED",
        alasanPending: "Order dibatalkan setelah DP Rp 500.000 diterima (Refund Pending)",
        refundedAmount: 0,
        remainingRefund: 500000,
        tandaTerima: "TT-1126-005",
      },
      // FIN-SCN-06 — Cost Anomaly (S > T) at Stage 5 Verifikasi Ulang -> Profit Terpending
      {
        orderNo: "ORD-1126-006",
        invoiceNo: "INV-1126-006",
        tanggal: "2026-11-16",
        cust: syntheticCustomers[5],
        veh: syntheticVehicles[5],
        serviceId: "svc-mut-antar",
        layanan: "Mutasi Luar Daerah",
        samsatAsal: samsatBekasi,
        samsatTujuan: samsatBandung,
        step: 5,
        stageName: "Verifikasi Ulang",
        isArchived: 0,
        skema: "Bayar di Awal",
        pkb: 2450000,
        swdkllj: 143000,
        biayaSamsat: 3200000,
        biayaJasa: 1500000,
        biayaAntarJemput: 50000,
        totalTagihan: 3000000,
        dibayar: 3000000,
        paymentStatusLabel: "Lunas",
        invoiceStatus: "PAID",
        settlementCondition: "PENDING_FINALIZATION",
        refundStatus: "NONE",
        profitFinal: 0,
        profitStatus: "HOLD_ANOMALY",
        isCostVerified: true,
        costCompletenessStatus: "COMPLETE",
        costVerificationStatus: "VERIFIED",
        isFinancialAnomaly: true,
        financialAnomalyReason: "Anomali Biaya (S > T): Biaya aktual Samsat Rp 3.200.000 melebihi tagihan awal Rp 3.000.000",
        alasanPending: "Anomali Biaya S > T (Tahap 5 Verifikasi Ulang — Melebihi Harga Dasar)",
        tandaTerima: "TT-1126-006",
        extraJson: {
          finalPkb: 2650000,
          finalSwdkllj: 143000,
          finalMutasiKeluar: 407000,
          finalCost: 3200000,
          samsatProcesses: [
            { id: "PRC-MUT-01", name: "Cek Fisik Bantuan & Pengambilan Arsip Induk", category: "Mutasi Keluar", status: "Selesai", completedAt: "10:15", basePrice: 120000, actualCost: 120000 },
            { id: "PRC-MUT-02", name: "Penerbitan Fiskal & Cabut Berkas Luar Daerah", category: "Mutasi Keluar", status: "Selesai", completedAt: "14:20", basePrice: 180000, actualCost: 380000 },
          ],
        },
      },
      // Stage 1 — Verifikasi (Tarik Berkas, menunggu verifikasi DP)
      {
        orderNo: "ORD-1126-007",
        invoiceNo: "INV-1126-007",
        tanggal: "2026-11-18",
        cust: syntheticCustomers[0],
        veh: syntheticVehicles[6],
        serviceId: "svc-tarik-berkas",
        layanan: "Tarik Berkas",
        samsatAsal: samsatJaktim,
        step: 1,
        stageName: "Verifikasi",
        isArchived: 0,
        skema: "Bayar di Awal",
        pkb: 0,
        swdkllj: 0,
        biayaSamsat: 150000,
        biayaJasa: 600000,
        biayaAntarJemput: 50000,
        totalTagihan: 800000,
        dibayar: 0,
        paymentStatusLabel: "Belum Lunas",
        invoiceStatus: "UNPAID",
        settlementCondition: "PENDING_FINALIZATION",
        refundStatus: "NONE",
        profitFinal: 0,
        profitStatus: "PENDING",
        isCostVerified: false,
        costCompletenessStatus: "PARTIAL_ESTIMATE",
        costVerificationStatus: "PENDING_VERIFICATION",
        isDraftEstimate: true,
        tandaTerima: "TT-1126-007",
      },
      // Stage 2 — Penjadwalan (Unassigned Pickup Candidate for Messenger Task Assign & Open Pool)
      {
        orderNo: "ORD-1126-008",
        invoiceNo: "INV-1126-008",
        tanggal: "2026-11-18",
        cust: syntheticCustomers[1],
        veh: syntheticVehicles[7],
        serviceId: "svc-perp-1th",
        layanan: "Perpanjangan 1 Tahun",
        samsatAsal: samsatJaksel,
        step: 2,
        stageName: "Penjadwalan",
        isArchived: 0,
        skema: "Bayar di Akhir",
        pkb: 280000,
        swdkllj: 35000,
        biayaSamsat: 315000,
        biayaJasa: 200000,
        biayaAntarJemput: 50000,
        totalTagihan: 565000,
        dibayar: 0,
        paymentStatusLabel: "Belum Bayar",
        invoiceStatus: "UNPAID",
        settlementCondition: "PENDING_FINALIZATION",
        refundStatus: "NONE",
        profitFinal: 0,
        profitStatus: "PENDING",
        isCostVerified: true,
        costCompletenessStatus: "COMPLETE",
        costVerificationStatus: "VERIFIED",
        metodeLayanan: "Antar Jemput",
        tandaTerima: "TT-1126-008",
      },
      // FIN-SCN-09 — Stage 6 Supervisi + Cashback Voided by SVP
      {
        orderNo: "ORD-1126-009",
        invoiceNo: "INV-1126-009",
        tanggal: "2026-11-13",
        cust: syntheticCustomers[2],
        veh: syntheticVehicles[8],
        serviceId: "svc-lainnya",
        layanan: "Lainnya",
        samsatAsal: samsatJaktim,
        step: 6,
        stageName: "Supervisi",
        isArchived: 0,
        skema: "Bayar di Awal",
        pkb: 1450000,
        swdkllj: 143000,
        biayaSamsat: 1650000,
        biayaJasa: 300000,
        biayaAntarJemput: 50000,
        totalTagihan: 2000000,
        dibayar: 2250000,
        paymentStatusLabel: "Kelebihan Bayar",
        invoiceStatus: "OVERPAID",
        settlementCondition: "OVERPAID",
        refundStatus: "PENDING",
        cashbackNominal: 0,
        cashbackCompletionStatus: "PENDING",
        profitFinal: 350000,
        profitStatus: "PENDING",
        isCostVerified: true,
        costCompletenessStatus: "VERIFIED",
        costVerificationStatus: "VERIFIED",
        stage5Verified: true,
        stage6Approved: false,
        alasanPending: "Refund kelebihan bayar Rp 250.000 menunggu approval Stage 6 pasca Void SVP",
        tandaTerima: "TT-1126-009",
      },
      // Stage 3 — Verifikasi Dokumen (Assigned to Kurir Demo 02)
      {
        orderNo: "ORD-1126-010",
        invoiceNo: "INV-1126-010",
        tanggal: "2026-11-17",
        cust: syntheticCustomers[3],
        veh: syntheticVehicles[9],
        serviceId: "svc-perp-5th",
        layanan: "Perpanjangan 5 Tahun",
        samsatAsal: samsatJaktim,
        step: 3,
        stageName: "Verifikasi Dokumen",
        isArchived: 0,
        skema: "Bayar di Awal",
        pkb: 1850000,
        swdkllj: 143000,
        biayaSamsat: 2300000,
        biayaJasa: 500000,
        biayaAntarJemput: 50000,
        totalTagihan: 2850000,
        dibayar: 1500000,
        paymentStatusLabel: "Kurang Bayar",
        invoiceStatus: "PARTIAL",
        settlementCondition: "UNDERPAID",
        refundStatus: "NONE",
        profitFinal: 0,
        profitStatus: "PENDING",
        isCostVerified: true,
        costCompletenessStatus: "COMPLETE",
        costVerificationStatus: "VERIFIED",
        assignedMessengerId: "EMP-0005",
        assignedMessengerName: "Kurir Demo 02",
        tandaTerima: "TT-1126-010",
      },
      // FIN-SCN-04 (Part 2: Completed Riwayat Cashback + Voucher Refund A5)
      {
        orderNo: "ORD-1126-011",
        invoiceNo: "INV-1126-011",
        tanggal: "2026-11-08",
        cust: syntheticCustomers[4],
        veh: syntheticVehicles[10],
        serviceId: "svc-mut-asal",
        layanan: "Mutasi Antar Samsat",
        samsatAsal: samsatJaksel,
        samsatTujuan: samsatJaktim,
        step: 8,
        stageName: "Selesai (Arsip)",
        isArchived: 1,
        skema: "Bayar di Awal",
        pkb: 2100000,
        swdkllj: 143000,
        biayaSamsat: 2950000,
        biayaJasa: 800000,
        biayaAntarJemput: 50000,
        totalTagihan: 3800000,
        dibayar: 4000000,
        paymentStatusLabel: "Lunas",
        invoiceStatus: "OVERPAID",
        settlementCondition: "OVERPAID",
        refundStatus: "PROCESSED",
        cashbackCompletionStatus: "COMPLETED",
        cashbackCompletedAt: "2026-11-11T15:00:00.000Z",
        cashbackCompletedBy: "Finance Demo",
        refundedAmount: 200000,
        remainingRefund: 0,
        profitFinal: 850000,
        profitStatus: "REALIZED",
        isCostVerified: true,
        costCompletenessStatus: "VERIFIED",
        costVerificationStatus: "VERIFIED",
        stage5Verified: true,
        stage6Approved: true,
        tandaTerima: "TT-1126-011",
      },
      // Messenger Active Assigned Pickup (Stage 2, Kurir Demo 01)
      {
        orderNo: "ORD-1126-012",
        invoiceNo: "INV-1126-012",
        tanggal: "2026-11-18",
        cust: syntheticCustomers[5],
        veh: syntheticVehicles[11],
        serviceId: "svc-balik-nama",
        layanan: "Balik Nama",
        samsatAsal: samsatJaktim,
        step: 2,
        stageName: "Penjadwalan",
        isArchived: 0,
        skema: "Bayar di Awal",
        pkb: 1900000,
        swdkllj: 143000,
        biayaSamsat: 2600000,
        biayaJasa: 1200000,
        biayaAntarJemput: 50000,
        totalTagihan: 3850000,
        dibayar: 1500000,
        paymentStatusLabel: "Kurang Bayar",
        invoiceStatus: "PARTIAL",
        settlementCondition: "UNDERPAID",
        refundStatus: "NONE",
        profitFinal: 0,
        profitStatus: "PENDING",
        isCostVerified: true,
        costCompletenessStatus: "COMPLETE",
        costVerificationStatus: "VERIFIED",
        assignedMessengerId: "EMP-0004",
        assignedMessengerName: "Kurir Demo 01",
        tandaTerima: "TT-1126-012",
        extraJson: {
          isScheduled: true,
          tanggalJemput: "2026-11-19",
          messengerTaskStatus: "Sedang Dijemput",
          taskAcceptance: {
            "Jemput Dokumen": {
              status: "ACCEPTED",
              acceptedAt: "2026-11-19T08:15:00.000Z",
              courierId: "EMP-0004",
              courierName: "Kurir Demo 01",
              isLocked: true,
            },
          },
        },
      },
      // Stage 4 Terkendala — For "Pulihkan Kendala" & Messenger Task Warning Badge
      {
        orderNo: "ORD-1126-013",
        invoiceNo: "INV-1126-013",
        tanggal: "2026-11-16",
        cust: syntheticCustomers[0],
        veh: syntheticVehicles[12],
        serviceId: "svc-perp-1th",
        layanan: "Perpanjangan 1 Tahun",
        samsatAsal: samsatBekasi,
        step: 4,
        stageName: "Proses Samsat",
        isArchived: 0,
        skema: "Bayar di Akhir",
        pkb: 290000,
        swdkllj: 35000,
        biayaSamsat: 325000,
        biayaJasa: 200000,
        biayaAntarJemput: 50000,
        totalTagihan: 575000,
        dibayar: 0,
        paymentStatusLabel: "Belum Bayar",
        invoiceStatus: "UNPAID",
        settlementCondition: "PENDING_FINALIZATION",
        refundStatus: "NONE",
        profitFinal: 0,
        profitStatus: "PENDING",
        isCostVerified: false,
        costCompletenessStatus: "PARTIAL_ESTIMATE",
        costVerificationStatus: "PENDING_VERIFICATION",
        isDraftEstimate: true,
        samsatMessengerId: "EMP-0005",
        samsatMessenger: "Kurir Demo 02",
        samsatStatus: "Terkendala",
        catatanKendala: "Loket cek fisik Samsat sedang pemeliharaan antrean (Contoh Kendala)",
        tandaTerima: "TT-1126-013",
      },
      // Stage 8 Active (Non-Archived "Dokumen Telah Diterima") — Ready for Archive Modal (SS-015)
      {
        orderNo: "ORD-1126-014",
        invoiceNo: "INV-1126-014",
        tanggal: "2026-11-11",
        cust: syntheticCustomers[1],
        veh: syntheticVehicles[13],
        serviceId: "svc-perp-1th",
        layanan: "Perpanjangan 1 Tahun",
        samsatAsal: samsatJaktim,
        step: 8,
        stageName: "Dokumen Telah Diterima",
        isArchived: 0,
        skema: "Bayar di Awal",
        pkb: 1450000,
        swdkllj: 143000,
        biayaSamsat: 1593000,
        biayaJasa: 250000,
        biayaAntarJemput: 50000,
        totalTagihan: 1893000,
        dibayar: 1893000,
        paymentStatusLabel: "Lunas",
        invoiceStatus: "PAID",
        settlementCondition: "BALANCED",
        refundStatus: "NONE",
        profitFinal: 250000,
        profitStatus: "REALIZED",
        isCostVerified: true,
        costCompletenessStatus: "VERIFIED",
        costVerificationStatus: "VERIFIED",
        stage5Verified: true,
        stage6Approved: true,
        assignedMessengerId: "EMP-0004",
        assignedMessengerName: "Kurir Demo 01",
        deliveryMessengerId: "EMP-0004",
        messengerPengantar: "Kurir Demo 01",
        tandaTerima: "TT-1126-014",
        extraJson: {
          isReceived: true,
          tanggalDiterima: "2026-11-18",
          receiverName: "Siti Aminah",
        },
      },
      // Messenger Direct Assignment Pending Confirmation (SS-017 Direct Assignment Card for Kurir Demo 01)
      {
        orderNo: "ORD-1126-015",
        invoiceNo: "INV-1126-015",
        tanggal: "2026-11-19",
        cust: syntheticCustomers[2],
        veh: syntheticVehicles[14],
        serviceId: "svc-perp-1th",
        layanan: "Perpanjangan 1 Tahun",
        samsatAsal: samsatJaktim,
        step: 2,
        stageName: "Penjadwalan",
        isArchived: 0,
        skema: "Bayar di Akhir",
        pkb: 295000,
        swdkllj: 35000,
        biayaSamsat: 330000,
        biayaJasa: 200000,
        biayaAntarJemput: 50000,
        totalTagihan: 580000,
        dibayar: 0,
        paymentStatusLabel: "Belum Bayar",
        invoiceStatus: "UNPAID",
        settlementCondition: "PENDING_FINALIZATION",
        refundStatus: "NONE",
        profitFinal: 0,
        profitStatus: "PENDING",
        isCostVerified: true,
        costCompletenessStatus: "COMPLETE",
        costVerificationStatus: "VERIFIED",
        assignedMessengerId: "EMP-0004",
        assignedMessengerName: "Kurir Demo 01",
        tandaTerima: "TT-1126-015",
        extraJson: {
          isScheduled: true,
          tanggalJemput: "2026-11-19",
          messengerTaskStatus: "Belum Diambil",
          taskAcceptance: {
            "Jemput Dokumen": {
              status: "PENDING",
              courierId: "EMP-0004",
              courierName: "Kurir Demo 01",
              isLocked: false,
            },
          },
        },
      },
      // Messenger Stage 7 Completed Delivery (for SS-038 Tugas Selesai KPI on Kurir Demo 01)
      {
        orderNo: "ORD-1126-016",
        invoiceNo: "INV-1126-016",
        tanggal: "2026-11-11",
        cust: syntheticCustomers[0],
        veh: syntheticVehicles[15],
        serviceId: "svc-perp-1th",
        layanan: "Perpanjangan 1 Tahun",
        samsatAsal: samsatJaktim,
        step: 7,
        stageName: "Pengantaran",
        isArchived: 0,
        skema: "Bayar di Awal",
        pkb: 1750000,
        swdkllj: 143000,
        biayaSamsat: 1893000,
        biayaJasa: 250000,
        biayaAntarJemput: 50000,
        totalTagihan: 2193000,
        dibayar: 2193000,
        paymentStatusLabel: "Lunas",
        invoiceStatus: "PAID",
        settlementCondition: "BALANCED",
        refundStatus: "NONE",
        profitFinal: 250000,
        profitStatus: "REALIZED",
        isCostVerified: true,
        costCompletenessStatus: "VERIFIED",
        costVerificationStatus: "VERIFIED",
        stage5Verified: true,
        stage6Approved: true,
        deliveryMessengerId: "EMP-0004",
        messengerPengantar: "Kurir Demo 01",
        tandaTerima: "TT-1126-016",
        extraJson: {
          isDeliveryScheduled: true,
          deliveryStatus: "Dokumen Diserahkan",
          deliveryCompletedAt: "2026-11-18T16:30:00.000Z",
          taskAcceptance: {
            "Pengantaran Dokumen": {
              status: "ACCEPTED",
              acceptedAt: "2026-11-18T14:00:00.000Z",
              courierId: "EMP-0004",
              courierName: "Kurir Demo 01",
              isLocked: true,
            },
          },
        },
      },
    ];

    const docProof1 = writtenFilesMap.get("DOC-STG-BUKTI-01")!;
    const docProof2 = writtenFilesMap.get("DOC-STG-BUKTI-02")!;
    const docKtp = writtenFilesMap.get("DOC-STG-KTP-01")!;
    const docHasil = writtenFilesMap.get("DOC-STG-HASIL-01")!;
    const docReimb = writtenFilesMap.get("DOC-STG-STRUK-REIMB")!;
    const docRefund = writtenFilesMap.get("DOC-STG-REFUND-11")!;

    for (const sc of scenarios) {
      const createdAtIso = `${sc.tanggal}T09:00:00.000Z`;
      const tujuanId = sc.samsatTujuan?.id || "-";
      const tujuanName = sc.samsatTujuan?.name || "-";
      const addr = makeAddress(sc.cust);

      const sampleOrderPayload: Record<string, any> = {
        orderNo: sc.orderNo,
        customer: sc.cust.nama,
        customerId: sc.cust.id,
        vehicleId: sc.veh.id,
        nomorHP: sc.cust.wa,
        layanan: sc.layanan,
        serviceId: sc.serviceId,
        service_id: sc.serviceId,
        currentStep: sc.step,
        currentStageName: sc.stageName,
        isArchived: sc.isArchived === 1,
        isCancelled: Boolean(sc.isCancelled),
        ...(sc.cancellationReason ? { cancellationReason: sc.cancellationReason, status: "Dibatalkan" } : {}),
        createdAt: sc.tanggal,
        tanggalMasukBerkas: sc.tanggal,
        namaPemilik: sc.veh.owner,
        kepemilikanKendaraan: sc.cust.tipe === "PERUSAHAAN_PT" ? "Perusahaan" : "Pribadi",
        jenisKendaraan: sc.veh.r4r2,
        tahunKendaraan: sc.veh.tahun,
        nopol: sc.veh.nopol,
        pkbBerlakuSd: "2027-11-10",
        tahunPajak: "2026",
        bulanPajak: "11",
        nominalPkbTerakhir: sc.pkb,
        nominalSwdkllj: sc.swdkllj,
        wilayahSamsatAsal: sc.samsatAsal.name,
        samsatAsalId: sc.samsatAsal.id,
        wilayahSamsatTujuan: tujuanName,
        samsatTujuanId: tujuanId,
        alamatPenjemputan: addr,
        alamatPengantaran: addr,
        metodeLayanan: sc.metodeLayanan || "Antar Jemput",
        biayaJasa: sc.biayaJasa,
        biayaAntarJemput: sc.biayaAntarJemput,
        biayaSamsat: sc.biayaSamsat,
        pkb: sc.pkb,
        swdkllj: sc.swdkllj,
        totalEstimasi: sc.totalTagihan,
        totalBiaya: sc.totalTagihan,
        isVerified: Boolean(sc.stage5Verified),
        stage5CostVerified: Boolean(sc.stage5Verified),
        approvedBySpv: Boolean(sc.stage6Approved),
        spvName: sc.stage6Approved ? "SVP Demo" : undefined,
        spvApprovedAt: sc.stage6Approved ? "2026-11-17T11:00:00.000Z" : undefined,
        isFinancialAnomaly: Boolean(sc.isFinancialAnomaly),
        financialAnomalyReason: sc.financialAnomalyReason,
        alasanPending: sc.alasanPending,
        alasan_pending: sc.alasanPending,
        isCostVerified: sc.isCostVerified !== false,
        costCompletenessStatus: sc.costCompletenessStatus || "VERIFIED",
        tandaTerima: sc.tandaTerima,
        noInvoice: sc.invoiceNo,
        bpkb: "Ada",
        statusBPKB: sc.isArchived === 1 ? "Diserahkan" : "Proses",
        assignedMessengerId: sc.assignedMessengerId,
        assignedMessengerName: sc.assignedMessengerName,
        messenger: sc.assignedMessengerName,
        samsatMessengerId: sc.samsatMessengerId,
        samsatMessenger: sc.samsatMessenger,
        samsatStatus: sc.samsatStatus,
        catatanKendala: sc.catatanKendala,
        deliveryMessengerId: sc.deliveryMessengerId,
        messengerPengantar: sc.messengerPengantar,
        documentApproval: {
          stage5Verified: Boolean(sc.stage5Verified),
          stage5VerifiedBy: sc.stage5Verified ? "Admin Demo" : undefined,
          stage5VerifiedAt: sc.stage5Verified ? "2026-11-16T15:00:00.000Z" : undefined,
          stage6Approved: Boolean(sc.stage6Approved),
          stage6ApprovedBy: sc.stage6Approved ? "SVP Demo" : undefined,
          stage6ApprovedAt: sc.stage6Approved ? "2026-11-17T11:00:00.000Z" : undefined,
        },
        clientDocuments: {
          "KTP Pemilik": { name: "CONTOH_DOKUMEN_KTP.png", status: "Sudah Diunggah", fileType: "image", phase: "BEFORE" },
          "STNK Asli": { name: "CONTOH_DOKUMEN_STNK.png", status: "Sudah Diunggah", fileType: "image", phase: "BEFORE" },
        },
        rekapDocuments: [
          {
            id: docKtp.id,
            orderId: sc.orderNo,
            phase: "BEFORE",
            documentType: "STNK",
            label: "CONTOH DOKUMEN - KTP & STNK (SAMPLE)",
            fileType: "IMAGE",
            fileUrl: `/api/documents/${docKtp.id}/preview`,
            uploadedAt: createdAtIso,
            uploadedBy: "Admin Demo",
          },
          ...(sc.step >= 5
            ? [
                {
                  id: docHasil.id,
                  orderId: sc.orderNo,
                  phase: "AFTER",
                  documentType: "SKKP",
                  label: "CONTOH DOKUMEN - HASIL SAMSAT (SAMPLE)",
                  fileType: "IMAGE",
                  fileUrl: `/api/documents/${docHasil.id}/preview`,
                  uploadedAt: "2026-11-17T10:00:00.000Z",
                  uploadedBy: "Kurir Demo 01",
                },
              ]
            : []),
        ],
        payment: {
          invoiceNo: sc.invoiceNo,
          tipePembayaran: sc.skema,
          metodePembayaran: sc.dibayar > 0 ? "Transfer Bank Contoh A" : "-",
          statusPembayaran: sc.paymentStatusLabel,
          totalBiaya: sc.totalTagihan,
          totalEstimasi: sc.totalTagihan,
          dibayar: sc.dibayar,
          uangMasuk: Math.max(0, sc.dibayar - (sc.refundedAmount || 0)),
          kurang: Math.max(0, sc.totalTagihan - sc.dibayar),
          overpayment: sc.isCancelled ? sc.dibayar : Math.max(0, sc.dibayar - sc.totalTagihan),
          namaBank: sc.dibayar > 0 ? "Bank Contoh A" : "",
          namaRekening: sc.dibayar > 0 ? "PT SUN89 Contoh" : "",
          noRekening: sc.dibayar > 0 ? "0000-1111-0001" : "",
          tanggalBayar: sc.dibayar > 0 ? sc.tanggal : "-",
          isPaymentVerified: sc.dibayar > 0,
        },
        settlementCondition: sc.settlementCondition,
        refundStatus: sc.refundStatus,
        ...(sc.extraJson || {}),
      };

      insertOrder.run(
        sc.orderNo,
        sc.cust.nama,
        sc.cust.wa,
        sc.layanan,
        sc.veh.nopol,
        sc.step,
        sc.stageName,
        sc.paymentStatusLabel,
        sc.totalTagihan,
        sc.isArchived || 0,
        JSON.stringify(sampleOrderPayload),
        createdAtIso,
        createdAtIso,
        sc.serviceId,
        sc.tanggal,
        sc.samsatAsal.name,
        tujuanName,
        sc.cust.id,
        sc.veh.id,
        sc.samsatAsal.id,
        tujuanId,
        sc.cashbackNominal || 0,
        sc.biayaAntarJemput,
        sc.biayaJasa,
        "Admin Demo",
        "Bank Contoh A",
        "Transfer Bank Contoh A",
        sc.alasanPending || null,
        sc.isCostVerified !== false ? 1 : 0,
        sc.costCompletenessStatus || "VERIFIED",
        sc.stage5Verified ? "2026-11-16T15:00:00.000Z" : null,
        sc.stage5Verified ? "Admin Demo" : null
      );

      // Build payoutHistory for FIN-SCN-09 (VOIDED) & FIN-SCN-04/11 (PROCESSED COMPLETED)
      let payoutHistory = sc.payoutHistory || [];
      if (sc.orderNo === "ORD-1126-011") {
        payoutHistory = [
          {
            id: "payout-demo-011",
            invoiceNo: sc.invoiceNo,
            orderNo: sc.orderNo,
            payoutType: "KELEBIHAN",
            nominal: 200000,
            tanggal: "2026-11-11",
            metode: "Transfer Bank Contoh A",
            penerima: sc.cust.nama,
            status: "PROCESSED",
            processedAt: "2026-11-11T14:30:00.000Z",
            processedBy: "Finance Demo",
            bank: "Bank Contoh A",
            noRekening: "0000-4444-0011",
            namaRekening: sc.cust.nama,
            proofUrl: `/api/documents/${docRefund.id}/preview`,
          },
        ];
      } else if (sc.orderNo === "ORD-1126-009") {
        payoutHistory = [
          {
            id: "payout-demo-void-009",
            invoiceNo: sc.invoiceNo,
            orderNo: sc.orderNo,
            payoutType: "KELEBIHAN",
            nominal: 250000,
            tanggal: "2026-11-16",
            metode: "Transfer Bank Contoh A",
            penerima: sc.cust.nama,
            status: "VOIDED",
            processedAt: "2026-11-16T10:00:00.000Z",
            processedBy: "Finance Demo",
            voidReason: "Koreksi nominal tujuan transfer pengembalian dana (FIN-SCN-09)",
            voidedAt: "2026-11-17T10:30:00.000Z",
            voidedBy: "SVP Demo",
          },
        ];
      }

      const sisa = sc.isCancelled ? 0 : Math.max(0, sc.totalTagihan - sc.dibayar);
      const overpayment = sc.isCancelled ? sc.dibayar : Math.max(0, sc.dibayar - sc.totalTagihan);
      const invoiceJson = {
        invoice: sc.invoiceNo,
        invoiceNo: sc.invoiceNo,
        orderNo: sc.orderNo,
        tanggal: sc.tanggal,
        tanggalMasukBerkas: sc.tanggal,
        jatuhTempo: "2026-11-28",
        customer: sc.cust.nama,
        phone: sc.cust.wa,
        nopol: sc.veh.nopol,
        r4r2: sc.veh.r4r2,
        layanan: sc.layanan,
        jenisLayanan: sc.layanan,
        serviceId: sc.serviceId,
        samsat: sc.samsatAsal.name,
        status: sc.invoiceStatus,
        billingStatus: sc.isCancelled ? "CANCELLED" : (sc.isArchived === 1 ? "COMPLETED" : undefined),
        totalTagihan: sc.totalTagihan,
        dibayar: sc.dibayar,
        terbayar: sc.dibayar,
        uangMasuk: Math.max(0, sc.dibayar - (sc.refundedAmount || 0)),
        sisa,
        biayaSamsat: sc.biayaSamsat,
        biayaJasa: sc.biayaJasa,
        biayaAntarJemput: sc.biayaAntarJemput,
        overpayment,
        settlementCondition: sc.settlementCondition,
        refundStatus: sc.refundStatus,
        refundLiability: overpayment,
        refundedAmount: sc.refundedAmount ?? (sc.refundStatus === "PROCESSED" ? overpayment : 0),
        remainingRefund: sc.remainingRefund ?? (sc.refundStatus === "PROCESSED" ? 0 : overpayment),
        payoutVersion: payoutHistory.length,
        payoutHistory,
        cashback: sc.cashbackNominal || 0,
        cashbackStatus: sc.cashbackStatus || "PENDING",
        cashbackCompletionStatus: sc.cashbackCompletionStatus || "PENDING",
        cashbackCompletedAt: sc.cashbackCompletedAt,
        cashbackCompletedBy: sc.cashbackCompletedBy,
        profit: sc.profitFinal,
        profitStatus: sc.profitStatus,
        alasan_pending: sc.alasanPending || null,
        costVerificationStatus: sc.costVerificationStatus || "VERIFIED",
        isDraftEstimate: Boolean(sc.isDraftEstimate),
        metodePembayaran: sc.dibayar > 0 ? "Transfer Bank Contoh A" : sc.skema,
        bank: sc.dibayar > 0 ? "Bank Contoh A" : "",
        tandaTerima: sc.tandaTerima,
      };

      insertInvoice.run(
        sc.invoiceNo,
        sc.orderNo,
        sc.cust.nama,
        sc.layanan,
        sc.invoiceStatus,
        sc.totalTagihan,
        sc.dibayar,
        sisa,
        JSON.stringify(invoiceJson),
        createdAtIso,
        createdAtIso,
        sc.serviceId,
        sc.cust.id,
        sc.biayaAntarJemput,
        sc.biayaJasa,
        sc.cust.nama,
        sc.biayaSamsat,
        Math.max(0, sc.totalTagihan - sc.biayaSamsat),
        overpayment,
        sc.settlementCondition,
        sc.refundStatus,
        sc.cashbackNominal || 0,
        sc.cashbackStatus || "PENDING",
        sc.profitFinal,
        sc.profitStatus,
        sc.alasanPending || null,
        sc.costVerificationStatus || "VERIFIED",
        sc.isDraftEstimate ? 1 : 0,
        sc.cashbackCompletionStatus || "PENDING",
        sc.cashbackCompletedAt || null,
        sc.cashbackCompletedBy || null
      );
    }

    // Now insert `documents` rows (since FK references orders(order_no) & finance_invoices(invoice_no))
    for (const docSpec of writtenFilesMap.values()) {
      const matchedInv = scenarios.find((s) => s.orderNo === docSpec.orderNo)?.invoiceNo || null;
      insertDoc.run(
        docSpec.id,
        docSpec.orderNo,
        matchedInv,
        docSpec.documentType,
        docSpec.originalName,
        docSpec.storageName,
        docSpec.mimeType,
        docSpec.sizeBytes,
        docSpec.sha256,
        "Admin Demo",
        "usr-2",
        "ADMIN",
        JSON.stringify({ isSyntheticWatermark: true, label: "CONTOH DOKUMEN / SAMPLE" }),
        "2026-11-18T10:00:00.000Z",
        "2026-11-18T10:00:00.000Z"
      );
    }

    // Insert `order_documents` rows for order tracking document verification displays
    const insertOrderDoc = activeDb.prepare(`
      INSERT INTO order_documents (
        id, order_no, arah_dokumen, kategori_dokumen, nama_file_asli, storage_path,
        mime_type, file_size, sha256_hash, status_verifikasi, keterangan, uploaded_by_id, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'EMP-0002', datetime('now'))
    `);
    insertOrderDoc.run("ODOC-STG-01", "ORD-1126-001", "MASUK", "STNK_KTP", docKtp.originalName, docKtp.storageName, docKtp.mimeType, docKtp.sizeBytes, docKtp.sha256, "VALID", "Berkas awal CONTOH DOKUMEN");
    insertOrderDoc.run("ODOC-STG-02", "ORD-1126-001", "KELUAR", "HASIL_SAMSAT", docHasil.originalName, docHasil.storageName, docHasil.mimeType, docHasil.sizeBytes, docHasil.sha256, "VALID", "Berkas hasil CONTOH DOKUMEN");
    insertOrderDoc.run("ODOC-STG-03", "ORD-1126-010", "MASUK", "STNK_KTP", docKtp.originalName, docKtp.storageName, docKtp.mimeType, docKtp.sizeBytes, docKtp.sha256, "PENDING", "Berkas Stage 3 CONTOH DOKUMEN");

    // Record verified invoice_payments + linked kas_kantor inflows
    const paidScenarios = scenarios.filter((s) => s.dibayar > 0);
    let paymentSeq = 1;
    for (const sc of paidScenarios) {
      const kkRes = insertKasKantor.run(
        sc.tanggal,
        `Pembayaran Konsumen ${sc.invoiceNo} - ${sc.cust.nama} (${sc.veh.nopol})`,
        "Debit",
        sc.dibayar,
        0,
        "Finance Demo",
        "EMP-0003",
        sc.orderNo,
        sc.invoiceNo,
        "Pembayaran Konsumen",
        "pm-contoh-a",
        bankContohASnapshot,
        `${sc.tanggal}T10:00:00.000Z`
      );
      const kasId = Number(kkRes.lastInsertRowid);
      const proofDocId = sc.orderNo === "ORD-1126-002" ? docProof2.id : docProof1.id;
      const payUuid = `pay-00000000-0000-4000-8000-${String(paymentSeq++).padStart(12, "0")}`;

      insertPay.run(
        payUuid,
        sc.invoiceNo,
        sc.orderNo,
        sc.dibayar,
        "Transfer Bank Contoh A",
        "Bank Contoh A",
        "0000-1111-0001",
        sc.tanggal,
        proofDocId,
        kasId,
        "TERVERIFIKASI",
        `stg-idemp-${sc.orderNo}-1`,
        "Finance Demo",
        "EMP-0003",
        `${sc.tanggal}T10:05:00.000Z`,
        `Pembayaran sintetis ${sc.orderNo}`,
        "pm-contoh-a",
        bankContohASnapshot,
        0,
        null,
        null,
        null,
        null,
        `${sc.tanggal}T10:05:00.000Z`
      );
    }

    // Stage 1 (ORD-1126-007) pending verification payment sample (MENUNGGU_VERIFIKASI)
    insertPay.run(
      "pay-00000000-0000-4000-8000-000000000099",
      "INV-1126-007",
      "ORD-1126-007",
      500000,
      "Transfer Bank Contoh A",
      "Bank Contoh A",
      "0000-1111-0001",
      "2026-11-18",
      docProof2.id,
      null,
      "MENUNGGU_VERIFIKASI",
      "stg-idemp-ORD-1126-007-pending",
      null,
      null,
      null,
      "Bukti DP menunggu verifikasi Stage 1",
      "pm-contoh-a",
      bankContohASnapshot,
      0,
      null,
      null,
      null,
      null,
      "2026-11-18T11:00:00.000Z"
    );

    // FIN-SCN-04 Completed Refund Kas Kantor entry (ORD-1126-011)
    insertKasKantor.run(
      "2026-11-11",
      "Pengembalian kelebihan bayar: INV-1126-011 - Dewi Lestari (B 3344 ZBB / Transfer Bank Contoh A)",
      "Kredit",
      0,
      200000,
      "Finance Demo",
      "EMP-0003",
      "ORD-1126-011",
      "INV-1126-011",
      "Pengembalian Kelebihan Bayar",
      "pm-contoh-a",
      bankContohASnapshot,
      "2026-11-11T14:30:00.000Z"
    );

    // FIN-SCN-09 Void Cashback Payout pair (Original Kredit + Compensating Debit Reversal on ORD-1126-009)
    insertKasKantor.run(
      "2026-11-16",
      "Pengembalian kelebihan bayar: INV-1126-009 - Andi Wijaya (B 9012 VWX / Transfer Bank Contoh A)",
      "Kredit",
      0,
      250000,
      "Finance Demo",
      "EMP-0003",
      "ORD-1126-009",
      "INV-1126-009",
      "Pengembalian Kelebihan Bayar",
      "pm-contoh-a",
      bankContohASnapshot,
      "2026-11-16T10:00:00.000Z"
    );
    const revKasRes = insertKasKantor.run(
      "2026-11-17",
      "[BATAL/VOID] Koreksi Pencairan Kelebihan Bayar: INV-1126-009 - Koreksi nominal tujuan transfer pengembalian dana (FIN-SCN-09)",
      "Debit",
      250000,
      0,
      "SVP Demo",
      "EMP-0001",
      "ORD-1126-009",
      "INV-1126-009",
      "Reversal",
      "pm-contoh-a",
      bankContohASnapshot,
      "2026-11-17T10:30:00.000Z"
    );
    const voidReversalKasId = Number(revKasRes.lastInsertRowid);

    // FIN-SCN-07 — Office Expenses in Kas Kantor + Pengeluaran
    const officeExpenses = [
      { tanggal: "2026-11-05", ket: "Pembayaran Listrik & Internet Kantor (Demo)", nominal: 750000, kat: "Operasional Kantor & Utilitas" },
      { tanggal: "2026-11-09", ket: "Pembelian Kertas A5 & Tinta Printer (Demo)", nominal: 300000, kat: "Perlengkapan & ATK Kantor" },
      { tanggal: "2026-11-14", ket: "Konsumsi Rapat Operasional Loket (Demo)", nominal: 150000, kat: "Konsumsi & Rapat" },
    ];
    const insertPengeluaran = activeDb.prepare(`
      INSERT INTO pengeluaran (tanggal, keterangan, nominal, penanggung_jawab, penanggung_jawab_employee_id, kategori, payment_method_id, created_at)
      VALUES (?, ?, ?, 'Finance Demo', 'EMP-0003', ?, 'pm-cash', ?)
    `);
    for (const exp of officeExpenses) {
      insertKasKantor.run(
        exp.tanggal,
        exp.ket,
        "Kredit",
        0,
        exp.nominal,
        "Finance Demo",
        "EMP-0003",
        null,
        null,
        exp.kat,
        "pm-cash",
        cashSnapshot,
        `${exp.tanggal}T15:00:00.000Z`
      );
      insertPengeluaran.run(exp.tanggal, exp.ket, exp.nominal, exp.kat, `${exp.tanggal}T15:00:00.000Z`);
    }

    // FIN-SCN-08 — Kas Messenger Top-Up + Internal Transfer + 3 Reimbursement Claims (Diajukan, Disetujui, Dibayar)
    const topupKkRes = insertKasKantor.run(
      "2026-11-12",
      "Transfer Antar Kas: Top-Up Saldo Kas Kurir Demo 01 (FIN-SCN-08)",
      "Kredit",
      0,
      500000,
      "Finance Demo",
      "EMP-0003",
      null,
      null,
      "INTERNAL_TRANSFER",
      "pm-cash",
      cashSnapshot,
      "2026-11-12T08:00:00.000Z"
    );
    const topupKkId = Number(topupKkRes.lastInsertRowid);

    const insertKasMsg = activeDb.prepare(`
      INSERT INTO kas_messenger (
        tanggal, jenis, messenger, keterangan, debit, kredit, total, penanggung_jawab,
        order_no, reimbursement_id, receipt_url, kategori, messenger_id, payment_method_id, payment_method_snapshot, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const topupKmRes = insertKasMsg.run(
      "2026-11-12",
      "Pemasukan",
      "Kurir Demo 01",
      "Transfer Antar Kas: Top-Up Modal Operasional Kurir Demo 01",
      500000,
      0,
      "Finance Demo",
      null,
      null,
      null,
      "INTERNAL_TRANSFER",
      "MSG-0001",
      "pm-cash",
      cashSnapshot,
      "2026-11-12T08:00:00.000Z"
    );
    const topupKmId = Number(topupKmRes.lastInsertRowid);

    activeDb.prepare(`
      INSERT INTO internal_transfers (
        id, transfer_date, transfer_type, from_account, to_account, amount,
        messenger_id, messenger_name, kas_messenger_id, kas_kantor_id, status,
        idempotency_key, notes, created_by, created_at
      ) VALUES (?, ?, 'OFFICE_TO_MESSENGER', 'KAS_KANTOR', 'KAS_MESSENGER', 500000, 'MSG-0001', 'Kurir Demo 01', ?, ?, 'COMPLETED', 'stg-trf-demo-001', 'Top-Up Saldo Kas Messenger Demo', 'Finance Demo', '2026-11-12T08:00:00.000Z')
    `).run("TRF-DEMO-001", "2026-11-12", topupKmId, topupKkId);

    const paidReimbKmRes = insertKasMsg.run(
      "2026-11-16",
      "Pengeluaran",
      "Kurir Demo 01",
      "Pencairan Klaim Biaya Operasional: Biaya Fotokopi & Materai (REIMB-DEMO-003)",
      0,
      60000,
      "Finance Demo",
      "ORD-1126-003",
      "REIMB-DEMO-003",
      `/api/documents/${docReimb.id}/preview`,
      "Reimbursement Kurir",
      "MSG-0001",
      "pm-cash",
      cashSnapshot,
      "2026-11-16T14:00:00.000Z"
    );
    const paidReimbKmId = Number(paidReimbKmRes.lastInsertRowid);

    const insertReimb = activeDb.prepare(`
      INSERT INTO messenger_reimbursements (
        id, employee_id, messenger_id, messenger_name, order_no, category, amount,
        approved_amount, rejected_amount, date, note, receipt_url, receipt_name,
        status, submitted_at, reviewed_at, reviewed_by, review_notes,
        paid_at, paid_by, payment_method, transaction_ref, kas_messenger_id, channel, approved_by_employee_id, created_at, updated_at
      ) VALUES (?, 'EMP-0004', 'MSG-0001', 'Kurir Demo 01', ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'KAS_MESSENGER', ?, datetime('now'), datetime('now'))
    `);
    insertReimb.run(
      "REIMB-DEMO-001", "ORD-1126-003", "BBM / Transportasi", 75000, 0, "2026-11-18",
      "Isi bensin operasional rute Jakarta Timur - Samsat", `/api/documents/${docReimb.id}/preview`, docReimb.originalName,
      "Diajukan", "2026-11-18T11:30:00.000Z", null, null, null, null, null, null, null, null, null
    );
    insertReimb.run(
      "REIMB-DEMO-002", "ORD-1126-012", "Parkir & Tol", 45000, 45000, "2026-11-17",
      "Biaya parkir area Samsat & tol antar berkas", `/api/documents/${docReimb.id}/preview`, docReimb.originalName,
      "Disetujui", "2026-11-17T12:00:00.000Z", "2026-11-17T15:00:00.000Z", "Finance Demo", "Disetujui sesuai struk demo",
      null, null, null, null, null, "EMP-0003"
    );
    insertReimb.run(
      "REIMB-DEMO-003", "ORD-1126-003", "Fotokopi & Materai", 60000, 60000, "2026-11-15",
      "Pembelian materai & fotokopi legalisir berkas demo", `/api/documents/${docReimb.id}/preview`, docReimb.originalName,
      "Dibayar", "2026-11-15T10:00:00.000Z", "2026-11-16T09:00:00.000Z", "Finance Demo", "Disetujui penuh",
      "2026-11-16T14:00:00.000Z", "Finance Demo", "Tunai (Kas Messenger)", "KM-DEMO-003", paidReimbKmId, "EMP-0003"
    );

    // Recalculate running ledger balances deterministically (zero drift)
    recalculateKasKantorRunningBalances(activeDb);
    recalculateKasMessengerRunningBalances("MSG-0001", activeDb);

    // Messenger Tasks Table entries for assigned tasks
    const insertMsgTask = activeDb.prepare(`
      INSERT INTO messenger_tasks (id, order_no, messenger_id, tipe_tugas, status, waktu_penugasan, waktu_selesai, catatan, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
    `);
    insertMsgTask.run("MTASK-001", "ORD-1126-012", "MSG-0001", "JEMPUT_BERKAS", "DITUGASKAN", "2026-11-19T08:00:00.000Z", null, "Jemput berkas STNK & KTP contoh");
    insertMsgTask.run("MTASK-002", "ORD-1126-003", "MSG-0001", "PROSES_SAMSAT", "MENUJU_LOKASI", "2026-11-19T09:00:00.000Z", null, "Proses perpanjangan 5 tahun di Samsat");
    insertMsgTask.run("MTASK-003", "ORD-1126-002", "MSG-0001", "ANTAR_HASIL", "DITUGASKAN", "2026-11-19T10:00:00.000Z", null, "Antar hasil balik nama & tagih sisa pelunasan");
    insertMsgTask.run("MTASK-004", "ORD-1126-001", "MSG-0001", "ANTAR_HASIL", "SELESAI", "2026-11-10T09:00:00.000Z", "2026-11-11T16:00:00.000Z", "Selesai diserahkan kepada Budi Santoso");
    insertMsgTask.run("MTASK-005", "ORD-1126-010", "MSG-0002", "JEMPUT_BERKAS", "SELESAI", "2026-11-17T09:00:00.000Z", "2026-11-17T14:00:00.000Z", "Berkas masuk kantor tahap Verifikasi Dokumen");

    // Cost revision record for FIN-SCN-06 Cost Anomaly (S > T)
    activeDb.prepare(`
      INSERT INTO order_cost_revisions (
        id, order_no, item_key, item_name, item_category, source_layer,
        samsat_base_price, service_fee_price, previous_price, proposed_price, approved_price,
        actor_role, actor_employee_id, actor_name, approval_status, stage, note, created_at
      ) VALUES (
        'REV-DEMO-006', 'ORD-1126-006', 'PRC-MUT-02', 'Penerbitan Fiskal & Cabut Berkas Luar Daerah',
        'Mutasi Keluar', 'MESSENGER', 180000, 1500000, 180000, 380000, NULL,
        'messenger', 'EMP-0004', 'Kurir Demo 01', 'MENUNGGU_PERSETUJUAN', 5,
        'Melebihi Harga Dasar Samsat (Contoh Anomali S > T)', '2026-11-17T11:00:00.000Z'
      )
    `).run();

    // Order status history samples
    const insertStatusHist = activeDb.prepare(`
      INSERT INTO order_status_history (order_no, step_sebelumnya, step_baru, stage_name, catatan, diubah_oleh_employee_id, waktu_transisi)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertStatusHist.run("ORD-1126-001", 7, 8, "Selesai (Arsip)", "Order tuntas dan diarsipkan (FIN-SCN-01)", "EMP-0002", "2026-11-12T16:00:00.000Z");
    insertStatusHist.run("ORD-1126-006", 4, 5, "Verifikasi Ulang", "Masuk tahap rekonsiliasi biaya Stage 5 (FIN-SCN-06)", "EMP-0002", "2026-11-17T11:30:00.000Z");
    insertStatusHist.run("ORD-1126-009", 5, 6, "Supervisi", "Diverifikasi Stage 5, menunggu approval SVP", "EMP-0002", "2026-11-18T14:00:00.000Z");

    // Laba Rugi locked snapshot for archived order ORD-1126-001
    activeDb.prepare(`
      INSERT INTO laba_rugi_snapshots (
        order_no, tanggal_pembukuan, customer_id, service_id, omzet_tagihan, modal_samsat_riil,
        biaya_taktis_lapangan, cashback_mitra, laba_kotor, laba_bersih, is_locked, locked_by_employee_id, created_at
      ) VALUES ('ORD-1126-001', '2026-11-12', 'CUST-0001', 'svc-perp-1th', 2750000, 2450000, 50000, 0, 250000, 250000, 1, 'EMP-0003', '2026-11-12T16:00:00.000Z')
    `).run();

    // Audit Logs (covering FIN-SCN-09 VOID_CASHBACK_PAYOUT + operational actor roles)
    const insertAudit = activeDb.prepare(`
      INSERT INTO audit_logs (id, user_id, user_name, user_role, action, module, details, metadata_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const inv009Row = activeDb
      .prepare("SELECT id FROM finance_invoices WHERE invoice_no = ?")
      .get("INV-1126-009") as { id: number } | undefined;

    insertAudit.run(
      "log-demo-void-cb-009",
      "usr-1",
      "SVP Demo",
      "administrator",
      "VOID_CASHBACK_PAYOUT",
      "Cashback Terpending",
      "[VOID] Pembatalan pencairan kelebihan bayar invoice INV-1126-009 sebesar Rp 250.000 oleh SVP Demo. Alasan: Koreksi nominal tujuan transfer pengembalian dana",
      JSON.stringify({
        invoiceId: inv009Row?.id ?? 9,
        invoiceNum: "INV-1126-009",
        orderNo: "ORD-1126-009",
        payoutId: "payout-demo-void-009",
        payoutType: "KELEBIHAN",
        nominal: 250000,
        reason: "Koreksi nominal tujuan transfer pengembalian dana (FIN-SCN-09)",
        reversalKasId: voidReversalKasId,
      }),
      "2026-11-17T10:30:00.000Z"
    );
    insertAudit.run(
      "log-demo-ord-001",
      "usr-2",
      "Admin Demo",
      "admin",
      "ORDER_ARCHIVED",
      "Order Tracking",
      "Order ORD-1126-001 (Budi Santoso - B 1234 XYZ) selesai Stage 8 dan diarsipkan",
      JSON.stringify({ orderNo: "ORD-1126-001" }),
      "2026-11-12T16:00:00.000Z"
    );
    insertAudit.run(
      "log-demo-pay-002",
      "usr-3",
      "Finance Demo",
      "finance",
      "PAYMENT_VERIFIED",
      "Data Penjualan",
      "Verifikasi pembayaran DP INV-1126-002 (Siti Aminah) sebesar Rp 2.000.000 via Transfer Bank Contoh A",
      JSON.stringify({ invoiceNo: "INV-1126-002", orderNo: "ORD-1126-002", nominal: 2000000 }),
      "2026-11-12T10:05:00.000Z"
    );
    insertAudit.run(
      "log-demo-reimb-003",
      "usr-3",
      "Finance Demo",
      "finance",
      "REIMBURSEMENT_PAID",
      "Kas Messenger",
      "Pencairan klaim REIMB-DEMO-003 untuk Kurir Demo 01 sebesar Rp 60.000 dari Kas Messenger",
      JSON.stringify({ reimbursementId: "REIMB-DEMO-003", nominal: 60000 }),
      "2026-11-16T14:00:00.000Z"
    );
    insertAudit.run(
      "log-demo-msg-012",
      "usr-4",
      "Kurir Demo 01",
      "messenger",
      "MESSENGER_TASK_ACCEPTED",
      "Messenger Workspace",
      "Kurir Demo 01 menerima penugasan jemput berkas ORD-1126-012 (B 5566 ZCC)",
      JSON.stringify({ orderNo: "ORD-1126-012" }),
      "2026-11-19T08:15:00.000Z"
    );

    // Email Notification Logs for NotificationHistory Email Tab (SS-005)
    const insertNotifLog = activeDb.prepare(`
      INSERT INTO notification_logs (id, type, recipient, title, reference_no, status, error_message, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertNotifLog.run(
      "NLOG-DEMO-001",
      "TAGIHAN_REMINDER",
      "svp.demo@contoh.local",
      "Pengingat Estimasi Tagihan Menunggu Biaya Final",
      "ORD-1126-003",
      "TERKIRIM",
      null,
      "2026-11-18T09:00:00.000Z"
    );
    insertNotifLog.run(
      "NLOG-DEMO-002",
      "ORDER_PROSES_KENDALA",
      "admin.demo@contoh.local",
      "Pemberitahuan Kendala Proses Cek Fisik Samsat",
      "ORD-1126-013",
      "TERKIRIM",
      null,
      "2026-11-18T13:15:00.000Z"
    );

    const countOf = (tbl: string) =>
      (activeDb.prepare(`SELECT COUNT(*) as c FROM ${tbl}`).get() as { c: number }).c;

    return {
      dbPath: resolvedDbPath,
      uploadDir: resolvedUploadDir,
      backupDir: resolvedBackupDir,
      employeesCount: countOf("employees"),
      usersCount: countOf("users"),
      customersCount: countOf("customers"),
      customerAccountsCount: countOf("customer_accounts"),
      vehiclesCount: countOf("vehicles"),
      paymentMethodsCount: countOf("payment_methods"),
      servicePricingOverridesCount,
      samsatTariffOverridesCount,
      ordersCount: countOf("orders"),
      invoicesCount: countOf("finance_invoices"),
      invoicePaymentsCount: countOf("invoice_payments"),
      kasKantorCount: countOf("kas_kantor"),
      pengeluaranCount: countOf("pengeluaran"),
      kasMessengerCount: countOf("kas_messenger"),
      reimbursementsCount: countOf("messenger_reimbursements"),
      internalTransfersCount: countOf("internal_transfers"),
      messengerTasksCount: countOf("messenger_tasks"),
      documentsCount: countOf("documents"),
      orderDocumentsCount: countOf("order_documents"),
      costRevisionsCount: countOf("order_cost_revisions"),
      auditLogsCount: countOf("audit_logs"),
      notificationLogsCount: countOf("notification_logs"),
      generatedFiles,
    };
  }, activeDb);
}
