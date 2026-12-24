# 街機廳（/game/）

老闆下班了，機器忘了關。每台機台一筆資料，標題、一句話、顏色、網址都從 `src/data/works.ts` 來。

| 檔案 | 做什麼 |
| --- | --- |
| `machines.ts` | 機台清單，一台一筆，順序就是走進去的順序 |
| `cabinets.ts` | 每台的外殼（`SHAPES`）與招牌字體（`FONT`） |
| `records.ts` | 「你上次打到哪」，只讀各遊戲自己的存檔 |
| `tune.ts` | 每台一個聲部（`PARTS`），全部在同一首曲子裡，走路就是混音 |
| `room.ts` / `parts.ts` | 店面、地板倒影、燈光 |
| `stage.ts` | 鏡頭、走路、投幣、螢幕上的短片 |
| `public/works/hall/` | 短片 `<id>.mp4`、第一格 `<id>.webp`、門口的圖 `door-wide.webp`／`door-tall.webp` |

## 換一台的畫面

1. 開那個遊戲，錄 6–9 秒自己在玩的樣子（有輪播就錄輪播）。不要錄到選單和按鈕，第一格就要看得懂是什麼遊戲。
2. 裁成螢幕的比例，壓成沒有聲音的 H.264，寬 400–512、每秒 12–15 格：

   ```bash
   ffmpeg -i 錄影.mov -t 8 -vf "crop=寬:高:x:y,fps=15,scale=480:340,format=yuv420p" \
     -an -c:v libx264 -preset veryslow -tune animation -crf 31 -movflags +faststart public/works/hall/<id>.mp4
   ffmpeg -ss 3 -i public/works/hall/<id>.mp4 -frames:v 1 /tmp/a.png && cwebp -q 72 /tmp/a.png -o public/works/hall/<id>.webp
   ```

3. `machines.ts` 那一筆寫上 `clip: [寬, 高]`。

整個資料夾不能超過 2.5MB、單支不能超過 260KB，`hall.test.ts` 會擋。

## 還沒有短片的機台

`pikmin-t3`、`parking` 現在沒有 `clip`。螢幕會照順序找：`/works/hall/<id>.webp` → `/works/<id>.webp` → 都沒有就貼一張「調整中」。
所以那兩件的新作品圖一合併進來，下次 build 就會自己換上；想讓它動，再照上面三步錄一支。

## 加一台

works.ts 加了一件 `door: 'play'` 的作品，這裡什麼都不做也會有一台標準機台。要給它自己的樣子：

1. `cabinets.ts` 寫一個函式回傳 `Model`（照抄最短的 `parking` 改），加進 `SHAPES`。單位是公尺，原點在地板正中央，正面朝 +z，記得 `place(screen)`。
2. `tune.ts` 的 `PARTS` 加一個聲部。
3. `machines.ts` 加一筆。`width` 是連旁邊雜物的寬度，量錯了測試會說。
4. 招牌用到新的裝飾字（不是標題裡的字），要補進 `src/pages/game/index.astro` 的 `glyphs`。

## 除錯

網址加 `?debug`，主控台有 `__work`：`jump(3)` 直接站到第 4 台、`lights(true)` 開燈、`lucky()`、`enter(3)`、`state`。

門口那張圖（`door-wide.webp`／`door-tall.webp`）是 3D 載好之前先看到的，前幾台的樣子改了就重拍：`__work.door()` 會停在進門第一格，把字藏起來截圖（1280×760 與 390×844）。
`__work.photo([鏡頭 xyz], [看哪 xyz], 視角, [亮著的台])` 可以擺拍，`public/works/game.webp` 與 `game-og.jpg` 就是這樣拍的。
