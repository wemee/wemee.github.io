# Probability & Statistics Subsection — Handoff

This file documents the `/math/probstat/` subsection so any future Claude
session can pick up modifications without re-deriving context. Mirrors the
structure of the sibling handoffs at `src/pages/math/linalg/CLAUDE.md` and
`src/pages/math/calculus/CLAUDE.md`.

## 2026-12 改版：先看這段

- 專區首頁（`index.astro`）已經換成作業簿封面：按住一直丟兩顆骰子，山自己長出來（`src/lib/math/covers/dice.ts`、`diceMount.ts`）；目錄是拆開的骰子，點數是第幾課。課的順序、名稱、介紹都從 `src/data/works.ts` 的 `series: 'probstat'` 來，**加一課不用改首頁**，但要在 `src/lib/math/figures/` 加一格同名的小圖（`figures.test.ts` 會提醒）。
- 新的課程頁一律用 `src/layouts/MathLayout.astro` 和 `src/components/math/README.md` 的零件。下面寫的 `MathLessonLayout`、`MathPageNav`、`probstat.css`、`MATH_SECTIONS` 是舊骨架，只給還沒換的課用；最後一課換完就整組刪掉，這份文件下面的舊段落也一起刪。
- 數學算式（矩陣分解、分布、數值方法）的純函式照樣可以用，換的是畫面。

### 第 3、4 課（bayes、mle）

- `bayes`：第一幕的一千個人是一條隊伍 `[漏掉][抓到][冤枉][沒事]`，陽性是中間連續的一段，三支旗子就是這一段的頭、中、尾。**畫面上的數字全部來自人頭**（`heads()`），所以第三次複驗是 7 ÷ 8 = 88%；人少到和公式差超過 1.5% 時，圖上會用鉛筆補一句「公式是 91%」。第二幕 `tackMount`：山＝`Beta(1+鉛筆+墨水, …)`，`stand()` 用累積值取整，永遠剛好兩百人。
- `bayes` 的版面在 `bayesLayout.ts`（純函式）：先扣掉字、旗子、尺一定要的高度，剩下的再分給人群和隊伍，人群有下限，所以紙再矮也不會算出負的尺寸。改版面先跑 `bayes.test.ts` 的「版面」。
- 「猜」要真的移動過才算；只點一下「你」不算，點尺他會走過去（`stroll()`），站定 1.1 秒才開始驗。
- `mle`：抓點只有一個（旗子），左右是 μ、上下是頂高，用 `widthOf()` 換成 σ。天上的點是整張概似地圖。找到以後 `glued`，手不在旗子上帳篷就自己待在最好的位置，拖腳印就會看到它被拐走。最好的帳篷和線都用公式算，沒有迭代。
- `mle` 第二、三題是同一個實驗做兩次：同一個腳印、拖同樣遠，圓帳篷（平均）被拽走，尖帳篷（中位數）一步都不動。`PULL` 是一個腳印最多離原地幾步，任何一個腳印拖到底都要過 `TUG`；`rerun()` 決定第三題的虛線腳印在哪。`mle.test.ts` 的「換你：拖一個腳印」守著這一對，改腳印或門檻都要重跑。
- `mle` 的鏡頭在 `mleView.ts`（純函式）：`room()` 是四邊要留給字和按鈕的 px，`frame()` 保證最大的正方形四個邊都在畫面內。拖著的時候只退後不拉近（`cover()`），手指跑到鏡頭外，腳印會一步一步自己走出去。
- 兩頁都有三條 `--stage-h` 的 media query，保證橫拿的手機至少有 330px 高。

### 第 5 課 markov、第 6 課 entropy（已換新）

都在 `src/lib/math/probstat/lessons/`，規則、畫法、接線分開：

