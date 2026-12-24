# Linear Algebra Subsection — Handoff

This file documents the `/math/linalg/` subsection so any future Claude
session can immediately pick up modifications without re-deriving context.

## 2026-12 改版：先看這段

- 專區首頁（`index.astro`）已經換成作業簿封面：整本簿子掛在 î、ĵ 兩枝箭頭上，拉了就歪（`src/lib/math/covers/warp.ts`、`warpMount.ts`）。簿子只能待在 `warpMount.ts` 的 `WIDE`／`SLIM` 範圍裡（`keepIn`）：左邊有字、手機上面有問句，不擋的話翻面時會整塊蓋過去。課的順序、名稱、介紹都從 `src/data/works.ts` 的 `series: 'linalg'` 來，**加一課不用改首頁**，但要在 `src/lib/math/figures/` 加一格同名的小圖（`figures.test.ts` 會提醒）。
- 新的課程頁一律用 `src/layouts/MathLayout.astro` 和 `src/components/math/README.md` 的零件。下面寫的 `MathLessonLayout`、`MathPageNav`、`linalg.css`、`MATH_SECTIONS` 是舊骨架，只給還沒換的課用；最後一課換完就整組刪掉，這份文件下面的舊段落也一起刪。
- 數學算式（矩陣分解、分布、數值方法）的純函式照樣可以用，換的是畫面。

## What's here

6-page teaching subsection covering CS-flavored linear algebra. Each page
has interactive 3D visualization (Three.js) + KaTeX-typeset teaching copy.

| Slug              | Chapter | Status | Scene class       |
|-------------------|---------|--------|-------------------|
| `transform`       | 1       | ✅     | 新版，見下一節     |
| `composition`     | 1       | ✅     | 新版，見下一節     |
| `projection`      | 2       | ✅     | 新版，見「投影、換基底」 |
| `change-of-basis` | 2       | ✅     | 新版，見「投影、換基底」 |
| `eigen`           | 3       | ✅     | `EigenScene`      |
| `svd`             | 3       | ✅     | `SVDScene`        |

Live at https://wemee.github.io/math/linalg/

## 矩陣變換、矩陣組合（2026-12 新版）

程式都在 `src/lib/math/linalg/lessons/`。純函式、畫圖、接線分成三種檔，前兩種不碰 DOM：

- `mat.ts`：2×2 矩陣，**存的是兩欄** `[î 去哪裡, ĵ 去哪裡]`。`after(a, b)` 是先 b 再 a，也就是 `AB`。
- 矩陣變換第一幕（一張釘住的紙）：`transform.ts` 吸格子與三題的判斷、`transformDraw.ts` 畫、`transformMount.ts` 接線。
- 矩陣變換第二幕（平移是高度 1 的那張紙被推歪）：`lift.ts` 的 3×3 與相機、`liftDraw.ts`、`liftMount.ts`。頁面最後的 4×4 只有公式和文字，沒有另外的圖。
- 矩陣組合（印章）：`composition.ts` 三顆印章、黏起來、三題；`giraffe.ts`、`stampDraw.ts` 畫；`compositionMount.ts` 接線。
- 組合的版面在 `stampLayout.ts`（純計算）：紙又寬又高時章排在下面；手機、或圖矮於 600px 時章在右邊站一排，長頸鹿才佔得到半個圖寬。CSS 用 `#stage.side` 跟著換按鈕的位置，兩邊要一起改。黏超過三顆只刻「黏 n」，全名用 `spell()`。
- 變換的步數標籤用 `labels.ts` 挑位置：給候選點和要閃的東西，不壓線、不出紙。圖上要新增會撞到的東西，加進 `drawDesk` 給 `drawWalk` 的清單。
- `coach.ts` 的 `showQuiz()`：出題、老師講評時，三題或評語在畫面外就捲過去（手機捲到圖的正下方）。
- `lessons.test.ts` 算數值，`mounts.test.ts` 在 jsdom 裡真的按印章、推箭頭。

兩個會踩到的地方：紙是不透明的，會蓋掉 `paper.ts` 墊在底下的黃色抓點，所以 `drawDesk`／`drawLift` 自己再畫一次；章的陣列一律先蓋的在前面，畫面上那排印和算式一樣是先蓋的在最右邊、貼著長頸鹿，要反過來的只有 `sealRow()` 和 `spell()` 的名字。

## File map

