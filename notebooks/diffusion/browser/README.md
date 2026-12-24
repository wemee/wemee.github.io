# 生成式影像八堂：瀏覽器裡的模型與素材怎麼來的

課程頁的互動格（`src/lib/lab/cells/diffusion/from-scratch/`）用的東西，都是這裡的腳本產生的。要重做才需要跑，平常不用動。

| 腳本 | 做什麼 | 產出 |
| --- | --- | --- |
| `train_small.py small.pt <notebooks> 40 16` | 第 03 堂的 TinyUNet 縮成 base 16，多一張「要寫哪個數字」的對照表，訓練 40 輪（Apple 晶片約 50 分鐘） | `small.pt` |
| `export_unet.py small.pt <repo>` | 壓成 int8，順便存幾組 PyTorch 的輸出給測試對答案 | `public/…/unet.bin`、`src/lib/lab/denoise/unet.fixture.json` |
| `loss_by_t.py small.pt <repo>` | 每個 t 的平均 loss（第 03 堂的橘線） | `src/lib/lab/denoise/loss.json` |
| `legible.py small.pt <notebooks>` | 另外訓練一個分類器來讀字，量 guidance 要放大幾倍 | 印在畫面上 |
| `digits.py <檔案>` | MNIST 訓練集前 100 張 | `public/…/mnist-100.bin` |
| `clip_make.py <貓圖> <資料夾> <json>` | 在貓身上貼紙條，用 CLIP ViT-B/32 算分數 | `public/…/clip/`、`src/lib/lab/denoise/clip.json` |
| `sd_make.py <資料夾>` | sd-turbo 畫 4×4×4 句話、2 個種子，成品和底稿各存一張 | `public/…/sd/` |
| `run_notebook.py <notebook> <輸出資料夾>` | 把 notebook 的副本整本跑一次（`cuda` 換 `mps`、MNIST 用本機的），印出來的字和圖都存下來。05～08 要連網路抓模型 | `<輸出資料夾>/03-0.png`、`03.txt`… |
| `previews.py <輸出資料夾> <repo>` | 用上面那些輸出排成八張預覽圖 | `public/…/0*.webp` |

`public/…` 是 `public/lab/diffusion/from-scratch/`。

需要 `torch torchvision diffusers transformers accelerate pillow matplotlib nbclient ipykernel`，寫死用 Apple 的 `mps`，換機器改 `device`。訓練用的 MNIST 放在執行目錄的 `mnist-src/`（torchvision 的格式）。

瀏覽器那一頭在 `src/lib/lab/denoise/`：`unet.ts` 照著 PyTorch 重寫前向，`conv3.as.txt` 是卷積的 WebAssembly 原始碼。
