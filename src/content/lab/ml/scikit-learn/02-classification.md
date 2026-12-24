---
title: "分類：把決策邊界畫出來"
description: "有人把一朵花的標籤貼錯了。只問一個鄰居的模型，會把 6% 的平面一起猜錯；問九個，那塊地幾乎就收回來了。"
track: ml
module: scikit-learn
order: 2
notebook: ml/scikit-learn/02-classification.ipynb
preview: /lab/ml/scikit-learn/02-classification.webp
difficulty: 入門
tags: [scikit-learn, classification, KNN, logistic-regression, decision-boundary]
---

模型看到一朵新的花，只做一件事：看它落在平面的哪一塊。塊和塊的交界叫**決策邊界**，上面那些海岸線就是。

## KNN 是問鄰居

**KNN** 沒有公式。要猜一朵新花，就找出離它最近的 `n_neighbors` 朵，少數服從多數。

只問一個的時候，每朵花都管著自己周圍那一小塊。標籤貼錯，那一塊就跟著錯。問九個的時候，一個人說謊，會被另外八個投票投掉。

## 太少和太多都不好

把 `n_neighbors` 從頭拖到尾，盯著「沒看過的花」：1 個是 65.8%，9 個是 81.6%，問到 75 個又掉回 60.5%，問完全部 112 個就只剩一種答案。

- 問太少，地圖碎成很多小島，連雜訊都照單全收，叫 **overfitting**。
- 問太多，該有的彎都被磨平，叫 **underfitting**。

中間哪裡最好，沒有公式，只能試。第 8 堂會讓程式自己試，也會看到試太多次的下場。

## 邊界長怎樣，是模型先決定的

```python
xx, yy = np.meshgrid(np.linspace(x_min, x_max, 300),
                     np.linspace(y_min, y_max, 300))
Z = model.predict(np.c_[xx.ravel(), yy.ravel()]).reshape(xx.shape)
ax.contourf(xx, yy, Z, alpha=0.3, cmap="viridis")
```

畫法很笨：在平面上鋪 300 × 300 個點，一個一個問模型，再照答案塗色。只要有 `predict`，什麼模型都能這樣畫。

notebook 會把 KNN 和**邏輯迴歸**擺在一起。邏輯迴歸名字裡有迴歸，做的卻是分類，而且它的邊界永遠是直線，資料再怎麼彎它都不彎。它沒有比較笨：資料本來就差不多能用直線分開的時候，它又快又穩，兩個模型在花瓣上的準確率一樣是 94.7%。

跑完以後，把 `iris.data[:, 2:4]` 改成 `[:, 0:2]`，從花瓣換成花萼。那就是上面這張比較難分的地圖。
