#!/usr/bin/env python3
"""
Two-Pass Professional Publication Builder for SUN89 Admin Technical Documentation.
Generates 4 publication-grade A4 PDFs (with selective A4 Landscape sections,
embedded Inter & JetBrains Mono fonts, vector Mermaid SVGs, exact 2-pass TOC,
clickable PDF outline bookmarks, and Cover+Arabic page labels).
"""

from __future__ import annotations

import base64
import html
import json
import re
import subprocess
from pathlib import Path

import fitz  # PyMuPDF

PUB_DIR = Path("docs/technical-documentation/publication")
SOURCE_DIR = PUB_DIR / "source"
DIAGRAMS_DIR = PUB_DIR / "assets/diagrams"
FONTS_DIR = PUB_DIR / "assets/supporting-assets/fonts"
CSS_PATH = PUB_DIR / "templates/publication.css"
PDF_OUT_DIR = PUB_DIR / "pdf"
SCRATCH_BUILD = Path(r"C:\Users\mahes\.gemini\antigravity\brain\ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8\scratch\pub_build")
RENDER_MJS = PUB_DIR / "scripts/render_pdf.mjs"

BOOKS = [
    {
        "source": "executive-technical-overview.md",
        "pdf": "SUN89-Admin-Executive-Technical-Overview.pdf",
        "header_short": "Executive Technical Overview",
        "has_parts": False,
        "landscape_chapters": set(),
        "toc_max_level": 2,
    },
    {
        "source": "volume-i-architecture-system-reference.md",
        "pdf": "SUN89-Admin-Technical-Reference-Volume-I.pdf",
        "header_short": "Volume I — Architecture & System Reference",
        "has_parts": True,
        "landscape_chapters": {"ch-32"},
        "toc_max_level": 2,
    },
    {
        "source": "volume-ii-security-business-logic.md",
        "pdf": "SUN89-Admin-Technical-Reference-Volume-II.pdf",
        "header_short": "Volume II — Security & Business Logic",
        "has_parts": True,
        "landscape_chapters": {"ch-44", "ch-53"},
        "toc_max_level": 2,
    },
    {
        "source": "volume-iii-deployment-findings-governance.md",
        "pdf": "SUN89-Admin-Technical-Reference-Volume-III.pdf",
        "header_short": "Volume III — Deployment, Technical Findings & Governance",
        "has_parts": True,
        "landscape_chapters": {"ch-56", "ch-62", "ch-64", "ch-65", "ch-66", "ch-67"},
        "toc_max_level": 2,
    },
]


def load_font_face_css() -> str:
    specs = [
        ("Inter", 400, "inter-400.woff2"),
        ("Inter", 500, "inter-500.woff2"),
        ("Inter", 600, "inter-600.woff2"),
        ("Inter", 700, "inter-700.woff2"),
        ("JetBrains Mono", 400, "jetbrains-mono-400.woff2"),
        ("JetBrains Mono", 600, "jetbrains-mono-600.woff2"),
    ]
    blocks = []
    for family, weight, filename in specs:
        fpath = FONTS_DIR / filename
        if not fpath.exists():
            continue
        b64 = base64.b64encode(fpath.read_bytes()).decode("ascii")
        blocks.append(
            f"@font-face {{ font-family: '{family}'; font-style: normal; font-weight: {weight}; "
            f"src: url('data:font/woff2;base64,{b64}') format('woff2'); }}"
        )
    return "\n".join(blocks)


def load_diagram_manifest() -> dict[str, dict]:
    items = json.loads((DIAGRAMS_DIR / "manifest.json").read_text(encoding="utf-8"))
    return {x["id"]: x for x in items}


def parse_pub_meta(text: str) -> tuple[dict[str, str], str]:
    m = re.match(r"<!--\s*PUB_META:\s*\n(.*?)\n-->\s*\n?", text, re.S)
    meta: dict[str, str] = {}
    body = text
    if m:
        for line in m.group(1).splitlines():
            if ":" in line:
                k, v = line.split(":", 1)
                meta[k.strip()] = v.strip()
        body = text[m.end():]
    return meta, body


