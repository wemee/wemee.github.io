"""坦克攻堡的 PyTorch 版規則，一次跑幾千局。必須和 src/lib/games/tanks/TankCore.ts 一模一樣，用 parity.py 核對。

場地外面多包一圈鋼牆（21×21 變 23×23），格子用一個整數表示，走一步就是加減一個數。
只支援兩隊。一次 step() 是一個「決定」＝2 拍；所有局的拍數同奇同偶，砲彈才能一起飛。
"""

import torch

N, W = 21, 23
CELLS = W * W
EMPTY, BRICK, STEEL, GRASS, BASE = range(5)
MOVE, TURN, RELOAD, RELOAD_FAST, BRICK_HP, SIGHT, REVEAL = 4, 2, 20, 10, 2, 2, 20
FAST_AT, BOMB_AT, END_AT, BOMB_WARN, BOMB_SLOW, BOMB_QUICK = 1800, 2400, 3600, 30, 36, 7
SPAWNS = (3, 6, 14, 17)
AMMO, STRIKES = 5, 5
"""一台坦克同時最多 5 發在飛；轟炸最多 5 組紅圈"""


def cell(x, y):
    return (y + 1) * W + x + 1


HOME = (cell(10, 20), cell(10, 0))
# 主堡幾發、打不打得壞。和 rules.ts 的 LAWS 相同；兩側鋼牆（gate）做在地圖裡
LAWS = {'first': (6, True), 'thick': (15, True), 'gate': (6, True), 'hunt': (6, False)}
SNAP = ('tick', 'cells', 'hp', 'base', 'p', 'f', 'dir', 'move', 'turn', 'reload', 'reveal', 'alive', 'sp', 'sd', 'son', 'kp', 'kl')


