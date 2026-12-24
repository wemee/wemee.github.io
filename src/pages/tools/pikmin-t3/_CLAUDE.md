# 皮克敏搶菇計時器：交接

> 檔名前面的 `_` 是必要的，不然會變成公開路由。

一塊切開的土，**埋多深就是還要等多久**（對數尺度，`ground.ts` 的 `depthOf`）。
使用情境是路上、單手、螢幕很亮、趕時間：打開就能打數字，種下去只要一下。
黃色只在「最後一分鐘、冒出來了、現在可以按」時出現，不要拿去當裝飾。

| 在哪 | 做什麼 |
|---|---|
| `src/lib/pikmin/time.ts`、`beds.ts` | 算時間、存檔。`t3calc` 舊格式照樣讀寫，多了 `at`（毫秒）和 `kind` |
| `src/lib/pikmin/shot.ts` | 截圖是幾點截的：檔名、EXIF/XMP、檔案時間，都沒有就回 null，畫面要老實說 |
| `src/lib/pikmin/carry.ts` | 行事曆檔、傳給朋友的 `#k=` |
| `src/lib/pikmin/mushrooms.ts`、`ground.ts` | 畫菇和土，只吃 Canvas context |
| `_app.ts` | 狀態、輸入、提醒 |
| `_stage.ts` | 動作：掉、鑽、頂、衝、拔。不碰存檔 |
| `_awake.ts`、`public/tools/pikmin-t3/sw.js` | 背景節拍、通知、離線 |

## 改之前先看

- `SPECIES` 的順序存在使用者的資料裡，只能往後加。菇刻意畫成菜市場的，不要靠近任天堂的造型。
- 大字是字體子集（`Pikmin Black`），只有「下一朵，幾點冒？冒出來了種下剛打掉再記一朵」這些字。改文案要重做：
  `pyftsubset NotoSansTC-Black.ttf --text='…' --flavor=woff2 --output-file=public/fonts/noto-black-pikmin.woff2`。
  使用者取的名字一律用系統字。數字是 Lilita One 的子集（`Fat Digits`，只有 0–9 和冒號）。
- iPhone 的 Safari 沒有 `window.Notification`，舊版直接讀它，一到提醒就整頁停住。讀之前一定要先檢查。
- 手機的鍵盤是 sticky，裡面不要用 `scrollIntoView`，整頁會跟著被捲走；`.pk` 的 `overflow-anchor: none` 也是為了這個。
- 沒事發生時每 3 幀才畫一次，加新動畫要讓 `busy` 知道（`_stage.ts`）。

網址加 `?debug`，console 有 `__work.skip(秒)` 快轉、`__work.beds`、`__work.takeShots([file])`。
