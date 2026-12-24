import { createRng } from '@/lib/kit/rng';
import { TAB, ramp } from '../colors';
import { axes, linspace } from '../plot';
import type { Thumb } from './types';

/** 一張真的長得像 matplotlib 的紙：上面的波在走，下面兩格的資料一直加進來 */
const thumb: Thumb = {
  ratio: 1.6,
  alt: '一張白紙切成三格：上面一道波在走，左下直方圖慢慢堆高，右下散佈圖一點一點變多',
  make() {
    const xs = linspace(0, 10, 160);
    const rng = createRng(6);
    const N = 420;
    const scores = Array.from({ length: N }, () => (rng.chance(0.45) ? rng.gauss(52, 7) : rng.gauss(76, 8)));
    const dots = Array.from({ length: N }, () => {
      const a = rng.gauss(0, 1);
      return { x: a, y: a * 0.6 + rng.gauss(0, 0.7) };
    });

    return (ctx, w, h, t) => {
      const s = Math.max(9, w / 48);
      const n = Math.round(N * Math.min(1, ((t % 12) + 0.6) / 9));
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, h);
      const pad = s * 0.6;
      const common = { paper: true, size: s } as const;

      const a = axes(ctx, { ...common, box: [pad, pad, w - pad * 2, h * 0.48], x: [0, 10], y: [-1.15, 1.15], yticks: [-1, 0, 1], title: 'np.sin(x − t)' });
      for (let k = 7; k >= 0; k--) {
        a.line(xs, xs.map((x) => Math.sin(x - t * 1.6 + k * 0.16)), { color: TAB[0], width: k ? s * 0.13 : s * 0.24, alpha: k ? 0.42 - k * 0.045 : 1 });
      }

      const top = h * 0.5;
      const bins = 24;
      const counts = new Array(bins).fill(0);
      for (let i = 0; i < n; i++) {
        const b = Math.floor(((scores[i] - 30) / 70) * bins);
        if (b >= 0 && b < bins) counts[b]++;
      }
      const b = axes(ctx, { ...common, box: [pad, top, w / 2 - pad * 1.5, h - top - pad * 0.5], x: [30, 100], y: [0, 44], yticks: [0, 20, 40], title: `ax.hist(scores)` });
      b.bars(counts.map((_, i) => 30 + ((i + 0.5) / bins) * 70), counts, { color: TAB[1], width: (70 / bins) * 0.92 });

      const c = axes(ctx, { ...common, box: [w / 2 + pad * 0.5, top, w / 2 - pad * 1.5, h - top - pad * 0.5], x: [-3, 3], y: [-3, 3], xticks: [-2, 0, 2], yticks: [-2, 0, 2], title: 'ax.scatter(x, y)' });
      c.scatter(dots.slice(0, n).map((d) => d.x), dots.slice(0, n).map((d) => d.y), { r: s * 0.27, alpha: 0.85, color: (i) => ramp('viridis', (dots[i].x + dots[i].y + 4) / 8) });
    };
  },
};
export default thumb;
