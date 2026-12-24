/** 三顆星追著跑同一個 8 字，手伸進去就是第四顆。亂掉之後鏡頭跟著退，看它們散，再重新擺好 */
import { damp } from '@/lib/kit/juice';
import { createLoop } from '@/lib/kit/loop';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { Stir } from '@/lib/home/stir';
import { PlainPainter } from '@/lib/physics/nbody/PlainPainter';
import { Renderer } from '@/lib/physics/nbody/Renderer';
import { onHover, onTap, type Room } from '../room';

export function mount(box: HTMLElement): Room {
  const view = document.createElement('canvas');
  view.style.cssText = 'width:100%;height:100%';
  box.append(view);
  const painter = Renderer.create(view) ?? new PlainPainter(view);
  const stir = new Stir();
  painter.load(stir.night);
  let ring = 0;
  let time = 0;

  const size = () => {
    const [w, h] = [box.clientWidth, box.clientHeight];
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    view.width = Math.round(w * dpr);
    view.height = Math.round(h * dpr);
    stir.resize(w, h);
    painter.resize();
  };
  const reach = (p: { x: number; y: number }, seconds?: number) => {
    if (stir.touched < 0 && audible()) sound.pluck('E3', { gain: 0.3 });
    stir.reach(p, seconds);
  };

  const loop = createLoop({
    element: box,
    update(dt) {
      time += dt;
      if (stir.step(dt)) painter.load(stir.night);
      if (audible()) for (const pass of stir.night.passes) if (pass.universe === 0) sound.pluck(['A3', 'C4', 'E4', 'G4', 'A4', 'C5'][pass.pair % 6], { gain: 0.16, id: 'pass', gap: 90 });
      ring = damp(ring, stir.held ? 24 : 0, 9, dt);
    },
    render() {
      const { camera, night, spot, light, touched } = stir;
      painter.draw({ camera, head: night.tick, trail: touched >= 0 ? 340 : 230, fade: 3, open: 0, sky: time * 0.004, pole: [camera.cx, camera.cy], lens: [spot.x, spot.y, ring], light, time });
    },
  });
  size();
  const watch = new ResizeObserver(() => { size(); loop.step(0); });
  watch.observe(box);
  onHover(box, (p) => (p ? reach(p) : stir.release()));
  // 手指點一下，先收到離開、才收到 click，所以手會再留一下下
  onTap(box, (p) => reach(p, 1.4));
  loop.start();
  return { destroy: () => { loop.destroy(); watch.disconnect(); lose(view); } };
}

/** WebGL 的 context 一頁只能有十幾個，離遠了要還 */
export const lose = (canvas: HTMLCanvasElement) => (canvas.getContext('webgl2') as WebGL2RenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext();
