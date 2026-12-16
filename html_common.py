"""Shared pieces for the html-page skill: inline local images, check for
external references, write the final page with a summary line."""

import base64
import functools
import mimetypes
import re
from pathlib import Path

print = functools.partial(print, flush=True)

MAX_PAGE_BYTES = 8 * 1024 * 1024
EXTERNAL = re.compile(r"""(?:src|href)\s*=\s*["'](?P<url>(?:https?:)?//[^"']+)["']""", re.I)
IMG_LOCAL = re.compile(r"""(<img\b[^>]*?\bsrc\s*=\s*["'])(?P<path>(?!data:|https?:|//)[^"']+)(["'])""", re.I)
CSS_URL_LOCAL = re.compile(r"""url\(\s*["']?(?P<path>(?!data:|https?:|//)[^"')]+)["']?\s*\)""", re.I)
STYLESHEET_LINK = re.compile(r"""<link\b[^>]*rel\s*=\s*["']stylesheet["'][^>]*>""", re.I)
SCRIPT_SRC = re.compile(r"""<script\b[^>]*\bsrc\s*=""", re.I)
FETCH = re.compile(r"\b(fetch|XMLHttpRequest|WebSocket|EventSource)\s*\(", re.I)

PAGE_CSS = """
:root { color-scheme: light dark; --fg:#1b1b1f; --bg:#ffffff; --muted:#5f6368; --line:#e3e3e7; --accent:#2b5bd7; --soft:#f3f5fa; }
@media (prefers-color-scheme: dark) { :root { --fg:#e8e8ee; --bg:#111318; --muted:#a0a4ad; --line:#2a2d35; --accent:#8db2ff; --soft:#181b22; } }
* { box-sizing: border-box; }
html { font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans JP", sans-serif; color: var(--fg); background: var(--bg); }
body { margin: 0; padding: 32px 20px 64px; }
main { max-width: 820px; margin: 0 auto; }
h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 .4em; text-wrap: balance; }
h2 { font-size: 1.35rem; margin: 2em 0 .5em; padding-top: .6em; border-top: 1px solid var(--line); }
h3 { font-size: 1.1rem; margin: 1.5em 0 .4em; }
p, ul, ol { margin: 0 0 1em; }
li { margin: .2em 0; }
a { color: var(--accent); }
code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: .92em; background: var(--soft); padding: .1em .35em; border-radius: 4px; }
pre { background: var(--soft); padding: 14px 16px; border-radius: 8px; overflow-x: auto; }
pre code { background: none; padding: 0; }
table { width: 100%; border-collapse: collapse; margin: 1em 0 1.5em; font-variant-numeric: tabular-nums; }
th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { font-weight: 600; color: var(--muted); font-size: .9em; letter-spacing: .02em; }
td.num, th.num { text-align: right; }
img { max-width: 100%; height: auto; display: block; margin: 1em auto; border-radius: 6px; }
figure { margin: 1.5em 0; } figcaption { text-align: center; color: var(--muted); font-size: .9em; margin-top: .4em; }
blockquote { margin: 1em 0; padding: .2em 1em; border-left: 3px solid var(--line); color: var(--muted); }
.meta { color: var(--muted); font-size: .95em; margin-bottom: 2em; }
hr { border: 0; border-top: 1px solid var(--line); margin: 2em 0; }
@media print { body { padding: 0; } h2 { break-after: avoid; } table, figure, pre { break-inside: avoid; } }
"""


def inline_images(html: str, base: Path) -> tuple[str, list[str], list[str]]:
    """Replace local image paths (HTML src and CSS url()) with data URIs."""
    embedded: list[str] = []
    missing: list[str] = []

    def data_uri(raw: str) -> str | None:
        path = Path(raw)
        if not path.is_absolute():
            path = base / path
        if not path.exists() or not path.is_file():
            missing.append(raw)
            return None
        mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        embedded.append(f"{path.name} ({path.stat().st_size / 1024:.0f} KB)")
        return f"data:{mime};base64,{base64.b64encode(path.read_bytes()).decode('ascii')}"

    def img_sub(m: re.Match) -> str:
        uri = data_uri(m.group("path"))
        return f"{m.group(1)}{uri}{m.group(3)}" if uri else m.group(0)

    def css_sub(m: re.Match) -> str:
        uri = data_uri(m.group("path"))
        return f"url({uri})" if uri else m.group(0)

    html = IMG_LOCAL.sub(img_sub, html)
    html = CSS_URL_LOCAL.sub(css_sub, html)
    return html, embedded, missing


def check_external(html: str) -> list[str]:
    """Anything the chat preview would block: it allows no network at all."""
    problems: list[str] = []
    for m in EXTERNAL.finditer(html):
        problems.append(f"external reference will not load in the preview: {m.group('url')[:80]}")
    if STYLESHEET_LINK.search(html):
        problems.append("<link rel=stylesheet> will not load; put the CSS in a <style> block")
    if SCRIPT_SRC.search(html):
        problems.append("<script src=…> will not load; put the JavaScript inline")
    if FETCH.search(html):
        problems.append("fetch/XMLHttpRequest/WebSocket are blocked in the preview; embed the data in the page")
    return problems


def write_page(html: str, out_path: Path, label: str) -> int:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    data = html.encode("utf-8")
    if len(data) > MAX_PAGE_BYTES:
        print(f"FAILED  {out_path.name} is {len(data) / 1024 / 1024:.1f} MB; keep pages under {MAX_PAGE_BYTES // (1024 * 1024)} MB (smaller images, fewer of them)")
        return 1
    out_path.write_bytes(data)
    print(f"ok  {out_path} ({len(data) / 1024:.0f} KB): {label}")
    return 0
