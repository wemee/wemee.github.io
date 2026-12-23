/** 第 1 課的畫：一隻貓，和蓋在牠身上的放大鏡。只畫，不改狀態；座標怎麼算在 slope-tangent.ts */
import { PENS, grain, write, type Pt } from '../../paper/pen';
import { Plot, num } from '../../paper/plot';
import { CAT, EARS, ZOOM_MAX, height, sides, view, type Glass } from './slope-tangent';

const GROUND = -1.3;

/* ------------------------------------------------ 放大鏡擺在哪（px） */

export interface Frame {
  /** 鏡片中心、鏡片半徑、鏡框寬 */
  c: Pt;
  r: number;
  ring: number;
  /** 柄的方向（畫布角度，往下是正的）與柄尾離中心多遠 */
  tilt: number;
  reach: number;
  /** 柄尾的洞、鏡框上那顆旋鈕 */
  hand: Pt;
  knob: Pt;
}

/** 轉 90 度放大 10 倍 */
export const TURN = Math.PI / 2;
/** 旋鈕在 ×1 的時候停在左上方 */
const KNOB = -0.75 * Math.PI;
export const TILT = 0.95;

/** left：左邊被紙邊蓋住多寬 */
export function frame(p: Plot, s: Glass, left = 0, tilt = TILT): Frame {
  const r = Math.min(Math.max(Math.min((p.w - left) * 0.155, p.h * 0.19), 80), 150);
  const ring = r > 100 ? 30 : 24;
  const c = p.px([s.x, height(s.x, s.fur)]);
  const reach = (r + ring) * 1.62;
  const at = (t: number, d: number): Pt => [c[0] + Math.cos(t) * d, c[1] + Math.sin(t) * d];
  return { c, r, ring, tilt, reach, hand: at(tilt, reach), knob: at(KNOB + Math.log10(s.zoom) * TURN, r + ring / 2) };
}

/** 柄不可以伸到紙外面（bottom 是底下的按鈕佔多高）：從現在的方向開始，往兩邊找最近的一個擺得下的角度 */
export function comfy(p: Plot, f: Frame, left = 0, bottom = 0): number {
  const ok = (t: number) => {
    const [x, y] = [f.c[0] + Math.cos(t) * f.reach, f.c[1] + Math.sin(t) * f.reach];
    return x > left + 26 && x < p.w - 26 && y > 26 && y < p.h - bottom - 26;
  };
  for (let d = 0; d < Math.PI; d += 0.01) {
    if (ok(f.tilt + d)) return f.tilt + d;
    if (ok(f.tilt - d)) return f.tilt - d;
  }
  return f.tilt;
}

const smooth = (k: number) => {
  const t = Math.min(Math.max(k, 0), 1);
  return t * t * (3 - 2 * t);
};

/** 量斜率用的 h：讓 Q 點剛好落在鏡片邊緣內側，線再陡也看得到整個三角形 */
export function stepOf(p: Plot, s: Glass, f: Frame): number {
  const reach = (f.r * 0.8) / p.ux;
  let [a, b] = [0, reach];
  for (let i = 0; i < 30; i++) {
    const u = (a + b) / 2;
    if (Math.hypot(u, view({ ...s, fur: 0 }, u)) < reach) a = u;
    else b = u;
  }
  return a / s.zoom;
}

/* ------------------------------------------------ 貓 */

