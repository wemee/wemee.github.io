/** 一塊正在被挖的紅土。點哪一格，水就從那裡灌進去，沿著路流 */
import { createLoop } from '@/lib/kit/loop';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { createFlatGround } from '@/lib/maze/flat';
import { createGround } from '@/lib/maze/ground';
import { deepest, Plot } from '@/lib/maze/plot';
import type { DiggerId } from '@/lib/maze/diggers';
import { SOILS } from '@/lib/maze/soils';
import { onTap, type Room } from '../room';
import { lose } from './nbody';

const DIGGERS: DiggerId[] = ['dfs', 'prim', 'wilson', 'kruskal'];
const SIZE = 25;
/** 房間不是正方形，一塊地鋪不滿：比房間大，上下（或左右）切掉 */
const cover = (w: number, h: number) => Math.max(w, h) * 1.02;

export function mount(box: HTMLElement): Room {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%';
  box.append(canvas);
  const relief = createGround(canvas);
  const ground = relief ?? createFlatGround(canvas);
  const { soil } = SOILS[0];
  let now = 1;
  let turn = 0;
  let plot = new Plot(DIGGERS[0]);
  let full = 0;
  let still = 0;
  plot.start(SIZE, now, { seconds: 5, ahead: 0.35 });

  const spot = () => {
    const [w, h] = [box.clientWidth, box.clientHeight];
    const s = cover(w, h);
    return { x: (w - s) / 2, y: (h - s) / 2, s };
  };
  const pour = (cell: number) => {
    plot.finish(now);
    plot.pour(cell);
    full = still = 0;
    if (audible()) sound.noise({ attack: 0.2, hold: 0.9, release: 1.6, gain: 0.16, filter: { freq: 500, to: 1500, type: 'bandpass', q: 0.8 }, id: 'water' });
  };
  const loop = createLoop({
    element: box,
    update(dt) {
      now += dt;
      plot.tick(dt, now);
      still += dt;
      // 沒人倒水就自己倒一次，看得到水沿著路跑
      if (!plot.digging && !plot.flow && still > 7) pour(Math.floor(SIZE * (SIZE * 0.4) + SIZE * 0.3));
      if (plot.flow && !plot.flowing) full += dt;
      if (full > 7) {
        turn++;
        plot = new Plot(DIGGERS[turn % DIGGERS.length]);
        plot.start(SIZE, now, { seconds: 5 });
        full = still = 0;
      }
    },
    render() {
      const { x, y, s } = spot();
      ground.begin(soil, { s: s / 125, x, y }, now, [1e5, 1e5 + 1]);
      ground.patch(plot.patch, x, y, s, deepest(SIZE));
    },
  });
  const size = () => {
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(box.clientWidth * dpr);
    canvas.height = Math.round(box.clientHeight * dpr);
  };
  size();
  const watch = new ResizeObserver(() => { size(); loop.step(0); });
  watch.observe(box);
  onTap(box, (p) => {
    const { x, y, s } = spot();
    const cell = (v: number) => Math.min(SIZE - 1, Math.max(0, Math.floor((v / s) * SIZE)));
    pour(cell(p.y - y) * SIZE + cell(p.x - x));
  });
  loop.start();
  return { destroy: () => { loop.destroy(); watch.disconnect(); if (relief) lose(canvas); } };
}
