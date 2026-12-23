/** 畫圖的手：把常用的平塗形狀縮成一行，樓層裡幾百件東西才寫得完、讀得懂 */
export type Ctx = CanvasRenderingContext2D;
export type Fill = string | CanvasGradient | CanvasPattern;

export const INK = '#1d1829';
export const SIGN = '900 {}px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
export const HAND = '400 {}px "Iansui", "BiauKai", "PingFang TC", "Microsoft JhengHei", sans-serif';

export class Pen {
  /** 正在畫的這一層叫什麼。十九樓以下會回頭重用上面的畫，樓層字要跟著換 */
  label = '';
  /** 手機：只看得到樓梯間 */
  narrow = false;

  constructor(public g: Ctx) {}

  box(x: number, y: number, w: number, h: number, c: Fill, r = 0): this {
    const { g } = this;
    g.fillStyle = c;
    if (!r) g.fillRect(x, y, w, h);
    else {
      g.beginPath();
      g.roundRect(x, y, w, h, r);
      g.fill();
    }
    return this;
  }

  /** 多邊形：x, y, x, y… */
  poly(c: Fill, ...p: number[]): this {
    const { g } = this;
    g.fillStyle = c;
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.closePath();
    g.fill();
    return this;
  }

  disc(x: number, y: number, r: number, c: Fill, ry = r, from = 0, to = Math.PI * 2): this {
    const { g } = this;
    g.fillStyle = c;
    g.beginPath();
    g.ellipse(x, y, r, ry, 0, from, to);
    g.fill();
    return this;
  }

  ring(x: number, y: number, r: number, c: Fill, w = 2, ry = r, from = 0, to = Math.PI * 2): this {
    const { g } = this;
    g.strokeStyle = c;
    g.lineWidth = w;
    g.beginPath();
    g.ellipse(x, y, r, ry, 0, from, to);
    g.stroke();
    return this;
  }

  line(c: Fill, w: number, ...p: number[]): this {
    const { g } = this;
    g.strokeStyle = c;
    g.lineWidth = w;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.stroke();
    return this;
  }

  /** 垂著的線（電線、曬衣繩、燈串），sag 是中間垂多少 */
  rope(c: Fill, w: number, x1: number, y1: number, x2: number, y2: number, sag: number): this {
    const { g } = this;
    g.strokeStyle = c;
    g.lineWidth = w;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(x1, y1);
    g.quadraticCurveTo((x1 + x2) / 2, (y1 + y2) / 2 + sag * 2, x2, y2);
    g.stroke();
    return this;
  }

  /** SVG 路徑，曲線多的東西用這個 */
  path(d: string, c: Fill | null, stroke?: Fill, w = 2): this {
    const { g } = this;
    const p = new Path2D(d);
    if (c) {
      g.fillStyle = c;
      g.fill(p);
    }
    if (stroke) {
      g.strokeStyle = stroke;
      g.lineWidth = w;
      g.lineCap = g.lineJoin = 'round';
      g.stroke(p);
    }
    return this;
  }

  text(s: string, x: number, y: number, size: number, c: Fill, o: { font?: string; align?: CanvasTextAlign } = {}): this {
    const { g } = this;
    g.font = (o.font ?? SIGN).replace('{}', String(size));
    g.textAlign = o.align ?? 'center';
    g.textBaseline = 'middle';
    g.fillStyle = c;
    g.fillText(s, x, y);
    return this;
  }

  /** 直排字，從 y 往下 */
  column(s: string, x: number, y: number, size: number, c: Fill, step = size * 1.08, font?: string): this {
    [...s].forEach((ch, i) => this.text(ch, x, y + step * (i + 0.5), size, c, { font }));
    return this;
  }

  /** 換一個座標系畫，畫完還原 */
  at(x: number, y: number, draw: (p: this) => void, { scale = 1, angle = 0, flip = false, alpha = 1 } = {}): this {
    const { g } = this;
    g.save();
    g.translate(x, y);
    if (angle) g.rotate(angle);
    if (scale !== 1 || flip) g.scale(flip ? -scale : scale, scale);
    g.globalAlpha *= alpha;
    draw(this);
    g.restore();
    return this;
  }

  clip(x: number, y: number, w: number, h: number, draw: (p: this) => void): this {
    const { g } = this;
    g.save();
    g.beginPath();
    g.rect(x, y, w, h);
    g.clip();
    draw(this);
    g.restore();
    return this;
  }

  /** 上到下的漸層 */
  fade(y1: number, y2: number, ...stops: string[]): CanvasGradient {
    const f = this.g.createLinearGradient(0, y1, 0, y2);
    stops.forEach((c, i) => f.addColorStop(i / (stops.length - 1), c));
    return f;
  }

  side(x1: number, x2: number, ...stops: string[]): CanvasGradient {
    const f = this.g.createLinearGradient(x1, 0, x2, 0);
    stops.forEach((c, i) => f.addColorStop(i / (stops.length - 1), c));
    return f;
  }

  /** 從中間散開的光 */
  glow(x: number, y: number, r: number, c: string, mode: GlobalCompositeOperation = 'screen'): this {
    const { g } = this;
    const f = g.createRadialGradient(x, y, 0, x, y, r);
    f.addColorStop(0, c);
    f.addColorStop(1, fadeOut(c));
    g.save();
    g.globalCompositeOperation = mode;
    g.fillStyle = f;
    g.fillRect(x - r, y - r, r * 2, r * 2);
    g.restore();
    return this;
  }

  /** 一排重複的東西 */
  each(n: number, draw: (i: number, p: this) => void): this {
    for (let i = 0; i < n; i++) draw(i, this);
    return this;
  }
}

/** 同一個顏色、完全透明。用 transparent 的話漸層中間會發灰 */
function fadeOut(c: string): string {
  if (c.startsWith('rgba')) return c.replace(/[\d.]+\)$/, '0)');
  return `${c.slice(0, 7)}00`;
}

/** 固定的假亂數，同一個 n 永遠一樣（磨石子的石頭、玻璃的形狀） */
export const noise = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** 兩個 #rrggbb 調在一起 */
export const mix = (a: string, b: string, t: number): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
};
/** 兩個顏色相乘，和畫布的 multiply 一樣 */
export const multiply = (a: string, b: string): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return `#${x.map((v, i) => Math.round((v * y[i]) / 255).toString(16).padStart(2, '0')).join('')}`;
};
export const alpha = (c: string, a: number): string => `rgba(${rgb(c).join(',')},${a})`;
