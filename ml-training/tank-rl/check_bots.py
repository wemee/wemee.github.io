# /// script
# requires-python = ">=3.11"
# dependencies = ["torch", "numpy"]
# ///
"""看陪練的電腦像不像網頁上的：對亂動的要全勝，互打大約 80 秒、輸贏各半。"""
import gzip
import sys

import torch

from bots import Rule, Wander
from eyes import canon, look
from tanks import CELLS, Tanks, to_world


def load_maps(path):
    return torch.frombuffer(bytearray(gzip.open(path).read()), dtype=torch.uint8).view(-1, CELLS)


@torch.no_grad()
def play(home, away, maps, games=200, device='cpu'):
    env = Tanks(games, maps, device, 5)
    make = {'rule': Rule, 'random': Wander}
    bots = [make[home](games, device), make[away](games, device)]
    new = torch.ones(games, dtype=torch.bool, device=device)
    going = new.clone()
    result, length, bases = (torch.zeros(games, device=device) for _ in range(3))
    for _ in range(1801):
        snap, acts = env.snap(), []
        for team, bot in enumerate(bots):
            side = torch.full((games,), team, device=device)
            c = canon(snap, side)
            board, _, detail = look(c)
            acts.append(to_world(bot.act(c, board, detail, new) if isinstance(bot, Rule) else bot.act(), side))
        over, won, _, _ = env.step(torch.cat(acts, 1))
        new = over
        done = over & going
        result, length = torch.where(done, won, result), torch.where(done, env.tick / 20, length)
        bases = torch.where(done, (env.base == 0).any(1).float(), bases)
        going &= ~over
        if not going.any():
            break
        env.reset(over)
    q = length.quantile(torch.tensor([0.1, 0.5, 0.9], device=device)).tolist()
    print(home, away, '贏', int((result > 0).sum()), '輸', int((result < 0).sum()), '平', int((result == 0).sum()),
          '秒數 10/50/90%', [round(x) for x in q], '爆堡', int(bases.sum()), flush=True)


if __name__ == '__main__':
    maps = load_maps(sys.argv[1])
    play('rule', 'random', maps)
    play('rule', 'rule', maps)
    play('random', 'random', maps)
