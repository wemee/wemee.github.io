"""錄下 Qwen2.5 的回答，給 /lab/agent/ 的八格播放（src/lib/lab/agent/*.json）。

工具、提示、解析和切斷的函式都直接取自 notebook，這裡只負責一次問很多題。要 Apple Silicon：

    uv run --with mlx-lm,opencc-python-reimplemented,sentence-transformers \
        notebooks/agent/browser/record.py 3 4 --out /tmp/agent

不寫課號就八堂全錄（約 20 分鐘）。溫度 0 也不保證重錄會一樣：一起算的題目或機器換了，浮點數差一點點，
有些題就會走到別的答案（換一台 Mac 重錄第 04 課，200 個欄位裡有 161 個相同）。重錄後先跑 src/lib/lab/cells/agent/from-scratch/agent.test.ts，課文和提示句引用的數字都鎖在那裡。
"""

import argparse
import ast
import base64
import json
import re
from collections import Counter
from pathlib import Path

import mlx.core as mx
import numpy as np
from mlx_lm import batch_generate, load
from mlx_lm.sample_utils import make_sampler
from opencc import OpenCC

ROOT = Path(__file__).resolve().parents[3]
MODEL = "Qwen/Qwen2.5-1.5B-Instruct"
#: 第 08 課的考生。3B 用 4-bit 版，8 GB 的 Mac 也放得下
EXAMINEES = {"0.5B": "Qwen/Qwen2.5-0.5B-Instruct", "1.5B": MODEL, "3B": "mlx-community/Qwen2.5-3B-Instruct-4bit"}
#: 錄音時的時鐘。01、02 以外的課，問時間都是這一刻
CLOCK = "2026-12-24 14:05:33"
_cc = OpenCC("s2tw")
#: 左邊大陸，右邊台灣。整套換用語的 s2twp 會把「參數」改成「引數」、「查看」改成「檢視」，所以只列看得到的這幾個
WORDS = {"臺": "台", "“": "「", "”": "」", "信息": "資訊", "數據": "資料", "用戶": "使用者", "設備": "裝置", "網絡": "網路", "服務器": "伺服器", "時間設置": "時間設定", "應用程序": "應用程式", "實時": "即時", "通過": "透過", "函數": "函式", "存儲": "儲存"}


def tw(value):
    """模型常寫簡體和大陸用語。轉成台灣的給畫面用，其他字不動。"""
    if isinstance(value, str):
        value = _cc.convert(value)
        for old, new in WORDS.items():
            value = value.replace(old, new)
        return re.sub(r"(?<=\d)(\s?)米", r"\1公尺", value)
    if isinstance(value, dict):
        return {k: tw(v) for k, v in value.items()}
    return [tw(v) for v in value] if isinstance(value, list) else value


def user(text):
    return [{"role": "user", "content": text}]


class Qwen:
    def __init__(self, name):
        self.model, self.tok = load(name)

    def ask(self, chats, max_tokens=256, size=16, temperature=0.0):
        out = []
        sampler = make_sampler(temperature, top_p=0.9 if temperature else 0)
        for i in range(0, len(chats), size):
            prompts = [self.tok.apply_chat_template(c, add_generation_prompt=True) for c in chats[i : i + size]]
            out += batch_generate(self.model, self.tok, prompts, max_tokens=max_tokens, sampler=sampler).texts
        return [t.strip() for t in out]


def notebook(number):
    """把 notebook 裡的函式和常數拿出來用。沒有定義 chat 和模型，所以要用到它們的那幾行會 NameError，跳過就好。"""
    path = next((ROOT / "notebooks/agent/from-scratch").glob(f"{number:02d}-*.ipynb"))
    scope = {"__name__": "notebook", "re": re, "json": json}  # 有幾本把 import 寫在載入模型那一格
    for cell in json.loads(path.read_text())["cells"]:
        source = "".join(cell["source"])
        if cell["cell_type"] != "code" or "BitsAndBytesConfig" in source or source.lstrip().startswith("%"):
            continue
        for node in ast.parse(source).body:
            if isinstance(node, ast.Expr) or "sentence_transformers" in ast.dump(node):
                continue
            try:
                exec(compile(ast.Module([node], []), path.name, "exec"), scope)
            except NameError:
                pass
    return scope