def render_inline(text: str, in_table: bool = False) -> str:
    tokens: list[str] = []

    def store_code(m: re.Match) -> str:
        tokens.append(f"<code>{html.escape(m.group(1))}</code>")
        return f"\x00CODE{len(tokens)-1}\x00"

    text = re.sub(r"`([^`]+)`", store_code, text)

    def format_link_label(raw_lbl: str) -> str:
        s = html.escape(raw_lbl, quote=False)
        s = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", s)
        s = re.sub(r"(?<!\*)\*([^*]+?)\*(?!\*)", r"<em>\1</em>", s)
        return s

    def store_link(m: re.Match) -> str:
        lbl = format_link_label(m.group(1))
        href = html.escape(m.group(2))
        tokens.append(f'<a href="{href}">{lbl}</a>')
        return f"\x00CODE{len(tokens)-1}\x00"

    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", store_link, text)
    text = html.escape(text, quote=False)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<!\*)\*([^*]+?)\*(?!\*)", r"<em>\1</em>", text)

    if in_table:
        badge_map = {
            r"\b(Critical|High)\b": "badge-high",
            r"\bMedium\b": "badge-medium",
            r"\bLow\b": "badge-low",
            r"\b(Confirmed|Selesai)\b": "badge-confirmed",
            r"\b(Unknown(?:\s+—\s+[^<]+)?|Unverified|Partially confirmed)\b": "badge-unknown",
            r"\bInformational\b": "badge-info",
        }
        stripped = re.sub(r"</?(strong|em)>", "", text).strip()
        for pat, cls in badge_map.items():
            if re.fullmatch(pat, stripped):
                text = f'<span class="badge {cls}">{stripped}</span>'
                break

    def restore(m: re.Match) -> str:
        return tokens[int(m.group(1))]

    # Apply twice in case a link contained an inner code token
    for _ in range(2):
        text = re.sub(r"\x00CODE(\d+)\x00", restore, text)
    return text


def compute_colgroup(headers: list[str]) -> str:
    n = len(headers)
    if n == 0:
        return ""
    weights: list[float] = []
    for h in headers:
        hl = h.lower().strip()
        if hl in ("#", "no", "no.", "f", "u"):
            weights.append(0.45)
        elif hl in ("method", "status", "risiko", "risk", "risk level", "severity", "severity asli", "prioritas", "confidence", "sensitif"):
            weights.append(0.95)
        elif hl in ("id", "id asli", "id indeks", "id klaster", "kode", "nomor"):
            weights.append(0.95)
        elif hl in ("auth", "jumlah", "domain", "fase", "kategori", "category"):
            weights.append(1.1)
        elif any(k in hl for k in ("endpoint", "path", "variabel", "kolom", "tabel", "berkas", "dokumen", "evidence", "referensi", "bukti", "sumber")):
            weights.append(1.65)
        elif any(k in hl for k in ("deskripsi", "ringkasan", "keterangan", "fungsi", "dampak", "observation", "catatan", "isi", "summary", "ketidaksesuaian", "makna")):
            weights.append(2.4)
        else:
            weights.append(1.3)
    total = sum(weights)
    cols = "".join(f'<col style="width: {w * 100.0 / total:.1f}%;" />' for w in weights)
    return f"<colgroup>{cols}</colgroup>"


def slugify(text: str, used: set[str]) -> str:
    clean = re.sub(r"<[^>]+>", "", text)
    clean = re.sub(r"[^a-zA-Z0-9]+", "-", clean).strip("-").lower() or "sec"
    base = clean[:48]
    cand = base
    idx = 2
    while cand in used:
        cand = f"{base}-{idx}"
        idx += 1
    used.add(cand)
    return cand