/** 貓身上的鉛筆線。鏡片裡用另一個 Plot 再畫一次，就是放大的樣子 */
function doodles(p: Plot, fur: number, k = 1): void {
  const w = 2 * Math.min(k, 2.4);
  const o = { pen: 'pencil', width: w } as const;
  const [hx, hy] = [2.12, 0.42];
  if (fur < 0.5) {
    // 睡著：兩道往下彎的眼睛
    for (const [i, x] of [-0.42, 0.42].entries()) p.circle([hx + x, hy + 0.2], [0.17, 0.12], { ...o, pen: 'ink', width: w * 1.3, from: Math.PI * 1.08, to: Math.PI * 1.92, seed: 40 + i });
  } else {
    // 嚇醒：眼睛瞪圓
    for (const [i, x] of [-0.42, 0.42].entries()) {
      p.circle([hx + x, hy + 0.17], 0.2, { ...o, pen: 'ink', width: w * 1.2, seed: 42 + i });
      p.dot([hx + x, hy + 0.17], { r: 0.055 * p.ux, seed: 3 });
    }
  }
  p.poly([[hx - 0.07, hy - 0.05], [hx + 0.07, hy - 0.05], [hx, hy - 0.12]], { ...o, pen: 'ink', width: w, seed: 46 });
  if (fur < 0.5) {
    p.circle([hx - 0.1, hy - 0.14], [0.1, 0.09], { ...o, pen: 'ink', width: w, from: -Math.PI, to: 0, seed: 47 });
    p.circle([hx + 0.1, hy - 0.14], [0.1, 0.09], { ...o, pen: 'ink', width: w, from: -Math.PI, to: 0, seed: 48 });
  } else p.circle([hx, hy - 0.32], [0.1, 0.13], { ...o, pen: 'ink', width: w, seed: 49 });
  for (const [i, side] of [-1, 1].entries())
    for (const [j, y] of [0.02, -0.08, -0.18].entries())
      p.line([hx + side * 0.34, hy - 0.08 + y * 0.5], [hx + side * 0.92, hy - 0.02 + y * 1.6], { ...o, width: w * 0.7, seed: 50 + i * 3 + j });
  // 耳朵裡面
  for (const [i, x] of [EARS.round, EARS.sharp].entries()) p.curve([[x - 0.1, 1.32], [x, 1.58], [x + 0.1, 1.32]], { ...o, width: w * 0.8, seed: 60 + i });
  // 背上的虎斑：跟著背的弧度走
  for (const [i, x] of [-2.25, -1.85, -1.45, -1.05, -0.65].entries()) {
    const y = CAT.f(x);
    const n = 0.42 - 0.06 * Math.abs(i - 2);
    p.curve([[x, y - 0.09], [x + 0.05, y - 0.09 - n / 2], [x - 0.02, y - 0.09 - n]], { ...o, width: w * 1.5, seed: 70 + i });
  }
  // 前腳、後腿、尾巴
  for (const [i, x] of [1.52, 2.62].entries()) {
    p.circle([x, -1.04], [0.36, 0.23], { ...o, from: Math.PI * 0.86, to: Math.PI * 2.14, seed: 80 + i });
    for (const d of [-0.1, 0.1]) p.line([x + d, -1.13], [x + d, -1.23], { ...o, width: w * 0.8, seed: 84 + i });
  }
  p.circle([-1.78, -1.0], [0.9, 0.78], { ...o, from: 0.1, to: Math.PI * 0.86, seed: 82 });
  p.curve(Array.from({ length: 12 }, (_, i): Pt => [-2.55 - i * 0.105, -1.22 + 0.34 * Math.sin((i / 11) * 1.9)]), { ...o, seed: 83 });
}

/** 線下面塗滿鉛筆：貓才有毛色，鏡片裡也才看得出「半張紙的邊」是不是直的 */
function coat(p: Plot, from: number, to: number, fur: number): void {
  const pts: Pt[] = [];
  const n = Math.ceil(((to - from) * p.ux) / 4);
  for (let i = 0; i <= n; i++) {
    const x = from + ((to - from) * i) / n;
    pts.push(p.px([x, height(x, fur)]));
  }
  p.fillPx([p.px([from, GROUND]), ...pts, p.px([to, GROUND])], 'pencil', { alpha: 0.62, seed: 5 });
}

export function drawCat(p: Plot, fur: number): void {
  coat(p, -4.5, 4.12, fur);
  p.line([-20, GROUND], [20, GROUND], { pen: 'pencil', width: 1.6, seed: 90 });
  doodles(p, fur);
  if (!fur) return p.curve(CAT.f, { width: 3.2, seed: 3, from: -4.5, to: 4.12 });
  bristle(p, -4.5, 4.12, fur);
}

