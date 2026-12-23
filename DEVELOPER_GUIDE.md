# 開發者指南 (Developer Guide)

本文件旨在協助開發者快速上手本 Astro 專案，並規範開發流程以確保程式碼品質與網站一致性。

## 1. 快速啟動 (Quick Start)

開啟終端機 (Terminal)，進入專案根目錄後執行：

```bash
# 啟動開發伺服器 (包含編譯與 Hot Reload)
npm run dev -- --host
```

- 預設網址：`http://localhost:4321`
- 加上 `--host` 可允許局域網外部連接（方便手機測試）。
- **注意**：請勿使用 Python SimpleHTTPServer，因為 `.astro` 檔案需要 Node.js 即時編譯才能運作。

如果你需要預覽最終打包後的結果：
```bash
npm run build
npm run preview
```

---

## 2. 專案結構 (Project Structure)

核心目錄與用途說明：

- **`src/pages/`**：路由頁面。
    - `/game/`：遊戲類頁面。
    - `/math/`：數學工具頁面。
    - `/tools/`：其他實用工具。
- **`src/components/`**：可重用的 UI 組件 (全站外殼在 `shell/`：`Bar.astro`, `Search.astro`, `Foot.astro`…)。
- **`src/layouts/`**：頁面佈局模版 。`SiteShell.astro` 是全站薄外殼；`BaseLayout.astro` 是還沒翻新的舊頁面用的版本。
- **`src/lib/`** (New)：純邏輯與類別庫。
    - `/math/`：存放數學工具的核心邏輯 (如 `VectorVisualizer.ts`)，將計算與繪圖從 UI 中抽離。
- **`src/styles/`** (New)：全站通用樣式。
    - `global.css`：定義共用的 Utility Classes。

---

## 3. 開發規範與 SOP (Standards & Procedures)

### ✨ 新增頁面檢查表 (New Page Checklist)
**每次新增一個新功能或頁面時，請務必執行以下檢查：**

1.  **建立頁面**：在 `src/pages/` 下建立 `.astro` 檔案。
2.  **套用 Layout**：用 `<SiteShell>`（或該區的 layout）包覆內容，帶上 `title`、`description`、`workId`。
3.  **作品清單 [重要!]**：
    - 在 `src/data/works.ts` 加一筆。各區列表、搜尋、接著玩都由它產生，不用再改選單。
4.  **入口列表 (Index)**：
    - 如果是數學工具，請更新 `src/pages/math/index.astro` 的列表。
    - 如果是遊戲，請更新 `src/pages/game/index.astro`。
5.  **樣式一致性**：
    - 若需要深色半透明卡片，請使用 `class="card card-glass-dark"` (定義於 `global.css`) 以確保全站視覺統一。

### 🎨 樣式指南 (Style Guide)
- 本站主要使用 **Bootswatch Solar** 主題。
- 自定義樣式請優先寫在 `src/styles/global.css`，避免 Inline Style。
- **`.card-glass-dark`**：全站通用的高對比半透明卡片，適用於解釋說明區塊。

---

## 4. 發佈策略 (Release Strategy)

本專案採用 **Feature Branch** 開發模式，以維持 `main` 分支的穩定性。

### 開發流程
1.  **開分支**：為每個新功能創建分支 (e.g., `feature/dot-product-viz`)。
2.  **開發與提交**：在分支上進行開發。
3.  **合併發佈 (Release)**：

```bash
# 1. 切換回主分支並更新
git checkout main
git pull

# 2. 合併功能分支
git merge feature/your-feature-name

# 3. 檢查內容與連結 (works.ts 有加了嗎？)
npm run build && npm run check:site

# 4. 推送上線
git push

# 5. (可選) 刪除已合併分支
git branch -d feature/your-feature-name
```

## 1. 啟動開發伺服器

開啟終端機 (Terminal)，進入專案根目錄後執行以下指令：

```bash
npm run dev -- --port 4321 --host
```

### 參數說明：
- `npm run dev`：執行 Astro 開發模式。
- `--`：確保後面的參數能正確傳遞給 Astro。
- `--port 4321`：指定使用 4321 端口。
- `--host`：允許局域網外部連接（方便手機測試）。

## 2. 為什麼不能用 `python3 -m http.server`？

在開發過程中 **不能** 直接用 Python 的伺服器取代 `npm run dev`，原因如下：
- **需要編譯**：Astro 的 `.astro` 檔案需要經由 Node.js 進行即時編譯，瀏覽器才看得懂。Python Server 只會傳送原始碼，導致網頁無法運作。
- **Hot Reload**：`npm run dev` 支援存檔即時更新，Python Server 則無此功能。

**例外情況**：如果您執行了 `npm run build` 並產生了 `dist/` 資料夾，您可以在 `dist` 目錄內使用 Python Server 來預覽最終成品。

---

## 3. 關閉服務

### 正常關閉（推薦）
在運行服務的終端機視窗中直接按下快捷鍵：
`Ctrl + C`

### 強制關閉（若端口被佔用）
如果服務沒關好導致 4321 端口被佔用，可以執行：
```bash
lsof -ti:4321 | xargs kill -9
```

---

## 3. 常用路徑
- **遊戲頁面**：`src/pages/game/`
- **部落格文章**：`src/content/blog/`
- **共用組件**：`src/components/`

---

## 🚀 發佈策略與排程 (Release Schedule)

為了最大化 SEO 效益（滴灌式行銷）並維持網站活躍度，我們採用 **Feature Branch 排隊發佈** 的策略。
**核心原則**：不要一次性發佈大量內容。每次發佈一篇，並在發佈下一篇時，回頭更新上一篇的「下集待續」連結。

### 📅 目前待發佈清單 (Release Queue)

| 順序 | 預計內容 | 分支名稱 (Branch) | 發佈內容與操作重點 |
| :--- | :--- | :--- | :--- |
| **1 (Next)** | Blog Part 2: Creation | `feature/blog-part2` | 1. 確保 Part 1 文末的連結已從純文字改為超連結。<br>2. 發佈 Part 2 文章。 |
| **2** | Blog Part 3: Agency | `feature/blog-part3` | 1. 確保 Part 2 文末的連結已從純文字改為超連結。<br>2. 發佈 Part 3 文章。 |
| **3** | (Future Games/Tools) | `feature/xxx` | (以此類推，新功能建議先開分支) |

### 🛠️ 發佈操作指引 (SOP)

當決定要發佈下一個功能時，請執行以下步驟：

```bash
# 1. 切換回主分支並更新
git checkout main
git pull

# 2. 合併下一個順位的功能分支 (例如發佈 Part 2)
git merge feature/blog-part2

# 3. 檢查內容與連結是否正確 (重要！檢查上一篇的連結是否生效)
npm run dev

# 4. 推送上線
git push

# 5. (可選) 刪除已合併的分支
git branch -d feature/blog-part2
```
