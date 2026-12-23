/** 畫戲偶和戲台共用的小工具：顏色、描邊、金漆、烤成貼圖 */
export type G = CanvasRenderingContext2D;

export const INK = '#20100c';
/** 金漆：暗面、本色、亮面、反光 */
export const GOLD = ['#7a4312', '#c98a25', '#f0c04c', '#fff0b0'] as const;

/** SVG 路徑很多，每一條只解析一次 */
const paths = new Map<string, Path2D>();
export function path(d: string): Path2D {
  let p = paths.get(d);
  if (!p) paths.set(d, (p = new Path2D(d)));
  return p;
}

export type Paint = string | CanvasGradient;

/** 填色加描邊。line 給 0 就不描 */
export function shape(g: G, d: string, fill: Paint | null, line = 2, stroke: Paint = INK): void {
  const p = path(d);
  if (fill) {
    g.fillStyle = fill;
    g.fill(p);
  }
  if (line) {
    g.lineWidth = line;
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = stroke;
    g.stroke(p);
  }
}
export const line = (g: G, d: string, stroke: Paint, width = 1.5) => shape(g, d, null, width, stroke);

export function dot(g: G, x: number, y: number, r: number, fill: Paint, width = 0, stroke: Paint = INK, ry = r): void {
  g.beginPath();
  g.ellipse(x, y, r, ry, 0, 0, Math.PI * 2);
  g.fillStyle = fill;
  g.fill();
  if (width) {
    g.lineWidth = width;
    g.strokeStyle = stroke;
    g.stroke();
  }
}

export function linear(g: G, x0: number, y0: number, x1: number, y1: number, ...stops: string[]): CanvasGradient {
  const c = g.createLinearGradient(x0, y0, x1, y1);
  stops.forEach((s, i) => c.addColorStop(i / (stops.length - 1), s));
  return c;
}
export function radial(g: G, x: number, y: number, r: number, ...stops: string[]): CanvasGradient {
  const c = g.createRadialGradient(x, y, 0, x, y, r);
  stops.forEach((s, i) => c.addColorStop(i / (stops.length - 1), s));
  return c;
}
/** 由上往下的金漆 */
export const gilt = (g: G, y0: number, y1: number) => linear(g, 0, y0, 0, y1, GOLD[3], GOLD[2], GOLD[1], GOLD[0]);

/** 絨球：布袋戲盔帽上抖來抖去的那種 */
export function pompom(g: G, x: number, y: number, r: number, color: string, light: string): void {
  dot(g, x, y, r, radial(g, x - r * 0.3, y - r * 0.4, r * 1.5, light, color), 1.1);
  g.strokeStyle = light;
  g.globalAlpha *= 0.55;
  g.lineWidth = 0.7;
  g.beginPath();
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + x;
    g.moveTo(x + Math.cos(a) * r * 0.35, y + Math.sin(a) * r * 0.35);
    g.lineTo(x + Math.cos(a) * r * 0.85, y + Math.sin(a) * r * 0.85);
  }
  g.stroke();
  g.globalAlpha /= 0.55;
}

/** 金線捲草。繡花、木雕都是它，靠大小和顏色區分 */
export function curl(g: G, x: number, y: number, r: number, turn = 1, from = 0): void {
  g.beginPath();
  for (let i = 0; i <= 26; i++) {
    const t = i / 26;
    const a = from + turn * t * Math.PI * 2.7;
    const q = r * (1 - t * 0.86);
    const px = x + Math.cos(a) * q;
    const py = y + Math.sin(a) * q;
    if (i) g.lineTo(px, py);
    else g.moveTo(px, py);
  }
  g.stroke();
}

// ── 貼圖 ──

export interface Sprite {
  image: HTMLCanvasElement;
  x: number;
  y: number;
  width: number;
  height: number;
}

const sprites = new Map<string, Sprite>();
/**
 * 把一個零件烤成貼圖。戲偶一尊上百筆，每一幀重畫太浪費；
 * 烤的解析度跟著畫面縮放走（density 是一個單位幾個實體像素），換大小就重烤。
 */
export function bake(key: string, density: number, box: readonly [number, number, number, number], paint: (g: G) => void): Sprite {
  const d = Math.min(8, Math.max(1, Math.ceil(density * 2) / 2));
  const id = `${key}@${d}`;
  let sprite = sprites.get(id);
  if (!sprite) {
    const [x, y, width, height] = box;
    const image = document.createElement('canvas');
    image.width = Math.ceil(width * d);
    image.height = Math.ceil(height * d);
    const g = image.getContext('2d')!;
    g.scale(d, d);
    g.translate(-x, -y);
    paint(g);
    sprite = { image, x, y, width, height };
    sprites.set(id, sprite);
  }
  return sprite;
}
export const stamp = (g: G, s: Sprite) => g.drawImage(s.image, s.x, s.y, s.width, s.height);
export const forget = () => sprites.clear();
