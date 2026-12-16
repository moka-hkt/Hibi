"""Finish a hand-written HTML page: inline local images, check it will render
in the chat preview, write it to /workspace/out/.

    python3 finalize_html.py /workspace/page.html /workspace/out/dashboard.html

The chat preview runs the page in a sandboxed frame with no network: no CDN
scripts, no web fonts, no stylesheets by URL, no fetch. Inline CSS and
JavaScript run; images must be data URIs (this script converts local paths).
Prints `ok` with a size, or `warning` lines naming what would not load.
"""

import sys
from pathlib import Path

from html_common import check_external, inline_images, print, write_page


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    src, out_path = Path(argv[0]), Path(argv[1])
    if not src.exists():
        print(f"FAILED  {src}: no such file")
        return 1
    html = src.read_text(encoding="utf-8")
    if "<html" not in html.lower():
        html = f'<!doctype html>\n<html lang="en">\n<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>{out_path.stem}</title></head>\n<body>\n{html}\n</body>\n</html>\n'
        print("note  wrapped the fragment in a full document")
    html, embedded, missing = inline_images(html, src.parent)
    for m in missing:
        print(f"warning  image not found, left as is: {m}")
    problems = check_external(html)
    for p in problems:
        print(f"warning  {p}")
    return write_page(html, out_path, f"{len(embedded)} images embedded" + (f", {len(problems)} warnings" if problems else ""))


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
