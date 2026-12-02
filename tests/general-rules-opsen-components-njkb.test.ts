/**
 * SUN89 — General Estimation Rules Correction Integration & Contract Test
 * Verifies:
 * 1. OPSEN PKB independent R2/R4 nominal inputs & downstream CalculationExplanationModal/BuatOrder accuracy.
 * 2. Every component row in Aturan Komponen, Mutasi Masuk, & Mutasi Keluar has independent R2 & R4 controls (zero "—" / "Nonaktif di Master").
 * 3. Independent R2/R4 component nominal amounts & Mutasi national tariffs persist to SQLite cleanly.
 * 4. Independent R2/R4 NJKB Mutasi Masuk & NJKB Mutasi Keluar inputs, validation, DB persistence, Engine/Public Estimator calculation, and Ringkasan reference isolation.
 * 5. Historical order snapshots remain immutable when General Rules change.
 */

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";

import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { estimationStore } from "../src/app/data/estimationStore";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { executeGeneralRulesSave } from "../src/app/components/BiayaLayanan";
import {
  calculateEstimation,
  resolveCanonicalNjkb,
} from "../src/domain/estimation/estimationEngine";
import {
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
  DEFAULT_R2_MUTASI_AS_TEMPLATE,
  DEFAULT_R4_MUTASI_AS_TEMPLATE,
  DEFAULT_R2_MUTASI_LD_TEMPLATE,
  DEFAULT_R4_MUTASI_LD_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import {
  buildVehicleEstimationSummary,
  isEstimationComponentAmountEditable,
  mergeVehicleGeneralComponentRows,
} from "../src/domain/estimation/generalRulesHelpers";
import { SamsatCostItem } from "../src/domain/pricing/types";
import { calculatePublicOrderPricing } from "../server/src/utils/publicPricingEstimator";
import { validateEstimationTemplateUpdate } from "../server/src/validators/estimationValidator";

const ROOT = process.cwd();
const WORKSPACE_CAT_PATH = path.join(ROOT, "src/app/components/estimation/WorkspaceCategoryPanels.tsx");
const EXPLANATION_PATH = path.join(ROOT, "src/app/components/estimation/CalculationExplanationModal.tsx");
const BUAT_ORDER_PATH = path.join(ROOT, "src/app/components/BuatOrder.tsx");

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
  const token = body?.data?.token || body?.token;
  assert.ok(token);
  return token;
}

async function apiJson(
  baseUrl: string,
  method: string,
  urlPath: string,
  body?: any,
  token?: string
): Promise<{ status: number; body: any }> {
  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, body: json };
}

