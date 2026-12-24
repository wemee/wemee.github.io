---
title: "自注意力 Self-Attention"
description: "Transformer 的心臟。讓每個位置回頭看前面所有字、自己決定該注意誰。從零實作 Q/K/V 與因果遮罩。"
track: llm
module: from-scratch
order: 3
notebook: llm/from-scratch/03-self-attention.ipynb
preview: /lab/llm/from-scratch/03-self-attention.webp
difficulty: 進階
tags: [llm, self-attention, transformer, qkv, causal-mask]
related: ["diffusion/from-scratch/05-text-conditioning"]
---

把 `* head_size ** -0.5` 點掉，再把 `head_size` 拉到 256，每個字就幾乎只盯著一個字看。點回來，六個字又都看得見了。這一小段叫**縮放**，少了它，後面疊再多層都很難訓練。

上一堂的 bigram 只看前一個字。**自注意力**讓每個字回頭看前面所有的字，自己決定誰比較重要。

## 每個字拿出三串數字

- **Query**：我想找什麼
- **Key**：我有什麼
- **Value**：你要是看我，我就給你這個

拿自己的 Query 跟每個字的 Key 做內積，分數越高就看得越多。softmax 把一整列分數換成加起來等於 1 的比例，再照比例把大家的 Value 加起來。上面那張方格圖就是這些比例，一列是一個字在看誰。

## 為什麼要乘上 head_size 的負二分之一次方

內積是 `head_size` 個乘積加在一起，加的項越多，分數的起伏越大：`head_size` 從 16 變成 256，起伏大約變成 4 倍。softmax 看的是差距，差距一大就幾乎全部給第一名，其他字分到的梯度也小到學不動。除以根號 `head_size`，剛好把起伏拉回原來的大小。

## 為什麼右上角是暗的

把遮罩那行點掉，第一個字「月」就會開始看後面的字。可是這個模型的工作是猜下一個字，先看到後面就是作弊。**因果遮罩**把未來的分數設成 `-inf`，softmax 之後就是 0。GPT 這類會接著寫的模型都有這一層；像 BERT 那種要讀完整句的就不用。

這六個字的嵌入是亂數，還沒訓練過，所以誰看誰沒有意義，只看得出機制。整本 notebook 會把這幾行從頭刻一次，印出來的矩陣和上面的預設值一樣。
