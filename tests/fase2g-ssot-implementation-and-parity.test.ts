import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import { dbSystemSettingsRepository } from "../server/src/repositories/dbSystemSettingsRepository";
import { dbFinanceRepository } from "../server/src/repositories/dbFinanceRepository";
import { validateOrderPricingSanity } from "../server/src/utils/pricingSanityCheck";
import { estimationService } from "../server/src/services/estimationService";
import { calculateEstimation, isJawaBaratRegion } from "../src/domain/estimation/estimationEngine";
import { buildVariableAuditInventory } from "../src/domain/estimation/variableAuditInventory";
import { isQuarantinedInvoice } from "../src/domain/finance/labaRugiCanonical";
import { resolveMessengerEmployeeId } from "../src/app/data/messengerTaskAdapter";
import { DEFAULT_R4_ANNUAL_TEMPLATE, DEFAULT_R2_ANNUAL_TEMPLATE } from "../src/domain/estimation/defaultTemplates";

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

test("PHASE 2G SSOT IMPLEMENTATION, DB-DRIVEN CALCULATION & PARITY SUITE (Isolated DB)", async (t) => {
  const { server, baseUrl } = await startTestServer();

  try {
    const svpToken = await loginAsSvp(baseUrl);

    await t.test("1. Canonical DB SSOT schema initialization, columns, FK check & conflict PENDING_APPROVAL", () => {
      initializeSchema(db);
      const fkViolations = db.prepare("PRAGMA foreign_key_check").all();
      assert.deepStrictEqual(fkViolations, [], "Foreign key check must pass with zero violations");

      const ssCols = (db.prepare("PRAGMA table_info(system_settings)").all() as any[]).map((c) => c.name);
      assert.ok(ssCols.includes("key") && ssCols.includes("approval_status") && ssCols.includes("conflict_notes"));

      const regCols = (db.prepare("PRAGMA table_info(samsat_regional_tax_rules)").all() as any[]).map((c) => c.name);
      assert.ok(regCols.includes("pkb_split_ratio") && regCols.includes("overdue_month_offset") && regCols.includes("approval_status"));

      const svcCols = (db.prepare("PRAGMA table_info(services)").all() as any[]).map((c) => c.name);
      assert.ok(svcCols.includes("estimasi_hari_min") && svcCols.includes("estimasi_hari_max") && svcCols.includes("estimation_template_r4_id"));

      const invCols = (db.prepare("PRAGMA table_info(finance_invoices)").all() as any[]).map((c) => c.name);
      assert.ok(invCols.includes("is_quarantined") && invCols.includes("quarantine_reason"));

      const payCols = (db.prepare("PRAGMA table_info(invoice_payments)").all() as any[]).map((c) => c.name);
      assert.ok(payCols.includes("is_legacy_exempt"));

      // Conflicting business policies MUST start as PENDING_APPROVAL without silent guesses
      const companySetting = dbSystemSettingsRepository.getSettingByKey("company_profile");
      const bankSetting = dbSystemSettingsRepository.getSettingByKey("primary_invoice_payment_method_id");
      const jabarRule = dbSystemSettingsRepository.getRegionalRuleById("RULE-JABAR-ALL-DEFAULT");

      assert.strictEqual(companySetting?.approvalStatus, "PENDING_APPROVAL");
      assert.strictEqual(companySetting?.isConfigured, false);
      assert.strictEqual(bankSetting?.approvalStatus, "PENDING_APPROVAL");
      assert.strictEqual(bankSetting?.isConfigured, false);
      assert.strictEqual(jabarRule?.approvalStatus, "PENDING_APPROVAL");
      assert.ok((jabarRule?.conflictNotes || "").includes("0.6*1.2"));
    });

    await t.test("2. Database mutation on min_office_fee dynamically updates pricingSanityCheck", async () => {
      const beforeRes = validateOrderPricingSanity({ totalBiaya: 50_000, nominalPkbTerakhir: 0 });
      assert.strictEqual(beforeRes.thresholdsSource, "DATABASE");
      assert.strictEqual(beforeRes.warningMessage, undefined, "50k >= 20k should have no warning initially");

      const putRes = await fetch(`${baseUrl}/api/settings/ssot/min_office_fee`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({ value: 75_000, approvalStatus: "APPROVED" }),
      });
      assert.strictEqual(putRes.status, 200);

      const afterRes = validateOrderPricingSanity({ totalBiaya: 50_000, nominalPkbTerakhir: 0 });
      assert.strictEqual(afterRes.thresholdsSource, "DATABASE");
      assert.ok(afterRes.warningMessage && afterRes.warningMessage.includes("75.000"), "50k < new DB 75k must warn");

      // Restore 20k
      await fetch(`${baseUrl}/api/settings/ssot/min_office_fee`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({ value: 20_000, approvalStatus: "APPROVED" }),
      });
    });

    await t.test("3. Database mutation on services SLA dynamically updates public order SLA tracking", async () => {
      const svcPut = await fetch(`${baseUrl}/api/services/svc-perp-1th`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({
          estimasi_hari_min: 2,
          estimasi_hari_max: 4,
          estimasi_durasi_label: "Estimasi pengerjaan: 2–4 Hari Kerja (SSOT DB)",
        }),
      });
      assert.strictEqual(svcPut.status, 200);

      // Update standard pricing so public order succeeds cleanly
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

      await fetch(`${baseUrl}/api/settings/ssot/invoice_due_days`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({ value: 14, approvalStatus: "APPROVED" }),
      });

      const createRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": "p2g-sla-test-001" },
        body: JSON.stringify({
          customer: "Test SSOT SLA",
          nomorHP: "081234567899",
          serviceId: "svc-perp-1th",
          samsatAsalId: "samsat-jakarta-timur",
          metodeLayanan: "Datang Langsung",
          tipeKendaraan: "Mobil",
          nopol: "B 2026 SLT",
          namaPemilik: "Test SSOT SLA",
          kepemilikanKendaraan: "Pribadi",
          tahunKendaraan: 2022,
          pkbBerlakuSd: "2026-12-01",
          nominalPkbTerakhir: 1_500_000,
        }),
      });
      assert.strictEqual(createRes.status, 201);
      const created = (await createRes.json()) as any;
      const orderNo = created.data.orderNo;

      const invRow = dbFinanceRepository.getInvoiceByOrderNo(orderNo) as any;
      assert.ok(invRow, "Invoice must exist for created public order");
      const dueRaw = String(invRow.jatuhTempo || "").slice(0, 10);
      const expectedDueIso = new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(Date.now() + 14 * 86400000));
      assert.strictEqual(dueRaw, expectedDueIso, "Invoice due date must reflect DB invoice_due_days=14");

      await fetch(`${baseUrl}/api/settings/ssot/invoice_due_days`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({ value: 7, approvalStatus: "APPROVED" }),
      });

      const trackRes = await fetch(
        `${baseUrl}/api/v1/public/orders/${encodeURIComponent(orderNo)}/tracking?nopol=B2026SLT`
      );
      assert.strictEqual(trackRes.status, 200);
      const tracked = (await trackRes.json()) as any;
      const step4 = (tracked.data.timeline || []).find((w: any) => w.step === 4);
      assert.strictEqual(step4?.estimasiHari, 4);
      assert.strictEqual(step4?.estimasiDurasi, "Estimasi pengerjaan: 2–4 Hari Kerja (SSOT DB)");
    });

    await t.test("4. Province accuracy & Approved samsat_regional_tax_rules drive estimation & public pricing parity", async () => {
      // Bandung & Cirebon previously failed keyword matching; now resolved via official province name
      assert.strictEqual(isJawaBaratRegion("Kota Bandung", "Jawa Barat"), true);
      assert.strictEqual(isJawaBaratRegion("Kabupaten Cirebon", "Jawa Barat"), true);
      assert.strictEqual(isJawaBaratRegion("Jakarta Pusat", "DKI Jakarta"), false);

      // Approve Jabar rule in DB with explicit 0.5 split x 1.0 multiplier & overdueMonthOffset = 2
      const rulePut = await fetch(`${baseUrl}/api/settings/ssot/regional-rules/RULE-JABAR-ALL-DEFAULT`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({
          pkbSplitRatio: 0.5,
          pkbBaruMultiplier: 1.0,
          opsenPkbMultiplier: 0.25,
          overdueMonthOffset: 2,
          approvalStatus: "APPROVED",
        }),
      });
      assert.strictEqual(rulePut.status, 200);
      const approvedRule = ((await rulePut.json()) as any).data;

      // Ensure Balik Nama Depok config exists
      await fetch(`${baseUrl}/api/pricing/services/balik-nama:samsat-depok`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${svpToken}` },
        body: JSON.stringify({
          id: "balik-nama:samsat-depok",
          serviceId: "balik-nama",
          serviceName: "Balik Nama",
          samsatId: "samsat-depok",
          wilayah: "Depok",
          biayaJasa: 750_000,
          biayaJasaR4: 750_000,
          biayaJasaR2: 500_000,
          jasaR4Enabled: true,
          jasaR2Enabled: true,
          biayaAntarJemput: 50_000,
          antarJemputEnabled: true,
          opsenPkb: { nominal: 0, enabled: true },
          active: true,
        }),
      });

      // Compute deterministic relative WIB dates so parity against live /api/v1/public/pricing never drifts across midnight
      const nowWib = new Date(Date.now() + 7 * 3600 * 1000);
      const todayWibIso = nowWib.toISOString().slice(0, 10);
      const dueWib = new Date(nowWib);
      dueWib.setUTCMonth(dueWib.getUTCMonth() - 2);
      const pkbDueIso = dueWib.toISOString().slice(0, 10);

      const tplBbnR4 = estimationService.getTemplateById("template-bbn-r4")!;
      const directResult = calculateEstimation(
        {
          pkbDasar: 2_000_000,
          tanggalJatuhTempo: pkbDueIso,
          tanggalEstimasi: todayWibIso,
          programSamsat: "NORMAL",
          wilayahAsal: "Depok",
          provinsiAsal: "Jawa Barat",
          approvedRegionalRule: approvedRule,
          freeBbn: true,
        },
        {
          ...tplBbnR4,
          biayaJasa: 750_000,
          components: tplBbnR4.components.map((c) => (c.category === "JASA" ? { ...c, defaultValue: 750_000 } : c)),
        }
      );

      // 2_000_000 / 12 * 4 = 667_000 PKB Tertunggak; 2_000_000 * 0.5 = 1_000_000 PKB Baru; opsen = 2_000_000 * 0.25 = 500_000 -> totalPkb = 2_167_000; monthOffset = 2 -> bulan = 2 + 2 = 4
      assert.strictEqual(directResult.bulanTunggakan, 4, "Approved regional DB rule overdueMonthOffset=2 must apply");
      assert.strictEqual(directResult.totalPkb, 2_167_000, "Approved regional DB rule multipliers must drive PKB + Opsen");

      // Public pricing API for same Samsat Depok MUST pick up exact DB approved regional rule
      const pubRes = await fetch(
        `${baseUrl}/api/v1/public/pricing?serviceId=svc-balik-nama&samsatId=samsat-depok&tipeKendaraan=Mobil&pkbBerlakuSd=${pkbDueIso}&nominalPkbTerakhir=2000000`
      );
      assert.strictEqual(pubRes.status, 200);
      const pubData = ((await pubRes.json()) as any).data;
      assert.strictEqual(
        pubData.estimasiOpsenPkb,
        500_000,
        "Phase 2S-A Decision #4: Public pricing separates Opsen PKB from PKB Pokok"
      );
      assert.strictEqual(
        pubData.estimasiPkbPokok + (pubData.estimasiOpsenPkb || 0),
        directResult.totalPkb
      );

      // Revert RULE-JABAR-ALL-DEFAULT back to PENDING_APPROVAL clean state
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

    await t.test("5. Courier hardcoded EMP-0004 & fake map removed; Quarantine DB flag & Matrix/Audit UI verified", () => {
      const reimSrc = fs.readFileSync(
        path.join(process.cwd(), "src/app/components/messenger/MessengerReimbursementView.tsx"),
        "utf-8"
      );
      assert.strictEqual(reimSrc.includes('|| "EMP-0004"'), false, "Hardcoded EMP-0004 fallback must be removed");

      const adapterSrc = fs.readFileSync(
        path.join(process.cwd(), "src/app/data/messengerTaskAdapter.ts"),
        "utf-8"
      );
      assert.strictEqual(adapterSrc.includes("EMP-MSG-003"), false, "Hardcoded 6-person fake map must be removed");

      const mockEmployees = [
        { id: "EMP-0004", nama: "Budi Santoso", wilayah: "Jakarta Pusat" },
        { id: "EMP-0005", nama: "Andi Pratama", wilayah: "Jakarta Barat" },
      ];
      assert.strictEqual(resolveMessengerEmployeeId("Budi Santoso", mockEmployees), "EMP-0004");
      assert.strictEqual(resolveMessengerEmployeeId("Ahmad Fiktif", mockEmployees), undefined);

      // DB quarantine flag takes precedence without magic invoice no
      assert.strictEqual(
        dbFinanceRepository.isQuarantinedInvoice({ invoiceNo: "INV-NORMAL-TEST", totalTagihan: 100_000, isQuarantined: true }),
        true
      );
      assert.strictEqual(
        isQuarantinedInvoice({ invoiceNo: "INV-NORMAL-TEST", totalTagihan: 100_000, is_quarantined: 1 }),
        true
      );

      // Phase 2G classification attached on all Variable Audit Inventory items + Matrix doc exists
      const entries = buildVariableAuditInventory({
        templates: { Mobil: DEFAULT_R4_ANNUAL_TEMPLATE, Motor: DEFAULT_R2_ANNUAL_TEMPLATE },
      });
      assert.ok(entries.length > 0);
      assert.ok(entries.every((e) => ["KEEP", "MIGRATE", "REMOVE", "PENDING"].includes(String(e.phase2gDecision))));
      assert.ok(
        fs.existsSync(path.join(process.cwd(), "docs/architecture/SUN89_PHASE_2G_SSOT_CLASSIFICATION_MATRIX.md")),
        "Phase 2G classification matrix doc must exist"
      );
    });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
