---
title: "稜線上沒訊號，怎麼把一句「我沒事」送下山"
pubDate: 2026-08-08
updatedDate: 2026-12-24
description: "手機訊號歸零之後，手掌大的 LoRa 節點還能把一句話一台傳一台送出去。Meshtastic 怎麼傳、能傳多遠、在台灣要買哪個頻段、設定怎麼選，還有它送不了什麼。"
author: "wemee (with AI assistant)"
tags: ["LoRa", "Meshtastic", "mesh", "無線電", "災害備援"]
related: ["/physics/rf/", "/physics/rf/link-budget/"]
---

爬到稜線上，手機訊號剩一格，然後歸零。或者地震過後基地台斷電，整個區域的行動網路一起消失。

這時候手機還有電、有螢幕、打得出字，就是沒辦法把一句「我在這裡，我沒事」送出去。

有一種手掌大、帶天線的小盒子可以補上這一段，叫 LoRa 節點，裡面跑的是 Meshtastic。LoRa 是一種無線電傳輸技術，講得很慢，換來傳得很遠。Meshtastic 是跑在它上面的開源軟體，管一句話要給誰、由誰接手往下傳。

## 一句話怎麼下山

你在稜線上打好字，手機用藍牙交給自己的節點。節點把它喊出去，山屋那台聽到了再喊一次，登山口那台收到，再用藍牙交給留守人的手機。

<figure class="mesh-fig">
<svg viewBox="0 0 400 160" role="img" aria-label="多跳中繼動畫：訊息從你的手機經藍牙傳到自己的節點，用 LoRa 傳到山屋的節點，再傳到登山口的節點，最後經藍牙送到留守人手機">
  <line class="link" x1="40" y1="70" x2="116" y2="70"/>
  <line class="link" x1="116" y1="70" x2="192" y2="70"/>
  <line class="link" x1="192" y1="70" x2="268" y2="70"/>
  <line class="link" x1="268" y1="70" x2="344" y2="70"/>
  <text class="t-sm" x="78" y="60" text-anchor="middle">藍牙</text>
  <text class="t-sm" x="154" y="60" text-anchor="middle">LoRa</text>
  <text class="t-sm" x="230" y="60" text-anchor="middle">LoRa</text>
  <text class="t-sm" x="306" y="60" text-anchor="middle">藍牙</text>
  <circle class="mesh-ping" cx="40" cy="70" r="13" style="--d:0.1s"/>
  <circle class="mesh-ping" cx="116" cy="70" r="13" style="--d:1.5s"/>
  <circle class="mesh-ping" cx="192" cy="70" r="13" style="--d:2.8s"/>
  <circle class="mesh-ping" cx="268" cy="70" r="13" style="--d:4.1s"/>
  <circle class="mesh-ping" cx="344" cy="70" r="13" style="--d:5.4s"/>
  <circle class="node-on" cx="40" cy="70" r="9"/>
  <circle class="node-on" cx="116" cy="70" r="9"/>
  <circle class="node-on" cx="192" cy="70" r="9"/>
  <circle class="node-on" cx="268" cy="70" r="9"/>
  <circle class="node-on" cx="344" cy="70" r="9"/>
  <g class="mesh-packet"><circle cx="40" cy="70" r="5"/></g>
  <text class="t-sm" x="40" y="98" text-anchor="middle">你的手機</text>
  <text class="t-sm" x="116" y="98" text-anchor="middle">你的節點</text>
  <text class="t-sm" x="192" y="98" text-anchor="middle">山屋的節點</text>
  <text class="t-sm" x="268" y="98" text-anchor="middle">登山口節點</text>
  <text class="t-sm" x="344" y="98" text-anchor="middle">留守人手機</text>
  <text class="t-yl" x="200" y="132" text-anchor="middle">全程不經過 4G、5G、Wi-Fi 或網際網路</text>
</svg>
<figcaption>手機只跟身邊那台節點講藍牙，中間由節點一台接一台。</figcaption>
</figure>

