#!/usr/bin/env python3
"""Rebuild dictionary WebPs and logical display sizes (PyMuPDF, Pillow, NumPy)."""

import argparse
from contextlib import ExitStack
from io import BytesIO
import json
from pathlib import Path
import re

import fitz
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps

from apply_clipped_figure_fixes import ROOT, SPEC, add_pdf_option, crop, pdf_paths


LOGICAL_SCALE = 1.4518
RENDER_SCALE = 2 * LOGICAL_SCALE
FIGURE = re.compile(r'\{"src":"([^"]+/figures/([^"/]+)\.webp)","w":\d+,"h":\d+\}')
INK = "#3c3836"


def redraw(image, documents, entry, font_path):
    left, top, right, bottom = entry["pad"]
    x0, y0, _, _ = entry["rect"]
    scale = RENDER_SCALE
    result = Image.new("RGB", (image.width + round((left + right) * scale),
                              image.height + round((top + bottom) * scale)), "white")
    result.paste(image, (round(left * scale), round(top * scale)))
    draw = ImageDraw.Draw(result)

    def point(x, y):
        return (x - x0 + left) * scale, (y - y0 + top) * scale

    for operation in entry["draw"]:
        width = max(1, round(operation.get("width", 0.7) * scale))
        if "clear" in operation or "box" in operation:
            x1, y1, x2, y2 = operation.get("clear", operation.get("box"))
            bounds = (*point(x1, y1), *point(x2, y2))
            if "clear" in operation:
                draw.rectangle(bounds, fill="white")
            else:
                draw.rectangle(bounds, outline=INK, width=width)
        elif "lines" in operation:
            draw.line([point(*pair) for pair in operation["lines"]],
                      fill=INK, width=width, joint="curve")
        elif "text" in operation:
            label = operation["text"]
            font = ImageFont.truetype(str(font_path), round(operation["size"] * scale))
            font_left, font_top, _, font_bottom = font.getbbox(label)
            x, y = point(operation["left"], operation["middle"])
            draw.text((x - font_left, y - (font_top + font_bottom) / 2),
                      label, font=font, fill=INK)
        elif "paste" in operation:
            region = {"vol": entry["vol"], "page": operation.get("page", entry["page"]),
                      "rect": operation["paste"]}
            pasted = crop(documents, region, scale * operation["scale"])
            pixels = np.asarray(pasted).astype(float)
            lightest = pixels.max(axis=2)
            darkest = pixels.min(axis=2)
            pixels[(darkest > 200) & (lightest - darkest < 16)] = 255
            if "gain" in operation:
                white = pixels.min(axis=2) >= 254
                pixels = np.clip(pixels * operation["gain"], 0, 255)
                pixels[white] = 255
            position = tuple(round(value) for value in point(operation["left"], operation["top"]))
            result.paste(Image.fromarray(pixels.round().astype(np.uint8)), position)
        else:
            raise ValueError(f"unknown redraw operation: {operation}")
    return result


def sample_photo(documents, entry, x, y):
    m0, m1, m2, m3, m4, m5 = entry["map"]
    scale = RENDER_SCALE * max(1, 1 / m0)
    source_x = m0 * x + m1 * y + m2
    source_y = m3 * x + m4 * y + m5
    rect = (source_x.min() - 2, source_y.min() - 2,
            source_x.max() + 2, source_y.max() + 2)
    page = documents[entry["vol"]][entry["source_page"]]
    pixmap = page.get_pixmap(matrix=fitz.Matrix(scale, scale), clip=fitz.Rect(rect))
    pixels = np.frombuffer(pixmap.samples, np.uint8).reshape(pixmap.height, pixmap.width, 3)
    # Coordinates within the rendered region are measured from pixel centers.
    x = np.clip(source_x * scale - pixmap.x - 0.5, 0, pixmap.width - 1.001)
    y = np.clip(source_y * scale - pixmap.y - 0.5, 0, pixmap.height - 1.001)
    col, row = x.astype(int), y.astype(int)
    dx, dy = (x - col)[..., None], (y - row)[..., None]
    upper = pixels[row, col] * (1 - dx) + pixels[row, col + 1] * dx
    lower = pixels[row + 1, col] * (1 - dx) + pixels[row + 1, col + 1] * dx
    return upper * (1 - dy) + lower * dy


