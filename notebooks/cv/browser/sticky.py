"""第 07 堂：便利貼貼在 22×22 個位置（加上沒貼），ResNet-50 每一次的機率與 Grad-CAM。

sticky.bin：uint16 兩個（幾種貼法、幾個類別）；每種貼法五個機率 uint16（×60000）；
再來每種貼法、每個可以問的類別 7×7 個 uint8（各自除以最大值）。

ResNet 的最後是全域平均池化接一層 fc，這種網路的 Grad-CAM 就等於用 fc 的權重加權，
不必真的反向傳播；下面拿 pytorch-grad-cam 對過一次。

用法：sticky.py <工作資料夾> <repo>
"""
import sys
from pathlib import Path

import numpy as np
import torch
from PIL import Image
from pytorch_grad_cam import GradCAM
from pytorch_grad_cam.utils.model_targets import ClassifierOutputTarget
from torchvision.models import ResNet50_Weights, resnet50

work, repo = Path(sys.argv[1]), Path(sys.argv[2])
SHOW = ["malinois", "motor scooter", "Great Dane", "moped", "crash helmet"]
ASK = ["malinois", "motor scooter", "crash helmet"]
NOTE, STEP, YELLOW = 56, 8, (255, 198, 26)

weights = ResNet50_Weights.DEFAULT
categories, tf = weights.meta["categories"], weights.transforms()
net = resnet50(weights=weights).eval()
x = tf(Image.open(work / "red-light.png").convert("RGB"))[None]
show, ask = [categories.index(n) for n in SHOW], [categories.index(n) for n in ASK]
reference = GradCAM(model=net, target_layers=[net.layer4[-1]])(input_tensor=x, targets=[ClassifierOutputTarget(ask[0])])[0]

color = (torch.tensor(YELLOW) / 255 - torch.tensor(tf.mean)) / torch.tensor(tf.std)
batch = [x[0]]
for row in range(0, 224 - NOTE + 1, STEP):
    for col in range(0, 224 - NOTE + 1, STEP):
        copy = x[0].clone()
        copy[:, row:row + NOTE, col:col + NOTE] = color[:, None, None]
        batch.append(copy)

features, logits = [], []
with torch.no_grad():
    for i in range(0, len(batch), 32):
        h = net.maxpool(net.relu(net.bn1(net.conv1(torch.stack(batch[i:i + 32])))))
        h = net.layer4(net.layer3(net.layer2(net.layer1(h))))
        features.append(h)
        logits.append(net.fc(h.mean((2, 3))))
features, probs = torch.cat(features), torch.cat(logits).softmax(1)
cams = torch.einsum("ck,nkij->ncij", net.fc.weight.detach()[ask], features).relu()
cams = cams / cams.amax((2, 3), keepdim=True).clamp(min=1e-6)

big = torch.nn.functional.interpolate(cams[:1, :1], size=224, mode="bilinear", align_corners=False)[0, 0].numpy()
print("和 pytorch-grad-cam 最多差", float(np.abs(big / big.max() - reference).max()))
print("沒貼的時候", {n: round(float(probs[0, i]), 3) for n, i in zip(SHOW, show)})
print("118 種狗加起來", round(float(probs[0, 151:269].sum()), 3))

out = repo / "public/lab/cv/deep-vision/sticky.bin"
out.write_bytes(
    np.array([len(batch), len(SHOW)], "<u2").tobytes()
    + np.round(probs[:, show].numpy() * 60000).astype("<u2").tobytes()
    + np.round(cams.numpy() * 255).astype(np.uint8).tobytes()
)
print("sticky", out.stat().st_size)
