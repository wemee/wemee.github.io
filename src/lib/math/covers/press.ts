/**
 * 「按住不放」。整個第一屏都可以按，但手機還是要能捲頁：
 * 手指停住 0.16 秒才算按住，一開始就滑走的是在捲頁，不攔。
 */
import type { Point } from '@/lib/kit';

export interface PressOptions {
  point(e: PointerEvent): Point;
  down(p: Point): void;
  /** 按住之後的移動，px */
  move?(dx: number): void;
  up(): void;
  /** 手指要停多久才算按住，毫秒。預設 160；按鈕給 0 */
  wait?: number;
}

export function onPress(el: HTMLElement, o: PressOptions): void {
  let id = -1;
  let on = false;
  let x = 0;
  let timer = 0;
  el.style.userSelect = el.style.webkitUserSelect = 'none';
  const begin = (p: Point) => {
    on = true;
    o.down(p);
  };
  const end = () => {
    clearTimeout(timer);
    id = -1;
    if (on) o.up();
    on = false;
  };
  el.addEventListener('pointerdown', (e) => {
    if (id >= 0 || e.button) return;
    id = e.pointerId;
    x = e.clientX;
    const p = o.point(e);
    if (e.pointerType === 'mouse' || o.wait === 0) {
      el.setPointerCapture(id);
      begin(p);
    } else timer = window.setTimeout(begin, 160, p);
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    if (on) o.move?.(e.clientX - x);
    x = e.clientX;
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(type, (e) => e.pointerId === id && end());
  el.addEventListener('touchmove', (e) => on && e.cancelable && e.preventDefault(), { passive: false });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('blur', end);
}

/** 按鈕：手指、滑鼠、空白鍵都能按住。左右鍵交給 arrow */
export function onHoldButton(el: HTMLButtonElement, o: { down(): void; up(): void; arrow?(dir: -1 | 1): void }): void {
  onPress(el, { point: () => ({ x: 0, y: 0 }), down: o.down, up: o.up, wait: 0 });
  el.style.touchAction = 'none';
  let key = '';
  el.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      return o.arrow?.(e.key === 'ArrowLeft' ? -1 : 1);
    }
    if (e.key !== ' ' && e.key !== 'Enter') return;
    e.preventDefault();
    if (!e.repeat) {
      key = e.key;
      o.down();
    }
  });
  const up = () => {
    if (key) o.up();
    key = '';
  };
  el.addEventListener('keyup', (e) => e.key === key && up());
  el.addEventListener('blur', up);
}