def erase_leader_lines(pixels, x, y, entry):
    half_width = 0.45 / entry["map"][0] + 0.6
    for intercept, slope in entry["erase"]:
        for column, position in enumerate(x):
            center = intercept + slope * (position - entry["end"])
            distance = y - center
            inside = abs(distance) <= half_width
            if not inside.any():
                continue
            above = (distance < -half_width) & (distance >= -half_width - 0.9)
            below = (distance > half_width) & (distance <= half_width + 0.9)
            if not (above | below).any():
                continue
            upper_color = pixels[above if above.any() else below, column].mean(axis=0)
            lower_color = pixels[below, column].mean(axis=0) if below.any() else upper_color
            weight = ((distance[inside] + half_width) / (2 * half_width))[:, None]
            pixels[inside, column] = upper_color * (1 - weight) + lower_color * weight


def complete_photo(documents, entry):
    left, top, _, bottom = entry["rect"]
    edge, end = entry["edge"], entry["end"]
    scale = RENDER_SCALE
    original = crop(documents, {**entry, "rect": (left, top, edge, bottom)}, scale)
    width = round((end + 1.2 - left) * scale)
    result = np.full((original.height, width, 3), 255.0)
    copy_width = min(width, original.width)
    result[:, :copy_width] = np.asarray(original)[:, :copy_width]
    seam = edge - 3.5
    first_col = int((seam - left) * scale)
    last_col = int((end - left) * scale)
    first_row = max(0, int((entry["top"] - top) * scale))
    last_row = min(original.height, round((entry["bottom"] - top) * scale))
    x = left + (np.arange(first_col, last_col) + 0.5) / scale
    y = top + (np.arange(first_row, last_row) + 0.5) / scale
    grid_x, grid_y = np.meshgrid(x, y)
    strip = sample_photo(documents, entry, grid_x, grid_y)
    strip = np.clip(strip * entry["gain"] + entry["offset"], 0, 255)
    erase_leader_lines(strip, x, y, entry)
    weight = np.clip((x - seam) / 2.5, 0, 1)[None, :, None]
    region = result[first_row:last_row, first_col:last_col]
    region[:] = region * (1 - weight) + strip * weight
    return Image.fromarray(result.round().astype(np.uint8))


