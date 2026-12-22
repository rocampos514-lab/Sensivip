#!/usr/bin/env python3
"""Genera docs/index.html a partir de docs/api.md, la única fuente de la documentación.

Uso: python3 paynext/docs/build.py
"""
import html
import pathlib
import re
import unicodedata

HERE = pathlib.Path(__file__).resolve().parent
LANGS = {"bash": "cURL", "javascript": "Node.js", "php": "PHP", "json": "JSON", "text": ""}


def slug(text):
    plain = unicodedata.normalize("NFD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", plain).strip("-")


def inline(text):
    out = html.escape(text, quote=False)
    out = re.sub(r"`([^`]+)`", r"<code>\1</code>", out)
    return re.sub(r"\*\*([^*]+)\*\*", r"<strong>\1</strong>", out)


def code_block(blocks):
    """Bloques seguidos forman un solo panel; con más de uno, se elige el lenguaje con pestañas."""
    tabs = "".join(f"<span data-tab>{LANGS.get(lang, lang)}</span>" for lang, _ in blocks if LANGS.get(lang, lang))
    head = f'<div class="code-head">{tabs}<button type="button" data-copy hidden>Copiar</button></div>'
    panes = "".join(f'<pre data-lang="{LANGS.get(lang, lang)}"><code>{html.escape(body, quote=False)}</code></pre>' for lang, body in blocks)
    return f'<div class="code">{head}{panes}</div>'


def render(source):
    lines = source.split("\n")
    title, intro, sections, out = "", "", [], []
    i, open_section = 0, False
    while i < len(lines):
        line = lines[i]
        if not line.strip():
            i += 1
        elif line.startswith("# "):
            title = line[2:]
            intro = lines[i + 2]
            i += 3
        elif line.startswith("## "):
            name = line[3:]
            sections.append((slug(name), name))
            out.append(("</section>" if open_section else "") + f'<section id="{slug(name)}"><h2>{inline(name)}</h2>')
            open_section = True
            i += 1
        elif line.startswith("```"):
            blocks = []
            while i < len(lines) and lines[i].startswith("```"):
                lang, body = lines[i][3:], []
                i += 1
                while lines[i] != "```":
                    body.append(lines[i])
                    i += 1
                blocks.append((lang, "\n".join(body)))
                i += 1
                # Solo se agrupan cURL, Node.js y PHP: son alternativas del mismo ejemplo.
                j = i
                while j < len(lines) and not lines[j].strip():
                    j += 1
                nxt = lines[j][3:] if j < len(lines) and lines[j].startswith("```") else None
                if nxt and {lang, nxt} <= {"bash", "javascript", "php"}:
                    i = j
                else:
                    break
            out.append(code_block(blocks))
        elif line.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append([c.strip() for c in lines[i].strip("|").split("|")])
                i += 1
            head, body = rows[0], rows[2:]
            th = "".join(f"<th>{inline(c)}</th>" for c in head)
            trs = "".join("<tr>" + "".join(f'<td data-label="{html.escape(head[n].strip("`"))}">{inline(c)}</td>' for n, c in enumerate(r)) + "</tr>" for r in body)
            out.append(f"<table><thead><tr>{th}</tr></thead><tbody>{trs}</tbody></table>")
        elif re.match(r"(-|\d+\.) ", line):
            tag = "ul" if line.startswith("-") else "ol"
            items = []
            while i < len(lines) and re.match(r"(-|\d+\.) ", lines[i]):
                items.append(f"<li>{inline(lines[i].split(' ', 1)[1])}</li>")
                i += 1
            out.append(f"<{tag}>{''.join(items)}</{tag}>")
        else:
            out.append(f"<p>{inline(line)}</p>")
            i += 1
    if open_section:
        out.append("</section>")
    return title, intro, sections, "\n".join(out)


def main():
    title, intro, sections, body = render((HERE / "api.md").read_text(encoding="utf-8"))
    toc = "".join(f'<li><a href="#{s}">{html.escape(n)}</a></li>' for s, n in sections)
    page = (HERE / "template.html").read_text(encoding="utf-8")
    for key, value in {"TITLE": html.escape(title), "INTRO": inline(intro), "TOC": toc, "BODY": body}.items():
        page = page.replace("{{" + key + "}}", value)
    (HERE / "index.html").write_text(page, encoding="utf-8")


if __name__ == "__main__":
    main()
