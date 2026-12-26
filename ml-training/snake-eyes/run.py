"""在 Colab 上正式練。先把三種各練一次，再練第二次，中途停掉也有一輪完整的可以比。"""
import sys

sys.path.insert(0, '/content')
import train as t

STEPS = 60_000_000

for seed in (0, 1):
    for eyes in t.EYES:
        t.train(eyes, seed, STEPS, '/content/runs')
print('全部練完', flush=True)
