# 坦克攻堡的 AI

`/game/tanks/` 的「練過的」電腦怎麼來的。一個腦開全隊四台，從零自己跟自己打，全隊同輸同贏。

## 檔案

| 檔案 | 做什麼 |
|---|---|
| `tanks.py`、`eyes.py` | 規則與「AI 看得到什麼」的 PyTorch 版，幾千局一起跑。要和 `src/lib/games/tanks/` 的 `TankCore.ts`、`eyes.ts` **每一拍都相同** |
| `bots.py` | 訓練時的陪練，網頁「會打的」的簡化版 |
| `train.py` | PPO 自我對打：先對亂動的，再對陪練，最後對自己和舊版的自己 |
| `run.py`、`watch.py` | `run.py` 在 Colab 上跑，`watch.py` 在自己電腦上看守、抓進度、斷了接著練、練完關機 |
| `record.ts`、`parity.py` | 產生地圖；錄網頁版的對局，給 Python 版逐拍核對 |
| `export.py` | `.pt` 轉成網頁讀的 `.bin`（半精度，約 1.2 MB） |
| `exam.ts` | 用網頁原版的規則與電腦考試 |
| `calibrate.ts` | 校正「AI 覺得誰會贏」那條勝率 |
| `survey.ts` | 頁面下半部的數字，寫進 `src/lib/games/tanks/results.json` |

`output/` 不進 git。

## 規矩

`rules.ts` 的 `LAWS` 和 `tanks.py` 的 `LAWS` 是同一份：`first` 最早的規矩（主堡四周磚牆）、`thick` 主堡 15 發、`gate` 主堡側面是鋼牆、`hunt` 主堡打不壞。每一種各練一個模型，檔名就是規矩的名字。平常玩的是 `gate`（`rules.ts` 的 `HOUSE`），網頁用的是 `gate-2` 那一次；「看它長大」的 `age-*.bin` 是在 `first` 底下練的。

## 從頭練一次

不需要環境變數，要先裝好並登入 `colab` CLI（Colab Pro，T4）。TypeScript 的檔案都在 repo 根目錄這樣打包：

```bash
pack() { npx esbuild ml-training/tank-rl/$1.ts --bundle --platform=node --format=esm --alias:@=$PWD/src --outfile=/tmp/tank/$1.mjs; }
```

1. 改過規則就先核對，四種規矩都要：
   ```bash
   pack record
   node /tmp/tank/record.mjs games 60 /tmp/tank/games.json gate
   uv run ml-training/tank-rl/parity.py /tmp/tank/games.json gate
   ```
2. 做地圖（每種規矩一份）：`node /tmp/tank/record.mjs maps 40000 /tmp/tank/maps-gate.bin.gz gate`
3. 開始練。電腦不能睡著，中途不能關掉（沒有連線的 Colab 機器約 20 分鐘就會被收走，`watch.py` 會一直保持連線）：
   ```bash
   cd ml-training/tank-rl && caffeinate -i python3 watch.py --maps /tmp/tank --gpu T4 first thick gate hunt
   ```
   名字決定要練什麼：`gate-2` 是同一種規矩換種子 2 再練一次，`gate-big-1` 是大一號的模型、種子 1。
   這個帳號一次只能開一台 GPU。T4 一次練一個，一個 2000 萬步約 25 分鐘；`--gpu` 可以列好幾種照順序試，A100、L4 常常沒有空機。
   進度在 `output/<名字>/out.txt` 和 `log.csv`，全部練完會自己關機。
4. 轉檔：`uv run ml-training/tank-rl/export.py output/gate/….pt public/models/tanks/gate.bin judge`（`judge` 是勝率條要用的部分；`age-*.bin` 不用帶）
5. 考試：`pack exam && node /tmp/tank/exam.mjs public/models/tanks/gate.bin 200 rule`
6. 重算頁面上的數字：`calibrate.ts`（結果填進 `odds.ts` 的 `STEEP`）、`survey.ts ages`、`laws`、`mix`，再回頭核對 `labs.ts` 裡的說明文字。

## 什麼時候該停下來

不要一路練到底。看 `log.csv`：估分低是模型或看到的東西不夠；贏陪練卻輸給網頁原版是對手太單調；擊殺變多但勝率沒變是獎勵的問題；動作太早固定是探索不夠。

## 重練與大模型的結果（2026-12-27）

每種規矩換亂數種子各練三次，再練兩個大模型（168 萬個參數，小的是 63 萬個）。每組比 200 場。

- **打法重現得了**：三次的場長、打爆主堡的比例、站的位置都是同一個方向。最早的規矩 15–19 秒；主堡加厚 23–28 秒；側面鋼牆 34–40 秒；主堡打不壞都躲在家，幾乎都拖到時間到。
- **強弱不一定**：同樣的練法只換種子，互打可以差到 123:77（最早的規矩）、175:25（側面鋼牆，`gate-2` 贏 `gate`，所以網頁換成它）。只練一次就說哪個做法比較強，不可靠。
- **大模型沒有比較強**（在最早的規矩下）：對三個小模型，種子 0 是 340:260，種子 1 是 152:446。訓練慢四成，檔案 3.3 MB 對 1.2 MB，所以網頁用小的。
