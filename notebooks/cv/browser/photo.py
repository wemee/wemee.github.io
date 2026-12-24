"""把 Commons 的原圖縮好、看得到的車牌塗白，存成課程用的 webp。

用法：photo.py <下載的 1024×768 原圖> <工作資料夾> <repo>
"""
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

src, work, repo = map(Path, sys.argv[1:4])
work.mkdir(parents=True, exist_ok=True)
im = Image.open(src).convert("RGB")
assert im.size == (1024, 768), im.size
PLATES = [
    [(303, 370), (343, 369), (344, 390), (302, 391)],
    [(381, 412), (424, 412), (424, 439), (379, 438)],
    [(167, 492), (201, 489), (203, 528), (180, 531)],
]
for poly in PLATES:
    layer = im.copy()
    ImageDraw.Draw(layer).polygon(poly, fill=(236, 238, 236))
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).polygon(poly, fill=255)
    im.paste(layer, mask=mask.filter(ImageFilter.GaussianBlur(0.8)))
out = repo / "public/lab/cv/deep-vision/red-light.webp"
im.save(out, quality=84, method=6)
# 後面的模型都看壓縮過的版本，和瀏覽器裡的一樣
Image.open(out).convert("RGB").save(work / "red-light.png")
print(out.stat().st_size // 1024, "KB")