```
src/
├── components/
│   └── MathPageNav.astro       # prev/next + supplements; used by every page
├── styles/
│   └── linalg.css                # Shared input/cell/button styles. Imported
│                                 # by every page in this subsection. Defines
│                                 # .m-input, .vec-input, .p-cell, .lambda-row,
│                                 # .sigma-row, .phase-btn, .rank-btn etc.
│                                 # Always edit here, not in page <style> blocks.
├── lib/math/linalg/
│   ├── (curriculum data lives in the shared src/lib/math/mathSections.ts → MATH_SECTIONS.linalg)
│   ├── MatrixMath.ts             # Pure math: 4×4 ops, det, inverse3, Jacobi eigen
│   ├── ThreeSceneBase.ts         # Shared Three.js scaffolding — every 3D scene below extends this
│   ├── lessons/                  # 換新的課：矩陣變換、矩陣組合、投影、換基底
│   ├── EigenScene.ts             # Sphere→ellipsoid + eigenvector arrows
│   ├── SVDScene.ts               # 4-phase sphere walkthrough + rank truncation
│   ├── eigenPresets.ts           # EIGEN_PRESETS — symmetric 3×3
│   └── svdPresets.ts             # SVD_PRESETS — arbitrary 3×3
└── pages/math/linalg/
    ├── index.astro               # 封面＋目錄（資料從 works.ts 來）
    ├── transform.astro
    ├── composition.astro
    ├── projection.astro
    ├── change-of-basis.astro
    ├── eigen.astro
    └── svd.astro
```

## 投影、換基底（2026-12 新版）

程式在 `src/lib/math/linalg/lessons/`，都是 `規則.ts`（純函式）＋ `…Draw.ts`（只畫，不碰 DOM）＋ `…Mount.ts`（接線）三件一組。

- **投影第一幕**（尺、圖釘、橡皮筋）：`projection*.ts`。橡皮筋是自然長度 0 的彈簧，`slide()` 真的在算，停下來的地方就是投影，沒有另外把答案擺上去。三角板停穩了才滑過來。
- **投影第二幕**（十三個點和一枝鉛筆）：`projectionFit*.ts`。`swing()` 是十三條只能直直拉的橡皮筋；封閉解 `best()` 只用來判斷停了沒、畫刻度。擦到剩三個點之後，三個高度 (1, 5, 3) 變成空間裡的一個點，影子是 (2, 3, 4)，總帳剛好 6。換 `THREE` 的數字，旁邊的筆記不用改，但最好還是整數。
- **第二幕右邊那張平面放哪、字寫哪**：`projectionSpace.ts`。三個點都拖得動，懸空的點會跑到平面下面、影子會跑到紙邊外，所以什麼都不要照開場的 (1, 5, 3) 寫死：`frame()` 讓整張圖挪位置、縮小到放得下，`edgesNow()` 讓平面跟著影子長大，`spaceWords()` 給兩組座標和 ①②③ 挑位置。在平面底下的東西由 `drawSpace` 的 `things(-1)` 畫，被紙蓋住的部分隔著紙變淡。
- **換基底**（紙條上的糖）：`basis*.ts`。`Basis` 的 b1、b2 都用**你的格子**寫；`toMine` 是 B，`toHers` 是 B⁻¹，箭頭快要平行時回 `null`（她說不出來）。示範和真的玩走同一套 `phase`，示範只是自己呼叫 `poke()`。題目在 `SLIPS`、`ASK`、`TELL`、`ROW`，改了要跑 `basis.test.ts`：它會檢查糖、轉彎的地方、撲空的地方在手機上都還在紙內。
- **換基底的字寫在哪**：`basisLabels.ts`。洞、手指、紅圈圈、糖的位置每次都不一樣，所以紙上的字不要自己寫死偏移，一律從 `saySpot`（老師的話）、`tagSpot`（你說／她說）、`countSpots`（她數的步數）、`nameAt`（b₁、b₂）拿位置，它會避開已經被佔掉的地方。紙上多畫了什麼大東西，就在 `taken()` 加一塊。`basisLabels.test.ts` 把四種螢幕、每張紙條、每個格子點都掃一遍。
- 兩課挑位置的規則是同一套，在 `spots.ts`（先列出被佔掉的地方，再從候選裡挑最不擠的）。平常的 test 只挑幾種擺法，動到這些檔案請多跑一次 `SIM=1 npx vitest run src/lib/math/linalg`，會把每一種擺法走完。
- `basisMount.test.ts` 在 jsdom 裡只用鍵盤把整課玩完。