/** 炸毛的輪廓：太細了，不能用會把線磨圓的筆 */
function bristle(p: Plot, from: number, to: number, fur: number): void {
  const { g } = p;
  g.save();
  g.strokeStyle = PENS.ink.color;
  g.lineWidth = 2.6;
  g.lineJoin = 'round';
  g.beginPath();
  for (let x = from; x <= to; x += 0.9 / p.ux) g.lineTo(...p.px([x, height(x, fur)]));
  g.stroke();
  // 一根一根豎起來的毛
  g.lineWidth = 1.7;
  g.beginPath();
  for (let x = from + 0.5; x <= to - 0.3; x += 0.085 / Math.hypot(1, CAT.slope(x) || 0)) {
    const m = CAT.slope(x);
    if (!Number.isFinite(m)) continue;
    const len = (0.15 + 0.07 * Math.sin(x * 57)) * fur;
    const d = Math.hypot(1, m);
    const y = height(x, fur);
    const lean = 0.22 * Math.sin(x * 41);
    g.moveTo(...p.px([x, y]));
    g.lineTo(...p.px([x + (len * (-m + lean)) / d, y + (len * (1 + lean * m)) / d]));
  }
  g.stroke();
  g.restore();
}

/* ------------------------------------------------ 放大鏡 */

export interface GlassLook {
  /** 沒放大之前不畫三角形、左右兩支紅筆 */
  measure: number;
}

/** 挖一個洞，露出底下的紙。不塗紙色，抓點的黃色圓底墊在畫布下面，才看得到 */
function hole(g: CanvasRenderingContext2D, [x, y]: Pt, r: number): void {
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.restore();
}

/** 鏡片裡的毛色。倍率一直變，塗色的線就一直往外散開、中間再長出新的，才看得出來還在放大 */
function magnifiedCoat(g: CanvasRenderingContext2D, edge: readonly Pt[], [cx, cy]: Pt, r: number, zoom: number): void {
  g.save();
  g.beginPath();
  g.moveTo(cx - r * 1.1, cy + r * 1.2);
  for (const p of edge) g.lineTo(...p);
  g.lineTo(cx + r * 1.1, cy + r * 1.2);
  g.closePath();
  g.fillStyle = PENS.pencil.color;
  g.globalAlpha = 0.1;
  g.fill();
  g.clip();
  const level = Math.log(zoom) / Math.log(3);
  const part = level - Math.floor(level);
  const gap = 7 * 3 ** part;
  const [ux, uy] = [Math.cos(-0.9), Math.sin(-0.9)];
  const lines = (step: number, skip: number, alpha: number, width: number) => {
    if (alpha < 0.02) return;
    g.globalAlpha = alpha;
    g.lineWidth = width;
    g.beginPath();
    for (let k = -Math.ceil((r * 1.3) / step); k * step <= r * 1.3; k++) {
      if (skip && k % skip === 0) continue;
      const c = k * step;
      g.moveTo(cx - ux * r * 1.3 - uy * c, cy - uy * r * 1.3 + ux * c);
      g.lineTo(cx + ux * r * 1.3 - uy * c, cy + uy * r * 1.3 + ux * c);
    }
    g.stroke();
  };
  g.strokeStyle = grain(g, PENS.pencil.color);
  lines(gap, 0, 0.42, 4.2 + 3 * part);
  lines(gap / 3, 3, 0.42 * smooth(part), 1.4 + 2.8 * part);
  g.restore();
}

