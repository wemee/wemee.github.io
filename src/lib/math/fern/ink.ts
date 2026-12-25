/**
 * 把幾百萬個點變成墨水。每一點落在哪個像素就加一，再照「這裡比平均濃幾倍」上色，
 * 所以點少的時候只是顆粒粗，深淺不會變：拖的時候少撒一點，放手繼續撒，看起來是同一株。
 */
import { extent, odds, type Affine, type Box } from './ifs';

/** 一格紙的位置：數學座標 → 像素 */
export interface Lens {
  scale: number;
  ox: number;
  oy: number;
}
export type Rgb = readonly [number, number, number];

/** 每次都從同一個 seed 撒起：框動了，每一點跟著平滑地動，不會滿天雪花 */
const SEED = 20251;
const SHADES = 1024;
/** 濃度表算到平均的幾倍 */
const TOP = 6;
const ALPHA = Uint8Array.from({ length: SHADES }, (_, i) => 255 * Math.min(1 - Math.exp((-2.3 * i * TOP) / SHADES), 1));

export class Ink {
  readonly canvas: HTMLCanvasElement;
  /** 撒了多少點 */
  total = 0;
  /** 這一株佔多大一塊（數學座標） */
  box: Box = { x: [0, 1], y: [0, 1] };
  /** 已經上好色的是撒到幾點的時候 */
  private dried = -1;
  private readonly g: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;
  private count = new Uint32Array(0);
  private tint = new Float32Array(0);
  private image!: ImageData;
  private pixels = new Uint32Array(0);
  private readonly ramp = new Uint32Array(256);
  /** 這一株在畫布上佔的那一塊（像素） */
  private rect = { x: 0, y: 0, w: 0, h: 0 };
  private maps: readonly Affine[] = [];
  private lens: Lens = { scale: 1, ox: 0, oy: 0 };
  private odds: number[] = [];
  private r = SEED;
  private at: [number, number, number] = [0, 0, 0.5];

  constructor() {
    this.canvas = document.createElement('canvas');
    this.g = this.canvas.getContext('2d')!;
  }

  size(w: number, h: number): void {
    if (w === this.w && h === this.h) return;
    [this.w, this.h] = [w, h];
    this.canvas.width = w;
    this.canvas.height = h;
    this.count = new Uint32Array(w * h);
    this.tint = new Float32Array(w * h);
    this.image = this.g.createImageData(w, h);
    this.pixels = new Uint32Array(this.image.data.buffer);
    this.rect = { x: 0, y: 0, w: 0, h: 0 };
  }

  /** 換一株，或換個地方看：從頭撒起 */
  begin(maps: readonly Affine[], lens: Lens): void {
    const { rect, w, h } = this;
    for (let y = rect.y; y < rect.y + rect.h; y++) {
      const i = y * w + rect.x;
      this.count.fill(0, i, i + rect.w);
      this.tint.fill(0, i, i + rect.w);
    }
    this.maps = maps;
    this.lens = lens;
    // 分配稍微改一點，後面的路就全換了，整株會閃。差得夠多才重分
    const next = odds(maps);
    if (this.odds.length !== next.length || next.some((v, i) => v > this.odds[i] * 1.35 || v < this.odds[i] / 1.35)) this.odds = next;
    const box = (this.box = extent(maps));
    const x0 = clip(Math.floor(box.x[0] * lens.scale + lens.ox) - 4, w);
    const x1 = clip(Math.ceil(box.x[1] * lens.scale + lens.ox) + 5, w);
    const y0 = clip(Math.floor(lens.oy - box.y[1] * lens.scale) - 4, h);
    const y1 = clip(Math.ceil(lens.oy - box.y[0] * lens.scale) + 5, h);
    this.rect = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    this.total = 0;
    this.dried = -1;
    this.r = SEED;
    this.at = [maps[0][4], maps[0][5], 0.5];
    this.spray(40, true);
  }

