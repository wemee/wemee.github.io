# 貪吃蛇：三種眼睛差多少

同一個網路、同一套獎勵、同樣的步數，只改蛇看得到什麼。看不到的部分填 0，每一種只比前一種多一樣：

| 名字 | 看得到 |
|---|---|
| `numbers` | 28 個數字，和站上那個模型相同 |
| `board` | ＋整個盤面 |
| `rooms` | ＋每塊空地那一區有幾格，頭走不進去的是 0 |

| 檔案 | 做什麼 |
|---|---|
| `snake.py` | 規則的 PyTorch 版，一次跑幾千局 |
| `train.py` | PPO 訓練與考試 |
| `run.py` | 在 Colab 上正式練：三種眼睛各兩次，每次最多 6,000 萬步，沒進步就提早停 |
| `speed.py` | 先跑一小段，確認 GPU 與考試正常 |
| `parity.ts`、`parity.py` | 確認規則和網頁的 `board.ts` 每一步都相同 |

## 訓練

不用環境變數。需要 `colab`（`uv tool install google-colab-cli`）並登入過：

```bash
colab new -s snake-eyes --gpu T4
colab upload -s snake-eyes snake.py /content/snake.py
colab upload -s snake-eyes train.py /content/train.py
colab exec -s snake-eyes -f run.py --timeout 0      # 不加 --timeout 0，30 秒沒輸出就會被當成失敗
colab download -s snake-eyes /content/runs/rooms-0/result.json rooms-0.json
colab stop -s snake-eyes                            # 不關會一直扣額度
```

改了 `train.py` 要先 `colab restart-kernel`，不然會繼續用舊的。

## 對規則（在 repo 根目錄執行）

```bash
npx esbuild ml-training/snake-eyes/parity.ts --bundle --platform=node --format=esm --alias:@=$PWD/src --outfile=/tmp/snake-parity.mjs
node /tmp/snake-parity.mjs /tmp/snake-parity.json
cd ml-training/snake-eyes && uv run parity.py /tmp/snake-parity.json
```

## 結果（2026-12-26，T4）

期末考各 3,000 局，兩次是不同的隨機種子。模型與紀錄在 `output/`。

| 眼睛 | 平均節數 | 填滿 | 考試第一次出現填滿 |
|---|---|---|---|
| `numbers` | 40.3、38.9 | 0%、0% | 沒有 |
| `board` | 92.1、89.0 | 78.8%、72.6% | 2,990 萬步、2,990 萬步 |
| `rooms` | 91.4、92.3 | 82.2%、76.2% | 1,800 萬步、2,400 萬步 |

另外各跑 1,000 局量步數：1,200 步內填滿，`board` 77.9%、74.2%，`rooms` 81.0%、75.6%；網頁上走迴路的演算法是 71.3%（但它不限步數時 100% 填滿，平均 1,152 步）。
