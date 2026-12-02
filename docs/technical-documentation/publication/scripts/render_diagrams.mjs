import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const CATALOG_PATH =
  "C:\\Users\\mahes\\.gemini\\antigravity\\brain\\ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8\\scratch\\mermaid_catalog.json";
const MERMAID_JS_PATH = path.resolve(
  "docs/technical-documentation/publication/assets/supporting-assets/mermaid.min.js"
);
const OUT_DIR = path.resolve("docs/technical-documentation/publication/assets/diagrams");
const MANIFEST_PATH = path.resolve(
  "docs/technical-documentation/publication/assets/diagrams/manifest.json"
);

fs.mkdirSync(OUT_DIR, { recursive: true });

const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, "utf-8"));
const mermaidBundle = fs.readFileSync(MERMAID_JS_PATH, "utf-8");

function normalizeForPublication(item) {
  let code = item.code;
  const notes = [];

  if (item.id === "D-42-02") {
    code = code
      .replace("full; admin", "full, admin")
      .replace("uploader; messenger", "uploader, messenger")
      .replace("TTL 60s; preview", "TTL 60s, preview");
    notes.push("Replaced semicolons in sequence message text with commas for Mermaid v11 parser compatibility.");
  } else if (item.id === "D-47-01") {
    code = code
      .split("\n")
      .map((line) => {
        const m = line.match(/^(\s*.+?\s*-->\s*[^:]+:\s*)"(.+)"\s*$/);
        if (!m) return line;
        return m[1] + m[2].replace(/:\s*/g, " - ");
      })
      .join("\n");
    notes.push("Normalized quoted state transition edge labels for Mermaid v11 parser compatibility.");
  }
  return { code, notes };
}

const htmlShell = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { margin: 0; padding: 16px; background: #ffffff; font-family: "Inter", "Segoe UI", Arial, sans-serif; }
  svg { font-family: "Inter", "Segoe UI", Arial, sans-serif !important; }
</style>
</head>
<body>
<div id="mount"></div>
<script>${mermaidBundle}</script>
<script>
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: "loose",
    theme: "base",
    themeVariables: {
      fontFamily: "Inter, Segoe UI, Arial, sans-serif",
      fontSize: "13px",
      primaryColor: "#F1F5F9",
      primaryTextColor: "#0F172A",
      primaryBorderColor: "#334155",
      lineColor: "#475569",
      secondaryColor: "#E2E8F0",
      tertiaryColor: "#F8FAFC",
      clusterBkg: "#F8FAFC",
      clusterBorder: "#94A3B8",
      edgeLabelBackground: "#FFFFFF"
    },
    flowchart: { useMaxWidth: false, htmlLabels: false, curve: "basis", nodeSpacing: 30, rankSpacing: 40, padding: 14 },
    er: { useMaxWidth: false, layoutDirection: "TB", fontSize: 12, padding: 14 },
    sequence: { useMaxWidth: false, actorFontSize: 13, messageFontSize: 12, noteFontSize: 12 },
    state: { useMaxWidth: false, dividerMargin: 10, padding: 8 }
  });
</script>
</body>
</html>`;

const browser = await chromium.launch({
  executablePath: CHROME_PATH,
  headless: true,
  args: ["--no-sandbox", "--disable-gpu"],
});

const page = await browser.newPage({ viewport: { width: 2400, height: 1400 } });
await page.setContent(htmlShell, { waitUntil: "load" });

async function renderSvg(id, code) {
  return await page.evaluate(async ({ id, code }) => {
    const mount = document.getElementById("mount");
    mount.innerHTML = "";
    try {
      const renderId = "svg_" + id.replace(/[^a-zA-Z0-9_]/g, "_") + "_" + Math.floor(Math.random() * 10000);
      const { svg } = await mermaid.render(renderId, code);
      mount.innerHTML = svg;
      const svgEl = mount.querySelector("svg");
      if (!svgEl) return { ok: false, error: "No SVG returned" };
      const bbox = svgEl.getBoundingClientRect();
      let vb = svgEl.getAttribute("viewBox") || "";
      svgEl.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      svgEl.removeAttribute("style");
      let natW = Math.round(bbox.width);
      let natH = Math.round(bbox.height);
      if (vb) {
        const parts = vb.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
          natW = Math.round(parts[2]);
          natH = Math.round(parts[3]);
        }
      } else if (natW > 0 && natH > 0) {
        svgEl.setAttribute("viewBox", `0 0 ${natW} ${natH}`);
      }
      svgEl.removeAttribute("width");
      svgEl.removeAttribute("height");
      // Fix Mermaid v11 double-escaped XML entities (&amp;amp; -> &amp;, &amp;lt; -> &lt;, &amp;gt; -> &gt;)
      const cleanSvg = svgEl.outerHTML
        .replace(/&amp;amp;/g, "&amp;")
        .replace(/&amp;lt;/g, "&lt;")
        .replace(/&amp;gt;/g, "&gt;")
        .replace(/&amp;quot;/g, "&quot;");
      return { ok: true, svg: cleanSvg, width: natW, height: natH, viewBox: svgEl.getAttribute("viewBox") || "" };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    }
  }, { id, code });
}

const manifest = [];
let failures = 0;

for (const item of catalog) {
  const { code, notes } = normalizeForPublication(item);
  let res = await renderSvg(item.id, code);

  // If ultra-wide LR flowchart harms A4 readability, re-layout as TB in publication SVG while keeping portrait/landscape readable
  if (res.ok && res.width > 1550 && /^flowchart\s+LR\b/m.test(code)) {
    const tbCode = code.replace(/^flowchart\s+LR\b/m, "flowchart TB");
    const tbRes = await renderSvg(item.id + "_tb", tbCode);
    if (tbRes.ok && tbRes.width < res.width && tbRes.height <= 2200) {
      res = tbRes;
      notes.push("Re-oriented flowchart LR to TB for legible A4 label scaling (semantics & edges identical).");
    }
  }

  if (res.ok) {
    const outFile = `${item.id}.svg`;
    fs.writeFileSync(path.join(OUT_DIR, outFile), res.svg, "utf-8");
    const aspect = res.height > 0 ? Number((res.width / res.height).toFixed(2)) : 1;
    const landscapeRecommended = res.width > 950 && aspect >= 1.25;
    manifest.push({
      id: item.id,
      file: item.file,
      heading: item.heading,
      svgFile: outFile,
      width: res.width,
      height: res.height,
      aspect,
      landscapeRecommended,
      adapted: notes.length > 0,
      adaptNotes: notes,
    });
  } else {
    failures++;
    console.error(`FAILED ${item.id}: ${res.error}`);
    manifest.push({ id: item.id, file: item.file, error: res.error });
  }
}

await browser.close();
fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), "utf-8");
console.log(`RENDERED: ${catalog.length - failures}/${catalog.length}, FAILURES: ${failures}`);
console.log("LANDSCAPE_COUNT:", manifest.filter((m) => m.landscapeRecommended).length);
console.log("ADAPTED_COUNT:", manifest.filter((m) => m.adapted).length);
for (const m of manifest.filter((x) => x.width > 1300)) {
  console.log(`WIDE ${m.id}: ${m.width}x${m.height} (aspect=${m.aspect}) landscape=${m.landscapeRecommended}`);
}
