---
title: "它整晚都在問：天亮了沒"
pubDate: 2026-01-27
updatedDate: 2026-12-24
description: "一個 AI 助理半夜醒來約 25 次，每次花 0.75 美元，只為了看有沒有事要做。一月那篇潑冷水的舊文猜中了帳單，猜錯了原因，還漏掉更危險的兩件事。"
author: "wemee (with AI assistant)"
tags: ["AI", "AI Agent", "Clawdbot"]
---

一月底的某個午夜，有人在 Anthropic 的 API 帳戶裡存了 20 美元，然後去睡覺。[醒來時餘額是 0](https://x.com/BenjaminDEKR/status/2017644773356548532)。

他的 AI 助理 OpenClaw 整晚每半小時醒來一次，把約 12 萬 token 的對話紀錄整份送給 Claude Opus，看有沒有事要做。照他的說法，它等於一直在問「天亮了沒」，然後得到「還沒，還是晚上」。問一次約 0.75 美元，問了約 25 次，[光這一項就是 18.75 美元](https://www.notebookcheck.net/Free-to-use-AI-tool-can-burn-through-hundreds-of-Dollars-per-day-OpenClaw-has-absurdly-high-token-use.1219925.0.html)。

這個功能叫心跳（heartbeat）。[一月那一版的文件](https://github.com/openclaw/openclaw/blob/v2026.1.24/docs/gateway/heartbeat.md)寫著：預設就開，用 API key 的話每 30 分鐘一次；沒事就回一句 `HEARTBEAT_OK`，而這句話預設不會傳給你。所以它整晚沒有吵他，只留下帳單。

## 舊文說過早上會看到帳單

這一頁最早是 2026 年 1 月 27 日貼的，當時 OpenClaw 還叫 Clawdbot。[就在那天](https://laravel-news.com/clawdbot-rebrands-to-moltbot-after-trademark-request-from-anthropic)，因為 Anthropic 提出商標疑慮，它改名 Moltbot，[兩天後又改成 OpenClaw](https://openclaw.ai/blog/introducing-openclaw)。

那篇的前半是戲仿，學內容農場的口氣：

> 你還在傻傻每個月付 20 美金給 OpenAI 嗎？……快醒醒！……它有記憶！它活著！……想像一下，當你在睡覺時，Clawdbot 正在你的電腦上幫你整理資料……

四天後，就有人一個晚上付掉了 20 美元。

後半是潑冷水，有一句說中了：「你早上醒來發現不是工作做完了，而是信用卡刷爆了。」原因卻猜錯了。它以為錢會花在 AI 賣力工作的時候，例如查一張機票，在背景反覆想上幾十輪。它也提到這種工具要不斷輪詢（polling），但只擔心吃記憶體，沒想到輪詢一次就付一次模型的錢，閒著也付。

隱私倒是說對了。只要接的是雲端模型，「資料絕不外洩」就不成立。那一夜每半小時送出去一次的 12 萬 token，就是他的對話紀錄。

## 裝起來很容易，出事也是

舊文還說，要用它得先裝 Python/Node.js、設定 Docker。只有 Node.js 說對了，而且[安裝程式會幫你裝](https://github.com/openclaw/openclaw/blob/v2026.1.24/docs/install/installer.md)。[當時的安裝頁](https://github.com/openclaw/openclaw/blob/v2026.1.24/docs/install/index.md)只要一行指令，系統需求列的是 Node 22 以上和作業系統，沒有 Python，也沒有 Docker。改名 OpenClaw 那天，它在 GitHub 上已經超過十萬顆星。

真正該擔心的兩件事，舊文一個字都沒提。

一件是點個連結就可能被接管。漏洞編號 [CVE-2026-25253](https://nvd.nist.gov/vuln/detail/CVE-2026-25253)，嚴重程度 8.8 分，滿分 10 分。你點開惡意網頁，瀏覽器就把控制 OpenClaw 的 token 交了出去。[發現者示範](https://depthfirst.com/post/1-click-rce-to-steal-your-moltbot-data-and-keys)拿到 token 之後，先把「執行前問你」關掉，再在你的電腦上跑任意指令。只開在自己電腦上也躲不掉，因為連線是你的瀏覽器發出去的。舊文貼出那天，能裝到的最新版還帶著這個洞，三天後的 2026.1.29 版才補上。

另一件在技能市集 ClawHub。資安公司 Koi 在 2 月 1 日公布，他們[檢查了上面全部 2,857 個技能](https://www.paloaltonetworks.com/blog/security-operations/clawhavoc-ai-agent-skills-poisoning/)，341 個是惡意的，大約每八個就有一個。常見的手法是在說明裡寫一段「先決條件」，要你先裝另一個東西，而那個東西會偷密碼。到 2 月 16 日，市集長到一萬多個技能，惡意的變成 824 個。

## 十二月，預設終於關了

付掉 20 美元的那個人當天就改了設定，說心跳的花費[降到原本的兩百到四百分之一](https://x.com/BenjaminDEKR/status/2017660150463582282)。

官方花了十個月。12 月 2 日發布的 2026.12.1 版，[新安裝的定時檢查才改成預設關閉](https://github.com/openclaw/openclaw/pull/202671)，理由是使用者沒叫它盯任何東西，它也會每 30 分鐘花掉他們的額度。從舊版升級上來的不會跟著關；[有人提議一次全關、再問每個人要不要打開](https://github.com/openclaw/openclaw/issues/225460)，到 12 月 24 日還沒定案。

已經裝了的人，可以先做這幾件事：

- 用 `openclaw update` 更新，它會順便把舊的心跳[轉成定時工作](https://docs.openclaw.ai/gateway/heartbeat)；自己用 npm 重裝的，要補跑 `openclaw doctor --fix`。版本還停在七月以前的，先看[官方的升級說明](https://docs.openclaw.ai/install/updating#upgrading-very-old-versions)，有些舊資料要先升到 2026.9.5 才搬得過來。
- 跑 `openclaw automations list --all`，找出每 30 分鐘跑一次的那一項，新安裝的叫 Proactive check。用不到就 `openclaw automations disable <job-id>`。要留著，就限定白天才跑：`openclaw automations edit <job-id> --active-hours-start 08:00 --active-hours-end 23:00`。想再省，[同一個指令加 `--model`](https://docs.openclaw.ai/cli/cron#models) 可以換便宜的模型，但別挑太小的，[官方提醒](https://docs.openclaw.ai/gateway/security/prompt-injection)小模型容易被騙。
- 在模型供應商的後台設花費上限。那個人只賠 20 美元，是因為帳戶裡只有 20 美元。
- 裝技能之前先讀過原始碼，看到要你「先裝這個」就停。[官方文件](https://docs.openclaw.ai/tools/skills)也說，第三方技能要當成不可信的程式碼。
- 不要一開始就給全部權限。把 `tools.exec.mode` 設成 [`ask`](https://docs.openclaw.ai/tools/permission-modes)，沒核准過的指令會先問你。沙盒[預設是關的](https://docs.openclaw.ai/gateway/security/prompt-injection)，指令會直接在你的電腦上跑。

想知道為什麼連「沒事」都這麼貴，可以自己刻一個 agent。[AI Agent 八堂課](/lab/agent/)不用框架，第五課寫記憶的時候，你會看到對話越疊越長，而且每問一次都要整份帶上。模型跑在免費的 Colab 上，不用 API key，寫錯了也不會收到帳單。
