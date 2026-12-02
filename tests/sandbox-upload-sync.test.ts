import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { DatabaseSync } from "node:sqlite";

const require = createRequire(import.meta.url);
const {
  isSafeStorageFilename,
  extractReferencedDocumentStorageNames,
  syncSandboxUploads,
  prepareSandboxStorage,
} = require("../scripts/dev-orchestrator.cjs");
const { runSandboxServer } = require("../scripts/run-sandbox-server.cjs");

function sha256Buffer(buf: Buffer | string): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function createSilentLogger() {
  const logs: Array<{ level: string; prefix: string; msg: string }> = [];
  return {
    logs,
    info: (prefix: string, msg: string) => logs.push({ level: "info", prefix, msg }),
    success: (prefix: string, msg: string) => logs.push({ level: "success", prefix, msg }),
    warn: (prefix: string, msg: string) => logs.push({ level: "warn", prefix, msg }),
    error: (prefix: string, msg: string) => logs.push({ level: "error", prefix, msg }),
  };
}

function createSyntheticDb(
  dbPath: string,
  docs: Array<{ id: string; storageName: string }>,
  sentinelValue = "initial"
): void {
  const db = new DatabaseSync(dbPath);
  try {
    db.exec(`
      CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY,
        storage_name TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sentinel_state (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    const insertDoc = db.prepare("INSERT INTO documents (id, storage_name) VALUES (?, ?)");
    for (const d of docs) {
      insertDoc.run(d.id, d.storageName);
    }
    db.prepare("INSERT OR REPLACE INTO sentinel_state (key, value) VALUES ('marker', ?)").run(sentinelValue);
  } finally {
    db.close();
  }
}

test("Sandbox Document Upload Synchronization & Integrity Safeguards", async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "sun89_sync_suite_"));

  t.after(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  await t.test("1 & 2 & 8. Initial sandbox initialization copies DB-referenced files, excludes .gitkeep and unrelated files, and leaves source unchanged", () => {
    const caseDir = path.join(tempRoot, "case_init");
    const opDir = path.join(caseDir, "op");
    const opUploads = path.join(opDir, "uploads");
    const opDb = path.join(opDir, "database.sqlite");
    const sbDir = path.join(caseDir, "sandbox");
    const sbDb = path.join(sbDir, "isolated_database.sqlite");
    const sbUploads = path.join(sbDir, "uploads");
    const sbBackups = path.join(sbDir, "backups");

    fs.mkdirSync(opUploads, { recursive: true });
    fs.writeFileSync(path.join(opUploads, ".gitkeep"), "");
    fs.writeFileSync(path.join(opUploads, "doc-ktp.jpg"), "JPEG_BYTES_KTP");
    fs.writeFileSync(path.join(opUploads, "doc-stnk.pdf"), "%PDF-1.4_STNK");
    fs.writeFileSync(path.join(opUploads, "unrelated-orphan.jpg"), "UNREFERENCED_FILE");

    createSyntheticDb(opDb, [
      { id: "DOC-1", storageName: "doc-ktp.jpg" },
      { id: "DOC-2", storageName: "doc-stnk.pdf" },
      { id: "DOC-DOT", storageName: ".gitkeep" },
    ]);

    const sourceSnapshotBefore = {
      gitkeep: sha256Buffer(fs.readFileSync(path.join(opUploads, ".gitkeep"))),
      ktp: sha256Buffer(fs.readFileSync(path.join(opUploads, "doc-ktp.jpg"))),
      stnk: sha256Buffer(fs.readFileSync(path.join(opUploads, "doc-stnk.pdf"))),
      orphan: sha256Buffer(fs.readFileSync(path.join(opUploads, "unrelated-orphan.jpg"))),
    };

    const logger = createSilentLogger();
    const res = prepareSandboxStorage({
      projectRoot: path.join(caseDir, "fake-repo-root"),
      sandboxDir: sbDir,
      dbPath: sbDb,
      uploadsDir: sbUploads,
      backupsDir: sbBackups,
      sourceDbPath: opDb,
      sourceUploadsDir: opUploads,
      logger,
    });

    assert.strictEqual(res.sandboxInitialized, true);
    assert.strictEqual(res.baselineMismatch, null);
    assert.deepStrictEqual(res.syncResult.copied.sort(), ["doc-ktp.jpg", "doc-stnk.pdf"]);
    assert.strictEqual(res.syncResult.rejected.some((r: any) => r.name === ".gitkeep"), true);

    assert.strictEqual(fs.existsSync(path.join(sbUploads, "doc-ktp.jpg")), true);
    assert.strictEqual(fs.existsSync(path.join(sbUploads, "doc-stnk.pdf")), true);
    assert.strictEqual(fs.existsSync(path.join(sbUploads, ".gitkeep")), false, ".gitkeep must NEVER be copied");
    assert.strictEqual(fs.existsSync(path.join(sbUploads, "unrelated-orphan.jpg")), false, "Unreferenced source files must NOT be copied");

    assert.strictEqual(fs.readFileSync(path.join(sbUploads, "doc-ktp.jpg"), "utf8"), "JPEG_BYTES_KTP");
    assert.strictEqual(fs.readFileSync(path.join(sbUploads, "doc-stnk.pdf"), "utf8"), "%PDF-1.4_STNK");

    // Verify source uploads completely intact
    assert.strictEqual(sha256Buffer(fs.readFileSync(path.join(opUploads, ".gitkeep"))), sourceSnapshotBefore.gitkeep);
    assert.strictEqual(sha256Buffer(fs.readFileSync(path.join(opUploads, "doc-ktp.jpg"))), sourceSnapshotBefore.ktp);
    assert.strictEqual(sha256Buffer(fs.readFileSync(path.join(opUploads, "doc-stnk.pdf"))), sourceSnapshotBefore.stnk);
    assert.strictEqual(sha256Buffer(fs.readFileSync(path.join(opUploads, "unrelated-orphan.jpg"))), sourceSnapshotBefore.orphan);
  });

  await t.test("3 & 5. Existing destination files are preserved (conflict policy) and repeated sync is idempotent", () => {
    const caseDir = path.join(tempRoot, "case_conflict_idempotent");
    const src = path.join(caseDir, "src");
    const dst = path.join(caseDir, "dst");
    fs.mkdirSync(src, { recursive: true });
    fs.mkdirSync(dst, { recursive: true });

    fs.writeFileSync(path.join(src, "same.jpg"), "IDENTICAL_CONTENT");
    fs.writeFileSync(path.join(dst, "same.jpg"), "IDENTICAL_CONTENT");

    fs.writeFileSync(path.join(src, "conflict.jpg"), "SOURCE_VERSION");
    fs.writeFileSync(path.join(dst, "conflict.jpg"), "SANDBOX_EDITED_VERSION");

    fs.writeFileSync(path.join(src, "new.jpg"), "NEW_FILE_CONTENT");

    const logger1 = createSilentLogger();
    const run1 = syncSandboxUploads({
      sourceUploadsDir: src,
      targetUploadsDir: dst,
      referencedNames: ["same.jpg", "same.jpg", "conflict.jpg", "new.jpg"],
      logger: logger1,
    });

    assert.deepStrictEqual(run1.copied, ["new.jpg"]);
    assert.deepStrictEqual(run1.skippedExisting, ["same.jpg"]);
    assert.strictEqual(run1.conflicts.length, 1);
    assert.strictEqual(run1.conflicts[0].name, "conflict.jpg");
    assert.strictEqual(run1.duplicatesIgnored, 1);
    assert.strictEqual(
      fs.readFileSync(path.join(dst, "conflict.jpg"), "utf8"),
      "SANDBOX_EDITED_VERSION",
      "Existing conflicting sandbox file must be preserved"
    );
    assert.ok(logger1.logs.some((l) => l.level === "warn" && l.msg.includes("conflict.jpg")));

    // Repeated run must be completely idempotent
    const logger2 = createSilentLogger();
    const run2 = syncSandboxUploads({
      sourceUploadsDir: src,
      targetUploadsDir: dst,
      referencedNames: ["same.jpg", "conflict.jpg", "new.jpg"],
      logger: logger2,
    });

    assert.deepStrictEqual(run2.copied, []);
    assert.deepStrictEqual(run2.skippedExisting.sort(), ["new.jpg", "same.jpg"]);
    assert.strictEqual(run2.conflicts.length, 1);
    assert.strictEqual(fs.readFileSync(path.join(dst, "new.jpg"), "utf8"), "NEW_FILE_CONTENT");
  });

  await t.test("4. Missing source files are handled safely and sandbox-only uploads are preserved", () => {
    const caseDir = path.join(tempRoot, "case_missing");
    const src = path.join(caseDir, "src");
    const dst = path.join(caseDir, "dst");
    fs.mkdirSync(src, { recursive: true });
    fs.mkdirSync(dst, { recursive: true });

    fs.writeFileSync(path.join(dst, "sandbox-only.pdf"), "LOCAL_SANDBOX_UPLOAD");

    const logger = createSilentLogger();
    const res = syncSandboxUploads({
      sourceUploadsDir: src,
      targetUploadsDir: dst,
      referencedNames: ["never-existed.jpg", "sandbox-only.pdf"],
      logger,
    });

    assert.deepStrictEqual(res.missing, ["never-existed.jpg"]);
    assert.deepStrictEqual(res.presentTargetOnly, ["sandbox-only.pdf"]);
    assert.deepStrictEqual(res.failed, []);
    assert.strictEqual(fs.existsSync(path.join(dst, "sandbox-only.pdf")), true);
    assert.ok(logger.logs.some((l) => l.level === "warn" && l.msg.includes("never-existed.jpg")));
  });

  await t.test("6. Path traversal and unsafe filenames are strictly rejected", () => {
    const caseDir = path.join(tempRoot, "case_traversal");
    const src = path.join(caseDir, "src");
    const dst = path.join(caseDir, "dst");
    fs.mkdirSync(src, { recursive: true });
    fs.mkdirSync(dst, { recursive: true });
    fs.writeFileSync(path.join(caseDir, "secret.txt"), "TOP_SECRET");

    const unsafeCandidates = [
      "../secret.txt",
      "..\\secret.txt",
      "nested/file.jpg",
      "nested\\file.jpg",
      "/etc/passwd",
      "C:\\Windows\\win.ini",
      "bad\0name.jpg",
      ".gitkeep",
      ".env",
      "Thumbs.db",
    ];

    for (const candidate of unsafeCandidates) {
      assert.strictEqual(isSafeStorageFilename(candidate).valid, false, `Must reject '${candidate}'`);
    }

    const logger = createSilentLogger();
    const res = syncSandboxUploads({
      sourceUploadsDir: src,
      targetUploadsDir: dst,
      referencedNames: unsafeCandidates,
      logger,
    });

    assert.strictEqual(res.copied.length, 0);
    assert.strictEqual(res.rejected.length, unsafeCandidates.length);
    assert.strictEqual(fs.existsSync(path.join(dst, "secret.txt")), false);
  });

  await t.test("7. Symlinks in source or destination are rejected safely without following or copying", () => {
    const caseDir = path.join(tempRoot, "case_symlinks");
    const src = path.join(caseDir, "src");
    const dst = path.join(caseDir, "dst");
    fs.mkdirSync(src, { recursive: true });
    fs.mkdirSync(dst, { recursive: true });

    const externalFile = path.join(caseDir, "external.txt");
    fs.writeFileSync(externalFile, "EXTERNAL_TARGET");
    const srcSymlink = path.join(src, "evil-src-link.jpg");
    const dstSymlink = path.join(dst, "evil-dst-link.jpg");
    const legitimateSrcForDstLink = path.join(src, "evil-dst-link.jpg");
    fs.writeFileSync(legitimateSrcForDstLink, "LEGIT_DATA");

    let realSymlinksCreated = false;
    try {
      fs.symlinkSync(externalFile, srcSymlink);
      fs.symlinkSync(externalFile, dstSymlink);
      realSymlinksCreated = true;
    } catch {
      realSymlinksCreated = false;
    }

    const logger = createSilentLogger();
    if (realSymlinksCreated) {
      const res = syncSandboxUploads({
        sourceUploadsDir: src,
        targetUploadsDir: dst,
        referencedNames: ["evil-src-link.jpg", "evil-dst-link.jpg"],
        logger,
      });
      assert.strictEqual(res.copied.length, 0);
      assert.strictEqual(res.rejected.length, 2);
      assert.strictEqual(fs.readFileSync(externalFile, "utf8"), "EXTERNAL_TARGET");
    } else {
      // Fallback deterministic mock when OS blocks unprivileged symlink creation
      const res = syncSandboxUploads({
        sourceUploadsDir: src,
        targetUploadsDir: dst,
        referencedNames: ["mock-link.jpg"],
        logger,
        lstatFn: () => ({
          isSymbolicLink: () => true,
          isFile: () => false,
        }),
      });
      assert.strictEqual(res.copied.length, 0);
      assert.strictEqual(res.rejected.length, 1);
    }
  });

  await t.test("9. Synchronization copy failures are reported explicitly without throwing unhandled errors", () => {
    const caseDir = path.join(tempRoot, "case_copy_failure");
    const src = path.join(caseDir, "src");
    const dst = path.join(caseDir, "dst");
    fs.mkdirSync(src, { recursive: true });
    fs.mkdirSync(dst, { recursive: true });
    fs.writeFileSync(path.join(src, "doc-fail.pdf"), "PDF_CONTENT");

    const logger = createSilentLogger();
    const res = syncSandboxUploads({
      sourceUploadsDir: src,
      targetUploadsDir: dst,
      referencedNames: ["doc-fail.pdf"],
      logger,
      copyFileFn: () => {
        const err: any = new Error("EACCES: simulated permission denied");
        err.code = "EACCES";
        throw err;
      },
    });

    assert.strictEqual(res.copied.length, 0);
    assert.strictEqual(res.failed.length, 1);
    assert.strictEqual(res.failed[0].name, "doc-fail.pdf");
    assert.ok(res.failed[0].error.includes("EACCES"));
    assert.ok(logger.logs.some((l) => l.level === "error" && l.msg.includes("doc-fail.pdf")));
  });

  await t.test("10. Existing non-empty sandbox DB is never replaced on baseline mismatch while missing files are hydrated cleanly", () => {
    const caseDir = path.join(tempRoot, "case_persistent_db");
    const opDir = path.join(caseDir, "op");
    const opUploads = path.join(opDir, "uploads");
    const opDb = path.join(opDir, "database.sqlite");
    const sbDir = path.join(caseDir, "sandbox");
    const sbDb = path.join(sbDir, "isolated_database.sqlite");
    const sbUploads = path.join(sbDir, "uploads");
    const sbBackups = path.join(sbDir, "backups");

    fs.mkdirSync(opUploads, { recursive: true });
    fs.mkdirSync(sbDir, { recursive: true });
    fs.mkdirSync(sbUploads, { recursive: true });

    // Initial operational DB
    createSyntheticDb(opDb, [{ id: "DOC-INIT", storageName: "shared-doc.pdf" }], "op-v1");
    fs.writeFileSync(path.join(opUploads, "shared-doc.pdf"), "SHARED_PDF_DATA");

    // Pre-existing persistent sandbox DB with user data + missing file that exists in opUploads
    createSyntheticDb(
      sbDb,
      [
        { id: "DOC-INIT", storageName: "shared-doc.pdf" },
        { id: "DOC-LOCAL", storageName: "sandbox-created.jpg" },
      ],
      "sandbox-custom-preserved-data"
    );
    fs.writeFileSync(path.join(sbUploads, "sandbox-created.jpg"), "SANDBOX_LOCAL_JPG");

    // Simulate previous marker from old operational DB hash
    fs.writeFileSync(
      path.join(sbDir, ".sun89_dev_owner.json"),
      JSON.stringify({ baselineDbHash: "old_operational_hash_1234567890" })
    );

    const sbDbBefore = sha256Buffer(fs.readFileSync(sbDb));
    const logger = createSilentLogger();

    const res = prepareSandboxStorage({
      projectRoot: path.join(caseDir, "fake-repo"),
      sandboxDir: sbDir,
      dbPath: sbDb,
      uploadsDir: sbUploads,
      backupsDir: sbBackups,
      sourceDbPath: opDb,
      sourceUploadsDir: opUploads,
      logger,
    });

    assert.strictEqual(res.sandboxInitialized, false, "Existing non-empty sandbox DB must NOT be replaced");
    assert.ok(res.baselineMismatch, "Must detect operational DB baseline mismatch");
    assert.strictEqual(res.baselineMismatch.previousHash, "old_operational_hash_1234567890");
    assert.deepStrictEqual(res.syncResult.copied, ["shared-doc.pdf"]);
    assert.deepStrictEqual(res.syncResult.presentTargetOnly, ["sandbox-created.jpg"]);
    assert.ok(logger.logs.some((l) => l.level === "warn" && l.prefix === "[DB BASELINE]"));

    // Verify sandbox DB was not replaced or mutated
    const sbDbAfter = sha256Buffer(fs.readFileSync(sbDb));
    assert.strictEqual(sbDbAfter, sbDbBefore, "Persistent sandbox DB bytes must remain untouched");

    const checkDb = new DatabaseSync(sbDb, { readOnly: true });
    try {
      const sentinel = checkDb.prepare("SELECT value FROM sentinel_state WHERE key = 'marker'").get() as { value: string };
      assert.strictEqual(sentinel.value, "sandbox-custom-preserved-data");
    } finally {
      checkDb.close();
    }

    assert.strictEqual(typeof runSandboxServer, "function");
    assert.strictEqual(Array.isArray(extractReferencedDocumentStorageNames(sbDb)), true);
  });
});
