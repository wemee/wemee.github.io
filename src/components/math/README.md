# 數學作業簿：怎麼做一課

一課就是作業簿的一頁：一大張可以直接動手的紙，旁邊的紙邊慢慢寫出筆記，最後老師蓋「甲上」。
**圖就是控制器**：能在圖上拖的，就不要放滑桿。先讓人玩出那一刻，公式最後才出現。

## 最短的完整一課

`src/pages/math/你的課.astro`，複製這份改就好（這一課：半圓上的角）。

```astro
---
import MathLayout from '@/layouts/MathLayout.astro';
import Note from '@/components/math/Note.astro';
import Formula from '@/components/math/Formula.astro';
import Challenge from '@/components/math/Challenge.astro';
---
<MathLayout
  title="半圓上的角：為什麼永遠是直角"
  description="在半圓上拖一個點，看圓周角怎麼樣都是 90 度。"
  ask="把紅點拖到哪裡，這個角才不是直角？"
>
  <Note id="moved" hint="拖拖看紅點">拖到哪裡都是直角。兩隻腳踩在直徑的兩端，角就跑不掉。</Note>
  <Formula
    tex={String.raw`\p{a}{a}^2 + \p{b}{b}^2 = \p{c}{c}^2`}
    parts={{ a: '左邊這條', b: '右邊這條', c: '直徑，長度一直沒變' }}
    say="a 平方加 b 平方等於 c 平方"
  />
  <Challenge goals={['讓 a 是 b 的兩倍']}>不准量，用眼睛。</Challenge>
</MathLayout>

<script>
  import { createPaper, num, quiz, reveal, type Pt } from '@/lib/math/paper';

  const R = 3;
  const [L, D]: Pt[] = [[-R, 0], [R, 0]];
  const long = (p: Pt, q: Pt) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const at = (t: number): Pt => [Math.cos(t) * R, Math.sin(t) * R];
  const test = quiz();

  const paper = createPaper('#stage', {
    grid: 'square',
    view: { x: [-3.6, 3.6], y: [-0.7, 3.6] },
    label: '一個半圓，直徑兩端連到圓弧上的紅點，形成一個三角形',
    draw(p) {
      p.circle([0, 0], R, { pen: 'pencil', from: 0, to: Math.PI });
      p.line(L, D, { part: 'c', width: 4 });
      p.line(L, tip.at, { part: 'a' });
      p.line(D, tip.at, { part: 'b' });
      p.angle(tip.at, L, D, { pen: 'red', r: 22 });
      p.text(num(long(L, tip.at), 1), [(L[0] + tip.at[0]) / 2, tip.at[1] / 2], { part: 'a', dx: -14, dy: -16, align: 'right' });
      p.text(num(long(D, tip.at), 1), [(D[0] + tip.at[0]) / 2, tip.at[1] / 2], { part: 'b', dx: 14, dy: -16 });
      p.dot(tip.at, { pen: 'red', r: 6 });
    },
  });

  const tip = paper.grip({
    at: at(1.9),
    label: '圓弧上的紅點',
    // 卡在半圓上：手拉到哪，就取那個方向上的點
    lock: ([x, y]) => at(Math.min(Math.max(Math.atan2(Math.max(y, 0), x), 0.08), Math.PI - 0.08)),
    move: () => reveal('moved'),
    end: () => {
      const k = long(L, tip.at) / long(D, tip.at);
      if (Math.abs(k - 2) < 0.04) test.check(0);
      else test.say(k > 2 ? '太長了，往左一點' : '還不到兩倍，往右一點');
    },
  });

  // 沒人碰的時候自己走，一碰就停
  paper.attract((t) => tip.put(at(1.57 + 0.9 * Math.sin(t))));
</script>
```

標題、第幾課、上一課／下一課、得分欄、靜音鈕、分享圖、留言、相關文章，MathLayout 會依網址從 `works.ts` 產生，不用自己放。沒有 `<Challenge>` 的課不會印得分欄；補了題目之後，把它從 `pages/math/index.astro` 的 `fractals` 排除名單移走，封面才會算進甲上。

**先在別的網址試做**：`works.ts` 裡查不到那個網址，建置會停下來說不知道印章要記給誰。在 `<MathLayout workId="linalg-svd" …>` 和 `<Challenge workId="linalg-svd" …>` **兩邊都**寫上同一件作品的 id 就好；搬到正式網址後拿掉。

## 版面

