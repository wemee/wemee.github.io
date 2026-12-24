/** 二十二台車的環。點一台，它踩兩秒煞車，後面自己長出一段塞車 */
import { damp } from '@/lib/kit/juice';
import { createLoop } from '@/lib/kit/loop';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { Film } from '@/lib/physics/traffic/Film';
import { createLights, type CarLight } from '@/lib/physics/traffic/Lights';
import { RingCore } from '@/lib/physics/traffic/RingCore';
import { createView, place, type View } from '@/lib/physics/traffic/View';
import { onHover, onTap, type Room } from '../room';
import { lose } from './nbody';

/** 真的車流要一分多鐘才塞起來，這裡快轉 */
const FAST = 5;

export function mount(box: HTMLElement): Room {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%';
  box.append(canvas);
  const lights = createLights(canvas);
  if (!lights) throw new Error('沒有 WebGL2');
  const core = new RingCore();
  const film = new Film(1024, 320);
  const glow = new Float32Array(core.cars.length);
  let view: View;
  let hover = -1;
  let clock = 0;
  let calm = 0;
  let pace = 1.5;

  const size = () => {
    const [w, h] = [box.clientWidth, box.clientHeight];
    // 扁的房間只露出環的上半圈，像一座拱橋，車才夠大；整圈塞進來會剩一片黑
    const round = w > h * 1.5 ? Math.min(w, h * 2.05) : Math.min(w, h * 1.03);
    view = createView({ left: 0, top: w > h * 1.5 ? 0 : (h - round) / 2, width: w, height: round }, 0, 8);
    lights.resize(w, h, Math.min(devicePixelRatio || 1, 1.5));
  };
  const nearest = (p: { x: number; y: number }, reach = 60) => {
    let best = -1;
    let close = reach;
    core.cars.forEach((car, i) => {
      const s = place(view, car.x - 2.25);
      const d = Math.hypot(s.x - p.x, s.y - p.y);
      if (d < close) [best, close] = [i, d];
    });
    return best;
  };
  const list: CarLight[] = [];
  const loop = createLoop({
    element: box,
    update(dt) {
      clock += dt;
      pace = damp(pace, core.touched ? FAST : 1.5, 1.2, dt);
      for (let left = dt * pace; left > 1e-6; left -= 1 / 30) {
        core.step(Math.min(left, 1 / 30));
        film.record(core, Math.min(left, 1 / 30));
      }
      // 車流順了就再踩一腳，不然只是一圈燈
      if (core.cars.some((car) => car.lit)) calm = clock;
      if (clock - calm > 4) core.tap(nearest({ x: box.clientWidth * 0.7, y: 0 }, Infinity));
    },
    render(_, frame) {
      list.length = 0;
      const n = core.cars.length;
      core.cars.forEach((car, i) => {
        const p = place(view, car.x - 2.25);
        glow[i] = damp(glow[i], car.lit ? 1 : 0, car.lit ? 26 : 10, frame);
        list.push({
          x: p.x + p.dx * 2.25 * view.ppm, y: p.y + p.dy * 2.25 * view.ppm, dx: p.dx, dy: p.dy,
          gapAhead: core.gap(i), gapBehind: core.gap((i + n - 1) % n), brake: glow[i], steady: 0,
          culprit: core.culprits.has(i) ? 1 : 0, mark: i === hover ? 1 : 0, seed: (i * 0.618034 + 0.2) % 1,
        });
      });
      film.develop();
      lights.draw(view, list, film);
    },
  });
  size();
  // 推門進來的時候已經塞住了
  core.tap(nearest({ x: box.clientWidth * 0.6, y: 0 }, Infinity));
  for (let t = 0; t < 45; t += 1 / 30) {
    core.step(1 / 30);
    film.record(core, 1 / 30);
  }
  const watch = new ResizeObserver(() => { size(); loop.step(0); });
  watch.observe(box);
  onHover(box, (p) => (hover = p ? nearest(p) : -1));
  onTap(box, (p) => {
    core.tap(nearest(p, Infinity));
    if (audible()) sound.sweep(900, 420, 0.5, { type: 'sawtooth', gain: 0.05, filter: { freq: 1800 } });
  });
  loop.start();
  return { destroy: () => { loop.destroy(); watch.disconnect(); lose(canvas); } };
}
