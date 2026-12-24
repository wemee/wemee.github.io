/**
 * 第 2 課第二幕：三把一樣長的尺 x、y、z，中間拉滿線，每一條線是 x → f(x) → g(f(x))。
 * 尺的刻度一樣大，所以線散開就是倍率大於 1、擠在一起就是小於 1、交叉就是負的。
 * 函數、哪裡會停住、怎麼畫都在這裡；接線在 chain-weave.mount.ts。
 */
import { PENS, type Pt } from '../../paper/pen';
import { num, type Plot, type View } from '../../paper/plot';
import { getPreset } from '../presets';

export interface Machine {
  name: string;
  at(v: number): number;
  slope(v: number): number;
}
const machine = (id: string, name: string): Machine => {
  const p = getPreset(id)!;
  return { name, at: p.f, slope: p.fPrime };
};
/** 名字裡的 ● 換成 x 或 y */
export const MACHINES: readonly Machine[] = [
  machine('parabola', '●²'),
  machine('sin', 'sin ●'),
  machine('cubic', '●³ − ●'),
  machine('cos', 'cos ●'),
  machine('exp', 'e^●'),
  machine('gaussian', 'e^(−●²)'),
];

/** 尺畫到 ±3.2 */
const REACH = 3.15;
export const VIEW: View = { x: [-3.35, 3.35], y: [-0.14, 2.05], free: true };

/** x 從 0 往兩邊最多能走到哪，y 和 z 才不會跑出尺外面 */
export function span(f: Machine, g: Machine): [number, number] {
  const ok = (x: number) => Math.abs(f.at(x)) <= REACH && Math.abs(g.at(f.at(x))) <= REACH;
  const walk = (dir: number) => {
    let x = 0;
    while (Math.abs(x) < 2.6 && ok(x + dir * 0.01)) x += dir * 0.01;
    return x;
  };
  return [walk(-1), walk(1)];
}

export const slopes = (f: Machine, g: Machine, x: number) => {
  const [a, b] = [f.slope(x), g.slope(f.at(x))];
  return { f: a, g: b, all: a * b };
};

/** 寫在紙上的總倍率：用畫面上看得到的兩個數相乘，拿筆驗算才會對 */
export const written = (m: { f: number; g: number }): number => Number(m.f.toFixed(2)) * Number(m.g.toFixed(2));

export interface Stop {
  x: number;
  /** 誰停住的：y 先不動了，還是 y 在動、g 把它壓平 */
  why: 'f' | 'g';
}

/** 推 x、z 卻不動的地方 */
export function stops(f: Machine, g: Machine): Stop[] {
  const [from, to] = span(f, g);
  const found: Stop[] = [];
  const seek = (h: (x: number) => number, why: 'f' | 'g') => {
    const n = 600;
    const at = (i: number) => from + ((to - from) * (i + 0.37)) / (n + 1);
    for (let i = 0; i < n; i++) {
      let [a, b] = [at(i), at(i + 1)];
      if (h(a) * h(b) > 0) continue;
      for (let k = 0; k < 50; k++) {
        const mid = (a + b) / 2;
        if (h(a) * h(mid) <= 0) b = mid;
        else a = mid;
      }
      const x = (a + b) / 2;
      if (!found.some((s) => Math.abs(s.x - x) < 1e-6)) found.push({ x, why });
    }
  };
  seek((x) => f.slope(x), 'f');
  seek((x) => g.slope(f.at(x)), 'g');
  return found.sort((a, b) => a.x - b.x);
}

/* ------------------------------------------------ 畫 */

export interface WeaveLook {
  f: Machine;
  g: Machine;
  x: number;
  /** 手抖多寬（一半） */
  d: number;
}

const ROW = { x: 2, y: 1, z: 0 };
/** 尺的一半高，px */
const HALF = 15;
const STEP = 0.1;

