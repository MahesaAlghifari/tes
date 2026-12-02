/**
 * SUN89 — Fase 2E Addendum Regression Suite
 *
 * 1. Biaya Proses & ACC ID tahunan strictly follows Tab A2 input (`biayaCetakSkp`)
 *    without hardcoded fallback overrides (Rp 50.000 / 100.000 / 350.000 / 25.000),
 *    persists to DB, runs through canonical engine / simulation / public estimator / order breakdown,
 *    and stays completely distinct from `mutasi-cetak-skp` (MK-12).
 * 2. Code-to-UI Variable Audit Inventory (`buildVariableAuditInventory` & `WorkspaceNavId = "AUDIT"`)
 *    surfaces hidden, conditional, hardcoded, Samsat tariff, and legacy variables with required metadata.
 */

import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { createApp } from "../server/src/app";
import { validateEstimationTemplateUpdate } from "../server/src/validators/estimationValidator";
import {
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import { buildTemplateFromVehicleDraft } from "../src/app/components/BiayaLayanan";
import {
  buildVehicleSimulationResult,
  resolveTemplateGeneralCostComponents,
} from "../src/domain/estimation/generalRulesHelpers";
import {
  extractActiveEstimationTemplateComponents,
  isAdminAccIdOrSkpComponent,
} from "../src/domain/estimation/samsatTemplateSync";
import { buildVariableAuditInventory } from "../src/domain/estimation/variableAuditInventory";
import { WORKSPACE_NAV_ITEMS } from "../src/app/components/estimation/workspaceHelpers";
import { resolveInvoiceA5LineItems } from "../src/app/components/InvoiceA5Dialog";
import type { EstimationTemplateConfig } from "../src/domain/estimation/types";

const ROOT = process.cwd();
let server: http.Server | null = null;
let baseUrl = "";
let authToken = "";

before(async () => {
  await new Promise<void>((resolve) => {
    const app = createApp();
    const s = http.createServer(app);
    s.listen(0, () => {
      const addr = s.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      server = s;
      baseUrl = `http://localhost:${port}`;
      resolve();
    });
  });

  const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(loginRes.status, 200);
  authToken = ((await loginRes.json()) as any).data.token;
});

after(() => {
  server?.closeAllConnections?.();
  server?.close();
});

test("1. Tahunan ACC ID strictly follows A2 input (0, custom 185k/275k) end-to-end without hardcoded overrides", async () => {
  const mkDraftFromTpl = (tpl: EstimationTemplateConfig, a2SkpValue: string) => ({
    koefDenda: String(Math.round((tpl.koefisienDenda <= 1 ? tpl.koefisienDenda * 100 : tpl.koefisienDenda) || 48)),
    pembagiBulan: String(tpl.pembagiBulan ?? 12),
    kelipatanPembulatan: String(tpl.kelipatanPembulatan ?? 1000),
    swdklljPokok: String(tpl.swdklljPokok),
    opsenPkbNominal: String(tpl.opsenPkbNominal ?? 0),
    dendaSwdkllj: String(tpl.dendaSwdklljPokok),
    biayaCetakSkp: a2SkpValue,
    adminStnk: String(tpl.adminStnk ?? 0),
    adminTnkb: String(tpl.adminTnkb ?? 0),
    components: tpl.components.map((c) => ({ ...c })),
    generalCostComponents: resolveTemplateGeneralCostComponents(tpl),
    savedIncludesInTotal: {},
  });

  // A) Custom arbitrary A2 input on R2 (185.000) and zero A2 input on R4 (0)
  const r2Built = buildTemplateFromVehicleDraft(
    DEFAULT_R2_ANNUAL_TEMPLATE,
    mkDraftFromTpl(DEFAULT_R2_ANNUAL_TEMPLATE, "185000")
  );
  const r4ZeroBuilt = buildTemplateFromVehicleDraft(
    DEFAULT_R4_ANNUAL_TEMPLATE,
    mkDraftFromTpl(DEFAULT_R4_ANNUAL_TEMPLATE, "0")
  );
  assert.strictEqual(r2Built.error, undefined);
  assert.strictEqual(r4ZeroBuilt.error, undefined);

  assert.strictEqual(r2Built.template!.biayaCetakSkp, 185000);
  assert.strictEqual(
    r2Built.template!.components.find((c) => c.id === "cetak-skp")?.defaultValue,
    185000,
    "buildTemplateFromVehicleDraft must mirror A2 input to cetak-skp.defaultValue"
  );
  assert.strictEqual(r4ZeroBuilt.template!.biayaCetakSkp, 0);
  assert.strictEqual(
    r4ZeroBuilt.template!.components.find((c) => c.id === "cetak-skp")?.defaultValue,
    0,
    "Zero A2 input must never snap back to 50k/100k/350k"
  );

  // B) Canonical engine evaluates A2 input directly on overdue vs on-time
  const overdueInput = {
    pkbDasar: 500000,
    tanggalJatuhTempo: "2025-01-10",
    tanggalEstimasi: "2026-06-10",
    programSamsat: "NORMAL" as const,
  };
  const onTimeInput = {
    pkbDasar: 500000,
    tanggalJatuhTempo: "2026-10-10",
    tanggalEstimasi: "2026-06-10",
    programSamsat: "NORMAL" as const,
  };
  const r2OverdueRes = calculateEstimation(overdueInput, r2Built.template!);
  const r2OnTimeRes = calculateEstimation(onTimeInput, r2Built.template!);
  const r4ZeroOverdueRes = calculateEstimation(overdueInput, r4ZeroBuilt.template!);

  assert.strictEqual(r2OverdueRes.items.find((i) => i.id === "cetak-skp")?.amount, 185000);
  assert.strictEqual(r2OnTimeRes.items.find((i) => i.id === "cetak-skp")?.amount, 0);
  assert.strictEqual(r4ZeroOverdueRes.items.find((i) => i.id === "cetak-skp")?.amount, 0);

  // C) Engine CETAK_SKP when biayaCetakSkp omitted uses component defaultValue (no 50k/100k magic numbers)
  const strippedR2: EstimationTemplateConfig = {
    ...DEFAULT_R2_ANNUAL_TEMPLATE,
    biayaCetakSkp: undefined as any,
    components: DEFAULT_R2_ANNUAL_TEMPLATE.components.map((c) =>
      c.id === "cetak-skp" ? { ...c, defaultValue: 275000 } : c
    ),
  };
  assert.strictEqual(
    calculateEstimation(overdueInput, strippedR2).items.find((i) => i.id === "cetak-skp")?.amount,
    275000
  );

  // D) Persist custom A2 input via REST PUT -> verify DB readback -> Simulation -> Public Estimator -> Invoice line items
  validateEstimationTemplateUpdate(
    "template-pajak-tahunan-r2",
    r2Built.template!,
    DEFAULT_R2_ANNUAL_TEMPLATE
  );
  const putRes = await fetch(`${baseUrl}/api/estimation/templates/template-pajak-tahunan-r2`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify(r2Built.template),
  });
  assert.strictEqual(putRes.status, 200);

  const pubHttpRes = await fetch(
    `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-jakarta-timur&tipeKendaraan=Motor&pkbBerlakuSd=2025-01-10&nominalPkbTerakhir=500000`
  );
  assert.strictEqual(pubHttpRes.status, 200);
  const publicRes = ((await pubHttpRes.json()) as any).data;
  const pubSkp = (publicRes.rincianResmi || []).find(
    (r: any) => r.namaItem === "Proses dan ACC ID" || r.kode === "ADM-04"
  );
  assert.strictEqual(pubSkp?.nominal, 185000, "Public estimator HTTP rincianResmi must propagate saved Tab A2 input");

  // Create a real order in isolated test DB and verify persisted snapshot + invoice line items carry 185000
  const orderRes = await fetch(`${baseUrl}/api/v1/public/orders`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": "a2-skp-185k-test",
    },
    body: JSON.stringify({
      customer: "Uji A2 ACC ID",
      nomorHP: "081299988877",
      serviceId: "svc-perp-1th",
      samsatAsalId: "samsat-jakarta-timur",
      metodeLayanan: "Datang Langsung",
      tipeKendaraan: "Motor",
      nopol: "B 1850 SKP",
      namaPemilik: "Uji A2 ACC ID",
      kepemilikanKendaraan: "Pribadi",
      tahunKendaraan: 2022,
      pkbBerlakuSd: "2025-01-10",
      nominalPkbTerakhir: 500000,
    }),
  });
  assert.strictEqual(orderRes.status, 201);
  const createdOrderNo = ((await orderRes.json()) as any).data.orderNo;
  const savedOrderRes = await fetch(`${baseUrl}/api/orders/${encodeURIComponent(createdOrderNo)}`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  assert.strictEqual(savedOrderRes.status, 200);
  const savedOrder = ((await savedOrderRes.json()) as any).data;
  const savedSkp = (savedOrder.costSnapshot?.breakdown || savedOrder.costBreakdown || []).find(
    (b: any) => b.itemId === "cetak-skp" || b.code === "ADM-04" || b.name === "Proses dan ACC ID"
  );
  assert.strictEqual(savedSkp?.amount, 185000, "Persisted order costSnapshot must store A2 input 185000");
  assert.strictEqual(
    (savedOrder.estimationResult?.items || []).find((i: any) => i.id === "cetak-skp")?.amount,
    185000,
    "Persisted order estimationResult.items must store A2 input 185000"
  );

  // Also test zero A2 persistence + public propagation on R4
  const putZeroRes = await fetch(`${baseUrl}/api/estimation/templates/template-pajak-tahunan-r4`, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify(r4ZeroBuilt.template),
  });
  assert.strictEqual(putZeroRes.status, 200);
  const pubR4ZeroRes = await fetch(
    `${baseUrl}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-jakarta-timur&tipeKendaraan=Mobil&pkbBerlakuSd=2025-01-10&nominalPkbTerakhir=1500000`
  );
  assert.strictEqual(pubR4ZeroRes.status, 200);
  const pubR4ZeroJson = ((await pubR4ZeroRes.json()) as any).data;
  const pubR4Skp = (pubR4ZeroJson.rincianResmi || []).find(
    (r: any) => r.namaItem === "Proses dan ACC ID" || r.kode === "ADM-04"
  );
  assert.strictEqual(pubR4Skp?.nominal ?? 0, 0, "Zero Tab A2 on R4 must propagate as 0 without 100k/350k fallback");

  const simRes = buildVehicleSimulationResult({
    vehicle: "Motor",
    serviceName: "Perpanjangan 1 Tahun",
    template: r2Built.template!,
    samsatDraft: {
      wilayah: "Jakarta Timur",
      biayaJasaR2: "200000",
      biayaJasaR4: "250000",
      jasaR2Enabled: true,
      jasaR4Enabled: true,
      biayaAntarJemput: "50000",
      antarJemputEnabled: false,
      selectedComponents: {},
      selectedComponentsR2: {},
    },
    masterItems: [],
    simulationInput: {
      pkbDasar: 500000,
      tanggalJatuhTempo: "2025-01-10",
      tanggalEstimasi: "2026-06-10",
      programSamsat: "NORMAL",
    },
  });
  assert.strictEqual(simRes.items.find((i) => i.id === "cetak-skp")?.amount, 185000);

  // Invoice line item resolution from real persisted order AND mixed dual-item order
  const invRealLines = resolveInvoiceA5LineItems(savedOrder as any);
  assert.ok(
    invRealLines.samsatLineItems.some((l) => l.label === "Proses dan ACC ID" && l.amount === 185000),
    "Real persisted order invoice line items must expose 'Proses dan ACC ID' = 185000"
  );

  const dualBreakdown = [
    { itemId: "cetak-skp", code: "ADM-04", name: "Proses dan ACC ID", amount: 185000, category: "Samsat", source: "Kendaraan", isRequired: true },
    { itemId: "mutasi-cetak-skp", code: "MK-12", name: "Cetak SKP", amount: 50000, category: "Samsat", source: "HargaDasarSamsat", isRequired: false },
  ];
  const invLines = resolveInvoiceA5LineItems({
    orderNo: "ORD-TEST-A2-SKP",
    layanan: "Perpanjangan 1 Tahun",
    totalBiaya: 435000,
    biayaSamsat: 235000,
    biayaJasa: 200000,
    biayaAntarJemput: 0,
    costBreakdown: dualBreakdown,
    costSnapshot: {
      biayaSamsat: 235000,
      biayaJasa: 200000,
      biayaAntarJemput: 0,
      totalEstimasi: 435000,
      breakdown: dualBreakdown,
    },
  } as any);
  assert.ok(invLines.samsatLineItems.some((l) => l.label === "Proses dan ACC ID" && l.amount === 185000));
  assert.ok(invLines.samsatLineItems.some((l) => l.label === "Cetak SKP" && l.amount === 50000));

  // Identity separation check: cetak-skp excluded from Messenger; mutasi-cetak-skp remains Messenger-eligible
  assert.strictEqual(isAdminAccIdOrSkpComponent({ id: "cetak-skp", code: "ADM-04", name: "Proses dan ACC ID" }), true);
  assert.strictEqual(isAdminAccIdOrSkpComponent({ id: "mutasi-cetak-skp", code: "MK-12", name: "Cetak SKP" }), false);
  const messengerComps = extractActiveEstimationTemplateComponents("Perpanjangan 1 Tahun", r2Built.template!);
  assert.ok(!messengerComps.some((c) => c.id === "cetak-skp"));

  // Static check: no hardcoded 25000 empty draft fallback or 50k/100k modal fallback
  const biayaSrc = fs.readFileSync(path.join(ROOT, "src/app/components/BiayaLayanan.tsx"), "utf8");
  const modalSrc = fs.readFileSync(path.join(ROOT, "src/app/components/estimation/CalculationExplanationModal.tsx"), "utf8");
  assert.ok(!biayaSrc.includes('biayaCetakSkp: vehicle === "Mobil" ? "100000" : "25000"'));
  assert.ok(!modalSrc.includes('getAmount("cetak-skp", isOverdue ? (isR2 ? 50000 : 100000) : 0)'));
});

