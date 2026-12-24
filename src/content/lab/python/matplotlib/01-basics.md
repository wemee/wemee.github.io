---
title: "入門：figure / axes 心智模型"
description: "你下的指令，不一定畫到你看著的那一格。一張圖有兩層：一張紙叫 Figure，上面的框叫 Axes。分清楚這兩層，以後每一行都知道會畫到哪裡。"
track: python
module: matplotlib
order: 1
notebook: python/matplotlib/01-basics.ipynb
preview: /lab/python/matplotlib/01-basics.webp
difficulty: 入門
tags: [matplotlib, figure, axes, subplots]
related: ["ds/data-analysis/04-visualization"]
---

把 `axes[0].set_title` 點成 `plt.title`，標題就搬家了。寫的是同一句話，差別只在有沒有說要給誰。

## 標題為什麼會跑掉

`axes[0].set_title("sin(x)")` 有指名：給第 0 格。`plt.title("sin(x)")` 沒有指名，matplotlib 就給「現在的 Axes」。剛切完格子時，現在的 Axes 是最後切出來的那一個，所以標題跑到最右邊。

`plt.plot`、`plt.xlabel` 這些 `plt.` 開頭的畫圖指令都是同一套規則。只有一格的時候看不出差別，網路上的範例常常兩種混著寫，等到切成好幾格才出事。這個系列一律寫 `ax.` 開頭的，要給誰，看字就知道。

## 紙和框

- **Figure**：整張紙。`figsize=(9, 3.5)` 改的是紙的大小，單位是英吋。拖它的時候，格子的數量不會變。
- **Axes**：紙上的一個框，有自己的 x 軸、y 軸、刻度和標題。`subplots(2, 3)` 就是六個框。

還有一個長得很像的字 `axis`，指的是框上的單一條軸，別看錯。

## 切幾格，拿到的東西不一樣

```python
fig, ax = plt.subplots()          # 一格：ax 就是那個框
fig, axes = plt.subplots(1, 2)    # 兩格：axes 是陣列，axes[0]、axes[1]
fig, axes = plt.subplots(2, 3)    # 兩列三欄：axes[1, 0]，先列後欄
```

上面那格多寫了一行 `np.ravel(axes)`，把陣列攤成一排，才能用一個數字從 0 數到底。數過頭就會看到 `IndexError`。

## 每張圖都是這四步

```python
fig, ax = plt.subplots()   # 1. 拿一張紙和一個框
ax.plot(x, y)              # 2. 在框裡畫資料
ax.set_title("sin(x)")     # 3. 設定這個框
plt.show()                 # 4. 顯示
```

整本 notebook 從一張折線圖開始，兩種寫法各跑一次，最後切成兩格。上面那格就是它最後一段的縮短版。