test("General Rules Correction — UI Contracts, Engine NJKB, Editable Components & Summary", async (t) => {
  await t.test("1. Workspace V9 panels & modals remove disabled/dash lockouts and wire OPSEN + NJKB", () => {
    const catSrc = fs.readFileSync(WORKSPACE_CAT_PATH, "utf8");
    const explanationSrc = fs.readFileSync(EXPLANATION_PATH, "utf8");
    const buatOrderSrc = fs.readFileSync(BUAT_ORDER_PATH, "utf8");

    // Zero "Nonaktif di Master" dead text inside Workspace V9 panels
    assert.doesNotMatch(catSrc, /Nonaktif di Master/);

    // Every component row exposes unified Gunakan di Estimasi switch + Edit Formula
    assert.match(catSrc, /switch-comp-use-\$\{row\.id\}/);
    assert.doesNotMatch(catSrc, /Otomatis \(Rumus\)/);
    assert.match(catSrc, /Edit Formula/);

    // Mutasi Masuk & Mutasi Keluar expose R2/R4 read-only tariffs + switches, without NJKB inputs in UI
    assert.match(catSrc, /mutasi-price-r2-\$\{row\.id\}/);
    assert.match(catSrc, /mutasi-price-r4-\$\{row\.id\}/);
    assert.match(catSrc, /switch-mutasi-r2-\$\{row\.id\}/);
    assert.match(catSrc, /switch-mutasi-r4-\$\{row\.id\}/);
    assert.doesNotMatch(catSrc, /njkbMutasiMasuk/);
    assert.doesNotMatch(catSrc, /njkbMutasiKeluar/);

    // BuatOrder reads actual OPSEN PKB & passes per-order NJKB input without zeroing manual overrides at initialization
    assert.doesNotMatch(buatOrderSrc, /Otomatis R4 \(Rp 143\.000 \+ Tunggakan\)/);
    assert.match(buatOrderSrc, /resolvedOpsenNominal/);
    assert.match(buatOrderSrc, /njkb:\s*orderNjkbNumeric > 0 \? orderNjkbNumeric : undefined/);

    // Explanation modal explains configured OPSEN & canonical NJKB
    assert.match(explanationSrc, /configuredOpsenNominal/);
    assert.match(explanationSrc, /resolveCanonicalNjkb/);
    assert.match(explanationSrc, /BBN Proses Masuk \(Basis NJKB\)/);
  });

  await t.test("2. isEstimationComponentAmountEditable distinguishes fixed vs dynamic formula rules", () => {
    const merged = mergeVehicleGeneralComponentRows(
      DEFAULT_R2_ANNUAL_TEMPLATE.components,
      DEFAULT_R4_ANNUAL_TEMPLATE.components
    );
    const pkbRow = merged.find((r) => r.id === "pkb-tertunggak")!;
    const dendaRow = merged.find((r) => r.id === "denda-pkb-pajak-baru")!;
    const swdRow = merged.find((r) => r.id === "swdkllj-pajak-baru")!;
    const etleRow = merged.find((r) => r.id === "etle")!;

    assert.strictEqual(isEstimationComponentAmountEditable(pkbRow.r2Rule, pkbRow.r4Rule), false);
    assert.strictEqual(isEstimationComponentAmountEditable(dendaRow.r2Rule, dendaRow.r4Rule), false);
    assert.strictEqual(isEstimationComponentAmountEditable(swdRow.r2Rule, swdRow.r4Rule), true);
    assert.strictEqual(isEstimationComponentAmountEditable(etleRow.r2Rule, etleRow.r4Rule), true);
  });

  await t.test("3. Configured NJKB drives BBN_POKOK across Mutasi AS/LD (R2 & R4) without hardcoding", () => {
    const mutasiR2 = {
      ...DEFAULT_R2_MUTASI_AS_TEMPLATE,
      njkbMutasiMasuk: 45_000_000,
      njkbMutasiKeluar: 30_000_000,
    };
    const mutasiR4 = {
      ...DEFAULT_R4_MUTASI_LD_TEMPLATE,
      njkbMutasiMasuk: 220_000_000,
      njkbMutasiKeluar: 180_000_000,
    };

    const r2PaidBbn = calculateEstimation(
      {
        pkbDasar: 400_000,
        tanggalJatuhTempo: "2026-06-01",
        tanggalEstimasi: "2026-06-01",
        programSamsat: "NORMAL",
        freeBbn: false,
      },
      mutasiR2
    );
    assert.strictEqual(r2PaidBbn.items.find((i) => i.id === "bbn")?.amount, 450_000);
    assert.strictEqual(r2PaidBbn.njkbMutasiMasuk, 45_000_000);
    assert.strictEqual(r2PaidBbn.njkbMutasiKeluar, 30_000_000);

    const r4PaidBbn = calculateEstimation(
      {
        pkbDasar: 2_500_000,
        tanggalJatuhTempo: "2026-06-01",
        tanggalEstimasi: "2026-06-01",
        programSamsat: "NORMAL",
        freeBbn: false,
      },
      mutasiR4
    );
    assert.strictEqual(r4PaidBbn.items.find((i) => i.id === "bbn")?.amount, 2_200_000);

    const r4FreeBbn = calculateEstimation(
      {
        pkbDasar: 2_500_000,
        tanggalJatuhTempo: "2026-06-01",
        tanggalEstimasi: "2026-06-01",
        programSamsat: "NORMAL",
        freeBbn: true,
      },
      mutasiR4
    );
    assert.strictEqual(r4FreeBbn.items.find((i) => i.id === "bbn")?.amount, 0);
  });

  await t.test("4. Edited fixed/tariff Mutasi component defaultValue (Tarik Berkas / Mutasi BPKB) overrides hardcoded fallback", () => {
    const customTpl = {
      ...DEFAULT_R4_MUTASI_AS_TEMPLATE,
      components: DEFAULT_R4_MUTASI_AS_TEMPLATE.components.map((c) =>
        c.id === "tarik-berkas"
          ? { ...c, defaultValue: 1_250_000 }
          : c.id === "mutasi-masuk-bpkb"
            ? { ...c, defaultValue: 1_150_000 }
            : c
      ),
    };
    const res = calculateEstimation(
      {
        pkbDasar: 1_000_000,
        tanggalJatuhTempo: "2026-06-01",
        tanggalEstimasi: "2026-06-01",
        programSamsat: "NORMAL",
        freeBbn: true,
      },
      customTpl
    );
    assert.strictEqual(res.items.find((i) => i.id === "tarik-berkas")?.amount, 1_250_000);
    assert.strictEqual(res.items.find((i) => i.id === "mutasi-masuk-bpkb")?.amount, 1_150_000);
  });

  await t.test("5. Ringkasan exposes NJKB references without polluting component grandTotal and supports mutasi price overrides", () => {
    const restrictedMaster: SamsatCostItem[] = [
      {
        id: "mutasi-legalisir",
        code: "MK-01",
        name: "Legalisir",
        category: "Mutasi Keluar",
        basePrice: 50_000,
        basePriceR2: null,
        isActive: true,
        isActiveR2: false,
        vehicleScope: "Mobil",
      },
    ];
    const summaryR2 = buildVehicleEstimationSummary({
      vehicle: "Motor",
      serviceName: "Mutasi Antar Samsat",
      supportsAdminStnkTnkb: true,
      vehicleDraft: {
        swdklljPokok: "35000",
        opsenPkbNominal: "45000",
        njkbMutasiMasuk: "28000000",
        njkbMutasiKeluar: "25000000",
        biayaCetakSkp: "50000",
        adminStnk: "100000",
        adminTnkb: "60000",
        components: DEFAULT_R2_MUTASI_AS_TEMPLATE.components.map((c) => ({ ...c })),
      },
      samsatDraft: {
        biayaJasaR2: "500000",
        jasaR2Enabled: true,
        biayaJasaR4: "750000",
        jasaR4Enabled: true,
        biayaKhususR2: "0",
        khususR2Enabled: false,
        biayaKhususR4: "0",
        khususR4Enabled: false,
        biayaAntarJemput: "50000",
        antarJemputEnabled: true,
        antarJemputIncludesInTotal: true,
        antarJemputMode: "Antar & Jemput",
        biayaLainnya: [],
        selectedComponents: {},
        selectedComponentsR2: { "mutasi-legalisir": true },
        componentIncludesInTotal: { "mutasi-legalisir": true },
      },
      masterItems: restrictedMaster,
      mutasiPricesOverride: {
        "mutasi-legalisir": { r2: "30000", r4: "50000" },
      },
    });

    assert.strictEqual(summaryR2.njkbMutasiMasuk, 28_000_000);
    assert.strictEqual(summaryR2.njkbMutasiKeluar, 25_000_000);
    // Legalisir R2 override 30k must appear and NJKB 28jt/25jt must NOT inflate grandTotal
    assert.strictEqual(summaryR2.activeItems.find((i) => i.id === "mutasi-legalisir")?.nominal, 30_000);
    assert.ok(summaryR2.grandTotal < 10_000_000);
  });

  await t.test("6. Backend validator rejects new writes to retired njkbMutasiMasuk / njkbMutasiKeluar while canonical NJKB reader keeps fallback", () => {
    assert.throws(
      () =>
        validateEstimationTemplateUpdate(
          "template-mutasi-as-r4",
          { id: "template-mutasi-as-r4", njkbMutasiMasuk: 150_000_000, njkbMutasiKeluar: 0 },
          DEFAULT_R4_MUTASI_AS_TEMPLATE
        ),
      /dihentikan dari write baru/i
    );
    assert.throws(
      () =>
        validateEstimationTemplateUpdate(
          "template-mutasi-as-r4",
          { id: "template-mutasi-as-r4", njkbMutasiKeluar: 100_000_000 },
          DEFAULT_R4_MUTASI_AS_TEMPLATE
        ),
      /dihentikan dari write baru/i
    );

    const legacyResolved = resolveCanonicalNjkb({
      template: { njkbMutasiMasuk: 0, njkbMutasiKeluar: 120_000_000 },
    });
    assert.strictEqual(legacyResolved.njkb, 120_000_000);
    assert.strictEqual(legacyResolved.source, "legacy_keluar");
    const explicitResolved = resolveCanonicalNjkb({
      njkb: 150_000_000,
      template: { njkbMutasiMasuk: 200_000_000, njkbMutasiKeluar: 120_000_000 },
    });
    assert.strictEqual(explicitResolved.njkb, 150_000_000);
    assert.strictEqual(explicitResolved.source, "input");
  });
});

