import test from "node:test";
import assert from "node:assert";
import http from "node:http";
import { createApp } from "../server/src/app";
import {
  getHargaDasarItem,
  hargaDasarMutasiKeluar,
  hargaDasarMutasiMasuk,
  formatMutasiLabel,
} from "../src/app/data/pricingReference";
import { pricingStore } from "../src/app/data/pricingStore";
import { pricingRepository } from "../src/data/repositories/pricingRepository";
import { ApiPricingProvider } from "../src/data/api/apiPricingProvider";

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

test("Pricing - unconfigured getHargaDasarItem returns 0 (no dummy fallback)", () => {
  // AUD-01: Without DB/API configuration, prices must not return hardcoded dummy numbers
  assert.strictEqual(getHargaDasarItem("mutasiKeluarLegalisir"), 0);
  assert.strictEqual(getHargaDasarItem("mutasiKeluarHadir"), 0);
  assert.strictEqual(getHargaDasarItem("mutasiMasukLegalisir"), 0);
  assert.strictEqual(getHargaDasarItem("nonExistentKey123"), 0);
});

test("Pricing - Proxy Object.keys and configured lookup via API work accurately", async () => {
  // Object.keys should still list all available keys
  const keluarKeys = Object.keys(hargaDasarMutasiKeluar);
  assert.ok(keluarKeys.includes("mutasiKeluarLegalisir"));
  assert.ok(keluarKeys.includes("mutasiKeluarHadir"));

  const masukKeys = Object.keys(hargaDasarMutasiMasuk);
  assert.ok(masukKeys.includes("mutasiMasukLegalisir"));

  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;

  try {
    process.env.AUTH_TOKEN = await loginAsSvp(baseUrl);
    const apiPricing = new ApiPricingProvider(`${baseUrl}/api`);
    await apiPricing.initFromApi();
    pricingRepository.setProvider(apiPricing);
    await pricingStore.initFromApi();

    await pricingStore.updateNationalDefault("mutasi-legalisir", { basePrice: 50000, isConfigured: true });
    await pricingStore.updateNationalDefault("mutasi-hadir", { basePrice: 75000, isConfigured: true });
    await pricingStore.updateNationalDefault("mutasi-legalisir-mutmas", { basePrice: 100000, isConfigured: true });
    await pricingStore.updateNationalDefault("mutasi-daftar-bpkb", { basePrice: 150000, isConfigured: true });

    assert.strictEqual(getHargaDasarItem("mutasiKeluarLegalisir"), 50000);
    assert.strictEqual(getHargaDasarItem("mutasiKeluarHadir"), 75000);
    assert.strictEqual(hargaDasarMutasiKeluar.mutasiKeluarLegalisir, 50000);
    assert.strictEqual(hargaDasarMutasiMasuk.mutasiMasukLegalisir, 100000);
    assert.strictEqual(hargaDasarMutasiMasuk.mutasiMasukDaftarBpkb, 150000);
  } finally {
    process.env.AUTH_TOKEN = prevToken;
    pricingRepository.setProvider(new ApiPricingProvider());
    server.close();
  }
});

test("Pricing - Master Pricing updates reflect via getHargaDasarItem and Proxy", async () => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;

  try {
    process.env.AUTH_TOKEN = await loginAsSvp(baseUrl);
    const apiPricing = new ApiPricingProvider(`${baseUrl}/api`);
    await apiPricing.initFromApi();
    pricingRepository.setProvider(apiPricing);
    await pricingStore.initFromApi();

    // Configure baseline in isolated SQLite DB first
    await pricingStore.updateNationalDefault("mutasi-legalisir", { basePrice: 50000, isConfigured: true });
    const initialPrice = pricingStore.getSamsatPrice("samsat-jakarta-timur", "mutasi-legalisir");
    assert.strictEqual(initialPrice, 50000);

    // Temporarily update Samsat price in Master Pricing (persisted in isolated SQLite)
    await pricingStore.setSamsatOverride("samsat-jakarta-timur", "mutasi-legalisir", 99000);

    // Dynamic lookup via getHargaDasarItem and proxy
    const updatedItemPrice = getHargaDasarItem("mutasiKeluarLegalisir", "Jakarta Timur");
    assert.strictEqual(updatedItemPrice, 99000, "Price should reflect updated master pricing");

    const proxyPrice = hargaDasarMutasiKeluar.mutasiKeluarLegalisir;
    assert.strictEqual(proxyPrice, 99000, "Proxy access should reflect updated master pricing");

    // Revert back to original price
    await pricingStore.setSamsatOverride("samsat-jakarta-timur", "mutasi-legalisir", initialPrice);
    assert.strictEqual(getHargaDasarItem("mutasiKeluarLegalisir", "Jakarta Timur"), initialPrice);
  } finally {
    process.env.AUTH_TOKEN = prevToken;
    pricingRepository.setProvider(new ApiPricingProvider());
    server.close();
  }
});

test("Pricing - formatMutasiLabel correctly formats camelCase keys into human readable strings", () => {
  assert.strictEqual(formatMutasiLabel("mutasiKeluarLegalisir"), "Legalisir");
  assert.strictEqual(formatMutasiLabel("mutasiKeluarCekBlokir"), "Cek Blokir");
  assert.strictEqual(formatMutasiLabel("mutasiMasukDaftarBpkb"), "Daftar Bpkb");
});
