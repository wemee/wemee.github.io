/**
 * 把 <canvas data-figure="作品 id"> 變成會動的小圖。
 * 自己會一直演；滑鼠移進去（或手指左右滑）就換你控制，離開再接著演。
 * 整頁共用一條 requestAnimationFrame，看不到的不畫。
 */
import { clamp, damp, fitCanvas, reducedMotion } from '@/lib/kit';
import { Plot } from '../paper/plot';
import type { Pt } from '../paper/pen';
import { calculus } from './calculus';
import { fractals } from './fractals';
import { linalg } from './linalg';
import { primes } from './primes';
import { probstat } from './probstat';
import { singles } from './singles';
import type { Figure } from './types';

/** key 是 works.ts 的 id，figures.test.ts 會檢查一件都沒少 */
export const FIGURES: Record<string, Figure> = { ...linalg, ...calculus, ...probstat, ...singles, ...fractals, ...primes };

/** 演到第幾秒 → k。來回的那種在兩端多停一下，才看得清楚頭尾 */
export function autoK(figure: Figure, seconds: number): number {
  const u = (seconds / figure.seconds) % (figure.loop === 'again' ? 1.18 : 2);
  if (figure.loop === 'again') return Math.min(u, 1);
  const tri = clamp((u < 1 ? u : 2 - u) * 1.2 - 0.1, 0, 1);
  return tri * tri * (3 - 2 * tri);
}

export function mountFigures(root: ParentNode = document): void {
  const items = [...root.querySelectorAll<HTMLCanvasElement>('canvas[data-figure]')].map(mount);
  const visible = new Set<(typeof items)[number]>();
  let raf = 0;
  let last = 0;
  const frame = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    visible.forEach((item) => item.step(dt));
    raf = visible.size ? requestAnimationFrame(frame) : 0;
  };
  const observer = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const item = items.find((i) => i.canvas === e.target)!;
      if (e.isIntersecting) visible.add(item);
      else visible.delete(item);
    }
    if (visible.size && !raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }, { rootMargin: '60px' });
  items.forEach((i) => observer.observe(i.canvas));
}

function mount(canvas: HTMLCanvasElement, index: number) {
  const figure = FIGURES[canvas.dataset.figure!];
  if (!figure) throw new Error(`沒有 ${canvas.dataset.figure} 的小圖`);
  const still = reducedMotion();
  // 每一格從不同的地方開始演，整頁才不會同手同腳
  let t = still ? figure.seconds * 0.62 : index * 1.7;
  let k = autoK(figure, t);
  let at: Pt = figure.rest?.(k) ?? [0, 0];
  let hand: Pt | null = null;
  let stale = true;
  const view = fitCanvas(canvas, { onResize: () => paint() });
  const plot = new Plot(view.ctx);
  const paint = () => {
    stale = false;
    view.clear();
    plot.fit(view.width, view.height, figure.view);
    plot.begin();
    figure.draw(plot, k, at);
  };

  const area = canvas.closest<HTMLElement>('[data-play]') ?? canvas;
  const reach = (e: PointerEvent) => {
    const p = view.point(e);
    hand = [p.x, p.y];
  };
  let from: Pt | null = null;
  let dragged = false;
  area.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse') return reach(e);
    if (!from) return;
    if (Math.abs(e.clientX - from[0]) > 8) dragged = true;
    if (dragged) reach(e);
  });
  area.addEventListener('pointerdown', (e) => {
    dragged = false;
    if (e.pointerType !== 'mouse') from = [e.clientX, e.clientY];
  });
  for (const type of ['pointerleave', 'pointerup', 'pointercancel'] as const) {
    area.addEventListener(type, (e) => {
      if (type === 'pointerup' && e.pointerType === 'mouse') return;
      hand = from = null;
    });
  }
  // 手指在圖上左右滑是在玩，不是要點進去
  area.addEventListener('click', (e) => {
    if (dragged) e.preventDefault();
    dragged = false;
  });

  return {
    canvas,
    step(dt: number) {
      if (!hand && still && !stale) return;
      if (!hand && !still) t += dt;
      const goal = hand ? clamp((hand[0] / view.width - 0.08) / 0.84, 0, 1) : autoK(figure, t);
      // 從頭來的那種倒回起點時不要倒著演
      k = !hand && goal < k - 0.5 ? goal : damp(k, goal, hand ? 14 : 9, dt);
      if (figure.rest) {
        const to = hand ? plot.inv(hand) : figure.rest(goal);
        at = [damp(at[0], to[0], hand ? 18 : 6, dt), damp(at[1], to[1], hand ? 18 : 6, dt)];
      }
      paint();
    },
  };
}
