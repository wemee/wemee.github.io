# /physics/ — 物理專區技術交接

> 檔名前面的 `_` 是必要的。`src/pages/` 底下叫 `CLAUDE.md` 的檔案會變成公開路由並被寫進 sitemap。

## 這個專區的定位

一間 1960 年代的理化實驗室。每一課是一台儀器，裡面有一件怪事；玩法全區一致：**先下注再量**，
訪客先畫出或轉出自己猜的，按下去做實驗，螢幕疊上真的結果，再講一句中肯的話。
方向與各課的「那一刻」在 `docs/redesign/physics.md`。

它同時是數學專區的應用層：每一課都接回一頁數學（`PhysicsLayout` 的 `same`，對照表在零件 README 最下面）。

## 檔案分布

```
src/
├── layouts/PhysicsLayout.astro        # 一課的外框：怪事、桌面、銘牌、同一件事、插線的上一台／下一台
├── styles/themes/physics.css          # --ph-* 顏色與 .ph-* 質感（.ph-tape、.ph-engraved…）
├── components/physics/
│   ├── README.md                      # 零件用法與最短完整範例，做新的一課先讀這份
│   ├── Knob／Toggle／PushButton／Lamp／Scope／Bet／Recorder／Instrument／PatchBay／Phrases.astro
│   └── bench/                         # 只有首頁用：Machine（一台機器）、Switchboard（配電盤）、Door（往電波區的門）
├── lib/physics/
│   ├── bench/                         # 零件的接線：controls、scope、bet、recorder。純函式都有測試：dial 旋鈕刻度、
│   │   │                              #   glass 螢幕上的字放哪、sketch 手畫的線、phrases 標籤帶斷在哪
│   │   ├── room.ts                    # 首頁的規矩：電源、電流、跳電、沒人時自己開
│   │   └── previews/                  # 首頁八台機器：art 外殼、screens 會動的、models 算式（有測試）
│   ├── fft.ts                         # 手寫 radix-2 複數 FFT，uncertainty 與 tunneling 共用
│   └── {Name}Scene.ts                 # 還沒重做的舊課程用的 scene
└── pages/physics/                     # index、六課、nbody、traffic、rf/
scripts/physics-check/                 # npm run check:physics（nbody.ts 是 N 體那幾條）
```

`src/styles/physics.css`、`MathLessonLayout` 與 `mathSections.ts` 的 PHYSICS 是舊課程頁在用的，六課都換成
`PhysicsLayout` 之後就可以拆。`ResonanceScene.ts` 已經沒有頁面在用，只剩 `check:physics` 還會跑它。

## 首頁的規矩

- 第一屏是整個二樓，最下面露出約 44px 的樓板（「樓下是搬不上來的」），不然沒人知道還有一層。
  比例尺 `--s` 照視窗的寬與高取小的，機殼、間距、配電盤都乘它；標籤的字幾乎不縮放，所以算式裡有一段固定的高度，
  改了標題或標籤的高度要一起改。視窗太矮（1366×650 這種）就停在 0.78，不硬塞兩排。
- 面板上的旋鈕（`art.ts` 的 `dials`）都是真的，轉了叫 `screens.ts` 的 `tune`；關著的時候轉它就是開機。
  不要再畫只是裝飾的旋鈕：點到會掉進底下的連結，直接離開這一頁。同一個理由，旋鈕的名字由 `Knob` 的 `under` 刻，
  不要寫進外殼的 SVG；旋鈕和撥桿排成一排的操作台（`art.ts` 的 `deck`）整塊都不是連結。
- 進門時第一台已經開著（上一個人忘了關）；沒人碰，過幾秒旁邊幾台會自己開，一碰就停。
- 每台寫著吃幾安培（`amps`），全部打開是 15.8 A，超過 15 A 就跳電，**只跳一次**，扳回去之後不再為難人。
- 停電時一樓只剩門外照進來的陽光，所以一樓是一台一台變暗，不是整層套濾鏡。
- 小畫面都是真的在算（耦合振子的解析解、Metropolis、雙狹縫抽樣、穿隧機率、貝爾的 cos²、八字三體、環形道路跟車），
  不是動畫。改 `models.ts` 要跑測試。
- 外殼（SVG）與畫面（canvas）共用 `SPOT` 座標，改一邊要改另一邊。
- 關著的機器點一下是開機，開著的點一下是進那一課；標籤隨時都是連結。

## 新增一課的步驟