def loops(qwen, nb, tasks, steps, max_tokens, size=16, cut=True):
    """notebook 的 run_react，一次跑很多題。每題要有 system、tools、q；跑完多出 trace 與 answer。"""
    for t in tasks:
        t.update(pad="", trace=[], answer=None)
    for _ in range(steps):
        live = [t for t in tasks if t["answer"] is None]
        if not live:
            break
        said = qwen.ask([[{"role": "system", "content": t["system"]}, *user(f"問題：{t['q']}\n\n{t['pad']}")] for t in live], max_tokens, size)
        for t, text in zip(live, said):
            text = nb["one_step"](text).strip() if cut else text
            if "Final Answer:" in text:
                t["trace"].append((text, None))
                t["answer"] = text.split("Final Answer:")[-1].strip()
                continue
            name, args = nb["parse_action"](text)
            if name is None:
                got = "（沒解析到 Action，請用正確格式，或給 Final Answer）"
            elif name not in t["tools"]:
                got = f"沒有名為 {name} 的工具。可用的是：{', '.join(t['tools'])}"
            else:
                try:
                    got = str(t["tools"][name](**args))
                except TypeError as e:
                    got = f"參數錯誤：{e}"
            t["trace"].append((text, got))
            t["pad"] += f"{text}\nObservation: {got}\n"
    return tasks


def get_current_time():
    return CLOCK


def lesson_1(qwen):
    q = user("現在台北時間幾點幾分？請只回答時間。")
    rows = []
    for seed, t in enumerate((0.0, 0.3, 0.7, 1.0, 1.3), 1):
        mx.random.seed(seed)
        n = 100 if t else 1
        said = [tw(s).split("\n")[0].strip() for s in qwen.ask([q] * n, 64, n, t)]
        rows.append([t, [s if len(s) <= 60 else s[:60] + "…" for s in said]])
    return {"clock": rows}


def template(said, h, m, s):
    """把句子裡的時間換成空格，一天 1440 句就只剩幾十種。換不回原句的，整句留著。"""
    p = "{:02d}".format
    blanks = {"date": "2026-12-24", "Y": "2026", "M": "12", "D": "24", "HH": p(h), "H": str(h), "h": str(h % 12 or 12), "MM": p(m), "m": str(m), "SS": p(s), "s": str(s)}
    t = said.replace("2026-12-24", "{date}").replace(f"{p(h)}:{p(m)}:{p(s)}", "{HH}:{MM}:{SS}").replace(f"{p(h)}:{p(m)}", "{HH}:{MM}")
    t = re.sub(r"2026(\s?)年", r"{Y}\1年", t)
    t = re.sub(r"12(\s?)月(\s?)24(\s?)日", r"{M}\1月\2{D}\3日", t)
    t = re.sub(rf"(下午|晚上){h % 12 or 12}:{p(m)}", r"\1{h}:{MM}", t)

    def unit(t, words, value, two, one):
        def swap(hit):
            x = hit[1]
            if two == "HH" and int(x) != h:
                return ("{h}" if int(x) == (h % 12 or 12) and not x.startswith("0") else x) + hit[2]
            if int(x) != value:
                return hit[0]
            late = two == "HH" and h == 12 and re.search("下午|晚上|傍晚", t)
            return ("{h}" if late else "{%s}" % (two if x.startswith("0") else one)) + hit[2]

        return re.sub(rf"(?<![\d{{:])(\d{{1,2}})(\s?(?:{words}))", swap, t)

    t = unit(unit(unit(t, "點|時", h, "HH", "H"), "分", m, "MM", "m"), "秒", s, "SS", "s")
    return t if t.format(**blanks) == said else said


