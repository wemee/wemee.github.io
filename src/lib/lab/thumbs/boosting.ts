import { createRng } from '@/lib/kit/rng';
import { INK } from '../colors';
import { MONO } from '../plot';
import type { Thumb } from './types';

/** 深度 1 的迴歸樹：找一個切點，兩邊各給平均值 */
export function stump(xs: number[], ys: number[]) {
  const order = xs.map((_, i) => i).sort((a, b) => xs[a] - xs[b]);
  const total = ys.reduce((a, b) => a + b, 0);
  let best = { gain: -1, cut: 0, left: 0, right: 0 };
  let sum = 0;
  for (let i = 0; i < order.length - 1; i++) {
    sum += ys[order[i]];
    const nl = i + 1;
    const nr = order.length - nl;
    // 平方誤差減少多少，等於兩邊「總和平方 / 個數」加起來
    const gain = sum ** 2 / nl + (total - sum) ** 2 / nr;
    if (gain > best.gain) best = { gain, cut: (xs[order[i]] + xs[order[i + 1]]) / 2, left: sum / nl, right: (total - sum) / nr };
  }
  return best;
}

/** 梯度提升：每一棵新的樹只看前面剩下的誤差。predict(x, n) 是只用前 n 棵時的預測 */
export function boost(xs: number[], ys: number[], rounds: number, rate: number) {
  const base = ys.reduce((a, b) => a + b, 0) / ys.length;
  const trees: ReturnType<typeof stump>[] = [];
  const predict = (x: number, n = trees.length) => trees.slice(0, n).reduce((s, t) => s + rate * (x < t.cut ? t.left : t.right), base);
  for (let i = 0; i < rounds; i++) trees.push(stump(xs, ys.map((y, k) => y - predict(xs[k]))));
  return { trees, predict };
}

const STAGES = [0, 1, 2, 3, 4, 5, 6, 8, 10, 13, 17, 22, 28, 36, 46, 60];

/** 每個點拖著一根誤差，樹一棵一棵加上去，棒子一根一根變短 */
const thumb: Thumb = {
  ratio: 1.6,
  alt: '梯度提升：階梯線隨著樹一棵棵加上去，慢慢貼近資料點',
  make() {
    const rng = createRng(4);
    const xs = Array.from({ length: 64 }, () => rng.next()).sort((a, b) => a - b);
    const ys = xs.map((x) => Math.sin(x * 7.2) * 0.62 + (x > 0.55 ? 0.35 : -0.1) + rng.gauss(0, 0.13));
    const { predict } = boost(xs, ys, 60, 0.35);
    const N = 240;
    const lines = STAGES.map((n) => Array.from({ length: N + 1 }, (_, i) => predict(i / N, n)));
    const fitted = STAGES.map((n) => xs.map((x) => predict(x, n)));

    return (ctx, w, h, t) => {
      const s = w / 490;
      const at = Math.min(t % 15, STAGES.length - 1 + 0.001);
      const i = Math.floor(at);
      const j = Math.min(STAGES.length - 1, i + 1);
      const k = Math.min(1, (at - i) * 2.6);
      const mixAt = (a: number[], b: number[], q: number) => a[q] + (b[q] - a[q]) * k;
      const X = (x: number) => w * (0.05 + 0.9 * x);
      const Y = (y: number) => h * (0.56 - y * 0.36);

      ctx.lineWidth = 2.2 * s;
      ctx.strokeStyle = '#a8433c';
      ctx.beginPath();
      xs.forEach((x, q) => {
        ctx.moveTo(X(x), Y(ys[q]));
        ctx.lineTo(X(x), Y(mixAt(fitted[i], fitted[j], q)));
      });
      ctx.stroke();

      ctx.strokeStyle = INK.green;
      ctx.lineWidth = 4 * s;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let q = 0; q <= N; q++) ctx.lineTo(X(q / N), Y(mixAt(lines[i], lines[j], q)));
      ctx.stroke();

      ctx.fillStyle = INK.white;
      ctx.beginPath();
      xs.forEach((x, q) => {
        ctx.moveTo(X(x) + 4 * s, Y(ys[q]));
        ctx.arc(X(x), Y(ys[q]), 4 * s, 0, Math.PI * 2);
      });
      ctx.fill();

      ctx.font = `700 ${Math.max(15, 24 * s)}px ${MONO}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(`${STAGES[k > 0.5 ? j : i]} 棵樹`, 18 * s, 16 * s);
    };
  },
};
export default thumb;
