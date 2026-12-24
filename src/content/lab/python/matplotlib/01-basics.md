---
title: "入門：figure / axes 心智模型"
description: "搞懂 matplotlib 畫圖時到底是誰在畫、畫在哪裡。建立 Figure 與 Axes 的正確心智模型，後面所有功能你都能自己推出來。"
track: python
module: matplotlib
order: 1
notebook: python/matplotlib/01-basics.ipynb
preview: /lab/python/matplotlib/01-basics.webp
difficulty: 入門
tags: [matplotlib, figure, axes, subplots]
related: ["ds/data-analysis/04-visualization"]
---

剛才那張白紙叫 **Figure**，你切出來的每個框叫 **Axes**。matplotlib 的每一張圖都是這兩層，分不清楚，後面就會一直畫到別格去。

## 紙和框

- **Figure**：整張紙。`figsize=(9, 3.5)` 改的是紙的大小，單位是英吋。你拖它的時候，格子的數量不會變。
- **Axes**：紙上的一個框，有自己的 x 軸、y 軸、刻度和標題。`subplots(2, 3)` 就是六個框。

還有一個長得很像的字 `axis`，指的是框上的單一條軸，別看錯。

## 切幾格，拿到的東西不一樣

```python
fig, ax = plt.subplots()          # 一格：ax 就是那個框
fig, axes = plt.subplots(1, 2)    # 兩格：axes 是陣列，axes[0]、axes[1]
fig, axes = plt.subplots(2, 3)    # 兩列三欄：axes[1, 0]，先列後欄
```

上面那格多寫了一行 `np.ravel(axes)`，把陣列攤成一排，才能用一個數字從 0 數到底。數過頭就會看到 `IndexError`。

## 為什麼不要寫 plt.title

把 `axes[0].set_title` 點成 `plt.title`，標題就跑到最後一格去了。`plt.` 開頭的寫法都是對「現在的 Axes」下指令，而剛切完格子時，現在的 Axes 是最後切出來的那一個。

只有一格的時候看不出差別，所以網路上的範例常常兩種混著寫。這個系列一律寫 `ax.plot()`、`ax.set_title()`，要給誰，看字就知道。

## 每張圖都是這四步

```python
fig, ax = plt.subplots()   # 1. 拿一張紙和一個框
ax.plot(x, y)              # 2. 在框裡畫資料
ax.set_title("sin(x)")     # 3. 設定這個框
plt.show()                 # 4. 顯示
```

整本 notebook 從一張折線圖開始，兩種寫法各跑一次，最後切成兩格。上面那格就是它最後一段的縮短版。
