---
title: "訓練迴圈"
description: "清、算、推、走，四行程式轉兩百圈，網路就學會了。拿掉其中一行，看它會怎麼壞。"
track: ml
module: pytorch
order: 3
notebook: ml/pytorch/03-training-loop.ipynb
preview: /lab/ml/pytorch/03-training-loop.webp
difficulty: 入門
tags: [pytorch, training, optimizer, loss, backprop]
related: ["rl/from-scratch/03-dqn"]
---

點掉 `optimizer.zero_grad()`，loss 降了幾圈就開始亂衝，最後 300 個點全部猜成同一類，所以只對一半。程式沒有報錯，照樣跑完兩百圈，只是越學越糟。這是寫訓練迴圈最常見、也最難發現的錯。

## 四拍各做什麼

| 拍 | 程式 | 做什麼 |
| --- | --- | --- |
| 清 | `optimizer.zero_grad()` | 倒掉上一圈的梯度 |
| 算 | `loss = criterion(model(X), y)` | 往前算一次，看錯多少 |
| 推 | `loss.backward()` | 倒著算，每個參數各要負多少責任 |
| 走 | `optimizer.step()` | 每個參數照梯度挪一小步 |

**loss** 是一個數字，越小代表錯得越少。分類用的 `CrossEntropyLoss` 不只看對錯，也看把握：很有把握地答錯，罰得最重。

## 為什麼一定要清

`backward()` 是把新的梯度**加進** `.grad`，不是蓋過去。不清的話，第 50 圈的那一步還帶著前面 49 圈的方向，該轉彎的時候轉不過來，就一直衝過頭。

會這樣設計是有用處的。圖太大、記憶體一次塞不下時，可以分幾小批各做一次 `backward()`，讓梯度自己加起來，再 `step()` 一次。這叫**梯度累積**。

## 看 loss 就知道哪裡壞了

- **一條水平線**：根本沒在學。少了 `backward()` 或 `step()` 都是這樣，兩百圈都停在 0.695。
- **停在很眼熟的數字**：平均亂猜的 loss 是 ln(類別數)。兩類是 0.693，十類是 2.303。看到它就先懷疑資料或標籤沒對上。
- **往下掉，但很慢**：`lr` 太小。拖到 0.001，兩百圈走完還在半路。
- **上上下下一直抖**：`lr` 太大。拖到 1 就看得到，換一組初始值可能剛好學會，也可能整個壞掉。

**學習率** `lr` 是一步跨多大，通常是第一個要調的數字。Adam 從 0.001 開始試多半不會錯；這裡的網路很小，才用得了 0.05。

## 順手養成的習慣

算準確率、畫圖的時候，用 `with torch.no_grad():` 包起來。那時不需要梯度，不記錄會比較快，也省記憶體。

notebook 跑的是同一份資料、同一個網路，兩百圈後 98.7%，最後把彎曲的邊界畫出來。
