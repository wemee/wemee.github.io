---
title: "控制生成 · img2img、inpainting、LoRA"
description: "同一句話，每次生出來的都不一樣。想要「就這張，但是改一下」，要靠別的辦法：從你的草稿開始畫、只重畫遮住的地方，或是替模型裝一個學過某種畫風的小外掛。"
track: diffusion
module: from-scratch
order: 7
notebook: diffusion/from-scratch/07-control.ipynb
preview: /lab/diffusion/from-scratch/07-control.webp
difficulty: 進階
tags: [diffusion, img2img, inpainting, lora]
---

在你的草稿上蓋一層雜訊，再叫模型去噪。蓋得薄，它只能修修邊；蓋得厚，它就照自己的意思畫。`strength` 調的就是這層雜訊有多厚。

最好玩的是中間：看得出是你畫的，又已經是它要的數字。每張草稿的甜蜜點都不一樣，只能自己拖拖看。

## img2img：從草稿開始

它跟從頭生成只差一件事：不從純雜訊出發，改從「草稿加上一些雜訊」出發。`q_sample` 你在第 02 堂寫過，取樣的迴圈在第 04 堂寫過，拼起來就是 img2img。

步數也會跟著變少，實際跑的是 `num_inference_steps × strength` 步。notebook 用的 sd-turbo 設成 2 步、0.6，算出來 1.2，捨去之後就是 1 步。乘起來不到 1 會直接出錯。

## inpainting：只重畫一塊

多給一張遮罩，白的地方重畫，黑的地方保留。去掉路人、換背景都是這樣做。最好用專門訓練過的 inpainting 模型，它會同時看遮罩和周圍的內容，接縫才自然。

## LoRA：幫模型裝外掛

想讓它一直畫同一個角色、同一種畫風，不必重新訓練整個模型。LoRA 把原本的權重凍住，只在旁邊加兩個很瘦的矩陣來學，檔案通常是幾 MB 到一兩百 MB，換畫風就是換檔案。拿來練的圖要是你有權使用的。

想指定姿勢或線稿，還可以找 ControlNet，它吃的是骨架、邊緣、深度圖。

## 能不能拿去賣

看模型的授權，不是看工具。sd-turbo 用的是 Stability AI Community License：研究和個人用途免費；要商用得先登記，年營收超過 100 萬美元就要另外買授權。LoRA 也各有各的條款。條款會改，用之前先到模型頁面看最新的版本。
