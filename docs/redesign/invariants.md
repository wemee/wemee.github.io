# 翻新時不能弄壞的契約

- 對照版本：`/Users/isaac/Documents/workspace/.wemee-redesign/baseline`（唯讀）。下面的 `檔案:行號` 都相對這個目錄，是翻新前的位置。
- 已經翻新的部分改寫成現在的程式碼，路徑相對 repo 根目錄，不寫行號：全站外殼、數獨、下樓梯、打磚塊、推演、俄羅斯方塊、迷宮、部落格。其他作品翻新後，請把自己那幾行改對。
- 每段可以單獨看。先看「速查」找到自己的段落。
- 標「實測」的是跑過實際程式碼、build 產物或正式站得到的；標「讀碼」的只看過原始碼。
- 附件在 `/Users/isaac/Documents/workspace/.wemee-redesign/briefs/invariants-tools/`：`bench.ts`（AI 基準分數）。AI 模型契約測試已經放進 repo：`src/lib/ai/aiContract.test.ts`。

## 速查

| 你在做 | 必看 |
|---|---|
| 外殼 SiteShell | 3、4、5、6、9 |
| 遊戲 | 1、2、3、6（按鍵衝突）、8 |
| 工具 | 1、2（手寫辨識）、7 |
| 數學、物理、電波 | 3、7（KaTeX）、8、9 |
| 程式實驗室、部落格 | 3、4、9 |
| 首頁 | 4（WebSite JSON-LD）、5（有真留言）、6（按鍵衝突） |

最容易踩到的十件事：

1. 不可呼叫 `localStorage.clear()`，也不要用 `office-` 開頭的 key：同網域的 office-smash 也存在這裡。
2. 貪吃蛇換規則時另開新的 Core 檔，舊 Core 和模型綁在一起。下樓梯已經這樣分開了（2.2）。
3. 手寫辨識的畫布底色，紅色通道必須是 0。換成白紙底，辨識會壞。
4. 留言 key 是「帶尾斜線的網址」，搬網址等於留言消失。
5. 沒走 SiteShell 的頁沒有 `data-pagefind-body`，搜不到，而且不會有錯誤訊息。
6. WebSite JSON-LD 只能放首頁，品牌詞三處要一致。
7. 作品頁必須是 `src/pages/` 底下的靜態檔，改成動態路由或放進 `public/` 會讓 prebuild 失敗。
8. 部落格內文直接用了 `--color-base-*`、`--color-accent-*` 和 `.mesh-*`，現在由 `src/styles/themes/read.css` 提供，不要刪。
9. `scripts/physics-check` 與 `scripts/rf-check` 都只用匯出的函式，改名或改參數順序要兩邊一起改。
10. `global.css` 後半是未分層規則，永遠贏過 Tailwind utilities。拿掉後，還沒翻新的舊頁間距會變。

---

## 1. 瀏覽器儲存

規則：key 和格式照舊。要改格式就寫遷移，並用下面的範例 JSON 測試。新增欄位一律當選填。

### 1.1 使用者的資料（弄壞就是弄丟）

#### 記事本：IndexedDB `WemeeQuickMemo`

- 版本 1，object store `notes`，keyPath `id`，index `updatedAt`（非 unique）。設定與建 store 都在 `src/lib/notepad/shelf.ts`。新版多了兩個選填欄位 `pinned`、`creases`，舊資料沒有也能讀。
- 一筆的格式（型別 `:18-22`）：

```json
{ "id": "note_1766505600000", "content": "<div>買牛奶</div><div><img src=\"data:image/png;base64,iVBOR...\"></div>", "updatedAt": 1766505600000 }
```

- `content` 是 contentEditable 的 `innerHTML`，貼上的圖是 base64 `<img>`，所以單筆可能好幾 MB。換編輯器時必須能讀回任意 HTML，不能只取純文字。
- `id` 是 `'note_' + Date.now()`（`:165`）。清單用 `updatedAt` index 倒序。
- 行為：停止輸入 1 秒後存；內容沒變就不寫，否則 `updatedAt` 會動、排序會亂；第一次開啟的空白筆記不寫入。
- 要升 DB 版本，`onupgradeneeded` 必須保留既有 store，不可刪掉重建。

#### 待辦：localStorage `wemee_todos`

- 讀寫都在 `src/lib/todo/list.ts`。格式沒變。
- 另外三個 key：`wemee:todo`（kit 的 `createStore`，`{ marks, slips }`：手劃的筆跡和撕下來的紙）、`wemee:todo:draft`（還沒按 Enter 的字，裸字串）、`wemee_todos:broken`（讀不懂的舊內容原文備份，第二份起後面加時間）。
- 離線用的 service worker 在 `/tools/todo/sw.js`，scope 只有 `/tools/todo/`，快取名稱 `wemee-todo`。

```json
[{ "id": "1766505600000", "title": "買牛奶", "completed": false, "notes": "", "subItems": [{ "text": "低脂", "completed": true }] }]
```

- `id` 是 `Date.now().toString()`，新的在最前面。讀取時會驗證；讀不懂的先備份到 `wemee_todos:broken`，不可以直接覆寫成空陣列。

#### 停車紀錄：localStorage `wemee_parking_records`

- key 與讀寫在 `src/lib/parking/store.ts`；型別與 100 筆上限在 `src/lib/parking/geo.ts`。
- 新版多了選填欄位 `passing`（打開是為了找車，不算停車）、`rate`、`step`，`lat`／`lng`／`accuracy` 可以是 `null`。
- 另外的儲存：`wemee_parking_records_broken`（讀不懂的舊內容備份）、`wemee:parking:rate`（上次的費率）、`wemee:parking:auto`（用過一次，之後打開就記）、`wemee:parking:finding`（找車頁最後開著的時間）、`wemee:parking:tap`（上次點畫面的時間）。

```json
[{ "id": "3f0c6c1e-5a55-4d5c-9b0f-0a6c1f1f2b11", "lat": 25.033012, "lng": 121.565412, "accuracy": 12, "timestamp": 1766505600000, "label": "B2 A區" }]
```

- `lat`、`lng` 6 位小數；`accuracy` 是整數公尺；沒填備註時 `label` 是 `""`；新到舊排序。
- `id` 通常是 uuid，舊瀏覽器會是「毫秒-亂數」，不要假設格式。
- `parseRecords`（`geo.ts`）遇到缺欄位或型別不對的，會整筆丟掉。新增欄位若設成必填，舊紀錄會全部消失。

#### 皮克敏計時：localStorage `t3calc`

讀寫都在 `src/lib/pikmin/beds.ts`。

```json
[{ "title": "公園", "at": 1798086630000, "kind": 0, "t3": 52230 }, { "title": "", "at": null, "kind": 1, "t3": null }]
```

- 固定 12 筆（上例只列 2 筆），順序就是坑的編號。
- `at` 是冒菇的 epoch 毫秒，`kind` 是哪一種菇（0～11）。這兩欄是 2026-12 加的，舊資料沒有也要讀得到。
- `title`、`t3` 照舊版的意思繼續寫（`t3`＝當天午夜起算的秒數），舊頁面才讀得回去。
- `wemee:pikmin` 記操作提示看過沒；分享連結的地點在網址的 `#k=`。
- `public/tools/pikmin-t3/sw.js`（快取名 `wemee-pikmin`）的網址不能搬。

