# 程式實驗室 `/lab` — 交接文件

給未來的 agent：這份說明 `/lab` 的架構。**要加或改一堂課的互動格，先讀 `src/components/lab/README.md`。**

## 這是什麼

80 堂課、10 個模組、8 條軌道。每堂課有兩個分身：

1. **網頁**：第一屏是一格真的能改的程式碼（LiveCell），改了 Out 立刻重算。下面接課文。
2. **notebook**：repo 裡的 `.ipynb`，從 GitHub 在 Colab 打開，完整版在那裡。

**GitHub-backed Colab。** Colab 透過 `colab.research.google.com/github/wemee/wemee.github.io/blob/main/notebooks/...` 直接從 `main` 開檔，不經過任何人的 Google Drive。

> **Colab 按鈕只有在 notebook 已 push 到 `main` 後才會通**，分支上的 notebook 會 404。

## 網址（4 層，不能改）

```
/lab/                             一格投票的程式 ＋ 十個模組的現場（錨點 #foundations #ml-core #deep-applications）
/lab/python/                      軌道。只有一個模組的軌道直接攤開八堂課
/lab/python/matplotlib/           模組
/lab/python/matplotlib/01-basics/ 課程
```

## 檔案地圖

```
src/components/lab/README.md      ← 怎麼加一格：標記、參數、Out、畫圖工具、規矩
src/layouts/LabLayout.astro       ← 外殼＋字體＋檔案總管＋路徑；走過的課在這裡填執行編號
src/styles/themes/lab.css         ← 整區的樣式（一格的長相、課文排版、Shiki 換色、手機版）
src/components/lab/
  LiveCell.astro                  ← 一格：In / Out / 提示字元 / 說明
  Files.astro                     ← 左邊的檔案總管（手機收成一條路徑）
  Scene.astro                     ← 模組現場：滑到才開始算，離開就停
  ModuleHead / ModuleList / Runs / Notebook.astro

src/lib/lab.ts                    ← colabUrl / githubUrl、getLessons、onPaper（哪些預覽圖不能翻成深色）
src/lib/lab/
  cells.ts                        ← 課程 id → 互動格（import.meta.glob，只載自己那個）
  cells/<track>/<module>/<lesson>.ts   ← 一堂課一格
  home.ts                         ← 首頁那一格
  live/                           ← 引擎：params → parse → render（伺服器）→ mount（瀏覽器），hit 決定點到誰，out 是畫布，runs 是執行編號
                                    check-cells.mjs 在真的瀏覽器裡把每一格操作一遍（用法寫在檔頭）
  thumbs/                         ← 十個模組的現場。public/works/lab-*.webp 也是同一批函式畫的
  plot.ts colors.ts               ← 畫圖工具與顏色
  mpl.ts                          ← matplotlib 那八堂共用的白紙：框、刻度、圖例、豆腐、縮圖要多高
  torch.ts corpus.ts cartpole.ts diffusion.ts   ← 跟 notebook 對得起來的小零件
  notebook.ts                     ← 建置時讀 .ipynb（課程頁底下那份完整程式碼）

src/data/labTracks.ts             ← 軌道、模組、三站、先修
src/content/lab/<track>/<module>/<NN>-<slug>.md   ← 課文與 frontmatter
notebooks/<track>/<module>/<NN>-<slug>.ipynb      ← notebook（不進 dist）
public/lab/<track>/<module>/*.webp                ← 預覽圖（gen_previews.py 產生）
```

## 幾個不明顯的決定

- **黃色只給可以動的地方。** 連結是藍的，選取、標題都不准用黃。使用者只要學一次。
- **執行編號**存在 localStorage `wemee:lab:runs`＝`{ v: 1, data: { n, at: { 課程 id: 編號 } } }`，全區共用一個計數器，跟真的 notebook 一樣。停手 0.3 秒才算一次。沒有互動格的課，按 Colab 或讀到底就算走過。
- **結論等使用者碰過才說**（`out.say`）。自動示範時不能先爆雷，那個位置先放邀請（`invite`）。它在程式碼和圖中間，不在圖下面：拖的時候眼睛就在那裡，放下面會掉出第一屏。
- **點到誰由 `live/hit.ts` 算，不靠 CSS**：給離落點最近的那個黃字。以前用透明的偽元素撐觸控範圍，折行、`opacity`、浮在上面的滑軌都會讓它默默失效。
- **拖曳時的刻度只給看**（`pointer-events: none`），放手就收，不會蓋住隔壁的字。滑鼠拖的時候放在那一行的字尾，手指拖的時候放在上面。只點一下數字就走一格，不想拖或不能拖的人也改得動。
- `[最矮, 最高]` 的圖會自己長到第一屏的底；手機網址列收合時不重算，免得圖跳動。
- **預覽圖用 CSS 翻成深色**（`.shot`）；熱圖與照片翻了會壞，列在 `onPaper`。python 那一軌本來就是白紙，不翻。
- 課文的程式碼靠 Shiki 的 github-dark，再用 `lab.css` 依 token 顏色換成這一區的色。換 Shiki 主題的話那幾行要跟著改。

