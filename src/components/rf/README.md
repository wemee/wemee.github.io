# 電波區：怎麼做一課

一課就是同一張登山地圖上的一站。地圖鋪滿第一屏，圖名、剖面圖、手機、無線電浮在上面；往下捲是地圖背面的說明。
六課只有一個目標：把「我在這裡，我沒事」送下山。每一課解開一個它送不到的原因。

**三條規矩**
1. 橘色 `--rf-signal` 只給訊號：電波、正在發射的東西、訊息走過的路。按鈕、標題、重點都不可以橘。紙上的橘字用 `--rf-signal-ink`。
2. 印上去的沒有影子（`.rf-board` 面板），放上去的才有（手機、無線電、布條、人）。
3. 能拖就不要給滑桿。真的要調數字，用無線電的旋鈕。

## 最短的完整一課

`src/pages/physics/rf/你的課.astro`，複製這份改就好（這一課：桿子要拔多高）。

```astro
---
import RfLayout from '@/layouts/RfLayout.astro';
import Fold from '@/components/rf/Fold.astro';
import Profile from '@/components/rf/Profile.astro';
import Radio from '@/components/rf/Radio.astro';
---
<RfLayout
  lesson="fresnel"
  title="菲涅耳區與刀鋒繞射"
  description="看得到不代表通得過。把天線拔高，看繞射損耗怎麼消失。"
  heading={'看得到你，\n怎麼聽不到？'}
>
  <Fragment slot="left">
    <div class="rf-board"><Profile id="slice" height="96px" /><p id="said" role="status"></p></div>
  </Fragment>
  <Fragment slot="right"><Radio id="radio" knob="天線高度" /></Fragment>

  <Fold title="電波比較胖"><p>電波走的不是一條線，是一顆橄欖球。地面啃到它，就算看得到也會扣分。</p></Fold>
</RfLayout>

<script>
  import { finish } from '@/components/rf/finish';
  import { mountProfile } from '@/components/rf/profile';
  import { mountRadio } from '@/components/rf/radio';
  import { coverage } from '@/lib/rf/map/coverage';
  import { createMap } from '@/lib/rf/map/map';
  import { PLACES } from '@/lib/rf/map/places';
  import { link } from '@/lib/rf/map/sight';
  import { drawWaves } from '@/lib/rf/map/waves';

  const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
  let mast = 1.5;
  let field = coverage(PLACES.you);

  const map = createMap($('#map'), {
    see: [PLACES.you, PLACES.hut],
    basemap: { skip: ['you'] },
    waves: (ctx, view, time) => drawWaves(ctx, view, field, { time }),
  });
  const you = map.marker({ at: PLACES.you, icon: 'hiker', label: '你', tag: '拖我', drag: true, onMove: (_, done) => look(done) });
  you.el.classList.add('is-on');
  map.marker({ at: PLACES.hut, icon: 'hut', label: '一格山屋' });

  const slice = mountProfile($('#slice'), { from: '你', to: '山屋', fresnel: true, level: true });
  const radio = mountRadio($('#radio'), { min: 1.5, max: 10, step: 0.1, value: mast, show: (v) => [v.toFixed(1), '公尺'], onTune: (v, done) => ((mast = v), look(done)) });

  function look(done: boolean) {
    // 拖著的時候算粗一點才跟得上手，放手再算細
    field = coverage(you.at, { fromM: mast, ...(done ? {} : { rays: 240, step: 0.1 }) });
    const path = link(you.at, PLACES.hut, { fromM: mast });
    slice.show(path.sight);
    radio.meter(path.marginDb / 60);
    radio.say(path.terrainDb < 0.5 ? '清楚，請說。' : `地面吃掉 ${path.terrainDb.toFixed(0)} dB`);
    $('#said').textContent = path.sight.clear ? '看得到山屋。' : `被擋住，比視線高 ${Math.round(Math.max(...path.sight.blocks.map((b) => b.over)))} 公尺。`;
    if (done && path.terrainDb < 0.1) finish('fresnel', `桿子 ${mast.toFixed(1)} 公尺。`);
  }
  look(true);
</script>
```

圖名、第幾站、路線條、上一課／下一課、布條面板、分享圖、留言、接著玩，RfLayout 會依 `lesson` 自己放好。
手機第一屏不用另外寫 CSS：地圖會吃掉剩下的高度。只要顧好放了幾樣東西，每樣多高見下面「第一屏放得下多少」。