### 1.2 偏好與最高分

| key | 格式 | 位置 | 備註 |
|---|---|---|---|
| `wemee-notepad-keep-styles` | `"true"`／`"false"`，預設 true | `src/lib/notepad/desk.ts` | 使用者切換時才寫 |
| `wemee:notepad:last` | 上次停在哪張、哪個字 | `src/lib/notepad/` | |
| `wemee:notepad:draft:<id>` | 還沒寫進資料庫的草稿，寫完就刪 | `src/lib/notepad/` | |
| `wemee:comment-nick` | 純字串 | `src/components/comments/Comments.tsx:8,29,51` | 送出成功才寫 |
| `tetrisHighScore` | 整數字串 | 現在：`src/lib/games/tetris/records.ts` | 舊版最高分（AI 局也算在內），現在只讀不寫 |
| `tetrisMuted` | `"1"`／`"0"` | 現在：同上 | 只讀不寫。還沒有 `wemee:sound` 的人，照這個決定要不要靜音 |
| `stairsHighScore` | 整數字串 | 現在：`src/lib/games/stairs/page.ts` | 舊版分數，現在只讀不寫，另外顯示 |
| `artilleryBestStage` | 整數字串，最遠過到第幾關 | `src/pages/game/artillery.astro:276-277,325` | 過關才寫 |
| `wemee.tower-defense.bestWave` | 整數字串 | `src/lib/games/towerdefense/game.ts` | 舊紀錄，現在只讀不寫 |
| `wemee:tower-defense:best`、`wemee:tower-defense:recipes`、`wemee:tower-defense:learned` | 新版的最高波數、食譜、看過的提示 | `src/lib/games/towerdefense/game.ts` | |
| `wemee:qrcode` | `{ best: 0～1 }`（塗到多壞還讀得到的紀錄） | `src/lib/qrcode/` | |
| `wemee.tactics.bestDepth` | 整數字串 | 現在：`src/lib/games/tactics/program.ts` 的 `oldBest()` | 舊版打到第幾層，現在只讀不寫，拿來展示 |

如果新版計分或規則變了，用新 key 存新成績，舊 key 留著不動。

#### 翻新後新增的 key

標「版本」的用 `src/lib/kit/store.ts` 的 `createStore`，存成 `{"v":版本,"data":…}`。改格式要加版本號並寫 `migrate`，不然舊資料會被當成壞的（原文會備份到 `<key>:broken`）。

| key | 版本 | 內容 | 位置 |
|---|---|---|---|
| `wemee:sound` | — | `{"muted":false,"volume":0.8}`，全站共用 | `src/lib/kit/sound.ts` |
| `wemee:sudoku` | 1 | `{ current, games, results }`：寫到一半的留 30 局、寫完的留最近幾局、成績 400 筆。`/game/sudoku/` 和 `/sudoku/` 共用 | `src/lib/sudoku/game.ts` |
| `stairsDeepest` | — | 整數，最遠踩到第幾塊踏板 | `src/lib/games/stairs/page.ts` |
| `breakout` | 1 | `{ weeks, hours, words, trip }`：過完幾週、週末最多留幾小時、自己打的字各花幾秒（40 個）、這一週打到哪。`trip` 是後來加的，讀的時候一律過 `readTrip` | `src/lib/games/BreakoutGame.ts`、`breakout/week.ts` |
| `wemee:tactics` | 1 | `{ warm, daily, days, streak, lastWon, run, best }` | `src/lib/games/tactics/program.ts` |
| `wemee.tetris` | 1 | `{ difficulty, wins, losses, solo, learned }` | `src/lib/games/tetris/records.ts` |
| `wemee.tetris.soloBest` | — | 整數，一個人玩的最高分 | 同上 |
| `wemee:read` | — | `{ [文章 slug]: [讀到最遠的比例 0–1, 那一節的 id] }` | `src/lib/blog/progress.ts` |
| `wemee:read:code` | — | `"open"`：長程式碼不要收 | `src/lib/blog/reader.ts`、`src/layouts/ReadLayout.astro` |
| `wemee:lab:runs` | 1 | `{ n, at: { 課程 id: 編號 } }` | `src/lib/lab/live/runs.ts` |
| `wemee:rf:trek` | 1 | `{ done, pack }`：電波課走到哪、帶著什麼 | `src/lib/rf/map/trek.ts` |
| `wemee:id-photo` | 1 | `{ spec, paper, custom: { w, h }, measured }`：上次選的規格和相紙、自訂尺寸（公釐）、每種相紙印出來那把 10 公分的尺量到幾公釐。照片不存 | `src/components/tools/IDPhoto/booth.ts` |
| `wemee:digits` | 1 | `{ [數字]: { said, sure, ink, seen } }`：錯題本，每個數字騙到它說什麼、筆畫、它看到的 28×28 | `src/lib/digits/book.ts` |
| `wemee:tools:recent` | — | `{ [工具 id]: 毫秒 }` | `src/lib/tools/recent.ts` |

只活一下子的：sessionStorage `wemee:read:turn`（翻頁方向）、`wemee:tools:handoff`（交接檔案的鑰匙），以及 IndexedDB `wemee-tools-handoff`（交接的檔案，領到就刪，5 分鐘過期）。

### 1.3 沒有存任何東西的（讀碼）

- `/maze/`（只有靜音跟著全站的 `wemee:sound`）、snake（沒有最高分）、warfront、pachinko、collision、phaser-demo、oracle、image-lab、test-data。
- 沒有 `theme` key（部落格的深色跟著系統），自家程式沒有寫 cookie。
- `tetris-ai-2ply-hold-v1` 只是設定值：`src/lib/ai/core/Agent.ts` 的快取函式沒有人呼叫，實際不會寫進 localStorage。

### 1.4 同網域的鄰居

- `https://wemee.github.io/office-smash/`（另一個 repo）用 `office-keys`、`office-wheel`、`office-hands`、`office-play`、`office-hero`、`office-best-60`、`office-best-60-restock`。
- 「清除資料」功能只能刪自己的 key。

---

## 2. AI 模型

### 2.1 改規則前先看：哪些檔案要原封不動

| 遊戲 | 不可改的檔案 |
|---|---|
| 下樓梯 | `src/lib/games/StairsGameCore.ts`、`src/lib/games/core/GameCore.ts`、`src/lib/games/core/ScoringStrategy.ts`、`src/lib/ai/agents/StairsWeightsAgent.ts` 的輸入與網路、`src/lib/games/stairs/fixtures/old-version.json`、`public/models/stairs/model_weights.json`、`ml-training/stairs-rl/`、`package.json` 的 `build:rl-core` |
| 貪吃蛇 | `src/lib/games/SnakeGameCore.ts`、`src/lib/games/SnakeAI.ts`、`public/models/snake/snake_lidar_weights.json`、`ml-training/environments/`、`ml-training/snake-rl/` |
| 手寫辨識 | `public/models/mnist/model.json`、`public/models/mnist/group1-shard1of1.bin`、`src/lib/digits/ink.ts` 的前處理、`src/lib/digits/net.ts` 的推論、`ml-training/mnist/` |

