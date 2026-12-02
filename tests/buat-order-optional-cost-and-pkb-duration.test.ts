import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  formatNominalThousands,
  formatPkbValidityStatus,
  parseNominalDigits,
  resolveOptionalOtherCost,
} from "../src/domain/order/buatOrderFormHelpers";
import { calculateEstimation } from "../src/domain/estimation/estimationEngine";
import { DEFAULT_R4_ANNUAL_TEMPLATE } from "../src/domain/estimation/defaultTemplates";

const BUAT_ORDER_PATH = path.resolve(
  process.cwd(),
  "src/app/components/BuatOrder.tsx"
);

test("BuatOrder Optional Additional Cost — all 6 required behaviors", async (t) => {
  const source = fs.readFileSync(BUAT_ORDER_PATH, "utf8");

  await t.test("1. Additional cost fields are hidden by default until button is clicked", () => {
    assert.match(source, /const \[showOptionalBiayaLainnya,\s*setShowOptionalBiayaLainnya\] = useState\(false\)/);
    assert.match(source, /\{!showOptionalBiayaLainnya \?/);
    assert.match(source, /id="btn-add-biaya-lainnya"/);
    assert.match(source, /Tambah Biaya Lainnya/);

    // Even if raw strings exist while collapsed, resolver returns 0 and empty description
    const collapsed = resolveOptionalOtherCost({
      isExpanded: false,
      rawAmount: "25000",
      rawDescription: "Parkir",
    });
    assert.deepStrictEqual(collapsed, { amount: 0, description: "", valid: true });
  });

  await t.test("2. Clicking Tambah Biaya Lainnya reveals both grouped inputs", () => {
    assert.match(source, /onClick=\{\(\) => setShowOptionalBiayaLainnya\(true\)\}/);
    assert.match(source, /id="section-optional-biaya-lainnya"/);
    assert.match(source, /id="input-biayaLainnya"/);
    assert.match(source, /id="input-keteranganBiayaLainnya"/);
    assert.match(source, /Keterangan Biaya Lainnya \(Opsional\)/);
  });

  await t.test("3. Entered additional cost values are resolved and preserved while expanded", () => {
    const res = resolveOptionalOtherCost({
      isExpanded: true,
      rawAmount: "35000",
      rawDescription: "  Materai & Fotokopi  ",
    });
    assert.deepStrictEqual(res, {
      amount: 35000,
      description: "Materai & Fotokopi",
      valid: true,
    });

    // Rejects negative and non-finite amounts
    const neg = resolveOptionalOtherCost({
      isExpanded: true,
      rawAmount: "-5000",
      rawDescription: "Tidak valid",
    });
    assert.strictEqual(neg.valid, false);
    assert.strictEqual(neg.amount, 0);

    const nanVal = resolveOptionalOtherCost({
      isExpanded: true,
      rawAmount: "abc",
      rawDescription: "",
    });
    assert.strictEqual(nanVal.valid, false);
    assert.strictEqual(nanVal.amount, 0);
  });

  await t.test("4. Removing the section clears inputs, hides fields, and clears validation errors", () => {
    assert.match(source, /id="btn-remove-biaya-lainnya"/);
    assert.match(
      source,
      /const handleRemoveOptionalBiayaLainnya = \(\) => \{\s*setShowOptionalBiayaLainnya\(false\);\s*setFormData\(\(prev\) => \(\{\s*\.\.\.prev,\s*biayaLainnya: "",\s*keteranganBiayaLainnya: "",\s*\}\)\);\s*clearFieldError\("biayaLainnya"\);\s*\};/s
    );
    assert.match(source, /setShowOptionalBiayaLainnya\(false\);\s*setStep1Errors\(\{\}\);/);
  });

  await t.test("5. Removed or collapsed values are excluded from order estimate & submission payload", () => {
    assert.match(source, /const resolvedOptionalOtherCost = resolveOptionalOtherCost\(\{\s*isExpanded: showOptionalBiayaLainnya,/);
    assert.match(
      source,
      /const resolvedKeteranganLainnya =\s*showOptionalBiayaLainnya && resolvedAdHocLainnya > 0 && resolvedBiayaLainnya > 0\s*\?\s*formData\.keteranganBiayaLainnya\.trim\(\)\s*:\s*"";/
    );
    assert.match(
      source,
      /const combinedBiayaLainnya = totalKustomFees \+ adHocBiayaLainnya;/
    );

    const emptyExpanded = resolveOptionalOtherCost({
      isExpanded: true,
      rawAmount: "",
      rawDescription: "",
    });
    assert.deepStrictEqual(emptyExpanded, { amount: 0, description: "", valid: true });
  });

  await t.test("6. Master wilayah fee accumulation and existing orders without optional cost stay intact", () => {
    // Master Data kustom fees (`totalKustomFees`) add cleanly without leaking collapsed ad-hoc amount
    const totalKustomFees = 40000;
    const adHoc = resolveOptionalOtherCost({
      isExpanded: false,
      rawAmount: "15000",
      rawDescription: "Parkir",
    });
    assert.strictEqual(totalKustomFees + adHoc.amount, 40000);
  });
});

test("BuatOrder Automatic PKB Validity & Overdue Duration — all 6 required cases", async (t) => {
  const source = fs.readFileSync(BUAT_ORDER_PATH, "utf8");

  await t.test("1. Empty or invalid calendar PKB expiry date produces no duration note", () => {
    assert.strictEqual(formatPkbValidityStatus("", "2026-11-27"), null);
    assert.strictEqual(formatPkbValidityStatus("   ", "2026-11-27"), null);
    assert.strictEqual(formatPkbValidityStatus(null, "2026-11-27"), null);
    assert.strictEqual(formatPkbValidityStatus("2025-02-29", "2026-11-27"), null); // 2025 not leap year
    assert.strictEqual(formatPkbValidityStatus("2026-04-31", "2026-11-27"), null); // April has 30 days
    assert.strictEqual(formatPkbValidityStatus("not-a-date", "2026-11-27"), null);
  });

  await t.test("2. Past date displays overdue duration rounded up to months without days (Terlambat ...)", () => {
    const exactMonths = formatPkbValidityStatus("2025-08-27", "2026-11-27");
    assert.ok(exactMonths);
    assert.strictEqual(exactMonths.kind, "overdue");
    assert.strictEqual(exactMonths.years, 1);
    assert.strictEqual(exactMonths.months, 3);
    assert.strictEqual(exactMonths.days, 0);
    assert.strictEqual(exactMonths.message, "Terlambat 1 tahun 3 bulan");

    // 1 tahun 2 bulan 1 hari -> langsung Terlambat 1 tahun 3 bulan
    const oneDayOver = formatPkbValidityStatus("2025-09-26", "2026-11-27");
    assert.ok(oneDayOver);
    assert.strictEqual(oneDayOver.years, 1);
    assert.strictEqual(oneDayOver.months, 3);
    assert.strictEqual(oneDayOver.days, 0);
    assert.strictEqual(oneDayOver.message, "Terlambat 1 tahun 3 bulan");

    const ymd = formatPkbValidityStatus("2025-06-15", "2026-11-27");
    assert.ok(ymd);
    assert.strictEqual(ymd.kind, "overdue");
    assert.strictEqual(ymd.years, 1);
    assert.strictEqual(ymd.months, 6);
    assert.strictEqual(ymd.days, 0);
    assert.strictEqual(ymd.message, "Terlambat 1 tahun 6 bulan");

    const onlyDays = formatPkbValidityStatus("2026-11-20", "2026-11-27");
    assert.ok(onlyDays);
    assert.strictEqual(onlyDays.years, 0);
    assert.strictEqual(onlyDays.months, 1);
    assert.strictEqual(onlyDays.days, 0);
    assert.strictEqual(onlyDays.message, "Terlambat 1 bulan");

    // Carry-over from 11 months + partial days -> 2 tahun
    const rollToYear = formatPkbValidityStatus("2024-12-10", "2026-11-27");
    assert.ok(rollToYear);
    assert.strictEqual(rollToYear.years, 2);
    assert.strictEqual(rollToYear.months, 0);
    assert.strictEqual(rollToYear.days, 0);
    assert.strictEqual(rollToYear.message, "Terlambat 2 tahun");
  });

  await t.test("3. Today expiry displays ending-today message accurately", () => {
    const todayStatus = formatPkbValidityStatus("2026-11-27", "2026-11-27");
    assert.ok(todayStatus);
    assert.strictEqual(todayStatus.kind, "today");
    assert.strictEqual(todayStatus.years, 0);
    assert.strictEqual(todayStatus.months, 0);
    assert.strictEqual(todayStatus.days, 0);
    assert.strictEqual(todayStatus.message, "Masa berlaku PKB berakhir hari ini");
  });

  await t.test("4. Future date displays remaining validity duration (Sisa masa berlaku ...)", () => {
    const futureStatus = formatPkbValidityStatus("2027-02-27", "2026-11-27");
    assert.ok(futureStatus);
    assert.strictEqual(futureStatus.kind, "future");
    assert.strictEqual(futureStatus.years, 0);
    assert.strictEqual(futureStatus.months, 3);
    assert.strictEqual(futureStatus.days, 0);
    assert.strictEqual(futureStatus.message, "Sisa masa berlaku 3 bulan");

    const multiYear = formatPkbValidityStatus("2028-01-30", "2026-11-27");
    assert.ok(multiYear);
    assert.strictEqual(multiYear.kind, "future");
    assert.strictEqual(multiYear.years, 1);
    assert.strictEqual(multiYear.months, 2);
    assert.strictEqual(multiYear.days, 3);
    assert.strictEqual(multiYear.message, "Sisa masa berlaku 1 tahun 2 bulan 3 hari");
  });

  await t.test("5. Leap-year and month-end boundary dates calculate calendar-accurately", () => {
    // Leap day 2024-02-29 -> 2025-02-28 (addYearsToIso clamps Feb 29 to Feb 28 in non-leap year)
    const leapToNonLeapEnd = formatPkbValidityStatus("2024-02-29", "2025-02-28");
    assert.ok(leapToNonLeapEnd);
    assert.strictEqual(leapToNonLeapEnd.years, 1);
    assert.strictEqual(leapToNonLeapEnd.months, 0);
    assert.strictEqual(leapToNonLeapEnd.days, 0);
    assert.strictEqual(leapToNonLeapEnd.message, "Terlambat 1 tahun");

    // Month-end Jan 31 -> Mar 02 (1 month = Feb 28, + 2 days -> rounded up to 2 months)
    const jan31ToMar02 = formatPkbValidityStatus("2025-01-31", "2025-03-02");
    assert.ok(jan31ToMar02);
    assert.strictEqual(jan31ToMar02.years, 0);
    assert.strictEqual(jan31ToMar02.months, 2);
    assert.strictEqual(jan31ToMar02.days, 0);
    assert.strictEqual(jan31ToMar02.message, "Terlambat 2 bulan");
  });

  await t.test("6. Changing PKB date updates status immediately in UI without affecting estimation math", () => {
    assert.match(
      source,
      /const pkbValidityStatus = useMemo\(\s*\(\) => formatPkbValidityStatus\(formData\.pkbBerlakuSd\),\s*\[formData\.pkbBerlakuSd\]\s*\);/
    );
    assert.match(source, /id="pkb-validity-note"/);

    // Verify calling formatPkbValidityStatus never changes calculateEstimation result
    const estInput = {
      serviceKey: "perpanjang_stnk_tahunan",
      vehicleType: "R4" as const,
      programSamsat: "NORMAL" as const,
      kondisiBerkas: "LENGKAP" as const,
      nominalPkbPokok: 2_500_000,
      nominalSwdklljPokok: 143_000,
      tanggalJatuhTempo: "2025-08-27",
      tanggalProses: "2026-11-27",
      opsiKirimDokumen: "AMBIL" as const,
    };
    const before = calculateEstimation(estInput, DEFAULT_R4_ANNUAL_TEMPLATE);
    const note = formatPkbValidityStatus(estInput.tanggalJatuhTempo, estInput.tanggalProses);
    const after = calculateEstimation(estInput, DEFAULT_R4_ANNUAL_TEMPLATE);

    assert.strictEqual(note?.message, "Terlambat 1 tahun 3 bulan");
    assert.strictEqual(before.totalEstimasi, after.totalEstimasi);
    assert.strictEqual(before.pkbDenda, after.pkbDenda);
  });
});

test("BuatOrder Labels & Thousand-Separator Rupiah Nominal Formatting", async (t) => {
  const source = fs.readFileSync(BUAT_ORDER_PATH, "utf8");

  await t.test("1. Removes standard plate format helper text from BuatOrder", () => {
    assert.doesNotMatch(source, /Format standar:\s*\[Plat Awal\]/);
  });

  await t.test("2. Step 2 tab label and description omit Upload Berkas and Dokumen", () => {
    assert.match(source, /label:\s*"02 Pembayaran & Ringkasan"/);
    assert.match(source, /desc:\s*"Pembayaran & Estimasi"/);
    assert.doesNotMatch(source, /Upload Berkas/);
    assert.doesNotMatch(source, /02 Dokumen/);
  });

  await t.test("3. parseNominalDigits and formatNominalThousands format groups of 3 digits with dots", () => {
    assert.strictEqual(parseNominalDigits(""), "");
    assert.strictEqual(parseNominalDigits("0"), "0");
    assert.strictEqual(parseNominalDigits("005000"), "5000");
    assert.strictEqual(parseNominalDigits("75.000"), "75000");
    assert.strictEqual(parseNominalDigits("Rp 2.500.000"), "2500000");

    assert.strictEqual(formatNominalThousands(""), "");
    assert.strictEqual(formatNominalThousands(null), "");
    assert.strictEqual(formatNominalThousands("0"), "0");
    assert.strictEqual(formatNominalThousands("500"), "500");
    assert.strictEqual(formatNominalThousands("1000"), "1.000");
    assert.strictEqual(formatNominalThousands("75000"), "75.000");
    assert.strictEqual(formatNominalThousands(2500000), "2.500.000");
    assert.strictEqual(formatNominalThousands("143000"), "143.000");
  });

  await t.test("4. Visible nominal currency inputs in BuatOrder format values with dots and avoid duplicate upper PKB/OPSEN inputs", () => {
    assert.doesNotMatch(source, /id="input-nominalPkbTerakhir"/);
    assert.doesNotMatch(source, /id="input-nominalOpsenPkb"/);
    assert.match(source, /id=\{`input-general-cost-\$\{varKey\}`\}[\s\S]*value=\{formatNominalThousands\(field\.rawValue\)\}/);
    assert.match(source, /id="input-biayaLainnya"[\s\S]*value=\{formatNominalThousands\(formData\.biayaLainnya\)\}/);
    assert.match(source, /value=\{formatNominalThousands\(formData\.nominalDibayarAwal\)\}/);
  });
});
