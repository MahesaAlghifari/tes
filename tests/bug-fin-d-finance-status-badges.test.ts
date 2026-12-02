import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs";
import path from "path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  Badge,
  FinanceStatusBadge,
  getFinanceStatusVariant,
  getStatusBadgeClass,
} from "../src/app/components/ui/badge";
import { PlainTextStatus } from "../src/app/utils/financeFormatters";

test("FIN-D: Finance Status Badge Standardization", async (t) => {
  await t.test("1. Shared semantic mapping covers all Finance domains accurately", () => {
    // Payment domain
    assert.strictEqual(getFinanceStatusVariant("Lunas", "payment"), "success");
    assert.strictEqual(getFinanceStatusVariant("Sah", "payment"), "success");
    assert.strictEqual(getFinanceStatusVariant("Kurang Bayar", "payment"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Menunggu Verifikasi", "payment"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Belum Diverifikasi", "payment"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Belum Bayar", "payment"), "danger");
    assert.strictEqual(getFinanceStatusVariant("Dibatalkan", "payment"), "danger");
    assert.strictEqual(getFinanceStatusVariant("Kelebihan Bayar", "payment"), "info");

    // Reimbursement domain
    assert.strictEqual(getFinanceStatusVariant("Diajukan", "reimbursement"), "info");
    assert.strictEqual(getFinanceStatusVariant("Sedang Ditinjau", "reimbursement"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Ditinjau", "reimbursement"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Disetujui", "reimbursement"), "success");
    assert.strictEqual(getFinanceStatusVariant("Dibayar", "reimbursement"), "purple");
    assert.strictEqual(getFinanceStatusVariant("Ditolak", "reimbursement"), "danger");

    // Cashback domain
    assert.strictEqual(getFinanceStatusVariant("Dibayar", "cashback"), "success");
    assert.strictEqual(getFinanceStatusVariant("Selesai", "cashback"), "success");
    assert.strictEqual(getFinanceStatusVariant("Pending", "cashback"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Biaya Final Belum Ada", "cashback"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Menunggu Supervisi", "cashback"), "warning");

    // Work / Process domain
    assert.strictEqual(getFinanceStatusVariant("Selesai", "work"), "success");
    assert.strictEqual(getFinanceStatusVariant("Tahap 3", "work", { completed: true }), "success");
    assert.strictEqual(getFinanceStatusVariant("Dalam Proses", "work"), "info");
    assert.strictEqual(getFinanceStatusVariant("Tahap 2", "work"), "info");
    assert.strictEqual(getFinanceStatusVariant("Pending", "work"), "warning");
    assert.strictEqual(getFinanceStatusVariant("Dibatalkan", "work"), "danger");

    // Ledger & Statement domain
    assert.strictEqual(getFinanceStatusVariant("Kas Masuk", "ledger"), "success");
    assert.strictEqual(getFinanceStatusVariant("Snapshot Terkunci", "ledger"), "success");
    assert.strictEqual(getFinanceStatusVariant("Surplus Usaha", "ledger", { isDeficit: false }), "success");
    assert.strictEqual(getFinanceStatusVariant("Kas Keluar", "ledger"), "danger");
    assert.strictEqual(getFinanceStatusVariant("Defisit Operasional", "ledger", { isDeficit: true }), "danger");

    // BUSINESS_STATUS_MAP error parity for Belum Bayar
    assert.ok(getStatusBadgeClass("Belum Bayar").includes("bg-status-error-bg"));
  });

  await t.test("2. FinanceStatusBadge renders unified sizing, radius, font, and verbatim labels", () => {
    const cases: Array<{
      element: React.ReactElement;
      expectedText: string;
      expectedTokenClass: string;
    }> = [
      {
        element: React.createElement(FinanceStatusBadge, { status: "Lunas", domain: "payment" }),
        expectedText: "Lunas",
        expectedTokenClass: "bg-status-success-bg text-status-success-fg border-status-success-border",
      },
      {
        element: React.createElement(FinanceStatusBadge, { status: "Belum Bayar", domain: "payment" }),
        expectedText: "Belum Bayar",
        expectedTokenClass: "bg-status-danger-bg text-status-danger-fg border-status-danger-border",
      },
      {
        element: React.createElement(
          FinanceStatusBadge,
          { status: "Menunggu Verifikasi", domain: "payment" },
          "Menunggu Verifikasi (Rp 500.000)"
        ),
        expectedText: "Menunggu Verifikasi (Rp 500.000)",
        expectedTokenClass: "bg-status-warning-bg text-status-warning-fg border-status-warning-border",
      },
      {
        element: React.createElement(FinanceStatusBadge, { status: "Dibayar", domain: "reimbursement" }),
        expectedText: "Dibayar",
        expectedTokenClass: "bg-status-purple-bg text-status-purple-fg border-status-purple-border",
      },
      {
        element: React.createElement(FinanceStatusBadge, { status: "Diajukan", domain: "reimbursement" }),
        expectedText: "Diajukan",
        expectedTokenClass: "bg-status-info-bg text-status-info-fg border-status-info-border",
      },
      {
        element: React.createElement(FinanceStatusBadge, { status: "Biaya Final Belum Ada", domain: "cashback" }),
        expectedText: "Biaya Final Belum Ada",
        expectedTokenClass: "bg-status-warning-bg text-status-warning-fg border-status-warning-border",
      },
      {
        element: React.createElement(Badge, { variant: "neutral", preserveCase: true }, "ID: #123"),
        expectedText: "ID: #123",
        expectedTokenClass: "bg-status-neutral-bg text-status-neutral-fg border-status-neutral-border",
      },
    ];

    for (const c of cases) {
      const html = renderToStaticMarkup(c.element);
      assert.ok(html.includes('data-slot="badge"'), `Missing data-slot="badge" in ${html}`);
      assert.ok(html.includes("rounded-md"), `Badge must use rounded-md: ${html}`);
      assert.ok(html.includes("h-5 px-2 py-0"), `Badge must use unified height/padding: ${html}`);
      assert.ok(html.includes("text-[11px] leading-none font-medium"), `Badge must use unified typography: ${html}`);
      assert.ok(html.includes("whitespace-nowrap"), `Badge must prevent wrapping: ${html}`);
      assert.ok(html.includes(c.expectedText), `Expected exact label "${c.expectedText}" in ${html}`);
      for (const cls of c.expectedTokenClass.split(" ")) {
        assert.ok(html.includes(cls), `Missing semantic class "${cls}" in ${html}`);
      }
    }
  });

  await t.test("3. PlainTextStatus preserves compact table text & distinguishes Belum Bayar as danger", () => {
    const debitHtml = renderToStaticMarkup(React.createElement(PlainTextStatus, { status: "Debit" }));
    assert.ok(debitHtml.includes("Debit"));
    assert.ok(debitHtml.includes("text-foreground"));

    const belumHtml = renderToStaticMarkup(React.createElement(PlainTextStatus, { status: "Belum Bayar" }));
    assert.ok(belumHtml.includes("Belum Bayar"));
    assert.ok(belumHtml.includes("text-rose-600"));

    const kurangHtml = renderToStaticMarkup(React.createElement(PlainTextStatus, { status: "Kurang Bayar" }));
    assert.ok(kurangHtml.includes("Kurang Bayar"));
    assert.ok(kurangHtml.includes("text-amber-600"));
  });

  await t.test("4. Light & Dark semantic status tokens exist in design-tokens.css & globals.css", () => {
    const tokensCss = fs.readFileSync(path.resolve("src/styles/design-tokens.css"), "utf8");
    const globalsCss = fs.readFileSync(path.resolve("src/styles/globals.css"), "utf8");

    for (const sem of ["success", "warning", "error", "danger", "info", "purple", "neutral"]) {
      assert.ok(tokensCss.includes(`--color-${sem}-bg`), `Missing light token --color-${sem}-bg`);
      assert.ok(tokensCss.includes(`--color-${sem}-fg`), `Missing light token --color-${sem}-fg`);
      assert.ok(tokensCss.includes(`--color-${sem}-border`), `Missing light token --color-${sem}-border`);
      assert.ok(globalsCss.includes(`--color-status-${sem}-bg`), `Missing theme token --color-status-${sem}-bg`);
      assert.ok(globalsCss.includes(`--color-status-${sem}-fg`), `Missing theme token --color-status-${sem}-fg`);
      assert.ok(globalsCss.includes(`--color-status-${sem}-border`), `Missing theme token --color-status-${sem}-border`);
    }
  });

  await t.test("5. All target Finance views adopt standardized badges without legacy pulse/emoji/rounded-full pills", () => {
    const financeContent = fs.readFileSync(path.resolve("src/app/components/FinanceContent.tsx"), "utf8");
    const profitView = fs.readFileSync(path.resolve("src/app/components/finance/ProfitReconciliationView.tsx"), "utf8");
    const labaRugiView = fs.readFileSync(path.resolve("src/app/components/finance/LabaRugiStatementView.tsx"), "utf8");
    const detailPage = fs.readFileSync(path.resolve("src/app/components/FinanceDetailPage.tsx"), "utf8");
    const cashLedgerDetail = fs.readFileSync(path.resolve("src/app/components/finance/CashLedgerDetailPage.tsx"), "utf8");
    const penjualanContract = fs.readFileSync(path.resolve("src/app/data/penjualanContractData.ts"), "utf8");

    assert.ok(!financeContent.includes("animate-pulse"), "FinanceContent must not contain pulsing counter pills");
    assert.ok(!financeContent.includes("rounded-full text-[11px] font-semibold"), "Belum Bayar status pill must use shared Badge");
    assert.ok(!financeContent.includes("rounded-full text-[10px] font-semibold"), "Pending/Cashback/Work status pills must use shared Badge");
    assert.ok(financeContent.includes("FinanceStatusBadge"), "FinanceContent must use FinanceStatusBadge");
    assert.ok(profitView.includes("FinanceStatusBadge"), "ProfitReconciliationView must use FinanceStatusBadge");
    assert.ok(labaRugiView.includes("FinanceStatusBadge"), "LabaRugiStatementView must use FinanceStatusBadge");
    assert.ok(detailPage.includes("FinanceStatusBadge"), "FinanceDetailPage must use FinanceStatusBadge");
    assert.ok(cashLedgerDetail.includes("FinanceStatusBadge"), "CashLedgerDetailPage must use FinanceStatusBadge");
    assert.ok(penjualanContract.includes("FinanceStatusBadge"), "penjualanContractData must use FinanceStatusBadge");
    assert.ok(!cashLedgerDetail.includes("🟢") && !cashLedgerDetail.includes("🔴"), "CashLedgerDetailPage must not use emoji indicators in status badges");
  });
});
