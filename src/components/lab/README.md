# LiveCell：網頁上會動的程式碼

一堂課一個檔案，放在 `src/lib/lab/cells/<track>/<module>/<lesson>.ts`，路徑就是課程 id。放了就會：

- 變成課程頁的第一屏（沒放就顯示預覽圖）
- 變成模組頁那一列的縮圖（真的掛起來縮小，滑過去會自己演一次）
- 只有打開那堂課的人會下載它

看得到成品的範本：`cells/llm/from-scratch/03-self-attention.ts`（熱圖、拿掉一段程式碼）、`cells/python/matplotlib/01-basics.ts`（白紙、直接在圖上拖、丟 Python 錯誤）。

## 從這裡抄

```ts
import { INK } from '../../../colors';
import { defineCell } from '../../../live/cell';
import { num } from '../../../live/params';
import { axes, linspace, type Ctx } from '../../../plot';

export function draw(ctx: Ctx, w: number, h: number, lr: number) {
  const ax = axes(ctx, { box: [0, 0, w, h], x: [-2, 2], y: [0, 4], xlabel: 'w', ylabel: 'loss' });
  ax.curve((x) => x * x, { color: INK.blue });
  // …
}

export default defineCell({
  ask: '每次跨大步一點，會比較快到嗎？',
  code: `
    lr = [[lr]]
    w = w - lr * w.grad   # 往下坡走一步
  `,
  params: { lr: num(0.1, { min: 0.05, max: 1.2, step: 0.05, label: '學習率' }) },
  note: '……哪裡是簡化過的，老實寫。',
  leaves: '這堂課留下的問題，會變成通往下一課那句話。',
  run(out) {
    const stage = out.canvas({ height: (w) => (w >= 720 ? 320 : 300), label: '損失曲線' }, (ctx, w, h) => draw(ctx, w, h, out.values.lr));
    return ({ lr }) => {
      stage.label = `學習率 ${lr} 的下降過程`;
      out.say(lr > 1 ? '步子太大，越走越遠。' : null);
    };
  },
});
```

`run` 掛上去時叫一次，把畫面搭好；它回傳的函式每次有值改變就會被叫。值一變畫面自動重畫，不必自己叫 `draw`。
檔案在建置時也會被載入，所以 **`run` 以外的地方不能碰 `document`、`window`**。

## 程式碼怎麼標

寫一般的 Python，縮排跟著模板字串走。黃色＝可以動，別的地方不准用黃色。

```
[[head]]                         num(16, { min: 4, max: 256, step: 4, label }) 或 { values: [4, 8, 16], label }
                                 左右拖、方向鍵、滑軌的 − +
[[on]]                           flag(true, { label })                     點一下 True / False
F.[[act]](x)                     pick('relu', ['relu', 'tanh'], { label })  兩個就對調，三個以上開選單
"[[prompt]]"                     text('床前明月光', { label, max: 12 })      直接打字
[[scale|* head_size ** -0.5]]    snip(true, { label })                     點一下拿掉／放回；包住整行就是註解掉
[[step|loss.backward()]]         call({ label })                           按一下，值加一
```

- `label` 是報讀器唸的名字，寫人話，不要寫變數名。
- `num` 要印得不一樣就給 `show: (v, all) => string`；對數刻度用 `values` 一格一格列。
- 同一個名字可以出現好幾次，會一起變。
- `[[scale|…]]` 裡面可以再放別的標記，也可以跨行。
- 索引照寫：`axes[[[i]]]`。
- 名字打錯、宣告了沒用到，建置就會失敗並告訴你是哪一個。
- 行尾註解前面空兩格就好，對齊會自動處理；手機上註解自己換行。

## Out：`run(out)` 拿到的東西

