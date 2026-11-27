"""
Make the Desktop navigation icon (public/nav-icon.png) from the source artwork.

Desktop shows nav icons at about 20-24 px on a dark or light bar (depending on
the agent's theme) and draws custom images as they are. So the artwork is:
  - trimmed to the figure, so it fills the small icon box,
  - given a thin white outline, so a dark figure stays visible on the dark bar
    (on a light bar the outline is invisible),
  - scaled to 64 x 64 px, sharp on high-resolution screens and only a few KB.

Usage (needs Pillow: pip install pillow):
  python scripts/make-nav-icon.py [source.png] [--plain]
Default source: src/icon/Accessible-icon.png. --plain skips the outline.
"""
import sys
from pathlib import Path

from PIL import Image, ImageFilter

SIZE = 64
ROOT = Path(__file__).resolve().parent.parent
args = [a for a in sys.argv[1:] if not a.startswith('--')]
source = Path(args[0]) if args else ROOT / 'src' / 'icon' / 'Accessible-icon.png'
target = ROOT / 'public' / 'nav-icon.png'

img = Image.open(source).convert('RGBA')

# Trim transparent margins and centre the figure on a square with a small margin.
bbox = img.getchannel('A').point(lambda a: 255 if a > 16 else 0).getbbox()
fig = img.crop(bbox)
side = max(fig.size)
pad = round(side * 0.06)
icon = Image.new('RGBA', (side + 2 * pad, side + 2 * pad), (0, 0, 0, 0))
icon.paste(fig, ((icon.width - fig.width) // 2, (icon.height - fig.height) // 2), fig)

if '--plain' not in sys.argv:
    mask = icon.getchannel('A').point(lambda v: 255 if v > 40 else 0)
    r = max(1, round(icon.width * 0.045))
    grown = mask.filter(ImageFilter.MaxFilter(2 * r + 1)).filter(ImageFilter.GaussianBlur(r * 0.35))
    outlined = Image.new('RGBA', icon.size, (255, 255, 255, 0))
    outlined.putalpha(grown)
    outlined.alpha_composite(icon)
    icon = outlined

target.parent.mkdir(exist_ok=True)
icon.resize((SIZE, SIZE), Image.LANCZOS).save(target, 'PNG', optimize=True)
print(f'Wrote {target.relative_to(ROOT)} ({target.stat().st_size} bytes) from {source.name}')
