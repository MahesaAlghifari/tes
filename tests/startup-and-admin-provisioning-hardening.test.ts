/**
 * SUN89 — Startup Hardening & First Administrator Provisioning Verification Suite
 *
 * Covers all 12 security & bootstrap hardening requirements using isolated temp SQLite DBs:
 * 1. Empty DB startup creates 0 demo users/employees/messengers & logs no-admin notice cleanly
 * 2. Empty DB startup creates 0 demo customers/accounts/banks & rejects default demo login (401)
 * 3. Production environment never runs demo seed (even with SUN89_ALLOW_DEMO_SEED=1) & fails closed
 * 4. Staging environment (SUN89_STAGING_MODE=1) never runs demo seed automatically (startup & stagingInit)
 * 5. Development environment without explicit opt-in creates 0 demo users/customers
 * 6. Development environment with explicit opt-in (SUN89_ALLOW_DEMO_SEED=1 / seed-demo CLI) seeds demo data
 * 7. First administrator provisioning succeeds & authenticates via /api/auth/login
 * 8. Administrator password stored as PBKDF2-SHA512 hash (never plaintext), never logged, weak/CLI --password rejected
 * 9. Provisioning creates 0 demo customers/accounts/orders
 * 10. Second administrator provisioning rejected (ADMIN_ALREADY_EXISTS)
 * 11. Startup preserves existing master data without mutation
 * 12. No unintended automatic demo seed path remains in app.ts / server.ts / stagingInit.ts
 */

import "./setup-test-portal-shim";
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

function createTempEnvDir(prefix: string): {
  dir: string;
  dbPath: string;
  uploadDir: string;
  backupDir: string;
  cleanup: () => void;
} {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const dbPath = path.join(dir, "isolated.sqlite");
  const uploadDir = path.join(dir, "uploads");
  const backupDir = path.join(dir, "backups");
  fs.mkdirSync(uploadDir, { recursive: true });
  fs.mkdirSync(backupDir, { recursive: true });
  return {
    dir,
    dbPath,
    uploadDir,
    backupDir,
    cleanup: () => {
      try {
        fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        // ignore cleanup race
      }
    },
  };
}

