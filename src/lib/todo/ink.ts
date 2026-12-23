/**
 * 奇異筆、螢光筆、立可帶。都是純函式：給 ctx 和資料就畫，不碰 DOM。
 *
 * 座標一律用「字高」（em）當單位，原點是那一行字的左緣中線；字級改變時筆跡才會跟著字一起縮放。
 * 第三個數字是墨量：1＝慢慢壓過去，又粗又黑；0＝用力一甩，只剩飛白。
 */
import { createRng } from '@/lib/kit/rng';

export type Dot = [x: number, y: number, wet: number];

/** 使用者自己劃的那一筆。跨行的事只記他劃的那行，其他行由程式補 */
export interface Stroke {
  /** 第幾行 */
  l: number;
  /** 劃的時候那行字有多寬（em），換裝置換行位置不同時照比例拉 */
  s: number;
  /** x,y,wet 攤平，各乘 100 取整數 */
  p: number[];
}

type Ctx = CanvasRenderingContext2D;

const INK = '#16141f';
/** 筆寬（em） */
export const NIB = 0.2;
/** 平頭筆握著的角度：橫著劃最粗，直著劃變細 */
const HOLD = { x: Math.cos(1.28), y: Math.sin(1.28) };

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** id 不一定是數字（舊資料、匯入的），雜湊成種子；同一件事每次畫出來都一樣 */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** 一維平滑雜訊，0～1 */
function noise(seed: number, x: number): number {
  const at = (i: number) => {
    let h = Math.imul(i ^ seed, 0x27d4eb2d);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  };
  const i = Math.floor(x);
  const f = x - i;
  return mix(at(i), at(i + 1), f * f * (3 - 2 * f));
}

/** 手速（每秒幾個字高）→ 墨量 */
export const wetness = (speed: number) => clamp(1 - Math.log2(Math.max(speed, 1) / 7) / 3.1);

/** 每隔 step 取一點；彎的地方用 Catmull-Rom，快甩時取樣很疏也不會有稜角 */
function trace(dots: Dot[], step: number): Dot[] {
  if (dots.length < 2) return dots.slice();
  const out: Dot[] = [];
  let left = 0;
  for (let i = 0; i < dots.length - 1; i++) {
    const [a, b, c, d] = [dots[Math.max(i - 1, 0)], dots[i], dots[i + 1], dots[Math.min(i + 2, dots.length - 1)]];
    const long = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (long === 0) continue;
    let at = left;
    for (; at < long; at += step) {
      const t = at / long;
      const spline = (k: 0 | 1) =>
        0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
      out.push([spline(0), spline(1), mix(b[2], c[2], t)]);
    }
    left = at - long;
  }
  out.push(dots[dots.length - 1]);
  return out;
}

export function lengthOf(dots: Dot[]): number {
  let sum = 0;
  for (let i = 1; i < dots.length; i++) sum += Math.hypot(dots[i][0] - dots[i - 1][0], dots[i][1] - dots[i - 1][1]);
  return sum;
}

/** 這一筆蓋過這行字的幾成。上下離太遠的不算，來回塗的不重複算 */
export function coverage(dots: Dot[], width: number, reach = 0.62): number {
  const BINS = 48;
  const hit = new Uint8Array(BINS);
  for (let i = 1; i < dots.length; i++) {
    const [a, b] = [dots[i - 1], dots[i]];
    const n = Math.max(1, Math.ceil((Math.abs(b[0] - a[0]) / width) * BINS * 2));
    for (let k = 0; k <= n; k++) {
      const x = mix(a[0], b[0], k / n) / width;
      if (x >= 0 && x < 1 && Math.abs(mix(a[1], b[1], k / n)) <= reach) hit[Math.floor(x * BINS)] = 1;
    }
  }
  return hit.reduce((sum, v) => sum + v, 0) / BINS;
}

