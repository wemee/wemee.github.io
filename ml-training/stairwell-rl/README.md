# 新版下樓梯的強化學習

練的是 `/game/stairs/` 上面自己玩的那款（`StairwellCore`）。隔壁的 `stairs-rl/` 是舊版規則，兩邊不相通。

| 檔案 | 做什麼 |
|---|---|
| `stairwell.py` | 遊戲規則的 PyTorch 版，一次跑幾千局 |
| `train.py` | PPO 訓練、考試、存檔、匯出 |
| `parity.mjs`、`parity.py` | 確認 PyTorch 版和網頁版每一步都相同 |
| `make_notebook.py` | 把前兩個檔包成 `stairwell_rl.ipynb` |

## 訓練

把 `stairwell_rl.ipynb` 上傳到 Colab，選 GPU，全部執行。每玩一億步考一次，連續 3 次沒進步就自動停。進度在 Google Drive 的 `stairwell-rl/`，只有最新與最好兩份。
跑完會下載 `stairwell_ai.json`，蓋掉 `public/models/stairs/stairwell_ai.json` 就換上網頁了。

不要直接改 `.ipynb`，改 `.py` 再跑 `python3 make_notebook.py`。

## 改了遊戲規則之後

`building.ts` 或 `StairwellCore.ts` 有動，`stairwell.py` 要跟著改，然後（第二個指令沒過就不要訓練）：

```bash
node parity.mjs /tmp/stairwell-parity
uv run parity.py /tmp/stairwell-parity
rm -r /tmp/stairwell-parity      # 紀錄檔約 280 MB
```

## 網頁那邊

`src/lib/games/stairs/learner.ts` 照著模型走。改了 `Stairwell.observe()` 的順序或換算，那裡的 `see()` 要一起改，再重練。
