---
title: "斷詞 Tokenization"
description: "模型收到的不是文字，是一串編號。怎麼切、一塊切多大，都是從文字裡數出來的。"
track: llm
module: from-scratch
order: 1
notebook: llm/from-scratch/01-tokenization.ipynb
preview: /lab/llm/from-scratch/01-tokenization.webp
difficulty: 入門
tags: [llm, tokenization, bpe, gpt]
---

把 `range` 拖到 1，四個「葡萄」一起黏起來。沒有人教過它這是一種水果，它只是數了每一對鄰居，發現「葡」後面接「萄」最常出現。真的 GPT 也是用這個方法決定一個 token 有多大，叫 **BPE**（Byte Pair Encoding）。

這八堂會從零刻出一隻 69 萬個參數的 GPT，每個零件都自己寫。要有一點 PyTorch 基礎，沒碰過的話先看 [PyTorch 那八堂](/lab/ml/pytorch/01-tensors-autograd/)。

## 每個 token 都有一個編號

字下面的數字是它在詞表裡的編號，模型從頭到尾只看得到這個。`encode` 把文字換成編號，`decode` 再換回來。

最簡單的切法是一個字一個 token，後面七堂都這樣切。語料是 25 首唐詩，一共 715 個字，不重複的有 328 個，詞表就是 328。這種切法碰到沒看過的字就沒轍：在 notebook 裡 `encode("貓")`，會直接跳出 `KeyError`。

## BPE 只有三步

1. 先切到最小。真的 GPT 是切成位元組，所以什麼文字都切得開，不會有查不到的字
2. 數每一對鄰居出現幾次，挑最多的那一對
3. 把它全部黏成一個新 token，加進詞表，回到第 2 步

notebook 拿整份唐詩黏了三次，依序是「明月」（4 次）、「故鄉」（3 次）、「千里」（3 次）。GPT-2 黏了五萬次，詞表有 50,257 個 token。

## 黏到什麼時候

把 `range` 拖到 5 以上，剩下的每一對都只出現過一次，再黏只是照順序亂黏。拖到 11，整句變成一個 token，換一句話就完全用不上。

詞表越大，句子切出來越短，模型要讀的就少；可是每個 token 在訓練資料裡出現的次數也變少，學不好。要黏幾次，就是在這兩件事中間選。

整本 notebook 有 `encode`、`decode` 和完整的合併迴圈。把 `range(3)` 改成 `range(10)`，看看唐詩還會黏出哪些詞。