- 想加新玩法：另開新 Core 檔，舊 Core 留給「看 AI 玩」模式。下樓梯就是這樣：玩家玩的規則是 `src/lib/games/stairs/StairwellCore.ts`，和模型無關，可以改。
- 只改畫面、動畫、音效、輸入方式，不碰 Core，是安全的。
- `src/lib/ai/aiContract.test.ts` 守著模型檔 SHA-256、下樓梯 60 步軌跡、貪吃蛇 28 維特徵；`src/lib/games/stairs/legacy.test.ts` 拿舊版跑出來的紀錄逐步比對舊規則與推論結果。

### 2.2 下樓梯（PPO）

舊規則與模型現在只用在兩個地方：`/game/stairs/#ai` 的四台監視器（`src/lib/games/stairs/monitors.ts`、`legacy.ts`），以及 `ml-training/stairs-rl/` 的訓練。

**載入**：`StairsWeightsAgent` 讀 `/models/stairs/model_weights.json`，用純 JS 推論，不需要 TF.js。

**網路**：54 → 64 tanh → 64 tanh → 3 softmax。權重 key 是 `weights.policy_layer1`、`policy_layer2`、`action_logits`，kernel 排列為 [輸入][輸出]。

**輸出**：取最大值，順序 `left`、`right`、`none`。

**輸入 54 維**（`StairsWeightsAgent.ts` 的 `observationToTensor`，必須和 `ml-training/stairs-rl/stairs_env.py:96-131` 一致）：

| 索引 | 內容 |
|---|---|
| 0 | 玩家 x / 400 |
| 1 | 玩家 y / 600 |
| 2 | vx / 10 |
| 3 | vy / 20 |
| 4 起，每階 5 維，共 10 階 | (階 x − 玩家 x)/400、(階 y − 玩家 y)/600、階寬/120、是否已碎 0/1、種類/3 |

- 只取 `階 y >= 玩家 y` 的階，由近到遠，不足 10 階補 0。
- 種類編號：normal 0、bounce 1、fragile 2、moving 3。

**綁定的規則常數**（`src/lib/games/StairsGameCore.ts`）：

| 項目 | 值 | 行號 |
|---|---|---|
| 畫布 | 400×600 | 112-136 |
| 重力、移動速度 | 0.3、5 | 112-136 |
| 階高、階距 | 12、70 | 112-136 |
| 捲動速度 | 起始 2，每 10 分 +0.5，上限 6 | 355-358 |
| 玩家起點、半徑 | (200, 300)、15 | 227-236 |
| 起始階 | 10 階，從 y=150 開始 | 238-242 |
| 階寬、階 x | 60–120、20 到 (畫布寬 − 60) | 250-253 |
| 特殊階 | 分數大於 10 才出現 | 245-248 |
| 放開按鍵 | vx × 0.8 | 267 |
| 彈跳階 | vy = −6 | 315 |
| 死亡 | y > 650 或 y < −20 | 363 |

**計分會改變物理**：捲動速度和特殊階都看分數。
- 前端用 `FrontendScoringStrategy`（`ScoringStrategy.ts:56-79`）：每 5 步 +1、踩新階 +1。
- 訓練用 `TrainingScoringStrategy`（`:90-112`）：踩階 +1、撞牆 −0.5，而且拿到 2 分就結束（`stairs_env.py:167-170`）。
- 所以模型幾乎只見過「捲動速度 2、全是普通階」的局面。

**訓練怎麼共用 Core**：`npm run build:rl-core` 把 `StairsGameCore.ts` 打包到 `ml-training/stairs-rl/dist/StairsGameCore.js`（gitignored），PyMiniRacer 在 `stairs_env.py:49-74` 讀 `StairsGameCore.StairsGameCore` 和 `globalThis.TrainingScoringStrategy`。因此 `StairsGameCore.ts:383-387`、`ScoringStrategy.ts:130-134` 的 globalThis 掛載看起來沒用，但不可刪。

**基準分數（實測，固定亂數，直接跑 Core，不經瀏覽器）**：

| 玩家 | 平均分數 | 局數 |
|---|---|---|
| 規則 AI（現在在 `src/lib/games/stairs/legacy.ts` 的 `createRules`） | 70.8（中位數 67，42–125） | 100 |
| 強化學習 AI | 42.0，約 201 步 | 200 |
| 隨機亂按 | 41–43 | 200 |
| 完全不按 | 約 34.5 | 200 |

- **現在的強化學習 AI 沒有比亂按好**，這是舊有狀況，不是翻新造成的。用模型部署當時（commit c641ca8）的舊規則跑也一樣：5.3 分對亂按 6.9 分。文案不要寫成「很會玩」。
- 驗收標準：`aiContract.test.ts` 通過，或重跑基準後平均仍在 42 上下。
- 重跑基準（約 12 秒，在任一 lane 的根目錄執行）：

```bash
./node_modules/.bin/esbuild ../briefs/invariants-tools/bench.ts --bundle --format=esm --platform=node --outfile=/tmp/ai-bench.mjs --alias:@=./src && node /tmp/ai-bench.mjs "$PWD"
```

**其他**
- 規則 AI 自己複製了一份常數（重力、速度、畫布大小），改舊 Core 時它不會跟著變。
- `ml-training/stairs-rl/deploy.py` 不加 `--skip-git` 會自動 git commit，不要隨手執行。

### 2.3 貪吃蛇（DQN）

**載入**：`src/lib/games/snake/eyes.ts`（`WEIGHTS_URL` 與 `Net`），用 `LidarExtractor` 加 `/models/snake/dark.bin`（2026-12-26 重練；1 月的 `snake_lidar_weights.json` 留著，文章講的是它）。純 JS 推論，不需要 TF.js。

**網路**：28 → 256 → 256 → 4，ReLU。key 是 `q_net.0/2/4.weight|bias`，weight 排列為 [輸出][輸入]（和下樓梯相反）。

**輸出**：取最大值，0 上、1 下、2 左、3 右。

**輸入 28 維**（`src/lib/games/SnakeAI.ts:142-272`）：

| 索引 | 內容 |
|---|---|
| 0–7 | 八方向到障礙的步數 / max(寬, 高)，順序：上、下、左、右、左上、右上、左下、右下 |
| 8–15 | 該方向的障礙是不是牆（1 牆、0 身體） |
| 16–23 | 該方向有沒有食物 |
| 24 | 蛇長 / (寬×高) |
| 25 | min(沒吃到食物的步數 / 500, 1) |
| 26、27 | (食物 x − 頭 x)/寬、(食物 y − 頭 y)/高 |

- 目前行進方向**不在**輸入裡。模型給出反方向時，靠 `SnakeGameCore.ts:112` 忽略。新 Core 若改成「反向就死」，AI 會壞。
- 有內部狀態：每個 tick 剛好呼叫一次 `predict`，新局要 `ai.reset()`（`eyes.ts` 的 `Net.reset()`）。在 render 裡多呼叫一次，飢餓值就會錯。

