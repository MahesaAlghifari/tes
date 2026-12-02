import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  BUILTIN_RULE_HANDLERS,
  calculateEstimation,
  calculatePkbPenalty,
  FIXED_ROUNDING_INCREMENT,
  roundUpToRp1000,
} from "../src/domain/estimation/estimationEngine";
import {
  DEFAULT_R2_ANNUAL_TEMPLATE,
  DEFAULT_R4_ANNUAL_TEMPLATE,
} from "../src/domain/estimation/defaultTemplates";

const EXPLANATION_MODAL_PATH = path.resolve(
  process.cwd(),
  "src/app/components/estimation/CalculationExplanationModal.tsx"
);

test("Denda PKB Tertunggak — Rp 1.000 Ceiling Rounding, Shared Method Parity & UI Explanation", async (t) => {
  await t.test("1. Rounding unit tests match Rp 1.000 ceiling specification across all edge values", () => {
    const cases: Array<[number, number]> = [
      [0, 0],
      [1, 1000],
      [24000, 24000],
      [24001, 25000],
      [24500, 25000],
      [24999, 25000],
      [25000, 25000],
      [25001, 26000],
      [99999, 100000],
    ];

    for (const [raw, expected] of cases) {
      assert.strictEqual(
        roundUpToRp1000(raw),
        expected,
        `Expected roundUpToRp1000(${raw}) === ${expected}`
      );
    }

    // Negative and non-finite safety
    assert.strictEqual(roundUpToRp1000(-500), 0);
    assert.strictEqual(roundUpToRp1000(Number.NaN), 0);
    assert.strictEqual(FIXED_ROUNDING_INCREMENT, 1000);
  });

  await t.test("2. Shared calculatePkbPenalty keeps Denda PKB Pajak Baru & Tertunggak in parity without drifting", () => {
    // Equivalent 1 full year (12/12 months vs 1 overdue year) at PKB 51.000, coef 48% => raw 24.480 => Rp 25.000
    const pajakBaruFullYear = calculatePkbPenalty({
      pkbBase: 51000,
      koefisienDenda: 0.48,
      divisor: 12,
      durationUnits: 12,
      programSamsat: "NORMAL",
    });

    const tertunggakOneYear = calculatePkbPenalty({
      pkbBase: 51000 * 1,
      koefisienDenda: 0.48,
      divisor: 1,
      durationUnits: 1,
      programSamsat: "NORMAL",
    });

    assert.strictEqual(pajakBaruFullYear, 25000);
    assert.strictEqual(tertunggakOneYear, 25000);
    assert.strictEqual(pajakBaruFullYear, tertunggakOneYear);

    // Distinct PKB bases: 2 full overdue years on 51.000 => PKB Tertunggak = 102.000 => raw 48.960 => Rp 49.000
    // New-year monthly delay of 3 months on 51.000 => raw 6.120 => Rp 7.000
    const tertunggakTwoYears = BUILTIN_RULE_HANDLERS.DENDA_PKB_TERTUNGGAK({
      pkbDasar: 51000,
      tahunTunggakan: 2,
      bulanTunggakan: 3,
      programSamsat: "NORMAL",
      template: { ...DEFAULT_R2_ANNUAL_TEMPLATE, koefisienDenda: 0.48, kelipatanPembulatan: 500 },
      manualValues: {},
    });
    const pajakBaruThreeMonths = BUILTIN_RULE_HANDLERS.DENDA_PKB_PAJAK_BARU({
      pkbDasar: 51000,
      tahunTunggakan: 2,
      bulanTunggakan: 3,
      programSamsat: "NORMAL",
      template: { ...DEFAULT_R2_ANNUAL_TEMPLATE, koefisienDenda: 0.48, pembagiBulan: 12, kelipatanPembulatan: 500 },
      manualValues: {},
    });
    assert.strictEqual(tertunggakTwoYears, 49000);
    assert.strictEqual(pajakBaruThreeMonths, 7000);

    // Ignores legacy template.kelipatanPembulatan: 500 (OPDB Motor template before fix produced 24.500 instead of 25.000)
    const r2Legacy500 = BUILTIN_RULE_HANDLERS.DENDA_PKB_TERTUNGGAK({
      pkbDasar: 51000,
      tahunTunggakan: 1,
      bulanTunggakan: 0,
      programSamsat: "NORMAL",
      template: { ...DEFAULT_R2_ANNUAL_TEMPLATE, koefisienDenda: 0.48, kelipatanPembulatan: 500 },
      manualValues: {},
    });
    assert.strictEqual(r2Legacy500, 25000, "Must ignore legacy Rp 500 and round up 24.480 to Rp 25.000");

    // Intermediate calculation precision is preserved before final ceiling rounding (no premature step rounding)
    // Example: pkb = 100.000, koef = 0.25, years = 1 => raw 25.000 => 25.000 (not bumped)
    const exactBoundary = BUILTIN_RULE_HANDLERS.DENDA_PKB_TERTUNGGAK({
      pkbDasar: 100000,
      tahunTunggakan: 1,
      bulanTunggakan: 0,
      programSamsat: "NORMAL",
      template: { ...DEFAULT_R4_ANNUAL_TEMPLATE, koefisienDenda: 0.25 },
      manualValues: {},
    });
    assert.strictEqual(exactBoundary, 25000);

    // Zero duration or FREE Biaya Denda returns 0 cleanly
    assert.strictEqual(
      BUILTIN_RULE_HANDLERS.DENDA_PKB_TERTUNGGAK({
        pkbDasar: 1000000,
        tahunTunggakan: 0,
        bulanTunggakan: 4,
        programSamsat: "NORMAL",
        template: DEFAULT_R4_ANNUAL_TEMPLATE,
        manualValues: {},
      }),
      0
    );
    assert.strictEqual(
      BUILTIN_RULE_HANDLERS.DENDA_PKB_TERTUNGGAK({
        pkbDasar: 1000000,
        tahunTunggakan: 2,
        bulanTunggakan: 4,
        programSamsat: "FREE Biaya Denda",
        template: DEFAULT_R4_ANNUAL_TEMPLATE,
        manualValues: {},
      }),
      0
    );
  });

  await t.test("3. R4 & R2 end-to-end estimation keeps SWDKLLJ and reference totals intact", () => {
    const r4Res = calculateEstimation(
      {
        pkbDasar: 3964000,
        tanggalJatuhTempo: "2023-12-23",
        tanggalEstimasi: "2026-10-17",
        programSamsat: "NORMAL",
      },
      { ...DEFAULT_R4_ANNUAL_TEMPLATE, kelipatanPembulatan: 500 }
    );
    assert.strictEqual(r4Res.items.find((i) => i.id === "denda-pkb-tertunggak")?.amount, 3806000);
    assert.strictEqual(r4Res.items.find((i) => i.id === "denda-pkb-pajak-baru")?.amount, 1586000);
    assert.strictEqual(r4Res.totalDendaPkb, 5392000);
    assert.strictEqual(r4Res.totalSwdkllj, 429000);
    assert.strictEqual(r4Res.totalDendaSwdkllj, 300000);
    assert.strictEqual(r4Res.totalEstimasi, 18363000);

    const r2Res = calculateEstimation(
      {
        pkbDasar: 51000,
        tanggalJatuhTempo: "2025-09-08",
        tanggalEstimasi: "2026-10-17",
        programSamsat: "NORMAL",
      },
      { ...DEFAULT_R2_ANNUAL_TEMPLATE, kelipatanPembulatan: 500 }
    );
    assert.strictEqual(r2Res.items.find((i) => i.id === "denda-pkb-tertunggak")?.amount, 25000);
    assert.strictEqual(r2Res.items.find((i) => i.id === "denda-pkb-pajak-baru")?.amount, 15000);
    assert.strictEqual(r2Res.totalDendaPkb, 40000);
    assert.strictEqual(r2Res.totalSwdkllj, 70000);
    assert.strictEqual(r2Res.totalDendaSwdkllj, 64000);
    assert.strictEqual(r2Res.totalEstimasi, 526000);
  });

  await t.test("4. CalculationExplanationModal reuses shared penalty method and removes obsolete Rp500 explanation", () => {
    const src = fs.readFileSync(EXPLANATION_MODAL_PATH, "utf8");
    assert.match(src, /calculatePkbPenalty/);
    assert.match(src, /FIXED_ROUNDING_INCREMENT/);
    assert.match(src, /PKB Tertunggak \(PKB Dasar × \$\{overdueYears\} Tahun\) × \$\{koefPct\}/);
    assert.match(src, /selalu dibulatkan ke atas ke kelipatan Rp \$\{pembulatan\.toLocaleString\("id-ID"\)\} berikutnya/);
    assert.match(src, /resolveRoundingIncrement\s*\(\s*activeTemplate\?\.kelipatanPembulatan,\s*FIXED_ROUNDING_INCREMENT\s*\)/);
    assert.doesNotMatch(src, /Rp\s*500\b/);
  });
});
