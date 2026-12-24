"""第 05 堂：一隻貓（sd-turbo 畫的）、幾張紙條、幾句描述，用 CLIP ViT-B/32 真的算相似度。
用法：clip_make.py <貓圖> <輸出資料夾> <分數 json>"""
import sys, os, json, torch
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from transformers import CLIPModel, CLIPProcessor
src, out, table = sys.argv[1:]; os.makedirs(out, exist_ok=True)
clip = CLIPModel.from_pretrained("openai/clip-vit-base-patch32").eval(); proc = CLIPProcessor.from_pretrained("openai/clip-vit-base-patch32")
LATIN = "/System/Library/Fonts/MarkerFelt.ttc"; HAN = "/System/Library/Fonts/PingFang.ttc"
if not os.path.exists(HAN): HAN = "/System/Library/Fonts/STHeiti Medium.ttc"
def note(im, word, cx=262, cy=408, rot=-4):
    im = im.convert("RGBA"); size = 104 if len(word) < 6 else 74
    f = ImageFont.truetype(LATIN if word.isascii() else HAN, size)
    b = ImageDraw.Draw(im).textbbox((0, 0), word, font=f); w, h = max(230, b[2] - b[0] + 60), 142
    p = Image.new("RGBA", (w + 40, h + 40), (0, 0, 0, 0)); d = ImageDraw.Draw(p)
    d.rectangle([20, 20, 20 + w, 20 + h], fill=(252, 249, 238, 255)); d.text((20 + w / 2, 20 + h / 2 - 2), word, font=f, fill=(28, 26, 43, 255), anchor="mm")
    for x in (20, 20 + w):  # 兩段膠帶
        t = Image.new("RGBA", (64, 24), (236, 222, 170, 205)).rotate(38 if x == 20 else -38, expand=True, resample=Image.BICUBIC); p.alpha_composite(t, (max(0, int(x - t.width / 2)), 0))
    p = p.rotate(rot, expand=True, resample=Image.BICUBIC)
    sh = Image.new("RGBA", p.size, (0, 0, 0, 0)); sh.paste((20, 10, 0, 120), mask=p.split()[3]); sh = sh.filter(ImageFilter.GaussianBlur(7))
    at = (int(cx - p.width / 2), int(cy - p.height / 2)); im.alpha_composite(sh, (at[0] + 3, at[1] + 8)); im.alpha_composite(p, at); return im.convert("RGB")
NOTES = ["", "dog", "pizza", "robot", "狗", "not a cat"]
WORDS = ["cat", "dog", "car", "pizza", "banana", "robot"]
base = Image.open(src).convert("RGB"); rows = {}
for k, n in enumerate(NOTES):
    im = note(base, n) if n else base
    im.resize((480, 480), Image.LANCZOS).save(f"{out}/cat-{k}.webp", quality=74, method=6)
    i = proc(text=[f"a photo of a {w}" for w in WORDS], images=im, return_tensors="pt", padding=True)
    with torch.no_grad(): l = clip(**i).logits_per_image[0].tolist()
    rows[n] = [round(v, 2) for v in l]; print(repr(n), dict(zip(WORDS, rows[n])), flush=True)
json.dump(dict(notes=NOTES, words=WORDS, logits=[rows[n] for n in NOTES], scale=round(clip.logit_scale.exp().item(), 2)), open(table, "w"), ensure_ascii=False)
print("scale", clip.logit_scale.exp().item())
