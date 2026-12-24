---
title: "端到端實戰 · 做一個圖像生成小工具"
description: "最後一堂，把前面學的包成一個別人也能用的東西：一個 generate 函式，加一個網頁介面。這一頁就放了一個範例，模型只有 122 KB，直接在瀏覽器裡寫數字。"
track: diffusion
module: from-scratch
order: 8
notebook: diffusion/from-scratch/08-project.ipynb
preview: /lab/diffusion/from-scratch/08-project.webp
difficulty: 專題
tags: [diffusion, gradio, deployment, project]
related: ["cv/deep-vision/08-project", "rl/from-scratch/08-project"]
---

你打的每個數字，都是從一片新的雪花開始，問了模型二十次才寫出來的。沒有伺服器，也沒有預先存好的圖。

它就是前面七堂拼起來的：第 03 堂的 U-Net 猜雜訊，第 04 堂的 DDIM 走十步，第 05 堂的 guidance 讓它乖乖寫你要的那個字。

## 好工具先有好介面

```python
def generate(prompt, n=4):
    imgs = [pipe(prompt, num_inference_steps=1, guidance_scale=0.0).images[0] for _ in range(n)]
```

用的人只要想兩件事：要什麼、要幾張。步數、guidance 這些藏在裡面，給一個好的預設值。

`n` 為什麼不是 1？因為每次抽到的雪花不同，一次出四張來挑，比把一句 prompt 改四次省事。挑中了就要能重來，所以種子要記下來，或者印在檔名上。

## 放到網路上

notebook 的最後用 Gradio，幾行就有一個網頁：

```python
import gradio as gr

def fn(prompt):
    return pipe(prompt, num_inference_steps=1, guidance_scale=0.0).images[0]

gr.Interface(fn, inputs="text", outputs="image").launch()
```

- **先自己用**：在 Colab 執行 `launch()` 會印出一個公開網址，關掉 notebook 就失效。
- **要一直開著**：把程式碼放上 Hugging Face Spaces，就有固定的網址。sd-turbo 在免費的 CPU 機器上很慢，要快就得租 GPU。
- **不要伺服器**：把模型縮小，像這一頁一樣放進瀏覽器。訓練、縮小、匯出的程式都在這個網站的 GitHub 裡，資料夾是 `notebooks/diffusion/browser`。

公開之前先想好兩件事：別人會打什麼字進來，還有模型的授權准不准你這樣用。

## 走完之後

「程式實驗室」八十堂課到這裡全部走完了。想繼續，可以挑一件來做：

- 把 `n` 張圖排成一格一格，點一張就用它的種子再生四張。
- 拿自己的二十張圖練一個 LoRA。
- 回頭把第 03 堂的模型改成會聽話：訓練時把標籤也餵進去，有 15% 的機會不告訴它。這一頁的小模型就是這樣來的。