def parse_markdown_to_html(
    md_text: str,
    diagrams_map: dict[str, dict],
    landscape_chapters: set[str],
    toc_max_level: int = 2,
) -> tuple[str, list[dict]]:
    lines = md_text.splitlines()
    html_parts: list[str] = []
    toc_entries: list[dict] = []
    used_ids: set[str] = set()
    first_opener_seen = False
    in_landscape_chapter = False

    def close_landscape_if_open():
        nonlocal in_landscape_chapter
        if in_landscape_chapter:
            html_parts.append("</div><!-- end chapter landscape -->")
            in_landscape_chapter = False

    i = 0
    n = len(lines)

    while i < n:
        line = lines[i]
        s = line.strip()

        if not s:
            i += 1
            continue

        # Raw HTML block passthrough (<div class="source-trace">...</div>)
        if s.startswith("<div "):
            html_parts.append(line)
            i += 1
            continue

        # Part Opener Marker
        pm = re.match(r"^<!--\s*PART_OPENER:\s*(.+?)\s*-->$", s)
        if pm:
            close_landscape_if_open()
            part_title = pm.group(1).strip()
            pid = slugify("part-" + part_title, used_ids)
            cls = "part-title no-break-before" if not first_opener_seen else "part-title"
            first_opener_seen = True
            html_parts.append(f'<h1 id="{pid}" class="{cls}">{html.escape(part_title)}</h1>')
            toc_entries.append({"id": pid, "level": 1, "title": part_title, "page": 0})
            i += 1
            continue

        # Diagram Embed Marker
        dm = re.match(r"^<!--\s*DIAGRAM:\s*(D-\d+-\d+)\s*\|\s*(.+?)\s*-->$", s)
        if dm:
            diag_id, caption = dm.group(1), dm.group(2)
            dmeta = diagrams_map.get(diag_id)
            svg_path = DIAGRAMS_DIR / f"{diag_id}.svg"
            if dmeta and svg_path.exists():
                svg_content = svg_path.read_text(encoding="utf-8")
                use_land = bool(dmeta.get("landscapeRecommended")) and not in_landscape_chapter
                moved_headings: list[str] = []
                if use_land:
                    # Keep immediate preceding subheadings (h2/h3/h4) paired on the same landscape page
                    while html_parts and re.match(r"^<h[234]\b", html_parts[-1]):
                        moved_headings.insert(0, html_parts.pop())
                    html_parts.append('<div class="landscape-page">')
                    html_parts.extend(moved_headings)
                fig_cls = "diagram-figure" if (use_land or in_landscape_chapter) else "diagram-figure diagram-portrait"
                adapt_note = ""
                if dmeta.get("adaptNotes"):
                    adapt_note = " <em>[Layout Note: " + html.escape("; ".join(dmeta["adaptNotes"])) + "]</em>"
                html_parts.append(f'<figure class="{fig_cls}">')
                html_parts.append(svg_content)
                html_parts.append(
                    f'<figcaption class="diagram-caption"><strong>{html.escape(diag_id)}:</strong> '
                    f'{render_inline(caption)}{adapt_note}</figcaption>'
                )
                html_parts.append("</figure>")
                if use_land:
                    html_parts.append("</div>")
            else:
                html_parts.append(f'<blockquote class="callout-warning"><p>Diagram <code>{diag_id}</code> unavailable.</p></blockquote>')
            i += 1
            continue

        # Fenced Code Block
        if s.startswith("```"):
            lang = s[3:].strip()
            code_lines = []
            i += 1
            while i < n and not lines[i].strip().startswith("```"):
                code_lines.append(lines[i])
                i += 1
            i += 1
            code_html = html.escape("\n".join(code_lines))
            html_parts.append(f'<pre><code class="lang-{html.escape(lang)}">{code_html}</code></pre>')
            continue

        # Horizontal Rule
        if re.match(r"^-{3,}$", s) or re.match(r"^\*{3,}$", s):
            html_parts.append("<hr />")
            i += 1
            continue

        # Headings (# .. ####)
        hm = re.match(r"^(#{1,4})\s+(.+?)(?:\s*\{#([a-zA-Z0-9_-]+)\})?\s*$", s)
        if hm:
            lvl = len(hm.group(1))
            raw_title = hm.group(2).strip()
            explicit_id = hm.group(3)
            hid = explicit_id if explicit_id else slugify(raw_title, used_ids)
            if explicit_id:
                used_ids.add(explicit_id)

            plain_title = re.sub(r"`([^`]+)`", r"\1", raw_title)
            plain_title = re.sub(r"\*{1,2}([^*]+)\*{1,2}", r"\1", plain_title)

            if lvl == 1:
                close_landscape_if_open()
                is_land_ch = hid in landscape_chapters
                if is_land_ch:
                    html_parts.append('<div class="landscape-page">')
                    in_landscape_chapter = True
                    cls = "chapter-title no-break-before"
                else:
                    cls = "chapter-title no-break-before" if not first_opener_seen else "chapter-title"
                first_opener_seen = True
                html_parts.append(f'<h1 id="{hid}" class="{cls}">{render_inline(raw_title)}</h1>')
                toc_lvl = 2 if any(x["level"] == 1 for x in toc_entries) else 1
                # If volume has Parts, Chapters become TOC level 2; otherwise level 1
                has_parts = any(x["id"].startswith("part-") for x in toc_entries)
                toc_entries.append({"id": hid, "level": 2 if has_parts else 1, "title": plain_title, "page": 0})
            else:
                html_parts.append(f'<h{lvl} id="{hid}">{render_inline(raw_title)}</h{lvl}>')
                has_parts = any(x["id"].startswith("part-") for x in toc_entries)
                toc_lvl = 3 if (has_parts and lvl == 2) else (2 if (not has_parts and lvl == 2) else 99)
                if toc_lvl <= toc_max_level:
                    toc_entries.append({"id": hid, "level": toc_lvl, "title": plain_title, "page": 0})
            i += 1
            continue

        # Blockquote / Callout
        if s.startswith(">"):
            bq_lines = []
            while i < n and lines[i].strip().startswith(">"):
                bq_lines.append(re.sub(r"^>\s?", "", lines[i].strip()))
                i += 1
            bq_cls = ""
            if bq_lines:
                am = re.match(r"^\[!(NOTE|IMPORTANT|WARNING|CAUTION|TIP)\]\s*(.*)$", bq_lines[0], re.I)
                if am:
                    kind = am.group(1).lower()
                    bq_cls = f' class="callout-{kind}"'
                    first_rest = am.group(2).strip()
                    bq_lines[0] = f"**{am.group(1).upper()}:** {first_rest}" if first_rest else f"**{am.group(1).upper()}**"
            # Join paragraphs cleanly by blank lines
            paras = "\n".join(bq_lines).split("\n\n")
            p_html = "".join(f"<p>{render_inline(' '.join(p.splitlines()))}</p>" for p in paras if p.strip())
            html_parts.append(f"<blockquote{bq_cls}>{p_html}</blockquote>")
            continue

        # GFM Pipe Table
        if s.startswith("|") and i + 1 < n and re.match(r"^\|[\s:| -]+\|$", lines[i + 1].strip()):
            def split_row(row_str: str) -> list[str]:
                inner = row_str.strip()
                if inner.startswith("|"):
                    inner = inner[1:]
                if inner.endswith("|"):
                    inner = inner[:-1]
                # Split on unescaped pipe
                return [c.strip() for c in re.split(r"(?<!\\)\|", inner)]

            headers = split_row(lines[i])
            i += 2  # skip header + separator
            rows: list[list[str]] = []
            while i < n and lines[i].strip().startswith("|"):
                cells = split_row(lines[i])
                while len(cells) < len(headers):
                    cells.append("")
                rows.append(cells[:len(headers)])
                i += 1

            is_dense = len(headers) >= 6 or len(rows) >= 18
            tbl_cls = ' class="dense-table"' if is_dense else ""
            # Wrap ultra-wide 8+ column tables in landscape if currently portrait
            wrap_land = (len(headers) >= 8) and (not in_landscape_chapter)
            if wrap_land:
                html_parts.append('<div class="landscape-page">')

            colgroup = compute_colgroup(headers)
            thead_cells = "".join(f"<th>{render_inline(h)}</th>" for h in headers)
            tbody_rows = []
            for row in rows:
                tds_list = []
                for c in row:
                    clean_c = c.replace("\\|", "|")
                    tds_list.append(f"<td>{render_inline(clean_c, in_table=True)}</td>")
                tbody_rows.append(f"<tr>{''.join(tds_list)}</tr>")

            html_parts.append(
                f"<table{tbl_cls}>{colgroup}<thead><tr>{thead_cells}</tr></thead>"
                f"<tbody>{''.join(tbody_rows)}</tbody></table>"
            )
            if wrap_land:
                html_parts.append("</div>")
            continue

        # Unordered or Ordered Lists
        if re.match(r"^([-*+]|\d+\.)\s+", s):
            is_ol = bool(re.match(r"^\d+\.\s+", s))
            tag = "ol" if is_ol else "ul"
            items: list[str] = []
            while i < n:
                cs = lines[i].strip()
                if not cs:
                    # Peek next non-empty line to see if list continues? Stop on blank line for simplicity & accuracy
                    break
                lm = re.match(r"^(?:[-*+]|\d+\.)\s+(.*)$", cs)
                if lm:
                    items.append(lm.group(1))
                elif lines[i].startswith("  ") and items:
                    # Handle nested sub-bullet cleanly inside parent <li>
                    sub = cs
                    sm = re.match(r"^[-*+]\s+(.*)$", sub)
                    if sm:
                        items[-1] += f"<br />• {sm.group(1)}"
                    else:
                        items[-1] += " " + sub
                else:
                    break
                i += 1
            li_html = "".join(
                f"<li>{'<br />'.join(render_inline(seg) for seg in item.split('<br />'))}</li>"
                for item in items
            )
            html_parts.append(f"<{tag}>{li_html}</{tag}>")
            continue

        # Normal Paragraph
        para_lines = [s]
        i += 1
        while i < n:
            ns = lines[i].strip()
            if (
                not ns
                or ns.startswith("#")
                or ns.startswith(">")
                or ns.startswith("```")
                or ns.startswith("<!--")
                or ns.startswith("<div ")
                or ns.startswith("|")
                or re.match(r"^([-*+]|\d+\.)\s+", ns)
                or re.match(r"^-{3,}$", ns)
            ):
                break
            para_lines.append(ns)
            i += 1
        html_parts.append(f"<p>{render_inline(' '.join(para_lines))}</p>")

    close_landscape_if_open()
    return "\n".join(html_parts), toc_entries


