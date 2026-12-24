# /// script
# requires-python = ">=3.11"
# dependencies = ["torch", "torchvision", "numpy", "pillow", "matplotlib"]
# ///
"""產生「深度學習 PyTorch」互動格要的小資料，存到 public/lab/data/pytorch-*。

    uv run notebooks/ml/pytorch/_web_data.py             # 全部重做
    uv run notebooks/ml/pytorch/_web_data.py cnn gpu     # 只做其中幾份
    （cnn = 04 堂、labels = 05 堂、gpu = 06 堂、photos = 07 堂、fashion = 08 堂、
     previews = 04、06、07 堂課程卡的圖）

資料集下載到旁邊的 data/（不進 repo）。種子固定，但不同版本的 PyTorch 或不同晶片會差一點點，
重做之後要跟著改 src/lib/lab/cells/ml/pytorch/ 裡寫死的分數，並跑 npx vitest run src/lib/lab。
"""

import re
import sys
import time
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
from PIL import Image
from torchvision import datasets, models, transforms
from torchvision.models import ResNet18_Weights

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"
OUT = HERE.parents[2] / "public" / "lab" / "data"
GPU = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"


def images(dataset, n):
    return dataset.data[:n].float()[:, None] / 255, dataset.targets[:n]


def fit(model, x, y, epochs, weight_decay=0.0, after=lambda epoch: None):
    opt = torch.optim.Adam(model.parameters(), lr=1e-3, weight_decay=weight_decay)
    crit = nn.CrossEntropyLoss()
    for epoch in range(1, epochs + 1):
        model.train()
        for batch in torch.randperm(len(x)).split(64):
            opt.zero_grad()
            crit(model(x[batch]), y[batch]).backward()
            opt.step()
        model.eval()
        after(epoch)
    return model


def answers(model, x):
    with torch.no_grad():
        return model(x).argmax(1)


def score(model, x, y):
    return (answers(model, x) == y).float().mean().item()


def int8(model):
    """每個張量的倍率（float32）接著 int8 的權重，讀法在 src/lib/lab/pytorch/nets.ts"""
    state = [v.cpu() for v in model.state_dict().values()]
    scales = [v.abs().max().item() / 127 for v in state]
    raw = [(v / s).round().clamp(-127, 127).to(torch.int8).numpy().tobytes() for v, s in zip(state, scales)]
    return np.array(scales, "<f4").tobytes() + b"".join(raw)


def save(name, blob):
    (OUT / name).write_bytes(blob)
    print(f"  {name}  {len(blob) / 1000:.0f} KB")


