# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy>=2", "pandas>=2"]
# ///
"""matplotlib 那一軌用到的亂數，用 numpy 真的抽一次存成 data.json。

    uv run src/lib/lab/cells/python/matplotlib/data.py

scores  03 課：default_rng(42) 的 500 個標準常態，分數 = 平均 + 6 × 它
orders  08 課：和 notebook 同一顆種子、同樣的抽法，[第幾類, 金額]
"""

import json
from pathlib import Path

import numpy as np

rng = np.random.default_rng(42)
scores = rng.normal(0, 1, 500)

# notebook 前面先抽了三家店的營收，順序一樣，後面的訂單才會一樣
rng = np.random.default_rng(0)
for low, high in ((40, 90), (30, 80), (20, 70)):
    rng.integers(low, high, 12)
names = ["3C", "Book", "Food", "Toy"]
category = rng.choice(names, 500)
amount = rng.gamma(2.0, 200, 500)

out = {
    "scores": [round(float(z), 5) for z in scores],
    "orders": [[names.index(c), round(float(a), 2)] for c, a in zip(category, amount)],
}
path = Path(__file__).with_name("data.json")
path.write_text(json.dumps(out, separators=(",", ":")) + "\n")
print(path, path.stat().st_size)
