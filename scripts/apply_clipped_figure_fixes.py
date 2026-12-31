#!/usr/bin/env python3
"""Rebuild clipped question images from caller-supplied PDFs (PyMuPDF, Pillow)."""

import argparse
import base64
from concurrent.futures import ProcessPoolExecutor
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess

import fitz
from PIL import Image


ROOT = Path(__file__).resolve().parent.parent
SPEC = Path(__file__).with_name("clipped_figure_fixes.json")
BASELINE = "4a95e85"
RESTORE_UID = "ANS4-E-3-4-1-007"
IMAGE_FIELD = re.compile(rb'(?<="image_base64")\s*:\s*"([^"\\]+)"')
# Keep the original per-file ceiling when a rebuild needs extra compression.
SIZE_LIMITS = {
    "E1-001-020.json": 892_147,
    "E2-001-020.json": 848_158,
    "E3-001-040.json": 1_860_976,
    "E3.json": 19_018_290,
}
# Keep the previous encoding for files whose fixed ceiling now permits a
# higher quality setting. This avoids rewriting otherwise unchanged crops.
PREFERRED_SETTINGS = {"E3.json": (None, 4)}
MIME = {"JPEG": "jpeg", "PNG": "png", "WEBP": "webp"}


def crop(documents, entry, scale):
    image = render_crop(documents, entry, scale)
    if "below" not in entry:
        return image
    lower = render_crop(documents, {"vol": entry["vol"], **entry["below"]}, scale)
    width = max(image.width, lower.width)
    gap = round(8 * scale)
    combined = Image.new("RGB", (width, image.height + gap + lower.height), "white")
    combined.paste(image, ((width - image.width) // 2, 0))
    combined.paste(lower, ((width - lower.width) // 2, image.height + gap))
    return combined


def render_crop(documents, entry, scale):
    page = documents[entry["vol"]][entry["page"]]
    rect = fitz.Rect(entry["rect"]) & page.rect
    pixmap = page.get_pixmap(matrix=fitz.Matrix(scale, scale), clip=rect, alpha=False)
    image = Image.frombytes("RGB", (pixmap.width, pixmap.height), pixmap.samples)
    if not entry.get("keep"):
        return image
    masked = Image.new("RGB", image.size, "white")
    for kept_rect in entry["keep"]:
        x0, y0, x1, y1 = kept_rect
        box = (
            max(0, int((x0 - rect.x0) * scale)),
            max(0, int((y0 - rect.y0) * scale)),
            min(image.width, int((x1 - rect.x0) * scale)),
            min(image.height, int((y1 - rect.y0) * scale)),
        )
        masked.paste(image.crop(box), box[:2])
    return masked


def add_pdf_option(parser):
    parser.add_argument("--pdf", action="append", metavar="VOL=PATH", required=True,
                        help="source PDF for each volume, repeat for each volume")


def pdf_paths(parser, args, entries):
    paths = {}
    for item in args.pdf:
        volume, separator, path = item.partition("=")
        if not separator or volume in paths or not Path(path).is_file():
            parser.error(f"invalid --pdf mapping for {volume}")
        paths[volume] = Path(path)
    missing = {entry["vol"] for entry in entries} - paths.keys()
    if missing:
        parser.error(f"missing --pdf mappings: {', '.join(sorted(missing))}")
    return paths


def encode(image, image_format, quality_reduction):
    buffer = BytesIO()
    if image_format == "PNG":
        image.quantize(colors=48).save(buffer, "PNG", optimize=True)
    elif image_format == "JPEG":
        image.save(buffer, "JPEG", quality=80 - quality_reduction, optimize=True)
    elif image_format == "WEBP":
        image.save(buffer, "WEBP", quality=82 - quality_reduction, method=6)
    else:
        raise ValueError(f"unsupported image format: {image_format}")
    return f"data:image/{MIME[image_format]};base64,".encode() + base64.b64encode(buffer.getvalue())


def prepare_data_file(path, specs, paths):
    original = path.read_bytes()
    questions = json.loads(original)
    targets = {q["uid"] for q in questions if q["uid"] in specs or q["uid"] == RESTORE_UID}
    if not targets:
        return path, original, set(), None

    baseline = subprocess.check_output(["git", "show", f"{BASELINE}:data/{path.name}"], cwd=ROOT)
    baseline_images = {q["uid"]: q.get("image_base64") for q in json.loads(baseline)}

    # Match fields in their parsed row order, retaining every byte outside the image values.
    matches = list(IMAGE_FIELD.finditer(original))
    values = [q["image_base64"] for q in questions if q.get("image_base64")]
    if [m[1].decode("ascii") for m in matches] != values:
        raise ValueError(f"image field layout differs from parsed rows in {path.name}")
    rendered = {}
    documents = {}
    try:
        for uid in sorted(targets - {RESTORE_UID}):
            value = baseline_images[uid]
            entry = specs[uid]
            volume = entry["vol"]
            if volume not in documents:
                documents[volume] = fitz.open(paths[volume])
            with Image.open(BytesIO(base64.b64decode(value.split(",")[-1], validate=True))) as old:
                width = max(820, old.width)
                image_format = old.format if value.startswith("data:") else "JPEG"
            image = crop(documents, entry, 4)
            if image.width > width:
                image = image.resize((width, round(image.height * width / image.width)),
                                     Image.Resampling.LANCZOS)
            rendered[uid] = (image, image_format)
    finally:
        for document in documents.values():
            document.close()

    image_uids = [q["uid"] for q in questions if q.get("image_base64")]
    limit = 2_999_999 if path.name.startswith("answer") else len(baseline) * 11 // 10
    limit = SIZE_LIMITS.get(path.name, limit)
    # Prefer the full width, then trade resolution for compression before
    # lowering quality further on especially dense scans.
    settings = [(None, q) for q in (0, 4, 8, 12)]
    settings += [(w, q) for w in (740, 660, 580, 500) for q in (4, 8, 12, 16)]
    if path.name in PREFERRED_SETTINGS:
        settings = settings[settings.index(PREFERRED_SETTINGS[path.name]):]
    for width_cap, reduction in settings:
        replacements = {}
        for uid, (image, image_format) in rendered.items():
            if width_cap and image.width > width_cap:
                image = image.resize((width_cap, round(image.height * width_cap / image.width)),
                                     Image.Resampling.LANCZOS)
            replacements[uid] = encode(image, image_format, reduction)
        if RESTORE_UID in targets:
            replacements[RESTORE_UID] = baseline_images[RESTORE_UID].encode("ascii")
        updated = bytearray()
        offset = 0
        for uid, match in zip(image_uids, matches):
            if uid in replacements:
                updated.extend(original[offset:match.start(1)])
                updated.extend(replacements[uid])
                offset = match.end(1)
        updated.extend(original[offset:])
        if len(updated) <= limit:
            return path, updated, targets, (limit, width_cap, reduction)
    raise ValueError(f"could not meet image size budget for {path.name}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    add_pdf_option(parser)
    parser.add_argument("--jobs", type=int, choices=range(1, 7), default=1)
    args = parser.parse_args()
    specs = json.loads(SPEC.read_bytes())["data"]
    paths = pdf_paths(parser, args, specs.values())
    files = sorted((ROOT / "data").glob("*.json"))
    with ProcessPoolExecutor(args.jobs) as pool:
        futures = [pool.submit(prepare_data_file, path, specs, paths) for path in files]
        results = [future.result() for future in futures]
    seen = set()
    for path, _, uids, _ in results:
        if seen & uids:
            raise ValueError(f"duplicate target UID in {path.name}")
        seen.update(uids)
    expected = specs.keys() | {RESTORE_UID}
    if seen != expected:
        raise ValueError(f"missing target UIDs: {sorted(expected - seen)}")
    for path, updated, uids, settings in results:
        if uids and updated != path.read_bytes():
            path.write_bytes(updated)
        if settings:
            limit, width_cap, reduction = settings
            print(f"{path.name}: limit={limit}, width cap={width_cap}, quality reduction={reduction}")
    print(f"Rebuilt {len(specs)} question images and restored {RESTORE_UID}")


if __name__ == "__main__":
    main()
