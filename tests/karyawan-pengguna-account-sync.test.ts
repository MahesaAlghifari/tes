import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "../server/src/app";
import { db } from "../server/src/database/db";
import { permissionStore } from "../src/app/data/permissionStore";
import { apiEmployeeProvider } from "../src/data/api/apiEmployeeProvider";
import { userRepository } from "../src/data/repositories/userRepository";
import { karyawanPenggunaAdapter } from "../src/app/data/karyawanPenggunaAdapter";

function startTestServer(): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve) => {
    const app = createApp();
    const server = http.createServer(app);
    server.listen(0, () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      resolve({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

test("Karyawan -> Pengguna Account Provisioning & Sync Suite", async (t) => {
  const { server, baseUrl } = await startTestServer();
  const prevToken = process.env.AUTH_TOKEN;
  const originalFetch = globalThis.fetch;

  // Route default Node API_BASE_URL (http://localhost:3001/api) to ephemeral test server
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const rewritten = rawUrl.replace("http://localhost:3001", baseUrl);
    return originalFetch(rewritten, init);
  }) as typeof fetch;

  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
    });
    assert.strictEqual(loginRes.status, 200);
    const loginBody = (await loginRes.json()) as any;
    const svpToken = loginBody.data.token as string;
    process.env.AUTH_TOKEN = svpToken;

    permissionStore.hydrateSession("administrator", { notify: false });
    await apiEmployeeProvider.initFromApi();
    await (userRepository.getProvider() as any).initFromApi();
    await karyawanPenggunaAdapter.refresh({ target: "all" });

    await t.test("1. Adding valid employee atomically creates Pengguna entry, refreshes cache, and allows login", async () => {
      const countUsersBefore = karyawanPenggunaAdapter.getPengguna().length;
      const countEmpBefore = karyawanPenggunaAdapter.getKaryawan().length;

      const created = await karyawanPenggunaAdapter.addKaryawan({
        nama: "Staff Baru Uji",
        jabatan: "ADMIN",
        email: "staff.baru@birojasa.com",
        wilayah: "Jakarta Timur",
        noHp: "081299998888",
        status: "Aktif",
        jenisKelamin: "Laki-laki",
        alamat: "Jl. Raya Bekasi No. 1",
        gajiPokok: 5500000,
        tanggalBergabung: "2026-11-20",
        tanggalLahir: "1995-08-17",
      });

      assert.strictEqual(created.initialPassword, "17081995");
      assert.strictEqual(karyawanPenggunaAdapter.getKaryawan().length, countEmpBefore + 1);
      assert.strictEqual(karyawanPenggunaAdapter.getPengguna().length, countUsersBefore + 1);

      const penggunaEntry = karyawanPenggunaAdapter
        .getPengguna()
        .find((u) => u.email.toLowerCase() === "staff.baru@birojasa.com");
      assert.ok(penggunaEntry, "New employee must immediately appear in Pengguna list without reload");
      assert.strictEqual(penggunaEntry.employeeId, created.id);
      assert.strictEqual(penggunaEntry.role, "admin");
      assert.strictEqual(penggunaEntry.statusAkun, "Aktif");

      // Verify login works immediately with generated DOB password (DDMMYYYY)
      const staffLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "staff.baru@birojasa.com", password: "17081995" }),
      });
      assert.strictEqual(staffLoginRes.status, 200, "New employee account must be able to log in immediately");
      const staffLoginBody = (await staffLoginRes.json()) as any;
      assert.strictEqual(staffLoginBody.data.user.email, "staff.baru@birojasa.com");
      assert.strictEqual(staffLoginBody.data.user.employeeId, created.id);
    });

    await t.test("2. Invalid employee creation rejects cleanly without leaving ghost records in memory or SQLite", async () => {
      const countEmpBefore = karyawanPenggunaAdapter.getKaryawan().length;
      const countUsersBefore = karyawanPenggunaAdapter.getPengguna().length;

      // Invalid 10-digit NIK
      await assert.rejects(
        () =>
          karyawanPenggunaAdapter.addKaryawan({
            nama: "Gagal NIK",
            jabatan: "ADMIN",
            email: "gagal.nik@birojasa.com",
            wilayah: "Jakarta Timur",
            noHp: "081200000000",
            status: "Aktif",
            jenisKelamin: "Laki-laki",
            alamat: "Jakarta",
            gajiPokok: 5000000,
            tanggalBergabung: "2026-11-20",
            tanggalLahir: "2000-01-01",
            nikKtp: "1234567890",
          }),
        /16 digit/
      );

      // Duplicate email rejected by backend (409 EMAIL_EXISTS)
      await assert.rejects(
        () =>
          karyawanPenggunaAdapter.addKaryawan({
            nama: "Duplikat Email",
            jabatan: "ADMIN",
            email: "staff.baru@birojasa.com",
            wilayah: "Jakarta Timur",
            noHp: "081200000001",
            status: "Aktif",
            jenisKelamin: "Laki-laki",
            alamat: "Jakarta",
            gajiPokok: 5000000,
            tanggalBergabung: "2026-11-20",
            tanggalLahir: "2000-01-01",
          }),
        /sudah terdaftar/
      );

      assert.strictEqual(karyawanPenggunaAdapter.getKaryawan().length, countEmpBefore);
      assert.strictEqual(karyawanPenggunaAdapter.getPengguna().length, countUsersBefore);

      const ghostEmp = db.prepare("SELECT * FROM employees WHERE nama_lengkap = 'Gagal NIK'").get();
      assert.strictEqual(ghostEmp, undefined);
    });

    await t.test("3. MasterDataContent & ManajemenPengguna no longer expose invalid CLILEN role and await mutations", () => {
      const currentDir = path.dirname(fileURLToPath(import.meta.url));
      const masterSrc = fs.readFileSync(
        path.resolve(currentDir, "../src/app/components/MasterDataContent.tsx"),
        "utf8"
      );
      const penggunaSrc = fs.readFileSync(
        path.resolve(currentDir, "../src/app/components/ManajemenPengguna.tsx"),
        "utf8"
      );

      assert.ok(!masterSrc.includes("CLILEN"), "MasterDataContent must not offer invalid CLILEN jabatan");
      assert.ok(!penggunaSrc.includes("CLILEN"), "ManajemenPengguna filter must not contain CLILEN typo");
      assert.ok(masterSrc.includes("await addKaryawan"), "handleAddKaryawan must await backend creation");
      assert.ok(masterSrc.includes("karyawanFormError"), "MasterDataContent must render server validation errors");
    });

    await t.test("4. Tambah Karyawan auto-fills @sun89birojasa.com email from name and removes Gaji Pokok field", () => {
      const currentDir = path.dirname(fileURLToPath(import.meta.url));
      const masterSrc = fs.readFileSync(
        path.resolve(currentDir, "../src/app/components/MasterDataContent.tsx"),
        "utf8"
      );

      const fnMatch = masterSrc.match(
        /export function generateEmployeeEmailFromName\([^)]*\): string \{([\s\S]*?)\n\}/
      );
      assert.ok(fnMatch, "MasterDataContent must export generateEmployeeEmailFromName helper");

      const generateEmployeeEmailFromName = new Function("name", fnMatch[1]) as (name: string) => string;
      assert.equal(generateEmployeeEmailFromName("Budi Santoso"), "budi.santoso@sun89birojasa.com");
      assert.equal(generateEmployeeEmailFromName("  Rizky   Fajar-99! "), "rizky.fajar.99@sun89birojasa.com");
      assert.equal(generateEmployeeEmailFromName("José Ma'ruf"), "jose.ma.ruf@sun89birojasa.com");
      assert.equal(generateEmployeeEmailFromName("   "), "");
      assert.equal(generateEmployeeEmailFromName("!!!"), "");

      assert.ok(masterSrc.includes("isEmailManuallyEdited"), "MasterDataContent must track manual email edits");
      assert.ok(masterSrc.includes("nama@sun89birojasa.com"), "Email field must show @sun89birojasa.com placeholder");
      assert.ok(masterSrc.includes("gajiPokok: 0"), "handleAddKaryawan must preserve backend compatibility with gajiPokok: 0");

      const formStart = masterSrc.indexOf("function KaryawanForm");
      assert.ok(formStart !== -1, "KaryawanForm component must exist");
      const karyawanFormSrc = masterSrc.slice(formStart);
      assert.ok(!karyawanFormSrc.includes("Gaji Pokok"), "KaryawanForm must no longer render Gaji Pokok label");
      assert.ok(!karyawanFormSrc.includes("gajiPokok"), "KaryawanForm must no longer bind gajiPokok input");
      assert.ok(!karyawanFormSrc.includes('placeholder="5000000"'), "KaryawanForm must not contain Gaji Pokok input");
    });
  } finally {
    globalThis.fetch = originalFetch;
    process.env.AUTH_TOKEN = prevToken;
    karyawanPenggunaAdapter.clearSessionData();
    permissionStore.clearSession();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
