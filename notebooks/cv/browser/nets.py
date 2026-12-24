"""兩顆 CIFAR-10 的小網路。

  small  第 02 堂 notebook 的 SmallCNN，照 notebook 的設定跑 6 輪
  slim   第 08 堂塞進瀏覽器的瘦身版：同樣三段卷積，寬度 20／40／80，全域平均池化收尾，11 萬個參數

用法：nets.py small 6 <工作資料夾> <notebooks 資料夾>
      nets.py slim 14 <工作資料夾> <notebooks 資料夾>
"""
import sys
from pathlib import Path

import torch
import torch.nn as nn
import torchvision

DEV = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
NAMES = ["plane", "car", "bird", "cat", "deer", "dog", "frog", "horse", "ship", "truck"]
MEAN = torch.tensor((0.4914, 0.4822, 0.4465)).view(1, 3, 1, 1)
STD = torch.tensor((0.2470, 0.2435, 0.2616)).view(1, 3, 1, 1)


def block(cin: int, cout: int) -> nn.Sequential:
    return nn.Sequential(
        nn.Conv2d(cin, cout, 3, padding=1), nn.BatchNorm2d(cout), nn.ReLU(inplace=True),
        nn.Conv2d(cout, cout, 3, padding=1), nn.BatchNorm2d(cout), nn.ReLU(inplace=True),
        nn.MaxPool2d(2),
    )


class SmallCNN(nn.Module):
    def __init__(self, n: int = 10):
        super().__init__()
        self.features = nn.Sequential(block(3, 32), block(32, 64), block(64, 128))
        self.head = nn.Sequential(
            nn.Flatten(), nn.Linear(128 * 4 * 4, 256), nn.ReLU(inplace=True), nn.Dropout(0.3), nn.Linear(256, n)
        )

    def forward(self, x):
        return self.head(self.features(x))


class Slim(nn.Module):
    def __init__(self, widths=(20, 40, 80), n: int = 10):
        super().__init__()
        a, b, c = widths
        self.features = nn.Sequential(block(3, a), block(a, b), block(b, c))
        self.fc = nn.Linear(c, n)

    def forward(self, x):
        return self.fc(self.features(x).mean((2, 3)))


def cifar(notebooks: Path, train: bool):
    """[N, 3, 32, 32] 的 0～1，和答案。用 ml/pytorch 那軌下載過的資料"""
    d = torchvision.datasets.CIFAR10(str(notebooks / "ml/pytorch/data"), train=train, download=True)
    return torch.tensor(d.data).permute(0, 3, 1, 2).float() / 255, torch.tensor(d.targets)


def accuracy(model, x, y) -> float:
    model.eval()
    with torch.no_grad():
        hits = [(model(x[i:i + 500].to(DEV)).argmax(1).cpu() == y[i:i + 500]).sum().item() for i in range(0, len(x), 500)]
    return sum(hits) / len(x)


def main() -> None:
    kind, epochs, work, notebooks = sys.argv[1], int(sys.argv[2]), Path(sys.argv[3]), Path(sys.argv[4])
    torch.manual_seed(0)
    (x, y), (xt, yt) = cifar(notebooks, True), cifar(notebooks, False)
    x, xt = ((x - MEAN) / STD).to(DEV), (xt - MEAN) / STD
    y = y.to(DEV)
    small = kind == "small"
    model = (SmallCNN() if small else Slim()).to(DEV)
    print(sum(p.numel() for p in model.parameters()), "個參數", DEV, flush=True)
    size = 128 if small else 256
    if small:
        opt, schedule, loss_fn = torch.optim.Adam(model.parameters(), lr=1e-3), None, nn.CrossEntropyLoss()
    else:
        opt = torch.optim.AdamW(model.parameters(), lr=4e-3, weight_decay=5e-4)
        schedule = torch.optim.lr_scheduler.OneCycleLR(opt, 6e-3, total_steps=epochs * (len(x) // size + 1), pct_start=0.25)
        loss_fn = nn.CrossEntropyLoss(label_smoothing=0.02)
    for ep in range(epochs):
        model.train()
        order = torch.randperm(len(x), device=DEV)
        for i in range(0, len(x), size):
            a, b = x[order[i:i + size]], y[order[i:i + size]]
            if not small:  # 整批一起翻、一起挪，夠用了
                a = a.flip(3) if torch.rand(1) < 0.5 else a
                dx, dy = torch.randint(-4, 5, (2,)).tolist()
                a = torch.roll(a, (dy, dx), (2, 3))
            opt.zero_grad()
            loss = loss_fn(model(a), b)
            loss.backward()
            opt.step()
            if schedule:
                schedule.step()
        print(f"epoch {ep + 1} loss {loss.item():.3f} test {accuracy(model, xt, yt):.4f}", flush=True)
        torch.save(model.state_dict(), work / f"{kind}.pt")


if __name__ == "__main__":
    main()
