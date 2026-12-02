import os from "node:os";
import path from "node:path";
import { defineConfig, devices } from "@playwright/test";

function resolveSafeE2eBaseUrl(): string {
  const raw = process.env.E2E_BASE_URL || process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";
  const parsed = new URL(raw);
  const allowedHosts = new Set(["localhost", "127.0.0.1"]);
  if (!allowedHosts.has(parsed.hostname)) {
    throw new Error(
      `[PLAYWRIGHT SAFETY GUARD] E2E baseURL must target localhost/127.0.0.1 only (got '${raw}').`
    );
  }
  if (parsed.port === "3010" || parsed.port === "3011") {
    throw new Error(
      `[PLAYWRIGHT SAFETY GUARD] Refused E2E execution against protected OPDB verification port ${parsed.port}.`
    );
  }
  return raw;
}

const E2E_BASE_URL = resolveSafeE2eBaseUrl();

export default defineConfig({
  testDir: "./e2e",
  outputDir: path.join(os.tmpdir(), "sun89-playwright-results"),
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: "list",
  timeout: 60000,
  use: {
    baseURL: E2E_BASE_URL,
    trace: "off",
    headless: true,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
});
