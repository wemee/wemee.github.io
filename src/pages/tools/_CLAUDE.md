# /tools/ — 工具區交接

> 檔名前面的 `_` 是必要的，不然會變成公開路由。

## 這一區的原則

打開第一屏就能用，不解釋。白底、大字、沒有裝飾；說明、承諾、問答都在工具下面。
版型不強迫一致：共用的只有行為（`src/components/tools/shared/`），長相各工具自己決定。
**不准有任何上傳**；會連到第三方的（地圖圖磚、CDN）要在畫面上講明。

## 檔案

| 在哪 | 做什麼 |
|---|---|
| `src/layouts/ToolLayout.astro`、`src/styles/themes/tools.css` | 工具頁骨架 |
| `src/components/tools/shared/` | 拿檔案、複製、下載；**接工具頁先讀它的 README** |
| `src/lib/tools/handoff.ts` | 檔案從牆上帶到工具頁，只能領一次 |
| `src/lib/tools/kinds.ts` | 什麼東西誰會處理，牆照這張表亮燈 |
| `src/lib/tools/recent.ts` | 最近用過（`wemee:tools:recent`） |
| `src/lib/tools/swing.ts` | 掛著的東西怎麼晃 |
| `src/components/tools/wall/` | 洞洞板本人 |

`/tools/memo/` 是舊網址轉址到 `/tools/todo/`，要留著。
使用者存在瀏覽器裡的資料（記事本、待辦、停車…）key 與格式不能動，清單在 `docs/redesign/invariants.md`。

## 洞洞板

一切都用「洞距」當單位（`--u`）：桌機 32 格寬、平板 21 格、手機 14 格。
掛鉤插在整數格；標籤是白的會蓋住洞，上緣一定落在「幾格半」，才不會把洞切成半顆。測試會擋。

新增一支工具：

1. `works.ts` 有這件作品（少了位置或圖，build 會直接失敗並說缺什麼）。
2. `wall/layout.ts` 給它一個洞。
3. `wall/things.ts` 畫它：`sil` 剪影、`art` 實物、`h` 最低點、`period` 擺一下幾秒、`sound` 碰到的聲音。
4. `node src/components/tools/wall/outline.mjs` 描出麥克筆輪廓（寫進 `outlines.ts`，要一起 commit）。改了 `sil` 也要重跑。
5. 會處理檔案或文字的，在 `kinds.ts` 的 `whoTakes` 加它。
6. `works.ts` 的 `blurb` 從標點斷成兩行後，每行最多 13 個全形字，不然小螢幕會碰到頁尾。測試會擋。

QR 牌是真的，掃了會到 `/tools/`；右下角貼膠帶靠的是容錯 Q，不要再擋更多。
在網址加 `?debug`，console 有 `__work.hang([file])`、`__work.paste('文字')`、`__work.stopDemo()`。

## 踩過的坑

- 輪廓原本用 SVG 亂流濾鏡即時算，開場卡 0.9 秒、每次亮燈卡 0.35 秒。會動的頁面不要放大面積的 SVG 濾鏡。
- 拖曳途中拿不到檔名，HEIC 的 MIME 又是空字串，所以認不得的先當圖片亮，放手看到檔名才定案。
- 檔案放到正在晃的工具上，有時整個沒反應：游標底下的 SVG 零件一直換，瀏覽器拿最後一次 `dragenter` 決定要不要送 `drop`。所以 `dragenter` 也要 `preventDefault`（在 `intake.ts`）。
- Safari 放手前不給 `items`，拖檔案看起來會像拖文字，要看 `types` 有沒有 `Files`。
- 標籤的白底只是用來蓋洞的，墊在東西後面；放在前面會把晃過來、變大的東西切平。
- 按上一頁回來是 bfcache，畫面停在「拿走」那一刻，`pageshow` 要自己還原。
- 手機的牆比一個螢幕長，會處理檔案的工具要移到最前面，不然亮了也沒人看到。
