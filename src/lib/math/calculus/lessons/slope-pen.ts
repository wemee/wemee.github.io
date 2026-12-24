/** 第 1 課第二幕：拿尺沿著曲線滑，紅筆把每一點的斜率記成高度，描出來的就是導數。這裡只有函數、紀錄和畫 */
import { PENS, type Pt } from '../../paper/pen';
import { num, type Plot, type View } from '../../paper/plot';
import { getPreset } from '../presets';

export interface Specimen {
  id: string;
  /** TeX */
  f: string;
  df: string;
  at(x: number): number;
  slope(x: number): number;
  /** 描哪一段 */
  from: number;
  to: number;
  y: readonly [number, number];
  /** 描完之後老師寫的話 */
  remark: string;
}

const preset = (id: string) => {
  const p = getPreset(id)!;
  return { id, at: p.f, slope: p.fPrime };
};

export const SPECIMENS: Specimen[] = [
  { ...preset('parabola'), f: String.raw`x^2`, df: String.raw`2x`, from: -1.7, to: 1.7, y: [-3.7, 3.7], remark: '每往右走 1，就多陡 2。碗的斜率是一條直線。' },
  { ...preset('cubic'), f: String.raw`x^3 - x`, df: String.raw`3x^2 - 1`, from: -1.2, to: 1.2, y: [-1.8, 3.6], remark: '紅線穿過 0 的兩個地方，正好在藍線的山頂和谷底。' },
  { ...preset('sin'), f: String.raw`\sin x`, df: String.raw`\cos x`, from: -4.6, to: 4.6, y: [-2.4, 2.4], remark: '一樣的波浪，往左挪了四分之一圈。' },
  { ...preset('exp'), f: String.raw`e^x`, df: String.raw`e^x`, from: -3, to: 1.2, y: [-1, 3.7], remark: '紅線整條壓在藍線上：它現在有多高，就有多陡。e 就是這樣挑出來的數。' },
  { ...preset('gaussian'), f: String.raw`e^{-x^2}`, df: String.raw`-2x\,e^{-x^2}`, from: -2.6, to: 2.6, y: [-1.5, 1.7], remark: '山頂的斜率是 0，最陡的地方在半山腰。' },
  { id: 'abs', at: Math.abs, slope: (x) => (x === 0 ? NaN : Math.sign(x)), f: String.raw`|x|`, df: String.raw`\pm 1`, from: -2.2, to: 2.2, y: [-1.8, 2.7], remark: '左邊全是 −1，右邊全是 1。中間那一點，兩邊講的不一樣，所以沒有答案。' },
];

/* ------------------------------------------------ 描過哪些地方 */

const BINS = 200;

/** 紅筆走過的地方。手拖得再快，中間那段也算走過 */
export class Trace {
  private readonly seen = new Uint8Array(BINS);
  constructor(readonly s: Specimen) {}

  private bin(x: number): number {
    return Math.min(Math.max(Math.floor(((x - this.s.from) / (this.s.to - this.s.from)) * BINS), 0), BINS - 1);
  }
  mark(a: number, b = a): void {
    const [i, j] = [this.bin(a), this.bin(b)].sort((m, n) => m - n);
    this.seen.fill(1, i, j + 1);
  }
  get done(): number {
    return this.seen.reduce((s, v) => s + v, 0) / BINS;
  }
  fill(): void {
    this.seen.fill(1);
  }
  /** 連在一起的每一段 */
  runs(): Pt[] {
    const { from, to } = this.s;
    const x = (i: number) => from + ((to - from) * i) / BINS;
    const out: Pt[] = [];
    let start = -1;
    for (let i = 0; i <= BINS; i++) {
      if (this.seen[i] && start < 0) start = i;
      if (!this.seen[i] && start >= 0) {
        out.push([x(start), x(i)]);
        start = -1;
      }
    }
    return out;
  }
}

/* ------------------------------------------------ 畫 */

export const viewOf = (s: Specimen): View => {
  const pad = (s.to - s.from) * 0.06;
  return { x: [s.from - pad, s.to + pad], y: [s.y[0], s.y[1]] };
};

