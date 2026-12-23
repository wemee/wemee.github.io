/**
 * 作業簿裡的筆。只負責「看起來是人寫的」，座標一律是畫布的 CSS px，不懂數學座標（那是 paper.ts 的事）。
 *
 *   brush(g, points, 'ink');                      藍墨水筆觸，沿途輕微抖動、有粗細
 *   shade(g, polygon, 'red', { angle: -0.6 });    色鉛筆塗一塊
 *   write(g, '斜率 2', x, y, { pen: 'red' });      手寫字
 *
 * 抖動最多偏離真正的位置 wobble px（預設 0.8），而且兩端一定剛好在點上，
 * 所以「看起來歪」但量起來是準的。pen.test.ts 守著這件事。
 */

export type Pt = readonly [number, number];
export type PenName = 'ink' | 'red' | 'pencil' | 'green' | 'print';

export interface PenStyle {
  color: string;
  width: number;
  /** 最多偏離幾 px */
  wobble: number;
  /** 收筆變細的程度，0 不變 */
  taper: number;
  /** 石墨、色鉛筆那種顆粒 */
  grain?: boolean;
}

export const PAPER = '#fbfcfe';
export const RULE = '#cfdcee';
export const YELLOW = '#ffc61a';

/** 紅筆的字用 textColor：筆畫的紅在白紙上只有 4.3:1，小字不夠 */
export const PENS: Record<PenName, PenStyle & { textColor?: string }> = {
  ink: { color: '#1f3a6e', width: 2.6, wobble: 0.8, taper: 0.5 },
  red: { color: '#e2321f', textColor: '#cc2413', width: 3, wobble: 0.9, taper: 0.4 },
  green: { color: '#1f7a4d', width: 2.6, wobble: 0.8, taper: 0.5 },
  pencil: { color: '#5c6270', width: 1.8, wobble: 0.8, taper: 0.3, grain: true },
  /** 印上去的線：不抖，畫刻度、框、標準答案 */
  print: { color: '#7f9cc4', width: 1.4, wobble: 0, taper: 0 },
};

export const HAND = "'Iansui', 'LXGW WenKai TC', 'Kaiti TC', 'BiauKai', 'DFKai-SB', cursive";

export interface StrokeOptions {
  color?: string;
  width?: number;
  wobble?: number;
  taper?: number;
  grain?: boolean;
  alpha?: number;
  /** 同一個 seed 抖出來的樣子一樣；同一筆每一幀都要給一樣的，不然會閃 */
  seed?: number;
  /** [實, 空] px */
  dash?: readonly [number, number];
}

type Ctx = CanvasRenderingContext2D;

/* ------------------------------------------------ 雜訊 */

const hash = (n: number) => {
  let h = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
/** 平滑的一維雜訊，-1～1 */
export function noise(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = x - i;
  const a = hash(i * 374761 + seed * 668265 + 1);
  const b = hash((i + 1) * 374761 + seed * 668265 + 1);
  return (a + (b - a) * f * f * (3 - 2 * f)) * 2 - 1;
}

/** 名字 → seed，讓同一個東西每一幀抖得一樣 */
export function seedOf(name: string): number {
  let h = 7;
  for (let i = 0; i < name.length; i++) h = (Math.imul(h, 31) + name.charCodeAt(i)) | 0;
  return h >>> 0;
}

/* ------------------------------------------------ 筆觸 */

const STEP = 5;

/** 等距重新取樣，頭尾保留原來的點 */
export function resample(points: readonly Pt[], step = STEP): Pt[] {
  if (points.length < 2) return [...points];
  const out: Pt[] = [points[0]];
  let need = step;
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [bx, by] = points[i];
    const d = Math.hypot(bx - ax, by - ay);
    let at = need;
    while (at < d) {
      out.push([ax + ((bx - ax) * at) / d, ay + ((by - ay) * at) / d]);
      at += step;
    }
    need = at - d;
  }
  const end = points[points.length - 1];
  const tail = out[out.length - 1];
  // 最後一小段太短會讓法線亂跳，直接把最後一點移到終點
  if (out.length > 2 && Math.hypot(tail[0] - end[0], tail[1] - end[1]) < step * 0.4) out.pop();
  out.push(end);
  return out;
}

