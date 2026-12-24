/** 投影這一課的文具：鐵尺、透明三角板、迴紋針、橡皮筋、圖釘。純畫圖，不碰 DOM */
import { PENS, type Pt } from '../../paper/pen';
import { num, type Plot } from '../../paper/plot';
import { along, apart, onRuler, stretch } from './projection';

export interface Desk {
  /** 尺轉了幾弧度 */
  turn: number;
  /** 尺上印的刻度從哪到哪 */
  ruler: readonly [number, number];
  /** 尺尾巴的洞在哪個刻度 */
  hole: number;
  /** 圖釘 */
  pin: Pt;
  /** 迴紋針在哪個刻度；null 是第一題，還沒有 */
  clip: number | null;
  /** 橡皮筋抖動的位移，px */
  hum: number;
  /** 三角板的直角在哪個刻度 */
  square: number;
  /** 三角板兩條邊的長（數學單位）：立起來的、貼著尺的 */
  legs: readonly [number, number];
  /** 0～1：停穩了，影子和直角記號浮出來 */
  still: number;
  /** 拉過的地方：刻度與濃淡 */
  fan: readonly { s: number; alpha: number }[];
  /** 第三題：影子一樣的圖釘 */
  twins?: readonly number[];
  /** 斷掉的橡皮筋 */
  broken?: boolean;
  /** 第三題要對準的刻度 */
  goal?: number;
  /** 第一題放手沒對準：沿著三角板的邊往上畫一條紅線，看差多少 */
  probe?: number;
  /** 老師寫在圖上的字，和紙邊的寬度（px） */
  say?: string;
  left: number;
}

/** 尺尾巴的洞，半徑 px */
const HOLE = 14;
const INK = PENS.ink.color;
const RED = PENS.red.color;
const PRINTED = "'Huninn', 'Shell Round', 'PingFang TC', sans-serif";

/** 尺有多寬，px */
export const rulerWidth = (p: Plot) => Math.min(Math.max(p.ux * 0.86, 42), 74);

/** 在尺的座標裡畫：x 沿著刻度、y 往下是尺身，單位都是 px */
function inRuler(p: Plot, turn: number, draw: (g: CanvasRenderingContext2D) => void): void {
  const { g } = p;
  g.save();
  g.translate(...p.px([0, 0]));
  g.rotate(-turn);
  draw(g);
  g.restore();
}

function drawRuler(p: Plot, d: Desk): void {
  const wide = rulerWidth(p);
  const [x0, x1] = [d.ruler[0] * p.ux, d.ruler[1] * p.ux];
  inRuler(p, d.turn, (g) => {
    // 尾巴的洞是真的洞：底下的黃點（可以抓）會透出來
    const body = (dx: number, dy: number) => {
      g.beginPath();
      g.roundRect(x0 + dx, dy, x1 - x0, wide, [2, 2, 7, 7]);
      g.moveTo(d.hole * p.ux + dx + HOLE, wide / 2 + dy);
      g.arc(d.hole * p.ux + dx, wide / 2 + dy, HOLE, 0, 7);
    };
    g.fillStyle = 'rgba(31, 58, 110, 0.11)';
    body(5, 9);
    g.fill('evenodd');
    const steel = g.createLinearGradient(0, 0, 0, wide);
    steel.addColorStop(0, '#f6f8fc');
    steel.addColorStop(0.42, '#e3e9f2');
    steel.addColorStop(0.5, '#f1f4f9');
    steel.addColorStop(1, '#cdd6e4');
    g.fillStyle = steel;
    body(0, 0);
    g.fill('evenodd');
    g.strokeStyle = INK;
    g.lineWidth = 1.6;
    g.stroke();

    // 刻度：一格一公分，密的時候才印毫米
    const fine = p.ux * 0.1 >= 6.5 ? 10 : p.ux * 0.2 >= 6.5 ? 5 : 2;
    g.lineWidth = 1.1;
    g.beginPath();
    for (let i = Math.ceil((d.ruler[0] + 0.12) * fine); i <= (d.ruler[1] - 0.45) * fine; i++) {
      if (Math.abs(i / fine - d.hole) * p.ux < HOLE + 3) continue;
      const long = i % fine === 0 ? 0.36 : (i * 2) % fine === 0 ? 0.25 : 0.15;
      g.moveTo((i / fine) * p.ux, 1);
      g.lineTo((i / fine) * p.ux, wide * long);
    }
    g.stroke();
    g.fillStyle = INK;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `${Math.max(wide * 0.25, 13)}px ${PRINTED}`;
    for (let i = Math.ceil(d.ruler[0] + 0.12); i <= d.ruler[1] - 0.45; i++) if (Math.abs(i - d.hole) * p.ux > HOLE + 9) g.fillText(num(i), i * p.ux, wide * 0.56);
  });
}

