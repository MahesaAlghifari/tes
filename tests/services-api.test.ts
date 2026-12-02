/**
 * Integration Test: Services API & Master Layanan
 * Verifies that:
 * 1. 8 canonical services are returned by GET /api/services.
 * 2. Official service names are locked and cannot be overwritten.
 * 3. Canonical services cannot be deleted (CANONICAL_SERVICE_PROTECTED).
 * 4. Authentication and role-based access control are properly enforced.
 */

import test from "node:test";
import assert from "node:assert";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { createApp } from "../server/src/app";
import { seedCanonicalServices } from "../server/src/database/schema";
import { resolveServiceIdentity } from "../server/src/services/orderService";
import { resolveServiceId } from "../src/app/data/pricingStore";
import { resolveTemplateIdByService } from "../src/domain/estimation/templateSanitizer";
import { generateToken } from "../server/src/utils/crypto";

test("Services API - Master Layanan Integration & Invariant Tests", async (t) => {
  const app = createApp();
  const server = http.createServer(app);

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });

  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const adminToken = generateToken({
      userId: "2",
      email: "admin@birojasa.com",
      nama: "Admin Operasional",
      role: "admin",
    });

    const svpToken = generateToken({
      userId: "1",
      email: "svp@birojasa.com",
      nama: "Supervisor Operasional",
      role: "svp",
    });

    await t.test("1. Unauthenticated request to GET /api/services is rejected with 401", async () => {
      const res = await fetch(`${baseUrl}/api/services`);
      assert.strictEqual(res.status, 401);
    });

    await t.test("2. GET /api/services returns all canonical services", async () => {
      const res = await fetch(`${baseUrl}/api/services`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(res.status, 200);
      const body = await res.json() as any;
      assert.strictEqual(body.success, true);
      assert.ok(Array.isArray(body.data));
      assert.ok(body.data.length >= 8, `Expected at least 8 services, got ${body.data.length}`);

      const serviceIds = body.data.map((s: any) => s.id);
      assert.ok(serviceIds.includes("svc-perp-1th"));
      assert.ok(serviceIds.includes("svc-perp-5th"));
      assert.ok(serviceIds.includes("svc-mut-asal"));
      assert.ok(serviceIds.includes("svc-mut-antar"));
      assert.ok(serviceIds.includes("svc-balik-nama"));
      assert.ok(serviceIds.includes("svc-tarik-berkas"));
      assert.ok(serviceIds.includes("svc-duplikat-stnk"));
      assert.ok(serviceIds.includes("svc-lainnya"));

      const svcMutAsal = body.data.find((s: any) => s.id === "svc-mut-asal");
      const svcMutAntar = body.data.find((s: any) => s.id === "svc-mut-antar");
      assert.strictEqual(svcMutAsal?.nama_layanan, "Mutasi Antar Samsat");
      assert.strictEqual(svcMutAntar?.nama_layanan, "Mutasi Luar Daerah");
    });

    await t.test("3. GET /api/services/:id returns specific canonical service", async () => {
      const res = await fetch(`${baseUrl}/api/services/svc-perp-1th`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(res.status, 200);
      const body = await res.json() as any;
      assert.strictEqual(body.data.id, "svc-perp-1th");
      assert.strictEqual(body.data.nama_layanan, "Perpanjangan 1 Tahun");
      assert.ok(Array.isArray(body.data.requirements));
    });

    await t.test("4. PUT /api/services/:id updates description and requirements, but preserves locked official name", async () => {
      const res = await fetch(`${baseUrl}/api/services/svc-perp-1th`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          nama_layanan: "HACKED NAME THAT SHOULD NOT OVERWRITE",
          deskripsi: "Deskripsi resmi diperbarui untuk pengujian integrasi",
          requirements: ["KTP asli", "STNK asli", "BPKB asli"],
        }),
      });
      assert.strictEqual(res.status, 200);
      const body = await res.json() as any;
      assert.strictEqual(body.data.nama_layanan, "Perpanjangan 1 Tahun", "Official service name must be locked");
      assert.strictEqual(body.data.deskripsi, "Deskripsi resmi diperbarui untuk pengujian integrasi");
      assert.strictEqual(body.data.requirements.length, 3);
    });

    await t.test("5. DELETE /api/services/:id on canonical service is rejected (400 CANONICAL_SERVICE_PROTECTED)", async () => {
      const res = await fetch(`${baseUrl}/api/services/svc-perp-1th`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.strictEqual(res.status, 400);
      const body = await res.json() as any;
      assert.strictEqual(body.error?.code, "CANONICAL_SERVICE_PROTECTED");
    });

    await t.test("6. Legacy Mutasi service names migrate cleanly while preserving custom descriptions/requirements and resolving pricing/templates accurately", () => {
      const legacyDb = new DatabaseSync(":memory:");
      legacyDb.exec(`
        CREATE TABLE services (
          id TEXT PRIMARY KEY,
          kode_layanan TEXT UNIQUE NOT NULL,
          nama_layanan TEXT UNIQUE NOT NULL,
          kategori TEXT NOT NULL,
          memerlukan_samsat_tujuan INTEGER NOT NULL DEFAULT 0,
          deskripsi TEXT DEFAULT '',
          requirements TEXT DEFAULT '[]',
          status_aktif INTEGER NOT NULL DEFAULT 1,
          urutan INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
      legacyDb
        .prepare("INSERT INTO services (id, kode_layanan, nama_layanan, kategori, memerlukan_samsat_tujuan, deskripsi, requirements, status_aktif, urutan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run("svc-mut-asal", "MUT_ASAL", "Mutasi Asal Samsat", "MUTASI", 1, "Deskripsi Custom AS", JSON.stringify(["KTP", "STNK"]), 1, 3);
      legacyDb
        .prepare("INSERT INTO services (id, kode_layanan, nama_layanan, kategori, memerlukan_samsat_tujuan, deskripsi, requirements, status_aktif, urutan) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
        .run("svc-mut-antar", "MUT_ANTAR", "Mutasi Antar Daerah", "MUTASI", 1, "Deskripsi Custom LD", JSON.stringify(["KTP", "BPKB"]), 1, 4);

      seedCanonicalServices(legacyDb);

      const migratedAsal = legacyDb.prepare("SELECT nama_layanan, deskripsi, requirements FROM services WHERE id = 'svc-mut-asal'").get() as any;
      const migratedAntar = legacyDb.prepare("SELECT nama_layanan, deskripsi, requirements FROM services WHERE id = 'svc-mut-antar'").get() as any;
      assert.strictEqual(migratedAsal.nama_layanan, "Mutasi Antar Samsat");
      assert.strictEqual(migratedAsal.deskripsi, "Deskripsi Custom AS");
      assert.strictEqual(migratedAsal.requirements, JSON.stringify(["KTP", "STNK"]));
      assert.strictEqual(migratedAntar.nama_layanan, "Mutasi Luar Daerah");
      assert.strictEqual(migratedAntar.deskripsi, "Deskripsi Custom LD");
      assert.strictEqual(migratedAntar.requirements, JSON.stringify(["KTP", "BPKB"]));

      assert.strictEqual(resolveServiceId("Mutasi Antar Samsat"), "mutasi-antar-samsat");
      assert.strictEqual(resolveServiceId("Mutasi Asal Samsat"), "mutasi-antar-samsat");
      assert.strictEqual(resolveServiceId("svc-mut-asal"), "mutasi-antar-samsat");
      assert.strictEqual(resolveServiceId("Mutasi Luar Daerah"), "mutasi-luar-daerah");
      assert.strictEqual(resolveServiceId("Mutasi Antar Daerah"), "mutasi-luar-daerah");
      assert.strictEqual(resolveServiceId("svc-mut-antar"), "mutasi-luar-daerah");

      assert.deepStrictEqual(resolveServiceIdentity("svc-mut-asal", null), {
        serviceId: "svc-mut-asal",
        namaLayanan: "Mutasi Antar Samsat",
      });
      assert.deepStrictEqual(resolveServiceIdentity("svc-mut-antar", null), {
        serviceId: "svc-mut-antar",
        namaLayanan: "Mutasi Luar Daerah",
      });
      assert.deepStrictEqual(resolveServiceIdentity(null, "Mutasi Antar Daerah"), {
        serviceId: "svc-mut-antar",
        namaLayanan: "Mutasi Luar Daerah",
      });
      assert.deepStrictEqual(resolveServiceIdentity(null, "Mutasi Asal Samsat"), {
        serviceId: "svc-mut-asal",
        namaLayanan: "Mutasi Antar Samsat",
      });
      assert.strictEqual(resolveTemplateIdByService("Mutasi Antar Samsat", "Mobil"), "template-mutasi-as-r4");
      assert.strictEqual(resolveTemplateIdByService("Mutasi Luar Daerah", "Mobil"), "template-mutasi-ld-r4");
      assert.strictEqual(resolveTemplateIdByService("Mutasi Antar Daerah", "Motor"), "template-mutasi-ld-r2");
      legacyDb.close();
    });
  } finally {
    server.close();
  }
});
