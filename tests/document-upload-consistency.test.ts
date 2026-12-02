import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbDocumentRepository } from "../server/src/repositories/dbDocumentRepository";
import { orderService } from "../server/src/services/orderService";
import { generateToken } from "../server/src/utils/crypto";
import {
  normalizeDocSlotKey,
  resolveOrderNewDocuments,
  resolveOrderOldDocuments,
} from "../src/domain/document/documentSlots";

const VALID_JPEG_BUFFER = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x48,
  0x00, 0x48, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
  0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
  0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20,
  0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00,
  0x1f, 0x00, 0x00, 0x01, 0x05, 0x01, 0x01, 0x01, 0x01, 0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09, 0x0a, 0x0b, 0xff, 0xda,
  0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x37, 0xff, 0xd9,
]);

function buildMultipart(
  fields: Array<{ name: string; value: string }>,
  files: Array<{ name: string; filename: string; mime: string; content: Buffer }>
) {
  const boundary = "----Sun89ConsistentDocBoundary" + Date.now() + Math.random().toString(36).slice(2);
  const parts: Buffer[] = [];
  for (const f of fields) {
    parts.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${f.name}"\r\n\r\n${f.value}\r\n`)
    );
  }
  for (const file of files) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${file.name}"; filename="${file.filename}"\r\nContent-Type: ${file.mime}\r\n\r\n`
      )
    );
    parts.push(file.content);
    parts.push(Buffer.from("\r\n"));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(parts),
  };
}

