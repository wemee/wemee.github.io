/**
 * 尺的畫面，全部是純函式。
 * 天邊那排樓的橫軸就是尺的長度：尺的左頭釘在 left，右頭拉到哪裡，那一座樓就在正上方。
 */
import { clamp, lerp } from '@/lib/kit';
import { NIGHT, backdrop, box, dot, lamp, person, poly, text, type G, type Scene } from '../night';
import { END, isPrime } from '../numbers';
import { GAP, MAX, TEETH, TOTAL, hit, tooth } from './measure';

export interface Plan {
  ground: number;
  /** 天邊那排樓的地基 */
  horizon: number;
  /** 最高的樓幾 px */
  tall: number;
  /** 尺的左頭 */
  left: number;
  /** 長 1 和長 36 的尺各畫多寬 */
  near: number;
  far: number;
  /** 最大的燈，一步寬過 roomy px 時才有這麼大 */
  bulb: number;
  roomy: number;
  /** 尺的上緣和厚度 */
  top: number;
  thick: number;
}

export function plan({ w, h }: Scene): Plan {
  // 下面要留給尺、兩個數字、一句話和一排按鈕。iPhone 扣掉瀏覽器的列只剩 660 左右
  const ground = Math.round(Math.min(h * 0.67, h - 268));
  const bulb = Math.min(clamp((h - 420) / 430, 0.5, 0.92), w < 640 ? 0.72 : 1);
  const horizon = Math.round(ground - 168 * bulb - 32);
  const left = Math.max(48, (w - 1000) / 2 + 50);
  return { ground, bulb, roomy: w < 640 ? 27 : 44, horizon, tall: horizon - 162, left, near: clamp(w * 0.08, 46, 84), far: Math.min(w - left - 40, 900), top: ground + 12, thick: 32 };
}

/** 尺畫多寬 */
export const wide = (p: Plan, len: number): number => p.near + ((len - 1) * (p.far - p.near)) / (MAX - 1);
/** 右頭拉到 x 時是幾步 */
export const lengthAt = (p: Plan, x: number): number =>
  clamp(Math.round(1 + ((x - p.left - p.near) * (MAX - 1)) / (p.far - p.near)), 1, MAX);

export interface View {
  /** 左頭踩在哪個數，畫面用，有小數 */
  at: number;
  /** 畫面上的長度，伸縮時有小數 */
  len: number;
  /** 使用者選的長度 */
  pick: number;
  /** 尺離開原位幾 px */
  off: number;
  /** 0 慢慢走 ～ 1 狂奔，燈糊成一條線 */
  rush: number;
  /** 每座樓現在多高，0～1 */
  city: ArrayLike<number>;
  built: ReadonlySet<number>;
  score: string;
  /** 剛中的那一次：餘光 1 → 0 */
  flash: number;
  /** 往上飄的 +1 */
  pops: readonly { n: number; len: number; t: number }[];
  stride?: number;
  face: 1 | -1;
  now: number;
}

const WOOD_LIGHT = 0.42;
/** 一塊木頭：底色加一層亮面和下緣的陰影 */
function wood(g: G, x: number, y: number, w: number, h: number) {
  box(g, x, y, w, h, NIGHT.wood);
  g.globalAlpha = WOOD_LIGHT;
  box(g, x, y, w, h - 5, NIGHT.yellow);
  g.globalAlpha = 0.3;
  box(g, x, y, w, 3, NIGHT.cream);
  g.globalAlpha = 0.1;
  // 木紋
  for (let i = 1; i < 4; i++) box(g, x, y + (h * i) / 4 + (i % 2), w, 1.5, NIGHT.ink);
  g.globalAlpha = 1;
}

