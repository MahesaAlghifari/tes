# SUN89 Admin Technical Documentation — Publication Series

> **Publication Version:** `v1.0` *(Initial Consolidated Publication)*  
> **Publication Date:** `2026-11-20`  
> **Source Documentation Baseline:** [`docs/technical-documentation/01`–`70`](../README.md) & [`README.md`](../README.md) *(Phases A–I Completed)*

---

## 1. Publication Overview & Relationship to Source Documentation

This directory (`docs/technical-documentation/publication/`) contains the professionally typeset **A4 PDF publication suite** and derived editorial sources for the **Admin SUN89 (*Biro Jasa Management System*)** technical documentation project (Phase J).

> [!IMPORTANT]
> **Derived Publication Notice:** The PDFs and compiled `source/*.md` files in this directory are **derived publications** generated strictly from the completed Phase A–I static inspection corpus (`docs/technical-documentation/01`–`70` and `README.md`). The original numbered Markdown files `01`–`70` remain the **primary canonical technical documentation source**. None of `01`–`70` were modified to accommodate layout or pagination.

---

## 2. Contents & Intended Audience of Each PDF

| PDF Deliverable *(output build, tidak disimpan di Git)* | Source File (`source/`) | Coverage Scope | Intended Audience |
| --- | --- | --- | --- |
| `SUN89-Admin-Executive-Technical-Overview.pdf` | [`executive-technical-overview.md`](./source/executive-technical-overview.md) | 10-chapter executive synthesis: System Introduction, Architecture, Data Model (43 tables), Workflows, API (183+22 endpoints), Security Posture (`SEC-01`–`24`), Business Logic (`BL-DISC-01`–`30`), Deployment, Major Cross-Phase Findings (`XREF-01`–`14`), and Navigation. | Engineering leadership, technical stakeholders, incoming developers, orientation reviewers. |
| `SUN89-Admin-Technical-Reference-Volume-I.pdf` | [`volume-i-architecture-system-reference.md`](./source/volume-i-architecture-system-reference.md) | **Phases A–E (`01`–`38`):** System/FE/BE Architecture, SQLite schema, 6 ERDs, full 43-table Data Dictionary, 19 JSON columns, migrations, 4-role workflows & `H1–H7`, application/data flows & trace tables, and full 183+22 API endpoint catalog + `openapi.yaml` diff. | Software architects, backend & frontend engineers, API integrators, technical maintainers. |
| `SUN89-Admin-Technical-Reference-Volume-II.pdf` | [`volume-ii-security-business-logic.md`](./source/volume-ii-security-business-logic.md) | **Phases F–G (`39`–`54`):** Security architecture, PBKDF2/JWT, RBAC, IDOR/BOLA review, Public API boundary, complete `SEC-01`–`SEC-24` findings, Order Stage 1–8 rules, 13 `EST-*` formulas, 4 `COGS-*` rules, 7 `FIN-*` finance groups, `runInTransaction`/OCC/Web Locks, Messenger/Master Data rules, and `BL-DISC-01`–`30`. | Security reviewers, domain/finance/backend engineers, financial auditors, engineering leads. |
| `SUN89-Admin-Technical-Reference-Volume-III.pdf` | [`volume-iii-deployment-findings-governance.md`](./source/volume-iii-deployment-findings-governance.md) | **Phases H–I (`55`–`70`):** Deployment topology, complete `.env` variable catalog, `deploy.sh`/build pipeline, SQLite/disk persistence, backup/DR, Nginx/Caddy/Express boundaries, `DEP-DISC-01`–`24`, Cross-Document Audit (`XDOC-01`–`16`), Canonical Reference Map, Maintenance Guideline, **Appendix A (104 Master Discrepancies)**, and **Appendix B (44 Master Unknowns/Limitations)**. | DevOps/SRE engineers, release managers, documentation maintainers, engineering leadership. |

---

## 3. Folder & Asset Structure

