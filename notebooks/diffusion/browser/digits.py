"""MNIST 訓練集的前 100 張：100 個標籤，接著每張 392 bytes（28×28、4 bit，兩個像素一個 byte）。"""
import sys, numpy as np, torchvision
m = torchvision.datasets.MNIST("mnist-src", train=True)
x = np.round(m.data[:100].numpy().reshape(100, -1) / 17).astype(np.uint8)
packed = (x[:, 0::2] << 4) | x[:, 1::2]
open(sys.argv[1], "wb").write(bytes(m.targets[:100].numpy().astype(np.uint8)) + packed.tobytes())
print(m.targets[:100].tolist())