/** 天邊那排樓。奇數長的沒有樓，只剩一塊空地 */
function skyline(g: G, p: Plan, v: Pick<View, 'city' | 'built' | 'pick' | 'score'>, quiet = 1) {
  const slot = (p.far - p.near) / (MAX - 1), half = slot * 0.66;
  const x = (len: number) => p.left + wide(p, len);
  g.globalAlpha = quiet;
  for (let len = 1; len <= MAX; len++) {
    const here = len === v.pick, h = v.city[len]! * p.tall, cx = x(len);
    if (len % 2) {
      if (v.built.has(len)) box(g, cx - slot * 0.2, p.horizon - 3, slot * 0.4, 3, here ? NIGHT.yellow : NIGHT.red);
      continue;
    }
    if (h < 1) continue;
    const y = p.horizon - h;
    // 3 的倍數亮著窗，站遠一點也看得出每隔幾座高一次
    const three = len % 3 === 0;
    box(g, cx - half, y, half * 2, h, here ? NIGHT.steel : three ? NIGHT.wall2 : NIGHT.wall);
    const cols = Math.max(1, Math.floor((half * 2 - 3) / 10)), cw = (half * 2 - 3) / cols;
    g.fillStyle = here || three ? NIGHT.yellow : NIGHT.dim;
    for (let r = 0; r * 12 + 14 < h; r++) for (let c = 0; c < cols; c++) {
      if ((len * 7 + r * 5 + c * 3 + r * c) % 4 === 0) continue;
      g.globalAlpha = quiet * (here ? 0.95 : three ? 0.6 : 0.3);
      g.fillRect(cx - half + 3 + c * cw, y + 6 + r * 12, cw - 3, 6);
    }
    g.globalAlpha = quiet;
  }
  const h = v.city[v.pick]! * p.tall, cx = x(v.pick);
  if (h > 2 && quiet === 1) {
    // 拉一條水平線出去，一樣高還是兩倍高一眼就比得出來
    g.save();
    g.globalAlpha = 0.45;
    g.strokeStyle = NIGHT.yellow;
    g.setLineDash([3, 6]);
    g.beginPath();
    g.moveTo(p.left, p.horizon - h);
    g.lineTo(p.left + p.far + slot, p.horizon - h);
    g.stroke();
    g.restore();
  }
  if (v.score) {
    const size = 42, half = v.score.length * size * 0.28, y = p.horizon - Math.max(h, 8) - 27;
    const at = clamp(cx, half + 8, p.left + p.far - half);
    // 矮樓的分數會疊在隔壁高樓上，先描一圈夜空色
    g.strokeStyle = NIGHT.ink;
    g.lineJoin = 'round';
    for (const line of [10, 0]) {
      for (const [s, x, dy, px, color] of [[v.score, at, 0, size, NIGHT.yellow], ['分', at + half + 15, 7, 20, NIGHT.cream]] as const) {
        text(g, s, x, y + dy, px, line ? NIGHT.ink : color);
        if (line) { g.lineWidth = line; g.strokeText(s, x, y + dy); }
      }
    }
  }
  g.globalAlpha = 1;
}

/** 燈後面那片暗地，樓蓋在它的邊上。樓腳寫 6、12、18…… */
function field(g: G, s: Scene, p: Plan, v: Pick<View, 'pick' | 'built'>, marks: boolean) {
  box(g, 0, p.horizon, s.w, p.ground - p.horizon, NIGHT.hill);
  if (!marks) return;
  const slot = (p.far - p.near) / (MAX - 1);
  for (let len = 1; len <= MAX; len++) {
    const here = len === v.pick;
    if (!here && (len % 6 || !v.built.has(len) || Math.abs(len - v.pick) * slot < 34)) continue;
    text(g, here ? `長 ${len}` : len, p.left + wide(p, len), p.horizon + 13, here ? 17 : 15, here ? NIGHT.cream : NIGHT.dim);
  }
}

function number(g: G, n: number, x: number, y: number) {
  text(g, n, x, y, n > 9999 ? 19 : 24, isPrime(n) ? NIGHT.yellow : NIGHT.dim);
}

/** 尺頭的鐵夾：尖端正好指著那個數。右邊那個帶一顆紅色把手 */
function clampHead(g: G, p: Plan, x: number, side: 1 | -1, on: boolean) {
  const y = p.top, h = p.thick;
  box(g, side > 0 ? x - 9 : x - 7, y - 4, 16, h + 9, NIGHT.steel);
  box(g, side > 0 ? x - 9 : x - 7, y - 4, 16, 3, NIGHT.cream);
  poly(g, [[x - 7, y - 3], [x + 7, y - 3], [x, y - 14]], on ? NIGHT.yellow : NIGHT.cream);
  if (side < 0) return;
  const cx = x + 25, cy = y + h / 2;
  box(g, x + 4, cy - 4, 12, 8, NIGHT.steel);
  dot(g, cx, cy, 18, NIGHT.red);
  poly(g, [[cx - 3, cy - 6], [cx - 3, cy + 6], [cx - 11, cy]], NIGHT.cream);
  poly(g, [[cx + 3, cy - 6], [cx + 3, cy + 6], [cx + 11, cy]], NIGHT.cream);
}

