#!/usr/bin/env node
/**
 * Compile TypeScript Express backend (server/src/server.ts) to standalone ESM JS
 * at dist-server/server.mjs so shared hosting (Hostinger Node.js Web App) can run
 * `node dist-server/server.mjs` without needing tsx at runtime.
 */

import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);

let esbuildEntry;
try {
  esbuildEntry = require.resolve("esbuild", { paths: [projectRoot] });
} catch {
  const viteDir = path.dirname(require.resolve("vite/package.json", { paths: [projectRoot] }));
  esbuildEntry = require.resolve("esbuild", { paths: [viteDir, projectRoot] });
}

const { build } = await import(pathToFileURL(esbuildEntry).href);

await build({
  entryPoints: [path.join(projectRoot, "server/src/server.ts")],
  outfile: path.join(projectRoot, "dist-server/server.mjs"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  packages: "external",
  sourcemap: false,
  logLevel: "info",
});

console.log("[SUN89 Build] Backend compiled cleanly -> dist-server/server.mjs");