test("General Rules Correction — End-to-End Persistence, Mutasi R2/R4 Unlock & NJKB Calculation (Isolated DB)", async () => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;

  try {
    const token = await loginAsSvp(baseUrl);
    process.env.AUTH_TOKEN = token;
    pricingRepository.setProvider(new ApiPricingProvider(`${baseUrl}/api`));
    estimationStore.setBaseUrl(`${baseUrl}/api`);
    estimationStore.resetLocalToCanonicalDefaultsForTest();

    await Promise.all([pricingStore.initFromApi(), estimationStore.initFromBackend({ force: true })]);

    // Simulate editing Mutasi Antar Samsat:
    // - Independent R2 vs R4 OPSEN nominal
    // - Independent R2 vs R4 NJKB Mutasi Masuk & Keluar
    // - Independent R2 vs R4 editable template component nominal (tarik-berkas) + asymmetric switches
    // - Independent R2 vs R4 national Mutasi component price + unlocking mutasi-legalisir for R2
    const mobilTpl = estimationStore.getTemplate("template-mutasi-as-r4");
    const motorTpl = estimationStore.getTemplate("template-mutasi-as-r2");

    const buildComponents = (tpl: typeof mobilTpl, tarikNominal: number, bpkbActive: boolean) =>
      tpl.components.map((c) => {
        if (c.id === "tarik-berkas") return { ...c, defaultValue: tarikNominal, isActive: true, includesInTotal: true };
        if (c.id === "mutasi-masuk-bpkb") return { ...c, isActive: bpkbActive, includesInTotal: bpkbActive };
        return { ...c };
      });

    const saveRes = await executeGeneralRulesSave({
      currentLayanan: "Mutasi Antar Samsat",
      mobilBaseTemplate: mobilTpl,
      motorBaseTemplate: motorTpl,
      mobilDraft: {
        koefDenda: "48",
        pembagiBulan: "12",
        kelipatanPembulatan: "1000",
        swdklljPokok: String(mobilTpl.swdklljPokok),
        opsenPkbNominal: "180000",
        njkbMutasiMasuk: "210000000",
        njkbMutasiKeluar: "175000000",
        dendaSwdkllj: String(mobilTpl.dendaSwdklljPokok),
        biayaCetakSkp: String(mobilTpl.biayaCetakSkp),
        adminStnk: String(mobilTpl.adminStnk ?? 200000),
        adminTnkb: String(mobilTpl.adminTnkb ?? 100000),
        components: buildComponents(mobilTpl, 1_300_000, true),
        savedIncludesInTotal: {},
      },
      motorDraft: {
        koefDenda: "48",
        pembagiBulan: "12",
        kelipatanPembulatan: "1000",
        swdklljPokok: String(motorTpl.swdklljPokok),
        opsenPkbNominal: "65000",
        njkbMutasiMasuk: "32000000",
        njkbMutasiKeluar: "24000000",
        dendaSwdkllj: String(motorTpl.dendaSwdklljPokok),
        biayaCetakSkp: String(motorTpl.biayaCetakSkp),
        adminStnk: String(motorTpl.adminStnk ?? 100000),
        adminTnkb: String(motorTpl.adminTnkb ?? 60000),
        components: buildComponents(motorTpl, 850_000, false),
        savedIncludesInTotal: {},
      },
      selectedComponents: { "mutasi-legalisir": true },
      selectedComponentsR2: { "mutasi-legalisir": true },
      opsenPkb: {
        enabled: true,
        enabledR2: true,
        nominal: 180_000,
        nominalR2: 65_000,
        isGeneralNominalConfigured: true,
      },
      mutasiNationalUpdates: [
        {
          itemId: "mutasi-legalisir",
          updates: {
            basePrice: 55_000,
            biayaDasar: 55_000,
            basePriceR2: 27_500,
            biayaDasarR2: 27_500,
            active: true,
            isActive: true,
            activeR2: true,
            isActiveR2: true,
            vehicleScope: "ALL",
            tipeKendaraan: "Mobil & Motor",
            isConfigured: true,
          },
        },
      ],
      deps: {
        updateTemplateAsync: (tpl) => estimationStore.updateTemplateAsync(tpl),
        applyConfigToAllSamsats: (svc, src, opts, ov) =>
          pricingStore.applyConfigToAllSamsats(svc, src, opts, ov),
        updateNationalDefault: (id, upd) => pricingStore.updateNationalDefault(id, upd),
      },
    });

    assert.strictEqual(saveRes.success, true, saveRes.errorMessage);

    // Reload from isolated SQLite via HTTP API
    const reloadedR4Res = await apiJson(baseUrl, "GET", "/api/estimation/templates/template-mutasi-as-r4", undefined, token);
    const reloadedR2Res = await apiJson(baseUrl, "GET", "/api/estimation/templates/template-mutasi-as-r2", undefined, token);
    assert.strictEqual(reloadedR4Res.status, 200);
    assert.strictEqual(reloadedR2Res.status, 200);
    const reloadedR4 = reloadedR4Res.body?.data || reloadedR4Res.body;
    const reloadedR2 = reloadedR2Res.body?.data || reloadedR2Res.body;

    assert.strictEqual(reloadedR4.opsenPkbNominal, 180_000);
    assert.strictEqual(reloadedR2.opsenPkbNominal, 65_000);
    assert.strictEqual(reloadedR4.njkbMutasiMasuk, undefined, "Write baru tidak menulis njkbMutasiMasuk");
    assert.strictEqual(reloadedR4.njkbMutasiKeluar, undefined, "Write baru tidak menulis njkbMutasiKeluar");
    assert.strictEqual(reloadedR2.njkbMutasiMasuk, undefined);
    assert.strictEqual(reloadedR2.njkbMutasiKeluar, undefined);

    // Asymmetric component defaults & switches persisted independently
    assert.strictEqual(reloadedR4.components.find((c: any) => c.id === "tarik-berkas")?.defaultValue, 1_300_000);
    assert.strictEqual(reloadedR2.components.find((c: any) => c.id === "tarik-berkas")?.defaultValue, 850_000);
    assert.strictEqual(reloadedR4.components.find((c: any) => c.id === "mutasi-masuk-bpkb")?.isActive, true);
    assert.strictEqual(reloadedR2.components.find((c: any) => c.id === "mutasi-masuk-bpkb")?.isActive, false);

    // Master item Mutasi Keluar persisted separate R2 (27.5k) and R4 (55k) national pricing
    const legalisirRes = await apiJson(baseUrl, "GET", "/api/pricing/samsat/mutasi-legalisir", undefined, token);
    assert.strictEqual(legalisirRes.status, 200);
    const legalisir = legalisirRes.body?.data || legalisirRes.body;
    assert.strictEqual(legalisir.basePrice, 55_000);
    assert.strictEqual(legalisir.basePriceR2, 27_500);
    assert.strictEqual(legalisir.vehicleScope, "ALL");

    // Verify publicPricingEstimator evaluates explicit canonical NJKB + OPSEN + independent R2/R4 component amounts
    const mutasiSvc = db
      .prepare("SELECT * FROM services WHERE LOWER(nama_layanan) LIKE '%mutasi antar samsat%' LIMIT 1")
      .get() as any;
    assert.ok(mutasiSvc);

    const estR2 = calculatePublicOrderPricing({
      masterService: mutasiSvc,
      metodeLayanan: "Datang Langsung",
      tipeKendaraan: "Motor",
      pkbDasar: 400_000,
      njkb: 32_000_000,
      freeBbn: false,
    });
    const estR4 = calculatePublicOrderPricing({
      masterService: mutasiSvc,
      metodeLayanan: "Datang Langsung",
      tipeKendaraan: "Mobil",
      pkbDasar: 1_500_000,
      njkb: 210_000_000,
      freeBbn: false,
    });

    assert.strictEqual(estR2.estimationResult?.items.find((i) => i.id === "bbn")?.amount, 320_000);
    assert.strictEqual(estR4.estimationResult?.items.find((i) => i.id === "bbn")?.amount, 2_100_000);
    assert.strictEqual(estR2.estimationResult?.items.find((i) => i.id === "opsen-pkb")?.amount, 65_000);
    assert.strictEqual(estR4.estimationResult?.items.find((i) => i.id === "opsen-pkb")?.amount, 180_000);
    assert.strictEqual(estR2.estimationResult?.items.find((i) => i.id === "tarik-berkas")?.amount, 850_000);
    assert.strictEqual(estR4.estimationResult?.items.find((i) => i.id === "tarik-berkas")?.amount, 1_300_000);
    assert.strictEqual(estR2.estimationResult?.items.find((i) => i.id === "mutasi-masuk-bpkb"), undefined);
    assert.ok(estR4.estimationResult?.items.find((i) => i.id === "mutasi-masuk-bpkb"));

    // Verify backend API rejects writes to retired njkbMutasiMasuk with 400 LEGACY_CONTRACT_RETIRED
    const retiredNjkbRes = await apiJson(
      baseUrl,
      "PUT",
      "/api/estimation/templates/template-mutasi-ld-r4",
      {
        ...estimationStore.getTemplate("template-mutasi-ld-r4"),
        njkbMutasiMasuk: 250_000_000,
      },
      token
    );
    assert.strictEqual(retiredNjkbRes.status, 400);

    // Historical Order Snapshot Immutability: create order now, mutate OPSEN afterwards, verify order snapshot unchanged
    const createOrderRes = await apiJson(
      baseUrl,
      "POST",
      "/api/orders",
      {
        customer: "NJKB Snapshot Tester",
        nomorHP: "081234500111",
        layanan: "Mutasi Antar Samsat",
        wilayah: "Jakarta Timur",
        nopol: "B 8989 NJK",
        jenisKendaraan: "Mobil",
        wilayahSamsatAsal: "Jakarta Timur",
        samsatAsalId: "samsat-jakarta-timur",
        wilayahSamsatTujuan: "Bekasi",
        samsatTujuanId: "samsat-bekasi",
        metodeLayanan: "Datang Langsung",
        nominalPkbTerakhir: 1_500_000,
        nominalSwdkllj: estR4.estimasiSwdklljTotal,
        biayaJasa: estR4.estimasiBiayaJasa,
        biayaAntarJemput: estR4.estimasiBiayaAntarJemput,
        biayaSamsat: estR4.totalBiayaSamsat,
        totalBiaya: estR4.totalEstimasiAwal,
        totalEstimasi: estR4.totalEstimasiAwal,
        costSnapshot: estR4.costSnapshot,
      },
      token
    );
    assert.strictEqual(createOrderRes.status, 201, JSON.stringify(createOrderRes.body));
    const createdOrderNo = createOrderRes.body?.data?.orderNo || createOrderRes.body?.data?.id || createOrderRes.body?.id;
    assert.ok(createdOrderNo);
    const initialSnapshotTotal = createOrderRes.body?.data?.costSnapshot?.totalEstimasi ?? estR4.totalEstimasiAwal;

    // Update OPSEN afterward to 999rb
    await apiJson(
      baseUrl,
      "PUT",
      "/api/estimation/templates/template-mutasi-as-r4",
      { ...reloadedR4, opsenPkbNominal: 999_000 },
      token
    );

    const fetchedOrderRes = await apiJson(baseUrl, "GET", `/api/orders/${createdOrderNo}`, undefined, token);
    assert.strictEqual(fetchedOrderRes.status, 200);
    const fetchedOrder = fetchedOrderRes.body?.data || fetchedOrderRes.body;
    assert.strictEqual(fetchedOrder.costSnapshot.totalEstimasi, initialSnapshotTotal);
  } finally {
    process.env.AUTH_TOKEN = prevToken;
    (server as any).closeAllConnections?.();
    server.close();
  }
});