export function pack(dots: Dot[], line: number, span: number): Stroke {
  // 上限 70 點：亂塗一通也不會把 localStorage 塞滿
  const even = trace(dots, Math.max(0.27, lengthOf(dots) / 70));
  return { l: line, s: Math.round(span * 100) / 100, p: even.flat().map((v) => Math.round(v * 100)) };
}

export function unpack({ s, p }: Stroke, span = s): Dot[] {
  const dots: Dot[] = [];
  // 只拉字上面那一段，凸出去的線頭不要跟著變長
  const fit = (x: number) => (x <= 0 ? x : x >= s ? span + (x - s) : (x / s) * span);
  for (let i = 0; i + 2 < p.length; i += 3) dots.push([fit(p[i] / 100), p[i + 1] / 100, p[i + 2] / 100]);
  return dots;
}

/** 程式代筆：點方格、按空白鍵、舊資料裡早就做完的 */
export function autoStroke(seed: number, span: number): Dot[] {
  const rng = createRng(seed);
  const [from, to] = [-rng.range(0.12, 0.34), span + rng.range(0.1, 0.42)];
  const tilt = rng.range(-0.16, 0.1);
  const bow = rng.range(-0.1, 0.1);
  const base = rng.range(0, 0.1);
  const n = Math.max(6, Math.ceil(span * 1.4));
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    const shake = (noise(seed, t * span * 0.7) - 0.5) * 0.09;
    return [mix(from, to, t), base + tilt * (t - 0.5) + bow * Math.sin(t * Math.PI) + shake, clamp(0.95 - t * rng.range(0.55, 0.75))];
  });
}

export interface MarkerOptions {
  seed: number;
  color?: string;
  /** 筆寬（em） */
  nib?: number;
  /** 還壓在紙上：尾端不要收 */
  down?: boolean;
  /** 只畫前面幾成，動畫用 */
  upto?: number;
}

/** ctx 要先移到那行字的左緣中線；em 是字高（px） */
export function drawMarker(ctx: Ctx, em: number, dots: Dot[], { seed, color = INK, nib = NIB, down, upto = 1 }: MarkerOptions): void {
  if (!dots.length) return;
  const STEP = 0.045;
  let path = trace(dots, STEP);
  const all = path.length;
  if (upto < 1) path = path.slice(0, Math.max(2, Math.ceil(all * upto)));
  const total = path.length;
  ctx.strokeStyle = ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (total < 3) {
    ctx.beginPath();
    ctx.arc(path[0][0] * em, path[0][1] * em, nib * em * 0.48, 0, 7);
    ctx.fill();
    return;
  }

  // 平頭筆：筆頭是一排平行的毛，各走各的，乾掉的那幾根就是飛白
  const HAIRS = 19;
  const across = path.map((dot, i) => {
    const [a, b] = [path[Math.max(0, i - 2)], path[Math.min(total - 1, i + 2)]];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // 握筆角度與垂直方向混一點，直著塗時才不會細到不見
    const [nx, ny] = [-(b[1] - a[1]) / long, (b[0] - a[0]) / long];
    const side = nx * HOLD.x + ny * HOLD.y < 0 ? -1 : 1;
    const w = nib * (0.72 + 0.34 * dot[2] + 0.1 * (noise(seed + 5, i * 0.05) - 0.5));
    return [(HOLD.x * 0.75 + nx * side * 0.25) * w, (HOLD.y * 0.75 + ny * side * 0.25) * w];
  });

  ctx.lineWidth = ((nib * em) / HAIRS) * 1.9;
  for (let h = 0; h < HAIRS; h++) {
    const u = h / (HAIRS - 1) - 0.5;
    const edge = Math.abs(u) * 2;
    const own = seed + h * 977;
    const tail = noise(own, 3.7);
    // 起筆整齊、收筆參差；甩得越快拖得越長
    const start = Math.floor(noise(own, 9.1) * 1.6 + edge * edge * 1.4);
    const lift = 1 - path[total - 1][2];
    const end = down || upto < 1 ? total : total - Math.floor((tail * 9 + edge * 3) * (0.15 + lift * 1.5));
    let on = false;
    ctx.beginPath();
    for (let i = start; i < end; i++) {
      const [x, y, wet] = path[i];
      const s = i * STEP;
      // 越寫越乾，邊上的毛先乾
      const thirst = (1 - wet) * 0.6 + Math.min(s / 60, 0.12) - 0.13 + edge * 0.04;
      const grain = noise(own, s * 0.9) * 0.72 + noise(own + 31, s * 5) * 0.28;
      if (grain < thirst) {
        on = false;
        continue;
      }
      const wob = (noise(own + 7, s * 1.3) - 0.5) * 0.012;
      const px = (x + across[i][0] * u) * em;
      const py = (y + across[i][1] * u + wob) * em;
      if (on) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
      on = true;
    }
    ctx.stroke();
  }

  // 慢慢下筆時，墨會在起點暈開一點
  const pool = path[0][2];
  if (pool > 0.6) {
    ctx.beginPath();
    ctx.ellipse(path[1][0] * em, path[1][1] * em, nib * em * 0.4, nib * em * (0.36 + pool * 0.2), 0.3, 0, 7);
    ctx.fill();
  }
}