def build_cover_html(meta: dict[str, str], css_text: str) -> str:
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>{html.escape(meta.get('title', 'SUN89 Technical Documentation'))}</title>
<style>{css_text}</style>
</head>
<body>
<div class="cover-page">
  <div class="cover-top">
    <div class="cover-eyebrow">SUN89 BIRO JASA MANAGEMENT SYSTEM · TECHNICAL PUBLICATION SERIES</div>
    <div class="cover-volume-badge">{html.escape(meta.get('volume', ''))}</div>
    <h1 class="cover-title">{html.escape(meta.get('title', ''))}</h1>
    <p class="cover-subtitle">{html.escape(meta.get('subtitle', ''))}</p>
    <div class="cover-rule"></div>
    <div class="cover-scope-box">
      <strong>Publication Scope &amp; Traceability:</strong> {html.escape(meta.get('scope', ''))}
    </div>
  </div>

  <div class="cover-bottom">
    <table class="cover-meta-grid">
      <tr><td class="cover-meta-label">Document Version</td><td class="cover-meta-value">v{html.escape(meta.get('version', '1.0'))} (Initial Consolidated Publication)</td></tr>
      <tr><td class="cover-meta-label">Publication Date</td><td class="cover-meta-value">{html.escape(meta.get('date', '2026-11-20'))}</td></tr>
      <tr><td class="cover-meta-label">Source Baseline</td><td class="cover-meta-value">{html.escape(meta.get('baseline', 'docs/technical-documentation/01-70'))}</td></tr>
      <tr><td class="cover-meta-label">Target Audience</td><td class="cover-meta-value">{html.escape(meta.get('audience', ''))}</td></tr>
    </table>
    <div class="cover-disclaimer">
      Derived technical publication built statically from primary Markdown sources under <code>docs/technical-documentation/</code>.
      Preserves all confirmed discrepancies, static security risk classifications (non-pentest), unknowns, and verification limits as-is.
    </div>
  </div>
