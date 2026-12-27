"""三種眼睛各練一條貪吃蛇，其他全部一樣：同一個網路、同一套獎勵、同樣的步數。

看不到的東西填 0，所以每一種只比前一種多一樣資訊：
    numbers  28 個數字（站上那條蛇的眼睛）
    board    ＋整個盤面：身體每一節多久後離開、頭、水果
    rooms    ＋每塊空地那一區有幾格，頭走不進去的是 0
"""

import csv
import json
import time
from pathlib import Path

import torch
from torch import nn

from snake import CELLS, SIZE, STARVE, Snake

EYES = ('numbers', 'board', 'rooms')
GAMES, HORIZON = 4096, 32
EPOCHS, BATCHES = 3, 8
GAMMA, LAMBDA, CLIP, ENTROPY, TARGET_KL = 0.995, 0.95, 0.2, 0.01, 0.01
PATIENCE, ENOUGH = 5, 0.5
"""連續 5 次考試（1,500 萬步）都沒比之前最好的多 0.5 節，就當作練到頂了。
一次考 500 局，平均會有零點幾節的運氣，所以不能一次沒進步就停"""
EAT, DIE, STEP = 1.0, -1.0, -0.0001
"""第三版獎勵（+10、−10、−0.001）除以 10，比例不變"""


class Brain(nn.Module):
    def __init__(self, eyes):
        super().__init__()
        self.eyes = EYES.index(eyes)
        self.look = nn.Sequential(
            nn.Conv2d(5, 32, 3, padding=1), nn.ReLU(),
            nn.Conv2d(32, 32, 3, padding=1), nn.ReLU(),
            nn.Conv2d(32, 32, 3, padding=1), nn.ReLU(), nn.Flatten(),
        )
        self.think = nn.Sequential(nn.Linear(32 * CELLS + 28, 256), nn.ReLU(), nn.Linear(256, 256), nn.ReLU())
        self.actor, self.critic = nn.Linear(256, 4), nn.Linear(256, 1)
        for layer in self.modules():
            if isinstance(layer, (nn.Conv2d, nn.Linear)):
                nn.init.orthogonal_(layer.weight, 2**0.5)
                nn.init.zeros_(layer.bias)
        nn.init.orthogonal_(self.actor.weight, 0.01)
        nn.init.orthogonal_(self.critic.weight, 1)

    def forward(self, seen):
        numbers, life, head, food, rooms = seen
        n = len(numbers)
        board = torch.zeros(n, 5, CELLS, device=numbers.device)
        if self.eyes >= 1:
            board[:, 0] = life / CELLS
            board[:, 1] = (life > 0).float()
            board[:, 2].scatter_(1, head[:, None].long(), 1)
            board[:, 3].scatter_(1, food[:, None].long(), 1)
        if self.eyes >= 2:
            board[:, 4] = rooms / CELLS
        # 半精度在 T4 上快一倍；最後兩層用全精度，分數才不會糊掉
        with torch.autocast('cuda', dtype=torch.float16, enabled=numbers.is_cuda):
            x = self.think(torch.cat([self.look(board.view(n, 5, SIZE, SIZE)), numbers], 1))
        x = x.float()
        return self.actor(x), self.critic(x).squeeze(1)


def observe(env, eyes):
    """只算這種眼睛用得到的，其他留空。存成小整數省記憶體"""
    rooms = env.rooms() if eyes == 'rooms' else torch.zeros(env.games, CELLS, dtype=torch.long, device=env.device)
    return env.numbers(), env.life[:, :CELLS].to(torch.uint8), env.head.to(torch.uint8), env.food.to(torch.uint8), rooms.to(torch.uint8)


@torch.no_grad()
def exam(choose, device, games=1000, seed=777):
    """從三節開始各玩一局，每次選最有把握的方向，直到死掉、填滿或餓太久"""
    env = Snake(games, device, seed)
    going = torch.ones(games, dtype=torch.bool, device=device)
    length, how, moves = (torch.zeros(games, dtype=torch.long, device=device) for _ in range(3))
    for i in range(1, 20001):
        action = choose(env)
        rooms = env.rooms()
        near = torch.nn.functional.pad(rooms, (0, 1)).gather(1, env.next[env.head]).amax(1)
        trapped = near < env.length
        _, dead, full, starved = env.step(action)
        over = going & (dead | full | starved)
        length = torch.where(over, env.length, length)
        moves = torch.where(over, i, moves)
        # 1 填滿、2 餓太久、3 死的時候空地比身體少、4 其他死法
        how = torch.where(over, torch.where(full, 1, torch.where(starved, 2, torch.where(trapped, 3, 4))), how)
        going &= ~over
        if i % 50 == 0 and not going.any():
            break
        env.reset(dead | full | starved)
    n = length.float()
    return {
        'mean': round(n.mean().item(), 2), 'median': int(n.median()), 'max': int(length.max()),
        'full': int((how == 1).sum()), 'starved': int((how == 2).sum()),
        'trapped': int((how == 3).sum()), 'crashed': int((how == 4).sum()),
        'moves': round(moves.float().mean().item()), 'unfinished': int(going.sum()),
    }


