---
title: "LightGBM 與 CatBoost"
description: "LightGBM 和 XGBoost 都是梯度提升，預設的長樹方式不一樣：一個專挑最賺的葉子切，一個一層一層切。自己切七刀，看看差在哪。"
track: ml
module: boosting
order: 6
notebook: ml/boosting/06-lightgbm.ipynb
preview: /lab/ml/boosting/06-lightgbm.webp
difficulty: 進階
tags: [lightgbm, catboost, xgboost, benchmark]
---

一樣八片葉子，一層一層切剩 21.9% 的錯，每次都挑最賺的那片切只剩 19.3%。代價是樹長歪了：有的葉子兩刀就停，有的切到第四層。

這兩種長法有名字：

- **level-wise**：這一層都切完，才往下一層。XGBoost 預設這樣長。
- **leaf-wise**：看所有的葉子，哪一片切下去錯會少最多，就切哪一片。LightGBM 這樣長。

## 什麼時候沒差

把 `n_informative` 從 2 換成 15，兩種長法就幾乎一樣了。有用的欄位只有兩個的時候，難分的人集中在少數幾片葉子，挑著切很划算；有用的欄位很多，每片葉子都差不多難，先切誰都一樣。

notebook 用的就是 15 那一份：四萬筆、五十個欄位，各種 300 棵樹。跑出來 XGBoost 1.97 秒、準確率 0.977，LightGBM 2.09 秒、準確率 0.976，兩邊差不多。

LightGBM 剛出來的時候快很多，靠的是先把數值分箱再找切點。後來 XGBoost 也加了同樣的做法，2.0 版起是預設。現在誰比較快，要看你的資料和電腦，把兩個都跑一次最準。

## 換過去要注意的參數

| XGBoost | LightGBM |
| --- | --- |
| `max_depth`<br>樹最多幾層，預設 6 | `num_leaves`<br>葉子最多幾片，預設 31 |
| `min_child_weight`<br>葉子的份量（H）至少要多少，預設 1 | `min_child_samples`<br>葉子裡至少要幾個人，預設 20 |
| `grow_policy`<br>改成 `lossguide` 就一樣挑著切 | 不用設，本來就挑著切 |

leaf-wise 會一直往同一個地方鑽，資料少的時候容易替幾個人長出一條很深的路。用 LightGBM 先顧 `num_leaves`，資料小就調低。

## CatBoost 在哪裡

第三個常見的套件是 **CatBoost**，專長是類別欄位。城市、職業這種文字欄位可以直接丟進去，不用先做 One-Hot。它預設長的樹又是另一種：同一層的每一片葉子都用同一個條件切。notebook 沒有裝它，Colab 上 `pip install catboost` 就能試。

三個套件的用法都是 `fit` 和 `predict`，換一個試試看的成本很低。
