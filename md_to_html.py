"""Turn Markdown into one self-contained HTML page with a clean stylesheet.

    python3 md_to_html.py content.md /workspace/out/report.html [--title "Page title"] [--lang ja]

Markdown as usual (headings, lists, tables, images, code, quotes). Local images
become data URIs so the page needs nothing else; light and dark colour schemes
come from the reader's system; the page prints well. The result is checked for
external references, which the chat preview blocks.
"""

import sys
from html import escape
from pathlib import Path

import markdown

from html_common import PAGE_CSS, check_external, inline_images, print, write_page


def main(argv: list[str]) -> int:
    args = [a for a in argv if not a.startswith("--")]
    opts = {a.split("=")[0]: (a.split("=", 1)[1] if "=" in a else None) for a in argv if a.startswith("--")}
    if len(args) != 2:
        print(__doc__)
        return 2
    md_path, out_path = Path(args[0]), Path(args[1])
    if not md_path.exists():
        print(f"FAILED  {md_path}: no such file")
        return 1
    text = md_path.read_text(encoding="utf-8")
    body = markdown.markdown(text, extensions=["tables", "fenced_code", "sane_lists", "toc"], output_format="html5")
    first_heading = next((l.lstrip("# ").strip() for l in text.splitlines() if l.startswith("# ")), None)
    title = opts.get("--title") or first_heading or out_path.stem
    lang = opts.get("--lang") or "en"
    html = f"""<!doctype html>
<html lang="{escape(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{escape(title)}</title>
<style>{PAGE_CSS}</style>
</head>
<body>
<main>
{body}
</main>
</body>
</html>
"""
    html, embedded, missing = inline_images(html, md_path.parent)
    for m in missing:
        print(f"warning  image not found, left as is: {m}")
    problems = check_external(html)
    for p in problems:
        print(f"warning  {p}")
    return write_page(html, out_path, f"{len(embedded)} images embedded" + (f", {len(problems)} warnings" if problems else ""))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
