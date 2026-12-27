"""在這台電腦跑，看守 Colab 上的訓練：開機器、上傳、每 3 分鐘把進度抓回 output/<名字>/。
停住不動、機器不見，都會自動重來並接著練；全部練完關機。名字的寫法見 run.py。
    python3 watch.py --maps 地圖資料夾 gate-1 gate-2 gate-big-1
--gpu 照順序試，開不到就試下一個。好的 GPU 一次練好幾個，T4 練一個就滿了。電腦不能睡著（caffeinate）。同一個帳號一次大概只能開一台 GPU。
"""
import argparse
import subprocess
import time
from pathlib import Path

HERE = Path(__file__).parent
SESSION = 'tanks'
ask = argparse.ArgumentParser()
ask.add_argument('--maps', type=Path, required=True)
ask.add_argument('--gpu', default='G4,H100,A100,L4,T4')
ask.add_argument('jobs', nargs='+')
args = ask.parse_args()
jobs = args.jobs
AT_ONCE = {'T4': 1, 'L4': 2}
at_once = 1


def colab(*words, wait=300, **more):
    try:
        r = subprocess.run(['colab', *words], capture_output=True, text=True, timeout=wait, **more)
        return r.returncode, r.stdout + r.stderr
    except subprocess.TimeoutExpired:
        return 1, 'timeout'


def say(text):
    print(time.strftime('%H:%M:%S'), text, flush=True)


def folder(job):
    path = HERE / 'output' / job
    path.mkdir(parents=True, exist_ok=True)
    return path


def left():
    return [j for j in jobs if not (folder(j) / 'done.json').exists() and not (folder(j) / 'error.txt').exists()]


def alive():
    return SESSION in colab('sessions')[1]


def prepare():
    """新機器：上傳程式、地圖、之前的進度"""
    global at_once
    for gpu in args.gpu.split(','):
        text = colab('new', '-s', SESSION, '--gpu', gpu, wait=600)[1]
        if 'READY' in text:
            at_once = AT_ONCE.get(gpu, 4)
            say(f'開到 {gpu}')
            break
        say(f'開不到 {gpu}：' + ' '.join(text.split())[-160:])
    else:
        return False
    for f in ('tanks.py', 'eyes.py', 'bots.py', 'train.py', 'run.py'):
        colab('upload', '-s', SESSION, str(HERE / f), f'/content/{f}')
    for law in {j.split('-')[0] for j in left()}:
        colab('upload', '-s', SESSION, str(args.maps / f'maps-{law}.bin.gz'), f'/content/maps-{law}.bin.gz')
    old = {j: [f for f in folder(j).iterdir() if f.suffix in ('.pt', '.csv')] for j in left()}
    if any(old.values()):
        colab('exec', '-s', SESSION, input=f"import os\nfor j in {list(old)}: os.makedirs('/content/runs/' + j, exist_ok=True)\n")
    for j, files in old.items():
        for f in files:
            colab('upload', '-s', SESSION, str(f), f'/content/runs/{j}/{f.name}')
    return True


def launch():
    code, text = colab('exec', '-s', SESSION, input=f'import sys\nsys.path.insert(0, "/content")\nimport run\nrun.fleet({left()}, {at_once})\n')
    say('啟動：' + '、'.join(left()) + (f'（指令失敗：{text.strip()[-300:]}）' if code else ''))


def hold():
    """保持一條連線，機器才不會被當成閒置收走"""
    log = open(HERE / 'output/hold.log', 'a')
    p = subprocess.Popen(['colab', 'exec', '-s', SESSION, '--timeout', '0'], stdin=subprocess.PIPE, stdout=log, stderr=log, text=True)
    p.stdin.write('import sys\nsys.path.insert(0, "/content")\nimport run\nrun.stay()\n')
    p.stdin.close()
    return p


def pull():
    """抓回新的檔案"""
    for j in left():
        code, text = colab('ls', '-s', SESSION, f'/content/runs/{j}')
        names = [] if code else [w for w in text.split() if w.endswith(('.pt', '.csv', '.json', '.txt'))]
        # done.json 最後抓，它在就代表其他檔都齊了
        for n in sorted(names, key=lambda n: n == 'done.json'):
            to = folder(j) / n
            if n.startswith(('brain-', 'age-')) and to.exists():
                continue
            part = to.with_suffix(to.suffix + '.part')
            if colab('download', '-s', SESSION, f'/content/runs/{j}/{n}', str(part))[0] == 0 and part.exists():
                part.rename(to)
        if (folder(j) / 'done.json').exists():
            say(f'{j} 練完')
        elif (folder(j) / 'error.txt').exists():
            say(f'{j} 出錯：' + (folder(j) / 'error.txt').read_text()[-400:])


def progress():
    return sum((folder(j) / 'log.csv').stat().st_size for j in jobs if (folder(j) / 'log.csv').exists())


fails = 0
while left() and fails < 8:
    if not alive() and not prepare():
        fails += 1
        time.sleep(120)
        continue
    launch()
    before, still, line = progress(), 0, hold()
    while left() and still < 5:
        time.sleep(180)
        pull()
        if not alive():
            say('機器不見了')
            break
        if line.poll() is not None:
            line = hold()
        now = progress()
        still = 0 if now > before else still + 1
        before = now
    if left():
        fails += 1
        line.kill()
        say('重新啟動')
colab('stop', '-s', SESSION)
say('全部結束，已關機' if not left() else '重試太多次，已關機，還沒練完：' + '、'.join(left()))
