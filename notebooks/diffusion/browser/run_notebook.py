"""把 notebook 的副本整本跑過，印出來的字和圖存下來。原檔不會動。

用法：run_notebook.py <notebook> <輸出資料夾>（在放 mnist-src/ 的資料夾裡執行）
"""
import base64
import re
import sys
import time
from pathlib import Path

import nbformat
from nbclient import NotebookClient

src, out = Path(sys.argv[1]), Path(sys.argv[2]).resolve()
out.mkdir(parents=True, exist_ok=True)
name = src.name[:2]
SWAP = {
    '"cuda" if torch.cuda.is_available() else "cpu"': '"mps"',
    '.to("cuda")': '.to("mps")',
    '"./data"': f'"{Path("mnist-src").resolve()}"',
    "download=True": "download=False",
    "torch_dtype=torch.float16": 'torch_dtype=torch.float16, variant="fp16"',
}

nb = nbformat.read(src, 4)
for cell in nb.cells:
    if cell.cell_type == "code":
        cell.source = re.sub(r"(?m)^%pip.*$", "", cell.source)
        for a, b in SWAP.items():
            cell.source = cell.source.replace(a, b)
if name == "05":  # 預覽圖要用到 CLIP 看的那張照片
    nb.cells.append(nbformat.v4.new_code_cell('image.save("05-image.png")'))

start = time.time()
NotebookClient(nb, timeout=1150, kernel_name="python3", resources={"metadata": {"path": str(out)}}).execute()

lines, pics = [f"跑了 {time.time() - start:.0f}s"], 0
for cell in nb.cells:
    for o in cell.get("outputs", []):
        if o.output_type == "stream":
            lines.append(f"[{o.name}] {o.text}")
        elif "image/png" in o.get("data", {}):
            (out / f"{name}-{pics}.png").write_bytes(base64.b64decode(o.data["image/png"]))
            lines.append(f"圖 {name}-{pics}.png")
            pics += 1
(out / f"{name}.txt").write_text("\n".join(lines))
print(name, "整本跑完", lines[0])
