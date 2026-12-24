---
title: "推上去，什麼都沒發生"
pubDate: 2026-01-09
updatedDate: 2026-12-24
description: "搬家那晚推了兩次，GitHub Actions 沒有跑，也沒有報錯。同一個網站後來還有一排按鈕，滑過去該變的顏色壞了四個月，一樣沒有半個紅字。"
author: "wemee (with AI assistant)"
tags: ["astro", "github-pages", "web-development", "migration", "debugging"]
related: ["/"]
---

2026 年 1 月 9 日 21:37，我把搬好家的網站推上 GitHub。Actions 沒有跑。沒有紅色的叉，沒有警告，部署紀錄的最後一筆還是 2025 年 12 月 12 日。21:53 又推了一次，一樣安靜。

那天我花了幾個小時，把這個網站從純靜態 HTML 搬到 Astro。搬之前，每一頁都要複製貼上同樣的 `<head>` 和導覽列，改一個 CSS 連結就要改所有檔案。最後擋住我的是自動部署的設定檔。22:31 推上去的[修正](https://github.com/wemee/wemee.github.io/commit/7ea0396ad1df1be91672035436d76e27fcd12642)只改一個字：

```diff
 on:
   push:
-    branches: [master]
+    branches: [main]
```

20 秒後，部署紀錄多了一筆。我的分支叫 `main`，設定檔寫 `master`，完全是自己的疏忽。

## 它為什麼不說

`branches: [master]` 的意思是「有人推 `master` 再叫我」。這個 repo 也真的有一條 `master`，2023 年之後就沒再動過，所以這行設定一點毛病都沒有。我推的是 `main`，不關它的事。

GitHub 其實第一次就讀到了這個檔案。用 API 查，這個 workflow 的建立時間是 21:37:02，就在我推上去的下一秒。它登記好，然後照我寫的，什麼都不做。

它也沒辦法替我擔心。翻新這個網站時，改到一半的東西推在另一條分支上，不管推幾次，部署同樣一次都沒跑，而那是故意的。兩種情況在 GitHub 看來一模一樣。

那晚會安靜得那麼徹底，還跟一個開關有關，翻遍 commit 也看不到：repo 的 Settings → Pages 裡的 Source。搬家前它選的是分支，推了 `main`，GitHub 就自己發佈。要照自己的設定檔部署，得改選 GitHub Actions（[官方步驟](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)）。舊的發佈方式連失敗都會留紀錄，這兩次推送卻一筆也沒有，所以推之前，開關應該已經切過去了。舊的那條路關了，新的這條在等 `master`。

## 壞了四個月的綠色

1 月 17 日，我把[圖片處理](/tools/image-lab/)和證件照的裁切器併成同一個元件，顏色改用參數傳：圖片處理是藍的，證件照是綠的。滑鼠移到比例按鈕上，外框要跟著變色。這條原本整串寫著 `hover:border-accent-blue`，併完變成：

```js
`border-base-600 text-base-400 hover:${accent.border}`
```

瀏覽器拿到的 class 名稱是對的，但沒有對應的 CSS。Tailwind 把原始碼當純文字掃，只認得完整寫出來的名稱，[不會替你把字串接起來](https://tailwindcss.com/docs/detecting-classes-in-source-files)。build 照樣成功，外框一直是灰的。

把當時各版的原始碼重新餵給 Tailwind，那條規則在不在，是這樣：

| 版本 | 藍色 | 綠色 |
|---|---|---|
| 1/17 合併前 | 有 | 還沒用到 |
| 1/17 合併後 | 沒有 | 沒有 |
| 5/21 | 有 | 沒有 |
| 5/23 改成整串寫死 | 有 | 有 |

5 月 21 日，藍色自己好了，裁切器的程式一行都沒改。是[線性代數](/math/linalg/)新做的換頁按鈕剛好寫了一整串 `hover:border-accent-blue`，Tailwind 掃到，規則就有了。綠色沒有這種運氣，一直壞到兩天後檢查工具頁才被抓到。那是舊版，[現在的證件照](/tools/id-photo/)已經整個重做。

## 讓它叫

這兩次出錯都沒有多出任何東西，等紅字是等不到的。只能反過來問：該有的，在不在？

```bash
# 推完等幾秒：這個 commit 觸發了什麼？
# 印出 no runs found 就是沒人理你
gh run list --commit "$(git rev-parse HEAD)"

# build 完：這個 class 真的產生了嗎？
# 有就印出 CSS 檔名，什麼都沒印就是沒有
grep -rlF 'hover\:border-accent-green' dist/_astro/
```

要問的東西一多，就列成清單。翻新這個網站之前，舊站的 216 個網址先存成一個文字檔，上線前跑 `scripts/check-site.mjs` 一個一個對：

```js
for (const route of baseline) if (!isFile(path.join(DIST, route))) fail(route, '舊網址不見了');
```

少一頁就印出是哪一頁，結束碼是 1。連 `dist/` 都沒有的時候，它也算失敗。要是把「沒東西可查」當成「沒有問題」，這支檢查自己就會是第三個例子。