山屋那台不必認識你。Meshtastic 的節點[出廠就會幫別人轉送](https://meshtastic.org/docs/overview/mesh-algo/)，一句話[預設最多轉三次](https://meshtastic.org/docs/configuration/radio/lora/#max-hops)。你買一台放在家裡，也等於替路過的人多開了一條路。

## 山屋那台，得真的有人放

所以你能傳到哪裡，大半由鄰居決定。

臺灣鏈網是台灣的 Meshtastic 社群。它的臉書社團 2024 年初大約 50 人，2026 年 8 月[報導時將近 22,000 人](https://dominotheory.com/taiwan-tests-decentralized-communication-network-during-annual-military-drills/)，六月時全台有一千多台節點在運作。

問題是這些節點聚集在都會區。長期參與社群的工程師荊輔翔[受訪時說](https://www.rti.org.tw/news?uid=3&pid=212793)，到了山區、海岸這種人少的地方，「往往找不到節點」。別指望稜線上剛好有陌生人幫你轉。有些山友是[自己把節點架到山上](https://dominotheory.com/taiwan-tests-decentralized-communication-network-during-annual-military-drills/)，用來看隊友走到哪裡、在沒訊號的地方保持聯絡。

節點多了也有多的麻煩：要是聽到的人全都搶著幫你轉，結果會是誰都沒聽到。Meshtastic 怎麼讓他們忍住，站上的 [Mesh 網路](/physics/rf/mesh/)那一課可以自己試。

## 能傳多遠，先看站多高

荊輔翔給的數字是：空曠、看得到對方，[幾十公里；密集的市區，超過 200 公尺就吃力](https://dominotheory.com/taiwan-tests-decentralized-communication-network-during-annual-military-drills/)。社群的[入門文件](https://hackmd.io/@BASHCAT/HJjnhN9YA)樂觀一點，寫城市裡 2～5 公里。先抱著幾百公尺到幾公里的期待，再拿著機器在自己家附近走一圈。

看得到對方還不夠。電波走的那條路中間會鼓起來，像一顆橄欖球。兩台相距 5 公里時，球的正中央半徑約 20 公尺，通常要留六成淨空，也就是視線底下還要空出 12 公尺。拿在手上的節點離地才一公尺多，這顆球有將近一半埋在地底下，兩邊都架到四樓屋頂才差不多。[菲涅耳區](/physics/rf/fresnel/)那一課可以把天線往上拉，看損耗怎麼掉下來。

收訊不好，先把它搬到高處，再考慮換機器。

## 花錢之前，先查附近有沒有人

[meshmap.net](https://meshmap.net/) 是公開的節點地圖，先看你家附近有沒有點。它[只畫得出有回報位置、訊息又接上網路的節點](https://github.com/brianshea2/meshmap.net#features)，所以一片空白不代表真的沒人，可以再去[臺灣鏈網](https://meshtw.github.io/)問。

要是真的一台都沒有，自己架一台有意義嗎？這題我打算買一台來實測再寫。

## 買 902～928 MHz 的

下單前看清楚頻段。規格寫 902～928 或 863～928 MHz，都包含台灣要的 920～925；寫 433、470～510、863～870 的，是給別的國家用的。

美規的 915 MHz 就是 902～928 那一版，買來把地區設成台灣，它就會用台灣的頻率。（這篇的舊版把它列成買錯的，是寫錯了。）

2026 年 12 月 24 日查到的價格：Heltec 的開發板，[蝦皮的 heltec.taiwan 賣場](https://feebee.com.tw/bid/meshtastic/) V4 賣 699 元、V3 賣 839 元，同一塊 V3 在別家從一千出頭到三千多都有，拿到的都是一塊裸板；卡片大小、有外殼和 GPS 的 [SenseCAP T1000-E](https://www.seeedstudio.com/SenseCAP-Card-Tracker-T1000-E-for-Meshtastic-p-5913.html)，原廠定價 39.9 美元，運費另計。這些機器有沒有通過 NCC 審驗，這裡沒辦法保證，下單前直接問賣家要審驗號碼。

## 開了機，還不會通

收到以後，[先鎖上天線再開機](https://meshtw.github.io/quick-start)。接著對兩個設定：

- **Region（地區）選 TW**，節點才會用 920～925 MHz。[沒選之前，它不會發射](https://meshtastic.org/docs/configuration/radio/lora/#region)。
- **Preset 照當地社群**。它決定話講多快，出廠是 LongFast，[1.07 kbps](https://meshtastic.org/docs/overview/radio-settings/)。臺灣鏈網現在建議用 MediumFast，3.52 kbps，而且[寫明不建議用 LongFast](https://meshtw.github.io/quick-start)。

Preset 不一樣，兩台放在同一張桌上也聽不到彼此。頻率格也要一樣，台灣用的是[第 1 格，920.125 MHz](https://hackmd.io/@NeoChen1024/By4pGMZvle)。最省事的方法是掃[社群公布的 QR Code](https://hackmd.io/@BASHCAT/Skt4L-AdC)，一次全部設好。

## 它送得了一句話，送不了一張照片

用 3.52 kbps 傳一張 1 MB 的照片，照理論值也要 38 分鐘，這段時間附近的人都不能講話。照片、影片、語音通話都不用想。

它也不保證送到。在頻道裡喊話，你的節點只要[聽到任何一台幫忙轉了](https://meshtastic.org/docs/overview/mesh-algo/)，就算送出成功，那跟留守人有沒有看到是兩回事。要確定，就請他回一句。

還有，**預設頻道的金鑰是公開的**，就寫在[官方文件](https://meshtastic.org/docs/overview/encryption/)裡：`AQ==`。在上面講話等於公開廣播。社群頻道的金鑰也都在那張 QR Code 裡，道理一樣。不想給別人看的，用私訊，或自己開一個頻道換掉金鑰。就算這樣，誰傳給誰還是看得到，因為轉送的節點得讀得懂信封。

## 不能一直聊天

附近所有的節點共用一個頻道，一次只能有一個人講話。「我在這裡，我沒事」用台灣的設定送一次，不到 0.2 秒；山屋再喊一次，又是一樣久。這段時間別人都得等。

一個人報平安沒有問題，一百個人互道早安就不行了。荊輔翔的說法是：「[當所有人開始講話的時候，就變成沒有人可以接到資訊。](https://www.rti.org.tw/news?uid=3&pid=212793)」

何況每一句都會被一台一台重喊。要是收到的人全都跟著喊，把頻道擠爆，就叫廣播風暴。我十幾年前研究無線隨意網路的路由，那時候大家想盡辦法避開它，Meshtastic 卻讓每一句話都往四面八方擴散出去。它憑什麼敢這樣做，寫在[當年我們拼命避免廣播風暴，Meshtastic 卻選擇擁抱它](/blog/meshtastic-broadcast-storm/)。
