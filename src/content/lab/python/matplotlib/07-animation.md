---
title: "動畫：讓圖動起來（FuncAnimation）"
description: "動畫裡沒有東西在動。每隔幾十毫秒，matplotlib 給你的函式一個新的數字，你拿它把同一條線的資料換掉，如此而已。"
track: python
module: matplotlib
order: 7
notebook: python/matplotlib/07-animation.ipynb
preview: /lab/python/matplotlib/07-animation.webp
difficulty: 專題
tags: [matplotlib, animation, FuncAnimation, gif]
---

## 只有一個數字在變

`update(i)` 就是整支動畫。`FuncAnimation` 照著 `frames` 給的順序，一次給它一個 `i`，它就把線換成前 `i` 個點。上面右邊那一排小圖，就是每個 `i` 各畫一張的樣子。

線從頭到尾是同一條。`set_data` 換掉它手上的資料，比每張都清空重畫快，寫起來也短。

## 寫起來就這幾行

```python
line, = ax.plot([], [], lw=2)      # 逗號不能省，下面說

def update(i):
    line.set_data(xs[:i], ys[:i])
    return line,                   # 有開 blit 才需要回傳

ani = FuncAnimation(fig, update, frames=range(1, 300), interval=40)
```

`plot` 一次可以畫好幾條線，所以給你的是一個 list。`line,` 那個逗號，是把 list 裡唯一的一條拿出來。

| 參數 | 意思 |
| --- | --- |
| `frames` | 依序要給 `update` 的值。寫整數 `120` 就是 0 到 119 |
| `interval` | 每張停多久，單位是毫秒。40 就是一秒 25 張 |
| `blit` | 只重畫有變的地方。只對自己電腦上跳出來的視窗有用，存檔和 Colab 播放都不受影響 |

## 為什麼一定要寫 ani =

把上面的 `ani = ` 點掉，圖就空了。`FuncAnimation` 做出來的東西沒有任何變數指著它，Python 就當成沒人要，回收了，計時器也跟著停。matplotlib 會印一句警告：`Animation was deleted without rendering anything.`

## 播放和存檔

```python
from IPython.display import HTML
HTML(ani.to_jshtml())      # 在 Colab 裡播，有控制列

from matplotlib.animation import PillowWriter
ani.save("out.gif", writer=PillowWriter(fps=25))
```

兩種都不必裝 ffmpeg，存成 mp4 才要。每一張都會存成一張圖，張數多檔案就大，像上面那樣一次多跳幾點，看起來差不多，檔案小很多。

notebook 有兩支動畫：一道往前走的波，和這條一筆一筆畫出來的曲線。