</div>
</body>
</html>"""


def build_toc_html(toc_entries: list[dict]) -> str:
    items_html = []
    for entry in toc_entries:
        lvl = entry["level"]
        pg = entry["page"] if entry["page"] > 0 else "—"
        hid = html.escape(entry["id"])
        title = html.escape(entry["title"])
        items_html.append(
            f'<li class="toc-item toc-level-{lvl}">'
            f'<a class="toc-link" href="#{hid}">{title}</a>'
            f'<a class="toc-page-num" href="#{hid}">{pg}</a>'
            f"</li>"
        )
    return (
        '<section class="toc-section">\n'
        '<h1 class="toc-title">Table of Contents</h1>\n'
        f'<ul class="toc-list">\n{chr(10).join(items_html)}\n</ul>\n'
        "</section>"
    )


def build_interior_html(meta: dict[str, str], toc_html: str, body_html: str, css_text: str) -> str:
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>{html.escape(meta.get('title', 'SUN89 Technical Documentation'))}</title>
<style>{css_text}</style>
</head>
<body>
{toc_html}
{body_html}
</body>
</html>"""


def make_header_footer(meta: dict[str, str], header_short: str) -> tuple[str, str]:
    header = (
        '<div style="width:100%; font-family:Inter,Segoe UI,sans-serif; font-size:7pt; color:#64748B; '
        'padding:0 15mm 3px 15mm; border-bottom:0.5pt solid #CBD5E1; display:flex; justify-content:space-between;">'
        '<span style="font-weight:600; letter-spacing:0.04em;">SUN89 ADMIN TECHNICAL DOCUMENTATION</span>'
        f'<span>{html.escape(header_short)} &middot; v{html.escape(meta.get("version", "1.0"))}</span>'
        "</div>"
    )
    footer = (
        '<div style="width:100%; font-family:Inter,Segoe UI,sans-serif; font-size:7pt; color:#64748B; '
        'padding:3px 15mm 0 15mm; border-top:0.5pt solid #CBD5E1; display:flex; justify-content:space-between;">'
        f'<span>Source Baseline: {html.escape(meta.get("baseline", "01-70"))} ({html.escape(meta.get("date", "2026-11-20"))})</span>'
        '<span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>'
        "</div>"
    )
    return header, footer


