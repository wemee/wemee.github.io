"""在 Colab 上量每個部分各花多久（毫秒）。"""
import sys
import time

sys.path.insert(0, '/content')
import torch

import train as t
from eyes import canon, look
from tanks import Tanks

GAMES, B = 2048, t.BATCH
print(torch.cuda.get_device_name(), torch.__version__, flush=True)
env = Tanks(GAMES, t.load_maps('/content/maps.bin.gz'), 'cuda', 1)
brain = t.Brain().cuda()
adam = torch.optim.Adam(brain.parameters(), lr=1e-5)
scaler = torch.amp.GradScaler('cuda')
sparring = t.Rule(1024, 'cuda')


def clock(name, fn, times=20):
    fn()
    torch.cuda.synchronize()
    began = time.time()
    for _ in range(times):
        out = fn()
    torch.cuda.synchronize()
    print(f'{name:32} {(time.time() - began) / times * 1000:8.1f}', flush=True)
    return out


act = torch.randint(10, (GAMES, 8), device='cuda')
with torch.no_grad():
    clock('規則走一步（2048 局）', lambda: env.step(act))
    clock('重開新局', lambda: env.reset(torch.zeros(GAMES, dtype=torch.bool, device='cuda')))
    snap = env.snap()
    rows = torch.randint(GAMES, (B,), device='cuda')
    team = torch.randint(2, (B,), device='cuda')
    pack = {k: v[rows] for k, v in snap.items()}
    c = clock(f'換成自己的角度（{B} 列）', lambda: canon(pack, team))
    board, tanks, detail = clock(f'整理成 AI 看的格式（{B} 列）', lambda: look(c))
    clock(f'神經網路想一次（{B} 列）', lambda: t.think(brain, c, board, tanks))
    few = {k: v[:1024] for k, v in c.items()}
    seen = {k: v[:1024] for k, v in detail.items()}
    new = torch.zeros(1024, dtype=torch.bool, device='cuda')
    clock('陪練動作，含找路平均（1024 隊）', lambda: sparring.act(few, board[:1024], seen, new), 40)


def learn():
    logp, value = t.think(brain, c, board, tanks)
    loss = logp.clamp(min=-30).mean() + value.mean()
    adam.zero_grad(set_to_none=True)
    scaler.scale(loss).backward()
    scaler.step(adam)
    scaler.update()


clock(f'學一批（{B} 列）', learn)
print('最多用了', round(torch.cuda.max_memory_allocated() / 2**30, 1), 'GB')
