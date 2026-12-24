# Calculus Subsection — Handoff

This file documents the `/math/calculus/` subsection so any future Claude
session can pick up modifications without re-deriving context.

## 2026-12 改版：先看這段

- 專區首頁（`index.astro`）已經換成作業簿封面：一座山，按住一直放大（`src/lib/math/covers/flat.ts`、`flatMount.ts`）。課的順序、名稱、介紹都從 `src/data/works.ts` 的 `series: 'calculus'` 來，**加一課不用改首頁**，但要在 `src/lib/math/figures/` 加一格同名的小圖（`figures.test.ts` 會提醒）。
- 新的課程頁一律用 `src/layouts/MathLayout.astro` 和 `src/components/math/README.md` 的零件。下面寫的 `MathLessonLayout`、`MathPageNav`、`calculus.css`、`MATH_SECTIONS` 是舊骨架，只給還沒換的課用；最後一課換完就整組刪掉，這份文件下面的舊段落也一起刪。
- **第 1、2 課已換成新骨架**（在 `src/lib/math/calculus/lessons/`；`X.ts` 算、`X.draw.ts` 畫、`X.mount.ts` 接線，旁邊有測試）：
  - `slope-tangent`：曲線是一隻貓的背，放大鏡轉鏡框放大到 1 千萬倍。高倍率不可以寫 `f(x+v) − f(x)`，會整片鋸齒；每一項都有自己的 `rise(x, v)`（tanh、高斯、√ 都先把相減化掉）。兩隻耳朵在 ×1 幾乎一樣，`EARS.round` 是圓的、`EARS.sharp` 真的是尖的。炸毛是魏爾施特拉斯函數，倍率越高加越多層。紅筆的評語由 `remarkAt`、過關的章由 `sealAt` 現找空位（先評語、後章），不要在 CSS 寫死位置。第二幕 `slope-pen`：推著尺走，描出導數，填導數表。
  - `chain-rule`：三顆非圓齒輪（`Train`）。第二顆的輪廓是 ρ(φ)=1+bend·cos3φ，另外兩顆照它滾出來；咬合點永遠在軸心連線上，兩段半徑的比就是這一刻的倍率。軸距用二分法解，轉一圈才會剛好對上。改 `LOBES`、`AVERAGE`、`TEETH` 要一起看（齒數要能被瓣數整除）。第二幕 `chain-weave`：三把尺之間拉線，線散開、擠在一起、交叉就是倍率大於 1、小於 1、負的。按鈕、評語、尺、倍率各佔一塊，位置全部由 `roomOf`、`tagsOf` 算（測試掃過十五種紙、所有函數），不要在 CSS 寫死位置。
  - 一頁有兩張紙的時候，骨架的甲上章會蓋在第一張；鏈式法則的挑戰在第二張，所以 `chain-weave.mount.ts` 自己把章搬過去。
  - 有 id 的 `<Note>` 一定要有程式叫 `reveal`，漏了畫面不會壞、只是永遠不出現。`notes.test.ts` 從頁面讀出每一則，照提示做一遍來確認；加筆記要跟著加動作。
- 數學算式（矩陣分解、分布、數值方法）的純函式照樣可以用，換的是畫面。
- **第 3、4 課也換成新骨架了**（同樣在 `src/lib/math/calculus/lessons/`）。下面表格和檔案清單裡的 `RiemannScene`、`FTCScene` 已經刪掉。
  - `riemann`：用色紙貼滿一隻抹香鯨。「真正的面積」（`TRUTH`、`areaTo`）是很細的辛普森積分，遠比畫面上的位數準。老師說的每一句話都從 `review()` 來：先看圖釘在哪、紙剪得平不平均再決定，`riemann.test.ts` 守著「照著做一定會變好」。數字那幾行自己墊了紙色，底下印著 12×4 的方格和標了「1 格」的那一格。兩題的門檻（8 張貼錯 1.8 格、64 張差 0.01 格）量過：平均切、釘在紙邊都過不了，改鯨魚的形狀要重看 `riemann.test.ts`。「紅的剪去補」是紅角繞圖釘轉 180°，補得進去是因為曲線在圖釘附近幾乎是直的。第二幕 `riemann-race`：四種量法賽跑，跑道刻的是對到小數第幾位。
  - `ftc`：`Tank` 每一步只做 F += f·dt，抓水龍頭或抓鴨子都走同一條路，所以兩條線永遠互為微分積分。滿了、空了是水龍頭自己關小，不是把水位切掉（切掉就不是積分了）。紙一秒走的寬度＝缸的寬度、上下兩張圖同一把尺，兩塊藍色才會真的一樣大；改版面的時候 `rigOf` 這三個值要一起動。按住時間才走；用鍵盤的人動一下就開始，空白鍵停。考完（`look.graded`）整題縮進紙裡批改，水龍頭和鴨子回到起點；手要先放開、再按一次（鍵盤按空白鍵）才會重考。`slip()` 往回找是哪一段把水位推歪的，不是圈差最多的地方。手機的字寫在兩張紙上緣外面留的那一條，曲線和筆到不了，改 `rigOf` 要留著它。第二幕 `ftc-area`：量兩次水位相減。