def run_chrome_jobs(jobs: list[dict]) -> None:
    spec_file = SCRATCH_BUILD / "jobs.json"
    spec_file.write_text(json.dumps(jobs, indent=2), encoding="utf-8")
    subprocess.run(["node", str(RENDER_MJS), str(spec_file)], check=True)


def extract_toc_pages(pass1_pdf: Path, toc_entries: list[dict]) -> list[dict]:
    doc = fitz.open(pass1_pdf)
    dest_map: dict[str, int] = {}
    for pno in range(min(len(doc), 25)):
        page = doc[pno]
        for lk in page.get_links():
            nd = lk.get("nameddest")
            pg = lk.get("page")
            if nd and pg is not None and nd not in dest_map:
                dest_map[nd] = int(pg) + 1
        if all(e["id"] in dest_map for e in toc_entries):
            break

    updated = []
    for entry in toc_entries:
        ne = dict(entry)
        if entry["id"] in dest_map:
            ne["page"] = dest_map[entry["id"]]
        updated.append(ne)
    doc.close()
    return updated


def finalize_pdf(cover_pdf: Path, interior_pdf: Path, out_pdf: Path, toc_entries: list[dict], meta: dict[str, str]) -> tuple[int, int]:
    cover = fitz.open(cover_pdf)
    final_doc = fitz.open(interior_pdf)
    # Insert Cover into interior at page 0 so Chromium named destinations & links auto-shift cleanly
    final_doc.insert_pdf(cover, start_at=0)

    # PDF Outline Bookmarks (physical 1-based page = interior page + 1)
    toc_rows = []
    prev_lvl = 0
    for entry in toc_entries:
        if entry["page"] > 0:
            lvl = entry["level"]
            if lvl > prev_lvl + 1:
                lvl = prev_lvl + 1
            if lvl < 1:
                lvl = 1
            prev_lvl = lvl
            phys_page = entry["page"] + 1
            toc_rows.append([lvl, entry["title"], phys_page])
    if toc_rows:
        final_doc.set_toc(toc_rows)

    # Page labels: physical 0 -> "Cover", physical 1..N -> Arabic 1..N matching footer
    final_doc.set_page_labels([
        {"startpage": 0, "prefix": "Cover", "style": ""},
        {"startpage": 1, "style": "D", "firstpagenum": 1},
    ])

    final_doc.set_metadata({
        "title": meta.get("title", "SUN89 Technical Documentation"),
        "subject": meta.get("subtitle", ""),
        "author": "SUN89 Technical Documentation Series (Phases A-I Consolidated)",
        "keywords": f"SUN89, Technical Documentation, {meta.get('volume', '')}",
        "creator": "SUN89 Publication Toolchain (Chromium + PyMuPDF)",
    })

    final_doc.save(out_pdf, garbage=4, deflate=True)
    page_count = len(final_doc)
    final_doc.close()
    cover.close()
    return page_count, out_pdf.stat().st_size


