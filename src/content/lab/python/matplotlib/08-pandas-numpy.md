---
title: "與 pandas / numpy 結合：真實資料的視覺化"
description: "同一疊訂單，加總起來 3C 墊底，算平均 3C 第一。圖沒有錯，資料也沒有動，換的只有 groupby 後面那個字。"
track: python
module: matplotlib
order: 8
notebook: python/matplotlib/08-pandas-numpy.ipynb
preview: /lab/python/matplotlib/08-pandas-numpy.webp
difficulty: 專題
tags: [matplotlib, pandas, numpy, heatmap, contour]
related: ["ds/data-analysis/01-workflow"]
---

## 換一個字，名次就倒過來

`sum` 比的是每一類**總共**賣多少，`mean` 比的是**一筆**平均多少。3C 的訂單最少，113 筆，總額就墊底；但每一筆平均 393 元，是四類裡最高的。兩張圖都對，回答的是不同的問題。

畫之前先把問題講清楚：要備貨看 `count`，要看業績看 `sum`，要看客人一次花多少看 `mean`。

## 第一名可能只是運氣

停在 `mean`，去拖第一行的門檻。平均的冠軍會一直換人，從 0 調到 1000，四類都當過第一。

因為這份訂單是假資料，四類是用同一個公式抽的，本來就沒有誰比較好。真實資料也一樣：差距很小、換個條件就翻盤，就不要拿來下結論。

## 從一列一筆，到一根長條

```python
by_cat = orders.groupby("category")["amount"].sum()   # 同一類的收成一個數字
by_cat = by_cat.sort_values(ascending=False)          # 排好再畫，比高低才輕鬆

fig, ax = plt.subplots()
by_cat.plot.bar(ax=ax)        # 畫在我給的框上
ax.set_ylabel("Amount")       # 之後就是前面七課的東西
```

`df.plot()` 不是另一套畫圖工具，它在背後叫的就是 matplotlib，畫完把 Axes 還給你。先讓 pandas 畫個大概，再用 `ax.` 慢慢修。

## 二維的陣列

一整片數字，用顏色畫：

- `ax.imshow(corr, cmap="coolwarm", vmin=-1, vmax=1)`：一格一個數字，最常拿來畫相關係數。`vmin`、`vmax` 要對稱，0 才會落在中間的灰白色。
- `ax.contourf(X, Y, Z, levels=20)`：把中間補滿的等高線。先用 `np.meshgrid` 把 x、y 展開成一片座標，算出每一點的高度，再畫。

兩種都要配 `fig.colorbar()`，沒有尺，顏色就只是顏色。

notebook 從三家分店的累積營收開始，接著是這份訂單、一張相關係數熱圖，和一張等高線圖。
