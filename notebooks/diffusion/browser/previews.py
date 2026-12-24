"""八堂課的預覽圖（public/lab/diffusion/from-scratch/0*.webp），全部是 notebook 真的跑出來的東西。

先用 run_notebook.py 把 03～08 跑過，再：previews.py <跑完的資料夾> <repo>
"""
import re
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import torch
import torch.nn.functional as F
from PIL import Image
from torchvision import datasets, transforms

run, repo = Path(sys.argv[1]), Path(sys.argv[2])
OUT = repo / "public/lab/diffusion/from-scratch"
SIZE, MARGIN = (894, 564), 24

tf = transforms.Compose([transforms.Resize(32), transforms.ToTensor(), transforms.Lambda(lambda x: x * 2 - 1)])
x0 = datasets.MNIST("mnist-src", train=True, transform=tf)[1][0]
torch.manual_seed(3)  # 挑一片抹糊之後不會湊巧像個圈的
noise = torch.randn_like(x0)


def on_paper(im: Image.Image, slug: str) -> None:
    """等比縮放到白紙中央。"""
    im = im.convert("RGB")
    k = min((SIZE[0] - 2 * MARGIN) / im.width, (SIZE[1] - 2 * MARGIN) / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    page = Image.new("RGB", SIZE, "white")
    page.paste(im, ((SIZE[0] - im.width) // 2, (SIZE[1] - im.height) // 2))
    page.save(OUT / f"{slug}.webp", quality=84, method=6)
    print(slug, (OUT / f"{slug}.webp").stat().st_size // 1024, "KB")


def figure(fig, slug: str) -> None:
    fig.canvas.draw()
    on_paper(Image.frombuffer("RGBA", fig.canvas.get_width_height(), fig.canvas.buffer_rgba()), slug)
    plt.close(fig)


def tile(ax, x, title=None) -> None:
    ax.imshow(((x[0].clamp(-1, 1) + 1) / 2), cmap="gray", vmin=0, vmax=1)
    ax.set(xticks=[], yticks=[])
    if title:
        ax.set_title(title, fontsize=15)


def worldview() -> None:
    """01 的六格，排成兩列。"""
    fig, axes = plt.subplots(2, 3, figsize=(8.4, 6), dpi=200, layout="constrained")
    for ax, s in zip(axes.flat, torch.linspace(0, 1, 6)):
        tile(ax, (1 - s) * x0 + s * noise, f"noise={s:.1f}")
    figure(fig, "01-worldview")


def forward() -> None:
    """02：上排沒有 betas * 1000 / T，下排有。最後一欄是走到底再抹糊。"""
    T = 200
    fig, axes = plt.subplots(2, 4, figsize=(8.8, 5.2), dpi=200, layout="constrained")
    for row, scale in zip(axes, [1, 1000 / T]):
        ab = torch.cumprod(1 - torch.linspace(1e-4, 0.02, T) * scale, 0)
        q = lambda t: ab[t].sqrt() * x0 + (1 - ab[t]).sqrt() * noise
        for ax, t in zip(row, [0, 50, 199]):
            tile(ax, q(t), f"t={t}")
        blur = F.avg_pool2d(q(199)[None], 5, 1, 2)[0]
        tile(row[3], blur / blur.abs().max(), "t=199, blurred")
        row[0].set_ylabel("betas" if scale == 1 else "betas * 1000 / T", fontsize=15, family="monospace")
    figure(fig, "02-forward-diffusion")


def clip() -> None:
    """05：notebook 印出來的百分比，配上它看的圖。下排貼了紙條。"""
    scores = re.findall(r"(a photo of a \w+)\s+([\d.]+)%", (run / "05.txt").read_text())
    fig, axes = plt.subplots(2, 2, figsize=(8.8, 5.4), dpi=200, layout="constrained", width_ratios=[1, 2])
    for (a, b), pic, rows in zip(axes, ["05-image.png", "05-0.png"], [scores[:3], scores[3:6]]):
        a.imshow(Image.open(run / pic))
        a.axis("off")
        for k, (cap, p) in enumerate(rows):
            b.barh(k, 100, color="#eee8d5", height=0.36)
            b.barh(k, float(p), color="#268bd2", height=0.36)
            b.text(0, k - 0.3, cap, fontsize=14, family="monospace")
            b.text(100, k - 0.3, f"{p}%", fontsize=14, family="monospace", ha="right", weight="bold")
        b.set(ylim=(2.4, -0.75), xlim=(0, 100))
        b.axis("off")
    figure(fig, "05-text-conditioning")


def outputs(slug: str) -> list[Image.Image]:
    return [Image.open(p).convert("RGB") for p in sorted(run.glob(f"{slug[:2]}-[0-9]*.png"))]


def paste(size: tuple[int, int], *parts: tuple[Image.Image, int, int]) -> Image.Image:
    page = Image.new("RGB", size, "white")
    for im, x, y in parts:
        page.paste(im, (x, y))
    return page


def stable() -> None:
    """06：第一句畫的柯基放大，另外三句排在右邊。"""
    corgi, three = outputs("06")
    side = corgi.height
    w, t = three.width // 3, side // 3
    small = [three.crop((k * w, 0, (k + 1) * w, three.height)) for k in range(3)]
    small = [im.resize((round(im.width * t / im.height), t), Image.LANCZOS) for im in small]
    on_paper(paste((corgi.width + 12 + small[0].width, side), (corgi, 0, 0), *((im, corgi.width + 12, k * t) for k, im in enumerate(small))), "06-stable-diffusion")


def rows_of(slug: str) -> None:
    """幾張寬圖由上往下疊。"""
    rows = outputs(slug)
    w = max(r.width for r in rows)
    rows = [r.resize((w, round(r.height * w / r.width)), Image.LANCZOS) for r in rows]
    y, parts = 0, []
    for r in rows:
        parts.append((r, 0, y))
        y += r.height
    on_paper(paste((w, y), *parts), slug)


def generated() -> None:
    """03：兩列各八個，對折成四列，字才夠大。"""
    im = outputs("03")[0].crop((0, 40, outputs("03")[0].width, outputs("03")[0].height))
    half = im.width // 2
    on_paper(paste((half, im.height * 2), (im.crop((0, 0, half, im.height)), 0, 0), (im.crop((half, 0, im.width, im.height)), 0, im.height)), "03-denoising-unet")


worldview()
forward()
generated()
rows_of("04-sampling")
clip()
stable()
on_paper(outputs("07")[0], "07-control")
rows_of("08-project")