## What's here

6-page teaching subsection covering single-variable through intro
multivariable calculus. 5 pages use Canvas 2D; the gradient page uses
Three.js. Pages mirror the structure of `/math/linalg/` (sibling
handoff at `src/pages/math/linalg/CLAUDE.md`).

| Slug             | Chapter | Tech       | Scene class           |
|------------------|---------|------------|-----------------------|
| `slope-tangent`  | 1       | 新骨架     | `lessons/slope-*`     |
| `chain-rule`     | 1       | 新骨架     | `lessons/chain-*`     |
| `riemann`        | 2       | Canvas 2D  | `RiemannScene`        |
| `ftc`            | 2       | Canvas 2D  | `FTCScene`            |
| `taylor`         | 3       | Canvas 2D  | `TaylorScene`         |
| `gradient`       | 3       | Three.js   | `GradientScene`       |

Live at https://wemee.github.io/math/calculus/

## File map

```
src/
├── components/
│   └── MathPageNav.astro         # prev/next + supplements; used by every page
├── styles/
│   └── calculus.css              # Shared input/control styles. Imported
│                                 # by every page. Defines .calc-input,
│                                 # .calc-readout, .calc-slider, .calc-chip,
│                                 # .calc-btn. Class names are namespaced
│                                 # with .calc- prefix to avoid colliding
│                                 # with linalg.css's .m-input etc.
│                                 # Always edit here, not in page <style>.
├── lib/math/calculus/
│   ├── mathSections.ts          # MATH_SECTIONS.calculus.pages (curriculum order) +
│   │                             # SUPPLEMENTS (extensibility hook).
│   │                             # Append to MATH_SECTIONS.calculus.pages when adding
│   │                             # Chapter 4 (NN applications).
│   ├── Canvas2DBase.ts           # Abstract base: DPR scaling, ResizeObserver,
│   │                             # rAF-deduped render, destroy cleanup.
│   │                             # All 2D scenes extend this.
│   ├── presets.ts                # FUNCTION_PRESETS — 1D functions for
│   │                             # slope-tangent / chain-rule / riemann /
│   │                             # ftc / taylor. Each has f, fPrime, range,
│   │                             # optional yRange, optional taylor coef gen.
│   ├── presets3d.ts              # FUNCTION_PRESETS_3D — 2-variable presets
│   │                             # for gradient page. Each has f, fx, fy,
│   │                             # range, optional zRange.
│   ├── lessons/                  # 新骨架的課：slope-tangent、slope-pen、chain-rule、chain-weave
│   ├── RiemannScene.ts           # Function + n rectangles (left/mid/right)
│   ├── FTCScene.ts               # Top: f(t) with shaded area; bottom: F(x)
│   │                             # with tangent. F is precomputed via
│   │                             # midpoint quadrature into a sample cache.
│   ├── TaylorScene.ts            # f curve + T_n polynomial approximation
│   └── GradientScene.ts          # Three.js: 3D surface + gradient arrow +
│                                 # direction arrow + slope bar. Z-up camera.
└── pages/math/calculus/
    ├── index.astro               # 封面＋目錄（資料從 works.ts 來）
    ├── slope-tangent.astro
    ├── chain-rule.astro
    ├── riemann.astro
    ├── ftc.astro
    ├── taylor.astro
    ├── gradient.astro            # Uses `gradient-container` div (not canvas)
    └── CLAUDE.md                 # This file
```

