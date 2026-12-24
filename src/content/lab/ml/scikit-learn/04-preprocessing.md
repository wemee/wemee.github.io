---
title: "前處理與 Pipeline"
description: "一瓶酒有兩個數字，酒精差 3 度，脯胺酸差 1000。KNN 把它們當成同一種單位去量距離，結果只看得到脯胺酸。"
track: ml
module: scikit-learn
order: 4
notebook: ml/scikit-learn/04-preprocessing.ipynb
preview: /lab/ml/scikit-learn/04-preprocessing.webp
difficulty: 進階
tags: [scikit-learn, preprocessing, pipeline, standardscaler, data-leakage]
related: ["ds/data-analysis/05-feature-engineering"]
---

模型不知道什麼是單位。酒精 12 度和 14 度喝起來差很多，在它眼裡只差 2；脯胺酸 560 和 660 差了 100，它就覺得遠得多。

加一行 `StandardScaler()`，那條線才散成一片，準確率從 64.4% 變成 84.4%。

## 標準化只做兩件事

每一欄先減掉自己的平均，再除以自己的標準差。做完以後每一欄的平均都是 0、標準差都是 1，誰也不會因為單位大就比較大聲。

靠距離或靠內積的模型都需要，像 KNN、SVM、加了懲罰項的邏輯迴歸、神經網路。決策樹不需要，它一次只看一欄，乘以多少都切在同一個地方。

## 平均要跟誰算

```python
scaler = StandardScaler().fit(X_train)   # 只 fit 訓練集！
X_train_scaled = scaler.transform(X_train)
```

平均和標準差也是從資料學來的，所以只能跟訓練集學。拿全部的資料去算，測試集就先被偷看到一點，這叫**資料洩漏**。

標準化洩漏通常只差一點點。換成「先看著答案挑出最有用的欄位，再切訓練和測試」，分數就會高得很離譜，上線才現形。規則不分大小，記一條就好：**`fit` 只能看訓練集**，測試集只能 `transform`。

## Pipeline 幫你守規矩

把標準化和模型串成一個物件，對它 `fit`，它就只用訓練集算平均；對它 `predict`，它就拿剛剛算好的平均去換算新的資料。順序不會錯，也不會忘。

串起來的還是一個普通模型，一樣有 `fit`、`predict`、`score`，後面要交叉驗證、要自動調參數，整條丟進去就好。

## 欄位有數字也有文字

「台北、台南、高雄」沒辦法取平均。`OneHotEncoder` 把它拆成三欄，是哪個城市那一欄就填 1。`ColumnTransformer` 讓數字欄走標準化、文字欄走 one-hot，再合成一張表。

跑完 notebook，把 KNN 換成 `SVC()`，看標準化對它有沒有幫助。
