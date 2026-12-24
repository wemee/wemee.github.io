---
title: "完整專案與部署"
description: "練好一個認衣服的 CNN，存成檔案，在另一個地方載回來用。這一頁就是那個「另一個地方」。"
track: ml
module: pytorch
order: 8
notebook: ml/pytorch/08-capstone.ipynb
preview: /lab/ml/pytorch/08-capstone.webp
difficulty: 專題
tags: [pytorch, cnn, deployment, onnx, tfjs]
---

把套頭衫的兩隻袖子塗掉，它就改口說是 T 恤或襯衫。右邊那些數字不是錄好的，網路就在這一頁裡跑，你每動一刀它就重算一次。

模型練好以後要離開 notebook，有人用得到才算完成。這一堂把前七堂串起來：讀資料、搭 CNN、訓練、評分、存檔、載入。

## 帶走的是兩樣東西

點掉 `load_state_dict` 那行。網路還在，每一類卻都只猜一成。因為模型是兩樣東西合起來的：

- **結構**：有哪幾層、怎麼接。寫在 `make_model()` 的程式碼裡。
- **權重**：練出來的那些數字。`state_dict()` 就是它們，存在 `fashion_cnn.pt`。

```python
torch.save(model.state_dict(), "fashion_cnn.pt")         # 這邊：只存數字

fresh = make_model()                                     # 那邊：先蓋一個一樣的
fresh.load_state_dict(torch.load("fashion_cnn.pt"))      # 再把數字填進去
fresh.eval()                                             # 關掉 dropout
```

只存權重，所以載入的那一邊要有同一份 `make_model()`。少一層、寬度不同，`load_state_dict` 會直接報錯，告訴你哪一層對不上。

存完一定要載回來考一次。notebook 會用**一個全新的網路**，載入前先考，再載入後考，兩個分數都印出來。只考原本那個，存壞了也不會發現。

## 檔案有多大

一個參數是 32 位元，也就是 4 個 byte。notebook 的網路有 421,642 個參數，檔案約 1.7 MB。

上面這格為了讓你快點打開，用了寬度減半的版本，再把每個數字從 32 位元壓成 8 位元，只剩 106 KB。考 2,000 張測試圖，壓縮前 86.2%，壓縮後 86.3%，沒有差別。這種做法叫**量化**，手機上的模型大多做過。

## 送到哪裡去

- **ONNX**：匯出成通用格式，伺服器、手機、瀏覽器都有程式能跑。
- **放在伺服器後面**：用 FastAPI 之類的工具包成網址，別人把圖傳過來，你回答案。
- **直接在瀏覽器跑**：圖不用離開使用者的電腦。小網路只要把權重存下來，用 JavaScript 照著乘和加就行，上面這格就是這樣做的，本站的[貪吃蛇](/game/snake/)和[下樓梯](/game/stairs/)的 AI 也是。[手寫數字辨識](/tools/digit-recognition/)用的則是 TensorFlow.js。

## 它看到的只有 28×28 個亮度

它沒有「袖子」的觀念，只是在一萬張圖裡看過：兩側有長條的，通常叫套頭衫。給它一張貓的照片，它也會從十種衣服裡挑一個，說不定還很有把握。

真的要給人用之前，先想好它不認得的東西該怎麼辦。
