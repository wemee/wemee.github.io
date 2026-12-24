---
title: "手刻 Forward Diffusion · 加噪的數學"
description: "要教模型去噪，先要有各種髒度的圖。這堂課寫出加雜訊的排程和 q_sample：不管要第幾步，都從原圖一次算出來，不用真的跑那麼多次迴圈。"
track: diffusion
module: from-scratch
order: 2
notebook: diffusion/from-scratch/02-forward-diffusion.ipynb
preview: /lab/diffusion/from-scratch/02-forward-diffusion.webp
difficulty: 進階
tags: [diffusion, forward-process, noise-schedule, math]
---

拖到最後一步，圖看起來全是雪花，可是瞇起眼睛，那個 0 還在：原圖還剩 36%。把第三行點回來，或是把 `T` 拉到 1000，才真的只剩雪花。

## 一條公式，不用迴圈

照字面做，要得到第 150 步的圖就得加 150 次雜訊。不過高斯雜訊有個好處：很多次小的加起來，等於一次大的。所以每一步都可以直接算：

```python
xt = ab.sqrt() * x0 + (1 - ab).sqrt() * noise
```

- `betas`：每一步混進去多少雜訊，從 0.0001 慢慢加到 0.02
- `alphas = 1 - betas`：每一步留下多少原圖
- `alphabars`：把 `alphas` 一路乘起來，也就是走到第 t 步總共留下多少。公式裡寫成 $\bar\alpha_t$

原圖乘上 $\sqrt{\bar\alpha_t}$，雜訊乘上 $\sqrt{1-\bar\alpha_t}$。這兩個數的平方加起來永遠是 1，所以每一步都落在那條四分之一圓上，走得越遠越靠近雪花。

下一堂訓練的時候，每看一張圖都要隨機抽一個 t。要是每次都從頭加起，光等它變髒就等不完。

## 沒走到底會怎樣

1e-4 到 0.02 是論文給 1000 步用的。為了跑得快，步數改成 200，每一步加的量就要跟著放大五倍，不然終點停在 36%，不是 0：

```python
betas = betas * 1000 / T
```

少了這行，程式照樣能跑，loss 也會降，只是生出來的數字又粗又破。模型訓練時看到的「最亂」還透著一點原圖，取樣時卻從完全沒有訊號的雪花開始，它沒看過。

這不是玩具才有的毛病。Stable Diffusion 走完一千步，原圖還剩 6.8%，剛好夠透出整張圖是亮是暗。所以早期的版本很難畫出全黑或全白的畫面，總是灰灰的。後來有人專門[寫了一篇論文](https://arxiv.org/abs/2305.08891)講這件事，修法就是讓最後一步真的歸零。

notebook 會把有那行、沒那行的終點並排畫出來，可以自己比一比。
