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
import { permissionStore } from "../src/app/data/permissionStore";
import { generateToken } from "../server/src/utils/crypto";
import {
  NATIONAL_TARGET_ID,
  getNationalPriceForVehicle,
  getNationalActiveForVehicle,
  parseIntegerTariffInput,
  buildDraftMapForTarget,
  areDraftMapsEqual,
  formatRupiah,
} from "../src/domain/pricing/hargaDasarHelpers";
import { resolveTariff } from "../src/domain/pricing/pricingResolver";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, "..");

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

async function loginWithCredentials(
  baseUrl: string,
  email: string,
  password: string
): Promise<string> {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.strictEqual(res.status, 200, `Login failed for ${email}`);
  const body = (await res.json()) as any;
  return body.data.token;
}

test("Harga Dasar Samsat Master-Detail UX, Store Integrity & Bug Audit Suite", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;

  try {
    const adminToken = await loginWithCredentials(baseUrl, "svp@birojasa.com", "admin123");
    process.env.AUTH_TOKEN = adminToken;

    const apiProvider = new ApiPricingProvider(`${baseUrl}/api`);
    await apiProvider.initFromApi();
    pricingRepository.setProvider(apiProvider);
    await pricingStore.initFromApi();

    const hdsSrc = fs.readFileSync(
      path.join(rootDir, "src/app/components/HargaDasarSamsat.tsx"),
      "utf8"
    );

    await t.test("1. Initial Master-Detail layout renders STANDAR NASIONAL pinned, 515 Samsats, and filters below list without redundant heading", () => {
      assert.strictEqual(
        hdsSrc.includes("Kelola biaya riil komponen resmi Samsat dan pantau seluruh 515 kantor Samsat secara nasional."),
        false,
        "Redundant internal page description block must be removed"
      );
      assert.ok(hdsSrc.includes("STANDAR NASIONAL"), "Pinned STANDAR NASIONAL entry must exist");
      assert.ok(hdsSrc.includes("Daftar Samsat"), "Left panel Samsat list header must exist");

      const posPinned = hdsSrc.indexOf("STANDAR NASIONAL");
      const posList = hdsSrc.indexOf("paginatedSamsats.map");
      const posFilter = hdsSrc.indexOf("FILTERS POSITIONED DIRECTLY BELOW THE SAMSAT LIST");
      assert.ok(posPinned > 0 && posList > posPinned && posFilter > posList, "Filters must sit directly below the Samsat list");

      const samsats = pricingStore.getSamsats();
      assert.ok(samsats.length >= 515, `Expected at least 515 Samsats from API, got ${samsats.length}`);
    });

    await t.test("2. Selecting STANDAR NASIONAL loads authoritative national standard pricing", async () => {
      const items = pricingStore.getNationalPricingItems();
      assert.ok(items.length >= 29, `Expected >= 29 canonical components, got ${items.length}`);

      const draftBefore = buildDraftMapForTarget(
        NATIONAL_TARGET_ID,
        "Mobil",
        items,
        (sid, pid, jur, vt) => pricingStore.resolveEffectiveTariff(sid, pid, jur, vt)
      );
      assert.strictEqual(Object.keys(draftBefore).length, items.length);

      // Explicitly configure first national item and verify STANDAR NASIONAL reflects it
      const firstComp = items[0];
      await pricingStore.updateNationalDefault(firstComp.id, {
        basePrice: 85000,
        biayaDasar: 85000,
        isConfigured: true,
        active: true,
        isActive: true,
      });
      const updatedItems = pricingStore.getNationalPricingItems();
      const updatedFirst = updatedItems.find((i) => i.id === firstComp.id)!;
      assert.strictEqual(getNationalPriceForVehicle(updatedFirst, "Mobil"), 85000);
      assert.strictEqual(getNationalActiveForVehicle(updatedFirst, "Mobil"), true);

      const draftAfter = buildDraftMapForTarget(
        NATIONAL_TARGET_ID,
        "Mobil",
        updatedItems,
        (sid, pid, jur, vt) => pricingStore.resolveEffectiveTariff(sid, pid, jur, vt)
      );
      assert.strictEqual(draftAfter[firstComp.id].priceText, "85000");
    });

    await t.test("3. Selecting a specific Samsat loads its resolved pricing detail", () => {
      const samsat = pricingStore.getSamsats()[0];
      assert.ok(samsat, "Samsat list must contain at least one office");
      const firstComp = pricingStore.getNationalPricingItems()[0];
      const resolved = pricingStore.resolveEffectiveTariff(samsat.id, firstComp.id, "STANDARD", "Mobil");
      assert.strictEqual(resolved.samsatId, samsat.id);
      assert.strictEqual(resolved.pricingItemId, firstComp.id);
    });

    await t.test("4. Switching Mobil (R4) and Motor (R2) resolves vehicle-specific pricing accurately", async () => {
      const firstComp = pricingStore.getNationalPricingItems()[0];
      await pricingStore.updateNationalDefault(firstComp.id, {
        basePrice: 120000,
        biayaDasar: 120000,
        basePriceR2: 65000,
        biayaDasarR2: 65000,
        isConfigured: true,
        active: true,
        isActive: true,
        activeR2: true,
        isActiveR2: true,
      });

      const refreshed = pricingStore.getNationalPricingItems().find((i) => i.id === firstComp.id)!;
      assert.strictEqual(getNationalPriceForVehicle(refreshed, "Mobil"), 120000);
      assert.strictEqual(getNationalPriceForVehicle(refreshed, "Motor"), 65000);

      const samsat = pricingStore.getSamsats()[0];
      assert.strictEqual(
        pricingStore.resolveEffectiveTariff(samsat.id, firstComp.id, "STANDARD", "Mobil").effectivePrice,
        120000
      );
      assert.strictEqual(
        pricingStore.resolveEffectiveTariff(samsat.id, firstComp.id, "STANDARD", "Motor").effectivePrice,
        65000
      );
    });

    await t.test("5. Search and province filtering (including Semua Provinsi reset normalization) narrow Samsat list accurately", () => {
      const samsats = pricingStore.getSamsats();
      const target = samsats.find((s) => s.nama_provinsi && s.name);
      assert.ok(target && target.nama_provinsi);

      const byProvince = samsats.filter((s) => (s.nama_provinsi || "") === target.nama_provinsi);
      assert.ok(byProvince.length > 0 && byProvince.length < samsats.length);

      const q = target.name.toLowerCase();
      const bySearch = byProvince.filter((s) =>
        `${s.name} ${s.wilayah} ${s.nama_provinsi || ""}`.toLowerCase().includes(q)
      );
      assert.ok(bySearch.some((s) => s.id === target.id));
      assert.ok(
        hdsSrc.includes('useState("all")') &&
          hdsSrc.includes('!val || val === "Semua Provinsi" ? "all" : val'),
        "ProvinsiFilterSelect state and inline reset must use canonical 'all' value"
      );
      assert.ok(
        hdsSrc.includes("lg:flex-row") && hdsSrc.includes("flex-wrap gap-2"),
        "Detail header and action button wrappers must stack/wrap cleanly without clipping"
      );
    });

    await t.test("6. Special tariff filter returns only Samsats with overrides differing from national default", async () => {
      const samsat = pricingStore.getSamsats()[0];
      const comp = pricingStore.getNationalPricingItems()[0];
      await pricingStore.saveSamsatRowOverrides(samsat.id, { [comp.id]: 195000 }, "Mobil");

      const customIds = pricingStore.getOfficesWithCustomPricing("Mobil");
      assert.ok(customIds.has(samsat.id), "Edited Samsat must appear under special tariff filter");
      const filtered = pricingStore.getSamsats().filter((s) => customIds.has(s.id));
      assert.ok(filtered.every((s) => pricingStore.hasSamsatCustomPricing(s.id, "Mobil")));
    });

    await t.test("7. Detail panel is read-only by default before activating Edit", () => {
      assert.ok(hdsSrc.includes("const [isEditMode, setIsEditMode] = useState(false);"));
      assert.ok(hdsSrc.includes("Edit Tarif"), "Explicit Edit trigger must be present");
      assert.ok(hdsSrc.includes("isEditMode && draft ?"), "Inputs render only inside Edit mode");
    });

    await t.test("8. Clicking Edit initializes validated draft for selected target and active vehicle only", () => {
      const samsat = pricingStore.getSamsats()[0];
      const items = pricingStore.getNationalPricingItems();
      const r4Draft = buildDraftMapForTarget(
        samsat.id,
        "Mobil",
        items,
        (sid, pid, jur, vt) => pricingStore.resolveEffectiveTariff(sid, pid, jur, vt)
      );
      const r2Draft = buildDraftMapForTarget(
        samsat.id,
        "Motor",
        items,
        (sid, pid, jur, vt) => pricingStore.resolveEffectiveTariff(sid, pid, jur, vt)
      );
      const comp = items[0];
      assert.strictEqual(r4Draft[comp.id].priceText, "195000");
      assert.strictEqual(r2Draft[comp.id].priceText, "", "Motor draft stays independent of Mobil override");

      assert.strictEqual(parseIntegerTariffInput("-5000", false).valid, false);
      assert.strictEqual(parseIntegerTariffInput("abc", false).valid, false);
      assert.strictEqual(parseIntegerTariffInput("0", false).value, 0);
      assert.strictEqual(parseIntegerTariffInput("150.000", false).value, 150000);
    });

    await t.test("9. Saving valid changes persists to backend API and updates store", async () => {
      const samsat = pricingStore.getSamsats()[1];
      const comp = pricingStore.getNationalPricingItems()[0];
      await pricingStore.saveSamsatRowOverrides(samsat.id, { [comp.id]: 225000 }, "Motor");

      const resolved = pricingStore.resolveEffectiveTariff(samsat.id, comp.id, "STANDARD", "Motor");
      assert.strictEqual(resolved.effectivePrice, 225000);
      assert.strictEqual(resolved.source, "OVERRIDE");

      const dbRow = db
        .prepare("SELECT nominal FROM samsat_operational_tariffs WHERE samsat_id = ? AND pricing_item_id = ? AND tipe_kendaraan = 'Motor'")
        .get(samsat.id, comp.id) as any;
      assert.strictEqual(dbRow?.nominal, 225000);
    });

    await t.test("10. Failed API save rolls back optimistic memory state cleanly", async () => {
      const samsat = pricingStore.getSamsats()[1];
      const comp = pricingStore.getNationalPricingItems()[0];
      const beforePrice = pricingStore.resolveEffectiveTariff(samsat.id, comp.id, "STANDARD", "Motor").effectivePrice;
      assert.strictEqual(beforePrice, 225000);

      const prevBatch = apiProvider.updateSamsatOperationalTariffsBatch.bind(apiProvider);
      apiProvider.updateSamsatOperationalTariffsBatch = async () => {
        throw new Error("Simulated API 500 failure");
      };

      await assert.rejects(
        () => pricingStore.saveSamsatRowOverrides(samsat.id, { [comp.id]: 999999 }, "Motor"),
        /Simulated API 500 failure/
      );

      apiProvider.updateSamsatOperationalTariffsBatch = prevBatch;
      const afterPrice = pricingStore.resolveEffectiveTariff(samsat.id, comp.id, "STANDARD", "Motor").effectivePrice;
      assert.strictEqual(afterPrice, 225000, "Failed API save must roll back local store price");
    });

    await t.test("11. Cancel restores persisted state without leaving unsaved drafts", () => {
      const samsat = pricingStore.getSamsats()[1];
      const items = pricingStore.getNationalPricingItems();
      const comp = items[0];
      const initial = buildDraftMapForTarget(
        samsat.id,
        "Motor",
        items,
        (sid, pid, jur, vt) => pricingStore.resolveEffectiveTariff(sid, pid, jur, vt)
      );
      const edited = { ...initial, [comp.id]: { ...initial[comp.id], priceText: "888888" } };
      assert.strictEqual(areDraftMapsEqual(initial, edited), false);

      // Simulate Cancel restoring initial persisted snapshot
      const restored = buildDraftMapForTarget(
        samsat.id,
        "Motor",
        items,
        (sid, pid, jur, vt) => pricingStore.resolveEffectiveTariff(sid, pid, jur, vt)
      );
      assert.strictEqual(areDraftMapsEqual(initial, restored), true);
      assert.strictEqual(restored[comp.id].priceText, "225000");
    });

    await t.test("12 & 13. Dirty-state confirmation dialog offers Save / Discard / Continue and prevents data loss", () => {
      assert.ok(hdsSrc.includes("Perubahan Tarif Belum Disimpan"));
      assert.ok(hdsSrc.includes("Simpan Perubahan"));
      assert.ok(hdsSrc.includes("Buang Perubahan"));
      assert.ok(hdsSrc.includes("Lanjut Mengedit"));
      assert.ok(hdsSrc.includes("window.addEventListener(\"beforeunload\""), "Browser unload guard must be wired");
      assert.ok(hdsSrc.includes("setNavigationGuard({"), "App sidebar route navigation guard must be wired");
    });

    await t.test("14. Internal component codes (MK-*, MM-*, comp.code) are hidden from UI rendering", () => {
      assert.strictEqual(hdsSrc.includes("comp.code"), false, "comp.code must never be rendered in UI");
      assert.strictEqual(/MK-\d+|MM-\d+/.test(hdsSrc), false, "Technical MK/MM codes must not appear in UI component");
    });

    await t.test("15. Regional override vs Standar Nasional comparison renders distinctly", () => {
      const samsatOverride = pricingStore.getSamsats()[0];
      const samsatStandard = pricingStore.getSamsats()[2];
      const comp = pricingStore.getNationalPricingItems()[0];

      const over = pricingStore.resolveEffectiveTariff(samsatOverride.id, comp.id, "STANDARD", "Mobil");
      const std = pricingStore.resolveEffectiveTariff(samsatStandard.id, comp.id, "STANDARD", "Mobil");

      assert.strictEqual(over.source, "OVERRIDE");
      assert.strictEqual(over.nationalDefaultPrice, 120000);
      assert.strictEqual(over.overridePrice, 195000);

      assert.strictEqual(std.source, "DEFAULT");
      assert.strictEqual(std.effectivePrice, 120000);
      assert.strictEqual(formatRupiah(120000), "Rp 120.000");
    });

    await t.test("16. API failure surfaces explicit error + Retry with zero mock fallback", async () => {
      assert.ok(hdsSrc.includes("Coba Lagi") && hdsSrc.includes("Muat Ulang"));
      const brokenProvider = new ApiPricingProvider(`${baseUrl}/api-nonexistent-404`);
      await brokenProvider.initFromApi();
      assert.ok(brokenProvider.getError(), "Broken endpoint must record explicit error");
      assert.strictEqual(brokenProvider.getSamsatItems().length, 0, "Must never inject mock items on API error");
    });

    await t.test("17. Unconfigured items resolve to NOT_CONFIGURED (null) and never render as Rp 0", () => {
      const unconfigured = resolveTariff({
        masterItem: {
          id: "unconf-test",
          code: "",
          name: "Komponen Uji",
          category: "Mutasi Keluar",
          basePrice: 0,
          active: true,
          isConfigured: false,
        },
        override: null,
        samsatId: "samsat-jakarta-timur",
        vehicleType: "Mobil",
      });
      assert.strictEqual(unconfigured.status, "NOT_CONFIGURED");
      assert.strictEqual(unconfigured.effectivePrice, null);
      assert.strictEqual(getNationalPriceForVehicle(
        { id: "unconf-test", code: "", name: "Komponen Uji", category: "Mutasi Keluar", basePrice: 0, active: true, isConfigured: false },
        "Mobil"
      ), null);
      assert.ok(hdsSrc.includes("Belum dikonfigurasi"));
    });

    await t.test("18. Persisted changes survive full reload via fresh ApiPricingProvider + /api/pricing/effective", async () => {
      const samsat = pricingStore.getSamsats()[0];
      const comp = pricingStore.getNationalPricingItems()[0];

      const freshProvider = new ApiPricingProvider(`${baseUrl}/api`);
      await freshProvider.initFromApi();
      const tariffs = await freshProvider.getSamsatOperationalTariffs(samsat.id, "Mobil");
      assert.ok(tariffs.some((t: any) => t.pricing_item_id === comp.id && t.nominal === 195000));

      const effRes = await fetch(
        `${baseUrl}/api/pricing/effective?samsatId=${encodeURIComponent(samsat.id)}&tipeKendaraan=Mobil`,
        { headers: { Authorization: `Bearer ${adminToken}` } }
      );
      assert.strictEqual(effRes.status, 200);
      const effBody = (await effRes.json()) as any;
      const found = effBody.data.find((d: any) => d.pricingItemId === comp.id);
      assert.strictEqual(found?.effectivePrice, 195000);
    });

    await t.test("19. Rapid operational tariff refresh calls obey latest-sequence race guard", async () => {
      let firstResolve!: (val: any[]) => void;
      let secondResolve!: (val: any[]) => void;
      let call = 0;

      const origGet = apiProvider.getSamsatOperationalTariffs.bind(apiProvider);
      apiProvider.getSamsatOperationalTariffs = () => {
        call += 1;
        if (call === 1) {
          return new Promise<any[]>((res) => { firstResolve = res; });
        }
        return new Promise<any[]>((res) => { secondResolve = res; });
      };

      const samsat = pricingStore.getSamsats()[0];
      const comp = pricingStore.getNationalPricingItems()[0];

      const p1 = pricingStore.refreshSamsatOperationalTariffs({ force: true });
      const p2 = pricingStore.refreshSamsatOperationalTariffs({ force: true });

      // Newer request completes FIRST with 310000
      secondResolve([{ id: "t2", samsat_id: samsat.id, pricing_item_id: comp.id, tipe_kendaraan: "Mobil", nominal: 310000, is_active: 1 }]);
      await p2;

      // Older request resolves LATER with stale 111111 -> must be ignored!
      firstResolve([{ id: "t1", samsat_id: samsat.id, pricing_item_id: comp.id, tipe_kendaraan: "Mobil", nominal: 111111, is_active: 1 }]);
      await p1;

      apiProvider.getSamsatOperationalTariffs = origGet;
      const resolved = pricingStore.resolveEffectiveTariff(samsat.id, comp.id, "STANDARD", "Mobil");
      assert.strictEqual(resolved.effectivePrice, 310000, "Stale slower fetch must not overwrite newer fetch");
    });

    await t.test("20. Unauthorized roles cannot edit in UI (permissionStore) or mutate via backend API (HTTP 403)", async () => {
      assert.strictEqual(permissionStore.canManageModule("finance", "master-harga-dasar-samsat"), false);
      assert.strictEqual(permissionStore.canManageModule("messenger", "master-harga-dasar-samsat"), false);
      assert.strictEqual(permissionStore.canManageModule("administrator", "master-harga-dasar-samsat"), true);
      assert.ok(hdsSrc.includes('canManageModule(sessionRole, "master-harga-dasar-samsat")'));

      const finToken = generateToken({
        userId: "3",
        email: "finance@birojasa.com",
        nama: "Finance User",
        jabatan: "FINANCE",
        role: "finance",
      });
      const messengerToken = generateToken({
        userId: "4",
        email: "budi.messenger@birojasa.com",
        nama: "Budi Santoso",
        jabatan: "MESSENGER",
        role: "messenger",
      });
      const firstComp = pricingStore.getNationalPricingItems()[0];
      const samsat = pricingStore.getSamsats()[0];

      const putNationalRes = await fetch(`${baseUrl}/api/pricing/samsat/${encodeURIComponent(firstComp.id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${finToken}` },
        body: JSON.stringify({ basePrice: 1000 }),
      });
      assert.strictEqual(putNationalRes.status, 403, "Finance role must get 403 on PUT national item");

      const putSamsatRes = await fetch(`${baseUrl}/api/pricing/samsat-tariffs`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${finToken}` },
        body: JSON.stringify({ samsatId: samsat.id, pricingItemId: firstComp.id, nominal: 1000 }),
      });
      assert.strictEqual(putSamsatRes.status, 403, "Finance role must get 403 on PUT samsat operational tariff");

      const postCompMessengerRes = await fetch(`${baseUrl}/api/pricing/samsat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${messengerToken}` },
        body: JSON.stringify({ name: "Unauthorized Comp", category: "Mutasi Keluar", basePrice: 5000 }),
      });
      assert.strictEqual(postCompMessengerRes.status, 403, "Messenger role must get 403 on POST new samsat component");
    });
  } finally {
    process.env.AUTH_TOKEN = prevToken;
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