  /** 再撒 n 點。擲骰子挑一個框，把點送進去 */
  spray(n: number, dry = false): void {
    const { count, tint, w, odds: p } = this;
    const { x: rx, y: ry, w: rw, h: rh } = this.rect;
    const { scale, ox, oy } = this.lens;
    const [m0, m1, m2, m3] = this.maps;
    const p0 = p[0] * 4294967296;
    const p1 = p0 + p[1] * 4294967296;
    const p2 = p1 + p[2] * 4294967296;
    // 每個框有自己的深淺，點走進哪個框就沾到一半，所以葉子一層一層分得開
    let [x, y, c] = this.at;
    let r = this.r;
    for (let i = 0; i < n; i++) {
      r ^= r << 13;
      r ^= r >>> 17;
      r ^= r << 5;
      const u = r >>> 0;
      let m: Affine;
      let shade: number;
      if (u < p0) [m, shade] = [m0, 0];
      else if (u < p1) [m, shade] = [m1, 0.5];
      else if (u < p2) [m, shade] = [m2, 0];
      else [m, shade] = [m3, 1];
      const nx = m[0] * x + m[1] * y + m[4];
      y = m[2] * x + m[3] * y + m[5];
      x = nx;
      c = (c + shade) * 0.5;
      const sx = (x * scale + ox - rx) | 0;
      const sy = (oy - y * scale - ry) | 0;
      if (dry || sx < 0 || sy < 0 || sx >= rw || sy >= rh) continue;
      const j = (sy + ry) * w + sx + rx;
      count[j]++;
      tint[j] += c;
    }
    this.at = [x, y, c];
    this.r = r;
    if (!dry) this.total += n;
  }

  /** 墨色從深到淺：莖和左邊的葉子最深，右邊的葉子最淺，大框在中間 */
  colors(stops: readonly Rgb[]): void {
    this.dried = -1;
    const last = stops.length - 1;
    for (let i = 0; i < 256; i++) {
      const t = (i / 255) * last;
      const n = Math.min(Math.floor(t), last - 1);
      const [a, b] = [stops[n], stops[n + 1]];
      const [cr, cg, cb] = a.map((v, l) => Math.round(v + (b[l] - v) * (t - n)));
      this.ramp[i] = (cb << 16) | (cg << 8) | cr;
    }
  }

  /** 撒到這麼多點，再撒也看不出差別了 */
  get plenty(): number {
    return Math.min(Math.max(this.rect.w * this.rect.h * 12, 1.5e6), 1.2e7);
  }

  /** 上色 */
  private dry(): void {
    if (this.dried === this.total) return;
    this.dried = this.total;
    const { count, tint, pixels, ramp, w } = this;
    const { x: rx, y: ry, w: rw, h: rh } = this.rect;
    if (rw <= 0 || rh <= 0) return;
    let hit = 0;
    let sum = 0;
    for (let y = ry; y < ry + rh; y += 3)
      for (let i = y * w + rx, end = i + rw; i < end; i += 2)
        if (count[i]) {
          hit++;
          sum += count[i];
        }
    const k = (SHADES / TOP) * (hit / Math.max(sum, 1));
    for (let y = ry; y < ry + rh; y++)
      for (let i = y * w + rx, end = i + rw; i < end; i++) {
        const n = count[i];
        if (!n) {
          pixels[i] = 0;
          continue;
        }
        const a = (n * k) | 0;
        pixels[i] = (ALPHA[a < SHADES ? a : SHADES - 1] << 24) | ramp[((tint[i] / n) * 255) | 0];
      }
    this.g.putImageData(this.image, 0, 0, rx, ry, rw, rh);
  }

  /** 蓋到 g 上。g 用的是 CSS px，zoom 是一個像素等於幾 CSS px */
  paint(g: CanvasRenderingContext2D, zoom: number): void {
    this.dry();
    const { x, y, w, h } = this.rect;
    if (w > 0 && h > 0) g.drawImage(this.canvas, x, y, w, h, x * zoom, y * zoom, w * zoom, h * zoom);
  }
}

const clip = (v: number, max: number) => Math.min(Math.max(v, 0), max);
