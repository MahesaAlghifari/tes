import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createApp } from "../server/src/app";
import { getDb } from "../server/src/database/db";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbPermissionRepository } from "../server/src/repositories/dbPermissionRepository";
import { orderService } from "../server/src/services/orderService";
import { APP_CONFIG } from "../src/app/config/appConfig";
import { ApiOrderProvider } from "../src/data/api/apiOrderProvider";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { orderStore } from "../src/app/data/orderStore";
import {
  formatDeliveryAddressDisplay,
  normalizeDisplayStructuredAddress,
  resolveStage7HandoverDisplay,
} from "../src/domain/order/stageDeliveryProjection";

test("Batch 2 (BUG-006 & BUG-007): Stage 7 Delivery Address Display & Save-Only Direct Handover Suite", async (t) => {
  await t.test("BUG-006 — formatDeliveryAddressDisplay handles complete, partial, legacy, empty, Datang Langsung, duplicates, and placeholders", () => {
    // 1. Structured address lengkap
    const fullOrder: any = {
      metodeLayanan: "Antar Jemput",
      alamatPengantaran: {
        detail: "Jl. Rawamangun Muka",
        nomor: "14B",
        rtRw: "004/009",
        kelurahan: "Rawamangun",
        kecamatan: "Pulo Gadung",
        kota: "Jakarta Timur",
        landmark: "Sebelah Apotek",
      },
    };
    assert.strictEqual(
      formatDeliveryAddressDisplay(fullOrder),
      "Jl. Rawamangun Muka, No. 14B, RT/RW 004/009, Rawamangun, Pulo Gadung, Jakarta Timur"
    );

    // 2. Structured address parsial (beberapa field "-" / kosong)
    const partialOrder: any = {
      metodeLayanan: "Antar Jemput",
      alamatPengantaran: {
        detail: "Jl. Pemuda",
        nomor: "-",
        rtRw: "",
        kelurahan: "--",
        kecamatan: "Matraman",
        kota: "Jakarta Timur",
      },
    };
    assert.strictEqual(
      formatDeliveryAddressDisplay(partialOrder),
      "Jl. Pemuda, Matraman, Jakarta Timur"
    );

    // 3. Placeholder structured address ("Alamat pengantaran belum diisi") with valid legacy detailAlamatPengembalian
    const legacyFallbackOrder: any = {
      metodeLayanan: "Antar Jemput",
      alamatPengantaran: {
        detail: "Alamat pengantaran belum diisi",
        nomor: "",
        rtRw: "",
        kelurahan: "",
        kecamatan: "",
        kota: "Jakarta Barat",
      },
      detailAlamatPengembalian: "Komplek Puri Indah Blok C2",
      domisiliPengembalian: "Jakarta Barat",
    };
    assert.strictEqual(
      formatDeliveryAddressDisplay(legacyFallbackOrder),
      "Komplek Puri Indah Blok C2, Jakarta Barat"
    );
    const cleanedModalAddr = normalizeDisplayStructuredAddress(legacyFallbackOrder.alamatPengantaran);
    assert.strictEqual(cleanedModalAddr?.detail, "", "Placeholder detail must be stripped for modal render");

    // 4. Alamat kosong seluruhnya (or placeholders only) -> clean fallback "Belum diisi"
    const emptyOrder: any = {
      metodeLayanan: "Antar Jemput",
      alamatPengantaran: {
        detail: "Alamat pengantaran belum diisi",
        nomor: "-",
        rtRw: "--",
        kelurahan: "Belum diisi",
        kecamatan: "",
        kota: "-",
      },
      detailAlamatPengembalian: "-",
    };
    assert.strictEqual(formatDeliveryAddressDisplay(emptyOrder), "Belum diisi");
    assert.strictEqual(formatDeliveryAddressDisplay(null), "Belum diisi");

    // 5. Datang Langsung without meaningful address -> "Ambil Langsung di Loket"
    const datangLangsungNoAddr: any = {
      metodeLayanan: "Datang Langsung",
      alamatPengantaran: {
        detail: "Alamat pengantaran belum diisi",
        nomor: "",
        rtRw: "",
        kelurahan: "",
        kecamatan: "",
        kota: "Jakarta Timur",
      },
    };
    assert.strictEqual(formatDeliveryAddressDisplay(datangLangsungNoAddr), "Ambil Langsung di Loket");

    // Datang Langsung WITH explicit address keeps explicit detail
    const datangLangsungExplicit: any = {
      metodeLayanan: "Datang Langsung",
      alamatPengantaran: {
        detail: "Loket Biro Jasa SUN89 (Ambil di Loket)",
        nomor: "",
        rtRw: "",
        kelurahan: "",
        kecamatan: "",
        kota: "Jakarta Timur",
      },
    };
    assert.strictEqual(
      formatDeliveryAddressDisplay(datangLangsungExplicit),
      "Loket Biro Jasa SUN89 (Ambil di Loket), Jakarta Timur"
    );

    // 6. Segmen alamat duplikat (detail sudah memuat kota/No. & kelurahan == kecamatan) -> deduplicated
    const duplicateSegmentsOrder: any = {
      metodeLayanan: "Antar Jemput",
      alamatPengantaran: {
        detail: "Jl. Sudirman No. 10, Jakarta Selatan",
        nomor: "10",
        rtRw: "",
        kelurahan: "Kebayoran Baru",
        kecamatan: "Kebayoran Baru",
        kota: "Jakarta Selatan",
      },
    };
    assert.strictEqual(
      formatDeliveryAddressDisplay(duplicateSegmentsOrder),
      "Jl. Sudirman No. 10, Jakarta Selatan, Kebayoran Baru"
    );
  });

  await t.test("BUG-007 — Direct handover saves receiver + relationship in Stage 7 WITHOUT advancing, then manual advance moves to Stage 8; courier flow preserved", async () => {
    const requestLog: Array<{ method: string; url: string }> = [];
    const app = createApp();
    const server = http.createServer((req, res) => {
      requestLog.push({ method: req.method || "", url: req.url || "" });
      app(req, res);
    });

    await new Promise<void>((resolveListen) => {
      server.listen(0, () => resolveListen());
    });

    const originalApiBaseUrl = APP_CONFIG.apiBaseUrl;
    const originalProvider = orderRepository.getProvider();
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    const baseUrl = `http://localhost:${port}`;
    APP_CONFIG.apiBaseUrl = `${baseUrl}/api`;

    const provider = new ApiOrderProvider(`${baseUrl}/api`);
    orderRepository.setProvider(provider);

    const storageMap = new Map<string, string>();
    const prevLocalStorage = (globalThis as any).localStorage;
    const prevWindow = (globalThis as any).window;
    const mockStorage = {
      getItem: (k: string) => (storageMap.has(k) ? storageMap.get(k)! : null),
      setItem: (k: string, v: string) => storageMap.set(k, String(v)),
      removeItem: (k: string) => storageMap.delete(k),
      clear: () => storageMap.clear(),
    };
    (globalThis as any).localStorage = mockStorage;
    (globalThis as any).window = { localStorage: mockStorage, dispatchEvent: () => true };

    try {
      const db = getDb();
      dbPermissionRepository.resetToDefaults();

      const loginUser = async (email: string, password: string) => {
        const res = await fetch(`${baseUrl}/api/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
        const body = (await res.json()) as any;
        assert.ok(body.success && body.data?.token, `Login failed for ${email}`);
        return { token: body.data.token as string, user: body.data.user };
      };

      const adminAuth = await loginUser("admin@birojasa.com", "admin123");
      const courierAuth = await loginUser("budi.messenger@birojasa.com", "messenger123");
      const empRow = db
        .prepare("SELECT id, nama_lengkap FROM employees WHERE status_karyawan != 'NONAKTIF' AND UPPER(jabatan) = 'MESSENGER' LIMIT 1")
        .get() as { id: string; nama_lengkap: string } | undefined;
      const messengerId = courierAuth.user?.employeeId || empRow?.id || "EMP-0004";
      const messengerName = courierAuth.user?.nama || empRow?.nama_lengkap || "Budi Santoso";

      // Create Stage 7 test order (Direct handover scenario)
      const directOrder = orderService.createOrder(
        {
          customer: "Siti Aminah",
          namaPemilik: "Siti Aminah",
          nomorHP: "081234500001",
          layanan: "Perpanjangan 1 Tahun",
          metodeLayanan: "Datang Langsung",
          nopol: "B 8899 B2",
          biayaJasa: 150000,
          pkb: 300000,
          swdkllj: 143000,
          totalEstimasi: 593000,
          alamatPengantaran: {
            detail: "Jl. Kelapa Gading Boulevard",
            nomor: "8",
            rtRw: "001/002",
            kelurahan: "Kelapa Gading",
            kecamatan: "Kelapa Gading",
            kota: "Jakarta Utara",
            landmark: "",
          },
          payment: {
            tipePembayaran: "Bayar di Akhir",
            metodePembayaran: "Tunai",
            totalBiaya: 593000,
            dibayar: 0,
            kurang: 593000,
            statusPembayaran: "Belum Lunas",
          },
        },
        adminAuth.user
      );

      dbOrderRepository.updateOrder(directOrder.orderNo, {
        currentStep: 7,
        currentStageName: "Pengantaran",
        approvedBySpv: true,
        isVerified: true,
        stage5CostVerified: true,
        costCompletenessStatus: "VERIFIED",
        deliveryStatus: "Belum Dijadwal",
        isReceived: false,
      } as any);

      storageMap.set("auth_token", adminAuth.token);
      storageMap.set("auth_user", JSON.stringify(adminAuth.user));
      await orderStore.refresh();

      requestLog.length = 0;

      // 1–7. Save direct handover via orderStore.completeDeliveryDirectAsync
      const savedHandover = await orderStore.completeDeliveryDirectAsync(directOrder.orderNo, {
        receiverName: "Bapak Hendra (Suami)",
        relationship: "Keluarga Serumah",
      });
      assert.ok(savedHandover && typeof savedHandover === "object");
      assert.strictEqual(savedHandover.deliveryStatus, "Dokumen Diserahkan");
      assert.strictEqual(savedHandover.isReceived, true);
      assert.strictEqual(savedHandover.receiverName, "Bapak Hendra (Suami)");
      assert.strictEqual(savedHandover.deliveryHandover?.recipientName, "Bapak Hendra (Suami)");
      assert.strictEqual(savedHandover.deliveryHandover?.relationship, "Keluarga Serumah");
      assert.strictEqual(savedHandover.currentStep, 7, "Order MUST stay at Stage 7 after direct handover save");
      assert.strictEqual(savedHandover.currentStageName, "Pengantaran");

      const persistedStage7 = dbOrderRepository.getByOrderNo(directOrder.orderNo)!;
      assert.strictEqual(persistedStage7.currentStep, 7);
      assert.strictEqual(persistedStage7.currentStageName, "Pengantaran");
      assert.strictEqual(persistedStage7.deliveryStatus, "Dokumen Diserahkan");
      assert.strictEqual(persistedStage7.isReceived, true);
      assert.strictEqual(persistedStage7.deliveryHandover?.relationship, "Keluarga Serumah");

      // Verify projection helper resolves saved recipient & relationship cleanly
      assert.deepEqual(resolveStage7HandoverDisplay(persistedStage7), {
        isDelivered: true,
        recipientName: "Bapak Hendra (Suami)",
        relationship: "Keluarga Serumah",
      });

      // Verify save ONLY called /delivery/complete and did NOT call /advance
      assert.ok(
        requestLog.some((r) => r.method === "POST" && r.url.includes(`/api/orders/${directOrder.orderNo}/delivery/complete`)),
        "Must call delivery/complete endpoint"
      );
      assert.strictEqual(
        requestLog.some((r) => r.url.includes("/advance")),
        false,
        "Direct handover save MUST NEVER call /advance automatically"
      );

      // 9. Manual advance ("Selesaikan Order" path) transitions cleanly from Stage 7 -> Stage 8
      const advanced = await orderStore.advanceOrderAsync(directOrder.orderNo, "Dokumen Telah Diterima", {
        tanggalDiterima: "2026-11-22",
      });
      assert.ok(advanced && typeof advanced === "object");
      assert.strictEqual(advanced.currentStep, 8);
      assert.strictEqual(advanced.currentStageName, "Dokumen Telah Diterima");
      assert.strictEqual(advanced.deliveryHandover?.relationship, "Keluarga Serumah");

      // 10. Existing Courier handover flow remains intact (stays Stage 7 after courier complete, manual advance -> Stage 8)
      const courierOrder = orderService.createOrder(
        {
          customer: "PT Kurir Jaya",
          namaPemilik: "PT Kurir Jaya",
          nomorHP: "081234500002",
          layanan: "Perpanjangan 1 Tahun",
          metodeLayanan: "Antar Jemput",
          nopol: "B 7788 KR",
          biayaJasa: 150000,
          pkb: 300000,
          swdkllj: 143000,
          biayaAntarJemput: 50000,
          totalEstimasi: 643000,
          payment: {
            tipePembayaran: "Bayar di Akhir",
            metodePembayaran: "Tunai",
            totalBiaya: 643000,
            dibayar: 0,
            kurang: 643000,
            statusPembayaran: "Belum Lunas",
          },
        },
        adminAuth.user
      );
      dbOrderRepository.updateOrder(courierOrder.orderNo, {
        currentStep: 7,
        currentStageName: "Pengantaran",
        approvedBySpv: true,
        isVerified: true,
        stage5CostVerified: true,
        costCompletenessStatus: "VERIFIED",
        isDeliveryScheduled: true,
        deliveryStatus: "Sedang Diantar",
        messengerPengantar: messengerName,
        deliveryMessengerId: messengerId,
        taskAcceptance: {
          "Pengantaran Dokumen": {
            status: "IN_PROGRESS",
            courierId: messengerId,
            courierName: messengerName,
            isLocked: true,
          },
        },
      } as any);

      storageMap.set("auth_token", courierAuth.token);
      storageMap.set("auth_user", JSON.stringify(courierAuth.user));
      const courierRes = await fetch(`${baseUrl}/api/orders/${courierOrder.orderNo}/delivery/complete`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${courierAuth.token}`,
        },
        body: JSON.stringify({}),
      });
      assert.strictEqual(courierRes.status, 200);
      const afterCourier = ((await courierRes.json()) as any).data;
      assert.strictEqual(afterCourier.currentStep, 7, "Courier delivery completion must keep order at Stage 7");
      assert.strictEqual(afterCourier.deliveryStatus, "Dokumen Diserahkan");
      assert.strictEqual(afterCourier.isReceived, true);

      storageMap.set("auth_token", adminAuth.token);
      storageMap.set("auth_user", JSON.stringify(adminAuth.user));
      const courierAdvance = await orderStore.advanceOrderAsync(courierOrder.orderNo, "Dokumen Telah Diterima", {
        tanggalDiterima: "2026-11-22",
      });
      assert.ok(courierAdvance && typeof courierAdvance === "object");
      assert.strictEqual(courierAdvance.currentStep, 8);
      assert.strictEqual(courierAdvance.currentStageName, "Dokumen Telah Diterima");
    } finally {
      APP_CONFIG.apiBaseUrl = originalApiBaseUrl;
      orderRepository.setProvider(originalProvider);
      (globalThis as any).localStorage = prevLocalStorage;
      (globalThis as any).window = prevWindow;
      server.close();
    }
  });

  await t.test("BUG-006 & BUG-007 — UI Wiring Contracts in OrderTracking.tsx", () => {
    const otSrc = readFileSync(resolve(process.cwd(), "src/app/components/OrderTracking.tsx"), "utf8");
    const directHandlerStart = otSrc.indexOf("const handleSaveDirectHandover = async");
    assert.ok(directHandlerStart !== -1, "handleSaveDirectHandover must be defined");
    const directHandlerEnd = otSrc.indexOf("// Stage 8 -> Riwayat Order", directHandlerStart);
    const directHandlerBody = otSrc.slice(directHandlerStart, directHandlerEnd);

    assert.ok(directHandlerBody.includes("canManage(7)"), "handleSaveDirectHandover must enforce RBAC Stage 7 permission");
    assert.ok(directHandlerBody.includes("completeDeliveryDirectAsync("), "handleSaveDirectHandover must call completeDeliveryDirectAsync");
    assert.ok(directHandlerBody.includes("relationship: resolvedRelationship"), "handleSaveDirectHandover must forward relationship");
    assert.strictEqual(directHandlerBody.includes("advanceOrderAsync"), false, "handleSaveDirectHandover MUST NOT call advanceOrderAsync");
    assert.strictEqual(directHandlerBody.includes('setCurrentTab("Dokumen Telah Diterima")'), false, "handleSaveDirectHandover MUST NOT switch tab to Stage 8");

    assert.ok(otSrc.includes("formatDeliveryAddressDisplay(order)"), "Stage 7 table must use formatDeliveryAddressDisplay(order)");
    assert.ok(otSrc.includes("Simpan Serah Terima Dokumen"), "Stage 7 modal button label must be Simpan Serah Terima Dokumen");
    assert.strictEqual(otSrc.includes("Simpan & Selesaikan Serah Terima (Ke Tahap 8)"), false, "Legacy auto-advance button label must be removed");
  });
});
