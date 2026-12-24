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
  invite: '把 `lr` 往右拖，看它幾步走到底。',
  code: `
    lr = [[lr]]
    w = w - lr * w.grad   # 往下坡走一步
  `,
  params: { lr: num(0.1, { min: 0.05, max: 1.2, step: 0.05, label: '學習率' }) },
  note: '……哪裡是簡化過的，老實寫。',
  leaves: '這堂課留下的問題，會變成通往下一課那句話。',
  run(out) {
    const stage = out.canvas({ height: [260, 340], label: '損失曲線' }, (ctx, w, h) => draw(ctx, w, h, out.values.lr));
    return ({ lr }) => {
      stage.label = `學習率 ${lr} 的下降過程`;
      out.say(lr > 1 ? '步子太大，越走越遠。' : null);
    };
  },
});
```

`run` 掛上去時叫一次，把畫面搭好；它回傳的函式每次有值改變就會被叫。值一變畫面自動重畫，不必自己叫 `draw`。
它收到兩個東西 `(values, changed)`。**`changed` 是這次有哪些名字的值變了**（跟上一次跑比）：

- 剛掛上那次是全部的名字，之後通常只有正在動的那一個；從圖上一次 `out.set` 兩個，或同一瞬間改了兩個，就會有兩個。
- 按「復原」時，是真的被改回預設值的那幾個，沒動過的不會在裡面。這時 `out.say` 給什麼都會先顯示邀請句，等人再碰一次才算數，不用自己處理。
- `call` 復原後值會回到 0，名字也在 `changed` 裡。所以「按了一下」要看 `changed.includes('step') && step > 0`，不要只看名字。
- 適合拿來決定要不要重算很貴的東西、或挑哪一句話。結論能只看 `values` 就只看 `values`，這樣同一個畫面永遠是同一句話。

檔案在建置時也會被載入，所以 **`run` 以外的地方不能碰 `document`、`window`**。

## 程式碼怎麼標

寫一般的 Python，縮排跟著模板字串走。黃色＝可以動，別的地方不准用黃色。

```
[[head]]                         num(16, { min: 4, max: 256, step: 4, label }) 或 { values: [4, 8, 16], label }
                                 左右拖、方向鍵；只點一下就是加一格（點左半邊減一格）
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
- 行尾註解前面空兩格就好，相鄰的幾行會自動對齊，差太遠的分開對。手機上同一行放不下的註解會收起來（大約程式加註解超過 38 個字元），所以少了它也要看得懂。
- 太長的行會自己折：空白後面、左括號後面、`.method` 前面，黃字不會離開它的名字和括號。不用自己加 `<wbr>` 或 CSS。
- 邀請句要人拖的數字，手機上離左右螢幕邊最好有 74px，拖起來才不會太敏感（再近也拖得到底，只是每 1px 跳比較多格）。
- 桌機拖數字時，刻度會蓋在黃字右邊；那一行太短會蓋到下一行的黃字，加一句行尾註解就避得開。
- 觸控範圍不用管：按下去會算給最近的那個黃字（`live/hit.ts`），手機上自動撐到 44px。不要自己加偽元素或 z-index。

## Out：`run(out)` 拿到的東西

| | |
|---|---|
| `out.canvas({ height, label }, draw)` | 回傳 `stage`。`height: [最矮, 最高]` 會自己長到第一屏的底，一般用這個；長寬比要固定才給 px，手機要另外想就給 `(width) => …` |
| `stage.drag({ start, move, end })` | 在圖上拖。`start` 回傳 `false` 代表沒抓到，手機就照常捲頁。圖佔滿手機寬、又只需要左右拖的，加 `sideways: true`，直著滑還是能捲頁 |
| `out.ran()` | 直接在圖上做了一件事、程式碼的值沒變，也算執行過一次。用 `stage.drag` 拖的自動算，點一下或自己放的按鈕才要叫 |
| `stage.hover(fn)`、`stage.tap(fn)` | 座標是畫布上的 CSS px。滑鼠離開時 hover 收到 `null`；手機點一下也會收到座標，手指放開 1 秒後收到 `null`（要一直留著就忽略 `null`） |
| `out.set('lr', 0.3)` | 從圖改回程式碼。圖上能直接拖的東西，優先這樣做 |
| `out.light('lr')` | 滑到圖的某部分時，讓對應的程式碼亮起來 |
| `out.svg()`、`out.print()`、`out.table()` | SVG、`print()` 的字、DataFrame 長相的表格 |
| `out.loop((dt) => …)` | 動畫。回傳 `false` 就睡著，值變了或有人碰圖才醒；離開畫面自動停。追到目標用 `chase`（`@/lib/kit`），不要用 `damp`：`damp` 永遠差一點點，印出來的數字會錯 |
| `out.say('……')` | 發現之後才出現的那句話，在程式碼和圖的中間。`` `反引號` `` 會變程式碼字。使用者還沒碰過、或給 `null`，那裡就是 `invite` |
| `out.values`、`out.reduced`、`out.thumb`、`out.signal` | 目前的值、是否減少動態、是不是縮圖、收掉時的 AbortSignal |

