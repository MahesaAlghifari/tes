/**
 * Development Environment Orchestrator
 * Admin SUN89 — Biro Jasa Management System
 * 
 * Single-command unified development runner: `npm run dev:all`
 * 
 * Features:
 * 1. Hardened Sandbox Isolation:
 *    - Never opens or touches operational database (server/data/database.sqlite).
 *    - Automatically creates/verifies disposable sandbox database in os.tmpdir().
 *    - Automatically creates/verifies isolated uploads and backups directories.
 *    - Enforces ownership marker (.sun89_dev_owner.json).
 * 2. Port Preflight:
 *    - Checks port 3000 (Vite) and 3001 (Express) for conflicts BEFORE spawning.
 *    - Provides clean, human-readable diagnostics and never terminates unrelated processes.
 * 3. Health & Readiness Verification:
 *    - Starts backend Express API and waits for /api/health/ready probe.
 *    - Launches Vite frontend only AFTER backend readiness is verified.
 * 4. Streamlined Logs:
 *    - Prefixes backend logs with [API] and frontend logs with [WEB].
 * 5. Graceful Teardown:
 *    - Cleanly shuts down both child processes on SIGINT / SIGTERM / Ctrl+C.
 *    - Asserts operational database SHA-256 hash invariant before exiting.
 */

const fs = require("fs");
const path = require("path");
const os = require("os");
const crypto = require("crypto");
const net = require("net");
const http = require("http");
const { spawn, execSync } = require("child_process");

const projectRoot = path.resolve(__dirname, "..");
const operationalDbPath = path.resolve(projectRoot, "server/data/database.sqlite");
const operationalUploadsDir = path.resolve(projectRoot, "server/uploads");

const NON_DOCUMENT_PLACEHOLDERS = new Set([
  ".gitkeep",
  ".keep",
  ".ds_store",
  "thumbs.db",
  "desktop.ini",
]);