## 內容 schema（`src/content.config.ts` 的 `lab` collection）

```
title, description（TL;DR，同時餵 SEO 與卡片）,
track, module, order（模組內排序）,
notebook（相對 notebooks/ 的路徑）, preview（webp 路徑）,
difficulty（入門|進階|專題）, tags[], updated?, draft?,
related[]（跨軌道相關課程，值是其他課的 collection id，如 'cv/deep-vision/07-grad-cam'）
```

**跨軌道交叉連結（`related`）**：課程 frontmatter 的 `related: ["<track>/<module>/<slug>", …]` 會在課程頁
最後面列出「同一件事，在別的軌道」。
連結**手動雙向維護**（兩課各自列對方）。改 related 對應請編 `src/content/lab/**/*.md` 的 frontmatter；
id 打錯建置會失敗。已連的概念對：Grad-CAM↔SHAP、RL↔AI Agent、
cross-attention↔self-attention、遷移學習/CNN/正則化(CV↔pytorch)、部署 08(CV↔RL↔Diffusion)、資料科學↔sklearn。

軌道/模組的 metadata 不放 frontmatter，集中在 `labTracks.ts`。課程靠 `track`/`module` id 對應回去。

## 如何擴充

### 新增一堂課（到既有模組）
1. 寫 notebook：`notebooks/<track>/<module>/<NN>-<slug>.ipynb`
   - markdown 與程式碼註解用**繁中**；圖**內**標籤用英文（中文字型在 matplotlib 06 才教）
   - 寫完用 venv 執行嵌入輸出（見下）
2. 在 `gen_previews.py` 加一個 `lesson_NN_slug()` 函式產預覽圖，跑一次
3. 寫內容頁：`src/content/lab/<track>/<module>/<NN>-<slug>.md`（frontmatter `order: NN`、`notebook:`、`preview:`）
4. 寫互動格：`src/lib/lab/cells/<track>/<module>/<NN>-<slug>.ts`（見 `src/components/lab/README.md`）
5. build 驗證 → commit + **push 到 main**（Colab 才會通）

上/下一課導覽、模組頁卡片都會依 `order` 自動排，**不用手動改任何索引頁**。

### 新增一個模組
在 `labTracks.ts` 對應 track 的 `modules` 陣列加一筆 `{ id, title, short, description }`，在 `src/lib/lab/thumbs/` 寫它的現場並登記到 `thumbs/index.ts`，再到 `src/pages/lab/index.astro` 的 `ROWS` 排位置（漏排會建置失敗），然後照上面新增課程。

### 新增一條軌道（例如 web / git / llm）
在 `labTracks.ts` 的 `tracks` 加一筆，附上 `modules`。路由、檔案總管、麵包屑會自己長出來；現場與首頁位置同上。再到 `src/data/works.ts` 加一筆（`area: 'lab'`），`/learn/`、搜尋、接著玩才會有它。

## 預覽圖產生流程（本機）

```bash
# venv 已建在 notebooks/.venv（matplotlib + nbconvert + ipykernel + pillow）
# 若不存在：uv venv notebooks/.venv --python 3.13
#          uv pip install --python notebooks/.venv/bin/python matplotlib nbconvert ipykernel pillow

# 產 matplotlib 和 scikit-learn 的預覽圖
notebooks/.venv/bin/python notebooks/gen_previews.py
# 其他軌的函式也在同一支，單獨呼叫
(cd notebooks && .venv/bin/python -c 'import gen_previews as g; g.boost_01_ensembles()')

# 執行 notebook 嵌入輸出（GitHub 渲染用）。需先註冊一次 kernel：
# notebooks/.venv/bin/python -m ipykernel install --user --name wemee-lab
notebooks/.venv/bin/python -m jupyter nbconvert --to notebook --execute --inplace \
  --ExecutePreprocessor.kernel_name=wemee-lab notebooks/<path>.ipynb
```

預覽圖規格：16:10、`FIGSIZE=(10.24,6.40)`、`DPI=110`、白底、webp。

