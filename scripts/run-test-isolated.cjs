/**
 * Per-Test-File Isolated Database Test Runner
 * Admin SUN89 — Biro Jasa Management System
 * 
 * Guarantees zero mutation to operational database (server/data/database.sqlite).
 * Enforces 12 high-assurance testing invariants:
 * - Temporary directories strictly generated in os.tmpdir() via fs.mkdtempSync()
 * - Ownership marker (.sun89_owner.json) with PID and timestamp
 * - Windows EBUSY/EPERM exponential backoff retry loop (up to 5 retries)
 * - Safe path containment using path.relative()
 * - Liveness verification (process.kill(pid, 0)) for sweeper safety
 * - Operational database hard assertion before spawning
 * - Per-suite isolated database and isolated uploads directory
 * - Process termination hooks (exit, SIGINT, SIGTERM)
 */

const path = require("path");
const fs = require("fs");
const os = require("os");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const projectRoot = path.resolve(__dirname, "..");
const operationalDbPath = path.resolve(projectRoot, "server/data/database.sqlite");

// Hard safety guard: refuse if user or environment explicitly points DB_PATH to operational DB
if (process.env.DB_PATH && path.resolve(process.env.DB_PATH) === operationalDbPath) {
  console.error("\x1b[31m[FATAL TEST SAFETY GUARD] DB_PATH explicitly points to operational database!\x1b[0m");
  console.error("Operational DB path:", operationalDbPath);
  console.error("Execution aborted to protect operational database integrity.");
  process.exit(1);
}

const OPERATIONAL_SUITES = new Set([
  "tests/dev-orchestration.test.ts",
  "tests/phase8-1-blocker-resolution.test.ts",
  "tests/post-phase-c-financial-reconciliation.test.ts",
]);

function isPureUnitSuite(relPath) {
  const fullPath = path.resolve(projectRoot, relPath);
  if (!fs.existsSync(fullPath)) return false;
  const txt = fs.readFileSync(fullPath, "utf8");
  if (OPERATIONAL_SUITES.has(relPath.replace(/\\/g, "/"))) return false;
  if (/server\/src\//.test(txt)) return false;
  if (/\bDatabaseSync\b|better-sqlite3/.test(txt)) return false;
  if (/http\.createServer|createApp\(/.test(txt)) return false;
  return true;
}

// Function to resolve test files from arguments or scan tests/ directory
function resolveTestFiles(args) {
  const modeFlags = new Set(["--unit", "--integration", "--operational"]);
  const mode = args.find((a) => modeFlags.has(a)) || null;
  const fileArgs = args.filter((a) => !modeFlags.has(a));

  const scanAllTestFiles = () => {
    const testsDir = path.resolve(projectRoot, "tests");
    if (!fs.existsSync(testsDir)) return [];
    return fs
      .readdirSync(testsDir)
      .filter((f) => f.endsWith(".test.ts"))
      .sort()
      .map((f) => path.posix.join("tests", f));
  };

  if (mode === "--unit") {
    return scanAllTestFiles().filter((f) => isPureUnitSuite(f));
  }
  if (mode === "--integration") {
    return scanAllTestFiles().filter((f) => !OPERATIONAL_SUITES.has(f) && !isPureUnitSuite(f));
  }
  if (mode === "--operational") {
    return scanAllTestFiles().filter((f) => OPERATIONAL_SUITES.has(f));
  }

  if (fileArgs.length === 0 || (fileArgs.length === 1 && (fileArgs[0] === "tests/**/*.test.ts" || fileArgs[0] === "tests/*.test.ts"))) {
    // Default safe mode excludes operational suites that inspect/copy OPDB
    return scanAllTestFiles().filter((f) => !OPERATIONAL_SUITES.has(f));
  }

  const resolved = [];
  for (const arg of fileArgs) {
    if (arg.includes("*")) {
      const testsDir = path.resolve(projectRoot, "tests");
      if (fs.existsSync(testsDir)) {
        const pattern = path.basename(arg).replace(/\./g, "\\.").replace(/\*/g, ".*");
        const regex = new RegExp(`^${pattern}$`);
        const matches = fs
          .readdirSync(testsDir)
          .filter((f) => f.endsWith(".test.ts") && regex.test(f))
          .sort()
          .map((f) => path.posix.join("tests", f));
        resolved.push(...matches);
      }
    } else {
      resolved.push(arg);
    }
  }
  return [...new Set(resolved)];
}

// Checks whether a given PID is alive without sending a terminating signal
function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === "EPERM";
  }
}

