"""把 nets.py 訓練好的兩顆網路變成網頁要的東西。

- neurons-{1,2,3}.webp、src/lib/lab/cv/neurons.ts：第 02 堂，每一段前 30 顆神經元最興奮的九個地方
- smallnet.bin：第 08 堂，BatchNorm 併進卷積、每個輸出通道各自量化成 int8
- src/lib/lab/cv/rejected.ts：第 08 堂，門檻 0.00～0.99 各會退掉幾成的正常考題

用法：pack_nets.py <工作資料夾> <repo> <notebooks 資料夾>
"""
import sys
from collections import Counter
from pathlib import Path

import numpy as np
import torch
import torch.nn.functional as F
from nets import DEV, MEAN, STD, Slim, SmallCNN, cifar
from PIL import Image

SHOWN = 30


def neurons(work: Path, repo: Path, xt, yt) -> None:
    model = SmallCNN()
    model.load_state_dict(torch.load(work / "small.pt", map_location="cpu"))
    model = model.to(DEV).eval()
    sees, stride, lines = {1: 6, 2: 16, 3: 36}, {1: 2, 2: 4, 3: 8}, []
    for depth in (1, 2, 3):
        with torch.no_grad():
            maps = torch.cat([model.features[:depth](((xt[i:i + 500] - MEAN) / STD).to(DEV)).cpu() for i in range(0, 10000, 500)])
        width = maps.shape[-1]
        score, where = maps.flatten(2).max(2)  # 每張圖上最亮的那一格
        best = score.topk(9, dim=0).indices
        side = min(sees[depth], 32)
        # 特徵圖第 0 格看到的左上角（補的零也算，所以是負的）
        first, step = 0, 1
        for _ in range(depth):
            first, step = first - 2 * step, step * 2
        sheet = np.zeros((9 * side, 30 * side, 3), np.uint8)
        likes = ""
        for c in range(SHOWN):
            for j in range(9):
                i = int(best[j, c])
                cell = int(where[i, c])
                top = max(0, min(32 - side, first + cell // width * stride[depth]))
                left = max(0, min(32 - side, first + cell % width * stride[depth]))
                y, x = (c // 10 * 3 + j // 3) * side, (c % 10 * 3 + j % 3) * side
                sheet[y:y + side, x:x + side] = (xt[i, :, top:top + side, left:left + side] * 255).round().byte().permute(1, 2, 0).numpy()
                likes += str(int(yt[i]))
        lines.append(likes)
        how = dict(lossless=True) if depth == 1 else dict(quality={2: 92, 3: 82}[depth], method=6)
        Image.fromarray(sheet).save(repo / f"public/lab/cv/deep-vision/neurons-{depth}.webp", **how)
        same = [Counter(likes[c * 9:c * 9 + 9]).most_common(1)[0][1] for c in range(SHOWN)]
        print("第", depth, "段：九張有七張以上同類的", sum(n >= 7 for n in same), "顆")
    (repo / "src/lib/lab/cv/neurons.ts").write_text(
        "/** 02 堂：每一段前 30 顆神經元，各自最興奮的九張測試圖是哪一類（CIFAR-10 的編號，一顆 9 個字）。產生方式見 notebooks/cv/browser/。 */\n"
        "export const LIKES = [\n" + "".join(f"  '{s}',\n" for s in lines) + "];\n"
    )


def smallnet(work: Path, repo: Path) -> None:
    model = Slim()
    model.load_state_dict(torch.load(work / "slim.pt", map_location="cpu"))
    model.eval()
    layers = []
    for part in model.features:
        for i in (0, 3):
            conv, bn = part[i], part[i + 1]
            gain = bn.weight / (bn.running_var + bn.eps).sqrt()
            layers.append((conv.weight * gain.view(-1, 1, 1, 1), (conv.bias - bn.running_mean) * gain + bn.bias))
    layers.append((model.fc.weight, model.fc.bias))
    blob = b""
    for w, b in layers:
        w, b = w.detach().numpy(), b.detach().numpy()
        scale = np.abs(w).reshape(len(w), -1).max(1) / 127
        q = np.round(w / scale.reshape((-1,) + (1,) * (w.ndim - 1))).astype(np.int8)
        blob += scale.astype("<f4").tobytes() + b.astype("<f4").tobytes() + q.tobytes()
        blob += b"\0" * (-len(blob) % 4)
    (repo / "public/lab/cv/deep-vision/smallnet.bin").write_bytes(blob)
    print("smallnet", len(blob))


def run_packed(path: Path, x: torch.Tensor) -> torch.Tensor:
    """直接讀 smallnet.bin 算 logits，跟瀏覽器走一樣的路。x 已經正規化"""
    raw, at = path.read_bytes(), 0

    def read(cout: int, cin: int, k: int):
        nonlocal at
        scale = np.frombuffer(raw, "<f4", cout, at)
        bias = np.frombuffer(raw, "<f4", cout, at + cout * 4)
        at += cout * 8
        q = np.frombuffer(raw, np.int8, cout * cin * k, at).reshape(cout, cin, k)
        at += -(-q.size // 4) * 4
        w = torch.tensor(q * scale[:, None, None])
        return w.view(cout, cin, 3, 3) if k == 9 else w.view(cout, cin), torch.tensor(bias.copy())

    convs, cin = [], 3
    for width in (20, 40, 80):
        convs += [read(width, cin, 9), read(width, width, 9)]
        cin = width
    fc = read(10, cin, 1)
    assert at == len(raw)
    out = []
    for i in range(0, len(x), 500):
        h = x[i:i + 500]
        for j, (w, b) in enumerate(convs):
            h = F.relu(F.conv2d(h, w, b, padding=1))
            h = F.max_pool2d(h, 2) if j % 2 else h
        out.append(F.linear(h.mean((2, 3)), *fc))
    return torch.cat(out)


def rejected(repo: Path, xt, yt) -> None:
    probs = run_packed(repo / "public/lab/cv/deep-vision/smallnet.bin", (xt - MEAN) / STD).softmax(1)
    conf, guess = probs.max(1)
    print("int8 測試準確率", (guess == yt).float().mean().item())
    lost = [round((conf < t / 100).float().mean().item(), 4) for t in range(100)]
    (repo / "src/lib/lab/cv/rejected.ts").write_text(
        "/** 08 堂：門檻設成 0.00～0.99（每 0.01 一格），CIFAR-10 的一萬張測試圖會被退掉幾成。產生方式見 notebooks/cv/browser/。 */\n"
        "export const REJECTED = [\n" + "".join("  " + ", ".join(map(str, lost[i:i + 10])) + ",\n" for i in range(0, 100, 10)) + "];\n"
    )


if __name__ == "__main__":
    work, repo, notebooks = map(Path, sys.argv[1:4])
    xt, yt = cifar(notebooks, False)
    neurons(work, repo, xt, yt)
    smallnet(work, repo)
    rejected(repo, xt, yt)
