/** 水墨的基本功：紙、渲染用的雜訊、帶飛白的一筆、會暈開的墨點。都只畫在給它的畫布上。 */
import { createRng, type Rng } from '@/lib/kit/rng';

export type G = CanvasRenderingContext2D;
export type Pt = readonly [number, number];

export const INK = '#191a1e';
export const PAPER = '#efe8da';
/** 朱砂。整張畫只給火和你的主將 */
export const CINNABAR = '#c9321a';
export const EMBER = '#f2742b';

export function sheet(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(width));
  c.height = Math.max(1, Math.round(height));
  return c;
}
export const pen = (c: HTMLCanvasElement): G => c.getContext('2d')! as G;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// ── 雜訊：先算好一張可以無縫拼接的 fbm，之後都查表，逐點渲染才夠快 ──

const TILE = 512;
let tile: Float32Array | null = null;

function noiseTile(): Float32Array {
  if (tile) return tile;
  const out = new Float32Array(TILE * TILE);
  const rng = createRng(20240613);
  let gain = 0.5;
  let sum = 0;
  for (let cells = 4; cells <= 256; cells *= 2) {
    const lattice = Float32Array.from({ length: cells * cells }, () => rng.next());
    const size = TILE / cells;
    for (let y = 0; y < TILE; y++) {
      const gy = Math.floor(y / size);
      let fy = y / size - gy;
      fy = fy * fy * (3 - 2 * fy);
      const r0 = (gy % cells) * cells;
      const r1 = ((gy + 1) % cells) * cells;
      for (let x = 0; x < TILE; x++) {
        const gx = Math.floor(x / size);
        let fx = x / size - gx;
        fx = fx * fx * (3 - 2 * fx);
        const x1 = (gx + 1) % cells;
        const top = lattice[r0 + gx] + (lattice[r0 + x1] - lattice[r0 + gx]) * fx;
        const low = lattice[r1 + gx] + (lattice[r1 + x1] - lattice[r1 + gx]) * fx;
        out[y * TILE + x] += (top + (low - top) * fy) * gain;
      }
    }
    sum += gain;
    gain *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= sum;
  return (tile = out);
}

/** 0～1 的雲狀雜訊，座標單位是 px，512 一循環 */
export function tex(x: number, y: number): number {
  const t = tile ?? noiseTile();
  return t[((y & 511) << 9) | (x & 511)];
}
/** 平滑版，給稜線這種一維曲線用 */
export function texAt(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const a = tex(xi, yi) * (1 - fx) + tex(xi + 1, yi) * fx;
  const b = tex(xi, yi + 1) * (1 - fx) + tex(xi + 1, yi + 1) * fx;
  return a * (1 - fy) + b * fy;
}

/** 逐點渲染一塊透明墨層。alpha 回傳 0～1，scale 是每個點蓋幾個座標單位（渲染本來就糊，不必全解析度） */
export function wash(width: number, height: number, scale: number, rgb: readonly [number, number, number], alpha: (x: number, y: number) => number): HTMLCanvasElement {
  const w = Math.ceil(width / scale);
  const h = Math.ceil(height / scale);
  const c = sheet(w, h);
  const g = pen(c);
  const image = g.createImageData(w, h);
  const d = image.data;
  let i = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      const a = alpha(x * scale, y * scale);
      if (a <= 0) continue;
      d[i] = rgb[0];
      d[i + 1] = rgb[1];
      d[i + 2] = rgb[2];
      d[i + 3] = a >= 1 ? 255 : a * 255;
    }
  }
  g.putImageData(image, 0, 0);
  return c;
}

