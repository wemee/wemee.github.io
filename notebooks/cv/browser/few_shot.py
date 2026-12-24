"""第 03 堂：每類前 10 張訓練圖、前 10 張測試圖，加上紅燈照片裡那隻狗，先算好 ResNet-18 的 512 維特徵。

- resnet-yes.bin、resnet-no.bin：看過 ImageNet 與亂數（seed 0）的 backbone。檔頭 512 個 float32 是每一維的刻度，之後 201×512 個 uint8
- few-shot.webp：那 200 張小圖，20 列 10 欄，上半是訓練圖
- <工作資料夾>/few.json：同樣的資料用 PyTorch 訓練新頭的答案，給測試對；accuracy.json：考 1,000 張的準確率，畫預覽圖用

用法：few_shot.py <工作資料夾> <repo> <notebooks 資料夾>
"""
import json
import sys
from pathlib import Path

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from nets import DEV, cifar
from PIL import Image
from torchvision import transforms
from torchvision.models import ResNet18_Weights, resnet18

work, repo, notebooks = map(Path, sys.argv[1:4])
OUT = repo / "public/lab/cv/deep-vision"
tf = transforms.Compose([
    transforms.Resize(224),
    transforms.ToTensor(),
    transforms.Normalize((0.485, 0.456, 0.406), (0.229, 0.224, 0.225)),
])
(x, y), (xt, yt) = cifar(notebooks, True), cifar(notebooks, False)


def first(labels, n: int):
    return torch.cat([(labels == c).nonzero()[:n, 0] for c in range(10)])


train, test, big = first(y, 20), first(yt, 10), first(yt, 100)
to_pil = transforms.ToPILImage()
dog = Image.open(work / "red-light.png").convert("RGB").crop((395, 262, 675, 542))


def features(net, images) -> torch.Tensor:
    with torch.no_grad():
        return torch.cat([net(torch.stack([tf(im) for im in images[i:i + 50]]).to(DEV)).cpu() for i in range(0, len(images), 50)])


def fit(f, target, epochs: int, watch=()):
    """notebook 的做法，只是特徵先算好，每輪把整批看一次"""
    torch.manual_seed(0)
    head = nn.Linear(512, 10)
    opt = torch.optim.Adam(head.parameters(), lr=1e-3)
    for ep in range(epochs + 1):
        if ep in watch:
            yield ep, head
        opt.zero_grad()
        F.cross_entropy(head(f), target).backward()
        opt.step()


answers, accuracy = {}, {}
for name in ("yes", "no"):
    torch.manual_seed(0)
    net = resnet18(weights=ResNet18_Weights.DEFAULT if name == "yes" else None)
    net.fc = nn.Identity()
    net = net.to(DEV).eval()
    ft, fe, fb = (features(net, [to_pil(s) for s in xs]) for xs in (x[train], xt[test], xt[big]))
    ten = torch.cat([torch.arange(10) + 20 * c for c in range(10)])
    every = torch.cat([ft[ten], fe, features(net, [dog])]).numpy()
    assert every.min() >= 0  # 平均池化接在 ReLU 後面
    scale = every.max(0) / 255
    scale[scale == 0] = 1
    q = np.round(every / scale).astype(np.uint8)
    (OUT / f"resnet-{name}.bin").write_bytes(scale.astype("<f4").tobytes() + q.tobytes())
    f = torch.tensor(q * scale.astype(np.float32))
    for k in (1, 2, 5, 10):
        rows = torch.cat([torch.arange(k) + 10 * c for c in range(10)])
        got = {}
        for ep, head in fit(f[rows], torch.arange(10).repeat_interleave(k), 100, (0, 10, 30, 100)):
            guess = head(f[100:]).argmax(1)
            got[ep] = [int((guess[:100] == torch.arange(10).repeat_interleave(10)).sum()), int(guess[100])]
        answers[f"{name}-{k}"] = got
        print(name, k, got, flush=True)
    accuracy[name] = []
    for k in (1, 2, 5, 10, 20):
        rows = torch.cat([torch.arange(k) + 20 * c for c in range(10)])
        for _, head in fit(ft[rows], torch.arange(10).repeat_interleave(k), 200, (200,)):
            accuracy[name].append((head(fb).argmax(1) == yt[big]).float().mean().item())
    print(name, "考 1,000 張", accuracy[name], flush=True)
json.dump(answers, open(work / "few.json", "w"))
json.dump(accuracy, open(work / "accuracy.json", "w"))
ten = torch.cat([train[torch.arange(10) + 20 * c] for c in range(10)])
tiles = (torch.cat([x[ten], xt[test]]) * 255).round().byte().permute(0, 2, 3, 1).numpy()
sheet = tiles.reshape(20, 10, 32, 32, 3).transpose(0, 2, 1, 3, 4).reshape(640, 320, 3)
Image.fromarray(sheet).save(OUT / "few-shot.webp", quality=84, method=6)