會踩到的地方：描圖紙不透明，會蓋掉 `paper.ts` 墊在底下的黃色抓點，所以 `drawBoard` 用 `grabs` 自己再畫一次；鍵盤移動抓點沒有「放手」這件事，投影那兩幕停 0.7 秒就當作放手；黃色只給「可以搬的點」，投影第二幕轉平面的把手畫成弧形雙箭頭（`drawHandle`），黃底用頁面裡的 `.turner` 關掉；KaTeX 的分數、直式會攔走滑鼠，兩頁的 `<style>` 各有一段 `pointer-events` 把它讓開；`grip` 的 `lock` 建立當下就會叫一次，不能用到後面才宣告的東西。

## How to extend

### Add a supplementary reading to a page
Edit `src/lib/math/linalg/mathSections.ts`:
```typescript
export const SUPPLEMENTS: Record<string, Supplement[]> = {
  projection: [
    { label: "為什麼 P² = P", description: "投影過的東西已經在子空間裡了" },
    { label: "3Blue1Brown 投影章節", href: "https://...", description: "影片版" },
  ],
};
```
Entries show up automatically in a "📚 補充閱讀" box on the page (rendered
by `MathPageNav`).

### Edit teaching content on a page
Open the page's `.astro` file. Teaching content is in `<section class="mt-12 max-w-3xl mx-auto">`
below the main interactive grid. Math notation uses the `tex()` helper:
- Inline: `<span set:html={tex('A \\cdot v')} />`
- Display: `<div class="my-4 flex justify-center" set:html={tex('...', true)} />`

### Edit a preset
Each scene has its own preset file. Find by scene type:
- eigen: `eigenPresets.ts`
- svd: `svdPresets.ts`

Preset entries are `{ id, label, hint, matrix }`. Edit any field; pages
re-render automatically.

### Add a brand-new page
1. Create `src/pages/math/linalg/<slug>.astro` (copy structure from
   `eigen.astro` as the most complete reference). The page wraps its body in
   `<MathLessonLayout section="linalg" slug="<slug>" seoTitle="..."
   seoDescription="...">` with a `<p slot="tagline" ...>` lede — the layout
   renders the breadcrumb, chapter eyebrow, emoji+title and the trailing
   MathPageNav from the registry, so the page only supplies the widget + prose.
2. Add the entry to `MATH_SECTIONS.linalg.pages` in `mathSections.ts` — single
   source of truth for prev/next order, visible title/emoji and the chapter
   eyebrow (`parts` map). Set `displayTitle` only if the `<h1>` should differ
   from the short nav `title` (e.g. SVD keeps `奇異值分解 SVD`).
3. Add `SUPPLEMENTS[slug] = []` to the section in same file
4. 在 `src/lib/math/figures/` 加一格同名的小圖（首頁目錄會自己長出來）
5. Add the lesson to `src/data/works.ts` (`series: 'linalg'`, `order`)

### Add a new scene class
If the new visualization is unlike existing ones, create
`src/lib/math/linalg/<Name>Scene.ts` that **extends `ThreeSceneBase`**.
The base owns all the shared scaffolding (scene/camera/renderer,
OrbitControls + damping, grid/axes/lights, render-on-demand RAF,
ResizeObserver, dispose). Your subclass just: calls `super({ containerId,
… })` (override `cameraPosition` / `target` / `axesSize` only if needed),
adds its own meshes in the constructor, implements its update logic, and
calls `this.scheduleRender()` whenever state changes. Don't re-implement
the Three.js boot — that's the whole point of the base.

## Conventions

### Math
- Column-vector convention: `M · v` where v is a column. Translation
  lives in `M[*][3]`.
- 3×3 for eigen, SVD.
- `eigen` constrains input to symmetric matrices: cells auto-mirror on
  edit (`A[i][j] = A[j][i]`). Avoids complex eigenvalues; the symmetric
  case is also the most useful (covariance, Hessians, Laplacians).
- `Jacobi` rotation for eigendecomposition (`jacobiEigenSymmetric3` in
  `MatrixMath.ts`). Converges in ~30 sweeps to <1e-10 off-diagonal sum.
- SVD via `AᵀA → eigen` route. Gram-Schmidt fills in U columns for
  σ=0 cases.

### Three.js
- All scenes extend `ThreeSceneBase`, which sets up `OrbitControls` with
  damping. Don't duplicate the setup per scene.
- Render-on-demand pattern: rAF only fires when state changes or
  controls move. Never run a free 60fps loop. See `ThreeSceneBase.scheduleRender`.
- ResizeObserver on container, not `window.resize`, so the canvas
  stays correctly sized inside the flex grid.

