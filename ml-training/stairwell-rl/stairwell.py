"""新版下樓梯的規則，PyTorch 向量化版：一次跑幾千局，全部留在 GPU 上。

照著 src/lib/games/stairs/building.ts 和 StairwellCore.ts 寫的。那兩個檔改了規則，這裡要跟著改，
再跑 parity.py 確認兩邊每一步都一樣。變數名稱與先後順序刻意和 TypeScript 版一致，方便對照。
"""

import math

import torch

# ── building.ts ──
SHAFT, GAP, ROOF_Y, STOREY, HELL = 400, 84, 210, 252, 23
BODY, GLASS, CAM_START = 42, 28, 210 - 330
STEP, BED, BOX, CACTUS, TREADMILL, LIFT = range(6)
DEBUTS = [(BOX, 4), (BED, 7), (CACTUS, 10), (TREADMILL, 14), (LIFT, 18)]
LIFT_STEPS, LIFT_TRAVEL, MAX_REACH = 260, 90, 58
OPEN_AT, OPEN_HOLD = 26, 66
STOMP_WARN, STOMP_DROP, STOMP_HOLD, STOMP_RISE = 66, 7, 26, 100

# ── StairwellCore.ts ──
FIELD, MAX_HP, HALF, FOOT = 600, 10, 13, 9
RUN, ACCEL, GRAVITY, MAX_FALL = 4.3, 0.85, 0.42, 11
BED_JUMP, BELT, BOX_STEPS, SAFE_STEPS, CLOSE = 8.6, 1.7, 24, 55, 40
HURT_GLASS, HURT_CACTUS, HURT_FALL = 4, 3, 5
SCROLL_START, SCROLL_GROWTH, SCROLL_MAX, AWNING_JUMP = 1.22, 1.105, 4.2, 17

# ── 訓練用 ──
CAP = 60 * 180
"""一局最多幾步（3 分鐘）"""
ROWS = 440
"""一棟樓準備幾排。3 分鐘時畫面最下面約是第 416 排，再加上往下看的 5 排"""
STOMPS = 48
REPEAT = 4
"""每幾步決定一次方向（一秒 60 步，所以一秒決定 15 次）"""
LOOK = 5
"""往下看幾排"""


def make_rng(seed: int):
    """kit/rng.ts 的 mulberry32，同一個種子跑出同一串"""
    state = seed & 0xFFFFFFFF

    def following() -> float:
        nonlocal state
        state = (state + 0x6D2B79F5) & 0xFFFFFFFF
        t = state
        t = ((t ^ (t >> 15)) * (t | 1)) & 0xFFFFFFFF
        t ^= (t + (((t ^ (t >> 7)) * (t | 61)) & 0xFFFFFFFF)) & 0xFFFFFFFF
        return ((t ^ (t >> 14)) & 0xFFFFFFFF) / 4294967296

    return following


def js_round(x: float) -> int:
    return math.floor(x + 0.5)


def build_rows(seed: int, rows: int = ROWS):
    """一棟樓的踏板：每排 1～2 塊，每塊 (kind, x, width, dir)"""
    rng = make_rng(seed)
    between = lambda a, b: a + rng() * (b - a)
    out = [[(STEP, -40, 270, 1)]]

    def pick_kind(row, before):
        for kind, first in DEBUTS:
            if first == row:
                return kind
        opened = [kind for kind, first in DEBUTS if row > first]
        if not opened or rng() < max(0.42, 0.72 - row * 0.005):
            return STEP
        kind = opened[math.floor(rng() * len(opened))]
        if kind == before and kind != TREADMILL:
            return STEP
        if kind == CACTUS and any(r[0][0] == CACTUS for r in out[-3:]):
            return STEP
        return kind

    def make(kind, x, width):
        room = LIFT_TRAVEL / 2 if kind == LIFT else 0
        return (kind, min(max(x, 6 + room), SHAFT - 6 - room - width), width, 1 if rng() < 0.5 else -1)

    for row in range(1, rows):
        above_kind, above_x, above_width, _ = out[row - 1][0]
        kind = pick_kind(row, above_kind)
        tight = min(row / 70, 1)
        width = 104 if kind == LIFT else js_round(between(96 - 24 * tight, 128 - 34 * tight))
        lo = max(above_x - MAX_REACH - width, 6)
        hi = min(above_x + above_width + MAX_REACH, SHAFT - 6 - width)
        if row == 1:
            out.append([make(STEP, between(234, 246), 118)])
            continue
        x = between(lo, hi)
        if min(x + width, above_x + above_width) - max(x, above_x) > above_width * 0.6:
            x = between(lo, hi)
        boards = [make(kind, x, width)]
        if row > 2 and rng() < 0.34:
            _, main_x, main_width, _ = boards[0]
            w = js_round(between(70, 96))
            left, right = main_x - 60 - w, main_x + main_width + 60
            fits = [side for side, ok in (('left', left > 6), ('right', right + w < SHAFT - 6)) if ok]
            if kind != LIFT and fits:
                at = between(6, left) if fits[math.floor(rng() * len(fits))] == 'left' else between(right, SHAFT - 6 - w)
                other = CACTUS if rng() < 0.45 and row > 10 else pick_kind(row + 0.5, CACTUS)
                if other != LIFT:
                    boards.append(make(other, at, w))
        out.append(boards)
    return out