def composite(stem, image, documents, guide_entry, font_path):
    # Repairs use the old figure's logical pixel grid. Each unit is two output pixels.
    extensions = {
        "e2039-q1": 10, "e3011-q1": 8, "e3015-q1": 16, "e3024-q1": 12,
        "e3031-q1": 22, "e3101-q1": 5, "e3216-q1": 15, "e3256-q1": 14,
        "e4009-q1": 14,
    }
    result = Image.new("RGB", (image.width + 2 * extensions[stem], image.height), "white")
    result.paste(image)
    draw = ImageDraw.Draw(result)

    def clear(box):
        draw.rectangle(tuple(round(2 * value) for value in box), fill="white")

    def label(x, y, text, size, left=False):
        font = ImageFont.truetype(str(font_path), round(2 * size))
        x0, y0, x1, y1 = font.getbbox(text)
        draw.text((2 * x - (x0 if left else (x0 + x1) / 2), 2 * y - (y0 + y1) / 2),
                  text, font=font, fill="#24211f")

    if stem == "e3216-q1":
        clear((347, 0, result.width / 2, result.height / 2))
        guide = ImageOps.autocontrast(ImageOps.grayscale(crop(documents, guide_entry, RENDER_SCALE)),
                                      cutoff=(0, 12))
        # Scale each arch to align its horizontal occlusal line with the adjacent group.
        for source_box, top, height in [((1, 1, 204, 143), 6, 59), ((1, 165, 204, 285), 73, 49)]:
            arch = guide.crop(source_box).resize((158, 2 * height), Image.Resampling.LANCZOS)
            result.paste(arch, (698, 2 * top))
        label(388.5, 140, "オ", 11)
    elif stem == "e3015-q1":
        label(175, 55, "イ", 10)
        label(177, 124, "ウ", 10)
    elif stem == "e3031-q1":
        clear((138, 60, result.width / 2, 104))
        label(150, 68, "イ", 20)
        label(150, 97, "ウ", 20)
    elif stem == "e3256-q1":
        label(223, 90, "オ", 9)
    elif stem == "e3024-q1":
        clear((118, 67, result.width / 2, 87))
        for y in (128, 177):
            draw.line((257, y, result.width - 6, y), fill="#352f2a", width=3)
        label(131, 77, "ア", 17)
    elif stem == "e3011-q1":
        clear((122, 35, result.width / 2, 62))
        label(134, 48, "イ", 25)
    elif stem == "e2039-q1":
        clear((126, 82, result.width / 2, 100))
        label(127, 90, "鰓弓", 14, left=True)
    elif stem == "e4009-q1":
        clear((123, 94, result.width / 2, 120))
        label(124, 100, "実線：移動前", 10.5, left=True)
        label(124, 112, "破線：移動後", 10.5, left=True)
    elif stem == "e3101-q1":
        clear((217, 0, result.width / 2, result.height / 2))
        for y, text in [(20, "ア"), (42, "イ"), (75, "ウ")]:
            label(224, y, text, 11)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    add_pdf_option(parser)
    parser.add_argument("--font", type=Path, required=True, help="Japanese sans-serif TTC or TTF")
    parser.add_argument("--composite-font", type=Path,
                        help="font for existing composites, defaults to --font")
    args = parser.parse_args()
    spec = json.loads(SPEC.read_bytes())
    entries = spec["dictionary"] | spec["composites"] | spec["redraw"] | spec["complete"]
    paths = pdf_paths(parser, args, [*entries.values(), spec["guide"]])
    pending_figures = {}
    pending_text = {}

    with ExitStack() as stack:
        documents = {volume: stack.enter_context(fitz.open(path)) for volume, path in paths.items()}

        def replace(match):
            path, stem = match.groups()
            if stem not in entries:
                stem = stem.removesuffix("b")
            if stem not in entries:
                return match[0]
            new = ROOT / Path(path).with_name(f"{stem}b.webp")
            entry = entries[stem]
            x0, y0, x1, y1 = entry["rect"]
            logical_width = (x1 - x0) * LOGICAL_SCALE
            logical_height = (y1 - y0) * LOGICAL_SCALE
            if stem in spec["complete"]:
                image = complete_photo(documents, entry)
                logical_width = (entry["end"] + 1.2 - x0) * LOGICAL_SCALE
            else:
                image = crop(documents, entry, RENDER_SCALE)
            if stem in spec["redraw"]:
                image = redraw(image, documents, entry, args.font)
                left, top, right, bottom = entry["pad"]
                logical_width = (x1 - x0 + left + right) * LOGICAL_SCALE
                logical_height = (y1 - y0 + top + bottom) * LOGICAL_SCALE
            if stem in spec["composites"]:
                base_width = image.width
                image = composite(stem, image, documents, spec["guide"],
                                  args.composite_font or args.font)
                logical_width += (image.width - base_width) / 2
            buffer = BytesIO()
            image.save(buffer, "WEBP", quality=88, method=6)
            if stem in pending_figures:
                raise ValueError(f"duplicate figure reference: {stem}")
            pending_figures[stem] = new, buffer.getvalue()
            return json.dumps({
                "src": new.relative_to(ROOT).as_posix(),
                "w": round(logical_width),
                "h": round(logical_height),
            }, separators=(",", ":"))

        for folder in ("exercises", "mock-exams"):
            path = ROOT / "dictionary-assets" / folder / "text.json"
            pending_text[path] = FIGURE.sub(replace, path.read_text(encoding="utf-8"))
    if pending_figures.keys() != entries.keys():
        raise ValueError(f"missing figure references: {sorted(entries.keys() - pending_figures.keys())}")
    # Keep old filenames available to screens that still use cached question text.
    for new, payload in pending_figures.values():
        new.write_bytes(payload)
    for path, content in pending_text.items():
        path.write_text(content, encoding="utf-8")
    print(f"Processed {len(pending_figures)} dictionary figures")


if __name__ == "__main__":
    main()