**綁定的規則**：10×10（`snake/board.ts` 的 `SIZE`）、起始長 3、置中、朝右、每次長 1 格、移到尾巴正要離開的那格不算撞（`SnakeGameCore.ts:180`）。

**訓練環境不是共用 Core**：`ml-training/environments/snake_env.py` 和 `wrappers.py` 是 Python 重寫的規則。CLAUDE.md 說的「單一來源」只對下樓梯成立；貪吃蛇改規則要兩邊一起改再重訓。

**基準（實測，每種 100 局）**：

| 地圖 | 平均蛇長 | 繞圈繞到停的局數 |
|---|---|---|
| 10×10 | 27.9（最長 41） | 0 |
| 12×12 | 30.7 | 0 |
| 12×8 | 24.7 | 4 |
| 15×15 | 28.6 | 33 |
| 20×20 | 8.0 | 95 |

- AI 模式的地圖不要超過 12×12。有一篇已經併掉的舊文說 32×32 也能用，和 20×20 的實測不符，不要再抄。
- `snake_weights.json`（11 維舊模型，`Compact11Extractor`）目前沒有頁面在用，平均蛇長 16.2。

### 2.4 手寫辨識（CNN）

**載入**：`src/lib/digits/net.ts` 自己讀 `/models/mnist/model.json` 和同資料夾的 `group1-shard1of1.bin`，自己算，不用 TF.js。答案和 TF.js 對過（`digits.test.ts` 的 fixtures），誤差要在 1e-5 內。

**輸入**：`[1, 28, 28, 1]`，值 0–1，**黑底白字**。輸出 10 個機率。

**前處理**（`src/lib/digits/ink.ts`）：
1. 畫布 280×280，筆寬 15，白色。
2. 只看紅色通道，大於 200 算墨水，找外框，外擴 20px，補成正方形。
3. 縮到 20×20，放在 28×28 的 (4, 4)。
4. 每格取紅色通道 / 255。

**底色限制（實測，合成數字 0、1、3、4、7）**：現在的底色 `#002b36` 紅色通道剛好是 0，所以沒事。

| 底色紅色通道換算值 | 結果 |
|---|---|
| 0、0.1 | 全對，信心 0.98 以上 |
| 0.5 | 7 會認成 2，信心大降 |
| 0.85 | 幾乎全部認成 0 |

想做成白紙黑字：畫面上那張隨意畫，另外用一張不顯示的黑底白字畫布餵模型。筆寬和畫布的比例（15/280）也要一起換算。

### 2.5 沒有模型檔的 AI

- 俄羅斯方塊：`src/lib/ai/agents/TetrisAgent.ts` 依賴 `src/lib/games/TetrisCore.ts` 的 `CELLS`、`HIDDEN`、`kindOf` 和 observation 型別。改旋轉或方塊定義要重新確認 AI（`src/lib/games/tetris/tetris.test.ts`）。
- 彈道對決：`src/lib/ai/agents/ArtilleryAgent.ts` 依賴 `ArtilleryCore.simulate` 和 `artillery/config`，有測試守著（見第 8 段）。
- 打磚塊：`src/lib/games/breakout/ai.ts`，用 `BreakoutCore` 自己把球飛完，再試九種接法。規則要維持確定性（同樣的輸入永遠同樣的結果），不然它會算錯。

---

## 3. 網址

翻新前有 216 條，清單在 `scripts/baseline-routes.txt`。每一條都要繼續存在，`npm run check:site` 會查。

### 3.1 分類

| 類別 | 數量 | 來源 |
|---|---|---|
| 部落格 | 42 | 41 篇＋列表；其中 10 篇後來併掉，舊網址是轉址頁 |
| 程式實驗室 | 99 | 80 課＋10 模組＋8 軌＋首頁 |
| 數學 | 28 | 26 頁＋2 個轉址 |
| 物理 | 16 | 含電波 7 頁、`/physics/nbody/`、`/physics/traffic/` |
| 遊戲 | 13 | |
| 工具 | 11 | 10 頁＋`/tools/memo/` 轉址 |
| 其他 | 7 | `/`、`/about/`、`/oracle/`、`/maze/`、`/sudoku/`、`/html-css-/`（轉址）、`/google42ba88b2771e78a2.html` |

### 3.2 轉址頁（長期保留）

| 舊 | 新 | 實作 |
|---|---|---|
| `/html-css-/` | `/blog/html-css-viewport-units/` | `src/pages/html-css-/index.astro`；iThome 文章外連到這裡 |
| `/tools/memo/` | `/tools/todo/` | `src/pages/tools/memo/index.astro` |
| `/math/nbody/` | `/physics/nbody/` | `astro.config.mjs` 的 `MOVED_TO_PHYSICS` |
| `/math/traffic/` | `/physics/traffic/` | 同上 |
| 併掉的 10 篇文章 `/blog/…/` | 承接的那一篇 | `src/lib/blog/moved.mjs`，`astro.config.mjs` 讀它；`blog.test.ts` 查目的地在不在、內文還有沒有人連舊網址 |

GitHub Pages 沒有伺服器端 301，build 產生的是 meta refresh＋noindex。理由寫在 `astro.config.mjs:42-45`：舊網址已被索引，也散在站外。

### 3.3 尾斜線

- build 輸出 `x/index.html`。正式站實測：不帶斜線會 301 到帶斜線。
- canonical、留言 key、RSS guid、sitemap 都是帶斜線的形式。站內連結一律寫帶斜線的，少一次轉址；`npm run check:site` 會擋掉沒帶的。

### 3.4 查詢參數與錨點

- `/blog/?tag=標籤名`：標籤篩選可分享，不分大小寫；`/blog/?topic=主題` 是翻新後加的。都在 `src/lib/blog/contents.ts`。
- `/game/stairs/#ai`（監視器）、`/game/stairs/?no=門牌`（同一棟樓）、`/game/breakout/?t=字&s=秒`（傳給朋友的牆）、`/game/tactics/?daily`（直接開今日戲碼）：分享出去的連結會帶。
- `/lab/#foundations`、`/lab/#ml-core`、`/lab/#deep-applications`：`/lab/` 自己在用。
- 文章標題的 id 由 remark 自動產生，外部可能有深連結。`astro.config.mjs:67-74` 的 markdown 處理器不要換。

### 3.5 不可佔用或搬動的路徑

- `src/pages` 和 `public` 都不可建立 `/yaya/`、`/fishbanks/`、`/office-smash/`，那是別的 repo 的 GitHub Pages。
- yaya、fishbanks 是別人的作品，本站不可連過去；office-smash 可以連。
- 不可搬：`/images/blog/**`（文章圖；文章併掉後沒人引用的已經刪了，`snake-rl-architecture.png` 刻意留著）、`/lab/**.webp`（課程預覽圖，frontmatter `preview`）、`/models/**`、`/rss.xml`、`/sitemap-index.xml`、`/favicon.svg`、`/images/og-default.png`、`/images/avatar.webp`。
- `/tools/notepad/sw.js`：記事本離線用的 service worker。裝過的瀏覽器會回同一個網址找更新，搬走或改名，舊的就一直留在他們那裡；它也只能管 `/tools/notepad/` 底下。
- `notebooks/**`：`src/lib/lab.ts` 產生的 Colab 連結指向 GitHub `main` 分支的 `notebooks/<檔名>`，80 本都不可改名或搬動。

