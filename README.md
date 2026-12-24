# wemee.github.io

這是 [wemee.github.io](https://wemee.github.io) 的原始碼倉庫。
這是一個基於 **Astro** 構建的現代化個人網站，專注於效能與簡潔的設計。

## 🛠️ Tech Stack

- **Framework**: [Astro](https://astro.build/) - 為速度而生的網頁框架。
- **Styling**: Vanilla CSS / Scoped CSS
- **Deployment**: GitHub Pages

## 🚀 本地開發 (Local Development)

如果你需要在本地端運行此專案，請按照以下步驟操作：

### 1. 安裝依賴 (Install Dependencies)

```bash
npm install
```

### 2. 啟動開發伺服器 (Start Dev Server)

```bash
npm run dev
```

成功啟動後，請在瀏覽器中開啟 `http://localhost:4321` 預覽網站。

## 📦 建置與部署 (Build)

若要產生靜態檔案（位於 `dist/` 目錄）：

```bash
npm run build
```

推上 `main` 會自動部署，見 `.github/workflows/deploy.yml`。

## 檢查

| 指令 | 看什麼 | 什麼時候跑 |
|---|---|---|
| `npm run test` | 規則、計算、版面與文案的測試 | 每次改完 |
| `npm run test:sim` | 平衡與統計模擬，要好幾分鐘 | 改了遊戲規則或 AI |
| `npm run check:types` | 型別（`.astro` 也看），只列錯誤 | 改了 TypeScript；不在 build 裡，要自己跑 |
| `npm run check:physics`、`check:rf` | 物理與電波的數值 | 改了那兩區的算式 |
| `npm run check:site` | `dist/` 裡的舊網址、SEO、站內連結與尾斜線、簡體字 | `npm run build` 之後 |

- 留言的後端是另一個專案，型別在 `workers/comments` 裡跑它自己的 `npm run check:types`。
- 程式實驗室的格子還有一支要開真的瀏覽器的檢查（`src/lib/lab/live/check-cells.mjs`），用法在 `src/components/lab/README.md`。

## 字體

大字用的字體只留頁面上真的有的字，整套幾 MB 的中文字體切完剩幾 KB。每一份從哪套字切、收哪些字，都寫在 `scripts/fonts/table.ts`，字是從原始碼抓的。

**改了大字的文案、加了作品或文章就重切**，不然缺的字會變成系統字體。忘了的話 `npm run test` 會說缺哪幾個字：

```bash
npm run fonts            # 全部，幾秒鐘
npm run fonts tetris     # 只切檔名有 tetris 的
```

要有 [uv](https://docs.astral.sh/uv/)，切字的 fonttools 由它帶。來源字體第一次會下載到 `node_modules/.cache/fonts`（約 110 MB），不進 repo。
