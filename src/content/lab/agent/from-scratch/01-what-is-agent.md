---
title: "什麼是 Agent · 載入本地 Qwen"
description: "問語言模型現在幾點，它馬上回你一個時間。它沒有時鐘，那個時間是猜的。agent 就從補上這支時鐘開始。"
track: agent
module: from-scratch
order: 1
notebook: agent/from-scratch/01-what-is-agent.ipynb
preview: /lab/agent/from-scratch/01-what-is-agent.webp
difficulty: 入門
tags: [agent, llm, qwen, colab]
related: ["rl/from-scratch/01-worldview"]
---

問一百次「現在幾點」，它一百次都說 14:30。把 `temperature` 拖到 1.0 再問一百次，它說出 72 種時間，另外 19 次說不知道。語氣一樣肯定，只是沒有一次真的看過鐘。

## 它只會接字

語言模型做的事只有一件：讀一串字，猜下一個字，把猜到的接上去，再猜下一個。

- 「2 的 10 次方是多少」：答案在訓練資料裡出現過很多次，猜得到
- 「現在幾點」：答案每分鐘都在變，訓練資料裡不可能有，只能挑一個看起來像時間的

`temperature` 管的是怎麼挑字。0 是每次都挑最有把握的那個，所以每次一樣；往上調，沒那麼有把握的字也有機會被選到。它改變的是答案有多分散，不會讓模型知道更多事。

## agent 多了兩樣東西

> agent ＝ 語言模型 ＋ 工具 ＋ 迴圈

1. **工具**：一般的程式，例如讀系統時鐘、算算式、查資料。模型碰不到外面的世界，工具碰得到
2. **迴圈**：讓模型說它要用哪個工具，程式去跑，把結果貼回對話，再問模型下一步，直到它說做完了

這八堂課不用 LangChain 這類框架，工具和迴圈都自己寫，加起來一百多行。

## 先把模型載進來

notebook 用的是阿里巴巴開源的 **Qwen2.5-1.5B-Instruct**，不必申請金鑰。

1. Colab 選單：執行階段 → 變更執行階段類型 → T4 GPU
2. 用 `bitsandbytes` 載入 4-bit 版本。15 億個參數，每個 4 位元，大約 0.8 GB，加上執行時的暫存，2 GB 以內
3. 包成一支 `chat(messages)`：訊息清單進去，一段文字出來

後面七堂碰模型都只透過 `chat()`。第 08 堂要換成別的模型，改的也只有它。

想先弄懂模型裡面在做什麼，可以從「從零打造 LLM」那一軌開始；只想做出會做事的 agent，直接往下走就好。
