# 物理區儀器零件

外框是 `src/layouts/PhysicsLayout.astro`，零件在這個資料夾，接線在 `@/lib/physics/bench`，
顏色在 `src/styles/themes/physics.css`（layout 已經載入）。
畫面和接線靠同一個 `id` 對上：`.astro` 畫零件，`<script>` 裡用同名的小寫函式接起來。

## 最短的完整範例

整段貼成一頁就會動。

```astro
---
import PhysicsLayout from '@/layouts/PhysicsLayout.astro';
import Bet from '@/components/physics/Bet.astro';
import Instrument from '@/components/physics/Instrument.astro';
import Knob from '@/components/physics/Knob.astro';
import Recorder from '@/components/physics/Recorder.astro';
import Scope from '@/components/physics/Scope.astro';
---
<PhysicsLayout
  workId="physics-coupled-oscillator"
  title="單擺"
  description="拉長繩子，看它慢多少。"
  odd="繩子放長四倍，擺卻沒有慢四倍。"
  same={[{ id: 'linalg-eigen', why: '擺的快慢就是那一頁的特徵值。' }]}
>
  <Instrument skin="red">
    <div class="layout">
      <Scope id="crt" label="擺的位置" caption="每格 0.8 秒" ratio="16 / 10" />
      <Bet id="bet" ask="繩長變四倍，擺一下要幾倍的時間？" how="把旋鈕轉到你猜的倍數。">
        <Knob id="guess" label="我猜" min={1} max={5} step={0.1} value={1} unit="倍" color="red" />
      </Bet>
      <Knob id="len" label="繩長" min={0.2} max={4} step={0.1} value={1} unit="m" />
      <Recorder id="paper" lines={4} />
    </div>
  </Instrument>
  <p slot="formula">一下的時間是 2π√(L/g)。四倍在根號裡面，出來只剩兩倍。</p>
</PhysicsLayout>

<style>
  .layout { display: grid; grid-template-columns: 1.4fr 1fr; gap: 24px 34px; align-items: start; }
  @media (max-width: 860px) { .layout { grid-template-columns: minmax(0, 1fr); } }
</style>

<script>
  import { bet, createRests, knob, recorder, scope } from '@/lib/physics/bench';

  const period = (meters: number) => 2 * Math.PI * Math.sqrt(meters / 9.8);
  const rests = createRests();
  let length = 1;
  let t = 0;

  const crt = scope('crt', { x: [0, 8], y: [-1.2, 1.2], persist: 0.9, label: '擺的位置，左右來回' });
  crt.draw((beam, dt) => {
    rests.tick(dt);
    t = (t + dt) % 8;
    beam.dot(t, Math.cos((2 * Math.PI * t) / period(length)), 5);
  });

  const paper = recorder('paper');
  const len = knob('len', (meters) => {
    length = meters;
    paper.print(`繩長 ${meters.toFixed(1)} m`, `${period(meters).toFixed(2)} 秒`);
  });

  const guess = knob('guess', () => game.arm());
  const game = bet('bet', {
    guess: () => guess.value,
    async measure() {
      len.value = length = 4;
      t = 0;
      crt.wipe();
      await rests.rest(4.2);
      return period(4) / period(1);
    },
    verdict(mine, truth) {
      paper.print('四倍長', `${truth.toFixed(2)} 倍`);
      return mine !== null && Math.abs(mine - truth) < 0.15 ? '兩倍，猜中了。' : '只有兩倍。長度在根號裡面。';
    },
    reset() {
      len.value = length = 1;
    },
  });
</script>
```

## 版面：六課不要長得一樣

`PhysicsLayout` 只給你牆、桌子和桌子下面的東西，桌上完全空白。先想這台儀器在現實裡是什麼東西，
再決定機殼、螢幕和旋鈕怎麼排。上面那個範例的「左螢幕、右控制」是最普通的排法，別六課都抄它。
`Instrument` 可以放好幾個，也可以不用；`Scope` 可以是圓的、很扁的、或兩個並排。

