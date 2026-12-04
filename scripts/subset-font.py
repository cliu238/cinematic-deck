#!/usr/bin/env python3
"""Subset a font to exactly the characters a deck uses, so a CJK font costs a few hundred KB instead of MBs.

Usage:
  python3 subset-font.py <deckDir> <font.ttf|otf|ttc|woff2> --family "Noto Sans SC" [--weight 700] [--role display]
                         [--out fonts/name.woff2] [--index 0] [--extra "chars"]

Collects every character in <deckDir>/main.js, <deckDir>/scenes/**/*.js and the config title, adds printable
ASCII and common CJK punctuation, writes a WOFF2 (WOFF if brotli is missing) and registers it in deck.config.json.
Only use fonts whose licence allows embedding (OFL fonts such as Noto Sans SC, Source Han Sans, LXGW WenKai).
Do not embed operating-system fonts such as PingFang, Hiragino or Microsoft YaHei.
"""
import argparse
import json
import logging
import pathlib
import sys

sys.stdout.reconfigure(encoding="utf-8")
sys.stderr.reconfigure(encoding="utf-8")

try:
    from fontTools import subset
except ImportError:
    sys.exit("subset-font: fontTools missing. Install it with: python3 -m pip install fonttools brotli")

logging.getLogger("fontTools").setLevel(logging.ERROR)

PUNCT = "，。、；：？！“”‘’（）《》〈〉【】「」『』—…·％～—–×÷→←↑↓©®™°"

ap = argparse.ArgumentParser()
ap.add_argument("deck")
ap.add_argument("font")
ap.add_argument("--family", required=True)
ap.add_argument("--weight", default="normal")
ap.add_argument("--style", default="normal")
ap.add_argument("--role", default=None, help="also map this role (display, body, serif, mono) to the family")
ap.add_argument("--out", default=None)
ap.add_argument("--index", type=int, default=0, help="font number inside a .ttc collection")
ap.add_argument("--extra", default="", help="extra characters to keep (e.g. text you will set at runtime)")
a = ap.parse_args()

deck = pathlib.Path(a.deck).resolve()
cfg_path = deck / "deck.config.json"
if not cfg_path.exists():
    sys.exit(f"subset-font: no deck.config.json in {deck}")
cfg = json.loads(cfg_path.read_text(encoding="utf-8"))

chars = set(chr(c) for c in range(0x20, 0x7F)) | set(PUNCT) | set(a.extra) | set(cfg.get("title", ""))
sources = [deck / "main.js", *sorted((deck / "scenes").rglob("*.js"))]
for f in sources:
    if f.exists():
        chars |= set(f.read_text(encoding="utf-8"))
chars = {c for c in chars if c >= " " and c != "\x7f"}

try:
    import brotli  # noqa: F401
    flavor = "woff2"
except ImportError:
    flavor = "woff"
    print("subset-font: brotli missing, writing WOFF (python3 -m pip install brotli for WOFF2)")

slug = "".join(ch if ch.isalnum() else "-" for ch in a.family.lower()).strip("-")
out = pathlib.Path(a.out) if a.out else pathlib.Path("fonts") / f"{slug}-{a.weight}-subset.{flavor}"
out_abs = (deck / out).resolve() if not out.is_absolute() else out
out_abs.parent.mkdir(parents=True, exist_ok=True)

opts = subset.Options()
opts.flavor = flavor
opts.layout_features = ["*"]
opts.name_IDs = ["*"]
opts.notdef_outline = True
opts.hinting = False
opts.font_number = a.index
font = subset.load_font(a.font, opts)
sub = subset.Subsetter(opts)
sub.populate(text="".join(sorted(chars)))
sub.subset(font)
subset.save_font(font, str(out_abs), opts)

rel = str(out_abs.relative_to(deck)) if out_abs.is_relative_to(deck) else str(out_abs)
fonts = [f for f in cfg.get("fonts", []) if not (f.get("family") == a.family and str(f.get("weight", "normal")) == str(a.weight) and f.get("style", "normal") == a.style)]
fonts.append({"family": a.family, "file": rel, "weight": a.weight, "style": a.style})
cfg["fonts"] = fonts
if a.role:
    cfg.setdefault("roles", {})[a.role] = a.family
cfg_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

size = out_abs.stat().st_size
print(f"subset-font: {len(chars)} characters -> {rel} ({size / 1024:.0f} KB, {flavor})")
print(f"  registered in deck.config.json as family \"{a.family}\" weight {a.weight}" + (f", role {a.role}" if a.role else ""))
print("  re-run this after changing any slide text, or new characters will fall back to system fonts")