## 慣例與決策

- **圖內文字語言（方案 A）**：matplotlib 01–05 圖內標籤用英文，讓 notebook 在 Colab 一鍵就能跑、不卡中文字型；說明文字與程式碼註解全繁中。中文字型設定留到第 06 課專門教，06 的預覽圖才用中文展示成果。
- **中文字型雷區**：`classic`、`seaborn-v0_8` 和它的 `-white`、`-darkgrid`、`-dark`、`-ticks`、`-whitegrid` 自己帶字型清單，會蓋掉設好的字型，所以字型設定一律放在 style context **裡面**（其他樣式不碰字型）。有些中文字型沒有 U+2212 的負號，`axes.unicode_minus=False` 設了保險。Colab 裝 `fonts-noto-cjk` 之後，matplotlib 3.10 以前只認得 `Noto Sans CJK JP` 這個名字（.ttc 只讀第一套，3.11 起才讀得到 TC），而且 import 之後才裝的要自己 `fontManager.addfont()`。`gen_previews.py` 的 `lesson_06` 是正確範例。
- **內文用純 `.md`**（不是 MDX）。互動的東西都在 LiveCell，課文只放散文。
- **部署**：push 到 `main` 自動觸發 GitHub Pages 部署。notebook 放 repo 根 `notebooks/`，不會進 dist。
- **動畫 notebook 不要嵌輸出**：`FuncAnimation` 的 `to_jshtml()` 會把每幀 base64 內嵌，一個 notebook 可膨脹到 ~16MB。動畫課改用 `nbconvert --clear-output --inplace` 清掉輸出再 commit（動畫本來就該在 Colab 跑才看得到）。靜態圖課才用 `--execute` 嵌入輸出。GIF/mp4 產物已 gitignore（`notebooks/**/*.gif`、`*.mp4`）。
- **多課用 builder 組 notebook，別手寫 JSON**：一次要產多個 notebook 時，別硬刻 `.ipynb` JSON（易錯、難 review）。用 `_nbgen.py` 的 `build_notebook([...cells], rel_path)`，每個 cell 用 `md("…")` / `code("…")` 描述，再跑 `nbconvert --execute --inplace` 嵌出輸出。sklearn 模組的 `gen_sklearn_1to4.py` / `5to8.py` 是範例。記得受 800 行寫檔上限約束，課程多時拆檔。
- **sklearn 在 venv**：`uv pip install --python notebooks/.venv/bin/python scikit-learn`（venv 由 uv 管，沒有 pip，別用 `python -m pip`）。執行 notebook 時 kernelspec 寫 `python3` 即可，不必指定 `wemee-lab`。

## 模組現況

全部 8 課/模組，皆已上線完整：

- **`python/matplotlib`**：01 入門 → 06 樣式與中文字型 → 07 動畫 → 08 與 pandas/numpy。
- **`ml/scikit-learn`**：世界觀 → 分類/決策邊界 → 迴歸 → Pipeline → 評估 → 非監督 → 樹模型 → 端到端實戰。
- **`ml/boosting`**：集成概念 → 梯度提升直覺 → XGBoost → early stopping → 調參 → LightGBM → SHAP → Kaggle 實戰。需 `xgboost`/`lightgbm`/`shap`。
- **`ml/pytorch`**：tensor/autograd → 神經網路 → 訓練迴圈 → CNN → 正則化 → GPU → 遷移學習 → 部署。需 `torch`/`torchvision`；用 MNIST/CIFAR/FashionMNIST（執行時下載到 `notebooks/**/data/`，已 gitignore）。
  04、06、07 的預覽圖要和 notebook 印的分數一致，由 `uv run notebooks/ml/pytorch/_web_data.py previews` 產生，不在 `gen_previews.py`。
