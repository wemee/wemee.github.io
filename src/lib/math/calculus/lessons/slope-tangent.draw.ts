/** 第 1 課的畫：一隻貓，和蓋在牠身上的放大鏡。只畫，不改狀態；座標怎麼算在 slope-tangent.ts */
import { PENS, grain, write, type Pt } from '../../paper/pen';
import { Plot, type View } from '../../paper/plot';
import { CAT, EARS, ZOOM_MAX, height, sides, view, type Glass } from './slope-tangent';

const GROUND = -1.3;

/* ------------------------------------------------ 放大鏡擺在哪（px） */

/** 柄：往哪個方向、比平常抽長多少 px */
export interface Arm {
  tilt: number;
  out: number;
}
/** 沒人拉的時候垂在鏡片右下方。再斜一點，螢幕右邊就不夠手推到貓的兩隻耳朵 */
export const REST: Arm = { tilt: 1.2, out: 0 };

export interface Frame {
  /** 鏡片中心、鏡片半徑、鏡框寬 */
  c: Pt;
  r: number;
  ring: number;
  /** 柄的方向（畫布角度，往下是正的）、柄尾離中心多遠、沒抽長的時候是多遠 */
  tilt: number;
  reach: number;
  rest: number;
  /** 柄尾的洞、鏡框上那顆旋鈕 */
  hand: Pt;
  knob: Pt;
}

/** 轉 90 度放大 10 倍 */
export const TURN = Math.PI / 2;
/** 旋鈕在 ×1 的時候停在左上方 */
const KNOB = -0.75 * Math.PI;

/** 鏡片半徑、鏡框寬 */
function lens(w: number, h: number): { r: number; ring: number } {
  const least = Math.min(Math.max(w * 0.205, 64), 80, h * 0.18);
  const r = Math.min(Math.max(Math.min(w * 0.155, h * 0.19), least), 150);
  return { r, ring: r > 100 ? 30 : 24 };
}

/** 手機上四個空格佔掉最上面多高，連紅色指針也要讓開 */
export const CELLS = 50;
/** 手機只看得到半隻貓，鏡頭跟著放大鏡走一半。上面要留給空格，下面要留給柄 */
export const FOLLOW = 0.58;
/** 紅筆的大圈離鏡框多遠；手抖加上筆畫粗細，最遠再多 10px */
const loopGap = (ring: number) => (ring > 26 ? 18 : 14);
export function lookAt(x: number, w: number, h: number): View {
  // 右邊留寬一點，推到尖耳朵的時候整支鏡框連紅圈都在紙上
  if (w >= 700) return { x: [-4.7, 5], y: [-2.15, 3.7] };
  const { r, ring } = lens(w, h);
  const wide = 6.2;
  // 網址列一出來，紙就矮了一截：耳朵上面要放得下整支鏡框、紅圈和空格，貓就再小一點、往下挪。地板最多挪到剩一條邊
  const above = CELLS + 10 + loopGap(ring) + ring + r;
  const unit = Math.min(w / wide, h / 5.7, (h - above - 8) / (CAT.f(EARS.sharp) - GROUND));
  const seen = h / unit;
  const top = Math.min(Math.max(1.1 + seen / 2, CAT.f(EARS.sharp) + above / unit), seen + GROUND - 8 / unit);
  return { x: [x * FOLLOW - wide / 2, x * FOLLOW + wide / 2], y: [top - seen, top] };
}

/** left：左邊被紙邊蓋住多寬 */
export function frame(p: Plot, s: Glass, left = 0, { tilt, out }: Arm = REST): Frame {
  const { r, ring } = lens(p.w - left, p.h);
  const c = p.px([s.x, height(s.x, s.fur)]);
  const rest = (r + ring) * 1.62;
  const reach = rest + out;
  const at = (t: number, d: number): Pt => [c[0] + Math.cos(t) * d, c[1] + Math.sin(t) * d];
  return { c, r, ring, tilt, reach, rest, hand: at(tilt, reach), knob: at(KNOB + Math.log10(s.zoom) * TURN, r + ring / 2) };
}

/**
 * 手拉著柄尾：柄永遠指著手，柄尾就在手底下。鏡片要沿著貓爬上爬下，離手一下近一下遠，
 * 所以柄像天線一樣抽長；手太近就停在最短。鏡片在哪裡不由這裡決定（手往右多少它就往右多少），
 * 由柄長反推鏡片位置的話，同一個手的位置會有好幾個答案，鏡片就亂跳。
 */
export function aim(f: Frame, [hx, hy]: Pt): Arm {
  const [x, y] = [hx - f.c[0], hy - f.c[1]];
  return { tilt: Math.atan2(y, x), out: Math.min(Math.max(Math.hypot(x, y) - f.rest, 0), f.rest * 1.2) };
}

