import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { dbSystemSettingsRepository } from "../server/src/repositories/dbSystemSettingsRepository";
import { validateOrderPricingSanity } from "../server/src/utils/pricingSanityCheck";
import { estimationService } from "../server/src/services/estimationService";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import { evaluateFormulaSpec } from "../src/domain/estimation/formulaBuilder";
import { systemSettingsStore } from "../src/app/data/systemSettingsStore";

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const app = createApp();
    const server = http.createServer(app);
    server.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://localhost:${port}` });
    });
  });
}

async function loginAsSvp(baseUrl: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(res.status, 200);
  const body = (await res.json()) as any;
  return body.data.token;
}

test("PHASE 2H BUSINESS CONFIGURATION REVIEW & SSOT COMPLETION SUITE (Isolated DB)", async (t) => {
  const { server, baseUrl } = await startTestServer();

  try {
    const svpToken = await loginAsSvp(baseUrl);
    initializeSchema(db);

    await t.test("1. GET /api/settings/ssot returns 7-group live diagnostics & preserves PENDING_APPROVAL without auto-picking", async () => {
      const res = await fetch(`${baseUrl}/api/settings/ssot`, {
        headers: { Authorization: `Bearer ${svpToken}` },
      });
      assert.strictEqual(res.status, 200);
      const body = (await res.json()) as any;
      assert.strictEqual(body.success, true);

      const { settings, regionalRules, diagnostics, activePaymentMethods } = body.data;
      assert.ok(Array.isArray(settings) && settings.length >= 10);
      assert.ok(Array.isArray(regionalRules) && regionalRules.length >= 3);
      assert.ok(Array.isArray(activePaymentMethods));

      // Pending conflict settings MUST stay PENDING_APPROVAL and isConfigured=false
      for (const pendingKey of [
        "company_profile",
        "primary_invoice_payment_method_id",
        "public_pricing_policy",
        "transaction_default_policy",
        "service_baseline_conflict_registry",
      ]) {
        const row = settings.find((s: any) => s.key === pendingKey);
        assert.ok(row, `Setting '${pendingKey}' must exist in SSOT payload`);
        assert.strictEqual(row.approvalStatus, "PENDING_APPROVAL", `'${pendingKey}' must stay PENDING_APPROVAL`);
        assert.ok(
          typeof row.conflictNotes === "string" && row.conflictNotes.length > 0,
          `'${pendingKey}' must expose conflictNotes`
        );
      }

      const companyRow = settings.find((s: any) => s.key === "company_profile");
      assert.strictEqual(companyRow.isConfigured, false, "company_profile must not pretend configured before SVP approval");
      assert.ok(
        companyRow.conflictNotes.includes("021-83715981") &&
          companyRow.conflictNotes.includes("0812-3456-7890") &&
          companyRow.conflictNotes.includes("0812-1980-1888"),
        "company_profile conflictNotes must disclose all 3 conflicting address/phone sources"
      );

      // Extended Phase 2H diagnostics must expose full lists & counts
      assert.ok(Array.isArray(diagnostics.nullR2Items), "diagnostics.nullR2Items must be array");
      assert.ok(Array.isArray(diagnostics.mutasiTestItems), "diagnostics.mutasiTestItems must be array");
      assert.ok(Array.isArray(diagnostics.serviceStandards), "diagnostics.serviceStandards must be array");
      assert.ok(diagnostics.legacyTableCounts && typeof diagnostics.legacyTableCounts === "object");
      assert.strictEqual(typeof diagnostics.placeholderSamsatCount, "number");

      // Store billing resolver must report PENDING APPROVAL until both company_profile & primary_invoice_payment_method_id approved
      const defaultBilling = systemSettingsStore.resolveInvoiceBillingProfile(activePaymentMethods);
      assert.strictEqual(defaultBilling.isConfigured, false);
      assert.strictEqual(defaultBilling.isPendingApproval, true);
      assert.ok(defaultBilling.conflictSummary.length >= 2);
    });

    await t.test("2. DB SSOT rules drive Formula AST operands, estimation engine, process SLA minutes & R2/R4 separation", async () => {
      // Approve RULE-JABAR-ALL-DEFAULT with custom multipliers
      const rulePut = await fetch(`${baseUrl}/api/settings/ssot/regional-rules/RULE-JABAR-ALL-DEFAULT`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({
          pkbSplitRatio: 0.4,
          pkbBaruMultiplier: 1.5,
          opsenPkbMultiplier: 0.5,
          overdueMonthOffset: 1,
          approvalStatus: "APPROVED",
        }),
      });
      assert.strictEqual(rulePut.status, 200);
      const approvedRule = ((await rulePut.json()) as any).data;

      // FormulaBuilder AST operands a1.faktorWilayahPkbBaru & a1.faktorWilayahOpsenPkb MUST reflect approved DB multipliers
      const evalPkbBaru = evaluateFormulaSpec(
        {
          primary: { section: "FIXED", variableKey: "", fixedValue: 1_000_000 },
          steps: [{ op: "*", section: "A1", variableKey: "a1.faktorWilayahPkbBaru" }],
        } as any,
        {
          pkbDasar: 1_000_000,
          tahunTunggakan: 0,
          bulanTunggakan: 1,
          bulanKalender: 12,
          tahunMasaBerlakuStnk: 0,
          hariMasaBerlakuStnk: 0,
          njkb: 0,
          isJabar: true,
          isFreePenalty: false,
          isFreeBbn: true,
          approvedRegionalRule: approvedRule,
          template: estimationService.getTemplateById("template-bbn-r4")!,
          allComponents: [],
        }
      );
      assert.strictEqual(evalPkbBaru.valid, true, evalPkbBaru.error || "evalPkbBaru must be valid");
      // 0.4 split ratio * 1.5 pkbBaruMultiplier = 0.6 -> 1_000_000 * 0.6 = 600_000
      assert.strictEqual(evalPkbBaru.value, 600_000, "AST a1.faktorWilayahPkbBaru must compute 0.4 * 1.5 = 0.6 from approved DB rule");

      const evalOpsen = evaluateFormulaSpec(
        {
          primary: { section: "FIXED", variableKey: "", fixedValue: 1_000_000 },
          steps: [{ op: "*", section: "A1", variableKey: "a1.faktorWilayahOpsenPkb" }],
        } as any,
        {
          pkbDasar: 1_000_000,
          tahunTunggakan: 0,
          bulanTunggakan: 1,
          bulanKalender: 12,
          tahunMasaBerlakuStnk: 0,
          hariMasaBerlakuStnk: 0,
          njkb: 0,
          isJabar: true,
          isFreePenalty: false,
          isFreeBbn: true,
          approvedRegionalRule: approvedRule,
          template: estimationService.getTemplateById("template-bbn-r4")!,
          allComponents: [],
        }
      );
      assert.strictEqual(evalOpsen.valid, true, evalOpsen.error || "evalOpsen must be valid");
      assert.strictEqual(evalOpsen.value, 500_000, "AST a1.faktorWilayahOpsenPkb must read 0.5 from approved DB rule");

      // R2 vs R4 separation: distinct templates / fee profiles remain separated
      const tplR4 = estimationService.getTemplateById("template-bbn-r4")!;
      const tplR2 = estimationService.getTemplateById("template-bbn-r2")!;
      const estR4 = calculateEstimation(
        {
          pkbDasar: 2_000_000,
          tanggalJatuhTempo: "2026-10-01",
          tanggalEstimasi: "2026-12-01",
          programSamsat: "NORMAL",
          wilayahAsal: "Depok",
          provinsiAsal: "Jawa Barat",
          approvedRegionalRule: approvedRule,
        },
        { ...tplR4, biayaJasa: 750_000, components: tplR4.components.map((c) => (c.category === "JASA" ? { ...c, defaultValue: 750_000 } : c)) }
      );
      const estR2 = calculateEstimation(
        {
          pkbDasar: 400_000,
          tanggalJatuhTempo: "2026-10-01",
          tanggalEstimasi: "2026-12-01",
          programSamsat: "NORMAL",
          wilayahAsal: "Depok",
          provinsiAsal: "Jawa Barat",
          approvedRegionalRule: approvedRule,
        },
        { ...tplR2, biayaJasa: 450_000, components: tplR2.components.map((c) => (c.category === "JASA" ? { ...c, defaultValue: 450_000 } : c)) }
      );
      assert.notStrictEqual(estR4.totalEstimasi, estR2.totalEstimasi);
      assert.ok(estR4.totalAdminDanJasa >= 750_000, "R4 totalAdminDanJasa must reflect R4 750k jasa");
      assert.ok(estR2.totalAdminDanJasa >= 450_000 && estR2.totalAdminDanJasa < estR4.totalAdminDanJasa, "R2 totalAdminDanJasa must reflect lower R2 450k jasa");

      // Update default_process_duration_minutes in DB to 45 and verify public tracking reflects 45 min
      await fetch(`${baseUrl}/api/settings/ssot/default_process_duration_minutes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({ value: 45, approvalStatus: "APPROVED" }),
      });

      await fetch(`${baseUrl}/api/pricing/services/perpanjangan-1-tahun:samsat-jakarta-timur`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({
          id: "perpanjangan-1-tahun:samsat-jakarta-timur",
          serviceId: "perpanjangan-1-tahun",
          serviceName: "Perpanjangan 1 Tahun",
          samsatId: "samsat-jakarta-timur",
          wilayah: "Jakarta Timur",
          biayaJasa: 250_000,
          biayaJasaR4: 250_000,
          biayaJasaR2: 180_000,
          jasaR4Enabled: true,
          jasaR2Enabled: true,
          biayaAntarJemput: 50_000,
          antarJemputEnabled: true,
          opsenPkb: { nominal: 143_000, enabled: true },
          active: true,
        }),
      });

      const orderRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": "p2h-dur-test-01" },
        body: JSON.stringify({
          customer: "Test Durasi 45m",
          nomorHP: "081234567801",
          serviceId: "svc-perp-1th",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Datang Langsung",
          tipeKendaraan: "Mobil",
          nopol: "B 2045 DUR",
          namaPemilik: "Test Durasi 45m",
          kepemilikanKendaraan: "Pribadi",
          tahunKendaraan: 2022,
          pkbBerlakuSd: "2026-12-01",
          nominalPkbTerakhir: 1_500_000,
        }),
      });
      assert.strictEqual(orderRes.status, 201);
      const createdOrderNo = ((await orderRes.json()) as any).data.orderNo;

      // Attach a samsat process item with omitted duration so public tracking falls back to DB setting (45 min)
      const storedOrder = dbOrderRepository.getByOrderNo(createdOrderNo)!;
      db.prepare("UPDATE orders SET data_json = ? WHERE order_no = ?").run(
        JSON.stringify({
          ...storedOrder,
          samsatProcesses: [{ id: "proc-1", name: "Cek Fisik Samsat", status: "IN_PROGRESS", urutan: 1 }],
        }),
        createdOrderNo
      );

      const trackRes = await fetch(
        `${baseUrl}/api/v1/public/orders/${encodeURIComponent(createdOrderNo)}/tracking?nopol=B2045DUR`
      );
      assert.strictEqual(trackRes.status, 200);
      const tracked = ((await trackRes.json()) as any).data;
      assert.strictEqual(tracked.samsatProcesses?.[0]?.estimasiDurasiMenit, 45);

      // Restore defaults cleanly
      await fetch(`${baseUrl}/api/settings/ssot/default_process_duration_minutes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({ value: 30, approvalStatus: "APPROVED" }),
      });
      await fetch(`${baseUrl}/api/settings/ssot/regional-rules/RULE-JABAR-ALL-DEFAULT`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({
          pkbSplitRatio: null,
          pkbBaruMultiplier: null,
          opsenPkbMultiplier: null,
          overdueMonthOffset: null,
          approvalStatus: "PENDING_APPROVAL",
        }),
      });
    });

    await t.test("3. Unconfigured required settings surface explicit unconfigured status without silent hardcoded assumptions", async () => {
      // Clear min_office_fee approval in isolated DB -> pricingSanityCheck must emit UNCONFIGURED
      db.prepare("UPDATE system_settings SET approval_status = 'PENDING_APPROVAL' WHERE key = 'min_office_fee'").run();
      try {
        const check = validateOrderPricingSanity({ totalBiaya: 50_000, nominalPkbTerakhir: 0 });
        assert.strictEqual(check.thresholdsSource, "UNCONFIGURED");
      } finally {
        db.prepare("UPDATE system_settings SET approval_status = 'APPROVED' WHERE key = 'min_office_fee'").run();
      }

      // Clear SLA metadata on svc-perp-5th -> public tracking reports explicit unconfigured notice
      const prevSvc = db.prepare("SELECT estimasi_hari_min, estimasi_hari_max, estimasi_durasi_label FROM services WHERE id = 'svc-perp-5th'").get() as any;
      db.prepare("UPDATE services SET estimasi_hari_min = NULL, estimasi_hari_max = NULL, estimasi_durasi_label = NULL WHERE id = 'svc-perp-5th'").run();

      try {
        await fetch(`${baseUrl}/api/pricing/services/perpanjangan-5-tahun:samsat-jakarta-timur`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
          body: JSON.stringify({
            id: "perpanjangan-5-tahun:samsat-jakarta-timur",
            serviceId: "perpanjangan-5-tahun",
            serviceName: "Perpanjangan 5 Tahun",
            samsatId: "samsat-jakarta-timur",
            wilayah: "Jakarta Timur",
            biayaJasa: 350_000,
            biayaJasaR4: 350_000,
            biayaJasaR2: 250_000,
            jasaR4Enabled: true,
            jasaR2Enabled: true,
            biayaAntarJemput: 50_000,
            antarJemputEnabled: true,
            opsenPkb: { nominal: 143_000, enabled: true },
            active: true,
          }),
        });

        const oRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": "p2h-unconf-sla-01" },
          body: JSON.stringify({
            customer: "Test Unconf SLA",
            nomorHP: "081234567802",
            serviceId: "svc-perp-5th",
            samsatAsalId: "samsat-jakarta-timur",
            metodeLayanan: "Datang Langsung",
            tipeKendaraan: "Mobil",
            nopol: "B 2099 UNC",
            namaPemilik: "Test Unconf SLA",
            kepemilikanKendaraan: "Pribadi",
            tahunKendaraan: 2021,
            pkbBerlakuSd: "2026-12-01",
            nominalPkbTerakhir: 1_500_000,
          }),
        });
        assert.strictEqual(oRes.status, 201);
        const ordNo = ((await oRes.json()) as any).data.orderNo;

        const trRes = await fetch(`${baseUrl}/api/v1/public/orders/${encodeURIComponent(ordNo)}/tracking?nopol=B2099UNC`);
        assert.strictEqual(trRes.status, 200);
        const trData = ((await trRes.json()) as any).data;
        const step4 = (trData.timeline || []).find((x: any) => x.step === 4);
        assert.strictEqual(step4?.estimasiHari, 0);
        assert.strictEqual(step4?.estimasiDurasi, "Estimasi pengerjaan belum dikonfigurasi pada Master Layanan");
      } finally {
        db.prepare(
          "UPDATE services SET estimasi_hari_min = ?, estimasi_hari_max = ?, estimasi_durasi_label = ? WHERE id = 'svc-perp-5th'"
        ).run(prevSvc?.estimasi_hari_min ?? 3, prevSvc?.estimasi_hari_max ?? 5, prevSvc?.estimasi_durasi_label ?? "Estimasi pengerjaan: 3–5 Hari Kerja");
      }
    });

    await t.test("4. Historical order and invoice snapshots remain 100% immutable after SSOT settings and tariffs mutate", async () => {
      await fetch(`${baseUrl}/api/settings/ssot/invoice_due_days`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({ value: 7, approvalStatus: "APPROVED" }),
      });

      const createRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": "p2h-hist-imm-01" },
        body: JSON.stringify({
          customer: "Snapshot Immutable User",
          nomorHP: "081234567803",
          serviceId: "svc-perp-1th",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Datang Langsung",
          tipeKendaraan: "Mobil",
          nopol: "B 2088 IMM",
          namaPemilik: "Snapshot Immutable User",
          kepemilikanKendaraan: "Pribadi",
          tahunKendaraan: 2022,
          pkbBerlakuSd: "2026-12-01",
          nominalPkbTerakhir: 1_500_000,
        }),
      });
      assert.strictEqual(createRes.status, 201);
      const histOrderNo = ((await createRes.json()) as any).data.orderNo;

      const beforeOrder = dbOrderRepository.getByOrderNo(histOrderNo)!;
      const beforeInv = dbFinanceRepository.getInvoiceByOrderNo(histOrderNo)! as any;
      const beforeOrderJson = (db.prepare("SELECT data_json FROM orders WHERE order_no = ?").get(histOrderNo) as any).data_json;

      // Now mutate SSOT due days, min_office_fee, and service tariff AFTER order creation
      await fetch(`${baseUrl}/api/settings/ssot/invoice_due_days`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({ value: 21, approvalStatus: "APPROVED" }),
      });
      await fetch(`${baseUrl}/api/pricing/services/perpanjangan-1-tahun:samsat-jakarta-timur`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({
          id: "perpanjangan-1-tahun:samsat-jakarta-timur",
          serviceId: "perpanjangan-1-tahun",
          serviceName: "Perpanjangan 1 Tahun",
          samsatId: "samsat-jakarta-timur",
          wilayah: "Jakarta Timur",
          biayaJasa: 999_000,
          biayaJasaR4: 999_000,
          biayaJasaR2: 777_000,
          jasaR4Enabled: true,
          jasaR2Enabled: true,
          biayaAntarJemput: 50_000,
          antarJemputEnabled: true,
          opsenPkb: { nominal: 143_000, enabled: true },
          active: true,
        }),
      });

      const afterOrder = dbOrderRepository.getByOrderNo(histOrderNo)!;
      const afterInv = dbFinanceRepository.getInvoiceByOrderNo(histOrderNo)! as any;
      const afterOrderJson = (db.prepare("SELECT data_json FROM orders WHERE order_no = ?").get(histOrderNo) as any).data_json;

      assert.strictEqual(afterOrder.biayaJasa, beforeOrder.biayaJasa);
      assert.strictEqual(afterOrder.totalBiaya, beforeOrder.totalBiaya);
      assert.strictEqual(afterOrderJson, beforeOrderJson, "Historical orders.data_json must remain bit-for-bit immutable");
      assert.strictEqual(afterInv.totalTagihan, beforeInv.totalTagihan);
      assert.strictEqual(afterInv.jatuhTempo, beforeInv.jatuhTempo, "Historical invoice due date must stay untouched");

      // Restore invoice_due_days=7
      await fetch(`${baseUrl}/api/settings/ssot/invoice_due_days`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({ value: 7, approvalStatus: "APPROVED" }),
      });
    });

    await t.test("5. 7-Group Review UI & Print/WA Dialogs consume DB SSOT without hardcoded fallback illusions", () => {
      const reviewPanelSrc = fs.readFileSync(
        path.join(process.cwd(), "src/app/components/settings/Phase2hPendingReviewPanel.tsx"),
        "utf-8"
      );
      for (const groupNo of [1, 2, 3, 4, 5, 6, 7]) {
        assert.ok(reviewPanelSrc.includes(`groupNo: ${groupNo}`), `Review panel must define Group ${groupNo}`);
      }
      for (const requiredHeading of [
        "Nilai dari Seluruh Sumber Lama & Lokasi Asal",
        "Consumer Terdampak",
        "Dampak terhadap Kalkulasi / Transaksi",
        "Konflik Belum Diselesaikan",
      ]) {
        assert.ok(reviewPanelSrc.includes(requiredHeading), `Review panel must render '${requiredHeading}'`);
      }

      const ssotPanelSrc = fs.readFileSync(
        path.join(process.cwd(), "src/app/components/settings/SystemSsotSettingsPanel.tsx"),
        "utf-8"
      );
      assert.ok(ssotPanelSrc.includes("Phase2hPendingReviewPanel"));
      assert.ok(ssotPanelSrc.includes("Review 7 Kelompok Pending"));

      for (const dialogRel of [
        "src/app/components/InvoiceA5Dialog.tsx",
        "src/app/components/KwitansiA5Dialog.tsx",
        "src/app/components/VoucherRefundDialog.tsx",
        "src/app/components/DetailOrderPrintDialog.tsx",
        "src/app/components/OrderHistoryDocumentDialog.tsx",
        "src/app/components/FinanceContent.tsx",
      ]) {
        const src = fs.readFileSync(path.join(process.cwd(), dialogRel), "utf-8");
        assert.ok(
          src.includes("resolveInvoiceBillingProfile") || src.includes("useSystemSettings"),
          `${dialogRel} must consume DB SSOT billing profile`
        );
      }
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
