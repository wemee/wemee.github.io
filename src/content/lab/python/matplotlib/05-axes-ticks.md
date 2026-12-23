---
title: "座標軸・刻度・標註"
description: "每天翻倍的曲線，看 10 天會覺得第 7 天失控，看 20 天會說是第 17 天。失控的那一天不在資料裡，在你停下來的地方。把 y 軸換成對數就看得出來。"
track: python
module: matplotlib
order: 5
notebook: python/matplotlib/05-axes-ticks.ipynb
preview: /lab/python/matplotlib/05-axes-ticks.webp
difficulty: 進階
tags: [matplotlib, axis, log-scale, annotate, ticks]
---

## 虛線為什麼一直跑

上面那條虛線畫在「第一個超過最高點一成」的日子。每天乘 2，往回走 3 天還有八分之一，走 4 天就剩十六分之一，不到一成。所以不管看到第幾天，虛線永遠在倒數第 4 天。

以前的每一天都平平的，最近幾天都衝上天，這是指數成長用等距的尺畫出來的樣子，哪天看都一樣。

## 對數軸

```python
ax.set_yscale("log")
```

等距的軸，每往上一格是**多加**一樣多。對數的軸，每往上一格是**多乘**一樣多：1、10、100、1000。每天乘一樣的倍數，畫出來就是直線，斜率就是成長的速度。線彎下去，才是真的變慢了。

用之前注意兩件事：

- 0 和負數沒有對數，那些點會掉到圖的外面。
- 讀的人不一定發現你換了尺。標題或軸標籤要寫清楚。

## 兩條 y 軸

溫度和雨量單位不同，又想疊在一起看，用 `twinx()` 多開一條右邊的 y 軸：

```python
ax2 = ax1.twinx()
ax1.set_ylabel("Temperature (°C)", color="tab:red")
ax2.set_ylabel("Rainfall (mm)", color="tab:blue")
```

標籤的顏色要跟線一樣，不然沒人知道哪條線看哪一邊。也要小心：兩把尺的範圍是你選的，拉一拉就能讓兩條線看起來黏在一起，那不代表它們有關係。

## 刻度和箭頭

```python
ax.set_xticks([0, np.pi, 2 * np.pi], ["0", "π", "2π"])   # 位置，和要印的字

ax.annotate("peak",
            xy=(px, py),                 # 箭頭指到哪
            xytext=(px + 2, py + 0.1),   # 字放哪
            arrowprops=dict(arrowstyle="->"))
```

一張圖留一個箭頭就好，指著你要別人看的那一點。

notebook 把同一條指數曲線用兩把尺並排畫一次，再畫雙 y 軸、π 的刻度，和一個箭頭。