- **`llm/from-scratch`**（獨立 `llm` 軌道）：tokenization → 預測下一字 → 自注意力 → Transformer → 訓練 → KV cache → SFT → DPO。從零手刻迷你 GPT。共用素材在 `notebooks/_llm_shared.py`（唐詩語料 `CORPUS` + 模型原始碼 `GPT_SRC`，以字串注入各 notebook）。
- **`agent/from-scratch`**（獨立 `agent` 軌道）：什麼是 agent/載入 Qwen → tool calling 本質 → 手刻 ReAct 迴圈 → 多工具與路由 → 記憶與摘要 → RAG agent → 多代理(planner+executor) → 實戰專案+免費 API sidebar。**手刻為主、本地 Qwen 為主、零框架。** 共用素材在 `notebooks/_agent_shared.py`（`LOAD_SRC` Qwen 4-bit 載入 + `chat()` 助手、`KB_SRC` 台灣常識 RAG 知識庫、`INSTALL`，以字串注入各 notebook）。

  ⚠️ **這軌道的 notebook 要載 Qwen（transformers + bitsandbytes 4-bit，CUDA-only），本機 Mac 跑不動。** 比照動畫課用 `--clear-output` 提交、留到 **Colab T4** 執行；提交時不嵌輸出。產生器：`gen_agent_1to4.py` / `gen_agent_5to8.py`（用 `_nbgen` builder）。
  - **互動格播放錄好的回答**：同一個模型在 Mac 上用 mlx-lm 錄，存在 `src/lib/lab/agent/*.json`。重錄與重畫預覽圖都在 `notebooks/agent/browser/`，改了 notebook 的提示或迴圈就要重錄那一課。
  - **迴圈一定要用 `one_step()` 只留第一個動作**。模型一口氣會把 Observation 和 Final Answer 都編完，只切 `"Observation"` 擋不住。
  - **07 的 `orchestrate` 要把前面的結果寫進下一步的問題**。每次 `run_react` 都是新對話，不寫它就去看時鐘、拿範例裡的 15-9 來算。

- **`rl/from-scratch`**（獨立 `rl` 軌道，2026-05-30 建置）：RL 世界觀 → 手刻 Q-learning → 手刻 DQN →
  stable-baselines3 → 手刻策略梯度 REINFORCE → 獎勵塑形/wrappers → 自訂環境(CatchEnv) → 端到端訓練 PPO。
  **手刻為主 + 必要時用 SB3。** 共用素材 `notebooks/_rl_shared.py`、產生器 `gen_rl_1to4.py`/`gen_rl_5to8.py`。
  notebook **無輸出提交**，留 Colab 跑（裝 gymnasium/SB3 + 訓練），本機 CPU 也跑得動，只是慢。
  八個互動格共用一隻企鵝（`src/lib/lab/rl/penguin.ts`）：它的東西是橘的，使用者能動的是黃的。遊戲規則、Q-learning、
  價值迭代、PPO 都在 `src/lib/lab/rl/`，08 那格真的在瀏覽器裡訓練。事先算好的東西有三份，改了規則就要重算：
  `public/lab/data/rl-*.bin`（`notebooks/gen_rl_nets.py`）、`plans.ts`、`bins.ts` 的 `TYPICAL`；`rl.sim.test.ts` 會全部重算一次對答案。
- **`cv/deep-vision`**（獨立 `cv` 軌道，2026-05-30 建置，2026-12 重做）：影像即張量 → CNN on CIFAR → 遷移學習 → 資料增強 →
  YOLO 物件偵測 → 影像分割 → Grad-CAM → 端到端分類器+部署。**業界現成套件取向**（ultralytics/timm/grad-cam）。
  素材 `_cv_shared.py`、產生器 `gen_cv_1to4.py`/`gen_cv_5to8.py`。訓練吃 GPU → **無輸出提交**留 Colab。**已 Colab 驗證 OK。**
  - 八堂的互動格看同一張照片（紅燈、機車、後座的狗，CC0）。模型與素材怎麼重做，看 `notebooks/cv/browser/README.md`；
    瀏覽器那一頭在 `src/lib/lab/cv/`，答案都和 PyTorch／torchvision／ultralytics 對過（`cv.test.ts`）。
- **`ds/data-analysis`**（獨立 `ds` 軌道，2026-05-30 建置）：流程 → 清理 → EDA → 視覺化 → 特徵工程 → 統計檢定 →
  分析→模型 → 端到端報告。用 seaborn Titanic 資料,最輕量的軌道(Colab 全內建)。素材 `_ds_shared.py`、
  產生器 `gen_ds_1to4.py`/`gen_ds_5to8.py`。**無輸出提交。已驗證 OK。**
