# SUN89 — UX Design Exploration: Alternative Table Layouts for Harga Dasar Samsat

**Date:** 2026-11-26  
**Scope:** Design Exploration Only (Zero changes to production components, pricing logic, APIs, tests, or databases)  
**Domain Dataset:** `515` Samsat / regions × `29` pricing components (`18` Mutasi Keluar `MK-01`..`MK-18` + `11` Mutasi Masuk `MM-01`..`MM-11`) × `2` vehicle types (`Mobil (R4)` & `Motor (R2)`)  
**Current UI Reference:** Unified header/filter panel + 31-column horizontal matrix (`step_81_shot_1.png`, [HargaDasarSamsat.tsx](file:///d:/Project%20Sun89Biro%20Jasa/Be/sun89-birojasa-be/src/app/components/HargaDasarSamsat.tsx))  
**Isolated Interactive Prototype:** [harga_dasar_ux_prototypes.html](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/harga_dasar_ux_prototypes.html) *(uses illustrative **DESIGN SAMPLE** numbers only — completely isolated from production app and repository build)*

---

## 1. Current UI Problems

Based on the latest rendered desktop (`1440px`) and mobile (`390px`) implementation and `masterCatalog.ts` (`29` components):

1. **Severe Horizontal Column Competition (~4,500px Matrix Width):**  
   At `1440px` desktop (sidebar + `256px` left sticky + `88px` right sticky), only **5 of 29 pricing columns** (*Legalisir, Hadir, Legalisir CF, Cek Fisik, Bantuan*) are visible simultaneously. All `24` remaining columns—including **all `11` Mutasi Masuk** items (*Cetak Notice, Cetak STNK, Cetak Plat, Daftar BPKB*, etc.)—require continuous horizontal scrolling.
2. **Poor Single-Samsat Scanability:**  
   Inspecting a single office's complete `29`-component tariff profile forces scrolling ~4,000px horizontally OR clicking `Edit` just to read values inside a modal dialog.
3. **Difficult Cross-Region Comparison on Far Columns:**  
   Comparing *Cetak STNK* (`MM-10`) across `27` Samsats in Jawa Barat requires scrolling right past `25` unrelated columns and scrolling vertically through paginated rows while losing column proximity to the office name.
4. **Sticky Column Viewport Consumption:**  
   Pinning both left (`Nama Samsat`) and right (`Aksi`) consumes `344px` on desktop (`256 + 88`) and `208px` on `390px` mobile, leaving narrow horizontal windows (`147px` on mobile) for scrolling through `29` components.
5. **Cumbersome Multi-Value Editing:**  
   In the matrix, inline comparison against `STANDAR NASIONAL` requires tracking vertical column alignment up to row 1 (which scrolls out of view once scrolled down through 25 rows), and editing requires opening a separate modal overlay that hides the main list.
6. **Density Over Comprehension:**  
   Flat presentation of `29` homogeneous columns obscures meaningful operational sub-groups (e.g., *Legalisir/Berkas* vs *Cek Fisik/Hadir* vs *Loket Pembukuan/TU* vs *Penerbitan STNK/BPKB/Plat*).

---

## 2. Four Alternative Design Concepts (+ Visual Proposals)

> **Design Sample Notice:** All wireframes below and inside [harga_dasar_ux_prototypes.html](file:///C:/Users/mahes/.gemini/antigravity/brain/ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8/harga_dasar_ux_prototypes.html) use representative placeholder amounts purely to illustrate hierarchy and spacing. They do not alter or represent actual database rates.

All four options preserve the unified top panel (`Harga Dasar Samsat` title, summary strip `515 Samsat • 29 Komponen • Tarif Khusus`, `Tambah Komponen`, `Atur Harga Standar`, `Mobil (R4)` / `Motor (R2)` switcher, Province dropdown, `Hanya Tarif Khusus` toggle, and Search input) and preserve all SUN89 capabilities.

---

### Option A — Improved Grouped Matrix Table

#### Concept & Access to 29 Components Without Excessive Width
Keeps the regional matrix structure, but instead of dumping all `29` columns horizontally at once, introduces **logical component group pills & collapsible/focusable category views** right in the matrix toolbar:
- **Level-1 Split:** Toggleable focus chips (`Semua (29)` | `Mutasi Keluar: Berkas & Fisik (7)` | `Mutasi Keluar: Loket & Cetak (11)` | `Mutasi Masuk: Pendaftaran & Nopol (6)` | `Mutasi Masuk: BPKB, STNK & Plat (5)`), or `Mutasi Keluar (18)` vs `Mutasi Masuk (11)`.
- **Default State:** Displays one focused sub-group (`5–7` columns) fitting comfortably inside `1440px` / `1280px` **with almost zero horizontal scroll**, while keeping one-click access to switch groups or expand `"Semua 29 Kolom"`.
- **Standar Nasional Pinned Sticky Row:** `STANDAR NASIONAL` sticks right beneath `thead` (`top: headerHeight`) during vertical scroll so users always see baseline rates directly above regional rows, and regional override cells display subtle inline variance chips (`+25rb` / `+30rb`).

```text
+---------------------------------------------------------------------------------------------------+
| [Unified Panel] Harga Dasar Samsat | 515 Samsat • 29 Komponen • 14 Khusus | [+Tambah] [Standar]  |
| [Mobil (R4) | Motor (R2)]  [Semua Provinsi v]  [x Hanya Tarif Khusus]  [Search Samsat...]        |
+---------------------------------------------------------------------------------------------------+
| Fokus Grup: [Mutasi Keluar: Berkas (5)*] [Loket (13)] [Mutasi Masuk: Berkas (6)] [Cetak (5)] [All]|
+------------------------+--------------+--------------+--------------+--------------+--------------+
| Nama Samsat / Provinsi |   Legalisir  |    Hadir     |  Cek Fisik   | Cek Fiskal   |         Aksi |
+========================+==============+==============+==============+==============+==============+
| [PINNED] STANDAR NAS.  |  Rp 150.000  |  Rp 100.000  |  Rp 120.000  |  Rp 200.000  |       [Atur] |
+------------------------+--------------+--------------+--------------+--------------+--------------+
| Samsat Jakarta Selatan | • Rp 175.000 |  Rp 100.000  | • Rp 150.000 |  Rp 200.000  |       [Edit] |
| DKI Jakarta  [Khusus]  |       (+25rb)|              |       (+30rb)|              |              |
+------------------------+--------------+--------------+--------------+--------------+--------------+
```

- **How Filters, R4/R2, Details & Editing Work:**
  - `Mobil (R4)` / `Motor (R2)`, Province, `Hanya Tarif Khusus`, and Search filter the matrix rows immediately; group tabs switch visible columns cleanly without losing current search/province filters.
  - Clicking `Edit` opens the existing per-Samsat modal (or optional inline row edit on desktop).
- **Desktop / Tablet / Mobile Behavior:**
  - **Desktop (`1440px` / `1280px`):** `5–6` focused columns fit inside viewport with zero horizontal scroll (`Semua (29)` retains horizontal scroll fallback).
  - **Tablet (`768px`):** Sub-group tabs wrap neatly; `3–4` pricing columns visible + clean horizontal scroll.
  - **Mobile (`390px`):** Shows focused group pills + horizontal matrix scroll (fewer columns to swipe than `29`).

---

### Option B — Samsat List + Pricing Detail Panel (Master-Detail)

#### Concept & Evaluation for Individual Tariff Management
Eliminates horizontal table scrolling entirely by splitting the workspace below the unified top panel into two coordinated panes:
- **Left Pane (`320px–340px`, Master List):**
  - Pinned top entry: **`STANDAR NASIONAL (Mobil / Motor)`** (`Acuan seluruh 515 Samsat`).
  - Paginated/virtualized searchable list of the `515` filtered Samsat offices displaying **Samsat Name**, **Province**, and **`N Khusus` / `Standar`** pill.
- **Right Pane (`flex-1`, Pricing Detail Workspace):**
  - Selected Samsat header (`Samsat Jakarta Selatan — DKI Jakarta`) + quick actions (`Reset ke Standar`, `Simpan Perubahan`).
  - Clear **`Mobil (R4)` / `Motor (R2)`** context indicator (synced with top switcher).
  - All **`29` pricing components** organized vertically into clean collapsible accordions/sections (**Mutasi Keluar (18)** & **Mutasi Masuk (11)** — optionally split into sub-groups), each row showing **4 aligned columns**:
    1. Component Name & Code (`MK-01`)
    2. **National Standard Reference** (`Std: Rp 150.000`)
    3. **Direct Inline Editable / Displayed Samsat Tariff** (`Rp 175.000`)
    4. **Override Status / Variance** (`Khusus +25rb` vs `Standar`, plus 1-click Reset icon)

```text
+---------------------------------------------------------------------------------------------------+
| [Unified Panel] Harga Dasar Samsat | 515 Samsat • 29 Komponen • 14 Khusus | [+Tambah] [Standar]  |
| [Mobil (R4) | Motor (R2)]  [Semua Provinsi v]  [x Hanya Tarif Khusus]  [Search Samsat...]        |
+------------------------------------+--------------------------------------------------------------+
| DAFTAR SAMSAT (515)       Hal 1/21 | SAMSAT JAKARTA SELATAN — DKI Jakarta                        |
+------------------------------------+ [Mobil R4 Active]         [Reset R4]  [Simpan Perubahan]     |
| [★ STANDAR NASIONAL (Mobil)] Acuan |--------------------------------------------------------------|
|------------------------------------| ▾ Mutasi Keluar (18 Komponen)            3 Khusus / 15 Std  |
| > Samsat Jakarta Selatan  [3 Khs]  | Legalisir  (MK-01) | Std: Rp 150.000 | [Rp 175.000] | +25rb |
|   DKI Jakarta                      | Hadir      (MK-02) | Std: Rp 100.000 | [Rp 100.000] | Std   |
|------------------------------------| Cek Fisik  (MK-04) | Std: Rp 120.000 | [Rp 150.000] | +30rb |
|   Samsat Bekasi           [1 Khs]  |--------------------------------------------------------------|
|   Jawa Barat                       | ▸ Mutasi Masuk (11 Komponen)             11/11 Standar       |
|------------------------------------|   (klik untuk buka/tutup rincian)                            |
|   Samsat Aceh Barat      [Standar] |                                                              |
+------------------------------------+--------------------------------------------------------------+
```

- **Does Option B Make Individual Tariff Management Easier?**  
  **Yes — dramatically.** Today an admin must scroll 29 columns OR click `Edit` to open a modal that isolates one Samsat anyway. With Master-Detail, inspecting and editing any office's 29 components requires **1 click** in the left list (zero modal open/close cycles, zero horizontal scrolling, immediate side-by-side baseline vs custom diff, and direct `Save` / per-item `Reset`).
- **Trade-off:** Cross-regional comparison across multiple Samsats for one component (e.g., comparing *Cek Fisik* across 10 cities at once) is harder because only one Samsat detail pane is open at a time.
- **Desktop / Tablet / Mobile Behavior:**
  - **Desktop (`1440px` / `1280px`):** Crisp 2-pane split (`320px` left + `flex-1` right), simultaneous list scanning + 29-component editing.
  - **Tablet (`768px`):** Narrower `260px` list + `flex-1` detail pane cleanly fits without horizontal page overflow.
  - **Mobile (`390px`):** Converts naturally into a **list -> slide-over/drill-down detail view** (`← Kembali ke Daftar Samsat`), giving full `390px` width to readable vertical pricing rows.

---

### Option C — Grouped Pricing Table with Expandable Rows

#### Concept & Expand/Collapse Mechanics
Keeps the primary list as a **compact 5-column table** (zero horizontal scroll!), where each row represents `STANDAR NASIONAL` or a Samsat office summarized by **category counters**:
- Columns: `Samsat / Provinsi` | `Mutasi Keluar (18)` *(e.g. `3 Khusus • Avg Rp 145rb` or summary status)* | `Mutasi Masuk (11)` *(e.g. `11 Standar`)* | `Status Tarif` | `Aksi`.
- Clicking a row (or `▾`) expands a full-width panel directly beneath that row with tabs (**Mutasi Keluar** / **Mutasi Masuk**) showing a clean multi-column card/grid of component pairs (`Legalisir: Rp 175.000 vs Std Rp 150.000`) plus `Edit`.
- **Standar Nasional Row:** Same 5-column summary row (`18 Aktif` | `11 Aktif` | `Acuan Nasional` | `Atur`) that expands on click to show all 29 national baselines grouped by Mutasi Keluar / Masuk.

```text
+---------------------------------------------------------------------------------------------------+
| [Unified Panel] Harga Dasar Samsat | 515 Samsat • 29 Komponen • 14 Khusus | [+Tambah] [Standar]  |
| [Mobil (R4) | Motor (R2)]  [Semua Provinsi v]  [x Hanya Tarif Khusus]  [Search Samsat...]        |
+-------------------------------+--------------------+--------------------+---------------+---------+
| Samsat / Provinsi             | Mutasi Keluar (18) | Mutasi Masuk (11)  | Status Tarif  | Aksi    |
+===============================+====================+====================+===============+=========+
| ▸ ★ STANDAR NASIONAL (Mobil)  | 18 Komponen Aktif  | 11 Komponen Aktif  | Acuan Nasional| [Atur]  |
+-------------------------------+--------------------+--------------------+---------------+---------+
| ▾ Samsat Jakarta Selatan      | • 3 Khusus / 15 Std| 11 Standar         | 3 Tarif Khusus| [Edit]  |
|   DKI Jakarta                 |                    |                    |               |         |
|   +-------------------------------------------------------------------------------------------+ |
|   | [Tab: Mutasi Keluar (18)]  [Tab: Mutasi Masuk (11)]                 [Compare vs Standar]    | |
|   | +------------------------+ +------------------------+ +------------------------+          | |
|   | | Legalisir  Rp 175.000  | | Hadir      Rp 100.000  | | Cek Fisik  Rp 150.000  |          | |
|   | | Std: 150rb   (+25rb)   | | Std: 100rb   (Standar) | | Std: 120rb   (+30rb)   |          | |
|   | +------------------------+ +------------------------+ +------------------------+          | |
|   +-------------------------------------------------------------------------------------------+ |
| ▸ Samsat Bekasi (Jawa Barat)  | • 1 Khusus / 17 Std| 11 Standar         | 1 Tarif Khusus| [Edit]  |
+---------------------------------------------------------------------------------------------------+
```

- **How Horizontal Scrolling Is Minimized:** Completely eliminated at desktop/tablet (`5` columns fit in ~700px).
- **Limitation:** Expanding multiple rows to compare two Samsats pushes other rows vertically out of view, and collapsed rows hide individual prices until clicked.
- **Desktop / Tablet / Mobile Behavior:**
  - **Desktop / Tablet:** `5` columns fit cleanly; expanded grid scales `3–4` component tiles across desktop and `2` across tablet.
  - **Mobile (`390px`):** Summary columns condense to `Samsat` + `Status` + `Expand/Edit`, with expanded panel rendering 1-column vertical pricing rows cleanly.

---

### Option D — Samsat Cards or Compact Regional List + Drawer

#### Concept & Practicality Assessment for 515 Records
Presents **`STANDAR NASIONAL`** as a pinned summary banner above a **responsive card grid** (`3` columns on desktop, `2` on tablet, `1` on mobile) or compact list rows.
Each Samsat card displays:
- **Samsat Name** + **Province / Region**
- **Special Tariff Badge** (`3 Tarif Khusus` or `Mengikuti Standar`)
- **Configured Component Count** (`29/29 komponen siap` — `Mutasi Keluar: 3 khusus`)
- Primary action button: **`Buka Detail Tarif →`** (opens a slide-over right Drawer or full Detail View containing all `29` components grouped cleanly with inline R4/R2 tabs, Standar comparison, and Edit/Reset controls).

```text
+---------------------------------------------------------------------------------------------------+
| [Unified Panel] Harga Dasar Samsat | 515 Samsat • 29 Komponen • 14 Khusus | [+Tambah] [Standar]  |
| [Mobil (R4) | Motor (R2)]  [Semua Provinsi v]  [x Hanya Tarif Khusus]  [Search Samsat...]        |
+---------------------------------------------------------------------------------------------------+
| [STANDAR NASIONAL (Mobil)]  29/29 Komponen Terkonfigurasi • Acuan 515 Samsat        [Atur Standar]|
+---------------------------------------------------------------------------------------------------+
| +------------------------------+ +------------------------------+ +------------------------------+ |
| | Samsat Jakarta Selatan [3 Khs]| | Samsat Bekasi       [1 Khs]  | | Samsat Aceh Barat [Standar] | |
| | DKI Jakarta                  | | Jawa Barat                   | | Aceh                         | |
| | 29/29 komponen terkonfigurasi| | 29/29 komponen terkonfigurasi| | 29/29 mengikuti standar      | |
| |        [Buka Detail Tarif ->]| |        [Buka Detail Tarif ->]| |             [Lihat Tarif ->]| |
| +------------------------------+ +------------------------------+ +------------------------------+ |
```

- **Practical Assessment for 515 Records:**  
  **Not optimal as the primary desktop interface for 515 records.** A 3-column card grid fits only ~9–12 Samsats per viewport height (less dense than a 25-row list), shows **zero actual Rupiah numbers until opening a drawer**, and makes cross-office price comparison impossible without opening/closing drawers repeatedly. However, a **1-column compact card/list + drawer** works exceptionally well on **mobile (`390px`)**.

---

## 3. Evaluation Matrix (Scores 1–5)

Scale: `1 = Poor / High Friction`, `3 = Acceptable`, `5 = Optimal for Admin Workflow`.

| Criteria | Current Wide Matrix | Option A: Grouped Matrix | Option B: Master-Detail | Option C: Expandable Rows | Option D: Cards + Drawer | **Hybrid (B + Focused A)** |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Readability** | 2 | 4 | **5** | 4 | 3 | **5** |
| **Information density** | 4 | **5** | 4 | 4 | 2 | **5** |
| **Price comparison** | 3 | **5** | 3 | 3 | 1 | **5** |
| **Navigation (515 × 29)** | 3 | 4 | **5** | 4 | 2 | **5** |
| **Editing efficiency** | 3 | 3 | **5** | 3 | 3 | **5** |
| **Scalability (to >30 comps)** | 2 | 4 | **5** | 4 | 3 | **5** |
| **Responsiveness (1440->390)** | 3 | 3 | **5** | 4 | **5** | **5** |
| **Impl. complexity (5=Low)** | **5** | 4 | 3 | 4 | 4 | 3 |
| **Total Score (/ 40)** | **25** | **32** | **34** | **30** | **23** | **38** |

### Scoring Reasoning Highlights
- **Readability:** Option B (`5`) displays component name, code, National Standard, regional price, and variance in clear vertical reading order without eye-jumping across columns. Option D (`3`) is readable inside the drawer, but hides all numbers at overview level.
- **Information density:** Option A (`5`) packs multiple regions × 5–7 focused columns per screen efficiently. Option D (`2`) wastes card chrome across `515` records.
- **Price comparison:** Option A (`5`) makes comparing *Cek Fisik* or *Cetak STNK* across `25` regional offices effortless in a focused matrix. Option B (`3`) excels at comparing one office against National Standard, not multiple offices simultaneously.
- **Editing efficiency:** Option B (`5`) removes modal open/close cycles—clicking an office immediately opens its inline 29-component editor with instant `Std` reference and diff indicators.
- **Responsiveness:** Options B (`5`) and D (`5`) eliminate horizontal matrix squeezing on `390px` mobile. Option A (`3`) still relies on horizontal table swiping on `390px`.
- **Implementation complexity (`5` = smallest delta):** Option A (`4`) reuses the existing table with category filter tabs + sticky `STANDAR NASIONAL` row. Option B (`3`) replaces the table body with a Master-Detail workspace + inline editor reusing existing `pricingStore` methods (`saveSamsatRowOverrides`, `updateNationalDefault`, `resetAllSamsatOverrides`).

---

## 4. Advantages & Disadvantages Summary

| Option | Key Advantages | Key Disadvantages |
| --- | --- | --- |
| **Option A: Improved Grouped Matrix** | Lowest migration risk; preserves fast multi-region side-by-side price comparison; focused groups (`5–7` cols) avoid `4,500px` scrolling on desktop. | Still requires horizontal scrolling on `390px` mobile; viewing all `29` components of 1 office still requires switching tabs or opening the modal. |
| **Option B: Master-Detail Split** | Zero horizontal scroll anywhere; fastest single-Samsat inspection & multi-component editing; natural 1-column drill-down on mobile; scales to `50+` components effortlessly. | Cannot compare `25` Samsats' price for one component in one grid view at the same time. |
| **Option C: Expandable Rows** | Zero horizontal scroll on overview; surfaces *Keluar* vs *Masuk* override summary counts cleanly; fits `5` columns easily on tablet/desktop. | Requires extra clicks to reveal actual Rupiah figures; expanding several rows creates long vertical clutter; less efficient than Master-Detail when jumping rapidly between offices. |
| **Option D: Cards + Drawer** | Cleanest mobile card layout; zero cramped columns on `390px`. | Poor density for `515` desktop records; hides all tariff values until drawer opens; impossible to compare regions without repeated clicks. |

---

## 5. Recommended User Experience (Hybrid Architecture)

An administrator's real-world workflow on **Harga Dasar Samsat** has **two distinct primary tasks**:
1. **Task 1 (80% of usage — Tariff Inspection & Maintenance):** Look up a specific Samsat (or filter to `Tarif Khusus` / a Province), inspect all `29` prices against `STANDAR NASIONAL`, and edit or reset multiple components for that office or for `STANDAR NASIONAL` (`Mobil R4` / `Motor R2`).
2. **Task 2 (20% of usage — Cross-Region Audit & Comparison):** Filter to a Province (e.g., *Jawa Barat*) and compare one component group (e.g., *Mutasi Masuk — Cetak Notice / STNK / Plat*) across multiple offices side by side.

No single pure layout handles both tasks at `5/5`: Master-Detail (`Option B`) dominates Task 1, while Focused Grouped Matrix (`Option A`) dominates Task 2.

### Recommended Solution: Hybrid Workspace (**Mode Inspeksi Samsat [Default]** + **Mode Bandingkan Wilayah**)
- **Primary / Default View -> Option B (Master-Detail):**
  - Left scrollable/paginated list (`STANDAR NASIONAL` pinned at top + `515` Samsat offices with province & `Khusus` counts).
  - Right detail workspace displaying **all `29` components** cleanly grouped into **Mutasi Keluar (18)** and **Mutasi Masuk (11)** (collapsible sections + component search inside detail), showing `Standar Nasional`, current/editable Samsat tariff, inline variance badge (`+25rb`), and per-component reset—eliminating the Edit modal hop completely!
  - Selecting `STANDAR NASIONAL` in the left list lets admins inspect and configure national baseline prices inline in the exact same right pane (while retaining `Atur Harga Standar` quick jump button in the top panel).
- **Secondary View Switch -> Option A (Focused Grouped Matrix):**
  - A compact mode toggle in the sub-header (`Inspeksi per Samsat` | `Bandingkan Lintas Wilayah`) switches into **Option A (Grouped Matrix)** with sub-group selector pills (`Mutasi Keluar: Berkas (7)`, `Mutasi Keluar: Loket (11)`, `Mutasi Masuk: Berkas (6)`, `Mutasi Masuk: Cetak & BPKB (5)`), pinned sticky `STANDAR NASIONAL` row, and `25`-row pagination—giving instant cross-province column comparison **without `4,500px` horizontal scrolling**!

---

## 6. Responsive Behavior Across Viewports (Recommended Hybrid)

| Viewport | Desktop (`1440px` / `1280px`) | Tablet (`768px`) | Mobile (`390px`) |
| --- | --- | --- | --- |
| **Unified Header & Filters** | 2-row single card: Row 1 title/stats/actions + Row 2 `36px` aligned filters & expanded search. | Row 1 wraps actions cleanly; Row 2 filters on line 1 + full-width search on line 2. | Stacked inside unified card; all controls `100%` usable width. |
| **Default Master-Detail** | Side-by-side: `320px–340px` left Samsat list + `flex-1` right 29-component grouped workspace. | Narrower `250px–260px` left list + `flex-1` right detail workspace; collapsible Mutasi Keluar/Masuk sections. | **Drill-down navigation:** shows full-width Samsat list; tapping a Samsat opens full-width detail view with `← Kembali ke Daftar` header bar (`0` horizontal overflow). |
| **Compare Matrix Mode** | `5–7` focused sub-group columns + pinned `STANDAR NASIONAL` row fit completely inside viewport without horizontal scroll. | Fits `3–4` columns + clean internal table scroll. | Automatically warns or switches cleanly to horizontal sub-group table (`1`–`2` columns visible + smooth swipe) or prompts Detail view for editing. |

---

## 7. Estimated Implementation Complexity & Migration Risks

### Estimated Complexity
- **Option A alone:** Low (~1–2 days UI refactor inside `HargaDasarSamsat.tsx` using existing `pricingStore` methods).
- **Option B alone / Recommended Hybrid (B + Focused A):** Medium (~2–4 days UI refactor strictly inside frontend presentation):
  - **Zero backend / API / DB / `pricingStore` changes needed:** Reuses `pricingStore.getNationalPricingItems()`, `resolveEffectiveTariff()`, `saveSamsatRowOverrides()`, `updateNationalDefault()`, `resetAllSamsatOverrides()`, `addMasterSamsatComponent()`, `getOfficesWithOverrides()`, and `ProvinsiFilterSelect`.
  - Requires keeping existing modal contract or syncing inline dirty-state confirmation (`AlertDialog` unsaved-changes guard) when switching selected Samsat or vehicle tab!

### Risks & Migration Considerations
1. **Unsaved Changes Guard During List Navigation (Option B / Hybrid):**  
   If an admin edits prices inline in the right detail pane and clicks another Samsat or switches `R4 <-> R2`, trigger the existing `"Batalkan Perubahan?"` dirty-state guard (`isSamsatEditDirty`) before switching selection so edits are never silently lost.
2. **Existing UI Contract Tests:**  
   Verify tests checking `HargaDasarSamsat.tsx` (`admin-table-standardization.test.ts` expecting `DataTableEmptyRow`, `harga-dasar-samsat-vehicle-split.test.ts` expecting `"Mobil (R4)"`, `"Motor (R2)"`, `basePriceR2`, `<Checkbox`, and `harga-dasar-samsat-add-component.test.ts` expecting `setNewlyCreatedCompId` + `data-component-col-id` + `container.scrollTo(`) remain satisfied (preserved natively in Matrix Compare mode and component highlighting!).
3. **Component Group Taxonomy Maintenance:**  
   If an admin adds a custom component via `Tambah Komponen` (`Mutasi Keluar` or `Mutasi Masuk`), newly created components automatically appear in their selected category (`Mutasi Keluar` / `Mutasi Masuk`) without needing manual sub-group assignment (sub-groups can derive cleanly from `MASTER_PRICING_CATALOG` IDs with dynamic extras grouped under `"Komponen Tambahan"` or category tail).

---

## 8. Final Recommendation

- **Best overall option:** **Hybrid Approach (`Option B: Master-Detail` as primary workspace + `Option A: Focused Grouped Matrix` as comparison mode switch)** *(or **Option B: Master-Detail** if only one single layout mode is chosen without a mode toggle)*.
- **Best option for desktop administration:** **Hybrid (`Option B` + `Option A`)** — enables fast 1-click inline 29-component management (`Option B`) while preserving multi-region comparison across focused 5–7 column sub-groups (`Option A`) without 4,500px horizontal scrolling.
- **Best option for mobile usability:** **Option B (`Master-Detail` drill-down)** / **Option D (`Compact List + Drawer`)** — completely eliminates cramped multi-column horizontal swiping on `390px` screens while preserving full access to all `515` offices, `29` components, R4/R2 switching, and national standard comparisons.
- **Recommended implementation direction:**  
  1. Adopt **Option B (Master-Detail)** as the new default view beneath the unified header/filter panel, reusing existing `pricingStore` APIs and dirty-state `AlertDialog` protection.
  2. Retain a clean **"Mode Bandingkan (Matriks Grup)"** toggle using **Option A (Grouped Matrix)** with sub-group chips (`Mutasi Keluar` / `Mutasi Masuk` subsets + pinned sticky `STANDAR NASIONAL` row) so cross-office rate auditing stays fast and `harga-dasar-samsat-add-component` matrix contracts remain intact.
  3. **Awaiting explicit approval** from the user on which option (`A`, `B`, `C`, `D`, or `Hybrid`) to implement before modifying any production code.