/** 螢光筆：從左塗到右，邊緣有一點不齊，收筆的地方疊了一下比較深 */
export function drawHighlight(ctx: Ctx, em: number, span: number, { seed, color = '#ffc61a', upto = 1 }: { seed: number; color?: string; upto?: number }): void {
  const x0 = -0.16 - noise(seed, 1) * 0.08;
  const x1 = mix(x0, span + 0.14 + noise(seed, 2) * 0.12, upto);
  if (x1 - x0 < 0.05) return;
  const tilt = (noise(seed, 3) - 0.5) * 0.07;
  const [top, bottom] = [-0.47, 0.46];
  const n = Math.max(4, Math.ceil((x1 - x0) * 3));
  const y = (edge: number, t: number, k: number) => (edge + tilt * (t - 0.5) + (noise(seed + k, t * span * 1.1) - 0.5) * 0.045) * em;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) ctx.lineTo((mix(x0, x1, i / n) + (i === 0 ? 0.05 : 0)) * em, y(top, i / n, 11));
  // 筆頭是斜的，頭尾都不是直角
  ctx.lineTo((x1 + 0.05) * em, y(mix(top, bottom, 0.4), 1, 13));
  for (let i = n; i >= 0; i--) ctx.lineTo((mix(x0, x1, i / n) - (i === n ? 0.04 : 0)) * em, y(bottom, i / n, 12));
  ctx.lineTo((x0 - 0.03) * em, y(mix(top, bottom, 0.5), 0, 14));
  ctx.fill();
}

/** 立可帶：從 from 滾到 to，預設比字短一點點，底下那條線的兩頭才會露出來 */
export function drawTape(ctx: Ctx, em: number, from: number, to: number, seed: number): void {
  if (to - from < 0.05) return;
  const rng = createRng(seed);
  const [x0, x1] = [from - rng.range(0.02, 0.1), to + rng.range(0, 0.06)];
  const lean = rng.range(-0.05, 0.05);
  const h = 0.5;
  ctx.beginPath();
  ctx.moveTo(x0 * em, (-h - lean) * em);
  ctx.lineTo(x1 * em, (-h + lean) * em);
  // 扯斷的那一頭是毛的
  const teeth = 9;
  for (let i = 1; i <= teeth; i++) ctx.lineTo((x1 + (i % 2 ? rng.range(0.02, 0.09) : -0.01)) * em, mix(-h + lean, h + lean, i / teeth) * em);
  ctx.lineTo(x0 * em, (h - lean) * em);
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.strokeStyle = 'rgb(28 26 43 / .2)';
  ctx.lineWidth = Math.max(1, em * 0.014);
  ctx.stroke();
}