function ruler(g: G, p: Plan, v: View, x0: number, x1: number, step: number) {
  const y = p.top, on = (n: number) => v.rush < 0.5 && isPrime(n);
  wood(g, x0, y, x1 - x0, p.thick);
  g.fillStyle = NIGHT.ink;
  for (let i = 1; i < v.len; i++) {
    const len = i % 10 === 0 ? 11 : i % 5 === 0 ? 9 : 6;
    g.fillRect(x0 + i * step - 0.75, y, 1.5, len);
  }
  text(g, `長 ${v.pick}`, (x0 + x1) / 2, y + p.thick - 10, v.pick < 3 ? 15 : 17, NIGHT.ink);
  const n = Math.round(v.at);
  clampHead(g, p, x0, -1, on(n));
  clampHead(g, p, x1, 1, on(n + v.pick));
  const low = y + p.thick + 23;
  // 尺很短的時候兩個五位數會黏在一起，往兩邊讓一讓
  const push = Math.max(0, (String(n + v.pick).length * 13 + 10 - (x1 - x0)) / 2);
  number(g, n, Math.max(x0 - push, 26), low);
  number(g, n + v.pick, x1 + push, low);
}

/** 整個畫面：尺 */
export function paint(g: G, s: Scene, v: View) {
  const p = plan(s), width = wide(p, v.len), step = width / v.len;
  const x0 = p.left + v.off, x1 = x0 + width;
  const x = (n: number) => x0 + (n - v.at) * step;
  backdrop(g, s, Math.min(v.at, 4000) * step, p.ground);
  skyline(g, p, v);
  field(g, s, p, v, true);

  const size = p.bulb * clamp(step / p.roomy, 0.55, 1), bulb = p.ground - 164 * size;
  const sharp = 1 - v.rush;
  const n = Math.round(v.at), pair = hit(n, v.pick);
  if (sharp > 0.02) {
    const a = Math.max(1, Math.floor(v.at - x0 / step) - 2), b = Math.min(END, Math.ceil(v.at + (s.w - x0) / step) + 2);
    // 中過的每一對牽一條線
    g.strokeStyle = NIGHT.yellow;
    for (let i = Math.max(1, a - v.pick); i <= Math.min(n, b); i++) {
      if (!hit(i, v.pick)) continue;
      const now = i === n;
      g.globalAlpha = sharp * (now ? 0.9 : 0.28);
      g.lineWidth = now ? 3 : 1.5;
      g.beginPath();
      g.moveTo(x(i), bulb);
      g.quadraticCurveTo((x(i) + x(i + v.pick)) / 2, bulb + 16 + step * v.pick * 0.12, x(i + v.pick), bulb);
      g.stroke();
    }
    for (let i = a; i <= b; i++) {
      if (!isPrime(i)) continue;
      const end = i === n || i === n + v.pick;
      g.globalAlpha = sharp;
      lamp(g, x(i), p.ground, { size, spread: Math.min(60 * size, Math.max(step * 1.5, 13)), glow: end ? 1 : 0.4 });
      if (end && pair && v.flash > 0) {
        g.globalAlpha = 0.5 * v.flash;
        dot(g, x(i), bulb, (24 + 34 * (1 - v.flash)) * size, NIGHT.yellow);
      }
    }
  }
  if (v.rush > 0.02) {
    // 狂奔：燈泡糊成一條一條的光
    for (let i = 0; i < 16; i++) {
      const long = 90 + ((i * 61) % 170), span = s.w + 2 * long;
      g.globalAlpha = v.rush * (0.2 + (i % 4) * 0.12);
      box(g, s.w + long - ((v.now * (1900 + (i % 5) * 420) + i * 293) % span), bulb - 6 + ((i * 37) % 13), long, 3, NIGHT.yellow);
    }
  }
  g.globalAlpha = 1;

  // 小人用一根棍子頂著尺走
  const tall = p.bulb * 1.05, px = Math.max(x0 - 30 * tall, 14);
  g.strokeStyle = NIGHT.cream;
  g.lineWidth = 5;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(px + 6 * tall, p.ground - 40 * tall);
  g.lineTo(x0 - 6, p.top + 2);
  g.stroke();
  person(g, px, p.ground, { stride: v.stride, face: v.face, size: tall });
  ruler(g, p, v, x0, x1, step);

  for (const { n: at, len, t } of v.pops) {
    g.globalAlpha = Math.min(1, (1 - t) * 2);
    text(g, '+1', x(at + len / 2), bulb + 50 * size + 14 - 40 * (1 - (1 - t) ** 2), 26, NIGHT.yellow);
  }
  g.globalAlpha = 1;
}

