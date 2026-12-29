# 電線桿資料

`/tools/pole/` 用的 `public/pole/*.bin`，從台電開放資料
[台灣電力公司電桿坐標及桿號](https://data.gov.tw/dataset/33305)（政府資料開放授權條款第 1 版，每月更新）壓出來。
目前這份是 2026-12 下載的，297 萬根壓成 6.2 MB，依桿號第一個字母分檔，頁面用到哪一塊才下載哪一塊。

重做（要 `uv`，不用環境變數；CSV 約 316 MB，不要放進 repo）：

```bash
curl -o /tmp/poles.csv https://service.taipower.com.tw/data/opendata/apply/file/d077006/all.csv
uv run scripts/pole/pack.py /tmp/poles.csv
npx vitest run src/lib/tools/pole
```

- 會一起重寫測試用的抽樣 `src/lib/tools/pole/poles.fixture.json`。
- 換算參數在 `pack.py` 和 `src/lib/tools/pole/grid.ts` 各有一份，要一起改。
- 金門（Z）、馬祖（S）的參數沒有官方文件，是拿這份資料的實際座標反推的，兩區都有 97% 以上在 10 公尺內。
- 頁面上寫的「297 萬根」「一半差不到 8 公尺、九成 20 公尺內」是這支程式印出來的，換資料後要核對。