## How to extend

### Add a supplementary reading to a page
Edit `src/lib/math/calculus/mathSections.ts`:
```typescript
export const SUPPLEMENTS: Record<string, Supplement[]> = {
  riemann: [
    { label: "為什麼中點比較準", description: "$O(h^2)$ vs $O(h)$ 的幾何證明" },
    { label: "3Blue1Brown 積分章節", href: "https://...", description: "影片版" },
  ],
};
```
Entries show up automatically in a "📚 補充閱讀" box on the page (rendered
by `MathPageNav`).

### Edit teaching content on a page
Open the page's `.astro` file. Teaching content is in `<section class="mt-12 max-w-3xl mx-auto prose-content">`
below the main interactive grid. Math notation uses the `tex()` helper:
- Inline: `<span set:html={tex('f(x) = x^2')} />`
- Display: `<div class="my-4 flex justify-center" set:html={tex('...', true)} />`

### Edit a function preset
- 1D presets (slope-tangent, chain-rule, riemann, ftc, taylor):
  `src/lib/math/calculus/presets.ts` — `FUNCTION_PRESETS`
- 3D presets (gradient): `src/lib/math/calculus/presets3d.ts` —
  `FUNCTION_PRESETS_3D`

Each preset entry shape:
- 1D: `{ id, label, f, fPrime, range, yRange?, taylor? }` — taylor is a
  `(a, n) => coefficient` generator; only set for functions with clean
  closed-form expansions (parabola, cubic, sin, cos, exp, reciprocal).
  Taylor page filters to presets with `taylor` defined.
- 3D: `{ id, label, f, fx, fy, range, zRange? }` — partial derivatives
  must be exact (closed-form), not numerical.

### Add a brand-new page (e.g. Chapter 4: 神經網路應用)
1. Create `src/pages/math/calculus/<slug>.astro` (copy structure from
   `riemann.astro` for 2D or `gradient.astro` for 3D). The page wraps its
   body in `<MathLessonLayout section="calculus" slug="<slug>" seoTitle="..."
   seoDescription="...">` with a `<p slot="tagline" ...>` lede — the layout
   renders the breadcrumb, chapter eyebrow, emoji+title and the trailing
   MathPageNav from the registry, so the page only supplies the widget + prose.
2. Add the entry to `MATH_SECTIONS.calculus.pages` in `mathSections.ts` — single
   source of truth for prev/next order, visible title/emoji and the chapter
   eyebrow (`parts` map). Set `displayTitle` only if the `<h1>` should differ
   from the short nav `title`.
3. Add `SUPPLEMENTS[slug] = []` to the section in same file
4. 在 `src/lib/math/figures/` 加一格同名的小圖（首頁目錄會自己長出來）
5. Add the lesson to `src/data/works.ts` (`series: 'calculus'`, `order`)

### Add a new Scene class
If the new visualisation is unlike existing ones, create
`src/lib/math/calculus/<Name>Scene.ts`. Extend `Canvas2DBase` for 2D
(get DPR scaling + resize + rAF dedup for free). For 3D, model on
`GradientScene.ts` — it inlines its own Three.js boilerplate rather than
extending a base, mirroring the linalg pattern.

## Conventions

### TDZ trap with element refs (IMPORTANT)
**Every page declares its element refs BEFORE constructing the scene.**
The scene's constructor synchronously calls `emitUpdate()` → `onUpdate` →
`renderState()`, which reads element refs. If they're declared after
`new ...Scene(...)`, they're in the Temporal Dead Zone and throw a
ReferenceError that silently kills the rest of the DOMContentLoaded
callback (including all slider/preset listeners).

The fix is purely
ordering — keep this pattern when copying a page:

```ts
document.addEventListener('DOMContentLoaded', () => {
  // 1. Element refs first
  const xSlider = document.getElementById('x-slider') as HTMLInputElement;
  // ... all refs ...

  function renderState(state) { /* reads refs */ }

  // 2. NOW safe to create scene
  const scene = new MyScene({ canvasId: '...', onUpdate: renderState });

  // 3. Listeners
});
```

