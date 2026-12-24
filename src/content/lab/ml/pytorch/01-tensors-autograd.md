---
title: "Tensor 與 autograd"
description: "PyTorch 會記住每個數字是怎麼算出來的，再倒著走回去，告訴你改哪裡會差多少。這個能力叫 autograd，後面每一堂都靠它。"
track: ml
module: pytorch
order: 1
notebook: ml/pytorch/01-tensors-autograd.ipynb
preview: /lab/ml/pytorch/01-tensors-autograd.webp
difficulty: 入門
tags: [pytorch, tensor, autograd, gradient]
---

抓住左邊的珠子晃一晃。`x` 動一點點，`y` 跟著動，而且動得更大；在 `x = 3` 的時候剛好是 6 倍。這個倍數就叫**梯度**。按下 `y.backward()`，PyTorch 會從 `y` 倒著走回來，把 6 寫進 `x.grad`。

## 知道倍數要做什麼

神經網路裡有幾百個到幾十億個數字可以調。訓練時對每一個數字都問同一件事：把它加大一點點，錯誤會變多還是變少，變多少？

梯度就是答案。正負號說往哪邊走，大小說這一步多有用。往梯度的反方向挪一小步，錯誤就少一點。

## 它怎麼算出來的

1. `requires_grad=True`：從這個數字開始，每一步運算都記下來。
2. `y = x ** 2`：往前算，順便記住「平方這一步，在 x = 3 會放大 6 倍」。
3. `y.backward()`：從 `y` 往回走，每經過一步就乘上那一步的倍數。

點亮 `+ 2 * x`，`x` 就有兩條路通到 `y`。兩條路各自放大多少，最後加在一起。這就是微積分的**連鎖律**。

| 式子 | 手算的微分 | x = 2 的時候 |
| --- | --- | --- |
| `x ** 2` | 2x | 4 |
| `x ** 3` | 3x² | 12 |
| `x ** 3 + 2 * x` | 3x² + 2 | 14 |

三個都可以在上面那格調出來對答案。

## 三個容易踩到的地方

- 還沒呼叫 `backward()`，`x.grad` 是 `None`，不是 0。
- 梯度會**累加**。重新算一次 `y` 再 `backward()`，`x.grad` 會從 6 變成 12。第三堂的 `zero_grad()` 就是在處理這件事。
- 只有小數可以算梯度。`torch.tensor(3, requires_grad=True)` 會報錯，要寫 `3.0`。

## Tensor 是什麼

**Tensor** 就是多維陣列，寫法和 NumPy 幾乎一樣，多了兩件事：會記得自己是怎麼算來的，也可以搬到 GPU 上算（第六堂）。notebook 從建立 tensor 開始，最後一次算出七個點的梯度，畫出每個點該往哪邊走。