| | |
|---|---|
| `out.canvas({ height, label }, draw)` | 回傳 `stage`。`height` 可以是 `(width) => px`，手機另外想 |
| `stage.drag({ start, move, end })` | 在圖上拖。`start` 回傳 `false` 代表沒抓到，手機就照常捲頁 |
| `stage.hover(fn)`、`stage.tap(fn)` | 座標是畫布上的 CSS px，離開時 hover 收到 `null` |
| `out.set('lr', 0.3)` | 從圖改回程式碼。圖上能直接拖的東西，優先這樣做 |
| `out.light('lr')` | 滑到圖的某部分時，讓對應的程式碼亮起來 |
| `out.svg()`、`out.print()`、`out.table()` | SVG、`print()` 的字、DataFrame 長相的表格 |
| `out.loop((dt) => …)` | 動畫。回傳 `false` 就睡著，有人動才醒；離開畫面自動停 |
| `out.say('……')` | 發現之後才出現的那句話。`` `反引號` `` 會變程式碼字。使用者還沒碰過就不會顯示 |
| `out.values`、`out.reduced`、`out.thumb`、`out.signal` | 目前的值、是否減少動態、是不是縮圖、收掉時的 AbortSignal |

要算很久就讓更新函式回傳 Promise，超過 0.1 秒提示字元會變成 `In [*]`。
真的會壞的輸入就讓它壞：`throw new PyError('IndexError', '訊息', '.plot(')`，第三個參數是出錯那行裡的一段字，會印成 traceback。

## 其他欄位

- `ask`：第一屏最大的字。一個問句，24 個字內，標點後面會自動換行。
- `demo`：沒人碰時自己演的動作，例如 `[{ set: 'head', to: 256, ms: 1300, hold: 1500 }]`。演「最值得看的那個變化」，三秒內。不給就輕輕拖一下第一個數字，給 `[]` 就不演。演完會回到預設值。
- `note`：凡是簡化、預先算好、預先錄好、拿別的東西代替的，都寫在這裡。
- `leaves`：一句還沒回答的問題，下一課接著答。
- `height`：桌機 Out 的大概高度，先留位置用。

## 畫圖工具

`src/lib/lab/plot.ts`：`axes`（線、曲線、散點、長條、面積、水平垂直線、標籤、決策邊界用的 `image`）、`heatmap`、`colorbar`、`bitmap`、`ticks`、`linspace`。
深色底是預設；`axes(ctx, { paper: true, … })` 是 matplotlib 的白紙，只有 python 那一軌用。

顏色一律從 `src/lib/lab/colors.ts` 拿：`INK.blue`、`INK.red`…（在底色上都過 4.5:1），多類別用 `CYCLE`，連續值用 `ramp('viridis' | 'ember' | 'coolwarm' | …, 0~1)`。`INK.touch` 是黃色，圖上只有「可以拖的把手」能用。

其他現成的：

- `torch.ts`：`manualSeed(0).randn(…)` 和 PyTorch 印出來的數字一樣，也有 `linear` 的初始化。要重現 notebook 的輸出就用它。
- `corpus.ts`：llm 那 25 首唐詩與詞表。`cartpole.ts`：倒立擺的物理。`diffusion.ts`：精確的去噪器與 DDIM。
- `thumbs/data.ts`：iris、鐵達尼號人數、120 張 MNIST。
- 新的大資料放 `public/lab/data/`，一份 150KB 以內，在 `run` 裡才 fetch。

調畫面不用開瀏覽器：把繪圖寫成 `export function draw(ctx, w, h, …)`，用 REDESIGN.md 第 4 節的 `render-canvas` 直接出圖。canvas 的字體用 `MONO`（數字、程式）、`SANS`（中文大字）。

## 規矩

1. 程式碼 12 行以內，至少一半的行要在那本 notebook 裡找得到（測試會查）。改短可以，不要編。
2. Out 一定要跟程式碼算的是同一件事。不能真跑的（要 GPU、要下載模型），先錄好真的輸出，`note` 寫清楚。
3. 一格只講一件事。可以動的地方 2～5 個；多了就不知道要動哪裡。
4. 第一屏（1280×800、390×844）要同時看得到程式碼和 Out 的主要變化。
5. 手機的 Out 另外想：高度、字級（12px 以上）、手指擋住哪裡。平板與小筆電的 Out 大約 560～700px 寬，也看一眼。
6. `npx vitest run src/lib/lab`：`cells.test.ts` 會自動檢查你的新檔案；自己的公式另外寫測試。

課文（`src/content/lab/<id>.md`）接在格子後面。frontmatter 的 `description` 會印成第一段，內文不要再講一次。
