---
title: "強化學習的世界觀 · 第一個 gym 環境"
description: "亂按平均撐 22 步，看兩個數字再按就有 485 步。強化學習要做的，就是讓程式自己找到那條規則。這堂課先把 agent 和環境之間的迴圈跑起來。"
track: rl
module: from-scratch
order: 1
notebook: rl/from-scratch/01-worldview.ipynb
preview: /lab/rl/from-scratch/01-worldview.webp
difficulty: 入門
tags: [rl, gymnasium, cartpole, reinforcement-learning]
related: ["agent/from-scratch/01-what-is-agent"]
---

你剛才推的那根桿子叫 **CartPole**，強化學習的第一個練習題。同樣 500 回合，差別只在決定往哪邊推的那一行：

| 怎麼決定 | 平均撐幾步 |
|---|---|
| 亂按 | 22 |
| 桿子往哪倒就往哪推，只看角度 | 42 |
| 角度加上角速度 | 485（滿分 500） |

那一行就叫 **policy**（策略）：看到什麼，就做什麼。最後那一條是人想出來的。強化學習是反過來，不告訴它規則，只告訴它拿了幾分，讓它自己試出來。

## 一直在轉的那個迴圈

```python
obs, info = env.reset()              # 新的一回合，拿到第一次觀察
action = policy(obs)                 # 看著觀察，選一個動作
obs, reward, terminated, truncated, info = env.step(action)
```

1. **agent** 看到 **observation**（觀察）。CartPole 給四個數字：車的位置、車速、桿子角度、角速度。
2. 選一個 **action**（動作）。CartPole 只有兩個：0 往左推，1 往右推。沒有「不推」。
3. **environment**（環境）往前走一步，回你新的觀察和 **reward**（獎勵）。CartPole 每撐一步給 1 分。

agent 要的是**整回合加起來**的分數最高，不是下一步最高。後面幾堂課難的地方都在這裡。

## 兩種結束

`step` 回傳兩個布林值，常常被混在一起：

- `terminated`：遊戲真的結束了。桿子斜超過 12 度，或車子跑出軌道。
- `truncated`：時間到了，被喊停。CartPole-v1 是 500 步。

跑一回合的迴圈兩個都要看：`if terminated or truncated: break`。訓練的時候差別更大，被喊停的那一步，後面其實還有分數。

## 這本 notebook

1. 建立 `CartPole-v1`，印出 `observation_space` 和 `action_space`。
2. 用 `env.action_space.sample()` 亂按一回合，每 20 步畫一格。
3. 看它撐幾步。你會看到二十步上下。

這一課只用 CPU，幾秒就跑完。後面第 3、5 課會寫 PyTorch，沒碰過的話先看[深度學習入門](/lab/ml/pytorch/)。
