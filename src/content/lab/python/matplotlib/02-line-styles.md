---
title: "把一條線畫到好看：顏色、線型、標記、圖例"
description: "螢幕上一藍一紅的兩條線，印成黑白只差 9 階灰，圖例等於白寫。顏色之外再給一個線索：線型、粗細、標記，選一個就夠。"
track: python
module: matplotlib
order: 2
notebook: python/matplotlib/02-line-styles.ipynb
preview: /lab/python/matplotlib/02-line-styles.webp
difficulty: 入門
tags: [matplotlib, line, color, legend]
---

## 顏色印出來剩下什麼

黑白印表機只看亮度。`tab:blue` 印出來是灰 100，`tab:red` 是灰 91，全黑到全白總共 256 階，這兩個幾乎疊在一起。`tab:orange` 亮一點，是 152，跟藍色還分得開。

不用印表機也會遇到。東亞的男生大約每 20 個就有 1 個分不太清楚紅和綠，投影機也常常把顏色洗掉。

所以規則很簡單：**拿掉顏色，還認得出誰是誰。** 送出去之前，用 `convert("L")` 印一次黑白給自己看，最快。

## 一條線有四個地方可以改

```python
ax.plot(x, y,
        color="tab:blue",    # 顏色
        linestyle="--",      # 線型：-  --  :  -.   可以縮寫成 ls
        linewidth=2.5,       # 粗細，單位是點（1/72 英吋），縮寫 lw
        marker="o")          # 每個資料點畫一個記號：o 圓、s 方、^ 三角
```

- **要分辨**：換線型或標記。資料點多的時候標記會糊成一條，每隔幾個畫一個就好：`markevery=20`。
- **要強調**：換粗細。一條粗、其他細，眼睛會先看粗的。
- **顏色**：`tab:` 開頭的十個是 matplotlib 的預設色，名字好記。`"crimson"` 這種名稱和 `"#1f77b4"` 這種色碼也都收。

什麼都不寫，matplotlib 會照預設色的順序自動換，第一條藍、第二條橘。

## 圖例

每條線畫的時候給一個 `label`，最後呼叫一次 `ax.legend()`。

```python
ax.plot(x, np.sin(x), label="sin(x)")
ax.plot(x, np.cos(x), label="cos(x)", ls="--")
ax.legend(loc="best")       # 自己挑一個比較不擋線的角落
ax.grid(True, alpha=0.3)    # 淡格線，讀數值用的
```

線不多的時候，直接把名字寫在線的尾巴旁邊會更好，讀的人不用在線和圖例之間來回對：`ax.text(x[-1], y[-1], "sin")`。

notebook 從一條線開始，一個參數一個參數加上去，最後三條線畫在同一張圖上。
