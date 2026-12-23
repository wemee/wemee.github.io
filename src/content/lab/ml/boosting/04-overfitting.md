---
title: "過擬合控制與 early stopping"
description: "樹種太多，模型會從學規律變成背雜訊。early stopping 盯著沒看過的資料，連續幾棵沒進步就停，回到最好的那一棵。"
track: ml
module: boosting
order: 4
notebook: ml/boosting/04-overfitting.ipynb
preview: /lab/ml/boosting/04-overfitting.webp
difficulty: 進階
tags: [xgboost, early-stopping, regularization, overfitting]
---

樹人只看得到腳下的路，不知道前面還有沒有更低的地方。`early_stopping_rounds=1` 的時候，才往上踩一步它就回頭，停在半山腰的小坑。耐心多一點，它會忍過小坡，走到真正的谷底。

它走的那條路是**驗證集**的 logloss：拿一批訓練時沒看過的人來考，每多一棵樹就考一次。右上角的訓練 logloss 不管種幾棵都在掉，光看它，你永遠不知道該停。

## 資料要切成三份

- **訓練集**：拿來種樹。
- **驗證集**：拿來決定停在第幾棵、參數要用哪一組。
- **測試集**：全部決定好之後，只考一次。

驗證集被你拿來挑過答案，成績就會偏好看，所以才需要第三份。第 8 堂會看到偏多少。

## 兩個設定

```python
model = XGBClassifier(
    n_estimators=1000,          # 上限，給大一點
    early_stopping_rounds=20,   # 連續 20 棵沒有更低就停
    eval_metric="logloss",
)
model.fit(X_train, y_train, eval_set=[(X_val, y_val)])
model.best_iteration            # 最低的那一棵，從 0 開始數
```

`eval_set` 放好幾組的時候，看的是**最後一組**。notebook 放了訓練和驗證，驗證排在後面，順序反過來就會盯錯人。

停下來之後，`predict` 會自動只用到 `best_iteration` 那一棵，不用自己砍樹。

耐心要給多少，跟學習率有關。學習率小，每棵樹只動一點點，曲線比較長，中間的小坡也比較長，耐心就要多給。

## 其他壓住過擬合的旋鈕

| 參數 | 做什麼 |
| --- | --- |
| `subsample` | 每棵樹只看一部分的人，例如 0.8 |
| `colsample_bytree` | 每棵樹只看一部分的特徵 |
| `reg_lambda`、`reg_alpha` | 壓小葉子的值，上一堂講過 |
| `min_child_weight` | 葉子的 H 至少要這麼大才准切。它算的是份量，不是人數 |
