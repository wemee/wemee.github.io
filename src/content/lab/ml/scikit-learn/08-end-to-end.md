---
title: "完整流程實戰"
description: "答案是丟銅板丟的，根本沒有規律。試一百組設定、挑最高分的，還是挑得出七成。測試集就是為了拆穿這件事才留的。"
track: ml
module: scikit-learn
order: 8
notebook: ml/scikit-learn/08-end-to-end.ipynb
preview: /lab/ml/scikit-learn/08-end-to-end.webp
difficulty: 專題
tags: [scikit-learn, pipeline, gridsearch, end-to-end, workflow]
---

每一組設定的驗證分數都有運氣，在五成上下跳。試得越多，最高的那個就越高。我們丟了 31 批銅板，一百組裡的最高分平均是 71%，拆開測試集平均是 50%，剛好就是亂猜。

最高分這個數字，選的時候已經用掉了，不能再拿來當成績。

## 六個步驟

1. **看資料**：幾筆、幾欄、各類幾個、有沒有缺。
2. **切開**：測試集先封起來。
3. **組 Pipeline**：前處理和模型綁在一起，資料不會洩漏。
4. **交叉驗證加調參數**：只用訓練集，試多少次都可以。
5. **拆封**：測試集只考一次，這才是可以拿去報告的分數。
6. **解讀**：錯在哪裡，靠哪幾欄。

順序最重要的是第 2 步和第 5 步。拆開以後覺得不滿意、回頭再調一次，測試集就變成驗證集了，封條貼不回去。

## 讓程式自己試

```python
param_grid = {
    "clf__n_estimators": [100, 300],
    "clf__max_depth": [None, 5, 10],
}
grid = GridSearchCV(pipe, param_grid, cv=5, scoring="roc_auc", n_jobs=-1)
```

2 × 3 是 6 組，每組做 5 折，總共訓練 30 次，最後再用全部訓練資料把最好的那組重學一遍。`clf__` 兩條底線的意思是「Pipeline 裡叫 `clf` 的那一步」。

notebook 用乳癌資料，只試 6 組，而且訊號很強，所以交叉驗證的 AUC 0.989 和測試集的 0.993 差不多。試幾組就好、資料又夠多的時候，這個落差很小。資料少、設定多，就會像上面的銅板。

## 讀混淆矩陣

scikit-learn 的混淆矩陣，**一列是一種真的答案，一欄是一種預測**，第一個是 malignant。所以最危險的「惡性說成良性」在**右上角**，不是左下角。這次是 3 個，也就是 42 個惡性裡抓到 39 個，recall 0.93。

想再往上拉，第 5 堂的門檻就用得上了。

## 接下來

這條 Pipeline 裡的 `StandardScaler` 其實可以拿掉，隨機森林不在乎單位。留著是因為把 `clf` 換成 `LogisticRegression(max_iter=5000)` 的時候就需要它。

換完跑一次，再換成你自己的 CSV，六個步驟一個都不用改。
