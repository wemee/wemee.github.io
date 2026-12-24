---
title: "你的第一個神經網路"
description: "用 nn.Module 搭一個三層的小網路，再把裡面的 ReLU 拿掉，看它還剩下什麼本事。"
track: ml
module: pytorch
order: 2
notebook: ml/pytorch/02-first-network.ipynb
preview: /lab/ml/pytorch/02-first-network.webp
difficulty: 入門
tags: [pytorch, neural-network, nn-module, activation]
---

把兩個 `torch.relu` 都點掉，整張紙就攤平了。354 個參數一個都沒少，卻只剩一塊斜板，準確率停在 84.7%。點回來，它又摺得出彎。

## 那張紙是什麼

這份資料是兩個交纏的半月，一條直線切不開。每個點丟進網路，會得到兩個分數，一類一個。紙的高度就是兩個分數的差：露出來的地方猜一類，沉下去的地方猜另一類，交界那條線叫**決策邊界**。

## 為什麼少了 ReLU 就沒有摺痕

`nn.Linear` 只會做一件事：每個輸入乘上一個數，全部加起來，再加一個數。兩層接在一起，展開來還是「乘上一個數、加起來」：

```
第二層(第一層(x)) = B(Ax + a) + b = (BA)x + (Ba + b)
```

所以沒有 ReLU 的三層，本事跟一層一樣大。拖 `16` 試試看，2 個神經元和 32 個神經元都停在 84.7%。

**ReLU** 更簡單：負的變成 0，正的不動。一個神經元的值從負變正的那條線，就是一道摺痕。16 個神經元摺兩輪，就摺出將近兩百塊。每一塊都還是平的，接起來就彎過去了。

這種夾在兩層中間、讓網路能彎的函式叫**激活函數**（activation function）。ReLU 之外還有 GELU、tanh，道理一樣。

## 每個網路都長這樣

```python
class MLP(nn.Module):
    def __init__(self):
        super().__init__()          # 忘了這行會直接報錯
        self.fc1 = nn.Linear(2, 16) # 有哪幾層

    def forward(self, x):           # 資料怎麼走過去
        return self.fc1(x)
```

`__init__` 寫有哪些零件，`forward` 寫資料怎麼走。後面的 CNN、resnet、GPT 都是這個架子。

`forward` 出來的兩個分數叫 **logits**，可以是任何數字。想要加起來等於 1 的機率，再過一次 softmax。

notebook 這一堂還沒訓練，所以它印出的準確率是 50.0%，等於用猜的。上面那格先偷跑了，怎麼訓練是下一堂的事。