## 故事線（六課的順序）

順序、地點、原因、解開時說的話都在 `src/lib/rf/map/story.ts`，標題和網址在 `src/data/works.ts`。改文字改那裡，不要在頁面裡另寫一份。

| 站 | 課 | 地點 | 訊息為什麼送不到 | 解開之後 | 怎麼看這張地圖 |
|---|---|---|---|---|---|
| 1 | link-budget | 稜線 `you` | 不知道喊得夠不夠大聲 | 帳算得過，還剩 47 dB。可是中間有山 | 攤在地圖上的記帳本 |
| 2 | fresnel | 喘氣鞍部 `saddle` | 山擋著，連邊邊擦到都不行 | 登山口過不去，一格山屋看得到，先送那裡 | 剖面 |
| 3 | antenna | 一格山屋 `hut` | 電快沒了，不能更大聲，只能喊得更準 | 波束對準山屋。**訊息到山屋** | 俯視羅盤 |
| 4 | multipath | 回音壁 `cliff` | 站在回音互相抵消的洞裡 | 離開那個洞就通（挪一個拳頭，或轉頻率）。**訊息到回音壁** | 放大到公尺 |
| 5 | shannon | 沙沙林 `forest` | 訊號比沙沙聲還小 | 講慢一點就撈得出來。**訊息到沙沙林** | 無線電上的瀑布圖 |
| 6 | mesh | 滿格登山口 `trailhead` | 一個人喊不到，一起喊又撞在一起 | 一站傳一站，**已送達** | 插了節點的整張地圖 |

距離平方反比沒有自己的網址，併進第 1 站當第一段：先拖著人走遠，用腳走出「遠一倍，多花 6 dB」，再翻開記帳本。

這條路是真的走得通的（`story.test.ts` 守著），手持 1.5 公尺、LongFast、923 MHz：

| 從 → 到 | 公里 | 自由空間剩 | 地形多收 | 最後剩 | |
|---|---|---|---|---|---|
| 稜線 → 登山口 | 6.41 | 47.1 | 54.7 | −7.6 | 不通。擋路尖高出視線 509 公尺 |
| 稜線 → 山屋 | 2.18 | 56.5 | 10.5 | 46.0 | 看得到，但腳邊的地面啃到橄欖球。桿子 3 公尺就不扣了 |
| 鞍部 → 山屋 | 1.90 | 57.7 | 12.2 | 45.5 | 同上，要 4 公尺 |
| 山屋 → 登山口 | 4.23 | 50.7 | 57.1 | −6.4 | 不通 |
| 山屋 → 回音壁 | 1.92 | 57.6 | 54.9 | 2.7 | 勉強通，只要衰落 3 dB 就斷：第 4 站的張力 |
| 回音壁 → 沙沙林 | 1.52 | 59.6 | 35.9 | 23.7 | 通 |
| 回音壁 → 登山口 | 2.73 | 54.5 | 56.7 | −2.2 | 不通 |
| 沙沙林 → 登山口 | 1.54 | 59.5 | 52.6 | 6.9 | LongFast（SF11）通；換成 SF7 快十倍、門檻高 10 dB，就不通：第 5 站的張力 |

所以接力是 稜線 → 山屋 → 回音壁 → 沙沙林 → 登山口，中間轉送三次，剛好是 Meshtastic 預設的 hop limit 3。

### 帶著走的東西

存在 `localStorage` 的 `wemee:rf:trek`。沒有前一課的紀錄也一定要能玩，所以每次都給預設值。

| 名字 | 誰放 | 內容 | 沒有的時候 |
|---|---|---|---|
| `gear` | link-budget | 選了哪些裝備的 id 陣列 | `[]` |
| `mast` | fresnel | 天線離地幾公尺 | `1.5` |
| `aim` | antenna | 波束的方位角，度 | 你到山屋的方位角 |
| `sf` | shannon | 展頻因子 | `11` |
| `shortest` | 首頁 | 找到的最短步行時數 | 沒有就不顯示 |

```ts
import { trek } from '@/lib/rf/map/trek';
trek.keep('mast', 6);
const mast = trek.recall('mast', 1.5);   // 型別不對也會回預設值
```

