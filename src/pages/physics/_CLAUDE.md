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
│   ├── lessons/                       # 重做過的課，用課名當檔名：tunneling／ising 是純物理（有測試），
│   │                                  #   tunneling-stage 是舞台、ising-lens 是目鏡（WebGL）
│   ├── fft.ts                         # 手寫 radix-2 複數 FFT，uncertainty 與 tunneling 共用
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

1. **共振預設太尖** — 舊版穿隧原本用 V₀ = w = 3，共振峰在能量軸上比波包自己的 ΔE 還窄，
   量到的 T 只有 0.67，但頁面上寫「T ≈ 1」。
2. **貝爾頁的操作指示是錯的** — 原本叫讀者把 Bob 的 b 移到 0° 說「S 會掉到 2 以下」，
   實際上那樣 S = 2.414，仍然違反。正確做法是把 b′ 移到跟 b 一樣（S = 1.414）。
3. **穿隧的障礙只有畫面寬度的 1%** — 課程叫讀者「看牆內的指數衰減」，但那根本看不到。

重做過的課把物理抽到 `src/lib/physics/lessons/`，檢查各自一個檔（`scripts/physics-check/tunneling.ts`、`ising.ts`），
由 `run.ts` 呼叫。跑得久的統計放 `*.sim.test.ts`（`npm run test:sim`）。

## 各頁實作上的關鍵決定

（還沒重做的舊頁。重做一課就把那一段改成新的。）

### coupled-oscillator
線性系統，用**解析解**逐點求值，沒有積分器也就沒有累積誤差。
軌跡面板不需要 history buffer —— 每個像素欄位直接代自己的 t 進公式。
「各質量的局部能量」把耦合彈簧的位能平分給兩顆，這是**約定不是定律**，頁面上有寫明。

### ising（已重做）
一台目鏡特別大的顯微鏡，手指是熱的。物理在 `lessons/ising.ts`，畫面在 `lessons/ising-lens.ts`。
- 128×128、週期邊界、單格 Metropolis。邊長是 2 的次方才能用位元遮罩找鄰居；磁化與能量都用整數邊翻邊加。
- **加熱曲線一定要從全部對齊的低溫往上**（`Heating`）。舊版從高溫往下掃，來不及長成單一磁區，T=2 量到 0.67 以下（該有 0.91）。
  靠近臨界溫度多等一點；整條對 Onsager 精確解，差最多 0.01 左右，`check:physics` 守著。
- 畫的是「多數派佔幾成」（(1+|M|)/2，100%～50%），不是 |M|，沒學過磁化的人才看得懂。
- 開場自己演（`ghost`）：先貼著看幾根磁針 → 拉遠 → 整片幾秒內倒向同一邊 → 燙一個洞給你看它補回來 → 燒掉換另一色贏。
  用的是挑過的種子（`SHOWS`，測試守著它們多快倒完），改了抽亂數的順序就要重挑。
- 急冷有三四成會僵成兩派直條，這是真的物理，當成劇情。兩色各自頭尾相接繞成一圈就是僵住（`Ising.deadlocked`），
  這在很早就定了，所以三秒左右就能說（`Quench`），不必真的等到它不動。
- 僵住之後手指換成磁鐵：熱不挑邊，燙過的地方還是一半一半，只能碰運氣；磁鐵挑邊，按住一次就切斷（sim 測試守著）。
  升溫也不是好提示：2.1 度要上萬次掃描才破得了。
- 每秒掃描次數分三種（`PACE`）：平常慢，手指燙的洞才看得到癒合；比賽快；高倍要慢到看得清楚一根一根翻。
  畫面用的是每一格的平滑值，不是當下的正負號，才不會每秒閃幾十次，高倍時磁針也才會真的轉過去。
- 手機上目鏡黏在上緣（`.eye` sticky），下面的螢幕、旋鈕、急冷都在它底下操作，加熱時曲線和垮掉的整片一定同時看得到。
  它佔滿寬度，所以快速滑過是捲頁、按住一下再拖才是加熱（`touchmove` 那一段）。
- 「我猜」只會避開 `beam.text` 寫過的字，所以沿著量出來的曲線寫一串空白（`keepClear`），它就不會壓在線上。

### uncertainty
「方形波包」其實是超高斯 `exp(−(x/w)^8)`，不是真的矩形。真矩形的傅立葉變換是 sinc，
`⟨k²⟩` 在數學上發散，在有限格子上算出來的 Δp 會**隨格子大小改變** —— 那個數字沒有意義。

### double-slit
是**從已知分布抽樣**，不解波動方程。頁面第一段就講明了。
如果哪天改成直接畫曲線，這頁想證明的事就被抹掉了。
累積落點畫在固定解析度的離屏「底片」canvas 上，5 萬顆光子只花一次 `drawImage`。

### tunneling（已重做）
一道有貓門的鉛牆：電子過去的時候門沒開。物理在 `lessons/tunneling.ts`，舞台在 `lessons/tunneling-stage.ts`。
- 單位是真的：Å 與 eV，一片板子 1 Å。牆厚永遠是整數格，**模擬和公式用同一個厚度**，舊版兩者的落差主要是格子造成的。
- 每一顆過不過，用 `packetChance`（對波包的能量寬度平均過的精確公式）真的抽籤；`check:physics` 守著它和模擬一致。
- split-step ＋ Strang 分裂，天生么正；吸收邊界吸走的機率**記回正確的那一側**，R + T 才會加回 1。
  格距不能再切細：最快的波一步的相位超過 π 就會長出雜訊，六片牆時量到的 T 會多二十倍。
- 玻璃裡畫的是波高 |ψ| 不是機率，漏過去的才看得見；右邊那扇照十倍換檔，畫面上寫著放大幾倍。
- 舞台的機殼是 DOM，`data-spot` 量位置，會動的全部畫在蓋在上面的一張 canvas。改版面只要改 CSS。
- 開場的亂數種子挑過（第四顆會過），機率沒有動。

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
