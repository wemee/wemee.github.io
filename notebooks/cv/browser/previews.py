"""八堂課的預覽圖（public/lab/cv/deep-vision/0*.webp），全部是真的跑出來的東西。

先跑過這個資料夾的其他腳本。用法：previews.py <工作資料夾> <repo> <notebooks 資料夾>
"""
import json
import os
import sys
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import torch
from nets import MEAN, NAMES, STD, cifar
from pack_nets import run_packed
from PIL import Image
from pytorch_grad_cam import GradCAM
from pytorch_grad_cam.utils.image import show_cam_on_image
from pytorch_grad_cam.utils.model_targets import ClassifierOutputTarget
from torchvision import transforms
from torchvision.models import ResNet50_Weights, resnet50
from torchvision.transforms.functional import center_crop, resize
from ultralytics import YOLO

work, repo, notebooks = (Path(p).resolve() for p in sys.argv[1:4])
OUT = repo / "public/lab/cv/deep-vision"
SIZE, MARGIN = (894, 564), 24
photo = Image.open(work / "red-light.png").convert("RGB")
os.chdir(work)


def on_paper(im: Image.Image, slug: str) -> None:
    """等比縮放到白紙中央"""
    k = min((SIZE[0] - 2 * MARGIN) / im.width, (SIZE[1] - 2 * MARGIN) / im.height)
    im = im.convert("RGB").resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    page = Image.new("RGB", SIZE, "white")
    page.paste(im, ((SIZE[0] - im.width) // 2, (SIZE[1] - im.height) // 2))
    page.save(OUT / f"{slug}.webp", quality=84, method=6)
    print(slug, (OUT / f"{slug}.webp").stat().st_size // 1024, "KB", flush=True)


def figure(fig, slug: str) -> None:
    fig.canvas.draw()
    on_paper(Image.frombuffer("RGBA", fig.canvas.get_width_height(), fig.canvas.buffer_rgba()), slug)
    plt.close(fig)


def grid(images, titles, rows: int, cols: int, size=(9, 5.6)):
    fig, axes = plt.subplots(rows, cols, figsize=size, dpi=200, layout="constrained")
    for ax, im, title in zip(axes.flat, images, titles):
        ax.imshow(im)
        ax.axis("off")
        if title:
            ax.set_title(title, fontsize=13)
    return fig


x, y = cifar(notebooks, True)
xt, yt = cifar(notebooks, False)
show = lambda t: t.permute(1, 2, 0).numpy()

# 01：notebook 的「把一批影像畫出來」
torch.manual_seed(1)
pick = torch.randperm(len(x))[:15]
figure(grid([show(x[i]) for i in pick], [NAMES[y[i]] for i in pick], 3, 5), "01-images-as-tensors")

# 02：三段各拿三顆神經元，看它最興奮的九張
fig, axes = plt.subplots(3, 6, figsize=(9, 5), dpi=200, layout="constrained")
for depth, line in enumerate(axes, 1):
    sheet = Image.open(OUT / f"neurons-{depth}.webp").convert("RGB")
    side = sheet.width // 10
    for ax, c in zip(line, (13, 2, 12, 25, 1, 23)):
        left, top = c % 10 * side, c // 10 * side
        ax.imshow(sheet.crop((left, top, left + side, top + side)), interpolation="nearest")
        ax.set(xticks=[], yticks=[])
    line[0].set_ylabel(f"block {depth}", fontsize=14)
figure(fig, "02-cnn-cifar")

# 03：同一顆頭、同樣的圖，差別只在 backbone 看過 ImageNet 沒有
accuracy = json.load(open(work / "accuracy.json"))
fig, ax = plt.subplots(figsize=(9, 5.4), dpi=200, layout="constrained")
ks = [1, 2, 5, 10, 20]
for name, color, label in (("yes", "tab:orange", "ImageNet weights"), ("no", "tab:gray", "random weights")):
    ax.plot(range(5), [100 * v for v in accuracy[name]], "o-", color=color, lw=3, ms=9, label=label)
    for i, v in enumerate(accuracy[name]):
        ax.annotate(f"{100 * v:.0f}%", (i, 100 * v), textcoords="offset points", xytext=(0, 12), ha="center", fontsize=13, color=color)
ax.axhline(10, color="black", lw=1, ls=":")
ax.text(4.35, 11.5, "guessing", ha="right", fontsize=12)
ax.set(xticks=range(5), xticklabels=ks, ylim=(0, 90), xlim=(-0.4, 4.4))
ax.set_xlabel("training images per class", fontsize=14)
ax.set_ylabel("accuracy on 1,000 test images (%)", fontsize=14)
ax.tick_params(labelsize=13)
ax.legend(fontsize=14, loc="upper left")
ax.spines[["top", "right"]].set_visible(False)
figure(fig, "03-transfer-learning")

# 04：notebook 的 train_aug，換成紅燈照片裡那隻狗
aug = transforms.Compose([
    transforms.RandomCrop(224, padding=28),
    transforms.RandomHorizontalFlip(),
    transforms.ColorJitter(0.2, 0.2, 0.2),
])
torch.manual_seed(5)
dog = photo.crop((388, 262, 674, 548)).resize((224, 224), Image.LANCZOS)
figure(grid([dog] + [aug(dog) for _ in range(7)], ["original"] + [""] * 7, 2, 4, (9, 4.9)), "04-data-augmentation")

# 05、06：notebook 的 result.plot()
on_paper(Image.fromarray(YOLO("yolov8m.pt")(photo, verbose=False)[0].plot()[:, :, ::-1]), "05-object-detection")
on_paper(Image.fromarray(YOLO("yolov8x-seg.pt")(photo, verbose=False, retina_masks=True)[0].plot()[:, :, ::-1]), "06-segmentation")

# 07：notebook 的兩格圖
weights = ResNet50_Weights.DEFAULT
net, prep, categories = resnet50(weights=weights).eval(), weights.transforms(), weights.meta["categories"]
inp = prep(photo)[None]
rgb = np.array(center_crop(resize(photo, prep.resize_size), prep.crop_size)).astype("float32") / 255
cam = GradCAM(model=net, target_layers=[net.layer4[-1]])
pictures = [rgb] + [
    show_cam_on_image(rgb, cam(input_tensor=inp, targets=[ClassifierOutputTarget(categories.index(n))])[0], use_rgb=True)
    for n in ("malinois", "motor scooter")
]
figure(grid(pictures, ["Input", "Grad-CAM: malinois", "Grad-CAM: motor scooter"], 1, 3, (9, 3.4)), "07-grad-cam")

# 08：notebook 的 Top-3，用網頁上那顆小網路
probs = run_packed(OUT / "smallnet.bin", (xt[:40] - MEAN) / STD).softmax(1)
fig, axes = plt.subplots(2, 6, figsize=(9, 5), dpi=200, width_ratios=[1, 1.1] * 3, layout="constrained")
for i, (left, right) in zip((12, 5, 9, 16, 24, 27), axes.reshape(-1, 2)):
    left.imshow(show(xt[i]))
    left.axis("off")
    left.set_title(f"label: {NAMES[yt[i]]}", fontsize=13)
    top = probs[i].topk(3)
    right.barh(range(3), top.values, color=["tab:blue", "lightsteelblue", "lightsteelblue"])
    for j, (v, k) in enumerate(zip(top.values, top.indices)):
        right.text(0.03, j - 0.42, f"{NAMES[k]} {100 * float(v):.0f}%", fontsize=12, va="bottom")
    right.set(ylim=(2.6, -0.95), xlim=(0, 1))
    right.axis("off")
figure(fig, "08-project")