def build_stomps(seed: int, count: int = STOMPS):
    """每次跺腳 (at, depth, hold)"""
    rng = make_rng(seed ^ 0x9E3779B9)
    between = lambda a, b: a + rng() * (b - a)
    out = [(OPEN_AT, ROOF_Y - BODY - GLASS - CAM_START - js_round(between(17, 29)), OPEN_HOLD)]
    for k in range(1, count):
        rest = between(8.5, 13) * max(0.55, 1.05 - k * 0.05) * 60
        out.append((600 if k == 1 else js_round(out[-1][0] + rest), min(118 + (k - 1) * 8, 150), STOMP_HOLD))
    return out


def scroll_table(steps: int):
    """鏡頭只看時間，和門牌、玩家都無關，所以先算成一張表"""
    cam, out = float(CAM_START), [float(CAM_START)]
    for t in range(1, steps + 1):
        deep = max(0, (cam - CAM_START) / GAP)
        cam += min(SCROLL_START * SCROLL_GROWTH ** (deep / 10), SCROLL_MAX) * min(max((t - OPEN_AT - OPEN_HOLD) / 90, 0), 1)
        out.append(cam)
    return out


def _generate(seed):
    kind, x, width, turn = [], [], [], []
    for boards in build_rows(seed):
        for i in range(2):
            k, bx, w, d = boards[i] if i < len(boards) else (-1, 0, 0, 1)
            kind.append(k), x.append(bx), width.append(w), turn.append(d)
    return kind, x, width, turn, build_stomps(seed)


class Buildings:
    """很多棟樓攤平成表格。踏板編號 = 棟 * ROWS * 2 + 排 * 2 + 第幾塊"""

    def __init__(self, seeds, device):
        made = [_generate(int(seed)) for seed in seeds]
        self.count = len(made)
        self.kind = torch.tensor([m[0] for m in made], device=device).view(-1)
        self.x = torch.tensor([m[1] for m in made], dtype=torch.float64, device=device).view(-1)
        self.width = torch.tensor([m[2] for m in made], dtype=torch.float64, device=device).view(-1)
        self.turn = torch.tensor([m[3] for m in made], dtype=torch.float64, device=device).view(-1)
        stomps = torch.tensor([m[4] for m in made], dtype=torch.float64, device=device)
        self.stomp_at, self.stomp_depth, self.stomp_hold = (stomps[..., i].contiguous() for i in range(3))
        self.stomp_end = self.stomp_at + STOMP_DROP + self.stomp_hold + STOMP_RISE


