---
title: "scikit-learn 的世界觀"
description: "鄰居、機率、是非題、支援向量，四種完全不同的想法，在 scikit-learn 裡寫起來只差一行。同一朵花問四個模型，它們的答案卻不一樣。"
track: ml
module: scikit-learn
order: 1
notebook: ml/scikit-learn/01-worldview.ipynb
preview: /lab/ml/scikit-learn/01-worldview.webp
difficulty: 入門
tags: [scikit-learn, estimator, iris, train-test-split, KNN]
related: ["ds/data-analysis/07-analysis-to-model"]
---

上面那朵花瓣 5.0 × 1.6 公分的花，KNN 和決策樹說是 versicolor，邏輯迴歸和 SVC 說是 virginica。程式只改了第一行，下面 `fit`、`predict`、`score` 一個字都沒動。

scikit-learn 有兩百個左右的模型和工具，全部照這個樣子寫。學會這一套，之後七堂課換的都只是第一行。

## 三個動詞

- `fit(X, y)`：給它題目和答案，讓它學。
- `predict(X)`：給它沒看過的題目，它回答。
- `transform(X)`：把資料變個樣子。只有前處理的工具才有，第 4 堂會用到。

題目叫 `X`，是一張表，一列一朵花、一欄一個特徵。答案叫 `y`，一朵花一個數字。大寫小寫是慣例，看別人的程式也都這樣寫。

## 考試不能考背過的

```python
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.25, random_state=42, stratify=y
)
```

150 朵花切成兩份：112 朵拿來學，38 朵藏起來，最後才考。模型要是拿背過的題目來考，把答案記住就滿分了，遇到新的花照樣不會。

`stratify=y` 讓兩份裡三個品種的比例一樣，分類問題幾乎都該加。

## 分數一樣，不代表想法一樣

KNN、邏輯迴歸和 SVC 在這 38 朵上都是 94.7%，決策樹是 92.1%，只差一朵。可是看上面的底色，四個模型切開平面的方式完全不同：有的是斜的，有的只切橫的和直的。

分數只告訴你考得怎樣，沒告訴你它怎麼想。每一堂都會把「它怎麼想」畫出來。

## 有答案，和沒有答案

有 `y` 可以學的，叫**監督式學習**。猜的是種類就叫**分類**，猜的是數字就叫**迴歸**。沒有 `y`、只能從資料自己的長相找規律的，叫**非監督式學習**，第 6 堂會碰到。

整本 notebook 用全部四個特徵，KNN 的準確率是 97.4%。跑完以後把 KNN 換成 `LogisticRegression`，看看下面是不是真的都不用改。