def train(eyes, seed, total, folder, device='cuda', exams=20, games=GAMES):
    folder = Path(folder) / f'{eyes}-{seed}'
    if (folder / 'result.json').exists():
        print(f'{folder.name} 已經練完，跳過', flush=True)
        return
    folder.mkdir(parents=True, exist_ok=True)
    (folder / 'log.csv').unlink(missing_ok=True)
    torch.manual_seed(seed)
    env = Snake(games, device, seed + 1)
    brain = Brain(eyes).to(device)
    adam = torch.optim.Adam(brain.parameters(), lr=3e-4, eps=1e-5)
    scaler = torch.amp.GradScaler(device, enabled=device == 'cuda')
    updates = total // (HORIZON * games)
    checks = {round(updates * (i + 1) / exams) for i in range(exams)}
    means = []
    size = (HORIZON, games)
    began = time.time()
    seen = observe(env, eyes)
    book = [torch.zeros(HORIZON, *s.shape, dtype=s.dtype, device=device) for s in seen]
    acts = torch.zeros(size, dtype=torch.long, device=device)
    logps, values, rewards, ends = (torch.zeros(size, device=device) for _ in range(4))

    for update in range(1, updates + 1):
        with torch.no_grad():
            for h in range(HORIZON):
                logits, value = brain(seen)
                logits = logits.log_softmax(1)
                action = torch.multinomial(logits.exp(), 1).squeeze(1)
                for page, s in zip(book, seen):
                    page[h] = s
                acts[h], values[h], logps[h] = action, value, logits.gather(1, action[:, None]).squeeze(1)
                ate, dead, full, starved = env.step(action)
                rewards[h] = STEP + EAT * ate + DIE * dead
                over = dead | full | starved
                ends[h] = over.float()
                env.reset(over)
                seen = observe(env, eyes)
            ahead, running = brain(seen)[1], 0.0
            gain = torch.zeros(size, device=device)
            for h in reversed(range(HORIZON)):
                on = 1 - ends[h]
                running = rewards[h] + GAMMA * ahead * on - values[h] + GAMMA * LAMBDA * on * running
                gain[h], ahead = running, values[h]
            target = (gain + values).view(-1)
        pages = [page.flatten(0, 1) for page in book]
        flat_act, flat_logp, flat_gain = acts.view(-1), logps.view(-1), gain.view(-1)
        drift = torch.zeros((), device=device)
        for _ in range(EPOCHS):
            for pick in torch.randperm(HORIZON * games, device=device).chunk(BATCHES):
                logits, value = brain([page[pick] for page in pages])
                logits = logits.log_softmax(1)
                logp = logits.gather(1, flat_act[pick][:, None]).squeeze(1)
                change = logp - flat_logp[pick]
                ratio = change.exp()
                g = flat_gain[pick]
                g = (g - g.mean()) / (g.std() + 1e-8)
                policy = -torch.minimum(ratio * g, ratio.clamp(1 - CLIP, 1 + CLIP) * g).mean()
                spread = -(logits.exp() * logits).sum(1).mean()
                adam.zero_grad(set_to_none=True)
                scaler.scale(policy + 0.5 * (value - target[pick]).pow(2).mean() - ENTROPY * spread).backward()
                scaler.unscale_(adam)
                nn.utils.clip_grad_norm_(brain.parameters(), 0.5)
                scaler.step(adam)
                scaler.update()
                drift += (ratio.detach() - 1 - change.detach()).mean() / (EPOCHS * BATCHES)
        for group in adam.param_groups:
            if drift > TARGET_KL * 1.5:
                group['lr'] = max(group['lr'] / 1.5, 1e-5)
            elif drift < TARGET_KL / 1.5:
                group['lr'] = min(group['lr'] * 1.5, 1e-3)

        if update in checks:
            r = exam(lambda e: brain(observe(e, eyes))[0].argmax(1), device, 500)
            steps = update * HORIZON * games
            minutes = (time.time() - began) / 60
            with open(folder / 'log.csv', 'a', newline='') as f:
                csv.writer(f).writerow([steps, round(minutes, 1), *r.values()])
            print(f"{folder.name} | {steps / 1e6:6.1f} 百萬步 | {minutes:5.1f} 分 | 平均 {r['mean']:5.1f} 節、最長 {r['max']:3d} | "
                  f"填滿 {r['full']}/500 | 餓 {r['starved']} | 圍死 {r['trapped']} | 撞死 {r['crashed']}", flush=True)
            means.append(r['mean'])
            if len(means) > PATIENCE and max(means[-PATIENCE:]) < max(means[:-PATIENCE]) + ENOUGH:
                print(f'{folder.name} 練到頂了，停', flush=True)
                break
    # 期末考用最後一版，不挑最好的，三種才公平；題目也和平常的考試不同
    result = exam(lambda e: brain(observe(e, eyes))[0].argmax(1), device, 3000, 4242)
    torch.save(brain.state_dict(), folder / 'brain.pt')
    (folder / 'result.json').write_text(json.dumps({'eyes': eyes, 'seed': seed, 'steps': update * HORIZON * games, **result}))
    print(f'★ {folder.name} 期末考 3000 局：{result}', flush=True)


def old_model(path, device):
    """站上那條蛇，拿來確認考試量得準"""
    w = {k: torch.tensor(v, device=device) for k, v in json.load(open(path)).items()}
    layers = sorted({int(k.split('.')[1]) for k in w})

    def choose(env):
        x = env.numbers()
        for i in layers:
            x = x @ w[f'q_net.{i}.weight'].T + w[f'q_net.{i}.bias']
            x = x if i == layers[-1] else x.relu()
        return x.argmax(1)
    return choose
