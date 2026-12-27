"""坦克攻堡的訓練：一個腦開全隊四台，用 PPO 跟陪練、自己、舊的自己對打。

輸贏與獎勵都是全隊同分，所以「現在局勢值幾分」也以隊為單位估；陣亡的坦克不再出動作，但之前的選擇照樣算進最後的輸贏。
"""

import csv
import gzip
import json
import time
from pathlib import Path

import torch
from torch import nn
from torch.nn import functional as F

from bots import Rule, Wander
from eyes import PLANES, RAYS, SELF, allowed, canon, look, tables
from tanks import CELLS, W, Tanks, to_world

HORIZON, EPOCHS, BATCH = 64, 2, 8192
GAMMA, LAMBDA, CLIP, TARGET_KL = 0.998, 0.95, 0.2, 0.01
KILL, HIT = 0.1, 0.05
STAGES = (
    # 自己打自己、打舊的自己、打會打的、打亂動的
    {'mix': (0.25, 0.0, 0.25, 0.50), 'pass': ('random', 0.90)},
    {'mix': (0.40, 0.0, 0.50, 0.10), 'pass': ('rule', 0.65)},
    {'mix': (0.50, 0.30, 0.20, 0.0), 'pass': None},
)
SAVE_EVERY = 180
"""幾秒存一次進度"""
POOL, OLD = 24, 4
"""留幾個舊版本；同時上場幾個"""
SMALL, BIG = (24, 128, 256), (40, 192, 448)
"""卷積寬度、看全場的寬度、思考的寬度"""
PATCH = 7