test("2. Variable Audit UI Inventory exposes hidden, hardcoded, conditional, Samsat NULL, and legacy items", () => {
  assert.ok(
    WORKSPACE_NAV_ITEMS.some((it) => it.id === "AUDIT" && it.label.includes("Audit")),
    "Workspace navigation must expose Audit Variabel Kode tab"
  );

  const inventory = buildVariableAuditInventory({
    serviceName: "Perpanjangan 1 Tahun",
    templates: {
      Motor: DEFAULT_R2_ANNUAL_TEMPLATE,
      Mobil: DEFAULT_R4_ANNUAL_TEMPLATE,
    },
    nationalPricingItems: [
      {
        id: "mutasi-cetak-skp",
        code: "MK-12",
        name: "Cetak SKP",
        category: "Mutasi Keluar",
        basePrice: 100000,
        basePriceR2: 50000,
        active: true,
        activeR2: true,
      },
      {
        id: "mutasi-tes-2",
        code: "MK-21",
        name: "Tes 2",
        category: "Mutasi Keluar",
        basePrice: 15000,
        basePriceR2: 1200,
        active: false,
        activeR2: false,
      },
      {
        id: "mutasi-cetak-plat",
        code: "MM-11",
        name: "Cetak Plat",
        category: "Mutasi Masuk",
        basePrice: 75000,
        basePriceR2: null,
        active: true,
        activeR2: true,
      },
    ],
  });

  assert.ok(inventory.length >= 40, "Full inventory must capture all template, Samsat, hardcoded, and legacy variables");

  for (const item of inventory) {
    assert.ok(item.label.trim().length > 0, `label empty on ${item.id}`);
    assert.ok(item.code.trim().length > 0, `code empty on ${item.id}`);
    assert.ok(item.category.trim().length > 0, `category empty on ${item.id}`);
    assert.ok(item.services.trim().length > 0, `services empty on ${item.id}`);
    assert.ok(item.vehicles.trim().length > 0, `vehicles empty on ${item.id}`);
    assert.ok(item.valueSource.trim().length > 0, `valueSource empty on ${item.id}`);
    assert.ok(item.currentValue.trim().length > 0, `currentValue empty on ${item.id}`);
    assert.ok(item.usageCondition.trim().length > 0, `usageCondition empty on ${item.id}`);
    assert.ok(item.activeStatus.trim().length > 0, `activeStatus empty on ${item.id}`);
  }

  // Separate cetak-skp vs mutasi-cetak-skp entries
  const skpA2 = inventory.find((e) => e.id === "param-biayaCetakSkp");
  const mutasiSkp = inventory.find((e) => e.id === "mutasi-item-mutasi-cetak-skp");
  assert.ok(skpA2 && mutasiSkp);

  // Inactive test item & NULL R2 Samsat price surfaced transparently
  const tes2 = inventory.find((e) => e.id === "mutasi-item-mutasi-tes-2");
  const plat = inventory.find((e) => e.id === "mutasi-item-mutasi-cetak-plat");
  assert.strictEqual(tes2?.visibilityStatus, "TERSEMBUNYI_UI");
  assert.ok(plat?.currentValue.includes("Belum teridentifikasi (NULL)"));

  // Hidden / Hardcoded / Legacy groups all surfaced
  assert.ok(inventory.some((e) => e.visibilityStatus === "TERSEMBUNYI_UI" && e.id === "tjop-biayaLainnya"));
  assert.ok(inventory.some((e) => e.visibilityStatus === "HARDCODED_KODE" && e.id === "hardcoded-bulan-tambahan"));
  assert.ok(inventory.some((e) => e.visibilityStatus === "HARDCODED_KODE" && e.id === "hardcoded-jabar-factors"));
  assert.ok(inventory.some((e) => e.visibilityStatus === "LEGACY_PENSIUN" && e.id === "legacy-accIdRates"));
  assert.ok(inventory.some((e) => e.visibilityStatus === "LEGACY_PENSIUN" && e.id === "legacy-sqlite-tables"));
});
