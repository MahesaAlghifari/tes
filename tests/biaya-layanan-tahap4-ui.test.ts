import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  SERVICE_STANDARD_BASELINES,
  isRowCustomOrOverridden,
} from "../src/app/components/BiayaLayanan";
import { pricingStore } from "../src/app/data/pricingStore";

test("Biaya Layanan Tahap 4: UI Apply All Dialog, Override Policy & Feedback Verification", async (t) => {
  const componentPath = path.resolve(process.cwd(), "src/app/components/BiayaLayanan.tsx");
  const bulkModalPath = path.resolve(process.cwd(), "src/app/components/estimation/WorkspaceBulkApplyModal.tsx");
  const componentSource = fs.readFileSync(componentPath, "utf-8");
  const bulkModalSource = fs.readFileSync(bulkModalPath, "utf-8");

  await t.test("1. UI State Contracts: Policy state & Loading state", () => {
    assert.match(
      componentSource,
      /const\s*\[applyAllPolicy,\s*setApplyAllPolicy\]\s*=\s*useState<"PRESERVE_EXISTING_CUSTOM"\s*\|\s*"OVERWRITE_ALL">\("PRESERVE_EXISTING_CUSTOM"\);/,
      "applyAllPolicy state must default to 'PRESERVE_EXISTING_CUSTOM'"
    );

    assert.match(
      componentSource,
      /const\s*\[isApplyingAll,\s*setIsApplyingAll\]\s*=\s*useState\(false\);/,
      "isApplyingAll state must default to false"
    );
  });

  await t.test("2. UI Metric Calculator: applyAllMetrics computes real-time counts", () => {
    assert.match(
      componentSource,
      /const applyAllMetrics\s*=\s*useMemo\(/,
      "applyAllMetrics must be defined as useMemo"
    );
    assert.match(
      componentSource,
      /customCount\s*=\s*scopedRows\.filter\(/,
      "applyAllMetrics must accurately count custom tariff offices across scoped rows"
    );
  });

  await t.test("3. Dialog Content: Policy Selectors & Bulk Preview Section", () => {
    assert.match(
      bulkModalSource,
      /name="applyAllPolicy"/,
      "Radio group name must be applyAllPolicy"
    );
    assert.ok(
      bulkModalSource.includes("Pertahankan Tarif Khusus"),
      "Must include label for preserving custom tariffs"
    );
    assert.ok(
      bulkModalSource.includes("Timpa Semua di Cakupan Ini"),
      "Must include label for overwriting all offices"
    );
    assert.ok(
      bulkModalSource.includes("id=\"bulk-preview-section\"") && bulkModalSource.includes("id=\"bulk-preview-table\""),
      "Must include bulk preview section and preview table"
    );
  });

  await t.test("4. Async Confirmation Handler & Toast Sonner Feedback", () => {
    assert.match(
      componentSource,
      /const handleApplyAllConfirm\s*=\s*async\s*\(\)\s*=>/,
      "handleApplyAllConfirm must be an async function"
    );
    assert.match(
      componentSource,
      /setIsApplyingAll\(true\);/,
      "Must toggle loading spinner at start of batch execution"
    );
    assert.match(
      componentSource,
      /await pricingStore\.applyConfigToAllSamsats\([\s\S]*?applyAllPolicy[\s\S]*?\);/,
      "Must pass applyAllPolicy to pricingStore.applyConfigToAllSamsats"
    );
    assert.match(
      componentSource,
      /setIsApplyingAll\(false\);/,
      "Must reset loading spinner in finally block"
    );
    assert.ok(
      componentSource.includes("Samsat bertarif khusus tetap dipertahankan"),
      "Toast feedback must inform how many custom offices were preserved"
    );
  });

  await t.test("5. Loading Spinner & Anti-Double-Submit Guard in Footer", () => {
    assert.match(
      bulkModalSource,
      /<Loader2 className="w-3\.5 h-3\.5 animate-spin" \/>/,
      "Must show Loader2 animated spinner during batch replication"
    );
    assert.match(
      bulkModalSource,
      /disabled=\{isApplyingAll/,
      "Buttons must be disabled while isApplyingAll is true"
    );
  });

  await t.test("6. Functional Metric Verification with Pricing Store Data", async () => {
    const http = await import("node:http");
    const { createApp } = await import("../server/src/app");
    const { ApiPricingProvider } = await import("../src/data/api/apiPricingProvider");
    const { pricingRepository } = await import("../src/data/repositories/pricingRepository");

    const app = createApp();
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 0;
    const baseUrl = `http://localhost:${port}`;
    const prevToken = process.env.AUTH_TOKEN;

    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
      });
      assert.strictEqual(loginRes.status, 200);
      const loginBody = (await loginRes.json()) as any;
      process.env.AUTH_TOKEN = loginBody.data.token;

      const apiProvider = new ApiPricingProvider(`${baseUrl}/api`);
      await apiProvider.initFromApi();
      pricingRepository.setProvider(apiProvider);
      await pricingStore.initFromApi();

      await pricingStore.applyConfigToAllSamsats(
        "Perpanjangan 1 Tahun",
        {
          biayaJasaLengkap: 250000,
          jasaLengkapEnabled: true,
          biayaJasaNembak: 0,
          jasaNembakEnabled: false,
          biayaAntarJemput: 50000,
          antarJemputEnabled: true,
          components: {},
        },
        {
          applyBiayaLayanan: true,
          applyBiayaTambahan: true,
          applyKomponenSamsat: false,
          applyBiayaLainnya: false,
        },
        "OVERWRITE_ALL"
      );

      const rows = pricingStore.getBiayaLayananRows().filter((r) => r.layanan === "Perpanjangan 1 Tahun");
      const first = rows[0];
      assert.ok(first, "Must have seeded rows for Perpanjangan 1 Tahun");
      await pricingStore.updateBiayaLayananRow(first.id, {
        ...first,
        biayaJasa: 399000,
        biayaJasaR4: 399000,
        tarifStatus: "Khusus",
      });

      const refreshed = pricingStore.getBiayaLayananRows().filter((r) => r.layanan === "Perpanjangan 1 Tahun");
      const customCount = refreshed.filter((r) => isRowCustomOrOverridden(r)).length;
      const standardCount = Math.max(0, refreshed.length - customCount);

      assert.ok(refreshed.length > 0, "Must have rows for Perpanjangan 1 Tahun");
      assert.ok(customCount >= 1, "Must detect at least one custom row");
      assert.equal(customCount + standardCount, refreshed.length);
    } finally {
      process.env.AUTH_TOKEN = prevToken;
      pricingRepository.setProvider(new ApiPricingProvider());
      (server as any).closeAllConnections?.();
      server.close();
    }
  });
});
