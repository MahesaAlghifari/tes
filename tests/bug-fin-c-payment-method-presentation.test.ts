import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as canonicalModule from "../src/domain/finance/paymentMethodCanonical";
import {
  buildPaymentMethodLabelMap,
  cleanPaymentDisplayToken,
  extractCanonicalBankDisplayName,
  formatPaymentChannelText,
  formatPaymentMethodDisplayLabel,
  formatPaymentMethodDropdownLabel,
  formatUnlinkedPaymentMethodLabel,
  getPaymentMethodBaseLabel,
  getPaymentMethodFilterCategory,
  isCashPaymentString,
  isPaymentSchemeString,
} from "../src/domain/finance/paymentMethodCanonical";
import { extractPenjualanPaymentDisplay } from "../src/app/utils/financeFormatters";
import { buildTableColumnsFromContract } from "../src/app/data/penjualanContractData";
import {
  matchesPaymentMethodFilter,
  normalizePaymentCategory,
} from "../src/app/components/FinancePaymentMethodSummary";
import { normalizeBankMethodName } from "../src/app/components/finance/ProfitReconciliationView";
import {
  formatPaymentMethodExportText,
  renderPaymentMethodCell,
} from "../src/app/components/FinanceContent";
import { extractPlainTextFromNode } from "../src/app/utils/financeExport";

