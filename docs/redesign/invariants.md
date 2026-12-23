# 翻新時不能弄壞的契約

- 對照版本：`/Users/isaac/Documents/workspace/.wemee-redesign/baseline`（唯讀）。下面的 `檔案:行號` 都相對這個目錄。
- 每段可以單獨看。先看「速查」找到自己的段落。
- 標「實測」的是跑過實際程式碼、build 產物或正式站得到的；標「讀碼」的只看過原始碼。
- 附件在 `/Users/isaac/Documents/workspace/.wemee-redesign/briefs/invariants-tools/`：`aiContract.test.ts`（AI 模型契約測試，已在 lane1 跑過，7 個全過，可直接複製到 `src/lib/ai/`）、`bench.ts`（AI 基準分數）。

## 速查

| 你在做 | 必看 |
|---|---|
| 新外殼 SiteShell | 3、4、5、6、9 |
| 遊戲 | 1、2、3、6（按鍵衝突）、8 |
| 工具 | 1、2（手寫辨識）、7 |
| 數學、物理、電波 | 3、7（KaTeX）、8、9 |
| 程式實驗室、部落格 | 3、4、9 |
| 首頁 | 4（WebSite JSON-LD）、5（有真留言）、6（按鍵衝突） |

最容易踩到的十件事：

1. 不可呼叫 `localStorage.clear()`，也不要用 `office-` 開頭的 key：同網域的 office-smash 也存在這裡。
2. 下樓梯、貪吃蛇換規則時另開新的 Core 檔，舊 Core 和模型綁在一起。
3. 手寫辨識的畫布底色，紅色通道必須是 0。換成白紙底，辨識會壞。
4. 留言 key 是「帶尾斜線的網址」。dev 不會自動補，新殼要自己補。
5. 新殼沒放 `data-pagefind-body`，那一頁就搜不到，而且不會有錯誤訊息。
6. WebSite JSON-LD 只能放首頁，品牌詞三處要一致。
7. 作品頁必須是 `src/pages/` 底下的靜態檔，改成動態路由或放進 `public/` 會讓 prebuild 失敗。
8. 部落格內文直接用了 `--color-base-*`、`--color-accent-*` 和 `.mesh-*`，新主題要繼續提供。
9. `scripts/physics-check`、`scripts/rf-check` 會直接讀 scene 的 private 成員，改名就會壞。
10. `global.css` 後半是未分層規則，永遠贏過 Tailwind utilities。拿掉後，還沒翻新的舊頁間距會變。

---

## 1. 瀏覽器儲存

規則：key 和格式照舊。要改格式就寫遷移，並用下面的範例 JSON 測試。新增欄位一律當選填。

### 1.1 使用者的資料（弄壞就是弄丟）

#### 記事本：IndexedDB `WemeeQuickMemo`

- 版本 1，object store `notes`，keyPath `id`，index `updatedAt`（非 unique）。設定在 `src/pages/tools/notepad/_NotepadApp.tsx:13-15`，建 store 在 `:27-34`。
- 一筆的格式（型別 `:18-22`）：

```json
{ "id": "note_1766505600000", "content": "<div>買牛奶</div><div><img src=\"data:image/png;base64,iVBOR...\"></div>", "updatedAt": 1766505600000 }
```

- `content` 是 contentEditable 的 `innerHTML`，貼上的圖是 base64 `<img>`，所以單筆可能好幾 MB。換編輯器時必須能讀回任意 HTML，不能只取純文字。
- `id` 是 `'note_' + Date.now()`（`:165`）。清單用 `updatedAt` index 倒序。
- 行為：停止輸入 1 秒後存；內容沒變就不寫，否則 `updatedAt` 會動、排序會亂；第一次開啟的空白筆記不寫入。
- 要升 DB 版本，`onupgradeneeded` 必須保留既有 store，不可刪掉重建。

#### 待辦：localStorage `wemee_todos`

- key 在 `src/pages/tools/todo/_TodoApp.tsx:18`，讀 `:30`、寫 `:40`。

```json
[{ "id": "1766505600000", "title": "買牛奶", "completed": false, "notes": "", "subItems": [{ "text": "低脂", "completed": true }] }]
```

- `id` 是 `Date.now().toString()`，新的在最前面。讀取時完全不驗證。新版要加驗證的話，壞資料不可以直接覆寫成空陣列。

#### 停車紀錄：localStorage `wemee_parking_records`

- key 在 `src/pages/tools/parking/_ParkingApp.tsx:20`，讀 `:50`、寫 `:70`；型別 `src/lib/parking/geo.ts:6-17`，上限 100 筆（`:33`）。

```json
[{ "id": "3f0c6c1e-5a55-4d5c-9b0f-0a6c1f1f2b11", "lat": 25.033012, "lng": 121.565412, "accuracy": 12, "timestamp": 1766505600000, "label": "B2 A區" }]
```

