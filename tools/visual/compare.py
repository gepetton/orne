"""Compare decoded RGB pixels, including antialiasing, without a tolerance."""
from pathlib import Path
import sys
from PIL import Image, ImageChops

first, second, output = map(Path, sys.argv[1:])
output.mkdir(parents=True, exist_ok=True)
names = {path.name for path in first.glob('*.png')}
if not names or names != {path.name for path in second.glob('*.png')}:
    raise SystemExit('Screenshot sets differ or are empty')
failed = False
for name in sorted(names):
    with Image.open(first / name) as before, Image.open(second / name) as after:
        if before.size != after.size:
            print(f'{name}: dimensions {before.size} -> {after.size}')
            failed = True
            continue
        diff = ImageChops.difference(before.convert('RGB'), after.convert('RGB'))
        red, green, blue = diff.split()
        mask = ImageChops.lighter(ImageChops.lighter(red, green), blue)
        changed = before.width * before.height - mask.histogram()[0]
        print(f'{name}: {changed} changed pixels')
        if changed:
            mask.point(lambda value: 255 if value else 0).save(output / name)
            failed = True
sys.exit(int(failed))
