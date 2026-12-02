import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { generateToken } from "../server/src/utils/crypto";
import { getDb } from "../server/src/database/db";
import { orderService } from "../server/src/services/orderService";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { orderStore } from "../src/app/data/orderStore";
import { financeStore } from "../src/app/data/financeStore";

const spvActor = {
  userId: "usr-1",
  nama: "Supervisor SVP",
  role: "administrator" as const,
  jabatan: "SVP",
};

const adminActor = {
  userId: "usr-admin-test",
  nama: "Admin Loket Test",
  role: "admin" as const,
  jabatan: "ADMIN",
};

test("Phase 5 Notion Remediation Suite (Rows 27..35, 37..39)", async (t) => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const testDb = getDb();
    const activeUsers = testDb
      .prepare("SELECT id, email, nama, jabatan, role FROM users WHERE status = 'Aktif'")
      .all() as any[];
    const svpRow = activeUsers.find((u) => String(u.role || "").toLowerCase() === "administrator" || String(u.jabatan || "").toUpperCase() === "SVP") || activeUsers[0];
    const adminRow = activeUsers.find((u) => String(u.role || "").toLowerCase() === "admin") || svpRow;

    const svpToken = generateToken({
      userId: `usr-${Number(svpRow.id)}`,
      email: svpRow.email,
      nama: svpRow.nama,
      jabatan: svpRow.jabatan,
      role: "administrator",
    });

    const adminToken = generateToken({
      userId: `usr-${Number(adminRow.id)}`,
      email: adminRow.email,
      nama: adminRow.nama,
      jabatan: adminRow.jabatan,
      role: adminRow.role === "administrator" ? "admin" : adminRow.role,
    });

    // Row 27: Bayar di Akhir leaves metodePembayaran empty / Belum Ditentukan (never Transfer Bank / Cash / Transfer BCA)
    await t.test("Row 27: Bayar di Akhir orders default metodePembayaran to empty string on store, API, and public portal", async () => {
      const storePayload = orderStore.buildOrderPayload({
        customer: "Test Row 27 Store",
        nomorHP: "081234567890",
        layanan: "Perpanjangan 1 Tahun",
        nopol: "B 2701 R27",
        metodeLayanan: "Antar Jemput",
      } as any);
      assert.strictEqual(storePayload.payment.tipePembayaran, "Bayar di Akhir");
      assert.strictEqual(storePayload.payment.metodePembayaran, "");

      const { order } = orderService.createOrderWithIdempotency(
        {
          customer: "Test Row 27 Service",
          nomorHP: "081234567891",
          layanan: "Perpanjangan 1 Tahun",
          nopol: "B 2702 R27",
          metodeLayanan: "Antar Jemput",
          biayaJasa: 150000,
          pkb: 500000,
          swdkllj: 143000,
          totalEstimasi: 843000,
          payment: {
            tipePembayaran: "Bayar di Akhir",
            totalBiaya: 843000,
            dibayar: 0,
            kurang: 843000,
            statusPembayaran: "Belum Lunas",
          },
        } as any,
        spvActor
      );
      assert.strictEqual(order.payment?.metodePembayaran, "");

      const pubRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "Test Public Row 27",
          nomorHP: "081234567892",
          nopol: "B 2703 RXX",
          serviceId: "svc-perp-1th",
          wilayahSamsatAsal: "Jakarta Timur",
          metodeLayanan: "Antar Jemput",
          alamatPenjemputan: "Jl. Raya Bogor No. 12",
          tipeKendaraan: "Mobil",
          pkbTerakhir: 400000,
        }),
      });
      assert.strictEqual(pubRes.status, 201);
      const pubJson = (await pubRes.json()) as any;
      assert.strictEqual(pubJson.data.metodePembayaran, "");
      const pubOrderDb = dbOrderRepository.getByOrderNo(pubJson.data.orderNo);
      assert.strictEqual(pubOrderDb?.payment?.metodePembayaran || "", "");
    });

    // Row 28: Datang Langsung (Offline / Loket) routes directly to Stage 3 & logs skipped Stage 1 in order_status_history
    await t.test("Row 28: Datang Langsung skips Stage 1 & 2, enters Stage 3 (Verifikasi Dokumen), and logs history", async () => {
      const storePayload = orderStore.buildOrderPayload({
        customer: "Walk In Client Store",
        nomorHP: "081234560001",
        layanan: "Perpanjangan 1 Tahun",
        nopol: "B 2801 R28",
        metodeLayanan: "Datang Langsung",
      } as any);
      assert.strictEqual(storePayload.currentStep, 3);
      assert.strictEqual(storePayload.currentStageName, "Verifikasi Dokumen");
      assert.strictEqual(storePayload.pickupCompleted, true);

      // Even if client mistakenly passes currentStep: 1 with Datang Langsung, server enforces Stage 3
      const { order } = orderService.createOrderWithIdempotency(
        {
          customer: "Walk In Client Service",
          nomorHP: "081234560002",
          layanan: "Perpanjangan 1 Tahun",
          nopol: "B 2802 R28",
          metodeLayanan: "Datang Langsung (Offline / Loket)",
          currentStep: 1,
          currentStageName: "Verifikasi",
          biayaJasa: 150000,
          pkb: 500000,
          swdkllj: 143000,
          totalEstimasi: 793000,
        } as any,
        adminActor
      );
      assert.strictEqual(order.currentStep, 3);
      assert.strictEqual(order.currentStageName, "Verifikasi Dokumen");
      assert.strictEqual(order.pickupCompleted, true);

      const hist = dbOrderRepository.getStatusHistoryByOrderNo(order.orderNo);
      assert.ok(
        hist.some((h) => h.step_sebelumnya === 1 && h.step_baru === 3 && /dilewati/i.test(String(h.catatan || ""))),
        "Status history must record that Stage 1 was skipped for Datang Langsung"
      );

      // Public portal with Datang Langsung
      const pubRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer: "Walk In Public Client",
          nomorHP: "081234560003",
          nopol: "B 2803 RXY",
          serviceId: "svc-perp-1th",
          wilayahSamsatAsal: "Jakarta Timur",
          metodeLayanan: "Datang Langsung",
          tipeKendaraan: "Mobil",
          pkbTerakhir: 400000,
        }),
      });
      assert.strictEqual(pubRes.status, 201);
      const pubJson = (await pubRes.json()) as any;
      assert.strictEqual(pubJson.data.currentStep, 3);
      assert.strictEqual(pubJson.data.currentStageName, "Verifikasi Dokumen");
    });

    // Row 29: Stage 3 Document Upload works with PNG/JPEG trailing metadata, records proper uploadedById, & updates clientDocuments
    await t.test("Row 29: Document upload succeeds for valid PNG/JPEG (including trailing padding/EXIF) and updates clientDocuments status", async () => {
      const { order } = orderService.createOrderWithIdempotency(
        {
          customer: "Doc Upload Order",
          nomorHP: "081234560010",
          layanan: "Perpanjangan 1 Tahun",
          nopol: "B 2901 R29",
          metodeLayanan: "Datang Langsung",
          biayaJasa: 150000,
          pkb: 500000,
          swdkllj: 143000,
          totalEstimasi: 793000,
        } as any,
        adminActor
      );

      // PNG with trailing metadata bytes after IEND
      const validPng = Buffer.concat([
        Buffer.from(
          "89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63606060000000040001f61738550000000049454e44ae426082",
          "hex"
        ),
        Buffer.from([0x00, 0x00, 0x00, 0x00]),
      ]);
      const fdPng = new FormData();
      fdPng.append("file", new Blob([validPng], { type: "image/png" }), "stnk_test.png");
      fdPng.append("orderNo", order.orderNo);
      fdPng.append("documentType", "STNK Asli");
      fdPng.append("metadata", JSON.stringify({ documentKey: "stnk", phase: "BEFORE" }));

      const upRes1 = await fetch(`${baseUrl}/api/documents/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${svpToken}` },
        body: fdPng,
      });
      assert.strictEqual(upRes1.status, 201);
      const upJson1 = (await upRes1.json()) as any;
      assert.strictEqual(upJson1.success, true);
      assert.ok(upJson1.data.uploadedById && upJson1.data.uploadedById !== "undefined", "uploadedById must resolve userId instead of 'undefined'");

      // JPEG with trailing padding > 32 bytes after EOI 0xFFD9
      const jpegHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]);
      const jpegBody = Buffer.alloc(120, 0x11);
      const jpegEoiAndTrailing = Buffer.concat([Buffer.from([0xff, 0xd9]), Buffer.alloc(128, 0x22)]);
      const validJpg = Buffer.concat([jpegHeader, jpegBody, jpegEoiAndTrailing]);

      const fdJpg = new FormData();
      fdJpg.append("file", new Blob([validJpg], { type: "image/jpeg" }), "ktp_camera.jpg");
      fdJpg.append("orderNo", order.orderNo);
      fdJpg.append("documentType", "KTP Pemilik Asli");
      fdJpg.append("metadata", JSON.stringify({ documentKey: "ktp", phase: "BEFORE" }));

      const upRes2 = await fetch(`${baseUrl}/api/documents/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${svpToken}` },
        body: fdJpg,
      });
      assert.strictEqual(upRes2.status, 201);

      // Update order clientDocuments with status "Sudah Diunggah"
      const putRes = await fetch(`${baseUrl}/api/orders/${order.orderNo}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${svpToken}`,
        },
        body: JSON.stringify({
          clientDocuments: {
            stnk: {
              name: "stnk_test.png",
              status: "Sudah Diunggah",
              fileUrl: upJson1.data.fileUrl || `/api/documents/${upJson1.data.id}/preview`,
              documentId: upJson1.data.id,
              fileType: "image",
            },
          },
        }),
      });
      assert.strictEqual(putRes.status, 200);
      const putJson = (await putRes.json()) as any;
      assert.strictEqual(putJson.data.clientDocuments?.stnk?.status, "Sudah Diunggah");
    });

    // Rows 34, 35, 37, 38: Stage 5 Verify Cost (stay Stage 5) -> Advance Stage 6 -> Approve Docs Stage 6 (stay Stage 6) -> Advance Stage 7 -> Archive Stage 8 without attachments
    await t.test("Rows 31..35, 37..38: Stage 5 Simpan Rekonsiliasi & Stage 6 Setujui Dokumen decouple save from stage advance cleanly with zero double transactions", async () => {
      const { order } = orderService.createOrderWithIdempotency(
        {
          customer: "Stage 5-8 Flow Client",
          nomorHP: "081234560020",
          layanan: "Mutasi Antar Samsat",
          nopol: "B 3435 R34",
          metodeLayanan: "Datang Langsung",
          wilayahSamsatAsal: "Jakarta Timur",
          wilayahSamsatTujuan: "Jakarta Selatan",
          biayaJasa: 350000,
          pkb: 800000,
          swdkllj: 143000,
          totalEstimasi: 1293000,
          payment: {
            tipePembayaran: "Bayar di Awal",
            metodePembayaran: "Cash",
            nominalDibayarAwal: 1500000,
            dibayar: 1500000,
            totalBiaya: 1293000,
          },
        } as any,
        spvActor
      );

      // Advance Stage 3 -> Stage 4 -> Stage 5
      orderService.advanceOrder(
        order.orderNo,
        "Proses Samsat",
        {
          documentsVerified: true,
          samsatMessengerId: "EMP-0001",
          samsatMessengerName: "Admin SVP",
          samsatProcesses: [{ id: "comp-1", name: "Cek Fisik", status: "COMPLETED" }],
        } as any,
        spvActor
      );
      dbOrderRepository.updateOrder(order.orderNo, {
        samsatProcesses: [{ id: "comp-1", name: "Cek Fisik", status: "COMPLETED", isCompleted: true } as any],
        samsatPickupMessengerId: "EMP-0001",
        samsatPickupMessengerName: "Admin SVP",
      });
      orderService.completeSamsatProcess(order.orderNo, { takeover: true }, spvActor);
      orderService.completeSamsatPickupTask(order.orderNo, spvActor, { takeover: true });
      orderService.advanceOrder(order.orderNo, "Verifikasi Ulang", { samsatCompletedAt: new Date().toISOString() }, spvActor);

      // Attempt advance Stage 5 -> 6 before verifying docs on Stage 5 -> blocked 400 DOCUMENTS_NOT_VERIFIED
      dbOrderRepository.updateOrder(order.orderNo, { documentsVerified: false });
      const blockedAdvRes = await fetch(`${baseUrl}/api/orders/${order.orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ targetStage: "Supervisi", updates: {} }),
      });
      assert.strictEqual(blockedAdvRes.status, 400);
      const blockedAdvJson = (await blockedAdvRes.json()) as any;
      assert.strictEqual(blockedAdvJson.error?.code, "DOCUMENTS_NOT_VERIFIED");

      // Approve Stage 5 documents (stays Stage 5)
      const docApp5Res = await fetch(`${baseUrl}/api/orders/${order.orderNo}/approve-documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ stage: 5, snapshotDocs: ["stnk.pdf"] }),
      });
      assert.strictEqual(docApp5Res.status, 200);

      // Call verify-cost (Simpan Rekonsiliasi) twice with changed biayaJasa -> stays Stage 5, no duplicate invoices/profits
      const invBeforeCount = testDb.prepare("SELECT COUNT(*) as cnt FROM finance_invoices WHERE order_no = ?").get(order.orderNo) as { cnt: number };
      assert.strictEqual(invBeforeCount.cnt, 1);

      const vc1Res = await fetch(`${baseUrl}/api/orders/${order.orderNo}/verify-cost`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          finalBiayaJasa: 400000,
          finalBiayaAntarJemput: 0,
          finalBiayaLainnya: 50000,
          finalBiayaSamsat: 1000000,
          finalTotalBiaya: 1450000,
          mutasiKeluarLegalisir: 50000,
          mutasiMasukCetakNotice: 35000,
        }),
      });
      assert.strictEqual(vc1Res.status, 200);
      const vc1Json = (await vc1Res.json()) as any;
      assert.strictEqual(vc1Json.data.currentStep, 5, "Simpan Rekonsiliasi MUST keep order on Stage 5");
      assert.strictEqual(vc1Json.data.isVerified, true);
      assert.strictEqual(vc1Json.data.isCostVerified, true);
      assert.strictEqual(vc1Json.data.finalCost, 1450000);

      // Reconcile again (re-edit cost) & verify UI financeStore.syncFinalCostToFinance creates zero duplicate profit rows
      orderStore.syncFinalCostToFinance(order.orderNo, 1450000, 1000000, 400000);
      orderStore.syncFinalCostToFinance(order.orderNo, 1400000, 950000, 400000);
      const invAfterCount = testDb.prepare("SELECT COUNT(*) as cnt FROM finance_invoices WHERE order_no = ?").get(order.orderNo) as { cnt: number };
      assert.strictEqual(invAfterCount.cnt, 1, "Multiple reconciliations must never create duplicate invoices");

      const vc2Res = await fetch(`${baseUrl}/api/orders/${order.orderNo}/verify-cost`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          finalBiayaJasa: 400000,
          finalBiayaAntarJemput: 0,
          finalBiayaLainnya: 0,
          finalBiayaSamsat: 1000000,
          finalTotalBiaya: 1400000,
        }),
      });
      assert.strictEqual(vc2Res.status, 200);

      // Now click Lanjut Proses (Stage 5 -> Stage 6)
      const adv6Res = await fetch(`${baseUrl}/api/orders/${order.orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ targetStage: "Supervisi", updates: {} }),
      });
      assert.strictEqual(adv6Res.status, 200);
      const adv6Json = (await adv6Res.json()) as any;
      assert.strictEqual(adv6Json.data.currentStep, 6);

      // Stage 6: Approve documents by SVP ONLY -> stays Stage 6 (Row 35)
      const docApp6Res = await fetch(`${baseUrl}/api/orders/${order.orderNo}/approve-documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({ stage: 6, snapshotDocs: ["stnk.pdf"] }),
      });
      assert.strictEqual(docApp6Res.status, 200);
      const docApp6Json = (await docApp6Res.json()) as any;
      assert.strictEqual(docApp6Json.data.currentStep, 6, "Setujui Dokumen Stage 6 MUST stay on Stage 6 until Lanjut Proses");
      assert.strictEqual(docApp6Json.data.approvedBySpv, true);
      assert.strictEqual(docApp6Json.data.documentApproval?.stage6Approved, true);

      // Stage 6 -> Stage 7 via Lanjut Proses (SVP)
      const adv7Res = await fetch(`${baseUrl}/api/orders/${order.orderNo}/advance`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({ targetStage: "Pengantaran", updates: {} }),
      });
      assert.strictEqual(adv7Res.status, 200);
      const adv7Json = (await adv7Res.json()) as any;
      assert.strictEqual(adv7Json.data.currentStep, 7);

      // Stage 7 -> Stage 8 -> Archive WITHOUT attachments (Row 37 & 38)
      orderService.completeDeliveryTask(order.orderNo, { receiverName: "Customer Penerima" }, spvActor);
      orderService.advanceOrder(order.orderNo, "Dokumen Telah Diterima", { isReceived: true }, spvActor);
      const archived = orderService.archiveOrder(order.orderNo, spvActor);
      assert.strictEqual(archived, true);
      const dbOrd = dbOrderRepository.getByOrderNo(order.orderNo);
      assert.strictEqual(dbOrd?.isArchived, true);
      assert.strictEqual(dbOrd?.statusPengerjaan, "Selesai");
    });

    // Source verification for UI requirements (Rows 29, 30, 31, 32, 33, 34, 35, 37, 38, 39)
    await t.test("UI Contract Verification across OrderTracking.tsx and OrderHistory.tsx", () => {
      const trackingSrc = fs.readFileSync(path.resolve("src/app/components/OrderTracking.tsx"), "utf8");
      const historySrc = fs.readFileSync(path.resolve("src/app/components/OrderHistory.tsx"), "utf8");

      // Row 29: Sudah Diunggah
      assert.ok(trackingSrc.includes('status: "Sudah Diunggah"'), "Stage 3 upload status must be 'Sudah Diunggah'");
      // Row 30: Stage 4 dynamic ETA
      assert.ok(trackingSrc.includes("formatEtaLabel"), "Stage 4 table must use formatEtaLabel");
      assert.ok(trackingSrc.includes('Segera (< 30 menit)'), "Stage 4 ETA must support Segera (< 30 menit)");
      // Rows 31..33: Stage 5 Ringkasan, both Mutasi Keluar & Masuk, removed Item Biaya Tambahan & Alasan
      assert.ok(trackingSrc.includes("Ringkasan Order & Rincian Biaya"), "Stage 5/6 must render Ringkasan Order & Rincian Biaya");
      assert.ok(trackingSrc.includes("Rincian Item Mutasi Keluar") && trackingSrc.includes("Rincian Item Mutasi Masuk"));
      assert.ok(!trackingSrc.includes("Item Biaya Tambahan yang Terlewat"), "Must remove Item Biaya Tambahan yang Terlewat");
      assert.ok(!trackingSrc.includes("Alasan / Sumber Status Pembayaran"), "Must remove Alasan / Sumber Status Pembayaran");
      assert.ok(!trackingSrc.includes("Kurang Bayar (Outstanding)"), "Must simplify payment status box");
      assert.ok(trackingSrc.includes("Masuk ke tab Belum & Kurang Bayar untuk pelunasan"));
      assert.ok(trackingSrc.includes("Masuk ke tab Cashback Terpending untuk pengembalian dana"));
      assert.ok(trackingSrc.includes("Masuk ke Profit Terpending hingga proses pengurusan selesai"));
      // Rows 34 & 35: Lanjut Proses beside Verifikasi Ulang & Supervisi
      assert.ok(trackingSrc.includes("handleSaveReconciliationOnly"));
      assert.ok(trackingSrc.includes("handleAdvanceFromVerifikasiUlang"));
      assert.ok(trackingSrc.includes("handleAdvanceFromSupervisi"));
      assert.ok(trackingSrc.includes("Setujui Dokumen"));
      // Rows 37 & 38: Stage 8 cleanups
      assert.ok(!trackingSrc.includes("Dokumen Hasil Samsat (AFTER Docs)"));
      assert.ok(!trackingSrc.includes("handleUploadStage8Proof"));
      // Row 39: OrderHistory export removal
      assert.ok(!historySrc.includes("handleExportCSV"), "OrderHistory must remove handleExportCSV");
      assert.ok(!historySrc.includes("handleExportPDF"), "OrderHistory must remove handleExportPDF");
      assert.ok(!historySrc.includes("FileDown"), "OrderHistory must remove FileDown icon");

      // Keep financeStore reference live in test
      assert.ok(financeStore);
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
