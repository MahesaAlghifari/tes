/**
 * Operator CLI: First Administrator Provisioning
 * Admin SUN89 — Biro Jasa Management System
 *
 * Recommended Usage (interactive masked TTY prompt, zero shell history exposure):
 *   npm run provision:admin
 *   or:
 *   npm run provision:admin -- --email admin@klien.co.id --nama "Nama Admin"
 *
 * Non-interactive automation (read password from a protected file with mode 0600):
 *   npx tsx scripts/provision-admin.ts --email admin@klien.co.id --nama "Nama Admin" --password-stdin < /path/to/protected-secret.txt
 *
 * Security Invariants:
 * - Interactive masked TTY prompt is the primary password input mechanism.
 * - Never recommends inline `echo password | ...` or inline shell secrets.
 * - Disallows plaintext `--password <value>` CLI flag to avoid process-list leakage.
 * - Never logs password, hash, or salt.
 * - Rejects execution if any administrator already exists.
 */

import fs from "node:fs";
import readline from "node:readline";
import { CONFIG } from "../server/src/config/env";
import { closeDb, initDatabase } from "../server/src/database/db";
import { seedMasterData } from "../server/src/database/seed";
import { provisionFirstAdmin } from "../server/src/services/adminProvisioningService";

function getArgValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length && !args[idx + 1].startsWith("--")) {
    return args[idx + 1];
  }
  const eqPrefix = `${flag}=`;
  const eqArg = args.find((a) => a.startsWith(eqPrefix));
  return eqArg ? eqArg.slice(eqPrefix.length) : undefined;
}

function promptText(question: string): Promise<string> {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

function promptMaskedPassword(question: string): Promise<string> {
  return new Promise((resolve) => {
    if (!process.stdin.isTTY) {
      resolve("");
      return;
    }
    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = Boolean((stdin as any).isRaw);
    if (typeof (stdin as any).setRawMode === "function") {
      (stdin as any).setRawMode(true);
    }
    stdin.resume();
    stdin.setEncoding("utf8");

    let value = "";
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === "\r" || c === "\n" || c === "\u0004") {
          if (typeof (stdin as any).setRawMode === "function") {
            (stdin as any).setRawMode(wasRaw);
          }
          stdin.pause();
          stdin.removeListener("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (c === "\u0003") {
          process.stdout.write("\n");
          process.exit(130);
        }
        if (c === "\u007f" || c === "\b") {
          if (value.length > 0) value = value.slice(0, -1);
        } else {
          value += c;
        }
      }
    };
    stdin.on("data", onData);
  });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  if (args.some((a) => a === "--password" || a.startsWith("--password="))) {
    throw new Error(
      "[SECURITY] Flag '--password' pada argumen CLI dilarang. Gunakan prompt TTY interaktif atau '--password-stdin' dari file terlindungi."
    );
  }

  let email = getArgValue(args, "--email") ?? process.env.PROVISION_ADMIN_EMAIL ?? "";
  let nama = getArgValue(args, "--nama") ?? getArgValue(args, "--name") ?? process.env.PROVISION_ADMIN_NAME ?? "";
  const noHp = getArgValue(args, "--phone") ?? getArgValue(args, "--no-hp") ?? process.env.PROVISION_ADMIN_PHONE;
  const wilayah = getArgValue(args, "--wilayah") ?? process.env.PROVISION_ADMIN_WILAYAH;

  console.log(`[SUN89 Provisioning] Target database: ${CONFIG.DB_PATH}`);

  if (!email.trim() && process.stdin.isTTY) {
    email = await promptText("Email Administrator Pertama: ");
  }
  if (!nama.trim() && process.stdin.isTTY) {
    nama = await promptText("Nama Lengkap Administrator: ");
  }

  let password = "";
  if (args.includes("--password-stdin")) {
    password = fs.readFileSync(0, "utf8").replace(/\r?\n$/, "");
  } else if (process.stdin.isTTY) {
    password = await promptMaskedPassword("Password Administrator (min 10 karakter): ");
    const confirm = await promptMaskedPassword("Konfirmasi Password Administrator: ");
    if (password !== confirm) {
      throw new Error("Konfirmasi password tidak cocok.");
    }
  } else if (process.env.PROVISION_ADMIN_PASSWORD) {
    console.warn(
      "[SUN89 Security Notice] Menggunakan PROVISION_ADMIN_PASSWORD dari environment. Hindari penulisan credential inline di command history dan hapus variabel setelah selesai."
    );
    password = process.env.PROVISION_ADMIN_PASSWORD;
  }

  // Clear env copy immediately after reading into local scope
  if (process.env.PROVISION_ADMIN_PASSWORD !== undefined) {
    delete process.env.PROVISION_ADMIN_PASSWORD;
  }

  const db = initDatabase({ runSchema: true, allowOperationalWrite: true });
  try {
    seedMasterData(db);
    const created = provisionFirstAdmin(
      { email, nama, password, noHp, wilayah },
      db
    );
    password = "";
    console.log("[SUN89 Provisioning] Administrator pertama berhasil dibuat:");
    console.log(`  Database   : ${CONFIG.DB_PATH}`);
    console.log(`  User ID    : ${created.userId}`);
    console.log(`  Employee ID: ${created.employeeId}`);
    console.log(`  Email      : ${created.email}`);
    console.log(`  Nama       : ${created.nama}`);
    console.log(`  Role       : ${created.role}`);
  } finally {
    closeDb();
  }
}

main().catch((err) => {
  console.error("[SUN89 Provisioning ERROR]", err?.message || err);
  process.exit(1);
});