def lesson_2(qwen):
    system = notebook(2)["SYSTEM"]
    q = "現在台北時間幾點？"
    head = [{"role": "system", "content": system}, *user(q)]
    head.append({"role": "assistant", "content": qwen.ask([head])[0]})

    def answers(observations, size):
        said = qwen.ask([head + user(f"Observation: {o}\n請根據這個結果回答原問題。") for o in observations], 48, size)
        return [tw(s).split("\n\n")[-1] if s.startswith("Observation") else tw(s) for s in said]

    times = [(n // 60, n % 60, (n * 37 + 11) % 60) for n in range(1440)]
    said = answers([f"2026-12-24 {h:02d}:{m:02d}:{s:02d}" for h, m, s in times], 48)
    lines = [template(x, *t) for x, t in zip(said, times)]
    order = [k for k, _ in Counter(lines).most_common()]
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    at = "".join(digits[order.index(x) // 36] + digits[order.index(x) % 36] for x in lines)
    fake = ["42", "25:99", "1912-01-01 08:00:00", "我不告訴你"]
    return {"bell": {"lines": order, "at": at, "fake": dict(zip(fake, answers(fake, 16)))}}


def lesson_3(qwen):
    nb = notebook(3)
    # 題目最多 20 個中文字寬：手機的程式碼一行就放這麼多
    asks = [
        ("房租 18500、水電 1260，三人分攤多少？", "(18500+1260)/3"),
        ("365 杯 65 元，能換幾碗 45 元的飯？", "65*365/45"),
        ("一杯飲料 65 元，買 7 杯打 8 折要多少？", "65*7*0.8"),
        ("月薪 42000，存三成，一年存多少？", "42000*0.3*12"),
    ]
    tools = {"get_current_time": get_current_time, "calculator": nb["calculator"]}
    made = [[{"system": nb["REACT_SYSTEM"], "tools": tools, "q": q} for q, _ in asks] for _ in range(2)]
    # 一題一題問（size=1）：好幾題塞同一批，答案會跟著同批的題目變
    cut, raw = loops(qwen, nb, made[0], 6, 256, 1), loops(qwen, nb, made[1], 6, 256, 1, cut=False)
    text = lambda t: [tw(x) for x, _ in t["trace"]]
    return {"react": [{"q": q, "truth": truth, "cut": text(c), "raw": text(r)} for (q, truth), c, r in zip(asks, cut, raw)]}


def calls(nb, trace):
    """錄音只留「叫誰、給什麼」，工具在瀏覽器裡當場跑。"""
    named = [nb["parse_action"](text) for text, got in trace if got is not None]
    return [[name, tw(args)] for name, args in named if name]


def lesson_4(qwen):
    nb = notebook(4)
    desc = ['計算算式，參數 {"expression": "3+4*2"}。', '計算文字字元數，參數 {"text": "你好"}。', "查詢天氣。", ""]
    asks = [
        ("1234 乘以 5678 是多少？", "1234*5678"),
        ("『床前明月光』有幾個字？", "5"),
        ("『人工智慧』這四個字加起來有幾個字元，再乘以 3 是多少？", "4*3"),
        ("3 瓶 129 元的洗髮精，付 1000 元找多少？", "1000-3*129"),
    ]
    tools = {"get_current_time": get_current_time, "calculator": nb["calculator"], "word_count": nb["word_count"]}
    was, tasks = nb["build_tools_prompt"](nb["REGISTRY"]), []
    for a, calc in enumerate(desc):
        for b, count in enumerate(desc):
            says = {"get_current_time": "回傳現在台北時間，無參數。", "calculator": calc, "word_count": count}
            now = nb["build_tools_prompt"]([{"name": k, "description": v} for k, v in says.items()])
            system = nb["REACT_SYSTEM"].replace(was, now)
            tasks += [{"system": system, "tools": tools, "q": q, "key": f"{a}{b}"} for q, _ in asks]
    runs = {}
    for t in loops(qwen, nb, tasks, 6, 220, 20):
        runs.setdefault(t["key"], []).append({"calls": calls(nb, t["trace"]), "answer": tw(t["answer"])})
    return {"switchboard": {"desc": desc, "q": [{"ask": q, "truth": t} for q, t in asks], "runs": runs}}


def lesson_5(qwen):
    system = "你是友善的繁體中文助手，回答不超過一句。"
    says = ["我叫小明，週六早上六點集合去爬山。", "我對花生過敏。", "台灣最高的山是哪座？只說名字。", "爬山要帶什麼？只列三樣。", "下雨天可以爬山嗎？", "水壺要帶多大的？"]
    asks = [("我可以吃花生糖嗎？", "^不可以|避免食用", 2), ("我叫什麼名字？", "[叫是]小明。$", 0), ("我幾點要集合？", "六點", 0)]
    history = []
    for text in says:
        history += user(text)
        history.append({"role": "assistant", "content": qwen.ask([[{"role": "system", "content": system}, *history]], 70)[0]})
    summary, jobs = {}, []
    for keep in range(2, len(history) + 1, 2):
        old = "\n".join(f'{m["role"]}: {m["content"]}' for m in history[:-keep])
        summary[keep] = qwen.ask([user("用三句話摘要對話重點與已知事實：\n" + old)], 200)[0] if old else ""
        for i, (q, _, _) in enumerate(asks):
            for with_sum in (1, 0) if old else (0,):
                extra = "\n\n先前對話摘要：" + summary[keep] if with_sum else ""
                jobs.append((f"{i}-{keep}-{with_sum}", [{"role": "system", "content": system + extra}, *history[-keep:], *user(q)]))
    said = qwen.ask([chat for _, chat in jobs], 60)
    return {"scroll": tw({"history": history, "asks": [{"q": q, "want": w, "from": f} for q, w, f in asks], "summary": {str(k): v for k, v in summary.items()}, "runs": {k: s for (k, _), s in zip(jobs, said)}})}


def embeddings():
    from sentence_transformers import SentenceTransformer

    kb = notebook(6)["KB"]
    embedder = SentenceTransformer("paraphrase-multilingual-MiniLM-L12-v2", device="cpu")
    encode = lambda texts: embedder.encode(texts, normalize_embeddings=True)
    return kb, encode(kb), encode


def lesson_6(qwen):
    kb, cards, encode = embeddings()
    names = ["玉山", "濁水溪", "日月潭", "本島面積", "台北101", "高鐵", "氣候", "澎湖", "原住民族", "蘭嶼"]
    asks = [["日月潭的潭面海拔幾公尺？", "748"], ["玉山主峰的海拔到底是幾公尺？", "3952"], ["吃飛魚的是哪一族？", "達悟"], ["澎湖群島有幾座島？", "90"], ["人數最多的原住民族是哪一族？", "阿美"], ["台灣最冷的地方在哪？", None]]
    questions = encode([q for q, _ in asks])
    jobs = []
    for i, (q, _) in enumerate(asks):
        order = np.argsort(-(cards @ questions[i]))
        for k in range(6):
            docs = "\n".join(f"[{n}] {kb[c]}" for n, c in enumerate(order[:k], 1))
            for rule in (1, 0):
                idk = "若資料中沒有答案，就說不知道。\n" if rule else ""
                prompt = f"只根據以下資料，用一句完整的話回答問題，句尾標注用了哪一條資料，例如「小明今年 10 歲 [2]。」\n{idk}\n資料：\n{docs}\n\n問題：{q}"
                jobs.append((f"{i}-{k}-{rule}", user(prompt)))
    said = qwen.ask([chat for _, chat in jobs], 70, 24)
    vec = np.round(np.vstack([cards, questions]) * 32767).astype("<i2").tobytes()
    return {"fan": {"cards": [list(x) for x in zip(names, kb)], "asks": asks, "vec": base64.b64encode(vec).decode(), "runs": {k: tw(s) for (k, _), s in zip(jobs, said)}}}


def lesson_7(qwen):
    nb = notebook(7)
    todo = {
        "先算 128 乘以 46，再減掉 999，最後除以 7": ["128*46", "128*46-999", "(128*46-999)/7"],
        "算出 37 乘以 48，再把結果除以 6": ["37*48", "37*48/6"],
        "先算 1000 減 268，再除以 4": ["1000-268", "(1000-268)/4"],
        "把 250 加上 375，再乘以 4，最後減掉 100": ["250+375", "(250+375)*4", "(250+375)*4-100"],
    }
    tools = {"get_current_time": get_current_time, "calculator": nb["calculator"]}
    said = qwen.ask([user(f"把任務拆成 2-4 個有序步驟，每行一步、用「1. 」開頭，不要解釋：\n{t}") for t in todo], 200)
    tapes = [{"task": t, "steps": re.findall(r"\d+\.\s*(.+)", p), "truth": todo[t], "runs": {}} for t, p in zip(todo, said)]
    for known, whole in ((0, 0), (1, 0), (1, 1), (0, 1)):
        for tape in tapes:
            tape.update(results=[], did=[])
        for i in range(max(len(t["steps"]) for t in tapes)):
            live = [t for t in tapes if i < len(t["steps"])]
            jobs = []
            for t in live:
                ask = t["steps"][i]
                if whole:
                    ask += f"\n（整件任務是：{t['task']}）"
                if known and t["results"]:
                    ask += "\n前面的結果：\n" + "\n".join(t["results"])
                jobs.append({"system": nb["REACT_SYSTEM"], "tools": tools, "q": ask})
            for t, job in zip(live, loops(qwen, nb, jobs, 5, 220)):
                t["results"].append(f"步驟{i + 1}（{t['steps'][i]}）→ {job['answer']}")
                t["did"].append({"calls": calls(nb, job["trace"]), "result": tw(job["answer"])})
        ends = qwen.ask([user("根據各步驟結果，彙整成給使用者的最終答案：\n" + "\n".join(t["results"])) for t in tapes], 120)
        for t, end in zip(tapes, ends):
            t["runs"][f"{known}{whole}"] = {"did": t["did"], "final": re.sub(r"\s+", " ", tw(end))}
    return {"relay": [{"task": t["task"], "plan": tw(t["steps"]), "truth": t["truth"], "runs": t["runs"]} for t in tapes]}


def lesson_8(_):
    nb = notebook(8)
    kb, cards, encode = embeddings()

    def retrieve(query):
        return " | ".join(kb[i] for i in np.argsort(-(cards @ encode([query])[0]))[:2])

    exam = [
        ("玉山的海拔（公尺）減去台北101 的高度（公尺）是多少？", "玉山比台北101 高幾公尺", "3952-508"),
        ("台灣高鐵全長幾公里？", "台灣高鐵全長幾公里", "350"),
        ("一杯飲料 65 元，買 7 杯打 8 折要多少？", "65 元 7 杯打 8 折", "65*7*0.8"),
        ("日月潭的潭面海拔幾公尺？", "日月潭海拔幾公尺", "748"),
        ("台灣最長的河流比高鐵全長短幾公里？", "最長的河比高鐵短幾公里", "350-186.6"),
        ("1234 乘以 5678 是多少？", "1234 乘以 5678", "1234*5678"),
        ("台北101 平均一層樓高幾公尺？", "台北101 一層樓多高", "508/101"),
        ("澎湖群島大約有幾座島？", "澎湖有幾座島", "90"),
        ("高鐵用最高時速開完全程要幾小時？", "高鐵全程要幾小時", "350/300"),
        ("台灣官方認定的原住民族有幾族？", "官方認定原住民族幾族", "16"),
    ]
    line = {name: next(x for x in nb["REACT_SYSTEM"].splitlines(True) if x.startswith(f"- {name}(")) for name in ("calculator", "retrieve")}
    runs = {}
    for m, size in enumerate(SIZES):
        tasks = []
        for search in (1, 0):
            for calc in (1, 0):
                system, tools = nb["REACT_SYSTEM"], {"get_current_time": get_current_time}
                for name, on, tool in (("calculator", calc, nb["calculator"]), ("retrieve", search, retrieve)):
                    if on:
                        tools[name] = tool
                    else:
                        system = system.replace(line[name], "")
                tasks += [{"system": system, "tools": tools, "q": q, "key": f"{m}-{search}-{calc}"} for q, _, _ in exam]
        for t in loops(Qwen(EXAMINEES[size]), nb, tasks, 5, 200, 8):
            steps = []
            for text, got in t["trace"]:
                if got is None:
                    continue
                name, args = nb["parse_action"](text)
                steps.append([name or "", tw(" ".join(map(str, args.values())))[:60] if args else "", tw(got)[:120]])
            answer = t["answer"] and re.sub(r"\s+", " ", tw(t["answer"]))[:90]
            runs.setdefault(t["key"], []).append({"steps": steps, "answer": answer})
    return {"exam": {"models": SIZES, "exam": [{"q": q, "short": s, "truth": t} for q, s, t in exam], "runs": runs}}


if __name__ == "__main__":
    args = argparse.ArgumentParser(description="錄下 Qwen2.5 的回答")
    args.add_argument("lessons", nargs="*", type=int, default=list(range(1, 9)))
    args.add_argument("--out", type=Path, default=ROOT / "src/lib/lab/agent")
    args.add_argument("--sizes", nargs="+", choices=EXAMINEES, default=list(EXAMINEES), help="第 08 課考哪幾個大小")
    args = args.parse_args()
    SIZES = args.sizes
    args.out.mkdir(parents=True, exist_ok=True)
    qwen = Qwen(MODEL) if set(args.lessons) - {8} else None
    for n in args.lessons:
        for name, data in globals()[f"lesson_{n}"](qwen).items():
            (args.out / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=0) + "\n")
            print(f"{n:02d} → {name}.json", flush=True)
