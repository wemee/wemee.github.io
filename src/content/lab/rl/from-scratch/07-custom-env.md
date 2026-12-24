---
title: "自訂環境 · 把小遊戲包成 gymnasium"
description: "你看得到整個畫面，它只看得到你給的那幾個數字。少給一個 fruit_x，再強的演算法也只能猜。這堂課把一個接水果的小遊戲寫成 gymnasium 環境。"
track: rl
module: from-scratch
order: 7
notebook: rl/from-scratch/07-custom-env.ipynb
preview: /lab/rl/from-scratch/07-custom-env.webp
difficulty: 進階
tags: [rl, gymnasium, custom-env, game]
---

右邊那個畫面是只用 `obs` 畫出來的。拿掉一個數字，那樣東西就糊成一整排，因為它真的不知道在哪一格。

| 給它看什麼 | 最好能接到幾成 |
|---|---|
| 三個都給 | 100% |
| 不給 `fruit_y` | 100% |
| 不給 `paddle` | 82% |
| 不給 `fruit_x` | 20% |

- 不知道水果多高沒關係，反正早點過去站著等。
- 不知道自己在哪，它會先往一邊走到撞牆，再往回數步。很多時候夠用，但有的水果來不及。
- 不知道水果在哪一行，就跟站著不動一樣，五格猜一格。

所以寫環境的時候先問一句：**只看這幾個數字，你自己玩得好嗎？** 把 `policy` 換成 `you`，馬上就知道。

## 五樣東西

繼承 `gym.Env`，寫好這五個，任何遊戲都能拿去訓練：

1. `observation_space`：觀察長什麼樣。這裡是三個 0～1 的數字，`Box(0, 1, (3,))`。
2. `action_space`：有幾種動作。左、不動、右，`Discrete(3)`。
3. `reset(seed, options)`：重新開始，回傳 `(obs, info)`。
4. `step(action)`：走一步，回傳 `(obs, reward, terminated, truncated, info)`。
5. `render()`：畫出來給人看。這裡用文字，`U` 是木板，`*` 是水果。

## 容易寫錯的地方

- **亂數用 `self.np_random`，不要用 `random`。** 在 `reset` 裡先呼叫 `super().reset(seed=seed)`，同一個種子才會得到同一場遊戲。
- **型別要對。** space 寫 `float32`，回傳的就要是 `float32`。
- **不會自己結束的遊戲，外面套 `TimeLimit`。** 接水果可以一直玩下去，`step` 就老實回傳兩個 `False`。

寫完跑一次 `check_env(CatchEnv())`，它會檢查型別、範圍和回傳值的數量。但它不會告訴你觀察夠不夠用，那要自己玩過才知道。

## 這本 notebook

1. 寫 `CatchEnv`，五十行左右。
2. 亂走幾步，用 `render()` 看畫面對不對。
3. 用 `check_env` 檢查。下一課就拿它來訓練。
