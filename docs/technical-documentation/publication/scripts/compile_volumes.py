#!/usr/bin/env python3
"""
Deterministic Publication Source Compiler for Volumes I, II, and III.
Compiles docs/technical-documentation/01..70 into structured publication source
Markdown files under docs/technical-documentation/publication/source/ without
modifying any original 01..70 files.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

ROOT = Path("docs/technical-documentation")
PUB_DIR = ROOT / "publication"
SOURCE_OUT = PUB_DIR / "source"
DIAGRAM_MANIFEST = PUB_DIR / "assets/diagrams/manifest.json"


def load_diagram_manifest() -> dict[str, list[dict]]:
    items = json.loads(DIAGRAM_MANIFEST.read_text(encoding="utf-8"))
    by_file: dict[str, list[dict]] = {}
    for item in items:
        by_file.setdefault(item["file"], []).append(item)
    return by_file


# Map source doc number -> (Volume short label, Chapter number within that volume, Human Chapter Title)
DOC_TO_VOLUME_CHAPTER: dict[int, tuple[str, int, str]] = {}

VOLUMES = [
    {
        "out_file": "volume-i-architecture-system-reference.md",
        "meta": {
            "title": "SUN89 Admin — Technical Reference Volume I",
            "subtitle": "Architecture, Database Schema & ERD, Workflows, Data Flows, and API Reference",
            "volume": "Volume I — Architecture & System Reference",
            "version": "1.0",
            "date": "2026-11-20",
            "audience": "Software Architects, Backend/Frontend Engineers, API Integrators, Technical Maintainers",
            "baseline": "docs/technical-documentation/01–38 (Phases A–E)",
            "scope": "Comprehensive engineering reference covering system mapping, 43-table SQLite ERD & dictionary, role workflows, application data flows, and all 183+22 API endpoints.",
        },
        "intro": (
            "# Frontmatter: Scope & Editorial Conventions\n\n"
            "This volume consolidates **Phases A through E** (`01`–`38`) of the SUN89 Admin static technical documentation baseline into a single architectural and API reference manual. "
            "All tables, trace flows, ERDs, and endpoint specifications are preserved directly from the primary Markdown documentation without omitting fields or discrepancies.\n\n"
            "> [!IMPORTANT]\n"
            "> **Cross-Document Editorial Notes (from Phase I Audit [`65`]):** Where earlier phases reported slightly differing file/table counts (e.g., `XDOC-01`: **17** route files exporting **18** routers across **20** `app.use()` mounts vs `20`'s editorial count of 18 files; `XDOC-02`: Domain 6 contains **11** tables totaling **43** tables; `XDOC-03`: **183** canonical endpoints + **22** alias mounts = **205** active endpoints and **9** internal aliases), inline `[Editorial Note]` callouts clarify the verified canonical count while preserving the original text.\n"
        ),
        "parts": [
            ("Part I: System & Application Architecture (Phase A)", [
                (1, "System Architecture Overview"),
                (2, "Technical Inventory"),
                (3, "Frontend Architecture"),
                (4, "Backend Architecture"),
                (5, "Phase A Assessment & Documentation Gaps"),
            ]),
            ("Part II: Database Structure, ERD & Migrations (Phase B)", [
                (6, "Database Overview & Transaction Model"),
                (7, "Entity Relationship Diagrams (Full & Domain ERDs)"),
                (8, "Complete Data Dictionary (43 Tables)"),
                (9, "JSON & Semi-Structured Columns"),
                (10, "Database Migrations & Schema Evolution"),
                (11, "Phase B Assessment & Relational Findings"),
            ]),
            ("Part III: User Roles & Business Workflows (Phase C)", [
                (12, "User Flow & Role Overview"),
                (13, "Authentication, Initialization & Portal Flows"),
                (14, "Order Management Workflow (Stages 1–8)"),
                (15, "Messenger Workflow & Reimbursement"),
                (16, "Finance & Accounting Workflow"),
                (17, "Master Data, HR, Users & RBAC Workflow"),
                (18, "Document, Notification & Audit Workflows"),
                (19, "Cross-Role Handoffs & Exception Flows"),
                (20, "Phase C Assessment & UI–Backend Gaps"),
            ]),
            ("Part IV: Application Flow & Data Flow (Phase D)", [
                (21, "Application & Data Flow Overview"),
                (22, "Frontend Data Flow & State Hydration"),
                (23, "API Request Lifecycle & Envelope Variations"),
                (24, "Backend Data Flow & Controller Bypasses"),
                (25, "Order Data Flow & Projection Sync"),
                (26, "Messenger Data Flow & Task Derivation"),
                (27, "Finance Data Flow & Read-Time Enrichment"),
                (28, "Master Data, Auth & Document Binary Flow"),
                (29, "Synchronization, Error Propagation & Recovery"),
                (30, "Phase D Assessment & Data Flow Discrepancies"),
            ]),
            ("Part V: API Architecture & Complete Reference (Phase E)", [
                (31, "API Documentation Overview & Middleware Pipeline"),
                (32, "Complete API Endpoint Inventory (183 Canonical + 22 Aliases)"),
                (33, "Auth, Users, Employees, Permissions, Audit & Health API"),
                (34, "Order, Order Corrections & Messenger API"),
                (35, "Finance API Contracts"),
                (36, "Master Data, Documents & Public Customer API"),
                (37, "API Error Catalog, Code Discrepancies & OpenAPI Drift"),
                (38, "Phase E Assessment & Coverage Summary"),
            ]),
        ],
    },
    {
        "out_file": "volume-ii-security-business-logic.md",
        "meta": {
            "title": "SUN89 Admin — Technical Reference Volume II",
            "subtitle": "Security Architecture, Access Control Findings, and Business Logic Specifications",
            "volume": "Volume II — Security & Business Logic",
            "version": "1.0",
            "date": "2026-11-20",
            "audience": "Security Reviewers, Backend & Domain Engineers, Financial Auditors, Technical Leads",
            "baseline": "docs/technical-documentation/39–54 (Phases F–G)",
            "scope": "Complete static security audit (PBKDF2, JWT, RBAC, IDOR/BOLA, Public API, SEC-01–24) and canonical business rules, 24 formula groups, transaction integrity, and BL-DISC-01–30.",
        },
        "intro": (
            "# Frontmatter: Scope & Epistemic Caveats\n\n"
            "This volume consolidates **Phase F (Security Architecture & Auth/Authz Audit, `39`–`45`)** and **Phase G (Business Logic Documentation, `46`–`54`)**.\n\n"
            "> [!CAUTION]\n"
            "> **Non-Pentest & As-Is Preservation Notice:** Security severities (`SEC-01`–`SEC-24`: **0 Critical, 7 High, 11 Medium, 5 Low, 1 Informational**) represent **static architectural risk estimates**, not runtime exploitation or penetration testing results. Business logic discrepancies (`BL-DISC-01`–`BL-DISC-30`: **3 High, 19 Medium, 8 Low**) document actual divergent paths in code as-is.\n"
        ),
        "parts": [
            ("Part I: Security Architecture, Authentication & Authorization (Phase F)", [
                (39, "Security Architecture Overview & Trust Boundaries"),
                (40, "Authentication Architecture & JWT Lifecycle"),
                (41, "Authorization, RBAC & Permission Enforcement"),
                (42, "Endpoint Access Control & IDOR/BOLA Review"),
                (43, "Public Customer API Security Boundary"),
                (44, "Security Findings & Discrepancies Catalog (SEC-01–SEC-24)"),
                (45, "Phase F Security Audit Summary & Remediation Priorities"),
            ]),
            ("Part II: Order, Pricing & Samsat Business Logic (Phase G)", [
                (46, "Business Logic Overview & 3-Layer Model"),
                (47, "Order Lifecycle Business Rules (Stages 1–8 & Datang Langsung)"),
                (48, "Pricing, Estimation & 13 Calculation Formulas (EST-*)"),
                (49, "Samsat Operations, COGS Isolation & Cost Reconciliation (COGS-*)"),
            ]),
            ("Part III: Finance, Transaction Integrity & Master Data Rules (Phase G)", [
                (50, "Finance Business Logic & 7 Formula Groups (FIN-*)"),
                (51, "Transaction Integrity, Idempotency, OCC & Mutation Protection"),
                (52, "Master Data & Messenger Operational Business Rules (BD-WF-01)"),
                (53, "Business Logic Discrepancies & Canonical Rules (BL-DISC-01–BL-DISC-30)"),
                (54, "Phase G Business Logic Summary"),
            ]),
        ],
    },
    {
        "out_file": "volume-iii-deployment-findings-governance.md",
        "meta": {
            "title": "SUN89 Admin — Technical Reference Volume III",
            "subtitle": "Deployment, Persistence, Infrastructure Boundaries, Consolidated Audits & Master Registries",
            "volume": "Volume III — Deployment, Technical Findings & Governance",
            "version": "1.0",
            "date": "2026-11-20",
            "audience": "DevOps/SRE Engineers, Release Managers, Technical Maintainers, Engineering Leadership",
            "baseline": "docs/technical-documentation/55–70 (Phases H–I)",
            "scope": "Deployment topology, complete env var catalog, SQLite/storage persistence, backup/DR, proxy boundaries, DEP-DISC-01–24, Cross-Document Audit (XDOC-01–16), and complete Master Registries (104 discrepancies & 44 unknowns/limitations).",
        },
        "intro": (
            "# Frontmatter: Evidence Classification & Registry Preservation\n\n"
            "This volume consolidates **Phase H (Deployment & Environment Architecture, `55`–`63`)** and **Phase I (Technical Consolidation & Cross-Document Audit, `64`–`70`)**.\n\n"
            "> [!IMPORTANT]\n"
            "> **5-Tier Evidence Standard & Zero-Omission Guarantee:** Every deployment observation separates *(1) Repository-Defined Configuration*, *(2) Documented Deployment Intent*, *(3) Source-Inferred Configuration*, *(4) Unknown Deployment Configuration*, and *(5) Unverifiable Actual Deployed Infrastructure*. Appendices A and B preserve **all 104 Phase D–H discrepancies** (`PD-01`–`09`, `API-DISC-01`–`17`, `SEC-01`–`24`, `BL-DISC-01`–`30`, `DEP-DISC-01`–`24`) and **all 44 consolidated unknowns & limitations** (`UNK-REG-01`–`32`, `INFRA-UNK-01`–`12`).\n"
        ),
        "parts": [
            ("Part I: Deployment, Environment & Build Workflows (Phase H)", [
                (55, "Deployment Architecture Overview"),
                (56, "Environment Configuration Architecture & Variable Catalog"),
                (57, "Build, Packaging & Deployment Workflow"),
            ]),
            ("Part II: Persistence, Backup, Network & Deployment Discrepancies (Phase H)", [
                (58, "Database Deployment & SQLite Persistence"),
                (59, "File Storage & Document Persistence"),
                (60, "Backup & Disaster Recovery Architecture"),
                (61, "Network, Reverse Proxy & Infrastructure Boundaries"),
                (62, "Deployment Discrepancies (DEP-DISC-01–24) & Infrastructure Unknowns (INFRA-UNK-01–12)"),
                (63, "Phase H Deployment Architecture Summary"),
            ]),
            ("Part III: Consolidation, Audits & Governance (Phase I)", [
                (64, "Technical Documentation Coverage & Navigation Audit"),
                (65, "Cross-Document Consistency Audit (XDOC-01–XDOC-16)"),
                (68, "Canonical Technical Reference Map"),
                (69, "Technical Documentation Quality & Maintenance Guideline"),
                (70, "Phase I Technical Consolidation Summary"),
            ]),
            ("Appendices: Complete Master Registries (Phase I)", [
                (66, "Appendix A: Complete Master Discrepancy Registry (104 Entries & Traceability Clusters)"),
                (67, "Appendix B: Complete Master Unknown, Limitation & Verification Registry (44 Entries)"),
            ]),
        ],
    },
]

# Populate reverse lookup
for vol in VOLUMES:
    vol_label = "Vol. I" if "volume-i-" in vol["out_file"] else ("Vol. II" if "volume-ii-" in vol["out_file"] else "Vol. III")
    ch_idx = 0
    for _, chapters in vol["parts"]:
        for doc_num, ch_title in chapters:
            ch_idx += 1
            DOC_TO_VOLUME_CHAPTER[doc_num] = (vol_label, ch_idx, ch_title)

EDITORIAL_NOTES = {
    6: "> [!NOTE]\n> **Editorial Note (`XDOC-02`):** Domain 6 lists **11 tables** (`7` active + `4` legacy) as correctly labeled in Chapter 8 (`08-DATA-DICTIONARY.md`); the `(10 tabel)` header label at line 47 of source `06` is an editorial count slip (the 9 domains sum to **43 tables**: `3+3+5+3+8+11+3+4+3`).\n\n",
    20: "> [!NOTE]\n> **Editorial Note (`XDOC-01`):** Section 3 of source `20` refers to `18 berkas` in `server/src/routes/*.ts` and `controllers/*.ts`. Source verification confirms **17** route files (exporting **18** `Router` objects, mounted via **20** `app.use()` calls) and **17** controller files (`16` internal + `publicController.ts`), matching `02` and `31`.\n\n",
    22: "> [!NOTE]\n> **Editorial Note (`XDOC-05`):** While source `22` groups `samsat-offices` under `pricingStore → ApiPricingProvider`, Chapters 28, 31, 32, and 36 clarify that `GET /api/samsat/offices` uses `ApiPricingProvider` whereas `POST`/`PUT`/`DELETE /api/samsat/offices` use direct `fetch` inside `pricingStore`.\n\n",
    31: "> [!NOTE]\n> **Editorial Note (`XDOC-03`):** The bullet summary in source `31` lists 7 internal aliases; the authoritative inventory in Chapter 32 (`32-API-ENDPOINT-INVENTORY.md`) & Chapter 38 confirms **9** internal path/method aliases (`3` Order + `4` Finance + `2` Pricing) within the **183** canonical endpoints.\n\n",
    42: "> [!NOTE]\n> **Editorial Note (`XDOC-03`):** Section 2.1 of source `42` mentions `163 route internal kanonik` and diagram `42:14` shows `Order (38)`; the full inventory table in `42` and Chapter 32 confirms **166** internal/health endpoints + **17** public = **183** canonical (**205** total with 22 alias mounts).\n\n",
}

def find_source_file(num: int) -> Path:
    matches = sorted(ROOT.glob(f"{num:02d}-*.md"))
    if not matches:
        raise FileNotFoundError(f"No markdown file matching {num:02d}-*.md")
    return matches[0]


def transform_markdown(doc_num: int, src_path: Path, current_vol_label: str, diagrams_map: dict[str, list[dict]], ch_num: int, ch_title: str) -> str:
    raw = src_path.read_text(encoding="utf-8")
    lines = raw.splitlines()
    diag_list = diagrams_map.get(src_path.name, [])
    diag_idx = 0

    out_lines: list[str] = []
    # Chapter Opener
    is_appendix = current_vol_label == "Vol. III" and doc_num in (66, 67)
    if is_appendix:
        out_lines.append(f"# {ch_title} {{#ch-{doc_num:02d}}}")
    else:
        out_lines.append(f"# Chapter {ch_num}: {ch_title} {{#ch-{doc_num:02d}}}")
    out_lines.append("")
    out_lines.append(f'<div class="source-trace">Primary Source: docs/technical-documentation/{src_path.name}</div>')
    out_lines.append("")
    if doc_num in EDITORIAL_NOTES:
        out_lines.append(EDITORIAL_NOTES[doc_num].strip())
        out_lines.append("")

    # Skip original top H1 and leading quote metadata block (`> **...**` lines before first `---` or `##`)
    i = 0
    if i < len(lines) and lines[i].startswith("# "):
        i += 1
    while i < len(lines) and (lines[i].strip() == "" or lines[i].startswith(">")):
        i += 1
    if i < len(lines) and lines[i].strip() == "---":
        i += 1

    in_mermaid = False
    in_code = False

    # Patterns for links
    rel_link_re = re.compile(r"\[([^\]]+)\]\(\./([0-9]{2}-[^)#]+?\.md|README\.md)(#[^)]*)?\)")
    file_link_re = re.compile(r"\[([^\]]+)\]\((file:///[^)]+)\)")

    while i < len(lines):
        line = lines[i]
        s = line.strip()

        if not in_mermaid and not in_code and s.startswith("```mermaid"):
            in_mermaid = True
            if diag_idx < len(diag_list):
                d = diag_list[diag_idx]
                diag_idx += 1
                cap = d["heading"].lstrip("0123456789. ").strip()
                out_lines.append(f"<!-- DIAGRAM: {d['id']} | {cap} (Source: {src_path.name}) -->")
                out_lines.append("")
            i += 1
            continue
        elif in_mermaid:
            if s.startswith("```"):
                in_mermaid = False
            i += 1
            continue

        if s.startswith("```"):
            in_code = not in_code
            out_lines.append(line)
            i += 1
            continue

        if in_code:
            out_lines.append(line)
            i += 1
            continue

        # Demote heading levels? Original H1 was stripped; ## stays ##, ### stays ###, #### stays ####.
        # Rewrite relative links ./NN-*.md
        def repl_rel(m: re.Match) -> str:
            label, fname, frag = m.group(1), m.group(2), m.group(3) or ""
            if fname == "README.md":
                return f"{label} *(Master Index)*"
            target_num = int(fname[:2])
            if target_num in DOC_TO_VOLUME_CHAPTER:
                t_vol, t_ch, _ = DOC_TO_VOLUME_CHAPTER[target_num]
                clean_lbl = re.sub(r"^`|`$", "", label.strip("*"))
                if t_vol == current_vol_label:
                    return f"[{clean_lbl} (Ch. {t_ch})](#ch-{target_num:02d})"
                return f"`{fname}` *({t_vol}, Ch. {t_ch})*"
            return f"`{fname}`"

        line = rel_link_re.sub(repl_rel, line)

        # Rewrite file:/// links cleanly to monospace repo paths (avoid broken local Windows URIs in PDFs)
        def repl_file(m: re.Match) -> str:
            label = m.group(1)
            uri = m.group(2)
            # Extract relative repo path if inside sun89-birojasa-be
            marker = "sun89-birojasa-be/"
            idx_m = uri.find(marker)
            if idx_m != -1:
                rel_repo = uri[idx_m + len(marker):].replace("%20", " ")
                return f"`{rel_repo}`"
            return f"`{label}`"

        line = file_link_re.sub(repl_file, line)

        out_lines.append(line)
        i += 1

    return "\n".join(out_lines).rstrip() + "\n"


def main():
    SOURCE_OUT.mkdir(parents=True, exist_ok=True)
    diagrams_map = load_diagram_manifest()

    for vol in VOLUMES:
        meta = vol["meta"]
        vol_label = "Vol. I" if "volume-i-" in vol["out_file"] else ("Vol. II" if "volume-ii-" in vol["out_file"] else "Vol. III")
        header_comment = (
            "<!-- PUB_META:\n"
            + "\n".join(f"{k}: {v}" for k, v in meta.items())
            + "\n-->\n\n"
        )
        parts_md: list[str] = [header_comment, vol["intro"].strip(), ""]
        ch_counter = 0

        for part_title, chapters in vol["parts"]:
            parts_md.append(f"<!-- PART_OPENER: {part_title} -->")
            parts_md.append("")
            for doc_num, ch_title in chapters:
                ch_counter += 1
                src_path = find_source_file(doc_num)
                ch_md = transform_markdown(doc_num, src_path, vol_label, diagrams_map, ch_counter, ch_title)
                parts_md.append(ch_md)

        out_path = SOURCE_OUT / vol["out_file"]
        out_path.write_text("\n".join(parts_md), encoding="utf-8")
        print(f"COMPILED: {out_path} ({len(out_path.read_text(encoding='utf-8').splitlines())} lines)")


if __name__ == "__main__":
    main()
