"""AI Agent 八堂課的預覽圖。圖上的數字和句子都來自錄好的模型回答（src/lib/lab/agent/*.json）。

    uv run --with matplotlib,pillow notebooks/agent/browser/previews.py [課號…]
"""

import base64
import json
import re
import sys
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from gen_previews import _AC, OUT_DIR_AGENT, ROOT, _ablank, _set_cjk, save

INK = "#073642"
DATA = ROOT / "src" / "lib" / "lab" / "agent"
tape = lambda name: json.loads((DATA / f"{name}.json").read_text())


def say(ax, x, y, text, size, color=INK, ha="left", weight="bold", **more):
    return ax.text(x, y, text, fontsize=size, color=color, ha=ha, va="center", fontweight=weight, **more)


def line(ax, points, color, lw=3.5, **more):
    ax.plot(*zip(*points), color=color, lw=lw, solid_capstyle="round", solid_joinstyle="round", **more)


def read_time(said):
    """和 src/lib/lab/agent/tools.ts 的 readTime 同一套讀法。"""
    t = re.sub(r"(\d)\s*(?:時|點|點鐘)\s*(\d{1,2})\s*分?", r"\1:\2 ", said)
    t = re.sub(r"(\d{1,2})\s*[點時]", r"\1:00", t)
    hit = re.search(r"(上午|早上|凌晨|下午|晚上|傍晚|中午)?\s*(\d{1,2})\s*[:：]\s*(\d{1,2})", t)
    if not hit:
        return None
    h, m = int(hit[2]), int(hit[3])
    if (hit[1] in ("下午", "晚上", "傍晚") or re.search("PM", said, re.I)) and h < 12:
        h += 12
    if hit[1] in ("晚上", "凌晨") and h == 12:
        h = 0
    return h + m / 60 if h < 24 and m < 60 else None


def agent_01():
    fig, ax = _ablank()
    say(ax, 0.3, 5.7, "同一刻，問一百次「現在幾點？」", 22)
    guesses = [t for t in map(read_time, dict(map(tuple, tape("clock")))[1.0]) if t is not None]
    for t in guesses:
        a = np.pi / 2 - t % 12 / 12 * 2 * np.pi
        line(ax, [(5, 2.65), (5 + 2.35 * np.cos(a), 2.65 + 2.35 * np.sin(a))], _AC["red"], lw=1.6, alpha=0.55)
    ax.add_patch(plt.Circle((5, 2.65), 2.5, fill=False, ec=INK, lw=4))
    ax.set_aspect("equal")
    say(ax, 8.0, 0.4, f"{len({round(t * 60) for t in guesses})} 種答案", 20, _AC["red"], ha="left")


def agent_02():
    fig, ax = _ablank()
    say(ax, 0.3, 5.7, "只差一個冒號", 22)
    for y, sep, color, out in ((3.9, ": ", _AC["green"], "→ 程式讀到了，去看時鐘"), (1.7, "：", _AC["red"], "→ 程式讀不到，什麼都沒發生")):
        say(ax, 0.3, y, f"Action{sep}get_current_time", 30, color)
        say(ax, 0.3, y - 0.8, out, 18, color)


def agent_03():
    fig, ax = _ablank()
    say(ax, 0.3, 5.7, "房租 18500、水電 1260，三人分攤", 22)
    ax.axvline(6.4, 0.02, 0.84, color=INK, lw=2)
    say(ax, 0.3, 4.75, "模型寫的", 14, _AC["violet"])
    say(ax, 6.8, 4.75, "你的電腦跑的", 14, _AC["green"])
    for y, call, got in ((3.9, 'calculator("18500 + 1260")', "19760"), (2.4, 'calculator("19760 / 3")', "6586.67")):
        say(ax, 0.6, y, call, 20, _AC["violet"])
        say(ax, 6.8, y, got, 30, _AC["green"])
        line(ax, [(5.4, y), (6.6, y)], _AC["violet"])
        line(ax, [(7.2, y - 0.4), (7.2, y - 0.75), (0.3, y - 0.75), (0.3, y - 1.5), (0.5, y - 1.5)], _AC["green"])
    say(ax, 0.6, 0.9, "6586.67 元", 34, _AC["violet"])


def agent_04():
    fig, ax = _ablank()
    say(ax, 0.3, 5.7, "程式沒動，只改了 calculator 的說明", 22)
    runs = tape("switchboard")["runs"]
    lines = {k: [bool(r["calls"]) for r in runs[k]] for k in ("00", "20")}
    assert all(lines["00"]) and len(lines["00"]) == 4
    for x, desc, color, right in ((0.3, "計算算式", _AC["green"], 4), (5.4, "查詢天氣", _AC["red"], 0)):
        say(ax, x, 4.2, "calculator", 24, INK)
        say(ax, x, 3.4, f"「{desc}」", 24, color)
        say(ax, x, 1.6, f"{right} / 4", 58, color)
        say(ax, x, 0.5, "題答對", 16, INK)


