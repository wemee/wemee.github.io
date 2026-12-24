# /// script
# requires-python = ">=3.10,<3.13"
# dependencies=["tflite","numpy<2","ai-edge-litert"]
# ///
"""做 src/lib/idphoto/facemesh.bin：把 MediaPipe 的 FaceMesh（Apache-2.0）只留用得到的點，權重壓成 int8。
最後順便用官方的執行環境算一張假臉，答案貼在 idphoto.test.ts 的 OFFICIAL，證明自己算的一樣。

  curl -O https://storage.googleapis.com/mediapipe-assets/face_landmark.tflite
  uv run scripts/idphoto/facemesh.py face_landmark.tflite src/lib/idphoto/facemesh.bin
"""

import sys
import tflite
import numpy as np

SRC, OUT = sys.argv[1:3]
b = open(SRC, 'rb').read()
m = tflite.Model.GetRootAsModel(b, 0)
g = m.Subgraphs(0)
names = {v: k for k, v in vars(tflite.BuiltinOperator).items() if isinstance(v, int)}
half = {}
ops = []
for k in range(g.OperatorsLength()):
    o = g.Operators(k)
    c = m.OperatorCodes(o.OpcodeIndex())
    n = names[max(c.BuiltinCode(), c.DeprecatedBuiltinCode())]
    i = [int(x) for x in o.InputsAsNumpy()]
    out = int(o.OutputsAsNumpy()[0])
    if n == 'DEQUANTIZE':
        t = g.Tensors(i[0])
        half[out] = np.frombuffer(m.Buffers(t.Buffer()).DataAsNumpy().tobytes(), np.float16).astype(np.float32).reshape(t.ShapeAsNumpy())
        continue
    s = None
    if n in ('CONV_2D', 'DEPTHWISE_CONV_2D', 'MAX_POOL_2D'):
        q = {'CONV_2D': tflite.Conv2DOptions, 'DEPTHWISE_CONV_2D': tflite.DepthwiseConv2DOptions, 'MAX_POOL_2D': tflite.Pool2DOptions}[n]()
        q.Init(o.BuiltinOptions().Bytes, o.BuiltinOptions().Pos)
        s = (q.StrideW(), 'SAME' if q.Padding() == 0 else 'VALID', q.FusedActivationFunction())
        if n == 'MAX_POOL_2D':
            s += (q.FilterWidth(), q.FilterHeight())
    ops.append((n, s, i, out))
# 順序要跟 marks.ts 的 KEEP 一樣。臉的外框（下巴是 152）、嘴唇內緣、眼睛
OVAL = [
    10,
    338,
    297,
    332,
    284,
    251,
    389,
    356,
    454,
    323,
    361,
    288,
    397,
    365,
    379,
    378,
    400,
    377,
    152,
    148,
    176,
    149,
    150,
    136,
    172,
    58,
    132,
    93,
    234,
    127,
    162,
    21,
    54,
    103,
    67,
    109,
]
KEEP = OVAL + [13, 14, 78, 308, 33, 133, 263, 362, 159, 145, 386, 374, 1, 17, 0, 61, 291]
# 順序：主幹、信心那一枝、五官那一枝。兩枝在圖裡是交錯的，用輸出編號理出來
by = {o: (n, s, i) for n, s, i, o in ops}


def trail(end, stop=None):
    out = []
    seen = set()

    def go(t):
        if t in seen or t not in by or t == stop:
            return
        seen.add(t)
        n, s, i = by[t]
        for x in i:
            go(x)
        if n in ('CONV_2D', 'DEPTHWISE_CONV_2D', 'PRELU'):
            out.append((n, [half[x] for x in i if x in half]))

    go(end)
    return out


outs = [int(x) for x in g.OutputsAsNumpy()]
trunk = trail(141)
flag = trail(outs[1], 141)
mesh = trail(outs[0], 141)
pick = np.array([[k * 3, k * 3 + 1] for k in KEEP]).ravel()
w, bias = mesh[-1][1]
mesh[-1] = (mesh[-1][0], [w[pick], bias[pick]])
buf = bytearray()


def f32(a):
    buf.extend(a.astype('<f4').tobytes())


def q8(a):
    # 每個輸出 channel 各自的比例；a 的第一軸是輸出 channel
    r = a.reshape(a.shape[0], -1)
    k = np.abs(r).max(1) / 127
    k[k == 0] = 1
    f32(k)
    buf.extend(np.round(r / k[:, None]).astype(np.int8).tobytes())
    while len(buf) % 4:
        buf.append(0)


for part in (trunk, flag, mesh):
    for n, ws in part:
        if n == 'PRELU':
            f32(ws[0].ravel())
        elif n == 'DEPTHWISE_CONV_2D':
            q8(np.moveaxis(ws[0][0], -1, 0))
            f32(ws[1])
        else:
            q8(ws[0])
            f32(ws[1])
open(OUT, 'wb').write(buf)
print('bytes', len(buf))
# 參考答案：一張算得出來的假影像，官方 runtime 跑出來的值
from ai_edge_litert.interpreter import Interpreter


def pattern():
    y, x = np.mgrid[0:192, 0:192].astype(np.float32)
    im = np.full((192, 192, 3), 0.85, np.float32)

    def ell(cx, cy, rx, ry, c):
        im[((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 < 1] = c

    ell(96, 60, 46, 44, (0.2, 0.15, 0.12))
    ell(96, 96, 38, 52, (0.9, 0.72, 0.6))
    for cx in (80, 112):
        ell(cx, 86, 7, 3.5, (1, 1, 1))
        ell(cx, 86, 3, 3, (0.1, 0.08, 0.05))
        ell(cx, 76, 9, 2, (0.2, 0.12, 0.1))
    ell(96, 104, 5, 4, (0.75, 0.5, 0.42))
    ell(96, 122, 13, 4, (0.7, 0.25, 0.25))
    return im


it = Interpreter(SRC)
it.allocate_tensors()
I = it.get_input_details()[0]
it.set_tensor(I['index'], pattern()[None])
it.invoke()
o = {d['name']: it.get_tensor(d['index']).ravel() for d in it.get_output_details()}
L = next(v for v in o.values() if v.size == 1404)
F = next(v for v in o.values() if v.size == 1)
print('OFFICIAL =', [round(float(L[k]), 2) for k in pick])