```text
docs/technical-documentation/publication/
├── README.md                                  # Publication index, workflow & versioning guide
├── PUBLICATION-QA-REPORT.md                   # Structural, visual, PDF & content QA report
├── source/
│   ├── executive-technical-overview.md        # Curated 10-chapter executive manuscript
│   ├── volume-i-architecture-system-reference.md
│   ├── volume-ii-security-business-logic.md
│   └── volume-iii-deployment-findings-governance.md
│   ├── assets/
│   │   ├── diagrams/                              # 66 vector Mermaid SVGs (D-01-01 .. D-68-01) + manifest.json
│   │   └── supporting-assets/                     # Local Inter & JetBrains Mono woff2 fonts (provide mermaid.min.js locally if re-rendering SVGs)
│   ├── templates/
│   │   ├── publication.css                        # Shared A4 Portrait/Landscape CSS Paged Media design system
│   │   └── publication-style-reference.md         # Typography, palette, badge & layout standard
│   └── scripts/
│       ├── render_diagrams.mjs                    # Headless Chromium Mermaid -> vector SVG renderer (requires mermaid.min.js locally)
│       ├── compile_volumes.py                     # Compiles 01–70 into Volumes I–III without altering originals
│       ├── build_pdfs.py                          # Two-pass Chromium + PyMuPDF TOC/Bookmark/PageLabel PDF builder
│       └── render_pdf.mjs                         # Headless Chromium HTML -> PDF worker
```

---

## 4. PDF Regeneration Workflow

To regenerate all derived publication assets and PDFs after updating `01`–`70` (using Node.js `>=22`, Python `>=3.10` with `pymupdf`, Playwright, and local Google Chrome):

1. **Extract & render vector Mermaid diagrams** (if any Mermaid block in `01`–`68` changed):
   - Re-extract diagram blocks from `01`–`68` and run `node docs/technical-documentation/publication/scripts/render_diagrams.mjs`.
2. **Recompile Volumes I–III sources** from `01`–`70`:
   - `python docs/technical-documentation/publication/scripts/compile_volumes.py`
   - Also review and update `source/executive-technical-overview.md` manually if high-level metrics or priority findings changed.
3. **Build the four final PDFs (two-pass exact TOC, bookmarks, page labels, embedded fonts):**
   - `python docs/technical-documentation/publication/scripts/build_pdfs.py`
4. **Inspect rendered PDFs** before releasing a new publication version.

---

## 5. Versioning Convention & Maintenance

| Version Pattern | Meaning & Trigger Criteria |
| --- | --- |
| **`v1.0`** *(Current — 2026-11-20)* | **Initial Consolidated Publication** built from completed static documentation baseline Phases A–I (`01`–`70`). |
| **`v1.x` (`v1.1`, `v1.2`, ...)** | Editorial improvements, typography/diagram refinements, resolved cross-reference clarifications, or minor source doc updates (`69-TECHNICAL-DOCUMENTATION-MAINTENANCE-GUIDELINE.md`) without major system redesign. |
| **`v2.0`** *(Future)* | Major architectural, schema, security, business-logic, or deployment revision—for example, after remediating major discrepancies (`SEC-01`–`07`, `BL-DISC-*`, `DEP-DISC-*`) or re-auditing against runtime-verified production state. |

When updating versions, increment `version` and `date` in the `<!-- PUB_META: ... -->` header of each affected `source/*.md` file and update `PUBLICATION-QA-REPORT.md`.

---

## 6. Known Limitations

1. **Static Inspection Baseline:** Neither the original `01`–`70` docs nor these PDFs are backed by runtime execution, E2E test runs, penetration tests, `.env` reads, or live database inspections (`UNK-REG-28`–`32`, `INFRA-UNK-01`–`12`).
2. **Vector Diagram Scaling on Full-Schema ERD (`D-07-01`):** The 43-table cross-domain overview ERD spans a wide aspect ratio (`5735x990` natural px) and is embedded as a crisp zoomable vector SVG on an A4 Landscape page alongside full-scale domain ERDs (`D-07-02`–`D-07-06`).
3. **Publication-Only Syntax Normalization (`D-42-02`, `D-47-01`, Wide Flowcharts):** Details of Mermaid v11 parser adaptations applied solely during SVG export (without modifying `42` or `47`) are documented in [`PUBLICATION-QA-REPORT.md`](./PUBLICATION-QA-REPORT.md).
