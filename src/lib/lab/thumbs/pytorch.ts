import { createRng } from '@/lib/kit/rng';
import { INK, rampRGB } from '../colors';
import { bitmap, MONO } from '../plot';
import type { Thumb } from './types';

/** 全連接小網路，tanh 隱藏層、sigmoid 輸出，用 Adam 走。真的在學，不是播放錄影 */
export function net(sizes: number[], seed: number) {
  const rng = createRng(seed);
  const W = sizes.slice(1).map((n, l) => Array.from({ length: n * sizes[l] }, () => rng.gauss(0, 1) / Math.sqrt(sizes[l])));
  const B = sizes.slice(1).map((n) => new Array(n).fill(0));
  const zeros = () => [W, B].map((group) => group.map((g) => new Array(g.length).fill(0)));
  const m = zeros();
  const v = zeros();
  let step = 0;

  const forward = (x: number[]): number[][] => {
    const acts = [x];
    W.forEach((w, l) => {
      const a = acts[l];
      acts.push(
        B[l].map((b, j) => {
          let z = b;
          for (let i = 0; i < a.length; i++) z += w[j * a.length + i] * a[i];
          return l === W.length - 1 ? 1 / (1 + Math.exp(-z)) : Math.tanh(z);
        }),
      );
    });
    return acts;
  };

  /** 走一步，回傳平均的交叉熵 */
  const train = (xs: number[][], ys: number[], lr: number): number => {
    const g = zeros();
    let loss = 0;
    xs.forEach((x, n) => {
      const acts = forward(x);
      const p = acts.at(-1)![0];
      loss -= ys[n] ? Math.log(p + 1e-9) : Math.log(1 - p + 1e-9);
      // sigmoid 配交叉熵，最後一層的誤差剛好就是 p − y
      let delta = [p - ys[n]];
      for (let l = W.length - 1; l >= 0; l--) {
        const a = acts[l];
        const back = new Array(a.length).fill(0);
        delta.forEach((d, j) => {
          g[1][l][j] += d;
          for (let i = 0; i < a.length; i++) {
            back[i] += W[l][j * a.length + i] * d;
            g[0][l][j * a.length + i] += d * a[i];
          }
        });
        delta = back.map((b, i) => b * (1 - a[i] ** 2));
      }
    });
    step++;
    [W, B].forEach((group, k) =>
      group.forEach((p, l) =>
        p.forEach((_, i) => {
          const d = g[k][l][i] / xs.length;
          m[k][l][i] = 0.9 * m[k][l][i] + 0.1 * d;
          v[k][l][i] = 0.999 * v[k][l][i] + 0.001 * d * d;
          p[i] -= (lr * (m[k][l][i] / (1 - 0.9 ** step))) / (Math.sqrt(v[k][l][i] / (1 - 0.999 ** step)) + 1e-8);
        }),
      ),
    );
    return loss / xs.length;
  };
  return { sizes, W, B, forward, train };
}

/** 兩個月亮（sklearn 的 make_moons 同款） */
export function moons(n: number, seed: number) {
  const rng = createRng(seed);
  const xs: number[][] = [];
  const ys: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = rng.next() * Math.PI;
    const y = i % 2;
    const [px, py] = y ? [1 - Math.cos(a), 0.5 - Math.sin(a)] : [Math.cos(a), Math.sin(a)];
    xs.push([(px - 0.5 + rng.gauss(0, 0.11)) * 1.25, (py - 0.25 + rng.gauss(0, 0.11)) * 1.7]);
    ys.push(y);
  }
  return { xs, ys };
}

const SIZES = [2, 5, 5, 1];
const GRID = 18;

