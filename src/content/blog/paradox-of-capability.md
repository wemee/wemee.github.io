---
title: "只有海軍在用的匿名網路，等於替海軍貼標籤"
description: "2013 年有人用 Tor 寄炸彈恐嚇信，Tor 沒被破解，人當天晚上就找到了。匿名靠的是一大群人混在一起，做出洋蔥路由的海軍研究員一開始就知道。"
pubDate: 2026-04-08
updatedDate: 2026-12-24
author: "wemee (with AI assistant)"
tags: ["AI"]
---

2013 年 12 月 16 日早上八點半，哈佛大學幾個信箱收到恐嚇信，說校園裡放了炸彈，還點名四棟樓。四棟樓全部清空，好幾場期末考取消，警方搜了大半天，什麼都沒找到。

寄信的人有做準備。信箱是用完就丟的臨時信箱，連線走 Tor。Tor 會把流量包上好幾層加密，在別人的機器之間轉幾手才送出去，收信那頭只追得到 Tor，追不到人。

當天晚上，FBI 探員和校警就[找到他了](https://www.thecrimson.com/article/2013/12/17/student-charged-bomb-threat/)。他是哈佛的學生，想躲掉早上九點那場期末考。

Tor 沒有被破解。FBI 的宣誓書裡，[關鍵只有一句](https://slate.com/technology/2013/12/harvard-exam-bomb-threats-how-the-alleged-hoaxer-failed-to-cover-his-online-tracks.html)：校方查出，信寄到前的幾個小時裡，他用哈佛的無線網路連過 Tor。探員找上門一問，他就承認了。

## 三百多萬人也遮不住他

Tor 藏得住你在看什麼、寄給誰，藏不住你正在用 Tor。它的中繼站除了刻意不公開的那些，都[列在公開的目錄裡](https://support.torproject.org/relays/getting-started/what-is-a-bridge/)，管網路的人拿來一對，就知道誰連過去。

依 [Tor 自己的統計](https://metrics.torproject.org/userstats-relay-country.html?start=2013-07-01&end=2013-12-31&country=all&events=off)，那天全世界大約有 327 萬人在用。可是從哈佛的網管看出去，人群沒有這麼大，要找的只是信寄到前幾個小時、在校園網路上連過 Tor 的人。這份名單有多長沒有公布，能確定的是他在上面。

混在一起、看起來都一樣的這群人，術語叫 anonymity set（匿名集合）。人夠多，你是其中一個；只有你在用，就等於舉手。

## 海軍沒打算一個人用

Tor 的前身叫洋蔥路由，1995 年底由美國海軍研究實驗室的三個人開始做。軍方做的匿名工具，照直覺應該鎖起來自己用。

三人之一的 Paul Syverson 在 2011 年的回顧 [A Peel of Onion](https://www.acsac.org/2011/program/keynotes/syverson.pdf) 裡解釋了為什麼不行：如果有一個只給海軍用的洋蔥路由網路，從裡面出來的東西，大家都知道是海軍送的；往裡面去的東西，大家都知道是要給海軍的。

所以得有別人一起用。他列了好幾種：查案的警察、出差的人、想找病友或其他受害者聊聊又怕被認出來的人，還有單純不想被追蹤的一般人。這些人不會信任一個全由海軍管的網路，中繼站就得分給不同的人架，程式碼也得攤開來讓他們自己檢查。

這篇文章四月的版本說，海軍是 2000 年代初做完了才發現只有自己在用，趕緊開源。那是錯的。Syverson 寫得很清楚，這些是一開始就有的想法，1996 年他們就拿到第一份程式碼的公開發布許可，那時候 open source 這個詞都還沒流行。

照這個設計，拿 Tor 隨便逛逛的人，是在替真正需要躲的人當掩護。

## 人群裡什麼人都有

2013 年 8 月中，Tor 一天大約 72 萬人在用。一個月後變成 563 萬。

Tor 的開發者 [9 月 5 日寫了一篇說明](https://blog.torproject.org/how-handle-millions-new-tor-clients/)，判斷多出來的是殭屍網路，也就是一大批被植入程式的電腦。他們第一步想找個簡單的辦法把這些機器跟其他使用者分開，沒找到，因為它們跑的正是當時推薦大家裝的那一版。前面那 327 萬裡，應該還有不少是它們。

暗網也在同一群人裡。[2020 年的一篇研究](https://pmc.ncbi.nlm.nih.gov/articles/PMC7749358/)估計，平均一天約有 6.7% 的 Tor 使用者連去只存在於 Tor 裡的隱藏網站，那邊的流量多半流向賣毒品、散布惡意程式這一類的站。其餘九成多，是用 Tor 上一般的網站。

海軍要躲得好，旁邊就會站著這些人。

## 那個「只有」最多撐了 23 天

2026 年 4 月 7 日，Anthropic [公布 Claude Mythos Preview](https://www.anthropic.com/glasswing)，一個很會找軟體漏洞的模型。這篇文章四月的版本拿它當第二個例子，說如果只有一家公司做得到，出了大事，所有人都會先看向它，跟只有海軍在用的網路一樣。

4 月 30 日，英國的 AI Security Institute [公布測試 GPT-5.5 的結果](https://www.aisi.gov.uk/blog/our-evaluation-of-openais-gpt-5-5-cyber-capabilities)，那是 OpenAI 的模型。最難的那一級資安考題，GPT-5.5 平均通過 71.4%，Mythos Preview 是 68.6%，差距在誤差範圍內。這是考題，量不出誰在真實世界找到比較多漏洞，但已經沒辦法說只有一家做得到了。

從 4 月 7 日算到測試公布，23 天。海軍得把程式碼攤開，才等得到別人站到旁邊；這一次沒有人把模型攤開，第二家自己就到了。
