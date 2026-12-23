# 省錢證件照：快照亭

丟一張照片 → 找臉 → 推出頭頂和下巴 → 裁成規格 → 排滿一張相紙。全部在瀏覽器裡，沒有上傳。

| 在哪 | 做什麼 |
|---|---|
| `src/lib/idphoto/specs.ts` | 每種用途的尺寸、出處、查核日期，和三種相紙。**改數字先看 `source`，改完更新 `CHECKED` 與頁面上的日期** |
| `src/lib/idphoto/fit.ts` | 頭 → 裁切。換用途只重算這裡，不必重裁 |
| `src/lib/idphoto/layout.ts` | 排版與校正（公釐） |
| `src/lib/idphoto/face.ts`、`facefinder.bin` | 找臉，pico（MIT，nenadmarkus/pico，240 KB），第一次用照片或鏡頭才下載 |
| `src/lib/idphoto/head.ts`、`check.ts` | 頭頂在哪、背景白不白、該退件的理由 |
| `src/lib/idphoto/sheet.ts`、`jpeg.ts` | 畫相紙（預覽與下載同一支）、把 300 DPI 寫進檔頭 |
| `src/lib/idphoto/sitter.ts` | 示範的那個人 |
| `booth.ts` | 流程與畫面；`photo.ts` 解碼與找頭、`camera.ts` 鏡頭、`demo.ts` 沒人用時的戲、`export.ts` 輸出檔、`noises.ts` 聲音 |

- 瀏覽器只記 `wemee:id-photo`：用途、相紙、自訂尺寸、每種印表機量到的長度。照片不存。
- ibon 的可列印範圍官網沒寫，`PAPERS` 裡的 140×92 是照雷射印表機一般留白估的。誤差靠相紙上那把 10 公分的尺補回來。
- 官方只寫「幾吋」沒寫公分的用途，`loose` 一定要說是通用尺寸，測試會擋。
- 大字用 `public/fonts/noto-black-id-photo.woff2`，只含這件作品用到的字。改了招牌或按鈕的字要重做子集，不然會混到系統字。
- 加 `?debug`：`__work.state()`、`__work.take(file)`、`__work.makeFile('sheet')`。
