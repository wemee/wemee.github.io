---
title: "模型 414 KB，跑它的程式庫 1.4 MB"
pubDate: 2026-01-13
updatedDate: 2026-12-24
description: "為了跑一個四層的手寫辨識模型，我載了整包 TensorFlow.js。後來自己乘，程式剩 2.6 KB，一萬張考題的答案一張都沒變。倒著算一遍，還知道在 4 上面補哪一撇，它會改口說 9。"
author: "wemee (with AI assistant)"
tags: ["machine-learning", "tensorflow", "mnist", "explainability", "typescript"]
image: "/images/blog/mnist-browser-ml-cover.webp"
related: ["/tools/digit-recognition/"]
---

打開舊版的[手寫辨識](/tools/digit-recognition/)，要先等一支 1.4 MB 的 TensorFlow.js。載它來，是為了跑一個四層的小模型，模型只有 414 KB。

光看下載量，還看不出哪裡怪。程式壓得動，傳的時候剩 284 KB；模型是一大串小數，壓完還有 384 KB。差別在解開之後。我在一台 M1 上用 Node 量，把這支程式讀完、跑起來要六七十毫秒，而那四層算一遍平均不到 1 毫秒。

四層長這樣：

```
28×28 的圖
→ 卷積 16 個 3×3，縮成 14×14
→ 卷積 32 個 3×3，縮成 7×7
→ 全連接 64
→ 全連接 10，十個數字各一個機率
```

105,866 個參數，算一張圖大約 110 萬次乘法。在 M1 的 Mac 上訓練了 1.2 分鐘，MNIST 的一萬張考題答對 9,877 張，98.77%。

## 為什麼載它

我想加這個小工具的時候，條件有三個：全部在瀏覽器裡算，不架後端；手機也能用；不能只給答案，要看得到 AI 在看哪裡。

選 TensorFlow.js，是因為用 Keras 訓練的模型可以直接轉過去，遇到問題，Stack Overflow 上也找得到答案。另一個候選是 ONNX Runtime Web，我那時寫它「runtime 輕量」。這次回頭去量當時的 1.23.2 版，裡面最小的 wasm 檔是 11.4 MB。

整個工具花了一個下午，最花時間的就是「直接轉過去」。轉換工具一執行就停在這裡：

```
AttributeError: module 'tensorflow.compat.v1' has no attribute 'estimator'
```

