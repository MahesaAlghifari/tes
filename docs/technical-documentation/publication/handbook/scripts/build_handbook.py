#!/usr/bin/env python3
"""
Two-Pass Unified Technical Handbook Builder for SUN89 Admin (Phase K).
Generates ONE cohesive A4 PDF (with selective A4 Landscape diagrams/tables,
embedded Inter & JetBrains Mono fonts, 15 curated vector Mermaid SVGs,
exact 2-pass TOC, clickable PDF outline bookmarks, and Cover+Arabic page labels).
"""

from __future__ import annotations

import base64
import html
import json
import re
import subprocess
from pathlib import Path

import fitz  # PyMuPDF

HANDBOOK_DIR = Path("docs/technical-documentation/publication/handbook")
SOURCE_MD = HANDBOOK_DIR / "source/SUN89-Admin-Technical-Handbook.md"
DIAGRAMS_DIR = HANDBOOK_DIR.parent / "assets/diagrams"
FONTS_DIR = HANDBOOK_DIR.parent / "assets/supporting-assets/fonts"
CSS_PATH = HANDBOOK_DIR / "templates/handbook.css"
PDF_OUT = HANDBOOK_DIR / "pdf/SUN89-Admin-Technical-Handbook-v1.0.pdf"
SCRATCH_BUILD = Path(
    r"C:\Users\mahes\.gemini\antigravity\brain\ca722a3d-2a3b-4c07-b6ef-bc03c5eacbb8\scratch\handbook_build"
)
RENDER_MJS = HANDBOOK_DIR / "scripts/render_pdf.mjs"

