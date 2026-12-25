"""用 PPO 練新版下樓梯的 AI。幾千局同時跑，遊戲和學習都在同一張 GPU 上。

    train('存檔的資料夾')      # 沒進步就自己停。斷線之後再執行一次，會從上次存檔接著練
"""

import base64
import csv
import json
import os
import time
from pathlib import Path

import torch
from torch import nn

from stairwell import CAP, LOOK, REPEAT, Buildings, Stairwell

GAMES, HORIZON = 4096, 32
EPOCHS, BATCHES = 4, 8
GAMMA, LAMBDA, CLIP, ENTROPY, TARGET_KL = 0.995, 0.95, 0.2, 0.005, 0.01
DEEP = 0.7
"""七成的局從半路開始，不然很少練到下面又快又窄的地方"""

EXAM = [10000 + i * 449 for i in range(200)]
"""平常考試用的門牌，訓練不會用到。和之前量張太太、模擬玩家的是同一批"""
FINAL = [no for no in range(10007, 99999, 179) if no not in EXAM][:500]
"""期末考的門牌，只在最後考一次。平常的考試拿來挑最好的一版，挑久了分數會偏高，所以另外留一批"""
RIVALS = '同一批門牌的其他人：亂按 14 秒、第一次玩 33 秒、張太太 50 秒、玩熟的人 58 秒（都是中位數）'


def mlp(sizes):
    layers = []
    for a, b in zip(sizes, sizes[1:]):
        layers += [nn.Linear(a, b), nn.ReLU()]
    for layer in layers[:-1:2]:
        nn.init.orthogonal_(layer.weight, 2**0.5)
        nn.init.zeros_(layer.bias)
    return nn.Sequential(*layers[:-1])


class Brain(nn.Module):
    """actor 決定往哪走，只有它會放上網頁。critic 是訓練時的評分員，練完就丟"""

    def __init__(self, inputs):
        super().__init__()
        self.actor = mlp([inputs, 128, 128, 3])
        self.critic = mlp([inputs, 256, 256, 1])
        with torch.no_grad():
            self.actor[-1].weight.mul_(0.01)

    def value(self, obs):
        return self.critic(obs).squeeze(-1)


