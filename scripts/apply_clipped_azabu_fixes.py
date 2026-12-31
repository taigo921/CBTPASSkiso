#!/usr/bin/env python3
"""Rebuild the replacement Azabu 2026 figures from the checked-in page images."""

import json
from pathlib import Path
import re

from PIL import Image


ROOT = Path(__file__).resolve().parents[1]
AZABU = Path("mock-assets/azabu-2026")


def main():
    entries = json.loads((ROOT / "scripts/clipped_figure_fixes.json").read_bytes())["azabu"]
    text_path = ROOT / AZABU / "text.js"
    text = text_path.read_text(encoding="utf-8")
    pending = []

    for stem, entry in entries.items():
        figure = AZABU / "figures" / stem
        with Image.open(ROOT / AZABU / entry["src"]) as page:
            left, top, right, bottom = entry["rect"]
            if not (0 <= left < right <= page.width and 0 <= top < bottom <= page.height):
                raise ValueError(f"crop outside source image: {stem}")
            image = page.crop(entry["rect"])
        if image.width > 820:
            image = image.resize((820, round(image.height * 820 / image.width)),
                                 Image.Resampling.LANCZOS)

        new = figure.with_name(f"{stem}b.webp")
        pattern = rf'"src":"{re.escape(figure.as_posix())}b?\.webp","w":\d+,"h":\d+'
        replacement = f'"src":"{new.as_posix()}","w":{image.width},"h":{image.height}'
        text, count = re.subn(pattern, replacement, text)
        if count != 1:
            raise ValueError(f"expected one figure reference for {stem}, found {count}")
        pending.append((image, new))

    # Keep old filenames available to screens that still use cached question text.
    for image, new in pending:
        image.save(ROOT / new, "WEBP", quality=88, method=6)
    text_path.write_text(text, encoding="utf-8")
    print(f"Processed {len(pending)} Azabu 2026 figures")


if __name__ == "__main__":
    main()