# Landscape chapters (chapters whose wide tables benefit from full A4 landscape)
LANDSCAPE_CHAPTERS: set[str] = set()
TOC_MAX_LEVEL = 2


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

    def store_badge(m: re.Match) -> str:
        tokens.append(m.group(0))
        return f"\x00TOK{len(tokens)-1}\x00"

    # Preserve pre-authored <span class="badge ...">...</span> pills before escaping
    text = re.sub(r'<span class="badge [^"]+">[^<]+</span>', store_badge, text)

    def store_code(m: re.Match) -> str:
        tokens.append(f"<code>{html.escape(m.group(1))}</code>")
        return f"\x00TOK{len(tokens)-1}\x00"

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
        return f"\x00TOK{len(tokens)-1}\x00"

    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", store_link, text)
    text = html.escape(text, quote=False)
    text = re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)
    text = re.sub(r"(?<!\*)\*([^*]+?)\*(?!\*)", r"<em>\1</em>", text)

    if in_table and "\x00TOK" not in text:
        badge_map = {
            r"\b(Critical|High)\b": "badge-high",
            r"\bMedium\b": "badge-medium",
            r"\bLow\b": "badge-low",
            r"\b(Confirmed|Terkonfirmasi|Selesai)\b": "badge-confirmed",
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

    for _ in range(2):
        text = re.sub(r"\x00TOK(\d+)\x00", restore, text)
    return text


def compute_colgroup(headers: list[str]) -> str:
    n = len(headers)
    if n == 0:
        return ""
    weights: list[float] = []
    for h in headers:
        hl = h.lower().strip()
        if hl in ("#", "no", "no.", "f", "u", "id", "level", "bab", "phase", "fase"):
            weights.append(0.75)
        elif hl in ("method", "status", "risiko", "risk", "severity", "prioritas", "confidence", "sensitif", "peran", "role", "tipe"):
            weights.append(1.0)
        elif hl in ("jumlah", "domain", "kategori", "category", "volume jilid iv / phase j", "target phase j"):
            weights.append(1.15)
        elif any(k in hl for k in ("auth", "rbac", "guard", "otoritas", "hak akses", "status", "risiko")):
            weights.append(1.35)
        elif any(k in hl for k in ("endpoint", "path", "variabel", "kolom", "tabel", "berkas", "dokumen", "sumber", "ref", "kode", "nama", "rute", "lokasi")):
            weights.append(1.55)
        elif any(k in hl for k in ("deskripsi", "ringkasan", "keterangan", "fungsi", "dampak", "kondisi", "isi", "penjelasan", "celah", "alasan", "strategi", "perilaku", "mekanisme")):
            weights.append(2.35)
        else:
            weights.append(1.25)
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


def strip_md_formatting(text: str) -> str:
    t = re.sub(r"`([^`]+)`", r"\1", text)
    t = re.sub(r"\*{1,2}([^*]+)\*{1,2}", r"\1", t)
    return t.strip()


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
    first_chapter_seen = False
    pending_part = False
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

        # Raw HTML div passthrough (<div class="source-trace">...</div>)
        if s.startswith("<div "):
            html_parts.append(line)
            i += 1
            continue

        # Integrated Part Banner Marker
        pm = re.match(r"^<!--\s*PART_OPENER:\s*(.+?)\s*-->$", s)
        if pm:
            close_landscape_if_open()
            raw_part = pm.group(1).strip()
            if "|" in raw_part:
                part_title, part_desc = [x.strip() for x in raw_part.split("|", 1)]
            else:
                part_title, part_desc = raw_part, ""
            pid = slugify("part-" + part_title, used_ids)
            desc_html = f'<p class="part-banner-desc">{render_inline(part_desc)}</p>' if part_desc else ""
            html_parts.append(
                f'<div id="{pid}" class="part-banner">'
                '<div class="part-banner-eyebrow">SUN89 ADMIN · TECHNICAL HANDBOOK</div>'
                f'<h1 class="part-heading">{html.escape(part_title)}</h1>'
                f"{desc_html}"
                "</div>"
            )
            toc_entries.append({"id": pid, "level": 1, "title": part_title, "page": 0})
            pending_part = True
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
                    while html_parts and re.match(r"^<h[234]\b", html_parts[-1]):
                        moved_headings.insert(0, html_parts.pop())
                    html_parts.append('<div class="landscape-page">')
                    html_parts.extend(moved_headings)
                fig_cls = "diagram-figure" if (use_land or in_landscape_chapter) else "diagram-figure diagram-portrait"
                adapt_note = ""
                if dmeta.get("adaptNotes"):
                    adapt_note = " <em>[Catatan Layout: " + html.escape("; ".join(dmeta["adaptNotes"])) + "]</em>"
                html_parts.append(f'<figure class="{fig_cls}">')
                html_parts.append(svg_content)
                html_parts.append(
                    f'<figcaption class="diagram-caption"><strong>Gambar {html.escape(diag_id)}:</strong> '
                    f'{render_inline(caption)}{adapt_note}</figcaption>'
                )
                html_parts.append("</figure>")
                if use_land:
                    html_parts.append("</div>")
            else:
                html_parts.append(
                    f'<blockquote class="callout-warning"><p>Diagram <code>{diag_id}</code> tidak tersedia.</p></blockquote>'
                )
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

        # Horizontal Rule (omit when separating top-level chapters/parts, since CSS breaks chapters cleanly)
        if re.match(r"^-{3,}$", s) or re.match(r"^\*{3,}$", s):
            j = i + 1
            while j < n and not lines[j].strip():
                j += 1
            if j < n and (lines[j].strip().startswith("# ") or lines[j].strip().startswith("<!-- PART_OPENER:")):
                i += 1
                continue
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

            plain_title = strip_md_formatting(raw_title)

            if lvl == 1:
                close_landscape_if_open()
                is_land_ch = hid in landscape_chapters
                if is_land_ch:
                    html_parts.append('<div class="landscape-page">')
                    in_landscape_chapter = True
                    cls = "chapter-title after-part"
                elif pending_part or not first_chapter_seen:
                    cls = "chapter-title after-part"
                else:
                    cls = "chapter-title"
                pending_part = False
                first_chapter_seen = True
                html_parts.append(f'<h1 id="{hid}" class="{cls}">{render_inline(raw_title)}</h1>')
                has_parts = any(x["id"].startswith("part-") for x in toc_entries)
                toc_entries.append({"id": hid, "level": 2 if has_parts else 1, "title": plain_title, "page": 0})
            else:
                html_parts.append(f'<h{lvl} id="{hid}">{render_inline(raw_title)}</h{lvl}>')
                # Keep printed TOC uniform: Parts (level 1) + Chapters/Appendices (level 2), excluding H2s inside #ch-00
                toc_lvl = 3 if lvl == 2 else 99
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
                return [c.strip() for c in re.split(r"(?<!\\)\|", inner)]

            headers = split_row(lines[i])
            i += 2
            rows: list[list[str]] = []
            while i < n and lines[i].strip().startswith("|"):
                cells = split_row(lines[i])
                while len(cells) < len(headers):
                    cells.append("")
                rows.append(cells[:len(headers)])
                i += 1

            is_dense = len(headers) >= 6 or len(rows) >= 18
            tbl_cls = ' class="dense-table"' if is_dense else ""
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
                    break
                lm = re.match(r"^(?:[-*+]|\d+\.)\s+(.*)$", cs)
                if lm:
                    items.append(lm.group(1))
                elif lines[i].startswith("  ") and items:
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
<html lang="id">
<head>
<meta charset="utf-8" />
<title>{html.escape(meta.get('title', 'SUN89 Admin — Technical Handbook'))}</title>
<style>{css_text}</style>
</head>
<body>
<div class="cover-page">
  <div class="cover-top">
    <div class="cover-eyebrow">SUN89 BIRO JASA MANAGEMENT SYSTEM &middot; BUKU PEGANGAN TEKNIS TERPADU</div>
    <div class="cover-edition-badge">{html.escape(meta.get('volume', 'Technical Handbook v1.0'))}</div>
    <h1 class="cover-title">{html.escape(meta.get('title', 'SUN89 Admin — Technical Handbook'))}</h1>
    <p class="cover-subtitle">{html.escape(meta.get('subtitle', ''))}</p>
    <div class="cover-rule"></div>
    <div class="cover-scope-box">
      <strong>Cakupan &amp; Keterlacakan Sumber:</strong> {html.escape(meta.get('scope', ''))}
    </div>
  </div>

  <div class="cover-bottom">
    <table class="cover-meta-grid">
      <tr><td class="cover-meta-label">Versi Dokumen</td><td class="cover-meta-value">v{html.escape(meta.get('version', '1.0'))} (Edisi Konsolidasi Perdana)</td></tr>
      <tr><td class="cover-meta-label">Tanggal Terbit</td><td class="cover-meta-value">{html.escape(meta.get('date', '2026-11-20'))}</td></tr>
      <tr><td class="cover-meta-label">Baseline Sumber</td><td class="cover-meta-value">{html.escape(meta.get('baseline', 'docs/technical-documentation/01-70'))}</td></tr>
      <tr><td class="cover-meta-label">Audiens Target</td><td class="cover-meta-value">{html.escape(meta.get('audience', ''))}</td></tr>
    </table>
    <div class="cover-disclaimer">
      Publikasi teknis turunan ini disusun secara statis dari korpus dokumentasi utama <code>docs/technical-documentation/</code> (Phases A&ndash;I).
      Seluruh diskrepansi terkonfirmasi, estimasi risiko keamanan statis (non-pentest), ketidakpastian (<em>Unknown</em>), dan batasan verifikasi dipertahankan apa adanya.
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
        '<h1 class="toc-title">Daftar Isi</h1>\n'
        f'<ul class="toc-list">\n{chr(10).join(items_html)}\n</ul>\n'
        "</section>"
    )