- 桌機：圖鋪滿整個第一屏而且黏在頂欄下面，紙邊的筆記往上捲。手機直拿：標題 → 圖（56svh，最矮 400px，黏在頂端）→ 筆記。手機橫拿（寬 860、高 480 以下）：圖在左 61%、筆記在右 39%，兩邊一起看得到。
- 圖有多高只看 `--stage-h`，矮的筆電、橫拿都算好了，頁面不用自己寫 media query。內容真的縮不進去的課才自己給高一點的 `--stage-h`，圖會先捲到底才黏住。JS 要知道現在是不是直拿：`getComputedStyle(sheet).display === 'flex'`。
- 標題、問句在不該斷的地方斷了（「微積分基／本定理」）：在可以斷的地方寫 `|`，`heading="微積分|基本定理"`、`<Sheet title="多疊幾枝，|角就會變直嗎？">`、`ask` 也行。一行放得下的不用管。
- `margin="left"`（預設）、`"right"`、`"below"`（圖要很寬的課，筆記改成下面並排）。相鄰兩課盡量不要一樣。
- 圖會自動避開紙邊，`view` 是「一定要看得到的範圍」，不是整張紙的範圍；格子和曲線會鋪滿整張。手機要看不同的範圍就給函式：`view: ({ w }) => (w < 600 ? A : B)`；四邊要再多留幾 px 是 `pad`，一樣可以給函式。數字要靠著紙邊寫，被蓋掉多寬看 `p.covered`（右）、`p.coveredLeft`（左）。
- 紙有三種：線代 `grid: 'square'`、機率 `'dots'`、微積分 `'plain'`（不印格子）。
- 有第二幕（「那平移呢？」）：`<Sheet slot="more" id="act2" margin="right" title="…">`，再 `createPaper('#act2', …)`。
- 大段文字：`<section slot="more" class="prose">`。能不寫就不寫。
- 疊在圖上的按鈕：`<div slot="stage" class="stage-tools"><button class="math-btn">…</button></div>`。它在圖的右下角；`margin="right"` 的課會自己換到左下，免得被紙邊蓋住，抓點和字不要放在那一角。要在畫布上用別的東西（Three.js、影片），直接放進 `slot="stage"`。

## 零件

| 要做的事 | 用什麼 |
| --- | --- |
| 畫（全部用數學座標，y 向上） | `draw(p)` 裡的 `p`，每一個怎麼寫見下面「畫」那張表 |
| 直接用 px 畫 | `p.ink(points)`、`p.fillPx(points, 色)`；換算 `p.px([x, y])`、`p.inv([sx, sy])` |
| 可以拖的點 | `paper.grip({ at, label, lock, move, end, part })`。`tip.at` 讀位置，`tip.put()` 移過去，`tip.show(false)` 藏起來，`tip.held` 手是不是還在上面（拖著，或方向鍵移過還沒離開）。按在旁邊 40px 內也抓得到；挨在一起的抓點，拿到的是離手最近的那一個 |
| 方向鍵 | 一次走 `step`（數學單位）。一次一個圓、順著圓轉這種給函式：`step: ([dx, dy], big, grip) => 要去的點`，自己處理完了就不用回傳；給了函式，Home、End 也會進來 |
| 吸到好位置 | `lock: (at, by) => …`，`by` 是 `'drag'`、`'key'` 或 `'put'`。吸力只給 `'drag'`，方向鍵才走得出去 |
| 點圖是在做動作，不是看公式 | `createPaper` 給 `pins: () => false`，點到線就不會把公式釘亮 |
| 動畫 | `paper.tween(600, (k) => …)` 走一次；`paper.play((dt, t) => …)` 一直跑，回傳 `false` 停 |
| 自己先演 | `paper.attract((t) => …)`，一碰就停；滑鼠靠近抓點、或鍵盤停在抓點上會先定住，點不會躲開手。自己做的按鈕、手繪也算碰，要叫 `paper.touch()` |
| 改了狀態 | `paper.redraw()`；改看的範圍 `paper.look(view)` |
| 筆記 | `<Note id hint>` ＋ `reveal('id')`。`hint` 寫的是**要做什麼它才會出現**。`onReveal('id', fn)` 可以接下一段 |
| 挑戰 | `<Challenge goals={[…]}>` ＋ `quiz()` 的 `check(i)`、`say('紅筆寫的話')`、`pass()`、`reset()`。全部打勾會自己蓋章、出聲、存檔。紅筆的話什麼時候消失見下面「紅筆」 |
| 甲上的位置 | 大章蓋在 `<Challenge>` 那張 Sheet 的圖上，2.6 秒後、或手再碰到圖就淡掉。壓到東西就在那張圖上寫 `--stamp-top`／`right`／`bottom`／`left`／`size`；要看當下哪裡空著，用 `test.stampAt([x, y], scale)`。換題要馬上收掉用 `test.lift()` |
| 聲音 | `sfx.tap snap scratch tick flip`；抓點、打勾、蓋章已經有聲音。要別的用 `@/lib/kit` 的 `sound` |
| 句子裡的數學 | ``<Tex t={String.raw`\p{m}{f'(x)}`} />`` |

