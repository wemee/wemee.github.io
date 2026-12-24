---
title: "遷移學習 · 站在 ImageNet 的肩上"
description: "從零訓練要幾萬張圖。遷移學習借一個看過 ImageNet 的網路，凍住它，只換掉最後一層來訓練。這堂課看它省了多少，也看同一個網路沒看過世界時差多少。"
track: cv
module: deep-vision
order: 3
notebook: cv/deep-vision/03-transfer-learning.ipynb
preview: /lab/cv/deep-vision/03-transfer-learning.webp
difficulty: 進階
tags: [cv, transfer-learning, resnet, imagenet]
related: ["ml/pytorch/07-transfer-learning"]
---

十個類別，每類只給一張照片。看過 ImageNet 的 ResNet-18 換上新頭，100 張考題答對 51 張。同一個網路、同樣的考題，把權重換成亂數，只對 14 張；用猜的平均是 10 張。

差別全在那個凍住的部分。它在 ImageNet 的 128 萬張照片上學會了邊緣、質地、輪子、眼睛，新頭只要學「這些東西湊在一起，在你這裡叫什麼名字」。

## 四行就做完

1. `resnet18(weights=ResNet18_Weights.DEFAULT)`：載入模型和訓練好的權重。
2. `p.requires_grad = False`：把所有參數凍住。
3. `model.fc = nn.Linear(512, 10)`：換一顆新的頭。會動的只有這 5,130 個參數，另外 1,118 萬個都不動。
4. 最佳化器只拿 `model.fc.parameters()`。

圖要照 ImageNet 的規矩準備：放大到 224，用 ImageNet 的平均和標準差正規化。

## 凍住了，所以可以偷懶

backbone 不會變，同一張圖每次算出來的 512 個數字也就一樣。先算好存起來，之後只訓練那顆頭，幾秒就練完。上面那格就是這樣才塞得進瀏覽器。不過要是加了隨機的資料增強，每次的圖都不同，就不能只算一次。

## 一個 notebook 裡沒說的細節

`requires_grad = False` 只擋住梯度。訓練迴圈裡的 `model.train()` 還是會讓 BatchNorm 更新它記住的平均和變異數，backbone 其實沒有完全凍住。想要全凍，呼叫完 `model.train()`，再對 `fc` 以外的部分呼叫 `.eval()`。

## 接下來可以做什麼

- 每類 20 張、一共 200 張，拿 1,000 張來考大約對 74%。圖變多了，就把後面幾層也解凍，用小很多的學習率一起練，這叫 fine-tuning。
- 你的圖和一般照片差越多，借來的東西越不管用。X 光片、衛星圖就是這種，要多解凍幾層，或找同領域的預訓練模型。