def build_interior_html(meta: dict[str, str], toc_html: str, body_html: str, css_text: str) -> str:
    return f"""<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<title>{html.escape(meta.get('title', 'SUN89 Admin — Technical Handbook'))}</title>
<style>{css_text}</style>
</head>
<body>
{toc_html}
{body_html}
</body>
</html>"""


def make_header_footer(meta: dict[str, str]) -> tuple[str, str]:
    header = (
        '<div style="width:100%; font-family:Inter,Segoe UI,sans-serif; font-size:7pt; color:#64748B; '
        'padding:0 15mm 3px 15mm; border-bottom:0.5pt solid #CBD5E1; display:flex; justify-content:space-between;">'
        '<span style="font-weight:600; letter-spacing:0.04em;">SUN89 ADMIN &middot; TECHNICAL HANDBOOK</span>'
        f'<span>Panduan Teknis Terpadu &middot; v{html.escape(meta.get("version", "1.0"))}</span>'
        "</div>"
    )
    footer = (
        '<div style="width:100%; font-family:Inter,Segoe UI,sans-serif; font-size:7pt; color:#64748B; '
        'padding:3px 15mm 0 15mm; border-top:0.5pt solid #CBD5E1; display:flex; justify-content:space-between;">'
        f'<span>Baseline Statis: 01&ndash;70 (Phases A&ndash;I) &middot; {html.escape(meta.get("date", "2026-11-20"))}</span>'
        '<span>Halaman <span class="pageNumber"></span> dari <span class="totalPages"></span></span>'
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
    for pno in range(min(len(doc), 20)):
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


def finalize_pdf(
    cover_pdf: Path,
    interior_pdf: Path,
    out_pdf: Path,
    toc_entries: list[dict],
    meta: dict[str, str],
) -> tuple[int, int]:
    cover = fitz.open(cover_pdf)
    final_doc = fitz.open(interior_pdf)
    final_doc.insert_pdf(cover, start_at=0)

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

    final_doc.set_page_labels([
        {"startpage": 0, "prefix": "Cover", "style": ""},
        {"startpage": 1, "style": "D", "firstpagenum": 1},
    ])

    final_doc.set_metadata({
        "title": meta.get("title", "SUN89 Admin — Technical Handbook"),
        "subject": meta.get("subtitle", ""),
        "author": "SUN89 Technical Documentation Series (Phases A-I Consolidated)",
        "keywords": "SUN89, Technical Handbook, Architecture, Database, Security, Finance, Deployment",
        "creator": "SUN89 Handbook Toolchain (Chromium + PyMuPDF)",
    })

    final_doc.save(out_pdf, garbage=4, deflate=True)
    page_count = len(final_doc)
    final_doc.close()
    cover.close()
    return page_count, out_pdf.stat().st_size


def main():
    SCRATCH_BUILD.mkdir(parents=True, exist_ok=True)
    PDF_OUT.parent.mkdir(parents=True, exist_ok=True)

    font_css = load_font_face_css()
    base_css = font_css + "\n" + CSS_PATH.read_text(encoding="utf-8")
    diagrams_map = load_diagram_manifest()

    raw_md = SOURCE_MD.read_text(encoding="utf-8")
    meta, md_body = parse_pub_meta(raw_md)
    body_html, toc_entries = parse_markdown_to_html(
        md_body, diagrams_map, LANDSCAPE_CHAPTERS, TOC_MAX_LEVEL
    )

    cover_html_path = SCRATCH_BUILD / "handbook_cover.html"
    cover_pdf_path = SCRATCH_BUILD / "handbook_cover.pdf"
    pass1_html_path = SCRATCH_BUILD / "handbook_pass1.html"
    pass1_pdf_path = SCRATCH_BUILD / "handbook_pass1.pdf"
    pass2_html_path = SCRATCH_BUILD / "handbook_pass2.html"
    pass2_pdf_path = SCRATCH_BUILD / "handbook_pass2.pdf"

    cover_html_path.write_text(build_cover_html(meta, base_css), encoding="utf-8")
    pass1_html_path.write_text(
        build_interior_html(meta, build_toc_html(toc_entries), body_html, base_css),
        encoding="utf-8",
    )

    header_tpl, footer_tpl = make_header_footer(meta)

    print("Running Pass 1 (Cover + Handbook Interior)...")
    run_chrome_jobs([
        {
            "htmlPath": str(cover_html_path),
            "outPdf": str(cover_pdf_path),
            "displayHeaderFooter": False,
        },
        {
            "htmlPath": str(pass1_html_path),
            "outPdf": str(pass1_pdf_path),
            "displayHeaderFooter": True,
            "headerTemplate": header_tpl,
            "footerTemplate": footer_tpl,
        },
    ])

    updated_toc = extract_toc_pages(pass1_pdf_path, toc_entries)
    pass2_html_path.write_text(
        build_interior_html(meta, build_toc_html(updated_toc), body_html, base_css),
        encoding="utf-8",
    )

    print("Running Pass 2 (Exact TOC Page Numbers)...")
    run_chrome_jobs([
        {
            "htmlPath": str(pass2_html_path),
            "outPdf": str(pass2_pdf_path),
            "displayHeaderFooter": True,
            "headerTemplate": header_tpl,
            "footerTemplate": footer_tpl,
        },
    ])

    print("Finalizing PDF (Cover Merge + Outline Bookmarks + Page Labels)...")
    pages, size_bytes = finalize_pdf(
        cover_pdf_path, pass2_pdf_path, PDF_OUT, updated_toc, meta
    )
    print(
        f"FINAL HANDBOOK PDF: {PDF_OUT.name} | Pages={pages} | "
        f"Bytes={size_bytes} ({size_bytes / 1024:.1f} KB) | TOC_Entries={len(updated_toc)}"
    )


if __name__ == "__main__":
    main()