## 骨架

`<RfLayout lesson title description heading …>`

- `heading` 是圖名（這一頁唯一的 h1），用一句話，`\n` 是希望斷行的地方。`title` 才是舊標題，給搜尋用。
- `lede`：圖名底下一兩句。`math`：有 KaTeX 才開。
- `glyphs`：畫在 canvas 上、用地圖字體寫的中文。地圖字體只下載用到的字，每個 slot 裡的標題（h1–h4、`<b>`）、表頭、圖說和所有地名自動收，其他（canvas 上的、程式後來才填的、用這個字體的內文）要自己補，漏了會變成黑體。
- slot：`left`（圖名下面）、`right`（靠右下）、`map`（蓋在地圖中間）、預設（地圖背面，放 `Fold`）、`sheets`（`Adjoining`）、`head`。
- 兩種排法，自己會換：
  - **攤開**：面板浮在地圖兩側。左欄 288–336 寬、右邊跟著內容，中間留給地圖。左欄放不下的往下掉出桌子（手機就是這樣放的）。
  - **直排**：圖名 → 地圖 → 你放在 left、right 的東西 → 路線條。手機是這種，1200 以下的直式畫面（平板）也是。要寫直排的樣式，條件整串照抄，不要只寫 `max-width: 859px`：
    `@media (max-width: 859px), (max-width: 1199px) and (max-aspect-ratio: 6/5) { … }`
- 後來才冒出來的東西（紀錄、提示）要疊在地圖上就給 `grid-row: 2; align-self: end`，不要讓它自己排，不然會多占一列。它不算面板，人走得到它底下，要自己讓開（首頁 `home.ts` 的 `stepAside`）。
- 直排時布條面板疊在地圖下緣（約 130 高，布條再高出 60），地圖和旋鈕都不會動。地圖下緣不要放非看不可的東西。
- 接著玩（碰到按鈕、旋鈕、能拖的東西）布條面板就收到只剩「下一課」那顆鍵，1200 以下還有叉叉可以按。它掛著的時候地圖會把鏡頭讓開，所以矮手機（360×640）會縮得很小：要接著講話就先 `tuck()`，等鏡頭回來再講（看 `antenna-page.ts` 的 `arrive`）。
- 要換 `#rf-finish` 的位置，寬度、內距、欄位寫在 `:not(.is-tucked)` 裡，不然收起來的樣子會被蓋掉。橫式 860～1023 骨架會把布條縮小、右邊貼到無線電旁邊；右上角放了比無線電寬的東西，要自己把 `right` 加大（看 `shannon.astro`）。

### 第一屏放得下多少

地圖自己吃剩下的高度，不用報數字；剩不到 320px 時它停在 320，後面的東西就被擠出第一屏。

| | 直排，390 寬 | 攤開，1280×800 |
|---|---|---|
| 全部能用的 | 844 − 細條 52 = **792**，地圖至少 320，所以**剩 472** | 左欄、右欄各 **621** |
| 圖名（一行；有站名） | 74，加 `lede` 多 24 | 兩行 149，三行 190，加 `lede` 多 33 |
| `rf-board` 裡一張 `<Profile height="96px" />` | 117，底下每行字多 27 | 130，每行字多 27 |
| 同上，`Profile` 用預設的 148px | 169 | 182 |
| `Phone` | 57 | `font-size` × 25.5（預設 16px 是 408；13px 是 332） |
| `Radio` 只有旋鈕 | 191 | 374（含天線） |
| `Radio` 加 `push` | 199 | 437（含天線） |
| `Radio` 加 `channels` | 再多 55 | 再多 56；觸控螢幕排成 3×2，約再多 100，整支會自己縮小一點 |
| `Margin` | 不顯示 | 86，圖例每項多 25 |

左右欄每兩樣之間再加 18 的空隙。

例：上面那一課在手機上是 74 ＋ 144 ＋ 191 = 409，地圖拿到 383。圖名、`lede`、剖面圖、手機、有發話鍵的無線電全放是 98 ＋ 117 ＋ 57 ＋ 199 = 471，剛好塞滿。再多就要拿掉一樣，或把兩樣排在同一列（首頁把剖面圖和手機並排，看 `index.astro`）。
視窗更矮時無線電會自己縮小。

### 面板和地圖怎麼相處

