/**
 * Tahap 7 (Kategori 2) — Master Layanan Data Source Unification Tests
 * Verifies:
 * 1. Canonical ID (svc-*) <-> Pricing/URL Slug <-> BiayaLayanan catalog mapping for all 8 services
 * 2. Browser runtime fails closed with explicit loading/error states (zero silent static fallback)
 * 3. Retry recovery, empty API distinction (hasSynced=true vs error), and consumer resolver parity
 */

import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import {
  CANONICAL_SERVICE_ID_TO_PRICING_SLUG,
  PRICING_SLUG_TO_CANONICAL_SERVICE_ID,
  BIAYA_LAYANAN_ALIAS_MAP,
  toServicePricingSlug,
  buildBiayaLayananCatalogFromServices,
  type ServiceItem,
} from "../src/app/data/serviceStore";
import { BIAYA_LAYANAN_SERVICES_MAP } from "../src/app/config/routeConfig";
import { resolveServiceId } from "../src/app/data/pricingStore";

const EXPECTED_8_IDS = [
  "svc-perp-1th",
  "svc-perp-5th",
  "svc-mut-asal",
  "svc-mut-antar",
  "svc-balik-nama",
  "svc-tarik-berkas",
  "svc-duplikat-stnk",
  "svc-lainnya",
] as const;

function startStubServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse) => void
): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const server = http.createServer(handler);
    server.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("Master Layanan Unification & Canonical Mapping", async (t) => {
  await t.test("1. Preserves all 8 canonical svc-* IDs and deterministic pricing slugs", () => {
    assert.deepEqual(Object.keys(CANONICAL_SERVICE_ID_TO_PRICING_SLUG), [...EXPECTED_8_IDS]);
    for (const id of EXPECTED_8_IDS) {
      const slug = CANONICAL_SERVICE_ID_TO_PRICING_SLUG[id];
      assert.ok(slug, `Missing slug for ${id}`);
      assert.equal(PRICING_SLUG_TO_CANONICAL_SERVICE_ID[slug], id);
      assert.equal(toServicePricingSlug(id), slug);
      assert.equal(resolveServiceId(id), slug);
      assert.ok(BIAYA_LAYANAN_SERVICES_MAP[slug], `routeConfig missing slug ${slug}`);
    }
    assert.equal(toServicePricingSlug("mutasi-asal"), "mutasi-antar-samsat");
    assert.equal(BIAYA_LAYANAN_ALIAS_MAP["perpanjangan-1"], "perpanjangan-1-tahun");
  });

  await t.test("2. Browser runtime: loading, HTTP 500 error (no fallback), empty state, and retry recovery", async () => {
    const storageMap = new Map<string, string>();
    const prevWindow = (globalThis as any).window;
    const prevAuthToken = process.env.AUTH_TOKEN;

    let mode: "fail" | "empty" | "ok" = "fail";
    let releaseResponse: (() => void) | null = null;

    const dbPayload: ServiceItem[] = EXPECTED_8_IDS.map((id, idx) => ({
      id,
      kode_layanan: id.toUpperCase().replace(/^SVC-/, "").replace(/-/g, "_"),
      nama_layanan: BIAYA_LAYANAN_SERVICES_MAP[CANONICAL_SERVICE_ID_TO_PRICING_SLUG[id]],
      kategori: "STANDARD",
      memerlukan_samsat_tujuan: id.startsWith("svc-mut-") ? 1 : 0,
      deskripsi: `Deskripsi ${id}`,
      requirements: ["KTP", "STNK"],
      status_aktif: 1,
      urutan: idx + 1,
    }));

    const stub = await startStubServer((req, res) => {
      if (req.url?.includes("/permissions")) {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ success: true, data: {} }));
        return;
      }
      if (req.url?.includes("/services")) {
        const send = () => {
          res.setHeader("Content-Type", "application/json");
          if (mode === "fail") {
            res.statusCode = 500;
            res.end(JSON.stringify({ success: false, message: "Master Layanan DB error" }));
            return;
          }
          if (mode === "empty") {
            res.end(JSON.stringify({ success: true, data: [] }));
            return;
          }
          res.end(JSON.stringify({ success: true, data: dbPayload }));
        };

        if (releaseResponse) {
          const prevRelease = releaseResponse;
          releaseResponse = () => {
            prevRelease();
            send();
          };
          return;
        }
        send();
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ success: false }));
    });

    try {
      (globalThis as any).window = {
        localStorage: {
          getItem: (k: string) => storageMap.get(k) ?? null,
          setItem: (k: string, v: string) => storageMap.set(k, String(v)),
          removeItem: (k: string) => storageMap.delete(k),
        },
        dispatchEvent: () => true,
        CustomEvent: class {
          type: string;
          constructor(type: string) {
            this.type = type;
          }
        },
      };

      const { APP_CONFIG } = await import("../src/app/config/appConfig");
      const prevApiBase = APP_CONFIG.apiBaseUrl;
      APP_CONFIG.apiBaseUrl = stub.baseUrl;

      const { permissionStore } = await import("../src/app/data/permissionStore");
      const { serviceStore } = await import("../src/app/data/serviceStore");

      try {
        // Ensure browser-mode clean unauthenticated reset first (storage empty -> unauthenticated -> [])
        storageMap.clear();
        permissionStore.clearSession();
        storageMap.set("auth_token", "test-master-layanan-token");
        storageMap.set("auth_user", JSON.stringify({ role: "administrator", nama: "Tester" }));
        permissionStore.hydrateSession("administrator", { notify: false });

        // Case A: HTTP 500 API failure -> error visible, services remains [] (never masked as valid catalog)
        mode = "fail";
        await serviceStore.initFromApi();
        assert.deepEqual(serviceStore.getAll(), []);
        assert.equal(serviceStore.hasSynced(), false);
        assert.ok(serviceStore.getError()?.includes("Master Layanan DB error"));
        assert.equal(buildBiayaLayananCatalogFromServices(serviceStore.getAll()).length, 0);

        // Case B: Valid 200 empty catalog [] -> hasSynced=true, error=null
        mode = "empty";
        await serviceStore.initFromApi();
        assert.deepEqual(serviceStore.getAll(), []);
        assert.equal(serviceStore.hasSynced(), true);
        assert.equal(serviceStore.getError(), null);

        // Case C: Retry while in-flight -> isLoading=true, then resolves 8 canonical DB services
        mode = "ok";
        let resolvedPending = false;
        releaseResponse = () => {
          resolvedPending = true;
        };
        const fetchPromise = serviceStore.initFromApi();
        assert.equal(serviceStore.isLoading(), true);
        assert.equal(resolvedPending, false);
        releaseResponse!();
        releaseResponse = null;
        await fetchPromise;

        assert.equal(serviceStore.isLoading(), false);
        assert.equal(serviceStore.hasSynced(), true);
        assert.equal(serviceStore.getError(), null);
        assert.equal(serviceStore.getAll().length, 8);

        const catalog = buildBiayaLayananCatalogFromServices(serviceStore.getAll());
        assert.equal(catalog.length, 8);
        assert.equal(catalog[0].id, "svc-perp-1th");
        assert.equal(catalog[0].key, "perpanjangan-1-tahun");
        assert.equal(catalog[7].id, "svc-lainnya");
        assert.equal(catalog[7].key, "lainnya");
        assert.equal(serviceStore.resolveService("mutasi-asal")?.id, "svc-mut-asal");
        assert.equal(serviceStore.getServiceRequirementsDetail("svc-perp-1th").status, "OK");
      } finally {
        APP_CONFIG.apiBaseUrl = prevApiBase;
        permissionStore.clearSession();
      }
    } finally {
      if (prevAuthToken === undefined) delete process.env.AUTH_TOKEN;
      else process.env.AUTH_TOKEN = prevAuthToken;
      if (prevWindow === undefined) delete (globalThis as any).window;
      else (globalThis as any).window = prevWindow;
      await new Promise<void>((resolve) => stub.server.close(() => resolve()));
    }
  });
});