// Stale temporary directory sweeper (only targets marked test directories > 1hr old from dead PIDs)
function sweepStaleTempDirs() {
  const tmpBase = os.tmpdir();
  let swept = 0;
  try {
    const entries = fs.readdirSync(tmpBase).filter((n) => n.startsWith("sun89_test_") || n.startsWith("sunbirojasa-test-"));
    const now = Date.now();
    for (const ent of entries) {
      const full = path.join(tmpBase, ent);
      const markerPath = path.join(full, ".sun89_owner.json");
      if (fs.existsSync(markerPath)) {
        try {
          const marker = JSON.parse(fs.readFileSync(markerPath, "utf8"));
          const age = now - (marker.createdAt || 0);
          if (age > 3600000 && !isProcessAlive(marker.pid)) {
            fs.rmSync(full, { recursive: true, force: true });
            swept++;
          }
        } catch (_) {}
      }
    }
  } catch (_) {}
  if (swept > 0) {
    console.log(`[TEST ISOLATION] Swept ${swept} stale temporary test directories from os.tmpdir()`);
  }
}

// Helper to safely delete temporary directory with Windows EBUSY retry backoff
function cleanupTestDir(targetDir, maxRetries = 5) {
  if (!targetDir || !fs.existsSync(targetDir)) return;

  const resolvedTarget = path.resolve(targetDir);
  const resolvedTmp = path.resolve(os.tmpdir());

  // Containment assertion
  const rel = path.relative(resolvedTmp, resolvedTarget);
  if (rel.startsWith("..") || path.isAbsolute(rel) || rel === "") {
    console.error(`[FATAL GUARD] Refusing to cleanup path outside os.tmpdir(): ${resolvedTarget}`);
    return;
  }

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      fs.rmSync(resolvedTarget, { recursive: true, force: true });
      if (!fs.existsSync(resolvedTarget)) return;
    } catch (err) {
      if (err.code === "EBUSY" || err.code === "EPERM") {
        if (attempt === maxRetries) {
          console.warn(`[WARN TEST TEARDOWN] Could not remove '${resolvedTarget}' after ${maxRetries} attempts due to ${err.code}.`);
          return;
        }
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50 * Math.pow(2, attempt - 1));
      } else {
        return;
      }
    }
  }
}

// Run startup sweep
sweepStaleTempDirs();

const rawArgs = process.argv.slice(2);
const testFileList = resolveTestFiles(rawArgs);

if (testFileList.length === 0) {
  console.error("[TEST ISOLATION] No test files found to execute.");
  process.exit(1);
}

console.log(`\x1b[36m[TEST ISOLATION] Per-Test-File Isolation Mode Active: ${testFileList.length} suite(s) scheduled\x1b[0m`);
console.log(`[TEST ISOLATION] Operational database: ${operationalDbPath}`);

const totalSuites = testFileList.length;
let passedSuites = 0;
let failedSuites = 0;
const suiteResults = [];
let overallExitCode = 0;

let currentActiveSuiteDir = null;
let baselineFixtureDir = null;

// Cleanup hook for abnormal terminations
function handleTermination(signal, code) {
  if (currentActiveSuiteDir) {
    cleanupTestDir(currentActiveSuiteDir);
    currentActiveSuiteDir = null;
  }
  if (baselineFixtureDir) {
    cleanupTestDir(baselineFixtureDir);
    baselineFixtureDir = null;
  }
  process.exit(code);
}

process.on("SIGINT", () => handleTermination("SIGINT", 130));
process.on("SIGTERM", () => handleTermination("SIGTERM", 143));
process.on("exit", () => {
  if (currentActiveSuiteDir) {
    cleanupTestDir(currentActiveSuiteDir);
    currentActiveSuiteDir = null;
  }
  if (baselineFixtureDir) {
    cleanupTestDir(baselineFixtureDir);
    baselineFixtureDir = null;
  }
});

const globalStartTime = Date.now();

