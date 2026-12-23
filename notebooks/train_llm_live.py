# /// script
# requires-python = ">=3.11"
# dependencies = ["torch", "numpy"]
# ///
"""大型語言模型那 8 堂課，網頁互動格要用的權重與錄影。產物放在 public/lab/data/：

  poet-<步數>.bin   第 05、06 課：縮小版迷你 GPT 讀 25 首唐詩，訓練到第幾步的權重（int8）
  adder.bin         第 08 課：把 10×10 加法背好的小模型（int8）
  sft.json          第 07 課：notebook 原尺寸做 SFT，12 個時間點 × 200 題的回答

用法：uv run train_llm_live.py            三份都重做（M 系列 Mac 大約 15 分鐘）
      uv run train_llm_live.py poet adder  只重做這兩份
重做之後數字會有一點不同，src/lib/lab/poet.ts 的 POET_LOSS 要跟著換成印出來的那一行，再跑 npm run test。
"""
import copy, json, struct, sys
from pathlib import Path

import torch
from torch.nn import functional as F

from _llm_shared import CORPUS, GPT_SRC

exec(GPT_SRC)  # MultiHeadAttention、Block、MiniGPT，和 notebook 同一份

OUT = Path(__file__).resolve().parent.parent / "public/lab/data"
DEVICE = "cuda" if torch.cuda.is_available() else "mps" if torch.backends.mps.is_available() else "cpu"
PAIRS = [(a, b) for a in range(10) for b in range(10)]
INSTR = "".join(f"問：{a}加{b}等於 答：{a + b}。\n" for a, b in PAIRS)


def pack(model):
    """每一塊參數：一個 float32 倍率，後面接 int8。讀法在 src/lib/lab/minigpt.ts 的 unpack"""
    out = b""
    for p in model.parameters():
        p = p.detach().cpu()
        scale = (p.abs().max() / 127).item() or 1.0
        out += struct.pack("<f", scale) + torch.clamp(torch.round(p / scale), -127, 127).to(torch.int8).numpy().tobytes()
    return out


def rounded(model):
    """網頁上實際用的那一份：參數捨入成 int8，在 CPU 上算"""
    m = copy.deepcopy(model).cpu()
    for p in m.parameters():
        scale = p.data.abs().max() / 127
        p.data = torch.clamp(torch.round(p.data / scale), -127, 127) * scale
    return m


def batch(data, size, count):
    ix = torch.randint(len(data) - size - 1, (count,))
    return torch.stack([data[i : i + size] for i in ix]), torch.stack([data[i + 1 : i + size + 1] for i in ix])


def codec(text):
    chars = sorted(set(text))
    index = {c: i for i, c in enumerate(chars)}
    return chars, lambda s: [index[c] for c in s], lambda ids: "".join(chars[i] for i in ids)


def poet():
    chars, encode, decode = codec(CORPUS)
    data = torch.tensor(encode(CORPUS), device=DEVICE)
    torch.manual_seed(0)
    model = MiniGPT(len(chars), n_embd=32, n_head=4, n_layer=2, block_size=256).to(DEVICE)
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3)
    recent, curve = [], []
    for step in range(3001):
        x, y = batch(data, 256, 8)
        _, loss = model(x, y)
        recent = [*recent[-19:], loss.item()]
        if step in (0, 50, 100, 150, 200, 300, 400, 500, 600, 800, 1000, 1500, 2000, 2500, 3000):
            curve.append([step, round(sum(recent) / len(recent), 3)])
        if step in (100, 200, 300, 600, 1000, 3000):
            (OUT / f"poet-{step}.bin").write_bytes(pack(model))
            print(step, curve[-1], repr(decode(model.generate(torch.tensor([encode("春")], device=DEVICE), 60, 0.8)[0].tolist())), flush=True)
        opt.zero_grad(); loss.backward(); opt.step()
    print("POET_LOSS =", json.dumps(curve), flush=True)


