import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createKeys, onDrag, onGesture, type Keys } from './input';

let el: HTMLElement;
beforeEach(() => {
  document.body.innerHTML = '<div id="pad"></div><button id="go">開始</button><input id="name" />';
  el = document.getElementById('pad')!;
});

function pointer(type: string, x = 0, y = 0, init: PointerEventInit = {}, target: Element = el) {
  const event = new PointerEvent(type, {
    clientX: x, clientY: y, pointerId: 1, button: 0, buttons: 1, bubbles: true, cancelable: true, ...init,
  });
  target.dispatchEvent(event);
  return event;
}
function touchstart() {
  const event = new Event('touchstart', { cancelable: true, bubbles: true });
  el.dispatchEvent(event);
  return event;
}

describe('onDrag', () => {
  it('start → move → end，位移從上一次算起', () => {
    const log: unknown[] = [];
    onDrag(el, {
      start: (p) => void log.push(['start', p.x, p.y]),
      move: (p) => log.push(['move', p.dx, p.dy, p.x - p.startX]),
      end: (p, cancelled) => log.push(['end', p.x, cancelled]),
    });
    pointer('pointerdown', 10, 10);
    pointer('pointermove', 15, 10);
    pointer('pointermove', 25, 12);
    pointer('pointerup', 25, 12);
    pointer('lostpointercapture', 25, 12);
    pointer('pointermove', 99, 99);
    expect(log).toEqual([['start', 10, 10], ['move', 5, 0, 5], ['move', 10, 2, 15], ['end', 25, false]]);
  });

  it('沒抓到東西就不擋捲頁，抓到才擋', () => {
    const move = vi.fn();
    onDrag(el, { start: (p) => p.x < 50, move });
    pointer('pointerdown', 80, 0);
    expect(touchstart().defaultPrevented).toBe(false);
    pointer('pointermove', 90, 0);
    expect(move).not.toHaveBeenCalled();
    pointer('pointerdown', 10, 0);
    expect(touchstart().defaultPrevented).toBe(true);
  });

  it('第二根手指放開不會中斷第一根的拖曳；右鍵不算', () => {
    const move = vi.fn();
    const start = vi.fn();
    onDrag(el, { start, move });
    pointer('pointerdown', 0, 0, { button: 2 });
    expect(start).not.toHaveBeenCalled();
    pointer('pointerdown');
    pointer('pointerdown', 0, 0, { pointerId: 2 });
    pointer('pointerup', 0, 0, { pointerId: 2 });
    pointer('pointermove', 5, 0);
    expect(start).toHaveBeenCalledTimes(1);
    expect(move).toHaveBeenCalledTimes(1);
  });

  it('被系統打斷時 cancelled 是 true；解除綁定後不再觸發', () => {
    const end = vi.fn();
    const off = onDrag(el, { end });
    pointer('pointerdown');
    pointer('pointercancel');
    expect(end).toHaveBeenCalledWith(expect.anything(), true);
    off();
    pointer('pointerdown');
    pointer('pointerup');
    expect(end).toHaveBeenCalledTimes(1);
  });
});