### 3.6 連結檢查器的限制

`scripts/check-related-links.mjs` 在 prebuild 執行，失敗就不能 build：
- 只認 `src/pages/<路徑>.astro` 或 `src/pages/<路徑>/index.astro`。作品頁改成 `[slug].astro` 或搬進 `public/` 就會失敗。
- 只讀單行的 `related: [...]`。
- 只檢查文章，不檢查程式實驗室的 `related`（26 課），那邊找不到的會被默默濾掉。

### 3.7 文章的 related 指向哪些作品

| 作品 | 文章 |
|---|---|
| `/game/breakout/` | breakout-ai |
| `/game/tower-defense` | tower-defense-dev-notes |
| `/game/tactics` | tactics-roguelike-dev-notes |
| `/game/warfront` | warfront-dev-notes-1-design、warfront-dev-notes-2-feel |
| `/game/snake/` | snake-rl-evolution-zen |
| `/game/stairs/` | stairs-rl-success |
| `/game/pachinko` | pachinko-state-machine |
| `/game/collision/`、`/game/phaser-demo/` | phaser-tech-selection、phaser-physics-gotcha |
| `/tools/digit-recognition/` | mnist-browser-ml |
| `/tools/notepad/` | notepad-contenteditable-clipboard、notepad-indexeddb-races |
| `/tools/todo/` | todo-localstorage |
| `/tools/id-photo/` | id-photo-cm-dpi |
| `/tools/image-lab/` | image-lab-heic-tiff |
| `/tools/qrcode/` | qrcode-tabs-paste |
| `/oracle` | oracle-face-rig |
| `/physics/traffic/` | traffic-flow-simulation |

- 文末那塊作品由 `src/components/read/Afterword.astro` 用網址去 `src/data/works.ts` 查，不必另外維護對照表。
- 反方向的「做的時候寫下來的」是 `src/components/shell/Notes.astro`，用同一份 frontmatter 反查。
- 沒有文章的作品：artillery、tetris、兩個 sudoku、maze、parking、test-data、pikmin-t3、所有數學課。

### 3.8 文章內文直接連到作品的位置

檔案都在 `src/content/blog/`。內文從 2026-12-24 起可以改（規則在 articles.md），但網址不可失效；作品拿掉文章提過的功能時，要同時改文章。

| 文章 | 行 |
|---|---|
| tower-defense-dev-notes | 17 |
| tactics-roguelike-dev-notes | 21 |
| warfront-dev-notes-1-design | 15 |
| pachinko-state-machine | 10 |
| snake-rl-evolution-zen | 88 |
| stairs-rl-success | 18、452 |
| phaser-physics-gotcha | 181（2026-12 改寫，網址不變） |
| mnist-browser-ml | 154 |
| notepad-indexeddb-races、notepad-contenteditable-clipboard | 309、305 |
| todo-localstorage、id-photo-cm-dpi、qrcode-tabs-paste、image-lab-heic-tiff | 131、210、245、277 |
| oracle-face-rig | 14 |
| traffic-flow-simulation | 188 |
| collaborating-with-ai-7 | 19、90（連 `/lab`） |

文章描述過、最好保留的特色：貪吃蛇的飢餓條、記事本「複製時保留格式」切換。下樓梯的規則 AI 與強化學習 AI 現在都在 `/game/stairs/#ai` 的監視器裡；`stairs-rl-success` 第 452 行還請讀者點「強化學習 AI」按鈕，那顆按鈕已經沒了，要改內文得使用者決定。

### 3.9 課程互連

- 數學三個專區和物理：課的順序、上一課／下一課、目錄都看 `src/data/works.ts` 的 `series`、`order`，`works.test.ts` 守著一課不缺。舊的 `mathSections.ts`、`MathLessonLayout.astro`、`MathPageNav.astro` 已刪，延伸連結都搬進各課內文了。
- 電波課看 `src/lib/rf/map/story.ts`（先發現山擋著，才把天線對準山屋）。
- 跨區連結：不確定性、穿隧、雙狹縫 ↔ 傅立葉、波形；耦合振子 → 特徵值；Ising → 馬可夫鏈、熵；Bell → 機率分布、熵、大數法則；電波的 shannon → 熵，multipath → 機率分布、大數法則，antenna → 傅立葉、不確定性；梯度 → 內積；泰勒 → 傅立葉。

---

## 4. SEO

現在全站只有一份：`src/components/shell/Head.astro`，由 SiteShell 帶進每一頁。下表的行號是舊版 `BaseLayout.astro`，規則不變。`npm run check:site` 會逐頁檢查 title、description、canonical、og:image、h1。

### 4.1 每頁都要有

| 項目 | 規則 | 行號 |
|---|---|---|
| `<html lang="zh-Hant">` | | 66 |
| favicon | `/favicon.svg` | 70 |
| canonical | `Astro.site` ＋ `Astro.url.pathname`，不含 query | 45、71 |
| sitemap link、RSS link | RSS 標題「挫屎勇的部落格」 | 72-73 |
| `<title>` | 已含「挫屎勇」就不加，否則 `頁名 \| 挫屎勇` | 52-53、76 |
| meta title、description | | 77-78 |
| Open Graph | type（有 `articleDate` 才是 article）、url、title、description、image（絕對網址，預設 `/images/og-default.png`）、locale `zh_TW`、site_name | 81-87 |
| 文章專用 OG | published_time、有 `updatedDate` 才有的 modified_time、author、每個 tag 一條 | 88-96 |
| Twitter | `summary_large_image` 加 url、title、description、image | 99-103 |
| GA4 | `G-L980F1NV6M`，只在正式網域載入 | 106-113 |
| Google 驗證碼 | `R4S40Rh0laFxWlBMFmr6nNqvc2QUowCa-EonPkLfis4` | 119 |

- 各頁現有的 `title` 和 `description` 是搜尋結果上的文字，翻新時照抄，除非內容真的變了。
- `src/content/blog/snake-rl-evolution-zen.md` 用了 `heroImage`，但 schema 沒有這個欄位，所以它的 OG 圖其實是預設圖。

### 4.2 品牌詞三處要一致

理由寫在 `Head.astro` 的註解：Google 的 site name 由網域層級推導，`wemee.github.io` 是 github.io 的子網域，訊號不夠明確時會顯示成「GitHub Pages documentation」。所以這三處都必須是「挫屎勇」：
1. 每頁的 `og:site_name`
2. 首頁 WebSite JSON-LD 的 `name`
3. 首頁 `<title>` 的品牌詞

### 4.3 JSON-LD