| 檔案 | 做什麼 |
|---|---|
| `markov.ts` | 藏起來的地形、醉漢的四條規則（Metropolis）、對答案的等高線、漏掉哪一塊 |
| `markovArt.ts`／`markovMount.ts` | 鞋印和醉漢／第一張圖的接線 |
| `rooms.ts`／`markovRooms.ts` | 第二張圖：五個房間六十個人。`WIDE` 給電腦、`TALL` 給手機，是兩張不同的平面圖，門的編號共用 |
| `entropy.ts` | 問題樹：`total`（總題數）、`waste`（每題白問幾題）、`cleverest`（霍夫曼） |
| `entropyArt.ts`／`entropyMount.ts` | 六種點心、紙條、同學／圈選、掉落、搬點心 |

- 加一張藏起來的地形：在 `markov.ts` 寫一個 `Terrain`（高度 0～1），再加進 `markovMount.ts` 的紙。步長要用模擬挑，`markov.sim.test.ts` 管「第 2 張紙預設會漏掉一座、拉開才過得了」。
- 筆記裡寫的數字（30 題、34 題、57 題、白問 27 題、「只剩四成多」、廁所四分之一）全部有測試，改了規則先看測試。
- 「走出 N%」和「該有 N%」要用同一種分法：`patches` 把整張紙分給最近的那座山，兩邊各自加起來都是 100%。只改一邊，數字就會永遠對不起來。
- 房間門邊的次數，`settling` 算好的那幾秒過了才開始數。從一開始就數的話，會把「全部從廁所衝出來」也算進去，兩邊永遠差那一批人。趕人、開關門都要重算（`clear`）。
- 熵的示範（`demo`）跑到一半，任何按鈕都可能被按：先決定樹要留（換同學）還是要擦（`wake`），再把 `demo` 關掉。只叫 `paper.touch()` 停不了它。
- 改點心的天數要一起改筆記：16 天、8／4／2／1／1 剛好都是 2 的次方，熵才會是整數題。
- 紅筆字一律先判定再寫，不要在 `play` 裡每一幀呼叫 `check`。

## What's here

6-page teaching subsection.
All 6 pages use Canvas 2D (no Three.js). Pages mirror the structure of
`/math/calculus/` (Canvas2DBase + per-scene draw + KaTeX-typeset teaching
copy).

| Slug             | Chapter | Scene class           | Notable                          |
|------------------|---------|-----------------------|----------------------------------|
| `distributions`  | 1       | `DistributionScene`   | 5 distributions, PMF/PDF + CDF   |
| `lln-clt`        | 1       | `LLNCLTScene`         | Mode toggle (LLN / CLT), 4 sources |
| `bayes`          | 2       | `lessons/bayesMount`、`tackMount` | 已改版：一千個小人；圖釘與兩百人的山 |
| `mle`            | 2       | `lessons/mleMount`、`fitLineMount` | 已改版：帳篷與腳印；紅色正方形塞進框 |
| `markov`         | 3       | `lessons/markovMount`、`markovRooms` | 已改版：醉漢的腳印；五個房間六十個人 |
| `entropy`        | 3       | `lessons/entropyMount` | 已改版：問題樹與點心 |

Live at https://wemee.github.io/math/probstat/

## File map

```
src/
├── components/
│   └── MathPageNav.astro       # prev/next + supplements; used by every page
├── styles/
│   └── probstat.css                # Shared input/control styles. `.ps-` prefixed
│                                   # to avoid colliding with .calc-* / .m-* in
│                                   # the other two subsections. Imported by every
│                                   # lesson page.
├── lib/math/probstat/
│   ├── mathSections.ts            # MATH_SECTIONS.probstat.pages (curriculum order) +
│   │                               # SUPPLEMENTS map (extensibility hook).
│   ├── Canvas2DBase.ts             # DPR scaling, ResizeObserver, rAF-deduped
│   │                               # render, destroy. Duplicated from calculus/
│   │                               # — extract to src/lib/math/Canvas2DBase.ts
│   │                               # if a third subsection appears.
│   ├── mathHelpers.ts              # PDF/PMF/CDF for 5 distributions + Beta;
│   │                               # samplers (Box-Muller, Knuth Poisson,
│   │                               # inverse-transform exp); logGamma (Lanczos),
│   │                               # erf (A&S 7.1.26); fmt() display helper.
│   ├── DistributionScene.ts        # PMF/PDF top + CDF bottom, 5 distributions
│   ├── LLNCLTScene.ts              # Top: source dist; Bottom: running mean (LLN)
│   │                               # or sample-mean histogram + normal overlay (CLT)
│   ├── lessons/                    # 改版後的課。bayes.ts、mle.ts 是規則（有測試），
│   │                               # *Art.ts 是畫法，*Mount.ts 是接線
└── pages/math/probstat/
    ├── index.astro                 # 封面＋目錄（資料從 works.ts 來）
    ├── distributions.astro
    ├── lln-clt.astro
    ├── bayes.astro
    ├── mle.astro
    ├── markov.astro
    ├── entropy.astro
    └── CLAUDE.md                   # This file
```

