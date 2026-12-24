---
title: "用 GPU 加速"
description: "同樣把兩個矩陣乘起來，小的時候 CPU 快幾十倍，大到幾百格見方才換 GPU 贏。順便學會把模型搬上 GPU，還有怎麼量時間才不會被騙。"
track: ml
module: pytorch
order: 6
notebook: ml/pytorch/06-gpu.ipynb
preview: /lab/ml/pytorch/06-gpu.webp
difficulty: 進階
tags: [pytorch, gpu, cuda, mps, performance]
---

把 `4000` 拖到 `64`，GPU 就輸了，而且輸得很難看：CPU 早就算完，它還在準備。

叫 GPU 做事有一筆固定的開銷，要把工作排進去、叫醒它、等它回報。在一台 M1 的 Mac 上量，光這一趟就要 0.2 毫秒左右。64×64 的矩陣，CPU 用不到 0.01 毫秒就乘完了。

邊長加倍，乘法的次數變成 8 倍。矩陣一大，那 0.2 毫秒就不算什麼了，換成比誰能同時算得多，這是 GPU 的強項。兩條線在 512 和 1024 之間交叉。

這台到了 4000 也只快 2 倍，因為 Apple 晶片的 CPU 裡，本來就有專門算矩陣的單元。量的時候它還在忙別的，所以倍數看個大概就好。

## 為什麼神經網路用 GPU

全連接層是矩陣相乘，卷積層也可以寫成矩陣相乘。每一格的答案都不必等別格算完，可以同時算。

- CPU 有十來個很能幹的核心，什麼雜事都做得好。
- GPU 有幾千個簡單的運算單元，適合一起做同一件事。

所以有個常見的誤會：網路很小、每次只餵幾筆資料的時候，搬上 GPU 反而變慢。第三堂那個 354 個參數的小網路就是這樣。

## 碼表會騙人

把數字留在 `4000`，點掉 `synchronize()` 那行。碼表停在 0.218 毫秒，那時候矩陣還是空的，要再等 95 毫秒才填滿。

`c = a @ b` 在 GPU 上只是把工作丟過去，Python 不等它算完就往下走。你按停碼表的時候，它才剛要開始。要量真的時間，先叫 `torch.mps.synchronize()`（NVIDIA 是 `torch.cuda.synchronize()`）等它做完。

還有一個小地方：第一次呼叫會特別慢，因為要先載入程式、配置記憶體。所以 notebook 讓兩邊輪流量很多次，各取最快的那一次。上面的圖就是它印出來的那張表。

## 把訓練搬上 GPU

先挑裝置，有什麼用什麼：

```python
if torch.cuda.is_available():
    device = "cuda"           # Colab / NVIDIA GPU
elif torch.backends.mps.is_available():
    device = "mps"            # Apple Silicon
else:
    device = "cpu"
```

再把模型和每一批資料都搬過去，其他一行都不用改：

```python
model = MyModel().to(device)
for xb, yb in loader:
    xb, yb = xb.to(device), yb.to(device)
```

漏搬一個就會壞。點 `device=dev` 的 `dev`，把第二個矩陣留在 CPU，你會看到最常見的那個錯誤訊息。看到 `expected it to be on GPU`，就去找哪個東西忘了 `.to(device)`。

## 在 Colab 開 GPU

打開 notebook 之後，選「執行階段 → 變更執行階段類型 → T4 GPU」。免費，但是有使用時間的限制，沒在用就關掉。

那裡的 CPU 比較慢、GPU 比較快，所以差距會比上面那張圖大。跑一次 notebook 就知道你的那台差幾倍。