/**
 * 抓住柄的時候，手走 1px，鏡片走幾 px。平常就是 1；只有手到螢幕右邊的距離不夠把鏡片推到兩隻耳朵的時候
 * （很矮的手機）才放大一點。整段拖曳用同一個值，手退回來鏡片也退回來。
 */
export function gain(p: Plot, f: Frame, x: number): number {
  const unit = p.ux * (p.w < 700 ? 1 - FOLLOW : 1);
  return Math.min(Math.max(((EARS.sharp + 0.14 - x) * unit) / Math.max(p.w - 8 - f.hand[0], 1), 1), 1.6);
}

/** 按鈕佔掉的那一塊 */
export type Busy = { left: number; top: number } | null;

/** 放手之後柄擺在哪：不可以伸到紙外面、不可以壓在按鈕上。從平常的方向往兩邊找最近的一個擺得下的角度 */
export function comfy(p: Plot, f: Frame, left = 0, busy: Busy = null): number {
  const ok = (t: number) => {
    const [x, y] = [f.c[0] + Math.cos(t) * f.rest, f.c[1] + Math.sin(t) * f.rest];
    if (busy && x > busy.left - 24 && y > busy.top - 24) return false;
    return x > left + 26 && x < p.w - 26 && y > 26 && y < p.h - 24;
  };
  for (let d = 0; d < Math.PI; d += 0.01) {
    if (ok(REST.tilt + d)) return REST.tilt + d;
    if (ok(REST.tilt - d)) return REST.tilt - d;
  }
  return REST.tilt;
}

export interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

export interface Remark {
  /** 左上角、多寬、分幾行 */
  x: number;
  y: number;
  w: number;
  lines: number;
  borrow: boolean;
}

/** 勾打在大圈的右上角；右邊沒有紙、或會打在角落的靜音鈕上，就打在左邊 */
function tickOf(p: Plot, { c: [cx, cy], r, ring }: Frame): { at: Pt; size: number } {
  const d = r + ring + loopGap(ring);
  const size = ring > 26 ? 34 : 27;
  const [end, top] = [cx + d * 0.74 + size * 1.2, cy - d * 0.74 - size * 1.2];
  const side = end > p.w - 4 || (end > p.w - 54 && top < 54) ? -1 : 1;
  return { at: [cx + side * d * 0.74, cy - d * 0.74], size };
}

const tickBox = (p: Plot, f: Frame): Box => {
  const { at: [x, y], size } = tickOf(p, f);
  return { l: x - size, t: y - size * 1.25, r: x + size * 1.25, b: y + size * 0.7 };
};

/** 柄從鏡框到柄尾，沿路取幾個點 */
const poleOf = (f: Frame): Pt[] => Array.from({ length: 9 }, (_, i): Pt => {
  const d = f.r + f.ring + ((f.reach - f.r - f.ring) * i) / 8;
  return [f.c[0] + Math.cos(f.tilt) * d, f.c[1] + Math.sin(f.tilt) * d];
});

/** 點到長方形多遠，在裡面就是 0 */
const away = ([x, y]: Pt, b: Box): number => Math.hypot(Math.max(b.l - x, 0, x - b.r), Math.max(b.t - y, 0, y - b.b));

/**
 * 甲上蓋在哪、蓋多大：從想蓋的地方往外找最近的空位，不壓評語、答案、按鈕、放大鏡和柄。
 * size：原本多寬；紙太小就縮一點再找。busy 要把評語也算進去
 */
export function sealAt(p: Plot, f: Frame, size: number, want: Pt, busy: readonly Box[], left = 0): { at: Pt; scale: number } {
  const boxes = [...busy, tickBox(p, f)];
  const pole = poleOf(f);
  // 真的沒地方，就准它壓到鏡框，但不能蓋住鏡片裡的線
  const loop = f.r + f.ring + loopGap(f.ring) + 6;
  for (const [scale, round] of [[1, loop], [0.8, loop], [0.64, loop], [0.64, f.r + f.ring * 0.5]] as const) {
    const half = (size * scale) / 2;
    let best: Pt | null = null;
    let least = Infinity;
    for (let y = half + 2; y <= p.h - half - 2; y += 6) for (let x = left + half + 4; x <= p.w - half - 4; x += 6) {
      const cost = Math.hypot(x - want[0], y - want[1]);
      if (cost >= least || Math.hypot(x - f.c[0], y - f.c[1]) < round + half) continue;
      if (boxes.some((b) => away([x, y], b) < half) || pole.some(([a, b]) => Math.hypot(x - a, y - b) < half + 20)) continue;
      [least, best] = [cost, [x, y]];
    }
    if (best) return { at: best, scale };
  }
  return { at: want, scale: 0.64 };
}

