"""small.pt → unet.bin（int8）＋ 對答案用的 PyTorch 輸出。用法：export_unet.py small.pt <lane>"""
import sys, json, struct, torch, torch.nn as nn, numpy as np
lane = sys.argv[2]; sys.path.insert(0, lane + "/notebooks")
from _diffusion_shared import UNET_SRC
exec(UNET_SRC)
sd = torch.load(sys.argv[1], map_location="cpu")
order = ["time_mlp.1","time_mlp.3","label","in_conv"]
def block(n, skip): return [f"{n}.{k}" for k in ["norm1","conv1","temb","norm2","conv2"] + (["skip"] if skip else [])]
order += block("d1",0)+["down1"]+block("d2",1)+["down2"]+block("mid",0)+["up2"]+block("u2",1)+["up1"]+block("u1",1)+["out.0","out.2"]
out = b""; q = {}
for n in order:
    w = sd[n+".weight"].float()
    if w.dim() == 1: out += w.numpy().astype("<f4").tobytes(); q[n+".weight"] = w
    else:
        r = w.reshape(w.shape[0], -1); s = r.abs().amax(1).clamp(min=1e-9) / 127
        i8 = torch.round(r / s[:, None]).clamp(-127, 127)
        out += s.numpy().astype("<f4").tobytes() + i8.numpy().astype(np.int8).tobytes()
        q[n+".weight"] = (i8 * s[:, None]).reshape(w.shape)
    if n+".bias" in sd: b = sd[n+".bias"].float(); out += b.numpy().astype("<f4").tobytes(); q[n+".bias"] = b
assert set(q) == set(sd), set(sd) ^ set(q)
open(lane + "/public/lab/diffusion/from-scratch/unet.bin", "wb").write(out)
m = TinyUNet(16, 64); lab = q.pop("label.weight"); m.load_state_dict(q); m.eval()
def run(x, t, y):
    mlp = m.time_mlp
    class T(nn.Module):
        def forward(s, tt): return mlp(tt) + lab[y][None]
    m.time_mlp = T(); r = m(x, t); m.time_mlp = mlp; return r
i = torch.arange(1024, dtype=torch.float32)
x = (torch.sin(i * .37) + torch.cos(i * .11)).view(1, 1, 32, 32)
ab = torch.cumprod(1 - torch.linspace(1e-4, .02, 1000, dtype=torch.float64), 0)
cases = []
with torch.no_grad():
    for t, y in [(0, 10), (250, 3), (613, 7), (999, 10)]:
        e = run(x, torch.tensor([t]), y).flatten()
        cases.append(dict(t=t, ab=float(ab[t]), digit=None if y == 10 else y, eps=[round(float(v), 5) for v in e[::37]]))
json.dump(dict(cases=cases), open(lane + "/src/lib/lab/denoise/unet.fixture.json", "w"))
print(len(out), "bytes", sum(p.numel() for p in sd.values()), "params")