class Tanks:
    def __init__(self, games, maps, device, seed=0, law='first'):
        """maps：[張數, 23×23] 的地圖，用網頁的產生器做好（record.ts）"""
        self.games, self.device = games, device
        self.full, self.siege = LAWS[law]
        self.rng = torch.Generator(device).manual_seed(seed)
        self.maps = maps.to(device)
        self.delta = torch.tensor([-W, 1, W, -1], device=device)
        self.owner = torch.arange(8, device=device).repeat_interleave(AMMO)
        self.side = torch.arange(8, device=device) // 4
        self.other = ~torch.eye(8, dtype=torch.bool, device=device)
        self.around = torch.tensor([dy * W + dx for dy in (-1, 0, 1) for dx in (-1, 0, 1)], device=device)
        self.home = torch.tensor(HOME, device=device)
        safe = [c for x, y in ((10, 20), (9, 20), (11, 20), (9, 19), (10, 19), (11, 19)) for c in (cell(x, y), cell(x, 20 - y))]
        self.safe = torch.zeros(CELLS, dtype=torch.bool, device=device)
        self.safe[safe] = True
        self.spawn = torch.tensor([cell(x, 20) for x in SPAWNS] + [cell(x, 0) for x in SPAWNS], device=device)
        self.face = torch.tensor([0] * 4 + [2] * 4, device=device)

        def zeros(*size, dtype=torch.long):
            return torch.zeros(games, *size, dtype=dtype, device=device)
        self.tick, self.next_bomb, self.ring_k = zeros(), zeros(), zeros()
        self.cells, self.hp = zeros(CELLS, dtype=torch.uint8), zeros(CELLS, dtype=torch.uint8)
        self.base = zeros(2)
        for k in ('p', 'f', 'dir', 'move', 'turn', 'reload', 'reveal', 'ring'):
            setattr(self, k, zeros(8))
        self.alive = zeros(8, dtype=torch.bool)
        self.sp, self.sd, self.son = zeros(8 * AMMO), zeros(8 * AMMO), zeros(8 * AMMO, dtype=torch.bool)
        self.kp, self.kl = zeros(STRIKES), zeros(STRIKES)
        self.reset(torch.ones(games, dtype=torch.bool, device=device))

    def reset(self, which, maps=None):
        if maps is None:
            maps = self.maps[torch.randint(len(self.maps), (self.games,), generator=self.rng, device=self.device)]
        one = which[:, None]
        self.cells = torch.where(one, maps, self.cells)
        self.hp = torch.where(one, (maps == BRICK).to(torch.uint8) * BRICK_HP, self.hp)
        self.tick = torch.where(which, 0, self.tick)
        self.next_bomb = torch.where(which, BOMB_AT, self.next_bomb)
        self.ring_k = torch.where(which, 0, self.ring_k)
        self.base = torch.where(one, self.full, self.base)
        self.p = torch.where(one, self.spawn, self.p)
        self.f = torch.where(one, self.spawn, self.f)
        self.dir = torch.where(one, self.face, self.dir)
        for k in ('move', 'turn', 'reload', 'reveal', 'ring', 'kl'):
            setattr(self, k, torch.where(one, 0, getattr(self, k)))
        self.alive = self.alive | one
        self.son = self.son & ~one

    def body(self):
        return torch.where(self.move * 2 > MOVE, self.f, self.p)

    def snap(self):
        """這一刻的完整狀態，存成小整數"""
        small = {'tick': torch.int16, 'p': torch.int16, 'f': torch.int16, 'sp': torch.int16, 'kp': torch.int16, 'son': torch.bool, 'alive': torch.bool}
        return {k: getattr(self, k).to(small.get(k, torch.uint8)) for k in SNAP}

    def step(self, act):
        """act：[局, 8]，場上方向的動作編碼。回傳 (結束沒, 第 0 隊的輸贏, [局, 2] 這次各隊掉幾台, 各隊主堡掉幾血)"""
        over = torch.zeros(self.games, dtype=torch.bool, device=self.device)
        result = torch.zeros(self.games, device=self.device)
        alive, base = self.count(), self.base
        lost = hurt = None
        for flying in (False, True):
            done, won = self.beat(act, flying)
            now, hp = self.count(), self.base
            # 前一拍就結束的局，這一拍不算
            keep = over[:, None]
            lost = alive - now if lost is None else torch.where(keep, lost, alive - now)
            hurt = base - hp if hurt is None else torch.where(keep, hurt, base - hp)
            result = torch.where(over, result, won)
            over = over | done
        return over, result, lost, hurt

    def count(self):
        return self.alive.view(-1, 2, 4).sum(2)

    def beat(self, act, flying, bombs=None):
        self.tick = self.tick + 1
        # 冷卻
        self.reload, self.turn, self.reveal, self.move = ((v - 1).clamp(min=0) for v in (self.reload, self.turn, self.reveal, self.move))
        self.f = torch.where(self.move == 0, self.p, self.f)
        self.drive((act >> 1) - 1)
        self.fire((act & 1).bool())
        self.hit_tanks()
        if flying:
            self.fly()
        self.bombard(bombs)
        return self.judge()

    def drive(self, want):
        can = self.alive & (self.move == 0) & (self.turn == 0) & (want >= 0)
        turning = can & (want != self.dir)
        to = self.p + self.delta[self.dir]
        ground = self.cells.gather(1, to)
        go = can & ~turning & ((ground == EMPTY) | (ground == GRASS))
        taken = ((to[:, :, None] == self.p[:, None]) | (to[:, :, None] == self.f[:, None])) & self.alive[:, None]
        go = go & ~taken.any(2)
        rival = (to[:, :, None] == to[:, None]) & go[:, None] & self.other
        go = go & ~rival.any(2)
        self.dir = torch.where(turning, want, self.dir)
        self.turn = torch.where(turning, TURN, self.turn)
        self.p = torch.where(go, to, self.p)
        self.move = torch.where(go, MOVE, self.move)

    def fire(self, pull):
        can = self.alive & (self.reload == 0) & pull
        put = (can[:, :, None] & (self.ring[:, :, None] == torch.arange(AMMO, device=self.device))).flatten(1)
        self.sp = torch.where(put, self.body().repeat_interleave(AMMO, 1), self.sp)
        self.sd = torch.where(put, self.dir.repeat_interleave(AMMO, 1), self.sd)
        self.son = self.son | put
        self.ring = (self.ring + can) % AMMO
        self.reload = torch.where(can, torch.where(self.tick >= FAST_AT, RELOAD_FAST, RELOAD)[:, None], self.reload)
        self.reveal = torch.where(can, REVEAL, self.reveal)

    def hit_tanks(self):
        me = torch.arange(8, device=self.device)[:, None]
        hit = self.son[:, None] & self.alive[:, :, None] & (self.sp[:, None] == self.body()[:, :, None]) & (self.owner != me)
        foe = hit & (self.owner // 4 != me // 4)
        self.son = self.son & ~hit.any(1)
        self.alive = self.alive & ~foe.any(2)

    def fly(self):
        half = 4 * AMMO

        def clash(match):
            hit = match & self.son[:, :half, None] & self.son[:, None, half:]
            self.son = self.son & ~torch.cat([hit.any(2), hit.any(1)], 1)

        to = self.sp + self.delta[self.sd]
        # 迎面對射、剛好交換位置的
        clash((to[:, :half, None] == self.sp[:, None, half:]) & (self.sd[:, :half, None] == (self.sd[:, None, half:] + 2) % 4))
        self.sp = torch.where(self.son, to, self.sp)
        ground = self.cells.gather(1, self.sp)
        stop = self.son & (ground != EMPTY) & (ground != GRASS)
        hits = torch.zeros_like(self.hp).scatter_add_(1, self.sp, (stop & (ground == BRICK)).to(torch.uint8))
        self.hp = torch.where(hits >= self.hp, 0, self.hp - hits)
        self.cells = torch.where((self.cells == BRICK) & (self.hp == 0), EMPTY, self.cells)
        siege = stop & (ground == BASE) & self.siege
        at0 = siege & (self.sp == HOME[0])
        at1 = siege & (self.sp == HOME[1])
        self.base = (self.base - torch.stack([at0[:, half:].sum(1), at1[:, :half].sum(1)], 1)).clamp(min=0)
        self.son = self.son & ~stop
        self.hit_tanks()
        clash(self.sp[:, :half, None] == self.sp[:, None, half:])

    def bombard(self, bombs):
        due = self.tick >= self.next_bomb
        t = (self.tick - BOMB_AT).double() / (END_AT - BOMB_AT)
        gap = (BOMB_SLOW + (BOMB_QUICK - BOMB_SLOW) * t + 0.5).floor().long()
        self.next_bomb = torch.where(due, self.tick + gap, self.next_bomb)
        if bombs is None:
            xy = torch.randint(N, (2, self.games), generator=self.rng, device=self.device)
            bombs = cell(xy[0], xy[1])
        put = due[:, None] & (self.ring_k[:, None] == torch.arange(STRIKES, device=self.device))
        self.ring_k = (self.ring_k + due) % STRIKES
        self.kp = torch.where(put, bombs[:, None], self.kp)
        before = torch.where(put, BOMB_WARN, self.kl)
        self.kl = (before - 1).clamp(min=0)
        landed = (before == 1).repeat(1, 2)
        spot = torch.cat([self.kp, mirror(self.kp)], 1)
        struck = (spot[:, :, None] + self.around).flatten(1)
        struck = torch.where(landed.repeat_interleave(9, 1), struck, 0)
        blast = torch.zeros(self.games, CELLS, dtype=torch.bool, device=self.device).scatter_(1, struck, True)
        clear = blast & ~self.safe & (self.cells != STEEL)
        self.cells = torch.where(clear, EMPTY, self.cells)
        self.hp = torch.where(clear, 0, self.hp)
        # 坦克一定在場內，不會踩到拿來放「沒有落彈」的 0 號格
        self.alive = self.alive & ~blast.gather(1, self.body())

    def judge(self):
        alive = self.count()
        fallen = (self.base == 0) | (alive == 0)
        score = self.base * 100 + alive
        ahead = (score[:, 0] - score[:, 1]).sign().float()
        single = fallen[:, 0] ^ fallen[:, 1]
        over = fallen.any(1) | (self.tick >= END_AT)
        result = torch.where(single, fallen[:, 1].float() - fallen[:, 0].float(), ahead) * over
        return over, result


def mirror(p):
    """上下翻；另一隊看出去的樣子"""
    return (W - 1 - p // W) * W + p % W


def turn_dir(d):
    return torch.where(d % 2 == 0, 2 - d, d)


def to_world(act, team):
    """自己角度的動作 → 場上的動作。act：[列, 4]，team：[列]"""
    d = (act >> 1) - 1
    flipped = (turn_dir(d) + 1) * 2 + (act & 1)
    return torch.where((team[:, None] == 1) & (d >= 0), flipped, act)
