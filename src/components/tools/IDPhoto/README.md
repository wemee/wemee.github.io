# 省錢證件照：快照亭

丟一張照片 → 找臉 → 量出頭頂和下巴 → 裁成規格 → 排滿一張相紙。全部在瀏覽器裡，沒有上傳。

| 在哪 | 做什麼 |
|---|---|
| `src/lib/idphoto/specs.ts` | 每種用途的尺寸、出處、查核日期，和三種相紙。**改數字先看 `source`，改完更新 `CHECKED` 與頁面上的日期** |
| `src/lib/idphoto/fit.ts` | 頭 → 裁切。換用途只重算這裡，不必重裁 |
| `src/lib/idphoto/layout.ts` | 排版與校正（公釐） |
| `src/lib/idphoto/face.ts`、`facefinder.bin` | 找臉，pico（MIT，nenadmarkus/pico，240 KB），第一次用照片或鏡頭才下載 |
| `src/lib/idphoto/marks.ts`、`facemesh.bin` | 標出五官：下巴尖、眼睛、嘴唇。MediaPipe FaceMesh（Apache-2.0）剪成 260 KB，自己算，不用執行環境。用 `scripts/idphoto/facemesh.py` 重做 |
| `src/lib/idphoto/head.ts`、`check.ts` | 頭頂在哪、背景合不合規定、該退件的理由 |
| `src/lib/idphoto/sheet.ts`、`jpeg.ts` | 畫相紙（預覽與下載同一支）、把 300 DPI 寫進檔頭 |
| `src/lib/idphoto/sitter.ts` | 示範的那個人 |
| `booth.ts` | 流程與畫面；`photo.ts` 解碼與找頭、`camera.ts` 鏡頭、`demo.ts` 沒人用時的戲、`export.ts` 輸出檔、`noises.ts` 聲音 |

## 下巴與頭頂怎麼量、多準

- **下巴**看 FaceMesh 的 152 號點。拿 64 張公開的官方肖像（男女、膚色、鬍子、雙下巴、笑開的都有）對過：照片放大、尺的零點隨機挪開，用眼睛標下巴尖，標完才跟模型比。頭印成 3.4 公分時平均差 0.04 公分，最多 0.09。數字在 `chin.fixture.json`，測試擋在 0.12；照片是真人的，不放進 repo。
  - 有兩張第一次標的跟模型差 0.13、0.18 公分，再放大看是標錯（一張標到雙下巴、一張圖太糊），重標過。照第一次標的算，最多差 0.18。對外就說「不到 0.2」。
- 不要再用「臉框乘固定比例」猜：同一批照片會差到 0.4 公分，合格的會退、不合格的會過。
- **頭頂**從照片上緣一欄一欄往下走，顏色跟背景斷開的地方連成一個弧就是。背景太花、頭髮跟背景一樣黑、頭頂被切掉就量不到。
- 量不到的線放進 `guessed`：招牌會問「線對嗎」、放大鏡壓在線上，拉過或按「對」才會說過了；沒看過就按存，會先攔一次。
- 臉轉開太多會退（嘴巴偏離兩頰中間，超過額頭到下巴的 18%）。
- 嘴巴只退露出牙齒的（縫佔額頭到下巴 5.6% 以上），中間分不出來就不講。
- 背景照 `specs.ts` 的 `backdrop` 各退各的：白、淺色、素色。官方沒寫的不填，也就不檢查。

- 瀏覽器只記 `wemee:id-photo`：用途、相紙、自訂尺寸、每種印表機量到的長度。照片不存。
- ibon 的可列印範圍官網沒寫，`PAPERS` 裡的 140×92 是照雷射印表機一般留白估的。誤差靠相紙上那把 10 公分的尺補回來。
- 官方只寫「幾吋」沒寫公分的用途，`loose` 一定要說是通用尺寸，測試會擋。
- 大字用 `public/fonts/noto-black-id-photo.woff2`，只含這件作品用到的字。改了招牌或按鈕的字要重做子集，不然會混到系統字。
- 加 `?debug`：`__work.state()`、`__work.take(file)`、`__work.makeFile('sheet')`。
