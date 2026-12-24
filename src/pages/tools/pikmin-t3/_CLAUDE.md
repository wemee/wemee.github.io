# 皮克敏搶菇計時器：交接

> 檔名前面的 `_` 是必要的，不然會變成公開路由。

一塊切開的土，**埋多深就是還要等多久**（對數尺度，`layout.ts` 的 `depthOf`）。
使用情境是路上、單手、螢幕很亮、趕時間：打開就能打數字，種下去只要一下。
黃色只在「最後一分鐘、冒出來了、現在可以按」時出現，不要拿去當裝飾。

| 在哪 | 做什麼 |
|---|---|
| `src/lib/pikmin/time.ts`、`beds.ts` | 算時間、存檔。`t3calc` 舊格式照樣讀寫，多了 `at`（毫秒）和 `kind` |
| `src/lib/pikmin/shot.ts` | 截圖是幾點截的：檔名、EXIF/XMP、檔案時間，都沒有就回 null，畫面要老實說 |
| `src/lib/pikmin/carry.ts` | 行事曆檔、傳給朋友的 `#k=` |
| `src/lib/pikmin/demo.ts` | 沒人用的時候自己演的劇本，第幾秒土裡有誰。版面測試照著它走一圈 |
| `src/lib/pikmin/layout.ts` | 誰站在哪裡、刻度線在哪、要不要換小一號。純函式，改版面先改這裡 |
| `src/lib/pikmin/mushrooms.ts`、`ground.ts` | 畫菇和土，只吃 Canvas context |
| `_app.ts` | 狀態、輸入、提醒 |
| `_stage.ts` | 動作：掉、鑽、頂、衝、拔。追著 `layout.ts` 給的位置跑，自己不決定位置，也不碰存檔 |
| `_awake.ts`、`public/tools/pikmin-t3/sw.js` | 背景節拍、通知、離線 |

## 版面的規矩（測試守著，`pikmin.test.ts` 的「誰站在哪裡」）

- 身體的中心、也就是「幾分幾秒」那串字的中心，落在它該在的刻度上。擠的時候不能把菇推離刻度，
  是那一層土變厚、線跟著菇走（`layout.ts` 的 `knots`），所以不管多擠刻度都是真的。
- 越早冒的越高，跨欄也一樣：最上面那朵就是下一朵。
- 地面上從右邊排過來：正在頂的在最右邊，早就冒了的往左讓。地上有人的時候，天空的字會縮小，空出一排給它們。
- 每朵冒出來，天空至少喊它 6 秒（`_app.ts` 的 `HOLD`），再換下一朵倒數；差不到 6 秒的一起喊。
- 提示、鍵盤蓋住多少，`covered` 就給多少，土會往上讓。放不下的留在下面，寫「下面還有幾朵」。
- iPhone 的 Safari 扣掉網址列只剩 664 高（SE 是 553），開著鍵盤就是第一屏。直著拿的手機，大數字和「用截圖」「×」
  同一行，省下來的高度給土；剩下的高度由 `layout.ts` 分給天空和土，再矮就把天空的字縮小（`is-squat`）。
  這些都看 `svh`，不要用 `@media (max-height)` 切兩套：網址列一收高度就變，鍵盤會跳。
- 5 分鐘那條線上的整句規則畫在 canvas 上，土太薄（`THICK`）就只寫「5 分」。改版面要在 390×664、360×640、375×553 看一圈示範。
- 字的大小由 `layout.ts` 的 `densities` 給，寫進 CSS 變數 `--name`、`--num`、`--lead`，不要在 CSS 另外寫死。

## 改之前先看

- `SPECIES` 的順序存在使用者的資料裡，只能往後加。菇刻意畫成菜市場的，不要靠近任天堂的造型。
- 大字是字體子集（`Pikmin Black`），只有「下一朵，幾點冒？冒出來了種下剛打掉再記一朵」這些字。改文案要重做：
  `pyftsubset NotoSansTC-Black.ttf --text='…' --flavor=woff2 --output-file=public/fonts/noto-black-pikmin.woff2`。
  使用者取的名字一律用系統字。數字是 Lilita One 的子集（`Fat Digits`，只有 0–9 和冒號）。
- 種完 0.7 秒內「種下」不會變成「剛打掉」（`settle`），不然連點兩下會多一朵。
- 地名佔位子：挖掉只清時間，地名還在。名額滿了要從「整理」刪地名，提示裡有按鈕直接過去。
- 菇的造型改了，`mushrooms.ts` 的 `half`、`crown` 要重量，名字會不會撞到靠它們算。
- iPhone 的 Safari 沒有 `window.Notification`，舊版直接讀它，一到提醒就整頁停住。讀之前一定要先檢查。
- 手機的鍵盤是 sticky，裡面不要用 `scrollIntoView`，整頁會跟著被捲走；`.pk` 的 `overflow-anchor: none` 也是為了這個。
- 沒事發生時每 3 幀才畫一次，加新動畫要讓 `busy` 知道（`_stage.ts`）。

網址加 `?debug`，console 有 `__work.skip(秒)` 快轉、`__work.beds`、`__work.takeShots([file])`。
