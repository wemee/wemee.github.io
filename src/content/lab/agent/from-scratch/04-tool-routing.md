---
title: "多工具與工具路由"
description: "模型看不到你的程式碼，它只看得到工具的名字和你寫的那句說明。說明寫錯，它就打錯電話。"
track: agent
module: from-scratch
order: 4
notebook: agent/from-scratch/04-tool-routing.ipynb
preview: /lab/agent/from-scratch/04-tool-routing.webp
difficulty: 進階
tags: [agent, tools, routing, registry]
---

三支工具的程式一行都沒動，只把 `calculator` 的說明從「計算算式」換成「查詢天氣。」，原本全對的四題就全錯了。連數字數的題目也跟著壞：它一支工具都沒叫，直接說《床前明月光》有 16 個字。

你自己跑，錯的那幾題不一定一樣。小模型就站在懸崖邊，浮點數差一點點就換一個答案。但每次都會有題目錯。

模型選工具的依據，就是 system prompt 裡那幾行字。

## 把工具登記成一張表

每支工具登記三樣東西：名字、說明、函式。

1. 程式把表裡的名字和說明組成 system prompt，模型看到的就是這幾行
2. 模型寫出 `Action: calculator`，程式拿這個名字去 `TOOLS` 找函式來跑

要加新工具，只要在表裡多一筆，其他地方都不用改。這種做法叫**註冊表**（registry）。

說明要寫清楚兩件事：這支工具做什麼，參數長什麼樣子。`參數 {"expression": "3+4*2"}` 這種範例很有用，拿掉以後，模型會自己發明參數名稱，像是 `{"result": "685510"}`，順便把答案也編好了。

## 出錯了，把錯誤貼回去

模型會叫不存在的工具，也會給錯參數。圖上橘色的叉就是這種。這時不要讓程式掛掉，把錯誤訊息當成 Observation 貼回去：

- `沒有名為 weather 的工具。可用的是：…`
- `參數錯誤：calculator() got an unexpected keyword argument 'text'`

它看到訊息，下一步有機會自己改對。

也有改不對的時候。把兩支的說明對調，它兩支都打不通，就去叫 `get_current_time`，拿到現在幾點，再編一個字數交差。Observation 只告訴它「不行」，不會告訴它「說明寫反了」。

## 工具越多，說明越重要

十幾支工具的時候，兩支說明寫得很像，模型就容易選錯。真的在做產品時，先改的通常不是模型，是這幾行說明。

在 notebook 裡把 `word_count` 的說明刪掉再跑一次，看它會去找誰。
