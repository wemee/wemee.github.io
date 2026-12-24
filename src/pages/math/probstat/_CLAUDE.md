# Probability & Statistics Subsection — Handoff

This file documents the `/math/probstat/` subsection so any future Claude
session can pick up modifications without re-deriving context. Mirrors the
structure of the sibling handoffs at `src/pages/math/linalg/CLAUDE.md` and
`src/pages/math/calculus/CLAUDE.md`.

## 2026-12 改版：先看這段

- 專區首頁（`index.astro`）已經換成作業簿封面：按住一直丟兩顆骰子，山自己長出來（`src/lib/math/covers/dice.ts`、`diceMount.ts`）；目錄是拆開的骰子，點數是第幾課。課的順序、名稱、介紹都從 `src/data/works.ts` 的 `series: 'probstat'` 來，**加一課不用改首頁**，但要在 `src/lib/math/figures/` 加一格同名的小圖（`figures.test.ts` 會提醒）。
- 新的課程頁一律用 `src/layouts/MathLayout.astro` 和 `src/components/math/README.md` 的零件。下面寫的 `MathLessonLayout`、`MathPageNav`、`probstat.css`、`MATH_SECTIONS` 是舊骨架，只給還沒換的課用；最後一課換完就整組刪掉，這份文件下面的舊段落也一起刪。
- 數學算式（矩陣分解、分布、數值方法）的純函式照樣可以用，換的是畫面。
- **第 1、2 課已經換好**，檔案都在 `src/lib/math/probstat/lessons/`，每課分成三塊：`<slug>.ts` 純邏輯（有測試）、`<slug>Art.ts` 畫法、`<slug>Mount.ts` 接到頁面。
  - `distributions`：五台會掉東西的機器。每一粒出生時就抽好亂數（`makeDrop`），所以拉旋鈕時整堆是滑過去，不是重抽；軸固定 0～20，不自動縮放。猜機器的題目範圍在 `makePuzzle`，`distributions.sim.test.ts` 證明只看 40 個也分得出來，改範圍要重跑 `npm run test:sim`。加一台機器：`MACHINES`、`drawMachine`／`flight`／`gripsOf`／`dialsAt`、頁面的 `[data-machine]` 筆記。整數的機器（釘板、寫錯字）每一疊最胖只佔一格的 0.66（`STOUT`），中間的縫是認出它的線索，不要加寬。猜錯的解釋寫在蓋住架子的紙條上（`#why`），手機才一定看得到。第二幕是公車站牌（`busStopMount.ts`）：叫人來是 1000 天、一天 10 個人，同一天的人運氣綁在一起，天數少了平均就停不在 10。
  - `lln-clt`：上面亂畫一座山，下面每一排是 n 個平均的分布，用 FFT 直接算，不是模擬。挑戰的門檻寫在 `lln-cltMount.ts`，測試證明做得到。紙上寫的「像鐘幾 %」和門檻都用 `percent()`（無條件捨去），不要另外四捨五入。「幫我亂畫」給的山不算過關（`borrowed()`）。點山只抓一條紅線，不會把公式的項釘成黃的；整片山亮起來只能從公式那邊點。第二幕是連出十個正面（`coinMount.ts`）：一條線停在哪全看運氣，丟滿之後的話由 `ending()` 看結果決定；要講平均，看的是一萬條的平均。
  - 紙邊的字（排數、像鐘幾 %、多幾個）要留多寬，一律用 `widest()` 照最長的那句量，不要寫死 px；線和漏斗用 `within()` 裁在圖裡，不可以穿過字。銅板那條線走到範圍外，`chase()` 會自己把紙放遠。
  - 這兩課共同的規矩：**圖上會隨機跑出來的數字，旁邊的話要對每一種結果都成立**，做不到就多抽一點或看結果換說法，並寫進測試。

## What's here

6-page teaching subsection.
All 6 pages use Canvas 2D (no Three.js). Pages mirror the structure of
`/math/calculus/` (Canvas2DBase + per-scene draw + KaTeX-typeset teaching
copy).

| Slug             | Chapter | Scene class           | Notable                          |
|------------------|---------|-----------------------|----------------------------------|
| `bayes`          | 2       | `BayesScene`          | Beta-Binomial conjugate          |
| `mle`            | 2       | `MLEScatterScene` + `MLEContourScene` (share `MLEModel`) | Drag-on-canvas points |
| `markov`         | 3       | `MarkovScene`         | M-H animation, 4 target densities |
| `entropy`        | 3       | `EntropyScene`        | Drag-on-canvas bars, 2 distributions |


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
│   ├── lessons/                    # 換好的課（見最上面那段）
│   ├── BayesScene.ts               # Beta(α, β) prior + posterior curves
│   ├── MLEScene.ts                 # Exports MLEModel (shared data) +
│   │                               # MLEScatterScene + MLEContourScene.
│   │                               # Both scenes subscribe via model.onChange().
│   ├── MarkovScene.ts              # 2D Metropolis-Hastings + heatmap background
│   └── EntropyScene.ts             # Two K=5 categorical bar charts side by side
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

