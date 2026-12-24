---
title: "特徵工程 · 把原始欄位變成模型的養分"
description: "家庭人數和生還的相關係數只有 0.02，看起來沒用。畫出來卻是一座山：2 到 4 個人的家庭活得最多，圈對範圍就變成 0.28。"
track: ds
module: data-analysis
order: 5
notebook: ds/data-analysis/05-feature-engineering.ipynb
preview: /lab/ds/data-analysis/05-feature-engineering.webp
difficulty: 進階
tags: [data-science, feature-engineering, encoding, scaling]
related: ["ml/scikit-learn/04-preprocessing"]
---

相關係數只會畫一條直線。家庭人數從 1 往上，生還率先升後降，直線從中間穿過去，幾乎是平的，於是它說 0.02。換成「是不是 2 到 4 人的家庭」這個是非題，同一份資料馬上變成 0.58 對 0.29。

這種從舊欄位算出新欄位的工作叫**特徵工程**。沒有多蒐集任何資料，只是換個方式問。

## 算出新欄位

```python
feat["family_size"] = feat["sibsp"] + feat["parch"] + 1
feat["is_alone"] = (feat["family_size"] == 1).astype(int)
```

`sibsp` 是同行的手足和配偶，`parch` 是父母和子女，加 1 是自己。兩欄分開看都不清楚，加起來才是「這家有幾個人」。上面把 `+ feat["parch"]` 點掉試試，怎麼圈都到不了 0.28。

notebook 用的是最簡單的切法 `is_alone`：獨自上船 30%，有伴 51%。

## 文字換成數字

模型只會算數學，`"female"` 要先變成數字。

- **兩種值**：直接換成 0 和 1，`map({"male": 0, "female": 1})`。
- **三種以上、沒有順序**：用 `pd.get_dummies` 一種值開一欄，叫 **one-hot**。三個港口不要編成 0、1、2，那樣等於告訴模型 Queenstown 是 Cherbourg 的兩倍。

## 尺度拉到一樣

`age` 從 0 到 80，`fare` 從 0 到 512。靠距離或係數大小做事的模型會被大數字帶著走，`StandardScaler` 把每一欄都變成平均 0、標準差 1。決策樹和隨機森林只問「大於還是小於」，不需要這一步。

要接模型時，縮放的平均和標準差只能從訓練資料算，不能偷看測試資料。做法在 [scikit-learn 第 4 堂](/lab/ml/scikit-learn/04-preprocessing/)。

## 圈得太漂亮要小心

2 到 4 這個範圍，是看著答案挑出來的。試了幾十種圈法，總會有一種特別好看，換一批人不一定還成立。

所以新欄位要過兩關：說得出道理（有家人互相照應，人太多又走不快，這也只是猜測），還有在沒看過的資料上一樣有用。下一堂先看怎麼判斷一個差距是不是運氣。
