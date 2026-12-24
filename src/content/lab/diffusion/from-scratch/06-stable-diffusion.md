---
title: "用 diffusers 跑 Stable Diffusion"
description: "前五堂的零件，diffusers 都幫你組好了：載入一次，打一句話，就有一張圖。這堂課用的 sd-turbo 只要一步，免費的 Colab GPU 跑得動，也不用申請權限。"
track: diffusion
module: from-scratch
order: 6
notebook: diffusion/from-scratch/06-stable-diffusion.ipynb
preview: /lab/diffusion/from-scratch/06-stable-diffusion.webp
difficulty: 進階
tags: [diffusion, diffusers, stable-diffusion, text2img]
---

柯基換成太空人，左邊的坡、右邊的海都還在，主角也站在差不多的地方。你換掉的是字，沒換掉的是一開始那團雜訊，而構圖大半是雜訊決定的。

所以調 prompt 的時候先把 `seed` 固定住，一次只換一個詞，才看得出來是哪個詞起了作用。喜歡某個構圖，就把 seed 記下來。

## 管線裡有什麼

`pipe(prompt)` 一行，裡面有三個模型接力。這是 sd-turbo 實際的大小：

| 零件 | 做什麼 | 參數 |
| --- | --- | --- |
| 文字編碼器 | 把 prompt 變成一串向量（第 05 堂） | 3.4 億 |
| U-Net | 看著那串向量去噪（第 03、04 堂） | 8.7 億 |
| VAE | 在「小底稿」和「大圖」之間轉換 | 8,400 萬 |

第三個是新的。512×512 的彩色圖有 78 萬個數字，直接在上面去噪太慢，所以 Stable Diffusion 只畫一份 64×64、四個頻道的底稿，總共 16,384 個數字，少了 48 倍。畫完再交給 VAE 解壓縮成大圖。這就是「潛在擴散」（latent diffusion）的意思。

把 `output_type="latent"` 點亮，看到的就是那份底稿。

## 為什麼只要一步

一般的 Stable Diffusion 要跑幾十步。sd-turbo 是用蒸餾訓練出來的，1 到 4 步就能交件。代價有兩個：

- `guidance_scale` 要設成 `0.0`，所以 negative prompt 不起作用。
- 人臉容易畫壞，也寫不出看得懂的字。這兩點是它的模型頁面自己寫的。

## 怎麼寫 prompt

先照「主角、地點、畫法」寫完整，再加光線（golden hour）或鏡頭（wide shot）。用英文寫，它的文字編碼器主要是拿英文訓練的。加了一個詞卻看不出差別，就拿掉。
