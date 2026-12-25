# 質數路

一條從 1 開始的夜路，一步一個數，踩到質數亮一盞燈。規劃、待辦、出處在 repo 外：`~/Documents/workspace/wemee-primes-draft/`（`TODO.md`、`RESEARCH.md`，先看各區的「更正」）。

| 網址 | 內容 | 程式 |
|---|---|---|
| `/math/primes/` | 路，加上七種玩法 `#walk` `#switches` `#fold` `#ruler` `#color` `#jump` `#coil`（後三種的程式在 `color/` `jump/` `coil/`） | `road.ts` 接線，每種玩法一個 `make(stage, panel)`，面板在 `components/math/primes/` |
| `/math/primes/11/` | 抓錯字 | `isbn/` |
| `/math/primes/53/` | 洗牌洗回原樣 | `shuffle/` |
| `/math/primes/7393/` | 數字蛇與密碼鎖 | `snake/` |
| `/math/primes/91/` | 敲敲看 | `knock/` |
| `/math/primes/65537/` | 爛鎖展，四個展間 | `locks/` |
| `/math/primes/17/` | 費馬的騙局 | `fermat/` |
| `/math/primes/127/` | 領號碼牌 | `ticket/` |
| `/math/primes/181/` | 把你的圖變成質數 | `portrait/` |
| `/math/primes/561/` | 法庭 | `court/` |
| `/math/primes/unsolved/` | 懸案告示牌 | `unsolved/` |

- **加一種玩法**：`play.ts` 的 `PLAYS` 加一筆、`road.ts` 的 `MAKERS` 加一行、`index.astro` 放面板。`walk.ts` 是最完整的範例。
- **加一扇門**：`doors.ts`（最多 12 扇）和 `houses.ts` 的房子。
- 門裡面的一個展間（滿版畫布＋貼在下面的 `.foot`）用 `room.ts` 的 `openRoom`。
- 質數檢驗：要答案用 `../numbers/prime.ts` 的 `isPrime`；要一步一步演給人看用 `../numbers/checks.ts`（費馬檢驗、Miller–Rabin、Lucas–Lehmer）。
- 燈、小人、路面一律用 `night.ts` 畫；顏色改了要一起改 `styles/themes/primes.css`。
- 猜想「解開了沒」和會被刷新的紀錄只寫在 `src/data/unsolved.ts`，附查證日期和出處。
- 用字：奇數、偶數（不寫單數、雙數）；算式半形加空格 `3 + 97`。
- 網址參數：`?at=91` 站在某個數上；91 那頁 `?from=6` 從第 7 顆開始；`?debug` 把現在的玩法掛在 `window.__work.play`。
- 密語整封都在網址 `#m=` 後面。`65537.astro` 最上面那段 script 要搶在統計程式之前跑，不要搬走。
- 作品登錄在 `works.ts`：`primes` 是專區，十扇門是它的 series。封面是真的畫面截下來的，改了長相就重截 `public/works/primes*`（1200×750 的 webp、1200×630 的 `-og.jpg`）。
- 數學目錄的十一格小圖在 `lib/math/figures/primes.ts`。
