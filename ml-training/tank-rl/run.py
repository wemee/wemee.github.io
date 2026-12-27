"""在 Colab 上跑，由 watch.py 啟動。工作的名字就說明了要練什麼：
    gate        側面鋼牆，種子 0
    gate-2      同一種規矩、同樣的練法，換一個亂數種子再練一次
    first-big-1 最早的規矩，大一號的模型
進度檔還在就接著練。每個工作自己一個行程，輸出在 /content/runs/<名字>/out.txt。
"""
import subprocess
import sys
import time
import traceback
from pathlib import Path

sys.path.insert(0, '/content')
RUNS = Path('/content/runs')
ALBUM = (0, .25, .5, 1, 1.5, 2, 3, 4, 6, 8, 12, 20)


def go(name, millions, **options):
    import train
    law, *rest = name.split('-')
    if 'big' in rest:
        options['width'] = train.BIG
    options['seed'] = next((int(r) for r in rest if r.isdigit()), 0)
    folder = RUNS / name
    folder.mkdir(parents=True, exist_ok=True)
    if (folder / 'done.json').exists():
        return
    print('== 開始練', name, flush=True)
    try:
        train.train(folder, f'/content/maps-{law}.bin.gz', int(millions * 1e6), law=law, **options)
    except BaseException:
        (folder / 'error.txt').write_text(traceback.format_exc())
        raise


def fleet(names, at_once, millions=20):
    """在背景跑，斷線也不受影響。已經在跑的先停掉，所以可以重複呼叫"""
    subprocess.run(['pkill', '-f', 'run.py (all|one) '])
    time.sleep(3)
    subprocess.Popen([sys.executable, '/content/run.py', 'all', str(at_once), str(millions), *names], start_new_session=True,
                     stdin=subprocess.DEVNULL, stdout=open('/content/fleet.txt', 'a'), stderr=subprocess.STDOUT)


def stay():
    """一直回報到全部練完。沒有連線在用的機器，Colab 約 20 分鐘就會收走"""
    while subprocess.run(['pgrep', '-f', 'run.py all '], capture_output=True).returncode == 0:
        for out in sorted(RUNS.glob('*/out.txt'), key=lambda f: f.stat().st_mtime)[-1:]:
            print(out.parent.name, (out.read_text().strip() or '剛開始').splitlines()[-1][:120], flush=True)
        time.sleep(60)


if __name__ == '__main__':
    what, count, millions, *names = sys.argv[1:]
    if what == 'one':
        # 只有種子 0 的小模型要留早期版本給「看它長大」
        go(names[0], float(millions), album=(ALBUM if '-' not in names[0] else (float(millions),)))
    else:
        left, busy = list(names), []
        while left or busy:
            busy = [p for p in busy if p.poll() is None]
            while left and len(busy) < int(count):
                name = left.pop(0)
                (RUNS / name).mkdir(parents=True, exist_ok=True)
                busy.append(subprocess.Popen([sys.executable, '/content/run.py', 'one', '1', millions, name],
                                             stdout=open(RUNS / name / 'out.txt', 'a'), stderr=subprocess.STDOUT))
                print('開始', name, flush=True)
            time.sleep(5)