/** 三角板的抓點在中間鏤空的地方 */
export const squareHandle = (turn: number, at: number, [up, base]: readonly [number, number]): Pt => onRuler(turn, at + base * 0.32, up * 0.27);

/** 尺尾巴的洞在尺身中間：抓著它轉 */
export const holeAt = (p: Plot, turn: number, end: number): Pt => onRuler(turn, end, -rulerWidth(p) / 2 / p.ux);

function drawShadow(p: Plot, d: Desk, s: number): void {
  const { g } = p;
  if (Math.abs(s) * p.ux < 2) return;
  // 一束和尺垂直的光：箭頭上每一點往下落在哪裡
  g.save();
  g.globalAlpha *= d.still * 0.62;
  const step = Math.max(0.5, 22 / p.ux);
  const h = apart(d.pin, d.turn);
  for (let k = step; k < Math.abs(s) - step * 0.4; k += step) {
    const x = Math.sign(s) * k;
    p.line(onRuler(d.turn, x, (h * x) / s), onRuler(d.turn, x), { pen: 'pencil', width: 1.1, dash: [3, 7], seed: 40 + Math.round(k * 10) });
  }
  g.restore();
  if (d.still < 0.01) return;
  const wide = rulerWidth(p);
  const strip = [onRuler(d.turn, 0), onRuler(d.turn, s), onRuler(d.turn, s, -wide / p.ux), onRuler(d.turn, 0, -wide / p.ux)].map((v) => p.px(v));
  g.save();
  g.globalAlpha *= d.still;
  g.globalCompositeOperation = 'multiply';
  p.fillPx(strip, 'ink', { part: 's', seed: 5, alpha: 0.55 });
  g.globalCompositeOperation = 'source-over';
  p.line([0, 0], onRuler(d.turn, s), { part: 's', width: 6.5, taper: 0 });
  g.restore();
}

