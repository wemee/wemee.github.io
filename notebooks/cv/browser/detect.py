"""第 05、06 堂：YOLO 看紅燈那張照片。

- boxes.bin：還沒做 NMS 的框。檔頭三個 uint16 是 n、s、m 各有幾個；之後每框六個 uint16：
  x1 y1 x2 y2（×60）、信心（×60000）、類別編號。信心 1% 以上，由高到低。
- masks.bin：yolov8x-seg 與 yolov8n-seg 的遮罩。檔頭 uint32 是幾片；每片四個 uint32：
  模型（0=x、1=n）、類別、信心×1000、佔幾個 byte；再來是行程長度（varint），0 和 1 輪流，一列接一列。
- <工作資料夾>/yolo.json：各種 conf、iou 下 ultralytics 自己的框數，給測試對答案。

用法：detect.py <工作資料夾> <repo>
"""
import json
import os
import sys
from pathlib import Path

import numpy as np
from ultralytics import YOLO

work, repo = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve()
OUT = repo / "public/lab/cv/deep-vision"
PHOTO = str(work / "red-light.png")
os.chdir(work)  # 權重下載在這裡
# 順序要和 05-object-detection.ts 的 NAMES 一樣
NAMES = ["person", "bicycle", "motorcycle", "car", "traffic light", "truck", "dog", "potted plant", "handbag",
         "umbrella", "backpack", "parking meter", "tv", "chair", "refrigerator", "book"]

heads, body, counts = [], b"", {}
for size in "nsm":
    model = YOLO(f"yolov8{size}.pt")
    # iou=1 等於不去重
    raw = model(PHOTO, verbose=False, conf=0.004, iou=1.0, max_det=7000)[0]
    rows = [
        [*(round(v * 60) for v in b.xyxy[0].tolist()), round(float(b.conf) * 60000), NAMES.index(model.names[int(b.cls)])]
        for b in raw.boxes if float(b.conf) >= 0.01
    ]
    heads.append(len(rows))
    body += np.array(rows, "<u2").tobytes()
    counts[size] = {}
    for conf in (0.5, 0.25, 0.1, 0.05, 0.01):
        for iou in (0.2, 0.45, 0.7, 0.95):
            kept = model(PHOTO, verbose=False, conf=conf, iou=iou, max_det=7000)[0].boxes
            names = [model.names[int(b.cls)] for b in kept]
            counts[size][f"{conf},{iou}"] = [names.count(n) for n in NAMES]
(OUT / "boxes.bin").write_bytes(np.array(heads, "<u2").tobytes() + body)
json.dump(counts, open(work / "yolo.json", "w"))
print("boxes", heads, (OUT / "boxes.bin").stat().st_size)


def varint(v: int) -> bytes:
    out = bytearray()
    while v > 127:
        out.append(v & 127 | 128)
        v >>= 7
    return bytes(out + bytes([v]))


heads, body, areas = [], b"", []
for index, size in enumerate("xn"):
    model = YOLO(f"yolov8{size}-seg.pt")
    result = model(PHOTO, verbose=False, conf=0.25, retina_masks=True)[0]
    result.save(str(work / f"seg-{size}.jpg"))
    for mask, box in zip(result.masks.data.cpu().numpy() > 0.5, result.boxes):
        name, conf = model.names[int(box.cls)], float(box.conf)
        if conf < 0.35 or name not in NAMES[:7]:
            continue
        flat = mask.reshape(-1).astype(np.int8)
        edges = np.concatenate([[0], np.flatnonzero(np.diff(flat)) + 1, [len(flat)]])
        runs = ([0] if flat[0] else []) + np.diff(edges).tolist()
        packed = b"".join(map(varint, runs))
        heads += [index, NAMES.index(name), round(conf * 1000), len(packed)]
        body += packed
        areas.append([size, name, int(mask.sum())])
(OUT / "masks.bin").write_bytes(np.array([len(areas), *heads], "<u4").tobytes() + body)
json.dump(areas, open(work / "masks.json", "w"))
print("masks", len(areas), (OUT / "masks.bin").stat().st_size)
