"""訓練瀏覽器用的小去噪器：notebook 03 的 TinyUNet，base 32 → 16，多一張 11 列的對照表（0～9 加「不指定」）。
時間步用 T=1000 的同一條線性 beta；T=200 的每一步都能對到雜訊量一樣的那個 t。"""
import sys, time, math, torch, torchvision, torch.nn as nn, torch.nn.functional as F
sys.path.insert(0, sys.argv[2])
from _diffusion_shared import UNET_SRC
exec(UNET_SRC)
OUT, EPOCHS, BASE = sys.argv[1], int(sys.argv[3]), int(sys.argv[4])
dev = "mps"
torch.manual_seed(0)
raw = torchvision.datasets.MNIST("mnist-src", train=True)
x = raw.data[:, None].float().to(dev) / 255
x = torch.cat([F.interpolate(b, size=32, mode="bilinear", align_corners=False) for b in x.split(10000)]) * 2 - 1
y = raw.targets.to(dev)

class CondUNet(TinyUNet):
    def __init__(self, base, tdim=64):
        super().__init__(base, tdim)
        self.label = nn.Embedding(11, tdim)
        nn.init.zeros_(self.label.weight)
        self.y = None
    def forward(self, x, t, y=None):
        if y is None: y = torch.full((x.size(0),), 10, device=x.device)
        lab = self.label(y); tm = self.time_mlp
        temb = tm(t) + lab
        x = self.in_conv(x); s1 = self.d1(x, temb); x = self.down1(s1); s2 = self.d2(x, temb); x = self.down2(s2)
        x = self.mid(x, temb); x = self.up2(x); x = self.u2(torch.cat([x, s2], 1), temb); x = self.up1(x)
        return self.out(self.u1(torch.cat([x, s1], 1), temb))

m = CondUNet(BASE).to(dev); ema = CondUNet(BASE).to(dev); ema.load_state_dict(m.state_dict())
print(sum(p.numel() for p in m.parameters()), "個參數", flush=True)
ab = torch.cumprod(1 - torch.linspace(1e-4, .02, 1000), 0).to(dev)
B = 256; steps = EPOCHS * (60000 // B)
opt = torch.optim.AdamW(m.parameters(), 2e-3, weight_decay=1e-4)
sch = torch.optim.lr_scheduler.OneCycleLR(opt, 3e-3, total_steps=steps, pct_start=.05)
t0 = time.time(); k = 0
for ep in range(EPOCHS):
    perm = torch.randperm(60000, device=dev); tot = 0
    for i in range(60000 // B):
        idx = perm[i*B:(i+1)*B]; xb = x[idx]; yb = y[idx].clone(); yb[torch.rand(B, device=dev) < .15] = 10
        t = torch.randint(0, 1000, (B,), device=dev); n = torch.randn_like(xb); a = ab[t].view(-1,1,1,1)
        loss = F.mse_loss(m(a.sqrt()*xb + (1-a).sqrt()*n, t, yb), n)
        opt.zero_grad(set_to_none=True); loss.backward(); nn.utils.clip_grad_norm_(m.parameters(), 1.); opt.step(); sch.step()
        k += 1; d = min(.999, (1+k)/(10+k))
        with torch.no_grad():
            for p, q in zip(ema.parameters(), m.parameters()): p.lerp_(q, 1-d)
        if i % 20 == 0: tot += loss.item()
    print(f"epoch {ep+1} loss {tot/math.ceil((60000//B)/20):.4f} {time.time()-t0:.0f}s", flush=True)
    torch.save(ema.state_dict(), OUT)
