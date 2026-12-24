---
title: "子圖與版面：subplots 與 GridSpec"
description: "2 列 3 欄的格子，一張圖想佔幾格都可以，寫法跟切陣列一樣：gs[1, 1:] 就是第 1 列、從第 1 欄到底。拖一拖，看中括號裡的字怎麼變。"
track: python
module: matplotlib
order: 4
notebook: python/matplotlib/04-subplots.ipynb
preview: /lab/python/matplotlib/04-subplots.webp
difficulty: 進階
tags: [matplotlib, subplots, gridspec, layout]
---

## 中括號裡寫什麼

`gs = fig.add_gridspec(2, 3)` 只是在紙上打格子，還沒有畫任何東西。`fig.add_subplot(gs[列, 欄])` 才是真的放一個框進去，中括號裡先列後欄，從 0 數起。

| 寫法 | 佔到哪裡 |
| --- | --- |
| `gs[1, 0]` | 第 1 列、第 0 欄，一格 |
| `gs[0, :]` | 第 0 列整列 |
| `gs[1, 1:]` | 第 1 列，從第 1 欄到底 |
| `gs[:, 0]` | 第 0 欄，從上到下 |
| `gs[0, 0:2]` | 第 0 列的第 0、1 欄。尾巴的 2 不算進去 |

兩張圖疊到同一格，matplotlib 不會攔你，後畫的會蓋住先畫的。

## 每格一樣大，就不用 GridSpec

```python
fig, axes = plt.subplots(2, 2, sharey=True, constrained_layout=True)
for ax in axes.flat:      # 攤成一排，一格一格處理
    ax.plot(x, y)
fig.suptitle("Four panels")   # 整張紙的大標題
```

`sharex`、`sharey` 讓所有格子用同一把尺。要比高低的時候一定要開，不然每格自己縮放，看起來一樣高的線，數字可能差十倍。

## constrained_layout

把上面的 `True` 點成 `False`，標題就壓到上一排的刻度。matplotlib 預設只照比例留白，不管字有多大。`constrained_layout=True` 會先量每個標題和刻度要多少空間，再決定框要退多少。切兩格以上就開著。

舊一點的範例會寫 `fig.tight_layout()`，做的是類似的事，但只在呼叫的那一刻算一次，之後再加東西就要再叫一次。

notebook 先畫 2×2 的規則網格，再畫三格共用 y 軸，最後用 GridSpec 排出一寬兩窄。
