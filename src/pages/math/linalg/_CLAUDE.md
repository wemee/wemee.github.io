# 線性代數專區：交接

六課：矩陣變換 `transform`、矩陣組合 `composition`、投影 `projection`、換基底 `change-of-basis`、特徵向量 `eigen`、奇異值分解 `svd`。

- 課程頁用 `src/layouts/MathLayout.astro` 和 `src/components/math/` 的零件，怎麼寫、會踩到什麼都在那裡的 README.md，這裡只記這一區自己的事。
- 課的順序、名稱、介紹看 `src/data/works.ts` 的 `series: 'linalg'`。**加一課**：開一頁、在 works.ts 加一筆（`order` 接下去）、在 `src/lib/math/figures/` 加一格同名的小圖。首頁目錄、上一課／下一課、搜尋會自己長出來，漏了哪一樣測試會擋。
- 程式都在 `src/lib/math/linalg/lessons/`，一課分三塊：規則（純函式，有測試）、畫法（只畫，不碰 DOM）、接線。改規則先看測試，筆記裡寫的數字大多有測試守著。
- 首頁（`index.astro`）是作業簿封面：整本簿子掛在 î、ĵ 兩枝箭頭上，拉了就歪（`src/lib/math/covers/warp.ts`、`warpMount.ts`）。簿子只能待在 `warpMount.ts` 的 `WIDE`／`SLIM` 範圍裡（`keepIn`）：左邊有字、手機上面有問句，不擋的話翻面時會整塊蓋過去。
- î 是綠的、ĵ 是紅的，和 3Blue1Brown 一樣。向量是直的一行，`AB` 是先 B 再 A。
- `/math/dot-product/`（向量內積：口味地圖加三角板）是獨立作品，不在這六課裡，程式在 `src/lib/math/dot/`。

## 矩陣變換、矩陣組合

- `mat.ts`：2×2 矩陣，**存的是兩欄** `[î 去哪裡, ĵ 去哪裡]`。`after(a, b)` 是先 b 再 a，也就是 `AB`。
- 矩陣變換第一幕（一張釘住的紙）：`transform.ts` 吸格子與三題的判斷、`transformDraw.ts` 畫、`transformMount.ts` 接線。
- 矩陣變換第二幕（平移是高度 1 的那張紙被推歪）：`lift.ts` 的 3×3 與相機、`liftDraw.ts`、`liftMount.ts`。頁面最後的 4×4 只有公式和文字，沒有另外的圖。
- 矩陣組合（印章）：`composition.ts` 三顆印章、黏起來、三題；`giraffe.ts`、`stampDraw.ts` 畫；`compositionMount.ts` 接線。
- 組合的版面在 `stampLayout.ts`（純計算）：紙又寬又高時章排在下面；手機、或圖矮於 600px 時章在右邊站一排，長頸鹿才佔得到半個圖寬。CSS 用 `#stage.side` 跟著換按鈕的位置，兩邊要一起改。黏超過三顆只刻「黏 n」，全名用 `spell()`。
- 變換的步數標籤用 `labels.ts` 挑位置：給候選點和要閃的東西，不壓線、不出紙。圖上要新增會撞到的東西，加進 `drawDesk` 給 `drawWalk` 的清單。
- 出題、老師講評時叫骨架的 `showQuiz(stage)`，三題或評語在畫面外就捲過去，所以這兩課的 `quiz()` 都給 `echo: false`。
- `lessons.test.ts` 算數值，`mounts.test.ts` 在 jsdom 裡真的按印章、推箭頭。

兩個會踩到的地方：紙是不透明的，會蓋掉 `paper.ts` 墊在底下的黃色抓點，所以 `drawDesk`／`drawLift` 自己再畫一次；章的陣列一律先蓋的在前面，畫面上那排印和算式一樣是先蓋的在最右邊、貼著長頸鹿，要反過來的只有 `sealRow()` 和 `spell()` 的名字。

## 投影、換基底

