# 圖片處理工廠

一把 C 型夾夾照片。夾口就是檔案大小（夾口 ＝ √（現在 ÷ 原檔）），夾子背上的斜紋是「再小就看得出來」的地方。

| 在哪 | 做什麼 |
|---|---|
| `Lab.astro`、`lab.css`、`lab.ts` | 頁面；`lab.ts` 是總機，只管畫面 |
| `press.ts` | 夾子，純函式 `drawPress(ctx, 畫布大小, 狀態)`，直立（桌機）和躺下（手機）同一份 |
| `compare.ts`、`crop.ts`、`belt.ts` | 黃線對照、裁切框、輸送帶 |
| `sample.webp`、`sample.ts` | 範例照：自己寫 shader 算的風景，載入後加雜訊存成好幾 MB 的 JPG，讓數字是真的 |
| `src/lib/imagelab/` | 機房，在 worker 裡跑：解碼、裁轉縮、試壓、減色 PNG、讀 EXIF、ZIP |

`SmartEditor.tsx`、`iphone-cropper.css`、`index.ts` 和 `src/lib/image.ts` 是舊版，只剩證件照在用；證件照換掉就能整批刪。

## 怎麼決定壓到多小

1. 從圖上取 16 塊 128 px 拼成一張小樣，14 種品質都壓一次，得到「品質 → 大小」和「品質 → 看不看得出來」兩條曲線（`core.ts` 的 `probe`）。
2. `look.ts` 的 `damage` 給分：1 以下 1:1 看不出來，2（`BLURRY`）以上正常大小就看得到。常數是把同一張圖 10 種品質排在一起用眼睛調的。
3. 要壓到幾 KB 以下時照曲線猜品質，真的壓一次整張、修正曲線，再猜（`squeeze.ts`），多半兩三次就到。
4. 打字打的上限不必用滿：夠小就停在看不出差別。拉夾子則是拉到哪就是哪。

## 存出去的一定是現在的設定

設定（`recipe`）一改，手上的檔案就作廢，要等新的壓好。每張圖記著 `madeAs`（照哪一套設定壓的），`fresh(item)` 對得上才算數：
畫面上的數字會變灰、底下跑線，「存起來」「傳出去」「整箱下載」都從 `latest(item)` 拿檔案，還沒好就等，不會拿舊的。
新增任何一個會影響輸出的設定，只要放進 `recipe` 就自動跟上。

「小於幾 KB」最後是看手上那個檔案的大小（`core.ts` 的 `over`），不是看推算。`core.test.ts` 守著，各種格式的在 `core.sim.test.ts`（`npm run test:sim`）。

## 踩過的坑

- 沒拿過 `getContext` 的 OffscreenCanvas，`convertToBlob` 會丟錯。
- WebP 品質 100 在 Chrome 是無損，檔案會突然變大好幾倍，封頂 99。
- Safari 不會存 WebP，會默默給 PNG，所以存之前先試一張（`canSave`）。
- 小樣要對齊 16 px 再切，不然 JPEG 色塊位置不同，試壓的結果和整張對不起來。
- `damage` 要跳過前後都一片平的格子，不然白底上的幾行字糊了，分數會被白底拉低。
- 整張真的壓過的大小要記進曲線（`encode` 會做）。以前有一條路忘了記，就把 512 px 小樣的大小當成整張的，要 60 KB 給了 98 KB。
- UTIF 不能整份 TIFF 丟給它：它靠 `require` 找 pako（打包成 module worker 就沒有 ZIP 可解），把所有三色 JPEG 都當 YCbCr（存成 RGB 的變螢光綠），分層的、切磚加差分的也會解錯，而且都不說。所以 `tiff.ts` 自己拆塊、自己換顏色，只借它解壓縮；不認得的存法丟 `Unsupported`。
- 錯誤訊息（`oops`）寫上去就留著，等使用者做了下一件事（`calm`）才收；背後算好的結果不准蓋掉它。
- 按鈕裡的字會在按下去的瞬間換掉（離開輸入框就開始重壓），底下的元素被換掉的話瀏覽器不送 `click`，所以裡面的東西設 `pointer-events: none`。
- HEIC、TIFF 的解碼器不能寫在 `core.ts`：worker 預設打包成一整包，動態 `import()` 會被塞進去，人人都要下載 3 MB。HEIC 在頁面上動態載（它自己會開 worker），TIFF 是獨立的 `tiff.worker.ts`。
- worker 的 `onmessage` 是 async 就會交錯執行，要自己排隊。

網址加 `?debug`，console 有 `__work.add([file])`、`__work.setMax(100000)`、`__work.current`。