def cnn():
    """04：全連接與 CNN，各練「原圖」和「像素換過位子」兩份"""
    x, y = images(datasets.MNIST(DATA, train=True, download=True), 8000)
    test = datasets.MNIST(DATA, train=False, download=True)
    xt, yt = images(test, 2000)
    perm = torch.randperm(28 * 28, generator=torch.Generator().manual_seed(0))
    shuffle = lambda v: v.flatten(1)[:, perm].view(-1, 1, 28, 28)  # noqa: E731
    dense = lambda: nn.Sequential(nn.Flatten(), nn.Linear(28 * 28, 128), nn.ReLU(), nn.Linear(128, 10))  # noqa: E731
    conv = lambda: nn.Sequential(  # noqa: E731
        nn.Conv2d(1, 16, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Conv2d(16, 32, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Flatten(), nn.Linear(32 * 7 * 7, 10),
    )  # fmt: skip
    for name, change, extra in [
        ("plain", lambda v: v, test.data[:12].numpy().tobytes()),
        ("shuffled", shuffle, perm.numpy().astype("<u2").tobytes()),
    ]:
        blob = b""
        for make in (dense, conv):
            torch.manual_seed(0)
            model = fit(make(), change(x), y, 3)
            print(f"  {name} {score(model, change(xt), yt):.4f}")
            blob += int8(model)
        save(f"pytorch-mnist-{name}.bin", blob + extra)


def labels():
    """05：500 張裡 100 張的答案故意標錯，記下每種設定、每個檢查點它說了什麼"""
    train = datasets.MNIST(DATA, train=True, download=True)
    x, y = images(train, 500)
    xt, yt = images(datasets.MNIST(DATA, train=False, download=True), 2000)
    rng = np.random.default_rng(0)
    wrong = np.sort(rng.choice(500, 100, replace=False))
    taught = y.clone()
    for i in wrong:
        taught[i] = (y[i] + int(rng.integers(1, 10))) % 10
    checks = [1, 2, 3, 5, 8, 12, 20, 30, 40]
    says, scores = [], []
    for p in (0, 0.2, 0.4, 0.6, 0.8):
        for decay in (0, 1e-3, 1e-2):
            torch.manual_seed(0)
            model = nn.Sequential(
                nn.Flatten(),
                nn.Linear(28 * 28, 256), nn.ReLU(), nn.Dropout(p),
                nn.Linear(256, 256), nn.ReLU(), nn.Dropout(p),
                nn.Linear(256, 10),
            )  # fmt: skip

            def note(epoch):
                if epoch in checks:
                    says.append(answers(model, x)[wrong].numpy().astype(np.uint8).tobytes())
                    scores.extend(round(v * 1000) for v in (score(model, x, taught), score(model, xt, yt)))

            fit(model, x, taught, 40, decay, note)
            print(f"  dropout={p} weight_decay={decay} 訓練 {scores[-2] / 10}% 測試 {scores[-1] / 10}%")
    ink = (train.data[wrong].numpy().astype(int).reshape(-1) + 8) // 17  # 一格 4 位元
    save(
        "pytorch-wrong-labels.bin",
        (ink[0::2] << 4 | ink[1::2]).astype(np.uint8).tobytes()
        + y[wrong].numpy().astype(np.uint8).tobytes()
        + taught[wrong].numpy().astype(np.uint8).tobytes()
        + b"".join(says)
        + np.array(scores, "<u2").tobytes(),
    )


def gpu(seconds=60):
    """06：矩陣相乘要幾毫秒。輪流量每個大小，取最短的一次；印出來的數字抄進 06-gpu.ts"""
    sync = torch.mps.synchronize if GPU == "mps" else torch.cuda.synchronize
    now = time.perf_counter
    sizes = [64, 128, 256, 512, 1024, 2048, 4000, 6000]
    pairs = {n: (torch.randn(n, n), torch.randn(n, n)) for n in sizes}
    moved = {n: (a.to(GPU), b.to(GPU)) for n, (a, b) in pairs.items()}
    best = {n: {"cpu": 9e9, "gpu": 9e9, "lie": 9e9} for n in sizes}

    def clock(row, key, start):
        row[key] = min(row[key], (now() - start) * 1000)

    end = now() + seconds
    while now() < end:
        for n in sizes:
            (a, b), (c, d), row = pairs[n], moved[n], best[n]
            for _ in range(max(1, min(60, int(3e9 / n**2.8)))):
                start = now()
                a @ b
                clock(row, "cpu", start)
                sync()
                start = now()
                e = c @ d
                clock(row, "lie", start)  # 沒有等它算完
                sync()
                clock(row, "gpu", start)
                del e
    for n, row in best.items():
        print(f"  {n}: {{ " + ", ".join(f"{k}: {v:.4g}" for k, v in row.items()) + " },")


def photos():
    """07：48 匹馬、48 艘船，和 resnet18（練過的、亂數的）各抽出來的 512 個特徵"""
    weights = ResNet18_Weights.DEFAULT
    norm = weights.transforms()
    prepare = transforms.Compose([transforms.Resize(224), transforms.ToTensor(), transforms.Normalize(norm.mean, norm.std)])
    test = datasets.CIFAR10(DATA, train=False, download=True)
    target = np.array(test.targets)
    pick = np.empty(96, int)
    pick[0::2], pick[1::2] = np.where(target == 7)[0][:48], np.where(target == 8)[0][:48]
    pick = pick[np.random.default_rng(1).permutation(96)]
    batch = torch.stack([prepare(test[int(i)][0]) for i in pick])
    scales, raw = [], b""
    torch.manual_seed(0)
    for w in (weights, None):
        net = nn.Sequential(*list(models.resnet18(weights=w).children())[:-1]).eval()
        with torch.no_grad():
            f = net(batch).flatten(1).numpy()
        scales.append(f.max() / 255)
        raw += np.round(f / scales[-1]).astype(np.uint8).tobytes()
    save("pytorch-horse-ship.bin", np.array(scales, "<f4").tobytes() + (target[pick] == 8).astype(np.uint8).tobytes() + raw)
    sheet = Image.new("RGB", (32 * 12, 32 * 8))
    for k, i in enumerate(pick):
        sheet.paste(test[int(i)][0], (k % 12 * 32, k // 12 * 32))
    sheet.save(OUT / "pytorch-horse-ship.webp", quality=88, method=6)


def fashion():
    """08：寬度減半的 FashionMNIST CNN，加上 30 件測試衣服（每類三件）"""
    x, y = images(datasets.FashionMNIST(DATA, train=True, download=True), 10000)
    test = datasets.FashionMNIST(DATA, train=False, download=True)
    xt, yt = images(test, 2000)
    torch.manual_seed(0)
    model = nn.Sequential(
        nn.Conv2d(1, 16, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Conv2d(16, 32, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2),
        nn.Flatten(), nn.Dropout(0.3),
        nn.Linear(32 * 7 * 7, 64), nn.ReLU(),
        nn.Linear(64, 10),
    ).to(GPU)  # fmt: skip
    fit(model, x.to(GPU), y.to(GPU), 5)
    print(f"  32 位元 {score(model, xt.to(GPU), yt.to(GPU)):.4f}")
    pick = [i for c in range(10) for i in np.where(yt.numpy() == c)[0][:3]]
    save(
        "pytorch-fashion.bin",
        int8(model) + test.data[pick].numpy().tobytes() + yt[pick].numpy().astype(np.uint8).tobytes(),
    )


def previews():
    """04、06、07 的課程卡圖。06 的時間讀 06-gpu.ts；04、07 的分數是 notebook 印出來的"""
    import matplotlib.pyplot as plt

    root = HERE.parents[2]
    cell = (root / "src/lib/lab/cells/ml/pytorch/06-gpu.ts").read_text()
    rows = [list(map(float, r)) for r in re.findall(r"^  (\d+): { cpu: ([\d.]+), gpu: ([\d.]+)", cell, re.M)]
    size, cpu, gpu = zip(*rows)

    def done(fig, slug):
        fig.savefig(root / f"public/lab/ml/pytorch/{slug}.webp", dpi=110, bbox_inches="tight", facecolor="white")

    fig, ax = plt.subplots(figsize=(10.24, 6.4))
    ax.loglog(size, cpu, "o-", lw=2.6, ms=8, color="tab:orange", label="CPU")
    ax.loglog(size, gpu, "o-", lw=2.6, ms=8, color="tab:cyan", label="GPU")
    ax.set_xticks(size, [f"{n:.0f}" for n in size])
    ax.minorticks_off()
    ax.set_xlabel("matrix size")
    ax.set_ylabel("ms per matmul")
    ax.grid(True, alpha=0.3)
    ax.legend(fontsize=13)
    ax.set_title("Small matrices: CPU wins. Big ones: GPU", fontsize=17, fontweight="bold")
    done(fig, "06-gpu")

    def bars(slug, title, ylabel, names, scores, colors):
        fig, ax = plt.subplots(figsize=(10.24, 6.4))
        ax.bar_label(ax.bar(names, scores, color=colors), fmt="%.3f", fontsize=13)
        ax.set_ylim(0, 1)
        ax.set_ylabel(ylabel)
        ax.set_title(title, fontsize=17, fontweight="bold")
        done(fig, slug)

    bars("04-cnn", "MLP vs CNN on MNIST", "test accuracy (8,000 training images)",
         ["Fully-connected\n(MLP)", "CNN"], [0.891, 0.943], ["tab:gray", "tab:orange"])  # fmt: skip
    bars("07-transfer-learning", "Transfer learning wins on small data", "test accuracy (CIFAR-10, 1,500 training images)",
         ["Transfer learning\n(frozen ResNet)", "From scratch\n(small CNN)"], [0.636, 0.446], ["tab:green", "tab:gray"])  # fmt: skip


JOBS = {"cnn": cnn, "labels": labels, "gpu": gpu, "photos": photos, "fashion": fashion, "previews": previews}
if __name__ == "__main__":
    for job in sys.argv[1:] or JOBS:
        print(job)
        JOBS[job]()