- **`diffusion/from-scratch`**（獨立 `diffusion` 軌道，2026-05-30 建置，2026-12 重做）：世界觀 → 手刻 forward diffusion →
  手刻去噪 U-Net → DDPM/DDIM → 文字條件 CLIP → diffusers SD → img2img/inpainting/LoRA → 生成工具+上線。
  **手刻迷你 DDPM(MNIST)+ diffusers sd-turbo**。素材 `_diffusion_shared.py`(UNET/DDPM/TRAIN/DATA SRC)、
  產生器 `gen_diffusion_1to4.py`/`gen_diffusion_5to8.py`。訓練/SD 吃 GPU → **無輸出提交**留 Colab。
  - 排程是 1000 步的 β 除以 T 放大（`betas = betas * 1000 / T`）。少了這行終點還剩 36% 原圖，生出來的字又粗又破，不要拿掉。
  - 互動格的小模型在 `src/lib/lab/denoise/`（TinyUNet 手寫前向＋WASM 卷積）；模型、CLIP 分數、sd-turbo 圖、
    預覽圖怎麼重做，看 `notebooks/diffusion/browser/README.md`。改了 notebook 就用裡面的 `run_notebook.py` 整本跑一次。

curriculum 與每課重點見各 `.md` frontmatter 與 module 頁。**`agent` 軌道已上線**（commit 2018d00 推 main、線上部署）；owner 在 Colab T4 驗證 01/03/06 三課皆成功跑出輸出（涵蓋最易出包點：Qwen 載入、ReAct 格式、RAG+sentence-transformers），其餘五課同模式視為全軌道可跑。

## Road map — AI/ML 教學線（2026-05-29 與 owner 拍板）

教學弧線：**經典 ML → 深度學習 → 從零打造 LLM → AI Agent**。`ml` 軌道專注「模型訓練」主軸（M1–M3）；
LLM 與 Agent 因為夠大、性質不同，**各自獨立成軌道**。每模組做完整版（~8 課），比照 sklearn。
**M1–M3、`llm`、`agent` 四條軌道皆已建置完成（整條弧線到位）。`agent` 僅剩 Colab 執行驗證 + push 兩步。**

### `ml` 軌道（模型訓練主軸）— ✅ 全部完成
- **M1 `scikit-learn` 入門** — ✅ 已上線完整。
- **M2 `boosting` 梯度提升與集成學習** — ✅ 已上線。接續 M1 第 07 課（決策樹/隨機森林 bagging 已教過），
  主打 boosting：概念 → XGBoost → early stopping/調參 → LightGBM → SHAP → Kaggle 實戰。
- **M3 `pytorch` 深度學習入門** — ✅ 已上線。tensor/autograd → 神經網路 → 訓練迴圈 →
  CNN/MNIST → 正則化 → GPU → 遷移學習（CIFAR-10）→ 部署（save/load + ONNX/TF.js 概念）。

### `llm` 軌道（從零打造迷你 GPT，再對齊它）— ✅ 已上線
Karpathy「build GPT from scratch」路線：**不求強，求徹底理解內部機制**。模型刻意小（字元級、約 69 萬個參數），
Colab/MPS 幾分鐘跑完。tokenization → 預測下一字 → 自注意力 → Transformer → 訓練（唐詩語料）→
KV cache → SFT（單位數加法指令）→ DPO。
- **決策落地**：對齊（7–8）套在自刻的迷你 GPT 上；第 8 課實作走 DPO（RLHF/PPO 只講概念）。
- **網頁那一格**：02、04、05、06、08 真的在瀏覽器裡算（`src/lib/lab/minigpt.ts` 是 `GPT_SRC` 的 TypeScript 版，和 PyTorch 對過數字；`poet.ts` 是第 05、06 課的小模型，`adder.ts` 是第 08 課的）。07 播放錄好的回答。權重和錄影在 `public/lab/data/`（`poet-*.bin`、`adder.bin`、`sft.json`），由 `notebooks/train_llm_live.py` 產生；重訓之後課文裡的數字要跟著改，`llm.test.ts` 和 `dpo.sim.test.ts`（`npm run test:sim`）會抓到對不上的
- **實作要點**：共用素材在 `_llm_shared.py`；L6 的 KV-cache 模型 `block_size` 要 ≥ prompt+生成長度
  （位置嵌入用絕對位置，否則 index 越界）；以 greedy 解碼驗證 naive 與 cached 輸出逐字相同。

### `agent` 軌道（AI Agent）— ✅ 已建置（2026-05-30）
自刻的迷你 GPT 太弱、無法 tool calling，故本軌道用「真正能用的模型」。與 owner 拍板的取向：
**手刻為主（零框架，自寫 ReAct/路由/記憶/RAG）＋ 本地 Qwen 為主（零金鑰）。**
- **主線模型**：Colab 本地 **Qwen2.5-1.5B-Instruct**（4-bit `bitsandbytes` 跑免費 T4；想更強換 3B）。
- **選修「接軌真實世界」**（第 8 課 sidebar）：**Gemini**（`google-genai`，舊的 `google-generativeai` 已停止維護）或 **Groq**。
  額度與型號常變，課文和 notebook 都**不寫數字**，只連額度頁。各自申請 free key、用 secrets/env 帶入，**別寫死**。因一切走 `chat()` 抽象，換模型只改該函式。
