import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { pricingStore } from "../src/app/data/pricingStore";

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const app = createApp();
    const server = http.createServer(app);
    server.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://localhost:${port}` });
    });
  });
}

async function loginAsSvp(baseUrl: string): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
  });
  assert.strictEqual(res.status, 200);
  const body = (await res.json()) as any;
  return body.data.token;
}

test("Harga Dasar Samsat - Tambah Komponen Persistence & UI Feedback Contract", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;

  try {
    const token = await loginAsSvp(baseUrl);
    process.env.AUTH_TOKEN = token;

    await t.test("1. pricingStore.addMasterSamsatComponent persists to samsat_pricing, audit_logs, and store catalog", async () => {
      const apiProvider = new ApiPricingProvider(`${baseUrl}/api`);
      await apiProvider.initFromApi();
      pricingRepository.setProvider(apiProvider);
      await pricingStore.initFromApi();

      const versionBefore = pricingStore.getVersion();
      const countBefore = pricingStore.getNationalPricingItems().length;

      const created = await pricingStore.addMasterSamsatComponent({
        name: "Bantuan Fiskal Luar",
        category: "Mutasi Keluar",
        vehicleScope: "ALL",
        basePrice: 125000,
        basePriceR2: 75000,
        active: true,
        activeR2: true,
      });

      assert.strictEqual(created.name, "Bantuan Fiskal Luar");
      assert.strictEqual(created.category, "Mutasi Keluar");
      assert.match(created.code || "", /^MK-\d+$/);
      assert.strictEqual(created.basePrice, 125000);
      assert.strictEqual(created.basePriceR2, 75000);

      assert.ok(pricingStore.getVersion() > versionBefore, "Store version must increment after adding component");
      const itemsAfter = pricingStore.getNationalPricingItems();
      assert.strictEqual(itemsAfter.length, countBefore + 1);
      assert.ok(itemsAfter.some((i) => i.id === created.id && i.name === "Bantuan Fiskal Luar"));
      assert.ok(pricingStore.getMasterPricingItems().some((i) => i.id === created.id));

      const dbRow = db.prepare("SELECT * FROM samsat_pricing WHERE id = ?").get(created.id) as any;
      assert.ok(dbRow, "Component must exist in SQLite samsat_pricing");
      assert.strictEqual(dbRow.nama_item, "Bantuan Fiskal Luar");
      assert.strictEqual(dbRow.biaya_dasar, 125000);
      assert.strictEqual(dbRow.biaya_dasar_r2, 75000);

      const auditRow = db
        .prepare("SELECT action, module, details FROM audit_logs WHERE action = 'CREATE' AND details LIKE ?")
        .get(`%${created.name}%`) as any;
      assert.ok(auditRow, "Audit log entry must be created");
      assert.strictEqual(auditRow.module, "Master Data - Harga Dasar Samsat");

      // Simulate reload via fresh ApiPricingProvider
      const freshProvider = new ApiPricingProvider(`${baseUrl}/api`);
      await freshProvider.initFromApi();
      assert.ok(freshProvider.getSamsatItems().some((i) => i.id === created.id));
    });

    await t.test("2. UI renders Toaster globally and scrolls/highlights newly created component column", () => {
      const currentDir = path.dirname(fileURLToPath(import.meta.url));
      const appSrc = fs.readFileSync(path.resolve(currentDir, "../src/app/App.tsx"), "utf8");
      const hdsSrc = fs.readFileSync(
        path.resolve(currentDir, "../src/app/components/HargaDasarSamsat.tsx"),
        "utf8"
      );

      assert.ok(appSrc.includes('from "sonner"'), "App.tsx must import Toaster from sonner");
      assert.ok(appSrc.includes("<Toaster"), "App.tsx must mount <Toaster /> so toast notifications appear");

      assert.ok(hdsSrc.includes("setNewlyCreatedCompId(created.id)"), "Must track newly created component ID");
      assert.ok(hdsSrc.includes("data-component-col-id={comp.id}"), "Must label component rows for scroll targeting");
      assert.ok(hdsSrc.includes("scrollIntoView("), "Must scroll newly added component row into view");
    });
  } finally {
    process.env.AUTH_TOKEN = prevToken;
    pricingRepository.setProvider(new ApiPricingProvider());
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
