/**
 * Dedicated Isolated Staging Environment Orchestrator
 * Admin SUN89 — Biro Jasa Management System (Phase 3.6A)
 *
 * Launches an independent staging environment for manual screenshot production:
 * - Initializes staging SQLite DB cleanly from schema + canonical static seeds ONLY.
 * - NEVER copies, reads, or falls back to `server/data/database.sqlite`.
 * - Enforces explicit non-conflicting staging ports (default: Web 3100 -> API 3101).
 * - Skips project root/server `.env` files unless explicitly supplied via STAGING_ENV_FILE.
 *
 * Flags:
 *   --init-only : Initialize isolated staging schema & static seed, then exit cleanly.
 *   --reset     : Remove existing isolated staging directory contents before initialization.
 */

const fs = require("fs");
const path = require("path");
const os = require("os");
const net = require("net");
const http = require("http");
const { spawn, execSync } = require("child_process");

const projectRoot = path.resolve(__dirname, "..");
const args = new Set(process.argv.slice(2));
const initOnly = args.has("--init-only");
const resetStaging = args.has("--reset");
const baselineOnly = args.has("--baseline-only");
const withSynthetic = args.has("--synthetic");

function normalizeForCompare(targetPath) {
  const resolved = path.resolve(targetPath);
  return process.platform === "win32" ? resolved.toLowerCase() : resolved;
}

function resolveWithExistingAncestorRealpath(targetPath) {
  const resolved = path.resolve(targetPath);
  try {
    if (fs.existsSync(resolved)) {
      return fs.realpathSync(resolved);
    }
  } catch (_) {}

  const partsToAppend = [];
  let cursor = resolved;
  while (!fs.existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    partsToAppend.unshift(path.basename(cursor));
    cursor = parent;
  }

  try {
    const realBase = fs.existsSync(cursor) ? fs.realpathSync(cursor) : cursor;
    return path.resolve(realBase, ...partsToAppend);
  } catch (_) {
    return resolved;
  }
}

function isPathInsideDir(candidatePath, dirPath) {
  const normalizedCandidate = normalizeForCompare(candidatePath);
  const normalizedDir = normalizeForCompare(dirPath);
  const rel = path.relative(normalizedDir, normalizedCandidate);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function assertSafeStagingPath(candidatePath, label) {
  if (typeof candidatePath !== "string" || candidatePath.trim() === "") {
    throw new Error(`[FATAL STAGING GUARD] ${label} must be explicitly configured and non-empty.`);
  }
  const trimmed = candidatePath.trim();
  if (trimmed === ":memory:" || trimmed.toLowerCase().startsWith("file:")) {
    throw new Error(`[FATAL STAGING GUARD] ${label} cannot use ':memory:' or SQLite URI ('${trimmed}').`);
  }

  const resolvedCandidate = resolveWithExistingAncestorRealpath(trimmed);
  const resolvedProjectRoot = resolveWithExistingAncestorRealpath(projectRoot);
  const protectedDirs = [
    resolveWithExistingAncestorRealpath(path.resolve(projectRoot, "server/data")),
    resolveWithExistingAncestorRealpath(path.resolve(projectRoot, "server/uploads")),
    resolveWithExistingAncestorRealpath(path.resolve(projectRoot, "server/backups")),
  ];

  for (const dir of protectedDirs) {
    if (isPathInsideDir(resolvedCandidate, dir)) {
      throw new Error(
        `[FATAL STAGING GUARD] ${label} ('${resolvedCandidate}') resolves inside protected operational directory '${dir}'.`
      );
    }
  }

  if (isPathInsideDir(resolvedCandidate, resolvedProjectRoot)) {
    throw new Error(
      `[FATAL STAGING GUARD] ${label} ('${resolvedCandidate}') must reside outside project repository root '${resolvedProjectRoot}' (use os.tmpdir()).`
    );
  }

  const normalizedCandidate = normalizeForCompare(resolvedCandidate);
  const opDb = normalizeForCompare(resolveWithExistingAncestorRealpath(path.resolve(projectRoot, "server/data/database.sqlite")));
  if (
    normalizedCandidate === opDb ||
    normalizedCandidate === `${opDb}-wal` ||
    normalizedCandidate === `${opDb}-shm` ||
    normalizedCandidate === `${opDb}-journal`
  ) {
    throw new Error(`[FATAL STAGING GUARD] ${label} targets operational database '${opDb}'.`);
  }

  return resolvedCandidate;
}

function parseStagingPort(rawValue, defaultPort, label) {
  const candidate = rawValue !== undefined && String(rawValue).trim() !== "" ? String(rawValue).trim() : String(defaultPort);
  const port = Number(candidate);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) {
    throw new Error(`[FATAL STAGING GUARD] Invalid ${label} '${candidate}'. Must be an integer 1024..65535.`);
  }
  if (port === 3000 || port === 3001) {
    throw new Error(
      `[FATAL STAGING GUARD] ${label} cannot use operational/dev default port ${port}. Use dedicated staging ports (e.g. 3100/3101).`
    );
  }
  return port;
}

