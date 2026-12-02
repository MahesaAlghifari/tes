import test from "node:test";
import assert from "node:assert/strict";
import {
  GENERAL_COST_VARIABLE_KEYS,
  GENERAL_COST_VARIABLE_LABELS,
  GENERAL_COST_VARIABLE_DEFINITIONS,
  assertIntegerRupiah,
  buildGeneralCostVariablesSnapshot,
  confirmGeneralCostVariableActual,
  normalizeGeneralCostVehicleType,
  reconcileGeneralCostSnapshotWithBreakdown,
  resolveEffectiveGeneralCostAmount,
  resolveGeneralCostVariableKeyFromCandidate,
} from "../src/domain/order/generalCostVariables";
import {
  DEFAULT_R4_5YEAR_TEMPLATE,
  DEFAULT_R2_5YEAR_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";
import { hydrateStage56CostFields } from "../src/domain/order/stageCostProjection";
import type { EstimationTemplateConfig } from "../src/domain/estimation/types";
import type { OrderCostBreakdownItem } from "../src/domain/pricing/types";

function cloneTemplate(tpl: EstimationTemplateConfig): EstimationTemplateConfig {
  return JSON.parse(JSON.stringify(tpl));
}

test("General Cost Variables Foundation — all 7 keys, R2/R4, zero safety, sources, immutability & Stage 4/5 parity", async (t) => {
  await t.test("1. Prepares all 7 canonical cost variable keys and exact labels", () => {
    assert.deepStrictEqual([...GENERAL_COST_VARIABLE_KEYS], [
      "bbnkb",
      "opsenBbnkb",
      "pkb",
      "opsenPkb",
      "swdkllj",
      "penerbitanStnk",
      "penerbitanTnkb",
    ]);

    assert.deepStrictEqual(GENERAL_COST_VARIABLE_LABELS, {
      bbnkb: "BBNKB",
      opsenBbnkb: "OPSEN BBNKB",
      pkb: "PKB",
      opsenPkb: "OPSEN PKB",
      swdkllj: "SWDKLLJ",
      penerbitanStnk: "Penerbitan STNK",
      penerbitanTnkb: "Penerbitan TNKB",
    });

    assert.strictEqual(
      resolveGeneralCostVariableKeyFromCandidate({ itemId: "admin-stnk", name: "Admin STNK" }),
      "penerbitanStnk"
    );
    assert.strictEqual(
      resolveGeneralCostVariableKeyFromCandidate({ itemId: "admin-tnkb", name: "Admin TNKB" }),
      "penerbitanTnkb"
    );
    assert.strictEqual(
      resolveGeneralCostVariableKeyFromCandidate({ id: "opsen-pkb", name: "Opsen PKB" }),
      "opsenPkb"
    );
    assert.strictEqual(
      resolveGeneralCostVariableKeyFromCandidate({ id: "bbn", code: "BBN-01" }),
      "bbnkb"
    );
    assert.strictEqual(
      resolveGeneralCostVariableKeyFromCandidate({ itemId: "opsen-bbnkb", name: "OPSEN BBNKB" }),
      "opsenBbnkb"
    );
    assert.strictEqual(GENERAL_COST_VARIABLE_DEFINITIONS.swdkllj.label, "SWDKLLJ");
  });

  await t.test("2. Supports R2 and R4 vehicle normalization and template extraction", () => {
    assert.strictEqual(normalizeGeneralCostVehicleType("Motor"), "R2");
    assert.strictEqual(normalizeGeneralCostVehicleType("R2"), "R2");
    assert.strictEqual(normalizeGeneralCostVehicleType("Mobil"), "R4");
    assert.strictEqual(normalizeGeneralCostVehicleType("R4"), "R4");

    const r4Snap = buildGeneralCostVariablesSnapshot({
      vehicleType: "Mobil",
      template: cloneTemplate(DEFAULT_R4_5YEAR_TEMPLATE),
      overrides: {
        pkb: { estimatedAmount: 2500000, estimatedSource: "manual" },
      },
      capturedAt: "2026-11-28T09:55:00.000Z",
    });

    assert.strictEqual(r4Snap.vehicleType, "R4");
    assert.strictEqual(r4Snap.items.pkb.estimatedAmount, 2500000);
    assert.strictEqual(r4Snap.items.swdkllj.estimatedAmount, 143000);
    assert.strictEqual(r4Snap.items.penerbitanStnk.estimatedAmount, 200000);
    assert.strictEqual(r4Snap.items.penerbitanTnkb.estimatedAmount, 100000);

    const r2Snap = buildGeneralCostVariablesSnapshot({
      vehicleType: "Motor",
      template: cloneTemplate(DEFAULT_R2_5YEAR_TEMPLATE),
      overrides: {
        pkb: { estimatedAmount: 350000, estimatedSource: "manual" },
      },
      capturedAt: "2026-11-28T09:55:00.000Z",
    });

    assert.strictEqual(r2Snap.vehicleType, "R2");
    assert.strictEqual(r2Snap.items.pkb.estimatedAmount, 350000);
    assert.strictEqual(r2Snap.items.swdkllj.estimatedAmount, 35000);
    assert.strictEqual(r2Snap.items.penerbitanStnk.estimatedAmount, 100000);
    assert.strictEqual(r2Snap.items.penerbitanTnkb.estimatedAmount, 60000);
  });

  await t.test("3. Enforces integer Rupiah, separates estimate vs actual, and never auto-confirms zero", () => {
    assert.throws(() => assertIntegerRupiah(1500.5, "PKB"), /integer rupiah/);
    assert.throws(() => assertIntegerRupiah(-100, "PKB"), /negatif/);

    const snap = buildGeneralCostVariablesSnapshot({
      vehicleType: "R4",
      template: cloneTemplate(DEFAULT_R4_5YEAR_TEMPLATE),
      overrides: {
        bbnkb: { estimatedAmount: 0, estimatedSource: "general_rules" },
        opsenBbnkb: { estimatedAmount: 0, estimatedSource: "manual", actualAmount: 0 },
        pkb: { estimatedAmount: 1800000, estimatedSource: "general_rules" },
      },
    });

    // Zero estimate and even unconfirmed zero actual MUST NOT auto-confirm
    assert.strictEqual(snap.items.bbnkb.estimatedAmount, 0);
    assert.strictEqual(snap.items.bbnkb.actualAmount, null);
    assert.strictEqual(snap.items.bbnkb.isActualConfirmed, false);

    assert.strictEqual(snap.items.opsenBbnkb.estimatedAmount, 0);
    assert.strictEqual(snap.items.opsenBbnkb.actualAmount, 0);
    assert.strictEqual(snap.items.opsenBbnkb.isActualConfirmed, false);

    // Explicit confirmation updates actual independently from estimatedAmount
    const confirmed = confirmGeneralCostVariableActual(snap, {
      key: "pkb",
      actualAmount: 1925000,
      actualSource: "messenger",
      confirmedBy: "Adrian Adhari",
      confirmedAt: "2026-11-28T10:15:00.000Z",
    });

    assert.strictEqual(confirmed.items.pkb.estimatedAmount, 1800000);
    assert.strictEqual(confirmed.items.pkb.estimatedSource, "general_rules");
    assert.strictEqual(confirmed.items.pkb.actualAmount, 1925000);
    assert.strictEqual(confirmed.items.pkb.actualSource, "messenger");
    assert.strictEqual(confirmed.items.pkb.isActualConfirmed, true);
    assert.strictEqual(confirmed.items.pkb.confirmedBy, "Adrian Adhari");
    assert.strictEqual(resolveEffectiveGeneralCostAmount(confirmed.items.pkb), 1925000);

    // Explicit confirmation of Rp 0 succeeds ONLY via explicit confirmation action
    const zeroConfirmed = confirmGeneralCostVariableActual(confirmed, {
      key: "bbnkb",
      actualAmount: 0,
      actualSource: "admin_stage5",
      confirmedBy: "Mahesa Alghifari",
    });
    assert.strictEqual(zeroConfirmed.items.bbnkb.isActualConfirmed, true);
    assert.strictEqual(zeroConfirmed.items.bbnkb.actualAmount, 0);
  });

  await t.test("4. Distinguishes General Rules vs manual sources accurately", () => {
    const template = cloneTemplate(DEFAULT_R4_5YEAR_TEMPLATE);
    template.opsenPkbNominal = 320000;

    const snap = buildGeneralCostVariablesSnapshot({
      vehicleType: "R4",
      template,
      overrides: {
        bbnkb: { estimatedAmount: 1500000, estimatedSource: "manual" },
        opsenBbnkb: { estimatedAmount: 990000, estimatedSource: "manual" },
      },
    });

    assert.strictEqual(snap.items.bbnkb.estimatedSource, "manual");
    assert.strictEqual(snap.items.bbnkb.sourceRuleTemplateId, null);
    assert.strictEqual(snap.items.opsenBbnkb.estimatedSource, "manual");

    assert.strictEqual(snap.items.opsenPkb.estimatedAmount, 320000);
    assert.strictEqual(snap.items.opsenPkb.estimatedSource, "general_rules");
    assert.strictEqual(snap.items.opsenPkb.sourceRuleTemplateId, template.id);
    assert.strictEqual(snap.items.penerbitanStnk.estimatedSource, "general_rules");
    assert.strictEqual(snap.items.penerbitanTnkb.estimatedSource, "general_rules");
  });

  await t.test("5. Preserves historical order snapshot when General Estimation Rules change later", () => {
    const mutableRules = cloneTemplate(DEFAULT_R4_5YEAR_TEMPLATE);
    mutableRules.opsenPkbNominal = 250000;
    mutableRules.swdklljPokok = 143000;
    mutableRules.adminStnk = 200000;
    mutableRules.adminTnkb = 100000;

    const oldOrderSnapshot = buildGeneralCostVariablesSnapshot({
      vehicleType: "R4",
      template: mutableRules,
      capturedAt: "2026-11-28T09:00:00.000Z",
    });

    // Simulate Admin updating General Estimation Rules after the order was placed
    mutableRules.opsenPkbNominal = 600000;
    mutableRules.swdklljPokok = 175000;
    mutableRules.adminStnk = 300000;
    mutableRules.adminTnkb = 150000;
    mutableRules.updatedAt = "2026-11-28T11:00:00.000Z";

    // Old snapshot remains immutable
    assert.strictEqual(oldOrderSnapshot.items.opsenPkb.estimatedAmount, 250000);
    assert.strictEqual(oldOrderSnapshot.items.swdkllj.estimatedAmount, 143000);
    assert.strictEqual(oldOrderSnapshot.items.penerbitanStnk.estimatedAmount, 200000);
    assert.strictEqual(oldOrderSnapshot.items.penerbitanTnkb.estimatedAmount, 100000);

    // New order created after update uses new rates
    const newOrderSnapshot = buildGeneralCostVariablesSnapshot({
      vehicleType: "R4",
      template: mutableRules,
      capturedAt: "2026-11-28T11:05:00.000Z",
    });
    assert.strictEqual(newOrderSnapshot.items.opsenPkb.estimatedAmount, 600000);
    assert.strictEqual(newOrderSnapshot.items.swdkllj.estimatedAmount, 175000);
    assert.strictEqual(newOrderSnapshot.items.penerbitanStnk.estimatedAmount, 300000);
    assert.strictEqual(newOrderSnapshot.items.penerbitanTnkb.estimatedAmount, 150000);
  });

  await t.test("6. Prevents double counting across Stage 4 Messenger updates and Stage 5 projection", () => {
    const snap = buildGeneralCostVariablesSnapshot({
      vehicleType: "R4",
      template: cloneTemplate(DEFAULT_R4_5YEAR_TEMPLATE),
      overrides: {
        pkb: { estimatedAmount: 2000000, estimatedSource: "manual" },
        opsenPkb: { estimatedAmount: 400000, estimatedSource: "general_rules" },
      },
    });

    const breakdown: OrderCostBreakdownItem[] = [
      {
        itemId: "pkb",
        variableKey: "pkb",
        code: "PKB-01",
        name: "PKB",
        amount: 2000000,
        category: "Pajak",
        source: "Kendaraan",
      },
      {
        itemId: "opsen-pkb",
        variableKey: "opsenPkb",
        code: "OPKB-01",
        name: "OPSEN PKB",
        amount: 400000,
        category: "Pajak",
        source: "HargaDasarSamsat",
      },
      {
        itemId: "admin-stnk",
        variableKey: "penerbitanStnk",
        code: "ADM-01",
        name: "Admin STNK",
        amount: 200000,
        category: "Samsat",
        source: "HargaDasarSamsat",
      },
    ];

    const messengerProgress: Record<string, any> = {
      "opsen-pkb": {
        componentId: "opsen-pkb",
        name: "OPSEN PKB",
        nominal: 400000,
        masterPrice: 400000,
        actualOrderPrice: 425000,
        isActualConfirmed: true,
        status: "COMPLETED",
        completedAt: "2026-11-28T10:30:00.000Z",
      },
      "admin-stnk": {
        componentId: "admin-stnk",
        name: "Admin STNK",
        nominal: 200000,
        masterPrice: 200000,
        actualOrderPrice: 210000,
        isActualConfirmed: true,
        status: "COMPLETED",
        completedAt: "2026-11-28T10:35:00.000Z",
      },
    };

    const reconciled = reconcileGeneralCostSnapshotWithBreakdown({
      snapshot: snap,
      breakdown,
      messengerComponentProgress: messengerProgress,
    });

    // OPSEN PKB and Penerbitan STNK updated in place — zero duplicate entries
    assert.strictEqual(reconciled.deduplicatedExtraComponents.length, 0);
    assert.strictEqual(reconciled.items.opsenPkb.estimatedAmount, 400000);
    assert.strictEqual(reconciled.items.opsenPkb.actualAmount, 425000);
    assert.strictEqual(reconciled.items.opsenPkb.isActualConfirmed, true);
    assert.strictEqual(reconciled.items.penerbitanStnk.estimatedAmount, 200000);
    assert.strictEqual(reconciled.items.penerbitanStnk.actualAmount, 210000);

    // Sum must equal 2,000,000 + 425,000 + 143,000 + 210,000 + 100,000 = 2,878,000 (not double counted)
    assert.strictEqual(reconciled.effectiveTotal, 2878000);

    // Stage 5 hydration helper (`stageCostProjection.ts`) also avoids customCostItems double counting
    const hydrated = hydrateStage56CostFields({
      costBreakdown: breakdown,
      messengerComponentProgress: messengerProgress,
      biayaJasa: 0,
    });
    assert.strictEqual(hydrated.customCostItems.length, 0);
    assert.strictEqual(hydrated.projectedTotal, 2000000 + 425000 + 210000);
  });
});
