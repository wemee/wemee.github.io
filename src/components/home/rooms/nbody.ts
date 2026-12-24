/** 三顆星追著跑同一個 8 字，手伸進去就是第四顆。亂掉之後看它們散，再重新擺好 */
import { damp } from '@/lib/kit/juice';
import { createLoop } from '@/lib/kit/loop';
import { sound } from '@/lib/kit/sound';
import { audible } from '@/lib/home/hush';
import { toWorld } from '@/lib/physics/nbody/ink';
import type { Camera } from '@/lib/physics/nbody/Lookout';
import { HAND_MASS, Night, type Hand } from '@/lib/physics/nbody/Night';
import { PlainPainter } from '@/lib/physics/nbody/PlainPainter';
import { Renderer } from '@/lib/physics/nbody/Renderer';
import { TARGETS } from '@/lib/physics/nbody/targets';
import { onHover, onTap, type Room } from '../room';

const EIGHT = TARGETS[0];
/** 伸手之後幾秒收工重來 */
const SCENE = 13;

export function mount(box: HTMLElement): Room {
  const view = document.createElement('canvas');
  view.style.cssText = 'width:100%;height:100%';
  box.append(view);
  const painter = Renderer.create(view) ?? new PlainPainter(view);
  let night = new Night(EIGHT, 2);
  painter.load(night);
  const camera: Camera = { x: 0, y: 0, cx: 0, cy: 0, scale: 100, upright: false };
  let hand: Hand | undefined;
  let spot = { x: 0, y: 0 };
  let ring = 0;
  let light = 0;
  let touched = -1;
  let leaving = false;
  let time = 0;
  let tap = 0;

  const size = () => {
    const [w, h] = [box.clientWidth, box.clientHeight];
    const dpr = Math.min(devicePixelRatio || 1, 1.5);
    view.width = Math.round(w * dpr);
    view.height = Math.round(h * dpr);
    camera.cx = w / 2;
    camera.cy = h * 0.47;
    camera.scale = Math.min((w * 0.74) / 2.24, (h * 0.6) / 0.84);
    painter.resize();
  };
  const reach = (p: { x: number; y: number }) => {
    spot = p;
    const [x, y] = toWorld(camera, p.x, p.y);
    hand = { x, y, mass: HAND_MASS };
    if (touched < 0) {
      touched = 0;
      if (audible()) sound.pluck('E3', { gain: 0.3 });
    }
  };

  const loop = createLoop({
    element: box,
    update(dt) {
      time += dt;
      tap -= dt;
      if (tap <= 0 && tap > -1) hand = undefined;
      if (hand) hand = { ...hand, mass: HAND_MASS };
      night.advance(hand);
      if (audible()) for (const pass of night.passes) if (pass.universe === 0) sound.pluck(['A3', 'C4', 'E4', 'G4', 'A4', 'C5'][pass.pair % 6], { gain: 0.16, id: 'pass', gap: 90 });
      if (touched >= 0) touched += dt;
      ring = damp(ring, hand ? 24 : 0, 9, dt);
      // 收工：暗下來，換一片剛擺好的天空
      leaving = touched > SCENE;
      light = damp(light, leaving ? 0 : 1, leaving ? 4 : 2.4, dt);
      if (leaving && light < 0.02) {
        night = new Night(EIGHT, 2);
        painter.load(night);
        touched = hand ? 0 : -1;
      }
    },
    render() {
      painter.draw({ camera, head: night.tick, trail: touched >= 0 ? 340 : 230, fade: 3, open: 0, sky: time * 0.004, pole: [camera.cx, camera.cy], lens: [spot.x, spot.y, ring], light, time });
    },
  });
  size();
  const watch = new ResizeObserver(() => { size(); loop.step(0); });
  watch.observe(box);
  onHover(box, (p, e) => {
    if (e.pointerType !== 'mouse' && p === null) return;
    tap = -1;
    if (p) reach(p);
    else hand = undefined;
  });
  onTap(box, (p) => { reach(p); tap = 1.4; });
  loop.start();
  return { destroy: () => { loop.destroy(); watch.disconnect(); lose(view); } };
}

/** WebGL 的 context 一頁只能有十幾個，離遠了要還 */
export const lose = (canvas: HTMLCanvasElement) => (canvas.getContext('webgl2') as WebGL2RenderingContext | null)?.getExtension('WEBGL_lose_context')?.loseContext();
