/** 每間房間共用的底：一張 2D 畫布加一條離開畫面就停的迴圈，還有分辨「點一下」和「捲頁」 */
import { fitCanvas, type FittedCanvas, type Point } from '@/lib/kit/canvas';
import type { createParticles, Particle } from '@/lib/kit/juice';
import { createLoop, type Loop } from '@/lib/kit/loop';

type Particles = ReturnType<typeof createParticles>;

export interface Room {
  /** 捲到很遠的地方時叫。沒有貴的東西（WebGL、大張離屏畫布）可以不給，房間會留著 */
  destroy?(): void;
}

export interface Paper extends FittedCanvas {
  loop: Loop;
}

interface Sheet {
  /** 開房時叫一次，之後大小變了再叫。尺寸從 box 拿，這時候 paper() 還沒回傳 */
  resize?(): void;
  update(dt: number): void;
  render(g: CanvasRenderingContext2D, alpha: number, frame: number): void;
  maxDpr?: number;
}

export function paper(box: HTMLElement, { update, render, resize, maxDpr }: Sheet): Paper {
  const view = fitCanvas(box, {
    maxDpr,
    onResize() {
      resize?.();
      loop.step(0);
    },
  });
  const loop = createLoop({ element: box, update, render: (alpha, frame) => render(view.ctx, alpha, frame) });
  // fitCanvas 建立當下不會叫 onResize，第一次的版面在這裡排
  resize?.();
  loop.start();
  // fitCanvas 的尺寸是 getter，不能用展開的
  return Object.assign(Object.create(view) as FittedCanvas, { loop });
}

/** 粒子一顆一顆畫，原點已經搬到它身上。t 是壽命走到哪（0～1） */
export function drawBits(g: CanvasRenderingContext2D, bits: Particles, draw: (p: Particle, t: number) => void) {
  bits.each((p, t) => {
    g.save();
    g.translate(p.x, p.y);
    g.rotate(p.rotation);
    draw(p, t);
    g.restore();
  });
}

export const at = (box: HTMLElement, e: { clientX: number; clientY: number }): Point => {
  const r = box.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
};

/** 點一下。用 click 而不是 pointerdown：手指在上面捲頁時瀏覽器不會送 click */
export function onTap(box: HTMLElement, tap: (p: Point) => void) {
  box.addEventListener('click', (e) => tap(at(box, e)));
}

/** 滑鼠在上面移動，或手指橫著滑；離開時給 null */
export function onHover(box: HTMLElement, move: (p: Point | null, e: PointerEvent) => void) {
  box.addEventListener('pointermove', (e) => move(at(box, e), e));
  for (const type of ['pointerleave', 'pointercancel'] as const) box.addEventListener(type, (e) => move(null, e));
}
