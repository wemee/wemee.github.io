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

## 踩過的坑

- 沒拿過 `getContext` 的 OffscreenCanvas，`convertToBlob` 會丟錯。
- WebP 品質 100 在 Chrome 是無損，檔案會突然變大好幾倍，封頂 99。
- Safari 不會存 WebP，會默默給 PNG，所以存之前先試一張（`canSave`）。
- 小樣要對齊 16 px 再切，不然 JPEG 色塊位置不同，試壓的結果和整張對不起來。
- `damage` 要跳過前後都一片平的格子，不然白底上的幾行字糊了，分數會被白底拉低。
- HEIC、TIFF 的解碼器不能寫在 `core.ts`：worker 預設打包成一整包，動態 `import()` 會被塞進去，人人都要下載 3 MB。HEIC 在頁面上動態載（它自己會開 worker），TIFF 是獨立的 `tiff.worker.ts`。
- worker 的 `onmessage` 是 async 就會交錯執行，要自己排隊。

網址加 `?debug`，console 有 `__work.add([file])`、`__work.setMax(100000)`、`__work.current`。
