/** 一個展間：一張滿版畫布配一個迴圈，捲出畫面就停。畫布上的東西照 DOM 的位置擺，所以排版只寫在 CSS */
import { createLoop, fitCanvas, reducedMotion, type Loop } from '@/lib/kit';
import type { G } from '../night';

export interface Rect { x: number; y: number; w: number; h: number; /** 正中間 */ cx: number; cy: number; bottom: number }

export interface Room {
  readonly g: G;
  readonly w: number;
  readonly h: number;
  /** 這一間開著幾秒 */
  readonly now: number;
  /** 訪客碰過這一間了沒 */
  touched: boolean;
  readonly calm: boolean;
  readonly loop: Loop;
  /** 一個元素在畫布上的位置 */
  at(el: Element): Rect;
}

export interface Scene {
  resize?(room: Room): void;
  update(dt: number, room: Room): void;
  draw(room: Room): void;
}

export function openRoom(root: HTMLElement, scene: Scene): Room {
  const canvas = root.querySelector('canvas')!;
  let now = 0;
  const view = fitCanvas(canvas, { onResize: () => { scene.resize?.(room); loop.step(0); } });
  const loop = createLoop({
    element: canvas,
    update(dt) { now += dt; scene.update(dt, room); },
    render() { view.ctx.save(); scene.draw(room); view.ctx.restore(); },
  });
  const room: Room = {
    g: view.ctx, touched: false, calm: reducedMotion(), loop,
    get w() { return view.width; },
    get h() { return view.height; },
    get now() { return now; },
    at(el) {
      const a = el.getBoundingClientRect(), b = canvas.getBoundingClientRect();
      const x = a.left - b.left, y = a.top - b.top;
      return { x, y, w: a.width, h: a.height, cx: x + a.width / 2, cy: y + a.height / 2, bottom: y + a.height };
    },
  };
  // 下面那排字多一行就會長高，地板要跟著上來
  new ResizeObserver(() => scene.resize?.(room)).observe($(root, '.foot'));
  scene.resize?.(room);
  return room;
}

/** 慢慢變成 1 的動畫；使用者不要動畫就直接到底 */
export const grow = (t: number, dt: number, seconds: number, calm: boolean): number => (calm ? 1 : Math.min(1, t + dt / seconds));

export const $ = <T extends HTMLElement = HTMLElement>(root: HTMLElement, selector: string): T => root.querySelector<T>(selector)!;
