/** 早餐店的九宮日報。點哪一格，藍色鉛筆就過去把那個數字寫上 */
import { digit, drawStroke, lengthOf, loop as ring, makeGrain, type Grain, type Stroke } from '@/components/sudoku/ink';
import { drawPencil } from '@/components/sudoku/pencil';
import { clamp, damp, ease } from '@/lib/kit/juice';
import { createRng } from '@/lib/kit/rng';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { onTap, paper, type Room } from '../room';

const GIVEN = '306001005090000013000306080001083042600000009840950100070508000460000020100200408';
const ANSWER = '386491275794825613512376984951683742623714859847952136279548361468139527135267498';
const HOLD = 0.92;
const make = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: Math.ceil(w), height: Math.ceil(h) });

export function mount(box: HTMLElement): Room {
  const rng = createRng(7);
  const spare = [...GIVEN].flatMap((c, i) => (c === '0' ? [i] : []));
  let sheetArt: HTMLCanvasElement;
  let ink: HTMLCanvasElement;
  let grain: Grain;
  let pencil: HTMLCanvasElement;
  let cell = 40;
  let left = 0;
  let top = 0;
  let dpr = 1;
  let written: number[] = [];
  let job: { cell: number; strokes: Stroke[]; total: number; t: number } | null = null;
  let queue: number[] = [];
  const tip = { x: 0, y: 0, lift: 0 };
  let idle = 1;
  let clock = 0;
  let over = 0;

  const middle = (i: number) => [left + ((i % 9) + 0.5) * cell, top + (Math.floor(i / 9) + 0.5) * cell] as const;
  const strokesOf = (i: number) => digit(Number(ANSWER[i]), ...middle(i), cell * 0.58, i + 3, 'blue');
  const print = () => {
    const g = ink.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, box.clientWidth, box.clientHeight);
    for (const i of written) for (const s of strokesOf(i)) drawStroke(g, s, grain);
  };
  const paint = (w: number, h: number) => {
    dpr = Math.min(devicePixelRatio || 1, 2);
    cell = Math.min(w - 30, h - 30) / 9;
    left = (w - cell * 9) / 2;
    top = (h - cell * 9) / 2;
    sheetArt = make(w * dpr, h * dpr);
    const g = sheetArt.getContext('2d')!;
    g.scale(dpr, dpr);
    g.fillStyle = '#eae5d6';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < (w * h) / 14; i++) {
      g.fillStyle = rng.chance(0.5) ? 'rgba(255,255,250,.3)' : 'rgba(90,80,60,.09)';
      g.fillRect(rng.range(0, w), rng.range(0, h), rng.range(0.6, 2), rng.range(0.6, 1.4));
    }
    g.strokeStyle = g.fillStyle = '#1f1d1a';
    for (let k = 0; k <= 9; k++) {
      g.lineWidth = k % 3 ? 1 : 3;
      g.beginPath();
      g.moveTo(left + k * cell, top - 1);
      g.lineTo(left + k * cell, top + 9 * cell + 1);
      g.moveTo(left - 1, top + k * cell);
      g.lineTo(left + 9 * cell + 1, top + k * cell);
      g.stroke();
    }
    g.lineWidth = 1;
    g.strokeRect(left - 6, top - 6, cell * 9 + 12, cell * 9 + 12);
    g.font = `900 ${cell * 0.66}px 'Home Serif', 'Songti TC', serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    [...GIVEN].forEach((c, i) => c !== '0' && g.fillText(c, middle(i)[0], middle(i)[1] + cell * 0.04));
    ink = make(w * dpr, h * dpr);
    grain = makeGrain(make, dpr);
    const length = Math.max(170, w * 0.52);
    const thick = length * 0.066;
    pencil = make((length + 10) * dpr, (thick + 10) * dpr);
    const p = pencil.getContext('2d')!;
    p.scale(dpr, dpr);
    p.translate(length / 2 + 5, thick / 2 + 5);
    drawPencil(p, length, thick);
    if (!tip.x) [tip.x, tip.y] = [left + cell * 6.2, top + cell * 5.6];
    print();
  };
  const begin = (i: number) => {
    const strokes = strokesOf(i);
    job = { cell: i, strokes, total: strokes.reduce((n, s) => n + lengthOf(s), 0), t: -0.32 };
  };
  const done = () => written.length === spare.length;

  const view = paper(box, {
    maxDpr: 2,
    resize: () => paint(box.clientWidth, box.clientHeight),
    update(dt) {
      clock += dt;
      if (over) {
        over += dt;
        if (over > 3.2) {
          over = 0;
          written = [];
          print();
        }
        return;
      }
      if (!job) {
        const next = queue.shift();
        if (next !== undefined && !written.includes(next)) begin(next);
        else if ((idle -= dt) < 0) {
          // 沒人點就自己慢慢寫，從最擠的地方開始看起來才像在想
          const open = spare.filter((i) => !written.includes(i));
          if (open.length) begin(open[Math.floor(rng.next() * Math.min(open.length, 9))]);
          idle = 2.6;
        }
        tip.lift = damp(tip.lift, 16, 5, dt);
        return;
      }
      job.t += dt * (queue.length ? 2 : 1);
      const goal = pointOn(job, clamp(job.t / 0.42, 0, 1));
      const writing = job.t >= 0;
      tip.x = damp(tip.x, goal[0], writing ? 60 : 13, dt);
      tip.y = damp(tip.y, goal[1], writing ? 60 : 13, dt);
      tip.lift = damp(tip.lift, writing ? 0 : 14, 16, dt);
      if (audible() && writing && job.t < 0.02) sound.noise({ attack: 0.02, hold: 0.2, release: 0.12, gain: 0.06, filter: { type: 'bandpass', freq: 3800, q: 0.9 }, id: 'pen' });
      if (job.t < 0.48) return;
      written.push(job.cell);
      const g = ink.getContext('2d')!;
      for (const s of job.strokes) drawStroke(g, s, grain);
      job = null;
      if (done()) over = 0.001;
    },
    render(g) {
      const { width: w, height: h } = view;
      g.drawImage(sheetArt, 0, 0, w, h);
      g.drawImage(ink, 0, 0, w, h);
      if (job) {
        let far = clamp(job.t / 0.42, 0, 1) * job.total;
        for (const s of job.strokes) {
          const n = lengthOf(s);
          drawStroke(g, s, grain, clamp(far / n, 0, 1));
          far -= n;
        }
      }
      if (over) drawStroke(g, ring(left - 4, top - 4, cell * 9 + 8, cell * 9 + 8, createRng(3), 'red', 4), grain, ease.inOutCubic(clamp(over / 0.9, 0, 1)));
      const sway = Math.sin(clock * 1.4) * 0.03;
      const long = pencil.width / dpr - 10;
      const cx = tip.x + (Math.cos(HOLD + sway) * long) / 2;
      const cy = tip.y - tip.lift + (Math.sin(HOLD + sway) * long) / 2;
      for (const shade of [true, false]) {
        g.save();
        // 影子落在右下，筆離紙越高離得越遠
        g.translate(cx + (shade ? 7 + tip.lift * 0.5 : 0), cy + (shade ? 9 + tip.lift : 0));
        g.rotate(HOLD + sway + Math.PI);
        if (shade) {
          g.fillStyle = 'rgba(40,34,24,.22)';
          g.fillRect(-long / 2 + 12, -long * 0.03, long - 24, long * 0.06);
        } else g.drawImage(pencil, -long / 2 - 5, -pencil.height / dpr / 2, pencil.width / dpr, pencil.height / dpr);
        g.restore();
      }
    },
  });
  function pointOn(j: NonNullable<typeof job>, k: number) {
    let far = k * j.total;
    for (const s of j.strokes) {
      const n = lengthOf(s);
      if (far <= n) return s.pts[Math.min(s.pts.length - 1, Math.floor((far / n) * s.pts.length))];
      far -= n;
    }
    const last = j.strokes[j.strokes.length - 1].pts;
    return last[last.length - 1];
  }
  // 印刷的數字用網頁字型，載好再重印一次
  void document.fonts.load("900 24px 'Home Serif'", GIVEN).then(() => paint(box.clientWidth, box.clientHeight));
  onTap(box, (p) => {
    const [x, y] = [Math.floor((p.x - left) / cell), Math.floor((p.y - top) / cell)];
    if (x < 0 || y < 0 || x > 8 || y > 8) return;
    const i = y * 9 + x;
    if (GIVEN[i] === '0' && !written.includes(i) && !queue.includes(i) && job?.cell !== i) queue = [...queue.slice(-3), i];
    idle = 4;
  });
  return {};
}
