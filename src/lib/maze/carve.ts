/** 把一行字變成距離場，shader 才能像挖水道一樣把它刻進土裡。 */
import { Word } from './ground';

const FAR = 1e12;

/** 一維的平方距離轉換（Felzenszwalb），列和行各跑一次就是二維 */
function pass(grid: Float64Array, offset: number, stride: number, n: number, f: Float64Array, v: Int32Array, z: Float64Array) {
  for (let i = 0; i < n; i++) f[i] = grid[offset + i * stride];
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s: number;
    do s = (f[q] - f[v[k]] + q * q - v[k] * v[k]) / (q - v[k]) / 2;
    while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    grid[offset + q * stride] = f[v[k]] + (q - v[k]) ** 2;
  }
}

function distances(grid: Float64Array, w: number, h: number) {
  const n = Math.max(w, h);
  const f = new Float64Array(n), z = new Float64Array(n + 1), v = new Int32Array(n);
  for (let x = 0; x < w; x++) pass(grid, x, w, h, f, v, z);
  for (let y = 0; y < h; y++) pass(grid, y * w, 1, w, f, v, z);
  return grid;
}

export interface Carved {
  word: Word;
  /** 相對於元素左上角要往左上挪多少 CSS px（字會稍微超出框） */
  margin: number;
}

/** 照著元素目前的字型與位置刻。元素要是單行 */
export function carve(el: HTMLElement, dpr: number): Carved | null {
  const style = getComputedStyle(el);
  const size = parseFloat(style.fontSize);
  const box = el.getBoundingClientRect();
  if (!size || !box.width) return null;
  const margin = Math.ceil(size * 0.12);
  const w = Math.ceil((box.width + margin * 2) * dpr);
  const h = Math.ceil((box.height + margin * 2) * dpr);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.scale(dpr, dpr);
  g.font = `${style.fontWeight} ${size}px ${style.fontFamily}`;
  g.letterSpacing = style.letterSpacing;
  g.textBaseline = 'alphabetic';
  const text = el.textContent!.trim();
  const m = g.measureText(text);
  g.fillText(text, margin, margin + box.height / 2 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2);

  const { data } = g.getImageData(0, 0, w, h);
  const outer = new Float64Array(w * h), inner = new Float64Array(w * h);
  for (let i = 0; i < w * h; i++) {
    // 邊緣的半透明像素用覆蓋率估計次像素的距離，斜線才不會有鋸齒
    const a = data[i * 4 + 3] / 255;
    outer[i] = a === 1 ? 0 : a === 0 ? FAR : Math.max(0, 0.5 - a) ** 2;
    inner[i] = a === 1 ? FAR : a === 0 ? 0 : Math.max(0, a - 0.5) ** 2;
  }
  distances(outer, w, h);
  distances(inner, w, h);
  const range = size * dpr * 0.2;
  const field = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) field[i] = Math.min(255, Math.max(0, Math.round(255 * (0.5 - (Math.sqrt(outer[i]) - Math.sqrt(inner[i])) / range))));
  return { word: new Word(field, w, h, range, size * dpr * 0.17), margin };
}
