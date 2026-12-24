---
title: "梯度提升的直覺：逐步糾錯"
description: "梯度提升的核心只有一句話：每棵新樹去學「前面還差多少」，再加回去。用一條一維的曲線，一棵一棵看它補。"
track: ml
module: boosting
order: 2
notebook: ml/boosting/02-gradient-boosting.ipynb
preview: /lab/ml/boosting/02-gradient-boosting.webp
difficulty: 入門
tags: [boosting, gradient-boosting, residuals, learning-rate]
---

一開始的預測是一條平線：全部猜平均。每加一棵樹，它就去看目前還差多少，補上去一點。種到第 24 棵，線已經貼著點走，最後幾棵樹扛的板子也快要扁了，因為能補的都補完了。

「目前還差多少」叫**殘差**，就是 `y - pred`。第二棵之後的樹學的都是殘差，沒有一棵是直接學答案的。

## 三行就是整個演算法

```python
residual = y - pred                                     # 1. 還差多少
stump = DecisionTreeRegressor(max_depth=2).fit(X, residual)  # 2. 種一棵淺樹去學它
pred = pred + lr * stump.predict(X)                     # 3. 打個折，加回去
```

notebook 先用這三行手動跑三輪，再換成 sklearn 包好的 `GradientBoostingRegressor`。

名字裡的「梯度」是這樣來的：用平方誤差當 loss 的時候，殘差剛好就是 loss 對預測值的負梯度（差一個常數倍）。換成別的 loss，樹學的就是那個 loss 的負梯度，其他步驟不變，所以分類問題也能用。

## 學習率：每棵樹採納幾成

`lr` 是打折的比例。上面那格兩頭都試試看：

- 拉到 0.1，三棵樹幾乎沒動。補得慢，樹就要種得多。
- 拉到 1，再把樹加到 60 棵。MSE 很低，線卻開始抖，它把每個點的雜訊都背起來了。

所以 MSE 低不代表學得好，這裡量的是它看過的點。這份資料每個點都加了標準差 0.3 的雜訊，平方是 0.09；MSE 掉到 0.09 以下，補的就是雜訊了。實務上常用小一點的學習率配多一點的樹，再用沒看過的資料決定停在哪裡，那是第 4 堂的事。

## 拉歪一個點

圖上的每個點都可以拖，點一下就放回原位。把一個點拉得很遠，樹少的時候線不太理它；樹一多，就會有樹專門去補那一個點。梯度提升對離群值很認真，資料裡有登記錯的數字時要小心。
