/**
 * 輸入。每個函式都回傳解除綁定的方法。
 *   onDrag(canvas, { point: view.point, start: (p) => 抓到了嗎, move(p) {…}, end(p) {…} });
 *   const keys = createKeys({ left: ['ArrowLeft', 'KeyA'], jump: ['Space'] });
 *   keys.held('left');  keys.take('jump');  keys.bindButton(document.querySelector('#left')!, 'left');
 *   onGesture(canvas, { swipe(dir) {…}, tap(p) {…}, hold(p) {…} });
 */
import type { Point } from './canvas';

export interface DragPoint extends Point {
  /** 離上一次 move 的位移 */
  dx: number;
  dy: number;
  startX: number;
  startY: number;
  event: PointerEvent;
}

export interface DragOptions {
  /** 回傳 false 表示沒抓到東西：這次不算拖曳，手機照常捲頁 */
  start?(p: DragPoint): boolean | void;
  move?(p: DragPoint): void;
  /** cancelled：被系統打斷（來電、手勢返回），不是使用者放手 */
  end?(p: DragPoint, cancelled: boolean): void;
  /** 座標換算，通常給 view.point；不給就是相對於元素左上角的 px */
  point?(event: PointerEvent): Point;
}

export function onDrag(el: HTMLElement, options: DragOptions): () => void {
  const toPoint =
    options.point ??
    ((event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    });
  let current: DragPoint | null = null;

  const down = (event: PointerEvent) => {
    if (current || event.button !== 0) return;
    const { x, y } = toPoint(event);
    const p = { x, y, dx: 0, dy: 0, startX: x, startY: y, event };
    if (options.start?.(p) === false) return;
    current = p;
    capture(el, event.pointerId);
  };
  const update = (event: PointerEvent) => {
    if (!current || event.pointerId !== current.event.pointerId) return null;
    const { x, y } = toPoint(event);
    return (current = { ...current, x, y, dx: x - current.x, dy: y - current.y, event });
  };
  const move = (event: PointerEvent) => {
    const p = update(event);
    if (p) options.move?.(p);
  };
  const up = (event: PointerEvent) => {
    const p = update(event);
    if (!p) return;
    current = null;
    options.end?.(p, event.type !== 'pointerup');
  };

  el.style.userSelect = el.style.webkitUserSelect = 'none';
  const abort = new AbortController();
  const { signal } = abort;
  el.addEventListener('pointerdown', down, { signal });
  el.addEventListener('pointermove', move, { signal });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    el.addEventListener(type, up, { signal });
  }
  // 不用 touch-action: none，那會連沒抓到東西時也不能捲頁。
  // pointerdown 比 touchstart 早，這時已經知道有沒有抓到。
  el.addEventListener('touchstart', (event) => current && event.cancelable && event.preventDefault(), {
    signal,
    passive: false,
  });
  return () => abort.abort();
}

function capture(el: HTMLElement, pointerId: number) {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // 指標在這之間已經放開（或是程式模擬的事件）：沒抓住也只是拖出元素外會斷
  }
}

export interface Keys<A extends string> {
  /** 現在是不是按著 */
  held(action: A): boolean;
  /** 上次問過之後有沒有按下過；問一次就清掉。點得再快也不會漏，給固定步長的 update 用 */
  take(action: A): boolean;
  /** 兩個相反方向 → -1、0、1 */
  axis(negative: A, positive: A): number;
  /** 手機虛擬按鍵：把任意元素當成這個動作的按鍵，手指可以在按鍵之間滑動 */
  bindButton(el: HTMLElement, action: A): () => void;
  /** 設成 false 就完全不攔鍵盤，並放開所有按鍵 */
  enabled: boolean;
  destroy(): void;
}

/**
 * bindings 用 KeyboardEvent.code（'KeyA'、'Space'、'ArrowLeft'），不受大小寫與注音輸入法影響。
 * press／release 只在動作真的開始與結束時各叫一次，長按不會連發。
 */