export function drawGlass(p: Plot, s: Glass, f: Frame, look: GlassLook): void {
  const { g } = p;
  const { c, r, ring } = f;
  const [cx, cy] = c;
  handle(p, f);

  hole(g, c, r + ring);
  g.save();
  g.beginPath();
  g.arc(cx, cy, r, 0, 7);
  g.clip();

  const n = s.fur ? r * 2 : Math.ceil(r / 2);
  const edge: Pt[] = [];
  for (let i = -n - 2; i <= n + 2; i++) {
    const u = ((i / n) * r) / p.ux;
    edge.push([cx + u * p.ux, cy - Math.min(Math.max(view(s, u) * p.ux, -9 * r), 9 * r)]);
  }
  magnifiedCoat(g, edge, c, r, s.zoom);

  // 放大幾倍的貓身上的線，過一下就都跑出鏡片外了
  if (s.zoom < 30) {
    const q = new Plot(g);
    q.w = p.w;
    q.h = p.h;
    q.ux = q.uy = p.ux * s.zoom;
    q.ox = cx - s.x * q.ux;
    q.oy = cy + height(s.x, s.fur) * q.uy;
    doodles(q, s.fur, 1 + Math.log10(s.zoom) * 1.6);
    q.line([-20, GROUND], [20, GROUND], { pen: 'pencil', width: 2, seed: 90 });
  }

  const big = 3.2 + Math.min(Math.log10(s.zoom), 2) * 2.1;
  if (s.fur) {
    g.strokeStyle = PENS.ink.color;
    g.lineWidth = 2.6 + Math.min(Math.log10(s.zoom), 1) * 0.8;
    g.lineJoin = 'round';
    g.beginPath();
    edge.forEach((v) => g.lineTo(...v));
    g.stroke();
  } else p.ink(edge, { width: big, wobble: 0.5, seed: 3, taper: 0 });

  if (look.measure > 0.01) measure(p, s, f, look.measure);
  g.restore();
  bezel(p, s, f);
}

/** 三角形：往右 h、往上多少；左右兩支紅筆各量一邊 */
function measure(p: Plot, s: Glass, f: Frame, alpha: number): void {
  const [cx, cy] = f.c;
  const h = stepOf(p, s, f);
  const { left, right } = sides(s, h);
  const k = h * s.zoom * p.ux;
  const Q: Pt = [cx + k, cy - right * k];
  const L: Pt = [cx - k, cy + left * k];
  const foot: Pt = [Q[0], cy];
  p.ink([f.c, foot], { pen: 'pencil', width: 2, part: 'h', alpha });
  if (Math.abs(foot[1] - Q[1]) > 5) p.ink([foot, Q], { pen: 'pencil', width: 2, part: 'dy', alpha });
  p.ink([f.c, L], { pen: 'red', width: 2.6, seed: 21, alpha, wobble: 0.3 });
  p.ink([f.c, Q], { pen: 'red', width: 2.6, part: 'm', alpha, wobble: 0.3 });
  const { g } = p;
  for (const [x, y] of [L, f.c, Q]) {
    g.save();
    g.globalAlpha = alpha;
    g.fillStyle = PENS.red.color;
    g.beginPath();
    g.arc(x, y, 4.5, 0, 7);
    g.fill();
    g.restore();
  }
}

/** 0.0012、3.4×10⁻⁶ */
export function tiny(v: number): string {
  const a = Math.abs(v);
  if (a === 0) return '0';
  if (a >= 0.001) return num(v, a >= 0.1 ? 2 : a >= 0.01 ? 3 : 4);
  const e = Math.floor(Math.log10(a));
  return `${num(v / 10 ** e, 1)}×10⁻${[...String(-e)].map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]).join('')}`;
}

const LABELS = ['×1', '10', '100', '1千', '1萬', '10萬', '100萬', '1千萬'];