- `lat`、`lng` 6 位小數；`accuracy` 是整數公尺；沒填備註時 `label` 是 `""`；新到舊排序。
- `id` 通常是 uuid，舊瀏覽器會是「毫秒-亂數」，不要假設格式。
- `parseRecords`（`geo.ts:166` 起）遇到缺欄位或型別不對的，會整筆丟掉。新增欄位若設成必填，舊紀錄會全部消失。

#### 皮克敏計時：localStorage `t3calc`

- key 在 `public/tools/pikmin-t3/index.html:178`，寫 `:215`、讀 `:220`。

```json
[{ "title": "公園", "t3": 52230 }, { "title": "", "t3": null }]
```

- 固定 12 筆（上例只列 2 筆），順序就是畫面位置。
- `t3` 是「當天午夜起算的秒數」＝手機顯示的剩餘秒數＋現在＋300，可能超過 86400，沒有日期。
- 舊缺陷：剩最後 5 分鐘或跨午夜時重新整理，資料不會還原；排序後不會存檔。要修就得加日期，並替沒有日期的舊資料寫遷移。
- 另外用到瀏覽器通知權限（`:250-256`）。

### 1.2 偏好與最高分

| key | 格式 | 位置 | 備註 |
|---|---|---|---|
| `wemee-notepad-keep-styles` | `"true"`／`"false"`，預設 true | 定義 `src/lib/notepad/clipboard.ts:10`；讀寫 `_NotepadApp.tsx:129,135` | 頁面一掛載就會寫 |
| `wemee:comment-nick` | 純字串 | `src/components/comments/Comments.tsx:8,29,51` | 送出成功才寫 |
| `tetrisHighScore` | 整數字串 | `src/pages/game/tetris.astro:513,516` | AI 局也會寫 |
| `tetrisMuted` | `"1"`／`"0"` | `src/pages/game/tetris.astro:520,523` | |
| `stairsHighScore` | 整數字串 | `src/lib/games/StairsGame.ts:76,453` | AI 局也會寫；換計分方式就不能共用同一個 key |
| `artilleryBestStage` | 整數字串，最遠過到第幾關 | `src/pages/game/artillery.astro:276-277,325` | 過關才寫 |
| `wemee.tower-defense.bestWave` | 整數字串 | `src/lib/games/phaser/games/towerdefense/config.ts:54`；`scenes/GameScene.ts:528,538` | |
| `wemee.tactics.bestDepth` | 整數字串 | `src/lib/games/phaser/games/tactics/config.ts:60`；`scenes/GameScene.ts:166,175` | |

如果新版計分或規則變了，用新 key 存新成績，舊 key 留著不動。

### 1.3 沒有存任何東西的（讀碼）

- `/maze/`（配色主題只在記憶體）、兩個數獨頁（`src/store/gameStore.ts` 沒有 persist）、snake（沒有最高分）、warfront、breakout、pachinko、collision、phaser-demo、oracle、lab、id-photo、image-lab、qrcode、test-data、digit-recognition。
- 沒有 `theme` key、沒有 sessionStorage、自家程式沒有寫 cookie。
- `stairs-rl-weights-v1`、`stairs-ai-model-v1`、`tetris-ai-2ply-hold-v1` 只是設定值：`src/lib/ai/core/Agent.ts:89,113` 的快取函式沒有人呼叫，實際不會寫進 localStorage。

### 1.4 同網域的鄰居

- `https://wemee.github.io/office-smash/`（另一個 repo）用 `office-keys`、`office-wheel`、`office-hands`、`office-play`、`office-hero`、`office-best-60`、`office-best-60-restock`。
- 「清除資料」功能只能刪自己的 key。

---

## 2. AI 模型

### 2.1 改規則前先看：哪些檔案要原封不動

| 遊戲 | 不可改的檔案 |
|---|---|
| 下樓梯 | `src/lib/games/StairsGameCore.ts`、`src/lib/games/core/GameCore.ts`、`src/lib/games/core/ScoringStrategy.ts`、`src/lib/ai/agents/StairsWeightsAgent.ts`、`src/lib/ai/core/TFJSAgent.ts`、`src/lib/ai/core/Agent.ts`、`public/models/stairs/model_weights.json`、`ml-training/stairs-rl/`、`package.json` 的 `build:rl-core` |
| 貪吃蛇 | `src/lib/games/SnakeGameCore.ts`、`src/lib/games/SnakeAI.ts`、`public/models/snake/snake_lidar_weights.json`、`ml-training/environments/`、`ml-training/snake-rl/` |
| 手寫辨識 | `public/models/mnist/model.json`、`public/models/mnist/group1-shard1of1.bin`、`_DigitRecognition.tsx:102-164` 的前處理數字、`ml-training/mnist/` |

- 想加新玩法：另開新 Core 檔（例如 `StairsPlusCore.ts`），舊 Core 留給「看 AI 玩」模式。
- 只改畫面、動畫、音效、輸入方式，不碰 Core，是安全的。
- 把 `invariants-tools/aiContract.test.ts` 放進 `src/lib/ai/`，就能守住模型檔 SHA-256、下樓梯 60 步軌跡、貪吃蛇 28 維特徵。

### 2.2 下樓梯（PPO）