export function createKeys<A extends string>(
  bindings: Record<A, string[]>,
  on: { press?(action: A): void; release?(action: A): void } = {},
): Keys<A> {
  const actions = Object.keys(bindings) as A[];
  // 同一個動作可能同時被兩個鍵和一根手指按住，全部放開才算放開
  const sources = new Map(actions.map((action) => [action, new Set<string>()]));
  const pressed = new Set<A>();
  let enabled = true;
  /** 用鍵盤走到的按鈕 */
  let tabbed: Element | null = null;

  const press = (action: A, source: string) => {
    const held = sources.get(action)!;
    if (held.has(source)) return;
    held.add(source);
    if (held.size === 1) {
      pressed.add(action);
      on.press?.(action);
    }
  };
  const release = (action: A, source: string) => {
    const held = sources.get(action)!;
    if (held.delete(source) && held.size === 0) on.release?.(action);
  };
  const releaseAll = () => {
    for (const action of actions) for (const source of sources.get(action)!) release(action, source);
  };

  /** 這個按鍵該留給網頁：正在打字，或用 Tab 走到某個按鈕上要按它 */
  const belongsToPage = (event: KeyboardEvent) => {
    const el = event.target;
    if (!(el instanceof Element)) return false;
    if (el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return true;
    return el === tabbed && (event.code === 'Space' || event.code === 'Enter');
  };

  const abort = new AbortController();
  const { signal } = abort;
  // 用滑鼠點過「開始」之後焦點還在按鈕上，這時的空白鍵是要玩遊戲，不是再按一次；用 Tab 走過去的才是要按它。
  // 要在拿到焦點的當下判斷，因為一按鍵盤，瀏覽器就會把 :focus-visible 補上去。
  window.addEventListener(
    'focusin',
    (event) => {
      const el = event.target as Element;
      tabbed = el.matches('button, a[href], summary, [role="button"]') && el.matches(':focus-visible') ? el : null;
    },
    { signal },
  );
  window.addEventListener(
    'keydown',
    (event) => {
      if (!enabled || event.ctrlKey || event.metaKey || event.altKey || belongsToPage(event)) return;
      for (const action of actions) {
        if (!bindings[action].includes(event.code)) continue;
        event.preventDefault();
        if (!event.repeat) press(action, event.code);
      }
    },
    { signal },
  );
  window.addEventListener(
    'keyup',
    (event) => {
      for (const action of actions) if (sources.get(action)!.has(event.code)) {
        event.preventDefault();
        release(action, event.code);
      }
      // macOS 按著 Cmd 時收不到其他鍵的 keyup，不清掉會卡住
      if (event.key === 'Meta') releaseAll();
    },
    { signal },
  );
  window.addEventListener('blur', releaseAll, { signal });

  return {
    held: (action) => sources.get(action)!.size > 0,
    take: (action) => pressed.delete(action),
    axis: (negative, positive) =>
      Number(sources.get(positive)!.size > 0) - Number(sources.get(negative)!.size > 0),
    bindButton(el, action) {
      const button = new AbortController();
      const opts = { signal: button.signal };
      signal.addEventListener('abort', () => button.abort(), opts);
      const source = (event: PointerEvent) => `pointer${event.pointerId}`;
      const down = (event: PointerEvent) => {
        if (enabled && event.buttons & 1) press(action, source(event));
      };
      const up = (event: PointerEvent) => release(action, source(event));
      el.style.userSelect = el.style.webkitUserSelect = 'none';
      el.addEventListener(
        'pointerdown',
        (event) => {
          // 觸控會自動捕捉在按下的元素上，放掉才能滑到隔壁的按鍵
          if (el.hasPointerCapture?.(event.pointerId)) el.releasePointerCapture(event.pointerId);
          down(event);
        },
        opts,
      );
      el.addEventListener('pointerenter', down, opts);
      for (const type of ['pointerup', 'pointerleave', 'pointercancel'] as const) {
        el.addEventListener(type, up, opts);
      }
      // 擋掉連點放大、長按選單、之後補來的 click
      el.addEventListener('touchstart', (event) => event.preventDefault(), { ...opts, passive: false });
      el.addEventListener('contextmenu', (event) => event.preventDefault(), opts);
      // 鍵盤或輔助科技觸發的 click（detail 是 0）當成點一下
      el.addEventListener(
        'click',
        (event) => {
          if (!enabled || event.detail !== 0) return;
          press(action, 'click');
          release(action, 'click');
        },
        opts,
      );
      return () => {
        button.abort();
        for (const held of sources.get(action)!) if (held.startsWith('pointer')) release(action, held);
      };
    },
    get enabled() {
      return enabled;
    },
    set enabled(value) {
      enabled = value;
      if (!value) {
        releaseAll();
        pressed.clear();
      }
    },
    destroy() {
      releaseAll();
      abort.abort();
    },
  };
}

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface GestureOptions {
  /** 滑過 distance 就立刻觸發，不等放手 */
  swipe?(direction: Direction, p: DragPoint): void;
  tap?(p: DragPoint): void;
  /** 按住不動 holdMs 之後觸發，之後放手不會再算 tap */
  hold?(p: DragPoint): void;
  /** 手指離開（不管前面是哪一種） */
  end?(p: DragPoint): void;
  start?(p: DragPoint): boolean | void;
  point?(event: PointerEvent): Point;
  /** 幾 px 算一次滑動，預設 24 */
  distance?: number;
  /** 預設 400 */
  holdMs?: number;
  /** 不放手繼續滑，每 distance 再觸發一次（貪吃蛇轉彎、方塊左右移） */
  continuous?: boolean;
}

/** 超過這麼多 px 就不算點，手指按下去本來就會晃 */
const TAP_SLOP = 10;

export function onGesture(el: HTMLElement, options: GestureOptions): () => void {
  const { distance = 24, holdMs = 400, continuous = false } = options;
  let fromX = 0;
  let fromY = 0;
  let state: 'pressed' | 'moved' | 'swiped' | 'held' = 'pressed';
  let timer: ReturnType<typeof setTimeout> | undefined;

  const off = onDrag(el, {
    point: options.point,
    start(p) {
      if (options.start?.(p) === false) return false;
      fromX = p.event.clientX;
      fromY = p.event.clientY;
      state = 'pressed';
      if (options.hold) {
        timer = setTimeout(() => {
          state = 'held';
          options.hold!(p);
        }, holdMs);
      }
    },
    move(p) {
      const dx = p.event.clientX - fromX;
      const dy = p.event.clientY - fromY;
      const far = Math.max(Math.abs(dx), Math.abs(dy));
      if (state === 'pressed' && far > TAP_SLOP) {
        state = 'moved';
        clearTimeout(timer);
      }
      if (far < distance || !(state === 'moved' || (state === 'swiped' && continuous))) return;
      state = 'swiped';
      fromX = p.event.clientX;
      fromY = p.event.clientY;
      if (Math.abs(dx) > Math.abs(dy)) options.swipe?.(dx > 0 ? 'right' : 'left', p);
      else options.swipe?.(dy > 0 ? 'down' : 'up', p);
    },
    end(p, cancelled) {
      clearTimeout(timer);
      if (state === 'pressed' && !cancelled) options.tap?.(p);
      options.end?.(p);
    },
  });
  return () => {
    clearTimeout(timer);
    off();
  };
}