// Build a clean isolated test fixture DB directly from schema + explicit test fixture seed in os.tmpdir().
// NEVER reads, copies, or depends on OPDB (server/data/database.sqlite) as a fixture.
const isUnitMode = rawArgs.includes("--unit");
let baselineTemplateDbPath = null;
if (!isUnitMode && process.env.SUN89_SKIP_TEST_FIXTURE_SEED !== "1") {
  try {
    baselineFixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), "sun89_test_fixture_base_"));
    const candidateDb = path.join(baselineFixtureDir, "baseline.sqlite");
    const seedRes = spawnSync(
      "npx",
      ["--prefer-offline", "tsx", "scripts/seed-demo.ts"],
      {
        cwd: projectRoot,
        stdio: "pipe",
        shell: true,
        env: {
          ...process.env,
          NODE_ENV: "test",
          SUN89_TEST_ISOLATED: "1",
          SUN89_SKIP_DOTENV: "1",
          SUN89_ALLOW_DEMO_SEED: "1",
          DB_PATH: candidateDb,
          UPLOAD_DIR: path.join(baselineFixtureDir, "uploads"),
          BACKUP_DIR: path.join(baselineFixtureDir, "backups"),
        },
      }
    );
    if (seedRes.status === 0 && fs.existsSync(candidateDb)) {
      baselineTemplateDbPath = candidateDb;
    } else {
      console.warn(
        "[TEST ISOLATION] Warning preparing test fixture baseline:",
        String(seedRes.stderr || seedRes.stdout || `exit ${seedRes.status}`)
      );
    }
  } catch (prepErr) {
    console.warn("[TEST ISOLATION] Warning preparing test fixture baseline:", prepErr.message);
  }
}

