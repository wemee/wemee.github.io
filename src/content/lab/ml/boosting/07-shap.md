---
title: "SHAP：解釋每一個預測"
description: "模型說這個人是惡性，憑什麼？SHAP 把每一次預測拆成每個特徵各推了多少，加起來剛好等於模型的輸出。"
track: ml
module: boosting
order: 7
notebook: ml/boosting/07-shap.ipynb
preview: /lab/ml/boosting/07-shap.webp
difficulty: 進階
tags: [shap, interpretability, xgboost, explainability]
related: ["cv/deep-vision/07-grad-cam"]
---

同一個模型、同一位病人，三個特徵都到齊的時候，答案只有一個。可是「凹點」第一個進來和最後一個進來，推的量不一樣。先到的把話講完了，後到的就沒什麼好補充的。

那功勞怎麼分？**把每一種順序都走一遍，再平均。**三個特徵有六種順序，六條路的平均就是 **SHAP 值**。

## 加起來會剛好

起點是什麼特徵都不知道的時候，照訓練資料的比例平均出來的輸出。終點是模型對這個人真正的輸出。每條路都從同一點走到同一點，所以三個 SHAP 值加上起點，一定等於模型的輸出，一分不多、一分不少。

圖上的高度是 **log-odds**，還沒有換成機率的分數：0 是一半一半，正的偏良性，負的偏惡性。SHAP 對 XGBoost 分類器算出來的值，預設也是這個單位，不能直接當成幾個百分點來讀。

## 三十個特徵怎麼辦

三個特徵有 6 種順序，三十個有 2.65×10³² 種，走不完。`shap.TreeExplainer` 利用樹的結構，不用真的走，也能算出一樣的平均。

```python
explainer = shap.TreeExplainer(model)
shap_values = explainer.shap_values(X_test)   # (114, 30)：每個人、每個特徵一個值
```

notebook 用三十個特徵訓練。測試集第一筆的惡性機率很高，推得最用力的三個是 worst concave points −1.53、worst perimeter −1.29、worst texture −1.14。上面那格只拿這三個特徵重新訓練，所以數字不同。

## 跟 feature_importances_ 的差別

- `feature_importances_`：整個模型一個特徵一個數字，說不出往哪邊推，也說不出這個人為什麼這樣。
- SHAP：每個人、每個特徵都有一個帶正負的值。把所有人疊在一起畫，就是 notebook 裡的 **beeswarm** 圖，每個點是一個人，顏色是特徵值的高低。

## 它解釋的是模型

SHAP 說的是**模型**怎麼用這些特徵，不是病因。半徑、周長、面積量的幾乎是同一件事，模型用了哪一個，功勞就分給誰；換個亂數種子重新訓練，分法可能就變了。
