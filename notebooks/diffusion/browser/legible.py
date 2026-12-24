"""小模型寫的字，別人看不看得懂？訓練一個 MNIST 分類器當讀者，量每種取樣設定的「寫對率」。
用法：legible.py <small.pt> <notebooks 資料夾>"""
import sys, os, torch, torch.nn as nn, torch.nn.functional as F, torchvision, itertools
sys.path.insert(0, sys.argv[2])
from _diffusion_shared import UNET_SRC
exec(UNET_SRC)
src = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "train_small.py")).read()
exec(src[src.index("class CondUNet"):src.index("m = CondUNet")])
device = "mps"
raw = torchvision.datasets.MNIST("mnist-src", train=True)
def prep(d): return torch.cat([F.interpolate(b, size=32, mode="bilinear", align_corners=False) for b in (d[:, None].float().to(device) / 255).split(10000)]) * 2 - 1
if not os.path.exists("reader.pt"):
    x, y = prep(raw.data), raw.targets.to(device); torch.manual_seed(0)
    net = nn.Sequential(nn.Conv2d(1, 32, 3, 2, 1), nn.ReLU(), nn.Conv2d(32, 64, 3, 2, 1), nn.ReLU(), nn.Conv2d(64, 64, 3, 2, 1), nn.ReLU(), nn.Flatten(), nn.Dropout(.3), nn.Linear(1024, 10)).to(device)
    opt = torch.optim.Adam(net.parameters(), 2e-3)
    for ep in range(3):
        for i in torch.randperm(len(x), device=device).split(256):
            l = F.cross_entropy(net(x[i]), y[i]); opt.zero_grad(); l.backward(); opt.step()
    torch.save(net, "reader.pt")
net = torch.load("reader.pt", weights_only=False).to(device).eval()
t10 = torchvision.datasets.MNIST("mnist-src", train=False)
with torch.no_grad(): print("讀者在測試集的正確率", (net(prep(t10.data)).argmax(1) == t10.targets.to(device)).float().mean().item(), flush=True)
model = CondUNet(16).to(device); model.load_state_dict(torch.load(sys.argv[1], map_location=device)); model.eval()
ab = torch.cumprod(1 - torch.linspace(1e-4, .02, 1000), 0).to(device)
@torch.no_grad()
def go(steps, start, g, clip=True, n=100):
    torch.manual_seed(5); y = torch.arange(10, device=device).repeat(n); x = torch.randn(len(y), 1, 32, 32, device=device)
    seq = [int(start * (1 - j / (steps - 1))) for j in range(steps)]
    for j, i in enumerate(seq):
        t = torch.full((len(y),), i, device=device); a = ab[i]; nx = ab[seq[j + 1]] if j < steps - 1 else torch.tensor(1., device=device)
        e = model(x, t, y)
        if g != 1: u = model(x, t, torch.full_like(y, 10)); e = u + g * (e - u)
        x0 = ((x - (1 - a).sqrt() * e) / a.sqrt()).clamp(-1, 1); e = (x - a.sqrt() * x0) / (1 - a).sqrt()
        x = nx.sqrt() * x0 + (1 - nx).sqrt() * e
    ok = net(x).argmax(1) == y
    return ok.float().mean().item(), [round(ok[y == d].float().mean().item(), 2) for d in range(10)], x
from torchvision.utils import save_image
for steps, start, g in [(10, 999, 1), (10, 999, 2), (10, 999, 3), (10, 999, 5), (6, 999, 3), (4, 999, 3)]:
    acc, per, x = go(steps, start, g); print(steps, start, g, round(acc, 3), per, flush=True)
    save_image(x[:60], f"leg-{steps}-{start}-{g}.png", nrow=10, normalize=True, value_range=(-1, 1))