- **首頁**（`:124-141`）：`@graph` 含 WebSite（`@id` 為 `https://wemee.github.io/#website`，alternateName `["wemee","挫屎勇的個人網站"]`，inLanguage `zh-Hant`）和 Person（`@id` 為 `https://wemee.github.io/#person`，image `/images/avatar.webp`，sameAs GitHub 與 Threads）。
- **WebSite 只放首頁**：註解說明 Google 規範如此，散到全站會讓 site name 訊號失效。
- **文章**（`:142-163`）：BlogPosting。headline 用沒加品牌詞的原標題；publisher 是同一個 Person；keywords 是標籤用逗號串起來；frontmatter 有 `updatedDate` 就輸出 `dateModified`，沒有就不寫。RSS 只看 `pubDate`，改寫不會讓訂閱者以為是新文章。
- 其他頁要加就用 SiteShell 的 `jsonLd`。`ToolLayout` 會把問答輸出成 FAQPage。

### 4.4 不走 SiteShell 的頁

| 頁 | 狀況 |
|---|---|
| `/sudoku/` | 外帶版數獨：只有題目。直接用 `Head.astro`，SEO 與 GA 都有，沒有細條、留言、搜尋 |
| 轉址頁、Google 驗證檔 | 不需要 |

迷宮、皮克敏計時都已經搬進 `src/pages` 走 SiteShell，GA、留言、搜尋都跟別頁一樣。

### 4.5 摘要排除 `data-nosnippet`

全站樣板文字、別頁的標題、訪客留言都加了這個屬性，因為頁尾和相關筆記曾被 Google 抓去當搜尋摘要（理由寫在各檔的註解）。它只擋摘要，不擋索引。這些地方都要保留：
- `src/components/shell/` 的細條 `Bar`、頁尾 `Foot`、相關筆記 `Notes`、接著玩 `NextDoors`、搜尋面板 `Search`
- `src/layouts/SiteShell.astro` 的「跳到內容」
- 留言 `src/components/comments/Comments.tsx`
- 部落格的頁邊 `src/components/read/Margin.astro` 與文末 `Afterword.astro`、程式實驗室的檔案總管 `src/components/lab/Files.astro`

### 4.6 sitemap、RSS、robots

- **sitemap**：201 條（實測）。`astro.config.mjs` 濾掉所有轉址頁；`public/` 的 HTML 本來就不會進。
- **RSS**：`src/pages/rss.xml.ts`。連結帶尾斜線，guid 等於連結。改網址格式，訂閱者會把舊文章全部看成新的。
- **robots.txt**：`Disallow: /fishbanks/` 要保留，整個網域只有這一份 robots，fishbanks 雖然搬走了仍靠它。
- `public/google42ba88b2771e78a2.html`：Search Console 驗證檔，內容和檔名都不可動。

### 4.7 GA4

- 只在正式網域載入（`Head.astro`）。對照版在 localhost 也會載入，測試舊頁時要擋掉 `googletagmanager.com`。
- 除了 `config` 沒有自訂事件（讀碼），不用搬事件。

---

## 5. 留言系統

### 5.1 元件怎麼用

- `<Comments page={Astro.url.pathname} client:visible />`，在 `src/layouts/SiteShell.astro`。唯一的 prop 是 `page: string`。
- SiteShell 有 `comments` prop，預設 true，只有 `/tools/` 傳 false。
- 其他沒有留言的頁都是因為不走 SiteShell：`/sudoku/`、4 個轉址頁、Google 驗證檔。

### 5.2 page key

- 正式站的 key 一律是帶尾斜線的路徑，例如 `/tools/parking/`。
- **dev 和 build 不一致（實測）**：dev 照請求網址，開 `/about` 就是 `/about`；build 一定是 `/about/`。
- Worker 用 `WHERE page = ?` 精確比對，不會自動正規化（`workers/comments/src/index.ts`）。dev 只能讀不能送，所以影響只有「網址沒帶斜線時讀不到留言」。
- 搬網址等於留言消失。目前正式資料庫有留言的只有 `/`（2 則）和 `/tools/parking/`（1 則），這兩頁的 key 絕對不能變。

### 5.3 API

- 位址在 `src/config/comments.ts`，呼叫在 `src/components/comments/useComments.ts`。

| 動作 | 內容 |
|---|---|
| `GET /api/comments?page=` | 回 `{ comments: [{ id, parentId, nick, link, content, createdAt }] }` |
| `POST /api/comments` | 送 `{ page, nick, content, link, turnstileToken }`；成功 201 回 `{ comment }`，失敗回 `{ error }` |

- 上限：暱稱 50、內容 2000、連結 200、page 300 字；同一 IP 15 秒一則。
- CORS 只放行 `https://wemee.github.io` 和 `http://localhost:4321`、`4322`、`3000`。本機的 dev 與 preview 改走同源的 `/api/comments`，由 `astro.config.mjs` 代轉，而且只轉 GET。
- Turnstile（`src/components/comments/Turnstile.tsx:23`）的 site key 只認 wemee.github.io 和 localhost。它跟著系統明暗（`theme: 'auto'`），深色頁面可能出現淺色方塊。
- **測試不可以送出真的留言。** 非正式網域由 `canSendComments()` 擋住（按鈕與送出函式各擋一次）。

### 5.4 樣式

`comments.css` 只用外殼的 `--shell-*`、`--s-*`，各區換色時會跟著變。

---

## 6. 搜尋

來源是 `src/components/shell/Search.astro`，索引由 Pagefind 在 build 後產生。還沒打字時列 `works.ts` 的目錄（專區裡的單課不列），打字後作品清單與全文索引一起找。

### 6.1 開關方式

- ⌘K／Ctrl+K：切換。
- `/`：面板關著、而且焦點不在輸入框時才開。
- 任何帶 `data-search-trigger` 的元素，點了就開，之後才插入的也有效。
- 沒有對外的自訂事件或全域函式。
- 面板是 `<dialog>`：Esc 或點背景關閉、上下鍵選、Enter 前往。
- **和遊戲的衝突**：⌘K 和 `/` 在 window 的 capture 階段攔，排在遊戲前面；面板裡的按鍵不會傳出去。遊戲只要不在 capture 階段吃掉這兩個鍵就沒事。

### 6.2 索引範圍

- 內容要包在 `data-pagefind-body`，並帶 `data-pagefind-meta="title:<不含品牌詞的標題>"`。SiteShell 已經加在 `<main>` 上。不想被搜到的區塊加 `data-pagefind-ignore`。
- 只要全站有一頁用了 `data-pagefind-body`，其他沒加的頁就全部不進索引，而且不會報錯。
- 現在索引 210 頁（實測，`dist/pagefind/pagefind-entry.json`；舊版 208）。頁數變少就是漏了。
- 不在索引裡的：`/sudoku/`、轉址頁、Google 驗證檔。
- `pagefind.yml` 排除 `.katex`，因為 KaTeX 留下的原始 LaTeX 會變成雜訊。

### 6.3 建置

- `npm run build` 是 `astro build && pagefind`，少了後半段搜尋就會壞。
- 打開面板時才動態載入 `/pagefind/pagefind.js`。
- dev 沒有索引，會顯示提示，屬正常。要測搜尋請 build 後用 preview。
- 延遲 120 毫秒；作品最多 12 筆，全文最多 10 筆。

### 6.4 分組

- 依入口分成玩、學、用、讀、我，由 `works.ts` 的 `door` 與 `doorOfPath` 決定。迷宮歸「學」。