export interface CombView {
  at: number;
  /** 每一根齒的燈升到多高，0～1 */
  up: ArrayLike<number>;
  /** 手推梳子時晃一下，px */
  off: number;
  now: number;
}

/** 十根齒的 x。齒和齒之間隔 210 步，中間的路壓扁了 */
export const teethAt = (s: Scene): number[] => {
  const a = Math.max(52, (s.w - 960) / 2), b = Math.min(s.w - 24, s.w - (s.w - 960) / 2);
  return Array.from({ length: TEETH }, (_, i) => lerp(a, b, i / (TEETH - 1)));
};

/** 整個畫面：梳子 */
export function paintComb(g: G, s: Scene, v: CombView, city: Pick<View, 'city' | 'built' | 'pick'>) {
  const p = plan(s), xs = teethAt(s), n = Math.round(v.at), step = (xs[1]! - xs[0]!) / GAP;
  backdrop(g, s, v.at * 6, p.ground);
  skyline(g, p, { ...city, score: '' }, 0.35);
  field(g, s, p, city, false);
  // 夾在中間的燈太擠，只畫成一點一點
  for (let i = Math.max(1, Math.floor(v.at - xs[0]! / step)), end = Math.min(END, v.at + (s.w - xs[0]!) / step); i <= end; i++) {
    if (!isPrime(i)) continue;
    g.globalAlpha = 0.4;
    box(g, xs[0]! + v.off + (i - v.at) * step, p.ground - 5, 1.2, 4, NIGHT.yellow);
  }
  g.globalAlpha = 1;
  const size = p.bulb * clamp((xs[1]! - xs[0]!) / 62, 0.6, 1);
  let on = 0;
  xs.forEach((x, i) => {
    const k = v.up[i]!;
    if (k > 0.5) on++;
    if (k > 0.01) lamp(g, x + v.off, p.ground, { size, up: k, glow: k, spread: Math.min(60 * size, (xs[1]! - xs[0]!) * 0.7) });
  });

  const tall = p.bulb * 0.95, px = Math.max(xs[0]! + v.off - 36, 16);
  person(g, px, p.ground, { stride: v.off ? v.at : undefined, size: tall });
  const y = p.top + 16, last = xs[TEETH - 1]!;
  xs.forEach((x, i) => {
    const lit = isPrime(tooth(n, i)), at = x + v.off;
    poly(g, [[at - 7, y + 2], [at + 7, y + 2], [at + 2, p.ground - 1], [at - 2, p.ground - 1]], lit ? NIGHT.yellow : NIGHT.wood);
    // 手機上齒很密，數字隔一個往下錯開
    text(g, tooth(n, i), at, y + 34 + (xs[1]! - xs[0]! < 60 ? (i % 2) * 17 : 0), 15, lit ? NIGHT.yellow : NIGHT.dim);
  });
  wood(g, xs[0]! - 14 + v.off, y, last - xs[0]! + 28, 20);
  text(g, on, s.w / 2, p.horizon - p.tall * 0.5 - 6, clamp(p.tall * 0.62, 64, 130), on ? NIGHT.yellow : NIGHT.dim);
  text(g, '盞', s.w / 2 + clamp(p.tall * 0.62, 64, 130) * (on > 9 ? 0.86 : 0.6), p.horizon - p.tall * 0.5 + 18, 22, NIGHT.dim);
}

export const heightOf = (score: number): number => score / Math.max(...TOTAL);
