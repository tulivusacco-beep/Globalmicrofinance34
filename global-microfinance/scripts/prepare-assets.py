"""Build step: minify CSS/JS, generate WebP images + pre-compressed .gz/.br siblings.
Run before deploy (and after editing public/*):  python scripts/prepare-assets.py
Requires Pillow (pip install pillow). Brotli is optional (gzip always produced)."""
import gzip, pathlib, re, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
ASSETS = PUBLIC / "assets"

def min_css(s):
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"\s*([{}:;,>~+])\s*", r"\1", s)
    return re.sub(r";}", "}", s).strip()

def min_js(s):
    s = re.sub(r"/\*.*?\*/", "", s, flags=re.S)
    return "\n".join(ln.rstrip() for ln in s.splitlines() if ln.strip() and not ln.strip().startswith("//"))

try:
    from PIL import Image
except ImportError:
    print("Pillow not installed (pip install pillow) - skipping WebP, still compressing.")
    Image = None

if Image:
    for img in ASSETS.glob("*.jpg"):
        with Image.open(img) as im:
            im = im.convert("RGB")
            if im.width > 1200:
                im = im.resize((1200, round(im.height * 1200 / im.width)), Image.LANCZOS)
            out = ASSETS / (img.stem + ".webp")
            im.save(out, "WEBP", quality=78, method=6)
            print(f"{img.name} -> {out.name}")
    hero = ASSETS / "hero.jpg"
    if hero.exists():
        with Image.open(hero) as im:
            im = im.convert("RGB")
            if im.width > 1600:
                im = im.resize((1600, round(im.height * 1600 / im.width)), Image.LANCZOS)
            im.save(ASSETS / "hero.webp", "WEBP", quality=80, method=6)

for name, fn in [("styles.css", min_css), ("app.js", min_js)]:
    src = PUBLIC / name
    if src.exists():
        src.write_text(fn(src.read_text(encoding="utf-8")), encoding="utf-8")

try:
    import brotli
except ImportError:
    brotli = None

for name in ["styles.css", "app.js", "index.html", "404.html"]:
    f = PUBLIC / name
    if not f.exists():
        continue
    data = f.read_bytes()
    (PUBLIC / (name + ".gz")).write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    if brotli:
        (PUBLIC / (name + ".br")).write_bytes(brotli.compress(data, quality=11))
print("Assets prepared.")