def agent_05():
    fig, ax = _ablank()
    say(ax, 0.3, 5.7, "「我可以吃花生糖嗎？」", 22)
    d = tape("scroll")
    keep = 8
    for i, m in enumerate(d["history"][:8]):
        y = 4.85 - i * 0.56
        gone = i < len(d["history"]) - keep
        text = m["content"] if len(m["content"]) < 15 else m["content"][:14] + "…"
        say(ax, 0.3 if m["role"] == "user" else 0.7, y, text, 13, "#93a1a1" if gone else INK if m["role"] == "user" else _AC["violet"])
        if gone:
            line(ax, [(0.3, y), (0.4 + (m["role"] != "user") * 0.4 + 0.225 * len(text), y)], "#93a1a1", lw=1.5)
    line(ax, [(0.1, 2.9), (5.1, 2.9)], _AC["yellow"], lw=4)
    said = d["runs"][f"0-{keep}-0"]
    say(ax, 5.6, 3.9, said[:2], 60, _AC["red"])
    say(ax, 5.6, 2.6, said[3:], 19, _AC["red"])


def agent_06():
    fig, ax = _ablank()
    say(ax, 0.3, 5.7, "「日月潭的潭面海拔幾公尺？」", 22)
    d = tape("fan")
    vec = np.frombuffer(base64.b64decode(d["vec"]), "<i2").reshape(-1, 384) / 32767
    scores = vec[:10] @ vec[10]
    top = np.argsort(-scores)
    line(ax, [(0.4, 0.4), (0.4, 4.9)], INK, lw=5)
    for rank, i in enumerate(top):
        a, near = np.arccos(scores[i]), rank < 3
        line(ax, [(0.4, 0.4), (0.4 + 4.4 * np.sin(a), 0.4 + 4.4 * np.cos(a))], _AC["green"] if near else "#93a1a1", lw=5 if near else 2)
        if near:
            y = 3.7 - rank * 0.62
            line(ax, [(0.4 + 4.45 * np.sin(a), 0.4 + 4.45 * np.cos(a)), (5.1, y), (5.3, y)], _AC["green"], lw=1.5)
            say(ax, 5.4, y, f"{rank + 1}. {d['cards'][i][0]}  {scores[i]:.2f}", 20, _AC["green"])
    say(ax, 5.4, 1.3, "拿 2 張：不知道", 19, INK)
    say(ax, 5.4, 0.6, "拿 3 張：748 公尺", 19, _AC["violet"])


def agent_07():
    fig, ax = _ablank()
    t = tape("relay")[0]
    say(ax, 0.3, 5.7, t["task"], 20)
    for y, key, color, note in ((3.7, "00", _AC["red"], "沒有交接"), (1.4, "10", _AC["violet"], "把前面的結果交過去")):
        say(ax, 0.3, y + 0.95, note, 15, color)
        said = [re.sub(r"^.*= ", "", x["result"]) for x in t["runs"][key]["did"]]
        for i, s in enumerate(said):
            s = s[:10] if re.match(r"\d{4}-", s) else f"{float(s):.2f}".rstrip("0").rstrip(".")
            x = 0.3 + i * 3.35
            say(ax, x, y, s, 24 if len(s) > 8 else 32, _AC["violet"] if key == "10" or not i else color)
            if i < 2:
                end = x + 3.1 if key == "10" else x + 2.95
                line(ax, [(x + (2.6 if len(s) > 8 else 1.75), y), (end, y)], color)
                if key == "00":
                    line(ax, [(x + 3.1, y - 0.5), (x + 3.1, y + 0.5)], color, lw=6)


def agent_08():
    fig, ax = _ablank()
    say(ax, 0.3, 5.7, "同一套程式、同一張考卷", 22)
    d = tape("exam")
    truth = [eval(e["truth"]) for e in d["exam"]]  # noqa: S307  算式是自己寫的

    def ok(answer, real):
        n = re.findall(r"-?\d+(?:\.\d+)?", re.sub(r"(?<=\d),(?=\d{3})", "", answer or ""))
        off = abs(float(n[-1]) - real) if n else np.inf
        return bool(n) and off <= min(0.5 * 10 ** -len(n[-1].partition(".")[2]) + 1e-9, abs(real) * 0.01)

    for m, name in enumerate(d["models"]):
        score = sum(ok(r["answer"], t) for r, t in zip(d["runs"][f"{m}-1-1"], truth)) * 10
        x = 0.3 + m * 3.3
        say(ax, x, 2.9, str(score), 78, _AC["red"])
        line(ax, [(x, 1.85), (x + 2.2, 1.85)], _AC["red"], lw=4)
        say(ax, x, 1.1, f"Qwen2.5-{name}", 17, INK)


NAMES = ["01-what-is-agent", "02-tool-calling", "03-react-loop", "04-tool-routing", "05-memory", "06-rag", "07-multi-agent", "08-project"]

if __name__ == "__main__":
    _set_cjk()
    for i, name in enumerate(NAMES, 1):
        if sys.argv[1:] and str(i) not in sys.argv[1:]:
            continue
        globals()[f"agent_0{i}"]()
        save(plt.gcf(), name, OUT_DIR_AGENT)