/** 每個神經元畫出「它看到的平面」，線的粗細是權重；訊號往右，梯度往左 */
const thumb: Thumb = {
  ratio: 1.6,
  alt: '一個小型神經網路正在學分開兩個月亮：每個神經元畫著自己看到的平面，最右邊是合起來的答案',
  make() {
    const { xs, ys } = moons(90, 5);
    let model = net(SIZES, 8);
    let done = 0;
    let loss = 1;
    const TOTAL = 520;
    const cells = Array.from({ length: GRID * GRID }, (_, i) => [(((i % GRID) + 0.5) / GRID) * 4.4 - 2.2, 1.9 - ((Math.floor(i / GRID) + 0.5) / GRID) * 3.8]);

    return (ctx, w, h, t) => {
      const beat = t % 14;
      const want = Math.min(TOTAL, Math.round((beat / 9) * TOTAL));
      if (want < done) {
        model = net(SIZES, 8);
        done = 0;
      }
      for (; done < want; done++) loss = model.train(xs, ys, 0.012);

      const s = w / 490;
      const maps = cells.map((c) => model.forward(c));
      const face = (l: number, i: number) =>
        bitmap(GRID, GRID, (r, c) => {
          const v = maps[r * GRID + c][l][i];
          return rampRGB('RdBu_r', l === SIZES.length - 1 ? v : l === 0 ? v / 4.4 + 0.5 : v / 2 + 0.5);
        });
      const big = h * 0.66;
      const node = h * 0.135;
      const xOf = (l: number) => (l === 3 ? w - big / 2 - 16 * s : w * [0.07, 0.25, 0.44][l]);
      const yOf = (l: number, i: number) => h * 0.52 + (i - (SIZES[l] - 1) / 2) * h * 0.178;

      model.W.forEach((W, l) => {
        for (let j = 0; j < SIZES[l + 1]; j++) {
          for (let i = 0; i < SIZES[l]; i++) {
            const v = W[j * SIZES[l] + i];
            const x1 = xOf(l) + node / 2;
            const x2 = l === 2 ? xOf(3) - big / 2 : xOf(l + 1) - node / 2;
            const y1 = yOf(l, i);
            const y2 = yOf(l + 1, j);
            const path = () => {
              ctx.beginPath();
              ctx.moveTo(x1, y1);
              ctx.bezierCurveTo((x1 + x2) / 2, y1, (x1 + x2) / 2, y2, x2, y2);
            };
            ctx.globalAlpha = Math.min(0.9, 0.15 + Math.abs(v) * 0.4);
            ctx.strokeStyle = v > 0 ? INK.orange : INK.blue;
            ctx.lineWidth = Math.min(6, 0.6 + Math.abs(v) * 1.9) * s;
            path();
            ctx.stroke();
            // 訓練中：一拍往右（訊號），一拍往左（梯度）
            if (done < TOTAL) {
              const p = (t * 1.6) % 2;
              const forward = p < 1;
              const len = 26 * s;
              ctx.globalAlpha = 0.9;
              ctx.strokeStyle = forward ? INK.white : INK.magenta;
              ctx.lineWidth = 1.6 * s;
              ctx.setLineDash([len, 1000 * s]);
              ctx.lineDashOffset = -(forward ? p : 2 - p) * (x2 - x1 + len * 2) + len;
              path();
              ctx.stroke();
              ctx.setLineDash([]);
            }
          }
        }
      });
      ctx.globalAlpha = 1;

      ctx.imageSmoothingEnabled = true;
      SIZES.forEach((n, l) => {
        for (let i = 0; i < n; i++) {
          const d = l === 3 ? big : node;
          const x = xOf(l) - d / 2;
          const y = yOf(l, i) - d / 2;
          ctx.drawImage(face(l, i), x, y, d, d);
          ctx.strokeStyle = INK.well;
          ctx.lineWidth = 2 * s;
          ctx.strokeRect(x, y, d, d);
          if (l < 3) continue;
          xs.forEach(([px, py], q) => {
            ctx.fillStyle = ys[q] ? '#ffb4a0' : '#a9d4ff';
            ctx.strokeStyle = INK.well;
            ctx.lineWidth = 1 * s;
            ctx.beginPath();
            ctx.arc(x + ((px + 2.2) / 4.4) * d, y + ((1.9 - py) / 3.8) * d, 3.4 * s, 0, Math.PI * 2);
            ctx.fill();
            ctx.stroke();
          });
        }
      });
      ctx.font = `700 ${Math.max(12, 16 * s)}px ${MONO}`;
      ctx.fillStyle = INK.white;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(`step ${done}  loss ${loss.toFixed(3)}`, w - 16 * s, h * 0.13);
    };
  },
};
export default thumb;
