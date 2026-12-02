# SUN89 Admin Technical Documentation — Publication Style & Design System Reference

**Template Version:** 1.0  
**Effective Date:** 2026-11-20  
**Scope:** Shared editorial, typographic, diagram, and page-layout specification across all four derived Phase J technical PDF publications.

---

## 1. Typography & Font Embedding

| Role | Font Family | Fallback Stack | Sizes & Leading | Source Asset |
| --- | --- | --- | --- | --- |
| **Cover Title** | `Inter` (700) | `Segoe UI, sans-serif` | `26pt / 1.15` | `assets/supporting-assets/fonts/inter-700.woff2` |
| **Part / Chapter Headings** | `Inter` (700) | `Segoe UI, sans-serif` | `18pt` (Part), `15pt` (Chapter), `11.8pt` (H2), `10.2pt` (H3) | `inter-700.woff2`, `inter-600.woff2` |
| **Body Prose** | `Inter` (400/500/600) | `Segoe UI, sans-serif` | `9.2pt / 1.48` | `inter-400.woff2`, `inter-500.woff2`, `inter-600.woff2` |
| **Code, Paths, SQL, APIs, IDs** | `JetBrains Mono` (400/600) | `Consolas, monospace` | `7.9pt` (inline), `7.7pt` (code blocks), `7.2–7.8pt` (tables) | `jetbrains-mono-400.woff2`, `jetbrains-mono-600.woff2` |

All fonts are cached locally in `publication/assets/supporting-assets/fonts/` and embedded via `@font-face` (`woff2` data URI / local file) so Chromium embeds searchable fonts deterministically with zero external network dependency.

---

## 2. Color Palette & Semantic Status System

- **Primary Ink:** `#0F172A` (headings), `#1E293B` (body), `#475569` / `#64748B` (captions, headers/footers)
- **Structural Accent:** `#0F2942` (Deep Technical Navy — cover bar, rules, table headers, chapter borders) and `#1D4ED8` (Steel Blue — hyperlinks, eyebrow accents)
- **Surface Neutrals:** `#FFFFFF` (page background), `#F8FAFC` (callout/table striping), `#F1F5F9` (inline code & info pills), `#CBD5E1` / `#E2E8F0` (hairline rules)
- **Restrained Semantic Status Badges:**
  - `Critical` / `High` → `#FEE2E2` bg / `#991B1B` text / `#FCA5A5` border
  - `Medium` → `#FEF3C7` bg / `#92400E` text / `#FCD34D` border
  - `Low` → `#E0F2FE` bg / `#075985` text / `#7DD3FC` border
  - `Confirmed` → `#ECFDF5` bg / `#065F46` text / `#6EE7B7` border
  - `Unknown` / `Unverified` / `Partial` → `#F3F4F6` bg / `#374151` text / `#D1D5DB` border

---

## 3. Page Geometry, Headers, Footers & Selective Landscape

- **Cover Page (Physical Page 1):** `A4 Portrait` (`210mm x 297mm`), no running header/footer, PDF page label `"Cover"`.
- **Interior Portrait Pages:** `A4 Portrait`, margins `18mm` top/bottom, `15mm` left/right; Arabic page numbering starts at `1` on the first interior page (matching TOC, footer `Page X of Y`, and PDF viewer page labels).
- **Selective Landscape Pages (`.landscape-page`):** Named CSS page `@page landscapePage { size: A4 landscape; margin: 14mm 14mm 15mm 14mm; }`, automatically applied to:
  1. Wide Mermaid vector SVGs (`width > 950px` and `aspect >= 1.25`).
  2. Wide multi-column reference matrices (e.g., 183+22 API endpoint catalog, 104-item Master Discrepancy Registry, 44-item Unknown Registry).
- **Table Rules:** `table-layout: fixed` with header-aware column proportions, repeating headers (`thead { display: table-header-group; }`), `tr { break-inside: avoid; }`, and `overflow-wrap: anywhere` to prevent right-edge clipping.

---

## 4. Diagram Rendering Policy

1. Original Mermaid sources in `01`–`70` are extracted verbatim into SVG via headless Chromium + Mermaid v11 (`assets/diagrams/*.svg`).
2. Ultra-wide `flowchart LR` diagrams (`width > 1550px`) are re-oriented to `flowchart TB` in the publication SVG copy solely for legibility without altering any node, label, or relationship edge.
3. Diagrams `D-42-02` and `D-47-01` carry publication-only Mermaid v11 parser syntax normalization (`;` → `,` and unquoted edge label colons) while preserving `42-*.md` and `47-*.md` untouched; all adaptations are tracked in `assets/diagrams/manifest.json` and `PUBLICATION-QA-REPORT.md`.