1. `src/data/works.ts` 加一筆（`series: 'physics'`、`order`），上一台／下一台與搜尋都從這裡來。
2. 寫 `src/pages/physics/{slug}.astro`，照 `src/components/physics/README.md` 的範例。
3. 算式放純函式檔，加 vitest 或在 `scripts/physics-check/run.ts` 加數值檢查。
4. 首頁加一台 `<Machine id amps glow>`，在 `previews/` 補外殼與小畫面。全開的電流要重算。

## 為什麼有 `npm run check:physics`

每一頁都在做**可驗證的量化主張**：高斯波包的 Δx·Δp 剛好 0.5、Ising 在 T_c 的 E/N 是 −√2、
CHSH 的 S 是 2√2、穿隧的 R + T = 1。這些用眼睛看 canvas 是驗不出來的。

這個 harness 用一個極小的 DOM stub（`domstub.ts`）讓**真正的 scene 類別**在 Node 底下跑，
沒有複製任何邏輯。TypeScript 的 `private` 只在編譯期存在，所以檢查透過 `any` 的方括號存取摸進內部 ——
這是刻意的，好處是 production 類別裡不必留任何測試用的後門。

它抓到過三個真的缺陷（都不是視覺 pass 找得到的）：

1. **共振預設太尖** — 原本用 V₀ = w = 3，共振峰在能量軸上比波包自己的 ΔE 還窄，
   量到的 T 只有 0.67，但頁面上寫「T ≈ 1」。改成 V₀ = w = 2 之後 T = 0.9585。
   這件事現在寫進了 `TunnelingScene.PRESETS` 的註解與課程步驟裡，因為它本身就是好教材。
2. **貝爾頁的操作指示是錯的** — 原本叫讀者把 Bob 的 b 移到 0° 說「S 會掉到 2 以下」，
   實際上那樣 S = 2.414，仍然違反。正確做法是把 b′ 移到跟 b 一樣（S = 1.414）。
3. **穿隧的障礙只有畫面寬度的 1%** — 課程叫讀者「看牆內的指數衰減」，但那根本看不到。
   因此加了下方的「障礙區放大」面板。

## 各頁實作上的關鍵決定

（還沒重做的舊頁。重做一課就把那一段改成新的。）

### coupled-oscillator
線性系統，用**解析解**逐點求值，沒有積分器也就沒有累積誤差。
軌跡面板不需要 history buffer —— 每個像素欄位直接代自己的 t 進公式。
「各質量的局部能量」把耦合彈簧的位能平分給兩顆，這是**約定不是定律**，頁面上有寫明。

### ising
- 96×96、週期性邊界、Metropolis 單格翻轉。
- ΔE 只有五個可能值，所以 `boltzmann` 是查表，不是每次呼叫 `exp()`。
- 磁化用**整數 `magSum`** 累加。曾經寫成從 `magnetization * N` 反推，那會在幾千次掃描後累積浮點誤差。
- 自動掃描是逐幀推進的狀態機，每個溫度**先跑 60 次掃描平衡再開始平均**。
  沒平衡就讀數，是做出一張會騙人的相變圖最快的方法。
- 已知限制：單格翻轉在 T_c 附近有臨界慢化。要更漂亮的曲線得換 Wolff / Swendsen–Wang 整塊翻轉。

### uncertainty
「方形波包」其實是超高斯 `exp(−(x/w)^8)`，不是真的矩形。真矩形的傅立葉變換是 sinc，
`⟨k²⟩` 在數學上發散，在有限格子上算出來的 Δp 會**隨格子大小改變** —— 那個數字沒有意義。

### double-slit
是**從已知分布抽樣**，不解波動方程。頁面第一段就講明了。
如果哪天改成直接畫曲線，這頁想證明的事就被抹掉了。
累積落點畫在固定解析度的離屏「底片」canvas 上，5 萬顆光子只花一次 `drawImage`。

### tunneling
- split-step Fourier + Strang 分裂，**天生么正**，所以機率總和恆為 1，不靠事後歸一化。
- 吸收邊界是必要的：FFT 讓格子變週期性，跑出右邊的波會從左邊繞回來污染反射率。
  被海綿吸走的機率**記在正確的那一側**，R + T 才會加回 1。
- 模擬值與課本平面波公式**本來就不會相等**，因為波包有 ΔE。兩個數字並排顯示就是要讓這個落差看得見。

### bell
- 三種產生器：量子 / 局域隱變數 / 最佳古典策略。
- 「局域隱變數」（共同偏振角 λ）的理論值**剛好是 2.000**（12 批次 200k 對，平均 1.99975 ± 0.00278）。
  所以讀者會看到 2.01 之類的讀數 —— 判定邏輯要求超出 **3σ** 才顯示「違反」，課程步驟裡也講了這件事。
