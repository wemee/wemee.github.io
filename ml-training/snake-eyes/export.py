# /// script
# requires-python = ">=3.11"
# dependencies = ["torch", "numpy"]
# ///
"""把練好的模型轉成網頁讀的 .bin（半精度，只有數字，順序見 src/lib/games/snake/lights.ts）。"""
import sys
from pathlib import Path

import torch

from train import Brain

here = Path(__file__).parent
out = here / '../../public/models/snake'


def write(name, tensors):
    flat = torch.cat([t.flatten() for t in tensors])
    (out / name).write_bytes(flat.numpy().astype('<f2').tobytes())
    print(name, f'{flat.numel():,} 個參數', f'{flat.numel() * 2 / 1024:.0f} KB')


def load(eyes, seed):
    brain = Brain(eyes)
    brain.load_state_dict(torch.load(here / f'output/{eyes}-{seed}/brain.pt', map_location='cpu'))
    return brain.eval()


with torch.no_grad():
    # 關燈：盤面永遠是 0，看盤面那幾層的輸出是固定的，直接併進下一層的偏移
    dark = load('numbers', 0)
    first = dark.think[0]
    blind = dark.look(torch.zeros(1, 5, 10, 10))[0]
    cut = len(blind)
    write('dark.bin', [first.weight[:, cut:], first.bias + first.weight[:, :cut] @ blind,
                       dark.think[2].weight, dark.think[2].bias, dark.actor.weight, dark.actor.bias])
    lit = load('board', 0)
    write('lit.bin', [t for i in (0, 2, 4) for t in (lit.look[i].weight, lit.look[i].bias)] +
          [lit.think[0].weight, lit.think[0].bias, lit.think[2].weight, lit.think[2].bias, lit.actor.weight, lit.actor.bias])