/**
 * 紅筆的評語寫在哪：放大鏡會跑，所以每次現找。不壓到鏡片、紅圈、柄、按鈕和左上角的數字，離剛按的按鈕越近越好。
 * w、line：寫成一行有多長、一行多高；busy：空格、靜音鈕、寫好的答案這些不能蓋的；
 * both：「往左量、往右量」那兩行，真的沒地方了就先借來寫（borrow），寫的時候它要藏起來
 */
export function remarkAt(p: Plot, f: Frame, w: number, line: number, tools: Box, busy: readonly Box[], both: Box, left = 0): Remark {
  const loop = f.r + f.ring + loopGap(f.ring) + 12;
  const boxes = [...busy, tools, tickBox(p, f)];
  const pole = poleOf(f);
  const apart = (b: Box, o: Box) => b.l > o.r + 8 || b.r < o.l - 8 || b.t > o.b + 2 || b.b < o.t - 2;
  const free = (b: Box, round: number) => {
    const far = ([x, y]: Pt) => Math.hypot(Math.max(b.l - x, 0, x - b.r), Math.max(b.t - y, 0, y - b.b));
    return far(f.c) > round && pole.every((q) => far(q) > 26) && boxes.every((o) => apart(b, o));
  };
  // 很矮的手機，放大鏡就佔掉大半張：先求不碰紅圈，不行就准碰紅圈，再不行才去借那兩行
  const rim = f.r + f.ring + 2;
  for (const [clear, borrow] of [[loop, false], [rim, false], [loop, true], [rim, true], [f.r, true]] as const) {
    let best: Remark | null = null;
    let least = Infinity;
    for (let lines = 1; lines <= 4 && lines * 50 < least; lines++) {
      // 換行會多留一個字，標點不會落在行首
      const wide = Math.ceil(lines === 1 ? w : w / lines + line * 0.9);
      const high = line * lines;
      for (let y = 6; y + high <= p.h - 6; y += 8) for (let x = left + 12; x + wide <= p.w - 10; x += 8) {
        const beside = Math.hypot(tools.l - 14 - x - wide, (tools.t + tools.b) / 2 - y - high / 2);
        const above = Math.hypot(tools.r - x - wide, tools.t - 8 - y - high);
        const cost = Math.min(beside, above) + lines * 50;
        if (cost >= least) continue;
        const box = { l: x, t: y, r: x + wide, b: y + high };
        if ((!borrow && !apart(box, both)) || !free(box, clear)) continue;
        [least, best] = [cost, { x, y, w: wide, lines, borrow }];
      }
    }
    if (best) return best;
  }
  return { x: left + 12, y: tools.t - 8 - line * 2, w: w / 2 + line, lines: 2, borrow: false };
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

function handle(p: Plot, { c, r, ring, tilt, reach, rest }: Frame): void {
  const { g } = p;
  const w = ring > 26 ? 40 : 36;
  g.save();
  g.translate(...c);
  g.rotate(tilt);
  const a = r + ring - 4;
  // 握把一樣長，抽長的是前面那支桿子
  const [x0, x1] = [a + 14 + reach - rest, reach];
  const body: Pt[] = [[x0, -w / 2 + 7], [x0 + 8, -w / 2 + 3]];
  for (let i = 0; i <= 12; i++) {
    const t = -Math.PI / 2 + (i / 12) * Math.PI;
    body.push([x1 + (Math.cos(t) * w) / 2, (Math.sin(t) * w) / 2]);
  }
  body.push([x0 + 8, w / 2 - 3], [x0, w / 2 - 7]);
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.fillRect(a, -8, x0 - a + 6, 16);
  g.beginPath();
  body.forEach((v) => g.lineTo(...v));
  g.fill();
  g.restore();
  p.ink([[a, -8], [x0 + 2, -9]], { width: 2.6, seed: 31 });
  p.ink([[a, 8], [x0 + 2, 9]], { width: 2.6, seed: 32 });
  // 桿子上的節：一節 26px，抽出來才看得到
  for (let i = 1; a + 14 + i * 26 < x0 + 6; i++) p.ink([[a + 14 + i * 26, -8], [a + 14 + i * 26, 8]], { width: 2, seed: 36, taper: 0 });
  p.fillPx(body, 'ink', { alpha: 1, seed: 8 });
  p.ink([...body, body[0]], { width: 2.8, seed: 33 });
  // 柄尾掛起來用的洞：抓點的黃色從這裡露出來
  hole(g, [reach, 0], w / 2 - 6);
  p.ink(Array.from({ length: 25 }, (_, i): Pt => [reach + Math.cos((i / 24) * 6.4) * (w / 2 - 6), Math.sin((i / 24) * 6.4) * (w / 2 - 6)]), { width: 2, seed: 34, taper: 0 });
  g.restore();
}

/* ------------------------------------------------ 紅筆圈起來的答案 */

export interface Mark {
  x: number;
  /** 圈畫了多少、勾畫了多少，0～1 */
  k: number;
  tick: number;
  alpha: number;
  seed: number;
  /** 圈對了，留在貓身上的字；圈錯是空的 */
  text: string;
}

/** 紅筆的圈，頭尾錯開一點 */
function loop(p: Plot, [cx, cy]: Pt, r: number, k: number, seed: number, width: number): void {
  const all = Math.round(r * 0.4) + 32;
  const n = Math.max(Math.round(all * k), 2);
  p.ink(Array.from({ length: n + 1 }, (_, i): Pt => {
    const t = -2.2 + (i / all) * 6.9;
    const d = r + (2 + r * 0.022) * Math.cos(2 * t + seed) + (i / all - 0.5) * 7;
    return [cx + Math.cos(t) * d, cy + Math.sin(t) * d];
  }), { pen: 'red', width, seed });
}

/** 放大鏡還停在圈的那一點上嗎：1 是正蓋著，推開 40px 就是 0 */
export function cover(p: Plot, f: Frame, x: number, fur = 0): number {
  const [px, py] = p.px([x, height(x, fur)]);
  return 1 - smooth(Math.hypot(px - f.c[0], py - f.c[1]) / 40);
}

/** 圈對的答案說的是睡著的貓。毛一豎起來就不算數了，要收起來；摸一摸，貓躺平了再回來 */
const asleep = (text: string, fur: number) => (text ? 1 - Math.min(Math.max(fur, 0), 1) : 1);

/** 圈在鏡框外面的大圈，圈對了右上角打勾。要在 drawGlass 之後畫，按下去才看得到 */
export function drawMark(p: Plot, f: Frame, { x, k, tick, alpha, seed, text }: Mark, fur = 0): void {
  const near = cover(p, f, x, fur) * asleep(text, fur);
  if (!near) return;
  const { g } = p;
  const r = f.r + f.ring + loopGap(f.ring);
  g.save();
  g.globalAlpha = alpha * near;
  loop(p, f.c, r, k, seed, 4.6);
  if (tick > 0) {
    const { at: [tx, ty], size } = tickOf(p, f);
    const at = (u: number): Pt => {
      const [a, b, q] = u < 0.3 ? [[-0.8, -0.1], [-0.2, 0.6], u / 0.3] as const : [[-0.2, 0.6], [1.15, -1.15], (u - 0.3) / 0.7] as const;
      return [tx + (a[0] + (b[0] - a[0]) * q) * size, ty + (a[1] + (b[1] - a[1]) * q) * size];
    };
    const n = Math.max(Math.round(30 * tick), 2);
    p.ink(Array.from({ length: n + 1 }, (_, i) => at((i / n) * tick)), { pen: 'red', width: 7, seed: 7, taper: 0, wobble: 0.5 });
  }
  g.restore();
}

/** 小圈連筆畫多大、字比圈心高多少、字多大（px） */
const RING = 26;
const RISE = 42;
const TEXT = 24;
/** 圈對的那個字寫在哪：圈的上面，靠紙邊的時候往裡面讓。half 是半個字寬 */
function labelOf(p: Plot, { x, text }: Mark): { c: Pt; dx: number; half: number } {
  const c = p.px([x, height(x)]);
  const half = (text.length * TEXT) / 2 + 6;
  return { c, dx: Math.max(Math.min(p.w - half - c[0], 0), half - c[0]), half };
}

/** 紙上看得到的答案佔掉哪裡（圈加上字）。放大鏡正蓋著的、炸毛時收起來的不算 */
export function answersOf(p: Plot, f: Frame, marks: readonly Mark[], fur = 0): Box[] {
  return marks.filter((m) => m.text && fur < 0.5 && cover(p, f, m.x) < 0.5).map((m) => {
    const { c: [x, y], dx, half } = labelOf(p, m);
    return { l: Math.min(x - RING, x + dx - half), t: y - RISE - TEXT / 2, r: Math.max(x + RING, x + dx + half), b: y + RING };
  }).filter((b) => b.r > 0 && b.l < p.w);
}

/** 圈對的地方，貓身上留一個小圈和一個字。在 drawGlass 之前畫，放大鏡推開就看得到 */
export function drawAnswer(p: Plot, m: Mark, fur = 0): void {
  const { x, tick, seed, text } = m;
  const alpha = tick * asleep(text, fur);
  if (!text || !alpha) return;
  const { c, dx } = labelOf(p, m);
  if (c[0] > p.w + 10 || c[0] < -10) return;
  p.g.save();
  p.g.globalAlpha = alpha;
  loop(p, c, 22, 1, seed, 3.4);
  p.text(text, [x, height(x)], { pen: 'red', size: TEXT, dx, dy: -RISE, align: 'center' });
  p.g.restore();
}