- **8 課課綱**：① 什麼是 agent/載入 Qwen ② tool calling 本質 ③ 手刻 ReAct 迴圈 ④ 多工具與路由
  ⑤ 記憶與摘要 ⑥ RAG agent ⑦ 多代理(planner+executor，reflection 留 sidebar) ⑧ 實戰專案+免費 API。
- **L06 RAG 決策**：用內嵌台灣常識知識庫(`KB_SRC`，零下載、帶具體數字凸顯幻覺)＋ `sentence-transformers`
  多語 embedding ＋ 手刻 numpy 餘弦檢索。**未用唐詩語料**（詩不適合事實檢索）。
- **檔案**：內容頁 `src/content/lab/agent/from-scratch/0[1-8]-*.md`；notebook 產生器
  `notebooks/gen_agent_1to4.py`、`gen_agent_5to8.py`＋共用 `notebooks/_agent_shared.py`；
  錄音與預覽圖 `notebooks/agent/browser/`。軌道註冊在 `src/data/labTracks.ts`、navbar 已加連結。
- **上線狀態**：notebook 本機跑不動（CUDA-only），**無輸出提交**留 Colab T4 跑。已 push main（2018d00）、
  線上部署；owner 已在 Colab T4 驗證 01/03/06（最易出包點）皆成功。⚠️ 別從 Colab「儲存回 GitHub」——
  會嵌輸出、覆蓋無輸出版、與 `gen_agent_*.py` 產生 drift 且讓本機 main 落後。

### 免費資源研究結論（2026-05，已查證）
- Colab 免費 T4 = **15GB VRAM**；BitsAndBytes 4-bit 砍 ~75% VRAM，Qwen 0.5B–3B 都裝得下；Qwen 在 CJK/中文是開源最強。
- **Gemini** 與 **Groq** 都有免費層，也都支援 function calling。每天能用幾次常變，以 [AI Studio](https://aistudio.google.com/rate-limit) 和 [Groq](https://console.groq.com/settings/limits) 的額度頁為準。每人各自 key。
- 故 LLM 軌道走「從零自刻」（非用現成模型）；Agent 軌道用本地 Qwen 或免費 API，皆可行。

## Road map — 第二階段：補完機器學習地圖（2026-05-30 與 owner 拍板）

第一階段弧線（經典 ML → 深度學習 → 從零 LLM → AI Agent）完成後，owner 決定**四條全做、依序完成**。
建置順序與理由如下，每條 8 課、比照既有模式（GitHub-backed Colab + `gen_*.py` + 預覽圖，零新基礎建設）。

**順序：RL → CV → 資料科學 → Diffusion**（owner 2026-05-30 確認）。
**進度(2026-05-30):RL / CV / 資料科學 / Diffusion 四條全部 ✅ 上線且 owner Colab 驗證 OK。
整個 /lab = 8 軌道、10 模組 × 8 課 = 80 課（`ml` 軌道有三個模組）,AI/ML 弧線完整收尾。第二階段結案。**
- RL 先：補齊 ML 第三支柱，且站上 `ml-training/`（stable-baselines3/gymnasium/GameCore/PyMiniRacer）現成，
  末課能訓練 agent 玩自家遊戲，綜效最大、趁 agent 脈絡尚熱。
- CV 次：接 `pytorch` 軌道往視覺深挖，預覽圖最好做。
- 資料科學三：當整個 lab 入門坡道，橋接 `matplotlib` → `sklearn`，做完深水區再鋪入口。
- Diffusion 壓軸：最進階、算力最吃緊、領域變最快，放最後最新鮮。

### 🎮 RL 強化學習軌道 — ✅ 已建置（2026-05-30）
取向比照其他軌道：**手刻為主 + 必要時用 SB3**。tabular 先手刻、深度 RL 用 stable-baselines3。
- **8 課課綱**：① RL 世界觀/CartPole ② 手刻 Q-learning（FrozenLake）③ Q-table → DQN（手刻簡版）
  ④ stable-baselines3 DQN/PPO + TensorBoard ⑤ 策略梯度：手刻 REINFORCE ⑥ 獎勵塑形 & gym wrappers
  ⑦ 自訂環境（CatchEnv 接水果）⑧ 端到端：訓練 PPO 玩接水果 + 上線思路（呼應 `ml-training/` 流程）。
- **L07/L08 自訂環境決策**：原規劃「把站上遊戲包成 env（接 `GameCore`/PyMiniRacer）」改為**純 Python 自刻
  CatchEnv（接水果）**——Colab 連 live JS 太脆弱（要 host 編譯後的 GameCore.js）。改用自成一體的小遊戲教
  `gym.Env` 五件套，L08 prose 再講真實版（PyMiniRacer 跑同份 JS + TF.js 匯出）銜接遊戲區。共用素材
  `_rl_shared.py`（`INSTALL_GYM`/`INSTALL_SB3`、`PLOT_SRC` 學習曲線、`CATCH_ENV_SRC`）；產生器
  `gen_rl_1to4.py`/`gen_rl_5to8.py`；預覽 `gen_previews.py` 的 `rl_01`…`rl_08`，都是真的把 notebook 跑一遍再畫
  （要裝 gymnasium、stable-baselines3；04 要先跑 `gen_rl_nets.py train`）。
- **顏色**：軌道用 `primary`（blue，先前未被任何軌道用過）。軌道在 `labTracks.ts`、navbar 已加連結。
- **提交策略**：notebook 比照 agent 走**無輸出提交**（`build_notebook` 只寫 JSON 不執行，天生無輸出，
  免 clear-output）。CartPole/FrozenLake 純 CPU 也能跑，但裝 gymnasium/SB3 + 訓練在 Colab 最省事，故統一
  留 Colab 驗證。
- **上線狀態**：**已上線**（feat 7598b2f push main、線上部署）；owner 在 Colab 驗證 **02/03/08** 三課皆成功
  （涵蓋最易出包點：gymnasium 介面、torch 手刻 DQN 訓練迴圈、SB3 安裝 + PPO 訓練），其餘五課同模式視為全軌道可跑。
  ⚠️ 同樣別從 Colab 存回 GitHub。
- **L03 教學增補**（commit 23be175，owner 回報曲線崩潰後加）：03-dqn 的 notebook + 內容頁都加了一段
  「曲線爬到頂又崩 = DQN 災難性遺忘,非 overfitting」sidebar（主因:replay buffer 被好回合洗掉失敗樣本、
  Q 值過度估計、訓練過頭沒早停),當第 04 課 SB3 的鉤子。這是很受用的教學點,CV/後續軌道遇到類似「反直覺
  但正確」的現象也值得這樣補。