function drawSquare(p: Plot, d: Desk): void {
  const { g } = p;
  const [up, base] = d.legs;
  const at = (x: number, y: number): Pt => p.px(onRuler(d.turn, d.square + x, y));
  const tri = (inset: number, dx = 0, dy = 0) => {
    // 內縮的三角形：三邊各往裡面退 inset
    const slope = up / base;
    const k = Math.sqrt(1 + slope * slope);
    const x0 = inset;
    const y0 = inset;
    const top = up - slope * x0 - inset * k;
    const right = (up - y0 - inset * k) / slope;
    return [at(x0, y0), at(x0, top), at(right, y0)].map(([x, y]) => [x + dx, y + dy] as Pt);
  };
  const path = (pts: readonly Pt[], r: number) => {
    const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    g.moveTo(...mid(pts[0], pts[1]));
    for (const i of [1, 2, 0]) g.arcTo(...pts[i], ...mid(pts[i], pts[(i + 1) % 3]), r);
    g.closePath();
  };
  const hole = base * 0.2;
  g.save();
  g.beginPath();
  path(tri(0, 6, 9), 3);
  path(tri(hole, 6, 9), 5);
  g.fillStyle = 'rgba(31, 58, 110, 0.10)';
  g.fill('evenodd');
  // 透明塑膠：底下的格子、橡皮筋都看得到
  g.beginPath();
  path(tri(0), 3);
  path(tri(hole), 5);
  const [a, b] = [at(0, up), at(base, 0)];
  const gloss = g.createLinearGradient(...a, ...b);
  gloss.addColorStop(0, 'rgba(150, 183, 226, 0.52)');
  gloss.addColorStop(0.45, 'rgba(190, 213, 242, 0.34)');
  gloss.addColorStop(0.55, 'rgba(255, 255, 255, 0.55)');
  gloss.addColorStop(0.62, 'rgba(170, 199, 236, 0.4)');
  gloss.addColorStop(1, 'rgba(140, 175, 222, 0.52)');
  g.fillStyle = gloss;
  g.fill('evenodd');
  g.strokeStyle = INK;
  g.lineWidth = 1.7;
  g.stroke();
  // 立起來那邊也印了刻度
  const fine = p.ux * 0.1 >= 6.5 ? 10 : p.ux * 0.2 >= 6.5 ? 5 : 2;
  g.lineWidth = 1;
  g.globalAlpha *= 0.75;
  g.beginPath();
  for (let i = 1; i < (up - 0.35) * fine; i++) {
    const long = i % fine === 0 ? 0.26 : (i * 2) % fine === 0 ? 0.18 : 0.1;
    g.moveTo(...at(0.012, i / fine));
    g.lineTo(...at(long * base * 0.42, i / fine));
  }
  g.stroke();
  g.restore();
}

/** 迴紋針：一條折了三次的鐵絲。上端的彎剛好勾在尺邊 */
function drawClip(p: Plot, turn: number, s: number): void {
  const k = Math.min(Math.max(p.ux / 62, 1), 1.45);
  inRuler(p, turn, (g) => {
    g.translate(s * p.ux, 0);
    g.scale(k, k);
    const wire = () => {
      g.beginPath();
      g.moveTo(-3.6, 16);
      g.lineTo(-3.6, 0);
      g.arc(0, 0, 3.6, Math.PI, 0);
      g.lineTo(3.6, 25);
      g.arc(-1.6, 25, 5.2, 0, Math.PI);
      g.lineTo(-6.8, -1);
      g.arc(0, -1, 6.8, Math.PI, 0);
      g.lineTo(6.8, 20);
    };
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.strokeStyle = '#fbfcfe';
    g.lineWidth = 5;
    wire();
    g.stroke();
    g.strokeStyle = INK;
    g.lineWidth = 2.3;
    wire();
    g.stroke();
  });
}

