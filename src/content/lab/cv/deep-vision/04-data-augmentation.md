---
title: "資料增強 · 對抗過擬合"
description: "把訓練圖隨機裁一裁、翻一翻、調個色，模型每一輪看到的都不一樣，就比較難死背。這堂課看它怎麼對付過擬合，也看它什麼時候會害你把標籤變成錯的。"
track: cv
module: deep-vision
order: 4
notebook: cv/deep-vision/04-data-augmentation.ipynb
preview: /lab/cv/deep-vision/04-data-augmentation.webp
difficulty: 進階
tags: [cv, data-augmentation, overfitting, regularization]
related: ["ml/pytorch/05-regularization"]
---

狗翻過來還是狗，調成綠色也還是狗。紅燈調成綠色，就不是紅燈了，標籤卻還寫著「紅燈」。

資料增強只有一條規則：**改了圖，答案不能變**。會不會變，看的是你的題目，不是圖。

## notebook 做的三件事

- `RandomCrop(32, padding=4)`：四周補 4 個像素的黑邊，再隨機裁回 32×32。東西會往旁邊挪一點。
- `RandomHorizontalFlip()`：一半的機會左右翻。
- `ColorJitter(0.2, 0.2, 0.2)`：亮度、對比、飽和度各自隨機加減兩成。它的第四個參數 `hue` 會轉色相，預設是 0，也就是不轉。

每次把圖拿出來都重新擲一次骰子，所以同一張圖，每一輪看到的都不同。圖沒有變多，是模型很難再把它背起來。

## 什麼題目不能用什麼

- 紅綠燈、交通號誌、分辨花的品種：不要轉色相。
- 手寫字、路牌上的箭頭、左右有別的 X 光片：不要左右翻。
- 目標很小、又常在角落：裁切不要開太大，會把它裁掉。

動手之前，印 24 張出來用眼睛看一遍。這比任何規則都可靠。

## 它在對付什麼

訓練集考得很好、測試集考很差，叫**過擬合**：模型把訓練圖背起來了。增強讓它背不起來，只好去找裁掉一角、暗一點也還在的特徵。

所以加了增強，**訓練**準確率通常會變低。這很正常，題目變難了。要看的是測試準確率，和兩者之間的差距。

## 只加在訓練集

測試集要保持原樣。每次考的題目都不一樣，分數就不能拿來比。notebook 因此準備了兩條：`train_aug` 給訓練，`test_plain` 給測試。