| prop | |
|---|---|
| `workId` | `works.ts` 的 id。編號、大標題、上一台／下一台都從這裡來 |
| `title` `description` | 搜尋結果上的字。舊頁有的照抄，不要改 |
| `odd` | 開場的怪事，一句話，會壓成紅色標籤帶。桌機一行約 22 字，手機一行約 14 字；會先斷在標點後面，每一句 14 字以內最好看。說哪裡怪就好，答案留給儀器 |
| `name` | 頁面上的大標題，不給就用 `works.ts` 的 |
| `same` | 同一件事在數學區叫什麼：`[{ id, why }]`。舊頁連去哪裡就要留著，見最下面的表 |
| `math` | 有 KaTeX 就開 |

slot：預設是桌面；`formula` 是鎖在桌子下面的銘牌（式子和一兩句話）；`after` 接在銘牌後面；`head` 進 `<head>`。
頁面已經有 `h1`，不要再放。留言、接著玩、相關文章由外殼處理，不要自己放返回列表。

## 零件

共通的規矩：`設值` 只動畫面，不會觸發 callback，所以可以放心在 callback 裡互相設值。
聲音都內建了，靜音鈕在右上角，也不用管。

### Knob 旋鈕

```astro
<Knob id="temp" label="溫度" min={0.5} max={5} step={0.01} value={3} unit="K"
  marks={[1, { at: 2.27, text: '臨界' }, 4]} size={96} color="red" scale="log" readout={false} />
```
```ts
const temp = knob('temp', (v) => …);   // temp.value、temp.disabled
```
抓邊緣是轉、抓中間往上推；滾輪要先點過才吃；方向鍵一格、PageUp／PageDown 一大格、Home／End 到底。
`marks` 不給會自己挑。`bare` 是只剩旋鈕與刻度線的小顆版（首頁那幾台就是），名字用 `under="快轉"` 刻在下面，字也算旋鈕的一部分，手指按到不會點穿。
只點一下沒轉，旋鈕會自己抖一下提示。`color`：black、red、grey、blue。一顆連刻度約佔 `size + 50` 寬，手機上 `size` 至少 76，所以一排放兩顆。

### Toggle 撥桿、PushButton 按鍵、Lamp 指示燈

```astro
<Toggle id="watch" label="看它走哪條縫" on="看" off="不看" checked />
<PushButton id="fire">發射</PushButton>            <!-- kind="go" 是紅色大按鍵，一台最多一顆 -->
<Lamp id="hit" color="green" label="穿過去了" />    <!-- red、green、amber、blue -->
```
```ts
const watch = toggle('watch', (on) => …);          // watch.on、watch.disabled
const fire = button('fire', () => …);              // fire.lit、fire.disabled、fire.text
const hit = lamp('hit');                           // hit.on、hit.blink(160)
```

### Scope 螢幕

```astro
<Scope id="crt" label="波包" shape="round" caption="每格 1 奈米" ratio="5 / 4" />
```
```ts
const crt = scope('crt', { x: [-20, 20], y: [0, 1], grid: [10, 8], persist: 0.25, label: '波包' });
crt.draw((beam, dt) => {                 // 會留下餘輝的東西
  beam.fn((x) => Math.exp(-x * x));      // 函式
  beam.line(psi, { color: '#82ffb6', width: 2.2, dash: [6, 6], alpha: 0.5 });   // 平均分布的陣列
  beam.segment(0, 0, 0, 1);  beam.dot(3, 0.5, 5);
  beam.text('牆', 0, 0.9, { anchor: 'center' });
});
crt.overlay((beam) => …);                // 畫在最上面、不留餘輝：刻度、標籤
crt.power = false;                       // 縮成一點熄掉
crt.range([0, 5], [-1, 1]);  crt.wipe(); // 換座標、擦掉餘輝
```
- 座標是你自己的單位。要直接畫 canvas 就用 `beam.g`、`beam.px(x)`、`beam.py(y)`。
- `persist` 是餘輝剩一成要幾秒，0 就是每一幀清乾淨。
- 物理要自己照 `dt` 往前推。螢幕離開畫面會自動停，`dt` 不會暴衝。
- 物理大一點就自己開一個 `createLoop`。持續的聲音（`hold: Infinity`）要在它的 `onVisible(false)` 停掉：
  迴圈一停，就沒有人會去關它。