### Astro
- Every page uses `<MathLessonLayout section="linalg" slug="..." seoTitle="..." seoDescription="...">` (which wraps `BaseLayout currentPage="math"`). The breadcrumb, header and MathPageNav come from the layout + registry.
- Page-level `<script>` uses ESM imports from `@/lib/math/linalg/...`.
  These are bundled per-page; Three.js does NOT get hoisted globally.
- KaTeX is SSR-only: `import katex from 'katex'` in frontmatter,
  `katex.renderToString(s, { displayMode })`, inject via `set:html`.
  No client KaTeX bundle. (Adds ~150KB if you ever change this.)
- The global stylesheet (`src/styles/global.css`) has a
  `.katex-display` overflow guard so wide equations scroll on mobile
  instead of breaking layout.

### Teaching copy style
- Traditional Chinese (zh-TW).
- 「」 for quotes; 純 ASCII 標點 within math.
- Tone: 直白、避免線代術語密集轟炸初學者。Use analogies (e.g.,
  rental car vs metric system for change-of-basis).
- Each page ends with: 🎮 動手試試 + 🚀 CS 應用 + 💡 演算法細節 box.
- KaTeX matrices use `\\begin{bmatrix}...\\end{bmatrix}`.

### Page sections (top to bottom)
`MathLessonLayout` provides 1, 2 and 7 from the registry; the page body is 3–6
plus the `tagline` slot for 2.
1. Back link to `/math/linalg/` *(layout)*
2. Hero — chapter eyebrow + emoji/title *(layout)*; tagline via `slot="tagline"` *(page)*
3. Optional info banner (e.g., "本頁限定對稱矩陣")
4. Main grid: `lg:col-span-2` canvas on left, controls stack on right
5. Legend chips below canvas
6. Teaching content in `<section class="mt-12 max-w-3xl mx-auto">`
7. MathPageNav *(layout)*

## What's intentionally NOT covered

- **General (non-symmetric) eigenvalues**: would require complex
  arithmetic and Jordan form for repeated roots. The hidden trade
  is shown via the symmetric-only constraint with a clear info banner.
- **Animation between phases on SVD**: phases snap instantly. Adding
  interpolation would be nice but doubles the rAF complexity.
- **Mobile <375px**: `pw-agent` is locked at 1280px viewport so I
  couldn't visually verify smallest mobile. Structural responsive
  classes are in place (`grid-cols-1 sm:grid-cols-2` etc.) but not
  pixel-perfect tested. Use a real browser for <375px QA.
- **Quaternions / Lie groups / Tensors**: explicitly cut from the
  5-page plan; can be added as new pages if desired.

## Pages NOT in this subsection

- `/math/dot-product` — pre-existing 2D vector visualizer, predates
  linalg subsection. Could be linked from `transform` as a primer.

## Common modifications (recipes)

### "The hint on preset X is confusing"
Find the preset's `hint` field in the relevant `*Presets.ts` file.
Edit, commit, push.

### "The teaching paragraph about Y is wrong"
Find the paragraph in the page's `.astro` file inside the
`<section class="mt-12 max-w-3xl mx-auto">` block. Edit, commit, push.

### "Add a note linking to an external resource on page Z"
Append to `SUPPLEMENTS['<z-slug>']` in `mathSections.ts`.

### "Change the curriculum order"
Reorder `MATH_SECTIONS.linalg.pages` in `mathSections.ts`. `MathPageNav` recomputes
prev/next automatically. 首頁目錄的順序看 `works.ts` 的 `order`。

### "The det/trace formula on eigen page is wrong"
Check the `onUpdate` callback in `eigen.astro`'s `<script>`. Both
trace and det are computed from the eigenvalues array returned by
`jacobiEigenSymmetric3` (sum and product respectively).

## Debugging tips

- Three.js scene black? Check container has non-zero `clientWidth/clientHeight` at construction time. The scenes throw if container is missing but assume size > 0.
- Numbers showing `-0`? `formatNumber()` in `MatrixMath.ts` normalizes
  `-0 → 0` already; if you see it, the code path is bypassing the helper.
- KaTeX rendering raw LaTeX as text? `set:html=` is required for
  injecting HTML; `{}` interpolation will escape it.
- Slow on rapid input? `scheduleRender` deduplicates rAFs so spamming
  input events shouldn't matter. If it does, profile to confirm.

## Git history quick reference

- `a7e4316` — initial linalg subsection + transform page
- `920d6e9` — KaTeX, render-on-demand, composition page
- `d926937` — projection page
- `481764f` — change-of-basis page
- `d17212d` — eigen + SVD pages + MathPageNav infrastructure
- `8db08cc` — retrofit nav on Chapter 1–2 pages + KaTeX overflow guard