@torch.no_grad()
def ask(model, questions, encode, decode, count=5):
    """每一題：分數最高的寫法、第一個字的前六名、各佔千分之幾"""
    model.eval()  # 關掉 dropout，不然每次問都不一樣
    found = {}
    for size in {len(q) for q in questions}:
        group = [q for q in questions if len(q) == size]
        idx = torch.tensor([encode(q) for q in group], device=next(model.parameters()).device)
        first = None
        for _ in range(count):
            p = torch.softmax(model(idx)[0][:, -1], -1)
            first = first or p.topk(6)
            idx = torch.cat([idx, p.argmax(-1, keepdim=True)], 1)
        for k, q in enumerate(group):
            found[q] = [decode(idx[k, size:].tolist()), decode(first.indices[k].tolist()), [round(v * 1000) for v in first.values[k].tolist()]]
    model.train()
    return [found[q] for q in questions]


def score(rows):
    return sum(rows[a * 10 + b][0].split("。")[0] == str(a + b) for a, b in PAIRS)


def adder():
    chars, encode, decode = codec(CORPUS + INSTR)
    data = torch.tensor(encode(INSTR * 2), device=DEVICE)
    starts = torch.tensor([i for i, c in enumerate(INSTR) if c == "問"])  # 每段都從一題的開頭切，和考試時一樣
    questions = [f"問：{a}加{b}等於 答：" for a, b in PAIRS]
    torch.manual_seed(0)
    model = MiniGPT(len(chars), n_embd=32, n_head=4, n_layer=2, block_size=48).to(DEVICE)
    opt = torch.optim.AdamW(model.parameters(), lr=3e-3)
    perfect = 0
    for step in range(1, 12001):
        if step == 2000:
            opt = torch.optim.AdamW(model.parameters(), lr=1e-3)
        ix = starts[torch.randint(len(starts), (32,))]
        x = torch.stack([data[i : i + 48] for i in ix])
        y = torch.stack([data[i + 1 : i + 49] for i in ix])
        _, loss = model(x, y)
        opt.zero_grad(); loss.backward(); opt.step()
        if step >= 2000 and step % 100 == 0:
            right = score(ask(rounded(model), questions, encode, decode))
            perfect = perfect + 1 if right == 100 else 0
            if perfect == 3:  # 連續三次全對才停，不是剛好矇到
                break
    (OUT / "adder.bin").write_bytes(pack(model))
    print("adder：第", step, "步，100 題對", right, "題", flush=True)


def sft():
    chars, encode, decode = codec(CORPUS + INSTR)
    torch.manual_seed(0)
    model = MiniGPT(len(chars), n_embd=128, n_head=4, n_layer=3, block_size=48).to(DEVICE)

    def train_on(text, steps, then=lambda step: None):
        data = torch.tensor(encode(text), device=DEVICE)
        opt = torch.optim.AdamW(model.parameters(), lr=3e-4)
        for step in range(1, steps + 1):
            _, loss = model(*batch(data, 48, 32))
            opt.zero_grad(); loss.backward(); opt.step()
            then(step)

    questions = [f"問：{a}加{b}等於 答：" for a in range(20) for b in range(10)]
    steps, rows = [0, 10, 20, 40, 80, 150, 300, 600, 1000, 1500, 2000, 2500], []

    def record(step):
        if step in steps:
            rows.append(ask(model, questions, encode, decode))
            print(step, "教過的 100 題對", score(rows[-1]), "｜3加4", rows[-1][34][0], "｜13加4", rows[-1][134][0], flush=True)

    train_on(CORPUS, 1500)
    record(0)
    train_on(INSTR, 2500, record)
    (OUT / "sft.json").write_text(json.dumps({"steps": steps, "rows": rows}, ensure_ascii=False, separators=(",", ":")))


if __name__ == "__main__":
    for name in sys.argv[1:] or ["poet", "adder", "sft"]:
        globals()[name]()