- `beam.text` 靠邊時會自己往裡讓 14px，圓螢幕也不會切到字；字底下有一圈玻璃色，壓到線也讀得出來。
  直接用 `beam.g` 寫字就要自己顧（「我猜」也不會避開它），算位置可以用 `glass.ts` 的 `keepInside`。
- 圓螢幕的四角在玻璃外面：曲線的頭尾如果在左上角或右下角，訪客看不到也畫不到。把 y 的範圍放寬一點，讓整條線待在圓裡。
- 滑鼠樣式的互動（拖一顆球）用 kit 的 `onDrag(crt.el, …)`。

### 讓訪客用手指下注

```ts
const line = crt.sketch({ onChange: () => game.arm() });              // 畫一條線：line.values、line.locked、line.clear()
const flag = crt.marker({ step: 0.1, onChange: () => game.arm() });   // 插一支旗：flag.at
```
從螢幕的框上開始拖也接得到；「我猜」和旗子的字會自己躲開圓框、邊緣，和這一幀用 `beam.text` 寫的字、`beam.line` 畫的線，不用管位置。

畫線只認他畫到的地方：
- 沒畫到的兩端不會畫出來，`compare()` 也不比，所以從 15% 畫到 85% 的正確曲線就是很準。
  `line.values` 在那兩端沿用最近的高度，你自己拿來算（找最高點、看最後剩多少）不會冒出 0 或 `NaN`；
  真的畫到的是 `line.values.from`～`line.values.to`（索引）。判語要說「差最多在哪」就用 `compare` 的 `worst`，它一定落在他畫到的那一段。
- 沒畫過半個螢幕不算猜，`values` 還是 `null`，螢幕上會寫「再畫長一點」。可以分好幾筆，中間自動連起來。
- 再畫一條長的就是重畫，舊的接不上的部分會擦掉；只補一小段就是修那一段，兩邊留著。
- `points` 是這條線有幾格，預設 96，拿來比的真值要一樣多格。`start` 只給鍵盤用：先出現一條這麼高的平線，再用方向鍵抬。

猜的一律是橘黃色（`GUESS`），量到的是綠色，全區一致。量的時候記得 `line.locked = true`，手機才能從螢幕上往下捲。

### Bet 先下注再量

流程是固定的：問 → 猜好了按鍵亮起來 → 量 → 一句話 → 再賭一次。
`<Bet>` 裡面放的旋鈕會和按鍵並排，手機上螢幕、旋鈕、按鍵才擠得進同一個畫面；在螢幕上畫的就什麼都不用放。

```ts
const game = bet('bet', {
  guess: () => line.values,          // 還沒猜回 null
  measure: async (guess) => truth,   // 真的去跑，讓人看著它長出來，3～6 秒最好
  verdict: (guess, truth) => '…',    // 按「不猜，直接量」時 guess 是 null
  reset: () => line.clear(),         // 不給就只能賭一次。清完 guess() 還有值（旋鈕停在那裡）就直接能再量
});
```
- `measure` 裡的等待要跟著 `createLoop` 的 dt 走：用 `createRests()`（`tick(dt)`、`await rest(0.5)`），不要用 `setTimeout`。
  手機上按完常常會捲走，迴圈停了 `setTimeout` 還在走，回來時會全部擠在同一刻。
