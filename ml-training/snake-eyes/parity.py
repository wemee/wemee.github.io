# /// script
# requires-python = ">=3.11"
# dependencies = ["torch", "numpy"]
# ///
"""拿 parity.ts 記下的每一步，在 PyTorch 版重走一次，任何一格不同就停。"""
import json
import sys

import torch

from snake import CELLS, SIZE, Snake

games = json.load(open(sys.argv[1]))
env = Snake(len(games), 'cpu')
env.food = torch.tensor([g['first'] for g in games])
most = max(len(g['steps']) for g in games)
blank = [0] * 33
steps = torch.tensor([[g['steps'][i] if i < len(g['steps']) else blank for g in games] for i in range(most)])
live = torch.tensor([[i < len(g['steps']) for g in games] for i in range(most)])


def flood(life, head):
    """rooms() 的笨方法版本"""
    def near(c):
        x, y = c % SIZE, c // SIZE
        return [y2 * SIZE + x2 for x2, y2 in ((x, y - 1), (x, y + 1), (x - 1, y), (x + 1, y)) if 0 <= x2 < SIZE and 0 <= y2 < SIZE]
    out = [0] * CELLS
    for door in near(head):
        if life[door] or out[door]:
            continue
        area, todo = {door}, [door]
        while todo:
            for n in near(todo.pop()):
                if not life[n] and n not in area:
                    area.add(n)
                    todo.append(n)
        for c in area:
            out[c] = len(area)
    return out


checked = 0
for i in range(most):
    on = live[i]
    off = (env.numbers() - steps[i, :, 5:]).abs().amax(1)
    assert off[on].max() < 1e-5, f'第 {i} 步看到的數字不同：{off[on].max()}'
    if i % 5 == 0:
        rooms = env.rooms()
        for g in on.nonzero().flatten().tolist():
            assert rooms[g].tolist() == flood(env.life[g].tolist(), env.head[g].item()), f'第 {g} 局第 {i} 步的區域大小不同'
            checked += 1
    frozen = {k: getattr(env, k).clone() for k in ('life', 'head', 'dir', 'length', 'hunger', 'food')}
    ate, dead, full, _ = env.step(steps[i, :, 0].long())
    for name, mine, theirs in (('死', dead, steps[i, :, 2]), ('吃', ate, steps[i, :, 3]), ('滿', full, steps[i, :, 4])):
        assert (mine[on] == theirs[on].bool()).all(), f'第 {i} 步「{name}」不同'
    env.food = torch.where(steps[i, :, 1] >= 0, steps[i, :, 1].long(), env.food)
    # 結束的局停在最後的樣子
    for k, v in frozen.items():
        now = getattr(env, k)
        setattr(env, k, torch.where(on[:, None] if now.dim() == 2 else on, now, v))
for g, game in enumerate(games):
    assert env.life[g, :CELLS].sort(descending=True).indices[:len(game['body'])].tolist() == game['body'], f'第 {g} 局最後的蛇身不同'
print(f'全部相同：{len(games)} 局、{int(live.sum())} 步；區域大小另外抽查 {checked} 個盤面')