/** 橡皮筋是一圈，所以有兩股。越長越細，鬆的時候會垮 */
export function drawBand(p: Plot, from: Pt, to: Pt, hum: number, slack: number, { wide = 1, part = 'r' as string | undefined } = {}): void {
  const { g } = p;
  const [a, hook] = [p.px(from), p.px(to)];
  const full = Math.hypot(hook[0] - a[0], hook[1] - a[1]) || 1;
  const [ux, uy] = [(hook[0] - a[0]) / full, (hook[1] - a[1]) / full];
  // 勾在迴紋針的彎上，不是勾在正中間
  const len = Math.max(full - 5, 1);
  const b: Pt = [a[0] + ux * len, a[1] + uy * len];
  const [nx, ny] = [-uy, ux];
  const strand = (side: number): Pt[] =>
    Array.from({ length: 25 }, (_, i) => {
      const k = i / 24;
      const swell = Math.sin(k * Math.PI);
      const off = side * wide * (4.6 * (1 - 0.45 * swell) + slack * 14 * swell) + hum * swell;
      // 繞過圖釘和迴紋針的那兩端
      const pull = (k - 0.5) * 6 * (1 - Math.min(1, Math.min(k, 1 - k) * 8));
      return [a[0] + ux * (len * k + pull) + nx * off, a[1] + uy * (len * k + pull) + ny * off];
    });
  const width = Math.min(Math.max(4.4 * Math.sqrt((2.4 * p.ux) / len), 2.1), 5.2) * (0.3 + 0.7 * wide);
  const [l, r] = [strand(1), strand(-1)];
  // 黃色螢光筆墊在底下；筆畫自己畫，不用 ink 的
  if (part) p.ink([a, b], { part, pen: 'red', alpha: 0 });
  g.save();
  g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...l[0]);
  l.forEach((q) => g.lineTo(...q));
  r.reverse().forEach((q) => g.lineTo(...q));
  g.closePath();
  g.strokeStyle = '#a81f10';
  g.lineWidth = width;
  g.stroke();
  g.strokeStyle = RED;
  g.lineWidth = width - 1;
  g.stroke();
  g.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  g.lineWidth = Math.max(width * 0.24, 0.7);
  g.beginPath();
  l.forEach((q) => g.lineTo(q[0] - 0.8, q[1] - 0.8));
  g.stroke();
  g.restore();
}

/** 從上面看的圖釘。尖端就在 v */
export function drawPin(p: Plot, v: Pt, { r = 10, ghost = false } = {}): void {
  const { g } = p;
  const [x, y] = p.px(v);
  g.save();
  if (ghost) g.globalAlpha *= 0.55;
  g.fillStyle = 'rgba(31, 58, 110, 0.22)';
  g.beginPath();
  g.ellipse(x + 4, y + 5, r, r * 0.92, 0, 0, 7);
  g.fill();
  g.fillStyle = INK;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.fillStyle = '#4a72b8';
  g.beginPath();
  g.arc(x - r * 0.06, y - r * 0.08, r * 0.6, 0, 7);
  g.fill();
  g.fillStyle = 'rgba(255, 255, 255, 0.85)';
  g.beginPath();
  g.ellipse(x - r * 0.26, y - r * 0.32, r * 0.2, r * 0.13, -0.7, 0, 7);
  g.fill();
  g.restore();
}

function drawBroken(p: Plot, from: Pt): void {
  const [x, y] = p.px(from);
  const curl = (dx: number, dy: number, turns: number, seed: number) =>
    p.ink(
      Array.from({ length: 26 }, (_, i) => {
        const k = i / 25;
        const t = k * turns;
        return [x + dx * k + Math.cos(t) * 11 * k, y + dy * k + Math.sin(t) * 13 * k] as Pt;
      }),
      { pen: 'red', width: 3, seed },
    );
  curl(-46, 34, 7, 71);
  curl(34, 40, -6, 72);
}