- `measure` 或 `verdict` 丟錯會印在 console，按鍵退回能再按的狀態，猜的還在。那一課自己鎖住的東西，下一次 `measure` 會重來。
- 換一題：`game.pose('新的問題', '怎麼下注')`。
- 判語預設接在最下面。一個畫面裝不下就給 `<Bet over="how">`（印在說明的位置）或 `over="ask"`（連問題一起蓋掉）；
  手機要不一樣再加 `overSmall`。
- 量的時候按鍵上是「…」，寬度照原來的撐著，旁邊的東西不會動。

`compare(guess, truth)` 回 `{ off, alike, worst }`：差多少（0.05 以下才叫很準，0.15 以上肉眼就看得出是另一條線）、像不像、差最多在哪裡。只看他畫到的那一段。
判語要講他猜的那條線，不要只有對或錯，例如「你畫得比較胖。尾巴那邊差最多，真的沒那麼長」。
問題要讓人有把握，然後猜錯；一看就知道答案的不要問。

### Recorder 記錄紙

```ts
const paper = recorder('paper');
paper.print('縫距 0.20 mm', '條紋 2.9 mm');   // 條件、量到的
paper.note('條紋不見了');                     // 紅字，只給真的值得注意的事
paper.chart(values, { label: '落點' });       // 一小段曲線
```
轉旋鈕時不要每一格都印。停下來 300 毫秒再印，或等量完再印。

### Instrument 機殼

`skin`：blue、black、putty、red。`feet` 有沒有腳（往下還要接一段就關掉），`handles` 兩側把手。
自己改 `.panel` 的 padding 時，左右至少留 24px，不然字和按鍵會壓到四個角的螺絲。

## 字和顏色

- 刻在面板上的字用 `class="ph-engraved"`，標籤帶用 `ph-tape`（加 `black` 或 `blue` 換色；字要包在 `<span>` 裡，會折行的句子再包一層
  `<Phrases text="…" />`：先斷在標點後面，一句太長才斷在詞和詞之間），數字用 `ph-num`（有小數點的用 `<Num text="85.4%" />` 或 `writeNumber(el, text)`，等寬字的點才不會太空；旋鈕和記錄紙自己會做），凹槽用 `ph-recess`，內文裡的連結用 `ph-link`。
- 要換掉整面牆（暗房那種）就在自己的頁面設 `.ph .room { --ph-room: … }`，不要直接寫 `background`。
- 顏色一律用 `--ph-*` 變數。紅色只給「按下去會發生大事」和標籤帶。
- 陰影是硬邊的，光從左上來。不要加模糊的大陰影、霓虹光、漸層按鈕。

## 交件前

- `?debug` 開頁面，用 `debug({ crt, game })`（`@/lib/kit/debug`）把東西掛到 `window.__work`，測試腳本就能直接推進。
- 數值放純函式檔加測試，`npm run check:physics` 也要過。
- 手機 390 寬：螢幕要在第一屏，手指轉旋鈕時看得到螢幕在變。
- 首頁那台機器的小畫面在 `src/lib/physics/bench/previews/`：外殼 `art.ts`、會動的 `screens.ts`、算式 `models.ts`。
  課的長相或參數改了，那台也要跟著改；座標共用 `SPOT`，兩邊一起改。
- scoped 樣式裡 `:is(.a, .b :global(.c))` 不會生效，拆成兩個選擇器寫。

## 往數學區的連結（舊頁就有，要留著）

| 課 | `same` 的 id |
|---|---|
| `physics-coupled-oscillator` | `linalg-eigen` |
| `physics-ising` | `probstat-markov`、`probstat-entropy` |
| `physics-uncertainty` | `fourier`、`waveform` |
| `physics-double-slit` | `physics-uncertainty` |
| `physics-tunneling` | `physics-uncertainty` |
| `physics-bell` | `probstat-distributions`、`probstat-lln-clt` |