export function drawWeave(p: Plot, { f, g, x, d }: WeaveLook): void {
  const [from, to] = span(f, g);
  const at = (v: number, row: number, side: number): Pt => {
    const [px, py] = p.px([v, row]);
    return [px, py + side * HALF];
  };
  const { g: c } = p;

  // 線。很多很細，直接描，不用筆刷
  c.save();
  c.strokeStyle = PENS.pencil.color;
  c.globalAlpha = 0.5;
  c.lineWidth = 1.1;
  c.beginPath();
  for (let i = Math.ceil(from / STEP); i <= to / STEP; i++) {
    const y = f.at(i * STEP);
    for (const [a, b] of [[at(i * STEP, ROW.x, 1), at(y, ROW.y, -1)], [at(y, ROW.y, 1), at(g.at(y), ROW.z, -1)]]) {
      c.moveTo(...a);
      c.lineTo(...b);
    }
  }
  c.stroke();
  c.restore();

  // 手抖的那一小段：一條帶子。翻面就換顏色
  const [x0, x1] = [Math.max(x - d, from), Math.min(x + d, to)];
  const [y0, y1] = [f.at(x0), f.at(x1)];
  const [z0, z1] = [g.at(y0), g.at(y1)];
  const front = ribbon(p, at(x0, ROW.x, 1), at(x1, ROW.x, 1), at(y0, ROW.y, -1), at(y1, ROW.y, -1), 'f');
  const back = ribbon(p, at(y0, ROW.y, 1), at(y1, ROW.y, 1), at(z0, ROW.z, -1), at(z1, ROW.z, -1), 'g');

  for (const [name, row, a, b, tone] of [['x', ROW.x, x0, x1, 'red'], ['y', ROW.y, y0, y1, front], ['z', ROW.z, z0, z1, back]] as const) {
    ruler(p, name, row);
    // 尺上紅的這一段，就是這把尺被推了多少
    const [l, r] = [at(Math.min(a, b), row, 0), at(Math.max(a, b), row, 0)];
    c.save();
    c.globalAlpha = 0.85;
    c.fillStyle = PENS[tone].color;
    c.fillRect(l[0] - 1.5, l[1] - HALF + 2, r[0] - l[0] + 3, HALF * 2 - 4);
    c.restore();
  }

  // 手抓的地方：黃色圓底墊在畫布下面，挖洞露出來
  const [hx, hy] = at(x, ROW.x, 0);
  c.save();
  c.globalCompositeOperation = 'destination-out';
  c.beginPath();
  c.arc(hx, hy, HALF - 1, 0, 7);
  c.fill();
  c.restore();
  p.circle([x, ROW.x], [(HALF - 1) / p.ux, (HALF - 1) / p.uy], { pen: 'ink', width: 2.6, seed: 30 });

  const m = slopes(f, g, x);
  const times = (k: number) => (num(k).startsWith('−') ? `×(${num(k)})` : `×${num(k)}`);
  const tone = (k: number) => (num(k).startsWith('−') ? 'ink' : 'red');
  const size = p.w < 700 ? 23 : 32;
  const y = f.at(x);
  const spots: [number, number, number, number, string][] = [
    [(x + y) / 2, 1.5, (x1 - x0 + Math.abs(y1 - y0)) / 4, m.f, 'f'],
    [(y + g.at(y)) / 2, 0.5, (Math.abs(y1 - y0) + Math.abs(z1 - z0)) / 4, m.g, 'g'],
  ];
  for (const [u, row, half, k, part] of spots) {
    const left = p.px([u, row])[0] + half * p.ux + 16 + times(k).length * size * 0.56 > p.w - 6;
    p.text(times(k), [u, row], { pen: tone(k), size, dx: (half * p.ux + 16) * (left ? -1 : 1), align: left ? 'right' : 'left', part });
  }
  const z = g.at(y);
  // 答案寫在 z 正下方，靠邊的時候往裡面讓，不要被紙邊切掉
  const answer = `＝ ${times(written(m))}`;
  const half = (answer.length * size * 1.25 * 0.58) / 2 + 10;
  const [zx] = p.px([z, ROW.z]);
  p.text(answer, [z, ROW.z], { pen: tone(written(m)), size: size * 1.25, dx: Math.min(Math.max(zx, p.ox - 3.2 * p.ux + half), p.w - p.covered - half) - zx, dy: HALF + size * 0.9, align: 'center', part: 'all' });
}

/** 上面 a0–a1，下面 b0–b1。左右交叉就是翻面，回傳翻完之後是哪一面 */
function ribbon(p: Plot, a0: Pt, a1: Pt, b0: Pt, b1: Pt, part: string): 'red' | 'ink' {
  const face = (w: number): 'red' | 'ink' => (w >= 0 ? 'red' : 'ink');
  const [top, bottom] = [a1[0] - a0[0], b1[0] - b0[0]];
  if (top * bottom >= 0) {
    p.fillPx([a0, a1, b1, b0], face(top || bottom), { alpha: 1.5, seed: 5 });
  } else {
    const k = Math.abs(top) / (Math.abs(top) + Math.abs(bottom));
    const cross: Pt = [a0[0] + (b0[0] - a0[0]) * k, a0[1] + (b0[1] - a0[1]) * k];
    p.fillPx([a0, a1, cross], face(top), { alpha: 1.5, seed: 5 });
    p.fillPx([cross, b0, b1], face(bottom), { alpha: 1.5, seed: 5 });
  }
  const seed = part === 'f' ? 20 : 24;
  p.line(p.inv(a0), p.inv(b0), { pen: 'red', width: 2.4, seed, part });
  p.line(p.inv(a1), p.inv(b1), { pen: 'red', width: 2.4, seed: seed + 1, part });
  return face(bottom);
}

function ruler(p: Plot, name: string, row: number): void {
  const { g } = p;
  const [, y] = p.px([0, row]);
  const [l, r] = [p.px([-3.25, row])[0], p.px([3.25, row])[0]];
  g.save();
  g.fillStyle = '#fbfcfe';
  g.fillRect(l, y - HALF, r - l, HALF * 2);
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = 1.6;
  g.strokeRect(l, y - HALF, r - l, HALF * 2);
  g.beginPath();
  for (let i = -30; i <= 30; i++) {
    const [px] = p.px([i / 10, row]);
    const len = i % 10 === 0 ? 0 : i % 5 === 0 ? 8 : 5;
    g.moveTo(px, y - HALF);
    g.lineTo(px, y - HALF + len);
    g.moveTo(px, y + HALF);
    g.lineTo(px, y + HALF - len);
  }
  g.lineWidth = 1;
  g.stroke();
  g.restore();
  for (let i = -3; i <= 3; i++) p.text(num(i), [i, row], { size: 17, align: 'center', halo: false });
  p.text(name, [-3.25, row], { size: 28, dx: 12, dy: -HALF - 18 });
}