**載入**：`src/pages/game/stairs.astro:52,70-75` 建立 `StairsWeightsAgent`，需要全域 `window.tf`（`:11`，TF.js 4.22.0）。

**網路**：54 → 64 tanh → 64 tanh → 3 softmax。權重 key 是 `weights.policy_layer1`、`policy_layer2`、`action_logits`，kernel 排列為 [輸入][輸出]。

**輸出**：取最大值，順序 `left`、`right`、`none`（`StairsWeightsAgent.ts:42`）。

**輸入 54 維**（`StairsWeightsAgent.ts:202-235`，必須和 `ml-training/stairs-rl/stairs_env.py:96-131` 一致）：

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
| 規則 AI（`StairsGame.ts:188-353`） | 70.8（中位數 67，42–125） | 100 |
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
- `StairsGame.gameLoop`（`StairsGame.ts:528-531`）每個 animation frame 走一步，120Hz 螢幕會快一倍。新版改成固定 60Hz 步進，不影響模型。
- 規則 AI 自己複製了一份常數（`StairsGame.ts:51-53`），改 Core 時它不會跟著變。
- `src/lib/ai/agents/StairsAgent.ts` 是沒人用的舊版，指向不存在的模型檔。
- `ml-training/stairs-rl/deploy.py` 不加 `--skip-git` 會自動 git commit，不要隨手執行。

### 2.3 貪吃蛇（DQN）

**載入**：`src/components/games/snake/SnakeGame.tsx:65-66`，用 `LidarExtractor` 加 `/models/snake/snake_lidar_weights.json`。純 JS 推論，不需要 TF.js。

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
- 有內部狀態：每個 tick 剛好呼叫一次 `predict`，新局要 `ai.reset()`（`SnakeGame.tsx:124`）。在 render 裡多呼叫一次，飢餓值就會錯。

**綁定的規則**：10×10（`SnakeGame.tsx:33-34`）、起始長 3、置中、朝右、每次長 1 格、移到尾巴正要離開的那格不算撞（`SnakeGameCore.ts:180`）。

**訓練環境不是共用 Core**：`ml-training/environments/snake_env.py` 和 `wrappers.py` 是 Python 重寫的規則。CLAUDE.md 說的「單一來源」只對下樓梯成立；貪吃蛇改規則要兩邊一起改再重訓。

**基準（實測，每種 100 局）**：

| 地圖 | 平均蛇長 | 繞圈繞到停的局數 |
|---|---|---|
| 10×10 | 27.9（最長 41） | 0 |
| 12×12 | 30.7 | 0 |
| 12×8 | 24.7 | 4 |
| 15×15 | 28.6 | 33 |
| 20×20 | 8.0 | 95 |

- AI 模式的地圖不要超過 12×12。文章 `snake-rl-architecture.md:146` 說 32×32 也能用，和 20×20 的實測不符；內文不改，但新頁面不要照抄這句。
- `snake_weights.json`（11 維舊模型，`Compact11Extractor`）目前沒有頁面在用，平均蛇長 16.2。

### 2.4 手寫辨識（CNN）

**載入**：`src/pages/tools/digit-recognition/_DigitRecognition.tsx:243`，`window.tf.loadLayersModel('/models/mnist/model.json')`，TF.js 4.17.0（`index.astro:63`）。`model.json` 會用相對路徑抓同資料夾的 `group1-shard1of1.bin`，兩檔要放一起。

**輸入**：`[1, 28, 28, 1]`，值 0–1，**黑底白字**。輸出 10 個機率。

**前處理**（`:102-164`，畫布設定 `:25-32`）：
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

- 俄羅斯方塊：`src/lib/ai/agents/TetrisAgent.ts` 依賴 `TetrisCore.ts` 的 `SHAPES`（:72）、`TYPE_INDEX`（:68）和 observation 型別。改旋轉或方塊定義要重新確認 AI。
- 彈道對決：`src/lib/ai/agents/ArtilleryAgent.ts` 依賴 `ArtilleryCore.simulate` 和 `artillery/config`，有測試守著（見第 8 段）。
- 打磚塊：AI 寫在 `src/lib/games/BreakoutGame.ts` 裡面。

---

## 3. 網址

216 條，清單在 `/Users/isaac/Documents/workspace/.wemee-redesign/briefs/baseline-routes.txt`。每一條都要繼續存在。

### 3.1 分類

| 類別 | 數量 | 來源 |
|---|---|---|
| 部落格 | 42 | 41 篇＋列表 |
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
| `/math/nbody/` | `/physics/nbody` | `astro.config.mjs:42-54` |
| `/math/traffic/` | `/physics/traffic` | 同上 |

GitHub Pages 沒有伺服器端 301，build 產生的是 meta refresh＋noindex。理由寫在 `astro.config.mjs:42-45`：舊網址已被索引，也散在站外。

### 3.3 尾斜線

- build 輸出 `x/index.html`。正式站實測：不帶斜線會 301 到帶斜線。
- canonical、留言 key、RSS guid、sitemap 都是帶斜線的形式。站內新連結一律寫帶斜線的，少一次轉址。
- dev 時 `/maze`、`/tools/pikmin-t3` 不帶斜線會 404，屬正常；帶斜線靠 `astro.config.mjs:20-40` 的 dev 專用 middleware。