## How to extend

### Add a supplementary reading to a page
Edit `src/lib/math/probstat/mathSections.ts`:
```typescript
export const SUPPLEMENTS: Record<string, Supplement[]> = {
  bayes: [
    { label: "醫療檢測偽陽性的計算範例", description: "貝氏在 base-rate fallacy 上的應用" },
    { label: "3Blue1Brown · Bayes theorem", href: "https://...", description: "影片版" },
  ],
};
```
Entries auto-render in the "📚 補充閱讀" box rendered by `MathPageNav`.

### Edit teaching content on a page
Inside the page's `.astro`, in the `<section class="mt-12 max-w-3xl mx-auto prose-content">`
block. KaTeX via `tex(s, displayMode)` helper, inject with `set:html`.

### Add a new distribution to the `distributions` page
1. Add PDF/PMF/CDF/sampler to `mathHelpers.ts`.
2. Add `DistributionKind` literal in `DistributionScene.ts`.
3. Add a `case` to `pdfOrPMF`, `cdf`, `xRange`, `stats`.
4. Add to the `DISCRETE` set if applicable.
5. Add a button + a `[data-params]` block in `distributions.astro`.
6. Wire its sliders in the page's `<script>`.

### Add a brand-new page (e.g., Chapter 4: Hypothesis testing, Information geometry)
1. Create `src/pages/math/probstat/<slug>.astro` (copy `distributions.astro` as the
   template most-isolated-from-shared-data). The page wraps its body in
   `<MathLessonLayout section="probstat" slug="<slug>" seoTitle="..."
   seoDescription="...">` with a `<p slot="tagline" ...>` lede — the layout
   renders the breadcrumb, chapter eyebrow, emoji+title and the trailing
   MathPageNav from the registry, so the page only supplies the widget + prose.
2. Add the entry to `MATH_SECTIONS.probstat.pages` in `mathSections.ts` — single
   source of truth for prev/next order, visible title/emoji and the chapter
   eyebrow (`parts` map). Set `displayTitle` only if the `<h1>` should differ
   from the short nav `title`.
3. Add `SUPPLEMENTS[slug] = []` to the section.
4. 在 `src/lib/math/figures/` 加一格同名的小圖（首頁目錄會自己長出來）
5. Add the lesson to `src/data/works.ts` (`series: 'probstat'`, `order`).

## Conventions

### TDZ trap with element refs (CRITICAL — same as calculus)
**Every page declares element refs BEFORE constructing the scene.** Scenes call
`emitUpdate()` synchronously in their constructor → onUpdate → renderState
reads refs. If refs are declared after `new ...Scene(...)`, they're in the
Temporal Dead Zone and throw a silent ReferenceError that kills the rest of
the DOMContentLoaded callback. See calculus CLAUDE.md for details.

not React events). Pattern:
```ts
this.canvas.style.touchAction = 'none'; // disable pull-to-refresh on touch
this.canvas.addEventListener('pointerdown', handler);
// On hit, this.canvas.setPointerCapture(e.pointerId) — required so dragging
// outside the canvas still routes events here.
```

### Animation (lln-clt)
Uses a `requestAnimationFrame` loop that calls a per-frame step
function then `scheduleRender()`. Loops are guarded by an `isRunning` flag
so calling `toggleRun()` / `stop()` cleanly cancels.