function isPortAvailable(port, host = "0.0.0.0") {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once("error", () => resolve(false));
    server.once("listening", () => server.close(() => resolve(true)));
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
            const parsed = JSON.parse(data);
            return resolve(parsed.status === "ready" || parsed.status === "ok");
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

function terminateProcessTree(child) {
  if (!child || child.killed || child.exitCode !== null || !child.pid) return;
  if (process.platform === "win32") {
    try {
      execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" });
    } catch (_) {}
  } else {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch (_) {
      try {
        child.kill("SIGTERM");
      } catch (_) {}
    }
  }
}

function pipePrefixed(stream, prefix) {
  if (!stream) return;
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() || "";
    for (const line of lines) {
      if (line.trim().length > 0) {
        console.log(`${prefix} ${line}`);
      }
    }
  });
}

function runCommandSync(command, commandArgs, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, commandArgs, {
      cwd: projectRoot,
      env,
      stdio: "inherit",
      shell: process.platform === "win32",
    });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Command '${command} ${commandArgs.join(" ")}' exited with code ${code}`));
    });
  });
}

async function main() {
  const defaultStagingDir = path.join(os.tmpdir(), "sun89_manual_staging");
  const rawStagingDir = process.env.SUN89_STAGING_DIR || defaultStagingDir;

  const stagingDir = assertSafeStagingPath(rawStagingDir, "SUN89_STAGING_DIR");
  const stagingDbPath = assertSafeStagingPath(
    process.env.STAGING_DB_PATH || path.join(stagingDir, "staging.sqlite"),
    "STAGING_DB_PATH"
  );
  const stagingUploadDir = assertSafeStagingPath(
    process.env.STAGING_UPLOAD_DIR || path.join(stagingDir, "uploads"),
    "STAGING_UPLOAD_DIR"
  );
  const stagingBackupDir = assertSafeStagingPath(
    process.env.STAGING_BACKUP_DIR || path.join(stagingDir, "backups"),
    "STAGING_BACKUP_DIR"
  );

  const webPort = parseStagingPort(process.env.STAGING_WEB_PORT, 3100, "STAGING_WEB_PORT");
  const apiPort = parseStagingPort(process.env.STAGING_API_PORT, 3101, "STAGING_API_PORT");
  if (webPort === apiPort) {
    throw new Error(`[FATAL STAGING GUARD] STAGING_WEB_PORT (${webPort}) and STAGING_API_PORT (${apiPort}) must differ.`);
  }

  console.log("\n========================================================================");
  console.log("   SUN89 Biro Jasa — Isolated Staging Environment Orchestrator");
  console.log("========================================================================");
  console.log(`  Staging Root   : ${stagingDir}`);
  console.log(`  Staging DB     : ${stagingDbPath}`);
  console.log(`  Staging Uploads: ${stagingUploadDir}`);
  console.log(`  Staging Backups: ${stagingBackupDir}`);
  console.log(`  Frontend Port  : ${webPort} (proxy -> http://localhost:${apiPort})`);
  console.log(`  Backend Port   : ${apiPort}`);
  console.log(`  Operational DB : UNTOUCHED / PROTECTED (server/data/database.sqlite)`);
  console.log("========================================================================\n");

  if (resetStaging) {
    if (fs.existsSync(stagingDir)) {
      console.log(`[STAGING RESET] Removing isolated staging directory '${stagingDir}'...`);
      fs.rmSync(stagingDir, { recursive: true, force: true });
    }
    for (const dbArtifact of [
      stagingDbPath,
      `${stagingDbPath}-wal`,
      `${stagingDbPath}-shm`,
      `${stagingDbPath}-journal`,
    ]) {
      if (fs.existsSync(dbArtifact)) {
        fs.rmSync(dbArtifact, { force: true });
      }
    }
    for (const extraDir of [stagingUploadDir, stagingBackupDir]) {
      if (fs.existsSync(extraDir)) {
        fs.rmSync(extraDir, { recursive: true, force: true });
      }
    }
  }

  fs.mkdirSync(stagingDir, { recursive: true });
  fs.mkdirSync(stagingUploadDir, { recursive: true });
  fs.mkdirSync(stagingBackupDir, { recursive: true });

  const stagingCorsOrigin = `http://localhost:${webPort},http://127.0.0.1:${webPort}`;
  const stagingBackendEnv = {
    ...process.env,
    NODE_ENV: "development",
    PORT: String(apiPort),
    DB_PATH: stagingDbPath,
    UPLOAD_DIR: stagingUploadDir,
    BACKUP_DIR: stagingBackupDir,
    CORS_ORIGIN: stagingCorsOrigin,
    SUN89_STAGING_MODE: "1",
    SUN89_SKIP_DOTENV: "1",
    SUN89_SERVER_RUNNING: "true",
    ALLOW_OPERATIONAL_WRITE: "false",
    ...(process.env.STAGING_ENV_FILE ? { ENV_FILE: process.env.STAGING_ENV_FILE } : {}),
  };
  if (!process.env.STAGING_ENV_FILE) {
    delete stagingBackendEnv.ENV_FILE;
  }

  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  console.log("[STAGING INIT] Initializing fresh isolated staging database (schema + baseline seed)...");
  const stagingInitArgs = ["--prefer-offline", "tsx", "server/src/database/stagingInit.ts"];
  if (baselineOnly) stagingInitArgs.push("--baseline-only");
  if (withSynthetic && !baselineOnly) stagingInitArgs.push("--synthetic");
  await runCommandSync(npxCmd, stagingInitArgs, stagingBackendEnv);

  if (initOnly) {
    console.log("[STAGING] Initialization completed (--init-only). Exiting cleanly.");
    return;
  }

  const apiFree = await isPortAvailable(apiPort);
  if (!apiFree) {
    throw new Error(`[STAGING PORT CONFLICT] Staging backend port ${apiPort} is already in use. Aborting.`);
  }
  const webFree = await isPortAvailable(webPort);
  if (!webFree) {
    throw new Error(`[STAGING PORT CONFLICT] Staging frontend port ${webPort} is already in use. Aborting.`);
  }

  let backendChild = null;
  let frontendChild = null;
  let shuttingDown = false;

  function shutdown(code = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log("\n[STAGING] Shutting down isolated staging processes...");
    terminateProcessTree(frontendChild);
    terminateProcessTree(backendChild);
    process.exit(code);
  }

  process.on("SIGINT", () => shutdown(0));
  process.on("SIGTERM", () => shutdown(0));

  console.log(`[STAGING API] Starting backend on port ${apiPort}...`);
  backendChild = spawn(npxCmd, ["--prefer-offline", "tsx", "server/src/server.ts"], {
    cwd: projectRoot,
    env: stagingBackendEnv,
    stdio: ["ignore", "pipe", "pipe"],
    shell: process.platform === "win32",
  });
  pipePrefixed(backendChild.stdout, "[STAGING-API]");
  pipePrefixed(backendChild.stderr, "[STAGING-API ERR]");
  backendChild.on("exit", (code) => {
    if (!shuttingDown) {
      console.error(`[STAGING API] Exited unexpectedly with code ${code}`);
      shutdown(1);
    }
  });

  const readyUrl = `http://localhost:${apiPort}/api/health/ready`;
  const waitStart = Date.now();
  let apiReady = false;
  while (Date.now() - waitStart < 30000) {
    if (await checkHttpReady(readyUrl)) {
      apiReady = true;
      break;
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  if (!apiReady) {
    console.error(`[STAGING API] Failed readiness check at ${readyUrl} within 30s.`);
    shutdown(1);
    return;
  }

  console.log(`[STAGING WEB] Starting frontend Vite server on port ${webPort}...`);
  const stagingFrontendEnv = {
    ...process.env,
    SUN89_STAGING_MODE: "1",
    VITE_STAGING_MODE: "1",
    VITE_STAGING_DEFAULT_THEME: "light",
    VITE_DEV_PORT: String(webPort),
    VITE_API_PROXY_TARGET: `http://localhost:${apiPort}`,
    VITE_APP_DATA_PROVIDER: "api",
    VITE_API_BASE_URL: "/api",
  };

  frontendChild = spawn(
    process.execPath,
    ["-r", "./scripts/patch-realpath.cjs", "./node_modules/vite/bin/vite.js", "--host", "0.0.0.0", "--port", String(webPort)],
    {
      cwd: projectRoot,
      env: stagingFrontendEnv,
      stdio: ["ignore", "pipe", "pipe"],
      shell: false,
    }
  );
  pipePrefixed(frontendChild.stdout, "[STAGING-WEB]");
  pipePrefixed(frontendChild.stderr, "[STAGING-WEB ERR]");
  frontendChild.on("exit", (code) => {
    if (!shuttingDown) {
      console.error(`[STAGING WEB] Exited unexpectedly with code ${code}`);
      shutdown(1);
    }
  });

  console.log(`\n[STAGING READY] Web UI : http://localhost:${webPort}`);
  console.log(`[STAGING READY] API    : http://localhost:${apiPort}/api`);
  console.log(`[STAGING READY] DB     : ${stagingDbPath}\n`);
}

main().catch((err) => {
  console.error(err?.stack || err?.message || err);
  process.exit(1);
});