### 3.4 查詢參數與錨點

- `/blog/?tag=標籤名`：標籤篩選可分享（`src/pages/blog/index.astro:132-136,162`）。新列表要繼續讀 `tag`。
- `/lab/#foundations`、`/lab/#ml-core`、`/lab/#deep-applications`：`/lab/` 自己在用。
- 文章標題的 id 由 remark 自動產生，外部可能有深連結。`astro.config.mjs:67-74` 的 markdown 處理器不要換。

### 3.5 不可佔用或搬動的路徑

- `src/pages` 和 `public` 都不可建立 `/yaya/`、`/fishbanks/`、`/office-smash/`，那是別的 repo 的 GitHub Pages。
- yaya、fishbanks 是別人的作品，本站不可連過去；office-smash 可以連。
- 不可搬：`/images/blog/**`（文章圖）、`/lab/**.webp`（課程預覽圖，frontmatter `preview`）、`/models/**`、`/rss.xml`、`/sitemap-index.xml`、`/favicon.svg`、`/images/og-default.png`、`/images/avatar.webp`。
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
| `/game/snake/` | snake-rl-architecture、snake-rl-evolution-zen |
| `/game/stairs/` | stairs-rl-success、stairs-ai-failure |
| `/game/pachinko` | pachinko-state-machine |
| `/game/collision/`、`/game/phaser-demo/` | phaser-tech-selection、phaser-physics-gotcha、phaser-architecture |
| `/tools/digit-recognition/` | mnist-browser-ml |
| `/tools/notepad/` | notepad-contenteditable-clipboard、notepad-indexeddb-races |
| `/tools/todo/` | todo-localstorage |
| `/tools/id-photo/` | id-photo-cm-dpi |
| `/tools/image-lab/` | image-lab-heic-tiff |
| `/tools/qrcode/` | qrcode-tabs-paste |
| `/oracle` | oracle-face-rig |
| `/physics/traffic/` | traffic-flow-simulation |

- 按鈕文字的對照表在 `src/pages/blog/[...slug].astro:17`，新增作品時要補。
- 反方向的「相關筆記」是 `src/components/RelatedNotes.astro`，用同一份 frontmatter 反查。
- 沒有文章的作品：artillery、tetris、兩個 sudoku、maze、parking、test-data、pikmin-t3、所有數學課。

### 3.8 文章內文直接連到作品的位置

檔案都在 `src/content/blog/`。內文不可改，所以網址和文中提到的功能都要還在。

| 文章 | 行 |
|---|---|
| tower-defense-dev-notes | 17 |
| tactics-roguelike-dev-notes | 21 |
| warfront-dev-notes-1-design | 15 |
| pachinko-state-machine | 10 |
| snake-rl-architecture、snake-rl-evolution-zen | 152、88 |
| stairs-rl-success | 18、452 |
| phaser-physics-gotcha | 181 |
| mnist-browser-ml | 154 |
| notepad-indexeddb-races、notepad-contenteditable-clipboard | 309、305 |
| todo-localstorage、id-photo-cm-dpi、qrcode-tabs-paste、image-lab-heic-tiff | 131、210、245、277 |
| oracle-face-rig | 14 |
| traffic-flow-simulation | 188 |
| collaborating-with-ai-1、collaborating-with-ai-7 | 19；19、90（連 `/lab`） |

文章描述過、最好保留的特色：貪吃蛇的飢餓條、下樓梯的規則 AI 與強化學習 AI 兩種模式、記事本「複製時保留格式」切換。

### 3.9 課程互連

- 順序、補充閱讀的來源：`src/lib/math/mathSections.ts:210` 的 `MATH_SECTIONS`；外殼是 `src/layouts/MathLessonLayout.astro`。改版時從這裡讀，不要另抄一份。
- 跨區連結：不確定性、穿隧、雙狹縫 ↔ 傅立葉、波形；耦合振子 → 特徵值；Ising → 馬可夫鏈、熵；Bell → 機率分布、熵、大數法則；電波的 shannon → 熵，multipath → 機率分布、大數法則，antenna → 傅立葉、不確定性；梯度 → 內積；泰勒 → 傅立葉。

---

## 4. SEO

來源是 `src/layouts/BaseLayout.astro`。新外殼要逐項輸出同樣的東西。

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
| 文章專用 OG | published_time、author、每個 tag 一條 | 88-96 |
| Twitter | `summary_large_image` 加 url、title、description、image | 99-103 |
| GA4 | `G-L980F1NV6M` | 106-113 |
| Google 驗證碼 | `R4S40Rh0laFxWlBMFmr6nNqvc2QUowCa-EonPkLfis4` | 119 |

- 各頁現有的 `title` 和 `description` 是搜尋結果上的文字，翻新時照抄，除非內容真的變了。
- `src/content/blog/snake-rl-architecture.md`、`snake-rl-evolution-zen.md` 用了 `heroImage`，但 schema 沒有這個欄位，所以它們的 OG 圖其實是預設圖。

