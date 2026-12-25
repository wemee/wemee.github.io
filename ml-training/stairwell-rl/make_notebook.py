"""把 stairwell.py 和 train.py 包成一個可以直接上傳 Colab 的檔案：python3 make_notebook.py"""

import json
from pathlib import Path

here = Path(__file__).parent


def cell(kind, text):
    extra = {'execution_count': None, 'outputs': []} if kind == 'code' else {}
    return {'cell_type': kind, 'metadata': {}, 'source': text.strip('\n').splitlines(keepends=True), **extra}


cells = [
    cell('markdown', """
# 下樓梯：強化學習訓練

1. 選單「執行階段 → 變更執行階段類型」，選 GPU。
2. 選單「執行階段 → 全部執行」，跳出視窗時允許存取 Google Drive。
3. 每玩一億步考一次試，連續 3 次沒進步就自動停，然後下載 `stairwell_ai.json`。

中途斷線：再按一次「全部執行」，會從上次存檔接著練。
"""),
    cell('code', """
CHEAT = False   # False：只看畫面上有的東西。True：還知道下一次跺腳的時間和畫面外的踏板
"""),
    cell('code', """
import torch
from google.colab import drive

assert torch.cuda.is_available(), '還沒選 GPU：執行階段 → 變更執行階段類型 → GPU'
print(torch.cuda.get_device_name())
drive.mount('/content/drive')
FOLDER = '/content/drive/MyDrive/stairwell-rl/' + ('cheat' if CHEAT else 'visible')
"""),
    cell('code', '%%writefile stairwell.py\n' + (here / 'stairwell.py').read_text()),
    cell('code', '%%writefile train.py\n' + (here / 'train.py').read_text()),
    cell('code', """
from train import export, train

train(FOLDER, cheat=CHEAT)
"""),
    cell('code', """
import csv
import matplotlib.pyplot as plt

rows = [[float(v) for v in row] for row in csv.reader(open(FOLDER + '/log.csv'))]
plt.figure(figsize=(9, 4))
plt.plot([r[0] for r in rows], [r[3] for r in rows], label='RL (mean, capped at 180)')
for name, seconds in [('random', 14), ('first-timer', 33), ('Mrs. Chang', 50), ('regular', 58)]:
    plt.axhline(seconds, ls='--', lw=1, color='gray')
    plt.text(0, seconds + 1, name, color='gray')
plt.xlabel('game steps played (x100M)'), plt.ylabel('seconds survived'), plt.ylim(0, 185), plt.legend()
plt.show()
"""),
    cell('code', """
from google.colab import files

files.download(str(export(FOLDER, CHEAT)))
"""),
]
notebook = {
    'nbformat': 4,
    'nbformat_minor': 0,
    'metadata': {'accelerator': 'GPU', 'colab': {'provenance': []}, 'kernelspec': {'name': 'python3', 'display_name': 'Python 3'}},
    'cells': cells,
}
out = here / 'stairwell_rl.ipynb'
out.write_text(json.dumps(notebook, ensure_ascii=False, indent=1))
print(out)
