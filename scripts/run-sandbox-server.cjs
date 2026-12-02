const { spawn } = require("child_process");
const path = require("path");
const os = require("os");
const { prepareSandboxStorage } = require("./dev-orchestrator.cjs");

const projectRoot = path.resolve(__dirname, "..");
const operationalDbPath = path.resolve(projectRoot, "server/data/database.sqlite");
const operationalUploadsDir = path.resolve(projectRoot, "server/uploads");

const sandboxDir = path.join(os.tmpdir(), "sun89_browser_sandbox");
const sandboxDb = path.join(sandboxDir, "isolated_database.sqlite");
const sandboxUploads = path.join(sandboxDir, "uploads");
const sandboxBackups = path.join(sandboxDir, "backups");

function runSandboxServer() {
  prepareSandboxStorage({
    projectRoot,
    sandboxDir,
    dbPath: sandboxDb,
    uploadsDir: sandboxUploads,
    backupsDir: sandboxBackups,
    sourceDbPath: operationalDbPath,
    sourceUploadsDir: operationalUploadsDir,
    markerFilename: ".sun89_sandbox_owner.json",
  });

  const env = {
    ...process.env,
    PORT: "3001",
    NODE_ENV: "development",
    DB_PATH: sandboxDb,
    UPLOAD_DIR: sandboxUploads,
    BACKUP_DIR: sandboxBackups,
    ALLOW_OPERATIONAL_WRITE: "true",
    SUN89_SERVER_RUNNING: "true",
  };

  console.log("[SANDBOX SERVER] Launching backend with DB_PATH:", sandboxDb);
  console.log("[SANDBOX SERVER] Synchronized UPLOAD_DIR:", sandboxUploads);

  const child = spawn("npx", ["--prefer-offline", "tsx", "server/src/server.ts"], {
    stdio: "inherit",
    env,
    shell: true,
  });

  child.on("exit", (code, signal) => {
    console.log(`[SANDBOX SERVER] Exited with code ${code}, signal ${signal}`);
    process.exit(code || 0);
  });
}

if (require.main === module) {
  runSandboxServer();
}

module.exports = { runSandboxServer };