Speed-per-frame varies by page:
- `LLNCLTScene` — LLN scales steps with `n` (4 + n/200), CLT is 6 trials/frame

### Math
- All entropy / KL / cross-entropy values are in **bits** (log base 2).
- Sample variance corrections (n vs n-1) not made — using "true" parameters for
  theoretical curves and treating empirical as descriptive only.

### Canvas 2D rendering
Same conventions as calculus:
- CSS-pixel coords (DPR already applied in `Canvas2DBase.setupCanvas`).
- Each scene defines its own world-to-screen helpers; layout is too varied
  to share.

### Teaching copy style
- Traditional Chinese (zh-TW), Taiwan vocabulary.
- 「」 for quotes; ASCII punctuation inside math.
- Each page ends with 🎮 動手試試 + 💡 / 🚀 sections.
- KaTeX equations: `\\dfrac` for inline-friendly fractions.

### Page sections (top to bottom)
`MathLessonLayout` provides 1, 2 and 6 from the registry; the page body is 3–5
plus the `tagline` slot for 2.
1. Back link to `/math/probstat/` *(layout)*
2. Hero — chapter eyebrow + emoji/title *(layout)*; tagline via `slot="tagline"` *(page)*
3. Main grid: `lg:col-span-2` canvas on left, controls stack on right
4. Legend chips below canvas
5. Teaching content in `<section class="mt-12 max-w-3xl mx-auto prose-content">`
6. MathPageNav *(layout)*

## What's intentionally NOT covered

- **Confidence intervals / hypothesis testing / p-values**: visually static
  (a bar plus thresholds). Could be added as a Chapter 4 page but the value
  is marginal compared to the existing six.
- **Bootstrap**: thematically overlaps with `lln-clt` (re-sampling means).
  Skipped for now.
- **Numerical Beta CDF inversion** (for credible intervals on `bayes`): would
  require Newton iteration on regularized incomplete Beta. Pages show prior
  mean / posterior mean / observed rate instead.
- **Mutual information / conditional entropy**: could be added to `entropy`
  but would require a 2D categorical joint — more controls than fits the
  page.
- **Mobile <375px**: pw-agent is locked at 1280; structural responsive classes
  in place but pixel-perfect not verified.

## Pages linked TO from this subsection

- `mle.astro` references the regression / loss surface intuition from the
  calculus gradient page.
- `bayes.astro` mentions L2 = Gaussian prior — relevant to ML readers.
- `entropy.astro` 連到 /lab/llm/（損失就是交叉熵）、夏農極限、Ising、貝爾不等式。
- `markov.astro` 連到貝氏那一課和 Ising（同一套規則）。

## Common modifications (recipes)

### "The teaching paragraph about X is wrong"
Find the paragraph in the page's `.astro` file inside the
`<section class="mt-12 max-w-3xl mx-auto prose-content">` block.

### "Reorder curriculum"
Reorder `MATH_SECTIONS.probstat.pages` in `mathSections.ts`. MathPageNav recomputes
prev/next automatically. 首頁目錄的順序看 `works.ts` 的 `order`。

## Debugging tips

- **Sliders don't react / readouts stay at "—"**: Element refs declared
  after `new ...Scene(...)`. TDZ trap — see above.
- **MLE point dragging doesn't follow finger on mobile**: `touch-action: none`
  is set both in CSS (`style="touch-action: none"` on the canvas inline) AND
  in the scene constructor (`this.canvas.style.touchAction = 'none'`). Both
  needed because Astro static class can be overridden by user agent stylesheet.
- **`logGamma` returns NaN**: input was ≤ 0. Beta PDF guards against this
  but if you add a new distribution, make sure you bound params away from 0.
- **`betaPDF` spikes when α or β large**: PDF height grows with α+β; the
  `bayes` page caps yMax at 30 to keep the curves visible.

## Git history quick reference

- Initial 6-page subsection + dice hero + handoff. Shipped after linalg
  (May 2026) and calculus (May 2026) using the same playbook: Canvas2DBase
  + KaTeX SSR + per-page scenes + curriculum config + nav component.