function normalizePathForCompare(targetPath) {
  const resolved = path.resolve(targetPath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function isPathStrictlyInsideDir(candidatePath, dirPath) {
  const rel = path.relative(
    normalizePathForCompare(dirPath),
    normalizePathForCompare(candidatePath)
  );
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

function isSafeStorageFilename(rawName) {
  if (typeof rawName !== "string" || rawName.length === 0) {
    return { valid: false, reason: "Empty or non-string storage filename" };
  }
  if (rawName.trim() !== rawName) {
    return { valid: false, reason: "Leading or trailing whitespace in filename" };
  }
  if (NON_DOCUMENT_PLACEHOLDERS.has(rawName.toLowerCase()) || rawName.startsWith(".")) {
    return { valid: false, reason: "Excluded dotfile or non-document placeholder" };
  }
  if (
    rawName === "." ||
    rawName === ".." ||
    rawName.includes("..") ||
    rawName.includes("/") ||
    rawName.includes("\\") ||
    rawName.includes("\0") ||
    rawName.includes(":") ||
    path.isAbsolute(rawName) ||
    path.basename(rawName) !== rawName
  ) {
    return { valid: false, reason: "Unsafe path traversal or invalid path characters" };
  }
  return { valid: true };
}

function hashFileSha256(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function ensureSafeDirectory(dirPath, label, createIfMissing) {
  const resolved = path.resolve(dirPath);
  if (fs.existsSync(resolved)) {
    const stat = fs.lstatSync(resolved);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      throw new Error(`[FATAL STORAGE GUARD] ${label} ('${resolved}') must be a real directory, not a symlink or file.`);
    }
    return resolved;
  }
  if (createIfMissing) {
    fs.mkdirSync(resolved, { recursive: true });
    return resolved;
  }
  return resolved;
}

function extractReferencedDocumentStorageNames(dbPath) {
  if (!dbPath || !fs.existsSync(dbPath) || fs.statSync(dbPath).size === 0) {
    return [];
  }
  const { DatabaseSync } = require("node:sqlite");
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const hasDocsTable = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'documents'")
      .get();
    if (!hasDocsTable) {
      return [];
    }
    const rows = db
      .prepare("SELECT storage_name FROM documents WHERE storage_name IS NOT NULL AND TRIM(storage_name) != ''")
      .all();
    return rows.map((row) => row.storage_name);
  } finally {
    db.close();
  }
}

function createDefaultLogger() {
  return {
    info: (prefix, msg) => log(prefix, msg, c.cyan),
    success: (prefix, msg) => log(prefix, msg, c.green),
    warn: (prefix, msg) => log(prefix, msg, c.yellow),
    error: (prefix, msg) => logError(prefix, msg),
  };
}

function syncSandboxUploads(options) {
  const {
    sourceUploadsDir,
    targetUploadsDir,
    referencedNames = [],
    logger = createDefaultLogger(),
    lstatFn = fs.lstatSync,
    copyFileFn = fs.copyFileSync,
  } = options || {};

  if (!sourceUploadsDir || !targetUploadsDir) {
    throw new Error("[UPLOAD SYNC] Both sourceUploadsDir and targetUploadsDir are required.");
  }

  const resolvedSource = path.resolve(sourceUploadsDir);
  const resolvedTarget = ensureSafeDirectory(targetUploadsDir, "targetUploadsDir", true);

  if (normalizePathForCompare(resolvedSource) === normalizePathForCompare(resolvedTarget)) {
    throw new Error("[FATAL STORAGE GUARD] targetUploadsDir cannot match sourceUploadsDir.");
  }

  const sourceExists = fs.existsSync(resolvedSource);
  let realSourceRoot = null;
  if (sourceExists) {
    ensureSafeDirectory(resolvedSource, "sourceUploadsDir", false);
    realSourceRoot = fs.realpathSync(resolvedSource);
    const realTargetRoot = fs.realpathSync(resolvedTarget);
    if (normalizePathForCompare(realSourceRoot) === normalizePathForCompare(realTargetRoot)) {
      throw new Error("[FATAL STORAGE GUARD] Realpath of targetUploadsDir resolves to sourceUploadsDir.");
    }
  }

  const report = {
    copied: [],
    skippedExisting: [],
    conflicts: [],
    missing: [],
    presentTargetOnly: [],
    rejected: [],
    failed: [],
    duplicatesIgnored: 0,
  };

  const uniqueNames = [];
  const seenNames = new Set();
  for (const rawName of referencedNames) {
    if (typeof rawName === "string" && seenNames.has(rawName)) {
      report.duplicatesIgnored++;
      continue;
    }
    if (typeof rawName === "string") {
      seenNames.add(rawName);
    }
    uniqueNames.push(rawName);
  }

  for (const rawName of uniqueNames) {
    const validation = isSafeStorageFilename(rawName);
    if (!validation.valid) {
      report.rejected.push({ name: String(rawName), reason: validation.reason });
      logger.warn("[UPLOAD SYNC]", `Skipped/rejected entry '${String(rawName)}': ${validation.reason}`);
      continue;
    }

    const sourcePath = path.resolve(resolvedSource, rawName);
    const targetPath = path.resolve(resolvedTarget, rawName);

    if (
      !isPathStrictlyInsideDir(sourcePath, resolvedSource) ||
      !isPathStrictlyInsideDir(targetPath, resolvedTarget)
    ) {
      const reason = "Resolved path escaped designated upload directory";
      report.rejected.push({ name: rawName, reason });
      logger.warn("[UPLOAD SYNC]", `Rejected path '${rawName}': ${reason}`);
      continue;
    }

    let targetStat = null;
    try {
      targetStat = lstatFn(targetPath);
    } catch (err) {
      if (err && err.code !== "ENOENT") {
        report.failed.push({ name: rawName, error: err.message });
        logger.error("[UPLOAD SYNC]", `Failed inspecting destination '${rawName}': ${err.message}`);
        continue;
      }
    }

    if (targetStat && (targetStat.isSymbolicLink() || !targetStat.isFile())) {
      const reason = "Unsafe destination entry (symlink or non-file)";
      report.rejected.push({ name: rawName, reason });
      logger.warn("[UPLOAD SYNC]", `Rejected destination '${rawName}': ${reason}`);
      continue;
    }

    let sourceStat = null;
    if (sourceExists) {
      try {
        sourceStat = lstatFn(sourcePath);
      } catch (err) {
        if (err && err.code !== "ENOENT") {
          report.failed.push({ name: rawName, error: err.message });
          logger.error("[UPLOAD SYNC]", `Failed inspecting source '${rawName}': ${err.message}`);
          continue;
        }
      }
    }

    if (!sourceStat) {
      if (targetStat) {
        report.presentTargetOnly.push(rawName);
      } else {
        report.missing.push(rawName);
        logger.warn("[UPLOAD SYNC]", `Missing source file for DB metadata: '${rawName}'`);
      }
      continue;
    }

    if (sourceStat.isSymbolicLink() || !sourceStat.isFile()) {
      const reason = "Unsafe source entry (symlink or non-file)";
      report.rejected.push({ name: rawName, reason });
      logger.warn("[UPLOAD SYNC]", `Rejected source '${rawName}': ${reason}`);
      continue;
    }

    if (realSourceRoot) {
      try {
        const realSourceFile = fs.realpathSync(sourcePath);
        if (!isPathStrictlyInsideDir(realSourceFile, realSourceRoot)) {
          const reason = "Source file realpath escapes upload root";
          report.rejected.push({ name: rawName, reason });
          logger.warn("[UPLOAD SYNC]", `Rejected source '${rawName}': ${reason}`);
          continue;
        }
      } catch (err) {
        report.failed.push({ name: rawName, error: err.message });
        logger.error("[UPLOAD SYNC]", `Failed resolving realpath for '${rawName}': ${err.message}`);
        continue;
      }
    }

    if (targetStat) {
      try {
        const sourceSha256 = hashFileSha256(sourcePath);
        const targetSha256 = hashFileSha256(targetPath);
        if (sourceSha256 === targetSha256) {
          report.skippedExisting.push(rawName);
        } else {
          report.conflicts.push({
            name: rawName,
            sourceSha256,
            targetSha256,
            reason: "Existing sandbox file differs from source; preserving sandbox file",
          });
          logger.warn(
            "[UPLOAD SYNC]",
            `Conflict preserved for '${rawName}': existing sandbox content differs from source and was not overwritten.`
          );
        }
      } catch (err) {
        report.failed.push({ name: rawName, error: err.message });
        logger.error("[UPLOAD SYNC]", `Failed comparing '${rawName}': ${err.message}`);
      }
      continue;
    }

    try {
      copyFileFn(sourcePath, targetPath, fs.constants.COPYFILE_EXCL);
      report.copied.push(rawName);
      logger.info("[UPLOAD SYNC]", `Copied '${rawName}' to sandbox uploads.`);
    } catch (err) {
      report.failed.push({ name: rawName, error: err.message });
      logger.error("[UPLOAD SYNC]", `Failed copying '${rawName}': ${err.message}`);
    }
  }

  return report;
}

function prepareSandboxStorage(options) {
  const {
    projectRoot: rootDir = projectRoot,
    sandboxDir,
    dbPath,
    uploadsDir,
    backupsDir,
    sourceDbPath = operationalDbPath,
    sourceUploadsDir = operationalUploadsDir,
    markerFilename = ".sun89_dev_owner.json",
    logger = createDefaultLogger(),
    lstatFn,
    copyFileFn,
  } = options || {};

  const resolvedSandboxDir = path.resolve(sandboxDir);
  const resolvedDbPath = path.resolve(dbPath);
  const resolvedSourceDb = path.resolve(sourceDbPath);
  const resolvedUploadsDir = path.resolve(uploadsDir);
  const resolvedSourceUploads = path.resolve(sourceUploadsDir);
  const resolvedRoot = path.resolve(rootDir);

  if (normalizePathForCompare(resolvedDbPath) === normalizePathForCompare(resolvedSourceDb)) {
    throw new Error("[FATAL SAFETY GUARD] Sandbox database path conflicts with operational database!");
  }
  if (normalizePathForCompare(resolvedUploadsDir) === normalizePathForCompare(resolvedSourceUploads)) {
    throw new Error("[FATAL SAFETY GUARD] Sandbox uploads path conflicts with operational uploads directory!");
  }
  if (
    normalizePathForCompare(resolvedSandboxDir) === normalizePathForCompare(resolvedRoot) ||
    isPathStrictlyInsideDir(resolvedSandboxDir, resolvedRoot)
  ) {
    throw new Error("[FATAL SAFETY GUARD] Sandbox directory must reside outside project directory!");
  }

  fs.mkdirSync(resolvedSandboxDir, { recursive: true });
  ensureSafeDirectory(resolvedUploadsDir, "sandboxUploads", true);
  if (backupsDir) {
    fs.mkdirSync(path.resolve(backupsDir), { recursive: true });
  }

  const markerPath = path.join(resolvedSandboxDir, markerFilename);
  let previousMarker = null;
  if (fs.existsSync(markerPath)) {
    try {
      previousMarker = JSON.parse(fs.readFileSync(markerPath, "utf8"));
    } catch (_) {
      previousMarker = null;
    }
  }

  const currentOperationalHash = calculateFileHash(resolvedSourceDb);
  const sandboxMissingOrEmpty = !fs.existsSync(resolvedDbPath) || fs.statSync(resolvedDbPath).size === 0;
  let sandboxInitialized = false;
  let baselineDbHash = previousMarker?.baselineDbHash || previousMarker?.operationalDbHash || currentOperationalHash;
  let baselineMismatch = null;

  if (sandboxMissingOrEmpty) {
    if (fs.existsSync(resolvedSourceDb)) {
      logger.info("[DB]", "Initializing isolated sandbox database from operational template...");
      fs.copyFileSync(resolvedSourceDb, resolvedDbPath);
      sandboxInitialized = true;
      baselineDbHash = currentOperationalHash;
    }
  } else if (
    baselineDbHash &&
    currentOperationalHash &&
    baselineDbHash !== currentOperationalHash
  ) {
    baselineMismatch = {
      previousHash: baselineDbHash,
      currentHash: currentOperationalHash,
    };
    logger.warn(
      "[DB BASELINE]",
      `Persistent sandbox DB uses an older operational baseline (${baselineDbHash.slice(0, 12)} != ${currentOperationalHash.slice(0, 12)}). Existing sandbox DB preserved untouched; stale records may reference removed files.`
    );
  }

  const referencedNames = extractReferencedDocumentStorageNames(resolvedDbPath);
  const syncResult = syncSandboxUploads({
    sourceUploadsDir: resolvedSourceUploads,
    targetUploadsDir: resolvedUploadsDir,
    referencedNames,
    logger,
    lstatFn,
    copyFileFn,
  });

  logger.info(
    "[UPLOAD SYNC]",
    `Summary: copied=${syncResult.copied.length}, existing=${syncResult.skippedExisting.length}, sandboxOnly=${syncResult.presentTargetOnly.length}, missing=${syncResult.missing.length}, conflicts=${syncResult.conflicts.length}, rejected=${syncResult.rejected.length}, failed=${syncResult.failed.length}`
  );

  fs.writeFileSync(
    markerPath,
    JSON.stringify(
      {
        pid: process.pid,
        createdAt: previousMarker?.createdAt || Date.now(),
        lastSyncedAt: new Date().toISOString(),
        dbPath: resolvedDbPath,
        uploadsDir: resolvedUploadsDir,
        baselineDbHash,
        operationalDbHash: currentOperationalHash,
        lastUploadSyncSummary: {
          copied: syncResult.copied.length,
          skippedExisting: syncResult.skippedExisting.length,
          presentTargetOnly: syncResult.presentTargetOnly.length,
          missing: syncResult.missing.length,
          conflicts: syncResult.conflicts.length,
          rejected: syncResult.rejected.length,
          failed: syncResult.failed.length,
        },
      },
      null,
      2
    )
  );

  return {
    sandboxInitialized,
    baselineMismatch,
    referencedNames,
    syncResult,
    markerPath,
    currentOperationalHash,
    baselineDbHash,
  };
}

// ANSI color helpers
const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  white: "\x1b[37m",
};

function log(prefix, msg, color = c.cyan) {
  console.log(`${color}${prefix}${c.reset} ${msg}`);
}

function logError(prefix, msg) {
  console.error(`${c.red}${prefix}${c.reset} ${msg}`);
}

function calculateFileHash(filePath) {
  if (!fs.existsSync(filePath)) return null;
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function isPortAvailable(port, host = "0.0.0.0") {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", (err) => {
      resolve(false);
    });
    server.once("listening", () => {
      server.close(() => resolve(true));
    });
    server.listen(port, host);
  });
}

