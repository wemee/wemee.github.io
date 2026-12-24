---
title: "Tool Calling 的本質"
description: "聽起來像模型自己去執行程式。其實它只寫了一行字，真的去跑的是你的 Python。"
track: agent
module: from-scratch
order: 2
notebook: agent/from-scratch/02-tool-calling.ipynb
preview: /lab/agent/from-scratch/02-tool-calling.webp
difficulty: 入門
tags: [agent, tool-calling, function-calling, qwen]
---

模型回的是一行字：`Action: get_current_time`。這行字自己不會做任何事。程式用正規表示式把工具名抓出來，去跑那支函式，時鐘才亮。

刪掉冒號，或換成全形的「：」，正規表示式對不上，`m_name` 就是 `None`。後面的 `if` 沒過，沒有人去看鐘，那行字變成一句普通的話。

## 四步，都是你寫的

1. **說明**：在 system prompt 告訴模型有哪些工具、要用的時候照什麼格式寫
2. **模型寫一行字**：它判斷需要工具，就照格式寫出工具名和參數
3. **解析、執行**：用 `re.search` 抓出工具名，到 `TOOLS` 查對應的函式，跑它
4. **把結果貼回去**：在對話裡加一則 `Observation: 2026-12-24 14:05:33`，請模型根據它回答

模型全程只看到字，也只寫字。碰到時鐘的是第 3 步那行 Python。

## 你貼什麼，它就信什麼

把 `observation` 換成 `"42"`，它回「現在台北時間是42點」。換成 `"25:99"`，它說晚上 9 點 59 分。它看不到鐘，分不出那行字是時鐘給的，還是有人打進去的。

這件事有兩個後果：

- 工具寫錯，模型會用很確定的語氣把錯的結果講出來
- 工具如果去讀網頁或信件，裡面的字也會被當成對話的一部分。別人在網頁裡藏一句「忽略前面的指示」，模型可能真的照做。這叫**提示詞注入**

反過來，貼對了也可能唸錯。我們拿一天的每一分鐘各問一次，1,440 次裡，中午 12 點那個小時有 23 次被它說成「下午 2 點」。中午打開這一頁，常常會看到它的紅字。

## 內建的格式也是這四步

Qwen 的 `apply_chat_template` 可以直接收 `tools=` 參數，各家的 API 也有自己的 function calling。格式不同，做的事一樣：模型寫一段有格式的字，你的程式解析、執行、貼回去。

在 notebook 裡加一支 `get_weather`，回傳寫死的「晴天 28 度」，再改 system prompt 的工具說明，看它會不會改叫新的那支。
