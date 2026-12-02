import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getRouteMeta } from "../src/app/config/routeConfig";
import {
  BIAYA_LAYANAN_ALIAS_MAP,
  buildBiayaLayananCatalogFromServices,
  type ServiceItem,
} from "../src/app/data/serviceStore";

import {
  isGeneralCategoryDirty,
  isRegionalCategoryDirty,
  mergeGeneralCategorySlice,
  mergeRegionalCategorySlice,
  cloneGeneralSnapshot,
  type GeneralWorkspaceSnapshot,
} from "../src/app/components/estimation/workspaceCategoryDrafts";
import { resolveTemplateGeneralCostComponents } from "../src/domain/estimation/generalRulesHelpers";
import { DEFAULT_R4_ANNUAL_TEMPLATE, DEFAULT_R2_ANNUAL_TEMPLATE } from "../src/domain/estimation/defaultTemplates";

test("Biaya Layanan Catalog Landing, Workspace V4 Integrated Header, Category Read/Edit, Locked Sidebar & Live Preview Rail Contracts", async (t) => {
  const root = process.cwd();
  const appSrc = fs.readFileSync(path.resolve(root, "src/app/App.tsx"), "utf8");
  const biayaSrc = fs.readFileSync(path.resolve(root, "src/app/components/BiayaLayanan.tsx"), "utf8");
  const catalogSrc = fs.readFileSync(path.resolve(root, "src/app/components/estimation/BiayaLayananCatalogView.tsx"), "utf8");
  const catPanelsSrc = fs.readFileSync(path.resolve(root, "src/app/components/estimation/WorkspaceCategoryPanels.tsx"), "utf8");
  const modeBarSrc = fs.readFileSync(path.resolve(root, "src/app/components/estimation/CategoryModeBar.tsx"), "utf8");
  const previewSrc = fs.readFileSync(path.resolve(root, "src/app/components/estimation/EstimationLivePreviewSidebar.tsx"), "utf8");
  const regionalSrc = fs.readFileSync(path.resolve(root, "src/app/components/estimation/WorkspaceRegionalTariffPanels.tsx"), "utf8");
  const simSrc = fs.readFileSync(path.resolve(root, "src/app/components/estimation/WorkspaceSimulationPanel.tsx"), "utf8");
  const helpersSrc = fs.readFileSync(path.resolve(root, "src/app/components/estimation/workspaceHelpers.ts"), "utf8");
  const generalHelpersSrc = fs.readFileSync(path.resolve(root, "src/domain/estimation/generalRulesHelpers.ts"), "utf8");

  await t.test("1. routeConfig keeps /master-data/biaya-layanan distinct from /master-data/biaya-layanan/:service", () => {
    const rootMeta = getRouteMeta("/master-data/biaya-layanan");
    assert.strictEqual(rootMeta.title, "Biaya Layanan");
    assert.deepEqual(rootMeta.breadcrumbs, ["Master Data", "Biaya Layanan"]);

    const trailingMeta = getRouteMeta("/master-data/biaya-layanan/");
    assert.strictEqual(trailingMeta.title, "Biaya Layanan");
    assert.deepEqual(trailingMeta.breadcrumbs, ["Master Data", "Biaya Layanan"]);

    const svcMeta = getRouteMeta("/master-data/biaya-layanan/perpanjangan-5-tahun");
    assert.strictEqual(svcMeta.title, "Biaya Layanan - Perpanjangan 5 Tahun");
    assert.deepEqual(svcMeta.breadcrumbs, ["Master Data", "Biaya Layanan", "Perpanjangan 5 Tahun"]);

    const customSlugMeta = getRouteMeta("/master-data/biaya-layanan/layanan-khusus-baru");
    assert.strictEqual(customSlugMeta.title, "Biaya Layanan - Layanan Khusus Baru");
    assert.deepEqual(customSlugMeta.breadcrumbs, ["Master Data", "Biaya Layanan", "Layanan Khusus Baru"]);
  });

  await t.test("2. Front Catalog is restored when no :service slug is present", () => {
    assert.ok(biayaSrc.includes("const isCatalogView = !rawService;"));
    assert.ok(biayaSrc.includes("<BiayaLayananCatalogView"));
    assert.ok(appSrc.includes("const hasBiayaServiceSlug = Boolean(rawBiayaPathService);"));
    assert.ok(appSrc.includes("const isBiayaWorkspace = isBiayaLayananRoute && hasBiayaServiceSlug;"));

    assert.ok(catalogSrc.includes('id="catalog-search-input"'));
    assert.ok(catalogSrc.includes('id="btn-catalog-refresh"'));
    assert.ok(catalogSrc.includes('id="catalog-detail-panel"'));
    assert.ok(catalogSrc.includes("Tarif Jasa R2"));
    assert.ok(catalogSrc.includes("Tarif Jasa R4"));
    assert.ok(catalogSrc.includes("Tarif Khusus"));
    assert.strictEqual(catalogSrc.includes('id="btn-catalog-top-open-workspace"'), false);
    assert.strictEqual(catalogSrc.includes('id="catalog-category-filter"'), false);
    assert.strictEqual(catalogSrc.includes('id="catalog-status-filter"'), false);
    assert.strictEqual(catalogSrc.includes("Kelola Master Layanan"), false);
    assert.strictEqual(catalogSrc.includes("ArrowRight"), false);
    assert.strictEqual(catalogSrc.includes("ChevronRight"), false);
    assert.ok(catalogSrc.includes('data-open-workspace={meta.key}'));
  });

  await t.test("3. Workspace Header integrates Back button + combined module/service title and removes global edit controls", () => {
    assert.ok(appSrc.includes('aria-label="Breadcrumb"'), "Global breadcrumb must remain in AppShell for Catalog & other modules");
    assert.ok(appSrc.includes("!isBiayaWorkspace && displayedBreadcrumbs"), "AppShell breadcrumb must be hidden inside Biaya Layanan Workspace");
    assert.strictEqual(appSrc.includes("WorkspaceServiceSwitcher"), false, "Service switcher dropdown must be removed from AppHeader");
    assert.strictEqual(biayaSrc.includes("WorkspaceServiceSwitcher"), false, "Service switcher dropdown must be removed from Workspace");
    assert.ok(appSrc.includes('id="btn-back-to-catalog"') && appSrc.includes("Kembali ke Biaya Layanan"));
    assert.ok(appSrc.includes('id="workspace-service-title"') && appSrc.includes("Biaya Layanan – {currentBiayaServiceLabel}"));
    assert.strictEqual(biayaSrc.includes('id="workspace-top-header"'), false, "Separate workspace toolbar must be removed");
    assert.strictEqual(biayaSrc.includes("Tersinkron"), false, "Global Tersinkron indicator must be removed");
    assert.strictEqual(biayaSrc.includes("Reset Draft"), false, "Global Reset Draft button must be removed");
    assert.strictEqual(biayaSrc.includes("Simpan Aturan Estimasi"), false, "Global Simpan Aturan Estimasi button must be removed");
  });

  await t.test("4. AppShell Sidebar locks at 64px collapsed & disables module navigation inside Workspace, restores outside", () => {
    assert.ok(appSrc.includes("width: isBiayaWorkspace ? 64 : isSidebarOpen ? 280 : 80"));
    assert.ok(appSrc.includes("isSidebarOpen={isBiayaWorkspace ? false : isSidebarOpen}"));
    assert.ok(appSrc.includes("isNavigationLocked={isBiayaWorkspace}"));
    assert.ok(appSrc.includes('data-nav-locked={isNavigationLocked ? "true" : undefined}'));
    assert.ok(appSrc.includes("{!isBiayaWorkspace && ("), "Desktop collapse toggle must be hidden inside Workspace");
    assert.ok(appSrc.includes('data-sidebar-locked={isBiayaWorkspace ? "true" : "false"}'));
    assert.ok(appSrc.includes("title={!isSidebarOpen ?") && appSrc.includes("item.label"), "Collapsed sidebar icons must expose tooltips");
    assert.ok(biayaSrc.includes("loadedServiceKeyRef"));
    assert.ok(biayaSrc.includes("isDirtyGeneralRef"));
    assert.ok(biayaSrc.includes("setNavigationGuard("));
    assert.ok(biayaSrc.includes("requestNavigate("));
  });

  await t.test("5. Scroll isolation, Live Preview Icon Rail, Per-Category Read/Edit Mode, B1/B2 & Formula Lock contracts", () => {
    assert.ok(appSrc.includes("overflow-hidden flex flex-col"));
    assert.ok(biayaSrc.includes('id="workspace-center-scroll"') && biayaSrc.includes("overflow-y-auto overflow-x-hidden"));
    assert.ok(biayaSrc.includes("const [previewOpen, setPreviewOpen] = useState<boolean>(false);"), "Live Preview must start collapsed as right icon rail");
    assert.ok(previewSrc.includes('id="live-preview-rail"') && previewSrc.includes('id="btn-toggle-preview"'));
    assert.ok(previewSrc.includes('id="live-preview-panel"') && previewSrc.includes('id="live-preview-draft-indicator"'));

    // Mode Baca & Mode Edit controls per category + Category switch guard + Simulation always active
    assert.ok(modeBarSrc.includes('data-category-mode={isEditing ? "edit" : "read"}'));
    assert.ok(modeBarSrc.includes("Reset") && modeBarSrc.includes("Edit") && modeBarSrc.includes("Batal") && modeBarSrc.includes("Simpan Perubahan"));
    assert.ok(biayaSrc.includes('id="workspace-category-guard-dialog"'));
    assert.ok(catPanelsSrc.includes("showEditButton={false}"), "Category C header must omit Edit button");
    assert.ok(catPanelsSrc.includes('id={`switch-comp-use-${row.id}`}'), "Category C must use single Gunakan di Estimasi switch");
    assert.ok(catPanelsSrc.includes("Gunakan di Estimasi") && catPanelsSrc.includes("Formula") && catPanelsSrc.includes("Edit Formula"));
    assert.strictEqual(catPanelsSrc.includes("✓ Rincian"), false, "Category C must remove ✓ Rincian toggle");
    assert.strictEqual(catPanelsSrc.includes("∑ Total"), false, "Category C must remove ∑ Total toggle");
    assert.strictEqual(catPanelsSrc.includes("Tidak berlaku"), false, "Category C must remove Tidak berlaku (R2)/(R4)");
    assert.strictEqual(catPanelsSrc.includes("Edit Rumus"), false, "Must use Edit Formula consistently");
    assert.strictEqual(catPanelsSrc.includes("njkbMutasiMasuk"), false, "Mutasi Masuk UI must not show NJKB");
    assert.strictEqual(catPanelsSrc.includes("njkbMutasiKeluar"), false, "Mutasi Keluar UI must not show NJKB");
    assert.ok(
      catPanelsSrc.includes("switch-b2-${dt.settingKey}") &&
        catPanelsSrc.includes("TAB_B_DATE_INPUT_DEFS") &&
        generalHelpersSrc.includes("pkbBerlakuSdShowInForm") &&
        generalHelpersSrc.includes("masaBerlakuStnkShowInForm")
    );
    assert.ok(simSrc.includes('id="btn-reset-simulation"') && simSrc.includes("Input Selalu Aktif"));

    // A3 Master Nominal (0 toggles) & B2 (2 choices: Manual vs Master Nominal)
    assert.ok(catPanelsSrc.includes('data-b1-no-toggle="true"'));
    assert.strictEqual(catPanelsSrc.includes("switch-general-"), false);
    assert.ok(catPanelsSrc.includes("Manual (Isi di Order)"));
    assert.ok(catPanelsSrc.includes("Master Nominal"));
    assert.strictEqual(catPanelsSrc.includes("NOMINAL_SOURCE_MODE_OPTIONS"), false);

    // Category D & E omit Harga Dasar / Sumber column, Category A shows all variables without A3 group dividers
    assert.strictEqual(catPanelsSrc.includes("Harga Dasar"), false, "Mutasi Masuk/Keluar UI must not show Harga Dasar");
    assert.strictEqual(catPanelsSrc.includes("<span>Sumber</span>"), false, "Mutasi Masuk/Keluar UI must not show Sumber column");
    assert.strictEqual(catPanelsSrc.includes("Pajak Kendaraan"), false, "Master Nominal A3 must remove Pajak Kendaraan divider");
    assert.strictEqual(catPanelsSrc.includes("SWDKLLJ & PNBP Samsat"), false, "Master Nominal A3 must remove SWDKLLJ & PNBP Samsat divider");
    assert.strictEqual(catPanelsSrc.includes("requiresAdminStnkTnkb"), false, "Category A must not hide Admin STNK/TNKB parameters");

    // Unified Tarif & Biaya Operasional table without A/B tab separation
    assert.ok(helpersSrc.includes('id: "TJOP"') && helpersSrc.includes("Tarif & Biaya Operasional"));
    assert.ok(regionalSrc.includes('id="table-tarif-operasional-unified"'));
    assert.ok(regionalSrc.includes('id="btn-open-edit-massal"'));
    assert.ok(regionalSrc.includes('id="modal-edit-single-samsat"'));
    assert.strictEqual(regionalSrc.includes("tab-section-tarif-jasa"), false, "Must remove Tarif Jasa tab separation");
    assert.strictEqual(regionalSrc.includes("tab-section-biaya-operasional"), false, "Must remove Biaya Operasional tab separation");

    // BuatOrder checks both date visibility settings without wiping stored dates
    const buatOrderSrc = fs.readFileSync(path.resolve(root, "src/app/components/BuatOrder.tsx"), "utf8");
    assert.ok(buatOrderSrc.includes("showPkbDateInForm") && buatOrderSrc.includes("showStnkDateInForm"));
  });

  await t.test("6. Dynamic service catalog builder covers all seeded services & aliases consistently", () => {
    const sampleServices: ServiceItem[] = [
      { id: "svc-perp-1th", kode_layanan: "PERP_1THN", nama_layanan: "Perpanjangan 1 Tahun", deskripsi: "", requirements: [], status_aktif: 1, urutan: 1 },
      { id: "svc-perp-5th", kode_layanan: "PERP_5THN", nama_layanan: "Perpanjangan 5 Tahun", deskripsi: "", requirements: [], status_aktif: 1, urutan: 2 },
      { id: "svc-lainnya", kode_layanan: "LAINNYA", nama_layanan: "Lainnya", deskripsi: "", requirements: [], status_aktif: 0, urutan: 8 },
    ];
    const built = buildBiayaLayananCatalogFromServices(sampleServices);
    assert.strictEqual(built.length, 3);
    assert.strictEqual(built[0].key, "perpanjangan-1-tahun");
    assert.strictEqual(built[1].key, "perpanjangan-5-tahun");
    assert.strictEqual(built[2].status_aktif, 0);
    assert.strictEqual(BIAYA_LAYANAN_ALIAS_MAP["perpanjangan-5"], "perpanjangan-5-tahun");
  });

  await t.test("7. Per-category draft slicing isolates A/B/C/D/E and TJ/OP without cross-category leaks or resets", () => {
    const mkVehicleDraft = (tpl: typeof DEFAULT_R4_ANNUAL_TEMPLATE) => ({
      koefDenda: "48",
      pembagiBulan: "12",
      swdklljPokok: String(tpl.swdklljPokok),
      dendaSwdkllj: String(tpl.dendaSwdklljPokok),
      biayaCetakSkp: String(tpl.biayaCetakSkp),
      adminStnk: String(tpl.adminStnk ?? 0),
      adminTnkb: String(tpl.adminTnkb ?? 0),
      opsenPkbNominal: String(tpl.opsenPkbNominal ?? 0),
      njkbMutasiMasuk: "0",
      njkbMutasiKeluar: "0",
      components: tpl.components.map((c) => ({ ...c })),
      generalCostComponents: resolveTemplateGeneralCostComponents(tpl),
      serviceFeeInputSettings: { tarifJasaShowInForm: true, antarSajaShowInForm: true, jemputSajaShowInForm: true, antarJemputShowInForm: true },
      savedIncludesInTotal: {},
    });

    const baseline: GeneralWorkspaceSnapshot = {
      Mobil: mkVehicleDraft(DEFAULT_R4_ANNUAL_TEMPLATE),
      Motor: mkVehicleDraft(DEFAULT_R2_ANNUAL_TEMPLATE),
      selectedComponents: { "mutasi-masuk-1": true, "mutasi-keluar-1": false },
      selectedComponentsR2: { "mutasi-masuk-1": false, "mutasi-keluar-1": true },
      mutasiPrices: {},
    };

    const edited = cloneGeneralSnapshot(baseline);
    // Edit Category A (koefDenda) AND Category B (PKB nominalSourceMode -> fixed) concurrently
    edited.Motor.koefDenda = "60";
    edited.Mobil.generalCostComponents = edited.Mobil.generalCostComponents!.map((g) =>
      g.variableKey === "pkb" ? { ...g, nominalSourceMode: "fixed" as const } : g
    );

    assert.strictEqual(isGeneralCategoryDirty(edited, baseline, "A"), true);
    assert.strictEqual(isGeneralCategoryDirty(edited, baseline, "B"), true);
    assert.strictEqual(isGeneralCategoryDirty(edited, baseline, "C"), false);

    // Save Category B payload ONLY: must keep A at baseline (48), save B (fixed)
    const savedBOnly = mergeGeneralCategorySlice({
      source: edited,
      target: baseline,
      category: "B",
    });
    assert.strictEqual(savedBOnly.Motor.koefDenda, "48");
    assert.strictEqual(
      savedBOnly.Mobil.generalCostComponents!.find((g) => g.variableKey === "pkb")?.nominalSourceMode,
      "fixed"
    );

    // Reset Category A ONLY on edited draft: A returns to 48, B remains dirty (fixed)
    const resetAOnly = mergeGeneralCategorySlice({
      source: baseline,
      target: edited,
      category: "A",
    });
    assert.strictEqual(resetAOnly.Motor.koefDenda, "48");
    assert.strictEqual(
      resetAOnly.Mobil.generalCostComponents!.find((g) => g.variableKey === "pkb")?.nominalSourceMode,
      "fixed"
    );

    // Unified Regional TJOP slicing preserves separate Jasa R2/R4 and Courier R2/R4 fields cleanly
    const baseStd = { biayaJasaR2: "200000", biayaJasaR4: "250000", biayaAntarSaja: "50000", biayaJemputSaja: "50000", biayaAntarJemput: "50000" };
    const editStd = { ...baseStd, biayaJasaR2: "225000", biayaAntarSaja: "65000" };
    const baseRow = {
      biayaJasaLengkap: "250000", jasaLengkapEnabled: true, biayaJasaR4: "250000", jasaR4Enabled: true, biayaJasaR2: "200000", jasaR2Enabled: true,
      biayaAntarSaja: "50000", biayaJemputSaja: "50000", biayaAntarJemput: "50000", antarJemputEnabled: true, antarJemputIncludesInTotal: true,
    };
    const editRow = { ...baseRow, biayaJasaR2: "230000", biayaAntarSaja: "70000" };
    assert.strictEqual(isRegionalCategoryDirty({ currentStd: editStd, baselineStd: baseStd, currentSamsat: editRow, baselineSamsat: baseRow, category: "TJ" }), true);
    assert.strictEqual(isRegionalCategoryDirty({ currentStd: editStd, baselineStd: baseStd, currentSamsat: editRow, baselineSamsat: baseRow, category: "OP" }), true);
    assert.strictEqual(isRegionalCategoryDirty({ currentStd: editStd, baselineStd: baseStd, currentSamsat: editRow, baselineSamsat: baseRow, category: "TJOP" }), true);

    const savedTjop = mergeRegionalCategorySlice({ sourceStd: editStd, targetStd: baseStd, sourceSamsat: editRow, targetSamsat: baseRow, category: "TJOP" });
    assert.strictEqual(savedTjop.std.biayaJasaR2, "225000");
    assert.strictEqual(savedTjop.std.biayaAntarSaja, "65000");
    assert.strictEqual(savedTjop.samsat.biayaJasaR2, "230000");
    assert.strictEqual(savedTjop.samsat.biayaAntarSaja, "70000");
    assert.strictEqual(savedTjop.std.biayaJasaR4, "250000");
    assert.strictEqual(savedTjop.std.biayaJemputSaja, "50000");
  });
});