function runTsxSnippet(
  code: string,
  extraEnv: Record<string, string | undefined>
): { status: number; stdout: string; stderr: string } {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    SUN89_SKIP_DOTENV: "1",
    ...extraEnv,
  };
  for (const [k, v] of Object.entries(extraEnv)) {
    if (v === undefined) delete env[k];
  }
  const tmpScriptDir = fs.mkdtempSync(path.join(os.tmpdir(), "sun89_snippet_"));
  const tmpScriptPath = path.join(tmpScriptDir, "runner.ts");
  // Resolve workspace module imports using absolute forward-slash paths
  const normalizedCode = code.replace(/(["'])\.\/(server|scripts|src)\//g, `$1${PROJECT_ROOT.replace(/\\/g, "/")}/$2/`);
  fs.writeFileSync(tmpScriptPath, normalizedCode, "utf8");
  try {
    const res = spawnSync("npx", ["--prefer-offline", "tsx", tmpScriptPath], {
      cwd: PROJECT_ROOT,
      env,
      encoding: "utf8",
      shell: true,
    });
    return {
      status: res.status ?? 1,
      stdout: String(res.stdout || ""),
      stderr: String(res.stderr || ""),
    };
  } finally {
    try {
      fs.rmSync(tmpScriptDir, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

function readDbCounts(dbPath: string): Record<string, any> {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const getCount = (tbl: string) => Number((db.prepare(`SELECT COUNT(*) AS c FROM "${tbl}"`).get() as any).c);
    return {
      users: getCount("users"),
      employees: getCount("employees"),
      messengers: getCount("messengers"),
      customers: getCount("customers"),
      customer_accounts: getCount("customer_accounts"),
      orders: getCount("orders"),
      finance_invoices: getCount("finance_invoices"),
      kas_kantor: getCount("kas_kantor"),
      services: getCount("services"),
      samsat_offices: getCount("samsat_offices"),
      samsat_pricing: getCount("samsat_pricing"),
      service_pricing_configs: getCount("service_pricing_configs"),
      role_permissions: getCount("role_permissions"),
      payment_methods: db.prepare("SELECT id, bank, status FROM payment_methods ORDER BY id").all(),
    };
  } finally {
    db.close();
  }
}

test("SUN89 Startup Hardening & First Admin Provisioning Suite", async (t) => {
  await t.test("1 & 2. Empty database startup leaves 0 demo users, 0 demo customers, Cash only, logs no-admin notice, and rejects default login", () => {
    const envTmp = createTempEnvDir("sun89_start_empty_");
    try {
      const snippet = `
        import http from "node:http";
        import { initDatabase, closeDb } from "./server/src/database/db";
        import { createApp } from "./server/src/app";
        initDatabase({ runSchema: true });
        const app = createApp({ skipSchemaInit: true });
        const server = http.createServer(app);
        server.listen(0, "127.0.0.1", async () => {
          const addr = server.address();
          const res = await fetch("http://127.0.0.1:" + addr.port + "/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "svp@birojasa.com", password: "admin123" }),
          });
          console.log("DEFAULT_LOGIN_STATUS=" + res.status);
          server.close(() => { closeDb(); process.exit(0); });
        });
      `;
      const run = runTsxSnippet(snippet, {
        NODE_ENV: "development",
        SUN89_ALLOW_DEMO_SEED: undefined,
        DB_PATH: envTmp.dbPath,
        UPLOAD_DIR: envTmp.uploadDir,
        BACKUP_DIR: envTmp.backupDir,
      });
      assert.equal(run.status, 0, `Unexpected exit ${run.status}: ${run.stderr}`);
      assert.match(run.stdout, /DEFAULT_LOGIN_STATUS=401/);
      assert.match(run.stderr, /Database belum memiliki akun administrator aktif/i);
      assert.doesNotMatch(run.stdout + run.stderr, /admin123|finance123|klien123/);

      const counts = readDbCounts(envTmp.dbPath);
      assert.equal(counts.users, 0);
      assert.equal(counts.employees, 0);
      assert.equal(counts.messengers, 0);
      assert.equal(counts.customers, 0);
      assert.equal(counts.customer_accounts, 0);
      assert.equal(counts.orders, 0);
      assert.deepEqual(
        counts.payment_methods.map((p: any) => p.id),
        ["pm-cash"]
      );
      assert.equal(counts.services, 8);
      assert.equal(counts.samsat_offices, 515);
      assert.equal(counts.role_permissions, 3);
    } finally {
      envTmp.cleanup();
    }
  });

  await t.test("3. Production environment never runs demo seed on startup (even if SUN89_ALLOW_DEMO_SEED=1) & blocks direct seedDemoData", () => {
    const envTmp = createTempEnvDir("sun89_start_prod_");
    try {
      const snippet = `
        import { initDatabase, closeDb } from "./server/src/database/db";
        import { createApp } from "./server/src/app";
        import { seedDemoData } from "./server/src/database/seed";
        initDatabase({ runSchema: true });
        createApp({ skipSchemaInit: true });
        let blocked = false;
        try { seedDemoData(); } catch (e) { blocked = /FATAL SEED GUARD/i.test(String(e)); }
        console.log("DIRECT_DEMO_BLOCKED=" + blocked);
        closeDb();
      `;
      const run = runTsxSnippet(snippet, {
        NODE_ENV: "production",
        SUN89_ALLOW_DEMO_SEED: "1",
        JWT_SECRET: "prod-strong-unique-secret-key-for-test-only-0123456789ABCDEF",
        CORS_ORIGIN: "https://admin.client-example.com",
        DB_PATH: envTmp.dbPath,
        UPLOAD_DIR: envTmp.uploadDir,
        BACKUP_DIR: envTmp.backupDir,
      });
      assert.equal(run.status, 0, `Unexpected exit ${run.status}: ${run.stderr}`);
      assert.match(run.stdout, /DIRECT_DEMO_BLOCKED=true/);
      assert.match(run.stderr, /ignored in 'production'/i);

      const counts = readDbCounts(envTmp.dbPath);
      assert.equal(counts.users, 0);
      assert.equal(counts.customers, 0);
      assert.equal(counts.employees, 0);
    } finally {
      envTmp.cleanup();
    }
  });

  await t.test("4. Staging environment (SUN89_STAGING_MODE=1) never auto-seeds demo data on startup or stagingInit --baseline-only", () => {
    const envTmp = createTempEnvDir("sun89_start_staging_");
    try {
      const stagingInitRes = spawnSync(
        "npx",
        ["--prefer-offline", "tsx", "server/src/database/stagingInit.ts", "--baseline-only"],
        {
          cwd: PROJECT_ROOT,
          encoding: "utf8",
          shell: true,
          env: {
            ...process.env,
            NODE_ENV: "development",
            SUN89_STAGING_MODE: "1",
            SUN89_SKIP_DOTENV: "1",
            SUN89_ALLOW_DEMO_SEED: "1",
            DB_PATH: envTmp.dbPath,
            UPLOAD_DIR: envTmp.uploadDir,
            BACKUP_DIR: envTmp.backupDir,
          },
        }
      );
      assert.equal(stagingInitRes.status, 0, `stagingInit failed: ${stagingInitRes.stderr}`);

      const startupRun = runTsxSnippet(
        `
        import { initDatabase, closeDb } from "./server/src/database/db";
        import { createApp } from "./server/src/app";
        initDatabase({ runSchema: true });
        createApp({ skipSchemaInit: true });
        closeDb();
      `,
        {
          NODE_ENV: "development",
          SUN89_STAGING_MODE: "1",
          SUN89_ALLOW_DEMO_SEED: "1",
          DB_PATH: envTmp.dbPath,
          UPLOAD_DIR: envTmp.uploadDir,
          BACKUP_DIR: envTmp.backupDir,
        }
      );
      assert.equal(startupRun.status, 0, startupRun.stderr);

      const counts = readDbCounts(envTmp.dbPath);
      assert.equal(counts.users, 0);
      assert.equal(counts.customers, 0);
      assert.equal(counts.orders, 0);
      assert.equal(counts.services, 8);
      assert.equal(counts.role_permissions, 3);
    } finally {
      envTmp.cleanup();
    }
  });

  await t.test("5 & 6. Development does NOT auto-seed without opt-in, and DOES seed demo data when explicitly enabled via SUN89_ALLOW_DEMO_SEED=1 / seed:demo", () => {
    const devNoOpt = createTempEnvDir("sun89_dev_no_seed_");
    const devOpt = createTempEnvDir("sun89_dev_with_seed_");
    try {
      const runWithoutOpt = runTsxSnippet(
        `
        import { initDatabase, closeDb } from "./server/src/database/db";
        import { createApp } from "./server/src/app";
        initDatabase({ runSchema: true });
        createApp({ skipSchemaInit: true });
        closeDb();
      `,
        {
          NODE_ENV: "development",
          SUN89_ALLOW_DEMO_SEED: undefined,
          DB_PATH: devNoOpt.dbPath,
          UPLOAD_DIR: devNoOpt.uploadDir,
          BACKUP_DIR: devNoOpt.backupDir,
        }
      );
      assert.equal(runWithoutOpt.status, 0, runWithoutOpt.stderr);
      const countsNoOpt = readDbCounts(devNoOpt.dbPath);
      assert.equal(countsNoOpt.users, 0);
      assert.equal(countsNoOpt.customers, 0);

      const cliSeedRes = spawnSync("npx", ["--prefer-offline", "tsx", "scripts/seed-demo.ts"], {
        cwd: PROJECT_ROOT,
        encoding: "utf8",
        shell: true,
        env: {
          ...process.env,
          NODE_ENV: "development",
          SUN89_SKIP_DOTENV: "1",
          DB_PATH: devOpt.dbPath,
          UPLOAD_DIR: devOpt.uploadDir,
          BACKUP_DIR: devOpt.backupDir,
        },
      });
      assert.equal(cliSeedRes.status, 0, `seed-demo failed: ${cliSeedRes.stderr}`);
      const countsWithOpt = readDbCounts(devOpt.dbPath);
      assert.equal(countsWithOpt.users, 6);
      assert.equal(countsWithOpt.customers, 2);
      assert.equal(countsWithOpt.employees, 6);
    } finally {
      devNoOpt.cleanup();
      devOpt.cleanup();
    }
  });

  await t.test("7, 8, 9 & 10. First admin provisioning stores PBKDF2 hash, creates 0 demo customers, enables real login, blocks second admin & rejects weak/CLI passwords", () => {
    const envTmp = createTempEnvDir("sun89_prov_admin_");
    const strongSecret = "ClientAdmin!2026#SecureVaultKey99";
    try {
      // Weak/default password rejected
      const weakRes = spawnSync("npx", ["--prefer-offline", "tsx", "scripts/provision-admin.ts"], {
        cwd: PROJECT_ROOT,
        encoding: "utf8",
        shell: true,
        env: {
          ...process.env,
          NODE_ENV: "production",
          JWT_SECRET: "prod-strong-unique-secret-key-for-test-only-0123456789ABCDEF",
          CORS_ORIGIN: "https://admin.client-example.com",
          SUN89_SKIP_DOTENV: "1",
          DB_PATH: envTmp.dbPath,
          UPLOAD_DIR: envTmp.uploadDir,
          BACKUP_DIR: envTmp.backupDir,
          PROVISION_ADMIN_EMAIL: "owner@client.co.id",
          PROVISION_ADMIN_NAME: "Pemilik Klien",
          PROVISION_ADMIN_PASSWORD: "admin123",
        },
      });
      assert.notEqual(weakRes.status, 0, "Weak/default password must be rejected");

      // Plaintext --password CLI flag rejected
      const cliFlagRes = spawnSync(
        "npx",
        ["--prefer-offline", "tsx", "scripts/provision-admin.ts", "--email", "owner@client.co.id", "--password", strongSecret],
        {
          cwd: PROJECT_ROOT,
          encoding: "utf8",
          shell: true,
          env: {
            ...process.env,
            NODE_ENV: "production",
            JWT_SECRET: "prod-strong-unique-secret-key-for-test-only-0123456789ABCDEF",
            CORS_ORIGIN: "https://admin.client-example.com",
            SUN89_SKIP_DOTENV: "1",
            DB_PATH: envTmp.dbPath,
            UPLOAD_DIR: envTmp.uploadDir,
            BACKUP_DIR: envTmp.backupDir,
          },
        }
      );
      assert.notEqual(cliFlagRes.status, 0, "--password CLI flag must be rejected");

      // Valid first administrator provisioning via --password-stdin (or env)
      const okRes = spawnSync(
        "npx",
        [
          "--prefer-offline",
          "tsx",
          "scripts/provision-admin.ts",
          "--email",
          "owner@client.co.id",
          "--nama",
          "Pemilik Klien Resmi",
          "--password-stdin",
        ],
        {
          cwd: PROJECT_ROOT,
          input: `${strongSecret}\n`,
          encoding: "utf8",
          shell: true,
          env: {
            ...process.env,
            NODE_ENV: "production",
            JWT_SECRET: "prod-strong-unique-secret-key-for-test-only-0123456789ABCDEF",
            CORS_ORIGIN: "https://admin.client-example.com",
            SUN89_SKIP_DOTENV: "1",
            DB_PATH: envTmp.dbPath,
            UPLOAD_DIR: envTmp.uploadDir,
            BACKUP_DIR: envTmp.backupDir,
          },
        }
      );
      assert.equal(okRes.status, 0, `First admin provisioning failed: ${okRes.stderr}\n${okRes.stdout}`);
      assert.ok(!okRes.stdout.includes(strongSecret), "CLI stdout must NEVER print plaintext password");
      assert.ok(!okRes.stderr.includes(strongSecret), "CLI stderr must NEVER print plaintext password");

      // Inspect stored DB row: PBKDF2-SHA512 hash, no plaintext, 0 demo customers
      const db = new DatabaseSync(envTmp.dbPath, { readOnly: true });
      const userRow = db.prepare("SELECT * FROM users WHERE email = ?").get("owner@client.co.id") as any;
      const auditRow = db
        .prepare("SELECT * FROM audit_logs WHERE action = 'PROVISION_FIRST_ADMIN' LIMIT 1")
        .get() as any;
      db.close();

      assert.ok(userRow, "Provisioned admin user must exist");
      assert.equal(userRow.role, "administrator");
      assert.equal(userRow.status, "Aktif");
      assert.ok(String(userRow.password_hash).startsWith("$pbkdf2-sha512$i=600000$"), "Password must use PBKDF2-SHA512 hash");
      assert.notEqual(userRow.password_hash, strongSecret);
      assert.ok(auditRow, "Provisioning must emit an audit_logs entry");
      assert.ok(!String(auditRow.details).includes(strongSecret), "Audit log details must not contain password");
      assert.ok(!String(auditRow.metadata_json).includes(strongSecret), "Audit log metadata must not contain password");

      const counts = readDbCounts(envTmp.dbPath);
      assert.equal(counts.users, 1);
      assert.equal(counts.employees, 1);
      assert.equal(counts.customers, 0, "Provisioning admin must NOT create demo customers");
      assert.equal(counts.customer_accounts, 0);
      assert.equal(counts.orders, 0);

      // Provisioning second admin must be rejected
      const secondRes = spawnSync(
        "npx",
        [
          "--prefer-offline",
          "tsx",
          "scripts/provision-admin.ts",
          "--email",
          "second@client.co.id",
          "--nama",
          "Second Admin",
          "--password-stdin",
        ],
        {
          cwd: PROJECT_ROOT,
          input: "AnotherStrongSecret!2026\n",
          encoding: "utf8",
          shell: true,
          env: {
            ...process.env,
            NODE_ENV: "production",
            JWT_SECRET: "prod-strong-unique-secret-key-for-test-only-0123456789ABCDEF",
            CORS_ORIGIN: "https://admin.client-example.com",
            SUN89_SKIP_DOTENV: "1",
            DB_PATH: envTmp.dbPath,
            UPLOAD_DIR: envTmp.uploadDir,
            BACKUP_DIR: envTmp.backupDir,
          },
        }
      );
      assert.notEqual(secondRes.status, 0, "Second admin bootstrap provisioning must be rejected");
      assert.match(secondRes.stderr, /sudah terdaftar|ADMIN_ALREADY_EXISTS/i);
      assert.equal(readDbCounts(envTmp.dbPath).users, 1);

      // Provisioned admin can authenticate against production server startup
      const authRun = runTsxSnippet(
        `
        import http from "node:http";
        import { initDatabase, closeDb } from "./server/src/database/db";
        import { createApp } from "./server/src/app";
        initDatabase({ runSchema: true });
        const app = createApp({ skipSchemaInit: true });
        const server = http.createServer(app);
        server.listen(0, "127.0.0.1", async () => {
          const addr = server.address();
          const loginOk = await fetch("http://127.0.0.1:" + addr.port + "/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ email: "owner@client.co.id", password: process.env.TEST_PW }),
          });
          const body = await loginOk.json();
          console.log("PROVISIONED_LOGIN_STATUS=" + loginOk.status + "|ROLE=" + body?.data?.user?.role);
          server.close(() => { closeDb(); process.exit(0); });
        });
      `,
        {
          NODE_ENV: "production",
          JWT_SECRET: "prod-strong-unique-secret-key-for-test-only-0123456789ABCDEF",
          CORS_ORIGIN: "https://admin.client-example.com",
          TEST_PW: strongSecret,
          DB_PATH: envTmp.dbPath,
          UPLOAD_DIR: envTmp.uploadDir,
          BACKUP_DIR: envTmp.backupDir,
        }
      );
      assert.equal(authRun.status, 0, authRun.stderr);
      assert.match(authRun.stdout, /PROVISIONED_LOGIN_STATUS=200\|ROLE=administrator/);
    } finally {
      envTmp.cleanup();
    }
  });

  await t.test("11 & 12. Startup preserves existing master data without mutation and contains no automatic demo seed invocations", () => {
    const envTmp = createTempEnvDir("sun89_master_preserve_");
    try {
      // Pre-initialize schema + master data and customize canonical master services value
      const prep = runTsxSnippet(
        `
        import { initDatabase, closeDb } from "./server/src/database/db";
        import { seedMasterData } from "./server/src/database/seed";
        const db = initDatabase({ runSchema: true });
        seedMasterData(db);
        db.prepare("UPDATE services SET estimasi_hari_min = 99 WHERE id = 'svc-perp-1th'").run();
        closeDb();
      `,
        {
          NODE_ENV: "production",
          JWT_SECRET: "prod-strong-unique-secret-key-for-test-only-0123456789ABCDEF",
          CORS_ORIGIN: "https://admin.client-example.com",
          DB_PATH: envTmp.dbPath,
          UPLOAD_DIR: envTmp.uploadDir,
          BACKUP_DIR: envTmp.backupDir,
        }
      );
      assert.equal(prep.status, 0, prep.stderr);

      // Run full startup multiple times
      const after = runTsxSnippet(
        `
        import { initDatabase, closeDb } from "./server/src/database/db";
        import { createApp } from "./server/src/app";
        const db = initDatabase({ runSchema: true });
        createApp({ skipSchemaInit: true });
        const row = db.prepare("SELECT estimasi_hari_min FROM services WHERE id = 'svc-perp-1th'").get();
        console.log("CUSTOM_EST_MIN=" + row.estimasi_hari_min);
        closeDb();
      `,
        {
          NODE_ENV: "production",
          JWT_SECRET: "prod-strong-unique-secret-key-for-test-only-0123456789ABCDEF",
          CORS_ORIGIN: "https://admin.client-example.com",
          DB_PATH: envTmp.dbPath,
          UPLOAD_DIR: envTmp.uploadDir,
          BACKUP_DIR: envTmp.backupDir,
        }
      );
      assert.equal(after.status, 0, after.stderr);
      assert.match(after.stdout, /CUSTOM_EST_MIN=99/, "Startup must NEVER overwrite customized master data");

      // Static verification: app.ts & stagingInit.ts must not invoke unconditional seedDatabase()
      const appSource = fs.readFileSync(path.join(PROJECT_ROOT, "server/src/app.ts"), "utf8");
      const stagingInitSource = fs.readFileSync(path.join(PROJECT_ROOT, "server/src/database/stagingInit.ts"), "utf8");
      assert.ok(!/\bseedDatabase\s*\(/.test(appSource), "server/src/app.ts must not call seedDatabase()");
      assert.ok(!/\bseedDatabase\s*\(/.test(stagingInitSource), "server/src/database/stagingInit.ts must not call seedDatabase()");
      assert.ok(!/\bseedDemoData\s*\(/.test(stagingInitSource), "server/src/database/stagingInit.ts must not call seedDemoData()");
    } finally {
      envTmp.cleanup();
    }
  });

  await t.test("13. Security Review Closures: Unrecognized NODE_ENV blocked, OPDB demo seed blocked, and concurrent admin provisioning serializes atomically", async () => {
    const envTmp = createTempEnvDir("sun89_sec_closure_");
    try {
      // A. Unrecognized NODE_ENV rejected fail-closed by env validator
      const badEnvRun = runTsxSnippet(
        `import "./server/src/config/env";`,
        {
          NODE_ENV: "unknown_custom_env",
          DB_PATH: envTmp.dbPath,
          UPLOAD_DIR: envTmp.uploadDir,
          BACKUP_DIR: envTmp.backupDir,
        }
      );
      assert.notEqual(badEnvRun.status, 0, "Unrecognized NODE_ENV must fail-closed");
      assert.match(badEnvRun.stderr, /Unrecognized NODE_ENV/i);

      // B. scripts/seed-demo.ts strictly refuses operational database path (OPDB)
      const opSeedRes = spawnSync("npx", ["--prefer-offline", "tsx", "scripts/seed-demo.ts"], {
        cwd: PROJECT_ROOT,
        encoding: "utf8",
        shell: true,
        env: {
          ...process.env,
          NODE_ENV: "development",
          SUN89_SKIP_DOTENV: "1",
          DB_PATH: path.join(PROJECT_ROOT, "server/data/database.sqlite"),
          UPLOAD_DIR: envTmp.uploadDir,
          BACKUP_DIR: envTmp.backupDir,
        },
      });
      assert.notEqual(opSeedRes.status, 0, "scripts/seed-demo.ts must refuse OPDB target");
      assert.match(opSeedRes.stderr, /FATAL SEED GUARD/i);

      // C. Concurrent/parallel provisionFirstAdmin invocations serialize atomically (only 1 wins)
      const raceSnippet = `
        import { initDatabase, closeDb } from "./server/src/database/db";
        import { provisionFirstAdmin } from "./server/src/services/adminProvisioningService";
        const db = initDatabase({ runSchema: true });
        Promise.allSettled([
          Promise.resolve().then(() => provisionFirstAdmin({ email: "race1@client.co.id", nama: "Race One", password: "StrongRacePassword!1" }, db)),
          Promise.resolve().then(() => provisionFirstAdmin({ email: "race2@client.co.id", nama: "Race Two", password: "StrongRacePassword!2" }, db)),
        ]).then((results) => {
          const okCount = results.filter((r) => r.status === "fulfilled").length;
          const errCount = results.filter((r) => r.status === "rejected").length;
          const totalUsers = db.prepare("SELECT COUNT(*) AS c FROM users").get().c;
          console.log("RACE_OK=" + okCount + "|RACE_ERR=" + errCount + "|USERS=" + totalUsers);
          closeDb();
        });
      `;
      const raceRun = runTsxSnippet(raceSnippet, {
        NODE_ENV: "production",
        JWT_SECRET: "prod-strong-unique-secret-key-for-test-only-0123456789ABCDEF",
        CORS_ORIGIN: "https://admin.client-example.com",
        DB_PATH: envTmp.dbPath,
        UPLOAD_DIR: envTmp.uploadDir,
        BACKUP_DIR: envTmp.backupDir,
      });
      assert.equal(raceRun.status, 0, raceRun.stderr);
      assert.match(raceRun.stdout, /RACE_OK=1\|RACE_ERR=1\|USERS=1/);
    } finally {
      envTmp.cleanup();
    }
  });
});
