---
title: "獎勵塑形與環境包裝器"
description: "離旗子越近給越多分，結果它停在旗子前一步不進去：一碰到旗子回合就結束，後面的分就沒了。這堂課做出這個漏洞，再用一行把它補起來。"
track: rl
module: from-scratch
order: 6
notebook: rl/from-scratch/06-reward-shaping.ipynb
preview: /lab/rl/from-scratch/06-reward-shaping.webp
difficulty: 進階
tags: [rl, reward-shaping, gym-wrappers, mountaincar]
---

它沒有壞掉，它算得很對。獎勵乘 2 倍的時候，走進去整回合是 −92 分；停在門口一直領到第 200 步，是正 9 分。你獎勵什麼，它就最大化什麼，不會去猜你真正想要的是什麼。這種事叫 **reward hacking**。

## 為什麼要自己加獎勵

MountainCar 的引擎推不上坡，要先往左退，來回盪幾次才衝得上去。原本的獎勵是每一步 −1，碰到旗子才結束。

麻煩在於，亂走 200 步幾乎永遠碰不到旗子，所以不管怎麼亂走，總分都是 −200。每一次看起來都一樣糟，agent 分不出哪裡做對了。自己加一點中途獎勵，就叫**獎勵塑形**（reward shaping）。

## 兩種加法

```python
shaping = scale * (position + 0.5)                 # 離旗子多近
shaping = scale * (gamma * position - before)      # 比上一步近了多少
```

第一種是「待在好地方就有分」，待越久領越多。1 倍的時候它還會進去，才調到 1.03 倍，待在門口就比進去划算。

第二種是「有進步才有分」。往前走加分，退回來就扣回去，站著不動沒有分。Ng、Harada 和 Russell 在 1999 年證明：只要中途獎勵寫成 `gamma * 新位置的分數 - 舊位置的分數`，不管乘幾倍，最好的走法都不會變。上面那格你可以一路拖到 20 倍看看。

設計完獎勵，先手寫幾種開法比總分：你要的那種是不是真的最高？notebook 就是這樣抓到漏洞的，不用等訓練完。

## 包裝器

改獎勵不用動環境的原始碼，外面包一層就好：

```python
env = TimeLimit(gym.make("MountainCar-v0"), max_episode_steps=200)
env = ProgressBonus(env, scale=2)
```

| 要改什麼 | 繼承 | 改寫 |
|---|---|---|
| 觀察 | `gym.ObservationWrapper` | `observation(obs)` |
| 獎勵 | `gym.RewardWrapper` | `reward(r)` |
| 動作 | `gym.ActionWrapper` | `action(a)` |
| 不只一樣，或要看前後兩步 | `gym.Wrapper` | `step(action)` |

`reward(r)` 只拿得到那個分數，看不到位置，所以這裡繼承的是最下面那個。

## 這本 notebook

1. 套上 `TimeLimit` 和 `RecordEpisodeStatistics`。
2. 寫 `ProgressBonus`，手寫兩種開法：爬到旗子，和停在旗子前面。比總分。
3. 寫一個把觀察縮放到 0～1 的 `ObservationWrapper`。