放在 `left`、`right` 的每一塊都算面板，不用標記；放在別處但會蓋住地圖的加 `data-over`。地圖會自己：

- 挑一塊空地，讓 `see` 裡的點都看得到。面板後來才出現（布條）或變大，蓋到人的話鏡頭會讓開，面板收掉再回來。
- 擋住拖曳的人：面板像牆，走不進底下，也走不出圖外。`limit` 在這之後才算，優先於牆。
- 把會被切到的地名換一邊印，兩邊都放不下就不印；人身上的標籤也會換邊。

## 地圖

```ts
const map = createMap(el, { see, maxScale, basemap, waves, draw, tick, onView, onVisible });
map.look([PLACES.cliff], { ms: 900, maxScale: 4000 });   // 鏡頭飛過去；4000 px/km 時整個畫面約 300 公尺
map.spot(event);                                          // 滑鼠在地圖上的哪裡（公里）
map.attract((t) => you.moveTo(…));                        // 沒人碰的時候自己表演，一碰就停
if (map.untouched) …                                      // 還沒人碰過：別出聲、別記成績
```

- 座標是公里：x 往東、y 往**南**，西北角是原點，整張 14 × 8。`heightAt(x, y)` 是海拔。
- `waves` 那層會和底圖相乘（等高線從橘色裡透出來），只畫橘色的東西。其他的畫在 `draw`。
- 每幀都會叫 `waves` 和 `draw`。覆蓋（`coverage`）很貴，位置變了才算，不要放在裡面算。
- `basemap: { hide: ['labels'], skip: ['you'], interval: 10 }`：底圖不要印哪些、等高線幾公尺一條。
- `onVisible(visible)`：地圖捲出畫面、分頁切走時是 `false`，持續的聲音在這裡停。
- 地圖以外的畫面（記帳本、瀑布圖）自己開 canvas，用 kit 的 `fitCanvas`，不用硬塞進地圖。

`map.marker({ at, icon, label, tag, drag, limit, onMove, onPress, size })`

- 圖示：`hiker`（你）、`keeper`（登山口的留守人）、`hut`、`node`（LoRa 節點）、`antenna`（桿子）、`tower`、`dot`。
- 狀態用 class：`is-on` 正在發射、`is-lit` 燈亮著、`is-glad` 高興得跳起來。`marker.el.classList.toggle('is-on', true)`。
- `drag: true` 就有拖曳、方向鍵（Shift 走大步）、44px 以上的觸控範圍、念得出來的位置。只有圖示本身擋捲動，地圖空白處照樣能捲頁。不能拖也不能按的圖示不吃指標，後面的人抓得到。
- `onMove(spot, done)`：`done` 是放手、按鍵、或 `moveTo` 到了。
- `limit` 用來限制能去哪：`limit: (p) => ({ x: p.x, y: 1.34 })`。

## 算電波

```ts
import { sight, link, distanceKm, bearingDeg } from '@/lib/rf/map/sight';
const path = sight(a, b, { fromM: 1.5, toM: 1.5, freqMHz: 923 });
path.clear; path.blocks; path.tightest.ratio; path.lossDb; path.profile;
const l = link(a, b, { extraDb: 12 });    // extraDb 是另外扣的（樹林、身體）
l.marginDb; l.ok; l.terrainDb; l.rxPowerDbm;

const c = coverage(from, { fromM, toM, extraDb, gainDb: (bearing) => … });
c.at(PLACES.hut);                          // 那裡剩幾 dB
drawWaves(ctx, view, c, { time, reach, gap, thick, within });

const walk = walkField(PLACES.you, { every: 4, trail: trailSpots });   // 走路要多久，約 100 毫秒，等閒的時候算
walk.hoursTo(p); walk.pathTo(p);
```

- 公式都來自 `src/lib/rf/radio.ts`，不要在頁面裡重寫。地形損耗是 ITU-R P.526 的 Bullington 法。
- 沒算：樹林、身體、雨、霧、多路徑。要用就自己從 `extraDb` 扣，並在 `Fold` 裡寫明那是假設值。
- `coverage` 的格子比較粗，九成的地方和 `link` 差不到 3 dB，但邊界上會不一樣。要下判決（送到沒）一律用 `link`。

## 零件