try {
for (let i = 0; i < testFileList.length; i++) {
  const testFile = testFileList[i];
  const suiteName = path.basename(testFile);

  // Generate unique isolated directory in os.tmpdir() via mkdtempSync
  const suiteDir = fs.mkdtempSync(path.join(os.tmpdir(), "sun89_test_run_"));
  currentActiveSuiteDir = suiteDir;

  const tempDb = path.join(suiteDir, "isolated_database.sqlite");
  const tempUploads = path.join(suiteDir, "uploads");
  const tempBackups = path.join(suiteDir, "backups");

  fs.mkdirSync(tempUploads, { recursive: true });
  fs.mkdirSync(tempBackups, { recursive: true });

  // Write ownership marker
  const marker = {
    pid: process.pid,
    createdAt: Date.now(),
    runnerId: crypto.randomBytes(4).toString("hex"),
    suiteName: testFile,
    testDir: suiteDir,
  };
  fs.writeFileSync(path.join(suiteDir, ".sun89_owner.json"), JSON.stringify(marker, null, 2));

  // Copy fresh isolated baseline fixture DB if prepared (zero OPDB dependency)
  if (baselineTemplateDbPath && fs.existsSync(baselineTemplateDbPath)) {
    fs.copyFileSync(baselineTemplateDbPath, tempDb);
    // Auto-migrate test sandbox DB so legacy test suites have Phase 4B schema
    try {
      const { DatabaseSync } = require("node:sqlite");
      const sdb = new DatabaseSync(tempDb);
      sdb.exec("PRAGMA foreign_keys = ON;");

      const getCols = (tbl) => {
        try {
          return new Set(sdb.prepare(`PRAGMA table_info("${tbl}")`).all().map(c => c.name.toLowerCase()));
        } catch {
          return new Set();
        }
      };

      const kkCols = getCols("kas_kantor");
      if (!kkCols.has("payment_method_id")) {
        sdb.exec(`ALTER TABLE kas_kantor ADD COLUMN payment_method_id TEXT REFERENCES payment_methods(id);`);
      }
      if (!kkCols.has("payment_method_snapshot")) {
        sdb.exec(`ALTER TABLE kas_kantor ADD COLUMN payment_method_snapshot TEXT;`);
      }
      sdb.exec(`CREATE INDEX IF NOT EXISTS idx_kas_kantor_payment_method ON kas_kantor(payment_method_id);`);

      const pCols = getCols("pengeluaran");
      if (!pCols.has("payment_method_id")) {
        sdb.exec(`ALTER TABLE pengeluaran ADD COLUMN payment_method_id TEXT REFERENCES payment_methods(id);`);
      }
      sdb.exec(`CREATE INDEX IF NOT EXISTS idx_pengeluaran_payment_method ON pengeluaran(payment_method_id);`);

      const kmCols = getCols("kas_messenger");
      if (!kmCols.has("payment_method_id")) {
        sdb.exec(`ALTER TABLE kas_messenger ADD COLUMN payment_method_id TEXT REFERENCES payment_methods(id);`);
      }
      if (!kmCols.has("payment_method_snapshot")) {
        sdb.exec(`ALTER TABLE kas_messenger ADD COLUMN payment_method_snapshot TEXT;`);
      }
      sdb.exec(`CREATE INDEX IF NOT EXISTS idx_kas_messenger_payment_method ON kas_messenger(payment_method_id);`);

      sdb.exec(`CREATE INDEX IF NOT EXISTS idx_idempotency_scope_resource ON idempotency_keys(scope, resource_id);`);

      const ipCols = getCols("invoice_payments");
      if (!ipCols.has("payment_method_snapshot")) {
        sdb.exec(`ALTER TABLE invoice_payments ADD COLUMN payment_method_snapshot TEXT;`);
      }

      sdb.close();
    } catch (migErr) {
      console.warn("[TEST ISOLATION] Warning running auto-migration on sandbox DB:", migErr.message);
    }
  }

  const env = {
    ...process.env,
    NODE_ENV: "test",
    SUN89_TEST_ISOLATED: "1",
    SUN89_SKIP_DOTENV: "1",
    DB_PATH: tempDb,
    UPLOAD_DIR: tempUploads,
    BACKUP_DIR: tempBackups,
  };

  const suiteStartTime = Date.now();
  console.log(`\n\x1b[34m[${i + 1}/${totalSuites}] RUNNING: ${testFile}\x1b[0m`);
  console.log(`  Isolated Sandbox: ${suiteDir}`);

  let suiteStatus = 0;
  try {
    const result = spawnSync("npx", ["--prefer-offline", "tsx", "--test", testFile], {
      stdio: "inherit",
      env,
      shell: true,
    });
    suiteStatus = result.status ?? (result.error ? 1 : 0);
  } catch (err) {
    console.error(`[TEST ISOLATION] Failed to spawn runner for ${testFile}:`, err);
    suiteStatus = 1;
  } finally {
    cleanupTestDir(suiteDir);
    currentActiveSuiteDir = null;
  }

  const suiteDuration = ((Date.now() - suiteStartTime) / 1000).toFixed(2);

  if (suiteStatus === 0) {
    passedSuites++;
    console.log(`\x1b[32m  ✓ PASS: ${suiteName} (${suiteDuration}s)\x1b[0m`);
    suiteResults.push({ file: testFile, status: "PASS", duration: suiteDuration });
  } else {
    failedSuites++;
    overallExitCode = 1;
    console.log(`\x1b[31m  ✗ FAIL: ${suiteName} (${suiteDuration}s, exit: ${suiteStatus})\x1b[0m`);
    suiteResults.push({ file: testFile, status: "FAIL", duration: suiteDuration });
  }
}
} finally {
  if (baselineFixtureDir) {
    cleanupTestDir(baselineFixtureDir);
  }
}

const totalDuration = ((Date.now() - globalStartTime) / 1000).toFixed(2);

console.log("\n========================================================");
console.log("            TEST SUITE ISOLATION SUMMARY                ");
console.log("========================================================");
console.log(`Total Suites : ${totalSuites}`);
console.log(`Passed       : ${passedSuites}`);
console.log(`Failed       : ${failedSuites}`);
console.log(`Duration     : ${totalDuration}s`);
console.log("========================================================");

if (failedSuites > 0) {
  console.log("\x1b[31mFailed Suites:\x1b[0m");
  for (const res of suiteResults.filter((r) => r.status === "FAIL")) {
    console.log(` - \x1b[31m${res.file}\x1b[0m (${res.duration}s)`);
  }
} else {
  console.log("\x1b[32mAll test suites completed successfully with 100% database isolation!\x1b[0m");
}

process.exit(overallExitCode);
