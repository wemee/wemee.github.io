---
title: "迴歸：預測連續數值"
description: "一條線穿過每一個點，R² 滿分。拿它沒看過的資料來考，分數變成負的，比每題都猜平均還爛。"
track: ml
module: scikit-learn
order: 3
notebook: ml/scikit-learn/03-regression.ipynb
preview: /lab/ml/scikit-learn/03-regression.webp
difficulty: 入門
tags: [scikit-learn, regression, linear-regression, polynomial, metrics]
---

分類是猜哪一種，**迴歸**是猜一個數字：房價、氣溫、銷售額。程式還是 `fit` 和 `predict`，換的是打分數的方法。

## 兩種分數

- **MSE**：猜的和真的差多少，平方以後取平均。越小越好，但單位是平方過的，只能在同一份資料裡比。
- **R²**：跟「每題都猜平均」比，好了多少。1 是全對，0 是跟猜平均一樣，**比猜平均還差就是負的**。

`degree=9` 的時候，看過的 10 筆 R² 是 1.00，沒看過的 70 筆是 −1.29。

## 直線模型怎麼畫得出彎的線

```python
poly = make_pipeline(PolynomialFeatures(degree=2), LinearRegression())
```

`PolynomialFeatures` 把一欄 `x` 變成三欄：1、`x`、`x²`。後面接的還是同一個 `LinearRegression`，它只是幫每一欄找一個係數。彎的是特徵，模型還是線性的。

`degree` 就是最多到幾次方。10 個點配 9 次多項式，有 10 個係數可以調，剛好每一點都穿得過去。它記住了每一點的雜訊，中間沒有點的地方就亂甩。

這份資料本來就是二次曲線加雜訊造出來的，所以 2 次考得最好。真的資料不會告訴你答案是幾次，只能留一份沒看過的來考。

## 看剩下來的

真的值減掉猜的值，叫**殘差**，就是上面那些小直線。把殘差全部畫出來，可以看出模型漏了什麼：

- 上上下下沒有規律，剩下的大概都是雜訊。
- 排成一條彎的，表示該彎的地方沒彎到。
- 一邊窄一邊寬，像喇叭，表示數字越大它越沒把握。

一個 R² 看不出這些。notebook 會先用一份直線的資料跑一遍：真的斜率是 2.5，模型學到 2.60。

跑完把 notebook 裡的 `degree` 也加到 10。那邊拿全部 80 筆去學，線就乖很多：資料夠多，高次方也沒有空間亂甩。