- **Radio**：`mountRadio(el, { min, max, value, step, turns, show, onTune, onChannel, onPush })` → `.value`、`.turnTo()`、`.say(字, 念的)`、`.meter(0~1)`、`.hearing(true)`（螢幕變橘）、`.channel(i)`。`<Radio push="按住發送">` 會多一顆發話鍵。天線的高度算在它自己裡面，上面直接放 Margin 就好，不用留空隙。`style="--body: #d9d4c3"` 換機身顏色。靜音鈕內建。
  - `turns` 是從頭轉到尾幾圈，預設 2。整數圈的頭和尾指針在**同一個角度**，看起來像沒動過。連續的量（頻率、角度）用預設，轉起來才細；格數少的（SF7～SF12 這種十格以內）給 `turns: 0.75`，指針從左下轉到右下，一格一個位置。
  - `step` 只管喀一聲和方向鍵走多遠。用手轉的時候 `value` 是連續的，要整數就自己 `Math.round`。
- **Phone**：`mountPhone(el)` → `.signal(marginDb)`、`.message('sending' | 'failed' | 'sent')`、`.reply('…')`、`.text('…')`。大小用 `font-size` 調。格數是我們自己訂的（`signalBars`），真的手機每家不一樣，頁面上不要講成標準。沒有訊號（0 格）卻 `message('sent')`，左上角會自己換成「有人接力」、不畫格子，不用另外處理。直排時會自動躺平成一條。
- **Profile**：`mountProfile(el, { from, to, fresnel, level })` → `.show(sight, 選項)`。山高一千公尺、橄欖球只有二十公尺胖，要看清楚就開 `level`，它把視線拉平，只看上下幾十公尺。和手機、無線電一起放時給 `height="96px"`。
- **Margin**：指北針、比例尺、圖例。`onView: (view) => setScale(el, view.scale)`（`margin.ts`）。
- **Fold**：地圖背面的一摺。`<Fold title="…">`，`wide` 給表格。
- **Adjoining**：接圖表，放相關連結。舊頁面的延伸連結都要留著（清單在 `src/lib/math/mathSections.ts`）。
- **finish(slug, 一句話?, { whole, scroll }?)**：綁布條、存進度、亮出下一課。達成就叫，重複叫沒關係（收起來了就不會再彈出來）。達成之後還是要能繼續玩。
  - 那句話接在 `story.ts` 的 `solved` 前面。每個人過關的方法不一樣，數字和做法寫在這裡，不要寫死在 `solved`；整句都不合用就給 `whole: true`。
  - `scroll: false` 不把布條捲進畫面。`tuck()` 主動收起來。
- **聲音**：`createAir()`（`src/lib/rf/map/air.ts`）有 `hiss`、`speak`（咕噥的人聲）、`over`、`arrived`、`lost`。其他用 kit 的 `sound`。`map.untouched` 的時候不要出聲。
- 按鈕用 `class="rf-key"`，次要的 `rf-key line`。面板用 `rf-board`。

## 舊頁面寫錯的，不要抄過去

- 6 dB 是功率剩**四分之一**，不是一半；剩一半的是振幅。而且「遠一倍多 6 dB」只在自由空間成立。
- dB 是比值，dBm 才是功率。
- 「同樣尺寸的天線，頻率越高收到越少」錯，那是**同樣增益**時才成立。
- 台灣 36 dBm 上限沒有查到出處，不要寫。
- 山尖已經高過視線時，越靠近兩端損耗越大，不是中點最大。
- 負的 k 是超折射，次折射是 0 < k < 1。
- 天線間距「超過 λ/2 就長柵瓣」錯，λ/2 是轉到任何角度都安全的條件；正對前方時接近 1λ 才有完整柵瓣。「高斯旁瓣最低」看根數，不一定。
- 駐波節點間距 λ/2 只有兩條路徑正好反向時才成立。
- LTE 用 turbo code，LDPC 是 5G NR。
- 重複抑制幾乎沒有提高送達率。**絕對不要寫「Meshtastic 放任廣播風暴」**：它保留了廣播抑制，丟掉的是路由層。

## 交件前

`npm run check:rf`、`npm run test`；1280×800 和 390×844 都看過；`?debug` 時用 kit 的 `debug()` 掛出能快轉到解開的函式。
改了山的形狀（`scripts/rf-map/`）會讓上面所有數字變掉，不要改。