/** 鏡框：一圈會轉的刻度。上面的紅色三角形指著現在幾倍 */
function bezel(p: Plot, s: Glass, { c, r, ring, knob: [kx, ky] }: Frame): void {
  const { g } = p;
  const [cx, cy] = c;
  const now = Math.log10(s.zoom);
  const at = (t: number, d: number): Pt => [cx + Math.cos(t) * d, cy + Math.sin(t) * d];
  const round = (d: number, width: number, seed: number) => p.ink(Array.from({ length: 73 }, (_, i) => at(-2 + (i / 72) * 2 * Math.PI, d)), { pen: 'ink', width, wobble: 0.6, taper: 0, seed });
  const top = -Math.PI / 2;
  g.save();
  g.strokeStyle = PENS.ink.color;
  g.lineCap = 'round';
  const last = Math.log10(ZOOM_MAX);
  for (let d = 0; d <= last; d++)
    for (let k = 1; k < 10; k++) {
      const v = d + Math.log10(k);
      if (v > last + 1e-9) break;
      const t = top + (now - v) * TURN;
      // 刻度比一圈長，繞到背面的那幾格先藏起來
      const fade = 1 - smooth((Math.abs(now - v) - 1.55) / 0.3);
      if (fade <= 0) continue;
      g.globalAlpha = fade * (k === 1 ? 1 : 0.55);
      if (k === 1) {
        g.save();
        const [x, y] = at(t, r + ring / 2);
        g.translate(x, y);
        g.rotate(t + Math.PI / 2);
        write(g, LABELS[d], 0, 1, { size: ring > 26 ? 19 : 16, align: 'center', halo: false });
        g.restore();
        continue;
      }
      g.lineWidth = k === 5 ? 2 : 1.4;
      g.beginPath();
      g.moveTo(...at(t, r + ring - 1));
      g.lineTo(...at(t, r + ring - (k === 5 ? 11 : 7)));
      g.stroke();
    }
  g.restore();
  round(r, 3.4, 11);
  round(r + ring, 2.6, 12);
  // 旋鈕：黃色從底下露出來，這裡只描一圈邊
  hole(g, [kx, ky], ring / 2 - 2);
  p.ink(Array.from({ length: 25 }, (_, i): Pt => [kx + Math.cos((i / 24) * 6.4) * (ring / 2 - 2), ky + Math.sin((i / 24) * 6.4) * (ring / 2 - 2)]), { width: 2, seed: 35, taper: 0 });
  // 指針
  const tip = r + ring - 3;
  g.save();
  g.fillStyle = PENS.red.color;
  g.beginPath();
  g.moveTo(cx, cy - tip);
  g.lineTo(cx - 8, cy - tip - 15);
  g.lineTo(cx + 8, cy - tip - 15);
  g.fill();
  g.restore();
}

function handle(p: Plot, { c, r, ring, tilt, reach }: Frame): void {
  const { g } = p;
  const w = ring > 26 ? 40 : 36;
  g.save();
  g.translate(...c);
  g.rotate(tilt);
  const a = r + ring - 4;
  const [x0, x1] = [a + 14, reach];
  const body: Pt[] = [[x0, -w / 2 + 7], [x0 + 8, -w / 2 + 3]];
  for (let i = 0; i <= 12; i++) {
    const t = -Math.PI / 2 + (i / 12) * Math.PI;
    body.push([x1 + (Math.cos(t) * w) / 2, (Math.sin(t) * w) / 2]);
  }
  body.push([x0 + 8, w / 2 - 3], [x0, w / 2 - 7]);
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.fillRect(a, -8, 20, 16);
  g.beginPath();
  body.forEach((v) => g.lineTo(...v));
  g.fill();
  g.restore();
  // 頸子
  p.ink([[a, -8], [x0 + 2, -9]], { width: 2.6, seed: 31 });
  p.ink([[a, 8], [x0 + 2, 9]], { width: 2.6, seed: 32 });
  p.fillPx(body, 'ink', { alpha: 1, seed: 8 });
  p.ink([...body, body[0]], { width: 2.8, seed: 33 });
  // 柄尾掛起來用的洞：抓點的黃色從這裡露出來
  hole(g, [reach, 0], w / 2 - 6);
  p.ink(Array.from({ length: 25 }, (_, i): Pt => [reach + Math.cos((i / 24) * 6.4) * (w / 2 - 6), Math.sin((i / 24) * 6.4) * (w / 2 - 6)]), { width: 2, seed: 34, taper: 0 });
  g.restore();
}

/* ------------------------------------------------ 紅筆圈起來的答案 */

export function drawRing(p: Plot, at: Pt, k: number, seed: number, r = 21): void {
  const [x, y] = p.px(at);
  const n = Math.max(Math.round(40 * k), 2);
  p.ink(Array.from({ length: n + 1 }, (_, i): Pt => {
    const t = -2.2 + (i / 40) * 6.9;
    return [x + Math.cos(t) * r * (1.12 + i * 0.003), y + Math.sin(t) * r * (0.96 - i * 0.002)];
  }), { pen: 'red', width: 3.4, seed });
}