### 4.2 品牌詞三處要一致

`BaseLayout.astro:33-39` 的註解：Google 的 site name 由網域層級推導，`wemee.github.io` 是 github.io 的子網域，訊號不夠明確時會顯示成「GitHub Pages documentation」。所以這三處都必須是「挫屎勇」：
1. 每頁的 `og:site_name`
2. 首頁 WebSite JSON-LD 的 `name`
3. 首頁 `<title>` 的品牌詞

### 4.3 JSON-LD

- **首頁**（`:124-141`）：`@graph` 含 WebSite（`@id` 為 `https://wemee.github.io/#website`，alternateName `["wemee","挫屎勇的個人網站"]`，inLanguage `zh-Hant`）和 Person（`@id` 為 `https://wemee.github.io/#person`，image `/images/avatar.webp`，sameAs GitHub 與 Threads）。
- **WebSite 只放首頁**：註解說明 Google 規範如此，散到全站會讓 site name 訊號失效。
- **文章**（`:142-163`）：BlogPosting。headline 用沒加品牌詞的原標題；publisher 是同一個 Person；keywords 是標籤用逗號串起來。
- 其他頁不輸出，全站也沒有別的頁自己寫 JSON-LD。

### 4.4 不走 BaseLayout 的頁

| 頁 | 狀況 |
|---|---|
| `/sudoku/` | `src/layouts/SudokuAppLayout.astro` 自己一套 meta；沒有 GA、RSS、驗證碼、留言、搜尋；`user-scalable=no` 會擋縮放 |
| `/maze/` | 單檔 HTML，自己有 GA（`public/maze/index.html:359-365`），`lang="zh-TW"` |
| `/tools/pikmin-t3/` | 單檔 HTML，沒有 GA，`lang="zh"` |
| 4 個轉址頁、Google 驗證檔 | 不需要 |

把 maze、pikmin 搬進 `src/pages` 後，會自動進 sitemap、多出留言和搜尋，這是好事，但 maze 的 GA 要記得只留一份。

### 4.5 摘要排除 `data-nosnippet`

全站樣板文字、別頁的標題、訪客留言都加了這個屬性，因為頁尾和相關筆記曾被 Google 抓去當搜尋摘要（理由寫在各檔的註解）。它只擋摘要，不擋索引。新外殼的對應區塊都要保留：
- 導覽列 `src/components/Navbar.astro:121`
- 頁尾 `src/components/Footer.astro:6`
- 相關筆記 `src/components/RelatedNotes.astro:26`
- 搜尋面板 `src/components/SearchPalette.astro:11`
- 留言 `src/components/comments/Comments.tsx:67`

### 4.6 sitemap、RSS、robots

- **sitemap**：210 條（實測）。`astro.config.mjs:56-63` 濾掉三個轉址頁；`public/` 的 HTML 本來就不會進。`/tools/memo/` 是 noindex 卻還在 sitemap 裡，是舊瑕疵，可以順手濾掉。
- **RSS**：`src/pages/rss.xml.ts`。連結帶尾斜線，guid 等於連結。改網址格式，訂閱者會把舊文章全部看成新的。
- **robots.txt**：`Disallow: /fishbanks/` 要保留，整個網域只有這一份 robots，fishbanks 雖然搬走了仍靠它。
- `public/google42ba88b2771e78a2.html`：Search Console 驗證檔，內容和檔名都不可動。

### 4.7 GA4

- REDESIGN.md 的新規則：只在正式網域載入。舊版在 localhost 也會載入，測試舊頁時要擋掉 `googletagmanager.com`。
- 除了 `config` 沒有自訂事件（讀碼），不用搬事件。

---

## 5. 留言系統

### 5.1 元件怎麼用

- `<Comments page={Astro.url.pathname} client:visible />`（`BaseLayout.astro:173`）。唯一的 prop 是 `page: string`。
- BaseLayout 有 `comments` prop，預設 true，目前沒有任何頁傳 false。
- 沒有留言的 8 頁都是因為不走 BaseLayout：`/maze/`、`/sudoku/`、`/tools/pikmin-t3/`、`/tools/memo/`、`/html-css-/`、`/math/nbody/`、`/math/traffic/`、Google 驗證檔。

### 5.2 page key

- 正式站的 key 一律是帶尾斜線的路徑，例如 `/tools/parking/`。
- **dev 和 build 不一致（實測）**：dev 照請求網址，開 `/about` 就是 `/about`；build 一定是 `/about/`。
- Worker 用 `WHERE page = ?` 精確比對，不會自動正規化（`workers/comments/src/index.ts`）。新外殼要自己補尾斜線。
- 搬網址等於留言消失。目前正式資料庫有留言的只有 `/`（2 則）和 `/tools/parking/`（1 則），這兩頁的 key 絕對不能變。

### 5.3 API

- 位址在 `src/config/comments.ts`，呼叫在 `src/components/comments/useComments.ts:36,60-63`。