### 紅筆

照範例寫「做到就 `check`，沒做到就 `say`」就對了，不用自己判斷過關了沒：

- `check(i)` 會擦掉紅筆的話，已經打勾的題目再做到一次也會擦。同一次動作要打勾又要講另一題，**先 `check` 再 `say`**。
- 蓋了甲上之後 `say` 不會再寫字，過關的人可以繼續亂玩；`reset()` 之後才恢復。過關後想說的話用 `<Note>` ＋ `reveal('id')`。
- 看過題目以後，紅筆那一行不在畫面裡時，骨架會在圖旁邊再寫一次，5 秒後擦掉。課自己已經把話寫在圖上的，用 `quiz({ echo: false })`。要整塊題目捲過來給人看（出題、講評），叫 `showQuiz(stage)`。
- `check` 放在 `end`、`move` 或按鈕裡。不要在 `play` 裡每一幀都叫，不然 `say` 剛寫上去就被擦掉。

### 畫

`o` 是選項物件，全部可以不給。

| 畫法 | 這個畫法自己的選項 |
| --- | --- |
| `p.line(a, b, o)` | |
| `p.arrow(a, b, o)`，尖端剛好在 `b` | `head` 箭頭多長，px |
| `p.curve(x => …, o)`，或給一串點 | `from`、`to` 從哪個 x 畫到哪個 x；不給就畫滿整張紙 |
| `p.circle(圓心, 半徑, o)`，半徑給 `[rx, ry]` 是橢圓 | `from`、`to` 弧度，只畫一段弧；`fill` |
| `p.poly([點, 點, …], o)` | `fill`；`close: false` 不接回起點；`stroke: false` 不描邊 |
| `p.area(x => …, 從, 到, o)`，曲線到 x 軸之間塗色 | `fill`，不給就用 `pen` 的顏色 |
| `p.dot(點, o)` | `r` 半徑，px |
| `p.text('字', 點, o)` | `size` px（預設 22）、`dx` `dy` 再挪幾 px（往下是正的）、`align` `'left'`（預設）`'center'` `'right'`、`rotate` 弧度、`halo: false` 不要紙色的外圈 |
| `p.angle(頂點, a, b, o)`，兩邊指向 a 和 b；剛好 90 度會畫直角記號 | `r` 弧的半徑，px |
| `p.axes({ numbers, x, y })` | `numbers` 刻度間距（數學單位），不給就不寫數字；`x`、`y` 軸的名字 |

`line arrow curve circle poly angle` 還能給下面這些；`dot`、`area` 不吃 `width` 和 `dash`，`text` 只吃 `pen part color alpha`：

| 選項 | 寫什麼 | 例 |
| --- | --- | --- |
| `pen` | 用哪枝筆，見下面「筆」 | `pen: 'red'` |
| `part` | 和公式裡同名的項一起亮 | `part: 'a'` |
| `width` | 粗細 px，不給用那枝筆的 | `width: 4` |
| `color` | 色碼，蓋過 `pen` 的顏色；平常用 `pen` 就好 | `color: '#7f9cc4'` |
| `dash` | 虛線，`[畫幾 px, 空幾 px]`，不是 `true` | `dash: [8, 6]` |
| `alpha` | 0～1 | `alpha: 0.4` |
| `seed` | 手抖的樣子，一個整數；見「容易踩到的」 | `seed: 3` |

`fill` 寫**筆名或色碼字串**：`fill: 'red'` 是紅筆的紅，`fill: '#ffc61a'` 也可以。它是色鉛筆塗的，底下的格線看得見；`fill: true` 不行。

**part 連動**：圖上 `{ part: 'a' }`、公式 `\p{a}{…}`、句子 `<b data-part="a">這條</b>`，三邊同名就會一起亮，不用接線。
抓點給 `part`，拖著的時候也會亮。要由程式指給人看：`light('a')`、`pin('a')`。

## 筆

`pen: 'ink' | 'red' | 'green' | 'pencil' | 'print'`。意思固定：

