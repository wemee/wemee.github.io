# /// script
# requires-python = ">=3.11"
# dependencies = ["torch", "numpy"]
# ///
"""把練好的模型轉成網頁與考試讀的 .bin：uv run export.py brain.pt 輸出.bin [judge]
加 judge 會多帶估局勢的部分，給網頁的勝率條用。"""
import sys

import numpy as np
import torch

w = torch.load(sys.argv[1], map_location='cpu')
if 'brain' in w:
    w = w['brain']
judge = 'judge' in sys.argv
parts = []
for name in ('c1', 'c2', 'c3', 'whole', 't1', 't2', 'actor', *(('v1', 'critic') if judge else ())):
    # 網頁照「每個輸入一排」讀，所以輸出那一維放最後
    parts += [w[f'{name}.weight'].movedim(0, -1).flatten(), w[f'{name}.bias']]
flat = torch.cat(parts).numpy().astype('<f2')
size = np.array([len(w['c1.bias']), len(w['whole.bias']), len(w['t1.bias']), int(judge)], dtype='<u2')
open(sys.argv[2], 'wb').write(size.tobytes() + flat.tobytes())
print(sys.argv[2], f'{len(flat):,} 個參數、{len(flat) * 2 / 1024:.0f} KB')