@torch.no_grad()
def exam(brain, buildings, device, cheat=False):
    """考試門牌各跑一局，從頂樓開始，每次選最有把握的方向。回傳每局撐了幾秒"""
    env = Stairwell(buildings, buildings.count, device, cheat)
    env.start(torch.arange(buildings.count))
    for i in range(CAP // REPEAT):
        env.step(brain.actor(env.observe()).argmax(1))
        if i % 60 == 0 and env.dead.all():
            break
    return (env.t / 60).cpu()


def save(path, data):
    """先寫到旁邊再換名字，寫到一半斷線也不會弄壞舊的存檔"""
    beside = path.with_suffix('.tmp')
    torch.save(data, beside)
    os.replace(beside, path)


def export(folder, cheat=False):
    """把最好的那一版轉成網頁讀的格式"""
    folder = Path(folder)
    best = torch.load(folder / 'best.pt', map_location='cpu')
    layers = [k[:-7] for k in best['actor'] if k.endswith('.weight')]
    flat = torch.cat([best['actor'][f'{name}.{part}'].flatten() for name in layers for part in ('weight', 'bias')])
    sizes = [best['actor'][f'{layers[0]}.weight'].shape[1]] + [best['actor'][f'{name}.weight'].shape[0] for name in layers]
    out = folder / 'stairwell_ai.json'
    out.write_text(json.dumps({
        'sizes': sizes, 'repeat': REPEAT, 'look': LOOK, 'cheat': cheat,
        'median_seconds': best['median'], 'survived': best['survived'],
        'weights': base64.b64encode(flat.numpy().astype('<f4').tobytes()).decode(),
    }))
    return out


def train(folder, cheat=False, patience=3, exam_every=100_000_000, limit=100, games=GAMES, towns=4096, device=None):
    """每玩 exam_every 步遊戲考一次，連續 patience 次沒進步就停。

    用玩了幾步來算，不用時間，換到快的機器才不會練過頭。limit 是最多考幾次，只是保險。
    """
    device = device or ('cuda' if torch.cuda.is_available() else 'cpu')
    if device == 'cpu':
        print('沒有用到 GPU，會非常慢。Colab 請到「執行階段 → 變更執行階段類型」選 GPU。')
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)

    print(f'蓋 {towns} 棟樓，大約一分鐘……')
    # 門牌固定抽同一批，接著練的時候才會是同樣的樓
    order = torch.randperm(90000, generator=torch.Generator().manual_seed(0)) + 10000
    held = {*EXAM, *FINAL}
    env = Stairwell(Buildings([no for no in order.tolist() if no not in held][:towns], device), games, device, cheat)
    tests = Buildings(EXAM, device)
    env.reset(torch.ones(games, dtype=torch.bool, device=device), DEEP)

    brain = Brain(env.obs_size).to(device)
    adam = torch.optim.Adam(brain.parameters(), lr=3e-4, eps=1e-5)
    done = {'updates': 0, 'steps': 0, 'score': -1.0}
    if (folder / 'last.pt').exists():
        saved = torch.load(folder / 'last.pt', map_location='cpu')
        if saved['inputs'] != env.obs_size:
            raise ValueError('這個資料夾裡是另一種設定的存檔，請換一個資料夾')
        brain.load_state_dict(saved['brain'])
        adam.load_state_dict(saved['adam'])
        done = saved['done']
        print(f"接著上次的練：已經玩了 {done['steps'] / 1e8:.1f} 億步")
    print(f'放上網頁的大小：{sum(p.numel() for p in brain.actor.parameters()):,} 個參數')
    print(RIVALS)

    def check():
        seconds = exam(brain, tests, device, cheat)
        median, mean, survived = seconds.median().item(), seconds.mean().item(), int((seconds >= CAP / 60).sum())
        # 中位數頂到 3 分鐘之後就看平均
        better = mean > done['score']
        if better:
            done['score'] = mean
            save(folder / 'best.pt', {'actor': brain.actor.state_dict(), 'median': median, 'survived': survived})
        save(folder / 'last.pt', {'inputs': env.obs_size, 'brain': brain.state_dict(), 'adam': adam.state_dict(), 'done': done})
        with open(folder / 'log.csv', 'a', newline='') as f:
            csv.writer(f).writerow([round(done['steps'] / 1e8, 2), done['updates'], round(median, 1), round(mean, 1), survived])
        print(f"{done['steps'] / 1e8:6.1f} 億步 | 中位數 {median:5.1f} 秒 | 平均 {mean:5.1f} 秒 | 撐滿 3 分鐘 {survived:3d}/200" + (' ← 目前最好' if better else ''), flush=True)
        return better

    size = (HORIZON, games)
    book = {
        'obs': torch.zeros(*size, env.obs_size, device=device),
        'action': torch.zeros(size, dtype=torch.long, device=device),
        **{k: torch.zeros(size, device=device) for k in ('logp', 'value', 'reward', 'ended')},
    }
    began, stuck, exams, unchecked = time.time(), 0, 0, 0
    obs = env.observe()
    while exams < limit:
        # ── 玩 ──
        with torch.no_grad():
            for h in range(HORIZON):
                logits = brain.actor(obs).log_softmax(1)
                action = torch.multinomial(logits.exp(), 1).squeeze(1)
                book['obs'][h], book['action'][h] = obs, action
                book['logp'][h] = logits.gather(1, action[:, None]).squeeze(1)
                book['value'][h] = brain.value(obs)
                reward, dead, timeup = env.step(action)
                if timeup.any():
                    # 時間到不是死掉：後面本來還能拿的分數用評分員的估計補上
                    reward = reward + GAMMA * brain.value(env.observe()) * timeup
                ended = dead | timeup
                book['reward'][h], book['ended'][h] = reward, ended.float()
                env.reset(ended, DEEP)
                obs = env.observe()
            ahead, running = brain.value(obs), 0.0
            gain = torch.zeros(size, device=device)
            for h in reversed(range(HORIZON)):
                on = 1 - book['ended'][h]
                surprise = book['reward'][h] + GAMMA * ahead * on - book['value'][h]
                running = surprise + GAMMA * LAMBDA * on * running
                gain[h], ahead = running, book['value'][h]
            target = (gain + book['value']).view(-1)
        # ── 學 ──
        flat = {k: v.view(-1, *v.shape[2:]) for k, v in book.items()}
        gain = gain.view(-1)
        drift = torch.zeros((), device=device)
        for _ in range(EPOCHS):
            for pick in torch.randperm(HORIZON * games, device=device).chunk(BATCHES):
                logits = brain.actor(flat['obs'][pick]).log_softmax(1)
                logp = logits.gather(1, flat['action'][pick][:, None]).squeeze(1)
                ratio = (logp - flat['logp'][pick]).exp()
                g = gain[pick]
                g = (g - g.mean()) / (g.std() + 1e-8)
                policy = -torch.minimum(ratio * g, ratio.clamp(1 - CLIP, 1 + CLIP) * g).mean()
                value = (brain.value(flat['obs'][pick]) - target[pick]).pow(2).mean()
                spread = -(logits.exp() * logits).sum(1).mean()
                adam.zero_grad(set_to_none=True)
                (policy + 0.5 * value - ENTROPY * spread).backward()
                nn.utils.clip_grad_norm_(brain.parameters(), 0.5)
                adam.step()
                drift += (ratio.detach() - 1 - (logp - flat['logp'][pick]).detach()).mean() / (EPOCHS * BATCHES)
        # 一次改太多就放慢，太少就加快，不用事先決定要練多久
        for group in adam.param_groups:
            if drift > TARGET_KL * 1.5:
                group['lr'] = max(group['lr'] / 1.5, 1e-5)
            elif drift < TARGET_KL / 1.5:
                group['lr'] = min(group['lr'] * 1.5, 1e-3)

        played = HORIZON * games * REPEAT
        done['updates'] += 1
        done['steps'] += played
        unchecked += played
        if unchecked >= exam_every:
            speed = unchecked / (time.time() - began) / 1e6
            stuck = 0 if check() else stuck + 1
            exams += 1
            if exams == 1:
                print(f'速度：每秒玩 {speed:.1f} 百萬步，大約每 {exam_every / speed / 1e6:.0f} 秒考一次')
            unchecked = 0
            if stuck == patience:
                print(f'連續 {patience} 次沒進步，停。')
                break
    else:
        print(f'考滿 {limit} 次了，還在進步的話可以再執行一次。')

    brain.actor.load_state_dict(torch.load(folder / 'best.pt', map_location=device)['actor'])
    seconds = exam(brain, Buildings(FINAL, device), device, cheat)
    print(f'期末考（{len(FINAL)} 個全新的門牌，用最好的那一版）：中位數 {seconds.median():.1f} 秒 | 平均 {seconds.mean():.1f} 秒 | 撐滿 3 分鐘 {(seconds >= CAP / 60).sum()}/{len(FINAL)}')
