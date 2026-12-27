"""AI 看到什麼。必須和 src/lib/games/tanks/brain.ts 的 look() 一模一樣，用 parity.py 核對。

每一隊都看成「我家在正下方」。整隊共看一張場地圖（22 層、23×23，最外圈是鋼牆），
每台再加 22 個自己的數字，和往四個方向各看出去的 5 個數字。躲在草叢裡、照規則看不到的敵人不會出現。
"""

import torch

from tanks import AMMO, BASE, BOMB_AT, BOMB_WARN, BRICK, CELLS, EMPTY, END_AT, FAST_AT, GRASS, HOME, MOVE, N, RELOAD, REVEAL, SIGHT, STEEL, TURN, W, mirror, turn_dir

PLANES, SELF, RAYS = 22, 22, 20
FRIEND, ENEMY, FRIEND_SHELL, ENEMY_SHELL, STRIKE, MINE, THEIRS = 3, 7, 11, 15, 19, 20, 21
FAR = N - 1

_tables = {}


def tables(device):
    if device not in _tables:
        line = torch.zeros(CELLS, 4, FAR, dtype=torch.long)
        for y in range(1, N + 1):
            for x in range(1, N + 1):
                for d, (dx, dy) in enumerate(((0, -1), (1, 0), (0, 1), (-1, 0))):
                    for k in range(1, FAR + 1):
                        nx, ny = x + dx * k, y + dy * k
                        line[y * W + x, d, k - 1] = ny * W + nx if 1 <= nx <= N and 1 <= ny <= N else 0
        _tables[device] = {
            'line': line.to(device),
            'around': torch.tensor([dy * W + dx for dy in (-1, 0, 1) for dx in (-1, 0, 1)], device=device),
            'near': 1 / torch.arange(1, FAR + 1, device=device).float(),
        }
    return _tables[device]