/** 一把貼在曲線上的尺，邊緣就是切線 */
function ruler(p: Plot, [x, y]: Pt, slope: number, alpha = 1): void {
  const { g } = p;
  const [cx, cy] = p.px([x, y]);
  const long = Math.min(Math.max(p.w * 0.17, 92), 150);
  const wide = long > 100 ? 30 : 24;
  g.save();
  g.globalAlpha *= alpha;
  g.translate(cx, cy);
  g.rotate(-Math.atan(slope));
  const box: Pt[] = [[-long, 1], [long, 1], [long, wide], [-long, wide]];
  p.fillPx(box, 'pencil', { alpha: 0.7, seed: 4 });
  for (let i = 0; i < 4; i++) p.ink([box[i], box[(i + 1) % 4]], { pen: 'pencil', width: 1.8, seed: 20 + i, taper: 0.1 });
  g.strokeStyle = PENS.pencil.color;
  g.lineWidth = 1.2;
  g.beginPath();
  for (let i = -Math.floor(long / 10) + 1; i * 10 < long; i++) {
    g.moveTo(i * 10, 2);
    g.lineTo(i * 10, i % 5 ? 7 : 12);
  }
  g.stroke();
  g.restore();
}

export interface PenLook {
  s: Specimen;
  /** 換題時上一條曲線慢慢變成這一條：0～1 */
  prev: Specimen;
  k: number;
  x: number;
  trace: Trace;
}

export function drawPen(p: Plot, { s, prev, k, x, trace }: PenLook): void {
  p.axes({ numbers: 1, x: 'x' });
  const f = k < 1 ? (u: number) => prev.at(u) + (s.at(u) - prev.at(u)) * k : s.at;
  const y = f(x);
  const m = s.slope(x);
  const steady = k === 1 && Number.isFinite(m);

  if (steady) ruler(p, [x, y], m);
  else if (k === 1) for (const side of [-1, 1]) ruler(p, [x, y], side, 0.45);
  // |x| 的尖端不能被「把點連起來」磨圓
  if (s.id === 'abs' && k === 1) for (const side of [-1, 1]) p.line([0, 0], [side * 6, 6], { width: 3, seed: 2 + side });
  else p.curve(f, { width: 3, seed: 3 });

  // 紅筆描過的地方
  if (k === 1) for (const [i, [a, b]] of trace.runs().entries()) {
    const cuts = s.id === 'abs' && a < 0 && b > 0 ? [[a, -1e-6], [1e-6, b]] : [[a, b]];
    for (const [c, d] of cuts) if (d - c > 0.01) p.curve(s.slope, { pen: 'red', width: 3.6, from: c, to: d, seed: 60 + i, taper: 0.1 });
  }
  if (!steady) {
    if (k === 1) for (const v of [-1, 1]) p.circle([0, v], 7 / p.ux, { pen: 'red', width: 2, fill: '#fbfcfe', seed: 9 });
    return;
  }

  // 往右 1，往上就是斜率；同樣高的紅線搬到橫軸上，尖端就是紅筆
  const right = p.px([x + 1, 0])[0] < p.w - p.covered - 12;
  const run = right ? 1 : -1;
  // 紅筆剛好在抓點附近（eˣ 全程都是）：數字往左讓，不要壓在黃色上
  const near = Math.abs(p.px([x, m])[1] - p.px([x, y])[1]) < 44 && (m >= 0) === m <= y;
  p.line([x, y], [x + run, y], { pen: 'pencil', width: 1.8, part: 'one', dash: [6, 5] });
  p.line([x + run, y], [x + run, y + run * m], { pen: 'red', width: 2.6, part: 'rise' });
  p.text('1', [x + run / 2, y], { pen: 'pencil', size: 20, dy: m * run > 0 || (near && run < 0) ? 15 : -14, align: 'center', part: 'one' });
  p.line([x, 0], [x, m], { pen: 'red', width: 2.6, part: 'rise' });
  p.dot([x, m], { pen: 'red', r: 6 });
  p.dot([x, y], { r: 5 });
  p.text(num(m, 2), [x, m], { pen: 'red', size: 26, dy: m >= 0 ? -26 : 26, dx: near ? -22 : 0, align: near ? 'right' : 'center', part: 'rise' });
}
