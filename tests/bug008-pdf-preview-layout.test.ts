import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DocumentPreviewModal,
  DocumentPreviewFrame,
  buildPdfViewerUrl,
  resolvePreviewDialogContentClass,
  revokeTrackedObjectUrl,
} from "../src/app/components/DocumentPreviewModal";

test("BUG-008: Shared PDF Preview Layout, Open Parameters, Download Separation & Blob Lifecycle", async (t) => {
  await t.test("1. buildPdfViewerUrl appends #navpanes=0&view=FitH for PDFs and leaves non-PDFs untouched", () => {
    assert.strictEqual(buildPdfViewerUrl(null, true), null);
    assert.strictEqual(buildPdfViewerUrl(undefined, true), null);

    const blobUrl = "blob:http://localhost:3000/1911117e-8782-42ed-b4ef-7d13b3049824";
    assert.strictEqual(
      buildPdfViewerUrl(blobUrl, true),
      `${blobUrl}#navpanes=0&view=FitH`
    );

    const dataPdfUrl = "data:application/pdf;base64,JVBERi0xLjQK";
    assert.strictEqual(
      buildPdfViewerUrl(dataPdfUrl, true),
      `${dataPdfUrl}#navpanes=0&view=FitH`
    );

    // Image preview URLs must stay completely unmodified
    const blobImgUrl = "blob:http://localhost:3000/img-1234";
    assert.strictEqual(buildPdfViewerUrl(blobImgUrl, false), blobImgUrl);
    const dataImgUrl = "data:image/jpeg;base64,/9j/4AAQ";
    assert.strictEqual(buildPdfViewerUrl(dataImgUrl, false), dataImgUrl);
  });

  await t.test("2. buildPdfViewerUrl safely handles existing hash fragments without malformed or duplicate params", () => {
    const base = "blob:http://localhost:3000/doc-frag";

    // Trailing empty hash
    assert.strictEqual(
      buildPdfViewerUrl(`${base}#`, true),
      `${base}#navpanes=0&view=FitH`
    );

    // Existing unrelated fragment param
    assert.strictEqual(
      buildPdfViewerUrl(`${base}#page=2`, true),
      `${base}#page=2&navpanes=0&view=FitH`
    );

    // Partial overlap (navpanes already present)
    assert.strictEqual(
      buildPdfViewerUrl(`${base}#toolbar=1&navpanes=0`, true),
      `${base}#toolbar=1&navpanes=0&view=FitH`
    );

    // Case-insensitive duplicate check when both already present
    assert.strictEqual(
      buildPdfViewerUrl(`${base}#NAVPANES=0&View=FitH`, true),
      `${base}#NAVPANES=0&View=FitH`
    );
  });

  await t.test("3. Layout sizing expands modal for PDF previews while preserving compact image layout", () => {
    const pdfClasses = resolvePreviewDialogContentClass(true);
    assert.ok(pdfClasses.includes("sm:max-w-4xl"), "PDF modal must expand on sm+ viewports");
    assert.ok(pdfClasses.includes("lg:max-w-5xl"), "PDF modal must expand on desktop lg+ viewports");
    assert.ok(pdfClasses.includes("w-[calc(100vw-1.5rem)]"), "PDF modal must preserve mobile margin");
    assert.ok(!pdfClasses.includes("sm:max-w-2xl"), "PDF modal must NOT remain capped at narrow sm:max-w-2xl");

    const imageClasses = resolvePreviewDialogContentClass(false);
    assert.ok(imageClasses.includes("sm:max-w-2xl"), "Image preview modal must keep compact sm:max-w-2xl");
    assert.ok(!imageClasses.includes("lg:max-w-5xl"), "Image modal must not expand to PDF width");
  });

  await t.test("4. Ref-based ObjectURL cleanup revokes safely without stale closures or premature revocation", () => {
    const revoked: string[] = [];
    const ref: { current: string | null } = { current: "blob:http://localhost:3000/active-pdf-1" };

    // Null/empty ref no-ops safely
    const emptyRef: { current: string | null } = { current: null };
    revokeTrackedObjectUrl(emptyRef, (u) => revoked.push(u));
    assert.deepStrictEqual(revoked, []);

    // Active ref is revoked exactly once and cleared to null
    revokeTrackedObjectUrl(ref, (u) => revoked.push(u));
    assert.deepStrictEqual(revoked, ["blob:http://localhost:3000/active-pdf-1"]);
    assert.strictEqual(ref.current, null);

    // Second cleanup call after clear does not double-revoke
    revokeTrackedObjectUrl(ref, (u) => revoked.push(u));
    assert.strictEqual(revoked.length, 1);

    // Resilient if URL.revokeObjectURL throws
    const throwingRef: { current: string | null } = { current: "blob:http://localhost:3000/bad" };
    assert.doesNotThrow(() => {
      revokeTrackedObjectUrl(throwingRef, () => {
        throw new Error("Already revoked");
      });
    });
    assert.strictEqual(throwingRef.current, null);
  });

  await t.test("5. Rendered markup & source wiring verify single PDF iframe, clean download URL separation, and height/overflow", () => {
    const pdfBlobUrl = "blob:http://localhost:3000/test-pdf-uuid";
    const pdfFrameHtml = renderToStaticMarkup(
      React.createElement(DocumentPreviewFrame, {
        isLoading: false,
        errorMessage: null,
        displayUrl: pdfBlobUrl,
        isPdf: true,
        documentName: "hasil_samsat.pdf",
      })
    );

    // Only one iframe should exist; zero <img> or duplicate viewer elements
    const iframeMatches = pdfFrameHtml.match(/<iframe\b/g) || [];
    const imgMatches = pdfFrameHtml.match(/<img\b/g) || [];
    assert.strictEqual(iframeMatches.length, 1, "PDF preview MUST render exactly one <iframe>");
    assert.strictEqual(imgMatches.length, 0, "PDF preview must not render <img>");
    assert.ok(
      pdfFrameHtml.includes(`src="${pdfBlobUrl}#navpanes=0&amp;view=FitH"`) ||
        pdfFrameHtml.includes(`src="${pdfBlobUrl}#navpanes=0&view=FitH"`),
      "PDF iframe src must include #navpanes=0&view=FitH"
    );
    assert.ok(pdfFrameHtml.includes("h-[72vh]"));
    assert.ok(pdfFrameHtml.includes("overflow-hidden"));

    // Dialog container renders expanded layout for PDF vs compact for image
    const pdfDialogHtml = renderToStaticMarkup(
      React.createElement(DocumentPreviewModal, {
        isOpen: true,
        onClose: () => {},
        title: "Preview Dokumen — Dokumen Hasil Samsat",
        documentName: "hasil_samsat.pdf",
        rawUrl: "data:application/pdf;base64,JVBERi0xLjQK",
        fileType: "pdf",
      })
    );
    assert.ok(pdfDialogHtml.includes("sm:max-w-4xl") && pdfDialogHtml.includes("lg:max-w-5xl"));

    // Image render preserves single <img>, zero <iframe>, and compact sm:max-w-2xl
    const imgFrameHtml = renderToStaticMarkup(
      React.createElement(DocumentPreviewFrame, {
        isLoading: false,
        errorMessage: null,
        displayUrl: "data:image/jpeg;base64,/9j/4AAQ",
        isPdf: false,
        documentName: "ktp.jpg",
      })
    );
    assert.strictEqual((imgFrameHtml.match(/<iframe\b/g) || []).length, 0);
    assert.strictEqual((imgFrameHtml.match(/<img\b/g) || []).length, 1);
    assert.ok(imgFrameHtml.includes("max-h-[65vh]"));
    assert.ok(imgFrameHtml.includes("overflow-auto"));

    const imgDialogHtml = renderToStaticMarkup(
      React.createElement(DocumentPreviewModal, {
        isOpen: true,
        onClose: () => {},
        title: "Preview Dokumen — KTP",
        documentName: "ktp.jpg",
        rawUrl: "data:image/jpeg;base64,/9j/4AAQ",
        fileType: "image",
      })
    );
    assert.ok(imgDialogHtml.includes("sm:max-w-2xl"));
    assert.strictEqual(imgDialogHtml.includes("lg:max-w-5xl"), false);

    // Verify source contract: handleDownload reads displayUrl (clean), only iframe uses pdfViewerSrc, ref cleanup used
    const modalSrc = readFileSync(
      resolve(process.cwd(), "src/app/components/DocumentPreviewModal.tsx"),
      "utf8"
    );
    const downloadStart = modalSrc.indexOf("const handleDownload = () =>");
    const downloadEnd = modalSrc.indexOf("return (", downloadStart);
    const downloadSlice = modalSrc.slice(downloadStart, downloadEnd);
    assert.ok(downloadSlice.includes("displayUrl"));
    assert.strictEqual(downloadSlice.includes("pdfViewerSrc"), false, "Download must NEVER use pdfViewerSrc fragments");
    assert.strictEqual(downloadSlice.includes("navpanes"), false);

    assert.ok(modalSrc.includes("const createdBlobUrlRef = useRef<string | null>(null);"));
    assert.ok(modalSrc.includes("revokeTrackedObjectUrl(createdBlobUrlRef)"));
    assert.ok(modalSrc.includes("src={pdfViewerSrc || displayUrl}"));
    assert.ok(modalSrc.includes('isPdfRendered ? "p-1 sm:p-2 overflow-hidden" : "p-2 overflow-auto"'));
  });

  await t.test("6. Cross-module consumers mount a single shared DocumentPreviewModal instance (OrderTracking Stages 1/3/5/6, OrderHistory, Finance)", () => {
    const modulesToCheck = [
      "src/app/components/OrderTracking.tsx",
      "src/app/components/OrderHistory.tsx",
      "src/app/components/FinanceAddPage.tsx",
      "src/app/components/FinanceDetailPage.tsx",
      "src/app/components/FinanceContent.tsx",
      "src/app/components/MessengerHistory.tsx",
      "src/app/components/finance/CashLedgerDetailPage.tsx",
    ];

    for (const relPath of modulesToCheck) {
      const src = readFileSync(resolve(process.cwd(), relPath), "utf8");
      const mountCount = (src.match(/<DocumentPreviewModal\b/g) || []).length;
      assert.strictEqual(mountCount, 1, `${relPath} must mount exactly 1 shared <DocumentPreviewModal />`);
    }

    const trackingSrc = readFileSync(resolve(process.cwd(), "src/app/components/OrderTracking.tsx"), "utf8");
    // Stage 1 (payment proof + old docs), Stage 3 (Verifikasi Dokumen), Stage 5/6 (Supervisi old + new docs)
    assert.ok(trackingSrc.includes("handleOpenPreview"));
    assert.ok(trackingSrc.includes("stage56NewDocSlots"));
    assert.ok(trackingSrc.includes("resolvedOldDocuments"));
  });
});
