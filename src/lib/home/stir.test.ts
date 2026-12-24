import { describe, expect, it } from 'vitest';
import { createRng } from '@/lib/kit/rng';
import { toScreen } from '@/lib/physics/nbody/ink';
import { Stir } from './stir';

const DT = 1 / 60;
const TRIES = Number(process.env.SEEDS ?? 8);

describe('N 體那間房：攪一下', () => {
  it.each([['桌機', 595, 316], ['手機', 390, 316]] as const)('%s：怎麼攪，夜空都不會空掉，半分鐘內一定重新擺好', (_, w, h) => {
    for (let n = 1; n <= TRIES; n++) {
      const rng = createRng(n);
      const stir = new Stir();
      stir.resize(w, h);
      for (let t = 0; t < rng.range(1, 4); t += DT) stir.step(DT);
      // 0.6 秒從一頭劃到另一頭，然後離開
      const [a, b] = [0, 1].map(() => ({ x: rng.range(0.15, 0.85) * w, y: rng.range(0.15, 0.85) * h }));
      for (let k = 0; k <= 36; k++) {
        stir.reach({ x: a.x + ((b.x - a.x) * k) / 36, y: a.y + ((b.y - a.y) * k) / 36 });
        stir.step(DT);
      }
      stir.release();
      let empty = 0;
      let longest = 0;
      let seconds = 0;
      while (!stir.step(DT)) {
        seconds += DT;
        const { night, camera } = stir;
        const seen = [0, 1].some((u) => night.births.some((_, i) => {
          const [x, y] = toScreen(camera, night.at(u, i, night.tick));
          return x > 0 && x < w && y > 0 && y < h;
        }));
        empty = seen || stir.leaving ? 0 : empty + DT;
        longest = Math.max(longest, empty);
        if (seconds > 30) break;
      }
      if (process.env.SHOW) console.log(w, n, '演了', seconds.toFixed(1), '秒，空了', longest.toFixed(2));
      expect(longest, `第 ${n} 種攪法空了幾秒`).toBeLessThan(0.3);
      expect(seconds, `第 ${n} 種攪法`).toBeLessThan(26);
    }
  });
});