describe('createKeys', () => {
  let keys: Keys<'left' | 'right' | 'jump'>;
  const press = vi.fn();
  const release = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    keys = createKeys({ left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight'], jump: ['Space'] }, { press, release });
  });
  afterEach(() => keys.destroy());

  function key(type: 'keydown' | 'keyup', code: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) {
    const event = new KeyboardEvent(type, { code, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  it('綁定的鍵擋掉捲頁，沒綁的、帶 Cmd／Ctrl 的不管', () => {
    expect(key('keydown', 'ArrowLeft').defaultPrevented).toBe(true);
    expect(key('keydown', 'ArrowDown').defaultPrevented).toBe(false);
    expect(key('keydown', 'KeyA', { metaKey: true }).defaultPrevented).toBe(false);
  });

  it('同一個動作的兩個鍵都放開才算放開，長按不連發', () => {
    key('keydown', 'ArrowLeft');
    key('keydown', 'ArrowLeft', { repeat: true });
    key('keydown', 'KeyA');
    key('keyup', 'ArrowLeft');
    expect(keys.held('left')).toBe(true);
    expect(keys.axis('left', 'right')).toBe(-1);
    key('keyup', 'KeyA');
    expect(keys.held('left')).toBe(false);
    expect(press).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('take：在兩步之間點放也不會漏，而且只算一次', () => {
    key('keydown', 'Space');
    key('keyup', 'Space');
    expect(keys.held('jump')).toBe(false);
    expect(keys.take('jump')).toBe(true);
    expect(keys.take('jump')).toBe(false);
  });

  it('輸入框內完全不攔', () => {
    const event = key('keydown', 'ArrowLeft', {}, document.getElementById('name')!);
    expect(event.defaultPrevented).toBe(false);
    expect(keys.held('left')).toBe(false);
  });

  it('視窗失焦、關掉、放開 Cmd 都會放開所有鍵', () => {
    key('keydown', 'ArrowLeft');
    window.dispatchEvent(new Event('blur'));
    expect(keys.held('left')).toBe(false);
    key('keydown', 'ArrowLeft');
    key('keyup', 'MetaLeft', { key: 'Meta' });
    expect(keys.held('left')).toBe(false);
    key('keydown', 'ArrowLeft');
    keys.enabled = false;
    expect(keys.held('left')).toBe(false);
    expect(key('keydown', 'ArrowLeft').defaultPrevented).toBe(false);
  });

  it('滑鼠點過的按鈕不搶空白鍵；用鍵盤走到的按鈕才讓它按', () => {
    const go = document.getElementById('go')!;
    let visible = false;
    const matches = go.matches.bind(go);
    go.matches = ((selector: string) => (selector === ':focus-visible' ? visible : matches(selector))) as typeof go.matches;
    go.focus();
    // 瀏覽器在鍵盤事件之後會把 focus-visible 補上，不能到這時候才問
    visible = true;
    expect(key('keydown', 'Space', {}, go).defaultPrevented).toBe(true);
    go.blur();
    go.focus();
    expect(key('keydown', 'Space', {}, go).defaultPrevented).toBe(false);
    expect(key('keydown', 'ArrowLeft', {}, go).defaultPrevented).toBe(true);
  });

  it('虛擬按鍵：觸控的 pointerenter 加 pointerdown 只算按一次', () => {
    const left = document.createElement('button');
    keys.bindButton(left, 'left');
    pointer('pointerenter', 0, 0, {}, left);
    pointer('pointerdown', 0, 0, {}, left);
    expect(press).toHaveBeenCalledTimes(1);
  });

  it('虛擬按鍵：兩根手指各按各的，滑出去就放開、滑進來就按下', () => {
    const left = document.createElement('button');
    const right = document.createElement('button');
    keys.bindButton(left, 'left');
    const off = keys.bindButton(right, 'right');
    pointer('pointerdown', 0, 0, { pointerId: 1 }, left);
    pointer('pointerdown', 0, 0, { pointerId: 2 }, right);
    expect(keys.axis('left', 'right')).toBe(0);
    pointer('pointerup', 0, 0, { pointerId: 2 }, right);
    pointer('pointerleave', 0, 0, { pointerId: 1 }, left);
    pointer('pointerenter', 0, 0, { pointerId: 1 }, right);
    expect(keys.held('left')).toBe(false);
    expect(keys.held('right')).toBe(true);
    off();
    expect(keys.held('right')).toBe(false);
  });

  it('虛擬按鍵用鍵盤或輔助科技觸發時算點一下，滑鼠的 click 不重複算', () => {
    const button = document.createElement('button');
    keys.bindButton(button, 'jump');
    button.dispatchEvent(new MouseEvent('click', { detail: 1 }));
    expect(press).not.toHaveBeenCalled();
    button.click();
    expect(press).toHaveBeenCalledTimes(1);
    expect(keys.held('jump')).toBe(false);
  });
});

describe('onGesture', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const make = (extra = {}) => {
    const log: string[] = [];
    onGesture(el, {
      swipe: (direction) => log.push(direction),
      tap: () => log.push('tap'),
      hold: () => log.push('hold'),
      ...extra,
    });
    return log;
  };

  it('滑過門檻就觸發，不等放手，一次手勢只算一次', () => {
    const log = make();
    pointer('pointerdown', 0, 0);
    pointer('pointermove', 30, 5);
    expect(log).toEqual(['right']);
    pointer('pointermove', 90, 5);
    pointer('pointerup', 90, 5);
    expect(log).toEqual(['right']);
  });

  it('continuous：不放手可以連續轉彎', () => {
    const log = make({ continuous: true });
    pointer('pointerdown', 0, 0);
    pointer('pointermove', 30, 0);
    pointer('pointermove', 30, -30);
    pointer('pointermove', 0, -30);
    pointer('pointermove', 0, 0);
    expect(log).toEqual(['right', 'up', 'left', 'down']);
  });

  it('手抖幾 px 還是點', () => {
    const log = make();
    pointer('pointerdown', 0, 0);
    pointer('pointermove', 4, 3);
    pointer('pointerup', 4, 3);
    expect(log).toEqual(['tap']);
  });

  it('長按觸發後不再算點，也不會變成滑動', () => {
    const log = make();
    pointer('pointerdown', 0, 0);
    vi.advanceTimersByTime(450);
    pointer('pointermove', 60, 0);
    pointer('pointerup', 60, 0);
    expect(log).toEqual(['hold']);
  });

  it('移動過就不算長按；被系統打斷不算點', () => {
    const log = make();
    pointer('pointerdown', 0, 0);
    pointer('pointermove', 15, 0);
    vi.advanceTimersByTime(1000);
    pointer('pointerup', 15, 0);
    pointer('pointerdown', 0, 0);
    pointer('pointercancel', 0, 0);
    vi.advanceTimersByTime(1000);
    expect(log).toEqual([]);
  });
});
