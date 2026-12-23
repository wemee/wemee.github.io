# 貪吃蛇

頁面在 `src/pages/game/snake/index.astro`，只負責版面；其他都在這個資料夾。

| 檔案 | 做什麼 |
|---|---|
| `board.ts` | 規則。和訓練模型用的 `../SnakeGameCore.ts` 逐步相同（測試守著），另外會記下每一步，才能倒帶 |
| `pilot.ts` | 養蛇的電腦：蛇身永遠壓在一條走遍全盤的迴路上，一邊走一邊改迴路抄近路 |
| `lifeline.ts` | 死了要倒帶到哪一步：真的站回去問過、照著走一定不會死才算數；同一個洞掉兩次就倒遠一點 |
| `eyes.ts` | 練出來的模型，以及把它收到的 28 個數字畫出來 |
| `play.ts` | 誰在開、時間怎麼走、說什麼話、換手與倒帶 |
| `floor.ts` `body.ts` `fruit.ts` `keepsake.ts` `figures.ts` | 畫地板、蛇、水果、填滿後的花磚、下面的說明圖。都是純函式 |
| `tunes.ts` | 聲音，全部現場合成 |

頭不是另外貼上去的一塊：後半段就是身體鼓出來的一段（`radiusAt`），跟著身體彎；只有眼睛前面是硬的。要改臉的形狀改 `headEdge`，最寬的地方要留在硬的那一段，不然急彎時內側會折出角。

不能動的：`../SnakeGameCore.ts`、`../SnakeAI.ts` 的輸入格式、`public/models/snake/` 是一組的。盤面固定 10×10，每走一步只能問模型一次。

網址加 `?debug`，`window.__work` 可以快轉：`grow(96)` 直接養到 96 節、`handBack()` 換手、`loop.step(60)` 走一秒。

## 招牌字

`src/components/games/snake/sign.woff2` 是 WDXL Lubrifont TC（OFL 授權，授權檔在旁邊），只留頁面用到的字。改了大字的文案，缺字會變成系統字體，要重做一份：

```bash
# 字型檔從 https://fonts.google.com/specimen/WDXL+Lubrifont+TC 下載
cat src/lib/games/snake/play.ts src/pages/game/snake/index.astro > /tmp/snake-text.txt
uvx --with brotli --from fonttools pyftsubset WDXLLubrifontTC-Regular.ttf \
  --text-file=/tmp/snake-text.txt --flavor=woff2 --output-file=src/components/games/snake/sign.woff2
```

## 測試

- `snake.test.ts`（`npm run test`）：規則一致、幾局填滿、倒帶點有路、蛇身連續、頭和脖子接得起來、存檔。
- `snake.sim.test.ts`（`npm run test:sim`）：200 局全部填滿、接手殘局的成功率、倒帶幾百次都有路、「沒救了」不會說錯、模型程度沒變。
- `testkit.ts`：兩支測試共用的「一般人」，會追水果追到死。
