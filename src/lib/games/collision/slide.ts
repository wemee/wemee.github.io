/** 橫著拖。用法同 kit 的 onDrag，差別在手機：直著滑是捲頁，橫著拖才算抓到 */
import type { Point } from '../../kit/canvas';
import type { DragPoint } from '../../kit/input';

export interface SlideOptions {
  point(event: PointerEvent): Point;
  /** 回傳 false 表示沒抓到東西 */
  start(p: DragPoint): boolean | void;
  move(p: DragPoint): void;
  end(p: DragPoint, cancelled: boolean): void;
}

export function onSlide(el: HTMLElement, { point, start, move, end }: SlideOptions) {
  // 直的留給瀏覽器捲頁；它一接手就會送 pointercancel 過來
  el.style.touchAction = 'pan-y pinch-zoom';
  el.style.userSelect = el.style.webkitUserSelect = 'none';
  let current: DragPoint | null = null;
  /** 手指剛按下，還看不出是要捲頁還是要拖 */
  let waiting = false;

  const grab = () => {
    waiting = false;
    if (start(current!) === false) current = null;
  };
  el.addEventListener('pointerdown', (event) => {
    if (current || event.button !== 0) return;
    const { x, y } = point(event);
    current = { x, y, dx: 0, dy: 0, startX: x, startY: y, event };
    waiting = event.pointerType === 'touch';
    if (waiting) return;
    grab();
    try {
      if (current) el.setPointerCapture(event.pointerId);
    } catch {
      // 指標在這之間已經放開：沒抓住也只是拖出元素外會斷
    }
  });
  el.addEventListener('pointermove', (event) => {
    if (!current || event.pointerId !== current.event.pointerId) return;
    const { x, y } = point(event);
    if (waiting) {
      const across = Math.abs(x - current.x);
      // 直的就繼續等：瀏覽器會先送一兩次 move 才接手去捲
      if (across < 4 || across <= Math.abs(y - current.y)) return;
      grab();
      if (!current) return;
    }
    current = { ...current, x, y, dx: x - current.x, dy: y - current.y, event };
    move(current);
  });
  const release = (event: PointerEvent) => {
    if (!current || event.pointerId !== current.event.pointerId) return;
    const cancelled = event.type !== 'pointerup';
    if (waiting) {
      // 捲頁去了，不是要抓；原地點一下的才算
      if (!cancelled) grab();
      waiting = false;
      if (cancelled) current = null;
    }
    if (!current) return;
    const { x, y } = cancelled ? current : point(event);
    const last = { ...current, x, y, dx: x - current.x, dy: y - current.y, event };
    current = null;
    end(last, cancelled);
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(type, release);
}
