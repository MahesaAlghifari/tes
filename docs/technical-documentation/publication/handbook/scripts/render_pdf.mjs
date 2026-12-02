import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const specPath = process.argv[2];
if (!specPath) {
  console.error("Usage: node render_pdf.mjs <job_spec.json>");
  process.exit(1);
}

const jobs = JSON.parse(fs.readFileSync(specPath, "utf-8"));

const browser = await chromium.launch({
  executablePath: CHROME_PATH,
  headless: true,
  args: ["--no-sandbox", "--disable-gpu", "--font-render-hinting=none"],
});

for (const job of jobs) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 1600 } });
  const htmlUrl = "file:///" + path.resolve(job.htmlPath).replace(/\\/g, "/");
  await page.goto(htmlUrl, { waitUntil: "load", timeout: 120000 });
  await page.evaluate(() => document.fonts.ready);

  const pdfOptions = {
    path: job.outPdf,
    preferCSSPageSize: true,
    printBackground: true,
  };

  if (job.displayHeaderFooter) {
    pdfOptions.displayHeaderFooter = true;
    pdfOptions.headerTemplate = job.headerTemplate;
    pdfOptions.footerTemplate = job.footerTemplate;
  } else {
    pdfOptions.displayHeaderFooter = false;
  }

  await page.pdf(pdfOptions);
  await page.close();
  console.log(`CHROME_RENDERED: ${job.outPdf}`);
}

await browser.close();