def main():
    SCRATCH_BUILD.mkdir(parents=True, exist_ok=True)
    PDF_OUT_DIR.mkdir(parents=True, exist_ok=True)

    font_css = load_font_face_css()
    base_css = font_css + "\n" + CSS_PATH.read_text(encoding="utf-8")
    diagrams_map = load_diagram_manifest()

    prepared = []
    pass1_jobs = []

    for book in BOOKS:
        raw_md = (SOURCE_DIR / book["source"]).read_text(encoding="utf-8")
        meta, md_body = parse_pub_meta(raw_md)
        body_html, toc_entries = parse_markdown_to_html(
            md_body, diagrams_map, book["landscape_chapters"], book["toc_max_level"]
        )

        slug = book["pdf"].replace(".pdf", "")
        cover_html_path = SCRATCH_BUILD / f"{slug}_cover.html"
        cover_pdf_path = SCRATCH_BUILD / f"{slug}_cover.pdf"
        pass1_html_path = SCRATCH_BUILD / f"{slug}_pass1.html"
        pass1_pdf_path = SCRATCH_BUILD / f"{slug}_pass1.pdf"

        cover_html_path.write_text(build_cover_html(meta, base_css), encoding="utf-8")
        toc_placeholder = build_toc_html(toc_entries)
        pass1_html_path.write_text(build_interior_html(meta, toc_placeholder, body_html, base_css), encoding="utf-8")

        header_tpl, footer_tpl = make_header_footer(meta, book["header_short"])

        pass1_jobs.append({
            "htmlPath": str(cover_html_path),
            "outPdf": str(cover_pdf_path),
            "displayHeaderFooter": False,
        })
        pass1_jobs.append({
            "htmlPath": str(pass1_html_path),
            "outPdf": str(pass1_pdf_path),
            "displayHeaderFooter": True,
            "headerTemplate": header_tpl,
            "footerTemplate": footer_tpl,
        })

        prepared.append({
            "book": book,
            "meta": meta,
            "body_html": body_html,
            "toc_entries": toc_entries,
            "slug": slug,
            "cover_pdf_path": cover_pdf_path,
            "pass1_pdf_path": pass1_pdf_path,
            "header_tpl": header_tpl,
            "footer_tpl": footer_tpl,
        })

    print("Running Pass 1 (Covers + Interior Layouts)...")
    run_chrome_jobs(pass1_jobs)

    pass2_jobs = []
    for item in prepared:
        updated_toc = extract_toc_pages(item["pass1_pdf_path"], item["toc_entries"])
        item["toc_entries"] = updated_toc
        slug = item["slug"]
        pass2_html_path = SCRATCH_BUILD / f"{slug}_pass2.html"
        pass2_pdf_path = SCRATCH_BUILD / f"{slug}_pass2.pdf"
        item["pass2_pdf_path"] = pass2_pdf_path
        toc_final_html = build_toc_html(updated_toc)
        pass2_html_path.write_text(build_interior_html(item["meta"], toc_final_html, item["body_html"], base_css), encoding="utf-8")
        pass2_jobs.append({
            "htmlPath": str(pass2_html_path),
            "outPdf": str(pass2_pdf_path),
            "displayHeaderFooter": True,
            "headerTemplate": item["header_tpl"],
            "footerTemplate": item["footer_tpl"],
        })

    print("Running Pass 2 (Exact TOC Page Numbers)...")
    run_chrome_jobs(pass2_jobs)

    print("Finalizing PDFs (Cover Merge + Outline Bookmarks + Page Labels)...")
    for item in prepared:
        out_pdf = PDF_OUT_DIR / item["book"]["pdf"]
        pages, size_bytes = finalize_pdf(
            item["cover_pdf_path"], item["pass2_pdf_path"], out_pdf, item["toc_entries"], item["meta"]
        )
        print(f"FINAL PDF: {out_pdf.name} | Pages={pages} | Bytes={size_bytes} ({size_bytes/1024:.1f} KB) | TOC_Entries={len(item['toc_entries'])}")


if __name__ == "__main__":
    main()