- **投影第一幕**（尺、圖釘、橡皮筋）：`projection*.ts`。橡皮筋是自然長度 0 的彈簧，`slide()` 真的在算，停下來的地方就是投影，沒有另外把答案擺上去。三角板停穩了才滑過來。
- **投影第二幕**（十三個點和一枝鉛筆）：`projectionFit*.ts`。`swing()` 是十三條只能直直拉的橡皮筋；封閉解 `best()` 只用來判斷停了沒、畫刻度。擦到剩三個點之後，三個高度 (1, 5, 3) 變成空間裡的一個點，影子是 (2, 3, 4)，總帳剛好 6。換 `THREE` 的數字，旁邊的筆記不用改，但最好還是整數。
- **第二幕右邊那張平面放哪、字寫哪**：`projectionSpace.ts`。三個點都拖得動，懸空的點會跑到平面下面、影子會跑到紙邊外，所以什麼都不要照開場的 (1, 5, 3) 寫死：`frame()` 讓整張圖挪位置、縮小到放得下，`edgesNow()` 讓平面跟著影子長大，`spaceWords()` 給兩組座標和 ①②③ 挑位置。在平面底下的東西由 `drawSpace` 的 `things(-1)` 畫，被紙蓋住的部分隔著紙變淡。
- **換基底**（紙條上的糖）：`basis*.ts`。`Basis` 的 b1、b2 都用**你的格子**寫；`toMine` 是 B，`toHers` 是 B⁻¹，箭頭快要平行時回 `null`（她說不出來）。示範和真的玩走同一套 `phase`，示範只是自己呼叫 `poke()`。題目在 `SLIPS`、`ASK`、`TELL`、`ROW`，改了要跑 `basis.test.ts`：它會檢查糖、轉彎的地方、撲空的地方在手機上都還在紙內。
- **換基底的字寫在哪**：`basisLabels.ts`。洞、手指、紅圈圈、糖的位置每次都不一樣，所以紙上的字不要自己寫死偏移，一律從 `saySpot`（老師的話）、`tagSpot`（你說／她說）、`countSpots`（她數的步數）、`nameAt`（b₁、b₂）拿位置，它會避開已經被佔掉的地方。紙上多畫了什麼大東西，就在 `taken()` 加一塊。`basisLabels.test.ts` 把四種螢幕、每張紙條、每個格子點都掃一遍。
- 兩課挑位置的規則是同一套，在 `spots.ts`（先列出被佔掉的地方，再從候選裡挑最不擠的）。平常的 test 只挑幾種擺法，動到這些檔案請多跑一次 `SIM=1 npx vitest run src/lib/math/linalg`，會把每一種擺法走完。
- `basisMount.test.ts` 在 jsdom 裡只用鍵盤把整課玩完。

會踩到的地方：描圖紙不透明，會蓋掉 `paper.ts` 墊在底下的黃色抓點，所以 `drawBoard` 用 `grabs` 自己再畫一次；鍵盤移動抓點沒有「放手」這件事，投影那兩幕停 0.7 秒就當作放手；黃色只給「可以搬的點」，投影第二幕轉平面的把手畫成弧形雙箭頭（`drawHandle`），黃底用頁面裡的 `.turner` 關掉；點紙是戳洞，不是要看那條線，所以換基底給了 `pins: () => !poking()`；`grip` 的 `lock` 建立當下就會叫一次，不能用到後面才宣告的東西。

## 特徵向量、奇異值分解

- 特徵向量第一幕（四個鬧鐘）：`eigen.ts` 的 `CLOCKS` 是四個矩陣，吸住、掃過、找完了的判斷也在裡面；`eigenDraw.ts` 畫，`eigenSound.ts` 出聲，`eigenMount.ts` 接線。**換矩陣要一起改筆記**，頁面上的 ×3、243 比 1、複數解都是照這四個寫的，`eigen.test.ts` 會擋。
- 特徵向量第二幕（一牆鐘追紅針，就是 power iteration）：`eigenWall.ts`。牆上固定有一個鐘站在 ×1 那條線上，`chase()` 特別處理它，不然會被小數誤差推走。沒人碰的時候只借一個鐘示範（黃底那個），演完撥回去；整面牆要留給使用者自己按，「追了幾次」也不算示範的。
- 奇異值分解第一幕（格子布疊出照片）：`svd.ts` 是 one-sided Jacobi，不經過 AᵀA；`svdDraw.ts` 的 `plan()` 排版面、`hang()` 排曬衣繩；`svdMount.ts` 接線。題庫五張在 `svdPics/`，96×96 灰階。夾子會拉到右邊那欄底下，那一欄加東西要先過 `CLIP_UP`，`svdLayout.test.ts` 從小手機到大螢幕都排一遍。手機橫拿（又寬又矮）走 `beside()`：圖吃滿高度，布、繩子、按鈕都在右半邊。紙上是哪張圖看 `title`，它只在 `show()` 裡和圖一起換；沒載到就是 `null`。格子紙上從黑格開始的一筆，碰到白格是接著塗，整筆都在黑格上放手才擦。使用者選的照片只在瀏覽器裡縮小，不上傳。
- 奇異值分解第二幕（方鐘：轉、拉、再轉）：`svdTurn.ts`，三步的矩陣是 `svd.ts` 的 `walk()`。直角會吸住針，停在上面（`STAY`）才算找到，掃過去不算。軌道上圓球和字的距離在 `railSize()`，圓球按住會變大，改大小要一起算。
- 鬧鐘的甲上蓋在哪，由 `passStamp.ts` 的 `stampSpot()` 找空地，再交給 `test.stampAt()`；換鐘的長相要順便改 `BODY`。照片那課換圖時叫 `test.lift()`。
- `eigenSvdMounts.test.ts` 在 jsdom 裡真的轉鐘、畫格子、蓋章。

圖是不透明的，會蓋掉 `paper.ts` 墊在底下的黃色抓點，所以頁面把 `.paper-blob` 藏起來，黃點自己畫。
