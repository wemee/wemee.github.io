# AI Agent 八堂課：給瀏覽器用的錄音

`/lab/agent/` 的八格播放的是真的模型回答。瀏覽器跑不動 1.5B 的模型，所以在 Mac 上先錄好，存成 `src/lib/lab/agent/*.json`。

| 檔案 | 做什麼 | 要什麼 |
|---|---|---|
| `record.py` | 重錄。工具、提示和解析直接取自 notebook，改了 notebook 就要重錄那一課 | Apple Silicon（mlx-lm），八堂約 20 分鐘 |
| `previews.py` | 重畫 `public/lab/agent/from-scratch/*.webp`，數字讀同一批錄音 | matplotlib |

指令寫在兩個檔案的開頭。模型是沒量化的 Qwen2.5-1.5B-Instruct；第 08 課多了 0.5B 和 4-bit 的 3B。

瀏覽器裡真的在算的：計算機、數字數、時鐘、解析器（`src/lib/lab/agent/tools.ts`，和 notebook 的 Python 對過）、06 的餘弦、08 的給分。

重錄之後跑 `npx vitest run src/lib/lab/cells/agent`。課文引用的數字（72 種、23 次、5888 → 4889 → 698.43……）都鎖在測試裡，紅了就要一起改課文。
