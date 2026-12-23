# /physics/rf/ — 電波專區技術交接

> 檔名前面的 `_` 是必要的，理由見 `../_CLAUDE.md`。

## 定位

電波專區是物理專區的子專區，也是這個網站的**個人護城河**：使用者 2008 年的碩論做車載隨意網路
（VANET）的路由層，2026-08 寫了 LoRa/Meshtastic 兩篇文章。中文世界幾乎沒有互動式的電波傳播內容，
而這裡的每一頁都能接回既有的數學頁：

| 章 | 課 | 兌現的數學 |
|---|---|---|
| Ch1 把訊號送出去 | `link-budget` | dB、平方反比 |
| | `antenna` | `math/fourier` + `physics/uncertainty`（陣列因子＝孔徑的傅立葉變換） |
| Ch2 真實世界的破壞 | `fresnel` | `physics/double-slit`（繞射） |
| | `multipath` | `probstat/lln-clt` + `distributions`（Rayleigh 來自 CLT） |
| Ch3 極限與網路 | `shannon` | `probstat/entropy`（容量的單位是 bit） |
| | `mesh` | 兩篇 LoRa 部落格文章 |

`mesh` 那頁就是 memory 裡延後很久的「Mesh 模擬器」，它是
[當年我們拼命避免廣播風暴](/blog/meshtastic-broadcast-storm) 那篇文章的可操作版本。

## 一座山、六課

2026-12 起整區是同一張登山地圖：六課是路線上的六站，一起把「我在這裡，我沒事」送下山。
**做課、改課先讀 `src/components/rf/README.md`**：故事線、每一站可用的已驗證數字、骨架與零件用法、舊頁面寫錯過的地方都在那裡。
故事順序（`src/lib/rf/map/story.ts`）是 link-budget → fresnel → antenna → multipath → shannon → mesh：先發現山擋著，才需要把電波對準山屋。

## 檔案

```
src/layouts/RfLayout.astro       # 骨架：地圖第一屏、圖名、路線條、布條面板、地圖背面
src/styles/themes/rf.css         # 配色與地圖上的圖示。橘色只給訊號
src/components/rf/               # 無線電、手機、剖面圖、圖例、接圖表、布條，和 README
src/components/rf/home/          # 只有專區首頁用：六個頻道的六種看法、步程表、最短步行那一題
src/lib/rf/radio.ts              # 純函式：FSPL、菲涅耳、刀鋒繞射、香農、雜訊底、四組真實系統參數
src/lib/rf/map/                  # 地形、地名、視線、覆蓋、走路、底圖、電波、進度
  terrain.data.ts                # 產生的檔案，不要手改
scripts/rf-map/                  # 山怎麼長出來的（固定亂數種子＋雨水侵蝕）。改了會動到所有課的數字
src/lib/rf/lessons/              # 每一課自己的：<課>.ts 是規則（沒有畫面），<課>-page.ts 是互動，其他是畫圖
src/lib/rf/*Scene.ts、MeshSim.ts # 舊課程頁的場景；一課翻新完就收掉自己的那支
scripts/rf-check/                # npm run check:rf
```

版面有兩種排法（攤開、直排），條件寫在 `RfLayout.astro` 開頭；直排時地圖用 grid 自動吃剩下的高度，
列的位置都寫死，後來冒出來的東西不會把地圖擠走。地圖知道面板在哪（`view.ts` 的 `frameClear`、`stepOut`，`basemap.ts` 的 `labelPlan`），
鏡頭、拖曳、地名、標籤都靠它閃開，所以不要在單一頁面裡用寫死的座標避面板。

山是虛構的，地名是訊號的笑話；頁面上要講明。地形損耗用 ITU-R P.526 的 Bullington 法，
沒算樹林、身體、雨和多路徑，課裡要用就當假設值另外扣並寫出來。

還沒翻新的課仍用 `MathLessonLayout` 和 `src/styles/physics.css`（`.phy-*`）。

## 真實系統的數字都是可查證的

`radio.ts` 的 `RADIO_PRESETS` 不是憑感覺填的，改動前請先驗算：

- **LoRa SF11/250 kHz**：速率 `11 × 250000 / 2¹¹ × 4/5 = 1074 bps`；
  靈敏度 `−174 + 10log₁₀(250k) + 6 (NF) + (−17.5) (SF11 解調門檻) = −131.5 dBm`。
- 四個系統的實際速率**全都低於各自的香農容量**（17% / 39% / 61% / 22%），
  這是 `check:rf` 在驗的事。如果有人改了參數讓某個系統超過容量，那頁的主張就垮了。

## 三個模型上的關鍵決定（都被驗證推翻過一次）