| 動作 | 內容 |
|---|---|
| `GET /api/comments?page=` | 回 `{ comments: [{ id, parentId, nick, link, content, createdAt }] }` |
| `POST /api/comments` | 送 `{ page, nick, content, link, turnstileToken }`；成功 201 回 `{ comment }`，失敗回 `{ error }` |

- 上限：暱稱 50、內容 2000、連結 200、page 300 字；同一 IP 15 秒一則。
- CORS 只放行 `https://wemee.github.io` 和 `http://localhost:4321`、`4322`、`3000`。用 `127.0.0.1:44xx` 測試會看到 CORS 錯誤，屬正常，不是壞掉。
- Turnstile（`src/components/comments/Turnstile.tsx:23`）的 site key 只認 wemee.github.io 和 localhost。它跟著系統明暗（`theme: 'auto'`），深色頁面可能出現淺色方塊。
- **測試不可以送出真的留言。** REDESIGN.md 規定非正式網域不能送，新外殼要擋住。

### 5.4 樣式

`comments.css` 用 `--color-base-*`。新外殼要換成新變數，或繼續提供舊變數。

---

## 6. 搜尋

來源是 `src/components/SearchPalette.astro`，索引由 Pagefind 在 build 後產生。

### 6.1 開關方式

- ⌘K／Ctrl+K：切換（`:415`）。
- `/`：面板關著、而且焦點不在輸入框時才開（`:418`）。
- 任何帶 `data-search-trigger` 的元素，點了就開（`:398`）。載入時一次綁定，之後才插入的元素無效。
- 沒有對外的自訂事件或全域函式。
- 面板裡：Esc 或點背景關閉、上下鍵選、Enter 前往。開啟時鎖住 body 捲動，關閉時還原焦點。
- **和遊戲的衝突**：遊戲與首頁打磚塊的鍵盤監聽不要吃掉 ⌘K 和 `/`；搜尋面板開著時，方向鍵、空白鍵、Enter 不要傳進遊戲。

### 6.2 索引範圍

- 內容要包在 `data-pagefind-body`，並帶 `data-pagefind-meta="title:<不含品牌詞的標題>"`（`BaseLayout.astro:167-172`，用 `display: contents`，不影響排版）。
- 只要全站有一頁用了 `data-pagefind-body`，其他沒加的頁就全部不進索引，而且不會報錯。
- 舊版索引 208 頁（實測，`dist/pagefind/pagefind-entry.json`）。換殼後頁數變少就是漏了。
- 不在索引裡的：maze、pikmin-t3、`/sudoku/`、轉址頁、Google 驗證檔。
- `pagefind.yml` 排除 `.katex`，因為 KaTeX 留下的原始 LaTeX 會變成雜訊。

### 6.3 建置

- `npm run build` 是 `astro build && pagefind`，少了後半段搜尋就會壞。
- 執行時動態載入 `/pagefind/pagefind.js`（`:284-285`），`astro.config.mjs:81-87` 的 rollup external 要保留。
- dev 沒有索引，會顯示提示，屬正常。要測搜尋請 build 後用 preview。
- 延遲 160 毫秒、最多 8 筆（`:246-247`）。

### 6.4 分組

- `:237-267` 依網址第一段分組。舊缺漏：physics、oracle、sudoku 會落到「其他」；maze 被歸到遊戲，新決定是歸「學」。

---

## 7. 外部資源

| 資源 | 用在哪 | 限制 |
|---|---|---|
| Google Analytics | BaseLayout、maze | 見 4.7 |
| KaTeX CSS 0.16.9（jsdelivr，含 SRI） | 所有 BaseLayout 頁（`BaseLayout.astro:118`） | 見下方 |
| Google Fonts「Rye」 | 全站，`src/styles/global.css:1` | 只有舊品牌字用到 |
| Google Fonts「Inter」 | 只有 `SudokuAppLayout.astro:42` | 其他頁宣告了 Inter 卻沒載入，實際是系統無襯線字 |
| TF.js 4.22.0 | `src/pages/game/stairs.astro:11` | 程式只認 `window.tf` |
| TF.js 4.17.0 | `src/pages/tools/digit-recognition/index.astro:63` | 同上 |
| CARTO 深色圖磚 | `src/pages/tools/parking/_ParkingMap.tsx:15` | 見下方 |
| Cloudflare Turnstile、留言 Worker | 留言 | 見第 5 段 |
| Google Colab、GitHub | 程式實驗室的外連 | 見 3.5 |
| Google Maps | 停車頁外連（`src/lib/parking/geo.ts`） | 只是連結 |

**KaTeX**
- 30 頁自己 import npm 版的 CSS（0.16.47）：線代 6、微積分 6、機率統計 6、物理 6 課、電波 6 課。
- 只靠 CDN 那份的是三篇文章：breakout-ai、phaser-physics-gotcha、traffic-flow-simulation。
- HTML 由 0.16.47 產生，CSS 卻是 0.16.9，版本不一致。新外殼改用 npm 版比較好，但要記得這三篇文章也要載到。