我的模型沒有用到 estimator。是轉換工具一啟動就載入 TensorFlow Hub，TensorFlow Hub 一載入就去找 `tf.estimator`，而 TensorFlow [從 2.16 版起把它拿掉了](https://github.com/tensorflow/tensorflow/releases/tag/v2.16.1)。我裝的是 2.20。後面還有一關：Keras 3 描述模型的 JSON，跟 TensorFlow.js 要的 Keras 2 格式對不起來。

最後我自己寫了一支 Python，把 TensorFlow.js 要讀的兩個檔案直接生出來。一個 JSON 說明有哪幾層，一個二進位檔放權重。權重那個檔很單純，105,866 個數字照順序排成一列，一個 4 bytes，剛好 423,464 bytes。

## 五天後，貪吃蛇沒載程式庫

手寫辨識是一月十三日放上來的。隔天，[下樓梯](/game/stairs/)的 AI 也載了一份 TensorFlow.js。再過四天輪到[貪吃蛇](/game/snake/)，權重從 PyTorch 匯出成 JSON，這次我沒有載任何程式庫，直接在 TypeScript 裡乘：

```typescript
for (let i = 0; i < layerIndices.length; i++) {
  // （取出這一層的 weight 和 bias）
  x = matmul(weight, x);
  x = addBias(x, bias);
  if (i < layerIndices.length - 1) {
    x = relu(x); // 最後一層不做
  }
}

function matmul(weight: number[][], input: number[]): number[] {
  return weight.map(row => row.reduce((sum, w, i) => sum + w * input[i], 0));
}

function addBias(x: number[], bias: number[]): number[] {
  return x.map((v, i) => v + bias[i]);
}

function relu(x: number[]): number[] {
  return x.map(v => Math.max(0, v));
}
```

`x` 一開始是蛇看到的 28 個數字，三層走完剩四個，上下左右各一個分數，挑最高的走。

站上的三個小模型排在一起是這樣：

| | 網路 | 參數 | 權重檔 |
|---|---|---:|---:|
| 手寫辨識 | 上面那四層 | 105,866 | 423,464 bytes |
| 下樓梯 | 54→64→64→3 | 7,875 | 251,377 bytes |
| 貪吃蛇 | 28→256→256→4 | 74,244 | 1,592,644 bytes |

貪吃蛇的參數比手寫辨識少，檔案卻將近四倍大，因為 JSON 把每個數字寫成 `-0.05612082779407501` 這樣，連逗號算，平均一個 21 個字元。照手寫辨識那樣排，只要 290 KB。我省下 1.4 MB 的程式庫，自己又放了 1.5 MB 的 JSON，到現在還沒改。

## 換掉它

十二月翻新，手寫辨識和下樓梯的 TensorFlow.js 都拿掉了。權重檔本來就是自己排的，讀回來照樣切開就好。全連接層跟蛇那邊一樣是乘完加起來，只多了一個判斷，是 0 就跳過：

```typescript
h.set(b3); // 從 bias 開始加
for (let i = 0; i < FLAT; i++) {
  const v = p2[i]; // 上一層的輸出，1,568 個
  if (v) for (let j = 0, k = i * HIDDEN; j < HIDDEN; j++, k++) h[j] += v * k3[k];
}
```

卷積也是乘完加起來，多繞幾層迴圈。整份程式連註解 172 行，壓完 2.6 KB。

有沒有寫錯，拿 TensorFlow.js 當標準答案來對。同樣一萬張考題，兩邊各算一遍，答案沒有一張不同，十萬個機率裡差最多的那個，差 0.0000007。

三個模型都小，用到的層也就這幾種，自己乘得完。要是模型大到得靠 GPU，或層的種類多到寫不完，框架就值得載了。

## 倒著算

拿掉 TensorFlow.js，也少了一個 `tf.grad`。要看 AI 在看哪裡，靠的就是它：把網路倒著算一遍，就知道每個像素對答案的影響有多大。舊版把結果畫成一張紅藍的圖，紅的影響大，藍的影響小。

這一段也得自己寫，四十行左右，算在那 172 行裡。寫好以後，換了一個問法：每一格多一點墨水，9 會比 4 多占多少便宜？

![三塊 28×28 的格子。左邊是一個開口的 4，底下寫 4，100%。中間是同一個 4，周圍有紅有藍，最紅的幾格在開口頂上，靠右邊那一豎，底下寫「紅的補了像 9」。右邊的 4 在那個位置多了短短一撇，底下寫 9，99%。](/images/blog/mnist-browser-ml/four-to-nine.webp)

左邊的 4，它百分之百肯定。中間越紅的地方，補了對 9 越有利；藍的相反，補了對 4 有利。最紅的在開口頂上，照著補短短一撇，它就改口說 9，99%。人看還是 4。

我另外讓程式把十個數字各寫三種大小，一共三十個，照算出來的位置補，二十七個一筆就改口，剩下三個要兩筆。現在的手寫辨識就拿這個來玩，題目是「寫一個 4，讓它認錯」。想不出來就停筆等一下，會有別的數字伸手告訴你補哪裡。

## 它只看過擺在中間的字

圖裡的 4 擺得很正，是進網路之前先處理過的。程式在 280×280 的黑板上找出墨水的範圍，四邊各留 20 像素，補成正方形，縮成 20×20，放到 28×28 的正中間。MNIST 的圖也差不多是這樣擺的，那是[美國普查局員工和高中生寫的數字](https://web.archive.org/web/20250103144930/https://yann.lecun.com/exdb/mnist/)，每個字縮進 20×20，再把重心對到 28×28 的中間。

舊版的這篇寫過，這一步做不好，辨識率會大幅下降，當時沒有附數字。這次補量：把那一萬張考題整張往旁邊推，上下左右各推一次取平均，推兩格剩 93.5%，三格 78.9%，四格 55.8%。

## 畫一個愛心

現在去[黑板](/tools/digit-recognition/)上畫一個愛心。

它只有十個答案。最後一步把十個分數換算成加起來 100% 的機率，沒有一格留給「這不是數字」。站上示範的那個愛心，它說是 9，大約六成把握；同一個愛心縮到一半大，它反而有九成以上。

載著 1.4 MB 的時候，它也是這樣答的。