/** 手抖過的中心線與每一點的粗細 */
export function wander(points: readonly Pt[], style: { wobble: number; width: number; taper: number }, seed: number) {
  const line = resample(points);
  const n = line.length;
  const total = (n - 1) * STEP;
  const path: Pt[] = [];
  const half: number[] = [];
  for (let i = 0; i < n; i++) {
    const [px, py] = line[Math.max(i - 1, 0)];
    const [qx, qy] = line[Math.min(i + 1, n - 1)];
    const len = Math.hypot(qx - px, qy - py) || 1;
    const d = i * STEP;
    const edge = Math.min(d, total - d);
    const off = noise(d / 64, seed) * style.wobble * Math.min(edge / 16, 1);
    path.push([line[i][0] - ((qy - py) / len) * off, line[i][1] + ((qx - px) / len) * off]);
    const lift = 1 - style.taper * (1 - Math.min(edge / 14, 1)) ** 2;
    half.push((style.width / 2) * lift * (0.92 + 0.18 * noise(d / 60, seed + 9)));
  }
  return { path, half };
}

/** 畫一筆。points 是 px；給很多點的曲線或只給兩點的直線都可以 */
export function brush(g: Ctx, points: readonly Pt[], pen: PenName | PenStyle = 'ink', o: StrokeOptions = {}): void {
  if (points.length < 2) return;
  if (o.dash) return dashes(points, o.dash).forEach((part, i) => brush(g, part, pen, { ...o, dash: undefined, seed: (o.seed ?? 0) + i }));
  const style = { ...(typeof pen === 'string' ? PENS[pen] : pen), ...defined(o) };
  const { path, half } = wander(points, style, o.seed ?? 0);
  const n = path.length;
  const left: Pt[] = [];
  const right: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const [px, py] = path[Math.max(i - 1, 0)];
    const [qx, qy] = path[Math.min(i + 1, n - 1)];
    const len = Math.hypot(qx - px, qy - py) || 1;
    const nx = (-(qy - py) / len) * half[i];
    const ny = ((qx - px) / len) * half[i];
    left.push([path[i][0] + nx, path[i][1] + ny]);
    right.push([path[i][0] - nx, path[i][1] - ny]);
  }
  g.save();
  g.globalAlpha *= o.alpha ?? 1;
  g.fillStyle = style.grain ? grain(g, style.color) : style.color;
  g.beginPath();
  smooth(g, left);
  smooth(g, right.reverse());
  g.closePath();
  g.fill();
  // 圓頭：下筆與收筆
  for (const i of [0, n - 1]) {
    g.beginPath();
    g.arc(path[i][0], path[i][1], half[i], 0, 7);
    g.fill();
  }
  g.restore();
}

/** 通過每一小段中點的平滑線，5px 一節的折角才看不出來 */
function smooth(g: Ctx, pts: readonly Pt[]): void {
  g.lineTo(...pts[0]);
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i];
    g.quadraticCurveTo(x, y, (x + pts[i + 1][0]) / 2, (y + pts[i + 1][1]) / 2);
  }
  g.lineTo(...pts[pts.length - 1]);
}

/** 把一條線切成虛線的每一段 */
export function dashes(points: readonly Pt[], [on, off]: readonly [number, number]): Pt[][] {
  const line = resample(points, 2);
  const out: Pt[][] = [];
  const per = Math.max(Math.round((on + off) / 2), 2);
  const keep = Math.max(Math.round(on / 2), 1);
  for (let i = 0; i < line.length - 1; i += per) {
    const part = line.slice(i, i + keep + 1);
    if (part.length > 1) out.push(part);
  }
  return out;
}

/** 螢光筆：墊在筆畫下面，代表「現在說的就是這個」。先畫它再畫筆畫 */
export function marker(g: Ctx, points: readonly Pt[], width = 15, color = YELLOW): void {
  if (points.length < 2) return;
  g.save();
  g.globalCompositeOperation = 'multiply';
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(...points[0]);
  for (let i = 1; i < points.length; i++) g.lineTo(...points[i]);
  g.stroke();
  g.restore();
}

