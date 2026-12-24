"""把瀏覽器那邊要對的標準答案集成一個小檔 src/lib/lab/cv/fixtures.json。

先跑過 detect.py、pack_nets.py、few_shot.py。
用法：fixtures.py <工作資料夾> <repo>
"""
import json
import sys
from pathlib import Path

import torch
import torchvision.transforms.functional as TF
from pack_nets import run_packed

work, repo = map(Path, sys.argv[1:3])


def fake(n: int) -> torch.Tensor:
    """兩邊都用這條算式造出同一張假圖"""
    return torch.tensor([(i * 37 + i * i * 11) % 256 for i in range(n)]).float()


x = fake(192).view(8, 8, 3).permute(2, 0, 1) / 255
flat = lambda t: [round(v, 2) for v in (t * 255).permute(1, 2, 0).flatten().tolist()]
mixed = TF.adjust_saturation(TF.adjust_contrast(TF.adjust_brightness(x, 1.2), 0.8), 1.3)
augment = {
    "crop": flat(TF.pad(x, [2])[:, 0:8, 3:11]),
    "flip": flat(TF.hflip(x)),
    "bright": flat(TF.adjust_brightness(x, 1.3)),
    "contrast": flat(TF.adjust_contrast(x, 0.6)),
    "sat": flat(TF.adjust_saturation(x, 1.4)),
    "hue": flat(TF.adjust_hue(x, 0.3)),
    "all": flat(TF.adjust_hue(mixed, -0.2)),
}
z = run_packed(repo / "public/lab/cv/deep-vision/smallnet.bin", (fake(3072).view(1, 3, 32, 32) / 255 - 0.4914) / 0.247)[0]
load = lambda name: json.load(open(work / name))
json.dump(
    dict(augment=augment, logits=[round(v, 4) for v in z.tolist()], few=load("few.json"), yolo=load("yolo.json"), masks=load("masks.json")),
    open(repo / "src/lib/lab/cv/fixtures.json", "w"),
    separators=(",", ":"),
)
print("fixtures 好了")
