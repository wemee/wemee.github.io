# 首頁

由上往下三段，各一個檔案：

| 檔案 | 是什麼 |
| --- | --- |
| `Opening.astro` ＋ `src/lib/home/` | 名字砌的磚牆。電腦先打，一動就換手；打光了整面牆倒下來，後面住著三戶 |
| `Rooms.astro` ＋ `rooms.ts` ＋ `rooms/` | 一棟剖開的公寓，每一間是一件作品真的一小塊 |
| `All.astro` | 全部作品（`id="all"`，頁尾連過來），照 `works.ts` 產生 |

## 加一間房間

1. `rooms.ts` 的 `ROOMS` 加一行。`id` 用 `works.ts` 的 id，標題和連結會自己帶出來。
   - `side`：`left` 是大間、`right` 是小間；`high` 是桌機幾格高（一格約 10px）。兩邊加起來不用一樣，`plan()` 會攤平。
   - `phone`：手機上連門牌幾 px 高。順序就是手機往下捲的順序，前後兩間的明暗與玩法要不一樣。
   - `hint`：請人動手的那一句，說「你會做什麼」。
   - `face`：門牌標題的字體，和那件作品自己的標題同一種味道。
2. 放一張 `public/works/home/<id>.webp`（寬 900 左右、80 KB 以內）。活的畫面載好之前、還有減少動態的人看的就是它，
   所以請從活的畫面截，換手時才不會跳一下。沒放就先用 `public/works/<id>.webp`。
3. 想要會動，就加 `rooms/<id>.ts`：

   ```ts
   import { onTap, paper, type Room } from '../room';

   export function mount(box: HTMLElement): Room {
     const sheet = paper(box, {
       resize() { /* 尺寸用 box.clientWidth／clientHeight，開房時會先叫一次 */ },
       update(dt) {},
       render(g) { /* g 已經乘好 dpr */ },
     });
     onTap(box, (p) => {});
     return { destroy: () => sheet.loop.destroy() };
   }
   ```

   - `box` 每次開房都是新的框，收掉時整個丟掉，掛在上面的事件不必自己拆。要量整間房用 `box.closest('.room')`。
   - 畫面直接用那件作品的繪圖程式，不要另外畫一套，不然作品一改版這裡就走樣。
   - `paper()` 的迴圈離開畫面會自己停。WebGL 要自己開 canvas，`destroy` 時把 context 還掉（`nbody.ts` 的 `lose`）。
   - 沒人碰也要會自己動，碰了要馬上有反應：**自己在演的時候也一樣**，演到一半被點就換手或重來，不可以把那一下丟掉。
     有輪流、有等待的規則寫成沒有畫面的類別放 `src/lib/home/`，用測試在隨機時間點各點一次（`duel.ts`、`stir.ts`、`turncoat.ts`、`nap.ts`、`holler.ts`）。
   - 畫面上講的事要和那件作品一樣：黑板那間補哪一筆會改口、地圖上誰聽不到，測試都拿真的模型和地形對過。那邊改了，這裡的測試會叫。
   - 一格要畫幾百筆的東西（貓毛、地圖）先烤成一張圖，變了才重畫；第一次要算很久的拆開做（`rf.ts`）。
   - 出聲前先問 `audible()`（`src/lib/home/hush.ts`）：首頁沒按過喇叭的人聽不到任何聲音。
   - 直的滑動留給捲頁，不要在房間裡擋掉。
   - 不要 import 那件作品的整頁程式：會把整包引擎一起帶進首頁。

「一筆碎形」那間（`src/lib/home/droste.ts`、`droste.draw.ts`）裡面站著整棟公寓：排法照 `ROOMS`、名字和字體讀門牌、圖就是各間的海報，
隔壁正在演的 2D 畫布會直接貼進去。所以加一間、改門牌都不用動它；`Rooms.astro` 的欄寬或門牌高度改了，才要改 `droste.ts` 最上面那幾個數字。

`npx vitest run src/components/home src/lib/home` 會檢查：id 存在、圖有放、兩邊排得滿、每間點得到、開場打得完也收得了尾。

## 開場牆後面的三戶

`src/lib/home/trios.ts` 一組三戶，每拉一次鐵門換一組。那裡的圖是另外裁的窄版（`door-<id>.webp` 桌機、`door-<id>-slim.webp` 手機），
加了一戶或換了作品的圖就跑 `node scripts/home-doors.mjs`。

牆倒 → 塵埃落定、門牌升上來（`settle`）→ 至少一秒、而且手停了才點得進去（`unlock`）：用點的在玩的人才不會被帶去別頁。

## 首屏

沒捲動之前只載名字、球、開場的字和三張窄圖（手機約 140 KB）。樓下的圖與字體由 `data-shut` 擋著，
露出一點點、開場的牆倒了、或鍵盤走進去才放行（`live.ts`）。加東西時別讓它在開場就載。

## 字體

`fonts.css` 與 `public/works/home/*.woff2` 是只留用到的字的子集。換了文案、作品或文章標題、加了房間，就跑一次 `npm run fonts`，不然會退回系統字體：

- `home-round-1`：Huninn，開場、牆後的門牌和樓下那行大字，頁面會先載。
- `home-round-2`：Huninn，其餘的字（門牌、全部作品、每一篇文章的標題）。
- `home-black`／`hand`／`brush`／`serif`／`fat`：思源黑體 900、芫荽、Yuji Boku、思源宋體 900、Dela Gothic One，各只有門牌標題和房間裡會畫到的那幾個字。
- `home-map`：朱古力黑體，地圖那間的地名（`src/lib/rf/map/places.ts`）。
- 作品的繪圖程式會用自己的字體名畫字，所以 `home-hand` 另外掛名 `Iansui`、`home-map` 掛名 `Chocolate Classical Sans`。鏡框上的 0、1、×、千、萬也要在 `home-hand` 裡。

房間裡新畫的字從哪裡抓，寫在 `scripts/fonts/table.ts`；兩份圓體的 `unicode-range` 會一起改好。
都是 SIL OFL 1.1，授權文字在 `public/works/home/OFL.txt`。