### 1. 多路徑：幾何決定相位，振幅是設定值

舊版試過用幾何算散射路徑的振幅：`1/(L₁+L₂)` 太平均，`1/(L₁L₂)` 又會讓最近的散射體獨大，
包絡的 `E[r]` 從 0.886 掉到 0.17。真實世界的反射強弱也是量出來的，不是推導出來的。

現在是固定的六條路（`src/lib/rf/lessons/multipath.ts` 的 `WALLS`）：從哪個方向來、走多遠，用歸零山的地形量；
剩幾成振幅是**假設值**，頁面上有講明。只看兩公尺見方，所以當成平行波。
振幅差不多大，平均起來就接近 Rayleigh（`check:rf` 驗 `E[r] ≈ √π/2`）；山屋直接來的那條剩 2.7 dB，所以洞是真的收不到。

### 2. 多路徑：洞的位置就是關卡

起點（`PIT`）在一個 −26 dB 的洞中間，兩面旗子（`FLAGS`）中間一支天線直走會斷、繞得過去、兩支隔 λ/2 直走不會斷。
這些是掃描整片場挑出來的，`multipath.test.ts` 守著。**改了頻率、六條路的振幅或地形，要重挑**，不要只改測試的數字。

走路速度有上限（`PACE`），每 4 毫米聽一次（`stroll`），所以滑鼠甩再快也跳不過洞。
畫面上的格子是 1.25 公分，遠小於 λ/2 的 16 公分；2.4 GHz 時格子會再細一點，不然畫出來的是混疊。

### 天線：放大四百倍的是波長，不是角度

地圖上的波紋和天線照真的方向、強弱算（`antenna.ts`），只有波長放大四百倍，不然 32 公分在兩公里上看不見。
省電 20 dB、鐵皮屋頂 30 dB、帳篷要小聲到十分之一，都是為了出題訂的假設值。四種做法都有解由 `antenna.test.ts` 守著。
波紋是 WebGL2 畫的（`antenna-field.ts`）；沒有 WebGL2 就退回全區共用的 `drawWaves`，看得到亮路，看不到干涉。

### 3. Mesh：退避時間必須跟空中時間成比例

`naive` / `dedupe` 的退避原本寫死 `rnd() * 20` ms。這讓「把空中時間縮小 10 倍假裝是 Wi-Fi」
這個實驗變得沒有意義（退避沒跟著縮，比例整個跑掉），而課程裡就有這一步。

改成 `rnd() * airtimeMs * 0.06` 之後，**同時縮放空中時間與 CW，結果不變**（`check:rf` 有驗，
送達率漂移 < 0.2 個百分點）。這也讓頁面可以誠實地說：這個模型只在乎比例，不在乎絕對時間。

## MeshSim 的模型範圍

模擬：半雙工、任何重疊的可聽見發送都造成碰撞、hop limit、四種轉送策略。
`meshtastic` 模式的退避是 `CW × (1 − 距離/半徑)` —— 越遠退避越短，也就是拿距離當 SNR 的代理，
對應 Meshtastic 實際使用的 SNR 排序競爭視窗。

**沒有模擬**：捕獲效應（所以碰撞數字偏悲觀）、CSMA defer（所以看不到 exposed terminal 的浪費）、
節點移動、ACK 與重傳。這些都寫在頁面的「這個模型沒有處理的事」裡，不要在程式裡偷偷補一半。

比較用 `compareModes()`：四種策略跑在**完全相同的佈點集合**上再平均。單一次的結果幾乎只反映
運氣（源節點剛好落在連通性好的位置與否），拿來比較會得出隨機的結論。

## 內容上的紅線

使用者自己寫過 [那篇 Meshtastic 文章](/blog/meshtastic-broadcast-storm)，裡面明確**推翻**了
「Meshtastic 放任廣播風暴」這個常見說法。正確的說法是：

> 它保留了 1999 年那套廣播抑制術（重複抑制、轉送前先聽、hop limit、SNR 決定的競爭視窗），
> 但把整個路由層丟掉了。

而它敢丟掉路由層的理由是**空中時間**（LongFast 1.07 kbps，一個 16 bytes 封包佔 354 ms，
比 802.11g 慢五萬倍）加上**節點幾乎不動**。改這頁的文字前先讀那篇，不要把已經被推翻的說法寫回去。

## 待辦

- ~~`/math/nbody` 與 `/math/traffic` 仍掛在數學底下~~ — 2026-08-24 已搬進 `/physics/`，
  轉址設定見 `astro.config.mjs`。
- 可能的後續：都會區路徑損耗模型（Hata / COST-231）、OFDM 與頻率選擇性衰落、
  LoRa chirp 展頻本身的解調過程。