export function drawDesk(p: Plot, d: Desk): void {
  const foot = along(d.pin, d.turn);
  const { g } = p;

  // 尺是一條沒有盡頭的線的一小段
  p.line(onRuler(d.turn, -40), onRuler(d.turn, 40), { part: 'a', pen: 'pencil', width: 1.4, seed: 11 });

  for (const { s, alpha } of d.fan) p.line(d.pin, onRuler(d.turn, s), { pen: 'pencil', width: 1, alpha: 0.42 * alpha, seed: 500 + Math.round(s * 20) });
  // 圓規畫一圈：半徑是最短那條，整個圓只碰到尺一次
  if (d.fan.length > 3 && d.still > 0 && d.clip !== null) {
    const down = d.turn - Math.PI / 2;
    p.circle(d.pin, apart(d.pin, d.turn), { pen: 'pencil', from: down - 0.95 * d.still, to: down + 0.95 * d.still, dash: [7, 6], alpha: 0.75 * d.still, seed: 21 });
  }

  drawRuler(p, d);
  if (d.goal !== undefined) {
    const wide = rulerWidth(p) / p.ux;
    p.line([0, 0], onRuler(d.turn, d.goal), { pen: 'red', width: 5, seed: 31, taper: 0 });
    p.line(onRuler(d.turn, d.goal, 0.28), onRuler(d.turn, d.goal, -wide), { pen: 'red', width: 2.6, seed: 32 });
    p.line(onRuler(d.turn, 0, 0.28), onRuler(d.turn, 0, -wide), { pen: 'red', width: 2.6, seed: 33 });
  }
  if (d.clip !== null) drawShadow(p, d, d.clip);
  if (d.twins?.length) {
    const top = Math.max(...d.twins);
    if (d.twins.length > 1) p.line(onRuler(d.turn, d.goal!), onRuler(d.turn, d.goal!, top + 0.8), { pen: 'red', width: 1.8, dash: [9, 7], seed: 34 });
    for (const h of d.twins) {
      const v = onRuler(d.turn, d.goal!, h);
      p.arrow([0, 0], v, { pen: 'pencil', width: 1.8, seed: 80 + Math.round(h * 10) });
      drawPin(p, v, { ghost: true, r: 9 });
    }
  }

  drawSquare(p, d);
  const long = Math.hypot(...d.pin);
  const tip = Math.max(1 - 12 / p.ux / long, 0.1);
  p.arrow([0, 0], [d.pin[0] * tip, d.pin[1] * tip], { part: 'v', width: 3.4, head: 17 });
  if (d.broken) drawBroken(p, d.pin);
  if (d.clip !== null) {
    const at = onRuler(d.turn, d.clip);
    const far = stretch(d.pin, d.turn, d.clip);
    drawBand(p, d.pin, at, d.hum, Math.max(0, 1 - far / 1.1));
    drawClip(p, d.turn, d.clip);
    if (d.still > 0.5 && far > 0.5) {
      g.save();
      g.globalAlpha *= (d.still - 0.5) * 2;
      p.angle(at, d.pin, [0, 0], { pen: 'red', r: 24, width: 2.6, part: '90', tolerance: 0.03 });
      g.restore();
    }
  }
  if (d.probe) {
    const [up] = d.legs;
    p.line(onRuler(d.turn, d.square, up * 0.2), onRuler(d.turn, d.square, apart(d.pin, d.turn) + 0.5), { pen: 'red', width: 2.2, dash: [9, 7], alpha: d.probe, seed: 36 });
  }
  // 原點：尺釘在這裡轉
  drawPin(p, [0, 0], { r: 6.5 });
  drawPin(p, d.pin);

  const small = p.w < 600;
  if (d.say) p.text(d.say, p.inv([d.left + (small ? 16 : 34), small ? 30 : 46]), { pen: 'red', size: small ? 20 : 27 });
  if (d.clip === null) return;

  const far = stretch(d.pin, d.turn, d.clip);
  const [mx, my] = p.px(onRuler(d.turn, (foot + d.clip) / 2, apart(d.pin, d.turn) / 2));
  // 迴紋針在左邊的時候，左邊是藍箭頭，數字改寫右邊
  const side = Math.min(Math.max((foot - d.clip) / 0.8, 0), 1) * 2 - 1;
  p.text(num(far, 1), p.inv([mx + side * (small ? 30 : 42), my]), { pen: 'red', size: small ? 24 : 34, align: 'center' });
  if (d.still < 0.02) return;
  // 影子多長，寫在尺的下面
  const [x, y] = p.px(onRuler(d.turn, d.clip / 2, -rulerWidth(p) / p.ux));
  g.save();
  g.globalAlpha *= d.still;
  g.translate(x, y);
  g.rotate(-d.turn);
  p.text(`影子 ${num(d.clip, 1)}`, p.inv([0, small ? 17 : 24]), { size: small ? 21 : 28, align: 'center' });
  g.restore();
}
