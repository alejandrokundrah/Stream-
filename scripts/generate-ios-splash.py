#!/usr/bin/env python3
"""Generate the iOS launch screens in public/splash/.

Reads src/lib/ios-splash-devices.json (the same list the <link> tags are built from) and writes
one dark PNG per device and orientation with the STREAM+ wordmark in the middle. The file names
must match splashHref() in src/lib/ios-splash.ts: "<pixel width>x<pixel height>.png".

Usage (needs Pillow and Playwright with Chromium, used to rasterise the SVG wordmark):
    python3 scripts/generate-ios-splash.py
"""
import base64
import io
import json
import pathlib

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEVICES = ROOT / "src/lib/ios-splash-devices.json"
LOGO = ROOT / "public/stream-logo.svg"
OUT = ROOT / "public/splash"

BACKGROUND = (9, 10, 15)  # #090a0f, the app's dark background and the manifest background_color
PHONE_LOGO_WIDTH = 0.56  # wordmark width as a share of the screen's short side
TABLET_LOGO_WIDTH = 0.40
VERTICAL_CENTRE = 0.47  # a touch above centre reads as centred next to the home indicator
RENDER_WIDTH = 1800  # rasterise big once, then scale down for every size


def render_wordmark() -> Image.Image:
    # Inline the SVG as a data URI: a page without a file:// origin cannot load the file itself.
    uri = "data:image/svg+xml;base64," + base64.b64encode(LOGO.read_bytes()).decode()
    html = f'<body style="margin:0;background:transparent"><img id="l" src="{uri}" width="{RENDER_WIDTH}"></body>'
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": RENDER_WIDTH, "height": 600})
        page.set_content(html)
        page.wait_for_function("document.getElementById('l').complete")
        if page.evaluate("document.getElementById('l').naturalWidth") == 0:
            raise SystemExit(f"{LOGO.name} failed to load; refusing to write blank launch screens")
        png = page.locator("#l").screenshot(omit_background=True)
        browser.close()
    image = Image.open(io.BytesIO(png)).convert("RGBA")
    bbox = image.getchannel("A").getbbox()  # trim transparent margins so centring is exact
    if bbox is None:
        raise SystemExit("wordmark rendered fully transparent; refusing to write blank launch screens")
    image = image.crop(bbox)
    if image.width / image.height < 3:  # the real wordmark is about 6.4 : 1
        raise SystemExit(f"wordmark has an unexpected shape {image.size}")
    return image


def compose(wordmark: Image.Image, width: int, height: int) -> Image.Image:
    short = min(width, height)
    share = TABLET_LOGO_WIDTH if short >= 1400 else PHONE_LOGO_WIDTH
    logo_w = round(short * share)
    logo_h = round(wordmark.height * logo_w / wordmark.width)
    logo = wordmark.resize((logo_w, logo_h), Image.LANCZOS)
    canvas = Image.new("RGB", (width, height), BACKGROUND)
    canvas.paste(logo, ((width - logo_w) // 2, round(height * VERTICAL_CENTRE - logo_h / 2)), logo)
    return canvas


def main() -> None:
    devices = json.loads(DEVICES.read_text())
    wordmark = render_wordmark()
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
            compose(wordmark, pw, ph).save(OUT / name, optimize=True)
    total = sum(f.stat().st_size for f in OUT.glob("*.png"))
    print(f"wrote {len(written)} images, {total / 1024:.0f} KB total, to {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
