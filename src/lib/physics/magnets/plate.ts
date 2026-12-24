/** 把 Field 的答案畫成一張圖。顏色是停在哪顆，越暗是繞越久才定下來 */
import { DEPTH, FINE, NOBODY, type Field } from './field';

/**
 * 三色的明暗差很多（黃最亮、紅居中、藍最暗），藍黃又落在不同的軸上，紅綠色弱也分得開；
 * 磁鐵上另外寫了字。每一色 [定得快, 繞很久]
 */
export const INKS = [
  { name: '紅', light: '#ea4a2e', dark: '#6b1418' },
  { name: '黃', light: '#ffd467', dark: '#ad6a1c' },
  { name: '藍', light: '#2566b0', dark: '#0a1c3d' },
] as const;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const SHADES = 256;
const LUT = INKS.map(({ light, dark }) => {
  const [a, b] = [rgb(light), rgb(dark)];
  return Uint8Array.from({ length: SHADES * 3 }, (_, k) => {
    const t = Math.floor(k / 3) / (SHADES - 1);
    return a[k % 3] + (b[k % 3] - a[k % 3]) * t;
  });
});

export class Plate {
  readonly canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private block: ImageData;
  /** lo、hi：幾步算最亮、幾步算最暗 */
  constructor(readonly field: Field, private lo = 0, private hi = 480) {
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = field.n;
    this.g = this.canvas.getContext('2d')!;
    this.block = this.g.createImageData(FINE, FINE);
  }
  private shade(steps: number) {
    const t = Math.min(1, Math.max(0, (steps - this.lo) / (this.hi - this.lo || 1)));
    return Math.round(t ** 1.5 * (SHADES - 1));
  }
  paint = (chunk: number, level: number) => {
    const { field, block } = this;
    const { base, n } = field;
    const gap = FINE / 3 ** level;
    const left = (chunk % base) * FINE;
    const top = Math.floor(chunk / base) * FINE;
    const px = block.data;
    for (let v = 0; v < FINE; v += gap) for (let u = 0; u < FINE; u += gap) {
      const at = (top + v + (gap - 1) / 2) * n + left + u + (gap - 1) / 2;
      const who = field.who[at];
      if (who === NOBODY) continue;
      const lut = LUT[who];
      const s = this.shade(field.steps[at]) * 3;
      for (let q = v; q < v + gap; q++) for (let p = u; p < u + gap; p++) {
        const k = (q * FINE + p) * 4;
        px[k] = lut[s];
        px[k + 1] = lut[s + 1];
        px[k + 2] = lut[s + 2];
        px[k + 3] = 255;
      }
    }
    this.g.putImageData(block, left, top);
  };
  clear() {
    this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
  /** 放大以後大家繞的時間都差不多，明暗照這一塊自己的範圍拉開，才看得出起伏 */
  static fitted(field: Field) {
    const known = [...field.got.keys()].filter((c) => field.got[c] >= 0).map((c) => {
      const h = (FINE - 1) / 2;
      return field.steps[(Math.floor(c / field.base) * FINE + h) * field.n + (c % field.base) * FINE + h];
    }).sort((a, b) => a - b);
    const lo = known[Math.floor(known.length * 0.05)] ?? 0;
    const hi = known[Math.floor(known.length * 0.95)] ?? 480;
    // 至少拉開 0.6 秒，不然乾淨的地方會把雜訊當起伏
    return new Plate(field, lo - 20, Math.max(hi + 20, lo + 100));
  }
  /** 整張一次畫完（封面、減少動態） */
  flush() {
    const { field } = this;
    for (let c = 0; c < field.got.length; c++) if (field.got[c] === DEPTH) this.paint(c, (field.shown[c] = DEPTH));
  }
}