describe("FIN-C: Payment Method Presentation Consistency", () => {
  describe("1. Canonical Display Label Mapping (formatPaymentMethodDisplayLabel)", () => {
    it("normalizes all Cash / Tunai variants to canonical 'Tunai'", () => {
      const cashInputs = [
        "cash",
        "CASH",
        "Cash",
        "tunai",
        "TUNAI",
        "Tunai",
        "Tunai (Kas Fisik)",
        "Tunai (Kas Kantor)",
        "Kas Messenger (Tunai)",
        "Bayar Tunai",
        "cash (tunai)",
        "Tunai (Tunai)",
        { metode: "CASH", namaBank: "Tunai" },
        { nama_metode: "Tunai (Kas Fisik)", bank: "Tunai" },
        {
          paymentMethodSnapshot: JSON.stringify({
            id: "pm-cash",
            nama_metode: "Cash",
            bank: "Tunai",
          }),
        },
      ];

      for (const input of cashInputs) {
        assert.equal(
          formatPaymentMethodDisplayLabel(input),
          "Tunai",
          `Expected 'Tunai' for input ${JSON.stringify(input)}`
        );
      }
    });

    it("normalizes generic transfer tokens to 'Transfer Bank' without inventing a bank", () => {
      const genericTransfers = [
        "Transfer",
        "TRANSFER",
        "transfer bank",
        "Transfer Bank",
        "TRANSFER_BANK",
        "bank",
        { metode: "Transfer", namaBank: "-" },
        { nama_metode: "Transfer Bank", bank: "" },
      ];

      for (const input of genericTransfers) {
        assert.equal(
          formatPaymentMethodDisplayLabel(input),
          "Transfer Bank",
          `Expected 'Transfer Bank' for input ${JSON.stringify(input)}`
        );
      }
    });

    it("normalizes bank transfers canonically as 'Transfer <Bank>' without duplication", () => {
      assert.equal(formatPaymentMethodDisplayLabel("BCA"), "Transfer BCA");
      assert.equal(formatPaymentMethodDisplayLabel("bca"), "Transfer BCA");
      assert.equal(formatPaymentMethodDisplayLabel("Transfer BCA"), "Transfer BCA");
      assert.equal(formatPaymentMethodDisplayLabel("Transfer Bank BCA"), "Transfer BCA");
      assert.equal(
        formatPaymentMethodDisplayLabel({ metode: "Transfer Bank", namaBank: "bca" }),
        "Transfer BCA"
      );
      assert.equal(
        formatPaymentMethodDisplayLabel({
          paymentMethodSnapshot: JSON.stringify({
            nama_metode: "Transfer BCA",
            bank: "BCA",
          }),
        }),
        "Transfer BCA"
      );
      assert.equal(formatPaymentMethodDisplayLabel("mandiri"), "Transfer Mandiri");
      assert.equal(formatPaymentMethodDisplayLabel("Bank Mandiri"), "Transfer Mandiri");
      assert.equal(formatPaymentMethodDisplayLabel("bri"), "Transfer BRI");
      assert.equal(formatPaymentMethodDisplayLabel("Transfer Bank BNI"), "Transfer BNI");
      assert.equal(formatPaymentMethodDisplayLabel("cimb niaga"), "Transfer CIMB Niaga");
      assert.equal(formatPaymentMethodDisplayLabel("bsi"), "Transfer BSI");
      assert.equal(formatPaymentMethodDisplayLabel("permata"), "Transfer Permata");
      assert.equal(formatPaymentMethodDisplayLabel("danamon"), "Transfer Danamon");
    });

    it("resolves snapshot fallback when metode or bank is empty, placeholder, or payment scheme", () => {
      assert.equal(
        formatPaymentMethodDisplayLabel({
          metode: "",
          namaBank: "",
          snapshot: JSON.stringify({ nama_metode: "Transfer BCA", bank: "BCA" }),
        }),
        "Transfer BCA"
      );
      assert.equal(
        formatPaymentMethodDisplayLabel({
          metode: "Bayar di Akhir",
          namaBank: "-",
          paymentMethodSnapshot: JSON.stringify({ nama_metode: "Tunai", bank: "Tunai" }),
        }),
        "Tunai"
      );
    });

    it("handles missing values, placeholders, compound non-cash words, and payment schemes without fabrication", () => {
      const missingOrScheme = [
        null,
        undefined,
        "",
        "   ",
        "-",
        "—",
        "N/A",
        "null",
        "undefined",
        "Bayar di Awal",
        "Bayar di Akhir",
        "Tempo",
        { metode: "Bayar di Akhir", namaBank: "-" },
        { metode: "Tempo", bank: null },
      ];

      for (const input of missingOrScheme) {
        assert.equal(
          formatPaymentMethodDisplayLabel(input),
          "-",
          `Expected '-' for ${JSON.stringify(input)}`
        );
        assert.equal(
          formatPaymentMethodDisplayLabel(input, { fallback: "Belum Ditentukan" }),
          "Belum Ditentukan",
          `Expected custom fallback for ${JSON.stringify(input)}`
        );
      }

      assert.equal(isPaymentSchemeString("Bayar di Awal"), true);
      assert.equal(isPaymentSchemeString("Tempo"), true);
      assert.equal(isCashPaymentString("Cashless"), false);
      assert.equal(formatPaymentMethodDisplayLabel("Cashless"), "Cashless");
      assert.equal(formatPaymentMethodDisplayLabel("OVO Merchant"), "OVO Merchant");
    });

    it("never mutates input objects or snapshot payloads", () => {
      const snapshotPayload = Object.freeze({
        id: "pm-1",
        nama_metode: "CASH",
        bank: "Tunai",
        nama_rekening: "Kasir",
        nomor_rekening: "-",
      });
      const sourceRow = Object.freeze({
        id: "tx-1",
        paymentMethod: "CASH",
        metodePembayaran: "Bayar di Awal",
        paymentMethodSnapshot: JSON.stringify(snapshotPayload),
      });

      assert.equal(formatPaymentMethodDisplayLabel(sourceRow), "Tunai");
      assert.equal(formatPaymentChannelText(sourceRow), "Tunai - Kasir");
      assert.equal(sourceRow.paymentMethod, "CASH");
      assert.equal(snapshotPayload.nama_metode, "CASH");
    });
  });

  describe("2. Master-Data Dropdown & Channel Formatting (No Hardcoded QRIS or Duplicate Bank Names)", () => {
    it("removes QRIS-specific exports, categories, and hardcoded QRIS lists from FIN-C scope", () => {
      assert.equal(
        typeof (canonicalModule as Record<string, unknown>).isQrisPaymentString,
        "undefined",
        "isQrisPaymentString must be removed from paymentMethodCanonical"
      );

      const penjualanContractCode = fs.readFileSync(
        path.resolve("src/app/data/penjualanContractData.ts"),
        "utf8"
      );
      const financeContentCode = fs.readFileSync(
        path.resolve("src/app/components/FinanceContent.tsx"),
        "utf8"
      );
      const financeDetailCode = fs.readFileSync(
        path.resolve("src/app/components/FinanceDetailPage.tsx"),
        "utf8"
      );
      const cashLedgerDetailCode = fs.readFileSync(
        path.resolve("src/app/components/finance/CashLedgerDetailPage.tsx"),
        "utf8"
      );
      const canonicalCode = fs.readFileSync(
        path.resolve("src/domain/finance/paymentMethodCanonical.ts"),
        "utf8"
      );

      for (const [name, content] of [
        ["paymentMethodCanonical.ts", canonicalCode],
        ["penjualanContractData.ts", penjualanContractCode],
        ["FinanceContent.tsx", financeContentCode],
        ["FinanceDetailPage.tsx", financeDetailCode],
        ["CashLedgerDetailPage.tsx", cashLedgerDetailCode],
      ] as const) {
        assert.equal(
          /qris/i.test(content),
          false,
          `${name} must not contain QRIS-specific handling or hardcoded options`
        );
      }
    });

    it("formats active and inactive Cash master dropdown items as 'Tunai' / 'Tunai (Nonaktif)'", () => {
      const cashMaster = {
        id: "pm-cash",
        nama_metode: "Cash",
        bank: "Tunai",
        nama_rekening: "Kas Kantor",
        nomor_rekening: "-",
        status: "Aktif",
      };
      const inactiveCash = {
        id: "pm-cash-old",
        nama_metode: "Tunai (Kas Fisik)",
        bank: "Tunai",
        status: "Nonaktif",
      };

      assert.equal(formatPaymentMethodDropdownLabel(cashMaster), "Tunai");
      assert.equal(formatPaymentMethodDropdownLabel(inactiveCash), "Tunai (Nonaktif)");
    });

    it("formats Bank & generic Master Data dropdown items cleanly without duplicating bank names", () => {
      const bcaMaster = {
        id: "pm-bca-1",
        nama_metode: "Transfer BCA",
        bank: "BCA",
        nama_rekening: "PT Biro Jasa SUN89 Abadi",
        nomor_rekening: "772-019-2831",
        status: "Aktif",
      };
      const genericMandiri = {
        id: "pm-mandiri-1",
        nama_metode: "Transfer Bank",
        bank: "Mandiri",
        nama_rekening: "SUN89",
        nomor_rekening: "123-000-456",
        status: "Nonaktif",
      };
      const customBankMaster = {
        id: "pm-bpd-1",
        nama_metode: "Transfer Bank",
        bank: "BPD Bali",
        nama_rekening: "CV Tempo Mandiri",
        nomor_rekening: "010-222-333",
        status: "Aktif",
      };

      const bcaLabel = formatPaymentMethodDropdownLabel(bcaMaster);
      assert.equal(bcaLabel, "Transfer BCA — PT Biro Jasa SUN89 Abadi (772-019-2831)");
      assert.equal(bcaLabel.includes("BCA (BCA"), false);

      assert.equal(
        formatPaymentMethodDropdownLabel(genericMandiri),
        "Transfer Mandiri — SUN89 (123-000-456) (Nonaktif)"
      );
      assert.equal(
        formatPaymentMethodDropdownLabel(customBankMaster),
        "Transfer BPD Bali — CV Tempo Mandiri (010-222-333)"
      );
      assert.equal(bcaMaster.id, "pm-bca-1");
    });

    it("formats single channel strings without duplicating bank name or leaking placeholders", () => {
      assert.equal(
        formatPaymentChannelText({
          metode: "Transfer BCA",
          namaBank: "BCA",
          namaRekening: "PT SUN89",
          nomorRekening: "7720192831",
        }),
        "Transfer BCA - PT SUN89 - 7720192831"
      );
      assert.equal(
        formatPaymentChannelText({
          metode: "CASH",
          namaBank: "Tunai",
          namaRekening: "Petugas Loket Samsat",
          nomorRekening: "-",
          ignoreCounterPlaceholder: true,
        }),
        "Tunai"
      );
      assert.equal(cleanPaymentDisplayToken("-"), "");
      assert.equal(cleanPaymentDisplayToken("N/A"), "");
    });

    it("computes Master-Data-aligned filter categories without artificial QRIS category", () => {
      assert.equal(getPaymentMethodFilterCategory("CASH"), "Tunai");
      assert.equal(getPaymentMethodFilterCategory("Tunai (Kas Fisik)"), "Tunai");
      assert.equal(getPaymentMethodFilterCategory("Transfer BCA"), "Transfer Bank");
      assert.equal(getPaymentMethodFilterCategory("Transfer Mandiri"), "Transfer Bank");
      assert.equal(getPaymentMethodFilterCategory("Bayar di Awal"), "");
      assert.equal(getPaymentMethodFilterCategory("-"), "");
    });
  });

  describe("3. Module Integration: Data Penjualan, Summary, Profit, Kas & Exports", () => {
    it("extractPenjualanPaymentDisplay & penjualanContractData columns use canonical labels and filter matching", () => {
      const rowCash = {
        "Metode Pembayaran Masuk": "CASH",
        "Bank Uang Masuk": "Tunai",
        "Nama Rekening Masuk": "-",
        "Nomor Rekening Masuk": "-",
        "Metode Pembayaran Keluar": "Bayar di Akhir",
        "Bank Uang Keluar": "-",
      };
      const rowBca = {
        "Metode Pembayaran Masuk": "Transfer BCA",
        "Bank Uang Masuk": "BCA",
        "Nama Rekening Masuk": "PT SUN89",
        "Nomor Rekening Masuk": "772-019-2831",
      };

      const cashDisplay = extractPenjualanPaymentDisplay(rowCash);
      assert.equal(cashDisplay.masukText, "Tunai");
      assert.equal(cashDisplay.keluarText, "");

      const bcaDisplay = extractPenjualanPaymentDisplay(rowBca);
      assert.equal(bcaDisplay.masukText, "Transfer BCA - PT SUN89 - 772-019-2831");

      const cols = buildTableColumnsFromContract([
        "Metode Pembayaran Masuk",
        "Metode Pembayaran Keluar",
      ]);
      const masukCol = cols.find((c) => c.key === "Metode Pembayaran Masuk");
      assert.ok(masukCol && typeof masukCol.filterMatch === "function");
      assert.equal(masukCol!.filterMatch!(rowCash, "Tunai"), true);
      assert.equal(masukCol!.filterMatch!(rowBca, "Transfer BCA"), true);
      assert.equal(rowCash["Metode Pembayaran Masuk"], "CASH");
    });

    it("FinancePaymentMethodSummary & ProfitReconciliationView normalize Cash & Bank transfers consistently", () => {
      assert.equal(normalizePaymentCategory("CASH"), "Tunai");
      assert.equal(normalizePaymentCategory("Tunai (Kas Fisik)"), "Tunai");
      assert.equal(normalizePaymentCategory("bca"), "Transfer BCA");
      assert.equal(normalizePaymentCategory("mandiri"), "Transfer Mandiri");
      assert.equal(normalizePaymentCategory(""), "");

      assert.equal(matchesPaymentMethodFilter({ metodePembayaran: "CASH" }, "Tunai"), true);
      assert.equal(matchesPaymentMethodFilter({ metodePembayaran: "Tunai (Kas Kantor)" }, "Cash"), true);
      assert.equal(matchesPaymentMethodFilter({ metodePembayaran: "Transfer BCA" }, "BCA"), true);

      assert.equal(normalizeBankMethodName("Cash"), "Tunai");
      assert.equal(normalizeBankMethodName("Bank Mandiri"), "Transfer Mandiri");
      assert.equal(normalizeBankMethodName(null), "");
    });

    it("Kas Messenger / Kas Kantor cell & export formatters render canonical plain text", () => {
      const cashTx = {
        paymentMethod: "CASH",
        paymentMethodSnapshot: JSON.stringify({
          id: "pm-cash",
          nama_metode: "Cash",
          bank: "Tunai",
        }),
      };
      const bcaTx = {
        paymentMethodSnapshot: JSON.stringify({
          id: "pm-bca",
          nama_metode: "Transfer BCA",
          bank: "BCA",
          nomor_rekening: "772-019-2831",
          nama_rekening: "PT Biro Jasa SUN89 Abadi",
        }),
      };
      const rawCashFallbackTx = {
        paymentMethod: "CASH",
      };
      const emptyTx = {
        paymentMethod: "-",
      };

      assert.equal(extractPlainTextFromNode(renderPaymentMethodCell(cashTx)), "Tunai");
      assert.equal(formatPaymentMethodExportText(cashTx), "Tunai");

      assert.equal(extractPlainTextFromNode(renderPaymentMethodCell(rawCashFallbackTx)), "Tunai");
      assert.equal(formatPaymentMethodExportText(rawCashFallbackTx), "Tunai");

      const bcaRenderedText = extractPlainTextFromNode(renderPaymentMethodCell(bcaTx));
      assert.ok(bcaRenderedText.includes("BCA"));
      assert.ok(bcaRenderedText.includes("772-019-2831"));
      assert.equal(
        formatPaymentMethodExportText(bcaTx),
        "Transfer BCA - PT Biro Jasa SUN89 Abadi - 772-019-2831"
      );

      assert.equal(extractPlainTextFromNode(renderPaymentMethodCell(emptyTx)), "—");
      assert.equal(formatPaymentMethodExportText(emptyTx), "—");
    });

    it("derives supported Master Data labels consistently via extractCanonicalBankDisplayName & buildPaymentMethodLabelMap", () => {
      assert.equal(extractCanonicalBankDisplayName("cimb"), "CIMB Niaga");
      assert.equal(
        getPaymentMethodBaseLabel({ id: "pm-cash", nama_metode: "Cash", bank: "Tunai" }),
        "Tunai"
      );
      assert.equal(formatUnlinkedPaymentMethodLabel({}), "Belum Terhubung");

      const map = buildPaymentMethodLabelMap([
        { id: "pm-cash", nama_metode: "Cash", bank: "Tunai", status: "Aktif" },
        {
          id: "pm-1",
          nama_metode: "Transfer Bank",
          bank: "BCA",
          nomor_rekening: "111222333",
          status: "Aktif",
        },
        {
          id: "pm-2",
          nama_metode: "Transfer Bank",
          bank: "BCA",
          nomor_rekening: "444555666",
          status: "Nonaktif",
        },
      ]);
      assert.equal(map.get("pm-cash")?.displayLabel, "Tunai");
      assert.ok(map.get("pm-2")?.displayLabel.includes("(Nonaktif)"));
    });

    it("guards financeStore Profit Pending & FinanceContent against raw 'BCA' fallback, 'Cash (Tunai)', or missing Reimbursement details", () => {
      const financeStoreCode = fs.readFileSync(
        path.resolve("src/app/data/financeStore.ts"),
        "utf8"
      );
      assert.ok(
        !financeStoreCode.includes('namaBank || "BCA"'),
        "financeStore must not default missing profit pending bank to BCA"
      );
      assert.ok(
        !financeStoreCode.includes('metodePencairan || "Transfer BCA"'),
        "financeStore must not default missing profit pending metode to Transfer BCA"
      );
      assert.equal(
        /qris/i.test(financeStoreCode),
        false,
        "financeStore must not special-case QRIS"
      );

      const financeContentCode = fs.readFileSync(
        path.resolve("src/app/components/FinanceContent.tsx"),
        "utf8"
      );
      assert.ok(
        !financeContentCode.includes("Cash (Tunai)"),
        "FinanceContent must not display 'Cash (Tunai)'"
      );
      assert.ok(
        financeContentCode.includes("trailingDetails"),
        "FinanceContent reimbursement cell must preserve trailing account details from composite strings"
      );
    });
  });
});