- 每一對都**獨立隨機**挑測量角度。這不是裝飾，CHSH 假設兩邊的選擇自由且與 λ 無關。
- 頁面明確拒絕「觀測需要意識」「可以超光速傳訊」兩種常見誤解，也列出偵測 / 局域性 / 自由選擇三個實驗漏洞。

### nbody（不套課程版型，自己一頁）
- 兩個宇宙從一開始就疊在一起跑，橘光加藍光剛好是白的，所以裂開之前看起來只有三顆。
  兩邊只差第一顆星的位置（`HAIR` = 1e-6），手勢用「第幾格」記在 tape 裡，每個宇宙吃到的力逐位元相同。
- `NBodyCore.step()` 與 `demo.ts` 只准用加減乘除和 `sqrt`：這是混沌系統，`sin` 在各家瀏覽器差最後一位，示範的結局就會不一樣。
- 8 字本身很穩，一根頭髮推不散它，是手先把它攪亂的。手的質量 0.2 是掃出來的：更重常常直接甩掉一顆，剩兩顆互繞，反而不亂。示範的手自己是 0.25（`demo.ts`），路線是配著它挑的。
- 還沒裂開就甩到剩兩顆，叫「沒戲」（`Night.dull`）：說清楚、約五秒後自動倒帶；這時按「一百個宇宙」會改放示範的手，不要放出一百個一模一樣的。
- 鏡頭在 `Lookout.ts`，答應過「兩個宇宙各有一組星一直在畫面裡；一百個隨時看得到一半以上」。平移受「現在這個遠近裝得下多少」限制，所以不會先把星星甩出畫面再跳回去抓。
  星星會越飛越遠，演完就收工（`curtain`），停止計算、從裂開前反覆重播。收工要等畫面上真的看得出是兩條路（`parted`，差 30 px 以上）；24 秒還分不開就照實說。`nbody.test.ts` 用亂戳的手勢守著，改鏡頭一定要重跑。
- 頁面上的句子全在 `story.ts`（演出中）與 `ending.ts`（收工時），都是純函式；`stage.ts` 只負責把現況交給它。結局要看真正的結果決定，不要寫死。
  手機上一句只有一行的位置，折行會壓到「相差」讀數：`rehearsal.ts` 把每種狀況走一遍收集所有句子，`story.test.ts` 量它們在 360～412 寬都是一行。加新狀況時，`rehearsal.ts` 也要給它值。
- 下面那排譜線是「這一刻誰落單」，不是「誰被甩掉」：後者大半的宇宙十幾秒內都還沒有答案，加不到一百。
- 動到 `DT`、軟化、`HAND_MASS`、示範路徑，都要重跑 `nbody.test.ts` 與 `check:physics`；示範路徑改了，三種結局的比例會整個不同，要重找。
- 位置歷史存成貼圖，光尾、倒帶、一百個宇宙都是「從第幾格讀起」，沒有另外錄影。沒有 WebGL2 時走 `PlainPainter`。
- 封面圖是一百個宇宙裂開後第 180 格的真畫面。

## 待辦與已知取捨

- **`/math/nbody` 與 `/math/traffic` 已於 2026-08-24 搬進 `/physics/`**（頁面與 lib 都搬了：
  `src/lib/physics/nbody/`、`src/lib/physics/TrafficSimulator.ts`）。舊網址在
  `astro.config.mjs` 的 `MOVED_TO_PHYSICS` 留了轉址，**那兩條要長期保留** —— 舊網址已被索引，
  也散在部落格文章與站外連結裡。Astro 產生的轉址頁同時帶了 `noindex` 與 `canonical`，
  對純靜態主機來說已經是最好的做法；sitemap 用同一份 map 過濾掉它們。
- **沒有下拉選單**：頂端細條只有玩、學、用、讀四個入口。單一課程靠專區頁與 ⌘K 找，
  清單的唯一來源是 `src/data/works.ts`。

- **rAF 與瀏覽器 QA**：所有 scene 都靠 `requestAnimationFrame`。Chrome 視窗被遮住時
  `visibilityState` 會變 `hidden`，rAF **完全不跑**，畫面與數字都會凍在初始值。
  用 Playwright 做視覺驗證時，`browser_take_screenshot` 會強制產生一幀，可以拿來救。
  但動態物理量請用 `npm run check:physics`，不要靠瀏覽器。
