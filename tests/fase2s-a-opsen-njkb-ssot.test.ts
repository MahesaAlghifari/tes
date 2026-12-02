import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import express from "express";
import { DatabaseSync } from "node:sqlite";
import { db } from "../server/src/database/db";
import { initializeSchema } from "../server/src/database/schema";
import {
  OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID,
  planOpsenBbnkbMultiplierMigration,
  rollbackOpsenBbnkbMultiplierMigration,
  runOpsenBbnkbMultiplierMigration,
} from "../server/src/database/migrations/2026-12-02-004-opsen-bbnkb-multiplier";
import { createIsolatedTempDb } from "../server/src/database/testing/isolatedDbHarness";
import {
  dbSystemSettingsRepository,
  ensurePhase2gSsotSchemaAndSeed,
} from "../server/src/repositories/dbSystemSettingsRepository";
import { dbOrderRepository } from "../server/src/repositories/dbOrderRepository";
import { serviceRepository } from "../server/src/repositories/dbServiceRepository";
import { dbWilayahRepository } from "../server/src/repositories/dbWilayahRepository";
import { updateRegionalTaxRule } from "../server/src/controllers/systemSettingsController";
import { errorHandler } from "../server/src/middleware/errorHandler";
import { estimationService } from "../server/src/services/estimationService";
import { calculatePublicOrderPricing } from "../server/src/utils/publicPricingEstimator";
import { getPublicPricingEstimate, createPublicOrder } from "../server/src/controllers/publicController";
import {
  DEFAULT_R4_ANNUAL_TEMPLATE,
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_BBN_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import {
  evaluateFormulaSpec,
  getVariablesForFormulaSection,
} from "../src/domain/estimation/formulaBuilder";
import {
  buildVehicleSimulationResult,
  resolveTabBFieldDefinitions,
  syncGeneralCostComponentsToTemplate,
} from "../src/domain/estimation/generalRulesHelpers";
import { runUnifiedTemplateEstimation } from "../src/domain/estimation/unifiedEstimator";
import { EstimationTemplateConfig } from "../src/domain/estimation/types";
import { WorkspaceCategoryAPanel } from "../src/app/components/estimation/WorkspaceCategoryPanels";
import { resolveComponentDisplayName } from "../src/app/components/estimation/workspaceHelpers";

function tableDigest(targetDb: DatabaseSync, tableName: string): string {
  const rows = targetDb.prepare(`SELECT * FROM ${tableName} ORDER BY 1 ASC`).all();
  return crypto.createHash("sha256").update(JSON.stringify(rows)).digest("hex");
}

function invokeControllerMock(
  handler: any,
  opts: { params?: Record<string, string>; body?: any; query?: Record<string, any> }
): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const req: any = {
      params: opts.params || {},
      body: opts.body || {},
      query: opts.query || {},
      user: { userId: "usr-2sa", nama: "Owner Test 2S-A", role: "administrator" },
      headers: {},
    };
    const res: any = {
      statusCode: 200,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(payload: any) {
        resolve({ status: this.statusCode, body: payload });
        return this;
      },
    };
    const next = (err?: any) => {
      if (!err) return;
      if (err.statusCode) {
        resolve({
          status: err.statusCode,
          body: { success: false, error: { code: err.code, message: err.message } },
        });
      } else {
        reject(err);
      }
    };
    Promise.resolve(handler(req, res, next)).catch(next);
  });
}