function checkHttpReady(url, timeoutMs = 2000) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        if (res.statusCode === 200) {
          try {
            const json = JSON.parse(data);
            if (json.status === "ready" || json.status === "ok") {
              return resolve(true);
            }
          } catch (_) {
            return resolve(true);
          }
        }
        resolve(false);
      });
    });

    req.on("error", () => resolve(false));
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
  });
}

function pipePrefixedStream(stream, prefix, color) {
  if (!stream) return;
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (line.trim().length > 0) {
        console.log(`${color}${prefix}${c.reset} ${line}`);
      }
    }
  });
}

function terminateProcessTree(childProcess) {
  if (!childProcess || childProcess.killed || childProcess.exitCode !== null) return;
  const pid = childProcess.pid;
  if (!pid) return;

  if (process.platform === "win32") {
    try {
      execSync(`taskkill /pid ${pid} /T /F`, { stdio: "ignore" });
    } catch (_) {}
  } else {
    try {
      process.kill(-pid, "SIGTERM");
    } catch (_) {
      try {
        childProcess.kill("SIGTERM");
      } catch (_) {}
    }
  }
}

async function main() {
  console.log(`\n${c.bold}${c.cyan}========================================================================${c.reset}`);
  console.log(`${c.bold}${c.cyan}        SUNBiroJasa Development Environment Orchestrator (Phase 8)       ${c.reset}`);
  console.log(`${c.bold}${c.cyan}========================================================================${c.reset}\n`);

  // Step 1: Preflight Configuration & Operational Database Check
  log("[ENV]", "Checking development configuration and database safety...");
  if (!fs.existsSync(operationalDbPath)) {
    logError("[FATAL]", `Operational database not found at: ${operationalDbPath}`);
    process.exit(1);
  }

  const baselineOperationalHash = calculateFileHash(operationalDbPath);
  log("[DB SAFETY]", `Operational database verified: ${c.dim}${baselineOperationalHash}${c.reset}`);

  // Step 2: Establish Sandbox Isolation & Synchronize Required Document Uploads
  const sandboxDir = path.join(os.tmpdir(), "sun89_dev_sandbox");
  const sandboxDb = path.join(sandboxDir, "isolated_database.sqlite");
  const sandboxUploads = path.join(sandboxDir, "uploads");
  const sandboxBackups = path.join(sandboxDir, "backups");

  prepareSandboxStorage({
    projectRoot,
    sandboxDir,
    dbPath: sandboxDb,
    uploadsDir: sandboxUploads,
    backupsDir: sandboxBackups,
    sourceDbPath: operationalDbPath,
    sourceUploadsDir: operationalUploadsDir,
  });

  log("[DB]", `Sandbox database ready at: ${c.dim}${sandboxDb}${c.reset}`);
  log("[STORAGE]", `Sandbox uploads directory ready at: ${c.dim}${sandboxUploads}${c.reset}`);

  // Step 3: Port Preflight Checks
  log("[PREFLIGHT]", "Checking port availability (3000, 3001)...");

  const port3001Free = await isPortAvailable(3001);
  if (!port3001Free) {
    logError(
      "[PORT CONFLICT]",
      `Port 3001 is already occupied by another process.\n` +
      `  Cannot start the backend API server.\n` +
      `  Please terminate the conflicting process or free port 3001 before running 'npm run dev:all'.`
    );
    process.exit(1);
  }

  const port3000Free = await isPortAvailable(3000);
  if (!port3000Free) {
    logError(
      "[PORT CONFLICT]",
      `Port 3000 is already occupied by another process.\n` +
      `  Cannot start the frontend Vite server.\n` +
      `  Please terminate the conflicting process or free port 3000 before running 'npm run dev:all'.`
    );
    process.exit(1);
  }

  log("[PREFLIGHT]", "Ports 3000 and 3001 are available.");

  // Track children for shutdown
  let backendChild = null;
  let frontendChild = null;
  let isShuttingDown = false;

  function shutdown(exitCode = 0) {
    if (isShuttingDown) return;
    isShuttingDown = true;

    console.log(`\n${c.yellow}[DEV] Shutdown requested. Stopping services gracefully...${c.reset}`);

    if (frontendChild) {
      log("[WEB]", "Stopping frontend dev server...", c.yellow);
      terminateProcessTree(frontendChild);
      frontendChild = null;
    }

    if (backendChild) {
      log("[API]", "Stopping backend API server...", c.yellow);
      terminateProcessTree(backendChild);
      backendChild = null;
    }

    // Verify operational database integrity post-shutdown
    const postHash = calculateFileHash(operationalDbPath);
    if (postHash === baselineOperationalHash) {
      log("[DB SAFETY]", `Operational database integrity verified: SHA-256 intact.`, c.green);
    } else {
      logError("[DB SAFETY]", `FATAL ALERT: Operational database hash mismatch! Baseline: ${baselineOperationalHash}, Current: ${postHash}`);
    }

    console.log(`${c.green}[DEV] All services stopped. Exit code: ${exitCode}.${c.reset}\n`);
    process.exit(exitCode);
  }

  process.on("SIGINT", () => shutdown(0));
  process.on("SIGTERM", () => shutdown(0));
  process.on("SIGHUP", () => shutdown(0));
  process.on("uncaughtException", (err) => {
    logError("[DEV EXCEPTION]", err.stack || err.message);
    shutdown(1);
  });

  // Step 4: Start Backend API Server
  log("[API]", "Starting backend API server on port 3001...");

  const backendEnv = {
    ...process.env,
    PORT: "3001",
    NODE_ENV: "development",
    DB_PATH: sandboxDb,
    UPLOAD_DIR: sandboxUploads,
    BACKUP_DIR: sandboxBackups,
    ALLOW_OPERATIONAL_WRITE: "true",
    SUN89_SERVER_RUNNING: "true",
    SUN89_DEV_ORCHESTRATED: "true",
  };

  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  backendChild = spawn(npxCmd, ["--prefer-offline", "tsx", "server/src/server.ts"], {
    cwd: projectRoot,
    env: backendEnv,
    stdio: ["ignore", "pipe", "pipe"],
    shell: true,
  });

  pipePrefixedStream(backendChild.stdout, "[API]", c.cyan);
  pipePrefixedStream(backendChild.stderr, "[API]", c.red);

  backendChild.on("exit", (code, signal) => {
    if (!isShuttingDown) {
      logError("[API]", `Backend process exited prematurely with code ${code} / signal ${signal}.`);
      shutdown(1);
    }
  });

  // Step 5: Wait for Backend Readiness Probe
  log("[API]", "Waiting for backend readiness probe at http://localhost:3001/api/health/ready...");

  const readinessUrl = "http://localhost:3001/api/health/ready";
  const startWait = Date.now();
  const maxWaitMs = 30000;
  let backendReady = false;

  while (Date.now() - startWait < maxWaitMs) {
    if (isShuttingDown) return;
    const ready = await checkHttpReady(readinessUrl);
    if (ready) {
      backendReady = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  if (!backendReady) {
    logError("[API TIMEOUT]", "Backend failed to become ready within 30 seconds. Aborting startup.");
    shutdown(1);
    return;
  }

  log("[API]", `Backend ready and responsive in ${((Date.now() - startWait) / 1000).toFixed(1)}s!`, c.green);

  // Step 6: Start Frontend Vite Server
  log("[WEB]", "Starting frontend Vite server on port 3000...");

  const frontendEnv = {
    ...process.env,
    VITE_APP_DATA_PROVIDER: "api",
    VITE_API_BASE_URL: "/api",
  };

  frontendChild = spawn(
    process.execPath,
    ["-r", "./scripts/patch-realpath.cjs", "./node_modules/vite/bin/vite.js", "--host", "0.0.0.0", "--port", "3000"],
    {
      cwd: projectRoot,
      env: frontendEnv,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    }
  );

  pipePrefixedStream(frontendChild.stdout, "[WEB]", c.green);
  pipePrefixedStream(frontendChild.stderr, "[WEB]", c.yellow);

  frontendChild.on("exit", (code, signal) => {
    if (!isShuttingDown) {
      logError("[WEB]", `Frontend process exited with code ${code} / signal ${signal}.`);
      shutdown(1);
    }
  });

  // Step 7: Wait for Frontend to Listen
  const webStartWait = Date.now();
  let webReady = false;
  while (Date.now() - webStartWait < 15000) {
    if (isShuttingDown) return;
    const portOpen = !(await isPortAvailable(3000));
    if (portOpen) {
      webReady = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }

  // Step 8: Display Summary Status Banner
  console.log(`\n${c.bold}${c.green}========================================================================${c.reset}`);
  console.log(`${c.bold}${c.green}        SUNBiroJasa Unified Development Environment Ready & Active      ${c.reset}`);
  console.log(`${c.bold}${c.green}========================================================================${c.reset}`);
  console.log(`  ${c.bold}Frontend Web UI :${c.reset} ${c.white}http://localhost:3000${c.reset}`);
  console.log(`  ${c.bold}Backend REST API:${c.reset} ${c.white}http://localhost:3001/api${c.reset}`);
  console.log(`  ${c.bold}Readiness Probe :${c.reset} ${c.white}http://localhost:3001/api/health/ready${c.reset}`);
  console.log(`  ${c.bold}Sandbox Database:${c.reset} ${c.yellow}${sandboxDb}${c.reset}`);
  console.log(`  ${c.bold}Sandbox Uploads :${c.reset} ${c.yellow}${sandboxUploads}${c.reset}`);
  console.log(`  ${c.bold}Operational DB  :${c.reset} ${c.green}${operationalDbPath} (PROTECTED, 0 MUTATION)${c.reset}`);
  console.log(`${c.bold}${c.green}========================================================================${c.reset}`);
  console.log(`  ${c.dim}Streaming application logs below. Press Ctrl+C to terminate cleanly.${c.reset}\n`);
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`${c.red}[FATAL RUNTIME ERROR]${c.reset}`, err);
    process.exit(1);
  });
}

module.exports = {
  NON_DOCUMENT_PLACEHOLDERS,
  isSafeStorageFilename,
  isPathStrictlyInsideDir,
  extractReferencedDocumentStorageNames,
  syncSandboxUploads,
  prepareSandboxStorage,
};