**CARTO 圖磚**
- key 寫在原始碼裡，是公開的，鎖 referer。實測：referer 是 `https://wemee.github.io/` 時 200；localhost 或沒有 referer 時 403。本機看不到地圖屬正常。
- 不要加 `referrerpolicy="no-referrer"` 之類的設定，正式站也會跟著壞。
- 地圖上的 OpenStreetMap 和 CARTO 標示必須保留。

**本地檔案**
- `/tools/qrcode/jsQR.min.js`、`/tools/qrcode/qrcode-generator.min.js`（`src/pages/tools/qrcode/index.astro:26-27`）。
- `/assets/games/player-sprite.png`（phaser-demo）。
- `public/libs/cropperjs/`：站內沒有任何引用（實際用的是 npm 的 `react-cropper`）。
- `heic-to`、`utif` 是動態載入（`src/lib/image.ts:43,50`），不要改成靜態 import，會讓頁面變很肥。

**「資料不上傳」的承諾**
- 寫在頁尾（`Footer.astro:10`）、首頁和各工具頁。工具頁唯一的 fetch 是 `src/lib/notepad/clipboard.ts:133`，讀的是圖片本身。翻新不可加入會上傳使用者內容的東西。
- 手寫辨識頁寫「不需網路」，但 TF.js 來自 CDN，嚴格說不成立。改成 npm 版或改文案都可以。

---

## 8. 測試

四支在 lane1 實跑，全部通過，跑完工作目錄乾淨。

| 指令 | 結果 |
|---|---|
| `npm run test` | 4 檔、115 個測試通過 |
| `npm run check:physics` | 全部通過 |
| `npm run check:rf` | 全部通過 |
| `npm run check:links` | 41 篇、25 個 related 連結通過 |

原則：可以搬檔案、改匯入路徑，**不可以放寬數值斷言**。

### 8.1 `npm run test`

設定在 `vitest.config.ts`：jsdom、只收 `src/**/*.test.ts`（不含 `.tsx`）、別名 `@`。

| 測試檔 | 依賴的檔案 | 守什麼 |
|---|---|---|
| `src/lib/face/geometry.test.ts` | `geometry.ts`、`emotions.ts` | 13 個表情參數、每種表情都畫得出來 |
| `src/lib/parking/geo.test.ts` | `geo.ts` | 停車紀錄解析、上限、座標格式 |
| `src/lib/notepad/clipboard.test.ts` | `clipboard.ts` | 貼上清理、複製格式 |
| `src/lib/games/artillery/ArtilleryCore.test.ts` | `artillery/` 的 Core、config、stage、terrain、random，加 `ArtilleryAgent.ts` | 彈道、傷害、回合、AI 命中率區間、關卡成長、震退 |

### 8.2 `npm run check:physics`

`scripts/physics-check/run.ts:25-35` 從 `@/lib/physics/` 匯入八個檔。它直接讀寫下面的成員，**包含 private**：

| 檔案 | 用到的成員 |
|---|---|
| `fft` | 匯出的函式 |
| `CoupledOscillatorScene` | omega1、omega2、modeEnergies、localEnergies、setK、setKc、setMass、setPreset(`in-phase`、`anti-phase`、`push-one`)、t |
| `UncertaintyScene` | deltaK、deltaX、meanK、setK0、setMode(`gaussian`、`square`、`double`)、setWidth |
| `TunnelingScene` | analyticT、applyPreset、partition、setBarrierWidth、setV0、step、updateProb |
| `BellScene`（含 `TSIRELSON_BOUND`） | currentS、run、setAngle、setMode(`quantum`、`hidden`、`best`)、sigmaS |
| `DoubleSlitScene` | counts、fire、pdf、setSeparationMm、setSlitWidthMm、setWavelengthNm、setWhichPath |
| `IsingScene`（含 `T_CRITICAL`） | alignUp、chart、clearCurve、energy、magnetization、randomize、recordPoint、setTemperature、spins、startAutoSweep、sweep；選項 chartCanvasId |
| `ResonanceScene` | width、height、setDamping、setDriveFrequency、step |

每個 scene 還要有 `draw` 和 `destroy`，並且在零尺寸畫布上不會爆。

### 8.3 `npm run check:rf`

`scripts/rf-check/run.ts:15-30` 從 `@/lib/rf/` 匯入：

| 檔案 | 用到的成員 |
|---|---|
| `radio` | fsplDb、rangeKmForLoss、noiseFloorDbm、wavelengthM、fresnelRadiusM、fresnelParameter、knifeEdgeLossDb、shannonCapacity、dbToLinear、solveLink、RADIO_PRESETS |
| `LinkBudgetScene` | applyPreset、result、setBudgetField、snapToMaxRange |
| `AntennaArrayScene` | setElements、setSpacing、setSteer、setTaper、stats |
| `FresnelScene` | geometry、setEarthCurvature、setFrequency、setLinkKm、setObstacleFraction、setObstacleHeight、setRxHeight、setTxHeight、solveForClearance |
| `MultipathScene` | chart、meanPower、setFrequency、setKFactor、setLineOfSight、setScatterers、setSpeed、stats、track；選項 statsCanvasId |
| `ShannonScene` | applyPreset、setBandwidth、setSnr |
| `InverseSquareScene` | setDistance |
| `MeshScene` | chart、clearComparison、runComparison、setMode、sim、width、height；選項 chartCanvasId |
| `MeshSim` | MeshSim、compareModes、MESH_MODES |