test("PHASE 2S-A: OPSEN & NJKB SSOT IMPLEMENTATION, MIGRATION & PARITY SUITE (Isolated DB)", async (t) => {
  initializeSchema(db);
  ensurePhase2gSsotSchemaAndSeed(db);

  await t.test("1. Disposable DB migration 2026-12-02-004: dryRun, up, idempotency, rollback, & integrity checks", async () => {
    const handle = createIsolatedTempDb({
      suitePrefix: "phase2sa_mig",
      initializeAppSchema: true,
    });
    try {
      ensurePhase2gSsotSchemaAndSeed(handle.db);
      // Simulate pre-2S-A DB cleanly via canonical rollback (keeps schema_migrations consistent)
      const cols = handle.db.prepare("PRAGMA table_info(samsat_regional_tax_rules)").all() as Array<{ name: string }>;
      if (cols.some((c) => c.name === "opsen_bbnkb_multiplier")) {
        rollbackOpsenBbnkbMultiplierMigration(handle.db);
      }

      const planBefore = planOpsenBbnkbMultiplierMigration(handle.db);
      assert.strictEqual(planBefore.regionalTableExists, true);
      assert.strictEqual(planBefore.hasColumnBefore, false);
      assert.strictEqual(planBefore.safeToProceed, true);

      const dry = runOpsenBbnkbMultiplierMigration(handle.db, { dryRun: true });
      assert.strictEqual(dry.dryRun, true);
      assert.strictEqual(dry.hasColumnAfter, false);

      const up = runOpsenBbnkbMultiplierMigration(handle.db, { dryRun: false });
      assert.strictEqual(up.applied, true);
      assert.strictEqual(up.columnAdded, true);
      assert.strictEqual(up.hasColumnAfter, true);
      assert.strictEqual(up.foreignKeyViolationsAfter, 0);
      assert.strictEqual(up.integrityCheckOk, true);

      // Existing rows keep null multiplier and PENDING_APPROVAL without default guesses
      const rules = handle.db
        .prepare("SELECT id, opsen_pkb_multiplier, opsen_bbnkb_multiplier, approval_status FROM samsat_regional_tax_rules")
        .all() as any[];
      assert.ok(rules.length >= 3);
      for (const r of rules) {
        assert.strictEqual(r.opsen_bbnkb_multiplier, null);
        assert.strictEqual(r.approval_status, "PENDING_APPROVAL");
      }

      const idempotent = runOpsenBbnkbMultiplierMigration(handle.db, { dryRun: false });
      assert.strictEqual(idempotent.alreadyApplied, true);
      assert.ok(
        handle.db.prepare("SELECT id FROM schema_migrations WHERE id = ?").get(OPSEN_BBNKB_MULTIPLIER_MIGRATION_ID)
      );

      const rb = rollbackOpsenBbnkbMultiplierMigration(handle.db);
      assert.strictEqual(rb.rolledBack, true);
      assert.strictEqual(rb.hasColumnAfter, false);
    } finally {
      handle.cleanup();
    }
  });

  await t.test("2. Regional Rules SSOT: opsenPkbMultiplier & opsenBbnkbMultiplier saved in DB, range validated, zero template duplication", async () => {
    const origJabar = dbSystemSettingsRepository.getRegionalRuleById("RULE-JABAR-ALL-DEFAULT")!;
    try {
      // Negative rejected
      const negRes = await invokeControllerMock(updateRegionalTaxRule, {
        params: { id: "RULE-JABAR-ALL-DEFAULT" },
        body: { opsenBbnkbMultiplier: -0.1 },
      });
      assert.strictEqual(negRes.status, 400);

      // > 1 (>100%) rejected
      const overRes = await invokeControllerMock(updateRegionalTaxRule, {
        params: { id: "RULE-JABAR-ALL-DEFAULT" },
        body: { opsenPkbMultiplier: 1.25 },
      });
      assert.strictEqual(overRes.status, 400);

      // Valid update preserves PENDING_APPROVAL unless explicitly approved
      const okPending = await invokeControllerMock(updateRegionalTaxRule, {
        params: { id: "RULE-JABAR-ALL-DEFAULT" },
        body: { opsenPkbMultiplier: 0.66, opsenBbnkbMultiplier: 0.66 },
      });
      assert.strictEqual(okPending.status, 200);
      assert.strictEqual(okPending.body.data.opsenPkbMultiplier, 0.66);
      assert.strictEqual(okPending.body.data.opsenBbnkbMultiplier, 0.66);
      assert.strictEqual(okPending.body.data.approvalStatus, "PENDING_APPROVAL");

      // Separate R2 (Motor) and R4 (Mobil) regional rows are stored and resolved independently
      db.prepare(`
        INSERT OR REPLACE INTO samsat_regional_tax_rules (
          id, kode_provinsi, nama_provinsi, samsat_id, vehicle_type, service_slug,
          opsen_pkb_multiplier, opsen_bbnkb_multiplier, approval_status, is_active, version, updated_at
        ) VALUES
          ('RULE-TEST-2SA-R2', '32', 'Jawa Barat', 'samsat-depok', 'Motor', 'ALL', 0.5, 0.4, 'APPROVED', 1, 1, datetime('now')),
          ('RULE-TEST-2SA-R4', '32', 'Jawa Barat', 'samsat-depok', 'Mobil', 'ALL', 0.66, 0.66, 'APPROVED', 1, 1, datetime('now'))
      `).run();

      const r2Rule = dbSystemSettingsRepository.resolveApprovedRegionalRule({
        kodeProvinsi: "32",
        namaProvinsi: "Jawa Barat",
        samsatId: "samsat-depok",
        vehicleType: "Motor",
      });
      const r4Rule = dbSystemSettingsRepository.resolveApprovedRegionalRule({
        kodeProvinsi: "32",
        namaProvinsi: "Jawa Barat",
        samsatId: "samsat-depok",
        vehicleType: "Mobil",
      });
      assert.strictEqual(r2Rule?.opsenPkbMultiplier, 0.5);
      assert.strictEqual(r2Rule?.opsenBbnkbMultiplier, 0.4);
      assert.strictEqual(r4Rule?.opsenPkbMultiplier, 0.66);
      assert.strictEqual(r4Rule?.opsenBbnkbMultiplier, 0.66);

      // Templates remain clean without duplicate Opsen % fields
      assert.strictEqual("opsenPkbPercentage" in DEFAULT_R4_ANNUAL_TEMPLATE, false);
      assert.strictEqual("opsenBbnkbPercentage" in DEFAULT_R4_ANNUAL_TEMPLATE, false);
    } finally {
      db.prepare("DELETE FROM samsat_regional_tax_rules WHERE id IN ('RULE-TEST-2SA-R2', 'RULE-TEST-2SA-R4')").run();
      dbSystemSettingsRepository.upsertRegionalRule("RULE-JABAR-ALL-DEFAULT", {
        opsenPkbMultiplier: origJabar.opsenPkbMultiplier,
        opsenBbnkbMultiplier: origJabar.opsenBbnkbMultiplier,
        approvalStatus: origJabar.approvalStatus,
      }, "test-2sa-restore");
    }
  });

  await t.test("3. Canonical Engine & Decision #2: Total Opsen BBNKB = Rp0 when BBNKB Pokok = 0; regional multipliers work cleanly with zero double-counting", () => {
    const approvedJabar: any = {
      id: "RULE-JABAR-SIM",
      namaProvinsi: "Jawa Barat",
      vehicleType: "Mobil",
      opsenPkbMultiplier: 0.66,
      opsenBbnkbMultiplier: 0.66,
      isBbn2ExemptDefault: false,
      approvalStatus: "APPROVED",
    };

    // Case A: Perpanjangan 1 Tahun with active opsen-pkb & opsen-bbnkb + explicit njkb=250jt -> NO BBNKB Pokok -> Opsen BBNKB MUST BE Rp 0!
    const annualTplWithOpsenActive: EstimationTemplateConfig = {
      ...DEFAULT_R4_ANNUAL_TEMPLATE,
      opsenPkbNominal: 0,
      components: DEFAULT_R4_ANNUAL_TEMPLATE.components.map((c) =>
        c.id === "opsen-bbnkb" ? { ...c, isActive: true, includesInTotal: true } : c
      ),
      generalCostComponents: syncGeneralCostComponentsToTemplate(DEFAULT_R4_ANNUAL_TEMPLATE, [
        { variableKey: "bbnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 0.66, includesInTotal: true },
        { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
        { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 143000, ratePercentage: 0, includesInTotal: true },
        { variableKey: "penerbitanStnk", isActive: false, nominalSourceMode: "fixed", defaultValue: 0, ratePercentage: 0, includesInTotal: false },
        { variableKey: "penerbitanTnkb", isActive: false, nominalSourceMode: "fixed", defaultValue: 0, ratePercentage: 0, includesInTotal: false },
      ]).generalCostComponents,
    };

    const annualRun = runUnifiedTemplateEstimation({
      input: {
        pkbDasar: 1_000_000,
        njkb: 250_000_000,
        tanggalJatuhTempo: "2026-12-01",
        tanggalEstimasi: "2026-12-01",
        programSamsat: "NORMAL",
        freeBbn: true,
        provinsiTujuan: "Jawa Barat",
        approvedRegionalRule: approvedJabar,
      },
      syncedTemplate: annualTplWithOpsenActive,
    });
    assert.strictEqual(annualRun.pkbOnly, 1_000_000, "PKB Pokok stays 1jt");
    assert.strictEqual(annualRun.opsenOnly, 660_000, "Opsen PKB = 66% x 1jt = 660rb");
    assert.strictEqual(annualRun.opsenBbnkbOnly, 0, "Opsen BBNKB MUST BE Rp 0 when BBNKB Pokok = 0");
    assert.strictEqual(
      annualRun.result.items.filter((it) => it.id === "opsen-pkb").length,
      1,
      "No double-counted opsen-pkb items"
    );

    // Case B: Balik Nama with freeBbn=false, NJKB=200jt -> BBN Pokok = 2jt -> Opsen BBNKB = 66% x 2jt = 1_320_000
    const bbnTplWithRule: EstimationTemplateConfig = {
      ...DEFAULT_R4_BBN_TEMPLATE,
      opsenPkbNominal: 0,
      components: DEFAULT_R4_BBN_TEMPLATE.components.map((c) =>
        c.id === "opsen-bbnkb" ? { ...c, isActive: true, includesInTotal: true } : c
      ),
      generalCostComponents: undefined,
    };
    const bbnRun = runUnifiedTemplateEstimation({
      input: {
        pkbDasar: 1_500_000,
        njkb: 200_000_000,
        tanggalJatuhTempo: "2026-12-01",
        tanggalEstimasi: "2026-12-01",
        programSamsat: "NORMAL",
        freeBbn: false,
        provinsiTujuan: "Jawa Barat",
        approvedRegionalRule: approvedJabar,
      },
      syncedTemplate: bbnTplWithRule,
    });
    assert.strictEqual(bbnRun.result.items.find((i) => i.id === "bbn")?.amount, 2_000_000);
    assert.strictEqual(bbnRun.opsenBbnkbOnly, 1_320_000);

    // Case C: Same BBN template with freeBbn=true (BBN Pokok = 0) -> Opsen BBNKB MUST BE Rp 0!
    const bbnFreeRun = runUnifiedTemplateEstimation({
      input: {
        pkbDasar: 1_500_000,
        njkb: 200_000_000,
        tanggalJatuhTempo: "2026-12-01",
        tanggalEstimasi: "2026-12-01",
        programSamsat: "NORMAL",
        freeBbn: true,
        provinsiTujuan: "Jawa Barat",
        approvedRegionalRule: approvedJabar,
      },
      syncedTemplate: bbnTplWithRule,
    });
    assert.strictEqual(bbnFreeRun.result.items.find((i) => i.id === "bbn")?.amount, 0);
    assert.strictEqual(bbnFreeRun.opsenBbnkbOnly, 0);

    // FormulaBuilder AST exposes a1.faktorWilayahOpsenPkb & a1.faktorWilayahOpsenBbnkb on Tahunan and b2.njkbInput on BBN/Mutasi
    const a1Vars = getVariablesForFormulaSection("A1", { serviceType: "Tahunan" });
    const b2Vars = getVariablesForFormulaSection("B2", { serviceType: "Balik Nama" });
    assert.ok(a1Vars.some((v) => v.key === "a1.faktorWilayahOpsenPkb"));
    assert.ok(a1Vars.some((v) => v.key === "a1.faktorWilayahOpsenBbnkb"));
    assert.ok(b2Vars.some((v) => v.key === "b2.njkbInput"));

    const astEval = evaluateFormulaSpec(
      {
        primary: { section: "B2", variableKey: "b2.njkbInput" },
        steps: [{ op: "*", section: "A1", variableKey: "a1.faktorWilayahOpsenBbnkb" }],
      },
      {
        pkbDasar: 0,
        tahunTunggakan: 0,
        bulanTunggakan: 0,
        bulanKalender: 0,
        tahunMasaBerlakuStnk: 0,
        hariMasaBerlakuStnk: 0,
        njkb: 100_000_000,
        isJabar: true,
        isFreePenalty: false,
        isFreeBbn: false,
        approvedRegionalRule: approvedJabar,
        template: DEFAULT_R4_ANNUAL_TEMPLATE,
        allComponents: DEFAULT_R4_ANNUAL_TEMPLATE.components,
      }
    );
    assert.strictEqual(astEval.valid, true);
    assert.strictEqual(astEval.value, 66_000_000);
  });

  await t.test("4. Tab B NJKB input definition & Simulation parity (zero global A3 fallback & Rp0 Opsen BBNKB when BBN=0)", () => {
    const fields = resolveTabBFieldDefinitions({
      templates: { Mobil: DEFAULT_R4_ANNUAL_TEMPLATE, Motor: DEFAULT_R2_ANNUAL_TEMPLATE },
    });
    const njkbField = fields.find((f) => f.id === "njkb");
    assert.ok(njkbField, "Tab B must define NJKB field");
    assert.strictEqual(njkbField!.sourceMode, "manual");
    assert.strictEqual(njkbField!.label, "NJKB Kendaraan (Rp)");
    assert.strictEqual(njkbField!.settingKey, "njkbShowInForm");

    const hiddenFields = resolveTabBFieldDefinitions({
      templates: { Mobil: DEFAULT_R4_ANNUAL_TEMPLATE, Motor: DEFAULT_R2_ANNUAL_TEMPLATE },
      feeSettings: { njkbShowInForm: false },
    });
    assert.strictEqual(hiddenFields.find((f) => f.id === "njkb")?.showInForm, false);

    // Simulation with Tahunan & NJKB 180jt -> Opsen BBNKB still 0 because no BBNKB Pokok
    const simRes = buildVehicleSimulationResult({
      vehicle: "Mobil",
      serviceName: "Perpanjangan 1 Tahun",
      template: {
        ...DEFAULT_R4_ANNUAL_TEMPLATE,
        components: DEFAULT_R4_ANNUAL_TEMPLATE.components.map((c) =>
          c.id === "opsen-bbnkb" ? { ...c, isActive: true } : c
        ),
        generalCostComponents: syncGeneralCostComponentsToTemplate(DEFAULT_R4_ANNUAL_TEMPLATE, [
          { variableKey: "bbnkb", isActive: false, nominalSourceMode: "manual", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
          { variableKey: "opsenBbnkb", isActive: true, nominalSourceMode: "percentage_njkb", defaultValue: 0, ratePercentage: 0.66, includesInTotal: true },
          { variableKey: "pkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
          { variableKey: "opsenPkb", isActive: true, nominalSourceMode: "template_rule", defaultValue: 0, ratePercentage: 0, includesInTotal: true },
          { variableKey: "swdkllj", isActive: true, nominalSourceMode: "fixed", defaultValue: 143000, ratePercentage: 0, includesInTotal: true },
          { variableKey: "penerbitanStnk", isActive: false, nominalSourceMode: "fixed", defaultValue: 0, ratePercentage: 0, includesInTotal: false },
          { variableKey: "penerbitanTnkb", isActive: false, nominalSourceMode: "fixed", defaultValue: 0, ratePercentage: 0, includesInTotal: false },
        ]).generalCostComponents,
      },
      samsatDraft: {
        biayaJasaR2: "200000",
        jasaR2Enabled: true,
        biayaJasaR4: "250000",
        jasaR4Enabled: true,
        biayaKhususR2: "0",
        khususR2Enabled: false,
        biayaKhususR4: "0",
        khususR4Enabled: false,
        biayaAntarJemput: "0",
        antarJemputEnabled: false,
        antarJemputIncludesInTotal: true,
        antarJemputMode: "Antar & Jemput",
        opsenR2Enabled: true,
        opsenR4Enabled: true,
        biayaLainnya: [],
        selectedComponents: {},
        selectedComponentsR2: {},
        componentIncludesInTotal: {},
      },
      masterItems: [],
      simulationInput: {
        pkbDasar: 1_500_000,
        njkb: 180_000_000,
        tanggalJatuhTempo: "2026-12-01",
        tanggalEstimasi: "2026-12-01",
        programSamsat: "NORMAL",
      },
    });
    assert.strictEqual(simRes.items.find((i) => i.id === "opsen-bbnkb" || i.id === "general-opsenBbnkb"), undefined);
  });

  await t.test("5. NJKB per-order DB persistence, cross-order isolation, & historical snapshot immutability", () => {
    const orderNoA = `ORD-2SA-A-${Date.now()}`;
    const orderNoB = `ORD-2SA-B-${Date.now()}`;
    dbOrderRepository.saveOrder({
      orderNo: orderNoA,
      customer: "Pelanggan NJKB A",
      nomorHP: "08111111111",
      layanan: "Balik Nama",
      nopol: "D 1111 AA",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Depok",
      samsatAsalId: "samsat-depok",
      njkb: 120_000_000,
      biayaJasa: 500_000,
      biayaSamsat: 2_000_000,
      pkb: 1_000_000,
      opsenPkb: 660_000,
      opsenBbnkb: 792_000,
      swdkllj: 143_000,
      totalEstimasi: 2_500_000,
      currentStep: 1,
      currentStageName: "Verifikasi",
      createdAt: new Date().toISOString(),
      costSnapshot: {
        serviceId: "balik-nama",
        serviceName: "Balik Nama",
        samsatId: "samsat-depok",
        samsatName: "Samsat Depok",
        metodeLayanan: "Datang Langsung",
        njkb: 120_000_000,
        biayaJasa: 500_000,
        biayaSamsat: 2_000_000,
        biayaAntarJemput: 0,
        pkb: 1_000_000,
        opsenPkb: 660_000,
        opsenBbnkb: 792_000,
        swdkllj: 143_000,
        dendaSwdkllj: 0,
        totalEstimasi: 2_500_000,
        breakdown: [],
        createdAt: new Date().toISOString(),
      },
    } as any);

    dbOrderRepository.saveOrder({
      orderNo: orderNoB,
      customer: "Pelanggan NJKB B",
      nomorHP: "08222222222",
      layanan: "Balik Nama",
      nopol: "D 2222 BB",
      jenisKendaraan: "Mobil",
      wilayahSamsatAsal: "Depok",
      samsatAsalId: "samsat-depok",
      njkb: 350_000_000,
      biayaJasa: 500_000,
      biayaSamsat: 4_000_000,
      pkb: 2_000_000,
      totalEstimasi: 4_500_000,
      currentStep: 1,
      currentStageName: "Verifikasi",
      createdAt: new Date().toISOString(),
    } as any);

    const reloadA = dbOrderRepository.getByOrderNo(orderNoA)! as any;
    const reloadB = dbOrderRepository.getByOrderNo(orderNoB)! as any;
    assert.strictEqual(reloadA.njkb, 120_000_000);
    assert.strictEqual(reloadA.costSnapshot?.njkb, 120_000_000);
    assert.strictEqual(reloadB.njkb, 350_000_000);

    // Changing regional rule afterward does NOT alter saved historical orderA snapshot
    const digestBefore = tableDigest(db, "orders");
    dbSystemSettingsRepository.upsertRegionalRule("RULE-JABAR-ALL-DEFAULT", {
      opsenPkbMultiplier: 0.55,
    }, "test-2sa-immut");
    assert.strictEqual(tableDigest(db, "orders"), digestBefore, "Historical orders table must stay immutable");
    dbSystemSettingsRepository.upsertRegionalRule("RULE-JABAR-ALL-DEFAULT", {
      opsenPkbMultiplier: null,
    }, "test-2sa-restore");
  });

  await t.test("6. Public Estimator separates estimasiOpsenPkb & estimasiOpsenBbnkb cleanly from estimasiPkbPokok + API HTTP round-trip", async () => {
    const svc = serviceRepository.getById("svc-perp-1th")!;
    const officeDepok = dbWilayahRepository.getAllSamsatOffices().find((o) => o.wilayah === "Depok")!;

    // Seed an APPROVED regional rule for test verification and restore in finally
    db.prepare(`
      INSERT OR REPLACE INTO samsat_regional_tax_rules (
        id, kode_provinsi, nama_provinsi, samsat_id, vehicle_type, service_slug,
        opsen_pkb_multiplier, opsen_bbnkb_multiplier, approval_status, is_active, version, updated_at
      ) VALUES ('RULE-2SA-PUBLIC-DEP', '32', 'Jawa Barat', 'samsat-depok', 'Mobil', 'ALL', 0.66, 0.66, 'APPROVED', 1, 1, datetime('now'))
    `).run();

    try {
      const pub = calculatePublicOrderPricing({
        masterService: svc,
        officeAsal: officeDepok,
        metodeLayanan: "Datang Langsung",
        tipeKendaraan: "Mobil",
        pkbDasar: 1_000_000,
        njkb: 175_000_000,
      });

      assert.strictEqual(pub.estimasiPkbPokok, 1_000_000, "estimasiPkbPokok must strictly equal PKB Pokok alone");
      assert.strictEqual(pub.estimasiOpsenPkb, 660_000, "estimasiOpsenPkb must be separated at 66%");
      assert.strictEqual(pub.estimasiOpsenBbnkb, 0, "estimasiOpsenBbnkb must be Rp0 on Tahunan (no BBN Pokok)");
      assert.strictEqual(
        pub.totalBiayaSamsat,
        pub.estimasiPkbPokok +
          (pub.estimasiOpsenPkb || 0) +
          (pub.estimasiOpsenBbnkb || 0) +
          pub.estimasiDendaPkb +
          pub.estimasiSwdklljTotal +
          pub.estimasiDendaSwdkllj +
          pub.estimasiBiayaProsesAdmin
      );

      // HTTP endpoint round-trip test via local Express app
      const app = express();
      app.use(express.json());
      app.get("/api/v1/public/pricing", getPublicPricingEstimate);
      app.post("/api/v1/public/orders", createPublicOrder);
      app.use(errorHandler);
      const server = app.listen(0);
      const addr: any = server.address();
      const base = `http://127.0.0.1:${addr.port}`;
      try {
        const resGet = await fetch(
          `${base}/api/v1/public/pricing?serviceId=svc-perp-1th&samsatId=samsat-depok&metodeLayanan=Datang+Langsung&tipeKendaraan=Mobil&nominalPkbTerakhir=1000000&njkb=175000000`
        );
        assert.strictEqual(resGet.status, 200);
        const bodyGet: any = await resGet.json();
        assert.strictEqual(bodyGet.data.estimasiPkbPokok, 1_000_000);
        assert.strictEqual(bodyGet.data.estimasiOpsenPkb, 660_000);
        assert.strictEqual(bodyGet.data.estimasiOpsenBbnkb, 0);

        const resPost = await fetch(`${base}/api/v1/public/orders`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": "2sa-pub-order-001" },
          body: JSON.stringify({
            customer: "Rina Opsen Test",
            nomorHP: "081234567891",
            serviceId: "svc-perp-1th",
            samsatAsalId: "samsat-depok",
            metodeLayanan: "Datang Langsung",
            tipeKendaraan: "Mobil",
            nopol: "B 2026 OPS",
            nominalPkbTerakhir: 1_000_000,
            njkb: 175_000_000,
          }),
        });
        assert.strictEqual(resPost.status, 201);
        const postJson: any = await resPost.json();
        const savedOrder = dbOrderRepository.getByOrderNo(postJson.data.orderNo)! as any;
        assert.strictEqual(savedOrder.njkb, 175_000_000);
        assert.strictEqual(savedOrder.opsenPkb, 660_000);
        assert.strictEqual(savedOrder.opsenBbnkb, 0);
      } finally {
        server.close();
      }
    } finally {
      db.prepare("DELETE FROM samsat_regional_tax_rules WHERE id = 'RULE-2SA-PUBLIC-DEP'").run();
    }
  });

  await t.test("7. Static source guard: A1 regional SSOT, Tab B manual NJKB, Tahunan Opsen hydration", () => {
    const panelsSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/components/estimation/WorkspaceCategoryPanels.tsx"),
      "utf8"
    );
    const buatOrderSrc = fs.readFileSync(
      path.join(process.cwd(), "src/app/components/BuatOrder.tsx"),
      "utf8"
    );
    const estSvcSrc = fs.readFileSync(
      path.join(process.cwd(), "server/src/services/estimationService.ts"),
      "utf8"
    );
    assert.ok(!panelsSrc.includes("samsat_regional_tax_rules"), "A1 UI must not expose legacy samsat_regional_tax_rules banner/selector");
    assert.ok(!panelsSrc.includes("ATURAN PERSENTASE OPSEN WILAYAH"), "Legacy ATURAN PERSENTASE OPSEN WILAYAH section must be removed");
    assert.ok(!panelsSrc.includes("PENDING_APPROVAL"), "Legacy PENDING_APPROVAL regional UI status must be removed from A1");
    assert.ok(panelsSrc.includes("Persentase Opsen PKB (%)") && panelsSrc.includes("Persentase Opsen BBNKB (%)"), "A1 parameter rows Persentase Opsen PKB (%) and BBNKB (%) must stay intact");
    assert.ok(!panelsSrc.includes("Dikalikan PKB Dasar sesuai"), "Description below Persentase Opsen PKB (%) must be removed");
    assert.ok(!panelsSrc.includes("Dikalikan BBNKB Pokok saat"), "Description below Persentase Opsen BBNKB (%) must be removed");
    assert.ok(!panelsSrc.includes("Sumber tunggal komponen"), "Description below biayaCetakSkp parameter must be removed");
    assert.ok(panelsSrc.includes("TAB_B_NJKB_INPUT_DEF"), "Tab B must render canonical NJKB input row");
    assert.ok(buatOrderSrc.includes("input-order-njkb"), "BuatOrder must render per-order NJKB input");
    assert.ok(estSvcSrc.includes('"opsen-pkb", "opsen-bbnkb"'), "EstimationService must hydrate Opsen rows read-only for Tahunan");

    // SSR Smoke Check on WorkspaceCategoryAPanel with PENDING regional rule loaded
    const dkiRule = dbSystemSettingsRepository.getRegionalRuleById("RULE-DKI-ALL-DEFAULT");
    assert.ok(dkiRule, "RULE-DKI-ALL-DEFAULT must exist in seeded DB");
    const sampleRules = [dkiRule as any];
    const a1Html = renderToStaticMarkup(
      React.createElement(WorkspaceCategoryAPanel, {
        serviceName: "Perpanjangan 1 Tahun",
        supportsAdminStnkTnkb: false,
        vehicleDrafts: {
          Motor: {
            koefDenda: "2",
            pembagiBulan: "12",
            swdklljPokok: "35000",
            dendaSwdkllj: "8000",
            biayaCetakSkp: "50000",
            adminStnk: "0",
            adminTnkb: "0",
            components: DEFAULT_R2_ANNUAL_TEMPLATE.components,
          },
          Mobil: {
            koefDenda: "2",
            pembagiBulan: "12",
            swdklljPokok: "143000",
            dendaSwdkllj: "35000",
            biayaCetakSkp: "100000",
            adminStnk: "0",
            adminTnkb: "0",
            components: DEFAULT_R4_ANNUAL_TEMPLATE.components,
          },
        },
        generalTemplates: {
          Motor: DEFAULT_R2_ANNUAL_TEMPLATE,
          Mobil: DEFAULT_R4_ANNUAL_TEMPLATE,
        },
        isSaving: false,
        isEditing: false,
        isDirty: false,
        onStartEdit: () => {},
        onResetCategory: () => {},
        onCancelEdit: () => {},
        onSaveCategory: () => {},
        onUpdateParameter: () => {},
        onUpdateGeneralComponent: () => {},
        onUpdateRoundingMultiple: () => {},
        regionalRules: sampleRules,
      })
    );
    assert.ok(!a1Html.includes("Aturan Persentase Opsen Wilayah"));
    assert.ok(!a1Html.includes("samsat_regional_tax_rules"));
    assert.ok(!a1Html.includes("PENDING_APPROVAL"));
    assert.ok(!a1Html.includes("Scope ALL"));
    assert.ok(!a1Html.includes("DKI Jakarta"));
    assert.ok(!a1Html.includes("formulaBuilder"));
    assert.ok(!a1Html.includes("monthOffset"));
    assert.ok(!a1Html.includes("BBN2 exempt default"));
    assert.ok(!a1Html.includes("Dikalikan PKB Dasar"));
    assert.ok(!a1Html.includes("Dikalikan BBNKB Pokok"));
    assert.ok(!a1Html.includes("Sumber tunggal komponen"));
    assert.ok(a1Html.includes("A1. Parameter Rumus"));
    assert.ok(a1Html.includes("A2. Nominal Denda &amp; Biaya Proses"));
    assert.ok(a1Html.includes("A3. Master Nominal"));
    assert.ok(a1Html.includes("A4. Pembulatan Otomatis Hasil Estimasi"));
    assert.ok(a1Html.includes("Persentase Opsen PKB (%)"));
    assert.ok(a1Html.includes("Persentase Opsen BBNKB (%)"));
    assert.ok(a1Html.includes("Belum Dikonfigurasi"));
    assert.strictEqual(
      resolveComponentDisplayName({ id: "opsen-pkb", name: "OPSEN PKB (Pajak Daerah)" }),
      "OPSEN PKB"
    );
    assert.strictEqual(
      DEFAULT_R4_ANNUAL_TEMPLATE.components.find((c) => c.id === "opsen-pkb")?.name,
      "OPSEN PKB"
    );
  });
});
