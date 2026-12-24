import { describe, expect, it } from 'vitest';
import { onPull } from './pull';

/** 照順序送一串事件，看線那邊收到什麼 */
function play(steps: [type: string, x?: number, y?: number][], { sideways = true, pointerType = 'touch' } = {}) {
  const el = document.createElement('div');
  const heard: string[] = [];
  onPull(el, {
    sideways: () => sideways,
    take: () => heard.push('抓'), move: () => heard.push('拉'), tap: () => heard.push('點'), release: () => heard.push('放'),
  });
  let scrolls = true;
  for (const [type, x = 0, y = 0] of steps) {
    const event = Object.assign(new MouseEvent(type, { clientX: x, clientY: y, cancelable: true }), { pointerId: 1, pointerType });
    el.dispatchEvent(event);
    if (type === 'touchmove') scrolls = !event.defaultPrevented;
  }
  return { heard: heard.join(''), scrolls };
}

describe('手機上抓線的手', () => {
  it('直著滑是在捲頁：線不動，也不擋捲頁；後來往旁邊偏也一樣', () => {
    const swipe = play([['pointerdown', 250, 700], ['pointermove', 252, 680], ['touchmove'], ['pointermove', 330, 400], ['touchmove'], ['pointercancel']]);
    expect(swipe).toEqual({ heard: '', scrolls: true });
  });
  it('往旁邊拉才抓到線，之後往下偏也不會變成捲頁', () => {
    const pull = play([['pointerdown', 250, 700], ['pointermove', 230, 705], ['touchmove'], ['pointermove', 190, 790], ['touchmove'], ['pointerup', 190, 790]]);
    expect(pull).toEqual({ heard: '抓拉拉放', scrolls: false });
  });
  it('點一下是撥一下，被系統打斷就當沒事', () => {
    expect(play([['pointerdown', 250, 700], ['pointermove', 252, 701], ['pointerup', 252, 701]]).heard).toBe('抓點放');
    expect(play([['pointerdown', 250, 700], ['pointercancel', 0, 0]]).heard).toBe('');
  });
});

describe('線橫著的時候', () => {
  it('滑鼠和手指都是一按就抓到，往哪邊都能拉', () => {
    for (const pointerType of ['mouse', 'touch']) {
      expect(play([['pointerdown', 250, 300], ['pointermove', 250, 380], ['pointerup', 250, 380]], { sideways: false, pointerType }).heard).toBe('抓拉放');
    }
  });
  it('窄視窗裡用滑鼠也是一按就抓到', () => {
    expect(play([['pointerdown', 250, 300], ['pointerup', 250, 300]], { pointerType: 'mouse' }).heard).toBe('抓點放');
  });
});