### Add a target density to `markov`
1. Add a `TargetKind` literal in `MarkovScene.ts`.
2. Add an entry to the `TARGETS` map with energy fn, xRange/yRange, init point.
3. Add a button to `markov.astro`'s `target-list`.

### Add a brand-new page (e.g., Chapter 4: Hypothesis testing, Information geometry)
1. Create `src/pages/math/probstat/<slug>.astro` (copy `markov.astro` as the
   template most-isolated-from-shared-data; copy `mle.astro` if you need a shared
   model across multiple canvases). The page wraps its body in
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

### Pointer-drag interactions (mle, entropy)
Both pages use direct pointer event handlers on the canvas (not `mousedown`,
not React events). Pattern:
```ts
this.canvas.style.touchAction = 'none'; // disable pull-to-refresh on touch
this.canvas.addEventListener('pointerdown', handler);
// On hit, this.canvas.setPointerCapture(e.pointerId) — required so dragging
// outside the canvas still routes events here.
```
The MLE scene also uses `cursor: grab/grabbing` for affordance.

### Two-canvas pages (mle only)
`mle.astro` has two canvases (scatter + contour). Pattern:
1. Define a pure-data model class (`MLEModel`) with `onChange(fn)` subscription.
2. Define two scene classes; each takes the model in its constructor and
   subscribes to onChange to re-render.
3. The page calls `model.regenerate()` / `model.setNoiseSigma(...)`; both
   scenes update automatically.

Both scenes share the same canvas dimensions (set via CSS `height`), and
both extend `Canvas2DBase` (DPR + ResizeObserver each).

### Animation (markov)
Uses a `requestAnimationFrame` loop that calls a per-frame step
function then `scheduleRender()`. The loop is guarded by an `isRunning` flag
so calling `toggleRun()` / `stop()` cleanly cancels.

- `MarkovScene` — exposes a slider (1–50 steps/frame); default 4

### Math
- All entropy / KL / cross-entropy values are in **bits** (log base 2).
- Sample variance corrections (n vs n-1) not made — using "true" parameters for
  theoretical curves and treating empirical as descriptive only.
- MLE for linear regression uses closed-form OLS (no iterative optimizer).
- M-H acceptance is computed in log-space: `α = exp(curEnergy - proposedEnergy)`
  to avoid underflow with high-energy proposals.

### Canvas 2D rendering
Same conventions as calculus:
- CSS-pixel coords (DPR already applied in `Canvas2DBase.setupCanvas`).
- Each scene defines its own world-to-screen helpers; layout is too varied
  to share.
- Heatmaps (markov, mle-contour) cache an `ImageData` and only rebuild on
  target change / resize.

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
- **Higher-dimensional MCMC**: 2D is the right balance for a single-canvas
  visualization. HMC / NUTS / parallel tempering would each be a separate
  page.
- **Mutual information / conditional entropy**: could be added to `entropy`
  but would require a 2D categorical joint — more controls than fits the
  page.
- **Mobile <375px**: pw-agent is locked at 1280; structural responsive classes
  in place but pixel-perfect not verified.

## Pages linked TO from this subsection

- `mle.astro` references the regression / loss surface intuition from the
  calculus gradient page.
- `bayes.astro` mentions L2 = Gaussian prior — relevant to ML readers.
- `entropy.astro` mentions softmax + cross-entropy loss for classification.
- `markov.astro` connects to RL (Boltzmann distribution, PPO KL constraint).

## Common modifications (recipes)

### "The teaching paragraph about X is wrong"
Find the paragraph in the page's `.astro` file inside the
`<section class="mt-12 max-w-3xl mx-auto prose-content">` block.

### "The accept rate on `markov` is hovering at 8% on banana"
The banana target's energy scaling needs a smaller proposal σ. Default 0.5
is tuned for bimodal; suggest the user pull σ to ~0.2 for banana. Could also
add a per-target default σ if it becomes a recurring confusion.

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
- **Markov heatmap looks flat**: the heatmap is normalized by min-energy, but
  if the target's energy range is huge (>50), the gamma curve flattens out.
  Bump the `Math.pow(t, 0.5)` exponent to 0.3.
- **`logGamma` returns NaN**: input was ≤ 0. Beta PDF guards against this
  but if you add a new distribution, make sure you bound params away from 0.
- **`betaPDF` spikes when α or β large**: PDF height grows with α+β; the
  `bayes` page caps yMax at 30 to keep the curves visible.

## Git history quick reference

- Initial 6-page subsection + dice hero + handoff. Shipped after linalg
  (May 2026) and calculus (May 2026) using the same playbook: Canvas2DBase
  + KaTeX SSR + per-page scenes + curriculum config + nav component.