### 8.4 新 scene 要能在假 DOM 裡跑

- 兩支腳本用 `scripts/physics-check/domstub.ts`，只有 `getElementById`、`createElement`、`addEventListener`、`devicePixelRatio`、`ResizeObserver`、`requestAnimationFrame`。
- **沒有** `getComputedStyle`、`matchMedia`、`querySelector`、`documentElement`、`Path2D`、`Image`。新 scene 如果從 CSS 變數讀顏色，或查 `prefers-reduced-motion`，要先判斷有沒有這個函式，或替 stub 補上。
- 建議把物理計算抽成不碰畫面的檔案，讓腳本改匯入它，畫面就能自由重寫。
- `src/lib/math/Canvas2DBase.ts` 有 29 個 scene 繼承。它特別處理過兩件事：不把畫布寬度寫死、零尺寸時跳過繪製。重寫時要保留。

### 8.5 沒有測試守著的

所有數學 scene、N 體、交通流、下樓梯、貪吃蛇、俄羅斯方塊、塔防、戰術、狼煙、兩個數獨。改這些的邏輯要自己補測試或實際玩過。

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

新頁如果同時載入 `global.css`，也會被這些規則影響。新外殼應該完全不載入它。

### 9.3 顏色變數

- `base-*`、`accent-*`、`sudoku-*` 出現在 103 個檔案、2422 行，最多的是狼煙、換底、影像工具、N 體。
- `base-200` 沒有定義，用了等於沒寫，出現在 18 個檔案。翻新時會看到「本來就沒效果」的 class，不用還原。
- 程式碼裡也有直接寫死的 Solarized 色碼，約 32 個檔案，主要是 canvas 繪圖。換主題只改 CSS 變數不會影響它們。

### 9.4 文章內文依賴的樣式（內文不可改，所以一定要提供）

- `lora-meshtastic-intro.md:140,143,146` 用 accent red、yellow、cyan。
- `meshtastic-broadcast-storm.md:137,138,142,188,198,199,235,264,265` 用 base-900 和 accent。
- 閱讀主題必須定義：`--color-base-50、300、400、500、600、800、900`，`--color-accent-red、yellow、cyan、violet`。
- `src/pages/blog/[...slug].astro` 的 `.mesh-*` 整組樣式（:163 起，含動畫和減少動態的規則）要一起搬：`mesh-fig`、`mesh-packet`、`mesh-ping`、`mesh-bar`（及 `-lora`、`-a`、`-c`）、`mesh-crash`，還有裡面的 `t-sm`、`t-hi`、`t-cy`、`t-rd`、`t-yl`、`node`、`node-on`、`link`、`link-cy`、`link-dash`、`box`。
- 程式碼區塊是 Shiki github-dark 的行內色，不要替 `pre` 設背景，以前因此出現過白底白字。

### 9.5 其他共用樣式

| 檔案 | 誰用 |
|---|---|
| `src/styles/calculus.css`（`.calc-*`） | 微積分 6 頁 |
| `src/styles/linalg.css`（`.vec-input`、`.m-input`、`.p-cell` 等） | 線代 6 頁 |
| `src/styles/probstat.css`（`.ps-*`） | 機率統計 7 頁 |
| `src/styles/physics.css`（`.phy-*`） | 物理首頁、6 課、N 體、交通、電波 7 頁 |
| `src/styles/game-common.css` | 打磚塊、下樓梯 |
| `src/styles/pachinko.css` | 柏青哥 |
| `src/components/ui/index.ts` | 按鈕、輸入框、卡片的共用 class 字串，加 Modal、Tabs |

- Bootstrap 的 class 只剩 `src/components/face/OracleDemo.tsx`（`btn` 系列）和 `src/pages/game/sudoku/index.astro`（`container mt-5`）在用。
- 程式實驗室的 `prose prose-invert` 沒有效果，因為沒裝 typography plugin。
- `SudokuAppLayout.astro` 的 `* { margin: 0; padding: 0 }` 會蓋掉 Tailwind 間距，是舊 bug。

### 9.6 遊戲類別綁死的元素 id

`StairsGame.ts`、`BreakoutGame.ts` 直接用 id 抓元素，重寫頁面時少一個就會壞：
- 共用：`gameCanvas`、`startBtn`、`aiStartBtn`、`restartBtn`、`scoreDisplay`、`finalScore`、`aiIndicator`。
- 下樓梯另外要 `highScore`，頁面自己的 script 還要 `rlAiStartBtn`、`rlAiLoadingInfo`（`stairs.astro:60-61`）；打磚塊另外要 `nextLevelBtn`、`livesDisplay`、`levelDisplay`、`winScore`。
- 顯示與隱藏靠 `.hidden` class（`src/lib/games/GameUtils.ts` 的 `showOverlay`、`hideOverlay`），新主題要有這個 class。
