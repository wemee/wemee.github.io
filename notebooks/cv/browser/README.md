# 電腦視覺八堂：瀏覽器裡的模型與素材怎麼來的

課程頁的互動格（`src/lib/lab/cells/cv/deep-vision/`）用的東西，都是這裡的腳本產生的。要重做才需要跑，平常不用動。

照片是 misco 2011 年在台中太平拍的「[People on scooters waiting at red light in Taiping, Taichung](https://commons.wikimedia.org/wiki/File:People_on_scooters_waiting_at_red_light_in_Taiping,_Taichung.jpg)」，CC0。小圖是 CIFAR-10。

| 腳本 | 做什麼 | 產出 |
| --- | --- | --- |
| `photo.py <1024×768 原圖> <work> <repo>` | 車牌塗白、壓成 webp | `red-light.webp` |
| `detect.py <work> <repo>` | YOLOv8 還沒去重的框、分割遮罩（05、06） | `boxes.bin`、`masks.bin` |
| `sticky.py <work> <repo>` | ResNet-50 看 485 種便利貼的貼法（07） | `sticky.bin` |
| `nets.py small 6 <work> <notebooks>` | 照 notebook 訓練第 02 堂的 CNN | `small.pt` |
| `nets.py slim 14 <work> <notebooks>` | 訓練第 08 堂的瘦身版 | `slim.pt` |
| `pack_nets.py <work> <repo> <notebooks>` | 神經元的牆、int8 模型、門檻表（02、08） | `neurons-*.webp`、`smallnet.bin`、`neurons.ts`、`rejected.ts` |
| `few_shot.py <work> <repo> <notebooks>` | ResNet-18 的特徵與小圖（03） | `resnet-*.bin`、`few-shot.webp` |
| `fixtures.py <work> <repo>` | PyTorch、torchvision、ultralytics 自己的答案，給測試對 | `src/lib/lab/cv/fixtures.json` |
| `previews.py <work> <repo> <notebooks>` | 八張預覽圖，全是真的輸出 | `0*.webp` |
| `run_notebook.py <輸出資料夾> <notebook>…` | 把 notebook 的副本整本跑一次，檢查沒壞 | 印出的字與圖 |

圖和 `.bin` 都在 `public/lab/cv/deep-vision/`。`<work>` 放中間檔和下載的權重，不進 git；`<notebooks>` 是 repo 的 `notebooks/`，CIFAR-10 用 `ml/pytorch/data`。

需要 `torch torchvision ultralytics grad-cam pillow matplotlib nbclient nbformat ipykernel`。兩次訓練在 Apple 晶片上各約 4 分鐘，其他都在一分鐘上下。

`boxes.bin` 的類別順序寫死在 `detect.py` 和 `05-object-detection.ts`，要改就兩邊一起改。改完任何一個，跑 `npx vitest run src/lib/lab/cv`。