---

## 7. 外部資源

| 資源 | 用在哪 | 限制 |
|---|---|---|
| Google Analytics | `Head.astro` | 見 4.7 |
| KaTeX CSS 0.16.9（jsdelivr，含 SRI） | SiteShell 有開 `math` 的頁，加上所有 BaseLayout 頁 | 見下方 |
| Google Fonts | 翻新後的頁各自載入自己的字體，多半用 `text=` 只拿用得到的字 | 改文案時要確認字有跟著更新。放在 repo 裡的 woff2 由 `npm run fonts` 重切，`fonts.test.ts` 會擋漏字 |
| 國土測繪中心電子地圖圖磚 | `src/pages/tools/parking/find/_map.ts` | 臺灣範圍，免 key；標示要保留 |
| CARTO 深色圖磚 | `src/pages/tools/parking/find/_map.ts` | 臺灣以外才用，見下方 |
| Cloudflare Turnstile、留言 Worker | 留言 | 見第 5 段 |
| Google Colab、GitHub | 程式實驗室的外連 | 見 3.5 |
| Google Maps | 停車頁外連（`src/lib/parking/geo.ts`） | 只是連結 |

**KaTeX**
- 數學區（`MathLayout`）和電波的課開 `math`，走 CDN 那份。數學區的公式樣式、每一項的點擊範圍在 `src/styles/themes/math.css`。物理的 ising、tunneling 自己 import npm 版（0.16.47）。
- 只靠 CDN 那份的是舊文 breakout-ai（phaser-physics-gotcha 改寫後已經沒有公式）、traffic-flow-simulation。文章頁看到內容有公式才會載入。
- HTML 由 0.16.47 產生，CSS 卻是 0.16.9，版本不一致。改用 npm 版比較好，但要記得這三篇文章也要載到。

**CARTO 圖磚**
- key 寫在原始碼裡，是公開的，鎖 referer。實測：referer 是 `https://wemee.github.io/` 時 200；localhost 或沒有 referer 時 403。本機看不到地圖屬正常。
- 不要加 `referrerpolicy="no-referrer"` 之類的設定，正式站也會跟著壞。
- 地圖上的 OpenStreetMap 和 CARTO 標示必須保留。

**本地檔案**
- `/tools/qrcode/jsQR.min.js`（QR Code 工具的 worker 和洞洞板都從 `src/lib/qrcode/load.ts` 載入，載進來會先修幾個原作的錯）、`/tools/qrcode/qrcode-generator.min.js`（頁面已不用，留給舊網址和測試對照）。
- `/assets/games/player-sprite.png` 已移除：Phaser Demo 重做成《現打果汁》後，圖都是程式畫的，全站沒有人再用它。
- `public/libs/cropperjs/`：站內沒有任何引用（npm 的 `react-cropper`、`cropperjs` 也已經拿掉）。
- `heic-to`、`utif` 只在碰到 HEIC、TIFF 時才載：圖片處理工廠在 worker 裡（`src/lib/imagelab/engine.ts`、`tiff.ts`），證件照用 `src/lib/image.ts` 的 `decodeFile`。不要讓頁面的主程式直接 import，會變很肥。

**「資料不上傳」的承諾**
- 寫在工具頁的頁尾（`shell/Foot.astro`）、`ToolLayout` 的承諾、首頁和各工具頁。工具頁唯一的 fetch 是 `src/lib/notepad/clipboard.ts:133`，讀的是圖片本身。翻新不可加入會上傳使用者內容的東西。

---

## 8. 測試

| 指令 | 查什麼 |
|---|---|
| `npm run test` | `*.test.ts`，每檔 2 秒內 |
| `npm run test:sim` | `*.sim.test.ts`，平衡與統計模擬，每檔 60 秒內 |
| `npm run check:physics`、`npm run check:rf` | 物理與電波的數值 |
| `npm run check:types` | `astro check`，只列錯誤。不在 build 裡；`workers/comments` 另外跑它自己的 |
| `npm run check:links` | 文章的 related 連結，build 前自動跑 |
| `npm run check:site` | build 之後整站檢查：舊網址、SEO、連結、簡體字、作品圖 |

原則：可以搬檔案、改匯入路徑，**不可以放寬數值斷言**。

### 8.1 `npm run test`

設定在 `vitest.config.ts`：jsdom、只收 `src/**/*.test.ts`（不含 `.tsx`）、別名 `@`。翻新後的作品測試都放在程式碼旁邊，下表只列翻新前就有的。

| 測試檔 | 依賴的檔案 | 守什麼 |
|---|---|---|
| `src/lib/face/geometry.test.ts` | `geometry.ts`、`emotions.ts` | 13 個表情參數、每種表情都畫得出來 |
| `src/lib/parking/geo.test.ts` | `geo.ts` | 停車紀錄解析、上限、座標格式 |
| `src/lib/notepad/clipboard.test.ts` | `clipboard.ts` | 貼上清理、複製格式 |
| `src/lib/games/artillery/ArtilleryCore.test.ts` | `artillery/` 的 Core、config、stage、terrain、random，加 `ArtilleryAgent.ts` | 彈道、傷害、回合、關卡成長、震退；AI 命中率區間在 `ArtilleryCore.sim.test.ts` |

### 8.2 `npm run check:physics`

`scripts/physics-check/run.ts` 直接匯入六課、N 體與 `fft` 的算式（同一個資料夾的 `ising.ts`、`tunneling.ts`、`nbody.ts` 各管一課）。
都是公開的函式與類別，沒有再碰 private。改名或改參數順序，兩邊要一起改：

| 檔案（`src/lib/physics/`） | 用到的 |
|---|---|
| `fft` | fft、ifft、fftFreqs |
| `lessons/coupled-oscillator`、`.bench` | Coupled（x、step、share、energy、modeEnergy）、handover、omegas、turned；Bench（release、update、kc、handover、事件 `line`） |
| `lessons/ising` | Ising、Heating、HEATING、SIDE、T_CRITICAL、exactMagnetization |
| `lessons/uncertainty/` | `packet`：CUTS、envelope、measure、shapeOf、speedOf；`piles`：Piles、VMAX；`tape`：drawTape |
| `lessons/double-slit/` | `optics`：Film、START、HALF、fringe、single、intensity、stripes、cropped；`sheet`：Sheet、develop |
| `lessons/tunneling` | Packet、WALL、chance、packetChance |
| `lessons/bell` | allSheets、grade、mean、Exam、BEST、chances、toS、QUANTUM_LIMIT |
| `nbody/` | `Night`：DT；`NBodyCore`；`targets`：targetById |

首頁的九台機器另外在 `src/lib/physics/bench/previews/models.ts`，由 `models.test.ts` 守著；雙狹縫那台直接用課裡的 `START`，磁擺那台直接用 `magnets/swing`。

### 8.3 `npm run check:rf`

`scripts/rf-check/run.ts:17-35` 只匯入純函式和常數，沒有 private 成員。電波區已經沒有 `*Scene.ts`：