- **ink** 藍墨水：課本的內容、使用者寫的東西。
- **red** 紅筆：老師。答案、誤差、「看這裡」。
- **pencil** 鉛筆：草稿、輔助線、還沒確定的。
- **green** 線代的 î（紅是 ĵ，和 3Blue1Brown 一樣）。其他地方少用。
- **print** 印上去的，不抖：刻度、框、標準答案。
- **黃色只有一個意思：可以抓，或現在說的就是它。** 不要拿來裝飾。

線看起來歪，但最多只偏 0.8 px，而且兩端一定剛好在你給的座標上；塗色（`fill`、`area`）的筆畫固定在紙上，形狀移動時不會跟著滑。

## 容易踩到的

- **公式一律寫 ``tex={String.raw`…`}``**，不要用雙引號：Astro 會把 `\frac`、`\times`、`\begin`、`\nabla` 的反斜線當成跳脫字元吃掉（寫錯建置會停下來告訴你是哪一個）。
- **一筆會跳動、閃爍**：這一筆的 `seed` 每一幀不一樣。沒給 `part` 的筆畫照「第幾筆」編號，所以中間有時畫、有時不畫的東西，後面的都會跟著變。給它固定的 `seed`（或 `part`）。
- **`draw` 裡不要改狀態**，只畫。`move`、`tween`、`play` 裡改。
- 第一次 `draw` 是下一幀才叫，所以裡面可以用 `createPaper` 後面才宣告的 `tip`；中間不要放 `await`。抓點的 `say` 也是。
- **`lock` 不一樣，建立抓點的當下就會跑一次**：那時候這個抓點還不存在。`lock`、`say` 裡要用傳進來的 `at`，不要用這個抓點自己的變數；`lock` 要看別的抓點，那個抓點得先宣告。
- 函數有斷點（1/x、tan）不用自己處理，`curve` 會斷開。
- **會自己動的點（回彈、跟著別人走）要讓開手**：動之前先看 `if (tip.held) return;`。不然使用者按方向鍵，第一下就被拉回去。
- 方向鍵一次走 `step`（預設 0.1），按住 Shift 十倍。`say: (at) => '斜率 2'` 決定報讀軟體唸什麼。
- 手機的紙只有 56svh 高，小於 15px 的字不要寫在圖上。
- **黃底墊在畫布底下**：圖上蓋了不透明的東西（紙、塗滿的色塊），抓點的黃色就看不到。把那一頁的 `.paper-blob` 藏起來，黃點自己畫在最上面。
- **公式亮起來的黃是疊上去的**（multiply），疊在有顏色的色塊上會變深綠。色塊要自己看 `p.lit`，整塊換成黃的。
- `paper.tween` 在減少動態時直接跳到最後一格，「出現一下再消失」的東西會完全看不到，要留在最後一格裡，或另外寫。
- 拖到一半換了狀態（考完、重來），`move` 還是會一直叫：結束後的 `move` 不要再觸發開始，重來一律放在 `start`。
- 兩個以上抓點、又在離開時收尾的：瀏覽器是新的先 `pointerdown`，舊的才 `blur`。收尾前先確認放手的是正在帶的那一個，不然換手的第一下沒反應。
- 每一則有 id 的 `<Note>` 都要有程式叫 `reveal('id')`，漏了畫面看不出來。`notes.test.ts` 掃全部的課，會擋。
- **頁面要蓋掉骨架的樣式，選擇器多寫一層**（`body.math .sheet …`），有 CSS 變數就用變數。正式版裡 `math.css` 常排在頁面自己的 CSS 後面，同樣權重會輸，dev 看不出來，要 build 完用 preview 看。`MathLayout.astro` 的 import 順序也不要動：排到 `math.css` 前面，每一課的先後會一起翻過來。
- 手機上疊在圖上緣的東西要讓開右上角 44px 的靜音鈕。只留 padding 不夠，元素本身還是會蓋住它。
- 規則與公式寫成純函式放在 `src/lib/math/<課>/`，旁邊放測試；頁面裡只留接線。

## 其他檔案

- `lib/math/figures/`：目錄和翻頁列的小圖，一件一格，key 是 works.ts 的 id。課做完覺得小圖不像這一課，就改那一格。
- `lib/math/covers/`：四張封面的玩具。封面不走 MathLayout，靜音鈕要自己放 `<Mute />`。頁面裡只寫它的位置；底色和圖示的顏色是一對，在 `math.css` 用 `--mute-bg`、`--mute-ink` 一起設，只改一個就會看不見。
- `NameLabel.astro`：封面姓名條（localStorage `wemee:math:cover`）。`StampCount.astro`：「蓋了 3 個甲上」。
- 印章存在 localStorage `wemee:math:stamps`，格式 `{ 作品 id: 'YYYY-MM-DD' }`。