/** 宣紙：底色、雲狀的深淺、幾根纖維 */
export function paper(width: number, height: number, dpr: number): HTMLCanvasElement {
  const c = sheet(width * dpr, height * dpr);
  const g = pen(c);
  g.scale(dpr, dpr);
  g.fillStyle = PAPER;
  g.fillRect(0, 0, width, height);
  const cloud = wash(width, height, 2, [120, 92, 52], (x, y) => 0.09 * smooth(0.4, 0.8, texAt(x * 0.6 + 40, y * 0.6 + 70)) + 0.05 * tex(x * 3, y * 3));
  g.drawImage(cloud, 0, 0, width, height);
  const rng = createRng(7);
  const n = (width * height) / 2600;
  g.lineWidth = 0.5;
  for (let i = 0; i < n; i++) {
    const x = rng.range(0, width);
    const y = rng.range(0, height);
    const a = rng.range(0, Math.PI * 2);
    const l = rng.range(5, 20);
    g.strokeStyle = rng.chance(0.6) ? 'rgba(255,253,244,.5)' : 'rgba(110,88,56,.13)';
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + rng.range(-3, 3), y + Math.sin(a) * l * 0.5 + rng.range(-3, 3), x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return c;
}

/** 把幾個控制點連成平滑曲線，每 step px 一點 */
export function curve(points: readonly Pt[], step = 4): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      const t2 = t * t;
      const t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (3 * b - a - 3 * c + d) * t3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

export interface Stroke {
  width: number;
  color?: string;
  alpha?: number;
  /** 0 是飽墨，1 是乾到處處飛白 */
  dry?: number;
  /** 頭尾收多細（0～1，佔全長的比例） */
  taper?: number;
  /** 只畫到這個比例，拿來做「正在寫」的動畫 */
  until?: number;
  rng: Rng;
}

/** 一筆。由很多根筆毛組成，墨越乾筆毛越早斷，斷的地方就是飛白 */
export function brush(g: G, line: readonly Pt[], o: Stroke): void {
  const n = line.length;
  if (n < 2) return;
  const { width, dry = 0.3, taper = 0.18, rng, until = 1 } = o;
  const hairs = Math.max(3, Math.min(26, Math.round(width * 1.1)));
  g.save();
  g.strokeStyle = o.color ?? INK;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const base = o.alpha ?? 0.9;
  const last = Math.floor((n - 1) * until);
  const nx = new Float32Array(n);
  const ny = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(n - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    nx[i] = -(b[1] - a[1]) / len;
    ny[i] = (b[0] - a[0]) / len;
  }
  for (let h = 0; h < hairs; h++) {
    const u = hairs === 1 ? 0 : (h / (hairs - 1)) * 2 - 1;
    const edge = Math.abs(u);
    const ink = rng.range(0.55, 1.15) - edge * 0.12;
    const ox = rng.range(0, 511);
    const oy = rng.range(0, 511);
    g.globalAlpha = base * rng.range(0.6, 1) * (1 - dry * 0.25);
    g.lineWidth = Math.max(0.5, (width / hairs) * rng.range(1.2, 2.3));
    g.beginPath();
    let down = false;
    for (let i = 0; i <= last; i++) {
      const t = i / (n - 1);
      const press = taper > 0 ? smooth(0, taper, t + 0.02) * (0.25 + 0.75 * smooth(0, taper * 1.4, 1 - t)) : 1;
      const wet = ink - dry * (0.25 + 0.85 * t) - (texAt(ox + i * 0.9, oy) - 0.5) * (0.5 + dry * 1.6);
      const x = line[i][0] + nx[i] * u * width * 0.5 * press;
      const y = line[i][1] + ny[i] * u * width * 0.5 * press;
      if (wet > 0.12) {
        if (down) g.lineTo(x, y);
        else g.moveTo(x, y);
        down = true;
      } else down = false;
    }
    g.stroke();
  }
  g.restore();
}

/** 墨點：邊緣比中間深，像水把墨推到外圈。soft 大於 0 是散開的煙，小於 0 是濃但邊緣化開的雲 */
export function blot(size: number, seed: number, rgb: readonly [number, number, number] = [24, 25, 29], soft = 0): HTMLCanvasElement {
  const off = seed * 97;
  const r = size / 2;
  return wash(size, size, 1, rgb, (x, y) => {
    const dx = (x - r) / r;
    const dy = (y - r) / r;
    const a = Math.atan2(dy, dx);
    const lobe = texAt(off + 60 + Math.cos(a) * 58, off + 60 + Math.sin(a) * 58);
    const reach = 0.3 + 0.95 * lobe + 0.14 * (texAt(off + 200 + Math.cos(a) * 230, off + 200 + Math.sin(a) * 230) - 0.5);
    const d = Math.hypot(dx, dy) / reach;
    if (d > 1) return 0;
    const grain = tex(x * 2 + off, y * 2 + off);
    if (soft < 0) return smooth(1, 0.45, d) * (0.62 + 0.55 * grain);
    if (soft) return (1 - d) ** (1 + soft) * (0.35 + grain) * 1.1;
    return smooth(1, 0.9, d) * (0.5 + 0.35 * grain + 0.4 * Math.exp(-(((d - 0.9) / 0.07) ** 2)));
  });
}
