---
title: "文字條件 · 一句話如何導引生成"
description: "到目前為止，我們的小模型生什麼數字全看運氣。要讓它聽得懂一句話，得先有人能判斷「這張圖配不配這句話」。這堂課請 CLIP 來看圖，順便看它怎麼被一張紙條騙倒。"
track: diffusion
module: from-scratch
order: 5
notebook: diffusion/from-scratch/05-text-conditioning.ipynb
preview: /lab/diffusion/from-scratch/05-text-conditioning.webp
difficulty: 進階
tags: [diffusion, clip, text-conditioning, cross-attention]
related: ["llm/from-scratch/03-self-attention"]
---

一隻貓，貼上寫著 dog 的紙條，CLIP 就有八成把握說牠是狗。它沒有看錯，是它本來就把圖和字當成同一種東西在比。

## CLIP 在比什麼

CLIP 有兩個編碼器，一個讀圖，一個讀字，各自吐出一串數字（向量）。OpenAI 用網路上四億組「圖片配說明」訓練它，只有一個目標：配在一起的圖和字，兩串數字要很接近；配錯的，要離得遠。

所以判斷「這是不是貓」不必另外訓練，只要問圖片離 `a photo of a cat` 近，還是離 `a photo of a dog` 近。

網路圖片裡常常有字，招牌、標題、包裝都是，說明又常常照著寫一遍。它因此學會了讀字，也就會被紙條騙。這種騙法叫 typographic attack，是 OpenAI 的研究人員自己[發現並公開的](https://distill.pub/2021/multimodal-neurons/)。

notebook 裡也能騙一次：照片上明明坐著一隻狗、一隻貓，貼一張寫著 car 的紙條，它有八成多的把握說是車。

## 百分比是比出來的

拿掉 `.softmax(dim=1)`，會看到原本的分數：貓 28.3、狗 24.0、車 20.5，差距不大。softmax 把它們變成加起來 100% 的機率，領先 4 分就變成 98.6%。

這也表示它一定會選一個。三句話都不對，它還是會挑最不離譜的那句，而且看起來很有把握。

## 怎麼用來畫圖

Stable Diffusion 只借用了讀字的那一半：

1. CLIP 的文字編碼器把 prompt 拆成一個個 token，**每個 token** 都有自己的向量。
2. U-Net 每去噪一步，圖上的每個位置都去看這些向量，決定自己該聽哪個字。這叫 **cross-attention**，算法跟「從零打造 LLM」第 03 堂的注意力一樣，差別是發問的是圖，被查的是字。
3. 同一步猜兩次雜訊，一次給它看 prompt，一次不給，再把兩次的差距放大。這叫 **classifier-free guidance**，也就是參數 `guidance_scale`。

第三點有多重要，可以拿第 07、08 堂那個小模型來量：叫它寫指定的數字，不放大差距，寫一千個有 90% 認得出來；放大三倍，99.9%。
