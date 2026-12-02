import "./setup-test-portal-shim";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";

import {
  PaymentMethodBadgeCell,
  resolvePaymentMethodCellData,
} from "../src/app/components/finance/PaymentMethodBadgeCell";
import {
  FinanceContent,
  renderPaymentMethodCell,
  formatPaymentMethodExportText,
} from "../src/app/components/FinanceContent";
import { buildTableColumnsFromContract } from "../src/app/data/penjualanContractData";
import { PenjualanPaymentDirectionCell } from "../src/app/utils/financeFormatters";
import { extractPlainTextFromNode } from "../src/app/utils/financeExport";
import { financeStore } from "../src/app/data/financeStore";
import { orderRepository } from "../src/data/repositories/orderRepository";
import { permissionStore } from "../src/app/data/permissionStore";

function renderCellHtml(node: React.ReactNode): string {
  return renderToStaticMarkup(React.createElement("div", null, node));
}

describe("SUN89 UI FIX — Horizontal Metode Pembayaran Across All 6 Finance Pages", () => {
  it("1. PaymentMethodBadgeCell renders all 6 required data variants horizontally without stacking or fabrication", () => {
    // a. Tunai (must show ONLY [Tunai] badge, hiding any account details)
    const tunaiInput = {
      paymentMethodSnapshot: JSON.stringify({
        id: "pm-tunai",
        nama_metode: "Tunai",
        bank: "Tunai",
        nomor_rekening: "00000000",
        nama_rekening: "Kasir Loket",
      }),
    };
    const tunaiHtml = renderCellHtml(React.createElement(PaymentMethodBadgeCell, { item: tunaiInput }));
    assert.equal(extractPlainTextFromNode(renderPaymentMethodCell(tunaiInput)), "Tunai");
    assert.ok(tunaiHtml.includes("bg-status-success-bg"), "Tunai badge must keep Batch 3 success token");
    assert.ok(!tunaiHtml.includes("00000000"), "Tunai must NOT render account number");
    assert.ok(!tunaiHtml.includes("Kasir Loket"), "Tunai must NOT render account owner");

    // b. Transfer Bank lengkap: [Transfer Bank] [CIMB NIAGA] 707751492800 · a.n. ANISA SUSANTI
    const cimbFullInput = {
      paymentMethodSnapshot: JSON.stringify({
        id: "pm-cimb",
        nama_metode: "Transfer Bank",
        bank: "CIMB NIAGA",
        nomor_rekening: "707751492800",
        nama_rekening: "ANISA SUSANTI",
      }),
    };
    const cimbFullHtml = renderCellHtml(React.createElement(PaymentMethodBadgeCell, { item: cimbFullInput }));
    assert.ok(cimbFullHtml.includes("flex items-center"), "Must use horizontal flex items-center layout");
    assert.ok(cimbFullHtml.includes("md:flex-nowrap"), "Desktop must stay horizontal without multi-line stacking");
    assert.ok(cimbFullHtml.includes("flex-wrap"), "Mobile/narrow viewport may wrap cleanly");
    assert.ok(!cimbFullHtml.includes("flex-col"), "Must NOT stack badges/details vertically with flex-col");
    assert.ok(cimbFullHtml.includes("bg-status-info-bg"), "Transfer Bank badge must keep Batch 3 info styling");
    assert.ok(cimbFullHtml.includes("Transfer Bank"), "Must show Transfer Bank badge");
    assert.ok(cimbFullHtml.includes("CIMB Niaga"), "Must show bank name right of Transfer Bank badge");
    assert.ok(cimbFullHtml.includes("707751492800"), "Must show account number inline");
    assert.ok(cimbFullHtml.includes("·"), "Must show visual separator · between number and holder");
    assert.ok(cimbFullHtml.includes("a.n.") && cimbFullHtml.includes("ANISA SUSANTI"), "Must show account holder inline");

    // c. Transfer Bank tanpa nomor rekening (with bank + owner, and bank-only)
    const noRekMissingInput = {
      paymentMethodSnapshot: JSON.stringify({
        id: "pm-bca-no-acc",
        nama_metode: "Transfer BCA",
        bank: "BCA",
        nomor_rekening: "",
        nama_rekening: "ANISA SUSANTI",
      }),
    };
    const noRekMissingHtml = renderCellHtml(React.createElement(PaymentMethodBadgeCell, { item: noRekMissingInput }));
    assert.ok(noRekMissingHtml.includes("Transfer Bank"));
    assert.ok(noRekMissingHtml.includes("BCA"));
    assert.ok(noRekMissingHtml.includes("ANISA SUSANTI"));
    assert.ok(!noRekMissingHtml.includes(">·<"), "Must NOT emit dangling · when account number is missing");

    const bankOnlyInput = {
      paymentMethodSnapshot: JSON.stringify({
        id: "pm-mandiri-bankonly",
        nama_metode: "Transfer Bank",
        bank: "Mandiri",
        nomor_rekening: "",
        nama_rekening: "",
      }),
    };
    const bankOnlyHtml = renderCellHtml(React.createElement(PaymentMethodBadgeCell, { item: bankOnlyInput }));
    assert.ok(bankOnlyHtml.includes("Transfer Bank"));
    assert.ok(bankOnlyHtml.includes("Mandiri"));
    assert.ok(!bankOnlyHtml.includes("a.n."), "Must NOT fabricate account owner");
    assert.ok(!bankOnlyHtml.includes(">·<"));

    // d. Transfer Bank tanpa nama pemilik
    const noOwnerInput = {
      paymentMethodSnapshot: JSON.stringify({
        id: "pm-bri-noowner",
        nama_metode: "Transfer BRI",
        bank: "BRI",
        nomor_rekening: "112233445566",
        nama_rekening: "",
      }),
    };
    const noOwnerHtml = renderCellHtml(React.createElement(PaymentMethodBadgeCell, { item: noOwnerInput }));
    assert.ok(noOwnerHtml.includes("Transfer Bank"));
    assert.ok(noOwnerHtml.includes("BRI"));
    assert.ok(noOwnerHtml.includes("112233445566"));
    assert.ok(!noOwnerHtml.includes("a.n."), "Must NOT show a.n. when owner is empty");
    assert.ok(!noOwnerHtml.includes(">·<"), "Must NOT emit trailing · without owner");

    // e. Metode pembayaran historis (composite strings & legacy labels without JSON snapshot)
    const historicalComposite = { paymentMethod: "Transfer BCA - PT SUN89 - 7720192831" };
    const historicalResolved = resolvePaymentMethodCellData(historicalComposite);
    assert.equal(historicalResolved.methodLabel, "Transfer Bank");
    assert.equal(historicalResolved.bankLabel, "BCA");
    assert.equal(historicalResolved.nomorRekening, "7720192831");
    assert.equal(historicalResolved.namaPemilikRekening, "PT SUN89");

    const historicalSchemeOnly = { paymentMethod: "Bayar di Akhir" };
    assert.equal(extractPlainTextFromNode(renderPaymentMethodCell(historicalSchemeOnly)), "—");

    // f. Metode pembayaran tanpa snapshot (missing entirely -> —; legacy bank string -> [Transfer Bank] [BCA])
    assert.equal(extractPlainTextFromNode(renderPaymentMethodCell({})), "—");
    assert.equal(formatPaymentMethodExportText({}), "—");
    const noSnapBcaHtml = renderCellHtml(React.createElement(PaymentMethodBadgeCell, { item: { paymentMethod: "BCA" } }));
    assert.ok(noSnapBcaHtml.includes("Transfer Bank") && noSnapBcaHtml.includes("BCA"));
    assert.ok(!noSnapBcaHtml.includes("a.n."));
  });

  it("2. Data Penjualan columns (Metode Pembayaran Masuk & Keluar) render horizontally via shared component & keep export/filter", () => {
    const cols = buildTableColumnsFromContract([
      "Metode Pembayaran Masuk",
      "Metode Pembayaran Keluar",
    ]);
    const masukCol = cols.find((c) => c.key === "Metode Pembayaran Masuk")!;
    const keluarCol = cols.find((c) => c.key === "Metode Pembayaran Keluar")!;
    assert.ok(masukCol.render && masukCol.exportValue && masukCol.sortValue && masukCol.filterMatch);
    assert.ok(keluarCol.render && keluarCol.exportValue && keluarCol.sortValue && keluarCol.filterMatch);

    const row = {
      "Uang Masuk dari Konsumen": 950000,
      "Metode Pembayaran Masuk": "Transfer Bank",
      "Bank Uang Masuk": "CIMB NIAGA",
      "Nama Rekening Masuk": "ANISA SUSANTI",
      "Nomor Rekening Masuk": "707751492800",
      "Metode Pembayaran Keluar": "Cash",
      "Bank Uang Keluar": "Tunai",
      paymentMethodSnapshot: JSON.stringify({
        nama_metode: "Transfer Bank",
        bank: "CIMB NIAGA",
        nomor_rekening: "707751492800",
        nama_rekening: "ANISA SUSANTI",
      }),
    };

    const masukHtml = renderCellHtml(masukCol.render!(null, row));
    const keluarHtml = renderCellHtml(keluarCol.render!(null, row));
    assert.ok(masukHtml.includes("Transfer Bank"));
    assert.ok(masukHtml.includes("CIMB Niaga"));
    assert.ok(masukHtml.includes("707751492800"));
    assert.ok(masukHtml.includes("ANISA SUSANTI"));
    assert.ok(masukHtml.includes("flex items-center") && !masukHtml.includes("flex-col"));
    assert.ok(keluarHtml.includes("Tunai") && !keluarHtml.includes("707751492800"));
    assert.equal(keluarCol.exportValue!(null, row), "Tunai");
    assert.equal(masukCol.filterMatch!(row, "Transfer Bank"), true);
    assert.equal(keluarCol.filterMatch!(row, "Tunai"), true);

    const emptyPenjualanCellHtml = renderCellHtml(
      React.createElement(PenjualanPaymentDirectionCell, { text: "" })
    );
    assert.ok(emptyPenjualanCellHtml.includes("—"));
  });

  it("3. Static & store verification across all 6 Finance views (Kas Messenger, Kas Kantor, Data Penjualan, Belum & Kurang Bayar, Profit Terpending, Cashback Terpending)", () => {
    const financeContentSrc = fs.readFileSync(
      path.resolve("src/app/components/FinanceContent.tsx"),
      "utf8"
    );
    assert.ok(financeContentSrc.includes("PaymentMethodBadgeCell"), "FinanceContent must use shared PaymentMethodBadgeCell");

    // Verify all 6 views wire horizontal payment column/cell
    assert.ok(
      financeContentSrc.includes('key: "paymentMethod"') &&
        financeContentSrc.includes("renderPaymentMethodCell(row)"),
      "Kas Messenger & Kas Kantor must render Metode Pembayaran via renderPaymentMethodCell"
    );

    const belumSectionMatch = financeContentSrc.match(/const belumBayarColumns:\s*Column\[\]\s*=[\s\S]*?columns=\{belumBayarColumns\}/);
    assert.ok(belumSectionMatch && belumSectionMatch[0].includes('label: "Metode Pembayaran"'), "Belum & Kurang Bayar must include Metode Pembayaran column");
    assert.ok(belumSectionMatch[0].includes("renderPaymentMethodCell"), "Belum & Kurang Bayar must use shared renderPaymentMethodCell");

    const profitSectionMatch = financeContentSrc.match(/const profitPendingColumns:\s*Column\[\]\s*=[\s\S]*?columns=\{profitPendingColumns\}/);
    assert.ok(profitSectionMatch, "Profit Terpending columns must exist");
    assert.ok(profitSectionMatch[0].includes('label: "Metode Pembayaran"'), "Profit Terpending must consolidate payment info into Metode Pembayaran column");
    assert.ok(!profitSectionMatch[0].includes('label: "Nama Pemilik Rekening"'), "Profit Terpending must not split account owner into a separate column");

    const cashbackSectionMatch = financeContentSrc.match(/const cashbackPendingColumns:\s*Column\[\]\s*=[\s\S]*?const cashbackHistoryColumns/);
    assert.ok(cashbackSectionMatch && cashbackSectionMatch[0].includes('label: "Metode Pembayaran"'), "Cashback Terpending must include Metode Pembayaran column");
    assert.ok(cashbackSectionMatch[0].includes("renderPaymentMethodCell"), "Cashback Terpending must use shared renderPaymentMethodCell");
  });

  it("4. Live SSR smoke render of Belum & Kurang Bayar, Profit Terpending, and Cashback Terpending with synthetic payment fixtures", () => {
    (globalThis as any).localStorage.setItem(
      "auth_user",
      JSON.stringify({ userId: "usr-fin-ui", nama: "Finance UI", role: "finance" })
    );
    permissionStore.hydrateSession("finance", { notify: false });

    const origGetInvoices = financeStore.getInvoices.bind(financeStore);
    const origGetBelum = financeStore.getBelumBayarList.bind(financeStore);
    const origGetProfitPending = financeStore.getProfitPendingList.bind(financeStore);
    const origGetCashbackPending = financeStore.getCashbackPendingList.bind(financeStore);
    const origGetOrders = orderRepository.getAllFlat.bind(orderRepository);

    const cimbSnapshot = JSON.stringify({
      id: "pm-cimb-1",
      nama_metode: "Transfer Bank",
      bank: "CIMB NIAGA",
      nomor_rekening: "707751492800",
      nama_rekening: "ANISA SUSANTI",
    });

    (orderRepository as any).getAllFlat = () => [];
    (financeStore as any).getInvoices = () => [];
    (financeStore as any).getBelumBayarList = () => [
      {
        id: 901,
        orderNo: "ORD-UI-BELUM-1",
        invoice: "INV-UI-BELUM-1",
        tanggalMasukBerkas: "2026-11-26",
        nopol: "B 1001 UI",
        customer: "Budi Belum",
        phone: "081200000001",
        pengurusan: "Perpanjangan 1 Tahun",
        totalTagihan: 800000,
        uangMasuk: 300000,
        sisaTagihan: 500000,
        status: "Kurang Bayar",
        statusPengerjaan: "Proses Samsat",
        alasanPending: "Kurang bayar DP",
        paymentMethodSnapshot: cimbSnapshot,
      },
      {
        id: 902,
        orderNo: "ORD-UI-BELUM-2",
        invoice: "INV-UI-BELUM-2",
        tanggalMasukBerkas: "2026-11-26",
        nopol: "B 1002 UI",
        customer: "Siti TanpaMetode",
        phone: "081200000002",
        pengurusan: "Perpanjangan 1 Tahun",
        totalTagihan: 800000,
        uangMasuk: 0,
        sisaTagihan: 800000,
        status: "Belum Bayar",
        statusPengerjaan: "Verifikasi",
        alasanPending: "Bayar di Akhir",
        metodePembayaran: "",
      },
    ];
    (financeStore as any).getProfitPendingList = () => [
      {
        id: 903,
        orderNo: "ORD-UI-PROF-1",
        invoice: "INV-UI-PROF-1",
        tanggal: "2026-11-26",
        tanggalUangMasuk: "2026-11-26",
        nopol: "B 1003 UI",
        customer: "Andi ProfitPending",
        pengurusan: "Balik Nama",
        totalTagihan: 1500000,
        totalUangMasuk: 1500000,
        uangMasuk: 1500000,
        danaTitipanPajak: 1000000,
        totalUangKeluarAktual: 1000000,
        selisihKasSementara: 500000,
        estimasiProfit: 500000,
        statusPengerjaan: "Proses Samsat",
        metodePencairan: "Transfer Bank",
        namaBank: "CIMB NIAGA",
        nomorRekening: "707751492800",
        namaPemilikRekening: "ANISA SUSANTI",
        paymentMethodSnapshot: cimbSnapshot,
      },
    ];
    (financeStore as any).getCashbackPendingList = () => [
      {
        id: 904,
        orderNo: "ORD-UI-CB-1",
        invoice: "INV-UI-CB-1",
        tanggalMasukBerkas: "2026-11-26",
        nopol: "B 1004 UI",
        customer: "Rina Cashback",
        phone: "081200000004",
        pengurusan: "Mutasi",
        uangMasuk: 1000000,
        totalTagihan: 800000,
        nominalKelebihan: 200000,
        jumlahCashback: 200000,
        status: "Pending",
        metodePembayaran: "Tunai",
      },
    ];

    try {
      for (const tab of ["belum-bayar", "profit-pending", "cashback-pending"]) {
        const html = renderToStaticMarkup(
          React.createElement(
            MemoryRouter,
            null,
            React.createElement(FinanceContent, { tab })
          )
        );
        assert.ok(html.includes("Metode Pembayaran"), `Tab ${tab} must render Metode Pembayaran header`);
        if (tab === "belum-bayar" || tab === "profit-pending") {
          assert.ok(html.includes("Transfer Bank") && html.includes("CIMB Niaga") && html.includes("707751492800") && html.includes("ANISA SUSANTI"), `Tab ${tab} must render horizontal CIMB details`);
        }
        if (tab === "cashback-pending") {
          assert.ok(html.includes("Tunai"), "Cashback Terpending must render Tunai badge");
        }
      }
    } finally {
      (financeStore as any).getInvoices = origGetInvoices;
      (financeStore as any).getBelumBayarList = origGetBelum;
      (financeStore as any).getProfitPendingList = origGetProfitPending;
      (financeStore as any).getCashbackPendingList = origGetCashbackPending;
      (orderRepository as any).getAllFlat = origGetOrders;
    }
  });
});