class Stairwell:
    """n 局同時進行。advance() 走一步，step() 走 REPEAT 步並回報獎勵。

    位置用 float64：跑到第 400 排時 y 有三萬多，float32 只剩千分之幾的精度，會和網頁版慢慢走偏。
    """

    def __init__(self, buildings: Buildings, n: int, device, cheat=False):
        self.b, self.n, self.device, self.cheat = buildings, n, device, cheat
        self.cams = torch.tensor(scroll_table(CAP + REPEAT), dtype=torch.float64, device=device)
        real = lambda: torch.zeros(n, dtype=torch.float64, device=device)
        whole = lambda: torch.zeros(n, dtype=torch.long, device=device)
        self.x, self.y, self.vx, self.vy, self.nearest = real(), real(), real(), real(), real()
        self.hp, self.safe, self.box, self.deepest, self.t, self.home, self.beat = (whole() for _ in range(7))
        self.on, self.last = whole() - 1, whole() - 1
        """踏板編號（排 * 2 + 第幾塊），-1 是沒有"""
        self.gone = torch.full((n, 7), -1, dtype=torch.long, device=device)
        self.dead = torch.zeros(n, dtype=torch.bool, device=device)
        self.everyone = torch.arange(n, device=device)
        self.obs_size = self.observe().shape[1]

    # ── 踏板與跺腳 ──

    def at(self, board):
        """踏板編號 → 表格裡的位置（-1 會指到第 0 塊，呼叫的人自己遮掉）"""
        return self.home * (ROWS * 2) + board.clamp(min=0)

    def swing(self, row, turn, t):
        """車位這一步偏移多少"""
        p = ((t + row * 37) % LIFT_STEPS).double()
        half = LIFT_STEPS / 2
        wave = torch.where(p < half, p / half, 2 - p / half)
        return turn * (wave * wave * (3 - 2 * wave) - 0.5) * LIFT_TRAVEL

    def left(self, cell, row, t):
        """boardX()：第 t 步時踏板的左緣"""
        x = self.b.x[cell]
        return torch.where(self.b.kind[cell] == LIFT, x + self.swing(row, self.b.turn[cell], t), x)

    def stomp(self):
        at = self.b.stomp_at[self.home, self.beat]
        return at, self.b.stomp_depth[self.home, self.beat], self.b.stomp_hold[self.home, self.beat]

    def sag(self):
        at, depth, hold = self.stomp()
        p = self.t - at
        back = (p - STOMP_DROP - hold) / STOMP_RISE
        out = depth * (1 - back * back * (3 - 2 * back))
        out = torch.where(p < STOMP_DROP + hold, depth, out)
        out = torch.where(p < STOMP_DROP, depth * (p / STOMP_DROP) ** 2, out)
        return torch.where(p <= 0, 0.0, out)

    def rumble(self):
        at, _, _ = self.stomp()
        warn = at.clamp(max=STOMP_WARN)
        shaking = (self.t < at) & (self.t > at - warn)
        return torch.where(shaking, 1 - (at - self.t) / warn, 0.0)

    # ── 一步 ──

    def _push_gone(self, who, board):
        self.gone = torch.where(who[:, None], torch.cat([self.gone[:, 1:], board[:, None]], 1), self.gone)

    def _hurt(self, who, damage):
        self.hp = torch.where(who, (self.hp - damage).clamp(min=0), self.hp)
        self.safe = torch.where(who, SAFE_STEPS, self.safe)
        self.dead = self.dead | (who & (self.hp == 0))

    def advance(self, go):
        """advance()：每一局往前一步。go 是 -1／0／1。已經出局的不動"""
        live = ~self.dead
        self.t = self.t + live
        self.beat = self.beat + (live & (self.t >= self.b.stomp_end[self.home, self.beat]))
        cam = self.cams[self.t]
        self.safe = torch.where(live, (self.safe - 1).clamp(min=0), self.safe)

        # ── 左右 ──
        vx = self.vx + (go * RUN - self.vx).clamp(-ACCEL, ACCEL)
        x = self.x + vx
        standing = self.on >= 0
        cell, row = self.at(self.on), self.on.clamp(min=0) // 2
        kind, turn = self.b.kind[cell], self.b.turn[cell]
        x = torch.where(standing & (kind == TREADMILL), x + turn * BELT, x)
        carried = self.swing(row, turn, self.t)
        x = torch.where(standing & (kind == LIFT), x + (carried - self.swing(row, turn, self.t - 1)), x)
        wall = (x < HALF) | (x > SHAFT - HALF)
        self.x = torch.where(live, x.clamp(HALF, SHAFT - HALF), self.x)
        self.vx = torch.where(live, torch.where(wall, 0.0, vx), self.vx)

        # ── 上下 ──
        on_box = live & standing & (kind == BOX)
        self.box = self.box - on_box.long()
        crushed = on_box & (self.box <= 0)
        edge = torch.where(kind == LIFT, self.b.x[cell] + carried, self.b.x[cell])
        held = (self.x > edge - FOOT) & (self.x < edge + self.b.width[cell] + FOOT)
        self._push_gone(crushed, self.on)
        self.on = torch.where(crushed | (live & standing & ~held), -1, self.on)

        airborne = live & (self.on < 0)
        before = self.y
        self.vy = torch.where(airborne, (self.vy + GRAVITY).clamp(max=MAX_FALL), self.vy)
        self.y = torch.where(airborne, self.y + self.vy, self.y)
        # 最快一步掉 11，排距 84，所以一步最多跨過一排，不用掃
        n = torch.floor((self.y - ROOF_Y) / GAP)
        crossed = airborne & (self.vy > 0) & (n >= 0) & (n >= torch.ceil((before - ROOF_Y) / GAP - 1e-9))
        n = n.long().clamp(0, ROWS - 1)
        hit = torch.full_like(self.on, -1)
        for i in (1, 0):
            board = n * 2 + i
            cell = self.at(board)
            edge = self.left(cell, n, self.t)
            held = (self.x > edge - FOOT) & (self.x < edge + self.b.width[cell] + FOOT)
            solid = (self.b.kind[cell] >= 0) & ~(self.gone == board[:, None]).any(1)
            hit = torch.where(crossed & held & solid, board, hit)
        self._land(hit >= 0, hit, n)

        # ── 天花板 ──
        live = live & ~self.dead
        gap = self.y - BODY - (cam + GLASS + self.sag())
        pressed = live & (gap < 0)
        self._push_gone(pressed & (self.last >= 0) & ~(self.gone == self.last[:, None]).any(1), self.last)
        self.on = torch.where(pressed, -1, self.on)
        self.vy = torch.where(pressed, self.vy.clamp(min=2.5), self.vy)
        near = live & ~pressed & (self.safe == 0)
        self.nearest = torch.where(pressed, math.inf, torch.where(near, torch.minimum(self.nearest, gap), self.nearest))
        self._hurt(pressed & (self.safe == 0), HURT_GLASS)

        # ── 掉出畫面 ──
        live = live & ~self.dead
        out = live & (self.y > cam + FIELD + 14) & (self.vy > 0)
        caught = out & (self.hp > HURT_FALL)
        self._hurt(caught, HURT_FALL)
        self.y = torch.where(caught, cam + FIELD + 14, self.y)
        self.vy = torch.where(caught, -float(AWNING_JUMP), self.vy)
        self.on = torch.where(caught, -1, self.on)
        self.nearest = torch.where(caught, math.inf, self.nearest)
        lost = out & ~caught
        self.hp = torch.where(lost, 0, self.hp)
        self.dead = self.dead | lost
        # gone.length > 6 時丟掉最舊的：最舊的永遠在第 0 格
        self.gone[:, 0] = -1

    def _land(self, who, board, row):
        kind = self.b.kind[self.at(board)]
        fresh = who & (row > self.deepest)
        close = fresh & (self.nearest < CLOSE)
        storey = lambda r: (ROOF_Y + r * GAP) // STOREY
        arrived = fresh & (storey(self.deepest) < HELL) & (storey(row) >= HELL)
        self.y = torch.where(who, (ROOF_Y + row * GAP).double(), self.y)
        self.last = torch.where(who, board, self.last)
        self.deepest = torch.where(fresh, row, self.deepest)
        self.hp = (self.hp + (fresh & (kind != CACTUS)).long() + close.long()).clamp(max=MAX_HP)
        self.hp = torch.where(arrived, MAX_HP, self.hp)
        self.nearest = torch.where(who, math.inf, self.nearest)
        self._hurt(who & (kind == CACTUS) & (self.safe == 0), HURT_CACTUS)
        bed = kind == BED
        # 兩邊都給數字的話 torch.where 會變成 float32，8.6 就不準了，所以用乘的
        self.vy = torch.where(who, bed.double() * -BED_JUMP, self.vy)
        self.on = torch.where(who & ~bed, board, self.on)
        self.box = torch.where(who & ~bed, BOX_STEPS, self.box)

    # ── 開局 ──

    def reset(self, who, deep=0.0):
        """who 是要重開的那幾局。deep 是從半路開始的比例，其他的從頂樓開始"""
        m = int(who.sum())
        if m == 0:
            return
        rand = lambda: torch.rand(m, device=self.device, dtype=torch.float64)
        home = torch.randint(self.b.count, (m,), device=self.device)
        # 從半路開始：先抽時間，鏡頭位置就定了，再把人放在畫面中段的某一排上面一點點，讓他自己落地
        t = (rand() * (CAP - 1800)).long()
        row = torch.floor((self.cams[t] + 140 + rand() * 300 - ROOF_Y) / GAP).long()
        midway = (rand() < deep) & (row > 2) & (t > 200)
        t = torch.where(midway, t, 0)
        cell = home * (ROWS * 2) + row.clamp(min=0) * 2
        self.home[who], self.t[who] = home, t
        self.beat[who] = (self.b.stomp_end[home] <= t[:, None]).sum(1)
        edge = self.left_of(cell, row, t)
        self.x[who] = torch.where(midway, edge + self.b.width[cell] * rand(), 30 + rand() * 150)
        self.y[who] = torch.where(midway, ROOF_Y + row * GAP - 8, ROOF_Y).double()
        self.vx[who] = 0.0
        self.vy[who] = 0.0
        self.on[who] = torch.where(midway, -1, 0)
        self.last[who] = torch.where(midway, -1, 0)
        self.deepest[who] = torch.where(midway, row - 1, 0)
        self.hp[who] = torch.where(midway, torch.randint(4, MAX_HP + 1, (m,), device=self.device), MAX_HP)
        self.safe[who], self.box[who] = 0, 0
        self.nearest[who] = math.inf
        self.gone[who] = -1
        self.dead[who] = False

    def left_of(self, cell, row, t):
        x = self.b.x[cell]
        return torch.where(self.b.kind[cell] == LIFT, x + self.swing(row, self.b.turn[cell], t), x).clamp(HALF, SHAFT - HALF)

    def start(self, home, x=96.0):
        """全部從頂樓開始，指定門牌（驗收與比對用）"""
        self.reset(torch.ones(self.n, dtype=torch.bool, device=self.device))
        self.home = home.to(self.device)
        self.x = torch.full_like(self.x, x)

    # ── AI 看到的東西 ──

    def observe(self):
        """只放畫面上看得到的：自己、玻璃、跺腳預警，還有腳邊這一排與往下 LOOK 排的踏板"""
        cam = self.cams[self.t]
        speed = self.cams[self.t + 1] - cam
        sag = self.sag()
        standing = self.on >= 0
        cell = self.at(self.on)
        on_box = standing & (self.b.kind[cell] == BOX)
        here = torch.floor((self.y - ROOF_Y) / GAP + 1e-9)
        """腳所在的那一排，下一個會踩到的是 here + 1"""
        gap = self.y - BODY - (cam + GLASS + sag)
        me = [
            self.x / 200 - 1,
            self.vx / RUN,
            self.vy / MAX_FALL,
            standing.double(),
            torch.where(on_box, self.box / BOX_STEPS, 0.0),
            self.hp / MAX_HP,
            self.safe / SAFE_STEPS,
            (ROOF_Y + (here + 1) * GAP - self.y) / GAP,
            (self.y - cam) / FIELD,
            gap / 300,
            sag / 150,
            self.rumble(),
            speed / SCROLL_MAX,
            (self.nearest < CLOSE).double(),
        ]
        if self.cheat:
            at, depth, _ = self.stomp()
            me += [(at - self.t) / 600, depth / 150]
        rows = here.long()[:, None] + torch.arange(LOOK + 1, device=self.device)
        rows = rows[:, :, None].expand(-1, -1, 2)
        board = (rows * 2 + torch.arange(2, device=self.device)).view(self.n, -1)
        rows = rows.reshape(self.n, -1)
        known = (rows >= 0) & (rows < ROWS)
        row = rows.clamp(0, ROWS - 1)
        cell = self.home[:, None] * (ROWS * 2) + row * 2 + board % 2
        kind, turn, width = self.b.kind[cell], self.b.turn[cell], self.b.width[cell]
        lift = kind == LIFT
        t = self.t[:, None]
        now = self.swing(row, turn, t)
        left = torch.where(lift, self.b.x[cell] + now, self.b.x[cell])
        there = known & (kind >= 0) & ~(board[:, :, None] == self.gone[:, None, :]).any(2)
        if not self.cheat:
            there = there & (ROOF_Y + row * GAP < cam[:, None] + FIELD)
        x = self.x[:, None]
        boards = torch.stack([
            torch.ones_like(left),
            (left - x) / 200,
            (left + width - x) / 200,
            torch.where(lift, now - self.swing(row, turn, t - 1), 0.0),
            torch.where(kind == TREADMILL, turn, 0.0),
            (kind == BED).double(),
            (kind == BOX).double(),
            (kind == CACTUS).double(),
            lift.double(),
        ], 2) * there[:, :, None]
        return torch.cat([torch.stack(me, 1), boards.view(self.n, -1)], 1).float()

    # ── 給訓練用 ──

    def step(self, action):
        """action 0／1／2 是左／不動／右，維持 REPEAT 步。回傳獎勵、是否出局、是否時間到"""
        row, hp = self.deepest, self.hp
        for _ in range(REPEAT):
            self.advance(action - 1)
        reward = 0.2 * (self.deepest - row) + 0.1 * (self.hp - hp) - 2.0 * self.dead
        return reward.float(), self.dead.clone(), ~self.dead & (self.t >= CAP)
