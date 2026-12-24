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
│   ├── lessons/{課名}/                # 重做過的課：算式（有測試）與接線各自一檔
│   └── {Name}Scene.ts                 # 還沒重做的舊課程用的 scene
└── pages/physics/                     # index、六課、nbody、traffic、rf/
scripts/physics-check/                 # npm run check:physics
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

（標了「新版」的已經重做，其他是舊頁。重做一課就把那一段改成新的。）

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

### uncertainty（新版：盤式錄音機）
- 程式在 `src/lib/physics/lessons/uncertainty/`：`packet` 波形與頻譜、`ear` 耳力測驗規則、`keys` 琴鍵排法、`tape` 剪接台的畫、
  `peek` 按鍵上方的小窗、`piles` 量到的電子怎麼疊、`deck` 接線。零件在 `components/physics/uncertainty/`（帶盤、錶頭、琴鍵）。
- 中間那排「剩下幾毫秒 × 錶頭 × 音高糊掉幾赫茲」就是式子。錶頭是兩個寬度相乘是下限的幾倍，1 的地方釘了釘子。
- 「剩下的長度」是 4 個標準差（用 |ψ|² 算）。頻譜每種剪法只算一次 FFT，剪短只是把同一張圖拉寬。
- 「直剪」其實是超高斯 `2^(−|2u|^8)`，不是真的矩形。真矩形的 `⟨k²⟩` 在數學上發散，在有限格子上算出來的寬度會**隨格子大小改變**。
- 猜高低考的是耳朵分辨兩座山的本事，**不是**在考這條原理，頁面上講明了。不要改成「聽不出來就是證明」。
- 琴鍵的後半截十二格等寬，才能和螢幕的音高軸對齊；手機只有一個八度，螢幕的範圍跟著看得到的那排琴鍵走。
- 「用看的」只截中間 34 毫秒放大，兩段的波峰頂著同一條線（像游標卡尺）；照整段去畫，前兩格一個週期不到 2 px，會糊成一片。
- 考完小窗裡黃色那塊的面積就是紙條寫的百分比，所以小窗的橫軸用等距的赫茲，不用琴鍵那種對數軸。
- 量電子的點在 `piles`：左右就是那一顆真正的速度，上下是它在那一格裡第幾個到，高度和 `shape.bright()` 同一把尺。
  `shape.draw()` 一定要在頻譜的格子**裡面**內插。只回傳格點的話速度會變成一格一格的，疊起來是規律的假條紋，
  看的人會以為電子只能有那幾種速度（下一課又剛好在講條紋）。測試與 `check:physics` 會比每一格和曲線。
- 換成電子之後螢幕是線性的速度軸，畫出來的山和聲音版（對數音高軸）有一點點不同，這是對的。

### double-slit（新版：暗房）
- 程式在 `src/lib/physics/lessons/double-slit/`：`optics` 機率與抽樣、`crayon` 蠟筆與押得多準、`sheet` 底片的畫、`words` 講的話、
  `darkroom` 接線。放大機是 `components/physics/double-slit/Enlarger.astro`。
- 是**從已知分布抽樣**，不解波動方程，銘牌上有講明。如果哪天改成直接畫曲線，這頁想證明的事就被抹掉了；
  打之前也不能出現理論曲線，會破梗。
- 縫片和底片之間是不透光的皮腔：光子在那一段沒有軌跡可畫，不要在裡面補動畫。
- 一張曝光數的是**燈放出幾顆**（5000），不是底片收到幾顆，所以遮掉一條縫，底片就只有一半。
- 蠟筆只夠塗三分之一張，「塗到的地方接到幾成」才能拿來比；滿分是把最亮的地方塗滿（`best`）。
- 「塗得最巧」是照機率算的，押中幾成是抽出來的，塗得最好的人會超過它；超過就換一句講，不要把兩個數字並排印出來。
- 紙條上的條數（`stripes`）是沿著底片找亮度的峰，不能用 m × 條紋間距推：縫寬的時候亮紋會往中間移。
  最亮處在底片外面、只露進來一截的，另外用 `cropped` 講。
- 這一頁把房間的燈關掉：在頁面裡覆寫 `.room` 與 `--ph-ink`，沒有動 layout。選擇器要比 layout 的重（`.ph .room.room`）：
  一樣重時 dev 看起來對，build 之後 CSS 順序相反，暗房會變回灰綠牆。**改這頁的外觀一律看 build＋preview。**
- 紙條講的比較（「剛才全黑的地方」「燈一樣、縫一樣」）要看繩子上有沒有那張，沒打過的、旋鈕轉過的都不能拿來比；`words` 的 `seen` 管這件事。
- 「三張存成一張圖」在電腦上自己下載，手機才走 `shareCanvas`：Mac 的 Chrome 也有 `navigator.share`，會開系統分享而不存檔。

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
