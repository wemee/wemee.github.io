"""在 Colab 上先跑一小段：確認有 GPU、考試量得準，並量出每種眼睛每秒練幾步。"""
import sys
import time

sys.path.insert(0, '/content')
import torch

import train as t

print(torch.cuda.get_device_name(), flush=True)
print('站上那條蛇：', t.exam(t.old_model('/content/snake_lidar_weights.json', 'cuda'), 'cuda', 3000), flush=True)
for eyes in t.EYES:
    began = time.time()
    t.train(eyes, 0, 3_000_000, '/content/speed', exams=1)
    print(f'{eyes}：3 百萬步 {time.time() - began:.0f} 秒（含考試）', flush=True)
