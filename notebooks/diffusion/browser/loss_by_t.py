"""第 03 堂的曲線：小模型在 T=200 的每個 t，平均猜錯多少（測試集前 1000 張，各抽一次雜訊）。
用法：loss_by_t.py <small.pt> <lane>，寫到 src/lib/lab/denoise/loss.json"""
import sys, os, json, torch, torch.nn as nn, torch.nn.functional as F, torchvision
sys.path.insert(0, sys.argv[2] + "/notebooks")
from _diffusion_shared import UNET_SRC
exec(UNET_SRC)
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "train_small.py")).read()
exec(src[src.index("class CondUNet"):src.index("m = CondUNet")])
torch.manual_seed(0)
raw = torchvision.datasets.MNIST("mnist-src", train=False).data[:1000, None].float() / 255
x = F.interpolate(raw, size=32, mode="bilinear", align_corners=False) * 2 - 1
m = CondUNet(16); m.load_state_dict(torch.load(sys.argv[1], map_location="cpu")); m.eval()
ab200 = torch.cumprod(1 - torch.linspace(1e-4, .02, 200) * 1000 / 200, 0);  # 跟 notebook 一樣，每步加重五倍
ab1000 = torch.cumprod(1 - torch.linspace(1e-4, .02, 1000), 0)
ts = [0, 1, 2, 3, 4, 5, 6, 8, 10, 13, 16, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 140, 160, 180, 199]; loss = []
with torch.no_grad():
    for t in ts:
        a = ab200[t]; n = torch.randn_like(x); tt = torch.full((1000,), int((ab1000 - a).abs().argmin()))
        loss.append(round(F.mse_loss(m(a.sqrt() * x + (1 - a).sqrt() * n, tt), n).item(), 4)); print(t, loss[-1], flush=True)
json.dump(dict(t=ts, loss=loss), open(sys.argv[2] + "/src/lib/lab/denoise/loss.json", "w"))
