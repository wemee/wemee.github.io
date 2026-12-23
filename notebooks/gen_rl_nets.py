# /// script
# requires-python = ">=3.11"
# dependencies = ["gymnasium[classic-control]", "stable-baselines3>=2.0", "torch", "numpy"]
# ///
"""強化學習 03、04 課互動格用的網路：訓練、存檔、壓成一個數字一個 byte。

    uv run notebooks/gen_rl_nets.py train 03 1        # notebook 03 的訓練迴圈，種子 1
    uv run notebooks/gen_rl_nets.py train PPO 1       # SB3 預設值，種子 1（DQN 同理）
    uv run notebooks/gen_rl_nets.py pack              # 讀訓練存下來的 .npz，寫 public/lab/data/rl-*.bin

格式（src/lib/lab/rl/nets.ts 讀的）：一個網路是 4→64→64→2 三層，每層先權重再偏差，
每一塊是一個 little-endian float32 倍率，接著 int8。一個檔可以接好幾個網路。
"""
import json
import random
import sys
import tempfile
import warnings
from pathlib import Path

import gymnasium as gym
import numpy as np
import torch

warnings.filterwarnings("ignore")
torch.set_num_threads(1)

HERE = Path(__file__).resolve().parent
CACHE = Path(tempfile.gettempdir()) / "rl-nets"
OUT = HERE.parent / "public/lab/data"
# PPO 一次收 2,048 步，存檔點對齊它；04 課拉桿的 30_000 對到的是 30,720
STOPS = [0, 2048, 4096, 8192, 12288, 16384, 20480, 30720, 40960, 51200, 61440]
# 用哪個種子。PPO 0 一開始就碰巧站得住（333 步），不適合拿來講「還沒練」；DQN 挑三個種子裡成績最好的
PICK = {"03": 1, "PPO": 1, "DQN": 0}


def score(act, rounds, seed0):
    env, out = gym.make("CartPole-v1"), []
    for i in range(rounds):
        obs, _ = env.reset(seed=seed0 + i)
        for t in range(1, 501):
            obs, _, terminated, truncated, _ = env.step(act(obs))
            if terminated or truncated:
                break
        out.append(t)
    return float(np.mean(out))


def train_notebook03(seed):
    """把 notebook 的程式原樣拿來跑，每 10 回合考一次，留下考得最好的那一刻。"""
    random.seed(seed), np.random.seed(seed), torch.manual_seed(seed)
    cells = json.loads((HERE / "rl/from-scratch/03-dqn.ipynb").read_text())["cells"]
    code = ["".join(c["source"]) for c in cells if c["cell_type"] == "code"]
    setup = next(c for c in code if "class QNet" in c)
    loop = next(c for c in code if "for ep in range(300)" in c)
    loop = loop.replace('gym.make("CartPole-v1")\n', f'gym.make("CartPole-v1"); env.reset(seed={seed}); env.action_space.seed({seed})\n')
    loop = loop.replace("    rewards_hist.append(ep_reward)", "    rewards_hist.append(ep_reward); peek(q, ep)")
    best = {"score": 0.0}

    def peek(q, ep):
        if ep % 10 or ep < 60:
            return
        with torch.no_grad():
            got = score(lambda o: int(q(torch.tensor(o)).argmax()), 10, 500)
        if got > best["score"]:
            best.update(score=got, ep=ep, w=[p.detach().numpy().copy() for p in q.parameters()])

    ns = {"peek": peek}
    exec(setup.replace('"cuda" if torch.cuda.is_available() else "cpu"', '"cpu"'), ns)
    exec(loop, ns)
    print("03", seed, "最好的是第", best["ep"], "回合", best["score"])
    np.savez(CACHE / f"03-{seed}.npz", hist=np.array(ns["rewards_hist"]), **{f"0_{i}": w for i, w in enumerate(best["w"])})


def train_sb3(algo, seed):
    from stable_baselines3 import DQN, PPO
    from stable_baselines3.common.callbacks import BaseCallback

    def weights(model):
        layers = [*model.policy.mlp_extractor.policy_net, model.policy.action_net] if algo == "PPO" else [*model.q_net.q_net]
        return [p.detach().numpy().copy() for layer in layers if hasattr(layer, "weight") for p in (layer.weight, layer.bias)]

    saved, marks = {}, []

    class Save(BaseCallback):
        def look(self):
            while len(marks) < len(STOPS) and self.num_timesteps >= STOPS[len(marks)]:
                saved[STOPS[len(marks)]] = weights(self.model)
                marks.append(round(score(lambda o: int(self.model.predict(o, deterministic=True)[0]), 20, 1000)))

        def _on_training_start(self):
            self.look()

        def _on_rollout_start(self):
            if algo == "PPO":
                self.look()

        def _on_step(self):
            if algo == "DQN":
                self.look()
            return True

    model = {"PPO": PPO, "DQN": DQN}[algo]("MlpPolicy", gym.make("CartPole-v1"), verbose=0, seed=seed, device="cpu")
    save = Save()
    model.learn(total_timesteps=STOPS[-1], callback=save)
    save.look()
    print(algo, seed, *(f"{s}:{m}" for s, m in zip(STOPS, marks)))
    np.savez(CACHE / f"{algo}-{seed}.npz", marks=np.array(marks), **{f"{k}_{i}": w for k, ws in saved.items() for i, w in enumerate(ws)})


def squeeze(blocks):
    out = b""
    for w in blocks:
        scale = float(np.abs(w).max()) / 127 or 1.0
        out += np.float32(scale).astype("<f4").tobytes() + np.round(w.ravel() / scale).astype(np.int8).tobytes()
    return out


def pack():
    OUT.mkdir(parents=True, exist_ok=True)
    for name, file, stops in [("03", "rl-dqn.bin", [0]), ("PPO", "rl-ppo.bin", STOPS), ("DQN", "rl-sb3-dqn.bin", STOPS)]:
        d = np.load(CACHE / f"{name}-{PICK[name]}.npz")
        data = b"".join(squeeze([d[f"{s}_{i}"] for i in range(6)]) for s in stops)
        (OUT / file).write_bytes(data)
        print(file, len(data), "bytes")


if __name__ == "__main__":
    CACHE.mkdir(exist_ok=True)
    match sys.argv[1:]:
        case ["train", "03", seed]:
            train_notebook03(int(seed))
        case ["train", ("PPO" | "DQN") as algo, seed]:
            train_sb3(algo, int(seed))
        case ["pack"]:
            pack()
        case _:
            sys.exit(__doc__)
