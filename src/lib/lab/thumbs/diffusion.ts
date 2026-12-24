import { createRng } from '@/lib/kit/rng';
import { rampRGB } from '../colors';
import { ddimStep, schedule } from '../diffusion';
import { bitmap } from '../plot';
import { loadDigits } from './data';
import type { Paint, Thumb } from './types';

const S = 28;
const STEPS = 56;

export function paintDiffusion(images: Float32Array[]): Paint {
  const abs = schedule(1000);
  const path = Array.from({ length: STEPS + 1 }, (_, i) => (i === STEPS ? 1 : abs[Math.round((999 * (STEPS - i)) / STEPS)]));

  // 一輪：一片雜訊 → 數字浮出來 → 停一下 → 沉回去。每輪的雜訊都重抽
  const HOLD = 0.7;
  const GO = 4.6;
  const SHOW = 2.6;
  const SINK = 1.3;
  const LOOP = HOLD + GO + SHOW + SINK;
  let round = -1;
  let count = 0;
  let trails: Float32Array[][] = [];
  let margin = new Float32Array(0);

  const begin = (n: number, tiles: number, cells: number) => {
    round = n;
    count = tiles;
    const rng = createRng(`noise-${n}`);
    trails = Array.from({ length: tiles }, () => [Float32Array.from({ length: S * S }, () => rng.gauss())]);
    margin = Float32Array.from({ length: cells }, () => rng.gauss());
  };

  return (ctx, w, h, t) => {
    const rows = 32;
    const cols = Math.round((rows * w) / h);
    const tiles = Math.max(1, Math.floor(cols / 30));
    const gap = (cols - tiles * S) / (tiles + 1);
    const n = Math.floor(t / LOOP);
    if (n !== round || tiles !== count) begin(n, tiles, rows * cols);

    const at = t % LOOP;
    const go = Math.max(0, Math.min(1, (at - HOLD) / GO));
    const sink = Math.max(0, (at - HOLD - GO - SHOW) / SINK);
    const step = Math.round(go * STEPS);
    for (const trail of trails) {
      while (trail.length <= step) trail.push(ddimStep(images, trail.at(-1)!, path[trail.length - 1], path[trail.length]));
    }
    // 沉回去走的是前向加噪：x_t = √ᾱ·x0 + √(1−ᾱ)·ε，ε 就用這一輪一開始的那片雜訊
    const ab = sink ? path[Math.round((1 - Math.min(1, sink)) * STEPS)] : path[step];

    const field = bitmap(rows, cols, (r, c) => {
      const k = Math.floor((c - gap / 2) / (S + gap));
      const x = Math.floor(c - gap - k * (S + gap));
      const y = r - 2;
      const inside = k >= 0 && k < tiles && x >= 0 && x < S && y >= 0 && y < S;
      let v: number;
      if (!inside) v = Math.sqrt(1 - ab) * margin[r * cols + c] - Math.sqrt(ab);
      else if (sink) v = Math.sqrt(ab) * trails[k][STEPS][y * S + x] + Math.sqrt(1 - ab) * trails[k][0][y * S + x];
      else v = trails[k][step][y * S + x];
      return rampRGB('dusk', (v + 1) / 2);
    });
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(field, 0, 0, w, h);
  };
}

const thumb: Thumb = {
  ratio: 3.3,
  start: 2.4,
  alt: '一整片雜訊裡慢慢浮出手寫數字，然後又沉回雜訊',
  make: async () => paintDiffusion(await loadDigits()),
};
export default thumb;
