---
title: "端到端實戰 · 訓練 agent 玩接水果"
description: "你在左邊玩，它在右邊從亂跑開始練，水果一模一樣。大概二十秒它就追上來了。這堂課把上一課的環境接上 PPO，練完、評分、存檔。"
track: rl
module: from-scratch
order: 8
notebook: rl/from-scratch/08-project.ipynb
preview: /lab/rl/from-scratch/08-project.webp
difficulty: 專題
tags: [rl, ppo, stable-baselines3, project]
related: ["cv/deep-vision/08-project", "diffusion/from-scratch/08-project"]
---

它的曲線不是慢慢爬的。前幾千步就能接到六成左右，接著卡住一陣子，然後一下子跳到幾乎全部接到。卡住的那段，它通常只會「水果在左邊就一路往左，在右邊就一路往右」，最旁邊和正中間都接得到，該停在第二行、第四行的時候，它就衝過頭。

它一顆都不漏也不是因為反應快。水果四步落地，場地最遠也剛好是四步，每一步都對就一定接得到。你會漏，是因為你會晚半拍。

## 完整做一輪

```python
baseline = avg_reward(None)               # 1. 先量亂按幾分
model = PPO("MlpPolicy", make_env(), verbose=0)
model.learn(total_timesteps=100_000)      # 2. 訓練
trained = avg_reward(model)               # 3. 用同一把尺再量一次
model.save("catch_ppo")                   # 4. 存檔
```

1. **先有基準。** 200 步是 50 顆水果，接到加 1、漏掉扣 1。亂按大約 −30 分，全接到是 50 分。沒有這兩個數字，你看到「平均 12 分」也不知道算好還是壞。
2. **訓練。** `make_env()` 外面套了 `TimeLimit`，因為這個遊戲自己不會結束。
3. **再量一次。** 用一樣的回合數，並且加上 `deterministic=True`，讓它拿出真本事，不要抽籤。
4. **存檔。** `PPO.load("catch_ppo")` 讀回來就能直接用，不必重練。

## 這台機器怎麼跑

網路很小，CPU 就好。stable-baselines3 的 PPO 用全連接網路時，放到 GPU 上通常更慢，時間都花在搬資料。

## 場地大一點，就要練久一點

各換四個種子，網頁上這隻要練多少步才一顆都不漏：

| 場地 | 水果幾步落地 | 要練幾步 |
| --- | --- | --- |
| 3 格 | 2 | 1 萬 2 到 1 萬 6 |
| 5 格 | 4 | 2 萬 5 到 3 萬 1 |
| 7 格 | 6 | 3 萬 1 到 3 萬 9 |

水果掉得越久，獎勵隔越多步才來，它越難知道是哪一步做對了。

## 從 notebook 搬到網頁

上面那格把整套 PPO 用 TypeScript 重寫，在你的瀏覽器裡訓練。這個遊戲夠小才行得通。[遊戲區](/game/)的 AI 是另一種做法，先在 Python 練好，再把權重搬過來：

- 遊戲規則只寫一份 TypeScript。瀏覽器直接用，Python 那邊用 V8 引擎跑同一份，兩邊的規則才不會不一樣。
- Python 端寫一個 `gym.Env` 把它包起來，跟你上一課做的事一樣。
- 練好的權重存成 JSON，網頁載入後做前向傳播就能玩。

## 八堂課走過的路

- 01 迴圈：觀察、動作、獎勵。
- 02、03 估每個動作值幾分：先用表，表放不下就用網路。
- 05 直接改機率。04 的 PPO 是它的後代。
- 06、07 獎勵和觀察都是你給的，給錯了，演算法再好也沒用。
- 08 全部接起來。