- **預覽圖雷**：`⇄`(U+21C4) 與 emoji `🎮`(U+1F3AE) 在 Heiti TC 缺字 → 改用純文字；沿用既有 √/× 替代 ✓/✗。

### 📷 CV 電腦視覺軌道 — ✅ 已建置（2026-05-30）
軌道 id `cv`、模組 `deep-vision`、色 `info`（cyan，與 python 重用但不同區）。**假設已學 `pytorch`**，
直接做視覺進階主題（避免與 pytorch 的 CNN 基礎重疊）。owner 選**業界標準現成套件**取向。
- **8 課課綱**：① 影像即張量/torchvision transforms ② CNN on CIFAR-10（現代 BN/Dropout）③ 遷移學習
  （凍結 ResNet-18 backbone + 換頭）④ 資料增強 & 過擬合 ⑤ 物件偵測（**ultralytics YOLO** 推論）
  ⑥ 影像分割（YOLO-seg 實例分割 + deeplabv3 語意分割概念）⑦ **Grad-CAM** 可解釋性（表格資料的對應工具 SHAP 在 `ml/boosting/07-shap`，不在 scikit-learn）
  ⑧ 端到端：遷移學習分類器 + Top-3 推論 + ONNX/TF.js 部署橋接（呼應站上 MNIST 手寫辨識）。
- **新套件（都 Colab 一鍵 pip）**：`ultralytics`(L05/06)、`timm`(L03 提及)、`grad-cam`(L07,import 名
  `pytorch_grad_cam`)。L05/06 用 `yolov8n.pt`/`yolov8n-seg.pt`（穩、自動下載權重）;L07 用 grad-cam repo 自帶
  的 both.png（貓+狗,穩定 URL）+ `ResNet50_Weights.DEFAULT.meta["categories"]` 取類別名。
- **檔案**：素材 `_cv_shared.py`（install 字串、`CIFAR_SRC` 類別/正規化常數、`SHOW_SRC` grid 顯示、
  `LOAD_IMAGE_SRC`）;產生器 `gen_cv_1to4.py`/`gen_cv_5to8.py`;預覽圖是真輸出
  （`notebooks/cv/browser/previews.py`，不在 `gen_previews.py`）。