def canon(s, team):
    """換成自己的角度：自己隊排前面、team=1 的上下翻"""
    flip = team == 1
    one = flip[:, None]
    out = {'tick': s['tick'].long()}
    for k in ('cells', 'hp'):
        out[k] = torch.where(one, s[k].view(-1, W, W).flip(1).flatten(1), s[k])
    for k in ('base', 'p', 'f', 'dir', 'move', 'turn', 'reload', 'reveal', 'alive', 'sp', 'sd', 'son', 'kp', 'kl'):
        v = s[k] if s[k].dtype == torch.bool else s[k].long()
        if k not in ('kp', 'kl'):
            v = torch.where(one, v.roll(v.shape[1] // 2, 1), v)
        if k in ('p', 'f', 'sp', 'kp'):
            v = torch.where(one, mirror(v), v)
        if k in ('dir', 'sd'):
            v = torch.where(one, turn_dir(v), v)
        out[k] = v
    out['body'] = torch.where(out['move'] * 2 > MOVE, out['f'], out['p'])
    out['rest'] = out['p'] + out['f'] - out['body']
    return out


def visible(c):
    """[列, 4]：四台敵人看不看得到"""
    body = c['body'][:, 4:]
    dx = (body[:, :, None] % W - c['p'][:, None, :4] % W).abs()
    dy = (body[:, :, None] // W - c['p'][:, None, :4] // W).abs()
    close = ((torch.maximum(dx, dy) <= SIGHT) & c['alive'][:, None, :4]).any(2)
    return c['alive'][:, 4:] & ((c['reveal'][:, 4:] > 0) | (c['cells'].gather(1, body) != GRASS) | close)


def look(c, full=6):
    """回傳 場地圖 [列, 22, 23, 23]、每台的數字 [列, 4, 42]、看出去的細節（給照規則打的電腦用）。full：主堡滿血幾發"""
    t = tables(c['cells'].device)
    n = len(c['tick'])
    board = torch.zeros(n, PLANES * CELLS + 1, device=c['cells'].device)
    trash = PLANES * CELLS

    def put(plane, where, on, value):
        spot = torch.where(on, plane * CELLS + where, trash)
        board.scatter_(1, spot, value)

    ground = c['cells']
    board[:, :CELLS] = c['hp'] / 2
    board[:, CELLS:2 * CELLS] = (ground == STEEL).float()
    board[:, 2 * CELLS:3 * CELLS] = (ground == GRASS).float()
    shown = torch.cat([c['alive'][:, :4], visible(c)], 1)
    kind = torch.tensor([FRIEND] * 4 + [ENEMY] * 4, device=ground.device) + c['dir']
    put(kind, c['rest'], shown, 0.5)
    put(kind, c['body'], shown, 1.0)
    bullet = torch.tensor([FRIEND_SHELL] * 4 * AMMO + [ENEMY_SHELL] * 4 * AMMO, device=ground.device) + c['sd']
    put(bullet, c['sp'], c['son'], 1.0)
    spots = (torch.cat([c['kp'], mirror(c['kp'])], 1)[:, :, None] + t['around']).flatten(1)
    left = c['kl'].repeat(1, 2).repeat_interleave(9, 1)
    board.scatter_reduce_(1, torch.where(left > 0, STRIKE * CELLS + spots, trash), 1 - left / BOMB_WARN, 'amax')
    board[:, MINE * CELLS + HOME[0]] = c['base'][:, 0] / full
    board[:, THEIRS * CELLS + HOME[1]] = c['base'][:, 1] / full
    board = board[:, :trash].view(n, PLANES, CELLS)

    # 從砲口往四個方向看
    line = t['line'][c['body'][:, :4]].flatten(1)

    def along(grid):
        return grid.gather(1, line).view(n, 4, 4, FAR)
    seen = along(ground)
    is_open = (seen == EMPTY) | (seen == GRASS)
    walk = is_open.cumprod(3)
    clear = torch.cat([torch.ones_like(walk[..., :1]), walk[..., :-1]], 3)
    near = t['near']
    foe = (along((board[:, ENEMY:ENEMY + 4] == 1).any(1)) * clear * near).amax(3)
    pal = (along((board[:, FRIEND:FRIEND + 4] == 1).any(1)) * clear * near).amax(3)
    coming = torch.stack([board[:, ENEMY_SHELL + (d + 2) % 4].gather(1, line.view(n, 4, 4, FAR)[:, :, d].flatten(1)).view(n, 4, FAR) for d in range(4)], 2)
    shell = (coming * clear * near).amax(3)
    no_steel = (seen != STEEL).cumprod(3)
    bricks = along(c['hp']).cumsum(3)
    base = along(board[:, THEIRS] > 0) * no_steel
    siege = (base / (1 + bricks)).amax(3)
    rays = torch.stack([walk.sum(3) / FAR, foe, shell, pal, siege], 3).flatten(2)

    def each(v):
        return v[:, None].expand(n, 4).float()
    p, d = c['p'][:, :4], c['dir'][:, :4]
    alive = c['alive'].view(n, 2, 4).sum(2)
    me = torch.stack([
        (p % W - 1) / FAR, (p // W - 1) / FAR, *((d == i).float() for i in range(4)),
        c['move'][:, :4] / MOVE, c['turn'][:, :4] / TURN, c['reload'][:, :4] / RELOAD, c['reveal'][:, :4] / REVEAL,
        (ground.gather(1, c['body'][:, :4]) == GRASS).float(),
        each(c['base'][:, 0]) / full, each(c['base'][:, 1]) / full,
        each(c['tick']) / END_AT, each(c['tick'] >= FAST_AT), each(c['tick'] >= BOMB_AT),
        each(alive[:, 0]) / 4, each(alive[:, 1]) / 4,
        *(torch.eye(4, device=ground.device)[i].expand(n, 4) for i in range(4)),
    ], 2)
    detail = {'foe': foe, 'pal': pal, 'shell': shell, 'base_gap': (base * near).amax(3)}
    return board.view(n, PLANES, W, W), torch.cat([me, rays], 2), detail


def allowed(c):
    """[列, 4, 10]：現在按了有用的動作。還在裝填就別考慮開砲，走到一半就別考慮轉彎"""
    fire = c['reload'][:, :4] <= 2
    steer = (c['move'][:, :4] <= 2) & (c['turn'][:, :4] <= 2)
    code = torch.arange(10, device=fire.device)
    return (fire[..., None] | (code % 2 == 0)) & (steer[..., None] | (code < 2))
