"""把 notebook 的副本整本跑一次，確認沒壞。只拿掉 %pip，其他原封不動；不會改到原本的檔案。

05～07 要連網路抓模型和範例圖。用法：run_notebook.py <輸出資料夾> <notebook>…
"""
import base64
import sys
from pathlib import Path

import nbformat
from nbclient import NotebookClient

out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=True)
for path in map(Path, sys.argv[2:]):
    nb = nbformat.read(path, 4)
    nb.cells = [c for c in nb.cells if "%pip" not in c.source]
    NotebookClient(nb, timeout=600, kernel_name="python3", resources={"metadata": {"path": str(out)}}).execute()
    text, n = [], 0
    for cell in nb.cells:
        for o in cell.get("outputs", []):
            text.append(o.get("text", ""))
            if png := o.get("data", {}).get("image/png"):
                (out / f"{path.stem[:2]}-{n}.png").write_bytes(base64.b64decode(png))
                n += 1
    (out / f"{path.stem[:2]}.txt").write_text("".join(text))
    print(path.name, "跑完", n, "張圖", flush=True)
    print("".join(text)[-1200:], flush=True)
