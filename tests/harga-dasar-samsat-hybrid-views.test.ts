import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, "..");

test("Harga Dasar Samsat Hybrid 2-View Mode (Master-Detail + Grouped Matrix)", async (t) => {
  const hdsSrc = fs.readFileSync(
    path.join(rootDir, "src/app/components/HargaDasarSamsat.tsx"),
    "utf8"
  );
  const matrixSrc = fs.readFileSync(
    path.join(rootDir, "src/app/components/HargaDasarGroupedMatrix.tsx"),
    "utf8"
  );

  await t.test("1. Both Master-Detail and Grouped Matrix view tabs are wired with dirty-state guard", () => {
    assert.ok(hdsSrc.includes("Master-Detail (Per Samsat)"));
    assert.ok(hdsSrc.includes("Grouped Matrix (Lintas Wilayah)"));
    assert.ok(hdsSrc.includes('type HargaDasarViewMode = "master-detail" | "grouped-matrix"'));
    assert.ok(hdsSrc.includes('{ type: "viewMode"; mode: HargaDasarViewMode }'));
    assert.ok(hdsSrc.includes('requestTransition({ type: "viewMode", mode: "master-detail" })'));
    assert.ok(hdsSrc.includes('requestTransition({ type: "viewMode", mode: "grouped-matrix" })'));
    assert.ok(hdsSrc.includes("handleMatrixSelectAndEdit"));
  });

  await t.test("2. Grouped Matrix splits R4 & R2, pins STANDAR NASIONAL inside sticky thead, removes sub-groups & metadata subtitle", () => {
    // R4/R2 split inside Grouped Matrix
    assert.ok(matrixSrc.includes('useState<MatrixVehicleType>("Mobil")'));
    assert.ok(matrixSrc.includes("Mobil (R4)"));
    assert.ok(matrixSrc.includes("Motor (R2)"));

    // STANDAR NASIONAL pinned inside sticky thead (never scrolls vertically out of view)
    const theadStart = matrixSrc.indexOf('<thead className="sticky top-0 z-20 bg-card">');
    const theadEnd = matrixSrc.indexOf("</thead>", theadStart);
    const standPos = matrixSrc.indexOf("STANDAR NASIONAL", theadStart);
    assert.ok(theadStart > 0 && theadEnd > theadStart && standPos > theadStart && standPos < theadEnd);

    // Categories limited cleanly to Mutasi Keluar & Mutasi Masuk, with zero sub-groups
    assert.ok(matrixSrc.includes("Mutasi Keluar"));
    assert.ok(matrixSrc.includes("Mutasi Masuk"));
    assert.strictEqual(matrixSrc.includes("Sub-Grup Kolom"), false);
    assert.strictEqual(matrixSrc.includes("MATRIX_SUBGROUP_SIZE"), false);

    // No category/vehicle subtitle below component column headers and zero internal codes
    assert.strictEqual(matrixSrc.includes("• R4 / R2"), false);
    assert.strictEqual(matrixSrc.includes("comp.code"), false);

    // Reuses shared actions & resolver cleanly
    assert.ok(matrixSrc.includes("Konfigurasi Komponen"));
    assert.ok(matrixSrc.includes("Tambah Komponen"));
    assert.ok(matrixSrc.includes("resolveEffectiveTariff("));
  });
});
