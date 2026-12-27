# /// script
# requires-python = ">=3.11"
# dependencies = ["torch", "numpy"]
# ///
"""拿 record.ts 錄下的每一拍，在 PyTorch 版重打一次；坦克、砲彈、牆、輸贏、AI 看到的東西，任何一個不同就停。"""
import json
import sys

import torch

from eyes import CELLS, PLANES, canon, look, visible
from tanks import AMMO, N, Tanks, cell

games = json.load(open(sys.argv[1]))
law = sys.argv[2] if len(sys.argv) > 2 else 'first'
G = len(games)
maps = torch.tensor([g['map'] for g in games], dtype=torch.uint8)
env = Tanks(G, maps, 'cpu', law=law)
env.reset(torch.ones(G, dtype=torch.bool), maps)
inner = torch.tensor([cell(x, y) for y in range(N) for x in range(N)])
weight = torch.arange(1, N * N + 1)
looks = {}
for g, game in enumerate(games):
    for v in game['looks']:
        looks.setdefault(v['tick'], []).append((g, v))
going = torch.ones(G, dtype=torch.bool)
beats = checked = 0
for i in range(max(len(g['beats']) for g in games)):
    act, bomb = torch.zeros(G, 8, dtype=torch.long), torch.full((G,), cell(0, 0))
    for g, game in enumerate(games):
        if i < len(game['beats']):
            act[g] = torch.tensor(game['beats'][i]['act'])
            bomb[g] = game['beats'][i]['bomb'] or bomb[g]
    over, result = env.beat(act, i % 2 == 1, bomb)
    snap = env.snap()
    seen = torch.cat([visible(canon(snap, torch.full((G,), t))) for t in (1, 0)], 1)
    now = torch.stack([env.alive, env.p, env.f, env.body(), env.dir, env.move, env.turn, env.reload, env.reveal, seen], 2)
    wall = ((env.cells[:, inner].long() * 7 + env.hp[:, inner]) * weight).sum(1) % 1000003
    for g in going.nonzero().flatten().tolist():
        b, last = games[g]['beats'][i], i == len(games[g]['beats']) - 1
        where = f'第 {g} 局第 {i + 1} 拍'
        assert bool(over[g]) == last, f'{where}：結束的時間不同'
        assert env.base[g].tolist() == b['hp'], f'{where}：主堡血量不同'
        assert wall[g].item() == b['wall'], f'{where}：牆不同'
        on = env.son[g].nonzero().flatten()
        shells = sorted(((on // AMMO * 1000 + env.sp[g, on]) * 4 + env.sd[g, on]).tolist())
        assert shells == b['shells'], f'{where}：砲彈不同'
        if last:
            want = {None: 0, 0: 1, 1: -1}[games[g]['winner']]
            assert result[g].item() == want, f'{where}：輸贏不同'
            going[g] = False
            continue
        for a, t in enumerate(b['tanks']):
            mine = now[g, a].tolist()
            assert mine[0] == t[0] and (not t[0] or mine == t), f'{where}：第 {a} 台不同 {mine} {t}'
        beats += 1
    batch = looks.get(i + 1, [])
    if batch:
        rows = torch.tensor([g for g, _ in batch])
        c = canon({k: v[rows] for k, v in snap.items()}, torch.tensor([v['team'] for _, v in batch]))
        board, tanks, _ = look(c, env.full)
        for j, (g, v) in enumerate(batch):
            want = torch.zeros(PLANES * CELLS)
            for at, x in v['spots']:
                want[at] = x
            off = (board[j].flatten() - want).abs()
            assert off.max() < 1e-4, f'第 {g} 局第 {i + 1} 拍：場地圖不同，層與格 {divmod(off.argmax().item(), CELLS)}'
            off = (tanks[j] - torch.tensor(v['tanks'])).abs() * c['alive'][j, :4, None]
            assert off.max() < 1e-4, f'第 {g} 局第 {i + 1} 拍：坦克的數字不同，台與欄 {divmod(off.argmax().item(), off.shape[1])}'
            checked += 1
assert not going.any()
print(f'{law} 全部相同：{G} 局、{beats} 拍；AI 看到的東西另外抽查 {checked} 次')
