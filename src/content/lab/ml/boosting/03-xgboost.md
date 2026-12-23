---
title: "XGBoost 上手"
description: "XGBoost 用的還是熟悉的 fit 和 predict，多了一件事：人數少的葉子，說話會自動變小聲。跑出第一個 XGBoost 模型，看懂它的正則化在做什麼。"
track: ml
module: boosting
order: 3
notebook: ml/boosting/03-xgboost.ipynb
preview: /lab/ml/boosting/03-xgboost.webp
difficulty: 進階
tags: [xgboost, gradient-boosting, regularization]
---

把 `reg_lambda` 拉到 8，兩百多人的格子還是一樣大聲，只有五個人的格子就只剩一成多的音量。沒有人告訴它哪一格不可靠，它只是在每一格都多坐進同樣幾個不表態的影子：人多的沒感覺，人少的就被沖淡了。

這個設定叫 **L2 正則化**，XGBoost 預設就開著，`reg_lambda=1`。

## 葉子的值怎麼算

每一片葉子的值是 `-G / (H + λ)`：

- **G**：這片葉子裡每個人還差多少，全部加起來。
- **H**：這片葉子的份量。每個人算 `p(1-p)`，p 是模型目前給他的機率。
- **λ**：就是 `reg_lambda`，那些影子。

λ 是固定的數字，H 大的葉子不痛不癢，H 小的葉子就被壓下去。第一棵樹裡每個人的 `p(1-p)` 都一樣，大約 0.23，所以 λ＝1 差不多是多坐 4 個人。

λ 也會影響要不要切、切在哪裡。拉到 8，有的格子會換一批人，就是因為切點換了。

## 跟 sklearn 的 GradientBoosting 差在哪

- **有正則化**：`reg_lambda`（L2）和 `reg_alpha`（L1）。
- **連切點都看 H**：sklearn 找切點時只看「還差多少」，算葉子的值才用到 H；XGBoost 兩邊都用。
- **先分箱再找切點**：把數值分成最多 256 箱，每次只試箱子的邊界，資料大的時候省很多時間。
- **缺值不用先補**：每一刀都會學缺值該往左還是往右。

sklearn 後來也有 `HistGradientBoostingClassifier`，一樣分箱、有 L2、能吃缺值。要比較的話，拿它來比才公平。

## 最先調這三個

| 參數 | 控制什麼 | 記法 |
| --- | --- | --- |
| `n_estimators` | 種幾棵樹 | 太多會開始背雜訊 |
| `learning_rate` | 每棵樹採納幾成 | 減半的話，樹大約要加倍 |
| `max_depth` | 每棵樹最多幾層 | 越深，一棵樹能同時看越多特徵 |

notebook 用 300 棵、學習率 0.1、深度 3，測試準確率 0.965，也就是 114 個人錯 4 個。上面那格不管 λ 怎麼拖，準確率都只差一兩個人：這份資料很乾淨，λ 救不了多少。雜訊多、葉子小的時候，它才看得出差別。