class Brain(nn.Module):
    def __init__(self, width=SMALL):
        super().__init__()
        ch, whole, wide = width
        self.c1 = nn.Conv2d(PLANES, ch, 3, padding=1)
        self.c2 = nn.Conv2d(ch, ch, 3, padding=2, dilation=2)
        self.c3 = nn.Conv2d(ch, ch, 3, padding=1)
        self.whole = nn.Linear(ch * 49, whole)
        self.t1 = nn.Linear(ch * PATCH * PATCH + whole + SELF + RAYS, wide)
        self.t2 = nn.Linear(wide, wide)
        self.actor = nn.Linear(wide, 10)
        self.v1 = nn.Linear(whole + wide, 128)
        self.critic = nn.Linear(128, 1)
        for layer in self.modules():
            if isinstance(layer, (nn.Conv2d, nn.Linear)):
                nn.init.orthogonal_(layer.weight, 2**0.5)
                nn.init.zeros_(layer.bias)
        nn.init.orthogonal_(self.actor.weight, 0.01)
        nn.init.orthogonal_(self.critic.weight, 1)
        reach = PATCH // 2
        self.register_buffer('patch', torch.tensor([dy * (W + 4) + dx for dy in range(-reach, reach + 1) for dx in range(-reach, reach + 1)]), persistent=False)

    def forward(self, board, tanks, p, alive):
        """p：四台在哪一格；alive：四台還在不在。回傳每台的動作分數、整隊的局勢分"""
        n = len(board)
        with torch.autocast('cuda', dtype=torch.float16, enabled=board.is_cuda):
            x = F.relu(self.c1(board.contiguous(memory_format=torch.channels_last)))
            x = F.relu(self.c2(x))
            x = F.relu(self.c3(x))
            # 整張圖每 3×3 平均成一格
            whole = F.relu(self.whole(F.avg_pool2d(x[:, :, 1:-1, 1:-1], 3).flatten(1)))
            # 每台周圍 7×7
            spot = ((p // W + 2) * (W + 4) + p % W + 2)[:, :, None] + self.patch
            near = F.pad(x, (2, 2, 2, 2)).flatten(2).gather(2, spot.view(n, 1, -1).expand(-1, x.shape[1], -1))
            near = near.view(n, x.shape[1], 4, -1).transpose(1, 2).flatten(2)
            h = F.relu(self.t1(torch.cat([near, whole[:, None].expand(-1, 4, -1), tanks], 2)))
            h = F.relu(self.t2(h))
            team = (h * alive[:, :, None]).sum(1) / 4
            v = F.relu(self.v1(torch.cat([whole, team], 1)))
        return self.actor(h.float()), self.critic(v.float()).squeeze(1)


def think(brain, c, board, tanks):
    logits, value = brain(board, tanks, c['p'][:, :4], c['alive'][:, :4])
    return logits.masked_fill(~allowed(c), -1e9).log_softmax(2), value


def sample(logp):
    noise = -torch.empty_like(logp).exponential_().log()
    return (logp + noise).argmax(2)


class Seats:
    """每一局兩邊各由誰開。同一種對局排在一起，才能整批算"""

    def __init__(self, stage, games, device, seed):
        rng = torch.Generator(device).manual_seed(seed)
        s, o, r, d = (round(games * m) for m in STAGES[stage]['mix'])
        o -= o % OLD
        d = games - s - o - r
        every = torch.arange(games, device=device)
        self.edges = {'self': (0, s), 'old': (s, s + o), 'rule': (s + o, s + o + r), 'random': (s + o + r, games)}
        self.old, self.rule, self.random = every[s:s + o], every[s + o:s + o + r], every[s + o + r:]
        # 學的人：每局的第 0 隊，加上自己打自己的另一邊
        self.game = torch.cat([every, every[:s]])
        self.team = torch.cat([torch.zeros_like(every), torch.ones_like(every[:s])])
        # 一部分對局讓陪練當隊友，學著跟不同打法的人合作
        mated = torch.cat([self.old[:o // 4], self.rule[:r // 3]])
        self.mate = torch.zeros(games, 4, dtype=torch.bool, device=device)
        some = torch.rand(len(mated), 4, generator=rng, device=device) < 0.45
        some &= ~(some.all(1, keepdim=True) & (torch.arange(4, device=device) == 0))
        self.mate[mated] = some
        self.mated = mated
        self.pure = torch.ones(games, dtype=torch.bool, device=device)
        self.pure[mated] = False
        self.sparring = Rule(r + len(mated), device)
        self.wander = Wander(d, device)


def newest(folder):
    """兩份進度輪流寫，寫到一半斷掉的那份讀不出來，就用另一份"""
    found = []
    for path in folder.glob('resume-*.pt'):
        try:
            found.append(torch.load(path, map_location='cpu', weights_only=False))
        except Exception as e:
            print(f'{path.name} 讀不出來，略過：{e}', flush=True)
    return max(found, key=lambda s: s['steps'], default=None)


def load_maps(path):
    return torch.frombuffer(bytearray(gzip.open(path).read()), dtype=torch.uint8).view(-1, CELLS)


def train(folder, maps, total, device='cuda', games=2048, seed=0, width=SMALL, shaped=True, fade=3_200_000, log_every=10, law='first', album=()):
    """shaped=False：從頭到尾只看輸贏，沒有打坦克、打主堡的小分。fade：進入最後階段後，小分花幾步降到 0。
    law：主堡的規矩；album：練到這些步數（百萬）時各留一份，給「看它長大」用"""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    torch.manual_seed(seed)
    env = Tanks(games, load_maps(maps), device, seed + 1, law)
    # 主堡變厚時，全部打完拿到的小分還是一樣多
    hit = HIT * 6 / env.full
    fast = device == 'cuda'
    torch.backends.cudnn.benchmark = True
    brain = Brain(width).to(device, memory_format=torch.channels_last)
    adam = torch.optim.Adam(brain.parameters(), lr=3e-4, eps=1e-5, fused=fast)
    # 編譯過的和原本的共用同一份參數，結果相同，T4 上快約四成
    # 查表要先建好，不然建表的迴圈會整段被拿去編譯
    tables(env.tick.device)
    # dynamic=False：每種批次大小各編一份；讓它自己通用化會編好幾分鐘還編不完
    run, see = (torch.compile(brain, dynamic=False), torch.compile(look, dynamic=False)) if fast else (brain, look)
    scaler = torch.amp.GradScaler(device, enabled=device == 'cuda')
    steps = update = stage = 0
    fade_from, pool, spent = None, [], 0.0
    was = newest(folder)
    if was:
        brain.load_state_dict(was['brain'])
        adam.load_state_dict(was['adam'])
        scaler.load_state_dict(was['scaler'])
        steps, update, stage, fade_from, spent = (was[k] for k in ('steps', 'update', 'stage', 'fade_from', 'spent'))
        pool = [(name, torch.load(folder / name, map_location=device)) for name in was['pool']]
        print(f'從 {steps / 1e6:.1f} 百萬步接著練', flush=True)

    def remember():
        """目前這版放進舊版本池，也存成檔案"""
        name = f'brain-{round(steps / 1e5):05d}.pt'
        state = {k: v.clone() for k, v in brain.state_dict().items()}
        torch.save(state, folder / name)
        pool.append((name, state))
    olds = [Brain(width).to(device, memory_format=torch.channels_last).eval() for _ in range(OLD)]
    seats = Seats(stage, games, device, update)
    new = torch.ones(games, dtype=torch.bool, device=device)
    rates, tally = {}, torch.zeros(4, 6, device=device)
    began, clock, clock_steps = time.time() - spent, time.time(), steps
    kinds = ('self', 'old', 'rule', 'random')
    saved, turn = time.time(), was['update'] % 2 if was else 0

    album = sorted(a for a in album if a * 1e6 >= steps)
    while steps < total:
        while album and steps >= album[0] * 1e6:
            torch.save(brain.state_dict(), folder / f'age-{round(album.pop(0) * 100):05d}.pt')
        update += 1
        rows, L = seats.game, len(seats.game)
        shape = 0.0 if not shaped else 1.0 if fade_from is None else max(0.0, 1 - (steps - fade_from) / fade)
        if len(pool) and len(seats.old):
            for old in olds:
                # 一半機會挑最近的，一半從全部挑
                i = torch.randint(max(0, len(pool) - 4) if torch.rand(()) < 0.5 else 0, len(pool), ()).item()
                old.load_state_dict(pool[i][1])
        book, acts, logps, values = [], [], [], []
        rewards, ends = [], []
        with torch.no_grad():
            for _ in range(HORIZON):
                snap = env.snap()
                sp = seats.sparring
                spar_game = torch.cat([seats.rule, seats.mated])
                game = torch.cat([rows, seats.old, spar_game])
                team = torch.cat([seats.team, torch.ones(len(seats.old) + len(seats.rule), dtype=torch.long, device=device), torch.zeros_like(seats.mated)])
                c = canon({k: v[game] for k, v in snap.items()}, team)
                board, tanks, detail = see(c, env.full)

                def part(a, b):
                    return {k: v[a:b] for k, v in c.items()}, board[a:b], tanks[a:b]
                logp, value = think(run, *part(0, L))
                act = sample(logp)
                world = torch.zeros(games, 2, 4, dtype=torch.long, device=device)
                world[rows, seats.team] = to_world(act, seats.team)
                if len(seats.old):
                    size = len(seats.old) // OLD
                    for i, old in enumerate(olds):
                        a = L + i * size
                        move = sample(think(old if pool else brain, *part(a, a + size))[0])
                        world[seats.old[i * size:(i + 1) * size], 1] = to_world(move, team[a:a + size])
                a = L + len(seats.old)
                spar, spar_board, _ = part(a, None)
                move = sp.act(spar, spar_board, {k: v[a:] for k, v in detail.items()}, new[spar_game])
                move = to_world(move, team[a:])
                world[seats.rule, 1] = move[:len(seats.rule)]
                world[seats.mated, 0] = torch.where(seats.mate[seats.mated], move[len(seats.rule):], world[seats.mated, 0])
                if len(seats.random):
                    world[seats.random, 1] = to_world(seats.wander.act(), torch.ones(len(seats.random), dtype=torch.long, device=device))
                over, won, lost, hurt = env.step(world.flatten(1))
                gain = won + shape * (KILL * (lost[:, 1] - lost[:, 0]) + hit * (hurt[:, 1] - hurt[:, 0]))
                book.append(snap)
                acts.append(act)
                values.append(value)
                logps.append(logp.gather(2, act[:, :, None]).squeeze(2))
                rewards.append(torch.where(seats.team == 0, gain[rows], -gain[rows]))
                ends.append(over[rows])
                done = over & seats.pure
                for i, k in enumerate(kinds):
                    a, b = seats.edges[k]
                    d, w = done[a:b], won[a:b]
                    tally[i] += torch.stack([d.sum(), (d & (w > 0)).sum(), (d & (w < 0)).sum(), (env.tick[a:b] * d).sum() / 20,
                                             (d & (env.base[a:b] == 0).any(1)).sum(), (env.count()[a:b, 0] * d).sum()])
                new = over
                env.reset(over)
            c = canon({k: v[rows] for k, v in env.snap().items()}, seats.team)
            board, tanks, _ = look(c, env.full)
            ahead, running = think(run, c, board, tanks)[1], 0.0
            values, rewards, ends = torch.stack(values), torch.stack(rewards), torch.stack(ends)
            gains = torch.zeros_like(values)
            for h in reversed(range(HORIZON)):
                on = (~ends[h]).float()
                running = rewards[h] + GAMMA * ahead * on - values[h] + GAMMA * LAMBDA * on * running
                gains[h], ahead = running, values[h]
            targets = (gains + values).flatten()
            explained = 1 - (targets - values.flatten()).var() / targets.var()
        book = {k: torch.stack([b[k] for b in book]) for k in book[0]}
        acts, logps, gains = torch.stack(acts).flatten(0, 1), torch.stack(logps).flatten(0, 1), gains.flatten()
        mine = ~torch.cat([seats.mate, torch.zeros(L - games, 4, dtype=torch.bool, device=device)])
        calm = 0.01 if fade_from is None else 0.01 - 0.006 * min(1, (steps - fade_from) / (0.6 * total))
        drift = torch.zeros((), device=device)
        spread_sum = torch.zeros((), device=device)
        turns = 0
        for _ in range(EPOCHS):
            # 每批一樣大，編譯過的才不用重編；除不盡的零頭這一輪不學
            for pick in torch.randperm(HORIZON * L, device=device)[:HORIZON * L // BATCH * BATCH].split(BATCH):
                h, row = pick // L, pick % L
                with torch.no_grad():
                    c = canon({k: v[h, rows[row]] for k, v in book.items()}, seats.team[row])
                    board, tanks, _ = see(c, env.full)
                logp, value = think(run, c, board, tanks)
                use = c['alive'][:, :4] & mine[row]
                change = (logp.gather(2, acts[pick][:, :, None]).squeeze(2) - logps[pick])[use]
                ratio = change.exp()
                g = gains[pick]
                g = ((g - g.mean()) / (g.std() + 1e-8))[:, None].expand(-1, 4)[use]
                policy = -torch.minimum(ratio * g, ratio.clamp(1 - CLIP, 1 + CLIP) * g).mean()
                spread = -(logp.exp() * logp.clamp(min=-30)).sum(2)[use].mean()
                loss = policy + 0.5 * (value - targets[pick]).pow(2).mean() - calm * spread
                adam.zero_grad(set_to_none=True)
                scaler.scale(loss).backward()
                scaler.unscale_(adam)
                nn.utils.clip_grad_norm_(brain.parameters(), 0.5)
                scaler.step(adam)
                scaler.update()
                drift += (ratio.detach() - 1 - change.detach()).mean()
                spread_sum += spread.detach()
                turns += 1
        drift = (drift / turns).item()
        for group in adam.param_groups:
            if drift > TARGET_KL * 1.5:
                group['lr'] = max(group['lr'] / 1.5, 1e-5)
            elif drift < TARGET_KL / 1.5:
                group['lr'] = min(group['lr'] * 1.5, 1e-3)
        steps += HORIZON * games

        if update % 40 == 0:
            remember()
            if len(pool) > POOL:
                # 保留早期的，讓池子裡一直有各種程度的舊版本
                pool.pop(torch.randint(len(pool) - 4, ()).item())
        if update % log_every == 0:
            t = tally.tolist()
            tally.zero_()
            line = [round(steps / 1e6, 1), round((time.time() - began) / 60, 1), stage + 1, round(shape, 2)]
            text = []
            for k, (n, w, l, secs, bases, left) in zip(kinds, t):
                if n >= 50:
                    rates[k] = w / n
                    text.append(f'{k} {w / n:4.0%}/{l / n:3.0%}（{secs / n:3.0f} 秒、爆堡 {bases / n:3.0%}）')
                line += [round(v / max(n, 1), 3) for v in (w, l, secs, bases, left)]
            speed = (steps - clock_steps) / (time.time() - clock)
            clock, clock_steps = time.time(), steps
            entropy = (spread_sum / turns).item()
            with open(folder / 'log.csv', 'a', newline='') as f:
                csv.writer(f).writerow([*line, round(entropy, 3), round(explained.item(), 3), round(drift, 4), adam.param_groups[0]['lr']])
            print(f'{line[0]:6} 百萬步 {line[1]:5} 分 階段{stage + 1} 引導{shape:.2f} | ' + ' '.join(text) +
                  f' | 亂度 {entropy:.2f} 估分 {explained.item():.2f} 變動 {drift:.3f} | 每秒 {speed / 1000:.1f} 千步', flush=True)
            goal = STAGES[stage]['pass']
            if goal and rates.get(goal[0], 0) >= goal[1]:
                stage += 1
                if stage == len(STAGES) - 1:
                    fade_from = steps
                    remember()
                rates.clear()
                seats = Seats(stage, games, device, update)
                env.reset(torch.ones_like(new))
                new = torch.ones_like(new)
                print(f'進入階段 {stage + 1}', flush=True)
        if time.time() - saved > SAVE_EVERY or steps >= total:
            torch.save({'brain': brain.state_dict(), 'adam': adam.state_dict(), 'scaler': scaler.state_dict(), 'steps': steps, 'update': update,
                        'stage': stage, 'fade_from': fade_from, 'pool': [name for name, _ in pool], 'spent': time.time() - began},
                       folder / f'resume-{turn}.pt')
            saved, turn = time.time(), 1 - turn
    if album:
        torch.save(brain.state_dict(), folder / f'age-{round(album[-1] * 100):05d}.pt')
    (folder / 'done.json').write_text(json.dumps({'steps': steps, 'minutes': round((time.time() - began) / 60, 1)}))
    print('練完', flush=True)
