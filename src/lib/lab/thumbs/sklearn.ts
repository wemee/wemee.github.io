import { INK, type RGB } from '../colors';
import { bitmap, dot, MONO } from '../plot';
import { IRIS } from './data';
import type { Thumb } from './types';

const KS = [1, 3, 7, 15, 31, 61, 31, 15, 7, 3];
const HUES: RGB[] = [
  [92, 98, 214],
  [30, 160, 150],
  [226, 106, 48],
];

/** 每一格問最近的 k 朵花是哪一種。x、y 的範圍同縮圖 */
export function vote(x: number, y: number, k: number): [number, number, number] {
  const near = IRIS.map((p) => ({ d: (p.x - x) ** 2 + (p.y - y) ** 2, k: p.k })).sort((a, b) => a.d - b.d);
  const n: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < k; i++) n[near[i].k]++;
  return n;
}

const X: [number, number] = [0.4, 7.4];
const Y: [number, number] = [-0.25, 2.85];

/** 同一批花、同一個模型，k 變大，碎玻璃變成平順的岸 */
const thumb: Thumb = {
  ratio: 1.6,
  alt: '150 朵鳶尾花與 k 近鄰分類的決策邊界，k 從 1 變到 61，邊界從破碎變平順',
  make() {
    const rows = 60;
    const cols = 96;
    // 每一格的鄰居先排好序，換 k 的時候只要數前 k 個
    const order: Uint8Array[] = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = X[0] + ((c + 0.5) / cols) * (X[1] - X[0]);
        const y = Y[1] - ((r + 0.5) / rows) * (Y[1] - Y[0]);
        const d = IRIS.map((p, i) => [(p.x - x) ** 2 + (p.y - y) ** 2, i]).sort((a, b) => a[0] - b[0]);
        order.push(Uint8Array.from(d.slice(0, 61), ([, i]) => IRIS[i].k));
      }
    }
    const field = (k: number) =>
      bitmap(rows, cols, (r, c) => {
        const n = [0, 0, 0];
        const o = order[r * cols + c];
        for (let i = 0; i < k; i++) n[o[i]]++;
        const top = n.indexOf(Math.max(...n));
        // 票數越懸殊越亮，邊界自然暗下來
        const sure = 0.26 + 0.42 * ((n[top] / k - 1 / 3) * 1.5);
        return [0, 43, 54].map((v, i) => v + (HUES[top][i] - v) * sure) as RGB;
      });
    const cache = new Map<number, HTMLCanvasElement>();
    const get = (k: number) => cache.get(k) ?? (cache.set(k, field(k)), cache.get(k)!);

    return (ctx, w, h, t) => {
      const at = t / 1.5;
      const now = KS[Math.floor(at) % KS.length];
      const next = KS[(Math.floor(at) + 1) % KS.length];
      const fade = Math.max(0, (at % 1) * 3 - 2);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(get(now), 0, 0, w, h);
      if (fade > 0) {
        ctx.globalAlpha = fade;
        ctx.drawImage(get(next), 0, 0, w, h);
        ctx.globalAlpha = 1;
      }
      const s = w / 490;
      IRIS.forEach((p) => {
        const x = ((p.x - X[0]) / (X[1] - X[0])) * w;
        const y = h - ((p.y - Y[0]) / (Y[1] - Y[0])) * h;
        dot(ctx, x, y, 5 * s, (['o', '^', 's'] as const)[p.k], ['#c3c6ff', '#a5f0e5', '#ffc7a3'][p.k], INK.well);
      });
      ctx.font = `700 ${Math.max(15, 24 * s)}px ${MONO}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillStyle = INK.white;
      ctx.fillText(`k = ${fade > 0.5 ? next : now}`, 18 * s, 16 * s);
    };
  },
};
export default thumb;
