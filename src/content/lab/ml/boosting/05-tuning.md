---
title: "超參數調校"
description: "XGBoost 的旋鈕太多，每一組都試不完。預算固定的時候，隨機抽常常比排成方格好，原因從側面看一眼就懂。"
track: ml
module: boosting
order: 5
notebook: ml/boosting/05-tuning.ipynb
preview: /lab/ml/boosting/05-tuning.webp
difficulty: 進階
tags: [xgboost, hyperparameter, randomized-search, optuna]
---

九次機會排成 3×3 的方格，從側面看只剩三棵樹：`learning_rate` 只試到三個值，另外六次都花在換 `subsample`，山的高度幾乎沒變。改成隨機抽，九次就有九個不同的 `learning_rate`，踩到高處的機會比較大。

你事先不知道哪個旋鈕重要。方格會把次數平均分給每一個旋鈕，隨機抽則是每一次都順便替重要的那個試一個新的值。

隨機也有手氣差的時候。拖一下 `random_state`：43 個種子裡，亂抽贏了方格 42 次，輸過 1 次。

## 用 RandomizedSearchCV

```python
param_dist = {
    "learning_rate": loguniform(0.001, 1),   # 小數點後面差很多的，用對數抽
    "subsample": uniform(0.6, 0.4),          # 從 0.6 開始，寬 0.4，也就是 0.6～1.0
    "max_depth": randint(2, 7),              # 2～6，不含 7
}
```

有兩個地方容易寫錯：`uniform(a, b)` 的 b 是寬度，不是終點；`randint(2, 7)` 抽不到 7。

給的如果是清單，它就從清單裡挑。全部都給清單的話不會重複抽，`n_iter` 又剛好等於組合數，跑出來就跟 grid search 一樣，上面那格就是這樣變成方格的。

## 先調哪一個

1. `learning_rate` 和 `n_estimators`：一起看，樹的數量交給 early stopping。
2. `max_depth`、`min_child_weight`：一棵樹能長多複雜。
3. `subsample`、`colsample_bytree`：每棵樹少看一點。
4. `reg_lambda`、`reg_alpha`：最後微調。

notebook 一次調五個旋鈕，抽 25 組，每組五折，總共訓練 125 次，最好的 CV AUC 是 0.9948。

## 讓前面的結果決定下一次試哪裡

隨機搜尋每一次都不管前面的結果。**貝氏最佳化**會記得哪裡高、哪裡低，下一次往看起來有希望的地方試。常用的套件是 `optuna`，Colab 上要自己 `pip install`。每訓練一次都很貴的時候，差別最明顯。