- **提交策略**：訓練吃 GPU → notebook **無輸出提交**留 Colab T4 跑（同 agent/rl）。本機僅產預覽圖。
- **上線狀態**：本機 `npm run build` 已過（dist 生 cv 兩個 index + 8 課 + 8 webp）。**待 push main + Colab 驗證。**

### 📊 資料科學實戰軌道 — ✅ 已建置（2026-05-30）
軌道 id `ds`、模組 `data-analysis`。**入門坡道**,橋接 `matplotlib` → `sklearn`,
display 順序刻意排在 python 之後。資料集用 **seaborn 內建 Titanic**(有缺值/類別/二元目標,經典)。
- **8 課課綱**：① 流程/載入 Titanic ② 資料清理(缺失對症下藥) ③ EDA(groupby/pivot/corr) ④ 視覺化(seaborn)
  ⑤ 特徵工程(編碼/衍生/縮放) ⑥ 統計檢定(t 檢定/卡方/p 值/A-B 直覺) ⑦ 分析→sklearn LogisticRegression
  ⑧ 端到端 RandomForest + 一句話結論。
- **檔案**：素材 `_ds_shared.py`（INSTALL + `LOAD_TITANIC`）;產生器 `gen_ds_1to4.py`/`gen_ds_5to8.py`
  (5to8 有 `CLEAN_SRC` 共用清理);預覽 `ds_01`…`ds_08`,每張都從真的資料算,標題寫該堂的結論。
- **互動格**：八格用同一份 891 人的名單,一個人一個小人形,亮著是活下來。`src/lib/lab/titanic.ts`(名單、相關係數)、
  `crowd.ts`(走位、亮燈、名牌)。資料、森林的預測與測試答案由 `gen_ds_cells.py` 一次產生,`titanic.test.ts` 逐格對答案。
- **重複列不刪**：這份名單沒有姓名,116 列「重複」是不同的人(刪了生還率會從 38.4% 變 41.3%),02 與 08 都照這個寫。
- **最輕的軌道**:pandas/seaborn/sklearn Colab 全內建,純 CPU。仍 **無輸出提交**(seaborn 載資料需連網)。2026-12-24 本機整本跑過。

### 🎨 Diffusion 生成式影像軌道 — ✅ 已建置（2026-05-30）
軌道 id `diffusion`、模組 `from-scratch`。**手刻迷你版 + diffusers 實用**並行,
沿用「功能爛沒關係、重在機制」哲學(同 llm)。display 排最後(generative 壓軸)。
- **8 課課綱**：① 世界觀(VAE/GAN→diffusion) ② 手刻 forward diffusion(closed-form q_sample) ③ 手刻迷你
  U-Net 去噪 + 訓練生成 MNIST ④ DDPM vs DDIM 取樣 + 去噪軌跡 ⑤ 文字條件(CLIP 對齊 demo) ⑥ diffusers
  跑 **sd-turbo** text2img ⑦ img2img(實作)/inpainting/LoRA(概念) ⑧ 端到端生成工具 + Gradio/Spaces 上線。
- **手刻 DDPM**：`_diffusion_shared.py` 的 `UNET_SRC`(TinyUNet ~46 萬參數,GroupNorm(8,·) 需 channel 整除 8、
  base=32 滿足)、`DDPM_SRC`(排程 + q_sample + ddpm_sample + ddim_sample)、`DATA_SRC`(MNIST→32×32→[-1,1])、
  `TRAIN_SRC`、`SHOWGEN_SRC`。**已本機 CPU smoke-test 過**(forward/train step/ddim 形狀都對)。
- **diffusers**：用 **sd-turbo**(免 gating、單步、T4 順):text2img `num_inference_steps=1,guidance_scale=0.0`;
  img2img 用 `AutoPipelineForImage2Image` + sd-turbo(strength×steps≥1)。CLIP 用 `openai/clip-vit-base-patch32`。
- **檔案**：產生器 `gen_diffusion_1to4.py`/`gen_diffusion_5to8.py`;預覽圖是 notebook 的真輸出
  （`notebooks/diffusion/browser/previews.py`，不在 `gen_previews.py`）。
- 訓練/SD 吃 GPU → **無輸出提交**留 Colab T4。**待驗證。**

### 其他 backlog
- 新軌道：web（HTML/CSS/JS）、git 等。骨架全部複用，照「如何新增一條軌道」做。
- `/html-css-/` 是一個保留的舊網址轉址（被 iThome 文章外連），**勿刪**，與本區無關。
