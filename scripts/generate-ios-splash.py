#!/usr/bin/env python3
"""Generate the iOS launch screens in public/splash/.

Reads src/lib/ios-splash-devices.json (the same list the <link> tags are built from) and writes
one plain black PNG per device and orientation. The in-app intro film (LaunchIntro) is black too,
so the native launch image hands over to it without a flash. The file names
must match splashHref() in src/lib/ios-splash.ts: "<pixel width>x<pixel height>.png".

Usage (needs Pillow):
    python3 scripts/generate-ios-splash.py
"""
import json
import pathlib

from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEVICES = ROOT / "src/lib/ios-splash-devices.json"
OUT = ROOT / "public/splash"

BACKGROUND = (0, 0, 0)  # matches the intro film and the manifest background_color


def compose(width: int, height: int) -> Image.Image:
    return Image.new("RGB", (width, height), BACKGROUND)


def main() -> None:
    devices = json.loads(DEVICES.read_text())
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.png"):
        old.unlink()

    written = set()
    for d in devices:
        w, h = d["width"] * d["dpr"], d["height"] * d["dpr"]
        for pw, ph in ((w, h), (h, w)):
            name = f"{pw}x{ph}.png"
            if name in written:
                raise SystemExit(f"two devices produce the same file {name}; check {DEVICES.name}")
            written.add(name)
            compose(pw, ph).save(OUT / name, optimize=True)
    total = sum(f.stat().st_size for f in OUT.glob("*.png"))
    print(f"wrote {len(written)} images, {total / 1024:.0f} KB total, to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
