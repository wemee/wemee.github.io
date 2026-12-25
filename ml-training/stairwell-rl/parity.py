# /// script
# requires-python = ">=3.10"
# dependencies = ["torch", "numpy"]
# ///
"""PyTorch 版和網頁版是不是同一個遊戲：同樣的門牌、同樣的按鍵，每一步的狀態都要一樣。

    node parity.mjs /tmp/stairwell-parity && uv run parity.py /tmp/stairwell-parity
"""

import json
import sys
from pathlib import Path

import numpy as np
import torch

from stairwell import Buildings, Stairwell, build_rows, build_stomps

folder = Path(sys.argv[1])
meta = json.loads((folder / 'meta.json').read_text())
truth = json.loads((folder / 'buildings.json').read_text())

# ── 樓梯與跺腳：要一個位元都不差 ──
for seed, building in zip(truth['seeds'], truth['buildings']):
    mine = [[list(board) for board in row] for row in build_rows(seed)]
    assert mine == building['rows'], f'門牌 {seed} 的踏板不一樣'
    assert [list(s) for s in build_stomps(seed)] == building['stomps'], f'門牌 {seed} 的跺腳不一樣'
print(f"樓梯：{len(truth['seeds'])} 棟 × 440 排，完全相同")

# ── 每一步 ──
games, steps, fields = meta['games'], meta['steps'], meta['fields']
log = np.memmap(folder / 'log.bin', dtype=np.float64, mode='r', shape=(games, steps, fields))
lengths = np.array(meta['lengths'])
env = Stairwell(Buildings(truth['seeds'], 'cpu'), games, 'cpu')
env.start(torch.arange(games))
names = ['x', 'y', 'vx', 'vy', 'hp', 'safe', 'box', 'on', 'last', 'deepest', 'nearest', 'cam', 'dead']
exact = {'hp', 'safe', 'box', 'on', 'last', 'deepest', 'dead'}
worst = dict.fromkeys(names, 0.0)
seen = {'land': 0, 'glass': 0, 'cactus': 0, 'awning': 0, 'death': 0}
for s in range(int(lengths.max())):
    hp, last_vy = env.hp.clone(), env.vy.clone()
    env.advance(torch.from_numpy(log[:, s, 0].copy()))
    running = lengths > s
    now = {
        'x': env.x, 'y': env.y, 'vx': env.vx, 'vy': env.vy, 'hp': env.hp, 'safe': env.safe, 'box': env.box,
        'on': env.on, 'last': env.last, 'deepest': env.deepest, 'nearest': env.nearest.clamp(max=1e9),
        'cam': env.cams[env.t], 'dead': env.dead,
    }
    for i, name in enumerate(names):
        off = np.abs(now[name].double().numpy() - log[:, s, i + 1])[running]
        if off.size and off.max() > (0 if name in exact else 1e-6):
            game = np.flatnonzero(running)[off.argmax()]
            sys.exit(f"第 {game} 局（門牌 {truth['seeds'][game]}）第 {s + 1} 步 {name} 不同：這裡 {now[name][game].item()}，網頁 {log[game, s, i + 1]}")
        worst[name] = max(worst[name], off.max() if off.size else 0)
    alive = torch.from_numpy(running)
    seen['glass'] += int((alive & (hp - env.hp == 4)).sum())
    seen['cactus'] += int((alive & torch.isin(hp - env.hp, torch.tensor([2, 3]))).sum())
    seen['awning'] += int((alive & (env.vy == -17) & (last_vy > 0)).sum())
    seen['land'] += int((alive & (env.on >= 0) & (last_vy > 0)).sum())
    seen['death'] += int((alive & env.dead).sum())
print(f'規則：{games} 局共 {lengths.sum()} 步，每一步都相同（位置最大誤差 {max(worst.values()):.1e}）')
print('比對到的事件：', seen)