| 檔案（`src/lib/rf/` 底下，另外註明的除外） | 用到的東西 |
|---|---|
| `radio` | fsplDb、rangeKmForLoss、noiseFloorDbm、wavelengthM、fresnelRadiusM、fresnelParameter、knifeEdgeLossDb、shannonCapacity、dbToLinear、solveLink、RADIO_PRESETS |
| `MeshSim` | airtimeMs、compareModes、LONGFAST、MESSAGE_BYTES、openField、reachable、simulate |
| `lessons/link-budget` | book、SURPRISES、TOLLS_KM、tooHeavy |
| `lessons/fresnel` | BANDS、cutTo、HANDS、hump、mastFor、measure、peakGap、POLES、shareOf、shareText、TAIPEI_101_M、tallest |
| `lessons/antenna` | advise、COUNTS、ghost、judge、measure、pattern、START、toAim、HUT_BEARING、delayNs |
| `lessons/multipath` | ALL、chain、createField、density、dopplerHz、FLAGS、listen、Mix、READY、stripeGap |
| `lessons/shannon` | beyondLimit、bitrate、hearSentence、limitBps、MESSAGE、NEEDS、snrFromMargin、START、TREES_DB_PER_M |
| `lessons/mesh` | hears、PEOPLE、relay、topologyOf |
| `map/places`、`map/sight`、`map/view` | PLACES；distanceKm、earthBulgeM、link、terrainLossDb；frame |
| `src/components/rf/link-budget/` 的 `labels`、`paper` | arrange；drawGridPaper、drawTape、drawTolls、edgeText、measurer |
| `src/components/rf/fresnel/scene` | close、drawScene、paperBox、tall、wide |

### 8.4 新 scene 要能在假 DOM 裡跑

- 兩支腳本用 `scripts/physics-check/domstub.ts`，只有 `document.createElement('canvas')` 和一個什麼都不畫的 2D context，給收 `ctx` 的畫圖函式跑。
- **沒有** `window`、`querySelector`、`matchMedia`、`Path2D`、`Image`。會用到這些的東西不要匯進檢查。
- 物理計算放在不碰畫面的檔案，讓腳本匯入它，畫面就能自由重寫。
- 數學區的圖都走 `src/lib/math/paper/`（`createPaper`），舊的 `Canvas2DBase.ts`、`ThreeSceneBase.ts` 和所有 scene 已刪。它們特別處理過的兩件事新骨架也有：不把畫布寬度寫死、零尺寸時跳過繪製。

### 8.5 沒有測試守著的

N 體、交通流、貪吃蛇的規則、塔防、狼煙。改這些的邏輯要自己補測試或實際玩過。

數學每一課的規則都有測試（`src/lib/math/**/*.test.ts`，長模擬是 `*.sim.test.ts`）；`src/components/math/notes.test.ts` 另外守著「每一則有 id 的筆記都有程式叫它出現」。

---

## 9. 舊 CSS 相依

REDESIGN.md 的決定：舊 `BaseLayout` 留到最後才拆。在那之前，`src/styles/global.css` 和 `@theme` 不要動，新主題另外放。

### 9.1 兩個和文件不符的地方

- CLAUDE.md 說 Tailwind 的 preflight 關掉了，其實是**開的**。`tailwind.config.mjs` 沒有被任何 `@config` 引用，完全沒作用。
- `global.css` 自己寫的規則都沒有放進 `@layer`，所以永遠贏過 Tailwind utilities。影響最大的是 342 行以後的 Bootstrap 相容樣式。

### 9.2 未分層規則造成的影響

| 規則 | 影響 |
|---|---|
| `.hidden`（:723） | 壓過 `sm:flex`、`md:inline`。記事本、測試資料工具、`/physics/nbody/` 有些文字因此永遠不顯示 |
| `[class*="col-"]`（:436） | 所有 `lg:col-span-2` 左右多 0.5rem，39 個檔案受影響 |
| `.rounded`（:690）、`.mt-5` 等間距 | 數值比 Tailwind 大一級 |
| `.container`（:342）、`.shadow-sm`、`.gap-*`、`.text-center` | 同名但數值不同 |
| `.katex-display`（:731） | 長公式橫向捲動，**新主題要帶走**，否則手機會撐破版面 |

新頁如果同時載入 `global.css`，也會被這些規則影響。走 SiteShell 的頁不要載入它。

### 9.3 顏色變數

- `base-*`、`accent-*` 在翻新前出現在 103 個檔案、2422 行，最多的是狼煙、換底、影像工具、N 體。只有還沒翻新的頁和文章內文需要。
- `base-200` 沒有定義，用了等於沒寫，出現在 18 個檔案。翻新時會看到「本來就沒效果」的 class，不用還原。
- 程式碼裡也有直接寫死的 Solarized 色碼，約 32 個檔案，主要是 canvas 繪圖。換主題只改 CSS 變數不會影響它們。

### 9.4 文章內文依賴的樣式（文章還在用就要提供）

- `lora-meshtastic-intro.md:140,143,146` 用 accent red、yellow、cyan。
- `meshtastic-broadcast-storm.md:137,138,142,188,198,199,235,264,265` 用 base-900 和 accent。
- `src/styles/themes/read.css` 的 `.prose .mesh-fig` 定義了它們要的 `--color-base-50、300、400、500、600、800、900` 和 `--color-accent-red、yellow、cyan、violet`，深色模式另有一組。
- 同一個檔案裡的 `.mesh-*` 整組樣式（含動畫和減少動態的規則）也不能少：`mesh-fig`、`mesh-packet`、`mesh-ping`、`mesh-bar`（及 `-lora`、`-a`、`-c`）、`mesh-crash`，還有裡面的 `t-sm`、`t-hi`、`t-cy`、`t-rd`、`t-yl`、`node`、`node-on`、`link`、`link-cy`、`link-dash`、`box`。
- 程式碼區塊是 Shiki github-dark 的行內色，不要替 `pre` 設背景，以前因此出現過白底白字。

### 9.5 其他共用樣式

| 檔案 | 誰用 |
|---|---|
| `src/styles/themes/math.css` | 數學 26 頁。舊的 `calculus.css`、`linalg.css`、`probstat.css` 沒人用，已刪 |
| `src/styles/themes/physics.css`（`--ph-*`、`.ph-*`） | 物理首頁、6 課（`PhysicsLayout`）。舊的 `src/styles/physics.css` 沒人用，已刪 |
| `src/styles/game-common.css` | 沒有人用了，可以刪 |
| `src/styles/pachinko.css` | 柏青哥 |
| `src/components/ui/index.ts` | 按鈕、輸入框、卡片的共用 class 字串，加 Modal、Tabs |

- Bootstrap 的 class 只剩 `src/components/face/OracleDemo.tsx`（`btn` 系列）在用。

### 9.6 遊戲類別綁死的元素 id

- 下樓梯、打磚塊翻新後改用自己頁面上的 `data-*` 屬性找元素（`StairsGame.ts`、`stairs/page.ts`、`BreakoutGame.ts`），舊的 `gameCanvas`、`startBtn`、`aiStartBtn` 那一組 id 已經沒有了。
- `src/lib/games/GameUtils.ts` 只剩彈道對決在用（粒子）。