### Math
- 1D ground truth: each preset's `f` and `fPrime` are the source of
  truth. Numerical derivatives via finite differences only used as
  cross-checks (e.g. FTC's `topFpx`).
- Integration (riemann, ftc): midpoint rule. Ground-truth integral in
  `RiemannScene` uses 10 000 sub-intervals; `FTCScene` caches F samples
  at 200 plot-grid points via 200-sub-interval midpoint rule per point.
- Taylor coefficients come from the preset's `taylor(a, n)` generator,
  not numerical differentiation. For sin/cos, that's
  `sin(a + nπ/2) / n!` etc. — closed-form, no rounding.
- Gradient (3D): preset's `fx`, `fy` are exact closed-form partials.
  `|∇f|` and angle computed from those; directional derivative is
  `fx·cosθ + fy·sinθ` — the dot product of ∇f with v.

### Canvas 2D rendering
- All Canvas2DBase subclasses draw in CSS-pixel coordinates (DPR is
  already applied via `ctx.scale` in `setupCanvas`).
- World-to-screen helpers are scene-private — each scene defines its
  own `worldToScreen` because plot layout (margins, sub-rect splits)
  varies between scenes.
- Functions are sampled at 200–320 points. Curves are stroked as one
  polyline with `started = false` resets on non-finite samples so
  poles (like 1/(1-x) at x=1) break the line cleanly.
- Stacked sub-plots (ftc): use a `PlotRect` interface to
  carry the rect bounds + y-range together; the draw functions take
  rect explicitly so the same code handles top/bottom.

### Three.js (gradient page only)
- **Z is the height axis.** `camera.up.set(0, 0, 1)` overrides Three.js's
  default y-up so OrbitControls orbits around Z. Without this the
  surface tilts in screen space.
- Surface is a deformed `PlaneGeometry` (80×80 segments) translated so
  its centre aligns with the function's domain centre. Vertex colours
  use a low→mid→high palette from height (z) values.
- Wireframe overlay is built from a separate 14×14 `PlaneGeometry`
  (coarser than the fill mesh — wireframe at 80 segments is visual noise).
- Gradient arrow: `THREE.ArrowHelper`, length capped at 2.0 world units
  so very steep gradients don't escape the plot.
- Direction arrow: always unit length on xy-plane.
- Slope bar: a `THREE.Line` from `(x₀+cosθ, y₀+sinθ, 0)` up to
  `(..., D_v f)`. Visualises "walk one unit, z changes by D_v f".
- Render-on-demand: `scheduleRender()` queues a single rAF. OrbitControls
  fires `change` events on every micro-movement, which calls
  `scheduleRender` — so damping easing keeps ticking without a free loop.

### Astro
- Every page uses `<MathLessonLayout section="calculus" slug="..." seoTitle="..." seoDescription="...">` (which itself wraps `BaseLayout currentPage="math"`).
- Page-level `<script>` uses ESM imports from `@/lib/math/calculus/...`.
- KaTeX is SSR-only: `import katex from 'katex'` in frontmatter,
  `katex.renderToString(s, { displayMode })`, inject via `set:html`.
  No client KaTeX bundle.
- Module scripts in Astro are deferred and run before DOMContentLoaded
  fires, so the `document.addEventListener('DOMContentLoaded', ...)`
  wrapper IS necessary (otherwise the scripts execute too early — though
  in practice this matters less than the TDZ issue above).

### Teaching copy style
- Traditional Chinese (zh-TW), Taiwan vocabulary.
- 「」 for quotes; ASCII punctuation inside math.
- Tone: 直白、避免微積分術語密集轟炸。Use analogies (e.g., 「站在山坡上、
  哪個方向最陡」for gradient).
- Each page ends with: 🎮 動手試試 + 💡 為什麼 / 🚀 應用 section.
- KaTeX equations use `\\dfrac` for inline-ish fractions.

### Page sections (top to bottom)
`MathLessonLayout` provides 1, 2 and 6 from the registry; the page body is 3–5
plus the `tagline` slot for 2.
1. Back link to `/math/calculus/` *(layout)*
2. Hero — chapter eyebrow + emoji/title *(layout)*; tagline via `slot="tagline"` *(page)*
3. Main grid: `lg:col-span-2` canvas/container on left, controls stack on right
4. Legend chips below canvas
5. Teaching content in `<section class="mt-12 max-w-3xl mx-auto prose-content">`
6. MathPageNav *(layout)*

## What's intentionally NOT covered

- **Limit definition / ε–δ rigour**: skipped because the explorable
  visualisation makes the limit feel intuitive without the symbolic machinery.
  slope-tangent 的空格填數字就是它的白話版，頁尾有一段講 h 為什麼不必是 0。
- **Improper integrals / convergence tests**: out of scope for an intro arc.
- **Differential equations**: too big a topic; would be its own subsection.
- **Multivariable integrals (double, triple, line, surface)**: deferred to
  a possible future expansion. The gradient page touches multivariable but
  only the differential side.
- **Tangent plane visualisation on gradient page**: could be added but
  decided the arrow + slope bar reads more clearly than a tilted patch.
- **Drag-on-canvas for x₀**（還沒換骨架的課）: slider-only for now;
  mobile touch interactions need careful design.

## Planned but not shipped: Chapter 4 — 神經網路應用

Discussed with the owner — to be added later. Three planned pages:
- `backprop` — small 2-2-1 NN, forward + backward pass with the chain rule
  highlighted on each edge. (Canvas 2D, ~200 lines)
- `gradient-descent` — 3D loss surface; SGD / Momentum / Adam trajectories.
  (Three.js, can reuse `GradientScene` boilerplate)
- `activation-zoo` — sigmoid / ReLU / tanh / softmax + their derivatives
  side-by-side. (Canvas 2D, simpler)

When shipping Ch4: append entries to `MATH_SECTIONS.calculus.pages`, add cards on the
index, add to `works.ts`. The infrastructure (MathPageNav, presets, base
classes) already supports adding pages without changes.

## Pages linked TO from this subsection

- `gradient.astro` links to `/math/calculus/chain-rule` (for backprop preview)
- `gradient.astro` links to `/math/dot-product` (geometry of D_v f = ∇f · v)
- `gradient.astro` links to `/math/linalg/` (SVD / max singular vector)
- `taylor.astro` links to `/math/fourier` (Taylor vs Fourier as different bases)

## Common modifications (recipes)

### "The teaching paragraph about X is wrong"
Find the paragraph in the page's `.astro` file inside the
`<section class="mt-12 max-w-3xl mx-auto prose-content">` block. Edit.

### "Add a preset to the function picker"
1D: append to `FUNCTION_PRESETS` in `presets.ts`. The new preset will show
on every page that filters for it. Check each page's frontmatter for
a filter. 新骨架的課自己挑：`SPECIMENS`（slope-pen.ts）、`MACHINES`（chain-weave.ts）。

3D: append to `FUNCTION_PRESETS_3D` in `presets3d.ts`. Auto-appears on
gradient page.

### "The default x range / step is too small"
Edit the page's `<input type="range">` `min`/`max`/`step` attributes
directly; the script overrides them at runtime from the preset's range
anyway, so the HTML defaults only show for the initial preset.

### "Reorder curriculum"
Reorder `MATH_SECTIONS.calculus.pages` in `mathSections.ts`. `MathPageNav` recomputes
prev/next automatically. 首頁目錄的順序看 `works.ts` 的 `order`。

## Debugging tips

- **Sliders don't react / readouts stay at "—"**: Element refs declared
  after `new ...Scene(...)`. See "TDZ trap" above. Always declare refs
  first.
- **Canvas blank**: container has 0 dimensions at construction. CSS
  `height: 60vh; min-height: 420px` should always give non-zero, but
  check if anything is `display: none` until JS toggles it.
- **Numbers showing `-0`**: `formatTick` in scenes normalizes near-zero
  to `'0'`. If you see `-0`, the value didn't go through `formatTick`.
- **Three.js surface looks tilted**: `camera.up.set(0, 0, 1)` missing.
- **KaTeX raw text**: `set:html=` missing on the receiving element.
- **`taylor` page missing presets**: only presets with `taylor` field
  appear (page filters by `typeof p.taylor === 'function'`). Add a
  `taylor: (a, n) => ...` generator to presets you want to expose.

## Git history quick reference

- Branch landed: `feat(calculus)/<TBD on commit>` — Step 1: foundations
  (mathSections.ts, MathPageNav, Canvas2DBase, calculus.css, presets);
  Step 2: slope-tangent + index;
  Steps 3a–d: chain-rule, riemann, ftc, taylor; Step 4: gradient (3D);
  Step 5: navbar + math/index wiring + this handoff.