test("Consistent Document Upload & Stage Visibility Lifecycle (Customer Web -> Stage 1, 3, 5, 6)", async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as any).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const adminRow = db
      .prepare("SELECT id, email, nama, jabatan, role FROM users WHERE status = 'Aktif' LIMIT 1")
      .get() as any;
    const adminToken = generateToken({
      userId: `usr-${Number(adminRow.id)}`,
      email: adminRow.email,
      nama: adminRow.nama,
      jabatan: adminRow.jabatan,
      role: "administrator",
    });

    await t.test("1. Customer Web per-slot upload maps to clientDocuments & BEFORE phase cleanly without leaking into AFTER", async () => {
      const slotsMeta = [
        { key: "ktp", label: "KTP asli + fotokopi (2 rangkap)" },
        { key: "surat_hilang", label: "Surat keterangan hilang dari kepolisian" },
      ];
      const mp = buildMultipart(
        [
          { name: "customer", value: "Customer Duplikat" },
          { name: "nomorHP", value: "081298765432" },
          { name: "serviceId", value: "svc-duplikat-stnk" },
          { name: "nopol", value: "B 8901 DPL" },
          { name: "wilayahSamsatAsal", value: "Jakarta Timur" },
          { name: "documentSlots", value: JSON.stringify(slotsMeta) },
        ],
        [
          { name: "files", filename: "ktp_pemilik.jpg", mime: "image/jpeg", content: VALID_JPEG_BUFFER },
          { name: "files", filename: "polsek_hilang.jpg", mime: "image/jpeg", content: VALID_JPEG_BUFFER },
        ]
      );

      const res = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": mp.contentType },
        body: mp.body,
      });
      assert.strictEqual(res.status, 201);
      const json = (await res.json()) as any;
      const orderNo = json.data.orderNo;
      assert.strictEqual(json.data.documentsAttached, 2);

      const persisted = dbOrderRepository.getByOrderNo(orderNo)!;
      assert.ok(persisted);
      assert.strictEqual(persisted.clientDocuments?.ktp?.status, "Sudah Diunggah");
      assert.strictEqual(persisted.clientDocuments?.ktp?.name, "ktp_pemilik.jpg");
      assert.strictEqual(persisted.clientDocuments?.surat_hilang?.status, "Sudah Diunggah");
      assert.strictEqual(persisted.clientDocuments?.surat_hilang?.name, "polsek_hilang.jpg");

      const attachedDocs = dbDocumentRepository.findByOrderNo(orderNo);
      assert.strictEqual(attachedDocs.length, 2);
      assert.strictEqual(attachedDocs[0].metadata?.phase, "BEFORE");
      assert.strictEqual(attachedDocs[0].metadata?.source, "CUSTOMER_WEB");

      // Stage 1 / 3 / 5 / 6 Old Docs resolver: all 5 requirements present cleanly, NO duplicates!
      const oldSlots = resolveOrderOldDocuments(persisted, attachedDocs);
      assert.strictEqual(oldSlots.length, 5, "Must preserve all 5 dynamic requirements for Duplikat STNK without extra duplicates");
      const ktpSlot = oldSlots.find((s) => s.key === "ktp")!;
      const stnkSlot = oldSlots.find((s) => s.key === "stnk")!;
      const hilangSlot = oldSlots.find((s) => s.key === "surat_hilang")!;
      assert.strictEqual(ktpSlot.isAvailable, true);
      assert.strictEqual(ktpSlot.source, "CUSTOMER_WEB");
      assert.ok(ktpSlot.documentId);
      assert.strictEqual(hilangSlot.isAvailable, true);
      assert.strictEqual(stnkSlot.isAvailable, false);
      assert.strictEqual(stnkSlot.status, "Belum Diunggah");

      // CRITICAL: Stage 5/6 Dokumen Baru MUST NOT include Customer Web BEFORE uploads!
      const newDocsBeforeStage5 = resolveOrderNewDocuments(persisted, attachedDocs);
      assert.strictEqual(newDocsBeforeStage5.length, 0, "Customer Web BEFORE uploads must NEVER leak into Dokumen Baru");
    });

    await t.test("2. Supports >5 per-requirement files on public Mutasi order (up to 12 files)", async () => {
      const mutasiSlots = [
        { key: "ktp", label: "Fotokopi KTP" },
        { key: "stnk", label: "STNK asli" },
        { key: "bpkb", label: "BPKB asli" },
        { key: "cek_fisik", label: "Cek fisik kendaraan" },
        { key: "kwitansi", label: "Kwitansi pembelian" },
        { key: "pelepasan_hak", label: "Surat pelepasan hak" },
      ];
      const mp = buildMultipart(
        [
          { name: "customer", value: "Customer Mutasi Lengkap" },
          { name: "nomorHP", value: "081298765499" },
          { name: "serviceId", value: "svc-mut-antar" },
          { name: "nopol", value: "B 8902 MUT" },
          { name: "wilayahSamsatAsal", value: "Jakarta Timur" },
          { name: "wilayahSamsatTujuan", value: "Jakarta Selatan" },
          { name: "documentSlots", value: JSON.stringify(mutasiSlots) },
        ],
        mutasiSlots.map((s) => ({
          name: "files",
          filename: `${s.key}.jpg`,
          mime: "image/jpeg",
          content: VALID_JPEG_BUFFER,
        }))
      );

      const res = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": mp.contentType },
        body: mp.body,
      });
      assert.strictEqual(res.status, 201);
      const json = (await res.json()) as any;
      assert.strictEqual(json.data.documentsAttached, 6);
    });

    await t.test("3. Stage 5 AFTER document upload stays strictly isolated from Dokumen Lama", async () => {
      const { order } = orderService.createOrderWithIdempotency(
        {
          customer: "Stage 5 New Doc Test",
          nomorHP: "081298760055",
          serviceId: "svc-perp-1th",
          layanan: "Perpanjangan 1 Tahun",
          nopol: "B 8905 STG",
          biayaJasa: 150000,
          pkb: 500000,
          swdkllj: 143000,
          totalEstimasi: 793000,
        } as any,
        { userId: `usr-${Number(adminRow.id)}`, nama: adminRow.nama, role: "administrator", jabatan: adminRow.jabatan }
      );

      // Default order without uploaded clientDocuments should initialize structured slots, not boolean dummies
      assert.strictEqual((order.clientDocuments as any).stnkAsli, undefined);
      assert.strictEqual(order.clientDocuments?.ktp?.status, "Belum Diunggah");

      // Upload Stage 5 Dokumen Baru with phase: AFTER
      const mp = buildMultipart(
        [
          { name: "orderNo", value: order.orderNo },
          { name: "documentType", value: "DOKUMEN_HASIL" },
          { name: "metadata", value: JSON.stringify({ customDocName: "Notice Pajak Baru", phase: "AFTER", category: "Dokumen Hasil" }) },
        ],
        [
          { name: "file", filename: "notice_baru.jpg", mime: "image/jpeg", content: VALID_JPEG_BUFFER },
        ]
      );

      const upRes = await fetch(`${baseUrl}/api/documents/upload`, {
        method: "POST",
        headers: {
          "Content-Type": mp.contentType,
          Authorization: `Bearer ${adminToken}`,
        },
        body: mp.body,
      });
      assert.strictEqual(upRes.status, 201);

      const attachedDocs = dbDocumentRepository.findByOrderNo(order.orderNo);
      const latestOrder = dbOrderRepository.getByOrderNo(order.orderNo)!;
      const oldDocs = resolveOrderOldDocuments(latestOrder, attachedDocs);
      const newDocs = resolveOrderNewDocuments(latestOrder, attachedDocs);

      assert.strictEqual(oldDocs.length, 3);
      assert.ok(oldDocs.every((d) => d.name !== "notice_baru.jpg" && d.label !== "Notice Pajak Baru"));
      assert.strictEqual(newDocs.length, 1);
      assert.strictEqual(newDocs[0].name, "Notice Pajak Baru");
    });

    await t.test("4. Canonical slot key normalization & UI consistency contracts across Admin and Customer FE", () => {
      assert.strictEqual(normalizeDocSlotKey("KTP asli + fotokopi (2 rangkap)"), "ktp");
      assert.strictEqual(normalizeDocSlotKey("ktp-asli-fotokopi-2-rangkap"), "ktp");
      assert.strictEqual(normalizeDocSlotKey("STNK asli + fotokopi (2 rangkap)"), "stnk");
      assert.strictEqual(normalizeDocSlotKey("BPKB asli / Surat Keterangan Leasing"), "bpkb");
      assert.strictEqual(normalizeDocSlotKey("Cek fisik kendaraan"), "cek_fisik");
      assert.strictEqual(normalizeDocSlotKey("Surat keterangan hilang dari kepolisian"), "surat_hilang");

      const trackingSrc = fs.readFileSync(path.resolve("src/app/components/OrderTracking.tsx"), "utf8");
      const historySrc = fs.readFileSync(path.resolve("src/app/components/OrderHistory.tsx"), "utf8");
      const listSectionSrc = fs.readFileSync(path.resolve("src/app/components/OrderDocumentListSection.tsx"), "utf8");
      const customerServicesSrc = fs.readFileSync(
        path.resolve("../sun89-birojasa-fe/src/pages/Services/ServicesPage.tsx"),
        "utf8"
      );

      // Admin OrderTracking contracts:
      assert.ok(trackingSrc.includes("resolveOrderOldDocuments"), "OrderTracking must use unified resolveOrderOldDocuments");
      assert.ok(trackingSrc.includes("resolveOrderNewDocuments"), "OrderTracking must use unified resolveOrderNewDocuments");
      assert.ok(!trackingSrc.includes("renderCustomerAttachmentsSection"), "Separate customer attachment list must be unified");
      assert.ok(!trackingSrc.includes("`${d.key}.pdf`"), "Fake placeholder PDF link must be removed from Stage 5/6");
      assert.ok(trackingSrc.includes('allowRemove={currentTab !== "Supervisi"}'), "Stage 6 Supervisi must disable remove button");
      assert.ok(
        /currentTab\s*!==\s*"Supervisi"\s*\?[\s\S]{0,400}Upload Dokumen Baru/.test(trackingSrc),
        "Stage 6 Supervisi must hide Upload Dokumen Baru button"
      );
      assert.ok(!listSectionSrc.includes("text-[9px]"), "Shared document list must not contain text-[9px]");

      // OrderHistory & Customer Web contracts:
      assert.ok(historySrc.includes("resolveOrderOldDocuments"));
      assert.ok(customerServicesSrc.includes("serviceDocSlots"));
      assert.ok(customerServicesSrc.includes("documentSlots: attachedSlots"));
      assert.ok(customerServicesSrc.includes("Dokumen Persyaratan (Dokumen Lama — Opsional)"));
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