要算很久就讓更新函式回傳 Promise，超過 0.1 秒提示字元會變成 `In [*]`。
那個 Promise 如果要等 loop 算完才結束，資料載好之後才呼叫 `out.loop`：先叫的話 loop 會因為沒事做而睡著，兩邊互相等（寫法看 `06-kv-cache.ts`）。
`run` 裡的 fetch 失敗要自己接住，不然測試會冒出 unhandled rejection；`denoise/ready.ts` 可以直接用。
真的會壞的輸入就讓它壞：`throw new PyError('IndexError', '訊息', '.plot(', '人話')`，第三個參數是出錯那行裡的一段字，會印成 traceback；第四個是放在程式碼下面的那句話。

## 其他欄位

- `ask`：第一屏最大的字。一個問句，14 個字內手機只佔一行，最多 24 個字，標點後面會自動換行。
- `invite`：還沒發現什麼之前，程式碼下面那一句：請人做第一個動作，要直接通到這堂課的「那一刻」。
- `demo`：沒人碰時自己演的動作，例如 `[{ set: 'head', to: 256, ms: 1300, hold: 1500 }]`。演「最值得看的那個變化」，三秒內。不給就輕輕拖一下第一個數字，給 `[]` 就不演。演完會回到預設值。
- 示範演到一半有人來碰，示範動過的會先放回預設值，再算他這一下；抓著示範動過的數字拖，就從停的地方接著拖。圖上的把手也一樣。課裡不用自己處理，只有「程式碼上沒有的狀態」（封條拆了、畫了一筆）要自己收。
- `note`：凡是簡化、預先算好、預先錄好、拿別的東西代替的，都寫在這裡。
- `leaves`：一句還沒回答的問題，下一課接著答。
- `height`：桌機 Out 的大概高度，先留位置用。

## 畫圖工具

`src/lib/lab/plot.ts`：`axes`（線、曲線、散點、長條、面積、水平垂直線、標籤、決策邊界用的 `image`）、`heatmap`（格子裡的字色自己跟底色保持 4.5:1）、`colorbar`、`bitmap`、`ticks`、`linspace`。
刻度的字交給預設的 `formatTicks`，不要自己 `toFixed`：窄圖會挑 0.25 一格，`toFixed(1)` 就印成 0.3。
深色底是預設；`axes(ctx, { paper: true, … })` 是 matplotlib 的白紙，只有 python 那一軌用。

顏色一律從 `src/lib/lab/colors.ts` 拿：`INK.blue`、`INK.red`…（在底色上都過 4.5:1），多類別用 `CYCLE`，連續值用 `ramp('viridis' | 'ember' | 'coolwarm' | …, 0~1)`，壓在色塊上的字用 `onRamp(色階, 值)` 或 `inkOn([r, g, b])`，不要自己猜深淺，也不要用透明度把字壓淡。`INK.touch` 是黃色，圖上只有「可以拖的把手」能用。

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
4. 第一屏（1280×800、390×844）不捲動，就要同時看到正在拖的數字、那句話和整張圖。算得出來：桌機程式碼 9 行剩 310px 給圖；手機 10 行（折行也算）剩 290px。放不下就砍程式碼，不要縮字。
5. `out.say` 與 `invite` 每句 38 個中文字寬以內（英數算 0.56），手機剛好兩行。
6. 圖讓位給字，不是字縮去配合圖：先用 `ctx.measureText` 量出標籤、刻度、大數字要多寬，剩下的才給圖。寫死欄寬的，換一個選項或換一台裝置就會疊在一起。`sklearn/fit.test.ts` 是樣板：每種寬度、每個選項都跑一次，查字有沒有超出畫布、有沒有互相壓到。
7. 手機的 Out 另外想：字級 12px 以上、手指擋住哪裡。平板與小筆電的 Out 大約 560～700px 寬，也看一眼。

## 交件前跑這兩個

- `npx vitest run src/lib/lab`：`cells.test.ts` 會自動檢查你的新檔案（行數、句子長度、每個參數推到底、兩兩一起推）；自己的公式另外寫測試。
- 開著 dev server 跑 `$W/bin/pw src/lib/lab/live/check-cells.mjs <port> <課程 id>…`（首頁那格的 id 是 `home`）。它在真的瀏覽器裡用滑鼠和觸控把每個黃字都操作一遍：觸控範圍、片段點掉再點回來、拖完這個拖那個、刻度有沒有蓋到黃字、第一屏放不放得下（1280、1024、390 三種寬）、手機的頁寬從示範到每個選項都沒被撐開、每個數字一次拖得到底。一課約 40 秒，跑的時候不要改檔案，dev server 一重整就會報錯；一次要跑很多課就對 build 好的 `dist/` 跑。

課文（`src/content/lab/<id>.md`）接在格子後面。frontmatter 的 `description` 會印成第一段，內文不要再講一次。