/** 色鉛筆塗一塊（px 多邊形）。來回塗的線被夾在形狀裡，邊界是準的 */
export function shade(
  g: Ctx,
  polygon: readonly Pt[],
  color: string = PENS.ink.color,
  { angle = -0.9, gap = 5, width = 4.5, alpha = 0.5, seed = 0, base = 0.12 } = {},
): void {
  if (polygon.length < 3) return;
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  const along = polygon.map(([x, y]) => x * ux + y * uy);
  const across = polygon.map(([x, y]) => y * ux - x * uy);
  const [a0, a1] = [Math.min(...along) - 6, Math.max(...along) + 6];
  const [c0, c1] = [Math.min(...across), Math.max(...across)];
  g.save();
  g.beginPath();
  polygon.forEach((p, i) => (i ? g.lineTo(...p) : g.moveTo(...p)));
  g.closePath();
  g.fillStyle = color;
  g.globalAlpha *= base;
  g.fill();
  g.clip();
  g.globalAlpha *= alpha / base;
  g.strokeStyle = grain(g, color);
  g.lineWidth = width;
  g.lineJoin = 'round';
  g.beginPath();
  // 每一條線的位置固定在紙上，不跟著形狀走：形狀變大時，塗過的地方才不會滑動
  for (let k = Math.floor(c0 / gap) - 1; k * gap <= c1 + gap; k++) {
    const c = (k + 0.45 * hash(k + seed * 97)) * gap;
    const tilt = (hash(k * 3 + seed) - 0.5) * gap;
    const [from, to] = k % 2 ? [a0, a1] : [a1, a0];
    g.lineTo(from * ux - c * uy, from * uy + c * ux);
    g.lineTo(to * ux - (c + tilt) * uy, to * uy + (c + tilt) * ux);
  }
  g.stroke();
  g.restore();
}

export interface WriteOptions {
  pen?: PenName;
  color?: string;
  /** px */
  size?: number;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  rotate?: number;
  /** 字的四周留一圈紙色，壓在線上才看得清楚；預設開 */
  halo?: string | false;
  font?: string;
  alpha?: number;
}

export function write(g: Ctx, text: string, x: number, y: number, o: WriteOptions = {}): void {
  const { pen = 'ink', size = 22, align = 'left', baseline = 'middle', rotate = 0, halo = PAPER, font = HAND } = o;
  g.save();
  g.globalAlpha *= o.alpha ?? 1;
  g.translate(x, y);
  g.rotate(rotate);
  g.font = `${size}px ${font}`;
  g.textAlign = align;
  g.textBaseline = baseline;
  if (halo) {
    g.strokeStyle = halo;
    g.lineWidth = size * 0.24;
    g.lineJoin = 'round';
    g.strokeText(text, 0, 0);
  }
  g.fillStyle = o.color ?? PENS[pen].textColor ?? PENS[pen].color;
  g.fillText(text, 0, 0);
  g.restore();
}

/* ------------------------------------------------ 顆粒 */

const tiles = new Map<string, HTMLCanvasElement>();

/** 石墨的顆粒：同一個顏色共用一張 128px 的小圖 */
export function grain(g: Ctx, color: string): CanvasPattern | string {
  let tile = tiles.get(color);
  if (!tile) {
    tile = document.createElement('canvas');
    tile.width = tile.height = 128;
    const c = tile.getContext('2d')!;
    c.fillStyle = color;
    c.fillRect(0, 0, 128, 128);
    const image = c.getImageData(0, 0, 128, 128);
    for (let i = 0; i < 128 * 128; i++) {
      // 紙的紋理有方向，兩層相乘比純雜點像真的
      const tooth = 0.5 + 0.5 * noise((i % 128) / 2.1, 31 + ((i >> 7) >> 1)) * noise((i >> 7) / 2.3, 77 + ((i % 128) >> 1));
      image.data[i * 4 + 3] = 255 * Math.min(Math.max(0.35 + 0.9 * tooth * hash(i + 3), 0), 1);
    }
    c.putImageData(image, 0, 0);
    tiles.set(color, tile);
  }
  return g.createPattern(tile, 'repeat') ?? color;
}

function defined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
