/**
 * 一年的帳。水面是「沒輸沒贏」，一條線是一個人。
 * 先看第一個週六：很多人浮在水面上。然後鏡頭往後拉，五十二個週六擠進同一張圖。
 */
import { clamp, createLoop, damp, fitCanvas, mountMuteButton, reducedMotion } from '@/lib/kit';
import { THEMES } from './draw/theme';
import { expected } from './expected';
import type { MachineId } from './session';
import { sfx } from './sounds';
import { PEOPLE, SHOTS_PER_DAY, WEEKS } from './year';

const YEN = 4;
/** 第一個週六看多久、後面一整年看多久（秒） */
const FIRST = 4.5;
const REST = 9;
const STOPS = [1, 4, 12, 26, 52];
const num = (n: number) => Math.round(n).toLocaleString('zh-TW').replace('-', '−');
const signed = (n: number) => (n > 0 ? '+' : '') + num(n);

export function mountYear(root: HTMLElement, current: () => MachineId) {
  const canvas = root.querySelector('canvas')!;
  const receipt = root.querySelector<HTMLElement>('.yr-receipt')!;
  const intro = root.querySelector<HTMLElement>('.yr-text')!;
  const slot = root.querySelector<HTMLElement>('.yr-slot')!;
  const again = root.querySelector<HTMLButtonElement>('.yr-go')!;
  const still = reducedMotion();

  let worker: Worker | null = null;
  let machine: MachineId = 'digipachi';
  /** 每個人的帳，x 是第幾個週六（1 是第一天打完） */
  let xs: number[] = [];
  let lines: number[][] = [];
  let weeks = 0;
  let t = 0;
  let head = 0;
  let span = 1;
  let high = 1;
  let low = -1;
  /** 走過的最高點與最低點。都要留在畫面裡，鏡頭才不會忽遠忽近 */
  let peak = 400;
  let pit = -400;
  let printed = 0;
  let done = false;

  const at = (line: number[], x: number) => {
    let a = 0;
    let b = xs.length - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (xs[m] < x) a = m + 1;
      else b = m;
    }
    if (a === 0) return line[0] ?? 0;
    const k = clamp((x - xs[a - 1]) / (xs[a] - xs[a - 1]), 0, 1);
    return line[a - 1] + (line[a] - line[a - 1]) * k;
  };

  const print = (html: string, cls = '') => {
    const p = document.createElement('p');
    p.className = cls;
    p.innerHTML = html;
    receipt.append(p);
    sfx.printer();
  };

  const start = () => {
    worker?.terminate();
    machine = current();
    xs = [0];
    lines = Array.from({ length: PEOPLE }, () => [0]);
    weeks = 0;
    t = head = 0;
    span = high = 1;
    low = -1;
    peak = 400;
    pit = -400;
    printed = 0;
    done = false;
    receipt.innerHTML = '';
    print(`<b>${THEMES[machine].title}</b><span>101 人份</span>`, 'top');
    root.dataset.state = 'running';
    worker = new Worker(new URL('./year.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<{ week: number; points: number; data: Float32Array }>) => {
      for (let p = 1; p <= data.points; p++) xs.push(data.week + p / data.points);
      lines.forEach((line, i) => {
        for (let p = 0; p < data.points; p++) line.push(data.data[i * data.points + p]);
      });
      weeks = data.week + 1;
    };
    worker.postMessage({ machine, seed: Math.floor(Math.random() * 1e9) });
  };

  const total = () => {
    const last = lines.map((line) => line[line.length - 1]);
    const shots = SHOTS_PER_DAY * WEEKS;
    const mean = last.reduce((a, b) => a + b, 0) / PEOPLE;
    print(`<span>你打了</span><b>${num(shots)} 發</b>`, 'rule');
    print(`<span>坐了</span><b>${4 * WEEKS} 小時</b>`);
    print(`<span>你的輸贏</span><b>${signed(last[0] * YEN)} 圓</b>`, 'you');
    print(`<span>最好的那位</span><b>${signed(Math.max(...last) * YEN)} 圓</b>`);
    print(`<span>最慘的那位</span><b>${signed(Math.min(...last) * YEN)} 圓</b>`);
    print(`<span>101 個人平均</span><b>${signed(mean * YEN)} 圓</b>`, 'rule mean');
    print(`<span>等於每 100 顆拿回</span><b>${(100 * (1 + mean / shots)).toFixed(1)} 顆</b>`);
    print(`<span>公式說的是</span><b>${(expected[machine].rtp * 100).toFixed(1)} 顆</b>`);
  };

  /** 直的版面：圖夾在說明和收據中間那段空白 */
  let gap = [0, 0];
  const measure = () => { gap = [intro.offsetTop + intro.offsetHeight, slot.offsetTop]; };
  measure();
  const screen = fitCanvas(canvas, { onResize: () => { measure(); loop.step(0); } });

  const paint = () => {
    const g = screen.ctx;
    const { width: w, height: h } = screen;
    const wide = w >= 860;
    const top = wide ? h * 0.06 : gap[0] + 34;
    const bottom = wide ? h * 0.93 : gap[1] - 24;
    const left = wide ? w * 0.36 : 0;
    const right = w - (wide ? 150 : 98);
    const yOf = (balls: number) => top + ((high - balls) / (high - low)) * (bottom - top);
    const xOf = (x: number) => left + (x / span) * (right - left);
    const surface = yOf(0);

    g.fillStyle = '#04161b';
    g.fillRect(0, 0, w, h);
    const deep = g.createLinearGradient(0, surface, 0, h);
    deep.addColorStop(0, '#0f4a58');
    deep.addColorStop(0.45, '#08303a');
    deep.addColorStop(1, '#04161b');
    g.fillStyle = deep;
    g.fillRect(0, surface, w, h - surface);
    g.fillStyle = '#a9e4ea';
    g.fillRect(left, surface - 1, w - left, 2);

    // 刻度：每一格多少圓，跟著鏡頭換
    const rough = ((high - low) * YEN) / 4;
    const unit = 10 ** Math.floor(Math.log10(rough));
    const tick = [1, 2, 5, 10].map((k) => k * unit).find((k) => k >= rough)!;
    g.font = `500 ${wide ? 13 : 12}px ui-monospace, Menlo, monospace`;
    g.textBaseline = 'middle';
    g.textAlign = 'right';
    const you = lines.length ? yOf(at(lines[0], head)) : -99;
    for (let v = Math.ceil((low * YEN) / tick) * tick; v <= high * YEN; v += tick) {
      const y = yOf(v / YEN);
      if (v !== 0) {
        g.fillStyle = 'rgba(169,228,234,.14)';
        g.fillRect(left, y, w - left, 1);
      }
      if (y < (wide ? 60 : top - 20) || (wide && y > h - 20) || (!wide && v !== 0 && Math.abs(y - 10 - you) < 18)) continue;
      g.fillStyle = v === 0 ? '#eafdff' : 'rgba(200,238,243,.78)';
      g.fillText(v === 0 ? '沒輸沒贏' : signed(v), w - 12, y - 10);
    }

    // 週六的刻度
    const weekMarks: [string, number][] = [];
    for (const week of span < 1.5 ? [] : span < 9 ? [1, 2, 4, 8] : wide ? [13, 26, 39, 52] : [13, 26, 39]) {
      if (week > span) continue;
      const x = xOf(week);
      g.fillStyle = 'rgba(169,228,234,.5)';
      g.fillRect(x, surface - 5, 1, 10);
      weekMarks.push([`第 ${week} 週`, x]);
    }

    const trace = (line: number[]) => {
      g.beginPath();
      g.moveTo(xOf(0), surface);
      let px = -99;
      for (let i = 1; i < xs.length && xs[i] < head; i++) {
        const x = xOf(xs[i]);
        if (x - px < 1.2) continue;
        px = x;
        g.lineTo(x, yOf(line[i]));
      }
      const y = yOf(at(line, head));
      g.lineTo(xOf(head), y);
      return y;
    };
    g.lineJoin = 'round';
    const hx = xOf(head);
    g.lineWidth = 1.1;
    for (let i = 1; i < lines.length; i++) {
      const y = trace(lines[i]);
      const above = y < surface;
      g.strokeStyle = above ? 'rgba(234,253,255,.62)' : 'rgba(150,214,224,.3)';
      g.stroke();
      g.beginPath();
      g.arc(hx, y, wide ? 2.6 : 2, 0, 7);
      g.fillStyle = above ? '#eafdff' : 'rgba(150,214,224,.75)';
      g.fill();
    }
    // 週次最後才寫，壓在大家的線上面。寫在水面上方，因為大部分的線都往下走
    g.textAlign = 'center';
    g.lineWidth = 5;
    g.strokeStyle = '#04161b';
    g.fillStyle = '#c8eef3';
    for (const [label, x] of weekMarks) {
      g.strokeText(label, x, surface - 15);
      g.fillText(label, x, surface - 15);
    }
    if (lines.length) {
      const y = trace(lines[0]);
      g.lineWidth = 6;
      g.strokeStyle = '#04161b';
      g.stroke();
      g.lineWidth = 3.4;
      g.strokeStyle = '#ffc61a';
      g.stroke();
      g.beginPath();
      g.arc(hx, y, 7, 0, 7);
      g.fillStyle = '#ffc61a';
      g.fill();
      g.lineWidth = 2.5;
      g.strokeStyle = '#04161b';
      g.stroke();
      g.font = `800 19px 'Noto Sans TC', 'PingFang TC', sans-serif`;
      g.textAlign = 'left';
      g.lineWidth = 6;
      g.strokeText('你', hx + 13, y);
      g.fillStyle = '#ffc61a';
      g.fillText('你', hx + 13, y);
    }
  };

  const loop = createLoop({
    element: root,
    update(dt) {
      if (root.dataset.state === undefined || done) return;
      t += dt;
      const want = t < FIRST ? t / FIRST : WEEKS ** clamp((t - FIRST - 0.8) / REST, 0, 1);
      head = Math.min(still ? weeks : Math.max(head, want), weeks);
      span = Math.max(1, head);
      for (const line of lines) {
        const y = at(line, head);
        peak = Math.max(peak, y);
        pit = Math.min(pit, y);
      }
      high = still ? peak * 1.1 : Math.max(damp(high, peak * 1.1, 5, dt), peak);
      low = still ? pit * 1.1 : Math.min(damp(low, pit * 1.1, 5, dt), pit);
      while (printed < STOPS.length && head >= STOPS[printed] - 1e-6) {
        const week = STOPS[printed++];
        const up = lines.filter((line) => at(line, week) > 0).length;
        print(`<span>第 ${week} 個週六，還在水面上</span><b>${up} 人</b>`);
      }
      if (weeks === WEEKS && head >= WEEKS) {
        done = true;
        root.dataset.state = 'done';
        total();
      }
    },
    render: paint,
  });

  // 捲到這裡就自己開始，不必再按一次
  new IntersectionObserver((entries, observer) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    observer.disconnect();
    start();
  }, { threshold: 0.35 }).observe(root);
  again.addEventListener('click', start);
  mountMuteButton(root.querySelector<HTMLButtonElement>('.yr-mute')!);
  loop.start();
}
