"""貪吃蛇規則的 PyTorch 版，一次跑幾千局。和網頁的 board.ts 每一步都相同（parity 守著）。"""

import torch

SIZE = 10
CELLS = SIZE * SIZE
WALL = CELLS
"""盤面外面都算這一格"""
STARVE = 500
"""這麼多步沒吃到就結束，和第三版獎勵一樣"""

# 前四個是上下左右，和模型輸出同順序；後四個斜的只有看的時候用
WAYS = [(0, -1), (0, 1), (-1, 0), (1, 0), (-1, -1), (1, -1), (-1, 1), (1, 1)]


def _cell(x, y):
    return y * SIZE + x if 0 <= x < SIZE and 0 <= y < SIZE else WALL


def _rays():
    """從每一格往八個方向，第 1、2、…、10 步各踩到哪一格"""
    return torch.tensor([[[_cell(c % SIZE + dx * k, c // SIZE + dy * k) for k in range(1, SIZE + 1)]
                          for dx, dy in WAYS] for c in range(CELLS)])


class Snake:
    def __init__(self, games, device, seed=0):
        self.games, self.device = games, device
        self.rng = torch.Generator(device).manual_seed(seed)
        self.rays = _rays().to(device)
        self.next = self.rays[:, :4, 0]
        self.row = torch.arange(games, device=device)
        # life[c]：再幾步身體會離開這一格。頭是身長、尾巴是 1、空地是 0；最後多一格是牆，永遠擋著
        self.life = torch.zeros(games, CELLS + 1, dtype=torch.long, device=device)
        self.head = torch.zeros(games, dtype=torch.long, device=device)
        self.food, self.dir, self.length, self.hunger = (self.head.clone() for _ in range(4))
        self.reset(torch.ones(games, dtype=torch.bool, device=device))

    def reset(self, which):
        mid = SIZE // 2 * SIZE + SIZE // 2
        life = torch.zeros(CELLS + 1, dtype=torch.long, device=self.device)
        life[mid], life[mid - 1], life[mid - 2], life[WALL] = 3, 2, 1, 999
        self.life = torch.where(which[:, None], life, self.life)
        self.head = torch.where(which, mid, self.head)
        self.dir = torch.where(which, 3, self.dir)
        self.length = torch.where(which, 3, self.length)
        # 網頁的 LidarExtractor 第一次看就先加一，照它的算法
        self.hunger = torch.where(which, 1, self.hunger)
        self.food = torch.where(which, self._spawn(), self.food)

    def _spawn(self):
        dice = torch.rand(self.games, CELLS, generator=self.rng, device=self.device)
        return dice.masked_fill(self.life[:, :CELLS] > 0, -1).argmax(1)

    def step(self, action):
        """回傳 (吃到, 死了, 填滿, 餓太久)。結束的局要自己呼叫 reset"""
        # 反方向當作沒按
        self.dir = torch.where(action == (self.dir ^ 1), self.dir, action)
        to = self.next[self.head, self.dir]
        # 尾巴那一格這一步正好讓開，不算撞
        dead = self.life[self.row, to] > 1
        ate = (to == self.food) & ~dead
        moved = torch.where(ate[:, None], self.life, (self.life - 1).clamp_min(0))
        moved[:, WALL] = 999
        length = self.length + ate
        moved[self.row, to] = torch.where(dead, moved[self.row, to], length)
        self.life = torch.where(dead[:, None], self.life, moved)
        self.head = torch.where(dead, self.head, to)
        self.length = length
        self.hunger = torch.where(ate, 0, self.hunger + 1)
        full = length == CELLS
        self.food = torch.where(ate & ~full, self._spawn(), self.food)
        return ate, dead, full, (self.hunger >= STARVE) & ~dead & ~ate

    def numbers(self):
        """現在站上那個模型收到的 28 個數字，順序和 SnakeAI.ts 的 LidarExtractor 一樣"""
        path = self.rays[self.head]
        blocked = self.life.gather(1, path.flatten(1)).view_as(path) > 0
        first = blocked.int().argmax(2)
        ahead = torch.arange(SIZE, device=self.device) < first[..., None]
        food = ((path == self.food[:, None, None]) & ahead).any(2)
        wall = path.gather(2, first[..., None]).squeeze(2) == WALL
        rest = torch.stack([
            self.length / CELLS,
            (self.hunger / STARVE).clamp_max(1),
            (self.food % SIZE - self.head % SIZE) / SIZE,
            (self.food // SIZE - self.head // SIZE) / SIZE,
        ], 1)
        return torch.cat([(first + 1) / SIZE, wall.float(), food.float(), rest], 1)

    def rooms(self):
        """每塊空地所在的那一區有幾格。頭走不進去的區是 0"""
        empty = self.life[:, :CELLS] == 0
        # 每格先用自己的編號，再一直跟鄰居取最大的，最後同一區會是同一個號碼
        mark = torch.arange(1, CELLS + 1, device=self.device) * empty
        while True:
            pad = torch.nn.functional.pad(mark.view(-1, SIZE, SIZE), (1, 1, 1, 1))
            near = torch.stack([pad[:, :-2, 1:-1], pad[:, 2:, 1:-1], pad[:, 1:-1, :-2], pad[:, 1:-1, 2:]]).amax(0)
            new = torch.maximum(mark, near.flatten(1)) * empty
            new = torch.nn.functional.pad(new, (1, 0)).gather(1, new)  # 直接跳到那個號碼現在的號碼，收斂快很多
            if torch.equal(new, mark):
                break
            mark = new
        size = torch.zeros(self.games, CELLS + 1, dtype=torch.long, device=self.device)
        size.scatter_add_(1, mark, empty.long())
        doors = torch.nn.functional.pad(mark, (0, 1)).gather(1, self.next[self.head])
        open_ = torch.zeros_like(size, dtype=torch.bool).scatter_(1, doors, True)
        return (size * open_).gather(1, mark) * empty
