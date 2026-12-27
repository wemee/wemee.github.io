"""陪練的電腦。Rule 是網頁 bots.ts「會打的」的簡化版（思路相同、細節不同），只在訓練時當對手與隊友；驗收用網頁的原版。"""

import torch

from eyes import FAR
from tanks import BASE, BOMB_AT, BRICK, CELLS, EMPTY, GRASS, STEEL, W, cell

RELAX, REPLAN = 40, 4
SIEGE = 7


class Wander:
    """亂動的"""

    def __init__(self, rows, device):
        self.dir = torch.zeros(rows, 4, dtype=torch.long, device=device)
        self.left = torch.zeros(rows, 4, dtype=torch.long, device=device)

    def act(self, new=None):
        pick = torch.where(torch.rand_like(self.dir, dtype=torch.float) < 0.15, 0, torch.randint_like(self.dir, 1, 5))
        self.dir = torch.where(self.left <= 0, pick, self.dir)
        self.left = torch.where(self.left <= 0, torch.randint_like(self.left, 2, 13), self.left) - 1
        return self.dir * 2 + (torch.rand_like(self.dir, dtype=torch.float) < 0.12)


class Rule:
    def __init__(self, rows, device):
        self.rows, self.device, self.turns = rows, device, 0
        self.delta = torch.tensor([-W, 1, W, -1], device=device)

        def full(*size, value=0):
            return torch.full((rows, 4, *size), value, device=device)
        self.count, self.wait = full(3), full(3, value=6)
        """紅圈、砲彈、敵人各自：已經看到幾拍、幾拍後才反應得過來"""
        self.patience = 0.7 + 0.7 * torch.rand(rows, 4, device=device)
        self.noise = 1.6 * torch.rand(rows, 4, CELLS, device=device)
        self.field = torch.full((rows, 4, CELLS), 1e6, device=device)
        self.post, self.post_left = full(value=cell(10, 15)), full()
        self.still, self.last = full(), full()
        self.drift, self.drift_left = full(), full()
        xs, ys = torch.arange(CELLS, device=device) % W - 1, torch.arange(CELLS, device=device) // W - 1
        ahead = (ys >= 10) & (ys < 14) & ((xs - 10).abs() < 9)
        home = (ys >= 15) & (ys < 19) & ((xs - 10).abs() < 6)
        self.zone = torch.stack([home, ahead, ahead, home]).float()
        # 對方主堡在 (10, 0)，能從下、左、右三面打
        self.lanes = torch.tensor([[cell(10, k) for k in range(1, SIEGE + 1)], [cell(10 - k, 0) for k in range(1, SIEGE + 1)],
                                   [cell(10 + k, 0) for k in range(1, SIEGE + 1)]], device=device)

    def ready(self, which, threat):
        """看到之後要等反應時間；一離開視線就重算"""
        n = torch.where(threat, self.count[:, :, which] + 2, 0)
        self.count[:, :, which] = n
        lapse = torch.rand_like(n, dtype=torch.float) < 0.15
        fresh = torch.randint_like(n, 5, 10) + lapse * torch.randint_like(n, 6, 15)
        self.wait[:, :, which] = torch.where(threat, self.wait[:, :, which], fresh)
        return threat & (n >= self.wait[:, :, which])

    def act(self, c, board, detail, new):
        """new：剛開新局的列"""
        n, dev = self.rows, self.device
        fresh = new[:, None]
        self.patience = torch.where(fresh, 0.7 + 0.7 * torch.rand(n, 4, device=dev), self.patience)
        for k in ('post_left', 'still', 'drift_left'):
            setattr(self, k, torch.where(fresh, 0, getattr(self, k)))
        p, d = c['p'][:, :4], c['dir'][:, :4]
        idle, loaded = c['move'][:, :4] == 0, c['reload'][:, :4]
        ground, wall_hp = c['cells'], c['hp']
        danger = board[:, 19].flatten(1) > 0
        near = p[:, :, None] + self.delta
        flat = near.flatten(1)
        next_ground = ground.gather(1, flat).view(n, 4, 4)
        on = c['alive'][:, None, None]
        others = torch.ones(4, 8, dtype=torch.bool, device=dev)
        others[:, :4] = ~torch.eye(4, dtype=torch.bool, device=dev)
        blocked = (((near[..., None] == c['p'][:, None, None]) | (near[..., None] == c['f'][:, None, None])) & on & others[None, :, None]).any(3)
        is_open = (next_ground == EMPTY) | (next_ground == GRASS)
        free = is_open & ~blocked
        next_danger = danger.gather(1, flat).view(n, 4, 4)
        roll = torch.rand(n, 4, 4, device=dev)

        def turn(dir, fire=True):
            """還沒對準就轉過去；對準了就開砲"""
            same = d == dir
            return torch.where(same, int(fire), (dir + 1) * 2)

        # 5. 往目標走
        seconds = c['tick'][:, None] / 20 / self.patience
        push = torch.tensor([95., 25., 55., 1e9], device=dev)
        alone = c['alive'][:, :4].sum(1, keepdim=True) == 1
        attack = (seconds > push) | (c['tick'][:, None] >= BOMB_AT) | alone
        if self.turns % REPLAN == 0:
            self.plan(c, attack)
        self.turns += 1
        self.post_left = self.post_left - 1
        cost = self.field.gather(2, near) + 6 * blocked + 1e7 * next_danger
        best, go = cost.min(2)
        better = best < self.field.gather(2, p[:, :, None]).squeeze(2)
        go_ground = next_ground.gather(2, go[:, :, None]).squeeze(2)
        jam = blocked.gather(2, go[:, :, None]).squeeze(2)
        act = torch.where(go_ground == BRICK, turn(go), torch.where(jam, torch.where(roll[..., 0] < 0.15, torch.randint(1, 5, (n, 4), device=dev) * 2, 0), (go + 1) * 2))
        act = torch.where(better, act, 0)
        # 太久沒動也沒開砲：隨便晃一下
        self.still = torch.where((p == self.last) & (loaded == 0), self.still + 2, 0)
        self.last = p
        stuck = self.still > 70
        self.drift = torch.where(stuck, (roll * free).argmax(2), self.drift)
        self.drift_left = torch.where(stuck, 7, self.drift_left - 1)
        self.still = torch.where(stuck, 0, self.still)
        drift_ok = free.gather(2, self.drift[:, :, None]).squeeze(2)
        act = torch.where(self.drift_left > 0, torch.where(drift_ok, (self.drift + 1) * 2, 0), act)
        act = torch.where(idle, act, 0)

        # 4. 打得到對方主堡
        def gap(v):
            return torch.where(v > 0, 1 / v.clamp(min=1e-6), 99.0)
        pal = gap(detail['pal'])
        base = gap(detail['base_gap'])
        siege = (base <= SIEGE + 0.5) & (pal > base)
        act = torch.where(siege.any(2) & attack & idle, turn(siege.float().argmax(2)), act)

        # 3. 敵人在直線上；還在裝填就別站在對方砲口上
        foe = gap(detail['foe'])
        foe = torch.where((foe <= 11.5) & (pal > foe), foe, 99.0)
        close, aim = foe.min(2)
        seen = self.ready(2, close < 99)
        side = torch.stack([(aim + 1) % 4, (aim + 3) % 4], 2)

        def dodge(side):
            ok = free.gather(2, side)
            keep = side == d[:, :, None]
            choose = (ok * (1 + keep * 2 + roll[..., :2])).argmax(2, keepdim=True)
            return ok.any(2), side.gather(2, choose).squeeze(2)
        can, way = dodge(side)
        act = torch.where(seen & (loaded > 2) & idle & can, (way + 1) * 2, act)
        act = torch.where(seen & (loaded <= 2), turn(aim), act)

        # 2. 有砲彈飛過來：正對著就對轟抵銷，不然往旁邊閃
        shell = gap(detail['shell'])
        shell = torch.where(shell <= 9.5, shell, 99.0)
        close, back = shell.min(2)
        alert = self.ready(1, close < 99)
        can, way = dodge(torch.stack([(back + 1) % 4, (back + 3) % 4], 2))
        reply = torch.where((d == back) & (loaded == 0), 1, torch.where(can, (way + 1) * 2, turn(back)))
        act = torch.where(alert, reply, act)

        # 1. 站在紅圈裡：先跑再說
        run = self.ready(0, danger.gather(1, p))
        way = (free * (1 + 2 * ~next_danger + (d[:, :, None] == torch.arange(4, device=dev)) + 0.1 * roll)).argmax(2)
        return torch.where(run & free.any(2), (way + 1) * 2, act)

    def plan(self, c, attack):
        """每一格走到目標要多久（磚牆要先打掉，所以比較貴）"""
        n, dev = self.rows, self.device
        ground, hp = c['cells'], c['hp'].float()
        lane = ground[:, self.lanes]
        reach = (lane != STEEL).cumprod(2)
        price = torch.where(lane == BRICK, hp[:, self.lanes], 0).cumsum(2) * 3
        ok = (reach > 0) & ((lane == EMPTY) | (lane == GRASS))
        siege = torch.full((n, CELLS), 1e6, device=dev)
        siege[:, self.lanes.flatten()] = torch.where(ok, price, 1e6).flatten(1)

        spots = self.zone * ((ground == EMPTY) | (ground == GRASS))[:, None] + 1e-9
        pick = (torch.rand(n, 4, CELLS, device=dev) * spots).argmax(2)
        renew = self.post_left <= 0
        self.post = torch.where(renew, pick, self.post)
        self.post_left = torch.where(renew, torch.randint_like(self.post_left, 20, 51), self.post_left)
        # 有人闖進來就去攔（看不看得到這裡放寬，陪練而已）
        q = c['p'][:, 4:]
        far = ((q[:, None] % W - c['p'][:, :4, None] % W).abs() + (q[:, None] // W - c['p'][:, :4, None] // W).abs()).float()
        far = torch.where((c['alive'][:, 4:] & (q // W - 1 > 11))[:, None], far, 999.0)
        gap, who = far.min(2)
        goal = torch.where(gap < 999, q.gather(1, who), self.post)
        guard = torch.full((n, 4, CELLS), 1e6, device=dev).scatter_(2, goal[:, :, None], 0.0)
        field = torch.where(attack[:, :, None], siege[:, None], guard).view(n * 4, W, W)
        if self.turns % (REPLAN * 20) == 0:
            self.noise = 1.6 * torch.rand(n, 4, CELLS, device=dev)
        enter = 1 + self.noise + torch.where(ground == BRICK, hp * 4, 0)[:, None]
        enter = torch.where(((ground == STEEL) | (ground == BASE))[:, None], 1e6, enter).view(n * 4, W, W)
        inner = (slice(None), slice(1, -1), slice(1, -1))
        cost = enter[inner]
        start = field[inner]
        for _ in range(RELAX):
            out = field + enter
            best = torch.minimum(torch.minimum(out[:, :-2, 1:-1], out[:, 2:, 1:-1]), torch.minimum(out[:, 1:-1, :-2], out[:, 1:-1, 2:]))
            field = field.clone()
            field[inner] = torch.where(cost < 1e6, torch.minimum(torch.minimum(best, start), field[inner]), 1e6)
        self.field = field.view(n, 4, CELLS)


assert FAR == 20
