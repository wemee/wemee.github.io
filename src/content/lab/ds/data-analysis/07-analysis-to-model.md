---
title: "從分析到模型 · 第一個預測器"
description: "把自己放進模型裡：三等艙、男、28 歲、獨自一人，活下來的機率 10%。只把性別那一格從 0 改成 1，變成 62%。"
track: ds
module: data-analysis
order: 7
notebook: ds/data-analysis/07-analysis-to-model.ipynb
preview: /lab/ds/data-analysis/07-analysis-to-model.webp
difficulty: 進階
tags: [data-science, scikit-learn, logistic-regression, modeling]
related: ["ml/scikit-learn/01-worldview"]
---

模型是從 712 個人身上學的，每一欄給一個**係數**。你的每個值乘上係數、加起來，再壓到 0 和 1 之間，就是機率。這個模型叫**邏輯迴歸**，名字有迴歸，做的是分類。

## 先留一些人考試

```python
X_train, X_test, y_train, y_test = train_test_split(
    X, y, test_size=0.2, random_state=42, stratify=y)
model = LogisticRegression(max_iter=1000)
model.fit(X_train, y_train)
model.score(X_test, y_test)   # 0.810
```

第一行留下 179 個人不給它看，訓練完才拿來考試。看過的題目考高分沒有意義。`stratify=y` 讓兩邊的生還比例一樣。

81.0% 算好嗎？要跟基準線比：全部猜「沒活下來」是 61.6%。模型多出來的本事是那 19 個百分點。

## 係數怎麼讀

| 欄位 | 係數 |
|---|---|
| `sex`（女性是 1） | +2.63 |
| `pclass` | −1.05 |
| `family_size` | −0.19 |
| `age` | −0.038 |
| `fare` | +0.003 |

正的把你往「活」推，負的往「死」推。`sex` 的 +2.63 可以換算成：其他欄位都一樣時，女性的**勝算**是男性的 13.9 倍（e 的 2.63 次方）。勝算是「活的機率除以死的機率」，不是機率本身，所以 10% 會變成 62%，不是 139%。

係數不能直接拿來比大小。`age` 是每多一歲 −0.038，`fare` 是每多一英鎊 +0.003，單位不一樣。30 歲的差距就是 −1.1，和差一個艙等差不多。

## 它看不到什麼

`family_size` 的係數是負的：模型認為家人越多越危險，一路到底。第 5 堂那座山它看不到，因為邏輯迴歸和相關係數一樣，每一欄只畫一條直線。想讓它看到，就把「2 到 4 人」那個新欄位餵給它，或換成會轉彎的模型，像下一堂的隨機森林。

也別把係數當成原因。票價的係數很小，不是票價不重要，是艙等已經把同一件事講掉了。模型說的是「知道這些以後怎麼猜比較準」，不是「改變這個就會改變結局」。
